// ============================================================
// ROTTE COMMERCIALI NAVALI (docs/regole/MERCATI_COMMERCI.md) — il mercato di
// rotta. Funzioni PURE, senza DOM: tracciati, percorsi fra due Mercati, prezzo
// di rotta, pagamento in merce, dazi. Chi muta lo stato è game-actions.js.
//
// Una rotta è un ALBERO: approdi, snodi (gli stretti, ognuno con due sponde) e
// bivi in mare aperto (`~`, solo geometria). Fra due Mercati il percorso è uno
// solo, quindi non c'è niente da scegliere: dazi e visione escono da lì.
// ============================================================
(function (root) {
    'use strict';

    const PREZZI = { abbondante: 100, normale: 150, rara: 200 };
    const DURATA = 3;            // turni di vita di lotti e ordini
    const MEMORIA = 3;           // turni di acquisti che contano come domanda
    const VISIONE = 3;           // turni di visione dopo uno scambio (come la spia)
    const MAX_VOCI = 3;          // lotti + ordini aperti per emporio
    // EMPORIO COMMERCIALE (utente 2026-12-26): una provincia della rotta con un
    // Mercato, senza bisogno di navi; oppure con la Capitale e una nave in porto
    // (Mercato e insediamenti non convivono). PRESIDIO: chi può reggere i dazi
    // di uno snodo, su almeno una delle due sponde.
    const STRUTTURE = ['mercato', 'capitale'];
    const PRESIDIO = ['citta', 'capitale'];
    const MAX_UNITA = 20;        // tetto di unità per voce
    const MAX_ACCETTA = 2;       // risorse accettate in cambio di un lotto
    const CONTATTO = 3;          // scambi (uno a turno) per entrare in contatto
    const DAZI = [0, 50, 100];   // Libero, Moderato, Pesante

    const SNODI = {
        oresund:    { nome: 'Øresund', sponde: ['Zealand', 'Scania'] },
        gibilterra: { nome: 'Gibilterra', sponde: ['Andalusia', 'Al_Rif'] },
        messina:    { nome: 'Messina', sponde: ['Sicily', 'Calabria'] },
        bosforo:    { nome: 'Bosforo', sponde: ['Eastern_Thrace', 'Hudavendigar'] },
        bab:        { nome: 'Bab el-Mandeb', sponde: ['Eritrea', 'Yemen'] },
        hormuz:     { nome: 'Hormuz', sponde: ['Oman', 'Laristan'] },
        malacca:    { nome: 'Stretto di Malacca', sponde: ['North_Sumatra', 'Malaya'] }
    };

    // `rami`: catene di fermate. `#x` = snodo, `~x` = bivio in mare, il resto approdi.
    // `linee`: il disegno sulla mappa (coordinate SVG), da src/_diag-rotte.html.
    const ROTTE = {
        boreale: {
            nome: 'Tratta Boreale', colore: '#1f4e8c',
            rami: [['Uusimaa', 'East_Prussia', 'Mecklenburg', '#oresund', 'Western_Norway', 'Holland', 'East_Anglia']],
            linee: [
                '669.8,78.8 668.5,81.8 667.6,87.8 665.5,93.8 665.4,101.4 656.3,101.5 650.3,104 644.3,104.5 641.3,105.7 642.4,102.7 641.9,99.8 639.7,96.8 635.3,92.5 633.8,91.6 630.8,90.9 627.8,91.5 623.3,93.4 621.8,93.4 620.3,92.9 617.5,90.7 616.6,89.3 615.5,86.4 613.5,89.3 612.8,92.3 612.8,107.3 613.4,113 613.2,113.9 612.4,114.5 606.8,116.3'
            ]
        },
        levante: {
            nome: 'Rotta del Levante', colore: '#b3261e',
            rami: [
                ['East_Anglia', 'Holland', 'Brittany', 'Beira', '#gibilterra', 'Catalonia', '#messina', '~ionio'],
                ['~ionio', 'Albania', 'Venetia'],
                ['~ionio', 'Crete', 'Lower_Egypt'],
                ['Crete', '#bosforo', 'Crimea']
            ],
            linee: [
                '606.8,116.3 612.6,114.8 610,115.6 608.9,116.5 605,122.2 602.2,124.4 599.3,125.2 594.8,125.5 585.8,129.1 584.5,130 583.6,131.3 582.9,135 582.3,135.8 576.8,140.3 567.8,149.3 565.6,152.3 565,153.8 565,156.7 567.6,161.8 567.2,163 564.1,167.3 563.3,170.3 563.3,173.3 564.1,176.3 567.8,180.7 570.8,182.9 573.8,183.7 591.8,183.7 594.8,182.9 597.8,180.7 603.2,174.8 606,170.3 607,166.3 607.6,165.9 611.3,167.9 617.3,169.6 623.3,173.9 626.3,174.7 632.3,174.5 639.8,170.5 644.3,170.3 647.3,171.1 648.8,172 656.3,178.4 663.8,180.1 671.3,186 675.8,187.7 681.8,189.1 686.3,191.9 687.8,192.5 692.3,192.8 695.3,193.6 698.3,195.8 701.3,198.8',
                '663.8,179.3 663.7,167.3 662.9,164.8 659.2,161.5 654.8,159 651.8,156.7 645.8,150.8 642.8,146.3',
                '681.8,188.3 680.8,185.3 681.1,183.8 684.1,177.8 685,171.8 685.6,170.3 687.8,167.8 695.3,164 702.7,156.8 704.9,153.8 706,149.3 707.3,146.3'
            ]
        },
        spezie: {
            nome: 'Via delle Spezie', colore: '#b86a00',
            rami: [
                ['Upper_Egypt', '#bab', '~aden', 'Gujarat', 'Travancore', 'Pegu'],
                ['~aden', 'Kenya'],
                ['~aden', '#hormuz', 'Basra']
            ],
            linee: [
                '719.3,227.3 722.2,229 725,231.8 726.5,234.8 727,237.8 728,240.7 732.1,245.5 735,251.3 742.3,261.8 744.8,264.7 747.8,267.5 750.8,268.9 761.3,267.5 776.3,264.8 813.8,264.5 815.3,263.9 818.3,261.7 838.9,240.9 838,245.3 837.8,248.3 837.8,261.8 838.6,264.8 840.8,267.8 845.3,272.2 850.8,276.4 851.4,277.4 852.1,281.3 855.8,285.8 861.8,291.5 863.3,292.4 866.3,293.2 873.8,293 875.2,292.4 878,290.2 879.5,287.3 880,281.3 881.5,278.3 908.2,251.3 910.4,248.3 911.3,245.3',
                '771.8,266.3 775.4,270.8 776.2,273.8 776.2,287.3 775.4,290.3 774.5,291.8 761.3,305.2 755.3,310 747.8,317 746.3,317.9 743.3,318.7 740.3,318.5 737.3,317.3',
                '839.3,239.3 836.3,242 833.3,243.5 822.8,243.7 819.8,242.9 816.8,240.7 806.3,230.5 798.8,226.5 792.8,224.9 788,220.6 786.7,220 783.8,219.8 777.8,220.8 776.3,220.6 773.3,219.2 770.8,216.7 767.2,212.3 761.3,206.3'
            ]
        },
        seta: {
            nome: 'Seta Orientale', colore: '#6f2c91',
            rami: [['Bombay', '#malacca', 'Mekong', 'Guangdong', 'Fujian', 'Kansai']],
            linee: [
                '842.3,251.3 840.1,254.3 839.3,257.3 839.3,269.3 840.1,272.3 842.3,275.3 845.3,278.3 858.8,291.7 861.8,293.9 863.3,294.5 866.3,294.7 899.3,294.5 902.3,293 908.3,287.3 911.3,285.1 914.3,284.3 921.8,284.3 924.7,285.1 927.5,287.3 932.5,294.8 938.3,300.5 944.3,303.7 945.8,304.2 947.3,304.2 950.2,302.2 952.4,299.3 953.5,294.8 955,291.8 966.7,279.8 968.9,276.8 969.7,273.8 969.7,270.8 968.3,264.8 971,258.8 971.5,255.8 973.5,251.3 974.2,248.3 974,242.3 972.8,239.3 977.3,240.7 984.8,240.7 987.8,239.9 990.7,237.7 994.7,233.3 996.7,230.3 999.5,224.5 1000.4,223.3 1002.8,221.6 1005.8,220.3 1010.3,218.8 1013.3,218.3 1028.3,218.2 1031.3,217.4 1034.3,215.2 1050.7,198.8 1052.9,195.8 1053.8,192.8'
            ]
        }
    };

    // ---------- grafo ----------
    const grafi = {};
    function grafo(id) {
        if (grafi[id]) return grafi[id];
        const r = ROTTE[id];
        if (!r) return null;
        const vicini = new Map(), dove = new Map();   // dove: provincia → vertice
        const lega = (a, b) => {
            if (!vicini.has(a)) vicini.set(a, []);
            if (!vicini.has(b)) vicini.set(b, []);
            vicini.get(a).push(b); vicini.get(b).push(a);
        };
        r.rami.forEach(ramo => ramo.forEach((v, i) => {
            if (i) lega(ramo[i - 1], v);
            if (v[0] === '#') SNODI[v.slice(1)].sponde.forEach(p => dove.set(p, v));
            else if (v[0] !== '~') dove.set(v, v);
        }));
        return (grafi[id] = { vicini, dove });
    }

    function provincesOf(id) { const g = grafo(id); return g ? [...g.dove.keys()] : []; }
    function straitsOf(id) {
        const g = grafo(id);
        return g ? [...g.vicini.keys()].filter(v => v[0] === '#').map(v => v.slice(1)) : [];
    }
    function routesAt(prov) { return Object.keys(ROTTE).filter(id => grafo(id).dove.has(prov)); }

    // Dal Mercato `da` al Mercato `a`: { snodi, prov }.
    //  snodi = gli stretti ATTRAVERSATI: un Mercato su una sponda sta nello
    //          snodo, quindi da lì si parte dalle due parti senza passarlo.
    //  prov  = approdi e sponde lungo il percorso, estremi compresi (la visione).
    function path(id, da, a) {
        const g = grafo(id);
        if (!g || !g.dove.has(da) || !g.dove.has(a)) return null;
        const V0 = g.dove.get(da), V1 = g.dove.get(a);
        const prima = new Map([[V0, null]]), coda = [V0];
        while (coda.length && !prima.has(V1)) {
            const v = coda.shift();
            g.vicini.get(v).forEach(w => { if (!prima.has(w)) { prima.set(w, v); coda.push(w); } });
        }
        if (!prima.has(V1)) return null;
        const vertici = [];
        for (let v = V1; v !== null; v = prima.get(v)) vertici.unshift(v);
        const prov = [];
        vertici.forEach(v => {
            if (v[0] === '#') prov.push(...SNODI[v.slice(1)].sponde);
            else if (v[0] !== '~') prov.push(v);
        });
        return { snodi: vertici.slice(1, -1).filter(v => v[0] === '#').map(v => v.slice(1)), prov };
    }

    // ---------- prezzo di rotta ----------
    // `voci` = lotti e ordini aperti di TUTTI i regni; `acquisti` = [{rotta,res,n,turno}].
    function market(id, res, voci, acquisti, turno) {
        let domanda = 0, offerta = 0;
        (voci || []).forEach(v => {
            if (v.rotta !== id) return;
            if (v.tipo === 'ordine') { if (v.res === res) domanda += v.n; return; }
            if (v.res === res) offerta += v.n;
            if ((v.accetta || []).indexOf(res) >= 0) domanda += 1;
        });
        (acquisti || []).forEach(q => {
            if (q.rotta === id && q.res === res && turno - q.turno < MEMORIA && turno >= q.turno) domanda += q.n;
        });
        const r = (domanda + 1) / (offerta + 1);
        const livello = r < 0.75 ? 'abbondante' : r > 1.5 ? 'rara' : 'normale';
        return { domanda, offerta, livello, prezzo: PREZZI[livello] };
    }

    // Quanto si consegna per un valore: in monete, o in merce con la differenza
    // in monete. Merce che vale più del tutto: pagamento non possibile.
    function payment(valore, inRes, prezzoRes) {
        if (!inRes || inRes === 'monete') return { res: null, n: 0, monete: valore };
        const n = Math.floor(valore / prezzoRes);
        return n > 0 ? { res: inRes, n, monete: valore - n * prezzoRes } : null;
    }

    // Il dazio di uno snodo per chi compra. `rapporto`: 'suo' | 'alleanza' | 'commercio' | null
    function toll(livello, rapporto) {
        const i = DAZI.indexOf(livello);
        if (i <= 0 || rapporto === 'suo' || rapporto === 'alleanza') return 0;
        return DAZI[rapporto === 'commercio' ? i - 1 : i];
    }

    function expired(voce, turno) { return turno - voce.turno >= DURATA; }
    function vision(lista, turno) {
        const out = new Set();
        (lista || []).forEach(v => {
            if (v && turno >= v.turno && turno - v.turno < VISIONE) (v.prov || []).forEach(p => out.add(p));
        });
        return out;
    }

    const api = {
        PREZZI, DURATA, MEMORIA, VISIONE, MAX_VOCI, STRUTTURE, PRESIDIO, MAX_UNITA, MAX_ACCETTA, CONTATTO, DAZI, SNODI, ROTTE,
        provincesOf, straitsOf, routesAt, path, market, payment, toll, expired, vision
    };
    root.NavalRoutes = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
