// ============================================================
// OBIETTIVI DEL SINGLE PLAYER — i mazzi storici e il generatore. Puro.
//
// Regole in docs/regole/OBIETTIVI_SOLO.md, mazzi in docs/regole/MAZZO_*.md.
// La partita online NON passa di qui: Objectives.generate delega a questo
// modulo solo quando riceve `opts.solo` (lo stato `solo` di una partita nata
// da gioca.html) e il regno ha un mazzo.
//
// Per ogni ciclo (= secolo) un regno ha:
//  · 4 MIRE di Primario (la spada): se ne estrae una, mai già compiuta;
//    una mira con `obbligatoria(ctx, info)` vera vince sull'estrazione
//    (le mire legate agli eventi, regola dell'utente);
//  · cicli I–II: Secondari e Terziari scritti a mano, se ne estrae uno;
//  · dal ciclo III: Secondario e Terziario GENERATI dallo stato del regno
//    (nessun regalo: ≥3 turni e ≥2 azioni il primo, 4–7 turni di entrate il
//    secondo), col solo TITOLO preso dal mazzo; le soglie del Primario
//    diventano ancore che lo stato del regno alza.
// L'estrazione è DETERMINISTICA (seme della partita + regno + ciclo): una
// rigenerazione dello stesso ciclo dà gli stessi obiettivi.
// ============================================================

