// ============================================================
// AZIONI DI GIOCO — è l'unico posto che modifica lo stato della partita.
// Ogni azione valida da sé (proprietà, adiacenza, costi, esclusività) e ritorna
// { ok, msg }: la UI si limita a mostrare il messaggio.
//
// Non tocca il DOM dell'SVG: passa da window.Risiko.engine (vedi coda di app.js).
// Le regole e i costi stanno in game-rules.js; la battaglia in battle.js.
// Riferimento: docs/GAME_DESIGN.md §2, §4, §5, §6, §9.
// ============================================================

(function (root) {
    'use strict';

    const R = () => root.Risiko;
    const E = () => root.Risiko.engine;
    const D = () => root.Diplomacy;   // DIPLOMAZIA (alleanze): la relazione pura
    const EV = () => root.Events;     // EVENTI STORICI (crociate, mongoli, peste…)
    const OB = () => root.Objectives; // OBIETTIVI (§10): il binario storico dei regni
    const DC = () => root.Doctrines;  // DOTTRINE: il carattere storico di certi regni
    const GR = () => root.GameRules;

    const fail = (msg) => ({ ok: false, msg });
    const done = (msg, extra) => Object.assign({ ok: true, msg }, extra || {});

    // ---------- REGISTRO DEL TURNO (regola dell'utente) ----------
    // Lo stato salva dove stanno le truppe, non COME ci sono arrivate: a turno
    // chiuso non si sapeva più quante reclute un regno aveva posato, cosa aveva
    // comprato né con quanti uomini (e che probabilità) aveva attaccato. Qui ogni
    // azione riuscita lascia una voce compatta sul record del regno, in
    // `player.registro`: la scrive l'involucro dell'API in fondo al file (una
    // regola per azione in TURN_LOG), più le poche voci che nascono dentro il
    // motore (inizio turno, leva, diserzioni, rinforzi posati d'ufficio).
    // Si tengono gli ultimi LOG_TURNI turni globali: il documento non cresce.
    // 2 e non 3 (2026-12-18): il documento online era arrivato a 463 KB e ogni
    // mossa lo riscrive tutto. Il turno appena chiuso resta finché archiveLog
    // (a giro finito, turno-1) non l'ha copiato in turns/registro-N.
    const LOG_TURNI = 2;
    const LOG_MAX = 120;
    // AVVISI GIÀ LETTI: restano per il diario del regno, ma solo gli ultimi
    // NOTICE_KEEP_TURNI turni. Tradimenti e patti rotti si tengono sempre:
    // pesano sullo standing (diplomacy.js §7).
    const NOTICE_KEEP_TURNI = 6;
    const NOTICE_LISTS = ['eventiAvvisi', 'pattiAvvisi', 'welfareAvvisi', 'conquisteSubite',
        'commerciAvvisi', 'obiettiviAvvisi', 'spedizioniAvvisi'];
    function pruneReadNotices(player) {
        if (!player || typeof player !== 'object') return;
        const soglia = R().turn() - NOTICE_KEEP_TURNI;
        NOTICE_LISTS.forEach(k => {
            const l = player[k];
            if (!Array.isArray(l) || !l.length) return;
            // Le NON lette restano finché 📣 Aggiornamenti le mostra: il ciclo in
            // corso e quello prima. Oltre, nessuno le vedrebbe più.
            const vecchia = Math.floor((R().turn() - 1) / 10) * 10 + 1 - 10;
            const tenuti = l.filter(a => !a || !(typeof a.turno === 'number' && a.turno < (a.letto ? soglia : vecchia))
                || (k === 'pattiAvvisi' && (a.tipo === 'tradito' || a.tipo === 'rotto')));
            if (tenuti.length !== l.length) player[k] = tenuti;
        });
    }
    // Firestore rifiuta l'INTERA scrittura se un campo vale `undefined`: la voce
    // si ripulisce da undefined/null/NaN, anche dentro le mappe annidate.
    function logClean(o) {
        if (!o || typeof o !== 'object') return o;
        // Firestore non accetta array di array: dentro un array vanno solo
        // valori semplici o mappe.
        if (Array.isArray(o)) {
            return o.filter(v => v !== undefined && v !== null && !Array.isArray(v))
                .map(v => (typeof v === 'object' ? logClean(v) : v));
        }
        const out = {};
        Object.keys(o).forEach(k => {
            let v = o[k];
            if (v === undefined || v === null || (typeof v === 'number' && !isFinite(v))) return;
            if (typeof v === 'object') {
                v = logClean(v);
                if (!Object.keys(v).length) return;
            }
            out[k] = v;
        });
        return out;
    }
    function turnLog(player, voce) {
        if (!player || !voce || typeof player !== 'object') return;
        const t = R().turn();
        const v = logClean(Object.assign({ t, f: player.fase || null }, voce));
        if (!Array.isArray(player.registro)) player.registro = [];
        player.registro.push(v);
        player.registro = player.registro.filter(x => x && x.t > t - LOG_TURNI);
        while (player.registro.length > LOG_MAX) player.registro.shift();
    }

    // Chi muove il regno: è la chiave per separare le mosse da imparare (umani)
    // da quelle dell'IA. `bot:<strategia>` per i regni IA.
    function whoPlays(player) {
        if (player.bot) return 'bot:' + player.bot;
        return player.controllo === 'admin' ? 'admin' : 'umano';
    }
    // Il FRONTE: le province proprie che confinano via terra con un REGNO (le
    // neutrali razziano poco e non conquistano), con i propri uomini e il vicino
    // più armato. Le più esposte prima, al massimo 12.
    function frontOf(player) {
        const mine = new Set(E().ownedPaths(player.name).map(p => p.id));
        const out = [];
        mine.forEach(id => {
            let loro = 0, chi = null;
            (E().landNeighbors(id) || []).forEach(n => {
                if (mine.has(n)) return;
                const np = E().path(n);
                const owner = np ? E().owner(np) : null;
                if (!owner) return;
                const t = E().countPiece(np, 'soldato');
                if (t > loro || !chi) { loro = t; chi = owner; }
            });
            if (chi) out.push({ p: id, mie: E().countPiece(E().path(id), 'soldato'), loro, chi });
        });
        out.sort((a, b) => (b.loro - b.mie) - (a.loro - a.mie));
        return out.slice(0, 12);
    }
    // Il MENU degli attacchi di terra: da ogni provincia con uomini liberi, ogni
    // bersaglio con TUTTI i partenti possibili e il pronostico che vedrebbe il
    // giocatore. Le più probabili prima, al massimo 12.
    function attackOptions(player) {
        const out = [];
        E().ownedPaths(player.name).forEach(p => {
            const A = spare(p);
            if (!(A > 0)) return;
            (attackTargets(player, p.id) || []).forEach(t => {
                if (t.viaMare) return;          // gli sbarchi hanno il tetto del carico: a parte
                const g = groupLeaving(p, A);
                const P = RisikoBattle.winForecast(A, (t.troops || 0) + (t.fort || 0) + (t.gen || 0), t.esponente,
                    g.merc, t.merc, g.cav, t.cav, t.fort, t.terreno).p;
                out.push({ da: p.id, verso: t.id, dif: t.owner || 'Neutrale', A, D: t.troops,
                           mura: t.fort, P: Math.round(P * 100), patto: t.patto || null });
            });
        });
        out.sort((a, b) => b.P - a.P);
        return out.slice(0, 8);
    }
    // Il CONSIGLIO dell'IA (js/bot.js, Bot.advice) per un regno NON bot: la
    // mossa che un bot avrebbe fatto al suo posto. Ai bot non serve: le loro
    // mosse vere sono già il consiglio.
    function logAdvice(player, fase) {
        if (player.bot || !root.Bot || typeof root.Bot.advice !== 'function') return;
        const c = root.Bot.advice(player, fase);
        if (c) turnLog(player, Object.assign({ az: 'consiglio', fase }, c));
    }

    // ---------- helper condivisi ----------

    function unitsOf(paths) {
        return KingdomStats.countUnits(paths.map(p => ({ pieces: E().pieces(p) })));
    }

    // Il terreno di una provincia e l'esponente che ne esce (§9, js/terrain.js).
    // Si combatte SEMPRE nella provincia attaccata: è il suo terreno a decidere
    // quanto pesa il numero. Senza il modulo si torna al vecchio quadrato.
    function terrainOf(path) {
        if (typeof Terrain === 'undefined' || !path) return null;
        return Terrain.of(R().provinceLabel(path));
    }
    function terrainExp(path) {
        const t = terrainOf(path);
        return t ? Terrain.exponent(t) : RisikoBattle.DEFAULT_EXP;
    }

    function snapshotOf(player) {
        return E().ownedPaths(player.name).map(p => ({
            id: p.id,
            resource: R().resourceKeyOf(p) || null,
            pieces: E().pieces(p),
            // confinanti via terra: la Fortezza rinforza anche quelle (KingdomStats.fortressYield)
            vicini: E().landNeighbors(p.id)
        }));
    }

    // Province collegate del regno (§4): serve alla raccolta e all'etichetta in UI.
    // È l'UNICA fonte della connettività — plancia, bot e obiettivi passano tutti
    // da qui, così la rete mostrata non diverge mai da quella raccolta.
    function connectedOf(player) {
        const paths = E().ownedPaths(player.name);
        const owned = paths.map(p => p.id);
        const hubs = paths
            .filter(p => E().countPiece(p, 'capitale') > 0 || E().countPiece(p, 'citta') > 0)
            .map(p => p.id);
        return GR().connected(owned, E().roads(), hubs, seaLinksOf(paths, hubs));
    }

    // ARCHI VIA MARE (§4, regola dell'utente): una provincia con una tua nave si
    // aggancia alla rete se lo scafo RAGGIUNGE un tuo hub (Città/Capitale) entro la
    // sua portata (§9.2) — è così che la risorsa di un'isola entra nel raccolto. La
    // nave fa solo da arco: resta ancorata, nessun carico, ma senza di essa l'isola
    // non si raccoglie. Basta che veda un hub qualsiasi (scelta dell'utente); si usa
    // la portata MAGGIORE fra gli scafi ancorati lì. Un hub non ha bisogno dell'arco
    // (è già collegato di suo), quindi lo si salta come partenza.
    function seaLinksOf(paths, hubIds) {
        const hubs = hubIds || [];
        if (!hubs.length) return [];
        const hubSet = new Set(hubs);
        const links = [];
        paths.forEach(p => {
            if (hubSet.has(p.id)) return;
            const hulls = hullsOf(p);
            if (!hulls.length) return;
            const maxR = hulls.reduce((m, h) => Math.max(m, E().shipRange(h.tipo) || 0), 0);
            if (!(maxR > 0)) return;
            const reach = E().seaReach(p.id, maxR);
            const hub = hubs.find(id => reach.has(id));
            if (hub) links.push({ a: p.id, b: hub, w: seaStepsOf(hulls) });
        });
        return links;
    }

    // Peso in PASSI di un arco via mare (modello città, docs/regole/CITTA.md):
    // il Veliero (vascello) attraversa gli oceani e conta 4, la Nave 2. Conta lo
    // scafo di portata maggiore, quello che fa da ponte. `connected` ignora `w`.
    function seaStepsOf(hulls) {
        const best = hulls.reduce((b, h) =>
            ((E().shipRange(h.tipo) || 0) > (E().shipRange(b.tipo) || 0)) ? h : b, hulls[0]);
        return (best && best.tipo === 'vascello') ? 4 : 2;
    }

    // Archi via mare per le DISTANZE del modello città: come `seaLinksOf` ma anche
    // fra hub (una colonia-Città oltreoceano è un hub di suo, quindi per il raccolto
    // non serve l'arco; per la Fedeltà e la rete della Capitale sì) e verso OGNI
    // hub in portata, non solo il primo.
    function seaLinksAll(paths, hubIds) {
        const hubs = hubIds || [];
        const links = [];
        paths.forEach(p => {
            const hulls = hullsOf(p);
            if (!hulls.length) return;
            const maxR = hulls.reduce((m, h) => Math.max(m, E().shipRange(h.tipo) || 0), 0);
            if (!(maxR > 0)) return;
            const reach = E().seaReach(p.id, maxR);
            const w = seaStepsOf(hulls);
            hubs.forEach(id => { if (id !== p.id && reach.has(id)) links.push({ a: p.id, b: id, w }); });
        });
        return links;
    }

    // Paga un costo: monete e scorte dal regno, soldati dalla provincia indicata.
    function pay(player, cost, path) {
        Object.keys(cost).forEach(k => {
            if (k === 'monete') player.monete -= cost[k];
            else if (k === 'soldati') {
                E().addPiece(path, 'soldato', -cost[k]);
                consumePlaced(player, path.id, cost[k]);   // spesi: non si ritirano più
            }
            else player.scorte[k] -= cost[k];
        });
    }

    // Come pay(), per gli ACQUISTI veri (costruzione, strada, miglioria NUOVA,
    // reclutamento). Il privilegio/malus della Festa (§Felicità) è ormai dentro
    // il COSTO (GameRules.costFor), non un rimborso dopo il pagamento: così il
    // tesoro non può mai crescere pagando (il vecchio bug). Resta una funzione a
    // sé solo per marcare nel codice "acquisto nuovo" vs la manutenzione, che
    // paga con pay() diretto.
    function payConstruction(player, cost, path) {
        pay(player, cost, path);
    }

    // Sorteggia `n` tipi di risorsa DISTINTI fra i 5 di GameRules.RES — i "tipi
    // favoriti" della Festa di oggi (§Felicità). Usata una volta a turno da
    // beginTurn, mai a ogni lettura del costo: il sorteggio deve restare fermo
    // per tutto il turno, non ballare a ogni render dei tasselli.
    function pickResources(n) {
        const pool = GR().RES.slice();
        const out = [];
        while (out.length < n && pool.length) {
            out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
        }
        return out;
    }

    // FELICITÀ (§6.1, "Festa"): ricalcola il piano del regno dalle migliorie di
    // Felicità ATTIVE sulla Capitale e scrive i tre campi che GameRules.costFor
    // legge (`festaRisorse`, `festaMalus`/`festaMalusRes`, `festaBonusGrandi`).
    // `rinnova` = true a inizio turno: si risorteggia tutto. Altrimenti (una
    // Felicità costruita/riattivata, la manutenzione, un trasloco del seggio)
    // si aggiorna SUBITO il piano ma si tengono i sorteggi già fatti: i tipi
    // scontati restano quelli e se ne aggiungono solo di nuovi, il rincaro del
    // malcontento resta sulla stessa risorsa finché dura — così il prezzo sui
    // tasselli non balla a ogni costruzione.
    function refreshFesta(player, rinnova) {
        const capital = R().getCapitalPathFor(player);
        const attive = capital ? E().welfare(capital).filter(e => !e.dormant).map(e => e.key) : [];
        const festa = GR().joyTier(GR().welfareCount(attive, 'felicita'));
        const nFav = (festa && festa.favoriti) || 0;
        const tenuti = (!rinnova && Array.isArray(player.festaRisorse))
            ? player.festaRisorse.slice(0, nFav) : [];
        const pool = GR().RES.filter(k => !tenuti.includes(k));
        while (tenuti.length < nFav && pool.length) {
            tenuti.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
        }
        player.festaRisorse = tenuti;
        const eraMalus = !!player.festaMalus;
        // Senza Capitale niente malcontento (regola dell'utente, 2027-01-01): non
        // c'è ancora un posto dove costruire la Felicità che lo scioglie.
        player.festaMalus = !!(capital && festa && festa.malus);
        // Scontento (tier 0-1): la risorsa rincarata di 1 sulle costruzioni senza
        // monete — sorteggiata UNA volta (come festaRisorse) e tenuta finché dura.
        player.festaMalusRes = !player.festaMalus ? null
            : (!rinnova && eraMalus && player.festaMalusRes) ? player.festaMalusRes
            : pickResources(1)[0];
        player.festaBonusGrandi = (festa && festa.bonusGrandi) || 0;
    }

    // ---------- serbatoi delle reclute (§5.1) ----------
    // Due mucchi distinti, vedi KingdomStats.reinforcements:
    //   player.recluteDaSchierare  → LIBERE, vanno dove vuole il giocatore
    //   player.recluteVincolate    → { idProvincia: n }, obbligate in quella provincia
    //   player.schierateTurno      → { idProvincia: {libere, vincolate} } quel che ha
    //                                 già posato IN QUESTO TURNO: è l'unica cosa che
    //                                 può ritirare (i soldati vecchi non si smontano).

    function boundPool(player) {
        if (!player.recluteVincolate) player.recluteVincolate = {};
        return player.recluteVincolate;
    }

    function placedPool(player) {
        if (!player.schierateTurno) player.schierateTurno = {};
        return player.schierateTurno;
    }

    function placedAt(player, provId) {
        const pool = placedPool(player);
        if (!pool[provId]) pool[provId] = { libere: 0, vincolate: 0 };
        return pool[provId];
    }

    // Soldati appena schierati che lasciano la provincia (spesi in una costruzione,
    // partiti all'attacco): non sono più ritirabili, altrimenti il serbatoio si
    // riempirebbe di reclute che sulla mappa non ci sono più.
    function consumePlaced(player, provId, n) {
        const rec = placedPool(player)[provId];
        if (!rec) return;
        const libere = Math.min(rec.libere, n);
        rec.libere -= libere;
        rec.vincolate = Math.max(0, rec.vincolate - (n - libere));
    }

    function boundTotal(player) {
        const pool = boundPool(player);
        return Object.keys(pool).reduce((s, k) => s + (pool[k] || 0), 0);
    }

    // Tetto di impilamento della provincia (PIECES.soldato.max): senza questo
    // controllo changePiece scarterebbe in silenzio le reclute in eccesso.
    function roomFor(path) {
        const max = (typeof PIECES !== 'undefined' && PIECES.soldato && PIECES.soldato.max) || 30;
        return Math.max(0, max - E().countPiece(path, 'soldato'));
    }

    // Soldati che possono LASCIARE la provincia: tutti meno il presidio minimo
    // (§5, GameRules.MIN_GARRISON). Vale per gli attacchi, gli spostamenti, i
    // costi in soldati delle costruzioni e il ritiro delle reclute: nessuna di
    // queste può ridurre una provincia a zero.
    function spare(path) {
        return GR().spendableTroops(E().countPiece(path, 'soldato'));
    }

    // ---------- mercenari (§5.3) ----------
    // Un mercenario è un soldato come gli altri dappertutto: presidio, costi in
    // soldati, spostamenti. Si distingue in due soli momenti, e sono qui:
    //   - PARTENZE (attacco, spostamento, rientro dei superstiti, editto): parte
    //     la quota PROPORZIONALE, non se ne sceglie il colore (GameRules.mercShare).
    //   - PERDITE: cadono per primi i mercenari. È il contingente che si sfalda
    //     per primo, ed è anche il modo in cui la quota si ripulisce da sola —
    //     nessun esercito resta inaffidabile per sempre.
    // Quanti degli `n` che lasciano questa provincia sono di ventura. Si legge
    // PRIMA di togliere i soldati (dopo, la quota è già cambiata).
    function mercLeaving(path, n) {
        return groupLeaving(path, n).merc;
    }

    // ---------- cavalieri (regola dell'utente) ----------
    // Come la ventura, il cavaliere è un soldato dappertutto e conta solo nel
    // tiro di battaglia (RisikoBattle). Qui si decide CHI si muove e CHI cade,
    // con un gruppo { n, merc, cav }:
    //   - PARTENZE: i cavalieri per primi (l'avanguardia), poi la ventura in
    //     quota proporzionale sui fanti (GameRules.troopsLeaving).
    //   - PERDITE: la ventura per prima, poi fanti e cavalieri in proporzione
    //     (GameRules.casualtySplit).
    // Chi aggiunge un'azione che porta soldati da una provincia all'altra passa
    // da groupLeaving → takeGroup → putGroup, e da loseFromPath per i caduti sul
    // posto: così ventura e cavalleria viaggiano con gli uomini.
    function groupLeaving(path, n, cavWanted, cannWanted) {
        return GR().troopsLeaving(E().countPiece(path, 'soldato'), E().merc(path), E().cav(path), n, cavWanted,
            E().cann(path), cannWanted);
    }

    // FANTI E CAVALIERI SONO REPARTI DISTINTI (regola dell'utente): un ordine di
    // truppe è un numero (i cavalieri partono per primi — i bot e le strade
    // vecchie) oppure { n, cav }: quanti in tutto e quanti di loro a cavallo,
    // scelti dal giocatore. `cav` resta undefined se non è stato scelto.
    // I CANNONI (regola dell'utente 2026-12-11) sono un terzo reparto, `cann`:
    // a differenza dei cavalieri NON partono mai di default — restano a
    // guarnigione finché non li si sceglie esplicitamente.
    function troopOrder(x) {
        if (x && typeof x === 'object') {
            const cav = (x.cav === undefined || x.cav === null) ? undefined : Math.max(0, Math.floor(x.cav));
            const cann = (x.cann === undefined || x.cann === null) ? undefined : Math.max(0, Math.floor(x.cann));
            return { n: Math.floor(x.n || 0), cav, cann };
        }
        return { n: Math.floor(x), cav: undefined, cann: undefined };
    }
    // Un ordine scelto a mano deve stare nei reparti che ci sono davvero.
    function orderFail(path, ord) {
        const cav = E().cav(path), cann = E().cann(path);
        const fanti = E().countPiece(path, 'soldato') - cav - cann;
        if (ord.cav !== undefined) {
            if (ord.cav > cav) {
                return fail('In ' + R().provinceLabel(path) + ' hai solo ' + cav +
                    (cav === 1 ? ' cavaliere.' : ' cavalieri.'));
            }
            if (ord.cav > ord.n) return fail('I cavalieri sono parte degli uomini che partono.');
        }
        if (ord.cann !== undefined) {
            if (ord.cann > cann) {
                return fail('In ' + R().provinceLabel(path) + ' hai solo ' + cann +
                    (cann === 1 ? ' cannone.' : ' cannoni.'));
            }
            if (ord.cann > ord.n) return fail('I cannoni sono parte degli uomini che partono.');
        }
        if ((ord.cav || 0) + (ord.cann || 0) > ord.n) {
            return fail('Cavalieri e cannoni insieme sono più degli uomini che partono.');
        }
        if (ord.n - (ord.cav || 0) - (ord.cann || 0) > fanti) {
            return fail('In ' + R().provinceLabel(path) + ' hai solo ' + fanti + (fanti === 1 ? ' fante.' : ' fanti.'));
        }
        return null;
    }
    function takeGroup(path, g) {
        const mp = E().merc(path), cp = E().cav(path), np = E().cann(path);
        E().addPiece(path, 'soldato', -g.n);
        E().setMerc(path, mp - (g.merc || 0));
        E().setCav(path, cp - (g.cav || 0));
        E().setCann(path, np - (g.cann || 0));
    }
    function putGroup(path, g) {
        if (!g || !(g.n > 0)) return;
        E().addPiece(path, 'soldato', g.n);
        if (g.merc) E().addMerc(path, g.merc);
        if (g.cav) E().addCav(path, g.cav);
        if (g.cann) E().addCann(path, g.cann);
    }
    // Il gruppo che resta dopo `lost` caduti.
    function survivorsOf(g, lost) {
        const c = GR().casualtySplit(g, lost);
        return { n: Math.max(0, g.n - lost), merc: g.merc - c.merc, cav: g.cav - c.cav, cann: (g.cann || 0) - (c.cann || 0) };
    }
    // Caduti SUL POSTO (difensore che regge, peste, razzia respinta).
    function loseFromPath(path, lost) {
        lost = Math.max(0, Math.floor(lost || 0));
        if (!lost) return;
        const g = { n: E().countPiece(path, 'soldato'), merc: E().merc(path), cav: E().cav(path), cann: E().cann(path) };
        const c = GR().casualtySplit(g, lost);
        E().addPiece(path, 'soldato', -lost);
        E().setMerc(path, g.merc - c.merc);
        E().setCav(path, g.cav - c.cav);
        E().setCann(path, g.cann - c.cann);
    }

    function garrisonFail(path) {
        return fail('In ' + R().provinceLabel(path) + ' resta un solo soldato: una provincia ' +
            'non si lascia mai sguarnita.');
    }

    // ---------- presidio delle terre di nessuno ----------
    // Regola dell'utente: nessuna provincia neutrale è vuota. Parte con 2 soldati
    // e ogni 10 turni ne guadagna 1 (GameRules.neutralGarrison). Due modi:
    //  - `seed` (avvio partita): porta ogni neutrale alla quota del decennio.
    //  - a fine giro: NON ripiana le perdite. I neutrali sono uomini veri, come
    //    quelli di un giocatore (regola dell'utente): chi ne perde in battaglia —
    //    difendendo un attacco o marciando in una razzia — resta scoperto e NON si
    //    ripristina "a caso" il giro dopo. L'unico rinforzo è la crescita del
    //    decennio: quando scatta una nuova soglia (neutralGarrison sale di 1) si
    //    aggiunge quel +1 a CIÒ CHE C'È, mai un riempimento alla quota piena. Così
    //    una neutrale bastonata recupera solo col lento passare dei decenni.
    // Una provincia conquistata non è più neutrale, quindi esce da qui da sola.
    function garrisonNeutrals(opts) {
        const turn = R().turn();
        const seed = !!(opts && opts.seed);
        let province = 0, soldati = 0, target = 0;
        // Catena di blocco del single player (GameRules.SOLO_BARRIER): solo al seed
        // di una partita solo, quelle neutrali partono da 5.
        const catena = seed && R().solo && R().solo() && GR().soloBarrierGarrison;
        // Rialzo una tantum dell'oriente a 3 (vedi sotto): dal turno 45, una volta.
        const RIALZO_ID = 'neutrali-oriente-min3';
        const store = eventStore();
        const rialzoOriente = !seed && GR().ORIENT_FROM_TURN && turn >= GR().ORIENT_FROM_TURN
            && !store.fatti.includes(RIALZO_ID);
        if (rialzoOriente || (seed && turn >= (GR().ORIENT_FROM_TURN || Infinity))) {
            if (!store.fatti.includes(RIALZO_ID)) store.fatti.push(RIALZO_ID);
            if (R().setEventi) R().setEventi(store);
        }
        E().allPaths().forEach(path => {
            if (E().owner(path)) return;
            // Le terre lontane (Americhe, Asia, Africa sub-sahariana — corridoio
            // mongolo compreso) crescono più tardi: 2 fino al 5º ciclo, poi 3 dal
            // 6º (GameRules.isFarProvince/neutralGarrison, regola dell'utente). La
            // quota e la crescita del decennio si calcolano PER PROVINCIA in base
            // alla sua zona, non una volta sola per tutta la mappa.
            // Asia e Africa nera ('oriente') salgono a 3 dal turno 45, poi 4/5/6 dal 51/61/71;
            // le Americhe restano sul calendario lento (GameRules.farZone).
            const c = E().provinceCenter(path);
            const far = (c && GR().farZone) ? GR().farZone(c.x, c.y)
                : !!(c && GR().isFarProvince(c.x, c.y));
            const tgt = Math.max(GR().neutralGarrison(turn, far),
                catena ? GR().soloBarrierGarrison(path.id) : 0);
            // crescita del decennio: 0 di norma, 1 nel giro che scavalca una soglia.
            const grow = tgt - GR().neutralGarrison(turn - 1, far);
            const cur = E().countPiece(path, 'soldato');
            // Rialzo UNA TANTUM (regola dell'utente, 2026-12-20): quando l'oriente
            // passa alla crescita ogni 10 turni, le sue neutrali sotto quota
            // (comprese quelle bastonate) salgono a ORIENT_GARRISON_FROM. Vale
            // solo dal turno 45 e una volta sola per partita (guardia in eventi.fatti).
            const rialza = rialzoOriente && far === 'oriente';
            // seed: sale fino a target. A regime: aggiunge solo `grow`, sempre
            // entro target (non si supera la quota) e capienza.
            const delta = rialza
                ? Math.min(Math.max(grow, GR().ORIENT_GARRISON_FROM - cur), tgt - cur, roomFor(path))
                : Math.min(seed ? tgt - cur : grow, tgt - cur, roomFor(path));
            if (delta <= 0) return;
            E().addPiece(path, 'soldato', delta);
            E().redrawProvince(path);
            // `target` = la quota più alta fra le province che sono DAVVERO cresciute,
            // così l'avviso di fine giro ("salgono a N") resta veritiero: in un giro
            // di crescita del core dice 6, nel turno 51 (crescono solo le lontane) 3.
            province++; soldati += delta; target = Math.max(target, tgt);
        });
        return { target, province, soldati };
    }

    // ---------- razzie delle terre di nessuno (regola dell'utente) ----------
    // La fede conta anche per le neutrali: una provincia di nessuno della TUA
    // stessa religione ti lascia in pace, una di fede diversa può marciarti
    // contro. Gira a fine giro (prima del rifornimento neutrale): OGNI regno
    // scoperto subisce UNA razzia per giro (regola dell'utente), risolta con
    // battle.js; se la neutrale VINCE si riprende la provincia (che torna
    // neutrale coi superstiti), se perde il difensore incassa solo i caduti.
    // Restituisce l'elenco delle razzie (con le province, per la nebbia §3).
    function neutralRaids(turn) {
        if (typeof Religions === 'undefined') return { razzie: [], perse: 0 };
        const razzie = [];
        // UNA RAZZIA PER REGNO PER GIRO (regola dell'utente): un confine sguarnito
        // DEVE essere punito, ma uno stesso regno non viene colpito da più
        // neutrali nello stesso giro — così non perde mezzo regno in una notte.
        // Regni diversi invece vengono razziati tutti, ognuno per conto suo.
        // Si raccolgono tutte le coppie (neutrale pronta → provincia scoperta),
        // poi per ogni regno se ne estrae UNA a sorte fra le neutrali che lo
        // minacciano; una neutrale marcia una volta sola, quindi se confina con
        // due regni scoperti ne colpisce uno e l'altro passa alla neutrale dopo.
        // L'ordine dei regni è mescolato perché nessuno abbia la precedenza fissa.
        // Le terre del Papa (Lazio, Umbria: GameRules.isPapalNeutral) non razziano.
        const candidati = [];
        E().allPaths().forEach(np => {
            if (E().owner(np)) return;                       // solo terre di nessuno
            if (GR().isPapalNeutral(np.id)) return;          // il Papa non razzia
            const nf = E().religion(np);
            const truppeNeutrali = E().countPiece(np, 'soldato');
            const attaccanti = GR().spendableTroops(truppeNeutrali);
            if (!nf || attaccanti <= 0) return;

            // Bersagli: confinanti di un giocatore, di fede DIVERSA dalla neutrale, e
            // in schiacciante inferiorità. Regola dell'utente: la terra di nessuno
            // marcia solo a 3 contro 1 (GameRules.neutralCanRaid) — con 4 soldati
            // neutrali, che ne spendono 3, contro una provincia difesa da 1 solo.
            // Non è una battaglia alla pari: è una razzia, e va tentata solo quando
            // il confine è davvero sguarnito.
            const targets = E().landNeighbors(np.id)
                .map(id => E().path(id))
                .filter(tp => tp && E().owner(tp)
                    && !Religions.sameFaith(E().religion(tp), nf)
                    && GR().neutralCanRaid(truppeNeutrali, E().countPiece(tp, 'soldato')));
            targets.forEach(tp => candidati.push({ np, nf, attaccanti, tp }));
        });

        // Un bersaglio per regno: fra le neutrali che lo minacciano (e non hanno
        // già marciato) se ne sceglie una a sorte, e lei colpisce la provincia
        // più debole di QUEL regno che ha a tiro.
        const regni = Array.from(new Set(candidati.map(c => E().owner(c.tp))));
        for (let i = regni.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [regni[i], regni[j]] = [regni[j], regni[i]];
        }
        // Prima i regni minacciati da MENO neutrali (a parità, l'ordine mescolato):
        // se una neutrale confina con due regni scoperti e uno dei due ha solo
        // lei, va a lui — l'altro ha altre neutrali che possono punirlo.
        const minacce = r => new Set(candidati.filter(c => E().owner(c.tp) === r).map(c => c.np.id)).size;
        regni.sort((a, b) => minacce(a) - minacce(b));
        const marciate = new Set();
        const scelte = [];
        regni.forEach(regno => {
            const suoi = candidati.filter(c => E().owner(c.tp) === regno && !marciate.has(c.np.id));
            if (!suoi.length) return;
            const neutrali = Array.from(new Set(suoi.map(c => c.np.id)));
            const nid = neutrali[Math.floor(Math.random() * neutrali.length)];
            const mira = suoi.filter(c => c.np.id === nid)
                .sort((a, b) => E().countPiece(a.tp, 'soldato') - E().countPiece(b.tp, 'soldato'))[0];
            marciate.add(nid);
            scelte.push(mira);
        });

        scelte.forEach(scelta => {
            const np = scelta.np, nf = scelta.nf, attaccanti = scelta.attaccanti, tp = scelta.tp;

            const difOwner = E().owner(tp);
            const difTruppe = E().countPiece(tp, 'soldato');
            const fort = GR().defenceBonus(unitsOf([tp]));
            // Le terre di nessuno non assoldano nessuno: la ventura è solo di chi
            // difende, e pesa anche qui (§5.3).
            const mercDif = E().merc(tp);
            const res = RisikoBattle.resolveFullBattle(attaccanti, difTruppe, fort, null, terrainExp(tp),
                0, mercDif, 0, E().cav(tp), terrainOf(tp), GR().generalDefence(unitsOf([tp])), 0,
                0, E().cann(tp));
            if (!res) return;

            // CONQUISTA IN SUPERIORITÀ (regola dell'utente, 2026-12-08): se la
            // razzia riesce i neutrali NON si indeboliscono. La provincia di
            // partenza resta con tutti i suoi uomini e quella presa riceve
            // attaccanti − 1 (4 neutrali contro 1 → partenza 4, presa 3), cioè
            // `attaccanti` (= spendableTroops), qualunque siano le perdite in
            // battaglia. Prima i neutrali svuotavano la partenza e portavano solo
            // i superstiti: ogni razzia riuscita li indeboliva, ed era un
            // vantaggio per chi veniva razziato.
            // In SCONFITTA invece gli attaccanti partiti cadono davvero (uomini
            // veri, il rifornimento neutrale non li ripiana).
            // Mai oltre il tetto delle terre di nessuno (NEUTRAL_MAX = 6).
            const presidioPreso = Math.min(attaccanti, GR().NEUTRAL_MAX);

            let esito;
            let conversione = null;
            if (res.attackerWins) {
                // La provincia RITORNA NEUTRALE coi superstiti: le costruzioni
                // restano (come in una conquista normale), cambia solo il colore.
                E().addPiece(tp, 'soldato', -difTruppe);
                const difensore = R().players().find(p => p.name === difOwner);
                if (difensore && difensore.temporanei) delete difensore.temporanei[tp.id];
                E().setOwner(tp, null);
                // Una CAPITALE non sopravvive in terra di nessuno: lì non governa
                // più nessuno. Si declassa a Città, esattamente come una Capitale
                // nemica conquistata (vedi applyBattleOutcome) — così
                // `getCapitalPathFor` non trova mai un seggio appeso a una
                // provincia senza padrone. Senza questa riga il regno razziato
                // restava senza Capitale MA con la pedina ancora sulla mappa:
                // niente Popolarità, niente raccolto, niente reclute, e nessun
                // modo di capire perché. È il blocco definitivo.
                const seggio = E().countPiece(tp, 'capitale');
                if (seggio > 0) {
                    E().addPiece(tp, 'capitale', -seggio);
                    E().addPiece(tp, 'citta', 1);
                    loseCapitalPrestige(difensore);
                    succeedCapital(difensore);   // la Città con più uomini diventa Capitale
                }
                E().addPiece(tp, 'soldato', presidioPreso);
                E().setMerc(tp, 0);           // i contratti sono morti col regno che li pagava
                E().setCav(tp, 0);            // e i cavalieri sono caduti con lui
                E().setArmyColor(tp, null);
                // LA FEDE SEGUE LA SPADA anche per le terre di nessuno (regola
                // dell'utente): la provincia presa prende la confessione della
                // neutrale che l'ha razziata. Un presidio musulmano che sfonda un
                // confine cattolico lascia dietro di sé una provincia musulmana.
                // Nessun lock: torna neutrale e resta soggetta agli scismi come le
                // altre terre di nessuno.
                // Il vincolo di conquista (data-fede-conq) si SCIOGLIE qui, per
                // pulizia: `setOwner(tp, null)` sopra è già ciò che conta davvero
                // — applySchisms e syncKingdomFaiths guardano il PROPRIETARIO, non
                // più questo flag, e una terra di nessuno (nessun proprietario)
                // torna da sola pura geografia.
                E().setReligionLock(tp, false);
                if (nf && E().religion(tp) !== nf) {
                    conversione = { da: E().religion(tp) || null, a: nf, label: Religions.label(nf) };
                    E().setReligion(tp, nf);
                }
                pruneRoadsTouching(tp.id);
                pruneDeadRoutes();   // un Mercato di capolinea perso scioglie la sua rotta
                esito = 'riconquistata';
            } else {
                // Respinta: gli attaccanti partiti cadono, il difensore perde solo
                // i caduti e tiene la provincia.
                E().addPiece(np, 'soldato', -attaccanti);
                const caduti = difTruppe - res.defenderSurvivors;
                loseFromPath(tp, caduti);   // cadono per primi i mercenari, poi fanti e cavalieri
                esito = 'respinta';
            }
            E().redrawProvince(np);
            E().redrawProvince(tp);

            razzie.push({
                fromId: np.id, toId: tp.id,
                fromLabel: R().provinceLabel(np), toLabel: R().provinceLabel(tp),
                esito, difensore: difOwner,
                fedeNeutrale: nf,
                attaccanti, difensori: difTruppe,
                perditeDifensore: res.attackerWins ? difTruppe : (difTruppe - res.defenderSurvivors),
                superstiti: res.attackerWins ? presidioPreso : res.defenderSurvivors,
                battle: res,
                conversione,
                coloreDifensore: (R().players().find(p => p.name === difOwner) || {}).color || null
            });
        });
        if (razzie.length) E().redrawRoads();
        return { razzie, perse: razzie.filter(r => r.esito === 'riconquistata').length };
    }

    function isMyTurn(player) {
        const t = R().turnoDi();
        return t === null || t === undefined || t === player.id;
    }

    function requireTurn(player) {
        if (isMyTurn(player)) return null;
        const chi = R().players().find(p => p.id === R().turnoDi());
        return fail('Non è il tuo turno' + (chi ? ': tocca a ' + chi.name : '') + '.');
    }

    // ---------- fasi del turno (§2) ----------
    // Il turno del giocatore è una sequenza, non un menù: prima si schiera, poi si
    // costruisce, poi si attacca, e in coda si fa UN solo spostamento. Le fasi si
    // avanzano e basta: tornare indietro dopo aver attaccato permetterebbe di
    // costruire con le truppe già sacrificate, che è un altro gioco.
    // Il vincolo vive QUI e non nella UI: la plancia nasconde i comandi fuori fase,
    // ma è questo modulo a rifiutare l'azione, così un click fuori tempo non passa.

    const PHASES = ['schiera', 'costruisci', 'attacca', 'sposta'];

    const PHASE_LABEL = {
        schiera: 'Schieramento',
        costruisci: 'Costruzioni',
        attacca: 'Attacchi',
        sposta: 'Spostamento'
    };

    const PHASE_HINT = {
        schiera: 'Distribuisci le reclute fra le tue province. Le obbligatorie restano dove nascono.',
        costruisci: 'Spendi monete e risorse: edifici, navi, strade, unità temporanee.',
        attacca: 'Scegli da dove parti e chi colpisci. Puoi attaccare quante volte vuoi.',
        sposta: 'Sposta le truppe fra due tue province collegate via terra: pochi uomini più volte, o un\'armata intera in un colpo solo.'
    };

    function phaseOf(player) {
        if (PHASES.indexOf(player.fase) < 0) player.fase = PHASES[0];
        return player.fase;
    }

    function phaseIndex(player) { return PHASES.indexOf(phaseOf(player)); }

    // Errore se non siamo nella fase richiesta. Dice sempre dove siamo davvero:
    // "non puoi" senza il perché è la cosa che fa sembrare rotto il gioco.
    function requirePhase(player, fase) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        if (player.conquista) {
            return fail('Prima decidi come occupare ' + labelOf(player.conquista.toId) + ': la conquista è in sospeso.');
        }
        if (phaseOf(player) === fase) return null;
        return fail('Sei nella fase "' + PHASE_LABEL[phaseOf(player)] + '": ' +
            (PHASES.indexOf(fase) < phaseIndex(player)
                ? 'la fase "' + PHASE_LABEL[fase] + '" è già passata.'
                : 'arriva prima alla fase "' + PHASE_LABEL[fase] + '".'));
    }

    function labelOf(provId) {
        const path = E().path(provId);
        return path ? R().provinceLabel(path) : provId;
    }

    // Passa alla fase successiva. Uscendo dallo schieramento i rinforzi obbligatori
    // rimasti si posano d'ufficio: possono andare in un posto solo, tenerli in mano
    // sarebbe solo un modo di dimenticarseli.
    function nextPhase(player) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        if (player.conquista) {
            return fail('Prima decidi come occupare ' + labelOf(player.conquista.toId) + '.');
        }
        const i = phaseIndex(player);
        if (i >= PHASES.length - 1) return fail('Sei all\'ultima fase: da qui si chiude il turno.');

        let nota = '';
        if (PHASES[i] === 'schiera') {
            const forzate = forcePendingBound(player);
            if (forzate) {
                nota = ' (' + forzate + ' rinforzi obbligatori schierati d\'ufficio)';
                turnLog(player, { az: 'schiera-vincolate', n: forzate, auto: 'cambio fase' });
            }
        }
        player.fase = PHASES[i + 1];
        // REGISTRO DEL TURNO: entrando negli attacchi si fotografa il MENU — ogni
        // attacco di terra possibile con tutti gli uomini disponibili e la sua
        // probabilità — così dopo si vede cosa è stato scelto e cosa scartato.
        if (player.fase === 'attacca') {
            try {
                turnLog(player, { az: 'opzioni', chi: whoPlays(player), attacchi: attackOptions(player) });
                logAdvice(player, 'attacca');
            } catch (e) { console.warn('Registro del turno (opzioni):', e); }
        }
        E().refresh();
        E().save();
        return done('Fase ' + (i + 2) + ': ' + PHASE_LABEL[player.fase] + '.' + nota);
    }

    // ---------- avvio partita (admin) ----------

    // La partita nasce in DUE TEMPI (regola dell'utente): prima si PREPARA (si
    // sceglie chi controlla ogni regno e si generano i link), la partita resta
    // FERMA; poi, con calma, l'admin distribuisce i link e infine dà il VIA.
    //  - prepareGame: azzera l'economia al §11, presidia le neutrali, resetta
    //    calendario/fedi/chat e popola `ordine` (NON mischiato) lasciando
    //    `turnoDi = null`. Lo stato "preparata ma non avviata" è proprio
    //    `ordine` pieno + `turnoDi` null: nessun bot si muove, nessun umano agisce.
    //  - beginMatch: mischia l'ordine (Fisher-Yates), fissa il turno del primo e
    //    fa `beginTurn`. È il "via" vero.
    //  - startGame: i due tempi in uno, per retro-compatibilità.

    // Porta la partita ai valori iniziali del §11: 5 soldati per provincia
    // posseduta, 1000 monete, scorte a 0. NON avvia i turni — lascia la partita
    // pronta e ferma (ordine pieno, turnoDi null).
    function prepareGame(opts) {
        const players = R().players();
        players.forEach(pl => {
            pl.monete = 1000;
            pl.scorte = GR().emptyScorte();
            pl.recluteDaSchierare = 0;
            pl.recluteVincolate = {};
            pl.schierateTurno = {};
            // Il BINARIO STORICO riparte dal primo capitolo: una partita nuova
            // non eredita il punto a cui era arrivata la storia di quella prima.
            pl.capitolo = 1;
            pl.intensita = 'avanzare';
            pl.obiettiviCiclo = null;
            pl.obiettiviStorico = [];
            pl.cicliStorico = [];
            pl.obiettiviAvvisi = [];
            // Contatori sostenuti (§10): partita nuova, si riparte da zero.
            pl.conquisteNavali = 0;
            pl.popCiclo = [];
            pl.tassaCiclo = [];
            pl.commerciCiclo = 0;
            pl.puntiPrestigio = 0;
            pl.temporanei = {};
            pl.offerte = [];
            pl.spie = [];
            ['rottaVoci', 'rottaAcquisti', 'rottaVisione', 'rottaScambi', 'rottaDazi'].forEach(k => { delete pl[k]; });
            // MAGAZZINO E MANUTENZIONE: si riparte dal livello 1, senza debiti
            // né strutture dormienti.
            pl.magazzino = 1;
            pl.dormienti = [];
            pl.manutenzione = {};
            pl.welfareAvvisi = [];
            pl.fase = PHASES[0];
            pl.spostamentiRimasti = 1;
            pl.tipoSpostamento = null;
            pl.generaliMossi = {};
            pl.cannoniMossi = {};
            pl.conquista = null;
            // Partita nuova: nessun turno globale ancora aperto (idempotenza di
            // beginTurn). Senza, un beginStamp di una partita vecchia potrebbe
            // combaciare col turno 1 nuovo e SALTARE la produzione del primo turno.
            pl.beginStamp = -1;
            delete pl.cedi;
            E().ownedPaths(pl.name).forEach(path => {
                const cur = E().countPiece(path, 'soldato');
                E().addPiece(path, 'soldato', 5 - cur);
                E().setArmyColor(path, pl.color);
                E().redrawProvince(path);
            });
        });

        // Le terre di nessuno partono presidiate (2 soldati, +1 ogni 10 turni).
        garrisonNeutrals({ seed: true });

        // Il calendario degli eventi storici (js/events.js) riparte pulito: una
        // partita nuova non eredita orde o pestilenze da quella prima.
        if (R().setEventi) R().setEventi({ attivi: [], fatti: [] });

        // MODALITÀ SENZA IA (opts.senzaIA, da GameSetup.finalize quando tuttiUmani):
        // la partita non avrà bot. Si fissa qui, il choke point di ogni partita nuova,
        // così "Gioca con l'IA" la azzera e il preset tutti-umani la alza. Da qui gli
        // eventi che generano regni li fanno nascere in mano all'admin (bot:null).
        if (R().setSenzaIA) R().setSenzaIA(!!(opts && opts.senzaIA));

        // ...e con lui la mappa delle FEDI: gli scismi (Religions.SCHISMS) sono
        // sul calendario, quindi una partita che riparte dal turno 1 deve
        // ripartire dalle confessioni del Mille. Senza, la Riforma della partita
        // precedente restava scritta sulle province e quella nuova nasceva già
        // spaccata, con gli scismi a venire che non trovavano più nulla da
        // spezzare (e i vincoli di conquista di regni che non esistono più).
        if (R().resetReligions) R().resetReligions();

        // ...e con lui la POLITICA DEL REGNO (§8-bis). È sul calendario come
        // tutto il resto — le sedute del Consiglio e il ritorno all'Equilibrio
        // si contano per ciclo — quindi una partita che riparte dal turno 1
        // riparte dall'Equilibrio. Senza, il grado e i decreti della partita
        // precedente restavano addosso ai regni: si rivedeva un «Nobiltà forte»
        // al 1000 senza che nessun Consiglio l'avesse deciso, e un feudo con
        // una scadenza di tre decenni prima.
        R().players().forEach(p => {
            p.politica = 0;
            p.cavalieriDaSchierare = 0;
            p.cavGratisPulito = true;
            p.decretiCiclo = { ciclo: 0, sedute: {} };
            p.decretiAttivi = [];
            p.politicaTimbro = 0;
        });

        // La chat fra i giocatori (js/sync.js) si azzera con la partita nuova
        // (regola dell'utente): non è stato di gioco, ma appartiene alla partita
        // che si chiude. startGame è il choke point di ogni nuova partita (bottone
        // dell'editor e "Gioca con l'IA" passano entrambi di qui).
        if (typeof MultiplayerSync !== 'undefined' && MultiplayerSync.clearChat) {
            MultiplayerSync.clearChat();
        }
        // Backup e registri della partita che si chiude: archiviati, non persi.
        if (typeof MultiplayerSync !== 'undefined' && MultiplayerSync.archiveMatch) {
            MultiplayerSync.archiveMatch();
        }

        // Giocano solo i regni che hanno almeno una provincia. L'ordine NON si
        // mischia qui: lo farà beginMatch al "via". Popolarlo con turnoDi=null è
        // ciò che segna lo stato "preparata ma non avviata".
        const ordine = players.filter(pl => E().ownedPaths(pl.name).length).map(pl => pl.id);
        R().setTurnState(null, ordine, 0);
        E().refresh();
        // Partita NUOVA: il calendario torna al turno 1, cioè REGREDISCE. La
        // guardia anti-regressione di sync.js bloccherebbe la scrittura, quindi
        // qui si FORZA — è un reset voluto, non un tab arretrato.
        // `opts.deferSave`: chi arriva da setup.js (GameSetup.finalize) muta ancora
        // i regni DOPO prepareGame (codici d'invito, strade gratis, `nato`) e salva
        // lui alla fine — sempre FORZANDO. Salvare qui in mezzo scriverebbe uno
        // stato senza i codici d'invito, e nel multiplayer la plancia non
        // troverebbe più il regno assegnato dal link.
        if (!(opts && opts.deferSave)) (E().saveForced || E().save)();
        return done(ordine.length
            ? 'Partita pronta: ' + ordine.length + ' regni. Invia i link, poi premi 🏁 Avvia.'
            : 'Nessun regno ha province: assegnale prima dalla mappa.');
    }

    // Il VIA: sorteggia l'ordine di turno (Fisher-Yates: chi parte non è sempre
    // lo stesso regno, regola dell'utente), fissa il turno del primo e fa la
    // Fase 1. Se la partita non è stata preparata (ordine vuoto: es. mappa
    // dipinta a mano senza preset) prepara al volo, così il bottone 🏁 non è mai
    // morto.
    function beginMatch(opts) {
        let ordine = R().ordine();
        if (!ordine.length) {
            prepareGame({ deferSave: true });
            ordine = R().ordine();
        } else {
            ordine = ordine.slice();
        }
        // Lo stato `solo` nasce DOPO prepareGame (solo.js lo imposta fra i due
        // tempi): la catena di blocco del single player si posa qui. Alle altre
        // neutrali non cambia nulla (sono già alla quota del decennio).
        if (R().solo && R().solo()) garrisonNeutrals({ seed: true });
        for (let i = ordine.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [ordine[i], ordine[j]] = [ordine[j], ordine[i]];
        }
        R().setTurnState(ordine.length ? ordine[0] : null, ordine, 0);
        beginTurn();
        E().refresh();
        // Il calendario può essere appena regredito (partita preparata al turno
        // 1): si FORZA il salvataggio come in prepareGame.
        if (!(opts && opts.deferSave)) (E().saveForced || E().save)();
        return done(ordine.length
            ? 'Partita avviata: ' + ordine.length + ' regni in gioco.'
            : 'Nessun regno ha province: assegnale prima dalla mappa.');
    }

    // I due tempi in uno (retro-compatibilità): prepara e avvia di seguito.
    function startGame(opts) {
        prepareGame(Object.assign({}, opts, { deferSave: true }));
        return beginMatch(opts);
    }

    // ---------- ciclo del turno ----------

    // FASE 1 (§2): produzione automatica per il giocatore di turno.
    function beginTurn() {
        const player = R().players().find(p => p.id === R().turnoDi());
        if (!player) return fail('Nessun giocatore di turno.');

        // IDEMPOTENZA (regola dell'utente: "il giro rimbalzava e RICONTAVA il turno,
        // accumulando le reclute senza che io avessi giocato"). La produzione di un
        // turno va fatta UNA volta sola: se questo giocatore ha già aperto il turno
        // globale corrente (`beginStamp`), un nuovo beginTurn è un RIMBALZO di
        // turnoDi — si esce senza ri-produrre e SENZA azzerare la fase in corso, così
        // il giocatore non perde quel che stava facendo. Rete di sicurezza dietro le
        // guardie di monotonìa e del driver unico (app.js): anche se una arriva,
        // qui il danno (reclute/raccolto doppi) non si materializza.
        const turnoGlobale = R().turn();
        if (player.beginStamp === turnoGlobale) {
            return done('Turno di ' + player.name, { produzione: null, ripetuto: true });
        }
        player.beginStamp = turnoGlobale;
        // MAIL DEL TURNO (regola dell'utente): timbro d'inizio turno per il
        // conto delle 6h. Vive nello stato — non solo in memoria del driver —
        // così un riavvio del motore non azzera il cronometro. Solo se è
        // davvero l'apertura di un turno nuovo (dopo la guardia idempotente
        // di beginStamp), non a ogni rimbalzo.
        player.turnStartedAt = Date.now();

        // RICONCILIAZIONE DEI CORPI ORFANI (§Corpi di spedizione): il richiamo
        // normale è event-driven (expirePacts / breakPact / tradimento). Qui, a
        // inizio turno, si recuperano i corpi rimasti orfani per altre vie — un
        // patto d'accesso finito prima che la feature esistesse, o tolto con un
        // intervento admin — che senza questa spazzata resterebbero piantati su
        // suolo altrui per sempre. Stessa pergamena di rientro del richiamo.
        noticeCorpsReturn(reconcileOrphanCorps(player), null, null);

        // MODELLO CITTÀ (dal ciclo V): Fedeltà e rivolte PRIMA di tutto il
        // resto, così produzione e Popolarità vedono il regno già senza le città
        // ribelli. `cityInfo` è null fuori dal modello.
        const cityInfo = cityTurnStart(player);

        const paths = E().ownedPaths(player.name);
        const units = unitsOf(paths);
        const capital = R().getCapitalPathFor(player);
        const collegate = connectedOf(player);
        const pop = capital ? R().computePopularity(player, capital, collegate).totale : null;
        // PESTE (js/events.js): eventDecimate ha segnato le province dove sono
        // caduti uomini questo giro — la loro risorsa non si raccoglie. Letto e
        // svuotato qui, così vale una volta sola, per QUESTA produzione.
        const bloccoPeste = new Set(player.pesteBlocco || []);
        player.pesteBlocco = [];

        // POLITICA DEL REGNO (js/politics.js). Due cose vanno fatte PRIMA della
        // produzione, in quest'ordine: il ritorno di un passo verso
        // l'Equilibrio all'inizio del ciclo (i favori si dimenticano), e la
        // potatura dei decreti scaduti — se no un feudo finito terrebbe ferma
        // la provincia per un altro turno.
        politicsDrift(player, turnoGlobale);
        prunePolicyDecrees(player, turnoGlobale);
        const pol = policyContext(player, turnoGlobale);

        // MANUTENZIONE (§Manutenzione): le strutture rimaste DORMIENTI al conto
        // precedente non rendono — niente tasse né rinforzi da loro.
        const prod = GR().turnProduction(snapshotOf(player), collegate, units,
            player.tassazione, pop, bloccoPeste, pol, dormantMap(player),
            cityInfo ? cityTaxMap(cityInfo.report) : null);

        // FELICITÀ (§6.1, "Festa" — regola dell'utente, simmetrica alla Peste ma
        // di segno opposto): quante migliorie di Felicità il regno ha sulla
        // Capitale (0-5, stessa lettura di popularityFactors) decide il piano di
        // oggi (GameRules.joyTier). Da qui escono i tre campi che GameRules.costFor
        // legge per piegare i prezzi del turno: `festaRisorse` (tipi di risorsa
        // scontati, tier 3-5), `festaMalus` (regno scontento, tier 0-1) e
        // `festaBonusGrandi` (−50 monete sugli acquisti grandi, tier 5). I tipi
        // scontati si sorteggiano UNA volta a inizio turno, non a ogni costruzione,
        // così il prezzo sui tasselli resta STABILE invece di ballare a ogni render.
        // Dentro il turno lo si riallinea con refreshFesta(player, false) quando
        // cambiano le Felicità attive (costruzione, riattivazione, manutenzione).
        refreshFesta(player, true);
        delete player.festaCostruzioneBonus;   // ritirato: la Festa ora vive nel costo

        player.monete += prod.monete;
        GR().RES.forEach(k => { player.scorte[k] += prod.risorse[k]; });
        // +1 delle città specializzate (docs/regole/CITTA.md): si somma al raccolto.
        const specTot = cityInfo ? applySpecializations(player, cityInfo.report) : null;
        // Le libere si sommano a quelle avanzate dal turno prima; le vincolate
        // entrano nel serbatoio della loro provincia. Lo storico di cosa è stato
        // posato riparte da zero: si ritira solo dentro il proprio turno.
        player.recluteDaSchierare += prod.reclute;
        // Il cavaliere della «Nobiltà forte»: va nel SUO serbatoio, non in
        // quello delle reclute. È un CREDITO: in fase Costruisci la tessera
        // Cavaliere costa zero finché ce n'è uno (vedi `recruit`). Prima del ciclo II
        // i cavalieri non esistono ancora, quindi non ne arriva nessuno.
        // Quelli non presi SI ACCUMULANO (regola dell'utente, 2026-12-03).
        // Una volta sola si butta il credito vecchio: è quello maturato quando
        // il cavaliere non si poteva ancora prendere da nessuna parte (fino al
        // commit 1f8d624), e gonfiava il serbatoio con cavalieri di cicli prima
        // (l'Inghilterra se ne trovava 5 al primo turno di Nobiltà forte).
        if (!player.cavGratisPulito) {
            player.cavalieriDaSchierare = 0;
            player.cavGratisPulito = true;
        }
        let cavDono = 0;
        if (prod.cavalieri && GR().isUnlocked('cavaliere', turnoGlobale)) {
            cavDono += prod.cavalieri;
        }
        // I DONI DIFFERITI dei decreti (oggi: il cavaliere del Torneo, regola
        // dell'utente — arriva il turno dopo l'emanazione). Ognuno porta `dal`,
        // il turno globale dal quale si può consegnare. Il cavaliere entra nel
        // serbatoio da schierare come quello della «Nobiltà forte»; se i
        // cavalieri non sono ancora sbloccati (prima del ciclo II) resta in
        // attesa invece di andare perso.
        if (Array.isArray(player.decretiPendenti) && player.decretiPendenti.length) {
            const restano = [];
            player.decretiPendenti.forEach(g => {
                if (!g || (g.dal != null && turnoGlobale < g.dal)) { restano.push(g); return; }
                if (g.cavaliere) {
                    if (!GR().isUnlocked('cavaliere', turnoGlobale)) { restano.push(g); return; }
                    cavDono += g.cavaliere;
                }
            });
            player.decretiPendenti = restano;
        }
        player.cavalieriDaSchierare = (player.cavalieriDaSchierare || 0) + cavDono;
        const bound = boundPool(player);
        Object.keys(prod.vincolate || {}).forEach(id => {
            bound[id] = (bound[id] || 0) + prod.vincolate[id];
        });
        player.schierateTurno = {};
        const _vincNuove = Object.keys(prod.vincolate || {}).reduce((s, k) => s + (prod.vincolate[k] || 0), 0);

        // Le spie rientrate (§9.3) si tolgono dalla lista. La scadenza vale
        // comunque, anche senza questa riga — `Spies.active` la calcola a ogni
        // lettura: qui si fa solo ordine, così lo stato salvato non si trascina
        // dietro perlustrazioni di tre decenni fa.
        if (root.Spies) player.spie = root.Spies.active(player.spie, R().turn());

        // Manutenzione delle migliorie civiche (§6.1): ogni 5 turni globali un
        // contributo di 1 risorsa per edificio, auto-pagato DOPO la raccolta di
        // questo turno (così vale tutto ciò che si è accumulato nei 5 turni). Chi
        // resta scoperto va dormiente, poi crolla; l'esito va nella pergamena.
        // Una Felicità andata dormiente o crollata (o rimediata) cambia il piano
        // della Festa già ORA, non al turno dopo.
        if (maintainWelfare(player)) refreshFesta(player, false);
        // MANUTENZIONE DEL REGNO (§Manutenzione): ogni 4 turni (strutture) e 7 (truppe) il conto di
        // truppe e (da magazzino liv. 2) strutture; ogni turno i debiti aperti
        // si saldano da sé o costano un disertore.
        maintainKingdom(player);
        // SANITÀ DELLE CITTÀ (dal ciclo V): malati o nuovi arrivi. Dopo la
        // manutenzione, così una miglioria appena andata dormiente non conta più.
        cityHealth(player);

        // Le spedizioni in mare (§9.2, rotte lunghe) avanzano di una portata verso
        // la loro rotta: si sono mosse nell'intervallo, il giocatore le ritrova più
        // avanti. Va PRIMA di restituire, così la nebbia del turno le vede già lì.
        advanceExpeditions(player);

        // Il turno riparte sempre dalla prima fase, con lo spostamento di nuovo
        // disponibile e nessuna conquista in sospeso.
        player.fase = PHASES[0];
        const _cicloSp = Math.floor((turnoGlobale - 1) / 10);
        player.spostamentiRimasti = _cicloSp >= 2 ? 3 : 1;
        player.tipoSpostamento = null;
        // Il GENERALE (regola dell'utente): fino a 2 spostamenti di fila per
        // turno. { idProvinciaDoveSta: quanti ne ha già fatti }.
        player.generaliMossi = {};
        // I CANNONI: uno spostamento a turno (cannonsMoved).
        player.cannoniMossi = {};
        player.conquista = null;
        player.capitalePresa = null;

        // Contatori SOSTENUTI del ciclo (§10, richiesta dell'utente): la
        // Popolarità e la tassazione di QUESTO turno entrano nelle liste che
        // `turniPopolarita`/`turniTassaDura` leggono; closeCycle le azzera a fine
        // giro. Cap prudenziale (un ciclo è ~10 turni per regno).
        if (!Array.isArray(player.popCiclo)) player.popCiclo = [];
        if (!Array.isArray(player.tassaCiclo)) player.tassaCiclo = [];
        player.popCiclo.push(pop == null ? 0 : pop);
        player.tassaCiclo.push(player.tassazione || 'normale');
        while (player.popCiclo.length > 20) player.popCiclo.shift();
        while (player.tassaCiclo.length > 20) player.tassaCiclo.shift();

        // REGISTRO DEL TURNO: da dove parte il regno — chi lo gioca, quante
        // reclute gli arrivano (e quante ne aveva avanzate), quanto incassa, e
        // il FRONTE che ha davanti mentre decide dove schierare. Per un regno
        // non-bot anche il CONSIGLIO: dove avrebbe schierato l'IA al suo posto.
        try {
            turnLog(player, {
                az: 'inizio', f: null, chi: whoPlays(player), province: paths.length,
                libere: prod.reclute, avanzate: player.recluteDaSchierare - prod.reclute,
                vincolate: _vincNuove, cavalieri: player.cavalieriDaSchierare || 0,
                entrate: prod.monete, cassa: player.monete, popolarita: pop,
                soldati: E().ownedPaths(player.name).reduce((s, p) => s + E().countPiece(p, 'soldato'), 0),
                fronte: frontOf(player)
            });
            logAdvice(player, 'schiera');
        } catch (e) { console.warn('Registro del turno (inizio):', e); }
        pruneReadNotices(player);

        return done('Turno di ' + player.name, Object.assign({ produzione: prod },
            cityInfo ? { citta: { ribelli: cityInfo.ribelli, specializzazioni: specTot } } : null));
    }

    // FASE 3 (§2): scadono i temporanei, passa il turno. Chiuso il giro,
    // avanza il turno globale (l'anno) e il giro riparte dallo stesso primo (ordine fisso, §2.1).
    // ---------- OBIETTIVI: la chiusura di un ciclo (§10, js/objectives.js) ----------
    // Il calendario è entrato in un ciclo nuovo. Qui, e SOLO qui, si fanno i
    // conti del ciclo che si chiude: si congela la spunta (una fotografia VERA,
    // non una rivalutazione a posteriori come faceva il render della plancia),
    // si scrive il profilo del regno, si muove il puntatore sul binario e si
    // genera l'assegnazione del ciclo nuovo. Sta nel blocco `giroFinito` di
    // endTurn DOPO eventi, scismi, razzie e rifornimenti, così il profilo e le
    // soglie nuove partono dallo stato con cui il ciclo nuovo comincia davvero.
    // La SPUNTA del ciclo chiuso invece no: quella si prende prima degli
    // eventi (grabAssignments), sulla mappa com'era a fine ciclo.
    const PROFILE_MAX = 12;

    // Le assegnazioni IN CORSO, lette prima che il calendario si muova. Da
    // `advanceGlobalTurn` in poi il ciclo è quello nuovo, e qualunque render
    // che passi di lì (un evento, uno scisma, una razzia: tutti ridisegnano)
    // rigenererebbe l'assegnazione per il ciclo nuovo, cancellando le soglie
    // con cui il ciclo che si chiude era cominciato. Si fotografa prima.
    // Si fotografa anche `capitolo`/`intensita`: il render intermedio (fra
    // advanceGlobalTurn e closeCycle) fa scattare la migrazione di
    // `ensureAssignment` (app.js), che ALZA `player.capitolo` al numero del
    // ciclo nuovo IN ANTICIPO. Se poi `passo` (in closeCycle) leggesse quel
    // valore già gonfiato, farebbe `+1` una seconda volta e il capitolo
    // correrebbe un passo avanti al ciclo per tutta la partita (il capitolo 2
    // saltato). `passo` deve ricevere il capitolo com'era DURANTE il ciclo che
    // si chiude, non quello del render intermedio: lo si legge da qui.
    // Con `chiuso` (il ciclo che sta per chiudersi) si fotografa anche la
    // SPUNTA, cioè lo stato della mappa a fine ciclo, prima che gli eventi del
    // decennio nuovo lo tocchino (regola dell'utente, bug della Francia al
    // turno 10→11): la Prima Crociata drena proprio gli uomini radunati sulla
    // costa mediterranea che l'obiettivo fr1 chiedeva, e valutando DOPO
    // l'evento il regno perdeva il Primario — prestigio e leva — per aver
    // fatto esattamente quel che gli era stato chiesto. Il ciclo si giudica
    // su come lo si è chiuso, non su quel che il ciclo nuovo ne fa.
    function grabAssignments(chiuso) {
        const m = {};
        R().players().forEach(p => {
            const a = p.obiettiviCiclo || null;
            let snap = null;
            if (chiuso && R().objectiveContext) {
                const ctx = R().objectiveContext(p);
                const suo = a && Array.isArray(a.items) && a.items.length && a.ciclo === chiuso;
                snap = suo ? OB().evaluate(a, ctx) : OB().evaluate(p.name, ctx, chiuso);
            }
            m[p.id] = { a: a, capitolo: p.capitolo || 0, intensita: p.intensita, snap: snap };
        });
        return m;
    }

    function closeCycle(nuovoCiclo, assegnazioni) {
        if (!OB() || !R().objectiveContext) return null;
        const chiuso = nuovoCiclo - 1;
        const esiti = [];
        R().players().forEach(player => {
            const ctx = R().objectiveContext(player);
            const grabbed = assegnazioni ? assegnazioni[player.id] : null;
            const a = (grabbed && grabbed.a) || player.obiettiviCiclo;
            // Il capitolo/intensità com'erano DURANTE il ciclo che si chiude,
            // fotografati prima che il render intermedio potesse gonfiare
            // `player.capitolo` (vedi grabAssignments). È questo che `passo` deve
            // far avanzare, non il valore già alzato dalla migrazione.
            const capPrima = (grabbed && grabbed.capitolo) || player.capitolo || chiuso;
            const intPrima = (grabbed && grabbed.intensita) || player.intensita;
            // 1. i conti del ciclo che si chiude. Si valuta l'ASSEGNAZIONE, cioè
            //    le soglie con cui il ciclo era cominciato; senza (regno appena
            //    nato, salvataggio vecchio) si ricade sul binario.
            //    La spunta presa PRIMA degli eventi (grabAssignments) vince: qui
            //    la mappa è già quella del decennio nuovo. Si rivaluta solo per
            //    un regno che allora non c'era (nato da un evento adesso).
            const suo = a && Array.isArray(a.items) && a.items.length && a.ciclo === chiuso;
            const snap = (grabbed && grabbed.snap)
                || (suo ? OB().evaluate(a, ctx) : OB().evaluate(player.name, ctx, chiuso));
            let leva = 0;
            // UN TAPPO DA TOGLIERE. Fra advanceGlobalTurn e questo punto passano
            // eventi, scismi e razzie, e più d'uno RIDISEGNA: il render della
            // plancia rivaluta gli obiettivi (Risiko.objectivesFor), vede il ciclo
            // nuovo e archivia d'ufficio quello appena chiuso (backfillCycles, la
            // migrazione dei salvataggi vecchi) — senza leva, perché una
            // ricostruzione a posteriori non versa uomini a nessuno. Il record
            // provvisorio faceva poi da tappo alla guardia qui sotto e LA LEVA NON
            // ARRIVAVA MAI. La fotografia vera è questa: si butta quella di
            // ripiego, punti di prestigio compresi, e si riarchivia davvero.
            const prov = player.obiettiviStorico.findIndex(h => h.ciclo === chiuso && h.backfill);
            if (prov >= 0) {
                const vecchio = player.obiettiviStorico.splice(prov, 1)[0];
                player.puntiPrestigio = Math.max(0,
                    (player.puntiPrestigio || 0) - (vecchio.punti || 0));
            }
            if (snap && !player.obiettiviStorico.some(h => h.ciclo === snap.ciclo)) {
                const rec = R().archiveObjectives(player, snap);
                // 1-bis. LA LEVA (regola dell'utente): un obiettivo compiuto vale
                //     altrettanti SOLDATI, versati nel serbatoio delle reclute
                //     LIBERE. Le libere si sommano a quelle avanzate e non
                //     scadono (beginTurn), quindi il regno se le ritrova pronte
                //     nella fase «schiera» del suo PRIMO turno del ciclo nuovo —
                //     questo giro si è appena chiuso, il prossimo che apre è già
                //     quello. Vale per tutti: i bot le spendono da sé, perché
                //     deployPlan legge lo stesso serbatoio.
                leva = OB().leva ? OB().leva(snap) : 0;
                if (leva > 0) {
                    player.recluteDaSchierare = (player.recluteDaSchierare || 0) + leva;
                    turnLog(player, { az: 'leva', n: leva, ciclo: chiuso, f: null });
                    if (rec) rec.leva = leva;
                    if (!Array.isArray(player.obiettiviAvvisi)) player.obiettiviAvvisi = [];
                    player.obiettiviAvvisi.push({
                        ciclo: chiuso, leva: leva,
                        punti: snap.punti, puntiMax: snap.puntiMax,
                        fatti: snap.items.filter(i => i.completato)
                            .map(i => ({ titolo: i.titolo, punti: i.punti })),
                        turno: R().turn(), letto: false
                    });
                    while (player.obiettiviAvvisi.length > 8) player.obiettiviAvvisi.shift();
                }
            }
            // 1-ter. LA LEVA DI DOTTRINA (regola dell'utente): un regno d'evento
            //     SENZA binario storico non incassa la leva degli obiettivi
            //     (leva resta 0). La sua dottrina può dichiarare un bonus fisso di
            //     reclute libere a fine ciclo (i Selgiuchidi: 5), versato qui come
            //     la leva vera così cresce di pari passo coi regni che gli
            //     obiettivi ce li hanno. I bot le spendono da sé (deployPlan).
            //     Chi ha un binario (i Selgiuchidi dal ciclo IV) non la prende più:
            //     un ciclo a zero obiettivi non deve valere 5 reclute di consolazione.
            // Conta il binario del ciclo CHE SI CHIUDE: il Portogallo, il Mali e
            // i Mongoli hanno il primo capitolo al ciclo V, e il IV lo chiudono
            // ancora con la leva di dottrina.
            const conBinario = OB().hasChapterFor
                ? OB().hasChapterFor(player.name, chiuso) : OB().chapterCount(player.name) > 0;
            if (leva === 0 && DC() && !conBinario) {
                const bonus = DC().cycleLevy(player.name);
                if (bonus > 0) {
                    player.recluteDaSchierare = (player.recluteDaSchierare || 0) + bonus;
                    turnLog(player, { az: 'leva', n: bonus, dottrina: true, ciclo: chiuso, f: null });
                    if (!Array.isArray(player.obiettiviAvvisi)) player.obiettiviAvvisi = [];
                    player.obiettiviAvvisi.push({
                        ciclo: chiuso, leva: bonus, dottrina: true,
                        punti: 0, puntiMax: 0, fatti: [],
                        turno: R().turn(), letto: false
                    });
                    while (player.obiettiviAvvisi.length > 8) player.obiettiviAvvisi.shift();
                }
            }
            // 2. il profilo su cui si misura la performance del regno.
            const prof = R().objectiveProfile(player);
            prof.ciclo = chiuso;
            prof.capitolo = capPrima;
            prof.obiettiviFatti = snap ? snap.items.filter(i => i.completato).length : 0;
            player.cicliStorico.push(prof);
            while (player.cicliStorico.length > PROFILE_MAX) player.cicliStorico.shift();
            // 3. IL PUNTATORE. Chi ha compiuto il capitolo passa al pezzo di
            //    storia successivo; chi non ce l'ha fatta lo rifà a voce più
            //    bassa; chi è crollato torna indietro. Il ritmo del ciclo appena
            //    chiuso allunga o accorcia il passo delle soglie.
            const prec = player.cicliStorico.length > 1
                ? player.cicliStorico[player.cicliStorico.length - 2] : null;
            const ritmo = OB().ritmoDa(prof, prec);
            const mossa = OB().passo({
                primarioFatto: !!(snap && snap.items[0] && snap.items[0].completato),
                fatti: prof.obiettiviFatti,
                intensita: intPrima,
                province: prof.province,
                provincePrec: prec ? prec.province : null,
                capitalePersa: !!(prec && prec.capitale && !prof.capitale),
                capitolo: capPrima,
                ciclo: nuovoCiclo,
                capitoli: OB().chapterCount(player.name)
            });
            player.capitolo = mossa.capitolo;
            player.intensita = mossa.intensita;
            // NESSUN capitolo si salta MAI (regola dell'utente: un obiettivo con
            // un gancio storico — e in particolare uno da cui dipende un evento
            // strutturato, come la leva a Home Counties da cui parte la
            // Crociata inglese — non può sparire perché il regno ha corso). Il
            // capitolo avanza SEMPRE di uno soltanto (`passo`, sopra); un regno
            // che ha già superato l'ancora più ambiziosa del pezzo che sta per
            // ricevere non riceve il pezzo DOPO, riceve lo STESSO pezzo con
            // l'asticella alzata oltre quel che ha già in tasca — è `soglia` a
            // farlo (la banda si allunga fino al tetto naturale del template
            // quando il ratchet la supera) e, per le conquiste di regione, è
            // l'eventuale `arg.oltre` del capitolo a far traboccare la mira
            // nella regione storicamente successiva quando quella scritta è
            // già tutta sua PRIMA ancora di iniziare il capitolo (vedi
            // `Objectives.generate`/`withOverflow`). Qui non c'è più nessuno
            // scatto da applicare: prima esisteva (`Objectives.superato`, oggi
            // non più chiamato da qui) e faceva sparire il capitolo invece di
            // renderlo più duro — la Francia dei Cent'Anni finiva a chiedere i
            // confini sul Reno due secoli prima del tempo, e un regno che
            // correva perdeva per sempre gli obiettivi legati a un evento.
            // 4. l'assegnazione del ciclo nuovo, calibrata sullo stato di adesso.
            player.obiettiviCiclo = OB().generate(player.name, ctx, {
                ciclo: nuovoCiclo, capitolo: player.capitolo,
                intensita: player.intensita, ritmo: ritmo,
                turno: R().turn(), calibra: true,
                // Single player: obiettivi dai mazzi (js/objectives-solo.js).
                solo: R().solo ? R().solo() : null,
                // Com'è andato il ciclo appena chiuso: nel single player la
                // difficoltà del prossimo parte da qui (gradoDi).
                esito: snap ? { punti: snap.punti, puntiMax: snap.puntiMax,
                    province: prof.province, provincePrec: prec ? prec.province : null } : null,
                eventi: (R().eventi && R().eventi() && R().eventi().fatti) || []
            });
            // I contatori per-ciclo (Popolarità/tassazione turno per turno) hanno
            // fatto il loro dovere per il ciclo appena valutato: si azzerano per
            // il ciclo nuovo (§10). Le conquiste navali restano — sono cumulative.
            player.popCiclo = [];
            player.tassaCiclo = [];
            player.commerciCiclo = 0;      // la rotta commerciale si riapre ogni ciclo
            if (snap) esiti.push({
                regno: player.name, punti: snap.punti, puntiMax: snap.puntiMax, leva: leva,
                motivo: mossa.motivo, capitolo: player.capitolo, intensita: player.intensita
            });
        });
        return { ciclo: chiuso, esiti: esiti };
    }

    // ---------- CEDI IL PASSO (regola dell'utente, 2026-12-21) ----------
    // Un regno affidato a un 🔗 Player può lasciar giocare il seguente e rientrare
    // più tardi NELLO STESSO GIRO. Una volta a giro, e solo prima di aver mosso.
    // Lo fa il motore dopo GameRules.CEDI_MS se il turno non è stato aperto, o il
    // giocatore col bottone. Gioca sempre un regno solo alla volta.
    // Chi cede da sé SLITTA DI UNO: rientra appena un altro regno ha finito il
    // turno. Chi è stato scavalcato dal motore rientra quando si fa vivo (o ultimo).
    //   player.cedi = { turno, attesa, auto, usato, maturo }
    //     turno  = turno globale in cui ha ceduto (è anche il "già usato")
    //     attesa = true finché deve ancora rientrare
    //     usato  = ms tolti dalle 6 ore al rientro (GameRules.turnUsedMs)
    //     maturo = da quando ha ceduto, un altro regno ha finito il turno
    // La produzione è già stata fatta all'apertura: al rientro beginTurn è
    // idempotente e non la ripete. Il giro non si chiude finché c'è chi attende.
    function inAttesa(p) {
        return !!(p && p.cedi && p.cedi.attesa && p.cedi.turno === R().turn());
    }
    function cessioniNelGiro() {
        const t = R().turn();
        const ord = R().ordine();
        return R().players().some(p => p.cedi && p.cedi.turno === t && ord.includes(p.id));
    }
    // Chi gioca dopo `uscente` quando in questo giro qualcuno ha ceduto: prima chi
    // attende ed è pronto, poi chi non ha ancora giocato, infine chi attende e non
    // si è fatto vivo. null = hanno giocato tutti.
    function prossimoNelGiro(uscente) {
        const ord = R().ordine(), primo = R().primoDelGiro() || 0, t = R().turn();
        const fila = ord.slice(primo).concat(ord.slice(0, primo))
            .filter(id => id !== uscente)
            .map(id => R().players().find(p => p.id === id)).filter(Boolean);
        const attesa = fila.filter(inAttesa);
        const pronto = attesa.find(p => p.cedi.auto ? (R().turnReady && R().turnReady(p)) : p.cedi.maturo);
        if (pronto) return { id: pronto.id, assente: false };
        const nuovo = fila.find(p => p.beginStamp !== t);
        if (nuovo) return { id: nuovo.id, assente: false };
        return attesa.length ? { id: attesa[0].id, assente: true } : null;
    }
    // Il turno torna a chi attendeva: cronometro da capo (lo riconsegna il motore),
    // meno il tempo già usato.
    function rientra(id) {
        const p = R().players().find(x => x.id === id);
        if (!inAttesa(p)) return;
        p.cedi.attesa = false;
        p.turnStartedAt = Date.now();
        p.turnClockAt = 0;
        p.turnClockFor = -1;
    }
    // Voci del registro che nascono da sole all'apertura (i rinforzi obbligatori li
    // posa la plancia appena si apre): non sono mosse.
    const VOCI_D_UFFICIO = new Set(['inizio', 'leva', 'diserzione', 'malattia', 'consiglio', 'opzioni', 'schiera-vincolate']);
    function canCede(player) {
        if (!player || player.id !== R().turnoDi()) return fail('Puoi cedere il passo solo quando tocca a te.');
        if (player.bot || player.controllo !== 'player' || (R().solo && R().solo()))
            return fail('Cedere il passo vale solo per i regni affidati a un giocatore online.');
        const t = R().turn();
        if (player.beginStamp !== t) return fail('Il turno non è ancora stato aperto.');
        if (player.cedi && player.cedi.turno === t) return fail('Hai già ceduto il passo in questo giro.');
        if (phaseOf(player) !== PHASES[0] || (player.registro || []).some(v => v.t === t && !VOCI_D_UFFICIO.has(v.az)))
            return fail('Hai già cominciato a giocare: il passo si cede solo prima di muovere.');
        const chi = prossimoNelGiro(player.id);
        if (!chi || chi.assente) return fail('Gli altri hanno già giocato: non c\'è nessuno a cui cedere il passo.');
        return done('', { a: chi.id });
    }
    function cediPasso(player, opts) {
        const ok = canCede(player);
        if (!ok.ok) return ok;
        const auto = !!(opts && opts.auto);
        player.cedi = { turno: R().turn(), attesa: true, auto, usato: GR().CEDI_MS };
        turnLog(player, { az: 'cede-passo', auto });
        rientra(ok.a);
        R().setTurnState(ok.a, R().ordine(), R().primoDelGiro());
        beginTurn();
        E().refresh();
        E().save();
        const chi = R().players().find(p => p.id === ok.a);
        return done(player.name + ' cede il passo: ora tocca a ' + (chi ? chi.name : '…') + '.', { a: ok.a, auto });
    }

    function endTurn() {
        const ordine = R().ordine();
        if (!ordine.length) return fail('La partita non è stata avviata.');

        const player = R().players().find(p => p.id === R().turnoDi());
        // I rinforzi degli edifici sono obbligatori: se il giocatore chiude il turno
        // senza averli posati li si schiera d'ufficio, invece di bloccarlo o di
        // lasciarli evaporare.
        const forzate = player ? forcePendingBound(player) : 0;
        if (forzate) turnLog(player, { az: 'schiera-vincolate', n: forzate, auto: 'fine turno' });
        // Conquista lasciata a metà: i superstiti restano tutti nella provincia
        // presa (è già la situazione sulla mappa), si chiude solo la pratica.
        if (player) { player.conquista = null; player.capitalePresa = null; expireTemporaries(player); }
        // MAGAZZINO (§Magazzino): l'eccedenza oltre il tetto si vende ora, a
        // fine turno di chi ha giocato.
        if (player) applyWarehouseCap(player);
        // ULTIMATUM DI GUERRA: un turno d'attesa in più per chi deve rispondere.
        if (player) warUltimatumTick(player);

        let idx = ordine.indexOf(R().turnoDi());
        // Chi chiude il turno è stato appena eliminato (e tolto dal giro): si
        // riparte da dove stava, così tocca al regno che lo seguiva.
        if (idx < 0 && player && player.eliminato && player.eliminato.posto >= 0) idx = player.eliminato.posto - 1;
        const primo = R().primoDelGiro();
        const nextIdx = (idx + 1) % ordine.length;

        // Giro completo quando si torna a chi lo ha aperto.
        // Se in questo giro qualcuno ha ceduto il passo la posizione non basta:
        // si guarda chi manca (prossimoNelGiro).
        const cessioni = cessioniNelGiro();
        if (cessioni) R().players().filter(inAttesa).forEach(p => { p.cedi.maturo = true; });
        const dopo = cessioni ? prossimoNelGiro(R().turnoDi()) : null;
        const giroFinito = cessioni ? !dopo : nextIdx === primo;
        let neutrali = null;
        let scadute = 0;
        let razzie = null;
        let scismi = null;
        let cicli = null;
        if (giroFinito) {
            const turnoPrima = R().turn();
            // Se questo giro chiude un ciclo, la spunta si prende ADESSO, a mappa
            // ancora del ciclo vecchio (vedi grabAssignments).
            const chiude = OB() && OB().cycleOfTurn(turnoPrima + 1) > OB().cycleOfTurn(turnoPrima)
                ? OB().cycleOfTurn(turnoPrima) : null;
            const assPrima = OB() ? grabAssignments(chiude) : null;
            R().advanceGlobalTurn();
            // Nuovo decennio: gli EVENTI STORICI (js/events.js) scattano e
            // ticchettano PRIMA di scismi, razzie e rifornimenti — così un'orda
            // appena arrivata è già sulla mappa quando le neutrali si ricalcolano.
            applyEvents(R().turn());
            tickEvents(R().turn());
            // Nuovo decennio: uno SCISMA può spezzare una fede (Religions.SCHISMS).
            // È un fatto di cronaca globale: app.js srotola la pergamena da sé.
            scismi = R().applySchisms ? R().applySchisms(R().turn()) : null;
            // Nuovo decennio: le carovane rimaste senza risposta tornano a casa
            // con la merce (§7) — il pegno non resta appeso all'infinito.
            scadute = expireTrades();
            // ...e le alleanze a tempo giunte a scadenza si sciolgono da sé,
            // gratis, avvisando entrambi i firmatari (§Diplomazia).
            expirePacts();
            // ...le GUERRE DICHIARATE: rate dei debiti, capi senza più terre,
            // archivio delle guerre concluse (§Guerra).
            tickWars();
            // ...le carovane delle rotte commerciali partono (§7): scambio di merci,
            // +50 monete a testa, razzie dei terzi, corridoi interrotti.
            runTradeRoutes(turnoPrima);
            // ...lotti e ordini delle rotte navali scaduti tornano a casa.
            navalSweep(true);
            // ...e i gridi d'aiuto rimasti senza risposta si spengono (§Diplomazia).
            expireHelpRequests();
            // Aggiorna ULTIMO CONFINE (§2A ciclo 3) e REGNI CONOSCIUTI (§3 ciclo 3):
            // per ogni coppia di regni che condivide un confine di terra ADESSO,
            // registra il turno corrente (ancora quello precedente all'avanzamento)
            // e aggiungi entrambi ai rispettivi regniConosciuti — una volta conosciuto,
            // il regno resta raggiungibile diplomaticamente per sempre.
            (function aggiornaConfini() {
                const turn = turnoPrima;
                const pls = R().players().filter(p => R().ownedPaths(p.name).length);
                for (let i = 0; i < pls.length; i++) {
                    for (let j = i + 1; j < pls.length; j++) {
                        const a = pls[i], b = pls[j];
                        const pathsA = R().ownedPaths(a.name);
                        const pathsB = R().ownedPaths(b.name);
                        const confinano = pathsA.some(pa =>
                            pathsB.some(pb => R().areLandAdjacent ? R().areLandAdjacent(pa.id, pb.id)
                                : (window.NEIGHBORS_LAND && window.NEIGHBORS_LAND[pa.id] && window.NEIGHBORS_LAND[pa.id].includes(pb.id))));
                        if (confinano) {
                            a.ultimoConfine[b.id] = turn;
                            b.ultimoConfine[a.id] = turn;
                            if (!a.regniConosciuti.includes(b.id)) a.regniConosciuti.push(b.id);
                            if (!b.regniConosciuti.includes(a.id)) b.regniConosciuti.push(a.id);
                        }
                    }
                }
            })();
            // Le terre di nessuno di fede diversa razziano PRIMA del rifornimento,
            // così colpiscono a piena forza (§ religione).
            razzie = neutralRaids(R().turn());
            // Nuovo decennio: le terre di nessuno crescono SOLO se scatta la soglia
            // dei 10 turni, e la crescita si aggiunge a ciò che resta — non ripiana
            // le perdite in battaglia (garrisonNeutrals è additivo, regola
            // dell'utente): una neutrale bastonata non torna a quota da sola.
            neutrali = garrisonNeutrals();
            // Il calendario può essere entrato in un CICLO nuovo (§10): si
            // chiudono i conti di quello appena finito e si assegnano gli
            // obiettivi del prossimo. Ultimo della catena apposta: il profilo e
            // le soglie nuove devono vedere orde, scismi e razzie già applicati
            // (la spunta del ciclo chiuso è già stata presa, in assPrima).
            if (OB()) {
                const cicloOra = OB().cycleOfTurn(R().turn());
                if (cicloOra > OB().cycleOfTurn(turnoPrima)) cicli = closeCycle(cicloOra, assPrima);
            }
            // Un evento può aver aggiunto un regno all'ordine (spawnKingdom): rileggo
            // la lista VIVA, così il nuovo regno entra nel giro invece di essere
            // clobberato dalla copia locale catturata a inizio funzione. L'append è
            // in coda, quindi `primo` (indice sul prefisso) resta valido.
            // L'ordine sorteggiato all'avvio resta FISSO (regola dell'utente): il
            // primo del giro non ruota, ogni giro riparte da chi ha aperto il primo.
            const ordAfter = R().ordine();
            R().setTurnState(ordAfter[primo], ordAfter, primo);
        } else {
            if (dopo) rientra(dopo.id);
            applyEvents(R().turn(), true);
            // Stessa cautela del giro finito: un regno appena nato è già in coda.
            const ordVivo = R().ordine().length > ordine.length ? R().ordine() : ordine;
            R().setTurnState(dopo ? dopo.id : ordine[nextIdx], ordVivo, primo);
        }

        const res = beginTurn();
        E().refresh();
        E().save();
        // Nuovo decennio: BACKUP dell'intero stato a inizio turno (§salvataggi
        // robusti). Un documento per turno in games/main/turns, scritto una volta,
        // così si può sempre ricaricare la partita da un turno precedente se
        // qualcosa la danneggia. Solo a giro finito: dentro un giro il turno non
        // cambia, e un backup per ogni fine-turno del singolo giocatore sarebbe
        // rumore.
        if (giroFinito && E().backupTurn) E().backupTurn(R().turn());
        // ...e l'ARCHIVIO PERMANENTE del registro del turno appena chiuso (il
        // registro sul record tiene solo 2 turni; per educare i bot serve tutto).
        if (giroFinito && E().archiveLog) {
            try { E().archiveLog(R().turn() - 1); } catch (e) { console.warn('Archivio registro:', e); }
        }
        const nota = forzate ? ' (' + forzate + ' rinforzi obbligatori schierati d\'ufficio)' : '';
        const notaN = (neutrali && neutrali.province)
            ? ' Le terre di nessuno salgono a ' + neutrali.target + ' soldati.' : '';
        const notaC = scadute
            ? ' ' + scadute + (scadute === 1 ? ' proposta di commercio è scaduta' : ' proposte di commercio sono scadute') + '.'
            : '';
        const notaR = (razzie && razzie.perse)
            ? ' Le terre di nessuno ne riprendono ' + razzie.perse + '.' : '';
        return done((giroFinito ? 'Giro completato: nuovo turno.' : 'Turno passato.') + nota + notaN + notaC + notaR,
            { produzione: res.produzione, neutrali, scadute,
              razzie: (razzie && razzie.razzie) || [], scismi: scismi || [], cicli });
    }

    // ---------- EVENTI STORICI (js/events.js) ----------
    // L'unico posto che APPLICA il calendario degli eventi, come applySchisms per
    // gli scismi e neutralRaids per le terre di nessuno. Un evento ha tre agganci
    // — onStart/onRound/onEnd — che chiamano i mutatori di `ctx` (qui sotto): così
    // l'orchestrazione si legge nel descrittore, ma le scritture restano in questo
    // modulo. Lo stato che PERSISTE (fronte dell'orda, focolai, regni spawnati)
    // vive in R().eventi() = { attivi:[{id,dal,fino,stato}], fatti:[id…] }; `fatti`
    // è la guardia anti-doppio-scatto — uno spawn NON è idempotente.
    function eventsBook() {
        const book = (EV() && Array.isArray(EV().EVENTS)) ? EV().EVENTS : [];
        // Single player: in gioco solo i 10 regni iniziali + i 3 nati dopo
        // (regola dell'utente, 2026-12-09) — niente Nordici, Delhi, Giappone, Siam.
        const solo = R().solo ? R().solo() : null;
        const fuori = EV() && EV().SOLO_ESCLUSI;
        return (solo && fuori) ? book.filter(e => !fuori.has(e.id)) : book;
    }
    function eventStore() {
        const s = R().eventi ? R().eventi() : null;
        if (s && Array.isArray(s.attivi) && Array.isArray(s.fatti)) return s;
        const fresh = { attivi: [], fatti: [] };
        if (R().setEventi) R().setEventi(fresh);
        return fresh;
    }

    // La superficie stretta e DICHIARATA che gli agganci usano per toccare lo
    // stato. Cresce man mano che si specificano i singoli eventi: i mutatori
    // non ancora serviti restano segnaposto che falliscono a voce alta, così un
    // evento che li usi prima del tempo si vede subito.
    function eventTodo(nome) {
        throw new Error('ctx.' + nome + ' non ancora implementato (impianto eventi).');
    }
    function makeEventCtx(rec, turn) {
        return {
            turn,
            state: rec.stato,          // lo stato persistente DI QUESTO evento
            map: E(),                  // lettura mappa: non muta niente
            R: R(),
            // MODALITÀ SENZA IA: gli agganci d'evento (es. il "grande passo" dell'Orda
            // che riassegna una strategia) la leggono per non ridare un regno all'IA.
            senzaIA: !!(R().senzaIA && R().senzaIA()),
            // Pergamena a inizio turno ai regni toccati (rispetta la nebbia in
            // player-board), come gli editti: vive in player.eventiAvvisi.
            notify: (regni, avviso) => eventNotify(regni, avviso),
            // CROCIATE: `muster` raduna l'oste che trova in un punto solo (§5,
            // niente ripiego sul resto del regno — vedi eventMuster); `assault`
            // la sbarca all'assalto di una provincia (§9.2, terreno del
            // difensore); `pact` lega due regni (bondPact, su entrambi).
            muster: (regno, opts) => eventMuster(regno, opts),
            assault: (regno, metaId, host) => eventAssault(regno, metaId, host),
            pact: (a, b, tipo) => eventPact(a, b, tipo),
            // MONGOLI: crea un nuovo regno a partita in corso, gli posa le province
            // di partenza con un esercito e lo infila nell'ordine dei turni.
            spawnKingdom: (spec) => eventSpawnKingdom(spec),
            // IL RITIRO: le province di un regno tornano terre di nessuno (tranne
            // quelle che tiene), con un presidio fisso.
            release: (regno, opts) => eventRelease(regno, opts),
            // Le ONDATE dell'Orda: un'armata di rinforzo cala sulla punta della marcia.
            reinforce: (regno, opts) => eventReinforce(regno, opts),
            // PESTE: applica il piano di GameRules.plagueTier a un regno (Capitale
            // e/o provincia più popolosa) e segna le province colpite per il
            // blocco della raccolta di questo turno (§eventi, beginTurn).
            decimate: (regno, piano) => eventDecimate(regno, piano),
            // --- mutatori ancora da implementare (Cent'Anni) ---
            despawnKingdom: () => eventTodo('despawnKingdom'),
            dropArmy: () => eventTodo('dropArmy'),
            convert: () => eventTodo('convert'),
            giveProvince: () => eventTodo('giveProvince'),
            setWarLock: () => eventTodo('setWarLock')
        };
    }

    // Mette un avviso in coda ai regni indicati. `regni` è un id/nome o un array;
    // `avviso` è {tipo, titolo, testo, nota} (il tipo colora la pergamena).
    function eventNotify(regni, avviso) {
        const ids = (Array.isArray(regni) ? regni : [regni]).filter(Boolean);
        const players = R().players();
        ids.forEach(key => {
            const p = players.find(pl => pl.id === key || pl.name === key);
            if (!p) return;
            if (!Array.isArray(p.eventiAvvisi)) p.eventiAvvisi = [];
            p.eventiAvvisi.push(Object.assign({ letto: false, turno: R().turn() }, avviso || {}));
        });
    }

    // CROCIATE — raduna l'oste che TROVA in un punto solo, non evocata e non
    // gonfiata attingendo al resto del regno (regola dell'utente: "se non
    // raduni l'esercito sulla costa, quell'esercito che mandi da dove lo
    // prendi?"). Il punto di raduno, in ordine: `da` (una provincia fissa, es.
    // Home Counties per l'Inghilterra — è già dove l'obiettivo chiede di
    // radunare); altrimenti `regione` (le coste candidate dell'obiettivo di
    // "preparazione", es. MED_FR per fr1) — fra quelle si sceglie quella dove
    // il giocatore ha DAVVERO ammassato più uomini. Nessun ripiego sulla
    // provincia più piena del resto del regno: un esercito comparso dal nulla
    // non è più "l'oste radunata", è un premio gratis a chi non si è
    // preparato.
    // SOGLIA DI PARTENZA, non una rampa (regola dell'utente, versione finale:
    // "≥ 6 si parte comunque, < 6 non si parte"): `o.minimo` è il numero SOTTO
    // il quale la crociata non muove un uomo — un'oste di 5 non è un'oste, è
    // una pattuglia. Raggiunto il minimo parte **tutto** quel che c'è (rispettando
    // il presidio minimo del prelievo, §5), non una frazione: chi ne ha
    // radunati 6 ne manda 6 (meno l'unico che resta a guardia, come ogni
    // prelievo), chi ne ha radunati 40 ne manda 40. `o.minimo` è di norma
    // l'ancora `resistere` dello stesso obiettivo che chiede il raduno (fr1;
    // il raduno inglese in2-1 oggi è un numero fisso, 9): il minimo che l'autore considera
    // "ci hai almeno provato", non un numero a sé. `forza`, se passato, resta
    // un TETTO opzionale (non aggiunge mai uomini da altrove, ne prende al più
    // tanti quanti ce n'è). Ritorna { soldati, merc, fromId, fromLabel } o
    // null se il regno non esiste, non possiede il punto di raduno, o lì non
    // c'è abbastanza gente.
    function eventMuster(regnoName, opts) {
        const o = opts || {};
        const regno = R().players().find(p => p.name === regnoName);
        if (!regno) return null;
        const owned = E().ownedPaths(regnoName);
        if (!owned.length) return null;
        let da = o.da || null;
        if (!da && o.regione) {
            const regione = (o.regione instanceof Set) ? o.regione : new Set(o.regione);
            let best = null, bestN = 0;
            owned.forEach(p => {
                if (!regione.has(p.id)) return;
                const n = GR().spendableTroops(E().countPiece(p, 'soldato'));
                if (n > bestN) { bestN = n; best = p; }
            });
            if (best) da = best.id;
        }
        if (!da) return null;                       // niente preparato in nessuna candidata
        const daPath = E().path(da);
        if (!daPath || E().owner(daPath) !== regnoName) return null;
        const disp = GR().spendableTroops(E().countPiece(daPath, 'soldato'));
        const minimo = Math.max(0, Math.floor(o.minimo || 0));
        if (disp < Math.max(1, minimo)) return null;
        let tetto = (typeof o.forza === 'number' && o.forza > 0) ? Math.floor(o.forza) : disp;
        // `quota`: al più quella FRAZIONE degli uomini presenti (crociata
        // inglese: 0,9 — almeno un decimo resta a casa, arrotondato per eccesso).
        if (typeof o.quota === 'number' && o.quota > 0 && o.quota < 1)
            tetto = Math.min(tetto, Math.floor(E().countPiece(daPath, 'soldato') * o.quota));
        const soldati = Math.min(disp, tetto);
        const g = groupLeaving(daPath, soldati);
        takeGroup(daPath, g);
        E().redrawProvince(daPath);
        return { soldati, merc: g.merc, cav: g.cav, cann: g.cann, fromId: daPath.id, fromLabel: R().provinceLabel(daPath) };
    }

    // CROCIATE — l'oste SBARCA e assalta `metaId`: stessa battaglia dello sbarco
    // d'editto (terreno del difensore e bonus costruzioni, §9), senza vincoli di
    // adiacenza/carico perché il trasporto è del Papa. Se la meta è GIÀ del regno
    // la RINFORZA invece di sprecarsi. Ritorna un esito per la pergamena, o null
    // se la meta non esiste. La conquista (proprietario, fede, ventura, superstiti)
    // passa da applyBattleOutcome, l'unico punto della regola.
    function eventAssault(regnoName, metaId, host) {
        const regno = R().players().find(p => p.name === regnoName);
        const to = E().path(metaId);
        if (!regno || !to || !host || host.soldati <= 0) return null;
        const mossi = host.soldati, mercMossi = host.merc || 0, cavMossi = host.cav || 0, cannMossi = host.cann || 0;
        const oste = { n: mossi, merc: mercMossi, cav: cavMossi, cann: cannMossi };
        if (E().owner(to) === regnoName) {
            putGroup(to, oste);
            E().redrawProvince(to);
            return { regno: regnoName, metaId, metaLabel: R().provinceLabel(to),
                rinforzo: true, vinta: true, superstiti: mossi };
        }
        const defTroops = E().countPiece(to, 'soldato');
        const fort = GR().defenceBonus(unitsOf([to]));
        const difensore = E().owner(to) || 'Neutrale';
        const mercDif = E().merc(to);
        const res = RisikoBattle.resolveFullBattle(mossi, defTroops, fort, null, terrainExp(to), mercMossi, mercDif,
            cavMossi, E().cav(to), terrainOf(to), GR().generalDefence(unitsOf([to])), 0,
            cannMossi, E().cann(to));
        if (!res) return null;
        const arrivati = res.attackerWins ? survivorsOf(oste, res.losses) : null;
        const conversione = applyBattleOutcome(regno, to, res, defTroops, arrivati);
        E().redrawProvince(to);
        E().redrawRoads();
        return {
            regno: regnoName, metaId, metaLabel: R().provinceLabel(to),
            fromId: host.fromId, fromLabel: host.fromLabel,
            difensore, terreno: terrainOf(to),
            engaged: mossi, defTroops, vinta: res.attackerWins,
            superstiti: res.attackerWins ? res.attackerSurvivors : 0,
            perditeAttaccante: res.attackerWins ? res.losses : mossi,
            perditeDifensore: res.attackerWins ? defTroops : (defTroops - res.defenderSurvivors),
            conversione
        };
    }

    // EVENTI — L'ARMATA DI RINFORZO (le ondate dell'Orda, regola dell'utente).
    // Due modi, secondo cosa arriva nelle `opts`:
    //
    //  A) BONUS DI CRESCITA ({reclute, perProvincia}, le ondate attuali dell'Orda):
    //     `reclute` truppe LIBERE si sommano al serbatoio del regno (§5.1: le
    //     schiera l'IA dove serve, non calano sulla punta), e `perProvincia` uomini
    //     si posano AUTOMATICAMENTE su OGNI provincia posseduto — un bonus che cresce
    //     con l'impero. Il deposito clampa sul tetto (§pieceMax), quindi una
    //     provincia già piena semplicemente non ne accoglie di più.
    //     Ritorna { regno, reclute, perProvincia, dove:[{prov,n}] }.
    //
    //  B) ONDATA SULLA PUNTA ({forza, verso}, la vecchia armata concentrata):
    // `forza` uomini raggiungono un regno d'evento e si versano sulla PUNTA della
    // sua marcia: la sua provincia più vicina, in confini di terra, alla prima
    // tappa non ancora conquistata (`verso` è l'asse della marcia, da
    // Doctrines.march). Dieci uomini posati in retrovia non sfondano niente — è la
    // punta che deve pesare.
    // Il FRONTE si ordina con UNA sola onda a ritroso DALLE mete ancora libere: le
    // province del regno si accodano man mano che l'onda le tocca (le più vicine
    // per prime, a pari distanza prima la più piena: si ammassa, non si sparge), e
    // in coda le province che l'onda non raggiunge affatto. Senza asse — o con
    // l'asse tutto conquistato — resta l'ordine per truppe, cioè il pugno del regno.
    // L'armata si VERSA lungo quel fronte: una provincia non tiene più di
    // `pieceMax('soldato')` uomini (30), quindi ciò che non entra nella punta scende
    // sulla provincia dietro invece di svanire. Il travaso si misura sul conteggio
    // vero prima/dopo, così il tetto resta uno solo — quello del deposito — e non se
    // ne scrive una seconda copia qui.
    // Ritorna { regno, forza, posati, prov, provLabel, dove:[{prov,n}] } o null.
    function eventReinforce(regnoName, opts) {
        const o = opts || {};
        const regno = R().players().find(p => p.name === regnoName);
        if (!regno) return null;
        const owned = E().ownedPaths(regnoName);
        if (!owned.length) return null;
        const truppe = p => E().countPiece(p, 'soldato');

        // --- A) BONUS DI CRESCITA: reclute libere + un uomo per provincia ---
        const reclute = Math.max(0, Math.floor(o.reclute || 0));
        const perProv = Math.max(0, Math.floor(o.perProvincia || 0));
        if (reclute > 0 || perProv > 0) {
            if (reclute > 0) regno.recluteDaSchierare = (regno.recluteDaSchierare || 0) + reclute;
            const dove = [];
            if (perProv > 0) owned.forEach(path => {
                const prima = truppe(path);
                E().addPiece(path, 'soldato', perProv);   // il deposito clampa sul tetto
                const messi = truppe(path) - prima;
                if (messi > 0) { E().redrawProvince(path); dove.push({ prov: path.id, n: messi }); }
            });
            if (dove.length) E().redrawRoads();
            return { regno: regnoName, reclute, perProvincia: perProv, dove };
        }

        // --- B) ONDATA SULLA PUNTA (forza/verso) ---
        const forza = Math.max(0, Math.floor(o.forza || 0));
        if (forza <= 0) return null;
        const mie = new Map(owned.map(p => [p.id, p]));
        const perPiene = lista => lista.slice().sort((a, b) => truppe(b) - truppe(a));

        const mete = (o.verso || []).filter(id => !mie.has(id) && E().path(id));
        const fronte = [];
        const accodate = new Set();
        if (mete.length) {
            const visti = new Set(mete);
            let onda = mete.slice();
            while (onda.length) {
                const prossima = [];
                const tocche = [];
                onda.forEach(id => (E().landNeighbors(id) || []).forEach(n => {
                    if (visti.has(n)) return;
                    visti.add(n);
                    if (mie.has(n)) tocche.push(mie.get(n));
                    else prossima.push(n);
                }));
                perPiene(tocche).forEach(p => { fronte.push(p); accodate.add(p.id); });
                onda = prossima;
            }
        }
        perPiene(owned).forEach(p => { if (!accodate.has(p.id)) fronte.push(p); });

        let restano = forza;
        const dove = [];
        fronte.forEach(path => {
            if (restano <= 0) return;
            const prima = truppe(path);
            E().addPiece(path, 'soldato', restano);
            const messi = truppe(path) - prima;      // il deposito clampa da sé sul tetto
            if (messi <= 0) return;
            E().redrawProvince(path);
            dove.push({ prov: path.id, n: messi });
            restano -= messi;
        });
        if (!dove.length) return null;
        const punta = E().path(dove[0].prov);
        return { regno: regnoName, forza, posati: forza - restano,
            prov: dove[0].prov, provLabel: punta ? R().provinceLabel(punta) : null, dove };
    }

    // PESTE (e ogni altro evento che falcidia un regno) — applica il PIANO
    // dell'evento (oggi GameRules.plagueTier, letto dal numero di migliorie di
    // Sanità sulla Capitale): `piano.capitale` uomini cadono in Capitale,
    // `piano.citta` in ogni Città, `piano.altre` in ciascuna delle `piano.top`
    // province con più soldati fra quelle che non sono né Capitale né Città
    // (`top: Infinity` = tutte). Il presidio minimo (§5) vale
    // anche qui: le perdite non svuotano mai una provincia. Cadono per primi i
    // mercenari (§5.3), come in battaglia. Se `piano.bloccaRaccolta`, le
    // province colpite finiscono in `player.pesteBlocco`, letto e svuotato da
    // `beginTurn` alla prossima produzione di questo regno. Ritorna
    // { regno, colpiti:[{prov,label,persi,capitale,tipo}] } o null se non è morto
    // nessuno davvero (province già al presidio minimo).
    function eventDecimate(regnoName, piano) {
        const p = piano || {};
        const regno = R().players().find(pl => pl.name === regnoName);
        if (!regno) return null;
        const owned = E().ownedPaths(regnoName);
        if (!owned.length) return null;
        const capital = R().getCapitalPathFor(regno);
        const colpiti = [];

        function strike(path, want, tipo) {
            if (!path || want <= 0) return;
            const disp = GR().spendableTroops(E().countPiece(path, 'soldato'));
            // I CANNONI sono immuni (macchine, non uomini): non si può uccidere più
            // di chi può davvero morire (fanti, ventura e cavalieri).
            const mortali = Math.max(0, E().countPiece(path, 'soldato') - E().cann(path));
            const persi = Math.min(want, disp, mortali);
            if (persi <= 0) return;
            // La peste colpisce A CASO (regola dell'utente): niente mercenari per
            // primi come in battaglia; i cavalieri si salvano dove i fanti sono il
            // triplo (GameRules.plagueVictims). Il Generale non è un soldato.
            const g = { n: E().countPiece(path, 'soldato'), merc: E().merc(path), cav: E().cav(path), cann: E().cann(path) };
            const v = GR().plagueVictims(g, persi);
            E().addPiece(path, 'soldato', -persi);
            E().setMerc(path, g.merc - v.merc);
            E().setCav(path, g.cav - v.cav);
            E().setCann(path, g.cann - v.cann);
            E().redrawProvince(path);
            colpiti.push({ prov: path.id, label: R().provinceLabel(path), persi,
                capitale: tipo === 'capitale', tipo });
        }

        // Capitale → Città (ogni provincia con un seggio, Capitale esclusa) →
        // le `top` province più popolose fra le restanti (né Capitale né Città).
        const isCap = pp => !!(capital && pp.id === capital.id);
        const isCitta = pp => !isCap(pp) &&
            (E().countPiece(pp, 'citta') > 0 || E().countPiece(pp, 'capitale') > 0);

        if (p.capitale > 0) strike(capital, p.capitale, 'capitale');
        if (p.citta > 0) owned.filter(isCitta).forEach(pp => strike(pp, p.citta, 'citta'));
        if (p.altre > 0 && p.top > 0) {
            owned.filter(pp => !isCap(pp) && !isCitta(pp))
                .map(pp => ({ pp, n: E().countPiece(pp, 'soldato') }))
                .sort((a, b) => b.n - a.n)
                .slice(0, p.top)
                .forEach(x => strike(x.pp, p.altre, 'provincia'));
        }

        if (!colpiti.length) return null;
        if (p.bloccaRaccolta) {
            regno.pesteBlocco = Array.from(new Set(
                (regno.pesteBlocco || []).concat(colpiti.map(c => c.prov))));
        }
        return { regno: regnoName, colpiti };
    }

    // CROCIATE — lega due regni con un patto (bondPact scrive su ENTRAMBI). Salta
    // se un regno non esiste più o non ha province.
    function eventPact(aName, bName, tipo) {
        const a = R().players().find(p => p.name === aName);
        const b = R().players().find(p => p.name === bName);
        if (!a || !b) return false;
        if (!E().ownedPaths(a.name).length || !E().ownedPaths(b.name).length) return false;
        bondPact(a, b, tipo || 'vista');
        return true;
    }

    // MONGOLI, SELGIUCHIDI, PORTOGALLO, BULGARIA, REGNI NORDICI — crea un NUOVO
    // regno a partita in corso e lo infila nell'ordine dei turni, attivo dal giro
    // dopo. Gli posa le province di partenza con un esercito del suo colore; una
    // provincia neutrale viene semplicemente insediata (le costruzioni, se ci
    // fossero, restano e cambiano colore, come in conquista). `bot` è la strategia
    // che lo governa (null = lo gioca l'admin, come l'Orda).
    // spec: { name, color, bot, province:[{id, soldati, merc, capitale}],
    //         soloLibere, ripiego, minProvince, monete, scorte, annuncio }.
    //
    // DOVE nasce davvero (regola dell'utente): un regno nuovo non piove addosso a
    // chi c'è. `soloLibere` scarta le province già di un regno; `ripiego` cerca
    // per ognuna scartata una terra di nessuno CONFINANTE con le province di
    // partenza; `minProvince` è la soglia sotto la quale il regno NON nasce
    // affatto — se il posto è occupato, quella storia non accade. Nessuna
    // Capitale in regalo: come ogni regno se la costruisce da sé (§Capitale).
    // IL RITIRO DI UN REGNO (l'Orda nel 1300, regola dell'utente): tutte le sue
    // province TRANNE quelle in `tiene` tornano terre di nessuno, ognuna con un
    // presidio FISSO di `presidio` uomini — non la quota del calendario delle
    // terre lontane, che lì è di 2 e aprirebbe la steppa a chiunque. Il resto è la
    // regola di sempre quando una provincia perde il padrone (la stessa delle
    // razzie neutrali, neutralRaids): le costruzioni restano, una Capitale si
    // declassa a Città, ventura, cavalieri e navi spariscono con chi li pagava, il
    // vincolo di fede si scioglie e le strade si potano. Restituisce le province
    // liberate e i regni che ci confinano, per la pergamena.
    function eventRelease(regno, opts) {
        const o = opts || {};
        const p = R().players().find(x => x.name === regno || x.id === regno);
        if (!p) return { liberate: [], vicini: [] };
        const tiene = new Set(o.tiene || []);
        const presidio = Math.max(GR().MIN_GARRISON, o.presidio || 3);
        const liberate = [];
        E().ownedPaths(p.name).forEach(tp => {
            if (tiene.has(tp.id)) return;
            E().setOwner(tp, null);
            const seggio = E().countPiece(tp, 'capitale');
            if (seggio > 0) {
                E().addPiece(tp, 'capitale', -seggio);
                E().addPiece(tp, 'citta', 1);
            }
            E().setMerc(tp, 0);
            E().setCav(tp, 0);
            E().addPiece(tp, 'soldato', presidio - E().countPiece(tp, 'soldato'));
            if (E().ships(tp).length) E().setShips(tp, []);
            E().setArmyColor(tp, null);
            E().setReligionLock(tp, false);
            if (p.temporanei) delete p.temporanei[tp.id];
            pruneRoadsTouching(tp.id);
            E().redrawProvince(tp);
            liberate.push(tp.id);
        });
        if (liberate.length) pruneDeadRoutes();
        succeedCapital(p);   // se il seggio è stato liberato, la Città con più uomini lo eredita
        const libSet = new Set(liberate);
        const vicini = new Set();
        liberate.forEach(id => E().landNeighbors(id).forEach(n => {
            const chi = E().owner(E().path(n));
            if (chi && chi !== p.name && !libSet.has(n)) vicini.add(chi);
        }));
        E().refresh();
        return { liberate, vicini: Array.from(vicini) };
    }

    function eventSpawnKingdom(spec) {
        const s = spec || {};
        if (!R().addKingdom) return null;

        // Libera = di nessuno, oppure GIÀ di questo regno (un record riusato o
        // province assegnate prima dall'editor): una provincia propria non è
        // "occupata". Senza, il Sultanato di Delhi che possedeva già Delhi,
        // Punjab e Rajputana le scartava e finiva col ripiego su Ngari, Awadh e
        // Central_India (partita del 1300, regola dell'utente).
        const libera = id => {
            const p = E().path(id);
            if (!p) return false;
            const chi = E().owner(p);
            return !chi || chi === s.name;
        };
        const spots = [];
        const presi = new Set();
        const scartate = [];
        (s.province || []).forEach(spot => {
            if (!spot || !E().path(spot.id)) return;
            if (!s.soloLibere || libera(spot.id)) { spots.push(spot); presi.add(spot.id); }
            else scartate.push(spot);
        });
        if (s.ripiego) {
            scartate.forEach(spot => {
                let alt = null;
                (s.province || []).some(base => {
                    alt = (E().landNeighbors(base.id) || [])
                        .find(n => !presi.has(n) && libera(n)) || null;
                    return !!alt;
                });
                if (alt) { spots.push(Object.assign({}, spot, { id: alt })); presi.add(alt); }
            });
        }
        if (spots.length < (s.minProvince || 1)) return null;
        // TETTO alla nascita (regola dell'utente, 2026-12-30): un popolo debole
        // non sorge padrone di mezzo continente. Serve ai POPOLI INDIGENI, che
        // nascono piccoli e devono crescere giocando; vale per qualunque spec.
        if (s.maxProvince && spots.length > s.maxProvince) spots.length = s.maxProvince;

        // Un regno con questo NOME c'è già? Si riusa il suo record invece di
        // crearne un gemello: il nome è la chiave con cui lo riconoscono dottrine
        // (js/doctrines.js) e obiettivi (§10), e due record omonimi le
        // manderebbero in confusione. Capita quando si ricarica la mappa iniziale
        // e si ricomincia con una partita nuova: il calendario riparte da zero
        // (`eventi` azzerato) ma l'anagrafica dei regni resta.
        // In modalità SENZA IA il regno d'evento nasce in mano all'ADMIN (bot:null),
        // non governato dall'IA: è la baseline multiplayer senza bot (regola
        // dell'utente). Fuori da quella modalità vale la strategia della spec.
        const wantBot = (R().senzaIA && R().senzaIA()) ? null : (s.bot || null);
        const pl = R().players().find(p => p.name === s.name) ||
            R().addKingdom({ name: s.name, color: s.color, bot: wantBot });
        if (!pl) return null;
        pl.bot = wantBot;
        // FONDAZIONE: nasce ADESSO, anche se il record è riusato (stessa mappa
        // ricaricata). Da qui la GRAZIA DELL'INSEDIAMENTO (§8) gli conta i suoi
        // primi decenni come li ha contati a chi c'era dal turno 1: un regno che
        // sorge al 25º turno è giovane, non in ritardo.
        pl.nato = R().turn();
        // Il tesoro e il magazzino di partenza (il Portogallo nasce ricco e con
        // del legname: è il mare la sua storia). Senza, valgono i valori del §11
        // che normalizePlayer ha già messo.
        if (typeof s.monete === 'number') pl.monete = s.monete;
        if (s.scorte) Object.keys(s.scorte).forEach(k => { pl.scorte[k] = s.scorte[k]; });
        spots.forEach(spot => {
            const path = spot && E().path(spot.id);
            if (!path) return;
            E().setOwner(path, pl.name);
            E().setArmyColor(path, pl.color);
            // Un regno nuovo FONDA, non conquista: la provincia (una terra di
            // nessuno) non resta agganciata alla corona di chi la teneva un tempo.
            // Senza, una vecchia conquista poi razziata rinascerebbe qui vincolata
            // a un regno che non c'entra nulla, e nessuno scisma la toccherebbe più.
            E().setReligionLock(path, false);
            const cur = E().countPiece(path, 'soldato');
            const want = Math.max(0, Math.floor(spot.soldati || 0));
            if (want !== cur) E().addPiece(path, 'soldato', want - cur);
            if (spot.merc) E().setMerc(path, Math.min(want, Math.floor(spot.merc)));
            // `cav` è la quota a cavallo DENTRO `soldati` (come la ventura): setCav
            // la stringe da sé a soldati − mercenari.
            if (spot.cav) E().setCav(path, Math.floor(spot.cav));
            if (spot.capitale && E().countPiece(path, 'capitale') === 0) E().addPiece(path, 'capitale', 1);
            E().redrawProvince(path);
        });
        E().redrawRoads();
        // In coda all'ordine: gioca dal giro successivo. `primoDelGiro` è un indice
        // sul prefisso, che appendendo in fondo non si sposta. Se la partita non è
        // avviata (ordine vuoto) non lo si forza dentro. endTurn rilegge l'ordine
        // vivo prima di ruotare, così questo append non viene perso.
        const ordine = R().ordine();
        if (ordine.length && ordine.indexOf(pl.id) === -1) {
            ordine.push(pl.id);
            R().setTurnState(R().turnoDi(), ordine, R().primoDelGiro());
        }
        // L'ANNUNCIO ai soli CONFINANTI: la mappa non cambia mai di nascosto per
        // chi ce l'ha davanti agli occhi, ma un regno lontano non deve saperlo (è
        // la stessa nebbia che tiene segreta l'Orda finché non arriva). Chi non
        // vuole annuncio non mette `annuncio` nella spec: nasce in silenzio.
        if (s.annuncio) {
            const vicini = new Set();
            spots.forEach(spot => (E().landNeighbors(spot.id) || []).forEach(n => {
                const np = E().path(n);
                const chi = np && E().owner(np);
                if (chi && chi !== pl.name) vicini.add(chi);
            }));
            if (vicini.size) eventNotify(Array.from(vicini), s.annuncio);
        }
        return pl;
    }

    // onStart di chi scatta ORA (non già in `fatti`), poi onEnd di chi ha chiuso
    // la finestra. Gira in endTurn dopo advanceGlobalTurn, prima delle razzie.
    // `soloSubito`: chiamata a metà giro, fa scattare SOLO gli eventi con
    // `subitoDal` (partite in rete), senza toccare gli altri del calendario.
    function applyEvents(turn, soloSubito) {
        const store = eventStore();
        const book = eventsBook();
        const inRete = !(R().solo && R().solo());
        book.forEach(ev => {
            const subito = inRete && ev.subitoDal && turn >= ev.subitoDal;
            if (soloSubito && !subito) return;
            // `recupero`: un evento aggiunto a partita in corso scatta anche in
            // ritardo, se il suo turno è passato senza che nessuno lo applicasse.
            if (!subito && ev.turn !== turn && !(ev.recupero && ev.turn < turn)) return;
            if (store.fatti.indexOf(ev.id) !== -1) return;   // già scattato: niente bis
            const oneShot = (ev.fino == null);               // one-shot: niente attivi/onRound/onEnd
            const rec = { id: ev.id, dal: turn, fino: oneShot ? null : ev.fino, stato: {} };
            store.fatti.push(ev.id);
            if (!oneShot) store.attivi.push(rec);            // solo i ticking restano attivi
            if (typeof ev.onStart === 'function') {
                try { ev.onStart(makeEventCtx(rec, turn)); }
                catch (err) { console.error('Evento ' + ev.id + ' onStart:', err); }
            }
        });
        // Finestra chiusa (fino < turno): onEnd e rimozione dagli attivi.
        store.attivi.filter(rec => rec.fino != null && rec.fino < turn).forEach(rec => {
            const ev = book.find(e => e.id === rec.id);
            if (ev && typeof ev.onEnd === 'function') {
                try { ev.onEnd(makeEventCtx(rec, turn)); }
                catch (err) { console.error('Evento ' + rec.id + ' onEnd:', err); }
            }
        });
        store.attivi = store.attivi.filter(rec => !(rec.fino != null && rec.fino < turn));
        if (R().setEventi) R().setEventi(store);
        return store;
    }

    // onRound degli eventi attivi. Salta quelli scattati proprio ORA: il loro
    // onStart ha già girato in questo stesso giro, l'onRound parte dal successivo.
    function tickEvents(turn) {
        const store = eventStore();
        const book = eventsBook();
        store.attivi.forEach(rec => {
            if (rec.dal === turn) return;
            const ev = book.find(e => e.id === rec.id);
            if (ev && typeof ev.onRound === 'function') {
                try { ev.onRound(makeEventCtx(rec, turn)); }
                catch (err) { console.error('Evento ' + rec.id + ' onRound:', err); }
            }
        });
        if (R().setEventi) R().setEventi(store);
        return store;
    }

    // La Guarnigione vale un turno solo (§5.3). Il Mercenario NO: si paga di più
    // (150 monete) e resta, ma resta come ventura — vedi `data-merc`.
    function expireTemporaries(player) {
        const temp = player.temporanei || {};
        Object.keys(temp).forEach(provId => {
            const path = E().path(provId);
            if (path && temp[provId] > 0) {
                E().addPiece(path, 'soldato', -temp[provId]);
                E().redrawProvince(path);
            }
        });
        player.temporanei = {};
    }

    // ---------- azioni del giocatore ----------

    // Provincia valida per schierare: mia, esistente, e siamo nella fase 1.
    function deployablePath(player, provId) {
        const turnErr = requirePhase(player, 'schiera'); if (turnErr) return { err: turnErr };
        const path = E().path(provId);
        if (!path) return { err: fail('Provincia sconosciuta.') };
        if (E().owner(path) !== player.name) return { err: fail('Puoi schierare solo nelle tue province.') };
        return { path };
    }

    // Posa fisica delle reclute + colore d'esercito. Non tocca i serbatoi.
    function putSoldiers(player, path, n) {
        E().addPiece(path, 'soldato', n);
        E().setArmyColor(path, player.color);
        E().redrawProvince(path);
    }

    // Schiera N reclute LIBERE su una provincia propria (§5.1). Finché dura il
    // turno il giocatore può ripensarci: vedi `undeploy`.
    function deploy(player, provId, n) {
        const { path, err } = deployablePath(player, provId); if (err) return err;

        n = Math.floor(n);
        if (!(n > 0)) return fail('Indica quante truppe schierare.');
        const pool = player.recluteDaSchierare || 0;
        if (!pool) return fail('Non hai reclute libere da schierare.');
        if (n > pool) return fail('Hai solo ' + pool + ' reclute libere da schierare.');
        const room = roomFor(path);
        if (n > room) {
            return fail(R().provinceLabel(path) + ' non regge altri ' + n + ' soldati: c\'è posto per ' + room + '.');
        }

        putSoldiers(player, path, n);
        player.recluteDaSchierare = pool - n;
        placedAt(player, provId).libere += n;

        E().refresh();
        E().save();
        // `prov` dice DOVE è successo: serve a chi racconta l'azione (il registro
        // dell'IA nella plancia) per tacere quel che accade dentro la nebbia.
        return done(n + (n === 1 ? ' recluta schierata' : ' reclute schierate') + ' in ' +
            R().provinceLabel(path) + '. Restano ' + player.recluteDaSchierare + ' libere.',
            { prov: provId });
    }

    // Schiera i rinforzi OBBLIGATORI di una provincia (quelli di Capitale, Città e
    // Fortezza): possono andare solo lì, quindi non serve dire quanti — di default
    // si posano tutti.
    function deployBound(player, provId, n) {
        const { path, err } = deployablePath(player, provId); if (err) return err;

        const bound = boundPool(player);
        const avail = bound[provId] || 0;
        if (!avail) return fail('In ' + R().provinceLabel(path) + ' non ci sono rinforzi obbligatori da schierare.');

        n = (n === undefined || n === null) ? avail : Math.floor(n);
        if (!(n > 0)) return fail('Indica quanti rinforzi schierare.');
        n = Math.min(n, avail, roomFor(path));
        if (!n) return fail(R().provinceLabel(path) + ' è piena: non regge altri soldati.');

        putSoldiers(player, path, n);
        bound[provId] = avail - n;
        if (!bound[provId]) delete bound[provId];
        placedAt(player, provId).vincolate += n;

        E().refresh();
        E().save();
        return done(n + (n === 1 ? ' rinforzo obbligatorio schierato' : ' rinforzi obbligatori schierati') +
            ' in ' + R().provinceLabel(path) + '.', { prov: provId });
    }

    // Posa in un colpo solo tutti i rinforzi obbligatori rimasti.
    function deployAllBound(player) {
        const turnErr = requirePhase(player, 'schiera'); if (turnErr) return turnErr;
        if (!boundTotal(player)) return fail('Non hai rinforzi obbligatori in attesa.');
        const dove = Object.keys(boundPool(player));
        const n = forcePendingBound(player);
        E().refresh();
        E().save();
        return done(n + (n === 1 ? ' rinforzo obbligatorio schierato' : ' rinforzi obbligatori schierati') + '.',
            { provs: dove });
    }

    // Svuota il serbatoio vincolato senza chiedere: usato dal bottone "schiera tutti"
    // e a fine turno. Le reclute di una provincia persa nel frattempo si perdono
    // con lei — non possono andare altrove per definizione.
    function forcePendingBound(player) {
        const bound = boundPool(player);
        let posate = 0;
        Object.keys(bound).forEach(provId => {
            const n = bound[provId] || 0;
            delete bound[provId];
            if (!n) return;
            const path = E().path(provId);
            if (!path || E().owner(path) !== player.name) return;
            const k = Math.min(n, roomFor(path));
            if (!k) return;
            putSoldiers(player, path, k);
            placedAt(player, provId).vincolate += k;
            posate += k;
        });
        return posate;
    }

    // Ritira reclute schierate IN QUESTO TURNO e le rimette nel serbatoio di
    // provenienza: le libere tornano disponibili per un'altra provincia, le
    // obbligatorie tornano in coda per questa (possono andare solo qui).
    // I soldati che c'erano prima del turno non si toccano: quelli si muovono
    // solo attaccando.
    function undeploy(player, provId, n) {
        const { path, err } = deployablePath(player, provId); if (err) return err;

        const rec = placedAt(player, provId);
        const max = rec.libere + rec.vincolate;
        if (!max) {
            return fail('In ' + R().provinceLabel(path) + ' non hai schierato reclute in questo turno: ' +
                'si ritirano solo quelle appena messe.');
        }

        // Anche il ritiro rispetta il presidio: l'ultima recluta di una provincia
        // che senza di lei resterebbe vuota non si tira più indietro.
        n = (n === undefined || n === null) ? max : Math.floor(n);
        if (!(n > 0)) return fail('Indica quante reclute ritirare.');
        n = Math.min(n, max, spare(path));
        if (!n) return garrisonFail(path);

        // Prima le libere: sono quelle che il giocatore può davvero riposizionare.
        const libere = Math.min(n, rec.libere);
        const vincolate = n - libere;

        putSoldiers(player, path, -n);
        rec.libere -= libere;
        rec.vincolate -= vincolate;
        player.recluteDaSchierare = (player.recluteDaSchierare || 0) + libere;
        if (vincolate) boundPool(player)[provId] = (boundPool(player)[provId] || 0) + vincolate;

        E().refresh();
        E().save();
        return done(n + (n === 1 ? ' recluta ritirata' : ' reclute ritirate') + ' da ' + R().provinceLabel(path) +
            (vincolate ? ' (' + vincolate + ' obbligatorie: possono tornare solo qui).' : '.'),
            { prov: provId });
    }

    // Costruisce su UNA provincia propria (§6).
    function build(player, provId, type) {
        const turnErr = requirePhase(player, 'costruisci'); if (turnErr) return turnErr;
        const cost = GR().costFor(type, player);   // §Felicità: sconto della Festa, se attiva
        if (!cost) return fail('Non si può costruire questo.');
        if (GR().BUILDABLE_ON_PROVINCE.indexOf(type) < 0) return fail('Questa voce non si costruisce su una provincia.');

        const path = E().path(provId);
        if (!path) return fail('Provincia sconosciuta.');
        if (E().owner(path) !== player.name) return fail('Puoi costruire solo nelle tue province.');

        // Regole di piazzamento già scritte per l'editor: costa/esclusività/1 Capitale.
        const place = E().canPlacePiece(path, type);
        if (!place.ok) return fail(place.msg);

        // La Capitale è unica per regno anche quando le province non hanno colore-esercito.
        if (type === 'capitale' && R().getCapitalPathFor(player)) {
            return fail('Hai già una Capitale: se ne costruisce una sola per regno.');
        }

        // Tetto per tipo (PIECES[type].max): senza questo controllo si pagherebbe
        // una costruzione che poi changePiece scarta silenziosamente.
        const max = (typeof PIECES !== 'undefined' && PIECES[type] && PIECES[type].max) || 1;
        if (E().countPiece(path, type) >= max) {
            const nome = (typeof PIECES !== 'undefined' && PIECES[type]) ? PIECES[type].nome : type;
            return fail(max === 1 ? nome + ' c\'è già qui.' : 'Massimo ' + max + ' ' + nome + ' per provincia.');
        }

        // I soldati del costo escono dalla provincia: si contano gli spendibili,
        // non i presenti, o una Capitale (5 soldati) svuoterebbe una provincia da 5.
        const afford = GR().canAfford(player, cost, spare(path));
        if (!afford.ok) return fail('Non puoi permettertelo: ' + GR().missingText(afford.missing) + '.');

        payConstruction(player, cost, path);
        E().addPiece(path, type, +1);
        E().setArmyColor(path, player.color);

        // Bonus una tantum della Città: +1 Pietra (§6).
        let extra = '';
        if (type === 'citta') {
            player.scorte.pietra += 1; extra = ' (+1 Pietra)';
            // Modello città: nasce con la sua grazia dell'insediamento e tassa Normale.
            if (cityModelOn()) freshCityState(player, path.id, { fondata: R().turn() });
        }
        // La Capitale dà una strada gratuita (§6): la si spende col pulsante Strada.
        if (type === 'capitale') {
            player.stradeGratis = (player.stradeGratis || 0) + 1; extra = ' (hai 1 strada gratuita)';
            // Prima di questo momento il regno non aveva religione di stato: le
            // province già conquistate non erano agganciate a nessuna corona.
            // Adesso ce n'è una, e chi porta il vincolo la segue (§religione).
            if (R().syncStateFaiths) R().syncStateFaiths();
            refreshFesta(player, false);   // da qui il malcontento conta (§Felicità)
        }

        // Città e Capitale non sono solo pedine: sono fatti di cronaca. Nome vero
        // della città e anno dentro il decennio del turno (js/chronicle.js) -> la
        // plancia apre la pergamena. Se chronicle.js non c'è, si costruisce e basta.
        let fondazione = null;
        if (root.Chronicle && (type === 'citta' || type === 'capitale')) {
            const label = R().provinceLabel(path);
            fondazione = (type === 'capitale')
                ? root.Chronicle.foundCapital(label, R().turn(), player.name)
                : root.Chronicle.foundCity(label, R().turn(), player.name);
            fondazione.colore = player.color;
            fondazione.id = path.id;
        }

        E().redrawProvince(path);
        E().refresh();
        E().save();
        const nome = (typeof PIECES !== 'undefined' && PIECES[type]) ? PIECES[type].nome : type;
        return done(nome + ' costruita in ' + R().provinceLabel(path) + extra + '.',
            Object.assign({ prov: provId }, fondazione ? { fondazione } : null));
    }

    // ---------- SMANTELLAMENTO (regola dell'utente) ----------
    // OGNI edificio si smantella — Strada, Nave, Veliero, Mercato, Città,
    // Fortezza — e SOLO in fase Costruzioni (regola dell'utente 2027-01-02):
    // non è un atto di guerra, è amministrazione, e si decide nel momento in cui
    // si decide cosa costruire.
    // Giustifica prendere una provincia con un Mercato o una nave che già hai:
    // invece di restare un insediamento morto (duplicato, §Mercato) lo si disfa e
    // si recupera QUALCOSA — un quarto scarso del prezzo (GameRules.DEMOLISH),
    // mai il pieno valore, o conquistare varrebbe più che costruire da zero.
    // Serve anche a smettere di pagare la manutenzione (§Manutenzione) di una
    // struttura che non rende più e a liberarsi di una Fortezza presa al nemico.
    // La CAPITALE no: non è un edificio fra gli altri, è il regno (raccolta,
    // Popolarità, tasse). Si SPOSTA (moveCapital), non si butta giù.
    function demolish(player, provId, tipo) {
        const turnErr = requirePhase(player, 'costruisci'); if (turnErr) return turnErr;
        if (tipo === 'capitale') {
            return fail('La Capitale non si smantella: è il cuore del regno. Semmai si trasloca.');
        }
        if (tipo === 'strada') return fail('La strada si smantella dai suoi due capi: indica le due province.');
        const rimborso = GR().demolishRefund(tipo);
        if (!rimborso) return fail('Non è un edificio che si possa smantellare.');
        const path = E().path(provId);
        if (!path) return fail('Provincia sconosciuta.');
        if (E().owner(path) !== player.name) return fail('Puoi smantellare solo nelle tue province.');

        // La Capitale è un pezzo a sé: su quella provincia non c'è nessuna Città
        // da buttare giù, e il giocatore che ci prova merita di sentirselo dire.
        if (tipo === 'citta' && E().countPiece(path, 'capitale') > 0) {
            return fail('Qui c\'è la Capitale, non una Città: la Capitale non si smantella, si trasloca.');
        }
        const ilTipo = (GR().ITEM_THE && GR().ITEM_THE[tipo]) || structureLabel(tipo);
        const nave = (tipo === 'barca' || tipo === 'vascello');
        if (nave) {
            if (!E().ships(path).some(s => s.tipo === tipo)) {
                return fail('Qui non c\'è ' + ilTipo + ' da smantellare.');
            }
        } else if (E().countPiece(path, tipo) <= 0) {
            return fail('Qui non c\'è ' + ilTipo + ' da smantellare.');
        }

        // Via la struttura, poi il rimborso. Il presidio massimo (§5/pieceMax) non
        // si scavalca: se la provincia è già al completo di soldati, gli uomini
        // recuperati che non ci stanno si perdono. Le strutture DORMIENTI non
        // hanno bisogno di pulizia a mano: dormantList() conta quante ce ne sono
        // ancora di quel tipo e butta le voci in più.
        if (nave) E().removeShip(path, tipo);
        else E().addPiece(path, tipo, -1);
        if (tipo === 'citta') clearCityTraces(player, path, provId);

        const n = Math.min(rimborso.uomini || 0, roomFor(path));
        if (n > 0) { E().addPiece(path, 'soldato', n); E().setArmyColor(path, player.color); }
        player.monete = (player.monete || 0) + (rimborso.monete || 0);
        GR().RES.forEach(k => { if (rimborso[k]) player.scorte[k] = (player.scorte[k] || 0) + rimborso[k]; });
        // Un Mercato o una nave in meno può aver tolto il capolinea a una rotta
        // (commerciale o navale): si sciolgono subito, non a fine giro.
        pruneDeadRoutes();

        E().redrawProvince(path);
        E().refresh();
        E().save();
        const o = /^il /.test(ilTipo) ? 'o' : 'a';
        const reso = GR().demolishText(Object.assign({}, rimborso, { uomini: n }));
        return done('Smantellat' + o + ' ' + ilTipo + ' in ' + R().provinceLabel(path) + ': ' + reso +
            ((rimborso.uomini || 0) > n ? ' (gli uomini non ci stanno: la provincia è al completo).' : '.'),
            { prov: provId });
    }

    // La STRADA si smantella dai due capi, come si costruisce (§6): torna l'uomo
    // che l'ha aperta, la Pietra resta nel fondo stradale. Si fa soprattutto per
    // smettere di pagarne la manutenzione (1 Pietra ogni 4 strade) — attenzione:
    // una strada in meno può staccare una provincia dalla Capitale e fermarne la
    // raccolta (§4).
    function destroyRoad(player, aId, bId) {
        const turnErr = requirePhase(player, 'costruisci'); if (turnErr) return turnErr;
        const A = E().path(aId), B = E().path(bId);
        if (!A || !B) return fail('Provincia sconosciuta.');
        if (E().owner(A) !== player.name || E().owner(B) !== player.name) {
            return fail('Puoi smantellare solo le strade fra due province che possiedi.');
        }
        if (!E().hasRoad(aId, bId)) return fail('Fra queste due province non c\'è nessuna strada.');

        E().removeRoad(aId, bId);
        const n = Math.min((GR().demolishRefund('strada') || {}).uomini || 0, roomFor(A));
        if (n > 0) { E().addPiece(A, 'soldato', n); E().setArmyColor(A, player.color); }

        E().redrawRoads();
        E().redrawProvince(A);
        E().refresh();
        E().save();
        return done('Smantellata la strada fra ' + R().provinceLabel(A) + ' e ' + R().provinceLabel(B) +
            (n > 0 ? ': +1 uomo.' : '.'), { prov: aId, prov2: bId });
    }

    // Vecchi nomi, tenuti per la console e per i salvataggi dei comandi: passano
    // tutti da demolish(), unico posto dove un edificio viene giù.
    function destroyMarket(player, provId) { return demolish(player, provId, 'mercato'); }
    function destroyShip(player, provId, tipo) { return demolish(player, provId, tipo); }

    // MIGLIORIE CIVICHE (§6.1): Sanità/Felicità. Si costruiscono SULLA Capitale,
    // costano 3 unità di una risorsa e alzano il Benessere (§8). Vivono in
    // data-welfare sulla provincia-capitale (E().welfare): spostare la Capitale le
    // annulla, conquistarla le trasferisce, senza codice apposta. Una miglioria
    // DORMIENTE (manutenzione saltata, §6.1) si RIATTIVA da qui pagando subito 1
    // unità della sua risorsa, invece di aspettare la manutenzione successiva.
    // Dal ciclo V (modello città) si costruiscono anche su una CITTÀ: `provId` indica il
    // polo (Capitale o Città propria); senza, resta la Capitale. Ogni polo ha le sue
    // migliorie e la sua manutenzione; i prezzi della Felicità seguono solo la Capitale.
    // Su una Città costano 2 unità invece di 3 (regola dell'utente 2027-01-02): la
    // Capitale è la vetrina del regno, in provincia si fa con meno. Manutenzione e
    // riattivazione restano 1 ovunque.
    function buildWelfare(player, key, provId) {
        const turnErr = requirePhase(player, 'costruisci'); if (turnErr) return turnErr;
        const info = GR().welfareInfo(key);
        if (!info) return fail('Miglioria sconosciuta.');
        let cap = R().getCapitalPathFor(player);
        if (!cap) return fail('Le migliorie civiche si costruiscono sulla Capitale: prima costruiscine una.');
        let suCitta = false;
        if (provId && provId !== cap.id) {
            if (!cityModelOn()) return fail('Le migliorie civiche, per ora, si costruiscono solo sulla Capitale.');
            const c = cityOf(player, provId); if (c.err) return c.err;
            cap = c.path;
            suCitta = true;
        }
        const esistente = E().welfare(cap).find(e => e.key === key);

        // Già attiva: niente da fare. Dormiente: si riattiva pagando 1 (la
        // manutenzione arretrata), non si ricostruisce da capo.
        if (esistente && !esistente.dormant) return fail(GR().welfareLabel(key) + ' è già attiva.');
        if (esistente && esistente.dormant) {
            const upkeep = {}; upkeep[info.res] = 1;
            const okRiatt = GR().canAfford(player, upkeep, 0);
            if (!okRiatt.ok) return fail('Per riattivarla serve ' + GR().missingText(okRiatt.missing) + '.');
            pay(player, upkeep, cap);
            E().setWelfareDormant(cap, key, false);
            refreshFesta(player, false);   // il malcontento si scioglie subito
            E().refresh(); E().save();
            return done(GR().welfareLabel(key) + ' riattivata in ' + R().provinceLabel(cap) + '.',
                { prov: cap.id });
        }

        // Una sola risorsa (§6.1): le migliorie restano del tutto fuori dalla
        // Festa — né sconto né malus (passano da welfareCost, non da costFor):
        // scontare l'unico tipo lo azzererebbe, e rincararle creerebbe un
        // circolo vizioso (per uscire dallo scontento costruisci Felicità).
        const cost = GR().welfareCost(key, suCitta);
        // Non costano soldati: il presidio minimo non c'entra (soldiersHere = 0).
        const afford = GR().canAfford(player, cost, 0);
        if (!afford.ok) return fail('Non puoi permettertelo: ' + GR().missingText(afford.missing) + '.');

        payConstruction(player, cost, cap);
        E().addWelfare(cap, key, R().turn());   // il turno di costruzione: manutenzione (§6.1)
        // Il piano della Festa (malcontento / sconti) segue SUBITO la nuova
        // Felicità: non si aspetta il turno dopo.
        refreshFesta(player, false);
        E().refresh();
        E().save();
        const catLabel = GR().WELFARE[info.cat].label;
        return done(GR().welfareLabel(key) + ' costruita in ' + R().provinceLabel(cap) +
            ' — ' + catLabel + ' +1.', { prov: cap.id });
    }

    // MANUTENZIONE DELLE MIGLIORIE CIVICHE (§6.1, regola dell'utente). Ogni 5 turni
    // GLOBALI (sincronizzata: turni multipli di 5) ogni miglioria reclama 1 unità
    // della sua risorsa. È AUTO-PAGATA dal magazzino — nessuna micro-gestione: se
    // la risorsa c'è, si scala. Se manca:
    //   attiva  → DORMIENTE (smette di contare per il Benessere, ma resta in piedi);
    //   dormiente → CROLLA (rimossa; per riaverla si ricostruisce a prezzo pieno).
    // Una miglioria è ESENTE finché non ha compiuto il primo ciclo pieno
    // (turnoCostruzione ≤ T−5): così ha davvero 5 turni prima del primo prelievo.
    // Gira per TUTTI in beginTurn; l'umano ne vede l'esito nella pergamena
    // (welfareAvvisi), i bot no. `welfareMaintTurn` evita il doppio prelievo se
    // beginTurn rigira nello stesso turno (ricaricamento).
    function maintainWelfare(player) {
        const T = R().turn();
        if (T % 5 !== 0) return null;                    // solo i turni di manutenzione
        if (player.welfareMaintTurn === T) return null;  // già fatto in questo turno
        const hubs = welfareHubs(player);
        if (!hubs.length) { player.welfareMaintTurn = T; return null; }

        const eventi = [];
        hubs.forEach(hub => {
            const entries = E().welfare(hub);
            if (!entries.length) return;
            const rimasti = [];
            entries.forEach(e => {
                if ((e.turn || 0) > T - 5) { rimasti.push(e); return; }   // troppo giovane: esente
                const res = GR().welfareInfo(e.key).res;
                const ha = (player.scorte[res] || 0) >= 1;
                if (!e.dormant) {
                    if (ha) { player.scorte[res] -= 1; rimasti.push(e); }               // pagata
                    else { rimasti.push({ key: e.key, turn: e.turn, dormant: true });    // → dormiente
                        eventi.push({ key: e.key, res, esito: 'dormiente', prov: hub.id }); }
                } else {
                    if (ha) { player.scorte[res] -= 1; rimasti.push({ key: e.key, turn: e.turn, dormant: false });
                        eventi.push({ key: e.key, res, esito: 'riattivata', prov: hub.id }); }   // rimediata
                    else { eventi.push({ key: e.key, res, esito: 'crollata', prov: hub.id }); }  // → crolla (fuori)
                }
            });
            E().setWelfare(hub, rimasti);
        });
        player.welfareMaintTurn = T;
        if (eventi.length) player.welfareAvvisi.push({ turno: T, eventi, letto: false });
        return eventi.length ? { prov: eventi[0].prov, eventi } : null;
    }

    // Quante migliorie di Sanità ATTIVE ha una città.
    function healthOf(path) {
        return GR().welfareCount(E().welfare(path).filter(e => !e.dormant).map(e => e.key), 'sanita');
    }

    // SANITÀ DELLE CITTÀ (regola dell'utente 2026-12-28, GameRules.healthTier):
    // a inizio turno, per ogni polo del regno. «Attorno» = province proprie che
    // confinano via terra. Si ammalano solo i fanti e mai sotto il presidio minimo
    // (desertFanteFrom); i nuovi arrivi vanno dove c'è ancora posto.
    function healthFrom() { return GR().healthFrom(!!(R().solo && R().solo())); }
    function healthOn() { return cityModelOn() && R().turn() >= healthFrom(); }
    function cityHealth(player) {
        if (!healthOn()) return null;
        const eventi = [];
        welfareHubs(player).forEach(hub => {
            const sanita = healthOf(hub);
            const t = GR().healthTier(sanita);
            const attorno = Array.from(new Set(E().landNeighbors(hub.id) || []))
                .map(id => E().path(id))
                .filter(p => p && E().owner(p) === player.name);
            const via = [];
            for (let i = 0; i < t.attorno; i++) {
                const da = attorno.slice()
                    .sort((a, b) => E().countPiece(b, 'soldato') - E().countPiece(a, 'soldato'))
                    .find(p => desertFanteFrom(player, p, 'malattia'));
                if (!da) break;
                via.push(da.id);
            }
            for (let i = 0; i < t.citta; i++) if (desertFanteFrom(player, hub, 'malattia')) via.push(hub.id);
            if (via.length) eventi.push({ kind: 'sanita', prov: hub.id, sanita, malati: via });
            if (t.arrivi > 0) {
                const posti = attorno.filter(p => roomFor(p) > 0);
                if (posti.length) {
                    const p = posti[Math.floor(Math.random() * posti.length)];
                    const n = Math.min(t.arrivi, roomFor(p));
                    E().addPiece(p, 'soldato', n);
                    E().setArmyColor(p, player.color);
                    E().redrawProvince(p);
                    eventi.push({ kind: 'sanita', prov: hub.id, sanita, arrivi: n, dove: p.id });
                }
            }
        });
        // Solo buone notizie: restano nel giornale senza chiedere una spunta.
        pushUpkeepNotice(player, R().turn(), eventi, !eventi.some(e => e.malati));
        return eventi.length ? { eventi } : null;
    }

    // I poli che portano migliorie: la Capitale e, dal ciclo V, ogni Città.
    function welfareHubs(player) {
        const cap = R().getCapitalPathFor(player);
        if (!cap) return [];
        const out = [cap];
        if (cityModelOn()) {
            E().ownedPaths(player.name).forEach(p => {
                if (p.id !== cap.id && E().countPiece(p, 'citta') > 0) out.push(p);
            });
        }
        return out;
    }

    // ==================================================================
    //  MAGAZZINO E MANUTENZIONE (docs/regole/RISORSE_ECONOMIA.md)
    //  Le regole (tetti, costi, conto) sono pure in game-rules.js; qui si
    //  applicano. Tutto lo stato vive sul RECORD del regno, non sulla mappa:
    //    player.magazzino     livello 1-3
    //    player.dormienti     [{prov, tipo, dal}] strutture che non hanno pagato
    //    player.manutenzione  {turno, grano, bestiame, pietraStrade} debiti aperti
    //  Gli esiti finiscono in player.welfareAvvisi (la stessa pergamena
    //  «Manutenzione» delle migliorie civiche), con `kind` per distinguerli.
    // ==================================================================
    const DORMANT_TYPES = ['capitale', 'citta', 'fortezza', 'mercato', 'vascello', 'barca'];
    const UPKEEP_NOTICES_MAX = 40;

    function warehouseCapOf(player) { return GR().warehouseCap(GR().warehouseLevel(player)); }

    function upkeepState(player) {
        if (!player.manutenzione || typeof player.manutenzione !== 'object') player.manutenzione = {};
        return player.manutenzione;
    }

    // `silenzioso`: nasce già letto — va nel giornale della plancia ma non apre
    // la pergamena (una manutenzione pagata tutta non merita un pop-up).
    function pushUpkeepNotice(player, turno, eventi, silenzioso) {
        if (!eventi || !eventi.length) return;
        if (!Array.isArray(player.welfareAvvisi)) player.welfareAvvisi = [];
        player.welfareAvvisi.push({ turno, eventi, letto: !!silenzioso });
        while (player.welfareAvvisi.length > UPKEEP_NOTICES_MAX) player.welfareAvvisi.shift();
    }

    // Quante strutture di quel tipo ci sono nella provincia (navi comprese).
    function structureCount(path, tipo) {
        if (tipo === 'barca' || tipo === 'vascello') return E().ships(path).filter(s => s.tipo === tipo).length;
        return E().countPiece(path, tipo);
    }

    // Le strutture DORMIENTI del regno, ripulite da ciò che non vale più: una
    // provincia persa (la conquista azzera il debito — è del nuovo padrone, e
    // per lui è una struttura nuova), una Capitale spostata, una nave affondata.
    function dormantList(player) {
        if (!player || !Array.isArray(player.dormienti) || !player.dormienti.length) return [];
        const keep = [];
        const seen = {};
        player.dormienti.forEach(d => {
            if (!d || !d.prov || DORMANT_TYPES.indexOf(d.tipo) < 0) return;
            const path = E().path(d.prov);
            if (!path || E().owner(path) !== player.name) return;
            const k = d.prov + '|' + d.tipo;
            seen[k] = (seen[k] || 0) + 1;
            if (seen[k] > structureCount(path, d.tipo)) return;
            keep.push(d);
        });
        if (keep.length !== player.dormienti.length) player.dormienti = keep;
        return keep;
    }

    // { idProvincia: { tipo: n } } — la forma che legge GameRules.turnProduction.
    function dormantMap(player) {
        const m = {};
        dormantList(player).forEach(d => {
            if (!m[d.prov]) m[d.prov] = {};
            m[d.prov][d.tipo] = (m[d.prov][d.tipo] || 0) + 1;
        });
        return m;
    }

    function isDormant(player, provId, tipo) {
        return dormantList(player).some(d => d.prov === provId && d.tipo === tipo);
    }

    // Gli scafi USABILI di una provincia: quelli dormienti restano in porto
    // (non salpano, non sbarcano, non collegano un'isola). Gli scafi non hanno
    // un'identità propria, quindi si conta: i dormienti sono gli ultimi di quel
    // tipo nella lista.
    function hullsOf(path) {
        const all = E().ships(path);
        if (!all.length) return all;
        const owner = E().owner(path);
        const pl = owner ? R().players().find(p => p.name === owner) : null;
        if (!pl || !Array.isArray(pl.dormienti) || !pl.dormienti.length) return all;
        const off = {};
        pl.dormienti.forEach(d => { if (d && d.prov === path.id) off[d.tipo] = (off[d.tipo] || 0) + 1; });
        if (!off.barca && !off.vascello) return all;
        const out = [];
        const tolti = {};
        for (let i = all.length - 1; i >= 0; i--) {
            const t = all[i].tipo;
            if ((tolti[t] || 0) < (off[t] || 0)) { tolti[t] = (tolti[t] || 0) + 1; continue; }
            out.unshift(all[i]);
        }
        return out;
    }

    // Cosa possiede il regno, per il conto della manutenzione.
    function upkeepInventory(player) {
        const paths = E().ownedPaths(player.name);
        const owned = new Set(paths.map(p => p.id));
        const strutture = {};
        GR().UPKEEP_ORDER.forEach(t => { strutture[t] = 0; });
        const elenco = [];
        let fanti = 0, cavalieri = 0;
        paths.forEach(p => {
            GR().UPKEEP_ORDER.forEach(tipo => {
                const n = structureCount(p, tipo);
                for (let i = 0; i < n; i++) elenco.push({ prov: p.id, tipo });
                strutture[tipo] += n;
            });
            // I CANNONI (regola dell'utente 2026-12-11) sono macchine, non bocche
            // da sfamare: non contano nel Grano dei fanti, niente manutenzione.
            const sold = E().countPiece(p, 'soldato'), cav = E().cav(p), cann = E().cann(p);
            fanti += Math.max(0, sold - cav - cann);
            cavalieri += cav;
        });
        // I corpi di spedizione su suolo alleato sono uomini di questo regno: mangiano anche loro.
        (player.corpiSpedizione || []).forEach(c => {
            const cav = c.cav || 0, cann = c.cann || 0;
            fanti += Math.max(0, (c.soldati || 0) - cav - cann);
            cavalieri += cav;
        });
        const ord = GR().UPKEEP_ORDER;
        elenco.sort((a, b) => ord.indexOf(a.tipo) - ord.indexOf(b.tipo));
        const strade = E().roads().filter(r => owned.has(r.a) && owned.has(r.b)).length;
        return { strutture, elenco, strade, fanti, cavalieri };
    }

    // Il conto della PROSSIMA manutenzione, per la plancia.
    function upkeepPreview(player) {
        const inv = upkeepInventory(player);
        const lvl = GR().warehouseLevel(player);
        const bill = GR().upkeepBill(lvl, inv);
        // Due conti con cadenze diverse: strutture ogni UPKEEP_EVERY turni,
        // truppe ogni TROOP_UPKEEP_EVERY. Se il conto di questo turno è già
        // stato pagato (succede a inizio turno), il prossimo è al giro dopo.
        const T = R().turn();
        const st = upkeepState(player);
        let turno = GR().nextUpkeepTurn(T);
        if (turno === T && st.turno === turno) turno += GR().UPKEEP_EVERY;
        let turnoTruppe = GR().nextTroopUpkeepTurn(T);
        if (turnoTruppe === T && st.turnoTruppe === turnoTruppe) turnoTruppe += GR().TROOP_UPKEEP_EVERY;
        // Il Grano salta i conti della tregua (35-40): il suo può cadere più in là.
        let turnoGrano = GR().nextGrainUpkeepTurn(T);
        if (turnoGrano === T && st.turnoTruppe === turnoGrano) turnoGrano = GR().nextGrainUpkeepTurn(T + 1);
        const risorseTruppe = GR().emptyScorte();
        risorseTruppe.grano = bill.truppe.grano;
        risorseTruppe.bestiame = bill.truppe.bestiame;
        const risorseStrutture = Object.assign({}, bill.risorse);
        risorseStrutture.grano -= bill.truppe.grano;
        risorseStrutture.bestiame -= bill.truppe.bestiame;
        return Object.assign({}, bill, {
            livello: lvl, turno, turnoTruppe, turnoGrano, risorseStrutture, risorseTruppe, inv,
            debito: Object.assign({}, upkeepState(player)), dormienti: dormantList(player).slice()
        });
    }

    // I COSTI DELLA CORONA, per la colonna del turno: le prossime manutenzioni di
    // un regno qualsiasi (umano o IA), una per voce, in ordine di turno:
    //   truppe     — Grano dei fanti e Bestiame dei cavalieri, ogni 7 turni;
    //   strutture  — Capitale, Città, Fortezze, Mercati, navi e strade, ogni 3
    //                turni, solo da magazzino livello 2;
    //   migliorie  — le migliorie civiche della Capitale (§6.1), ogni 5 turni,
    //                1 unità ciascuna, con la stessa esenzione del primo ciclo.
    // Calcolo sullo stato di adesso: non tocca nulla. `scorte` è quel che c'è
    // in magazzino ora, per dire subito se un conto resterebbe scoperto.
    function upkeepForecast(player) {
        const T = Math.max(1, R().turn() | 0);
        const pv = upkeepPreview(player);
        const truppe = { voce: 'truppe', fanti: pv.inv.fanti, cavalieri: pv.inv.cavalieri };
        const conti = [];
        if (pv.turnoGrano === pv.turnoTruppe) {
            conti.push(Object.assign({ turno: pv.turnoTruppe, risorse: pv.risorseTruppe }, truppe));
        } else {
            // Tregua del Grano (35-40): il conto dei cavalieri resta al suo
            // turno, quello dei fanti slitta al primo dopo la tregua.
            const bes = GR().emptyScorte(); bes.bestiame = pv.risorseTruppe.bestiame;
            const gra = GR().emptyScorte(); gra.grano = pv.risorseTruppe.grano;
            conti.push(Object.assign({ turno: pv.turnoTruppe, risorse: bes, solo: 'bestiame' }, truppe));
            conti.push(Object.assign({ turno: pv.turnoGrano, risorse: gra, solo: 'grano' }, truppe));
        }
        if (pv.strutture) {
            conti.push({ voce: 'strutture', turno: pv.turno, risorse: pv.risorseStrutture,
                strutture: Object.assign({}, pv.inv.strutture), strade: pv.inv.strade });
        }
        const entries = [];
        welfareHubs(player).forEach(h => E().welfare(h).forEach(e => entries.push(e)));
        if (entries.length) {
            let first = T % 5 === 0 ? T : T + (5 - T % 5);
            if (first === T && player.welfareMaintTurn === T) first += 5;
            // Il primo prelievo in cui la miglioria ha già compiuto il ciclo pieno.
            const dueAt = e => { let M = first; while ((e.turn || 0) > M - 5) M += 5; return M; };
            const turno = Math.min.apply(null, entries.map(dueAt));
            const dovute = entries.filter(e => dueAt(e) === turno);
            const risorse = GR().emptyScorte();
            dovute.forEach(e => { risorse[GR().welfareInfo(e.key).res] += 1; });
            conti.push({ voce: 'migliorie', turno, risorse,
                migliorie: dovute.map(e => ({ key: e.key, dormiente: !!e.dormant })) });
        }
        conti.sort((a, b) => a.turno - b.turno);
        return { turno: T, conti, scorte: Object.assign(GR().emptyScorte(), player.scorte || {}),
            debito: pv.debito, dormienti: pv.dormienti };
    }

    // DISERZIONE (§Manutenzione, truppe): un uomo se ne va da dove ce ne sono
    // di più, mai sotto il presidio minimo. Fra i fanti partono prima i
    // mercenari: sono i meno legati alla corona.
    function desert(player, unita) {
        const paths = E().ownedPaths(player.name).filter(p => GR().spendableTroops(E().countPiece(p, 'soldato')) > 0);
        let best = null, bestN = 0;
        paths.forEach(p => {
            const cav = E().cav(p), n = unita === 'cavaliere' ? cav : E().countPiece(p, 'soldato') - cav;
            if (n > bestN) { best = p; bestN = n; }
        });
        if (!best) return null;
        const merc = E().merc(best), cav = E().cav(best);
        E().addPiece(best, 'soldato', -1);
        if (unita === 'cavaliere') E().setCav(best, cav - 1);
        else if (merc > 0) E().setMerc(best, merc - 1);
        E().redrawProvince(best);
        turnLog(player, { az: 'diserzione', p: best.id, u: unita, f: null });
        return best.id;
    }

    // Un FANTE se ne va da `path`: mercenari per primi, mai sotto il presidio
    // minimo, mai un cavaliere (quelli rispondono al Bestiame). false se lì
    // non c'è nessuno che possa partire.
    // `az` = la voce del registro: 'diserzione', o 'malattia' per la Sanità.
    function desertFanteFrom(player, path, az) {
        const sold = E().countPiece(path, 'soldato'), cav = E().cav(path), cann = E().cann(path);
        if (GR().spendableTroops(sold) <= 0 || sold - cav - cann <= 0) return false;
        const merc = E().merc(path);
        E().addPiece(path, 'soldato', -1);
        if (merc > 0) E().setMerc(path, merc - 1);
        E().redrawProvince(path);
        turnLog(player, { az: az || 'diserzione', p: path.id, u: 'fante', f: null });
        return true;
    }

    // DISERZIONE DELLA TREGUA (regola dell'utente 2026-12-03, turni 35-40,
    // GameRules.grainPaused): torna la regola di prima, a prescindere da quanto
    // Grano manca — 1 fante dalla Capitale e 1 dalla provincia più popolosa
    // (più uomini, Capitale esclusa; se lì non può partire nessuno, la
    // successiva). Torna l'elenco delle province da cui è partito qualcuno.
    function desertForGrainTruce(player) {
        const via = [];
        const cap = R().getCapitalPathFor(player);
        if (cap && desertFanteFrom(player, cap)) via.push(cap.id);
        const altre = E().ownedPaths(player.name)
            .filter(p => !(cap && p.id === cap.id))
            .map(p => ({ p, n: E().countPiece(p, 'soldato') }))
            .sort((a, b) => b.n - a.n);
        for (const x of altre) {
            if (desertFanteFrom(player, x.p)) { via.push(x.p.id); break; }
        }
        return via;
    }

    // DISERZIONE PER IL GRANO (regola dell'utente 2026-12-01, GameRules
    // GRAIN_DESERT_*): con `manca` Grano scoperti partono fino a 2 fanti dalla
    // Capitale e 1 fante ciascuna da `manca` province diverse prese a caso fra
    // quelle con più di 4 uomini (Capitale esclusa). Se le province adatte sono
    // meno di `manca`, partono solo da quelle che ci sono.
    // Torna l'elenco delle province da cui è partito qualcuno, una voce per uomo.
    function desertForGrain(player, manca) {
        const via = [];
        const cap = R().getCapitalPathFor(player);
        if (cap) {
            const nCap = Math.min(GR().GRAIN_DESERT_CAPITAL_MAX, manca);
            for (let i = 0; i < nCap; i++) if (desertFanteFrom(player, cap)) via.push(cap.id);
        }
        const pool = E().ownedPaths(player.name).filter(p => {
            if (cap && p.id === cap.id) return false;
            const sold = E().countPiece(p, 'soldato');
            return sold > GR().GRAIN_DESERT_MIN_MEN && sold - E().cav(p) - E().cann(p) > 0;
        });
        for (let i = pool.length - 1; i > 0; i--) {          // mescola (Fisher-Yates)
            const j = Math.floor(Math.random() * (i + 1));
            const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
        }
        pool.slice(0, manca).forEach(p => { if (desertFanteFrom(player, p)) via.push(p.id); });
        return via;
    }

    // LA MANUTENZIONE di inizio turno. Gira per TUTTI in beginTurn, dopo la
    // raccolta (si paga anche con quel che si è appena raccolto).
    //  · Turno di manutenzione: si presenta il conto. Truppe ogni 7 turni
    //    (multipli di 7), a ogni livello; strutture e strade ogni 3 (multipli
    //    di 3), solo da magazzino livello 2. Il debito delle
    //    truppe NON si accumula: il conto riparte da quel che devi adesso (il
    //    vecchio l'hai già pagato in disertori).
    //  · Turno della paga delle truppe: Grano e Bestiame dovuti si scalano da
    //    sé; se non bastano, i disertori partono già in quel turno.
    //  · Turni dopo: il debito delle TRUPPE (Grano e Bestiame) NON si salda da
    //    sé (regola dell'utente 2026-12-03) — il regno sceglie se pagarlo
    //    («Sfama le truppe» / «Nutri i cavalieri», payTroopGrain) o lasciar
    //    disertare. Le strade invece si saldano da sé appena le scorte lo
    //    permettono. Le strutture dormienti si riattivano al conto successivo
    //    o con «Salda la manutenzione» (payUpkeep).
    //  · Tregua del Grano (GameRules.grainPaused, turni 35-40): niente conto del
    //    Grano; il debito resta e, finché non si salda, vale la regola di prima:
    //    1 fante dalla Capitale + 1 dalla provincia più popolosa a turno,
    //    qualunque sia il Grano mancante (desertForGrainTruce). Dal 41 torna la
    //    diserzione piena. Il Bestiame non si ferma.
    function maintainKingdom(player) {
        const T = R().turn();
        const st = upkeepState(player);
        const scorte = player.scorte || (player.scorte = GR().emptyScorte());
        const versato = GR().emptyScorte();
        const take = (res, n) => {
            const x = Math.max(0, Math.min(n || 0, scorte[res] || 0));
            scorte[res] -= x; versato[res] += x;
            return x;
        };
        const eventi = [];
        let periodo = false;

        // Due cadenze: le truppe ogni TROOP_UPKEEP_EVERY turni (7), le
        // strutture ogni UPKEEP_EVERY (3). Quando cadono insieme (21, 42…)
        // le truppe pagano per prime, come sempre.
        const contoTruppe = GR().isTroopUpkeepTurn(T) && st.turnoTruppe !== T;
        const contoStrutture = GR().isUpkeepTurn(T) && st.turno !== T;
        if (contoTruppe || contoStrutture) {
            periodo = true;
            const inv = upkeepInventory(player);
            const lvl = GR().warehouseLevel(player);
            const bill = GR().upkeepBill(lvl, inv);
            if (contoTruppe) {
                st.turnoTruppe = T;
                if (GR().isGrainUpkeepTurn(T)) st.grano = bill.truppe.grano - take('grano', bill.truppe.grano);
                st.bestiame = bill.truppe.bestiame - take('bestiame', bill.truppe.bestiame);
            }
            // Il debito delle truppe non si salda da sé (regola dell'utente
            // 2026-12-03): decide il regno, con «Sfama le truppe» / «Nutri i cavalieri».
            if (!contoStrutture) {
                if (st.pietraStrade > 0) st.pietraStrade -= take('pietra', st.pietraStrade);
            } else if (bill.strutture) {
                st.turno = T;
                // Le dormienti di prima, per riconoscere chi si riattiva e da quando dorme.
                const vecchie = {};
                dormantList(player).forEach(d => {
                    const k = d.prov + '|' + d.tipo;
                    (vecchie[k] = vecchie[k] || []).push(d.dal || T);
                });
                const nuove = [];
                inv.elenco.forEach(s => {
                    const cost = GR().UPKEEP_STRUCT[s.tipo];
                    const res = Object.keys(cost)[0];
                    const k = s.prov + '|' + s.tipo;
                    const dormiva = vecchie[k] && vecchie[k].length ? vecchie[k].shift() : null;
                    if ((scorte[res] || 0) >= cost[res]) {
                        take(res, cost[res]);
                        if (dormiva != null) eventi.push({ kind: 'struttura', tipo: s.tipo, prov: s.prov, esito: 'riattivata', res });
                    } else {
                        nuove.push({ prov: s.prov, tipo: s.tipo, dal: dormiva != null ? dormiva : T });
                        if (dormiva == null) eventi.push({ kind: 'struttura', tipo: s.tipo, prov: s.prov, esito: 'dormiente', res });
                    }
                });
                player.dormienti = nuove;
                st.pietraStrade = bill.strade - take('pietra', bill.strade);
                if (st.pietraStrade > 0) eventi.push({ kind: 'strade', manca: st.pietraStrade });
            } else {
                st.turno = T;
                st.pietraStrade = 0;
                player.dormienti = [];
            }
        } else {
            // Turno qualunque: le strade si saldano da sé appena si può.
            // GRANO e BESTIAME no (regola dell'utente 2026-12-03): quel che
            // raccogli resta tuo, e sei tu a scegliere se pagare il debito delle
            // truppe (payTroopGrain) o accettare la diserzione.
            if (st.pietraStrade > 0) st.pietraStrade -= take('pietra', st.pietraStrade);
        }

        // Il debito delle truppe segue le BOCCHE da sfamare: se nel frattempo
        // l'esercito è sceso sotto la soglia (disertori, battaglie), il conto
        // scende con lui — 14 fanti non chiedono Grano, e non devono più disertare.
        if (st.grano > 0 || st.bestiame > 0) {
            const inv = upkeepInventory(player);
            const ora = GR().troopUpkeep(inv.fanti, inv.cavalieri);
            st.grano = Math.min(st.grano || 0, ora.grano);
            st.bestiame = Math.min(st.bestiame || 0, ora.bestiame);
        }

        // DISERZIONE: ogni turno scoperto costa uomini. Grano: fino a 2 fanti
        // dalla Capitale + 1 da tante province a caso quanti sono i Grano
        // mancanti (desertForGrain). Bestiame: un cavaliere a turno.
        // Nella tregua (35-40) la regola di prima: 1 + 1 a turno, a prescindere.
        if (st.grano > 0) {
            const tregua = GR().grainPaused(T);
            const via = tregua ? desertForGrainTruce(player) : desertForGrain(player, st.grano);
            eventi.push({ kind: 'truppe', res: 'grano', manca: st.grano, disertori: via, tregua,
                capitale: (R().getCapitalPathFor(player) || {}).id || null });
        }
        if (st.bestiame > 0) {
            const prov = desert(player, 'cavaliere');
            eventi.push({ kind: 'truppe', res: 'bestiame', manca: st.bestiame, disertore: prov ? 'cavaliere' : null, prov });
        }

        const pagato = GR().RES.some(k => versato[k] > 0);
        if (periodo || pagato) {
            eventi.unshift({ kind: 'conto', periodo, versato,
                prossimo: Math.min(GR().nextUpkeepTurn(T + 1), GR().nextTroopUpkeepTurn(T + 1)) });
        }
        // Senza problemi (solo il conto pagato) l'avviso resta nel giornale e
        // non apre la pergamena.
        const problemi = eventi.some(e => e.kind !== 'conto' && !(e.kind === 'struttura' && e.esito === 'riattivata'));
        pushUpkeepNotice(player, T, eventi, !problemi);
        return eventi.length ? { eventi } : null;
    }

    // «SALDA LA MANUTENZIONE» (fase Costruisci): paga subito i debiti aperti e
    // riattiva le strutture dormienti, una unità ciascuna, nell'ordine del conto
    // (Capitale prima). Quel che non si può pagare resta com'è.
    function payUpkeep(player) {
        const turnErr = requirePhase(player, 'costruisci'); if (turnErr) return turnErr;
        const st = upkeepState(player);
        const scorte = player.scorte;
        const versato = GR().emptyScorte();
        const take = (res, n) => {
            const x = Math.max(0, Math.min(n || 0, scorte[res] || 0));
            scorte[res] -= x; versato[res] += x;
            return x;
        };
        const fatti = [];
        // Grano e Bestiame delle truppe NON passano di qui: sono una scelta a sé
        // (payTroopGrain), così si può riattivare una struttura senza per
        // forza sfamare l'esercito, e viceversa.
        const ord = GR().UPKEEP_ORDER;
        const restano = [];
        dormantList(player).slice()
            .sort((a, b) => ord.indexOf(a.tipo) - ord.indexOf(b.tipo))
            .forEach(d => {
                const cost = GR().UPKEEP_STRUCT[d.tipo];
                const res = Object.keys(cost)[0];
                if ((scorte[res] || 0) >= cost[res]) {
                    take(res, cost[res]);
                    fatti.push(structureLabel(d.tipo) + ' a ' + labelOf(d.prov));
                } else restano.push(d);
            });
        player.dormienti = restano;
        if (st.pietraStrade > 0) { st.pietraStrade -= take('pietra', st.pietraStrade); if (!st.pietraStrade) fatti.push('le strade'); }

        if (!GR().RES.some(k => versato[k] > 0)) {
            const aperto = st.pietraStrade > 0 || restano.length;
            return fail(aperto ? 'Non hai le risorse per saldare la manutenzione.' : 'Non c\'è nessuna manutenzione da saldare.');
        }
        E().refresh();
        E().save();
        const txt = GR().goodsText ? GR().RES.filter(k => versato[k] > 0).map(k => versato[k] + ' ' + GR().RES_LABEL[k]).join(', ') : '';
        const resta = (st.pietraStrade > 0 || restano.length) ? ' Resta ancora qualcosa da pagare.' : '';
        return done('Manutenzione saldata (' + txt + ')' + (fatti.length ? ': ' + fatti.join(', ') + '.' : '.') + resta,
            { prov: homeId(player) });
    }

    // «SFAMA LE TRUPPE» / «NUTRI I CAVALIERI» (regola dell'utente 2026-12-03):
    // dopo il turno della paga il debito delle truppe NON si salda da sé. Il
    // regno sceglie: versa ora quel che ha (anche solo una parte: meno Grano
    // mancante = meno disertori al prossimo inizio turno) oppure tiene le
    // scorte e accetta la diserzione. `res`: 'grano' (fanti, default) o
    // 'bestiame' (cavalieri). Nel proprio turno, in fase Costruisci.
    function payTroopGrain(player, res) {
        const turnErr = requirePhase(player, 'costruisci'); if (turnErr) return turnErr;
        const k = res === 'bestiame' ? 'bestiame' : 'grano';
        const nome = k === 'grano' ? 'Grano' : 'Bestiame';
        const chi = k === 'grano' ? 'alle truppe' : 'ai cavalieri';
        const st = upkeepState(player);
        const debito = st[k] || 0;
        if (!(debito > 0)) return fail((k === 'grano' ? 'Le truppe' : 'I cavalieri') + ' non aspettano ' + nome + ': non c\'è niente da pagare.');
        const hai = (player.scorte && player.scorte[k]) || 0;
        if (!hai) return fail('Non hai ' + nome + ' in magazzino: mancano ' + debito + ' ' + nome + ' ' + chi + '.');
        const n = Math.min(debito, hai);
        player.scorte[k] = hai - n;
        st[k] = debito - n;
        E().refresh();
        E().save();
        const versati = (n === 1 ? 'versato 1 ' : 'versati ' + n + ' ') + nome;
        return done(st[k]
            ? versati.charAt(0).toUpperCase() + versati.slice(1) + ' ' + chi + ': ne mancano ancora ' + st[k] +
              (k === 'grano' ? ', la diserzione continua ma più piccola.' : ', un cavaliere continua a disertare a ogni turno.')
            : (k === 'grano' ? 'Truppe sfamate: ' : 'Cavalieri nutriti: ') + versati + ', la diserzione si ferma.',
            { prov: homeId(player) });
    }

    function structureLabel(tipo) {
        if (tipo === 'barca') return 'Nave';
        if (tipo === 'vascello') return 'Veliero';
        return (GR().ITEM_LABEL && GR().ITEM_LABEL[tipo]) || tipo;
    }

    // AMPLIA IL MAGAZZINO (fase Costruisci): 1000 monete per livello, fino al 3.
    // Il primo ampliamento spegne lo scudo dei regni nuovi: da lì anche le
    // strutture pagano la manutenzione.
    function upgradeWarehouse(player) {
        const turnErr = requirePhase(player, 'costruisci'); if (turnErr) return turnErr;
        const lvl = GR().warehouseLevel(player);
        const cost = GR().warehouseUpgradeCost(lvl);
        if (!cost) return fail('Il magazzino è già al livello massimo (' + lvl + ').');
        const afford = GR().canAfford(player, cost, 0);
        if (!afford.ok) return fail('Non puoi permettertelo: ' + GR().missingText(afford.missing) + '.');
        payConstruction(player, cost, null);
        player.magazzino = lvl + 1;
        const nota = (lvl + 1 === GR().STRUCT_UPKEEP_LEVEL)
            ? ' Da ora anche Capitale, Città, Fortezze, Mercati, navi e strade pagano la manutenzione ogni ' +
              GR().UPKEEP_EVERY + ' turni.' : '';
        E().refresh();
        E().save();
        return done('Magazzino al livello ' + (lvl + 1) + ': tetto di ' + GR().warehouseCap(lvl + 1) +
            ' per tipo di risorsa.' + nota, { prov: homeId(player) });
    }

    // IL TETTO DEL MAGAZZINO, a fine turno di chi gioca: l'eccedenza si vende da
    // sola (50 monete ogni 3 risorse, contate su tutti i tipi), il resto va perso.
    // A fine turno e non alla raccolta: così il giocatore ha il turno intero per
    // spendere, scambiare o ampliare prima di perdere qualcosa.
    function applyWarehouseCap(player) {
        if (!player || !player.scorte) return null;
        const cap = warehouseCapOf(player);
        const ov = GR().overflowOf(player.scorte, cap);
        if (!ov.totale) return null;
        Object.keys(ov.eccedenza).forEach(k => { player.scorte[k] -= ov.eccedenza[k]; });
        player.monete = (player.monete || 0) + ov.monete;
        pushUpkeepNotice(player, R().turn(), [{
            kind: 'magazzino', cap, eccedenza: ov.eccedenza, totale: ov.totale, monete: ov.monete, perse: ov.perse
        }], false);
        return ov;
    }

    // Trasloco fisico del seggio: la vecchia Capitale diventa Città (non si rade
    // nulla — l'insediamento resta, cambia solo grado), la nuova provincia diventa
    // Capitale. È l'UNICO punto che sposta il seggio: lo chiamano sia lo
    // spostamento volontario (moveCapital) sia la promozione di una Capitale presa
    // (resolveCapital), così le due strade non possono divergere. `oldPath` può
    // essere null (adozione di una prima Capitale conquistata: non c'è vecchia
    // sede da declassare).
    // SUCCESSIONE DELLA CAPITALE (regola dell'utente 2026-12-02): un regno che
    // resta senza Capitale (conquistata, razziata, liberata da un evento) ne ha
    // subito una nuova, gratis: la sua Città con PIÙ UOMINI (a parità la prima
    // trovata). Senza Città resta senza Capitale e dovrà costruirla. Le migliorie
    // civiche non passano: erano della vecchia sede. Restituisce la nuova sede.
    // Perdere la propria Capitale costa prestigio (regola dell'utente 2026-12-02),
    // per conquista come per razzia. Il contatore non scende sotto zero.
    function loseCapitalPrestige(player) {
        if (!player) return 0;
        const prima = player.puntiPrestigio || 0;
        player.puntiPrestigio = Math.max(0, prima - GR().PRESTIGE_CAPITAL_LOST);
        return prima - player.puntiPrestigio;
    }

    // Regola dell'utente 2026-12-08: la nuova sede parte SENZA edifici del
    // benessere — anche una Capitale nemica presa e declassata a Città li
    // avrebbe tenuti.
    function succeedCapital(player) {
        if (!player || R().getCapitalPathFor(player)) return null;
        const owned = E().ownedPaths(player.name);
        const piuPopolosa = list => {
            let best = null, bestN = -1;
            list.forEach(p => {
                const n = E().countPiece(p, 'soldato');
                if (n > bestN) { best = p; bestN = n; }
            });
            return best;
        };
        const best = piuPopolosa(owned.filter(p => E().countPiece(p, 'citta') > 0));
        if (!best) return null;
        if (E().welfare(best).length) E().setWelfare(best, []);
        seatCapital(player, null, best);
        return best;
    }

    function seatCapital(player, oldPath, newPath) {
        if (oldPath && oldPath.id !== newPath.id) {
            E().addPiece(oldPath, 'capitale', -E().countPiece(oldPath, 'capitale'));
            E().addPiece(oldPath, 'citta', 1);
            // Le migliorie civiche (§6.1) erano della città-capitale: abbandonando
            // il seggio si annullano (non è più la stessa città, regola dell'utente).
            // La nuova sede parte senza — se ne costruiscono di sue.
            E().setWelfare(oldPath, []);
            E().setArmyColor(oldPath, player.color);
            E().redrawProvince(oldPath);
        }
        // La provincia presa poteva essere stata declassata a Città un attimo prima
        // (default della conquista): tolgo la Città prima di posare la Capitale, così
        // l'esclusività Capitale/Città/Fortezza resta rispettata.
        E().addPiece(newPath, 'citta', -E().countPiece(newPath, 'citta'));
        if (E().countPiece(newPath, 'capitale') === 0) E().addPiece(newPath, 'capitale', 1);
        E().setArmyColor(newPath, player.color);
        E().redrawProvince(newPath);
        // La fede di STATO è quella della Capitale: spostando il seggio può
        // essere cambiata in questo istante, e le province conquistate seguono la
        // CORONA (§la fede segue la spada). Riallinearle qui e non aspettare il
        // prossimo giro completo: fino ad allora la mappa delle fedi mostrerebbe
        // un impero che non esiste più.
        if (R().syncStateFaiths) R().syncStateFaiths();
        // Le Felicità restano sulla vecchia sede (annullate): il piano della
        // Festa va riletto dalla nuova Capitale già adesso.
        refreshFesta(player, false);
    }

    // Sposta la Capitale su una provincia propria (500 monete). La vecchia sede
    // diventa Città. Non si ridà la strada gratuita — è un bonus di fondazione,
    // non di trasloco.
    function moveCapital(player, provId) {
        const turnErr = requirePhase(player, 'costruisci'); if (turnErr) return turnErr;
        const cap = R().getCapitalPathFor(player);
        if (!cap) return fail('Non hai ancora una Capitale: prima costruiscine una.');
        const path = E().path(provId);
        if (!path) return fail('Provincia sconosciuta.');
        if (E().owner(path) !== player.name) return fail('Puoi spostare la Capitale solo su una tua provincia.');
        if (path.id === cap.id) return fail('La Capitale è già qui.');
        // Il seggio si trasloca SOLO su una propria Città (regola dell'utente):
        // prima si fonda la Città, poi vi si sposta la Capitale — altrimenti
        // spostare la Capitale su una provincia qualunque sarebbe troppo facile.
        // La Città viene assorbita dal seggio (seatCapital toglie la Città prima
        // di posare la Capitale).
        if (E().countPiece(path, 'citta') === 0) {
            return fail('Puoi spostare la Capitale solo in una tua Città: fondane una lì, prima.');
        }
        const cost = GR().COSTS.capitale;   // { monete: 500 }
        const afford = GR().canAfford(player, cost, spare(path));
        if (!afford.ok) return fail('Non puoi permetterti lo spostamento: ' + GR().missingText(afford.missing) + '.');

        pay(player, cost, path);
        seatCapital(player, cap, path);

        let fondazione = null;
        if (root.Chronicle) {
            fondazione = root.Chronicle.foundCapital(R().provinceLabel(path), R().turn(), player.name);
            fondazione.colore = player.color;
            fondazione.id = path.id;
        }
        E().refresh();
        E().save();
        return done('La Capitale si sposta a ' + R().provinceLabel(path) + ': ' +
            R().provinceLabel(cap) + ' resta come Città.',
            Object.assign({ prov: provId, provs: [provId, cap.id] }, fondazione ? { fondazione } : null));
    }

    // Decide la sorte di una Capitale nemica appena conquistata (player.capitalePresa).
    // Di default è già stata declassata a Città (applyBattleOutcome), quindi lo
    // stato è consistente: qui `promuovi=true` la promuove a Capitale ufficiale del
    // regno (e la vecchia diventa Città), senza costi. `promuovi=false` la lascia
    // Città. In entrambi i casi si chiude la pratica.
    function resolveCapital(player, promuovi) {
        const c = player.capitalePresa;
        if (!c) return fail('Non c\'è nessuna Capitale da decidere.');
        const to = E().path(c.toId);
        if (!to || E().owner(to) !== player.name) { player.capitalePresa = null; return done('Deciso.'); }
        let msg = R().provinceLabel(to) + ' resta una Città.';
        let fondazione = null;
        if (promuovi) {
            const old = R().getCapitalPathFor(player);   // la Capitale attuale (diversa da `to`, che ora è Città)
            seatCapital(player, old, to);
            msg = R().provinceLabel(to) + ' è ora la Capitale del regno' +
                (old && old.id !== to.id ? ': ' + R().provinceLabel(old) + ' torna una Città.' : '.');
            if (root.Chronicle) {
                fondazione = root.Chronicle.foundCapital(R().provinceLabel(to), R().turn(), player.name);
                fondazione.colore = player.color;
                fondazione.id = to.id;
            }
        }
        player.capitalePresa = null;
        E().refresh();
        E().save();
        return done(msg, Object.assign({ prov: c.toId }, fondazione ? { fondazione } : null));
    }

    // Strada fra due province proprie adiacenti via terra (§6).
    function buildRoad(player, aId, bId) {
        const turnErr = requirePhase(player, 'costruisci'); if (turnErr) return turnErr;
        const A = E().path(aId), B = E().path(bId);
        if (!A || !B) return fail('Provincia sconosciuta.');
        if (E().owner(A) !== player.name || E().owner(B) !== player.name) {
            return fail('La strada collega due province che possiedi.');
        }
        if (!E().areLandAdjacent(aId, bId)) return fail('Le due province non confinano via terra.');
        if (E().hasRoad(aId, bId)) return fail('Questa strada esiste già.');
        // Strade DISSESTATE (§Manutenzione): con la Pietra della manutenzione
        // ancora da versare non se ne aprono di nuove.
        const debitoStrade = (player.manutenzione && player.manutenzione.pietraStrade) || 0;
        if (debitoStrade > 0) {
            return fail('Le tue strade sono dissestate: prima versa ' + debitoStrade +
                ' Pietra di manutenzione (Salda la manutenzione).');
        }

        const gratis = (player.stradeGratis || 0) > 0;
        if (!gratis) {
            // Una Pietra sola: la Festa non la SCONTA mai (§Felicità, si sconta solo
            // un costo da almeno 2 unità di risorse), ma lo SCONTENTO del tier 0-1 la rincara — costFor lo
            // sa (una Strada arriva a 2 Pietre). GRATIS non passa di qui.
            const cost = GR().costFor('strada', player);
            const afford = GR().canAfford(player, cost, spare(A));
            if (!afford.ok) return fail('Non puoi permettertela: ' + GR().missingText(afford.missing) + '.');
            payConstruction(player, cost, A);
            E().redrawProvince(A);
        } else {
            player.stradeGratis--;
        }

        E().addRoad(aId, bId, player.color);
        E().redrawRoads();
        E().refresh();
        E().save();
        return done('Strada fra ' + R().provinceLabel(A) + ' e ' + R().provinceLabel(B) +
            (gratis ? ' (gratuita).' : '.'), { prov: aId, prov2: bId });
    }

    // Reclutamento (§5.3). Tre unità, tutte permanenti:
    //   Cavaliere   — 1 soldato a cavallo: entra in `data-cav` e in battaglia vale
    //                 1,4 fanti all'attacco in campo aperto (meno fra i monti e contro le mura, RisikoBattle).
    //   Guarnigione — 2 soldati di rinforzo, truppe normali che restano.
    //   Mercenario  — 1 soldato che RESTA per sempre, ma è di ventura: entra in
    //                 `data-merc` e da lì pesa su ogni battaglia della provincia
    //                 finché non muore o non viene mandato altrove (§9).
    function recruit(player, provId, type) {
        const turnErr = requirePhase(player, 'costruisci'); if (turnErr) return turnErr;
        if (GR().RECRUITABLE.indexOf(type) < 0) return fail('Non è un\'unità reclutabile.');
        if (!GR().isUnlocked(type, R().turn())) {
            return fail((GR().ITEM_LABEL[type] || type) + ': si recluta ' + GR().unlockLabel(type) +
                ' (dal turno ' + GR().unlockTurn(type) + ').');
        }
        const path = E().path(provId);
        if (!path) return fail('Provincia sconosciuta.');
        if (E().owner(path) !== player.name) return fail('Puoi reclutare solo nelle tue province.');

        // CAVALIERE GRATUITO (regola dell'utente): quelli della «Nobiltà forte» e
        // del Torneo stanno in `cavalieriDaSchierare` e si prendono QUI, in fase
        // Costruisci, come un Cavaliere qualunque ma senza pagare.
        const gratis = type === 'cavaliere' && (player.cavalieriDaSchierare || 0) > 0;
        const cost = GR().costFor(type, player);   // §Felicità: sconto della Festa, se attiva
        const afford = gratis ? { ok: true } : GR().canAfford(player, cost, spare(path));
        if (!afford.ok) return fail('Non puoi permettertelo: ' + GR().missingText(afford.missing) + '.');

        const n = (type === 'guarnigione') ? 2 : 1;
        const room = roomFor(path);
        if (n > room) return fail(R().provinceLabel(path) + ' non regge altri soldati.');

        if (gratis) player.cavalieriDaSchierare -= 1;
        else payConstruction(player, cost, path);
        E().addPiece(path, 'soldato', n);
        E().setArmyColor(path, player.color);

        // Il Mercenario entra in `data-merc` (ventura, §9); la Guarnigione è
        // rinforzo puro — soldati normali che restano, niente da segnare.
        if (type === 'mercenario') E().addMerc(path, n);
        // Il Cavaliere entra in `data-cav`: un soldato che all'attacco vale 1,4 (in difesa 1).
        if (type === 'cavaliere') E().addCav(path, n);
        // Il Cannone entra in `data-cann`: devastante contro le mura (RisikoBattle).
        if (type === 'cannone') E().addCann(path, n);

        E().redrawProvince(path);
        E().refresh();
        E().save();
        if (type === 'guarnigione') {
            return done('+' + n + ' soldati di rinforzo in ' + R().provinceLabel(path) + '.',
                { prov: provId });
        }
        if (type === 'cavaliere') {
            const cav = E().cav(path);
            return done('+1 cavaliere' + (gratis ? ' gratuito' : '') + ' in ' + R().provinceLabel(path) + ' (' + cav +
                ' in tutto): all\'attacco in campo aperto vale 1,4 fanti, in terreno chiuso 0,8, ' +
                'contro le mura meno di un fante; in difesa vale 1. In attacco e negli spostamenti scegli quanti fanti e quanti cavalieri muovere.',
                { prov: provId });
        }
        if (type === 'cannone') {
            const cann = E().cann(path);
            return done('+1 cannone in ' + R().provinceLabel(path) + ' (' + cann +
                ' in tutto): vale 2,5 fanti in campo aperto, 2 in terreno chiuso, e contro le mura vale ancora ' +
                'più di un fante (3 contro Città/Capitale, 3,5 contro una Fortezza) — l\'unica truppa che le mura ' +
                'rafforzano invece di frenare. In difesa vale 2. Resta a guarnigione finché non scegli di mandarlo: ' +
                'in attacco e negli spostamenti scegli quanti fanti e quanti cannoni muovere.',
                { prov: provId });
        }
        // Il mercenario si paga due volte: una in monete, una in affidabilità. La
        // seconda va detta subito, con la quota della provincia, o il giocatore
        // scopre il conto solo quando perde una battaglia che dava per vinta.
        const merc = E().merc(path), truppe = E().countPiece(path, 'soldato');
        return done('+1 mercenario in ' + R().provinceLabel(path) + ': resta per sempre, ma qui ' +
            merc + ' truppe su ' + truppe + ' sono ormai di ventura — in battaglia valgono un soldato, ' +
            'ma quanto rendano davvero si scopre sul campo.', { prov: provId });
    }

    // ---------- SPIE (§9.3) ----------
    // Si comprano OCCHI, non truppe: 300 monete e per 3 turni si vede di chi
    // sono una provincia lontana e le sue limitrofe. Nessuna pedina sulla mappa
    // e nessun grado di visibilità nuovo — la spia versa nella nebbia leggera
    // del §9.2, la stessa della portata di una nave: bandiere sì, guarnigioni no.
    // Le regole (costo, durata, tetto, raggio) e il conto dei passi stanno in
    // js/spies.js, che è puro; qui resta solo quel che tocca lo stato.
    //
    // Perché il bersaglio deve essere fuori dalla propria vista: la distanza non
    // basta a rendere una spia sensata — la provincia a 5 confini può essere
    // raggiunta anche dalla portata di un Veliero, e allora quelle 300 monete
    // comprerebbero una cosa che si ha già.

    function SP() { return root.Spies; }

    function spiesOf(player) {
        return SP() ? SP().active(player.spie, R().turn()) : [];
    }

    // Dove si può mandarne una adesso: [{id, dist, label}].
    // NON dice di chi è la provincia, ed è il punto: quello è esattamente ciò
    // che la spia deve andare a scoprire. Metterlo qui lo farebbe finire nel
    // pannello, e il giocatore leggerebbe gratis la cosa che sta comprando.
    // Vuoto finché i confini non sono pronti (app.js li costruisce all'avvio):
    // meglio nessun bersaglio che un raggio misurato su un grafo a metà.
    function spyTargets(player) {
        if (!SP() || !R().neighborsReady || !R().neighborsReady()) return [];
        const owned = E().ownedPaths(player.name).map(p => p.id);
        if (!owned.length) return [];
        const seen = R().seenBy(player.name);
        const visti = new Set([...seen.visible, ...seen.haze]);
        return SP().targets(owned, visti, id => E().landNeighbors(id))
            .map(t => {
                const path = E().path(t.id);
                return { id: t.id, dist: t.dist, label: path ? R().provinceLabel(path) : t.id };
            });
    }

    function sendSpy(player, provId) {
        const turnErr = requirePhase(player, 'costruisci'); if (turnErr) return turnErr;
        if (!SP()) return fail('Le spie non sono disponibili in questa partita.');

        const attive = spiesOf(player);
        if (attive.length >= SP().MAX) {
            return fail('Hai già ' + attive.length + ' spie in perlustrazione: ' +
                'aspetta che una rientri (il massimo è ' + SP().MAX + ').');
        }

        const path = E().path(provId);
        if (!path) return fail('Provincia sconosciuta.');

        // Il bersaglio si ricava dalla stessa funzione che accende la mappa: se
        // non è in quell'elenco, il perché è uno dei due, e si dice quale.
        const target = spyTargets(player).find(t => t.id === provId);
        if (!target) {
            if (!R().neighborsReady || !R().neighborsReady()) {
                return fail('La mappa non ha ancora finito di calcolare i confini: riprova fra un istante.');
            }
            const seen = R().seenBy(player.name);
            if (seen.visible.has(provId) || seen.haze.has(provId)) {
                return fail(R().provinceLabel(path) + ' la vedi già: una spia si manda dove non arrivano ' +
                    'né i tuoi confini né le tue navi.');
            }
            return fail(R().provinceLabel(path) + ' è troppo lontana: una spia percorre al più ' +
                SP().RAGGIO + ' confini dal tuo territorio.');
        }

        const cost = GR().COSTS.spia;
        const afford = GR().canAfford(player, cost, 0);
        if (!afford.ok) return fail('Non puoi permettertela: ' + GR().missingText(afford.missing) + '.');

        player.monete -= cost.monete;
        if (!Array.isArray(player.spie)) player.spie = [];
        player.spie.push({ prov: provId, turno: R().turn() });

        E().refresh();
        E().save();
        return done('Una spia parte per ' + target.label + ' (' + target.dist +
            (target.dist === 1 ? ' confine' : ' confini') + ' dal tuo territorio): per ' +
            SP().DURATA + ' turni vedrai di chi sono quella provincia e le sue limitrofe, ' +
            'non quante truppe ci stanno.', { prov: provId });
    }

    // ---------- TASSAZIONE (§7, §8) ----------
    // Il livello di tassazione è una LEVA DI GOVERNO, non una costruzione: non
    // costa niente e non consuma la fase, quindi si può cambiare in qualunque
    // momento del proprio turno. Quello che cambia è il prossimo inizio turno —
    // `beginTurn` legge `player.tassazione` sia per le monete (§7) sia per il
    // componente Tassa della Popolarità (§8): più tasse, più oro, meno popolo.
    // Passa da qui e non da un assegnamento nella UI perché questo resta l'unico
    // punto che muta lo stato: da qui arrivano gratis il salvataggio, il `prov`
    // per il registro che rispetta la nebbia, e il fatto che l'IA e il giocatore
    // usino la stessa strada.
    // ---------- DONI (regola dell'utente, Natale 2026) ----------
    // Un dono dell'admin a tutti i regni umani della partita ONLINE. Sta nel codice,
    // non nello stato: compare da sé in 📣 Aggiornamenti e chi lo riscatta lascia
    // l'id in `player.doni`, così vale una volta sola. Vale solo nel turno globale
    // `turno` (regola dell'utente, 2026-12-27): dal turno dopo sparisce.
    const DONI = [{
        id: 'natale-2026', reclute: 2, monete: 200, turno: 44,
        titolo: 'Buon Natale!',
        testo: 'Per una notte tacciono le armi e in tutte le corti si accendono i fuochi. ' +
            'Tanti auguri di buon Natale a te e al tuo regno!\n\nSotto l\'albero trovi 2 soldati e 200 monete.',
        scadenza: 'Vale solo per il turno 44: dopo, il dono svanisce.'
    }];
    function giftsFor(player) {
        const online = typeof MultiplayerSync !== 'undefined' && MultiplayerSync.isConfigured;
        if (!online || !player || player.bot || player.eliminato) return [];
        return DONI.filter(d => R().turn() === d.turno)
            .map(d => Object.assign({ riscosso: (player.doni || []).includes(d.id) }, d));
    }
    function claimGift(player, id) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const d = giftsFor(player).find(x => x.id === id);
        if (!d) return fail('Questo dono non è più disponibile.');
        if (d.riscosso) return fail('Hai già riscattato questo dono.');
        player.doni = (player.doni || []).concat(id);
        player.monete = (player.monete || 0) + d.monete;
        player.recluteDaSchierare = (player.recluteDaSchierare || 0) + d.reclute;
        E().refresh();
        E().save();
        return done('Dono riscattato: +' + d.reclute + ' soldati fra le reclute libere e +' + d.monete + ' monete.');
    }

    function setTax(player, livello) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const L = (typeof Popularity !== 'undefined') ? Popularity.TAX_LEVELS : null;
        if (L && !L[livello]) return fail('Livello di tassazione sconosciuto.');
        if (player.tassazione === livello) return fail('La tassazione è già ' + livello + '.');

        player.tassazione = livello;
        const cap = R().getCapitalPathFor(player);
        const rate = GR().TAX_INCOME[livello];
        E().refresh();
        E().save();
        return done('Tassazione ' + (L ? L[livello].label.toLowerCase() : livello) +
            ': ' + rate + ' monete per città a turno.',
            { prov: cap ? cap.id : null, tassazione: livello });
    }

    // ---------- CITTÀ (docs/regole/CITTA.md, js/cities.js) ----------
    // Popolarità per città, Fedeltà, rivolta, demolizione, specializzazione. Le
    // REGOLE stanno in cities.js (puro); qui si misura e si muta lo stato.
    // Il modello vale in ogni partita (online e single player) dal ciclo IV.
    // Stato per città, sul giocatore: player.citta[idProvincia] =
    //   { tassa, fondata, conquistata, donativi:[{dal,fino}], spec, basso }
    // La Capitale non ha voce: la sua tassa è player.tassazione, la Fedeltà è 5.
    function CT() { return (typeof Cities !== 'undefined') ? Cities : null; }
    // Attivo in OGNI partita (online e single player) dal ciclo IV (turno 31,
    // Cities.FROM_TURN). Prima di allora vale il conto unico sulla Capitale.
    function cityModelOn() {
        return !!(CT() && R().turn() >= CT().FROM_TURN);
    }

    function cityState(player, id) {
        if (!player.citta || typeof player.citta !== 'object') player.citta = {};
        if (!player.citta[id]) {
            // Una città che c'era già quando il modello parte (turno 31) eredita la
            // tassa che il regno pagava finora; le nuove fondazioni partono Normale.
            player.citta[id] = { tassa: player.tassazione || 'normale', fondata: null, conquistata: null, donativi: [], spec: null, basso: 0 };
        }
        return player.citta[id];
    }
    function freshCityState(player, id, extra) {
        if (!player.citta || typeof player.citta !== 'object') player.citta = {};
        player.citta[id] = Object.assign(
            { tassa: 'normale', fondata: null, conquistata: null, donativi: [], spec: null, basso: 0 }, extra || {});
        return player.citta[id];
    }

    // DISTANZA GEOGRAFICA dalla Capitale, in passi (stesso modello delle spie):
    // un confine di terra = 1 passo, anche su province altrui; un tratto di mare
    // (portata del Veliero) = 4 passi. Non dipende da strade, navi o proprietà:
    // misura quanto è lontana la città, non se è collegata. Oltre GEO_MAX passi la
    // base della Fedeltà è già al minimo, quindi non si va oltre. La geografia non
    // cambia: si memoizza per Capitale (solo a griglia del mare pronta).
    const GEO_MAX = 7, GEO_SEA = 4;
    const geoCache = {};
    function geoSteps(capitalId) {
        if (geoCache[capitalId]) return geoCache[capitalId];
        const dist = new Map([[capitalId, 0]]);
        const seaOk = !!(E().seaReady && E().seaReady());
        const radius = E().shipRange ? (E().shipRange('vascello') || 0) : 0;
        const open = [capitalId];
        while (open.length) {
            let bi = 0;
            for (let i = 1; i < open.length; i++) if (dist.get(open[i]) < dist.get(open[bi])) bi = i;
            const cur = open.splice(bi, 1)[0];
            const d = dist.get(cur);
            const relax = (id, w) => {
                const nd = d + w;
                if (nd > GEO_MAX) return;
                if (!dist.has(id) || nd < dist.get(id)) { dist.set(id, nd); if (open.indexOf(id) < 0) open.push(id); }
            };
            (E().landNeighbors(cur) || []).forEach(n => { if (n) relax(n, 1); });
            if (seaOk && radius > 0 && d + GEO_SEA <= GEO_MAX) {
                E().seaReach(cur, radius).forEach(id => relax(id, GEO_SEA));
            }
        }
        if (seaOk) geoCache[capitalId] = dist;
        return dist;
    }

    // IL BILANCIO DEL PROSSIMO TURNO (foglio ⚖ Mercato): gli stessi conti di
    // beginTurn, senza toccare lo stato. Per ogni voce dice da dove viene.
    //   risorse[k] = { province, citta, popolarita, politica, rotte, totale }
    //   monete     = { tasse, politica, rotte, totale }
    // `politica` è quel che spostano il grado della corona e i decreti attivi:
    // si legge per differenza, accendendo un pezzo alla volta.
    // Le rotte contano solo se la carovana arriva; la peste non si prevede.
    function productionForecast(player) {
        const paths = E().ownedPaths(player.name);
        const hubs = paths.filter(p => E().countPiece(p, 'capitale') > 0 || E().countPiece(p, 'citta') > 0).map(p => p.id);
        const capital = R().getCapitalPathFor(player);
        const collegate = connectedOf(player);
        const pop = capital ? R().computePopularity(player, capital, collegate).totale : null;
        const rep = cityReport(player);
        const pol = policyContext(player, R().turn() + 1);
        // Se il prossimo turno apre un ciclo, la corona torna di un passo all'Equilibrio.
        const P = POL(), poi = R().turn() + 1;
        if (pol && capital && P.cycleStart(poi) && player.politicaTimbro !== P.cycleOf(poi)) pol.grado = P.drift(pol.grado);
        const soloDecreti = pol && Object.assign({}, pol, { grado: 0 });
        const conto = (livello, politica) => GR().turnProduction(snapshotOf(player), collegate, unitsOf(paths), player.tassazione,
            livello, null, politica, dormantMap(player), rep ? cityTaxMap(rep) : null);
        const nuda = conto(null, null), decreti = conto(null, soloDecreti), equilibrio = conto(pop, soloDecreti), prod = conto(pop, pol);
        const rotte = KingdomStats.routeIncome(player, GR().ROUTE_BONUS || 0);
        const spec = {};
        (rep ? rep.list : []).forEach(c => { if (c.resa) spec[c.resa.risorsa] = (spec[c.resa.risorsa] || 0) + c.resa.qty; });
        const risorse = {};
        GR().RES.forEach(k => {
            const v = { province: nuda.risorse[k], popolarita: equilibrio.risorse[k] - decreti.risorse[k],
                politica: decreti.risorse[k] - nuda.risorse[k] + prod.risorse[k] - equilibrio.risorse[k], citta: spec[k] || 0, rotte: rotte.risorse[k] || 0 };
            v.totale = v.province + v.popolarita + v.politica + v.citta + v.rotte;
            risorse[k] = v;
        });
        return {
            risorse, collegate, citta: rep, livelloPop: pop,
            monete: { tasse: nuda.monete, politica: prod.monete - nuda.monete, rotte: rotte.monete, totale: prod.monete + rotte.monete },
            mare: seaLinksOf(paths, hubs)
        };
    }

    // LA SCORTA AL PROSSIMO RACCOLTO (tessere del Mercato e riquadro Magazzino).
    // In ordine, come farà il motore: a fine turno si vende l'eccedenza oltre il
    // tetto, poi arriva il raccolto (e le carovane), poi si paga il mantenimento
    // che scade in quel turno. È una stima: non conta quel che si spende prima.
    function stockForecast(player, prev) {
        const f = prev || productionForecast(player);
        const T = R().turn(), turno = player.beginStamp === T ? T + 1 : T;
        const cap = warehouseCapOf(player), paga = GR().emptyScorte(), risorse = {};
        upkeepForecast(player).conti.filter(c => c.turno === turno).forEach(c =>
            GR().RES.forEach(k => { paga[k] += c.risorse[k] || 0; }));
        GR().RES.forEach(k => {
            const ho = (player.scorte && player.scorte[k]) || 0, arriva = f.risorse[k].totale;
            const eccesso = Math.max(0, ho - cap);
            risorse[k] = { ho, eccesso, arriva, paga: paga[k], stima: Math.max(0, ho - eccesso + arriva - paga[k]) };
        });
        return { turno, cap, risorse };
    }

    // Fotografia delle città del regno: popolarità, passi dalla Capitale, Fedeltà,
    // scelte di specializzazione e resa del turno. null senza Capitale o senza modello.
    function cityReport(player) {
        if (!cityModelOn()) return null;
        const capital = R().getCapitalPathFor(player);
        if (!capital) return null;
        const paths = E().ownedPaths(player.name);
        const owned = paths.map(p => p.id);
        const hubs = paths.filter(p => E().countPiece(p, 'capitale') > 0 || E().countPiece(p, 'citta') > 0).map(p => p.id);
        const roads = E().roads();
        const links = seaLinksAll(paths, hubs);
        const capDist = CT().distances(owned, roads, links, capital.id);
        const geo = geoSteps(capital.id);
        const resourceOf = {};
        paths.forEach(p => { const k = R().resourceKeyOf(p); if (k) resourceOf[p.id] = k; });
        const turn = R().turn();
        const pops = R().computeCityPopularities(player, capital, connectedOf(player));
        const byId = {};
        paths.forEach(p => { byId[p.id] = p; });
        const list = pops.map(c => {
            const path = byId[c.id];
            const st = c.capitale ? null : cityState(player, c.id);
            // Fedeltà e costo dei donativi seguono la DISTANZA geografica; il
            // collegamento (rete di strade e navi) serve a specializzazione e Concessione.
            const steps = geo.has(c.id) ? geo.get(c.id) : Infinity;
            const loy = CT().loyalty({
                capitale: c.capitale, steps, popolarita: c.totale,
                generale: E().countPiece(path, 'generale') > 0,
                governo: false,              // la miglioria di governo non esiste ancora
                donativi: st ? st.donativi : [], turn,
                sanita: healthOn() ? GR().healthTier(healthOf(path)).fedelta : 0,
                politica: player.politica || 0,
                conquistataTurno: st ? st.conquistata : null
            });
            let opzioni = [];
            if (!c.capitale) {
                // Risorse che la città collega: le sue strade, le navi che già arrivano
                // e quelle che ARRIVEREBBERO (province proprie in portata di una Nave
                // dalla città: un arco di mare, 2 passi).
                const own = new Set(owned);
                const pot = [];
                if (E().seaReady && E().seaReady() && E().shipRange) {
                    const rn = E().shipRange('barca') || 0;
                    if (rn > 0) E().seaReach(c.id, rn).forEach(id => { if (own.has(id) && id !== c.id) pot.push({ a: c.id, b: id, w: 2 }); });
                }
                opzioni = CT().specializationOptions({
                    cityId: c.id, cityDist: CT().distances(owned, roads, links.concat(pot), c.id),
                    capitalDist: capDist, resourceOf
                });
            }
            return {
                id: c.id, capitale: c.capitale, popolarita: c.totale, steps,
                nome: R().provinceLabel(path),
                // i tre componenti della Popolarità della città (§8) e la grazia
                sic: c.sicurezza, ben: c.benessere, tassaPunti: c.tassa, grazia: c.grazia,
                // Il contatore si azzera solo a inizio turno: se la Fedeltà è già risalita
                // sopra la soglia, la città non è più "in rivolta" (bug: Fedeltà 3 + avviso).
                basso: (st && loy.totale <= CT().REVOLT_MAX_LOYALTY && !loy.assestamento) ? st.basso : 0,
                donativi: st ? st.donativi.filter(d => d && d.fino >= turn) : [],
                fedelta: loy, opzioni,
                tassa: c.capitale ? (player.tassazione || 'normale') : st.tassa,
                spec: st ? st.spec : null,
                resa: st ? CT().specializationYield(st.spec, loy.totale, opzioni) : null,
                collegata: capDist.has(c.id)
            };
        });
        return { list, popolarita: CT().kingdomPopularity(list.map(c => ({ capitale: c.capitale, totale: c.popolarita }))) };
    }

    // La rivolta: la città passa a terra di nessuno CON gli uomini dentro e le
    // migliorie intatte (diverso dal feudo, che distrugge). I mercenari diventano
    // fanti, le navi non restano a nessuno; strade e rotte che la toccano si potano.
    function revoltToNeutral(player, path) {
        E().setOwner(path, null);
        E().setMerc(path, 0);
        if (E().ships(path).length) E().setShips(path, []);
        if (Array.isArray(player.dormienti)) {
            player.dormienti = player.dormienti.filter(d => !d || d.prov !== path.id);
        }
        if (player.generaliMossi) delete player.generaliMossi[path.id];
        E().setArmyColor(path, null);
        E().setReligionLock(path, false);
        if (player.temporanei) delete player.temporanei[path.id];
        delete placedPool(player)[path.id];
        delete boundPool(player)[path.id];
        if (player.citta) delete player.citta[path.id];
        pruneRoadsTouching(path.id);
        pruneDeadRoutes();
        E().redrawProvince(path);
    }

    // Inizio turno del modello città: Fedeltà → contatore della rivolta → rivolte.
    // Chiamata da beginTurn PRIMA della produzione, così il raccolto e la
    // Popolarità del turno vedono già il regno senza le città ribelli.
    function cityTurnStart(player) {
        if (!cityModelOn()) return null;
        let rep = cityReport(player);
        if (!rep) return null;
        // Voci di città che non ci sono più (demolite, conquistate) se ne vanno.
        const ids = new Set(rep.list.map(c => c.id));
        Object.keys(player.citta || {}).forEach(id => { if (!ids.has(id)) delete player.citta[id]; });
        const ribelli = [];
        rep.list.forEach(c => {
            if (c.capitale) return;
            const st = cityState(player, c.id);
            const r = CT().revoltStep({ basso: st.basso }, c.fedelta);
            st.basso = r.basso;
            if (r.rivolta) ribelli.push(c.id);
        });
        if (ribelli.length) {
            const byId = {};
            E().ownedPaths(player.name).forEach(p => { byId[p.id] = p; });
            if (!Array.isArray(player.cittaRibelli)) player.cittaRibelli = [];
            ribelli.forEach(id => {
                const path = byId[id];
                if (!path) return;
                player.cittaRibelli.push({ turno: R().turn(), prov: id, nome: R().provinceLabel(path) });
                revoltToNeutral(player, path);
            });
            while (player.cittaRibelli.length > 20) player.cittaRibelli.shift();
            rep = cityReport(player) || rep;
        }
        return { report: rep, ribelli };
    }

    // BENESSERE LOCALE (docs/regole/CITTA.md): per ogni polo (Capitale e Città) la
    // sua ZONA — le province entro SPEC_RADIUS passi, per strada o per mare — dove
    // si contano varietà e cibo; più le CONCESSIONI ancora attive: 2 unità di una risorsa
    // donate alla città valgono come una provincia di QUELLA risorsa (porta il tipo
    // nella varietà e, se è grano o bestiame, anche +1 cibo). null a modello spento.
    // { id: { zone: Set<id>, cibo: n, tipi: Set<risorsa> } }
    function cityZones(player) {
        if (!cityModelOn()) return null;
        const paths = E().ownedPaths(player.name);
        const owned = paths.map(p => p.id);
        const hubs = paths.filter(p => E().countPiece(p, 'capitale') > 0 || E().countPiece(p, 'citta') > 0);
        const roads = E().roads();
        const links = seaLinksAll(paths, hubs.map(p => p.id));
        const turn = R().turn();
        const out = {};
        hubs.forEach(h => {
            const d = CT().distances(owned, roads, links, h.id);
            const zone = new Set();
            d.forEach((steps, id) => { if (steps <= CT().SPEC_RADIUS) zone.add(id); });
            zone.add(h.id);
            const cs = (player.citta && player.citta[h.id]) || null;
            const conc = cs ? (cs.donativi || []).filter(x => x && x.risorsa && x.fino >= turn) : [];
            out[h.id] = { zone, cibo: conc.filter(x => x.risorsa === 'grano' || x.risorsa === 'bestiame').length,
                tipi: new Set(conc.map(x => x.risorsa)) };
        });
        return out;
    }

    // Tassa per città per turnProduction: { id: { tassa, factor } } (solo non Capitale).
    function cityTaxMap(rep) {
        const out = {};
        rep.list.forEach(c => {
            if (c.capitale) return;
            out[c.id] = { tassa: c.tassa, factor: CT().taxFactor(c.fedelta.totale) };
        });
        return out;
    }
    // +1 risorsa per ogni città specializzata; ritorna { risorsa: quantità }.
    function applySpecializations(player, rep) {
        const tot = {};
        rep.list.forEach(c => {
            if (!c.resa) return;
            player.scorte[c.resa.risorsa] = (player.scorte[c.resa.risorsa] || 0) + c.resa.qty;
            tot[c.resa.risorsa] = (tot[c.resa.risorsa] || 0) + c.resa.qty;
        });
        return tot;
    }

    // --- mutatori (tutti nel proprio turno; in GA_MUTATORS della plancia) ---
    function cityOf(player, provId) {
        const path = E().ownedPaths(player.name).find(p => p.id === provId);
        if (!path) return { err: fail('Non è una tua provincia.') };
        if (E().countPiece(path, 'citta') === 0) return { err: fail('Qui non c\'è una Città.') };
        return { path };
    }

    function setCityTax(player, provId, livello) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        if (!cityModelOn()) return fail('La tassa per città non è attiva in questa partita.');
        const { path, err } = cityOf(player, provId); if (err) return err;
        const L = (typeof Popularity !== 'undefined') ? Popularity.TAX_LEVELS : null;
        if (L && !L[livello]) return fail('Livello di tassazione sconosciuto.');
        const st = cityState(player, provId);
        if (st.tassa === livello) return fail('La tassazione è già ' + livello + '.');
        st.tassa = livello;
        E().refresh();
        E().save();
        return done('Tassazione ' + (L ? L[livello].label.toLowerCase() : livello) + ' a ' +
            R().provinceLabel(path) + '.', { prov: provId, tassazione: livello });
    }

    // Quel che la Città si porta dietro quando viene giù: le migliorie civiche
    // costruite su di lei, la sua voce di struttura dormiente e la sua scheda
    // (tassa, donativi, specializzazione). Le dormienti di ALTRO tipo nella stessa
    // provincia restano: un Mercato che non ha pagato non si sveglia da sé.
    function clearCityTraces(player, path, provId) {
        if (E().welfare(path).length) E().setWelfare(path, []);
        if (Array.isArray(player.dormienti)) {
            player.dormienti = player.dormienti.filter(d => !d || d.prov !== provId || d.tipo !== 'citta');
        }
        if (player.citta) delete player.citta[provId];
    }

    // La Città è un edificio come gli altri: la demolizione passa da demolish(),
    // che la fa SOLO in fase Costruzioni (regola dell'utente 2027-01-02) e la
    // paga dalla tabella unica (GameRules.DEMOLISH.citta). Non dipende più dal
    // modello città: anche prima del turno di partenza una Città si può disfare.
    function demolishCity(player, provId) {
        return demolish(player, provId, 'citta');
    }

    function specializeCity(player, provId, risorsa) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        if (!cityModelOn()) return fail('La specializzazione non è attiva in questa partita.');
        const { path, err } = cityOf(player, provId); if (err) return err;
        if (E().countPiece(path, 'capitale') > 0) return fail('La Capitale non si specializza.');
        const rep = cityReport(player);
        const c = rep && rep.list.find(x => x.id === provId);
        if (!c) return fail('Città non trovata.');
        const st = cityState(player, provId);
        const r = CT().specializationChange(st.spec, R().turn(), risorsa, c.opzioni);
        if (!r.ok) return fail(r.motivo);
        st.spec = r.spec;
        E().refresh();
        E().save();
        return done(R().provinceLabel(path) + ' si specializza in ' + risorsa + '.', { prov: provId, risorsa });
    }

    // Donativo: Sussidio (monete) o Concessione (unità di UNA risorsa, serve il
    // collegamento: la nave o la strada le porta). +1 Fedeltà per 5 turni, tetto +2.
    function donateCity(player, provId, kind, risorsa) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        if (!cityModelOn()) return fail('I donativi non sono attivi in questa partita.');
        const { path, err } = cityOf(player, provId); if (err) return err;
        if (E().countPiece(path, 'capitale') > 0) return fail('La Capitale non ne ha bisogno.');
        const rep = cityReport(player);
        const c = rep && rep.list.find(x => x.id === provId);
        if (!c) return fail('Città non trovata.');
        const st = cityState(player, provId);
        const turno = R().turn();
        const costo = CT().donativoCost(kind, c.steps);
        const dono = CT().giveDonativo(st.donativi, turno);
        if (!dono.ok) return fail(dono.motivo);
        if (kind === 'concessione') {
            if (GR().RES.indexOf(risorsa) < 0) return fail('Scegli la risorsa da concedere.');
            if ((player.scorte[risorsa] || 0) < costo.unita) return fail('Ti servono ' + costo.unita + ' ' + risorsa + '.');
            player.scorte[risorsa] -= costo.unita;
        } else {
            if (player.monete < costo.monete) return fail('Ti servono ' + costo.monete + ' monete.');
            player.monete -= costo.monete;
        }
        st.donativi = dono.donativi;
        // La risorsa concessa conta nel Benessere della città per tutta la durata del
        // donativo (cityZones): porta il suo tipo e, se è cibo, anche il cibo.
        if (kind === 'concessione') st.donativi[st.donativi.length - 1].risorsa = risorsa;
        E().refresh();
        E().save();
        return done('Donativo a ' + R().provinceLabel(path) + ': +1 Fedeltà per ' + CT().DONATIVO_TURNS + ' turni.',
            { prov: provId, costo });
    }

    // ---------- POLITICA DEL REGNO (§8-bis, js/politics.js) ----------
    // La Popolarità decide QUANTO il regno riceve, la politica COME si divide
    // fra reclute e raccolto. Il grado non si sceglie da un cursore: si sposta
    // con i DECRETI del Consiglio della Corona, che siede due volte per ciclo e
    // vale un decreto per seduta. Tutto quel che MUTA sta qui, come per la
    // tassazione; le regole pure stanno in politics.js.
    function POL() { return (typeof Politics !== 'undefined') ? Politics : null; }

    // Quel che la produzione deve sapere, in un oggetto solo.
    function policyContext(player, turno) {
        const P = POL();
        if (!P) return null;
        return {
            grado: player.politica || 0,
            turno: turno,
            effetti: P.activeEffects(player.decretiAttivi, turno)
        };
    }

    // IL RITORNO ALL'EQUILIBRIO, un passo per ciclo. Il timbro (`politicaTimbro`)
    // lo rende idempotente come `beginStamp` fa con la produzione: beginTurn può
    // rimbalzare, e un ritorno contato due volte azzererebbe in un colpo la
    // politica di un regno.
    function politicsDrift(player, turno) {
        const P = POL();
        if (!P || !P.cycleStart(turno) || turno <= 1) return;
        // Senza Capitale il Consiglio non siede, quindi il grado si CONGELA
        // dov'era (regola dell'utente: "le scelte politiche non avvengono").
        // Farlo scivolare verso l'Equilibrio mentre il regno è decapitato
        // sarebbe una decisione presa da nessuno, e il giocatore non avrebbe
        // modo di rimediare finché non ricostruisce il seggio.
        if (!R().getCapitalPathFor(player)) return;
        const ciclo = P.cycleOf(turno);
        if (player.politicaTimbro === ciclo) return;
        player.politicaTimbro = ciclo;

        // La seduta del ciclo nuovo riparte da zero decreti.
        player.decretiCiclo = { ciclo: ciclo, sedute: {} };

        const prima = player.politica || 0;
        player.politica = P.drift(prima);

        // Il ritorno NON fa una pergamena a sé: lo ricorda soltanto, e lo dice
        // l'avviso «Il Consiglio si riunisce» (councilNotice in
        // player-board.js) insieme alla convocazione. Due finestre per la stessa
        // riunione sarebbero una di troppo.
        player.politicaRitorno = (prima === player.politica) ? null
            : { ciclo: ciclo, da: prima, a: player.politica };
    }

    // I decreti di durata che sono scaduti si spengono da sé, e così quelli su
    // una provincia che non è più nostra: un feudo concesso a un barone di una
    // terra perduta non vincola più niente.
    function prunePolicyDecrees(player, turno) {
        if (!Array.isArray(player.decretiAttivi) || !player.decretiAttivi.length) return;
        player.decretiAttivi = player.decretiAttivi.filter(a => {
            if (!a || (a.fino != null && turno > a.fino)) return false;
            const path = E().path(a.prov);
            return !!path && E().owner(path) === player.name;
        });
    }

    // Quel che la seduta IN CORSO ha già emanato. Le due sedute del ciclo
    // tengono liste separate, così non si rubano il decreto a vicenda.
    function councilIssued(player, turno) {
        const P = POL();
        const slot = P && P.councilSlot(turno, player.nato || 1);
        if (!slot) return [];
        const rec = player.decretiCiclo || {};
        const ciclo = P.cycleOf(turno);
        if (rec.ciclo !== ciclo) return [];
        return (rec.sedute && rec.sedute[slot]) || [];
    }

    // EMANA UN DECRETO. Il grado si sposta di un passo nel verso del decreto, e
    // il decreto si paga: in monete, in risorse, o in un prezzo scritto sulla
    // mappa (una provincia che non raccoglie, una Città che non versa, due
    // uomini che tornano ai campi).
    //
    // Non consuma la fase, come `setTax`: un decreto si emana in qualunque
    // momento del proprio turno, purché il Consiglio sieda.
    function issueDecree(player, id, provId) {
        const P = POL();
        if (!P) return fail('La politica del regno non è disponibile.');
        const turnErr = requireTurn(player); if (turnErr) return turnErr;

        const d = P.decree(id);
        if (!d) return fail('Decreto sconosciuto.');
        const cap = R().getCapitalPathFor(player);
        const turno = R().turn();

        // Prima i controlli PURI (finestra, seduta già spesa, limite della
        // scala), poi quelli che hanno bisogno della mappa.
        const v = P.canIssue(id, {
            turno: turno, nato: player.nato || 1, grado: player.politica || 0,
            emanati: councilIssued(player, turno), haCapitale: !!cap
        });
        if (!v.ok) return fail(v.motivo);

        // La provincia, quando il decreto ne chiede una.
        let path = null;
        if (d.prov) {
            path = E().path(provId);
            if (!path) return fail('Scegli una provincia.');
            if (E().owner(path) !== player.name) return fail('Puoi emanarlo solo su una tua provincia.');
            const u = unitsOf([path]);
            const nome = R().provinceLabel(path);
            if (d.prov.noCapitale && u.capitale) return fail('Non sulla Capitale.');
            if (d.prov.noCitta && u.citta) return fail('Non dove sorge una Città.');
            if (d.prov.tipo === 'risorsa' && !R().resourceKeyOf(path)) {
                return fail(nome + ' non ha una risorsa da concedere.');
            }
            if (d.prov.tipo === 'citta' && !u.citta) return fail('Serve una tua Città.');
            if (d.prov.soldati && spare(path) < d.prov.soldati) {
                return fail('Servono ' + d.prov.soldati + ' uomini oltre al presidio (§5) in ' + nome + '.');
            }
            // Il feudo chiede una provincia TENUTA: almeno N uomini schierati,
            // cavalieri compresi (sono già dentro il conto dei soldati).
            if (d.prov.minUomini && E().countPiece(path, 'soldato') < d.prov.minUomini) {
                return fail('Servono almeno ' + d.prov.minUomini + ' uomini schierati in ' + nome +
                    ' (cavalieri compresi).');
            }
            // I decreti che toccano il raccolto (corvée, affranca) valgono
            // solo su una provincia COLLEGATA alla rete (§4): su una scollegata non
            // si raccoglie comunque, quindi fermarla o potenziarla non farebbe nulla.
            if (d.prov.collegata && !connectedOf(player).has(provId)) {
                return fail(nome + ' non è collegata alla rete (§4): il decreto non avrebbe effetto.');
            }
            if ((player.decretiAttivi || []).some(a => a.prov === provId)) {
                return fail('In ' + nome + ' c\'è già un decreto in corso.');
            }
        }

        // Il prezzo in magazzino. `pay` dice da sé cosa manca.
        const costo = Object.assign({}, d.costo.scorte || {});
        if (d.costo.monete) costo.monete = d.costo.monete;
        const payErr = pay(player, costo, 'Per ' + d.nome.toLowerCase()); if (payErr) return payErr;

        // Da qui in poi si muta. Il dono in scorte è immediato.
        const dettagli = [];
        const dono = d.dono || {};
        Object.keys(dono.scorte || {}).forEach(k => {
            player.scorte[k] = (player.scorte[k] || 0) + dono.scorte[k];
            dettagli.push('+' + dono.scorte[k] + ' ' + (GR().RES_LABEL[k] || k));
        });
        // Il dono in CAVALIERI arriva il TURNO DOPO (regola dell'utente): resta
        // in attesa in `decretiPendenti` e beginTurn lo versa nel serbatoio dei
        // cavalieri alla prossima apertura di turno (solo dal ciclo II, quando i
        // cavalieri esistono — se no beginTurn lo tiene in attesa).
        if (dono.cavaliere) {
            player.decretiPendenti = player.decretiPendenti || [];
            player.decretiPendenti.push({ cavaliere: dono.cavaliere, dal: turno + 1 });
            dettagli.push('+' + dono.cavaliere + (dono.cavaliere === 1 ? ' cavaliere' : ' cavalieri') +
                ' dal turno prossimo');
        }

        // Il prezzo sulla mappa, e la voce di durata. `dal` è il turno in cui
        // l'effetto entra in vigore: per i decreti a durata fissa (franchigia) è
        // il turno DOPO l'emanazione, così i suoi 3 turni sono 3 raccolte piene.
        if (path) {
            if (d.prov.soldati) {
                loseFromPath(path, d.prov.soldati);
                dettagli.push('−' + d.prov.soldati + ' uomini da ' + R().provinceLabel(path));
            }
            if (d.durata) {
                const dal = (typeof d.durata === 'number') ? turno + 1 : turno;
                player.decretiAttivi.push({
                    id: d.id, prov: provId, dal: dal, fino: P.expiryOf(d, turno, dal)
                });
            }
            if (d.cede) {
                const uomini = cedeToNoOne(player, path);
                dettagli.push(R().provinceLabel(path) + ' torna terra di nessuno per sempre, con ' +
                    uomini + (uomini === 1 ? ' uomo' : ' uomini'));
            }
            E().redrawProvince(path);
        }

        // Il passo politico, e la seduta che si segna spesa.
        const prima = player.politica || 0;
        player.politica = P.clamp(prima + d.verso);
        const ciclo = P.cycleOf(turno);
        const slot = v.slot;
        if (!player.decretiCiclo || player.decretiCiclo.ciclo !== ciclo) {
            player.decretiCiclo = { ciclo: ciclo, sedute: {} };
        }
        const sed = player.decretiCiclo.sedute;
        (sed[slot] = sed[slot] || []).push(d.id);

        E().refresh();
        E().save();
        return done('📜 ' + d.nome + ': la corona passa a ' + P.grade(player.politica).label + '.' +
            (dettagli.length ? ' ' + dettagli.join(', ') + '.' : ''),
            { prov: provId || (cap ? cap.id : null), politica: player.politica, decreto: d.id });
    }

    // IL FEUDO CONCESSO: la provincia torna terra di nessuno, per sempre
    // (regola dell'utente, 2026-11-27). Gli UOMINI restano: sono del barone, e
    // ne diventano il presidio — i mercenari passano a fanti normali (nessuno
    // paga più il contratto, restano a servire), i CAVALIERI restano cavalieri.
    // Tutto il resto si DISTRUGGE: Città, Fortezza, Mercato, Strada, Generale,
    // navi, migliorie civiche — il barone non eredita l'opera della corona.
    // Il vincolo di fede si scioglie, strade e rotte che la toccano si potano.
    // Niente vendetta né rancore: nessuno l'ha strappata.
    // La Capitale non arriva mai qui (noCapitale). Ritorna gli uomini rimasti.
    function cedeToNoOne(player, path) {
        E().setOwner(path, null);
        E().setMerc(path, 0);
        E().pieces(path).forEach(pc => {
            if (pc.type !== 'soldato' && pc.count > 0) E().addPiece(path, pc.type, -pc.count);
        });
        if (E().ships(path).length) E().setShips(path, []);
        if (E().welfare(path).length) E().setWelfare(path, []);
        if (Array.isArray(player.dormienti)) {
            player.dormienti = player.dormienti.filter(d => !d || d.prov !== path.id);
        }
        if (player.generaliMossi) delete player.generaliMossi[path.id];
        E().setArmyColor(path, null);
        E().setReligionLock(path, false);
        if (player.temporanei) delete player.temporanei[path.id];
        // Le reclute posate qui in questo turno restano col barone: non si
        // ritirano più, e i rinforzi obbligatori ancora in coda si perdono.
        delete placedPool(player)[path.id];
        delete boundPool(player)[path.id];
        pruneRoadsTouching(path.id);
        pruneDeadRoutes();   // un Mercato di capolinea ceduto scioglie la sua rotta
        return E().countPiece(path, 'soldato');
    }

    // Schiera N cavalieri del serbatoio della nobiltà (il privilegio del grado
    // estremo). Gemello di `deploy`: stessa fase, stesso tetto d'impilamento,
    // stesso ripensamento finché il turno è aperto — solo che questi vanno
    // posati come CAVALIERI (§Cavalieri), non come fanti.
    function deployKnight(player, provId, n) {
        const { path, err } = deployablePath(player, provId); if (err) return err;

        n = (n === undefined || n === null) ? (player.cavalieriDaSchierare || 0) : Math.floor(n);
        if (!(n > 0)) return fail('Indica quanti cavalieri schierare.');
        const pool = player.cavalieriDaSchierare || 0;
        if (!pool) return fail('Non hai cavalieri della nobiltà da schierare.');
        if (n > pool) return fail('Hai solo ' + pool + ' cavalieri da schierare.');
        const room = roomFor(path);
        if (n > room) {
            return fail(R().provinceLabel(path) + ' non regge altri ' + n + ' soldati: c\'è posto per ' + room + '.');
        }

        putSoldiers(player, path, n);
        E().addCav(path, n);
        E().redrawProvince(path); // data-cav ora aggiornato: ridisegna i cavalieri
        player.cavalieriDaSchierare = pool - n;
        placedAt(player, provId).cavalieri = (placedAt(player, provId).cavalieri || 0) + n;

        E().refresh();
        E().save();
        return done(n + (n === 1 ? ' cavaliere schierato' : ' cavalieri schierati') + ' in ' +
            R().provinceLabel(path) + '.', { prov: provId });
    }

    // ---------- COMMERCI (§7) ----------
    // Il Mercato è l'infrastruttura del commercio: senza, un regno non tratta con
    // nessuno. Da lì partono due canali diversi, tutti e due usabili in TUTTO il
    // proprio turno, in qualunque fase, come la diplomazia (regola dell'utente,
    // 2026-11-26):
    //   - L'ESTERO (la banca): 2 unità di una risorsa tua → 1 di un altro tipo,
    //     subito. Non c'è nessuno dall'altra parte, quindi non c'è niente da
    //     aspettare.
    //   - LE PROPOSTE agli altri regni: si mandano nel proprio turno, ma si
    //     RISPONDE quando arrivano — accettare o rifiutare non chiede né turno né
    //     fase (una carovana che bussa alla porta si accoglie quando bussa).
    // La merce offerta lascia SUBITO la scorta di chi propone (è un pegno): senza
    // questo la stessa pietra si potrebbe promettere a tre regni diversi.
    // Una proposta vive in un posto solo: la lista `offerte` di CHI LA RICEVE.

    // Il primo Mercato ATTIVO: uno dormiente (§Manutenzione) non commercia.
    function marketPath(player) {
        return E().ownedPaths(player.name).find(p => E().countPiece(p, 'mercato') > 0 &&
            !isDormant(player, p.id, 'mercato')) || null;
    }

    // Il regno ha COSTRUITO un Mercato (anche dormiente): serve ai bot per non
    // costruirne un secondo e alla plancia per mostrare la sezione Mercato.
    function hasMarket(player) {
        return E().ownedPaths(player.name).some(p => E().countPiece(p, 'mercato') > 0);
    }

    function noMarketMsg(player, base) {
        return hasMarket(player)
            ? 'Il tuo Mercato è dormiente 💤 (manutenzione non pagata): riattivalo con «Salda la manutenzione».'
            : base;
    }

    // Dove "succede" un'azione che non ha una provincia sua (accettare, rifiutare,
    // ritirare): la Capitale, o la prima provincia del regno. Serve alla nebbia —
    // ogni azione deve dire dove è avvenuta, o il registro non sa se raccontarla.
    function homeId(player) {
        const cap = R().getCapitalPathFor(player);
        if (cap) return cap.id;
        const first = E().ownedPaths(player.name)[0];
        return first ? first.id : null;
    }

    function offersOf(player) {
        if (!Array.isArray(player.offerte)) player.offerte = [];
        return player.offerte;
    }

    // Le proposte ARRIVATE a questo regno.
    function tradeInbox(player) { return offersOf(player).slice(); }

    // Le proposte PARTITE da questo regno: stanno sul record di chi le ha ricevute.
    function tradeOutbox(player) {
        const out = [];
        R().players().forEach(p => offersOf(p).forEach(o => {
            if (o.da === player.id) out.push(o);
        }));
        return out;
    }

    function newTradeId() {
        return 't' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
    }

    function goods(x) {
        return { tipo: x && x.tipo, n: Math.floor((x && x.n) || 0) };
    }

    // Quanta di una merce ha un regno, e come gliela si aggiunge/toglie. L'oro
    // vive sul tesoro (player.monete), le risorse nelle scorte: qui il resto del
    // commercio non deve sapere quale sia quale.
    function haveGood(player, g) {
        return g.tipo === 'monete' ? (player.monete || 0) : ((player.scorte && player.scorte[g.tipo]) || 0);
    }

    function giveGood(player, g, sign) {
        if (g.tipo === 'monete') player.monete = (player.monete || 0) + sign * g.n;
        else player.scorte[g.tipo] = ((player.scorte && player.scorte[g.tipo]) || 0) + sign * g.n;
    }

    function nameOf(id) {
        const p = R().players().find(x => x.id === id);
        return p ? p.name : 'un regno scomparso';
    }

    // Scambio con la banca: 2:1, immediato (GameRules.canBankTrade fa le regole).
    function tradeWithBank(player, dai, prendi, n) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const mercato = marketPath(player);
        if (!mercato) return fail(noMarketMsg(player, 'Senza un Mercato non si commercia con l\'estero: costruiscine uno.'));

        const check = GR().canBankTrade(player, dai, prendi, n);
        if (!check.ok) return fail(check.msg);

        n = Math.floor(n);
        player.scorte[dai] -= check.costo;
        player.scorte[prendi] += n;

        E().refresh();
        E().save();
        return done('Mercato di ' + R().provinceLabel(mercato) + ': ' + check.costo + ' ' +
            GR().RES_LABEL[dai] + ' → ' + n + ' ' + GR().RES_LABEL[prendi] + '.',
            { prov: mercato.id });
    }

    // L'ISOLA E IL MARE (regola dell'utente): un regno separato dal mare dal suo
    // partner — nessun confine di TERRA fra i due — può spedirgli una RISORSA solo
    // se una sua nave, entro la portata (§9.2), raggiunge una provincia con CITTÀ o
    // CAPITALE del destinatario: è il porto-mercato dove far sbarcare la merce.
    function landAdjacentKingdoms(aName, bName) {
        const bIds = E().ownedPaths(bName).map(p => p.id);
        return E().ownedPaths(aName).some(pa => bIds.some(id => E().areLandAdjacent(pa.id, id)));
    }

    // Con chi si può commerciare (regola dell'utente, §3 ciclo 3 — stessa soglia
    // della plancia, qui per valerle anche ai bot): si confina via terra ADESSO,
    // si è confinato negli ultimi TRADE_CONFINE_TTL turni, o c'è un patto attivo.
    // Senza questo in game-actions.js, solo l'umano la rispettava — bot.js
    // chiamava proposeTrade senza passare dalla plancia e la saltava.
    const TRADE_CONFINE_TTL = 5;
    function canTradeWith(player, altro) {
        if (!player || !altro || player.id === altro.id) return false;
        if (landAdjacentKingdoms(player.name, altro.name)) return true;
        const ultimoT = player.ultimoConfine && player.ultimoConfine[altro.id];
        if (ultimoT && (R().turn() - ultimoT) <= TRADE_CONFINE_TTL) return true;
        return !!(D() && D().pactsWith(player, altro.id).length);
    }
    function shipReachesMarketOf(player, altro) {
        const markets = E().ownedPaths(altro.name)
            .filter(p => E().countPiece(p, 'citta') > 0 || E().countPiece(p, 'capitale') > 0)
            .map(p => p.id);
        if (!markets.length) return false;
        return E().ownedPaths(player.name).some(from => {
            const hulls = hullsOf(from);
            if (!hulls.length) return false;
            return hulls.some(h => {
                const r = E().shipRange(h.tipo);
                if (!(r > 0)) return false;
                const reach = E().seaReach(from.id, r);
                return markets.some(id => reach.has(id));
            });
        });
    }

    // Manda una proposta a un altro regno. La merce offerta esce subito (pegno).
    function proposeTrade(player, toId, offro, chiedo) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const mercato = marketPath(player);
        if (!mercato) return fail(noMarketMsg(player, 'Serve un Mercato per far partire una carovana: costruiscine uno.'));

        const altro = R().players().find(p => String(p.id) === String(toId));
        if (!altro) return fail('Regno sconosciuto.');
        if (altro.id === player.id) return fail('Non si commercia con se stessi.');
        if (!E().ownedPaths(altro.name).length) {
            return fail(altro.name + ' non ha più province: non c\'è nessuno con cui trattare.');
        }
        if (!canTradeWith(player, altro)) {
            return fail('Non hai modo di trattare con ' + altro.name + ': devi confinare di terra (anche di recente) oppure avere un patto diplomatico.');
        }

        const off = goods(offro), chi = goods(chiedo);
        // Ogni lato può essere una risorsa o oro (multipli di 100): risorse↔risorse,
        // oro→risorse, risorse→oro. Non oro↔oro — sarebbe spostare monete e basta.
        const offChk = GR().checkGoods(off); if (!offChk.ok) return fail(offChk.msg);
        const chiChk = GR().checkGoods(chi); if (!chiChk.ok) return fail(chiChk.msg);
        if (off.tipo === chi.tipo) {
            return fail(off.tipo === 'monete'
                ? 'Oro per oro non è un commercio: chiedi o offri una risorsa.'
                : 'Offri e chiedi la stessa risorsa: non è uno scambio.');
        }
        if (haveGood(player, off) < off.n) {
            return fail('Non hai ' + GR().goodsText(off) + ' da offrire.');
        }
        // Isola: per spedire una RISORSA a un partner d'oltremare serve una nave
        // che tocchi un suo porto-mercato (città/capitale). L'oro non è merce da
        // stiva e non passa di qui.
        if (off.tipo !== 'monete' && !landAdjacentKingdoms(player.name, altro.name)
            && !shipReachesMarketOf(player, altro)) {
            return fail('Sei separato dal mare da ' + altro.name +
                ': serve una tua nave che raggiunga una sua città o capitale per spedirvi ' +
                GR().goodsText(off) + '.');
        }

        const aperte = tradeOutbox(player).length;
        if (aperte >= GR().TRADE_MAX_PENDING) {
            return fail('Hai già ' + aperte + ' proposte in attesa di risposta: ritirane una prima di mandarne altre.');
        }

        giveGood(player, off, -1);      // pegno: la merce parte con la carovana
        offersOf(altro).push({
            id: newTradeId(), da: player.id, a: altro.id,
            offro: off, chiedo: chi, turno: R().turn()
        });

        E().refresh();
        E().save();
        return done('Proposta inviata a ' + altro.name + ': ' + GR().goodsText(off) +
            ' in cambio di ' + GR().goodsText(chi) + '. La merce offerta è già partita.',
            { prov: mercato.id });
    }

    // La merce in pegno torna a chi l'aveva offerta (rifiuto, ritiro, scadenza).
    function refundTrade(off) {
        const mittente = R().players().find(p => p.id === off.da);
        if (mittente) giveGood(mittente, off.offro, +1);
    }

    // ---------- storico e avvisi dei commerci (§7, richiesta dell'utente) ----------
    // Uno scambio ANDATO A BUON FINE si registra su ENTRAMBI i regni, ognuno dal
    // proprio punto di vista (cosa ha DATO, cosa ha RICEVUTO): serve alla plancia
    // per rileggere lo storico e RIPROPORRE al volo lo stesso affare. In più chi
    // ha mandato la carovana (il proponente) non era al tavolo quando l'altro ha
    // accettato: se ne accorge solo all'apertura del proprio turno, con un avviso
    // in coda come per gli editti — così una trattativa conclusa non passa
    // inosservata. L'accettante invece l'ha appena fatto lui e vede subito l'esito.
    const TRADE_LOG_MAX = 20;

    function tradeHistory(player) {
        if (!Array.isArray(player.commerciStorico)) player.commerciStorico = [];
        return player.commerciStorico;
    }
    function tradeNotices(player) {
        if (!Array.isArray(player.commerciAvvisi)) player.commerciAvvisi = [];
        return player.commerciAvvisi;
    }
    function pushTrade(player, entry) {
        const log = tradeHistory(player);
        log.push(entry);
        while (log.length > TRADE_LOG_MAX) log.shift();
    }
    function recordTrade(mittente, accettante, off) {
        const turno = R().turn();
        // Il proponente ha DATO il pegno (off.offro) e RICEVUTO la contropartita.
        pushTrade(mittente, {
            conId: accettante.id, conNome: accettante.name,
            dato: off.offro, ricevuto: off.chiedo, turno
        });
        // L'accettante è lo specchio: dà off.chiedo e riceve off.offro.
        pushTrade(accettante, {
            conId: mittente.id, conNome: mittente.name,
            dato: off.chiedo, ricevuto: off.offro, turno
        });
        // Rotta commerciale del ciclo (§10, template `rottaCommerciale`): lo
        // scambio concluso conta per ENTRAMBI i regni. Contatore per-ciclo come
        // popCiclo/tassaCiclo, azzerato da closeCycle.
        mittente.commerciCiclo = (mittente.commerciCiclo || 0) + 1;
        accettante.commerciCiclo = (accettante.commerciCiclo || 0) + 1;
        // Solo il proponente scopre l'esito a turno chiuso: a lui l'avviso pop-up.
        const av = tradeNotices(mittente);
        av.push({
            letto: false, turno, conNome: accettante.name,
            dato: off.offro, ricevuto: off.chiedo
        });
        while (av.length > TRADE_LOG_MAX) av.shift();
    }

    function takeOffer(player, offerId) {
        const list = offersOf(player);
        const i = list.findIndex(o => o.id === offerId);
        return i < 0 ? null : { list, i, off: list[i] };
    }

    // Accetta: NIENTE vincolo di turno o di fase. Il Mercato e la fase costruzioni
    // li deve avere chi manda la carovana, non chi la riceve — altrimenti una
    // trattativa durerebbe un giro intero e nessuno commercerebbe mai.
    function acceptTrade(player, offerId) {
        const found = takeOffer(player, offerId);
        if (!found) return fail('Questa proposta non c\'è più.');
        const { list, i, off } = found;

        const mittente = R().players().find(p => p.id === off.da);
        if (!mittente) {
            list.splice(i, 1);
            E().save();
            return fail('Il regno che l\'aveva mandata non esiste più: proposta annullata.');
        }
        if (haveGood(player, off.chiedo) < off.chiedo.n) {
            return fail('Non hai ' + GR().goodsText(off.chiedo) + ' da consegnare: la proposta resta aperta.');
        }

        giveGood(player, off.chiedo, -1);        // consegni quel che ti hanno chiesto
        giveGood(player, off.offro, +1);         // ricevi il pegno del mittente
        giveGood(mittente, off.chiedo, +1);      // il mittente incassa la contropartita
        list.splice(i, 1);
        recordTrade(mittente, player, off);      // storico su entrambi + avviso al proponente

        E().refresh();
        E().save();
        return done('Accordo con ' + mittente.name + ': ricevi ' + GR().goodsText(off.offro) +
            ', consegni ' + GR().goodsText(off.chiedo) + '.', { prov: homeId(player) });
    }

    function refuseTrade(player, offerId) {
        const found = takeOffer(player, offerId);
        if (!found) return fail('Questa proposta non c\'è più.');
        const { list, i, off } = found;
        refundTrade(off);
        list.splice(i, 1);

        E().refresh();
        E().save();
        return done('Proposta di ' + nameOf(off.da) + ' rifiutata: la carovana torna indietro.',
            { prov: homeId(player) });
    }

    // Ritiro da parte di CHI HA MANDATO la proposta: la cerca fra i regni, non
    // fra le proprie (una proposta vive solo nella lista di chi la riceve).
    function cancelTrade(player, offerId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        let tolta = null;
        R().players().forEach(p => {
            const list = offersOf(p);
            const i = list.findIndex(o => o.id === offerId && o.da === player.id);
            if (i >= 0 && !tolta) { tolta = list[i]; list.splice(i, 1); }
        });
        if (!tolta) return fail('Questa proposta non c\'è più.');
        refundTrade(tolta);

        E().refresh();
        E().save();
        return done('Proposta a ' + nameOf(tolta.a) + ' ritirata: ' + GR().goodsText(tolta.offro) +
            ' torna nelle scorte.', { prov: homeId(player) });
    }

    // Una proposta senza risposta non resta in pegno per sempre: dopo
    // GameRules.TRADE_EXPIRY turni la carovana torna a casa con la merce.
    // Gira a giro completato (endTurn), cioè una volta per decennio.
    function expireTrades() {
        const limite = R().turn() - GR().TRADE_EXPIRY;
        let scadute = 0;
        R().players().forEach(p => {
            const list = offersOf(p);
            for (let i = list.length - 1; i >= 0; i--) {
                if ((list[i].turno || 0) > limite) continue;
                refundTrade(list[i]);
                list.splice(i, 1);
                scadute++;
            }
        });
        return scadute;
    }

    // ============================================================
    // ROTTE COMMERCIALI inter-regno (§7, docs/regole/MERCATI_COMMERCI.md).
    //
    // Accordo permanente fra due Mercati di regni diversi, firmato per ARALDO
    // come un patto: chi propone sceglie le merci (fino a 2 tipi di risorsa, ognuno
    // con la sua direzione), l'altro accetta o rifiuta. Alla firma si traccia il
    // CORRIDOIO — le province di terra attraversate dalla carovana — e lo si
    // CONGELA: se un terzo conquista una provincia del tragitto la rotta non si
    // re-instrada, resta lì e si espone. A ogni giro completo parte la carovana:
    // le merci cambiano di mano e ognuno incassa +ROUTE_BONUS monete.
    //
    // Una rotta vive sul record di ENTRAMBI i capi (stessa `id`, come i patti):
    //   rotteCommerciali = [{ id, conId, conNome, proponente, prov:[ids], mercatoDa,
    //     mercatoA, risorse:[{tipo,n,da}], turnoFirma, saltati, esito, turnoEsito }]
    // `prov` va dal Mercato del proponente (`mercatoDa`) a quello dell'altro
    // (`mercatoA`); `conId/conNome` sono sempre l'ALTRO capo, dal punto di vista
    // di chi legge il record.
    // I terzi sul corridoio scelgono ogni giro se lasciar passare (default) o
    // RAZZIARE: `razzieRotte = [{rotta, turno}]`, valido solo nel turno indicato.
    // ============================================================
    function routesOf(player) {
        if (!Array.isArray(player.rotteCommerciali)) player.rotteCommerciali = [];
        return player.rotteCommerciali;
    }
    function routeInbox(player) {
        if (!Array.isArray(player.rotteProposte)) player.rotteProposte = [];
        return player.rotteProposte;
    }
    function routeFlags(player) {
        if (!Array.isArray(player.razzieRotte)) player.razzieRotte = [];
        return player.razzieRotte;
    }
    // Gli avvisi delle rotte viaggiano nella stessa pergamena dell'araldo dei
    // patti (`pattiAvvisi`), col tipo prefissato: rottaAccettata, rottaRifiutata,
    // rottaSciolta, rottaInterrotta, rottaSaltata, rottaRazziata.
    function pushRouteNotice(player, entry) {
        if (!player) return;
        const tipo = 'rotta' + entry.tipo.charAt(0).toUpperCase() + entry.tipo.slice(1);
        pushPactNotice(player, Object.assign({}, entry, { tipo }));
    }
    function playerById(id) {
        return R().players().find(p => String(p.id) === String(id)) || null;
    }

    function marketPaths(player) {
        return E().ownedPaths(player.name).filter(p => E().countPiece(p, 'mercato') > 0 &&
            !isDormant(player, p.id, 'mercato'));
    }

    // Il Mercato `path` di `owner` può ospitare una rotta verso `other`? Al più
    // ROUTE_PER_MARKET rotte per Mercato, e una sola verso lo stesso regno.
    function marketHasRoom(owner, path, other) {
        const qui = routesOf(owner).filter(r => (r.mercatoDa === path.id || r.mercatoA === path.id) &&
            !routeLostMarket(r, owner));
        return qui.length < GR().ROUTE_PER_MARKET &&
            !qui.some(r => String(r.conId) === String(other.id));
    }

    // Un capolinea della rotta `r` (letta dal record di `holder`) è VENUTO MENO:
    // la provincia non è più del suo capo (conquistata, liberata, ceduta) o il
    // Mercato non c'è più (demolito). Il Mercato solo DORMIENTE non conta: è
    // ancora lì, la rotta resta e la carovana salta il giro. Restituisce l'id
    // della provincia perduta, o null se entrambi i capolinea reggono.
    function routeLostMarket(r, holder) {
        if (!r || !holder) return null;
        const altroId = String(r.proponente) === String(holder.id) ? r.conId : holder.id;
        const capoDa = playerById(r.proponente), capoA = playerById(altroId);
        const vivo = (prov, capo) => {
            const path = E().path(prov);
            return !!path && !!capo && E().owner(path) === capo.name && E().countPiece(path, 'mercato') > 0;
        };
        if (!vivo(r.mercatoDa, capoDa)) return r.mercatoDa;
        if (!vivo(r.mercatoA, capoA)) return r.mercatoA;
        return null;
    }

    // SCIOGLIE SUBITO le rotte con un capolinea venuto meno: la rotta non si
    // trasferisce né aspetta, va rifatta da capo verso un altro Mercato. Si
    // chiama dove una provincia cambia mano o un Mercato sparisce (conquista,
    // liberazione, demolizione) e, come rete di sicurezza, a ogni giro.
    // Non salva: lo fa l'azione che la chiama.
    function pruneDeadRoutes() {
        const seen = new Set();
        let tolte = 0;
        R().players().slice().forEach(a => {
            routesOf(a).slice().forEach(r => {
                if (!r || seen.has(r.id)) return;
                seen.add(r.id);
                const perso = routeLostMarket(r, a);
                if (!perso) return;
                const b = playerById(r.conId);
                dropRoute(r.id, a, b);
                const path = E().path(perso);
                const dove = path ? R().provinceLabel(path) : null;
                [a, b].forEach(c => {
                    if (c) pushRouteNotice(c, { tipo: 'sciolta', conNome: (c === a ? (b ? b.name : r.conNome) : a.name), motivo: 'mercato', prov: perso, dove });
                });
                tolte++;
            });
        });
        navalSweep(false);   // e le voci di rotta navale rimaste senza Mercato
        return tolte;
    }

    // Il CORRIDOIO: cammino sui confini di TERRA da uno dei Mercati `fromIds` a
    // uno dei `toIds`, con meno province possibile; a parità, il più corto in
    // linea d'aria (Dijkstra con un peso enorme per ogni salto, così il numero
    // di province vince sempre sulla geometria). Attraversa province di chiunque.
    function routeCorridor(fromIds, toIds) {
        const to = new Set(toIds);
        const HOP = 1e6;
        const centri = new Map();
        const centro = id => {
            if (!centri.has(id)) {
                const p = E().path(id);
                centri.set(id, p ? E().provinceCenter(p) : null);
            }
            return centri.get(id);
        };
        const dist = new Map(), prev = new Map(), chiusi = new Set();
        fromIds.forEach(id => dist.set(id, 0));
        for (;;) {
            let cur = null, best = Infinity;
            dist.forEach((d, id) => { if (!chiusi.has(id) && d < best) { best = d; cur = id; } });
            if (cur === null) return null;
            if (to.has(cur)) {
                const path = [cur];
                while (prev.has(path[0])) path.unshift(prev.get(path[0]));
                return path;
            }
            chiusi.add(cur);
            const a = centro(cur);
            E().landNeighbors(cur).forEach(nb => {
                if (chiusi.has(nb)) return;
                const b = centro(nb);
                const geo = (a && b) ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
                const nd = best + HOP + geo;
                if (!dist.has(nb) || nd < dist.get(nb)) { dist.set(nb, nd); prev.set(nb, cur); }
            });
        }
    }

    // IL RAPPORTO di `player` verso `altro`, con tutto quel che il gioco sa:
    // confini, uomini al confine, corpi di spedizione, fedi di Stato, guerre.
    // Lo leggono la scheda Diplomazia, le rotte di terra e i bot: stesso numero.
    function relationOf(player, altro) {
        let fronte = false;
        // I soldati nelle SUE province che toccano le tue: «confini armati».
        const mie = new Set(E().ownedPaths(player.name).map(p => p.id));
        const alConfine = E().ownedPaths(altro.name).filter(p => E().landNeighbors(p.id).some(id => mie.has(id)));
        // Un tuo corpo ospite di un alleato che ha di fronte una sua provincia.
        (player.corpiSpedizione || []).forEach(c => {
            const host = E().path(c.prov);
            if (!host || E().owner(host) === altro.name || !(c.soldati > 0)) return;
            if (E().landNeighbors(c.prov).some(id => { const np = E().path(id); return np && E().owner(np) === altro.name; })) fronte = true;
        });
        const guerre = W() ? openWars() : [];
        return D().standing(player, altro, {
            confinanti: alConfine.length > 0,
            truppe_confine: alConfine.reduce((s, p) => s + E().countPiece(p, 'soldato'), 0),
            turno: R().turn(),
            fedeMia: R().stateReligionOf ? R().stateReligionOf(player) : null,
            fedeSua: R().stateReligionOf ? R().stateReligionOf(altro) : null,
            corpoControLui: fronte,
            inGuerra: !!(guerre.length && W().atWarBetween(guerre, player.id, altro.id)),
            alleatiInGuerra: !!(guerre.length && W().alliedInWar(guerre, player.id, altro.id))
        });
    }
    // Una rotta di terra si propone a chi è in contatto e almeno 'Amichevoli'
    // (utente 2026-12-24), oppure col patto di commercio o un'alleanza. Conta il
    // rapporto di chi PROPONE, lo stesso che vede in Diplomazia: l'altro dice la
    // sua accettando o rifiutando. Una rotta già aperta non si chiude se cala.
    function routeAllowed(player, altro) {
        if (D().allowsTradeRoute(player, altro)) return true;
        if (!alreadyInContact(player, altro)) return false;
        const lv = relationOf(player, altro).level;
        return lv === 'warm' || lv === 'allied';
    }

    // Le cinque condizioni (meno la scelta delle merci) per aprire una rotta fra
    // `player` e `altro`. Se tutte reggono, dice anche DOVE passa il corridoio.
    function routePlan(player, altro) {
        if (!player || !altro || String(player.id) === String(altro.id)) return fail('Regno non valido.');
        const mieiM = marketPaths(player);
        if (!mieiM.length) return fail('Serve almeno un Mercato tuo.');
        const suoiM = marketPaths(altro);
        if (!suoiM.length) return fail(altro.name + ' non ha un Mercato.');
        if (!routeAllowed(player, altro)) {
            return fail('Fra ' + player.name + ' e ' + altro.name + ' serve un rapporto almeno Amichevole, o un patto di commercio preferenziale.');
        }
        const a = mieiM.filter(p => marketHasRoom(player, p, altro));
        if (!a.length) {
            return fail('I tuoi Mercati hanno già il massimo di rotte, o una rotta verso ' + altro.name + '.');
        }
        const b = suoiM.filter(p => marketHasRoom(altro, p, player));
        if (!b.length) {
            return fail('I Mercati di ' + altro.name + ' hanno già il massimo di rotte, o una rotta verso di te.');
        }
        const prov = routeCorridor(a.map(p => p.id), b.map(p => p.id));
        if (!prov) return fail('Nessun corridoio di terra fra i vostri Mercati: il mare vi separa.');
        return { ok: true, prov, mercatoDa: prov[0], mercatoA: prov[prov.length - 1] };
    }

    // Fra due regni c'è già una proposta di rotta in sospeso?
    function routeProposalPending(a, b) {
        const dup = o => (String(o.da) === String(a.id) && String(o.a) === String(b.id)) ||
                         (String(o.da) === String(b.id) && String(o.a) === String(a.id));
        return routeInbox(a).some(dup) || routeInbox(b).some(dup);
    }

    function cleanGoods(risorse) {
        return (Array.isArray(risorse) ? risorse : []).map(r => ({
            tipo: r && r.tipo, n: Math.floor((r && r.n) || 0), da: r && r.da
        }));
    }

    // Controllo completo (UI e azione): le merci scelte + le cinque condizioni.
    function routeCheck(player, toId, risorse) {
        const altro = playerById(toId);
        if (!altro) return fail('Regno sconosciuto.');
        if (!E().ownedPaths(altro.name).length) return fail(altro.name + ' non ha più province.');
        const plan = routePlan(player, altro);
        if (!plan.ok) return plan;
        if (routeProposalPending(player, altro)) {
            return fail('C\'è già una proposta di rotta in sospeso con ' + altro.name + '.');
        }
        if (risorse) {
            const chk = GR().checkRouteGoods(cleanGoods(risorse), player.id, altro.id);
            if (!chk.ok) return fail(chk.msg);
        }
        return plan;
    }

    function proposeRoute(player, toId, risorse) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const chk = routeCheck(player, toId, risorse || []);
        if (!chk.ok) return chk;
        const altro = playerById(toId);
        routeInbox(altro).push({
            id: newTradeId(), da: player.id, a: altro.id,
            risorse: cleanGoods(risorse), turno: R().turn()
        });
        // Quando si è bussato a chi: i bot non insistono ogni turno.
        player.rotteInviate = Object.assign({}, player.rotteInviate, { [altro.id]: R().turn() });
        E().refresh(); E().save();
        return done('Proposta di rotta commerciale inviata a ' + altro.name + '.', { prov: homeId(player) });
    }

    function takeRouteProposal(player, offerId) {
        const list = routeInbox(player);
        const i = list.findIndex(o => o.id === offerId);
        return i < 0 ? null : { list, i, off: list[i] };
    }

    // Accetta: si ricontrolla TUTTO alla firma (patto, Mercati, capienza,
    // corridoio) e SOLO ora il corridoio viene tracciato e congelato.
    function acceptRoute(player, offerId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const found = takeRouteProposal(player, offerId);
        if (!found) return fail('Questa proposta non c\'è più.');
        pruneDeadRoutes();
        const { list, i, off } = found;
        const mittente = playerById(off.da);
        if (!mittente) { list.splice(i, 1); E().save(); return fail('Il regno che l\'aveva proposta non esiste più.'); }
        const chkM = GR().checkRouteGoods(cleanGoods(off.risorse), mittente.id, player.id);
        if (!chkM.ok) { list.splice(i, 1); E().save(); return fail(chkM.msg); }
        const plan = routePlan(mittente, player);
        if (!plan.ok) { list.splice(i, 1); E().save(); return fail(plan.msg); }

        const base = {
            id: newTradeId(), proponente: mittente.id,
            prov: plan.prov.slice(), mercatoDa: plan.mercatoDa, mercatoA: plan.mercatoA,
            risorse: cleanGoods(off.risorse), turnoFirma: R().turn(),
            saltati: 0, esito: null, turnoEsito: null
        };
        routesOf(mittente).push(Object.assign({}, base, { risorse: cleanGoods(base.risorse), prov: base.prov.slice(), conId: player.id, conNome: player.name }));
        routesOf(player).push(Object.assign({}, base, { risorse: cleanGoods(base.risorse), prov: base.prov.slice(), conId: mittente.id, conNome: mittente.name }));
        list.splice(i, 1);
        pushRouteNotice(mittente, { tipo: 'accettata', conNome: player.name });
        E().refresh(); E().save();
        return done('Rotta commerciale con ' + mittente.name + ' aperta: ' + plan.prov.length +
            (plan.prov.length === 1 ? ' provincia' : ' province') + ' di corridoio.', { prov: homeId(player) });
    }

    function declineRoute(player, offerId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const found = takeRouteProposal(player, offerId);
        if (!found) return fail('Questa proposta non c\'è più.');
        const mittente = playerById(found.off.da);
        found.list.splice(found.i, 1);
        pushRouteNotice(mittente, { tipo: 'rifiutata', conNome: player.name });
        E().refresh(); E().save();
        return done('Proposta di rotta di ' + nameOf(found.off.da) + ' rifiutata.', { prov: homeId(player) });
    }

    // Toglie la rotta `id` dal record di entrambi i capi.
    function dropRoute(id, ...capi) {
        capi.forEach(c => {
            if (c) c.rotteCommerciali = routesOf(c).filter(r => r.id !== id);
        });
    }

    // Una proposta ancora in viaggio si ritira da chi l'ha mandata.
    function withdrawRoute(player, offerId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        let tolta = null;
        R().players().forEach(p => {
            const list = routeInbox(p);
            const i = list.findIndex(o => o.id === offerId && String(o.da) === String(player.id));
            if (i >= 0 && !tolta) { tolta = list[i]; list.splice(i, 1); }
        });
        if (!tolta) return fail('Questa proposta non c\'è più.');
        E().refresh(); E().save();
        return done('Proposta di rotta a ' + nameOf(tolta.a) + ' ritirata.', { prov: homeId(player) });
    }

    // Scioglie una rotta: o dei due capi può farlo, gratis.
    function cancelRoute(player, routeId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const r = routesOf(player).find(x => x.id === routeId);
        if (!r) return fail('Questa rotta non c\'è più.');
        const altro = playerById(r.conId);
        dropRoute(routeId, player, altro);
        pushRouteNotice(altro, { tipo: 'sciolta', conNome: player.name });
        E().refresh(); E().save();
        return done('Rotta commerciale con ' + r.conNome + ' sciolta.', { prov: homeId(player) });
    }

    // Le rotte altrui che attraversano province di `player` (esclusi i due
    // capi). Un terzo le vede nella sezione Mercato, ma SENZA le merci.
    function routesCrossing(player) {
        const seen = new Set(), out = [];
        R().players().forEach(p => {
            if (String(p.id) === String(player.id)) return;
            routesOf(p).forEach(r => {
                if (seen.has(r.id) || String(r.conId) === String(player.id)) return;
                seen.add(r.id);
                const mie = (r.prov || []).slice(1, -1).filter(id => {
                    const path = E().path(id);
                    return path && E().owner(path) === player.name;
                });
                if (!mie.length) return;
                out.push({
                    id: r.id, capi: [p.name, r.conNome], provs: mie,
                    razzia: isRaiding(player, r.id)
                });
            });
        });
        return out;
    }

    function isRaiding(player, routeId) {
        const t = R().turn();
        return routeFlags(player).some(f => f.rotta === routeId && f.turno === t);
    }

    // Il terzo sceglie, per QUESTO giro, se razziare la rotta. Il flag vale solo
    // nel turno in cui lo si mette: al giro dopo si torna a "lascia passare".
    function setRouteRaid(player, routeId, on) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const via = routesCrossing(player).find(c => c.id === routeId);
        if (!via) return fail('Quella rotta non passa per le tue province.');
        player.razzieRotte = routeFlags(player).filter(f => f.rotta !== routeId);
        if (on) player.razzieRotte.push({ rotta: routeId, turno: R().turn() });
        E().refresh(); E().save();
        return done(on
            ? 'Razzia decisa: se la carovana passa da te questo giro, la prendi. Rovina i rapporti con entrambi i regni.'
            : 'La carovana passerà indisturbata.', { prov: via.provs[0] });
    }

    // Il capo vede dove è avvenuta la razzia? Se confina con quella provincia,
    // ha una vista condivisa con chi la tiene, o una spia che la guarda.
    function seesRaidSpot(capo, path, raider) {
        const vicini = E().landNeighbors(path.id);
        if (vicini.some(id => { const q = E().path(id); return q && E().owner(q) === capo.name; })) return true;
        if (D().sharesVision(capo, raider)) return true;
        const SPY = SP();
        if (SPY && SPY.watched(capo.spie, R().turn(), id => E().landNeighbors(id)).has(path.id)) return true;
        return false;
    }

    // Il primo razziatore lungo il percorso (dal Mercato del proponente in poi).
    function firstRaider(r, capoDa, capoA, turno) {
        const inter = (r.prov || []).slice(1, -1);
        for (let i = 0; i < inter.length; i++) {
            const path = E().path(inter[i]);
            const nome = path && E().owner(path);
            if (!nome || nome === capoDa.name || nome === capoA.name) continue;
            const terzo = R().players().find(p => p.name === nome);
            if (terzo && routeFlags(terzo).some(f => f.rotta === r.id && f.turno === turno)) {
                return { terzo, path };
            }
        }
        return null;
    }

    function setRouteOutcome(id, capi, fields) {
        capi.forEach(c => {
            const rec = c && routesOf(c).find(x => x.id === id);
            if (rec) Object.assign(rec, fields);
        });
    }

    // LA CAROVANA: a ogni giro completo ogni rotta tenta il suo viaggio.
    //   - un Mercato finito (conquistato, demolito) scioglie la rotta SUBITO
    //     (pruneDeadRoutes); un Mercato dormiente o il corridoio razziato la
    //     interrompono: dopo ROUTE_BREAK_TURNS giri così la rotta si scioglie;
    //   - se un capo non ha le merci concordate l'INTERO scambio salta;
    //   - altrimenti le merci cambiano di mano e ognuno incassa ROUTE_BONUS.
    // `turno` è il turno appena concluso (a cui si riferiscono i flag di razzia).
    function runTradeRoutes(turno) {
        // Rete di sicurezza: un capolinea perso per una via che non passa da
        // pruneDeadRoutes (editor admin, ritocchi) scioglie la rotta qui.
        pruneDeadRoutes();
        const seen = new Set();
        const esiti = [];
        R().players().slice().forEach(a => {
            routesOf(a).slice().forEach(r => {
                if (seen.has(r.id)) return;
                seen.add(r.id);
                const b = playerById(r.conId);
                if (!b || !E().ownedPaths(a.name).length || !E().ownedPaths(b.name).length) {
                    dropRoute(r.id, a, b);
                    pushRouteNotice(b, { tipo: 'sciolta', conNome: a.name, motivo: 'scomparso' });
                    pushRouteNotice(a, { tipo: 'sciolta', conNome: b ? b.name : 'un regno scomparso', motivo: 'scomparso' });
                    return;
                }
                const capoDa = String(r.proponente) === String(a.id) ? a : b;
                const capoA = capoDa === a ? b : a;
                const capi = [a, b];
                const marketOk = (prov, capo) => {
                    const path = E().path(prov);
                    // Un Mercato dormiente (§Manutenzione) non manda carovane: la rotta salta.
                    return !!path && E().owner(path) === capo.name && E().countPiece(path, 'mercato') > 0 &&
                        !isDormant(capo, prov, 'mercato');
                };

                let esito;
                let raider = null;
                if (!marketOk(r.mercatoDa, capoDa) || !marketOk(r.mercatoA, capoA)) {
                    esito = 'interrotta';
                } else {
                    raider = firstRaider(r, capoDa, capoA, turno);
                    const manca = r.risorse.find(x => {
                        const mittente = String(x.da) === String(a.id) ? a : b;
                        return haveGood(mittente, x) < x.n;
                    });
                    if (manca) {
                        esito = 'saltata';
                        const chi = String(manca.da) === String(a.id) ? a : b;
                        if (r.esito !== 'saltata') {
                            capi.forEach(c => pushRouteNotice(c, { tipo: 'saltata', conNome: (c === a ? b : a).name, mancante: chi.name }));
                        }
                    } else if (raider) {
                        esito = 'razziata';
                        r.risorse.forEach(x => {
                            const mittente = String(x.da) === String(a.id) ? a : b;
                            giveGood(mittente, x, -1);
                            giveGood(raider.terzo, x, +1);
                        });
                        capi.forEach(c => {
                            recordAggression(c, raider.path, raider.terzo.name, 'razzia');
                            const vede = seesRaidSpot(c, raider.path, raider.terzo);
                            pushRouteNotice(c, vede
                                ? { tipo: 'razziata', conNome: (c === a ? b : a).name, chi: raider.terzo.name, prov: raider.path.id }
                                : { tipo: 'razziata', conNome: (c === a ? b : a).name });
                        });
                    } else {
                        esito = 'ok';
                        r.risorse.forEach(x => {
                            const mittente = String(x.da) === String(a.id) ? a : b;
                            const ricevente = mittente === a ? b : a;
                            giveGood(mittente, x, -1);
                            giveGood(ricevente, x, +1);
                        });
                        capi.forEach(c => {
                            giveGood(c, { tipo: 'monete', n: GR().ROUTE_BONUS }, +1);
                            c.commerciCiclo = (c.commerciCiclo || 0) + 1;
                        });
                    }
                }

                const bloccata = esito === 'interrotta' || esito === 'razziata';
                const saltati = esito === 'ok' ? 0 : (bloccata ? (r.saltati || 0) + 1 : (r.saltati || 0));
                setRouteOutcome(r.id, capi, { esito, turnoEsito: R().turn(), saltati });
                if (esito === 'interrotta') {
                    capi.forEach(c => pushRouteNotice(c, { tipo: 'interrotta', conNome: (c === a ? b : a).name }));
                }
                if (saltati >= GR().ROUTE_BREAK_TURNS) {
                    dropRoute(r.id, a, b);
                    capi.forEach(c => pushRouteNotice(c, { tipo: 'sciolta', conNome: (c === a ? b : a).name, motivo: 'interrotta' }));
                }
                esiti.push({ rotta: r.id, esito });
            });
        });
        // I flag di razzia valgono un solo giro: ora si azzerano per tutti.
        R().players().forEach(p => { p.razzieRotte = []; });
        return esiti;
    }

    // ============================================================
    // ROTTE NAVALI (docs/regole/MERCATI_COMMERCI.md): il mercato di rotta.
    // Le regole pure (percorsi, prezzi, dazi) stanno in js/naval-routes.js.
    // Tutto vive sul record del regno, creato solo quando serve:
    //   rottaVoci     [{ id, rotta, prov, tipo:'lotto'|'ordine', res, n, turno,
    //                    accetta:[res] | max }]  merce e monete GIÀ in custodia
    //   rottaAcquisti [{ rotta, res, n, turno }]  la domanda recente
    //   rottaVisione  [{ prov:[ids], turno }]     cosa ha scoperto comprando
    //   rottaScambi   { idRegno: { n, turno } }   scambi verso il contatto
    //   rottaDazi     { snodo: { livello, chiusi:[idRegno] } }
    // Attive sia in solitaria sia nella partita online (utente 2026-12-24).
    // ============================================================
    const NR = () => root.NavalRoutes;
    function navalOn() { return !!NR(); }
    function navalList(player, campo) {
        if (!Array.isArray(player[campo])) player[campo] = [];
        return player[campo];
    }
    // Che cosa manca a una provincia della rotta per essere un EMPORIO: '' se
    // niente. Un Mercato attivo basta da sé, senza navi; la Capitale vuole una
    // nave in porto (utente 2026-12-26). 'occupata' = c'è una Città o una
    // Fortezza, e il Mercato lì non può stare.
    function navalPort(player, path) {
        if (E().countPiece(path, 'mercato') > 0) return isDormant(player, path.id, 'mercato') ? 'dormiente' : '';
        if (E().countPiece(path, 'capitale') > 0) return hullsOf(path).length ? '' : 'nave';
        return ['citta', 'fortezza'].some(t => E().countPiece(path, t) > 0) ? 'occupata' : 'struttura';
    }
    // Le province del regno toccate da una rotta: [{ id, manca }].
    function navalPorts(player) {
        if (!navalOn()) return [];
        return E().ownedPaths(player.name).filter(p => NR().routesAt(p.id).length)
            .map(p => ({ id: p.id, manca: navalPort(player, p) }));
    }
    // Gli empori attivi del regno (tutti, o su una rotta).
    function navalMarkets(player, rotta) {
        return navalPorts(player).filter(x => !x.manca).map(x => x.id)
            .filter(id => !rotta || NR().routesAt(id).indexOf(rotta) >= 0);
    }
    // Tutte le voci aperte, con il regno che le ha messe.
    function navalBoard(rotta) {
        const out = [];
        R().players().forEach(owner => (owner.rottaVoci || []).forEach(v => {
            if (!rotta || v.rotta === rotta) out.push({ v, owner });
        }));
        return out;
    }
    function navalMarket(rotta, res) {
        const acquisti = [];
        R().players().forEach(p => (p.rottaAcquisti || []).forEach(q => acquisti.push(q)));
        return NR().market(rotta, res, navalBoard(rotta).map(x => x.v), acquisti, R().turn());
    }
    // Chi controlla uno snodo: un solo regno su ENTRAMBE le sponde, con una Città
    // o la Capitale su almeno una. Altrimenti null: si passa liberi.
    function straitOwner(snodo) {
        const s = NR().SNODI[snodo];
        const sponde = s ? s.sponde.map(id => E().path(id)) : [];
        if (sponde.length !== 2 || sponde.some(p => !p)) return null;
        const nome = E().owner(sponde[0]);
        if (!nome || nome !== E().owner(sponde[1])) return null;
        if (!sponde.some(p => NR().PRESIDIO.some(t => E().countPiece(p, t) > 0))) return null;
        return R().players().find(p => p.name === nome) || null;
    }
    function straitToll(player, snodo) {
        const d = (player.rottaDazi || {})[snodo] || {};
        return { livello: d.livello || 0, chiusi: d.chiusi || [] };
    }
    function straitsHeld(player) {
        return navalOn() ? Object.keys(NR().SNODI).filter(s => { const o = straitOwner(s); return !!o && o.id === player.id; }) : [];
    }
    // Il viaggio della merce fra due Mercati: dazi da pagare e snodi chiusi.
    function navalPassage(rotta, buyer, provB, seller, provS) {
        const via = NR().path(rotta, provB, provS);
        if (!via) return null;
        const dazi = [];
        let chiuso = null;
        via.snodi.forEach(s => {
            const capo = straitOwner(s);
            if (!capo) return;
            const t = straitToll(capo, s);
            if ([buyer, seller].some(k => t.chiusi.some(id => String(id) === String(k.id)))) chiuso = chiuso || { snodo: s, capo };
            const rapporto = capo.id === buyer.id ? 'suo'
                : D().areAllied(capo, buyer) ? 'alleanza'
                : D().allowsTradeRoute(capo, buyer) ? 'commercio' : null;
            const n = NR().toll(t.livello, rapporto);
            if (n) dazi.push({ snodo: s, capo, n });
        });
        return { prov: via.prov, snodi: via.snodi, dazi, chiuso, totale: dazi.reduce((a, x) => a + x.n, 0) };
    }
    // Il viaggio migliore per `player` verso una voce, fra i Mercati che ha sulla
    // rotta: aperto prima di chiuso, poi il dazio minore, poi più mappa scoperta.
    function navalBest(player, x) {
        const compra = x.v.tipo === 'lotto';
        return navalMarkets(player, x.v.rotta).map(m => compra
            ? navalPassage(x.v.rotta, player, m, x.owner, x.v.prov)
            : navalPassage(x.v.rotta, x.owner, x.v.prov, player, m))
            .filter(Boolean)
            .sort((a, b) => (!!a.chiuso - !!b.chiuso) || (a.totale - b.totale) || (b.prov.length - a.prov.length))[0] || null;
    }

    // IL PREVENTIVO di uno scambio, usato da plancia, bot e azione: comprare `n`
    // unità di un lotto pagando in `paga` ('monete' o una risorsa accettata),
    // oppure evadere `n` unità di un ordine. Non muta niente.
    function navalQuote(player, voceId, n, paga) {
        if (!navalOn()) return fail('Le rotte navali non sono attive in questa partita.');
        const x = navalBoard().find(y => y.v.id === voceId);
        if (!x) return fail('Questa voce non è più sulla rotta.');
        const v = x.v;
        n = Math.floor(n || 0);
        if (x.owner.id === player.id) return fail('È una voce tua: puoi solo ritirarla.');
        if (n < 1 || n > v.n) return fail('Scegli da 1 a ' + v.n + ' unità.');
        const viaggio = navalBest(player, x);
        if (!viaggio) return fail('Non hai un emporio attivo sulla ' + NR().ROTTE[v.rotta].nome + '.');
        const base = { x, n, viaggio };
        if (viaggio.chiuso) {
            return Object.assign(base, fail(viaggio.chiuso.capo.name + ' tiene chiuso lo snodo ' + NR().SNODI[viaggio.chiuso.snodo].nome + ': la merce non passa.'));
        }
        const listino = navalMarket(v.rotta, v.res).prezzo;
        if (v.tipo === 'ordine') {
            const prezzo = Math.min(listino, v.max);
            Object.assign(base, { prezzo, pago: { res: null, n: 0, monete: n * prezzo } });
            if (n * prezzo + viaggio.totale > n * v.max) return Object.assign(base, fail('Merce e dazi superano il prezzo massimo dell\'ordine.'));
            if (haveGood(player, { tipo: v.res }) < n) return Object.assign(base, fail('Non hai ' + n + ' ' + GR().RES_LABEL[v.res] + '.'));
            return Object.assign(base, { ok: true });
        }
        paga = paga || 'monete';
        if (paga !== 'monete' && (v.accetta || []).indexOf(paga) < 0) return Object.assign(base, fail(x.owner.name + ' non accetta questa merce.'));
        const pago = NR().payment(n * listino, paga, paga === 'monete' ? 0 : navalMarket(v.rotta, paga).prezzo);
        if (!pago) return Object.assign(base, { prezzo: listino }, fail('Un\'unità di ' + GR().RES_LABEL[paga] + ' vale più di quel che compri: prendi più unità o paga in monete.'));
        Object.assign(base, { prezzo: listino, pago });
        if (pago.res && haveGood(player, { tipo: pago.res }) < pago.n) return Object.assign(base, fail('Non hai ' + pago.n + ' ' + GR().RES_LABEL[pago.res] + '.'));
        if ((player.monete || 0) < pago.monete + viaggio.totale) return Object.assign(base, fail('Servono ' + (pago.monete + viaggio.totale) + ' monete.'));
        return Object.assign(base, { ok: true });
    }

    // Storico: pezzi dello stesso affare nello stesso turno fanno UNA riga, così
    // spezzare un lotto non gonfia né lo storico né lo standing (§Diplomazia).
    function navalLog(player, altro, dato, ricevuto, resto) {
        const turno = R().turn();
        const u = tradeHistory(player).find(h => h.via === 'mare' && h.turno === turno && String(h.conId) === String(altro.id) &&
            h.dato.tipo === dato.tipo && h.ricevuto.tipo === ricevuto.tipo);
        if (u) { u.dato.n += dato.n; u.ricevuto.n += ricevuto.n; u.resto = (u.resto || 0) + (resto || 0); return; }
        pushTrade(player, { conId: altro.id, conNome: altro.name, dato: Object.assign({}, dato), ricevuto: Object.assign({}, ricevuto), resto: resto || 0, turno, via: 'mare' });
    }

    // La chiusura comune di ogni scambio. Restituisce true se nasce il contatto.
    function navalSettle(q, buyer, seller, assente) {
        const turno = R().turn(), v = q.x.v;
        q.viaggio.dazi.forEach(d => {
            giveGood(d.capo, { tipo: 'monete', n: d.n }, +1);
            const av = (d.capo.pattiAvvisi || []).find(a => !a.letto && a.tipo === 'rottaNavaleDazio' && a.snodo === d.snodo);
            if (av) av.monete += d.n;
            else if (!d.capo.bot) pushRouteNotice(d.capo, { tipo: 'navaleDazio', conNome: buyer.name, snodo: d.snodo, monete: d.n });
        });
        const acq = navalList(buyer, 'rottaAcquisti');
        acq.push({ rotta: v.rotta, res: v.res, n: q.n, turno });
        buyer.rottaAcquisti = acq.filter(a => turno - a.turno < NR().MEMORIA);
        // VISIONE: solo chi compra. Lo stesso percorso si rinnova, non si accumula.
        const chiave = q.viaggio.prov.join();
        buyer.rottaVisione = navalList(buyer, 'rottaVisione')
            .filter(w => turno - w.turno < NR().VISIONE && w.prov.join() !== chiave);
        buyer.rottaVisione.push({ prov: q.viaggio.prov.slice(), turno });

        const merce = { tipo: v.res, n: q.n };
        const prezzo = q.pago.res ? { tipo: q.pago.res, n: q.pago.n } : { tipo: 'monete', n: q.pago.monete };
        const resto = q.pago.res ? q.pago.monete : 0;
        navalLog(buyer, seller, prezzo, merce, resto);
        navalLog(seller, buyer, merce, prezzo, resto);
        const av = tradeNotices(assente);
        av.push(assente === seller
            ? { letto: false, turno, conNome: buyer.name, dato: merce, ricevuto: prezzo, resto, via: 'mare' }
            : { letto: false, turno, conNome: seller.name, dato: prezzo, ricevuto: merce, resto, via: 'mare' });
        while (av.length > TRADE_LOG_MAX) av.shift();

        // CONTATTO: uno scambio a turno per coppia, al terzo ci si conosce.
        if (!buyer.rottaScambi) buyer.rottaScambi = {};
        if (!seller.rottaScambi) seller.rottaScambi = {};
        const s = buyer.rottaScambi[seller.id] || { n: 0, turno: 0 };
        if (s.n && s.turno === turno) return false;
        const conto = { n: s.n + 1, turno };
        buyer.rottaScambi[seller.id] = conto;
        seller.rottaScambi[buyer.id] = Object.assign({}, conto);
        buyer.commerciCiclo = (buyer.commerciCiclo || 0) + 1;
        seller.commerciCiclo = (seller.commerciCiclo || 0) + 1;
        if (conto.n < NR().CONTATTO || alreadyInContact(buyer, seller)) return false;
        [[buyer, seller], [seller, buyer]].forEach(([a, b]) => {
            const noti = navalList(a, 'regniConosciuti');
            if (!noti.some(id => String(id) === String(b.id))) noti.push(b.id);
        });
        if (!assente.bot) pushPactNotice(assente, { tipo: 'contattoRotta', con: (assente === seller ? buyer : seller).id, conNome: (assente === seller ? buyer : seller).name });
        return true;
    }
    function navalTake(x, n) {
        x.v.n -= n;
        if (x.v.n < 1) x.owner.rottaVoci = x.owner.rottaVoci.filter(y => y.id !== x.v.id);
    }
    function navalDone(q, testo, contatto, altro) {
        E().refresh(); E().save();
        return done(testo + (q.viaggio.totale ? ' Dazi: ' + q.viaggio.totale + ' monete.' : '') +
            (contatto ? ' Dopo ' + NR().CONTATTO + ' scambi sei in contatto con ' + altro.name + ': puoi mandargli i tuoi araldi.' : ''),
            { prov: q.x.v.prov });
    }

    function buyLot(player, voceId, n, paga) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const q = navalQuote(player, voceId, n, paga);
        if (!q.ok) return q;
        const v = q.x.v, seller = q.x.owner;
        if (v.tipo !== 'lotto') return fail('Questo è un ordine: si evade, non si compra.');
        if (q.pago.res) {
            giveGood(player, { tipo: q.pago.res, n: q.pago.n }, -1);
            giveGood(seller, { tipo: q.pago.res, n: q.pago.n }, +1);
        }
        giveGood(player, { tipo: 'monete', n: q.pago.monete + q.viaggio.totale }, -1);
        giveGood(seller, { tipo: 'monete', n: q.pago.monete }, +1);
        giveGood(player, { tipo: v.res, n: q.n }, +1);
        navalTake(q.x, q.n);
        const contatto = navalSettle(q, player, seller, seller);
        turnLog(player, { az: 'rotta-compra', da: seller.name, u: v.res, n: q.n, dazi: q.viaggio.totale || undefined });
        return navalDone(q, 'Comprato dalla rotta: ' + q.n + ' ' + GR().RES_LABEL[v.res] + ' di ' + seller.name + '.', contatto, seller);
    }

    function fillOrder(player, voceId, n) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const q = navalQuote(player, voceId, n);
        if (!q.ok) return q;
        const v = q.x.v, buyer = q.x.owner;
        if (v.tipo !== 'ordine') return fail('Questo è un lotto: si compra, non si evade.');
        giveGood(player, { tipo: v.res, n: q.n }, -1);
        giveGood(player, { tipo: 'monete', n: q.pago.monete }, +1);
        giveGood(buyer, { tipo: v.res, n: q.n }, +1);
        // Dalla custodia (n × max) escono merce e dazi; il resto torna in cassa.
        giveGood(buyer, { tipo: 'monete', n: q.n * v.max - q.pago.monete - q.viaggio.totale }, +1);
        navalTake(q.x, q.n);
        const contatto = navalSettle(q, buyer, player, buyer);
        turnLog(player, { az: 'rotta-vende', a: buyer.name, u: v.res, n: q.n });
        return navalDone({ x: q.x, viaggio: { totale: 0 } }, 'Venduto a ' + buyer.name + ': ' + q.n + ' ' + GR().RES_LABEL[v.res] +
            ' per ' + q.pago.monete + ' monete.', contatto, buyer);
    }

    // Mettere una voce: { tipo:'lotto', rotta, prov, res, n, accetta } oppure
    // { tipo:'ordine', rotta, prov, res, n, max }. `navalCheck` serve alla plancia.
    function navalCheck(player, o) {
        if (!navalOn()) return fail('Le rotte navali non sono attive in questa partita.');
        const n = Math.floor((o && o.n) || 0);
        if (!o || navalMarkets(player, o.rotta).indexOf(o.prov) < 0) return fail('Da qui non puoi commerciare: serve un emporio, cioè un Mercato attivo o la Capitale con una nave in porto.');
        if (GR().RES.indexOf(o.res) < 0) return fail('Scegli una risorsa.');
        if (n < 1 || n > NR().MAX_UNITA) return fail('Da 1 a ' + NR().MAX_UNITA + ' unità.');
        if ((player.rottaVoci || []).filter(v => v.prov === o.prov).length >= NR().MAX_VOCI) {
            return fail('Questo emporio ha già ' + NR().MAX_VOCI + ' voci aperte: ritirane una.');
        }
        if (o.tipo === 'ordine') {
            if (Object.keys(NR().PREZZI).every(k => NR().PREZZI[k] !== o.max)) return fail('Il prezzo massimo è 100, 150 o 200.');
            if ((player.monete || 0) < n * o.max) return fail('Servono ' + (n * o.max) + ' monete da lasciare in custodia.');
        } else {
            const acc = o.accetta || [];
            if (acc.length > NR().MAX_ACCETTA || acc.some(k => k === o.res || GR().RES.indexOf(k) < 0) || new Set(acc).size !== acc.length) {
                return fail('Accetta al massimo ' + NR().MAX_ACCETTA + ' risorse, diverse da quella che vendi.');
            }
            if (haveGood(player, { tipo: o.res }) < n) return fail('Non hai ' + n + ' ' + GR().RES_LABEL[o.res] + '.');
        }
        return { ok: true };
    }
    function navalPlace(player, o) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const chk = navalCheck(player, o); if (!chk.ok) return chk;
        const n = Math.floor(o.n), ordine = o.tipo === 'ordine';
        giveGood(player, ordine ? { tipo: 'monete', n: n * o.max } : { tipo: o.res, n }, -1);
        const v = { id: newTradeId(), rotta: o.rotta, prov: o.prov, tipo: ordine ? 'ordine' : 'lotto', res: o.res, n, turno: R().turn() };
        if (ordine) v.max = o.max; else v.accetta = (o.accetta || []).slice();
        navalList(player, 'rottaVoci').push(v);
        turnLog(player, { az: ordine ? 'rotta-ordine' : 'rotta-lotto', p: o.prov, u: o.res, n });
        E().refresh(); E().save();
        return done((ordine ? 'Ordine' : 'Lotto') + ' sulla ' + NR().ROTTE[o.rotta].nome + ': ' + n + ' ' + GR().RES_LABEL[o.res] + '.', { prov: o.prov });
    }
    function navalRefund(player, v) {
        giveGood(player, v.tipo === 'ordine' ? { tipo: 'monete', n: v.n * v.max } : { tipo: v.res, n: v.n }, +1);
        player.rottaVoci = player.rottaVoci.filter(y => y.id !== v.id);
    }
    function navalWithdraw(player, voceId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const v = (player.rottaVoci || []).find(y => y.id === voceId);
        if (!v) return fail('Questa voce non è più sulla rotta.');
        navalRefund(player, v);
        E().refresh(); E().save();
        return done((v.tipo === 'ordine' ? 'Ordine ritirato: le monete' : 'Lotto ritirato: la merce') + ' in custodia torna a te.', { prov: v.prov });
    }
    // Voci da chiudere: scadute (a giro finito) o rimaste senza la loro struttura.
    // Se parte solo la nave la voce resta: la merce è già in custodia.
    // Non salva: lo fa l'azione che la chiama.
    function navalSweep(scadenza) {
        if (!navalOn()) return 0;
        let tolte = 0;
        navalBoard().forEach(({ v, owner }) => {
            const path = E().path(v.prov);
            const vivo = !!path && E().owner(path) === owner.name &&
                NR().STRUTTURE.some(t => E().countPiece(path, t) > 0);
            if (vivo && !(scadenza && NR().expired(v, R().turn()))) return;
            navalRefund(owner, v);
            if (!owner.bot) pushRouteNotice(owner, { tipo: 'navaleScaduta', conNome: NR().ROTTE[v.rotta].nome, voce: v.tipo, res: v.res, n: v.n, perso: !vivo });
            tolte++;
        });
        return tolte;
    }

    function setStraitToll(player, snodo, livello) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        if (straitsHeld(player).indexOf(snodo) < 0) return fail('Per riscuotere servono entrambe le sponde, con una Città o la Capitale su almeno una.');
        if (NR().DAZI.indexOf(livello) < 0) return fail('Il dazio è 0, 50 o 100.');
        const t = straitToll(player, snodo);
        player.rottaDazi = Object.assign({}, player.rottaDazi, { [snodo]: { livello, chiusi: t.chiusi.slice() } });
        E().refresh(); E().save();
        return done('Dazio a ' + NR().SNODI[snodo].nome + ': ' + (livello ? livello + ' monete a scambio.' : 'passaggio libero.'), { prov: NR().SNODI[snodo].sponde[0] });
    }
    // Chiudere lo snodo a un regno è un'AGGRESSIONE, come la razzia (§Standing).
    function setStraitClosed(player, snodo, altroId, on) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        if (straitsHeld(player).indexOf(snodo) < 0) return fail('Non controlli questo snodo.');
        const altro = playerById(altroId);
        if (!altro || altro.id === player.id) return fail('Regno non valido.');
        const t = straitToll(player, snodo);
        const gia = t.chiusi.some(id => String(id) === String(altro.id));
        if (!!on === gia) return fail(on ? 'È già chiuso a ' + altro.name + '.' : 'Non è chiuso a ' + altro.name + '.');
        if (on && D().allowsTradeRoute(player, altro)) return fail('Hai un patto con ' + altro.name + ': non puoi chiudergli lo snodo.');
        const chiusi = t.chiusi.filter(id => String(id) !== String(altro.id));
        if (on) {
            chiusi.push(altro.id);
            recordAggression(altro, E().path(NR().SNODI[snodo].sponde[0]), player.name, 'razzia');
        }
        if (!altro.bot) pushRouteNotice(altro, { tipo: on ? 'navaleChiuso' : 'navaleRiaperto', conNome: player.name, snodo });
        player.rottaDazi = Object.assign({}, player.rottaDazi, { [snodo]: { livello: t.livello, chiusi } });
        E().refresh(); E().save();
        return done(NR().SNODI[snodo].nome + (on ? ' chiuso a ' : ' riaperto a ') + altro.name + '.', { prov: NR().SNODI[snodo].sponde[0] });
    }

    // ============================================================
    // DIPLOMAZIA — stringere, ROMPERE e TRADIRE i patti (§Diplomazia).
    // La relazione pura e i privilegi stanno in js/diplomacy.js; qui vive tutto
    // ciò che MUTA lo stato, perché questo resta l'unico mutatore. Un patto è
    // MUTUO: le funzioni lo scrivono/cancellano su ENTRAMBI i record in un colpo
    // (bondPact/unbondPact), come recordTrade scrive lo storico da tutti e due i
    // lati — così le liste non divergono. Le PROPOSTE viaggiano come le offerte
    // di commercio (sul record di chi le riceve), gli AVVISI come gli editti.
    // ============================================================
    const PACT_LOG_MAX = 20;
    // Dopo un RIFIUTO, chi ha proposto (un bot) non ri-manda l'araldo per questi
    // turni: senza, un fronte minaccioso faceva ri-proporre la non-belligeranza a
    // ogni giro e la stessa proposta tornava 2-3 volte (bug dell'utente).
    const PACT_REFUSAL_COOLDOWN = 6;

    function pactInbox(player) {
        if (!Array.isArray(player.pattiProposte)) player.pattiProposte = [];
        return player.pattiProposte;
    }
    // I rifiuti recenti di `player`: [{con, tipo, fino}]. `con` è chi aveva
    // proposto (il destinatario del "no"). Serve al bot per non insistere.
    function pactRefusals(player) {
        if (!Array.isArray(player.pattiRifiuti)) player.pattiRifiuti = [];
        return player.pattiRifiuti;
    }
    // Vero se `me` ha rifiutato di recente una proposta di `fromId` ancora valida
    // (fino > turno corrente). Se `tipo` è dato, solo per quel tipo di patto.
    function pactRefusedRecently(me, fromId, tipo) {
        const turno = R().turn();
        return pactRefusals(me).some(r =>
            String(r.con) === String(fromId) &&
            (r.fino == null || r.fino > turno) &&
            (!tipo || !r.tipo || r.tipo === tipo));
    }
    function pactNotices(player) {
        if (!Array.isArray(player.pattiAvvisi)) player.pattiAvvisi = [];
        return player.pattiAvvisi;
    }
    function pactsMut(player) {
        if (!Array.isArray(player.patti)) player.patti = [];
        return player.patti;
    }
    function pushPactNotice(player, entry) {
        const av = pactNotices(player);
        av.push(Object.assign({ letto: false, turno: R().turn() }, entry));
        while (av.length > PACT_LOG_MAX) av.shift();
    }
    // Scrive un patto `tipo` di `owner` verso `partnerId` (togliendo un eventuale
    // doppione dello stesso tipo). `scad` solo per l'alleanza a tempo.
    function addPact(owner, partnerId, tipo, dal, scad) {
        const list = pactsMut(owner);
        for (let i = list.length - 1; i >= 0; i--) {
            if (String(list[i].con) === String(partnerId) && list[i].tipo === tipo) list.splice(i, 1);
        }
        const rec = { tipo, con: partnerId, dal };
        if (scad != null) rec.scad = scad;
        list.push(rec);
    }
    function bondPact(a, b, tipo) {
        const dal = R().turn();
        const scad = tipo === 'alleanzaTempo' ? dal + D().TIMED : null;
        addPact(a, b.id, tipo, dal, scad);
        addPact(b, a.id, tipo, dal, scad);
        return scad;
    }
    // Cancella da ENTRAMBI il patto `tipo` (o TUTTI i patti fra i due se tipo è null).
    function unbondPact(a, b, tipo) {
        [[a, b.id], [b, a.id]].forEach(([owner, pid]) => {
            owner.patti = pactsMut(owner).filter(p =>
                !(String(p.con) === String(pid) && (!tipo || p.tipo === tipo)));
        });
    }
    function takePactProposal(player, offerId) {
        const list = pactInbox(player);
        const i = list.findIndex(o => o.id === offerId);
        return i < 0 ? null : { list, i, off: list[i] };
    }

    // Propone un patto a un regno visibile. Non è commercio: niente Mercato,
    // niente fase — basta il proprio turno (la visibilità la filtra la plancia,
    // come per i commerci). La proposta finisce nella casella del destinatario.
    function proposePact(player, toId, tipo) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const altro = R().players().find(p => String(p.id) === String(toId));
        if (!altro) return fail('Regno sconosciuto.');
        if (!E().ownedPaths(altro.name).length) return fail(altro.name + ' non ha più province.');
        if (!alreadyInContact(player, altro)) {
            return fail('Non sei in contatto con ' + altro.name + ': ti serve un confine di terra (anche di recente) o una nave in ambasceria.');
        }
        const chk = D().canPropose(player, altro, tipo);
        if (!chk.ok) return fail(chk.msg);
        const dup = o => o.tipo === tipo &&
            ((String(o.da) === String(player.id) && String(o.a) === String(altro.id)) ||
             (String(o.da) === String(altro.id) && String(o.a) === String(player.id)));
        if (pactInbox(altro).some(dup) || pactInbox(player).some(dup)) {
            return fail('C\'è già una proposta di ' + D().LABEL[tipo].toLowerCase() + ' in sospeso con ' + altro.name + '.');
        }
        pactInbox(altro).push({ id: newTradeId(), da: player.id, a: altro.id, tipo, turno: R().turn() });
        E().refresh(); E().save();
        return done('Proposta di ' + D().LABEL[tipo].toLowerCase() + ' inviata a ' + altro.name + '.', { prov: homeId(player) });
    }

    // ---------- SCIOGLIMENTO CONCORDATO DI UN'ALLEANZA (regola dell'utente, 2026-12-13) ----------
    // Rompere un'alleanza costa prestigio (§10). Per scioglierla SENZA perderne
    // si chiede all'alleato, per via diplomatica: la richiesta è un avviso e una
    // preparazione (arriva fra gli araldi, l'altro ha il tempo di riorganizzarsi).
    // Se accetta, il patto cade da entrambi i lati, gratis, e nessuno dei due
    // porta il marchio di "patto rotto". Se rifiuta, l'alleanza resta e chi
    // l'ha chiesta può ancora romperla pagando. Nella casella la richiesta è
    // un'offerta con `sciogli: true` e `tipo` = il patto da sciogliere.
    function requestDissolve(player, toId, tipo) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const altro = R().players().find(p => String(p.id) === String(toId));
        if (!altro) return fail('Regno sconosciuto.');
        if (!D().isFullAlliance(tipo) || !D().hasPactType(player, altro.id, tipo) && !D().hasPactType(altro, player.id, tipo)) {
            return fail('Non avete questa alleanza.');
        }
        const dup = o => o.sciogli && o.tipo === tipo &&
            ((String(o.da) === String(player.id) && String(o.a) === String(altro.id)) ||
             (String(o.da) === String(altro.id) && String(o.a) === String(player.id)));
        if (pactInbox(altro).some(dup) || pactInbox(player).some(dup)) {
            return fail('C\'è già una richiesta di scioglimento in sospeso con ' + altro.name + '.');
        }
        pactInbox(altro).push({ id: newTradeId(), da: player.id, a: altro.id, tipo, sciogli: true, turno: R().turn() });
        E().refresh(); E().save();
        return done('Richiesta di sciogliere ' + D().LABEL[tipo].toLowerCase() + ' inviata a ' + altro.name +
            ': se accetta, nessuno perde prestigio.', { prov: homeId(player) });
    }
    // Vero se `player` ha già inviato una richiesta di scioglimento ad `altro`
    // e questa attende risposta (la plancia disattiva il bottone).
    function dissolveRequested(player, altroId, tipo) {
        const altro = R().players().find(p => String(p.id) === String(altroId));
        return !!altro && pactInbox(altro).some(o => o.sciogli && o.tipo === tipo && String(o.da) === String(player.id));
    }
    function acceptDissolve(player, list, i, off) {
        const mittente = R().players().find(p => p.id === off.da);
        list.splice(i, 1);
        if (!mittente || !(D().hasPactType(player, mittente.id, off.tipo) || D().hasPactType(mittente, player.id, off.tipo))) {
            E().save();
            return fail('Quell\'alleanza non c\'è più.');
        }
        unbondPact(player, mittente, off.tipo);
        pushPactNotice(mittente, { tipo: 'sciolto', patto: off.tipo, conNome: player.name });
        const rientri = recallOrphanCorps(player, mittente);
        noticeCorpsReturn(rientri, off.tipo, player);
        E().refresh(); E().save();
        return done(D().LABEL[off.tipo] + ' con ' + mittente.name + ' sciolta di comune accordo: nessun prestigio perso.' +
            corpsReturnText(rientri, player), { prov: homeId(player) });
    }

    // ---------- RICHIESTE VIA CHAT (regola dell'utente, 2026-12-12) ----------
    // Un umano chiede a un bot, in chat, mercato/alleanza/non belligeranza/
    // rinforzi: la risposta a voce la compone la plancia (col vero stato), ma
    // l'AZIONE vera (proposeTrade/proposePact) può partire solo al turno del
    // bot — niente scorciatoie che saltino requireTurn o la fase. Qui si
    // accoda solo la richiesta; la consuma bot.js al suo prossimo giro.
    function queueChatRequest(player, fromId, tipo) {
        if (!player || fromId == null) return;
        if (!Array.isArray(player.chatRichieste)) player.chatRichieste = [];
        player.chatRichieste = player.chatRichieste
            .filter(r => !(String(r.fromId) === String(fromId) && r.tipo === tipo));
        player.chatRichieste.push({ fromId, tipo, turno: R().turn() });
        if (player.chatRichieste.length > 8) player.chatRichieste.shift();
        E().save();
        // ONLINE, chi chiede NON sta giocando il turno del bot: il salvataggio
        // normale verrebbe rifiutato (shouldPushState) e l'impegno preso a parole
        // andrebbe perso. Lo si scrive allora con un ritocco mirato del solo
        // regno, che non tocca il resto della partita.
        if (typeof MultiplayerSync !== 'undefined' && MultiplayerSync.isConfigured &&
            MultiplayerSync.patchPlayer && R().turnoDi && R().turnoDi() !== player.id) {
            MultiplayerSync.patchPlayer(player.id, { chatRichieste: player.chatRichieste });
        }
    }
    // Svuota la coda e la restituisce: ogni richiesta si valuta una volta sola,
    // al primo turno del bot dopo che è stata chiesta.
    function takeChatRequests(player) {
        const out = (player && player.chatRichieste) || [];
        if (out.length) { player.chatRichieste = []; E().save(); }
        return out;
    }

    // ---------- CONTATTO VIA MARE (§Diplomazia, regola dell'utente) ----------
    // La diplomazia si apre solo con chi si confina (regniConosciuti). Una NAVE
    // però può portare un ambasciatore oltremare: se un tuo scafo usabile (Nave o
    // Veliero, non dormiente) raggiunge entro la sua portata una provincia di un
    // regno con cui non hai ancora contatto, puoi mandarla da lui. I due regni
    // si conoscono da quel momento, per sempre, come dopo un confine di terra.
    // Vedere un regno dalla nave NON basta: il contatto è un'azione deliberata,
    // una per turno; la nave non si consuma e resta all'ancora.
    function alreadyInContact(player, altro) {
        if ((player.regniConosciuti || []).some(id => String(id) === String(altro.id))) return true;
        if (D() && D().pactsWith(player, altro.id).length) return true;
        return landAdjacentKingdoms(player.name, altro.name);
    }
    // Per ogni regno raggiungibile via nave e non ancora conosciuto: da dove
    // parte la nave, con che scafo, e su quale sua provincia approda (una città o
    // la Capitale se c'è, altrimenti la prima costa toccata). Solo lettura.
    function seaContactTargets(player) {
        const out = [];
        if (!player || !E().ownedPaths(player.name).length) return out;
        const altri = R().players().filter(p => p.id !== player.id &&
            E().ownedPaths(p.name).length && !alreadyInContact(player, p));
        if (!altri.length) return out;
        const owner = {};
        altri.forEach(p => E().ownedPaths(p.name).forEach(pp => { owner[pp.id] = p; }));
        const found = new Map();
        E().ownedPaths(player.name).forEach(from => {
            hullsOf(from).forEach(h => {
                // I popoli marinai portano gli ambasciatori più lontano di quanto
                // una Nave attacchi (`raggioAmbasceria`, js/doctrines.js).
                const r = Math.max(E().shipRange(h.tipo), embassyRange(player));
                if (!(r > 0)) return;
                E().seaReach(from.id, r).forEach(id => {
                    const k = owner[id];
                    if (!k) return;
                    const pp = E().path(id);
                    const porto = pp && (E().countPiece(pp, 'citta') > 0 || E().countPiece(pp, 'capitale') > 0);
                    const prev = found.get(k.id);
                    // Si preferisce la Nave al Veliero (non si scomoda il più
                    // prezioso) e un porto-città a una costa qualunque.
                    const score = (porto ? 2 : 0) + (h.tipo === 'barca' ? 1 : 0);
                    if (!prev || score > prev.score) {
                        found.set(k.id, { id: k.id, name: k.name, da: from.id, scafo: h.tipo, approdo: id, score });
                    }
                });
            });
        });
        found.forEach(v => { delete v.score; out.push(v); });
        return out;
    }
    // Una frase che un regno dice UNA volta (js/bot.js, popoli indigeni): la
    // memoria viaggia col record del regno. true = non l'aveva ancora detta.
    function notaVoce(player, chiave) {
        if (!Array.isArray(player.vociDette)) player.vociDette = [];
        if (player.vociDette.indexOf(chiave) !== -1) return false;
        player.vociDette.push(chiave);
        return true;
    }
    function embassyRange(player) {
        const d = window.Doctrines && window.Doctrines.of(player.name);
        return (d && d.raggioAmbasceria) || 0;
    }
    function seaContactUsed(player) {
        return player.contattoMareTurno != null && player.contattoMareTurno === R().turn();
    }
    function seaContact(player, toId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const altro = R().players().find(p => String(p.id) === String(toId));
        if (!altro) return fail('Regno sconosciuto.');
        if (altro.id === player.id) return fail('Non si manda un ambasciatore a se stessi.');
        if (!E().ownedPaths(altro.name).length) return fail(altro.name + ' non ha più province.');
        if (alreadyInContact(player, altro)) return fail('Sei già in contatto con ' + altro.name + ': trattate con gli araldi.');
        if (seaContactUsed(player)) return fail('Hai già mandato una nave in ambasceria in questo turno.');
        const t = seaContactTargets(player).find(x => String(x.id) === String(altro.id));
        if (!t) return fail('Nessuna tua nave raggiunge le coste di ' + altro.name + '.');

        if (!Array.isArray(player.regniConosciuti)) player.regniConosciuti = [];
        if (!Array.isArray(altro.regniConosciuti)) altro.regniConosciuti = [];
        if (!player.regniConosciuti.some(id => String(id) === String(altro.id))) player.regniConosciuti.push(altro.id);
        if (!altro.regniConosciuti.some(id => String(id) === String(player.id))) altro.regniConosciuti.push(player.id);
        player.contattoMareTurno = R().turn();
        pushPactNotice(altro, { tipo: 'contattoMare', con: player.id, conNome: player.name, prov: t.approdo });

        E().refresh(); E().save();
        const nave = t.scafo === 'vascello' ? 'Il Veliero salpato da ' : 'La Nave salpata da ';
        const approdo = t.scafo === 'vascello' ? ' è approdato a ' : ' è approdata a ';
        return done(nave + labelOf(t.da) + approdo + labelOf(t.approdo) +
            ': ora sei in contatto con ' + altro.name + ' e puoi mandargli i tuoi araldi.', { prov: t.da });
    }

    // Accetta: si ricontrolla la validità al momento dell'accordo (nel frattempo
    // può essere nata un'alleanza che copre tutto). Il patto nasce mutuo e il
    // proponente lo scopre con un avviso a inizio turno.
    function acceptPact(player, offerId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const found = takePactProposal(player, offerId);
        if (!found) return fail('Questa proposta non c\'è più.');
        const { list, i, off } = found;
        const mittente = R().players().find(p => p.id === off.da);
        if (!mittente) { list.splice(i, 1); E().save(); return fail('Il regno che l\'aveva proposta non esiste più.'); }
        if (off.sciogli) return acceptDissolve(player, list, i, off);
        const chk = D().canPropose(player, mittente, off.tipo);
        if (!chk.ok) { list.splice(i, 1); E().save(); return fail(chk.msg); }
        bondPact(player, mittente, off.tipo);
        list.splice(i, 1);
        pushPactNotice(mittente, { tipo: 'accettato', patto: off.tipo, conNome: player.name });
        E().refresh(); E().save();
        return done(D().LABEL[off.tipo] + ' con ' + mittente.name + ': patto stretto.', { prov: homeId(player) });
    }

    function declinePact(player, offerId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const found = takePactProposal(player, offerId);
        if (!found) return fail('Questa proposta non c\'è più.');
        const nome = nameOf(found.off.da);
        found.list.splice(found.i, 1);
        if (found.off.sciogli) {
            const mitt = R().players().find(p => p.id === found.off.da);
            if (mitt) pushPactNotice(mitt, { tipo: 'sciogliRifiutato', patto: found.off.tipo, conNome: player.name });
            E().refresh(); E().save();
            return done('Richiesta di ' + nome + ' di sciogliere ' + D().LABEL[found.off.tipo].toLowerCase() + ' rifiutata.', { prov: homeId(player) });
        }
        // Segna il rifiuto: chi l'ha proposto non ri-manda l'araldo per qualche
        // turno (aggiorna un rifiuto esistente verso lo stesso regno/tipo, non
        // ne accumula). Così una proposta rifiutata non torna il turno dopo.
        const rif = pactRefusals(player);
        const fino = R().turn() + PACT_REFUSAL_COOLDOWN;
        const idx = rif.findIndex(r => String(r.con) === String(found.off.da) && r.tipo === found.off.tipo);
        if (idx >= 0) rif[idx].fino = fino;
        else rif.push({ con: found.off.da, tipo: found.off.tipo, fino });
        while (rif.length > PACT_LOG_MAX) rif.shift();
        E().refresh(); E().save();
        return done('Proposta di ' + D().LABEL[found.off.tipo].toLowerCase() + ' di ' + nome + ' rifiutata.', { prov: homeId(player) });
    }

    // Rompe un patto (o tutti quelli con `partnerId` se `tipo` è null: è il caso
    // di un attacco, atto di guerra che scioglie ogni accordo). Solo la rottura
    // di un'ALLEANZA (piena o a tempo) costa prestigio (§10, D.BREAK_PRESTIGE =
    // -1 su player.puntiPrestigio): «gli altri accordi» — non belligeranza,
    // rinforzi, vista — si sciolgono gratis. `tradimento` cambia solo il testo
    // dell'avviso al tradito; il rancore lo segna già la conquista
    // (recordGrudge). `silent` evita il doppio refresh/save quando la chiama
    // attack() a metà transazione.
    function breakPact(player, partnerId, tipo, opts) {
        const altro = R().players().find(p => String(p.id) === String(partnerId));
        if (!altro) return fail('Regno sconosciuto.');
        // Si guardano ENTRAMBI i lati: un patto può essere rimasto solo su quello
        // del partner (orfano). Rompere deve ripulirlo comunque, o l'attacco
        // continuerebbe a leggerlo (grantsNonAggression è difensivo, OR dei due
        // lati) e a offrire "Tradisci" a vuoto. unbondPact pulisce già entrambi.
        const miei = D().pactsWith(player, altro.id).filter(p => !tipo || p.tipo === tipo);
        const suoi = D().pactsWith(altro, player.id).filter(p => !tipo || p.tipo === tipo);
        const presenti = miei.length ? miei : suoi;
        if (!miei.length && !suoi.length) return fail('Non avete questo patto.');
        const tradimento = !!(opts && opts.tradimento);
        const perde = miei.concat(suoi).some(p => D().costsPrestige(p.tipo));
        unbondPact(player, altro, tipo || null);
        if (perde) player.puntiPrestigio = Math.max(0, (player.puntiPrestigio || 0) - D().BREAK_PRESTIGE);
        pushPactNotice(altro, {
            tipo: tradimento ? 'tradito' : 'rotto',
            patto: tipo || presenti[0].tipo, conNome: player.name
        });
        // Senza più accesso militare, i corpi di spedizione rientrano. Durante un
        // attacco (`corpiDopo`) lo fa l'attacco stesso, a battaglia applicata: un
        // corpo che rientrasse ORA nella provincia contesa finirebbe nel conto.
        let rientro = '';
        if (!(opts && opts.corpiDopo)) {
            const rientri = recallOrphanCorps(player, altro);
            noticeCorpsReturn(rientri, tipo || presenti[0].tipo, player);
            rientro = corpsReturnText(rientri, player);
        }
        if (!(opts && opts.silent)) { E().refresh(); E().save(); }
        const testa = tradimento ? 'Hai tradito ' + altro.name
                                 : (tipo ? D().LABEL[tipo] : 'Ogni patto') + ' con ' + altro.name + ' sciolto';
        return done(testa + (perde ? ' (−' + D().BREAK_PRESTIGE + ' prestigio).' : '.') + rientro, { prov: homeId(player) });
    }

    // ---------- GUERRA DICHIARATA (docs/regole/DIPLOMAZIA_FEDE.md § Guerra) ----------
    // I conti puri stanno in js/wars.js; qui si muta. Una guerra vive sul record
    // dell'AGGRESSORE (`player.guerre`), come i corpi di spedizione sul loro
    // padrone: chi la cerca scorre tutti i regni. I debiti di guerra vivono sul
    // debitore (`player.debitiGuerra = [{verso, resto, guerra, nome}]`).
    const W = () => root.Wars;
    const sameId = (a, b) => String(a) === String(b);
    function playerOf(id) { return R().players().find(p => sameId(p.id, id)) || null; }
    function allWars() {
        const out = [];
        R().players().forEach(p => (Array.isArray(p.guerre) ? p.guerre : []).forEach(w => out.push(w)));
        return out;
    }
    function openWars() { return allWars().filter(w => !w.fine); }
    function warById(id) { return allWars().find(w => sameId(w.id, id)) || null; }
    function warsOf(player) { return openWars().filter(w => W().memberOf(w, player.id)); }
    function warName(w) { return nameOf(w.aggr) + ' contro ' + nameOf(w.dif); }
    // Chi sente la dichiarazione: i regni in contatto con l'uno o l'altro capo.
    // Chi viene avvisato (e può schierarsi): solo i regni CONFINANTI via terra
    // con uno dei due capi, o legati a uno dei due da un patto in vigore.
    // Non basta averlo conosciuto per nave (regniConosciuti), che col tempo
    // diventa quasi tutta la mappa.
    function warNear(p, capo) {
        if (!capo) return false;
        if (D() && (D().pactsWith(p, capo.id).length || D().pactsWith(capo, p.id).length)) return true;
        return landAdjacentKingdoms(p.name, capo.name);
    }
    function warAudience(w) {
        const a = playerOf(w.aggr), b = playerOf(w.dif);
        return R().players().filter(p => !sameId(p.id, w.aggr) && !sameId(p.id, w.dif) &&
            E().ownedPaths(p.name).length && (warNear(p, a) || warNear(p, b)));
    }
    function warNotifyMembers(w, entry, exceptId) {
        (w.membri || []).forEach(m => {
            if (exceptId != null && sameId(m.id, exceptId)) return;
            const p = playerOf(m.id);
            if (p) pushPactNotice(p, Object.assign({ guerra: w.id, guerraNome: warName(w) }, entry));
        });
    }
    // PROVINCE STRAPPATE (2026-12-26): per lato, quante prese in tutta la guerra e
    // quante ancora in mano allo schieramento che le ha prese.
    function warTakes(w) {
        const prese = W().takesOf(w, R().players());
        const conto = lato => ({
            prese: prese[lato].length,
            tenute: prese[lato].filter(id => {
                const path = E().path(id), chi = path && R().players().find(p => p.name === E().owner(path));
                return chi && W().sideOf(w, chi.id) === lato;
            }).length
        });
        return { A: conto('A'), B: conto('B') };
    }
    // Una provincia ha cambiato mano in guerra: lo sanno i regni che seguono la
    // guerra (warAudience) e gli altri membri. UNA voce per guerra e per turno,
    // che si aggiorna: niente nomi di province, che la nebbia potrebbe coprire.
    function warTakeNotice(w, winner, loser) {
        const turno = R().turn(), conto = warTakes(w);
        const membri = (w.membri || []).map(m => playerOf(m.id)).filter(Boolean);
        new Set(warAudience(w).concat(membri)).forEach(p => {
            if (p.bot || sameId(p.id, winner.id) || sameId(p.id, loser.id)) return;
            let a = pactNotices(p).find(x => x.tipo === 'guerraPrese' && x.guerra === w.id && x.turno === turno);
            if (!a) {
                pushPactNotice(p, { tipo: 'guerraPrese', guerra: w.id, guerraNome: warName(w), mosse: [] });
                a = pactNotices(p)[pactNotices(p).length - 1];
            }
            const m = a.mosse.find(x => x.chi === winner.name && x.a === loser.name);
            if (m) m.n++; else a.mosse.push({ chi: winner.name, a: loser.name, n: 1 });
            a.capi = [nameOf(w.aggr), nameOf(w.dif)];
            a.conto = conto;
            a.letto = false;
        });
    }
    // Regni a cui `player` può dichiarare guerra: in contatto, vivi, non già in
    // guerra aperta contro di lui.
    function warTargets(player) {
        return R().players().filter(p => !sameId(p.id, player.id) && E().ownedPaths(p.name).length &&
            alreadyInContact(player, p) &&
            !openWars().some(w => {
                const a = W().sideOf(w, player.id), b = W().sideOf(w, p.id);
                return a && b && a !== b;
            }));
    }
    // Guerre a cui `player` può unirsi: aperte, non ci è dentro, è in contatto
    // con almeno uno dei due capi.
    function warJoinable(player) {
        return openWars().filter(w => !W().memberOf(w, player.id) &&
            warAudience(w).some(p => sameId(p.id, player.id)));
    }
    // Schierarsi contro qualcuno con cui si ha un patto lo rompe (penalità già
    // previste da breakPact). Torna il testo da accodare al messaggio.
    function breakPactsForWar(player, nemicoId) {
        const nemico = playerOf(nemicoId);
        if (!nemico) return '';
        if (!D().pactsWith(player, nemico.id).length && !D().pactsWith(nemico, player.id).length) return '';
        const r = breakPact(player, nemico.id, null, { silent: true });
        return r && r.ok ? ' ' + r.msg : '';
    }

    function declareWar(player, toId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const altro = playerOf(toId);
        if (!altro) return fail('Regno sconosciuto.');
        if (sameId(altro.id, player.id)) return fail('Non si dichiara guerra a se stessi.');
        if (!E().ownedPaths(altro.name).length) return fail(altro.name + ' non ha più province.');
        if (!alreadyInContact(player, altro)) return fail('Puoi dichiarare guerra solo a un regno con cui sei in contatto.');
        if (!warTargets(player).some(p => sameId(p.id, altro.id))) return fail('Sei già in guerra con ' + altro.name + '.');
        const turno = R().turn();
        const rotti = breakPactsForWar(player, altro.id);
        const w = {
            id: newTradeId(), dal: turno, aggr: player.id, dif: altro.id,
            membri: [
                { id: player.id, lato: 'A', capo: true, dal: turno, ritiro: null },
                { id: altro.id, lato: 'B', capo: true, dal: turno, ritiro: null }
            ],
            paceDa: null, fine: null,
            risposta: null, attese: 0,    // ultimatum: il difensore deve rispondere
            premi: true, prese: { A: [], B: [] },   // premi di guerra (2026-12-25)
            prima: [player, altro].reduce((l, p) => l.concat((p.aggressioni || [])
                .filter(g => g.esito === 'presa' && g.turno === turno).map(g => g.chi + '|' + g.prov)), [])
        };
        if (!Array.isArray(player.guerre)) player.guerre = [];
        player.guerre.push(w);
        pushPactNotice(altro, { tipo: 'guerraSubita', conNome: player.name, guerra: w.id });
        warAudience(w).forEach(p => pushPactNotice(p, {
            tipo: 'guerraDichiarata', conNome: player.name, controNome: altro.name, guerra: w.id
        }));
        turnLog(player, { az: 'guerra', contro: altro.name });
        E().refresh(); E().save();
        return done('Hai dichiarato guerra a ' + altro.name + '. I regni vicini sono stati avvisati: ' +
            'ogni turno di guerra vale ' + W().LEADER_QUOTA + ' monete di bottino. ' + altro.name +
            ' ha ' + W().REPLY_TURNS + ' turni per rispondere, o ti paga ' + W().RANSOM + ' monete.' + rotti, { prov: homeId(player) });
    }

    function joinWar(player, warId, lato) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const w = warById(warId);
        if (!w || w.fine) return fail('Questa guerra è finita.');
        if (lato !== 'A' && lato !== 'B') return fail('Scegli uno schieramento.');
        const gia = W().memberOf(w, player.id);
        if (gia) return fail(gia.ritiro != null ? 'Ti sei ritirato da questa guerra.' : 'Sei già schierato.');
        if (!warJoinable(player).some(x => x.id === w.id)) {
            return fail('Puoi schierarti solo se sei in contatto con uno dei due regni in guerra.');
        }
        const nemicoId = W().leaderOf(w, W().other(lato));
        const rotti = breakPactsForWar(player, nemicoId);
        w.membri.push({ id: player.id, lato, capo: false, dal: R().turn(), entrato: null, ritiro: null });
        warNotifyMembers(w, { tipo: 'guerraAlleato', conNome: player.name, lato,
            capoNome: nameOf(W().leaderOf(w, lato)) }, player.id);
        E().refresh(); E().save();
        return done('Ti sei schierato con ' + nameOf(W().leaderOf(w, lato)) + ' contro ' + nameOf(nemicoId) +
            '. Entri in guerra col primo attacco contro ' + nameOf(nemicoId) + ' o i suoi alleati: da quel turno ' +
            'maturi ' + W().ALLY_QUOTA + ' monete a turno.' + rotti, { prov: homeId(player) });
    }

    function leaveWar(player, warId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const w = warById(warId);
        if (!w || w.fine) return fail('Questa guerra è finita.');
        const m = W().memberOf(w, player.id);
        if (!m || m.ritiro != null) return fail('Non sei schierato in questa guerra.');
        if (m.capo) return fail('Chi guida lo schieramento non si ritira: può solo arrendersi o fare pace.');
        // Solo schierato (mai entrato): esce e basta, non ha nulla in conto.
        if (!W().entered(m)) {
            w.membri.splice(w.membri.indexOf(m), 1);
            warNotifyMembers(w, { tipo: 'guerraRitiro', conNome: player.name }, player.id);
            E().refresh(); E().save();
            return done('Non sei più schierato: non eri entrato in guerra, non paghi e non incassi nulla.', { prov: homeId(player) });
        }
        m.ritiro = R().turn();
        warNotifyMembers(w, { tipo: 'guerraRitiro', conNome: player.name }, player.id);
        E().refresh(); E().save();
        return done('Ti sei ritirato dalla guerra. La tua quota resta di ' + W().quotaOf(w, m, R().turn()) +
            ' monete: se il tuo schieramento perde la paghi, se vince non incassi.', { prov: homeId(player) });
    }

    // Chiude la guerra. `vince` null = pace bianca. Con un vincitore, ogni
    // perdente paga subito quel che ha; il resto diventa debito, spartito fra i
    // vincitori con la stessa proporzione.
    // `riscatto` (ultimatum): paga solo il capo aggredito, quella cifra fissa.
    function finishWar(w, vince, riscatto, trattato) {
        const turno = R().turn();
        w.fine = { turno, vince: vince || null, bianca: !vince, penalizzati: [],
            riscatto: riscatto ? riscatto.importo : 0, silenzio: !!(riscatto && riscatto.auto),
            trattato: trattato ? trattato.importo : 0 };
        w.paceDa = null;
        w.trattato = null;
        if (w.risposta === null) w.risposta = turno;
        if (!vince) {
            warNotifyMembers(w, { tipo: 'guerraPace' });
            return { bottino: 0 };
        }
        const s = trattato ? W().treatySettlement(w, W().other(vince), trattato.importo, turno)
            : W().settlement(w, vince, turno);
        if (riscatto) {
            s.payers = [{ id: riscatto.da, dovuto: riscatto.importo }];
            s.bottino = riscatto.importo;
        }
        s.payers.forEach(pay => {
            const p = playerOf(pay.id);
            if (!p) return;
            const subito = Math.max(0, Math.min(p.monete || 0, pay.dovuto));
            p.monete = (p.monete || 0) - subito;
            W().split(subito, s.receivers).forEach(x => {
                const r = playerOf(x.id); if (r && x.parte) r.monete = (r.monete || 0) + x.parte;
            });
            const resto = pay.dovuto - subito;
            if (resto > 0) {
                if (!Array.isArray(p.debitiGuerra)) p.debitiGuerra = [];
                W().split(resto, s.receivers).forEach(x => {
                    if (x.parte > 0) p.debitiGuerra.push({ verso: x.id, resto: x.parte, guerra: w.id, nome: warName(w) });
                });
            }
        });
        w.prese = W().takesOf(w, R().players());
        // PRESTIGIO DI GUERRA: si segna quel che cambia davvero (mai sotto zero).
        const prestigio = {};
        W().prestigeOutcome(w, vince, trattato ? 'trattato' : riscatto ? 'riscatto' : 'resa', turno).forEach(x => {
            const p = playerOf(x.id); if (!p) return;
            const prima = p.puntiPrestigio || 0;
            p.puntiPrestigio = Math.max(0, prima + x.punti);
            prestigio[x.id] = p.puntiPrestigio - prima;
        });
        w.membri.forEach(m => {
            const p = playerOf(m.id); if (!p) return;
            const vinto = m.lato === vince;
            let importo = 0;
            if (vinto) {
                const mio = W().split(s.bottino, s.receivers).find(x => sameId(x.id, m.id));
                importo = mio ? mio.parte : 0;
            } else {
                const mio = s.payers.find(x => sameId(x.id, m.id));
                importo = mio ? mio.dovuto : 0;
            }
            pushPactNotice(p, {
                tipo: trattato ? (vinto ? 'guerraTrattatoIncassa' : 'guerraTrattatoPaga')
                    : (vinto ? 'guerraVinta' : 'guerraPersa'), guerra: w.id, guerraNome: warName(w),
                conNome: nameOf(W().leaderOf(w, W().other(vince))), importo, prestigio: prestigio[m.id] || 0,
                riscatto: riscatto ? (riscatto.auto ? 'auto' : 'pagato') : undefined
            });
        });
        return { bottino: s.bottino, prestigio };
    }

    function surrenderWar(player, warId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const w = warById(warId);
        if (!w || w.fine) return fail('Questa guerra è finita.');
        const m = W().memberOf(w, player.id);
        if (!m || !m.capo) return fail('Solo chi guida lo schieramento può chiedere la resa.');
        if (sameId(w.dif, player.id) && W().awaitingReply(w)) acceptWar(w, player);   // la resa non costa meno del riscatto
        const r = finishWar(w, W().other(m.lato));
        E().refresh(); E().save();
        return done('Ti sei arreso. Il bottino di ' + r.bottino + ' monete va ai vincitori; ' +
            'quel che non puoi pagare ora diventa debito (al massimo ' + W().DEBT_MAX + ' a turno).' + warPrestigeText(r, player), { prov: homeId(player) });
    }
    function warPrestigeText(r, player) {
        const n = (r.prestigio || {})[player.id] || 0;
        return n ? ' ' + (n > 0 ? '+' : '−') + Math.abs(n) + ' prestigio.' : '';
    }

    // ULTIMATUM (regola dell'utente 2026-12-08): il capo aggredito ACCETTA la
    // guerra — da qui vale tutto come prima (quote, resa, pace bianca).
    function answerWar(player, warId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const w = warById(warId);
        if (!w || w.fine) return fail('Questa guerra è finita.');
        if (!sameId(w.dif, player.id)) return fail('Solo chi ha subito la dichiarazione deve rispondere.');
        if (!W().awaitingReply(w)) return fail('Hai già risposto a questa guerra.');
        acceptWar(w, player);
        const aggr = playerOf(w.aggr);
        turnLog(player, { az: 'guerra-accettata', contro: aggr ? aggr.name : '?' });
        E().refresh(); E().save();
        return done('Hai accettato la guerra di ' + (aggr ? aggr.name : '?') + ': in palio ci sono già ' +
            W().RANSOM + ' monete a testa, e il bottino cresce a ogni turno.', { prov: homeId(player) });
    }
    // Accettare: i RANSOM diventano il bottino di partenza della guerra.
    function acceptWar(w, player) {
        if (!W().awaitingReply(w)) return;
        w.risposta = R().turn();
        w.base = W().RANSOM;
        warNotifyMembers(w, { tipo: 'guerraAccettata', conNome: player.name }, player.id);
    }
    // ...oppure paga il RISCATTO e la chiude subito: vince l'aggressore, che
    // incassa la cifra (spartita col suo schieramento come un bottino). Quel che
    // manca diventa debito. `auto` = scaduto l'ultimatum, d'ufficio.
    function payWarRansom(w, auto) {
        const r = finishWar(w, 'A', { da: w.dif, importo: W().RANSOM, auto: !!auto });
        return r;
    }
    function ransomWar(player, warId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const w = warById(warId);
        if (!w || w.fine) return fail('Questa guerra è finita.');
        if (!sameId(w.dif, player.id)) return fail('Solo chi ha subito la dichiarazione può pagare il riscatto.');
        if (!W().awaitingReply(w)) return fail('Hai già accettato la guerra: ora puoi solo arrenderti o trattare la pace.');
        const aggr = playerOf(w.aggr);
        const r = payWarRansom(w, false);
        turnLog(player, { az: 'guerra-riscatto', a: aggr ? aggr.name : '?', n: W().RANSOM });
        E().refresh(); E().save();
        return done('Hai pagato ' + W().RANSOM + ' monete a ' + (aggr ? aggr.name : '?') + ': la guerra finisce qui. ' +
            'Quel che non avevi diventa debito (al massimo ' + W().DEBT_MAX + ' a turno).' + warPrestigeText(r, player), { prov: homeId(player) });
    }
    // Attaccare l'aggressore (o un suo alleato) vale come risposta.
    // INGRESSO IN GUERRA: il primo attacco (anche respinto, anche sbarco o
    // corpo di spedizione) di uno schierato contro il capo nemico o un suo
    // alleato in campo lo fa entrare da questo turno. Torna il testo da accodare.
    function warEntryByAttack(player, difRegno) {
        let testo = '';
        openWars().forEach(w => {
            const m = W().memberOf(w, player.id);
            if (!m || m.capo || m.ritiro != null || W().entered(m)) return;
            const n = W().memberOf(w, difRegno.id);
            if (!n || n.ritiro != null || n.lato !== W().other(m.lato)) return;
            m.entrato = R().turn();
            warNotifyMembers(w, { tipo: 'guerraEntrato', conNome: player.name,
                capoNome: nameOf(W().leaderOf(w, m.lato)) }, player.id);
            testo += ' Sei entrato in guerra al fianco di ' + nameOf(W().leaderOf(w, m.lato)) +
                ': da questo turno maturi ' + W().ALLY_QUOTA + ' monete a turno.';
        });
        return testo;
    }
    function warReplyByAttack(player, difRegno) {
        openWars().forEach(w => {
            if (!W().awaitingReply(w) || !sameId(w.dif, player.id)) return;
            if (W().sideOf(w, difRegno.id) !== 'A') return;
            acceptWar(w, player);
        });
    }
    // A fine turno del difensore: un turno d'attesa in più. Finiti i
    // REPLY_TURNS senza risposta, il riscatto si paga d'ufficio.
    function warUltimatumTick(player) {
        let pagate = 0;
        openWars().forEach(w => {
            if (!W().awaitingReply(w) || !sameId(w.dif, player.id)) return;
            w.attese = (w.attese || 0) + 1;
            if (w.attese >= W().REPLY_TURNS) { payWarRansom(w, true); pagate++; }
        });
        return pagate;
    }

    function whitePeace(player, warId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const w = warById(warId);
        if (!w || w.fine) return fail('Questa guerra è finita.');
        const m = W().memberOf(w, player.id);
        if (!m || !m.capo) return fail('Solo chi guida lo schieramento può trattare la pace.');
        if (sameId(w.dif, player.id) && W().awaitingReply(w)) acceptWar(w, player);   // trattare è rispondere
        if (!W().whitePeaceOpen(w, R().turn())) {
            return fail('La pace bianca si fa solo nei primi ' + W().WHITE_PEACE_TURNS + ' turni di guerra.');
        }
        const altroId = W().leaderOf(w, W().other(m.lato));
        if (w.paceDa != null && sameId(w.paceDa, altroId)) {
            finishWar(w, null);
            E().refresh(); E().save();
            return done('Pace bianca con ' + nameOf(altroId) + ': la guerra finisce, nessuno paga.', { prov: homeId(player) });
        }
        if (w.paceDa != null && sameId(w.paceDa, player.id)) return fail('Hai già proposto la pace: aspetta la risposta.');
        w.paceDa = player.id;
        const altro = playerOf(altroId);
        if (altro) pushPactNotice(altro, { tipo: 'guerraPaceProposta', conNome: player.name, guerra: w.id });
        E().refresh(); E().save();
        return done('Hai proposto la pace bianca a ' + nameOf(altroId) + '.', { prov: homeId(player) });
    }

    // PACE NEGOZIATA (regola dell'utente 2026-12-14): un capo propone, in
    // qualunque turno, la fine della guerra con una cifra pagata dal suo lato
    // (`pagaIo`) o dall'altro. L'altro capo accetta o rifiuta. Una proposta
    // nuova sostituisce la precedente. Record: w.trattato = {da, importo, pagaLato, turno}.
    function proposeTreaty(player, warId, importo, pagaIo) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const w = warById(warId);
        if (!w || w.fine) return fail('Questa guerra è finita.');
        const m = W().memberOf(w, player.id);
        if (!m || !m.capo) return fail('Solo chi guida lo schieramento può trattare la pace.');
        if (sameId(w.dif, player.id) && W().awaitingReply(w)) acceptWar(w, player);   // trattare è rispondere
        const pagaLato = pagaIo ? m.lato : W().other(m.lato);
        const max = W().treatyMax(w, pagaLato, R().turn());
        const cifra = Math.round(Number(importo));
        if (!(cifra > 0)) return fail('Indica quante monete: per chiudere senza pagare c’è la pace bianca, nei primi ' +
            W().WHITE_PEACE_TURNS + ' turni.');
        if (cifra > max) return fail('Al massimo ' + max + ' monete: è il bottino pieno maturato da quel lato.');
        const altroId = W().leaderOf(w, W().other(m.lato));
        w.trattato = { da: player.id, importo: cifra, pagaLato, turno: R().turn() };
        const altro = playerOf(altroId);
        if (altro) pushPactNotice(altro, { tipo: 'guerraTrattatoProposta', conNome: player.name, guerra: w.id,
            guerraNome: warName(w), importo: cifra, pagaLui: pagaIo });
        E().refresh(); E().save();
        return done('Hai proposto la pace a ' + nameOf(altroId) + ': ' + cifra + ' monete ' +
            (pagaIo ? 'pagate dal tuo schieramento' : 'pagate dal suo schieramento') + '. Ora decide lui.', { prov: homeId(player) });
    }
    function answerTreaty(player, warId, accetta) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const w = warById(warId);
        if (!w || w.fine) return fail('Questa guerra è finita.');
        const m = W().memberOf(w, player.id);
        if (!m || !m.capo) return fail('Solo chi guida lo schieramento può rispondere.');
        const t = w.trattato;
        if (!t || sameId(t.da, player.id)) return fail('Non c’è una proposta di pace da accettare.');
        const da = playerOf(t.da);
        if (!accetta) {
            w.trattato = null;
            w.trattatoRifiutato = { da: t.da, turno: R().turn() };
            if (da) pushPactNotice(da, { tipo: 'guerraTrattatoRifiutato', conNome: player.name, guerra: w.id,
                guerraNome: warName(w), importo: t.importo });
            E().refresh(); E().save();
            return done('Hai rifiutato la pace proposta da ' + nameOf(t.da) + ': la guerra continua.', { prov: homeId(player) });
        }
        // La cifra non può superare il bottino maturato ora (dopo un ritiro può scendere).
        const cifra = Math.min(t.importo, W().treatyMax(w, t.pagaLato, R().turn()));
        const r = finishWar(w, W().other(t.pagaLato), null, { importo: cifra });
        E().refresh(); E().save();
        const pago = t.pagaLato === m.lato;
        return done('Pace fatta con ' + nameOf(t.da) + ': ' + (pago ? 'il tuo schieramento paga ' : 'il tuo schieramento incassa ') +
            cifra + ' monete e la guerra finisce.' + (pago ? ' Quel che non avete in cassa diventa debito (al massimo ' +
            W().DEBT_MAX + ' a turno).' : '') + warPrestigeText(r, player), { prov: homeId(player) });
    }

    // Sussidio di guerra: monete a un membro attivo del proprio schieramento.
    function warSubsidy(player, warId, toId, amount) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const w = warById(warId);
        if (!w || w.fine) return fail('Questa guerra è finita.');
        const m = W().memberOf(w, player.id);
        if (!m || m.ritiro != null) return fail('Non sei schierato in questa guerra.');
        const dest = W().memberOf(w, toId);
        if (!dest || dest.ritiro != null || dest.lato !== m.lato || sameId(toId, player.id)) {
            return fail('Puoi finanziare solo un regno del tuo schieramento.');
        }
        const n = Math.floor(Number(amount));
        if (!(n > 0)) return fail('Indica quante monete mandare.');
        if (n > (player.monete || 0)) return fail('Hai solo ' + (player.monete || 0) + ' monete.');
        const altro = playerOf(toId);
        if (!altro) return fail('Regno sconosciuto.');
        player.monete -= n;
        altro.monete = (altro.monete || 0) + n;
        pushPactNotice(altro, { tipo: 'guerraSussidio', conNome: player.name, importo: n, guerra: w.id });
        turnLog(player, { az: 'sussidio', a: altro.name, n });
        E().refresh(); E().save();
        return done('Hai mandato ' + n + ' monete a ' + altro.name + ' per la guerra.', { prov: homeId(player) });
    }

    // Attaccare chi si è appena arreso (nel turno della resa o nei RESA_TURNS
    // successivi, regola dell'utente 2026-12-02) costa prestigio ai vincitori —
    // una volta per guerra.
    function warResaPenalty(player, difRegno) {
        const turno = R().turn();
        let testo = '';
        allWars().forEach(w => {
            if (!w.fine || w.fine.bianca || !w.fine.vince) return;
            if (w.fine.silenzio) return;   // riscatto d'ufficio: attaccarlo dopo è gratis
            if (w.fine.trattato) return;   // pace negoziata: non è una resa
            if (turno > w.fine.turno + W().RESA_TURNS) return;
            const mio = W().sideOf(w, player.id), suo = W().sideOf(w, difRegno.id);
            if (mio !== w.fine.vince || suo !== W().other(w.fine.vince)) return;
            if (!Array.isArray(w.fine.penalizzati)) w.fine.penalizzati = [];
            if (w.fine.penalizzati.some(id => sameId(id, player.id))) return;
            w.fine.penalizzati.push(player.id);
            player.puntiPrestigio = Math.max(0, (player.puntiPrestigio || 0) - W().RESA_PRESTIGE);
            testo = ' Hai colpito ' + difRegno.name + ' a meno di ' + (W().RESA_TURNS + 1) + ' turni dalla resa: −' + W().RESA_PRESTIGE + ' prestigio.';
        });
        return testo;
    }

    // A fine giro: si prelevano i debiti di guerra (al massimo DEBT_MAX a testa),
    // le guerre di un capo senza più province finiscono con la sua resa, e le
    // guerre concluse da più di un turno si archiviano.
    function tickWars() {
        const turno = R().turn();
        R().players().forEach(p => {
            const debiti = Array.isArray(p.debitiGuerra) ? p.debitiGuerra : [];
            if (!debiti.length) return;
            let budget = Math.max(0, Math.min(W().DEBT_MAX, p.monete || 0));
            debiti.forEach(d => {
                if (!(budget > 0)) return;
                const rata = Math.min(budget, d.resto);
                const cred = playerOf(d.verso);
                p.monete -= rata; budget -= rata; d.resto -= rata;
                if (cred) cred.monete = (cred.monete || 0) + rata;
            });
            p.debitiGuerra = debiti.filter(d => d.resto > 0);
        });
        openWars().forEach(w => {
            const a = playerOf(w.aggr), b = playerOf(w.dif);
            const aVivo = a && E().ownedPaths(a.name).length, bVivo = b && E().ownedPaths(b.name).length;
            if (!aVivo && bVivo) finishWar(w, 'B');
            else if (!bVivo && aVivo) finishWar(w, 'A');
            else if (!aVivo && !bVivo) finishWar(w, null);
        });
        R().players().forEach(p => {
            if (!Array.isArray(p.guerre)) return;
            // Le guerre finite restano finché vale la penale della resa.
            p.guerre = p.guerre.filter(w => !w.fine || w.fine.turno >= turno - W().RESA_TURNS);
        });
    }

    // CONSENSO ALL'ATTACCO (regola dell'utente): il PROPRIETARIO concede a un
    // partner di colpire una PROPRIA provincia senza che il patto si rompa. Vive
    // come un permesso una-tantum sul record di chi lo concede: [{chi, prov}].
    function consentIndex(owner, attackerId, provId) {
        const list = owner && owner.permessiAttacco;
        if (!Array.isArray(list)) return -1;
        return list.findIndex(x => String(x.chi) === String(attackerId) && String(x.prov) === String(provId));
    }
    function grantAttack(player, toId, provId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const altro = R().players().find(p => String(p.id) === String(toId));
        if (!altro) return fail('Regno sconosciuto.');
        if (!D().grantsNonAggression(player, altro)) {
            return fail('Non avete un patto di non aggressione: ' + altro.name + ' non ha bisogno del tuo consenso per attaccarti.');
        }
        const path = E().path(provId);
        if (!path || E().owner(path) !== player.name) return fail('Puoi concedere solo una tua provincia.');
        if (!Array.isArray(player.permessiAttacco)) player.permessiAttacco = [];
        if (consentIndex(player, altro.id, provId) < 0) {
            player.permessiAttacco.push({ chi: altro.id, prov: provId, turno: R().turn() });
        }
        pushPactNotice(altro, { tipo: 'consenso', prov: provId, conNome: player.name });
        E().refresh(); E().save();
        return done('Consenti a ' + altro.name + ' di attaccare ' + labelOf(provId) + ' senza rompere il patto.', { prov: provId });
    }

    // ============================================================
    // A COSA SERVE DAVVERO UN'ALLEANZA: CHIEDERE E MANDARE RINFORZI
    // (regola dell'utente: "nella meccanica dell'alleanza non si capisce cosa si
    // possa effettivamente fare oltre a concedere uno stato ad un altro regno").
    //
    // Il privilegio 'rinforzi' (che l'alleanza comprende, e che il patto omonimo
    // dà da solo) apriva finora una sola porta, e stretta: lo spostamento di FINE
    // turno verso un alleato confinante — uno per turno, in concorrenza con la
    // manovra propria. Due cose mancavano, e sono queste:
    //
    //   1. CHIEDERE. `askReinforcements` manda all'alleato una richiesta che dice
    //      DOVE servono gli uomini. È un messaggio, non un obbligo: vive come le
    //      proposte di patto (sul record di chi la riceve) e si spegne da sé
    //      quando i rinforzi arrivano o dopo HELP_TTL turni. Dove sta cedendo il
    //      fronte lo sa il difensore, non chi lo guarda da lontano.
    //   2. MANDARE, in FASE SPOSTA (regola dell'utente 2026-12-14). In fase
    //      d'attacco si attacca e basta. Il rinforzo a una provincia alleata
    //      confinante (o via nave) è uno spostamento Tipo A (`finalMove`, fino a
    //      3 da 5 uomini); il corpo di spedizione sul fronte dell'alleato è il
    //      Tipo B. Gli uomini del rinforzo DIVENTANO SUOI e non tornano.
    //
    // Chi riceve segna l'aiuto in `aiuti`, che Diplomacy.standing legge come il
    // fatto positivo più caro: sono uomini, non merce.
    // ============================================================
    const HELP_TTL = 5;          // una richiesta d'aiuto invecchia in mezzo ciclo
    const HELP_MAX = 12;
    function helpInbox(player) {
        if (!Array.isArray(player.richiesteAiuto)) player.richiesteAiuto = [];
        return player.richiesteAiuto;
    }
    // Le richieste che questo regno ha MANDATO: come tradeOutbox, si trovano
    // scorrendo le caselle altrui — una richiesta esiste in un posto solo.
    function helpOutbox(player) {
        const out = [];
        R().players().forEach(p => {
            if (String(p.id) === String(player.id)) return;
            helpInbox(p).forEach(h => {
                if (String(h.da) === String(player.id)) out.push(Object.assign({ a: p.id, aNome: p.name }, h));
            });
        });
        return out;
    }

    // "Mandami uomini QUI." Serve l'accesso militare (alleanza o patto dei
    // rinforzi) e una provincia PROPRIA: si chiede aiuto per casa propria.
    function askReinforcements(player, toId, provId) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const altro = R().players().find(p => String(p.id) === String(toId));
        if (!altro) return fail('Regno sconosciuto.');
        if (!D().allowsReinforce(player, altro)) {
            return fail('Con ' + altro.name + ' non hai un\'alleanza né un patto di rinforzi: ' +
                'nessuno dei due può marciare in aiuto dell\'altro.');
        }
        const path = E().path(provId);
        if (!path || E().owner(path) !== player.name) return fail('Puoi chiedere aiuto solo per una tua provincia.');
        const inbox = helpInbox(altro);
        if (inbox.some(h => String(h.da) === String(player.id) && String(h.prov) === String(provId))) {
            return fail('Hai già chiesto rinforzi a ' + altro.name + ' per ' + labelOf(provId) + '.');
        }
        inbox.push({
            id: newTradeId(), da: player.id, daNome: player.name,
            prov: provId, turno: R().turn()
        });
        while (inbox.length > HELP_MAX) inbox.shift();
        pushPactNotice(altro, { tipo: 'aiuto', prov: provId, conNome: player.name });
        E().refresh(); E().save();
        return done('Hai chiesto a ' + altro.name + ' rinforzi per ' + labelOf(provId) + '.', { prov: provId });
    }

    // Ritira una richiesta (o la spegne quando il fronte è passato).
    function cancelHelp(player, toId, provId) {
        const altro = R().players().find(p => String(p.id) === String(toId));
        if (!altro) return fail('Regno sconosciuto.');
        const inbox = helpInbox(altro);
        const i = inbox.findIndex(h => String(h.da) === String(player.id) && String(h.prov) === String(provId));
        if (i < 0) return fail('Questa richiesta non c\'è più.');
        inbox.splice(i, 1);
        E().refresh(); E().save();
        return done('Richiesta di rinforzi a ' + altro.name + ' ritirata.', { prov: provId });
    }

    // Le richieste vecchie si spengono a giro finito, come le carovane senza
    // risposta: un grido d'aiuto di mezzo secolo fa non è più una notizia.
    function expireHelpRequests() {
        const turno = R().turn();
        let scadute = 0;
        R().players().forEach(p => {
            const inbox = helpInbox(p);
            for (let i = inbox.length - 1; i >= 0; i--) {
                if (turno - (inbox[i].turno || 0) >= HELP_TTL) { inbox.splice(i, 1); scadute++; }
            }
        });
        return scadute;
    }

    // MARCIARE IN AIUTO in fase d'attacco: TOLTO (regola dell'utente 2026-12-14).
    // In fase d'attacco si attacca e basta; i rinforzi a un alleato si mandano
    // in fase sposta (finalMove: Tipo A se confinante o via nave; il corpo di
    // spedizione sul fronte dell'alleato è Tipo B). La funzione resta per chi la
    // chiama ancora (driver, vecchi client) e rifiuta sempre.
    function sendReinforcements(player) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        return fail('In fase d\'attacco si può solo attaccare: i rinforzi a un alleato si mandano nella fase di spostamento.');
    }

    // Il fatto diplomatico di un rinforzo ricevuto: chi riceve se lo segna
    // (Diplomacy.standing lo legge come il credito più caro) e lo scopre a
    // inizio turno con la pergamena; se l'aveva chiesto proprio lì, la
    // richiesta è esaudita.
    function recordHelp(player, altro, toId, n) {
        if (!Array.isArray(altro.aiuti)) altro.aiuti = [];
        altro.aiuti.push({ chi: player.name, prov: toId, uomini: n, turno: R().turn() });
        while (altro.aiuti.length > HELP_MAX * 2) altro.aiuti.shift();
        pushPactNotice(altro, { tipo: 'rinforzi', prov: toId, conNome: player.name, uomini: n });
        const inbox = helpInbox(player);
        for (let i = inbox.length - 1; i >= 0; i--) {
            if (String(inbox[i].da) === String(altro.id) && String(inbox[i].prov) === String(toId)) inbox.splice(i, 1);
        }
    }

    // Un'alleanza a tempo scaduta si scioglie da sé — GRATIS (niente prestigio):
    // gira a giro completato (endTurn), come expireTrades. Avvisa entrambi.
    function expirePacts() {
        const turno = R().turn();
        const visti = new Set();
        let scadute = 0;
        R().players().forEach(p => {
            pactsMut(p).slice().forEach(pact => {
                if (pact.scad == null || turno < pact.scad) return;
                const chiave = [String(p.id), String(pact.con), pact.tipo].sort().join('|');
                if (visti.has(chiave)) return;
                visti.add(chiave);
                const partner = R().players().find(x => String(x.id) === String(pact.con));
                if (partner) {
                    unbondPact(p, partner, pact.tipo);
                    pushPactNotice(p, { tipo: 'scaduto', patto: pact.tipo, conNome: partner.name });
                    pushPactNotice(partner, { tipo: 'scaduto', patto: pact.tipo, conNome: p.name });
                    // Senza più accesso militare, i corpi di spedizione rientrano.
                    noticeCorpsReturn(recallOrphanCorps(p, partner), pact.tipo, null);
                } else {
                    p.patti = pactsMut(p).filter(x => x !== pact);
                }
                scadute++;
            });
        });
        return scadute;
    }

    // Bersagli d'attacco validi: province adiacenti via terra non tue (§9).
    // `terreno`/`esponente` viaggiano col bersaglio: plancia e bot pronosticano
    // con lo stesso numero che poi userà la battaglia, senza rileggerlo da sé.
    // I DUE ATTACCHI (§9): sotto i 10 uomini per parte una battaglia si decide in
    // un colpo; sopra, il primo attacco è un esito intermedio e il successivo dalla
    // stessa provincia, in questa fase, decide. Il segno vive sul record di chi
    // attacca e vale solo per il turno in corso: al turno dopo il difensore si è
    // rinforzato ed è una battaglia nuova. `consenso` ricorda che il proprietario
    // aveva dato il permesso una-tantum, già consumato dal primo attacco.
    function firstChargeOf(player, fromId, toId) {
        const turno = R().turn();
        return (player.primiAttacchi || []).find(c =>
            c.from === fromId && c.to === toId && c.turno === turno) || null;
    }
    function dropFirstCharge(player, fromId, toId) {
        const turno = R().turn();
        player.primiAttacchi = (player.primiAttacchi || []).filter(c =>
            c.turno === turno && !(c.from === fromId && c.to === toId));
    }

    function attackTargets(player, provId) {
        const seen = new Set();
        const card = (p, viaMare, scafo) => {
        const difP = R().players().find(pl => pl.name === E().owner(p));
        // DIPLOMAZIA: se il bersaglio è di un partner di non aggressione, la
        // plancia deve saperlo per chiedere consenso/tradimento invece di
        // attaccare liscio. `alleanza` distingue il patto che costa prestigio.
        const pattoNonAgg = !!(difP && D().grantsNonAggression(player, difP));
        const primo = viaMare ? null : firstChargeOf(player, provId, p.id);
        return {
            id: p.id,
            label: R().provinceLabel(p),
            owner: E().owner(p) || 'Neutrale',
            // C'è già stato il primo attacco: il prossimo decide la battaglia.
            decisivo: !!primo,
            patto: pattoNonAgg,
            alleanza: !!(difP && D().areAllied(player, difP)),
            // ACCESSO MILITARE (§Diplomazia): su questa provincia si può marciare
            // in AIUTO invece che addosso. Viaggia col bersaglio come il terreno,
            // così la plancia offre il secondo bottone senza rifare il conto.
            // Regola dell'utente 2026-12-14: in fase d'attacco si attacca e basta,
            // niente marcia in aiuto — i rinforzi all'alleato si mandano in
            // fase sposta. Il campo resta (sempre falso) per la plancia.
            rinforzabile: false,
            consenso: pattoNonAgg && difP ? (consentIndex(difP, player.id, p.id) >= 0 || !!(primo && primo.consenso)) : false,
            troops: E().countPiece(p, 'soldato'),
            // Quanti di quei difensori sono di ventura (§5.3): viaggia col
            // bersaglio come il terreno, così plancia e bot pronosticano con lo
            // stesso numero che userà la battaglia.
            merc: E().merc(p),
            cav: E().cav(p),   // cavalieri del difensore: valgono 1 in difesa
            cann: E().cann(p), // cannoni del difensore: devastanti contro le mura
            fort: GR().defenceBonus(unitsOf([p])),
            // Il Generale del difensore: 2 uomini in più nel conto (GameRules.generalDefence).
            gen: GR().generalDefence(unitsOf([p])),
            terreno: terrainOf(p),
            esponente: terrainExp(p),
            // Come ci si arriva: via terra o con uno sbarco (§9.2). Chi sbarca
            // porta al massimo il carico dello scafo, non tutta la provincia.
            viaMare: !!viaMare,
            // `scafi` = TUTTI i tipi di scafo ancorati qui che ci arrivano: è
            // quello su cui la plancia filtra quando il giocatore ha scelto con
            // che nave partire. `scafo`/`carico` restano il più capiente, che è
            // il default quando nessuno sceglie (i bot).
            scafi: viaMare ? scafo.slice() : [],
            scafo: viaMare ? scafo[scafo.length - 1] : null,
            carico: viaMare ? E().shipCapacity(scafo[scafo.length - 1]) : null
        };
        };

        const out = [];
        E().landNeighbors(provId)
            .map(id => E().path(id))
            .filter(p => p && E().owner(p) !== player.name)
            .forEach(p => { seen.add(p.id); out.push(card(p, false, null)); });

        // Sbarchi: ogni scafo ancorato qui rende limitrofa ogni provincia
        // costiera dentro la sua portata (§9.2). A parità di bersaglio vince lo
        // scafo più capiente, che è quello che ci può portare più uomini.
        const from = E().path(provId);
        if (!from || E().owner(from) !== player.name) return out;
        const hulls = hullsOf(from);
        if (!hulls.length) return out;
        // Per ogni bersaglio, TUTTI i tipi di scafo che ci arrivano, ordinati per
        // capienza crescente: l'ultimo è il più capiente e fa da default.
        const best = new Map();
        hulls.forEach(h => {
            const r = E().shipRange(h.tipo);
            if (!(r > 0)) return;
            E().seaReach(provId, r).forEach(id => {
                if (seen.has(id)) return;   // già raggiungibile via terra
                let list = best.get(id);
                if (!list) { list = []; best.set(id, list); }
                if (list.indexOf(h.tipo) < 0) {
                    list.push(h.tipo);
                    list.sort((a, b) => E().shipCapacity(a) - E().shipCapacity(b));
                }
            });
        });
        best.forEach((tipi, id) => {
            const p = E().path(id);
            if (p && E().owner(p) !== player.name) out.push(card(p, true, tipi));
        });
        return out;
    }

    // Gli scafi con cui sbarcare (o rinforzare via nave): può armarne PIÙ dello stesso tipo per portare
    // più uomini in un solo assalto (regola dell'utente: si costruiscono due navi
    // proprio per imbarcare di più). Raggruppa gli scafi ancorati per tipo, conta
    // quanti ne arrivano a `toId` (tutti gli scafi di un tipo hanno la stessa
    // portata, quindi o arrivano tutti o nessuno) e sceglie il tipo MENO capiente
    // la cui flotta basta a caricare `engaged`. Restituisce { tipo, num, cap } —
    // `num` è quanti scafi salpano davvero (⌈engaged/cap⌉, mai più del necessario:
    // non parte una nave che non porta nessuno) — oppure null se nessuna flotta basta.
    function hullsForLanding(from, toId, engaged, voluto) {
        const byType = new Map();
        hullsOf(from).forEach(h => {
            if (voluto && h.tipo !== voluto) return;
            const r = E().shipRange(h.tipo);
            if (!(r > 0) || !E().seaReach(from.id, r).has(toId)) return;
            byType.set(h.tipo, (byType.get(h.tipo) || 0) + 1);
        });
        let pick = null;
        byType.forEach((count, tipo) => {
            const cap = E().shipCapacity(tipo);
            if (cap * count < engaged) return;           // la flotta di quel tipo non basta
            if (!pick || cap < pick.cap) {
                pick = { tipo, cap, num: Math.max(1, Math.ceil(engaged / cap)) };
            }
        });
        return pick;
    }

    // Attacco (§9): risolve con battle.js e applica l'esito alla mappa.
    // `scafoVoluto` (facoltativo): con che nave si parte, quando è il giocatore a
    // sceglierlo dalla plancia. Senza, il motore prende quella che basta.
    // L'esito di una battaglia applicato alla mappa. Lo chiamano sia l'attacco del
    // giocatore sia lo SBARCO di un editto (decree): la regola di conquista del §9
    // — il difensore perde le truppe, le COSTRUZIONI restano e cambiano soltanto
    // colore — deve vivere in un posto solo, o le due strade divergono al primo
    // ritocco. Non decide la ripartizione dei superstiti (`player.conquista`):
    // quella è dell'attacco via terra, e la sceglie chi chiama.
    // LA FEDE SEGUE LA SPADA (regola dell'utente): chi conquista converte. La
    // provincia presa — nemica o terra di nessuno che sia — prende la confessione
    // ESATTA del conquistatore, cioè la sua religione di stato (quella della sua
    // Capitale, §religione). Vale per ogni regno, non solo per i cristiani: la
    // mappa delle fedi si muove con i confini, in tutte le direzioni. Senza
    // Capitale non c'è religione di stato, quindi non c'è conversione — e non ce
    // n'è nemmeno per chi una fede propria non ce l'ha (l'Orda: assimila, non
    // converte — vedi imposedFaithOf, che è dove la fede del conquistatore si
    // legge una volta per tutte).
    // Sta dentro la regola di conquista perché valga ovunque si conquisti:
    // attacco via terra, sbarco, sbarco d'editto. Restituisce { da, a, label }
    // per chi deve raccontarlo, null se non c'è stata conversione.
    //
    // La fede del conquistatore si legge PRIMA di applicare la conquista: se la
    // provincia presa ospita la Capitale del difensore, quella resta in piedi
    // (le costruzioni non si radono) e cambia colore — cioè da quel momento
    // `stateReligionOf` potrebbe trovare LEI e leggere la fede del vinto.
    // Il passaggio di mano SENZA battaglia (un editto che assegna o consegna una
    // provincia). La regola della fede è la stessa della conquista — non può
    // esserci una porta di servizio da cui una provincia cambia padrone senza
    // cambiare fede: al giro dopo syncKingdomFaiths troverebbe una provincia
    // agganciata alla corona sbagliata, o non agganciata affatto. "nuovo" null =
    // torna terra di nessuno: si scioglie il vincolo e la provincia torna
    // soggetta agli scismi come ogni altra neutrale.
    // La fede del nuovo padrone si legge PRIMA del passaggio di mano (stesso
    // motivo di applyBattleOutcome): se la provincia che cambia mano ospita una
    // Capitale, un attimo dopo getCapitalPathFor troverebbe QUELLA e leggerebbe
    // la fede sbagliata.
    function handOver(nuovo, to, fede) {
        if (!nuovo) { E().setReligionLock(to, false); return null; }
        const conv = convertOnConquest(nuovo, to, fede);
        if (fede) E().setReligionLock(to, true);
        return conv;
    }

    // La fede che un regno IMPONE conquistando: la sua religione di stato — tranne
    // per chi non ne ha una propria (l'Orda, `senzaFede` in js/doctrines.js:
    // regola dell'utente, i Mongoli assimilano invece di convertire). Quello non
    // impone niente: la provincia presa tiene i suoi dèi, e siccome qui esce null
    // non le si mette nemmeno il VINCOLO di conquista (data-fede-conq) — che è un
    // aggancio alla fede della corona, e sarebbe una conversione differita, fatta
    // dal riallineamento del giro dopo invece che dalla spada.
    // È la sola porta da cui la fede di un conquistatore entra in una provincia:
    // attacco via terra, sbarco, sbarco d'editto, editto che assegna o consegna.
    // Da non confondere con Risiko.stateReligionOf, che dice quel che un regno
    // PROFESSA (per l'Orda: la fede assimilata dalle terre che tiene).
    function imposedFaithOf(winner) {
        if (!winner) return null;
        if (DC() && DC().faithless(winner)) return null;
        return R().stateReligionOf ? R().stateReligionOf(winner) : null;
    }

    function convertOnConquest(winner, to, fede) {
        if (typeof Religions === 'undefined' || !fede) return null;
        const prima = E().religion(to);
        if (prima === fede) return null;
        E().setReligion(to, fede);
        return { da: prima || null, a: fede, label: Religions.label(fede) };
    }

    // ---------- LA VENDETTA (rancore) ----------
    // Un regno non dimentica chi gli ha strappato una provincia che CONTAVA. Il
    // torto si registra qui — l'unico punto in cui una provincia cambia padrone —
    // sul record del regno DERUBATO, e il bot lo rilegge per tornare a bussare
    // dov'è stato colpito (js/bot.js, grudgeAgainst). Una provincia spoglia non
    // entra nel rancore: la vendetta è per il prezioso o lo strategico (regola
    // dell'utente), quindi il peso misura QUANTO brucia perderla.
    const GRUDGE_MAX = 8;
    function grudgeWorth(to) {
        if (E().countPiece(to, 'capitale') > 0) return 3;          // il torto massimo
        if (E().countPiece(to, 'citta') > 0 || E().countPiece(to, 'fortezza') > 0) return 2;
        if (R().resourceKeyOf && R().resourceKeyOf(to)) return 1;  // una risorsa collegabile
        return 0;
    }
    // Va chiamata PRIMA di cambiare proprietario/costruzioni: legge la provincia
    // com'era del difensore (una Capitale ancora Capitale, non già declassata).
    function recordGrudge(defender, to, aggressor) {
        if (!defender) return;                                     // nessuno da vendicare (neutrale)
        const peso = grudgeWorth(to);
        if (!peso) return;
        if (!Array.isArray(defender.rancore)) defender.rancore = [];
        defender.rancore = defender.rancore.filter(g => g.prov !== to.id);   // un rancore per provincia
        defender.rancore.push({ prov: to.id, chi: aggressor, peso, turno: R().turn() });
        while (defender.rancore.length > GRUDGE_MAX) defender.rancore.shift();
    }
    function clearGrudge(winner, provId) {
        if (winner && Array.isArray(winner.rancore) && winner.rancore.length) {
            winner.rancore = winner.rancore.filter(g => g.prov !== provId);  // ripresa: torto saldato
        }
    }

    // ---------- LE ARMI CHE HAI SUBITO (aggressioni) ----------
    // Il RANCORE è il registro dei BOT e tiene solo le prede grosse: una
    // provincia spoglia non muove la loro vendetta. La DIPLOMAZIA invece ha
    // bisogno di tutto (regola dell'utente: "se ci sono stati tentativi di
    // attacchi, invasioni o conquiste passate"), perché un attacco RESPINTO non
    // toglie niente dalla mappa ma cambia per sempre come guardi quel vicino.
    // Quindi due registri, e non uno solo allargato: hanno due lettori diversi e
    // due criteri diversi. Questo vive sul record di chi l'ha SUBITO, come il
    // rancore, e lo legge Diplomacy.standing.
    const AGGRO_MAX = 24;
    function recordAggression(defender, to, aggressorName, esito) {
        if (!defender) return;                                   // neutrale: non ha memoria
        if (!Array.isArray(defender.aggressioni)) defender.aggressioni = [];
        defender.aggressioni.push({
            chi: aggressorName, prov: to.id, esito,
            peso: grudgeWorth(to), turno: R().turn()
        });
        while (defender.aggressioni.length > AGGRO_MAX) defender.aggressioni.shift();
    }

    // `mercIn` = quanti dei superstiti che entrano nella provincia presa sono di
    // ventura (§5.3). La ventura del difensore la si legge qui: se perde tutto
    // sparisce con lui, se regge perde i suoi caduti per primi.
    // `mercIn` può essere anche il GRUPPO dei superstiti { n, merc, cav }: così
    // entrano nella provincia presa anche i cavalieri sopravvissuti.
    // Tutto il tesoro del vinto (monete + scorte) passa al vincitore.
    // Restituisce { monete, scorte } con quanto è passato, o null se non c'era nulla.
    function seizeTreasury(winner, loser) {
        const monete = Math.max(0, Math.floor(loser.monete || 0));
        const scorte = {};
        let qualcosa = monete > 0;
        if (!winner.scorte) winner.scorte = GR().emptyScorte();
        Object.keys(loser.scorte || {}).forEach(k => {
            const n = Math.max(0, Math.floor(loser.scorte[k] || 0));
            if (!n) return;
            scorte[k] = n;
            winner.scorte[k] = (winner.scorte[k] || 0) + n;
            qualcosa = true;
        });
        if (!qualcosa) return null;
        winner.monete = (winner.monete || 0) + monete;
        loser.monete = 0;
        loser.scorte = GR().emptyScorte();
        return { monete, scorte };
    }
    function treasuryText(t) {
        if (!t) return '';
        const parti = [];
        if (t.monete) parti.push(t.monete + ' monete');
        Object.keys(t.scorte || {}).forEach(k => parti.push(t.scorte[k] + ' ' + k));
        return parti.join(', ');
    }
    // Testo comune dei rapporti di conquista: tesoro della Capitale ed eliminazione.
    function conquestExtrasText(res) {
        let s = '';
        if (res.tesoro) s += ' Il tesoro della Capitale è tuo: ' + treasuryText(res.tesoro) + '.';
        if (res.eliminato) s += ' ' + res.eliminato + ' non ha più province ed esce dal gioco.';
        if (res.nuovaCapitale) s += ' ' + res.nuovaCapitale.regno + ' sposta la Capitale a ' + res.nuovaCapitale.nome + '.';
        return s;
    }

    // Toglie un regno senza più province dal giro dei turni. Il record resta
    // (prestigio, registro, storia), segnato con `eliminato`. Se tocca a lui
    // proprio adesso, endTurn usa `eliminato.posto` per passare al seguente.
    function eliminateKingdom(loser, winner) {
        if (loser.eliminato) return;
        const ord = R().ordine();
        const i = ord.indexOf(loser.id);
        loser.eliminato = { turno: R().turn(), da: winner ? winner.name : null, posto: i };
        loser.conquista = null; loser.capitalePresa = null;
        if (i < 0) return;
        ord.splice(i, 1);
        let primo = R().primoDelGiro();
        if (i < primo) primo--;
        if (primo >= ord.length) primo = 0;
        R().setTurnState(R().turnoDi(), ord, primo);
    }

    function applyBattleOutcome(winner, to, res, defTroops, mercIn) {
        const fedeVincitore = imposedFaithOf(winner);
        const inGroup = (mercIn && typeof mercIn === 'object') ? mercIn : { merc: mercIn || 0, cav: 0, cann: 0 };
        // CONQUISTA DI UNA CAPITALE NEMICA (§Capitale): si legge PRIMA delle
        // mutazioni, quando `to` è ancora del difensore, se la provincia presa
        // ospita una Capitale e se il vincitore ne ha già una propria altrove.
        const hadEnemyCapital = res.attackerWins && E().countPiece(to, 'capitale') > 0;
        const hadEnemyCity = res.attackerWins && E().countPiece(to, 'citta') > 0;
        const ownCapBefore = hadEnemyCapital ? R().getCapitalPathFor(winner) : null;
        if (res.attackerWins) {
            E().addPiece(to, 'soldato', -defTroops);
            const defender = R().players().find(p => p.name === E().owner(to));
            // Il torto si segna col difensore ancora proprietario (la Capitale non
            // è ancora declassata), e riprendendosi la provincia il vecchio
            // rancore del vincitore per quella terra si spegne.
            recordGrudge(defender, to, winner.name);
            // AVVISO DI CONQUISTA SUBITA: chi perde una provincia deve saperlo,
            // anche se l'attacco è arrivato nel turno di un altro (o di un bot) e
            // lui non c'era. Resta in coda sul suo record finché la plancia non
            // la mostra in 📣 Aggiornamenti e il giocatore non la spunta.
            // Si scrive qui, nell'unica porta della conquista, quindi vale per
            // terra, sbarco, spedizione ed editto. I bot non leggono: niente coda.
            let avviso = null;
            if (defender && !defender.bot) {
                if (!Array.isArray(defender.conquisteSubite)) defender.conquisteSubite = [];
                avviso = {
                    letto: false, turno: R().turn(), da: winner.name,
                    prov: to.id, nome: R().provinceLabel(to),
                    capitale: hadEnemyCapital, difensori: defTroops
                };
                defender.conquisteSubite.push(avviso);
                while (defender.conquisteSubite.length > 20) defender.conquisteSubite.shift();
            }
            // IL TESORO DELLA CAPITALE (regola dell'utente): chi prende la
            // Capitale nemica incassa TUTTO il tesoro del vinto — monete e scorte.
            // Il tetto del magazzino si applica a fine turno, come sempre.
            if (hadEnemyCapital && defender) {
                const tesoro = seizeTreasury(winner, defender);
                if (tesoro) { res.tesoro = tesoro; if (avviso) avviso.tesoro = tesoro; }
            }
            clearGrudge(winner, to.id);
            if (defender && defender.temporanei) delete defender.temporanei[to.id];
            E().setOwner(to, winner.name);
            // ELIMINAZIONE (§10, regola dell'utente): un regno resta in gioco
            // finché ha province. Persa l'ultima, esce dal giro dei turni.
            if (defender && !R().ownedPaths(defender.name).length) {
                eliminateKingdom(defender, winner);
                res.eliminato = defender.name;
                if (avviso) avviso.eliminato = true;
            }
            // La Capitale persa ha subito un'erede: la Città del vinto con più uomini.
            if (hadEnemyCapital && defender) {
                const perso = loseCapitalPrestige(defender);
                if (avviso && perso) avviso.prestigioPerso = perso;
            }
            if (hadEnemyCapital && defender && !res.eliminato) {
                const erede = succeedCapital(defender);
                if (erede) {
                    res.nuovaCapitale = { regno: defender.name, prov: erede.id, nome: R().provinceLabel(erede) };
                    if (avviso) avviso.nuovaCapitale = R().provinceLabel(erede);
                }
            }
            pruneDeadRoutes();   // un Mercato di capolinea caduto scioglie la sua rotta
            E().addPiece(to, 'soldato', res.attackerSurvivors);
            // La ventura della provincia adesso è solo quella arrivata: quella del
            // difensore è caduta con lui, e i suoi contratti non passano di mano.
            E().setMerc(to, Math.max(0, inGroup.merc || 0));
            // Idem per la cavalleria: restano solo i cavalieri arrivati vivi.
            E().setCav(to, Math.max(0, inGroup.cav || 0));
            // ...e per i cannoni (regola dell'utente 2026-12-11): stessa idea.
            E().setCann(to, Math.max(0, inGroup.cann || 0));
            // Il GENERALE del vinto cade con la sua provincia: ora che si muove
            // con le truppe è un comandante, non un edificio da ereditare.
            const genVinto = E().countPiece(to, 'generale');
            if (genVinto > 0) E().addPiece(to, 'generale', -genVinto);
            E().setArmyColor(to, winner.color);
            pruneRoadsTouching(to.id);
            const conv = convertOnConquest(winner, to, fedeVincitore);
            // La provincia è ora del vincitore: la sua fede resta quella del regno
            // anche dopo gli scismi futuri (§la fede segue la spada). Vale su OGNI
            // conquista, pure quando la fede non cambia (già dello stesso credo):
            // il vincolo protegge comunque dallo scisma. Se il vincitore non ha
            // religione di stato non c'è fede da fissare.
            if (fedeVincitore) E().setReligionLock(to, true);
            // Se il vincitore aveva già una Capitale, la presa NON può restare una
            // seconda Capitale (getCapitalPathFor ne vuole una sola): default sicuro
            // = declassata a Città, e si offre al giocatore (non ai bot) la
            // promozione opzionale a Capitale ufficiale. Se il vincitore non ne
            // aveva, la presa resta la sua prima Capitale: adozione automatica.
            if (hadEnemyCapital && ownCapBefore) {
                E().addPiece(to, 'capitale', -E().countPiece(to, 'capitale'));
                E().addPiece(to, 'citta', 1);
                E().redrawProvince(to);
                if (!winner.bot) winner.capitalePresa = { toId: to.id };
            }
            // MODELLO CITTÀ: la città cambia corona. Il vinto ne perde la voce; per
            // il vincitore è una conquista (Fedeltà 1 per 2 turni, poi la base).
            if (cityModelOn()) {
                if (defender && defender.citta) delete defender.citta[to.id];
                if (E().countPiece(to, 'citta') > 0) freshCityState(winner, to.id, { conquistata: R().turn() });
            }
            // PRESTIGIO (§10, regola dell'utente 2026-12-02): prendere una
            // Capitale nemica vale +2, una Città nemica +1 — sia che la Capitale
            // venga adottata sia che venga declassata. Solo dai regni: le terre
            // di nessuno non hanno Città da strappare a qualcuno.
            const presaPrestigio = !defender ? 0
                : hadEnemyCapital ? GR().PRESTIGE_CAPITAL
                : hadEnemyCity ? GR().PRESTIGE_CITY : 0;
            if (presaPrestigio) {
                winner.puntiPrestigio = (winner.puntiPrestigio || 0) + presaPrestigio;
                res.prestigio = presaPrestigio;
            }
            // IL BOTTINO (regola dell'utente): ogni provincia presa paga subito
            // GameRules.CONQUEST_BOUNTY monete. Sta qui, nell'unico punto della
            // regola di conquista, così vale per l'attacco di terra, lo sbarco,
            // l'approdo di una spedizione e lo sbarco d'editto senza quattro
            // copie — e i bot lo incassano senza un ramo apposta. L'importo si
            // appende al risultato della battaglia (`res`), che i chiamanti già
            // portano in giro: è così che il rapporto può dirlo al giocatore.
            // IN GUERRA (2026-12-25) la provincia tolta al nemico paga WAR_BOUNTY
            // e conta per la vittoria piena.
            const guerre = defender && W() ? openWars().filter(w => W().opposedInWar(w, winner.id, defender.id)) : [];
            guerre.forEach(w => {
                const lato = W().sideOf(w, winner.id);
                w.prese = W().takesOf(w, R().players());
                if (!w.prese[lato].includes(to.id)) w.prese[lato].push(to.id);
                warTakeNotice(w, winner, defender);
            });
            const bottino = guerre.some(w => W().takesInWar(w, winner.id, defender.id)) ? W().WAR_BOUNTY : (GR().CONQUEST_BOUNTY || 0);
            if (bottino > 0) {
                winner.monete = (winner.monete || 0) + bottino;
                res.bottino = bottino;
            }
            return conv;
        }
        const caduti = defTroops - res.defenderSurvivors;
        loseFromPath(to, caduti);   // i mercenari cadono per primi, poi fanti e cavalieri
        return null;
    }

    // `conGenerale` (regola dell'utente 2026-12-02): il Generale della provincia di
    // partenza guida l'assalto. Vale GENERAL_VALUE uomini in battaglia (come in
    // difesa) e cade per ULTIMO: muore solo se non resta nessun superstite.
    // Vinta la provincia avanza con le truppe; respinto, rientra con loro.
    function attack(player, fromId, toId, engaged, rng, scafoVoluto, tradimento, conGenerale) {
        const turnErr = requirePhase(player, 'attacca'); if (turnErr) return turnErr;
        const from = E().path(fromId), to = E().path(toId);
        if (!from || !to) return fail('Provincia sconosciuta.');
        if (E().owner(from) !== player.name) return fail('Puoi attaccare solo da una tua provincia.');
        if (E().owner(to) === player.name) return fail('Non puoi attaccare te stesso.');
        conGenerale = !!conGenerale;
        if (conGenerale && !(E().countPiece(from, 'generale') > 0)) {
            return fail('In ' + R().provinceLabel(from) + " non c'è un Generale da mandare all'assalto.");
        }
        const genA = conGenerale ? GR().GENERAL_VALUE : 0;
        // NON AGGRESSIONE (§Diplomazia): con chi hai un patto di non aggressione
        // (alleanza, alleanza a tempo o non belligeranza) non ci si attacca —
        // salvo tre vie: il suo CONSENSO a colpire QUESTA provincia (permesso
        // una-tantum, non rompe il patto), oppure TRADIRE apposta (rompe TUTTI i
        // patti con lui; se c'era un'alleanza costa −2 prestigio). Senza consenso
        // né flag l'attacco si rifiuta, così non parte per sbaglio. Vale anche
        // per i bot: chiamano attack senza flag, quindi restano fedeli finché
        // bot.js non decide apposta di tradire.
        const difRegno = R().players().find(p => p.name === E().owner(to));
        const pattoNonAgg = !!(difRegno && D().grantsNonAggression(player, difRegno));
        // Il primo attacco di questa battaglia, se c'è già stato (§9): il prossimo
        // decide, e il consenso speso allora vale anche per lui.
        const primoFatto = firstChargeOf(player, fromId, toId);
        const consensoSpeso = !!(primoFatto && primoFatto.consenso);
        const consenso = pattoNonAgg && difRegno ? (consentIndex(difRegno, player.id, toId) >= 0 || consensoSpeso) : false;
        if (pattoNonAgg && !consenso && !tradimento) {
            return fail('Hai un patto con ' + difRegno.name + ': serve il suo consenso per colpire ' +
                R().provinceLabel(to) + ', oppure devi tradire (rompe il patto' +
                (D().areAllied(player, difRegno) ? ', −' + D().BREAK_PRESTIGE + ' prestigio' : '') + ').');
        }
        // ATTACCO DI TERRA o SBARCO (§9.2). Se le due province non confinano, si
        // cerca uno scafo che copra la distanza: è lui a rendere `to` limitrofa.
        const viaMare = !E().areLandAdjacent(fromId, toId);
        let scafo = null;
        if (viaMare) {
            const raggiungibile = hullsOf(from).some(h => {
                if (scafoVoluto && h.tipo !== scafoVoluto) return false;
                const r = E().shipRange(h.tipo);
                return r > 0 && E().seaReach(fromId, r).has(toId);
            });
            if (!raggiungibile) {
                return fail('Le due province non confinano via terra e nessuna tua nave arriva fin lì.');
            }
        }

        // Parte al massimo tutto meno il presidio: la provincia di partenza non
        // resta mai vuota, nemmeno se l'attacco riesce.
        const partenti = spare(from);
        const ordA = troopOrder(engaged);
        engaged = ordA.n;
        if (!(engaged > 0)) return fail('Indica quante truppe impegnare.');
        const ordErrA = orderFail(from, ordA); if (ordErrA) return ordErrA;
        if (!partenti) return garrisonFail(from);
        if (engaged > partenti) {
            return fail('Da ' + R().provinceLabel(from) + ' possono partire al massimo ' + partenti +
                (partenti === 1 ? ' soldato' : ' soldati') + ': uno resta sempre a presidiare.');
        }

        // Lo sbarco ha un secondo tetto: il CARICO della FLOTTA (§9.2). Con più
        // scafi dello stesso tipo si imbarca di più — è questo, più del raggio, a
        // impedire di rovesciare un'armata oltremare in un turno. `scafo` diventa
        // { tipo, cap, num }: quanti scafi salpano davvero.
        if (viaMare) {
            scafo = hullsForLanding(from, toId, engaged, scafoVoluto);
            if (!scafo) {
                // Capienza massima disponibile: la flotta più capiente di un tipo
                // solo che arriva fin lì (nº scafi × carico).
                const perTipo = new Map();
                hullsOf(from)
                    .filter(h => (!scafoVoluto || h.tipo === scafoVoluto))
                    .filter(h => { const r = E().shipRange(h.tipo); return r > 0 && E().seaReach(fromId, r).has(toId); })
                    .forEach(h => perTipo.set(h.tipo, (perTipo.get(h.tipo) || 0) + 1));
                let capienza = 0;
                perTipo.forEach((n, tipo) => { capienza = Math.max(capienza, n * E().shipCapacity(tipo)); });
                return fail('Nessuna flotta può portare ' + engaged + ' uomini fin lì: al massimo ' +
                    capienza + ' per sbarco.');
            }
        }

        // DIFESA COMBINATA (§Diplomazia): i corpi di spedizione parcheggiati su
        // `to` difendono INSIEME alla guarnigione dell'ospite, come un solo stack.
        // Si sommano ai difensori — soldati, ventura e cavalieri — e il terreno e
        // le mura (dell'ospite) contano una volta sola. Senza corpi i totali sono
        // zero e tutto il percorso resta identico a prima.
        const corpiQui = corpsOn(toId, player);
        const corpSold = corpiQui.reduce((s, c) => s + (c.corpo.soldati || 0), 0);
        const corpMerc = corpiQui.reduce((s, c) => s + (c.corpo.merc || 0), 0);
        const corpCav  = corpiQui.reduce((s, c) => s + (c.corpo.cav || 0), 0);
        const corpCann = corpiQui.reduce((s, c) => s + (c.corpo.cann || 0), 0);
        const hostTroops = E().countPiece(to, 'soldato');
        const defTroops = hostTroops + corpSold;
        const fort = GR().defenceBonus(unitsOf([to]));
        const difensore = E().owner(to) || 'Neutrale';
        const fromLabel = R().provinceLabel(from), toLabel = R().provinceLabel(to);
        // Si combatte in casa del difensore: il terreno è il suo (§9).
        const terreno = terrainOf(to);
        // VENTURA (§5.3): parte la quota proporzionale della provincia, e il
        // difensore mette in campo la sua. Si contano PRIMA di muovere i soldati.
        // CAVALIERI: partono per primi; quelli del difensore valgono 1 in casa.
        const gruppo = groupLeaving(from, engaged, ordA.cav, ordA.cann);
        const mercImp = gruppo.merc, cavImp = gruppo.cav, cannImp = gruppo.cann;
        const mercDif = E().merc(to) + corpMerc, cavDif = E().cav(to) + corpCav, cannDif = E().cann(to) + corpCann;
        // I DUE ATTACCHI (§9): via terra, con più di 10 uomini per parte, il primo è
        // un esito intermedio. Uno sbarco non si può fermare a metà (§9.2), quindi
        // li fa tutti e due di seguito.
        const intermedio = !viaMare && !primoFatto && RisikoBattle.needsTwoCharges(engaged, defTroops);
        const combatti = intermedio ? RisikoBattle.firstCharge
            : viaMare ? RisikoBattle.resolveFullBattle : RisikoBattle.resolveBattle;
        const res = combatti(engaged, defTroops, fort, rng, terrainExp(to),
            mercImp, mercDif, cavImp, cavDif, terreno, GR().generalDefence(unitsOf([to])), genA,
            cannImp, cannDif);
        if (!res) return fail('Nessuna battaglia possibile.');

        // IL PATTO si scioglie QUI, non prima: solo ora l'attacco è certo (tutto
        // validato, battaglia risolta). Col CONSENSO del proprietario si consuma
        // il permesso una-tantum e il patto resta; senza, è un TRADIMENTO che
        // rompe ogni patto col difensore (−2 prestigio se c'era un'alleanza) e
        // avvisa il tradito. Il save di questa attack in coda copre tutto (silent).
        let consensoUsato = consensoSpeso;
        let corpiDaRientrare = false;
        if (pattoNonAgg && difRegno) {
            const ci = consentIndex(difRegno, player.id, toId);
            if (ci >= 0) { difRegno.permessiAttacco.splice(ci, 1); consensoUsato = true; }
            else if (!consensoSpeso) {
                breakPact(player, difRegno.id, null, { tradimento: true, silent: true, corpiDopo: true });
                corpiDaRientrare = true;
            }
        }

        // L'ATTO DI GUERRA SI REGISTRA COMUNQUE VADA (§Diplomazia): la provincia
        // si legge ora, ancora del difensore e con le sue costruzioni in piedi,
        // così `peso` dice quanto valeva davvero. Vinto o respinto, il vicino se
        // lo ricorda — è la differenza fra il rancore (che vuole le prede grosse,
        // per i bot) e il rapporto diplomatico (che conta ogni colpo portato).
        // I due attacchi sono UNA battaglia: il secondo sostituisce la voce del primo.
        if (primoFatto && difRegno && Array.isArray(difRegno.aggressioni)) {
            const turno = R().turn();
            const vecchia = difRegno.aggressioni.map(a => a.chi === player.name && a.prov === toId && a.turno === turno)
                .lastIndexOf(true);
            if (vecchia >= 0) difRegno.aggressioni.splice(vecchia, 1);
        }
        recordAggression(difRegno, to, player.name, res.attackerWins ? 'presa' : 'respinto');

        // Il segno del primo attacco: si mette ora e si toglie appena la battaglia è
        // decisa. Dopo un secondo attacco respinto, un nuovo attacco ricomincia.
        dropFirstCharge(player, fromId, toId);
        if (intermedio) {
            player.primiAttacchi.push({ from: fromId, to: toId, turno: R().turn(), consenso: consensoUsato });
        }

        // Le truppe impegnate lasciano comunque la provincia di partenza.
        takeGroup(from, gruppo);
        consumePlaced(player, fromId, engaged);

        // Chi cade è di ventura per primo: dei mercenari partiti arrivano a
        // destinazione solo quelli che avanzano dopo le perdite del vincitore, e
        // fanti e cavalieri cadono in proporzione (GameRules.casualtySplit).
        // Se l'attacco fallisce non arriva nessuno — sono morti tutti con gli altri.
        const arrivati = res.attackerWins ? survivorsOf(gruppo, res.losses) : null;
        const mercArrivati = arrivati ? arrivati.merc : 0;

        // LO SBARCO È LA NAVE STESSA (§9.2): gli scafi imbarcati lasciano la loro
        // provincia e approdano in quella attaccata, comunque vada. Non si torna
        // indietro — o si conquista, o si perdono uomini E navi. Chi possiede la
        // provincia possiede le navi che ci stanno: se l'assalto fallisce gli scafi
        // sono già sulla spiaggia del difensore, e diventano suoi senza dirlo.
        // TUTTI gli scafi che hanno portato uomini condividono la sorte: sbarcare
        // con due navi e perdere le perde entrambe (non ne resta una in porto).
        if (viaMare && scafo) {
            for (let i = 0; i < scafo.num; i++) {
                E().removeShip(from, scafo.tipo);
                E().addShip(to, scafo.tipo, 0);
            }
        }

        let msg;
        let conversione = null;
        // RITIRATA (§9): in una disfatta di TERRA i superstiti non muoiono più
        // tutti — ripiegano sulla provincia di partenza, mercenari compresi (le
        // perdite hanno colpito prima la ventura). Lo sbarco resta totale (§9.2):
        // chi non conquista la spiaggia è perduto con la nave, niente ritorno.
        const superstitiRitorno = (!res.attackerWins && !viaMare) ? res.attackerSurvivors : 0;
        const ritorno = superstitiRitorno > 0 ? survivorsOf(gruppo, engaged - superstitiRitorno) : null;
        // Se la provincia CADE, i corpi di spedizione cadono con lei: nessun
        // superstite (modello a difesa combinata). Se REGGE, le perdite si
        // ripartiscono in proporzione fra guarnigione e corpi. applyBattleOutcome
        // tocca solo la guarnigione dell'ospite (hostTroops), mai i corpi.
        if (res.attackerWins) {
            corpiQui.forEach(c => removeCorps(c.owner, c.corpo.id));
            conversione = applyBattleOutcome(player, to, res, hostTroops, arrivati);
            // CONQUISTA VIA NAVE (§10, richiesta dell'utente): uno sbarco vinto
            // conta come conquista navale, cumulativa nella partita — la leggono i
            // template `conquisteNavali` (Polonia C3, Mori C5).
            if (viaMare) player.conquisteNavali = (player.conquisteNavali || 0) + 1;

            // I superstiti entrano tutti nella provincia presa, ma la ripartizione
            // vera la decide il giocatore in fase di conquista (resolveConquest):
            // finché `player.conquista` è aperta nessun'altra azione passa. Con un
            // solo superstite non c'è niente da scegliere e si chiude subito.
            //
            // LO SBARCO È TOTALE (§9.2): chi scende dalla nave resta a terra, non
            // esiste il drappello che si reimbarca a fine battaglia. Chi vuole
            // riportare indietro degli uomini lo fa con lo spostamento di fine
            // turno, usando la nave come mezzo di trasporto — che è una scelta
            // successiva e visibile, non un ripensamento dentro l'assalto.
            player.conquista = (!viaMare && res.attackerSurvivors > 1)
                ? { fromId, toId, superstiti: res.attackerSurvivors }
                : null;

            msg = (viaMare ? 'Sbarco riuscito a ' : 'Conquistata ') + R().provinceLabel(to) + ': ' +
                res.attackerSurvivors + (res.attackerSurvivors === 1 ? ' superstite' : ' superstiti') +
                ' (' + res.losses + ' caduti). Le costruzioni restano, ora sono tue.' +
                (res.bottino ? ' Il bottino frutta ' + res.bottino + ' monete.' : '') + conquestExtrasText(res) +
                (viaMare ? (scafo.num > 1
                    ? ' Le ' + scafo.num + ' navi sono ora ancorate lì: la prossima portata si misura da quella costa.'
                    : ' La nave è ora ancorata lì: la prossima portata si misura da quella costa.') : '') +
                (conversione ? ' La provincia si converte alla tua fede: ' + conversione.label + '.' : '');
        } else {
            if (corpiQui.length) {
                // La guarnigione dell'ospite e i corpi spartiscono le perdite.
                splitDefenderLosses(to, corpiQui, hostTroops, corpSold, defTroops - res.defenderSurvivors);
            } else {
                applyBattleOutcome(player, to, res, defTroops, 0);
            }
            if (ritorno) putGroup(from, ritorno);
            const caduti = engaged - superstitiRitorno;
            msg = intermedio
                ? (res.vittoria ? 'Vittoria' : 'Sconfitta') + ' nel primo attacco a ' + toLabel + ': ' +
                  caduti + (caduti === 1 ? ' caduto tuo, ' : ' caduti tuoi, ') +
                  res.lossD + (res.lossD === 1 ? ' suo' : ' suoi') + '. Al difensore restano ' +
                  res.defenderSurvivors + ' uomini. Attacca di nuovo per decidere la battaglia, o fermati qui.'
                : superstitiRitorno > 0
                ? R().provinceLabel(to) + ' ha retto: ' + superstitiRitorno +
                  (superstitiRitorno === 1 ? ' superstite ripiega' : ' superstiti ripiegano') +
                  ' su ' + R().provinceLabel(from) + ' (' + caduti +
                  (caduti === 1 ? ' caduto' : ' caduti') + '), al difensore restano ' +
                  res.defenderSurvivors + '.'
                : R().provinceLabel(to) + ' ha retto: le ' + engaged +
                  ' truppe impegnate sono perdute' + (viaMare ? (scafo.num > 1 ? ' con le navi' : ' con la nave') : '') +
                  ', al difensore restano ' + res.defenderSurvivors + '.';
            if (viaMare) {
                msg += scafo.num > 1
                    ? ' Le ' + scafo.num + ' navi sono finite in mano al difensore.'
                    : ' La ' + (scafo.tipo === 'vascello' ? 'nave da guerra' : 'nave') +
                      ' è finita in mano al difensore.';
            }
        }

        // IL GENERALE ALL'ASSALTO: ultimo a cadere. Vinta la provincia avanza coi
        // superstiti (quello del vinto è già caduto in applyBattleOutcome);
        // respinto rientra con loro; muore solo se non torna nessuno (rotta
        // totale o sbarco fallito). Il primo attacco lascia sempre superstiti.
        let generale = null;
        if (conGenerale) {
            if (res.attackerWins) {
                E().addPiece(from, 'generale', -1);
                E().addPiece(to, 'generale', 1);
                generale = 'avanza';
                msg += ' Il Generale entra nella provincia con le truppe.';
            } else if (!intermedio && (viaMare || superstitiRitorno <= 0)) {
                E().addPiece(from, 'generale', -1);
                generale = 'caduto';
                msg += " Il Generale è caduto con l'ultimo dei suoi uomini.";
            } else {
                generale = 'rientra';
                if (!intermedio) msg += ' Il Generale rientra con i superstiti.';
            }
        }

        // CORPI DI SPEDIZIONE a battaglia applicata: quelli rimasti senza patto
        // per il tradimento rientrano ORA (non prima, o finivano nel conto della
        // provincia contesa); e un tuo corpo ospitato nella provincia appena
        // presa torna fra i tuoi — è suolo tuo, non più una spedizione.
        let rientri = corpiDaRientrare ? recallOrphanCorps(player, difRegno) : [];
        if (res.attackerWins) rientri = rientri.concat(homeCorps(player, c => c.prov === toId));
        noticeCorpsReturn(rientri, null, player);
        msg += corpsReturnText(rientri, player);
        // GUERRA DICHIARATA: colpire chi si è appena arreso costa prestigio.
        if (difRegno) { msg += warResaPenalty(player, difRegno); warReplyByAttack(player, difRegno); msg += warEntryByAttack(player, difRegno); }

        E().redrawProvince(from);
        E().redrawProvince(to);
        E().redrawRoads();
        E().refresh();
        E().save();

        // Il conto dei caduti in chiaro: la UI non deve ricavarlo da sé.
        // Vince l'attaccante → il difensore perde tutto; vince il difensore →
        // l'attaccante perde tutte le truppe impegnate (§9).
        const perditeAttaccante = res.attackerWins ? res.losses : (engaged - superstitiRitorno);
        const perditeDifensore = res.attackerWins ? defTroops : (defTroops - res.defenderSurvivors);

        // Eco storica: se in questa provincia, in questo decennio, si è davvero
        // combattuta una battaglia, la cronaca la ricorda (js/chronicle.js +
        // data/historic_battles.js). Prima la provincia contesa, poi quella di
        // partenza; nessuna corrispondenza -> niente pergamena, ed è la norma.
        // I due attacchi sono una battaglia sola: la cronaca la ricorda una volta.
        const eco = !primoFatto && root.Chronicle && root.Chronicle.battleEcho
            ? root.Chronicle.battleEcho([toLabel, fromLabel], R().turn())
            : null;
        if (eco) { eco.colore = player.color; eco.id = eco.provincia === toLabel ? toId : fromId; }

        return done(msg, {
            cronaca: eco,
            conversione,
            battle: res, engaged, defTroops, fort, terreno,
            // Esito intermedio (§9): nessuna conquista, si può attaccare di nuovo.
            intermedio, vittoria: intermedio ? res.vittoria : res.attackerWins,
            // Ventura in campo (§5.3): quanti per parte e quanti ne sono arrivati.
            mercImpegnati: mercImp, mercDifensore: mercDif, mercArrivati,
            // Cavalleria in campo: quanti per parte e quanti sono arrivati.
            cavImpegnati: cavImp, cavDifensore: cavDif, cavArrivati: arrivati ? arrivati.cav : 0,
            // Cannoni in campo: stesso conto (regola dell'utente 2026-12-11).
            cannImpegnati: cannImp, cannDifensore: cannDif, cannArrivati: arrivati ? arrivati.cann : 0,
            viaMare, scafo: viaMare && scafo ? scafo.tipo : null,
            scafiUsati: viaMare && scafo ? scafo.num : 0,
            fromId, toId, fromLabel, toLabel,
            attaccante: player.name, difensore,
            coloreAttaccante: player.color,
            coloreDifensore: (R().players().find(p => p.name === difensore) || {}).color || null,
            perditeAttaccante, perditeDifensore,
            generale, genA,
            superstiti: res.attackerWins ? res.attackerSurvivors : res.defenderSurvivors,
            conquistata: res.attackerWins,
            bottino: res.bottino || 0,
            richiedeConquista: !!player.conquista
        });
    }

    // ========== SPEDIZIONI OLTREMARE (§9.2, rotte lunghe) ==========
    // Un Veliero può salpare per una ROTTA lunga: sceglie una DIREZIONE (uno degli
    // 8 punti cardinali), imbarca un carico e prende il mare aperto. NON sbarca nel
    // turno stesso — a ogni proprio turno avanza di una portata piena (SeaRoutes),
    // scoprendo le coste che gli entrano nel raggio, finché il giocatore non decide
    // di approdare su una terra avvistata. È una scoperta: non si sa dove si arriva.
    // Le portate del §9.2 lasciano fuori mezzo mondo a un Veliero fermo; la rotta
    // lunga è il modo di attraversare un oceano, un decennio per volta.
    const EXPED_DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const EXPED_DIR_LABEL = {
        N: 'Nord', NE: 'Nord-Est', E: 'Est', SE: 'Sud-Est',
        S: 'Sud', SW: 'Sud-Ovest', W: 'Ovest', NW: 'Nord-Ovest'
    };

    // NAUFRAGI E MORÌA IN MARE APERTO (regola dell'utente): più a lungo una
    // spedizione resta al largo, più il mare la logora. A `t` turni di
    // navigazione si tira r∈[0,1) e muore il 10%·L della ciurma, con
    // L = max(0, t − ⌊r/0.15⌋). La tabella che ne esce è esattamente quella
    // voluta — ogni turno in più aggiunge una fascia di gravità E alza le
    // probabilità di quelle già esistenti:
    //   t=1 → 15% perde il 10%
    //   t=2 → 30% perde il 10%, 15% perde il 20%
    //   t=3 → 45% perde il 10%, 30% perde il 20%, 15% perde il 30%
    //   … (a 7 turni la perdita è ormai certa: il mare non perdona le rotte lunghe)
    // Le perdite colpiscono i MERCENARI per primi (§5.3), come in battaglia; se
    // portano via tutta la ciurma è il naufragio, e la spedizione sparisce.
    const WRECK_STEP = 0.15;    // ampiezza di una fascia di probabilità
    const WRECK_TOLL = 0.10;    // quota di ciurma che porta via una fascia

    function wreckTollFraction(turniInMare, rng) {
        const roll = (rng ? rng() : Math.random());
        const L = Math.max(0, turniInMare - Math.floor(roll / WRECK_STEP));
        return Math.min(1, L * WRECK_TOLL);
    }

    // Salpa: un Veliero ancorato in `fromId` lascia la costa con `carico` uomini e
    // punta verso `dir`. Consuma la fase attacco come un attacco qualsiasi.
    function launchExpedition(player, fromId, dir, carico) {
        const turnErr = requirePhase(player, 'attacca'); if (turnErr) return turnErr;
        const from = E().path(fromId);
        if (!from) return fail('Provincia sconosciuta.');
        if (E().owner(from) !== player.name) return fail('Puoi salpare solo da una tua provincia.');
        if (EXPED_DIRS.indexOf(dir) < 0) return fail('Direzione di rotta non valida.');
        // La rotta lunga è solo del Veliero (§9.2): serve uno scafo ancorato qui.
        if (!hullsOf(from).some(h => h.tipo === 'vascello')) {
            return fail('Serve un Veliero ancorato qui per una spedizione oltremare.');
        }
        // Da dove prende il mare: l'approdo in acqua libera della provincia.
        const ancora = E().seaAnchor(fromId);
        if (!ancora) return fail(R().provinceLabel(from) + ' non ha uno sbocco sul mare aperto.');

        const cap = E().shipCapacity('vascello');
        const ordE = troopOrder(carico);
        carico = ordE.n;
        const partenti = spare(from);            // il presidio minimo resta (§5)
        if (!(carico > 0)) return fail('Indica quanti uomini imbarcare.');
        const ordErrE = orderFail(from, ordE); if (ordErrE) return ordErrE;
        if (!partenti) return garrisonFail(from);
        const tetto = Math.min(partenti, cap);
        if (carico > tetto) {
            return fail('Il Veliero porta al massimo ' + tetto +
                (tetto === 1 ? ' uomo' : ' uomini') + ' da qui (carico ' + cap +
                ', presidio minimo a parte).');
        }

        // Uomini e nave lasciano la provincia: da ora vivono nella spedizione, in
        // mare aperto. La ventura parte in quota proporzionale, come in un attacco.
        const imb = groupLeaving(from, carico, ordE.cav, ordE.cann);
        const mercImb = imb.merc;
        takeGroup(from, imb);
        consumePlaced(player, fromId, carico);
        E().removeShip(from, 'vascello');

        if (!Array.isArray(player.spedizioni)) player.spedizioni = [];
        const id = 'sp' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
        player.spedizioni.push({
            id, dir, carico, merc: mercImb, cav: imb.cav, cann: imb.cann,
            // `da`: finché non avanza la prima volta la portata si conta da TUTTA la
            // costa di questa provincia; (x,y) è solo dove si disegna la nave.
            x: ancora.x, y: ancora.y, da: fromId, turno: R().turn()
        });

        E().redrawProvince(from);
        E().refresh();
        E().save();
        return done('Spedizione salpata da ' + R().provinceLabel(from) + ' verso ' +
            EXPED_DIR_LABEL[dir] + ' con ' + carico + (carico === 1 ? ' uomo' : ' uomini') +
            '. Navigherà di turno in turno alla ricerca di una costa: approda quando ne avvisti una.',
            { prov: fromId });
    }

    // Le province a portata di una spedizione. Appena salpata (`da`) si conta da
    // tutta la costa di partenza, come per una nave ancorata: il punto in cui è
    // disegnata è grafica. Poi dalla sua posizione in mare.
    function expeditionReach(exp) {
        const r = E().shipRange('vascello');
        if (!exp.da) return E().reachFromPoint(exp.x, exp.y, r);
        const out = new Set(E().seaReach(exp.da, r));   // copia: l'originale è in cache
        out.add(exp.da);                                // si può sempre rientrare
        return out;
    }

    // Le coste che una spedizione avvista adesso (entro la portata del Veliero dalla
    // sua posizione): dove può approdare. `mia` = costa propria (rinforzo, niente
    // battaglia); le altre sono uno sbarco d'assalto col terreno del difensore (§9).
    function expeditionTargets(player, exp) {
        const out = [];
        if (!exp) return out;
        expeditionReach(exp).forEach(id => {
            const p = E().path(id);
            if (!p) return;
            const mia = E().owner(p) === player.name;
            out.push({
                id, label: R().provinceLabel(p),
                owner: E().owner(p) || 'Neutrale',
                troops: E().countPiece(p, 'soldato'),
                merc: E().merc(p),
                cav: E().cav(p),
                cann: E().cann(p),
                fort: GR().defenceBonus(unitsOf([p])),
                gen: GR().generalDefence(unitsOf([p])),
                terreno: terrainOf(p),
                esponente: terrainExp(p),
                mia
            });
        });
        return out;
    }

    // Cambia la rotta di una spedizione in mare (senza avanzare): il giocatore
    // corregge la direzione quando ciò che ha scoperto non è dove voleva andare.
    function steerExpedition(player, expId, dir) {
        const turnErr = requirePhase(player, 'attacca'); if (turnErr) return turnErr;
        if (EXPED_DIRS.indexOf(dir) < 0) return fail('Direzione di rotta non valida.');
        const exp = (player.spedizioni || []).find(s => s.id === expId);
        if (!exp) return fail('Spedizione non trovata.');
        exp.dir = dir;
        E().save();
        return done('La spedizione punta ora verso ' + EXPED_DIR_LABEL[dir] + '.');
    }

    // Approdo: la spedizione scende sulla costa avvistata `toId`. Su costa PROPRIA
    // è un rinforzo (si sbarca e la nave ancora); altrove è uno sbarco d'assalto
    // TOTALE (§9.2), stessa regola di conquista di `attack`. La nave e gli uomini
    // lasciano il mare comunque vada: vinta approda sulla costa presa, persa è
    // perduta col carico. La spedizione si consuma in entrambi i casi.
    function expeditionLand(player, expId, toId, rng) {
        const turnErr = requirePhase(player, 'attacca'); if (turnErr) return turnErr;
        const exp = (player.spedizioni || []).find(s => s.id === expId);
        if (!exp) return fail('Spedizione non trovata.');
        const to = E().path(toId);
        if (!to) return fail('Provincia sconosciuta.');
        if (!expeditionReach(exp).has(toId)) {
            return fail('La spedizione non ha ancora avvistato quella costa.');
        }
        const carico = exp.carico;
        const mercImp = Math.min(exp.merc || 0, carico);
        const cavImp = Math.min(exp.cav || 0, carico - mercImp);
        const cannImp = Math.min(exp.cann || 0, carico - mercImp - cavImp);
        const bordo = { n: carico, merc: mercImp, cav: cavImp, cann: cannImp };
        const dropExp = () => { player.spedizioni = (player.spedizioni || []).filter(s => s.id !== expId); };

        // APPRODO SU COSTA PROPRIA: nessuna battaglia, si sbarca e la nave ancora.
        if (E().owner(to) === player.name) {
            putGroup(to, bordo);
            E().addShip(to, 'vascello', 0);
            dropExp();
            E().redrawProvince(to); E().refresh(); E().save();
            return done('La spedizione approda a ' + R().provinceLabel(to) + ': ' + carico +
                (carico === 1 ? ' uomo sbarca' : ' uomini sbarcano') + ' e la nave getta l\'ancora.',
                { prov: toId, fromId: toId, toId });
        }

        // SBARCO D'ASSALTO (§9.2, totale): si combatte in casa del difensore, col
        // suo terreno e le sue strutture. Stessa regola di conquista di `attack`.
        const defTroops = E().countPiece(to, 'soldato');
        const fort = GR().defenceBonus(unitsOf([to]));
        const difensore = E().owner(to) || 'Neutrale';
        const toLabel = R().provinceLabel(to);
        const terreno = terrainOf(to);
        const mercDif = E().merc(to);
        const cavDif = E().cav(to);
        const cannDif = E().cann(to);
        const res = RisikoBattle.resolveFullBattle(carico, defTroops, fort, rng, terrainExp(to), mercImp, mercDif,
            cavImp, cavDif, terreno, GR().generalDefence(unitsOf([to])), 0, cannImp, cannDif);
        if (!res) return fail('Nessuna battaglia possibile.');
        const arrivati = res.attackerWins ? survivorsOf(bordo, res.losses) : null;
        const mercArrivati = arrivati ? arrivati.merc : 0;

        // La spedizione si consuma comunque: la nave lascia il mare, vinta o persa.
        dropExp();

        let msg, conversione = null;
        if (res.attackerWins) {
            conversione = applyBattleOutcome(player, to, res, defTroops, arrivati);
            // Lo sbarco è totale (§9.2): i superstiti restano tutti a terra, niente
            // fase di conquista. La nave ancora sulla costa presa.
            E().addShip(to, 'vascello', 0);
            msg = 'Spedizione approdata a ' + toLabel + ': ' + res.attackerSurvivors +
                (res.attackerSurvivors === 1 ? ' superstite conquista' : ' superstiti conquistano') +
                ' la costa (' + res.losses + ' caduti). Le costruzioni restano, ora sono tue.' +
                (res.bottino ? ' Il bottino frutta ' + res.bottino + ' monete.' : '') + conquestExtrasText(res) +
                (conversione ? ' La provincia si converte alla tua fede: ' + conversione.label + '.' : '');
        } else {
            applyBattleOutcome(player, to, res, defTroops, 0);
            msg = toLabel + ' ha retto: la spedizione è perduta con la nave e tutti gli uomini a bordo, ' +
                'al difensore restano ' + res.defenderSurvivors + '.';
        }

        E().redrawProvince(to);
        E().redrawRoads();
        E().refresh();
        E().save();

        const eco = root.Chronicle && root.Chronicle.battleEcho
            ? root.Chronicle.battleEcho([toLabel], R().turn()) : null;
        if (eco) { eco.colore = player.color; eco.id = toId; }

        const perditeAttaccante = res.attackerWins ? res.losses : carico;
        const perditeDifensore = res.attackerWins ? defTroops : (defTroops - res.defenderSurvivors);
        return done(msg, {
            cronaca: eco, conversione,
            battle: res, engaged: carico, defTroops, fort, terreno,
            mercImpegnati: mercImp, mercDifensore: mercDif, mercArrivati,
            cavImpegnati: cavImp, cavDifensore: cavDif, cavArrivati: arrivati ? arrivati.cav : 0,
            cannImpegnati: cannImp, cannDifensore: cannDif, cannArrivati: arrivati ? arrivati.cann : 0,
            viaMare: true, scafo: 'vascello', spedizione: true,
            // Niente provincia di partenza: la spedizione veniva dal mare aperto.
            // toId è la costa presa (ora visibile), quindi la nebbia (§3) la mostra.
            fromId: null, toId, fromLabel: 'Spedizione', toLabel,
            attaccante: player.name, difensore,
            coloreAttaccante: player.color,
            coloreDifensore: (R().players().find(p => p.name === difensore) || {}).color || null,
            perditeAttaccante, perditeDifensore,
            superstiti: res.attackerWins ? res.attackerSurvivors : res.defenderSurvivors,
            conquistata: res.attackerWins, bottino: res.bottino || 0,
            richiedeConquista: false
        });
    }

    // A ogni proprio turno le spedizioni in mare avanzano di una portata piena
    // verso la loro rotta, seguendo l'acqua (§9.2). Chiamata da beginTurn: così la
    // nave si muove nell'intervallo fra un turno e l'altro e il giocatore, aprendo
    // il suo, la ritrova più avanti con nuove coste in vista.
    function advanceExpeditions(player, rng) {
        if (!Array.isArray(player.spedizioni) || !player.spedizioni.length) return;
        const r = E().shipRange('vascello');
        const superstiti = [];
        player.spedizioni.forEach(exp => {
            // Un altro turno in mare: prima il pedaggio del mare, poi la rotta.
            exp.turniInMare = (exp.turniInMare || 0) + 1;
            const morti = Math.round((exp.carico || 0) * wreckTollFraction(exp.turniInMare, rng));
            if (morti > 0) {
                // La ventura cade per prima, poi fanti e cavalieri in proporzione.
                const bordo = { n: exp.carico || 0, merc: exp.merc || 0, cav: exp.cav || 0 };
                const vivi = survivorsOf(bordo, Math.min(morti, bordo.n));
                exp.merc = Math.max(0, vivi.merc);
                exp.cav = Math.max(0, vivi.cav);
                exp.carico = Math.max(0, exp.carico - morti);
                if (exp.carico <= 0) {
                    // NAUFRAGIO: nave e ciurma inghiottiti dal mare aperto.
                    wreckNotice(player, { tipo: 'totale', morti, turniInMare: exp.turniInMare, dir: exp.dir });
                    return;   // fuori dai superstiti: la spedizione non esiste più
                }
                wreckNotice(player, { tipo: 'parziale', morti, turniInMare: exp.turniInMare, dir: exp.dir });
            }
            const next = E().sail(exp.x, exp.y, exp.dir, r, exp.da);
            if (next && (next.x !== exp.x || next.y !== exp.y)) { exp.x = next.x; exp.y = next.y; }
            if (next) delete exp.da;   // ora è in mare aperto: conta dov'è
            superstiti.push(exp);
        });
        player.spedizioni = superstiti;
    }

    // Il naufragio si scopre all'apertura del proprio turno, con la pergamena
    // (player-board, 📣 Aggiornamenti): la mappa — e il mare — non cambiano mai di
    // nascosto. Coda potata come gli editti, così un regno che non apre la plancia
    // non si trascina dietro cinquanta avvisi.
    const WRECK_MAX = 12;
    function wreckNotice(player, info) {
        if (!player) return;
        if (!Array.isArray(player.spedizioniAvvisi)) player.spedizioniAvvisi = [];
        player.spedizioniAvvisi.push(Object.assign({ letto: false, turno: R().turn() }, info));
        while (player.spedizioniAvvisi.length > WRECK_MAX) player.spedizioniAvvisi.shift();
    }

    // ---------- fase di conquista ----------
    // Vinta la battaglia i superstiti sono tutti nella provincia presa: qui il
    // giocatore decide quanti ne restano davvero e quanti tornano indietro a
    // presidiare la provincia di partenza. Almeno 1 deve occupare la conquista,
    // altrimenti la provincia resterebbe vuota di chi l'ha presa.

    function conquestPending(player) {
        const c = player.conquista;
        if (!c) return null;
        const from = E().path(c.fromId), to = E().path(c.toId);
        // Se nel frattempo qualcosa non torna (stato caricato a metà), si chiude.
        if (!from || !to || E().owner(to) !== player.name) { player.conquista = null; return null; }
        return {
            fromId: c.fromId, toId: c.toId,
            fromLabel: R().provinceLabel(from), toLabel: R().provinceLabel(to),
            superstiti: c.superstiti,
            presidioAttuale: E().countPiece(from, 'soldato')
        };
    }

    // occupanti = quanti dei superstiti restano nella provincia conquistata.
    function resolveConquest(player, occupanti) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const c = conquestPending(player);
        if (!c) return fail('Non c\'è nessuna conquista da sistemare.');

        // Stessa regola di sempre, dall'altra parte del confine: la provincia presa
        // deve restare presidiata, quindi almeno MIN_GARRISON superstiti si fermano
        // lì. La provincia di partenza è già a posto — l'attacco non l'ha svuotata.
        // FANTI E CAVALIERI (regola dell'utente): si può dire anche quanti dei
        // superstiti che OCCUPANO sono a cavallo — { n, cav }.
        const ordC = troopOrder(occupanti);
        occupanti = ordC.n;
        if (!(occupanti >= GR().MIN_GARRISON)) {
            return fail('Almeno ' + GR().MIN_GARRISON + ' soldato deve restare a occupare ' + c.toLabel +
                ': una provincia non si lascia mai sguarnita.');
        }
        if (occupanti > c.superstiti) return fail('Hai solo ' + c.superstiti + ' superstiti.');
        if (ordC.cav !== undefined || ordC.cann !== undefined) {
            const presa = E().path(c.toId);
            const cavQui = E().cav(presa), cannQui = E().cann(presa);
            const fantiQui = E().countPiece(presa, 'soldato') - cavQui - cannQui;
            if (ordC.cav !== undefined && ordC.cav > cavQui) {
                return fail('Fra i superstiti ci sono solo ' + cavQui + ' cavalieri.');
            }
            if (ordC.cann !== undefined && ordC.cann > cannQui) {
                return fail('Fra i superstiti ci sono solo ' + cannQui + ' cannoni.');
            }
            if (occupanti - (ordC.cav || 0) - (ordC.cann || 0) > fantiQui) {
                return fail('Fra i superstiti ci sono solo ' + fantiQui + ' fanti.');
            }
        }

        const indietro = c.superstiti - occupanti;
        if (indietro) {
            const to = E().path(c.toId), from = E().path(c.fromId);
            const room = roomFor(from);
            const k = Math.min(indietro, room);
            if (k) {
                // Chi torna indietro si porta la sua quota di ventura (§5.3). I
                // CAVALIERI e i CANNONI no: sono l'avanguardia e restano sulla
                // terra presa, rientrano solo se non ci sono abbastanza fanti.
                const totTo = E().countPiece(to, 'soldato'), cavTo = E().cav(to), cannTo = E().cann(to);
                const fantiTo = totTo - cavTo - cannTo;
                const cavTorna = ordC.cav !== undefined
                    ? Math.min(k, Math.max(0, cavTo - ordC.cav))
                    : Math.max(0, Math.min(k, k - fantiTo));
                const cannTorna = ordC.cann !== undefined
                    ? Math.min(k - cavTorna, Math.max(0, cannTo - ordC.cann))
                    : Math.max(0, Math.min(k - cavTorna, k - cavTorna - fantiTo));
                const torna = { n: k, cav: cavTorna, cann: cannTorna,
                    merc: GR().mercShare(E().merc(to), totTo - cavTo - cannTo, k - cavTorna - cannTorna) };
                takeGroup(to, torna);
                putSoldiers(player, from, k);
                E().addMerc(from, torna.merc);
                E().addCav(from, torna.cav);
                E().addCann(from, torna.cann);
                E().redrawProvince(from); // data-cav/data-cann ora aggiornati: ridisegna le pedine
                E().redrawProvince(to);
            }
            if (k < indietro) {
                player.conquista = null;
                E().refresh(); E().save();
                return done(c.fromLabel + ' è piena: solo ' + k + ' sono potuti rientrare, ' +
                    (c.superstiti - k) + ' restano in ' + c.toLabel + '.');
            }
        }

        player.conquista = null;
        E().refresh();
        E().save();
        return done(occupanti + (occupanti === 1 ? ' soldato occupa ' : ' soldati occupano ') + c.toLabel +
            (indietro ? ', ' + indietro + ' rientrano in ' + c.fromLabel + '.' : '.'),
            { fromId: c.fromId, toId: c.toId });
    }

    // ---------- fase di spostamento (uno solo per turno) ----------
    // Si sposta fra due province PROPRIE unite da una catena ininterrotta di
    // province proprie: è il classico "riposizionamento" del Risiko, non un
    // teletrasporto. Almeno 1 soldato resta sempre a presidiare la partenza.

    // Lo spostamento avviene fra due province CONFINANTI (regola dell'utente):
    // non più a catena attraverso le province proprie, ma un solo confine di
    // terra. Qui le mete valide di `fromId`: i vicini di terra che sono tuoi.
    function ownAdjacent(player, fromId) {
        const owned = new Set(E().ownedPaths(player.name).map(p => p.id));
        if (!owned.has(fromId)) return new Set();
        return new Set(E().landNeighbors(fromId).filter(id => owned.has(id)));
    }

    // BFS su territorio proprio via terra: tutte le province raggiungibili
    // attraverso una catena di confini di terra, senza limite di distanza.
    // Usato dallo spostamento a catena (Tipo B, Ciclo III).
    function ownReachable(player, fromId) {
        const owned = new Set(E().ownedPaths(player.name).map(p => p.id));
        if (!owned.has(fromId)) return new Set();
        const visited = new Set([fromId]);
        const queue = [fromId];
        while (queue.length) {
            const cur = queue.shift();
            E().landNeighbors(cur).forEach(id => {
                if (owned.has(id) && !visited.has(id)) { visited.add(id); queue.push(id); }
            });
        }
        visited.delete(fromId);
        return visited;
    }

    // Ogni meta porta TUTTE le strade con cui ci si arriva (regola dell'utente,
    // come per l'attacco: il mezzo lo sceglie il giocatore): `viaTerra` se
    // confina, `scafi` = i tipi di nave ancorati alla partenza che la
    // raggiungono. Una confinante costiera ha ENTRAMBE — e via nave ci si va
    // anche fra confinanti, se si vuole portarsi dietro lo scafo. `viaMare`
    // resta "il mare è l'UNICA strada": è quel che la plancia mostra quando il
    // giocatore non ha scelto una nave, e quel che i bot usano.
    function moveTargets(player, fromId) {
        const card = (p, rec) => ({
            id: p.id, label: R().provinceLabel(p),
            troops: E().countPiece(p, 'soldato'),
            // Chi governa la meta: serve solo all'alleato, ed è il nome che la
            // plancia deve dire prima di regalargli dei soldati.
            owner: E().owner(p) || null,
            viaTerra: !!rec.viaTerra,
            // Un rinforzo via mare porta al massimo il CARICO dello scafo (§9.2),
            // oltre al presidio (§5). Il più capiente fa da default.
            viaMare: !rec.viaTerra && rec.scafi.length > 0,
            alleato: !!rec.alleato,
            scafi: rec.scafi.slice(),
            scafo: rec.scafi.length ? rec.scafi[rec.scafi.length - 1] : null,
            carico: rec.scafi.length ? E().shipCapacity(rec.scafi[rec.scafi.length - 1]) : null,
            viaCatena: !!rec.viaCatena,
            // Meta raggiunta SOLO come corpo di spedizione a lunga gittata (fronte
            // alleato lontano): niente rinforzo-che-fonde a distanza, solo il corpo.
            soloCorpo: !!rec.soloCorpo
        });
        const recs = new Map();
        const recOf = (id, alleato) => {
            let rec = recs.get(id);
            if (!rec) { rec = { viaTerra: false, scafi: [], alleato: !!alleato, viaCatena: false }; recs.set(id, rec); }
            return rec;
        };

        // Chi può RICEVERE rinforzi da me (§Diplomazia, privilegio 'rinforzi', che
        // l'alleanza comprende), per nome di regno. La risposta si chiede una volta
        // sola: la portata di un Veliero tocca decine di province, e cercare il
        // record del proprietario per ognuna rifarebbe cento volte lo stesso giro.
        const allyMemo = new Map();
        const canReinforce = (owner) => {
            if (!owner || owner === player.name) return false;
            if (allyMemo.has(owner)) return allyMemo.get(owner);
            const altro = R().players().find(pl => pl.name === owner);
            const ok = !!(altro && D().allowsReinforce(player, altro));
            allyMemo.set(owner, ok);
            return ok;
        };

        // Via terra: le CONFINANTI mie (requisito dell'utente: un solo confine).
        ownAdjacent(player, fromId).forEach(id => {
            if (E().path(id)) recOf(id, false).viaTerra = true;
        });

        // Via catena (Ciclo III, Tipo B): BFS attraverso territorio proprio via terra.
        // Disponibile solo se non si è già usato uno spostamento Tipo A in questo turno.
        const _cicloCatena = Math.floor((R().turn() - 1) / 10) >= 2;
        if (_cicloCatena && player.tipoSpostamento !== 'A') {
            ownReachable(player, fromId).forEach(id => {
                if (recs.has(id)) return; // già raggiungibile via terra adiacente
                if (E().path(id)) { recOf(id, false).viaCatena = true; }
            });
        }

        // CORRIDOIO (§Diplomazia, privilegio 'rinforzi' — o un'alleanza, che lo
        // comprende): si possono INVIARE rinforzi a una provincia ALLEATA
        // confinante via terra. I soldati diventano suoi, ad aiutarlo a tenere il
        // fronte: è un rinforzo, non una conquista. La meta porta `alleato:true`.
        E().landNeighbors(fromId).forEach(id => {
            if (recs.has(id)) return;
            const p = E().path(id);
            if (!p || !canReinforce(E().owner(p))) return;
            recOf(id, true).viaTerra = true;
        });

        // Via mare: con una nave ancorata qui si rinforza una costiera entro
        // portata (regola dell'utente, il caso tipico è dopo uno sbarco: la nave
        // è ora sulla costa presa e riparte da lì). È un rinforzo, non un
        // attacco — la meta dev'essere già TUA, oppure di un ALLEATO che ti ha
        // aperto il corridoio (§Diplomazia): il mare è la via naturale per
        // soccorrere chi non confina con te. A parità di meta si tengono tutti
        // gli scafi che ci arrivano, il più capiente fa da default. Le confinanti
        // NON si saltano: lì la nave è la seconda strada, e sceglie il giocatore.
        const from = E().path(fromId);
        if (from && E().owner(from) === player.name) {
            hullsOf(from).forEach(h => {
                const r = E().shipRange(h.tipo);
                if (!(r > 0)) return;
                E().seaReach(fromId, r).forEach(id => {
                    const p = E().path(id);
                    if (!p) return;
                    const owner = E().owner(p);
                    const mia = owner === player.name;
                    if (!mia && !canReinforce(owner)) return;       // mie, o dell'alleato
                    const rec = recOf(id, !mia);
                    if (rec.scafi.indexOf(h.tipo) < 0) {
                        rec.scafi.push(h.tipo);
                        rec.scafi.sort((a, b) => E().shipCapacity(a) - E().shipCapacity(b));
                    }
                });
            });
        }

        // CORPO DI SPEDIZIONE A LUNGA GITTATA (§Diplomazia): le province di un
        // alleato su un fronte che lui ti ha APERTO (mostra fronte), raggiungibili
        // per catena di terra attraverso territorio AMICO (tuo + alleati), anche se
        // NON confinano con la partenza. Es.: Bulgaria da Banat fino ad Aktobe sul
        // fronte mongolo di Gran Ducato di Mosca. A distanza si manda SOLO il corpo (resta
        // tuo, lo comandi tu), non il rinforzo-che-fonde.
        corpsFrontTargets(player, fromId).forEach(id => {
            if (recs.has(id)) return;              // adiacente: già gestito sopra
            const rec = recOf(id, true);
            rec.viaCatena = true;
            rec.soloCorpo = true;
        });

        const out = [];
        recs.forEach((rec, id) => out.push(card(E().path(id), rec)));
        return out.sort((a, b) => a.label.localeCompare(b.label));
    }

    // Le province DA CUI si può partire: l'altra metà dello spostamento. Serve
    // alla plancia per accenderle sulla mappa PRIMA che la partenza sia scelta
    // (due clic: partenza, arrivo), così non si resta incollati alla provincia
    // dove è finito l'attacco. Vale se ha uomini oltre il presidio (§5) e almeno
    // una meta: una confinante propria via terra, OPPURE una propria costa che
    // una nave ancorata qui raggiunge (una testa di ponte oltremare parte da qui
    // anche se non confina con nulla di suo).
    function moveOrigins(player) {
        return E().ownedPaths(player.name)
            .filter(p => spare(p) > 0 && moveTargets(player, p.id).length > 0)
            .map(p => ({
                id: p.id, label: R().provinceLabel(p),
                troops: E().countPiece(p, 'soldato'), mobili: spare(p)
            }))
            .sort((a, b) => a.label.localeCompare(b.label));
    }

    // IL GENERALE NEGLI SPOSTAMENTI (regola dell'utente 2026-11-27): uno
    // spostamento Tipo A (confinante o in nave) che porta con sé il Generale non
    // ha il tetto di 5 uomini — partono quanti ne vuoi, entro presidio e carico
    // delle navi. Il Generale può farlo DUE volte di fila nello stesso turno
    // (A→B, poi B→C), e ognuna conta fra i 3 spostamenti del turno. Non viaggia
    // a catena (Tipo B) né va in rinforzo a un alleato. Quanti ne ha fatti si
    // legge dalla provincia dove sta adesso: `player.generaliMossi[id]`.
    const GENERAL_MOVES = 2;
    function generalMovesDone(player, provId) {
        return ((player && player.generaliMossi) || {})[provId] || 0;
    }
    // Il Generale che sta in `provId` può ancora muoversi in questo turno?
    function generalCanMove(player, provId) {
        const p = E().path(provId);
        if (!p || E().owner(p) !== player.name || !(E().countPiece(p, 'generale') > 0)) return false;
        return generalMovesDone(player, provId) < GENERAL_MOVES;
    }

    // I CANNONI NEGLI SPOSTAMENTI (regola dell'utente 2026-12-14): una macchina
    // d'assedio non viaggia a catena (Tipo B, né col corpo di spedizione) né in
    // nave: si muove solo con uno spostamento Tipo A verso una provincia
    // CONFINANTE via terra, e UNA volta sola a turno. `player.cannoniMossi`
    // = { idProvincia: cannoni arrivati lì con uno spostamento questo turno },
    // azzerato a inizio turno come `generaliMossi`.
    function cannonsMoved(player) {
        if (!player.cannoniMossi || typeof player.cannoniMossi !== 'object') player.cannoniMossi = {};
        return player.cannoniMossi;
    }
    // Quanti cannoni di `provId` possono ancora spostarsi in questo turno.
    function cannonsFree(player, provId) {
        const p = E().path(provId);
        if (!p) return 0;
        const mossi = ((player && player.cannoniMossi) || {})[provId] || 0;
        return Math.max(0, E().cann(p) - mossi);
    }
    function cannonMoveFail(player, fromId, cann, viaCatena, viaMare) {
        if (!(cann > 0)) return null;
        if (viaCatena) return fail('I cannoni non viaggiano a catena (Tipo B): si spostano solo verso una provincia confinante.');
        if (viaMare) return fail('I cannoni non s\'imbarcano: si spostano solo verso una provincia confinante via terra.');
        const liberi = cannonsFree(player, fromId);
        if (cann > liberi) {
            return fail(liberi
                ? 'Da ' + R().provinceLabel(E().path(fromId)) + ' possono partire solo ' + liberi +
                  (liberi === 1 ? ' cannone' : ' cannoni') + ': gli altri si sono già mossi in questo turno.'
                : 'I cannoni di ' + R().provinceLabel(E().path(fromId)) + ' si sono già mossi in questo turno: un cannone si sposta una volta sola.');
        }
        return null;
    }

    // IL TETTO DEI TIPO A E LA TRAVERSATA (regola dell'utente 2026-12-23): dal
    // ciclo III un Tipo A porta al massimo 5 uomini, ma via NAVE verso una propria
    // costa se ne possono imbarcare di più, fino al carico delle navi: allora è un
    // Tipo B, l'unico spostamento del turno. Restano possibili i 3 viaggi da 5, uno
    // per nave. Il rinforzo a un alleato resta sempre Tipo A.
    const MOVE_A_CAP = 5;
    // Quanti uomini al massimo per la meta `t` (una carta di moveTargets, con
    // `viaMare` = si va davvero in nave), oltre a presidio e carico.
    function moveCap(player, t, conGenerale) {
        if (Math.floor((R().turn() - 1) / 10) < 2 || conGenerale || t.viaCatena || t.soloCorpo) return Infinity;
        if (t.viaMare && !t.alleato && player.tipoSpostamento !== 'A') return Infinity;
        // ANCHE FRA DUE CONFINANTI (regola dell'utente 2026-12-31): il Tipo B non
        // è solo la catena e la traversata — oltre i 5 uomini si può marciare su
        // una propria confinante via terra, spendendo l'unico spostamento del
        // turno. Finché non si è già usato un Tipo A, quassù non c'è tetto.
        if (t.viaTerra && !t.alleato && player.tipoSpostamento !== 'A') return Infinity;
        return MOVE_A_CAP;
    }

    function finalMove(player, fromId, toId, n, scafoVoluto, conGenerale) {
        const turnErr = requirePhase(player, 'sposta'); if (turnErr) return turnErr;
        if (!player.spostamentiRimasti || player.spostamentiRimasti <= 0)
            return fail('Hai già usato tutti gli spostamenti di questo turno.');
        const _cicloPrevisto = Math.floor((R().turn() - 1) / 10) >= 2;

        const from = E().path(fromId), to = E().path(toId);
        if (!from || !to) return fail('Provincia sconosciuta.');
        if (E().owner(from) !== player.name) return fail('Lo spostamento parte da una tua provincia.');
        if (fromId === toId) return fail('Partenza e arrivo sono la stessa provincia.');
        conGenerale = !!conGenerale;
        if (conGenerale) {
            if (!(E().countPiece(from, 'generale') > 0))
                return fail('In ' + R().provinceLabel(from) + ' non c\'è un Generale.');
            if (generalMovesDone(player, fromId) >= GENERAL_MOVES)
                return fail('Il Generale ha già fatto i suoi ' + GENERAL_MOVES + ' spostamenti di questo turno.');
            if (E().owner(to) !== player.name)
                return fail('Il Generale si sposta solo fra le tue province.');
            if (E().countPiece(to, 'generale') > 0)
                return fail('In ' + R().provinceLabel(to) + ' c\'è già un Generale.');
        }

        // La meta è una PROPRIA provincia, oppure — col privilegio 'rinforzi'
        // (§Diplomazia) — un ALLEATO a cui inviare rinforzi (i soldati diventano
        // suoi). All'alleato si arriva per lo stesso paio di strade con cui si
        // raggiunge una provincia propria: il confine di terra, o una nave
        // ancorata alla partenza (regola dell'utente) — un alleato oltremare
        // è proprio quello che ha più bisogno d'essere soccorso.
        const toMine = E().owner(to) === player.name;
        let allyTo = null;
        if (!toMine) {
            allyTo = R().players().find(pl => pl.name === E().owner(to));
            if (!allyTo || !D().allowsReinforce(player, allyTo)) {
                return fail('Lo spostamento avviene fra due province tue, o come rinforzo a un alleato.');
            }
        }

        // Confinano via terra? È uno spostamento normale. Se no, serve una nave
        // ancorata alla partenza che copra la distanza (§9.2): il rinforzo navale
        // dopo uno sbarco. Come per l'attacco, `scafoVoluto` fissa la nave quando
        // è il giocatore a sceglierla — e allora si va via mare ANCHE fra
        // confinanti (regola dell'utente: il mezzo lo sceglie lui, ed è il modo
        // di portarsi dietro lo scafo); senza, si prende il meno capiente che
        // basti (non si sciupa un Veliero dove arriva una Nave).
        // Tipo B (catena BFS): non adiacente, stesso territorio, nessun limite di uomini.
        // Il Generale non viaggia a catena: con lui lo spostamento è sempre Tipo A.
        const _viaCatena = !conGenerale && _cicloPrevisto && !scafoVoluto && toMine && !E().areLandAdjacent(fromId, toId)
            && ownReachable(player, fromId).has(toId);
        // Tipo A: adiacente di terra o via nave; massimo 5 uomini dal ciclo III,
        // senza tetto se parte anche il Generale.
        // Il RINFORZO a una provincia alleata confinante (o via nave) è uno
        // spostamento di Tipo A come gli altri (regola dell'utente 2026-12-14);
        // è il corpo di spedizione sul fronte dell'alleato a essere Tipo B.
        const viaMare = !!scafoVoluto || (!_viaCatena && !E().areLandAdjacent(fromId, toId));
        // PIÙ DI 5 UOMINI IN UN COLPO verso una provincia propria: è il Tipo B,
        // l'unico spostamento del turno. Vale in nave (traversata, regola del
        // 2026-12-23) e, dalla regola dell'utente 2026-12-31, anche a piedi fra
        // DUE CONFINANTI — un'armata intera che varca il confine accanto.
        const _grossa = _cicloPrevisto && toMine && !conGenerale && !_viaCatena && troopOrder(n).n > MOVE_A_CAP;
        const _traversata = _grossa && viaMare;
        const _marciaB = _grossa && !viaMare;
        if (_traversata || _marciaB) {
            if (player.tipoSpostamento)
                return fail(_traversata
                    ? 'Hai già fatto uno spostamento in questo turno: in nave ora ne partono al massimo ' + MOVE_A_CAP +
                      '. Per imbarcarne di più dev\'essere l\'unico spostamento del turno.'
                    : 'Hai già fatto uno spostamento in questo turno: ora ne partono al massimo ' + MOVE_A_CAP +
                      '. Per muoverne di più dev\'essere l\'unico spostamento del turno.');
        } else if (!_viaCatena) {
            if (player.tipoSpostamento === 'B')
                return fail('Hai già usato lo spostamento unico (Tipo B) di questo turno.');
            // troopOrder: con dei cavalieri scelti `n` arriva come {n, cav}, e
            // un oggetto confrontato con 5 lasciava passare tutto.
            // Resta il tetto dei 5 per il RINFORZO a un alleato: è sempre Tipo A
            // (le marce grosse fra province proprie passano dal ramo qui sopra).
            if (_cicloPrevisto && troopOrder(n).n > MOVE_A_CAP && !conGenerale)
                return fail(toMine
                    ? 'Gli spostamenti Tipo A dal ciclo III portano al massimo 5 uomini (senza limite se parte anche il Generale).'
                    : 'Il rinforzo a un alleato porta al massimo ' + MOVE_A_CAP + ' uomini: è sempre uno spostamento Tipo A.');
        } else {
            if (player.tipoSpostamento === 'A')
                return fail('Hai già usato uno spostamento singolo (Tipo A) questo turno; non puoi usare la catena.');
        }
        let scafo = null;

        const mobili = spare(from);
        const ordM = troopOrder(n);
        n = ordM.n;
        if (!(n > 0)) return fail('Indica quanti soldati spostare.');
        const ordErrM = orderFail(from, ordM); if (ordErrM) return ordErrM;
        if (!mobili) return garrisonFail(from);
        const cannErr = cannonMoveFail(player, fromId, ordM.cann, _viaCatena, viaMare);
        if (cannErr) return cannErr;

        // Come nello sbarco, si può partire con PIÙ scafi dello stesso tipo
        // (regola dell'utente: due navi portano il doppio). `flotta` = {tipo, cap,
        // num}: salpano solo quelli che servono a portare `n` uomini.
        let flotta = null;
        if (viaMare) {
            flotta = hullsForLanding(from, toId, n, scafoVoluto);
            scafo = flotta ? { tipo: flotta.tipo } : null;
            if (!scafo) {
                const arriva = hullsOf(from)
                    .filter(h => (!scafoVoluto || h.tipo === scafoVoluto))
                    .filter(h => { const r = E().shipRange(h.tipo); return r > 0 && E().seaReach(fromId, r).has(toId); });
                if (!arriva.length) {
                    return fail(scafoVoluto
                        ? 'Nessun' + (scafoVoluto === 'vascello' ? ' Veliero' : 'a Nave') + ' ancorat' +
                          (scafoVoluto === 'vascello' ? 'o' : 'a') + ' a ' + R().provinceLabel(from) +
                          ' arriva a ' + R().provinceLabel(to) + ': non è una costa a portata.'
                        : R().provinceLabel(to) + ' non confina con ' + R().provinceLabel(from) +
                          ' e nessuna nave ancorata lì la raggiunge.');
                }
                const perTipo = {};
                arriva.forEach(h => { perTipo[h.tipo] = (perTipo[h.tipo] || 0) + E().shipCapacity(h.tipo); });
                const capMax = Math.max.apply(null, Object.keys(perTipo).map(k => perTipo[k]));
                return fail('Le navi reggono al massimo ' + capMax + ' uomini: riduci il carico.');
            }
        }

        // Tetto: il presidio minimo sempre, e via mare anche il carico della flotta
        // di quel tipo (nº scafi × capienza).
        const tetto = viaMare
            ? Math.min(mobili, E().shipCapacity(scafo.tipo) *
                hullsOf(from).filter(h => h.tipo === scafo.tipo).length)
            : mobili;
        if (n > tetto) {
            return fail(viaMare
                ? 'La nave porta al massimo ' + tetto + ' uomini da ' + R().provinceLabel(from) + '.'
                : 'Da ' + R().provinceLabel(from) + ' puoi muoverne al massimo ' + tetto +
                  ': uno resta sempre a presidiare.');
        }
        const room = roomFor(to);
        if (n > room) return fail(R().provinceLabel(to) + ' regge solo altri ' + room + ' soldati.');

        // La ventura si sposta con la sua quota, come in un attacco (§5.3); i
        // cavalieri sono quelli scelti (o, senza scelta, partono per primi). I
        // cannoni invece restano a casa finché non li si sceglie (ordM.cann).
        const g = groupLeaving(from, n, ordM.cav, ordM.cann);
        takeGroup(from, g);
        consumePlaced(player, fromId, n);
        if (allyTo) {
            // Rinforzo a un alleato: i soldati (ventura e cavalieri compresi)
            // diventano SUOI. Si aggiungono senza toccare proprietario né colore.
            putGroup(to, g);
            recordHelp(player, allyTo, toId, g.n);
        } else {
            putGroup(to, g);
            E().setArmyColor(to, player.color);
            E().redrawProvince(to);
        }
        // La nave viaggia con gli uomini: lascia la partenza e ancora all'arrivo
        // a carico vuoto, come nello sbarco (§9.2). Le navi sono di chi possiede
        // la provincia, quindi basta spostare lo scafo — ed è per questo che in un
        // porto ALLEATO lo scafo non ci resta: ancorarlo là lo regalerebbe. Scarica
        // gli uomini e torna all'ormeggio di partenza.
        if (viaMare && flotta && !allyTo) {
            for (let i = 0; i < flotta.num; i++) {
                E().removeShip(from, flotta.tipo);
                E().addShip(to, flotta.tipo, 0);
            }
        }
        // Il Generale segue gli uomini, e si porta dietro il conto dei suoi passi.
        let _passiGen = 0;
        if (conGenerale) {
            _passiGen = generalMovesDone(player, fromId) + 1;
            E().addPiece(from, 'generale', -1);
            E().addPiece(to, 'generale', 1);
            if (!player.generaliMossi) player.generaliMossi = {};
            delete player.generaliMossi[fromId];
            player.generaliMossi[toId] = _passiGen;
        }
        // I cannoni arrivati non ripartono in questo turno; quelli rimasti a
        // casa che si erano già mossi restano contati (al più quanti ce ne sono).
        if (g.cann > 0 && !allyTo) {
            const cm = cannonsMoved(player);
            cm[toId] = (cm[toId] || 0) + g.cann;
            if (cm[fromId]) cm[fromId] = Math.min(cm[fromId], E().cann(from));
        }
        E().redrawProvince(from);
        E().redrawProvince(to);
        if (_viaCatena || _traversata || _marciaB) {
            player.spostamentiRimasti = 0;
            player.tipoSpostamento = 'B';
        } else {
            player.spostamentiRimasti = (player.spostamentiRimasti || 1) - 1;
            if (!player.tipoSpostamento) player.tipoSpostamento = 'A';
        }

        E().refresh();
        E().save();
        const _rimasti = player.spostamentiRimasti;
        const testa = allyTo
            ? n + (n === 1 ? ' soldato inviato' : ' soldati inviati') + (viaMare ? ' via nave' : '') +
              ' in rinforzo a ' + allyTo.name + ' (' + R().provinceLabel(to) + '): ora sono suoi.' +
              (viaMare ? (flotta && flotta.num > 1 ? ' Le navi rientrano a ' : ' La nave rientra a ') +
                  R().provinceLabel(from) + '.' : '')
            : n + (n === 1 ? ' soldato spostato' : ' soldati spostati') +
              (conGenerale ? ' col Generale' : '') +
              (viaMare ? (flotta && flotta.num > 1 ? ' con ' + flotta.num + ' navi' : ' via nave') : '') +
              ' da ' + R().provinceLabel(from) + ' a ' + R().provinceLabel(to) + '.' +
              (conGenerale ? (_passiGen < GENERAL_MOVES && _rimasti > 0
                  ? ' Il Generale può fare ancora uno spostamento da ' + R().provinceLabel(to) + '.'
                  : ' Il Generale ha finito i suoi spostamenti.') : '');
        const _spostMsg = _viaCatena
            ? ' Uno spostamento a lungo raggio: puoi chiudere il turno.'
            : _traversata || _marciaB
            ? ' Era l\'unico spostamento del turno: puoi chiudere.'
            : _rimasti > 0
                ? (' Ne hai ancora ' + _rimasti + '.')
                : ' Puoi chiudere il turno.';
        return done(testa + _spostMsg, { fromId, toId });
    }

    // ========== CORPI DI SPEDIZIONE (§Diplomazia) ==========
    // L'invio di un'armata su una provincia di un ALLEATO al fronte: le truppe
    // RESTANO di questo regno (colore e proprietà), parcheggiate su suolo altrui
    // in `player.corpiSpedizione`, non in data-pieces della provincia ospite —
    // l'invariante "le truppe sono del proprietario della provincia" è intatta.
    // È il movimento di Tipo B usato diversamente: esclusivo con ogni altro
    // spostamento del turno. La destinazione dev'essere una provincia alleata
    // che CONFINA con un regno nemico (non neutrale): serve un fronte attivo.

    // La provincia `provId` dell'alleato confina con un regno nemico? (un terzo
    // regno vero, né il mittente né l'ospite, e non terra neutrale.)
    function isFrontier(provId, playerName, allyName) {
        return E().landNeighbors(provId).some(nid => {
            const np = E().path(nid);
            if (!np) return false;
            const own = E().owner(np);
            return own && own !== 'Neutrale' && own !== playerName && own !== allyName;
        });
    }

    // MOSTRA FRONTE (§Diplomazia): un alleato A apre a B il proprio confine con un
    // nemico X. È il prerequisito perché B possa inviare un corpo lì. La provincia
    // `provId` di A è su un fronte che A ha aperto a `allyId` (B)? Cioè confina con
    // un nemico X che sta in `A.frontiMostrati` per quell'alleato.
    // Vale anche il FRONTE RICHIESTO: se l'alleato ha chiesto rinforzi proprio
    // per `provId` (richiesta ancora aperta nella casella di chi aiuta) e quella
    // provincia confina con un nemico vero, il fronte è aperto — la richiesta
    // dava già la vista, ora dà anche la strada al corpo di spedizione.
    function helpRequestedFront(ally, allyId, provId) {
        const helper = R().players().find(p => String(p.id) === String(allyId));
        if (!helper || !Array.isArray(helper.richiesteAiuto)) return false;
        const chiesta = helper.richiesteAiuto.some(h =>
            String(h.da) === String(ally.id) && String(h.prov) === String(provId));
        return chiesta && isFrontier(provId, helper.name, ally.name);
    }
    function onSharedFront(ally, allyId, provId) {
        if (helpRequestedFront(ally, allyId, provId)) return true;
        const nemici = (ally.frontiMostrati || [])
            .filter(f => String(f.a) === String(allyId))
            .map(f => f.nemico);
        if (!nemici.length) return false;
        return E().landNeighbors(provId).some(nid => {
            const np = E().path(nid);
            return np && nemici.indexOf(E().owner(np)) >= 0;
        });
    }

    // I regni nemici che `player` CONFINA e che quindi può aprire come fronte a un
    // alleato: terzi regni veri (né player né l'alleato destinatario, non neutrali).
    function frontEnemies(player, allyId) {
        const ally = R().players().find(p => String(p.id) === String(allyId));
        const seen = new Set();
        E().ownedPaths(player.name).forEach(p => {
            E().landNeighbors(p.id).forEach(nid => {
                const np = E().path(nid);
                if (!np) return;
                const own = E().owner(np);
                if (own && own !== 'Neutrale' && own !== player.name && (!ally || own !== ally.name)) {
                    seen.add(own);
                }
            });
        });
        return Array.from(seen);
    }

    // Apre (concessione unilaterale) il fronte col nemico `nemicoName` a un alleato.
    function showFront(player, allyId, nemicoName) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        const ally = R().players().find(p => String(p.id) === String(allyId));
        if (!ally) return fail('Alleato sconosciuto.');
        if (!D().allowsReinforce(player, ally))
            return fail('Puoi aprire un fronte solo a un alleato (patto di alleanza o rinforzi).');
        if (frontEnemies(player, allyId).indexOf(nemicoName) < 0)
            return fail('Non confini con ' + nemicoName + ': non c\'è un fronte da mostrare.');
        if (!Array.isArray(player.frontiMostrati)) player.frontiMostrati = [];
        const esiste = player.frontiMostrati.some(f => String(f.a) === String(allyId) && f.nemico === nemicoName);
        if (esiste) return fail('Hai già aperto questo fronte a ' + ally.name + '.');
        player.frontiMostrati.push({ a: allyId, nemico: nemicoName });
        E().refresh(); E().save();
        return done('Hai mostrato a ' + ally.name + ' il tuo fronte con ' + nemicoName +
            ': ora può inviarti un corpo di spedizione su quelle province.', { prov: homeId(player) });
    }

    // Revoca il fronte mostrato.
    function hideFront(player, allyId, nemicoName) {
        const turnErr = requireTurn(player); if (turnErr) return turnErr;
        if (!Array.isArray(player.frontiMostrati)) player.frontiMostrati = [];
        const i = player.frontiMostrati.findIndex(f => String(f.a) === String(allyId) && f.nemico === nemicoName);
        if (i < 0) return fail('Questo fronte non era aperto.');
        player.frontiMostrati.splice(i, 1);
        const ally = R().players().find(p => String(p.id) === String(allyId));
        E().refresh(); E().save();
        return done('Hai chiuso il fronte con ' + nemicoName + ' a ' + (ally ? ally.name : 'quell\'alleato') + '.',
            { prov: homeId(player) });
    }

    // I nemici per cui `player` ha aperto un fronte all'alleato `allyId`.
    function frontsShownTo(player, allyId) {
        return (player.frontiMostrati || [])
            .filter(f => String(f.a) === String(allyId))
            .map(f => f.nemico);
    }

    // B può inviare un corpo sulla provincia alleata `provId`? (alleanza + fronte
    // aperto che copre quella provincia.) Usato dalla UI per mostrare il bottone.
    function canSendCorpsTo(player, provId) {
        const to = E().path(provId);
        if (!to) return false;
        const allyName = E().owner(to);
        if (!allyName || allyName === 'Neutrale' || allyName === player.name) return false;
        const ally = R().players().find(pl => pl.name === allyName);
        if (!ally || !D().allowsReinforce(player, ally)) return false;
        return onSharedFront(ally, player.id, provId);
    }

    // CORRIDOIO AMICO: tutte le province raggiungibili da `fromId` per catena di
    // terra attraverso territorio AMICO — tuo, o di un alleato che ti concede i
    // rinforzi. Senza limite di distanza: è la strada del corpo di spedizione a
    // lunga gittata. Lista e validazione leggono questo stesso insieme, così non
    // possono divergere.
    function corpsCorridorReach(player, fromId) {
        const passable = id => {
            const p = E().path(id); if (!p) return false;
            const o = E().owner(p);
            if (o === player.name) return true;
            const other = R().players().find(pl => pl.name === o);
            return !!(other && D().allowsReinforce(player, other));
        };
        const reached = new Set();
        const visited = new Set([fromId]);
        const queue = [fromId];
        while (queue.length) {
            const cur = queue.shift();
            E().landNeighbors(cur).forEach(id => {
                if (visited.has(id)) return;
                visited.add(id);
                if (passable(id)) { reached.add(id); queue.push(id); }
            });
        }
        return reached;
    }

    // Le province-fronte alleate raggiungibili come corpo di spedizione a lunga
    // gittata da `fromId`: su un fronte che l'alleato ti ha aperto, dentro il
    // corridoio amico, e NON già adiacenti (quelle le gestisce il corridoio base,
    // che lì offre sia il rinforzo-che-fonde sia il corpo).
    function corpsFrontTargets(player, fromId) {
        // Via rapida: se nessun alleato mi ha aperto un fronte, non c'è nulla da
        // cercare — il caso comune non paga la BFS.
        const richieste = Array.isArray(player.richiesteAiuto) ? player.richiesteAiuto : [];
        const anyFront = R().players().some(pl =>
            ((pl.frontiMostrati || []).some(f => String(f.a) === String(player.id)) ||
             richieste.some(h => String(h.da) === String(pl.id))) &&
            D().allowsReinforce(player, pl));
        if (!anyFront) return [];
        const out = [];
        corpsCorridorReach(player, fromId).forEach(id => {
            const p = E().path(id); if (!p) return;
            const owner = E().owner(p);
            if (!owner || owner === player.name) return;
            const ally = R().players().find(pl => pl.name === owner);
            if (!ally || !D().allowsReinforce(player, ally)) return;
            if (!onSharedFront(ally, player.id, id)) return;
            if (E().areLandAdjacent(fromId, id)) return;
            out.push(id);
        });
        return out;
    }

    // Provincia PROPRIA più vicina a `fromProv` (BFS a livelli sul grafo di terra):
    // dove rientra un corpo richiamato.
    function nearestOwnProvince(playerName, fromProv) {
        const visited = new Set([fromProv]);
        let queue = [fromProv];
        while (queue.length) {
            const next = [];
            for (const cur of queue) {
                for (const nid of E().landNeighbors(cur)) {
                    if (visited.has(nid)) continue;
                    visited.add(nid);
                    const np = E().path(nid);
                    if (np && E().owner(np) === playerName) return nid;
                    next.push(nid);
                }
            }
            queue = next;
        }
        return null;
    }

    // Guardia comune: il corpo usa il movimento di Tipo B, esclusivo con tutto.
    function corpsMoveGate(player) {
        const turnErr = requirePhase(player, 'sposta'); if (turnErr) return turnErr;
        if (player.tipoSpostamento === 'A')
            return fail('Hai già usato uno spostamento singolo (Tipo A) questo turno; il corpo di spedizione usa lo spostamento a catena.');
        if (player.tipoSpostamento === 'B' || !player.spostamentiRimasti || player.spostamentiRimasti <= 0)
            return fail('Hai già speso lo spostamento di questo turno.');
        return null;
    }

    function sendCorps(player, fromId, toId, n, scafoVoluto) {
        const gateErr = corpsMoveGate(player); if (gateErr) return gateErr;
        const from = E().path(fromId), to = E().path(toId);
        if (!from || !to) return fail('Provincia sconosciuta.');
        if (fromId === toId) return fail('Partenza e arrivo sono la stessa provincia.');
        if (E().owner(from) !== player.name) return fail('Il corpo parte da una tua provincia.');
        const allyName = E().owner(to);
        if (allyName === player.name) return fail('Il corpo di spedizione va su suolo ALLEATO, non tuo.');
        const ally = R().players().find(pl => pl.name === allyName);
        if (!ally || !D().allowsReinforce(player, ally))
            return fail('Il corpo va su una provincia di un alleato (serve un patto di alleanza o rinforzi).');
        if (!onSharedFront(ally, player.id, toId))
            return fail(allyName + ' non ti ha aperto un fronte su ' + R().provinceLabel(to) +
                ': deve prima mostrarti il suo fronte col nemico da qui (sezione Diplomazia).');
        if (!corpsCorridorReach(player, fromId).has(toId))
            return fail('Nessuna catena di terra amica (tua o di un alleato) arriva a ' + R().provinceLabel(to) + '.');

        const mobili = spare(from);
        const ordM = troopOrder(n);
        n = ordM.n;
        if (!(n > 0)) return fail('Indica quanti soldati inviare.');
        const ordErrM = orderFail(from, ordM); if (ordErrM) return ordErrM;
        if (ordM.cann > 0)
            return fail('I cannoni non partono col corpo di spedizione (Tipo B): si spostano solo verso una provincia confinante.');
        if (!mobili) return garrisonFail(from);
        if (n > mobili)
            return fail('Da ' + R().provinceLabel(from) + ' puoi inviarne al massimo ' + mobili + ': uno resta sempre a presidiare.');

        const g = groupLeaving(from, n, ordM.cav, ordM.cann);
        takeGroup(from, g);
        consumePlaced(player, fromId, n);

        // UN CORPO SOLO PER PROVINCIA: un secondo invio nella stessa provincia
        // alleata si SOMMA al primo invece di accodare una voce nuova. Due voci
        // davano due file di pedine sulla mappa (drawCorps le disegna una per
        // voce) e la plancia ne comandava una sola, perche' cerca il corpo con
        // `find(c => c.prov === path.id)`: il secondo restava la', incomandabile.
        const gia = player.corpiSpedizione.find(c => c.prov === toId);
        if (gia) {
            gia.soldati = (gia.soldati || 0) + g.n;
            gia.cav = (gia.cav || 0) + (g.cav || 0);
            gia.cann = (gia.cann || 0) + (g.cann || 0);
            gia.merc = (gia.merc || 0) + (g.merc || 0);
            gia.alleato = allyName;
        } else {
            const id = 'cs' + Date.now().toString(36) + Math.floor(Math.random() * 1000).toString(36);
            player.corpiSpedizione.push({
                id, prov: toId, alleato: allyName,
                soldati: g.n, cav: g.cav || 0, cann: g.cann || 0, merc: g.merc || 0
            });
        }

        E().redrawProvince(from);
        player.spostamentiRimasti = 0;
        player.tipoSpostamento = 'B';
        E().refresh();
        E().save();
        return done(g.n + (g.n === 1 ? ' soldato inviato' : ' soldati inviati') +
            ' come corpo di spedizione a ' + allyName + ' (' + R().provinceLabel(to) +
            '): restano sotto il tuo comando.', { fromId, toId });
    }

    function recallCorps(player, corpoId) {
        const gateErr = corpsMoveGate(player); if (gateErr) return gateErr;
        const lista = Array.isArray(player.corpiSpedizione) ? player.corpiSpedizione : [];
        const idx = lista.findIndex(c => c.id === corpoId);
        if (idx < 0) return fail('Corpo di spedizione non trovato.');
        const corpo = lista[idx];
        const dest = nearestOwnProvince(player.name, corpo.prov);
        if (!dest) return fail('Non hai più province dove far rientrare il corpo: resta al fronte.');
        const to = E().path(dest);
        putGroup(to, { n: corpo.soldati, cav: corpo.cav || 0, cann: corpo.cann || 0, merc: corpo.merc || 0 });
        E().setArmyColor(to, player.color);
        E().redrawProvince(to);
        lista.splice(idx, 1);
        player.spostamentiRimasti = 0;
        player.tipoSpostamento = 'B';
        E().refresh();
        E().save();
        return done('Il corpo di spedizione rientra a ' + R().provinceLabel(to) +
            ' e si rifonde nella guarnigione.', { toId: dest });
    }

    // I corpi di spedizione (di chiunque) che stanno su una certa provincia ospite.
    // `tranne` = un regno da escludere: chi attacca quella provincia non se la
    // trova difesa dai propri uomini (il suo corpo lì resta fermo, non combatte).
    function corpsOn(provId, tranne) {
        const out = [];
        R().players().forEach(pl => {
            if (tranne && pl === tranne) return;
            (pl.corpiSpedizione || []).forEach(c => {
                if (c.prov === provId) out.push({ owner: pl, corpo: c });
            });
        });
        return out;
    }

    // Toglie un corpo dal record del suo regno (caduto o rientrato).
    function removeCorps(owner, corpoId) {
        if (!owner || !Array.isArray(owner.corpiSpedizione)) return;
        const i = owner.corpiSpedizione.findIndex(c => c.id === corpoId);
        if (i >= 0) owner.corpiSpedizione.splice(i, 1);
    }

    // RIENTRO AUTOMATICO (§Diplomazia, regola dell'utente): i corpi di `owner`
    // scelti da `quali` tornano da sé nella provincia del regno più vicina e si
    // rifondono nella guarnigione. Gratis: non è il richiamo del giocatore, non
    // consuma lo spostamento. Senza una via di terra si torna alla Capitale;
    // senza più province il corpo si scioglie. Ritorna [{owner, ospite, prov, n}]
    // (prov null = sciolto).
    function homeCorps(owner, quali) {
        const lista = owner && Array.isArray(owner.corpiSpedizione) ? owner.corpiSpedizione : null;
        const out = [];
        if (!lista) return out;
        for (let i = lista.length - 1; i >= 0; i--) {
            const c = lista[i];
            if (!quali(c)) continue;
            lista.splice(i, 1);
            const dest = nearestOwnProvince(owner.name, c.prov) || homeId(owner);
            const to = dest ? E().path(dest) : null;
            if (to) {
                putGroup(to, { n: c.soldati || 0, cav: c.cav || 0, cann: c.cann || 0, merc: c.merc || 0 });
                E().setArmyColor(to, owner.color);
                E().redrawProvince(to);
            }
            out.push({ owner, ospite: c.alleato, prov: to ? dest : null, n: c.soldati || 0 });
        }
        return out;
    }

    // FINE DEL PATTO: un corpo sta su suolo altrui solo finché un patto concede
    // l'accesso militare (alleanza, alleanza a tempo o rinforzi). Quando fra `a`
    // e `b` non ce n'è più nessuno, i corpi dell'uno presso l'altro — in tutti e
    // due i versi — rientrano a casa. Se resta un altro patto che lo concede
    // (es. scade l'alleanza a tempo ma c'è ancora "rinforzi"), restano dove sono.
    function recallOrphanCorps(a, b) {
        if (!a || !b) return [];
        let out = [];
        [[a, b], [b, a]].forEach(([owner, host]) => {
            if (D().allowsReinforce(owner, host)) return;
            out = out.concat(homeCorps(owner, c => c.alleato === host.name));
        });
        return out;
    }

    // RICONCILIAZIONE: rimpatria i corpi di spedizione rimasti orfani — su suolo
    // altrui senza più un patto che conceda l'accesso militare (alleanza, alleanza
    // a tempo o rinforzi), o il cui ospite non esiste più. recallOrphanCorps agisce
    // sull'istante della scadenza/rottura; questa spazzata, chiamata da beginTurn,
    // recupera gli orfani "storici" e qualunque buco futuro.
    function reconcileOrphanCorps(owner) {
        if (!owner || !Array.isArray(owner.corpiSpedizione) || !owner.corpiSpedizione.length) return [];
        return homeCorps(owner, c => {
            const host = R().players().find(x => x.name === c.alleato);
            return !host || !D().allowsReinforce(owner, host);
        });
    }

    // Avviso al regno del corpo rientrato (pergamena d'inizio turno, pattiAvvisi).
    // `tranne`: chi ha appena agito lo legge già nel messaggio, niente pergamena.
    function noticeCorpsReturn(rientri, patto, tranne) {
        rientri.forEach(r => {
            if (tranne && r.owner === tranne) return;
            pushPactNotice(r.owner, {
                tipo: 'corpoRientrato', patto, conNome: r.ospite, prov: r.prov, uomini: r.n
            });
        });
    }
    // Lo stesso, in chiaro, per il messaggio di chi ha agito.
    function corpsReturnText(rientri, owner) {
        return rientri.filter(r => r.owner === owner).map(r => r.prov
            ? ' Il tuo corpo di spedizione presso ' + r.ospite + ' rientra a ' + labelOf(r.prov) + '.'
            : ' Il tuo corpo di spedizione presso ' + r.ospite + ' non ha dove tornare e si scioglie.').join('');
    }

    // Perdite su un corpo di spedizione: la ventura cade per prima (§5.3); se il
    // corpo si azzera, sparisce dal record del suo regno.
    function applyCorpsLoss(owner, corpo, loss) {
        if (loss <= 0) return;
        const mercLost = Math.min(corpo.merc || 0, loss);
        corpo.merc = (corpo.merc || 0) - mercLost;
        corpo.soldati = Math.max(0, (corpo.soldati || 0) - loss);
        if ((corpo.cav || 0) + (corpo.cann || 0) > corpo.soldati) {
            corpo.cann = Math.min(corpo.cann || 0, corpo.soldati);
            corpo.cav = Math.max(0, Math.min(corpo.cav || 0, corpo.soldati - corpo.cann));
        }
        if (corpo.soldati <= 0) removeCorps(owner, corpo.id);
    }

    // Difesa combinata (§Diplomazia): se il fronte REGGE, le perdite del difensore
    // si ripartiscono in proporzione fra la guarnigione dell'ospite e i corpi di
    // spedizione presenti (ventura per prima in ciascuno). La guarnigione la toglie
    // loseFromPath; i corpi li sfoltisce applyCorpsLoss.
    function splitDefenderLosses(to, corpiQui, hostTroops, corpSold, totalLosses) {
        const totalDef = hostTroops + corpSold;
        if (totalDef <= 0 || totalLosses <= 0) return;
        let remaining = Math.min(totalLosses, totalDef);
        let hostLoss = Math.min(Math.round(totalLosses * hostTroops / totalDef), hostTroops, remaining);
        loseFromPath(to, hostLoss);
        remaining -= hostLoss;
        corpiQui.forEach((c, i) => {
            const size = c.corpo.soldati || 0;
            const last = i === corpiQui.length - 1;
            const loss = last ? remaining : Math.min(Math.round(totalLosses * size / totalDef), size, remaining);
            applyCorpsLoss(c.owner, c.corpo, loss);
            remaining -= loss;
        });
    }

    // ---------- COMANDO DEL CORPO (§Diplomazia) ----------
    // Al proprio turno il corpo è un'armata di B a tutti gli effetti, solo che
    // parte da suolo alleato. Colpisce una provincia NEMICA adiacente alla base
    // ospite — mai l'ospite stesso (niente pugnalata dall'interno). Risolve in un
    // colpo solo come uno sbarco (resolveFullBattle): vinto, la provincia è una
    // testa di ponte di B; perso, i superstiti ripiegano nel corpo.

    // Le mete che un corpo può colpire: le province adiacenti alla base che non
    // sono tue né dell'ospite.
    function corpsAttackTargets(player, corpoId) {
        const corpo = (player.corpiSpedizione || []).find(c => c.id === corpoId);
        if (!corpo) return [];
        return E().landNeighbors(corpo.prov)
            .map(id => E().path(id)).filter(Boolean)
            .filter(p => { const o = E().owner(p); return o !== player.name && o !== corpo.alleato; })
            .map(p => ({ id: p.id, label: R().provinceLabel(p), troops: E().countPiece(p, 'soldato') }));
    }

    function corpsAttack(player, corpoId, toId, rng, tradimento) {
        const turnErr = requirePhase(player, 'attacca'); if (turnErr) return turnErr;
        const corpo = (player.corpiSpedizione || []).find(c => c.id === corpoId);
        if (!corpo) return fail('Corpo di spedizione non trovato.');
        const to = E().path(toId);
        if (!to) return fail('Provincia sconosciuta.');
        if (toId === corpo.prov) return fail('Il corpo non può attaccare la provincia che lo ospita.');
        if (E().owner(to) === corpo.alleato) return fail('Un corpo di spedizione non attacca il proprio ospite.');
        if (E().owner(to) === player.name) return fail('Non puoi attaccare te stesso.');
        if (!E().areLandAdjacent(corpo.prov, toId))
            return fail('Il corpo può colpire solo una provincia adiacente alla sua base.');

        // Non aggressione (§Diplomazia), come l'attacco normale: col consenso o
        // tradendo si può colpire comunque.
        const difRegno = R().players().find(p => p.name === E().owner(to));
        const pattoNonAgg = !!(difRegno && D().grantsNonAggression(player, difRegno));
        const consenso = pattoNonAgg && difRegno ? (consentIndex(difRegno, player.id, toId) >= 0) : false;
        if (pattoNonAgg && !consenso && !tradimento) {
            return fail('Hai un patto con ' + difRegno.name + ': serve il suo consenso per colpire ' +
                R().provinceLabel(to) + ', oppure devi tradire.');
        }

        const engaged = corpo.soldati || 0;
        if (!(engaged > 0)) return fail('Il corpo non ha truppe da impegnare.');
        const mercImp = corpo.merc || 0, cavImp = corpo.cav || 0, cannImp = corpo.cann || 0;

        // Il bersaglio può a sua volta ospitare corpi nemici: difendono con lui.
        const corpiBersaglio = corpsOn(toId, player);
        const corpSoldB = corpiBersaglio.reduce((s, c) => s + (c.corpo.soldati || 0), 0);
        const corpMercB = corpiBersaglio.reduce((s, c) => s + (c.corpo.merc || 0), 0);
        const corpCavB = corpiBersaglio.reduce((s, c) => s + (c.corpo.cav || 0), 0);
        const corpCannB = corpiBersaglio.reduce((s, c) => s + (c.corpo.cann || 0), 0);
        const hostTroopsB = E().countPiece(to, 'soldato');
        const defTroops = hostTroopsB + corpSoldB;
        const fort = GR().defenceBonus(unitsOf([to]));
        const terreno = terrainOf(to);
        const mercDif = E().merc(to) + corpMercB, cavDif = E().cav(to) + corpCavB;
        const cannDif = E().cann(to) + corpCannB;
        const toLabel = R().provinceLabel(to);
        const difensore = E().owner(to) || 'Neutrale';

        const res = RisikoBattle.resolveFullBattle(engaged, defTroops, fort, rng, terrainExp(to),
            mercImp, mercDif, cavImp, cavDif, terreno, GR().generalDefence(unitsOf([to])), 0, cannImp, cannDif);
        if (!res) return fail('Nessuna battaglia possibile.');

        // Tradimento senza consenso: rompe il patto. Col consenso si consuma il
        // permesso una-tantum e il patto resta.
        let corpiDaRientrare = false;
        if (pattoNonAgg && difRegno) {
            const ci = consentIndex(difRegno, player.id, toId);
            if (ci >= 0) difRegno.permessiAttacco.splice(ci, 1);
            else {
                breakPact(player, difRegno.id, null, { tradimento: true, silent: true, corpiDopo: true });
                corpiDaRientrare = true;
            }
        }
        recordAggression(difRegno, to, player.name, res.attackerWins ? 'presa' : 'respinto');

        const gruppo = { n: engaged, merc: mercImp, cav: cavImp, cann: cannImp };
        const arrivati = res.attackerWins ? survivorsOf(gruppo, res.losses) : null;

        let msg, conversione = null;
        if (res.attackerWins) {
            // I corpi nemici sul bersaglio cadono con la provincia.
            corpiBersaglio.forEach(c => removeCorps(c.owner, c.corpo.id));
            // La provincia diventa di B (testa di ponte): i superstiti la presidiano.
            conversione = applyBattleOutcome(player, to, res, hostTroopsB, arrivati);
            // Il corpo si è trasferito nella provincia presa: consumato.
            removeCorps(player, corpo.id);
            msg = 'Il corpo di spedizione conquista ' + toLabel + ': ' + res.attackerSurvivors +
                (res.attackerSurvivors === 1 ? ' superstite' : ' superstiti') +
                ' (testa di ponte, ora tua).' +
                (conversione ? ' La provincia si converte alla tua fede: ' + conversione.label + '.' : '');
        } else {
            // Difesa combinata sul bersaglio (se ospita corpi).
            if (corpiBersaglio.length) {
                splitDefenderLosses(to, corpiBersaglio, hostTroopsB, corpSoldB, defTroops - res.defenderSurvivors);
            } else {
                applyBattleOutcome(player, to, res, defTroops, 0);
            }
            // I superstiti ripiegano nel corpo (resta sulla base ospite).
            const surv = res.attackerSurvivors;
            if (surv > 0) {
                const rit = survivorsOf(gruppo, engaged - surv);
                corpo.soldati = rit.n; corpo.merc = rit.merc; corpo.cav = rit.cav; corpo.cann = rit.cann;
                msg = toLabel + ' ha retto: il corpo perde ' + (engaged - surv) +
                    (engaged - surv === 1 ? ' uomo, ' : ' uomini, ') + surv +
                    (surv === 1 ? ' ripiega' : ' ripiegano') + ' sulla base. Al difensore restano ' +
                    res.defenderSurvivors + '.';
            } else {
                removeCorps(player, corpo.id);
                msg = toLabel + ' ha retto: il corpo di spedizione è distrutto. Al difensore restano ' +
                    res.defenderSurvivors + '.';
            }
        }

        // Come l'attacco normale: rientri per il tradimento e, a provincia presa,
        // un altro tuo corpo che vi stava ospite torna fra i tuoi.
        let rientri = corpiDaRientrare ? recallOrphanCorps(player, difRegno) : [];
        if (res.attackerWins) rientri = rientri.concat(homeCorps(player, c => c.prov === toId));
        noticeCorpsReturn(rientri, null, player);
        msg += corpsReturnText(rientri, player);
        // GUERRA DICHIARATA: anche il corpo di spedizione risponde all'ultimatum,
        // fa entrare in guerra e paga il colpo dopo la resa, come l'attacco normale.
        if (difRegno) { msg += warResaPenalty(player, difRegno); warReplyByAttack(player, difRegno); msg += warEntryByAttack(player, difRegno); }

        E().redrawProvince(to);
        E().redrawRoads();
        E().refresh();
        E().save();
        return done(msg, {
            conversione, battle: res, fromId: corpo.prov, toId, toLabel,
            attaccante: player.name, difensore, coloreAttaccante: player.color,
            conquistata: res.attackerWins, corpoAttacco: true
        });
    }

    // Una strada appartiene al colore di chi l'ha costruita (road.c). Una conquista
    // NON la distrugge da sola: sparisce solo quando ENTRAMBE le province che
    // collega sono passate a un colore diverso da quello della strada (l'utente
    // l'ha chiarito esplicitamente: le costruzioni sopravvivono alla conquista,
    // le strade "di frontiera" restano finché resta almeno un capo del colore giusto).
    function pruneRoadsTouching(provId) {
        E().roads().filter(r => r.a === provId || r.b === provId).forEach(r => {
            const pA = E().path(r.a), pB = E().path(r.b);
            if (!pA || !pB) return;
            const colorA = E().armyColor(pA), colorB = E().armyColor(pB);
            if (colorA !== r.c && colorB !== r.c) E().removeRoad(r.a, r.b);
        });
    }

    // ---------- EDITTO (intervento dell'admin) ----------
    // L'admin non gioca: crea SITUAZIONI. Un editto sposta truppe, assegna
    // province, versa o toglie oro e scorte — cose che nessuna regola concede a
    // un giocatore — e passa comunque da qui, perché questo resta l'unico punto
    // che muta lo stato. Da lì due cose vengono gratis: l'azione porta `prov` e
    // quindi entra nel registro rispettando la nebbia come tutte le altre, e il
    // regno colpito riceve un AVVISO che gli si srotola davanti all'apertura del
    // suo turno. Il punto è proprio questo: la mappa non cambia di nascosto.
    //
    // Nata per le CROCIATE, che nessun regno cristiano può raggiungere via mare
    // con le portate del §9.2: il giocatore raduna l'esercito, l'admin lo
    // trasporta in Terra Santa "per conto del Papa".

    const DECREE_MAX = 12;      // quanti avvisi si conservano per regno

    function decreeNotice(player, info) {
        if (!player) return;
        if (!Array.isArray(player.editti)) player.editti = [];
        player.editti.push(Object.assign({ letto: false, turno: R().turn() }, info));
        // Non si accumulano all'infinito: un regno che non apre mai la plancia
        // non deve trascinarsi dietro cinquanta pergamene.
        while (player.editti.length > DECREE_MAX) player.editti.shift();
    }

    // EDITTO DIFFERITO (oro e scorte, regola dell'utente 2026-10-19): a partita in
    // corso l'editto non tocca lo stato adesso — l'editor dell'admin di norma non è
    // lo scrittore del turno, e il primo snapshot lo cancellerebbe. Va invece nella
    // stessa coda di "🔧 Intervieni sulla partita" (pendingDiff in app.js) e si
    // applica al CAMBIO TURNO, come DELTA sullo stato di quel momento: chi
    // promulga dice "+100", non "porta a 1100", perché nel frattempo il regno può
    // spendere o incassare. Qui si valida e si prepara il pacchetto; lo applica
    // applyDecree.
    function deferDecree(target, o, delta, msg) {
        return done('Editto in coda: ' + msg, {
            editto: true, prov: null, provs: [],
            rinvio: {
                playerId: target.id, delta,
                notizia: { titolo: o.titolo || 'Editto', testo: o.testo || msg, prov: null }
            }
        });
    }

    // Applica un editto differito (lo chiama applyAdminDiff al cambio turno).
    // IDEMPOTENTE: l'avviso porta l'id dell'editto, e se è già fra gli editti del
    // regno il delta non si somma una seconda volta — un intervento può
    // ripresentarsi sul suo canale prima che la cancellazione arrivi.
    function applyDecree(rec) {
        if (!rec || !rec.delta) return false;
        const target = R().players().find(p => p.id === rec.playerId);
        if (!target) return false;
        if (rec.id && (target.editti || []).some(e => e && e.edittoId === rec.id)) return false;
        const d = rec.delta;
        if (typeof d.monete === 'number') target.monete = Math.max(0, (target.monete || 0) + d.monete);
        if (d.scorte) {
            if (!target.scorte) target.scorte = GR().emptyScorte();
            Object.keys(d.scorte).forEach(k => {
                target.scorte[k] = Math.max(0, (target.scorte[k] || 0) + (d.scorte[k] || 0));
            });
        }
        decreeNotice(target, Object.assign({}, rec.notizia || {}, { edittoId: rec.id || null }));
        return true;
    }

    // Le truppe appartengono a chi possiede la PROVINCIA (come le navi, §9.2):
    // `data-pc-color` è solo la bandiera che si vede. Perciò posare soldati su
    // una provincia altrui non li consegna a nessuno — chi promulga un editto
    // deve saperlo, e la funzione glielo dice invece di far finta di niente.
    function decree(opts) {
        if (!R().isAdmin || !R().isAdmin()) return fail('Solo l\'admin può promulgare un editto.');

        const o = opts || {};
        const players = R().players();
        const target = (o.playerId !== null && o.playerId !== undefined)
            ? players.find(p => p.id === +o.playerId) : null;
        const n = Math.floor(o.n || 0);
        const from = o.fromId ? E().path(o.fromId) : null;
        const to = o.toId ? E().path(o.toId) : null;
        if (o.fromId && !from) return fail('Provincia di partenza sconosciuta.');
        if (o.toId && !to) return fail('Provincia d\'arrivo sconosciuta.');

        const tocchi = [];          // province toccate: servono al registro e alla nebbia
        const avvisati = new Set(); // regni a cui è arrivato l'avviso
        let msg = '';
        let esito = null;           // esito della battaglia, se l'editto è uno sbarco

        if (o.azione === 'truppe') {
            if (n <= 0) return fail('Indica quanti uomini.');
            if (!from && !to) return fail('Indica almeno una provincia.');
            let mossi = n;
            let mercMossi = 0;      // ventura prelevata insieme agli uomini (§5.3)
            let cavMossi = 0;       // e cavalieri (partono per primi)
            let cannMossi = 0;      // i cannoni invece restano a casa di default
            if (from) {
                // Anche un editto rispetta il presidio minimo (§5): una provincia
                // non resta mai sguarnita, nemmeno per volere del Papa.
                const disponibili = GR().spendableTroops(E().countPiece(from, 'soldato'));
                mossi = Math.min(n, disponibili);
                if (mossi <= 0) return fail('In ' + R().provinceLabel(from) + ' non ci sono uomini da prelevare (ne resta sempre 1 di presidio).');
                // Nemmeno il Papa sceglie chi imbarcare: parte la quota che c'è.
                const g = groupLeaving(from, mossi);
                mercMossi = g.merc; cavMossi = g.cav; cannMossi = g.cann;
                takeGroup(from, g);
                E().redrawProvince(from);
                tocchi.push(from.id);
            }
            const suaGia = to && target && E().owner(to) === target.name;
            // SBARCO: le truppe non ricevono la provincia in regalo, se la
            // PRENDONO. È la stessa battaglia dell'attacco normale — terreno del
            // difensore e bonus delle sue costruzioni compresi (§9) — solo senza
            // i vincoli di adiacenza e di carico, perché il trasporto lo fa il
            // Papa. Vinta, la provincia è del regno e dal turno dopo la gestisce
            // lui; persa, quegli uomini non tornano.
            if (to && target && !suaGia && o.modo !== 'consegna') {
                const defTroops = E().countPiece(to, 'soldato');
                const fort = GR().defenceBonus(unitsOf([to]));
                const difensore = E().owner(to) || 'Neutrale';
                const mercDif = E().merc(to);
                const cavDif = E().cav(to);
                const cannDif = E().cann(to);
                const res = RisikoBattle.resolveFullBattle(mossi, defTroops, fort, null, terrainExp(to),
                    mercMossi, mercDif, cavMossi, cavDif, terrainOf(to), GR().generalDefence(unitsOf([to])), 0,
                    cannMossi, cannDif);
                if (!res) return fail('Nessuna battaglia possibile.');
                const arrivati = res.attackerWins
                    ? survivorsOf({ n: mossi, merc: mercMossi, cav: cavMossi, cann: cannMossi }, res.losses) : null;
                const mercArrivati = arrivati ? arrivati.merc : 0;
                const conversione = applyBattleOutcome(target, to, res, defTroops, arrivati);
                E().redrawProvince(to);
                E().redrawRoads();
                tocchi.push(to.id);

                // Lo sbarco è TOTALE (§9.2): nessuna ripartizione dei superstiti,
                // chi scende resta a terra. Vale per la crociata come per la nave.
                esito = {
                    battle: res, engaged: mossi, defTroops, fort,
                    mercImpegnati: mercMossi, mercDifensore: mercDif, mercArrivati,
                    cavImpegnati: cavMossi, cavDifensore: cavDif, cavArrivati: arrivati ? arrivati.cav : 0,
                    cannImpegnati: cannMossi, cannDifensore: cannDif, cannArrivati: arrivati ? arrivati.cann : 0,
                    terreno: terrainOf(to), viaMare: true, scafo: null,
                    fromId: from ? from.id : null, toId: to.id,
                    fromLabel: from ? R().provinceLabel(from) : null,
                    toLabel: R().provinceLabel(to),
                    attaccante: target.name, difensore,
                    coloreAttaccante: target.color,
                    coloreDifensore: (players.find(p => p.name === difensore) || {}).color || null,
                    perditeAttaccante: res.attackerWins ? res.losses : mossi,
                    perditeDifensore: res.attackerWins ? defTroops : (defTroops - res.defenderSurvivors),
                    superstiti: res.attackerWins ? res.attackerSurvivors : res.defenderSurvivors,
                    conquistata: res.attackerWins, bottino: res.bottino || 0,
                    richiedeConquista: false, conversione
                };
                msg = res.attackerWins
                    ? 'Sbarco riuscito a ' + R().provinceLabel(to) + ': ' + res.attackerSurvivors +
                      (res.attackerSurvivors === 1 ? ' superstite' : ' superstiti') +
                      ' (' + res.losses + ' caduti). La provincia è di ' + target.name + '.' + conquestExtrasText(res).replace('è tuo', 'va a ' + target.name) +
                      (conversione ? ' La provincia si converte alla fede di ' + target.name + ': ' + conversione.label + '.' : '')
                    : R().provinceLabel(to) + ' ha retto: ' +
                      (mossi === 1 ? 'l\'unico uomo sbarcato è perduto' : 'i ' + mossi + ' uomini sbarcati sono perduti') +
                      ', al difensore ne restano ' + res.defenderSurvivors + '.';

            } else if (to) {
                // CONSEGNA: le truppe si posano e basta. Serve quando la provincia
                // è già del regno (rinforzo) o quando l'admin vuole regalarla.
                let convConsegna = null;
                if (o.modo === 'consegna' && target && !suaGia) {
                    const fedeNuova = imposedFaithOf(target);
                    E().setOwner(to, target.name);
                    E().setArmyColor(to, target.color);
                    pruneRoadsTouching(to.id);
                    pruneDeadRoutes();
                    convConsegna = handOver(target, to, fedeNuova);   // la fede segue la spada (§religione)
                }
                E().addPiece(to, 'soldato', mossi);
                E().addMerc(to, mercMossi);   // la ventura arriva con gli uomini (§5.3)
                E().addCav(to, cavMossi);     // e la cavalleria
                E().addCann(to, cannMossi);   // e i cannoni
                if (target && E().owner(to) === target.name) E().setArmyColor(to, target.color);
                E().redrawProvince(to);
                tocchi.push(to.id);
                msg = from
                    ? mossi + (mossi === 1 ? ' uomo trasferito da ' : ' uomini trasferiti da ') +
                      R().provinceLabel(from) + ' a ' + R().provinceLabel(to) + '.'
                    : mossi + ' uomini compaiono in ' + R().provinceLabel(to) + '.';
                if (convConsegna) {
                    msg += ' ' + R().provinceLabel(to) + ' si converte alla fede di ' +
                           target.name + ': ' + convConsegna.label + '.';
                }
                // L'avvertimento che conta: soldati su una provincia che non è del
                // regno non sono suoi, e non ci potrà fare niente.
                if (target && E().owner(to) !== target.name) {
                    msg += ' Attenzione: ' + R().provinceLabel(to) + ' non è di ' + target.name +
                           ', quindi quegli uomini non sono a sua disposizione.';
                }
            } else {
                msg = mossi + ' uomini richiamati da ' + R().provinceLabel(from) + '.';
            }

        } else if (o.azione === 'provincia') {
            if (!to) return fail('Indica la provincia da assegnare.');
            const prima = E().owner(to);
            const fedeNuova = imposedFaithOf(target);
            E().setOwner(to, target ? target.name : null);
            E().setArmyColor(to, target ? target.color : null);
            pruneRoadsTouching(to.id);
            pruneDeadRoutes();
            const convProv = handOver(target, to, fedeNuova);   // la fede segue la spada (§religione)
            E().redrawProvince(to);
            tocchi.push(to.id);
            msg = R().provinceLabel(to) + (target ? ' passa a ' + target.name + '.' : ' torna terra di nessuno.');
            if (convProv) {
                msg += ' Si converte alla fede di ' + target.name + ': ' + convProv.label + '.';
            }
            // Cambia padrone: lo deve sapere anche chi la perde.
            const perdente = prima ? players.find(p => p.name === prima) : null;
            if (perdente && (!target || perdente.id !== target.id)) {
                decreeNotice(perdente, {
                    titolo: o.titolo || 'Editto',
                    testo: o.testo || (R().provinceLabel(to) + ' non è più sotto il tuo dominio.'),
                    prov: to.id
                });
                avvisati.add(perdente.id);
            }

        } else if (o.azione === 'oro') {
            if (!target) return fail('Indica il regno.');
            if (!n) return fail('Indica quante monete (negative per toglierle).');
            msg = (n > 0 ? '+' : '') + n + ' monete a ' + target.name + '.';
            if (o.differito) return deferDecree(target, o, { monete: n }, msg);
            target.monete = Math.max(0, (target.monete || 0) + n);

        } else if (o.azione === 'scorte') {
            if (!target) return fail('Indica il regno.');
            const res = o.risorsa;
            if (GR().RES.indexOf(res) < 0) return fail('Risorsa sconosciuta.');
            if (!n) return fail('Indica quante scorte (negative per toglierle).');
            msg = (n > 0 ? '+' : '') + n + ' ' + GR().RES_LABEL[res] + ' a ' + target.name + '.';
            if (o.differito) return deferDecree(target, o, { scorte: { [res]: n } }, msg);
            if (!target.scorte) target.scorte = GR().emptyScorte();
            target.scorte[res] = Math.max(0, (target.scorte[res] || 0) + n);

        } else {
            return fail('Editto sconosciuto.');
        }

        if (target && !avvisati.has(target.id)) {
            // Il testo dell'admin racconta il PERCHÉ; l'esito della battaglia si
            // aggiunge da sé, perché è la parte che il giocatore non può dedurre
            // e che decide cosa si ritrova all'apertura del turno.
            const racconto = [o.testo, esito ? msg : null].filter(Boolean).join('\n\n');
            decreeNotice(target, {
                titolo: o.titolo || 'Editto',
                testo: racconto || msg,
                prov: (esito && esito.toId) || tocchi[0] || null
            });
        }

        E().refresh();
        E().save();
        return done('Editto promulgato. ' + msg,
            Object.assign({ prov: tocchi[0] || null, provs: tocchi, editto: true }, esito || {}));
    }

    // AUTO-TURNO (regola dell'utente, sistema mail): il driver chiude il turno
    // di un giocatore che non è tornato in 6 ore, secondo la sua preferenza.
    //  - 'capitale': tutte le reclute LIBERE nella Capitale (se non regge, cade
    //    la parte in più — le libere non spese restano in serbatoio, si sommano
    //    al turno dopo).
    //  - 'confini': distribuisce le libere ROUND-ROBIN sulle province con almeno
    //    un vicino di terra non mio (le vere frontiere di terra). Un regno tutto
    //    interno ripiega sulle sue province qualunque.
    //  - 'niente'/altro: chiude il turno senza schierare — le obbligatorie le
    //    posa d'ufficio `endTurn` (forcePendingBound), come già faceva.
    // Non passa da `deploy()` per due motivi: (1) quello richiede fase 'schiera',
    // e l'auto-turno può scattare in qualunque fase; (2) può schierare in un
    // punto solo per volta, quindi 'confini' sarebbe N chiamate — qui usiamo
    // `putSoldiers` diretto, che è già l'atto fisico.
    // Distribuisce le reclute LIBERE secondo `mode` ('confini' | 'capitale'):
    // il pezzo comune all'auto-turno del motore e alle due scorciatoie della
    // vista semplice da telefono (`autoDeploy`). Le posate entrano in
    // `schierateTurno` come ogni schieramento, quindi restano ritirabili finché
    // il turno è aperto.
    function distributeFree(player, mode) {
        const dove = [];
        let posate = 0;
        const libere = player.recluteDaSchierare || 0;
        if (!(libere > 0) || (mode !== 'confini' && mode !== 'capitale')) return { posate, dove };
        const owned = E().ownedPaths(player.name);
        let targets = [];
        if (mode === 'capitale') {
            const cap = R().getCapitalPathFor(player);
            if (cap) targets = [cap];
            else if (owned.length) targets = [owned[0]];   // ripiego: primo feudo
        } else {
            const mineIds = new Set(owned.map(p => p.id));
            const frontiere = owned.filter(p =>
                (E().landNeighbors(p.id) || []).some(nId => !mineIds.has(nId)));
            targets = frontiere.length ? frontiere : owned;
        }
        let restanti = libere;
        let i = 0;
        let cicliVuoti = 0;
        while (restanti > 0 && targets.length && cicliVuoti < targets.length) {
            const path = targets[i % targets.length];
            if (roomFor(path) > 0) {
                putSoldiers(player, path, 1);
                placedAt(player, path.id).libere += 1;
                restanti--; posate++;
                if (!dove.includes(path.id)) dove.push(path.id);
                cicliVuoti = 0;
            } else {
                cicliVuoti++;
            }
            i++;
        }
        player.recluteDaSchierare = restanti;
        if (posate) turnLog(player, { az: 'schiera-auto', modo: mode, n: posate, dove: dove.join(', ') });
        return { posate, dove };
    }

    // Vista semplice da telefono: "Tutte ai confini" / "Tutte in Capitale".
    // Solo lo schieramento, il turno resta aperto (è il giocatore che va avanti).
    function autoDeploy(player, mode) {
        const turnErr = requirePhase(player, 'schiera'); if (turnErr) return turnErr;
        if (!(player.recluteDaSchierare > 0)) return fail('Non hai reclute libere da schierare.');
        const { posate, dove } = distributeFree(player, mode);
        if (!posate) return fail(mode === 'capitale'
            ? 'La Capitale non regge altri soldati.'
            : 'Le province di confine non reggono altri soldati.');
        E().refresh();
        E().save();
        return done(posate + (posate === 1 ? ' recluta schierata' : ' reclute schierate') +
            (mode === 'capitale' ? ' in Capitale' : ' ai confini') +
            '. Restano ' + player.recluteDaSchierare + ' libere.', { prov: dove[0] || null, provs: dove });
    }

    function autoPlayTurn(playerId, mode) {
        const player = R().players().find(p => p.id === playerId);
        if (!player) return fail('Regno sconosciuto.');
        if (player.id !== R().turnoDi()) return fail('Non è il turno di ' + player.name + '.');
        // Un turno mai APERTO (beginStamp fermo al decennio prima: niente
        // produzione, cronometro vecchio) non si chiude d'ufficio. Bug di Delhi
        // (turno 35): il cronometro del turno 34 risultava scaduto, l'auto-turno
        // scattò subito e il regno perse reclute ed entrate. Prima va aperto
        // (beginTurn); le 6h ripartono da lì.
        if (player.beginStamp !== R().turn())
            return fail('Il turno di ' + player.name + ' non è ancora stato aperto: niente auto-turno.');

        turnLog(player, { az: 'auto-turno', modo: mode || 'niente' });
        const { posate, dove } = distributeFree(player, mode);

        // Salta ogni requirePhase residuo (nessuno lo fa dopo di qui, ma non voglio
        // che un futuro cambio a `endTurn` lo introduca senza preavviso).
        player.fase = 'sposta';
        const res = endTurn();
        if (res && res.ok === false) return res;
        return done('Turno di ' + player.name + ' concluso' +
            (posate ? ' (auto: ' + posate + (posate === 1 ? ' recluta schierata' : ' reclute schierate') + ' — ' + mode + ')'
                    : ' senza schieramento') + '.',
            { prov: dove[0] || null, provs: dove, auto: mode || 'niente', posate });
    }

    root.GameActions = {
        startGame, prepareGame, beginMatch, beginTurn, endTurn,
        autoPlayTurn,
        canCede, cediPasso, inAttesa,
        autoDeploy,
        // EVENTI STORICI (js/events.js): il calendario datato. Chiamati da endTurn;
        // esposti anche qui per poterli guidare a mano nei test.
        applyEvents, tickEvents,
        decree,
        applyDecree,
        deploy, deployBound, deployAllBound, undeploy, deployKnight,
        build, buildWelfare, maintainWelfare, welfareHubs, buildRoad, moveCapital, resolveCapital, recruit, attack, attackTargets,
        demolish, destroyRoad, destroyMarket, destroyShip,
        // MAGAZZINO E MANUTENZIONE (docs/regole/RISORSE_ECONOMIA.md)
        giftsFor, claimGift,
        upgradeWarehouse, payUpkeep, payTroopGrain, upkeepPreview, upkeepForecast, warehouseCapOf, applyWarehouseCap,
        maintainKingdom, dormantList, isDormant, hullsOf,
        launchExpedition, expeditionTargets, expeditionLand, steerExpedition, advanceExpeditions,
        EXPED_DIRS, EXPED_DIR_LABEL,
        sendSpy, spyTargets, spiesOf,
        hasMarket, marketPath, tradeWithBank, setTax, issueDecree, councilIssued,
        // CITTÀ (docs/regole/CITTA.md): lettura + mutatori del modello città.
        cityHealth, healthOn, healthFrom, healthOf, welfareHubs, cityReport, cityZones, cityModelOn, setCityTax, demolishCity, specializeCity, donateCity,
        canTradeWith, alreadyInContact, queueChatRequest, takeChatRequests,
        proposeTrade, acceptTrade, refuseTrade, cancelTrade,
        tradeInbox, tradeOutbox, expireTrades, tradeHistory,
        // ROTTE COMMERCIALI inter-regno (§7): proposta per araldo, corridoio
        // congelato alla firma, carovana a fine giro, razzia dei terzi.
        relationOf, routeAllowed, routePlan, routeCheck, proposeRoute, acceptRoute, declineRoute, withdrawRoute, cancelRoute,
        routesOf, routeInbox, routesCrossing, setRouteRaid, isRaiding, runTradeRoutes,
        // ROTTE NAVALI: mercato di rotta, dazi agli snodi (js/naval-routes.js).
        navalOn, navalPorts, navalMarkets, navalBoard, navalMarket, navalQuote, navalCheck, straitOwner, straitToll, straitsHeld,
        navalPlace, navalWithdraw, buyLot, fillOrder, setStraitToll, setStraitClosed,
        // DIPLOMAZIA (§Diplomazia): proporre, accettare, rifiutare, rompere i
        // patti; concedere l'attacco a un proprio territorio; far scadere le
        // alleanze a tempo (chiamata da endTurn come expireTrades).
        proposePact, requestDissolve, dissolveRequested, acceptPact, declinePact, breakPact, grantAttack, expirePacts, pactInbox,
        pactRefusedRecently,
        // Contatto via mare: una nave porta l'ambasciatore a chi non confina.
        seaContact, seaContactTargets, seaContactUsed, notaVoce,
        // GUERRA DICHIARATA (§Guerra): conti puri in js/wars.js.
        declareWar, joinWar, leaveWar, surrenderWar, whitePeace, proposeTreaty, answerTreaty, warSubsidy, tickWars, answerWar, ransomWar,
        allWars, openWars, warsOf, warTargets, warJoinable, warAudience, warTakes,
        // A cosa serve l'alleanza: chiedere rinforzi (indicando DOVE servono) e
        // marciare in aiuto in fase d'attacco invece di colpire.
        askReinforcements, cancelHelp, sendReinforcements, helpInbox, helpOutbox, expireHelpRequests,
        conquestPending, resolveConquest,
        moveTargets, moveOrigins, finalMove, generalCanMove, generalMovesDone, GENERAL_MOVES, MOVE_A_CAP, moveCap, cannonsFree,
        ownAdjacent, garrisonNeutrals, neutralRaids,
        sendCorps, recallCorps, corpsOn, isFrontier, corpsAttack, corpsAttackTargets,
        showFront, hideFront, frontEnemies, frontsShownTo, canSendCorpsTo,
        PHASES, PHASE_LABEL, PHASE_HINT, phaseOf, phaseIndex, nextPhase,
        connectedOf, unitsOf, snapshotOf, isMyTurn, productionForecast, stockForecast,
        boundPool, boundTotal, placedPool,
        // VENTURA (§5.3): quanti mercenari ci sono in una provincia e quanti ne
        // partirebbero mandandone via `n`. Plancia e IA pronosticano da qui, così
        // il numero che si legge prima dell'attacco è quello che poi combatte.
        mercOf: (provId) => { const p = E().path(provId); return p ? E().merc(p) : 0; },
        mercEngaged: (provId, n) => { const p = E().path(provId); return p ? mercLeaving(p, n) : 0; },
        // CAVALIERI: quanti ne ha la provincia e quanti partirebbero con n uomini.
        cavOf: (provId) => { const p = E().path(provId); return p ? E().cav(p) : 0; },
        cavEngaged: (provId, n, voluti, cannVoluti) => { const p = E().path(provId); return p ? groupLeaving(p, n, voluti, cannVoluti).cav : 0; },
        mercEngagedWith: (provId, n, voluti, cannVoluti) => { const p = E().path(provId); return p ? groupLeaving(p, n, voluti, cannVoluti).merc : 0; },
        // CANNONI: quanti ne ha la provincia e quanti partirebbero con n uomini
        // (restano a casa di default: servono `cannVoluti` espliciti per muoversi).
        cannOf: (provId) => { const p = E().path(provId); return p ? E().cann(p) : 0; },
        cannEngaged: (provId, n, voluti, cannVoluti) => { const p = E().path(provId); return p ? groupLeaving(p, n, voluti, cannVoluti).cann : 0; }
    };

    // IL REGNO SI RILEGGE DAL VIVO a ogni chiamata (bug della Francia, turno 11:
    // conquistata Lebanon, la scelta post-invasione non è uscita). Online ogni
    // snapshot in arrivo RICREA i record dei regni (mergePlayerData), ma chi
    // chiama tiene spesso il record di prima: la plancia lo cattura quando apre il
    // cursore d'ordine, un bot lo tiene fra un `yield` e l'altro. L'azione mutava
    // allora un oggetto ormai fuori dallo stato — la provincia passava di mano
    // (sta sulla mappa), ma la presa in sospeso, il bottino e ogni altro campo del
    // regno finivano nel vuoto, e la modale leggeva il record nuovo, senza presa.
    // Qui, nell'unica porta d'ingresso, un record di regno non più vivo si scambia
    // con quello attuale dello stesso id: chi chiama non deve saperlo.
    function liveArg(a) {
        if (!a || typeof a !== 'object' || Array.isArray(a) || typeof a.name !== 'string') return a;
        const r = R();
        if (!r || typeof r.players !== 'function') return a;
        const live = r.players().find(p => p.id === a.id);
        return (live && live !== a && live.name === a.name) ? live : a;
    }
    // ---------- REGISTRO DEL TURNO: le regole per azione ----------
    // Ogni voce riceve (argomenti, esito, fotografia di prima, regno) e dice cosa
    // ricordare. L'involucro qui sotto aggiunge da sé la fase e il `delta` di
    // monete e scorte (quel che l'azione è costata, o ha reso). Si registra solo
    // un'azione RIUSCITA: un tentativo rifiutato non ha cambiato niente.
    const pct = x => (typeof x === 'number' ? Math.round(x * 100) : null);
    const numOf = x => (x && typeof x === 'object') ? x.n : x;
    function placedSum(pre, pl, provId) {
        const a = (pre.placed[provId] || {}), b = ((pl.schierateTurno || {})[provId] || {});
        return ((a.libere || 0) + (a.vincolate || 0)) - ((b.libere || 0) + (b.vincolate || 0));
    }
    function battleLog(az, r) {
        const b = r.battle || {};
        const v = {
            az, da: r.fromId, verso: r.toId, dif: r.difensore,
            A: r.engaged, mercA: r.mercImpegnati, cavA: r.cavImpegnati, cannA: r.cannImpegnati,
            D: r.defTroops, mercD: r.mercDifensore, cavD: r.cavDifensore, cannD: r.cannDifensore,
            mura: r.fort, ter: r.terreno, mare: r.viaMare || null,
            persiA: r.perditeAttaccante, persiD: r.perditeDifensore, sup: r.superstiti
        };
        if (r.intermedio) {
            v.esito = r.vittoria ? 'primo attacco vinto' : 'primo attacco perso';
            v.Pdopo = pct(b.P_next);      // pronostico del secondo attacco, tutti i superstiti
        } else {
            v.esito = r.conquistata ? 'presa' : 'respinto';
            // P = il pronostico che il giocatore leggeva (ventura alla media);
            // Peff = la probabilità del tiro vero, dopo la tenuta della ventura.
            if (typeof RisikoBattle !== 'undefined' && RisikoBattle.winForecast && r.engaged) {
                v.P = pct(RisikoBattle.winForecast(r.engaged, (r.defTroops || 0) + (r.fort || 0) + (b.genD || 0), b.esponente,
                    r.mercImpegnati, r.mercDifensore, r.cavImpegnati, r.cavDifensore, r.fort, r.terreno,
                    r.cannImpegnati, r.cannDifensore).p);
            }
            v.Peff = pct(b.P_A);
            if (v.Peff === v.P) delete v.Peff;
        }
        if (r.bottino) v.bottino = r.bottino;
        if (b.tesoro) v.tesoro = b.tesoro;
        if (b.eliminato) v.eliminato = b.eliminato;
        return v;
    }
    const TURN_LOG = {
        deploy:        (a) => ({ az: 'schiera', p: a[1], n: Math.floor(a[2]) }),
        deployBound:   (a, r, pre, pl) => ({ az: 'schiera-vincolate', p: a[1],
                                             n: (pre.bound[a[1]] || 0) - ((pl.recluteVincolate || {})[a[1]] || 0) }),
        deployAllBound:(a, r, pre, pl) => ({ az: 'schiera-vincolate', n: pre.vinc - boundTotal(pl) }),
        undeploy:      (a, r, pre, pl) => ({ az: 'ritira', p: a[1], n: placedSum(pre, pl, a[1]) }),
        deployKnight:  (a, r, pre, pl) => ({ az: 'schiera-cavalieri', p: a[1], n: pre.cav - (pl.cavalieriDaSchierare || 0) }),
        build:         (a) => ({ az: 'costruisci', p: a[1], cosa: a[2] }),
        buildWelfare:  (a) => ({ az: 'felicita', cosa: a[1] }),
        buildRoad:     (a) => ({ az: 'strada', p: a[1], p2: a[2] }),
        recruit:       (a) => ({ az: 'recluta', p: a[1], cosa: a[2] }),
        demolish:      (a) => ({ az: 'demolisci', p: a[1], cosa: a[2] }),
        destroyRoad:   (a) => ({ az: 'demolisci-strada', p: a[1], p2: a[2] }),
        destroyMarket: (a) => ({ az: 'demolisci', p: a[1], cosa: 'mercato' }),
        destroyShip:   (a) => ({ az: 'demolisci', p: a[1], cosa: a[2] }),
        demolishCity:  (a) => ({ az: 'demolisci', p: a[1], cosa: 'citta' }),
        moveCapital:   (a) => ({ az: 'sposta-capitale', p: a[1] }),
        upgradeWarehouse: () => ({ az: 'magazzino' }),
        payUpkeep:     () => ({ az: 'manutenzione' }),
        claimGift:     (a) => ({ az: 'dono', id: a[1] }),
        payTroopGrain: (a) => ({ az: a[1] === 'bestiame' ? 'nutri-cavalieri' : 'sfama-truppe' }),
        tradeWithBank: (a) => ({ az: 'banca', dai: a[1], prendi: a[2], n: a[3] }),
        sendSpy:       (a) => ({ az: 'spia', p: a[1] }),
        setTax:        (a) => ({ az: 'tasse', livello: a[1] }),
        issueDecree:   (a) => ({ az: 'decreto', id: a[1], p: a[2] }),
        attack:        (a, r) => battleLog('attacca', r),
        expeditionLand:(a, r) => battleLog('approdo', r),
        corpsAttack:   (a, r) => {
            const b = r.battle || {};
            return { az: 'attacco-corpo', corpo: a[1], da: r.fromId, verso: r.toId, dif: r.difensore,
                     esito: r.conquistata ? 'presa' : 'respinto', Peff: pct(b.P_A),
                     D: typeof b.Deff === 'number' ? b.Deff - (b.fort || 0) : null, mura: b.fort };
        },
        resolveConquest: (a, r, pre) => ({ az: 'occupa', da: pre.conquista && pre.conquista.fromId,
                                           verso: pre.conquista && pre.conquista.toId,
                                           sup: pre.conquista && pre.conquista.superstiti, restano: numOf(a[1]) }),
        finalMove:     (a) => ({ az: 'sposta', da: a[1], verso: a[2], n: numOf(a[3]),
                                 cav: (a[3] && typeof a[3] === 'object') ? a[3].cav : null,
                                 cann: (a[3] && typeof a[3] === 'object') ? a[3].cann : null,
                                 generale: !!a[5] }),
        launchExpedition: (a) => ({ az: 'salpa', da: a[1], dir: a[2], n: numOf(a[3]) }),
        sendCorps:     (a) => ({ az: 'corpo', da: a[1], verso: a[2], n: numOf(a[3]) }),
        recallCorps:   (a) => ({ az: 'richiama-corpo', corpo: a[1] }),
        sendReinforcements: (a) => ({ az: 'rinforzi', da: a[1], verso: a[2], n: numOf(a[3]) })
    };
    function logPre(pl) {
        return {
            monete: pl.monete || 0,
            scorte: Object.assign({}, pl.scorte || {}),
            vinc: boundTotal(pl),
            bound: Object.assign({}, pl.recluteVincolate || {}),
            cav: pl.cavalieriDaSchierare || 0,
            placed: JSON.parse(JSON.stringify(pl.schierateTurno || {})),
            conquista: pl.conquista ? Object.assign({}, pl.conquista) : null,
            f: pl.fase || null
        };
    }
    function logDelta(pre, pl) {
        const d = {};
        const dm = (pl.monete || 0) - pre.monete;
        if (dm) d.monete = dm;
        Object.keys(Object.assign({}, pre.scorte, pl.scorte || {})).forEach(k => {
            const x = ((pl.scorte || {})[k] || 0) - (pre.scorte[k] || 0);
            if (x) d[k] = x;
        });
        return Object.keys(d).length ? { delta: d } : {};
    }

    const API = root.GameActions;
    Object.keys(API).forEach(k => {
        const fn = API[k];
        if (typeof fn !== 'function') return;
        const regola = TURN_LOG[k];
        API[k] = function () {
            const args = Array.prototype.map.call(arguments, liveArg);
            const pl = (regola && args[0] && typeof args[0] === 'object') ? args[0] : null;
            const pre = pl ? logPre(pl) : null;
            const res = fn.apply(this, args);
            // Il registro non deve MAI far fallire un'azione già compiuta.
            if (pre && res && res.ok) {
                try {
                    turnLog(pl, Object.assign({ f: pre.f }, regola(args, res, pre, pl) || {}, logDelta(pre, pl)));
                } catch (e) { console.warn('Registro del turno:', e); }
            }
            return res;
        };
    });
    // Lettura del registro (console, admin, strumenti): le voci di un regno,
    // facoltativamente solo quelle di un turno.
    API.turnLogOf = function (playerOrId, turno) {
        const pl = (playerOrId && typeof playerOrId === 'object') ? liveArg(playerOrId)
            : R().players().find(p => String(p.id) === String(playerOrId) || p.name === playerOrId);
        const reg = (pl && Array.isArray(pl.registro)) ? pl.registro : [];
        return turno == null ? reg.slice() : reg.filter(v => v.t === turno);
    };

})(typeof window !== 'undefined' ? window : globalThis);
