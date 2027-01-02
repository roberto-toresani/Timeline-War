// ============================================================
// GUERRA DICHIARATA — conti puri (docs/regole/DIPLOMAZIA_FEDE.md § Guerra).
//
// Un regno dichiara guerra a un altro con cui è in contatto. Gli altri regni
// in contatto con l'uno o l'altro possono schierarsi. Ogni partecipante matura
// una QUOTA a ogni turno di guerra: 100 il capo di schieramento, 50 l'alleato
// (da quando si è schierato). A guerra finita chi perde paga le sue quote, e il
// totale (il BOTTINO) si spartisce fra i vincitori in proporzione alle loro.
//
// Fine: RESA di un capo (è l'unico modo di perdere), oppure PACE BIANCA nei
// primi 2 turni, se tutti e due i capi la vogliono. L'alleato può RITIRARSI
// gratis quando vuole: la sua quota si congela; se il suo lato perde la paga,
// se vince non incassa. Chi non può pagare subito va a DEBITO: si preleva
// d'obbligo, al massimo 200 monete a turno.
//
// Questo file è PURO: legge i record di guerra, non muta niente e non tocca il
// DOM. Chi dichiara/si schiera/si arrende passa da game-actions.js.
//
// DOVE VIVE una guerra: sul record dell'AGGRESSORE, `player.guerre = [rec]`:
//   { id, nome, dal, aggr, dif,
//     membri: [{ id, lato: 'A'|'B', capo, dal, entrato, ritiro }],
//              // entrato = turno del primo attacco (alleati), null = solo schierato;
//              // ritiro = turno o null
//     paceDa: idCapo | null,                                 // pace bianca proposta
//     risposta: null | turno, attese: n,                     // ultimatum al difensore
//     fine: null | { turno, vince: 'A'|'B'|null, bianca, penalizzati: [] } }
// Lato A = aggressore, lato B = aggredito.
// ============================================================