(function (root) {
    'use strict';

    const O = () => root.Objectives;

    // ---------- estrazione ripetibile ----------
    function hash(str) {
        let h = 5381;
        for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
        return Math.abs(h);
    }
    function rng(seed) {
        let a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function shuffle(arr, r) {
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(r() * (i + 1));
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    }

    // ---------- i nomi da mostrare ----------
    const NOMI = {
        Galicia: 'Galizia', Aragon: 'Aragona', Catalonia: 'Catalogna', Castile: 'Castiglia',
        Asturias: 'Asturie', Andalusia: 'Andalusia', Estremadura: 'Estremadura', Languedoc: 'Linguadoca',
        Beira: 'Beira', Alentejo: 'Alentejo', Valencia: 'Valencia', Badajoz: 'Badajoz', Toledo: 'Toledo',
        Navarra: 'Navarra', Granada: 'Granada'
    };
    function nome(id) { return NOMI[id] || String(id).replace(/_/g, ' '); }
    function elenco(ids) {
        const n = ids.map(nome);
        return n.length > 1 ? n.slice(0, -1).join(', ') + ' e ' + n[n.length - 1] : (n[0] || '');
    }
    const AGGETTIVI = {
        musulmani: 'musulmana', cristiani: 'cristiana', cattolici: 'cattolica', ortodossi: 'ortodossa',
        protestanti: 'protestante', sunniti: 'sunnita', sciiti: 'sciita', pagani: 'pagana', animisti: 'animista'
    };
    const FEDI = {
        musulmani: "all'Islam", cristiani: 'ai cristiani', cattolici: 'ai cattolici',
        ortodossi: 'agli ortodossi', protestanti: 'ai protestanti', sunniti: 'ai sunniti',
        sciiti: 'agli sciiti', pagani: 'ai pagani', animisti: 'agli animisti'
    };

    // ---------- i mattoni delle mire ----------
    // Ogni mattone restituisce una VOCE: { tipo, titolo, tmpl, arg, n, testo(n),
    // check(n) } più, facoltativi, `quando(ctx, info)` (si estrae solo se vero)
    // e `obbligatoria(ctx, info)` (se vera, è LEI il Primario del ciclo).
    const B = {
        // Possiedi le province elencate, ciascuna con almeno n uomini (0 = basta averle).
        possiedi(titolo, ids, n, extra) {
            return Object.assign({
                tipo: n ? 'difesa' : 'espansione', titolo, tmpl: 'province', arg: { ids }, n: n || 0,
                testo: k => k ? `Tieni ${elenco(ids)} con almeno ${k} uomini ciascuna.` : `Possiedi ${elenco(ids)}.`,
                check: k => k ? `${elenco(ids)} tue, ognuna con ≥ ${k} soldati` : `${elenco(ids)} tue`
            }, extra || {});
        },
        // N province fra quelle elencate.
        alcune(titolo, ids, n, extra) {
            return Object.assign({
                tipo: 'espansione', titolo, tmpl: 'elenco', arg: { ids }, n,
                testo: k => `Possiedi ${k} ${k === 1 ? 'provincia' : 'province'} fra ${elenco(ids)}.`,
                check: k => `province fra ${elenco(ids)} ≥ ${k}`
            }, extra || {});
        },
        // Raduna n uomini in UNA provincia qualunque della regione.
        raduna(titolo, set, n, luogo, extra) {
            return Object.assign({
                tipo: 'difesa', titolo, tmpl: 'regioneGuarnigione', arg: { set }, n,
                testo: k => `Raduna ${k} uomini in una provincia ${luogo}.`,
                check: k => `una provincia ${luogo} con ≥ ${k} soldati`
            }, extra || {});
        },
        // N conquiste via mare (cumulative nella partita): la soglia parte da dove sei.
        sbarchi(titolo, n, extra) {
            return Object.assign({
                tipo: 'navale', titolo, tmpl: 'conquisteNavali', arg: {}, n, passo: n, relativo: true,
                testo: k => `Arriva a ${k} conquiste via mare nella partita.`,
                check: k => `conquiste navali ≥ ${k}`
            }, extra || {});
        },
        // Una provincia sola, con almeno n uomini.
        una(titolo, id, n, extra) {
            return Object.assign({
                tipo: 'espansione', titolo, tmpl: 'provincia', arg: { id }, n: n || 0,
                testo: k => k ? `Possiedi ${nome(id)} con almeno ${k} uomini.` : `Possiedi ${nome(id)}.`,
                check: k => `${nome(id)} tua${k ? ', soldati ≥ ' + k : ''}`
            }, extra || {});
        },
        // N province di una regione.
        regione(titolo, set, n, luogo, extra) {
            return Object.assign({
                tipo: 'espansione', titolo, tmpl: 'regione', arg: { set }, n,
                testo: k => `Possiedi ${k} province ${luogo}.`,
                check: k => `province ${luogo} ≥ ${k}`
            }, extra || {});
        },
        // N province di una regione con almeno `soglia` uomini ciascuna.
        regioneArmata(titolo, set, n, soglia, luogo, extra) {
            return Object.assign({
                tipo: 'difesa', titolo, tmpl: 'regioneGuarnigioni', arg: { set, soglia }, n,
                testo: k => `Tieni ${k} province ${luogo} con almeno ${soglia} uomini ciascuna.`,
                check: k => `province ${luogo} con ≥ ${soglia} soldati ≥ ${k}`,
                rifai: (k, s) => B.regioneArmata(titolo, set, k, s, luogo, extra)
            }, extra || {});
        },
        // Strappa N province a un'altra fede (anche terre di nessuno). `fede`:
        // { famiglia } o { confessione }; `set` facoltativo, se no tutto ciò che
        // è a portata (fino a 3 passi dal regno).
        fede(titolo, fede, n, set, luogo, extra) {
            const chi = FEDI[fede.confessione || fede.famiglia] || 'agli infedeli';
            return Object.assign({
                tipo: 'fede', titolo, tmpl: 'conquisteFede',
                arg: { set: set || null, famiglia: fede.famiglia || null, confessione: fede.confessione || null },
                n,
                testo: k => `Strappa ${chi} ${k} ${k === 1 ? 'provincia' : 'province'}${luogo ? ' ' + luogo : ''}, anche terre di nessuno.`,
                check: k => `province strappate ${chi} ≥ ${k}`
            }, extra || {});
        },
        // Nessuna provincia di una fede in una regione, chiunque la tenga.
        senzaFede(titolo, set, famiglia, luogo, extra) {
            const agg = AGGETTIVI[famiglia] || 'di quella fede';
            return Object.assign({
                tipo: 'fede', titolo, tmpl: 'regioneSenzaFede', arg: { set, famiglia }, n: 1, fisso: true,
                testo: () => `Nessuna provincia ${luogo} deve restare ${agg}, chiunque la tenga.`,
                check: () => `nessuna provincia ${agg} ${luogo}`
            }, extra || {});
        },
        // Il minimo di uomini su ogni provincia di confine con un altro regno.
        confine(titolo, n, extra) {
            return Object.assign({
                tipo: 'difesa', titolo, tmpl: 'guarnigioniConfine', arg: {}, n,
                testo: k => `Tieni ogni provincia di confine con almeno ${k} uomini.`,
                check: k => `ogni provincia di confine con ≥ ${k} soldati`
            }, extra || {});
        },
        // N province costiere con almeno `soglia` uomini.
        coste(titolo, n, soglia, extra) {
            return Object.assign({
                tipo: 'difesa', titolo, tmpl: 'guarnigioniCostiere', arg: { soglia }, n,
                testo: k => `Tieni ${k} province costiere con almeno ${soglia} uomini ciascuna.`,
                check: k => `province costiere con ≥ ${soglia} soldati ≥ ${k}`,
                rifai: (k, s) => B.coste(titolo, k, s, extra)
            }, extra || {});
        },
        // Combinato: la parte scalabile `capo` più parti fisse `altri`.
        tutti(titolo, tipo, capo, altri, n, testo, check, extra) {
            return Object.assign({
                tipo, titolo, tmpl: 'tutti', arg: { capo, altri, passi: true }, n, testo, check
            }, extra || {});
        },

        // --- Secondari e Terziari dei cicli I–II (scritti a mano) ---
        sicurezza: (titolo, n) => ({ tipo: 'crescita', titolo, tmpl: 'sicurezza', arg: {}, n,
            testo: k => `Porta la Sicurezza del regno al livello ${k}.`, check: k => `Sicurezza ≥ ${k}` }),
        benessere: (titolo, n) => ({ tipo: 'crescita', titolo, tmpl: 'benessere', arg: {}, n,
            testo: k => `Porta il Benessere del regno al livello ${k}.`, check: k => `Benessere ≥ ${k}` }),
        popolarita: (titolo, n) => ({ tipo: 'crescita', titolo, tmpl: 'popolarita', arg: {}, n,
            testo: k => `Chiudi il ciclo con una Popolarità di livello ${k}.`, check: k => `Popolarità ≥ ${k}` }),
        strade: (titolo, n) => ({ tipo: 'economia', titolo, tmpl: 'strade', arg: {}, n,
            testo: k => `Costruisci ${k} strade nel tuo regno.`, check: k => `strade ≥ ${k}` }),
        collegate: (titolo, n) => ({ tipo: 'economia', titolo, tmpl: 'collegate', arg: {}, n,
            testo: k => `Collega alla Capitale ${k} province.`, check: k => `province collegate ≥ ${k}` }),
        tipi: (titolo, n) => ({ tipo: 'economia', titolo, tmpl: 'tipiCollegati', arg: {}, n,
            testo: k => `Collega alla Capitale ${k} tipi di risorse diversi.`, check: k => `tipi di risorse collegati ≥ ${k}` }),
        guarnigioni: (titolo, n, soglia) => ({ tipo: 'difesa', titolo, tmpl: 'guarnigioni', arg: { soglia }, n,
            testo: k => `Tieni ${k} province con almeno ${soglia} uomini ciascuna.`,
            check: k => `province con ≥ ${soglia} soldati ≥ ${k}`,
            rifai: (k, s) => B.guarnigioni(titolo, k, s) }),
        mercato: titolo => ({ tipo: 'economia', titolo, tmpl: 'mercato', arg: {}, n: 1,
            testo: () => 'Costruisci un Mercato.', check: () => 'un Mercato nel regno' }),
        oro: (titolo, n) => ({ tipo: 'economia', titolo, tmpl: 'oro', arg: {}, n,
            testo: k => `Chiudi il ciclo con ${k} monete d’oro in cassa.`, check: k => `monete ≥ ${k}` }),
        citta: (titolo, n) => ({ tipo: 'crescita', titolo, tmpl: 'cittaCount', arg: {}, n,
            testo: k => k === 1 ? 'Fonda una Città.' : `Abbi ${k} Città nel regno.`, check: k => `Città ≥ ${k}` }),
        fortezze: (titolo, n) => ({ tipo: 'difesa', titolo, tmpl: 'fortezze', arg: {}, n,
            testo: k => k === 1 ? 'Costruisci una Fortezza.' : `Abbi ${k} Fortezze nel regno.`, check: k => `Fortezze ≥ ${k}` }),
        navi: (titolo, n) => ({ tipo: 'navale', titolo, tmpl: 'navi', arg: {}, n,
            testo: k => k === 1 ? 'Costruisci una nave.' : `Abbi ${k} navi.`, check: k => `navi ≥ ${k}` }),
        velieri: (titolo, n) => ({ tipo: 'navale', titolo, tmpl: 'naviTipo', arg: { tipo: 'vascello' }, n,
            testo: k => k === 1 ? 'Varare un Veliero.' : `Abbi ${k} Velieri.`, check: k => `Velieri ≥ ${k}` }),
        politica: (titolo, lato, n) => ({ tipo: 'crescita', titolo, tmpl: 'politica', arg: { lato }, n,
            testo: k => `Fai pendere la corona verso ${lato === 'popolo' ? 'il popolo' : 'la nobiltà'}${k >= 2 ? ', fino in fondo' : ''} (Politica del regno, grado ${k}).`,
            check: k => `Politica verso ${lato === 'popolo' ? 'il popolo' : 'la nobiltà'} ≥ ${k}` }),
        commerci: (titolo, n) => ({ tipo: 'economia', titolo, tmpl: 'rottaCommerciale', arg: {}, n,
            testo: k => `Concludi ${k} scambi con gli altri regni in questo ciclo.`,
            check: k => `scambi del ciclo ≥ ${k}` }),
        migliorie: (titolo, n) => ({ tipo: 'crescita', titolo, tmpl: 'migliorie', arg: {}, n,
            testo: k => `Abbi ${k} ${k === 1 ? 'miglioria attiva' : 'migliorie attive'} nella Capitale.`,
            check: k => `migliorie attive ≥ ${k}` })
    };

    // ---------- condizioni d'estrazione riusabili ----------
    const SE = {
        // Possiedi già tutte queste province.
        possiedi: ids => ctx => ids.every(id => ctx.owns(id)),
        // Confini con un regno (es. 'Mongoli').
        confinaCon: nome => ctx => !!(ctx.confinanti && ctx.confinanti().has(nome)),
        nonConfinaCon: nome => ctx => !(ctx.confinanti && ctx.confinanti().has(nome)),
        // Un regno tiene almeno una di queste province.
        tiene: (regno, ids) => ctx => ids.some(id => ctx.ownerOf && ctx.ownerOf(id) === regno),
        // L'evento è già scattato / non ancora.
        evento: id => (ctx, info) => (info.eventi || []).indexOf(id) !== -1,
        primaDi: id => (ctx, info) => (info.eventi || []).indexOf(id) === -1,
        // La religione di stato è questa confessione.
        fedeDiStato: key => ctx => !!(ctx.statoFede && ctx.statoFede() === key),
        nonFedeDiStato: key => ctx => !(ctx.statoFede && ctx.statoFede() === key),
        // Tutte vere.
        e: (...fs) => (ctx, info) => fs.every(f => f(ctx, info))
    };

    // ============================================================
    //  I MAZZI. Uno per regno, un capitolo per ciclo (1 = secolo XI).
    //  { tema, primari: [4 mire], secondari?: [...], terziari?: [...], titoli?: [...] }
    //  `titoli` (dal ciclo III): i nomi per Secondario e Terziario generati.
    // ============================================================
    const MAZZI = {
        'Impero di Spagna': {
            1: {
                tema: 'Le taifas',
                primari: [
                    B.fede('Toledo', { famiglia: 'musulmani' }, 3, 'ANDALUS', "fra Toledo e l'Andalus"),
                    B.possiedi('León e Castiglia', ['Galicia', 'Aragon', 'Catalonia'], 4),
                    B.una('Il Cid a Valencia', 'Valencia', 5),
                    B.confine('Sagrajas', 4)
                ],
                secondari: [
                    B.strade('Le strade di frontiera', 5),
                    B.tipi('Il Camino de Santiago', 3),
                    B.guarnigioni('La repoblación', 5, 4)
                ],
                terziari: [
                    B.oro('Le parias delle taifas', 800),
                    B.mercato('Il mercato di Burgos')
                ]
            },
            2: {
                tema: 'Imperator totius Hispaniae',
                primari: [
                    B.fede('La crociata di Almería', { famiglia: 'musulmani' }, 3, 'IBERIA', 'in Iberia'),
                    B.regione("L'imperatore di Spagna", 'IBERIA', 8, 'in Iberia'),
                    B.possiedi('Il Portucale', ['Estremadura', 'Alentejo'], 4),
                    B.confine('Gli Ordini di Calatrava', 5)
                ],
                secondari: [
                    B.popolarita('I fueros', 3),
                    B.guarnigioni('Le milizie dei concejos', 4, 5),
                    B.collegate('Le strade del Tago', 6)
                ],
                terziari: [
                    B.mercato('Il mercato di Toledo'),
                    B.migliorie('La cattedrale di Toledo', 1),
                    B.oro('Il tesoro di Toledo', 1000)
                ]
            },
            3: {
                tema: 'Las Navas de Tolosa',
                primari: [
                    B.fede('Las Navas de Tolosa', { famiglia: 'musulmani' }, 3, 'ANDALUS', "nell'Andalus"),
                    B.tutti('Córdoba e Siviglia', 'espansione',
                        { tmpl: 'provincia', arg: { id: 'Andalusia' } },
                        [{ tmpl: 'province', arg: { ids: ['Badajoz'] }, soglia: 0 }], 6,
                        k => `Possiedi Andalusia e Badajoz, l'Andalusia con almeno ${k} uomini.`,
                        k => `Badajoz tua, Andalusia con ≥ ${k} soldati`),
                    B.tutti('Il Levante', 'espansione',
                        { tmpl: 'provincia', arg: { id: 'Valencia' } },
                        [{ tmpl: 'province', arg: { ids: ['Aragon'] }, soglia: 0 }], 6,
                        k => `Possiedi Valencia e l'Aragona, Valencia con almeno ${k} uomini.`,
                        k => `Aragona tua, Valencia con ≥ ${k} soldati`),
                    B.confine('La frontiera dei Merinidi', 5)
                ],
                titoli: ['La Mesta', 'Il Re Sapiente', 'Le Siete Partidas', 'La scuola di Toledo',
                    'La prima Città di frontiera', 'Il mercato di Siviglia']
            },
            4: {
                tema: 'Lo Stretto',
                primari: [
                    B.senzaFede('Río Salado', 'STRETTO', 'musulmani', 'dello Stretto (Al-Rif e Fez)'),
                    B.coste('La guardia dello Stretto', 3, 6),
                    B.fede('Aljubarrota', { famiglia: 'cristiani' }, 2, null, 'del Portogallo', {
                        quando: SE.tiene('Regno di Portogallo', ['Beira', 'Estremadura', 'Alentejo', 'Galicia']),
                        bersagli: 'Regno di Portogallo',
                        testo: k => `Strappa al Portogallo ${k} province.`,
                        check: k => `province prese al Portogallo ≥ ${k}`
                    }),
                    B.possiedi('La Rochelle', ['Aquitaine', 'Guyenne'], 0)
                ],
                titoli: ['La Peste Nera', 'Le Hermandades', 'Il grano di Toledo', 'Il granaio di Siviglia',
                    "L'Alcázar di Siviglia", 'Il tesoro di Pietro il Crudele']
            },
            5: {
                tema: 'I Re Cattolici',
                primari: [
                    B.senzaFede('Granada', 'IBERIA', 'musulmani', "in tutta l'Iberia"),
                    B.regione('Le corone unite', 'IBERIA', 11, 'in Iberia'),
                    B.una('Rossiglione e Cerdagna', 'Languedoc', 6),
                    B.regioneArmata('Melilla', 'MAGHREB', 2, 5, 'del Maghreb')
                ],
                titoli: ['Isabella la Cattolica', 'La Santa Hermandad', 'Le cañadas reali', 'La Mesta reale',
                    'Il Consiglio reale', 'Il tesoro di Granada']
            },
            6: {
                tema: "L'impero dove non tramonta il sole",
                primari: [
                    B.regione('Cortés', 'AMERICA_CENTRO', 2, 'della Nuova Spagna, raggiunte per mare', { tipo: 'navale', prep: 'veliero' }),
                    B.regione('Pavia', 'ITALIA_NORD', 2, "dell'Italia del Nord"),
                    B.fede('Tunisi', { famiglia: 'musulmani' }, 2, 'MAGHREB', 'nel Maghreb'),
                    B.coste('Lepanto', 4, 8)
                ],
                titoli: ['Il Consiglio delle Indie', 'La Casa de Contratación', 'I tercios',
                    'La flotta delle Indie', "L'Escorial", 'Il quinto reale']
            },
            7: {
                tema: "L'impero d'argento",
                primari: [
                    B.tutti('Le città del Perù', 'espansione',
                        { tmpl: 'regione', arg: { set: 'AMERICA_SUD' } },
                        [{ tmpl: 'cittaRegione', arg: { set: 'AMERICA_SUD' }, soglia: 0 }], 3,
                        k => `Possiedi ${k} province del Sudamerica, con una Città fra esse.`,
                        k => `province del Sudamerica ≥ ${k} e una Città là`, { prep: 'veliero' }),
                    B.regione('Le Fiandre', 'FIANDRE', 3, 'fra Fiandre e Paesi Bassi'),
                    B.possiedi('La Restauração', ['Beira', 'Estremadura', 'Alentejo'], 6,
                        { quando: SE.possiedi(['Beira', 'Estremadura', 'Alentejo']) }),
                    B.possiedi('La pace dei Pirenei', ['Catalonia', 'Aragon', 'Navarra'], 8)
                ],
                titoli: ["L'Unión de Armas", 'Il Siglo de Oro', "La flotta dell'argento",
                    'La fortezza di Cadice', 'Il tesoro di Potosí', 'Il Consiglio di Castiglia']
            },
            8: {
                tema: 'I Borboni',
                primari: [
                    B.tutti('Le Due Sicilie', 'espansione',
                        { tmpl: 'regione', arg: { set: 'ITALIA_SUD_SICILIA' } },
                        [{ tmpl: 'cittaRegione', arg: { set: 'ITALIA_SUD_SICILIA' }, soglia: 0 }], 3,
                        k => `Possiedi ${k} province fra Italia del Sud e Sicilia, con una Città fra esse.`,
                        k => `province fra Italia del Sud e Sicilia ≥ ${k} e una Città là`, { prep: 'flotta' }),
                    B.coste('Gibilterra e Minorca', 4, 10),
                    B.fede('Orano', { famiglia: 'musulmani' }, 2, 'MAGHREB', 'nel Maghreb'),
                    B.regione('La Florida e la Louisiana', 'AMERICA', 2, 'del Nord America, raggiunte per mare', { tipo: 'navale', prep: 'veliero' })
                ],
                titoli: ['Le riforme di Carlo III', 'Le intendenze', 'Le Reali Fabbriche', 'La Real Armada',
                    'Il Banco di San Carlo', 'Una Città nelle Americhe']
            }
        }
    };

    function has(name) { return !!MAZZI[name]; }

    // Il capitolo che spetta a un ciclo: quello del ciclo, o l'ultimo scritto prima.
    function capitoloDi(name, ciclo) {
        const m = MAZZI[name];
        if (!m) return null;
        for (let c = Math.min(ciclo, 8); c >= 1; c--) if (m[c]) return { c, cap: m[c] };
        // Un regno nato a partita in corso, prima del suo primo secolo: il primo.
        for (let c = 1; c <= 8; c++) if (m[c]) return { c, cap: m[c] };
        return null;
    }

    // ---------- da voce a obiettivo ----------
    function misuraDi(voce, ctx) {
        const t = O().TEMPLATES[voce.tmpl];
        if (!t || !ctx) return null;
        try { return t.misura(ctx, voce.arg || {}); } catch (e) { return null; }
    }

    // Le province bersaglio di una lotta di fede: di quella fede (o di quel
    // regno), non ancora tue. Senza regione: a portata, fino a 3 passi.
    function bersagliFede(voce, ctx) {
        const a = voce.arg || {};
        let pool;
        if (Array.isArray(a.set)) pool = a.set.slice();
        else if (a.set && O().SETS[a.set]) pool = Array.from(O().SETS[a.set]);
        else {
            const seen = new Set(ctx.ownedIds());
            let fronte = ctx.ownedIds().slice();
            pool = [];
            for (let d = 0; d < 3; d++) {
                const nx = [];
                fronte.forEach(id => (ctx.neighborsOf ? ctx.neighborsOf(id) : []).forEach(n => {
                    if (seen.has(n)) return;
                    seen.add(n); nx.push(n); pool.push(n);
                }));
                fronte = nx;
            }
        }
        return pool.filter(id => {
            if (ctx.owns(id)) return false;
            if (voce.bersagli) return ctx.ownerOf && ctx.ownerOf(id) === voce.bersagli;
            const key = ctx.faithKeyOf ? ctx.faithKeyOf(id) : null;
            if (!key) return false;
            if (a.confessione) return key === a.confessione;
            const fam = root.Religions && root.Religions.familyOf ? root.Religions.familyOf(key) : null;
            return fam === a.famiglia || key === a.famiglia;
        });
    }

    // La soglia di una voce: fissa ai cicli I–II, ancora alzata dallo stato dal III.
    function sogliaDi(voce, ctx, ciclo, opts) {
        const anc = voce.n;
        if (voce.relativo) {
            const m = misuraDi(voce, ctx);
            return (typeof m === 'number' && isFinite(m) && m > 0 ? m : 0) + anc;
        }
        if (voce.fisso || ciclo <= 2) return anc;
        const mis = misuraDi(voce, ctx);
        return O().soglia({ tmpl: voce.tmpl, arg: voce.arg, n: { resistere: anc, avanzare: anc, eccedere: anc, passo: voce.passo || 1 } },
            'avanzare', typeof mis === 'number' && isFinite(mis) ? mis : null, { tier: 'Primario', ritmo: opts && opts.ritmo });
    }

    // Una voce del mazzo, istanziata sullo stato di adesso. null = non si può dare
    // (condizione falsa, nessun bersaglio, già compiuta).
    function istanzia(voce, ctx, ciclo, info, opts) {
        if (voce.quando && !voce.quando(ctx, info)) return null;
        let v = voce;
        if (v.tmpl === 'conquisteFede') {
            const ids = bersagliFede(v, ctx);
            if (!ids.length) return null;
            v = Object.assign({}, v, { arg: Object.assign({}, v.arg, { ids }) });
            const n = Math.min(v.n, ids.length);
            return compila(v, n, 0);
        }
        const n = sogliaDi(v, ctx, ciclo, opts);
        const t = O().TEMPLATES[v.tmpl];
        const tetto = t && t.tetto ? t.tetto(v.arg || {}) : Infinity;
        if (n > tetto) return null;
        const mis = misuraDi(v, ctx);
        if (typeof mis === 'number' && mis >= n) return null;     // mai già compiuta
        return compila(v, n, mis);
    }

    function compila(v, n, mis) {
        return {
            tipo: v.tipo, tmpl: v.tmpl, arg: v.arg || {}, soglia: n,
            titolo: v.titolo, descrizione: v.testo(n), check: v.check(n),
            base: typeof mis === 'number' && isFinite(mis) ? mis : null
        };
    }

    // ---------- la PREPARAZIONE delle spese grosse ----------
    // Regola dell'utente: una mira che chiede un Veliero, una flotta o una
    // Fortezza non si improvvisa nel ciclo stesso — legno, pietra e oro si
    // mettono da parte nel ciclo PRIMA (o la nave si vara già lì). Una mira
    // dichiara `prep`; il ciclo che la precede riceve un Terziario di
    // preparazione, e se la preparazione è fatta il ciclo dopo PREFERISCE
    // quella mira all'estrazione.
    // Il Terziario è il PIÙ FACILE dei tre (regola dell'utente, 2026-12-09): la
    // preparazione è un passo piccolo, non la scorta intera. Due strade, basta una:
    //  - collegare alla Capitale province della risorsa che servirà (Legno per le
    //    navi, Pietra per le Fortezze): rendono ogni turno e accorciano la strada
    //    — offerta solo se il regno POSSIEDE già abbastanza province di quella
    //    risorsa (bastano le strade, non una guerra);
    //  - mettere da parte 1.000 monete entro la fine del ciclo.
    const ORO_PREP = 1000;
    function prepara(res, nomeRes, opzExtra, apertura) {
        return {
            pronto: ctx => (opzExtra && opzExtra.fatto(ctx)) ||
                (ctx.connectedOfRes && ctx.connectedOfRes(res) >= 2) || ctx.monete >= ORO_PREP,
            voce: ctx => {
                const opz = [], frasi = [], checks = [];
                if (opzExtra) { opz.push(opzExtra.opz(ctx)); frasi.push(opzExtra.frase(ctx)); checks.push(opzExtra.check(ctx)); }
                const k = (ctx.connectedOfRes ? ctx.connectedOfRes(res) : 0) + 1;
                if (ctx.ownedOfRes && ctx.ownedOfRes(res) >= k) {
                    opz.push({ tmpl: 'collegateRisorsa', arg: { res }, soglia: k });
                    frasi.push(`collega alla Capitale ${k === 1 ? 'una provincia' : k + ' province'} di ${nomeRes}`);
                    checks.push(`province di ${nomeRes} collegate ≥ ${k}`);
                }
                opz.push({ tmpl: 'oro', arg: {}, soglia: ORO_PREP });
                frasi.push('chiudi il ciclo con 1.000 monete in cassa');
                checks.push('monete ≥ 1000');
                const testo = apertura + ': ' + frasi.join(', oppure ') + '.';
                return { tipo: 'economia', tmpl: 'unoDi', n: 1, arg: { opzioni: opz },
                    testo: () => testo.charAt(0).toUpperCase() + testo.slice(1), check: () => checks.join(', oppure ') };
            }
        };
    }
    const PREP = {
        veliero: Object.assign({ titolo: 'Il cantiere delle traversate' },
            prepara('legno', 'Legno', null, 'Prepara la traversata del secolo che viene')),
        flotta: Object.assign({ titolo: 'La flotta da sbarco' },
            prepara('legno', 'Legno', {
                fatto: ctx => ctx.shipCount() >= 2,
                opz: ctx => ({ tmpl: 'navi', arg: {}, soglia: ctx.shipCount() + 1 }),
                frase: () => 'vara una nave in più',
                check: ctx => `navi ≥ ${ctx.shipCount() + 1}`
            }, 'Prepara lo sbarco del secolo che viene')),
        fortezza: Object.assign({ titolo: 'Le pietre per la Fortezza' },
            prepara('pietra', 'Pietra', null, 'Prepara le difese del secolo che viene'))
    };
    // La preparazione che il PROSSIMO secolo del regno chiede (la prima mira con `prep`).
    function prepDelProssimo(name, ciclo, ctx, info) {
        const m = MAZZI[name];
        const dopo = m && m[ciclo + 1];
        if (!dopo) return null;
        const mira = (dopo.primari || []).find(v => v.prep && PREP[v.prep] && (!v.quando || v.quando(ctx, info)));
        return mira ? mira.prep : null;
    }

    // ---------- Secondario e Terziario generati (dal ciclo III) ----------
    // Il Secondario è GOVERNO e chiede più passi: un livello di Sicurezza,
    // Benessere o Popolarità due gradini sopra (o il massimo), strade, province
    // collegate, presidi. Mai una cosa che si fa in un turno.
    // ---------- LA DIFFICOLTÀ SEGUE I RISULTATI ----------
    // (recensione dell'utente, 2027-01-02: 10 punti su 10 al ciclo I e al II gli
    // obiettivi erano «N uomini in N province», una cosa da niente per un regno
    // che leva quegli uomini in due turni.) Dal ciclo II ogni soglia si misura su
    // due cose: com'è andato il ciclo prima e quanto il regno produce adesso.
    //   grado 0 = meno di 5 punti · 1 = 5-7 · 2 = 8-9 · 3 = 10 (tutti e tre)
    function gradoDi(esito) {
        if (!esito || typeof esito.punti !== 'number') return 1;
        const q = esito.punti / (esito.puntiMax || 10);
        return q >= 0.99 ? 3 : q >= 0.8 ? 2 : q >= 0.5 ? 1 : 0;
    }
    // Reclute per turno, stima (§5.1): una ogni tre province, più i centri.
    function recluteDi(ctx) {
        return Math.max(2, Math.floor(ctx.provCount() / 3) + ctx.cityCount() + (ctx.capitalId && ctx.capitalId() ? 1 : 0));
    }
    // Quante leve intere deve costare un presidio: il ciclo ne ha dieci.
    const LEVE = [2, 3.5, 5, 6];
    const TETTO_PRESIDIO = 20;      // uomini per provincia che si possono chiedere
    function mancanti(ctx, ids, soglia) {
        return ids.reduce((s, id) => s + Math.max(0, soglia - (ctx.owns(id) ? ctx.soldiersOn(id) : 0)), 0);
    }
    // Un presidio vale la fatica se gli uomini che mancano sono almeno `leve`
    // leve del regno: si alzano soglia e numero di province finché è così.
    function rincaraPresidio(v, ctx, leve) {
        const meta = recluteDi(ctx) * leve, a = v.arg || {};
        if (v.tmpl === 'guarnigioni' || v.tmpl === 'guarnigioniCostiere' || v.tmpl === 'regioneGuarnigioni') {
            if (!v.rifai) return v;
            const set = a.set && O().SETS[a.set];
            const mie = ctx.ownedIds().filter(id => v.tmpl === 'guarnigioni' ||
                (v.tmpl === 'guarnigioniCostiere' ? ctx.isCoastal(id) : set.has(id)))
                .sort((x, y) => ctx.soldiersOn(y) - ctx.soldiersOn(x));
            const nMax = Math.max(v.n, Math.ceil(mie.length * 0.6));
            let n = v.n, s = a.soglia;
            const costo = () => mancanti(ctx, mie.slice(0, n), s) + Math.max(0, n - mie.length) * s;
            for (let k = 0; costo() < meta && k < 60; k++) {
                if (n < nMax && (k % 2 || s >= TETTO_PRESIDIO)) n++;
                else if (s < TETTO_PRESIDIO) s++;
                else break;
            }
            return n === v.n && s === a.soglia ? v : v.rifai(n, s);
        }
        let ids = null;
        if (v.n > 0 && v.tmpl === 'province') ids = a.ids;
        else if (v.n > 0 && v.tmpl === 'provincia') ids = [a.id];
        else if (v.tmpl === 'guarnigioniConfine') ids = ctx.borderIds(false);
        if (!ids || !ids.length) return v;
        let n = v.n;
        while (n < TETTO_PRESIDIO && mancanti(ctx, ids, n) < meta) n++;
        return Object.assign({}, v, { n });
    }
    // Le province che il Primario chiede già di conquistare.
    function daConquistare(it, ctx) {
        const a = it.arg || {};
        if (it.tmpl === 'conquisteFede') return it.soglia;
        if (it.tmpl === 'regione' || it.tmpl === 'elenco') return Math.max(0, it.soglia - (it.base || 0));
        if (it.tmpl === 'provCount') return Math.max(0, it.soglia - ctx.provCount());
        if (it.tmpl === 'province') return a.ids.filter(id => !ctx.owns(id)).length;
        if (it.tmpl === 'provincia') return ctx.owns(a.id) ? 0 : 1;
        if (it.tmpl === 'tutti') return daConquistare(Object.assign({ soglia: it.soglia, base: it.base }, a.capo), ctx);
        return 0;
    }
    // Chi è cresciuto deve crescere ancora: se la mira chiede meno terre di
    // quante il regno può prenderne, le si aggiunge «…e arriva a N province».
    // Il passo è la crescita del ciclo scorso, fra 3 e 10 province.
    const PASSO = [0, 0.5, 0.75, 1];
    function esigiCrescita(it, ctx, grado, esito) {
        if (grado < 1 || it.tipo === 'navale' || it.tmpl === 'provCount') return it;
        const prese = esito && typeof esito.province === 'number' ? esito.province - (esito.provincePrec || 3) : 0;
        const passo = Math.max(2 + grado, Math.min(10, Math.round(prese * PASSO[grado])));
        if (daConquistare(it, ctx) >= passo) return it;
        const n = ctx.provCount() + passo;
        const altro = { tmpl: 'provCount', arg: {}, soglia: n };
        const capo = it.tmpl === 'tutti' ? it.arg.capo : { tmpl: it.tmpl, arg: it.arg };
        const altri = (it.tmpl === 'tutti' ? it.arg.altri : []).concat([altro]);
        return Object.assign({}, it, {
            tmpl: 'tutti', arg: { capo, altri, passi: true },
            descrizione: it.descrizione.replace(/\.$/, '') + `, e porta il regno a ${n} province.`,
            check: it.check + ` · province ≥ ${n}`
        });
    }
    // I Secondari scritti a mano (ciclo II) partono da dove il regno è arrivato.
    function rincaraSecondario(v, ctx, grado) {
        const cur = misuraDi(v, ctx) || 0;
        if (v.tmpl === 'guarnigioni') return rincaraPresidio(v, ctx, LEVE[grado] * 0.6);
        if (v.tmpl === 'strade') return Object.assign({}, v, { n: Math.max(v.n, cur + 3 + grado) });
        if (v.tmpl === 'collegate') return Object.assign({}, v, { n: Math.max(v.n, cur + 3 + grado) });
        if (v.tmpl === 'tipiCollegati') return Object.assign({}, v, { n: Math.min(5, Math.max(v.n, cur + 1)) });
        if (v.tmpl === 'sicurezza' || v.tmpl === 'benessere' || v.tmpl === 'popolarita') {
            return Object.assign({}, v, { n: Math.min(5, Math.max(v.n, cur + (grado >= 2 ? 2 : 1))) });
        }
        return v;
    }
    // Chi ha fatto l'en plein governa su due fronti: il Secondario ne chiede due.
    function unisci(a, b) {
        return Object.assign({}, a, {
            tmpl: 'tutti', arg: { capo: { tmpl: a.tmpl, arg: a.arg }, altri: [{ tmpl: b.tmpl, arg: b.arg, soglia: b.soglia }], passi: true },
            descrizione: a.descrizione.replace(/\.$/, '') + ', e ' + b.descrizione.charAt(0).toLowerCase() + b.descrizione.slice(1),
            check: a.check + ' · ' + b.check
        });
    }

    function secondarioGenerato(ctx, ciclo, r, grado, escluso) {
        const opz = [];
        const livello = (tmpl, nomeLiv) => {
            const cur = misuraDi({ tmpl, arg: {} }, ctx) || 0;
            if (cur >= 5) return;
            const k = Math.min(5, cur + 2);
            opz.push({ tipo: 'crescita', tmpl, arg: {}, n: k,
                testo: x => `Porta ${nomeLiv} del regno al livello ${x}.`, check: x => `${nomeLiv} ≥ ${x}` });
        };
        livello('sicurezza', 'la Sicurezza');
        livello('benessere', 'il Benessere');
        livello('popolarita', 'la Popolarità');
        const strade = misuraDi({ tmpl: 'strade', arg: {} }, ctx) || 0;
        opz.push(Object.assign(B.strade('', strade + 3 + Math.floor(ciclo / 2) + grado), {}));
        const coll = misuraDi({ tmpl: 'collegate', arg: {} }, ctx) || 0;
        opz.push(B.collegate('', coll + 3 + grado));
        const soglia = 3 + ciclo;
        const presidi = misuraDi({ tmpl: 'guarnigioni', arg: { soglia } }, ctx) || 0;
        opz.push(rincaraPresidio(B.guarnigioni('', presidi + 3, soglia), ctx, LEVE[grado] * 0.6));
        // La POLITICA DEL REGNO (§8-bis): pendere verso un ceto.
        const lato = r() < 0.5 ? 'nobili' : 'popolo';
        const pol = misuraDi({ tmpl: 'politica', arg: { lato } }, ctx);
        if (typeof pol === 'number' && pol < 2) opz.push(B.politica('', lato, Math.max(1, pol + 1)));
        // Gli SCAMBI con gli altri regni (§7): serve un Mercato.
        if (ctx.hasMercato()) opz.push(B.commerci('', 2 + Math.floor(ciclo / 3)));
        const buone = opz.filter(o => o.tmpl !== escluso);
        return buone[Math.floor(r() * buone.length)];
    }

    // Il Terziario è una SPESA alta ma alla portata: 4–7 turni delle entrate di
    // adesso, fattibile anche all'ultimo turno.
    const COSTO = { mercato: 600, citta: 800, fortezza: 1500, vascello: 1800, barca: 100 };
    // Il Terziario è il PIÙ FACILE dei tre (regola dell'utente): una spesa che
    // sta in ~4 turni di entrate, o un passo piccolo. Fortezze e Velieri non sono
    // Terziari: li prepara il ciclo prima (PREP) e li chiede il Primario.
    function terziarioGenerato(ctx, ciclo, r, grado) {
        const entrate = Math.max(100, ctx.entrate ? ctx.entrate() : 100);
        const hi = entrate * 4;
        const opz = [];
        const dentro = costo => costo <= hi;
        if (!ctx.hasMercato() && dentro(COSTO.mercato)) opz.push(B.mercato(''));
        if (dentro(COSTO.citta)) opz.push(B.citta('', ctx.cityCount() + 1));
        const migl = misuraDi({ tmpl: 'migliorie', arg: {} }, ctx) || 0;
        if (migl < 10) opz.push(B.migliorie('', Math.min(10, migl + (grado >= 2 ? 2 : 1))));
        opz.push(B.collegate('', ctx.connectedCount() + 2 + (grado >= 2 ? 1 : 0)));
        if (r() < 0.25) {
            const k = Math.round((ctx.monete + entrate * 3) / 100) * 100;
            opz.push(B.oro('', k));
        }
        return opz[Math.floor(r() * opz.length)];
    }

    // ---------- CHI ANTICIPA LA STORIA ----------
    // (regola dell'utente, 2027-01-02: «se l'Inghilterra conquista 4/5 regioni in
    // Europa prima del tempo, da una parte bisogna farle seguire la storia,
    // dall'altra non si può ignorare questa cosa: obiettivi inerenti ma molto
    // complessi, per frenare un'espansione non controllata e ante tempore».)
    // Il Primario resta quello del secolo; in più il regno deve GOVERNARE quel che
    // ha preso in anticipo, e non gli si chiede altra espansione.
    //
    // CASA: le terre che un regno può tenere in ogni secolo.
    const CASA = {
        'Regno di Inghilterra': ['BRITISH'],
        'Regno di Francia': ['FRANCIA', 'MED_FR', 'NORMANDY_FR'],
        'Impero di Spagna': ['IBERIA'],
        'Regno di Portogallo': ['IBERIA'],
        'Emirato dei Mori': ['MAGHREB', 'NORDAFRICA', 'ANDALUS', 'SAHEL'],
        'Sacro Romano Impero': ['GERMANIA', 'AUSTRIA_EST', 'RENO'],
        'Ducato di Polonia': ['POLONIA', 'BALTICO'],
        "Gran Ducato di Mosca": ['RUTENIA', 'RUS_NORD', 'EST_RUSSO'],
        'Ducato di Ungheria': ['PANNONIA', 'DALMAZIA_HU'],
        'Impero Bizantino': ['GREECE', 'ANATOLIA', 'BALCANI'],
        'Impero Persiano': ['MESOPOTAMIA', 'PERSIA_OVEST', 'ARABIA_INTERA', 'LEVANT', 'HOLY_LAND'],
        'Sultanato Selgiuchide': ['PERSIA', 'MESOPOTAMIA', 'CAUCASO', 'ANATOLIA'],
        'Regno di Bulgaria': ['BALCANI']
    };
    // I TEATRI, dal più preciso: [insieme, luogo, titolo del governo]. Una
    // provincia conta nel primo che la contiene.
    const TEATRI = [
        ['IRELAND', "d'Irlanda", 'I clan d’Irlanda'],
        ['BRITISH', 'delle isole britanniche', 'I baroni dell’isola'],
        ['MED_FR', 'della Francia del Sud', 'I conti del Mezzogiorno'],
        ['FRANCIA', 'di Francia', 'I grandi vassalli di Francia'],
        ['FIANDRE', 'delle Fiandre', 'I comuni delle Fiandre'],
        ['IBERIA', 'in Iberia', 'I fueros d’Iberia'],
        ['ITALIA_NORD', "dell'Italia del Nord", 'I comuni d’Italia'],
        ['ITALIA_SUD', "dell'Italia del Sud", 'I baroni del Mezzogiorno'],
        ['ISOLE_MED', 'delle isole del Mediterraneo', 'Le isole lontane'],
        ['AUSTRIA_EST', "d'Austria e Boemia", 'I signori di Boemia'],
        ['GERMANIA', 'di Germania', 'I principi tedeschi'],
        ['POLONIA', 'di Polonia', 'La szlachta'],
        ['PANNONIA', "d'Ungheria", 'I magnati d’Ungheria'],
        ['GREECE', 'di Grecia', 'Gli arconti di Grecia'],
        ['BALCANI', 'dei Balcani', 'I voivodi dei Balcani'],
        ['BALCANI_HU', 'dei Balcani occidentali', 'I signori di Bosnia e Croazia'],
        ['BALTICO_NORD', 'del Baltico del Nord', 'Le tribù del Baltico'],
        ['BALTICO', 'del Baltico', 'Le tribù prussiane'],
        ['RUTENIA', 'di Rutenia', 'I boiardi di Rutenia'],
        ['RUS_NORD', 'del Nord russo', 'I boiardi del Nord'],
        ['EST_RUSSO', "dell'Est russo", 'I khan del Volga'],
        ['NORVEGIA', 'di Norvegia', 'Gli jarl di Norvegia'],
        ['FINLANDIA', 'di Finlandia', 'Le foreste di Finlandia'],
        ['ANATOLIA', "d'Anatolia", 'I bey d’Anatolia'],
        ['HOLY_LAND', 'di Terrasanta', 'Gli emiri di Siria'],
        ['CAUCASO', 'del Caucaso', 'I principi del Caucaso'],
        ['MESOPOTAMIA', 'di Mesopotamia', 'Gli emiri di Mesopotamia'],
        ['PERSIA', 'di Persia', 'Gli atabeg di Persia'],
        ['PERSIA_EST', 'della Persia orientale', 'I signori del Khorasan'],
        ['ARABIA_INTERA', "d'Arabia", 'Le tribù d’Arabia'],
        ['EGYPT', "d'Egitto", 'I notabili d’Egitto'],
        ['MAGHREB', 'del Maghreb', 'Le tribù berbere'],
        ['SAHEL', 'del Sahel', 'I re del Sahel'],
        ['AFRICA', "d'Africa", 'I re d’Africa'],
        ['SIBERIA', 'della Siberia', 'I popoli della Siberia'],
        ['INDIE', 'delle Indie', 'I principi delle Indie'],
        ['CARAIBI', 'dei Caraibi', 'Le isole dei Caraibi'],
        ['AMERICA_CENTRO', "dell'America centrale", 'I popoli del Centro America'],
        ['AMERICA_SUD', 'del Sudamerica', 'I popoli delle Ande'],
        ['AMERICA', 'del Nord America', 'I popoli del Nord America']
    ];
    // Le province che i capitoli fino a `c` nominano: la storia le ha già chieste.
    // Un insieme intero vale tante province quante la mira ne chiede.
    function storiaFino(name, c) {
        const ids = new Set(), quote = [];
        const leggi = (tmpl, a, n) => {
            if (!a) return;
            if (tmpl === 'tutti') { leggi(a.capo.tmpl, a.capo.arg, n); (a.altri || []).forEach(x => leggi(x.tmpl, x.arg, x.soglia)); return; }
            (a.ids || []).forEach(id => ids.add(id));
            if (a.id) ids.add(a.id);
            const set = Array.isArray(a.set) ? new Set(a.set) : a.set && O().SETS[a.set];
            if (set && set.has) quote.push({ set, n: typeof n === 'number' ? n : 1 });
        };
        const m = MAZZI[name] || {};
        for (let k = 1; k <= c; k++) ((m[k] && m[k].primari) || []).forEach(v => leggi(v.tmpl, v.arg, v.n));
        return { ids, quote };
    }
    // { n, grado 0-3, teatro: { set, luogo, titolo, ids } | null, ids }.
    //   1 = da 3 province in anticipo · 2 = da 6 · 3 = da 10
    function anticipo(name, ctx, c) {
        const casa = (CASA[name] || []).map(k => O().SETS[k]).filter(Boolean);
        if (!casa.length) return { n: 0, grado: 0, teatro: null, ids: [] };
        const st = storiaFino(name, c);
        let fuori = ctx.ownedIds().filter(id => !st.ids.has(id) && !casa.some(s => s.has(id)));
        // Di ogni regione il secolo ne concede quante ne chiede, non una di più.
        const concesse = new Set();
        st.quote.forEach(q => fuori.filter(id => q.set.has(id)).slice(0, q.n).forEach(id => concesse.add(id)));
        fuori = fuori.filter(id => !concesse.has(id));
        const n = fuori.length, per = {};
        fuori.forEach(id => {
            const t = TEATRI.find(x => O().SETS[x[0]] && O().SETS[x[0]].has(id));
            if (t) (per[t[0]] = per[t[0]] || { set: t[0], luogo: t[1], titolo: t[2], ids: [] }).ids.push(id);
        });
        const teatro = Object.values(per).sort((a, b) => b.ids.length - a.ids.length)[0] || null;
        return { n, grado: n >= 10 ? 3 : n >= 6 ? 2 : n >= 3 ? 1 : 0, teatro: teatro && teatro.ids.length >= 2 ? teatro : null, ids: fuori };
    }
    // Aggiunge a un obiettivo altre condizioni, tutte da avere insieme.
    function aggiungi(it, voci, coda) {
        const capo = it.tmpl === 'tutti' ? it.arg.capo : { tmpl: it.tmpl, arg: it.arg };
        const altri = (it.tmpl === 'tutti' ? it.arg.altri : []).concat(voci.map(v => ({ tmpl: v.tmpl, arg: v.arg || {}, soglia: v.n })));
        return Object.assign({}, it, {
            tmpl: 'tutti', arg: { capo, altri, passi: true },
            descrizione: it.descrizione.replace(/\.$/, '') + '. ' + coda,
            check: [it.check].concat(voci.map(v => v.check(v.n))).join(' · ')
        });
    }
    const minuscola = s => s.charAt(0).toLowerCase() + s.slice(1).replace(/\.$/, '');
    // IL PESO DELLE CONQUISTE, sul Primario: presidiare le terre prese in
    // anticipo e fondarvi una Città; dal grado 2 anche un popolo contento, al 3 due Città.
    function pesoConquiste(it, ctx, ant, ciclo, grado) {
        const t = ant.teatro, voci = [];
        const base = Math.min(8, 3 + ciclo), leve = 1.5 + ant.grado * 0.75;
        // Se il secolo chiede già un presidio, questo costa la metà.
        const quota = it.tipo === 'difesa' ? leve / 2 : leve;
        // Nel teatro si presidia tutto quel che si tiene, non solo l'eccesso.
        const k = Math.min(6, t ? ctx.ownedIds().filter(id => O().SETS[t.set].has(id)).length : ant.ids.length);
        voci.push(rincaraPresidio(t ? B.regioneArmata('', t.set, k, base, t.luogo)
            : B.guarnigioni('', Math.min(ctx.provCount(), presidiate(ctx, base) + k), base), ctx, quota));
        if (t) {
            const c = ctx.cityIds().filter(id => O().SETS[t.set].has(id)).length + (ant.grado >= 3 ? 2 : 1);
            if (c <= O().SETS[t.set].size) voci.push({ tmpl: 'cittaRegioneCount', arg: { set: t.set }, n: c,
                testo: x => x === 1 ? `Fonda una Città fra le province ${t.luogo}.` : `Abbi ${x} Città fra le province ${t.luogo}.`,
                check: x => `Città ${t.luogo} ≥ ${x}` });
        }
        if (ant.grado >= 2) voci.push(B.popolarita('', Math.min(5, Math.max(4, (misuraDi({ tmpl: 'popolarita', arg: {} }, ctx) || 0)))));
        return aggiungi(it, voci, `Hai ${ant.n} province che la storia non ti dava ancora, e vanno governate: ` +
            elencoFrasi(voci.map(v => minuscola(v.testo(v.n)))) + '.');
    }
    function presidiate(ctx, soglia) { return ctx.ownedIds().filter(id => ctx.soldiersOn(id) >= soglia).length; }
    function elencoFrasi(a) { return a.length > 1 ? a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1] : a[0]; }
    // Il Secondario di chi ha corso troppo: legare le terre nuove alla Capitale e
    // tenere quieto il regno, due cose insieme (tre al grado massimo).
    function governoConquiste(ctx, ant, grado) {
        const liv = k => misuraDi({ tmpl: k, arg: {} }, ctx) || 0;
        const libere = Math.max(0, ctx.provCount() - ctx.connectedCount());
        // (la Popolarità, dal grado 2, la chiede già il Primario)
        const voci = [B.collegate('', ctx.connectedCount() + Math.max(2, Math.min(3 + ant.grado * 2, libere)))];
        const scelte = ['sicurezza', 'benessere'].concat(ant.grado < 2 ? ['popolarita'] : []).filter(k => liv(k) < 5).sort((a, b) => liv(a) - liv(b));
        scelte.slice(0, ant.grado >= 3 ? 2 : 1).forEach(k => voci.push(B[k]('', Math.min(5, Math.max(3, liv(k) + (grado >= 2 ? 2 : 1))))));
        const capo = voci[0];
        const it = compila(Object.assign({}, capo, { tipo: 'crescita', titolo: ant.teatro ? ant.teatro.titolo : 'Il peso delle conquiste' }),
            capo.n, misuraDi(capo, ctx));
        if (voci.length < 2) return it;
        const resto = voci.slice(1), out = aggiungi(it, resto, '');
        out.descrizione = it.descrizione.replace(/\.$/, '') + ', e ' + elencoFrasi(resto.map(v => minuscola(v.testo(v.n)))) + '.';
        return out;
    }

    // ---------- l'assegnazione del ciclo ----------
    const TIERS = [{ tier: 'Primario', punti: 5 }, { tier: 'Secondario', punti: 3 }, { tier: 'Terziario', punti: 2 }];

    function generate(name, ctx, opts) {
        opts = opts || {};
        if (!ctx) return null;
        const ciclo = Math.max(1, opts.ciclo | 0 || 1);
        const trovato = capitoloDi(name, ciclo);
        if (!trovato) return null;
        const cap = trovato.cap;
        const seme = (opts.solo && opts.solo.seme) || 1;
        const r = rng(hash(seme + '|' + name + '|' + ciclo));
        // Dal ciclo II tutto si misura sui risultati del ciclo prima (gradoDi).
        const scala = ciclo >= 2, tettoGrado = opts.solo && opts.solo.livello === 'difficile' ? 3 : 2;   // al Normale niente doppio Secondario
        const grado = scala ? Math.min(tettoGrado, gradoDi(opts.esito)) : 0;
        const info = { ciclo, eventi: opts.eventi || [], turno: opts.turno | 0 };

        // 1. PRIMARIO: l'obbligatoria vince; se no una mira a caso fra quelle che si possono dare.
        const mire = shuffle(cap.primari || [], r);
        const forzata = mire.find(m => m.obbligatoria && m.obbligatoria(ctx, info));
        // Se il regno si è preparato (Veliero, legno e oro, pietra…), la mira
        // che quella preparazione serve passa davanti all'estrazione.
        const preparata = !forzata && mire.find(m => m.prep && PREP[m.prep] && PREP[m.prep].pronto(ctx));
        const prima = forzata || preparata;
        const ordine = prima ? [prima].concat(mire.filter(m => m !== prima)) : mire;
        let primario = null;
        // Un capitolo scritto a mano (secondari e terziari elencati) ha soglie fisse
        // anche per le mire: vale per i cicli I–II e per i primi due dei regni nati dopo.
        const aMano = !!(cap.secondari || cap.terziari);
        for (const m0 of ordine) {
            const m = scala && !m0.fisso ? rincaraPresidio(m0, ctx, LEVE[grado]) : m0;
            primario = istanzia(aMano ? Object.assign({}, m, { fisso: true }) : m, ctx, ciclo, info, opts);
            if (primario) break;
        }
        if (!primario) {
            // Riserva: espandersi di 3 province (tutte le mire sono già compiute o impossibili).
            const k = ctx.provCount() + 3 + grado * 2;
            primario = compila({ tipo: 'espansione', titolo: 'Allargare il regno', tmpl: 'provCount', arg: {},
                testo: x => `Possiedi ${x} province.`, check: x => `province ≥ ${x}` }, k, ctx.provCount());
        }

        // Chi ha corso avanti alla storia governa quel che ha preso; gli altri crescono.
        const ant = scala ? anticipo(name, ctx, trovato.c) : { grado: 0 };
        if (ant.grado) {
            // Mire del secolo tutte compiute: niente «allargare il regno», il
            // Primario è tenere insieme le conquiste.
            if (primario.tmpl === 'provCount') {
                const n = Math.min(ctx.provCount(), presidiate(ctx, 3 + ciclo) + 4);
                const v = rincaraPresidio(B.guarnigioni('Tenere l’impero', n, 3 + ciclo), ctx, LEVE[grado]);
                primario = compila(v, v.n, misuraDi(v, ctx));
            }
            primario = pesoConquiste(primario, ctx, ant, ciclo, grado);
        } else if (scala) primario = esigiCrescita(primario, ctx, grado, opts.esito);

        // 2–3. SECONDARIO e TERZIARIO: a mano ai cicli I–II, generati dal III.
        let secondario = ant.grado ? governoConquiste(ctx, ant, grado) : null, terziario = null;
        if (cap.secondari || cap.terziari) {
            if (!secondario) for (const v of shuffle(cap.secondari || [], r)) { secondario = istanzia(Object.assign({}, scala ? rincaraSecondario(v, ctx, grado) : v, { fisso: true }), ctx, ciclo, info, opts); if (secondario) break; }
            for (const v0 of shuffle(cap.terziari || [], r)) {
                // Il tesoro resta una spesa da ~4 turni di entrate (il Terziario è il
                // più facile), ma di entrate VERE: 1000 monete non sono niente per chi
                // ne incassa 600 a turno.
                const v = scala && v0.tmpl === 'oro' ? Object.assign({}, v0, { n: Math.max(v0.n,
                    Math.round((ctx.monete * 0.5 + (ctx.entrate ? ctx.entrate() : 100) * 4) / 100) * 100) }) : v0;
                terziario = istanzia(Object.assign({}, v, { fisso: true }), ctx, ciclo, info, opts); if (terziario) break; }
        }
        const titoli = shuffle(cap.titoli || [], r);
        // Il secolo dopo chiede una spesa grossa: il Terziario la prepara.
        const prep = ciclo >= 2 ? prepDelProssimo(name, ciclo, ctx, info) : null;
        if (prep && !PREP[prep].pronto(ctx)) {
            const v = PREP[prep].voce(ctx);
            v.titolo = PREP[prep].titolo;
            terziario = compila(v, 1, 0);
        }
        if (!secondario) {
            const v = secondarioGenerato(ctx, ciclo, r, grado);
            v.titolo = titoli[0] || 'Il buon governo';
            secondario = compila(v, v.n, misuraDi(v, ctx));
        }
        if (grado === 3 && !ant.grado) {
            // In coppia solo governo e uomini: niente decreti né scambi, che
            // dipendono da altri.
            let b = null;
            for (let k = 0; k < 8 && !b; k++) {
                const v = secondarioGenerato(ctx, ciclo, r, 0, secondario.tmpl);
                if (v && v.tmpl !== 'politica' && v.tmpl !== 'rottaCommerciale') b = compila(v, v.n, misuraDi(v, ctx));
            }
            if (b && secondario.tmpl !== 'tutti') secondario = unisci(secondario, b);
        }
        if (!terziario) {
            const v = terziarioGenerato(ctx, ciclo, r, grado);
            v.titolo = titoli[1] || 'Il tesoro del regno';
            terziario = compila(v, v.n, misuraDi(v, ctx));
        }

        const items = [primario, secondario, terziario].map((it, i) => Object.assign({
            id: 'solo-' + ciclo + '-' + (i + 1), tier: TIERS[i].tier, punti: TIERS[i].punti
        }, it));
        const anno = 1000 + (trovato.c - 1) * 100;
        return {
            ciclo, capitolo: opts.capitolo | 0 || ciclo,
            intensita: opts.intensita || 'avanzare',
            epoca: anno + '-' + (anno + 99), tema: cap.tema,
            generatoAl: opts.turno | 0 || 0, solo: true, grado, anticipo: ant.grado || 0, items
        };
    }

    const api = { MAZZI, B, SE, PREP, NOMI, has, generate, capitoloDi, bersagliFede, prepDelProssimo, anticipo, CASA, TEATRI };
    root.ObiettiviSolo = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
