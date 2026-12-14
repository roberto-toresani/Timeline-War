// Cruscotto del regno: funzioni PURE che traducono uno "snapshot" di province in
// numeri da mostrare (province, truppe, entrate, rinforzi, resa risorse).
// Nessun DOM qui dentro: chi chiama (player-board.js) legge la mappa e passa i dati.
// Testabile da riga di comando come battle.js.
//
// Snapshot atteso:
//   provinces: [{ id, resource: 'grano'|null, pieces: [{type, count}] }]
//   tax:       'leggera' | 'normale' | 'dura'
//
// Riferimento regole: docs/GAME_DESIGN.md §5 (truppe), §7 (monete), §8 (popolarità).

(function (root) {
    'use strict';

    // Monete incassate da OGNI città per turno (§7). La Capitale conta come città.
    const TAX_INCOME = { leggera: 50, normale: 100, dura: 150 };

    // Effetti per livello di Popolarità (§8). La Popolarità NON dà più prestigio
    // (regola dell'utente 2026-09-21): il §10 attinge da altre fonti — obiettivi,
    // Capitale nemica presa, alleanza rotta.
    const POP_EFFECT = {
        1: { soldati: -2, risorse: -2 },
        2: { soldati: -1, risorse: -1 },
        3: { soldati: 0, risorse: 0 },
        4: { soldati: 1, risorse: 1 },
        5: { soldati: 2, risorse: 2 }
    };

    // Arrotondamento del regolamento (§8): per difetto, salvo parte decimale > 0,8.
    // 2,83 → 3 · 2,5 → 2 · 4,8 → 4 · 3,9 → 4.
    function roundRule(x) {
        const f = Math.floor(x);
        return (x - f > 0.8) ? f + 1 : f;
    }

    // POLITICA DEL REGNO (js/politics.js): la Popolarità decide QUANTO, la
    // politica COME si divide fra reclute e raccolto. Senza il modulo, o in
    // Equilibrio, resta la tabella di sempre — così ogni chiamante che non sa
    // nulla di politica continua a funzionare.
    //
    // `base` serve al traboccamento (Politics.spill): quel che un canale non
    // può pagare lo paga l'altro. Chi ce l'ha lo passa, chi no ottiene i numeri
    // nominali, che per la UI di sola lettura bastano.
    function popEffect(level, grado, base) {
        if (grado && root.Politics) {
            const e = root.Politics.effect(level, grado, base);
            return { soldati: e.militare, risorse: e.produzione };
        }
        return POP_EFFECT[level] || { soldati: 0, risorse: 0 };
    }

    // Somma di tutte le pedine del regno, per tipo.
    function countUnits(provinces) {
        const t = {};
        (provinces || []).forEach(p => {
            (p.pieces || []).forEach(e => {
                t[e.type] = (t[e.type] || 0) + e.count;
            });
        });
        return {
            soldato: t.soldato || 0,
            generale: t.generale || 0,
            barca: t.barca || 0,
            vascello: t.vascello || 0,
            capitale: t.capitale || 0,
            citta: t.citta || 0,
            fortezza: t.fortezza || 0,
            mercato: t.mercato || 0
        };
    }

    // Entrate per turno: solo le Città pagano le tasse, e la Capitale conta come Città (§7).
    function income(units, tax) {
        const rate = TAX_INCOME[tax] || TAX_INCOME.normale;
        const payingCities = units.citta + units.capitale;
        return { total: payingCities * rate, cities: payingCities, rate };
    }

    // Entrate attese dalle rotte commerciali (§7): a ogni giro ogni rotta porta
    // +bonus monete a testa e sposta le merci concordate (`da` = chi le manda).
    // Ritorna { rotte, monete, risorse: {tipo: saldo netto} }.
    function routeIncome(player, bonus) {
        const rotte = Array.isArray(player && player.rotteCommerciali) ? player.rotteCommerciali : [];
        const risorse = {};
        rotte.forEach(r => (r.risorse || []).forEach(x => {
            const segno = String(x.da) === String(player.id) ? -1 : 1;
            risorse[x.tipo] = (risorse[x.tipo] || 0) + segno * (x.n || 0);
        }));
        return { rotte: rotte.length, monete: rotte.length * (bonus || 0), risorse };
    }

    // Reclute a inizio turno (§5.1). La Fortezza dà +1 lì e +1 in ogni tua
    // provincia confinante (fortressYield).
    // La CAPITALE conta come Città anche qui: §6 dice che "conta come una Città a
    // tutti gli effetti ... +1 soldato/turno". Il §5.1 nomina solo le Città, ma è
    // un'abbreviazione — confermato dall'utente.
    //
    // Le reclute nascono in DUE mucchi diversi, e la differenza è una regola, non
    // una comodità di UI (confermata dall'utente):
    //  - LIBERE: quelle del territorio (1 ogni 3 province) e il modificatore di
    //    Popolarità. Il giocatore le distribuisce come vuole fra le sue province,
    //    e finché è il suo turno può anche ritirarle e rimetterle altrove.
    //  - VINCOLATE: quelle prodotte da un edificio (Capitale +1, Città +1,
    //    Fortezza max 5: +1 lì e +1 a 4 confinanti). Nascono nella provincia indicata e lì devono restare.
    // Il modificatore di Popolarità morde solo il mucchio libero (che non scende
    // sotto zero): non può cancellare la guarnigione di una Fortezza.
    // FORTEZZA (regola dell'utente 2026-11-27, ritoccata 2026-12-14):
    // ogni Fortezza produce AL MASSIMO FORTEZZA_MAX (5) soldati IN TUTTO:
    // +1 nella sua provincia e +1 in fino a 4 province del regno che le
    // confinano via terra, scegliendo le PIÙ SGUARNITE (meno fanti; a pari
    // merito, ordine stabile per id). Due Fortezze vicine sommano, ognuna
    // sceglie le sue. Serve lo snapshot con `vicini` (id dei confinanti via
    // terra); senza, conta solo la provincia della Fortezza.
    // Ritorna { total, perProvincia: {id: n} }.
    const FORTEZZA_MAX = 5;
    function fortressYield(provinces) {
        const list = provinces || [];
        const byId = new Map(list.map(p => [p.id, p]));
        const garrison = p => {
            let n = 0;
            (p.pieces || []).forEach(e => { if (e.type === 'soldato') n += e.count; });
            return n;
        };
        const perProvincia = {};
        let total = 0;
        const add = (id, n) => { perProvincia[id] = (perProvincia[id] || 0) + n; total += n; };
        list.forEach(p => {
            const forts = countUnits([p]).fortezza;
            if (!forts) return;
            add(p.id, forts);
            const vicini = [...new Set(p.vicini || [])]
                .filter(v => v !== p.id && byId.has(v))
                .map(v => ({ id: v, g: garrison(byId.get(v)) }))
                .sort((a, b) => (a.g - b.g) || String(a.id).localeCompare(String(b.id)))
                .slice(0, FORTEZZA_MAX - 1);   // 1 è già andato alla Fortezza
            vicini.forEach(v => add(v.id, forts));
        });
        return { total, perProvincia };
    }

    // `fortYield` (facoltativo) = reclute delle Fortezze già contate con
    // fortressYield; omesso, 1 per Fortezza (senza conoscere i confinanti).
    function reinforcements(provinceCount, units, popularity, grado, baseRisorse, fortYield) {
        const cities = units.citta + units.capitale;
        const fromProvinces = Math.floor(provinceCount / 3);

        // SENZA CAPITALE RESTANO SOLO GLI UOMINI DELLE PROVINCE (regola
        // dell'utente): la terra continua a dare la sua leva, ma i rinforzi di
        // Città e Fortezza nascono da un seggio che non c'è più, e senza
        // Capitale non c'è nemmeno una Popolarità da sommare. Sta QUI e non
        // solo in turnProduction perché questa è la formula che la plancia
        // mostra nel cruscotto: se divergessero, il giocatore vedrebbe promessi
        // dei rinforzi che poi non arrivano.
        if (!units.capitale) {
            return {
                total: fromProvinces, libere: fromProvinces, vincolate: 0,
                breakdown: [
                    { label: provinceCount + ' province ÷ 3', value: fromProvinces, vincolata: false },
                    { label: 'senza Capitale: nient\'altro', value: 0, vincolata: false }
                ]
            };
        }
        const fromCities = cities;
        const fromForts = (fortYield != null) ? fortYield : units.fortezza;
        // Il traboccamento guarda i DUE canali, quindi serve anche il raccolto
        // di base: chi lo conosce (turnProduction) lo passa.
        const base = { militare: fromProvinces, produzione: baseRisorse || 0 };
        const fromPop = popularity ? popEffect(popularity, grado, base).soldati : 0;
        const breakdown = [
            { label: provinceCount + ' province ÷ 3', value: fromProvinces, vincolata: false }
        ];
        if (popularity) {
            const g = grado && root.Politics ? root.Politics.grade(grado) : null;
            breakdown.push({
                label: 'Popolarità ' + popularity + (g && g.v ? ' · ' + g.label : ''),
                value: fromPop, vincolata: false
            });
        }
        breakdown.push(
            { label: cities + ' città (Capitale inclusa)', value: fromCities, vincolata: true },
            { label: units.fortezza + (units.fortezza === 1 ? ' fortezza' : ' fortezze') + ' (max 5: +1 lì e +1 a 4 confinanti più sguarnite)', value: fromForts, vincolata: true }
        );
        const libere = Math.max(0, fromProvinces + fromPop);
        const vincolate = fromCities + fromForts;
        return { total: libere + vincolate, libere, vincolate, breakdown };
    }

    // Come `reinforcements`, ma dice anche DOVE vanno le vincolate: serve al motore
    // per riempire il serbatoio di inizio turno e alla plancia per mostrarlo.
    // Ritorna in più `perProvincia = { idProvincia: n }`.
    function reinforcementPlan(provinces, popularity, grado, baseRisorse) {
        const list = provinces || [];
        const fy = fortressYield(list);
        const plan = reinforcements(list.length, countUnits(list), popularity, grado, baseRisorse, fy.total);
        const perProvincia = {};
        list.forEach(p => {
            const u = countUnits([p]);
            const n = u.capitale + u.citta + (fy.perProvincia[p.id] || 0);
            if (n > 0) perProvincia[p.id] = n;
        });
        return Object.assign({}, plan, { perProvincia });
    }

    // Resa risorse per turno: 1 unità per provincia (§4). La connettività alla Capitale
    // non è ancora tracciata, quindi qui contiamo le province POSSEDUTE — il numero è un
    // massimo teorico finché non arriveranno strade e collegamenti.
    function resourceYield(provinces, keys) {
        const out = {};
        (keys || []).forEach(k => { out[k] = 0; });
        (provinces || []).forEach(p => {
            if (p.resource && out[p.resource] !== undefined) out[p.resource] += 1;
        });
        return out;
    }

    // Quanti tipi DIVERSI di risorsa possiede il regno (è il sotto-fattore
    // "diversità" del Benessere, §8).
    function resourceVariety(provinces) {
        const seen = {};
        (provinces || []).forEach(p => { if (p.resource) seen[p.resource] = true; });
        return Object.keys(seen).length;
    }

    const api = {
        TAX_INCOME, POP_EFFECT,
        roundRule, popEffect, countUnits, income, routeIncome, fortressYield, reinforcements, reinforcementPlan,
        resourceYield, resourceVariety
    };

    root.KingdomStats = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;

})(typeof window !== 'undefined' ? window : globalThis);