(function (root) {
    'use strict';

    const LEADER_QUOTA = 100;     // monete / turno, capo di schieramento
    const ALLY_QUOTA = 50;        // monete / turno, alleato
    const WHITE_PEACE_TURNS = 2;  // pace bianca solo nei primi N turni di guerra (utente 2026-12-08)
    const RESA_PRESTIGE = 2;      // attaccare lo sconfitto subito dopo la resa
    const RESA_TURNS = 2;         // ...entro questi turni dopo la resa (regola dell'utente 2026-12-02)
    const DEBT_MAX = 200;         // prelievo massimo di debito per turno
    // ULTIMATUM (regola dell'utente 2026-12-08): chi subisce la dichiarazione
    // deve RISPONDERE entro i suoi prossimi REPLY_TURNS turni:
    //  - PAGA RANSOM: è una resa — l'aggressore incassa e, se poi lo attacca
    //    entro RESA_TURNS, perde RESA_PRESTIGE come dopo ogni resa;
    //  - ACCETTA (o attacca l'aggressore): i RANSOM diventano il bottino di
    //    partenza (`war.base`, sulla quota di ciascun capo) che poi cresce;
    //  - SILENZIO: allo scadere paga RANSOM d'ufficio, e attaccarlo dopo è gratis.
    const REPLY_TURNS = 2;
    const RANSOM = 300;
    // PREMI DI GUERRA (regola dell'utente 2026-12-25): solo nelle guerre con
    // `war.premi` — quelle dichiarate prima finiscono con le regole di allora.
    // `war.prese = {A: [prov], B: [prov]}`: province DIVERSE tolte al nemico.
    //  - vittoria PIENA (dal FULL_TURNS° turno, con FULL_TAKEN province): +5;
    //  - vittoria facile (riscatto, silenzio, resa prima di allora): +1;
    //  - pace negoziata: +2 a chi incassa, solo se varrebbe una vittoria piena
    //    (o due amici si passerebbero prestigio per una moneta); 0 a chi paga;
    //  - sconfitto: −2 il capo, −1 l'alleato; col riscatto −1 il solo capo.
    const WAR_BOUNTY = 100;       // monete per provincia tolta al nemico di guerra
    const FULL_TURNS = 3;
    const FULL_TAKEN = 2;
    const PRESTIGE_WIN = 5;
    const PRESTIGE_EASY = 1;
    const PRESTIGE_TREATY = 2;
    const PRESTIGE_ALLY_WIN = 2;
    const PRESTIGE_LOSS = 2;
    const PRESTIGE_RANSOM_LOSS = 1;
    const PRESTIGE_ALLY_LOSS = 1;
    // NOME DELLO SCHIERAMENTO (regola dell'utente): "Alleanza polacco-svedese",
    // "franco-spagnola", "unghero-germanica". Per ogni regno: la forma che fa
    // da PRIMO pezzo del composto e l'aggettivo femminile che lo CHIUDE.
    const ETNONIMI = {
        'Impero Persiano':       ['persiano', 'persiana'],
        'Ducato di Polonia':     ['polacco', 'polacca'],
        'Ducato di Ungheria':    ['unghero', 'ungherese'],
        'Emirato dei Mori':      ['moro', 'moresca'],
        'Impero Bizantino':      ['bizantino', 'bizantina'],
        'Impero Giapponese':     ['nippo', 'giapponese'],
        "Impero d'Etiopia":      ['etiope', 'etiope'],
        'Impero del Mali':       ['maliano', 'maliana'],
        'Mongoli':               ['mongolo', 'mongola'],
        'Impero Azteco':         ['azteco', 'azteca'],
        'Città Maya':            ['maya', 'maya'],
        'Confederazione Muisca': ['muisca', 'muisca'],
        'Impero Inca':           ['inca', 'inca'],
        'Tribù Tupi-Guaraní':    ['tupi', 'tupi'],
        'Popolo Mapuche':        ['mapuche', 'mapuche'],
        'Regno di Ayutthaya':    ['siamo', 'siamese'],
        'Impero Cinese':         ['sino', 'cinese'],
        'Regno di Bulgaria':     ['bulgaro', 'bulgara'],
        'Impero di Spagna':      ['ispano', 'spagnola'],
        'Regno di Danimarca':    ['danese', 'danese'],
        'Regno di Francia':      ['franco', 'francese'],
        'Regno di Inghilterra':  ['anglo', 'inglese'],
        'Regno di Norvegia':     ['norvegese', 'norvegese'],
        'Regno di Portogallo':   ['luso', 'portoghese'],
        'Regno di Svezia':       ['svedese', 'svedese'],
        'Sacro Romano Impero':   ['germano', 'germanica'],
        'Sultanato Selgiuchide': ['turco', 'turca'],
        'Sultanato di Delhi':    ['indo', 'indiana'],
        "Gran Ducato di Mosca":  ['russo', 'russa']
    };
    // Regno sconosciuto: l'ultima parola del nome, minuscola, per entrambi i pezzi.
    function etnonimo(nome) {
        if (ETNONIMI[nome]) return ETNONIMI[nome];
        const w = String(nome || '').trim().split(/\s+/).pop().toLowerCase();
        return [w, w];
    }
    const NAME_MAX = 3;   // oltre tre regni il nome diventa illeggibile: "+N"
    // `nomi`: il capo per primo, poi gli alleati nell'ordine in cui sono entrati.
    function allianceName(nomi) {
        const lista = (nomi || []).filter(Boolean);
        if (!lista.length) return '';
        if (lista.length === 1) return lista[0];
        const usati = lista.slice(0, NAME_MAX);
        const pezzi = usati.map((n, i) => etnonimo(n)[i === usati.length - 1 ? 1 : 0]);
        const extra = lista.length - usati.length;
        return 'Alleanza ' + pezzi.join('-') + (extra > 0 ? ' (+' + extra + ')' : '');
    }

    const same = (a, b) => String(a) === String(b);
    const other = lato => (lato === 'A' ? 'B' : 'A');

    // INGRESSO IN GUERRA (regola dell'utente 2026-12-09): schierarsi è solo
    // una dichiarazione d'intenti; l'alleato ENTRA col primo attacco contro lo
    // schieramento nemico (`entrato` = quel turno). I capi sono in guerra dalla
    // dichiarazione. Un alleato senza il campo (guerre di prima) vale entrato
    // dal turno in cui si è schierato.
    function entryOf(m) {
        if (!m) return null;
        if (m.capo || m.entrato === undefined) return m.dal;
        return m.entrato;
    }
    function entered(m) { return entryOf(m) != null; }
    // Quanti turni di guerra ha contato un membro: dal turno in cui è entrato
    // fino a `turn` (o al ritiro, o alla fine della guerra), estremi compresi.
    function turnsOf(war, m, turn) {
        const da = entryOf(m);
        if (da == null) return 0;
        let fino = turn;
        if (m.ritiro != null) fino = Math.min(fino, m.ritiro);
        if (war.fine) fino = Math.min(fino, war.fine.turno);
        return Math.max(0, fino - da + 1);
    }
    function rateOf(m) { return m.capo ? LEADER_QUOTA : ALLY_QUOTA; }
    function quotaOf(war, m, turn) {
        return turnsOf(war, m, turn) * rateOf(m) + (m.capo ? (war.base || 0) : 0);
    }

    // Turni di guerra trascorsi (il turno della dichiarazione è il primo).
    function warTurns(war, turn) {
        const fino = war.fine ? war.fine.turno : turn;
        return Math.max(0, fino - war.dal + 1);
    }
    function sideOf(war, playerId) {
        const m = (war.membri || []).find(x => same(x.id, playerId));
        return m ? m.lato : null;
    }
    // Due regni sono in guerra fra loro se, in una guerra aperta, stanno su
    // lati opposti, entrambi entrati e non ritirati (capi o alleati che hanno
    // già attaccato). Serve al rapporto diplomatico (−30, diplomacy.js).
    function atWarBetween(wars, aId, bId) {
        return (wars || []).some(w => {
            if (!w || w.fine) return false;
            const a = memberOf(w, aId), b = memberOf(w, bId);
            return !!(a && b && a.lato !== b.lato && active(a) && active(b) && entered(a) && entered(b));
        });
    }
    // Stesso lato di una guerra aperta, entrambi entrati e non ritirati.
    function alliedInWar(wars, aId, bId) {
        return (wars || []).some(w => {
            if (!w || w.fine) return false;
            const a = memberOf(w, aId), b = memberOf(w, bId);
            return !!(a && b && a.lato === b.lato && active(a) && active(b) && entered(a) && entered(b));
        });
    }
    function memberOf(war, playerId) {
        return (war.membri || []).find(x => same(x.id, playerId)) || null;
    }
    function leaderOf(war, lato) { return lato === 'A' ? war.aggr : war.dif; }
    function members(war, lato) { return (war.membri || []).filter(m => m.lato === lato); }
    function active(m) { return m.ritiro == null; }

    // Quanto pesa ogni lato adesso: somma delle quote (anche congelate).
    function sideTotal(war, lato, turn) {
        return members(war, lato).reduce((s, m) => s + quotaOf(war, m, turn), 0);
    }

    // Aspetta ancora la risposta del difensore? `risposta` manca sulle guerre
    // nate prima della regola: valgono come già accettate.
    function awaitingReply(war) { return !!war && !war.fine && war.risposta === null; }
    // Turni del difensore ancora a disposizione per rispondere (lui compreso il corrente).
    function replyTurnsLeft(war) { return Math.max(0, REPLY_TURNS - (war.attese || 0)); }

    // Pace bianca ancora possibile?
    function whitePeaceOpen(war, turn) {
        return !war.fine && warTurns(war, turn) <= WHITE_PEACE_TURNS;
    }

    // Conti della resa: chi paga quanto e a chi va.
    //  payers    — tutto il lato perdente, ritirati compresi (quota congelata)
    //  receivers — il lato vincente SENZA i ritirati, con il peso della quota
    function settlement(war, vince, turn) {
        const perde = other(vince);
        const payers = members(war, perde)
            .map(m => ({ id: m.id, dovuto: quotaOf(war, m, turn) }))
            .filter(p => p.dovuto > 0);
        const receivers = members(war, vince).filter(active)
            .map(m => ({ id: m.id, peso: quotaOf(war, m, turn), capo: !!m.capo }))
            .filter(r => r.peso > 0);
        const bottino = payers.reduce((s, p) => s + p.dovuto, 0);
        return { vince, perde, payers, receivers, bottino };
    }

    // PACE NEGOZIATA (regola dell'utente 2026-12-14): in qualunque turno un
    // capo propone una cifra; se l'altro capo accetta la guerra finisce e paga
    // solo quella. La paga il lato `pagaLato`, diviso fra i suoi membri in
    // proporzione alle loro quote (ritirati compresi, come nella resa); la
    // incassa l'altro lato come un bottino. Non è una resa: niente −2 prestigio
    // per chi attacca dopo. Il massimo è il bottino pieno del lato che paga.
    function treatyMax(war, pagaLato, turn) { return sideTotal(war, pagaLato, turn); }
    function treatySettlement(war, pagaLato, importo, turn) {
        const s = settlement(war, other(pagaLato), turn);
        const tot = s.payers.reduce((a, p) => a + p.dovuto, 0);
        const cifra = Math.max(0, Math.min(Math.round(importo) || 0, tot));
        let dato = 0;
        const payers = s.payers.map(p => {
            const d = tot > 0 ? Math.floor(cifra * p.dovuto / tot) : 0;
            dato += d;
            return { id: p.id, dovuto: d };
        });
        if (payers.length && cifra > dato) {
            const capo = leaderOf(war, pagaLato);
            const i = Math.max(0, payers.findIndex(p => same(p.id, capo)));
            payers[i].dovuto += cifra - dato;
        }
        return { vince: s.vince, perde: s.perde, payers: payers.filter(p => p.dovuto > 0),
            receivers: s.receivers, bottino: cifra };
    }

    // Divide `amount` (intero) fra i ricevitori in proporzione al peso. Gli
    // spiccioli dell'arrotondamento vanno al capo, così il totale torna sempre.
    function split(amount, receivers) {
        const out = receivers.map(r => ({ id: r.id, parte: 0 }));
        const tot = receivers.reduce((s, r) => s + r.peso, 0);
        if (!(amount > 0) || !(tot > 0)) return out;
        let dato = 0;
        receivers.forEach((r, i) => { out[i].parte = Math.floor(amount * r.peso / tot); dato += out[i].parte; });
        const iCapo = Math.max(0, receivers.findIndex(r => r.capo));
        out[iCapo].parte += amount - dato;
        return out;
    }

    // `winnerId` toglie una provincia a `loserId`: vale il premio di guerra?
    // Chi attacca basta che sia schierato (l'attacco stesso lo fa entrare);
    // chi perde la terra dev'essere un capo o un alleato già entrato.
    function takesInWar(war, winnerId, loserId) {
        return !!(war && war.premi && opposedInWar(war, winnerId, loserId));
    }
    // Come sopra, ma per il solo CONTEGGIO: vale anche nelle guerre senza premi.
    function opposedInWar(war, winnerId, loserId) {
        if (!war || war.fine) return false;
        const a = memberOf(war, winnerId), b = memberOf(war, loserId);
        return !!(a && b && a.lato !== b.lato && active(a) && active(b) && entered(b));
    }
    // PROVINCE STRAPPATE, per lato: `war.prese` più le prese scritte nelle
    // `aggressioni` dei regni (regola dell'utente 2026-12-26). Così contano anche
    // le guerre nate prima di `prese` e le mosse fatte da una pagina vecchia.
    // `war.prima` = prese dello stesso turno ma precedenti alla dichiarazione.
    function takesOf(war, players) {
        const out = { A: ((war.prese || {}).A || []).slice(), B: ((war.prese || {}).B || []).slice() };
        const dentro = (m, t) => entered(m) && t >= entryOf(m) && (m.ritiro == null || t <= m.ritiro);
        (players || []).forEach(vittima => {
            const v = memberOf(war, vittima.id);
            if (!v) return;
            (vittima.aggressioni || []).forEach(g => {
                if (!g || g.esito !== 'presa' || !(g.turno >= war.dal)) return;
                if (war.fine && g.turno > war.fine.turno) return;
                const chi = players.find(p => p.name === g.chi), m = chi && memberOf(war, chi.id);
                if (!m || m.lato === v.lato || !dentro(m, g.turno) || !dentro(v, g.turno)) return;
                if (g.turno === war.dal && (war.prima || []).includes(g.chi + '|' + g.prov)) return;
                if (!out[m.lato].includes(g.prov)) out[m.lato].push(g.prov);
            });
        });
        return out;
    }
    function takenBy(war, lato) { return ((war.prese || {})[lato] || []).length; }
    function fullVictory(war, lato, turn) {
        return warTurns(war, turn) >= FULL_TURNS && takenBy(war, lato) >= FULL_TAKEN;
    }
    // Prestigio di fine guerra: [{id, punti}] (punti con segno, mai 0).
    // `tipo`: 'resa' | 'riscatto' | 'trattato'. Gli alleati mai entrati non
    // contano; il ritirato non vince, ma se il suo lato perde perde anche lui.
    function prestigeOutcome(war, vince, tipo, turn) {
        if (!war.premi || !vince) return [];
        const piena = fullVictory(war, vince, turn);
        const premio = tipo === 'trattato' ? (piena ? PRESTIGE_TREATY : 0)
            : tipo === 'resa' && piena ? PRESTIGE_WIN : PRESTIGE_EASY;
        return (war.membri || []).filter(entered).map(m => {
            let punti = 0;
            if (m.lato === vince) {
                if (active(m)) punti = m.capo ? premio : Math.min(PRESTIGE_ALLY_WIN, premio);
            } else if (tipo === 'resa') punti = m.capo ? -PRESTIGE_LOSS : -PRESTIGE_ALLY_LOSS;
            else if (tipo === 'riscatto' && m.capo) punti = -PRESTIGE_RANSOM_LOSS;
            return { id: m.id, punti };
        }).filter(x => x.punti);
    }

    // Cosa rischia e cosa spera un membro, se la guerra finisse adesso.
    function stakeOf(war, playerId, turn) {
        const m = memberOf(war, playerId);
        if (!m) return null;
        const mia = quotaOf(war, m, turn);
        // Se il mio lato vince: la mia parte del bottino del lato opposto.
        let incasso = 0;
        if (active(m)) {
            const s = settlement(war, m.lato, turn);
            const parti = split(s.bottino, s.receivers);
            const p = parti.find(x => same(x.id, playerId));
            incasso = p ? p.parte : 0;
        }
        return { quota: mia, incasso, paga: mia, ritirato: !active(m), entrato: entered(m) };
    }

    root.Wars = {
        LEADER_QUOTA, ALLY_QUOTA, WHITE_PEACE_TURNS, RESA_PRESTIGE, RESA_TURNS, DEBT_MAX, REPLY_TURNS, RANSOM,
        WAR_BOUNTY, FULL_TURNS, FULL_TAKEN, PRESTIGE_WIN, PRESTIGE_EASY, PRESTIGE_TREATY, PRESTIGE_ALLY_WIN,
        PRESTIGE_LOSS, PRESTIGE_RANSOM_LOSS, PRESTIGE_ALLY_LOSS, takesInWar, opposedInWar, takesOf, takenBy, fullVictory, prestigeOutcome,
        allianceName, awaitingReply, replyTurnsLeft,
        other, entryOf, entered, treatyMax, treatySettlement, atWarBetween, alliedInWar, turnsOf, rateOf, quotaOf, warTurns, sideOf, memberOf, leaderOf, members, active,
        sideTotal, whitePeaceOpen, settlement, split, stakeOf
    };
})(typeof window !== 'undefined' ? window : globalThis);
