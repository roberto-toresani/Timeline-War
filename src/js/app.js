// TEMP (fase di test): quando true, tutti hanno permessi admin senza bisogno di login.
// Rimettere a false quando il gioco sarà pronto per il rilascio, cosi' la mappa condivisa
// tornera' modificabile solo dopo autenticazione Firebase con UID = ADMIN_UID.
const DEV_ADMIN_BYPASS = false;

document.addEventListener('DOMContentLoaded', () => {
    // play.html carica lo stesso app.js dell'editor ma si comporta da plancia:
    // il regno in focus non va azzerato al cambio ruolo e i pennelli da editor
    // non esistono. Vedi src/js/player-board.js.
    const BOARD_MODE = document.body.dataset.mode === 'player';

    // Colori della mappa presi dai token CSS, cosi' la tinta "pergamena" delle
    // province neutre e il grigio della nebbia si cambiano da tokens.css e non
    // vanno rincorsi qui dentro.
    const cssVar = (name, fallback) =>
        getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
    const NEUTRAL_FILL = cssVar('--province-neutral', '#d1dbdd');
    const FOG_FILL = cssVar('--fog', '#3a3a3a');

    // ISOLE NON GIOCABILI (regola dell'utente): isolotti senza risorse e senza
    // utilità strategica. Restano DISEGNATI come terra — nel raw SVG hanno già
    // fill #d1dbdd (= --province-neutral) e l'alone costiero (map-decor.js) li
    // clona come ogni altra terra — ma NON sono province vere: `provincePaths`
    // (l'unica porta al motore, letta da E().allPaths) li esclude, quindi non
    // entrano nel grafo delle adiacenze, nei presidi neutrali, nel sorteggio
    // dei feudi, nella nebbia né tra i bersagli. Non hanno click né tooltip
    // (i listener si attaccano solo alle province di `provincePaths`). Chi ne
    // aggiunge una la mette qui, per ID SVG.
    const NON_PLAYABLE = new Set([
        'East_Aegean_Islands', 'West_Aegean_Islands',
        'Canary_Islands', 'Cabo_Verde', 'Bahamas',
        'Hawaiian_Islands', 'South_Atlantic_Islands'
    ]);
    const isPlayableProvince = (id) => !!id && !NON_PLAYABLE.has(id);

    const container = document.getElementById('svg-container');
    // La mappa vive SEMPRE dentro #svg-container. Non si usa più
    // document.querySelector('svg') per trovarla: da quando la plancia mette
    // lo stemma del regno (js/flags.js → #board-crest, un <svg>) nella barra
    // in alto — cioè PRIMA della mappa nel DOM — "il primo svg della pagina"
    // è lo stemma, non la mappa, e ogni render (nebbia compresa) finirebbe a
    // lavorare sull'svg sbagliato (di fatto un no-op: la mappa congelata).
    // È `function` (hoistata) perché la chiamano anche helper in cima alla
    // closure; `container` esiste già al momento della CHIAMATA (init in poi).
    function mapSvg() {
        const c = container || document.getElementById('svg-container');
        return c ? (c.querySelector('svg.map-world') || c.querySelector('svg')) : null;
    }

    // MONDO CONTINUO (2026-12-25): l'<svg> della mappa sta DENTRO un <svg
    // class="map-view"> che porta il viewBox. Quando la vista scavalca il bordo,
    // wireMapZoom accende un <use> della mappa intera spostato di WORLD_W: una
    // copia viva (pedine, colori, nebbia) senza id doppi e senza nodi in più nel
    // DOM. Tutto il resto del codice continua a lavorare sulla mappa vera.
    const WORLD_W = 1200;
    function wrapWorld(svg) {
        const view = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        view.setAttribute('class', 'map-view');
        svg.classList.add('map-world');
        svg.removeAttribute('viewBox');
        svg.style.width = WORLD_W + 'px';
        svg.style.height = '575px';
        svg.style.overflow = 'visible';
        svg.parentNode.insertBefore(view, svg);
        view.appendChild(svg);
        return view;
    }
    const nameDisplay = document.getElementById('province-name');
    const gameNameDisplay = document.getElementById('p-name');
    const ownerDisplay = document.getElementById('p-owner');
    const resourceDisplay = document.getElementById('p-resource');

    function showResourceInfo(key) {
        if (!resourceDisplay) return;
        const r = (typeof RESOURCES !== 'undefined' && RESOURCES[key]) ? RESOURCES[key] : null;
        resourceDisplay.textContent = r ? r.nome : 'Nessuna';
        resourceDisplay.style.color = r ? r.colore : '#888';
    }

    // La partita comincia dal turno 1: il calendario (js/chronicle.js) fa
    // corrispondere il turno 1 al decennio 1000-1009.
    const FIRST_TURN = (window.Chronicle && window.Chronicle.FIRST_TURN) || 1;
    let currentTurn = FIRST_TURN;
    let TURN_HISTORY = {};
    let selectedPlayer = null;
    let selectedResource = null; // null = nessun "pennello risorsa" attivo; altrimenti chiave risorsa o '__erase__'
    let selectedPiece = null;    // null = nessun "pennello figura" attivo; altrimenti chiave figura o '__erase__'
    const PIECE_NEUTRAL = '#555555'; // colore delle figure su province senza proprietario
    // Inchiostro del contorno delle pedine: unica fonte è PC_INK (piece_icons.js),
    // qui serve per i pezzi disegnati a mano (il pallino del numero).
    const PIECE_INK = (typeof PC_INK !== 'undefined') ? PC_INK : '#14100b';
    // Insediamenti maggiori: al massimo UNO per provincia (Capitale, Città o Fortezza
    // si escludono a vicenda). Le navi (barca/vascello) solo su province costiere.
    const SETTLEMENT_GROUP = ['capitale', 'citta', 'fortezza'];
    // Edifici: non si muovono e restano a 1 — possono stare su una fila a parte
    // sotto le truppe (vedi pieceLayout).
    const BUILDING_TYPES = ['capitale', 'citta', 'fortezza', 'mercato'];
    const SHIP_TYPES = ['barca', 'vascello'];

    // ============================================================
    // MISURA DI PEDINE E ICONE-RISORSA (regola dell'utente: "allinea la
    // grandezza dei simboli delle risorse e delle pedine, per evitare che ci
    // siano truppe giganti e truppe minuscole in base alla grandezza della
    // provincia").
    // Prima la misura era proporzionale al corpo della provincia dentro una
    // banda larghissima — pedine da 1,7 a 8, risorse da 3 a 11 — quindi la
    // stessa armata era quattro volte più grande in Russia che in Olanda, e
    // la mappa sembrava disegnata a caso. Ora c'è una misura NOMINALE (il
    // massimo) e un PAVIMENTO sotto cui non si scende mai: la proporzione
    // resta solo come freno dove la provincia è davvero troppo stretta, e il
    // divario si è ridotto da 4,6× a 1,3×.
    // Il fattore è alto apposta: serve a far toccare il tetto alla grande
    // maggioranza delle province, non a graduarle una per una.
    // RIDOTTE DEL 25% (regola dell'utente, 2026-10-14: pedine e simboli si
    // sovrapponevano). Il taglio vale per TUTTE E TRE le leve — tetto,
    // pavimento E fattore proporzionale: nelle province piccole (quasi tutta
    // l'Europa) la misura la decide il fattore, e tagliando solo i tetti le
    // icone calavano appena del 5%. Erano 5,6/4,2/0,45 e 6,4/5/0,5.
    const PIECE_SIZE = 4.2, PIECE_SIZE_MIN = 3.15, PIECE_FIT = 0.3375; // pedine (soldati, città, navi…)
    const RES_SIZE = 4.8, RES_SIZE_MIN = 3.75, RES_FIT = 0.375;        // icone-risorsa
    // Il pallino col numero (truppe impilate, carico di uno scafo) in proporzione
    // alla pedina: più largo di prima (era 0,26) perché, rimpicciolite le
    // pedine, il numero restasse leggibile quasi come prima.
    const BADGE_R = 0.32;
    // Fin dove si può rimpicciolire un'icona-risorsa pur di non coprire le pedine
    // (vedi resourceSpot). Sta qui in cima e non accanto alla funzione: initMap
    // disegna le risorse prima che una const più in basso esca dalla zona morta.
    const RES_SHRINK = [1, 0.85, 0.72, 0.62];
    let ROADS = [];          // strade tra province: [{a, b, c}] (a,b = id province adiacenti, c = colore)
    let pendingRoad = null;  // id della prima provincia scelta col pennello strada (attesa della seconda)
    let isAdminMode = false;
    // Lease del driver dei bot (vedi sync.js): quando più sessioni admin sono aperte
    // insieme, il lease fa sì che ne guidi UNA sola, così `turnoDi` non rimbalza.
    let botLeaseTimer = null;      // battito che rinnova il lease mentre si guida
    let botDriveRetry = null;      // ritenta di prendere il lease se il driver è morto
    let botAcquiring = false;      // una richiesta di lease è in volo (no doppioni)
    let botLeaseHeld = false;      // questa sessione tiene il lease (rilascio mirato)
    let lastBotAcquireAt = 0;      // ultimo tentativo di presa (freno anti-martellamento)
    const BOT_LEASE_BEAT = 3000;   // ms fra un rinnovo e l'altro (< TTL di sync.js)
    const BOT_LEASE_RETRY = 11000; // ms: riprova la presa dopo la scadenza del lease
    let selectedTabPlayerId = null; // null = main view (no focus, no fog)
    // Sulla PLANCIA la nebbia dipende dal focus del regno, che `boot` stabilisce
    // solo dopo aver risolto il codice d'invito/lo stato cloud (fino a ~7s). Fino
    // ad allora `focus` è null, che altrove vuol dire "vista generale, niente
    // nebbia": senza questa guardia, per quei secondi di caricamento si vedrebbero
    // TUTTI i regni senza nebbia e la nebbia di guerra perderebbe senso. Resta
    // false finché `focusPlayer` non viene chiamato almeno una volta — anche con
    // null, cioè la vista generale 🌍 scelta apposta dal giocatore.
    let focusEverSet = false;
    // Presenza dei giocatori: mappa {codice invito: dato} da Firestore (vedi
    // sync.js). Dice quale regno una PERSONA ha preso aprendo il suo link; l'editor
    // la mostra sulla scheda del regno, così l'admin vede che non lo giocherà lui.
    let presenceMap = {};

    // INTERVENTO ADMIN A PARTITA IN CORSO (regola dell'utente: creare i Cinesi,
    // prendere i Mongoli, ecc. senza aspettare la fine della partita — le modifiche
    // attive dal turno successivo). Il problema è che editor e giocatori scrivono
    // tutto il documento: per non cancellarsi a vicenda, l'admin edita "congelato"
    // (la sync in arrivo non sovrascrive i suoi ritocchi, e i suoi non escono) e al
    // COMMIT si calcola il diff coi soli campi toccati; il diff si applica al
    // prossimo CAMBIO TURNO sopra lo stato aggiornato, così nulla va perso.
    let adminIntervening = false;   // l'admin sta preparando un intervento
    let interventionBase = null;    // snapshot (clone) all'inizio dell'intervento
    let bufferedRemote = null;      // ultimo stato remoto arrivato mentre si edita
    let pendingDiff = null;         // diff in attesa del cambio turno
    let pendingBaseTurnoDi = null;  // turnoDi al commit: si applica quando cambia
    // Online l'intervento viaggia su un canale a sé (sync.js, doc
    // 'admin-intervention'), non dentro games/main: id del diff in attesa e degli
    // interventi già applicati da questa sessione (il canale si può ripresentare
    // prima che la cancellazione arrivi).
    let pendingId = null;
    const appliedInterventions = new Set();
    const appliedDiffPrints = new Set();   // impronte dei diff già applicati (vedi diff orfano)
    // EDITTI DIFFERITI (oro/scorte, GameActions.deferDecree) promulgati DURANTE un
    // intervento: non sono nel diff delle province, quindi si tengono a parte e
    // si aggiungono al pacchetto al commit (pendingDiff.decrees).
    let interventionDecrees = [];
    // Comandi della vista mappa (fit/insets), riempiti da wireMapZoom: li usa la plancia.
    // Dichiarato qui in cima perche' initMap gira molto prima del corpo di wireMapZoom.
    let mapView = null;
    let NEIGHBORS = {};      // grafo completo (terra + brevi salti via mare): per usi futuri (navi)
    let NEIGHBORS_LAND = {}; // solo confini via terra (province che si toccano): usato dalla nebbia
    // Il grafo dei confini si calcola in differita (vedi initMap): per un paio di
    // secondi dopo il caricamento NON c'è. Chi ragiona sulle adiacenze — sorteggio
    // di una partita nuova, turni dei bot — deve aspettare, o vedrebbe una mappa di
    // isole scollegate e produrrebbe una partita rotta senza dire niente.
    let neighborsReady = false;
    // Province visibili al regno in focus, aggiornate da refreshMapDisplay.
    // null = nessuna nebbia (vista generale o editor): si vede tutto.
    let visibleSet = null;
    // Province in nebbia leggera per il regno in focus (vedi la provincia ma NON
    // le sue pedine, §9.2): usato da Risiko.isHazed perché la plancia non sveli
    // le guarnigioni che la mappa tiene nascoste. null = nessuna nebbia.
    let hazedSet = null;
    // Come si colora la mappa: 'owner' (per regno, di default), 'fede' (per
    // religione) o 'terreno' (chiuso/aperto, §9 — dove conviene attaccare).
    // È solo pittura: non cambia proprietari né permessi, e rispetta la nebbia.
    let mapPaintMode = 'owner';
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const XLINK_NS = 'http://www.w3.org/1999/xlink';

    // 10 giocatori con palette perceptualmente distinta (adattata da Sasha Trubetskoy).
    // I nomi sono placeholder "Giocatore N": rinominali con doppio clic quando sei admin.
    let PLAYERS = [
        { id: 1,  name: 'Giocatore 1',  color: '#e6194B' }, // rosso
        { id: 2,  name: 'Giocatore 2',  color: '#3cb44b' }, // verde
        { id: 3,  name: 'Giocatore 3',  color: '#ffe119' }, // giallo
        { id: 4,  name: 'Giocatore 4',  color: '#4363d8' }, // blu
        { id: 5,  name: 'Giocatore 5',  color: '#f58231' }, // arancione
        { id: 6,  name: 'Giocatore 6',  color: '#911eb4' }, // viola
        { id: 7,  name: 'Giocatore 7',  color: '#42d4f4' }, // ciano
        { id: 8,  name: 'Giocatore 8',  color: '#f032e6' }, // magenta
        { id: 9,  name: 'Giocatore 9',  color: '#9A6324' }, // marrone
        { id: 10, name: 'Giocatore 10', color: '#800000' }  // bordeaux
    ];

    // Mappa vuota di partenza: nessun impero pre-assegnato.
    const INITIAL_MAP_DATA = {};

    // --- STATO ECONOMICO E DI TURNO (docs/GAME_DESIGN.md §3) ---
    // I campi economici vivono sul record del giocatore; le truppe restano dove
    // erano, in data-pieces sui path SVG (nessuna migrazione).
    let turnoDi = null;        // id del giocatore che sta giocando il suo turno
    let ordine = [];           // ordine dei giocatori (id) nel giro
    let primoDelGiro = 0;      // indice in `ordine` di chi apre il round (fisso: ordine sorteggiato all'avvio, §2.1)
    // PASSAGGIO DI TURNO (regola dell'utente: "le schede non parlano tra loro").
    // Quando QUESTO browser chiude il suo turno, setTurnState avanza turnoDi al
    // giocatore SEGUENTE prima che saveAutoSave scriva. shouldPushState valuterebbe
    // allora l'autorizzazione sul turno ENTRANTE (un altro browser) e scarterebbe
    // il push: gli altri tab resterebbero fermi al turno vecchio. hasHandoff segna
    // che c'è una transizione appena fatta LOCALMENTE (solo game-actions chiama
    // setTurnState; la ricezione in applyTurnState assegna turnoDi diretto, quindi
    // un osservatore non lo alza mai) e handoffFrom è l'attore USCENTE, che ha il
    // diritto di scrivere la transizione anche verso un turno altrui. È un one-shot:
    // saveAutoSave lo consuma dopo aver valutato il push.
    let hasHandoff = false;
    let handoffFrom = null;
    // Contatore monotòno dei passaggi di turno del giro: +1 a ogni cambio di
    // turnoDi (setTurnState). Entra nello snapshot come `turnProgress` e il guard di
    // sync.js lo usa per rifiutare le scritture che riporterebbero il turno indietro
    // (vedi buildSnapshot). Si adotta dallo stato ricevuto in applyTurnState, così
    // ogni sessione parte dal valore autorevole.
    let turnProgress = 0;
    // GUARDIA DI MONOTONÌA (regola dell'utente: "il turno rimbalzava indietro e
    // ricontava il giro, accumulando reclute"). `rev` cresce a ogni scrittura
    // riuscita su Firestore (transazione in sync.js): è un orologio monotòno. Uno
    // snapshot con rev NON superiore all'ultimo applicato è vecchio/fuori ordine —
    // applicarlo farebbe ARRETRARE turnoDi. Si scarta in ricezione (vedi il wrap
    // di onStateChange). Parte a -1 così il primo snapshot passa sempre.
    let lastAppliedRev = -1;
    // EVENTI STORICI (js/events.js): lo stato GLOBALE del calendario degli eventi
    // datati (crociate, mongoli, peste…). `attivi` = eventi in corso col loro
    // stato persistente; `fatti` = one-shot già scattati (guardia anti-bis). Vive
    // qui come turnoDi/ordine, viaggia nello snapshot e lo muta game-actions.
    let eventi = { attivi: [], fatti: [] };
    // MODALITÀ SENZA IA (regola dell'utente: baseline stabile per il multiplayer):
    // quando è true, la partita non ha bot — ogni regno lo gioca l'admin o un player
    // umano col codice d'invito. Vive nello stato e si salva come `eventi`, così gli
    // EVENTI che generano regni (Orda, Selgiuchidi, Portogallo…) sanno di doverli far
    // nascere `bot:null` (in mano all'admin) invece che governati dall'IA. Lo alza
    // prepareGame (da GameSetup.finalize, opzione tuttiUmani); lo azzera ogni partita
    // normale "Gioca con l'IA".
    let senzaIA = false;
    // SINGLE PLAYER (js/solo.js): { vittoria: 'obiettivi'|'conquista', regni: [nomi],
    // esito } — null nella partita online, che non ha fine partita né filtro regni.
    let solo = null;

    const TESORO_INIZIALE = 1000;   // §11
    const SOLDATI_INIZIALI = 5;     // §11, per provincia posseduta

    // Riempie i campi mancanti senza toccare quelli già presenti: uno stato
    // salvato prima di questa versione resta valido.
    /* CORPI DI SPEDIZIONE, UNA VOCE PER PROVINCIA.
       Il regolamento (docs/regole/DIPLOMAZIA_FEDE.md, Corpi di spedizione) parla
       sempre di IL corpo su una provincia alleata: il motore invece accodava una
       voce nuova a ogni invio. Qui le voci che stanno nella stessa provincia si
       sommano in una sola, tenendo l'id della prima (un comando gia' in volo
       continua a valere) e l'ospite dichiarato dall'ultima, che e' il piu'
       recente. `function` e non `const`: normalizePlayer gira presto (TDZ). */
    function mergeCorps(lista) {
        const byProv = new Map();
        lista.forEach(c => {
            if (!c || !c.prov) return;
            const cur = byProv.get(c.prov);
            if (!cur) { byProv.set(c.prov, c); return; }
            cur.soldati = (cur.soldati || 0) + (c.soldati || 0);
            cur.cav = (cur.cav || 0) + (c.cav || 0);
            cur.cann = (cur.cann || 0) + (c.cann || 0);
            cur.merc = (cur.merc || 0) + (c.merc || 0);
            if (c.alleato) cur.alleato = c.alleato;
        });
        return Array.from(byProv.values());
    }

    function normalizePlayer(p) {
        if (p.monete === undefined) p.monete = TESORO_INIZIALE;
        if (!p.scorte) p.scorte = GameRules.emptyScorte();
        GameRules.RES.forEach(k => { if (typeof p.scorte[k] !== 'number') p.scorte[k] = 0; });
        if (!p.tassazione) p.tassazione = 'normale';
        // MAIL DEL TURNO (regola dell'utente): l'e-mail del giocatore, editabile
        // dall'editor sulla scheda-regno, e la preferenza di AUTO-TURNO che il
        // driver esegue allo scadere delle 6h — `confini` schiera le reclute
        // libere sulle province di frontiera, `capitale` in Capitale, `niente`
        // (default) chiude il turno senza schierare. Il TIMBRO d'inizio turno
        // vive qui (impostato da beginTurn) per far sopravvivere il conto delle
        // 6h a un riavvio del driver, invece di ripartire il cronometro.
        if (typeof p.email !== 'string') p.email = '';
        if (p.autoTurno !== 'confini' && p.autoTurno !== 'capitale' && p.autoTurno !== 'niente') p.autoTurno = 'niente';
        if (typeof p.turnStartedAt !== 'number') p.turnStartedAt = 0;
        // Da quando il motore ha consegnato il turno al 🔗 Player (orologio del
        // motore) e per quale turno globale: le 6h partono da lì
        // (GameRules.turnClockStart), non dal timbro del dispositivo altrui.
        if (typeof p.turnClockAt !== 'number') p.turnClockAt = 0;
        if (typeof p.turnClockFor !== 'number') p.turnClockFor = 0;
        // Reclute in attesa: le LIBERE in un contatore, le OBBLIGATORIE per
        // provincia (nascono da Capitale/Città/Fortezza e restano lì, §5.1).
        if (typeof p.recluteDaSchierare !== 'number') p.recluteDaSchierare = 0;
        if (!p.recluteVincolate) p.recluteVincolate = {};
        if (!p.schierateTurno) p.schierateTurno = {};
        if (typeof p.stradeGratis !== 'number') p.stradeGratis = 0;
        // TURNO DI FONDAZIONE: 1 per i regni d'inizio partita, il turno dell'evento
        // per chi nasce a partita in corso (game-actions.eventSpawnKingdom). Serve
        // alla GRAZIA DELL'INSEDIAMENTO (§8, js/popularity.js), che si conta
        // sull'età del REGNO: senza, un regno nato al turno 25 non avrebbe i decenni
        // di indulgenza che gli altri hanno avuto all'inizio.
        if (typeof p.nato !== 'number') p.nato = 1;
        // DOTTRINA SOSPESA (js/events.js, l'Orda dal 1350): un regno d'evento che
        // ha finito la sua storia di marcia e da qui gioca senza dottrina —
        // difensivo e moderato. Lo legge bot.js (doctrineOf/marchTip); di default
        // spento, così ogni altro regno tiene la sua dottrina come sempre.
        if (typeof p.dottrinaSospesa !== 'boolean') p.dottrinaSospesa = false;
        // IL RITIRO DELL'ORDA (js/events.js, turno 31): segna che è già avvenuto,
        // così l'evento non lo ripete e le ondate di rinforzo non ripartono.
        if (typeof p.ordaRitirata !== 'boolean') p.ordaRitirata = false;
        // CHI GIOCA IL REGNO — etichetta ORGANIZZATIVA dell'admin (regola
        // dell'utente), non un comportamento del motore: 'ai' (una strategia),
        // 'player' (lo gioca un altro col link), 'admin' (lo giochi tu). 'admin' e
        // 'player' sono lo STESSO stato di gioco (bot=null, il turno aspetta un
        // umano): il campo serve solo all'editor per ricordare a chi mandare i link.
        // Si deriva dallo stato per i salvataggi vecchi: con una strategia è 'ai',
        // altrimenti 'admin' (default), a meno di un valore già scritto.
        if (p.controllo !== 'admin' && p.controllo !== 'player' && p.controllo !== 'ai') {
            p.controllo = p.bot ? 'ai' : 'admin';
        }
        // Timbro dell'ultimo turno globale già "aperto" (produzione fatta): serve
        // all'idempotenza di beginTurn contro i rimbalzi di turnoDi. -1 = mai aperto;
        // si preserva nei salvataggi (un reload non deve ri-produrre).
        if (typeof p.beginStamp !== 'number') p.beginStamp = -1;
        if (!p.temporanei) p.temporanei = {};
        // Fase del turno (§2): schiera → costruisci → attacca → sposta. Uno stato
        // salvato prima delle fasi riparte dallo schieramento, che è corretto.
        if (!p.fase) p.fase = 'schiera';
        // Migrazione da spostamentoFatto (bool) a spostamentiRimasti (counter).
        if (p.spostamentiRimasti === undefined) {
            p.spostamentiRimasti = p.spostamentoFatto ? 0 : 1;
        }
        if (p.tipoSpostamento === undefined) p.tipoSpostamento = null;
        if (p.conquista === undefined) p.conquista = null;
        // Capitale nemica appena presa, in attesa che il giocatore decida se
        // promuoverla a Capitale ufficiale o lasciarla Città (§Capitale). Di
        // default è già una Città (game-actions), quindi lo stato è consistente
        // anche se la scelta non arriva mai: si azzera a fine turno.
        if (p.capitalePresa === undefined) p.capitalePresa = null;
        // Commerci (§7): le proposte RICEVUTE stanno sul record di chi le riceve.
        // Chi le ha mandate le ritrova scorrendo gli altri regni (tradeOutbox in
        // game-actions.js): una proposta esiste in un posto solo.
        if (!Array.isArray(p.offerte)) p.offerte = [];
        // COMMERCI CONCLUSI (§7): lo STORICO degli scambi andati a buon fine (per
        // riproporli al volo) e gli AVVISI in coda per il proponente, che scopre
        // l'esito all'apertura del suo turno — stessa logica degli editti.
        if (!Array.isArray(p.commerciStorico)) p.commerciStorico = [];
        if (!Array.isArray(p.commerciAvvisi)) p.commerciAvvisi = [];
        // Scambi conclusi nel ciclo in corso (§10, template `rottaCommerciale`):
        // contatore per-ciclo come popCiclo/tassaCiclo, azzerato da closeCycle.
        if (typeof p.commerciCiclo !== 'number') p.commerciCiclo = 0;
        // EDITTI (GameActions.decree): gli interventi dell'admin che riguardano
        // questo regno. Restano qui finché il giocatore non apre il suo turno e
        // se li vede srotolare — un editto non deve poter passare inosservato.
        if (!Array.isArray(p.editti)) p.editti = [];
        // EVENTI STORICI (js/events.js): gli avvisi in coda (crociata bandita, orda
        // in arrivo, peste, guerra dichiarata), srotolati come pergamena all'apertura
        // del turno — stessa logica degli editti, così un evento non passa inosservato.
        if (!Array.isArray(p.eventiAvvisi)) p.eventiAvvisi = [];
        // PESTE (js/events.js, GameActions.eventDecimate): le province dove
        // l'epidemia ha ucciso uomini QUESTO giro — la loro risorsa non si
        // raccoglie. `beginTurn` la legge e la svuota alla prossima produzione
        // di questo regno, quindi non deve mai sopravvivere a un salvataggio.
        if (!Array.isArray(p.pesteBlocco)) p.pesteBlocco = [];
        // POLITICA DEL REGNO (js/politics.js): chi sostiene la corona, da −2
        // (nobiltà) a +2 (popolo). Zero = Equilibrio, cioè il gioco di sempre:
        // un salvataggio vecchio si apre così e non si accorge di niente.
        //   decretiCiclo  quel che ogni SEDUTA del Consiglio ha già emanato,
        //                 per ciclo: { ciclo, sedute: { apertura:[], straordinaria:[] } }
        //   decretiAttivi i decreti di durata ancora in corso: [{id, prov, dal, fino}]
        //                 (`dal` = turno in cui l'effetto entra in vigore)
        //   politicaTimbro l'ultimo ciclo in cui è scattato il ritorno verso
        //                 l'Equilibrio, perché valga una volta sola anche se
        //                 beginTurn rimbalza
        //   cavalieriDaSchierare il serbatoio del privilegio «Nobiltà forte»
        if (typeof p.politica !== 'number') p.politica = 0;
        if (typeof p.cavalieriDaSchierare !== 'number') p.cavalieriDaSchierare = 0;
        if (!p.decretiCiclo || typeof p.decretiCiclo !== 'object') p.decretiCiclo = { ciclo: 0, sedute: {} };
        if (!p.decretiCiclo.sedute) p.decretiCiclo.sedute = {};
        if (!Array.isArray(p.decretiAttivi)) p.decretiAttivi = [];
        // I doni differiti dei decreti (il cavaliere del Torneo): [{cavaliere, dal}],
        // consegnati da beginTurn dal turno `dal` in poi.
        if (!Array.isArray(p.decretiPendenti)) p.decretiPendenti = [];
        if (typeof p.politicaTimbro !== 'number') p.politicaTimbro = 0;
        // Il ritorno di questo ciclo verso l'Equilibrio ({ciclo, da, a}), per
        // dirlo nel pop-up del Consiglio. null = niente è scivolato.
        if (p.politicaRitorno === undefined) p.politicaRitorno = null;
        // FELICITÀ (§6.1, "Festa"): il privilegio — o il malus — di QUESTO turno,
        // tutto dentro il costo (GameRules.costFor): `festaRisorse` (1-2 tipi di
        // risorsa scontati, tier 3-5), `festaMalus` (regno scontento, tier 0-1:
        // costruzioni più care) e `festaBonusGrandi` (−50 monete sugli acquisti
        // grandi, tier 5). Sorteggiati da `beginTurn` a ogni turno del regno dalla
        // Felicità sulla Capitale — non sopravvivono a un salvataggio più di un turno.
        if (!Array.isArray(p.festaRisorse)) p.festaRisorse = [];
        if (typeof p.festaMalus !== 'boolean') p.festaMalus = false;
        if (typeof p.festaMalusRes !== 'string') p.festaMalusRes = null;
        if (typeof p.festaBonusGrandi !== 'number') p.festaBonusGrandi = 0;
        // CRONACHE STORICHE (js/chronicles.js): le VIGNETTE di colore che scattano
        // quando la situazione del regno tocca una soglia evocativa (la marina
        // inglese, il feudo francese, i cavalieri teutonici). Nessun effetto sulla
        // mappa — è solo racconto. `cronacheFatte` = gli id già srotolati (ognuno
        // una volta sola per regno); `cronacaUltima` = il turno dell'ultima, per
        // distanziarle (regola dell'utente: non troppo frequenti).
        if (!Array.isArray(p.cronacheFatte)) p.cronacheFatte = [];
        if (typeof p.cronacaUltima !== 'number') p.cronacaUltima = 0;
        // SPIE (§9.3): [{prov, turno}] — dove sta ciascuna e da che turno.
        // La scadenza non si salva: si calcola (js/spies.js), così una spia non
        // può sopravvivere a un salvataggio riaperto tre decenni dopo.
        if (!Array.isArray(p.spie)) p.spie = [];
        // CONTATORI SOSTENUTI NEL TEMPO (§10, richiesta dell'utente): conquiste
        // via nave (cumulative in partita), e — per il ciclo in corso — la lista
        // della Popolarità e della tassazione turno per turno (beginTurn le
        // accumula, closeCycle le azzera). Servono ai template `conquisteNavali`,
        // `turniPopolarita`, `turniTassaDura`.
        if (typeof p.conquisteNavali !== 'number') p.conquisteNavali = 0;
        if (!Array.isArray(p.popCiclo)) p.popCiclo = [];
        if (!Array.isArray(p.tassaCiclo)) p.tassaCiclo = [];
        // RANCORE (la vendetta dell'IA): [{prov, chi, peso, turno}] — le province
        // PREZIOSE strappate a questo regno e chi le ha prese. Lo scrive la
        // conquista (game-actions.applyBattleOutcome, unico punto), lo legge il
        // bot per tornare a riprendersele. Vive nello stato come le spie: serve ai
        // regni IA, ma non fa male tenerlo per tutti (un umano semplicemente lo
        // ignora).
        if (!Array.isArray(p.rancore)) p.rancore = [];
        // AGGRESSIONI SUBITE (§Diplomazia, il livello di rapporto): [{chi, prov,
        // esito, peso, turno}] — TUTTO quel che un altro regno ti ha portato
        // addosso, non solo le prede grosse: le province strappate (`presa`) e
        // anche i colpi RESPINTI (`respinto`), che il rancore non registra perché
        // ai bot non servono. Lo scrive l'unico punto in cui una battaglia si
        // risolve (game-actions.attack); lo legge Diplomacy.standing.
        // Un salvataggio anteriore a questo registro lo eredita dal rancore: le
        // province preziose già perdute non spariscono dal rapporto.
        if (!Array.isArray(p.aggressioni)) {
            p.aggressioni = (Array.isArray(p.rancore) ? p.rancore : []).map(g => ({
                chi: g.chi, prov: g.prov, esito: 'presa', peso: g.peso || 1, turno: g.turno || 1
            }));
        }
        // AIUTI RICEVUTI (§Diplomazia): [{chi, prov, uomini, turno}] — i rinforzi
        // che un alleato ti ha mandato al fronte. È il rovescio positivo delle
        // aggressioni, e l'unico fatto diplomatico che costa uomini a chi lo compie.
        if (!Array.isArray(p.aiuti)) p.aiuti = [];
        // RICHIESTE D'AIUTO RICEVUTE (§Diplomazia): [{id, da, daNome, prov, turno}]
        // — "mandami uomini QUI". Vivono sul record di chi le riceve, come le
        // offerte di commercio e le proposte di patto: una richiesta esiste in un
        // posto solo. Si spengono quando i rinforzi arrivano o quando scadono.
        if (!Array.isArray(p.richiesteAiuto)) p.richiesteAiuto = [];
        // SPEDIZIONI OLTREMARE (§9.2, rotte lunghe): [{id, dir, carico, merc, x, y,
        // turno}] — i Velieri in rotta lunga, in mare aperto fuori da ogni
        // provincia. Ognuno porta con sé posizione (x,y in coordinate SVG), la
        // direzione che segue e il carico. Persistono nel salvataggio come le spie.
        if (!Array.isArray(p.primiAttacchi)) p.primiAttacchi = [];   // §9, i due attacchi
        if (!Array.isArray(p.spedizioni)) p.spedizioni = [];
        // CORPI DI SPEDIZIONE (§Diplomazia): [{id, prov, alleato, soldati, cav, merc}]
        // — armate di QUESTO regno parcheggiate su suolo alleato al fronte. Le truppe
        // restano sue (colore e proprietà), non entrano in data-pieces della provincia
        // ospite: struttura parallela come spie/spedizioni, serializzata col record.
        if (!Array.isArray(p.corpiSpedizione)) p.corpiSpedizione = [];
        // UN CORPO SOLO PER PROVINCIA. Due invii nella stessa provincia alleata
        // (turni diversi) lasciavano due voci distinte: sulla mappa due file di
        // pedine dello stesso colore - le "truppe sdoppiate" viste in Slovacchia
        // orientale, Rus' presso l'Ungheria, turno 47 - e nella plancia solo la
        // prima comandabile, perche' la cerca con `find(c => c.prov === path.id)`:
        // il secondo corpo restava bloccato li' per sempre. La fusione qui, al
        // caricamento del record, sana anche le partite gia' in corso.
        if (p.corpiSpedizione.length > 1) p.corpiSpedizione = mergeCorps(p.corpiSpedizione);
        // GUERRE DICHIARATE (§Guerra, js/wars.js): stanno sul record
        // dell'aggressore; i debiti di guerra su quello del debitore.
        if (!Array.isArray(p.guerre)) p.guerre = [];
        if (!Array.isArray(p.debitiGuerra)) p.debitiGuerra = [];
        // FRONTI MOSTRATI (§Diplomazia): [{a: idAlleato, nemico: nomeNemico}] — i
        // fronti che QUESTO regno ha aperto a un alleato: "mostro a `a` il mio
        // confine col nemico `nemico`". È il prerequisito perché l'alleato possa
        // inviare qui un corpo di spedizione. Concessione unilaterale, revocabile.
        if (!Array.isArray(p.frontiMostrati)) p.frontiMostrati = [];
        // AVVISI DI MARE (§9.2): naufragi e morìa dell'equipaggio in mare aperto,
        // in coda finché il giocatore non li ha letti — stessa logica degli editti,
        // così un naufragio non si perde se la pagina si ricarica prima del turno.
        if (!Array.isArray(p.spedizioniAvvisi)) p.spedizioniAvvisi = [];
        // CONQUISTE SUBITE: una provincia presa da un altro regno resta qui in
        // coda ({letto, turno, da, prov, nome, capitale, difensori}) finché la
        // plancia non la srotola. Scritta da game-actions.applyBattleOutcome.
        if (!Array.isArray(p.conquisteSubite)) p.conquisteSubite = [];
        // DIPLOMAZIA (§Diplomazia): i PATTI. `patti` è la lista MUTUA degli
        // accordi attivi ({tipo, con, dal, scad}), scritta su entrambi i record
        // da game-actions (come recordTrade). `pattiProposte` sono le proposte
        // RICEVUTE (sul record di chi le riceve, come le offerte di commercio);
        // `pattiAvvisi` gli avvisi pop-up a inizio turno (accettato / scaduto /
        // rotto / tradito), come editti e commerci. `permessiAttacco` sono i
        // consensi CONCESSI da questo regno: [{chi, prov}] = "permetto a `chi`
        // di attaccare la mia `prov` senza rompere il patto". Vivono nello stato
        // come il rancore: servono ai bot, un umano se ne serve dalla plancia.
        if (!Array.isArray(p.patti)) p.patti = [];
        if (!Array.isArray(p.pattiProposte)) p.pattiProposte = [];
        if (!Array.isArray(p.pattiAvvisi)) p.pattiAvvisi = [];
        if (!Array.isArray(p.permessiAttacco)) p.permessiAttacco = [];
        // RIFIUTI recenti: quando questo regno rifiuta una proposta di patto,
        // si registra [{con, tipo, fino}] così chi l'ha proposta (un bot) NON
        // ri-manda l'araldo a ogni suo turno — che è ciò che faceva ripresentare
        // la stessa proposta 2-3 volte anche dopo un rifiuto (bug dell'utente).
        // Scade da sé (fino = turno + cooldown), quindi non blocca la diplomazia
        // per sempre. Vive nello stato come il rancore: lo legge il bot.
        if (!Array.isArray(p.pattiRifiuti)) p.pattiRifiuti = [];
        // MANUTENZIONE DELLE MIGLIORIE CIVICHE (§6.1): ogni 5 turni un contributo
        // di 1 risorsa per edificio (auto-pagato dal magazzino); se manca, la
        // miglioria va dormiente e poi crolla. `welfareMaintTurn` = ultimo turno di
        // manutenzione già processato (evita il doppio prelievo a un ricaricamento);
        // `welfareAvvisi` = gli esiti in coda per la pergamena a inizio turno, come
        // gli editti e gli avvisi di mare.
        if (typeof p.welfareMaintTurn !== 'number') p.welfareMaintTurn = 0;
        if (!Array.isArray(p.welfareAvvisi)) p.welfareAvvisi = [];
        // MAGAZZINO E MANUTENZIONE (docs/regole/RISORSE_ECONOMIA.md): livello del
        // magazzino (1-3, tetto per tipo di risorsa), strutture DORMIENTI per
        // manutenzione non pagata [{prov, tipo, dal}] e debiti aperti
        // {turno, grano, bestiame, pietraStrade}. Chi li muta è game-actions.
        if (typeof p.magazzino !== 'number' || p.magazzino < 1) p.magazzino = 1;
        if (!Array.isArray(p.dormienti)) p.dormienti = [];
        if (!p.manutenzione || typeof p.manutenzione !== 'object' || Array.isArray(p.manutenzione)) p.manutenzione = {};
        // OBIETTIVI DI PRESTIGIO (§10, js/objectives.js): la spunta del ciclo
        // corrente è DAL VIVO (si ricalcola, non si salva), quindi qui basta lo
        // STORICO dei cicli conclusi — fotografato al passaggio di ciclo e sempre
        // consultabile dalla plancia. `puntiPrestigio` è il PUNTEGGIO accumulato:
        // i punti TENUTI a fine di ogni ciclo, sommati per sempre (niente Punto
        // d'Oro — scelta dell'utente: si conta quanto si fa per sezione). Il ciclo
        // in corso conta dal vivo ma entra nel totale solo quando si archivia.
        if (!Array.isArray(p.obiettiviStorico)) p.obiettiviStorico = [];
        if (typeof p.puntiPrestigio !== 'number') p.puntiPrestigio = 0;
        // Il BINARIO STORICO: `capitolo` è dove il regno è arrivato nella PROPRIA
        // storia (0 = ancora da dedurre), `intensita` con che respiro lo affronta.
        // `obiettiviCiclo` è l'assegnazione del ciclo in corso — serializzabile
        // apposta (template + argomenti + soglia), quindi vive nel salvataggio
        // come le spie e gli editti, e la plancia mostra sempre i numeri con cui
        // il ciclo è cominciato invece di rigenerarli a ogni render.
        // `cicliStorico` è il registro di performance su cui il puntatore si
        // muove; `obiettiviAvvisi` è il canale della pergamena di inizio ciclo.
        if (typeof p.capitolo !== 'number') p.capitolo = 0;
        if (typeof p.intensita !== 'string') p.intensita = 'avanzare';
        if (!p.obiettiviCiclo || !Array.isArray(p.obiettiviCiclo.items)) p.obiettiviCiclo = null;
        if (!Array.isArray(p.cicliStorico)) p.cicliStorico = [];
        if (!Array.isArray(p.obiettiviAvvisi)) p.obiettiviAvvisi = [];
        // REGNI CONOSCIUTI (§3 ciclo 3): regni con cui si è mai condiviso un
        // confine di terra. Una volta conosciuto, il regno resta raggiungibile
        // diplomaticamente (araldi, chat privata) anche senza visibilità diretta.
        if (!Array.isArray(p.regniConosciuti)) p.regniConosciuti = [];
        // ULTIMO CONFINE (§2A ciclo 3): {altroId: turno} — l'ultimo turno in cui
        // questo regno e quello indicato condividevano un confine di terra.
        // Serve a `tradeKingdomsDisponibili`: si può commerciare con chi confina
        // adesso O con chi ha confinato negli ultimi CONFINE_TTL turni.
        if (!p.ultimoConfine || typeof p.ultimoConfine !== 'object' || Array.isArray(p.ultimoConfine)) p.ultimoConfine = {};
        // ROTTE COMMERCIALI inter-regno (§7): le rotte attive (la stessa `id` sta
        // sul record di entrambi i capi), le proposte arrivate, gli avvisi in
        // coda e i flag di razzia dei terzi sul corridoio (validi un turno).
        if (!Array.isArray(p.rotteCommerciali)) p.rotteCommerciali = [];
        if (!Array.isArray(p.rotteProposte)) p.rotteProposte = [];
        if (!Array.isArray(p.rotteAvvisi)) p.rotteAvvisi = [];
        if (!Array.isArray(p.razzieRotte)) p.razzieRotte = [];
        return p;
    }

    // RICONCILIA I PATTI: un patto è MUTUO per costruzione (bondPact lo scrive su
    // ENTRAMBI i record). Un residuo su un solo lato è un ORFANO — nato da una
    // rottura che ha ripulito un record solo (vecchi salvataggi, o un breakPact
    // che si ferma quando chi rompe non ce l'ha già più) — e falsa la lettura:
    // il foglio 🕊 guarda il PROPRIO lato e non lo vede più (sembra tutto a
    // posto), ma l'attacco legge ENTRAMBI i lati (grantsNonAggression/areAllied,
    // difensivi) e continua a offrire "Tradisci" con la minaccia di prestigio su
    // un patto che per te non esiste più. Qui si potano: un patto vale solo se il
    // partner lo RICAMBIA con lo stesso tipo. Si decide su una fotografia degli
    // elenchi originali, così l'esito non dipende dall'ordine dei giocatori.
    function reconcilePacts(players) {
        if (!Array.isArray(players)) return;
        const orig = new Map(players.map(p =>
            [String(p.id), Array.isArray(p.patti) ? p.patti.slice() : []]));
        const ricambia = (partnerId, meId, tipo) =>
            (orig.get(String(partnerId)) || []).some(q =>
                String(q.con) === String(meId) && q.tipo === tipo);
        players.forEach(p => {
            if (!Array.isArray(p.patti)) return;
            p.patti = p.patti.filter(pact =>
                orig.has(String(pact.con)) && ricambia(pact.con, p.id, pact.tipo));
        });
    }

    function normalizePlayers() { PLAYERS.forEach(normalizePlayer); reconcilePacts(PLAYERS); }
    normalizePlayers();

    // --- ROLE / ADMIN LOGIN ---
    function applyRole(admin) {
        isAdminMode = admin;

        const banner = document.getElementById('role-banner');
        const bannerText = document.getElementById('role-banner-text');
        const loginBtn = document.getElementById('admin-login-btn');
        const logoutBtn = document.getElementById('admin-logout-btn');
        const tabsBar = document.getElementById('player-tabs-bar');
        const turnPrevBtn = document.getElementById('turn-prev');
        const turnNextBtn = document.getElementById('turn-next');

        if (banner) banner.className = 'role-banner ' + (admin ? 'role-admin' : 'role-readonly');
        if (bannerText) bannerText.textContent = admin ? '🔓 Modalità admin (modifiche attive)' : '🔒 Modalità sola lettura';
        if (loginBtn) loginBtn.style.display = admin ? 'none' : 'inline-block';
        if (logoutBtn) logoutBtn.style.display = admin ? 'inline-block' : 'none';
        // Le schede giocatore sono disponibili in ENTRAMBE le modalità: in sola lettura
        // ogni giocatore accede alla propria scheda personale (province + limitrofe +
        // pannello Popolarità) senza poter modificare nulla (l'editing resta admin-only,
        // vedi syncPlayerControlsVisibility e le guardie isAdminMode nei click handler).
        if (tabsBar) tabsBar.style.display = 'flex';
        if (turnPrevBtn) turnPrevBtn.style.display = admin ? 'inline-block' : 'none';
        if (turnNextBtn) turnNextBtn.style.display = admin ? 'inline-block' : 'none';
        syncPlayerControlsVisibility();

        // Al cambio ruolo si torna alla vista principale (nessun focus): sarà il
        // giocatore a selezionare il proprio regno dalle schede.
        selectedResource = null;
        selectedPiece = null;
        document.querySelectorAll('.resource-chip').forEach(c => c.classList.remove('selected'));
        // Nella plancia il regno in focus e' deciso dal link d'invito, non dalle
        // schede: azzerarlo qui spegnerebbe nebbia e pannelli a ogni cambio ruolo.
        if (!BOARD_MODE) {
            selectedTabPlayerId = null;
            const content = document.getElementById('player-tab-content');
            if (content) content.style.display = 'none';
        }
        refreshMapDisplay();
        renderPlayerTabs();
        updateInterventionUI();   // il bottone "Intervieni" è solo per l'admin
        // L'auth admin può arrivare DOPO il primo snapshot (ricaricando l'editor
        // durante il turno di un bot): quel snapshot ha chiamato maybeDriveBots
        // quando non eravamo ancora admin, e nessun altro snapshot arriverebbe a
        // risvegliare la catena. Lease-gated: se guida già un altro, non fa nulla.
        if (admin) setTimeout(maybeDriveBots, 0);
    }

    function wireAdminLogin() {
        const loginBtn = document.getElementById('admin-login-btn');
        const logoutBtn = document.getElementById('admin-logout-btn');
        const loginModal = document.getElementById('admin-login-modal');
        const closeLoginModal = document.getElementById('close-login-modal');
        const submitBtn = document.getElementById('admin-login-submit');
        const emailInput = document.getElementById('admin-email');
        const passwordInput = document.getElementById('admin-password');
        const errorDisplay = document.getElementById('admin-login-error');

        if (!loginBtn) return;

        if (!MultiplayerSync.isConfigured) {
            loginBtn.title = 'Multiplayer non configurato (vedi firebase-config.js)';
        }

        loginBtn.addEventListener('click', () => {
            errorDisplay.textContent = '';
            loginModal.style.display = 'block';
        });

        logoutBtn.addEventListener('click', () => {
            MultiplayerSync.logout();
        });

        closeLoginModal.addEventListener('click', () => {
            loginModal.style.display = 'none';
        });

        loginModal.addEventListener('click', (e) => {
            if (e.target === loginModal) loginModal.style.display = 'none';
        });

        submitBtn.addEventListener('click', () => {
            errorDisplay.textContent = '';
            MultiplayerSync.login(emailInput.value.trim(), passwordInput.value)
                .then(() => {
                    loginModal.style.display = 'none';
                    passwordInput.value = '';
                })
                .catch(err => {
                    errorDisplay.textContent = 'Accesso fallito: ' + err.message;
                });
        });
    }

    // --- TURN LOGIC ---
    const turnDisplay = document.getElementById('turn-display');
    const turnPrevBtn = document.getElementById('turn-prev');
    const turnNextBtn = document.getElementById('turn-next');

    if (turnDisplay && turnPrevBtn && turnNextBtn) {
        turnPrevBtn.addEventListener('click', () => {
            if (!isAdminMode) return;
            if (currentTurn > FIRST_TURN) {
                saveCurrentTurnToHistory();
                currentTurn--;
                loadTurnFromHistory();
                updateTurnUI();
                saveAutoSave();
            }
        });

        turnNextBtn.addEventListener('click', () => {
            if (!isAdminMode) return;
            saveCurrentTurnToHistory();
            currentTurn++;
            loadTurnFromHistory();
            updateTurnUI();
            refreshMapDisplay();
            saveAutoSave();
        });
    }

    // Un turno vale un decennio: il calendario sta tutto in js/chronicle.js,
    // perché lo stesso anno serve anche alla fondazione delle città.
    const yearOfTurn = (t) => (window.Chronicle ? window.Chronicle.yearOfTurn(t) : 1000 + (t || 0) * 10);

    function updateTurnUI() {
        if (turnDisplay) {
            turnDisplay.textContent = `Turno ${currentTurn}`;
        }
        const dateDisplay = document.getElementById('date-display');
        if (dateDisplay) {
            dateDisplay.textContent = `${yearOfTurn(currentTurn)} AD`;
        }
    }

    // 1. Prepare Province Lookup Map (Normalized)
    const gameProvinces = {};
    if (typeof provinces !== 'undefined') {
        provinces.forEach(p => {
            const key = normalize(p.nome);
            gameProvinces[key] = p;
        });
    }

    // Load the SVG file
    if (typeof RAW_SVG_CONTENT !== 'undefined') {
        container.innerHTML = RAW_SVG_CONTENT;
        initMap();
    } else {
        fetch('assets/world_map.svg')
            .then(response => {
                if (!response.ok) throw new Error("Failed to load map");
                return response.text();
            })
            .then(svgContent => {
                container.innerHTML = svgContent;
                initMap();
            })
            .catch(err => {
                container.innerHTML = `<p style="color:red">Error loading map: ${err.message}</p>`;
                console.error(err);
            });
    }

    function initMap() {
        const svg = container.querySelector('svg');
        if (!svg) return;

        const view = wrapWorld(svg);

        // Vestizione "carta antica": mare, grana, alone costiero (js/map-decor.js).
        if (window.MapDecor) MapDecor.decorate(svg);

        // Griglia delle rotte di mare (§9.2): ~0,5 s una volta sola, in sottofondo.
        // Finché non è pronta le portate restano vuote, quindi appena arriva si
        // ridipinge — è lì che compaiono le province in nebbia leggera.
        // Col file della geografia (js/geo.js) è già pronta: niente da preparare.
        if (window.SeaRoutes && !SeaRoutes.isReady(svg)) {
            SeaRoutes.prepare(svg).then(() => { try { refreshMapDisplay(); } catch (e) {} });
        }

        // Tooltip
        let tooltip = document.getElementById('map-tooltip');
        if (!tooltip) {
            tooltip = document.createElement('div');
            tooltip.id = 'map-tooltip';
            tooltip.className = 'map-tooltip';
            document.body.appendChild(tooltip);
        }

        // ViewBox della mappa mondiale (MapChart world map).
        view.setAttribute('viewBox', '0 0 1200 575');
        view.setAttribute('preserveAspectRatio', 'xMidYMid meet');

        wireMapZoom(view, svg);

        // Simboli-risorsa e simboli-figura disponibili subito (li usano anche i chip della palette).
        injectResourceDefs(svg);
        injectPieceDefs(svg);

        // Solo i territori giocabili: `provincePaths` esclude sfondo, bordi e
        // pattern dell'SVG *e* la copia congelata delle terre che fa da alone
        // costiero, che ha anche lei class="state" ma non ha id. Col selettore
        // crudo le si riscriveva addosso il fill di ogni provincia: l'alone
        // restava blu solo perché il suo filtro reimpone la tinta.
        const paths = provincePaths(svg);
        const defaultFill = NEUTRAL_FILL;

        paths.forEach(path => {
            path.style.cursor = 'pointer';
            path.style.transition = 'fill 0.2s';
            path.style.fill = defaultFill;

            // Seed iniziale della risorsa: prima i default globali (default_state.js,
            // per id SVG), poi come fallback il campo "risorsa" di map_data.js.
            // Uno stato salvato piu' recente potra' sovrascriverlo (applyResourceState).
            if (!path.hasAttribute('data-resource')) {
                let seedKey = (typeof DEFAULT_RESOURCES !== 'undefined' && DEFAULT_RESOURCES[path.id]) || null;
                if (!seedKey) {
                    const seed = findMatch(path.id, path.getAttribute('name'));
                    if (seed && seed.risorsa) seedKey = seed.risorsa;
                }
                if (seedKey && typeof RESOURCES !== 'undefined' && RESOURCES[seedKey]) {
                    path.setAttribute('data-resource', seedKey);
                }
            }

            // Seed iniziale della RELIGIONE (js/religions.js): eccezione per nome,
            // poi blocco regionale per coordinate. Come per la risorsa, uno stato
            // salvato piu' recente potra' sovrascriverla (applyReligionState).
            if (!path.hasAttribute('data-religione') && typeof Religions !== 'undefined') {
                let b = null; try { b = path.getBBox(); } catch (e) { b = null; }
                const cx = b ? b.x + b.width / 2 : 0;
                const cy = b ? b.y + b.height / 2 : 0;
                const faith = Religions.seedFaith(provinceLabel(path), cx, cy);
                if (faith) path.setAttribute('data-religione', faith);
            }

            path.addEventListener('mouseenter', () => {
                path.style.opacity = '0.7';
                const id = path.id;
                const nameAttr = path.getAttribute('name');
                const owner = path.getAttribute('data-owner');
                const data = findMatch(id, nameAttr, nameAttr);
                const displayName = data ? data.nome : (nameAttr || id);
                // In una scheda personale il proprietario delle province in nebbia
                // non deve trapelare: si vede solo il nome della regione.
                const isFogged = path.classList.contains('fog');
                const showOwner = owner && !isFogged;
                tooltip.innerHTML = showOwner
                    ? `<strong>${displayName}</strong><br><span style="color:#fff">${owner}</span>`
                    : `<strong>${displayName}</strong>`;
                tooltip.style.display = 'block';
            });

            path.addEventListener('mousemove', (e) => {
                if (tooltip.style.display === 'block') {
                    tooltip.style.top = e.pageY + 'px';
                    tooltip.style.left = e.pageX + 'px';
                }
            });

            path.addEventListener('mouseleave', () => {
                path.style.opacity = '1';
                tooltip.style.display = 'none';
            });

            path.addEventListener('click', (e) => {
                e.stopPropagation();

                const id = path.id || "Unknown";
                const nameAttr = path.getAttribute('name') || id;
                const owner = path.getAttribute('data-owner');
                const data = findMatch(id, nameAttr, nameAttr);
                const displayTitle = data ? data.nome
                    : (typeof ID_MAP !== 'undefined' && ID_MAP[id] ? ID_MAP[id] : nameAttr);
                const isFogged = path.classList.contains('fog');
                const inTab = selectedTabPlayerId !== null;

                nameDisplay.textContent = displayTitle;
                gameNameDisplay.textContent = displayTitle;

                // In scheda personale il giocatore vede solo le proprie province e i vicini:
                // qualsiasi click su una provincia in nebbia va ignorato (non sa che esiste).
                // I campi vanno comunque svuotati, altrimenti restano quelli della
                // provincia precedente e sembrano riferirsi a questa.
                if (inTab && isFogged) {
                    ownerDisplay.textContent = 'Sconosciuto';
                    ownerDisplay.style.color = '#888';
                    showResourceInfo('');
                    return;
                }

                // Pennello risorsa attivo: il click assegna/rimuove la risorsa
                // (ha priorita' sulla pittura del proprietario).
                if (isAdminMode && selectedResource !== null) {
                    const current = resourceKeyOf(path);
                    let next;
                    if (selectedResource === '__erase__') next = '';
                    else next = (current === selectedResource) ? '' : selectedResource;
                    if (next) path.setAttribute('data-resource', next);
                    else path.removeAttribute('data-resource');
                    renderMarkerForPath(svg, path);
                    renderRoads(svg);   // l'icona e' cambiata: le strade la rischivano
                    showResourceInfo(next);
                    saveAutoSave();
                    return;
                }

                // Pennello STRADA: collega due province cliccandole in sequenza.
                // Il cancello compare a cavallo del confine tra le due (adiacenti).
                if (isAdminMode && selectedPiece === 'strada') {
                    if (pendingRoad === null) {
                        pendingRoad = path.id;
                        showPieceNotice('Strada: ora clicca la seconda provincia (adiacente).');
                    } else if (pendingRoad === path.id) {
                        pendingRoad = null;
                        showPieceNotice('Strada annullata.');
                    } else {
                        const a = pendingRoad, b = path.id;
                        pendingRoad = null;
                        if (!areLandAdjacent(a, b)) {
                            showPieceNotice('Le due province non sono adiacenti via terra.');
                        } else {
                            const A = document.getElementById(a);
                            const color = selectedPlayer ? selectedPlayer.color
                                : (ownerColorHex(A) || ownerColorHex(path) || PIECE_NEUTRAL);
                            const res = toggleRoad(a, b, color);
                            renderRoads(svg);
                            saveAutoSave();
                            showPieceNotice(res === 'added' ? 'Strada creata.' : 'Strada rimossa.');
                        }
                    }
                    return;
                }

                // Pennello figura attivo: click sinistro = +1 (impila le unita').
                // La figura prende il colore del giocatore selezionato (memorizzato
                // sulla provincia), altrimenti quello del proprietario, altrimenti neutro.
                if (isAdminMode && selectedPiece !== null) {
                    if (selectedPiece === '__erase__') {
                        changePiece(path, '__erase__');
                    } else {
                        const chk = canPlacePiece(path, selectedPiece);
                        if (!chk.ok) { showPieceNotice(chk.msg); return; }
                        changePiece(path, selectedPiece, +1);
                        if (path.getAttribute('data-pieces') || path.getAttribute('data-ships')) {
                            if (selectedPlayer) path.setAttribute('data-pc-color', selectedPlayer.color);
                            else if (!path.getAttribute('data-pc-color')) {
                                const oc = ownerColorHex(path);
                                if (oc) path.setAttribute('data-pc-color', oc);
                            }
                        }
                    }
                    renderPiecesForPath(svg, path);
                    renderPopularityPanel();
                    saveAutoSave();
                    return;
                }

                showResourceInfo(resourceKeyOf(path));

                if (selectedPlayer && isAdminMode) {
                    // Paint / conquista. In scheda personale il giocatore selezionato e' gia'
                    // stato forzato a quello della scheda (vedi handler tab click).
                    if (owner === selectedPlayer.name) {
                        path.removeAttribute('data-owner');
                        ownerDisplay.textContent = "Nessuno";
                        ownerDisplay.style.color = "#888";
                    } else {
                        path.setAttribute('data-owner', selectedPlayer.name);
                        ownerDisplay.textContent = selectedPlayer.name;
                        ownerDisplay.style.color = selectedPlayer.color;
                    }
                    refreshMapDisplay();
                    renderPlayerTabs();
                    saveAutoSave();
                } else {
                    // Modalita' ispezione. Nella scheda personale una provincia in nebbia
                    // non deve rivelare il suo proprietario (ma qui e' gia' bloccata sopra).
                    const showOwner = owner && !isFogged;
                    ownerDisplay.textContent = showOwner ? owner : "Nessuno";
                    const pObj = showOwner ? PLAYERS.find(p => p.name === owner) : null;
                    ownerDisplay.style.color = pObj ? pObj.color : '#888';
                }
            });

            // Click destro con un pennello-figura attivo: -1 di quella figura
            // (in scheda personale una provincia in nebbia resta intoccabile).
            path.addEventListener('contextmenu', (e) => {
                if (!isAdminMode || selectedPiece === null) return; // altrimenti menu normale
                if (selectedTabPlayerId !== null && path.classList.contains('fog')) return;
                e.preventDefault();
                e.stopPropagation();
                if (selectedPiece === '__erase__') changePiece(path, '__erase__');
                else changePiece(path, selectedPiece, -1);
                if (!path.getAttribute('data-pieces') && !path.getAttribute('data-ships')) {
                    path.removeAttribute('data-pc-color');
                }
                renderPiecesForPath(svg, path);
                renderPopularityPanel();
                saveAutoSave();
            });
        });

        // Confini fra province: già calcolati (js/geo.js), oppure — se il file non
        // c'è o non corrisponde alla mappa — calcolati qui, dopo il primo disegno.
        const pronti = window.Geo ? Geo.neighbors(provincePaths(svg).map(p => p.id)) : null;
        const setNeighbors = (g) => {
            landNotAdjacent().forEach(([a, b]) => {
                if (g.land[a]) g.land[a].delete(b);
                if (g.land[b]) g.land[b].delete(a);
            });
            NEIGHBORS = g.full;
            NEIGHBORS_LAND = g.land;
            neighborsReady = true;
        };
        if (pronti) setNeighbors(pronti);
        setTimeout(() => {
            if (pronti) { refreshMapDisplay(); return; }
            setNeighbors(computeNeighborGraph(svg));
            renderResourceMarkers(svg);
            renderPieceMarkers(svg, true);
            renderRoads(svg);
            refreshMapDisplay();
        }, 50);

        // Wire the top tabs bar (toggle + clear).
        wireTopTabsBar();

        // Load state: cloud if configured, else localStorage.
        if (MultiplayerSync.isConfigured) {
            // Guardia di monotonìa: uno snapshot con rev non superiore all'ultimo
            // applicato è vecchio/fuori ordine e va SCARTATO — se no turnoDi
            // arretra e il giro si riconta (reclute accumulate, regola dell'utente).
            // Gli usi INTERNI di applyCloudState (commit intervento) chiamano la
            // funzione diretta e non passano di qui, quindi non ne sono toccati.
            MultiplayerSync.onStateChange(data => {
                if (data && typeof data.rev === 'number') {
                    if (data.rev <= lastAppliedRev) return;   // stantìo: si ignora
                    lastAppliedRev = data.rev;
                    // ECHO DI NOI STESSI: Firestore ci rimanda ogni nostra scrittura.
                    // Se lo stato locale è già ANDATO OLTRE (i bot hanno continuato a
                    // muovere mentre il write faceva il giro di rete), ri-applicare il
                    // nostro vecchio snapshot farebbe ARRETRARE turnoDi/turnProgress e
                    // cancellerebbe il progresso — poi la scrittura correttiva, con un
                    // progresso più basso, verrebbe RIFIUTATA dal guard ("salvataggio
                    // annullato"). Si marca come applicato (sopra) ma NON si applica:
                    // siamo già quello stato, o più avanti.
                    if (MultiplayerSync.lastPushedRev && data.rev <= MultiplayerSync.lastPushedRev())
                        return;
                }
                applyCloudState(data);
            });
            MultiplayerSync.onPresenceChange(applyPresence);
            if (MultiplayerSync.onInterventionChange) MultiplayerSync.onInterventionChange(onRemoteIntervention);
            if (MultiplayerSync.onReloadSignal) MultiplayerSync.onReloadSignal(onReloadSignal);
            // Una scrittura rifiutata dalla guardia anti-regressione (sync.js) vuol
            // dire che lo stato online è più avanti del nostro: non sovrascriviamo,
            // e lo diciamo. L'ultimo snapshot valido arriva comunque da sé.
            if (MultiplayerSync.onPushReject) MultiplayerSync.onPushReject(() => {
                showPieceNotice('Salvataggio annullato: la partita online è più avanti. Ricarico lo stato aggiornato.');
            });
            // Un salvataggio fallito per rete/transazione si ritenta ricostruendo lo
            // stato DAL VIVO (non rispedendo quello vecchio): vedi sync.js.
            if (MultiplayerSync.setRetryHook) MultiplayerSync.setRetryHook(saveAutoSave);
        } else {
            loadAutoSave();
        }
    }

    // Presenza aggiornata da Firestore: si tiene la mappa e si ridipinge la palette
    // (solo l'editor ce l'ha; sulla plancia non fa nulla).
    function applyPresence(map) {
        presenceMap = map || {};
        if (document.getElementById('palette')) initPalette();
    }

    // ONLINE ORA? La plancia del giocatore rinnova il suo doc di presenza ogni
    // PRESENCE_BEAT_MS finché la scheda è in primo piano, e scrive online:false
    // quando la lascia (scheda nascosta / chiusa). Se quell'ultimo segnale non parte
    // (telefono in standby, rete persa) il badge si spegne da sé dopo
    // PRESENCE_STALE_MS senza battiti. 5 minuti apposta: ogni battito è una lettura
    // per OGNI client in ascolto su `presence` (quota Firestore).
    var PRESENCE_BEAT_MS = 5 * 60 * 1000;
    var PRESENCE_STALE_MS = 7 * 60 * 1000;
    var presenceSelf = null;       // il regno che QUESTA plancia segna (solo giocatori)
    var presenceOnline = null;     // ultimo stato scritto: evita doppioni hide/pagehide
    var presenceLastWrite = 0;
    var presenceBeatOn = false;

    function presenceAtMs(rec) {
        if (!rec || !rec.at) return 0;
        if (typeof rec.at.toMillis === 'function') return rec.at.toMillis();
        if (typeof rec.at.seconds === 'number') return rec.at.seconds * 1000;
        return 0;
    }
    function presenceIsOnline(rec) {
        const at = presenceAtMs(rec);
        return !!rec && rec.online !== false && at > 0 && (Date.now() - at) < PRESENCE_STALE_MS;
    }
    function presenceAgo(ms) {
        const min = Math.max(0, Math.round((Date.now() - ms) / 60000));
        if (min < 1) return 'ora';
        if (min < 60) return min + ' min fa';
        const h = Math.round(min / 60);
        if (h < 48) return h + ' h fa';
        return Math.round(h / 24) + ' g fa';
    }
    // Testo e tono del badge di un regno preso: 🟢 sulla plancia adesso, ⚪ da
    // quanto manca. Un doc vecchio (senza `online`, scritto prima del battito)
    // vale come "visto" all'ora dell'apertura.
    function presenceBadge(rec) {
        const at = presenceAtMs(rec);
        if (presenceIsOnline(rec)) return { cls: 'is-online', text: '🟢 Online ora' };
        return { cls: 'is-away', text: '👤 Preso · ' + (at ? 'visto ' + presenceAgo(at) : 'mai entrato') };
    }
    // Ridipinge in place i badge della palette (il "visto N min fa" invecchia
    // anche senza snapshot nuovi): niente initPalette, non si perde un campo
    // e-mail mentre lo si scrive.
    function refreshPresenceBadges() {
        document.querySelectorAll('#palette .player-claim[data-invite]').forEach(el => {
            const b = presenceBadge(presenceMap[el.dataset.invite]);
            el.classList.toggle('is-online', b.cls === 'is-online');
            el.classList.toggle('is-away', b.cls === 'is-away');
            el.textContent = b.text;
        });
    }

    function beatPresence(online, force) {
        if (!presenceSelf) return;
        const now = Date.now();
        // Tornare sulla scheda già segnata online da poco non riscrive (quota).
        if (!force && online === presenceOnline && online && now - presenceLastWrite < 60000) return;
        if (!force && online === presenceOnline && !online) return;
        presenceOnline = online;
        presenceLastWrite = now;
        MultiplayerSync.setPresence(presenceSelf.invite, Object.assign({}, presenceSelf, { online }));
    }
    function startPresenceBeat() {
        if (presenceBeatOn) return;
        presenceBeatOn = true;
        setInterval(() => {
            if (document.visibilityState === 'visible') beatPresence(true, true);
        }, PRESENCE_BEAT_MS);
        document.addEventListener('visibilitychange', () => {
            beatPresence(document.visibilityState === 'visible', false);
        });
        window.addEventListener('pagehide', () => beatPresence(false, false));
    }

    // Geometria della mappa (bordo delle province, ancoraggi di terra e di mare):
    // vive in js/map-anchors.js, che non sa nulla del gioco ed è verificabile da
    // solo. Qui restano solo gli alias, per non riscrivere mezzo file.
    // ATTENZIONE: alias dichiarati come `function` e non come `const arrow`. initMap()
    // gira in cima a questa closure e da lì scende fino a renderResourceMarkers: un
    // `const` più in basso nel file è ancora nella sua zona morta e lancia
    // "Cannot access before initialization". L'errore veniva inghiottito dal
    // try/catch di loadAutoSave e la partita salvata non si caricava più (la plancia
    // diceva "Partita non avviata"). Le function declaration sono hoistate: nessun buco.
    function boundaryPoints(p) { return MapAnchors.boundaryPoints(p); }

    // Registra un punto in una griglia spaziale (hash) su una cella e le 8 adiacenti,
    // cosi' due punti a cavallo del bordo di cella si incontrano lo stesso.
    function hashPoint(cells, id, x, y, cell) {
        const cx = Math.round(x / cell), cy = Math.round(y / cell);
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                const key = (cx + dx) + ':' + (cy + dy);
                let set = cells.get(key);
                if (!set) { set = new Set(); cells.set(key, set); }
                set.add(id);
            }
        }
    }

    // Costruisce un grafo di adiacenza da una griglia: due province che condividono
    // almeno una cella sono vicine.
    function graphFromCells(cells, ids) {
        const graph = {};
        ids.forEach(id => { graph[id] = new Set(); });
        cells.forEach(set => {
            if (set.size < 2) return;
            const arr = Array.from(set);
            for (let i = 0; i < arr.length; i++)
                for (let j = i + 1; j < arr.length; j++) {
                    graph[arr[i]].add(arr[j]);
                    graph[arr[j]].add(arr[i]);
                }
        });
        return graph;
    }

    // Campiona il perimetro di ogni provincia una sola volta (densita' alta) e produce
    // DUE grafi di adiacenza:
    //   - full: griglia grossa -> include anche i brevi salti via mare (per usi futuri: navi)
    //   - land: griglia fine   -> solo confini che si toccano davvero via terra.
    // Idea: un confine condiviso ha punti quasi coincidenti sui due lati (distanza ->0 con
    // molti campioni), mentre uno stretto di mare mantiene un divario -> nella griglia fine
    // i due lati non condividono celle e il collegamento sparisce.
    // Le province VERE: i path.state che hanno un id. L'alone costiero
    // (map-decor.js) è un clone congelato di #map-group con gli id rimossi, e
    // ha la stessa classe: senza questo filtro entrava nel grafo delle adiacenze
    // come un unico nodo "" confinante con tutto il mondo (e finiva anche nei
    // presidi neutrali). Unica porta d'accesso all'elenco delle province.
    // Memoizzata: la geografia non cambia mai, ma questa funzione gira decine di
    // volte per ogni clic e ogni azione (render, popolarità, capitale…) e la
    // querySelectorAll sull'SVG intero costava ~1,5 ms a chiamata — metà del tempo
    // di un'azione. Si rifà solo se l'SVG cambia (initMap) o i path si staccano.
    // Si restituisce una COPIA: chi la ordina o la filtra non tocca la cache.
    // `var` e non `let`: initMap gira in cima alla closure e chiama questa funzione
    // prima che la riga venga raggiunta (zona morta, vedi "Alias di funzione").
    var provincePathsCache = null, provincePathsRoot = null;
    function provincePaths(svg) {
        const root = svg || mapSvg();
        if (!root) return [];
        if (root !== provincePathsRoot || !provincePathsCache ||
            (provincePathsCache.length && !provincePathsCache[0].isConnected)) {
            provincePathsCache = Array.from(root.querySelectorAll('path.state')).filter(p => isPlayableProvince(p.id));
            provincePathsRoot = root;
        }
        return provincePathsCache.slice();
    }

    function computeNeighborGraph(svg) {
        const CELL_FULL = 0.6;    // griglia grossa (comportamento storico, permissivo)
        const CELL_LAND = 0.32;   // griglia fine: separa terra (contatto) da mare (divario)
        const cellsFull = new Map();
        const cellsLand = new Map();
        const ids = [];

        provincePaths(svg).forEach(path => {
            const id = path.id;
            ids.push(id);
            const pts = boundaryPoints(path);
            for (let i = 0; i < pts.length; i++) {
                hashPoint(cellsFull, id, pts[i].x, pts[i].y, CELL_FULL);
                hashPoint(cellsLand, id, pts[i].x, pts[i].y, CELL_LAND);
            }
        });

        // Le correzioni a mano (landNotAdjacent) le applica chi riceve i grafi,
        // così valgono anche sul file già calcolato senza rigenerarlo.
        return { full: graphFromCells(cellsFull, ids), land: graphFromCells(cellsLand, ids) };
    }

    // CONFINI CHE LA GRIGLIA VEDE MA NON CI SONO (regola dell'utente). La griglia
    // fine accetta contatti fino a ~0,8 unità, quindi due province le cui PUNTE
    // si sfiorano in un incrocio a quattro risultano confinanti anche se fra
    // loro passano le altre due. Si correggono a mano, coppia per coppia, dopo
    // averle guardate sulla mappa: un criterio automatico sulla lunghezza del
    // contatto toccherebbe anche gli stretti (Messina, Gibilterra…), che sono
    // un'altra questione e restano confini di terra.
    // Due difetti diversi, entrambi controllati a occhio una coppia per volta:
    //   - PUNTE che si sfiorano in un incrocio (es. Posen–Mazovia: 0,49 unità
    //     dove si incontrano West Prussia e Greater Poland; i Four Corners
    //     americani);
    //   - BRICIOLE di Tabriz: il suo path ha sotto-tracciati di area zero sparsi
    //     dentro Urmia, Diyarbakir, Mosul ed Erzurum — punti di bordo senza
    //     provincia attorno, che la griglia scambia per un confine.
    // Chi ne trova un'altra la guarda prima sulla mappa (riempimenti veri, non
    // vertici) e la aggiunge qui. Sicurezza, Benessere, nebbia, attacchi e bot
    // leggono tutti NEIGHBORS_LAND: si ricalcolano da soli.
    // `function` e non `const`: vedi la nota sugli alias di MapAnchors.
    function landNotAdjacent() {
        return [
            // punte che si sfiorano — Europa
            ['Posen', 'Mazovia'], ['Riga', 'Vilnius'], ['Smolensk', 'Vitebsk'],
            ['Courland', 'Vitebsk'], ['Minsk', 'Volhynia'], ['Kiev', 'Moldavia'],
            ['Bessarabia', 'Wallachia'], ['Anhalt', 'Mecklenburg'], ['Gelre', 'Hannover'],
            ['Flanders', 'Ruhr'], ['Picardy', 'Wallonia'], ['Baden', 'West_Switzerland'],
            ['Franche_Comte', 'Savoy'], ['Aquitaine', 'Catalonia'], ['Lombardy', 'Romagna'],
            ['South_Tyrol', 'Styria'], ['Skopia', 'Western_Thrace'],
            // lembo di contatto in Lapponia, geograficamente impossibile
            ['Trondelag', 'Oulu'],
            // col nord accorciato (2026-12-25) lo stretto dei Tartari è diventato un filo
            ['Amur', 'Sakhalin'],
            // punte che si sfiorano — Asia, Africa, Americhe
            ['Armenia', 'Erzurum'], ['Hedjaz', 'Palestine'], ['Aktobe', 'Ufa'],
            ['Aktobe', 'Khiva'], ['Dzungaria', 'Fergana'], ['Fergana', 'Pashtunistan'],
            ['Bornu', 'North_Cameroon'], ['Botswana', 'South_Angola'],
            ['Antioquia', 'Guaviare'], ['Bahia', 'Maranhao'],
            ['New_Mexico', 'Utah'], ['Arizona', 'Colorado'],
            // briciole di Tabriz
            ['Tabriz', 'Diyarbakir'], ['Tabriz', 'Greater_Caucasus'],
            ['Tabriz', 'Mosul'], ['Tabriz', 'Erzurum'],
        ];
    }

    // Inietta una sola volta i <symbol> delle risorse nei <defs> del root SVG.
    // Parsing via DOMParser (image/svg+xml) per preservare viewBox/camelCase.
    function injectResourceDefs(svg) {
        if (typeof RESOURCE_SYMBOLS === 'undefined') return;
        if (svg.querySelector('#res-defs')) return;
        const doc = new DOMParser().parseFromString(
            `<svg xmlns="${SVG_NS}"><defs id="res-defs">${RESOURCE_SYMBOLS}</defs></svg>`,
            'image/svg+xml'
        );
        const defs = doc.querySelector('#res-defs');
        if (defs) svg.insertBefore(document.importNode(defs, true), svg.firstChild);
    }

    // Risorsa attualmente assegnata a una provincia (attributo runtime data-resource).
    function resourceKeyOf(path) {
        const k = path.getAttribute('data-resource');
        return (k && typeof RESOURCES !== 'undefined' && RESOURCES[k]) ? k : '';
    }

    function pointInPath(path, x, y) { return MapAnchors.pointInPath(path, x, y); }

    // Il CORPO PRINCIPALE della provincia (ignora isole lontane usando la mediana
    // dei punti del perimetro): è il riquadro in cui si cercano le ancore.
    function mainBodyBBox(path) { return MapAnchors.mainBodyBBox(path); }

    // POSA DELL'ICONA-RISORSA (regola dell'utente, 2026-10-14: "sposta la risorsa
    // leggermente più al centro" e non sotto le pedine — in Lancashire l'angolo
    // scelto cadeva proprio sul punto delle truppe). Prima si prendeva un ANGOLO
    // del riquadro senza sapere dove stessero le pedine. Ora si cerca, su una
    // griglia dentro il corpo principale, il punto più vicino al centro la cui
    // icona sta TUTTA nella provincia e non tocca la ZONA DELLE PEDINE: il
    // rettangolo di una fila attorno all'ancora di terra (MapAnchors.landAnchor),
    // pallino del numero compreso. Le pedine non si spostano mai da lì, quindi
    // la zona è fissa e la risorsa non salta di posto a ogni mossa — e le strade,
    // che schivano le risorse, restano ferme anche loro.
    // Due zone: quella di UNA pedina va evitata a ogni costo; quella di una fila
    // da DUE (truppe + un edificio) si evita se la provincia ha spazio. Dove non
    // c'è spazio per niente (province minuscole) vince il minimo di sovrapposizione.
    // Memoizzato sul path per misura: la geografia non cambia mai.
    // Le misure da cui dipende il posto delle risorse: se cambiano, i posti nel
    // file della geografia non valgono più e si ricalcolano.
    function resourceKeyOfSizes() {
        return [RES_SIZE, RES_SIZE_MIN, RES_FIT, RES_SHRINK, PIECE_SIZE, PIECE_SIZE_MIN, PIECE_FIT].join();
    }

    // Tutta la geografia calcolata DAL VIVO, per scripts/genera-geografia.js
    // (che apre la pagina con ?nogeo=1). Gli approdi si assegnano nell'ordine
    // delle province, una volta per tutte.
    function geoDump() {
        const svg = mapSvg();
        const all = Array.from(svg.querySelectorAll('#map-group path.state')).filter(p => p.id);
        const ids = all.map(p => p.id), pos = new Map(ids.map((id, i) => [id, i]));
        const n4 = v => Math.round(v * 1e4) / 1e4;
        const lista = set => Array.from(set || []).map(id => Geo.enc(pos.get(id))).join('');
        // Gli approdi occupati stanno sull'SVG che contiene le province (ce n'è uno
        // dentro l'altro), non su quello esterno: azzerare quello sbagliato lasciava
        // approdi fantasma che spingevano al largo le navi.
        all.forEach(p => { p.ownerSVGElement.__seaSpots = []; });
        all.forEach(p => { delete p.__seaAnchor; });
        const pt = a => a ? [n4(a.x), n4(a.y), n4(a.r)] : null;
        const g = SeaRoutes.gridOf(svg);
        if (!g.ready || g.ids.join() !== ids.join()) throw new Error('griglia del mare non pronta');
        const graph = computeNeighborGraph(svg);
        const reach = {};
        Object.values(SeaRoutes.RANGE).forEach(r => {
            reach[r] = ids.map(id => lista(SeaRoutes.distances(svg, id, r).keys()));
        });
        return {
            mappa: Geo.hash(RAW_SVG_CONTENT),
            giocabili: Geo.hash(provincePaths(svg).map(p => p.id).join()),
            resKey: resourceKeyOfSizes(),
            ids,
            bbox: all.map(p => { const b = mainBodyBBox(p); return b ? [n4(b.x), n4(b.y), n4(b.w), n4(b.h)] : null; }),
            landAnchor: all.map(p => pt(MapAnchors.landAnchor(p))),
            seaAnchor: all.map(p => pt(MapAnchors.seaAnchor(p))),
            res: all.map(p => { const a = markerAnchor(p); return a ? [n4(a.x), n4(a.y), n4(a.size)] : null; }),
            full: ids.map(id => lista(graph.full[id])),
            land: ids.map(id => lista(graph.land[id])),
            reach,
            grid: Geo.encodeGrid(g.kind, g.prov)
        };
    }

    function markerAnchor(path) {
        const bb = mainBodyBBox(path);
        if (!bb) return null;
        const size = Math.max(RES_SIZE_MIN, Math.min(Math.min(bb.w, bb.h) * RES_FIT, RES_SIZE));
        const memo = path.__resAnchor;
        if (memo && memo.key === size) return memo.out;
        const out = (window.Geo && Geo.resource(path.id, resourceKeyOfSizes())) ||
            resourceSpot(path, bb, size) || cornerAnchor(path, bb, size);
        path.__resAnchor = { key: size, out };
        return out;
    }

    // LA RISORSA STA SEMPRE TUTTA DENTRO LA SUA PROVINCIA (regola dell'utente:
    // un'icona che sborda sembra della provincia accanto — il grano di Hail
    // pareva in Siria). È il vincolo che viene PRIMA di tutto; poi, in ordine:
    //   1. non toccare le pedine, anche a costo di rimpicciolire un po' l'icona
    //      (fino a RES_SHRINK della sua misura);
    //   2. se nemmeno piccola trova un posto libero, la misura piena accanto
    //      alle pedine col minimo di sovrapposizione — ma dentro i confini;
    //   3. ultima spiaggia (isolotti): sul punto più profondo, grande quanto il
    //      raggio libero che ha attorno.
    function resourceSpot(path, bb, size) {
        const la = MapAnchors.landAnchor(path);
        if (!la) return null;
        const ps = Math.max(PIECE_SIZE_MIN, Math.min(Math.min(bb.w, bb.h) * PIECE_FIT, PIECE_SIZE));
        // Rettangoli [x0,y0,x1,y1] delle pedine: la fila è centrata sull'ancora,
        // il pallino sporge in alto a destra (vedi drawPieceRow).
        const zone = (n) => {
            const w = n * ps + (n - 1) * ps * 0.12;
            return [la.x - w / 2, la.y - ps * 0.68, la.x + w / 2 + ps * 0.18, la.y + ps / 2];
        };
        const z1 = zone(1), z2 = zone(2);
        const overlap = (z, x, y, h) => {
            const ox = Math.min(z[2], x + h) - Math.max(z[0], x - h);
            const oy = Math.min(z[3], y + h) - Math.max(z[1], y - h);
            return (ox > 0 && oy > 0) ? ox * oy : 0;
        };
        const ccx = bb.x + bb.w / 2, ccy = bb.y + bb.h / 2;
        // L'icona è un tondo: è dentro se lo sono il centro e sedici punti appena
        // sotto il suo bordo (il contorno bianco sottile può sfiorare il confine).
        // Otto non bastavano: fra un raggio e l'altro una punta di costa passava.
        const inside = (x, y, h) => {
            if (!pointInPath(path, x, y)) return false;
            const k = h * 0.95;
            for (let a = 0; a < 16; a++) {
                const t = a * Math.PI / 8;
                if (!pointInPath(path, x + Math.cos(t) * k, y + Math.sin(t) * k)) return false;
            }
            return true;
        };
        // Candidati per una misura, dal migliore: lontano dalle pedine, poi vicino al centro.
        const candidates = (s) => {
            const h = s / 2, N = 14, out = [];
            for (let i = 0; i <= N; i++) {
                for (let j = 0; j <= N; j++) {
                    const x = bb.x + h + Math.max(0, bb.w - s) * i / N;
                    const y = bb.y + h + Math.max(0, bb.h - s) * j / N;
                    const o1 = overlap(z1, x, y, h);
                    out.push({ x, y, h, o1, score: o1 * 1000 + overlap(z2, x, y, h) * 40 + Math.hypot(x - ccx, y - ccy) });
                }
            }
            return out.sort((a, b) => a.score - b.score);
        };
        const spot = (c) => ({ x: c.x - c.h, y: c.y - c.h, size: c.h * 2 });
        const lists = RES_SHRINK.map(f => candidates(size * f));
        // 1. Tutta dentro e lontana dalle pedine, alla misura più grande possibile.
        for (const list of lists) {
            for (const c of list) {
                if (c.o1 > 0) break;               // ordinati: da qui toccano tutti
                if (inside(c.x, c.y, c.h)) return spot(c);
            }
        }
        // 2. Tutta dentro, alla misura più grande possibile, toccando le pedine
        //    il meno possibile.
        for (const list of lists) {
            for (const c of list) if (inside(c.x, c.y, c.h)) return spot(c);
        }
        // 3. Isolotti e province filiformi: il punto più profondo, e l'icona si
        //    stringe finché non ci sta davvero (il raggio di landAnchor è misurato
        //    su un bordo sfoltito e da solo non garantisce niente).
        let s = Math.min(size * RES_SHRINK[RES_SHRINK.length - 1], la.r * 2);
        while (s > 1.2 && !inside(la.x, la.y, s / 2)) s *= 0.85;
        s = Math.max(s, 1.2);
        return { x: la.x - s / 2, y: la.y - s / 2, size: s };
    }

    // Ripiego di sempre: un angolo del corpo principale, scivolando verso il centro.
    function cornerAnchor(path, bb, size) {
        const mx = bb.x, my = bb.y, mw = bb.w, mh = bb.h;
        const inset = size * 0.6;
        const ccx = mx + mw / 2, ccy = my + mh / 2; // centro del corpo principale
        const corners = [
            [mx + inset, my + inset],               // alto-sinistra (preferito)
            [mx + mw - inset, my + inset],          // alto-destra
            [mx + inset, my + mh - inset],          // basso-sinistra
            [mx + mw - inset, my + mh - inset],     // basso-destra
            [ccx, ccy]                              // centro (ultima spiaggia)
        ];
        let cx = ccx, cy = ccy;
        for (const [qx, qy] of corners) {
            let ok = null;
            // Dall'angolo scivola verso il centro finche' il punto e' dentro il poligono.
            for (let t = 0; t <= 1.0001; t += 0.2) {
                const px = qx + (ccx - qx) * t, py = qy + (ccy - qy) * t;
                if (pointInPath(path, px, py)) { ok = [px, py]; break; }
            }
            if (ok) { cx = ok[0]; cy = ok[1]; break; }
        }
        return { x: cx - size / 2, y: cy - size / 2, size };
    }

    // Disegna (o ridisegna) l'icona-risorsa ancorata al corpo principale di UNA
    // provincia, accanto alla zona delle pedine (vedi markerAnchor). Nascosta se
    // la provincia e' in nebbia.
    function renderMarkerForPath(svg, path) {
        svg.querySelectorAll(`.resource-marker[data-prov="${CSS.escape(path.id)}"]`).forEach(m => m.remove());
        const key = resourceKeyOf(path);
        if (!key) return;
        const a = markerAnchor(path);
        if (!a) return;
        const use = document.createElementNS(SVG_NS, 'use');
        use.setAttribute('href', '#res-' + key);
        use.setAttributeNS(XLINK_NS, 'href', '#res-' + key);
        use.setAttribute('x', a.x);
        use.setAttribute('y', a.y);
        use.setAttribute('width', a.size);
        use.setAttribute('height', a.size);
        use.setAttribute('class', 'resource-marker');
        use.setAttribute('data-prov', path.id);
        use.setAttribute('pointer-events', 'none');
        if (path.classList.contains('fog')) use.style.display = 'none';
        svg.appendChild(use);
    }

    // Ridisegna tutti i marker dall'attributo data-resource di ogni provincia.
    function renderResourceMarkers(svg) {
        if (typeof RESOURCES === 'undefined') return;
        svg.__resDrawn = true;
        injectResourceDefs(svg);
        svg.querySelectorAll('.resource-marker').forEach(m => m.remove());
        provincePaths(svg).forEach(path => renderMarkerForPath(svg, path));
        // Le strade schivano le icone-risorsa (vedi freeRoadIndex): se le icone
        // cambiano, le strade vanno rifatte o resterebbero sotto quelle nuove.
        renderRoads(svg);
    }

    // Snapshot { provinceId: risorsa } delle sole province con risorsa assegnata.
    function collectResources(svg) {
        const out = {};
        provincePaths(svg).forEach(p => {
            const k = resourceKeyOf(p);
            if (k) out[p.id] = k;
        });
        return out;
    }

    // Applica uno snapshot risorse (autoritativo): le province non presenti
    // restano senza risorsa. Usato al caricamento di stato salvato/cloud.
    function applyResourceState(map) {
        const svg = mapSvg();
        if (!svg || !map || typeof map !== 'object') return;
        // Le risorse non cambiano quasi mai: se lo stato ricevuto è identico a
        // quello già disegnato, niente ridisegno (~275 ms risparmiati a snapshot).
        let changed = !svg.__resDrawn;
        provincePaths(svg).forEach(p => {
            const k = map[p.id];
            const want = (k && typeof RESOURCES !== 'undefined' && RESOURCES[k]) ? k : null;
            if (p.getAttribute('data-resource') === want) return;
            changed = true;
            if (want) p.setAttribute('data-resource', want);
            else p.removeAttribute('data-resource');
        });
        if (changed) renderResourceMarkers(svg);
    }

    // ====================== RELIGIONE ======================
    // La fede di una provincia vive nell'attributo data-religione, come la
    // risorsa. È dato di mappa (parte della posizione di partenza), non di
    // partita: viaggia negli snapshot accanto a resources/pieces/roads.
    function religionKeyOf(path) {
        const raw = path && path.getAttribute('data-religione');
        if (!raw || typeof Religions === 'undefined') return '';
        // Canonicalizza: una fede ritirata (data d'archivio o mappa vecchia) si
        // legge come quella in cui è confluita (Religions.LEGACY), così non svanisce.
        const k = Religions.canonical(raw);
        return Religions.exists(k) ? k : '';
    }

    // ====================== TERRENO ======================
    // Il terreno (§9) non è stato di partita né dato di mappa modificabile: è la
    // geografia, sempre uguale, e sta in data/province_terrain.js. Non entra
    // negli snapshot e non si dipinge nell'editor — si legge e basta. Memoizzato
    // sull'elemento perché la vista-mappa per terreno lo chiede a tutte e 628 le
    // province a ogni refresh, e provinceLabel non è gratis.
    function terrainKeyOf(path) {
        if (!path || typeof Terrain === 'undefined') return '';
        if (path.__terrain === undefined) path.__terrain = Terrain.of(provinceLabel(path));
        return path.__terrain;
    }

    // Snapshot { provinceId: fede } delle sole province con religione assegnata.
    // Il suffisso '*' marca la fede FISSATA dalla conquista (data-fede-conq): così
    // viaggia nel salvataggio e uno scisma incontrato dopo un ricaricamento non la
    // tocca (§la fede segue la spada).
    function collectReligions(svg) {
        const out = {};
        provincePaths(svg || mapSvg()).forEach(p => {
            const k = religionKeyOf(p);
            if (!k) return;
            out[p.id] = p.getAttribute('data-fede-conq') ? k + '*' : k;
        });
        return out;
    }

    // Applica uno snapshot religioni: le province presenti prendono la fede
    // indicata, le altre restano come stanno (uno snapshot vuoto non spoglia la
    // mappa dei seed iniziali). Il '*' finale ripristina il vincolo di conquista.
    // Poi ridisegna, perché la vista-fede dipende da qui.
    function applyReligionState(map) {
        const svg = mapSvg();
        if (!svg || !map || typeof map !== 'object') return;
        provincePaths(svg).forEach(p => {
            let v = map[p.id];
            if (typeof v !== 'string' || !v) return;
            const locked = v.charAt(v.length - 1) === '*';
            if (locked) v = v.slice(0, -1);
            const k = (typeof Religions !== 'undefined') ? Religions.canonical(v) : v;
            if (k && typeof Religions !== 'undefined' && Religions.exists(k)) {
                p.setAttribute('data-religione', k);
                if (locked) p.setAttribute('data-fede-conq', '1');
                else p.removeAttribute('data-fede-conq');
            }
        });
        if (mapPaintMode === 'fede') refreshMapDisplay();
    }

    // Rimette la mappa delle fedi com'era al Mille: ogni provincia torna al suo
    // seed (eccezione per nome, poi blocco regionale — gli stessi due passi di
    // initMap) e nessuna resta agganciata alla corona di un regno (data-fede-conq).
    // La chiama GameActions.prepareGame (il choke point della partita nuova, dove
    // il calendario torna al turno 1):
    // senza, una partita nuova cominciava nel 1000 con l'Inghilterra protestante,
    // perché la Riforma dalla partita PRECEDENTE era rimasta scritta sulla mappa —
    // e da lì in poi gli scismi del calendario non avevano più niente da spezzare.
    function resetReligions() {
        const svg = mapSvg();
        if (!svg || typeof Religions === 'undefined') return 0;
        let n = 0;
        provincePaths(svg).forEach(p => {
            p.removeAttribute('data-fede-conq');
            let b = null; try { b = p.getBBox(); } catch (e) { b = null; }
            const cx = b ? b.x + b.width / 2 : 0;
            const cy = b ? b.y + b.height / 2 : 0;
            const faith = Religions.seedFaith(provinceLabel(p), cx, cy);
            if (!faith) return;
            if (religionKeyOf(p) !== faith) n++;
            p.setAttribute('data-religione', faith);
        });
        refreshMapDisplay();
        return n;
    }

    // Religione di STATO di un regno = fede della provincia della sua Capitale.
    // Nessuna Capitale → nessuna religione di stato (null).
    //
    // L'ECCEZIONE È CHI NON HA UNA FEDE PROPRIA (l'Orda, `senzaFede` in
    // js/doctrines.js — regola dell'utente: i Mongoli non hanno religione,
    // assimilano quella dei paesi conquistati). Per loro la fede di stato non sta
    // in un seggio ma nelle TERRE: è quella della maggioranza delle province, e
    // cambia da sé man mano che l'impero cambia forma. Vale per quel che si
    // PROFESSA — la plancia, le famiglie di fede, la diplomazia; quel che si
    // IMPONE conquistando è un'altra domanda, e la risposta è "niente"
    // (imposedFaithOf in game-actions.js: la provincia presa tiene i suoi dèi).
    function stateReligionOf(player) {
        if (!player) return null;
        if (typeof Doctrines !== 'undefined' && Doctrines.faithless(player)) {
            return assimilatedFaithOf(player.name);
        }
        // getCapitalPathFor cerca per COLORE: vuole il record del giocatore,
        // non il suo nome (col nome trovava sempre null e ogni regno risultava
        // senza religione di stato).
        const cap = getCapitalPathFor(player);
        return cap ? religionKeyOf(cap) : null;
    }

    // La fede ASSIMILATA: la confessione più diffusa fra le province del regno.
    // A parità di province vince la prima incontrata sulla mappa — deterministico,
    // e comunque un pareggio dura un decennio. Null finché non si possiede nulla
    // che abbia una fede.
    function assimilatedFaithOf(playerName) {
        const conta = new Map();
        ownedPaths(playerName).forEach(p => {
            const f = religionKeyOf(p);
            if (f) conta.set(f, (conta.get(f) || 0) + 1);
        });
        let best = null;
        conta.forEach((n, f) => { if (!best || n > best.n) best = { f, n }; });
        return best ? best.f : null;
    }

    // Province possedute da `playerName` la cui fede appartiene alla FAMIGLIA
    // indicata (cristiani, musulmani…): è il conto su cui poggiano gli obiettivi
    // di prestigio ("conquista 3 province cristiane"). `family` null → tutte.
    function provincesByFamily(playerName, family) {
        return ownedPaths(playerName).filter(p => {
            const f = religionKeyOf(p);
            if (!f) return false;
            return !family || (Religions.familyOf(f) === family);
        });
    }

    // ====================== FIGURE (pedine di gioco) ======================
    // Modello "Risiko da tavolo":
    //   - data-pieces  = lista "tipo:quantita" separata da virgole, es.
    //                    "soldato:3,citta:1". Le unita' mobili si impilano (mostrano
    //                    il numero); generale ed edifici restano a 1 (vedi PIECES.max).
    //   - data-pc-color = colore dell'"esercito" su quella provincia (memorizzato al
    //                    piazzamento dal giocatore selezionato). Cosi' le figure hanno
    //                    un colore proprio anche su province senza proprietario.
    // PIECE_NEUTRAL (dichiarato in cima) e' il fallback se non c'e' ne' colore
    // memorizzato ne' proprietario.

    function injectPieceDefs(svg) {
        if (typeof PIECE_SYMBOLS === 'undefined') return;
        if (svg.querySelector('#pc-defs')) return;
        const doc = new DOMParser().parseFromString(
            // xmlns:xlink va dichiarato: i simboli usano <use xlink:href> e il
            // parser XML (image/svg+xml) rifiuta un prefisso non dichiarato.
            `<svg xmlns="${SVG_NS}" xmlns:xlink="${XLINK_NS}"><defs id="pc-defs">${PIECE_SYMBOLS}</defs></svg>`,
            'image/svg+xml'
        );
        const defs = doc.querySelector('#pc-defs');
        if (defs) svg.insertBefore(document.importNode(defs, true), svg.firstChild);
    }

    function pieceMax(type) {
        return (typeof PIECES !== 'undefined' && PIECES[type] && PIECES[type].max) || 1;
    }

    // ====================== SCAFI (docs/GAME_DESIGN.md §9.2) ======================
    // Le navi NON si contano come i soldati: ogni scafo è una pedina a sé, con il
    // suo carico di uomini, perché quel numero va MOSTRATO a chi la vede o la
    // intercetta. Due Navi nella stessa provincia sono due scafi distinti: 16
    // uomini possono partire 8+8 su due chiglie dirette a due bersagli diversi.
    //
    //   data-ships = "barca:8,barca:0,vascello:15" — UNA voce per scafo, in ordine.
    //
    // Perché un attributo separato da data-pieces: lì la forma è "tipo:quantità" e
    // una quantità non può portare carichi diversi. Restano però in data-pieces per
    // il CONTEGGIO: piecesOf() sintetizza le voci-nave leggendo di qui, così tutto
    // ciò che vuole solo sapere "quante navi ha" (countPiece, kingdom-stats, la
    // plancia) continua a funzionare senza sapere che esistono gli scafi.
    // Carico massimo di uno scafo (§9.2). È una `function` con i numeri dentro,
    // non un `const` con una tabella, e non è pigrizia: `initMap` → `loadAutoSave`
    // → `applyPieceState` legge gli scafi PRIMA che i `const` di questa metà della
    // closure siano inizializzati, quindi una tabella dichiarata qui sarebbe ancora
    // nella sua zona morta ("Cannot access before initialization"). L'errore lo
    // inghiottiva il try/catch di loadAutoSave e lo stato salvato non si caricava
    // più. Le dichiarazioni di funzione sono hoistate e il buco non esiste — è la
    // stessa ragione per cui gli alias di MapAnchors sono `function` (CLAUDE.md).
    function shipCapacity(tipo) {
        if (tipo === 'barca') return 8;
        if (tipo === 'vascello') return 15;
        return 0;
    }

    function shipsOf(path) {
        const raw = path.getAttribute('data-ships');
        if (!raw) return [];
        const out = [];
        raw.split(',').forEach(tok => {
            const parts = tok.split(':');
            const tipo = (parts[0] || '').trim();
            if (SHIP_TYPES.indexOf(tipo) < 0) return;
            const n = parseInt(parts[1], 10);
            out.push({ tipo, carico: Math.max(0, Math.min(n > 0 ? n : 0, shipCapacity(tipo))) });
        });
        return out;
    }

    function setShips(path, arr) {
        const s = (arr || []).map(e => e.tipo + ':' + (e.carico || 0)).join(',');
        if (s) path.setAttribute('data-ships', s);
        else path.removeAttribute('data-ships');
    }

    function addShip(path, tipo, carico) {
        if (SHIP_TYPES.indexOf(tipo) < 0) return;
        const arr = shipsOf(path);
        arr.push({ tipo, carico: Math.max(0, Math.min(carico || 0, shipCapacity(tipo))) });
        setShips(path, arr);
    }

    // Toglie l'ULTIMO scafo di quel tipo (è quello appena messo: il pennello
    // dell'editor e il ritiro di una costruzione tolgono sempre l'ultimo).
    function removeShip(path, tipo) {
        const arr = shipsOf(path);
        for (let i = arr.length - 1; i >= 0; i--) {
            if (arr[i].tipo === tipo) { arr.splice(i, 1); break; }
        }
        setShips(path, arr);
    }

    // ====================== MERCENARI (docs/GAME_DESIGN.md §5.3) ======================
    // Quanti dei soldati di una provincia sono di ventura: data-merc="3".
    // Vive sul PATH e non sul record del giocatore perche' le truppe appartengono
    // a chi possiede la provincia (esattamente come le navi, §9.2): cosi' la quota
    // viaggia negli snapshot, sopravvive a un editto e non serve un secondo libro
    // mastro da tenere allineato.
    //
    // INVARIANTE: data-merc <= soldati presenti. La impone `setMerc`, e
    // `changePiece` la riapplica ogni volta che i soldati calano — nessun percorso
    // (pennello dell'editor compreso) puo' lasciare piu' mercenari che uomini.
    // Le funzioni sono dichiarate `function` apposta: `applyPieceState` gira in
    // cima alla closure, dove un `const` sarebbe ancora nella sua zona morta
    // (stessa ragione degli alias di MapAnchors, vedi CLAUDE.md).
    function mercOf(path) {
        const n = parseInt(path.getAttribute('data-merc'), 10);
        return n > 0 ? n : 0;
    }

    function setMerc(path, n) {
        const v = Math.max(0, Math.min(Math.floor(n || 0), countPiece(path, 'soldato')));
        if (v > 0) path.setAttribute('data-merc', String(v));
        else path.removeAttribute('data-merc');
    }

    // ====================== CAVALIERI (regola dell'utente) ======================
    // Quanti dei soldati di una provincia sono CAVALIERI: data-cav="2". Stessa
    // scelta dei mercenari: il cavaliere è un soldato dappertutto (presidio,
    // spostamenti, costi in soldati) e si distingue solo nel tiro di battaglia
    // (RisikoBattle: vale 1,4 all'attacco in campo aperto, meno fra i monti e sotto le mura). Vive sul PATH
    // perché le truppe sono di chi possiede la provincia.
    // INVARIANTE: mercenari + cavalieri <= soldati. Un uomo è o di ventura o a
    // cavallo, mai tutte e due: la impone `setCav`, e `changePiece` la riapplica
    // quando i soldati calano — in un calo generico (spese in soldati, pennello)
    // i cavalieri si tolgono per ULTIMI; chi decide che partono o cadono loro lo
    // fa esplicitamente in game-actions.js.
    function cavOf(path) {
        const n = parseInt(path.getAttribute('data-cav'), 10);
        return n > 0 ? n : 0;
    }

    function setCav(path, n) {
        const room = countPiece(path, 'soldato') - mercOf(path);
        const v = Math.max(0, Math.min(Math.floor(n || 0), room));
        if (v > 0) path.setAttribute('data-cav', String(v));
        else path.removeAttribute('data-cav');
    }

    // ====================== CANNONI (regola dell'utente 2026-12-11) ======================
    // Stesso schema del cavaliere: una quota dei soldati, data-cann="2". Il
    // pezzo d'assedio è un soldato dappertutto (presidio, spostamenti, costi in
    // soldati) e si distingue solo nel tiro di battaglia (RisikoBattle: devastante
    // contro le mura, vale meno in terreno chiuso). Vive sul PATH come il resto.
    function cannOf(path) {
        const n = parseInt(path.getAttribute('data-cann'), 10);
        return n > 0 ? n : 0;
    }

    function setCann(path, n) {
        const room = countPiece(path, 'soldato') - mercOf(path) - cavOf(path);
        const v = Math.max(0, Math.min(Math.floor(n || 0), room));
        if (v > 0) path.setAttribute('data-cann', String(v));
        else path.removeAttribute('data-cann');
    }

    // MIGLIORIE CIVICHE (§6.1): Sanità e Felicità vivono in data-welfare, una voce
    // per edificio nel formato `chiave:turnoCostruzione(:d se dormiente)`, es.
    // "acquedotto:4,teatro:6:d". Stanno sul PATH, non sul record del regno: sono
    // costruzioni della città-capitale e viaggiano con la provincia — spostare la
    // Capitale le lascia sulla vecchia sede (non contano più), conquistarla le
    // regala al vincitore. `turno` serve alla manutenzione (§6.1): garantisce un
    // primo ciclo pieno prima del primo prelievo. `dormiente` = manutenzione
    // saltata una volta: non conta più per il Benessere finché non si paga, e al
    // secondo salto crolla. Solo game-actions le muta; qui c'è il deposito.
    // Salvataggi vecchi ("acquedotto" senza turno) → turno 0, attiva: si migrano
    // da soli.
    function welfareOf(path) {
        if (!path) return [];
        const raw = path.getAttribute('data-welfare');
        if (!raw) return [];
        const out = [];
        raw.split(',').forEach(tok => {
            const parts = tok.split(':');
            const key = (parts[0] || '').trim();
            if (!key || typeof GameRules === 'undefined' || !GameRules.WELFARE_INDEX[key]) return;
            const turn = parseInt(parts[1], 10);
            out.push({ key, turn: turn > 0 ? turn : 0, dormant: parts.indexOf('d') >= 1 });
        });
        return out;
    }

    function setWelfare(path, list) {
        if (!path) return;
        // Accetta voci come oggetti {key,turn,dormant} o stringhe "chiave:turno:d".
        // Deduplica per chiave, preserva l'ordine, scarta le chiavi sconosciute.
        const seen = {};
        const toks = [];
        (list || []).forEach(e => {
            let key, turn, dormant;
            if (typeof e === 'string') {
                const p = e.split(':'); key = (p[0] || '').trim();
                turn = parseInt(p[1], 10); dormant = p.indexOf('d') >= 1;
            } else if (e && typeof e === 'object') { key = e.key; turn = e.turn; dormant = e.dormant; }
            if (!key || seen[key]) return;
            if (typeof GameRules !== 'undefined' && !GameRules.WELFARE_INDEX[key]) return;
            seen[key] = 1;
            let t = key + ':' + (turn > 0 ? turn : 0);
            if (dormant) t += ':d';
            toks.push(t);
        });
        if (toks.length) path.setAttribute('data-welfare', toks.join(','));
        else path.removeAttribute('data-welfare');
    }

    // Elenco (validato, con quantita') delle figure di una provincia: [{type,count}].
    // Le navi non stanno in data-pieces: si sintetizzano dagli scafi, così chi
    // conta non deve sapere nulla di carichi e chiglie.
    function piecesOf(path) {
        const out = [];
        const raw = path.getAttribute('data-pieces');
        if (raw) raw.split(',').forEach(tok => {
            const parts = tok.split(':');
            const type = (parts[0] || '').trim();
            if (!type || typeof PIECES === 'undefined' || !PIECES[type]) return;
            if (SHIP_TYPES.indexOf(type) >= 0) return;   // le navi vivono in data-ships
            let n = parseInt(parts[1], 10);
            if (!(n > 0)) n = 1;
            const ex = out.find(e => e.type === type);
            if (ex) ex.count = Math.min(ex.count + n, pieceMax(type));
            else out.push({ type, count: Math.min(n, pieceMax(type)) });
        });
        shipsOf(path).forEach(s => {
            const ex = out.find(e => e.type === s.tipo);
            if (ex) ex.count++;
            else out.push({ type: s.tipo, count: 1 });
        });
        return out;
    }

    function serializePieces(arr) {
        return arr.filter(e => e.count > 0 && SHIP_TYPES.indexOf(e.type) < 0)
            .map(e => e.type + ':' + e.count).join(',');
    }

    // Applica una lista [{type,count}] alla provincia (svuota gli attributi se vuota).
    // Le voci-nave si ignorano: gli scafi si toccano con addShip/removeShip.
    function setPieces(path, arr) {
        const s = serializePieces(arr);
        if (s) path.setAttribute('data-pieces', s);
        else {
            path.removeAttribute('data-pieces');
            if (!path.getAttribute('data-ships')) path.removeAttribute('data-pc-color');
        }
    }

    // +1 / -1 di un tipo (rispetta il max; '__erase__' svuota tutto).
    function changePiece(path, type, delta) {
        if (type === '__erase__') {
            path.removeAttribute('data-pieces');
            path.removeAttribute('data-ships');
            path.removeAttribute('data-pc-color');
            path.removeAttribute('data-merc');
            path.removeAttribute('data-cav');
            path.removeAttribute('data-cann');
            return;
        }
        if (typeof PIECES === 'undefined' || !PIECES[type]) return;
        if (SHIP_TYPES.indexOf(type) >= 0) {
            if (delta > 0) addShip(path, type, 0); else removeShip(path, type);
            return;
        }
        const max = pieceMax(type);
        const arr = piecesOf(path);
        const e = arr.find(x => x.type === type);
        if (!e) { if (delta > 0) arr.push({ type, count: Math.min(delta, max) }); }
        else { e.count = Math.max(0, Math.min(e.count + delta, max)); }
        setPieces(path, arr);
        // Rete di sicurezza dell'invariante dei mercenari: se i soldati calano, la
        // ventura non puo' restare piu' numerosa di loro. Chi vuole decidere QUALI
        // uomini se ne vanno (partenze proporzionali, perdite alla ventura per
        // prima) lo fa esplicitamente in game-actions.js: qui si tappa e basta.
        // Stesso discorso per cavalieri e cannoni: in un calo generico restano
        // finché ci sono fanti da togliere (prima cedono i fanti, poi la
        // ventura; cavalieri e cannoni, i reparti scelti e pagati, per ultimi).
        if (type === 'soldato' && delta < 0) {
            const tot = countPiece(path, 'soldato');
            const cav = Math.min(cavOf(path), tot);
            const cann = Math.min(cannOf(path), tot - cav);
            setMerc(path, Math.min(mercOf(path), tot - cav - cann));
            setCav(path, cav);
            setCann(path, cann);
        }
    }

    function ownerColorHex(path) {
        const owner = path.getAttribute('data-owner');
        const pObj = owner ? PLAYERS.find(p => p.name === owner) : null;
        return pObj ? pObj.color : null;
    }

    // Colore delle figure: colore proprietario > colore memorizzato > neutro.
    // Le truppe appartengono a chi possiede la PROVINCIA (vedi game-actions,
    // decree): su una provincia con padrone la bandiera è sempre la sua. Prima
    // vinceva il colore memorizzato, e un `data-pc-color` rimasto indietro
    // mostrava uomini svedesi su una provincia polacca (Oulu, turno 35).
    function pieceColorOf(path) {
        return ownerColorHex(path) || path.getAttribute('data-pc-color') || PIECE_NEUTRAL;
    }

    // Disegna (o ridisegna) le figure di UNA provincia: una fila compatta, piccola,
    // ancorata dentro il corpo della provincia (le navi in mare aperto accanto alla
    // costa) e ridotta per stare nello spazio libero. I tipi impilabili mostrano un
    // pallino col numero. Nascoste in nebbia.
    // Il centro del bounding box NON va bene come ancora: su Messico, Norvegia o
    // Cile cade fuori dalla provincia. Le ancore le calcola map-anchors.js, che
    // restituisce anche il raggio libero: la fila non deve sbordare da lì.
    // FIRMA di quel che si vede delle pedine di una provincia: tutto ciò che
    // renderPiecesForPath legge dal path. Si salva a ogni disegno, così
    // renderPieceMarkers (incrementale) ridisegna solo le province cambiate.
    function pieceSig(path) {
        return (path.getAttribute('data-pieces') || '') + '|' + (path.getAttribute('data-ships') || '') + '|' +
            (path.getAttribute('data-cav') || '') + '|' + (path.getAttribute('data-cann') || '') + '|' +
            (path.getAttribute('data-merc') || '') + '|' + (path.getAttribute('data-welfare') || '') + '|' +
            pieceColorOf(path) + '|' + (path.classList.contains('fog') ? 1 : 0);
    }

    function renderPiecesForPath(svg, path, noQuery) {
        if (!noQuery) svg.querySelectorAll(`.piece-marker[data-prov="${CSS.escape(path.id)}"]`).forEach(m => m.remove());
        path.__pcSig = pieceSig(path);
        const arr = piecesOf(path);
        if (!arr.length) return;
        const bb = mainBodyBBox(path);
        if (!bb) return;
        const color = pieceColorOf(path);
        const fogged = path.classList.contains('fog');
        const sizeBase = Math.max(PIECE_SIZE_MIN, Math.min(Math.min(bb.w, bb.h) * PIECE_FIT, PIECE_SIZE));

        let land = arr.filter(e => SHIP_TYPES.indexOf(e.type) < 0 && e.type !== 'strada');
        // I CAVALIERI sono una quota dei soldati (data-cav), non una voce di
        // data-pieces: sulla mappa però si vedono a parte, con la loro sagoma e il
        // loro numero accanto ai fanti — "8 uomini" diventa "6 fanti e 2 cavalieri".
        const cav = cavOf(path);
        if (cav > 0) {
            const out = [];
            land.forEach(e => {
                if (e.type !== 'soldato') { out.push(e); return; }
                if (e.count - cav > 0) out.push({ type: 'soldato', count: e.count - cav });
                out.push({ type: 'cavaliere', count: Math.min(cav, e.count) });
            });
            land = out;
        }
        // I CANNONI (regola dell'utente 2026-12-11): stessa idea, altra quota —
        // si estraggono da quel che resta marcato "soldato" dopo i cavalieri.
        const cann = cannOf(path);
        if (cann > 0) {
            const out = [];
            land.forEach(e => {
                if (e.type !== 'soldato') { out.push(e); return; }
                if (e.count - cann > 0) out.push({ type: 'soldato', count: e.count - cann });
                out.push({ type: 'cannone', count: Math.min(cann, e.count) });
            });
            land = out;
        }
        // Una pedina per TIPO di scafo: con più scafi dello stesso tipo nella
        // provincia ne esce una sola, col numerino in alto a destra come per le
        // truppe (nessun numero se ce n'è uno solo; niente carico nel pallino).
        const shipCount = new Map();
        shipsOf(path).forEach(s => shipCount.set(s.tipo, (shipCount.get(s.tipo) || 0) + 1));
        const ships = [];
        shipCount.forEach((n, tipo) => ships.push({ type: tipo, count: n, badge: n > 1 ? n : null }));

        // Dove sorge l'insediamento (per il fumo): di norma sopra l'ancora.
        let smokeAt = null;
        if (land.length) {
            const a = MapAnchors.landAnchor(path) || { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2, r: bb.w / 2 };
            const maxW = Math.min(bb.w * 0.9, Math.max(a.r * 2.2, sizeBase * 1.5));
            const lay = pieceLayout(path, land, a, sizeBase, maxW);
            if (lay) {
                // DUE FILE (regola dell'utente, 2026-12-03: in Transdanubia il
                // Mercato in fila con le truppe sbordava sulla provincia accanto):
                // truppe sopra, edificio sotto, la pila centrata sull'ancora.
                drawPieceRow(svg, path, lay.units, a.x, lay.uy, sizeBase, maxW, color, fogged);
                drawPieceRow(svg, path, lay.builds, lay.x, lay.y, lay.size, maxW, color, fogged);
                smokeAt = { x: lay.x, y: lay.y - lay.size * 0.55, s: lay.size };
            } else {
                drawPieceRow(svg, path, land, a.x, a.y, sizeBase, maxW, color, fogged);
            }
        }
        if (ships.length) {
            const a = seaAnchor(path);
            if (a) drawPieceRow(svg, path, ships, a.x, a.y, sizeBase, Math.min(bb.w * 1.6, Math.max(a.r * 2.2, sizeBase * 1.5)), color, fogged);
            else {
                const l = MapAnchors.landAnchor(path) || { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2, r: bb.w / 2 };
                drawPieceRow(svg, path, ships, l.x, l.y, sizeBase, Math.min(bb.w * 0.9, l.r * 2.2), color, fogged);
            }
        }

        // FUMO DEGLI INSEDIAMENTI: dove sorge una Capitale, una Città o una
        // Fortezza, un filo di fumo sale e si dissolve — segnale che lì vive
        // gente, e un po' di vita sulla mappa fra un turno e l'altro. Solo il
        // CSS lo anima (reduced-motion lo lascia fermo); è un marker-pedina come
        // gli altri, così la nebbia lo nasconde e il colore-armata non lo tinge
        // (il fumo ha un suo grigio, non `currentColor`).
        if (countPiece(path, 'capitale') || countPiece(path, 'citta') || countPiece(path, 'fortezza')) {
            if (smokeAt) drawSmoke(svg, path, smokeAt.x, smokeAt.y, smokeAt.s, fogged);
            else {
                const a = MapAnchors.landAnchor(path) || { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2, r: bb.w / 2 };
                drawSmoke(svg, path, a.x, a.y - sizeBase * 0.55, sizeBase, fogged);
            }
        }
    }

    // La fila di n pedine da `size` centrata su (cx,cy) sta tutta dentro la
    // provincia? Si provano bordi e angoli del rettangolo (pallino compreso).
    function pieceRowInside(path, cx, cy, n, size, badge) {
        const w = n * size + (n - 1) * size * 0.12;
        const x0 = cx - w / 2, x1 = cx + w / 2 + (badge ? size * 0.18 : 0);
        const y0 = cy - (badge ? size * 0.68 : size / 2), y1 = cy + size / 2;
        for (let i = 0; i <= 4; i++) {
            const x = x0 + (x1 - x0) * i / 4;
            if (!pointInPath(path, x, y0) || !pointInPath(path, x, y1)) return false;
        }
        const ym = (y0 + y1) / 2;
        return pointInPath(path, x0, ym) && pointInPath(path, x1, ym);
    }

    // Come pieceRowInside, ma conta quanti punti del bordo stanno dentro (0–12):
    // serve a scegliere dove la fila sborda di meno.
    function pieceRowInsideCount(path, cx, cy, n, size, badge) {
        const w = n * size + (n - 1) * size * 0.12;
        const x0 = cx - w / 2, x1 = cx + w / 2 + (badge ? size * 0.18 : 0);
        const y0 = cy - (badge ? size * 0.68 : size / 2), y1 = cy + size / 2, ym = (y0 + y1) / 2;
        let k = 0;
        for (let i = 0; i <= 4; i++) {
            const x = x0 + (x1 - x0) * i / 4;
            if (pointInPath(path, x, y0)) k++;
            if (pointInPath(path, x, y1)) k++;
        }
        if (pointInPath(path, x0, ym)) k++;
        if (pointInPath(path, x1, ym)) k++;
        return k;
    }

    // Truppe ed edifici su una fila sola finché ci stanno; se la fila sborda,
    // l'edificio va su una seconda fila SOTTO le truppe. Null = fila unica.
    // Memoizzato sul path: dipende solo da quante pedine/edifici e dalla misura.
    function pieceLayout(path, land, a, sizeBase, maxW) {
        const builds = land.filter(e => BUILDING_TYPES.indexOf(e.type) >= 0);
        const units = land.filter(e => BUILDING_TYPES.indexOf(e.type) < 0);
        // Solo dove la fila è affollata (regola dell'utente, 2026-12-03: "lo
        // volevo solo dove c'erano soldati, cavalieri e mercato"): truppe di
        // almeno due tipi più un edificio. Una Città con i soli soldati resta
        // in fila, alla sua misura e al suo posto di sempre.
        if (!builds.length || units.length < 2) return null;
        const key = units.length + ':' + builds.length + ':' + sizeBase + ':' + units.some(e => e.count > 1);
        const memo = path.__pcLayout;
        if (memo && memo.key === key) return memo.out ? Object.assign({ units, builds }, memo.out) : null;
        let out = null;
        // La fila unica come la disegna drawPieceRow (stretta fino al pavimento).
        const n = land.length;
        let s1 = Math.min(sizeBase, PIECE_SIZE);
        const w1 = n * s1 * 1.12 - s1 * 0.12;
        if (w1 > maxW) s1 = Math.max(s1 * maxW / w1, PIECE_SIZE_MIN);
        if (!pieceRowInside(path, a.x, a.y, n, s1, true)) {
            // SEMPRE SOTTO le truppe (regola dell'utente, 2026-12-03: "meglio il
            // mercato sotto truppe e cavalieri che tutto rimpicciolito"). Si prova
            // dritto sotto, poi scivolando un poco di lato; a misura piena, al
            // più un filo più piccola. Se non sta tutta dentro, resta comunque
            // sotto a misura piena, dove sborda di meno (sul confine).
            // Le due file fanno una PILA centrata sull'ancora (il punto più
            // profondo della provincia): le truppe salgono di mezza pedina,
            // l'edificio sta subito sotto. Così la pila usa lo spazio in altezza
            // invece di cadere fuori dal fondo.
            const su = Math.min(sizeBase, PIECE_SIZE);
            const nu = units.length, nb = builds.length;
            const badgeU = units.some(e => e.count > 1);
            const top = badgeU ? 0.68 : 0.5;
            const stack = (s) => {
                const uy = a.y - (s + 0.05 * su + 0.5 * su - top * su) / 2;
                return { uy, by: uy + 0.55 * su + s / 2 };
            };
            const dxs = [0, -0.3, 0.3, -0.6, 0.6, -0.9, 0.9];
            const SIZES = [1];   // l'edificio non si rimpicciolisce
            for (const f of SIZES) {
                const s = su * f, st = stack(s);
                if (!pieceRowInside(path, a.x, st.uy, nu, su, badgeU)) continue;
                for (const dx of dxs) {
                    if (pieceRowInside(path, a.x + dx * su, st.by, nb, s, false)) { out = { uy: st.uy, x: a.x + dx * su, y: st.by, size: s }; break; }
                }
                if (out) break;
            }
            // Non c'è pila che stia tutta dentro: alla misura più piccola, quella
            // che sborda di meno (contando le due file), anche sul confine.
            if (!out) {
                let best = -1;
                for (const f of [1, SIZES[SIZES.length - 1]]) {
                    const s = su * f, st = stack(s);
                    const ku = pieceRowInsideCount(path, a.x, st.uy, nu, su, badgeU);
                    for (const dx of dxs) {
                        const k = ku + pieceRowInsideCount(path, a.x + dx * su, st.by, nb, s, false) - (f < 1 ? 1 : 0);
                        if (k > best) { best = k; out = { uy: st.uy, x: a.x + dx * su, y: st.by, size: s }; }
                    }
                }
            }
        }
        path.__pcLayout = { key, out };
        return out ? Object.assign({ units, builds }, out) : null;
    }

    // Tre sbuffi di fumo che salgono in colonna sopra un insediamento, sfalsati
    // nel tempo così il filo pare continuo. Misure legate alla pedina (sizeBase)
    // perché il fumo deve rimpicciolirsi dove le province sono strette.
    function drawSmoke(svg, path, cx, cy, sizeBase, fogged) {
        const g = document.createElementNS(SVG_NS, 'g');
        g.setAttribute('class', 'piece-marker settle-smoke');
        g.setAttribute('data-prov', path.id);
        g.setAttribute('pointer-events', 'none');
        g.setAttribute('transform', `translate(${cx.toFixed(2)},${cy.toFixed(2)})`);
        if (fogged) g.style.display = 'none';
        const r = Math.max(0.5, sizeBase * 0.2);
        const rise = (sizeBase * 1.7).toFixed(2) + 'px';
        [0, 1, 2].forEach(i => {
            const c = document.createElementNS(SVG_NS, 'circle');
            c.setAttribute('class', 'smoke-puff');
            c.setAttribute('cx', 0);
            c.setAttribute('cy', 0);
            c.setAttribute('r', (r * (1 + i * 0.12)).toFixed(2));
            c.setAttribute('fill', '#5e564a');
            c.style.setProperty('--rise', rise);
            c.style.animationDelay = (i * 1.05).toFixed(2) + 's';
            g.appendChild(c);
        });
        svg.appendChild(g);
    }

    // Disegna una fila di figure centrata su (cx,cy), rimpicciolita per stare in maxW.
    function drawPieceRow(svg, path, arr, cx, cy, sizeBase, maxW, color, fogged) {
        const n = arr.length;
        let size = Math.min(sizeBase, PIECE_SIZE);
        const gapR = 0.12;
        let totalW = n * size + (n - 1) * size * gapR;
        // La fila si stringe per stare nello spazio libero, ma MAI sotto il
        // pavimento: era qui che nascevano le pedine da 1,7 (tre figure in una
        // provincia stretta). Meglio una fila che sborda di un soffio di una
        // che non si vede.
        if (totalW > maxW) {
            size = Math.max(size * (maxW / totalW), PIECE_SIZE_MIN);
            totalW = n * size + (n - 1) * size * gapR;
        }
        const step = size * (1 + gapR);
        const startX = cx - totalW / 2;

        const add = (el) => {
            el.setAttribute('class', 'piece-marker');
            el.setAttribute('data-prov', path.id);
            el.setAttribute('pointer-events', 'none');
            el.style.color = color;
            if (fogged) el.style.display = 'none';
            svg.appendChild(el);
        };

        arr.forEach((e, i) => {
            const x = startX + i * step, y = cy - size / 2;
            const use = document.createElementNS(SVG_NS, 'use');
            use.setAttribute('href', '#pc-' + e.type);
            use.setAttributeNS(XLINK_NS, 'href', '#pc-' + e.type);
            use.setAttribute('x', x);
            use.setAttribute('y', y);
            use.setAttribute('width', size);
            use.setAttribute('height', size);
            add(use);

            // `badge` = numero da mostrare sempre (il carico di uno scafo, anche 0);
            // altrimenti si mostra la quantità, e solo se vale la pena.
            const badge = (e.badge !== undefined) ? e.badge : (e.count > 1 ? e.count : null);
            if (badge !== null) {
                const bx = x + size * 0.84, by = y + size * 0.16, br = size * BADGE_R;
                const c = document.createElementNS(SVG_NS, 'circle');
                c.setAttribute('cx', bx); c.setAttribute('cy', by); c.setAttribute('r', br);
                c.setAttribute('fill', '#fff');
                // Anello scuro come il contorno delle pedine: il numero deve
                // leggersi anche sopra una provincia del colore del giocatore.
                c.setAttribute('stroke', PIECE_INK);
                c.setAttribute('stroke-width', size * 0.07);
                add(c);
                const t = document.createElementNS(SVG_NS, 'text');
                t.setAttribute('x', bx); t.setAttribute('y', by);
                t.setAttribute('text-anchor', 'middle');
                t.setAttribute('dominant-baseline', 'central');
                t.setAttribute('font-size', br * 1.4);
                t.setAttribute('font-weight', 'bold');
                t.setAttribute('font-family', 'sans-serif');
                t.setAttribute('fill', 'currentColor');
                t.textContent = badge;
                add(t);
            }
        });
    }

    // Ridisegna tutte le figure dall'attributo data-pieces di ogni provincia.
    // RIDISEGNO INCREMENTALE (lentezza segnalata dai giocatori, 2026-12-18): ogni
    // stato ricevuto dal cloud ridisegnava le pedine di TUTTE le 628 province,
    // ~850 ms su PC (secondi sul telefono) anche se era cambiata una provincia
    // sola. Ora si ridisegnano solo quelle la cui firma (pieceSig) è cambiata.
    // `force` = tutto da capo (mappa appena pronta, intervento admin).
    function renderPieceMarkers(svg, force) {
        if (typeof PIECES === 'undefined') return;
        injectPieceDefs(svg);
        if (force) {
            svg.querySelectorAll('.piece-marker').forEach(m => m.remove());
            provincePaths(svg).forEach(path => renderPiecesForPath(svg, path, true));
        } else {
            const byProv = new Map();
            svg.querySelectorAll('.piece-marker').forEach(m => {
                const k = m.getAttribute('data-prov'); if (!k) return;
                let arr = byProv.get(k); if (!arr) { arr = []; byProv.set(k, arr); }
                arr.push(m);
            });
            provincePaths(svg).forEach(path => {
                if (path.__pcSig !== undefined && path.__pcSig === pieceSig(path)) return;
                const old = byProv.get(path.id);
                if (old) old.forEach(m => m.remove());
                renderPiecesForPath(svg, path, true);
            });
        }
        renderExpeditions(svg);
    }

    // SPEDIZIONI OLTREMARE (§9.2, rotte lunghe): i Velieri in rotta lunga stanno in
    // mare aperto, fuori da ogni provincia, quindi non hanno un `data-ships` su cui
    // appoggiarsi — vivono nel record del giocatore (player.spedizioni) e qui si
    // disegnano al loro (x,y). Solo quelle del regno che sta guardando: una
    // spedizione nemica non si vede (come le spie, la nebbia è di chi guarda). In
    // vista generale (nessun focus) non se ne mostra nessuna.
    function drawExpedition(svg, exp, color) {
        const size = PIECE_SIZE;   // come una pedina qualunque: la misura è una sola
        const x = exp.x - size / 2, y = exp.y - size / 2;
        const add = (el) => {
            el.setAttribute('class', 'exped-marker');
            el.setAttribute('pointer-events', 'none');
            el.style.color = color;
            svg.appendChild(el);
        };
        const use = document.createElementNS(SVG_NS, 'use');
        use.setAttribute('href', '#pc-vascello');
        use.setAttributeNS(XLINK_NS, 'href', '#pc-vascello');
        use.setAttribute('x', x); use.setAttribute('y', y);
        use.setAttribute('width', size); use.setAttribute('height', size);
        add(use);
        // Il carico a bordo, nel pallino, come su ogni scafo (§9.2).
        const bx = x + size * 0.84, by = y + size * 0.16, br = size * BADGE_R;
        const c = document.createElementNS(SVG_NS, 'circle');
        c.setAttribute('cx', bx); c.setAttribute('cy', by); c.setAttribute('r', br);
        c.setAttribute('fill', '#fff');
        c.setAttribute('stroke', PIECE_INK);
        c.setAttribute('stroke-width', size * 0.07);
        add(c);
        const t = document.createElementNS(SVG_NS, 'text');
        t.setAttribute('x', bx); t.setAttribute('y', by);
        t.setAttribute('text-anchor', 'middle');
        t.setAttribute('dominant-baseline', 'central');
        t.setAttribute('font-size', br * 1.4);
        t.setAttribute('font-weight', 'bold');
        t.setAttribute('font-family', 'sans-serif');
        t.setAttribute('fill', 'currentColor');
        t.textContent = exp.carico;
        add(t);
    }

    function renderExpeditions(svg) {
        svg.querySelectorAll('.exped-marker').forEach(m => m.remove());
        const focus = PLAYERS.find(p => p.id === selectedTabPlayerId);
        if (!focus || !Array.isArray(focus.spedizioni)) return;
        const color = focus.color || PIECE_INK;
        focus.spedizioni.forEach(exp => {
            if (typeof exp.x === 'number' && typeof exp.y === 'number') {
                drawExpedition(svg, exp, color);
            }
        });
    }

    // DOVE SI POSA LA FILA DEI CORPI. Vincolo che viene PRIMA di tutto (regola
    // dell'utente, casi Kastamonu→Ankara e West Slovakia): il corpo sta TUTTO
    // dentro la sua provincia, pallino del numero compreso — una pedina che
    // sborda sembra della provincia accanto. Poi, in ordine:
    //   1. non coprire la guarnigione né la risorsa dell'ospite, il più vicino
    //      possibile a "sotto la guarnigione";
    //   2. se non c'è spazio libero, rimpicciolire la fila (fino al 55%);
    //   3. se ancora niente, dentro i confini anche coprendo le altre pedine;
    //   4. ultima spiaggia (province filiformi): dove sborda di meno.
    // Memoizzato sul path: si ricalcola solo se cambiano pedine o corpi.
    // Gira solo sulle province con corpi (poche): le query mirate per data-prov
    // non toccano il ciclo di refreshMapDisplay.
    function corpsSpot(svg, path, bb, a, base, n, gapR) {
        const esc = CSS.escape(path.id);
        const busy = [...svg.querySelectorAll(
            `.piece-marker[data-prov="${esc}"], .resource-marker[data-prov="${esc}"]`)]
            .filter(el => el.tagName !== 'g')
            .map(el => { const b = el.getBBox(); return [b.x, b.y, b.x + b.width, b.y + b.height]; });
        const key = n + '|' + base + '|' + busy.map(r => r.map(v => v.toFixed(2)).join(',')).join(';');
        if (path.__corpsSpot && path.__corpsSpot.key === key) return path.__corpsSpot.out;

        // Riquadro della fila centrata su (cx,cy) a misura s: il pallino sporge
        // in alto a destra di ogni pedina (vedi drawCorps).
        const box = (cx, cy, s) => {
            const w = n * s + (n - 1) * s * gapR;
            return [cx - w / 2, cy - s * 0.68, cx + w / 2 + s * 0.18, cy + s / 2];
        };
        const pts = (r) => {
            const out = [];
            for (let i = 0; i <= 4; i++) {
                const x = r[0] + (r[2] - r[0]) * i / 4;
                out.push([x, r[1]], [x, r[3]], [x, (r[1] + r[3]) / 2]);
            }
            return out;
        };
        const inside = (r) => pts(r).every(([x, y]) => pointInPath(path, x, y));
        const insideCount = (r) => pts(r).filter(([x, y]) => pointInPath(path, x, y)).length;
        const overlap = (r) => busy.reduce((s, b) => {
            const ox = Math.min(r[2], b[2]) - Math.max(r[0], b[0]);
            const oy = Math.min(r[3], b[3]) - Math.max(r[1], b[1]);
            return s + ((ox > 0 && oy > 0) ? ox * oy : 0);
        }, 0);
        const candidates = (s) => {
            const N = 16, out = [];
            const tx = a.x, ty = a.y + s * 1.35;      // il posto di sempre
            for (let i = 0; i <= N; i++) {
                for (let j = 0; j <= N; j++) {
                    const cx = bb.x + bb.w * i / N, cy = bb.y + bb.h * j / N;
                    const r = box(cx, cy, s);
                    out.push({ cx, cy, s, r, o: overlap(r), d: Math.hypot(cx - tx, cy - ty) });
                }
            }
            out.push({ cx: tx, cy: ty, s, r: box(tx, ty, s), o: overlap(box(tx, ty, s)), d: 0 });
            return out;
        };
        const SIZES = [1, 0.85, 0.7, 0.55];
        const lists = SIZES.map(f => candidates(base * f));
        let pick = null;
        // 1–2. Tutta dentro e senza coprire niente, alla misura più grande.
        for (const list of lists) {
            const free = list.filter(c => c.o <= 0).sort((p, q) => p.d - q.d);
            pick = free.find(c => inside(c.r));
            if (pick) break;
        }
        // 3. Tutta dentro, coprendo il meno possibile.
        if (!pick) {
            for (const list of lists) {
                const all = list.slice().sort((p, q) => (p.o - q.o) || (p.d - q.d));
                pick = all.find(c => inside(c.r));
                if (pick) break;
            }
        }
        // 4. Dove sborda di meno, alla misura più piccola.
        if (!pick) {
            let best = -1;
            lists[lists.length - 1].forEach(c => {
                const k = insideCount(c.r) * 1000 - c.d;
                if (k > best) { best = k; pick = c; }
            });
        }
        const out = { x: pick.cx, y: pick.cy, size: pick.s };
        path.__corpsSpot = { key, out };
        return out;
    }

    // CORPI DI SPEDIZIONE (§Diplomazia): le armate di un regno parcheggiate su
    // suolo ALLEATO. Non vivono in data-pieces (sono del mittente, non dell'ospite):
    // si disegnano a ogni refresh come le spedizioni, col COLORE del mittente.
    // Stanno in una fila accanto alla guarnigione dell'ospite — "una guarnigione
    // in più" — distinte solo dal colore (niente coccarda, richiesta dell'utente).
    function drawCorps(svg, path, corpi) {
        const bb = mainBodyBBox(path);
        if (!bb) return;
        const a = MapAnchors.landAnchor(path) || { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2, r: bb.w / 2 };
        const base = Math.max(PIECE_SIZE_MIN, Math.min(Math.min(bb.w, bb.h) * PIECE_FIT, PIECE_SIZE));
        const colorOf = new Map(PLAYERS.map(p => [p.name, p.color]));
        // Ogni corpo si scompone nei suoi REPARTI, come la guarnigione: fanti,
        // cavalieri e cannoni con la loro sagoma e il loro numero (un corpo di
        // soli cavalieri si vede come cavalieri, non come fanti).
        corpi = corpi.reduce((out, entry) => {
            const c = entry.corpo, tot = c.soldati || 0;
            const cav = Math.min(c.cav || 0, tot), cann = Math.min(c.cann || 0, tot - cav);
            const fanti = tot - cav - cann;
            if (fanti > 0) out.push({ owner: entry.owner, type: 'soldato', count: fanti });
            if (cav > 0) out.push({ owner: entry.owner, type: 'cavaliere', count: cav });
            if (cann > 0) out.push({ owner: entry.owner, type: 'cannone', count: cann });
            return out;
        }, []);
        if (!corpi.length) return;
        const gapR = 0.25, n = corpi.length;
        const spot = corpsSpot(svg, path, bb, a, base, n, gapR);
        const size = spot.size;
        const totalW = n * size + (n - 1) * size * gapR;
        const step = size * (1 + gapR);
        const cy = spot.y;
        const startX = spot.x - totalW / 2;
        corpi.forEach((entry, i) => {
            const color = colorOf.get(entry.owner.name) || PIECE_INK;
            const x = startX + i * step, y = cy - size / 2;
            const add = (el) => {
                el.setAttribute('class', 'corps-marker');
                el.setAttribute('pointer-events', 'none');
                el.style.color = color;
                svg.appendChild(el);
            };
            // Niente coccarda (richiesta dell'utente): la pedina del corpo resta
            // normale, distinta solo dal COLORE del mittente e dalla fila a parte.
            const use = document.createElementNS(SVG_NS, 'use');
            use.setAttribute('href', '#pc-' + entry.type);
            use.setAttributeNS(XLINK_NS, 'href', '#pc-' + entry.type);
            use.setAttribute('x', x); use.setAttribute('y', y);
            use.setAttribute('width', size); use.setAttribute('height', size);
            add(use);
            const bx = x + size * 0.84, by = y + size * 0.16, br = size * BADGE_R;
            const circ = document.createElementNS(SVG_NS, 'circle');
            circ.setAttribute('cx', bx); circ.setAttribute('cy', by); circ.setAttribute('r', br);
            circ.setAttribute('fill', '#fff');
            circ.setAttribute('stroke', PIECE_INK);
            circ.setAttribute('stroke-width', size * 0.07);
            add(circ);
            const t = document.createElementNS(SVG_NS, 'text');
            t.setAttribute('x', bx); t.setAttribute('y', by);
            t.setAttribute('text-anchor', 'middle');
            t.setAttribute('dominant-baseline', 'central');
            t.setAttribute('font-size', br * 1.4);
            t.setAttribute('font-weight', 'bold');
            t.setAttribute('font-family', 'sans-serif');
            t.setAttribute('fill', 'currentColor');
            t.textContent = entry.count;
            add(t);
        });
    }

    // Si vedono: a chi li possiede (è roba sua), e a chi vede le TRUPPE della
    // provincia ospite — non in nebbia (fog) né in nebbia leggera (haze).
    function renderCorps(svg, focus, visible, hazed) {
        svg.querySelectorAll('.corps-marker').forEach(m => m.remove());
        const byProv = new Map();
        PLAYERS.forEach(pl => {
            (pl.corpiSpedizione || []).forEach(c => {
                if (focus) {
                    const own = pl.id === focus.id;
                    const seeProv = (!visible || visible.has(c.prov)) && !(hazed && hazed.has(c.prov));
                    if (!own && !seeProv) return;
                }
                if (!byProv.has(c.prov)) byProv.set(c.prov, []);
                byProv.get(c.prov).push({ owner: pl, corpo: c });
            });
        });
        if (!byProv.size) return;
        provincePaths(svg).forEach(path => {
            const corpi = byProv.get(path.id);
            if (corpi) drawCorps(svg, path, corpi);
        });
    }

    // STRUTTURE DORMIENTI (docs/regole/RISORSE_ECONOMIA.md §Manutenzione): la
    // struttura che non ha pagato resta in piedi ma non rende. Lo stato vive sul
    // record del regno (player.dormienti), non sul path: qui si disegna solo un
    // 💤 in alto a destra della provincia, a ogni refresh come i corpi. Si vede
    // dal padrone e da chi vede la provincia (non in nebbia né in foschia).
    // `function` e non `const`: refreshMapDisplay gira già da initMap (TDZ).
    function renderDormant(svg, focus, visible, hazed) {
        svg.querySelectorAll('.dormant-marker').forEach(m => m.remove());
        const byProv = new Map();
        PLAYERS.forEach(pl => {
            (pl.dormienti || []).forEach(d => {
                if (!d || !d.prov) return;
                if (focus && pl.id !== focus.id) {
                    if (visible && !visible.has(d.prov)) return;
                    if (hazed && hazed.has(d.prov)) return;
                }
                if (!byProv.has(d.prov)) byProv.set(d.prov, pl.name);
            });
        });
        if (!byProv.size) return;
        byProv.forEach((ownerName, id) => {
            const path = document.getElementById(id);
            if (!path || path.getAttribute('data-owner') !== ownerName) return;
            const bb = mainBodyBBox(path);
            if (!bb) return;
            const a = MapAnchors.landAnchor(path) || { x: bb.x + bb.w / 2, y: bb.y + bb.h / 2 };
            const size = Math.max(PIECE_SIZE_MIN, Math.min(Math.min(bb.w, bb.h) * PIECE_FIT, PIECE_SIZE));
            const t = document.createElementNS(SVG_NS, 'text');
            t.setAttribute('class', 'dormant-marker');
            t.setAttribute('pointer-events', 'none');
            t.setAttribute('x', a.x + size * 0.55);
            t.setAttribute('y', a.y - size * 0.3);
            t.setAttribute('text-anchor', 'middle');
            t.setAttribute('dominant-baseline', 'central');
            t.setAttribute('font-size', size * 0.6);
            t.textContent = '💤';
            const tip = document.createElementNS(SVG_NS, 'title');
            tip.textContent = 'Struttura dormiente: manutenzione non pagata';
            t.appendChild(tip);
            svg.appendChild(t);
        });
    }

    // ROTTE COMMERCIALI inter-regno (§7): il CORRIDOIO congelato alla firma, come
    // nella pagina di prova (_diag-rotte, commit 2dbdaee): una polilinea DRITTA fra
    // i centri esatti (landAnchor) delle province attraversate, con alone sfocato,
    // contorno scuro, anima oro, un flusso tratteggiato che scorre, una carovana
    // che corre sul tracciato e un cerchio chiaro sui due Mercati.
    // Vive in un suo strato, sopra terre e strade, sotto pedine e marker; non
    // intercetta i clic. Segue la nebbia come le icone-risorsa: dove vedi la
    // provincia vedi il suo tratto (con una sola delle due province visibili, il
    // tratto si ferma a metà fra i due centri). Nessun dettaglio di scambio.
    // Ogni rotta sta sul record di ENTRAMBI i capi: si deduplica per `id`. Si
    // ridisegna solo se cambia la firma (corridoi + visibilità + focus), perché
    // refreshMapDisplay gira dopo ogni azione.
    // `function` e non `const`: refreshMapDisplay gira da initMap, prima che la
    // closure arrivi a questa riga (TDZ).
    function routeCss() { return '' +
        '.rt-glow{fill:none;stroke:#ffe08a;stroke-width:2.8;stroke-linecap:round;stroke-linejoin:round;opacity:.5;filter:blur(3px)}' +
        '.rt-casing{fill:none;stroke:#0a0702;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round;opacity:.9}' +
        '.rt-core{fill:none;stroke:#f2bb46;stroke-width:.85;stroke-linecap:round;stroke-linejoin:round}' +
        '.rt-flow{fill:none;stroke:#ffe08a;stroke-width:.85;stroke-linecap:round;stroke-linejoin:round;' +
            'stroke-dasharray:.5 4;animation:rt-march 1.4s linear infinite}' +
        '@keyframes rt-march{to{stroke-dashoffset:-4.5}}' +
        '.rt-caravan{fill:#f2bb46;stroke:#0a0702;stroke-width:.3}' +
        '.rt-mkt{fill:#f3ead3;stroke:#0a0702;stroke-width:.4}' +
        '.rt-own .rt-core{stroke:#ffd25e}.rt-own .rt-glow{opacity:.7}' +
        'svg.map-interacting .rt-glow{display:none}' +
        '@media (prefers-reduced-motion:reduce){.rt-flow{animation:none}.rt-caravan{display:none}}';
    }

    function routesLayer(svg) {
        let layer = svg.querySelector('#routes-layer');
        if (!layer) {
            layer = document.createElementNS(SVG_NS, 'g');
            layer.setAttribute('id', 'routes-layer');
            layer.setAttribute('pointer-events', 'none');
            const st = document.createElementNS(SVG_NS, 'style');
            st.textContent = routeCss();
            layer.appendChild(st);
            const roads = svg.querySelector('#roads-layer');
            const land = svg.querySelector('#map-group');
            const dopo = roads || land;
            if (dopo && dopo.nextSibling) svg.insertBefore(layer, dopo.nextSibling);
            else svg.appendChild(layer);
        }
        return layer;
    }

    function renderTradeRoutes(svg, focus, visible) {
        const routes = new Map();
        // Un capolinea è vivo se la provincia è ancora del suo capo e ha il Mercato:
        // un Mercato conquistato o demolito spegne la linea subito, senza aspettare
        // il giro (altrimenti sembra una rotta attiva col conquistatore).
        const nameById = id => { const p = PLAYERS.find(x => String(x.id) === String(id)); return p ? p.name : null; };
        const mktAlive = (provId, capoNome) => {
            const path = document.getElementById(provId);
            return !!path && !!capoNome && path.getAttribute('data-owner') === capoNome && countPiece(path, 'mercato') > 0;
        };
        PLAYERS.forEach(pl => {
            (Array.isArray(pl.rotteCommerciali) ? pl.rotteCommerciali : []).forEach(r => {
                if (!r || !r.id || !Array.isArray(r.prov) || r.prov.length < 2) return;
                const own = !!(focus && pl.id === focus.id);
                const have = routes.get(r.id);
                if (have) { have.own = have.own || own; return; }
                const altro = String(r.proponente) === String(pl.id) ? r.conId : pl.id;
                const capoDa = nameById(r.proponente), capoA = nameById(altro);
                const da = r.mercatoDa || r.prov[0], a = r.mercatoA || r.prov[r.prov.length - 1];
                if (!mktAlive(da, capoDa) || !mktAlive(a, capoA)) return;
                routes.set(r.id, { prov: r.prov, own });
            });
        });
        let layer = svg.querySelector('#routes-layer');
        if (!routes.size) { if (layer) layer.remove(); return; }

        let sig = '';
        routes.forEach((r, id) => {
            sig += id + (r.own ? '*' : '') + ':' + r.prov.map(p =>
                p + (!visible || visible.has(p) ? '' : '~')).join(',') + ';';
        });
        layer = routesLayer(svg);
        if (layer.getAttribute('data-sig') === sig) return;
        layer.setAttribute('data-sig', sig);
        Array.from(layer.children).forEach(c => { if (c.tagName.toLowerCase() !== 'style') layer.removeChild(c); });

        // Un tratto più lungo del 40% della mappa INTERA (1200 di larghezza, non il
        // viewBox zoomato) è un salto di bordo mappa (wrap): non si disegna.
        const maxSeg = 1200 * 0.4;
        const pt = id => {
            const path = document.getElementById(id);
            if (!path) return null;
            return MapAnchors.landAnchor(path) || provinceCenter(path);
        };
        const mk = (tag, attrs) => {
            const el = document.createElementNS(SVG_NS, tag);
            Object.keys(attrs).forEach(k => el.setAttribute(k, attrs[k]));
            return el;
        };
        const dOf = pts => 'M' + pts.map(p => p.x.toFixed(2) + ',' + p.y.toFixed(2)).join(' L');

        routes.forEach((r, id) => {
            const n = r.prov.length;
            const vis = r.prov.map(p => !visible || visible.has(p));
            // Pezzi continui di linea: un pezzo si allunga finché due province
            // consecutive sono entrambe visibili; con una sola visibile si
            // disegna il mezzo tratto dal suo lato e il pezzo si chiude.
            const pieces = [];
            let run = null;
            for (let i = 0; i < n - 1; i++) {
                const A = pt(r.prov[i]), B = pt(r.prov[i + 1]);
                if (!A || !B || Math.hypot(A.x - B.x, A.y - B.y) > maxSeg || (!vis[i] && !vis[i + 1])) { run = null; continue; }
                if (vis[i] && vis[i + 1]) {
                    if (!run) { run = [A]; pieces.push(run); }
                    run.push(B);
                } else {
                    const M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
                    if (vis[i]) { pieces.push([A, M]); run = null; }
                    else { run = [M, B]; pieces.push(run); }   // il pezzo prosegue da B
                }
            }
            if (!pieces.length) return;

            const g = mk('g', { class: 'rt-route' + (r.own ? ' rt-own' : ''), 'data-route': id });
            const t = document.createElementNS(SVG_NS, 'title');
            t.textContent = 'Rotta commerciale';
            g.appendChild(t);
            pieces.forEach(pts => {
                const d = dOf(pts);
                ['rt-glow', 'rt-casing', 'rt-core', 'rt-flow'].forEach(cl => g.appendChild(mk('path', { class: cl, d })));
            });
            // Cerchio chiaro sui due Mercati, dove si vedono.
            [0, n - 1].forEach(i => {
                const P = vis[i] && pt(r.prov[i]);
                if (P) g.appendChild(mk('circle', { class: 'rt-mkt', cx: P.x.toFixed(2), cy: P.y.toFixed(2), r: '1.6' }));
            });
            // La carovana corre sul tracciato solo se lo si vede per intero.
            if (pieces.length === 1 && pieces[0].length === n) {
                const mid = 'rt-m-' + id;
                g.appendChild(mk('path', { id: mid, d: dOf(pieces[0]), fill: 'none', stroke: 'none' }));
                const cav = mk('circle', { class: 'rt-caravan', r: '1.1' });
                const am = mk('animateMotion', { dur: Math.max(3, n * 1.1) + 's', repeatCount: 'indefinite', rotate: 'auto' });
                am.appendChild(mk('mpath', { href: '#' + mid }));
                cav.appendChild(am);
                g.appendChild(cav);
            }
            layer.appendChild(g);
        });
    }

    // ROTTE NAVALI (js/naval-routes.js): il tracciato di una rotta, a richiesta
    // dalla scheda Mercato. Fisso e uguale per tutti: non dipende dalla nebbia e
    // non rivela chi possiede empori e snodi.
    let navalShown = null;
    function drawNavalRoute(id) {
        const svg = mapSvg(); if (!svg) return;
        const vecchio = svg.querySelector('#naval-layer');
        if (vecchio) vecchio.remove();
        const rotta = id && typeof NavalRoutes !== 'undefined' ? NavalRoutes.ROTTE[id] : null;
        navalShown = rotta ? id : null;
        if (!rotta) return;
        const mk = (tag, attrs, testo) => {
            const el = document.createElementNS(SVG_NS, tag);
            Object.keys(attrs).forEach(k => el.setAttribute(k, attrs[k]));
            if (testo) el.textContent = testo;
            return el;
        };
        const g = mk('g', { id: 'naval-layer', 'pointer-events': 'none' });
        const linea = (punti, c, w, extra) => g.appendChild(mk('polyline', Object.assign({ points: punti,
            style: 'fill:none;stroke:' + c + ';stroke-width:' + w + ';stroke-linecap:round;stroke-linejoin:round;' + (extra || '') }, {})));
        rotta.linee.forEach(p => { linea(p, '#0a0702', 1.7, 'opacity:.75'); linea(p, rotta.colore, .9, 'stroke-dasharray:2.4 1.6'); });
        const snodi = new Set();
        NavalRoutes.straitsOf(id).forEach(s => NavalRoutes.SNODI[s].sponde.forEach(p => snodi.add(p)));
        NavalRoutes.provincesOf(id).forEach(p => {
            const path = document.getElementById(p); if (!path) return;
            const c = MapAnchors.landAnchor(path) || provinceCenter(path); if (!c) return;
            // Empori verde mare, snodi porpora: gli stessi colori del foglio Mercato.
            const s = snodi.has(p), tinta = s ? '#a3195b' : '#0b7a6b';
            g.insertBefore(mk('path', { d: path.getAttribute('d'),
                style: 'fill:' + tinta + ';fill-opacity:.3;stroke:' + tinta + ';stroke-width:.8;stroke-linejoin:round' }), g.firstChild);
            g.appendChild(s
                ? mk('path', { d: 'M' + c.x + ',' + (c.y - 1.7) + 'l1.7,1.7l-1.7,1.7l-1.7,-1.7z', style: 'fill:' + tinta + ';stroke:#f3ead3;stroke-width:.4' })
                : mk('circle', { cx: c.x, cy: c.y, r: 1.4, style: 'fill:' + tinta + ';stroke:#f3ead3;stroke-width:.4' }));
            g.appendChild(mk('text', { x: c.x, y: c.y - 2.4, 'text-anchor': 'middle',
                style: 'font-size:2.8px;fill:#f3ead3;stroke:#0a0702;stroke-width:.7;paint-order:stroke;font-weight:600' }, provinceLabel(path)));
        });
        svg.appendChild(g);
    }

    // Snapshot { provinceId: { t:"soldato:3,citta:1", c:"#e6194B" } } delle province con figure.
    function collectPieces(svg) {
        const out = {};
        provincePaths(svg).forEach(p => {
            const t = p.getAttribute('data-pieces');
            const s = p.getAttribute('data-ships');   // scafi, §9.2
            const w = p.getAttribute('data-welfare'); // migliorie civiche, §6.1
            if (!t && !s && !w) return;
            const entry = {};
            if (t) entry.t = t;
            if (s) entry.s = s;
            if (w) entry.w = w;
            const m = p.getAttribute('data-merc');   // mercenari, §5.3
            if (m) entry.m = m;
            const k = p.getAttribute('data-cav');    // cavalieri
            if (k) entry.k = k;
            const q = p.getAttribute('data-cann');   // cannoni
            if (q) entry.q = q;
            const c = p.getAttribute('data-pc-color');
            if (c) entry.c = c;
            out[p.id] = entry;
        });
        return out;
    }

    // Applica uno snapshot figure (autoritativo). Accetta il formato nuovo
    // {t,c} oppure il vecchio (stringa "a,b" senza quantita').
    // Applica la voce-figure di UNA provincia (formato nuovo {t,s,w,m,c} o vecchio
    // stringa/array). Estratta dal ciclo di applyPieceState perché serve anche a
    // applyAdminDiff, che tocca solo le province cambiate senza spogliare le altre.
    // v null/undefined/vuoto = provincia sgombra.
    function applyPieceEntry(p, v) {
        let str = '', ships = '', color = '', merc = 0, cav = 0, cann = 0, welfare = '';
        if (v && typeof v === 'object' && !Array.isArray(v)) {
            str = v.t || ''; ships = v.s || ''; color = v.c || '';
            merc = parseInt(v.m, 10) || 0;
            cav = parseInt(v.k, 10) || 0;
            cann = parseInt(v.q, 10) || 0;
            welfare = v.w || '';
        }
        else if (typeof v === 'string') str = v;
        else if (Array.isArray(v)) str = v.join(',');

        // Salvataggi vecchi: le navi stavano in data-pieces come "barca:2".
        // Si convertono in altrettanti scafi vuoti — nessuna migrazione a mano.
        const arr = piecesFromString(str);
        const hulls = [];
        if (ships) {
            ships.split(',').forEach(tok => {
                const parts = tok.split(':');
                const tipo = (parts[0] || '').trim();
                if (SHIP_TYPES.indexOf(tipo) < 0) return;
                const n = parseInt(parts[1], 10);
                hulls.push({ tipo, carico: n > 0 ? n : 0 });
            });
        } else {
            arr.forEach(e => {
                if (SHIP_TYPES.indexOf(e.type) < 0) return;
                for (let i = 0; i < e.count; i++) hulls.push({ tipo: e.type, carico: 0 });
            });
        }

        const land = serializePieces(arr);   // filtra da sé le voci-nave
        if (land) p.setAttribute('data-pieces', land); else p.removeAttribute('data-pieces');
        setShips(p, hulls);
        setWelfare(p, welfare ? welfare.split(',') : []);   // migliorie civiche, §6.1
        setMerc(p, merc);   // si clampa da sé sui soldati appena applicati (§5.3)
        setCav(p, cav);     // ...e i cavalieri su quel che avanza dopo la ventura
        setCann(p, cann);   // ...e i cannoni su quel che avanza dopo quelli
        // Con un proprietario la bandiera è la sua (pieceColorOf): si riallinea
        // anche il dato, così il prossimo salvataggio ripulisce lo stato.
        if (land || hulls.length) color = ownerColorHex(p) || color;
        if ((land || hulls.length) && color) p.setAttribute('data-pc-color', color);
        else p.removeAttribute('data-pc-color');
    }

    function applyPieceState(map) {
        const svg = mapSvg();
        if (!svg || !map || typeof map !== 'object') return;
        provincePaths(svg).forEach(p => applyPieceEntry(p, map[p.id]));
        renderPieceMarkers(svg);
    }

    // ====================== STRADE (collegamenti tra province) ======================
    // Una strada unisce DUE province adiacenti via terra ed e' disegnata a meta'
    // del loro confine comune. ROADS = [{a, b, c}] (id province + colore).
    function roadKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
    function findRoad(a, b) { const k = roadKey(a, b); return ROADS.find(r => roadKey(r.a, r.b) === k); }

    function areLandAdjacent(a, b) {
        const set = NEIGHBORS_LAND[a];
        if (!set) return false;
        return set.has ? set.has(b) : (Array.isArray(set) && set.indexOf(b) >= 0);
    }

    function toggleRoad(aId, bId, color) {
        const existing = findRoad(aId, bId);
        if (existing) { ROADS = ROADS.filter(r => r !== existing); return 'removed'; }
        ROADS.push({ a: aId, b: bId, c: color || PIECE_NEUTRAL });
        return 'added';
    }

    // Quanto e' lunga una strada, cioe' quanto sporge di traverso al confine.
    // Unica fonte della misura: chi la vuole diversa tocca solo questa riga.
    // Piccola apposta (poco piu' di due unita' su province da dieci): sono decine
    // di segni sparsi su una mappa gia' piena, e il primo difetto di questa roba
    // e' l'affollamento, non l'invisibilita'.
    function roadSpan(ref) { return Math.max(1.5, Math.min(ref * 0.085, 2.4)); }

    // Quanto confine si percorre, per lato, per misurarne la direzione. NON e' la
    // lunghezza della strada: e' una misura della geografia e resta fissa anche se
    // la strada si rimpicciolisce. Corto prende la frastagliatura del bordo, lungo
    // da' la corda di tutto il confine e la strada esce storta.
    // `function` e non `const`: renderRoads gira da initMap (in cima alla closure),
    // quindi un `const` qui sarebbe ancora in zona morta — vedi la nota sugli alias
    // di MapAnchors. L'errore finiva nel try/catch di loadAutoSave e la partita
    // salvata non si caricava piu': "Partita non avviata" a turno in corso.
    function roadTangentR() { return 1.6; }

    // DOVE sta una strada e COM'E' GIRATA. Il punto di mezzo non basta: serve
    // l'inclinazione del CONFINE, perche' la strada lo taglia di traverso —
    // verticale su un confine orizzontale e viceversa. La direzione NON puo'
    // venire dai centri delle due province: su un confine a L, o fra province
    // di forma strana, punta altrove e la strada finisce di sbieco o dentro una
    // provincia. Si misura sui punti dove i due bordi si TOCCANO davvero.
    // La geografia non cambia mai: il risultato si memoizza sull'elemento.
    function roadPlacement(A, B) {
        const cache = A.__roadGeom || (A.__roadGeom = {});
        if (!(B.id in cache)) cache[B.id] = computeRoadPlacement(A, B);
        return cache[B.id];
    }

    function computeRoadPlacement(A, B) {
        const ba = mainBodyBBox(A), bb = mainBodyBBox(B);
        if (!ba || !bb) return null;
        const ref = Math.min(Math.min(ba.w, ba.h), Math.min(bb.w, bb.h));
        // Il confine condiviso puo' stare solo dove i due riquadri si sovrappongono:
        // scartare subito il resto del bordo fa la differenza fra 120 ms e 5 ms per
        // strada (Russia e Canada hanno migliaia di punti di bordo). Se il ritaglio
        // lascia troppo poco (province a isole, il cui riquadro principale non copre
        // tutto) si ricade sui punti interi: meglio lento che sbagliato.
        const pad = 3;
        const box = { x0: Math.max(ba.x, bb.x) - pad, y0: Math.max(ba.y, bb.y) - pad,
                      x1: Math.min(ba.x + ba.w, bb.x + bb.w) + pad, y1: Math.min(ba.y + ba.h, bb.y + bb.h) + pad };
        const clip = pts => {
            const out = pts.filter(p => p.x >= box.x0 && p.x <= box.x1 && p.y >= box.y0 && p.y <= box.y1);
            return out.length >= 3 ? out : pts;
        };
        const pa = clip(boundaryPoints(A)), pb = clip(boundaryPoints(B));
        // Punti di contatto fra i due bordi. Hash spaziale su B: il confronto
        // tutti-contro-tutti costerebbe centinaia di migliaia di distanze.
        const hits = [];
        if (pa.length && pb.length) {
            const CELL = 1.2, grid = new Map();
            for (const p of pb) {
                const k = Math.round(p.x / CELL) + ',' + Math.round(p.y / CELL);
                const cell = grid.get(k);
                if (cell) cell.push(p); else grid.set(k, [p]);
            }
            const thr2 = CELL * CELL;
            for (const p of pa) {
                const gx = Math.round(p.x / CELL), gy = Math.round(p.y / CELL);
                let done = false;
                for (let dx = -1; dx <= 1 && !done; dx++) for (let dy = -1; dy <= 1 && !done; dy++) {
                    const cell = grid.get((gx + dx) + ',' + (gy + dy)); if (!cell) continue;
                    for (const q of cell) {
                        const ex = p.x - q.x, ey = p.y - q.y;
                        if (ex * ex + ey * ey < thr2) {
                            hits.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
                            done = true; break;
                        }
                    }
                }
            }
        }
        const vx = (bb.x + bb.w / 2) - (ba.x + ba.w / 2), vy = (bb.y + bb.h / 2) - (ba.y + ba.h / 2);
        // Ripiego: confine non trovato (bordi mal ritagliati). Meglio una strada
        // storta che nessuna strada — si torna al vecchio criterio dei centri.
        if (hits.length < 3) {
            return { ref, fissa: { x: (ba.x + ba.w / 2 + bb.x + bb.w / 2) / 2,
                                   y: (ba.y + ba.h / 2 + bb.y + bb.h / 2) / 2,
                                   ang: Math.atan2(vy, vx) * 180 / Math.PI } };
        }
        // Il mezzo del confine: il punto di contatto piu' vicino al baricentro dei
        // contatti. Il baricentro da solo, su un confine curvo, cade fuori dal confine.
        let cx = 0, cy = 0;
        for (const h of hits) { cx += h.x; cy += h.y; }
        cx /= hits.length; cy /= hits.length;
        let midIdx = 0, best = Infinity;
        for (let i = 0; i < hits.length; i++) {
            const d = (hits[i].x - cx) * (hits[i].x - cx) + (hits[i].y - cy) * (hits[i].y - cy);
            if (d < best) { best = d; midIdx = i; }
        }
        // PCA sull'intero confine: serve solo come ripiego quando il tratto sotto la
        // strada e' troppo corto per dare una direzione (vedi roadPoseAt).
        let sxx = 0, syy = 0, sxy = 0;
        for (const h of hits) { const dx = h.x - cx, dy = h.y - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
        const thAll = 0.5 * Math.atan2(2 * sxy, sxx - syy);
        return { ref, hits, midIdx, vx, vy, tAllX: Math.cos(thAll), tAllY: Math.sin(thAll) };
    }

    // Posa della strada su UN punto del confine (indice nell'elenco dei contatti):
    // dove sta e di quanto e' ruotata. E' separata da roadPlacement perche' il punto
    // non e' sempre il mezzo del confine — se li' c'e' un'icona, la strada scivola
    // lungo il confine (vedi freeRoadIndex) e da qui si ricava la posa nuova.
    // Direzione in cui CORRE il confine: non si STIMA con una nuvola di punti, si
    // CAMMINA sul confine. I contatti nascono nell'ordine in cui si percorre il bordo
    // di A, quindi camminare e' scorrere l'array — avanti e indietro dal punto di posa
    // finche' non si e' percorso roadTangentR(). La corda fra i due estremi e' la
    // tangente, e non risente della frastagliatura del bordo come farebbe una PCA su
    // un raggio piccolo. Si interrompe se due contatti consecutivi distano troppo: li'
    // il confine e' in due tronconi e saltare dall'uno all'altro darebbe una direzione
    // inventata.
    function roadPoseAt(geom, idx) {
        const hits = geom.hits, R = roadTangentR();
        const walk = dir => {
            let i = idx, acc = 0;
            while (acc < R) {
                const j = i + dir;
                if (j < 0 || j >= hits.length) break;
                const d = Math.hypot(hits[j].x - hits[i].x, hits[j].y - hits[i].y);
                if (d > 1.5) break;
                acc += d; i = j;
            }
            return hits[i];
        };
        const e0 = walk(-1), e1 = walk(1);
        let tx = e1.x - e0.x, ty = e1.y - e0.y;
        if (Math.hypot(tx, ty) < 0.3) { tx = geom.tAllX; ty = geom.tAllY; }
        let nx = -ty, ny = tx;            // la strada e' perpendicolare al confine
        // Orienta la normale da A verso B (conta solo per il verso, il disegno e' simmetrico).
        if (nx * geom.vx + ny * geom.vy < 0) { nx = -nx; ny = -ny; }
        return { x: hits[idx].x, y: hits[idx].y, ang: Math.atan2(ny, nx) * 180 / Math.PI };
    }

    // Le strade vivono in un LORO strato, subito sopra le terre (#map-group) e
    // sotto i marker (risorse, pedine): questi ultimi sono appesi in coda al root
    // e restano cosi' sempre davanti, senza piu' coprirli con le strade.
    function roadsLayer(svg) {
        let layer = svg.querySelector('#roads-layer');
        if (!layer) {
            layer = document.createElementNS(SVG_NS, 'g');
            layer.setAttribute('id', 'roads-layer');
            layer.setAttribute('pointer-events', 'none');
            const land = svg.querySelector('#map-group');
            if (land && land.nextSibling) svg.insertBefore(layer, land.nextSibling);
            else svg.appendChild(layer);
        }
        return layer;
    }

    // Una strada e' un CANCELLO APERTO: due trattini scuri che tagliano il confine
    // di traverso, col varco in mezzo — il confine passa fra i due. E' un GANCIO,
    // non una carreggiata: deve dire "queste due province sono collegate" e sparire
    // dalla vista, perche' sulla mappa comandano pedine, citta' e risorse.
    // Il gruppo e' ruotato lungo la NORMALE al confine (vedi roadPlacement), quindi
    // i trattini si disegnano in coordinate locali: x = di traverso al confine,
    // y = lungo il confine. Cosi' l'orientamento segue il TIPO di confine da se':
    // trattini verticali su un confine orizzontale, orizzontali su uno verticale.
    // Indice provincia -> riquadri delle sue ICONE-RISORSA, in UNA passata. Non si
    // interroga l'SVG dentro il ciclo delle strade: e' lo stesso errore che faceva
    // costare un secondo a refreshMapDisplay (vedi markerIndex).
    // Le PEDINE non entrano qui apposta: si muovono a ogni turno, e una strada che
    // le schivasse salterebbe di posto a ogni mossa — deve restare un punto fermo
    // della mappa. Le risorse invece si assegnano nell'editor e poi stanno ferme.
    function resourceBoxIndex(svg) {
        const idx = new Map();
        svg.querySelectorAll('.resource-marker').forEach(u => {
            const id = u.getAttribute('data-prov'); if (!id) return;
            const x = parseFloat(u.getAttribute('x')), y = parseFloat(u.getAttribute('y'));
            const w = parseFloat(u.getAttribute('width')), h = parseFloat(u.getAttribute('height'));
            if (!isFinite(x) || !isFinite(y) || !isFinite(w) || !isFinite(h)) return;
            let arr = idx.get(id); if (!arr) { arr = []; idx.set(id, arr); }
            arr.push({ x, y, w, h });
        });
        return idx;
    }

    // Il punto del confine su cui posare la strada: il mezzo, se e' libero. Se li'
    // c'e' un'icona-risorsa la strada SCIVOLA lungo il confine — un punto vale
    // l'altro, purche' sia sul confine giusto — fino al primo libero, cercando
    // alternativamente da una parte e dall'altra per restare il piu' vicino
    // possibile al mezzo. Se e' tutto occupato (province piccole, confine corto)
    // si tiene il mezzo: meglio una strada coperta che una spostata a caso.
    function freeRoadIndex(geom, boxes, L) {
        if (!boxes.length) return geom.midIdx;
        const half = L / 2 + 0.3;   // l'ingombro del segno, non solo il suo centro
        const libero = i => {
            const p = geom.hits[i];
            return !boxes.some(b => p.x + half > b.x && p.x - half < b.x + b.w &&
                                    p.y + half > b.y && p.y - half < b.y + b.h);
        };
        if (libero(geom.midIdx)) return geom.midIdx;
        const MAX = 40;             // quanti contatti al massimo si scorre per lato
        for (let d = 1; d <= MAX; d++) {
            const su = geom.midIdx + d, giu = geom.midIdx - d;
            if (su < geom.hits.length && libero(su)) return su;
            if (giu >= 0 && libero(giu)) return giu;
        }
        return geom.midIdx;
    }

    function renderRoads(svg) {
        svg.querySelectorAll('.road-marker').forEach(m => m.remove());
        const layer = roadsLayer(svg);
        const resIdx = ROADS.length ? resourceBoxIndex(svg) : null;
        ROADS.forEach(r => {
            const A = document.getElementById(r.a), B = document.getElementById(r.b);
            if (!A || !B) return;
            const geom = roadPlacement(A, B); if (!geom) return;
            const L = roadSpan(geom.ref);         // quanto sporgono di traverso al confine
            const boxes = (resIdx.get(r.a) || []).concat(resIdx.get(r.b) || []);
            const pos = geom.fissa || roadPoseAt(geom, freeRoadIndex(geom, boxes, L));
            const gap = L * 0.38;                 // il varco, lungo il confine
            const w = Math.max(0.34, L * 0.19);   // piu' grossi del tratto di confine
            const g = document.createElementNS(SVG_NS, 'g');
            g.setAttribute('class', 'road-marker');
            g.setAttribute('data-road', roadKey(r.a, r.b));
            g.setAttribute('pointer-events', 'none');
            g.setAttribute('transform', `translate(${pos.x.toFixed(1)} ${pos.y.toFixed(1)}) rotate(${pos.ang.toFixed(1)})`);
            // Scuri, ma non neri: il colore del regno resta riconoscibile da vicino.
            const ink = inkShade(r.c || PIECE_NEUTRAL, 0.62);
            [-gap, gap].forEach(y => {
                const el = document.createElementNS(SVG_NS, 'line');
                el.setAttribute('x1', (-L / 2).toFixed(2)); el.setAttribute('y1', y.toFixed(2));
                el.setAttribute('x2', (L / 2).toFixed(2)); el.setAttribute('y2', y.toFixed(2));
                el.setAttribute('stroke', ink);
                el.setAttribute('stroke-width', w.toFixed(2));
                el.setAttribute('stroke-linecap', 'round');
                g.appendChild(el);
            });
            layer.appendChild(g);
        });
    }

    // Scurisce un colore verso l'inchiostro della mappa: k=0 lo lascia com'e',
    // k=1 lo annerisce. Serve alle strade, che devono essere scure ma restare
    // attribuibili a un regno.
    function inkShade(color, k) {
        const m = /^#([0-9a-fA-F]{6})$/.exec(String(color).trim());
        if (!m) return '#14100b';
        const n = parseInt(m[1], 16);
        const mix = (c, ink) => Math.round(c * (1 - k) + ink * k);
        const r = mix(n >> 16 & 255, 0x14), g = mix(n >> 8 & 255, 0x10), b = mix(n & 255, 0x0b);
        return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
    }

    function collectRoads() { return ROADS.map(r => ({ a: r.a, b: r.b, c: r.c })); }

    function applyRoadState(list) {
        ROADS = [];
        if (Array.isArray(list)) {
            list.forEach(r => {
                if (r && r.a && r.b && document.getElementById(r.a) && document.getElementById(r.b)) {
                    ROADS.push({ a: r.a, b: r.b, c: r.c || PIECE_NEUTRAL });
                }
            });
        }
        const svg = mapSvg();
        if (svg) renderRoads(svg);
    }

    // --- Regole di piazzamento (stile Risiko) ---

    // Costa e approdo delle navi: geometria pura, sta in map-anchors.js.
    // Function declaration, non const: vedi la nota su boundaryPoints — questi alias
    // vengono chiamati dal render delle pedine, che parte da initMap in cima al file.
    function isCoastalProvince(path) { return MapAnchors.isCoastal(path); }
    function seaAnchor(path) { return MapAnchors.seaAnchor(path); }

    // Verifica se una figura puo' essere posata sulla provincia. { ok, msg }.
    function canPlacePiece(path, type) {
        if (SHIP_TYPES.indexOf(type) >= 0 && !isCoastalProvince(path)) {
            return { ok: false, msg: 'Le navi si posano solo su province sul mare.' };
        }
        if (SETTLEMENT_GROUP.indexOf(type) >= 0) {
            const other = piecesOf(path).find(e => SETTLEMENT_GROUP.indexOf(e.type) >= 0 && e.type !== type);
            if (other) {
                const nome = (PIECES[other.type] && PIECES[other.type].nome) || other.type;
                return { ok: false, msg: `Qui c'è già ${nome}: Capitale, Città e Fortezza si escludono a vicenda.` };
            }
        }
        // Il Mercato non convive con un insediamento (regola dell'utente): dove c'è
        // una Capitale, una Città o una Fortezza non si costruisce un Mercato, e
        // per la stessa esclusività non si posa un insediamento dove c'è già un Mercato.
        if (type === 'mercato') {
            const s = piecesOf(path).find(e => SETTLEMENT_GROUP.indexOf(e.type) >= 0);
            if (s) {
                const nome = (PIECES[s.type] && PIECES[s.type].nome) || s.type;
                return { ok: false, msg: `Qui c'è già ${nome}: il Mercato vuole una provincia senza insediamento.` };
            }
        }
        if (SETTLEMENT_GROUP.indexOf(type) >= 0 && piecesOf(path).some(e => e.type === 'mercato')) {
            return { ok: false, msg: 'Qui c\'è già un Mercato: non convive con un insediamento.' };
        }
        // Capitale: 1 sola per regno (il "regno" e' identificato dal colore-esercito).
        if (type === 'capitale') {
            const color = selectedPlayer ? selectedPlayer.color
                : (path.getAttribute('data-pc-color') || ownerColorHex(path));
            if (color && PLAYERS.some(p => p.color === color)) {
                const svg = mapSvg();
                let taken = false;
                if (svg) {
                    provincePaths(svg).forEach(pp => {
                        if (pp === path || taken) return;
                        if (pp.getAttribute('data-pc-color') === color &&
                            piecesOf(pp).some(e => e.type === 'capitale')) taken = true;
                    });
                }
                if (taken) return { ok: false, msg: 'Questo regno ha già una Capitale (1 per regno).' };
            }
        }
        return { ok: true };
    }

    // Avviso non bloccante (toast) per un piazzamento rifiutato.
    function showPieceNotice(msg) {
        let el = document.getElementById('piece-notice');
        if (!el) {
            el = document.createElement('div');
            el.id = 'piece-notice';
            el.style.cssText = 'position:fixed;left:50%;top:16px;transform:translateX(-50%);background:#b23b3b;color:#fff;padding:8px 14px;border-radius:6px;font-size:14px;z-index:10000;box-shadow:0 2px 8px rgba(0,0,0,.3);pointer-events:none;opacity:0;transition:opacity .2s;';
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.style.opacity = '1';
        clearTimeout(el._t);
        el._t = setTimeout(() => { el.style.opacity = '0'; }, 1800);
    }

    // Parsa una stringa "tipo:count,tipo" (count opzionale) in [{type,count}].
    function piecesFromString(str) {
        if (!str) return [];
        const out = [];
        String(str).split(',').forEach(tok => {
            const parts = tok.split(':');
            const type = (parts[0] || '').trim();
            if (!type || typeof PIECES === 'undefined' || !PIECES[type]) return;
            let n = parseInt(parts[1], 10);
            if (!(n > 0)) n = 1;
            const ex = out.find(e => e.type === type);
            if (ex) ex.count = Math.min(ex.count + n, pieceMax(type));
            else out.push({ type, count: Math.min(n, pieceMax(type)) });
        });
        return out;
    }

    // Zoom (rotella) + pan (trascinamento) manipolando il viewBox del root <svg>.
    // Approccio "mappa di gioco": la mappa riempie sempre la cornice (niente scrollbar),
    // lo zoom punta verso il cursore e il pan sposta la vista senza uscire dai confini.
    // `svg` è la cornice col viewBox, `world` la mappa vera (vedi wrapWorld).
    function wireMapZoom(svg, world) {
        const wrapper = document.getElementById('map-wrapper');
        if (!wrapper) return;

        // Frazioni di larghezza coperte dai pannelli laterali della plancia: la mappa
        // continua a occupare tutta la cornice, ma il contenuto vive nella fascia
        // centrale libera, cosi' non finisce mai sotto un pannello.
        const insets = { left: 0, right: 0 };
        let lastFit = null;   // ultimo insieme di province inquadrato (per il resize)

        // Ingrandimento massimo rispetto alla vista intera. Alto perche' alcune zone
        // (es. il dettaglio storico d'Europa) hanno molti territori piccoli e ravvicinati:
        // serve poter zoomare a fondo per selezionarli comodamente uno per uno.
        const MAX_ZOOM = 60;
        const DRAG_THRESHOLD = 4;  // px prima di considerarlo un vero trascinamento

        // Quanto si vede da nord a sud: dai ghiacci alla Terra del Fuoco. In
        // larghezza non c'è limite: il mondo gira (normX).
        const TOP = -22, BOTTOM = 540;

        // Vista "tutto il mondo": un giro intero, mai di più (se no la stessa
        // provincia si vedrebbe due volte). `y0`/`y1` sono i limiti del pan.
        // I pannelli della plancia spostano il centro nella fascia libera.
        function computeBaseViewBox() {
            const frameAR = (wrapper.clientWidth || 1) / (wrapper.clientHeight || 1);
            const w = WORLD_W, h = w / frameAR;
            const x = w / 2 - w * (insets.left + (1 - insets.left - insets.right) / 2);
            const extra = Math.max(0, h - (BOTTOM - TOP)) / 2;
            const y0 = TOP - extra * 0.7, y1 = BOTTOM + extra * 1.3;   // meno ghiaccio, più oceano
            return { x, y: (y0 + y1) / 2 - h / 2, w, h, y0, y1 };
        }

        // Le due copie della mappa, di fianco e SOTTO quella vera. Senza href
        // non costano niente; si accendono solo quando la vista passa il bordo.
        const copies = [-1, 1].map(k => {
            const use = document.createElementNS(SVG_NS, 'use');
            use.setAttribute('class', 'map-copy');
            use.setAttribute('x', k * WORLD_W);
            svg.insertBefore(use, svg.firstChild);
            return { k, use, on: false };
        });
        function drawViewBox() {
            svg.setAttribute('viewBox', vb.x + ' ' + vb.y + ' ' + vb.w + ' ' + vb.h);
            copies.forEach(c => {
                const on = c.k < 0 ? vb.x < 0 : vb.x + vb.w > WORLD_W;
                if (on === c.on) return;
                c.on = on;
                if (on) c.use.setAttribute('href', '#' + world.id);
                else c.use.removeAttribute('href');
            });
        }

        // Il centro della vista resta sempre nel mondo vero (0..WORLD_W). Un
        // gesto in corso si sposta con lei, così la mappa non fa salti.
        function normX() {
            const k = -Math.floor((vb.x + vb.w / 2) / WORLD_W) * WORLD_W;
            if (!k) return;
            vb.x += k;
            startVBx += k;
            if (touchPan) touchPan.vbx += k;
            if (live) live.vb0.x += k;
        }
        // Un punto letto dallo schermo può venire dal giro prima (il viewBox si
        // riscrive a fotogrammi): lo riporta accanto alla vista di adesso.
        function nearView(p) {
            if (p) p.x += Math.round((vb.x + vb.w / 2 - p.x) / WORLD_W) * WORLD_W;
            return p;
        }

        /* CLIC E PASSAGGIO DEL MOUSE SULLE COPIE. Dentro un <use> l'evento
           arriva alla copia, non alla provincia: si cerca la provincia sotto il
           punto e le si gira l'evento, con le coordinate dello schermo intatte. */
        let copyHover = null;
        function provinceUnder(e) {
            const p = cursorUserPoint(e);
            if (!p) return null;
            const x = p.x - Math.floor(p.x / WORLD_W) * WORLD_W;
            return provincePaths(world).find(el => {
                const b = el.getBBox();
                return x >= b.x && x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height &&
                    pointInPath(el, x, p.y);
            }) || null;
        }
        const forward = (el, type, e, bubbles) => el.dispatchEvent(new MouseEvent(type, {
            bubbles, cancelable: true, view: window, clientX: e.clientX, clientY: e.clientY,
            button: e.button, buttons: e.buttons, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey,
            altKey: e.altKey, metaKey: e.metaKey
        }));
        const onCopy = e => copies.some(c => c.on && c.use === e.target);
        ['click', 'contextmenu'].forEach(type => svg.addEventListener(type, e => {
            if (!onCopy(e)) return;
            const el = provinceUnder(e);
            if (!el) return;
            e.stopPropagation();
            if (!forward(el, type, e, true)) e.preventDefault();
        }));
        function hoverCopy(el, e) {
            if (el === copyHover) return;
            if (copyHover) forward(copyHover, 'mouseleave', e, false);
            copyHover = el;
            if (el) forward(el, 'mouseenter', e, false);
        }
        svg.addEventListener('mousemove', e => {
            hoverCopy(onCopy(e) && !dragging ? provinceUnder(e) : null, e);
            if (copyHover) forward(copyHover, 'mousemove', e, false);
        });
        svg.addEventListener('mouseleave', e => hoverCopy(null, e));

        let dragging = false, startVBx = 0, touchPan = null;   // letti da normX e dalle copie
        let base = computeBaseViewBox();
        let vb = { x: base.x, y: base.y, w: base.w, h: base.h };

        function apply() {
            // Un gesto col dito ancora "in volo" (vedi liveBegin) si chiude qui:
            // il transform va via nello stesso frame in cui arriva il viewBox
            // vero, così la mappa non salta.
            if (live) {
                if (liveRaf !== null) { cancelAnimationFrame(liveRaf); liveRaf = null; }
                svg.style.transform = '';
                svg.style.willChange = '';
                svg.classList.remove('map-interacting');
                live = null;
            }
            drawViewBox();
        }

        /* --------------------------------------------------------------
           GESTO COL DITO = IMMAGINE CHE SCORRE.
           Sul telefono riscrivere il viewBox a ogni passo del dito costava
           ~400 ms a fotogramma (CPU 4×, misurato 2026-12-08): il browser
           ridisegna 628 province, gli strati di decoro e le pedine. Durante
           il gesto, invece, la mappa già disegnata si sposta e si ingrandisce
           con un transform CSS (lo fa la scheda grafica, senza ridisegnare);
           il viewBox vero arriva una volta sola, quando il dito si alza
           (liveCommit), o quando il gesto è andato così lontano che ai bordi
           si vedrebbe il vuoto.
           `live` tiene la geometria del momento in cui il gesto è partito:
             a, d   px dello schermo per unità della mappa (al viewBox vb0)
             ox, oy dove cade, nell'elemento, il bordo sinistro/alto di vb0
             left, top  angolo dell'elemento non trasformato
           Con quei numeri il punto sotto il dito si calcola senza chiedere
           al browser (getScreenCTM conterebbe anche il transform).
           -------------------------------------------------------------- */
        let live = null, liveRaf = null;

        function liveBegin() {
            if (live) return;
            const ctm = svg.getScreenCTM();
            if (!ctm) return;
            const r = svg.getBoundingClientRect();
            live = {
                vb0: { x: vb.x, y: vb.y, w: vb.w, h: vb.h },
                a: ctm.a, d: ctm.d,
                ox: ctm.a * vb.x + ctm.e - r.left,
                oy: ctm.d * vb.y + ctm.f - r.top,
                left: r.left, top: r.top
            };
            svg.style.transformOrigin = '0 0';
            svg.style.willChange = 'transform';
        }

        function liveScale() { return live ? live.vb0.w / vb.w : 1; }

        // Punto della mappa sotto un punto dello schermo, durante il gesto.
        function liveUserPoint(e) {
            const s = liveScale();
            return {
                x: vb.x + (e.clientX - live.left - live.ox) / (live.a * s),
                y: vb.y + (e.clientY - live.top - live.oy) / (live.d * s)
            };
        }

        function liveDraw() {
            liveRaf = null;
            if (!live) return;
            const s = liveScale();
            const tx = live.ox * (1 - s) + live.a * s * (live.vb0.x - vb.x);
            const ty = live.oy * (1 - s) + live.d * s * (live.vb0.y - vb.y);
            // Troppo lontano dal disegno di partenza: ai bordi comparirebbe il
            // vuoto (o, zoomando, la mappa si sgranerebbe). Si ridisegna qui e
            // il gesto riparte dal nuovo disegno.
            const W = svg.clientWidth || 1, H = svg.clientHeight || 1;
            if (s > 3 || s < 0.5 || Math.abs(tx) > W * 0.5 || Math.abs(ty) > H * 0.5) {
                liveRecenter();
                return;
            }
            svg.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + s + ')';
        }

        function liveSoon() {
            liveBegin();
            if (!live) { applySoon(); return; }
            if (liveRaf === null) liveRaf = requestAnimationFrame(liveDraw);
        }

        // Ridisegno a metà gesto: stesso schermo, nuovo punto di partenza.
        // La scala nuova si ricava dalla vecchia, niente letture dal DOM.
        function liveRecenter() {
            const s = liveScale();
            // bordi senza antialiasing finché il dito è giù (vedi style.css):
            // questo ridisegno costa un terzo; quello pieno arriva al rilascio
            svg.classList.add('map-interacting');
            svg.style.transform = '';
            drawViewBox();
            live.vb0 = { x: vb.x, y: vb.y, w: vb.w, h: vb.h };
            live.a *= s; live.d *= s;
        }

        // Dito alzato: il viewBox vero, una volta sola.
        function liveCommit() {
            if (!live) return;
            apply();
        }

        /* --------------------------------------------------------------
           ZOOM E PAN FLUIDI.

           Cambiare viewBox costringe il browser a ridisegnare la mappa a una
           risoluzione nuova, e con lei l'alone costiero: mille e quattrocento
           path clonati dentro due sfocature. Rifarlo a ogni evento di rotella
           (che ne spara decine al secondo) è ciò che rendeva lo zoom una
           sequenza di scatti. Due accorgimenti, entrambi solo per la durata
           della gesture:
             - il viewBox si riscrive UNA volta per frame, non una per evento;
             - l'alone si spegne mentre la mano si muove (`.map-interacting`
               in style.css) e torna 140 ms dopo l'ultimo scatto.
           Chi inquadra a comando (fit, reset, insets) continua a usare
           `apply()`, che è sincrono: lì il ridisegno è uno solo.
           -------------------------------------------------------------- */
        let frameRaf = null, idleTimer = null;

        function applySoon() {
            if (frameRaf === null) {
                frameRaf = requestAnimationFrame(() => { frameRaf = null; apply(); });
            }
            svg.classList.add('map-interacting');
            clearTimeout(idleTimer);
            idleTimer = setTimeout(() => {
                svg.classList.remove('map-interacting');
            }, 140);
        }

        // In verticale non si esce dal mondo; in orizzontale si gira.
        function clampPan() {
            if (vb.w > base.w) vb.w = base.w;
            if (vb.h > base.h) vb.h = base.h;
            if (vb.y < base.y0) vb.y = base.y0;
            if (vb.y + vb.h > base.y1) vb.y = base.y1 - vb.h;
            normX();
        }

        // Frazioni della larghezza della mappa coperte dai pannelli fissi della
        // plancia, misurate ora (cambiano col ridimensionamento e quando la
        // classifica si chiude). Un pannello nella metà sinistra copre da sinistra,
        // uno nella metà destra da destra. Nell'editor non esistono: zero.
        const OVERLAY_IDS = ['board-rail', 'map-leaderboard', 'map-border-key'];
        function overlayInsets() {
            const wr = wrapper.getBoundingClientRect();
            const out = { left: 0, right: 0 };
            if (!wr.width) return out;
            OVERLAY_IDS.forEach(id => {
                const el = document.getElementById(id);
                if (!el) return;
                // Vista semplice: della rail resta solo la pillola 📣, non copre niente.
                if (id === 'board-rail' && document.body.classList.contains('mobile-lite')) return;
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden') return;
                const b = el.getBoundingClientRect();
                if (!b.width || !b.height || b.right <= wr.left || b.left >= wr.right) return;
                if ((b.left + b.right) / 2 < wr.left + wr.width / 2) {
                    out.left = Math.max(out.left, (b.right - wr.left) / wr.width);
                } else {
                    out.right = Math.max(out.right, (wr.right - b.left) / wr.width);
                }
            });
            out.left = Math.min(0.4, out.left);
            out.right = Math.min(0.4, out.right);
            return out;
        }

        // Inquadra un gruppo di province nella fascia centrale libera dai pannelli.
        // Usato dalla plancia per aprire il gioco gia' sul regno del giocatore.
        function fitToProvinces(ids) {
            if (!ids || !ids.length) return false;
            let minY = Infinity, maxY = -Infinity;
            const spans = [];
            ids.forEach(id => {
                const p = document.getElementById(id);
                if (!p) return;
                let b; try { b = p.getBBox(); } catch (e) { return; }
                if (!b || (!b.width && !b.height)) return;
                // Chi scavalca il bordo (Alaska, Figi) ha un riquadro largo
                // quanto il mondo: vale il suo corpo principale.
                if (b.width > WORLD_W / 3) {
                    const m = mainBodyBBox(p);
                    if (m) b = { x: m.x, y: m.y, width: m.w, height: m.h };
                }
                spans.push([b.x, b.x + b.width]);
                if (b.y < minY) minY = b.y;
                if (b.y + b.height > maxY) maxY = b.y + b.height;
            });
            if (!spans.length) return false;
            // Il mondo gira: il regno comincia dopo il vuoto più largo.
            spans.sort((p, q) => p[0] - q[0]);
            let end = spans[0][1], gap = -Infinity, minX = spans[0][0], maxX;
            spans.forEach(s => {
                if (s[0] - end > gap && s !== spans[0]) { gap = s[0] - end; minX = s[0]; maxX = end + WORLD_W; }
                end = Math.max(end, s[1]);
            });
            if (spans[0][0] + WORLD_W - end >= gap) { minX = spans[0][0]; maxX = end; }

            lastFit = ids.slice();
            const pad = 0.25;                      // respiro attorno al regno
            const rawW = maxX - minX, rawH = maxY - minY;
            const bx = minX - rawW * pad, by = minY - rawH * pad;
            const bw = rawW * (1 + 2 * pad), bh = rawH * (1 + 2 * pad);

            // I pannelli che galleggiano SOPRA la mappa della plancia (la colonna
            // dei pulsanti a sinistra, la classifica e la legenda dei confini a
            // destra) coprono una fascia: senza contarli, le province di un regno
            // orientale finivano sotto la classifica (Rus', «Vedi sulla mappa»,
            // 2026-11-27). Si prende il massimo fra il margine dichiarato e quello
            // misurato adesso.
            const ov = overlayInsets();
            const left = Math.max(insets.left, ov.left), right = Math.max(insets.right, ov.right);
            const usable = Math.max(0.2, 1 - left - right);
            const frameAR = (wrapper.clientWidth || 1) / (wrapper.clientHeight || 1);
            let w = bw / usable;
            let h = w / frameAR;
            if (h < bh) { h = bh; w = h * frameAR; }        // regno alto e stretto

            // Centra il regno dentro la sola fascia visibile.
            const bandLeft = w * left;
            vb = {
                x: bx - bandLeft - (w * usable - bw) / 2,
                y: by + bh / 2 - h / 2,
                w: w,
                h: h
            };
            clampPan();
            apply();
            return true;
        }

        // Punto (in coordinate SVG) sotto il cursore, robusto rispetto al letterboxing.
        function cursorUserPoint(e) {
            const ctm = svg.getScreenCTM();
            if (!ctm) return null;
            const pt = svg.createSVGPoint();
            pt.x = e.clientX; pt.y = e.clientY;
            return pt.matrixTransform(ctm.inverse());
        }

        apply();

        // I pannelli che stanno DENTRO la cornice della mappa (Aggiornamenti,
        // classifica, cursori d'ordine) tengono per sé dito e rotella: lì si
        // scorre la lista o si tira il cursore, non si sposta la mappa.
        // (bug segnalato dall'utente: da telefono gli Aggiornamenti non scorrevano)
        // #city-modal: la scheda della città vive nella mappa ma scorre da sé (rotella, dito).
const OFF_MAP = '#board-rail, #map-leaderboard, #map-order-hud, #map-deploy-hud, #city-modal';
        function offMap(e) {
            const t = e.target;
            return !!(t && t.closest && t.closest(OFF_MAP));
        }

        wrapper.addEventListener('wheel', (e) => {
            if (offMap(e)) return;
            e.preventDefault();
            const p = nearView(cursorUserPoint(e));
            if (!p) return;
            const minW = base.w / MAX_ZOOM;
            const factor = e.deltaY < 0 ? 1 / 1.15 : 1.15; // su = zoom in
            let newW = Math.max(minW, Math.min(base.w, vb.w * factor));
            if (newW === vb.w) return;
            const scale = newW / vb.w;
            // mantieni fermo il punto sotto il cursore mentre si zooma
            vb.x = p.x - (p.x - vb.x) * scale;
            vb.y = p.y - (p.y - vb.y) * scale;
            vb.w = newW;
            vb.h = vb.h * scale;
            clampPan();
            applySoon();
        }, { passive: false });

        // Pan con trascinamento. Attivo solo oltre una soglia, altrimenti il click
        // resta una normale selezione di provincia.
        let moved = false;
        let startClientX = 0, startClientY = 0, startVBy = 0;

        wrapper.addEventListener('mousedown', (e) => {
            if (e.button !== 0) return; // solo tasto sinistro
            if (offMap(e)) return;
            dragging = true; moved = false;
            startClientX = e.clientX; startClientY = e.clientY;
            startVBx = vb.x; startVBy = vb.y;
        });

        window.addEventListener('mousemove', (e) => {
            if (!dragging) return;
            const dx = e.clientX - startClientX;
            const dy = e.clientY - startClientY;
            if (!moved && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
                moved = true;
                wrapper.style.cursor = 'grabbing';
                document.body.style.userSelect = 'none';
            }
            if (moved) {
                const rect = svg.getBoundingClientRect();
                vb.x = startVBx - dx * (vb.w / rect.width);
                vb.y = startVBy - dy * (vb.h / rect.height);
                clampPan();
                applySoon();
            }
        });

        window.addEventListener('mouseup', () => {
            if (!dragging) return;
            const wasDragging = moved;
            dragging = false; moved = false;
            wrapper.style.cursor = '';
            document.body.style.userSelect = '';
            // Dopo un pan, sopprimi il click successivo per non selezionare una provincia.
            if (wasDragging) {
                const suppress = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
                wrapper.addEventListener('click', suppress, { capture: true, once: true });
            }
        });

        // TOUCH (telefono, tablet): un dito trascina, due dita pizzicano lo zoom.
        // Stessa soglia del mouse, così un tocco breve resta la selezione di una
        // provincia (il browser genera il click da sé solo se il dito non si è
        // mosso). `touch-action: none` su #map-wrapper (style.css) toglie al
        // browser lo scroll e lo zoom della pagina.
        // touchPan = { x, y, vbx, vby, moved }, dichiarato in cima
        let pinch = null;        // { dist, w, h }

        function touchMid(t0, t1) {
            return { clientX: (t0.clientX + t1.clientX) / 2, clientY: (t0.clientY + t1.clientY) / 2 };
        }
        function touchDist(t0, t1) {
            return Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY) || 1;
        }

        wrapper.addEventListener('touchstart', (e) => {
            if (offMap(e)) { touchPan = null; pinch = null; return; }
            if (e.touches.length === 1) {
                const t = e.touches[0];
                touchPan = { x: t.clientX, y: t.clientY, vbx: vb.x, vby: vb.y, moved: false };
                pinch = null;
            } else if (e.touches.length === 2) {
                pinch = { dist: touchDist(e.touches[0], e.touches[1]), w: vb.w, h: vb.h };
                touchPan = null;
            }
        }, { passive: true });

        wrapper.addEventListener('touchmove', (e) => {
            if (pinch && e.touches.length === 2) {
                e.preventDefault();
                liveBegin();
                const mid = touchMid(e.touches[0], e.touches[1]);
                const p = nearView(live ? liveUserPoint(mid) : cursorUserPoint(mid));
                if (!p) return;
                const minW = base.w / MAX_ZOOM;
                const ratio = pinch.dist / touchDist(e.touches[0], e.touches[1]);
                const newW = Math.max(minW, Math.min(base.w, pinch.w * ratio));
                const scale = newW / vb.w;
                vb.x = p.x - (p.x - vb.x) * scale;
                vb.y = p.y - (p.y - vb.y) * scale;
                vb.w = newW;
                vb.h = vb.h * scale;
                clampPan();
                liveSoon();
                return;
            }
            if (!touchPan || e.touches.length !== 1) return;
            const t = e.touches[0];
            const dx = t.clientX - touchPan.x, dy = t.clientY - touchPan.y;
            if (!touchPan.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD * 2) touchPan.moved = true;
            if (!touchPan.moved) return;
            e.preventDefault();
            liveBegin();
            // unità della mappa per pixel: dal gesto se è in volo (il rect
            // misurato ora conterrebbe già il transform), se no dal rect
            const ux = live ? 1 / (live.a * liveScale()) : vb.w / svg.getBoundingClientRect().width;
            const uy = live ? 1 / (live.d * liveScale()) : vb.h / svg.getBoundingClientRect().height;
            vb.x = touchPan.vbx - dx * ux;
            vb.y = touchPan.vby - dy * uy;
            clampPan();
            liveSoon();
        }, { passive: false });

        wrapper.addEventListener('touchend', (e) => {
            const wasMoved = (touchPan && touchPan.moved) || pinch;
            if (e.touches.length === 1) {
                // Da due dita a uno: il pan riparte da dove si è arrivati.
                const t = e.touches[0];
                touchPan = { x: t.clientX, y: t.clientY, vbx: vb.x, vby: vb.y, moved: true };
                pinch = null;
                return;
            }
            if (e.touches.length === 0) liveCommit();
            touchPan = null; pinch = null;
            if (wasMoved) {
                const suppress = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
                wrapper.addEventListener('click', suppress, { capture: true, once: true });
                setTimeout(() => wrapper.removeEventListener('click', suppress, { capture: true }), 400);
            }
        });
        wrapper.addEventListener('touchcancel', () => { touchPan = null; pinch = null; liveCommit(); });

        // Ricomputa la vista intera quando la finestra cambia dimensione.
        let resizeTimer = null;
        window.addEventListener('resize', () => {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
                base = computeBaseViewBox();
                vb = { x: base.x, y: base.y, w: base.w, h: base.h };
                apply();
                // Nella plancia il resize non deve far perdere il regno di vista.
                if (lastFit) fitToProvinces(lastFit);
            }, 150);
        });

        mapView = {
            fitToProvinces,
            // Larghezze dei pannelli in frazione della cornice: ricalcola la vista base.
            setInsets(left, right) {
                insets.left = Math.max(0, Math.min(0.45, left || 0));
                insets.right = Math.max(0, Math.min(0.45, right || 0));
                base = computeBaseViewBox();
                if (lastFit) fitToProvinces(lastFit);
                else { vb = { x: base.x, y: base.y, w: base.w, h: base.h }; apply(); }
            },
            resetView() {
                lastFit = null;
                base = computeBaseViewBox();
                vb = { x: base.x, y: base.y, w: base.w, h: base.h };
                apply();
            }
        };
    }

    function wireTopTabsBar() {
        const bar = document.getElementById('player-tabs-bar');
        const toggle = document.getElementById('player-tabs-toggle');
        const clear = document.getElementById('player-tabs-clear');
        if (!bar || !toggle || !clear) return;

        toggle.addEventListener('click', () => {
            bar.classList.toggle('tabs-collapsed');
            toggle.textContent = bar.classList.contains('tabs-collapsed')
                ? '▾ Schede giocatore'
                : '▴ Schede giocatore';
        });

        clear.addEventListener('click', () => {
            selectedTabPlayerId = null;
            selectedPlayer = null;
            document.querySelectorAll('.player-card').forEach(b => b.classList.remove('selected'));
            const content = document.getElementById('player-tab-content');
            if (content) content.style.display = 'none';
            document.querySelectorAll('.player-tab').forEach(t => t.classList.remove('active'));
            syncPlayerControlsVisibility();
            refreshMapDisplay();
        });

        // Viste alternative anche nell'editor: comode per controllare religioni e
        // terreno mentre si dipinge la mappa. Solo pittura, come nella plancia.
        // Sono modi esclusivi dello stesso interruttore: accenderne uno spegne
        // l'altro, quindi i due bottoni si risincronizzano insieme.
        const faithBtn = document.getElementById('faith-view-btn');
        const terrainBtn = document.getElementById('terrain-view-btn');
        function syncViewBtns() {
            if (faithBtn) {
                const on = mapPaintMode === 'fede';
                faithBtn.textContent = on ? '☩ Regni' : '☩ Fedi';
                faithBtn.classList.toggle('on', on);
            }
            if (terrainBtn) {
                const on = mapPaintMode === 'terreno';
                terrainBtn.textContent = on ? '⛰ Regni' : '⛰ Terreno';
                terrainBtn.classList.toggle('on', on);
            }
        }
        function toggleView(mode) {
            mapPaintMode = (mapPaintMode === mode) ? 'owner' : mode;
            syncViewBtns();
            refreshMapDisplay();
        }
        if (faithBtn) faithBtn.addEventListener('click', () => toggleView('fede'));
        if (terrainBtn) terrainBtn.addEventListener('click', () => toggleView('terreno'));
        syncViewBtns();
    }

    // Il pannello palette+file (usato dall'admin per assegnare liberamente le province)
    // deve sparire quando si entra in una scheda personale, perche' in quella modalita'
    // si agisce solo come il giocatore della scheda.
    function syncPlayerControlsVisibility() {
        const playerControls = document.getElementById('player-controls');
        if (!playerControls) return;
        const inTab = selectedTabPlayerId !== null;
        playerControls.style.display = (isAdminMode && !inTab) ? 'block' : 'none';
    }

    function applyCloudState(data) {
        // Intervento admin in corso: si CONGELA lo schermo sui suoi ritocchi. Lo
        // stato remoto che arriva mentre edita non lo sovrascrive — lo si tiene da
        // parte come "ultimo stato vero" (bufferedRemote), da ripristinare al commit.
        if (adminIntervening) { bufferedRemote = data; return; }

        if (!data) {
            internalApplyMapData(INITIAL_MAP_DATA);
            updateTurnUI();
            if (MultiplayerSync.isAdmin) saveAutoSave();
            return;
        }

        if (data.players) {
            mergePlayerData(data.players);
            initPalette();
        }

        // Lo stato condiviso porta solo i proprietari del turno corrente (vedi
        // saveAutoSave): si FONDE nello storico locale invece di sostituirlo, così un
        // client che riceve il documento snello — o che ricarica dopo aver caricato lo
        // storico pieno dal localStorage — non perde i turni passati. Le voci di un
        // eventuale storico vecchio restano inerti: ogni turno viene sovrascritto dal
        // suo push PRIMA di essere letto da loadTurnFromHistory (riga sotto).
        if (data.history) TURN_HISTORY = Object.assign(TURN_HISTORY, data.history);

        if (data.turn !== undefined) {
            currentTurn = data.turn;
            updateTurnUI();
            deferMapRefresh = true;
            try { loadTurnFromHistory(); } finally { deferMapRefresh = false; }
        }

        if ('resources' in data) applyResourceState(data.resources || {});
        if ('religions' in data) applyReligionState(data.religions || {});
        if ('pieces' in data) applyPieceState(data.pieces || {});
        if ('roads' in data) applyRoadState(data.roads || []);
        applyTurnState(data);

        refreshMapDisplay();
        renderPlayerTabs();
        updateInterventionUI();   // il banner "⏳ in attesa" riflette il pendingDiff adottato

        // Intervento admin in attesa: appena il turno CAMBIA (il giocatore in corso
        // ha finito), si applica il diff sopra lo stato appena arrivato e si salva.
        // Solo l'admin (che guida la partita, come i bot) lo applica: gli altri client
        // ora lo ricevono nello stato ma devono solo trasportarlo, non applicarlo due
        // volte in concorrenza.
        if (pendingDiff && turnoDi !== pendingBaseTurnoDi && isInterventionApplier()) applyPendingIntervention();

        // Un umano remoto (es. una plancia aperta col codice d'invito) ha chiuso il
        // turno e ora tocca a un BOT: chi pilota i bot è l'admin, e lo scopre solo da
        // qui — l'editor non ha il driver della plancia e comunque la mossa arriva da
        // un altro browser. Senza questo, in una partita vs-IA i bot non ripartivano
        // dopo il turno umano giocato dal telefono. Bot.run è idempotente (guardia
        // `active`) e già gated su isAdmin, quindi ripete senza doppioni.
        maybeDriveBots();
    }

    // L'admin fa avanzare la catena dei bot quando il turno corrente è di un'IA.
    // Bot.run() porta il giro fino al prossimo turno umano e si ferma da solo.
    // GUIDA UNO SOLO (§multi-tab): prima di partire si prende il LEASE condiviso
    // (sync.js). Se un'altra sessione admin lo tiene, questa aspetta e riprova più
    // tardi (così, se quel tab muore, dopo la scadenza del lease qui si riprende);
    // se lo ottiene, guida e rinnova il lease col battito finché la catena dei bot
    // non finisce (torna il turno umano), poi lo rilascia. È l'UNICO punto che fa
    // partire i bot: ogni ex-chiamata a Bot.run() passa da qui.
    function maybeDriveBots() {
        if (!isAdminMode || adminIntervening) { clearDriveRetry(); stopBotLease(); return; }
        // Editor "solo intervento" (?nodrive=1): cambia i controlli e gioca i regni
        // su "Admin", ma NON pilota i bot — il MOTORE headless è l'unico driver.
        if (isNoDrive()) { clearDriveRetry(); stopBotLease(); return; }
        // Una PLANCIA agganciata a un regno (?p=CODICE) è un GIOCATORE al tavolo, non
        // il regista: NON deve pilotare i bot, nemmeno se aperta dal browser
        // dell'admin (stessa auth Firebase → isAdminMode vero). Era la causa del
        // "turno che rimbalza indietro": editor E plancia, entrambi admin, guidavano
        // lo stesso turno di bot e le scritture si accavallavano — turnoDi arretrava
        // e il giro si ricontava (reclute accumulate). Il regista è l'EDITOR (o una
        // sessione admin NON agganciata); la solitaria (plancia senza codice)
        // continua a guidare, perché lì non c'è un editor separato.
        if (myPinnedPlayerId() !== null) { clearDriveRetry(); stopBotLease(); return; }
        if (turnoDi === null || turnoDi === undefined) { clearDriveRetry(); stopBotLease(); return; }
        if (!window.Bot || typeof window.Bot.run !== 'function') return;
        const cur = PLAYERS.find(p => p.id === turnoDi);
        // Non è un turno di bot (o è già in corso): non serve il lease, lo si molla.
        if (!cur || !window.Bot.isBot(cur)) { clearDriveRetry(); stopBotLease(); return; }
        if (window.Bot.isRunning && window.Bot.isRunning()) return;
        if (botAcquiring) return;
        if (!MultiplayerSync.acquireDriver) { window.Bot.run(); return; }
        // Freno: non si martella acquireDriver a ogni snapshot dei bot altrui. Se si
        // è tentato da poco, si lascia fare al ritentativo programmato (che copre
        // anche il caso del driver morto). Il ritentativo è più lungo del TTL del
        // lease, quindi la presa dopo una morte resta garantita.
        const since = Date.now() - lastBotAcquireAt;
        if (since < BOT_LEASE_BEAT) { scheduleDriveRetry(); return; }
        lastBotAcquireAt = Date.now();
        clearDriveRetry();
        botAcquiring = true;
        MultiplayerSync.acquireDriver().then(ok => {
            botAcquiring = false;
            if (ok) botLeaseHeld = true;   // preso: da qui ogni uscita passa dal rilascio
            // Lo stato può essere cambiato mentre la richiesta era in volo.
            const now = PLAYERS.find(p => p.id === turnoDi);
            if (!ok) {
                // Un'altra sessione guida: riprova dopo la scadenza del lease, nel
                // caso quel tab sia morto (se è vivo, il suo battito lo terrà).
                if (now && window.Bot.isBot(now) && isAdminMode && !adminIntervening)
                    scheduleDriveRetry();
                return;
            }
            if (!isAdminMode || adminIntervening || !now || !window.Bot.isBot(now)
                || (window.Bot.isRunning && window.Bot.isRunning())) {
                // Il turno è cambiato (o non guidiamo più) mentre prendevamo il
                // lease: lo rilasciamo invece di guidare a vuoto.
                stopBotLease();
                return;
            }
            startBotLease();
            window.Bot.run();
        });
    }

    // Battito che rinnova il lease finché i bot girano; quando la catena finisce
    // (isRunning falso), ferma il battito e rilascia il lease. Se un rinnovo torna
    // `false` abbiamo perso il lease (un'altra sessione l'ha preso): si stoppano
    // i bot per non scrivere in concorrenza.
    function startBotLease() {
        if (botLeaseTimer) return;
        botLeaseTimer = setInterval(() => {
            const running = window.Bot && window.Bot.isRunning && window.Bot.isRunning();
            if (!running) { stopBotLease(); return; }
            if (!MultiplayerSync.acquireDriver) return;
            MultiplayerSync.acquireDriver().then(ok => {
                if (!ok) { if (window.Bot && window.Bot.stop) window.Bot.stop(); stopBotLease(); }
            });
        }, BOT_LEASE_BEAT);
    }

    function stopBotLease() {
        if (botLeaseTimer) { clearInterval(botLeaseTimer); botLeaseTimer = null; }
        // Rilascia SOLO se lo tenevamo davvero: senza questa guardia ogni snapshot
        // in un turno umano lancerebbe una transazione Firestore a vuoto.
        if (botLeaseHeld) {
            botLeaseHeld = false;
            if (MultiplayerSync.releaseDriver) MultiplayerSync.releaseDriver();
        }
    }

    // Ritentativo della presa del lease: unico timer, riprogrammato senza doppioni.
    // Serve a riprendere la guida se il driver è morto (il suo lease scade) — perciò
    // l'attesa è più lunga del TTL del lease.
    function scheduleDriveRetry() {
        if (botDriveRetry) return;
        botDriveRetry = setTimeout(() => { botDriveRetry = null; maybeDriveBots(); }, BOT_LEASE_RETRY);
    }
    function clearDriveRetry() {
        if (botDriveRetry) { clearTimeout(botDriveRetry); botDriveRetry = null; }
    }

    // ---------- interventi admin (creare regni, prendere bot, ecc.) ----------
    // Vedi le variabili adminIntervening/pendingDiff in cima al file.
    function buildSnapshotClone() {
        const s = buildSnapshot();
        return s ? JSON.parse(JSON.stringify(s)) : null;
    }

    // Diff coi SOLI campi che l'admin ha toccato: province (proprietario/pedine/
    // risorsa/fede), regni aggiunti, controllo/nome/colore cambiati, ordine e strade.
    // Tutto il resto (le mosse dei giocatori nel frattempo) resta intatto.
    function emptyDiff() {
        return { provinces: {}, addPlayers: [], setPlayer: {}, ordineAppend: [], roadsAdd: [], roadsRemove: [] };
    }

    // Un pacchetto che porta SOLO editti (oro/scorte): non blocca un intervento
    // nuovo — al commit gli editti si travasano nel diff che nasce.
    function decreeOnly(d) {
        return !!d && !Object.keys(d.provinces || {}).length && !(d.addPlayers || []).length
            && !Object.keys(d.setPlayer || {}).length && !(d.ordineAppend || []).length
            && !(d.roadsAdd || []).length && !(d.roadsRemove || []).length;
    }

    function diffSnapshots(base, ed) {
        const diff = emptyDiff();
        const bp = base.pieces || {}, ep = ed.pieces || {};
        const br = base.resources || {}, er = ed.resources || {};
        const bf = base.religions || {}, ef = ed.religions || {};
        const bo = (base.history && base.history[base.turn]) || {}, eo = (ed.history && ed.history[ed.turn]) || {};
        const ids = new Set([].concat(
            Object.keys(bp), Object.keys(ep), Object.keys(br), Object.keys(er),
            Object.keys(bf), Object.keys(ef), Object.keys(bo), Object.keys(eo)));
        ids.forEach(id => {
            const oB = bo[id] || null, oE = eo[id] || null;
            const pB = bp[id] ? JSON.stringify(bp[id]) : null, pE = ep[id] ? JSON.stringify(ep[id]) : null;
            const rB = br[id] || null, rE = er[id] || null;
            const fB = bf[id] || null, fE = ef[id] || null;
            if (oB !== oE || pB !== pE || rB !== rE || fB !== fE) {
                diff.provinces[id] = { owner: oE, pieces: ep[id] || null, resource: rE, religione: fE };
            }
        });
        const baseIds = new Set((base.players || []).map(p => p.id));
        (ed.players || []).forEach(p => {
            const b = (base.players || []).find(x => x.id === p.id);
            if (!b) { diff.addPlayers.push(p); return; }
            const ch = {};
            if (b.bot !== p.bot) ch.bot = p.bot || null;
            if (b.name !== p.name) ch.name = p.name;
            if (b.color !== p.color) ch.color = p.color;
            if (Object.keys(ch).length) diff.setPlayer[p.id] = ch;
        });
        const baseOrd = new Set(base.ordine || []);
        (ed.ordine || []).forEach(id => { if (!baseOrd.has(id)) diff.ordineAppend.push(id); });
        const rk = r => (r.a < r.b ? r.a + '|' + r.b : r.b + '|' + r.a);
        const baseRoads = {}, edRoads = {};
        (base.roads || []).forEach(r => baseRoads[rk(r)] = r);
        (ed.roads || []).forEach(r => edRoads[rk(r)] = r);
        Object.keys(edRoads).forEach(k => { if (!baseRoads[k]) diff.roadsAdd.push(edRoads[k]); });
        Object.keys(baseRoads).forEach(k => { if (!edRoads[k]) diff.roadsRemove.push(baseRoads[k]); });
        return diff;
    }

    function applyAdminDiff(diff) {
        if (!diff) return;
        const svg = mapSvg();
        if (!svg) return;
        (diff.addPlayers || []).forEach(rec => {
            if (!PLAYERS.find(p => p.id === rec.id)) PLAYERS.push(normalizePlayer(Object.assign({}, rec)));
        });
        Object.keys(diff.setPlayer || {}).forEach(idStr => {
            const pl = PLAYERS.find(p => String(p.id) === String(idStr));
            if (!pl) return;
            const ch = diff.setPlayer[idStr];
            if ('bot' in ch) pl.bot = ch.bot || null;
            if ('name' in ch) pl.name = ch.name;
            if ('color' in ch) pl.color = ch.color;
        });
        (diff.ordineAppend || []).forEach(id => { if (ordine.indexOf(id) < 0) ordine.push(id); });
        Object.keys(diff.provinces || {}).forEach(id => {
            const p = document.getElementById(id);
            if (!p) return;
            const cell = diff.provinces[id];
            if (cell.owner) p.setAttribute('data-owner', cell.owner); else p.removeAttribute('data-owner');
            applyPieceEntry(p, cell.pieces);
            if (cell.resource && typeof RESOURCES !== 'undefined' && RESOURCES[cell.resource]) p.setAttribute('data-resource', cell.resource);
            else p.removeAttribute('data-resource');
            if (cell.religione) {
                let v = cell.religione;
                const locked = v.charAt(v.length - 1) === '*';
                if (locked) v = v.slice(0, -1);
                const k = (typeof Religions !== 'undefined') ? Religions.canonical(v) : v;
                if (k && typeof Religions !== 'undefined' && Religions.exists(k)) {
                    p.setAttribute('data-religione', k);
                    if (locked) p.setAttribute('data-fede-conq', '1'); else p.removeAttribute('data-fede-conq');
                }
            } else { p.removeAttribute('data-religione'); p.removeAttribute('data-fede-conq'); }
        });
        (diff.roadsRemove || []).forEach(r => {
            ROADS = ROADS.filter(x => !((x.a === r.a && x.b === r.b) || (x.a === r.b && x.b === r.a)));
        });
        (diff.roadsAdd || []).forEach(r => { if (!findRoad(r.a, r.b)) ROADS.push({ a: r.a, b: r.b, c: r.c || PIECE_NEUTRAL }); });
        // Editti differiti (oro/scorte): un DELTA sullo stato di adesso, con la
        // pergamena per il regno. applyDecree è idempotente per id di editto.
        (diff.decrees || []).forEach(rec => {
            if (typeof GameActions !== 'undefined' && GameActions.applyDecree) GameActions.applyDecree(rec);
        });
        initPalette();
        renderPlayerTabs();
        renderDecreeControls();
        renderResourceMarkers(svg);   // ridisegna anche le strade (renderRoads in coda)
        renderPieceMarkers(svg, true);
        refreshMapDisplay();
    }

    // CHI applica l'intervento in attesa: il REGISTA, cioè chi guida la partita —
    // l'editor admin, o il motore headless (che è un editor). Non la plancia
    // aperta dall'admin col 👁 e non un editor ?nodrive=1 (lì guida il motore):
    // due applicatori che scrivono insieme si annullano a vicenda le mosse.
    function isInterventionApplier() {
        return isAdminMode && !adminIntervening && !BOARD_MODE && !isNoDrive();
    }

    function applyPendingIntervention() {
        const diff = pendingDiff;
        if (pendingId) appliedInterventions.add(pendingId);
        try { if (diff) appliedDiffPrints.add(JSON.stringify(diff)); } catch (e) { /* ignora */ }
        const doneId = pendingId;
        pendingDiff = null;
        pendingBaseTurnoDi = null;
        pendingId = null;
        applyAdminDiff(diff);
        // Applicato: si svuota il canale, così gli altri editor tolgono il banner.
        if (doneId && MultiplayerSync.isConfigured && MultiplayerSync.setIntervention)
            MultiplayerSync.setIntervention(null);
        // Scrittura FORZATA: si applica proprio al cambio turno, quando il regista
        // spesso non è lo scrittore del turno (il turno è appena passato a un
        // umano, o il lease del bot non è ancora preso) e shouldPushState
        // bloccherebbe il push — l'intervento resterebbe solo su questo schermo.
        // È l'istante in cui lo stato locale è il più fresco: nessuno ha ancora
        // mosso nel turno nuovo.
        forcePushOnce = true;
        saveAutoSave();
        renderGameControls();
        updateInterventionUI();
        showPieceNotice('Interventi admin applicati (nuovo turno).');
    }

    // Il canale dell'intervento è cambiato: lo si ADOTTA (tutti gli editor, per il
    // banner) e il regista lo applica subito se il turno è già passato.
    function onRemoteIntervention(data) {
        if (data && data.diff && data.id) {
            if (appliedInterventions.has(data.id)) return;
            pendingDiff = data.diff;
            pendingBaseTurnoDi = (data.base !== undefined) ? data.base : null;
            pendingId = data.id;
        } else {
            pendingDiff = null;
            pendingBaseTurnoDi = null;
            pendingId = null;
        }
        updateInterventionUI();
        // Solo a partita caricata: al primo arrivo del canale lo stato può non esserci ancora.
        if (pendingDiff && turnoDi !== null && turnoDi !== undefined && turnoDi !== pendingBaseTurnoDi && isInterventionApplier()) applyPendingIntervention();
    }

    // Un editto oro/scorte a partita in corso: entra nel pacchetto dell'intervento.
    // Durante un intervento aspetta il commit; altrimenti si aggiunge a quello in
    // attesa (o ne apre uno di soli editti) e parte subito sul canale, come al
    // commit — lo applica il regista al prossimo cambio turno.
    function queueDecree(rinvio) {
        const rec = Object.assign({
            id: 'ed-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7)
        }, rinvio);
        if (adminIntervening) { interventionDecrees.push(rec); updateInterventionUI(); return; }
        if (!pendingDiff) { pendingDiff = emptyDiff(); pendingBaseTurnoDi = turnoDi; }
        pendingDiff = Object.assign({}, pendingDiff, { decrees: (pendingDiff.decrees || []).concat([rec]) });
        if (MultiplayerSync.isConfigured && MultiplayerSync.setIntervention) {
            // Id nuovo a ogni invio: un regista che avesse già applicato il pacchetto
            // vecchio (id fra i suoi appliedInterventions) ignorerebbe l'aggiunta.
            // Riapplicare gli editti vecchi non fa danni (applyDecree è idempotente).
            pendingId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
            MultiplayerSync.setIntervention({ id: pendingId, diff: pendingDiff, base: pendingBaseTurnoDi })
                .then(ok => { if (!ok) showPieceNotice('⚠ Editto NON inviato al server: ' + retryHint()); });
        }
        saveAutoSave();          // in locale il pacchetto vive nello stato salvato
        updateInterventionUI();
    }

    function beginIntervention() {
        if (adminIntervening) return;
        if (pendingDiff && !decreeOnly(pendingDiff)) { showPieceNotice('C\'è già un intervento in attesa del prossimo turno.'); return; }
        // I bot guidati da QUESTO browser si fermano: le loro mosse finirebbero
        // sullo schermo congelato e al commit verrebbero buttate (lo schermo torna
        // a `live`) o, peggio, scambiate per ritocchi dell'admin dentro il diff.
        // Ripartono da soli al commit/annullo (applyCloudState → maybeDriveBots).
        if (window.Bot && window.Bot.isRunning && window.Bot.isRunning()) window.Bot.stop();
        stopBotLease();
        adminIntervening = true;
        bufferedRemote = null;
        interventionDecrees = [];
        interventionBase = buildSnapshotClone();
        updateInterventionUI();
    }

    function commitIntervention() {
        if (!adminIntervening) return;
        const edited = buildSnapshotClone();
        // Gli editti già in attesa (pacchetto di soli editti) e quelli promulgati
        // durante l'intervento viaggiano nel diff nuovo.
        const editti = ((pendingDiff && pendingDiff.decrees) || []).concat(interventionDecrees);
        interventionDecrees = [];
        pendingDiff = diffSnapshots(interventionBase, edited);
        if (editti.length) pendingDiff.decrees = editti;
        adminIntervening = false;
        const live = bufferedRemote || interventionBase;   // stato vero a cui tornare
        pendingBaseTurnoDi = (live && live.turnoDi !== undefined) ? live.turnoDi : null;
        bufferedRemote = null;
        interventionBase = null;
        // Timbra il diff sullo stato "vivo" prima di ripristinare lo schermo: senza,
        // applyCloudState(live) ADOTTEREBBE il pendingDiff di `live` (spesso null) e
        // cancellerebbe quello appena creato.
        if (live) { live.pendingDiff = pendingDiff; live.pendingBaseTurnoDi = pendingBaseTurnoDi; }
        // Online: il diff parte sul SUO canale. Un editor ?nodrive=1 non può
        // scrivere games/main durante il turno di un bot (lo scrive solo il motore,
        // che tiene il lease): affidato solo allo stato, l'intervento si perdeva.
        if (MultiplayerSync.isConfigured && MultiplayerSync.setIntervention) {
            pendingId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
            MultiplayerSync.setIntervention({ id: pendingId, diff: pendingDiff, base: pendingBaseTurnoDi })
                .then(ok => { if (!ok) showPieceNotice('⚠ Intervento NON inviato al server: ' + retryHint()); });
        }
        applyCloudState(live);   // ripristina lo schermo sulla partita in corso
        saveAutoSave();          // PERSISTE il diff (localStorage + Firestore): un
                                 // reload prima del cambio turno non lo perde più.
        updateInterventionUI();
        showPieceNotice('Intervento salvato: sarà attivo dal prossimo turno.');
    }

    function cancelIntervention() {
        if (!adminIntervening) return;
        const live = bufferedRemote || interventionBase;
        adminIntervening = false;
        bufferedRemote = null;
        interventionBase = null;
        interventionDecrees = [];
        if (live) applyCloudState(live);
        updateInterventionUI();
        showPieceNotice('Intervento annullato.');
    }

    function updateInterventionUI() {
        const banner = document.getElementById('intervention-banner');
        const beginBtn = document.getElementById('intervene-btn');
        const commitBtn = document.getElementById('intervene-apply-btn');
        const cancelBtn = document.getElementById('intervene-cancel-btn');
        // "Intervieni" ha senso solo se una partita è VIVA (turni partiti): in pura
        // modalità editor — e nella pausa "preparata ma non avviata" (ordine pieno,
        // turnoDi null) — l'admin edita direttamente, senza differire nulla.
        const gameLive = turnoDi !== null && turnoDi !== undefined;
        if (beginBtn) beginBtn.style.display = (isAdminMode && gameLive && !adminIntervening
            && (!pendingDiff || decreeOnly(pendingDiff))) ? '' : 'none';
        if (commitBtn) commitBtn.style.display = adminIntervening ? '' : 'none';
        if (cancelBtn) cancelBtn.style.display = adminIntervening ? '' : 'none';
        // Aggiorna tutti: per l'admin, solo online (in locale non c'è nessuno).
        const reloadBtn = document.getElementById('reload-all-btn');
        if (reloadBtn) reloadBtn.style.display = (isAdminMode && typeof MultiplayerSync !== 'undefined' &&
            MultiplayerSync.isConfigured) ? '' : 'none';
        // Pannello di ripristino: visibile a partita viva se admin e online (i
        // backup vivono su Firestore). Si popola alla prima comparsa.
        const restore = document.getElementById('restore-controls');
        if (restore) {
            const canRestore = isAdminMode && gameLive
                && typeof MultiplayerSync !== 'undefined' && MultiplayerSync.isConfigured;
            const wasHidden = restore.style.display === 'none';
            restore.style.display = canRestore ? '' : 'none';
            const sel = document.getElementById('restore-select');
            if (canRestore && wasHidden && sel && !sel.options.length) refreshRestorePanel();
        }
        if (banner) {
            const nEditti = ((pendingDiff && pendingDiff.decrees) || []).length;
            if (adminIntervening) {
                const nPacchetto = nEditti + interventionDecrees.length;
                banner.textContent = '🔧 Intervento in preparazione — edita liberamente, poi «Applica al prossimo turno». Le tue modifiche non sono ancora in partita.' +
                    (nPacchetto ? ' Editti nel pacchetto: ' + nPacchetto + '.' : '');
                banner.style.display = '';
            } else if (pendingDiff) {
                banner.textContent = decreeOnly(pendingDiff)
                    ? '⏳ ' + (nEditti === 1 ? 'Un editto' : nEditti + ' editti') + ' (oro/scorte) in attesa: ' + (nEditti === 1 ? 'sarà applicato' : 'saranno applicati') + ' al prossimo cambio turno.'
                    : '⏳ Intervento in attesa: sarà applicato al prossimo cambio turno.' + (nEditti ? ' Con ' + nEditti + ' editti.' : '');
                banner.style.display = '';
            } else {
                banner.style.display = 'none';
            }
        }
    }

    function saveCurrentTurnToHistory() {
        const svg = mapSvg();
        if (!svg) return;
        const currentData = {};
        svg.querySelectorAll('path').forEach(p => {
            const owner = p.getAttribute('data-owner');
            if (owner) currentData[p.id] = owner;
        });
        TURN_HISTORY[currentTurn] = currentData;
    }

    function loadTurnFromHistory() {
        if (TURN_HISTORY[currentTurn]) {
            internalApplyMapData(TURN_HISTORY[currentTurn]);
        } else {
            const prevTurn = currentTurn - 1;
            let source = INITIAL_MAP_DATA;

            if (prevTurn >= FIRST_TURN && TURN_HISTORY[prevTurn]) {
                source = TURN_HISTORY[prevTurn];
            } else if (currentTurn > FIRST_TURN) {
                const turns = Object.keys(TURN_HISTORY).map(Number).sort((a, b) => b - a);
                const latestTurn = turns.find(t => t < currentTurn);
                if (latestTurn !== undefined) source = TURN_HISTORY[latestTurn];
            }

            internalApplyMapData(source);
            saveCurrentTurnToHistory();
        }
    }

    // --- INVITI ---
    // Ogni giocatore ha un codice che compare nel link della sua plancia
    // (play.html?p=CODICE). Il codice non e' un segreto forte: serve a portare il
    // giocatore direttamente sul suo regno, mentre la scrittura resta admin-only
    // (firebase/firestore.rules). L'invio dell'invito per email verra' dopo.
    function inviteCodeFor(player) {
        if (!player.invite) {
            player.invite = 'r' + player.id + '-' + Math.random().toString(36).slice(2, 8);
        }
        return player.invite;
    }

    function inviteUrlFor(player) {
        const dir = location.href.split('?')[0].replace(/[^/]*$/, '');
        return dir + 'play.html?p=' + encodeURIComponent(inviteCodeFor(player));
    }

    // Il link che l'editor COPIA o APRE: online passa dal documento vivo
    // (MultiplayerSync.ensureInvite) — se il regno ha già un codice si usa
    // quello, se no si salva il nuovo. Senza questo, a partita in corso il
    // codice restava solo nel browser dell'admin (saveAutoSave non scrive se
    // l'editor non è lo scrittore del turno) e il link non portava da nessuna
    // parte: il caso del Portogallo nato per evento. Promise<url | null>.
    function inviteUrlLive(player) {
        const hadCode = !!player.invite;
        inviteCodeFor(player);
        if (!MultiplayerSync.isConfigured || adminIntervening || !MultiplayerSync.ensureInvite) {
            if (!hadCode) saveAutoSave();   // locale / intervento: il salvataggio normale
            return Promise.resolve(inviteUrlFor(player));
        }
        return MultiplayerSync.ensureInvite(player.id, player.invite).then(code => {
            if (!code) return null;
            player.invite = code;
            return inviteUrlFor(player);
        });
    }

    var gruppiAperti;   // voci aperte nell'elenco regni (var: initPalette gira prima di questa riga)

    function initPalette() {
        const palette = document.getElementById('palette');
        if (!palette) return;
        palette.innerHTML = '';

        // REGNI RAGGRUPPATI (`gruppo` della dottrina, es. i popoli indigeni):
        // un'unica voce che si apre e si chiude, per non allungare l'elenco.
        const gruppoDi = p => {
            const d = (typeof Doctrines !== 'undefined') ? Doctrines.of(p.name) : null;
            return (d && d.gruppo) || null;
        };
        gruppiAperti = gruppiAperti || new Set();
        const gruppi = {};
        const boxDi = nome => {
            if (gruppi[nome]) return gruppi[nome];
            const membri = PLAYERS.filter(q => gruppoDi(q) === nome);
            const testa = document.createElement('button');
            testa.type = 'button';
            testa.className = 'player-group';
            const box = document.createElement('div');
            box.className = 'player-group-box';
            const mostra = () => {
                const aperto = gruppiAperti.has(nome);
                testa.textContent = (aperto ? '▾ ' : '▸ ') + nome + ' (' + membri.length + ')';
                testa.setAttribute('aria-expanded', String(aperto));
                box.hidden = !aperto;
            };
            testa.addEventListener('click', () => {
                if (!gruppiAperti.delete(nome)) gruppiAperti.add(nome);
                mostra();
            });
            mostra();
            palette.append(testa, box);
            return (gruppi[nome] = box);
        };

        PLAYERS.forEach(p => {
        // CHI GOVERNA IL REGNO (regola dell'utente: l'admin deve poter prendere il
        // controllo di un regno IA — i Mongoli, un bot qualunque — e ridarlo). Il
        // menu elenca "🧑 Admin" (nessuna IA: lo gioca l'admin dalla plancia col 👁)
        // e le strategie di js/bot.js (Bot.KEYS). Cambiare qui scrive `p.bot`:
        // vuoto = null → Bot.run lo salta e aspetta la mano dell'admin; una
        // strategia → da lì lo gioca l'IA. Vale anche per un regno appena creato
        // (i Maya, i Cinesi): lo si fa IA o lo si tiene in mano.
        // Menù a TRE voci (regola dell'utente): Admin (la giochi tu) · Player (link a
        // un altro) · AI (una strategia). Admin e Player sono lo stesso stato di
        // gioco (bot=null): la scelta è solo l'etichetta organizzativa `p.controllo`.
        const botKeys = (window.Bot && window.Bot.KEYS) || [];
        // I nomi vengono dal bot (Bot.STRATEGIES[k].nome): le chiavi sono rimaste
        // quelle storiche, i caratteri si chiamano Chiuso, Mercante, Equilibrato,
        // Guerrafondaio.
        const strat = (window.Bot && window.Bot.STRATEGIES) || {};
        const botLabels = {};
        botKeys.forEach(k => { if (strat[k] && strat[k].nome) botLabels[k] = strat[k].nome; });
        const ruolo = p.bot ? 'ai' : (p.controllo === 'player' ? 'player' : 'admin');
        const botOptions =
            '<option value="admin"' + (ruolo === 'admin' ? ' selected' : '') + '>🧑 Admin (la giochi tu)</option>' +
            '<option value="player"' + (ruolo === 'player' ? ' selected' : '') + '>🔗 Player (link a un altro)</option>' +
            botKeys.map(k => '<option value="' + k + '"' + (p.bot === k ? ' selected' : '') + '>🤖 ' +
                (botLabels[k] || (k.charAt(0).toUpperCase() + k.slice(1))) + '</option>').join('');

        // "Preso da un giocatore": un umano ha aperto il link di questo regno (vedi
        // presenceMap / sync.js). Ha senso solo quando il regno NON è dell'IA: se
        // c'è una strategia, lo gioca l'IA a prescindere. Senza presenza e con
        // bot=null resta il default "lo gioca l'admin".
        const claimed = p.invite && presenceMap[p.invite];
        const claimInfo = claimed ? presenceBadge(claimed) : null;
        const claimBadge = (claimed && !p.bot)
            ? '<div class="player-claim ' + claimInfo.cls + '" data-invite="' + String(p.invite).replace(/"/g, '&quot;') +
              '" title="Un giocatore ha aperto il link di questo regno: lo gioca lui, non l\'admin. 🟢 = ha la plancia aperta in primo piano adesso (aggiornato ogni 5 min)">' +
              claimInfo.text + '</div>'
            : '';

        const flag = (typeof Flags !== 'undefined') ? Flags.markup(p.name, p.color, { px: 32 }) : p.name[0];
        const btn = document.createElement('div');
            btn.className = 'player-card';
            btn.title = p.name;
            btn.dataset.playerId = p.id;

            btn.innerHTML = `
                <div class="player-logo" style="background:#efe6cf;color:#fff;font-weight:bold;position:relative;border-radius:6px;">
                    <span style="display:flex;justify-content:center;align-items:center;height:100%;width:100%;">${flag}</span>
                    <input type="color" value="${p.color}" class="color-picker" style="position:absolute;top:0;left:0;opacity:0;width:100%;height:100%;cursor:pointer;" />
                </div>
                <div class="player-info" style="border-bottom: 4px solid ${p.color}">
                    <span class="player-name" title="Doppio clic per rinominare">${p.name}</span>
                </div>
                <div class="player-actions">
                    <button type="button" class="player-action view-btn" title="Apri la sua plancia (come admin, in una nuova scheda)">👁</button>
                    <button type="button" class="player-action invite-btn" title="Copia il link d'invito">🔗</button>
                    <button type="button" class="player-action rename-btn" title="Rinomina">✎</button>
                    <button type="button" class="player-action remove-btn" title="Rimuovi">×</button>
                </div>
                <div class="player-ctl">
                <div class="player-ctl-row">
                <select class="player-bot" title="Chi gioca il regno: Admin (tu) · Player (link a un altro) · AI (strategia)">${botOptions}</select>
                ${ruolo === 'player' ? `
                <input type="email" class="player-email" title="E-mail del giocatore: gli arriva un avviso quando tocca a lui" placeholder="e-mail del giocatore (facoltativa)" value="${(p.email || '').replace(/"/g, '&quot;')}" />` : ''}
                </div>
                ${claimBadge}
                </div>
            `;

            const botSelect = btn.querySelector('.player-bot');
            botSelect.addEventListener('click', (e) => e.stopPropagation());
            botSelect.addEventListener('change', (e) => {
                if (!isAdminMode) return;
                const v = e.target.value;
                if (v === 'admin' || v === 'player') {
                    // Admin e Player: stesso stato di gioco (bot=null), cambia solo
                    // l'etichetta organizzativa — a chi tocca mandare il link.
                    p.bot = null;
                    p.controllo = v;
                } else {
                    p.bot = v;
                    p.controllo = 'ai';
                }
                // Cambio di controllo DURANTE il turno di quel regno: se ora tocca a
                // un bot, `shouldPushState` guarderebbe `botLeaseHeld` e — l'editor
                // admin il lease non lo tiene (ce l'ha il motore headless) — RIFIUTA
                // il push. Risultato: il regno era su "player", l'admin lo passa a
                // "AI" per farlo giocare dal motore, ma il cambio resta locale e il
                // motore continua a vederlo come umano. È un'azione di regia
                // dell'admin, esattamente come un intervento: si forza il push.
                forcePushOnce = true;
                saveAutoSave();
                initPalette();   // aggiorna il badge "Preso" e la voce scelta
                // Se il turno è del regno appena passato all'IA e questa sessione
                // è quella che pilota i bot (editor senza ?nodrive, solitaria), dà
                // subito il calcio al driver — così non si aspetta il prossimo
                // watchdog del motore headless per veder partire il turno.
                if (p.id === turnoDi && p.bot) maybeDriveBots();
                const msg = v === 'admin' ? ' lo giochi tu (👁, nessun link da mandare).'
                    : v === 'player' ? ' lo gioca un altro: copia e mandagli il link 🔗.'
                    : ' è governato dall\'IA (' + v + ').';
                showPieceNotice(p.name + msg);
            });

            // L'e-mail esiste solo per un regno affidato a un PLAYER
            // remoto (regola dell'utente): l'admin gioca da sé, l'IA da sola. Cosa fare
            // se scadono le 6 ore (`autoTurno`) lo sceglie il giocatore dalla sua plancia.
            const emailInput = btn.querySelector('.player-email');
            if (emailInput) {
                emailInput.addEventListener('click', (e) => e.stopPropagation());
                emailInput.addEventListener('change', (e) => {
                    if (!isAdminMode) return;
                    p.email = (e.target.value || '').trim();
                    saveAutoSave();
                    patchPlayerOnline(p, { email: p.email }, 'E-mail di ' + p.name);
                });
            }

            const colorInput = btn.querySelector('input[type="color"]');
            colorInput.addEventListener('click', (e) => e.stopPropagation());
            colorInput.addEventListener('input', (e) => {
                if (!isAdminMode) return;
                const newColor = e.target.value;
                const oldColor = p.color;
                p.color = newColor;
                btn.querySelector('.player-logo').style.background = newColor;
                btn.querySelector('.player-info').style.borderBottomColor = newColor;
                updateMapColors(p.name, newColor, oldColor);
                renderPlayerTabs();
                saveAutoSave();
            });

            btn.addEventListener('click', () => {
                if (!isAdminMode) return;
                if (selectedPlayer && selectedPlayer.id === p.id) {
                    selectedPlayer = null;
                    document.querySelectorAll('.player-card').forEach(b => b.classList.remove('selected'));
                } else {
                    selectedPlayer = p;
                    selectedResource = null; // il giocatore convive con l'eventuale pennello-figura
                    document.querySelectorAll('.player-card').forEach(b => b.classList.remove('selected'));
                    document.querySelectorAll('.resource-chip:not(.piece-chip)').forEach(c => c.classList.remove('selected'));
                    btn.classList.add('selected');
                }
            });

            btn.querySelector('.player-name').addEventListener('dblclick', (e) => {
                e.stopPropagation();
                renamePlayer(p);
            });

            btn.querySelector('.view-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                // Scheda separata, così l'editor resta aperto. Ma nei pannelli di
                // anteprima (e ovunque ci sia un blocco popup) window.open torna
                // null senza dire niente e il bottone sembra rotto: in quel caso
                // si va sulla plancia in questa stessa scheda, da cui si torna
                // indietro col link "🛠 Editor". La scheda si apre SUBITO (dentro
                // il clic, o il blocco popup la ferma) e riceve l'indirizzo quando
                // il codice è confermato online.
                const w = window.open('', '_blank');
                inviteUrlLive(p).then(url => {
                    if (!url) {
                        if (w) w.close();
                        showPieceNotice('Link di ' + p.name + ' NON salvato online: ' + retryHint());
                        return;
                    }
                    if (w) w.location.href = url; else window.location.href = url;
                });
            });

            btn.querySelector('.invite-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                inviteUrlLive(p).then(url => {
                    if (!url) { showPieceNotice('Link di ' + p.name + ' NON salvato online: ' + retryHint()); return; }
                    const done = () => showPieceNotice('Link di ' + p.name + ' copiato.');
                    if (navigator.clipboard && navigator.clipboard.writeText) {
                        navigator.clipboard.writeText(url).then(done, () => window.prompt('Link d\'invito:', url));
                    } else {
                        window.prompt('Link d\'invito:', url);
                    }
                });
            });

            btn.querySelector('.rename-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                renamePlayer(p);
            });

            btn.querySelector('.remove-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                removePlayer(p);
            });

            (gruppoDi(p) ? boxDi(gruppoDi(p)) : palette).appendChild(btn);
        });
    }

    // Palette risorse (admin): scegli una risorsa e clicca le province per assegnarla.
    // Un click sulla stessa provincia con la stessa risorsa la rimuove. "Nessuna" cancella.
    function initResourcePalette() {
        const palette = document.getElementById('resource-palette');
        if (!palette || typeof RESOURCES === 'undefined') return;
        palette.innerHTML = '';

        const makeChip = (key, label, previewHTML) => {
            const chip = document.createElement('div');
            chip.className = 'resource-chip' + (key === '__erase__' ? ' resource-chip-erase' : '');
            chip.dataset.res = key;
            chip.title = label;
            chip.innerHTML = `<span class="resource-chip-icon">${previewHTML}</span><span class="resource-chip-label">${label}</span>`;
            chip.addEventListener('click', () => {
                if (!isAdminMode) return;
                if (selectedResource === key) {
                    selectedResource = null;
                    chip.classList.remove('selected');
                } else {
                    selectedResource = key;
                    selectedPlayer = null; // un solo pennello attivo alla volta
                    selectedPiece = null;
                    document.querySelectorAll('.player-card').forEach(b => b.classList.remove('selected'));
                    document.querySelectorAll('.resource-chip').forEach(c => c.classList.remove('selected'));
                    chip.classList.add('selected');
                }
            });
            palette.appendChild(chip);
        };

        Object.keys(RESOURCES).forEach(key => {
            makeChip(key, RESOURCES[key].nome, `<svg viewBox="0 0 100 100" width="24" height="24"><use href="#res-${key}"></use></svg>`);
        });
        makeChip('__erase__', 'Nessuna', '<span class="resource-chip-x">&times;</span>');
    }

    // Palette figure (admin): scegli una figura e clicca le province per posarla.
    // I chip condividono lo stile ".resource-chip"; ".piece-chip" e' l'aggancio
    // specifico per la selezione. Un solo pennello attivo alla volta.
    function initPiecePalette() {
        const palette = document.getElementById('piece-palette');
        if (!palette || typeof PIECES === 'undefined') return;
        palette.innerHTML = '';

        const makeChip = (key, label, previewHTML) => {
            const chip = document.createElement('div');
            chip.className = 'resource-chip piece-chip' + (key === '__erase__' ? ' resource-chip-erase' : '');
            chip.dataset.piece = key;
            chip.title = label;
            chip.innerHTML = `<span class="resource-chip-icon">${previewHTML}</span><span class="resource-chip-label">${label}</span>`;
            chip.addEventListener('click', () => {
                if (!isAdminMode) return;
                if (selectedPiece === key) {
                    selectedPiece = null;
                    chip.classList.remove('selected');
                } else {
                    selectedPiece = key;
                    selectedResource = null; // la figura convive col giocatore (per il colore)
                    document.querySelectorAll('.resource-chip').forEach(c => c.classList.remove('selected'));
                    chip.classList.add('selected');
                }
            });
            palette.appendChild(chip);
        };

        Object.keys(PIECES).forEach(key => {
            makeChip(key, PIECES[key].nome, `<svg viewBox="0 0 100 100" width="26" height="26" style="color:${PIECE_NEUTRAL}"><use href="#pc-${key}"></use></svg>`);
        });
        makeChip('__erase__', 'Rimuovi tutte', '<span class="resource-chip-x">&times;</span>');
    }

    function updateMapColors(playerName, newColor, oldColor) {
        const svg = mapSvg();
        if (!svg) return;
        svg.querySelectorAll(`path[data-owner="${playerName}"]`).forEach(path => {
            path.style.fill = newColor;
        });
        // Le figure il cui "colore-esercito" era quello vecchio seguono il nuovo colore.
        if (oldColor && oldColor !== newColor) {
            provincePaths(svg).forEach(path => {
                if (path.getAttribute('data-pc-color') === oldColor) {
                    path.setAttribute('data-pc-color', newColor);
                    svg.querySelectorAll(`.piece-marker[data-prov="${CSS.escape(path.id)}"]`).forEach(m => {
                        m.style.color = newColor;
                    });
                }
            });
        }
        if (ownerDisplay.textContent === playerName) {
            ownerDisplay.style.color = newColor;
        }
    }

    function renamePlayer(player) {
        if (!isAdminMode) return;
        const newName = prompt(`Rinomina ${player.name} in:`, player.name);
        if (!newName || newName === player.name) return;

        const oldName = player.name;
        player.name = newName;

        const svg = mapSvg();
        if (svg) {
            svg.querySelectorAll(`path[data-owner="${oldName}"]`).forEach(p => {
                p.setAttribute('data-owner', newName);
            });
        }

        for (const turnKey in TURN_HISTORY) {
            const turnData = TURN_HISTORY[turnKey];
            for (const regionId in turnData) {
                if (turnData[regionId] === oldName) turnData[regionId] = newName;
            }
        }

        initPalette();
        renderPlayerTabs();
        saveAutoSave();
    }

    // Colore per un nuovo giocatore: pesca il primo di una palette distinta non ancora
    // usato; se sono esauriti, genera una tinta HSL a passo "angolo aureo" (sempre esadecimale).
    function pickNewPlayerColor() {
        const used = new Set(PLAYERS.map(p => (p.color || '').toLowerCase()));
        const candidates = [
            '#e6194B', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#42d4f4',
            '#f032e6', '#9A6324', '#800000', '#469990', '#000075', '#808000', '#e6beff',
            '#fabed4', '#bfef45', '#ffd8b1', '#aaffc3', '#a9a9a9', '#f58a91'
        ];
        for (const c of candidates) if (!used.has(c.toLowerCase())) return c;
        const hue = (PLAYERS.length * 137.508) % 360;
        return hslToHex(hue, 65, 50);
    }

    function hslToHex(h, s, l) {
        s /= 100; l /= 100;
        const k = n => (n + h / 30) % 12;
        const a = s * Math.min(l, 1 - l);
        const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
        const toHex = x => Math.round(255 * x).toString(16).padStart(2, '0');
        return '#' + toHex(f(0)) + toHex(f(8)) + toHex(f(4));
    }

    function addPlayer() {
        if (!isAdminMode) return;
        const nextId = PLAYERS.reduce((m, p) => Math.max(m, p.id), 0) + 1;
        // `nato`: a partita in corso il regno nasce ADESSO, così ha la sua grazia
        // dell'insediamento (§8) come i regni d'evento — e non quella del turno 1.
        PLAYERS.push(normalizePlayer({ id: nextId, name: 'Giocatore ' + nextId, color: pickNewPlayerColor(),
            nato: ordine.length ? currentTurn : 1 }));
        // A PARTITA IN CORSO il nuovo regno deve entrare nel giro dei turni, o
        // possiederebbe province senza giocare mai (stessa regola di
        // eventSpawnKingdom, §Mongoli). Si accoda in fondo all'`ordine`: gioca dal
        // giro dopo, e `primoDelGiro` (indice sul prefisso) non si sposta. Fuori
        // partita (ordine vuoto) non si forza dentro: ci penserà l'avvio.
        if (ordine.length && ordine.indexOf(nextId) === -1) ordine.push(nextId);
        initPalette();
        renderPlayerTabs();
        saveAutoSave();   // lo snapshot include turnoDi/ordine/primoDelGiro
    }

    function removePlayer(player) {
        if (!isAdminMode) return;
        askConfirm({
            title: 'Rimuovere ' + player.name + '?',
            text: 'Le sue province torneranno senza proprietario.',
            ok: 'Rimuovi', tone: 'war'
        }, () => doRemovePlayer(player));
    }

    function doRemovePlayer(player) {
        // Libera le province possedute dal giocatore (nella mappa e nello storico turni).
        const svg = mapSvg();
        if (svg) svg.querySelectorAll(`path[data-owner="${player.name}"]`).forEach(p => p.removeAttribute('data-owner'));
        for (const turnKey in TURN_HISTORY) {
            const td = TURN_HISTORY[turnKey];
            for (const id in td) if (td[id] === player.name) delete td[id];
        }

        PLAYERS = PLAYERS.filter(p => p.id !== player.id);
        // A PARTITA IN CORSO il regno va tolto anche dal giro dei turni, o
        // resterebbe un id fantasma che `endTurn` cerca di far giocare. Si tiene
        // `primoDelGiro` (indice) coerente col nuovo prefisso; se toccava proprio a
        // lui, il turno passa al successivo nel giro.
        if (ordine.indexOf(player.id) !== -1) {
            const wasIdx = ordine.indexOf(player.id);
            ordine = ordine.filter(id => id !== player.id);
            if (wasIdx < primoDelGiro) primoDelGiro = Math.max(0, primoDelGiro - 1);
            if (primoDelGiro >= ordine.length) primoDelGiro = 0;
            if (turnoDi === player.id) turnoDi = ordine.length ? ordine[Math.min(wasIdx, ordine.length - 1)] : null;
        }
        if (selectedPlayer && selectedPlayer.id === player.id) selectedPlayer = null;
        if (selectedTabPlayerId === player.id) {
            selectedTabPlayerId = null;
            const content = document.getElementById('player-tab-content');
            if (content) content.style.display = 'none';
            syncPlayerControlsVisibility();
        }

        initPalette();
        renderPlayerTabs();
        refreshMapDisplay();
        saveAutoSave();
    }

    initPalette();
    // Solo l'editor ha la palette: il "visto N min fa" e lo spegnersi del 🟢 dopo
    // 7 minuti senza battiti si ricalcolano ogni minuto, senza letture Firestore.
    if (document.getElementById('palette')) setInterval(refreshPresenceBadges, 60000);
    initResourcePalette();
    initPiecePalette();
    const addPlayerBtn = document.getElementById('add-player-btn');
    if (addPlayerBtn) addPlayerBtn.addEventListener('click', addPlayer);
    wireAdminLogin();
    MultiplayerSync.onRoleChange(applyRole);

    if (DEV_ADMIN_BYPASS || MultiplayerSync.localOnly) {
        // Force admin locally so the whole UI is unlocked during testing.
        // DEV_ADMIN_BYPASS: interruttore di codice (resta false sul rilascio).
        // MultiplayerSync.localOnly: interruttore d'URL ?local=1 (modalità solo-locale,
        // Firebase spento) — è una sandbox a scheda singola, quindi chi la apre è admin.
        // Le scritture cloud non partono comunque (Firebase disconnesso), lo stato resta
        // in localStorage.
        applyRole(true);
    }

    // --- SAVE / LOAD LOGIC ---
    const saveBtn = document.getElementById('save-btn');
    const loadBtn = document.getElementById('load-btn');
    const fileInput = document.getElementById('file-input');

    if (saveBtn) saveBtn.addEventListener('click', saveMap);
    if (loadBtn && fileInput) {
        loadBtn.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', loadMap);
    }

    // --- COMANDI PARTITA (admin) ---
    // "Avvia partita" azzera l'economia ai valori del §11 e fissa l'ordine dei turni;
    // "Fine turno" chiude il turno del giocatore corrente ed esegue la Fase 1 del successivo.
    const startGameBtn = document.getElementById('start-game-btn');
    const endTurnBtn = document.getElementById('end-turn-btn');

    // Dichiarata come funzione (non const) perche' refreshMapDisplay la chiama
    // molto prima che questa parte del file venga eseguita.
    function renderGameControls() {
        const info = document.getElementById('game-turn-info');
        if (!info) return;
        // Avviso "solo intervento": questo editor (?nodrive=1) NON muove i bot — lo
        // fa il motore headless. Si mostra una volta sola, così sai a colpo d'occhio
        // che non stai facendo da secondo driver.
        if (isNoDrive() && info.parentNode && !document.getElementById('nodrive-badge')) {
            const b = document.createElement('div');
            b.id = 'nodrive-badge';
            b.textContent = '🤖 Modalità intervento: i bot li muove il MOTORE. Qui cambi i controlli e giochi i regni su “Admin”.';
            b.style.cssText = 'margin:4px 0;padding:5px 8px;border-radius:4px;font-size:.78rem;background:rgba(60,120,200,.22);border:1px solid rgba(90,150,230,.6);color:#bcd8ff;';
            info.parentNode.insertBefore(b, info.nextSibling);
        }
        renderReinforceBoard();
        updateInterventionUI();
        if (turnoDi === null || turnoDi === undefined) {
            // Due casi diversi: se l'ordine è già popolato la partita è PREPARATA
            // e ferma (sala d'attesa) — manca solo il 🏁 Avvia; altrimenti non
            // c'è ancora nessuna partita.
            const pronti = (ordine && ordine.length) || 0;
            info.textContent = pronti
                ? '⏳ In attesa dell\'avvio — ' + pronti + ' regni pronti. Premi 🏁 Avvia partita.'
                : 'Partita non avviata';
            info.className = pronti ? 'active' : '';
            info.style.borderLeftColor = '';
            // "Fine turno" non ha senso finché i turni non sono partiti. Si legge
            // dal DOM (non dalla const endTurnBtn) perché renderGameControls può
            // girare prima che quella const sia inizializzata (zona morta).
            const etb0 = document.getElementById('end-turn-btn');
            if (etb0) etb0.disabled = true;
            return;
        }
        const etb1 = document.getElementById('end-turn-btn');
        if (etb1) etb1.disabled = false;
        const p = PLAYERS.find(x => x.id === turnoDi);
        info.textContent = p ? ('Turno di ' + p.name) : 'Turno di un regno rimosso';
        info.className = 'active';
        if (p) info.style.borderLeftColor = p.color;
    }

    // ---------- AGGIORNA TUTTI (regola dell'utente) ----------
    // Dopo un deploy l'admin preme "🔄 Aggiorna tutti" e ogni pagina aperta —
    // plance dei giocatori, altri editor — si ricarica col codice nuovo, dopo un
    // avviso di qualche secondo. Le mosse sono già salvate (ogni azione salva da
    // sé), quindi ricaricare non perde niente. Il MOTORE headless (driver/, un
    // Chrome guidato da Puppeteer: navigator.webdriver) non si ricarica da sé —
    // il suo stato vive nel processo Node: va riavviato a parte.
    const RELOAD_DELAY_MS = 5000;
    let reloadPending = false;
    function onReloadSignal() {
        if (reloadPending) return;
        if (typeof navigator !== 'undefined' && navigator.webdriver) return;
        reloadPending = true;
        let bar = document.getElementById('reload-all-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'reload-all-bar';
            bar.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:99999;' +
                'background:#2a1f12;color:#ffe6b0;border:1px solid #c9a24a;border-radius:8px;' +
                'padding:10px 16px;font:600 .95rem/1.3 sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45);' +
                'max-width:calc(100vw - 32px);text-align:center;';
            document.body.appendChild(bar);
        }
        let left = Math.round(RELOAD_DELAY_MS / 1000);
        const tick = () => {
            bar.textContent = '🔄 È uscito un aggiornamento del gioco: la pagina si ricarica fra ' + left + ' s…';
            if (left <= 0) { location.reload(); return; }
            left--;
            setTimeout(tick, 1000);
        };
        tick();
    }
    (function wireReloadAll() {
        const b = document.getElementById('reload-all-btn');
        if (!b) return;
        b.addEventListener('click', () => {
            if (!isAdminMode) return;
            if (typeof MultiplayerSync === 'undefined' || !MultiplayerSync.isConfigured) {
                showPieceNotice('Aggiorna tutti funziona solo online: in locale non c\'è nessuno da ricaricare.');
                return;
            }
            askConfirm({
                title: 'Ricaricare la pagina a tutti?',
                text: 'Ogni pagina aperta del gioco (plance dei giocatori e altri editor) si ricarica fra ' +
                    Math.round(RELOAD_DELAY_MS / 1000) + ' secondi e prende il codice nuovo. Le mosse sono già ' +
                    'salvate. Funziona sulle pagine aperte DOPO il deploy che ha introdotto questo bottone; ' +
                    'il motore in cloud va riavviato a parte.',
                ok: '🔄 Aggiorna tutti', tone: 'calm'
            }, () => {
                MultiplayerSync.requestReloadAll().then(ok => {
                    showPieceNotice(ok ? 'Richiesta inviata: le pagine aperte si stanno ricaricando.'
                        : 'Invio non riuscito: controlla la connessione e riprova.');
                });
            });
        });
    })();

    // Aggancio dei tre bottoni d'intervento (l'HTML sta in index.html).
    (function wireInterventionButtons() {
        const b = document.getElementById('intervene-btn');
        const a = document.getElementById('intervene-apply-btn');
        const c = document.getElementById('intervene-cancel-btn');
        if (b) b.addEventListener('click', () => { if (isAdminMode) beginIntervention(); });
        if (a) a.addEventListener('click', () => { if (isAdminMode) commitIntervention(); });
        if (c) c.addEventListener('click', () => { if (isAdminMode) cancelIntervention(); });
    })();

    // --- BACKUP / RIPRISTINO PER TURNO (§salvataggi robusti) ---
    // Riempie il menu coi turni salvati su Firestore. Non gira da solo a ogni
    // refresh (una lettura di rete): solo alla comparsa del pannello e sul bottone ↻.
    function refreshRestorePanel() {
        const sel = document.getElementById('restore-select');
        const info = document.getElementById('restore-info');
        if (!sel || !window.Risiko || !window.Risiko.listBackups) return;
        if (info) info.textContent = 'Backup per turno: lettura…';
        window.Risiko.listBackups().then(list => {
            sel.innerHTML = '';
            if (!list.length) {
                if (info) info.textContent = 'Backup per turno: nessuno ancora (si creano a ogni nuovo turno).';
                return;
            }
            list.forEach(b => {
                const opt = document.createElement('option');
                opt.value = String(b.turn);
                const anno = (window.Chronicle && Chronicle.yearOfTurn) ? (' — ' + Chronicle.yearOfTurn(b.turn)) : '';
                opt.textContent = 'Inizio turno ' + b.turn + anno;
                sel.appendChild(opt);
            });
            if (info) info.textContent = list.length + ' turni salvati (il più recente in alto).';
        });
    }

    (function wireRestoreButtons() {
        const refresh = document.getElementById('restore-refresh-btn');
        const apply = document.getElementById('restore-apply-btn');
        const sel = document.getElementById('restore-select');
        if (refresh) refresh.addEventListener('click', () => { if (isAdminMode) refreshRestorePanel(); });
        if (apply) apply.addEventListener('click', () => {
            if (!isAdminMode || !sel || !sel.value) return;
            const turn = Number(sel.value);
            askConfirm({
                title: 'Ricaricare dal turno ' + turn + '?',
                text: 'La partita torna allo stato di INIZIO turno ' + turn + ' per tutti i giocatori. '
                    + 'Quello che è successo dopo va perso, e i backup dei turni successivi vengono cancellati. '
                    + 'Da usare solo per rimediare a un danno.',
                ok: '🕰 Ripristina',
                tone: 'danger'
            }, () => {
                window.Risiko.restoreTurn(turn).then(() => {
                    showPieceNotice('Partita ricaricata dall\'inizio del turno ' + turn + '.');
                    renderGameControls();
                    refreshRestorePanel();
                }).catch(err => showPieceNotice('Ripristino fallito: ' + (err && err.message || err)));
            });
        });
    })();

    // Quadro delle reclute in attesa: un rigo per regno in gioco, con le libere e
    // (fra parentesi) quelle obbligate in una provincia. A partita ferma sparisce.
    function renderReinforceBoard() {
        const box = document.getElementById('game-reinforce-board');
        if (!box) return;
        const inGioco = PLAYERS.filter(p => ordine.indexOf(p.id) >= 0);
        if (!inGioco.length) { box.innerHTML = ''; box.style.display = 'none'; return; }

        box.style.display = 'block';
        box.innerHTML = '<div class="reinforce-head">Reclute da schierare</div>' + inGioco.map(p => {
            const vincolate = Object.keys(p.recluteVincolate || {})
                .reduce((s, k) => s + (p.recluteVincolate[k] || 0), 0);
            const libere = p.recluteDaSchierare || 0;
            const tot = libere + vincolate;
            return '<div class="reinforce-row' + (p.id === turnoDi ? ' now' : '') + '">' +
                '<span class="kingdom-flag">' + ((typeof Flags !== 'undefined') ? Flags.markup(p.name, p.color) : '') + '</span>' +
                '<span class="reinforce-name">' + p.name + '</span>' +
                '<span class="reinforce-num' + (tot ? ' on' : '') + '">' + libere +
                (vincolate ? ' <em>+' + vincolate + '</em>' : '') + '</span>' +
                '</div>';
        }).join('') +
            '<div class="reinforce-note">libere <em>+ obbligatorie</em> (Capitale/Città/Fortezza)</div>';
    }

    if (startGameBtn) {
        startGameBtn.addEventListener('click', () => {
            if (!isAdminMode) return;
            // "🏁 Avvia partita" è il VIA vero (beginMatch): sorteggia l'ordine e
            // fa partire i turni. Se la partita è già stata preparata (un preset,
            // ordine pieno) non tocca l'economia; se invece la mappa è dipinta a
            // mano e basta, beginMatch prepara al volo. Da qui in poi si muovono i
            // bot.
            const preparata = (typeof ordine !== 'undefined' && ordine.length > 0) && (turnoDi === null || turnoDi === undefined);
            askConfirm({
                title: 'Avviare la partita?',
                text: preparata
                    ? 'I turni partono per tutti, in ordine casuale. Assicurati di aver inviato i link ai giocatori.'
                    : 'Ogni provincia posseduta torna a 5 soldati e ogni regno a 1000 monete con scorte azzerate, poi i turni partono in ordine casuale.',
                ok: '🏁 Avvia'
            }, () => {
                const r = GameActions.beginMatch();
                showPieceNotice(r.msg);
                renderGameControls();
                maybeDriveBots();   // lease-gated: guida uno solo (§multi-tab)
            });
        });
    }

    if (endTurnBtn) {
        endTurnBtn.addEventListener('click', () => {
            if (!isAdminMode) return;
            const r = GameActions.endTurn();
            showPieceNotice(r.msg);
            renderGameControls();
            maybeDriveBots();   // lease-gated: guida uno solo (§multi-tab)
        });
    }

    // --- EDITTO (admin) ---
    // Il pannello è solo un modulo da compilare: chi muta lo stato resta
    // GameActions.decree, come per ogni altra azione. Qui si riempiono le tendine
    // (regni, province, risorse), si mostrano i campi che servono all'editto
    // scelto e si passa tutto al motore.
    function renderDecreeControls() {
        const box = document.getElementById('decree-controls');
        if (!box) return;
        box.style.display = isAdminMode ? 'block' : 'none';
        if (!isAdminMode) return;

        const sel = document.getElementById('decree-player');
        if (sel) {
            const prima = sel.value;
            sel.innerHTML = '<option value="">— nessun regno (terra di nessuno) —</option>' +
                PLAYERS.map(p => '<option value="' + p.id + '">' + p.name + '</option>').join('');
            if (prima) sel.value = prima;
        }

        const res = document.getElementById('decree-res');
        if (res && !res.options.length) {
            res.innerHTML = GameRules.RES
                .map(k => '<option value="' + k + '">' + GameRules.RES_LABEL[k] + '</option>').join('');
        }

        // L'elenco delle province si costruisce una volta sola: la geografia non
        // cambia, e sono 628 <option>.
        const list = document.getElementById('decree-provinces');
        if (list && !list.options.length) {
            const svg = mapSvg();
            if (svg) {
                list.innerHTML = provincePaths(svg)
                    .map(p => '<option value="' + p.id + '">' + provinceLabel(p) + '</option>').join('');
            }
        }
        syncDecreeFields();
    }

    function syncDecreeFields() {
        const azione = (document.getElementById('decree-action') || {}).value;
        const show = (id, on) => {
            const el = document.getElementById(id);
            if (el) el.style.display = on ? '' : 'none';
        };
        show('decree-from', azione === 'truppe');
        show('decree-to', azione === 'truppe' || azione === 'provincia');
        show('decree-n', azione !== 'provincia');
        show('decree-res', azione === 'scorte');
        show('decree-mode', azione === 'truppe');
    }

    const decreeAction = document.getElementById('decree-action');
    if (decreeAction) decreeAction.addEventListener('change', syncDecreeFields);

    const decreeBtn = document.getElementById('decree-btn');
    if (decreeBtn) {
        decreeBtn.addEventListener('click', () => {
            if (!isAdminMode) return;
            const val = id => (document.getElementById(id) || {}).value;
            const playerId = val('decree-player');
            const azione = val('decree-action');
            // ORO e SCORTE a partita in corso NON toccano lo stato adesso: entrano
            // nella coda di "🔧 Intervieni sulla partita" e li applica il regista al
            // cambio turno, sommati allo stato di quel momento (GameActions.deferDecree
            // → queueDecree → applyAdminDiff). Online l'editor quasi mai è lo
            // scrittore del turno, e un cambio fatto adesso lo cancellerebbe il
            // primo snapshot. A partita non avviata si applicano subito, come prima.
            const gameLive = turnoDi !== null && turnoDi !== undefined;
            const differito = gameLive && (azione === 'oro' || azione === 'scorte');
            // TRUPPE e PROVINCIA restano immediate: online da non-scrittore del turno
            // non arrivano in partita. Si decide PRIMA di chiamare decree, perché il
            // suo saveAutoSave consuma l'handoff.
            const perso = !differito && MultiplayerSync.isConfigured && !adminIntervening && !shouldPushState();
            const r = GameActions.decree({
                azione,
                playerId: playerId === '' ? null : playerId,
                fromId: (val('decree-from') || '').trim() || null,
                toId: (val('decree-to') || '').trim() || null,
                n: parseInt(val('decree-n'), 10) || 0,
                risorsa: val('decree-res'),
                modo: val('decree-mode'),
                titolo: (val('decree-title') || '').trim(),
                testo: (val('decree-text') || '').trim(),
                differito
            });
            let msg = r.msg, ok = r.ok;
            if (r.ok && r.rinvio) {
                queueDecree(r.rinvio);
                msg += adminIntervening
                    ? ' Entra nell\'intervento in preparazione.'
                    : ' Sarà applicato al prossimo cambio turno.';
            } else if (r.ok && perso) {
                // Detto chiaro, invece di sparire al primo aggiornamento.
                ok = false;
                msg += ' ⚠ NON salvato online: non sei lo scrittore del turno e il prossimo ' +
                    'aggiornamento lo cancellerà. Per truppe e province usa "🔧 Intervieni ' +
                    'sulla partita".';
            }
            const out = document.getElementById('decree-result');
            if (out) {
                out.textContent = msg;
                out.style.color = ok ? '#8fc98f' : '#ff9d9d';
            }
            showPieceNotice(msg);
            if (r.ok) renderGameControls();
        });
    }

    // --- PARTITA CONTRO L'IA (admin) ---
    // Tre strade, e la differenza è tutta qui: la prima TIENE i regni disegnati
    // sulla mappa (è il modo normale di cominciare), la seconda li butta e ne
    // sorteggia di nuovi, la terza tiene la mappa ma NON dà nessun regno all'IA —
    // li muove tutti il giocatore (partita in solitaria, vedi finalize in
    // setup.js). "🏁 Avvia partita" resta quello di prima: azzera l'economia e
    // basta, senza IA.
    function avviaPartitaIA(mantieniMappa, tuttiUmani, umani) {
        if (!isAdminMode) return;
        if (!window.GameSetup) { showPieceNotice('setup.js non caricato.'); return; }
        if (!neighborsReady) {
            showPieceNotice('La mappa sta ancora calcolando i confini: riprova fra un istante.');
            return;
        }
        const neutrali = 'Le terre di nessuno partono con ' + GameRules.NEUTRAL_START +
            ' soldati (+' + GameRules.NEUTRAL_STEP + ' ogni ' + GameRules.NEUTRAL_EVERY +
            ' turni, fino a ' + GameRules.NEUTRAL_MAX + '). Asia e Africa sub-sahariana ' +
            'restano a ' + GameRules.NEUTRAL_START + ' fino al turno ' + (GameRules.ORIENT_FROM_TURN - 1) +
            ', poi ' + GameRules.ORIENT_GARRISON_FROM + '; dal turno 51 +' + GameRules.NEUTRAL_STEP + ' ogni ' +
            GameRules.NEUTRAL_EVERY + ' turni. Le Americhe restano a ' + GameRules.NEUTRAL_START +
            ' fino al 5º ciclo, poi ' + GameRules.FAR_GARRISON_LATE + ' dal 6º.';
        // La partita nasce in DUE TEMPI: qui si PREPARA soltanto (chi controlla
        // ogni regno, economia, link d'invito) e resta ferma; il via lo dà 🏁.
        const passo2 = ' La partita resta FERMA: puoi rifinire chi controlla ogni ' +
            'regno (menu sulla scheda), inviare i link 🔗 e infine premere 🏁 Avvia ' +
            'partita per far cominciare i turni.';
        // Numero di regni umani da sorteggiare (2+): partita mista, gli altri all'IA.
        const nUmani = (umani | 0) >= 2 ? (umani | 0) : 0;
        const opts = nUmani
            ? {
                title: 'Preparare la partita con ' + nUmani + ' regni tuoi?',
                text: nUmani + ' regni sulla mappa saranno tuoi (link distinti); ' +
                    'tutti gli altri li governa l\'IA. Mappa ed economia partono come nella ' +
                    'partita normale: nessun regno ha una Capitale, la prima cosa da fare al ' +
                    'turno 1 è costruirla (500 monete). ' + neutrali + passo2,
                ok: '🎭 Prepara'
            }
            : tuttiUmani
            ? {
                title: 'Preparare la partita coi regni tutti umani?',
                text: 'Nessuna IA: ogni regno è umano (un link ciascuno, o li giochi tu a ' +
                    'turno). Anche i regni che nascono da un evento (l\'Orda Mongola, i ' +
                    'Selgiuchidi, il Portogallo…) restano in mano all\'admin, non all\'IA. ' +
                    'Mappa ed economia partono come nella ' +
                    'partita normale: nessun regno ha una Capitale, la prima cosa da fare al ' +
                    'turno 1 è costruirla (500 monete). ' + neutrali + passo2,
                ok: '👥 Prepara'
            }
            : mantieniMappa
            ? {
                title: 'Preparare la partita coi regni sulla mappa?',
                text: 'I territori restano esattamente come li hai dipinti. Ogni regno torna a ' +
                    '1000 monete e 5 soldati per provincia, e il calendario riparte dal turno 1 ' +
                    '(1000 AD). Nessun regno parte con una Capitale: la prima cosa da fare al ' +
                    'turno 1 è costruirla (500 monete). Uno dei regni sarà tuo, gli altri li ' +
                    'governa l\'IA. ' + neutrali + passo2,
                ok: '⚔️ Prepara'
            }
            : {
                title: 'Sorteggiare una mappa nuova?',
                text: 'Attenzione: la mappa attuale viene sparecchiata — province, pedine, strade e ' +
                    'cronologia dei turni. I regni rinascono in ' + window.GameSetup.REGIONS.europa.nome +
                    ' con 3 province a testa, senza Capitale: la prima cosa da fare al turno 1 è ' +
                    'costruirla (500 monete). ' + neutrali + passo2,
                ok: '🎲 Sorteggia',
                tone: 'danger'
            };

        askConfirm(opts, () => {
            const res = window.GameSetup.newGame({
                mantieniMappa: !!mantieniMappa,
                tuttiUmani: !!tuttiUmani,
                umani: nUmani || undefined
            });
            showPieceNotice(res.msg);
            renderGameControls();
            renderNewGameResult(res);
            // Inquadra i regni in gioco: la partita si gioca lì, non serve il
            // planisfero intero.
            if (res.ok && mapView) {
                const ids = res.regni.reduce((a, r) => a.concat(r.province), []);
                if (ids.length) mapView.fitToProvinces(ids);
            }
            // NIENTE Bot.run qui: la partita è solo PREPARATA (turnoDi null), i
            // bot si muoveranno al 🏁 Avvia.
        });
    }

    const newGameBtn = document.getElementById('new-game-btn');
    if (newGameBtn) newGameBtn.addEventListener('click', () => avviaPartitaIA(true));

    const drawGameBtn = document.getElementById('draw-game-btn');
    if (drawGameBtn) drawGameBtn.addEventListener('click', () => avviaPartitaIA(false));

    const soloGameBtn = document.getElementById('solo-game-btn');
    if (soloGameBtn) soloGameBtn.addEventListener('click', () => avviaPartitaIA(true, true));

    const followTwoBtn = document.getElementById('follow-two-btn');
    if (followTwoBtn) followTwoBtn.addEventListener('click', () => avviaPartitaIA(true, false, 2));

    // Esito del sorteggio: chi sei, con che link entri nella tua plancia, e con
    // che testa giocano gli altri nove.
    function renderNewGameResult(res) {
        const box = document.getElementById('new-game-result');
        if (!box || !res || !res.ok) return;
        // I regni umani possono essere più d'uno (segui 2+ regni, gli altri IA).
        const umani = res.umani || (res.umano ? [res.umano] : []);
        const umanoIds = new Set(umani.map(p => p.id));
        const righe = res.regni.map(r => {
            const p = r.player;
            const bot = window.Bot ? window.Bot.strategyOf(p) : null;
            return '<div class="ng-row' + (umanoIds.has(p.id) ? ' me' : '') + '">' +
                '<span class="kingdom-flag">' + ((typeof Flags !== 'undefined') ? Flags.markup(p.name, p.color) : '') + '</span>' +
                '<span class="ng-name">' + p.name + '</span>' +
                '<span class="ng-kind">' + (bot ? bot.nome : '👤 tu') + '</span>' +
                '</div>';
        }).join('');
        // Con più regni tuoi (solitaria o partita mista) non c'è UN regno solo: la
        // plancia si apre senza codice d'invito (play.html liscio) e da lì segue il
        // turno di regno in regno. Aprirla col link di uno solo la incollerebbe a
        // quel regno anche dopo un ricaricamento (vedi resolvePlayer in player-board.js).
        const dir = location.href.split('?')[0].replace(/[^/]*$/, '');
        const unSoloUmano = umani.length === 1 ? umani[0] : null;
        const link = (umani.length !== 1) ? dir + 'play.html'
            : (unSoloUmano ? inviteUrlFor(unSoloUmano) : null);
        const testa = res.tuttiUmani
            ? 'Giochi tutti i ' + res.regni.length + ' regni'
            : umani.length >= 2
            ? 'Segui ' + umani.map(p => p.name).join(' e ')
            : (unSoloUmano ? 'Giochi ' + unSoloUmano.name : 'Nessun regno umano');
        box.innerHTML =
            '<div class="ng-head">' + testa + '</div>' +
            (link ? '<a class="ng-link" href="' + link + '">▶ Apri la plancia</a>' : '') +
            righe;
    }

    renderGameControls();

    function saveMap() {
        if (!isAdminMode) return;
        const svg = mapSvg();
        if (!svg) return;

        const saveData = {};
        svg.querySelectorAll('path').forEach(p => {
            const owner = p.getAttribute('data-owner');
            if (owner) saveData[p.id] = owner;
        });

        const jsonStr = JSON.stringify({
            turn: currentTurn,
            players: PLAYERS,
            history: TURN_HISTORY,
            provinces: saveData,
            resources: collectResources(svg),
            religions: collectReligions(svg),
            pieces: collectPieces(svg),
            roads: collectRoads()
        }, null, 2);
        const blob = new Blob([jsonStr], { type: "application/json" });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = "map_save.json";
        a.click();
        URL.revokeObjectURL(url);
    }

    function loadMap(event) {
        if (!isAdminMode) return;
        const file = event.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = function (e) {
            try {
                const data = JSON.parse(e.target.result);
                if (data.players) {
                    mergePlayerData(data.players);
                    initPalette();
                }
                TURN_HISTORY = data.history || {};

                if (data.turn !== undefined) {
                    currentTurn = data.turn;
                    updateTurnUI();
                    if (data.history && data.history[currentTurn]) {
                        internalApplyMapData(data.history[currentTurn]);
                    } else {
                        internalApplyMapData(data.provinces || data);
                    }
                } else {
                    internalApplyMapData(data.provinces || data);
                    saveCurrentTurnToHistory();
                }

                if ('resources' in data) applyResourceState(data.resources || {});
                if ('religions' in data) applyReligionState(data.religions || {});
                if ('pieces' in data) applyPieceState(data.pieces || {});
                if ('roads' in data) applyRoadState(data.roads || []);
                renderPlayerTabs();
                saveAutoSave();
                alert("Mappa caricata.");
            } catch (err) {
                alert("Errore caricamento: " + err.message);
            }
            document.getElementById('file-input').value = '';
        };
        reader.readAsText(file);
    }

    // --- AUTO SAVE / PERSISTENCE ---
    // Costruisce lo snapshot completo dello stato (stessa forma che legge
    // applyCloudState). Estratto da saveAutoSave perché serve anche a catturare la
    // base/l'esito di un intervento admin (vedi beginIntervention/commitIntervention).
    function buildSnapshot() {
        const svg = mapSvg();
        if (!svg) return null;
        saveCurrentTurnToHistory();
        return {
            turn: currentTurn,
            players: PLAYERS,
            history: TURN_HISTORY,
            resources: collectResources(svg),
            religions: collectReligions(svg),
            pieces: collectPieces(svg),
            roads: collectRoads(),
            turnoDi: turnoDi,
            ordine: ordine,
            primoDelGiro: primoDelGiro,
            // OROLOGIO MONOTÒNO DEL GIRO (regola dell'utente: "una volta che il turno
            // passa da 1 a 2 non si deve ASSOLUTAMENTE tornare indietro"). Cresce di 1
            // a ogni passaggio di turno (setTurnState); il guard di scrittura in
            // sync.js rifiuta un push non-forzato che lo farebbe ARRETRARE. È più fine
            // del backstop sul `turn` (decennio): stessa decade, ma posizione nel giro
            // precedente = stato di un driver in ritardo → scartato. Ferma il rimbalzo
            // 1→2→1→2 fra due bot guidati da due sessioni, e con esso il ri-conteggio
            // del giro (reclute doppie).
            turnProgress: turnProgress,
            eventi: eventi,
            senzaIA: senzaIA,
            solo: solo,
            // Intervento admin in attesa del prossimo cambio turno (vedi
            // commitIntervention). Viaggia nello stato — anche in PASS-THROUGH sui
            // client non-admin — così un reload non lo perde e una mossa altrui non
            // lo cancella. Solo l'admin lo APPLICA (guardia in applyCloudState).
            pendingDiff: pendingDiff,
            pendingBaseTurnoDi: pendingBaseTurnoDi
        };
    }

    // Force one-shot per la prossima scrittura condivisa: la alzano SOLO le azioni
    // che regrediscono il calendario di proposito (partita nuova, ripristino di un
    // backup). Una scrittura di gioco normale non la alza, così la guardia di
    // sync.js può rifiutare uno stato arretrato senza bloccare i reset voluti.
    let forcePushOnce = false;

    // Il regno "mio" quando la pagina è aperta col codice d'invito (?p=CODICE):
    // quella plancia comanda QUEL regno e nessun altro. null altrimenti (editor,
    // mappa generale, solitaria).
    function myPinnedPlayerId() {
        try {
            const code = new URLSearchParams(location.search).get('p');
            if (!code) return null;
            const p = PLAYERS.find(x => x.invite === code);
            return p ? p.id : null;
        } catch (e) { return null; }
    }

    // SESSIONE "SOLO INTERVENTO" (URL ?nodrive=1, regola dell'utente): l'admin apre
    // un editor così per cambiare i controlli dei regni e giocare A MANO i regni
    // messi su "Admin" (Mongoli, Cinesi…), MA questa scheda NON deve pilotare i bot
    // — quello lo fa il MOTORE headless (driver/). Così il motore resta l'unico
    // driver dei bot e non c'è competizione col tab interattivo dell'admin (era la
    // causa dello scavallamento). `function` (hoistata) perché la chiama
    // maybeDriveBots, definita più in alto.
    function isNoDrive() {
        try { return new URLSearchParams(location.search).get('nodrive') !== null; }
        catch (e) { return false; }
    }

    // CHI ha il diritto di SCRIVERE lo stato condiviso adesso. Le mosse sono già
    // turn-gated (requireTurn in game-actions), ma il SALVATAGGIO verso Firestore
    // no: senza questa guardia un browser che osserva (editor / mappa generale)
    // può sovrascrivere la mossa in corso di un altro, e siccome dentro un decennio
    // `turn` non cambia, la guardia anti-regressione di sync.js non lo intercetta.
    // Era la causa del reset a "turno 1 senza conquiste". Regola: si scrive solo
    // se questo browser è il legittimo attore del turno corrente.
    // Campi di REGIA di un regno (e-mail, auto-turno): saveAutoSave li manda online
    // solo se questo browser è lo scrittore del turno, e l'editor dell'admin di norma
    // non lo è (gioca un altro). Il ritocco mirato li scrive comunque, senza
    // sovrascrivere la mossa in corso (MultiplayerSync.patchPlayer). Non durante un
    // intervento: lì i ritocchi aspettano il commit come tutto il resto.
    // Coda del messaggio quando una scrittura di regia fallisce: con la quota di
    // Firestore finita "riprova" è un invito a sbattere contro il muro, quindi si
    // dice cosa succede e quando passa (reset delle 9:00 ora italiana).
    function retryHint() {
        if (MultiplayerSync.quotaExhausted && MultiplayerSync.quotaExhausted()) {
            return 'la quota giornaliera di Firestore è esaurita, riprova dopo le 9:00.';
        }
        return 'riprova.';
    }

    function patchPlayerOnline(p, fields, label) {
        if (!MultiplayerSync.isConfigured || adminIntervening) return;
        MultiplayerSync.patchPlayer(p.id, fields).then(ok => {
            showPieceNotice(label + (ok ? ': salvata online.' : ': NON salvata online: ' + retryHint()));
        });
    }

    function shouldPushState() {
        if (!MultiplayerSync.isConfigured) return true;   // locale: nessun conflitto
        if (forcePushOnce) return true;                    // reset/intervento voluto
        // Autore del turno CORRENTE: il caso normale (le mosse dentro il proprio turno).
        if (canWriteForTurn(turnoDi)) return true;
        // FINE TURNO: la transizione la scrive l'attore USCENTE, anche se il turno
        // entra a un altro browser. Senza, chi chiude il proprio turno passando a un
        // giocatore "preso" da un altro tab non riuscirebbe a propagare l'avanzamento
        // — era il bug "le schede non parlano tra loro". Vale una volta (vedi
        // saveAutoSave, che azzera hasHandoff dopo aver valutato il push).
        if (hasHandoff && canWriteForTurn(handoffFrom)) return true;
        return false;
    }

    // Questo browser è il legittimo scrittore per il turno del giocatore `who`?
    function canWriteForTurn(who) {
        // Nessuna partita in corso: fase di setup della mappa nell'editor (solo admin).
        if (who === null || who === undefined) return isAdminMode;
        const cur = PLAYERS.find(p => p.id === who);
        if (!cur) return isAdminMode;
        // Turno di un BOT: lo scrive SOLO la sessione che tiene il lease del driver
        // (botLeaseHeld), non un admin qualunque. Con più tab admin aperti (editor +
        // mappa generale) tutti erano "admin" e scrivevano lo stato del bot: le mosse
        // del vero driver venivano rifiutate dal guard di progressione ("salvataggio
        // annullato") e il bot passava il turno SENZA che le sue azioni si salvassero
        // — "i bot non progrediscono". Il lease è già l'unico che fa girare Bot.run;
        // qui lo si rende anche l'unico che ne PERSISTE le mosse. (In locale non si
        // arriva mai qui: shouldPushState torna true a monte.)
        if (window.Bot && window.Bot.isBot(cur)) return isAdminMode && botLeaseHeld;
        // Turno di un UMANO: scrive solo il browser che comanda QUEL regno.
        const pin = myPinnedPlayerId();
        if (pin !== null) return pin === cur.id;           // la plancia col suo codice
        // Sessione non vincolata (editor / mappa generale / solitaria): si scrive
        // per un regno umano solo se NESSUNO l'ha "preso" col proprio link (vedi
        // presenza). Così la solitaria avanza, ma un admin che sbircia una partita
        // fra umani non tocca il regno di chi è al tavolo.
        return !(cur.invite && presenceMap[cur.invite]);
    }

    function saveAutoSave() {
        const stateSnapshot = buildSnapshot();
        if (!stateSnapshot) return;
        // La copia LOCALE non deve mai fermare quella ONLINE: un telefono con la
        // memoria del sito piena (o in navigazione privata) lanciava qui
        // QuotaExceededError e la mossa non partiva per Firestore.
        try {
            localStorage.setItem(autosaveKey(), JSON.stringify(stateSnapshot));
            if (soloActive()) window.SoloMode.writeMeta(stateSnapshot);
        } catch (e) {
            console.warn('Autosave locale non riuscito (si salva comunque online):', e && e.name);
            // In single player il dispositivo è l'UNICO salvataggio: va detto.
            if (soloActive()) showPieceNotice('Salvataggio non riuscito: la memoria del browser è piena.');
        }
        // Mentre l'admin sta preparando un intervento (vedi beginIntervention) le
        // sue modifiche NON devono uscire: restano locali finché non le committa,
        // e verranno applicate al cambio turno sopra lo stato aggiornato.
        // shouldPushState() impedisce a un osservatore di sovrascrivere la partita.
        if (!adminIntervening && shouldPushState()) {
            // Al documento condiviso (games/main) NON serve lo storico completo:
            // TURN_HISTORY cresce di una mappa-proprietari a ogni turno
            // (saveCurrentTurnToHistory), e spedirlo tutto gonfiava la sync a OGNI
            // mossa — upload per chi guida, download per OGNI client a ogni snapshot,
            // sempre più pesante col passare della partita e peggio da telefono. I
            // proprietari del turno CORRENTE bastano a ogni ricevente (loadTurnFromHistory
            // legge TURN_HISTORY[currentTurn]); lo storico intero resta in locale per
            // l'autosave, l'archivio e i backup per-turno (collezione Firestore a parte).
            const curr = stateSnapshot.turn;
            const forPush = Object.assign({}, stateSnapshot, {
                history: { [curr]: (TURN_HISTORY[curr] || {}) }
            });
            // Il PASSAGGIO DI TURNO parte subito, senza i 600 ms di attesa: chi chiude
            // il turno da telefono e lo blocca un attimo dopo non deve perderlo.
            MultiplayerSync.pushState(forPush, { force: forcePushOnce, now: hasHandoff });
        }
        forcePushOnce = false;
        // La transizione di fine turno (se c'era) è stata valutata: one-shot consumato,
        // così non autorizza per sbaglio un push successivo estraneo al passaggio.
        hasHandoff = false; handoffFrom = null;
    }

    // Single player (js/solo.js): ogni slot ha la sua chiave, separata da quella
    // dell'editor e delle prove locali. `function`: hoistate, le chiama initMap.
    function soloActive() { return !!(window.SoloMode && window.SoloMode.active); }
    function autosaveKey() { return soloActive() ? window.SoloMode.saveKey() : 'antigravity_map_save'; }

    function loadAutoSave() {
        // Partita nuova in single player: si parte dalla mappa pulita, la
        // prepara solo.js (gli avanzi dello slot non devono rientrare).
        const json = (soloActive() && window.SoloMode.nuova) ? null : localStorage.getItem(autosaveKey());
        if (!json) {
            internalApplyMapData(INITIAL_MAP_DATA);
            updateTurnUI();
            return;
        }

        try {
            applySnapshot(JSON.parse(json));
            refreshMapDisplay();   // applySnapshot non ridipinge più a metà strada
        } catch (e) {
            console.error("Failed to load auto-save", e);
        }
    }

    // Applica uno snapshot (stessa forma di buildSnapshot) allo stato vivo.
    // Estratto da loadAutoSave perché serve anche a CARICARE una partita
    // dall'archivio locale (js/save-slots.js): un caricamento da slot deve
    // passare esattamente per lo stesso percorso dell'autosave, o le due strade
    // potrebbero divergere. NON ridisegna né salva: se ne occupa il chiamante.
    function applySnapshot(data) {
        if (!data) return false;
        if (data.players) {
            mergePlayerData(data.players);
            initPalette();
        }
        if (data.history) TURN_HISTORY = data.history;

        if (data.turn !== undefined) {
            currentTurn = data.turn;
            updateTurnUI();
            deferMapRefresh = true;
            try { loadTurnFromHistory(); } finally { deferMapRefresh = false; }
        } else if (data.provinces) {
            internalApplyMapData(data.provinces);
        }
        if ('resources' in data) applyResourceState(data.resources || {});
        if ('religions' in data) applyReligionState(data.religions || {});
        if ('pieces' in data) applyPieceState(data.pieces || {});
        if ('roads' in data) applyRoadState(data.roads || []);
        applyTurnState(data);
        renderPlayerTabs();
        return true;
    }

    // Lo stato salvato e' autoritativo sull'elenco giocatori: cosi' aggiunte E rimozioni
    // (anche dei giocatori di default) vengono rispettate al ricaricamento.
    function mergePlayerData(savedPlayers) {
        if (!savedPlayers || !Array.isArray(savedPlayers) || !savedPlayers.length) return;
        // Copia integrale del record: tesoro, scorte, prestigio, serbatoio reclute e
        // codice d'invito devono sopravvivere al ricaricamento. Prima si teneva solo
        // id/nome/colore e a ogni reload il regno tornava povero.
        PLAYERS = savedPlayers.map(p => normalizePlayer(Object.assign({}, p)));
        // Ogni snapshot (autosave o Firestore) si ripulisce dai patti orfani, così
        // il foglio 🕊 e il cursore d'attacco leggono lo stesso stato — vedi
        // reconcilePacts. Il documento Firestore è atomico, quindi qui non esistono
        // mezzi-patti transitori da sync: un orfano è sempre un vero residuo.
        reconcilePacts(PLAYERS);
    }

    // Stato di turno dal documento salvato (vale sia per localStorage sia per Firestore).
    function applyTurnState(data) {
        turnoDi = (data && data.turnoDi !== undefined) ? data.turnoDi : null;
        ordine = (data && Array.isArray(data.ordine)) ? data.ordine.slice() : [];
        primoDelGiro = (data && typeof data.primoDelGiro === 'number') ? data.primoDelGiro : 0;
        // Orologio monotòno del giro: si adotta il valore autorevole dello stato
        // ricevuto (assente = stato vecchio → 0). Da qui il prossimo passaggio di
        // turno LOCALE incrementa sopra questo numero, così ogni sessione concorda.
        turnProgress = (data && typeof data.turnProgress === 'number') ? data.turnProgress : 0;
        eventi = (data && data.eventi && Array.isArray(data.eventi.attivi) && Array.isArray(data.eventi.fatti))
            ? data.eventi : { attivi: [], fatti: [] };
        // Il flag senza-IA viaggia nello stato: un reload o un client che riceve lo
        // snapshot deve sapere che questa partita non ha bot. Assente = stato vecchio
        // (partita con IA) → false.
        senzaIA = !!(data && data.senzaIA);
        solo = (data && data.solo && typeof data.solo === 'object') ? data.solo : null;
        // Intervento admin in attesa: si ADOTTA dallo stato solo se il campo c'è
        // (assente = stato vecchio → si tiene quello in memoria, non lo si cancella).
        // Presente e null = già applicato altrove → si azzera. La APPLICAZIONE resta
        // dell'admin (guardia in applyCloudState); gli altri lo trasportano soltanto.
        // Online il canale autorevole è quello dell'intervento (onRemoteIntervention):
        // lo stato del motore porta pendingDiff:null e lo cancellerebbe.
        if (data && 'pendingDiff' in data && !MultiplayerSync.isConfigured) {
            pendingDiff = data.pendingDiff || null;
            pendingBaseTurnoDi = (data.pendingBaseTurnoDi !== undefined) ? data.pendingBaseTurnoDi : null;
        }
        // DIFF ORFANO: online il canale è l'unica fonte, ma se lo stato porta un
        // pendingDiff che il canale non ha (canale svuotato prima dell'applicazione)
        // nessuno lo applicherebbe mai. Il regista lo adotta; l'impronta evita di
        // riapplicare un diff già applicato da questa sessione.
        else if (data && data.pendingDiff && !pendingDiff && MultiplayerSync.isConfigured
                 && isInterventionApplier() && !appliedDiffPrints.has(JSON.stringify(data.pendingDiff))) {
            pendingDiff = data.pendingDiff;
            pendingBaseTurnoDi = (data.pendingBaseTurnoDi !== undefined) ? data.pendingBaseTurnoDi : null;
            pendingId = null;
        }
    }

    // --- MAP DISPLAY ---
    // Two modes:
    //   - Main view (selectedTabPlayerId === null): show real owner colors for every province.
    //   - Focus view (a player tab is active): show real owner colors for that player's provinces
    //     and their direct neighbors; every other province is "fogged" (dark, non-interactive).
    // Indice dei marker per provincia, in UNA passata. Prima si cercavano con
    // querySelectorAll dentro il ciclo, cioè due query su tutto l'SVG per ognuna
    // delle 628 province: 1256 query a refresh, ~1 secondo misurato. E il refresh
    // gira dopo OGNI azione — anche dopo ogni singola mossa dei bot, che era il
    // motivo per cui la partita "laggava" a guardarli giocare.
    function markerIndex(svg) {
        const res = new Map(), pieces = new Map();
        svg.querySelectorAll('.resource-marker').forEach(m => {
            const k = m.getAttribute('data-prov'); if (k) res.set(k, m);
        });
        svg.querySelectorAll('.piece-marker').forEach(m => {
            const k = m.getAttribute('data-prov'); if (!k) return;
            let arr = pieces.get(k); if (!arr) { arr = []; pieces.set(k, arr); }
            arr.push(m);
        });
        return { res, pieces };
    }

    // LA CAPITALE SI VEDE DAL COLORE (regola dell'utente, 2026-10-14): la sua
    // provincia prende un tono più INTENSO dello stesso colore del regno — più
    // saturo e un po' più scuro (HSL: saturazione ×1,2 +5%, luce ×0,84). Non si
    // mescola col nero: il giallo diventerebbe oliva e il verde smorto.
    // Solo nella vista per proprietario e solo dove le pedine si vedono: in
    // nebbia leggera (§9.2) la Capitale è nascosta, e il tono la svelerebbe.
    // Memoizzato per colore (refreshMapDisplay gira dopo ogni azione), sulla
    // funzione stessa e non in una const: initMap ridisegna prima che una const
    // dichiarata qui sotto esca dalla zona morta (vedi CLAUDE.md, alias di funzione).
    function capitalTone(hex) {
        const cache = capitalTone.cache || (capitalTone.cache = new Map());
        let out = cache.get(hex);
        if (out) return out;
        out = hex;
        const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
        if (m) {
            const n = parseInt(m[1], 16);
            const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
            const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
            let h = 0, s = 0, l = (mx + mn) / 2;
            if (mx !== mn) {
                const d = mx - mn;
                s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
                h = (mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
            }
            s = Math.min(1, s * 1.2 + 0.05);
            l = l * 0.84;
            const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
            const ch = t => {
                t = (t + 1) % 1;
                const v = t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
                return Math.round(v * 255).toString(16).padStart(2, '0');
            };
            out = '#' + ch(h + 1 / 3) + ch(h) + ch(h - 1 / 3);
        }
        cache.set(hex, out);
        return out;
    }

    // La provincia ospita la Capitale DEL SUO PROPRIETARIO (una Capitale nemica
    // appena presa e non ancora declassata non conta: stesso criterio per colore
    // di getCapitalPathFor). Il filtro sulla stringa evita piecesOf su 628 path.
    function isCapitalOf(path, ownerColor) {
        if ((path.getAttribute('data-pieces') || '').indexOf('capitale') < 0) return false;
        return pieceColorOf(path) === ownerColor;
    }

    function refreshMapDisplay() {
        const svg = mapSvg();
        if (!svg) return;

        const focus = PLAYERS.find(p => p.id === selectedTabPlayerId);
        const seen = focus ? computeVisibleProvinces(focus.name) : null;
        // BLACKOUT di caricamento (plancia): finché `boot` non ha stabilito il
        // focus iniziale (vedi focusEverSet), si fa buio invece di rivelare tutta
        // la mappa — o la nebbia di guerra lascerebbe intravedere tutti i regni
        // per i secondi d'attesa del codice d'invito/stato cloud.
        const blackout = BOARD_MODE && !focus && !focusEverSet;
        // `visible` = si vede la provincia (piena o in nebbia leggera).
        // `hazed`   = si vede la provincia ma NON le sue pedine (§9.2).
        const visible = seen ? new Set([...seen.visible, ...seen.haze]) : (blackout ? new Set() : null);
        const hazed = seen ? seen.haze : null;
        // Dove stanno i nostri uomini (§9.3): un segno sulla provincia, non un
        // grado di visibilità — quel che la spia mostra è già in `hazed`.
        const spied = seen ? seen.spie : null;

        visibleSet = visible;   // memorizzato per Risiko.isVisible (nebbia, §fog)
        hazedSet = hazed;       // memorizzato per Risiko.isHazed (nebbia leggera)

        const { res, pieces } = markerIndex(svg);
        // Colore per proprietario, una volta sola invece di un find per provincia.
        const colorOf = new Map(PLAYERS.map(p => [p.name, p.color]));

        // Solo le province vere: l'alone costiero (map-decor.js) è un clone
        // filtrato, il suo `fill` non si vede e ridipingerlo raddoppiava il lavoro.
        const faithView = mapPaintMode === 'fede' && typeof Religions !== 'undefined';
        const terrainView = mapPaintMode === 'terreno' && typeof Terrain !== 'undefined';
        provincePaths(svg).forEach(path => {
            const owner = path.getAttribute('data-owner');
            const isVisible = !visible || visible.has(path.id);

            // Vista per fede: la provincia prende la tinta della sua religione;
            // le terre senza fede assegnata e quelle in nebbia restano al neutro.
            // Vista per terreno: la tinta dice se lì il numero conta o no (§9).
            // Nebbia leggera: la provincia si vede (colore del proprietario), le
            // sue pedine no — dal mare si riconosce la bandiera, non la guarnigione.
            const isHazed = !!(hazed && hazed.has(path.id));
            const ownerColor = colorOf.get(owner);
            const color = !isVisible
                ? FOG_FILL
                : (terrainView
                    ? Terrain.color(terrainKeyOf(path))
                    : faithView
                    ? (religionKeyOf(path) ? Religions.color(religionKeyOf(path)) : NEUTRAL_FILL)
                    : !ownerColor
                    ? NEUTRAL_FILL
                    : (!isHazed && isCapitalOf(path, ownerColor))
                    ? capitalTone(ownerColor)
                    : ownerColor);
            // Path SVG "fill=" attribute takes precedence over CSS in some browsers,
            // so we drive both the attribute and the inline style to stay consistent.
            path.setAttribute('fill', color);
            path.style.fill = color;
            path.classList.toggle('fog', !isVisible);
            path.classList.toggle('haze', isHazed);
            path.classList.toggle('spied', !!(spied && spied.has(path.id)));

            // L'icona-risorsa segue la visibilita' della sua provincia (sparisce in nebbia).
            const marker = res.get(path.id);
            if (marker) marker.style.display = isVisible ? '' : 'none';

            // Le figure usano il colore-esercito memorizzato (fallback proprietario/
            // neutro) e seguono la nebbia per la visibilita'.
            const lista = pieces.get(path.id);
            if (lista) {
                const pcColor = pieceColorOf(path);
                lista.forEach(m => {
                    m.style.color = pcColor;
                    m.style.display = (isVisible && !isHazed) ? '' : 'none';
                });
            }
        });

        // Le strade spariscono se anche una sola delle due province e' in nebbia.
        svg.querySelectorAll('.road-marker').forEach(m => {
            const key = m.getAttribute('data-road'); if (!key) return;
            const parts = key.split('|');
            const vis = !visible || (visible.has(parts[0]) && visible.has(parts[1]));
            m.style.display = vis ? '' : 'none';
        });

        // I Velieri in rotta lunga (§9.2) stanno in mare aperto: si ridisegnano a
        // ogni refresh perché la loro posizione cambia di turno in turno e non
        // vivono su un path (niente marker persistente da limitare a mostrare).
        renderExpeditions(svg);
        // I corpi di spedizione (§Diplomazia) stanno su suolo altrui, non in
        // data-pieces: anch'essi si ridisegnano a ogni refresh, col colore del
        // mittente e la coccarda, rispettando la nebbia del focus.
        renderCorps(svg, focus, visible, hazed);
        // Le strutture DORMIENTI (manutenzione non pagata): un 💤 sulla
        // provincia, con le stesse regole di nebbia dei corpi.
        renderDormant(svg, focus, visible, hazed);
        // I corridoi delle rotte commerciali (§7): visibili a tutti, in nebbia
        // solo dove si vede la provincia.
        renderTradeRoutes(svg, focus, visible);

        renderPopularityPanel();
        renderGameControls();
        renderDecreeControls();
        notifyBoard();
    }

    // Aggancio della plancia giocatore: si ridisegna quando cambia qualcosa del regno.
    function notifyBoard() {
        if (window.Risiko && typeof window.Risiko.onRefresh === 'function') {
            window.Risiko.onRefresh();
        }
    }

    // Due gradi di visibilità (§9.2):
    //   visible → si vede tutto, pedine comprese;
    //   haze    → NEBBIA LEGGERA: quel che raggiunge una nostra nave, o dove
    //             guarda una nostra spia (§9.3). Si vede di chi è la provincia
    //             (o che è neutrale) ma NON quanti uomini ci sono. È quel che si
    //             scorge dal mare: bandiera sì, guarnigione no.
    // `spie` è solo il POSTO dove stanno i nostri uomini: serve a disegnarcelo
    // sopra un segno, non aggiunge visibilità (è già dentro haze).
    function computeVisibleProvinces(playerName) {
        const svg = mapSvg();
        const visible = new Set(), haze = new Set(), spie = new Set();
        if (!svg) return { visible, haze, spie };
        svg.querySelectorAll(`path[data-owner="${playerName}"]`).forEach(path => {
            visible.add(path.id);
            // Nebbia di default: si vedono le province confinanti via TERRA...
            const neigh = NEIGHBORS_LAND[path.id];
            if (neigh) neigh.forEach(id => visible.add(id));
            // ...e, appena si costruisce una nave, tutto quel che quella nave
            // raggiunge via mare — ma solo in nebbia leggera.
            if (typeof SeaRoutes === 'undefined' || !SeaRoutes.isReady(svg)) return;
            SHIP_TYPES.forEach(tipo => {
                if (!countPiece(path, tipo)) return;
                const r = SeaRoutes.rangeOf(tipo);
                if (r > 0) SeaRoutes.reachCached(svg, path.id, r).forEach(id => haze.add(id));
            });
        });

        // SPIE (§9.3): la provincia dove sta l'uomo e le sue limitrofe. Stesso
        // grado di nebbia della nave, e per la stessa ragione: riconosce le
        // bandiere (e le risorse), non conta le guarnigioni.
        // Si guardano SOLO le spie di questo regno, ed è la regola dell'utente:
        // una spia nemica sul proprio suolo non si vede e non si può scoprire.
        // Da qui esce anche il set `spie`, quindi il segno sulla mappa lo vede
        // solo chi l'ha pagata — e in vista generale (nessun focus) nessuno.
        const me = PLAYERS.find(p => p.name === playerName);
        if (me && typeof Spies !== 'undefined') {
            Spies.active(me.spie, currentTurn).forEach(s => {
                spie.add(s.prov);
                Spies.watch(s.prov, id => NEIGHBORS_LAND[id]).forEach(id => haze.add(id));
            });
        }

        // ROTTE NAVALI: chi ha COMPRATO vede per 3 turni approdi e sponde lungo
        // il viaggio della merce, come con una spia (bandiere, non guarnigioni).
        if (me && me.rottaVisione && typeof NavalRoutes !== 'undefined') {
            NavalRoutes.vision(me.rottaVisione, currentTurn).forEach(id => haze.add(id));
        }

        // SPEDIZIONI OLTREMARE (§9.2): un Veliero in rotta lunga avvista, dalla sua
        // posizione in mare aperto, tutte le coste entro la sua portata — stessa
        // nebbia leggera della nave ancorata (bandiere, non guarnigioni).
        if (me && Array.isArray(me.spedizioni) && me.spedizioni.length &&
            typeof SeaRoutes !== 'undefined' && SeaRoutes.isReady(svg)) {
            const r = SeaRoutes.rangeOf('vascello');
            me.spedizioni.forEach(exp => {
                // Appena salpata: vede da tutta la costa di partenza, non dall'approdo.
                (exp.da ? SeaRoutes.reachCached(svg, exp.da, r)
                    : SeaRoutes.reachFromPointCached(svg, exp.x, exp.y, r)).forEach(id => haze.add(id));
            });
        }

        // VISIONE CONDIVISA (§Diplomazia): con un patto di 'vista' (o
        // un'alleanza, che la comprende) si vede il territorio del partner come
        // il proprio, truppe comprese — è il senso del patto. Si aggiunge in
        // piena visibilità, non in nebbia leggera: un alleato non ti nasconde le
        // guarnigioni. I bot non hanno nebbia, ma la relazione vale comunque.
        if (me && typeof Diplomacy !== 'undefined') {
            PLAYERS.forEach(other => {
                if (other === me || !Diplomacy.sharesVision(me, other)) return;
                svg.querySelectorAll(`path[data-owner="${other.name}"]`).forEach(path => {
                    visible.add(path.id);
                });
            });

            // VISTA DEL FRONTE CONDIVISO (§Diplomazia): quando un alleato ti APRE
            // un fronte con un nemico (mostra fronte), condividere il fronte vuol
            // dire condividere la VISTA del fronte — vedi in pieno le province di
            // quel nemico che toccano la linea aperta. È ciò che ti serve poi per
            // scegliere dove mandare il corpo di spedizione.
            PLAYERS.forEach(ally => {
                if (ally === me || !Diplomacy.allowsReinforce(me, ally)) return;
                const nemici = (ally.frontiMostrati || [])
                    .filter(f => String(f.a) === String(me.id))
                    .map(f => f.nemico);
                if (!nemici.length) return;
                svg.querySelectorAll(`path[data-owner="${ally.name}"]`).forEach(ap => {
                    (NEIGHBORS_LAND[ap.id] || []).forEach(nid => {
                        const np = document.getElementById(nid);
                        if (np && nemici.indexOf(np.getAttribute('data-owner')) >= 0) visible.add(nid);
                    });
                });
            });

            // VISTA DEL FRONTE RICHIESTO (§Diplomazia): quando un alleato ti
            // CHIEDE rinforzi per una sua provincia (grido d'aiuto, `richiesteAiuto`),
            // accettare di marciare in aiuto non deve essere alla cieca: finché la
            // richiesta è aperta vedi quella provincia e i NEMICI che la premono —
            // le province altrui (né tue né dell'alleato, non neutrali) che la
            // toccano. È il corrispettivo di 'mostra fronte', ma scatta dal lato di
            // chi è stato chiamato ad aiutare, senza bisogno che l'alleato apra il
            // fronte a mano. La vista dura quanto il grido (TTL in game-actions).
            (Array.isArray(me.richiesteAiuto) ? me.richiesteAiuto : []).forEach(req => {
                const ally = PLAYERS.find(p => String(p.id) === String(req.da));
                if (!ally || !Diplomacy.allowsReinforce(me, ally)) return;
                const pr = document.getElementById(req.prov);
                if (!pr || pr.getAttribute('data-owner') !== ally.name) return;
                visible.add(req.prov);
                (NEIGHBORS_LAND[req.prov] || []).forEach(nid => {
                    const np = document.getElementById(nid);
                    if (!np) return;
                    const own = np.getAttribute('data-owner');
                    if (own && own !== 'Neutrale' && own !== me.name && own !== ally.name) visible.add(nid);
                });
            });
        }

        haze.forEach(id => { if (visible.has(id)) haze.delete(id); });
        return { visible, haze, spie };
    }

    // `var` e non `let`: internalApplyMapData gira già da initMap, in cima alla closure.
    var deferMapRefresh = false;
    function internalApplyMapData(saveData) {
        const svg = mapSvg();
        if (!svg) return 0;

        svg.querySelectorAll('path').forEach(p => p.removeAttribute('data-owner'));

        let count = 0;
        for (const [id, ownerName] of Object.entries(saveData)) {
            const p = document.getElementById(id);
            if (p) {
                p.setAttribute('data-owner', ownerName);
                count++;
            }
        }

        // Dentro applySnapshot/applyCloudState il ridisegno arriva comunque alla
        // fine, dopo pedine e risorse: farlo anche qui era lavoro buttato.
        if (!deferMapRefresh) refreshMapDisplay();
        return count;
    }

    function findMatch(id, name) {
        if (typeof ID_MAP !== 'undefined') {
            const gameName = ID_MAP[id];
            if (gameName && gameProvinces[normalize(gameName)]) {
                return gameProvinces[normalize(gameName)];
            }
        }
        if (gameProvinces[normalize(id)]) return gameProvinces[normalize(id)];
        if (gameProvinces[normalize(name)]) return gameProvinces[normalize(name)];
        return null;
    }

    function normalize(str) {
        if (!str) return "";
        return str.toLowerCase().replace(/[^a-z0-9]/g, "");
    }

    // Nome leggibile di una provincia: dati di gioco > mappatura id > attributo name.
    function provinceLabel(path) {
        if (!path) return '';
        const id = path.id;
        const nameAttr = path.getAttribute('name');
        const data = findMatch(id, nameAttr);
        if (data) return data.nome;
        if (typeof ID_MAP !== 'undefined' && ID_MAP[id]) return ID_MAP[id];
        return nameAttr || id;
    }

    // Elementi <path> delle province di un giocatore (il nome puo' contenere
    // virgolette, quindi niente selettore costruito a mano).
    function ownedPaths(playerName) {
        const svg = mapSvg();
        if (!svg || !playerName) return [];
        return provincePaths(svg)
            .filter(p => p.getAttribute('data-owner') === playerName);
    }

    // --- PLAYER TABS (admin-only per-player detail panel) ---
    function getProvincesOwnedBy(playerName) {
        return ownedPaths(playerName).map(provinceLabel).sort();
    }

    function renderPlayerTabs() {
        const bar = document.getElementById('player-tabs-bar');
        if (!bar || bar.style.display === 'none') return;

        const tabsList = document.getElementById('player-tabs-list');
        const content = document.getElementById('player-tab-content');
        if (!tabsList || !content) return;

        tabsList.innerHTML = '';
        PLAYERS.forEach(p => {
            const tab = document.createElement('div');
            tab.className = 'player-tab' + (p.id === selectedTabPlayerId ? ' active' : '');
            tab.style.borderBottomColor = p.color;
            tab.innerHTML = ((typeof Flags !== 'undefined') ? Flags.markup(p.name, p.color) : '') + '<span class="pt-name"></span>';
            tab.querySelector('.pt-name').textContent = p.name;
            tab.title = p.name;
            tab.addEventListener('click', () => {
                selectedTabPlayerId = p.id;
                // Nella scheda personale il "giocatore selezionato" è implicitamente
                // quello della scheda: qualsiasi paint/conquista sarà a suo nome.
                selectedPlayer = p;
                syncPlayerControlsVisibility();
                renderPlayerTabs();
                refreshMapDisplay();
            });
            tabsList.appendChild(tab);
        });

        const active = PLAYERS.find(p => p.id === selectedTabPlayerId);
        if (!active) {
            content.style.display = 'none';
            content.innerHTML = '';
            return;
        }

        content.style.display = 'flex';
        const provincesOwned = getProvincesOwnedBy(active.name);
        const year = yearOfTurn(currentTurn);
        content.innerHTML = `
            <div class="tab-header" style="border-left: 5px solid ${active.color};">
                <strong>${active.name}</strong>
                <span class="tab-subtle">${provincesOwned.length} prov</span>
            </div>
            <div class="tab-section">
                <label>Turno</label>
                <div class="tab-value">${currentTurn} · ${year} AD</div>
            </div>
            <div class="tab-section">
                <label>Oro</label>
                <div class="tab-value">—</div>
            </div>
            <div class="tab-section">
                <label>Risorse</label>
                <div class="tab-value">—</div>
            </div>
            <div class="tab-section tab-section-provinces">
                <label>Province</label>
                <div class="tab-province-inline">
                    ${provincesOwned.length
                        ? provincesOwned.join(' · ')
                        : '<span class="tab-subtle">Nessuna</span>'}
                </div>
            </div>
        `;
    }

    // ============================================================
    // Pannello Popolarità — scheda personale del giocatore focalizzato.
    // Attivo dalla costruzione della Capitale; senza Capitale mostra un invito.
    // Formula (docs/GAME_DESIGN.md §8): Popolarità = round((Sicurezza+Benessere+Tassa)/3).
    // ============================================================

    const TAX_LEVELS = Popularity.TAX_LEVELS;

    // Cibo (§8): le risorse che sfamano. Grano e Bestiame, niente altro.
    const FOOD_RES = ['grano', 'bestiame'];

    // Provincia-Capitale del giocatore (match sul colore-esercito della pedina).
    function getCapitalPathFor(player) {
        const svg = mapSvg();
        if (!svg || !player) return null;
        let found = null;
        provincePaths(svg).forEach(pp => {
            if (found) return;
            // Filtro a buon mercato prima del colore: solo una manciata di province
            // ha una Capitale, e pieceColorOf su tutte e 628 costava a ogni render.
            if ((pp.getAttribute('data-pieces') || '').indexOf('capitale') < 0) return;
            if (pieceColorOf(pp) === player.color &&
                piecesOf(pp).some(e => e.type === 'capitale')) found = pp;
        });
        return found;
    }

    // Quante pedine di un tipo ci sono su una provincia.
    function countPiece(path, type) {
        const e = piecesOf(path).find(x => x.type === type);
        return e ? e.count : 0;
    }

    // MISURA i fattori della Popolarità (§8) sulla mappa. La FORMULA non è qui:
    // sta in `js/popularity.js`, che è puro e non conosce il DOM — così la stessa
    // formula che mostra il pannello risponde anche all'IA quando chiede "quanto
    // farei SE abbassassi le tasse?" (Popularity.plan). Qui si legge e basta.
    // `connectedSet` (facoltativo) è la rete di province collegate: chi ce l'ha già
    // in mano la passa, così non si rifà la stessa BFS due volte per render.
    // `opts` (modello città, docs/regole/CITTA.md): { tax, nato } per misurare una
    // CITTÀ invece della Capitale — la sua tassa e il turno in cui è stata fondata
    // (la grazia dell'insediamento). Senza opts, i fattori sono quelli del regno.
    function popularityFactors(player, capitalPath, connectedSet, opts) {
        // --- Sicurezza (Difesa) ---
        // Province nemiche confinanti con la Capitale: e = quante → P_conf = 5 − e.
        // (le province di un ALLEATO non contano come nemiche, vedi sotto)
        // Nemica = tutto ciò che non è nostro, TERRE DI NESSUNO COMPRESE (regola
        // dell'utente): sono presidiate (GameRules.neutralGarrison) e razziano i
        // vicini di fede diversa, quindi minacciano la Capitale come un regno.
        const neigh = Array.from(NEIGHBORS_LAND[capitalPath.id] || []);
        let enemyBorders = 0;
        neigh.forEach(id => {
            const np = document.getElementById(id);
            if (!np) return;
            const ow = np.getAttribute('data-owner') || '';
            if (ow === player.name) return;
            // Un ALLEATO (alleanza piena o a tempo) non è una minaccia: il suo confine
            // non pesa sulla Sicurezza. Le terre di nessuno e gli altri regni sì.
            if (ow && typeof Diplomacy !== 'undefined' && Diplomacy.areAllied) {
                const altro = PLAYERS.find(q => q.name === ow);
                if (altro && Diplomacy.areAllied(player, altro)) return;
            }
            enemyBorders++;
        });

        // --- Benessere --- conta solo ciò che è COLLEGATO alla rete della Capitale
        // (§4): una provincia scollegata non manda in tavola niente. La rete è la
        // stessa della raccolta (GameActions.connectedOf), non una copia locale.
        const connSet = connectedSet ||
            ((typeof GameActions !== 'undefined' && GameActions.connectedOf)
                ? GameActions.connectedOf(player)
                : new Set());
        // Dal ciclo V il Benessere è LOCALE: si contano solo le province collegate
        // entro 3 passi dalla Città, più il cibo importato con le Concessioni
        // (GameActions.cityZones). La CAPITALE è esclusa dal limite (regola
        // dell'utente 2026-12-24): conta sempre tutta la rete del regno.
        const zones = (countPiece(capitalPath, 'capitale') === 0 && typeof Cities !== 'undefined' && currentTurn >= Cities.FROM_TURN &&
            typeof GameActions !== 'undefined' && GameActions.cityZones)
            ? GameActions.cityZones(player) : null;
        const zoneOf = zones && zones[capitalPath.id];
        const kinds = {};
        let foodProv = zoneOf ? zoneOf.cibo : 0;
        if (zoneOf && zoneOf.tipi) zoneOf.tipi.forEach(k => { kinds[k] = true; });
        ownedPaths(player.name).forEach(p => {
            if (!connSet.has(p.id)) return;
            if (zoneOf && !zoneOf.zone.has(p.id)) return;
            const k = resourceKeyOf(p);
            if (!k) return;
            kinds[k] = true;
            if (FOOD_RES.indexOf(k) >= 0) foodProv++;
        });

        // Sanità e Felicità (§6.1): le migliorie civiche costruite SULLA Capitale.
        // Ogni miglioria ATTIVA vale +1 punto al suo indice (max 5). Le dormienti
        // (manutenzione saltata, §6.1) non contano finché non si pagano. Legate
        // alla città: si leggono dal path della Capitale — spostarla le lascia
        // indietro, conquistarla le trasferisce, senza codice apposta.
        const attive = welfareOf(capitalPath).filter(e => !e.dormant).map(e => e.key);
        const sanita = GameRules.welfareCount(attive, 'sanita');
        const felicita = GameRules.welfareCount(attive, 'felicita');

        return {
            enemyBorders,
            soldiers: countPiece(capitalPath, 'soldato'),   // guardia: i soldati oltre i 5
            hasGeneral: countPiece(capitalPath, 'generale') > 0,
            varieta: Object.keys(kinds).length,             // TIPI distinti collegati
            foodProv,                                       // province di Grano/Bestiame
            sanita, felicita,                               // migliorie civiche (§6.1)
            tax: (opts && opts.tax) || player.tassazione || 'normale',
            turn: currentTurn,                              // grazia dell'insediamento (§8)
            nato: (opts && opts.nato) || player.nato || 1   // ...che si conta dall'ETÀ del regno
        };
    }

    // MODELLO CITTÀ (docs/regole/CITTA.md): vale in ogni partita (online e single
    // player) dal ciclo IV, turno 31 (Cities.FROM_TURN); prima, conto unico sulla Capitale.
    // Popolarità di OGNI città (Capitale compresa): stessa formula §8, ma con i
    // fattori della città (confini, guardia, generale, migliorie lì) e la sua tassa.
    // La città fondata di recente porta la sua grazia (`fondata`).
    function computeCityPopularities(player, capitalPath, connectedSet) {
        const out = [];
        if (!capitalPath) return out;
        const conn = connectedSet ||
            ((typeof GameActions !== 'undefined' && GameActions.connectedOf)
                ? GameActions.connectedOf(player) : new Set());
        ownedPaths(player.name).forEach(p => {
            const isCap = p.id === capitalPath.id;
            if (!isCap && countPiece(p, 'citta') === 0) return;
            const cs = (!isCap && player.citta && player.citta[p.id]) || {};
            const m = popularityFactors(player, p, conn, isCap ? null
                : { tax: cs.tassa || player.tassazione || 'normale', nato: cs.fondata || player.nato || 1 });
            out.push(Object.assign({ id: p.id, capitale: isCap }, Popularity.score(m)));
        });
        return out;
    }

    // Calcola i tre componenti + il totale della Popolarità per un giocatore.
    // Col modello città il `totale` è la media delle città (Capitale ×2); i tre
    // componenti restano quelli della Capitale, e `citta` porta il dettaglio.
    function computePopularity(player, capitalPath, connectedSet) {
        const base = Popularity.score(popularityFactors(player, capitalPath, connectedSet));
        // Dal ciclo IV (turno 31), online e single player; prima, conto unico.
        if (typeof Cities === 'undefined' || currentTurn < Cities.FROM_TURN) return base;
        const list = computeCityPopularities(player, capitalPath, connectedSet);
        const tot = Cities.kingdomPopularity(list);
        return Object.assign({}, base, {
            totale: tot === null ? base.totale : tot,
            capitaleTotale: base.totale,
            citta: list
        });
    }

    // ---------- Obiettivi di prestigio (§10, js/objectives.js) ----------
    // Solo TRASPORTO: costruisce le letture di stato che il modulo puro
    // Objectives usa per valutare la completezza (la REGOLA sta nel modulo).
    function objectiveContext(player) {
        const paths = ownedPaths(player.name);
        const ids = paths.map(p => p.id);
        const idSet = new Set(ids);
        const connected = (typeof GameActions !== 'undefined' && GameActions.connectedOf)
            ? GameActions.connectedOf(player) : new Set();
        let connOwned = 0; const types = new Set();
        const resConn = {}, resOwned = {};     // province per risorsa: collegate / possedute
        paths.forEach(p => {
            const k = resourceKeyOf(p);
            if (k) resOwned[k] = (resOwned[k] || 0) + 1;
            if (!connected.has(p.id)) return;
            connOwned++;
            if (k) { types.add(k); resConn[k] = (resConn[k] || 0) + 1; }
        });
        let roads = 0;                          // strade con ENTRAMBI gli estremi miei
        ROADS.forEach(r => { if (idSet.has(r.a) && idSet.has(r.b)) roads++; });
        // Popolarità e le sue due componenti misurabili (§8, serve la Capitale).
        // Il Benessere sta accanto alla Sicurezza perché è l'altra metà della
        // formula e si muove con leve diverse: la Sicurezza si compra con la
        // guardia, il Benessere solo collegando risorse e cibo (§4).
        let pop = 0, sic = 0, ben = 0, capId = null;
        try {
            const cap = getCapitalPathFor(player);
            if (cap) { const p = computePopularity(player, cap, connected); pop = p.totale; sic = p.sicurezza; ben = p.benessere; capId = cap.id; }
        } catch (e) { pop = 0; sic = 0; ben = 0; capId = null; }
        // La famiglia di fede di STATO (§Religione), per il template `fede`
        // (converti REGIONE): letta una volta, come pop/sic/ben qui sopra.
        let statoFam = null;
        try { const f = stateReligionOf(player); statoFam = f ? Religions.familyOf(f) : null; } catch (e) { statoFam = null; }
        return {
            owns: id => idSet.has(id),
            ownedIds: () => ids,
            provCount: () => ids.length,
            soldiersOn: id => { const el = document.getElementById(id); return el ? countPiece(el, 'soldato') : 0; },
            hasMercato: () => paths.some(p => countPiece(p, 'mercato') > 0),
            // Un Mercato su UNA provincia precisa e mia (template `mercatoProvincia`:
            // il «gran mercato» di Stoccolma/Oslo). Se non è mia torna false.
            mercatoOn: id => { const el = idSet.has(id) && document.getElementById(id); return el ? countPiece(el, 'mercato') > 0 : false; },
            hasCity: () => paths.some(p => countPiece(p, 'citta') > 0),
            hasFortress: () => paths.some(p => countPiece(p, 'fortezza') > 0),
            cityIds: () => paths.filter(p => countPiece(p, 'citta') > 0).map(p => p.id),
            shipIds: () => paths.filter(p => { const s = p.getAttribute('data-ships'); return s && s.split(',').filter(Boolean).length > 0; }).map(p => p.id),
            shipCount: () => paths.reduce((n, p) => { const s = p.getAttribute('data-ships'); return n + (s ? s.split(',').filter(Boolean).length : 0); }, 0),
            // Scafi di un TIPO solo (barca | vascello): un Veliero non è una
            // nave più grande, è l'unica che attraversi un oceano (§9.2).
            shipCountOf: kind => paths.reduce((n, p) => {
                const s = p.getAttribute('data-ships');
                if (!s) return n;
                return n + s.split(',').filter(Boolean).filter(v => v.split(':')[0] === kind).length;
            }, 0),
            monete: player.monete || 0,
            scorteOf: res => (player.scorte && player.scorte[res]) || 0,
            connectedCount: () => connOwned,
            connectedTypes: () => types.size,
            // Province di UNA risorsa: collegate alla Capitale / possedute (single player:
            // «collega 2 province di Legno» prepara il Veliero).
            connectedOfRes: res => resConn[res] || 0,
            ownedOfRes: res => resOwned[res] || 0,
            isConnected: id => connected.has(id),
            roadCount: () => roads,
            isCoastal: id => { const el = document.getElementById(id); return el ? isCoastalProvince(el) : false; },
            popularity: () => pop,
            sicurezza: () => sic,
            benessere: () => ben,
            // Quante Città e quante Fortezze, non solo "ne hai una": è la
            // misura che distingue un impero da un regno, e su cui poggiano i
            // capitoli tardi del §10 (una Città costa 1000 monete, una Fortezza
            // 2000 più sei risorse — due o tre insieme non stanno nei primi cicli).
            cityCount: () => paths.filter(p => countPiece(p, 'citta') > 0).length,
            fortressCount: () => paths.filter(p => countPiece(p, 'fortezza') > 0).length,
            // La provincia della Capitale ADESSO (null se non ne hai una): serve
            // al template `capitale` ("presidia la Capitale", Polonia/Ungheria) —
            // un capitolo non può nominare una provincia che dipende da dove il
            // giocatore l'ha costruita o traslocata.
            capitalId: () => capId,
            // La fede della provincia è della TUA famiglia di stato (§Religione)?
            // Serve al template `fede` (converti REGIONE): senza una Capitale non
            // c'è fede di stato e torna sempre false, come per ogni altra lettura
            // che dipende da stateReligionOf.
            isOwnFaith: id => {
                if (!statoFam) return false;
                const el = document.getElementById(id);
                const f = el ? religionKeyOf(el) : null;
                return !!f && Religions.familyOf(f) === statoFam;
            },
            // Le proprie province che confinano via terra con un altro REGNO
            // (un vicino con un proprietario diverso dal mio): il presidio di
            // frontiera del §10 ("rafforza ogni confine") legge da qui, non da
            // una lista fissa — i confini si spostano a ogni conquista. Le terre
            // di NESSUNO non contano (regola dell'utente): è un obiettivo contro
            // i nemici, non contro le neutrali — un vicino senza proprietario
            // (`data-owner` vuoto/assente) viene ignorato.
            // `nonAlleati` (Ungheria C5, regola dell'utente 2026-12-23): si
            // saltano SOLO gli alleati con un'alleanza esplicita; la non
            // belligeranza non basta, quel confine va presidiato lo stesso.
            borderIds: (nonAlleati) => ids.filter(id => {
                const ns = NEIGHBORS_LAND[id];
                if (!ns || !ns.size) return false;
                for (const n of ns) {
                    const el = document.getElementById(n);
                    const ow = el && el.getAttribute('data-owner');
                    if (!ow || ow === player.name) continue;
                    if (nonAlleati && typeof Diplomacy !== 'undefined') {
                        const altro = PLAYERS.find(q => q.name === ow);
                        if (altro && Diplomacy.areAllied(player, altro)) continue;
                    }
                    return true;
                }
                return false;
            }),
            // Contatori SOSTENUTI nel tempo (§10, richiesta dell'utente): quanti
            // turni di QUESTO ciclo il regno ha tenuto la tassazione alta (dura) o
            // una Popolarità almeno a `lvl`, e quante conquiste via nave (sbarchi
            // vinti) ha totalizzato in tutta la partita. beginTurn li accumula a
            // ogni turno, closeCycle azzera i due per-ciclo a fine giro.
            taxDuraTurns: () => (player.tassaCiclo || []).filter(t => t === 'dura').length,
            popTurns: lvl => (player.popCiclo || []).filter(p => p >= lvl).length,
            navalConquests: () => player.conquisteNavali || 0,
            // Il grado della POLITICA DEL REGNO (§8-bis): −2 Nobiltà forte … +2
            // Popolo forte. Lo legge il template `politica`.
            politicaGrade: () => player.politica || 0,
            // Cavalieri in armi in tutto il regno (§Cavalieri): template `cavalieri`.
            knightCount: () => paths.reduce((n, p) => n + cavOf(p), 0),
            // Cannoni in armi in tutto il regno (§Cannoni): template `cannoni`.
            cannonCount: () => paths.reduce((n, p) => n + cannOf(p), 0),
            // Scambi conclusi in QUESTO ciclo (§7): template `rottaCommerciale`.
            tradesThisCycle: () => player.commerciCiclo || 0,
            // La famiglia di fede di una provincia QUALUNQUE, anche non mia
            // (template `regioneSenzaFede`: «nessuna provincia musulmana in Iberia»).
            faithFamilyOf: id => {
                const el = document.getElementById(id);
                const f = el ? religionKeyOf(el) : null;
                return f ? Religions.familyOf(f) : null;
            },
            // Per i mazzi del single player (js/objectives-solo.js): confessione
            // esatta, padrone e vicini di una provincia qualunque, regni
            // confinanti, entrate per turno dalle tasse.
            faithKeyOf: id => {
                const el = document.getElementById(id);
                return el ? (religionKeyOf(el) || null) : null;
            },
            ownerOf: id => {
                const el = document.getElementById(id);
                return el ? (el.getAttribute('data-owner') || null) : null;
            },
            neighborsOf: id => Array.from(NEIGHBORS_LAND[id] || []),
            // La religione di stato (confessione esatta, es. 'protestanti'), o null.
            statoFede: () => { try { return stateReligionOf(player) || null; } catch (e) { return null; } },
            confinanti: () => {
                const out = new Set();
                ids.forEach(id => (NEIGHBORS_LAND[id] || new Set()).forEach(n => {
                    const el = document.getElementById(n);
                    const ow = el && el.getAttribute('data-owner');
                    if (ow && ow !== player.name) out.add(ow);
                }));
                return out;
            },
            entrate: () => {
                const rate = (GameRules.TAX_INCOME || {})[player.tassazione || 'normale'] || 100;
                const paganti = paths.filter(p => countPiece(p, 'citta') > 0).length + (capId ? 1 : 0);
                return paganti * rate;
            },
            // Le migliorie civiche ATTIVE sulla Capitale (§6.1): template `migliorie`.
            welfareBuilt: () => {
                const cap = getCapitalPathFor(player);
                return cap ? welfareOf(cap).filter(e => !e.dormant).length : 0;
            },
            // Le sole migliorie di SANITÀ attive sulla Capitale: template `sanita`
            // (ciclo IV). È la stessa lettura della Peste (events.js, plagueRound).
            sanitaCount: () => {
                const cap = getCapitalPathFor(player);
                if (!cap) return 0;
                const attive = welfareOf(cap).filter(e => !e.dormant).map(e => e.key);
                return GameRules.welfareCount(attive, 'sanita');
            },
            // Una voce del ciclo `ciclo` (per posizione: 0 Primario, 1 Secondario,
            // 2 Terziario) è stata compiuta? Legge lo storico archiviato da
            // closeCycle, che gira PRIMA della generazione del ciclo nuovo. Serve ai
            // capitoli che cambiano misura secondo com'è andato il precedente
            // (Persia C2). null se il ciclo non è archiviato.
            cicloFatto: (ciclo, idx) => {
                const st = (player.obiettiviStorico || []).filter(h => h.ciclo === ciclo);
                const rec = st.find(h => !h.backfill) || st[0];
                const it = rec && rec.items ? rec.items[idx] : null;
                return it ? !!it.completato : null;
            }
        };
    }

    // Valutazione LIVE degli obiettivi del ciclo in corso di un regno.
    // L'assegnazione vive sul record (`player.obiettiviCiclo`): la scrive
    // GameActions.closeCycle a ogni cambio ciclo. Se manca — salvataggio
    // anteriore al binario, partita già in corso, ciclo cambiato senza che
    // nessuno abbia chiuso il giro — si genera al volo, così un regno non resta
    // mai senza obiettivi.
    function objectivesFor(player) {
        if (typeof window.Objectives === 'undefined' || !player) return null;
        const a = ensureAssignment(player);
        if (!a) return null;
        return window.Objectives.evaluate(a, objectiveContext(player));
    }

    // L'assegnazione del ciclo in corso, generandola se non c'è. È l'unica
    // scrittura che parte da una lettura, ed è voluta: è la migrazione dei
    // salvataggi vecchi, e vale una volta per ciclo.
    function ensureAssignment(player) {
        const O = window.Objectives;
        const cyc = O.cycleOfTurn(currentTurn);
        // Col nuovo puntatore (si avanza in ogni caso, di UN capitolo per ciclo e
        // mai di più — nessun capitolo si salta) il capitolo tiene il passo del
        // ciclo. Si porta avanti un regno rimasto indietro — anche nella PARTITA
        // IN CORSO, il cui salvataggio nasceva sotto la vecchia regola del
        // ripetere/arretrare — fin dove dovrebbe essere; mai indietro. I regni
        // senza binario (nati per evento) non hanno capitoli.
        const chapters = O.chapterCount(player.name);
        if (chapters > 0) player.capitolo = Math.max(player.capitolo || 0, O.chapterForCycle ? O.chapterForCycle(player.name, cyc) : Math.min(cyc, chapters));
        else if (!player.capitolo) player.capitolo = cyc;
        const a = player.obiettiviCiclo;
        // Rigenera anche quando il capitolo dell'assegnazione salvata non combacia
        // più con quello atteso: è il caso della migrazione qui sopra su un regno
        // che, sotto la vecchia regola, era rimasto fermo a un capitolo vecchio.
        // Single player: un'assegnazione nata dal binario online (generata prima
        // che la partita ricevesse lo stato `solo`) si rifà dal mazzo.
        const daMazzo = !!(solo && window.ObiettiviSolo && window.ObiettiviSolo.has(player.name));
        if (a && a.ciclo === cyc && a.capitolo === player.capitolo
            && Array.isArray(a.items) && a.items.length && (!daMazzo || a.solo)) return a;
        backfillCycles(player, cyc);
        // Calibrata come quella di closeCycle: senza ritmo (non c'è uno storico
        // su cui misurarlo) ma con la soglia che parte da dove il regno è,
        // così anche un salvataggio migrato non riceve obiettivi già fatti.
        player.obiettiviCiclo = O.generate(player.name, objectiveContext(player), {
            ciclo: cyc, capitolo: player.capitolo,
            intensita: player.intensita, turno: currentTurn, calibra: true,
            solo: solo, eventi: eventi.fatti,
            esito: solo ? ultimoEsito(player, cyc) : null
        });
        return player.obiettiviCiclo;
    }

    // Punti e province del ciclo prima di `cyc` (single player: la difficoltà).
    function ultimoEsito(player, cyc) {
        const h = (player.obiettiviStorico || []).find(x => x && x.ciclo === cyc - 1);
        if (!h || h.backfill) return null;
        const st = player.cicliStorico || [], p = st[st.length - 1], q = st[st.length - 2];
        return { punti: h.punti, puntiMax: h.puntiMax, province: p ? p.province : null, provincePrec: q ? q.province : null };
    }

    // MIGRAZIONE dei salvataggi anteriori al binario: i cicli già chiusi che
    // non sono nello storico si archiviano una volta sola, valutando il loro
    // capitolo sullo stato ATTUALE. È quel che faceva il vecchio
    // archiveCyclesIfNeeded, ed è il meglio che si possa fare a posteriori; da
    // qui in poi la fotografia VERA la scatta closeCycle a fine ciclo.
    function backfillCycles(player, cyc) {
        const O = window.Objectives;
        // Un regno nato per evento non ha vissuto i cicli prima della sua
        // nascita: ricostruirli valuterebbe il SUO capitolo sullo stato di
        // oggi e gli regalerebbe prestigio (l'Impero Cinese, nato al turno 37,
        // si trovava 9 punti per i cicli I-III).
        const primo = player.nato ? O.cycleOfTurn(player.nato) : 1;
        for (let c = primo; c < cyc; c++) {
            if (player.obiettiviStorico.some(h => h.ciclo === c)) continue;
            const snap = O.evaluate(player.name, objectiveContext(player), c);
            // Marcato BACKFILL: è una ricostruzione a posteriori, non la
            // fotografia di fine ciclo. GameActions.closeCycle la BUTTA e
            // riarchivia quella vera — vedi il commento là. Senza il marchio,
            // un backfill che passa qui in mezzo (fra advanceGlobalTurn e
            // closeCycle ci sono scismi e razzie, che ridisegnano) faceva da
            // tappo: il ciclo risultava già archiviato e la LEVA non veniva
            // mai versata.
            if (snap) archiveObjectives(player, snap, true);
        }
    }

    // Archivia la spunta di un ciclo concluso e somma i punti TENUTI a fine
    // ciclo su `puntiPrestigio` (il contatore permanente del §10, alimentato
    // anche dalla presa di una Capitale nemica in applyBattleOutcome e dalla
    // rottura di un'alleanza in breakPact). Lo chiamano la migrazione qui
    // sopra e GameActions.closeCycle.
    // Torna il record archiviato: closeCycle ci timbra sopra la LEVA (i soldati
    // versati per gli obiettivi compiuti, §10) — che NON si scrive qui, perché
    // questa funzione la chiama anche la migrazione dei salvataggi vecchi, e un
    // ciclo ricostruito a posteriori non ha mai versato uomini a nessuno.
    function archiveObjectives(player, snap, backfill) {
        if (!Array.isArray(player.obiettiviStorico)) player.obiettiviStorico = [];
        const rec = {
            ciclo: snap.ciclo, capitolo: snap.capitolo, tema: snap.tema,
            epoca: snap.epoca, intensita: snap.intensita,
            punti: snap.punti, puntiMax: snap.puntiMax, leva: 0,
            // Ricostruzione a posteriori (backfillCycles) o fotografia vera di
            // fine ciclo (closeCycle)? La prima è provvisoria e sostituibile.
            backfill: !!backfill,
            items: snap.items.map(i => ({ tier: i.tier, titolo: i.titolo, punti: i.punti, completato: i.completato }))
        };
        player.obiettiviStorico.push(rec);
        if (typeof player.puntiPrestigio !== 'number') player.puntiPrestigio = 0;
        player.puntiPrestigio += snap.punti;
        return rec;
    }

    // La fotografia di fine ciclo su cui si misura la performance: quel che
    // serve a dire se il regno è cresciuto, ha stagnato o è crollato. Non
    // esisteva niente del genere — TURN_HISTORY conserva solo i proprietari
    // delle province, non l'economia.
    function objectiveProfile(player) {
        const c = objectiveContext(player);
        let esercito = 0;
        ownedPaths(player.name).forEach(p => { esercito += countPiece(p, 'soldato'); });
        return {
            province: c.provCount(), monete: c.monete, esercito: esercito,
            collegate: c.connectedCount(), tipiCollegati: c.connectedTypes(),
            popolarita: c.popularity(), capitale: !!getCapitalPathFor(player),
            scorte: Object.assign({}, player.scorte || {})
        };
    }

    function circlesHtml(value, mini) {
        let h = `<div class="pop-circles${mini ? ' mini-row' : ''}">`;
        for (let i = 1; i <= 5; i++) {
            h += `<div class="pop-circle${mini ? ' mini' : ''}${i <= value ? ' filled' : ''}"></div>`;
        }
        return h + '</div>';
    }

    // Ricorda quali sotto-sezioni sono aperte tra un render e l'altro.
    const popOpenState = { sicurezza: false, benessere: false, tassazione: false };

    // Migliorie civiche (§6.1) DENTRO la sottosezione Benessere: le due voci
    // Sanità/Felicità non sono più solo un numero, sono i loro edifici da
    // costruire. Ogni categoria: intestazione N/5 + i 5 edifici (uno per risorsa)
    // come pulsanti. `buildOk` = si può agire davvero (plancia, proprio turno,
    // fase costruisci); altrimenti i pulsanti restano lì ma spenti, così il
    // giocatore vede cosa gli manca senza poter cliccare fuori tempo.
    // Cosa fa OGGI la Sanità di questa città (GameRules.healthTier, dal ciclo V).
    function healthNoteHtml(n, path) {
        if (typeof Cities === 'undefined' || currentTurn < Cities.FROM_TURN) return '';
        const t = GameRules.healthTier(n);
        const da = GameActions.healthOn() ? 'Ogni turno' : 'Dal turno ' + GameActions.healthFrom() + ', ogni turno';
        const isCap = countPiece(path, 'capitale') > 0;
        if (t.attorno || t.citta) {
            return '<div class="pop-welfare-maint warn">⚠ ' + da + (t.attorno === 1 ? ' si ammala 1 uomo' : ' si ammalano ' + t.attorno + ' uomini') + ' nelle province attorno' +
                (t.citta ? ' e ' + t.citta + ' in città' : '') + '. Con Sanità ' + GameRules.HEALTH_SAFE + ' non si ammala più nessuno.</div>';
        }
        if (t.arrivi) {
            return '<div class="pop-welfare-maint">✓ ' + da + ' +' + t.arrivi + ' uomo in una provincia attorno' +
                (isCap ? '' : ' · Fedeltà +' + t.fedelta) + '</div>';
        }
        return '<div class="pop-welfare-maint">Nessuno si ammala. Con Sanità 5: +1 uomo a turno in una provincia attorno' +
            (isCap ? '' : ' e +1 Fedeltà') + '.</div>';
    }

    function welfareBlocksHtml(player, capital, buildOk) {
        const entries = welfareOf(capital);
        // Su una Città la miglioria costa 2 unità invece di 3 (§6.1, utente 2027-01-02).
        const suCitta = countPiece(capital, 'capitale') === 0;
        const byKey = {};
        entries.forEach(e => { byKey[e.key] = e; });
        const resLabel = k => GameRules.RES_LABEL[k] || k;

        const blocks = ['sanita', 'felicita'].map(cat => {
            const def = GameRules.WELFARE[cat];
            const keys = Object.keys(def.edifici);
            const n = keys.filter(k => byKey[k] && !byKey[k].dormant).length;   // solo ATTIVE contano
            const btns = keys.map(key => {
                const e = def.edifici[key];
                const cost = GameRules.welfareCost(key, suCitta);
                const entry = byKey[key];
                let cls = 'pop-welfare-btn', title, disabled = '', costTxt;
                if (entry && !entry.dormant) {
                    cls += ' built'; title = 'Attiva · manutenzione 1 ' + resLabel(e.res) + ' ogni 5 turni';
                    disabled = 'disabled'; costTxt = '✓';
                } else if (entry && entry.dormant) {
                    // Dormiente: riattivabile pagando 1 (la manutenzione arretrata).
                    const upkeep = {}; upkeep[e.res] = 1;
                    const okRi = GameRules.canAfford(player, upkeep, 0);
                    costTxt = '1 ' + resLabel(e.res);
                    if (!okRi.ok) { cls += ' no dormant'; title = 'Dormiente — ' + GameRules.missingText(okRi.missing) + ' per riattivarla'; disabled = 'disabled'; }
                    else if (!buildOk) { cls += ' locked dormant'; title = 'Dormiente — riattivala nel tuo turno (fase Costruisci)'; disabled = 'disabled'; }
                    else { cls += ' revive dormant'; title = 'Riattiva — 1 ' + resLabel(e.res); }
                } else {
                    const afford = GameRules.canAfford(player, cost, 0);
                    costTxt = GameRules.formatCost(cost);
                    if (!afford.ok) { cls += ' no'; title = GameRules.missingText(afford.missing); disabled = 'disabled'; }
                    else if (!buildOk) { cls += ' locked'; title = 'Solo nel tuo turno, in fase Costruisci'; disabled = 'disabled'; }
                    else { cls += ' ok'; title = 'Costruisci — ' + GameRules.formatCost(cost); }
                }
                return `<button type="button" class="${cls}" data-welfare-key="${key}" data-prov="${capital.id}" title="${title}" ${disabled}>` +
                    `<span class="pwb-name">${e.label}</span>` +
                    `<span class="pwb-cost">${costTxt}</span></button>`;
            }).join('');
            return `<div class="pop-welfare" data-cat="${cat}">` +
                `<div class="pop-welfare-head"><span class="pwf-name">${def.icon} ${def.label}</span>` +
                `<span class="pwf-score">${n}/5</span></div>` +
                `<div class="pop-welfare-btns">${btns}</div>` +
                (cat === 'sanita' ? healthNoteHtml(n, capital) : '') + `</div>`;
        }).join('');

        // Riga di stato della manutenzione (§6.1): quando cade il prossimo prelievo
        // e cosa reclama. Rispetta la stessa GRAZIA della logica: un edificio è
        // coinvolto in un turno di manutenzione M solo se ha compiuto il primo ciclo
        // pieno (turno ≤ M−5), così un edificio appena costruito non compare come
        // "dovuto" al ciclo che salta.
        let status = '';
        if (entries.length) {
            const T = currentTurn;
            const firstMaint = (T % 5 === 0) ? T + 5 : (Math.floor(T / 5) + 1) * 5;
            // Turno in cui QUESTO edificio viene davvero prelevato: il primo turno di
            // manutenzione futuro in cui ha già compiuto il ciclo pieno (turno ≤ M−5).
            const dueAt = e => { let M = firstMaint; while ((e.turn || 0) > M - 5) M += 5; return M; };
            const nextDue = Math.min.apply(null, entries.map(dueAt));
            const dovute = entries.filter(e => dueAt(e) === nextDue);
            const dormienti = entries.filter(e => e.dormant);
            let txt = '🔧 Prossima manutenzione: turno ' + nextDue +
                ' · ' + dovute.length + (dovute.length === 1 ? ' risorsa' : ' risorse') + ' (1 per edificio)';
            status = '<div class="pop-welfare-maint">' + txt + '</div>';
            if (dormienti.length) {
                const quando = Math.min.apply(null, dormienti.map(dueAt));
                status += '<div class="pop-welfare-maint warn">⚠ Dormienti: ' +
                    dormienti.map(e => GameRules.welfareLabel(e.key)).join(', ') +
                    ' — crollano al turno ' + quando + ' se non paghi 1 ' +
                    dormienti.map(e => resLabel(GameRules.welfareInfo(e.key).res)).filter((v, i, a) => a.indexOf(v) === i).join('/') +
                    '.</div>';
            }
        }
        return blocks + status;
    }

    // L'admin osserva la plancia di un regno affidato a un giocatore: la
    // plancia (player-board.js) lo sa e lo espone su Risiko.boardObserving.
    const SPECTATE_NOTE = '👁 Stai osservando: le decisioni di questo regno spettano al suo giocatore (per giocarlo tu, mettilo su 🧑 Admin dall’editor).';
    function boardObserving() {
        return !!(BOARD_MODE && window.Risiko && window.Risiko.boardObserving && window.Risiko.boardObserving());
    }

    // SCHEDA POPOLARITÀ DI UN POLO (modello città, dal ciclo V): la stessa che la
    // Corona mostrava per la Capitale — Sicurezza, Benessere con le migliorie da
    // costruire, Tassazione — ma per la Capitale O per una Città, coi fattori LOCALI.
    // Ritorna un elemento già cablato (accordion, migliorie, tassa); `onChange` scatta
    // dopo ogni comando riuscito, così il chiamante ridisegna la sua scheda.
    function popularityCardEl(player, provId, onChange) {
        const path = document.getElementById(provId);
        const capital = getCapitalPathFor(player);
        if (!path || !capital) return null;
        const isCap = path.id === capital.id;
        const cs = (!isCap && player.citta && player.citta[provId]) || {};
        const m = popularityFactors(player, path, GameActions.connectedOf(player), isCap ? null
            : { tax: cs.tassa || player.tassazione || 'normale', nato: cs.fondata || player.nato || 1 });
        const pop = Popularity.score(m);
        const d = pop.detail;
        const buildOk = (BOARD_MODE || isAdminMode) && turnoDi === player.id &&
            GameActions.phaseOf(player) === 'costruisci';
        const taxSel = ['leggera', 'normale', 'dura'].map(k =>
            `<div class="pop-tax-opt${(d.tax === k) ? ' active' : ''}" data-tax="${k}">${TAX_LEVELS[k].label}</div>`).join('');
        const sub = (key, icon, name, score, inner) => `
            <div class="pop-sub${popOpenState[key] ? ' open' : ''}" data-sub="${key}">
                <div class="pop-sub-head"><span class="pop-sub-caret">▶</span><span class="pop-sub-icon">${icon}</span>
                    <span class="pop-sub-name">${name}</span><span class="pop-sub-score">${score}/5</span></div>
                <div class="pop-sub-body">${circlesHtml(score, true)}${inner}</div>
            </div>`;
        const el = document.createElement('div');
        el.className = 'pop-card';
        el.innerHTML = `
            <div class="pop-total">
                <div class="pop-total-label">Popolarità ${pop.totale} / 5</div>
                ${circlesHtml(pop.totale, false)}
                ${pop.grazia ? `<div class="pop-grace" title="Una città appena fondata è indulgente: il bonus cala e sparisce in pochi turni.">✨ Grazia dell'insediamento +${pop.grazia}</div>` : ''}
            </div>` +
            sub('sicurezza', '🛡️', 'Sicurezza', pop.sicurezza,
                `<div class="pop-factor"><span class="pop-factor-label">Province nemiche al confine (neutrali incluse)</span><span class="pop-factor-val">${d.enemyBorders} → ${d.pConf}/5</span></div>
                <div class="pop-factor"><span class="pop-factor-label">Guardia (soldati &gt; 5)</span><span class="pop-factor-val">${d.soldiers} → ${d.pGuardia}/5</span></div>
                <div class="pop-factor"><span class="pop-factor-label">Generale qui</span><span class="pop-factor-val">${d.hasGeneral ? '+1' : '—'}</span></div>`) +
            sub('benessere', '🌾', 'Benessere', pop.benessere,
                `<div class="pop-factor"><span class="pop-factor-label">Tipi di risorsa collegati${countPiece(path, 'capitale') > 0 ? '' : ` (entro ${Cities.SPEC_RADIUS} passi)`}</span><span class="pop-factor-val">${d.varieta}/5</span></div>
                <div class="pop-factor"><span class="pop-factor-label">Cibo (Grano/Bestiame, anche concesso)</span><span class="pop-factor-val">${d.foodProv} → ${d.cibo}/5</span></div>
                ${welfareBlocksHtml(player, path, buildOk)}`) +
            sub('tassazione', '💰', 'Tassazione', pop.tassa,
                `<div class="pop-factor"><span class="pop-factor-label">Più tasse = più monete, meno popolarità</span></div>
                <div class="pop-tax-select">${taxSel}</div>`);

        const after = () => { if (typeof onChange === 'function') onChange(); else notifyBoard(); };
        el.querySelectorAll('.pop-sub-head').forEach(head => head.addEventListener('click', () => {
            const sb = head.parentElement, key = sb.getAttribute('data-sub');
            popOpenState[key] = !popOpenState[key];
            sb.classList.toggle('open', popOpenState[key]);
        }));
        const guard = () => {
            if (!isAdminMode && !BOARD_MODE) return false;
            if (boardObserving()) { showPieceNotice(SPECTATE_NOTE); return false; }
            return true;
        };
        el.querySelectorAll('.pop-welfare-btn:not([disabled])').forEach(btn => btn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!guard()) return;
            const res = GameActions.buildWelfare(player, btn.getAttribute('data-welfare-key'), provId);
            if (!res.ok) { showPieceNotice(res.msg); return; }
            after();
        }));
        el.querySelectorAll('.pop-tax-opt').forEach(opt => opt.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!guard()) return;
            const k = opt.getAttribute('data-tax');
            if (d.tax === k) return;
            const res = isCap ? GameActions.setTax(player, k) : GameActions.setCityTax(player, provId, k);
            if (!res.ok) { showPieceNotice(res.msg); return; }
            after();
        }));
        return el;
    }

    function renderPopularityPanel() {
        const panel = document.getElementById('popularity-panel');
        if (!panel) return;
        const body = document.getElementById('pop-body');
        const player = PLAYERS.find(p => p.id === selectedTabPlayerId);

        // Nessun giocatore focalizzato → pannello nascosto.
        if (!player || !body) { panel.style.display = 'none'; return; }
        panel.style.display = 'flex';

        const capital = getCapitalPathFor(player);
        if (!capital) {
            body.innerHTML = '<div class="pop-empty"><span>Ogni grande impero è nato attorno ad una gloriosa capitale.</span></div>';
            return;
        }

        const pop = computePopularity(player, capital);
        const d = pop.detail;
        // Si può costruire davvero? Solo nella plancia/admin, nel proprio turno e
        // in fase costruisci — game-actions rifiuta comunque, ma così i pulsanti
        // lo dicono prima invece di far cliccare a vuoto.
        const buildOk = (BOARD_MODE || isAdminMode) && turnoDi === player.id &&
            GameActions.phaseOf(player) === 'costruisci';
        const taxSel = ['leggera', 'normale', 'dura'].map(k =>
            `<div class="pop-tax-opt${(d.tax === k) ? ' active' : ''}" data-tax="${k}">${TAX_LEVELS[k].label}</div>`
        ).join('');

        // MODELLO CITTÀ (dal ciclo V): il livello è la MEDIA delle città, Capitale
        // ×2 (docs/regole/CITTA.md). Sotto il totale, una riga per città con la sua
        // Popolarità e la sua Fedeltà; i tre rami qui sotto restano quelli della
        // Capitale. La scheda di ogni città si apre cliccandola sulla mappa.
        // Con la sola Capitale la Corona resta quella di sempre: la vista per città serve
        // solo quando ce n'è più d'una.
        const modello = !!(pop.citta && pop.citta.length > 1);
        let cittaHtml = '';
        if (modello) {
            let rep = null;
            try { rep = GameActions.cityReport(player); } catch (e) { rep = null; }
            const list = rep ? rep.list : [];
            // Urgenza: 1-2 rosso, 3 ambra, 4-5 verde. Dentro ogni ramo le città più
            // in difficoltà stanno in cima.
            const urg = v => (v <= 2 ? 'u-bad' : (v === 3 ? 'u-mid' : 'u-ok'));
            const nomeC = c => (typeof Chronicle !== 'undefined' && Chronicle.cityNameFor) ? Chronicle.cityNameFor(c.nome) : c.nome;
            const avg = f => (typeof Cities !== 'undefined' && Cities.kingdomPopularity)
                ? Cities.kingdomPopularity(list.map(c => ({ capitale: c.capitale, totale: f(c) }))) : pop.totale;
            const riga = (c, v, extra) => `<div class="pop-city ${urg(v)}" data-prov="${c.id}" title="Clicca per aprire la scheda della città">
                    <span class="pop-city-n">${c.capitale ? '👑' : '🏛'} ${nomeC(c)}</span>${extra || ''}
                    <span class="pop-city-v pop-u">${v}/5</span>
                </div>`;
            const ordina = f => list.slice().sort((a, b) => f(a) - f(b));
            const fPop = c => c.popolarita || 1, fSic = c => c.sic || 1, fBen = c => c.ben || 1, fTas = c => c.tassaPunti || 1;
            const ramo = (key, icon, nome, f, extra) => {
                const m = avg(f), n = list.filter(c => f(c) <= 2).length;
                return `<div class="pop-sub${popOpenState[key] ? ' open' : ''}" data-sub="${key}">
                    <div class="pop-sub-head">
                        <span class="pop-sub-caret">▶</span><span class="pop-sub-icon">${icon}</span>
                        <span class="pop-sub-name">${nome}</span>
                        ${n ? `<span class="pop-urg" title="Città con punteggio 1-2">⚠ ${n}</span>` : ''}
                        <span class="pop-sub-score ${urg(m)}">${m}/5</span>
                    </div>
                    <div class="pop-sub-body">${circlesHtml(m, true)}${ordina(f).map(c => riga(c, f(c), extra ? extra(c) : '')).join('')}</div>
                </div>`;
            };
            const fedRiga = c => `<span class="pop-city-v ${urg(c.fedelta.totale)}" title="Fedeltà">❤ ${c.fedelta.totale}/5</span>`;
            const tassaRiga = c => { const t = (typeof TAX_LEVELS !== 'undefined' && TAX_LEVELS[c.tassa]) ? TAX_LEVELS[c.tassa].label : (c.tassa || ''); return `<span class="pop-city-v pop-tax-l">${t}</span>`; };
            cittaHtml = {
                popolarita: ordina(fPop).map(c => riga(c, fPop(c), fedRiga(c))).join(''),
                rami: ramo('sicurezza', '🛡️', 'Sicurezza', fSic) + ramo('benessere', '🌾', 'Benessere', fBen) + ramo('tassazione', '💰', 'Tassazione', fTas, tassaRiga)
            };
        }
        if (modello) {
            // Corona = il RIEPILOGO del regno: Popolarità, Sicurezza, Benessere e
            // Tassazione sono la MEDIA delle città (Capitale ×2); aprendo un ramo si
            // vedono le singole città, colorate per urgenza. Il dettaglio completo
            // (migliorie, tassa) sta nella scheda di ogni città.
            body.innerHTML = `
                <div class="pop-total">
                    <div class="pop-total-label">Popolarità del regno · livello ${pop.totale} / 5</div>
                    ${circlesHtml(pop.totale, false)}
                    <div class="pop-city-note">Media delle città · la Capitale vale doppio</div>
                    ${cittaHtml.popolarita}
                </div>
                ${cittaHtml.rami}
                <div class="pop-city-note">Clicca una città per aprire la sua scheda: lì costruisci e cambi la tassa.</div>`;
            body.querySelectorAll('.pop-sub-head').forEach(head => {
                head.addEventListener('click', () => {
                    const sub = head.parentElement;
                    const key = sub.getAttribute('data-sub');
                    popOpenState[key] = !popOpenState[key];
                    sub.classList.toggle('open', popOpenState[key]);
                });
            });
            return;
        }
        const capTag = '';

        body.innerHTML = `
            <div class="pop-total">
                <div class="pop-total-label">${modello ? 'Regno · livello' : 'Livello'} ${pop.totale} / 5</div>
                ${circlesHtml(pop.totale, false)}
                ${pop.grazia && !modello ? `<div class="pop-grace" title="Nei primi decenni il popolo di un regno giovane è indulgente: questo bonus cala e sparisce. Costruisci strade e migliorie civiche prima che svanisca.">✨ Grazia dell'insediamento +${pop.grazia}</div>` : ''}
                ${cittaHtml}
            </div>
            <div class="pop-sub${popOpenState.sicurezza ? ' open' : ''}" data-sub="sicurezza">
                <div class="pop-sub-head">
                    <span class="pop-sub-caret">▶</span>
                    <span class="pop-sub-icon">🛡️</span>
                    <span class="pop-sub-name">Sicurezza${capTag}</span>
                    <span class="pop-sub-score">${pop.sicurezza}/5</span>
                </div>
                <div class="pop-sub-body">
                    ${circlesHtml(pop.sicurezza, true)}
                    <div class="pop-factor"><span class="pop-factor-label">Province nemiche al confine (neutrali incluse)</span><span class="pop-factor-val">${d.enemyBorders} → ${d.pConf}/5</span></div>
                    <div class="pop-factor"><span class="pop-factor-label">Guardia cittadina (soldati &gt; 5)</span><span class="pop-factor-val">${d.soldiers} → ${d.pGuardia}/5</span></div>
                    <div class="pop-factor"><span class="pop-factor-label">Generale in Capitale</span><span class="pop-factor-val">${d.hasGeneral ? '+1' : '—'}</span></div>
                </div>
            </div>
            <div class="pop-sub${popOpenState.benessere ? ' open' : ''}" data-sub="benessere">
                <div class="pop-sub-head">
                    <span class="pop-sub-caret">▶</span>
                    <span class="pop-sub-icon">🌾</span>
                    <span class="pop-sub-name">Benessere${capTag}</span>
                    <span class="pop-sub-score">${pop.benessere}/5</span>
                </div>
                <div class="pop-sub-body">
                    ${circlesHtml(pop.benessere, true)}
                    <div class="pop-factor"><span class="pop-factor-label">Tipi di risorsa collegati</span><span class="pop-factor-val">${d.varieta}/5</span></div>
                    <div class="pop-factor"><span class="pop-factor-label">Cibo collegato (Grano/Bestiame)</span><span class="pop-factor-val">${d.foodProv} → ${d.cibo}/5</span></div>
                    ${welfareBlocksHtml(player, capital, buildOk)}
                </div>
            </div>
            <div class="pop-sub${popOpenState.tassazione ? ' open' : ''}" data-sub="tassazione">
                <div class="pop-sub-head">
                    <span class="pop-sub-caret">▶</span>
                    <span class="pop-sub-icon">💰</span>
                    <span class="pop-sub-name">Tassazione${capTag}</span>
                    <span class="pop-sub-score">${pop.tassa}/5</span>
                </div>
                <div class="pop-sub-body">
                    ${circlesHtml(pop.tassa, true)}
                    <div class="pop-factor"><span class="pop-factor-label">Più tasse = più monete, meno popolarità</span></div>
                    <div class="pop-tax-select">${taxSel}</div>
                </div>
            </div>
        `;

        // Espandi/comprimi le sotto-sezioni.
        body.querySelectorAll('.pop-sub-head').forEach(head => {
            head.addEventListener('click', () => {
                const sub = head.parentElement;
                const key = sub.getAttribute('data-sub');
                popOpenState[key] = !popOpenState[key];
                sub.classList.toggle('open', popOpenState[key]);
            });
        });

        // Migliorie civiche (§6.1): costruzione diretta dalla sottosezione Benessere.
        // Passa da GameActions come ogni mutazione (salvataggio + rifiuto fuori
        // turno/fase); poi ridisegna il pannello e avvisa la plancia (il Benessere,
        // e quindi la Popolarità, sono cambiati).
        body.querySelectorAll('.pop-welfare-btn:not([disabled])').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (!isAdminMode && !BOARD_MODE) return;
                if (boardObserving()) { showPieceNotice(SPECTATE_NOTE); return; }
                const res = GameActions.buildWelfare(player, btn.getAttribute('data-welfare-key'), btn.getAttribute('data-prov'));
                if (!res.ok) { showPieceNotice(res.msg); return; }
                renderPopularityPanel();
                notifyBoard();
            });
        });

        // Selettore di tassazione: cambia lo stato del regno e ricalcola.
        body.querySelectorAll('.pop-tax-opt').forEach(opt => {
            opt.addEventListener('click', (e) => {
                e.stopPropagation();
                // Nella plancia e' il giocatore stesso a decidere la propria tassazione.
                if (!isAdminMode && !BOARD_MODE) return;
                if (boardObserving()) { showPieceNotice(SPECTATE_NOTE); return; }
                // Passa da GameActions come ogni altra mutazione di stato: da lì
                // arrivano il salvataggio e il rifiuto fuori turno.
                const res = GameActions.setTax(player, opt.getAttribute('data-tax'));
                if (!res.ok) { showPieceNotice(res.msg); return; }
                renderPopularityPanel();
                notifyBoard();   // entrate e rinforzi dipendono dalla tassa
            });
        });
    }

    // Il pannello dell'editor è una colonna fissa a sinistra (vedi --editor-col in
    // tokens.css): non si trascina e non si ridimensiona, quindi non serve più né il
    // drag né lo zoom legato alla larghezza. La leggibilità la decide il font-size
    // di #side-panel, da cui dipendono in em quasi tutti i figli.

    // ============================================================
    // CONFERMA IN PAGINA — rimpiazza window.confirm.
    // Il dialogo nativo non è affidabile: in un pannello di anteprima (o in un
    // iframe sandboxato, o con i popup bloccati) il browser lo chiude d'ufficio e
    // confirm() torna sempre false. Chi cliccava "Attacca" non vedeva succedere
    // nulla e sembrava un bug del gioco. Qui il dialogo è DOM nostro: funziona
    // ovunque e si veste come il resto della plancia.
    // ============================================================

    // `onNo` (opzionale) scatta SOLO sul bottone di rifiuto esplicito, non su
    // Esc/click fuori: così un pop-up può offrire tre esiti — sì (onYes), no
    // (onNo) e "più tardi" (chiudi e basta). I chiamanti che passano solo onYes
    // restano identici a prima.
    function askConfirm(opts, onYes, onNo) {
        const o = (typeof opts === 'string') ? { text: opts } : (opts || {});
        const old = document.getElementById('ui-confirm');
        if (old) old.remove();

        const wrap = document.createElement('div');
        wrap.id = 'ui-confirm';
        wrap.innerHTML =
            '<div class="uc-card">' +
            '<div class="uc-title"></div>' +
            '<div class="uc-text"></div>' +
            '<div class="uc-actions">' +
            (o.later ? '<button type="button" class="uc-later"></button>' : '') +
            '<button type="button" class="uc-no"></button>' +
            '<button type="button" class="uc-yes"></button>' +
            '</div></div>';
        wrap.querySelector('.uc-title').textContent = o.title || 'Confermi?';
        wrap.querySelector('.uc-text').textContent = o.text || '';
        wrap.querySelector('.uc-yes').textContent = o.ok || 'Conferma';
        wrap.querySelector('.uc-no').textContent = o.cancel || 'Annulla';
        if (o.tone) wrap.querySelector('.uc-card').classList.add(o.tone);

        const close = () => { document.removeEventListener('keydown', onKey); wrap.remove(); };
        const accept = () => { close(); if (typeof onYes === 'function') onYes(); };
        function onKey(e) {
            if (e.key === 'Escape') { e.preventDefault(); close(); if (o.later && typeof o.onLater === 'function') o.onLater(); }
            else if (e.key === 'Enter') { e.preventDefault(); accept(); }
        }

        const refuse = () => { close(); if (typeof onNo === 'function') onNo(); };
        // Terzo esito opzionale (`opts.later`): chiude senza decidere. `onLater`
        // scatta anche su Esc / click fuori, che sono lo stesso "ci penso dopo".
        const laterBtn = wrap.querySelector('.uc-later');
        if (laterBtn) {
            laterBtn.textContent = o.later;
            laterBtn.addEventListener('click', () => { close(); if (typeof o.onLater === 'function') o.onLater(); });
        }
        wrap.querySelector('.uc-no').addEventListener('click', refuse);
        wrap.querySelector('.uc-yes').addEventListener('click', accept);
        wrap.addEventListener('click', (e) => {
            if (e.target !== wrap) return;
            close();
            if (o.later && typeof o.onLater === 'function') o.onLater();
        });
        document.addEventListener('keydown', onKey);
        document.body.appendChild(wrap);
        wrap.querySelector('.uc-yes').focus();
    }

    // ============================================================
    // PERGAMENA DI CRONACA — un annuncio, non una domanda.
    // Tre eventi la srotolano (js/chronicle.js decide il contenuto):
    //   - `citta`     una Città sorge: nome vero e anno dentro il decennio;
    //   - `capitale`  il regno vi mette il seggio;
    //   - `battaglia` in questa provincia, in questo decennio, si è combattuta
    //                 davvero una battaglia (data/historic_battles.js).
    // Si chiude con un click, Esc o Invio.
    // ============================================================

    const FOUNDATION_EYEBROW = {
        battaglia: 'Cronaca — accadde davvero in questi anni',
        capitale: 'Cronaca del regno',
        scisma: 'Cronaca della fede',
        editto: 'Editto — accaduto mentre non eri al potere',
        conquistaSubita: 'Guerra — un messaggero giunge a corte, trafelato',
        naufragio: 'Cronaca del mare — accadde in rotta',
        commercio: 'Commercio — una carovana ha concluso',
        patto: 'Diplomazia — un araldo alla tua corte',
        tradimento: 'Diplomazia — un araldo reca la nuova di un tradimento',
        manutenzione: 'Migliorie civiche — la manutenzione reclama il suo (§6.1)',
        regno: 'Cronaca — una corona nuova sorge ai tuoi confini',
        cronaca: 'Cronaca del regno — la storia bussa alla corte',
        peste: 'La peste — un male che non guarda in faccia nessuno',
        // La crociata è un evento raro e importante (§Eventi): senza
        // un'etichetta propria ricadeva sulla generica "Cronaca del regno",
        // che non dice che è successo qualcosa di grosso — regola dell'utente:
        // il giocatore non deve rischiare di non accorgersene.
        crociata: 'La Crociata — l’oste giunge in Terra Santa',
        mongoli: 'Cronaca delle steppe — l’Orda',
        natale: 'Un messaggio di festa a tutti i regni'
    };

    // UN REGNO È COMPATTO IN UN'UNICA FEDE (regola dell'utente, generalizzata):
    // ogni provincia che possiedi — conquistata o tua fin dall'inizio — professa
    // SEMPRE la fede DI STATO corrente della tua Capitale. Prima la regola valeva
    // solo per le province CONQUISTATE (data-fede-conq): il territorio nativo,
    // mai toccato da una battaglia, seguiva ognuno la propria geografia — e uno
    // scisma regionale spaccava un regno mai stato in guerra (bug segnalato
    // dall'utente: il Sacro Romano Impero, tutto territorio originario, usciva
    // dalla Riforma con la Capitale cattolica e Saxony/Anhalt protestanti, pur
    // non avendo mai conquistato nessuno). Ora la geografia decide SOLO per la
    // Capitale (che è la fonte della fede di stato) e per le terre di nessuno
    // (che non hanno una corona a cui allinearsi); ogni altra provincia propria
    // la insegue qui. Chi non ha ancora una Capitale (quindi nessuna fede di
    // stato) resta come sta. Va chiamata ad ogni giro completo (applySchisms,
    // sotto), non solo quando scatta uno scisma nuovo: così ripara anche il
    // disallineamento di una partita già in corso.
    // Una provincia è il SEGGIO di un regno se ha un proprietario e ci sta sopra
    // la pedina Capitale. Non si passa da getCapitalPathFor (che cerca per colore
    // partendo dal record del giocatore): qui la domanda è al contrario — data la
    // provincia, è una Capitale? — e serve dentro cicli su tutte e 628.
    function isCapitalSeat(path) {
        return !!(path && path.getAttribute('data-owner') && countPiece(path, 'capitale') > 0);
    }

    function syncKingdomFaiths(paths) {
        if (typeof Religions === 'undefined') return 0;
        const stateFaith = new Map();
        let changed = 0;
        paths.forEach(p => {
            const ownerName = p.getAttribute('data-owner');
            if (!ownerName) return;          // terra di nessuno: resta alla geografia
            if (isCapitalSeat(p)) return;     // la Capitale è la fonte, non il bersaglio
            if (!stateFaith.has(ownerName)) {
                const owner = PLAYERS.find(pl => pl.name === ownerName);
                stateFaith.set(ownerName, owner ? stateReligionOf(owner) : null);
            }
            const sf = stateFaith.get(ownerName);
            if (sf && religionKeyOf(p) !== sf) {
                p.setAttribute('data-religione', sf);
                changed++;
            }
        });
        return changed;
    }

    // ---------- scismi (js/religions.js) ----------
    // A un dato turno una fede si spezza in un'altra dentro certe regioni. Muta le
    // province sulla mappa e srotola la pergamena (uguale a una fondazione, tinta
    // 'scisma'). Chiamata da game-actions.endTurn a giro finito; si autodisegna,
    // così vale sia per il turno umano sia per quelli dei bot. Ritorna gli scismi
    // che hanno davvero cambiato qualcosa (per log/test).
    function applySchisms(turn) {
        if (typeof Religions === 'undefined') return [];
        const svg = mapSvg();
        if (!svg) return [];
        const paths = provincePaths(svg);
        const fired = Religions.schismsAt(turn);

        const done = [];
        if (fired.length) {
            // Centro di ogni provincia, una volta sola: le regole degli scismi
            // filtrano per rettangolo sul centro.
            const center = new Map();
            paths.forEach(p => {
                let b = null; try { b = p.getBBox(); } catch (e) { b = null; }
                center.set(p, b ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : { x: 0, y: 0 });
            });

            fired.forEach(sc => {
                let changed = 0;
                (sc.rules || []).forEach(rule => {
                    const scoped = !!(rule.rects || rule.names);
                    paths.forEach(p => {
                        // Una provincia PROPRIA non si scisma per GEOGRAFIA: la
                        // sua sorte è legata alla Capitale del suo regno, e ci
                        // pensa syncKingdomFaiths qui sotto. ECCEZIONE: la
                        // provincia che OSPITA il seggio — è lei la fonte della
                        // fede di stato, quindi è lei che deve rispondere alla
                        // geografia (anche quando il seggio sta su una terra
                        // conquistata: presa a un nemico e promossa, o
                        // traslocata su una Città di conquista). Solo le terre
                        // di nessuno (nessun proprietario) restano pura geografia.
                        if (p.getAttribute('data-owner') && !isCapitalSeat(p)) return;
                        if (religionKeyOf(p) !== rule.from) return;
                        if (scoped) {
                            const c = center.get(p);
                            const inRect = rule.rects && rule.rects.some(r =>
                                c.x >= r[0] && c.x <= r[2] && c.y >= r[1] && c.y <= r[3]);
                            const inNames = rule.names && rule.names.indexOf(provinceLabel(p)) >= 0;
                            if (!inRect && !inNames) return;
                        }
                        p.setAttribute('data-religione', rule.to);
                        changed++;
                    });
                });
                if (changed) done.push(sc);
            });
        }

        // Ad ogni giro, scisma o no: riallinea OGNI provincia propria alla fede
        // di stato corrente del suo regno (vedi syncKingdomFaiths).
        const synced = syncKingdomFaiths(paths);

        if (done.length || synced) refreshMapDisplay();
        if (done.length) {
            // Uno scisma è una cronaca GLOBALE e va mostrato a TUTTI, all'apertura
            // del proprio turno — non solo sul browser che ha chiuso il giro (dove
            // applySchisms gira). Perciò si ACCODA a player.eventiAvvisi di ogni
            // regno, come gli eventi storici (📣 Aggiornamenti in player-board), invece di chiamare showFoundation qui
            // — che lo mostrerebbe a un solo client e una volta sola. Il canale
            // viaggia nel salvataggio e nello snapshot, quindi ogni client lo riceve.
            done.forEach(sc => {
                PLAYERS.forEach(p => {
                    if (!Array.isArray(p.eventiAvvisi)) p.eventiAvvisi = [];
                    p.eventiAvvisi.push({ letto: false, turno: turn, tipo: 'scisma',
                        titolo: sc.titolo, testo: sc.testo, nota: sc.nota });
                });
            });
        }
        return done;
    }

    // UNA PERGAMENA NON NE CANCELLA UN'ALTRA (bug del SRI, 2026-12-04): prima
    // ogni showFoundation rimuoveva quella già aperta, e nello stesso render la
    // peste veniva coperta da un avviso di patto o di manutenzione — segnata
    // letta, mai vista. Ora, se una pergamena è aperta, la nuova va IN FILA e
    // compare quando il giocatore chiude quella davanti. La stessa pergamena
    // (stesso tipo/titolo/testo) non si accoda due volte: render gira a ogni
    // snapshot e la richiederebbe di nuovo.
    const foundationQueue = [];
    const foundationKey = i => (i.tipo || '') + '|' + (i.titolo || '') + '|' + (i.testo || '');
    function showFoundation(info) {
        if (!info) return;
        const old = document.getElementById('ui-foundation');
        if (old) {
            const k = foundationKey(info);
            if (old._ufKey !== k && !foundationQueue.some(q => foundationKey(q) === k)) foundationQueue.push(info);
            return;
        }

        const wrap = document.createElement('div');
        wrap.id = 'ui-foundation';
        wrap._ufKey = foundationKey(info);
        wrap.innerHTML =
            '<div class="uf-scroll">' +
            // ✕ sempre in vista in cima (richiesta dell'utente): una lettera
            // lunga del Papa, da telefono, copriva lo schermo e il "Così sia"
            // finiva in fondo. Il testo scorre dentro il foglio.
            '<button type="button" class="uf-x" title="Chiudi" aria-label="Chiudi">✕</button>' +
            '<div class="uf-rod"></div>' +
            '<div class="uf-sheet">' +
            '<div class="uf-eyebrow"></div>' +
            '<div class="uf-year"></div>' +
            '<div class="uf-title"></div>' +
            '<div class="uf-text"></div>' +
            '<div class="uf-note"></div>' +
            '<div class="uf-actions"><button type="button" class="uf-ok">Così sia</button></div>' +
            '</div>' +
            '<div class="uf-rod"></div>' +
            '</div>';

        const scroll = wrap.querySelector('.uf-scroll');
        if (info.colore) scroll.style.setProperty('--kingdom', info.colore);
        if (info.tipo) scroll.classList.add('uf-' + info.tipo);
        wrap.querySelector('.uf-eyebrow').textContent = info.occhiello ||
            FOUNDATION_EYEBROW[info.tipo] ||
            ('Cronaca' + (info.regno ? ' del regno di ' + info.regno : ''));
        wrap.querySelector('.uf-year').textContent = 'Anno Domini ' + info.anno;
        wrap.querySelector('.uf-title').textContent = info.titolo || '';
        wrap.querySelector('.uf-text').textContent = info.testo || '';
        wrap.querySelector('.uf-note').textContent = info.nota || '';

        // `classe` marca la pergamena (chi l'ha aperta la riconosce in pagina);
        // `onClose` gira UNA volta quando il giocatore la chiude davvero
        // (✕, "Così sia", Invio/Esc o clic fuori) — non quando appare.
        if (info.classe) scroll.classList.add(info.classe);
        let chiusa = false;
        // `onOk` gira solo con «Così sia» (o Invio): è la spunta di 📣 Aggiornamenti.
        const close = (ok) => {
            if (chiusa) return;
            chiusa = true;
            document.removeEventListener('keydown', onKey);
            wrap.remove();
            if (ok === true && typeof info.onOk === 'function') {
                try { info.onOk(); } catch (e) { console.error('showFoundation onOk:', e); }
            }
            if (typeof info.onClose === 'function') {
                try { info.onClose(); } catch (e) { console.error('showFoundation onClose:', e); }
            }
            // La prossima in fila; se la fila è vuota, la plancia si ridisegna
            // e srotola le pergamene che aspettavano dietro questa.
            if (foundationQueue.length) { showFoundation(foundationQueue.shift()); return; }
            if (window.Risiko && typeof window.Risiko.onRefresh === 'function') {
                try { window.Risiko.onRefresh(); } catch (e) { console.error('showFoundation refresh:', e); }
            }
        };
        function onKey(e) {
            if (e.key === 'Escape' || e.key === 'Enter') {
                e.preventDefault();
                // Con un bottone suo (`okLabel`, es. Riscatta) si agisce solo cliccandolo.
                if (e.key === 'Enter' && info.okLabel) return;
                close(e.key === 'Enter');
            }
        }
        if (info.okLabel) wrap.querySelector('.uf-ok').textContent = info.okLabel;
        wrap.querySelector('.uf-ok').addEventListener('click', () => close(true));
        wrap.querySelector('.uf-x').addEventListener('click', () => close());
        if (info.onOk) wrap.querySelector('.uf-x').title = 'Chiudi (resta da leggere)';
        wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
        document.addEventListener('keydown', onKey);
        document.body.appendChild(wrap);
        // preventScroll: il fuoco va su "Così sia" (Invio chiude) ma il foglio
        // lungo deve aprirsi dall'inizio, non già scorso in fondo.
        try { wrap.querySelector('.uf-ok').focus({ preventScroll: true }); }
        catch (e) { wrap.querySelector('.uf-ok').focus(); }
        wrap.querySelector('.uf-sheet').scrollTop = 0;
    }

    // ============================================================
    // SCENA DELLA BATTAGLIA (§9) — un attacco deve VEDERSI sulla mappa, non solo
    // comparire come riga di testo in un pannello.
    // Tre battute, nell'ordine in cui il giocatore le capisce:
    //   1) FUOCO SPENTO: la mappa si abbassa, restano accese le due province;
    //   2) CARICA: una lama corre dall'attaccante al difensore;
    //   3) IMPATTO: lampo, scossa breve della mappa, e i caduti che si staccano
    //      dai due campi come numeri rossi.
    // Le regole di "game feel" a cui si ispira: hit-stop (un attimo di stasi sul
    // colpo, perché il giocatore registri cosa è successo), screen shake corto e
    // proporzionato all'evento, numeri di danno flottanti che dicono il costo.
    // Tutto in SVG + CSS: nessuna libreria, e con prefers-reduced-motion il CSS
    // spegne i movimenti lasciando i numeri leggibili.
    //
    // DURATE (scelta dell'utente: la scena deve VEDERSI, e l'esito arrivare
    // dopo). Stanno qui, non sparse nei setTimeout della plancia: chi mostra un
    // pop-up dopo una battaglia non deve indovinare quanto dura la scena, chiede
    // `Risiko.battleFxBusy()` e aspetta. BATTLE_FX_SETTLE è il respiro fra la
    // fine della scena e il pop-up: senza, l'avviso piomba sull'ultimo fotogramma.
    // ============================================================

    const BATTLE_FX_MS = 5200;      // quanto dura la scena sulla mappa
    const BATTLE_FX_SETTLE = 900;   // e quanto si aspetta ancora prima dei pop-up

    let battleTimers = [];
    let battleFxUntil = 0;

    // "La scena è ancora in corso (o è appena finita)?" — l'unica risposta,
    // usata dalla plancia per non coprire il colpo con una modale.
    function battleFxBusy() {
        return nowMs() < battleFxUntil;
    }

    function nowMs() {
        return (typeof performance !== 'undefined' && performance.now)
            ? performance.now() : Date.now();
    }

    function clearBattleFx() {
        battleTimers.forEach(clearTimeout);
        battleTimers = [];
        const svg = mapSvg();
        if (svg) {
            svg.querySelectorAll('.battle-fx').forEach(el => el.remove());
            svg.classList.remove('battle-focus');
            svg.querySelectorAll('.battle-attacker, .battle-defender').forEach(p => {
                p.classList.remove('battle-attacker', 'battle-defender');
            });
        }
        const wrap = document.getElementById('map-wrapper');
        if (wrap) wrap.classList.remove('battle-shake');
    }

    function battleLater(fn, ms) { battleTimers.push(setTimeout(fn, ms)); }

    function provinceCenter(path) {
        const b = mainBodyBBox(path);
        if (!b) return null;
        return { x: b.x + b.w / 2, y: b.y + b.h / 2, r: Math.max(1, Math.min(b.w, b.h) / 2) };
    }

    function fxEl(svg, tag, attrs, cls) {
        const el = document.createElementNS(SVG_NS, tag);
        Object.keys(attrs || {}).forEach(k => el.setAttribute(k, attrs[k]));
        el.setAttribute('class', 'battle-fx ' + (cls || ''));
        el.setAttribute('pointer-events', 'none');
        svg.appendChild(el);
        return el;
    }

    // Numero di caduti che sale e svanisce sopra una provincia.
    function fxCasualty(svg, center, n, size, color, delay) {
        if (!n) return;
        const t = fxEl(svg, 'text', {
            x: center.x, y: center.y,
            'text-anchor': 'middle',
            'font-size': size,
            fill: color,
            style: 'animation-delay:' + delay + 'ms'
        }, 'fx-casualty');
        t.textContent = '−' + n;
    }

    // ============================================================
    // FRECCE D'ATTACCO (fase 3) — la mappa deve dire da sola dove si può
    // colpire: dalla provincia di partenza parte una freccia animata verso ogni
    // confinante attaccabile.
    // Stanno in un gruppo a parte (#attack-arrows) appeso in coda all'SVG, non
    // fra le pedine: refreshMapDisplay riscrive `fill` sulle province e
    // renderPiecesForPath rifà i gruppi delle pedine — qualsiasi cosa messa lì
    // dentro verrebbe cancellata. La plancia le ridisegna a ogni render, perché
    // i bersagli cambiano a ogni conquista.
    // ============================================================

    function clearAttackArrows() {
        const g = document.getElementById('attack-arrows');
        if (g) g.remove();
    }

    // kind: 'attacca' (rosse, il caso normale) o 'sposta' (oro): la freccia dice
    // anche CHE COSA succede se si clicca là, non solo dove si può andare.
    function showAttackArrows(fromId, targetIds, kind) {
        clearAttackArrows();
        const svg = mapSvg();
        if (!svg || !fromId || !targetIds || !targetIds.length) return;
        const A = provinceCenter(document.getElementById(fromId));
        if (!A) return;

        const g = document.createElementNS(SVG_NS, 'g');
        g.setAttribute('id', 'attack-arrows');
        if (kind === 'sposta') g.setAttribute('class', 'atk-move');
        g.setAttribute('pointer-events', 'none');
        svg.appendChild(g);

        targetIds.forEach((id, i) => {
            const B = provinceCenter(document.getElementById(id));
            if (!B) return;
            const dx = B.x - A.x, dy = B.y - A.y;
            const len = Math.hypot(dx, dy) || 1;
            const ux = dx / len, uy = dy / len;
            // Parte fuori dal centro e si ferma prima del bersaglio: al centro
            // delle province ci sono le pedine, una freccia lì sopra le copre.
            // I due tagli sono limitati a una frazione della distanza: fra due
            // province grandi e vicine i raggi sommati superano la distanza fra i
            // centri e senza il clamp resta una freccia lunga due pixel.
            const trimA = Math.min(A.r * 0.75, len * 0.28);
            const trimB = Math.min(B.r * 0.85, len * 0.3);
            const shaft = len - trimA - trimB;
            const x1 = A.x + ux * trimA, y1 = A.y + uy * trimA;
            const x2 = B.x - ux * trimB, y2 = B.y - uy * trimB;
            // Spessore e punta scalano sulla freccia, non solo sulle province:
            // su un tratto corto una punta "giusta" diventerebbe una macchia.
            // Lo SPOSTAMENTO le vuole più sottili (scelta dell'utente): è una
            // marcia in casa, non una carica — un filo, non un dardo. La punta
            // segue lo spessore (h dipende da w), quindi si rimpicciolisce da sé.
            const wCap = Math.min(Math.min(A.r, B.r) * 0.16, shaft * 0.16);
            const w = kind === 'sposta'
                ? Math.max(0.32, wCap * 0.5)
                : Math.max(0.6, wCap);
            const delay = (i * 120) + 'ms';

            const line = document.createElementNS(SVG_NS, 'line');
            line.setAttribute('class', 'atk-arrow');
            line.setAttribute('x1', x1); line.setAttribute('y1', y1);
            line.setAttribute('x2', x2); line.setAttribute('y2', y2);
            line.setAttribute('stroke-width', w);
            line.setAttribute('stroke-dasharray', (w * 2.2) + ' ' + (w * 1.8));
            line.style.animationDelay = delay;
            g.appendChild(line);

            // Punta: triangolo pieno sulla fine della linea.
            const h = Math.min(w * 3.2, shaft * 0.5);
            const px = -uy, py = ux;                       // perpendicolare
            const head = document.createElementNS(SVG_NS, 'polygon');
            head.setAttribute('class', 'atk-arrow-head');
            head.setAttribute('points', [
                x2 + ',' + y2,
                (x2 - ux * h + px * h * 0.6) + ',' + (y2 - uy * h + py * h * 0.6),
                (x2 - ux * h - px * h * 0.6) + ',' + (y2 - uy * h - py * h * 0.6)
            ].join(' '));
            head.style.animationDelay = delay;
            g.appendChild(head);
        });
    }

    // ============================================================
    // BERSAGLI CLICCABILI SULLA MAPPA — è la mappa a dire dove si può agire.
    // Le frecce dicono la direzione; questo dice CHE COSA SI PUÒ CLICCARE
    // dipingendo un RETINO (righe diagonali nel colore della fase) DENTRO la
    // provincia, come una zona segnata su una carta militare. Scelta dell'utente:
    // il vecchio contorno spesso (1,5 su bordi da 0,25) fra due bersagli
    // confinanti si saldava in una banda che non era di nessuno dei due —
    // confusionario. Il retino sta dentro ed è ritagliato sul poligono, quindi
    // non sconfina mai nel vicino.
    //
    // Tre regole imparate qui:
    //  1. Si dipinge su uno STRATO a parte (#order-marks), non sui path delle
    //     province: refreshMapDisplay riscrive `fill` su ogni provincia a ogni
    //     render e cancellerebbe qualunque cosa messa lì. Lo strato sta sopra le
    //     terre e sotto pedine/risorse (appese in coda), così le guarnigioni
    //     restano leggibili.
    //  2. Il retino è ritagliato con un clipPath sul path della provincia. I
    //     clip si creano UNA volta per id (la geometria non cambia mai) e si
    //     riusano: markTargets gira a ogni render, anche dopo ogni mossa dei bot
    //     (~20 ms di budget in refreshMapDisplay).
    //  3. Il clic resta della plancia: lo strato è `pointer-events:none`, quindi
    //     il clic attraversa e colpisce il path della provincia sotto. La classe
    //     `order-clickable` serve solo al cursore a manina.
    //
    // SPIE (§9.3) e PARTENZE dello spostamento NON prendono il retino: sono
    // decine di province e un retino ovunque farebbe luce dappertutto. Restano
    // un tratto sottile (via classe CSS), leggero apposta.
    // ============================================================

    // Colori di fase del retino: arancio attacco, oro spostamento, verde per la
    // partenza (primo clic dello spostamento), oro chiaro per l'origine di un
    // ordine. Un posto solo, così plancia e disegno non divergono.
    const ORDER_HUE = {
        attacca: { line: '#ff7a45', edge: '#ff7a45' },
        sposta:  { line: '#ffd479', edge: '#e8b530' },
    };

    // Il retino (pattern di righe diagonali) si costruisce una volta per fase e
    // vive nei defs. userSpaceOnUse: le righe sono in coordinate mappa, quindi
    // scalano da sé con lo zoom, senza infittirsi o diradarsi.
    const orderPatterns = {};
    function orderHatch(kind) {
        if (orderPatterns[kind]) return orderPatterns[kind];
        const svg = mapSvg();
        let defs = svg.querySelector('#order-defs');
        if (!defs) {
            defs = document.createElementNS(SVG_NS, 'defs');
            defs.setAttribute('id', 'order-defs');
            svg.insertBefore(defs, svg.firstChild);
        }
        const id = 'order-hatch-' + kind;
        const col = (ORDER_HUE[kind] || ORDER_HUE.attacca).line;
        const pat = document.createElementNS(SVG_NS, 'pattern');
        pat.setAttribute('id', id);
        pat.setAttribute('width', '1.6');
        pat.setAttribute('height', '1.6');
        pat.setAttribute('patternUnits', 'userSpaceOnUse');
        pat.setAttribute('patternTransform', 'rotate(45)');
        const bg = document.createElementNS(SVG_NS, 'rect');
        bg.setAttribute('width', '1.6'); bg.setAttribute('height', '1.6');
        bg.setAttribute('fill', col); bg.setAttribute('fill-opacity', '.12');
        const ln = document.createElementNS(SVG_NS, 'line');
        ln.setAttribute('x1', '0'); ln.setAttribute('y1', '0');
        ln.setAttribute('x2', '0'); ln.setAttribute('y2', '1.6');
        ln.setAttribute('stroke', col); ln.setAttribute('stroke-width', '.35');
        ln.setAttribute('stroke-opacity', '.55');
        pat.appendChild(bg); pat.appendChild(ln);
        defs.appendChild(pat);
        orderPatterns[kind] = id;
        return id;
    }

    // Un clipPath sul poligono della provincia, così il retino resta dentro. La
    // geometria non cambia mai: si crea una volta per id e si riusa.
    const orderClips = new Set();
    function orderClip(path) {
        const id = 'order-clip-' + path.id;
        if (orderClips.has(id)) return id;
        const svg = mapSvg();
        let defs = svg.querySelector('#order-clip-defs');
        if (!defs) {
            defs = document.createElementNS(SVG_NS, 'defs');
            defs.setAttribute('id', 'order-clip-defs');
            svg.insertBefore(defs, svg.firstChild);
        }
        const cp = document.createElementNS(SVG_NS, 'clipPath');
        cp.setAttribute('id', id);
        const clone = document.createElementNS(SVG_NS, 'path');
        clone.setAttribute('d', path.getAttribute('d'));
        cp.appendChild(clone);
        defs.appendChild(cp);
        orderClips.add(id);
        return id;
    }

    // Lo strato dei marchi: sopra le terre (#map-group), sotto i marker appesi in
    // coda. pointer-events:none, così il clic passa alla provincia sotto.
    function orderLayer(svg) {
        let layer = svg.querySelector('#order-marks');
        if (!layer) {
            layer = document.createElementNS(SVG_NS, 'g');
            layer.setAttribute('id', 'order-marks');
            layer.setAttribute('pointer-events', 'none');
            const land = svg.querySelector('#map-group');
            if (land && land.nextSibling) svg.insertBefore(layer, land.nextSibling);
            else svg.appendChild(layer);
        }
        return layer;
    }

    // Il retino di un bersaglio: la velatura a righe + un filo di bordo interno
    // che lo definisce. Tutto ritagliato dentro il poligono.
    function paintHatch(layer, path, kind) {
        const clip = 'url(#' + orderClip(path) + ')';
        const hue = ORDER_HUE[kind] || ORDER_HUE.attacca;
        const fill = document.createElementNS(SVG_NS, 'path');
        fill.setAttribute('d', path.getAttribute('d'));
        fill.setAttribute('fill', 'url(#' + orderHatch(kind) + ')');
        fill.setAttribute('clip-path', clip);
        layer.appendChild(fill);
        const edge = document.createElementNS(SVG_NS, 'path');
        edge.setAttribute('d', path.getAttribute('d'));
        edge.setAttribute('fill', 'none');
        edge.setAttribute('stroke', hue.edge);
        edge.setAttribute('stroke-width', '0.9');
        edge.setAttribute('stroke-linejoin', 'round');
        edge.setAttribute('clip-path', clip);
        layer.appendChild(edge);
    }

    // Un filo di bordo interno, senza retino: per l'origine di un ordine (oro) e
    // per le partenze dello spostamento (verde). Leggeri apposta.
    function paintEdge(layer, path, color, width) {
        const edge = document.createElementNS(SVG_NS, 'path');
        edge.setAttribute('d', path.getAttribute('d'));
        edge.setAttribute('fill', 'none');
        edge.setAttribute('stroke', color);
        edge.setAttribute('stroke-width', String(width));
        edge.setAttribute('stroke-linejoin', 'round');
        edge.setAttribute('clip-path', 'url(#' + orderClip(path) + ')');
        layer.appendChild(edge);
    }

    let markedTargets = [];     // province con classi CSS (cursore, spie): da ripulire

    function clearTargets() {
        markedTargets.forEach(p =>
            p.classList.remove('order-clickable', 'order-spy', 'order-far', 'order-far-mov', 'order-sea'));
        markedTargets = [];
        const layer = document.querySelector('#order-marks');
        if (layer) layer.textContent = '';
    }

    // `lieve`: mete a decine (un Veliero) — contorno via classe CSS, niente retino.
    function markTargets(fromId, ids, kind, lieve) {
        clearTargets();
        const svg = mapSvg();
        if (!svg) return;

        // SPIE (§9.3): decine di mete, nessuna partenza. Restano un tratto
        // tratteggiato leggero (classe CSS), non un retino che accenderebbe
        // mezzo mondo.
        if (kind === 'spia') {
            (ids || []).forEach(id => {
                const p = document.getElementById(id);
                if (!p) return;
                p.classList.add('order-spy', 'order-clickable');
                markedTargets.push(p);
            });
            return;
        }

        const layer = orderLayer(svg);

        // ANTEPRIMA DELLA PORTATA via mare: si guarda, non si ordina niente.
        if (kind === 'mare') {
            const da = fromId && document.getElementById(fromId);
            if (da) paintEdge(layer, da, '#ffe9a8', 0.9);
            (ids || []).forEach(id => {
                const p = document.getElementById(id);
                if (!p || p === da) return;
                p.classList.add('order-sea');
                markedTargets.push(p);
            });
            return;
        }

        // PARTENZE dello spostamento (primo clic): province DA CUI si può muovere,
        // spesso molte. Filo verde sottile, niente retino — non sono mete.
        if (kind === 'partenza') {
            (ids || []).forEach(id => {
                const p = document.getElementById(id);
                if (!p) return;
                paintEdge(layer, p, '#a8cf83', 0.7);
                p.classList.add('order-clickable');
                markedTargets.push(p);
            });
            return;
        }

        // ATTACCO / SPOSTAMENTO: il retino sui bersagli, un filo d'oro sull'origine.
        // Una voce di `ids` può essere una stringa (il colore è quello della fase)
        // oppure {id, kind}: serve alla fase d'attacco, dove le province di un
        // ALLEATO si accendono col retino d'oro dello spostamento invece che con
        // l'arancio della carica (§Diplomazia, marciare in aiuto). Il colore dice
        // subito che quel confine non è un fronte.
        const from = fromId && document.getElementById(fromId);
        if (from) paintEdge(layer, from, '#ffe9a8', 0.9);
        (ids || []).forEach(v => {
            const id = (v && v.id) || v;
            const k = (v && v.kind) || kind;
            const p = document.getElementById(id);
            if (!p || p === from) return;
            if (lieve) p.classList.add(k === 'sposta' ? 'order-far-mov' : 'order-far');
            else paintHatch(layer, p, k === 'sposta' ? 'sposta' : 'attacca');
            p.classList.add('order-clickable');
            markedTargets.push(p);
        });
    }

    // ============================================================
    // I CONFINI COI REGNI DI GIOCATORI (richiesta dell'utente)
    //
    // "sulla mappa sempre visibile, sarebbe bello fossero evidenziati i confini
    //  con regni di giocatori": le province ALTRUI che toccano le tue si segnano
    // col colore di chi le possiede — un filo tratteggiato e un alone morbido
    // dentro il poligono. Serve a vedere a colpo d'occhio dove finisce il tuo
    // regno e comincia quello di un altro, senza aprire nulla.
    //
    // Vive su uno STRATO SUO (#border-marks) e non su #order-marks: quello lo
    // azzera markTargets a ogni fase, e il confine deve restare acceso sempre.
    // Per il resto valgono le stesse tre regole dei retini d'ordine — strato a
    // parte perché refreshMapDisplay riscrive i `fill`, clip riusato per id,
    // pointer-events:none così il clic passa alla provincia sotto.
    //
    // CHI marcare non si decide qui: la plancia passa la lista già filtrata
    // (province visibili, confinanti con le proprie, di regni umani), perché è
    // lei a sapere chi è il giocatore e cosa vede oltre la nebbia.
    // ============================================================
    function borderLayer(svg) {
        let layer = svg.querySelector('#border-marks');
        if (!layer) {
            layer = document.createElementNS(SVG_NS, 'g');
            layer.setAttribute('id', 'border-marks');
            layer.setAttribute('pointer-events', 'none');
            const land = svg.querySelector('#map-group');
            if (land && land.nextSibling) svg.insertBefore(layer, land.nextSibling);
            else svg.appendChild(layer);
        }
        return layer;
    }

    function clearBorders() {
        const layer = document.querySelector('#border-marks');
        if (layer) layer.textContent = '';
    }

    // `list` = [{id, color}]. Restituisce quante ne ha davvero segnate, così la
    // plancia sa se accendere la legenda.
    function markBorders(list) {
        const svg = mapSvg();
        if (!svg) return 0;
        const layer = borderLayer(svg);
        layer.textContent = '';
        let segnate = 0;
        (list || []).forEach(item => {
            const p = item && document.getElementById(item.id);
            if (!p) return;
            const clip = 'url(#' + orderClip(p) + ')';
            const col = item.color || '#c0a062';
            // alone: largo e tenue, tutto ritagliato dentro la provincia — è la
            // banda di frontiera, non un bordo netto.
            const halo = document.createElementNS(SVG_NS, 'path');
            halo.setAttribute('d', p.getAttribute('d'));
            halo.setAttribute('fill', 'none');
            halo.setAttribute('stroke', col);
            halo.setAttribute('stroke-width', '4.2');
            halo.setAttribute('stroke-opacity', '.28');
            halo.setAttribute('stroke-linejoin', 'round');
            halo.setAttribute('clip-path', clip);
            layer.appendChild(halo);
            // il filo tratteggiato: dice "questo confine è di qualcuno", e il
            // tratteggio lo distingue dai retini pieni degli ordini.
            const line = document.createElementNS(SVG_NS, 'path');
            line.setAttribute('d', p.getAttribute('d'));
            line.setAttribute('fill', 'none');
            line.setAttribute('stroke', col);
            line.setAttribute('stroke-width', '1.5');
            line.setAttribute('stroke-dasharray', '4 2.4');
            line.setAttribute('stroke-linejoin', 'round');
            line.setAttribute('clip-path', clip);
            layer.appendChild(line);
            segnate++;
        });
        return segnate;
    }

    // ============================================================
    // LE PROVINCE DI UN OBIETTIVO (§10, richiesta dell'utente)
    //
    // Il foglio 👑 copre la mappa e un obiettivo dice "possiedi N province di
    // un GRUPPO" (NORMANDY_FR, IBERIA…): il giocatore non sa quali siano. Il
    // bottone "Vedi sulla mappa" della card obiettivo (player-board) chiude il
    // foglio e chiama questa: accende quelle province e le inquadra.
    //
    // Strato SUO, persistente, come #border-marks e non #order-marks — quello
    // lo azzera il render a ogni fase, questo deve restare acceso mentre si
    // guarda. Lo spegne il primo clic sulla mappa (listener in player-board).
    // Valgono le stesse tre regole degli altri retini: strato a parte perché
    // refreshMapDisplay riscrive i fill, clip riusato per id, pointer-events
    // none così il clic passa alla provincia sotto.
    // ============================================================
    function objectiveLayer(svg) {
        let layer = svg.querySelector('#objective-marks');
        if (!layer) {
            layer = document.createElementNS(SVG_NS, 'g');
            layer.setAttribute('id', 'objective-marks');
            layer.setAttribute('pointer-events', 'none');
            const land = svg.querySelector('#map-group');
            if (land && land.nextSibling) svg.insertBefore(layer, land.nextSibling);
            else svg.appendChild(layer);
        }
        return layer;
    }

    function clearObjectiveSpot() {
        const layer = document.querySelector('#objective-marks');
        if (layer) layer.textContent = '';
    }

    // Accende gli id passati (le province del gruppo dell'obiettivo) e le
    // inquadra. Ritaglia dentro il poligono un velo d'oro + un filo netto, così
    // si legge "questo è il gruppo" senza sconfinare. Non guarda la nebbia: sono
    // i CONTORNI a illuminarsi, non le guarnigioni — e i contorni sono pubblici.
    function spotlightObjective(ids) {
        const svg = mapSvg();
        if (!svg) return 0;
        const layer = objectiveLayer(svg);
        layer.textContent = '';
        const validi = (ids || []).filter(id => document.getElementById(id));
        validi.forEach(id => {
            const p = document.getElementById(id);
            const clip = 'url(#' + orderClip(p) + ')';
            const d = p.getAttribute('d');
            const addPath = (attrs) => {
                const el = document.createElementNS(SVG_NS, 'path');
                el.setAttribute('d', d);
                el.setAttribute('clip-path', clip);
                el.setAttribute('class', 'obj-spot');
                el.setAttribute('stroke-linejoin', 'round');
                Object.keys(attrs).forEach(k => el.setAttribute(k, attrs[k]));
                layer.appendChild(el);
            };
            // Deve leggersi su QUALSIASI colore di provincia (l'oro tenue sparisce
            // sul giallo): un velo dorato, poi un bordo interno a due strati —
            // un casing scuro sotto e un filo oro brillante sopra — così il segno
            // stacca sia sulle terre chiare sia su quelle scure. La pulsazione
            // (CSS .obj-spot) fa il resto: l'occhio trova ciò che lampeggia.
            addPath({ fill: '#ffcf5e', 'fill-opacity': '.28' });
            addPath({ fill: 'none', stroke: '#2a1c08', 'stroke-width': '6', 'stroke-opacity': '.55' });
            addPath({ fill: 'none', stroke: '#ffe08a', 'stroke-width': '3', 'stroke-opacity': '1' });
        });
        if (validi.length && mapView) mapView.fitToProvinces(validi);
        return validi.length;
    }

    // Un giro del mondo in pixel dello schermo, allo zoom di adesso.
    function worldPx() {
        const svg = mapSvg(), m = svg && svg.getScreenCTM();
        return m ? m.a * WORLD_W : 0;
    }

    // Posizione della provincia in pixel dentro #map-wrapper: serve alla plancia
    // per ancorare il cursore di schieramento HTML sopra la mappa. In pixel e non
    // in coordinate SVG apposta — l'overlay è HTML, non entra nel viewBox.
    function provinceScreenPos(id) {
        const path = document.getElementById(id);
        const wrap = document.getElementById('map-wrapper');
        if (!path || !wrap || !path.getBoundingClientRect) return null;
        const b = path.getBoundingClientRect();
        const w = wrap.getBoundingClientRect();
        if (!b.width && !b.height) return null;
        // Il cursore va sopra la provincia, non sopra il centro del suo rettangolo:
        // sulle province a mezzaluna quello cade in mare. Stessa ancora delle pedine,
        // riportata in pixel con la matrice dello schermo.
        let px = b.left + b.width / 2, py = b.top + b.height / 2;
        const a = MapAnchors.landAnchor(path);
        const ctm = path.getScreenCTM && path.getScreenCTM();
        if (a && ctm) {
            px = ctm.a * a.x + ctm.c * a.y + ctm.e;
            py = ctm.b * a.x + ctm.d * a.y + ctm.f;
        }
        // Mondo continuo: se la provincia vera è fuori dalla cornice può vedersi
        // la sua copia, un giro più in là.
        const giro = worldPx();
        let dx = 0;
        if (giro) [-giro, giro].forEach(g => {
            if ((px < w.left || px > w.right) && px + g >= w.left && px + g <= w.right) dx = g;
        });
        return {
            x: px + dx - w.left,
            y: py - w.top,
            w: b.width, h: b.height,
            visible: b.right + dx > w.left && b.left + dx < w.right && b.bottom > w.top && b.top < w.bottom
        };
    }

    // info: l'oggetto restituito da GameActions.attack.
    function playBattleFx(info) {
        const svg = mapSvg();
        if (!svg || !info || !info.fromId || !info.toId) return;
        const from = document.getElementById(info.fromId);
        const to = document.getElementById(info.toId);
        if (!from || !to) return;
        const A = provinceCenter(from), B = provinceCenter(to);
        if (!A || !B) return;

        clearBattleFx();

        const dist = Math.max(1, Math.hypot(B.x - A.x, B.y - A.y));
        // Il segno è più GRANDE di prima (richiesta dell'utente: la scena si
        // deve vedere). Il tetto resta il raggio libero delle due province — se
        // no, su due province piccole l'impatto uscirebbe fuori dai loro confini
        // e non si capirebbe più chi le sta prendendo.
        const unit = Math.max(4.5, Math.min(dist * 0.13, Math.min(A.r, B.r) * 1.25));
        // Conquistata, oppure l'esito intermedio del primo attacco (§9) se è andato bene.
        const vinta = !!info.conquistata || !!(info.intermedio && info.vittoria);

        // Le urla partono con la carica, non con l'esito: è il momento in cui
        // l'ordine è dato. Il grido è più grosso quando l'assalto è grosso.
        if (window.RisikoAudio) {
            const uomini = info.engaged || 0;   // quanti uomini sono partiti davvero
            window.RisikoAudio.battleCry({ scala: Math.min(1, uomini / 20) });
        }

        battleFxUntil = nowMs() + BATTLE_FX_MS + BATTLE_FX_SETTLE;

        svg.classList.add('battle-focus');
        from.classList.add('battle-attacker');
        to.classList.add('battle-defender');

        // 1) la traiettoria della carica: si "scrive" da attaccante a difensore
        const line = fxEl(svg, 'line', {
            x1: A.x, y1: A.y, x2: B.x, y2: B.y,
            stroke: info.coloreAttaccante || '#e0c097',
            'stroke-width': Math.max(1.4, unit * 0.34),
            'stroke-linecap': 'round',
            pathLength: 100
        }, 'fx-charge');
        line.style.stroke = info.coloreAttaccante || '#e0c097';

        // Le lame che corrono lungo la traiettoria (CSS: translate da 0 a
        // dx/dy). Sono TRE, sfalsate: una sola lama era un puntino che passava,
        // tre sono un'ondata — e lo sfalsamento si legge come una colonna in
        // marcia invece che come un colpo secco.
        [0, 170, 330].forEach((ritardo, i) => {
            const blade = fxEl(svg, 'text', {
                x: A.x, y: A.y,
                'text-anchor': 'middle',
                'dominant-baseline': 'central',
                'font-size': unit * (i === 0 ? 2.6 : 1.9),
                // due animazioni (corsa, poi dissolvenza): due ritardi, e il
                // secondo è il primo più la durata della corsa (1s nel CSS).
                style: 'animation-delay:' + ritardo + 'ms, ' + (ritardo + 1020) + 'ms'
            }, 'fx-blade');
            blade.textContent = '⚔';
            blade.style.setProperty('--dx', (B.x - A.x) + 'px');
            blade.style.setProperty('--dy', (B.y - A.y) + 'px');
            // le due lame di scorta viaggiano di fianco alla prima, non sopra
            if (i) blade.setAttribute('opacity', '.75');
        });

        // 2) impatto sul difensore: tre onde d'urto + lampo della provincia
        battleLater(() => {
            [0, 170, 340].forEach((d, i) => {
                const c = fxEl(svg, 'circle', {
                    cx: B.x, cy: B.y, r: unit * 1.3,
                    fill: 'none',
                    stroke: vinta ? '#ffd479' : '#ff8a8a',
                    'stroke-width': Math.max(1.2, unit * 0.26),
                    style: 'animation-delay:' + d + 'ms'
                }, 'fx-blast');
                if (i) c.setAttribute('opacity', (0.75 - i * 0.2).toFixed(2));
            });
            to.classList.add(vinta ? 'battle-hit' : 'battle-held');
            const wrap = document.getElementById('map-wrapper');
            if (wrap) {
                wrap.classList.add('battle-shake');
                battleLater(() => wrap.classList.remove('battle-shake'), 780);
            }
        }, 1000);

        // 3) il conto dei caduti, uno per campo: è la parte che resta impressa
        battleLater(() => {
            fxCasualty(svg, A, info.perditeAttaccante, unit * 0.95, '#ff9b9b', 0);
            fxCasualty(svg, B, info.perditeDifensore, unit * 0.95, '#ff9b9b', 260);
        }, 1250);

        // 4) il verdetto, staccato dai caduti: prima si legge quanto è costata,
        // poi com'è finita. Arriva tardi apposta — è l'esito, e l'esito deve
        // farsi aspettare.
        battleLater(() => {
            const esito = fxEl(svg, 'text', {
                x: B.x, y: B.y + unit * 1.5,
                'text-anchor': 'middle',
                // MOLTO più piccolo (regola dell'utente): a unit*2.3 il
                // verdetto era largo quanto mezzo continente e copriva le
                // province attorno a quella contesa.
                'font-size': unit * 0.65,
                fill: vinta ? '#ffd479' : '#cfe8cf'
            }, 'fx-verdict');
            esito.textContent = info.conquistata ? 'CONQUISTATA' : vinta ? 'VITTORIA' : 'SCONFITTA';
        }, 1750);

        // 5) CONQUISTA A INCHIOSTRO: se la provincia cade, il colore del
        //    vincitore si "versa" su di essa allargandosi dal lato da cui è
        //    entrato l'assalto. Parte con l'impatto; sotto, la provincia vera ha
        //    già il colore nuovo, quindi quando il clone sparisce con la scena
        //    non c'è stacco.
        if (info.conquistata) {
            battleLater(() => inkConquest(svg, to, A, B, info.coloreAttaccante), 1150);
        }

        battleLater(() => {
            to.classList.remove('battle-hit', 'battle-held');
            clearBattleFx();
        }, BATTLE_FX_MS);
    }

    // ============================================================
    // CONQUISTA A INCHIOSTRO (#5) e MARCIA DELLO SPOSTAMENTO (#6).
    // Stessa filosofia della scena di battaglia: overlay puri in SVG+CSS, sopra
    // la mappa dov'è già, che si tolgono da soli. Non toccano né le pedine vere
    // né refreshMapDisplay.
    // ============================================================

    let inkSeq = 0;
    // Clone INERTE del poligono conquistato, riempito del colore del vincitore e
    // svelato da un cerchio di clip che cresce dal punto d'ingresso.
    function inkConquest(svg, toPath, A, B, color) {
        if (!svg || !toPath || !B) return;
        const bb = mainBodyBBox(toPath);
        const diag = bb ? Math.hypot(bb.w, bb.h) : (B.r * 3);
        // Punto d'ingresso: dal centro della preda verso l'attaccante, sul bordo
        // — così l'inchiostro entra dal lato dell'assalto, non dal centro.
        let ex = B.x, ey = B.y;
        if (A) {
            const dx = A.x - B.x, dy = A.y - B.y, d = Math.hypot(dx, dy) || 1;
            ex = B.x + dx / d * (B.r * 0.9);
            ey = B.y + dy / d * (B.r * 0.9);
        }
        const cid = 'conq-clip-' + (++inkSeq);
        const clip = document.createElementNS(SVG_NS, 'clipPath');
        clip.id = cid;
        clip.setAttribute('clipPathUnits', 'userSpaceOnUse');
        clip.setAttribute('class', 'battle-fx');
        const circ = document.createElementNS(SVG_NS, 'circle');
        circ.setAttribute('cx', ex.toFixed(2));
        circ.setAttribute('cy', ey.toFixed(2));
        circ.setAttribute('r', 0);
        circ.setAttribute('class', 'conq-ink-clip');
        circ.style.setProperty('--conq-r', (diag * 1.1).toFixed(1) + 'px');
        clip.appendChild(circ);
        svg.appendChild(clip);

        const clone = toPath.cloneNode(true);
        clone.removeAttribute('id');
        clone.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
        // Niente class="state": provincePaths non deve mai pescarlo, e
        // refreshMapDisplay non deve riscrivergli il fill.
        clone.setAttribute('class', 'battle-fx conq-ink');
        clone.removeAttribute('filter');
        clone.setAttribute('fill', color || '#caa44a');
        clone.style.fill = color || '#caa44a';
        clone.setAttribute('pointer-events', 'none');
        clone.setAttribute('clip-path', 'url(#' + cid + ')');
        svg.appendChild(clone);

        // Si toglie da solo (la provincia vera sotto ha già il colore nuovo).
        // In una battaglia anche clearBattleFx lo spazza via con la scena: un
        // doppio remove su un nodo già tolto non fa danno.
        setTimeout(() => { clone.remove(); clip.remove(); }, 2200);
    }

    // Versione pubblica, per una conquista fuori dalla scena di battaglia.
    function playConquestFx(info) {
        const svg = mapSvg();
        if (!svg || !info || !info.toId) return;
        const to = document.getElementById(info.toId);
        if (!to) return;
        const B = provinceCenter(to);
        const A = info.fromId ? provinceCenter(document.getElementById(info.fromId)) : null;
        inkConquest(svg, to, A, B, info.coloreAttaccante);
    }

    let moveTimers = [];
    function clearMoveFx() {
        moveTimers.forEach(clearTimeout);
        moveTimers = [];
        const svg = mapSvg();
        if (svg) svg.querySelectorAll('.move-fx').forEach(el => el.remove());
    }

    // MARCIA: una piccola colonna di fanti scivola dalla partenza all'arrivo. Il
    // colore lo ricava dalle pedine già arrivate (pieceColorOf della meta), così
    // un rinforzo a un alleato marcia col colore dell'alleato. Overlay puro: le
    // pedine vere refreshMapDisplay le ha già messe a destinazione.
    function playMoveFx(fromId, toId) {
        const svg = mapSvg();
        if (!svg) return;
        const fromP = document.getElementById(fromId), toP = document.getElementById(toId);
        if (!fromP || !toP) return;
        const A = MapAnchors.landAnchor(fromP) || provinceCenter(fromP);
        const B = MapAnchors.landAnchor(toP) || provinceCenter(toP);
        if (!A || !B) return;
        clearMoveFx();
        injectPieceDefs(svg);
        const col = pieceColorOf(toP) || '#caa44a';
        const size = Math.max(PIECE_SIZE_MIN, PIECE_SIZE * 0.92);
        const dx = B.x - A.x, dy = B.y - A.y;
        const len = Math.hypot(dx, dy) || 1;
        const px = -dy / len, py = dx / len;     // versore perpendicolare: sfalsa la colonna

        // Scia tenue nella direzione della marcia.
        const trail = document.createElementNS(SVG_NS, 'line');
        trail.setAttribute('x1', A.x.toFixed(2)); trail.setAttribute('y1', A.y.toFixed(2));
        trail.setAttribute('x2', B.x.toFixed(2)); trail.setAttribute('y2', B.y.toFixed(2));
        trail.setAttribute('stroke', col);
        trail.setAttribute('stroke-width', Math.max(0.6, size * 0.14).toFixed(2));
        trail.setAttribute('stroke-linecap', 'round');
        trail.setAttribute('stroke-dasharray', '1 3');
        trail.setAttribute('class', 'move-fx move-trail');
        trail.setAttribute('pointer-events', 'none');
        svg.appendChild(trail);

        [-1, 0, 1].forEach((off, i) => {
            const ox = px * off * size * 0.7, oy = py * off * size * 0.7;
            const use = document.createElementNS(SVG_NS, 'use');
            use.setAttribute('href', '#pc-soldato');
            use.setAttributeNS(XLINK_NS, 'href', '#pc-soldato');
            use.setAttribute('x', (A.x - size / 2 + ox).toFixed(2));
            use.setAttribute('y', (A.y - size / 2 + oy).toFixed(2));
            use.setAttribute('width', size.toFixed(2));
            use.setAttribute('height', size.toFixed(2));
            use.setAttribute('class', 'move-fx fx-march');
            use.setAttribute('pointer-events', 'none');
            use.style.color = col;
            use.style.setProperty('--dx', dx.toFixed(1) + 'px');
            use.style.setProperty('--dy', dy.toFixed(1) + 'px');
            use.style.animationDelay = (i * 90) + 'ms';
            svg.appendChild(use);
        });
        moveTimers.push(setTimeout(clearMoveFx, 1200));
    }

    // ============================================================
    // CAROVANE DEL COMMERCIO (§7) — quando parte una proposta o si chiude uno
    // scambio, una carovana parte dal Mercato del mittente verso il regno
    // destinatario. Stessa filosofia della scena della battaglia: solo SVG +
    // CSS, disegna dove le province già stanno e NON muove la telecamera.
    // SOLO LA DIREZIONE (regola dell'utente): la carovana mostra da che parte
    // va, MAI la provincia d'arrivo. Esce dal Mercato lungo la direzione della
    // meta e svanisce per strada, in mare aperto — vale anche quando la meta
    // sarebbe visibile: dove va una carovana diplomatica non è un'informazione
    // che si regala guardando l'animazione. Con toId nullo (scambio con la
    // banca) punta verso il largo. Gli elementi sono figli diretti dell'SVG e
    // sopravvivono ai refresh, come le frecce d'attacco e la battaglia.
    // ============================================================

    // Europa vs resto del mondo (Africa/Oriente): sceglie la BESTIA DA SOMA del
    // commercio — mulo in Europa, cammello altrove (richiesta dell'utente). I
    // rettangoli sono in coordinate SVG, misurati sulla mappa: l'Europa
    // continentale (dal Portogallo agli Urali) più la sponda nord del
    // Mediterraneo (Iberia, Italia, Balcani, Grecia). Restano fuori — e quindi
    // cammello — Nord Africa, Levante, Anatolia, Arabia, Persia e l'Oriente.
    const EUROPE_RECTS = [
        [515, 0, 815, 152],
        [545, 152, 700, 200]
    ];
    // La sponda AFRICANA del Mediterraneo (Maghreb e Cirenaica) sta alla stessa
    // latitudine di quella europea e finirebbe nel secondo rettangolo: la si
    // toglie a mano, o le carovane del Nord Africa userebbero il mulo invece del
    // cammello. La sponda europea (Andalusia, Sicilia, Peloponneso) resta più a
    // nord di y≈183 e non è toccata; le isole greche a est stanno oltre x≈672.
    const AFRICA_MED_RECTS = [
        [560, 183, 672, 205]
    ];
    function isEuropeProvince(id) {
        const p = document.getElementById(id);
        const c = p && provinceCenter(p);
        if (!c) return false;
        if (AFRICA_MED_RECTS.some(r => c.x >= r[0] && c.x <= r[2] && c.y >= r[1] && c.y <= r[3])) return false;
        return EUROPE_RECTS.some(r => c.x >= r[0] && c.x <= r[2] && c.y >= r[1] && c.y <= r[3]);
    }

    let tradeTimers = [];

    function clearTradeFx() {
        tradeTimers.forEach(clearTimeout);
        tradeTimers = [];
        const svg = mapSvg();
        if (svg) svg.querySelectorAll('.trade-fx').forEach(el => el.remove());
    }

    function tradeLater(fn, ms) { tradeTimers.push(setTimeout(fn, ms)); }

    // Una tratta: il sentiero tratteggiato che compare e il glifo che ci scorre
    // sopra da A a B (il movimento è tutto nel CSS, via --dx/--dy come fx-blade).
    function tradeCaravanLeg(svg, A, B, glyph, color, delay, size) {
        const trail = document.createElementNS(SVG_NS, 'line');
        trail.setAttribute('class', 'trade-fx trade-trail');
        trail.setAttribute('x1', A.x); trail.setAttribute('y1', A.y);
        trail.setAttribute('x2', B.x); trail.setAttribute('y2', B.y);
        trail.setAttribute('stroke', color);
        trail.setAttribute('stroke-width', Math.max(0.4, size * 0.1));
        trail.setAttribute('stroke-linecap', 'round');
        trail.setAttribute('stroke-dasharray', (size * 0.5) + ' ' + (size * 0.55));
        trail.setAttribute('pointer-events', 'none');
        trail.style.animationDelay = delay + 'ms';
        svg.appendChild(trail);

        const car = document.createElementNS(SVG_NS, 'text');
        car.setAttribute('class', 'trade-fx trade-car');
        car.setAttribute('x', A.x); car.setAttribute('y', A.y);
        car.setAttribute('text-anchor', 'middle');
        car.setAttribute('dominant-baseline', 'central');
        car.setAttribute('font-size', size);
        car.setAttribute('pointer-events', 'none');
        car.style.animationDelay = delay + 'ms';
        car.style.setProperty('--dx', (B.x - A.x) + 'px');
        car.style.setProperty('--dy', (B.y - A.y) + 'px');
        car.textContent = glyph;
        svg.appendChild(car);
    }

    function playTradeFx(fromId, toId, opts) {
        opts = opts || {};
        const svg = mapSvg();
        if (!svg || !fromId) return;
        const from = document.getElementById(fromId);
        if (!from) return;
        const A = provinceCenter(from);
        if (!A) return;

        // La direzione verso cui parte la carovana: verso la meta, o verso il
        // largo per lo scambio con la banca. La provincia d'arrivo NON si mostra:
        // si prende solo il verso e si percorre un tratto di strada limitato,
        // così la carovana svanisce prima di rivelare dove finisce.
        let dir;
        if (opts.abroad || !toId) {
            dir = { x: 1, y: -0.4 };
        } else {
            const to = document.getElementById(toId);
            const c = to && provinceCenter(to);
            if (!c) return;
            dir = { x: c.x - A.x, y: c.y - A.y };
        }
        const d = Math.max(1, Math.hypot(dir.x, dir.y));
        const reach = Math.min(d * 0.5, A.r * 5);
        const B = { x: A.x + dir.x / d * reach, y: A.y + dir.y / d * reach, r: A.r };

        clearTradeFx();
        const size = Math.max(4, Math.min(A.r * 1.4, reach * 0.7));
        tradeCaravanLeg(svg, A, B, opts.glyph || '📜', opts.color || '#e8c56a', 0, size);
        let dur = 1700;
        if (opts.back) {
            tradeCaravanLeg(svg, B, A, opts.back, opts.color2 || opts.color || '#cda24a', 320, size);
            dur = 2200;
        }
        tradeLater(clearTradeFx, dur);
    }

    // ============================================================
    // Superficie pubblica per la plancia giocatore (src/js/player-board.js).
    // app.js resta una singola closure: invece di spezzarlo in moduli, esponiamo
    // qui le poche funzioni che servono da fuori.
    // ============================================================
    window.Risiko = {
        // Chiamata a ogni ridisegno della mappa: la plancia ci aggancia il render.
        onRefresh: null,

        isBoardMode: () => BOARD_MODE,
        isAdmin: () => isAdminMode,
        // Un regno è "preso" da un GIOCATORE VERO quando qualcuno ha aperto il suo
        // link d'invito (presenza condivisa, presenceMap) e non è governato dall'IA.
        // Serve alla plancia per NON far consumare i pop-up di quel regno a un admin
        // che ne sbircia la board col 👁: le pergamene restano in coda per il
        // giocatore vero (vedi ownsBoard in player-board.js).
        isTakenByPlayer: (p) => !!(p && p.invite && presenceMap[p.invite] && !p.bot),
        // Fa avanzare la catena dei bot passando dal LEASE condiviso (una sola
        // sessione guida — §multi-tab). La plancia la chiama al posto di Bot.run().
        driveBots: () => maybeDriveBots(),
        players: () => PLAYERS,
        turn: () => currentTurn,
        focusId: () => selectedTabPlayerId,
        inviteUrlFor,

        playerByInvite(code) {
            if (!code) return null;
            return PLAYERS.find(p => p.invite === code) || null;
        },

        // Entra nel regno del giocatore: nebbia sulle province non sue, pannello
        // Popolarita' attivo, nessun pennello da editor.
        focusPlayer(id) {
            selectedTabPlayerId = id;
            focusEverSet = true;
            selectedPlayer = null;
            selectedResource = null;
            selectedPiece = null;
            syncPlayerControlsVisibility();
            refreshMapDisplay();
        },

        // Un giocatore ha aperto la plancia di questo regno col suo link: lo si
        // segna nella presenza condivisa, così l'editor dell'admin mostra che lo
        // giocherà lui. NON lo scrive l'admin che apre col 👁 per curiosare: si
        // aspetta l'esito dell'auth e si scrive solo se NON si è admin.
        markPresence(player) {
            if (!player || !player.invite || !MultiplayerSync.isConfigured) return;
            MultiplayerSync.authReady.then(() => {
                if (MultiplayerSync.isAdmin) return;
                // Un salvataggio fallito lascia traccia sul doc di presenza di
                // questo giocatore (syncErr): la prossima volta si sa perché.
                if (MultiplayerSync.setDiagCode) MultiplayerSync.setDiagCode(player.invite);
                presenceSelf = { invite: player.invite, playerId: player.id, name: player.name };
                // Aperta la plancia: online subito (anche se in background, la
                // prima visita conta), poi il battito tiene vivo il segnale.
                beatPresence(document.visibilityState === 'visible', true);
                startPresenceBeat();
            });
        },

        // CEDI IL PASSO: due segnali sulla presenza (non sulla partita, che la sta
        // scrivendo chi gioca). `visto` = turno globale che il giocatore ha aperto:
        // il motore non lo scavalca più. `pronto` = ha ceduto ed è tornato: gli tocca
        // appena finisce il regno di turno. Promise<boolean>. Li scrive solo la
        // plancia del giocatore (presenceSelf), mai l'admin che sbircia.
        turnSeen: (p) => !!(p && p.invite && (presenceMap[p.invite] || {}).visto === currentTurn),
        turnReady: (p) => !!(p && p.invite && (presenceMap[p.invite] || {}).pronto === currentTurn),
        markTurnFlag(p, campo) {
            if (!p || !p.invite || (campo !== 'visto' && campo !== 'pronto')) return Promise.resolve(false);
            const segno = { [campo]: currentTurn };
            const qui = () => { presenceMap[p.invite] = Object.assign({}, presenceMap[p.invite], segno); return true; };
            if (!MultiplayerSync.isConfigured) return Promise.resolve(qui());
            if (!presenceSelf || presenceSelf.invite !== p.invite) return Promise.resolve(false);
            return MultiplayerSync.setPresence(p.invite, segno).then(ok => ok ? qui() : false);
        },

        // Interventi admin a partita in corso (creare regni, prendere bot, editti):
        // si edita congelati e le modifiche entrano al prossimo cambio turno.
        beginIntervention, commitIntervention, cancelIntervention,
        isIntervening: () => adminIntervening,
        hasPendingIntervention: () => !!pendingDiff,

        ownedPaths,
        provinceLabel,
        piecesOf,
        countPiece,
        playBattleFx,
        clearBattleFx,
        // Conquista a inchiostro (#5) e marcia dello spostamento (#6).
        playConquestFx,
        playMoveFx,
        clearMoveFx,
        // Quanto dura la scena (e quanto si aspetta ancora prima di un pop-up):
        // la plancia non deve indovinarlo con un numero suo.
        battleFxBusy,
        battleFxMs: () => BATTLE_FX_MS + BATTLE_FX_SETTLE,
        playTradeFx,
        clearTradeFx,
        isEuropeProvince,
        showAttackArrows,
        clearAttackArrows,
        markTargets,
        clearTargets,
        // Confini coi regni di giocatori: strato a parte, resta acceso sempre.
        markBorders,
        clearBorders,
        // Province di un obiettivo (§10): il "Vedi sulla mappa" della card.
        spotlightObjective,
        clearObjectiveSpot,
        provinceScreenPos,
        confirm: askConfirm,
        showFoundation,
        resourceKeyOf,
        getCapitalPathFor,
        computePopularity,
        computeCityPopularities,
        popularityCard: popularityCardEl,
        // Obiettivi di prestigio (§10, binario storico): la valutazione live per
        // la plancia e per l'IA, più le tre letture che servono a
        // GameActions.closeCycle — il contesto con cui il modulo puro valuta e
        // genera, l'archiviazione di un ciclo concluso, il profilo di fine ciclo.
        objectivesFor,
        objectiveContext,
        archiveObjectives,
        objectiveProfile,
        // I fattori misurati (nemiche al confine, guardia, varietà, cibo, tassa):
        // è quel che serve a Popularity.plan per rispondere "quanto costa il
        // livello che voglio?". Lo usa l'IA (js/bot.js) prima di ogni turno.
        popularityFactors,
        save: saveAutoSave,

        // --- religione (js/religions.js) ---
        // Fede di una provincia (per id), religione di stato di un regno, conteggio
        // per famiglia (per gli obiettivi di prestigio), pittura della mappa per
        // fede e applicazione degli scismi (chiamata da game-actions).
        faithOf(id) { const p = document.getElementById(id); return p ? religionKeyOf(p) : ''; },
        stateReligionOf,
        resetReligions,
        // Riallinea ORA ogni provincia propria alla fede di stato del suo regno
        // (la stessa passata che applySchisms fa a ogni giro). La chiama chi
        // sposta, promuove o costruisce una Capitale: da quel momento la fede di
        // stato è un'altra, e l'impero deve seguirla nello stesso istante — non
        // al prossimo giro completo, con la mappa che nel frattempo mente.
        syncStateFaiths() {
            const svg = mapSvg();
            if (!svg) return 0;
            const n = syncKingdomFaiths(provincePaths(svg));
            if (n) refreshMapDisplay();
            return n;
        },
        provincesByFamily,
        applySchisms,
        setMapPaint(mode) {
            mapPaintMode = (mode === 'fede' || mode === 'terreno') ? mode : 'owner';
            refreshMapDisplay();
            return mapPaintMode;
        },
        mapPaint: () => mapPaintMode,

        // Terreno di una provincia (per id): 'chiuso' o 'aperto' (§9, js/terrain.js).
        terrainOf(id) { return terrainKeyOf(document.getElementById(id)); },

        // --- stato di turno (docs/GAME_DESIGN.md §2) ---
        turnoDi: () => turnoDi,
        ordine: () => ordine.slice(),
        primoDelGiro: () => primoDelGiro,
        setTurnState(t, o, primo) {
            // Cambio di attore (fine turno): ricordo chi ESCE, così shouldPushState
            // autorizza la scrittura della transizione anche se il turno entra a un
            // altro browser. Un beginTurn che riscrive lo stesso turnoDi non è una
            // transizione e non tocca il flag.
            if (t !== turnoDi) { hasHandoff = true; handoffFrom = turnoDi; turnProgress++; }
            const cambio = t !== turnoDi;
            turnoDi = t;
            if (o) ordine = o.slice();
            if (typeof primo === 'number') primoDelGiro = primo;
            // Intervento admin in attesa e il turno passa DA QUESTO browser (bot
            // guidati qui, o Fine turno dell'admin): il proprio push torna come eco
            // e applyCloudState lo salta, quindi senza questo l'intervento
            // aspetterebbe la mossa di un giocatore remoto. Si applica a fine
            // endTurn (setTimeout 0), non nel mezzo del passaggio di turno.
            if (cambio && pendingDiff && isInterventionApplier() && t !== pendingBaseTurnoDi) {
                setTimeout(() => {
                    if (pendingDiff && isInterventionApplier() && turnoDi !== pendingBaseTurnoDi)
                        applyPendingIntervention();
                }, 0);
            }
        },
        // EVENTI STORICI (js/events.js): lo stato globale del calendario. Lo legge
        // e lo scrive game-actions (applyEvents/tickEvents); qui vive e si salva.
        eventi: () => eventi,
        setEventi(e) { eventi = (e && Array.isArray(e.attivi) && Array.isArray(e.fatti)) ? e : { attivi: [], fatti: [] }; },
        // MODALITÀ SENZA IA: la legge game-actions (eventSpawnKingdom, makeEventCtx)
        // per far nascere i regni d'evento in mano all'admin invece che all'IA.
        senzaIA: () => senzaIA,
        setSenzaIA(v) { senzaIA = !!v; },
        solo: () => solo,
        setSolo(v) { solo = (v && typeof v === 'object') ? v : null; },
        // Aggiunge un REGNO a partita in corso (evento: spawnKingdom). Come
        // addPlayer, ma con nome/colore dati; restituisce il record creato. NON
        // tocca province né ordine dei turni — quello lo fa game-actions, che
        // possiede lo stato di gioco. initPalette/renderPlayerTabs guardano da sé
        // l'elemento mancante, quindi vale sia in editor sia nella plancia.
        addKingdom(spec) {
            const s = spec || {};
            const nextId = PLAYERS.reduce((m, p) => Math.max(m, p.id), 0) + 1;
            const used = new Set(PLAYERS.map(p => (p.color || '').toLowerCase()));
            const color = (s.color && !used.has(s.color.toLowerCase())) ? s.color : pickNewPlayerColor();
            const pl = normalizePlayer({ id: nextId, name: s.name || ('Giocatore ' + nextId), color });
            pl.bot = s.bot || null;
            PLAYERS.push(pl);
            initPalette();
            renderPlayerTabs();
            // Il pannello Editto legge PLAYERS solo quando renderDecreeControls
            // gira: senza questa chiamata un regno nato a partita in corso (es.
            // l'invasione mongola) resta invisibile al menu finché non capita
            // un'altra azione qualsiasi a ridisegnare la mappa.
            renderDecreeControls();
            return pl;
        },
        advanceGlobalTurn() {
            saveCurrentTurnToHistory();
            currentTurn++;
            loadTurnFromHistory();
            updateTurnUI();
        },
        // Riporta il calendario all'anno zero e butta via la cronologia dei
        // proprietari: serve solo a chi apre una partita NUOVA (js/setup.js).
        resetHistory() {
            TURN_HISTORY = {};
            currentTurn = FIRST_TURN;
            updateTurnUI();
        },

        // --- BACKUP / RIPRISTINO PER TURNO (§salvataggi robusti) ---
        // L'elenco dei turni salvati (dal più recente): [{turn, savedAt}].
        listBackups() {
            return (typeof MultiplayerSync !== 'undefined' && MultiplayerSync.listBackups)
                ? MultiplayerSync.listBackups() : Promise.resolve([]);
        },
        // Ricarica la partita dall'inizio del turno `turn`: prende il backup, lo
        // applica localmente e lo ripubblica come stato vivo (FORZANDO la scrittura,
        // perché regredisce il calendario di proposito), poi cancella i backup dei
        // turni successivi — la vecchia linea temporale non deve lasciare fantasmi.
        // Solo l'admin, e con conferma dalla UI dell'editor.
        restoreTurn(turn) {
            if (typeof MultiplayerSync === 'undefined' || !MultiplayerSync.getBackup)
                return Promise.reject(new Error('Backup non disponibili.'));
            return MultiplayerSync.getBackup(turn).then(snap => {
                if (!snap) throw new Error('Nessun backup per il turno ' + turn + '.');
                // Durante un intervento applyCloudState congela lo schermo e il
                // ripristino finirebbe nel buffer invece che sulla mappa.
                if (adminIntervening) throw new Error('Chiudi prima l\'intervento in corso.');
                // Come loadSnapshot: una catena di bot in volo continuerebbe a
                // muovere sulla linea temporale appena scartata.
                if (window.Bot) window.Bot.stop();
                // applyCloudState rimette in piedi mappa, giocatori, turno ed eventi
                // dallo snapshot, esattamente come un normale aggiornamento cloud.
                applyCloudState(snap);
                forcePushOnce = true;
                saveAutoSave();
                if (MultiplayerSync.deleteBackupsAfter) MultiplayerSync.deleteBackupsAfter(turn);
                return turn;
            });
        },

        // --- primitive di manipolazione della mappa, usate da game-actions.js ---
        // Superficie volutamente stretta: game-actions non conosce il DOM dell'SVG.
        engine: {
            path: (id) => document.getElementById(id),
            ownedPaths,
            // Tutte le province della mappa (serve ai presidi neutrali e al
            // sorteggio dei regni iniziali): niente alone costiero, vedi provincePaths.
            allPaths: () => provincePaths(),
            // Centro del corpo principale in coordinate SVG (gestisce il wrap del
            // bordo mappa, tipo Alaska): serve a classificare le province "lontane"
            // per il presidio neutrale (GameRules.isFarProvince).
            provinceCenter(path) {
                const c = provinceCenter(path);
                return c ? { x: c.x, y: c.y } : null;
            },
            landNeighbors: (id) => Array.from(NEIGHBORS_LAND[id] || []),
            areLandAdjacent,
            pieces: piecesOf,
            countPiece,
            canPlacePiece,
            addPiece(path, type, delta) { changePiece(path, type, delta); },
            erasePieces(path) { changePiece(path, '__erase__'); },
            // MERCENARI (§5.3): quanti dei soldati della provincia sono di ventura.
            // Deposito e nient'altro — CHI parte e CHI cade lo decide game-actions.
            merc: mercOf,
            setMerc,
            addMerc(path, n) { setMerc(path, mercOf(path) + Math.floor(n || 0)); },
            // CAVALIERI: quanti dei soldati sono a cavallo. Deposito, come la ventura.
            cav: cavOf,
            setCav,
            addCav(path, n) { setCav(path, cavOf(path) + Math.floor(n || 0)); },
            // CANNONI: quanti dei soldati sono pezzi d'assedio. Deposito, come la cavalleria.
            cann: cannOf,
            setCann,
            addCann(path, n) { setCann(path, cannOf(path) + Math.floor(n || 0)); },
            // MIGLIORIE CIVICHE (§6.1): Sanità/Felicità della città-capitale.
            // Voci {key,turn,dormant} sul path; chi le muta è game-actions.
            welfare: welfareOf,
            setWelfare,
            addWelfare(path, key, turn) {
                setWelfare(path, welfareOf(path).concat({ key, turn: turn || 0, dormant: false }));
            },
            setWelfareDormant(path, key, on) {
                setWelfare(path, welfareOf(path).map(e =>
                    e.key === key ? { key: e.key, turn: e.turn, dormant: !!on } : e));
            },
            removeWelfare(path, key) {
                setWelfare(path, welfareOf(path).filter(e => e.key !== key));
            },
            // SCAFI (§9.2): ogni nave è una pedina a sé, col suo carico.
            ships: shipsOf,
            setShips,
            addShip,
            removeShip,
            shipCapacity,
            shipRange: (tipo) => (typeof SeaRoutes !== 'undefined' ? SeaRoutes.rangeOf(tipo) : 0),
            // Che cosa raggiunge via mare una provincia con quel raggio (§9.2).
            // Vuoto finché la griglia non è pronta: la portata non si inventa.
            seaReady() {
                const svg = mapSvg();
                return !!(svg && typeof SeaRoutes !== 'undefined' && SeaRoutes.isReady(svg));
            },
            seaReach(provId, radius) {
                const svg = mapSvg();
                if (!svg || typeof SeaRoutes === 'undefined' || !SeaRoutes.isReady(svg)) return new Set();
                return SeaRoutes.reachCached(svg, provId, radius);
            },
            // SPEDIZIONI OLTREMARE (§9.2, rotte lunghe). Da dove una nave prende il
            // mare (approdo in acqua libera di una provincia costiera):
            seaAnchor(provId) {
                const p = document.getElementById(provId);
                if (!p) return null;
                const a = seaAnchor(p);
                return a ? { x: a.x, y: a.y } : null;
            },
            // Avanza una spedizione di una portata verso `dir` seguendo l'acqua.
            // `fromProv`: appena salpata, parte da tutta la costa di quella provincia.
            sail(x, y, dir, radius, fromProv) {
                const svg = mapSvg();
                if (!svg || typeof SeaRoutes === 'undefined' || !SeaRoutes.isReady(svg)) return null;
                return SeaRoutes.sail(svg, x, y, dir, radius, fromProv);
            },
            // Le coste che una spedizione ferma in (x,y) avvista/raggiunge.
            reachFromPoint(x, y, radius) {
                const svg = mapSvg();
                if (!svg || typeof SeaRoutes === 'undefined' || !SeaRoutes.isReady(svg)) return new Set();
                return SeaRoutes.reachFromPointCached(svg, x, y, radius);
            },
            armyColor: pieceColorOf,
            setArmyColor(path, color) {
                if (color) path.setAttribute('data-pc-color', color);
                else path.removeAttribute('data-pc-color');
            },
            owner: (path) => path.getAttribute('data-owner'),
            setOwner(path, name) {
                if (name) path.setAttribute('data-owner', name);
                else path.removeAttribute('data-owner');
            },
            religion: (path) => religionKeyOf(path),
            setReligion(path, faith) {
                if (faith && typeof Religions !== 'undefined' && Religions.exists(faith)) {
                    path.setAttribute('data-religione', Religions.canonical(faith));
                }
            },
            // Vincolo di conquista (§la fede segue la spada): una provincia presa
            // tiene la fede del conquistatore anche attraverso gli scismi futuri
            // (applySchisms salta chi ha data-fede-conq). Viaggia nel salvataggio
            // col suffisso '*' di collectReligions.
            setReligionLock(path, on) {
                if (on) path.setAttribute('data-fede-conq', '1');
                else path.removeAttribute('data-fede-conq');
            },
            roads: () => ROADS.slice(),
            hasRoad: (a, b) => !!findRoad(a, b),
            addRoad(a, b, color) { if (!findRoad(a, b)) toggleRoad(a, b, color); },
            removeRoad(a, b) {
                const existing = findRoad(a, b);
                if (existing) ROADS = ROADS.filter(r => r !== existing);
                return !!existing;
            },
            redrawProvince(path) { renderPiecesForPath(mapSvg(), path); },
            redrawRoads() { renderRoads(mapSvg()); },
            refresh: refreshMapDisplay,
            notice: showPieceNotice,
            save: saveAutoSave,
            // Salvataggio FORZATO: scavalca la guardia anti-regressione di sync.js.
            // Lo usano solo i reset voluti (partita nuova via startGame, ripristino
            // di un backup) — quelli che abbassano di proposito il numero di turno.
            saveForced() { forcePushOnce = true; saveAutoSave(); },
            // Backup dell'intero stato a inizio decennio (§salvataggi robusti):
            // game-actions lo chiama nel blocco `giroFinito` di endTurn. Un
            // documento per turno in games/main/turns, così si può sempre
            // ricaricare la partita da un turno precedente.
            backupTurn(turn) {
                if (typeof MultiplayerSync === 'undefined' || !MultiplayerSync.backupTurn) return;
                const snap = buildSnapshot();
                if (snap) MultiplayerSync.backupTurn(turn, snap);
            },
            // ARCHIVIO DEL REGISTRO DEL TURNO: a giro finito game-actions passa il
            // turno appena chiuso; qui si raccolgono le voci di quel turno di ogni
            // regno. Online vanno in games/main/turns/registro-N (sync.js); in
            // locale (?local=1, simulazioni) in localStorage, ultimi 20 turni.
            archiveLog(turn) {
                const regni = PLAYERS.map(p => ({
                    id: p.id, name: p.name,
                    chi: p.bot ? 'bot:' + p.bot : (p.controllo === 'admin' ? 'admin' : 'umano'),
                    voci: (Array.isArray(p.registro) ? p.registro : []).filter(v => v && v.t === turn)
                })).filter(r => r.voci.length);
                if (!regni.length) return;
                if (typeof MultiplayerSync !== 'undefined' && MultiplayerSync.isConfigured && MultiplayerSync.archiveLog) {
                    MultiplayerSync.archiveLog(turn, regni);
                    return;
                }
                try {
                    const KEY = 'risiko_registro_archivio';
                    const arch = JSON.parse(localStorage.getItem(KEY) || '{}');
                    arch[turn] = regni;
                    Object.keys(arch).map(Number).sort((a, b) => a - b).slice(0, -20).forEach(k => delete arch[k]);
                    localStorage.setItem(KEY, JSON.stringify(arch));
                } catch (e) { /* storage pieno o privato: pazienza */ }
            }
        },

        // --- MAPPA INIZIALE (js/start-map.js) ---
        // Fotografa e rimette la POSIZIONE DI PARTENZA. È una mappa, non una
        // partita salvata: entrano proprietari, risorse, pedine, strade e
        // l'anagrafica dei regni (id/nome/colore), e nient'altro. Tesoro,
        // scorte, reclute, fase, turno e strategie dei bot restano fuori
        // apposta — se ne occupa `GameActions.startGame()` quando la partita
        // comincia davvero, e così la stessa mappa si rigioca identica.
        scenario: {
            capture() {
                const svg = mapSvg();
                if (!svg) return null;
                const provinces = {};
                provincePaths(svg).forEach(p => {
                    const owner = p.getAttribute('data-owner');
                    if (owner) provinces[p.id] = owner;
                });
                return {
                    players: PLAYERS.map(p => { const r = { id: p.id, name: p.name, color: p.color }; if (p.invite) r.invite = p.invite; return r; }),
                    provinces,
                    resources: collectResources(svg),
                    religions: collectReligions(svg),
                    pieces: collectPieces(svg),
                    roads: collectRoads()
                };
            },
            // Rimette la mappa e riporta tutto a "partita non avviata":
            // calendario al turno 1, nessun turno in corso, cronologia buttata.
            // Da qui si preme "⚔️ Gioca con l'IA (mappa attuale)".
            apply(data) {
                if (!data || !mapSvg()) return false;
                if (window.Bot) window.Bot.stop();
                if (Array.isArray(data.players) && data.players.length) {
                    mergePlayerData(data.players);
                    initPalette();
                }
                TURN_HISTORY = {};
                currentTurn = FIRST_TURN;
                updateTurnUI();
                internalApplyMapData(data.provinces || {});
                applyResourceState(data.resources || {});
                if (data.religions) applyReligionState(data.religions);
                applyPieceState(data.pieces || {});
                applyRoadState(data.roads || []);
                turnoDi = null;
                eventi = { attivi: [], fatti: [] };
                senzaIA = false;
                solo = null;
                ordine = [];
                primoDelGiro = 0;
                renderPlayerTabs();
                refreshMapDisplay();
                saveAutoSave();
                return true;
            }
        },

        // --- ARCHIVIO DI PARTITE (js/save-slots.js) ---
        // A differenza dello scenario (una MAPPA: solo posizione di partenza) e
        // del backup per turno (Firestore, un decennio alla volta), questo è
        // l'ARCHIVIO LOCALE di partite intere: salva, carica, riparti da zero
        // senza che una sovrascriva l'altra. `snapshot()` fotografa lo stato
        // completo (uguale all'autosave); `loadSnapshot()` lo rimette come
        // partita VIVA — ferma i bot, ridipinge e fa il push FORZATO al cloud
        // (una partita caricata può arretrare il calendario, come un ripristino).
        snapshot() { return buildSnapshot(); },
        loadSnapshot(data) {
            if (!isAdminMode) return false;
            if (window.Bot) window.Bot.stop();
            if (!applySnapshot(data)) return false;
            refreshMapDisplay();
            forcePushOnce = true;
            saveAutoSave();
            return true;
        },

        // Vista mappa (disponibile solo dopo initMap).
        fitToProvinces(ids) { return mapView ? mapView.fitToProvinces(ids) : false; },
        setViewInsets(left, right) { if (mapView) mapView.setInsets(left, right); },
        resetView() { if (mapView) mapView.resetView(); },
        worldPx,
        mapReady: () => !!mapView,

        // --- NEBBIA ---
        // Cosa può vedere adesso chi sta guardando: `null` = nessuna nebbia
        // (editor, o vista generale della plancia). Serve a chi racconta quel che
        // succede — registro dell'IA, scena della battaglia — perché una notizia
        // da dentro la nebbia è un'informazione che il giocatore non deve avere.
        visibleProvinces: () => visibleSet,
        // Ridisegna i corridoi delle rotte commerciali (forzato, senza firma).
        redrawRoutes: () => {
            const svg = mapSvg(); if (!svg) return;
            const l = svg.querySelector('#routes-layer'); if (l) l.removeAttribute('data-sig');
            renderTradeRoutes(svg, PLAYERS.find(p => p.id === selectedTabPlayerId), visibleSet);
        },
        showNavalRoute: (id) => drawNavalRoute(id),
        navalRouteShown: () => navalShown,
        isVisible: (id) => !visibleSet || visibleSet.has(id),
        // Provincia in nebbia leggera: la vedi (bandiera, confini) ma NON le sue
        // pedine (§9.2). La mappa qui nasconde il numero della guarnigione; la
        // plancia la usa per non svelare le difese che un giocatore non vede —
        // altrimenti il cursore d'attacco farebbe da spia via nave senza attaccare.
        isHazed: (id) => !!(hazedSet && hazedSet.has(id)),
        // Isolotti non giocabili: disegnati come terra ma fuori dal motore. Serve
        // alla plancia per ignorare un clic su di loro (l'unico click handler che
        // li può ancora intercettare, via closest('path.state')).
        isPlayable: isPlayableProvince,
        // Cosa vede UN REGNO, chiunque stia guardando adesso: {visible, haze,
        // spie}. Non è la stessa domanda di `visibleProvinces` (che è "cosa vede
        // chi ha il focus"): serve a chi deve ragionare sul regno di un altro —
        // le spie (§9.3) si mandano solo dove quel regno NON vede già.
        seenBy: (playerName) => computeVisibleProvinces(playerName),
        // Confini pronti? Finché è false le adiacenze sono vuote (vedi neighborsReady).
        neighborsReady: () => neighborsReady,
        // Solo per scripts/genera-geografia.js.
        geoDump
    };
});
