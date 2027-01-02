// ============================================================
// REGOLE DI GIOCO — costi, connettività, produzione di inizio turno.
// Funzioni PURE, senza DOM: si testano passando dati e leggendo il ritorno.
// Chi muta davvero la mappa è game-actions.js.
//
// Riferimento: docs/GAME_DESIGN.md §2 (turno), §4 (raccolta), §5 (truppe),
// §6 (costi), §7 (monete), §8 (popolarità).
// ============================================================

(function (root) {
    'use strict';

    const RES = ['pietra', 'legno', 'grano', 'bestiame', 'argilla'];

    const RES_LABEL = {
        pietra: 'Pietra', legno: 'Legno', grano: 'Grano',
        bestiame: 'Bestiame', argilla: 'Argilla',
        monete: 'Monete', soldati: 'Soldati'
    };

    // Tabella costi §6, alla lettera. È l'UNICA fonte: la legenda in UI si
    // genera da qui e la validazione legge da qui, così non possono divergere.
    // `soldati` = soldati consumati sulla provincia dove si costruisce (per la
    // Strada, sulla prima delle due province).
    const COSTS = {
        strada:      { pietra: 1, soldati: 1 },
        barca:       { legno: 3, soldati: 1 },
        capitale:    { monete: 500 },
        citta:       { monete: 800, pietra: 3, argilla: 2, bestiame: 2 },
        fortezza:    { monete: 1500, pietra: 6, legno: 4, argilla: 4, bestiame: 2, grano: 2 },
        vascello:    { monete: 1800, legno: 10, argilla: 2, bestiame: 4, grano: 4 },
        mercato:     { monete: 600, soldati: 3 },
        generale:    { monete: 200, bestiame: 3, grano: 3, argilla: 1 },
        mercenario:  { monete: 100 },
        guarnigione: { bestiame: 1, grano: 1, argilla: 1 },
        // Il cavallo è Bestiame (regola dell'utente: 1 Bestiame + 50 monete): il
        // prezzo vero del cavaliere è la bestia, non l'oro.
        cavaliere:   { monete: 50, bestiame: 1 },
        spia:        { monete: 200 },
        // Dal ciclo V (regola dell'utente 2026-12-11): il pezzo d'assedio. Costoso
        // apposta (quasi 3× il Vascello per uomo investito) perché il suo valore
        // vero è contro le mura, non in campo — vedi RisikoBattle.CANNON_*.
        cannone:     { monete: 400, pietra: 1, argilla: 2 }
    };

    // Descrizione dell'effetto, per la legenda (§6).
    const EFFECTS = {
        strada:      'Collega due province adiacenti che possiedi: serve alla raccolta.',
        barca:       'Collega o espande verso province marittime e isole. Solo su costa.',
        capitale:    'La prima costa 500 monete e nessun uomo. Una sola per regno (spostabile per 500). Attiva raccolta e Popolarità, difesa +1, paga le tasse, +1 soldato/turno, dà una strada gratuita.',
        citta:       'Capitale secondaria: difesa +1, paga le tasse, +1 soldato/turno. Alla costruzione dà +1 Pietra.',
        fortezza:    'Difesa +2. Ogni turno fino a 5 soldati: +1 nella sua provincia e +1 in fino a 4 tue province confinanti, le più sguarnite. Non dove c\'è già Capitale o Città.',
        vascello:    'Solo su costa. Portata 170 negli oceani, 120 nei mari; porta 15 uomini.',
        mercato:     'Apre i commerci: scambio con l\'estero al rapporto 2:1 e trattative con gli altri regni.',
        generale:    'Vale 2 soldati in battaglia, in difesa della sua provincia e quando guida un assalto. Cade per ultimo: muore solo se cadono tutti i suoi uomini (o se la sua provincia viene presa). Nella Capitale dà +1 alla Sicurezza. Negli spostamenti porta con sé quanti uomini vuoi (niente tetto di 5) e può muoversi 2 volte di fila nello stesso turno. La peste non lo colpisce.',
        mercenario:  '+1 soldato che resta per sempre, ma è di ventura: in battaglia vale meno di un suddito e quanto renda si sa solo sul campo (§9).',
        guarnigione: '+2 soldati di rinforzo: restano per sempre, sono truppe normali.',
        cavaliere:   'Dal ciclo II (turno 11, anno 1100). +1 cavaliere che resta per sempre: in attacco vale 1,4 fanti in campo aperto e 0,8 in terreno chiuso (monti, foreste, paludi); all\'assalto delle mura rende meno di un fante (0,75 contro Città e Capitale, 0,65 contro una Fortezza). In difesa vale 1, come un fante. È un reparto a sé: in attacco, conquista e spostamento scegli quanti fanti e quanti cavalieri muovere.',
        spia:        'Perlustra un territorio lontano: per 3 turni vedi di chi sono quella provincia e le sue limitrofe — le bandiere, non le guarnigioni (§9.3).',
        cannone:     'Dal ciclo V (turno 41, anno 1400). +1 cannone che resta per sempre: devastante in attacco e in difesa, soprattutto contro le mura (vale 3 fanti contro Città/Capitale, 3,5 contro una Fortezza — l\'unica truppa che le mura rafforzano invece di frenare). In campo aperto vale 2,5 fanti, 2 in terreno chiuso. In difesa vale 2. È un reparto a sé: in attacco, conquista e spostamento scegli quanti fanti e quanti cannoni muovere. Resta a casa di default: parte solo se lo scegli.'
    };

    // MIGLIORIE CIVICHE (§6.1): Sanità e Felicità. Una tantum, si costruiscono
    // sulla CAPITALE e (dal ciclo V) sulle CITTÀ, e alzano il Benessere (§8): ogni
    // miglioria completata vale +1 punto al suo indice (max 5, uno per tipo di
    // risorsa). Costano una sola risorsa e nient'altro: **3 unità sulla Capitale,
    // 2 su una Città** (regola dell'utente 2027-01-02) — la Capitale è la vetrina
    // del regno e la sua opera pubblica costa di più; in provincia si fa con meno.
    // La manutenzione resta 1 unità ogni 5 turni per tutte, e riattivarne una
    // dormiente costa sempre 1. Sono legate alla CITTÀ, non al regno: spostare la
    // Capitale le annulla (non è più la stessa città), conquistarla le regala al
    // vincitore (restano sulla provincia, come le costruzioni). Vivono in
    // data-welfare sulla provincia, un posto solo.
    const WELFARE_COST = 3;           // sulla Capitale
    const WELFARE_COST_CITY = 2;      // su una Città
    const WELFARE = {
        sanita: {
            label: 'Sanità', icon: '⚕',
            edifici: {
                acquedotto:  { label: 'Acquedotto',  res: 'pietra' },
                lebbrosario: { label: 'Lebbrosario', res: 'legno' },
                ospedale:    { label: 'Ospedale',    res: 'argilla' },
                erboristeria:{ label: 'Erboristeria', res: 'grano' },
                macelleria:  { label: 'Macelleria',  res: 'bestiame' }
            }
        },
        felicita: {
            label: 'Felicità', icon: '🎭',
            edifici: {
                teatro:        { label: 'Teatro',            res: 'pietra' },
                palchi_arene:  { label: 'Palchi e arene',    res: 'legno' },
                taverna:       { label: 'Taverna',           res: 'argilla' },
                fiera_bestiame:{ label: 'Fiera del bestiame', res: 'bestiame' },
                // Chiave storica `festa_sole` (invariata: viaggia nei salvataggi
                // dentro data-welfare), ma il NOME mostrato è cambiato — "Festa"
                // ora è anche il privilegio economico della Felicità (sconti +
                // bonus, vedi joyTier più sotto), e i due "Festa" confondevano.
                festa_sole:    { label: 'Sagra del grano',   res: 'grano' }
            }
        }
    };
    // Indice piatto chiave → { cat, res, label }, per non ricalcolare la categoria
    // di una miglioria a ogni lettura.
    const WELFARE_INDEX = {};
    Object.keys(WELFARE).forEach(cat => {
        Object.keys(WELFARE[cat].edifici).forEach(key => {
            const e = WELFARE[cat].edifici[key];
            WELFARE_INDEX[key] = { cat, res: e.res, label: e.label };
        });
    });

    function welfareInfo(key) { return WELFARE_INDEX[key] || null; }
    function welfareCategory(key) { const i = WELFARE_INDEX[key]; return i ? i.cat : null; }
    // `suCitta`: la miglioria sorge su una Città e non sulla Capitale — 2 invece di 3.
    function welfareCost(key, suCitta) {
        const i = WELFARE_INDEX[key];
        if (!i) return null;
        const c = {}; c[i.res] = suCitta ? WELFARE_COST_CITY : WELFARE_COST; return c;
    }
    function welfareLabel(key) { const i = WELFARE_INDEX[key]; return i ? i.label : key; }
    // Quante migliorie di una categoria sono nella lista di chiavi costruite.
    function welfareCount(built, cat) {
        if (!built || !built.length) return 0;
        let n = 0;
        built.forEach(k => { const i = WELFARE_INDEX[k]; if (i && i.cat === cat) n++; });
        return n;
    }

    // Cosa si costruisce su UNA provincia (la Strada ne collega due).
    const BUILDABLE_ON_PROVINCE = ['capitale', 'citta', 'fortezza', 'mercato', 'barca', 'vascello', 'generale'];
    // Si reclutano (non si costruiscono). Entrambi RESTANO: il Mercenario è di
    // ventura (§9), la Guarnigione è rinforzo puro (soldati normali). TEMPORARY è
    // ormai vuoto — nessuna recluta scade più a fine turno — ma resta come elenco
    // perché `expireTemporaries` lo consulta ancora per ripulire i salvataggi vecchi.
    const RECRUITABLE = ['mercenario', 'guarnigione', 'cavaliere', 'cannone'];

    // DA QUANDO si può reclutare (regola dell'utente: i cavalieri dal ciclo II,
    // turno 11 = 1100). Una voce assente è disponibile dal primo turno. È l'unica
    // fonte: la usano il motore (recruit rifiuta prima), la plancia (tessera spenta
    // con "dal ciclo II") e i bot (non pianificano un acquisto che fallirebbe).
    const UNLOCK_TURN = { cavaliere: 11, cannone: 41 };
    function unlockTurn(type) { return UNLOCK_TURN[type] || 1; }
    function isUnlocked(type, turn) { return (turn || 1) >= unlockTurn(type); }
    // "dal ciclo II": il ciclo è di 10 turni, come per gli obiettivi (§10).
    function unlockLabel(type) {
        const t = unlockTurn(type);
        const ciclo = Math.floor((t - 1) / 10) + 1;
        const ROMANI = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
        return 'dal ciclo ' + (ROMANI[ciclo] || ciclo);
    }
    const TEMPORARY = [];

    // CAVALIERI E CANNONI: un gruppo di soldati si descrive con { n, merc, cav,
    // cann } (quanti in tutto, quanti di ventura, quanti a cavallo, quanti
    // cannoni). Chi PARTE: i cavalieri per primi (sono l'avanguardia, e chi li
    // compra li compra per mandarli), poi la ventura in quota proporzionale sui
    // fanti restanti (mercShare, §5.3). `cavWanted` (regola dell'utente: fanti e
    // cavalieri sono reparti distinti) è quanti cavalieri ha SCELTO il
    // giocatore; omesso, partono per primi. Mai meno di quanti ne servono a fare
    // il numero quando i fanti non bastano.
    // I CANNONI (regola dell'utente 2026-12-11) sono il contrario: un pezzo
    // d'assedio NON marcia mai di default — resta a guarnigione finché il
    // giocatore non lo sceglie esplicitamente con `cannWanted`. Per questo si
    // tolgono dal conto PRIMA dei cavalieri: la formula della cavalleria lavora
    // sul resto esattamente come prima (quando cann = 0 è bit a bit la stessa).
    function troopsLeaving(troops, merc, cav, leaving, cavWanted, cann, cannWanted) {
        troops = Math.max(0, Math.floor(troops || 0));
        cav = Math.max(0, Math.min(Math.floor(cav || 0), troops));
        cann = Math.max(0, Math.min(Math.floor(cann || 0), troops - cav));
        merc = Math.max(0, Math.min(Math.floor(merc || 0), troops - cav - cann));
        leaving = Math.max(0, Math.min(Math.floor(leaving || 0), troops));
        const cn = Math.max(0, Math.min(Math.floor(cannWanted || 0), cann, leaving));
        const restoDopoCannoni = leaving - cn;
        const voluti = (cavWanted === undefined || cavWanted === null)
            ? restoDopoCannoni : Math.max(0, Math.floor(cavWanted));
        const c = Math.min(cav, restoDopoCannoni,
            Math.max(voluti, restoDopoCannoni - (troops - cav - cann)));
        return {
            n: leaving, cav: c, cann: cn,
            merc: mercShare(merc, troops - cav - cann, restoDopoCannoni - c)
        };
    }

    // Chi CADE, di `lost` caduti in un gruppo {n, merc, cav, cann}: la ventura
    // per prima (§5.3), poi fanti, cavalieri e cannoni in proporzione.
    // Restituisce quanti di ventura, quanti a cavallo e quanti cannoni sono
    // caduti (cann = 0 dà esattamente il vecchio risultato: stessa formula,
    // generalizzata a una quota in più).
    function casualtySplit(g, lost) {
        const n = Math.max(0, Math.floor((g && g.n) || 0));
        const merc = Math.max(0, Math.min(Math.floor((g && g.merc) || 0), n));
        const cav = Math.max(0, Math.min(Math.floor((g && g.cav) || 0), n - merc));
        const cann = Math.max(0, Math.min(Math.floor((g && g.cann) || 0), n - merc - cav));
        lost = Math.max(0, Math.min(Math.floor(lost || 0), n));
        const lm = Math.min(merc, lost);
        const rest = lost - lm, regolari = n - merc;
        // Base proporzionale su cavalieri e cannoni, come prima per i cavalieri
        // da soli; poi si impone il minimo che la fanteria pura non può coprire.
        let lc = regolari > 0 ? Math.round(rest * cav / regolari) : 0;
        let ln = regolari > 0 ? Math.round(rest * cann / regolari) : 0;
        const forzato = Math.max(0, rest - (regolari - cav - cann));
        const quotaPool = cav + cann;
        if (quotaPool > 0 && lc + ln < forzato) {
            const manca = forzato - (lc + ln);
            const aggCav = Math.round(manca * cav / quotaPool);
            lc += aggCav; ln += manca - aggCav;
        }
        lc = Math.max(0, Math.min(lc, cav, rest));
        ln = Math.max(0, Math.min(rest - lc, ln, cann));
        return { merc: lm, cav: lc, cann: ln };
    }

    // MERCENARI (§5.3): quanti dei `partenti` sono di ventura. PROPORZIONALE alla
    // quota della provincia, e non è un dettaglio di comodo: lasciar scegliere
    // quali uomini mandare vorrebbe dire tenere i sudditi a casa e spedire sempre
    // la ventura, cioè comprare truppe senza mai pagarne il difetto.
    function mercShare(merc, troops, leaving) {
        merc = Math.max(0, Math.floor(merc || 0));
        troops = Math.max(0, Math.floor(troops || 0));
        leaving = Math.max(0, Math.floor(leaving || 0));
        if (!merc || !troops || !leaving) return 0;
        return Math.min(merc, leaving, Math.round(leaving * merc / troops));
    }

    // Monete incassate da ogni Città per turno (§7). La Capitale conta come Città.
    const TAX_INCOME = { leggera: 50, normale: 100, dura: 150 };

    // PRESIDIO MINIMO (§5): una provincia non resta MAI sguarnita. Qualunque cosa
    // porti via soldati da una provincia — un attacco, uno spostamento, il costo in
    // soldati di una costruzione, il ritiro di una recluta — lavora su quanti se ne
    // possono muovere, non su quanti ce ne sono. È l'unica fonte di questa regola:
    // sia la validazione (game-actions.js) sia i massimi mostrati in UI
    // (player-board.js) passano di qui, così non possono divergere.
    const MIN_GARRISON = 1;

    function spendableTroops(troopsInProvince) {
        return Math.max(0, (troopsInProvince || 0) - MIN_GARRISON);
    }

    // PRESIDIO DELLE PROVINCE NEUTRALI (regola dell'utente, non nel design doc).
    // Le terre di nessuno non sono vuote: partono con 2 soldati e ogni 10 turni ne
    // guadagnano 1, così l'espansione facile dei primi decenni si chiude da sola.
    // La crescita è LENTA apposta: le neutrali sono un attrito, non un avversario
    // in più — a un uomo ogni 5 turni diventavano imprendibili a metà partita.
    // Il presidio si ALZA soltanto (chi conquista non "eredita" il conto: la
    // provincia smette di essere neutrale). Unica fonte: game-actions.garrisonNeutrals.
    const NEUTRAL_START = 2;
    const NEUTRAL_EVERY = 10;   // turni
    const NEUTRAL_STEP = 1;
    // ...E SI FERMA A 6 (regola dell'utente). La crescita non è infinita: arrivata
    // a 6 soldati una terra di nessuno resta lì per il resto della partita. Il
    // numero non è estetico, è il rovescio della regola delle razzie: con 6 uomini
    // una neutrale ne spende 5 (§5), e 5 ≥ 3 × difensori regge solo contro UN
    // difensore. Cioè una provincia presidiata da 2 uomini in su non può più
    // essere razziata da nessuno, mai, per il resto della partita: l'attrito
    // delle terre di nessuno ha un tetto conoscibile in anticipo e nel tardo
    // gioco non diventa un secondo fronte. Chi alza il tetto alza anche la
    // soglia di presidio sicuro (neutralSafeGarrison), che è la stessa regola
    // letta dall'altra parte.
    const NEUTRAL_MAX = 6;

    // LE TERRE LONTANE CRESCONO PIÙ TARDI (regola dell'utente). Perché la conquista
    // navale col Veliero (e la marcia dell'Orda attraverso l'Asia) non diventi troppo
    // dura, le province di Americhe, Asia (Cina, India, Sud-Est asiatico, corridoio
    // mongolo) e Africa sub-sahariana restano a NEUTRAL_START soldati per tutti i
    // primi cinque cicli, e salgono a FAR_GARRISON_LATE solo dall'inizio del SESTO
    // (turno 51). Non è un secondo tetto: è un calendario più lento per la "periferia"
    // del mondo, il campo di battaglia delle navi e dell'invasione mongola. Il core —
    // Europa, Mediterraneo, Nord Africa, Arabia, Persia/Mesopotamia, Rus' occidentale,
    // dove giocano i regni — segue la crescita normale.
    // La classificazione è geografica (isFarProvince), come REGIONS in setup.js: il
    // presidio riguarda SOLO le province neutrali, quindi un feudo di regno che cade
    // in questa zona non è mai toccato (è posseduto). Un turno = un decennio; il ciclo
    // 5 si chiude al turno 50, il 6 comincia al 51.
    const FAR_UNTIL_TURN = 50;      // fine del 5º ciclo (1400-1499)
    const FAR_GARRISON_LATE = 3;    // dal 6º ciclo in poi (turno 51+)
    // ORIENTE E AFRICA CRESCONO OGNI 10 TURNI (regola dell'utente, 2026-12-20).
    // Il calendario lento ora vale solo per le Americhe. Asia (steppa, Cina, India,
    // Sud-Est) e Africa sub-sahariana restano a NEUTRAL_START fino al turno 44, poi
    // dal turno 45 salgono a ORIENT_GARRISON_FROM. Gli scatti dopo restano a inizio
    // ciclo (utente, 2026-12-24): si contano da ORIENT_STEP_BASE, non dal 45, quindi
    // 4 dal 51, 5 dal 61, NEUTRAL_MAX dal 71.
    const ORIENT_FROM_TURN = 45;
    const ORIENT_STEP_BASE = 41;
    const ORIENT_GARRISON_FROM = 3;

    // È una provincia "lontana"? Classificazione per centro del suo bounding box in
    // coordinate SVG (cx,cy), MISURATA sulla mappa vera come i rettangoli di setup.js:
    //   Estremadura 571,169 · Ural 807,89 · Fars 775,207 · Kerman 791,206 ·
    //   Niger 633,244 · Dongola 706,242 · Uralsk 775,140 · Aktobe 797,133 ·
    //   Altai 889,121 · Delhi 859,208 · Mexico 271,242 · Yemen 762,256.
    // Quattro zone, tagliate per lasciare fuori il core (Egitto/Maghreb, Arabia,
    // Persia/Mesopotamia, Caucaso, Rus' occidentale):
    //   A) Americhe: tutto l'ovest (cx < 505).
    //   B) Africa sub-sahariana: sotto il Sahara (cx 505-758, cy > 236) — esclude
    //      Egitto e Maghreb (cy ≤ 235) e l'Arabia (cx > 758).
    //   C) Steppa / Asia settentrionale (corridoio mongolo, Volga, Siberia, Corea):
    //      a nord (cx > 762, cy < 170) — esclude Caucaso e Persia (più a sud).
    //   D) Asia orientale e India (Cina, Indocina, Insulindia, Australia): a est
    //      (cx > 812, cy ≥ 168) — esclude la Persia/Baluchistan occidentale (cx ≤ 812).
    // Se la mappa cambia, questi bordi vanno RIMISURATI, non indovinati.
    // farZone distingue le Americhe ('americhe', zona A) da Asia e Africa nera
    // ('oriente', zone B-C-D): hanno calendari diversi (vedi neutralGarrison).
    function farZone(cx, cy) {
        if (!(cx === cx) || !(cy === cy)) return null;    // NaN → non classificabile
        if (cx < 505) return 'americhe';                   // A: Americhe
        if (cx <= 758 && cy > 236) return 'oriente';       // B: Africa sub-sahariana
        if (cx > 762 && cy < 170) return 'oriente';        // C: steppa / Asia nord
        if (cx > 812 && cy >= 168) return 'oriente';       // D: Asia orientale / India
        return null;
    }
    function isFarProvince(cx, cy) { return !!farZone(cx, cy); }

    // I turni partono da 1 (js/chronicle.js). CORE: turni 1-10 → 2 soldati, 11-20 → 3,
    // ecc., fino al tetto di NEUTRAL_MAX (dal turno 41 in poi: sempre 6). LONTANE
    // (far = 'americhe' o true): 2 fino a fine 5º ciclo (turno 50), poi 3 dal 6º.
    // ORIENTE (far = 'oriente': Asia, Africa nera): 2 fino al turno 44, poi 3 dal 45,
    // 4 dal 51, 5 dal 61, 6 dal 71.
    function neutralGarrison(turn, far) {
        const t = Math.max(1, Math.floor(turn || 1));
        if (far === 'oriente') {
            if (t < ORIENT_FROM_TURN) return NEUTRAL_START;
            return Math.min(NEUTRAL_MAX, ORIENT_GARRISON_FROM +
                Math.floor((t - ORIENT_STEP_BASE) / NEUTRAL_EVERY) * NEUTRAL_STEP);
        }
        if (far) return t <= FAR_UNTIL_TURN ? NEUTRAL_START : FAR_GARRISON_LATE;
        const n = NEUTRAL_START + Math.floor((t - 1) / NEUTRAL_EVERY) * NEUTRAL_STEP;
        return Math.min(NEUTRAL_MAX, n);
    }

    // LA CATENA DI BLOCCO DEL SINGLE PLAYER (regola dell'utente). Mori, Persiani
    // e Rus' hanno davanti Africa, Asia centrale e Siberia vuote: senza un argine
    // si allargano senza limiti e vincono quasi tutte le partite simulate. Una
    // catena di terre di nessuno parte con 5 uomini invece di 2 e frena la prima
    // espansione. Vale SOLO per le partite single player nuove (stato `solo`) ed
    // è un presidio di partenza: poi la provincia segue la crescita normale
    // (non sale finché la quota del decennio non supera 5).
    const SOLO_BARRIER = new Set([
        'Nenetsia', 'Galich', 'Vyatka', 'Ufa', 'Aktobe', 'Khiva', 'Khorasan', 'Sistan',
        'Dongola', 'Darfur', 'Chad', 'Outer_Hausaland', 'Volta',
        'Eastern_Mali', 'Western_Mali', 'Mauritania',
        'Timbuktu', 'Inner_Mauritania', 'West_Sahara'
    ]);
    const SOLO_BARRIER_GARRISON = 5;
    function soloBarrierGarrison(id) { return SOLO_BARRIER.has(id) ? SOLO_BARRIER_GARRISON : 0; }

    // RAZZIE DELLE TERRE DI NESSUNO (regola dell'utente). Una neutrale marcia
    // contro un vicino di fede diversa SOLO in schiacciante superiorità: tre
    // attaccanti per ogni difensore. Il presidio minimo (§5) vale anche per loro,
    // quindi il caso limite è 4 soldati neutrali (3 spendibili) contro 1 solo
    // difensore; sotto quella soglia le terre di nessuno restano ferme.
    // Prima bastava 1 soldato in più e le razzie erano continue: una neutrale da
    // 3 uomini poteva strappare una provincia da 2, e a metà partita nessun
    // confine reggeva. Unica fonte della regola: la usano game-actions.neutralRaids
    // (che le esegue) e bot.js (che ci si difende PRIMA che accadano).
    const NEUTRAL_RAID_RATIO = 3;

    function neutralCanRaid(neutralTroops, defenderTroops) {
        return spendableTroops(neutralTroops) >= NEUTRAL_RAID_RATIO * Math.max(0, defenderTroops || 0);
    }

    // LE TERRE DEL PAPA non razziano (regola dell'utente): Lazio e Umbria sono
    // neutrali ma sono il patrimonio della Santa Sede, non terre di nessuno
    // affamate — non marciano mai contro un vicino, di qualunque fede sia.
    const PAPAL_NEUTRALS = new Set(['Lazio', 'Umbria']);
    function isPapalNeutral(id) { return PAPAL_NEUTRALS.has(id); }

    // Il rovescio della regola: quanti soldati bastano in una provincia perché
    // quella neutrale NON possa marciarci contro. È quello che serve al bot (e a
    // chiunque voglia mostrarlo al giocatore) per presidiare il confine giusto.
    function neutralSafeGarrison(neutralTroops) {
        const attaccanti = spendableTroops(neutralTroops);
        return Math.max(MIN_GARRISON, Math.floor(attaccanti / NEUTRAL_RAID_RATIO) + 1);
    }

    // COMMERCI (§7). Il Mercato apre due canali, e sono due cose diverse:
    //   - l'ESTERO (la banca): 2 unità di una risorsa che hai → 1 di un altro
    //     tipo, subito, senza contrattare con nessuno. SOLO risorse: la banca
    //     non compra né vende oro.
    //   - le TRATTATIVE con gli altri regni: una proposta che parte, resta in
    //     sospeso e vive finché l'altro risponde (o finché scade). Qui la merce
    //     può essere una risorsa OPPURE oro (monete): risorse↔risorse,
    //     oro→risorse, risorse→oro. L'oro si muove a multipli di 100 (§7).
    // Qui sta solo la parte pura — il rapporto della banca e la validazione delle
    // merci; chi muove davvero scorte e monete è game-actions.js.
    const TRADE_RATE = 2;           // quante ne dai per riceverne 1 dalla banca
    const TRADE_MAX_PENDING = 3;    // proposte aperte contemporaneamente per regno
    const TRADE_MAX_UNITS = 20;     // tetto per lato in RISORSE di una proposta
    const TRADE_EXPIRY = 2;         // turni di vita di una proposta senza risposta
    const GOLD_UNIT = 100;          // l'oro nelle proposte va a multipli di 100
    const TRADE_MAX_GOLD = 2000;    // tetto per lato in ORO di una proposta

    // ROTTE COMMERCIALI inter-regno (docs/regole/MERCATI_COMMERCI.md): accordo
    // permanente fra due Mercati. Ogni turno la carovana porta le merci
    // concordate e +ROUTE_BONUS monete a testa. Una rotta scambia fino a
    // ROUTE_MAX_TYPES tipi di RISORSA (mai oro), ciascuno con una direzione
    // (`da` = chi lo manda) e una quantità per turno entro ROUTE_MAX_UNITS.
    // Per Mercato: al più ROUTE_PER_MARKET rotte, una sola verso lo stesso regno.
    const ROUTE_BONUS = 50;
    const ROUTE_MAX_TYPES = 2;
    const ROUTE_MAX_UNITS = 5;
    const ROUTE_PER_MARKET = 2;
    const ROUTE_BREAK_TURNS = 3;    // turni di corridoio interrotto prima che la rotta si sciolga

    // Valida le merci di una rotta: [{tipo, n, da}] con `da` ∈ {meId, otherId}.
    function checkRouteGoods(risorse, meId, otherId) {
        if (!Array.isArray(risorse) || !risorse.length) {
            return { ok: false, msg: 'Scegli almeno una risorsa da far viaggiare.' };
        }
        if (risorse.length > ROUTE_MAX_TYPES) {
            return { ok: false, msg: 'Una rotta porta al massimo ' + ROUTE_MAX_TYPES + ' tipi di risorsa.' };
        }
        const visti = new Set();
        for (const r of risorse) {
            const tipo = r && r.tipo;
            const n = Math.floor((r && r.n) || 0);
            if (RES.indexOf(tipo) < 0) return { ok: false, msg: 'Le rotte portano solo risorse, non oro.' };
            if (visti.has(tipo)) return { ok: false, msg: 'Ogni tipo di risorsa compare una volta sola.' };
            visti.add(tipo);
            if (n < 1) return { ok: false, msg: 'La quantità per turno dev\'essere almeno 1.' };
            if (n > ROUTE_MAX_UNITS) {
                return { ok: false, msg: 'Una rotta porta al massimo ' + ROUTE_MAX_UNITS + ' unità per tipo a turno.' };
            }
            if (String(r.da) !== String(meId) && String(r.da) !== String(otherId)) {
                return { ok: false, msg: 'Ogni merce parte da uno dei due regni.' };
            }
        }
        return { ok: true };
    }

    // Una merce barattabile in una proposta fra regni: risorsa o oro (monete).
    // La banca invece accetta solo risorse (vedi canBankTrade).
    function isTradeGood(tipo) { return RES.indexOf(tipo) >= 0 || tipo === 'monete'; }

    // Valida un lato di una proposta ({tipo, n}). L'oro va a multipli di 100 e ha
    // un tetto suo; le risorse restano intere entro TRADE_MAX_UNITS.
    function checkGoods(g) {
        const tipo = g && g.tipo;
        const n = Math.floor((g && g.n) || 0);
        if (!isTradeGood(tipo)) return { ok: false, msg: 'Merce sconosciuta.' };
        if (!(n > 0)) return { ok: false, msg: 'Indica la quantità.' };
        if (tipo === 'monete') {
            if (n % GOLD_UNIT !== 0) return { ok: false, msg: 'L\'oro si scambia a multipli di ' + GOLD_UNIT + ' monete.' };
            if (n > TRADE_MAX_GOLD) return { ok: false, msg: 'Una carovana porta al massimo ' + TRADE_MAX_GOLD + ' monete per lato.' };
        } else if (n > TRADE_MAX_UNITS) {
            return { ok: false, msg: 'Una carovana porta al massimo ' + TRADE_MAX_UNITS + ' unità per lato.' };
        }
        return { ok: true };
    }

    function bankTradeCost(n) { return Math.max(0, Math.floor(n || 0)) * TRADE_RATE; }

    // Lo scambio con la banca è valido? Ritorna anche il costo, così chi chiama
    // non ricalcola il rapporto per conto suo.
    function canBankTrade(player, dai, prendi, n) {
        n = Math.floor(n || 0);
        if (RES.indexOf(dai) < 0 || RES.indexOf(prendi) < 0) return { ok: false, msg: 'Risorsa sconosciuta.' };
        if (dai === prendi) {
            return { ok: false, msg: 'Il mercato scambia risorse diverse: dai un tipo, ne ricevi un altro.' };
        }
        if (!(n > 0)) return { ok: false, msg: 'Indica quante risorse vuoi ricevere.' };
        const costo = bankTradeCost(n);
        const hai = ((player && player.scorte) || {})[dai] || 0;
        if (hai < costo) {
            return {
                ok: false, costo,
                msg: 'Per ' + n + ' ' + RES_LABEL[prendi] + ' servono ' + costo + ' ' + RES_LABEL[dai] +
                    ': ne hai ' + hai + '.'
            };
        }
        return { ok: true, costo };
    }

    // "3 Pietra", "200 monete": come una merce si legge in un messaggio o su un
    // bottone. L'oro segue lo stesso minuscolo dei costi ("500 monete").
    function goodsText(g) {
        if (!g) return '';
        if (g.tipo === 'monete') return g.n + (g.n === 1 ? ' moneta' : ' monete');
        return g.n + ' ' + (RES_LABEL[g.tipo] || g.tipo);
    }

    // BOTTINO DI CONQUISTA (regola dell'utente): prendere una provincia paga
    // SUBITO, in monete. È l'incentivo che mancava alla guerra — il prestigio è
    // sospeso e la Popolarità premia solo le conquiste attorno alla Capitale
    // (§8), quindi una provincia lontana e spoglia non valeva niente. Vale su
    // OGNI provincia presa in battaglia (terra, sbarco, spedizione, sbarco
    // d'editto), perché il conto lo fa l'unico punto della regola di conquista:
    // game-actions.applyBattleOutcome. Non è un saccheggio proporzionato alla
    // preda — è un premio FISSO, così anche una provincia povera vale la marcia.
    const CONQUEST_BOUNTY = 50;
    // Prestigio di conquista (§10, regola dell'utente 2026-12-02).
    const PRESTIGE_CAPITAL = 2;   // Capitale nemica presa
    const PRESTIGE_CITY = 1;      // Città nemica presa
    const PRESTIGE_CAPITAL_LOST = 1;  // malus a chi perde la propria Capitale

    function emptyScorte() {
        const s = {};
        RES.forEach(k => { s[k] = 0; });
        return s;
    }

    // ---------- MAGAZZINO (docs/regole/RISORSE_ECONOMIA.md §Magazzino) ----------
    // Tetto PER TIPO di risorsa, non globale: ferma l'accumulo infinito dei
    // regni grandi. Tre livelli, e il terzo resta FINITO apposta (regola
    // dell'utente): nemmeno un tesoro enorme compra un magazzino senza fondo.
    // L'eccedenza si vende da sé a fine turno (game-actions.applyWarehouseCap):
    // 50 monete ogni 3 risorse oltre il tetto, contate su TUTTI i tipi insieme,
    // per difetto; il resto sotto le 3 unità va perso.
    const WAREHOUSE_CAP = { 1: 10, 2: 20, 3: 40 };
    const WAREHOUSE_MAX = 3;
    const WAREHOUSE_UPGRADE = { 2: { monete: 1000 }, 3: { monete: 1000 } };
    const OVERFLOW_LOT = 3;
    const OVERFLOW_PRICE = 50;

    function warehouseLevel(player) {
        const l = Math.floor((player && player.magazzino) || 1);
        return Math.max(1, Math.min(WAREHOUSE_MAX, l));
    }
    function warehouseCap(level) {
        return WAREHOUSE_CAP[Math.max(1, Math.min(WAREHOUSE_MAX, Math.floor(level || 1)))];
    }
    // Il costo per salire DAL livello indicato al successivo (null se è già al massimo).
    function warehouseUpgradeCost(level) {
        return WAREHOUSE_UPGRADE[Math.floor(level || 1) + 1] || null;
    }
    // Quanto trabocca dalle scorte con quel tetto: per tipo, in tutto, quante
    // monete rende la vendita e quante unità vanno perse.
    function overflowOf(scorte, cap) {
        const eccedenza = {};
        let totale = 0;
        RES.forEach(k => {
            const n = Math.max(0, Math.floor(((scorte || {})[k] || 0) - cap));
            if (n > 0) { eccedenza[k] = n; totale += n; }
        });
        const lotti = Math.floor(totale / OVERFLOW_LOT);
        return { eccedenza, totale, monete: lotti * OVERFLOW_PRICE, perse: totale - lotti * OVERFLOW_LOT };
    }

    // ---------- MANUTENZIONE (docs/regole/RISORSE_ECONOMIA.md §Manutenzione) ----------
    // Il regno paga il mantenimento in due blocchi, con cadenze diverse:
    //   STRUTTURE — ogni 4 turni GLOBALI, solo da magazzino livello 2 (lo "scudo"
    //     dei regni nuovi: a livello 1 la manutenzione delle strutture è spenta);
    //   TRUPPE    — ogni 7 turni GLOBALI, sempre, a ogni livello: è il freno
    //     anti-valanga delle grandi armate.
    // Chi non paga una struttura la trova DORMIENTE (💤): resta in piedi ma non
    // rende. Chi non paga le truppe perde disertori a ogni turno finché non salda
    // (Grano: vedi GRAIN_DESERT_*; Bestiame: un cavaliere a turno).
    const UPKEEP_EVERY = 4;   // regola dell'utente 2026-11-27 (prima 3)
    const UPKEEP_STRUCT = {
        capitale: { pietra: 1 },
        citta:    { argilla: 1 },
        fortezza: { pietra: 1 },
        mercato:  { legno: 1 },
        vascello: { legno: 1 },
        barca:    { legno: 1 }
    };
    // Ordine di pagamento quando le scorte non bastano per tutto: prima il
    // cuore del regno, poi il resto. Le strade pagano per ultime (la loro pena
    // è la più leggera: niente strade nuove finché non si salda).
    const UPKEEP_ORDER = ['capitale', 'citta', 'fortezza', 'mercato', 'vascello', 'barca'];
    const UPKEEP_ROADS_PER = 5;     // 1 Pietra ogni 5 strade
    const UPKEEP_MEN_PER = 15;      // 1 Grano ogni 15 fanti
    const UPKEEP_KNIGHTS_PER = 5;   // 1 Bestiame ogni 5 cavalieri
    const STRUCT_UPKEEP_LEVEL = 2;  // da questo livello di magazzino le strutture pagano

    // DISERZIONE PER IL GRANO (regola dell'utente 2026-12-01): un fante solo a
    // turno, magari dalla Capitale, non si sentiva. Ora a ogni turno scoperto,
    // con N Grano mancanti, se ne vanno:
    //   · dalla Capitale N fanti, ma al massimo GRAIN_DESERT_CAPITAL_MAX;
    //   · N fanti da N province DIVERSE scelte a caso, fra quelle (Capitale
    //     esclusa) con più di GRAIN_DESERT_MIN_MEN uomini.
    // Es. 3 Grano mancanti → 2 dalla Capitale + 1 ciascuna da 3 province.
    const GRAIN_DESERT_CAPITAL_MAX = 2;
    const GRAIN_DESERT_MIN_MEN = 4;

    // Le TRUPPE (Grano dei fanti, Bestiame dei cavalieri) hanno una cadenza
    // loro, più lenta delle strutture: ogni 7 turni globali (regola dell'utente).
    const TROOP_UPKEEP_EVERY = 7;

    function isMultipleTurn(turn, every) { return (turn | 0) > 0 && (turn | 0) % every === 0; }
    function nextMultipleTurn(turn, every) {
        const t = Math.max(1, turn | 0);
        return isMultipleTurn(t, every) ? t : t + (every - (t % every));
    }
    function isUpkeepTurn(turn) { return isMultipleTurn(turn, UPKEEP_EVERY); }
    function nextUpkeepTurn(turn) { return nextMultipleTurn(turn, UPKEEP_EVERY); }
    function isTroopUpkeepTurn(turn) { return isMultipleTurn(turn, TROOP_UPKEEP_EVERY); }
    function nextTroopUpkeepTurn(turn) { return nextMultipleTurn(turn, TROOP_UPKEEP_EVERY); }
    // TREGUA DEL GRANO (regola dell'utente 2026-12-03): dal turno 35 al 40 il
    // conto del Grano del turno 35 salta e la diserzione torna alla regola di
    // prima: 1 fante dalla Capitale + 1 dalla provincia più popolosa a turno,
    // qualunque sia il Grano mancante. Dal 41 torna la diserzione piena
    // (GRAIN_DESERT_*); il conto successivo è al 42, poi ogni 7 turni.
    // Il Bestiame dei cavalieri non si ferma.
    const GRAIN_PAUSE_FROM = 35;
    const GRAIN_PAUSE_TO = 40;
    function grainPaused(turn) { return (turn | 0) >= GRAIN_PAUSE_FROM && (turn | 0) <= GRAIN_PAUSE_TO; }
    function isGrainUpkeepTurn(turn) { return isTroopUpkeepTurn(turn) && !grainPaused(turn); }
    function nextGrainUpkeepTurn(turn) {
        let t = nextTroopUpkeepTurn(turn);
        while (grainPaused(t)) t = nextTroopUpkeepTurn(t + 1);
        return t;
    }
    function structuresPayUpkeep(level) { return (level || 1) >= STRUCT_UPKEEP_LEVEL; }
    function roadUpkeep(nStrade) { return Math.floor(Math.max(0, nStrade || 0) / UPKEEP_ROADS_PER); }
    function troopUpkeep(fanti, cavalieri) {
        return {
            grano: Math.floor(Math.max(0, fanti || 0) / UPKEEP_MEN_PER),
            bestiame: Math.floor(Math.max(0, cavalieri || 0) / UPKEEP_KNIGHTS_PER)
        };
    }
    // Il conto intero di una manutenzione, per la plancia e per il motore.
    // inv = { strutture: {capitale, citta, fortezza, mercato, vascello, barca}, strade, fanti, cavalieri }
    function upkeepBill(level, inv) {
        inv = inv || {};
        const tot = emptyScorte();
        const strutture = structuresPayUpkeep(level);
        if (strutture) {
            UPKEEP_ORDER.forEach(tipo => {
                const n = ((inv.strutture || {})[tipo]) || 0;
                Object.keys(UPKEEP_STRUCT[tipo]).forEach(r => { tot[r] += UPKEEP_STRUCT[tipo][r] * n; });
            });
            tot.pietra += roadUpkeep(inv.strade);
        }
        const tr = troopUpkeep(inv.fanti, inv.cavalieri);
        tot.grano += tr.grano;
        tot.bestiame += tr.bestiame;
        return { strutture, risorse: tot, truppe: tr, strade: strutture ? roadUpkeep(inv.strade) : 0 };
    }

    // Nome delle voci costruibili. Mercenario, Guarnigione e Spia non sono
    // pedine (non stanno in PIECES), quindi il nome deve arrivare da qui.
    const ITEM_LABEL = {
        strada: 'Strada', barca: 'Nave', capitale: 'Capitale', citta: 'Città',
        fortezza: 'Fortezza', vascello: 'Vascello', mercato: 'Mercato',
        generale: 'Generale', mercenario: 'Mercenario', guarnigione: 'Guarnigione',
        cavaliere: 'Cavaliere', spia: 'Spia'
    };

    // Articolo e genere, per le frasi dello smantellamento ("il Mercato", "la Nave").
    const ITEM_THE = {
        strada: 'la Strada', barca: 'la Nave', capitale: 'la Capitale', citta: 'la Città',
        fortezza: 'la Fortezza', vascello: 'il Veliero', mercato: 'il Mercato'
    };

    // SMANTELLAMENTO (regola dell'utente 2027-01-02): OGNI edificio si può
    // smantellare, e SOLO in fase Costruzioni. Si recupera un quarto scarso del
    // prezzo — mai il pieno valore, o conquistare (o disfare e rifare) varrebbe
    // più che costruire da zero. `uomini` sono soldati che tornano sulla
    // provincia, fino al presidio massimo (§5).
    // La CAPITALE non c'è: non è un edificio fra gli altri, è il regno stesso
    // (raccolta, Popolarità, tasse). Si SPOSTA, non si butta giù.
    const DEMOLISH = {
        strada:   { uomini: 1 },
        barca:    { uomini: 1, legno: 1 },
        mercato:  { uomini: 2, monete: 100 },
        citta:    { monete: 300, argilla: 2 },
        fortezza: { monete: 400, pietra: 2, legno: 1 },
        vascello: { monete: 500, legno: 3 }
    };
    // Plurale delle risorse nei rimborsi: "+2 Pietre", "+2 Argille".
    const RES_PLURAL = { pietra: 'Pietre', legno: 'Legni', argilla: 'Argille', grano: 'Grano', bestiame: 'Bestiame' };

    function demolishRefund(tipo) {
        const r = DEMOLISH[tipo];
        return r ? Object.assign({}, r) : null;
    }
    // "+1 uomo, +1 Legno" — la stessa riga sul bottone e nel messaggio d'esito.
    // Accetta il tipo (il rimborso di listino) o un rimborso già fatto, perché
    // gli uomini davvero recuperati possono essere meno (provincia al completo).
    function demolishText(tipo) {
        const r = (tipo && typeof tipo === 'object') ? tipo : DEMOLISH[tipo];
        if (!r) return '';
        const out = [];
        if (r.uomini) out.push('+' + r.uomini + (r.uomini === 1 ? ' uomo' : ' uomini'));
        if (r.monete) out.push('+' + r.monete + ' monete');
        RES.forEach(k => {
            if (!r[k]) return;
            out.push('+' + r[k] + ' ' + (r[k] === 1 ? (RES_LABEL[k] || k) : (RES_PLURAL[k] || RES_LABEL[k] || k)));
        });
        return out.join(', ');
    }

    // Testo leggibile di un costo: "500 monete + 5 soldati", "1 Pietra + 1 soldato".
    function formatCost(cost) {
        return Object.keys(cost || {}).map(k => {
            const n = cost[k];
            if (k === 'monete') return n + (n === 1 ? ' moneta' : ' monete');
            if (k === 'soldati') return n + (n === 1 ? ' soldato' : ' soldati');
            return n + ' ' + (RES_LABEL[k] || k);
        }).join(' + ');
    }

    // Il regno può permettersi il costo? `soldiersHere` = soldati SPENDIBILI sulla
    // provincia interessata (i costi in soldati si pagano lì, non dal totale, e chi
    // chiama deve già aver tolto il presidio minimo con spendableTroops).
    // Ritorna anche cosa manca, così la UI può dirlo invece di limitarsi a un "no".
    function canAfford(player, cost, soldiersHere) {
        const missing = [];
        const scorte = (player && player.scorte) || emptyScorte();
        Object.keys(cost || {}).forEach(k => {
            const need = cost[k];
            let have;
            if (k === 'monete') have = (player && player.monete) || 0;
            else if (k === 'soldati') have = soldiersHere || 0;
            else have = scorte[k] || 0;
            if (have < need) missing.push({ tipo: k, label: RES_LABEL[k] || k, serve: need, hai: have });
        });
        return { ok: missing.length === 0, missing };
    }

    // Frase pronta per l'utente: "ti mancano 2 Pietra e 500 monete".
    // Soldati e monete si accordano al numero: col presidio minimo (§5) il caso
    // "ti manca 1 soldato" capita a ogni costruzione, e "1 Soldati" si legge male.
    function missingText(missing) {
        if (!missing || !missing.length) return '';
        const parts = missing.map(m => {
            const n = m.serve - m.hai;
            if (m.tipo === 'soldati') return n + (n === 1 ? ' soldato' : ' soldati');
            if (m.tipo === 'monete') return n + (n === 1 ? ' moneta' : ' monete');
            return n + ' ' + m.label;
        });
        if (parts.length === 1) return 'ti manca ' + parts[0];
        return 'ti mancano ' + parts.slice(0, -1).join(', ') + ' e ' + parts[parts.length - 1];
    }

    // Province COLLEGATE (§4): raggiungibili da una Capitale o Città percorrendo
    // strade fra province dello stesso proprietario. Senza hub non si raccoglie nulla.
    // Le NAVI entrano nella rete come ARCHI via mare (`seaLinks`, regola dell'utente):
    // una provincia-isola con uno scafo è collegata se la nave raggiunge un tuo hub
    // entro la sua portata (§9.2). La nave fa solo da arco — resta ancorata, nessun
    // carico — ma senza di essa la risorsa dell'isola non si raccoglie. Gli archi si
    // calcolano in game-actions.connectedOf (serve il motore per seaReach/shipRange) e
    // arrivano qui già pronti, nella stessa forma delle strade: {a, b}.
    function connected(ownedIds, roads, hubIds, seaLinks) {
        const owned = new Set(ownedIds || []);
        const hubs = (hubIds || []).filter(id => owned.has(id));
        const out = new Set();
        if (!hubs.length) return out;

        const adj = {};
        const addLink = (r) => {
            if (!owned.has(r.a) || !owned.has(r.b)) return;   // archi verso l'esterno non collegano
            (adj[r.a] = adj[r.a] || []).push(r.b);
            (adj[r.b] = adj[r.b] || []).push(r.a);
        };
        (roads || []).forEach(addLink);
        (seaLinks || []).forEach(addLink);

        const queue = hubs.slice();
        hubs.forEach(id => out.add(id));
        while (queue.length) {
            const cur = queue.shift();
            (adj[cur] || []).forEach(next => {
                if (out.has(next)) return;
                out.add(next);
                queue.push(next);
            });
        }
        return out;
    }

    // FASE 1 del turno (§2): produzione ed entrate di un regno.
    // provinces: [{id, resource, pieces:[{type,count}]}] — solo quelle del regno.
    // connectedSet: Set degli id collegati (da `connected`).
    // units: conteggio pedine del regno (da KingdomStats.countUnits).
    // popularity: 1..5 oppure null se il regno non ha ancora la Capitale.
    // blockedIds (opzionale): Set di province COLLEGATE la cui risorsa NON si
    // raccoglie questo turno — oggi solo la PESTE (js/events.js): dove sono
    // caduti uomini, il raccolto salta, ma la provincia resta collegata (non è
    // un taglio della rete, `collegate` la conta lo stesso).
    // `pol` (facoltativo) è la POLITICA DEL REGNO (js/politics.js):
    //   { grado, turno, effetti }  con `effetti` = Politics.activeEffects(...)
    // La Popolarità decide quanto si raccoglie, la politica come si divide fra
    // reclute e risorse; i decreti di durata tolgono o aggiungono il raccolto di
    // una provincia e esentano una Città dalle tasse. Senza `pol` tutto si
    // comporta come prima — ed è così che il gioco gira finché nessuno sceglie
    // una politica.
    // `spenti` (facoltativo) è la MANUTENZIONE non pagata (§Manutenzione):
    // { idProvincia: { capitale, citta, fortezza } } = quante strutture lì sono
    // DORMIENTI. Una struttura dormiente resta in piedi (collega, difende, tiene
    // viva la raccolta) ma non RENDE: niente tasse da Capitale/Città, niente
    // rinforzi da Capitale/Città/Fortezza. La Capitale dormiente conta comunque
    // come Capitale per la raccolta — se no un regno che non riesce a pagare
    // perderebbe proprio il raccolto con cui pagare, e non ne uscirebbe più.
    // `cityTax` (facoltativo, modello città di docs/regole/CITTA.md) è la tassa
    // PER CITTÀ: { idProvincia: { tassa, factor } }. La Capitale non c'è: paga col
    // `tax` del regno. `factor` < 1 è la città a Fedeltà 1 (metà tasse). Senza
    // `cityTax` tutte le città pagano il `tax` unico, come sempre.
    function turnProduction(provinces, connectedSet, units, tax, popularity, blockedIds, pol, spenti, cityTax) {
        const hasCapital = units.capitale > 0;
        // Città e Fortezze dormienti escono dal conto togliendole dalla
        // fotografia; la Capitale dormiente invece RESTA (è lei che tiene in
        // piedi raccolta e Popolarità) e le si tolgono a mano tasse e +1 recluta.
        const capSpente = new Set();
        if (spenti && Object.keys(spenti).length) {
            provinces = (provinces || []).map(p => {
                const off = spenti[p.id];
                if (!off) return p;
                if (off.capitale) capSpente.add(p.id);
                return Object.assign({}, p, {
                    pieces: (p.pieces || []).map(pc => {
                        const n = (pc.type === 'citta' || pc.type === 'fortezza') ? (off[pc.type] || 0) : 0;
                        return n ? Object.assign({}, pc, { count: Math.max(0, (pc.count || 0) - n) }) : pc;
                    })
                });
            });
            const capPrima = units.capitale;
            units = KingdomStats.countUnits(provinces);
            units.capitale = capPrima;
        }

        // SENZA CAPITALE RESTANO SOLO GLI UOMINI DELLE PROVINCE (regola
        // dell'utente). Prima qui non arrivava assolutamente nulla e il regno
        // decapitato restava fermo finché non ricostruiva il seggio; ora la
        // terra continua a dare la sua leva (province ÷ 3, §5.1) e basta:
        // niente monete, niente raccolto (senza Capitale non c'è una rete a cui
        // collegarsi, §4) e niente rinforzi di Città o Fortezza, che nascono da
        // un seggio che non c'è più. Il conto vero lo fa `reinforcements`, che
        // è anche quello che la plancia mostra: una formula sola.
        //
        // La POLITICA tace: senza Capitale non c'è Popolarità da dividere, il
        // Consiglio non siede (Politics.canIssue) e il grado resta congelato
        // dov'era (game-actions.politicsDrift non scatta).
        if (!hasCapital) {
            const plan = KingdomStats.reinforcementPlan(provinces || [], null);
            return {
                monete: 0, risorse: emptyScorte(),
                reclute: plan.libere, vincolate: {}, recluteTotali: plan.libere,
                cavalieri: 0, collegate: 0, hasCapital: false
            };
        }

        const P = root.Politics;
        const grado = (pol && pol.grado) || 0;
        const eff = (pol && pol.effetti) || { bloccate: {}, extra: {}, esenti: {} };

        // Monete: solo le Città pagano, la Capitale conta come Città (§7). Una
        // Città in CARTA DI FRANCHIGIA (decreto verso il popolo) non versa
        // nulla finché dura. Si conta per provincia perché l'esenzione è di una
        // Città precisa, non di un numero.
        const rate = TAX_INCOME[tax] || TAX_INCOME.normale;
        let cittaPaganti = units.citta + units.capitale;
        Object.keys(eff.esenti || {}).forEach(id => {
            const p = (provinces || []).find(x => x.id === id);
            if (!p) return;
            const u = KingdomStats.countUnits([p]);
            cittaPaganti -= (u.citta + u.capitale);
        });
        // Capitale dormiente (§Manutenzione): non versa le tasse. Se è già
        // esente per un decreto non si toglie due volte.
        capSpente.forEach(id => { if (!(eff.esenti && eff.esenti[id])) cittaPaganti -= 1; });
        let tasse = Math.max(0, cittaPaganti) * rate;
        if (cityTax) {
            // Per città: ognuna col suo livello di tassa (e il suo fattore di Fedeltà).
            // Esenti e Capitale dormiente restano fuori come sopra; le Città dormienti
            // sono già state tolte dalla fotografia.
            let tot = 0;
            (provinces || []).forEach(p => {
                const u = KingdomStats.countUnits([p]);
                const n = (u.citta || 0) + (u.capitale || 0);
                if (!n) return;
                if (eff.esenti && eff.esenti[p.id]) return;
                if (capSpente.has(p.id)) return;
                const c = cityTax[p.id];
                const r = c ? (TAX_INCOME[c.tassa] || TAX_INCOME.normale) : rate;
                tot += n * r * ((c && c.factor !== undefined) ? c.factor : 1);
            });
            tasse = Math.floor(tot);
        }
        const monete = tasse +
            (P && grado ? P.perks(grado, pol.turno).monete : 0);

        // Risorse: 1 per provincia collegata che ha una risorsa (§4). Un FEUDO
        // o una CORVÉE la ferma per il ciclo, un'AFFRANCATURA la fa rendere di
        // più: sono decreti, non un taglio della rete, quindi la provincia resta
        // collegata e conta fra le `collegate` come fa la peste.
        const risorse = emptyScorte();
        let collegate = 0;
        let baseRisorse = 0;
        (provinces || []).forEach(p => {
            if (!connectedSet.has(p.id)) return;
            collegate++;
            if (blockedIds && blockedIds.has(p.id)) return;   // peste: niente raccolto qui, quest'anno
            if (eff.bloccate && eff.bloccate[p.id]) return;   // feudo o corvée
            if (!p.resource || risorse[p.resource] === undefined) return;
            const n = 1 + ((eff.extra && eff.extra[p.id]) || 0);
            risorse[p.resource] += n;
            baseRisorse += n;
        });

        // Modificatore Popolarità: ±N unità TOTALI sulla raccolta, distribuite
        // partendo dal tipo più abbondante (in negativo) o più scarso (in
        // positivo). Con una politica in corso il ± è già stato spostato fra i
        // due canali, e `baseRisorse` serve al traboccamento.
        const popMod = popularity
            ? popEffectOf(popularity, grado, { militare: Math.floor((provinces || []).length / 3), produzione: baseRisorse })
            : { soldati: 0, risorse: 0 };
        applyResourceModifier(risorse, popMod.risorse);

        // Reclute (§5.1): il calcolo col dettaglio vive in kingdom-stats.js, che è
        // anche quello che la UI mostra — una formula sola, così non divergono.
        // `reclute` sono le LIBERE (il giocatore le mette dove vuole), `vincolate`
        // dice quante ne nascono in ciascuna provincia con Capitale/Città/Fortezza:
        // quelle lì devono restare.
        const plan = KingdomStats.reinforcementPlan(provinces || [], popularity, grado, baseRisorse);
        // La Capitale dormiente non dà il suo +1 soldato (resta tutto il resto).
        capSpente.forEach(id => {
            if (!(plan.perProvincia[id] > 0)) return;
            plan.perProvincia[id] -= 1;
            if (!plan.perProvincia[id]) delete plan.perProvincia[id];
            plan.total = Math.max(0, plan.total - 1);
            plan.vincolate = Math.max(0, (plan.vincolate || 0) - 1);
        });

        return {
            monete, risorse,
            reclute: plan.libere,
            vincolate: plan.perProvincia,
            recluteTotali: plan.total,
            // Il privilegio del grado estremo verso la nobiltà: un cavaliere
            // ogni tot turni, che `beginTurn` versa nel suo serbatoio.
            cavalieri: (P && grado ? P.perks(grado, pol.turno).cavaliere : 0),
            collegate, hasCapital: true
        };
    }

    // Sposta N unità totali dentro/fuori dalla raccolta senza scendere sotto zero.
    function applyResourceModifier(risorse, mod) {
        if (!mod) return;
        let left = Math.abs(mod);
        const sign = mod > 0 ? 1 : -1;
        // In positivo si parte dai tipi già raccolti (più utile del nulla);
        // in negativo si toglie dai più abbondanti, per non azzerare un tipo raro.
        while (left > 0) {
            const pool = RES.filter(k => sign > 0 ? risorse[k] > 0 : risorse[k] > 0);
            if (!pool.length) break;
            pool.sort((a, b) => sign > 0 ? risorse[a] - risorse[b] : risorse[b] - risorse[a]);
            risorse[pool[0]] += sign;
            left--;
        }
    }

    // Effetti per livello di Popolarità (§8). La Popolarità NON dà più prestigio
    // (regola dell'utente: il prestigio arriva solo dalla presa di una Capitale
    // nemica, dagli obiettivi §10 e dalla rottura di un'alleanza).
    // POLITICA DEL REGNO (js/politics.js): `grado` da −2 (nobiltà) a +2
    // (popolo) non cambia il TOTALE ma lo sposta fra i due canali; `base` serve
    // al traboccamento. Senza grado, o senza il modulo, è la tabella di sempre:
    // è questa la via che percorre un regno in Equilibrio.
    function popEffectOf(level, grado, base) {
        if (grado && root.Politics) {
            const e = root.Politics.effect(level, grado, base);
            return { soldati: e.militare, risorse: e.produzione };
        }
        const t = {
            1: { soldati: -2, risorse: -2 },
            2: { soldati: -1, risorse: -1 },
            3: { soldati: 0, risorse: 0 },
            4: { soldati: 1, risorse: 1 },
            5: { soldati: 2, risorse: 2 }
        };
        return t[level] || t[3];
    }

    // Bonus difensivo della provincia in battaglia (§9): esclusivi, vince il maggiore.
    // Fortezza +2 (regola dell'utente 2026-11-27, prima +3), Città/Capitale +1.
    // battle.js riconosce la Fortezza da `fort >= FORT_BONUS` (valore del cavaliere).
    const FORT_BONUS = 2;
    // Il GENERALE vale 2 uomini in DIFESA della sua provincia (regola dell'utente
    // 2026-11-27). Non sono mura: fanno morti e contano nel limite di conquista,
    // ma non cadono (RisikoBattle, parametro `genD`). Uno per provincia.
    const GENERAL_VALUE = 2;
    function generalDefence(units) {
        return units && units.generale > 0 ? GENERAL_VALUE : 0;
    }
    function defenceBonus(units) {
        if (units.fortezza > 0) return FORT_BONUS;
        if (units.capitale > 0 || units.citta > 0) return 1;
        return 0;
    }

    // PESTE (evento storico, js/events.js): quanto costa un'epidemia dipende da
    // quante migliorie di SANITÀ (§6.1) il regno ha sulla Capitale — 0..5, la
    // stessa lettura di popularityFactors. Nessun regno è immune: più ospedali,
    // meno vittime (regola dell'utente, 2026-11-27). Ogni turno di peste:
    //   capitale  uomini che cadono nella Capitale
    //   citta     uomini che cadono in OGNI Città del regno (Capitale esclusa)
    //   altre     uomini che cadono in ciascuna delle `top` province più
    //             popolose — contate FUORI da Capitale e Città; `top: Infinity`
    //             = tutte le province del regno
    //   bloccaRaccolta  le province colpite non si raccolgono al turno dopo
    // Il presidio minimo (§5) resta: le perdite non svuotano mai una provincia.
    const PLAGUE_TIERS = [
        { capitale: 3, citta: 2, altre: 2, top: Infinity, bloccaRaccolta: true },  // 0: tutte le province
        { capitale: 3, citta: 0, altre: 2, top: 3, bloccaRaccolta: true },         // 1 miglioria
        { capitale: 2, citta: 2, altre: 2, top: 3, bloccaRaccolta: true },         // 2 migliorie
        { capitale: 1, citta: 2, altre: 2, top: 3, bloccaRaccolta: false },        // 3 migliorie
        { capitale: 1, citta: 1, altre: 1, top: 3, bloccaRaccolta: false },        // 4 migliorie
        { capitale: 1, citta: 1, altre: 1, top: 1, bloccaRaccolta: false }         // 5 migliorie
    ];
    function plagueTier(sanita) {
        const s = Math.max(0, Math.min(5, Math.floor(sanita || 0)));
        return PLAGUE_TIERS[s];
    }

    // SANITÀ DOPO LA PESTE (regola dell'utente 2026-12-28, dal ciclo V): ogni
    // turno, per OGNI città (Capitale compresa), la SUA Sanità attiva decide:
    //   attorno   fanti che si ammalano (persi) in tutto fra le province proprie confinanti
    //             (uno alla volta, sempre dalla più popolosa)
    //   citta     fanti che si ammalano nella città stessa
    //   arrivi    uomini che si stabiliscono in una provincia confinante a caso
    //   fedelta   bonus alla Fedeltà della città (la Capitale è già a 5)
    const HEALTH_TIERS = [
        { attorno: 2, citta: 1, arrivi: 0, fedelta: 0 },  // 0
        { attorno: 2, citta: 1, arrivi: 0, fedelta: 0 },  // 1
        { attorno: 2, citta: 0, arrivi: 0, fedelta: 0 },  // 2
        { attorno: 1, citta: 0, arrivi: 0, fedelta: 0 },  // 3
        { attorno: 0, citta: 0, arrivi: 0, fedelta: 0 },  // 4
        { attorno: 0, citta: 0, arrivi: 1, fedelta: 1 }   // 5
    ];
    const HEALTH_SAFE = 4;   // da qui in su non si ammala nessuno
    // PREAVVISO: single player dal ciclo V (turno 41); la partita online, che al
    // rilascio era al turno 45, dal turno 48 — tre turni per costruire.
    const HEALTH_FROM_SOLO = 41, HEALTH_FROM_ONLINE = 48;
    // TIPO B ANCHE FRA CONFINANTI (regola dell'utente 2026-12-31): vale da
    // subito, non toglie niente a nessuno — apre solo una strada in più. L'avviso
    // in 📣 Aggiornamenti resta per qualche turno dal rilascio (la partita online
    // era al turno 47), poi sparisce: la regola la racconta la Guida.
    const MOVE_B_ADJ_NEWS_TO = 52;
    function healthFrom(solo) { return solo ? HEALTH_FROM_SOLO : HEALTH_FROM_ONLINE; }
    function healthTier(sanita) {
        return HEALTH_TIERS[Math.max(0, Math.min(5, Math.floor(sanita || 0)))];
    }

    // CHI MUORE DI PESTE (regola dell'utente 2026-11-27): la peste non sceglie,
    // colpisce soldati A CASO — i mercenari non cadono per primi come in
    // battaglia, sono fanti come gli altri. I CAVALIERI fanno eccezione: dove i
    // fanti sono almeno il TRIPLO dei cavalieri la peste non li tocca; altrimenti
    // (fanti meno del triplo, pari, o cavalieri in maggioranza) ogni morto ha il
    // 30% di probabilità di essere un cavaliere. Il Generale non è un soldato:
    // la peste non lo colpisce mai. Il triplo si giudica UNA volta, sulla
    // provincia com'è prima del contagio; poi si tira un morto alla volta.
    // g = {n, merc, cav, cann} della provincia → { merc, cav, cann } caduti fra i
    // `lost`. I CANNONI (regola dell'utente 2026-12-11) sono macchine, non
    // uomini: la peste non li tocca MAI, come il Generale — si tolgono dal
    // conto prima di tirare chi muore, e `lost` non può superare chi può
    // davvero morire (fanti, ventura e cavalieri).
    const PLAGUE_KNIGHT_SAFE_RATIO = 3;
    const PLAGUE_KNIGHT_CHANCE = 0.3;
    function plagueVictims(g, lost, rng) {
        rng = rng || Math.random;
        let n = Math.max(0, Math.floor((g && g.n) || 0));
        const cann = Math.max(0, Math.min(Math.floor((g && g.cann) || 0), n));
        n -= cann;   // fuori dal tiro: non possono morire
        let cav = Math.max(0, Math.min(Math.floor((g && g.cav) || 0), n));
        let merc = Math.max(0, Math.min(Math.floor((g && g.merc) || 0), n - cav));
        lost = Math.max(0, Math.min(Math.floor(lost || 0), n));
        const out = { merc: 0, cav: 0, cann: 0 };
        const salvi = cav > 0 && (n - cav) >= PLAGUE_KNIGHT_SAFE_RATIO * cav;
        for (let i = 0; i < lost; i++) {
            const fanti = n - cav;
            let cavaliere;
            if (!cav || salvi) cavaliere = false;
            else if (!fanti) cavaliere = true;
            else cavaliere = rng() < PLAGUE_KNIGHT_CHANCE;
            if (cavaliere) { cav--; out.cav++; }
            else if (merc > 0 && rng() < merc / fanti) { merc--; out.merc++; }
            n--;
        }
        return out;
    }

    // Costruzioni "grandi" che ricevono lo SCONTO in monete del tier 5 (§6.1). La
    // Nave non c'è di proposito: non costa monete, e uno sconto in monete su un
    // acquisto senza monete sarebbe oro regalato (il vecchio bug della Festa).
    const FESTA_GRANDI = new Set(['citta', 'fortezza', 'mercato', 'vascello']);
    const FESTA_MALUS_MONETE  = 100;   // sovrapprezzo 0-1 sulle costruzioni in monete
    const FESTA_BONUS_GRANDI  = 50;    // sconto tier 5 sugli acquisti grandi

    // FELICITÀ ("Festa" — regola dell'utente, simmetrica alla Peste/Sanità): le
    // migliorie di Felicità (§6.1) sulla Capitale, lette 0-5 come plagueTier,
    // decidono il privilegio — o il MALUS — di OGGI sulle costruzioni:
    //   0-1  SCONTENTO → le costruzioni costano di PIÙ: +100 monete su quelle in
    //        monete, +1 su UNA risorsa sorteggiata a turno su quelle senza monete.
    //   2    niente.
    //   3    sconto di 1 unità su 1 tipo di risorsa sorteggiato.
    //   4    sconto di 1 unità su 2 tipi di risorsa sorteggiati.
    //   5    come 4, PIÙ 50 monete di sconto sugli acquisti grandi (FESTA_GRANDI).
    // `favoriti` è quanti TIPI di risorsa (su RES) sono scontati — SORTEGGIATI da
    // game-actions.beginTurn, non qui. `malus`/`bonusGrandi` sono il resto del tier.
    const JOY_TIERS = [
        { malus: true },                                  // 0 migliorie
        { malus: true },                                  // 1
        { favoriti: 0 },                                  // 2 (niente)
        { favoriti: 1 },                                  // 3
        { favoriti: 2 },                                  // 4
        { favoriti: 2, bonusGrandi: FESTA_BONUS_GRANDI }  // 5
    ];
    function joyTier(felicita) {
        const s = Math.max(0, Math.min(5, Math.floor(felicita || 0)));
        return JOY_TIERS[s];
    }

    // Sconta di 1 unità ogni riga di risorsa del costo che sia fra i `favoriti`
    // di oggi (§Felicità) — ma solo se il costo chiede IN TUTTO almeno 2 unità
    // di risorse (regola dell'utente 2026-12-02): più tipi diversi, o più unità
    // dello stesso. La Nave (3 Legno) scende a 2; la Strada (1 Pietra e basta) e
    // il Cavaliere (1 Bestiame) no. Dove si sconta, una riga da 1 può scendere a 0
    // (l'Argilla del Generale, una riga della Guarnigione). Le migliorie §6.1
    // restano fuori dalla Festa (welfareCost). `favoriti` è un array/Set di chiavi
    // RES; senza sconti attivi torna `cost` tal quale — stesso riferimento, per
    // non forzare un clone a ogni lettura che non cambia nulla.
    function discountedCost(cost, favoriti) {
        if (!cost || !favoriti) return cost;
        const set = (favoriti instanceof Set) ? favoriti : new Set(favoriti);
        if (!set.size) return cost;
        const unita = RES.reduce((s, k) => s + (cost[k] > 0 ? cost[k] : 0), 0);
        if (unita < 2) return cost;
        let changed = false;
        const out = Object.assign({}, cost);
        RES.forEach(k => {
            if (set.has(k) && cost[k] > 0) { out[k] = cost[k] - 1; changed = true; }
        });
        return changed ? out : cost;
    }

    // Il costo EFFETTIVO di `type` per QUESTO giocatore: la tabella COSTS piegata
    // dalla Festa del suo turno (§Felicità). Tre regole, mutuamente esclusive per
    // tier (beginTurn ne attiva una sola):
    //   MALUS (player.festaMalus, tier 0-1) → costa di PIÙ: +100 monete se il
    //     costo ha monete, altrimenti +1 su UNA risorsa sorteggiata a inizio
    //     turno (player.festaMalusRes), e solo se il costo la richiede — i
    //     soldati non si toccano (non sono una risorsa). Un costo a un tipo solo
    //     (Strada, Nave) è rincarato nei turni in cui esce proprio quel tipo.
    //   SCONTO (player.festaRisorse, tier 3-5) → -1 su 1-2 tipi sorteggiati, solo
    //     se il costo chiede in tutto almeno 2 unità di risorse (vedi discountedCost).
    //   BONUS GRANDI (player.festaBonusGrandi, tier 5) → -50 monete sugli acquisti
    //     grandi (FESTA_GRANDI) che le monete le hanno.
    // Il privilegio vive QUI, nel prezzo, non come rimborso dopo il pagamento:
    // così un acquisto non può mai far crescere il tesoro (il vecchio bug). Unico
    // punto da cui build/strade/reclutamento E la UI leggono il costo, così non
    // divergono — le migliorie §6.1 restano su `welfareCost`, fuori dalla Festa.
    function costFor(type, player) {
        const base = COSTS[type];
        if (!base || !player) return base;
        if (player.festaMalus) {
            const out = Object.assign({}, base);
            if (out.monete > 0) out.monete += FESTA_MALUS_MONETE;
            else if (player.festaMalusRes && out[player.festaMalusRes] > 0) out[player.festaMalusRes] += 1;
            return out;
        }
        let out = discountedCost(base, player.festaRisorse);
        if (player.festaBonusGrandi > 0 && FESTA_GRANDI.has(type) && base.monete > 0) {
            if (out === base) out = Object.assign({}, base);
            out.monete = Math.max(0, out.monete - player.festaBonusGrandi);
        }
        return out;
    }

    // TIMER DEL TURNO (sistema mail, regola dell'utente): 6 ore per giocare,
    // ma la NOTTE non conta — dalle 23:30 alle 8:30 (ora italiana) il cronometro
    // è fermo. Il fuso è fissato su Europe/Rome apposta: il motore in cloud
    // (GitHub Actions) gira in UTC, e senza il fuso esplicito la pausa notturna
    // cadrebbe un'ora o due fuori posto. Unica fonte per il motore (driver.js,
    // che la chiama dentro la pagina) e per il conto alla rovescia della plancia.
    const TURN_DEADLINE_MS = 6 * 60 * 60 * 1000;
    const QUIET_FROM = 23 * 60 + 30;   // minuti dalla mezzanotte: 23:30
    const QUIET_TO = 8 * 60 + 30;      // 08:30
    const TURN_TZ = 'Europe/Rome';
    let romeFmt = null;
    // Minuti (con frazione) trascorsi dalla mezzanotte di Roma all'istante `t`.
    function romeMinuteOfDay(t) {
        try {
            if (!romeFmt) romeFmt = new Intl.DateTimeFormat('en-GB', {
                timeZone: TURN_TZ, hourCycle: 'h23',
                hour: '2-digit', minute: '2-digit', second: '2-digit'
            });
            const parts = {};
            romeFmt.formatToParts(new Date(t)).forEach(p => { parts[p.type] = p.value; });
            return (+parts.hour % 24) * 60 + (+parts.minute) + (+parts.second) / 60 + (t % 1000) / 60000;
        } catch (e) {
            const d = new Date(t);   // ripiego: ora locale della macchina
            return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60 + d.getMilliseconds() / 60000;
        }
    }
    function isQuietMinute(m) { return m >= QUIET_FROM || m < QUIET_TO; }
    function isTurnQuietTime(t) { return isQuietMinute(romeMinuteOfDay(t)); }
    // Millisecondi di tempo "che conta" fra `start` e `end`, notti escluse.
    // Si cammina a tratti fra un confine e l'altro della fascia (al più due per
    // giorno), quindi costa poco anche su un turno rimasto aperto settimane. I
    // cambi d'ora legale cadono alle 2-3 di notte, dentro la pausa: non spostano
    // i confini delle 23:30 e delle 8:30.
    function turnActiveMs(start, end) {
        if (!start || !(end > start)) return 0;
        let t = start, active = 0, guard = 0;
        while (t < end && guard++ < 5000) {
            const m = romeMinuteOfDay(t);
            let toBoundary;   // minuti al prossimo cambio di fascia
            if (isQuietMinute(m)) toBoundary = (m >= QUIET_FROM ? 1440 - m + QUIET_TO : QUIET_TO - m);
            else toBoundary = QUIET_FROM - m;
            const next = Math.min(end, t + Math.max(1000, Math.round(toBoundary * 60000)));
            if (!isQuietMinute(m)) active += next - t;
            t = next;
        }
        return active;
    }
    // Quanto resta del turno (ms, mai negativo) all'istante `now`.
    function turnTimeLeft(start, now) {
        return Math.max(0, TURN_DEADLINE_MS - turnActiveMs(start, now));
    }
    // Da quando corre il cronometro del GIOCATORE: non dall'apertura del turno
    // (`turnStartedAt`) ma da quando il motore gliel'ha CONSEGNATO (`turnClockAt`,
    // timbrato dall'orologio del MOTORE al primo battito in cui vede il turno in
    // mano a un 🔗 Player, e legato al turno globale con `turnClockFor`).
    // `turnStartedAt` lo scrive `beginTurn` con l'orologio di CHI chiude il turno
    // precedente — un telefono con l'ora sbagliata lo sposta di ore. Bug dei Mori
    // (2026-10-18): il dispositivo del giocatore francese era 16 ore e mezza
    // indietro, il turno dei Mori nacque "alle 00:29", e il motore, credendolo
    // scaduto, mandò la mail e lo chiuse nello stesso battito. Il timbro di
    // consegna vale solo per il turno a cui appartiene (`turnClockFor ===
    // beginStamp`); prima della consegna resta il ripiego su `turnStartedAt`.
    function turnClockStart(p) {
        if (!p) return 0;
        if (p.turnClockAt && p.turnClockFor === p.beginStamp) return p.turnClockAt;
        return p.turnStartedAt || 0;
    }
    function turnDelivered(p) {
        return !!(p && p.turnClockAt && p.turnClockFor === p.beginStamp);
    }

    // CEDI IL PASSO (regola dell'utente, 2026-12-21): dopo 2 ore di tempo che
    // conta senza aprire il turno si passa al regno seguente, una volta a giro
    // (GameActions.cediPasso). Al rientro si hanno 4 ore (6 meno CEDI_MS),
    // così un regno assente non tiene fermo il giro più di prima.
    const CEDI_MS = 2 * 60 * 60 * 1000;
    function turnUsedMs(p) {
        const c = p && p.cedi;
        return (c && !c.attesa && c.turno === p.beginStamp) ? (c.usato || 0) : 0;
    }

    const api = {
        CEDI_MS, turnUsedMs,
        TURN_DEADLINE_MS, TURN_TZ, turnActiveMs, turnTimeLeft, isTurnQuietTime, turnClockStart, turnDelivered,
        RES, RES_LABEL, ITEM_LABEL, COSTS, EFFECTS, TAX_INCOME,
        ITEM_THE, DEMOLISH, demolishRefund, demolishText,
        BUILDABLE_ON_PROVINCE, RECRUITABLE, TEMPORARY, MIN_GARRISON, mercShare, troopsLeaving, casualtySplit,
        UNLOCK_TURN, unlockTurn, isUnlocked, unlockLabel,
        WELFARE, WELFARE_COST, WELFARE_COST_CITY, WELFARE_INDEX,
        welfareInfo, welfareCategory, welfareCost, welfareLabel, welfareCount,
        NEUTRAL_START, NEUTRAL_EVERY, NEUTRAL_STEP, NEUTRAL_MAX, neutralGarrison, CONQUEST_BOUNTY, PRESTIGE_CAPITAL, PRESTIGE_CITY, PRESTIGE_CAPITAL_LOST,
        FAR_UNTIL_TURN, FAR_GARRISON_LATE, ORIENT_FROM_TURN, ORIENT_GARRISON_FROM, isFarProvince, farZone,
        NEUTRAL_RAID_RATIO, neutralCanRaid, neutralSafeGarrison, PAPAL_NEUTRALS, isPapalNeutral,
        SOLO_BARRIER, SOLO_BARRIER_GARRISON, soloBarrierGarrison,
        TRADE_RATE, TRADE_MAX_PENDING, TRADE_MAX_UNITS, TRADE_EXPIRY,
        GOLD_UNIT, TRADE_MAX_GOLD, isTradeGood, checkGoods,
        ROUTE_BONUS, ROUTE_MAX_TYPES, ROUTE_MAX_UNITS, ROUTE_PER_MARKET, ROUTE_BREAK_TURNS, checkRouteGoods,
        bankTradeCost, canBankTrade, goodsText,
        WAREHOUSE_CAP, WAREHOUSE_MAX, WAREHOUSE_UPGRADE, OVERFLOW_LOT, OVERFLOW_PRICE,
        warehouseLevel, warehouseCap, warehouseUpgradeCost, overflowOf,
        UPKEEP_EVERY, UPKEEP_STRUCT, UPKEEP_ORDER, UPKEEP_ROADS_PER, UPKEEP_MEN_PER, UPKEEP_KNIGHTS_PER,
        STRUCT_UPKEEP_LEVEL, isUpkeepTurn, nextUpkeepTurn, structuresPayUpkeep, roadUpkeep,
        TROOP_UPKEEP_EVERY, isTroopUpkeepTurn, nextTroopUpkeepTurn,
        GRAIN_PAUSE_FROM, GRAIN_PAUSE_TO, grainPaused, isGrainUpkeepTurn, nextGrainUpkeepTurn,
        GRAIN_DESERT_CAPITAL_MAX, GRAIN_DESERT_MIN_MEN,
        troopUpkeep, upkeepBill,
        HEALTH_SAFE, healthTier, healthFrom, MOVE_B_ADJ_NEWS_TO,
        emptyScorte, formatCost, canAfford, missingText, spendableTroops,
        connected, turnProduction, popEffectOf, defenceBonus, FORT_BONUS, GENERAL_VALUE, generalDefence, plagueTier, plagueVictims,
        joyTier, discountedCost, costFor
    };

    root.GameRules = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;

})(typeof window !== 'undefined' ? window : globalThis);
