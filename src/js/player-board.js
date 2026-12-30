// ============================================================
// Plancia giocatore (play.html)
// Legge il codice d'invito, entra nel regno corrispondente, inquadra la mappa
// sulle sue province, tiene aggiornati i due pannelloni e offre le azioni del
// turno (schiera, costruisci, recluta, attacca).
//
// Qui non c'è nessuna regola: i costi e i calcoli stanno in game-rules.js, le
// mutazioni in game-actions.js. Questo file disegna e raccoglie i clic.
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
    const R = window.Risiko;
    if (!R) { console.error('player-board: app.js non ha esposto window.Risiko'); return; }

    const $ = id => document.getElementById(id);

    // SPIA DEL SALVATAGGIO ONLINE (bug "turno chiuso di notte, la mattina non
    // c'è", 2026-11-26): il giocatore deve VEDERE se le sue mosse sono arrivate.
    // Prima un salvataggio fallito restava in console: chi chiudeva il turno da
    // telefono lo vedeva passato e andava a dormire, online era ancora suo.
    (function syncPill() {
        if (typeof MultiplayerSync === 'undefined' || !MultiplayerSync.isConfigured
            || !MultiplayerSync.onPushStatus) return;
        const pill = document.createElement('div');
        pill.id = 'sync-pill';
        pill.setAttribute('role', 'status');
        document.body.appendChild(pill);
        let hideTimer = null;
        pill.addEventListener('click', () => { if (MultiplayerSync.flushNow) MultiplayerSync.flushNow(); });
        MultiplayerSync.onPushStatus(st => {
            clearTimeout(hideTimer);
            pill.className = 'sync-' + st.state;
            if (st.state === 'pending' || st.state === 'saving') {
                pill.textContent = '⏳ Salvataggio online…';
            } else if (st.state === 'ok') {
                if (!st.at) { pill.className = ''; return; }     // stato iniziale: niente
                pill.textContent = '✓ Salvato online';
                hideTimer = setTimeout(() => { pill.className = ''; }, 2500);
            } else if (st.state === 'error' && /resource-exhausted/i.test(st.err || '')) {
                pill.textContent = '⚠ Il server della partita ha finito la quota di oggi: le mosse NON sono salvate online. Avvisa l’admin; riprovo da solo.';
            } else if (st.state === 'error') {
                pill.textContent = '⚠ Mosse NON ancora salvate online — tieni aperta la pagina, riprovo da solo (tocca per riprovare ora)';
            } else {
                pill.className = '';                              // rifiuto: c'è già l'avviso
            }
        });
        // Da computer il browser chiede conferma prima di chiudere con mosse non
        // salvate (i telefoni lo ignorano: lì c'è la spia e l'invio immediato).
        window.addEventListener('beforeunload', e => {
            if (MultiplayerSync.hasUnsaved && MultiplayerSync.hasUnsaved()) { e.preventDefault(); e.returnValue = ''; }
        });
    })();

    // Stemma araldico di un regno (js/flags.js), da mettere di fianco al nome.
    // Tollerante: se il modulo non c'è, torna stringa vuota e niente si rompe.
    const flagHTML = (name, color, px) =>
        (typeof Flags !== 'undefined') ? Flags.markup(name, color, px ? { px: px } : undefined) : '';
    const RES_KEYS = (typeof RESOURCES !== 'undefined') ? Object.keys(RESOURCES) : [];
    const GR = () => window.GameRules;
    // OSSERVAZIONE (regola dell'utente): un admin che entra nella plancia di un
    // regno affidato a un giocatore guarda e basta — non decide al suo posto.
    // Oltre a spegnere i comandi (isPlaying → false), GA() gli consegna una
    // versione in cui ogni MUTATORE rifiuta: è la rete sotto a qualunque bottone
    // dimenticato. Le letture (bersagli, fasi, inbox) restano quelle vere.
    const GA_MUTATORS = new Set([
        'deploy', 'undeploy', 'deployBound', 'deployAllBound', 'autoDeploy', 'autoPlayTurn',
        'nextPhase', 'endTurn', 'cediPasso', 'build', 'buildRoad', 'buildWelfare', 'moveCapital', 'recruit',
        'destroyMarket', 'destroyShip', 'attack', 'sendReinforcements', 'finalMove',
        'sendCorps', 'recallCorps', 'corpsAttack', 'showFront', 'hideFront',
        'resolveConquest', 'resolveCapital', 'launchExpedition', 'expeditionLand',
        'steerExpedition', 'sendSpy', 'setTax',
        'claimGift', 'setCityTax', 'demolishCity', 'specializeCity', 'donateCity', 'tradeWithBank', 'proposeTrade', 'acceptTrade',
        'refuseTrade', 'cancelTrade', 'proposePact', 'requestDissolve', 'acceptPact', 'declinePact', 'breakPact', 'seaContact',
        'grantAttack', 'askReinforcements', 'cancelHelp', 'upgradeWarehouse', 'payUpkeep', 'payTroopGrain',
        'proposeRoute', 'acceptRoute', 'declineRoute', 'withdrawRoute', 'cancelRoute', 'setRouteRaid',
        'navalPlace', 'navalWithdraw', 'buyLot', 'fillOrder', 'setStraitToll', 'setStraitClosed',
        'declareWar', 'joinWar', 'leaveWar', 'surrenderWar', 'whitePeace', 'proposeTreaty', 'answerTreaty', 'warSubsidy', 'answerWar', 'ransomWar'
    ]);
    const SPECTATE_MSG = '👁 Stai osservando: le decisioni di questo regno spettano al suo giocatore (per giocarlo tu, mettilo su 🧑 Admin dall’editor).';
    let gaGuarded = null, gaGuardedFor = null;
    const GA = () => {
        const ga = window.GameActions;
        if (!ga || !observing(currentPlayer())) return ga;
        if (gaGuardedFor !== ga) {
            gaGuardedFor = ga;
            gaGuarded = new Proxy(ga, {
                get(t, k) {
                    if (GA_MUTATORS.has(k)) return () => ({ ok: false, msg: SPECTATE_MSG });
                    return t[k];
                }
            });
        }
        return gaGuarded;
    };

    let currentPlayerId = null;
    // Arrivati col codice d'invito (?p=CODICE): quel link comanda UN regno solo.
    // La plancia resta inchiodata a quel regno — non segue i turni degli altri
    // (fondamentale nel multiplayer vero: ogni player ha il suo link) e nasconde
    // i comandi che permetterebbero di uscirne (cambia regno, mappa generale,
    // editor). Falso in solitaria e nella partita mista, aperte senza codice.
    let invitePinned = false;
    let hasFitted = false;
    // Cronache storiche (js/chronicles.js): il turno per cui abbiamo GIÀ valutato
    // il catalogo per un regno, per id regno. Solo ottimizzazione (render gira di
    // continuo): evita di ricostruire il contesto-situazione a ogni ridisegno.
    const chronicleCheckedAt = {};
    let selectedProvId = null;
    // Chiave del turno per cui è già stata azzerata la selezione ereditata
    // (id regno + numero di turno): vedi il blocco "Turno nuovo" in render().
    let lastTurnKey = null;
    let lastBattle = null;
    // Esito dell'ultima battaglia: la scheda è OPZIONALE e non si apre mai da
    // sola (richiesta dell'utente). Resta chiusa finché non la si apre col
    // pulsante, e ogni nuova battaglia la richiude — non deve saltare fuori.
    let battleOpen = false;
    // Con che cosa si parte all'attacco (§9.2): null = via terra, altrimenti il
    // tipo di scafo scelto. Si azzera da sé quando cambia la provincia di
    // partenza — una nave scelta in Normandia non ha senso partendo da Napoli.
    let attackVessel = null;
    let attackVesselProv = null;
    // Il Generale guida l'assalto? (regola dell'utente 2026-12-02: vale 2 uomini
    // anche in attacco e cade per ultimo). Si spegne quando cambia la partenza.
    let attackGeneral = false;
    // SPEDIZIONE OLTREMARE (§9.2, rotte lunghe): la direzione scelta nel lanciatore
    // e la rotta che si sta impostando per una spedizione già in mare. Si tengono
    // qui perché render() ricostruisce l'HTML a ogni azione (anche dei bot).
    let expedDir = null;
    // Spedizione in mare per cui si sta scegliendo l'approdo sulla mappa (id), e le
    // coste cliccabili dell'ultimo render: id provincia → { exp, t }.
    let landingExpId = null;
    let landTargets = new Map();

    // SPOSTAMENTO IN DUE CLIC (regola dell'utente): un clic sceglie la PARTENZA,
    // uno l'ARRIVO. Prima la partenza era semplicemente la provincia selezionata,
    // che entrando nella fase è quella dove si era chiuso l'attacco: siccome
    // ogni provincia propria collegata è anche una meta, cliccarne un'altra
    // apriva un ordine invece di cambiare partenza, e per liberarsi bisognava
    // passare da una provincia altrui. Ora la partenza va ARMATA apposta: finché
    // `moveArmed` è falso sulla mappa si accendono le province da cui si può
    // muovere, e la selezione ereditata dalla fase precedente non comanda nulla.
    // Ricliccare la partenza la libera (torna al primo passo).
    let moveArmed = false;
    // CON CHE COSA SI SPOSTA (regola dell'utente, come per l'attacco): null = via
    // terra, altrimenti il tipo di scafo. Via nave lo scafo viaggia con gli uomini
    // e resta ancorato all'arrivo, quindi ha senso anche fra due confinanti — è
    // il modo di spostare una nave. Si azzera col cambio di partenza;
    // `moveVesselAuto` dice che nessuno l'ha ancora scelto a mano, e allora una
    // partenza senza confinanti proprie (una testa di ponte) presceglie da sé la
    // nave, invece di mostrare un "via terra" vuoto.
    let moveVessel = null;
    let moveVesselProv = null;
    let moveVesselAuto = true;

    // Stato dei moduli di commercio (§7): si tiene qui perché render() ricostruisce
    // l'HTML a ogni azione (anche dei bot) e i menù a tendina perderebbero la scelta.
    const tradeUI = { dai: null, prendi: null, n: 1, verso: null, offroT: null, offroN: 3, chiedoT: null, chiedoN: 2 };
    // Diplomazia (§Diplomazia): a chi propongo e che patto. `consenso` è la
    // provincia scelta nel riquadro "concedi attacco", per partner.
    const diploUI = { verso: null, tipo: 'alleanza', consenso: {} };
    // Rotte commerciali (§7): a chi, cosa DAI a ogni giro e cosa RICEVI (tipo ''
    // = nessuna: la merce può viaggiare in una sola direzione).
    const navalUI = { rotta: null, vedi: null, prov: null, tipo: 'lotto', res: null, n: 1, max: 150, accetta: [], voci: {} };
    const routeUI = { verso: null, dai: { tipo: null, n: 1 }, ricevi: { tipo: null, n: 1 } };

    // CHAT fra i giocatori (proposta dell'utente): rende viva l'attesa fra i turni.
    // I messaggi arrivano dal canale `chat` di sync.js e vivono qui; il trasporto
    // NON è stato di gioco (come la presenza). `chatChannel` è il canale aperto:
    // 'all' = tutti, 'priv:<idRegno>' = filo privato con un regno (foglio 🕊 /
    // scorciatoia dalla scheda del regno). `chatSeen` ricorda l'ultimo messaggio
    // letto per canale, così il pallino sul dock conta solo il non letto — sta nel
    // localStorage del browser (è una comodità di chi guarda, non stato di partita).
    let chatMessages = [];
    let chatChannel = 'all';
    let chatSeen = {};
    try { chatSeen = JSON.parse(localStorage.getItem('risiko_chat_seen') || '{}') || {}; } catch (e) { chatSeen = {}; }
    // Voci dei bot: al più una battuta per turno di bot, per non intasare la chat.
    let botChatTurn = -1;
    // RISPOSTE dei bot in chat (regola dell'utente): i messaggi già considerati (per
    // non rispondere due volte allo stesso, né alla storia al primo caricamento) e
    // il momento dell'ultima replica (freno anti-spam). `chatAnswered` null = non
    // ancora seminato con lo storico.
    let chatAnswered = null;
    let lastBotReplyAt = 0;

    // ============================================================
    // LA SCENA: mappa piena, il turno agganciato, i fogli sopra
    //
    // (richiesta dell'utente) I pannelloni non si spartiscono più lo schermo con
    // la mappa. Adesso:
    //   · la MAPPA è il fondo e prende tutto lo spazio che c'è;
    //   · il PANNELLO DEL TURNO è una colonna snella a destra, che si apre e si
    //     chiude con la sua linguetta — chiusa, la mappa si prende anche quella;
    //   · CORONA, DIPLOMAZIA e MERCATO non sono più colonne: sono PULSANTI del
    //     dock (dentro la cornice della mappa) che aprono un foglio sull'INTERA
    //     VISUALE, uno per volta;
    //   · i COSTI ED EFFETTI sono un POP-UP che si apre e si chiude in qualunque
    //     momento, anche sopra un foglio, invece di essere una cartella in fondo
    //     a un pannello che scorre e che una volta aperta resta lì.
    // Un foglio per volta ed Esc che chiude: è la regola che toglie la
    // confusione di prima, quando restavano aperte tre cose insieme.
    // ============================================================

    const rightPanel = $('board-right');
    const mainEl = $('board-main');
    const wideQuery = window.matchMedia('(min-width: 1200px)');
    const isWide = () => wideQuery.matches;

    // La mappa non è più in una griglia a colonne fisse: niente da compensare nel
    // viewBox. La chiamata serve comunque a rifare il fit quando la mappa cambia
    // misura — ed è proprio quello che succede aprendo o chiudendo il turno.
    function syncViewInsets() { R.setViewInsets(0, 0); }

    // ---------- la colonna del turno ----------

    function rightOpen() { return !rightPanel.classList.contains('collapsed'); }

    function syncRightTab() {
        const tab = $('board-right-tab');
        if (!tab) return;
        const open = rightOpen();
        // La freccia punta dove va il pannello: aperto, dove sparirà; chiuso, da
        // dove tornerà.
        tab.textContent = open ? '▶' : '◀';
        tab.title = (open ? 'Nascondi' : 'Mostra') + ' il pannello del turno';
        // Aperto il pannello, la chiamata non serve più: la spegne qui e non al
        // prossimo render, se no la linguetta continua a pulsare a vuoto.
        if (open) tab.classList.remove('now');
    }

    function setRightOpen(open) {
        rightPanel.classList.toggle('collapsed', !open);
        syncRightTab();
        syncBorderKeyCover();
        // La mappa ha appena cambiato larghezza: si reinquadra dopo che il
        // layout si è assestato, altrimenti misura la colonna vecchia.
        requestAnimationFrame(syncViewInsets);
    }

    const rightTab = $('board-right-tab');
    if (rightTab) rightTab.addEventListener('click', () => setRightOpen(!rightOpen()));

    // ---------- i fogli del dock ----------

    const sheetsEl = $('board-sheets');
    const costsPop = $('bp-costs-pop');
    const dockButtons = Array.from(document.querySelectorAll('#board-dock .dock-btn[data-sheet]'));
    let openSheet = null;      // 'corona' | 'diplomazia' | 'mercato' | null
    let costsOpen = false;

    function syncDock() {
        dockButtons.forEach(b => b.classList.toggle('on', b.dataset.sheet === openSheet));
        const costi = $('dock-costi');
        if (costi) costi.classList.toggle('on', costsOpen);
        syncBorderKeyCover();
    }

    // Da telefono la legenda dei confini resta solo a mappa nuda (regola
    // dell'utente): qualunque altro pannello aperto la toglie di mezzo.
    function syncBorderKeyCover() {
        const key = $('map-border-key');
        if (!key) return;
        const hud = $('map-order-hud');
        const altro = !!openSheet || costsOpen || rightOpen() || (!!hud && hud.style.display !== 'none');
        key.classList.toggle('covered', liteQuery.matches && altro);
        // Da telefono il pannello del turno copre tutta la mappa: dock e
        // Aggiornamenti gli restavano sopra (richiesta dell'utente). La classe
        // sul body li fa sparire finché il pannello è aperto (board.css).
        document.body.classList.toggle('right-open', rightOpen());
    }

    // Apre `name`, o lo chiude se era già quello aperto. null chiude e basta.
    function showSheet(name) {
        openSheet = (name && name !== openSheet) ? name : null;
        if (sheetsEl) {
            sheetsEl.style.display = openSheet ? '' : 'none';
            sheetsEl.querySelectorAll('.sheet').forEach(s => {
                s.style.display = (s.dataset.sheet === openSheet) ? '' : 'none';
            });
            // MERCATO e DIPLOMAZIA stanno a tutta visuale perché la mappa ce l'hanno
            // dentro (js/sheet-map.js). La CHAT no: si legge guardando i bot giocare.
            // La CORONA si aggiunge ai fogli in peek (regola dell'utente): i
            // decreti della politica si applicano a una PROVINCIA, e quella si
            // sceglie cliccandola sulla mappa — coprirla rendeva muto il gesto.
            sheetsEl.classList.toggle('peek',
                openSheet === 'chat' || openSheet === 'corona' || openSheet === 'obiettivi');
        }
        syncDock();
        // Un foglio che si apre non deve mostrare i numeri di dieci turni fa:
        // alcune sezioni si disegnano solo quando sono in vista (costa meno).
        if (openSheet && currentPlayer()) render();
    }

    function showCosts(on) {
        costsOpen = !!on;
        if (costsPop) costsPop.style.display = costsOpen ? '' : 'none';
        syncDock();
        const p = currentPlayer();
        if (costsOpen && p) renderLegend(p);
    }

    dockButtons.forEach(btn => btn.addEventListener('click', () => showSheet(btn.dataset.sheet)));

    // Le righe-città del foglio 👑 (modello città): un clic seleziona la città e ne
    // apre la scheda nel pannello della provincia. Per DELEGA: app.js ridisegna il
    // pannello Popolarità con innerHTML a ogni render.
    document.addEventListener('click', (e) => {
        const row = e.target && e.target.closest ? e.target.closest('.pop-city') : null;
        if (row && row.dataset.prov) { cityModalId = row.dataset.prov; selectProvince(row.dataset.prov, true); }
    });

    // POLITICA DEL REGNO: le tessere dei decreti si ridisegnano in blocco con
    // innerHTML a ogni render, quindi il clic si prende per DELEGA sul
    // contenitore — un listener solo, montato una volta, invece di riagganciare
    // sette bottoni a ogni refresh.
    if ($('bp-politics')) {
        $('bp-politics').addEventListener('click', (e) => {
            const t = e.target.closest('[data-decree]');
            if (!t || t.disabled) return;
            const player = currentPlayer();
            if (!player) return;
            const id = t.dataset.decree;
            const d = POL() && POL().decree(id);
            // Se il decreto chiede una provincia, la legge dalla SUA tendina
            // (non dalla provincia selezionata sulla mappa).
            let provId = null;
            if (d && d.prov) {
                const sel = $('bp-politics').querySelector('.pol-prov-select[data-for="' + id + '"]');
                provId = sel && sel.value ? sel.value : null;
                if (!provId) return;
            }
            polAskDecree(player, id, provId);
        });
    }
    if ($('dock-costi')) $('dock-costi').addEventListener('click', () => showCosts(!costsOpen));

    // ---------- VISTA SEMPLICE DA TELEFONO (regola dell'utente) ----------
    // Su schermo stretto (o touch fino a tablet) la plancia si riduce a un turno
    // "semplice e veloce": mappa a tutto schermo, barra regno su una riga e la
    // barra del turno in basso (#lite-bar) con fase, cosa fare, scorciatoie e
    // Avanti/Fine turno. Schiera, costruisci (cassetto 🔨), attacca, sposta,
    // la Capitale al primo turno e il foglio 👑 (Popolarità, obiettivi);
    // diplomazia, mercato e spie restano alla versione completa. Non è un'altra plancia: stesse azioni (game-actions.js), stessi
    // cursori sulla mappa, cambia solo cosa si vede (body.mobile-lite, board.css).
    // La scelta manuale (🖥 Versione completa / 📱 Vista semplice) è una
    // comodità di chi guarda: localStorage, non stato di partita.
    const LITE_KEY = 'risiko_lite';
    const liteQuery = window.matchMedia('(max-width: 820px), (pointer: coarse) and (max-width: 1024px)');
    let liteCapPick = false;   // si sta scegliendo dove fondare la Capitale
    let liteCapId = null;
    let liteBuild = false;     // il cassetto delle costruzioni è aperto

    function litePref() {
        try { return localStorage.getItem(LITE_KEY); } catch (e) { return null; }
    }
    function setLitePref(v) {
        try { if (v) localStorage.setItem(LITE_KEY, v); else localStorage.removeItem(LITE_KEY); } catch (e) { /* privato */ }
    }
    function isLite() {
        const pref = litePref();
        if (pref === 'on') return true;
        if (pref === 'off') return false;
        return liteQuery.matches;
    }

    function applyLite() {
        const on = isLite();
        const was = document.body.classList.contains('mobile-lite');
        document.body.classList.toggle('mobile-lite', on);
        // La preferenza del timer delle 6h vive nel menu ⋯ in vista semplice
        // (la barra in alto non ha posto): si sposta l'elemento, non si copia,
        // così il suo handler e la sua sincronia restano una cosa sola.
        const auto = $('board-auto'), slot = $('lm-auto-slot'), endBtn = $('board-end-turn');
        if (auto && slot && endBtn) {
            if (on && auto.parentNode !== slot) slot.appendChild(auto);
            if (!on && auto.parentNode === slot) endBtn.parentNode.insertBefore(auto, endBtn);
        }
        const back = $('board-lite-on');
        if (back) back.style.display = (!on && liteQuery.matches) ? '' : 'none';
        syncBorderKeyCover();
        if (!on) showLiteMenu(false);
        if (on !== was) {
            if (on) { showSheet(null); showCosts(false); }
            requestAnimationFrame(syncViewInsets);
            if (currentPlayer()) render();
        }
    }

    function showLiteMenu(open) {
        const m = $('lite-menu');
        if (!m) return;
        m.style.display = open ? '' : 'none';
        if (open) {
            const snd = $('board-sound'), lm = $('lm-sound');
            if (snd && lm) lm.textContent = snd.textContent;
        }
    }

    if (liteQuery.addEventListener) liteQuery.addEventListener('change', applyLite);
    else if (liteQuery.addListener) liteQuery.addListener(applyLite);
    if ($('board-lite-menu')) $('board-lite-menu').addEventListener('click', (e) => {
        e.stopPropagation();
        showLiteMenu($('lite-menu').style.display === 'none');
    });
    document.addEventListener('click', (e) => {
        const m = $('lite-menu');
        if (m && m.style.display !== 'none' && !m.contains(e.target)) showLiteMenu(false);
    });
    if ($('lm-sound')) $('lm-sound').addEventListener('click', () => {
        const snd = $('board-sound');
        if (snd) { snd.click(); $('lm-sound').textContent = snd.textContent; }
    });
    // Da telefono il dock non si raggiunge: il foglio 👑 ha il suo bottone in
    // barra, e gli OBIETTIVI — che ora sono un foglio a sé — stanno nel menù ⋯,
    // o sarebbero l'unica cosa della plancia completa irraggiungibile in lite.
    if ($('lm-goals')) $('lm-goals').addEventListener('click', () => {
        showLiteMenu(false);
        showSheet('obiettivi');
    });

    // Regolamento (guida.html): scheda a parte, la partita resta dov'è.
    function openRules() { window.open('guida.html', 'risiko-regole'); }
    if ($('board-rules')) $('board-rules').addEventListener('click', openRules);
    if ($('lm-rules')) $('lm-rules').addEventListener('click', () => { showLiteMenu(false); openRules(); });

    if ($('lm-help')) $('lm-help').addEventListener('click', () => {
        showLiteMenu(false);
        const p = currentPlayer();
        if (p && !spectating) startTour(p, false);
    });
    if ($('board-lite-crown')) $('board-lite-crown').addEventListener('click', (e) => {
        e.stopPropagation();
        showLiteMenu(false);
        showSheet('corona');
    });
    if ($('lm-full')) $('lm-full').addEventListener('click', () => { setLitePref('off'); applyLite(); });
    if ($('board-lite-on')) $('board-lite-on').addEventListener('click', () => {
        setLitePref(liteQuery.matches ? null : 'on');
        applyLite();
    });

    function liteButton(box, label, cls, fn) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = cls || '';
        b.textContent = label;
        b.addEventListener('click', fn);
        box.appendChild(b);
        return b;
    }

    // La barra del turno della vista semplice. Gira in coda a render(), DOPO
    // syncMapOrders: così il retino della Capitale da fondare non viene
    // cancellato dal giro dei bersagli.
    function renderLite(player) {
        if (!document.body.classList.contains('mobile-lite')) return;
        const acts = $('lb-actions'), next = $('lb-next');
        if (!acts || !next) return;
        acts.innerHTML = '';
        next.classList.remove('end');
        // Il cassetto vive solo nella fase Costruisci del proprio turno: ogni
        // altro ramo qui sotto lo lascia chiuso.
        document.body.classList.remove('lite-build');

        if (!isPlaying(player)) {
            liteCapPick = false;
            const t = R.turnoDi();
            const pronta = R.ordine && R.ordine().length > 0;
            const oss = observing(player);
            setText('lb-phase', (t === null || t === undefined)
                ? (pronta ? 'In attesa dell\'avvio' : 'Partita non avviata')
                : oss ? '👁 Osservi' : 'Non è il tuo turno');
            setText('lb-hint', oss ? SPECTATE_MSG : (t === null || t === undefined)
                ? 'Quando l\'admin avvia la partita e tocca a te, ti arriva la mail.'
                : GA().inAttesa(player) ? cedeWaitText(player)
                : 'Tocca a ' + ((R.players().find(p => p.id === t) || {}).name || '…') + '. Puoi guardare la mappa intanto.');
            next.style.display = 'none';
            if (!oss && GA().inAttesa(player) && player.cedi.auto && !R.turnReady(player)) liteButton(acts, '✋ Sono pronto', 'main', dichiaraPronto);
            return;
        }
        next.style.display = '';

        if (player.conquista) {
            setText('lb-phase', 'Conquista');
            setText('lb-hint', 'Decidi quanti uomini restano nella provincia presa.');
            liteButton(acts, 'Decidi', 'main', () => {
                conquestDismissed = null;
                ensureConquestModal(player);
            });
            next.textContent = 'Avanti ›';
            next.disabled = true;
            return;
        }

        const f = phase(player);
        if (f !== 'costruisci') liteBuild = false;   // il turno dopo riparte chiuso
        const idx = GA().phaseIndex(player);
        const last = idx === GA().PHASES.length - 1;
        setText('lb-phase', (idx + 1) + '/' + GA().PHASES.length + ' · ' + GA().PHASE_LABEL[f]);
        next.disabled = false;
        next.textContent = last ? 'Fine turno' : 'Avanti ›';
        next.classList.toggle('end', last);

        const noCap = !R.getCapitalPathFor(player);
        const capPhase = f === 'schiera' || f === 'costruisci';
        if (liteCapPick && (!noCap || !capPhase)) liteCapPick = false;

        // Scelta del posto della Capitale: la selezione sulla mappa la cambia.
        if (liteCapPick) {
            if (selectedProvId && selectedProvId !== liteCapId) {
                const sp = R.engine.path(selectedProvId);
                if (sp && R.engine.owner(sp) === player.name) liteCapId = selectedProvId;
            }
            const cp = liteCapId && R.engine.path(liteCapId);
            setText('lb-hint', 'Capitale a ' + (cp ? R.provinceLabel(cp) : '—') +
                ' (consigliata). Tocca un\'altra tua provincia per cambiarla.');
            if (liteCapId) R.markTargets(null, [liteCapId], 'sposta');
            const go = liteButton(acts, '🏛 Fonda qui', 'main', () => foundCapitalLite(player));
            go.disabled = !cp;
            liteButton(acts, 'Annulla', '', () => { liteCapPick = false; R.clearTargets(); render(); });
            return;
        }

        if (f === 'schiera') {
            const libere = player.recluteDaSchierare || 0;
            const bound = GA().boundTotal(player);
            setText('lb-hint', (libere || bound)
                ? (libere + (libere === 1 ? ' recluta libera' : ' reclute libere') +
                    (bound ? ' · ⚑ ' + bound + ' obbligatorie' : '') +
                    ': tocca una tua provincia e usa + e −, o una scorciatoia.')
                : 'Reclute schierate. Avanti per attaccare.');
            if (noCap) liteButton(acts, '🏛 Fonda la Capitale', 'main', () => startCapitalPick(player));
            if (bound) liteButton(acts, '⚑ Posa le obbligatorie', '', () => run(GA().deployAllBound(player)));
            if (libere) {
                liteButton(acts, 'Tutte ai confini', '', () => run(GA().autoDeploy(player, 'confini')));
                if (!noCap) liteButton(acts, 'Tutte in Capitale', '', () => run(GA().autoDeploy(player, 'capitale')));
            }
        } else if (f === 'costruisci') {
            // Le COSTRUZIONI da telefono: lo stesso pannello del turno della
            // versione completa (cruscotto + provincia selezionata + tessere),
            // aperto come cassetto in fondo alla mappa. La mappa resta sopra e
            // si tocca per cambiare provincia. Commerci e diplomazia restano
            // alla versione completa.
            // A cassetto aperto la Capitale è già una tessera lì dentro.
            if (noCap && !liteBuild) liteButton(acts, '🏛 Fonda la Capitale', 'main', () => startCapitalPick(player));
            liteButton(acts, liteBuild ? '✕ Chiudi costruzioni' : '🔨 Costruzioni', noCap ? '' : 'main',
                () => toggleLiteBuild(player));
            document.body.classList.toggle('lite-build', liteBuild);
            setText('lb-hint', liteBuild
                ? 'Tocca una tua provincia: sotto compaiono le costruzioni possibili lì.'
                : noCap
                    ? 'Fonda la Capitale (500 monete): senza, niente Popolarità né fede di stato.'
                    : 'Costruisci da 🔨, o Avanti per attaccare.');
        } else if (f === 'attacca') {
            setText('lb-hint', orderTargets.size || landTargets.size
                ? 'Tocca una provincia evidenziata per attaccarla.'
                : 'Tocca una tua provincia di confine: i bersagli si accendono a righe.');
        } else if (f === 'sposta') {
            const _rimLite = player.spostamentiRimasti || 0;
            if (_rimLite <= 0) {
                setText('lb-hint', 'Spostamenti esauriti. Puoi chiudere il turno.');
            } else if (moveOriginPath(player)) {
                setText('lb-hint', 'Ora tocca la meta (a righe d\'oro).');
                liteButton(acts, '↩ Cambia partenza', '', () => { moveArmed = false; render(); });
            } else {
                const _infoLite = _rimLite > 1 ? 'Ne hai ancora ' + _rimLite : 'Ne hai ancora 1';
                setText('lb-hint', _infoLite + ': tocca la provincia di partenza (filo verde), o chiudi il turno.');
            }
        }
    }

    function toggleLiteBuild(player) {
        liteBuild = !liteBuild;
        if (liteBuild) {
            // Aperto senza una provincia propria selezionata, il cassetto
            // direbbe solo "clicca una provincia": si parte dalla Capitale.
            const sel = selectedProvId && R.engine.path(selectedProvId);
            if (!sel || R.engine.owner(sel) !== player.name) {
                const first = R.getCapitalPathFor(player) || R.ownedPaths(player.name)[0];
                if (first) selectedProvId = first.id;
            }
        }
        render();
    }

    function startCapitalPick(player) {
        const owned = R.ownedPaths(player.name);
        const sel = selectedProvId && R.engine.path(selectedProvId);
        liteCapId = (window.Bot && window.Bot.suggestCapital && window.Bot.suggestCapital(player)) ||
            (sel && R.engine.owner(sel) === player.name ? sel.id : null) ||
            (owned[0] ? owned[0].id : null);
        // La selezione corrente non deve scavalcare subito il consiglio.
        selectedProvId = liteCapId;
        liteCapPick = true;
        liteBuild = false;
        render();
    }

    function foundCapitalLite(player) {
        const path = liteCapId && R.engine.path(liteCapId);
        if (!path) return;
        const inSchiera = phase(player) === 'schiera';
        const libere = player.recluteDaSchierare || 0;
        R.confirm({
            title: 'Fondare la Capitale?',
            text: 'La Capitale sorgerà a ' + R.provinceLabel(path) + ' (500 monete) e porta in dono la prima strada.' +
                (inSchiera ? ' Si passa alla fase Costruisci' +
                    (libere ? ': le reclute libere ancora in mano restano per il prossimo turno.' : '.') : ''),
            ok: '🏛 Fonda'
        }, () => {
            if (phase(player) === 'schiera') {
                const r = GA().nextPhase(player);
                if (r && r.ok === false) { run(r); return; }
            }
            liteCapPick = false;
            R.clearTargets();
            run(GA().build(player, path.id, 'capitale'));
        });
    }

    if ($('lb-next')) $('lb-next').addEventListener('click', advanceOrEnd);
    if ($('sheet-backdrop')) $('sheet-backdrop').addEventListener('click', () => showSheet(null));
    document.querySelectorAll('#board-sheets .sheet-close')
        .forEach(b => b.addEventListener('click', () => showSheet(null)));
    if (costsPop) {
        const x = costsPop.querySelector('.sheet-close');
        if (x) x.addEventListener('click', () => showCosts(false));
    }

    // "Vedi sulla mappa" di un obiettivo (§10): il foglio 👑 copre la mappa e un
    // obiettivo dice "possiedi N province di un GRUPPO" — il giocatore non sa
    // quali siano. Il bottone chiude il foglio e accende quelle province
    // (Risiko.spotlightObjective). Listener DELEGATO sul contenitore (che resta),
    // perché renderObjectives ne riscrive l'innerHTML a ogni giro.
    if ($('bp-objectives')) {
        $('bp-objectives').addEventListener('click', (e) => {
            const b = e.target.closest && e.target.closest('.bo-map');
            if (!b || !R.spotlightObjective) return;
            const ids = (b.dataset.ids || '').split(',').filter(Boolean);
            if (!ids.length) return;
            showSheet(null);
            R.spotlightObjective(ids);
        });
    }

    // Esc chiude una cosa per volta, dalla più superficiale: prima il pop-up dei
    // costi (che può stare sopra un foglio), poi il foglio.
    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (costsOpen) { showCosts(false); return; }
        if (cityModalId) { closeCityModal(); return; }   // la scheda città sta sopra al foglio
        if (openSheet) showSheet(null);
    });

    // ---------- chat: sottoscrizione e invio ----------
    // Il canale `chat` (sync.js) ri-emette l'ultimo elenco a chi si iscrive dopo la
    // prima consegna: un nuovo messaggio ridipinge subito la chat, anche a metà
    // attesa fra i turni, senza passare da un refresh dello stato di gioco.
    if (typeof MultiplayerSync !== 'undefined' && MultiplayerSync.onChatChange) {
        MultiplayerSync.onChatChange(msgs => {
            chatMessages = Array.isArray(msgs) ? msgs : [];
            // I bot rispondono a chi li nomina in chat (solo il browser che li muove).
            handleIncomingChat(chatMessages);
            imparaVoceMia();
            const p = currentPlayer();
            if (p) { renderChat(p); renderUpdates(p); }   // le lettere del Papa stanno anche lì
        });
    }

    // La barra dei canali si ridisegna a ogni render: la delega sta sul contenitore
    // fisso, che resta.
    if ($('chat-channels')) {
        $('chat-channels').addEventListener('click', (e) => {
            const b = e.target.closest && e.target.closest('.chat-chan');
            if (!b) return;
            chatChannel = b.dataset.chan || 'all';
            const p = currentPlayer();
            if (p) renderChat(p);
            const inp = $('chat-input');
            if (inp) inp.focus();
        });
    }

    if ($('chat-form')) {
        $('chat-form').addEventListener('submit', (e) => {
            e.preventDefault();
            sendChatMessage();
        });
    }

    // ---------- stato di partenza: SOLO LA MAPPA (richiesta dell'utente) ----------
    // Si apre sulla mappa piena col dock dei pulsanti: niente pannelli addosso.
    // Il turno lo si apre con la linguetta, e quando tocca a te la linguetta si
    // accende (classe `now`, vedi renderTopbar) così non la si cerca.
    rightPanel.classList.add('collapsed');
    syncRightTab();
    syncDock();

    // VISTA GENERALE = SOLO LA MAPPA: entrando in spettatore si chiude tutto e la
    // mappa si prende lo schermo; la barra in alto resta (turno, viste, velocità
    // dell'IA). Lo stato di prima si ricorda, perché chiudere il turno è anche un
    // gesto manuale: rientrando nel regno non si riapre quel che era chiuso.
    let rightBeforeSpectate = null;

    function syncPanelsForSpectate(on) {
        if (on) {
            if (rightBeforeSpectate === null) rightBeforeSpectate = rightOpen();
            showSheet(null);
            showCosts(false);
            setRightOpen(false);
        } else {
            const was = rightBeforeSpectate;
            rightBeforeSpectate = null;
            setRightOpen(was === null ? false : was);
        }
    }

    // ---------- sezioni del pannello destro a fisarmonica ----------
    // Richiesta dell'utente: le sezioni si aprono come un menù — aprendone una
    // (Spie, Le tue province, i "Tutti i bersagli" di attacco e spostamento) le
    // altre si chiudono, così il pannello mostra una cosa per volta. La legenda
    // dei costi non è più in questo gruppo perché non è più una cartella: è il
    // pop-up 📜 del dock, che si apre e si chiude senza toccare nient'altro.
    // Ascolto in fase di CATTURA perché l'evento `toggle` non fa bubbling: così
    // una sola delega copre anche le cartelle create a ogni render.
    rightPanel.addEventListener('toggle', (e) => {
        const d = e.target;
        if (!d || d.nodeName !== 'DETAILS' || !d.classList.contains('bp-fold')) return;
        if (!d.open) return;
        rightPanel.querySelectorAll('details.bp-fold[open]').forEach(other => {
            if (other !== d) other.open = false;
        });
    }, true);

    // Cambiata la larghezza dello schermo la mappa cambia misura (sotto i 1200px
    // la colonna del turno diventa una tendina sovrapposta): si reinquadra.
    const onWideChange = () => { requestAnimationFrame(syncViewInsets); };
    if (wideQuery.addEventListener) wideQuery.addEventListener('change', onWideChange);
    else wideQuery.addListener(onWideChange);

    let resizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(syncViewInsets, 200);
    });

    // ---------- scelta del regno ----------

    function currentPlayer() {
        return R.players().find(p => p.id === currentPlayerId) || null;
    }

    // ONLINE si entra in un regno solo col proprio link d'invito, o da admin
    // (regola dell'utente 2026-12-23): senza codice, o con un codice sbagliato, la
    // plancia faceva vedere — e scegliere — i regni degli altri. In locale e nel
    // single player `isConfigured` è falso e non cambia niente.
    function linkRequired() {
        return typeof MultiplayerSync !== 'undefined' && MultiplayerSync.isConfigured
            && !invitePinned && !R.isAdmin();
    }

    function enterKingdom(player) {
        if (!player || linkRequired()) return;
        currentPlayerId = player.id;
        // Solitaria: si segna il turno per cui si è entrati qui. Vale sia per il
        // passaggio automatico sia per una scelta col cambio regno — così, se si
        // va a guardare un altro regno a metà turno, la plancia non ci rimbalza
        // subito indietro; ricomincerà a seguire al turno successivo.
        lastFollowed = R.turnoDi();
        hasFitted = false;
        selectedProvId = null;
        moveArmed = false;
        lastBattle = null;
        battleOpen = false;
        conquestSeen = null;
        conquestDismissed = null;
        R.clearAttackArrows();
        R.clearTargets();
        closeOrder();
        try { sessionStorage.setItem('risiko_board_player', String(player.id)); } catch (e) { /* privato */ }
        $('board-picker').style.display = 'none';
        R.focusPlayer(player.id);
        // Arrivato col link d'invito: si segna che QUESTA persona ha preso il regno,
        // così l'editor dell'admin lo mostra (la scrittura la salta da sé se è
        // l'admin che apre col 👁 — vedi Risiko.markPresence). Solo col pin: senza
        // codice (solitaria/mista) non c'è un giocatore remoto da segnare.
        if (invitePinned && R.markPresence) R.markPresence(player);
        syncViewInsets();
        render();
    }

    // ---------- più regni tuoi (solitaria o "seguo N regni, gli altri IA") --------
    // Se il giocatore controlla PIÙ D'UN regno, la plancia segue il turno da sé:
    // chiuso il turno di un regno umano si entra nel prossimo regno umano, invece di
    // doverlo cercare col cambio regno. Vale sia per la solitaria (tutti i regni
    // tuoi) sia per la partita mista (2+ regni tuoi, gli altri governati dall'IA):
    // in quest'ultima i turni dei bot li gioca `Bot.run()` e la plancia li salta,
    // riprendendo il comando appena tocca a un umano. Non è una modalità a parte —
    // è la stessa plancia, con lo stesso motore: si passa da enterKingdom come un
    // giocatore qualunque, quindi la NEBBIA resta quella del regno in cui si entra.
    function humanPlayers() {
        const players = R.players();
        if (!players.length || !window.Bot) return [];
        return players.filter(p => !window.Bot.isBot(p));
    }

    // La plancia segue i turni solo quando i regni umani sono più d'uno. Con un
    // solo umano (partita normale) resta ferma sul suo regno, raggiunto col codice
    // d'invito; con zero umani (editor) non c'è niente da seguire.
    function followEnabled() {
        return humanPlayers().length >= 2;
    }
    function soloGame() {
        const players = R.players();
        if (!players.length || !window.Bot) return false;
        return !players.some(p => window.Bot.isBot(p));
    }

    // Chiamata in testa a render(): torna true se ha cambiato regno (e allora il
    // render in corso è già stato rifatto da enterKingdom). Non può ricorrere —
    // dopo il cambio currentPlayerId è quello di turno e la funzione esce subito.
    let lastFollowed = null;   // turno per cui si è entrati nel regno corrente

    function followTurn() {
        const t = R.turnoDi();
        if (t === null || t === undefined || t === currentPlayerId) return false;
        // Col codice d'invito si comanda un regno solo: mai seguire i turni altrui.
        // Conta il LINK, non solo `invitePinned`: quello si accende quando il codice è
        // risolto, e fra l'arrivo della partita e il ritentativo di `boot` la plancia
        // entrava nel regno di turno mostrandone mappa e pop-up (bug dei Mori, 2026-12-23).
        if (invitePinned || new URLSearchParams(location.search).get('p')) return false;
        if (linkRequired()) return false;
        if (t === lastFollowed) return false;   // si sta guardando un altro regno apposta
        if (!followEnabled()) return false;
        const next = R.players().find(p => p.id === t);
        if (!next) return false;
        // Turno di un bot: lo gioca Bot.run(), la plancia non ci si sposta sopra
        // (mostrerebbe un regno che non è tuo). Si resta dove si è finché il giro
        // non riporta il comando a un regno umano.
        if (window.Bot && window.Bot.isBot(next)) return false;
        // Un regno affidato a un PLAYER remoto (controllo 'player') lo gioca LUI dal
        // suo ?p=CODICE, non la plancia dell'admin che segue i turni: si salta, come
        // un bot. Così la plancia senza codice diventa "la plancia dei regni che
        // gestisco io" (admin + regni d'evento/editor, tutti controllo 'admin'),
        // hoppando fra i miei turni e lasciando i turni altrui alle loro plance
        // agganciate — niente due scritture sullo stesso regno (regola dell'utente:
        // baseline multiplayer stabile).
        if (next.controllo === 'player') return false;
        if (spectating) setSpectate(false);
        enterKingdom(next);
        // L'avviso va in coda apposta: il cambio di regno avviene dentro il refresh
        // di endTurn, cioè PRIMA che run() mostri il messaggio di fine turno. Senza
        // l'attesa, il passaggio di consegne verrebbe coperto un istante dopo.
        setTimeout(() => showNotice('Passa il comando: ora giochi ' + next.name), 0);
        return true;
    }

    // `keepText`: il titolo l'ha già scritto showInviteWait (link sbagliato).
    function showPicker(keepText) {
        const box = $('board-picker');
        const list = $('board-picker-list');
        if (!box || !list || linkRequired()) return;
        if (keepText !== true) {
            const h = box.querySelector('h2'), p = box.querySelector('p');
            if (h) h.textContent = 'Quale regno stai giocando?';
            if (p) p.textContent = 'Il link d\'invito porta direttamente al tuo regno. Per ora scegline uno.';
        }
        list.innerHTML = '';
        R.players().forEach(p => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'board-pick';
            b.style.borderLeftColor = p.color;
            b.textContent = p.name;
            b.addEventListener('click', () => enterKingdom(p));
            list.appendChild(b);
        });
        box.style.display = 'flex';
    }

    function resolvePlayer() {
        invitePinned = false;
        // SINGLE PLAYER (js/solo.js): si comanda il solo regno umano, come col
        // link d'invito — niente cambio regno, mappa generale né editor.
        if (window.SoloMode && window.SoloMode.active) {
            const me = humanPlayers()[0] || null;
            if (me) invitePinned = true;
            return me;
        }
        const code = new URLSearchParams(location.search).get('p');
        if (code) {
            // Col codice d'invito si comanda QUEL regno e nessun altro. I codici
            // arrivano con l'autosave, DOPO che i record dei regni esistono già:
            // se il codice non è ancora risolvibile si torna null e `boot`
            // RITENTA — mai ripiegare sul sessionStorage, che aprirebbe il regno
            // di un test precedente (era esattamente questo il bug: al primo giro
            // di boot gli inviti erano undefined, quindi si finiva sul regno
            // salvato nel sessionStorage invece che su quello del link).
            const byInvite = R.playerByInvite(code);
            if (byInvite) { invitePinned = true; return byInvite; }
            return null;
        }
        let saved = null;
        try { saved = sessionStorage.getItem('risiko_board_player'); } catch (e) { /* privato */ }
        if (saved) return R.players().find(p => String(p.id) === saved) || null;
        return null;
    }

    $('board-switch').addEventListener('click', showPicker);

    // Link di ritorno all'editor: solo per l'admin (login Firebase reale, o
    // DEV_ADMIN_BYPASS in sviluppo). Un giocatore invitato non lo vede. Il ruolo
    // può arrivare in modo asincrono (login Firebase), quindi si ricontrolla a
    // ogni render invece che una volta sola all'avvio.
    function syncEditorLink() {
        // Un giocatore arrivato col codice d'invito comanda UN regno solo: la sua
        // visuale non ha "cambia regno", "mappa generale" né il ritorno all'editor
        // (regola dell'utente) — quel link vale per il suo regno e basta. In
        // solitaria o nella partita mista (aperte senza codice) i tre comandi
        // restano: lì servono a seguire i bot e a passare da un regno all'altro.
        const single = invitePinned;
        const editor = $('board-editor-link');
        if (editor) editor.style.display = (R.isAdmin() && !single) ? '' : 'none';
        const sw = $('board-switch');
        if (sw) sw.style.display = single ? 'none' : '';
        const spec = $('board-spectate');
        if (spec) spec.style.display = single ? 'none' : '';
        // Single player: al posto dell'editor, il ritorno all'elenco delle partite.
        const solo = !!(window.SoloMode && window.SoloMode.active);
        ['board-solo-menu', 'lm-solo-menu'].forEach(id => { const a = $(id); if (a) a.style.display = solo ? '' : 'none'; });
    }

    // ---------- utilità di render ----------

    function setText(id, txt) { const el = $(id); if (el) el.textContent = txt; }
    function signed(n) { return (n > 0 ? '+' : '') + n; }
    // Mercenario e Guarnigione non sono pedine: il nome sta in GameRules.ITEM_LABEL.
    function pieceName(type) {
        return (GR().ITEM_LABEL && GR().ITEM_LABEL[type])
            || ((typeof PIECES !== 'undefined' && PIECES[type]) ? PIECES[type].nome : type);
    }
    // Soldati che possono lasciare la provincia (§5: uno resta sempre a presidiare).
    // Tutti i massimi mostrati qui devono essere questi, non il totale presente:
    // un massimo che il motore poi rifiuta è peggio di un bottone spento.
    function spareOf(path) { return GR().spendableTroops(R.countPiece(path, 'soldato')); }

    // La provincia di PARTENZA dello spostamento, o null se non è ancora stata
    // scelta. Non è "la provincia selezionata": dev'essere stata armata con un
    // clic apposta in questa fase, essere tua e avere qualcuno che possa
    // partire. Un solo posto la decide — mappa, pannello e cursore d'ordine
    // leggono tutti da qui, o direbbero cose diverse.
    function moveOriginPath(player) {
        if (!moveArmed || !selectedProvId) return null;
        const path = R.engine.path(selectedProvId);
        if (!path || R.engine.owner(path) !== player.name || !spareOf(path)) return null;
        return path;
    }

    // Questa provincia può essere una partenza? (stesso metro di moveOrigins in
    // game-actions.js, che è quello che accende la mappa.) Vale una meta qualsiasi:
    // confinante via terra o costa propria raggiunta da una nave ancorata qui.
    function canBeMoveOrigin(player, path) {
        if (!path || R.engine.owner(path) !== player.name || !spareOf(path)) return false;
        return GA().moveTargets(player, path.id).length > 0;
    }

    // Esegue un'azione e ridisegna. Le azioni chiamano gia' Risiko.save() e
    // refresh(), che riporta qui via onRefresh: basta mostrare il messaggio.
    function run(result) {
        if (!result) return;
        if (result.battle) {
            lastBattle = result;
            battleOpen = false;   // mai proposta da sola: la scheda resta chiusa
            // Scena sulla mappa, ma nessuna inquadratura: la vista è del
            // giocatore, si sposta solo quando la sposta lui (zoom, trascinamento
            // o il bottone ↺ del rapporto di battaglia).
            R.playBattleFx(result);
        }
        // MARCIA (#6): uno spostamento di truppe (non una battaglia) manda una
        // colonna a scivolare dalla partenza all'arrivo. finalMove e i rinforzi
        // tornano { fromId, toId }; l'attacco ha invece result.battle ed è già
        // servito dalla scena qui sopra.
        else if (result.fromId && result.toId && R.playMoveFx) {
            R.playMoveFx(result.fromId, result.toId);
        }
        // L'ESITO ARRIVA DOPO (richiesta dell'utente): con una battaglia in
        // corso il messaggio non compare subito — direbbe com'è finita mentre
        // le lame stanno ancora correndo. Si aspetta il verdetto sulla mappa
        // (fx-verdict, ~1,75s in playBattleFx) e si esce insieme a lui.
        clearTimeout(run._notice);
        if (result.battle) {
            run._notice = setTimeout(() => showNotice(result.msg, result.ok), 1900);
        } else {
            showNotice(result.msg, result.ok);
        }
        render();
        // La nascita di una città (o di una capitale) è un fatto di cronaca: si
        // srotola la pergamena (showFoundation in app.js). Dopo il render,
        // altrimenti il ridisegno della plancia ruba il focus al bottone.
        if (result.fondazione && R.showFoundation) {
            R.showFoundation(result.fondazione);
        }
        // Eco storica di una battaglia: si aspetta che la scena sulla mappa sia
        // finita, altrimenti la pergamena coprirebbe proprio il colpo che il
        // giocatore stava guardando. Quanto duri lo dice app.js (battleFxMs),
        // qui non si indovina un numero.
        if (result.cronaca && R.showFoundation) {
            clearTimeout(run._eco);
            const attesa = result.battle ? (R.battleFxMs ? R.battleFxMs() : 3900) : 0;
            run._eco = setTimeout(() => R.showFoundation(result.cronaca), attesa);
        }
        // Razzie delle terre di nessuno di fine giro (il proprio Fine turno).
        if (result.razzie) reportRaids(result.razzie);
        // CONQUISTA da decidere: la modale di ripartizione si arma QUI, dal
        // risultato dell'attacco, non solo dal ciclo di render (che poteva
        // morire e lasciare la presa risolta d'ufficio — bug dell'utente:
        // l'invasione non concedeva di decidere come spostare le truppe). È
        // legata al giocatore che ha appena attaccato, quindi non dipende da
        // quale regno il render sta mostrando né da corse di sincronizzazione.
        if (result.richiedeConquista) armConquestPrompt(result);
    }

    function showNotice(msg, ok) {
        let el = $('board-notice');
        if (!el) {
            el = document.createElement('div');
            el.id = 'board-notice';
            el.style.cssText = 'position:fixed;left:50%;bottom:26px;transform:translateX(-50%);' +
                'padding:10px 18px;border-radius:8px;font-family:inherit;font-size:.95rem;z-index:10000;' +
                'max-width:70vw;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,.5);';
            document.body.appendChild(el);
        }
        el.style.background = ok === false ? '#5a2626' : '#2b2118';
        el.style.color = ok === false ? '#ffd3d3' : '#e0c097';
        el.style.border = '1px solid ' + (ok === false ? '#7a3b3b' : '#c0a062');
        el.textContent = msg;
        el.style.display = 'block';
        clearTimeout(showNotice._t);
        showNotice._t = setTimeout(() => { el.style.display = 'none'; }, 4200);
    }

    // ---------- barra regno e stato del turno ----------

    function renderTopbar(player, owned) {
        const turn = R.turn();
        const crest = $('board-crest');
        if (crest) {
            const f = flagHTML(player.name, player.color);   // dimensione via font-size (board.css)
            if (f) crest.innerHTML = f; else crest.style.background = player.color;
        }
        setText('board-kingdom', player.name);
        setText('board-subtitle', owned.length + (owned.length === 1 ? ' provincia' : ' province'));
        // Turni 1-based (js/chronicle.js): il ciclo 1 va dal turno 1 al 10.
        setText('board-cycle', 'ciclo ' + (Math.floor((turn - 1) / 10) + 1) +
            ' · turno ' + (((turn - 1) % 10) + 1) + '/10');

        const state = $('board-turn-state');
        const endBtn = $('board-end-turn');
        const turnoDi = R.turnoDi();
        if (turnoDi === null || turnoDi === undefined) {
            // Se l'ordine è già popolato la partita è PREPARATA e ferma: il
            // giocatore ha aperto il suo link ma l'admin non ha ancora dato il via.
            const pronta = R.ordine && R.ordine().length > 0;
            state.textContent = pronta
                ? 'In attesa che l\'admin avvii la partita'
                : 'Partita non avviata';
            state.className = 'turn-wait';
            endBtn.disabled = true;
        } else if (turnoDi === player.id && observing(player)) {
            state.textContent = '👁 Osservi — gioca il suo giocatore';
            state.className = 'turn-wait';
            endBtn.disabled = true;
        } else if (turnoDi === player.id) {
            state.textContent = 'Tocca a te';
            state.className = 'turn-mine';
            endBtn.disabled = false;
        } else {
            const chi = R.players().find(p => p.id === turnoDi);
            const bot = (window.Bot && chi) ? window.Bot.strategyOf(chi) : null;
            state.textContent = (bot ? '⚙ ' : 'Attendi: ') + (chi ? chi.name : '—') +
                (bot ? ' · ' + bot.nome : '');
            state.className = 'turn-wait';
            endBtn.disabled = true;
        }
        renderCede(player);

        // La plancia si apre sulla sola mappa (richiesta dell'utente): quando
        // tocca a te la linguetta del turno si accende, così non la si cerca.
        const tab = $('board-right-tab');
        if (tab) tab.classList.toggle('now', turnoDi === player.id && !rightOpen());

        // SISTEMA MAIL (regola dell'utente): quando tocca a questo regno, mostra
        // il conto delle 6h che restano e permette di cambiare la preferenza di
        // auto-turno (che il driver esegue allo scadere). Chi non ha ancora un
        // `turnStartedAt` (salvataggi vecchi) è come se l'avesse aperto adesso —
        // il timbro lo scrive `beginTurn`, quindi la prossima apertura è
        // corretta.
        // Il conto alla rovescia vale solo per un regno affidato a un PLAYER: è
        // l'unico che il motore chiude d'ufficio dopo 6 ore.
        renderTurnDeadline(player, turnoDi === player.id && !player.bot && player.controllo === 'player');
    }

    // ---------- CEDI IL PASSO (GameActions.cediPasso) ----------
    // Un bottone solo, due usi: nel proprio turno, prima di muovere, cede il passo
    // (si slitta di uno); scavalcati dal motore, dice "sono pronto".
    function cedeWaitText(player) {
        if (!player.cedi.auto) return 'Hai ceduto il passo: rigiochi dopo il regno di turno, con 4 ore. Ti arriva una mail.';
        return R.turnReady(player)
            ? 'Sei pronto: giochi appena finisce il regno di turno.'
            : 'Hai ceduto il passo. Premi «Sono pronto» per rientrare, se no giochi per ultimo.';
    }
    function dichiaraPronto() {
        const pl = currentPlayer();
        if (!pl) return;
        R.markTurnFlag(pl, 'pronto').then(ok => {
            showNotice(ok ? 'Sei pronto: giochi appena finisce il regno di turno.'
                : 'Segnale non inviato: controlla la connessione e riprova.', ok);
            render();
        });
    }
    function askCede() {
        R.confirm({
            title: 'Cedere il passo?',
            text: 'Gioca subito il regno dopo di te e il tuo turno slitta di uno. Quando tocca di nuovo a te ricevi una mail e hai 4 ore.\n' +
                'Si può fare una volta a giro. Mentre aspetti gli altri possono attaccarti.',
            ok: 'Cedi il passo'
        }, () => {
            const pl = currentPlayer();
            if (pl) run(GA().cediPasso(pl));
            if (R.driveBots) R.driveBots();
        });
    }
    function renderCede(player) {
        const inAtt = !observing(player) && GA().inAttesa(player);
        const attesa = inAtt && player.cedi.auto;   // chi ha ceduto da sé rientra da solo
        const puo = !inAtt && isPlaying(player) && GA().canCede(player).ok;
        const pronto = attesa && R.turnReady(player);
        [$('board-cede'), $('lm-cede')].forEach(b => {
            if (!b) return;
            b.style.display = (attesa || puo) ? '' : 'none';
            b.disabled = pronto;
            b.textContent = attesa ? (pronto ? '✓ Pronto' : '✋ Sono pronto') : (b.id === 'board-cede' ? '⏩ Cedi' : '⏩ Cedi il passo');
            b.title = attesa ? cedeWaitText(player)
                : 'Lascia giocare il prossimo e rientra più tardi in questo giro (una volta a giro)';
        });
    }
    [$('board-cede'), $('lm-cede')].forEach(b => {
        if (b) b.addEventListener('click', () => {
            const pl = currentPlayer();
            if (!pl) return;
            if (b.id === 'lm-cede') showLiteMenu(false);
            if (GA().inAttesa(pl)) dichiaraPronto(); else askCede();
        });
    });
    // TURNO APERTO: conta un gesto vero (un tocco, un tasto, la scheda tornata in
    // primo piano), non la pagina rimasta aperta su un altro schermo. Chi è stato
    // scavalcato dal motore rientra da sé appena si fa vivo.
    let segnoInviato = '';
    function segnaPresente() {
        if (document.visibilityState !== 'visible' || !invitePinned) return;
        const pl = currentPlayer();
        if (!pl || pl.controllo !== 'player') return;
        const campo = pl.id === R.turnoDi() ? 'visto'
            : (GA().inAttesa(pl) && pl.cedi.auto) ? 'pronto' : null;
        if (!campo) return;
        const chiave = campo + R.turn();
        if (segnoInviato === chiave) return;
        if (campo === 'visto' ? R.turnSeen(pl) : R.turnReady(pl)) { segnoInviato = chiave; return; }
        segnoInviato = chiave;
        R.markTurnFlag(pl, campo).then(ok => {
            if (!ok) { segnoInviato = ''; return; }   // si riprova al prossimo gesto
            if (campo === 'pronto') { showNotice('Bentornato: giochi appena finisce il regno di turno.', true); render(); }
        });
    }
    ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, segnaPresente, true));
    document.addEventListener('visibilitychange', segnaPresente);

    // SISTEMA MAIL — riquadro tempo rimanente + preferenza auto-turno.
    // Non è un'azione: è un promemoria + una preferenza salvata sul record del
    // giocatore. Si mostra solo nel proprio turno; il timer aggiorna ogni 30 s.
    // Il conto (notti 23:30-8:30 escluse) vive in GameRules, lo stesso che usa
    // il motore per chiudere il turno: plancia e motore non possono divergere.
    const TURN_DEADLINE_MS = (window.GameRules && GameRules.TURN_DEADLINE_MS) || 6 * 60 * 60 * 1000;
    let turnDeadlineTimer = null;
    function renderTurnDeadline(player, mine) {
        const timeEl = $('board-turn-time');
        const autoEl = $('board-auto');
        if (!timeEl || !autoEl) return;

        if (!mine) {
            timeEl.style.display = 'none';
            autoEl.style.display = 'none';
            if (turnDeadlineTimer) { clearInterval(turnDeadlineTimer); turnDeadlineTimer = null; }
            return;
        }
        timeEl.style.display = '';
        autoEl.style.display = '';

        // La preferenza vive sul record del regno (game-actions.normalizePlayer).
        // Il salvataggio va SEMPRE a saveAutoSave (canWriteForTurn: è il TUO turno).
        if (autoEl.value !== (player.autoTurno || 'niente')) autoEl.value = player.autoTurno || 'niente';
        // La preferenza è del giocatore: chi osserva la vede, non la cambia.
        autoEl.disabled = observing(player);
        if (!autoEl.dataset.wired) {
            autoEl.dataset.wired = '1';
            autoEl.addEventListener('change', () => {
                const cur = currentPlayer();
                if (!cur || observing(cur)) return;
                cur.autoTurno = (autoEl.value === 'confini' || autoEl.value === 'capitale') ? autoEl.value : 'niente';
                if (R.save) R.save();
            });
        }

        const paint = () => {
            const started = (window.GameRules && GameRules.turnClockStart)
                ? GameRules.turnClockStart(player) : (player.turnStartedAt || 0);
            if (!started) { timeEl.textContent = 'timer non partito'; return; }
            const now = Date.now();
            const left = ((window.GameRules && GameRules.turnTimeLeft)
                ? GameRules.turnTimeLeft(started, now)
                : TURN_DEADLINE_MS - (now - started))
                - ((window.GameRules && GameRules.turnUsedMs) ? GameRules.turnUsedMs(player) : 0);
            const paused = !!(window.GameRules && GameRules.isTurnQuietTime && GameRules.isTurnQuietTime(now));
            if (left <= 0) {
                timeEl.textContent = 'tempo scaduto — il motore chiuderà il turno';
                timeEl.classList.remove('low');
                timeEl.classList.add('critical');
                return;
            }
            const h = Math.floor(left / 3600000);
            const m = Math.floor((left % 3600000) / 60000);
            timeEl.textContent = h + 'h ' + (m < 10 ? '0' : '') + m + 'm rimasti'
                + (paused ? ' · ⏸ pausa notturna fino alle 8:30' : '');
            timeEl.classList.toggle('critical', left < 30 * 60 * 1000);   // ultimi 30'
            timeEl.classList.toggle('low', left >= 30 * 60 * 1000 && left < 60 * 60 * 1000); // ultima ora
        };
        paint();
        if (!turnDeadlineTimer) turnDeadlineTimer = setInterval(paint, 30 * 1000);
    }

    // ---------- vista generale (spettatore) ----------
    // Toglie la nebbia e mostra tutta la mappa: serve a guardare i regni dell'IA
    // giocare. Non cambia i permessi — le azioni restano quelle del proprio
    // regno nel proprio turno; cambia solo cosa si vede.
    let spectating = false;

    function syncSpectateBtn() {
        const b = $('board-spectate');
        if (!b) return;
        b.textContent = spectating ? '👑 Torna al regno' : '🌍 Mappa generale';
        b.classList.toggle('on', spectating);
        document.body.classList.toggle('spectating', spectating);
    }

    function setSpectate(on) {
        const player = currentPlayer();
        if (!player) return;
        spectating = !!on;
        // Prima i pannelli, poi l'inquadratura: resetView deve misurare la
        // mappa già larga, altrimenti inquadra la colonna vecchia.
        syncPanelsForSpectate(spectating);
        if (spectating) {
            R.focusPlayer(null);          // nessun focus = nessuna nebbia
            R.resetView();
            hasFitted = true;             // niente reinquadrature sul proprio regno
        } else {
            R.focusPlayer(player.id);
            hasFitted = false;            // rientrando si reinquadra il regno
        }
        syncSpectateBtn();
        render();
    }

    $('board-spectate').addEventListener('click', () => setSpectate(!spectating));

    // ---------- viste alternative della mappa: fede e terreno ----------
    // Colorano la mappa per religione o per terreno invece che per regno
    // (Risiko.setMapPaint). È solo pittura: non tocca proprietari, turni o
    // permessi, e rispetta la nebbia. I due modi sono esclusivi, quindi si
    // accendono e si spengono insieme dallo stesso interruttore.
    const VIEW_BTNS = [
        { id: 'board-faith', mode: 'fede', on: '☩ Regni', off: '☩ Fedi',
            titleOn: 'Torna a colorare per regno', titleOff: 'Colora la mappa per religione' },
        { id: 'board-terrain', mode: 'terreno', on: '⛰ Regni', off: '⛰ Terreno',
            titleOn: 'Torna a colorare per regno',
            titleOff: 'Colora la mappa per terreno: dove il numero conta e dove no' }
    ];

    function syncViewBtns() {
        const mode = R.mapPaint ? R.mapPaint() : 'owner';
        VIEW_BTNS.forEach(v => {
            const b = $(v.id);
            if (!b) return;
            const on = mode === v.mode;
            b.textContent = on ? v.on : v.off;
            b.title = on ? v.titleOn : v.titleOff;
            b.classList.toggle('on', on);
        });
    }

    (function wireViewBtns() {
        if (!R.setMapPaint) return;
        VIEW_BTNS.forEach(v => {
            const b = $(v.id);
            if (!b) return;
            b.addEventListener('click', () => {
                R.setMapPaint(R.mapPaint() === v.mode ? 'owner' : v.mode);
                syncViewBtns();
            });
        });
        syncViewBtns();
    })();

    // ---------- urla della battaglia ----------
    // Interruttore del suono (js/audio.js). Come la velocità dell'IA, è una
    // preferenza di CHI GUARDA: sta nel browser (localStorage), non nella
    // partita, e non entra nello stato condiviso.
    (function wireSoundBtn() {
        const b = $('board-sound');
        if (!b) return;
        const A = () => window.RisikoAudio;
        if (!A()) { b.style.display = 'none'; return; }
        function sync() {
            const muto = A().isMuted();
            b.textContent = muto ? '🔇 Muto' : '🔊 Suono';
            b.title = muto ? 'Riaccendi le urla della battaglia' : 'Spegni le urla della battaglia';
            b.classList.toggle('on', !muto);
        }
        b.addEventListener('click', () => {
            const muto = A().toggle();
            // Riacceso, si dà subito una prova: se no non si sa se ha funzionato
            // finché non parte un attacco.
            if (!muto) A().battleCry({ scala: 0.35 });
            sync();
        });
        sync();
    })();

    // ---------- mappa leggera ----------
    // Interruttore degli effetti pesanti (js/map-decor.js), sulla barra in alto e
    // nel menu ⋯ della vista semplice. Preferenza di chi guarda, come il suono.
    (function wireLightBtns() {
        const btns = [$('board-light'), $('lm-light')].filter(Boolean);
        if (!window.MapDecor || !MapDecor.setLight) { btns.forEach(b => { b.style.display = 'none'; }); return; }
        function sync() {
            const on = MapDecor.isLight();
            btns.forEach(b => {
                // In barra solo l'icona: con la scritta «Regole» usciva dallo schermo.
                b.textContent = (on ? '🎨' : '🪶') + (b.id === 'lm-light' ? (on ? ' Mappa ricca' : ' Mappa leggera') : '');
                b.title = on ? 'Riaccendi fumo, grana e rilievo della mappa (più lenta)'
                    : 'Spegni fumo, grana e rilievo: la mappa risponde più in fretta';
            });
        }
        btns.forEach(b => b.addEventListener('click', () => { MapDecor.setLight(!MapDecor.isLight()); sync(); }));
        sync();
    })();

    // (Il bottone "velocità dell'IA" non c'è più, richiesta dell'utente: i
    // regni dell'IA li muove il motore, non il browser di chi guarda, e il
    // bottone non cambiava niente.)

    // ---------- registro dell'IA ----------
    // Guardare i bot non deve voler dire inseguirli. La telecamera resta dove
    // l'hai lasciata: quello che fanno si LEGGE qui, una riga per azione, e sulla
    // mappa si vede solo il colore cambiare più un alone breve sulla provincia
    // toccata. Niente zoom automatici, niente scena della battaglia — a 600 ms
    // per mossa diventavano un frullatore.
    const AI_LOG_MAX = 16;
    const aiLines = [];

    // La prima frase basta: "Conquistata Baviera: 4 superstiti (1 caduti)." dice
    // già tutto, il resto è testo per il pannello del giocatore.
    function shortMsg(msg) {
        const s = String(msg || '').trim();
        const cut = s.indexOf('. ');
        return (cut > 20 ? s.slice(0, cut + 1) : s);
    }

    // Ordine di CRONACA (il più recente in fondo, come un diario) e non a stack:
    // l'intestazione del regno deve stare sopra le sue mosse, altrimenti si legge
    // il turno al contrario. Il riquadro segue da solo l'ultima riga.
    // NEBBIA: il registro racconta solo quello che il regno può davvero vedere.
    // Ogni azione dice dove è successa (`prov`, `provs`, `fromId`/`toId` nei
    // risultati di game-actions.js); se nessuna di quelle province è visibile, la
    // riga non esiste — sapere che un regno lontano ha schierato truppe è
    // un'informazione che il giocatore non ha. In vista generale (🌍) e
    // nell'editor la nebbia non c'è e si vede tutto.
    function placesOf(result) {
        const ids = [result.prov, result.prov2, result.fromId, result.toId];
        if (Array.isArray(result.provs)) ids.push.apply(ids, result.provs);
        return ids.filter(Boolean);
    }

    function visibleAction(result) {
        const ids = placesOf(result);
        if (!ids.length) return false;          // azione senza luogo: non si racconta
        return ids.some(id => R.isVisible(id));
    }

    // L'intestazione del regno si scrive solo se poi c'è qualcosa da raccontare:
    // altrimenti resterebbe un blocco vuoto che dice comunque "questo regno sta
    // giocando lì da qualche parte".
    let pendingHeader = null;

    function aiLog(player, result) {
        const box = $('bp-ailog');
        if (!box || !player) return;

        if (!result) {
            const s = window.Bot ? window.Bot.strategyOf(player) : null;
            pendingHeader = { colore: player.color, capo: true, n: 1,
                txt: player.name + (s ? ' · ' + s.nome : '') };
            return;
        }

        if (!result.ok) return;                                  // rifiuti del motore: rumore
        if (/^Fase \d/.test(result.msg || '')) return;            // passaggi di fase: rumore
        if (!visibleAction(result)) return;                       // succede nella nebbia

        if (pendingHeader) { aiLines.push(pendingHeader); pendingHeader = null; }

        const txt = shortMsg(result.msg);
        const ultima = aiLines[aiLines.length - 1];
        // Tre mercenari di fila sono una riga sola con "×3": il registro serve
        // a capire il turno, non a contare i click.
        if (ultima && !ultima.capo && ultima.txt === txt) ultima.n++;
        else aiLines.push({ colore: player.color, capo: false, n: 1, txt });

        while (aiLines.length > AI_LOG_MAX) aiLines.shift();
    }

    // Le razzie delle terre di nessuno (game-actions.neutralRaids) arrivano nel
    // risultato di fine turno. Le si racconta come le mosse dei bot, ma solo se
    // toccano una provincia VISIBILE (§3, nebbia): sotto nebbia non si deve sapere
    // di una razzia dall'altra parte del mondo.
    const RAID_COLOR = '#9c8f7a';   // grigio-terra: la fede di nessuno
    function reportRaids(razzie) {
        if (!Array.isArray(razzie) || !razzie.length) return;
        let added = false;
        razzie.forEach(r => {
            if (!R.isVisible(r.fromId) && !R.isVisible(r.toId)) return;
            const txt = r.esito === 'riconquistata'
                ? 'Le terre di nessuno riprendono ' + r.toLabel + ' a ' + r.difensore + '.'
                : r.toLabel + ' respinge una razzia delle terre di nessuno.';
            aiLines.push({ colore: RAID_COLOR, capo: false, n: 1, txt });
            added = true;
        });
        if (!added) return;
        while (aiLines.length > AI_LOG_MAX) aiLines.shift();
    }

    function renderAiLog() {
        const box = $('bp-ailog');
        if (!box) return;

        if (!aiLines.length) {
            // Registro vuoto per una ragione precisa, e va detta: se non si dice,
            // sembra rotto. Sotto nebbia si sa solo quel che succede ai propri
            // confini — il resto della guerra si guarda dalla vista generale.
            box.innerHTML = '<div class="bp-empty-hint">' + (R.visibleProvinces()
                ? 'Dai tuoi confini non si vede nulla di quel che fanno gli altri regni. Passa alla vista generale (🌍) per seguire tutta la guerra.'
                : 'Qui compaiono le mosse dell\'IA, una riga per azione.') + '</div>';
            return;
        }

        box.innerHTML = aiLines.map(l =>
            '<div class="ai-line' + (l.capo ? ' capo' : '') + '">' +
            '<span class="ai-dot" style="background:' + l.colore + '"></span>' +
            '<span class="ai-txt"></span>' +
            (l.n > 1 ? '<span class="ai-n">×' + l.n + '</span>' : '') +
            '</div>').join('');
        // testo via textContent: i nomi delle province arrivano dai dati, non si
        // concatenano dentro l'HTML.
        box.querySelectorAll('.ai-txt').forEach((el, i) => { el.textContent = aiLines[i].txt; });
        box.scrollTop = box.scrollHeight;
    }

    // ---------- regni in gioco ----------

    function renderKingdoms(player) {
        const box = $('bp-kingdoms');
        if (!box) return;
        const turnoDi = R.turnoDi();
        // Quante province ha un regno è cosa che si CONTA guardando la mappa:
        // sotto nebbia non si sa, e il numero salirebbe da solo a ogni conquista
        // dall'altra parte del mondo. Il proprio si vede sempre; gli altri solo
        // in vista generale (🌍).
        const contaVisibile = !R.visibleProvinces();
        box.innerHTML = R.players().map(p => {
            const bot = window.Bot ? window.Bot.strategyOf(p) : null;
            const province = R.ownedPaths(p.name).length;
            const mio = p.id === player.id;
            if (!province && !mio) return '';
            return '<div class="bk-row' + (p.id === turnoDi ? ' now' : '') +
                (mio ? ' me' : '') + '">' +
                '<span class="bk-flag">' + flagHTML(p.name, p.color) + '</span>' +
                '<span class="bk-name">' + p.name + '</span>' +
                '<span class="bk-kind">' + (bot ? bot.nome : '👤 tu') + '</span>' +
                '<span class="bk-prov">' + ((mio || contaVisibile) ? province : '—') + '</span>' +
                '</div>';
        }).join('') +
            '<div class="bp-empty-hint">' + (contaVisibile
                ? 'Un regno sparisce dall\'elenco quando perde tutte le province.'
                : 'Le province degli altri regni si contano solo dalla vista generale (🌍).') +
            '</div>';
    }

    // ---------- 🏆 tabellone del prestigio ----------
    // Ogni 3 cicli conclusi, per i primi 3 turni del ciclo nuovo
    // (Objectives.leaderboardCycle), la classifica dei regni ancora in gioco per
    // punti di prestigio accumulati. Si richiude cliccando la testata: chiuso
    // resta la sola testata, ed è una comodità di chi guarda (localStorage).
    const LB_KEY = 'risiko_tabellone_chiuso';
    let lbSig = '';
    function renderLeaderboard(player) {
        const box = $('map-leaderboard');
        if (!box) return;
        const O = window.Objectives;
        const ciclo = (O && O.leaderboardCycle) ? O.leaderboardCycle(R.turn()) : 0;
        if (!ciclo) { if (lbSig) { box.style.display = 'none'; box.innerHTML = ''; lbSig = ''; } return; }
        const mioId = player ? player.id : null;
        const vivi = R.players().filter(p => p.id === mioId || R.ownedPaths(p.name).length);
        const rows = O.leaderboard(vivi);
        let chiuso = false;
        try { chiuso = localStorage.getItem(LB_KEY) === String(ciclo); } catch (e) { /* privato */ }
        const fine = (ciclo - 1) * 10 + O.TABELLONE_TURNI;
        const sig = ciclo + '|' + chiuso + '|' + mioId + '|' + R.turn() + '|' +
            rows.map(r => r.player.id + ':' + r.punti).join(',');
        box.style.display = '';
        if (sig === lbSig) return;
        lbSig = sig;
        box.classList.toggle('closed', chiuso);
        const cicloPrima = CICLO_ROMANO[ciclo - 1] || (ciclo - 1);
        box.innerHTML =
            '<button type="button" class="mlb-head" title="' + (chiuso ? 'Apri' : 'Richiudi') + ' la classifica">' +
                '<span class="mlb-ico">🏆</span><span class="mlb-title">Classifica del prestigio</span>' +
                '<span class="mlb-tog">' + (chiuso ? '▸' : '▾') + '</span></button>' +
            (chiuso ? '' :
            '<div class="mlb-sub">Punti accumulati fino al Ciclo ' + cicloPrima +
                ' · a vista fino al turno ' + fine + '</div>' +
            '<div class="mlb-list">' + rows.map(r =>
                '<div class="mlb-row' + (r.player.id === mioId ? ' me' : '') + (r.posto <= 3 ? ' top' + r.posto : '') + '">' +
                    '<span class="mlb-pos">' + r.posto + '</span>' +
                    '<span class="mlb-flag">' + flagHTML(r.player.name, r.player.color) + '</span>' +
                    '<span class="mlb-name"></span>' +
                    '<span class="mlb-pts">' + r.punti + '</span>' +
                '</div>').join('') + '</div>');
        Array.from(box.querySelectorAll('.mlb-name')).forEach((el, i) => { el.textContent = rows[i].player.name; });
        box.querySelector('.mlb-head').onclick = () => {
            try {
                if (chiuso) localStorage.removeItem(LB_KEY); else localStorage.setItem(LB_KEY, String(ciclo));
            } catch (e) { /* privato */ }
            lbSig = '';
            renderLeaderboard(player);
        };
    }

    // Conferme in pagina (R.confirm), non window.confirm: il dialogo nativo viene
    // chiuso d'ufficio in certi contesti e l'azione non partiva mai.
    function askEndTurn() {
        // Una conquista ancora da ripartire NON si chiude d'ufficio dal Fine
        // turno (regola dell'utente: la scelta degli uomini deve SEMPRE passare
        // dal giocatore). Il bottone in alto resta cliccabile anche durante la
        // scena della battaglia: senza questo, un clic lì risolveva la presa
        // prima che la modale facesse in tempo a comparire. Si riapre la scelta.
        const pl = currentPlayer();
        if (pl && GA().conquestPending(pl)) {
            conquestDismissed = null;
            revealConquestPanel();
            ensureConquestModal(pl);
            showNotice('Prima decidi quanti uomini restano nella provincia conquistata.', false);
            return;
        }
        R.confirm({
            title: 'Chiudere il tuo turno?',
            text: 'I rinforzi obbligatori rimasti vengono schierati d\'ufficio e si passa al regno successivo.',
            ok: 'Chiudi il turno'
        }, () => {
            run(GA().endTurn());
            // Chiuso il turno umano tocca all'IA: la catena dei bot va avanti da
            // sola e si ferma quando torna il turno di un giocatore umano. Passa dal
            // lease (R.driveBots) così, con più tab admin aperti, ne guida uno solo.
            if (R.driveBots) R.driveBots(); else if (window.Bot) window.Bot.run();
        });
    }

    $('board-end-turn').addEventListener('click', askEndTurn);

    // Il giocatore può agire solo nel proprio turno, e solo a partita avviata.
    function isPlaying(player) {
        if (observing(player)) return false;
        const t = R.turnoDi();
        return t !== null && t !== undefined && t === player.id;
    }

    // Chi CONSUMA i pop-up di un regno (li srotola, li segna letti e SALVA nello
    // stato condiviso) è solo il suo legittimo giocatore — non un admin che ne
    // sbircia la plancia col 👁. Se sbircio un regno PRESO da un giocatore vero
    // (presenza condivisa), le pergamene NON si toccano qui: restano in coda e
    // compaiono a LUI al suo turno. Era il motivo per cui un pop-up "già visto
    // dall'admin" (es. una cronaca "fiere e mercanti") non compariva più al
    // giocatore vero: la mia board ne aveva segnato `letto`/`cronacheFatte` e
    // salvato. Col PROPRIO link (`invitePinned`) o su un regno che nessun
    // giocatore ha preso (solitaria, o regno che gioca davvero l'admin) si
    // consuma come prima. Le spunte di 📣 Aggiornamenti passano di qui.
    // Il regno è di un giocatore se l'admin l'ha affidato a lui (🔗 Player,
    // `controllo`) — vale da subito, anche prima che il giocatore apra il link —
    // oppure se la presenza dice che qualcuno l'ha preso.
    function ownsBoard(player) {
        if (invitePinned) return true;
        if (!player || player.bot || !R.isAdmin || !R.isAdmin()) return true;
        if (player.controllo === 'player') return false;
        if (R.isTakenByPlayer && R.isTakenByPlayer(player)) return false;
        return true;
    }

    // L'admin sta OSSERVANDO questo regno: vede tutto, non consuma pop-up e non
    // agisce. isPlaying lo legge, quindi ogni comando della plancia si spegne
    // come fuori turno; GA() blocca i mutatori come rete di sicurezza.
    function observing(player) { return !!player && !ownsBoard(player); }
    R.boardObserving = () => observing(currentPlayer());

    // ---------- fasi del turno: quattro cartelle ----------
    // L'elenco delle fasi e la loro sequenza stanno in game-actions.js: qui si
    // disegnano soltanto. Chi vuole aggiungere una fase la aggiunge là.
    // Le quattro linguette sono CARTELLE: cliccandone una si apre il suo
    // contenuto nel corpo del pannello, e nel corpo c'è solo quello. Aprire non
    // è agire — il turno avanza col bottone in fondo, e solo in avanti.

    function phase(player) { return GA().phaseOf(player); }
    function inPhase(player, f) { return isPlaying(player) && phase(player) === f && !player.conquista; }

    // Cartella aperta. null = "segui la fase in corso", che è il caso normale:
    // così un turno nuovo non si apre sulla cartella lasciata aperta in quello
    // vecchio. Si torna a null appena la fase vera cambia.
    let openFolder = null;
    let lastPhaseSeen = null;

    function viewPhase(player) {
        const cur = phase(player);
        // Cambiata la fase vera si riparte puliti: cartella chiusa e partenza
        // dello spostamento da riscegliere (entrando in `sposta` la selezione è
        // quella dell'attacco appena chiuso, e non deve comandare).
        if (lastPhaseSeen !== cur) { lastPhaseSeen = cur; openFolder = null; moveArmed = false; moveVessel = null; moveVesselProv = null; }
        return (openFolder && GA().PHASES.indexOf(openFolder) >= 0) ? openFolder : cur;
    }

    // Sto sbirciando: la cartella aperta non è la fase in corso, o non è il mio
    // turno. Si legge, non si agisce.
    function peeking(player) { return !isPlaying(player) || viewPhase(player) !== phase(player); }

    // Spegne i comandi di un blocco: è la traduzione visiva di "questa cartella
    // la stai solo guardando". Il rifiuto vero resta di game-actions.js
    // (requirePhase), qui si evita solo il click che non poteva funzionare.
    function freeze(box) {
        if (!box) return;
        box.querySelectorAll('button, input, select').forEach(el => { el.disabled = true; });
    }

    function renderPhases(player) {
        const box = $('bp-phases');
        const cur = GA().phaseIndex(player);
        const view = viewPhase(player);
        const peek = peeking(player);
        box.innerHTML = '';
        GA().PHASES.forEach((f, i) => {
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'bp-phase-chip' + (i === cur ? ' now' : i < cur ? ' done' : '') +
                (f === view ? ' open' : '') + (f === view && peek ? ' peek' : '');
            chip.innerHTML = '<span class="n">' + (i < cur ? '✓' : i + 1) + '</span><span class="t"></span>';
            chip.querySelector('.t').textContent = GA().PHASE_LABEL[f];
            chip.title = 'Apri la cartella "' + GA().PHASE_LABEL[f] + '"' +
                (i === cur ? ' (la fase in corso)' : ' — solo per guardare');
            chip.addEventListener('click', () => { openFolder = f; render(); });
            box.appendChild(chip);
        });

        // Una riga sola: il nome della fase è già scritto grande sulla linguetta
        // accesa, qui serve solo cosa ci si fa.
        setText('bp-phase-sub', GA().PHASE_HINT[view]);

        // Perché i comandi sono spenti: detto qui una volta, invece che
        // ripetuto su ogni bottone.
        const note = $('bp-peek-note');
        if (!peek) {
            note.style.display = 'none';
        } else {
            note.style.display = '';
            note.textContent = observing(player)
                ? SPECTATE_MSG
                : !isPlaying(player)
                ? 'Non è il tuo turno: la plancia si legge, non si tocca.'
                : GA().PHASES.indexOf(view) < cur
                    ? 'Fase già chiusa: la stai rileggendo. Ora sei in "' + GA().PHASE_LABEL[GA().PHASES[cur]] + '".'
                    : 'Fase non ancora aperta: prima devi chiudere "' + GA().PHASE_LABEL[GA().PHASES[cur]] + '".';
            if (isPlaying(player)) {
                const back = document.createElement('button');
                back.type = 'button';
                back.className = 'bp-mini wide';
                back.textContent = '↩ torna alla fase in corso';
                back.addEventListener('click', () => { openFolder = null; render(); });
                note.appendChild(back);
            }
        }

        // Blocchi che esistono solo in una cartella.
        // I COMMERCI non sono più qui: vivono nel foglio ⚖ Mercato, che si
        // consulta in qualunque momento. Non si nascondono fuori fase — si
        // spengono da soli, perché renderTrade misura `isPlaying` (tutto il
        // proprio turno, in qualunque fase) e disabilita i comandi fuori turno.
        $('fase-schiera').style.display = view === 'schiera' ? '' : 'none';
        $('fase-spie').style.display = view === 'costruisci' ? '' : 'none';
        if ($('fase-magazzino')) $('fase-magazzino').style.display = view === 'costruisci' ? '' : 'none';
        if ($('fase-conti')) $('fase-conti').style.display = view === 'costruisci' ? '' : 'none';
        $('fase-sposta').style.display = view === 'sposta' ? '' : 'none';

        const next = $('bp-next-phase');
        const last = cur === GA().PHASES.length - 1;
        next.textContent = last ? '✓ Chiudi il turno'
            : 'Fatto → ' + GA().PHASE_LABEL[GA().PHASES[cur + 1]];
        next.className = 'bp-next' + (last ? ' end' : '');
        next.disabled = !isPlaying(player) || !!player.conquista;
    }

    // Avanti di una fase, o la chiusura del turno dall'ultima: lo usano il
    // bottone in fondo alla colonna e quello della vista semplice.
    function advanceOrEnd() {
        const player = currentPlayer();
        if (!player) return;
        if (GA().phaseIndex(player) === GA().PHASES.length - 1) { askEndTurn(); return; }
        run(GA().nextPhase(player));
    }

    $('bp-next-phase').addEventListener('click', advanceOrEnd);

    // ---------- reclute in attesa (§5.1) ----------
    // Due mucchi: LIBERE (dove vuole) e OBBLIGATORIE (nella provincia dell'edificio
    // che le ha prodotte). Il totale finisce anche nel badge della barra in alto,
    // perché è il primo numero che il giocatore deve vedere quando tocca a lui.

    function renderDeployPanel(player) {
        const free = player.recluteDaSchierare || 0;
        const bound = GA().boundPool(player);
        const boundTot = GA().boundTotal(player);
        const tot = free + boundTot;
        const myTurn = inPhase(player, 'schiera');

        setText('bp-pool', tot);
        setText('board-reinf-num', tot);
        // Una riga, e in italiano: "1 reclute" si legge come un errore e distrae
        // da quello che il numero sta dicendo.
        $('bp-pool-note').innerHTML =
            (tot === 1 ? 'recluta in mano' : 'reclute in mano') +
            ' · <em class="free">' + free + (free === 1 ? ' libera' : ' libere') + '</em>' +
            ' · <em class="bound">⚑ ' + boundTot +
            (boundTot === 1 ? ' obbligatoria' : ' obbligatorie') + '</em>';

        const badge = $('board-reinforce');
        badge.className = 'reinf-badge' + (!tot ? ' empty' : myTurn ? ' hot' : ' pending');
        badge.title = tot
            ? tot + ' reclute da schierare: ' + free + ' libere, ' + boundTot + ' obbligatorie'
            : 'Nessuna recluta in attesa';

        const list = $('bp-bound-list');
        list.innerHTML = '';
        const ids = Object.keys(bound).filter(id => bound[id] > 0);
        if (ids.length) {
            const head = document.createElement('div');
            head.className = 'bp-bound-head';
            head.textContent = 'Nascono da Capitale, Città e Fortezza: si schierano solo lì.';
            list.appendChild(head);

            ids.forEach(id => {
                const path = R.engine.path(id);
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'bp-bound-row';
                b.disabled = !myTurn;
                b.innerHTML = '<span class="bp-bound-n">+' + bound[id] + '</span>' +
                    '<span class="bp-bound-name"></span>' +
                    '<span class="bp-bound-go">schiera qui</span>';
                b.querySelector('.bp-bound-name').textContent = path ? R.provinceLabel(path) : id;
                b.addEventListener('click', () => {
                    selectedProvId = id;
                    run(GA().deployBound(player, id));
                });
                list.appendChild(b);
            });

            if (ids.length > 1) {
                const all = document.createElement('button');
                all.type = 'button';
                all.className = 'bp-act';
                all.disabled = !myTurn;
                all.innerHTML = '<span class="bp-act-name">Schiera tutte le obbligatorie</span>' +
                    '<span class="bp-act-cost">' + boundTot + '</span>';
                all.addEventListener('click', () => run(GA().deployAllBound(player)));
                list.appendChild(all);
            }
        }

        const note = $('bp-deploy-note');
        if (!tot) note.textContent = 'Nessuna recluta in attesa: arrivano a inizio turno.';
        else if (!myTurn) note.textContent = 'Le schiererai quando tocca a te.';
        else note.textContent = 'Clicca una provincia sulla mappa e usa + e −. Finché non chiudi la fase puoi spostarle a piacere.';

        // Il riquadro sparisce del tutto quando non c'è niente da schierare: una
        // fila di zeri è rumore, e in fase 1 senza reclute non c'è altro da fare
        // che passare avanti.
        $('bp-recruit-pool').classList.toggle('empty', !tot);
    }

    // ---------- cursore di schieramento sulla mappa ----------
    // In fase 1 le truppe si muovono anche senza guardare il pannello: sopra la
    // provincia selezionata compare un − N + ancorato alla mappa. È HTML e non
    // SVG apposta: dentro l'SVG i bottoni scalerebbero con lo zoom fino a
    // diventare impraticabili sulle province piccole.
    // La posizione si insegue con requestAnimationFrame perché pan e zoom della
    // mappa non emettono eventi: si misura la sola provincia selezionata.

    const hud = $('map-deploy-hud');
    let hudRaf = null;
    let hudLast = '';

    function placeHud() {
        const pos = selectedProvId && R.provinceScreenPos(selectedProvId);
        if (!pos || !pos.visible) { hud.style.visibility = 'hidden'; return; }
        hud.style.visibility = 'visible';
        const key = Math.round(pos.x) + ':' + Math.round(pos.y);
        if (key === hudLast) return;
        hudLast = key;
        hud.style.left = pos.x + 'px';
        hud.style.top = pos.y + 'px';
    }

    function trackHud() {
        if (hud.style.display === 'none') { hudRaf = null; return; }
        placeHud();
        hudRaf = requestAnimationFrame(trackHud);
    }

    function renderMapHud(player) {
        const path = selectedProvId ? R.engine.path(selectedProvId) : null;
        // Mentre si sceglie dove fondare la Capitale (vista semplice) il −/+ coprirebbe
        // proprio la provincia consigliata.
        const on = path && inPhase(player, 'schiera') && R.engine.owner(path) === player.name && !liteCapPick;
        if (!on) {
            hud.style.display = 'none';
            if (hudRaf) { cancelAnimationFrame(hudRaf); hudRaf = null; }
            return;
        }

        const rec = GA().placedPool(player)[path.id] || { libere: 0, vincolate: 0 };
        const messe = rec.libere + rec.vincolate;
        const attesa = GA().boundPool(player)[path.id] || 0;
        const libere = player.recluteDaSchierare || 0;

        hud.querySelector('.mdh-name').textContent = R.provinceLabel(path);
        setText('mdh-troops', R.countPiece(path, 'soldato'));
        setText('mdh-added', messe ? '+' + messe : '');
        $('mdh-minus').disabled = !Math.min(messe, spareOf(path));
        $('mdh-plus').disabled = !(libere || attesa);
        setText('mdh-note', attesa
            ? '⚑ ' + attesa + ' obbligatorie da posare qui'
            : libere ? libere + ' libere in mano' : 'nessuna recluta in mano');

        hud.style.display = 'block';
        hudLast = '';
        placeHud();
        if (!hudRaf) hudRaf = requestAnimationFrame(trackHud);
    }

    // Il + posa prima le obbligatorie della provincia: sono quelle che non hanno
    // altro posto dove andare, tenerle in mano è solo un modo di scordarsele.
    $('mdh-plus').addEventListener('click', () => {
        const player = currentPlayer();
        if (!player || !selectedProvId) return;
        const attesa = GA().boundPool(player)[selectedProvId] || 0;
        run(attesa ? GA().deployBound(player, selectedProvId, 1) : GA().deploy(player, selectedProvId, 1));
    });

    $('mdh-minus').addEventListener('click', () => {
        const player = currentPlayer();
        if (!player || !selectedProvId) return;
        run(GA().undeploy(player, selectedProvId, 1));
    });

    // ---------- pannello sinistro ----------

    // ---------- Obiettivi di prestigio (§10) ----------
    // Il piano del regno nella corona: le tre medaglie (5/3/2), la spunta
    // AUTOMATICA dal vivo (R.objectivesFor rivaluta a ogni render) e lo storico
    // dei cicli conclusi, sempre consultabile. Contenuto tutto nostro: niente
    // escaping. Se il regno non ha un binario storico, il blocco sparisce.
    // NON archivia più niente da qui: la chiusura di un ciclo è un fatto della
    // partita, non del render, e la fa GameActions.closeCycle a fine giro —
    // prima dipendeva da chi apriva la plancia, e fotografava lo stato di
    // allora invece di quello di fine ciclo.
    const CICLO_ROMANO = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
    function medalClass(pts) { return pts >= 5 ? 'm5' : pts >= 3 ? 'm3' : 'm2'; }

    // Il PROGRESSO di un obiettivo (regola dell'utente: "a che punto sei verso il
    // completamento — quanto manca o quante province hai già sul totale"). Il dato
    // è già in evaluate: `misura` = quanto hai adesso, `soglia` = quanto serve.
    // La barra si mostra solo quando c'è un conteggio da riempire (soglia ≥ 2): un
    // obiettivo sì/no — costruisci un Mercato, possiedi una Fortezza — lo dice già
    // la spunta ✓/○, e "0 / 1" non aggiungerebbe nulla.
    function objProgress(o) {
        // Obiettivi con un DETTAGLIO (presidio dei confini): la barra conta le
        // province già a posto sul totale, e sotto si nominano quelle da rinforzare.
        const d = o.dettaglio;
        if (d && typeof d.tot === 'number' && d.tot > 0) {
            const pct = Math.max(0, Math.min(100, (d.ok / d.tot) * 100));
            const manca = d.tot - d.ok;
            const cls = o.completato ? ' full' : (manca <= 1 ? ' near' : '');
            const coda = o.completato ? 'fatto' : ('mancano ' + manca);
            const nomi = (d.deboli || []).map(id => provNameOf(id)).join(', ');
            return '<div class="bo-prog' + cls + '">' +
                '<div class="bo-prog-bar"><span style="width:' + pct.toFixed(0) + '%"></span></div>' +
                '<span class="bo-prog-num">' + d.ok + ' / ' + d.tot + ' ' + (d.etichetta || '') + '<em>' + coda + '</em></span>' +
            '</div>' + (nomi && !o.completato ? '<div class="bo-desc">Da rinforzare: ' + nomi + '.</div>' : '');
        }
        const cur = o.misura, tgt = o.soglia;
        if (typeof cur !== 'number' || !isFinite(cur) || cur < 0) return '';
        if (typeof tgt !== 'number' || !isFinite(tgt) || tgt <= 1) return '';
        const c = Math.round(cur), t = Math.round(tgt);
        const pct = Math.max(0, Math.min(100, (c / t) * 100));
        const manca = Math.max(0, t - c);
        const cls = o.completato ? ' full' : (manca <= Math.max(1, t * 0.25) ? ' near' : '');
        const coda = o.completato ? 'fatto' : ('manca ' + manca);
        return '<div class="bo-prog' + cls + '">' +
            '<div class="bo-prog-bar"><span style="width:' + pct.toFixed(0) + '%"></span></div>' +
            '<span class="bo-prog-num">' + c + ' / ' + t + '<em>' + coda + '</em></span>' +
        '</div>';
    }

    // Gli id delle province del GRUPPO di un obiettivo, letti dal `hint` (la
    // lettura macchina che objectives.js espone, la stessa che usa bot.js). Un
    // hint può avere `region` (un Set), `provinces` (un array) o `province` (una
    // stringa), e per gli obiettivi combinati (`tutti`) è un array di hint: si
    // scorrono tutti. Vuoto = niente da mostrare sulla mappa (oro, Popolarità…).
    function objRegionIds(hint) {
        const out = [];
        const walk = (h) => {
            if (!h) return;
            if (Array.isArray(h)) { h.forEach(walk); return; }
            if (h.region && h.region.forEach) h.region.forEach(id => out.push(id));
            if (Array.isArray(h.provinces)) h.provinces.forEach(id => out.push(id));
            if (typeof h.province === 'string') out.push(h.province);
        };
        walk(hint);
        return out.filter((id, i) => out.indexOf(id) === i);
    }

    function renderObjectives(player) {
        const box = $('bp-objectives');
        if (!box) return;
        const data = R.objectivesFor ? R.objectivesFor(player) : null;
        if (!data) { box.innerHTML = ''; box.style.display = 'none'; return; }
        box.style.display = '';
        const rows = data.items.map(o => {
            const ids = objRegionIds(o.hint);
            const mapBtn = (ids.length && R.spotlightObjective)
                ? `<button type="button" class="bo-map" data-ids="${ids.join(',')}"
                        title="Chiude il foglio e accende sulla mappa le province di questo obiettivo">🔍 Vedi sulla mappa</button>`
                : '';
            return `
            <div class="bo-item${o.completato ? ' done' : ''}">
                <span class="bo-medal ${medalClass(o.punti)}">${o.punti}</span>
                <div class="bo-body">
                    <div class="bo-top"><span class="bo-chip t-${o.tipo}">${o.tier}</span><span class="bo-title">${o.titolo}</span></div>
                    <div class="bo-desc">${o.descrizione}</div>
                    <div class="bo-check"><span class="bo-mark">${o.completato ? '✓' : '○'}</span> ${o.check}</div>
                    ${objProgress(o)}
                    ${mapBtn}
                </div>
            </div>`;
        }).join('');
        const totale = player.puntiPrestigio || 0;
        // LA LEVA (§10, regola dell'utente): quel che gli obiettivi già compiuti
        // varranno in UOMINI a inizio del ciclo prossimo. È la ricompensa che si
        // sente — il prestigio è una promessa lontana, e oggi pure sospesa —
        // quindi sta in cima, sotto il punteggio, non in fondo alla pagina.
        const lev = (typeof Objectives !== 'undefined' && Objectives.leva)
            ? Objectives.leva(data) : data.punti;
        const levaMax = (typeof Objectives !== 'undefined' && Objectives.leva)
            ? Objectives.leva({ punti: data.puntiMax }) : data.puntiMax;
        box.innerHTML =
            '<div class="bp-title">Prestigio</div>' +
            '<div class="bo-total"><span class="bo-total-num">' + totale + '</span>' +
                '<span class="bo-total-unit">punti accumulati</span>' +
                (data.punti ? '<span class="bo-total-live">+' + data.punti + ' in corso</span>' : '') + '</div>' +
            '<div class="bo-head"><span class="bo-cycle">Obiettivi · Ciclo ' + (CICLO_ROMANO[data.ciclo] || data.ciclo) + '</span>' +
                '<span class="bo-score">' + data.punti + ' / ' + data.puntiMax + '</span></div>' +
            '<div class="bo-leva' + (lev ? ' on' : '') + '">' +
                '<span class="bo-leva-num">+' + lev + '</span>' +
                '<span class="bo-leva-txt">soldati alla leva del Ciclo ' +
                    (CICLO_ROMANO[data.ciclo + 1] || (data.ciclo + 1)) +
                    ' <em>(fino a ' + levaMax + ': un obiettivo compiuto vale i suoi punti in uomini)</em></span>' +
            '</div>' +
            '<div class="bo-list">' + rows + '</div>' +
            objHistoryHtml(player);
    }

    function objHistoryHtml(player) {
        const hist = (player.obiettiviStorico || []).slice().sort((a, b) => a.ciclo - b.ciclo);
        if (!hist.length) return '';
        const cicli = hist.map(h => {
            const items = h.items.map(i =>
                '<div class="bh-item' + (i.completato ? ' done' : '') + '">' +
                    '<span class="bh-mark">' + (i.completato ? '✓' : '✗') + '</span>' +
                    '<span class="bh-pts">' + i.punti + '</span>' +
                    '<span class="bh-title">' + i.titolo + '</span></div>').join('');
            const leva = h.leva ? ' <span class="bh-leva">+' + h.leva + ' soldati</span>' : '';
            return '<div class="bh-cycle"><div class="bh-head">Ciclo ' + (CICLO_ROMANO[h.ciclo] || h.ciclo) +
                ' <span class="bh-score">' + h.punti + ' / ' + h.puntiMax + '</span>' + leva + '</div>' + items + '</div>';
        }).join('');
        return '<details class="bp-fold bo-history"><summary>Storico obiettivi</summary>' +
            '<div class="bp-fold-body">' + cicli + '</div></details>';
    }

    // ---------- POLITICA DEL REGNO (§8-bis, js/politics.js) ----------
    // La Popolarità decide QUANTO il regno riceve, la politica COME si divide
    // fra reclute e raccolto. Il grado non si sceglie da un cursore: si sposta
    // con i DECRETI del Consiglio della Corona. Qui si disegna; le regole pure
    // stanno in politics.js e le mutazioni in game-actions.js.

    // Le sagome: la SPADA dei signori e il MARTELLO dei lavoratori. Il martello
    // è inclinato di 20° perché dritto sembra una T maiuscola; l'Equilibrio è i
    // due simboli affiancati, che si spiega da sé meglio di una bilancia.
    // (Una falce era stata provata e scartata: sembrava una scimitarra.)
    const POL_SPADA = '<path d="M12 0.8 14.1 5.2V14H9.9V5.2Z"/>' +
        '<rect x="4.8" y="14" width="14.4" height="2.4" rx="1.2"/>' +
        '<rect x="10.8" y="16.4" width="2.4" height="4.2" rx="1.1"/>' +
        '<circle cx="12" cy="21.4" r="1.9"/>';
    const POL_MARTELLO = '<g transform="rotate(-20 12 12)">' +
        '<rect x="3" y="3.2" width="18" height="6.4" rx="1.9"/>' +
        '<rect x="10.4" y="9.2" width="3.2" height="12.4" rx="1.6"/></g>';
    const POL_GLIFI = {
        spada: POL_SPADA,
        martello: POL_MARTELLO,
        bilancia: '<g transform="translate(0.4,3.2) scale(0.44)">' + POL_SPADA + '</g>' +
                  '<g transform="translate(12,3.2) scale(0.44)">' + POL_MARTELLO + '</g>'
    };

    function polGlifo(nome, px) {
        return '<svg viewBox="0 0 24 24" aria-hidden="true" class="pol-ico" style="width:' + px +
            'px;height:' + px + 'px">' + (POL_GLIFI[nome] || '') + '</svg>';
    }

    function POL() { return (typeof Politics !== 'undefined') ? Politics : null; }

    // Quel che il regno raccoglierebbe SENZA la politica: serve al
    // traboccamento (Politics.spill), cioè a dire i numeri veri e non quelli
    // nominali. Stessa lettura di turnProduction, dalla mappa.
    function polBase(player, paths, connectedSet) {
        const P = POL();
        const eff = P ? P.activeEffects(player.decretiAttivi, R.turn()) : { bloccate: {}, extra: {} };
        let risorse = 0;
        (paths || []).forEach(path => {
            if (!connectedSet.has(path.id)) return;
            if (eff.bloccate[path.id]) return;
            if (!R.resourceKeyOf(path)) return;
            risorse += 1 + (eff.extra[path.id] || 0);
        });
        return { militare: Math.floor((paths || []).length / 3), produzione: risorse };
    }

    // La resa di un grado, coi numeri veri: quel che la terra dà più quel che
    // la Popolarità aggiunge, spostato dalla politica.
    function polResa(player, grado, pop, base) {
        const P = POL();
        const e = P.effect(pop, grado, base);
        const pk = P.perks(grado, R.turn());
        const cavOk = GR().isUnlocked('cavaliere', R.turn());
        return {
            uomini: Math.max(0, base.militare + e.militare),
            risorse: Math.max(0, base.produzione + e.produzione),
            perk: (pk.cavaliere || (grado === -2)) && !cavOk ? '' : pk.testo
        };
    }

    function renderPolitics(player, pop, paths, connectedSet) {
        const el = $('bp-politics');
        const P = POL();
        if (!el || !P) return;
        if (!pop) {
            el.innerHTML = '<div class="bp-effect flat">Senza Capitale il Consiglio non siede: ' +
                'il regno non ha una politica.</div>';
            return;
        }

        const grado = player.politica || 0;
        const g = P.grade(grado);
        const base = polBase(player, paths, connectedSet);
        const mia = polResa(player, grado, pop.totale, base);

        // L'ASSE: la spada a un capo, il martello all'altro, il segno di dove
        // sei. Cinque riquadri uno accanto all'altro sembravano bottoni da
        // premere e non dicevano che è una scala con due estremi.
        const perc = ((grado - P.MIN) / (P.MAX - P.MIN)) * 100;
        const tacche = P.GRADES.map(x => {
            const on = x.v === grado;
            const left = ((x.v - P.MIN) / (P.MAX - P.MIN)) * 100;
            return '<i class="pol-tick' + (on ? ' on' : '') + '" style="left:' + left + '%"' +
                ' title="' + x.label + ' — ' + x.nota + '"></i>';
        }).join('');

        // «Se il Consiglio spostasse la corona»: i gradi vicini coi loro numeri
        // veri. È la domanda che si fa il giocatore, e un elenco di cinque
        // righe astratte non le rispondeva.
        const vicini = [grado - 1, grado, grado + 1].filter(v => v >= P.MIN && v <= P.MAX);
        const carte = vicini.map(v => {
            const r = polResa(player, v, pop.totale, base);
            return '<div class="pol-card' + (v === grado ? ' on' : '') + '">' +
                '<div class="pol-card-t">' + P.grade(v).label + '</div>' +
                '<div class="pol-card-n">' + r.uomini + '⚔ · ' + r.risorse + '🌾</div>' +
                '<div class="pol-card-p">' + (r.perk || '') + '</div></div>';
        }).join('');

        // Lo stato del Consiglio, e i decreti.
        const slot = P.councilSlot(R.turn(), player.nato || 1);
        let testa;
        if (!slot) {
            const t = P.nextCouncilTurn(R.turn());
            testa = '<div class="bp-effect flat">Il Consiglio è chiuso. Torna a riunirsi nel ' +
                Chronicle.yearOfTurn(t) + '.</div>';
        } else {
            const fatti = GA().councilIssued(player, R.turn()) || [];
            const speso = fatti.length >= P.MAX_DECREES;
            const left = P.councilTurnsLeft(R.turn(), player.nato || 1);
            testa = '<div class="bp-effect' + (speso ? ' flat' : '') + '">' + P.SLOT_LABEL[slot] +
                (speso ? ': il decreto è già stato emanato.'
                       : ': ancora ' + left + (left === 1 ? ' turno' : ' turni') + ' per un decreto.') +
                '</div>';
        }

        el.innerHTML =
            '<div class="pol-axis">' +
                '<span class="pol-end' + (grado < 0 ? ' on' : '') + '">' + polGlifo('spada', 24) + '</span>' +
                '<span class="pol-track">' + tacche +
                    '<i class="pol-mark" style="left:' + perc + '%"></i></span>' +
                '<span class="pol-end' + (grado > 0 ? ' on' : '') + '">' + polGlifo('martello', 24) + '</span>' +
            '</div>' +
            '<div class="pol-now">' + polGlifo(g.glifo, 18) + (g.doppio ? polGlifo(g.glifo, 18) : '') +
                '<b>' + g.label + '</b></div>' +
            '<div class="pol-note">' + g.nota + '</div>' +
            '<div class="bp-effect' + (pop.totale >= 4 ? '' : pop.totale <= 2 ? ' bad' : ' flat') + '">' +
                'Con Popolarità ' + pop.totale + '/5 il regno riceve <b>' + mia.uomini +
                (mia.uomini === 1 ? ' uomo' : ' uomini') + '</b> e <b>' + mia.risorse +
                (mia.risorse === 1 ? ' risorsa' : ' risorse') + '</b> in questo turno.' +
                (mia.perk ? ' In più: ' + mia.perk + '.' : '') + '</div>' +
            '<div class="pol-sub">Se il Consiglio spostasse la corona:</div>' +
            '<div class="pol-cards">' + carte + '</div>' +
            '<div class="pol-foot">Il totale non cambia mai: la politica sposta il favore da un ' +
                'ceto all\'altro.</div>' +
            testa +
            polDecreesHtml(player, -1, connectedSet) +
            polDecreesHtml(player, 1, connectedSet) +
            polActiveHtml(player);
    }

    // Le tessere dei decreti, con la stessa veste delle costruzioni
    // (buildTile/costChips): acceso = si può fare adesso, gettone rosso = quel
    // che manca. Chi chiede una provincia la sceglie da una TENDINA (regola
    // dell'utente), ristretta ai soli collegati per i decreti che toccano il
    // raccolto (corvée, affranca — campo `collegata` del decreto).
    function polDecreesHtml(player, verso, connectedSet) {
        const P = POL();
        const titolo = verso < 0 ? 'Decreti verso la nobiltà' : 'Decreti verso il popolo';
        const tiles = P.decreesFor(verso).map(d => polDecreeTile(player, d, connectedSet)).join('');
        return '<div class="bp-title pol-head">' + polGlifo(verso < 0 ? 'spada' : 'martello', 14) +
            '<span>' + titolo + '</span></div><div class="bp-tiles">' + tiles + '</div>';
    }

    // Le province su cui QUESTO decreto si può emanare: proprie, adatte al tipo
    // (risorsa / Città), col presidio per gli uomini, senza un decreto già in
    // corso, e — per i decreti `collegata` — collegate alla rete (§4). È l'elenco
    // della tendina, e combacia con i controlli di `issueDecree`.
    function polEligibleProvinces(player, d, connectedSet) {
        if (!d.prov) return [];
        const presi = new Set((player.decretiAttivi || []).map(a => a.prov));
        return R.ownedPaths(player.name).filter(path => {
            if (presi.has(path.id)) return false;
            const haCitta = R.countPiece(path, 'citta') > 0;
            const haCap = R.countPiece(path, 'capitale') > 0;
            if (d.prov.noCapitale && haCap) return false;
            if (d.prov.noCitta && haCitta) return false;
            if (d.prov.tipo === 'risorsa' && !R.resourceKeyOf(path)) return false;
            if (d.prov.tipo === 'citta' && !haCitta) return false;
            if (d.prov.soldati && spareOf(path) < d.prov.soldati) return false;
            if (d.prov.minUomini && R.countPiece(path, 'soldato') < d.prov.minUomini) return false;
            if (d.prov.collegata && connectedSet && !connectedSet.has(path.id)) return false;
            return true;
        }).map(path => ({ id: path.id, label: R.provinceLabel(path) }));
    }

    function polDecreeTile(player, d, connectedSet) {
        const P = POL();
        const cap = R.getCapitalPathFor(player);
        const v = P.canIssue(d.id, {
            turno: R.turn(), nato: player.nato || 1, grado: player.politica || 0,
            emanati: GA().councilIssued(player, R.turn()) || [], haCapitale: !!cap
        });
        const manca = polMissing(player, d);
        let nota = v.ok ? '' : v.motivo;
        let can = v.ok && !Object.keys(manca).length;

        // La provincia: una tendina delle province adatte. La tessera è accesa
        // solo se ce n'è almeno una; il provId vero lo legge il click dalla
        // tendina, non da un attributo congelato al render.
        let elenco = [];
        if (d.prov) {
            elenco = polEligibleProvinces(player, d, connectedSet);
            if (can && !elenco.length) {
                can = false;
                nota = d.prov.collegata ? 'Nessuna provincia adatta e collegata.'
                    : d.prov.minUomini ? 'Nessuna provincia con ' + d.prov.minUomini + ' uomini schierati.'
                    : 'Nessuna provincia adatta.';
            }
        }

        const chips = [];
        if (d.costo.monete) {
            chips.push('<span class="bt-cost' + (manca.monete ? ' short' : '') + '">' +
                '<span class="bt-glyph">🪙</span><b>' + d.costo.monete + '</b></span>');
        }
        Object.keys(d.costo.scorte || {}).forEach(k => {
            chips.push('<span class="bt-cost' + (manca[k] ? ' short' : '') + '">' +
                '<svg viewBox="0 0 100 100"><use href="#res-' + k + '"></use></svg><b>' +
                d.costo.scorte[k] + '</b></span>');
        });
        if (d.prov && d.prov.soldati) {
            chips.push('<span class="bt-cost"><span class="bt-glyph">⚔</span><b>' +
                d.prov.soldati + '</b></span>');
        }
        // Il feudo si paga con la provincia stessa: lo dice il gettone.
        if (d.cede) {
            chips.push('<span class="bt-cost short" title="La provincia torna terra di nessuno, per sempre">' +
                '<span class="bt-glyph">🏳</span><b>1 provincia</b></span>');
        }
        if (!chips.length) chips.push('<span class="bt-cost"><b>nessun costo</b></span>');

        const btn = '<button type="button" class="bp-tile ' + (can ? 'can' : 'no') +
            '" data-decree="' + d.id + '"' +
            (can ? '' : ' disabled') +
            ' title="' + (d.testo + ' — ' + d.effetto) + '">' +
            '<span class="bt-ico pol-ico-wrap">' + d.ico +
                '<i class="bt-badge">' + polGlifo(d.verso < 0 ? 'spada' : 'martello', 10) + '</i></span>' +
            '<span class="bt-name">' + d.nome + '</span>' +
            '<div class="bt-costs">' + chips.join('') + '</div>' +
            (nota ? '<span class="bt-why">' + tileNote(nota) + '</span>' : '') +
            '</button>';

        // Senza provincia è una tessera e basta. Con provincia, tessera + tendina
        // in un contenitore che fa da cella della griglia.
        if (!d.prov) return btn;
        const opts = elenco.map(p => '<option value="' + p.id + '">' + p.label + '</option>').join('');
        const sel = '<select class="pol-prov-select" data-for="' + d.id + '"' +
            (elenco.length ? '' : ' disabled') + '>' +
            (opts || '<option value="">—</option>') + '</select>';
        return '<div class="pol-decree">' + btn + sel + '</div>';
    }

    function polMissing(player, d) {
        const m = {};
        if ((d.costo.monete || 0) > (player.monete || 0)) m.monete = 1;
        Object.keys(d.costo.scorte || {}).forEach(k => {
            if (d.costo.scorte[k] > ((player.scorte && player.scorte[k]) || 0)) m[k] = 1;
        });
        return m;
    }

    // La conferma di un decreto: dice il passo politico e quel che costa, con
    // una riga sola per il prezzo che non sta in magazzino (una provincia che
    // smette di raccogliere, una Città che smette di versare) — è la parte che
    // il giocatore non può dedurre dai gettoni.
    function polAskDecree(player, id, provId) {
        const P = POL();
        const d = P && P.decree(id);
        if (!d) return;
        const dopo = P.grade(P.clamp((player.politica || 0) + d.verso));
        const path = provId && R.engine.path(provId);
        const dove = path ? ' in ' + R.provinceLabel(path) : '';

        // Il feudo non si torna indietro: la conferma lo dice con il nome della
        // provincia e quanti uomini se ne vanno con lei.
        if (d.cede && path) {
            const n = R.countPiece(path, 'soldato');
            R.confirm({
                title: d.nome,
                text: d.testo + '\n\nLa corona passa a ' + dopo.label + '.\n' +
                    R.provinceLabel(path) + ' torna terra di nessuno, per sempre: i suoi ' + n +
                    ' uomini restano col barone (i mercenari come fanti, i cavalieri come cavalieri).\n' +
                    'Tutto il resto si distrugge: costruzioni, navi, Generale. Per riaverla dovrai conquistarla.',
                ok: 'Concedi il feudo',
                tone: 'danger'
            }, () => run(GA().issueDecree(player, id, provId)));
            return;
        }

        R.confirm({
            title: d.nome,
            text: d.testo + '\n\nLa corona passa a ' + dopo.label + '.\n' +
                d.effetto + dove + '.',
            ok: 'Emana il decreto'
        }, () => run(GA().issueDecree(player, id, provId)));
    }

    function polActiveHtml(player) {
        const P = POL();
        const attivi = player.decretiAttivi || [];
        if (!attivi.length) return '';
        const righe = attivi.map(a => {
            const d = P.decree(a.id);
            const path = R.engine.path(a.prov);
            return '<div class="pol-active"><span>' + (d ? d.ico : '') + '</span>' +
                '<span class="pol-active-n">' + (d ? d.nome : a.id) + ' — ' +
                (path ? R.provinceLabel(path) : a.prov) + '</span>' +
                '<span>fino al ' + Chronicle.yearOfTurn(a.fino) + '</span></div>';
        }).join('');
        return '<div class="bp-title pol-head"><span>Decreti in corso</span></div>' + righe;
    }

    function renderPopEffect(pop, player) {
        const el = $('bp-pop-effect');
        if (!pop) {
            el.className = 'bp-effect flat';
            el.textContent = 'Costruisci una Capitale per attivare la Popolarità.';
            return;
        }
        // Il PRESTIGIO non viene più dalla Popolarità (regola dell'utente,
        // 2026-09-21: arriva solo dagli obiettivi, dalla presa di una Capitale
        // nemica e dalla rottura di un'alleanza). `popEffectOf` non ha più quel
        // campo, quindi questa riga scriveva "undefined prestigio per turno".
        //
        // Il grado di politica entra nel conto, se no questa riga e il pannello
        // qui sotto direbbero due cose diverse della stessa produzione.
        const grado = (player && player.politica) || 0;
        const e = GR().popEffectOf(pop.totale, grado);
        el.className = 'bp-effect ' + (pop.totale >= 4 ? '' : pop.totale <= 2 ? 'bad' : 'flat');
        el.textContent = 'Popolarità ' + pop.totale + '/5 → ' +
            signed(e.soldati) + ' soldati · ' + signed(e.risorse) + ' risorse per turno';
    }

    // ---------- cruscotto sempre visibile ----------
    // Oro, esercito, fede di stato e scorte: i quattro numeri con cui si decide
    // ogni mossa. Stanno fuori dalla parte che scorre (#bp-status), così
    // restano sotto gli occhi per tutto il turno, in qualunque cartella si sia.

    function renderTreasury(player, units, snapshot, connectedSet, pop) {
        let inc = KingdomStats.income(units, player.tassazione || 'normale');
        // Modello città: ogni città ha la sua tassa (e a Fedeltà 1 paga metà),
        // quindi il totale non è più «città × aliquota unica».
        let perCitta = false;
        if (GA().cityModelOn && GA().cityModelOn()) {
            const rep = GA().cityReport(player);
            if (rep) {
                perCitta = true;
                const tot = rep.list.reduce((s, c) => s +
                    GR().TAX_INCOME[c.tassa] * (c.capitale ? 1 : Cities.taxFactor(c.fedelta.totale)), 0);
                inc = Object.assign({}, inc, { total: Math.floor(tot), cities: rep.list.length });
            }
        }
        // Rotte commerciali (§7): +ROUTE_BONUS monete a rotta e le merci
        // concordate, a ogni giro — vanno nelle stesse righe delle tasse.
        const rot = KingdomStats.routeIncome(player, GR().ROUTE_BONUS || 0);
        const totMonete = inc.total + rot.monete;
        setText('bp-coins', (player.monete || 0).toLocaleString('it-IT'));
        const note = $('bp-income');
        const hasIncome = inc.cities || rot.rotte;
        note.textContent = hasIncome ? signed(totMonete) + ' per turno' : 'nessuna città, nessuna entrata';
        note.className = hasIncome ? 'good' : '';
        const voci = [];
        if (inc.cities) voci.push(perCitta
            ? inc.cities + ' città, ognuna con la sua tassa = ' + signed(inc.total)
            : inc.cities + ' città × ' + inc.rate + ' = ' + signed(inc.total));
        if (rot.rotte) voci.push(rot.rotte + (rot.rotte === 1 ? ' rotta commerciale' : ' rotte commerciali') + ' × ' +
            (GR().ROUTE_BONUS || 0) + ' = ' + signed(rot.monete) + ' (se la carovana arriva)');
        note.title = voci.length ? voci.join('\n') + ' (§7)' : 'Le entrate vengono dalle città e dalle rotte commerciali (§7).';

        // MAGAZZINO: quanto c'è (col tetto) e quanto entra o esce al prossimo
        // raccolto. Stessi numeri del foglio Mercato (GameActions.stockForecast).
        const prev = GA().productionForecast(player), st = GA().stockForecast(player, prev), cap = st.cap;
        $('bp-resources').innerHTML = RES_KEYS.map(k => {
            const r = st.risorse[k], over = r.ho > cap, netto = r.arriva - r.paga;
            return `
            <div class="bps-r${over ? ' over' : ''}" title="${stockTitle(k, r, st)}">
                <svg viewBox="0 0 100 100" aria-hidden="true"><use href="#res-${k}"></use></svg>
                <span class="bps-r-n">${r.ho}<span class="bps-cap">/${cap}</span></span>
                ${stockBar(k, r, cap)}
                <span class="bps-r-g${netto ? (netto < 0 ? ' neg' : '') : ' zero'}">${netto ? signed(netto) : '±0'}</span>
            </div>`;
        }).join('');
        renderStoreNote(player, cap);
        renderTreasuryUpgrade(player);
        renderUpkeepForecast(player);

        // Popolarità e politica sono due cose diverse: ognuna col suo nome.
        const somma = v => RES_KEYS.reduce((n, k) => n + prev.risorse[k][v], 0);
        const mod = [pop && ['Popolarità ' + pop.totale + '/5', somma('popolarita')], ['Politica', somma('politica')]]
            .filter(v => v && v[1]).map(v => v[0] + ': ' + signed(v[1])).join(' · ');
        const modEl = $('bp-pop-mod');
        modEl.style.display = mod ? '' : 'none';
        modEl.textContent = mod ? mod + ' (risorse per turno)' : '';

        // Fede di stato: è quella della Capitale (Risiko.stateReligionOf), quindi
        // perderla o spostarla cambia religione all'impero. Sta nel cruscotto
        // perché entra negli obiettivi e nelle razzie delle terre di nessuno.
        const faithEl = $('bp-faith-state');
        const fede = R.stateReligionOf ? R.stateReligionOf(player) : null;
        if (fede && window.Religions) {
            faithEl.innerHTML = '<span class="p-faith-dot" style="background:' +
                window.Religions.color(fede) + '"></span><span class="bps-faith-t"></span>';
            faithEl.querySelector('.bps-faith-t').textContent = window.Religions.label(fede);
            faithEl.title = 'Religione di stato: quella della Capitale';
        } else {
            faithEl.textContent = '—';
            faithEl.title = 'Senza Capitale non c\'è religione di stato';
        }
    }

    // La barra della scorta: pieno = quel che c'è, tratteggio = quel che arriva,
    // rosso = quel che se ne andrà. La lunghezza intera è il tetto del magazzino.
    function stockBar(k, r, cap) {
        const pct = n => Math.max(0, Math.min(100, n / cap * 100)).toFixed(1) + '%';
        const base = Math.min(r.ho, r.stima), punta = Math.max(Math.min(r.ho, cap), r.stima);
        return '<span class="stk" aria-hidden="true"><i class="' + (r.stima < r.ho ? 'giu' : 'su') + '" style="width:' + pct(punta) +
            ';--c:' + RESOURCES[k].colore + '"></i><i class="ho" style="width:' + pct(base) + ';background:' + RESOURCES[k].colore + '"></i></span>';
    }
    function stockTitle(k, r, st) {
        return RESOURCES[k].nome + ': ' + r.ho + ' in magazzino (tetto ' + st.cap + ')\n' +
            (r.eccesso ? 'A fine turno si vende l\'eccedenza: -' + r.eccesso + '\n' : '') +
            'Raccolto e carovane: ' + (r.arriva ? signed(r.arriva) : '0') + '\n' +
            (r.paga ? 'Mantenimento al turno ' + st.turno + ': -' + r.paga : '');
    }

    // ---------- MAGAZZINO E MANUTENZIONE (docs/regole/RISORSE_ECONOMIA.md) ----------
    // La riga d'allarme sotto le scorte: compare solo se c'è qualcosa da dire.
    function renderStoreNote(player, cap) {
        const el = $('bp-store-note');
        if (!el) return;
        const ga = GA();
        if (!ga || !ga.upkeepPreview || !R.turn || !R.turn()) { el.style.display = 'none'; return; }
        const parts = [];
        if (cap != null && GR().overflowOf) {
            const ov = GR().overflowOf(player.scorte || {}, cap);
            if (ov.totale) parts.push('<span class="warn">Magazzino pieno: a fine turno ' + (ov.monete
                ? ov.totale + ' in eccesso si vendono per ' + ov.monete + ' monete' + (ov.perse ? ' (' + ov.perse + ' perse)' : '')
                : ov.totale + ' in eccesso vanno perse (si vendono a lotti di ' + GR().OVERFLOW_LOT + ')') + '</span>');
        }
        const dorm = ga.dormantList(player);
        if (dorm.length) parts.push('💤 ' + dorm.length + (dorm.length === 1 ? ' struttura dormiente' : ' strutture dormienti'));
        const st = player.manutenzione || {};
        if (st.grano > 0) parts.push('<span class="warn">mancano ' + st.grano + ' Grano' +
            (GR().grainPaused(R.turn()) ? ': nella tregua (fino al turno ' + GR().GRAIN_PAUSE_TO + ') disertano 2 fanti a turno, Capitale e provincia più popolosa'
                : ': fino a ' + (Math.min(GR().GRAIN_DESERT_CAPITAL_MAX, st.grano) + st.grano) + ' fanti disertano a ogni turno') +
            ' — «Sfama le truppe» in fase Costruisci, o lasciali andare</span>');
        if (st.bestiame > 0) parts.push('<span class="warn">mancano ' + st.bestiame + ' Bestiame: un cavaliere diserta a ogni turno' +
            ' — «Nutri i cavalieri» in fase Costruisci, o lasciali andare</span>');
        if (st.pietraStrade > 0) parts.push('strade dissestate (' + st.pietraStrade + ' Pietra)');
        el.style.display = parts.length ? '' : 'none';
        el.innerHTML = parts.length ? '🏚 ' + parts.join(' · ') : '';
    }

    // COSTI DELLA CORONA (richiesta dei giocatori): nella fase Costruisci, cartella
    // #fase-conti, le prossime manutenzioni del regno — quando cadono e quanto
    // chiedono. Un gettone è in rosso se le scorte di ADESSO non bastano.
    // Non nel cruscotto: farlo crescere schiaccia le fasi (vedi #board-right).
    const UPKEEP_VOCE = {
        truppe:    { ico: '⚔', label: 'Truppe' },
        strutture: { ico: '🏰', label: 'Strutture' },
        migliorie: { ico: '🎭', label: 'Migliorie' }
    };
    function renderUpkeepForecast(player) {
        const box = $('bp-upkeep');
        if (!box) return;
        const ga = GA();
        if (!ga || !ga.upkeepForecast || !R.turn || !R.turn()) { box.innerHTML = ''; return; }
        const fc = ga.upkeepForecast(player);
        const T = fc.turno;
        const resName = k => (GR().RES_LABEL && GR().RES_LABEL[k]) || k;
        const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        // Conti dello stesso turno pescano dalle stesse scorte: si scalano in fila.
        const resta = Object.assign({}, fc.scorte);
        const righe = fc.conti.map(c => {
            const v = UPKEEP_VOCE[c.voce];
            // Tregua del Grano: fanti e cavalieri pagano in turni diversi.
            const etichetta = v.label + (c.solo === 'grano' ? ' (fanti)' : c.solo === 'bestiame' ? ' (cavalieri)' : '');
            const fra = c.turno - T;
            const quando = fra <= 0 ? 'questo turno' : 'turno ' + c.turno + ' · ' + (fra === 1 ? 'il prossimo' : 'fra ' + fra + ' turni');
            const voci = GR().RES.filter(k => c.risorse[k] > 0);
            let scoperto = false;
            const gettoni = voci.map(k => {
                const n = c.risorse[k];
                const manca = n > (resta[k] || 0);
                resta[k] = Math.max(0, (resta[k] || 0) - n);
                if (manca) scoperto = true;
                return '<span class="bpu-res' + (manca ? ' short' : '') + '">' + n + ' ' + esc(resName(k)) + '</span>';
            }).join('');
            let title = etichetta + ', ' + quando + '.';
            if (c.voce === 'truppe') {
                title += ' ' + c.fanti + ' fanti (1 Grano ogni ' + GR().UPKEEP_MEN_PER + '), ' +
                    c.cavalieri + ' cavalieri (1 Bestiame ogni ' + GR().UPKEEP_KNIGHTS_PER + '). ' +
                    'Se manca Grano, a ogni turno disertano fino a ' + GR().GRAIN_DESERT_CAPITAL_MAX +
                    ' fanti dalla Capitale e 1 da una provincia a caso (con più di ' + GR().GRAIN_DESERT_MIN_MEN +
                    ' uomini) per ogni Grano che manca, i mercenari per primi; se manca Bestiame, un cavaliere a turno. ' +
                    'Tregua del Grano dal turno ' + GR().GRAIN_PAUSE_FROM + ' al ' + GR().GRAIN_PAUSE_TO +
                    ': niente conto del Grano, e chi ha ancora un debito perde 1 fante dalla Capitale e 1 dalla provincia più popolosa a turno.';
            } else if (c.voce === 'strutture') {
                title += ' Capitale e Fortezze 1 Pietra, Città 1 Argilla, Mercati e navi 1 Legno, 1 Pietra ogni ' +
                    GR().UPKEEP_ROADS_PER + ' strade (' + c.strade + '). Chi non paga va dormiente 💤.';
            } else if (c.voce === 'migliorie') {
                title += ' ' + c.migliorie.map(m => GR().welfareLabel(m.key) + (m.dormiente ? ' (dormiente: crolla se non paga)' : '')).join(', ') +
                    '. 1 unità ciascuna.';
            }
            if (scoperto) title += ' Con le scorte di adesso non basta.';
            return '<div class="bpu-line' + (scoperto ? ' short' : '') + '" title="' + esc(title) + '">' +
                '<span class="bpu-ico">' + v.ico + '</span>' +
                '<span class="bpu-what">' + etichetta + ' <i>' + quando + '</i></span>' +
                '<span class="bpu-cost">' + (gettoni || '<span class="bpu-none">niente</span>') + '</span></div>';
        });
        box.innerHTML = righe.join('');
        // Debiti delle truppe aperti: la scelta sta qui, sotto i conti.
        const tregua = GR().grainPaused(T) || GR().grainPaused(T + 1);
        const debito = (fc.debito && fc.debito.grano) || 0;
        const debBes = (fc.debito && fc.debito.bestiame) || 0;
        const nota = txt => {
            const d = document.createElement('div');
            d.className = 'bpu-debt';
            d.textContent = txt;
            box.appendChild(d);
        };
        if (tregua) {
            nota('🕊 Tregua del Grano dal turno ' + GR().GRAIN_PAUSE_FROM + ' al ' + GR().GRAIN_PAUSE_TO +
                ': niente conto del Grano; chi ha ancora un debito perde solo 1 fante dalla Capitale e 1 dalla provincia più popolosa a turno, ' +
                'qualunque sia il Grano mancante. Dal ' + (GR().GRAIN_PAUSE_TO + 1) +
                ' torna la diserzione piena; il conto dopo è al turno ' + GR().nextGrainUpkeepTurn(GR().GRAIN_PAUSE_TO + 1) + '.');
        }
        if (debito > 0) {
            nota('🏃 Le truppe aspettano ' + debito + ' Grano: ' +
                (GR().grainPaused(T + 1)
                    ? 'nella tregua disertano 2 fanti a turno (Capitale e provincia più popolosa), dal turno ' +
                      (GR().GRAIN_PAUSE_TO + 1) + ' fino a ' + (Math.min(GR().GRAIN_DESERT_CAPITAL_MAX, debito) + debito) + ' fanti.'
                    : 'se non paghi, al prossimo turno disertano fino a ' +
                      (Math.min(GR().GRAIN_DESERT_CAPITAL_MAX, debito) + debito) + ' fanti.') +
                ' Il Grano che raccogli non salda da solo.');
            const btn = troopGrainButton(player, inPhase(player, 'costruisci'));
            if (btn) box.appendChild(btn);
        }
        if (debBes > 0) {
            nota('🏃 I cavalieri aspettano ' + debBes + ' Bestiame: se non paghi, al prossimo turno un cavaliere diserta. ' +
                'Il Bestiame che raccogli non salda da solo.');
            const btn = troopGrainButton(player, inPhase(player, 'costruisci'), 'bestiame');
            if (btn) box.appendChild(btn);
        }
        const hint = $('bp-upkeep-hint');
        if (hint) {
            const primo = fc.conti[0];
            const scoperti = box.querySelectorAll('.bpu-line.short').length;
            hint.textContent = (debito ? debito + ' Grano dovuti alle truppe · ' : '') +
                (debBes ? debBes + ' Bestiame dovuti ai cavalieri · ' : '') +
                (primo ? 'il primo: ' + (primo.turno === T ? 'questo turno' : 'turno ' + primo.turno) : '') +
                (scoperti ? ' · ' + scoperti + ' scopert' + (scoperti === 1 ? 'o' : 'i') : '');
        }
    }

    // «SFAMA LE TRUPPE» / «NUTRI I CAVALIERI» (regola dell'utente 2026-12-03):
    // il debito delle truppe non si salda più da sé, il regno sceglie se
    // pagarlo (anche solo in parte) o lasciar disertare. `res`: 'grano'
    // (default) o 'bestiame'. null se non c'è debito.
    function troopGrainButton(player, myTurn, res) {
        const k = res === 'bestiame' ? 'bestiame' : 'grano';
        const nome = k === 'grano' ? 'Grano' : 'Bestiame';
        const debito = (player.manutenzione && player.manutenzione[k]) || 0;
        if (!(debito > 0)) return null;
        const hai = (player.scorte && player.scorte[k]) || 0;
        const n = Math.min(debito, hai);
        const why = !myTurn ? 'Solo nel tuo turno, in fase costruzioni.'
            : (!hai ? (k === 'grano' ? 'Non hai Grano: i fanti continueranno a disertare.'
                                     : 'Non hai Bestiame: i cavalieri continueranno a disertare.') : null);
        return actionButton((k === 'grano' ? 'Sfama le truppe' : 'Nutri i cavalieri') + (n && n < debito ? ' (in parte)' : ''),
            (n || debito) + ' ' + nome + (n && n < debito ? ' di ' + debito : ''),
            why ? shorten(why) : null,
            () => run(GA().payTroopGrain(player, k)));
    }

    // Il pulsante «Amplia magazzino» SOTTO le scorte del cruscotto (regola
    // dell'utente): sempre in vista, non solo nel fold della fase Costruisci.
    // Disabilitato con la ragione quando non è il tuo turno di costruzione.
    function renderTreasuryUpgrade(player) {
        const box = $('bp-wh-upgrade');
        if (!box) return;
        box.innerHTML = '';
        if (!GR().warehouseUpgradeCost || !GR().warehouseLevel) { box.style.display = 'none'; return; }
        box.style.display = '';
        const lvl = GR().warehouseLevel(player);
        const upCost = GR().warehouseUpgradeCost(lvl);
        if (!upCost) {
            const d = document.createElement('div');
            d.className = 'bps-wh-max';
            d.textContent = '🏚 Magazzino al livello massimo (' + lvl + ')';
            box.appendChild(d);
            return;
        }
        const myTurn = inPhase(player, 'costruisci');
        const afford = GR().canAfford(player, upCost, 0);
        const why = !myTurn ? 'Solo nel tuo turno, in fase costruzioni.'
            : (afford.ok ? null : GR().missingText(afford.missing));
        box.appendChild(actionButton(
            'Amplia magazzino → livello ' + (lvl + 1) + ' (tetto ' + GR().warehouseCap(lvl + 1) + ')',
            GR().formatCost(upCost), why ? shorten(why) : null, () => {
                const go = () => run(GA().upgradeWarehouse(player));
                if (lvl + 1 === GR().STRUCT_UPKEEP_LEVEL && R.confirm) {
                    R.confirm({
                        title: 'Ampliare il magazzino?',
                        text: 'Il tetto sale a ' + GR().warehouseCap(lvl + 1) + ' per tipo.\n' +
                            'Da qui in poi anche le strutture pagano la manutenzione ogni ' +
                            GR().UPKEEP_EVERY + ' turni.',
                        ok: 'Amplia', tone: 'calm'
                    }, go);
                } else go();
            }));
    }

    // Il riquadro della fase Costruisci: livello e tetto, «Amplia», conto della
    // prossima manutenzione, strutture dormienti e «Salda la manutenzione».
    function renderWarehouse(player) {
        const box = $('bp-warehouse');
        const fold = $('fase-magazzino');
        if (!box || !fold) return;
        const ga = GA();
        if (!ga || !ga.upkeepPreview) { fold.style.display = 'none'; return; }
        const myTurn = inPhase(player, 'costruisci');
        const pv = ga.upkeepPreview(player);
        const lvl = pv.livello;
        const cap = GR().warehouseCap(lvl);
        const resName = k => (GR().RES_LABEL && GR().RES_LABEL[k]) || k;
        const billTxt = r => GR().RES.filter(k => r[k] > 0).map(k => r[k] + ' ' + resName(k)).join(', ') || 'niente';
        box.innerHTML = '';
        const line = (ico, txt, val, warn) => {
            const d = document.createElement('div');
            d.className = 'bp-wh-line' + (warn ? ' warn' : '');
            d.innerHTML = '<span class="ico">' + ico + '</span><span class="txt"></span><span class="val"></span>';
            d.querySelector('.txt').textContent = txt;
            d.querySelector('.val').textContent = val || '';
            box.appendChild(d);
        };

        line('🏚', 'Magazzino livello ' + lvl + ' di ' + GR().WAREHOUSE_MAX, 'tetto ' + cap + ' per tipo');
        const ov = GR().overflowOf(player.scorte || {}, cap);
        if (ov.totale) line('⚠', 'A fine turno trabocca dal magazzino: ' + ov.totale + (ov.totale === 1 ? ' risorsa' : ' risorse') +
            ' (50 monete ogni ' + GR().OVERFLOW_LOT + ')',
            (ov.monete ? '+' + ov.monete + ' monete' : '') + (ov.perse ? (ov.monete ? ', ' : '') + ov.perse + ' perse' : ''), true);

        const quando = t => t === R.turn() ? 'questo turno' : 'turno ' + t;
        line('🧾', 'Truppe, ogni ' + GR().TROOP_UPKEEP_EVERY + ' turni (' + quando(pv.turnoTruppe) + ')', billTxt(pv.risorseTruppe));
        if (pv.strutture) {
            line('🧾', 'Strutture, ogni ' + GR().UPKEEP_EVERY + ' turni (' + quando(pv.turno) + ')', billTxt(pv.risorseStrutture));
        } else {
            const note = document.createElement('div');
            note.className = 'bp-wh-note';
            note.textContent = 'Al livello 1 pagano solo le truppe, ogni ' + GR().TROOP_UPKEEP_EVERY + ' turni (1 Grano ogni ' +
                GR().UPKEEP_MEN_PER + ' fanti, 1 Bestiame ogni ' + GR().UPKEEP_KNIGHTS_PER + ' cavalieri). Ampliando il magazzino ' +
                'anche le strutture pagano, ogni ' + GR().UPKEEP_EVERY + ' turni: Capitale e Fortezze 1 Pietra, Città 1 Argilla, ' +
                'Mercati e navi 1 Legno, 1 Pietra ogni ' + GR().UPKEEP_ROADS_PER + ' strade.';
            box.appendChild(note);
        }

        const st = pv.debito || {};
        if (st.grano > 0) line('🏃', 'Grano non pagato: ' + (GR().grainPaused(R.turn())
            ? 'nella tregua (fino al turno ' + GR().GRAIN_PAUSE_TO + ') 2 fanti a turno disertano (Capitale e provincia più popolosa)'
            : 'a ogni turno fino a ' + (Math.min(GR().GRAIN_DESERT_CAPITAL_MAX, st.grano) + st.grano) +
              ' fanti disertano (Capitale e province a caso)'), st.grano + ' Grano', true);
        if (st.bestiame > 0) line('🏃', 'Bestiame non pagato: un cavaliere diserta a ogni turno', st.bestiame + ' Bestiame', true);
        if (st.pietraStrade > 0) line('🛤', 'Strade dissestate: niente strade nuove finché non paghi', st.pietraStrade + ' Pietra', true);
        pv.dormienti.forEach(d => {
            const path = R.engine.path(d.prov);
            const nome = path ? R.provinceLabel(path) : d.prov;
            const res = Object.keys(GR().UPKEEP_STRUCT[d.tipo] || {})[0];
            const label = d.tipo === 'barca' ? 'Nave' : d.tipo === 'vascello' ? 'Veliero' : (GR().ITEM_LABEL[d.tipo] || d.tipo);
            line('💤', label + ' dormiente a ' + nome, '1 ' + resName(res), true);
        });

        const acts = document.createElement('div');
        acts.className = 'bp-wh-acts';
        const upCost = GR().warehouseUpgradeCost(lvl);
        if (upCost) {
            const afford = GR().canAfford(player, upCost, 0);
            const why = !myTurn ? 'Solo nel tuo turno, in fase costruzioni.'
                : (afford.ok ? null : GR().missingText(afford.missing));
            acts.appendChild(actionButton('Amplia il magazzino → livello ' + (lvl + 1) + ' (tetto ' + GR().warehouseCap(lvl + 1) + ')',
                GR().formatCost(upCost), why ? shorten(why) : null, () => {
                    const go = () => run(GA().upgradeWarehouse(player));
                    if (lvl + 1 === GR().STRUCT_UPKEEP_LEVEL && R.confirm) {
                        R.confirm({
                            title: 'Ampliare il magazzino?',
                            text: 'Il tetto sale a ' + GR().warehouseCap(lvl + 1) + ' per tipo.\n' +
                                'Da qui in poi anche le strutture pagano la manutenzione ogni ' + GR().UPKEEP_EVERY +
                                ' turni: con quello che hai oggi sarebbero ' +
                                billTxt((() => {
                                    const b = GR().upkeepBill(lvl + 1, pv.inv);
                                    const r = Object.assign({}, b.risorse);
                                    r.grano -= b.truppe.grano; r.bestiame -= b.truppe.bestiame;
                                    return r;
                                })()) + '.',
                            ok: 'Amplia', tone: 'calm'
                        }, go);
                    } else go();
                }));
        }
        const grainBtn = troopGrainButton(player, myTurn);
        if (grainBtn) acts.appendChild(grainBtn);
        const beastBtn = troopGrainButton(player, myTurn, 'bestiame');
        if (beastBtn) acts.appendChild(beastBtn);
        const aperto = st.grano > 0 || st.bestiame > 0 || st.pietraStrade > 0 || pv.dormienti.length;
        // «Salda» copre strade e strutture dormienti: Grano e Bestiame delle
        // truppe hanno i loro bottoni, perché sono una scelta (paga o lasciali andare).
        if (st.pietraStrade > 0 || pv.dormienti.length) {
            acts.appendChild(actionButton('Salda la manutenzione', null,
                myTurn ? null : 'Solo nel tuo turno, in fase costruzioni.',
                () => run(GA().payUpkeep(player))));
        }
        if (acts.childNodes.length) box.appendChild(acts);

        const hint = $('bp-warehouse-hint');
        if (hint) hint.textContent = 'livello ' + lvl + ' · tetto ' + cap + ' · conto al ' +
            quando(pv.strutture ? Math.min(pv.turno, pv.turnoTruppe) : pv.turnoTruppe);
        // Si apre da solo quando c'è un problema da risolvere.
        if ((aperto || ov.totale) && !fold.dataset.autoOpened) { fold.open = true; fold.dataset.autoOpened = '1'; }
        if (!aperto && !ov.totale) delete fold.dataset.autoOpened;
    }

    function renderArmy(owned, units, pop, capitalPath, connectedSet) {
        setText('bp-prov-owned', owned.length);
        setText('bp-prov-connected', connectedSet.size);
        // Fortezze: max 5 a testa, +1 lì e +1 a 4 confinanti più sguarnite — servono i confinanti.
        const fy = KingdomStats.fortressYield(owned.map(p => ({
            id: p.id, pieces: R.piecesOf(p), vicini: R.engine.landNeighbors(p.id)
        })));
        const r = KingdomStats.reinforcements(owned.length, units, pop ? pop.totale : null, 0, 0, fy.total);
        // Nel cruscotto lo spazio è una riga sola: il nome della Capitale basta,
        // "Capitale:" davanti lo mangerebbe tutto (le capitali hanno nomi lunghi).
        // La guardia debole (≤5, §8) si segna qui con ⚠: prima stava nella
        // tessera dei soldati, che ora conta le province.
        const inCap = capitalPath ? R.countPiece(capitalPath, 'soldato') : 0;
        const weakGuard = !!(capitalPath && inCap <= 5);
        const capEl = $('bp-capital');
        capEl.textContent = capitalPath
            ? '⌂ ' + R.provinceLabel(capitalPath) + (weakGuard ? ' ⚠' : '')
            : 'nessuna Capitale';
        capEl.title = capitalPath
            ? 'La Capitale è in ' + R.provinceLabel(capitalPath) + ' (' + inCap + ' di guardia)' +
              (weakGuard ? ' — guardia debole: 5 o meno soldati fanno scendere la Popolarità a 2 (§8)' : '') +
              '. È lei a dare la fede di stato.'
            : 'Senza Capitale non c\'è religione di stato, e il regno non raccoglie nulla';
        capEl.classList.toggle('bad', weakGuard);

        // CRUSCOTTO (richiesta dell'utente): al posto dei soldati, le PROVINCE
        // controllate e, sotto, i RINFORZI che porteranno il prossimo turno — è
        // il numero con cui si decide quanto crescere (province ÷ 3 + edifici +
        // Popolarità, §5.1). L'esercito totale resta nel tooltip.
        setText('bp-soldiers', owned.length);
        const provItem = $('bp-provinces-item');
        if (provItem) provItem.title = owned.length + (owned.length === 1 ? ' provincia controllata' : ' province controllate') +
            ' · esercito: ' + units.soldato + ' soldati · Capitale: ' + inCap + ' di guardia';
        const reinfEl = $('bp-soldiers-cap');
        setText('bp-soldiers-cap', signed(r.total) + ' il prossimo turno');
        reinfEl.className = r.total > 0 ? 'good' : (r.total < 0 ? 'bad' : '');
        reinfEl.title = 'Rinforzi stimati del prossimo turno: ' + r.libere + ' libere, ' +
            r.vincolate + ' obbligatorie (da Capitale, Città, Fortezza)';
        setText('bp-units', units.generale + ' · ' + units.barca + ' · ' + units.vascello);
        setText('bp-buildings', units.citta + ' · ' + units.fortezza + ' · ' + units.mercato);

        setText('bp-reinf', signed(r.total));
        $('bp-reinf-detail').innerHTML = r.breakdown.map(b => `
            <div class="bp-line">
                <span class="k">${b.label}${b.vincolata ? ' <em class="bp-bound-tag">⚑</em>' : ''}</span>
                <span class="v${b.value > 0 ? ' good' : b.value < 0 ? ' bad' : ''}">${signed(b.value)}</span>
            </div>`).join('') +
            `<div class="bp-line bp-line-sum">
                <span class="k">${r.libere} libere · ${r.vincolate} obbligatorie <em class="bp-bound-tag">⚑</em></span>
                <span class="v">${r.total}</span>
            </div>`;
    }

    // ---------- elenco delle mie province ----------

    // L'elenco è anche il tavolo dello schieramento: ogni riga ha − e + per
    // togliere e mettere reclute libere senza dover prima selezionare la provincia.
    // È qui che si esercita la libertà di spostarle finché il turno è aperto.
    function renderProvinceList(player, paths, connectedSet) {
        const box = $('bp-province-list');
        if (!paths.length) {
            box.innerHTML = '<div class="bp-empty-hint">Nessuna provincia: l\'admin te le assegna dalla mappa principale.</div>';
            return;
        }
        const myTurn = inPhase(player, 'schiera');   // i −/+ esistono solo in fase 1
        const bound = GA().boundPool(player);
        const placed = GA().placedPool(player);

        box.innerHTML = '';
        paths.slice()
            .sort((a, b) => R.provinceLabel(a).localeCompare(R.provinceLabel(b)))
            .forEach(path => {
                const troops = R.countPiece(path, 'soldato');
                const tags = ['capitale', 'citta', 'fortezza', 'mercato']
                    .filter(t => R.countPiece(path, t) > 0)
                    .map(t => pieceName(t)[0])
                    .join('');
                const rec = placed[path.id] || { libere: 0, vincolate: 0 };
                const messe = rec.libere + rec.vincolate;
                const attesa = bound[path.id] || 0;

                const row = document.createElement('div');
                row.className = 'bp-prov' + (path.id === selectedProvId ? ' active' : '');
                row.innerHTML = `
                    <span class="bp-link-dot${connectedSet.has(path.id) ? ' on' : ''}"
                          title="${connectedSet.has(path.id) ? 'Collegata alla Capitale' : 'Non collegata: non produce'}"></span>
                    <span class="bp-prov-name">${R.provinceLabel(path)}</span>
                    <span class="bp-prov-tags">${tags}</span>
                    ${attesa ? `<span class="bp-prov-bound" title="Rinforzi obbligatori in attesa: possono andare solo qui">⚑${attesa}</span>` : ''}
                    <span class="bp-prov-troops">${troops}${messe ? `<em>+${messe}</em>` : ''}</span>`;
                row.addEventListener('click', () => selectProvince(path.id, true));

                if (myTurn) row.appendChild(provinceDeployControls(player, path, messe, attesa));
                box.appendChild(row);
            });
    }

    // −/+ (e ⚑ per le obbligatorie) su una riga dell'elenco.
    function provinceDeployControls(player, path, messe, attesa) {
        const ctl = document.createElement('span');
        ctl.className = 'bp-prov-ctl';

        const mk = (txt, title, off, action) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'bp-mini';
            b.textContent = txt;
            b.title = title;
            b.disabled = off;
            b.addEventListener('click', (e) => { e.stopPropagation(); action(); });
            return b;
        };

        if (attesa) {
            ctl.appendChild(mk('⚑', 'Schiera qui i ' + attesa + ' rinforzi obbligatori', false,
                () => run(GA().deployBound(player, path.id))));
        }
        const ritirabili = Math.min(messe, spareOf(path));
        ctl.appendChild(mk('−',
            ritirabili ? 'Ritira 1 recluta schierata in questo turno'
                : messe ? 'È l\'ultimo soldato: la provincia non resta sguarnita'
                    : 'Qui non hai schierato nulla in questo turno',
            !ritirabili, () => run(GA().undeploy(player, path.id, 1))));
        ctl.appendChild(mk('+', (player.recluteDaSchierare || 0) ? 'Schiera 1 recluta libera qui' : 'Nessuna recluta libera',
            !(player.recluteDaSchierare > 0), () => run(GA().deploy(player, path.id, 1))));
        return ctl;
    }

    function selectProvince(id, center) {
        closeOrder();
        selectedProvId = id;
        if (center) R.fitToProvinces([id]);
        render();
    }

    // ---------- azioni sulla provincia selezionata ----------

    // La fede della provincia, come promemoria nel pannello. Sotto nebbia non si
    // svela (come il proprietario, §3); altrimenti pallino colorato + nome.
    function renderFaith(path, fogged) {
        const el = $('bsel-faith');
        if (!el) return;
        const Rel = window.Religions;
        const f = (path && !fogged && Rel) ? R.faithOf(path.id) : '';
        el.classList.toggle('off', !f);
        if (!f) { el.textContent = ''; return; }
        el.innerHTML = '<span class="p-faith-dot" style="background:' + Rel.color(f) + '"></span>' +
            Rel.label(f);
    }

    // Una tessera della riga di anagrafica: testo + colore, o "spenta" se non
    // c'è niente da dire. Prima erano cinque paragrafi "Chiave: valore" alti
    // 170px; qui sono quattro parole su una riga.
    function metaTag(id, txt, color, title) {
        const el = $(id);
        if (!el) return;
        el.textContent = txt || '—';
        el.style.color = color || '';
        el.title = title || '';
        el.classList.toggle('off', !txt);
    }

    // NAVI della provincia: gli scafi stanno in mare aperto accanto alla costa
    // e sulla mappa non si capisce a chi appartengano. Selezionando la
    // provincia, la tessera dice quante ne ha (e col carico) e lo scafo sulla
    // mappa pulsa. Una sola query a selezione, non nel ciclo di render.
    function renderShips(path, fogged) {
        document.querySelectorAll('.piece-marker.ship-focus')
            .forEach(el => el.classList.remove('ship-focus'));
        const scafi = (path && !fogged && R.engine.ships) ? R.engine.ships(path) : [];
        if (!scafi.length) { metaTag('bsel-ships', '', ''); return; }
        const perTipo = {};
        scafi.forEach(s => {
            const t = perTipo[s.tipo] || (perTipo[s.tipo] = { n: 0, carico: 0 });
            t.n++; t.carico += s.carico;
        });
        const txt = '⚓ ' + Object.keys(perTipo).map(tipo => {
            const t = perTipo[tipo];
            return (t.n > 1 ? t.n + ' ' : '') + pieceName(tipo);
        }).join(', ');
        const title = 'Navi attraccate qui (pulsano sulla mappa): ' +
            scafi.map(s => pieceName(s.tipo) + ' con ' + s.carico +
                (s.carico === 1 ? ' uomo' : ' uomini') + ' a bordo').join('; ');
        metaTag('bsel-ships', txt, '', title);
        // Le pedine stanno in un <svg> diverso da quello delle province.
        document.querySelectorAll('.piece-marker[data-prov="' + path.id + '"]').forEach(el => {
            const href = el.getAttribute('href') || '';
            if (href === '#pc-barca' || href === '#pc-vascello') el.classList.add('ship-focus');
        });
    }

    // ---------- PORTATA VIA MARE, IN ANTICIPO (richiesta dell'utente) ----------
    // Prima di costruire una nave si vuole sapere dove arriverebbe. Su una propria
    // costa: due tasti che accendono sulla mappa le mete di Nave e Veliero. Su ogni
    // altra provincia, anche in nebbia: da quali proprie coste ci si arriva. È solo
    // geografia (la stessa seaReach degli attacchi): non svela né chi c'è né quanti.
    const SEA_HULLS = [['barca', '⛵', 'Nave'], ['vascello', '🚢', 'Veliero']];
    let seaPreview = null;       // { id, tipo } finché la portata è accesa

    function seaPreviewOf(player) {
        if (!seaPreview || seaPreview.id !== selectedProvId) return null;
        const p = R.engine.path(seaPreview.id);
        return p && R.engine.owner(p) === player.name && R.engine.seaReady() ? seaPreview : null;
    }

    function renderSea(player) {
        const box = $('bp-sea');
        if (!box) return;
        const path = selectedProvId ? R.engine.path(selectedProvId) : null;
        const E = R.engine;
        const portuale = p => E.canPlacePiece(p, 'barca').ok;
        const mia = !!path && E.owner(path) === player.name;
        seaPreview = seaPreviewOf(player);
        box.innerHTML = '';
        box.style.display = path && E.seaReady() && (!mia || portuale(path)) ? '' : 'none';
        if (box.style.display) return;

        if (mia) {
            box.insertAdjacentHTML('beforeend', '<span class="bsea-lab">Portata da qui</span>');
            SEA_HULLS.forEach(([tipo, ico, nome]) => {
                const n = E.seaReach(path.id, E.shipRange(tipo)).size;
                const on = !!seaPreview && seaPreview.tipo === tipo;
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'bsea-btn' + (on ? ' on' : '');
                b.setAttribute('aria-pressed', String(on));
                b.textContent = ico + ' ' + nome + ' · ' + n;
                b.title = (on ? 'Spegni' : 'Accendi sulla mappa') + ' le province che ' +
                    (tipo === 'barca' ? 'una Nave' : 'un Veliero') + ' raggiunge da qui, anche se non l\'hai ancora';
                b.disabled = !n;
                b.addEventListener('click', () => {
                    seaPreview = on ? null : { id: path.id, tipo };
                    closeOrder();
                    render();
                });
                box.appendChild(b);
            });
            return;
        }

        const porti = R.ownedPaths(player.name).filter(portuale);
        const righe = SEA_HULLS.map(([tipo, ico, nome]) => {
            const r = E.shipRange(tipo);
            const da = porti.filter(p => E.seaReach(p.id, r).has(path.id))
                .map(p => ({ nome: R.provinceLabel(p), pronta: E.countPiece(p, tipo) > 0 }))
                .sort((a, b) => b.pronta - a.pronta);
            if (!da.length) return '';
            const voce = d => (d.pronta ? '⚓ ' : '') + esc(d.nome);
            return '<div title="' + (da.map(voce).join(', ')) + '">' + ico + ' <b>' + nome + '</b> da ' +
                da.slice(0, 3).map(voce).join(', ') + (da.length > 3 ? ' e altre ' + (da.length - 3) : '') + '</div>';
        }).join('');
        box.innerHTML = '<span class="bsea-lab">Via mare</span><div class="bsea-da">' + (righe ||
            (!portuale(path) ? 'Non si affaccia sul mare.'
                : porti.length ? 'Fuori portata dalle tue coste.' : 'Non hai province sul mare.')) + '</div>';
    }

    function renderSelected(player, connectedSet) {
        const nameEl = $('bp-province-name');
        const actions = $('bp-actions');
        const dot = $('bp-province-dot');
        const path = selectedProvId ? R.engine.path(selectedProvId) : null;

        if (!path) {
            nameEl.textContent = 'Nessuna provincia selezionata';
            setText('bp-province-troops', '');
            dot.style.background = 'transparent';
            renderFaith(null, false);
            metaTag('bsel-owner', '', '');
            metaTag('bsel-res', '', '');
            metaTag('bsel-terrain', '', '');
            renderShips(null, false);
            actions.innerHTML = '<div class="bp-empty-hint">Clicca una provincia sulla mappa.</div>';
            // Le spedizioni in mare (§9.2) non stanno su una provincia: si comandano
            // anche a selezione vuota, altrimenti sparirebbero appena si deseleziona.
            maybeAppendExpeditions(player, actions);
            return;
        }

        const fogged = path.classList.contains('fog');
        const mine = R.engine.owner(path) === player.name;
        nameEl.textContent = R.provinceLabel(path);
        renderFaith(path, fogged);

        // Anagrafica della provincia, su una riga. Le tessere sono NOSTRE
        // (bsel-*): gli id di app.js si aggiornano a ogni clic sulla mappa,
        // anche quando quel clic è un ordine su un bersaglio, e finirebbero per
        // raccontare la provincia sbagliata.
        setText('p-name', R.provinceLabel(path));
        const owner = fogged ? 'Sconosciuto' : (R.engine.owner(path) || 'Terra di nessuno');
        const ownerPlayer = R.players().find(p => p.name === owner);
        metaTag('bsel-owner', owner, ownerPlayer ? ownerPlayer.color : '#9c8f7a', 'Chi la governa');
        dot.style.background = ownerPlayer ? ownerPlayer.color : (fogged ? '#555' : '#9c8f7a');

        const resKey = fogged ? '' : (R.resourceKeyOf(path) || '');
        const res = resKey && typeof RESOURCES !== 'undefined' ? RESOURCES[resKey] : null;
        metaTag('bsel-res', fogged ? '' : (res ? res.nome : 'Nessuna risorsa'),
            res ? res.colore : '', 'Risorsa della provincia');

        // Il terreno decide quanto conta il numero in battaglia (§9): sta qui
        // perché è la cosa che si vuole sapere PRIMA di scegliere dove colpire.
        const terr = fogged ? '' : terrainTag(R.terrainOf ? R.terrainOf(path.id) : '');
        metaTag('bsel-terrain', terr, '',
            terr ? 'Terreno: cambia il peso del numero in battaglia (§9)' : '');
        renderShips(path, fogged);

        // Le truppe sono il numero che conta: grande, accanto al nome. Il resto
        // della guarnigione (edifici, navi) sta nel titolo del riquadro.
        const pieces = R.piecesOf(path);
        const soldati = R.countPiece(path, 'soldato');
        const altro = pieces.filter(x => x.type !== 'soldato')
            .map(x => pieceName(x.type) + (x.count > 1 ? ' ×' + x.count : ''));
        // La VENTURA sta accanto alle truppe e non in una tessera a parte: è un
        // pezzo di quel numero, non un'altra proprietà della provincia (§5.3).
        const merc = fogged ? 0 : R.engine.merc(path);
        // I CAVALIERI, come la ventura, sono un pezzo di quel numero.
        const cav = fogged ? 0 : R.engine.cav(path);
        // I CANNONI, come i cavalieri, sono un pezzo di quel numero.
        const cann = fogged ? 0 : R.engine.cann(path);
        const troopsEl = $('bp-province-troops');
        troopsEl.textContent = fogged ? '?' : '⚔ ' + soldati + (cav ? ' · ' + cav + '🐎' : '') +
            (cann ? ' · ' + cann + '💣' : '') + (merc ? ' · ' + merc + '⚑' : '');
        troopsEl.title = fogged ? 'Territorio in nebbia'
            : (soldati + ' soldati' +
               (cav ? ', di cui ' + cav + (cav === 1 ? ' cavaliere' : ' cavalieri') + ' (all\'attacco 1,4 fanti in campo aperto, meno fra i monti e contro le mura; in difesa 1)' : '') +
               (cann ? (cav ? ' e ' : ', di cui ') + cann + (cann === 1 ? ' cannone' : ' cannoni') + ' (devastanti contro le mura; resta a casa di default)' : '') +
               (merc ? ((cav || cann) ? ' e ' : ', di cui ') + merc + ' di ventura (valgono un soldato, ma l\'esito è incerto)' : '') +
               (altro.length ? ' · ' + altro.join(', ') : ''));
        troopsEl.classList.toggle('extra', !fogged && (altro.length > 0 || merc > 0 || cav > 0 || cann > 0));

        if (fogged) {
            actions.innerHTML = '<div class="bp-empty-hint">Territorio sconosciuto.</div>';
            return;
        }
        if (!mine) {
            // CORPO DI SPEDIZIONE (§Diplomazia): una provincia alleata dove hai un
            // corpo la tratti come tua — in attacco scegli dove colpire, in
            // spostamento se richiamare gli uomini. Basta cliccarla sulla mappa.
            const corpoQui = isPlaying(player) && !player.conquista
                ? (player.corpiSpedizione || []).find(c => c.prov === path.id)
                : null;
            if (corpoQui) {
                const vp = viewPhase(player);
                if (vp === 'attacca') {
                    actions.innerHTML = '';
                    actions.appendChild(corpsCommandGroup(player, corpoQui));
                    return;
                }
                if (vp === 'sposta') {
                    actions.innerHTML = '';
                    actions.appendChild(corpsRecallGroup(player, corpoQui));
                    return;
                }
            }
            actions.innerHTML = '<div class="bp-empty-hint">Non è tua. Per attaccarla, seleziona una tua provincia confinante.</div>';
            maybeAppendExpeditions(player, actions);
            return;
        }
        if (!isPlaying(player)) {
            actions.innerHTML = '<div class="bp-empty-hint">Non è il tuo turno: puoi guardare, non agire.</div>';
            return;
        }
        if (player.conquista) {
            actions.innerHTML = '<div class="bp-empty-hint">Conquista in sospeso: decidi qui sotto come occuparla.</div>';
            return;
        }

        // Una cartella per volta: mostrare le costruzioni mentre si schiera (o
        // gli attacchi mentre si costruisce) è esattamente il disordine che
        // questa struttura elimina. Le azioni seguono la cartella APERTA; se non
        // è la fase in corso, render() le spegne (freeze) e il perché sta in
        // #bp-peek-note. Il rifiuto vero lo fa comunque game-actions.js.
        actions.innerHTML = '';
        switch (viewPhase(player)) {
            case 'schiera':
                actions.appendChild(deployGroup(player, path));
                break;
            case 'costruisci': {
                actions.appendChild(buildGroup(player, path, connectedSet));
                actions.appendChild(roadGroup(player, path));
                const demolizione = demolitionGroup(player, path);
                if (demolizione) actions.appendChild(demolizione);
                break;
            }
            case 'attacca':
                actions.appendChild(attackGroup(player, path));
                maybeAppendExpeditions(player, actions);
                break;
            case 'sposta':
                // Niente testo: la provincia di partenza è già evidente (è
                // questa) e la strada da seguire la dice renderMove qui sotto,
                // una volta sola. Ripeterlo qui era rumore.
                if (!player.spostamentiRimasti || player.spostamentiRimasti <= 0) {
                    actions.innerHTML = '<div class="bp-empty-hint">Gli spostamenti del turno sono esauriti.</div>';
                }
                break;
        }
    }

    // ---------- SCHEDA DELLA CITTÀ (docs/regole/CITTA.md) ----------
    // Cliccando l'ICONA della città sulla mappa (o la sua riga nella Corona) si
    // apre al centro la sua scheda, con la mappa sullo sfondo: Popolarità e Fedeltà
    // con le loro ragioni, tassa, specializzazione, donativi, demolizione. Dal ciclo V
    // (modello città); prima `cityCard` torna null e non si apre.
    // Si vede anche fuori turno e in qualunque fase — i comandi si spengono da soli.
    // La Popolarità GENERALE sta sempre nella Corona (👑), qui c'è quella della città.
    let cityModalId = null;      // provincia della scheda aperta
    let cityConcRes = null;      // risorsa scelta per la Concessione (sopravvive ai ridisegni)

    function ensureCityModal() {
        let m = document.getElementById('city-modal');
        if (m) return m;
        m = document.createElement('div');
        m.id = 'city-modal';
        m.style.display = 'none';
        m.innerHTML = '<div class="cm-back"></div>' +
            '<div class="cm-card" role="dialog" aria-modal="true" aria-label="Scheda della città">' +
            '<button type="button" class="cm-x" aria-label="Chiudi la scheda">✕</button>' +
            '<div class="cm-body"></div></div>';
        // Dentro la MAPPA (#map-wrapper), non sull'intera finestra: la scheda sta al
        // centro della scena e il resto della plancia resta al suo posto.
        const host = document.getElementById('map-wrapper');
        if (host) host.appendChild(m);
        else { m.classList.add('cm-fixed'); document.body.appendChild(m); }
        m.querySelector('.cm-back').addEventListener('click', closeCityModal);
        m.querySelector('.cm-x').addEventListener('click', closeCityModal);
        return m;
    }
    function closeCityModal() {
        cityModalId = null;
        const m = document.getElementById('city-modal');
        if (m) m.style.display = 'none';
    }
    // Chiamata in coda a render(): ridisegna la scheda aperta (si aggiorna dopo ogni
    // comando) o la chiude se la città non c'è più / non è più nostra.
    function renderCityModal(player) {
        if (!cityModalId) return;
        const path = R.engine.path(cityModalId);
        const card = (path && R.engine.owner(path) === player.name) ? cityCard(player, path) : null;
        if (!card) { closeCityModal(); return; }
        const m = ensureCityModal();
        const body = m.querySelector('.cm-body');
        const sc = body.scrollTop;
        body.replaceChildren(card);
        body.scrollTop = sc;
        m.style.display = '';
    }
    // Il clic è caduto sull'ICONA della Città/Capitale? I marker non prendono i
    // clic (pointer-events: none), quindi si confronta il punto col loro riquadro.
    function cityIconHit(e, id) {
        const ms = document.querySelectorAll('use.piece-marker[data-prov="' + id + '"]');
        for (let i = 0; i < ms.length; i++) {
            if (!/#pc-(citta|capitale)$/.test(ms[i].getAttribute('href') || '')) continue;
            const r = ms[i].getBoundingClientRect();
            // il clic può cadere sulla copia della mappa, un giro più in là
            const giro = R.worldPx();
            if ([-giro, 0, giro].some(g => e.clientX >= r.left + g - 4 && e.clientX <= r.right + g + 4) &&
                e.clientY >= r.top - 4 && e.clientY <= r.bottom + 4) return true;
        }
        return false;
    }
    const CITY_MOD_LABEL = { popolarita: 'Popolarità', generale: 'Generale', governo: 'Governo', donativi: 'Donativi', sanita: 'Sanità', politica: 'Politica' };
    function dots(n) { n = Math.max(0, Math.min(5, n || 0)); return '●'.repeat(n) + '○'.repeat(5 - n); }

    // Il riquadro FEDELTÀ della scheda città: valore grande, stato, ripartizione del
    // punteggio e i modi concreti per alzarla (solo quelli ancora aperti).
    function loyaltyBlock(player, c) {
        const f = c.fedelta;
        const box = document.createElement('div');
        box.className = 'cc-loy ' + (f.totale <= Cities.REVOLT_MAX_LOYALTY ? 'cc-loy-bad' : (f.totale === 3 ? 'cc-loy-mid' : 'cc-loy-ok'));
        const resto = Cities.REVOLT_TURNS - c.basso;
        const stato = f.assestamento ? 'Appena conquistata'
            : (c.basso > 0 ? 'In rivolta fra ' + Math.max(0, resto) + (resto === 1 ? ' turno' : ' turni')
            : (f.totale <= Cities.REVOLT_MAX_LOYALTY ? 'A rischio rivolta' : (f.totale === 3 ? 'Stabile' : 'Salda')));
        const modi = Object.keys(f.mod || {}).filter(k => f.mod[k]).map(k => CITY_MOD_LABEL[k] + ' ' + signed(f.mod[k]));
        const dist = isFinite(c.steps) ? c.steps + (c.steps === 1 ? ' passo' : ' passi') + ' dalla Capitale' : 'oltre ' + Cities.LOYALTY_FAR + ' passi dalla Capitale';
        let h = '<div class="cc-loy-head"><span class="cc-loy-t">❤ Fedeltà</span>' +
            '<span class="cc-loy-dots">' + dots(f.totale) + '</span>' +
            '<span class="cc-loy-v">' + f.totale + '/5</span>' +
            '<span class="cc-loy-st">' + stato + '</span></div>' +
            '<div class="cc-sub">Base ' + f.base + ' (' + dist + ')' + (modi.length ? ' · ' + modi.join(' · ') : '') + '</div>';
        if (f.totale <= Cities.REVOLT_MAX_LOYALTY && !f.assestamento) {
            h += '<div class="cc-warn">⚠ Con Fedeltà ≤ ' + Cities.REVOLT_MAX_LOYALTY + ' per ' + Cities.REVOLT_TURNS +
                ' turni di fila la città si ribella e torna a terra di nessuno.' +
                (f.totale <= 1 ? ' A Fedeltà 1 paga metà tasse e perde la specializzazione.' : '') + '</div>';
        }
        // Come migliorarla: solo le leve ancora aperte.
        const tips = [];
        if (f.base < 4) tips.push('📍 <b>La distanza pesa</b>: base 4 entro 2 passi dalla Capitale, 3 entro 4, 2 entro 7, poi 1 (un tratto di mare vale 4 passi). Non si cambia: si compensa con le leve qui sotto.');
        if (c.popolarita <= 2) tips.push('📈 <b>Alza la Popolarità della città</b> (tassa leggera, cibo, Sanità e Felicità): a 1-2 toglie 1 Fedeltà, da 3 la penalità sparisce, a 4-5 dà +1.');
        else if (c.popolarita === 3) tips.push('📈 Con <b>Popolarità 4</b> la città guadagna +1 Fedeltà.');
        if (!(f.mod && f.mod.generale)) tips.push('⚔ <b>Un Generale in città</b> dà +1.');
        if (c.donativi.length < Cities.DONATIVO_CAP) tips.push('🎁 <b>Un donativo</b> (Sussidio o Concessione, qui sotto) dà +1 per ' + Cities.DONATIVO_TURNS + ' turni, fino a +' + Cities.DONATIVO_CAP + '.');
        if (!(f.mod && f.mod.sanita)) tips.push('⚕ <b>Sanità 5 nella città</b> dà +1.');
        if (tips.length) h += '<div class="cc-tips-h">Come migliorarla</div><ul class="cc-tips">' + tips.map(t => '<li>' + t + '</li>').join('') + '</ul>';
        box.innerHTML = h;
        return box;
    }

    function cityCard(player, path) {
        const ga = GA();
        if (!ga.cityModelOn || !ga.cityModelOn() || typeof Cities === 'undefined') return null;
        const isCap = R.countPiece(path, 'capitale') > 0;
        if (!isCap && R.countPiece(path, 'citta') === 0) return null;
        const rep = ga.cityReport(player);
        const c = rep && rep.list.find(x => x.id === path.id);
        if (!c) return null;

        const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
        const can = isPlaying(player) && !player.conquista;
        const why = can ? null : (player.conquista ? 'Prima la conquista in sospeso' : 'Non è il tuo turno');
        // Il nome VERO della città (data/city_names.js), non quello della provincia.
        const nome = (typeof Chronicle !== 'undefined' && Chronicle.cityNameFor) ? Chronicle.cityNameFor(c.nome) : c.nome;

        const g = document.createElement('div');
        g.className = 'cc-card' + (isCap ? ' cc-one' : '');
        g.innerHTML = '<div class="cc-head"><span class="cc-name">' + (isCap ? '👑 ' : '🏛 ') + esc(nome) + '</span>' +
            '<span class="cc-prov">' + (isCap ? 'Capitale' : 'Città') +
            (nome !== c.nome ? ' · provincia di ' + esc(c.nome) : '') + '</span></div>';

        // ---- FEDELTÀ in evidenza (solo città): stato, da cosa dipende, come migliorarla ----
        if (!isCap) g.appendChild(loyaltyBlock(player, c));

        // ---- colonna A: la scheda Popolarità (la stessa della Capitale in Corona) ----
        const A = document.createElement('div');
        A.className = 'cc-col';
        const pc = R.popularityCard ? R.popularityCard(player, path.id) : null;
        if (pc) A.appendChild(pc);
        g.appendChild(A);
        if (isCap) return g;

        // ---- colonna B: specializzazione e donativi ----
        const B = document.createElement('div');
        B.className = 'cc-col';
        B.insertAdjacentHTML('beforeend', '<div class="cc-h">Specializzazione <span class="cc-sub">+1 a turno</span></div>');
        if (!c.opzioni.length) {
            B.insertAdjacentHTML('beforeend', '<div class="cc-sub">Nessuna risorsa collegata entro ' + Cities.SPEC_RADIUS + ' passi.</div>');
        } else {
            const spec = document.createElement('div');
            spec.className = 'cc-spec';
            c.opzioni.forEach(k => {
                const on = c.spec && c.spec.risorsa === k;
                const b = actionButton(RESOURCES[k].nome, on ? (c.resa ? '✓' : '✓ ferma') : '', why,
                    () => run(GA().specializeCity(player, path.id, k)));
                if (on) b.classList.add('cc-on');
                spec.appendChild(b);
            });
            B.appendChild(spec);
            B.insertAdjacentHTML('beforeend', '<div class="cc-sub">Un cambio a ciclo · si perde a Fedeltà 1.</div>');
        }

        const sus = Cities.donativoCost('sussidio', c.steps);
        const con = Cities.donativoCost('concessione', c.steps);
        const pieno = c.donativi.length >= Cities.DONATIVO_CAP;
        B.insertAdjacentHTML('beforeend', '<div class="cc-h">Donativi <span class="cc-sub">+1 Fedeltà per ' +
            Cities.DONATIVO_TURNS + ' turni (max +' + Cities.DONATIVO_CAP + ')</span></div>');
        B.appendChild(actionButton('💰 Sussidio', sus.monete + ' monete', why || (pieno ? 'Già al massimo' : null),
            () => run(GA().donateCity(player, path.id, 'sussidio'))));
        const row = document.createElement('div');
        row.className = 'cc-conc';
        const sel = document.createElement('select');
        sel.className = 'cc-sel';
        RES_KEYS.forEach(k => {
            const o = document.createElement('option');
            o.value = k; o.textContent = RESOURCES[k].nome + ' (' + ((player.scorte && player.scorte[k]) || 0) + ')';
            sel.appendChild(o);
        });
        if (cityConcRes && RES_KEYS.indexOf(cityConcRes) >= 0) sel.value = cityConcRes;
        sel.addEventListener('change', () => { cityConcRes = sel.value; });
        row.appendChild(sel);
        row.appendChild(actionButton('🎁 Concessione', con.unita + ' di una risorsa (vale Benessere)',
            why || (pieno ? 'Già al massimo' : null),
            () => run(GA().donateCity(player, path.id, 'concessione', sel.value))));
        B.appendChild(row);
        B.insertAdjacentHTML('beforeend', '<div class="cc-sub">La Concessione dona ' + con.unita + ' unità di una risorsa alla città: per ' + Cities.DONATIVO_TURNS + ' turni vale come una provincia di quella risorsa nel suo Benessere (se è Grano o Bestiame, anche come cibo) e dà +1 Fedeltà.</div>');
        g.appendChild(B);

        // ---- piede: demolizione ----
        const foot = document.createElement('div');
        foot.className = 'cc-foot';
        foot.appendChild(actionButton('🔨 Demolisci la Città',
            '+' + Cities.DEMOLISH_REFUND.monete + ' monete, +' + Cities.DEMOLISH_REFUND.argilla + ' Argille', why, () => {
                R.confirm({
                    title: 'Demolire la Città?',
                    text: nome + ' perde la Città e le sue migliorie. Gli uomini restano. Ricevi ' +
                        Cities.DEMOLISH_REFUND.monete + ' monete e ' + Cities.DEMOLISH_REFUND.argilla + ' Argille.',
                    ok: '🔨 Demolisci', tone: 'danger'
                }, () => run(GA().demolishCity(player, path.id)));
            }));
        g.appendChild(foot);
        return g;
    }

    function group(title) {
        const g = document.createElement('div');
        g.className = 'bp-act-group';
        g.innerHTML = '<div class="bp-act-head">' + title + '</div>';
        return g;
    }

    function actionButton(label, cost, disabledWhy, onClick) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'bp-act';
        b.innerHTML = `<span class="bp-act-name">${label}</span>` +
            (cost ? `<span class="bp-act-cost">${cost}</span>` : '') +
            (disabledWhy ? `<span class="bp-act-why">${disabledWhy}</span>` : '');
        if (disabledWhy) { b.disabled = true; b.title = disabledWhy; }
        else b.addEventListener('click', onClick);
        return b;
    }

    function deployGroup(player, path) {
        const g = group('Reclute');
        const pool = player.recluteDaSchierare || 0;
        const attesa = GA().boundPool(player)[path.id] || 0;

        // Le obbligatorie per prime: sono le uniche che non hanno alternative.
        if (attesa) {
            g.appendChild(actionButton('⚑ Schiera i ' + attesa + ' rinforzi obbligatori',
                'nascono qui', null, () => run(GA().deployBound(player, path.id))));
        }

        if (pool) {
            g.appendChild(numberRow('Schiera qui', pool, 'di ' + pool + ' libere',
                n => run(GA().deploy(player, path.id, n))));
        } else if (!attesa) {
            g.insertAdjacentHTML('beforeend',
                '<div class="bp-empty-hint">Serbatoio vuoto: le reclute arrivano a inizio turno.</div>');
        }

        // Ripensarci è parte della fase: si ritira solo ciò che si è messo adesso,
        // e comunque mai l'ultimo soldato della provincia (§5).
        const rec = GA().placedPool(player)[path.id] || { libere: 0, vincolate: 0 };
        const messe = rec.libere + rec.vincolate;
        const ritirabili = Math.min(messe, spareOf(path));
        if (ritirabili) {
            g.appendChild(numberRow('Ritira', ritirabili, 'schierate ora: ' + messe,
                n => run(GA().undeploy(player, path.id, n))));
        } else if (messe) {
            g.insertAdjacentHTML('beforeend',
                '<div class="bp-empty-hint">L\'ultima recluta non si ritira: senza di lei ' +
                R.provinceLabel(path) + ' resterebbe sguarnita.</div>');
        }
        return g;
    }

    // Riga "campo numerico + bottone", precompilata col massimo.
    function numberRow(label, max, hint, onGo) {
        const row = document.createElement('div');
        row.className = 'bp-act-row';
        const input = document.createElement('input');
        input.type = 'number';
        input.min = '1';
        input.max = String(max);
        input.value = String(max);
        row.appendChild(input);
        row.appendChild(actionButton(label, hint, null, () => onGo(parseInt(input.value, 10))));
        return row;
    }

    // ============================================================
    // LE COSTRUZIONI SONO TESSERE-ICONA (richiesta dell'utente)
    //
    // "al posto di un elenco di scritte che dicono cosa puoi o non puoi
    //  costruire, delle icone da cliccare che ti dicono il costo; sempre
    //  evidenziate se già fattibili."
    //
    // Una griglia di tessere invece di righe di testo. Ogni tessera porta la
    // SAGOMA VERA della pedina — gli stessi `<symbol>` che stanno sulla mappa
    // (`#pc-…`, iniettati da app.js in `#pc-defs`), tinti col colore del regno,
    // così quel che si clicca è già quel che si vedrà sulla provincia — il nome
    // e il costo in **gettoni**, non in una frase.
    //
    // Le due regole di lettura, che sono il punto della richiesta:
    //   · FATTIBILE ADESSO = tessera ACCESA (bordo d'oro). È l'unica cosa da
    //     cercare con l'occhio: quel che è spento non si può fare e basta.
    //   · IL GETTONE CHE MANCA È ROSSO. "Perché no" si legge sul costo stesso,
    //     senza aprire la legenda: due Pietra in rosso dicono tutto.
    // Il tooltip porta l'effetto completo (`GameRules.EFFECTS`) per chi vuole
    // il dettaglio; il pop-up 📜 resta per la tabella intera.
    // ============================================================

    // Quale sagoma per quale voce. Mercenario e Guarnigione non hanno una pedina
    // propria — sono soldati: a distinguerli è il bollino sulla tessera.
    const BUILD_SYMBOL = {
        capitale: 'pc-capitale', citta: 'pc-citta', fortezza: 'pc-fortezza',
        mercato: 'pc-mercato', barca: 'pc-barca', vascello: 'pc-vascello',
        generale: 'pc-generale', strada: 'pc-strada',
        mercenario: 'pc-soldato', guarnigione: 'pc-soldato',
        cavaliere: 'pc-cavaliere', cannone: 'pc-cannone'
    };
    const BUILD_BADGE = { mercenario: '⚔', guarnigione: '⚑' };

    // Le risorse hanno un colore fisso e una sagoma propria (`#res-…`): sono
    // riconoscibili a 14px. Monete e soldati non ce l'hanno e restano glifi.
    const COST_SYMBOL = {
        pietra: 'res-pietra', legno: 'res-legno', grano: 'res-grano',
        bestiame: 'res-bestiame', argilla: 'res-argilla'
    };
    const COST_GLYPH = { monete: '💰', soldati: '⚔' };

    function costChips(cost, missing) {
        const manca = {};
        (missing || []).forEach(m => { manca[m.tipo] = true; });
        return Object.keys(cost || {}).map(k => {
            const ico = COST_SYMBOL[k]
                ? '<svg viewBox="0 0 100 100" aria-hidden="true"><use href="#' + COST_SYMBOL[k] + '"></use></svg>'
                : '<span class="bt-glyph">' + (COST_GLYPH[k] || '•') + '</span>';
            return '<span class="bt-cost' + (manca[k] ? ' short' : '') + '">' +
                ico + '<b>' + cost[k] + '</b></span>';
        }).join('');
    }

    // Il "perché no" sulla tessera va in due parole: lo spazio è 112px e il
    // dettaglio completo sta nel tooltip. I messaggi di `canPlacePiece` mettono
    // la spiegazione dopo i due punti — sulla tessera serve la prima metà.
    function tileNote(msg) {
        if (!msg) return '';
        if (/solo su province sul mare/i.test(msg)) return 'solo sul mare';
        if (/ha già una Capitale/i.test(msg)) return 'ne hai già una';
        const testa = msg.split(':')[0].replace(/^Qui c'è/i, 'c\'è').trim();
        return shorten(testa.charAt(0).toLowerCase() + testa.slice(1));
    }

    // `why` spegne la tessera e riempie il tooltip; `opts.nota` è la riga corta
    // che si stampa SULLA tessera — e si mette solo quando il blocco è il POSTO.
    // Quando invece è il prezzo, a dirlo sono già i gettoni rossi: ripeterlo a
    // parole sotto l'icona ricostruirebbe l'elenco di scritte che si voleva
    // togliere (richiesta dell'utente).
    // `opts`: { label, symbol, badge, effetto, nota } per le voci che non sono
    // una pedina qualunque (il trasloco della Capitale, una strada a un vicino).
    function buildTile(player, type, cost, why, missing, onClick, opts) {
        const o = opts || {};
        const nome = o.label || pieceName(type);
        const sym = o.symbol || BUILD_SYMBOL[type] || 'pc-soldato';
        const badge = o.badge !== undefined ? o.badge : BUILD_BADGE[type];
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'bp-tile ' + (why ? 'no' : 'can');
        b.innerHTML =
            '<span class="bt-ico" style="color:' + player.color + '">' +
            '<svg viewBox="0 0 100 100" aria-hidden="true"><use href="#' + sym + '"></use></svg>' +
            (badge ? '<i class="bt-badge">' + badge + '</i>' : '') +
            '</span>' +
            '<span class="bt-name"></span>' +
            '<span class="bt-costs">' + costChips(cost, missing) + '</span>' +
            (o.nota ? '<span class="bt-why"></span>' : '');
        b.querySelector('.bt-name').textContent = nome;
        if (o.nota) b.querySelector('.bt-why').textContent = o.nota;

        const effetto = o.effetto !== undefined ? o.effetto : (GR().EFFECTS[type] || '');
        b.title = nome + ' — ' + (GR().formatCost(cost) || 'gratis') +
            (effetto ? '\n' + effetto : '') +
            (why ? '\n\n✕ ' + why : '\n\n✓ puoi farlo qui, adesso');

        if (why) b.disabled = true;
        else b.addEventListener('click', onClick);
        return b;
    }

    function tileGrid() {
        const grid = document.createElement('div');
        grid.className = 'bp-tiles';
        return grid;
    }

    function buildGroup(player, path, connectedSet) {
        const g = group('Costruisci');
        const soldiersHere = spareOf(path);   // il presidio non si spende
        g.insertAdjacentHTML('beforeend',
            '<div class="bp-army"><span class="bp-army-n">' + soldiersHere + '</span>' +
            '<span class="bp-army-l">soldati spendibili qui · uno resta sempre a presidiare</span></div>');
        // FESTA (§Felicità): se questo turno c'è uno sconto o un bonus attivo lo
        // si dice qui, in testa alle tessere — altrimenti i gettoni scontati
        // sembrerebbero un errore di conto invece che un privilegio guadagnato.
        const festaRis = (player.festaRisorse || []);
        if (player.festaMalus || festaRis.length || player.festaBonusGrandi > 0) {
            const pezzi = [];
            if (player.festaMalus) {
                const nomeMalus = player.festaMalusRes ? (GR().RES_LABEL[player.festaMalusRes] || player.festaMalusRes) : null;
                pezzi.push('regno scontento: le costruzioni costano di più (+100 monete su quelle in monete' +
                    (nomeMalus ? ', +1 ' + nomeMalus + ' su quelle senza monete' : '') + ')');
            }
            if (festaRis.length) {
                const nomiRisorse = festaRis.map(k => GR().RES_LABEL[k] || k);
                pezzi.push('sconto di 1 su ' + nomiRisorse.join(' e ') + ' (non sulle costruzioni da 1 sola risorsa, come la Strada)');
            }
            if (player.festaBonusGrandi > 0) {
                pezzi.push('−' + player.festaBonusGrandi + ' monete sugli acquisti grandi (Città, Fortezza, Mercato, Vascello)');
            }
            const icona  = player.festaMalus ? '😠' : '🎭';
            const titolo = player.festaMalus ? 'Malcontento di quest\'anno' : 'Festa di quest\'anno';
            g.insertAdjacentHTML('beforeend',
                '<div class="bp-empty-hint bp-festa">' + icona + ' ' + titolo + ': ' + pezzi.join(', ') + '.</div>');
        }

        const grid = tileGrid();

        // La prima Capitale (500 monete, 0 uomini) si costruisce come tutto il
        // resto; ma una volta che il regno ne ha una la voce SPARISCE dalle
        // costruzioni (non se ne fa una seconda) e al suo posto si può spostare
        // il seggio con un'azione a parte, qui sotto.
        const capPath = R.getCapitalPathFor(player);
        GR().BUILDABLE_ON_PROVINCE.forEach(type => {
            if (type === 'capitale' && capPath) return;   // ne ha già una → niente voce
            const cost = GR().costFor(type, player);   // §Felicità: sconto della Festa, se attiva

            const place = R.engine.canPlacePiece(path, type);
            const max = (typeof PIECES !== 'undefined' && PIECES[type] && PIECES[type].max) || 1;
            const gia = R.countPiece(path, type) >= max;
            // L'AFFORDABILITÀ si calcola SEMPRE, anche quando la tessera è già
            // spenta per il posto: i gettoni rossi devono dire cosa manca
            // comunque, se no una Fortezza "già presente" sembrerebbe pagabile.
            const afford = GR().canAfford(player, cost, soldiersHere);

            // Prima il POSTO (è un no secco), poi il PREZZO.
            const why = !place.ok ? place.msg
                : gia ? 'Qui c\'è già ' + pieceName(type) + '.'
                    : afford.ok ? null : GR().missingText(afford.missing);
            const nota = !place.ok ? tileNote(place.msg) : (gia ? 'già presente' : '');

            grid.appendChild(buildTile(player, type, cost, why, afford.missing,
                () => run(GA().build(player, path.id, type)), { nota }));
        });

        // Spostamento della Capitale (500 monete): la vecchia sede diventa Città e
        // la Città di destinazione viene assorbita dal seggio. Compare solo se il
        // regno ha una Capitale e la provincia scelta è propria e diversa dalla
        // Capitale attuale; è possibile SOLO su una propria Città (regola
        // dell'utente: prima si fonda la Città, poi vi si sposta la Capitale).
        if (capPath && R.engine.owner(path) === player.name && path.id !== capPath.id) {
            const cost = GR().COSTS.capitale;
            const afford = GR().canAfford(player, cost, soldiersHere);
            const senzaCitta = R.countPiece(path, 'citta') === 0;
            const why = senzaCitta ? 'Il seggio si trasloca solo su una tua Città.'
                : (afford.ok ? null : GR().missingText(afford.missing));
            grid.appendChild(buildTile(player, 'capitale', cost, why, afford.missing,
                () => run(GA().moveCapital(player, path.id)),
                {
                    label: 'Sposta qui la Capitale', badge: '⇢',
                    nota: senzaCitta ? 'serve una tua Città' : '',
                    effetto: 'Trasloca il seggio su una tua Città: la vecchia sede diventa Città, ' +
                        'la Città di destinazione viene assorbita dalla Capitale.'
                }));
        }

        // Reclutamento: entrambe restano, ma sono due acquisti opposti (§5.3) — la
        // Guarnigione è rinforzo puro, il Mercenario resta ma è di ventura. Prima
        // lo diceva un suffisso nell'etichetta; ora lo dicono il bollino sulla
        // tessera (⚔ ventura, ⚑ rinforzo) e il tooltip, che porta già l'effetto.
        GR().RECRUITABLE.forEach(type => {
            const cost = GR().costFor(type, player);   // §Felicità: sconto della Festa, se attiva
            // Non ancora disponibile (i cavalieri dal ciclo II): tessera spenta,
            // col perché scritto sopra — non è il prezzo, è il calendario.
            if (!GR().isUnlocked(type, R.turn())) {
                const quando = GR().unlockLabel(type);
                grid.appendChild(buildTile(player, type, cost, quando, [],
                    () => run(GA().recruit(player, path.id, type)), { nota: quando }));
                return;
            }
            // Cavaliere gratuito della «Nobiltà forte» (o del Torneo): costo zero,
            // tessera sempre accesa finché ce n'è uno da prendere.
            const gratis = type === 'cavaliere' ? (player.cavalieriDaSchierare || 0) : 0;
            if (gratis) {
                grid.appendChild(buildTile(player, type, {}, null, [],
                    () => run(GA().recruit(player, path.id, type)),
                    {
                        badge: '★',
                        nota: gratis === 1 ? 'gratuito' : gratis + ' gratuiti',
                        effetto: 'Cavaliere della nobiltà: non costa nulla' +
                            (gratis > 1 ? ' (te ne restano ' + gratis + ').' : '.')
                    }));
                return;
            }
            const afford = GR().canAfford(player, cost, soldiersHere);
            grid.appendChild(buildTile(player, type, cost,
                afford.ok ? null : GR().missingText(afford.missing),
                afford.missing, () => run(GA().recruit(player, path.id, type))));
        });

        g.appendChild(grid);

        if (!connectedSet.has(path.id)) {
            g.insertAdjacentHTML('beforeend',
                '<div class="bp-empty-hint">Questa provincia non è collegata alla Capitale: non produce risorse finché non ci arriva una strada.</div>');
        }
        return g;
    }

    // DEMOLIZIONE (regola dell'utente): giustifica prendere una provincia con un
    // Mercato o una Nave che già hai — invece di restare un insediamento morto
    // (duplicato, §Mercato), si demolisce e si recupera QUALCOSA: mai il pieno
    // valore, o conquistare varrebbe più che costruire da zero.
    //   Mercato → 2 uomini + 100 monete.  Nave → 1 uomo + 1 Legno.
    // SOLO la Nave (barca): il Vascello (4000 monete, rotte lunghe §9.2) non si
    // demolisce — recuperarne un decimo svaluterebbe l'investimento (regola
    // dell'utente).
    // Un bottone semplice (`actionButton`, lo stesso di "Schiera"/"Ritira"), non
    // una tessera-icona: qui non c'è niente da confrontare o da tenere d'occhio
    // per affordabilità, solo un'azione da un click.
    function demolitionGroup(player, path) {
        const mercato = R.countPiece(path, 'mercato') > 0;
        const navi = R.engine.ships(path).filter(s => s.tipo === 'barca');
        if (!mercato && !navi.length) return null;

        const g = group('Demolisci');
        if (mercato) {
            g.appendChild(actionButton('🔨 Demolisci il Mercato', '+2 uomini, +100 monete', null,
                () => run(GA().destroyMarket(player, path.id))));
        }
        navi.forEach(s => {
            g.appendChild(actionButton('🔨 Demolisci la Nave', '+1 uomo, +1 Legno', null,
                () => run(GA().destroyShip(player, path.id, s.tipo))));
        });
        return g;
    }

    // MIGLIORIE CIVICHE (§6.1): Sanità e Felicità. Si costruiscono SULLA Capitale
    // e alzano il Benessere (§8). Compaiono solo quando la provincia selezionata è
    // la Capitale — è lì che si costruiscono, ed è lì che il giocatore le cerca.
    function roadGroup(player, path) {
        const g = group('Strade');
        const gratis = player.stradeGratis || 0;
        const vicine = R.engine.landNeighbors(path.id)
            .map(id => R.engine.path(id))
            .filter(p => p && R.engine.owner(p) === player.name && !R.engine.hasRoad(path.id, p.id));

        if (!vicine.length) {
            g.insertAdjacentHTML('beforeend',
                '<div class="bp-empty-hint">Nessuna provincia tua confinante da collegare.</div>');
            return g;
        }

        // Stesse tessere delle costruzioni (richiesta dell'utente): una per
        // vicino, col nome della provincia sotto la sagoma della strada. Una
        // strada gratuita non ha gettoni da mostrare — il costo è zero e si dice.
        const cost = GR().COSTS.strada;
        const afford = gratis ? { ok: true, missing: [] }
                              : GR().canAfford(player, cost, spareOf(path));
        if (gratis) {
            g.insertAdjacentHTML('beforeend',
                '<div class="bp-empty-hint">Hai ' + gratis +
                (gratis === 1 ? ' strada gratuita: non costa nulla.'
                              : ' strade gratuite: non costano nulla.') + '</div>');
        }

        const grid = tileGrid();
        vicine.forEach(target => {
            grid.appendChild(buildTile(player, 'strada',
                gratis ? {} : cost,
                afford.ok ? null : GR().missingText(afford.missing),
                afford.missing,
                () => run(GA().buildRoad(player, path.id, target.id)),
                {
                    label: R.provinceLabel(target),
                    badge: gratis ? '★' : null,
                    effetto: 'Collega ' + R.provinceLabel(path) + ' a ' + R.provinceLabel(target) +
                        (gratis ? ' — strada gratuita.' : '.')
                }));
        });
        g.appendChild(grid);
        return g;
    }

    // Quanti scafi di un tipo sono ancorati in questa provincia. Serve al tetto di
    // carico combinato (§9.2): due navi imbarcano il doppio (regola dell'utente).
    function vesselCount(path, tipo) {
        if (!path || !tipo) return 0;
        return R.engine.ships(path).filter(h => h.tipo === tipo).length;
    }

    // Le mete dello spostamento SECONDO IL MEZZO scelto (regola dell'utente, come
    // per l'attacco): via terra le confinanti; con una nave quel che QUELLA nave
    // raggiunge — confinanti comprese, perché via nave lo scafo viaggia con gli
    // uomini e resta ancorato all'arrivo. Le carte escono già vestite per il
    // mezzo (viaMare/scafo/carico), così cursore, elenco e conferma non devono
    // sapere che la scelta esiste. La chiamano renderMove e syncMapOrders: la
    // mappa e l'elenco devono accendere le stesse province.
    function moveChoices(player, path) {
        const all = GA().moveTargets(player, path.id);
        if (moveVesselProv !== path.id) { moveVessel = null; moveVesselAuto = true; moveVesselProv = path.id; }
        const flotta = [];
        R.engine.ships(path).forEach(h => { if (flotta.indexOf(h.tipo) < 0) flotta.push(h.tipo); });
        if (moveVessel && flotta.indexOf(moveVessel) < 0) moveVessel = null;
        // Testa di ponte senza confinanti proprie: si parte per forza via mare,
        // e la nave più capiente che arriva a qualcosa si presceglie da sé.
        if (!moveVessel && moveVesselAuto && !all.some(t => t.viaTerra)) {
            const utili = flotta.filter(tipo => all.some(t => t.scafi.indexOf(tipo) >= 0));
            if (utili.length) {
                moveVessel = utili.sort((a, b) => R.engine.shipCapacity(b) - R.engine.shipCapacity(a))[0];
            }
        }
        if (moveVessel) {
            const cap = R.engine.shipCapacity(moveVessel);
            return all.filter(t => t.scafi.indexOf(moveVessel) >= 0)
                .map(t => Object.assign({}, t, { viaMare: true, viaCatena: false, scafo: moveVessel, carico: cap }));
        }
        return all.filter(t => t.viaTerra || t.viaCatena)
            .map(t => Object.assign({}, t, { viaMare: false, scafo: null, carico: null }));
    }

    // Il Generale può partire da `path` verso la meta `t`? '' = sì, altrimenti
    // il motivo, da scrivere nella scheda (le regole vere sono in finalMove).
    function generalBlock(player, path, t) {
        if (!GA().generalCanMove(player, path.id)) return 'ha già fatto i suoi ' + (GA().GENERAL_MOVES || 2) + ' spostamenti';
        if (t.alleato) return 'non va da un alleato';
        if (t.viaCatena) return 'non viaggia a catena';
        if (R.countPiece(R.engine.path(t.id), 'generale') > 0) return 'lì c\'è già un Generale';
        return '';
    }

    // COMANDO DEL CORPO DI SPEDIZIONE (§Diplomazia): cliccando sulla mappa la
    // provincia alleata dove sta un tuo corpo, in fase d'attacco compare qui il
    // comando — colpisce un nemico adiacente alla base. È roba tua su suolo altrui.
    function corpsCommandGroup(player, corpo) {
        const g = document.createElement('div');
        g.className = 'bp-act-group';
        const ospite = R.engine.path(corpo.prov);
        g.insertAdjacentHTML('beforeend', '<div class="bp-hint">⚔ <b>Corpo di spedizione</b>: ' +
            corpo.soldati + (corpo.soldati === 1 ? ' soldato' : ' soldati') +
            (corpo.cav ? ' (' + corpo.cav + ' cav.)' : '') + (corpo.cann ? ' (' + corpo.cann + ' cann.)' : '') + ' a ' +
            (ospite ? R.provinceLabel(ospite) : corpo.prov) + ', ospite di ' + corpo.alleato +
            '. Colpisci un nemico adiacente; per ritirarlo, vai in fase Spostamento.</div>');
        const targets = GA().corpsAttackTargets(player, corpo.id);
        if (!targets.length) {
            g.insertAdjacentHTML('beforeend',
                '<div class="bp-empty-hint">Nessun nemico adiacente alla base da colpire.</div>');
        } else {
            targets.forEach(t => {
                g.appendChild(actionButton('⚔ Attacca ' + t.label,
                    t.troops + ' già lì', null, () => askCorpsAttack(player, corpo, t)));
            });
        }
        return g;
    }

    // RITIRO DEL CORPO (§Diplomazia): cliccando sulla mappa, in fase spostamento,
    // la provincia alleata dove sta un tuo corpo, compare qui il richiamo — i
    // soldati rientrano alla tua provincia più vicina.
    function corpsRecallGroup(player, corpo) {
        const g = document.createElement('div');
        g.className = 'bp-act-group';
        const ospite = R.engine.path(corpo.prov);
        const dove = ospite ? R.provinceLabel(ospite) : corpo.prov;
        g.insertAdjacentHTML('beforeend', '<div class="bp-hint">↩ <b>Corpo di spedizione</b>: ' +
            corpo.soldati + (corpo.soldati === 1 ? ' soldato' : ' soldati') +
            (corpo.cav ? ' (' + corpo.cav + ' cav.)' : '') + (corpo.cann ? ' (' + corpo.cann + ' cann.)' : '') + ' a ' + dove +
            ', ospite di ' + corpo.alleato + '. Puoi richiamarlo a casa.</div>');
        g.appendChild(actionButton('↩ Ritira il corpo',
            'rientra alla tua provincia più vicina', null, () => {
                R.confirm({
                    title: 'Ritirare il corpo da ' + dove + '?',
                    text: 'Il corpo rientra alla tua provincia più vicina e si rifonde nella guarnigione. ' +
                        'È lo spostamento a catena del turno: dopo non se ne fanno altri.',
                    ok: '↩ Ritira'
                }, () => { closeOrder(); run(GA().recallCorps(player, corpo.id)); });
            }));
        return g;
    }

    function attackGroup(player, path) {
        const g = document.createElement('div');
        g.className = 'bp-act-group';
        const available = R.countPiece(path, 'soldato');
        const partenti = spareOf(path);      // tutti meno il presidio (§5)
        let targets = GA().attackTargets(player, path.id);

        // Il vincolo che decide tutto il resto (uno resta sempre a casa) e
        // l'istruzione: si comanda dalla mappa. Il riquadrone col numero
        // gigante non serve più — quel numero è già nel cursore d'ordine.
        g.insertAdjacentHTML('beforeend',
            '<div class="bp-hint map-hint">Le province attaccabili sono <b>accese sulla mappa</b>: ' +
            'cliccane una e decidi lì quanti uomini partono. Da ' + R.provinceLabel(path) +
            ' possono partire <b>' + partenti + '</b> soldati su ' + available + '.</div>');

        // ---- CON CHE COSA SI PARTE (§9.2) ----
        // Prima la nave, poi quanti uomini, poi dove: la nave non si sceglie da
        // sé in fondo al percorso. Chi non ha scafi qui non vede nemmeno la riga.
        const flotta = [];
        R.engine.ships(path).forEach(h => {
            const e = flotta.find(x => x.tipo === h.tipo);
            if (e) e.n++; else flotta.push({ tipo: h.tipo, n: 1 });
        });
        if (attackVesselProv !== path.id) { attackVessel = null; attackGeneral = false; attackVesselProv = path.id; }
        if (attackGeneral && !(R.countPiece(path, 'generale') > 0)) attackGeneral = false;
        if (attackVessel && !flotta.some(f => f.tipo === attackVessel)) attackVessel = null;

        if (flotta.length) {
            const row = document.createElement('div');
            row.className = 'bp-vessels';
            const pick = (tipo, testo, sub) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'bp-vessel' + (attackVessel === tipo ? ' on' : '');
                b.innerHTML = '<span class="bv-name">' + testo + '</span>' +
                    '<span class="bv-sub">' + sub + '</span>';
                b.addEventListener('click', () => { attackVessel = tipo; closeOrder(); render(); });
                row.appendChild(b);
            };
            pick(null, '⚔ Via terra', 'fino a ' + partenti + ' uomini');
            flotta.forEach(f => {
                const cap = R.engine.shipCapacity(f.tipo);
                pick(f.tipo,
                    (f.tipo === 'vascello' ? '🚢 Veliero' : '⛵ Nave') + (f.n > 1 ? ' ×' + f.n : ''),
                    'porta ' + cap + ' uomini');
            });
            g.appendChild(row);
        }

        // ---- IL GENERALE ALL'ASSALTO (regola dell'utente 2026-12-02) ----
        // Vale 2 uomini in battaglia e cade per ultimo: muore solo se non resta
        // nessuno dei suoi. Vinta la provincia avanza con le truppe.
        if (R.countPiece(path, 'generale') > 0) {
            const grow = document.createElement('div');
            grow.className = 'bp-vessels';
            const gb = document.createElement('button');
            gb.type = 'button';
            gb.className = 'bp-vessel' + (attackGeneral ? ' on' : '');
            gb.innerHTML = '<span class="bv-name">🎖 ' + (attackGeneral ? "Il Generale guida l'assalto" : 'Manda il Generale') + '</span>' +
                '<span class="bv-sub">vale ' + generalValue() + ' uomini · cade per ultimo · se vinci avanza</span>';
            gb.addEventListener('click', () => { attackGeneral = !attackGeneral; closeOrder(); render(); });
            grow.appendChild(gb);
            g.appendChild(grow);
        }

        // ---- SPEDIZIONE OLTREMARE (§9.2, rotte lunghe) ----
        // Scelto il Veliero, oltre allo sbarco entro la portata si può SALPARE per
        // una rotta lunga: si sceglie una direzione e la nave naviga di turno in
        // turno alla ricerca di una costa. Vive solo qui, sotto il Veliero.
        if (attackVessel === 'vascello' && partenti > 0) {
            const l = expeditionLauncher(player, path, partenti);
            if (l) g.appendChild(l);
        }

        // L'elenco dei bersagli segue la scelta: via terra i confinanti, con una
        // nave solo quel che QUELLA nave raggiunge.
        targets = attackVessel
            ? targets.filter(t => t.viaMare && t.scafi.indexOf(attackVessel) >= 0)
            : targets.filter(t => !t.viaMare);

        if (!targets.length) {
            g.insertAdjacentHTML('beforeend', '<div class="bp-empty-hint">' + (attackVessel
                ? 'Questa nave non raggiunge nessuna costa nemica da qui.'
                : 'Nessun confine nemico da qui: scegli un\'altra provincia di partenza.') + '</div>');
            return g;
        }
        if (!partenti) {
            g.insertAdjacentHTML('beforeend',
                '<div class="bp-empty-hint">Servono almeno 2 soldati: uno resta sempre a presidiare la provincia di partenza.</div>');
            return g;
        }

        // Quanti uomini partono: con le navi il tetto è il carico COMBINATO di
        // tutti gli scafi di quel tipo ancorati qui (§9.2, regola dell'utente: due
        // navi imbarcano il doppio), non l'esercito. Serve sia all'elenco dei
        // bersagli sia a quello degli alleati, quindi si dichiara prima di tutti e due.
        const nScafi = vesselCount(path, attackVessel);
        const tetto = attackVessel
            ? Math.min(partenti, R.engine.shipCapacity(attackVessel) * nScafi)
            : partenti;
        let refreshOdds = () => {};
        const pick = squadInputs(path, tetto, () => refreshOdds());
        const engagedFor = () => pick.n();
        const cavFor = () => pick.cav();
        const cannFor = () => pick.cann();

        // ---- L'ELENCO È LA STRADA LUNGA ----
        // Da quando si comanda dalla mappa, l'elenco dei bersagli serve in due
        // casi: gli SBARCHI (un Veliero tocca coste dall'altra parte del mondo,
        // sulla mappa non le trovi) e chi preferisce leggere tutte le
        // percentuali una sotto l'altra. Quindi sta in una cartellina SEMPRE
        // chiusa: aprirsi da sé chiudeva la bussola del Veliero (fisarmonica).
        const fold = document.createElement('details');
        fold.className = 'bp-fold';
        fold.innerHTML = '<summary>Tutti i bersagli <span class="bp-fold-hint">' +
            targets.length + (targets.length === 1 ? ' raggiungibile' : ' raggiungibili') +
            ' · con la probabilità di vittoria</span></summary>';
        const body = document.createElement('div');
        body.className = 'bp-fold-body';
        fold.appendChild(body);
        g.appendChild(fold);

        const row = pick.el;
        if (pick.input) pick.input.title = attackVessel
            ? 'Uomini da imbarcare (il resto non ci sta a bordo)'
            : 'Truppe impegnate (ne resta almeno 1 a presidiare)';
        row.insertAdjacentHTML('beforeend', '<span class="bp-act-cost">' + (attackVessel
            ? (nScafi > 1
                ? 'a bordo · le tue ' + nScafi + ' navi portano fino a ' + (R.engine.shipCapacity(attackVessel) * nScafi)
                : 'a bordo · la nave ne porta ' + R.engine.shipCapacity(attackVessel)) +
              ', in provincia ne possono partire ' + partenti
            : 'di ' + partenti + ' che possono partire') + '</span>');
        body.appendChild(row);

        // Pronostico prima di lanciare la carica: è la stessa formula della
        // battaglia (§9, P_A = A² / (A² + Deff²)), così il giocatore sa cosa
        // rischia invece di tirare a caso.
        // Attacco di terra o SBARCO (§9.2): lo stesso elenco porta i due modi. Su
        // un bersaglio di mare il tetto non è l'esercito ma il CARICO dello scafo,
        // quindi il numero impegnato si stringe lì — ed è il numero su cui si fa
        // il pronostico, se no la percentuale mostrata mentirebbe.

        const odds = [];
        byOwner(body, targets, t => {
            const bonus = t.fort ? ' +' + t.fort : '';
            const terr = terrainTag(t.terreno);
            // La ventura del difensore si vede come si vedono le sue truppe: è
            // parte di quel che si sa guardando il confine (§5.3).
            const vent = (t.cav ? ' · ' + t.cav + '🐎' : '') + (t.cann ? ' · ' + t.cann + '💣' : '') +
                (t.merc ? ' · ' + t.merc + '⚑' : '');
            // DIFESE IN NEBBIA (§9.2): un bersaglio in nebbia leggera (tipico degli
            // sbarchi fuori vista) mostra la bandiera ma NON la guarnigione, come
            // sulla mappa: niente numero di difensori né reparti (🐎/⚑), o farebbe
            // da spia via nave senza mai attaccare. La probabilità resta visibile
            // (regola dell'utente): dà la misura del rischio senza contare gli uomini.
            const occulto = !!(R.isHazed && R.isHazed(t.id));
            const btn = actionButton((t.viaMare ? '⚓ ' : '⚔ ') + t.label,
                t.owner + (occulto
                    ? ' · difese ignote' + (terr ? ' · ' + terr : '')
                    : ' · ' + t.troops + bonus + vent + (terr ? ' · ' + terr : '')) +
                    (t.decisivo ? ' · attacco decisivo' : ''), null,
                () => askAttack(player, path, t, engagedFor(), cavFor(), cannFor()));
            const chip = document.createElement('span');
            chip.className = 'bp-odds';
            btn.appendChild(chip);
            odds.push(() => {
                const f = forecast(path, engagedFor(), t, cavFor(), cannFor());
                chip.textContent = oddsText(f);
                chip.title = [chargeNote(t, engagedFor()), mercNote(f)].filter(Boolean).join(' ');
                chip.className = 'bp-odds ' + (f.p >= 60 ? 'good' : f.p >= 40 ? 'even' : 'bad');
            });
            return btn;
        });

        refreshOdds = () => odds.forEach(f => f());
        refreshOdds();
        return g;
    }

    // ---------- SPEDIZIONI OLTREMARE (§9.2, rotte lunghe) ----------
    // La rotta lunga del Veliero non si comanda dalla mappa (la meta è ignota: si
    // scopre navigando): si sceglie una DIREZIONE con una bussola e la nave avanza
    // di turno in turno. Il lanciatore vive sotto il Veliero nella fase attacco; le
    // spedizioni già in mare hanno un gruppo tutto loro, indipendente dalla
    // provincia selezionata — sono in mare aperto, non appartengono a una costa.
    const DIR_ARROW = { N: '↑', NE: '↗', E: '→', SE: '↘', S: '↓', SW: '↙', W: '←', NW: '↖' };

    // Bussola: 8 bottoni-direzione, disposti a rosa dei venti (griglia 3×3 via CSS).
    function compass(sel, onPick) {
        const wrap = document.createElement('div');
        wrap.className = 'bp-compass';
        GA().EXPED_DIRS.forEach(d => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'bp-dir bp-dir-' + d + (sel === d ? ' on' : '');
            b.innerHTML = '<span class="bp-dir-a">' + DIR_ARROW[d] + '</span>';
            b.title = 'Rotta verso ' + GA().EXPED_DIR_LABEL[d];
            b.addEventListener('click', () => {
                wrap.querySelectorAll('.bp-dir').forEach(x => x.classList.toggle('on', x === b));
                onPick(d);
            });
            wrap.appendChild(b);
        });
        return wrap;
    }

    // Il bottone che conferma la rotta: si aggiorna sul posto, senza render(), così
    // cambiare direzione non azzera gli uomini già scelti. set(null, perché) lo spegne.
    function routeButton(onClick) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = 'bp-act bp-go';
        el.addEventListener('click', onClick);
        return { el, set(label, why) { el.disabled = !label; el.textContent = label || why; } };
    }

    // Un elenco lungo si legge per proprietario: una cartellina per regno (prima i
    // regni, in fondo le terre di nessuno). Classe `bp-owner` e NON `bp-fold`: la
    // fisarmonica del pannello chiuderebbe la cartella che le contiene.
    function byOwner(box, targets, make) {
        if (targets.length <= ORDER_MAX_MARKS) { targets.forEach(t => box.appendChild(make(t))); return; }
        const gruppi = new Map();
        targets.forEach(t => {
            if (!gruppi.has(t.owner)) gruppi.set(t.owner, []);
            gruppi.get(t.owner).push(t);
        });
        const peso = k => (k === 'Neutrale' ? 1 : 0);
        Array.from(gruppi.keys()).sort((a, b) => peso(a) - peso(b) || a.localeCompare(b)).forEach(k => {
            const d = document.createElement('details');
            d.className = 'bp-owner';
            const sum = document.createElement('summary');
            sum.textContent = (k === 'Neutrale' ? 'Terre di nessuno' : k) + ' (' + gruppi.get(k).length + ')';
            d.appendChild(sum);
            gruppi.get(k).sort((a, b) => a.label.localeCompare(b.label)).forEach(t => d.appendChild(make(t)));
            box.appendChild(d);
        });
    }

    function landingOdds(exp, t) {
        const f = RisikoBattle.winForecast(exp.carico, (t.troops || 0) + (t.fort || 0) + (t.gen || 0),
            t.esponente, Math.min(exp.merc || 0, exp.carico), t.merc || 0, exp.cav || 0, t.cav || 0, t.fort || 0, t.terreno,
            exp.cann || 0, t.cann || 0);
        return { p: Math.round(100 * f.p), banda: Math.round(100 * f.banda) };
    }

    // La conferma dell'approdo di una spedizione: la stessa dal clic sulla mappa e
    // dall'elenco del pannello.
    function askLanding(player, exp, t) {
        const uomini = exp.carico + (exp.carico === 1 ? ' uomo' : ' uomini');
        const vai = () => { landingExpId = null; run(GA().expeditionLand(player, exp.id, t.id)); };
        if (t.mia) {
            R.confirm({
                title: 'Approdare a ' + t.label + '?',
                text: 'La spedizione sbarca ' + uomini + ' sulla tua costa e la nave getta l\'ancora lì.',
                ok: '⚓ Approda', tone: 'calm'
            }, vai);
            return;
        }
        const { p, banda } = landingOdds(exp, t);
        const occulto = !!(R.isHazed && R.isHazed(t.id));
        R.confirm({
            title: 'Sbarcare a ' + t.label + '?',
            text: uomini + (occulto
                    ? ' contro difese ignote · vittoria '
                    : ' contro ' + t.troops + (t.fort ? ' difensori (+' + t.fort + ')' : ' difensori') + ' · vittoria ') +
                (banda ? 'intorno al ' : '') + p + '%.' +
                ' Sbarco totale: vinci e la costa è tua con la nave ancorata; perdi e la spedizione è perduta.',
            ok: '⚓ Sbarca', tone: 'war'
        }, vai);
    }

    function expeditionLauncher(player, path, partenti) {
        const cap = R.engine.shipCapacity('vascello');
        const tetto = Math.min(partenti, cap);
        // Riquadro fisso e non cartellina: la fisarmonica del pannello la chiudeva,
        // e col lanciatore spariva il bottone per partire.
        const body = document.createElement('div');
        body.className = 'bp-exped bp-exped-launch';
        body.innerHTML = '<div class="bp-exped-head">🧭 <b>Rotta aperta</b> · più turni, alla ricerca di una costa</div>';

        body.insertAdjacentHTML('beforeend',
            '<div class="bp-hint">Il Veliero salpa e <b>naviga di turno in turno</b> verso la ' +
            'direzione scelta, scoprendo le coste che avvista. Non sbarca subito: approderai quando ' +
            'vorrai, su una terra in vista. Uomini e nave lasciano ' + R.provinceLabel(path) +
            ' e restano in mare finché non tocchi terra.</div>');

        // FANTI E CAVALIERI anche a bordo del Veliero (regola dell'utente).
        const pick = squadInputs(path, tetto);
        const row = pick.el;
        if (pick.input) pick.input.title = 'Uomini da imbarcare (il Veliero ne porta ' + cap + ')';
        row.insertAdjacentHTML('beforeend', '<span class="bp-act-cost">a bordo · la nave porta ' +
            cap + ', in provincia possono partire ' + partenti + '</span>');
        body.appendChild(row);

        const cargoFor = () => pick.n();
        const go = routeButton(() => {
                const n = cargoFor(), cav = pick.cav(), cann = pick.cann();
                const dir = expedDir;
                if (!dir || !n) return;
                R.confirm({
                    title: 'Salpare verso ' + GA().EXPED_DIR_LABEL[dir] + '?',
                    text: squadText(n, cav, cann, ' uomo', ' uomini') + (n === 1 ? ' salpa' : ' salpano') + ' da ' + R.provinceLabel(path) +
                        ' con il Veliero. La spedizione navigherà per più turni: uomini e nave restano in ' +
                        'mare aperto finché non approdi su una costa avvistata. Non si può richiamare a metà, ' +
                        'e più a lungo resta in mare più rischia naufragi e morìa dell\'equipaggio.',
                    ok: '⛵ Parti', tone: 'war'
                }, () => { expedDir = null; run(GA().launchExpedition(player, path.id, dir, troopArg(n, cav, cann))); });
            });
        const segna = () => go.set(expedDir ? '⛵ Parti verso ' + GA().EXPED_DIR_LABEL[expedDir] : null,
            'Scegli una rotta sulla bussola');
        body.appendChild(compass(expedDir, d => { expedDir = d; segna(); }));
        segna();
        body.appendChild(go.el);
        return body;
    }

    // Aggiunge il gruppo delle spedizioni in mare al pannello, se è il turno del
    // giocatore e sta guardando la fase attacco — anche senza provincia selezionata
    // (le spedizioni non appartengono a una costa: vivono in mare aperto).
    function maybeAppendExpeditions(player, actions) {
        if (!isPlaying(player) || viewPhase(player) !== 'attacca') return;
        const eg = expeditionsGroup(player);
        if (eg) actions.appendChild(eg);
    }

    function expeditionsGroup(player) {
        const list = Array.isArray(player.spedizioni) ? player.spedizioni : [];
        if (!list.length) return null;
        const g = document.createElement('div');
        g.className = 'bp-act-group';
        g.innerHTML = '<div class="bp-act-head">🚢 Spedizioni in mare (' + list.length + ')</div>';

        list.forEach(exp => {
            const card = document.createElement('div');
            card.className = 'bp-exped';
            const vNote = exp.merc ? ' · ' + exp.merc + '⚑' : '';
            const mNote = exp.turniInMare ? ' · ' + exp.turniInMare + '° turno in mare' : '';
            card.insertAdjacentHTML('beforeend',
                '<div class="bp-exped-head">Veliero · <b>' + exp.carico + '</b> a bordo' + vNote +
                ' · rotta <b>' + (GA().EXPED_DIR_LABEL[exp.dir] || exp.dir) + '</b>' + mNote + '</div>');

            // Appena salpata la nave è ancora disegnata accanto alla costa: senza
            // questa riga sembra ferma in porto.
            card.insertAdjacentHTML('beforeend', '<div class="bp-hint">' + (exp.turniInMare
                ? 'Se non approdi, prosegue da sola all\'inizio del tuo prossimo turno.'
                : '⛵ <b>Salpata</b>: farà il primo tratto all\'inizio del tuo prossimo turno.') + '</div>');

            const targets = GA().expeditionTargets(player, exp);
            if (!targets.length) {
                card.insertAdjacentHTML('beforeend',
                    '<div class="bp-empty-hint">Mare aperto: nessuna costa in vista. Continua a navigare ' +
                    'verso ' + (GA().EXPED_DIR_LABEL[exp.dir] || exp.dir) + ' — puoi cambiare rotta qui sotto.</div>');
            } else {
                const scelta = landingExpId === exp.id;
                card.insertAdjacentHTML('beforeend', '<div class="bp-hint">' + (scelta
                    ? 'Le <b>' + targets.length + '</b> coste a portata sono <b>accese sulla mappa</b>: clicca quella dove approdare.'
                    : '<b>' + targets.length + '</b> coste a portata: scegli dove approdare sulla mappa.') + '</div>');
                const mappa = actionButton(scelta ? '✕ Lascia stare' : '⚓ Scegli l\'approdo sulla mappa', null, null, () => {
                    landingExpId = scelta ? null : exp.id;
                    closeOrder();
                    render();
                });
                if (!scelta) mappa.classList.add('bp-go');
                card.appendChild(mappa);

                const lista = document.createElement('details');
                lista.className = 'bp-owner';
                lista.innerHTML = '<summary>Elenco delle coste (' + targets.length + ')</summary>';
                byOwner(lista, targets, t => {
                    if (t.mia) return actionButton('⚓ ' + t.label, 'tua costa · rinforzo', null, () => askLanding(player, exp, t));
                    const { p, banda } = landingOdds(exp, t);
                    const terr = terrainTag(t.terreno);
                    // DIFESE IN NEBBIA (§9.2): la costa è avvistata dalla nave —
                    // bandiera sì, guarnigione no. La probabilità resta visibile.
                    const occulto = !!(R.isHazed && R.isHazed(t.id));
                    const btn = actionButton('⚓ ' + t.label,
                        t.owner + (occulto ? ' · difese ignote'
                            : ' · ' + t.troops + (t.fort ? ' +' + t.fort : '') + (t.merc ? ' · ' + t.merc + '⚑' : '')) +
                            (terr ? ' · ' + terr : ''), null, () => askLanding(player, exp, t));
                    const chip = document.createElement('span');
                    chip.className = 'bp-odds ' + (p >= 60 ? 'good' : p >= 40 ? 'even' : 'bad');
                    chip.textContent = (banda ? '~' : '') + p + '%';
                    btn.appendChild(chip);
                    return btn;
                });
                card.appendChild(lista);
            }

            // Cambia rotta: si sceglie sulla bussola e si conferma col bottone. La
            // nave avanza comunque a inizio turno.
            const steer = document.createElement('details');
            steer.className = 'bp-owner';
            steer.innerHTML = '<summary>Cambia rotta</summary>';
            let nuova = exp.dir;
            const go = routeButton(() => run(GA().steerExpedition(player, exp.id, nuova)));
            const segna = () => go.set(nuova !== exp.dir ? '⛵ Parti verso ' + GA().EXPED_DIR_LABEL[nuova] : null,
                'Già in rotta verso ' + GA().EXPED_DIR_LABEL[exp.dir]);
            steer.appendChild(compass(exp.dir, d => { nuova = d; segna(); }));
            segna();
            steer.appendChild(go.el);
            steer.insertAdjacentHTML('beforeend', '<div class="bp-hint">La nave avanza da sola all\'inizio del tuo prossimo turno.</div>');
            card.appendChild(steer);

            g.appendChild(card);
        });
        return g;
    }

    // La conferma dell'attacco (o dello sbarco) sta QUI e non dentro l'elenco:
    // la chiamano sia i bottoni del pannello sia il cursore d'ordine sulla
    // mappa, e il giocatore deve leggere le stesse parole comunque ci arrivi.
    // "6 truppe (2 cavalieri e 4 fanti)": quando i reparti sono scelti, la
    // conferma li dice per nome.
    function squadText(n, cav, cann, una, tante) {
        const base = n + (n === 1 ? una : tante);
        const parti = [];
        if (cav) parti.push(cav + (cav === 1 ? ' cavaliere' : ' cavalieri'));
        if (cann) parti.push(cann + (cann === 1 ? ' cannone' : ' cannoni'));
        if (!parti.length) return base;
        const fanti = n - (cav || 0) - (cann || 0);
        if (fanti) parti.push(fanti + (fanti === 1 ? ' fante' : ' fanti'));
        if (parti.length === 1) return base + ' (' + parti[0] + ')';
        return base + ' (' + parti.slice(0, -1).join(', ') + ' e ' + parti[parti.length - 1] + ')';
    }
    function troopArg(n, cav, cann) {
        if (cav === undefined && !cann) return n;
        const out = { n };
        if (cav !== undefined) out.cav = cav;
        if (cann) out.cann = cann;
        return out;
    }

    function askAttack(player, path, t, n, cav, cann) {
        const f = forecast(path, n, t, cav, cann);
        // DIFESE IN NEBBIA (§9.2): se la provincia è in nebbia leggera non vedi la
        // sua guarnigione sulla mappa, e allora non devi vederla nemmeno qui: si
        // nasconde il NUMERO dei difensori (e la ventura, che conta gli uomini). La
        // probabilità invece resta (regola dell'utente): dice il rischio senza dire
        // quanti sono.
        const occulto = !!(R.isHazed && R.isHazed(t.id));
        // Il terreno è la cosa che il giocatore rischia di non vedere: va detta
        // prima della carica, non nel rapporto dopo.
        const nota = (typeof Terrain !== 'undefined' && Terrain.exists(t.terreno))
            ? ' ' + Terrain.label(t.terreno) + ' (' + Terrain.get(t.terreno).breve + '): ' +
              Terrain.get(t.terreno).testo
            : '';
        // Uno sbarco si paga di più di un attacco: parte anche la nave, e non
        // c'è modo di richiamarla indietro (§9.2). Va detto qui, prima della
        // carica, non scoperto nel rapporto dopo.
        // Quanti scafi salpano davvero: quelli che servono a portare `n` uomini
        // (⌈n/carico⌉), lo stesso conto del motore. Va detto, perché condividono
        // tutti la sorte dell'assalto (§9.2): perdere lo sbarco le perde tutte.
        const navi = t.viaMare && attackVessel
            ? Math.max(1, Math.ceil(n / R.engine.shipCapacity(attackVessel)))
            : 0;
        const testoSbarco = t.viaMare
            ? (navi > 1
                ? ' Partono ' + navi + ' navi: approdano comunque vada. Vinci e restano ancorate sulla costa presa; ' +
                  'perdi e finiscono in mano al difensore, con tutti gli uomini a bordo. '
                : ' Parte anche la ' + (attackVessel === 'vascello' ? 'nave da guerra' : 'nave') +
                  ': approda comunque vada. Vinci e resta ancorata sulla costa presa; ' +
                  'perdi e finisce in mano al difensore, con tutti gli uomini a bordo. ') +
              'Uno sbarco non si può fermare a metà.'
            : ' Se vinci deciderai quante truppe restano nella provincia presa e quante ' +
              'rientrano; se perdi, i superstiti ripiegano su ' + R.provinceLabel(path) + '.';
        const testoCariche = chargeNote(t, n) ? ' ' + chargeNote(t, n) : '';
        // La ventura è l'altra cosa che non si vede: se c'è, il numero mostrato è
        // una media e va detto qui, prima della carica (§5.3). In nebbia leggera
        // non si dice: svelerebbe che fra quei difensori ignoti c'è della ventura.
        const testoVentura = (!occulto && f.banda) ? ' ' + mercNote(f) : '';
        // IL TRADIMENTO (§Diplomazia): con un patto di non aggressione in essere
        // l'attacco non parte da solo — il motore lo rifiuta senza il flag. Finché
        // la plancia non lo passava, l'unica strada era sciogliere il patto dal
        // foglio 🕊 e attaccare il turno dopo. Ora si può tradire, ma va DETTO:
        // rompe ogni patto col difensore e, se c'era un'alleanza, costa prestigio.
        const tradisce = !!t.patto && !t.consenso;
        const costo = t.alleanza
            ? ' e ti costa −' + ((window.Diplomacy && Diplomacy.BREAK_PRESTIGE) || 1) + ' prestigio'
            : '';
        const testoPatto = tradisce
            ? ' ATTENZIONE: hai un patto con ' + t.owner + '. Colpirlo è un TRADIMENTO: rompe ogni ' +
              'accordo fra voi' + costo + ', e lui lo saprà.'
            : (t.consenso ? ' ' + t.owner + ' ti ha concesso questa provincia: l\'attacco non rompe il patto.' : '');
        R.confirm({
            title: (tradisce ? 'Tradire ' + t.owner + ' a ' : t.viaMare ? 'Sbarcare a ' : 'Attaccare ') + t.label + '?',
            text: squadText(n, f.cavA, f.cannA, ' truppa imbarcata', ' truppe') +
                (occulto
                    ? ' contro difese ignote'
                    : ' contro ' + t.troops + (t.fort ? ' difensori (+' + t.fort + ' dalle strutture)' : ' difensori') +
                      (t.gen ? ' e un Generale, che vale ' + t.gen + ' uomini' : '')) +
                ' · probabilità di conquista ' + (f.banda ? 'intorno al ' : '') + f.p + '%.' +
                (attackGenOf(path) ? " Il Generale guida l'assalto: vale " + generalValue() + ' uomini e cade solo se cadono tutti i suoi.' : '') +
                testoCariche + testoVentura + nota + (chargeNote(t, n) && !t.decisivo ? '' : testoSbarco) + testoPatto,
            ok: tradisce ? '⚔ Tradisci' : t.viaMare ? '⚓ Sbarca' : '⚔ Carica',
            tone: tradisce ? 'danger' : 'war'
        }, () => {
            closeOrder();
            run(GA().attack(player, path.id, t.id, troopArg(n, cav, cann), undefined, attackVessel, tradisce, attackGenOf(path) > 0));
        });
    }

    // La conferma dello SPOSTAMENTO, gemella di askAttack: la chiamano sia i
    // bottoni dell'elenco sia il cursore d'ordine sulla mappa, e il giocatore deve
    // leggere le stesse parole comunque ci arrivi. Le due cose che non può dedurre
    // stanno qui: che i soldati mandati a un ALLEATO diventano suoi, e che in un
    // porto alleato la nave non ci resta.
    function askMove(player, path, t, n, prima, cav, cann, gen) {
        const navale = t.viaMare;
        // Quante navi salpano: quelle che servono a portare n uomini (stesso
        // conto del motore, hullsForLanding), mai una vuota.
        const cap = navale && t.scafo ? R.engine.shipCapacity(t.scafo) : 0;
        const nNavi = cap ? Math.max(1, Math.ceil(n / cap)) : 1;
        const testoNave = !navale ? ''
            : t.alleato
                ? (nNavi > 1 ? ' Le ' + nNavi + ' navi ' : ' La nave ') + (n === 1 ? 'lo' : 'li') +
                  (nNavi > 1 ? ' sbarcano nel porto alleato e rientrano a ' : ' sbarca nel porto alleato e rientra a ') +
                  R.provinceLabel(path) + ': ancorarle là le regalerebbe.'
                : (nNavi > 1 ? ' Le ' + nNavi + ' navi li accompagnano e restano ancorate lì.'
                             : ' La nave li accompagna e resta ancorata lì.');
        const testoAlleato = t.alleato
            ? (n === 1 ? ' Da adesso quel soldato è di ' : ' Da adesso quei soldati sono di ') +
              (t.owner || 'chi governa lì') + ': un rinforzo si dona, non si presta.'
            : '';
        // Il Generale parte solo verso una tua provincia, mai a catena.
        const conGen = !!gen && !generalBlock(player, path, t);
        const testoGen = conGen ? ' Parte anche il Generale.' : '';
        // QUANTI SPOSTAMENTI RESTANO (regola dell'utente): coerente col tipo.
        // Tipo B (a catena, fra province non confinanti) chiude il movimento del
        // turno; Tipo A ne lascia gli altri.
        // Il rinforzo a un alleato confinante è un Tipo A come gli altri.
        // Oltre 5 uomini in nave (senza Generale) è un Tipo B: l'unico del turno.
        const traversata = navale && !conGen && Math.floor((R.turn() - 1) / 10) >= 2 && n > GA().MOVE_A_CAP;
        const dopo = t.viaCatena || traversata ? 0 : Math.max(0, (player.spostamentiRimasti || 1) - 1);
        const testoResto = traversata
            ? ' Più di ' + GA().MOVE_A_CAP + ' uomini in nave: è l\'unico spostamento del turno.'
            : dopo > 0
            ? ' Ne hai altri ' + dopo + '.'
            : ' Non hai altri spostamenti.';
        R.confirm({
            title: (t.alleato ? 'Mandare rinforzi a ' : navale ? 'Rinforzare via nave ' : 'Spostare a ') +
                t.label + '?',
            text: squadText(n, cav, cann, ' soldato', ' soldati') + (n === 1 ? ' lascia ' : ' lasciano ') + R.provinceLabel(path) +
                (navale ? (n === 1 ? ' e s\'imbarca' : ' e s\'imbarcano') : '') +
                ' per ' + t.label + '.' + testoGen + testoAlleato + testoNave + testoResto,
            ok: navale ? '⚓ Imbarca' : t.alleato ? '🛡 Invia' : '➜ Sposta'
        }, () => { if (prima) prima(); run(GA().finalMove(player, path.id, t.id, troopArg(n, cav, cann), navale ? t.scafo : undefined, conGen)); });
    }

    // INVIARE UN CORPO DI SPEDIZIONE (§Diplomazia): come un rinforzo, ma le truppe
    // RESTANO tue e le comandi tu. Solo su una provincia alleata al fronte.
    function askSendCorps(player, path, t, n, cav, cann) {
        R.confirm({
            title: 'Inviare un corpo di spedizione a ' + t.label + '?',
            text: squadText(n, cav, cann, ' soldato', ' soldati') + (n === 1 ? ' marcia ' : ' marciano ') +
                'sul fronte di ' + (t.owner || 'un alleato') + ' a ' + t.label +
                ', ma RESTANO sotto il tuo comando: al tuo turno puoi attaccare il nemico adiacente ' +
                'o richiamarli, e difendono insieme alla guarnigione alleata. ' +
                'È lo spostamento a catena del turno: dopo non se ne fanno altri.',
            tone: 'war',
            ok: '⚔ Invia il corpo'
        }, () => { closeOrder(); run(GA().sendCorps(player, path.id, t.id, troopArg(n, cav, cann))); });
    }

    // COMANDARE UN CORPO ALL'ATTACCO (§Diplomazia): dal fronte ospite colpisce
    // una provincia nemica adiacente. Vinto → testa di ponte tua; perso → ripiego.
    function askCorpsAttack(player, corpo, t) {
        R.confirm({
            title: 'Il corpo attacca ' + t.label + '?',
            text: 'Il corpo di spedizione (' + corpo.soldati + (corpo.soldati === 1 ? ' uomo' : ' uomini') +
                ') colpisce ' + t.label + '. Se vince, la provincia diventa tua (una testa di ponte); ' +
                'se perde, i superstiti ripiegano sulla base. Risolve in un colpo solo.',
            tone: 'war',
            ok: '⚔ Attacca'
        }, () => { closeOrder(); run(GA().corpsAttack(player, corpo.id, t.id)); });
    }

    // Probabilità di vittoria dell'attaccante col numero di truppe scelto.
    // La formula NON si riscrive qui: chiama battle.js, così il pronostico e la
    // battaglia vera non possono divergere (mura + terreno del bersaglio, §9).
    //
    // Con dei MERCENARI in campo (§5.3) la risposta onesta non è un numero ma una
    // banda: `p` è la media, `min`/`max` gli estremi. La plancia mostra la media e
    // dice la banda — promettere una precisione che la battaglia non ha sarebbe
    // esattamente la bugia che questa funzione esiste per evitare.
    // `cav` = quanti cavalieri ha SCELTO il giocatore (fanti e cavalieri sono
    // reparti distinti, regola dell'utente); omesso, partono per primi. La
    // percentuale è quella dell'armata mista: il motore pesa ogni reparto.
    function generalValue() { return (window.GameRules && GameRules.GENERAL_VALUE) || 2; }
    // Il Generale che guida l'assalto da `from` (0 se non parte): conta come uomini
    // regolari in più nella forza dell'attaccante, come fa battle.js.
    function attackGenOf(from) {
        return attackGeneral && from && R.countPiece(from, 'generale') > 0 ? generalValue() : 0;
    }
    function forecast(from, n, target, cav, cann) {
        const a = Math.max(0, Math.floor(n || 0));
        if (!a) return { p: 0, min: 0, max: 0, banda: 0, mercA: 0, mercD: 0, cavA: 0, cavD: 0, cannA: 0, cannD: 0 };
        const mercA = from ? GA().mercEngagedWith(from.id, a, cav, cann) : 0;
        const cavA = from ? GA().cavEngaged(from.id, a, cav, cann) : 0;
        const cannA = from ? GA().cannEngaged(from.id, a, cav, cann) : 0;
        const f = RisikoBattle.winForecast(a + attackGenOf(from), (target.troops || 0) + (target.fort || 0) + (target.gen || 0),
            target.esponente, mercA, target.merc || 0, cavA, target.cav || 0, target.fort || 0,
            target.terreno, cannA, target.cann || 0);
        return {
            p: Math.round(100 * f.p), min: Math.round(100 * f.min), max: Math.round(100 * f.max),
            banda: Math.round(100 * f.banda), mercA, mercD: target.merc || 0,
            cavA: f.cavA, cavD: f.cavD, kvA: f.kvA, kvD: f.kvD,
            cannA: f.cannA, cannD: f.cannD, kvcA: f.kvcA, kvcD: f.kvcD, terreno: target.terreno
        };
    }

    // "62%" oppure "~62%" quando la ventura rende il numero incerto.
    function oddsText(f) { return (f.banda ? '~' : '') + f.p + '%'; }

    // Che attacco è questo (§9, i due attacchi): cambia con quanti se ne mandano.
    function chargeNote(t, n) {
        if (t.viaMare || t.rinforzabile) return '';
        if (t.decisivo) return 'Attacco decisivo: dopo il primo, questo decide la battaglia.';
        return RisikoBattle.needsTwoCharges(n, t.troops || 0)
            ? 'Con più di 10 uomini per parte questo è il primo attacco: perdite per entrambi e nessuna ' +
              'conquista, poi in questa fase potrai attaccare di nuovo per decidere la battaglia.'
            : '';
    }

    // Che cosa c'è dietro quel numero, in una riga: serve al `title` del chip e al
    // testo della conferma. Vuoto quando non ci sono mercenari.
    function mercNote(f) {
        const out = [];
        const cav = cavNote(f);
        if (cav) out.push(cav);
        const cann = cannNote(f);
        if (cann) out.push(cann);
        if (f.banda) {
            const chi = [];
            if (f.mercA) chi.push(f.mercA + ' dei tuoi');
            if (f.mercD) chi.push(f.mercD + ' dei suoi');
            out.push('Ventura in campo (' + chi.join(', ') + '): la battaglia sta fra ' +
                f.min + '% e ' + f.max + '%.');
        }
        return out.join(' ');
    }

    // CAVALIERI in campo: quanti per parte e quanto vale ciascuno dei tuoi —
    // all'assalto delle mura la carica rende meno di un fante, ed è proprio la
    // cosa che il giocatore deve sapere PRIMA di attaccare una Città.
    function cavNote(f) {
        if (!f || (!f.cavA && !f.cavD)) return '';
        const v = (x) => String(x).replace('.', ',');
        const parti = [];
        const chiuso = f.terreno === 'chiuso';
        if (f.cavA) {
            const kv = f.kvA || RisikoBattle.KNIGHT_VALUE;
            parti.push(f.cavA + (f.cavA === 1 ? ' tuo cavaliere vale ' : ' tuoi cavalieri valgono ') + v(kv) +
                (kv < 1
                    ? (chiuso && kv >= (RisikoBattle.KNIGHT_TERRAIN.chiuso || 0.8)
                        ? ' fanti l\'uno: fra monti e paludi la carica non c\'è'
                        : ' fanti l\'uno: contro le mura la carica non sfonda')
                    : ' fanti l\'uno'));
        }
        if (f.cavD) parti.push(f.cavD + (f.cavD === 1 ? ' cavaliere' : ' cavalieri') + ' a difesa (' +
            v(f.kvD || RisikoBattle.KNIGHT_DEFENCE || 1) + ' l\'uno, come un fante)');
        return '🐎 ' + parti.join(' · ') + '.';
    }

    // CANNONI in campo (dal ciclo V): devastanti contro le mura — la cosa che il
    // giocatore deve sapere PRIMA di caricare una Città o una Fortezza.
    function cannNote(f) {
        if (!f || (!f.cannA && !f.cannD)) return '';
        const v = (x) => String(x).replace('.', ',');
        const parti = [];
        if (f.cannA) {
            const kv = f.kvcA || RisikoBattle.CANNON_VALUE;
            parti.push(f.cannA + (f.cannA === 1 ? ' tuo cannone vale ' : ' tuoi cannoni valgono ') + v(kv) +
                (kv >= RisikoBattle.CANNON_VS_CITY ? ' fanti l\'uno: contro le mura spianano tutto' : ' fanti l\'uno'));
        }
        if (f.cannD) parti.push(f.cannD + (f.cannD === 1 ? ' cannone' : ' cannoni') + ' a difesa (' +
            v(f.kvcD || RisikoBattle.CANNON_DEFENCE) + ' l\'uno)');
        return '💣 ' + parti.join(' · ') + '.';
    }

    // Etichetta del terreno di un bersaglio: '⛰ chiuso' / '≈ aperto'.
    function terrainTag(key) {
        if (!key || typeof Terrain === 'undefined' || !Terrain.exists(key)) return '';
        return Terrain.icon(key) + ' ' + key;
    }

    function shorten(msg) {
        if (!msg) return msg;
        return msg.length > 34 ? msg.slice(0, 32) + '…' : msg;
    }

    // ---------- conquista: come occupare la provincia appena presa ----------
    // Passo obbligato dopo una vittoria: finché è aperto game-actions rifiuta
    // qualsiasi altra azione, quindi qui non serve disabilitare nient'altro.

    // La ripartizione compare SEMPRE in due posti (regola dell'utente): la modale
    // centrale E questa scheda nella colonna di destra. La colonna però nasce
    // chiusa, quindi una presa nuova la APRE da sé (una volta per presa: se il
    // giocatore la richiude, non gliela si ributta addosso a ogni render).
    let conquestPanelFor = null;

    function revealConquestPanel() {
        if (!rightOpen()) setRightOpen(true);
        const box = $('bp-conquest');
        if (box && box.style.display !== 'none') {
            requestAnimationFrame(() => box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
        }
    }

    function renderConquest(player) {
        const box = $('bp-conquest');
        const c = GA().conquestPending(player);
        if (!c) { box.style.display = 'none'; conquestPanelFor = null; return; }

        box.style.display = 'block';
        const key = c.fromId + '>' + c.toId + '@' + R.turn();
        if (conquestPanelFor !== key && isPlaying(player)) {
            conquestPanelFor = key;
            revealConquestPanel();
        }
        const sq = conquestSquads(c);
        box.innerHTML = `
            <div class="bc-head">⚑ ${c.toLabel} è tua — quanti restano a occuparla?</div>
            <div class="bc-route">${c.superstiti} superstiti dell'assalto partito da ${c.fromLabel}</div>
            <div class="bc-split">
                <div class="bc-cell win"><span class="n" id="bc-occup">0</span><span class="l">occupano ${c.toLabel}</span></div>
                <div class="bc-cell back"><span class="n" id="bc-back">0</span><span class="l">rientrano in ${c.fromLabel}</span></div>
            </div>
            ${conquestControlsHtml(c, sq)}
            <div class="bc-note">Almeno 1 deve restare, se no la provincia resta sguarnita.</div>
            <button type="button" class="bp-act bc-go"><span class="bp-act-name">Conferma l'occupazione</span></button>`;

        const leggi = wireConquestControls(box, c, sq, (txtOcc, txtBack) => {
            setText('bc-occup', txtOcc);
            setText('bc-back', txtBack);
        });
        box.querySelector('.bc-go').addEventListener('click',
            () => run(GA().resolveConquest(player, leggi())));
    }

    // FANTI, CAVALIERI E CANNONI NELLA PRESA (regola dell'utente): sono reparti
    // distinti, quindi si sceglie PER REPARTO quanti occupano la provincia presa;
    // chi non occupa rientra in quella di partenza. Senza reparti speciali resta
    // il cursore unico di sempre. Lo usano il pannello e la modale centrale.
    function conquestSquads(c) {
        const presa = R.engine.path(c.toId);
        const C = presa ? Math.min(R.engine.cav(presa), c.superstiti) : 0;
        const K = presa ? Math.min(R.engine.cann(presa), c.superstiti - C) : 0;
        return { F: c.superstiti - C - K, C, K };
    }
    function conquestControlsHtml(c, sq) {
        if (!sq.C && !sq.K) {
            return '<input type="range" class="cq-r" data-r="f" min="1" max="' + c.superstiti +
                '" value="' + c.superstiti + '">';
        }
        const riga = (r, lbl, max) => '<div class="cq-row"><span class="cq-lbl">' + lbl + '</span>' +
            '<input type="range" class="cq-r" data-r="' + r + '" min="0" max="' + max + '" value="' + max + '">' +
            '<span class="cq-v" data-v="' + r + '"></span></div>';
        return (sq.F ? riga('f', '🗡 Fanti', sq.F) : '') +
            (sq.C ? riga('c', '🐎 Cavalieri', sq.C) : '') +
            (sq.K ? riga('k', '💣 Cannoni', sq.K) : '');
    }
    // Collega i cursori; `onSync(occupano, rientrano)` riceve i due testi. Restituisce
    // la funzione che legge l'ordine per resolveConquest (numero, o {n, cav, cann}).
    function wireConquestControls(root, c, sq, onSync) {
        const rf = root.querySelector('.cq-r[data-r="f"]'), rc = root.querySelector('.cq-r[data-r="c"]'),
            rk = root.querySelector('.cq-r[data-r="k"]');
        const val = (r) => r ? (parseInt(r.value, 10) || 0) : 0;
        const multi = !!(sq.C || sq.K);
        const sync = (src) => {
            let f = val(rf), k = val(rc), q = val(rk);
            // Almeno uno resta: si rialza il cursore appena toccato (o il primo disponibile).
            if (f + k + q < 1) {
                if (src === rk && rk) { q = 1; rk.value = '1'; }
                else if ((src === rc || !rf) && rc) { k = 1; rc.value = '1'; }
                else if (rf) { f = 1; rf.value = '1'; }
                else { q = 1; rk.value = '1'; }
            }
            if (!multi) { onSync(String(f), String(c.superstiti - f)); return; }
            root.querySelectorAll('.cq-v').forEach(el => {
                const r = el.dataset.v;
                el.textContent = r === 'f' ? f + '/' + sq.F : r === 'c' ? k + '/' + sq.C : q + '/' + sq.K;
            });
            const desc = (fa, ca, qa) => (fa + ca + qa) +
                ((ca || qa) ? ' (' + [ca ? ca + '🐎' : '', qa ? qa + '💣' : ''].filter(Boolean).join(' ') + ')' : '');
            onSync(desc(f, k, q), desc(sq.F - f, sq.C - k, sq.K - q));
        };
        if (rf) rf.addEventListener('input', () => sync(rf));
        if (rc) rc.addEventListener('input', () => sync(rc));
        if (rk) rk.addEventListener('input', () => sync(rk));
        sync();
        return () => {
            const f = val(rf), k = val(rc), q = val(rk);
            if (!multi) return Math.max(1, f);
            const out = { n: Math.max(1, f + k + q) };
            if (sq.C) out.cav = k;
            if (sq.K) out.cann = q;
            return out;
        };
    }

    // ---------- avviso di conquista sulla MAPPA (richiesta dell'utente) ----------
    // Vinta una battaglia con più superstiti, la ripartizione (quanti occupano,
    // quanti rientrano) va decisa. La sezione nel pannello destro resta come
    // ripiego, ma l'avviso salta fuori CENTRALE sopra la mappa: si decide lì,
    // senza andare a cercare la sezione.
    //
    // IL POP-UP DEVE USCIRE SEMPRE DOPO UN ATTACCO VINTO (regola dell'utente): la
    // scelta di quante truppe lasciare NON deve poter sfuggire — se non compare, il
    // giocatore spreca lo spostamento di fine turno e può perdere obiettivi. Perciò
    // la logica NON tiene più un flag "già mostrata una volta" (che, se il timer
    // moriva mentre la scena o una pergamena era a schermo, lasciava la presa senza
    // modale e risolta d'ufficio a fine turno — bug segnalato). Ora si pilota SOLO
    // dal vivo: finché `conquestPending` esiste e non è stata RIMANDATA a mano con
    // "Decido dopo", il ciclo continua a riprovare a ogni render finché lo schermo
    // non si libera e la apre. Non esiste più uno stato in cui la presa resta senza
    // modale senza che il giocatore l'abbia esplicitamente chiusa.
    let conquestSeen = null;       // la presa vista al render precedente (vedi sotto)
    let conquestDismissed = null;  // la presa che il giocatore ha RIMANDATO ("Decido dopo")

    function ensureConquestModal(player) {
        const c = GA().conquestPending(player);
        if (!c) { conquestSeen = null; return; }
        if (!isPlaying(player)) return;
        // La ripartizione la decide il giocatore vero, non un admin che sbircia il
        // suo turno: su un regno preso da altri la modale non si apre qui.
        if (!ownsBoard(player)) return;
        const key = c.fromId + '>' + c.toId + '@' + R.turn();
        if (key === conquestDismissed) return;               // rimandata a mano
        if (document.getElementById('ui-conquest')) return;  // già aperta
        const retry = (ms) => {
            clearTimeout(ensureConquestModal._t);
            ensureConquestModal._t = setTimeout(() => ensureConquestModal(currentPlayer()), ms);
        };
        // Una modale/pergamena per volta: se qualcosa è già a schermo, si RIPROVA
        // (il ciclo non muore mai: si riprogramma sempre finché lo schermo è
        // occupato).
        if (document.getElementById('ui-foundation') || document.getElementById('ui-confirm')) {
            retry(300);
            return;
        }
        // Una presa APPENA comparsa non apre mai la modale al primo colpo:
        // `attack()` salva e ridisegna la plancia PRIMA di restituire il
        // risultato, quindi in quel render la scena della battaglia non è ancora
        // partita e chiedere "è in corso?" direbbe di no — la modale piomberebbe
        // sul colpo. Si lascia passare un battito e si ricontrolla: a quel punto
        // playBattleFx è partita e si aspetta che finisca.
        if (conquestSeen !== key) {
            conquestSeen = key;
            retry(120);
            return;
        }
        // Non coprire la scena della battaglia: la si lascia finire — e si aspetta
        // anche il respiro dopo (battleFxBusy in app.js tiene conto di entrambi).
        const inCorso = R.battleFxBusy ? R.battleFxBusy() : !!document.querySelector('svg.battle-focus');
        if (inCorso) {
            retry(300);
            return;
        }
        openConquestModal(player, c);
    }

    // Rete di sicurezza dal ciclo di render (chiamata in coda a render()).
    function showConquestPrompt(player) { ensureConquestModal(player); }

    // Canale principale, dal RISULTATO dell'attacco (chiamato da run()): appena la
    // scena della battaglia e le eventuali pergamene si liberano, apre la
    // ripartizione. Condivide lo stesso timer di ensureConquestModal, quindi i due
    // canali non si accavallano. Legge sempre `conquestPending` dal vivo: se la
    // presa è già risolta o sparita, non fa nulla.
    function armConquestPrompt(result) {
        const delay = (result && result.battle && R.battleFxMs) ? R.battleFxMs() + 300 : 60;
        clearTimeout(ensureConquestModal._t);
        ensureConquestModal._t = setTimeout(() => ensureConquestModal(currentPlayer()), delay);
    }

    function openConquestModal(player, c) {
        const old = document.getElementById('ui-conquest');
        if (old) old.remove();
        const key = c.fromId + '>' + c.toId + '@' + R.turn();

        const sq = conquestSquads(c);
        const wrap = document.createElement('div');
        wrap.id = 'ui-conquest';
        wrap.innerHTML =
            '<div class="uc-card">' +
            '<div class="bc-head">⚑ ' + c.toLabel + ' è tua — quanti restano a occuparla?</div>' +
            '<div class="bc-route">' + c.superstiti + ' superstiti dell\'assalto partito da ' + c.fromLabel + '</div>' +
            '<div class="bc-split">' +
                '<div class="bc-cell win"><span class="n" id="uq-occup">0</span><span class="l">occupano ' + c.toLabel + '</span></div>' +
                '<div class="bc-cell back"><span class="n" id="uq-back">0</span><span class="l">rientrano in ' + c.fromLabel + '</span></div>' +
            '</div>' +
            conquestControlsHtml(c, sq) +
            '<div class="bc-note">Almeno 1 resta a occuparla, se no la provincia torna sguarnita.</div>' +
            '<div class="uc-actions">' +
                '<button type="button" class="uc-no uq-later">Decido dopo</button>' +
                '<button type="button" class="uc-yes uq-go">Conferma</button>' +
            '</div></div>';

        const leggi = wireConquestControls(wrap, c, sq, (txtOcc, txtBack) => {
            wrap.querySelector('#uq-occup').textContent = txtOcc;
            wrap.querySelector('#uq-back').textContent = txtBack;
        });

        // Chiudere senza confermare è "Decido dopo": si segna la presa come
        // RIMANDATA, così il pop-up non ripiomba a ogni render — ma resta il
        // pannello #bp-conquest a farla concludere. Solo una chiusura DELIBERATA
        // (bottone o Esc) sopprime il pop-up; un timer morto non può più farlo.
        const close = () => {
            conquestDismissed = key;
            document.removeEventListener('keydown', onKey);
            wrap.remove();
            revealConquestPanel();   // rimandata, ma la scheda a destra resta lì in vista
        };
        function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(); } }
        wrap.querySelector('.uq-later').addEventListener('click', close);
        wrap.querySelector('.uq-go').addEventListener('click', () => {
            document.removeEventListener('keydown', onKey);
            wrap.remove();
            run(GA().resolveConquest(player, leggi()));
        });
        // NIENTE chiusura al clic-fuori (a differenza delle altre modali): la
        // ripartizione è una decisione obbligata; cliccare la mappa non la chiude.
        // Si esce solo con un bottone o Esc (che vale "Decido dopo").
        document.addEventListener('keydown', onKey);
        document.body.appendChild(wrap);
        wrap.querySelector('.uq-go').focus();
    }

    // ---------- capitale nemica presa: promuovila o lasciala Città ----------
    // Compare quando si conquista una Capitale nemica avendone già una propria.
    // Di default la presa è già una Città (lo stato è consistente): qui si offre
    // la promozione a Capitale ufficiale, che declassa la vecchia sede a Città.
    // Non blocca il turno; si azzera alla scelta o d'ufficio a fine turno.
    function renderCapitalChoice(player) {
        const box = $('bp-capital-choice');
        const c = player && player.capitalePresa;
        const to = c ? R.engine.path(c.toId) : null;
        if (!to) { box.style.display = 'none'; return; }

        const cap = R.getCapitalPathFor(player);
        box.style.display = 'block';
        box.innerHTML = `
            <div class="bc-head">👑 Hai preso la Capitale di ${R.provinceLabel(to)}</div>
            <div class="bc-route">Renderla la Capitale ufficiale${cap ? ' declasserebbe ' + R.provinceLabel(cap) + ' a Città' : ''}. Nessun costo.</div>
            <div class="bp-act-row">
                <button type="button" class="bp-act cap-promote"><span class="bp-act-name">👑 Rendi Capitale ufficiale</span></button>
                <button type="button" class="bp-act cap-keep"><span class="bp-act-name">🏰 Lasciala Città</span></button>
            </div>`;
        box.querySelector('.cap-promote').addEventListener('click',
            () => run(GA().resolveCapital(player, true)));
        box.querySelector('.cap-keep').addEventListener('click',
            () => run(GA().resolveCapital(player, false)));
    }

    // ---------- spostamento di fine turno (uno solo) ----------

    function renderMove(player) {
        const box = $('bp-move');
        box.innerHTML = '';
        if (!isPlaying(player)) {
            box.innerHTML = '<div class="bp-empty-hint">Non è il tuo turno.</div>';
            return;
        }
        const _rimMove = player.spostamentiRimasti || 0;
        if (_rimMove <= 0) {
            const _cicloRm = Math.floor((R.turn() - 1) / 10);
            const _msgDone = player.tipoSpostamento === 'B'
                ? 'Hai usato lo spostamento unico del turno. Puoi chiudere il turno.'
                : (_cicloRm >= 2
                    ? 'Tutti e 3 gli spostamenti usati. Puoi chiudere il turno.'
                    : 'Spostamento usato. Puoi chiudere il turno.');
            box.innerHTML = '<div class="bp-empty-hint">' + _msgDone + '</div>';
            return;
        }

        // Primo clic: la partenza. Finché non è scelta il pannello non racconta
        // nessuna provincia — quella selezionata è l'eredità della fase
        // precedente e non c'entra più (vedi moveOriginPath).
        const path = moveOriginPath(player);
        if (!path) {
            const quante = GA().moveOrigins(player).length;
            box.innerHTML = '<div class="bp-empty-hint">' + (quante
                ? 'Due clic: prima la provincia <b>da cui</b> partono i soldati, poi quella ' +
                  '<b>dove</b> arrivano. Sulla mappa sono accese le ' + quante +
                  ' province da cui puoi muovere: cliccane una.'
                : 'Nessuna provincia ha soldati da mandare a una tua confinante: uno resta ' +
                  'sempre a presidiare. Puoi chiudere il turno.') + '</div>';
            return;
        }

        const available = R.countPiece(path, 'soldato');
        const mobili = spareOf(path);

        const tutte = GA().moveTargets(player, path.id);
        if (!tutte.length) {
            box.innerHTML = '<div class="bp-empty-hint">Da ' + R.provinceLabel(path) +
                ' non confina nessun\'altra tua provincia, e nessuna nave ancorata qui raggiunge una tua costa.</div>';
            return;
        }
        const targets = moveChoices(player, path);

        const _hintExtra = Math.floor((R.turn() - 1) / 10) >= 2 && player.tipoSpostamento !== 'A'
            ? ' In alternativa puoi usare lo <b>spostamento a catena ⛓</b> (un\'armata su qualsiasi tua provincia collegata).'
            : '';
        box.insertAdjacentHTML('beforeend',
            '<div class="bp-hint map-hint">Parti da <b>' + R.provinceLabel(path) + '</b>: se ne muovono <b>' +
            mobili + '</b> su ' + available + '. Le province dove possono arrivare sono ' +
            '<b>accese sulla mappa</b>: cliccane una e decidi lì quanti partono' +
            (R.countPiece(path, 'generale') > 0 ? ', e se parte anche il <b>🎖 Generale</b>' : '') + '.' + _hintExtra + '</div>');

        // ---- CON CHE COSA SI PARTE (regola dell'utente, come per l'attacco) ----
        // Via terra i confinanti; con una nave quel che quella nave raggiunge,
        // confinanti comprese: lo scafo viaggia con gli uomini e resta ancorato
        // all'arrivo, ed è così che una nave si sposta. Chi non ha scafi qui non
        // vede nemmeno la riga.
        const flotta = [];
        R.engine.ships(path).forEach(h => {
            const e = flotta.find(x => x.tipo === h.tipo);
            if (e) e.n++; else flotta.push({ tipo: h.tipo, n: 1 });
        });
        if (flotta.length) {
            const row = document.createElement('div');
            row.className = 'bp-vessels';
            const pick = (tipo, testo, sub) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'bp-vessel' + (moveVessel === tipo ? ' on' : '');
                b.innerHTML = '<span class="bv-name">' + testo + '</span>' +
                    '<span class="bv-sub">' + sub + '</span>';
                b.addEventListener('click', () => {
                    moveVessel = tipo; moveVesselAuto = false;
                    closeOrder();
                    render();
                });
                row.appendChild(b);
            };
            const terra = tutte.filter(t => t.viaTerra).length;
            pick(null, '→ Via terra', terra ? 'fino a ' + mobili + ' uomini' : 'nessuna confinante tua');
            flotta.forEach(f => {
                const cap = R.engine.shipCapacity(f.tipo);
                const coste = tutte.filter(t => t.scafi.indexOf(f.tipo) >= 0).length;
                pick(f.tipo,
                    (f.tipo === 'vascello' ? '🚢 Veliero' : '⛵ Nave') + (f.n > 1 ? ' ×' + f.n : ''),
                    'porta ' + (cap * f.n) + ' uomini' + (Math.floor((R.turn() - 1) / 10) < 2 ? ''
                        : player.tipoSpostamento === 'A' ? ', ora max 5'
                        : ' (oltre 5 è l\'unico spostamento)') + ' · ' + coste + (coste === 1 ? ' costa' : ' coste') + ' · resta all\'arrivo');
            });
            box.appendChild(row);
        }

        // Cambiare partenza dev'essere un gesto, non un rompicapo: sulla mappa
        // basta ricliccare la provincia di partenza, ma quella è una scorciatoia
        // che nessuno indovina — qui c'è scritta.
        box.appendChild(actionButton('↩ Cambia partenza', 'scegli un\'altra provincia', null, () => {
            moveArmed = false;
            moveVessel = null;
            closeOrder();
            render();
        }));

        if (!targets.length) {
            box.insertAdjacentHTML('beforeend', '<div class="bp-empty-hint">' + (moveVessel
                ? 'Questa nave non raggiunge nessuna tua costa (né di un alleato) da qui.'
                : 'Nessuna tua provincia confina via terra: scegli la nave qui sopra.') + '</div>');
            return;
        }

        // Come per l'attacco, l'elenco resta la strada lunga: un regno grande ha
        // decine di destinazioni e la lista le scorrerebbe tutte. Serve soprattutto
        // ai rinforzi via nave, che sulla mappa possono cadere dall'altra parte.
        const fold = document.createElement('details');
        fold.className = 'bp-fold';
        fold.innerHTML = '<summary>Tutte le destinazioni <span class="bp-fold-hint">' +
            targets.length + (moveVessel ? ' coste a portata della nave' : ' destinazioni via terra') +
            '</span></summary>';
        const body = document.createElement('div');
        body.className = 'bp-fold-body';
        fold.appendChild(body);
        box.appendChild(fold);

        const pick = squadInputs(path, mobili, undefined, GA().cannonsFree ? GA().cannonsFree(player, path.id) : undefined);
        const row = pick.el;
        if (pick.input) pick.input.title = 'Soldati da spostare (ne resta almeno 1)';
        row.insertAdjacentHTML('beforeend', '<span class="bp-act-cost">di ' + mobili + '</span>');
        body.appendChild(row);
        // Il Generale, se è qui: una spunta accanto agli uomini.
        let genBox = null;
        if (R.countPiece(path, 'generale') > 0) {
            const w = document.createElement('label');
            w.className = 'bp-squad bp-gen';
            w.innerHTML = '<input type="checkbox"><span>🎖 Porta anche il Generale</span>';
            genBox = w.querySelector('input');
            genBox.disabled = !GA().generalCanMove(player, path.id);
            body.appendChild(w);
        }

        targets.forEach(t => {
            // Via nave il carico è un secondo tetto oltre al presidio (§9.2).
            const tetto = orderMax('sposta', path, t);
            const nota = t.troops + ' già lì' + (t.alleato ? ' · 🛡 ' + (t.owner || 'alleato') : '') +
                (t.viaMare ? ' · ⚓ via nave, max ' + tetto : '') +
                (t.viaCatena ? ' · ⛓ catena' : '');
            const ico = t.viaMare ? '⚓ ' : t.viaCatena ? '⛓ ' : t.alleato ? '🛡 ' : '→ ';
            // Meta-fronte alleata lontana (soloCorpo): niente rinforzo-che-fonde a
            // distanza, si offre solo il corpo di spedizione qui sotto.
            if (!t.soloCorpo) {
                body.appendChild(actionButton(ico + t.label, nota, null, () => {
                    const gen = !!(genBox && genBox.checked);
                    const no = gen ? generalBlock(player, path, t) : '';
                    if (no) { showNotice('Il Generale non può andare a ' + t.label + ': ' + no + '.', false); return; }
                    const s = pick.fit(orderMax('sposta', path, t, gen));
                    askMove(player, path, t, s.n, null, s.cav, s.cann, gen);
                }));
            }
            // CORPO DI SPEDIZIONE (§Diplomazia): se la meta è una provincia alleata
            // su un FRONTE che l'alleato ti ha aperto (mostra fronte), puoi inviare
            // un corpo che RESTA tuo invece del rinforzo-che-fonde. Solo via terra.
            if (t.alleato && !t.viaMare && GA().canSendCorpsTo(player, t.id)) {
                body.appendChild(actionButton('⚔ Corpo di spedizione a ' + t.label,
                    'resta tuo, lo comandi tu al fronte', null, () => {
                        const s = pick.fit(tetto);
                        askSendCorps(player, path, t, s.n, s.cav, s.cann);
                    }));
            }
        });
    }

    // ---------- commerci (§7) ----------
    // Tre cose in una sezione, usabili in tutto il proprio turno: lo scambio con
    // l'estero (banca 2:1), l'invio di proposte agli altri regni e le carovane
    // arrivate. Le regole e le mutazioni stanno in game-rules/game-actions: qui
    // si disegna e si raccolgono i clic.

    const RES = () => GR().RES;
    const GOLD = 'monete';
    function resName(k) { return (GR().RES_LABEL && GR().RES_LABEL[k]) || k; }
    function goodName(k) { return k === GOLD ? 'Oro' : resName(k); }

    // <select> di risorse, con la scelta corrente preselezionata. La banca (2:1)
    // scambia solo risorse, quindi qui NON compare l'oro.
    function resSelect(current, onChange) {
        const sel = document.createElement('select');
        sel.className = 'bp-trade-sel';
        RES().forEach(k => {
            const o = document.createElement('option');
            o.value = k; o.textContent = resName(k);
            if (k === current) o.selected = true;
            sel.appendChild(o);
        });
        sel.addEventListener('change', () => onChange(sel.value));
        return sel;
    }

    // Come resSelect, ma con l'ORO in coda: nelle proposte fra regni una merce
    // può essere una risorsa o oro (oro→risorse, risorse→oro).
    function goodSelect(current, onChange) {
        const sel = document.createElement('select');
        sel.className = 'bp-trade-sel';
        RES().concat([GOLD]).forEach(k => {
            const o = document.createElement('option');
            o.value = k; o.textContent = goodName(k);
            if (k === current) o.selected = true;
            sel.appendChild(o);
        });
        sel.addEventListener('change', () => onChange(sel.value));
        return sel;
    }

    function qtyInput(value, max, onChange) {
        const inp = document.createElement('input');
        inp.type = 'number'; inp.min = '1'; inp.className = 'bp-trade-qty';
        if (max) inp.max = String(max);
        inp.value = String(value);
        inp.addEventListener('input', () => onChange(parseInt(inp.value, 10) || 0));
        return inp;
    }

    // Campo quantità che conosce la merce: l'oro va a passi di 100 e ha il suo
    // tetto, le risorse a passi di 1. Così il numero mostrato è già valido.
    function goodQty(tipo, value, onChange) {
        const gold = tipo === GOLD;
        const step = gold ? GR().GOLD_UNIT : 1;
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.className = 'bp-trade-qty';
        inp.min = String(step);
        inp.step = String(step);
        inp.max = String(gold ? GR().TRADE_MAX_GOLD : GR().TRADE_MAX_UNITS);
        inp.value = String(value);
        inp.addEventListener('input', () => onChange(parseInt(inp.value, 10) || 0));
        return inp;
    }

    // Un'altra merce, diversa da quella data: serve a non ritrovarsi "oro per oro"
    // o "pietra per pietra" quando si cambia un lato della proposta.
    function altGood(tipo) { return tipo === GOLD ? RES()[0] : (RES().find(k => k !== tipo) || GOLD); }

    // Cambia il TIPO di un lato della proposta e rimette una quantità sensata per
    // quel tipo (oro→100, risorsa→un piccolo default), evitando i due lati uguali.
    function setLegType(leg, tipo) {
        if (leg === 'offro') { tradeUI.offroT = tipo; tradeUI.offroN = tipo === GOLD ? GR().GOLD_UNIT : 3; }
        else { tradeUI.chiedoT = tipo; tradeUI.chiedoN = tipo === GOLD ? GR().GOLD_UNIT : 2; }
        if (tradeUI.offroT === tradeUI.chiedoT) {
            if (leg === 'offro') tradeUI.chiedoT = altGood(tipo);
            else tradeUI.offroT = altGood(tipo);
        }
    }

    // ---------- spie (§9.3) ----------
    // Si comprano OCCHI: 300 monete, 3 turni, una provincia lontana e le sue
    // limitrofe viste in nebbia leggera — le bandiere, non le guarnigioni.
    // Due scelte da tenere ferme:
    //  1. Il bersaglio si sceglie SULLA MAPPA, come l'attacco e lo spostamento
    //     (regola dell'utente). Il bottone qui non manda nessuno: accende le
    //     province dove la spia può arrivare, e il clic sulla mappa chiude
    //     l'affare. Un elenco di cento nomi di terre mai viste non si legge.
    //  2. Qui NON si scrive chi governa i bersagli: è quello che la spia va a
    //     comprare (per questo `GA().spyTargets` non lo restituisce nemmeno).
    //     Delle spie già partite invece si dice eccome — è il loro rapporto.

    let spyPicking = false;      // sto scegliendo dove mandarla?
    let spyChoices = [];         // bersagli di QUESTO render (li usa anche la mappa)

    function renderSpies(player) {
        const box = $('bp-spies');
        if (!box) return;
        const S = window.Spies;
        if (!S) { box.innerHTML = '<div class="bp-empty-hint">Spie non disponibili.</div>'; return; }

        const turno = R.turn();
        const attive = S.active(player.spie, turno);
        const myTurn = inPhase(player, 'costruisci');
        box.innerHTML = '';

        // --- il rapporto: dove sono i nostri uomini e cosa hanno visto ---
        if (attive.length) {
            const list = document.createElement('div');
            list.className = 'bp-spy-list';
            attive.forEach(s => {
                const path = R.engine.path(s.prov);
                const resta = S.remaining(s, turno);
                const owner = path ? R.engine.owner(path) : null;
                const row = document.createElement('div');
                row.className = 'bp-spy-row';
                row.innerHTML = '<span class="bp-spy-ico">🕵</span>' +
                    '<span class="bp-spy-name"></span>' +
                    '<span class="bp-spy-owner"></span>' +
                    '<span class="bp-spy-left">' + resta + (resta === 1 ? ' turno' : ' turni') + '</span>';
                row.querySelector('.bp-spy-name').textContent = path ? R.provinceLabel(path) : s.prov;
                row.querySelector('.bp-spy-owner').textContent = owner || 'terra di nessuno';
                list.appendChild(row);
            });
            box.appendChild(list);
        }

        // --- mandarne un'altra ---
        const costo = GR().COSTS.spia;
        let why = null;
        if (!myTurn) why = 'Solo nel tuo turno, in fase costruzioni.';
        else if (attive.length >= S.MAX) why = 'Ne hai già ' + S.MAX + ' in perlustrazione.';
        else {
            const afford = GR().canAfford(player, costo, 0);
            if (!afford.ok) why = GR().missingText(afford.missing);
        }

        if (spyPicking) {
            box.appendChild(actionButton('✕ Lascia stare', null, null,
                () => { spyPicking = false; render(); }));
            box.insertAdjacentHTML('beforeend',
                '<div class="bp-hint map-hint">Le province dove la spia può arrivare sono ' +
                '<b>accese sulla mappa</b> (' + spyChoices.length + '): cliccane una. ' +
                'Sono quelle che non vedi già, entro ' + S.RAGGIO + ' confini dal tuo territorio.</div>');
            if (!spyChoices.length) {
                box.insertAdjacentHTML('beforeend',
                    '<div class="bp-empty-hint">Nessuna meta: da qui non si esce dalla propria vista ' +
                    'in ' + S.RAGGIO + ' confini. Conquista o naviga più lontano, poi riprova.</div>');
            }
        } else {
            box.appendChild(actionButton('🕵 Manda una spia', GR().formatCost(costo),
                why ? shorten(why) : null, () => { spyPicking = true; render(); }));
        }

        box.insertAdjacentHTML('beforeend',
            '<div class="bp-empty-hint">' + S.DURATA + ' turni di perlustrazione, al massimo ' +
            S.MAX + ' insieme. Vedrai di chi sono la provincia e le sue limitrofe, ' +
            'mai quante truppe ci stanno.</div>');
    }

    // La conferma è una sola, come per l'attacco: chi arriva dalla mappa e chi
    // dal pannello deve leggere le stesse parole. Di chi sia la provincia non si
    // dice: si sta pagando per saperlo.
    function askSpy(player, t) {
        const S = window.Spies;
        R.confirm({
            title: 'Mandare una spia a ' + t.label + '?',
            text: GR().formatCost(GR().COSTS.spia) + '. Dista ' + t.dist +
                (t.dist === 1 ? ' confine' : ' confini') + ' dal tuo territorio. Per ' + S.DURATA +
                ' turni vedrai di chi sono ' + t.label + ' e le province che la circondano — ' +
                'le bandiere, non le guarnigioni.',
            ok: '🕵 Manda la spia'
        }, () => { spyPicking = false; run(GA().sendSpy(player, t.id)); });
    }

    // Anima una carovana quando parte una proposta o si chiude uno scambio
    // (richiesta dell'utente). Il commercio è regno↔regno, senza una provincia
    // sua: si parte dal Mercato del mittente e si punta alla Capitale del
    // destinatario (o alla sua prima provincia). La nebbia la gestisce app.js.
    function tradeAnchor(player, preferMarket) {
        if (!player) return null;
        if (preferMarket) { const m = GA().marketPath(player); if (m) return m.id; }
        const cap = R.getCapitalPathFor(player);
        if (cap) return cap.id;
        const owned = R.ownedPaths(player.name);
        return owned.length ? owned[0].id : null;
    }

    function tradeCaravan(fromPlayer, toPlayer, opts) {
        if (!R.playTradeFx) return;
        const fromId = tradeAnchor(fromPlayer, true);
        const toId = tradeAnchor(toPlayer, false);
        if (fromId && toId && fromId !== toId) R.playTradeFx(fromId, toId, opts);
    }

    // La bestia da soma dipende dalla regione della meta: mulo in Europa,
    // cammello in Africa e Oriente (richiesta dell'utente). La regione la sa il
    // gioco (isEuropeProvince); il giocatore vede solo l'animale e la direzione,
    // mai la provincia d'arrivo.
    function tradeBeast(provId) {
        return (R.isEuropeProvince && R.isEuropeProvince(provId)) ? '🫏' : '🐫';
    }

    // ============================================================
    // IL FOGLIO ⚖ MERCATO (richiesta dell'utente, 2026-12-24)
    //
    // Prima il QUADRO, poi i banchi: in alto quanto rende il regno a ogni turno
    // e da dove viene ogni unità; a sinistra la mappa con risorse, città,
    // carovane e rotte navali; a destra i banchi, uno per linguetta. I conti
    // stanno in GameActions.productionForecast, il disegno in js/sheet-map.js.
    // ============================================================

    // Il pallino rosso sui pulsanti del dock: quante cose aspettano una TUA
    // risposta. È l'unica ragione per cui un foglio chiuso deve chiamarti —
    // senza questo, chiudere i pannelli vorrebbe dire perdersi le proposte.
    function syncDockBadges(player) {
        const set = (id, n) => {
            const el = $(id);
            if (!el) return;
            el.textContent = n;
            el.style.display = n ? '' : 'none';
        };
        set('dock-badge-diplomazia', player ? (GA().pactInbox(player) || []).length : 0);
        set('dock-badge-mercato', player
            ? (GA().tradeInbox(player) || []).length + (GA().routeInbox(player) || []).length : 0);
    }

    function escHTML(t) {
        return String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    }
    function resIcon(k) {
        return '<svg class="res-ico" viewBox="0 0 100 100" aria-hidden="true"><use href="#res-' + k + '"></use></svg>';
    }

    // Le linguette di un foglio: [[id, nome, quante cose aspettano risposta]].
    function sheetTabs(host, voci, attiva, onPick) {
        host.innerHTML = '';
        host.setAttribute('role', 'tablist');
        voci.forEach(([id, nome, n]) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'sm-tab' + (id === attiva ? ' on' : '');
            b.setAttribute('role', 'tab');
            b.setAttribute('aria-selected', id === attiva ? 'true' : 'false');
            b.textContent = nome;
            if (n) b.insertAdjacentHTML('beforeend', ' <span class="bp-trade-badge">' + n + '</span>');
            // Una linguetta nuova si legge dall'inizio.
            b.addEventListener('click', () => { onPick(id); if (host.parentNode) host.parentNode.scrollTop = 0; });
            host.appendChild(b);
        });
    }

    // ---------- pezzi comuni alle due mappe ----------
    const SM_COL = { ignota: '#9a958a', neutra: '#e9e0c9' };
    const mapPaths = () => R.engine.allPaths();
    function mixColor(a, b, q) {        // q = quanto pesa `b`
        const x = warRgb(a), y = warRgb(b);
        return 'rgb(' + x.map((v, i) => Math.round(v * (1 - q) + y[i] * q)).join(',') + ')';
    }
    function mapCenter(id) {
        const p = R.engine.path(id);
        return p ? (MapAnchors.landAnchor(p) || R.engine.provinceCenter(p)) : null;
    }
    function lineThrough(ids) {
        const pts = ids.map(mapCenter).filter(Boolean);
        return pts.length > 1 ? 'M' + pts.map(c => c.x.toFixed(1) + ',' + c.y.toFixed(1)).join('L') : null;
    }
    // Etichetta con le merci: [{ res, txt, cls }], disegnata attorno a (0,0).
    const PILL = 46;        // larghezza di una merce nell'etichetta
    function goodsPill(voci, bordo) {
        const L = PILL, w = voci.length * L + 8;
        return '<rect class="pill" x="' + -w / 2 + '" y="-12" width="' + w + '" height="24" rx="12"' +
            (bordo ? ' style="stroke:' + bordo + '"' : '') + '/>' + voci.map((v, i) => {
            const x = -w / 2 + 6 + i * L;
            return '<text class="' + v.cls + '" x="' + (x + 11) + '" y="4.5">' + v.txt + '</text>' +
                '<use href="#res-' + v.res + '" x="' + (x + 24) + '" y="-9" width="18" height="18"/>';
        }).join('');
    }
    // Il telaio di una mappa: bottoni sopra, carta, legenda sotto. Si monta una volta.
    function mapFrame(host, onPick) {
        if (host._sm) return host._sm;
        const bar = document.createElement('div'); bar.className = 'sm-bar';
        const key = document.createElement('div'); key.className = 'sm-key';
        const map = SheetMap.create({ paths: mapPaths, onPick });
        host.appendChild(bar); host.appendChild(map.box); host.appendChild(key);
        return (host._sm = { map, bar, key });
    }
    function mapChip(bar, testo, on, titolo, onClick) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'sm-chip' + (on ? ' on' : ''); b.textContent = testo; b.title = titolo;
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.addEventListener('click', onClick);
        bar.appendChild(b);
    }

    const marketUI = { tab: 'banco', vista: 'regno', strati: { risorse: true, carovane: true, mare: true } };

    function renderMarketPulse(player) {
        if (openSheet !== 'mercato' || !$('bp-market-strip')) return;
        const f = GA().productionForecast(player);
        renderMarketStrip(player, f);
        renderMarketCities(player, f);
        renderMarketMap(player, f);
    }

    // --- 1. quanto rende il regno ---
    function renderMarketStrip(player, f) {
        const box = $('bp-market-strip');
        const st = GA().stockForecast(player, f);
        const it = n => n.toLocaleString('it-IT');
        // In grande quel che c'è adesso, in alto quanto entra o esce.
        const tessera = (ico, nome, ho, tetto, tot, voci, cls, barra, title) =>
            '<div class="sm-tile stock' + (cls || '') + '" title="' + (title || '') + '"><div class="sm-tile-top">' + ico + '<span class="sm-tile-n">' + nome + '</span>' +
            '<span class="sm-tile-gain"><b>' + (tot ? signed(tot) : '±0') + '</b><i> a turno</i></span></div>' +
            '<div class="sm-stock"><span class="sm-ho"><b>' + it(ho) + '</b>' + (tetto != null ? '<i>/' + tetto + '</i>' : '') + '</span></div>' + (barra || '') +
            '<div class="sm-tile-src">' + (voci.filter(v => v[1]).map(v => '<span>' + v[0] + ' <b>' + signed(v[1]) + '</b></span>').join('') ||
                '<span class="no">nessuna fonte</span>') + '</div></div>';
        box.innerHTML = tessera('<span class="sm-coin">🪙</span>', 'Monete', player.monete || 0, null, f.monete.totale,
            [['tasse', f.monete.tasse], ['politica', f.monete.politica], ['carovane', f.monete.rotte]]) +
            RES().map(k => {
                const r = f.risorse[k], s = st.risorse[k], netto = s.arriva - s.paga;
                return tessera(resIcon(k), resName(k), s.ho, st.cap, netto,
                    [['province', r.province], ['città', r.citta], ['popolarità ' + f.livelloPop + '/5', r.popolarita], ['politica', r.politica], ['carovane', r.rotte],
                        ['mantenimento', -s.paga]],
                    (netto < 0 ? ' neg' : netto ? '' : ' zero') + (s.ho > st.cap ? ' over' : ''), stockBar(k, s, st.cap), stockTitle(k, s, st));
            }).join('');
    }

    // --- 2. le città e la loro specializzazione ---
    function renderMarketCities(player, f) {
        const box = $('bp-market-cities');
        const modello = !!f.citta;
        const lista = modello ? f.citta.list : R.ownedPaths(player.name)
            .filter(p => R.countPiece(p, 'capitale') || R.countPiece(p, 'citta'))
            .map(p => ({ id: p.id, nome: R.provinceLabel(p), capitale: !!R.countPiece(p, 'capitale') }));
        box.innerHTML = '<div class="bp-title">Le città <span class="bp-title-hint">' + (modello
            ? 'clicca una città per tassa, Fedeltà e specializzazione'
            : 'si specializzano dal quinto ciclo') + '</span></div>';
        if (!lista.length) {
            box.insertAdjacentHTML('beforeend', '<div class="bp-empty-hint">Nessuna Città: solo le Città pagano le tasse.</div>');
            return;
        }
        const righe = document.createElement('div');
        righe.className = 'sm-cities';
        lista.slice().sort((a, b) => (b.capitale ? 1 : 0) - (a.capitale ? 1 : 0)).forEach(c => {
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'sm-city';
            const oro = modello ? Math.floor((GR().TAX_INCOME[c.tassa] || 0) * (c.capitale ? 1 : Cities.taxFactor(c.fedelta.totale)))
                : GR().TAX_INCOME[player.tassazione || 'normale'];
            let spec = '';
            if (c.capitale) spec = '<span class="sm-spec off">Capitale</span>';
            else if (modello && c.resa) spec = '<span class="sm-spec">' + resIcon(c.resa.risorsa) + '+' + c.resa.qty + ' ' + resName(c.resa.risorsa) + '</span>';
            else if (modello && c.spec && c.spec.risorsa) spec = '<span class="sm-spec bad">' + resName(c.spec.risorsa) + ': ferma</span>';
            else if (modello && c.opzioni.length) spec = '<span class="sm-spec todo">scegli la risorsa</span>';
            else if (modello) spec = '<span class="sm-spec off">niente da produrre</span>';
            b.innerHTML = '<span class="sm-city-n">' + (c.capitale ? '👑 ' : '') + escHTML(c.nome) + '</span>' +
                '<span class="sm-city-oro">🪙 ' + signed(oro) + (modello ? ' · Fedeltà ' + c.fedelta.totale : '') + '</span>' + spec;
            b.disabled = !modello;
            b.addEventListener('click', () => openCityCard(player, c.id));
            righe.appendChild(b);
        });
        box.appendChild(righe);
    }
    function openCityCard(player, id) { cityModalId = id; renderCityModal(player); }

    // --- 3. la mappa ---
    function pickMarketTab(player, tab) {
        const cambia = marketUI.tab !== tab;
        marketUI.tab = tab;
        renderTrade(player);
        if (cambia) followMarketTab();
        renderMarketPulse(player);
    }
    // La mappa inquadra quel di cui parla la linguetta: la rotta per il Mare, il regno per il resto.
    function followMarketTab() {
        marketUI.vista = marketUI.tab === 'mare' ? (navalUI.rotta || navalUI.vedi || 'regno') : 'regno';
        const m = $('bp-market-map');
        if (m && m._sm) m._sm.map.refit();
    }
    function renderMarketMap(player, f) {
        const host = $('bp-market-map');
        const N = window.NavalRoutes, mare = GA().navalOn();
        const fr = mapFrame(host, id => {
            const p = currentPlayer(), path = R.engine.path(id);
            if (p && path && R.engine.owner(path) === p.name && R.countPiece(path, 'citta') + R.countPiece(path, 'capitale') > 0 && GA().cityModelOn()) openCityCard(p, id);
        });
        const map = fr.map, S = marketUI.strati;
        const mie = R.ownedPaths(player.name), mieId = new Set(mie.map(p => p.id));
        const carovane = GA().routesOf(player);
        const rotte = mare ? navalSeen(player) : [];
        if (marketUI.vista !== 'regno' && rotte.indexOf(marketUI.vista) < 0) marketUI.vista = 'regno';

        // --- comandi: cosa inquadrare, cosa mostrare ---
        fr.bar.innerHTML = '';
        const vedi = v => { marketUI.vista = v; map.refit(); renderMarketPulse(player); };
        mapChip(fr.bar, 'Il regno', marketUI.vista === 'regno', 'Inquadra il regno', () => vedi('regno'));
        rotte.forEach(r => mapChip(fr.bar, N.ROTTE[r].nome, marketUI.vista === r, 'Inquadra tutta la rotta', () => {
            if (GA().navalMarkets(player, r).length) navalUI.rotta = r;
            S.mare = true; vedi(r);
            if (marketUI.tab === 'mare') renderTrade(player);
        }));
        fr.bar.insertAdjacentHTML('beforeend', '<span class="sm-gap"></span>');
        [['risorse', 'Risorse'], ['carovane', 'Carovane']].concat(mare ? [['mare', 'Rotte navali']] : []).forEach(([k, t]) =>
            mapChip(fr.bar, t, S[k], 'Mostra o nascondi', () => { S[k] = !S[k]; renderMarketPulse(player); }));

        // --- terre ---
        const regni = {};
        R.players().forEach(p => { regni[p.name] = p; });
        map.paint(p => {
            const nome = R.engine.owner(p), lab = R.provinceLabel(p);
            if (mieId.has(p.id)) {
                const on = f.collegate.has(p.id);
                return { fill: mixColor(player.color, '#f3ead3', on ? 0.45 : 0.78), cls: 'mia', title: lab + (on ? '' : ' · non collegata') };
            }
            if (!R.isVisible(p.id)) return { fill: SM_COL.ignota, title: '' };
            return { fill: nome ? mixColor((regni[nome] || {}).color || '#888888', '#d8cba8', 0.8) : SM_COL.neutra, title: lab + (nome ? ' · ' + nome : '') };
        });

        // --- le province che contano sulle rotte: empori (verde mare) e snodi (porpora) ---
        const daVedere = S.mare ? rotte.filter(r => marketUI.vista === 'regno' || r === marketUI.vista) : [];
        const sponde = new Set(), tappe = new Set();
        daVedere.forEach(r => {
            N.provincesOf(r).forEach(p => tappe.add(p));
            N.straitsOf(r).forEach(s => N.SNODI[s].sponde.forEach(p => sponde.add(p)));
        });
        tappe.forEach(id => {
            const p = R.engine.path(id);
            if (p) map.line({ d: p.getAttribute('d'), cls: 'zona ' + (sponde.has(id) ? 'snodo' : 'emporio') });
        });

        // --- strade e navi che portano il raccolto a casa ---
        if (S.risorse) {
            R.engine.roads().forEach(r => {
                const d = mieId.has(r.a) && mieId.has(r.b) && lineThrough([r.a, r.b]);
                if (d) map.line({ d, cls: 'strada' });
            });
            f.mare.forEach(l => { const d = lineThrough([l.a, l.b]); if (d) map.line({ d, cls: 'nave' }); });
        }

        // --- rotte navali ---
        if (S.mare) rotte.forEach(r => {
            const scelta = marketUI.vista === r;
            N.ROTTE[r].linee.forEach(p => map.line({ d: 'M' + p.split(' ').join('L'), cls: 'navale' + (scelta ? ' scelta' : ''), color: N.ROTTE[r].colore,
                title: N.ROTTE[r].nome, onClick: () => {
                    if (GA().navalMarkets(player, r).length) navalUI.rotta = r;
                    navalUI.vedi = r; pickMarketTab(player, 'mare');
                } }));
        });
        // --- carovane: il corridoio e le merci che ci viaggiano ---
        const etichette = [];
        if (S.carovane) carovane.forEach(r => {
            const d = lineThrough(r.prov);
            if (!d) return;
            const merci = (r.risorse || []).map(x => {
                const via = String(x.da) === String(player.id);
                return { res: x.tipo, txt: (via ? '−' : '+') + x.n, cls: via ? 'out' : 'in' };
            });
            const titolo = 'Carovana con ' + r.conNome + ': ' + merci.map(m => m.txt + ' ' + resName(m.res)).join(', ') +
                ', +' + (GR().ROUTE_BONUS || 0) + ' monete. ' + routeOutcomeText(r);
            const vai = () => pickMarketTab(player, 'carovane');
            map.line({ d, cls: 'carovana' + (r.saltati ? ' ferma' : ''), title: titolo, onClick: vai });
            const con = R.players().find(p => String(p.id) === String(r.conId));
            const a = mapCenter(r.prov[Math.floor((r.prov.length - 1) / 2)]), b = mapCenter(r.prov[Math.ceil((r.prov.length - 1) / 2)]);
            if (a && b && merci.length) etichette.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, px: merci.length * PILL + 8, max: merci.length * 14,
                html: goodsPill(merci, con && con.color), title: titolo, onClick: vai });
        });

        // --- empori e snodi: chi vende (▲) e chi cerca (▼) sulla rotta ---
        if (S.mare && rotte.length) {
            const miei = new Map(GA().navalPorts(player).map(x => [x.id, x.manca]));
            const voci = {}, nomeSnodo = id => N.SNODI[Object.keys(N.SNODI).find(s => N.SNODI[s].sponde.indexOf(id) >= 0)].nome;
            daVedere.forEach(r => {
                GA().navalBoard(r).forEach(x => (voci[x.v.prov] = voci[x.v.prov] || []).push(x));
            });
            tappe.forEach(id => {
                const c = mapCenter(id);
                if (!c) return;
                const mio = miei.has(id), attivo = mio && !miei.get(id), snodo = sponde.has(id);
                const tipo = snodo ? 'snodo di ' + nomeSnodo(id) + ', può essere un emporio' : 'emporio commerciale';
                const nome = marketUI.vista === 'regno' ? '' : '<text class="nome" y="' + (snodo && N.SNODI[Object.keys(N.SNODI).find(s => N.SNODI[s].sponde[0] === id)] ? (mio ? -27 : -14) : (mio ? 34 : 22)) + '">' + escHTML(routeProvLabel(id)) + '</text>';
                if (!mio) map.mark({ x: c.x, y: c.y, px: 20, max: 7, cls: 'porto ' + (snodo ? 'snodo' : 'emporio'), title: routeProvLabel(id) + ' · ' + tipo,
                    html: (snodo ? '<path d="M0,-10L10,0L0,10L-10,0Z"/>' : '<circle r="8"/>') + nome });
                else map.mark({ x: c.x, y: c.y, px: 40, max: 11, cls: 'porto mio ' + (snodo ? 'snodo' : 'emporio') + (attivo ? ' attivo' : ''),
                    title: routeProvLabel(id) + ' · ' + tipo + ': ' + EMPORIO_MANCA[miei.get(id)],
                    html: (snodo ? '<path d="M0,-23L23,0L0,23L-23,0Z"/>' : '<circle r="19"/>') + nome });
                const l = voci[id];
                if (l) etichette.push({ x: c.x, y: c.y, px: Math.min(4, l.length) * PILL + 8, max: Math.min(4, l.length) * 14, cls: 'voci',
                    html: '<g transform="translate(0 -31)">' + goodsPill(l.slice(0, 4).map(x => ({ res: x.v.res, txt: (x.v.tipo === 'ordine' ? '▼' : '▲') + x.v.n, cls: x.v.tipo === 'ordine' ? 'out' : 'in' })), l[0].owner.color) + '</g>',
                    title: l.map(x => x.owner.name + (x.v.tipo === 'ordine' ? ' cerca ' : ' vende ') + x.v.n + ' ' + resName(x.v.res)).join('\n'),
                    onClick: () => { const r = l[0].v.rotta; if (GA().navalMarkets(player, r).length) navalUI.rotta = r; pickMarketTab(player, 'mare'); } });
            });
        }

        // --- le mie province: strutture, risorsa e specializzazione ---
        const resa = {};
        (f.citta ? f.citta.list : []).forEach(c => { if (c.resa) resa[c.id] = c.resa; });
        mie.forEach(p => {
            const c = mapCenter(p.id);
            if (!c) return;
            const on = f.collegate.has(p.id), k = R.resourceKeyOf(p), pezzi = [];
            ['capitale', 'citta', 'mercato'].forEach(t => { if (R.countPiece(p, t) > 0) pezzi.push('pc-' + t); });
            if (k && S.risorse) pezzi.push('res-' + k);
            if (!pezzi.length) return;
            const w = 24;
            map.mark({ x: c.x, y: c.y, px: pezzi.length * w, max: pezzi.length * 6.5, cls: 'terra' + (on ? '' : ' off'),
                title: R.provinceLabel(p) + (k ? ' · ' + resName(k) + (on ? '' : ': non collegata, non si raccoglie') : '') +
                    (resa[p.id] ? ' · città specializzata: +' + resa[p.id].qty + ' ' + resName(resa[p.id].risorsa) : ''),
                html: pezzi.map((s, i) => {
                    const x = (i - (pezzi.length - 1) / 2) * w;
                    return (s.indexOf('res-') === 0 ? '<circle class="fondo" cx="' + x + '" r="11.5"/>' : '') +
                        '<use href="#' + s + '" x="' + (x - 10) + '" y="-10" width="20" height="20" style="color:' + player.color + '"/>';
                }).join('') + (resa[p.id] && S.risorse ? '<g transform="translate(0 25)">' +
                    goodsPill([{ res: resa[p.id].risorsa, txt: '+' + resa[p.id].qty, cls: 'in' }], '#c0a062') + '</g>' : '') });
        });
        etichette.forEach(e => map.mark(e));

        fr.key.innerHTML = '<span><i class="k-off"></i>non collegata</span>' +
            (S.risorse ? '<span><i class="k-strada"></i>strada</span>' : '') +
            (S.carovane && carovane.length ? '<span><i class="k-carovana"></i>carovana</span>' : '') +
            (S.mare && rotte.length ? '<span><i class="k-navale"></i>rotta navale</span><span><i class="k-emporio"></i>emporio</span><span><i class="k-snodo"></i>snodo</span><span><b class="in">▲</b> in vendita</span><span><b class="out">▼</b> cercato</span>' : '');

        map.fit(marketUI.vista === 'regno' ? mie.map(p => p.id).concat(...carovane.map(r => r.prov)) : N.provincesOf(marketUI.vista),
            player.id + ':' + marketUI.vista);
        map.done();
    }

    // --- 4. i banchi, uno per linguetta ---
    function mkBlock(title) {
        const b = document.createElement('div');
        b.className = 'mk-block';
        const h = document.createElement('div');
        h.className = 'mk-head';
        h.textContent = title;
        b.appendChild(h);
        return b;
    }
    // Con chi si commercia di più: in MERCE MOSSA, non in numero di scambi — due
    // carovane grosse legano più di cinque scambi da un sacco.
    function partnersBlock(player) {
        const conti = new Map();
        (player.commerciStorico || []).forEach(h => {
            const k = String(h.conId);
            const c = conti.get(k) || { id: h.conId, nome: h.conNome, n: 0, merce: 0 };
            c.n++;
            c.merce += ((h.dato && h.dato.n) || 0) + ((h.ricevuto && h.ricevuto.n) || 0);
            c.nome = h.conNome || c.nome;
            conti.set(k, c);
        });
        const rank = Array.from(conti.values()).sort((a, b) => b.merce - a.merce);
        if (!rank.length) return null;
        const box = mkBlock('Con chi commerci di più');
        const max = rank[0].merce || 1;
        rank.slice(0, 6).forEach(c => {
            const chi = R.players().find(p => String(p.id) === String(c.id));
            const col = (chi && chi.color) || '#8a7a63';
            const row = document.createElement('div');
            row.className = 'mk-rank';
            row.innerHTML =
                '<span class="mk-dot" style="background:' + col + '"></span>' +
                '<span class="mk-who"></span>' +
                '<span class="mk-track"><span class="mk-fill" style="width:' +
                Math.round(100 * c.merce / max) + '%;background:' + col + '"></span></span>' +
                '<span class="mk-n">' + c.n + '×</span>';
            row.querySelector('.mk-who').textContent = c.nome || 'Regno ignoto';
            row.title = c.nome + ': ' + c.n + (c.n === 1 ? ' scambio' : ' scambi') +
                ', ' + c.merce + ' unità di merce passate di mano';
            box.appendChild(row);
        });
        return box;
    }

    function renderTrade(player) {
        const box = $('bp-trade');
        if (!box) return;
        const mare = GA().navalOn(), tabs = $('bp-market-tabs');
        const arrivi = GA().tradeInbox(player).length;
        const voci = [['banco', 'Scambi', arrivi], ['carovane', 'Carovane', GA().routeInbox(player).length]]
            .concat(mare ? [['mare', 'Mare', 0]] : [], [['registro', 'Registro', 0]]);
        if (!voci.some(v => v[0] === marketUI.tab)) marketUI.tab = 'banco';
        const tab = marketUI.tab;
        if (tabs) sheetTabs(tabs, voci, tab, id => pickMarketTab(player, id));
        box.innerHTML = '';
        // Il Mercato si usa in TUTTO il proprio turno, in qualunque fase, come la
        // diplomazia e la chat (regola dell'utente, 2026-11-26).
        const myTurn = isPlaying(player);

        if (tab === 'mare') {
            box.appendChild(navalCard(player));
            const dazi = straitsCard(player);
            if (dazi) box.appendChild(dazi);
            return;
        }
        if (tab === 'registro') {
            const chi = partnersBlock(player);
            if (chi) box.appendChild(chi);
            box.appendChild(historyCard(player));
            return;
        }
        if (!GA().hasMarket(player)) {
            box.innerHTML = '<div class="bp-empty-hint">Nessun Mercato: costruiscine uno per commerciare con l\'estero ' +
                'e trattare con gli altri regni.</div>';
            return;
        }
        if (tab === 'carovane') {
            box.appendChild(routesCard(player));
            const via = crossingCard(player);
            if (via) box.appendChild(via);
            return;
        }

        // Valori di default coerenti con le scorte del regno.
        const scorte = player.scorte || {};
        if (!tradeUI.dai) tradeUI.dai = RES().slice().sort((a, b) => (scorte[b] || 0) - (scorte[a] || 0))[0];
        if (!tradeUI.prendi) tradeUI.prendi = RES().find(k => k !== tradeUI.dai);
        if (!tradeUI.offroT) tradeUI.offroT = tradeUI.dai;
        if (!tradeUI.chiedoT) tradeUI.chiedoT = tradeUI.prendi;

        // Chi aspetta una risposta viene prima di tutto.
        if (arrivi) box.appendChild(inboxCard(player, myTurn));
        box.appendChild(bankTradeCard(player, myTurn));
        const prop = proposeCard(player, myTurn);
        prop.id = 'bp-propose';
        box.appendChild(prop);
        if (GA().tradeOutbox(player).length) box.appendChild(outboxCard(player, myTurn));
    }

    // ---------- ROTTE NAVALI (js/naval-routes.js) ----------
    // Il mercato di rotta: listino, lotti e ordini altrui, le proprie voci, il
    // modulo per metterne una. Conti e regole stanno in game-actions
    // (navalQuote/navalCheck): qui si mostra il preventivo e si raccolgono i clic.

    function navalSelect(voci, scelto, onChange) {
        const sel = document.createElement('select');
        sel.className = 'bp-trade-sel';
        voci.forEach(([v, t]) => {
            const o = document.createElement('option');
            o.value = String(v); o.textContent = t;
            if (String(v) === String(scelto)) o.selected = true;
            sel.appendChild(o);
        });
        sel.addEventListener('change', () => onChange(sel.value));
        return sel;
    }
    function navalLeg(lab) {
        const leg = document.createElement('div');
        leg.className = 'bp-trade-leg';
        const s = document.createElement('span');
        s.className = 'bp-trade-lab'; s.textContent = lab;
        leg.appendChild(s);
        for (let i = 1; i < arguments.length; i++) leg.appendChild(arguments[i]);
        return leg;
    }
    function navalMini(testo, cls, onClick) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'bp-mini' + (cls ? ' ' + cls : ''); b.textContent = testo;
        b.addEventListener('click', onClick);
        return b;
    }
    function navalScade(v) {
        const n = window.NavalRoutes.DURATA - (R.turn() - v.turno);
        return n <= 1 ? 'scade a fine giro' : 'scade fra ' + n + ' turni';
    }
    // Il preventivo in una riga: merce, dazi snodo per snodo, totale.
    function navalQuoteText(q) {
        if (!q.pago || !q.viaggio) return q.msg || '';
        const N = window.NavalRoutes;
        const dazi = q.viaggio.dazi.map(d => N.SNODI[d.snodo].nome + ' ' + d.n).join(' + ');
        let t;
        if (q.x.v.tipo === 'ordine') {
            t = 'Incassi ' + q.pago.monete + ' monete (' + q.prezzo + ' l\'una).' +
                (dazi ? ' I dazi (' + dazi + ') li paga chi compra.' : '');
        } else {
            const oro = q.pago.monete + q.viaggio.totale;
            t = 'Paghi ' + [q.pago.res ? q.pago.n + ' ' + resName(q.pago.res) : '', oro || !q.pago.res ? oro + ' monete' : '']
                .filter(Boolean).join(' e ') + (dazi ? ' (dazi: ' + dazi + ')' : '') + '.';
        }
        return t + (q.ok ? '' : ' ' + q.msg);
    }
    function navalEntryCard(player, x, turno) {
        const v = x.v, ordine = v.tipo === 'ordine';
        const st = navalUI.voci[v.id] || (navalUI.voci[v.id] = { n: 1, paga: 'monete' });
        st.n = Math.max(1, Math.min(st.n || 1, v.n));
        const item = document.createElement('div');
        item.className = 'bp-trade-offer';
        item.innerHTML = '<div class="bp-trade-offer-head"><span class="bp-trade-dot"></span><span class="bp-trade-from"></span></div>';
        item.querySelector('.bp-trade-dot').style.background = x.owner.color || '#888';
        item.querySelector('.bp-trade-from').textContent = x.owner.name +
            (ordine ? ' cerca ' : ' vende ') + v.n + ' ' + resName(v.res);
        const info = document.createElement('div');
        info.className = 'bp-trade-cost';
        info.textContent = (ordine ? 'Paga fino a ' + v.max + ' l\'una, dazi compresi'
            : 'Accetta monete' + (v.accetta || []).map(k => ', ' + resName(k)).join('')) +
            ' · ' + routeProvLabel(v.prov) + ' · ' + navalScade(v);
        item.appendChild(info);
        const conto = document.createElement('div');
        conto.className = 'bp-trade-cost bp-nave-conto';
        const vai = navalMini(ordine ? '✓ Vendi' : '✓ Compra', 'ok', () => run(ordine
            ? GA().fillOrder(player, v.id, st.n) : GA().buyLot(player, v.id, st.n, st.paga)));
        const conta = () => {
            const q = GA().navalQuote(player, v.id, st.n, st.paga);
            conto.textContent = navalQuoteText(q);
            vai.disabled = !turno || !q.ok;
            vai.title = !turno ? 'Solo nel tuo turno' : (q.ok ? '' : q.msg);
        };
        const leg = navalLeg('quante', qtyInput(st.n, v.n, n => { st.n = n; conta(); }));
        if (!ordine && (v.accetta || []).length) {
            leg.appendChild(navalSelect([['monete', 'paga in monete']].concat(v.accetta.map(k => [k, 'paga in ' + resName(k)])),
                st.paga, k => { st.paga = k; conta(); }));
        }
        item.appendChild(leg);
        item.appendChild(conto);
        const acts = document.createElement('div');
        acts.className = 'bp-trade-acts';
        acts.appendChild(vai);
        item.appendChild(acts);
        conta();
        return item;
    }
    // Empori e snodi della rotta `r`: che cosa serve, e a che punto sono le tue
    // province. Verde = a posto, ambra = manca qualcosa; le altre solo nominate.
    const EMPORIO_MANCA = {
        '': 'emporio attivo', struttura: 'costruisci un Mercato', dormiente: 'il Mercato è dormiente: paga il mantenimento',
        nave: 'c\'è la Capitale: porta una nave in porto', occupata: 'c\'è una Città o una Fortezza: il Mercato non ci sta'
    };
    function straitStatus(player, s) {
        if (GA().straitsHeld(player).indexOf(s) >= 0) return { ok: true, txt: 'è tuo: puoi riscuotere i dazi' };
        const mancano = window.NavalRoutes.SNODI[s].sponde.filter(id => R.engine.owner(R.engine.path(id)) !== player.name);
        return { ok: false, txt: mancano.length ? 'ti manca ' + mancano.map(routeProvLabel).join(' e ')
            : 'hai entrambe le sponde: serve una Città o la Capitale su una delle due' };
    }
    function navalGuide(player, r) {
        const N = window.NavalRoutes;
        const miei = new Map(GA().navalPorts(player).map(x => [x.id, x.manca]));
        const box = document.createElement('div');
        box.className = 'nv-guide';
        const blocco = (cls, titolo, regola, righe, altre) => {
            const b = document.createElement('div');
            b.className = 'nv-box ' + cls;
            b.innerHTML = '<div class="nv-head"><i></i>' + titolo + '</div><div class="nv-rule">' + regola + '</div>' +
                righe.map(x => '<div class="nv-row ' + (x.ok ? 'ok' : 'no') + '"><b>' + escHTML(x.nome) + '</b><span>' + escHTML(x.txt) + '</span></div>').join('') +
                (altre.length ? '<div class="nv-others">' + (righe.length ? 'Gli altri: ' : '') + altre.map(escHTML).join(' · ') + '</div>' : '');
            box.appendChild(b);
        };
        const tutte = N.provincesOf(r), snodi = N.straitsOf(r);
        const mie = tutte.filter(id => miei.has(id));
        blocco('emporio', 'Empori commerciali', 'Per comprare e vendere serve un <b>Mercato</b> in una di queste province: la nave non serve. ' +
            'Se lì hai la <b>Capitale</b>, serve invece una <b>nave in porto</b>.',
            mie.map(id => ({ nome: routeProvLabel(id), ok: !miei.get(id), txt: EMPORIO_MANCA[miei.get(id)] })),
            tutte.filter(id => !miei.has(id)).map(routeProvLabel));
        if (!snodi.length) return box;
        const toccati = snodi.filter(s => N.SNODI[s].sponde.some(id => miei.has(id)));
        const nome = s => N.SNODI[s].nome + ' (' + N.SNODI[s].sponde.map(routeProvLabel).join(' e ') + ')';
        blocco('snodo', 'Snodi strategici', 'Per imporre dazi devi possedere <b>entrambe</b> le province dello snodo, con una <b>Città</b> o la <b>Capitale</b> su almeno una.',
            toccati.map(s => Object.assign({ nome: nome(s) }, straitStatus(player, s))),
            snodi.filter(s => toccati.indexOf(s) < 0).map(nome));
        return box;
    }
    // Le rotte che un regno PUÒ VEDERE (utente 2026-12-24): solo quelle su cui
    // possiede almeno una provincia. Le altre non si mostrano né si nominano.
    function navalSeen(player) {
        const N = window.NavalRoutes, miei = GA().navalPorts(player);
        return Object.keys(N.ROTTE).filter(r => miei.some(x => N.routesAt(x.id).indexOf(r) >= 0));
    }
    function navalCard(player) {
        const N = window.NavalRoutes, viste = navalSeen(player);
        if (viste.indexOf(navalUI.vedi) < 0) navalUI.vedi = viste[0] || null;
        if (R.navalRouteShown() && viste.indexOf(R.navalRouteShown()) < 0) R.showNavalRoute(null);
        const card = document.createElement('div');
        card.className = 'bp-trade-card';
        card.id = 'bp-nave';
        card.innerHTML = '<div class="bp-trade-head">Rotte navali</div>' +
            '<div class="bp-trade-cost">Compra e vendi con chiunque abbia un emporio sulla stessa rotta. Il prezzo lo fanno domanda e offerta.</div>';
        const mie = Object.keys(N.ROTTE).filter(r => GA().navalMarkets(player, r).length);
        const mappa = document.createElement('div');
        mappa.className = 'bp-trade-acts';
        const mostra = id => navalMini('🗺 Mostra sulla mappa grande', '', () => {
            R.showNavalRoute(id); showSheet(null);
            if (id) R.fitToProvinces(N.provincesOf(id));
        });
        const nascondi = () => { if (R.navalRouteShown()) mappa.appendChild(navalMini('Nascondi', '', () => { R.showNavalRoute(null); renderTrade(player); })); };

        if (!mie.length) {
            const h = document.createElement('div');
            h.className = 'bp-empty-hint';
            card.appendChild(h);
            if (!viste.length) {
                h.textContent = 'Nessuna tua provincia si trova su una rotta navale. Conquistane una e costruisci lì un Mercato: diventa un emporio commerciale.';
                return card;
            }
            h.textContent = 'Non hai ancora un emporio attivo: qui sotto vedi che cosa manca.';
            card.appendChild(navalLeg('rotta', navalSelect(viste.map(r => [r, N.ROTTE[r].nome]), navalUI.vedi,
                r => { navalUI.vedi = r; renderTrade(player); followMarketTab(); renderMarketPulse(player); })));
            card.appendChild(navalGuide(player, navalUI.vedi));
            mappa.appendChild(mostra(navalUI.vedi)); nascondi();
            card.appendChild(mappa);
            return card;
        }

        const altrui = r => GA().navalBoard(r).filter(x => x.owner.id !== player.id).length;
        if (mie.indexOf(navalUI.rotta) < 0) navalUI.rotta = mie.slice().sort((a, b) => altrui(b) - altrui(a))[0];
        const rotta = navalUI.rotta, turno = isPlaying(player);
        card.appendChild(navalLeg('rotta', navalSelect(mie.map(r => [r, N.ROTTE[r].nome + (altrui(r) ? ' (' + altrui(r) + ')' : '')]), rotta,
            r => { navalUI.rotta = r; navalUI.prov = null; renderTrade(player); followMarketTab(); renderMarketPulse(player); })));

        const listino = document.createElement('div');
        listino.className = 'bp-nave-listino';
        RES().forEach(k => {
            const m = GA().navalMarket(rotta, k);
            const c = document.createElement('div');
            c.className = 'bp-nave-prezzo ' + m.livello;
            c.title = 'Domanda ' + m.domanda + ', offerta ' + m.offerta + ': ' + m.livello;
            c.innerHTML = '<span>' + resName(k) + '</span><b>' + m.prezzo + '</b>';
            listino.appendChild(c);
        });
        card.appendChild(listino);
        const guida = document.createElement('details');
        guida.className = 'nv-more';
        guida.open = !!navalUI.guida;
        guida.addEventListener('toggle', () => { navalUI.guida = guida.open; });
        guida.innerHTML = '<summary>Empori e snodi di questa rotta</summary>';
        guida.appendChild(navalGuide(player, rotta));
        card.appendChild(guida);
        mappa.appendChild(mostra(rotta)); nascondi();
        card.appendChild(mappa);

        const voci = GA().navalBoard(rotta);
        const titolo = t => { const d = document.createElement('div'); d.className = 'bp-trade-head sub'; d.textContent = t; card.appendChild(d); };
        const vuoto = t => { const d = document.createElement('div'); d.className = 'bp-empty-hint'; d.textContent = t; card.appendChild(d); };
        [['lotto', 'In vendita', 'Nessuno vende, per ora.'], ['ordine', 'Richieste', 'Nessuno cerca merce, per ora.']].forEach(([tipo, t, no]) => {
            titolo(t);
            const l = voci.filter(x => x.v.tipo === tipo && x.owner.id !== player.id);
            if (!l.length) vuoto(no);
            l.forEach(x => card.appendChild(navalEntryCard(player, x, turno)));
        });

        const proprie = voci.filter(x => x.owner.id === player.id);
        if (proprie.length) titolo('Le tue voci');
        proprie.forEach(({ v }) => {
            const item = document.createElement('div');
            item.className = 'bp-trade-offer';
            const t = document.createElement('div');
            t.className = 'bp-trade-from';
            t.textContent = (v.tipo === 'ordine' ? 'Cerchi ' : 'Vendi ') + v.n + ' ' + resName(v.res) +
                (v.tipo === 'ordine' ? ', fino a ' + v.max + ' l\'una' : '') + ' · ' + routeProvLabel(v.prov) + ' · ' + navalScade(v);
            item.appendChild(t);
            const acts = document.createElement('div');
            acts.className = 'bp-trade-acts';
            const no = navalMini('Ritira', 'no', () => run(GA().navalWithdraw(player, v.id)));
            no.disabled = !turno;
            acts.appendChild(no);
            item.appendChild(acts);
            card.appendChild(item);
        });

        // --- il modulo ---
        titolo('Metti una voce');
        const u = navalUI, porti = GA().navalMarkets(player, rotta);
        if (porti.indexOf(u.prov) < 0) u.prov = porti[0];
        const scorte = player.scorte || {};
        if (!u.res) u.res = RES().slice().sort((a, b) => (scorte[b] || 0) - (scorte[a] || 0))[0];
        u.accetta = u.accetta.filter(k => k !== u.res);
        card.appendChild(navalLeg('voglio', navalSelect([['lotto', 'vendere un lotto'], ['ordine', 'ordinare merce']], u.tipo,
            t => { u.tipo = t; renderTrade(player); })));
        if (porti.length > 1) card.appendChild(navalLeg('da', navalSelect(porti.map(p => [p, routeProvLabel(p)]), u.prov, p => { u.prov = p; renderTrade(player); })));
        const nota = document.createElement('div');
        nota.className = 'bp-trade-cost bp-nave-conto';
        const metti = document.createElement('div');
        const voce = () => ({ tipo: u.tipo, rotta, prov: u.prov, res: u.res, n: u.n, max: u.max, accetta: u.accetta.slice() });
        const controlla = () => {
            const chk = GA().navalCheck(player, voce());
            const cerca = u.tipo === 'lotto' && voci.find(x => x.v.tipo === 'ordine' && x.v.res === u.res && x.owner.id !== player.id);
            nota.textContent = (u.tipo === 'ordine' ? 'Lasci in custodia ' + (u.n * u.max) + ' monete: quel che avanza torna a te.'
                : 'La merce resta in custodia finché si vende o scade.') +
                (cerca ? ' ' + cerca.owner.name + ' ne cerca già ' + cerca.v.n + ': puoi vendergliela subito, qui sopra.' : '');
            metti.innerHTML = '';
            metti.appendChild(actionButton(u.tipo === 'ordine' ? 'Ordina' : 'Metti in vendita', u.n + ' ' + resName(u.res),
                !turno ? 'Solo nel tuo turno' : (chk.ok ? null : chk.msg), () => run(GA().navalPlace(player, voce()))));
        };
        card.appendChild(navalLeg('merce', qtyInput(u.n, N.MAX_UNITA, n => { u.n = n; controlla(); }),
            navalSelect(RES().map(k => [k, resName(k) + ' (' + (scorte[k] || 0) + ')']), u.res, k => { u.res = k; renderTrade(player); })));
        if (u.tipo === 'ordine') {
            card.appendChild(navalLeg('al massimo', navalSelect([100, 150, 200].map(p => [p, p + ' l\'una']), u.max,
                p => { u.max = parseInt(p, 10); controlla(); })));
        } else {
            for (let i = 0; i < N.MAX_ACCETTA; i++) {
                if (i > u.accetta.length) break;
                const altre = RES().filter(k => k !== u.res && (u.accetta[i] === k || u.accetta.indexOf(k) < 0));
                card.appendChild(navalLeg(i ? 'e anche' : 'accetti', navalSelect([['', i ? 'nient\'altro' : 'solo monete']].concat(altre.map(k => [k, resName(k)])),
                    u.accetta[i] || '', k => { if (k) u.accetta[i] = k; else u.accetta.splice(i); renderTrade(player); })));
            }
        }
        card.appendChild(nota);
        card.appendChild(metti);
        controlla();
        return card;
    }
    // DAZI: solo per chi tiene uno snodo, anche senza Mercato.
    function straitsCard(player) {
        const N = window.NavalRoutes, D = window.Diplomacy, turno = isPlaying(player);
        const miei = GA().straitsHeld(player);
        if (!miei.length) return null;
        const card = document.createElement('div');
        card.className = 'bp-trade-card';
        card.innerHTML = '<div class="bp-trade-head">I tuoi snodi</div>' +
            '<div class="bp-trade-cost">Il dazio lo paga chi compra, a ogni scambio che passa di qui. Gli alleati passano gratis, chi ha il commercio preferenziale paga un gradino in meno.</div>';
        miei.forEach(s => {
            const t = GA().straitToll(player, s);
            const item = document.createElement('div');
            item.className = 'bp-trade-offer';
            const nome = document.createElement('div');
            nome.className = 'bp-trade-from';
            nome.textContent = N.SNODI[s].nome + ' · ' + N.SNODI[s].sponde.map(routeProvLabel).join(' e ');
            item.appendChild(nome);
            const sel = navalSelect([[0, 'Libero'], [50, 'Moderato: 50 monete'], [100, 'Pesante: 100 monete']], t.livello,
                l => run(GA().setStraitToll(player, s, parseInt(l, 10))));
            sel.disabled = !turno;
            item.appendChild(navalLeg('dazio', sel));
            const vivi = R.players().filter(p => p.id !== player.id && R.ownedPaths(p.name).length);
            const chiuso = p => t.chiusi.some(id => String(id) === String(p.id));
            vivi.filter(chiuso).forEach(p => {
                const r = document.createElement('div');
                r.className = 'bp-trade-acts';
                const b = navalMini('Riapri a ' + p.name, 'ok', () => run(GA().setStraitClosed(player, s, p.id, false)));
                b.disabled = !turno;
                r.appendChild(b);
                item.appendChild(r);
            });
            const ko = vivi.filter(p => !chiuso(p) && !D.allowsTradeRoute(player, p));
            if (ko.length) {
                const chi = navalSelect([['', 'chiudi a un regno…']].concat(ko.map(p => [p.id, p.name])), '', id => {
                    const p = ko.find(y => String(y.id) === id);
                    chi.value = '';
                    if (p) R.confirm({ title: 'Chiudere ' + N.SNODI[s].nome + '?', tone: 'danger', ok: 'Chiudi',
                        text: 'Le merci comprate o vendute da ' + p.name + ' non passeranno più. È un atto ostile: peggiora i rapporti.' },
                        () => run(GA().setStraitClosed(player, s, p.id, true)));
                });
                chi.disabled = !turno;
                item.appendChild(navalLeg('embargo', chi));
            }
            card.appendChild(item);
        });
        return card;
    }

    // ---------- ROTTE COMMERCIALI (§7) ----------
    // Accordo permanente fra due Mercati: ogni giro parte una carovana con le merci
    // concordate e +50 monete a testa. Si propone per araldo (serve un rapporto
    // almeno Amichevole, o il patto di commercio), si firma con un'accettazione, e il
    // corridoio di terra si fissa alla firma. Le regole stanno in game-actions
    // (routePlan/routeCheck): qui si disegna e si raccolgono i clic.

    function routeProvLabel(id) {
        const p = R.engine && R.engine.path(id);
        return p ? R.provinceLabel(p) : id;
    }

    // "Mandi 2 Grano · Ricevi 1 Pietra" dal punto di vista di `player`.
    function routeTermsHtml(risorse, player, mandaId) {
        const out = [], inn = [];
        (risorse || []).forEach(x => {
            const txt = x.n + ' ' + resName(x.tipo);
            (String(x.da) === String(mandaId) ? out : inn).push(txt);
        });
        return '<div class="bp-trade-terms">' +
            (out.length ? '<span class="out">− ' + out.join(', ') + '</span>' : '') +
            (inn.length ? '<span class="in">+ ' + inn.join(', ') + '</span>' : '') +
            '</div>';
    }

    function routeOutcomeText(r) {
        switch (r.esito) {
            case 'ok': return 'Ultima carovana arrivata.';
            case 'saltata': return 'Ultima carovana ferma: mancavano merci.';
            case 'razziata': return 'Ultima carovana razziata sul corridoio.';
            case 'interrotta': return 'Ultima carovana non partita: un Mercato è venuto meno.';
            default: return 'La prima carovana parte a fine giro.';
        }
    }

    function routesCard(player) {
        const card = document.createElement('div');
        card.className = 'bp-trade-card';
        const turno = isPlaying(player);
        const mine = GA().routesOf(player);
        const inbox = GA().routeInbox(player);
        card.innerHTML = '<div class="bp-trade-head">Rotte commerciali' +
            (inbox.length ? ' <span class="bp-trade-badge">' + inbox.length + '</span>' : '') + '</div>';
        card.insertAdjacentHTML('beforeend',
            '<div class="bp-trade-cost">Un accordo fra due Mercati: a ogni giro la carovana porta le merci concordate. Il corridoio di terra si fissa alla firma.</div>');

        // --- le rotte attive ---
        mine.forEach(r => {
            const con = R.players().find(p => String(p.id) === String(r.conId));
            const item = document.createElement('div');
            item.className = 'bp-trade-offer';
            item.innerHTML =
                '<div class="bp-trade-offer-head"><span class="bp-trade-dot" style="background:' +
                ((con && con.color) || '#888') + '"></span><span class="bp-trade-from"></span></div>' +
                routeTermsHtml(r.risorse, player, player.id) +
                '<div class="bp-trade-cost"></div>';
            item.querySelector('.bp-trade-from').textContent = 'Rotta con ' + r.conNome + ' · ' +
                r.prov.length + (r.prov.length === 1 ? ' provincia' : ' province');
            item.title = 'Corridoio: ' + r.prov.map(routeProvLabel).join(' → ');
            const nota = item.querySelector('.bp-trade-cost');
            nota.textContent = routeOutcomeText(r) + (r.saltati
                ? ' Interrotta da ' + r.saltati + (r.saltati === 1 ? ' giro' : ' giri') +
                  ' (si scioglie a ' + GR().ROUTE_BREAK_TURNS + ').' : '');
            const acts = document.createElement('div');
            acts.className = 'bp-trade-acts';
            const look = document.createElement('button');
            look.type = 'button'; look.className = 'bp-mini'; look.textContent = '🗺 Mostra sulla mappa';
            look.title = 'Chiude il foglio e inquadra il corridoio della rotta';
            look.addEventListener('click', () => { showSheet(null); R.fitToProvinces(r.prov); });
            acts.appendChild(look);
            const no = document.createElement('button');
            no.type = 'button'; no.className = 'bp-mini no'; no.textContent = '✕ Sciogli';
            no.disabled = !turno;
            no.title = turno ? 'Sciogli la rotta: gratis, per entrambi' : 'Solo nel tuo turno';
            no.addEventListener('click', () => run(GA().cancelRoute(player, r.id)));
            acts.appendChild(no);
            item.appendChild(acts);
            card.appendChild(item);
        });

        // --- proposte arrivate ---
        inbox.forEach(o => {
            const from = R.players().find(p => String(p.id) === String(o.da));
            const plan = from ? GA().routePlan(from, player) : { ok: false, msg: 'Il regno non esiste più.' };
            const item = document.createElement('div');
            item.className = 'bp-trade-offer';
            item.innerHTML =
                '<div class="bp-trade-offer-head"><span class="bp-trade-dot" style="background:' +
                ((from && from.color) || '#888') + '"></span><span class="bp-trade-from"></span></div>' +
                routeTermsHtml(o.risorse, player, player.id);
            item.querySelector('.bp-trade-from').textContent = (from ? from.name : 'Regno ignoto') +
                ' propone una rotta commerciale';
            const acts = document.createElement('div');
            acts.className = 'bp-trade-acts';
            const ok = document.createElement('button');
            ok.type = 'button'; ok.className = 'bp-mini ok'; ok.textContent = '✓ Accetta';
            ok.disabled = !turno || !plan.ok;
            ok.title = !turno ? 'Solo nel tuo turno' : (plan.ok
                ? 'Corridoio di ' + plan.prov.length + ' province: ' + plan.prov.map(routeProvLabel).join(' → ')
                : plan.msg);
            ok.addEventListener('click', () => run(GA().acceptRoute(player, o.id)));
            const no = document.createElement('button');
            no.type = 'button'; no.className = 'bp-mini no'; no.textContent = '✕ Rifiuta';
            no.disabled = !turno;
            no.addEventListener('click', () => run(GA().declineRoute(player, o.id)));
            acts.appendChild(ok); acts.appendChild(no);
            item.appendChild(acts);
            card.appendChild(item);
        });

        // --- proposte partite, in attesa ---
        R.players().forEach(p => GA().routeInbox(p).forEach(o => {
            if (String(o.da) !== String(player.id)) return;
            const item = document.createElement('div');
            item.className = 'bp-trade-offer';
            item.innerHTML =
                '<div class="bp-trade-offer-head"><span class="bp-trade-dot" style="background:' +
                (p.color || '#888') + '"></span><span class="bp-trade-from"></span></div>' +
                routeTermsHtml(o.risorse, player, player.id);
            item.querySelector('.bp-trade-from').textContent = 'Proposta a ' + p.name + ' in attesa';
            const acts = document.createElement('div');
            acts.className = 'bp-trade-acts';
            const cancel = document.createElement('button');
            cancel.type = 'button'; cancel.className = 'bp-mini no'; cancel.textContent = 'Ritira';
            cancel.disabled = !turno;
            cancel.addEventListener('click', () => run(GA().withdrawRoute(player, o.id)));
            acts.appendChild(cancel);
            item.appendChild(acts);
            card.appendChild(item);
        }));

        // --- il modulo per proporne una ---
        const partners = R.players().filter(p => String(p.id) !== String(player.id) &&
            R.ownedPaths(p.name).length && GA().routeAllowed(player, p));
        if (!partners.length) {
            card.insertAdjacentHTML('beforeend', '<div class="bp-empty-hint">Per aprire una rotta serve un rapporto ' +
                'almeno Amichevole con un altro regno: concludi qualche scambio o firma un patto dalla 🕊 Diplomazia.</div>');
            return card;
        }
        if (!routeUI.verso || !partners.some(p => String(p.id) === String(routeUI.verso))) routeUI.verso = partners[0].id;
        const dai = routeUI.dai, ricevi = routeUI.ricevi;
        if (dai.tipo === null) dai.tipo = RES()[0];
        if (ricevi.tipo === null || (dai.tipo && ricevi.tipo === dai.tipo)) ricevi.tipo = RES().find(k => k !== dai.tipo) || "";

        card.insertAdjacentHTML('beforeend', '<div class="bp-trade-head sub">Apri una rotta</div>');
        const dst = document.createElement('div');
        dst.className = 'bp-trade-leg';
        dst.innerHTML = '<span class="bp-trade-lab">con</span>';
        const sel = document.createElement('select');
        sel.className = 'bp-trade-sel';
        partners.forEach(p => {
            const o = document.createElement('option');
            o.value = String(p.id); o.textContent = p.name;
            if (String(p.id) === String(routeUI.verso)) o.selected = true;
            sel.appendChild(o);
        });
        sel.addEventListener('change', () => { routeUI.verso = parseInt(sel.value, 10); renderTrade(player); });
        dst.appendChild(sel);
        card.appendChild(dst);

        // Come nei commerci normali: a sinistra cosa DAI, a destra cosa RICEVI,
        // ognuno con quantità e tendina (anche "nessuna": una rotta può portare
        // merce in una sola direzione). Un tipo non compare sui due lati insieme.
        const lato = (lab, l, altro) => {
            const leg = document.createElement('div');
            leg.className = 'bp-trade-leg';
            leg.innerHTML = '<span class="bp-trade-lab">' + lab + '</span>';
            leg.appendChild(qtyInput(l.n, GR().ROUTE_MAX_UNITS, v => { l.n = v; }));
            const res = document.createElement('select');
            res.className = 'bp-trade-sel';
            [''].concat(RES().filter(k => k !== altro.tipo)).forEach(k => {
                const o = document.createElement('option');
                o.value = k; o.textContent = k ? resName(k) : '— nessuna —';
                if ((l.tipo || '') === k) o.selected = true;
                res.appendChild(o);
            });
            res.addEventListener('change', () => { l.tipo = res.value; renderTrade(player); });
            leg.appendChild(res);
            return leg;
        };
        const row = document.createElement('div');
        row.className = 'bp-trade-row';
        row.appendChild(lato('dai', dai, ricevi));
        row.insertAdjacentHTML('beforeend', '<span class="bp-trade-arrow">⇄</span>');
        row.appendChild(lato('ricevi', ricevi, dai));
        card.appendChild(row);

        const risorse = [];
        if (dai.tipo) risorse.push({ tipo: dai.tipo, n: dai.n, da: player.id });
        if (ricevi.tipo) risorse.push({ tipo: ricevi.tipo, n: ricevi.n, da: routeUI.verso });

        const piano = GA().routeCheck(player, routeUI.verso, null);
        const chk = piano.ok ? GA().routeCheck(player, routeUI.verso, risorse) : piano;
        card.insertAdjacentHTML('beforeend', '<div class="bp-trade-cost">' + (piano.ok
            ? 'Corridoio: ' + piano.prov.length + (piano.prov.length === 1 ? ' provincia' : ' province') +
              ' (' + piano.prov.map(routeProvLabel).join(' → ') + '). Se un capo non ha le merci quel giro, lo scambio salta.'
            : 'Ora non si può aprire: ' + piano.msg) + '</div>');
        const why = !turno ? 'Solo nel tuo turno.' : (chk.ok ? null : chk.msg);
        card.appendChild(actionButton('Invia l\'araldo', null, why ? shorten(why) : null,
            () => run(GA().proposeRoute(player, routeUI.verso, risorse))));
        return card;
    }

    // Le carovane altrui che passano per le TUE province: il terzo le vede (non
    // le merci) e sceglie, giro per giro, se lasciarle passare o razziarle.
    function crossingCard(player) {
        const via = GA().routesCrossing(player);
        if (!via.length) return null;
        const turno = isPlaying(player);
        const card = document.createElement('div');
        card.className = 'bp-trade-card';
        card.innerHTML = '<div class="bp-trade-head">Carovane sul tuo territorio</div>';
        card.insertAdjacentHTML('beforeend',
            '<div class="bp-trade-cost">Di default le lasci passare, ad ogni giro. Razziare prende le merci in transito ' +
            'e blocca il bonus ai due regni — ma rovina i rapporti con entrambi.</div>');
        via.forEach(v => {
            const item = document.createElement('div');
            item.className = 'bp-trade-offer';
            item.innerHTML = '<div class="bp-trade-offer-head"><span class="bp-trade-from"></span></div>' +
                '<div class="bp-trade-cost"></div>';
            item.querySelector('.bp-trade-from').textContent = v.capi[0] + ' ⇄ ' + v.capi[1];
            item.querySelector('.bp-trade-cost').textContent = 'Passa per: ' + v.provs.map(routeProvLabel).join(', ') +
                (v.razzia ? ' — RAZZIA decisa per questo giro.' : '.');
            const acts = document.createElement('div');
            acts.className = 'bp-trade-acts';
            const pass = document.createElement('button');
            pass.type = 'button'; pass.className = 'bp-mini ok'; pass.textContent = '🕊 Lascia passare';
            pass.disabled = !turno || !v.razzia;
            pass.addEventListener('click', () => run(GA().setRouteRaid(player, v.id, false)));
            const raid = document.createElement('button');
            raid.type = 'button'; raid.className = 'bp-mini no'; raid.textContent = '⚔ Razzia';
            raid.disabled = !turno || v.razzia;
            raid.title = turno ? 'Prendi il carico se passa da te questo giro' : 'Solo nel tuo turno';
            raid.addEventListener('click', () => run(GA().setRouteRaid(player, v.id, true)));
            acts.appendChild(pass); acts.appendChild(raid);
            item.appendChild(acts);
            card.appendChild(item);
        });
        return card;
    }

    // --- storico degli scambi conclusi: si RIPROPONGONO con un click ---
    // (richiesta dell'utente) Ogni scambio andato a buon fine resta qui, dal
    // punto di vista di questo regno (cosa ha DATO, cosa ha RICEVUTO). "Riproponi"
    // compila la proposta qui sopra con gli stessi termini verso lo stesso regno:
    // rifarlo è un click, non da ricomporre a mano ogni volta.
    function historyCard(player) {
        const card = document.createElement('div');
        card.className = 'bp-trade-card';
        const log = player.commerciStorico || [];
        card.innerHTML = '<div class="bp-trade-head">Storico degli scambi' +
            (log.length ? ' <span class="bp-trade-badge">' + log.length + '</span>' : '') + '</div>';

        if (!log.length) {
            card.insertAdjacentHTML('beforeend', '<div class="bp-empty-hint">Nessuno scambio concluso, per ora.</div>');
            return card;
        }

        const anno = t => (typeof Chronicle !== 'undefined' && Chronicle.yearOfTurn)
            ? ' · A.D. ' + Chronicle.yearOfTurn(t) : '';
        log.slice().reverse().forEach(h => {   // i più recenti in cima
            const con = R.players().find(p => p.id === h.conId);
            const item = document.createElement('div');
            item.className = 'bp-trade-offer';
            item.innerHTML =
                '<div class="bp-trade-offer-head"><span class="bp-trade-dot" style="background:' +
                ((con && con.color) || '#888') + '"></span><span class="bp-trade-from"></span></div>' +
                '<div class="bp-trade-terms"><span class="out">− ' + GR().goodsText(h.dato) +
                '</span><span class="in">+ ' + GR().goodsText(h.ricevuto) + '</span></div>';
            item.querySelector('.bp-trade-from').textContent = 'Con ' + h.conNome + anno(h.turno);

            if (h.via === 'mare') {   // scambio di rotta: niente da riproporre a quel regno
                item.querySelector('.bp-trade-from').textContent += ' · per mare' + (h.resto ? ' (e ' + h.resto + ' monete)' : '');
                card.appendChild(item);
                return;
            }
            const acts = document.createElement('div');
            acts.className = 'bp-trade-acts';
            const again = document.createElement('button');
            again.type = 'button'; again.className = 'bp-mini'; again.textContent = '↻ Riproponi';
            const vivo = con && R.ownedPaths(con.name).length;
            again.disabled = !vivo;
            again.title = vivo ? 'Compila la proposta con gli stessi termini'
                : h.conNome + ' non ha più province con cui trattare';
            again.addEventListener('click', () => {
                tradeUI.verso = h.conId;
                tradeUI.offroT = h.dato.tipo; tradeUI.offroN = h.dato.n;
                tradeUI.chiedoT = h.ricevuto.tipo; tradeUI.chiedoN = h.ricevuto.n;
                pickMarketTab(player, 'banco');
                const prop = $('bp-propose');
                if (prop && prop.scrollIntoView) prop.scrollIntoView({ block: 'nearest' });
            });
            acts.appendChild(again);
            item.appendChild(acts);
            card.appendChild(item);
        });
        return card;
    }

    // --- scambio con l'estero (banca 2:1) ---
    function bankTradeCard(player, myTurn) {
        const card = document.createElement('div');
        card.className = 'bp-trade-card';
        card.innerHTML = '<div class="bp-trade-head">Scambio con l\'estero <span class="bp-trade-rate">' +
            GR().TRADE_RATE + ':1</span></div>';

        if (tradeUI.prendi === tradeUI.dai) tradeUI.prendi = RES().find(k => k !== tradeUI.dai);

        const row = document.createElement('div');
        row.className = 'bp-trade-row';

        const give = document.createElement('div');
        give.className = 'bp-trade-leg';
        give.innerHTML = '<span class="bp-trade-lab">dai</span>';
        give.appendChild(resSelect(tradeUI.dai, v => { tradeUI.dai = v; renderTrade(player); }));

        const get = document.createElement('div');
        get.className = 'bp-trade-leg';
        get.innerHTML = '<span class="bp-trade-lab">ricevi</span>';
        get.appendChild(resSelect(tradeUI.prendi, v => { tradeUI.prendi = v; renderTrade(player); }));
        get.appendChild(qtyInput(tradeUI.n, GR().TRADE_MAX_UNITS, v => { tradeUI.n = v; syncBank(); }));

        row.appendChild(give);
        row.insertAdjacentHTML('beforeend', '<span class="bp-trade-arrow">→</span>');
        row.appendChild(get);
        card.appendChild(row);

        const check = GR().canBankTrade(player, tradeUI.dai, tradeUI.prendi, tradeUI.n);
        const cost = GR().bankTradeCost(tradeUI.n);
        const note = document.createElement('div');
        note.className = 'bp-trade-cost';
        note.textContent = 'Costo: ' + cost + ' ' + resName(tradeUI.dai) +
            ' (ne hai ' + (player.scorte[tradeUI.dai] || 0) + ')';
        card.appendChild(note);

        const why = myTurn ? (check.ok ? null : check.msg) : 'Solo nel tuo turno.';
        card.appendChild(actionButton('Scambia', null, why ? shorten(why) : null,
            () => {
                const res = GA().tradeWithBank(player, tradeUI.dai, tradeUI.prendi, tradeUI.n);
                run(res);
                const mkt = GA().marketPath(player);
                if (res && res.ok && mkt && R.playTradeFx) {
                    // Estero: la bestia la sceglie la regione del proprio Mercato;
                    // torna carica di merce (anfora, non un pacco moderno).
                    R.playTradeFx(mkt.id, null, { abroad: true, glyph: tradeBeast(mkt.id), back: '🏺', color: player.color });
                }
            }));
        card._syncBank = () => { note.textContent = 'Costo: ' + GR().bankTradeCost(tradeUI.n) + ' ' +
            resName(tradeUI.dai) + ' (ne hai ' + (player.scorte[tradeUI.dai] || 0) + ')'; };
        function syncBank() { if (card._syncBank) card._syncBank(); }
        return card;
    }

    // --- proposta a un altro regno ---
    function proposeCard(player, myTurn) {
        const card = document.createElement('div');
        card.className = 'bp-trade-card';
        card.innerHTML = '<div class="bp-trade-head">Proponi a un regno</div>';

        const altri = tradeKingdomsDisponibili(player);
        if (!altri.length) {
            card.insertAdjacentHTML('beforeend', '<div class="bp-empty-hint">Nessun altro regno con cui trattare — devi confinare di terra oppure avere un patto diplomatico.</div>');
            return card;
        }
        if (!tradeUI.verso || !altri.some(p => p.id === tradeUI.verso)) tradeUI.verso = altri[0].id;
        if (tradeUI.chiedoT === tradeUI.offroT) tradeUI.chiedoT = RES().find(k => k !== tradeUI.offroT);

        const dst = document.createElement('div');
        dst.className = 'bp-trade-leg';
        dst.innerHTML = '<span class="bp-trade-lab">a</span>';
        const sel = document.createElement('select');
        sel.className = 'bp-trade-sel';
        altri.forEach(p => {
            const o = document.createElement('option');
            o.value = String(p.id); o.textContent = p.name;
            if (p.id === tradeUI.verso) o.selected = true;
            sel.appendChild(o);
        });
        sel.addEventListener('change', () => { tradeUI.verso = parseInt(sel.value, 10); });
        dst.appendChild(sel);
        card.appendChild(dst);

        const row = document.createElement('div');
        row.className = 'bp-trade-row';
        const off = document.createElement('div');
        off.className = 'bp-trade-leg';
        off.innerHTML = '<span class="bp-trade-lab">offri</span>';
        off.appendChild(goodQty(tradeUI.offroT, tradeUI.offroN, v => { tradeUI.offroN = v; }));
        off.appendChild(goodSelect(tradeUI.offroT, v => { setLegType('offro', v); renderTrade(player); }));

        const req = document.createElement('div');
        req.className = 'bp-trade-leg';
        req.innerHTML = '<span class="bp-trade-lab">chiedi</span>';
        req.appendChild(goodQty(tradeUI.chiedoT, tradeUI.chiedoN, v => { tradeUI.chiedoN = v; }));
        req.appendChild(goodSelect(tradeUI.chiedoT, v => { setLegType('chiedo', v); renderTrade(player); }));

        row.appendChild(off);
        row.insertAdjacentHTML('beforeend', '<span class="bp-trade-arrow">⇄</span>');
        row.appendChild(req);
        card.appendChild(row);

        const aperte = GA().tradeOutbox(player).length;
        const offHave = tradeUI.offroT === GOLD ? (player.monete || 0) : (player.scorte[tradeUI.offroT] || 0);
        const offChk = GR().checkGoods({ tipo: tradeUI.offroT, n: tradeUI.offroN });
        const chiChk = GR().checkGoods({ tipo: tradeUI.chiedoT, n: tradeUI.chiedoN });
        let why = null;
        if (!myTurn) why = 'Solo nel tuo turno.';
        else if (aperte >= GR().TRADE_MAX_PENDING) why = 'Hai già ' + aperte + ' proposte aperte.';
        else if (!offChk.ok) why = offChk.msg;
        else if (!chiChk.ok) why = chiChk.msg;
        else if (offHave < tradeUI.offroN) why = 'Non hai abbastanza da offrire.';

        card.insertAdjacentHTML('beforeend',
            '<div class="bp-trade-cost">La merce offerta parte subito come pegno: torna se rifiutano o alla scadenza.</div>');
        card.appendChild(actionButton('Invia proposta', null, why ? shorten(why) : null,
            () => {
                const dest = R.players().find(p => p.id === tradeUI.verso);
                const res = GA().proposeTrade(player, tradeUI.verso,
                    { tipo: tradeUI.offroT, n: tradeUI.offroN }, { tipo: tradeUI.chiedoT, n: tradeUI.chiedoN });
                run(res);
                if (res && res.ok) tradeCaravan(player, dest, { glyph: '📜', color: player.color });
            }));
        return card;
    }

    // --- carovane arrivate ---
    function inboxCard(player, myTurn) {
        const card = document.createElement('div');
        card.className = 'bp-trade-card';
        const inbox = GA().tradeInbox(player);
        card.innerHTML = '<div class="bp-trade-head">Richieste dall\'estero' +
            (inbox.length ? ' <span class="bp-trade-badge">' + inbox.length + '</span>' : '') + '</div>';

        if (!inbox.length) {
            card.insertAdjacentHTML('beforeend', '<div class="bp-empty-hint">Nessuna carovana in arrivo.</div>');
            return card;
        }

        inbox.forEach(o => {
            const from = R.players().find(p => p.id === o.da);
            const hai = o.chiedo.tipo === GOLD ? (player.monete || 0) : (player.scorte[o.chiedo.tipo] || 0);
            const puoi = hai >= o.chiedo.n;
            const item = document.createElement('div');
            item.className = 'bp-trade-offer';
            item.innerHTML =
                '<div class="bp-trade-offer-head"><span class="bp-trade-dot" style="background:' +
                ((from && from.color) || '#888') + '"></span><span class="bp-trade-from"></span></div>' +
                '<div class="bp-trade-terms"><span class="in">+ ' + GR().goodsText(o.offro) +
                '</span><span class="out">− ' + GR().goodsText(o.chiedo) + '</span></div>';
            item.querySelector('.bp-trade-from').textContent = (from ? from.name : 'Regno ignoto') +
                ' offre uno scambio';

            const acts = document.createElement('div');
            acts.className = 'bp-trade-acts';
            const ok = document.createElement('button');
            ok.type = 'button'; ok.className = 'bp-mini ok'; ok.textContent = '✓ Accetta';
            ok.disabled = !puoi;
            ok.title = puoi ? 'Consegni ' + GR().goodsText(o.chiedo) : 'Non hai ' + GR().goodsText(o.chiedo);
            ok.addEventListener('click', () => {
                const res = GA().acceptTrade(player, o.id);
                run(res);
                // Scambio concluso: le carovane si incrociano nei due sensi. La
                // bestia dipende dalla regione del partner (mulo in Europa,
                // cammello in Africa/Oriente).
                if (res && res.ok) {
                    const beast = tradeBeast(tradeAnchor(from, false));
                    tradeCaravan(player, from, {
                        glyph: beast, color: player.color, back: beast, color2: (from && from.color)
                    });
                }
            });
            const no = document.createElement('button');
            no.type = 'button'; no.className = 'bp-mini no'; no.textContent = '✕ Rifiuta';
            no.addEventListener('click', () => run(GA().refuseTrade(player, o.id)));
            acts.appendChild(ok); acts.appendChild(no);
            item.appendChild(acts);
            card.appendChild(item);
        });
        return card;
    }

    // --- proposte partite, in attesa di risposta ---
    function outboxCard(player) {
        const card = document.createElement('div');
        card.className = 'bp-trade-card';
        const outbox = GA().tradeOutbox(player);
        card.innerHTML = '<div class="bp-trade-head">Proposte in attesa' +
            (outbox.length ? ' <span class="bp-trade-badge">' + outbox.length + '</span>' : '') + '</div>';

        if (!outbox.length) {
            card.insertAdjacentHTML('beforeend', '<div class="bp-empty-hint">Nessuna proposta in sospeso.</div>');
            return card;
        }

        outbox.forEach(o => {
            const to = R.players().find(p => p.id === o.a);
            const item = document.createElement('div');
            item.className = 'bp-trade-offer';
            item.innerHTML =
                '<div class="bp-trade-offer-head"><span class="bp-trade-dot" style="background:' +
                ((to && to.color) || '#888') + '"></span><span class="bp-trade-from"></span></div>' +
                '<div class="bp-trade-terms"><span class="out">− ' + GR().goodsText(o.offro) +
                '</span><span class="in">+ ' + GR().goodsText(o.chiedo) + '</span></div>';
            item.querySelector('.bp-trade-from').textContent = 'A ' + (to ? to.name : 'regno ignoto');

            const acts = document.createElement('div');
            acts.className = 'bp-trade-acts';
            const cancel = document.createElement('button');
            cancel.type = 'button'; cancel.className = 'bp-mini no'; cancel.textContent = 'Ritira';
            cancel.title = 'Ritira la proposta: la merce offerta torna nelle scorte';
            cancel.addEventListener('click', () => run(GA().cancelTrade(player, o.id)));
            acts.appendChild(cancel);
            item.appendChild(acts);
            card.appendChild(item);
        });
        return card;
    }

    // ============================================================
    // COMANDARE DALLA MAPPA (richiesta dell'utente)
    // Attacco e spostamento non si scelgono più da un elenco nel pannello: si
    // fanno sulla mappa. Selezionata una provincia propria, le province dove si
    // può andare si ACCENDONO (Risiko.markTargets) e le frecce dicono la
    // direzione; cliccandone una si apre lì sopra il CURSORE D'ORDINE
    // (#map-order-hud): quanti uomini, che probabilità, e via.
    //
    // Tre regole imparate qui:
    //  1. La verità sui bersagli resta di game-actions.js. `orderTargets` è solo
    //     l'indice id→bersaglio dell'ULTIMO render: serve al clic per capire in
    //     un colpo se quella provincia è un ordine o una nuova selezione.
    //  2. Il cursore si costruisce UNA VOLTA all'apertura e poi si aggiorna:
    //     ricostruirlo a ogni render (e i render arrivano anche dai bot)
    //     azzererebbe il cursore mentre lo si trascina.
    //  3. Il pannello resta la strada lunga e non sparisce: gli sbarchi di un
    //     Veliero toccano cento province lontane, e sulla mappa non si trovano.
    // ============================================================

    let orderTargets = new Map();     // id → bersaglio, aggiornato a ogni render
    let order = null;                 // ordine aperto: {kind, fromId, target, n, max}
    let orderKey = '';                // firma dell'ordine disegnato adesso
    const ORDER_MAX_MARKS = 24;       // oltre, contorno leggero al posto del retino ed elenco per regno

    const orderHud = $('map-order-hud');
    let orderRaf = null;

    function closeOrder() {
        order = null;
        orderKey = '';
        if (orderHud) orderHud.style.display = 'none';
        if (orderRaf) { cancelAnimationFrame(orderRaf); orderRaf = null; }
        syncBorderKeyCover();
    }

    // Quanti uomini possono partire per questo ordine. Il presidio minimo (§5)
    // vale sempre; con una nave c'è il secondo tetto del carico (§9.2).
    function orderMax(kind, path, target, gen) {
        const partenti = spareOf(path);
        if (kind === 'attacca' && target.viaMare && attackVessel) {
            // Carico combinato di tutti gli scafi di quel tipo (§9.2): due navi il doppio.
            return Math.min(partenti, R.engine.shipCapacity(attackVessel) * vesselCount(path, attackVessel));
        }
        // Rinforzo navale (§9.2): il carico della flotta di quel tipo è il
        // secondo tetto — due navi il doppio, come nell'attacco.
        if (kind === 'sposta') {
            const carico = target.viaMare && target.scafo
                ? R.engine.shipCapacity(target.scafo) * Math.max(1, vesselCount(path, target.scafo)) : Infinity;
            // I 5 uomini del Tipo A, dove valgono (GameActions.moveCap).
            return Math.min(partenti, carico, GA().moveCap(currentPlayer(), target, !!gen));
        }
        return partenti;
    }

    function openOrder(toId) {
        const player = currentPlayer();
        const target = orderTargets.get(toId);
        if (!player || !target) return;
        // La spia (§9.3) non parte da una provincia: non ha uomini da contare né
        // probabilità da mostrare, quindi niente cursore d'ordine — si conferma
        // e si parte.
        if (target.kind === 'spia') { askSpy(player, target); return; }
        const path = selectedProvId ? R.engine.path(selectedProvId) : null;
        if (!path) return;
        const kind = phase(player);
        // Il mezzo segue la meta: cliccata una costa che si raggiunge solo per mare
        // si sceglie da sé la nave (la meno capiente che ci arriva, come il motore);
        // su una confinante si torna a piedi.
        if (kind === 'attacca') {
            if (!target.viaMare) attackVessel = null;
            else if (target.scafi.indexOf(attackVessel) < 0) attackVessel = target.scafi[0];
            attackVesselProv = path.id;
        }
        const max = orderMax(kind, path, target);
        if (max < 1) {
            showNotice('In ' + R.provinceLabel(path) + ' non c\'è nessuno che possa partire: ' +
                'un soldato resta sempre a presidiare.', false);
            return;
        }
        // FANTI E CAVALIERI (regola dell'utente): due reparti, due cursori. Si
        // parte proponendo tutto quel che può partire, cavalieri compresi. I
        // CANNONI (dal ciclo V) restano a casa di default: terzo cursore a 0.
        const C = R.engine.cav(path), K = R.engine.cann(path), F = R.countPiece(path, 'soldato') - C - K;
        const cav = Math.min(C, max);
        order = { kind, fromId: path.id, target, max, F, C, K: cannonsMovable(player, kind, path, target), cav, cann: 0, fanti: Math.max(0, max - cav), n: max };
        render();
    }

    // Il cursore d'ordine: si posa SOPRA la provincia bersaglio (non addosso —
    // coprirebbe proprio la guarnigione che si sta valutando) e insegue la mappa
    // come il cursore di schieramento, perché pan e zoom non emettono eventi.
    // Resta comunque dentro la cornice: un bersaglio sul bordo della mappa
    // manderebbe metà cursore fuori, coi bottoni intagliati.
    const mapWrap = $('map-wrapper');

    function placeOrderHud() {
        // Vista semplice: il cursore sta fermo in fondo alla mappa (board.css),
        // largo quanto lo schermo — sopra la provincia coprirebbe mezzo telefono.
        if (document.body.classList.contains('mobile-lite')) {
            orderHud.style.left = ''; orderHud.style.top = '';
            orderHud.style.visibility = order ? 'visible' : 'hidden';
            return;
        }
        const pos = order && R.provinceScreenPos(order.target.id);
        if (!pos || !pos.visible) { orderHud.style.visibility = 'hidden'; return; }
        orderHud.style.visibility = 'visible';
        const W = mapWrap.clientWidth, H = mapWrap.clientHeight;
        const w = orderHud.offsetWidth || 216, h = orderHud.offsetHeight || 160;
        const m = 8;                       // margine dal bordo della cornice
        const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(Math.max(v, lo), hi));
        const x = clamp(pos.x, w / 2 + m, W - w / 2 - m);
        const y = clamp(pos.y - h / 2 - 24, h / 2 + m, H - h / 2 - m);
        orderHud.style.left = x + 'px';
        orderHud.style.top = y + 'px';
    }

    function trackOrderHud() {
        if (!order) { orderRaf = null; return; }
        placeOrderHud();
        orderRaf = requestAnimationFrame(trackOrderHud);
    }

    // I CANNONI NEGLI SPOSTAMENTI (regola dell'utente 2026-12-14): partono solo
    // con uno spostamento Tipo A verso una confinante via terra, una volta a
    // turno — niente catena, nave o corpo di spedizione. In attacco, tutti.
    function cannonsMovable(player, kind, path, t) {
        if (kind !== 'sposta') return R.engine.cann(path);
        if (!t || t.viaCatena || t.soloCorpo || (t.viaMare && !t.viaTerra)) return 0;
        return GA().cannonsFree ? GA().cannonsFree(player, path.id) : R.engine.cann(path);
    }

    function renderOrderHud(player) {
        if (!orderHud) return;
        // L'ordine vale solo per la provincia, la fase e il turno in cui è nato.
        if (order && (!isPlaying(player) || player.conquista ||
            phase(player) !== order.kind || selectedProvId !== order.fromId ||
            !orderTargets.has(order.target.id))) {
            closeOrder();
        }
        if (!order) { orderHud.style.display = 'none'; return; }

        const path = R.engine.path(order.fromId);
        order.target = orderTargets.get(order.target.id);      // dati freschi
        // Il Generale (regola dell'utente 2026-12-27: si sceglie QUI, coi soldati):
        // con lui cade il tetto di 5 uomini, quindi il massimo si rifà.
        const haGen = order.kind === 'sposta' && !order.target.soloCorpo && R.countPiece(path, 'generale') > 0;
        order.genNo = haGen ? generalBlock(player, path, order.target) : '';
        order.genQui = haGen;
        if (!haGen || order.genNo) order.gen = false;
        order.max = orderMax(order.kind, path, order.target, order.gen);
        order.C = R.engine.cav(path);
        order.F = R.countPiece(path, 'soldato') - order.C - R.engine.cann(path);
        order.K = cannonsMovable(player, order.kind, path, order.target);
        order.cann = Math.max(0, Math.min(order.cann || 0, order.K, order.max));
        order.cav = Math.max(0, Math.min(order.cav || 0, order.C, order.max - order.cann));
        order.fanti = Math.max(0, Math.min(order.fanti || 0, order.F, order.max - order.cav - order.cann));
        if (order.fanti + order.cav + order.cann < 1) {
            if (order.F > 0) order.fanti = 1;
            else if (order.C > 0) order.cav = Math.min(1, order.C);
            else order.cann = Math.min(1, order.K);
        }
        order.n = order.fanti + order.cav + order.cann;

        const t = order.target;
        const chiave = [order.kind, order.fromId, t.id, order.max, order.F, order.C, order.K,
            attackVessel, moveVessel, attackGeneral, order.genQui, order.genNo, order.gen].join('|');
        if (chiave !== orderKey) { buildOrderHud(player, path); orderKey = chiave; }
        syncOrderHud();

        orderHud.style.display = 'block';
        syncBorderKeyCover();
        placeOrderHud();
        if (!orderRaf) orderRaf = requestAnimationFrame(trackOrderHud);
    }

    function buildOrderHud(player, path) {
        const t = order.target;
        const attacco = order.kind === 'attacca';
        const sbarco = attacco && t.viaMare;
        const navale = !attacco && t.viaMare;      // rinforzo via nave (§9.2)
        const corpo = !attacco && !!t.soloCorpo;    // corpo di spedizione: resta tuo
        const dono = !attacco && t.alleato && !corpo; // rinforzo a un alleato: diventano suoi
        const terr = terrainTag(t.terreno);

        // ALLEATO A TIRO (§Diplomazia, regola dell'utente): su una provincia di
        // un alleato la fase d'attacco offre DUE strade — marciare in aiuto
        // (gli uomini diventano suoi) o colpirlo lo stesso, che però è un
        // TRADIMENTO e rompe ogni patto. Il bottone d'oro resta quello di
        // sempre; l'aiuto sta su una riga sua, e la carica si veste da tradimento
        // per non farla partire distrattamente.
        const aiuto = attacco && !!t.rinforzabile;
        const tradisce = attacco && !!t.patto && !t.consenso;
        // DIFESE IN NEBBIA (§9.2): bersaglio in nebbia leggera (tipicamente uno
        // sbarco fuori vista) — vedi la bandiera ma NON la guarnigione, come sulla
        // mappa. Il cursore nasconde il numero dei difensori (e i reparti 🐎/⚑), o
        // farebbe da spia via nave senza mai attaccare; la probabilità resta
        // (regola dell'utente). L'aiuto a un alleato resta scoperto: non è un
        // nemico da scrutare.
        const occulto = attacco && !aiuto && !!(R.isHazed && R.isHazed(t.id));

        orderHud.className = 'moh ' + (attacco ? 'atk' : 'mov');
        orderHud.innerHTML =
            '<div class="moh-head"><span class="moh-ico">' +
                (sbarco || navale ? '⚓' : attacco ? '⚔' : corpo ? '⚔' : dono ? '🛡' : '➜') + '</span>' +
                '<span class="moh-name"></span></div>' +
            '<div class="moh-sub"></div>' +
            squadRowsHtml() +
            (order.genQui
                ? '<label class="moh-gen' + (order.genNo ? ' off' : '') + '"><input type="checkbox"' +
                  (order.gen ? ' checked' : '') + (order.genNo ? ' disabled' : '') + '>' +
                  '<span>🎖 Generale<small>' + (order.genNo ||
                      (GA().moveCap(player, t, false) < Infinity ? 'con lui oltre 5 uomini' : 'parte coi soldati')) +
                  '</small></span></label>'
                : '') +
            (attacco ? '<div class="moh-odds"></div>' : '') +
            '<div class="moh-acts">' +
                // Con tre bottoni l'annulla resta la sola icona: "Lascia stare"
                // per esteso spingerebbe il bottone d'azione a capo, e il cursore
                // diventerebbe una colonna di tre righe alta mezza mappa.
                '<button type="button" class="moh-no">✕' + (aiuto ? '' : ' Lascia stare') + '</button>' +
                '<button type="button" class="moh-go' + (tradisce ? ' betray' : '') + '">' +
                    (sbarco ? '⚓ Sbarca' : attacco ? (tradisce ? '⚔ Tradisci' : '⚔ Carica')
                        : navale ? '⚓ Imbarca' : corpo ? '⚔ Invia il corpo' : dono ? '🛡 Invia' : '➜ Sposta') + '</button>' +
            '</div>';

        orderHud.querySelector('.moh-name').textContent = t.label;
        orderHud.querySelector('.moh-sub').textContent = attacco
            ? (occulto
                ? t.owner + ' · difese ignote' + (terr ? ' · ' + terr : '') +
                  (t.consenso ? ' · consenso concesso' : tradisce ? ' · patto in essere' : '')
                : t.owner + ' · ' + t.troops + (aiuto ? ' di presidio' : ' a difesa') +
                  (t.fort ? ' +' + t.fort + ' mura' : '') +
                  (t.cav ? ' · ' + t.cav + '🐎' : '') +
                  (t.cann ? ' · ' + t.cann + '💣' : '') +
                  (t.merc ? ' · ' + t.merc + '⚑' : '') + (terr ? ' · ' + terr : '') +
                  (aiuto ? ' · alleato' : t.consenso ? ' · consenso concesso' : tradisce ? ' · patto in essere' : '')) +
              (sbarco ? ' · col' + (attackVessel === 'vascello' ? ' Veliero' : 'la Nave') : '')
            : t.troops + ' già lì · da ' + R.provinceLabel(path) + (navale ? ' · via nave' : '') +
              (corpo ? ' · corpo di spedizione, resta tuo' : dono ? ' · in aiuto di ' + (t.owner || 'un alleato') : '');

        orderHud.querySelectorAll('.moh-squad').forEach(row => {
            const r = row.dataset.r;
            const cur = () => r === 'c' ? order.cav : r === 'k' ? order.cann : order.fanti;
            row.querySelector('.moh-range').addEventListener('input', (e) => {
                setSquad(r, parseInt(e.target.value, 10) || 0);
                syncOrderHud();
            });
            row.querySelectorAll('.moh-btn').forEach(b => {
                b.addEventListener('click', () => {
                    setSquad(r, cur() + parseInt(b.dataset.d, 10));
                    syncOrderHud();
                });
            });
        });
        const gen = orderHud.querySelector('.moh-gen input');
        if (gen) gen.addEventListener('change', () => { order.gen = gen.checked; renderOrderHud(player); });
        orderHud.querySelector('.moh-no').addEventListener('click', () => { closeOrder(); render(); });
        orderHud.querySelector('.moh-go').addEventListener('click', () => confirmOrder(player, path));
    }

    // I cursori dei reparti. Senza cavalieri né cannoni alla partenza resta il
    // cursore unico di sempre (fanti, minimo 1); con reparti speciali una riga
    // per reparto, che insieme non superano il tetto dell'ordine (presidio, carico).
    function squadRowsHtml() {
        const multi = order.C > 0 || order.K > 0;
        const riga = (r, lbl, max, min) => '<div class="moh-squad" data-r="' + r + '">' +
            (multi ? '<span class="moh-lbl">' + lbl + '</span>' : '') +
            '<div class="moh-ctl">' +
                '<button type="button" class="moh-btn" data-d="-1">−</button>' +
                '<span class="moh-n"></span>' +
                '<button type="button" class="moh-btn" data-d="1">+</button>' +
            '</div>' +
            '<input type="range" class="moh-range" min="' + min + '" max="' + max + '" value="0">' +
            '</div>';
        if (!multi) return riga('f', '', order.max, 1);
        return (order.F > 0 ? riga('f', '🗡 Fanti', Math.min(order.F, order.max), 0) : '') +
            (order.C > 0 ? riga('c', '🐎 Cavalieri', Math.min(order.C, order.max), 0) : '') +
            (order.K > 0 ? riga('k', '💣 Cannoni', Math.min(order.K, order.max), 0) : '') +
            '<div class="moh-tot"></div>';
    }
    function setSquad(r, v) { squadSet(order, r, v); }

    // LA REGOLA DEI DUE REPARTI, una sola per cursore d'ordine ed elenchi del
    // pannello. `s` = { fanti, cav, F, C, max }: F/C quanti ce ne sono alla
    // partenza, max il tetto dell'ordine (presidio §5, carico della nave §9.2).
    // Regola dell'utente: si può mandare solo l'uno, solo l'altro o entrambi, e
    // sulla nave si scambiano il posto — alzare un reparto oltre il tetto lo
    // PRENDE all'altro invece di bloccarsi; abbassare i cavalieri con la nave
    // piena ridà i posti liberati ai fanti. Abbassare i fanti cala il totale.
    // In partenza può restare un solo cavaliere e nessun fante: il cavaliere è
    // un'unità come un'altra (il motore conta solo il presidio di 1 uomo).
    // I CANNONI (dal ciclo V) sono un terzo reparto, ma restano a casa di default
    // (regola dell'utente): alzare il loro cursore prende posto a fanti e poi a
    // cavalieri, come i cavalieri lo prendono ai fanti; a cannoni=0 il comportamento
    // è identico a prima (budget dei due reparti = s.max intero).
    function squadSet(s, r, v) {
        v = Math.max(0, Math.floor(v || 0));
        const cann = s.cann || 0;
        const budget = Math.max(0, s.max - cann);
        if (r === 'k') {
            const K = s.K || 0;
            s.cann = Math.min(v, K, s.max);
            const nuovoBudget = Math.max(0, s.max - s.cann);
            if (s.fanti + s.cav > nuovoBudget) {
                let over = s.fanti + s.cav - nuovoBudget;
                const f = Math.min(s.fanti, over); s.fanti -= f; over -= f;
                if (over > 0) s.cav = Math.max(0, s.cav - over);
            }
        } else if (r === 'c') {
            const prima = s.cav;
            const pieno = s.fanti + s.cav >= budget;
            s.cav = Math.min(v, s.C, budget);
            if (s.fanti + s.cav > budget) s.fanti = budget - s.cav;
            else if (pieno && s.cav < prima) s.fanti = Math.min(s.F, budget - s.cav);
        } else {
            s.fanti = Math.min(v, s.F, budget);
            if (s.fanti + s.cav > budget) s.cav = budget - s.fanti;
        }
        if (s.fanti + s.cav + (s.cann || 0) < 1) {
            if (r === 'c' && s.C > 0) s.cav = 1;
            else if (r === 'k' && (s.K || 0) > 0) s.cann = 1;
            else if (s.F > 0) s.fanti = 1;
            else if (s.C > 0) s.cav = Math.min(1, s.C);
            else s.cann = Math.min(1, s.K || 0);
        }
        s.n = s.fanti + s.cav + (s.cann || 0);
        return s;
    }
    // Lo stesso gruppo stretto in un tetto più basso (una nave che porta meno
    // di quanti se ne sono scelti): si tolgono prima i fanti, poi i cavalieri,
    // i cannoni per ultimi (sono la scelta esplicita, la più protetta).
    function squadFit(s, tetto) {
        const out = { fanti: s.fanti, cav: s.cav, cann: s.cann || 0 };
        let over = out.fanti + out.cav + out.cann - tetto;
        if (over > 0) { const f = Math.min(out.fanti, over); out.fanti -= f; over -= f; }
        if (over > 0) { const c = Math.min(out.cav, over); out.cav -= c; over -= c; }
        if (over > 0) out.cann = Math.max(0, out.cann - over);
        out.n = out.fanti + out.cav + out.cann;
        return out;
    }

    // I due reparti negli ELENCHI del pannello (bersagli, destinazioni,
    // spedizione col Veliero): due campi numerici, o il campo unico di sempre
    // se alla partenza non ci sono cavalieri. `onChange` si chiama a ogni modifica.
    // Restituisce { el, n(), cav(), fit(tetto) }: `cav()` è undefined senza
    // cavalieri (nessuna scelta da passare al motore).
    // `cannMax` (facoltativo): quanti cannoni possono partire — negli
    // spostamenti solo quelli che non si sono ancora mossi (cannonsFree).
    function squadInputs(path, tetto, onChange, cannMax) {
        const Ktot = R.engine.cann(path);
        const C = R.engine.cav(path), F = R.countPiece(path, 'soldato') - C - Ktot;
        const K = cannMax === undefined ? Ktot : Math.max(0, Math.min(Ktot, cannMax));
        const el = document.createElement('div');
        el.className = 'bp-act-row bp-squad-row';
        if (!C && !K) {
            const input = document.createElement('input');
            input.type = 'number'; input.min = '1'; input.max = String(tetto); input.value = String(tetto);
            el.appendChild(input);
            input.addEventListener('input', () => { if (onChange) onChange(); });
            const n = () => Math.max(0, Math.min(parseInt(input.value, 10) || 0, tetto));
            return { el, n, cav: () => undefined, cann: () => undefined, input,
                fit: (t) => ({ n: Math.min(n(), t), cav: undefined, cann: undefined }) };
        }
        const s = { F, C, K, max: tetto, cav: Math.min(C, tetto), cann: 0 };
        s.fanti = Math.min(F, tetto - s.cav); s.n = s.fanti + s.cav + s.cann;
        const mk = (r, lbl, max) => {
            const w = document.createElement('label');
            w.className = 'bp-squad';
            w.innerHTML = '<span>' + lbl + '</span>';
            const i = document.createElement('input');
            i.type = 'number'; i.min = '0'; i.max = String(max); i.dataset.r = r;
            w.appendChild(i);
            i.addEventListener('input', () => {
                squadSet(s, r, parseInt(i.value, 10) || 0);
                sync();
                if (onChange) onChange();
            });
            el.appendChild(w);
            return i;
        };
        const iF = mk('f', '🗡 Fanti', Math.min(F, tetto));
        const iC = C ? mk('c', '🐎 Cavalieri', Math.min(C, tetto)) : null;
        const iK = K ? mk('k', '💣 Cannoni', Math.min(K, tetto)) : null;
        const sync = () => {
            if (iF.value !== String(s.fanti)) iF.value = String(s.fanti);
            if (iC && iC.value !== String(s.cav)) iC.value = String(s.cav);
            if (iK && iK.value !== String(s.cann)) iK.value = String(s.cann);
        };
        sync();
        return { el, n: () => s.n, cav: () => (C ? s.cav : undefined), cann: () => (K ? s.cann : undefined),
            fit: (t) => squadFit(s, t) };
    }
    // Quanti cavalieri/cannoni sono stati scelti: undefined se non c'era niente
    // da scegliere.
    function squadCav() { return order && order.C > 0 ? order.cav : undefined; }
    function squadCann() { return order && order.K > 0 ? order.cann : undefined; }

    // Solo i numeri: si chiama a ogni tacca del cursore, non deve ricostruire nulla.
    function syncOrderHud() {
        const t = order.target;
        orderHud.querySelectorAll('.moh-squad').forEach(row => {
            const r = row.dataset.r;
            const v = r === 'c' ? order.cav : r === 'k' ? order.cann : order.fanti;
            row.querySelector('.moh-n').textContent = v;
            const range = row.querySelector('.moh-range');
            // La fine della carreggiata è il massimo VERO di quel reparto (regola
            // dell'utente): quanti ce ne sono, entro il tetto dell'ordine. Ci si
            // arriva sempre, perché alzando un reparto i posti si prendono
            // all'altro (squadSet) — una leva ferma a metà mentirebbe.
            if (order.C > 0 || order.K > 0) {
                const top = r === 'c' ? Math.min(order.C, order.max)
                    : r === 'k' ? Math.min(order.K, order.max)
                    : Math.min(order.F, order.max);
                if (range.max !== String(top)) range.max = String(top);
            }
            if (range.value !== String(v)) range.value = String(v);
        });
        const tot = orderHud.querySelector('.moh-tot');
        if (tot) tot.textContent = order.n + (order.n === 1 ? ' uomo' : ' uomini') + ' in tutto';
        const odds = orderHud.querySelector('.moh-odds');
        if (!odds) return;
        if (t.rinforzabile) {
            // Con un alleato davanti la percentuale è una domanda sbagliata: il
            // cursore dice quel che cambia davvero, cioè quanti uomini gli restano.
            odds.textContent = 'Marciando in aiuto: ' + (t.troops + order.n) + ' a presidio, tutti suoi';
            odds.title = '';
            odds.className = 'moh-odds even';
            return;
        }
        const f = forecast(R.engine.path(order.fromId), order.n, t, squadCav(), squadCann());
        // Con la ventura in campo il cursore mostra la banda: è lì che il
        // giocatore decide quanti uomini mandare, ed è lì che deve vedere che
        // quel numero è meno saldo del solito (§5.3).
        const carica = t.decisivo ? ' · decisivo'
            : (chargeNote(t, order.n) ? ' · primo attacco' : '');
        odds.textContent = (f.banda
            ? '~' + f.p + '% di conquista (' + f.min + '–' + f.max + '%)'
            : f.p + '% di conquista') + carica;
        odds.title = [chargeNote(t, order.n), mercNote(f)].filter(Boolean).join(' ');
        odds.className = 'moh-odds ' + (f.p >= 60 ? 'good' : f.p >= 40 ? 'even' : 'bad');
    }

    // La conferma resta: attacco e spostamento non si annullano. Il testo è lo
    // stesso dell'elenco nel pannello — la regola sta in un posto solo, la
    // strada per arrivarci sono due.
    function confirmOrder(player, path) {
        const t = order.target;
        const n = order.n, cav = squadCav(), cann = squadCann();
        if (order.kind === 'sposta') {
            // Meta-fronte alleata lontana: è un corpo di spedizione (resta tuo),
            // non un rinforzo-che-fonde. Il clic sulla mappa deve instradare qui,
            // come il bottone in lista — altrimenti finalMove la rifiuta perché
            // non confinante.
            if (t.soloCorpo) { askSendCorps(player, path, t, n, cav, cann); return; }
            askMove(player, path, t, n, closeOrder, cav, cann, order.gen);
            return;
        }
        askAttack(player, path, t, n, cav, cann);
    }

    // Bersagli della fase in corso: accende le province sulla mappa, disegna le
    // frecce e tiene l'indice per il clic. Gira a ogni render — i bersagli
    // cambiano dopo ogni conquista.
    function syncMapOrders(player) {
        orderTargets = new Map();
        landTargets = new Map();
        const path = selectedProvId ? R.engine.path(selectedProvId) : null;
        const mio = path && R.engine.owner(path) === player.name;
        const f = phase(player);
        const inFase = isPlaying(player) && !player.conquista && viewPhase(player) === f;
        const attivo = mio && inFase;

        // Portata via mare accesa dalla scheda: si guarda e basta, i bersagli
        // della fase tornano appena la si spegne o si sceglie un'altra provincia.
        const mare = seaPreviewOf(player);
        if (mare) {
            R.clearAttackArrows();
            R.markTargets(mare.id, Array.from(R.engine.seaReach(mare.id, R.engine.shipRange(mare.tipo))), 'mare');
            return;
        }

        // SPIE (§9.3): l'unico ordine che non parte da una provincia propria —
        // si sceglie solo la meta. Accendono la mappa mentre si sta scegliendo,
        // e sono tante apposta: quel che si illumina è esattamente l'anello di
        // mondo che non si vede ma si può raggiungere.
        if (inFase && f === 'costruisci' && spyPicking && spyChoices.length) {
            spyChoices.forEach(t => orderTargets.set(t.id, {
                id: t.id, label: t.label, dist: t.dist, kind: 'spia'
            }));
            R.clearAttackArrows();
            R.markTargets(null, spyChoices.map(t => t.id), 'spia');
            return;
        }

        // SPOSTAMENTO, primo clic: finché la partenza non è scelta si accendono
        // le province DA CUI si può muovere. Non entrano in `orderTargets` —
        // sono selezioni, non ordini — quindi il clic segue la strada normale e
        // le arma. È l'unico modo perché il primo clic della fase sia già
        // quello buono invece dell'eredità dell'attacco appena chiuso.
        if (inFase && f === 'sposta' && (player.spostamentiRimasti || 0) > 0 && !moveOriginPath(player)) {
            const origini = GA().moveOrigins(player);
            R.clearAttackArrows();
            R.markTargets(null, origini.map(t => t.id), 'partenza');
            return;
        }

        // SPEDIZIONI IN MARE (§9.2): le coste a portata si cliccano sulla mappa.
        // Scelto l'approdo dal pannello valgono solo quelle, le proprie comprese;
        // altrimenti solo le altrui, e gli ordini della provincia hanno precedenza.
        const inMare = inFase && f === 'attacca' && Array.isArray(player.spedizioni) ? player.spedizioni : [];
        if (!inMare.some(e => e.id === landingExpId)) landingExpId = null;
        inMare.filter(e => !landingExpId || e.id === landingExpId).forEach(exp => {
            GA().expeditionTargets(player, exp).forEach(t => {
                if ((t.mia && !landingExpId) || landTargets.has(t.id)) return;
                landTargets.set(t.id, { exp, t });
            });
        });
        if (landTargets.size && (landingExpId || !attivo)) {
            const ids = Array.from(landTargets.values()).map(x => (x.t.mia ? { id: x.t.id, kind: 'sposta' } : x.t.id));
            R.clearAttackArrows();
            R.markTargets(null, ids, 'attacca', ids.length > ORDER_MAX_MARKS);
            return;
        }

        if (!attivo || (f !== 'attacca' && f !== 'sposta')) {
            R.clearAttackArrows();
            R.clearTargets();
            return;
        }

        let scelti = [];
        if (f === 'attacca' && spareOf(path)) {
            // I bersagli seguono la nave scelta: via terra i confinanti, con uno
            // scafo quel che QUELLO scafo raggiunge (§9.2).
            const targets = GA().attackTargets(player, path.id);
            scelti = attackVessel
                ? targets.filter(t => t.viaMare && t.scafi.indexOf(attackVessel) >= 0)
                : targets.filter(t => !t.viaMare);
            // Accese sono quelle del mezzo scelto, ma il clic vale su tutte:
            // openOrder cambia mezzo da sé.
            targets.forEach(t => orderTargets.set(t.id, t));
        } else if (f === 'sposta' && (player.spostamentiRimasti || 0) > 0 && spareOf(path)) {
            scelti = moveChoices(player, path);
        }

        scelti.forEach(t => orderTargets.set(t.id, t));

        // Un Veliero tocca oltre cento province: accenderle tutte nasconderebbe
        // proprio quel che si vuole vedere. Sopra la soglia niente retino né
        // frecce: solo un contorno leggero, che costa una classe CSS.
        const tante = scelti.length > ORDER_MAX_MARKS;
        // In fase d'attacco la provincia di un ALLEATO si accende d'oro come una
        // meta di spostamento, non d'arancio come un bersaglio: è lì che si
        // marcia in aiuto (§Diplomazia). Il retino dice a colpo d'occhio quali
        // confini sono un fronte e quali no; il cursore d'ordine offre poi le due
        // strade (aiuto o tradimento).
        R.markTargets(path.id,
            scelti.map(t => (t.rinforzabile ? { id: t.id, kind: 'sposta' } : t.id)), f, tante);
        R.showAttackArrows(path.id,
            (tante ? [] : scelti).filter(t => !t.rinforzabile).slice(0, 12).map(t => t.id), f);
    }

    // ---------- esito battaglia ----------

    function caduti(n) { return n ? '−' + n + ' caduti' : 'nessun caduto'; }

    // COME HA RESO LA VENTURA (§5.3). È la sola parte dell'esito che il giocatore
    // non può dedurre da quel che vede: il tiro di tenuta è già stato fatto, e
    // spiega perché una battaglia data per vinta è andata storta (o viceversa).
    // Tesoro della Capitale presa (game-actions.seizeTreasury): "300 monete, 4 legno".
    function tesoroTxt(t) {
        const parti = [];
        if (t.monete) parti.push(t.monete + ' monete');
        Object.keys(t.scorte || {}).forEach(k => parti.push(t.scorte[k] + ' ' + k));
        return esc(parti.join(', ') || 'nulla');
    }
    function esc(s) {
        return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    }
    function mercLine(L) {
        const b = L.battle;
        if (!b || (!b.mercA && !b.mercD)) return '';
        const resa = (rho) => Math.round(rho * 100) + '%';
        const voci = [];
        if (b.mercA) voci.push(b.mercA + ' dei tuoi hanno reso il ' + resa(b.rhoA));
        if (b.mercD) voci.push(b.mercD + ' dei suoi hanno reso il ' + resa(b.rhoD));
        return '<div class="bb-merc">⚑ Ventura in campo: ' + voci.join(' · ') + '.</div>';
    }

    // CAVALLERIA IN CAMPO: quanti per parte e quanto valeva ciascuno. In attacco
    // il valore dipende dalle mura del difensore, ed è la ragione per cui una
    // carica che spazza un campo aperto si infrange su una Città.
    function cavLine(L) {
        const b = L.battle;
        if (!b || (!b.cavA && !b.cavD)) return '';
        const v = (x) => String(x).replace('.', ',');
        const voci = [];
        if (b.cavA) voci.push(b.cavA + ' all\'attacco (' + v(b.kvA) + ' fanti l\'uno' +
            (b.kvA < 1 ? ', frenati dalle mura' : '') + ')');
        if (b.cavD) voci.push(b.cavD + ' in difesa (' + v(b.kvD) + ' l\'uno)');
        return '<div class="bb-merc">🐎 Cavalleria: ' + voci.join(' · ') + '.</div>';
    }

    // CANNONI IN CAMPO (dal ciclo V): quanti per parte e quanto valeva ciascuno.
    // Contro le mura il valore SALE (l'unico reparto che le mura rafforzano).
    function cannLine(L) {
        const b = L.battle;
        if (!b || (!b.cannA && !b.cannD)) return '';
        const v = (x) => String(x).replace('.', ',');
        const voci = [];
        if (b.cannA) voci.push(b.cannA + ' all\'attacco (' + v(b.kvcA) + ' fanti l\'uno' +
            (b.kvcA > 2 ? ', spianano le mura' : '') + ')');
        if (b.cannD) voci.push(b.cannD + ' in difesa (' + v(b.kvcD) + ' l\'uno)');
        return '<div class="bb-merc">💣 Artiglieria: ' + voci.join(' · ') + '.</div>';
    }

    // Rapporto di battaglia: i due schieramenti a confronto, con quanti sono
    // partiti, quanti sono caduti e quanti sono rimasti in piedi. È il posto dove
    // il giocatore torna a leggere con calma quello che sulla mappa è durato 3".
    function renderBattle() {
        const box = $('bp-battle');
        const title = $('bp-battle-title');   // il pulsante esiste solo se c'è una battaglia
        if (!lastBattle || !lastBattle.battle) {
            box.style.display = 'none';
            if (title) title.style.display = 'none';
            return;
        }

        // La scheda è OPZIONALE (richiesta dell'utente): il pulsante c'è sempre
        // che ci sia una battaglia da rivedere, ma il riquadro si apre solo se
        // il giocatore l'ha chiesto. Il click alterna, e ogni nuova battaglia
        // parte da chiuso (run() azzera battleOpen).
        if (title) {
            const inter = lastBattle.battle.intermedio;
            title.style.display = '';
            title.classList.toggle('open', battleOpen);
            title.textContent = (battleOpen ? '▾ ' : '▸ ') + 'Ultima battaglia — ' +
                (inter ? (lastBattle.battle.vittoria ? 'vittoria nel primo attacco' : 'sconfitta nel primo attacco')
                    : lastBattle.battle.attackerWins ? 'conquistata' : 'sconfitta');
            title.onclick = () => { battleOpen = !battleOpen; renderBattle(); };
        }
        if (!battleOpen) { box.style.display = 'none'; return; }

        const L = lastBattle;
        const b = L.battle;
        const vinta = b.attackerWins;
        const inter = !!b.intermedio;
        const odds = Math.round(b.P_A * 100);
        // Il terreno del campo di battaglia: spiega perché quel numero è quello.
        const terreno = terrainTag(L.terreno) ? ' · ' + terrainTag(L.terreno) : '';

        box.style.display = 'block';
        box.className = 'bp-battle ' + ((inter ? b.vittoria : vinta) ? 'win' : 'lose');
        box.innerHTML = `
            <div class="bb-head">
                <span class="bb-verdict">${inter
                    ? (b.vittoria ? '⚔ Vittoria nel primo attacco' : '🛡 Sconfitta nel primo attacco')
                    : vinta ? '⚔ Provincia conquistata' : '🛡 Sconfitta'}</span>
                <button type="button" class="bb-replay" title="Rivedi lo scontro sulla mappa">↺</button>
            </div>
            <div class="bb-route"></div>
            <div class="bb-sides">
                <div class="bb-side att">
                    <div class="bb-who"></div>
                    <div class="bb-n">${L.engaged} <span>impegnati</span></div>
                    <div class="bb-loss${L.perditeAttaccante ? '' : ' none'}">${caduti(L.perditeAttaccante)}</div>
                    <div class="bb-left">${(() => { const s = L.engaged - L.perditeAttaccante; return inter ? s + ' ancora in piedi' : vinta ? s + ' in marcia' : (s > 0 ? s + (s === 1 ? ' ripiega' : ' ripiegano') : 'nessun superstite'); })()}</div>
                </div>
                <div class="bb-mid">vs</div>
                <div class="bb-side def">
                    <div class="bb-who"></div>
                    <div class="bb-n">${L.defTroops} <span>a difesa</span>${L.fort ? '<em> +' + L.fort + '</em>' : ''}</div>
                    <div class="bb-loss${L.perditeDifensore ? '' : ' none'}">${caduti(L.perditeDifensore)}</div>
                    <div class="bb-left">${!L.defTroops ? 'provincia sguarnita' : vinta ? 'annientati' : L.superstiti + ' ancora in piedi'}</div>
                </div>
            </div>
            <div class="bb-odds">
                <div class="bb-bar"><span style="width:${odds}%"></span></div>
                <div class="bb-odds-txt">${inter
                    ? 'se attacchi di nuovo con questi ' + (L.engaged - L.perditeAttaccante) + ': ' + odds + '% di conquista'
                    : 'probabilità che avevi di vincere: ' + odds + '%'}${L.fort ? ' · +' + L.fort + ' di difesa dalle strutture' : ''}${terreno}</div>
            </div>
            ${mercLine(L)}
            ${cavLine(L)}
            ${cannLine(L)}
            ${L.bottino ? '<div class="bb-loot">🪙 Bottino di conquista: +' + L.bottino + ' monete</div>' : ''}
            ${L.battle && L.battle.tesoro ? '<div class="bb-loot">👑 Tesoro della Capitale: +' + tesoroTxt(L.battle.tesoro) + '</div>' : ''}
            ${L.battle && L.battle.eliminato ? '<div class="bb-loot">☠ ' + esc(L.battle.eliminato) + ' non ha più province: esce dal gioco</div>' : ''}
            ${L.conversione ? '<div class="bb-faith">☩ La provincia si converte: ora è ' +
                L.conversione.label + '</div>' : ''}`;

        box.querySelector('.bb-route').textContent = L.fromLabel + ' → ' + L.toLabel;
        box.querySelector('.bb-side.att .bb-who').textContent = L.attaccante;
        box.querySelector('.bb-side.def .bb-who').textContent = L.difensore;
        if (L.coloreAttaccante) box.querySelector('.bb-side.att').style.borderLeftColor = L.coloreAttaccante;
        if (L.coloreDifensore) box.querySelector('.bb-side.def').style.borderLeftColor = L.coloreDifensore;
        box.querySelector('.bb-replay').addEventListener('click', () => {
            R.fitToProvinces([L.fromId, L.toId]);
            R.playBattleFx(L);
        });
    }

    // ---------- costi ed effetti: il pop-up 📜 ----------
    // (richiesta dell'utente) "un pulsante azionabile in qualsiasi momento che
    // esce a pop-up, non che io debba scorrere per trovare e che poi rimane
    // aperto e crea ulteriore confusione": non è più una cartellina in fondo al
    // pannello che scorre, è il pop-up del dock. Si genera solo da aperto, così
    // il pannello non paga a ogni render (anche dei bot) un calcolo che nessuno
    // sta guardando.

    function renderLegend(player) {
        const box = $('bp-legend');
        if (!box) return;
        if (!costsOpen) { box.innerHTML = ''; return; }

        // La legenda si genera da GameRules.COSTS (scontata dalla Festa
        // §Felicità come GameActions.costFor): costi e testo non possono
        // divergere da quelli che la validazione applica davvero.
        const path = selectedProvId ? R.engine.path(selectedProvId) : null;
        const soldiersHere = path ? spareOf(path) : 0;

        box.innerHTML = Object.keys(GR().COSTS).map(type => {
            const cost = GR().costFor(type, player);
            const afford = GR().canAfford(player, cost, soldiersHere);
            const stato = afford.ok
                ? '<div class="bp-legend-state ok">Puoi permettertelo</div>'
                : '<div class="bp-legend-state no">' + capitalize(GR().missingText(afford.missing)) + '</div>';
            return `
            <div class="bp-legend-item">
                <div class="bp-legend-head">
                    <span class="bp-legend-name">${pieceName(type)}</span>
                    <span class="bp-legend-cost">${GR().formatCost(cost)}</span>
                </div>
                <div class="bp-legend-eff">${GR().EFFECTS[type] || ''}</div>
                ${stato}
            </div>`;
        }).join('') +
            '<div class="bp-empty-hint">I costi in soldati si pagano sulla provincia selezionata, ' +
            'e uno resta sempre a presidiarla' +
            (path ? ' (' + R.provinceLabel(path) + ': ' + soldiersHere + ' spendibili su ' +
                R.countPiece(path, 'soldato') + ')' : '') + '.</div>';
    }

    function capitalize(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

    // ---------- render principale ----------

    function snapshotProvinces(player) {
        return R.ownedPaths(player.name).map(path => ({
            id: path.id,
            resource: R.resourceKeyOf(path) || null,
            pieces: R.piecesOf(path)
        }));
    }

    // ---------- diplomazia: il PANNELLO (§Diplomazia) ----------
    // (regola dell'utente) Come i commerci, ma per i PATTI: proporre a un regno
    // con cui CONFINI davvero (vederlo da spia o nave NON basta), vedere i patti attivi e romperli/tradirli,
    // concedere a un partner di attaccare una propria provincia. Le proposte in
    // arrivo hanno già il pop-up a inizio turno; qui restano elencate per
    // decidere con calma. Nessun vincolo di fase: basta il proprio turno.
    // Si può commerciare con un regno se:
    //   1. Confinano via terra ADESSO
    //   2. Hanno confinato negli ultimi CONFINE_TTL turni
    //   3. C'è almeno un patto diplomatico attivo
    // La regola vera (confina ora / di recente / patto) vive in game-actions.js
    // (`canTradeWith`), unica fonte di verità: la usano anche i bot, in bot.js.
    function tradeKingdomsDisponibili(player) {
        return R.players().filter(p => p.id !== player.id && R.ownedPaths(p.name).length &&
            GA().canTradeWith(player, p));
    }

    // I regni che un tuo CORPO DI SPEDIZIONE fronteggia (§Diplomazia): le province
    // nemiche adiacenti alla base ospite. Avere uomini schierati lì ti mette in
    // contatto — e in tensione — con quel regno, anche se nessuna TUA provincia lo
    // tocca ancora. Ritorna { regnoId → soldati del corpo che lo fronteggiano }.
    function corpsFrontContacts(player) {
        const out = {};
        const byName = {};
        R.players().forEach(p => { byName[p.name] = p; });
        (player.corpiSpedizione || []).forEach(c => {
            const host = R.engine.path(c.prov);
            if (!host) return;
            const hostOwner = R.engine.owner(host);
            R.engine.landNeighbors(c.prov).forEach(nid => {
                const np = R.engine.path(nid);
                if (!np) return;
                const own = R.engine.owner(np);
                if (!own || own === player.name || own === hostOwner) return;
                const k = byName[own];
                if (!k) return;                       // neutrali: niente diplomazia
                out[k.id] = (out[k.id] || 0) + (c.soldati || 0);
            });
        });
        return out;
    }

    function diploKingdomsVisibili(player) {
        // §3 ciclo 3 (regola dell'utente, rev.): i regni raggiungibili
        // diplomaticamente sono SOLO quelli con cui si CONFINA DAVVERO — di terra,
        // adesso o in passato (regniConosciuti) — più quelli con cui c'è un patto
        // attivo. VEDERE un regno (nebbia, spia o nave) NON apre la diplomazia:
        // scorgerne i territori da lontano non li rende confinanti, e spia/barca
        // non devono sbloccare araldi e chat privata con chi non tocchi davvero.
        const D = window.Diplomacy;
        const conosciuti = new Set(Array.isArray(player.regniConosciuti) ? player.regniConosciuti : []);
        const fronteggiati = corpsFrontContacts(player);
        const myPaths = R.ownedPaths(player.name);
        const adiacenti = (aId, bId) => R.engine.areLandAdjacent
            ? R.engine.areLandAdjacent(aId, bId)
            : (window.NEIGHBORS_LAND && window.NEIGHBORS_LAND[aId] &&
               (window.NEIGHBORS_LAND[aId].has
                   ? window.NEIGHBORS_LAND[aId].has(bId)
                   : window.NEIGHBORS_LAND[aId].includes(bId)));
        return R.players().filter(p => {
            if (p.id === player.id) return false;
            const paths = R.ownedPaths(p.name);
            if (!paths.length) return false;
            // 1. Già conosciuti (hanno condiviso un confine di terra almeno una volta)
            if (conosciuti.has(p.id)) return true;
            // 2. Patto diplomatico attivo
            if (D && D.pactsWith(player, p.id).length) return true;
            // 3. Confinano di terra ADESSO (prima che l'avanzamento turno li registri)
            if (myPaths.some(pa => paths.some(pb => adiacenti(pa.id, pb.id)))) return true;
            // 4. Un tuo corpo di spedizione lo fronteggia dal fronte alleato
            return !!fronteggiati[p.id];
        });
    }
    // ============================================================
    // I CONFINI COI REGNI DI GIOCATORI — sulla mappa, sempre
    //
    // (richiesta dell'utente) "sulla mappa sempre visibile, sarebbe bello
    // fossero evidenziati i confini con regni di giocatori": le province ALTRUI
    // che toccano le tue si segnano col colore di chi le possiede. Il disegno
    // sta in app.js (Risiko.markBorders, strato #border-marks che resta acceso
    // anche quando cambiano le fasi); QUI si decide solo CHI marcare, perché è
    // la plancia a sapere chi sei e cosa vedi oltre la nebbia.
    //
    // La regola: di norma solo i regni di GIOCATORI — sono quelli con cui si
    // tratta davvero, e accendere tutte le frontiere farebbe luce dappertutto.
    // Col foglio 🕊 aperto si accendono tutte le frontiere in vista (lì stai
    // proprio guardando la politica).
    // ============================================================

    // Le province ALTRUI che toccano le tue, regno per regno: { idRegno: [idProv] }.
    // Serve sia alle schede (quante frontiere avete) sia alla mappa. Le province
    // sotto nebbia non entrano: il confine non deve svelare quel che non vedi.
    function borderMap(player) {
        const mine = R.ownedPaths(player.name);
        const mineIds = new Set(mine.map(p => p.id));
        const byName = {};
        R.players().forEach(p => { byName[p.name] = p; });
        const noFog = !R.visibleProvinces || !R.visibleProvinces();
        const out = {};
        const visti = new Set();
        mine.forEach(p => {
            R.engine.landNeighbors(p.id).forEach(nid => {
                if (mineIds.has(nid) || visti.has(nid)) return;
                if (!noFog && !R.isVisible(nid)) return;
                const np = R.engine.path(nid);
                if (!np) return;
                const altro = byName[R.engine.owner(np)];
                if (!altro || altro.id === player.id) return;
                visti.add(nid);
                (out[altro.id] = out[altro.id] || []).push(nid);
            });
        });
        return out;
    }

    function syncBorderMarks(player) {
        const key = $('map-border-key');
        if (!R.markBorders) return;
        syncBorderKeyCover();
        // In vista generale non c'è un "tuo" confine da segnare.
        if (!player || spectating) {
            R.clearBorders();
            if (key) { key.style.display = 'none'; key.innerHTML = ''; }
            return;
        }
        const confini = borderMap(player);
        const quali = R.players().filter(p => {
            if (!(confini[p.id] || []).length) return false;
            if (openSheet === 'diplomazia') return true;
            return !p.bot;                       // di norma: i regni di GIOCATORI
        });

        const list = [];
        quali.forEach(p => confini[p.id].forEach(id => list.push({ id, color: p.color })));
        R.markBorders(list);

        if (!key) return;
        if (!quali.length) { key.style.display = 'none'; key.innerHTML = ''; return; }
        key.style.display = '';
        key.innerHTML = '<div class="mbk-title">' +
            (openSheet === 'diplomazia' ? 'Confini coi regni in vista' : 'Confini coi regni di giocatori') + '</div>' +
            quali.map(p =>
                '<div class="mbk-row"><span class="mbk-dot" style="background:' + p.color +
                '"></span><span class="mbk-who"></span><span class="mbk-n">' +
                confini[p.id].length + '</span></div>').join('');
        Array.from(key.querySelectorAll('.mbk-who')).forEach((el, i) => { el.textContent = quali[i].name; });
    }

    // ============================================================
    // IL FOGLIO 🕊 DIPLOMAZIA (rivisto il 2026-12-24 come il Mercato)
    //
    // In alto il quadro in cinque numeri; a sinistra la mappa colorata secondo
    // il RAPPORTO, coi fili dei patti; a destra le linguette: i regni (clic =
    // scheda, con tutto quel che si può fare con lui), gli araldi, le guerre.
    //
    // Il livello di rapporto non è un voto calato dall'alto: è la somma dei
    // fatti già scritti nello stato (Diplomacy.standing, unica formula), e la
    // scheda li elenca uno per uno col loro segno.
    // ============================================================
    const PACT_ICO = { alleanza: '🤝', alleanzaTempo: '⏳', nonBelligeranza: '🕊', rinforzi: '🛡', vista: '👁', commercio: '⚖' };
    // UNA lingua sola di colori, su mappa, stemmi ed elenco: verde = amico, rosso =
    // nemico, più scuro = più forte. Chi guarda è bianco, i neutrali grigi, chi non c'entra grigio scuro.
    const REL_COL = { io: '#ffffff', allied: '#3f8a4a', warm: '#a9cf98', neutral: '#cbc8c2', tense: '#e8ab9b', hostile: '#c9503f', guerra: '#7a1512', resto: '#8f8b83' };
    const relColor = r => REL_COL[r.inGuerra ? 'guerra' : r.st.level];
    const isAlliance = p => p.tipo === 'alleanza' || p.tipo === 'alleanzaTempo';
    const relUI = { tab: 'regni', filtro: null };
    const REL_FILTRI = {
        alleanze: { nome: 'Alleanze', cls: 'allied', f: r => r.patti.some(isAlliance) },
        patti: { nome: 'Con un patto', cls: '', f: r => r.patti.length > 0 },
        tesi: { nome: 'Tesi o ostili', cls: 'hostile', f: r => !r.inGuerra && (r.st.level === 'tense' || r.st.level === 'hostile') },
        guerra: { nome: 'In guerra con te', cls: 'guerra', f: r => r.inGuerra }
    };

    // I regni con cui si può trattare, col rapporto: prima gli amici, in fondo i nemici.
    function relationsOf(player) {
        const D = window.Diplomacy;
        const confini = borderMap(player);
        const guerre = (window.Wars && GA() && GA().openWars) ? GA().openWars() : [];
        return diploKingdomsVisibili(player).map(p => {
            const suoi = confini[p.id] || [];
            const inGuerra = !!(guerre.length && window.Wars.atWarBetween(guerre, player.id, p.id));
            return {
                p, confini: suoi, inGuerra, patti: D.pactsWith(player, p.id),
                st: GA().relationOf(player, p)
            };
        }).sort((a, b) => b.st.score - a.st.score);
    }

    function pickDiploTab(player, tab) { relUI.tab = tab; renderDiplomacy(player); renderRelations(player); }
    function pickKingdom(player, id, forza) {
        diploUI.verso = (!forza && relUI.tab === 'regni' && diploUI.verso === id) ? null : id;
        // Il modulo del patto si apre su uno che si può davvero proporre.
        const D = window.Diplomacy, altro = R.players().find(p => p.id === id);
        if (altro && !D.canPropose(player, altro, diploUI.tipo).ok) {
            diploUI.tipo = D.TYPES.find(t => D.canPropose(player, altro, t).ok) || diploUI.tipo;
        }
        // Un regno scelto fuori dal filtro (clic sulla mappa) lo spegne: se no non si vedrebbe.
        if (relUI.filtro && !relationsOf(player).some(r => r.p.id === id && REL_FILTRI[relUI.filtro].f(r))) relUI.filtro = null;
        pickDiploTab(player, 'regni');
        const on = document.querySelector('#bp-relations .rel-card.open');
        if (on) on.scrollIntoView({ block: 'start' });
    }

    function renderRelations(player) {
        const box = $('bp-relations');
        if (!box || openSheet !== 'diplomazia') return;
        const rel = relationsOf(player);
        const guerre = diploWars(player);
        const attesa = (player.pattiProposte || []).length + GA().helpInbox(player).length;

        // --- il quadro ---
        // Le caselle sono FILTRI (regola dell'utente 2026-12-24: cliccabile = filtra,
        // se no è solo un numero): un clic restringe elenco e mappa, un altro li
        // riapre. Un filtro rimasto vuoto si spegne da sé.
        const quanti = {};
        Object.keys(REL_FILTRI).forEach(k => { quanti[k] = rel.filter(REL_FILTRI[k].f).length; });
        if (relUI.filtro && !quanti[relUI.filtro]) relUI.filtro = null;
        const strip = $('bp-diplo-strip');
        strip.innerHTML = '';
        const tessera = (tag, nome, n, cls) => {
            const b = document.createElement(tag);
            b.className = 'sm-tile rel-tile ' + (n ? cls : 'zero');
            b.innerHTML = '<div class="sm-tile-num"><b>' + n + '</b></div><div class="sm-tile-n">' + nome + '</div>';
            strip.appendChild(b);
            return b;
        };
        Object.keys(REL_FILTRI).forEach(k => {
            const F = REL_FILTRI[k], on = relUI.filtro === k, b = tessera('button', F.nome, quanti[k], F.cls);
            b.type = 'button';
            b.disabled = !quanti[k];
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
            b.title = !quanti[k] ? '' : on ? 'Mostra di nuovo tutti i regni' : 'Mostra solo questi regni';
            b.addEventListener('click', () => {
                relUI.filtro = on ? null : k;
                diploUI.verso = null;
                pickDiploTab(player, 'regni');
            });
        });
        tessera('div', 'Araldi in attesa', attesa, 'hot');
        const visti = relUI.filtro ? rel.filter(REL_FILTRI[relUI.filtro].f) : rel;
        sheetTabs($('bp-diplo-tabs'), [['regni', 'Regni', 0], ['araldi', 'Araldi', attesa], ['guerre', 'Guerre', guerre.length]],
            relUI.tab, id => pickDiploTab(player, id));

        renderDiploMap(player, rel, visti);

        // --- l'elenco: una riga a regno, la scheda si apre sotto ---
        box.innerHTML = '';
        if (relUI.tab !== 'regni') return;
        if (!rel.length) {
            box.innerHTML = '<div class="bp-empty-hint">Nessun regno in vista con cui trattare. ' +
                'Chi confina con te compare da sé; per gli altri manda una nave (linguetta Araldi).</div>';
            return;
        }
        const myTurn = isPlaying(player);
        visti.forEach(r => box.appendChild(relationCard(player, r, myTurn)));
    }

    // `rel` = tutti i regni in contatto (la mappa inquadra sempre quelli), `visti` =
    // quelli che passano il filtro: gli altri restano grigio scuro, senza stemma né filo.
    function renderDiploMap(player, rel, visti) {
        const fr = mapFrame($('bp-diplo-map'), id => {
            const p = currentPlayer(), path = R.engine.path(id);
            const chi = path && R.isVisible(id) && R.players().find(x => x.name === R.engine.owner(path));
            if (p && chi && diploKingdomsVisibili(p).some(x => x.id === chi.id)) pickKingdom(p, chi.id, true);
        });
        const map = fr.map, per = {};
        visti.forEach(r => { per[r.p.name] = r; });
        const nomi = new Set(rel.map(r => r.p.name));
        const scelto = rel.find(r => r.p.id === diploUI.verso);
        const fronte = new Set(scelto ? scelto.confini : []);
        map.paint(p => {
            const nome = R.engine.owner(p), lab = R.provinceLabel(p);
            if (nome === player.name) return { fill: REL_COL.io, cls: 'mia', title: lab + ' · il tuo regno' };
            if (!R.isVisible(p.id)) return { fill: REL_COL.resto, title: '' };
            const r = per[nome];
            if (!r) return { fill: REL_COL.resto, title: lab + (nome ? ' · ' + nome + (nomi.has(nome) ? '' : ', non in contatto') : '') };
            return { fill: relColor(r), cls: fronte.has(p.id) ? 'fronte' : (r === scelto ? 'scelta' : ''), title: lab + ' · ' + nome + ' · ' + r.st.label };
        });

        // Dove sta un regno: la Capitale se la si vede, se no la provincia vista
        // più vicina al centro di quelle viste. Niente in vista = niente stemma.
        const sede = p => {
            const viste = R.ownedPaths(p.name).filter(x => R.isVisible(x.id));
            const cap = R.getCapitalPathFor(p);
            if (cap && viste.indexOf(cap) >= 0) return mapCenter(cap.id);
            const cs = viste.map(x => mapCenter(x.id)).filter(Boolean);
            if (!cs.length) return null;
            const m = { x: cs.reduce((s, c) => s + c.x, 0) / cs.length, y: cs.reduce((s, c) => s + c.y, 0) / cs.length };
            return cs.sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y))[0];
        };
        const casa = sede(player), rotte = new Set(GA().routesOf(player).map(r => String(r.conId)));
        const ids = R.ownedPaths(player.name).map(p => p.id);
        const segni = [];
        rel.forEach(r => {
            const c = sede(r.p);
            if (!c) return;
            R.ownedPaths(r.p.name).forEach(p => { if (R.isVisible(p.id)) ids.push(p.id); });
            if (visti.indexOf(r) < 0) return;
            const titolo = r.p.name + ' · ' + r.st.label + (r.patti.length ? ' · ' + r.patti.map(p => window.Diplomacy.LABEL[p.tipo]).join(', ') : '');
            const vai = () => pickKingdom(player, r.p.id, true);
            if (casa && (r.patti.length || r.inGuerra)) {
                // Un filo appena curvo, così due regni sulla stessa linea non si coprono.
                const mx = (casa.x + c.x) / 2 + (c.y - casa.y) * 0.12, my = (casa.y + c.y) / 2 - (c.x - casa.x) * 0.12;
                map.line({ d: 'M' + casa.x + ',' + casa.y + 'Q' + mx + ',' + my + ' ' + c.x + ',' + c.y,
                    cls: 'patto' + (r.inGuerra ? ' guerra' : r.patti.some(isAlliance) ? '' : ' minore'),
                    color: r.inGuerra ? '#c0261c' : r.patti.some(isAlliance) ? '#24642f' : '#f7efdc', title: titolo, onClick: vai });
            }
            const ico = (r.inGuerra ? ['⚔'] : []).concat(r.patti.map(p => PACT_ICO[p.tipo] || '•'), rotte.has(String(r.p.id)) ? ['🐫'] : []);
            segni.push({ x: c.x, y: c.y, px: 40, max: 13, cls: 'regno' + (r === scelto ? ' on' : ''), title: titolo, onClick: vai,
                html: '<circle r="18" style="stroke:' + relColor(r) + '"/><g transform="translate(-12 -13)">' + flagHTML(r.p.name, r.p.color, 24) + '</g>' +
                    (ico.length ? '<rect class="pill" x="' + -(ico.length * 9 + 4) + '" y="19" width="' + (ico.length * 18 + 8) + '" height="20" rx="10"/><text y="33.5">' + ico.join(' ') + '</text>' : '') });
        });
        if (casa) map.mark({ x: casa.x, y: casa.y, px: 40, max: 13, cls: 'regno io', title: 'Il tuo regno',
            html: '<circle r="18" style="stroke:#2b2118"/><g transform="translate(-12 -13)">' + flagHTML(player.name, player.color, 24) + '</g>' });
        segni.forEach(s => map.mark(s));

        fr.key.innerHTML = [['io', 'tu'], ['allied', 'alleati'], ['warm', 'amichevoli'], ['neutral', 'neutrali'], ['tense', 'tesi'], ['hostile', 'ostili'], ['guerra', 'in guerra'], ['resto', 'altre terre']]
            .map(([k, t]) => '<span><i style="background:' + REL_COL[k] + '"></i>' + t + '</span>').join('') +
            '<span><i class="k-lega"></i>alleanza</span><span><i class="k-patto"></i>altro patto</span>';
        map.fit(ids, 'd' + player.id);
        map.done();
    }

    function relationCard(player, rel, myTurn) {
        const D = window.Diplomacy;
        const altro = rel.p, st = rel.st, confini = rel.confini, patti = rel.patti;
        const aperta = diploUI.verso === altro.id;
        const card = document.createElement('div');
        card.className = 'rel-card' + (aperta ? ' open' : '');
        card.style.borderLeftColor = relColor(rel);

        // --- la riga: chi è, come sta il rapporto, cosa vi lega ---
        const head = document.createElement('button');
        head.type = 'button';
        head.className = 'rel-head';
        head.setAttribute('aria-expanded', aperta ? 'true' : 'false');
        head.innerHTML =
            '<span class="rel-flag">' + flagHTML(altro.name, altro.color) + '</span>' +
            '<span class="rel-name"></span><span class="rel-icos">' + patti.map(p =>
                '<span title="' + escHTML(D.LABEL[p.tipo]) + '">' + (PACT_ICO[p.tipo] || '•') + '</span>').join('') + '</span>' +
            '<span class="rel-level l-' + (rel.inGuerra ? 'guerra' : st.level) + '">' + (rel.inGuerra ? '⚔ In guerra' : st.label) + '</span>' +
            '<span class="rel-score">' + (st.score > 0 ? '+' : '') + st.score + '</span>';
        head.querySelector('.rel-name').textContent = altro.name;
        head.addEventListener('click', () => pickKingdom(player, altro.id));
        card.appendChild(head);
        if (!aperta) return card;

        // Barra con lo zero al centro: a destra la fiducia, a sinistra il rancore.
        const largo = Math.min(50, Math.abs(st.score) / 2);
        const bar = document.createElement('div');
        bar.className = 'rel-bar';
        bar.innerHTML = '<span class="zero"></span><span class="fill ' +
            (st.score >= 0 ? 'pos' : 'neg') + '" style="' +
            (st.score >= 0 ? 'left:50%;width:' : 'right:50%;width:') + largo + '%"></span>';
        card.appendChild(bar);

        // --- i numeri secchi ---
        const viste = R.ownedPaths(altro.name).filter(p => R.isVisible(p.id)).length;
        const bot = (window.Bot && altro.bot) ? window.Bot.strategyOf(altro) : null;
        const facts = document.createElement('div');
        facts.className = 'rel-facts';
        facts.innerHTML = '<span class="f"><b class="chi"></b></span>' +
            '<span class="f">province viste <b>' + viste + '</b></span>' +
            '<span class="f">confini con te <b>' + confini.length + '</b></span>';
        facts.querySelector('.chi').textContent = bot ? (bot.nome || 'IA') : 'giocatore';
        card.appendChild(facts);

        // --- PERCHÉ il rapporto è quello: i fatti, col loro segno ---
        const why = document.createElement('div');
        why.className = 'rel-why';
        if (!st.why.length) {
            why.innerHTML = '<div class="w">Nessun precedente fra voi: finora vi siete solo guardati.</div>';
        } else {
            why.innerHTML = st.why.map(w =>
                '<div class="w ' + (w.delta >= 0 ? 'pos' : 'neg') + '"><b>' +
                (w.delta > 0 ? '+' : '') + w.delta + '</b><span></span></div>').join('');
            Array.from(why.querySelectorAll('.w span'))
                .forEach((el, i) => { el.textContent = st.why[i].txt; });
        }
        card.appendChild(why);

        // --- i patti in essere, con il loro scioglimento ---
        if (patti.length) {
            const pacts = document.createElement('div');
            pacts.className = 'rel-pacts';
            patti.forEach(p => {
                const chip = document.createElement('span');
                chip.className = 'rel-pact';
                chip.innerHTML = '<span class="lab"></span>' +
                    (p.scad != null ? ' <span class="exp">scade al turno ' + p.scad + '</span>' : '');
                chip.querySelector('.lab').textContent = (PACT_ICO[p.tipo] || '') + ' ' + (D.LABEL[p.tipo] || p.tipo);
                const rq = dissolveRequestButton(player, altro, p, myTurn, { label: '🕊 Chiedi di sciogliere', className: '' });
                if (rq) chip.appendChild(rq);
                chip.appendChild(breakPactButton(player, altro, p, myTurn, { label: '✕', className: '' }));
                pacts.appendChild(chip);
            });
            card.appendChild(pacts);
        }

        // --- proporre un patto, senza lasciare la scheda ---
        if (D.TYPES.some(t => D.canPropose(player, altro, t).ok)) card.appendChild(pactProposal(player, altro, myTurn));

        // Concessione d'attacco: se c'è un patto di non aggressione, puoi
        // permettere al partner di colpire UNA tua provincia senza rottura.
        if (D.grantsNonAggression(player, altro)) card.appendChild(diploConsentRow(player, altro, myTurn));

        if (D.allowsReinforce(player, altro)) {
            // ACCESSO MILITARE: con l'alleanza (o il patto dei rinforzi) puoi
            // CHIEDERGLI uomini, dicendo dove servono. È l'altra metà di quel
            // privilegio — mandare si fa dalla mappa, in fase d'attacco.
            card.appendChild(diploHelpRow(player, altro, myTurn));

            // MOSTRA FRONTE (§Diplomazia): a un alleato puoi aprire il tuo confine
            // con un nemico, così lui può inviarti un corpo di spedizione su quelle
            // province. Concessione unilaterale, un clic per aprire/chiudere.
            const nemici = GA().frontEnemies(player, altro.id);
            const aperti = new Set(GA().frontsShownTo(player, altro.id));
            const fronts = document.createElement('div');
            fronts.className = 'rel-fronts';
            const hint = document.createElement('div');
            hint.className = 'rel-fronts-hint';
            // L'unione di nemici confinanti ora + fronti già aperti (un nemico
            // potrebbe non confinare più ma restare aperto finché non lo chiudi).
            const tutti = Array.from(new Set(nemici.concat(Array.from(aperti))));
            hint.textContent = tutti.length
                ? '⚔ Mostra a ' + altro.name + ' un tuo fronte: potrà inviarti un corpo di spedizione lì.'
                : 'Non confini con nessun nemico: nessun fronte da mostrare a ' + altro.name + '.';
            fronts.appendChild(hint);
            tutti.forEach(nome => {
                const on = aperti.has(nome);
                const b = document.createElement('button');
                b.type = 'button';
                b.className = 'bp-mini rel-front' + (on ? ' on' : '');
                b.textContent = (on ? '✓ ' : '+ ') + nome;
                b.title = on ? 'Chiudi il fronte con ' + nome : 'Apri il fronte con ' + nome + ' a ' + altro.name;
                if (!myTurn) b.disabled = true;
                b.addEventListener('click', () => {
                    run(on ? GA().hideFront(player, altro.id, nome)
                           : GA().showFront(player, altro.id, nome));
                });
                fronts.appendChild(b);
            });
            card.appendChild(fronts);
        }

        // --- scorciatoie ---
        const acts = document.createElement('div');
        acts.className = 'rel-acts';
        const azione = (testo, titolo, fn) => {
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'bp-mini'; b.textContent = testo; b.title = titolo;
            b.addEventListener('click', fn);
            acts.appendChild(b);
        };
        // Filo privato con questo regno (proposta dell'utente: la chat privata si
        // sblocca in diplomazia). Coi regni umani è una chat vera, coi regni-bot
        // un canale su cui ribattono in personalità.
        azione('💬 Messaggio privato', 'Apri la chat sul filo riservato con ' + altro.name, () => openChatWith(altro));
        if (GA().canTradeWith(player, altro) && GA().hasMarket(player)) {
            azione('⚖ Proponi uno scambio', 'Apre il Mercato, già intestato a ' + altro.name, () => {
                tradeUI.verso = altro.id; marketUI.tab = 'banco'; showSheet('mercato');
            });
        }
        if (confini.length) {
            azione('🔍 Vedi il confine', 'Chiude il foglio e inquadra la frontiera fra voi', () => {
                showSheet(null);
                R.fitToProvinces(confini);
            });
        }
        card.appendChild(acts);
        return card;
    }

    // Un regno, un patto a scelta: le tessere dicono subito quali sono possibili.
    function pactProposal(player, altro, myTurn) {
        const D = window.Diplomacy;
        const box = document.createElement('div');
        box.className = 'rel-propose';
        box.innerHTML = '<div class="rel-sub">Proponi un patto</div>';
        const griglia = document.createElement('div');
        griglia.className = 'rel-types';
        D.TYPES.forEach(t => {
            const ok = D.canPropose(player, altro, t).ok;
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'rel-type' + (t === diploUI.tipo ? ' on' : '') + (ok ? '' : ' no');
            b.setAttribute('aria-pressed', t === diploUI.tipo ? 'true' : 'false');
            b.textContent = PACT_ICO[t] + ' ' + D.LABEL[t];
            b.addEventListener('click', () => { diploUI.tipo = t; renderRelations(player); });
            griglia.appendChild(b);
        });
        box.appendChild(griglia);
        // Una riga che dice cosa concede e cosa costa romperlo.
        const nota = document.createElement('div');
        nota.className = 'bp-trade-cost';
        nota.textContent = pactGrantText(diploUI.tipo) + ' ' +
            (D.costsPrestige(diploUI.tipo) ? 'Rottura: −' + D.BREAK_PRESTIGE + ' prestigio.' : 'Rottura: gratis.');
        box.appendChild(nota);
        const chk = D.canPropose(player, altro, diploUI.tipo);
        const why = myTurn ? (chk.ok ? null : chk.msg) : 'Solo nel tuo turno.';
        box.appendChild(actionButton('Invia l\'araldo', null, why ? shorten(why) : null,
            () => run(GA().proposePact(player, altro.id, diploUI.tipo))));
        return box;
    }

    // «Chiedi lo scioglimento»: solo per le alleanze piene. È la via diplomatica
    // per lasciarle senza perdere prestigio — l'alleato riceve un avviso e decide.
    function dissolveRequestButton(player, altro, pact, myTurn, opts) {
        const D = window.Diplomacy;
        if (!D.costsPrestige(pact.tipo) || !altro) return null;
        const o = opts || {};
        const inviata = GA().dissolveRequested && GA().dissolveRequested(player, altro.id, pact.tipo);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = o.className === undefined ? 'bp-mini' : o.className;
        b.textContent = inviata ? '🕊 Richiesta inviata' : (o.label || '🕊 Chiedi scioglimento');
        b.title = 'Chiedilo all\'alleato: se accetta, l\'alleanza cade senza perdere prestigio';
        b.disabled = !myTurn || !!inviata;
        b.addEventListener('click', () => run(GA().requestDissolve(player, altro.id, pact.tipo)));
        return b;
    }

    // Il bottone che SCIOGLIE un patto. Vive in un posto solo perché sta in due:
    // sulla scheda del regno (foglio 🕊) e fra gli araldi. Rompere un'ALLEANZA
    // costa prestigio e quindi passa da una conferma; i patti leggeri no.
    function breakPactButton(player, altro, pact, myTurn, opts) {
        const D = window.Diplomacy;
        const o = opts || {};
        const tradisci = D.costsPrestige(pact.tipo);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = o.className === undefined ? 'bp-mini' : o.className;
        b.textContent = o.label ||
            ((tradisci ? '⚔ Sciogli ' : '✕ Sciogli ') + (D.LABEL[pact.tipo] || pact.tipo).toLowerCase());
        b.title = tradisci
            ? 'Rompere un\'alleanza costa −' + D.BREAK_PRESTIGE + ' prestigio'
            : 'Si scioglie senza costo';
        b.disabled = !myTurn || !altro;
        b.addEventListener('click', () => {
            if (!altro) return;
            if (!tradisci) { run(GA().breakPact(player, altro.id, pact.tipo, {})); return; }
            R.confirm({
                title: 'Sciogliere l\'alleanza?',
                text: 'Rompere il patto con ' + altro.name + ' ti costa −' +
                    D.BREAK_PRESTIGE + ' prestigio. Procedo?',
                ok: 'Rompi il patto', cancel: 'Lascia stare', tone: 'danger'
            }, () => run(GA().breakPact(player, altro.id, pact.tipo, {})));
        });
        return b;
    }

    // ============================================================
    // 💬 CHAT fra i giocatori (proposta dell'utente)
    //
    // Un canale di TUTTI e un filo PRIVATO per regno, per rendere viva l'attesa
    // fra i turni. Il trasporto è la collezione `chat` di sync.js (non è stato di
    // gioco, come la presenza): ogni player scrive dal proprio browser. Le voci
    // dei bot arrivano dallo stesso canale (le scrive il browser dell'admin che
    // muove i bot), marcate come battute d'atmosfera — e mai col nome di una
    // provincia, per non far trapelare la nebbia.
    //
    // L'instradamento è per NOME di regno: un messaggio privato porta `to` (il
    // destinatario) accanto a `regno` (il mittente); il filo fra me e X sono i
    // messaggi in cui uno dei due è `regno` e l'altro `to`.
    // ============================================================

    // IL PAPA (regola dell'utente): non è un regno — è solo una voce in chat, che
    // l'admin presta dall'editor (js/pope-chat.js). Scrive in privato a OGNI regno,
    // confini o no, quindi il suo filo è sempre in elenco e ogni regno può
    // rispondergli lì. Il nome fa da chiave del filo come per i regni (`regno`/`to`),
    // e `papa:true` marca entrambi i versi: i bot non gli rispondono.
    const PAPA = 'Il Papa';
    const PAPA_CHAN = 'priv:' + PAPA;

    // Un regno MUSULMANO non si rivolge al Papa di sua iniziativa (regola
    // dell'utente: Mori, Abbasidi, Selgiuchidi): il filo gli compare solo quando
    // il Papa gli ha scritto, e da lì può rispondere. La fede è quella che pesa
    // sui patti (Bot.faithFamilyOf), così vale anche prima della Capitale.
    function papaReachable(me) {
        const fam = (window.Bot && Bot.faithFamilyOf) ? Bot.faithFamilyOf(me) : null;
        if (fam !== 'musulmani') return true;
        return chatMessages.some(m => m.regno === PAPA && m.to === me.name);
    }

    // CHAT DI GUERRA (§Guerra): un canale di gruppo per ogni schieramento di
    // una guerra dichiarata — capo e alleati dello stesso lato. Il messaggio
    // porta `gruppo` = '<idGuerra>:<lato>' e `gruppoIds` (chi era schierato
    // quando è stato scritto): lo legge chi è nel lato adesso o chi c'era allora.
    function warGroupMember(gruppo, me) {
        const i = String(gruppo).lastIndexOf(':');
        const wid = gruppo.slice(0, i), lato = gruppo.slice(i + 1);
        const ga = GA();
        const w = ga && ga.allWars ? ga.allWars().find(x => String(x.id) === wid) : null;
        return !!(w && window.Wars && window.Wars.sideOf(w, me.id) === lato);
    }
    function chatVisibleTo(m, me) {
        if (m.gruppo) {
            return m.regno === me.name ||
                (Array.isArray(m.gruppoIds) && m.gruppoIds.some(id => String(id) === String(me.id))) ||
                warGroupMember(m.gruppo, me);
        }
        // Un messaggio globale (senza `to`) lo vedono tutti; un privato solo i due
        // capi del filo.
        return !m.to || m.to === me.name || m.regno === me.name;
    }
    function chatChannelOf(m, me) {
        if (m.gruppo) return 'grp:' + m.gruppo;
        if (!m.to) return 'all';
        return 'priv:' + (m.regno === me.name ? m.to : m.regno);
    }
    function warOfChannel(key) {
        if (!key || key.indexOf('grp:') !== 0) return null;
        const g = key.slice(4), i = g.lastIndexOf(':');
        const ga = GA();
        const w = ga && ga.allWars ? ga.allWars().find(x => String(x.id) === g.slice(0, i)) : null;
        return w ? { w, lato: g.slice(i + 1), gruppo: g } : { w: null, lato: g.slice(i + 1), gruppo: g };
    }
    function warGroupLabel(w, lato) {
        const nemico = R.players().find(p => String(p.id) === String(window.Wars.leaderOf(w, window.Wars.other(lato))));
        const mio = warSideName(w, lato);
        return '⚔ ' + (mio.indexOf('Alleanza ') === 0 ? mio : 'Alleati contro ' + (nemico ? nemico.name : '?'));
    }
    function channelKingdom(key) {
        if (!key || key.indexOf('priv:') !== 0) return null;
        const name = key.slice(5);
        return R.players().find(p => p.name === name) || null;
    }
    // Quando è stato scritto un messaggio: il TURNO, non l'ora (regola
    // dell'utente). I messaggi scritti prima del 2026-11-26 non hanno il turno
    // salvato: per quelli si mostra il giorno.
    let chatOlderBusy = false;
    let chatOlderErr = false;     // l'ultimo carico è fallito: il bottone lo dice
    let chatKeepScroll = null;    // distanza dal fondo da ripristinare dopo il carico
    function loadOlderChatMessages() {
        if (chatOlderBusy || typeof MultiplayerSync === 'undefined' || !MultiplayerSync.loadOlderChat) return;
        const log = $('chat-log');
        chatOlderBusy = true;
        const me = currentPlayer();
        if (me) renderChat(me);
        MultiplayerSync.loadOlderChat().then(r => {
            chatOlderBusy = false;
            chatOlderErr = !!(r && r.error);
            if (log) chatKeepScroll = log.scrollHeight - log.scrollTop;
            const cur = currentPlayer();
            if (cur) renderChat(cur);
        });
    }
    if ($('chat-log')) {
        $('chat-log').addEventListener('click', (e) => {
            if (e.target.closest && e.target.closest('.chat-older')) loadOlderChatMessages();
        });
    }

    function chatTime(m) {
        if (m && typeof m.turno === 'number') {
            const anno = (window.Chronicle && Chronicle.yearOfTurn) ? Chronicle.yearOfTurn(m.turno) : null;
            return 'turno ' + m.turno + (anno ? ' · ' + anno : '');
        }
        if (!m || !m.ts) return '';
        const d = new Date(m.ts);
        const p = n => String(n).padStart(2, '0');
        return p(d.getDate()) + '/' + p(d.getMonth() + 1);
    }

    // I canali: Tutti + un filo privato per ogni regno VISIBILE governato da una
    // persona (coi bot non si chatta in privato — non rispondono). Il canale
    // aperto resta in elenco anche se il regno è uscito di vista, per rileggerne
    // lo storico.
    function chatChannels(me) {
        const chans = [{ key: 'all', label: '🌍 Tutti', color: null }];
        if (papaReachable(me)) chans.push({ key: PAPA_CHAN, label: '✝ ' + PAPA, color: null, papa: true });
        // Un filo privato per OGNI regno visibile, esattamente come la diplomazia
        // (regola dell'utente): coi regni umani è una chat vera, coi regni-bot è
        // un canale su cui rispondono in personalità (vedi maybeBotReplyPrivate).
        // Un canale di gruppo per ogni guerra in cui sono schierato.
        const ga = GA();
        if (ga && ga.openWars && window.Wars) {
            ga.openWars().forEach(w => {
                const lato = window.Wars.sideOf(w, me.id);
                if (!lato) return;
                chans.push({ key: 'grp:' + w.id + ':' + lato, label: warGroupLabel(w, lato), color: null, war: true });
            });
        }
        diploKingdomsVisibili(me).forEach(p => {
            chans.push({ key: 'priv:' + p.name, label: p.name, color: p.color });
        });
        // Un filo che ha già messaggi resta raggiungibile anche se quel regno è
        // fuori vista: se no un privato arrivato da lontano non si leggerebbe mai.
        const keys = new Set([chatChannel]);
        chatMessages.forEach(m => { if ((m.to || m.gruppo) && chatVisibleTo(m, me)) keys.add(chatChannelOf(m, me)); });
        keys.forEach(key => {
            if (key === 'all' || chans.some(c => c.key === key)) return;
            if (key.indexOf('grp:') === 0) {
                // Guerra finita: il canale resta per rileggerlo, col nome scritto nei messaggi.
                const m = chatMessages.find(x => x.gruppo && 'grp:' + x.gruppo === key && x.gruppoNome);
                chans.push({ key, label: '⚔ ' + (m ? m.gruppoNome : 'Alleati di guerra'), color: null, war: true });
                return;
            }
            const k = channelKingdom(key);
            if (k && k.id !== me.id) chans.push({ key, label: k.name, color: k.color });
        });
        return chans;
    }

    // Il "letto" è PER REGNO (chi gioca più regni dallo stesso browser non li
    // confonde) e per canale; 'dock' è l'ultima volta che il foglio chat è stato
    // aperto. Le chiavi vecchie senza regno valgono da ripiego, così dopo
    // l'aggiornamento non si riaccende tutto lo storico.
    function seenAt(me, key) {
        const k = me.id + '|' + key;
        return (k in chatSeen) ? chatSeen[k] : (chatSeen[key] || 0);
    }

    function chatUnread(me) {
        const map = {};
        let total = 0;
        const dockSeen = seenAt(me, 'dock');
        chatMessages.forEach(m => {
            if (!chatVisibleTo(m, me) || m.regno === me.name) return;   // i miei non contano
            const key = chatChannelOf(m, me);
            const ts = m.ts || 0;
            if (ts > seenAt(me, key)) map[key] = (map[key] || 0) + 1;
            // Il pallino del dock conta il nuovo da quando la chat è stata APERTA,
            // non il non letto di ogni canale: aperta la chat, il richiamo ha fatto
            // il suo lavoro e i pallini dei canali dicono dove guardare.
            if (ts > Math.max(dockSeen, seenAt(me, key))) total++;
        });
        return { map, total };
    }

    function updateChatBadge(me) {
        const badge = $('dock-badge-chat');
        if (!badge) return;
        const total = me ? chatUnread(me).total : 0;
        badge.textContent = total;
        badge.style.display = total ? '' : 'none';
    }

    // Segna letto solo il LEGITTIMO giocatore (regola dell'utente): un admin che
    // sbircia col 👁 un regno preso da un giocatore lascia i pallini come stanno.
    function markChatSeen(channel, me) {
        if (!ownsBoard(me)) return;
        let latest = 0, latestAll = 0;
        chatMessages.forEach(m => {
            if (!chatVisibleTo(m, me)) return;
            const ts = m.ts || 0;
            latestAll = Math.max(latestAll, ts);
            if (chatChannelOf(m, me) === channel) latest = Math.max(latest, ts);
        });
        let changed = false;
        const bump = (key, ts) => {
            if (ts > seenAt(me, key)) { chatSeen[me.id + '|' + key] = ts; changed = true; }
        };
        bump(channel, latest);
        bump('dock', latestAll);
        if (changed) {
            try { localStorage.setItem('risiko_chat_seen', JSON.stringify(chatSeen)); } catch (e) { /* privato */ }
        }
    }

    function renderChat(me) {
        if (!me) return;
        // Il pallino sul dock si aggiorna SEMPRE, anche a foglio chiuso: è l'unico
        // richiamo quando la chat è nascosta.
        updateChatBadge(me);
        if (openSheet !== 'chat') return;

        const { map: unreadByChan } = chatUnread(me);
        const chans = chatChannels(me);
        if (!chans.some(c => c.key === chatChannel)) chatChannel = 'all';

        // --- barra dei canali ---
        const cbox = $('chat-channels');
        if (cbox) {
            cbox.innerHTML = chans.map(c => {
                const n = (c.key !== chatChannel) ? (unreadByChan[c.key] || 0) : 0;
                return '<button type="button" class="chat-chan' + (c.key === chatChannel ? ' on' : '') + (c.papa ? ' papa' : '') +
                    '" data-chan="' + c.key + '">' +
                    (c.color ? '<span class="chat-chan-flag">' + flagHTML(c.label, c.color) + '</span>' : '') +
                    '<span class="chat-chan-lab"></span>' +
                    (n ? '<span class="chat-chan-badge">' + n + '</span>' : '') +
                    '</button>';
            }).join('');
            const labs = cbox.querySelectorAll('.chat-chan-lab');
            chans.forEach((c, i) => { if (labs[i]) labs[i].textContent = c.label; });
        }

        // --- messaggi del canale aperto ---
        const log = $('chat-log');
        if (log) {
            const msgs = chatMessages.filter(m => chatVisibleTo(m, me) && chatChannelOf(m, me) === chatChannel);
            // STORICO A RICHIESTA: si aprono gli ultimi messaggi; i precedenti
            // si caricano col bottone in cima (sync.js, loadOlderChat). Si resta
            // sulla posizione di lettura invece di saltare in fondo.
            const hasOlder = typeof MultiplayerSync !== 'undefined' && MultiplayerSync.chatHasOlder
                && MultiplayerSync.chatHasOlder();
            const olderBtn = hasOlder
                ? '<button type="button" class="chat-older"' + (chatOlderBusy ? ' disabled' : '') + '>'
                    + (chatOlderBusy ? 'Carico…' : chatOlderErr ? '⚠ Non caricati — tocca per riprovare' : '↑ Mostra messaggi precedenti') + '</button>'
                : '';
            const keepPos = chatKeepScroll;
            chatKeepScroll = null;
            if (!msgs.length) {
                log.innerHTML = olderBtn + '<div class="chat-empty">' +
                    (chatChannel === 'all'
                        ? 'Ancora nessun messaggio. Rompi il ghiaccio: gli altri regni ti leggono.'
                        : chatChannel === PAPA_CHAN
                            ? 'Il Santo Padre non ti ha ancora scritto. Puoi rivolgergli tu una supplica: la leggerà in privato.'
                            : chatChannel.indexOf('grp:') === 0
                                ? 'Il consiglio di guerra del tuo schieramento: lo leggono solo il capo e gli alleati.'
                                : 'Nessun messaggio privato con questo regno.') + '</div>';
            } else {
                log.innerHTML = olderBtn + msgs.map(m => {
                    const cls = 'chat-msg' + (m.regno === me.name ? ' mine' : '') + (m.bot ? ' bot' : '') +
                        (m.regno === PAPA ? ' papa' : '');
                    const priv = m.gruppo ? '<span class="chat-priv">⚔</span>' : m.to ? '<span class="chat-priv">🔒</span>' : '';
                    return '<div class="' + cls + '">' +
                        '<div class="chat-meta">' +
                        '<span class="chat-dot" style="background:' + (m.colore || '#888') + '"></span>' +
                        '<span class="chat-who"></span>' + priv +
                        '<span class="chat-when">' + chatTime(m) + '</span>' +
                        '</div><div class="chat-bubble"></div></div>';
                }).join('');
                // testo e nomi via textContent: arrivano dai dati, non si concatenano.
                const whos = log.querySelectorAll('.chat-who');
                const bubs = log.querySelectorAll('.chat-bubble');
                msgs.forEach((m, i) => {
                    if (whos[i]) whos[i].textContent = m.regno || '—';
                    if (bubs[i]) bubs[i].textContent = m.testo || '';
                });
                // Dopo aver caricato i precedenti si resta dove si stava leggendo
                // (distanza dal fondo invariata); altrimenti in fondo, all'ultimo.
                log.scrollTop = (keepPos != null) ? Math.max(0, log.scrollHeight - keepPos) : log.scrollHeight;
            }
        }

        // --- riga d'invio ---
        const inp = $('chat-input');
        const send = $('chat-send');
        // Chi osserva legge la chat del regno ma non scrive a suo nome.
        const canWrite = typeof MultiplayerSync !== 'undefined' && !!MultiplayerSync.sendChat && !observing(me);
        if (inp) {
            inp.disabled = !canWrite;
            const k = channelKingdom(chatChannel);
            inp.placeholder = observing(me) ? '👁 Stai osservando: qui scrive il giocatore del regno'
                : chatChannel === 'all'
                ? 'Scrivi a tutti…'
                : chatChannel === PAPA_CHAN
                    ? 'Messaggio privato al Papa…'
                    : chatChannel.indexOf('grp:') === 0
                        ? 'Scrivi agli alleati di guerra…'
                        : ('Messaggio privato a ' + (k ? k.name : '—') + '…');
        }
        if (send) send.disabled = !canWrite;

        // Aperto il canale, i suoi messaggi sono letti: si segna e si ridipinge il
        // pallino del dock (che avevamo calcolato PRIMA di marcare letto).
        markChatSeen(chatChannel, me);
        updateChatBadge(me);
    }

    function sendChatMessage() {
        const inp = $('chat-input');
        const me = currentPlayer();
        if (!inp || !me) return;
        if (observing(me)) { showNotice(SPECTATE_MSG, false); return; }
        const text = (inp.value || '').trim();
        if (!text) return;
        if (typeof MultiplayerSync === 'undefined' || !MultiplayerSync.sendChat) {
            showNotice('Chat non disponibile: Firebase non è configurato.');
            return;
        }
        const msg = { testo: text.slice(0, 500), regno: me.name, colore: me.color, aid: me.id, turno: R.turn() };
        if (chatChannel === PAPA_CHAN) {
            if (!papaReachable(me)) return;
            msg.to = PAPA; msg.papa = true;
        } else if (chatChannel.indexOf('grp:') === 0) {
            const g = warOfChannel(chatChannel);
            if (!g || !g.w || window.Wars.sideOf(g.w, me.id) !== g.lato) {
                showNotice('Questa guerra è finita: il consiglio di guerra si è sciolto.');
                return;
            }
            msg.gruppo = g.gruppo;
            msg.gruppoIds = window.Wars.members(g.w, g.lato).map(m => m.id);
            msg.gruppoNome = warGroupLabel(g.w, g.lato).replace(/^⚔ /, '');
        } else if (chatChannel !== 'all') {
            const k = channelKingdom(chatChannel);
            if (k) { msg.to = k.name; msg.toId = k.id; }
        }
        MultiplayerSync.sendChat(msg);
        // Il canale aperto lo consideriamo letto fino ad ora: il proprio messaggio
        // non deve accendere il pallino a se stessi quando torna dal server.
        inp.value = '';
        inp.focus();
    }

    // Apre la chat sul filo privato con un regno (scorciatoia dalla scheda del
    // regno nel foglio 🕊). showSheet('chat') fa partire un render che disegna
    // tutto; se il foglio è già aperto si ridipinge a mano.
    function openChatWith(kingdom) {
        if (!kingdom) return;
        chatChannel = 'priv:' + kingdom.name;
        if (openSheet !== 'chat') showSheet('chat');
        else { const p = currentPlayer(); if (p) renderChat(p); }
        const inp = $('chat-input');
        if (inp) setTimeout(() => inp.focus(), 0);
    }

    // ============================================================
    // LE VOCI DEI BOT in chat (regola dell'utente)
    //
    // Un regno dell'IA non subisce soltanto il suo carattere: lo DICE. Le frasi
    // vengono dalla DOTTRINA (js/doctrines.js, campo `chat`), così i Selgiuchidi
    // si ossessionano con Bisanzio nominandolo, i nordici parlano di Finlandia,
    // l'Orda annuncia la fine del mondo appena colpisce. Un regno SENZA dottrina
    // (i dieci di partenza) ha solo la battuta generica sulla conquista.
    //
    // Le fanno parlare Bot.onEvent → botIntent (all'inizio del turno del bot) e
    // botChatter (dopo una conquista). Entrambe passano da botSay, che gira SOLO
    // sul browser che muove i bot (l'admin: niente doppioni) e lascia UNA battuta
    // per turno di bot. player-board.js le pesca e le invia: sono colore, non una
    // mossa, quindi non stanno in bot.js.
    // ============================================================

    const BOT_TAUNTS = [
        'Un altro vessillo cade sotto le nostre insegne.',
        'Le nostre schiere avanzano. Chi si oppone, cada.',
        'La corona si allarga. Tremate, vicini.',
        'Un decennio, una conquista. Così scrive la storia.',
        'Le nostre lance hanno di nuovo assaggiato il ferro.',
        'Chi confina con noi farebbe bene a pregare.',
        'La nostra ambizione non conosce inverno.',
        'Un regno si piega, e non sarà l\'ultimo.'
    ];
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];

    // Il nemico DICHIARATO dalla dottrina che è DAVVERO in partita (ha ancora
    // province): senza di lui le frasi che lo nominano ({nemico}) si tacciono.
    function doctrineEnemyInPlay(d) {
        if (!d || !Array.isArray(d.nemici)) return null;
        return d.nemici.find(n => R.players().some(p => p.name === n && R.ownedPaths(p.name).length)) || null;
    }

    // L'INVIO vero e proprio per conto di un bot. Scrive SOLO il browser che muove
    // i bot — lo stesso gate di Bot.run (R.isAdmin, che rispetta il DEV bypass) —
    // così la battuta esce una volta sola, dal browser che davvero comanda l'IA.
    // Invia una battuta per conto di un bot. Con `toName`/`toId` è PRIVATA (torna
    // sul filo del mittente); senza, è pubblica.
    // `key` = l'identificativo FISSO della battuta: più pagine admin possono
    // generarla insieme, e con lo stesso id ne arriva in chat una sola (sendChat).
    function botEmit(botPlayer, text, toName, toId, key) {
        if (!botPlayer || !text) return false;
        if (typeof MultiplayerSync === 'undefined' || !MultiplayerSync.sendChat) return false;
        // Le battute SPONTANEE restano dell'admin (botSay le filtra); le RISPOSTE
        // le può mandare anche la plancia di chi ha scritto (vedi mayAnswer).
        if (!key && R.isAdmin && !R.isAdmin()) return false;
        const msg = {
            testo: text, regno: botPlayer.name, colore: botPlayer.color,
            aid: botPlayer.id, bot: true, turno: R.turn()
        };
        if (toName) { msg.to = toName; if (toId != null) msg.toId = toId; }
        MultiplayerSync.sendChat(msg, key ? String(key).replace(/[^A-Za-z0-9_-]/g, '_') : undefined);
        return true;
    }

    // Battuta SPONTANEA (intento/conquista): al più una per turno di bot, per non
    // intasare la chat. Le risposte alle provocazioni passano invece da botEmit
    // (una conversazione non si conta a turni).
    function botSay(botPlayer, text) {
        if (!botPlayer || !text) return false;
        if (R.isAdmin && !R.isAdmin()) return false;   // spontanea: solo chi muove i bot
        const key = botPlayer.id + '@' + R.turnoDi();
        if (botChatTurn === key) return false;    // ha già parlato questo turno
        botChatTurn = key;
        // Una battuta per bot e per turno anche fra pagine diverse: id fisso.
        return botEmit(botPlayer, text, null, null, 'bot-say-' + botPlayer.id + '-t' + R.turn());
    }

    // PROATTIVA: all'inizio del turno di un bot, ogni tanto ne palesa il carattere.
    // Solo i regni con dottrina (gli altri non hanno nulla da dichiarare), e mai
    // l'Orda, che resta il segreto della nebbia finché non colpisce (la sua `chat`
    // ha solo `conquista`). Le frasi sul nemico pesano DOPPIO: è l'ossessione.
    function botIntent(botPlayer) {
        if (!botPlayer || !window.Doctrines || !Doctrines.of) return;
        const d = Doctrines.of(botPlayer);
        if (!d || !d.chat) return;
        const enemy = doctrineEnemyInPlay(d);
        const bag = [];
        if (enemy && d.chat.nemico) d.chat.nemico.forEach(l => { bag.push(l); bag.push(l); });
        if (d.chat.meta) d.chat.meta.forEach(l => bag.push(l));
        if (d.chat.generico) d.chat.generico.forEach(l => bag.push(l));
        if (!bag.length) return;
        if (Math.random() > 0.3) return;          // non a ogni turno
        let line = pick(bag);
        if (line.indexOf('{nemico}') >= 0) {
            if (!enemy) return;
            line = line.split('{nemico}').join(enemy);
        }
        botSay(botPlayer, line);
    }

    // REAZIONE: dopo una conquista visibile. Se ha battuto proprio il nemico
    // dichiarato, la frase lo nomina (`nemicoVinto`); se no la sua `conquista`, e
    // in mancanza di dottrina la battuta generica. NON nomina mai la provincia —
    // è colore, non una fuga di notizie.
    function botChatter(botPlayer, result) {
        if (!botPlayer || !result || !result.conquistata) return;
        // Nebbia: se chi guarda non vede la provincia presa (né quella di partenza),
        // silenzio.
        if (result.toId && R.isVisible && !R.isVisible(result.toId) &&
            (!result.fromId || !R.isVisible(result.fromId))) return;
        if (Math.random() > 0.45) return;
        const d = (window.Doctrines && Doctrines.of) ? Doctrines.of(botPlayer) : null;
        let line = null;
        if (d && d.chat && d.chat.nemicoVinto && result.difensore &&
            Doctrines.isEnemy(d, result.difensore)) {
            line = pick(d.chat.nemicoVinto).split('{nemico}').join(result.difensore);
        } else if (d && d.chat && d.chat.conquista) {
            line = pick(d.chat.conquista);
        } else {
            line = pick(BOT_TAUNTS);
        }
        botSay(botPlayer, line);
    }

    // ============================================================
    // I BOT SCRIVONO PER PRIMI, IN PRIVATO (single player; richiesta
    // dell'utente, 2026-12-18): "possono, non devono sempre". A fine turno di un
    // bot il MOTORE cerca un motivo vero per scrivere al giocatore — uno scambio
    // che gli conviene, un patto che firmerebbe, un attacco subito da un terzo,
    // un torto del giocatore, il primo contatto — e solo allora, ogni tanto, gli
    // scrive. Le parole le mette l'IA (js/ai-chat.js); senza, la frase fissa.
    // Al più un messaggio spontaneo per giro di turni, e lo stesso bot non
    // riscrive prima di 3 turni.
    // ============================================================
    // COME SCRIVE IL GIOCATORE (richiesta dell'utente, 2026-12-18): gli ultimi
    // suoi messaggi, pubblici o privati, perché il bot ne rispecchi il registro —
    // aulico con chi scrive in modo storico, diretto con chi scrive alla buona.
    // IL PROFILO DI VOCE del giocatore (js/voce.js): si impara dai suoi messaggi
    // e vive sul record del regno (`player.voce`), così non si perde quando la
    // finestra della chat scorre (online se ne tengono solo gli ultimi 60).
    // Qui si UNISCE soltanto: scriverlo tocca alla plancia che comanda quel
    // regno (imparaVoceMia), perché un solo browser per giocatore deve contare.
    function profiloVoce(nome) {
        if (!window.Voce) return null;
        const p = R.players().find(x => x.name === nome);
        const msgs = chatMessages.filter(x => x && !x.bot && !x.papa && x.regno === nome &&
            String(x.testo || '').trim().length > 2)
            .map(x => ({ testo: String(x.testo), ts: x.ts || 0 }));
        try { return Voce.unisci(p && p.voce, msgs, R.players().map(y => y.name)); }
        catch (e) { return (p && p.voce) || null; }
    }

    // Il mio regno impara la mia voce: si aggiorna a ogni giro di chat e parte
    // col primo salvataggio utile (nessuna scrittura in più su Firestore).
    function imparaVoceMia() {
        const mio = currentPlayer();
        if (!mio || !window.Voce) return;
        const prof = profiloVoce(mio.name);
        if (prof && prof.n) mio.voce = prof;
    }

    function playerVoice(nome) {
        return chatMessages.filter(x => x && !x.bot && x.regno === nome && !x.papa &&
            String(x.testo || '').trim().length > 2).slice(-4).map(x => String(x.testo).slice(0, 200));
    }

    let reachOutRound = -1;
    const reachOutLast = new Map();          // bot id → turno dell'ultimo messaggio
    const reachOutContact = new Set();       // bot già "salutati" al primo contatto

    function reachOutReason(bot, umano) {
        const oggi = R.turn(), D = window.Diplomacy;
        const nome = umano.name;
        const T = (intento, testo, promesse, fatti, peso) => ({ intento, testo, promesse: promesse || [], fatti: fatti || [], peso });
        const motivi = [];
        // Un torto fresco: il giocatore ci ha attaccati nell'ultimo giro.
        const torti = recentAttacks(bot, umano, 1);
        if (torti.length) {
            motivi.push(T('iniziativa_torto', nome + ', non dimentichiamo il vostro attacco. Ci rivedremo al confine.', [],
                ['Nel ' + (1000 + (torti[0].turno - 1) * 10) + ' ' + nome + ' ci ha attaccati a ' + labelOfProv(torti[0].prov) +
                 (torti[0].esito === 'presa' ? ' e ce l\'ha presa.' : ', ma l\'abbiamo respinto.')], 0.6));
        }
        // Un terzo ci ha appena attaccati: chiediamo al giocatore da che parte sta.
        const altri = (bot.aggressioni || []).filter(a => a && a.chi !== nome && oggi - (a.turno || 0) <= 1);
        if (altri.length && !torti.length) {
            const x = altri[0].chi;
            const fatti = [x + ' ci ha attaccati a ' + labelOfProv(altri[0].prov) + ' in questo giro.'];
            const xp = R.players().find(p => p.name === x);
            if (xp) fatti.push(bordersKingdom(umano, xp) ? nome + ' confina con ' + x + '.' : nome + ' non confina con ' + x + '.');
            motivi.push(T('iniziativa_aiuto', nome + ', ' + x + ' ci ha attaccati. Da che parte state?', [], fatti, 0.45));
        }
        // Uno scambio che ci conviene davvero adesso.
        if (GA().hasMarket(bot) && GA().canTradeWith(bot, umano)) {
            const idea = window.Bot.chatTradeIdea ? window.Bot.chatTradeIdea(bot, umano) : null;
            if (idea) motivi.push(T('iniziativa_scambio', nome + ', abbiamo una proposta di scambio per voi: ve la manderemo al nostro turno.',
                ['proposta_scambio'], merciFatti(bot, umano, idea), 0.35));
        }
        // Un patto che firmeremmo volentieri, con un vicino senza patti.
        if (D && !D.pactsWith(bot, umano.id).length && bordersKingdom(bot, umano) && !torti.length) {
            const st = window.Bot.strategyOf(bot);
            if (st && window.Bot.wouldAcceptPact(bot, st, umano, 'nonBelligeranza')) {
                motivi.push(T('iniziativa_patto', nome + ', siamo vicini: vi proponiamo un patto di non belligeranza. Al nostro turno vi manderemo l\'araldo.',
                    ['araldo_patto'], ['Confiniamo con ' + nome + ' e non abbiamo patti con lui.'], 0.25));
            }
        }
        // Il primo contatto: un saluto di circostanza.
        if (!reachOutContact.has(bot.id)) {
            reachOutContact.add(bot.id);
            motivi.push(T('iniziativa_saluto', 'Salute a voi, ' + nome + '. Ora che le nostre terre si toccano, sarà bene conoscerci.', [],
                ['Siamo appena entrati in contatto con ' + nome + '.'], 0.35));
        }
        // Di circostanza, senza un motivo preciso: raro.
        if (!motivi.length) {
            motivi.push(T('iniziativa_circostanza', 'Le vostre insegne si muovono, ' + nome + '. Vi osserviamo con interesse.', [], [], 0.12));
        }
        // Si sceglie il motivo più forte, poi si tira il dado col suo peso.
        motivi.sort((a, b) => b.peso - a.peso);
        const m = motivi[0];
        if (!m || Math.random() > m.peso) return null;
        if (m.intento === 'iniziativa_scambio') GA().queueChatRequest(bot, umano.id, 'scambio');
        if (m.intento === 'iniziativa_patto') GA().queueChatRequest(bot, umano.id, 'nonBelligeranza');
        return m;
    }
    function labelOfProv(id) {
        try { const p = R.engine.path(id); return p ? R.provinceLabel(p) : id; } catch (e) { return id; }
    }

    function botReachOut(bot) {
        if (!(R.solo && R.solo()) || !bot || !window.Bot || !window.Bot.isBot(bot)) return;
        if (R.isAdmin && !R.isAdmin()) return;
        if (window.Doctrines && Doctrines.faithless && Doctrines.faithless(bot)) return;   // l'Orda tace
        const oggi = R.turn();
        if (reachOutRound === oggi) return;                                  // uno per giro
        if (oggi - (reachOutLast.get(bot.id) || -99) < 3) return;
        const umano = R.players().find(p => !window.Bot.isBot(p) && R.ownedPaths(p.name).length);
        if (!umano || !R.ownedPaths(bot.name).length) return;
        if (!GA().alreadyInContact(bot, umano)) return;
        let dec;
        try { dec = reachOutReason(bot, umano); } catch (e) { console.warn('[chat] iniziativa', e); return; }
        if (!dec) return;
        reachOutRound = oggi;
        reachOutLast.set(bot.id, oggi);
        const key = 'bot-ini-' + bot.id + '-t' + oggi;
        const m = { testo: '', regno: umano.name, iniziativa: true };
        const filo = chatMessages.filter(x => x && ((x.regno === umano.name && x.to === bot.name) || (x.regno === bot.name && x.to === umano.name)));
        const invia = testo => botEmit(bot, testo || dec.testo, umano.name, umano.id, key);
        if (window.AiChat && AiChat.enabled()) {
            dec.voce = playerVoice(umano.name); dec.profilo = profiloVoce(umano.name);
            AiChat.reply(bot, umano, m, dec, filo, 'privato').then(invia);
        }
        else setTimeout(() => invia(dec.testo), 600);
    }

    // ============================================================
    // I BOT RISPONDONO a chi li nomina in chat pubblica (regola dell'utente)
    //
    // I dieci regni di partenza sono UMANI: possono sfottere o parlare coi regni
    // dell'IA, e questi ribattono in personalità. La replica la genera — come le
    // battute spontanee — SOLO il browser che muove i bot (botEmit → R.isAdmin),
    // così esce una volta sola. Regole per non degenerare:
    //   · solo la chat PUBBLICA (un messaggio con `to` è privato, lo si lascia stare);
    //   · non si risponde a un altro bot (niente botta-e-risposta infinito fra IA);
    //   · si risponde una sola volta per messaggio (chatAnswered) e non alla storia
    //     al primo caricamento (si semina il set con quel che c'è già);
    //   · un freno globale (una replica ogni ~4s) evita il muro di testo se un
    //     umano spamma;
    //   · l'Orda TACE (Doctrines.faithless): parla solo con la spada, resta il
    //     segreto della nebbia finché non colpisce.
    // ============================================================

    // Come si riconosce un regno-bot nominato: gli alias (i nomi che un umano
    // scrive davvero — "selgiuchidi", "turchi", "orda" — non il nome ufficiale).
    // Per un bot senza voce in tabella si ripiega sulle parole del suo nome.
    const BOT_ALIASES = {
        'Sultanato Selgiuchide': ['selgiuchid', 'turch', 'sultano', 'sultanato'],
        'Regno di Portogallo': ['portog', 'portoghes'],
        'Regno di Bulgaria': ['bulgar'],
        'Regno di Norvegia': ['norveg', 'viching'],
        'Regno di Svezia': ['svedes', 'svezia'],
        'Sultanato di Delhi': ['delhi', 'india', 'indian'],
        'Impero Giapponese': ['giappon', 'nippon'],
        'Regno di Ayutthaya': ['ayutthaya', 'siam'],
        'Impero Cinese': ['cina', 'cines', 'ming'],
        'Mongoli': ['mongol', 'orda', 'tartar'],
        'Impero Azteco': ['aztec'],
        'Città Maya': ['maya'],
        'Confederazione Muisca': ['muisca'],
        'Impero Inca': ['inca'],
        'Tribù Tupi-Guaraní': ['tupi', 'guaran'],
        'Popolo Mapuche': ['mapuche']
    };
    const NAME_STOPWORDS = new Set(['regno', 'ducato', 'impero', 'califfato', 'sultanato', 'di', 'del', 'della', 'the', 'of']);
    function nameStems(name) {
        return (name || '').toLowerCase().split(/[^a-zàèéìòù]+/)
            .filter(w => w.length >= 4 && !NAME_STOPWORDS.has(w));
    }

    // Risposte generiche per un regno-bot SENZA una tabella `risposte` propria (un
    // regno di partenza che l'admin abbia messo all'IA): personalità di base.
    const REPLY_FALLBACK = {
        minaccia: [
            'Parole grosse, {mittente}. Il campo dirà chi ha ragione.',
            'Ci minacci? Ti aspettiamo al confine, {mittente}.',
            'Molti l\'hanno detto, {mittente}. Riposano tutti sotto terra.'
        ],
        pace: [
            'La pace ha un prezzo, {mittente}. Sei disposto a pagarlo?',
            'Parliamone, {mittente}, se le tue offerte sono serie.'
        ],
        saluto: ['Salute a te, {mittente}. Che tu sia amico o preda, lo vedremo.'],
        default: ['Ti ascoltiamo, {mittente}. Ma i fatti contano più delle parole.']
    };

    // Che cosa vuole chi scrive, dedotto a parole chiave (niente NLP): basta a
    // scegliere il tono della risposta. I quattro intenti "di gioco" (mercato,
    // alleanza, non belligeranza, rinforzi — regola dell'utente, 2026-12-12)
    // vanno controllati PRIMA dei generici pace/minaccia, che userebbero le
    // stesse parole (commerci, allean..., patto): la risposta a questi non è
    // più una battuta a caso, ma lo stato vero (groundedReplyLine) + un'azione
    // reale al turno del bot.
    function classifyMessage(text) {
        const t = ' ' + (text || '').toLowerCase() + ' ';
        if (/allean/.test(t)) return 'alleanza';
        if (/non.?belligeran|non.?aggression|\btregua\b/.test(t)) return 'nonbelligeranza';
        if (/rinforz/.test(t)) return 'rinforzi';
        if (/mercat|commerci|scambi|baratt/.test(t)) return 'mercato';
        if (/distrugg|conquist|mort|cadr|batter|sconfigg|annient|schiacc|attacc|guerra|vendetta|invad|brucer|distruggerò|maledett|vi prend|ti prend|nemic|codard|verme|pezzente/.test(t)) return 'minaccia';
        if (/patto|insieme|amic|\bpace\b/.test(t)) return 'pace';
        if (/\bciao\b|\bsalve\b|salute|buongiorno|buonasera|come va|come state/.test(t)) return 'saluto';
        return 'default';
    }

    // GLI INTENTI "DI GIOCO" (regola dell'utente, 2026-12-12): "se chiedo ad un
    // bot 'hai il mercato' lui deve rispondere in base a se ha mercato o no, e
    // nel caso aggiungere se vorrebbe commerciare"; lo stesso per alleanza/non
    // belligeranza/rinforzi. La risposta legge lo stato VERO (GA(), Diplomacy),
    // non una tabella di battute, e se il bot è disposto la RICHIESTA diventa
    // un'azione vera al suo prossimo turno (GA().queueChatRequest, consumata
    // da bot.js: "ai bot si applicano le stesse regole degli umani" — niente
    // scorciatoie, stesso canTradeWith/alreadyInContact di chiunque altro).
    const GROUNDED_INTENTS = new Set(['mercato', 'alleanza', 'nonbelligeranza', 'rinforzi']);
    const PATTO_DI_INTENT = { alleanza: 'alleanza', nonbelligeranza: 'nonBelligeranza', rinforzi: 'rinforzi' };
    // ---------- FATTI PER LA CHAT IA (js/ai-chat.js) ----------
    // Il motore scrive i fatti che l'IA può usare: le merci vere in magazzino, chi
    // ha attaccato chi. L'IA li dice con parole sue, non li inventa.
    const POPOLI = {
        "Kievan Ru's": ['russ', 'rus', 'kiev', 'rutên', 'ruten'],
        'Regno di Francia': ['franc', 'franch'],
        'Regno di Inghilterra': ['ingles', 'inghil', 'angl'],
        'Regno di Castiglia': ['castigl', 'spagn'],
        'Ducato di Polonia': ['polac', 'polon'],
        'Impero Bizantino': ['bizant', 'greci', 'costantinop'],
        'Ducato di Ungheria': ['ungher', 'magiar'],
        'Emirato dei Mori': ['mori', 'moro', 'saracen'],
        'Califfato Abbaside': ['abbasid', 'arab', 'califf', 'bagdad', 'baghdad'],
        "Impero d'Etiopia": ['etiop', 'abissin'],
        'Sacro Romano Impero': ['tedesc', 'imperial', 'germani'],
        'Sultanato Selgiuchide': ['selgiuchid', 'turch'],
        'Regno di Portogallo': ['portog'],
        'Regno di Bulgaria': ['bulgar'],
        'Mongoli': ['mongol', 'tartar']
    };
    // I regni nominati nel testo (a inizio parola, per non prendere "mori" in "memoria").
    function kingdomsInText(text, escludi) {
        const t = (text || '').toLowerCase();
        return R.players().filter(p => escludi.indexOf(p.name) < 0 && R.ownedPaths(p.name).length).filter(p => {
            const stems = (POPOLI[p.name] || []).concat(BOT_ALIASES[p.name] || [], nameStems(p.name));
            return stems.some(a => a && new RegExp('(^|[^a-zàèéìòù])' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(t));
        });
    }
    function bordersKingdom(a, b) {
        const E = R.engine;
        return R.ownedPaths(a.name).some(pt => E.landNeighbors(pt.id).some(n => { const q = E.path(n); return q && E.owner(q) === b.name; }));
    }
    function recentAttacks(vittima, da, turni) {
        const oggi = R.turn();
        return (vittima.aggressioni || []).filter(a => a && a.chi === da.name && oggi - (a.turno || 0) <= turni);
    }
    // Solo fatti del magazzino e dello scambio pensato: mai le tendenze di gioco
    // del bot (regola dell'utente, 2026-12-16: le risposte strategiche sono
    // inclinazioni, non regole, e non si dicono in chat).
    function merciFatti(player, mitt, idea) {
        const G = GR(), L = G.RES_LABEL, sc = player.scorte || {};
        const nome = k => (L[k] || k).toLowerCase();
        const fatti = [];
        if (idea) {
            fatti.push('Lo scambio che vi proporremo: noi diamo ' + idea.offro.n + ' ' + nome(idea.offro.tipo) +
                ', voi date ' + idea.chiedo.n + ' ' + nome(idea.chiedo.tipo) + '.');
        }
        const avanzo = G.RES.filter(k => (sc[k] || 0) >= 3).sort((a, b) => (sc[b] || 0) - (sc[a] || 0)).slice(0, 3);
        if (avanzo.length) fatti.push('Merci che abbiamo in abbondanza: ' + avanzo.map(k => L[k] + ' (' + sc[k] + ')').join(', ') + '.');
        fatti.push('Se ci mandate voi una carovana, la valuteremo nel merito al nostro turno.');
        return fatti;
    }
    function rinforziFatti(player, mitt, testo) {
        const fatti = ['Il patto di rinforzi permette ai due regni di mandarsi truppe e di ospitare un corpo di spedizione: le truppe partono solo dopo il patto, non subito.'];
        const D = window.Diplomacy;
        kingdomsInText(testo, [player.name, mitt.name]).slice(0, 2).forEach(x => {
            const att = recentAttacks(mitt, x, 3);
            fatti.push(att.length
                ? x.name + ' ha davvero attaccato ' + mitt.name + ' ' + att.length + (att.length === 1 ? ' volta' : ' volte') + ' negli ultimi 3 turni.'
                : 'Non ci risulta che ' + x.name + ' abbia attaccato ' + mitt.name + ' negli ultimi 3 turni.');
            fatti.push(bordersKingdom(player, x) ? 'Noi confiniamo con ' + x.name + '.' : 'Noi non confiniamo con ' + x.name + '.');
            if (D && D.pactsWith(player, x.id).length) fatti.push('Abbiamo un patto in vigore con ' + x.name + ' (' + D.pactsWith(player, x.id).map(q => q.tipo).join(', ') + ').');
            const nostri = R.ownedPaths(player.name).length, loro = R.ownedPaths(x.name).length;
            fatti.push('Province: noi ' + nostri + ', ' + x.name + ' ' + loro + '.');
        });
        return fatti;
    }

    // Ritorna { testo, promesse }: `promesse` sono gli impegni che il motore ha
    // DAVVERO messo in coda (queueChatRequest) — gli unici che la chat IA può
    // far dire al bot (js/ai-chat.js).
    function groundedReplyLine(player, m, intent) {
        const d = groundedDecision(player, m, intent);
        return d ? d.testo : null;
    }
    function groundedDecision(player, m, intent) {
        const T = (testo, promesse, fatti) => ({ testo, promesse: promesse || [], fatti: fatti || [] });
        const mitt = R.players().find(p => p.name === m.regno);
        if (!mitt || !player) return null;
        const nome = m.regno || 'straniero';
        const D = window.Diplomacy;
        if (intent === 'mercato') {
            if (!GA().hasMarket(player)) {
                return T('Non abbiamo ancora un Mercato, ' + nome + ': senza, non si commercia.');
            }
            if (!GA().canTradeWith(player, mitt)) {
                return T('Il nostro Mercato è aperto, ' + nome + ', ma non trattiamo con chi non confina con noi né ha un patto con noi.');
            }
            // La risposta segue il calcolo vero: se oggi c'è uno scambio che al bot
            // conviene, lo proporrà al suo turno; se no, porta aperta per il futuro.
            GA().queueChatRequest(player, mitt.id, 'scambio');
            // Online (partita con gli amici) la risposta resta quella di prima.
            if (!(R.solo && R.solo())) {
                return T('Sì, abbiamo un Mercato attivo, ' + nome +
                    '. Se avremo qualcosa da scambiare con voi ve lo faremo sapere al nostro turno.', ['proposta_scambio']);
            }
            const idea = window.Bot && Bot.chatTradeIdea ? Bot.chatTradeIdea(player, mitt) : null;
            if (idea) {
                return T('Sì, abbiamo un Mercato attivo, ' + nome +
                    '. Al nostro turno vi manderemo una proposta di scambio.', ['proposta_scambio'], merciFatti(player, mitt, idea));
            }
            return T('Il nostro Mercato è aperto, ' + nome + ', ma per ora non ci interessa uno scambio con voi: magari in futuro.', [], merciFatti(player, mitt, null));
        }
        const tipo = PATTO_DI_INTENT[intent];
        if (!tipo || !D) return null;
        if (D.hasPactType(player, mitt.id, tipo)) {
            return T('Lo abbiamo già, ' + nome + ': controlla i patti attivi.');
        }
        if (D.pactsWith(player, mitt.id).some(p => D.costsPrestige(p.tipo))) {
            return T('Siamo già alleati, ' + nome + ': l\'alleanza vale più di quello che chiedi.');
        }
        if (!GA().alreadyInContact(player, mitt)) {
            return T('Non siamo nemmeno in contatto, ' + nome + ': ci serve un confine di terra (anche di recente) o una nave in ambasceria.');
        }
        GA().queueChatRequest(player, mitt.id, tipo);
        const s = window.Bot && window.Bot.strategyOf(player);
        const incline = s && window.Bot.wouldAcceptPact(player, s, mitt, tipo);
        const solo = !!(R.solo && R.solo());
        const fatti = solo && intent === 'rinforzi' ? rinforziFatti(player, mitt, m.testo) : [];
        return incline
            ? T('Ne parliamo volentieri, ' + nome + '. Al nostro turno vi manderemo l\'araldo' +
                (solo ? ' per un patto di ' + (tipo === 'nonBelligeranza' ? 'non belligeranza' : tipo) : '') + '.', ['araldo_patto'], fatti)
            : T('Lo valuteremo con calma, ' + nome + ': non prometto nulla.', [], fatti);
    }

    // Il regno-bot nominato in un messaggio (o null). L'Orda è esclusa: tace.
    function mentionedBot(text) {
        const t = ' ' + (text || '').toLowerCase() + ' ';
        const bots = R.players().filter(p =>
            window.Bot && window.Bot.isBot(p) && R.ownedPaths(p.name).length);
        for (const p of bots) {
            const d = (window.Doctrines && Doctrines.of) ? Doctrines.of(p) : null;
            if (d && Doctrines.faithless && Doctrines.faithless(p)) continue;   // l'Orda tace
            const aliases = BOT_ALIASES[p.name] || nameStems(p.name);
            if (aliases.some(a => a && t.indexOf(a) >= 0)) return { player: p, doctrine: d };
            // In solitaria anche i nomi dei popoli ("bizantini", "russi", "mori"),
            // a inizio parola per non pescare "mori" dentro "memoria".
            if (R.solo && R.solo() && kingdomsInText(text, []).some(x => x.name === p.name)) return { player: p, doctrine: d };
        }
        return null;
    }

    // La frase con cui il bot ribatte: per mercato/alleanza/non belligeranza/
    // rinforzi lo stato VERO (groundedReplyLine); altrimenti la sua tabella
    // `risposte` per intento (veleno speciale se a parlare è il nemico
    // dichiarato), o il ripiego generico.
    function botReplyLine(doctrine, m, player) {
        const d = botReplyDecision(doctrine, m, player);
        return d ? d.testo : null;
    }
    // La DECISIONE del bot su un messaggio: { testo (la frase preimpostata),
    // promesse (impegni veri messi in coda), intento }. La chat IA la riveste
    // di parole (js/ai-chat.js); senza IA si invia il testo così com'è.
    function botReplyDecision(doctrine, m, player) {
        const intent = classifyMessage(m.testo);
        if (GROUNDED_INTENTS.has(intent)) {
            const grounded = groundedDecision(player, m, intent);
            if (grounded) return Object.assign({ intento: intent }, grounded);
        }
        const risposte = doctrine && doctrine.chat && doctrine.chat.risposte;
        let pool = null;
        if (risposte && risposte.nemico && Doctrines.isEnemy(doctrine, m.regno)) pool = risposte.nemico;
        else if (risposte && risposte[intent]) pool = risposte[intent];
        else if (risposte && risposte.default) pool = risposte.default;
        else pool = REPLY_FALLBACK[intent] || REPLY_FALLBACK.default;
        if (!pool || !pool.length) return null;
        let line = pick(pool).split('{mittente}').join(m.regno || 'straniero');
        // Un patto vero già in essere non lo inventa la battuta — la completa
        // (regola dell'utente: coerenza anche nella minaccia).
        if (intent === 'minaccia' && player && window.Diplomacy) {
            const D = window.Diplomacy;
            const mitt = R.players().find(p => p.name === m.regno);
            if (mitt && D.hasPactType(player, mitt.id, 'nonBelligeranza')) {
                line += ' E un patto di non belligeranza ci lega ancora, ' + (m.regno || 'straniero') + ': romperlo ha un prezzo.';
            } else if (mitt && D.pactsWith(player, mitt.id).some(p => D.costsPrestige(p.tipo))) {
                line += ' Tradiresti la nostra alleanza, ' + (m.regno || 'straniero') + '?';
            }
        }
        if (line.indexOf('{nemico}') >= 0) {
            const enemy = doctrineEnemyInPlay(doctrine) || 'i nostri nemici';
            line = line.split('{nemico}').join(enemy);
        }
        return { testo: line, promesse: [], intento: intent };
    }

    // CHI genera la replica di un bot. L'admin (che muove i bot) sempre; ONLINE
    // anche la plancia di CHI HA SCRITTO, per il proprio messaggio — altrimenti,
    // con l'admin chiuso, un giocatore scriverebbe a un popolo indigeno e non
    // riceverebbe risposta fino al passaggio del motore headless. Il doppione non
    // c'è: il messaggio del bot ha un id FISSO (botEmit/sendChat), quindi due
    // browser che lo generano insieme ne lasciano in chat uno solo.
    function mayAnswer(m) {
        if (!(R.isAdmin && !R.isAdmin())) return true;         // admin: come prima
        const mio = currentPlayer();
        return !!(mio && m && m.regno === mio.name);           // il mio messaggio
    }
    function handleIncomingChat(msgs) {
        if (!Array.isArray(msgs)) return;
        // Primo giro: si semina il set con lo storico già arrivato, così i bot NON
        // rispondono a tutti i messaggi vecchi in blocco al caricamento.
        if (chatAnswered === null) {
            chatAnswered = new Set(msgs.map(m => m.id));
            return;
        }
        for (const m of msgs) {
            if (!m || m.id == null || chatAnswered.has(m.id)) continue;
            chatAnswered.add(m.id);
            if (m.bot) continue;       // non si risponde a un altro bot
            if (m.papa) continue;      // il Papa e chi gli scrive: li gestisce l'admin
            if (m.gruppo) continue;    // consiglio di guerra: i bot non ci ribattono
            if (!mayAnswer(m)) continue;
            if (m.to) maybeBotReplyPrivate(m);   // filo privato con un regno-bot
            else maybeBotReply(m);               // chat pubblica: chi viene nominato
        }
    }

    // PUBBLICA: chi viene nominato ribatte a tutti.
    // In SOLITARIA, un messaggio pubblico che non nomina nessuno lo raccoglie un
    // regno-bot confinante col mittente (a caso), così la piazza non resta muta.
    function neighborBotFor(m) {
        const mitt = R.players().find(p => p.name === m.regno);
        if (!mitt || !window.Bot) return null;
        const vicini = R.players().filter(p => window.Bot.isBot(p) && R.ownedPaths(p.name).length &&
            !(window.Doctrines && Doctrines.faithless && Doctrines.faithless(p)) && bordersKingdom(p, mitt));
        if (!vicini.length) return null;
        const p = vicini[Math.floor(Math.random() * vicini.length)];
        return { player: p, doctrine: (window.Doctrines && Doctrines.of) ? Doctrines.of(p) : null };
    }

    function maybeBotReply(m) {
        const solo = !!(R.solo && R.solo());
        const target = mentionedBot(m.testo) || (solo ? neighborBotFor(m) : null);
        if (!target) return;
        const now = Date.now();
        if (now - lastBotReplyAt < 4000) return;   // freno anti-spam
        lastBotReplyAt = now;
        const dec = botReplyDecision(target.doctrine, m, target.player);
        if (!dec || !dec.testo) return;
        // CHAT IA: la stessa decisione, detta con parole vive,
        // davanti a tutti. Ripiego: la frase preimpostata.
        if (window.AiChat && AiChat.enabled()) {
            const mitt = R.players().find(p => p.name === m.regno);
            const piazza = chatMessages.filter(x => x && x.id !== m.id && !x.to && !x.papa && !x.gruppo);
            const t0 = Date.now();
            dec.voce = playerVoice(m.regno).concat([String(m.testo || '').slice(0, 200)]);
            dec.profilo = profiloVoce(m.regno);
            AiChat.reply(target.player, mitt, m, dec, piazza, 'pubblico').then(testo => {
                const attesa = Math.max(0, 900 - (Date.now() - t0));
                setTimeout(() => botEmit(target.player, testo || dec.testo, null, null, 'bot-re-' + m.id), attesa);
            });
            return;
        }
        // Un attimo di ritardo perché sembri una risposta, non un'eco.
        setTimeout(() => botEmit(target.player, dec.testo, null, null, 'bot-re-' + m.id), 700 + Math.random() * 1500);
    }

    // PRIVATA: un umano scrive in privato a un regno-bot (il canale si sblocca come
    // la diplomazia); il bot ribatte sullo STESSO filo, indirizzando la risposta al
    // mittente. Stesso carattere della chat pubblica; l'Orda resta muta anche qui.
    function maybeBotReplyPrivate(m) {
        const target = (m.toId != null && R.players().find(p => String(p.id) === String(m.toId)))
            || R.players().find(p => p.name === m.to);
        if (!target || !window.Bot || !window.Bot.isBot(target)) return;
        const d = (window.Doctrines && Doctrines.of) ? Doctrines.of(target) : null;
        if (d && Doctrines.faithless && Doctrines.faithless(target)) return;   // l'Orda tace
        const now = Date.now();
        if (now - lastBotReplyAt < 4000) return;
        lastBotReplyAt = now;
        const dec = botReplyDecision(d, m, target);
        if (!dec || !dec.testo) return;
        // CHAT IA: le stesse decisioni, dette con parole vive.
        // Il ripiego è la frase preimpostata, quindi una risposta arriva sempre.
        if (window.AiChat && AiChat.enabled()) {
            const mitt = R.players().find(p => p.name === m.regno);
            const filo = chatMessages.filter(x => x && x.id !== m.id &&
                ((x.regno === m.regno && x.to === target.name) || (x.regno === target.name && x.to === m.regno)));
            const t0 = Date.now();
            dec.voce = playerVoice(m.regno).concat([String(m.testo || '').slice(0, 200)]);
            dec.profilo = profiloVoce(m.regno);
            AiChat.reply(target, mitt, m, dec, filo, 'privato').then(testo => {
                const attesa = Math.max(0, 900 - (Date.now() - t0));
                setTimeout(() => botEmit(target, testo || dec.testo, m.regno, m.aid, 'bot-re-' + m.id), attesa);
            });
            return;
        }
        setTimeout(() => botEmit(target, dec.testo, m.regno, m.aid, 'bot-re-' + m.id), 700 + Math.random() * 1500);
    }

    function renderDiplomacy(player) {
        const box = $('bp-diplomacy');
        if (!box) return;
        box.innerHTML = '';
        const myTurn = isPlaying(player);
        if (relUI.tab === 'guerre') {
            const guerra = diploWarCard(player, myTurn);
            if (guerra) box.appendChild(guerra);
        } else if (relUI.tab === 'araldi') {
            box.appendChild(diploInboxCard(player, myTurn));
            box.appendChild(diploHelpCard(player, myTurn));
            const mare = diploSeaContactCard(player, myTurn);
            if (mare) box.appendChild(mare);
        }
    }

    // ============================================================
    // ⚔ GUERRE IN CORSO (docs/regole/DIPLOMAZIA_FEDE.md § Guerra)
    //
    // Dichiarare guerra a un regno in contatto, vedere le fazioni (stemmi, mini
    // mappa rosso contro blu), il bottino che matura, e le mosse possibili:
    // schierarsi, ritirarsi, finanziare, arrendersi, pace bianca.
    // ============================================================
    // Colori dei due lati: quelli dei regni che guidano la guerra (regola
    // dell'utente). Rosso/blu solo se un capo non ha colore.
    const WAR_COL = { A: '#b3342b', B: '#2c5aa0' };
    // Il colore di uno schieramento (regola dell'utente): 75% quello del capo,
    // 25% la media degli alleati ancora schierati. Senza alleati, quello del capo.
    function warSideColor(w, lato) {
        const capo = warPlayer(window.Wars.leaderOf(w, lato));
        const base = (capo && capo.color) || WAR_COL[lato];
        const alleati = window.Wars.members(w, lato)
            .filter(m => !m.capo && m.ritiro == null && window.Wars.entered(m))
            .map(m => warPlayer(m.id)).filter(p => p && p.color);
        if (!alleati.length) return base;
        const c = warRgb(base);
        const media = [0, 1, 2].map(i => alleati.reduce((s, p) => s + warRgb(p.color)[i], 0) / alleati.length);
        return 'rgb(' + c.map((v, i) => Math.round(v * 0.75 + media[i] * 0.25)).join(',') + ')';
    }
    function warColors(w) {
        return { A: warSideColor(w, 'A'), B: warSideColor(w, 'B') };
    }
    // Due colori troppo vicini (es. due verdi) non si distinguono sulla mini
    // mappa: in quel caso il lato dei difensori prende anche un tratteggio.
    function warRgb(c) {
        const ctx = warRgb.ctx || (warRgb.ctx = document.createElement('canvas').getContext('2d'));
        ctx.fillStyle = '#000'; ctx.fillStyle = c;
        const h = ctx.fillStyle;
        if (/^#[0-9a-f]{6}$/i.test(h)) return [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
        const m = h.match(/\d+/g);
        return m ? m.slice(0, 3).map(Number) : [0, 0, 0];
    }
    function warColorsClash(w) {
        const c = warColors(w), a = warRgb(c.A), b = warRgb(c.B);
        return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 140;
    }
    const warUI = { verso: null, sussidio: {}, trattato: {} };
    const warBoxCache = new Map();
    function warPathBox(pt) {
        if (warBoxCache.has(pt.id)) return warBoxCache.get(pt.id);
        let b = null;
        try { const r = pt.getBBox(); if (r.width || r.height) b = { x: r.x, y: r.y, w: r.width, h: r.height }; } catch (e) { b = null; }
        warBoxCache.set(pt.id, b);
        return b;
    }
    // Il nome dello schieramento: capo + alleati ENTRATI in guerra (wars.js),
    // nell'ordine d'ingresso. Gli schierati non ancora entrati non lo firmano.
    function warSideName(w, lato) {
        const Wr = window.Wars;
        const nomi = Wr.members(w, lato)
            .filter(m => m.capo || (m.ritiro == null && Wr.entered(m)))
            .sort((x, y) => (y.capo ? 1 : 0) - (x.capo ? 1 : 0) || (Wr.entryOf(x) - Wr.entryOf(y)))
            .map(m => (warPlayer(m.id) || {}).name);
        return window.Wars.allianceName(nomi);
    }
    function warPlayer(id) { return R.players().find(p => String(p.id) === String(id)) || null; }
    function warYear(t) {
        return (typeof Chronicle !== 'undefined' && Chronicle.yearOfTurn) ? Chronicle.yearOfTurn(t) : t;
    }

    // Mini mappa: il riquadro che contiene tutte le terre dei regni schierati,
    // con le province dei due lati in rosso e in blu (gli alleati più chiari),
    // le altre in color pergamena e il mare sotto.
    function warMiniMap(w, player) {
        const lato = {};
        (w.membri || []).forEach(m => {
            const p = warPlayer(m.id);
            if (p && m.ritiro == null) lato[p.name] = m;
        });
        // NEBBIA DI GUERRA: la mini mappa mostra solo quel che il regno vede
        // sulla mappa grande. Le terre dei contendenti in nebbia restano grigie
        // e non allargano nemmeno il riquadro (ne tradirebbero l'estensione).
        // Degli ALLEATI (il proprio schieramento) si vede almeno la provincia
        // della Capitale, anche in nebbia: si sa dove stanno, non quanto sono estesi.
        const capAlleati = new Set();
        const mio = player ? window.Wars.memberOf(w, player.id) : null;
        if (mio && R.getCapitalPathFor) {
            window.Wars.members(w, mio.lato).forEach(m => {
                if (m.ritiro != null || String(m.id) === String(player.id)) return;
                const p = warPlayer(m.id);
                const cap = p ? R.getCapitalPathFor(p) : null;
                if (cap) capAlleati.add(cap.id);
            });
        }
        const vede = id => capAlleati.has(id) ||
            !R.visibleProvinces || !R.visibleProvinces() || !R.isVisible || R.isVisible(id);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        Object.keys(lato).forEach(n => R.ownedPaths(n).forEach(pt => {
            if (!vede(pt.id)) return;
            const b = warPathBox(pt); if (!b) return;
            x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y);
            x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
        }));
        if (!isFinite(x0)) return null;
        // Margine e proporzione minima (non una striscia sottile).
        let wd = x1 - x0, ht = y1 - y0;
        const pad = Math.max(wd, ht) * 0.12;
        x0 -= pad; y0 -= pad; wd += pad * 2; ht += pad * 2;
        const minHt = wd / 2.2, minWd = ht * 1.2;
        if (ht < minHt) { y0 -= (minHt - ht) / 2; ht = minHt; }
        if (wd < minWd) { x0 -= (minWd - wd) / 2; wd = minWd; }
        const sw = Math.max(wd, ht) / 500;
        const all = (R.engine && R.engine.allPaths) ? R.engine.allPaths() : [];
        const col = warColors(w);
        const clash = warColorsClash(w);
        const hatchId = 'war-hatch-' + w.id;
        const hs = Math.max(wd, ht) / 90;
        const parti = [];
        all.forEach(pt => {
            const b = warPathBox(pt); if (!b) return;
            if (b.x > x0 + wd || b.x + b.w < x0 || b.y > y0 + ht || b.y + b.h < y0) return;
            const d = pt.getAttribute('d'); if (!d) return;
            if (!vede(pt.id)) { parti.push('<path d="' + d + '" fill="#9a958a"/>'); return; }
            const owner = R.engine.owner ? R.engine.owner(pt) : null;
            const m = owner ? lato[owner] : null;
            // Tutto lo schieramento, capo e alleati, nel colore del lato; chi è
            // solo schierato (non ancora entrato) in chiaro.
            const fill = !m ? (owner ? '#d8cba8' : '#e9e0c9') : col[m.lato];
            const op = m && !window.Wars.entered(m) ? ' fill-opacity="0.4"' : '';
            parti.push('<path d="' + d + '" fill="' + fill + '"' + op + '/>');
            if (m && m.lato === 'B' && clash) parti.push('<path d="' + d + '" fill="url(#' + hatchId + ')" stroke="none"/>');
        });
        const wrap = document.createElement('div');
        wrap.className = 'bp-war-map';
        wrap.innerHTML = '<svg viewBox="' + [x0, y0, wd, ht].map(v => v.toFixed(1)).join(' ') +
            '" preserveAspectRatio="xMidYMid meet" aria-hidden="true">' +
            (clash ? '<defs><pattern id="' + hatchId + '" patternUnits="userSpaceOnUse" width="' + hs.toFixed(2) +
                '" height="' + hs.toFixed(2) + '" patternTransform="rotate(45)"><rect width="' + (hs / 2.6).toFixed(2) +
                '" height="' + hs.toFixed(2) + '" fill="#fff" fill-opacity="0.75"/></pattern></defs>' : '') +
            '<rect x="' + x0 + '" y="' + y0 + '" width="' + wd + '" height="' + ht + '" fill="#b9ccd1"/>' +
            '<g stroke="#6f5f45" stroke-width="' + sw.toFixed(2) + '" stroke-linejoin="round">' + parti.join('') + '</g></svg>';
        return wrap;
    }

    function warSideColumn(w, lato, player) {
        const Wr = window.Wars;
        const t = R.turn();
        const col = document.createElement('div');
        col.className = 'bp-war-side';
        col.style.setProperty('--war-col', warColors(w)[lato]);
        if (lato === 'B' && warColorsClash(w)) col.classList.add('hatched');
        const tot = Wr.sideTotal(w, lato, t);
        col.innerHTML = '<div class="bp-war-side-head"><span class="bp-war-side-name"></span>' +
            '<span class="bp-war-side-tot" title="Quote maturate dal lato">' + tot + ' 🪙</span></div>';
        col.querySelector('.bp-war-side-name').textContent = warSideName(w, lato);
        Wr.members(w, lato).forEach(m => {
            const p = warPlayer(m.id);
            const row = document.createElement('div');
            const dentro = Wr.entered(m);
            row.className = 'bp-war-member' + (m.ritiro != null ? ' gone' : '') + (!dentro ? ' pledged' : '') +
                (String(m.id) === String(player.id) ? ' me' : '');
            row.innerHTML = '<span class="bp-war-dot" style="background:' + (p && p.color || '#888') + '"></span>' +
                '<span class="bp-war-flag">' + (p ? flagHTML(p.name, p.color, 22) : '') + '</span>' +
                '<span class="bp-war-name"></span>' +
                '<span class="bp-war-quota" title="' + (dentro ? (m.capo ? Wr.LEADER_QUOTA : Wr.ALLY_QUOTA) + ' a turno'
                    : 'Schierato: entra in guerra col primo attacco') + '">' +
                (dentro ? Wr.quotaOf(w, m, t) : '—') + '</span>';
            row.querySelector('.bp-war-name').textContent = (m.capo ? '👑 ' : '') + (p ? p.name : 'Regno scomparso') +
                (m.ritiro != null ? ' (ritirato)' : !dentro ? ' (schierato)' : '');
            col.appendChild(row);
        });
        return col;
    }

    function warBlock(player, w, myTurn) {
        const Wr = window.Wars;
        const ga = GA();
        const t = R.turn();
        const a = warPlayer(w.aggr), b = warPlayer(w.dif);
        const box = document.createElement('div');
        box.className = 'bp-war';
        const turni = Wr.warTurns(w, t);
        box.innerHTML =
            '<div class="bp-war-title">' +
            '<span class="bp-war-flag">' + (a ? flagHTML(a.name, a.color, 26) : '') + '</span>' +
            '<span class="bp-war-vs"></span>' +
            '<span class="bp-war-flag">' + (b ? flagHTML(b.name, b.color, 26) : '') + '</span></div>' +
            '<div class="bp-war-sub">Dichiarata nel ' + warYear(w.dal) + ' · turno ' + turni + ' di guerra</div>';
        box.querySelector('.bp-war-vs').textContent = (a ? a.name : '?') + ' ⚔ ' + (b ? b.name : '?');

        const mappa = warMiniMap(w, player);
        if (mappa) box.appendChild(mappa);

        const sides = document.createElement('div');
        sides.className = 'bp-war-sides';
        sides.appendChild(warSideColumn(w, 'A', player));
        sides.appendChild(warSideColumn(w, 'B', player));
        box.appendChild(sides);

        // Il costo che si accumula.
        const costo = document.createElement('div');
        costo.className = 'bp-war-cost';
        const totA = Wr.sideTotal(w, 'A', t), totB = Wr.sideTotal(w, 'B', t);
        const alleati = (w.membri || []).filter(m => !m.capo && m.ritiro == null && Wr.entered(m)).length;
        const perTurno = Wr.LEADER_QUOTA * 2 + Wr.ALLY_QUOTA * alleati;
        costo.innerHTML = 'Bottino maturato: <b>' + totA + '</b> da una parte, <b>' + totB +
            '</b> dall’altra. Cresce di <b>' + perTurno + '</b> monete a turno. Chi perde paga la sua parte, ' +
            'chi vince se la spartisce.';
        box.appendChild(costo);
        const strappate = document.createElement('div');
        strappate.className = 'bp-war-cost';
        strappate.textContent = 'Province strappate al nemico: ' +
            warTakesText([a ? a.name : '?', b ? b.name : '?'], ga.warTakes(w)) + '.';
        box.appendChild(strappate);
        if (w.premi) {
            const prem = document.createElement('div');
            prem.className = 'bp-war-cost';
            prem.textContent = 'Ognuna paga ' + Wr.WAR_BOUNTY + ' monete. Con ' +
                Wr.FULL_TAKEN + ' province e dal ' + Wr.FULL_TURNS + '° turno di guerra la resa nemica vale +' +
                Wr.PRESTIGE_WIN + ' prestigio al capo; prima, +' + Wr.PRESTIGE_EASY + '.';
            box.appendChild(prem);
        }

        // ULTIMATUM: il capo aggredito deve ancora rispondere.
        const attende = Wr.awaitingReply && Wr.awaitingReply(w);
        if (attende) {
            const ult = document.createElement('div');
            ult.className = 'bp-war-stake bp-war-ultimatum';
            const left = Wr.replyTurnsLeft(w);
            const io = String(w.dif) === String(player.id);
            ult.textContent = io
                ? '⏳ Devi rispondere. Accetti (o attacchi ' + (a ? a.name : '?') + '): in palio ' + Wr.RANSOM +
                  ' monete a testa, che crescono a ogni turno. Paghi ' + Wr.RANSOM + ': è una resa, e chi ti attacca entro ' +
                  Wr.RESA_TURNS + ' turni perde ' + Wr.RESA_PRESTIGE + ' prestigio. Ti resta' +
                  (left === 1 ? ' questo turno' : 'no ' + left + ' turni') +
                  ', poi paghi ' + Wr.RANSOM + ' d’ufficio e attaccarti diventa gratis.'
                : '⏳ ' + (b ? b.name : '?') + ' non ha ancora risposto: ' + left + (left === 1 ? ' turno' : ' turni') +
                  ' per accettare, o paga ' + Wr.RANSOM + ' monete a ' + (a ? a.name : '?') + '.';
            box.appendChild(ult);
        }

        const me = Wr.memberOf(w, player.id);
        if (me) {
            const st = Wr.stakeOf(w, player.id, t);
            const mio = document.createElement('div');
            mio.className = 'bp-war-stake';
            const nemicoCapo = warPlayer(Wr.leaderOf(w, Wr.other(me.lato)));
            mio.textContent = st.ritirato
                ? 'Ti sei ritirato: se il tuo schieramento perde paghi ' + st.paga + ' monete, se vince non incassi.'
                : !st.entrato
                    ? 'Sei schierato, ma non ancora in guerra: entri col primo attacco contro ' +
                      (nemicoCapo ? nemicoCapo.name : '?') + ' o i suoi alleati. Fino ad allora non paghi e non incassi.'
                    : 'Se vincete incassi ' + st.incasso + ' monete' + warPrestige(w, me.lato, 'resa', player, t) +
                      '. Se perdete ne paghi ' + st.paga + warPrestige(w, Wr.other(me.lato), 'resa', player, t) + '.';
            box.appendChild(mio);
        }

        const acts = document.createElement('div');
        acts.className = 'bp-war-acts';
        const turnWhy = myTurn ? null : 'Solo nel tuo turno.';
        if (!me) {
            const puo = ga.warJoinable(player).some(x => x.id === w.id);
            if (puo) {
                ['A', 'B'].forEach(lato => {
                    const capo = warPlayer(Wr.leaderOf(w, lato));
                    const nemico = warPlayer(Wr.leaderOf(w, Wr.other(lato)));
                    const btn = actionButton('Schierati con ' + (capo ? capo.name : '?'), null, turnWhy, () => {
                        const patti = nemico && window.Diplomacy &&
                            window.Diplomacy.pactsWith(player, nemico.id).length;
                        R.confirm({
                            title: 'Schierarti con ' + (capo ? capo.name : '?') + '?',
                            text: 'Schierarti è una dichiarazione d’intenti: entri in guerra col primo attacco contro ' +
                                (nemico ? nemico.name : '?') + ' o i suoi alleati. Da quel turno maturi ' + Wr.ALLY_QUOTA +
                                ' monete a turno se vincete, e ne paghi altrettante se perdete.' +
                                (patti ? '\nI tuoi patti con ' + nemico.name + ' si rompono.' : ''),
                            ok: 'Schierati', cancel: 'Aspetta', tone: patti ? 'danger' : undefined
                        }, () => run(GA().joinWar(player, w.id, lato)));
                    });
                    btn.classList.add('bp-war-join');
                    btn.style.setProperty('--war-col', warColors(w)[lato]);
                    acts.appendChild(btn);
                });
            }
        }
        if (me) {
            // Consiglio di guerra: la chat di gruppo del proprio schieramento.
            const chat = document.createElement('button');
            chat.type = 'button'; chat.className = 'bp-mini bp-war-chat';
            chat.textContent = '💬 Consiglio di guerra';
            chat.title = 'Chat di gruppo con il tuo schieramento';
            chat.addEventListener('click', () => {
                chatChannel = 'grp:' + w.id + ':' + me.lato;
                if (openSheet !== 'chat') showSheet('chat');
                else renderChat(player);
            });
            acts.appendChild(chat);
        }
        if (me && me.ritiro == null && attende && String(w.dif) === String(player.id)) {
            acts.appendChild(actionButton('⚔ Accetta la guerra', null, turnWhy, () => run(GA().answerWar(player, w.id))));
            acts.appendChild(actionButton('💰 Paga ' + Wr.RANSOM + ' e chiudi', null, turnWhy, () => R.confirm({
                title: 'Pagare il riscatto?',
                text: 'Paghi ' + Wr.RANSOM + ' monete a ' + (a ? a.name : '?') + ' e la guerra finisce subito: è una resa. ' +
                    'Se ' + (a ? a.name : '?') + ' ti attacca entro ' + Wr.RESA_TURNS + ' turni perde ' + Wr.RESA_PRESTIGE +
                    ' prestigio. Quel che non hai diventa debito.' +
                    (w.premi ? '\nPerdi ' + Wr.PRESTIGE_RANSOM_LOSS + ' prestigio.' : ''),
                ok: 'Pago', cancel: 'Aspetta', tone: 'danger'
            }, () => run(GA().ransomWar(player, w.id)))));
        }
        if (me && me.ritiro == null) {
            if (me.capo) {
                const altroId = Wr.leaderOf(w, Wr.other(me.lato));
                const altro = warPlayer(altroId);
                if (Wr.whitePeaceOpen(w, t)) {
                    const accetta = w.paceDa != null && String(w.paceDa) === String(altroId);
                    const mia = w.paceDa != null && String(w.paceDa) === String(player.id);
                    acts.appendChild(actionButton(accetta ? '🕊 Accetta la pace bianca' : '🕊 Proponi pace bianca',
                        null, turnWhy || (mia ? 'Proposta inviata: aspetta ' + (altro ? altro.name : '') + '.' : null),
                        () => run(GA().whitePeace(player, w.id))));
                }
                // PACE NEGOZIATA: in qualunque turno, con una cifra.
                const tr = w.trattato;
                if (tr && String(tr.da) === String(altroId)) {
                    const pago = tr.pagaLato === me.lato;
                    const nota = document.createElement('div');
                    nota.className = 'bp-war-stake bp-war-treaty';
                    nota.textContent = '⚖ ' + (altro ? altro.name : '?') + ' propone la pace: ' +
                        (pago ? 'il tuo schieramento paga ' : 'il tuo schieramento incassa ') + tr.importo +
                        ' monete e la guerra finisce.';
                    acts.appendChild(nota);
                    acts.appendChild(actionButton('✔ Accetta la pace', null, turnWhy, () => R.confirm({
                        title: 'Accettare la pace?',
                        text: (pago ? 'Il tuo schieramento paga ' + tr.importo + ' monete, divise in proporzione alle quote. ' +
                                'Quel che manca in cassa diventa debito, fino a ' + Wr.DEBT_MAX + ' a turno.'
                            : 'Il tuo schieramento incassa ' + tr.importo + ' monete, divise in proporzione alle quote.' +
                                warPrestige(w, me.lato, 'trattato', player, t).replace(' e ', '\nIn più ').replace(/(.)$/, '$1.')) +
                            '\nLa guerra finisce. Non è una resa: attaccarvi dopo non costa prestigio.',
                        ok: 'Accetto', cancel: 'Aspetta'
                    }, () => run(GA().answerTreaty(player, w.id, true)))));
                    acts.appendChild(actionButton('✖ Rifiuta', null, turnWhy, () => run(GA().answerTreaty(player, w.id, false))));
                } else if (tr && String(tr.da) === String(player.id)) {
                    const nota = document.createElement('div');
                    nota.className = 'bp-war-stake bp-war-treaty';
                    nota.textContent = '⚖ Hai proposto la pace: ' + tr.importo + ' monete pagate dal ' +
                        (tr.pagaLato === me.lato ? 'tuo schieramento' : 'suo schieramento') + '. Aspetti ' +
                        (altro ? altro.name : '?') + '. Puoi cambiare la proposta.';
                    acts.appendChild(nota);
                }
                {
                    const key = w.id;
                    const ts = warUI.trattato[key] || (warUI.trattato[key] = { io: true, n: null });
                    const maxOf = io => Wr.treatyMax(w, io ? me.lato : Wr.other(me.lato), t);
                    if (ts.n == null) ts.n = Math.max(50, Math.round(maxOf(ts.io) / 2 / 50) * 50);
                    const row = document.createElement('div');
                    row.className = 'bp-trade-row bp-war-subsidy bp-war-treaty-row';
                    const num = document.createElement('input');
                    num.type = 'number'; num.min = '1'; num.step = '50'; num.value = ts.n;
                    num.className = 'bp-trade-sel bp-war-num';
                    num.addEventListener('input', () => { ts.n = parseInt(num.value, 10) || 0; });
                    const sel = document.createElement('select');
                    sel.className = 'bp-trade-sel';
                    [[true, 'le paghiamo noi (max ' + maxOf(true) + ')'], [false, 'le paga ' + (altro ? altro.name : 'lui') +
                        ' (max ' + maxOf(false) + ')']].forEach(([v, txt]) => {
                        const o = document.createElement('option');
                        o.value = v ? '1' : '0'; o.textContent = txt; if (v === ts.io) o.selected = true;
                        sel.appendChild(o);
                    });
                    sel.addEventListener('change', () => { ts.io = sel.value === '1'; });
                    const btn = document.createElement('button');
                    btn.type = 'button'; btn.className = 'bp-mini';
                    btn.textContent = '⚖ Proponi la pace';
                    btn.title = 'Fine della guerra con una cifra: decide ' + (altro ? altro.name : 'l’altro capo');
                    btn.disabled = !myTurn;
                    btn.addEventListener('click', () => run(GA().proposeTreaty(player, w.id, ts.n, ts.io)));
                    row.appendChild(num); row.appendChild(sel); row.appendChild(btn);
                    acts.appendChild(row);
                }
                const st = Wr.stakeOf(w, player.id, t);
                acts.appendChild(actionButton('🏳 Chiedi la resa', null, turnWhy, () => R.confirm({
                    title: 'Arrenderti?',
                    text: 'Il tuo schieramento perde. Paghi ' + st.paga + ' monete subito; ' +
                        'quel che manca diventa debito, prelevato fino a ' + Wr.DEBT_MAX + ' monete a turno.' +
                        (w.premi ? '\nPerdi ' + Wr.PRESTIGE_LOSS + ' prestigio.' : ''),
                    ok: 'Mi arrendo', cancel: 'Combatto ancora', tone: 'danger'
                }, () => run(GA().surrenderWar(player, w.id)))));
            } else {
                acts.appendChild(actionButton('↩ Ritirati', null, turnWhy, () => R.confirm({
                    title: 'Ritirarti dalla guerra?',
                    text: !Wr.entered(me)
                        ? 'Non eri ancora entrato in guerra: esci e basta, senza pagare né incassare.'
                        : 'Non costa nulla, ma la tua quota (' + Wr.quotaOf(w, me, t) + ' monete) resta: ' +
                          'se il tuo schieramento perde la paghi, se vince non incassi.',
                    ok: 'Mi ritiro', cancel: 'Resto', tone: 'danger'
                }, () => run(GA().leaveWar(player, w.id)))));
            }
            // Sussidio a un membro attivo del proprio lato.
            const compagni = Wr.members(w, me.lato).filter(m => m.ritiro == null && String(m.id) !== String(player.id));
            if (compagni.length) {
                const key = w.id;
                const st = warUI.sussidio[key] || (warUI.sussidio[key] = { a: compagni[0].id, n: 100 });
                if (!compagni.some(m => String(m.id) === String(st.a))) st.a = compagni[0].id;
                const row = document.createElement('div');
                row.className = 'bp-trade-row bp-war-subsidy';
                const sel = document.createElement('select');
                sel.className = 'bp-trade-sel';
                compagni.forEach(m => {
                    const o = document.createElement('option');
                    const p = warPlayer(m.id);
                    o.value = m.id; o.textContent = p ? p.name : '?';
                    if (String(m.id) === String(st.a)) o.selected = true;
                    sel.appendChild(o);
                });
                sel.addEventListener('change', () => { st.a = sel.value; });
                const num = document.createElement('input');
                num.type = 'number'; num.min = '1'; num.step = '50'; num.value = st.n;
                num.className = 'bp-trade-sel bp-war-num';
                num.addEventListener('input', () => { st.n = parseInt(num.value, 10) || 0; });
                const btn = document.createElement('button');
                btn.type = 'button'; btn.className = 'bp-mini';
                btn.textContent = '🪙 Finanzia';
                btn.title = 'Manda monete a un regno del tuo schieramento';
                btn.disabled = !myTurn;
                btn.addEventListener('click', () => run(GA().warSubsidy(player, w.id, st.a, st.n)));
                row.appendChild(sel); row.appendChild(num); row.appendChild(btn);
                acts.appendChild(row);
            }
        }
        if (acts.childNodes.length) box.appendChild(acts);
        return box;
    }

    // Solo le guerre in cui si è dentro o di cui si è stati avvisati
    // (confinanti o legati da patto a uno dei capi): le altre non si sanno.
    function diploWars(player) {
        const ga = GA(), Wr = window.Wars;
        if (!ga || !ga.openWars || !Wr) return [];
        const mine = w => !!Wr.memberOf(w, player.id);
        return ga.openWars().filter(w => mine(w) ||
            ga.warAudience(w).some(p => String(p.id) === String(player.id)))
            .sort((x, y) => (mine(y) ? 1 : 0) - (mine(x) ? 1 : 0));
    }

    function diploWarCard(player, myTurn) {
        const ga = GA();
        const Wr = window.Wars;
        if (!ga || !ga.openWars || !Wr) return null;
        const wars = diploWars(player);
        const card = document.createElement('div');
        card.className = 'bp-trade-card bp-war-card';
        card.innerHTML = '<div class="bp-trade-head">⚔ Guerre in corso' +
            (wars.length ? ' <span class="bp-trade-badge">' + wars.length + '</span>' : '') + '</div>';

        const debiti = (player.debitiGuerra || []).reduce((s, d) => s + (d.resto || 0), 0);
        if (debiti > 0) {
            card.insertAdjacentHTML('beforeend', '<div class="bp-war-debt">Debito di guerra: <b>' + debiti +
                '</b> monete. Si preleva da sé, fino a ' + Wr.DEBT_MAX + ' a turno.</div>');
        }
        if (!wars.length) {
            card.insertAdjacentHTML('beforeend', '<div class="bp-empty-hint">Nessuna guerra dichiarata. ' +
                'Ogni turno di guerra vale ' + Wr.LEADER_QUOTA + ' monete al capo che vince e ' + Wr.ALLY_QUOTA +
                ' a ogni suo alleato: le paga chi perde. Ogni provincia tolta al nemico paga ' + Wr.WAR_BOUNTY +
                ' monete, e una vittoria piena vale +' + Wr.PRESTIGE_WIN + ' prestigio.</div>');
        }
        wars.forEach(w => card.appendChild(warBlock(player, w, myTurn)));

        // Dichiarare guerra.
        const bersagli = ga.warTargets(player);
        if (bersagli.length) {
            if (!warUI.verso || !bersagli.some(p => String(p.id) === String(warUI.verso))) warUI.verso = bersagli[0].id;
            const row = document.createElement('div');
            row.className = 'bp-trade-row bp-war-declare';
            const sel = document.createElement('select');
            sel.className = 'bp-trade-sel';
            bersagli.forEach(p => {
                const o = document.createElement('option');
                o.value = p.id; o.textContent = p.name;
                if (String(p.id) === String(warUI.verso)) o.selected = true;
                sel.appendChild(o);
            });
            sel.addEventListener('change', () => { warUI.verso = sel.value; });
            row.appendChild(sel);
            card.appendChild(row);
            card.appendChild(actionButton('⚔ Dichiara guerra', null, myTurn ? null : 'Solo nel tuo turno.', () => {
                const altro = warPlayer(warUI.verso);
                if (!altro) return;
                const patti = window.Diplomacy && window.Diplomacy.pactsWith(player, altro.id).length;
                R.confirm({
                    title: 'Dichiarare guerra a ' + altro.name + '?',
                    text: 'Lo sapranno tutti i regni in contatto con voi due, e potranno schierarsi. ' +
                        'Ogni turno di guerra vale ' + Wr.LEADER_QUOTA + ' monete: le paga chi si arrende.' +
                        '\nOgni provincia tolta al nemico paga ' + Wr.WAR_BOUNTY + ' monete. La sua resa vale +' + Wr.PRESTIGE_WIN +
                        ' prestigio con ' + Wr.FULL_TAKEN + ' province prese e dal ' + Wr.FULL_TURNS + '° turno di guerra, altrimenti +' +
                        Wr.PRESTIGE_EASY + '. Se ti arrendi tu, −' + Wr.PRESTIGE_LOSS + '.' +
                        (patti ? '\nI tuoi patti con ' + altro.name + ' si rompono.' : ''),
                    ok: 'Dichiara guerra', cancel: 'Lascia stare', tone: 'danger'
                }, () => run(GA().declareWar(player, altro.id)));
            }));
        }
        return card;
    }

    // CONTATTO VIA MARE (§Diplomazia): i regni che non confinano con te ma che
    // una tua nave raggiunge. Mandarla stabilisce il contatto (una volta per
    // turno): da lì il regno entra fra quelli con cui trattare. La scheda compare
    // solo se c'è almeno un regno raggiungibile così.
    function diploSeaContactCard(player, myTurn) {
        const ga = GA();
        if (!ga || !ga.seaContactTargets) return null;
        const mete = ga.seaContactTargets(player);
        if (!mete.length) return null;
        const usato = ga.seaContactUsed && ga.seaContactUsed(player);
        const card = document.createElement('div');
        card.className = 'bp-trade-card';
        card.innerHTML = '<div class="bp-trade-head">⛵ Contatto via mare</div>' +
            '<div class="bp-trade-cost">Regni che non confinano con te ma che una tua nave raggiunge. ' +
            'Mandala con un ambasciatore: da quel momento potrete trattare. Una nave per turno; resta all\'ancora.</div>';
        mete.forEach(m => {
            const altro = R.players().find(p => p.id === m.id);
            const item = document.createElement('div');
            item.className = 'bp-trade-offer';
            item.innerHTML =
                '<div class="bp-trade-offer-head"><span class="bp-trade-dot" style="background:' +
                ((altro && altro.color) || '#888') + '"></span><span class="bp-trade-from"></span></div>' +
                '<div class="bp-trade-terms"></div>';
            item.querySelector('.bp-trade-from').textContent = m.name;
            const lab = id => { const p = R.engine.path(id); return p ? R.provinceLabel(p) : id; };
            item.querySelector('.bp-trade-terms').textContent =
                (m.scafo === 'vascello' ? 'Veliero' : 'Nave') + ' da ' + lab(m.da) + ' → ' + lab(m.approdo);
            const why = !myTurn ? 'Solo nel tuo turno.'
                : (usato ? 'Hai già mandato una nave in questo turno.' : null);
            item.appendChild(actionButton('Manda la nave', null, why,
                () => run(GA().seaContact(player, m.id))));
            card.appendChild(item);
        });
        return card;
    }

    // Riquadro "concedi attacco": scegli una tua provincia e la offri al partner.
    function diploConsentRow(player, altro, myTurn) {
        const wrap = document.createElement('div');
        wrap.className = 'bp-trade-row';
        wrap.style.marginTop = '4px';
        const mie = R.ownedPaths(player.name);
        const sel = document.createElement('select');
        sel.className = 'bp-trade-sel';
        const key = String(altro.id);
        mie.forEach(pt => {
            const o = document.createElement('option');
            o.value = pt.id; o.textContent = R.provinceLabel(pt);
            if (diploUI.consenso[key] === pt.id) o.selected = true;
            sel.appendChild(o);
        });
        if (!diploUI.consenso[key] && mie[0]) diploUI.consenso[key] = mie[0].id;
        sel.addEventListener('change', () => { diploUI.consenso[key] = sel.value; });
        wrap.appendChild(sel);
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'bp-mini';
        b.textContent = '🏳 Concedi attacco';
        b.title = 'Permetti a ' + altro.name + ' di attaccare questa provincia senza rompere il patto';
        b.disabled = !myTurn;
        b.addEventListener('click', () => run(GA().grantAttack(player, altro.id, diploUI.consenso[key] || (mie[0] && mie[0].id))));
        wrap.appendChild(b);
        return wrap;
    }

    // Riquadro "chiedi rinforzi": scegli una TUA provincia e gli dici che è lì
    // che il fronte cede (regola dell'utente: "lo si potesse esplicitamente
    // chiedere indicando dove servirebbe averli"). È un messaggio, non un
    // obbligo: l'alleato deciderà se marciare.
    function diploHelpRow(player, altro, myTurn) {
        const wrap = document.createElement('div');
        wrap.className = 'bp-trade-row';
        wrap.style.marginTop = '4px';
        const mie = R.ownedPaths(player.name);
        const sel = document.createElement('select');
        sel.className = 'bp-trade-sel';
        const key = 'h' + altro.id;
        // Le province più scoperte in cima: è lì che serve aiuto, ed è la sola
        // cosa che il giocatore deve poter trovare senza cercare.
        mie.slice()
            .sort((a, b) => R.countPiece(a, 'soldato') - R.countPiece(b, 'soldato'))
            .forEach(pt => {
                const o = document.createElement('option');
                o.value = pt.id;
                o.textContent = R.provinceLabel(pt) + ' (' + R.countPiece(pt, 'soldato') + ')';
                if (diploUI.consenso[key] === pt.id) o.selected = true;
                sel.appendChild(o);
            });
        if (!diploUI.consenso[key] && sel.options.length) diploUI.consenso[key] = sel.options[0].value;
        sel.addEventListener('change', () => { diploUI.consenso[key] = sel.value; });
        wrap.appendChild(sel);
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'bp-mini';
        b.textContent = '🆘 Chiedi rinforzi';
        b.title = 'Chiedi a ' + altro.name + ' di mandare uomini in questa provincia';
        b.disabled = !myTurn;
        b.addEventListener('click', () =>
            run(GA().askReinforcements(player, altro.id, diploUI.consenso[key] || (sel.options[0] && sel.options[0].value))));
        wrap.appendChild(b);
        return wrap;
    }

    // Le richieste d'aiuto: quelle ARRIVATE (a cui rispondere marciando) e quelle
    // MANDATE (che si possono ritirare). Vivono in una card sola perché sono la
    // stessa conversazione vista dai due capi.
    function diploHelpCard(player, myTurn) {
        const card = document.createElement('div');
        const inbox = GA().helpInbox(player);
        const outbox = GA().helpOutbox(player);
        card.className = 'bp-trade-card';
        card.innerHTML = '<div class="bp-trade-head">Richieste di rinforzi' +
            (inbox.length ? ' <span class="bp-trade-badge">' + inbox.length + '</span>' : '') + '</div>';
        if (!inbox.length && !outbox.length) {
            card.insertAdjacentHTML('beforeend',
                '<div class="bp-empty-hint">Nessuna richiesta. Con un\'alleanza (o il patto dei rinforzi) ' +
                'puoi chiedere uomini indicando dove servono, e mandarne tu dalla fase d\'attacco.</div>');
            return card;
        }
        inbox.forEach(h => {
            const chi = R.players().find(p => String(p.id) === String(h.da));
            const item = document.createElement('div');
            item.className = 'bp-trade-offer';
            item.innerHTML =
                '<div class="bp-trade-offer-head"><span class="bp-trade-dot" style="background:' +
                ((chi && chi.color) || '#888') + '"></span><span class="bp-trade-from"></span></div>' +
                '<div class="bp-trade-terms"></div>';
            item.querySelector('.bp-trade-from').textContent = (chi ? chi.name : 'Un alleato') + ' chiede aiuto';
            item.querySelector('.bp-trade-terms').textContent = provNameOf(h.prov) +
                ' · turno ' + (h.turno || R.turn());
            const acts = document.createElement('div');
            acts.className = 'bp-trade-acts';
            const look = document.createElement('button');
            look.type = 'button'; look.className = 'bp-mini';
            look.textContent = '🔍 Guarda il fronte';
            look.title = 'Chiude il foglio e inquadra la provincia: da una tua confinante, ' +
                'nella fase di spostamento potrai mandargli rinforzi';
            look.addEventListener('click', () => { showSheet(null); R.fitToProvinces([h.prov]); });
            acts.appendChild(look);
            item.appendChild(acts);
            card.appendChild(item);
        });
        outbox.forEach(h => {
            const item = document.createElement('div');
            item.className = 'bp-trade-offer';
            item.innerHTML = '<div class="bp-trade-offer-head"><span class="bp-trade-from"></span></div>' +
                '<div class="bp-trade-terms"></div>';
            item.querySelector('.bp-trade-from').textContent = 'Hai chiesto aiuto a ' + h.aNome;
            item.querySelector('.bp-trade-terms').textContent = provNameOf(h.prov);
            const acts = document.createElement('div');
            acts.className = 'bp-trade-acts';
            const b = document.createElement('button');
            b.type = 'button'; b.className = 'bp-mini';
            b.textContent = '✕ Ritira';
            b.disabled = !myTurn;
            b.addEventListener('click', () => run(GA().cancelHelp(player, h.a, h.prov)));
            acts.appendChild(b);
            item.appendChild(acts);
            card.appendChild(item);
        });
        return card;
    }

    function provNameOf(provId) {
        const p = R.engine && R.engine.path(provId);
        return p ? R.provinceLabel(p) : provId;
    }

    function diploInboxCard(player, myTurn) {
        const card = document.createElement('div');
        card.className = 'bp-trade-card';
        const D = window.Diplomacy;
        const list = (player.pattiProposte || []);
        card.innerHTML = '<div class="bp-trade-head">Araldi alla porta' +
            (list.length ? ' <span class="bp-trade-badge">' + list.length + '</span>' : '') + '</div>';
        if (!list.length) {
            card.insertAdjacentHTML('beforeend', '<div class="bp-empty-hint">Nessuna proposta in arrivo.</div>');
            return card;
        }
        list.forEach(off => {
            const mitt = R.players().find(p => p.id === off.da);
            const item = document.createElement('div');
            item.className = 'bp-trade-offer';
            item.innerHTML =
                '<div class="bp-trade-offer-head"><span class="bp-trade-dot" style="background:' +
                ((mitt && mitt.color) || '#888') + '"></span><span class="bp-trade-from"></span></div>' +
                '<div class="bp-trade-terms">' + (off.sciogli ? 'Sciogliere: ' : '') + D.LABEL[off.tipo] + '</div>';
            item.querySelector('.bp-trade-from').textContent = (mitt ? mitt.name : 'Un regno') +
                (off.sciogli ? ' chiede lo scioglimento' : ' propone');

            const acts = document.createElement('div');
            acts.className = 'bp-trade-acts';
            const yes = document.createElement('button');
            yes.type = 'button'; yes.className = 'bp-mini'; yes.textContent = '✓ Accetta';
            yes.disabled = !myTurn;
            yes.addEventListener('click', () => run(GA().acceptPact(player, off.id)));
            const no = document.createElement('button');
            no.type = 'button'; no.className = 'bp-mini'; no.textContent = '✕ Rifiuta';
            no.disabled = !myTurn;
            no.addEventListener('click', () => run(GA().declinePact(player, off.id)));
            acts.appendChild(yes); acts.appendChild(no);
            item.appendChild(acts);
            card.appendChild(item);
        });
        return card;
    }

    // ---------- diplomazia: avvisi dai patti (§Diplomazia) ----------
    // Gli ESITI dei patti (accettato / sciolto / TRADITO / scaduto / consenso
    // concesso) arrivano spesso nel turno di un altro regno: il giocatore li
    // scopre QUI, all'apertura del suo, con la stessa pergamena degli editti.
    // game-actions li lascia in player.pattiAvvisi; qui si srotolano una volta.
    function pactLabel(tipo) {
        return (typeof Diplomacy !== 'undefined' && Diplomacy.LABEL && Diplomacy.LABEL[tipo]) || 'patto';
    }
    // Testo degli avvisi di GUERRA (§Guerra); stringa vuota se non è uno di loro.
    function warNoticeText(a) {
        const n = a.prestigio || 0;
        const base = warNoticeBase(a);
        return base && n ? base + ' ' + (n > 0 ? '+' : '−') + Math.abs(n) + ' prestigio.' : base;
    }
    // " e +5 prestigio" se la guerra finisse adesso così; vuoto se non cambia nulla.
    function warPrestige(w, vince, tipo, player, turno) {
        const x = window.Wars.prestigeOutcome(w, vince, tipo, turno).find(p => String(p.id) === String(player.id));
        return x ? ' e ' + (x.punti > 0 ? '+' : '−') + Math.abs(x.punti) + ' prestigio' : '';
    }
    // "Inghilterra 4 (2 ancora tenute), Francia 1": il conto delle prese per lato.
    function warTakesText(capi, conto) {
        return ['A', 'B'].map((l, i) => {
            const c = (conto || {})[l] || { prese: 0, tenute: 0 };
            return capi[i] + ' ' + c.prese + (c.tenute < c.prese ? ' (' + c.tenute + ' ancora ' +
                (c.tenute === 1 ? 'tenuta' : 'tenute') + ')' : '');
        }).join(', ');
    }
    function warNoticeBase(a) {
        const lato = a.capoNome || (a.lato === 'A' ? 'chi ha dichiarato guerra' : 'chi l’ha subita');
        switch (a.tipo) {
            case 'guerraSubita': return a.conNome + ' ti ha DICHIARATO GUERRA. I regni vicini lo sanno e possono schierarsi. ' +
                'Devi rispondere entro ' + ((window.Wars && window.Wars.REPLY_TURNS) || 2) + ' turni: accetta la guerra (o attacca ' +
                a.conNome + ') e ' + ((window.Wars && window.Wars.RANSOM) || 300) + ' monete diventano il bottino in palio, ' +
                'oppure arrenditi pagando ' + ((window.Wars && window.Wars.RANSOM) || 300) + ' monete. ' +
                'Se non rispondi le paghi d’ufficio, e attaccarti dopo non costerà nulla. Foglio 🕊 Diplomazia → Guerre in corso.';
            case 'guerraAccettata': return a.conNome + ' ha accettato la guerra ' + (a.guerraNome || '') + ': si combatte.';
            case 'guerraDichiarata': return a.conNome + ' ha dichiarato guerra a ' + a.controNome +
                '. Puoi schierarti dal foglio 🕊 Diplomazia: chi entra prima incassa di più.';
            case 'guerraAlleato': return a.conNome + ' si è schierato con ' + lato + ' nella guerra ' + (a.guerraNome || '') + '.';
            case 'guerraRitiro': return a.conNome + ' si è ritirato dalla guerra ' + (a.guerraNome || '') + '.';
            case 'guerraEntrato': return a.conNome + ' è entrato in guerra al fianco di ' + (a.capoNome || '?') +
                ' nella guerra ' + (a.guerraNome || '') + ': ha sferrato il primo attacco.';
            case 'guerraTrattatoProposta': return a.conNome + ' propone la pace nella guerra ' + (a.guerraNome || '') + ': ' +
                a.importo + ' monete pagate ' + (a.pagaLui ? 'dal suo schieramento' : 'dal tuo schieramento') +
                '. Rispondi dal foglio 🕊 Diplomazia.';
            case 'guerraTrattatoRifiutato': return a.conNome + ' ha rifiutato la tua proposta di pace (' + a.importo +
                ' monete) nella guerra ' + (a.guerraNome || '') + ': si combatte ancora.';
            case 'guerraTrattatoIncassa': return 'Pace negoziata nella guerra ' + (a.guerraNome || '') + ': incassi ' +
                (a.importo || 0) + ' monete.';
            case 'guerraTrattatoPaga': return 'Pace negoziata nella guerra ' + (a.guerraNome || '') + ': paghi ' +
                (a.importo || 0) + ' monete (quel che manca in cassa diventa debito).';
            case 'guerraPaceProposta': return a.conNome + ' propone la pace bianca: nessuno paga. Rispondi dal foglio 🕊 Diplomazia.';
            case 'guerraPace': return 'Pace bianca nella guerra ' + (a.guerraNome || '') + ': nessuno paga.';
            case 'guerraVinta': return 'Vittoria nella guerra ' + (a.guerraNome || '') + ': ' + a.conNome +
                (a.riscatto === 'auto' ? ' non ha risposto in tempo e paga il riscatto.'
                    : a.riscatto ? ' ha pagato il riscatto per non combattere.' : ' si è arreso.') +
                ' La tua parte: ' + (a.importo || 0) + ' monete.';
            case 'guerraPersa': if (a.riscatto) return 'Guerra ' + (a.guerraNome || '') + ' chiusa col riscatto' +
                (a.riscatto === 'auto' ? ' (nessuna risposta in tempo)' : '') + ': ' +
                (a.importo ? 'paghi ' + a.importo + ' monete; quel che non hai diventa debito.' : 'tu non paghi nulla.');
                return 'Sconfitta nella guerra ' + (a.guerraNome || '') + ': devi ' + (a.importo || 0) +
                ' monete. Quel che non hai ora diventa debito.';
            case 'guerraPrese': return 'Guerra ' + (a.guerraNome || '') + ': ' + (a.mosse || []).map(m => m.chi +
                ' strappa ' + m.n + (m.n === 1 ? ' provincia a ' : ' province a ') + m.a).join('; ') +
                '. Dall’inizio della guerra: ' + warTakesText(a.capi || ['?', '?'], a.conto) + '.';
            case 'guerraSussidio': return a.conNome + ' ti manda ' + (a.importo || 0) + ' monete per la guerra.';
            default: return '';
        }
    }
    // ---------- diplomazia: proposte di patto in arrivo (§Diplomazia) ----------
    // (regola dell'utente) Come le richieste di commercio, una proposta di patto
    // deve COMPARIRE a inizio turno, non restare nascosta in un pannello: un
    // pop-up per accettarla o rifiutarla lì. Una per volta, cedendo il passo alle
    // pergamene. "Più tardi" (Esc/click fuori) la lascia in sospeso: torna al
    // render successivo. Le proposte vivono in player.pattiProposte finché non si
    // decide, quindi non serve un flag "letto".
    function pactGrantText(tipo) {
        switch (tipo) {
            case 'alleanza': return 'Concede tutto: non vi attaccate, visione condivisa e accesso militare reciproco.';
            case 'alleanzaTempo': return 'Tutti i privilegi dell\'alleanza, per ' +
                ((typeof Diplomacy !== 'undefined' && Diplomacy.TIMED) || 5) + ' turni, poi scade da sé.';
            case 'nonBelligeranza': return 'Un impegno a non attaccarvi.';
            case 'rinforzi': return 'Accesso militare: rinforzi e passaggio fra i vostri territori.';
            case 'vista': return 'Vi vedrete a vicenda oltre la nebbia.';
            case 'commercio': return 'Migliora i rapporti, sconta i dazi navali e permette rotte commerciali fra i vostri Mercati.';
            default: return '';
        }
    }

    // Gli avvisi delle rotte commerciali (§7) viaggiano in `pattiAvvisi` col tipo
    // `rotta…`: stessa pergamena dell'araldo e stessa voce della cronaca.
    function routeNoticeText(a) {
        const dove = a.prov ? routeProvLabel(a.prov) : '';
        switch (a.tipo) {
            case 'rottaAccettata': return a.conNome + ' ha accettato la rotta commerciale: la carovana parte a ogni giro.';
            case 'rottaRifiutata': return a.conNome + ' ha rifiutato la tua proposta di rotta commerciale.';
            case 'rottaSciolta':
                if (a.motivo === 'interrotta') return 'La rotta con ' + a.conNome + ' si è sciolta: il corridoio è rimasto interrotto troppo a lungo.';
                if (a.motivo === 'mercato') return 'La rotta con ' + a.conNome + ' si è sciolta: il Mercato' +
                    (a.dove ? ' di ' + a.dove : '') + ' è venuto meno. Per riaprirla serve una rotta nuova da un altro Mercato.';
                if (a.motivo === 'scomparso') return 'La rotta con ' + a.conNome + ' è finita: uno dei due regni non esiste più.';
                return a.conNome + ' ha sciolto la rotta commerciale con te.';
            case 'rottaInterrotta': return 'La carovana con ' + a.conNome + ' non è partita: un Mercato dell\'accordo è dormiente.';
            case 'rottaSaltata': return 'La carovana con ' + a.conNome + ' è rimasta ferma: ' + (a.mancante || 'un regno') +
                ' non aveva le merci concordate.';
            case 'rottaRazziata': return a.chi
                ? 'La carovana con ' + a.conNome + ' è stata RAZZIATA da ' + a.chi + ' a ' + dove + ': merci perse e niente bonus.'
                : 'Una tua rotta con ' + a.conNome + ' è stata interrotta: la carovana non è arrivata.';
            case 'rottaNavaleDazio': return 'Dazi a ' + snodoNome(a.snodo) + ': ' + a.monete + ' monete incassate.';
            case 'rottaNavaleScaduta': return (a.voce === 'ordine' ? 'Il tuo ordine di ' : 'Il tuo lotto di ') + a.n + ' ' + resName(a.res) +
                ' sulla ' + a.conNome + (a.perso ? ' è chiuso: lì non hai più un emporio.' : ' è scaduto.') + ' La custodia è tornata a te.';
            case 'rottaNavaleChiuso': return a.conNome + ' ti ha chiuso lo snodo di ' + snodoNome(a.snodo) + ': le tue merci non passano.';
            case 'rottaNavaleRiaperto': return a.conNome + ' ti ha riaperto lo snodo di ' + snodoNome(a.snodo) + '.';
            default: return '';
        }
    }
    function snodoNome(s) { const x = window.NavalRoutes && window.NavalRoutes.SNODI[s]; return x ? x.nome : s; }
    function isRouteNotice(a) { return !!(a && typeof a.tipo === 'string' && a.tipo.indexOf('rotta') === 0); }
    // Le proposte a cui il giocatore ha GIÀ risposto (accettate o rifiutate) in
    // questa sessione. Serve perché la risposta rimuove la proposta dallo stato
    // locale, ma un'eco stantia dal cloud (o un refresh del driver dei bot) può
    // ri-aggiungerla a `pattiProposte` prima che la scrittura propaghi: senza
    // questo filtro la proposta si ripresentava anche dopo aver risposto (bug
    // segnalato dall'utente). Gli id sono unici (newTradeId), quindi sopprimere
    // per id è sicuro. "Ci penso dopo" (Esc/clic fuori) la lascia in attesa.
    let pactAnswered = new Set();
    // Si apre da 📣 Aggiornamenti; la stessa proposta sta fra gli araldi in 🕊.
    function openPactProposal(playerId, offId) {
        const player = R.players().find(p => p.id === playerId);
        const off = player && (player.pattiProposte || []).find(o => o && o.id === offId);
        if (!off || !R.confirm || pactAnswered.has(offId)) return;
        if (observing(player)) { showNotice(SPECTATE_MSG, false); return; }
        if (!isPlaying(player)) { showNotice('Potrai rispondere all\'araldo nel tuo turno.', false); return; }

        const mittente = R.players().find(p => p.id === off.da);
        const nome = mittente ? mittente.name : 'Un regno';
        const costa = typeof Diplomacy !== 'undefined' && Diplomacy.costsPrestige && Diplomacy.costsPrestige(off.tipo);
        const rispondi = fn => () => {
            pactAnswered.add(off.id);
            const p = currentPlayer();
            if (p) run(GA()[fn](p, off.id));
        };
        R.confirm({
            title: off.sciogli ? 'Un araldo chiede congedo' : 'Un araldo alla tua corte',
            text: off.sciogli
                ? 'Un messo di ' + nome + ' chiede di sciogliere di comune accordo ' + pactLabel(off.tipo).toLowerCase() +
                  '. Se accetti, il patto cade per entrambi senza perdita di prestigio; se rifiuti, l\'alleanza resta ' +
                  '(e chi la vuole lasciare dovrà romperla, pagando).'
                : 'Un messo di ' + nome + ' reca una proposta di ' + pactLabel(off.tipo).toLowerCase() + '. ' +
                pactGrantText(off.tipo) + ' ' +
                (costa ? 'Un\'alleanza, se rotta, costa prestigio a chi tradisce.'
                       : 'È un patto leggero: si può sciogliere senza costo.'),
            ok: 'Accetta',
            cancel: 'Rifiuta',
            later: 'Ci penso dopo'
        }, rispondi('acceptPact'), rispondi('declinePact'));
    }

    // ---------- «IL CONSIGLIO SI RIUNISCE» (regola dell'utente) ----------
    // Il Consiglio della Corona siede due volte per ciclo e vale un decreto per
    // seduta: se nessuno lo dice, un giocatore può lasciar passare la finestra
    // senza accorgersi che c'era. Voce in 📣 Aggiornamenti per tutta la seduta,
    // finché il decreto non c'è. Se la corona è scivolata verso l'Equilibrio a
    // inizio ciclo lo dice qui, e non in una pergamena a parte.
    function councilNotice(player) {
        const P = POL();
        if (!P || !R.confirm || !isPlaying(player)) return null;
        if (!R.getCapitalPathFor(player)) return null;      // senza Capitale non siede
        const turno = R.turn();
        const slot = P.councilSlot(turno, player.nato || 1);
        if (!slot) return null;
        // Se il decreto di questa seduta c'è già, non c'è niente da annunciare.
        if ((GA().councilIssued(player, turno) || []).length >= P.MAX_DECREES) return null;
        const left = P.councilTurnsLeft(turno, player.nato || 1);
        return {
            key: 'consiglio|' + P.cycleOf(turno) + '|' + slot, slot,
            quando: left > 1 ? 'hai ' + left + ' turni per decidere.' : 'si decide in questo turno.'
        };
    }

    function openCouncil(player, c) {
        const P = POL();
        const ritorno = player.politicaRitorno;
        const righe = [];
        if (c.slot === 'straordinaria') {
            righe.push('Il Consiglio è convocato in via straordinaria: un decreto per ' +
                'correggere la rotta, verso l\'equilibrio o verso l\'estremo.');
        } else {
            righe.push('Si apre il Consiglio della Corona: un decreto per stabilire ' +
                'l\'orientamento del ciclo.');
            if (ritorno && ritorno.ciclo === P.cycleOf(R.turn())) {
                righe.push('I favori concessi si dimenticano: la corona è scivolata da ' +
                    P.grade(ritorno.da).label + ' a ' + P.grade(ritorno.a).label + '.');
            }
        }
        righe.push('La corona oggi è ' + P.grade(player.politica || 0).label + '. ' + capitalize(c.quando));

        R.confirm({
            title: 'Il Consiglio si riunisce',
            text: righe.join('\n\n'),
            ok: 'Apri la Corona',
            cancel: 'Più tardi'
        }, () => {
            if (ownsBoard(player)) { addAck(player, c.key); renderUpdates(currentPlayer() || player); }
            if (openSheet !== 'corona') showSheet('corona');
        });
    }

    // ---------- schieramento automatico dei rinforzi obbligatori ----------
    // (richiesta dell'utente) I rinforzi OBBLIGATORI (Capitale +1, Città +1,
    // Fortezza max 5: +1 lì e +1 a 4 confinanti) hanno una destinazione sola: non c'è niente da decidere, e
    // nemmeno da confermare. A inizio turno si posano TUTTI da soli, senza
    // pop-up né avviso: il giocatore se li ritrova già al loro posto. Una
    // volta per turno.
    let boundDeployedFor = null;

    // ---------- TOUR GUIDATO del primo turno (richiesta dell'utente) ----------
    // Una manciata di fumetti che indicano i pezzi della plancia, uno per volta,
    // col resto dello schermo oscurato. Parte da solo al PRIMO turno del regno
    // (turno di nascita, `player.nato`), una volta per browser — è una comodità
    // di chi guarda, non stato di partita: localStorage, come suono e velocità.
    // Il ❓ della barra in alto lo riapre quando si vuole. Non tocca il motore:
    // apre e chiude soltanto colonna e fogli, cioè cose che fa anche la mano.
    const TOUR_KEY = 'risiko_tour_v1';
    let tourEl = null;
    let tourStep = 0;
    let tourSteps = [];
    let tourAskedFor = null;
    // OBBLIGATORIA al primo turno (regola dell'utente): partita da sola non ha
    // né "Salta" né "Chiudi", Esc non la chiude, e si segna vista solo
    // arrivando in fondo. Riaperta col ❓ (dal secondo turno) si chiude quando si vuole.
    let tourForced = false;

    function tourDone() {
        try { return localStorage.getItem(TOUR_KEY) === '1'; } catch (e) { return false; }
    }
    function markTourDone() {
        try { localStorage.setItem(TOUR_KEY, '1'); } catch (e) { /* senza storage si rivede: pazienza */ }
    }

    function buildTourSteps(player) {
        if (document.body.classList.contains('mobile-lite')) return buildLiteTourSteps(player);
        const steps = [
            { titolo: 'Benvenuto, ' + player.name,
              testo: 'La mappa è il tuo tavolo: tutto il resto ci sta sopra. Un minuto per vedere dove sono i comandi?',
              primo: true },
            { sel: '#board-end-turn',
              titolo: 'Il tuo turno',
              testo: 'Accanto c\'è di chi è il turno. Ogni turno è un decennio: quando hai finito, "Fine turno" passa la mano al regno successivo.' },
            { sel: '#board-right-tab',
              titolo: 'La colonna del turno',
              testo: 'Questa linguetta apre e chiude la colonna con tutto quel che serve ad agire adesso. Quando tocca a te si accende.' },
            { sel: '#bp-status', apri: true,
              titolo: 'Il cruscotto',
              testo: 'Monete (ed entrate), province controllate con i rinforzi del prossimo turno, fede di stato e, sotto, le scorte di risorse. Sono i numeri con cui si decide ogni mossa.' },
            { sel: '#bp-phases', apri: true,
              titolo: 'Le quattro fasi',
              testo: 'Il turno va in quest\'ordine: Schiera → Costruisci → Attacca → Sposta. Non si torna indietro. Cliccare un\'altra cartella serve solo a sbirciarla: i suoi comandi restano spenti.' },
            { sel: '#bp-recruit-pool', apri: true,
              titolo: 'Schierare le reclute',
              testo: 'Qui vedi quante reclute hai. Clicca una tua provincia sulla mappa e usa + e − che compaiono sopra di lei. Quelle obbligatorie (Capitale, Città, Fortezza) vanno al loro posto da sole.' },
            { sel: '#map-wrapper',
              titolo: 'Si comanda dalla mappa',
              testo: 'In Attacca e Sposta seleziona una tua provincia: le mete possibili si accendono a righe diagonali. Cliccane una e sopra compare il cursore: quanti uomini, che probabilità, e via.' },
            { sel: '#bp-next-phase', apri: true,
              titolo: 'Avanti',
              testo: 'Finito con una fase, questo bottone passa alla successiva. Dopo l\'ultima resta solo "Fine turno".' },
            { sel: '#board-updates',
              titolo: 'Aggiornamenti',
              testo: 'Province perse, patti, guerre, eventi, lettere: tutte le notizie arrivano qui. Il numero dice quante ne hai da leggere. Clicca una notizia per aprirla e premi "Così sia" per spuntarla.' },
            { sel: '#board-dock',
              titolo: 'Da consultare',
              testo: '👑 Corona: Popolarità, obiettivi, il regno in numeri. 🕊 Diplomazia: patti e rapporti. ⚖ Mercato: scambi. 💬 Chat. 📜 Costi: prezzi ed effetti di ogni costruzione, apribile in qualunque momento.' }
        ];
        if (!R.getCapitalPathFor(player)) {
            steps.push({ titolo: 'Primo consiglio: la Capitale',
                testo: 'Il regno non ha ancora una Capitale. Costruiscila in fase Costruisci (500 monete, nessun soldato): senza, niente Popolarità né fede di stato. Meglio una provincia interna, lontana dai confini — e porta in dono la prima strada.' });
        }
        steps.push({ sel: '#board-help',
            titolo: 'Tutto qui',
            testo: tourForced
                ? 'Dal prossimo turno questa guida si riapre col bottone ❓ Guida, in alto a destra. Buon regno!'
                : 'Questa guida si riapre da qui quando vuoi. Buon regno!', ultimo: true });
        return steps;
    }

    // La guida della vista semplice: indica solo i pezzi che sul telefono si vedono.
    function buildLiteTourSteps(player) {
        const steps = [
            { titolo: 'Benvenuto, ' + player.name,
              testo: 'Questa è la vista semplice per il telefono: un turno rapido in pochi tocchi. Vediamo dove sono i comandi.',
              primo: true },
            { sel: '#board-reinforce',
              titolo: 'Le reclute',
              testo: 'Quante reclute hai in mano. Arrivano a inizio turno: le obbligatorie (Capitale, Città, Fortezza) vanno al loro posto da sole.' },
            { sel: '#lite-bar',
              titolo: 'La barra del turno',
              testo: 'Dice in che fase sei (Schiera → Costruisci → Attacca → Sposta) e cosa fare. I bottoni sono le scorciatoie, per esempio "Tutte ai confini".' },
            { sel: '#map-wrapper',
              titolo: 'Si comanda dalla mappa',
              testo: 'Un dito trascina, due dita zoomano. Tocca una tua provincia: in Schiera compaiono + e −; in Attacca e Sposta le mete si accendono a righe, toccane una e scegli quanti uomini.' },
            { sel: '#board-updates',
              titolo: 'Aggiornamenti',
              testo: 'Il 📣 raccoglie tutte le notizie: il numero dice quante ne hai da leggere. Toccane una per aprirla e premi "Così sia" per spuntarla.' },
            { sel: '#lb-next',
              titolo: 'Avanti e Fine turno',
              testo: 'Finita una fase, passi alla successiva. All\'ultima il bottone diventa "Fine turno".' },
            { sel: '#board-lite-crown',
              titolo: 'La corona',
              testo: 'Popolarità, obiettivi del ciclo e il regno in numeri. In fase Costruisci, il bottone 🔨 della barra apre le costruzioni della provincia che tocchi.' }
        ];
        if (!R.getCapitalPathFor(player)) {
            steps.push({ sel: '#lite-bar', titolo: 'Primo consiglio: la Capitale',
                testo: 'Il regno non ha ancora una Capitale: tocca "🏛 Fonda la Capitale". Ti proponiamo il posto migliore, puoi sceglierne un altro. Costa 500 monete e porta la prima strada.' });
        }
        steps.push({ sel: '#board-lite-menu',
            titolo: 'Tutto qui',
            testo: 'Nel menu ⋯ trovi il suono, cosa fare se scadono le 6 ore, questa guida e la versione completa (commerci, diplomazia, spie). Buon regno!',
            ultimo: true });
        return steps;
    }

    function tourVisible(el) {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return (r.width > 2 && r.height > 2) ? r : null;
    }

    function placeTour() {
        if (!tourEl) return;
        const st = tourSteps[tourStep];
        const hole = tourEl.querySelector('.tour-hole');
        const card = tourEl.querySelector('.tour-card');
        const rect = st.sel ? tourVisible(document.querySelector(st.sel)) : null;
        const vw = window.innerWidth, vh = window.innerHeight, M = 12;
        // Senza un pezzo da indicare il fumetto sta in basso al centro, non in
        // mezzo allo schermo: la guida non deve coprire la mappa (regola dell'utente).
        if (!rect) {
            hole.style.cssText = 'display:none';
            card.style.left = Math.max(M, (vw - card.offsetWidth) / 2) + 'px';
            // In vista semplice in fondo c'è la barra del turno: il fumetto va in alto.
            const topbar = document.body.classList.contains('mobile-lite') && $('board-topbar');
            card.style.top = (topbar ? topbar.getBoundingClientRect().bottom + M
                : Math.max(M, vh - card.offsetHeight - 3 * M)) + 'px';
            return;
        }
        const pad = 6;
        const L = rect.left - pad, T = rect.top - pad, W = rect.width + pad * 2, H = rect.height + pad * 2;
        hole.style.cssText = 'display:block;left:' + L + 'px;top:' + T + 'px;width:' + W + 'px;height:' + H + 'px';
        const cw = card.offsetWidth, ch = card.offsetHeight, gap = 16;
        const clampX = x => Math.min(vw - cw - M, Math.max(M, x));
        const clampY = y => Math.min(vh - ch - M, Math.max(M, y));
        let x, y;
        if (rect.bottom + gap + ch <= vh - M) { x = clampX(rect.left + rect.width / 2 - cw / 2); y = rect.bottom + gap; }
        else if (rect.top - gap - ch >= M) { x = clampX(rect.left + rect.width / 2 - cw / 2); y = rect.top - gap - ch; }
        else if (rect.left - gap - cw >= M) { x = rect.left - gap - cw; y = clampY(rect.top + rect.height / 2 - ch / 2); }
        else if (rect.right + gap + cw <= vw - M) { x = rect.right + gap; y = clampY(rect.top + rect.height / 2 - ch / 2); }
        // Il pezzo occupa quasi tutto lo schermo (la mappa): il fumetto va
        // nell'angolo in basso a sinistra, dentro, non al centro della scena.
        else { x = clampX(rect.left + 2 * M); y = clampY(rect.bottom - ch - 2 * M); }
        card.style.left = x + 'px';
        card.style.top = y + 'px';
    }

    function showTourStep(i) {
        tourStep = Math.max(0, Math.min(tourSteps.length - 1, i));
        const st = tourSteps[tourStep];
        if (st.apri && !rightOpen()) setRightOpen(true);
        const card = tourEl.querySelector('.tour-card');
        const n = tourSteps.length;
        card.innerHTML = '';
        const head = document.createElement('div');
        head.className = 'tour-count';
        head.textContent = st.primo ? 'Guida della plancia' : (tourStep + ' di ' + (n - 1));
        const t = document.createElement('div');
        t.className = 'tour-title';
        t.textContent = st.titolo;
        const p = document.createElement('div');
        p.className = 'tour-text';
        p.textContent = st.testo;
        const acts = document.createElement('div');
        acts.className = 'tour-actions';
        const btn = (label, cls, fn) => {
            const b = document.createElement('button');
            b.type = 'button'; b.className = cls; b.textContent = label;
            b.addEventListener('click', fn);
            acts.appendChild(b);
            return b;
        };
        let main;
        if (st.primo) {
            if (!tourForced) btn('Salta', 'tour-skip', () => closeTour());
            main = btn('Continua', 'tour-next', () => showTourStep(1));
        } else {
            if (!tourForced) btn('Chiudi guida', 'tour-skip', () => closeTour());
            if (tourStep > 1) btn('‹ Indietro', 'tour-back', () => showTourStep(tourStep - 1));
            main = btn(st.ultimo ? 'Ho capito' : 'Continua', 'tour-next',
                () => st.ultimo ? closeTour() : showTourStep(tourStep + 1));
        }
        card.append(head, t, p, acts);
        main.focus();
        placeTour();
        // La colonna del turno si apre con una transizione: si rimisura quando
        // si è assestata, se no il riquadro punta dove stava prima.
        setTimeout(placeTour, 360);
    }

    function onTourKey(e) {
        if (!tourEl) return;
        // Obbligatoria: Esc non la chiude e passa oltre (la plancia resta usabile, i fogli si chiudono).
        if (e.key === 'Escape') { if (!tourForced) { e.preventDefault(); e.stopPropagation(); closeTour(); } }
        else if (e.key === 'ArrowRight') { e.preventDefault(); if (tourStep < tourSteps.length - 1) showTourStep(tourStep + 1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); if (tourStep > 1) showTourStep(tourStep - 1); }
    }

    function startTour(player, forced) {
        if (tourEl || !player) return;
        tourForced = !!forced;
        if (openSheet) showSheet(null);
        if (costsOpen) showCosts(false);
        tourSteps = buildTourSteps(player);
        tourEl = document.createElement('div');
        tourEl.id = 'ui-tour';
        tourEl.innerHTML = '<div class="tour-hole"></div><div class="tour-card" role="dialog" aria-live="polite"></div>';
        document.body.appendChild(tourEl);
        window.addEventListener('resize', placeTour);
        document.addEventListener('keydown', onTourKey, true);
        showTourStep(0);
    }

    function closeTour() {
        if (!tourEl) return;
        tourEl.remove();
        tourEl = null;
        window.removeEventListener('resize', placeTour);
        document.removeEventListener('keydown', onTourKey, true);
        tourForced = false;
        markTourDone();
        syncHelpBtn(currentPlayer());
    }

    function firstTurnOf(player) { return R.turn() <= ((player && player.nato) || 1); }

    // Il ❓ si offre dal secondo turno del regno in poi (o dopo che la guida
    // obbligatoria è stata completata): al primo turno la guida arriva da sé.
    function syncHelpBtn(player) {
        const b = $('board-help');
        if (b) b.style.display = (player && firstTurnOf(player) && !tourDone()) ? 'none' : '';
    }

    // Parte da sola al primo turno del regno, quando non c'è nient'altro sullo
    // schermo: cede a pergamene, conferme e alla scelta di conquista, e riprova
    // al render successivo.
    function maybeStartTour(player) {
        syncHelpBtn(player);
        if (tourEl || tourDone() || spectating) return;
        // Al primo turno A PARTITA AVVIATA (regola dell'utente): con la partita
        // solo preparata (turnoDi null) non parte. Non serve che sia il turno di
        // questo regno: la guida non copre niente, la si legge anche nell'attesa.
        if (R.turnoDi() === null || R.turnoDi() === undefined) return;
        if (!firstTurnOf(player)) return;
        const key = player.id + '@' + R.turn();
        if (tourAskedFor === key) return;
        const busy = () => document.getElementById('ui-foundation') ||
            document.getElementById('ui-confirm') || document.getElementById('ui-conquest');
        if (busy()) return;
        tourAskedFor = key;
        setTimeout(() => {
            const p = currentPlayer();
            if (!p || p.id !== player.id || busy() || tourDone()) { tourAskedFor = null; return; }
            startTour(p, true);
        }, 700);
    }

    if ($('board-help')) $('board-help').addEventListener('click', () => {
        const p = currentPlayer();
        if (p && !spectating) startTour(p, false);
    });

    function autoDeployBound(player) {
        if (!isPlaying(player) || !inPhase(player, 'schiera')) return;
        if (!ownsBoard(player)) return;  // non schierare d'ufficio per un regno che sbircio
        if (!GA().boundTotal(player)) return;
        const key = player.id + '@' + R.turn();
        if (boundDeployedFor === key) return;
        boundDeployedFor = key;
        run(GA().deployAllBound(player));
    }

    // ---------- 📣 AGGIORNAMENTI: le notifiche del regno ----------
    // (regola dell'utente, 2026-12-25) Le notizie NON si aprono più da sole come
    // pop-up (tranne la guerra subita, showWarDeclared): comparivano una volta, venivano segnate lette prima di essere viste
    // e un ricaricamento le perdeva. Ora stanno tutte qui, "da leggere", finché il
    // giocatore non ne apre la pergamena e preme «Così sia». Chiuderla con ✕, Esc
    // o un clic fuori NON la spunta. Le lette restano ancora qualche turno e
    // si possono riaprire; le non lette restano anche nel ciclo dopo.
    //
    // Dove sta il "letto": sul record del regno (`letto` di ogni avviso). Online
    // però si scrive la partita solo nel proprio turno: una spunta data mentre
    // gioca un altro si tiene in localStorage (`acks`) e passa sul record al primo
    // render del proprio turno (flushAcks). Spunta solo il legittimo giocatore
    // (ownsBoard): un admin che sbircia apre le pergamene ma non le consuma.
    function cycleStartTurn(turn) { return Math.floor((turn - 1) / 10) * 10 + 1; }
    function yearAt(turno) {
        const t = turno || R.turn();
        return (typeof Chronicle !== 'undefined' && Chronicle.yearOfTurn) ? Chronicle.yearOfTurn(t) : t;
    }
    function provLabelOf(id) {
        const p = R.engine && R.engine.path && R.engine.path(id);
        return p ? R.provinceLabel(p) : id;
    }

    // Impronta di un avviso: uguale prima e dopo il giro su Firestore, che
    // riordina le chiavi delle mappe. Se il contenuto cambia (un dazio che cresce)
    // l'avviso torna da leggere.
    function noticeKey(list, a) {
        const stable = v => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']'
            : (v && typeof v === 'object')
                ? '{' + Object.keys(v).filter(k => k !== 'letto' && v[k] !== undefined).sort()
                    .map(k => k + ':' + stable(v[k])).join(',') + '}'
                : JSON.stringify(v);
        const s = stable(a);
        let h = 5381;
        for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
        return list + '|' + (a.turno || 0) + '|' + h.toString(36) + s.length.toString(36);
    }

    const ACK_MAX = 300;
    const ackSets = {};
    function isOnlineGame() {
        return typeof MultiplayerSync !== 'undefined' && !!MultiplayerSync.isConfigured;
    }
    function acksOf(player) {
        if (!ackSets[player.id]) {
            let l = [];
            // In locale e in single player il record si salva sempre: basta la memoria.
            if (isOnlineGame()) {
                try { l = JSON.parse(localStorage.getItem('risiko_letti_' + player.id) || '[]'); } catch (e) { l = []; }
            }
            ackSets[player.id] = new Set(Array.isArray(l) ? l : []);
        }
        return ackSets[player.id];
    }
    function addAck(player, key) {
        const set = acksOf(player);
        set.add(key);
        if (!isOnlineGame()) return;
        try { localStorage.setItem('risiko_letti_' + player.id, JSON.stringify([...set].slice(-ACK_MAX))); }
        catch (e) { /* privato: resta in memoria */ }
    }
    const NOTICE_LISTS = ['editti', 'eventiAvvisi', 'conquisteSubite', 'pattiAvvisi', 'commerciAvvisi',
        'obiettiviAvvisi', 'welfareAvvisi', 'spedizioniAvvisi'];
    function flushAcks(player) {
        if (!isOnlineGame() || !isPlaying(player) || !ownsBoard(player)) return;
        const set = acksOf(player);
        if (!set.size) return;
        let changed = false;
        NOTICE_LISTS.forEach(k => (player[k] || []).forEach(a => {
            if (a && !a.letto && set.has(noticeKey(k, a))) { a.letto = true; changed = true; }
        }));
        if (changed) R.save();
    }

    // Lettere del Papa: vivono nella chat, quindi il letto è solo di questo browser.
    function papaKey(m) { return m.ts || m.id || (m.regno + '|' + m.testo); }
    function papaSeen(player) {
        try { return new Set(JSON.parse(localStorage.getItem('risiko_papa_msg_' + (player.id || player.name)) || '[]')); }
        catch (e) { return new Set(); }
    }
    function markPapaSeen(player, m) {
        const seen = papaSeen(player);
        seen.add(papaKey(m));
        try { localStorage.setItem('risiko_papa_msg_' + (player.id || player.name), JSON.stringify([...seen])); }
        catch (e) { /* privato */ }
        addAck(player, 'papa|' + papaKey(m));
    }

    // ---- i testi di ogni famiglia di avvisi ----
    function pactNoticeText(a) {
        const patto = pactLabel(a.patto).toLowerCase();
        const uomini = n => (n || 0) + (n === 1 ? ' uomo' : ' uomini');
        switch (a.tipo) {
            case 'accettato': return a.conNome + ' ha accettato: ' + patto + ' in vigore.';
            case 'rotto': return a.conNome + ' ha sciolto il patto con te (' + patto + ').';
            case 'sciolto': return a.conNome + ' ha accettato di sciogliere ' + patto + ': nessuno perde prestigio.';
            case 'sciogliRifiutato': return a.conNome + ' ha rifiutato di sciogliere ' + patto + ': l\'alleanza resta.';
            case 'tradito': return a.conNome + ' ti ha TRADITO: ha infranto ' + patto + ' e ti ha attaccato.';
            case 'scaduto': return 'L\'accordo con ' + a.conNome + ' (' + patto + ') è giunto a scadenza.';
            case 'consenso': return a.conNome + ' ti concede di attaccare ' + provLabelOf(a.prov) + ' senza rompere il patto.';
            case 'aiuto': return a.conNome + ' chiede rinforzi a ' + provLabelOf(a.prov) +
                ': mandagli rinforzi da una tua provincia confinante, nella fase di spostamento.';
            case 'rinforzi': return a.conNome + ' ha mandato ' + uomini(a.uomini) + ' in tuo aiuto a ' +
                provLabelOf(a.prov) + ': sono tuoi.';
            case 'corpoRientrato': return a.prov
                ? 'Finito il patto con ' + a.conNome + ', il tuo corpo di spedizione (' + uomini(a.uomini) +
                  ') è rientrato a ' + provLabelOf(a.prov) + '.'
                : 'Finito il patto con ' + a.conNome + ', il tuo corpo di spedizione non aveva dove tornare e si è sciolto.';
            case 'contattoMare': return 'Una nave di ' + a.conNome + ' è approdata a ' + provLabelOf(a.prov) +
                ' con un ambasciatore: ora i vostri regni sono in contatto e potete trattare.';
            case 'contattoRotta': return 'Dopo tre scambi per mare sei in contatto con ' + a.conNome + ': ora potete trattare.';
            default: return warNoticeText(a) || (isRouteNotice(a) ? routeNoticeText(a) : '');
        }
    }

    function wreckText(a) {
        const dir = (GA().EXPED_DIR_LABEL && GA().EXPED_DIR_LABEL[a.dir]) || a.dir || '?';
        const rotta = 'In rotta verso ' + dir + ', al ' + a.turniInMare + 'º turno di mare aperto, ';
        return a.tipo === 'totale'
            ? rotta + 'una tempesta ha inghiottito la nave e gli ultimi ' + a.morti +
                (a.morti === 1 ? ' uomo a bordo' : ' uomini a bordo') + ': la spedizione è perduta.'
            : rotta + 'il mare si è preso ' + a.morti +
                (a.morti === 1 ? ' uomo dell\'equipaggio.' : ' uomini dell\'equipaggio.');
    }

    function conquestText(a) {
        return (a.capitale ? 'LA CAPITALE ' : '') + a.nome + ' è caduta in mano a ' + a.da +
            (a.difensori ? ' (' + a.difensori + (a.difensori === 1 ? ' difensore travolto' : ' difensori travolti') + ')' : '') + '.' +
            (a.tesoro ? ' Il tesoro del regno passa a ' + a.da + '.' : '') +
            (a.prestigioPerso ? ' Perdi ' + a.prestigioPerso + ' punto di prestigio.' : '') +
            (a.nuovaCapitale ? ' La nuova Capitale è ' + a.nuovaCapitale + ', la tua Città con più uomini.' : '');
    }

    // Migliorie civiche (senza `kind`) e magazzino/manutenzione del regno (`kind`)
    // di UN avviso: una voce sola, con tutte le righe nella pergamena.
    function welfareLines(a) {
        const verbo = { dormiente: 'è andata dormiente', riattivata: 'è tornata attiva', crollata: 'è CROLLATA' };
        const resLabel = k => (GR().RES_LABEL && GR().RES_LABEL[k]) || k;
        const out = { righe: [], crolli: 0, regno: false, bad: false };
        (a.eventi || []).forEach(ev => {
            if (ev && ev.kind) {
                const line = upkeepEventLine(ev, provLabelOf);
                if (line) { out.righe.push(line); out.regno = true; if (upkeepEventBad(ev)) out.bad = true; }
                return;
            }
            // Senza `key` ed `esito` è un avviso che questa versione non sa
            // leggere: meglio tacere che stampare «undefined».
            if (!ev || !ev.key || !verbo[ev.esito]) return;
            let frase = GR().welfareLabel(ev.key) + ' ' + verbo[ev.esito];
            if (ev.esito === 'dormiente') frase += ': mancava 1 ' + resLabel(ev.res) +
                '. Procurala entro la prossima manutenzione o crollerà.';
            else if (ev.esito === 'crollata') frase += ': senza 1 ' + resLabel(ev.res) +
                ' per due manutenzioni. Per riaverla va ricostruita a prezzo pieno.';
            else frase += ' (1 ' + resLabel(ev.res) + ' versata).';
            if (ev.esito === 'crollata') out.crolli++;
            if (ev.esito !== 'riattivata') out.bad = true;
            out.righe.push(frase);
        });
        return out;
    }

    // Tutte le voci del pannello: prima le non lette, poi le più recenti.
    // Voce = {key, turno, ico, cat, text, bad, letto, foglio | apri, spunta}
    //   foglio  ciò che si passa a R.showFoundation
    //   apri    azione al posto della pergamena (proposte, Consiglio)
    //   spunta  come si segna letta (assente = si toglie da sé, rispondendo)
    function collectUpdates(player) {
        const turn = R.turn ? R.turn() : 0;
        if (!turn || !player) return [];
        const from = cycleStartTurn(turn);
        const acks = acksOf(player);
        const out = [];
        let seq = 0;
        const push = v => { if (v.text) out.push(Object.assign({ seq: seq++, bad: false }, v)); };
        // Un avviso del record del regno. `foglio` = {tipo, titolo, testo, nota, occhiello}
        const add = (list, a, ico, cat, text, bad, foglio) => {
            if (!a || !text) return;
            const key = noticeKey(list, a);
            const letto = !!a.letto || acks.has(key);
            // Una non letta sopravvive al cambio di ciclo; oltre i 10 turni
            // precedenti è storia vecchia (la pota anche game-actions).
            if ((a.turno || 0) < (letto ? from : from - 10)) return;
            push({
                key, src: a, turno: a.turno || 0, ico, cat, text, bad: !!bad, letto,
                foglio: Object.assign({ testo: text }, foglio),
                spunta: () => {
                    addAck(player, key);
                    // Il record VIVO: uno snapshot può aver sostituito l'oggetto.
                    const vivo = (R.players() || []).find(p => p.id === player.id) || player;
                    (vivo[list] || []).forEach(x => { if (x && !x.letto && noticeKey(list, x) === key) x.letto = true; });
                    R.save();
                }
            });
        };

        (player.editti || []).forEach(e => {
            const t = (e.titolo && e.titolo !== 'Editto') ? e.titolo : '';
            const body = e.testo || t || 'Editto promulgato.';
            add('editti', e, '📜', 'Editto', t && e.testo ? (t + ' — ' + e.testo) : body, false,
                { tipo: 'editto', titolo: e.titolo || 'Editto', testo: body });
        });

        // Eventi storici, scismi e cronache del regno
        (player.eventiAvvisi || []).forEach(a => add('eventiAvvisi', a, '📰', 'Cronaca', a.titolo || a.testo, false,
            { tipo: a.tipo || 'evento', titolo: a.titolo || 'Cronaca del decennio', testo: a.testo || a.titolo, nota: a.nota }));

        // Province perse: niente scadenza, restano finché non le si è viste.
        (player.conquisteSubite || []).forEach(a => add('conquisteSubite', a, '🔥', 'Provincia perduta', conquestText(a), true, {
            tipo: 'conquistaSubita',
            titolo: a.eliminato ? 'Il regno è caduto' : a.capitale ? 'La Capitale è perduta' : 'Una provincia è perduta',
            nota: a.eliminato ? 'Non ti resta nessuna provincia: sei fuori dal gioco.'
                : 'Puoi riprendertela attaccando dalle province confinanti.'
        }));

        // Diplomazia, guerre e rotte
        (player.pattiAvvisi || []).forEach(a => {
            const guerra = !!warNoticeText(a), rotta = !guerra && isRouteNotice(a);
            const bad = a.tipo === 'tradito' || a.tipo === 'guerraSubita' || a.tipo === 'guerraPersa' || a.tipo === 'rottaRazziata';
            const mare = a.tipo === 'contattoMare' || a.tipo === 'contattoRotta';
            add('pattiAvvisi', a, guerra || a.tipo === 'tradito' ? '⚔' : rotta ? '🐫' : mare ? '⛵' : '🕊',
                a.tipo === 'tradito' ? 'Tradimento' : guerra ? 'Guerra' : rotta ? 'Mercato' : 'Diplomazia',
                pactNoticeText(a), bad, {
                    tipo: a.tipo === 'tradito' ? 'tradimento' : 'patto',
                    occhiello: guerra ? 'Guerra — un araldo alla tua corte' : rotta ? 'Commercio — notizie dalle rotte' : undefined,
                    titolo: bad ? 'Un araldo reca cattive nuove' : 'Un araldo reca notizia'
                });
        });

        // Nota: gli attacchi respinti (player.aggressioni) NON entrano qui.

        (player.commerciAvvisi || []).forEach(a => add('commerciAvvisi', a, '⚖', 'Mercato',
            (a.via === 'mare' ? 'Sulla rotta navale, con ' : 'Accordo con ') + a.conNome + ': hai dato ' +
            GR().goodsText(a.dato) + ', ricevuto ' + GR().goodsText(a.ricevuto) + '.', false, {
                tipo: 'commercio', titolo: 'La carovana è tornata',
                nota: 'La ritrovi nello storico dei Commerci' + (a.via === 'mare' ? '.' : ', pronta da riproporre.')
            }));

        // La LEVA degli obiettivi (§10): uomini versati a ciclo chiuso
        (player.obiettiviAvvisi || []).forEach(a => {
            if (!a.leva) return;
            const n = a.leva + (a.leva === 1 ? ' uomo' : ' uomini');
            const imprese = (a.fatti || []).map(f => f.titolo + ' — ' + f.punti + (f.punti === 1 ? ' uomo' : ' uomini'));
            add('obiettiviAvvisi', a, '🎖', 'Leva', 'La leva risponde: ' + n + ' alle armi.', false, {
                tipo: 'leva', titolo: 'La leva risponde alla corona',
                testo: 'Si è chiuso un ciclo e il regno risponde: ' + n + ' alle armi.' +
                    (imprese.length ? '\n\n' + imprese.join('\n') : ''),
                nota: 'Li trovi fra le reclute libere: schierali dove vuoi, in questo turno o nei prossimi.'
            });
        });

        (player.welfareAvvisi || []).forEach(a => {
            const w = welfareLines(a);
            if (!w.righe.length) return;
            const altre = w.righe.length - 1;
            if ((a.eventi || []).every(ev => ev && ev.kind === 'sanita')) {
                add('welfareAvvisi', a, '⚕', 'Sanità',
                    w.righe[0] + (altre ? ' (+' + altre + (altre === 1 ? ' altra voce)' : ' altre voci)') : ''), w.bad, {
                        tipo: 'manutenzione', occhiello: 'Sanità delle città',
                        titolo: w.bad ? 'Malattie nelle città' : 'Città in salute',
                        testo: w.righe.join('\n\n'),
                        nota: 'Con Sanità ' + GR().HEALTH_SAFE + ' in una città non si ammala più nessuno; con 5 arriva un uomo a turno. Le migliorie si costruiscono dalla scheda della città.'
                    });
                return;
            }
            add('welfareAvvisi', a, w.crolli ? '🏛' : w.regno ? '🧾' : '🏛', w.regno ? 'Manutenzione' : 'Capitale',
                w.righe[0] + (altre ? ' (+' + altre + (altre === 1 ? ' altra voce)' : ' altre voci)') : ''), w.bad, {
                    tipo: 'manutenzione',
                    occhiello: w.regno ? 'Magazzino e manutenzione del regno' : undefined,
                    titolo: w.crolli ? 'Le opere della Capitale rovinano'
                        : w.regno ? 'Manutenzione del regno' : 'Manutenzione della Capitale',
                    testo: w.righe.join('\n\n'),
                    nota: w.regno
                        ? 'Le truppe pagano ogni ' + GR().TROOP_UPKEEP_EVERY + ' turni, le strutture (da magazzino livello 2) ogni ' +
                          GR().UPKEEP_EVERY + ' turni; l\'eccedenza oltre il tetto del magazzino si vende a fine turno.'
                        : 'Le migliorie civiche reclamano un contributo ogni 5 turni (§6.1).'
                });
        });

        (player.spedizioniAvvisi || []).forEach(a => add('spedizioniAvvisi', a, '🌊', 'Mare', wreckText(a), true,
            { tipo: 'naufragio', titolo: a.tipo === 'totale' ? 'Naufragio' : 'Il pedaggio del mare' }));

        // Lettere private del Papa, solo del ciclo in corso: le vecchie restano in Chat.
        const seen = papaSeen(player);
        chatMessages.forEach(m => {
            if (m.papa !== true || m.to !== player.name || !m.turno || m.turno < from) return;
            const testo = m.testo || m.msg || '';
            push({
                key: 'papa|' + papaKey(m), turno: m.turno, ico: '✝', cat: 'Il Papa', text: testo,
                letto: seen.has(papaKey(m)) || acks.has('papa|' + papaKey(m)),
                foglio: { tipo: 'editto', occhiello: 'Una lettera da Roma', regno: 'Il Papa', colore: '#7a3a9a',
                    titolo: 'Il Santo Padre ti scrive', testo },
                spunta: () => markPapaSeen(player, m)
            });
        });

        // Doni dell'admin (GameActions.DONI): da leggere finché non li si riscatta.
        GA().giftsFor(player).forEach(d => push({
            key: 'dono|' + d.id, turno: turn, ico: '🎁', cat: d.riscosso ? 'Dono riscattato' : 'Un dono per te',
            text: d.titolo + ' ' + d.reclute + ' soldati e ' + d.monete + ' monete' +
                (d.riscosso ? ', già riscattati.' : ' da riscattare.'),
            letto: d.riscosso,
            apri: () => openGift(d.id)
        }));

        // PREAVVISO della Sanità (solo online, prima che la regola scatti).
        if (GA().cityModelOn() && !GA().healthOn()) {
            const key = 'preavviso|sanita', da = GA().healthFrom();
            push({
                key, turno: turn, ico: '⚕', cat: 'Regola nuova', bad: true, letto: acks.has(key),
                text: 'Dal turno ' + da + ' la Sanità di ogni città decide chi si ammala.',
                foglio: {
                    tipo: 'manutenzione', occhiello: 'Regola nuova', titolo: 'La salute delle città',
                    testo: 'Dal turno ' + da + ', a ogni turno, conta la Sanità di OGNI tua città, Capitale compresa:\n\n' +
                        [0, 2, 3, 4, 5].map(n => {
                            const t = GR().healthTier(n);
                            return 'Sanità ' + (n === 0 ? '0-1' : n) + ': ' + (t.arrivi
                                ? '+' + t.arrivi + ' uomo in una provincia attorno e +' + t.fedelta + ' Fedeltà alla città'
                                : t.attorno ? (t.attorno === 1 ? '1 uomo si ammala' : t.attorno + ' uomini si ammalano') + ' nelle province attorno' + (t.citta ? ' e ' + t.citta + ' in città' : '')
                                : 'nessun effetto');
                        }).join('\n') + '\n\nChi si ammala è perso.',
                    nota: 'Le migliorie di Sanità si costruiscono dalla scheda della città, in fase Costruisci: 3 unità di una risorsa ciascuna.'
                },
                spunta: () => addAck(player, key)
            });
        }

        // Proposte di patto: restano finché non si risponde.
        (player.pattiProposte || []).forEach(o => {
            if (!o || pactAnswered.has(o.id)) return;
            const da = R.players().find(p => p.id === o.da);
            push({
                key: 'proposta|' + o.id, turno: turn, ico: '🕊', cat: 'Attende risposta', letto: false,
                text: (da ? da.name : 'Un regno') + (o.sciogli ? ' chiede di sciogliere ' : ' propone: ') +
                    pactLabel(o.tipo).toLowerCase() + '.',
                apri: () => openPactProposal(player.id, o.id)
            });
        });

        const c = councilNotice(player);
        if (c) push({
            key: c.key, turno: turn, ico: '👑', cat: 'Consiglio della Corona', letto: acks.has(c.key),
            text: 'Il Consiglio si riunisce: ' + c.quando, apri: () => openCouncil(player, c)
        });

        out.sort((x, y) => (x.letto - y.letto) || (y.turno - x.turno) || (y.seq - x.seq));
        return out;
    }

    // APRI/CHIUDI GLI AGGIORNAMENTI (richiesta dell'utente: da telefono il
    // giornale occupava mezzo schermo). Si chiude toccando la testata; chiuso
    // resta una pillola 📣 col numero delle notizie non lette. La scelta è di
    // chi guarda (localStorage); senza scelta, da telefono parte chiuso.
    const UPD_KEY = 'risiko_updates_closed';
    function updatesClosed() {
        let v = null;
        try { v = localStorage.getItem(UPD_KEY); } catch (e) { /* privato */ }
        if (v === '1') return true;
        if (v === '0') return false;
        return liteQuery.matches;
    }
    function syncUpdatesOpen() {
        const box = $('board-updates');
        if (box) box.classList.toggle('closed', updatesClosed());
    }
    let updShown = [];      // le voci disegnate, nell'ordine delle righe
    let updSig = null;      // impronta dell'ultimo disegno
    (function wireUpdates() {
        const head = $('bu-head'), list = $('bu-list');
        if (!head || !list) return;
        const onKey = fn => e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e); }
        };
        const toggle = () => {
            try { localStorage.setItem(UPD_KEY, updatesClosed() ? '0' : '1'); } catch (e) { /* privato */ }
            syncUpdatesOpen();
        };
        head.addEventListener('click', toggle);
        head.addEventListener('keydown', onKey(toggle));
        const open = e => {
            const row = e.target.closest('.bu-item');
            const it = row && updShown[+row.dataset.i];
            const p = currentPlayer();
            if (it && p) openUpdate(p, it);
        };
        list.addEventListener('click', open);
        list.addEventListener('keydown', onKey(open));
        syncUpdatesOpen();
    })();

    function renderUpdates(player) {
        const box = $('board-updates'), list = $('bu-list');
        if (!box || !list) return;
        const turn = R.turn ? R.turn() : 0;
        // Partita non avviata (turno 0): niente giornale.
        if (!turn) { box.style.display = 'none'; return; }
        box.style.display = '';
        syncUpdatesOpen();
        setText('bu-cycle', 'ciclo ' + (Math.floor((turn - 1) / 10) + 1));

        const items = collectUpdates(player);
        updShown = items;
        const nonLette = items.filter(it => !it.letto).length;
        // Righe uguali = non si ridisegna: con i bot in moto un render fra la
        // pressione e il rilascio del dito cambiava la riga e il tocco si perdeva.
        const sig = player.id + JSON.stringify(items.map(it => [it.key, it.letto, it.text]));
        if (sig === updSig) return;
        updSig = sig;

        const cnt = $('bu-count');
        if (cnt) {
            cnt.textContent = String(nonLette);
            cnt.style.display = nonLette ? '' : 'none';
        }
        box.classList.toggle('has-unread', nonLette > 0);
        if (!items.length) {
            list.innerHTML = '<div class="bu-empty">Ancora nessun aggiornamento in questo ciclo.</div>';
            return;
        }
        // HTML con parti statiche; i testi (nomi di regno inclusi) vanno via
        // textContent, come in renderChat: non si concatena testo dei dati.
        const sec = t => '<div class="bu-sec">' + t + '</div>';
        list.innerHTML = items.map((it, i) =>
            (i === 0 && nonLette ? sec('Da leggere') : '') +
            (i === nonLette ? sec('Già letti') : '') +
            '<div class="bu-item' + (it.bad ? ' bad' : '') + (it.letto ? '' : ' unread') +
                '" data-i="' + i + '" role="button" tabindex="0" title="Apri il messaggio">' +
                '<span class="bu-item-ico">' + it.ico + '</span>' +
                '<div class="bu-item-body">' +
                    '<span class="bu-item-cat"></span>' +
                    '<span class="bu-item-text"></span>' +
                '</div>' +
            '</div>'
        ).join('');
        list.querySelectorAll('.bu-item').forEach((row, i) => {
            row.querySelector('.bu-item-cat').textContent = items[i].cat;
            row.querySelector('.bu-item-text').textContent = items[i].text;
        });
    }

    // Il dono si prende SOLO col bottone «Riscatta», e solo nel proprio turno
    // (online si scrive la partita soltanto allora).
    function openGift(id) {
        const player = currentPlayer();
        const d = player && GA().giftsFor(player).find(x => x.id === id);
        if (!d || !R.showFoundation) return;
        const puo = !d.riscosso && isPlaying(player) && ownsBoard(player);
        R.showFoundation({
            tipo: 'natale', anno: yearAt(), regno: player.name,
            titolo: d.titolo, testo: d.testo,
            nota: d.riscosso ? 'Dono già riscattato.'
                : (puo ? '' : 'Potrai riscattarlo nel tuo turno. ') + d.scadenza,
            okLabel: puo ? '🎁 Riscatta' : 'Chiudi',
            onOk: puo ? () => { const p = currentPlayer(); if (p) run(GA().claimGift(p, id)); } : undefined
        });
    }

    // Apre una voce: la pergamena si spunta SOLO con «Così sia» (onOk).
    function openUpdate(player, it) {
        if (it.apri) { it.apri(); return; }
        if (!R.showFoundation) return;
        const spunta = !it.letto && ownsBoard(player);
        R.showFoundation(Object.assign({
            regno: player.name,
            colore: player.color
        }, it.foglio, {
            anno: yearAt(it.turno),
            onOk: spunta ? () => { it.spunta(); renderUpdates(currentPlayer() || player); } : undefined
        }));
    }

    // UNICA ECCEZIONE (regola dell'utente, 2026-12-25): la dichiarazione di guerra
    // subita si apre da sola nel proprio turno, perché c'è una scadenza per
    // rispondere. Chiusa senza «Così sia» resta da leggere e torna al turno dopo.
    const warShown = new Set();
    function showWarDeclared(player) {
        if (!isPlaying(player) || !ownsBoard(player)) return;
        const it = updShown.find(x => !x.letto && x.src && x.src.tipo === 'guerraSubita' &&
            !warShown.has(player.id + '|' + R.turn() + '|' + x.key));
        if (!it) return;
        // Una finestra per volta, e mai sopra una battaglia: si riprova da soli.
        if (tourEl || ['ui-foundation', 'ui-confirm', 'ui-conquest'].some(id => document.getElementById(id)) ||
            (R.battleFxBusy && R.battleFxBusy())) {
            clearTimeout(showWarDeclared._t);
            showWarDeclared._t = setTimeout(() => { const p = currentPlayer(); if (p) showWarDeclared(p); }, 700);
            return;
        }
        warShown.add(player.id + '|' + R.turn() + '|' + it.key);
        openUpdate(player, it);
    }

    function render() {
        // In solitaria la plancia segue il turno: se è cambiato regno, enterKingdom
        // ha già rifatto il render e questo va lasciato cadere.
        if (followTurn()) return;
        const player = currentPlayer();
        if (!player) return;

        // Turno nuovo: si riparte senza selezione ereditata. In partita normale
        // (un solo umano) enterKingdom non viene richiamato a ogni turno, quindi
        // la provincia scelta nell'ultima fase del turno prima resterebbe
        // selezionata — e il cursore di schieramento comparirebbe subito su di
        // essa. (richiesta dell'utente) In schieramento si deve prima cliccare
        // una provincia. Una volta per turno del regno.
        const turnKey = player.id + '@' + R.turn();
        if (turnKey !== lastTurnKey) {
            lastTurnKey = turnKey;
            selectedProvId = null;
            moveArmed = false;
        }

        const paths = R.ownedPaths(player.name);
        const snapshot = snapshotProvinces(player);
        const units = KingdomStats.countUnits(snapshot);
        const capitalPath = R.getCapitalPathFor(player);
        const connectedSet = GA().connectedOf(player);
        const pop = capitalPath ? R.computePopularity(player, capitalPath, connectedSet) : null;

        // I fogli del dock si disegnano SOLO quando sono aperti: chiusi non si
        // vedono, e ridisegnarli a ogni clic e a ogni mossa dei bot costava un
        // terzo del render (obiettivi, regni in gioco, araldi, commerci).
        // showSheet rifà il render quando se ne apre uno, quindi non sono mai vecchi.
        const corona = openSheet === 'corona';
        const obiettivi = openSheet === 'obiettivi';

        syncEditorLink();
        renderTopbar(player, paths);
        if (obiettivi) renderObjectives(player);
        if (corona) renderPolitics(player, pop, paths, connectedSet);
        renderPopEffect(pop, player);
        renderPhases(player);
        renderDeployPanel(player);
        renderSelected(player, connectedSet);
        renderSea(player);
        // Spie (§9.3): i bersagli si calcolano UNA volta per render — li leggono
        // sia il pannello sia la mappa (syncMapOrders), e il conto costa una
        // visita del grafo dei confini.
        if (!inPhase(player, 'costruisci')) spyPicking = false;
        spyChoices = spyPicking ? GA().spyTargets(player) : [];
        renderSpies(player);
        renderWarehouse(player);
        if (openSheet === 'mercato') renderTrade(player);
        renderMarketPulse(player);
        if (openSheet === 'diplomazia') renderDiplomacy(player);
        renderRelations(player);
        renderChat(player);
        syncDockBadges(player);
        flushAcks(player);
        recordCronaca(player);
        renderUpdates(player);
        renderConquest(player);
        renderCapitalChoice(player);
        renderBattle();
        renderMove(player);
        renderProvinceList(player, paths, connectedSet);
        renderMapHud(player);
        // Prima si accendono i bersagli sulla mappa, poi si disegna il cursore
        // d'ordine: renderOrderHud legge `orderTargets` per capire se l'ordine
        // aperto è ancora valido.
        syncMapOrders(player);
        renderOrderHud(player);
        renderLite(player);
        // I confini coi regni di giocatori: strato a parte, non c'entra con le
        // fasi e resta acceso anche quando i bersagli si spengono.
        syncBorderMarks(player);
        renderLeaderboard(player);
        renderTreasury(player, units, snapshot, connectedSet, pop);
        renderArmy(paths, units, pop, capitalPath, connectedSet);
        renderLegend(player);
        renderCityModal(player);

        // Cartella aperta ≠ fase in corso: i comandi di quella cartella si
        // spengono in blocco. L'elenco delle province resta vivo apposta —
        // i suoi + e − esistono solo nella fase 1 vera, e da lì si seleziona
        // una provincia anche mentre si sbircia un'altra cartella.
        if (peeking(player)) {
            ['fase-schiera', 'fase-spie', 'fase-sposta', 'bp-actions'].forEach(id => freeze($(id)));
        }

        if (!hasFitted && paths.length && R.mapReady()) {
            hasFitted = R.fitToProvinces(paths.map(p => p.id));
        }

        showWarDeclared(player);
        showConquestPrompt(player);
        autoDeployBound(player);
        maybeStartTour(player);
    }

    // ---------- manutenzione delle migliorie civiche (§6.1) ----------
    // Ogni 5 turni le migliorie reclamano 1 risorsa (game-actions.maintainWelfare,
    // auto-pagata). L'esito di chi è andato dormiente / si è riattivato / è
    // crollato attende in player.welfareAvvisi; qui lo si srotola una volta sola,
    // con la stessa pergamena degli avvisi di mare. Cede la precedenza a editti,
    // mare, commerci e patti: una pergamena per volta (#ui-foundation).
    // Una riga leggibile per ogni esito di MAGAZZINO E MANUTENZIONE
    // (game-actions.maintainKingdom / applyWarehouseCap): la usano il giornale
    // e la pergamena. null = niente da dire (un conto a zero).
    function upkeepEventLine(ev, provLabel) {
        const resName = k => (GR().RES_LABEL && GR().RES_LABEL[k]) || k;
        const goods = r => GR().RES.filter(k => (r || {})[k] > 0).map(k => r[k] + ' ' + resName(k)).join(', ');
        const label = t => t === 'barca' ? 'Nave' : t === 'vascello' ? 'Veliero' : ((GR().ITEM_LABEL || {})[t] || t);
        const where = id => (provLabel ? provLabel(id) : id);
        switch (ev.kind) {
            case 'conto': {
                const g = goods(ev.versato);
                if (!g) return null;
                return (ev.periodo ? 'Manutenzione pagata: ' : 'Debiti di manutenzione saldati: ') + g + '.';
            }
            case 'magazzino':
                return 'Magazzino pieno (tetto ' + ev.cap + '): ' + ev.totale + ' risorse in eccesso vendute per ' +
                    ev.monete + ' monete' + (ev.perse ? ', ' + ev.perse + ' perse' : '') + ' (' + goods(ev.eccedenza) + ').';
            case 'struttura':
                return ev.esito === 'dormiente'
                    ? label(ev.tipo) + ' a ' + where(ev.prov) + ' è dormiente 💤: mancava 1 ' + resName(ev.res) +
                      '. Non rende finché non la paghi (Salda la manutenzione, fase Costruisci).'
                    : label(ev.tipo) + ' a ' + where(ev.prov) + ' è di nuovo attiva (1 ' + resName(ev.res) + ' versata).';
            case 'strade':
                return 'Strade dissestate: mancano ' + ev.manca + ' Pietra. Niente strade nuove finché non saldi.';
            case 'truppe': {
                // Grano (regola 2026-12-01): più disertori, Capitale + province a caso.
                if (Array.isArray(ev.disertori)) {
                    const n = ev.disertori.length;
                    const conta = {};
                    ev.disertori.forEach(id => { conta[id] = (conta[id] || 0) + 1; });
                    const dove = Object.keys(conta).map(id => conta[id] + ' da ' + where(id) +
                        (id === ev.capitale ? ' (Capitale)' : '')).join(', ');
                    return 'Mancano ' + ev.manca + ' ' + resName(ev.res) + ' per le truppe: ' +
                        (n ? (n === 1 ? 'un fante ha' : n + ' fanti hanno') + ' disertato — ' + dove + '.'
                           : 'nessuno ha potuto disertare (presidi al minimo).') +
                        ' Il Grano che raccogli non salda da solo: decidi tu, in fase Costruisci, se pagare' +
                        ' («Sfama le truppe», anche solo in parte) o lasciarli andare. ' + (ev.tregua
                        ? 'Nella tregua del Grano (fino al turno ' + GR().GRAIN_PAUSE_TO + ') parte 1 fante dalla Capitale' +
                          ' e 1 dalla provincia più popolosa a turno, qualunque sia il Grano mancante.'
                        : 'Senza Grano, a ogni turno disertano fino a ' + GR().GRAIN_DESERT_CAPITAL_MAX +
                          ' fanti dalla Capitale e 1 da una provincia a caso per ogni Grano che manca.');
                }
                const chi = ev.res === 'grano' ? 'fante' : 'cavaliere';
                return 'Mancano ' + ev.manca + ' ' + resName(ev.res) + ' per le truppe: ' +
                    (ev.disertore ? 'un ' + chi + ' ha disertato da ' + where(ev.prov) + '.'
                        : 'nessuno ha potuto disertare (presidi al minimo).') +
                    ' Ne partirà uno a ogni turno finché non paghi.' +
                    (ev.res === 'bestiame' ? ' Il Bestiame che raccogli non salda da solo: decidi tu, in fase Costruisci,' +
                        ' se pagare («Nutri i cavalieri», anche solo in parte) o lasciarli andare.' : '');
            }
            case 'sanita': {
                if (ev.arrivi) return 'Sanità ' + ev.sanita + ' a ' + where(ev.prov) + ': +' + ev.arrivi + ' uomo a ' + where(ev.dove) + '.';
                const conta = {};
                (ev.malati || []).forEach(id => { conta[id] = (conta[id] || 0) + 1; });
                const n = (ev.malati || []).length;
                return 'Sanità ' + ev.sanita + ' a ' + where(ev.prov) + ': ' + (n === 1 ? 'un uomo si è ammalato' : n + ' uomini si sono ammalati') +
                    ' — ' + Object.keys(conta).map(id => conta[id] + ' a ' + where(id)).join(', ') + '.';
            }
            default: return null;
        }
    }
    function upkeepEventBad(ev) {
        return (ev.kind === 'sanita' && !!ev.malati) || ev.kind === 'strade' || ev.kind === 'truppe' || ev.kind === 'magazzino' ||
            (ev.kind === 'struttura' && ev.esito === 'dormiente');
    }

    // ---------- cronache storiche (js/chronicles.js) ----------
    // Le VIGNETTE del regno: quando la situazione tocca una soglia evocativa (la
    // marina inglese col primo Veliero, il feudo di Francia, i cavalieri teutonici
    // con la prima Fortezza), si srotola una pergamena di colore. Nessun effetto
    // sulla mappa — è racconto. La logica di scelta e di rarità sta in chronicles.js
    // (puro): qui costruiamo la situazione con Risiko.objectiveContext — lo stesso
    // metro degli obiettivi — e teniamo i libri mastri sul record del giocatore.
    //
    // La rarità (COOLDOWN in chronicles.js) fa il resto: fra una cronaca e l'altra
    // passano decenni. La cronaca scelta diventa un avviso in `eventiAvvisi`: si
    // legge in 📣 Aggiornamenti come gli eventi storici, e non si perde.
    function recordCronaca(player) {
        if (!window.Chronicles || !window.Chronicles.pick) return;
        if (!isPlaying(player)) return;
        if (!ownsBoard(player)) return;

        const turno = R.turn();
        // Una cronaca per turno al massimo, e mai dentro la finestra di silenzio.
        if (player.cronacaUltima === turno) return;
        const COOLDOWN = window.Chronicles.COOLDOWN || 5;
        if (player.cronacaUltima && (turno - player.cronacaUltima) < COOLDOWN) return;
        // Già valutato il catalogo per questo regno in questo turno: niente da dire.
        if (chronicleCheckedAt[player.id] === turno) return;
        chronicleCheckedAt[player.id] = turno;

        const c = R.objectiveContext && R.objectiveContext(player);
        if (!c) return;
        const wronged = Array.isArray(player.rancore) && player.rancore.length > 0;
        const pick = window.Chronicles.pick({
            nome: player.name, turno, c, wronged,
            fatti: player.cronacheFatte || [],
            since: player.cronacaUltima ? (turno - player.cronacaUltima) : Infinity
        });
        if (!pick) return;

        player.cronacheFatte = (player.cronacheFatte || []).concat(pick.id);
        player.cronacaUltima = turno;
        if (!Array.isArray(player.eventiAvvisi)) player.eventiAvvisi = [];
        player.eventiAvvisi.push({ letto: false, turno, tipo: 'cronaca',
            titolo: pick.titolo, testo: pick.testo, nota: pick.nota || '' });
        R.save();
    }

    // ---------- selezione dalla mappa ----------

    // Un clic sulla mappa è una SELEZIONE o un ORDINE, e a deciderlo è la
    // provincia: se è accesa come bersaglio della fase in corso (orderTargets)
    // il clic apre il cursore d'ordine invece di spostare la selezione. È il
    // motivo per cui la selezione non si perde a metà di un attacco.
    document.addEventListener('click', (e) => {
        const path = e.target.closest && e.target.closest('path.state');
        if (!path) return;
        // Isolotto non giocabile (isole senza risorse/utilità): è solo scenario,
        // il clic non seleziona nulla — resta la selezione precedente.
        if (R.isPlayable && !R.isPlayable(path.id)) return;
        // Tornato a toccare la mappa, lo spotlight di un obiettivo ha finito il
        // suo compito: si spegne, così non resta acceso a intralciare.
        if (R.clearObjectiveSpot) R.clearObjectiveSpot();
        if (orderTargets.has(path.id)) { openOrder(path.id); return; }
        if (landTargets.has(path.id) && currentPlayer()) {
            const m = landTargets.get(path.id);
            askLanding(currentPlayer(), m.exp, m.t);
            return;
        }
        closeOrder();
        // Fase di spostamento: questo clic è la PARTENZA (le mete sono già
        // ordini, e sono state intercettate sopra). Ricliccare la partenza la
        // libera, così cambiarla costa un clic e non serve passare da una
        // provincia altrui per sbloccarsi.
        const pl = currentPlayer();
        if (pl && isPlaying(pl) && phase(pl) === 'sposta' && viewPhase(pl) === 'sposta') {
            moveArmed = (selectedProvId !== path.id || !moveArmed) && canBeMoveOrigin(pl, path);
        }
        selectedProvId = path.id;
        // Un clic sull'ICONA della propria città apre la sua scheda al centro
        // (modello città, dal ciclo V); prima cityCard non esiste e non si apre.
        if (pl && R.engine.owner(path) === pl.name && cityIconHit(e, path.id)) cityModalId = path.id;
        render();
    }, true);

    // ---------- avvio ----------

    // Single player: dopo ogni ridisegno si controlla la fine partita (js/solo.js).
    R.onRefresh = function () {
        render();
        if (window.SoloMode && window.SoloMode.active && window.SoloMode.checkEnd) {
            try { window.SoloMode.checkEnd(); } catch (e) { console.error('fine partita:', e); }
        }
    };

    // I turni dell'IA (js/bot.js) arrivano qui: la mappa si ridisegna da sola
    // (ogni azione chiama refresh), a noi resta da raccontare cosa è successo e,
    // in vista generale, da seguire la battaglia con l'inquadratura.
    if (window.Bot) {
        window.Bot.onEvent = (evt) => {
            if (!evt) return;
            if (evt.type === 'start') { aiLog(evt.player, null); botIntent(evt.player); return; }
            if (evt.type === 'action') {
                aiLog(evt.player, evt.result);
                // Voce del bot in chat: una battuta d'atmosfera sulle conquiste
                // (dentro botChatter: solo l'admin la scrive, rispetta la nebbia,
                // non nomina province, al più una per turno).
                botChatter(evt.player, evt.result);
                return;
            }
            // Fine turno di un bot: a giro finito può portare razzie delle terre
            // di nessuno (gli scismi si srotolano da soli in app.js).
            if (evt.type === 'end') {
                if (evt.result && evt.result.razzie) reportRaids(evt.result.razzie);
                botReachOut(evt.player);   // single player: a volte scrive per primo, in privato
                return;
            }
            if (evt.type === 'idle') { render(); }
        };
    }

    applyLite();

    function boot(attempt) {
        // Single player, partita nuova: solo.js la sta preparando (mappa
        // iniziale, sorteggio, avvio). Si aspetta, senza contare i tentativi.
        const SM = window.SoloMode;
        if (SM && SM.active && !SM.ready) { showSoloWait(); setTimeout(() => boot(attempt), 250); return; }
        if (SM && SM.active && SM.error) { showSoloWait(SM.error); return; }
        let player = resolvePlayer();
        const hasCode = !!new URLSearchParams(location.search).get('p');
        // Online senza codice: solo l'admin. Il ruolo arriva dopo (login Firebase),
        // quindi si ricontrolla finché non c'è, senza mai aprire un regno.
        if (!hasCode && linkRequired()) { showLinkRequired(); setTimeout(() => boot(0), 400); return; }
        // Più regni tuoi (solitaria, o 2+ regni con l'IA sugli altri): la plancia si
        // apre senza codice d'invito. Si entra nel regno umano di turno; se al
        // caricamento tocca a un bot, si entra nel primo regno umano e Bot.run()
        // porta il giro fino al prossimo turno umano, che followTurn seguirà.
        // Col codice d'invito questo fallback NON scatta: si aspetta che il codice
        // risolva al suo regno, non si entra in un umano qualsiasi.
        if (!player && !hasCode && followEnabled()) {
            const t = R.turnoDi();
            const tp = R.players().find(p => p.id === t) || null;
            player = (tp && window.Bot && !window.Bot.isBot(tp))
                ? tp
                : humanPlayers()[0] || null;
        }
        const maxAttempts = 12;
        if (player) {
            enterKingdom(player);
            syncSpectateBtn();
            // AUTO-TURNO da link (regola dell'utente, sistema mail): il player ha
            // cliccato la scorciatoia della mail (?autoplay=confini|capitale) —
            // se è davvero il suo turno lo si chiude con quella preferenza e si
            // mostra una notifica. Se non tocca a lui, si ignora silenziosamente
            // (nessun errore: la mail può essere aperta dopo che i bot hanno già
            // fatto il loro giro). Il push allo stato lo fa endTurn come sempre.
            const autoplayMode = new URLSearchParams(location.search).get('autoplay');
            if (autoplayMode === 'confini' || autoplayMode === 'capitale') {
                if (player.id === R.turnoDi() && window.GameActions && GameActions.autoPlayTurn) {
                    const out = GameActions.autoPlayTurn(player.id, autoplayMode);
                    if (out && out.ok !== false && R.showFoundation) {
                        R.showFoundation({
                            tipo: 'editto',
                            titolo: autoplayMode === 'capitale' ? 'Auto-schieramento in Capitale' : 'Auto-schieramento ai confini',
                            testo: (out.posate ? out.posate + (out.posate === 1 ? ' recluta libera è stata schierata' : ' reclute libere sono state schierate') + (autoplayMode === 'capitale' ? ' in Capitale' : ' ai confini') + '.' : 'Il turno è stato chiuso senza schierare (nessuna recluta libera da posare).'),
                            regno: player.name, colore: player.color
                        });
                    }
                }
                // Tolgo `autoplay` dalla URL così un F5 non ripeterebbe l'azione.
                try {
                    const url = new URL(location.href);
                    url.searchParams.delete('autoplay');
                    history.replaceState(null, '', url.pathname + (url.search ? url.search : '') + url.hash);
                } catch (e) { /* browser vecchio: non è grave */ }
            }
            // CEDI IL PASSO dalla mail (?cedi=TURNO): vale solo per il turno di quella
            // mail, così un link vecchio non cede il turno di un giro dopo.
            const cediLink = new URLSearchParams(location.search).get('cedi');
            if (cediLink) {
                const out = cediLink === String(R.turn())
                    ? GA().cediPasso(player) : { ok: false, msg: 'Questo link era di un turno già passato.' };
                if (out.ok && R.showFoundation) R.showFoundation({
                    tipo: 'editto', titolo: 'Hai ceduto il passo',
                    testo: out.msg + ' Il tuo turno slitta di uno: quando tocca di nuovo a te ricevi una mail e hai 4 ore per giocare.',
                    regno: player.name, colore: player.color
                });
                else if (!out.ok) setTimeout(() => showNotice(out.msg, false), 0);
                try {
                    const url = new URL(location.href);
                    url.searchParams.delete('cedi');
                    history.replaceState(null, '', url.pathname + url.search + url.hash);
                } catch (e) { /* browser vecchio: non è grave */ }
            }
            // Se al caricamento tocca a un regno dell'IA, la partita riparte da sé
            // (dal lease: con più tab admin ne guida uno solo — §multi-tab).
            if (R.driveBots) R.driveBots(); else if (window.Bot) window.Bot.run();
            return;
        }
        // Col codice d'invito NON ci si arrende a tempo (bug di David, Mori,
        // 2026-10-18): si aspettavano 60 × 120 ms = 7,2 s e poi compariva la scelta
        // del regno con l'elenco di DEFAULT ("Giocatore 1…10"), perché la partita
        // non era ancora arrivata. Da telefono, dopo un aggiornamento che obbliga a
        // riscaricare codice e mappa, 7 secondi non bastano. Finché lo stato non
        // c'è si mostra "sto caricando" e si ritenta; arrivato lo stato, se il
        // codice ancora non risolve dopo qualche secondo, il link è sbagliato e lo
        // si dice (con la scelta a mano come ultima risorsa).
        if (hasCode) {
            const loaded = R.players().some(p => p.invite);
            if (!loaded) { showInviteWait(false); setTimeout(() => boot(0), 250); return; }
            if (attempt < 40) { setTimeout(() => boot(attempt + 1), 250); return; }
            showInviteWait(true);
            // Chi non è admin resta sul cartello: si ritenta, il codice può arrivare.
            if (linkRequired()) setTimeout(() => boot(attempt), 1000);
            return;
        }
        if (attempt < maxAttempts) { setTimeout(() => boot(attempt + 1), 120); return; }
        showPicker();
    }

    // Cartello d'attesa della partita single player (o del suo errore).
    function showSoloWait(errore) {
        const box = $('board-picker');
        if (!box) return;
        const h = box.querySelector('h2'), p = box.querySelector('p');
        if (h) h.textContent = errore ? 'Partita non creata' : 'Preparo la partita…';
        if (p) p.textContent = errore ? errore : 'Il mondo dell’anno 1000 si sta disponendo sulla mappa.';
        const list = $('board-picker-list');
        if (list) {
            list.innerHTML = '';
            if (errore) {
                const a = document.createElement('a');
                a.href = 'gioca.html'; a.className = 'board-pick'; a.textContent = '← Torna al menu';
                list.appendChild(a);
            }
        }
        box.style.display = 'flex';
    }

    // Cartello di chi apre la plancia online senza codice e non è admin. Finché il
    // login non ha risposto non si sa ancora chi è: si dice solo di aspettare.
    let authKnown = false;
    if (typeof MultiplayerSync !== 'undefined') MultiplayerSync.authReady.then(() => { authKnown = true; });
    function showLinkRequired() {
        const box = $('board-picker');
        if (!box) return;
        const h = box.querySelector('h2'), p = box.querySelector('p');
        if (h) h.textContent = authKnown ? 'Serve il tuo link d\'invito' : 'Un momento…';
        if (p) p.textContent = authKnown
            ? 'Apri la partita dal link che ti ha mandato l\'admin (o da quello nella mail del turno): porta dritto al tuo regno.'
            : 'Controllo chi sta entrando.';
        const list = $('board-picker-list');
        if (list) list.innerHTML = '';
        box.style.display = 'flex';
    }

    let inviteWaitFrom = 0;
    // Attesa del link d'invito: il riquadro della scelta del regno fa da
    // cartello. `sbagliato` = la partita è arrivata ma il codice non è di
    // nessun regno: si dice e, sotto, si lascia la scelta a mano.
    function showInviteWait(sbagliato) {
        const box = $('board-picker');
        if (!box) return;
        const h = box.querySelector('h2'), p = box.querySelector('p');
        if (sbagliato) {
            if (h) h.textContent = 'Questo link non porta a nessun regno';
            if (p) p.textContent = 'Il codice del link non corrisponde a un regno della partita in corso: chiedi all\'admin il link aggiornato.';
            const list = $('board-picker-list');
            if (list) list.innerHTML = '';
            box.style.display = 'flex';
            showPicker(true);   // la scelta a mano resta solo all'admin
            return;
        }
        // Secondi d'attesa ed eventuale errore di Firebase in chiaro: il giocatore
        // da telefono non ha la console, e una foto di questo cartello deve
        // bastare a capire se la partita è lenta o non arriva proprio.
        if (!inviteWaitFrom) inviteWaitFrom = Date.now();
        const sec = Math.round((Date.now() - inviteWaitFrom) / 1000);
        const MS = (typeof MultiplayerSync !== 'undefined') ? MultiplayerSync : null;
        const err = MS && MS.stateError;
        const stato = !MS || !MS.isConfigured ? 'modalità locale'
            : err ? 'errore di connessione: ' + err
            : MS.hasState ? 'partita ricevuta, cerco il regno'
            : 'in attesa del server';
        if (h) h.textContent = 'Sto caricando il tuo regno…';
        if (p) p.textContent = 'La partita sta arrivando: da telefono può volerci qualche secondo. ('
            + sec + ' s · ' + stato + ')';
        const list = $('board-picker-list');
        if (list) list.innerHTML = '';
        box.style.display = 'flex';
    }
    boot(0);
});
