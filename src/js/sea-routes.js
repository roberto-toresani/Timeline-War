// sea-routes.js — QUANTO LONTANO ARRIVA UNA NAVE (docs/GAME_DESIGN.md §9.2)
//
// La portata di una nave si misura SULL'ACQUA, non in linea d'aria: gira attorno
// alle penisole, passa per gli stretti, si ferma sulle coste. Non è un dettaglio
// di precisione — misurato su questa mappa, dalla Normandia il Languedoc (costa
// mediterranea, oltre tutta la Francia) dista 16,4 unità in linea d'aria e le
// Asturie 21,8: un cerchio geometrico abbastanza largo da mostrare la Spagna del
// nord farebbe attaccare Montpellier a una nave ferma nella Manica.
//
// Come funziona
// -------------
// Una griglia di celle da CELL unità copre la mappa. Ogni cella è acqua o terra;
// le celle di terra sanno a quale provincia appartengono. Da lì:
//   reach(svg, provId, R) → Dijkstra sull'acqua a partire dalla costa di provId,
//   fermato a R, e per ogni cella d'acqua raggiunta si segnano le province che
//   tocca. Il risultato è "che cosa vede/attacca una nave ancorata lì".
//
// La griglia si costruisce UNA volta per mappa, con due passate di rasterizzazione
// (prepare(), asincrona, ~1s):
//   1. maschera terra/acqua — tutte le province dello stesso colore, antialiasing
//      acceso: i bordi condivisi si fondono e non nascono fessure fasulle fra due
//      province. Una cella è acqua se ANCHE UN SOLO sottocampione è acqua: è quello
//      che tiene aperti gli stretti veri (Gibilterra è larga ~1 unità).
//   2. indice delle province — un colore diverso per provincia e `shape-rendering:
//      crispEdges` (niente antialiasing, quindi niente colori mescolati da
//      decodificare). Qui le fessure fra province non fanno danno: servono solo ad
//      attribuire a una provincia una cella già dichiarata terra dalla passata 1.
//
// Finché prepare() non ha finito si ripiega su un test punto-per-punto (isPointInFill
// con indice per bounding box), che è lento ma corretto: la portata non dipende mai
// dal fatto che il raster sia pronto, solo la velocità.
//
// Distanze di riferimento misurate su questa mappa (rotta di mare, unità SVG;
// la mappa è 1200x575, 1 unità ≈ 33 km):
//   Normandia→Olanda 12 · Sicilia→Tunisia 4 · Barcellona→Gerusalemme 111
//   Barcellona→Cuba 278 · Barcellona→India 612 · Barcellona→Giava 666
// Portate di §9.2: Nave 12, Veliero 170.
// Nei MARI INTERNI (Mediterraneo, Mar Nero, Baltico, Mar Arabico, Caspio) ogni
// passo costa 12/18: la Nave vi arriva a 18. Le distanze qui sopra sono in
// unità geometriche, non ancora pesate. Vedi INNER_SEAS.

(function (global) {
    'use strict';

    // La mappa vive in uno spazio di coordinate fisso 1200x575 (viewBox dell'SVG
    // embeddato). Lo zoom riscrive il viewBox ma non questo spazio.
    const MAP_W = 1200, MAP_H = 575;
    const CELL = 1.5;               // lato della cella, come WCELL di map-anchors.js
    const SUB = 3;                  // sottocampioni per lato → raster a 0.5 unità/px
    const GW = Math.ceil(MAP_W / CELL);
    const GH = Math.ceil(MAP_H / CELL);
    const DIAG = CELL * Math.SQRT2;

    const WATER = 0, LAND = 1, UNKNOWN = 2;
    const NO_PROV = -1;

    // ------------------------------------------------------- mari e oceani
    // MARI INTERNI vs OCEANI (regola dell'utente): una Nave fa 12 in oceano
    // (Atlantico, Pacifico, Indiano, Mare del Nord) e 18 nei mari interni
    // (Mediterraneo, Mar Nero, Baltico, Mar Arabico). La portata scritta in RANGE
    // resta quella d'oceano; nei mari ogni passo COSTA meno (INNER_COST = 12/18),
    // quindi una rotta mista paga ciascun tratto per quel che è. Lo sconto
    // vale per la sola NAVE. Il VELIERO va al contrario (regola dell'utente
    // 2026-11-27): 170 in oceano, 120 nei mari — nei mari ogni passo gli costa
    // VESSEL_SEA_COST = 170/120. È nato per l'oceano.
    //
    // Un bacino è un riempimento dell'acqua a partire da `semi`, che non entra
    // nelle celle `fuori` — i cancelli verso l'oceano, misurati sulla griglia
    // vera: Gibilterra (x < 580), gli stretti danesi (a ovest dello Jutland e
    // lo Skagerrak), il Mar Arabico chiuso a sud fra il Corno d'Africa e la punta
    // dell'India (y > 284) e a est dell'India (x > 858). Suez è chiuso, quindi il
    // Mar Rosso entra col Mar Arabico, e il Golfo Persico pure. Il Caspio è un
    // mare chiuso e conta come mare.
    const INNER_COST = 12 / 18;
    // Veliero: 170 in oceano, 120 nei mari (regola dell'utente 2026-11-27).
    // Stessa classificazione dei bacini qui sotto: è "mare" ogni cella di
    // INNER_SEAS, tutto il resto è oceano (Atlantico, Pacifico, Indiano, Etiopico).
    const VESSEL_SEA_RANGE = 120;
    const VESSEL_SEA_COST = 170 / VESSEL_SEA_RANGE;
    const INNER_SEAS = [
        { nome: 'Mediterraneo e Mar Nero', semi: [[640, 184], [715, 155]], fuori: (x, y) => x < 580 },
        { nome: 'Baltico', semi: [[668, 100]], fuori: (x, y) => x < 634 || (y < 91 && x < 640) },
        { nome: 'Mar Arabico, Mar Rosso e Golfo Persico', semi: [[800, 262]], fuori: (x, y) => y > 284 || x > 858 },
        { nome: 'Caspio', semi: [[768, 158]], fuori: () => false }
    ];

    // g.inner[cella] = 1 se la cella d'acqua sta in un mare interno. Si calcola
    // una volta, a griglia pronta (prepare): prima vale tutto oceano.
    function buildInnerSeas(g) {
        const inner = new Uint8Array(GW * GH);
        INNER_SEAS.forEach(b => {
            const q = [];
            b.semi.forEach(([x, y]) => {
                const i = Math.floor(x / CELL), j = Math.floor(y / CELL), k = j * GW + i;
                if (g.kind[k] === WATER && !inner[k]) { inner[k] = 1; q.push(k); }
            });
            for (let h = 0; h < q.length; h++) {
                const k = q[h], i = k % GW, j = (k / GW) | 0;
                for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
                    const ni = i + di, nj = j + dj;
                    if ((!di && !dj) || ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
                    const nk = nj * GW + ni;
                    if (inner[nk] || g.kind[nk] !== WATER) continue;
                    if (b.fuori((ni + 0.5) * CELL, (nj + 0.5) * CELL)) continue;
                    inner[nk] = 1; q.push(nk);
                }
            }
        });
        g.inner = inner;
    }

    // ISTMI: terre fra due oceani più strette di una cella. La regola "basta un
    // sottocampione d'acqua" le bucava, e un Veliero nei Caraibi vedeva le coste
    // del Pacifico passando da Panama (regola dell'utente, 2027-01-02: il canale
    // non c'è). Per queste province vale il contrario: la cella è terra se ANCHE
    // UN SOLO sottocampione è loro.
    const ISTMI = ['Nicaragua', 'Costa_Rica', 'Panama'];

    // UN PORTO SOLO, SUL LATO DEI CARAIBI (regola dell'utente, 2027-01-02): le
    // province dell'istmo bagnate da due oceani salpano e si raggiungono solo dal
    // Golfo del Messico e dai Caraibi, o una nave cambierebbe oceano restando
    // ancorata. SPARTIACQUE è la linea fra i due mari, x crescente: sotto è Pacifico.
    const PORTO_CARAIBI = ['Guatemala', 'Honduras', 'Nicaragua', 'Costa_Rica', 'Panama', 'Antioquia'];
    const SPARTIACQUE = [[285, 245], [298, 258], [308, 261], [315.5, 268], [318, 275], [324.5, 278.8],
        [333.7, 278.6], [339, 279.5], [342.5, 281.7], [345.7, 284], [355, 301]];
    function costaChiusa(id, x, y) {
        if (PORTO_CARAIBI.indexOf(id) < 0) return false;
        const L = SPARTIACQUE, n = L.length;
        if (x <= L[0][0]) return y > L[0][1];
        for (let i = 1; i < n; i++) {
            if (x > L[i][0]) continue;
            const t = (x - L[i - 1][0]) / (L[i][0] - L[i - 1][0]);
            return y > L[i - 1][1] + t * (L[i][1] - L[i - 1][1]);
        }
        return y > L[n - 1][1];
    }

    // ------------------------------------------------------------------ griglia
    function gridOf(svg) {
        if (!svg.__seaGrid) {
            svg.__seaGrid = {
                kind: new Uint8Array(GW * GH).fill(UNKNOWN),
                prov: new Int16Array(GW * GH).fill(NO_PROV),
                ids: [],            // indice → id provincia
                index: new Map(),   // id provincia → indice
                bbox: null,         // indice per bounding box (ripiego lento)
                // ISOLE PIÙ PICCOLE DI UNA CELLA (Canarie, Malta, Egeo, Antille):
                // non riempiono mai una cella di terra, quindi la griglia le
                // perderebbe e nessuna nave le vedrebbe. Si registrano a parte,
                // sulle celle d'ACQUA che occupano: cella → indici di provincia.
                tiny: new Map(),
                tinyDone: false,
                ready: false,
                pending: null
            };
            // Griglia già calcolata (js/geo.js): niente raster, pronta subito.
            const g = svg.__seaGrid;
            const ids = global.Geo ? Geo.grid(g.kind, g.prov) : null;
            if (ids) {
                ids.forEach(id => indexOfProvince(g, id));
                buildInnerSeas(g);
                g.diagOnly = buildDiagOnly(g);
                g.ready = true;
            }
        }
        return svg.__seaGrid;
    }

    function provincePathsOf(svg) {
        const group = svg.querySelector('#map-group') || svg;
        return Array.prototype.slice.call(group.querySelectorAll('path.state'))
            .filter(p => p.id);
    }

    // Le province che scavalcano il bordo mappa (Alaska, Ciukotka) hanno un
    // bounding box largo quanto il mondo: nei test punto-per-punto risponderebbero
    // "sì" ovunque. Si scartano dal ripiego, come fa GameSetup con le regioni.
    function buildBBoxIndex(svg, g) {
        if (g.bbox) return g.bbox;
        const out = [];
        provincePathsOf(svg).forEach(path => {
            let b; try { b = path.getBBox(); } catch (e) { return; }
            if (!b || b.width > MAP_W / 3) return;
            out.push({ path, x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height });
        });
        g.bbox = out;
        return out;
    }

    let svgPoint = null;   // Chrome meno recenti: vogliono un SVGPoint (vedi map-anchors.js)
    function pointInPath(path, x, y) {
        if (!svgPoint) {
            try { return path.isPointInFill(new DOMPoint(x, y)); } catch (e) { /* si riprova sotto */ }
        }
        try {
            if (!svgPoint) svgPoint = path.ownerSVGElement.createSVGPoint();
            svgPoint.x = x; svgPoint.y = y;
            return path.isPointInFill(svgPoint);
        } catch (e) { return false; }
    }

    // Verdetto lento ma sempre disponibile per UNA cella.
    function classifyCell(svg, g, i, j) {
        const idx = buildBBoxIndex(svg, g);
        // Acqua se anche un solo sottocampione è acqua: stessa regola del raster,
        // così i due percorsi danno la stessa mappa.
        let land = null, acqua = false;
        for (let b = 0; b < SUB; b++) {
            for (let a = 0; a < SUB; a++) {
                const x = (i + (a + 0.5) / SUB) * CELL;
                const y = (j + (b + 0.5) / SUB) * CELL;
                let hit = null;
                for (let k = 0; k < idx.length; k++) {
                    const e = idx[k];
                    if (x < e.x0 || x > e.x1 || y < e.y0 || y > e.y1) continue;
                    if (pointInPath(e.path, x, y)) { hit = e.path; break; }
                }
                if (hit && ISTMI.indexOf(hit.id) >= 0) {
                    setCell(g, i, j, LAND, indexOfProvince(g, hit.id));
                    return;
                }
                if (!hit) acqua = true;
                else if (!land) land = hit;
            }
        }
        if (acqua) { setCell(g, i, j, WATER, NO_PROV); return; }
        setCell(g, i, j, LAND, indexOfProvince(g, land.id));
    }

    function setCell(g, i, j, kind, prov) {
        const k = j * GW + i;
        g.kind[k] = kind;
        g.prov[k] = prov;
    }

    function indexOfProvince(g, id) {
        let n = g.index.get(id);
        if (n === undefined) { n = g.ids.length; g.ids.push(id); g.index.set(id, n); }
        return n;
    }

    // COSTA PER LATO, NON PER SPIGOLO. Dove la penisola è stretta (l'Italia è
    // larga 5-6 celle) una provincia tocca il mare dell'altro lato per un solo
    // spigolo in diagonale: la Toscana "bagnava" l'Adriatico e una sua Nave
    // vedeva la Croazia, che per mare sta dall'altra parte dello Stivale.
    // Quindi lo spigolo conta solo se la provincia ha una costa di LATO a due
    // celle al massimo da lì: è la stessa costa che fa un angolo (il Galles
    // sul Canale di Bristol, regola dell'utente 2026-12-11), non un mare
    // dall'altra parte della penisola (la costa vera della Toscana è sul
    // Tirreno, 5 celle più in là). Le province che di lato non hanno acqua
    // (Slovenia, Aragona...) tengono ogni spigolo: nessuna perde lo sbocco.
    // `g.diagOnly[p] = 1` per quelle; `g.orthCoast[p]` = celle d'acqua che
    // toccano p di lato. Si calcolano a griglia pronta (prepare).
    const SPIGOLO_VICINO = 2;
    function buildDiagOnly(g) {
        const n = g.ids.length;
        const spigolo = new Uint8Array(n);
        const orth = new Array(n);
        for (let j = 0; j < GH; j++) {
            for (let i = 0; i < GW; i++) {
                const k = j * GW + i;
                const p = g.prov[k];
                if (g.kind[k] !== LAND || p === NO_PROV) continue;
                for (let dj = -1; dj <= 1; dj++) {
                    for (let di = -1; di <= 1; di++) {
                        if (!di && !dj) continue;
                        const ni = i + di, nj = j + dj;
                        if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
                        const nk = nj * GW + ni;
                        if (g.kind[nk] !== WATER) continue;
                        if (di && dj) spigolo[p] = 1;
                        else (orth[p] || (orth[p] = new Set())).add(nk);
                    }
                }
            }
        }
        const out = new Uint8Array(n);
        for (let p = 0; p < n; p++) out[p] = (!orth[p] && spigolo[p]) ? 1 : 0;
        g.orthCoast = orth;
        return out;
    }

    // La provincia p tocca la cella d'acqua (wi,wj), che le sta a (di,dj)?
    // Di lato sempre; di spigolo solo vicino a una sua costa di lato (sopra).
    function bagna(g, p, di, dj, wi, wj) {
        if (costaChiusa(g.ids[p], (wi + 0.5) * CELL, (wj + 0.5) * CELL)) return false;
        if (!(di && dj) || !g.diagOnly || g.diagOnly[p]) return true;
        const orth = g.orthCoast && g.orthCoast[p];
        if (!orth) return false;
        for (let b = -SPIGOLO_VICINO; b <= SPIGOLO_VICINO; b++) {
            for (let a = -SPIGOLO_VICINO; a <= SPIGOLO_VICINO; a++) {
                const x = wi + a, y = wj + b;
                if (x < 0 || y < 0 || x >= GW || y >= GH) continue;
                if (orth.has(y * GW + x)) return true;
            }
        }
        return false;
    }

    function kindAt(svg, g, i, j) {
        if (i < 0 || j < 0 || i >= GW || j >= GH) return WATER; // fuori mappa = mare
        const k = j * GW + i;
        if (g.kind[k] === UNKNOWN) classifyCell(svg, g, i, j);
        return g.kind[k];
    }

    // ------------------------------------------------------- rasterizzazione
    // Disegna il gruppo mappa su un canvas e legge i pixel. Due passate: vedi
    // l'intestazione del file per il perché.
    function rasterize(svg, paint) {
        const group = svg.querySelector('#map-group');
        if (!group) return Promise.reject(new Error('map-group assente'));
        const clone = group.cloneNode(true);
        clone.removeAttribute('filter');
        clone.removeAttribute('transform');
        const paths = clone.querySelectorAll('path.state');
        paths.forEach((p, i) => paint(p, i));
        clone.querySelectorAll('*').forEach(el => {
            el.removeAttribute('filter');
            el.removeAttribute('style');
        });

        const holder = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        holder.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        holder.setAttribute('viewBox', '0 0 ' + MAP_W + ' ' + MAP_H);
        holder.setAttribute('width', GW * SUB);
        holder.setAttribute('height', GH * SUB);
        holder.appendChild(clone);

        const markup = new XMLSerializer().serializeToString(holder);
        const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
                try {
                    const cv = document.createElement('canvas');
                    cv.width = GW * SUB; cv.height = GH * SUB;
                    const ctx = cv.getContext('2d', { willReadFrequently: true });
                    ctx.drawImage(img, 0, 0);
                    resolve(ctx.getImageData(0, 0, cv.width, cv.height).data);
                } catch (e) { reject(e); }
                finally { URL.revokeObjectURL(url); }
            };
            img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('raster fallito')); };
            img.src = url;
        });
    }

    function prepare(svg) {
        const g = gridOf(svg);
        if (g.ready) return Promise.resolve(g);
        if (g.pending) return g.pending;

        // Ordine stabile provincia→indice, deciso PRIMA di dipingere: il colore
        // della passata 2 è la chiave di lettura, non può dipendere dal DOM.
        const paths = provincePathsOf(svg);
        paths.forEach(p => indexOfProvince(g, p.id));

        // 1) maschera terra/acqua — stesso colore per tutti, antialiasing acceso.
        const maskP = rasterize(svg, p => {
            p.setAttribute('fill', '#000');
            p.setAttribute('stroke', 'none');
        });
        // 2) indice delle province — un colore per provincia, niente antialiasing.
        const idxP = rasterize(svg, (p) => {
            const n = g.index.get(p.id);
            const v = (n === undefined ? 0 : n + 1);
            p.setAttribute('fill', 'rgb(' + (v & 255) + ',' + ((v >> 8) & 255) + ',0)');
            p.setAttribute('stroke', 'none');
            p.setAttribute('shape-rendering', 'crispEdges');
        });

        g.pending = Promise.all([maskP, idxP]).then(([mask, ids]) => {
            const rw = GW * SUB;
            const istmi = new Set(ISTMI.map(id => g.index.get(id)));
            for (let j = 0; j < GH; j++) {
                for (let i = 0; i < GW; i++) {
                    let water = false, prov = NO_PROV, istmo = NO_PROV;
                    for (let b = 0; b < SUB; b++) {
                        for (let a = 0; a < SUB; a++) {
                            const o = ((j * SUB + b) * rw + (i * SUB + a)) * 4;
                            if (mask[o + 3] < 40) water = true;
                            const v = ids[o] | (ids[o + 1] << 8);
                            if (v > 0 && v <= g.ids.length) {
                                if (prov === NO_PROV) prov = v - 1;
                                if (istmo === NO_PROV && istmi.has(v - 1)) istmo = v - 1;
                            }
                        }
                    }
                    if (istmo !== NO_PROV) { water = false; prov = istmo; }
                    setCell(g, i, j, water ? WATER : LAND, water ? NO_PROV : prov);
                }
            }
            buildInnerSeas(g);
            g.diagOnly = buildDiagOnly(g);
            // Portate calcolate col ripiego lento (tutto oceano) prima che i
            // bacini esistessero: si buttano, si ricalcolano giuste.
            svg.__seaReach = null; svg.__seaReachPt = null;
            g.ready = true;
            g.pending = null;
            return g;
        }).catch(err => {
            // Il raster è solo un acceleratore: se fallisce si resta sul ripiego
            // punto-per-punto, che è lento ma dà la stessa mappa.
            g.pending = null;
            console.warn('[sea-routes] raster non disponibile, uso il ripiego lento:', err && err.message);
            return g;
        });
        return g.pending;
    }

    // ------------------------------------------------------------ isolotti
    // Celle d'acqua effettivamente occupate da una provincia più piccola della
    // griglia. Si campiona come classifyCell, ma basta UN punto dentro il poligono.
    function tinyCellsOf(svg, g, provId) {
        const path = document.getElementById(provId);
        const out = [];
        if (!path) return out;
        let b; try { b = path.getBBox(); } catch (e) { return out; }
        if (!b || b.width > MAP_W / 3) return out;
        const i0 = Math.max(0, Math.floor(b.x / CELL));
        const j0 = Math.max(0, Math.floor(b.y / CELL));
        const i1 = Math.min(GW - 1, Math.floor((b.x + b.width) / CELL));
        const j1 = Math.min(GH - 1, Math.floor((b.y + b.height) / CELL));
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                let inside = false;
                for (let sb = 0; sb < SUB && !inside; sb++) {
                    for (let sa = 0; sa < SUB; sa++) {
                        const x = (i + (sa + 0.5) / SUB) * CELL;
                        const y = (j + (sb + 0.5) / SUB) * CELL;
                        if (pointInPath(path, x, y)) { inside = true; break; }
                    }
                }
                if (inside) out.push(j * GW + i);
            }
        }
        return out;
    }

    // PORTI SOTTILI: province costiere la cui riva è così stretta che la griglia
    // dà la cella alla provincia accanto. Salpavano (dal ripiego degli isolotti)
    // ma nessuna nave le raggiungeva. La loro costa sono le celle d'acqua accanto
    // a quelle che il poligono occupa davvero, in partenza come in arrivo.
    // Elenco chiuso: per l'entroterra lo stesso conto inventerebbe degli sbocchi.
    const PORTI_SOTTILI = ['Castile', 'East_Angola'];
    function thinCoastOf(svg, g, provId) {
        const out = new Set();
        tinyCellsOf(svg, g, provId).forEach(cell => {
            const i = cell % GW, j = (cell / GW) | 0;
            for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
                const ni = i + di, nj = j + dj;
                if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
                if (kindAt(svg, g, ni, nj) === WATER) out.add(nj * GW + ni);
            }
        });
        return Array.from(out);
    }

    // Registra tutte le province che la griglia non ha mai visto come terra.
    function indexTinyIslands(svg, g) {
        if (g.tinyDone) return;
        g.tinyDone = true;
        const seen = new Set();
        for (let k = 0; k < g.prov.length; k++) if (g.prov[k] !== NO_PROV) seen.add(g.prov[k]);
        g.ids.forEach((id, n) => {
            const sottile = PORTI_SOTTILI.indexOf(id) >= 0;
            if (seen.has(n) && !sottile) return;
            (sottile ? thinCoastOf(svg, g, id) : tinyCellsOf(svg, g, id)).forEach(cell => {
                let list = g.tiny.get(cell);
                if (!list) { list = []; g.tiny.set(cell, list); }
                if (list.indexOf(n) < 0) list.push(n);
            });
        });
    }

    // ---------------------------------------------------------------- portata
    // Celle d'acqua che bagnano la provincia: da lì parte la navigazione.
    function coastCellsOf(svg, g, provId) {
        if (PORTI_SOTTILI.indexOf(provId) >= 0) return thinCoastOf(svg, g, provId);
        const n = g.index.get(provId);
        const out = [];
        if (n === undefined) return out;
        const path = svg.getElementById ? svg.getElementById(provId) : document.getElementById(provId);
        if (!path) return out;
        let b; try { b = path.getBBox(); } catch (e) { return out; }
        if (!b) return out;
        const i0 = Math.max(0, Math.floor(b.x / CELL) - 1);
        const j0 = Math.max(0, Math.floor(b.y / CELL) - 1);
        const i1 = Math.min(GW - 1, Math.ceil((b.x + b.width) / CELL) + 1);
        const j1 = Math.min(GH - 1, Math.ceil((b.y + b.height) / CELL) + 1);
        for (let j = j0; j <= j1; j++) {
            for (let i = i0; i <= i1; i++) {
                if (kindAt(svg, g, i, j) !== LAND) continue;
                if (g.prov[j * GW + i] !== n) continue;
                for (let dj = -1; dj <= 1; dj++) {
                    for (let di = -1; di <= 1; di++) {
                        if (!di && !dj) continue;
                        const ni = i + di, nj = j + dj;
                        if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
                        if (!bagna(g, n, di, dj, ni, nj)) continue;
                        if (kindAt(svg, g, ni, nj) === WATER) out.push(nj * GW + ni);
                    }
                }
            }
        }
        // Isolotto più piccolo di una cella: non ha celle di terra, salpa dalle
        // celle d'acqua che occupa.
        if (!out.length) return tinyCellsOf(svg, g, provId);
        return out;
    }

    // Centro (x,y) in coordinate SVG della cella `cell`.
    function cellCenter(cell) {
        const i = cell % GW, j = (cell / GW) | 0;
        return { x: (i + 0.5) * CELL, y: (j + 0.5) * CELL };
    }

    // La cella d'ACQUA più vicina a (x,y). Una spedizione parte da un approdo
    // (seaAnchor) che è già in acqua, ma un arrotondamento può cadere su terra o
    // su una cella non ancora classificata: si allarga a spirale finché trova mare.
    function nearestWaterCell(svg, x, y) {
        const g = gridOf(svg);
        const ci = Math.max(0, Math.min(GW - 1, Math.floor(x / CELL)));
        const cj = Math.max(0, Math.min(GH - 1, Math.floor(y / CELL)));
        if (kindAt(svg, g, ci, cj) === WATER) return cj * GW + ci;
        for (let r = 1; r <= 10; r++) {
            for (let dj = -r; dj <= r; dj++) {
                for (let di = -r; di <= r; di++) {
                    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;   // solo l'anello
                    const ni = ci + di, nj = cj + dj;
                    if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
                    if (kindAt(svg, g, ni, nj) === WATER) return nj * GW + ni;
                }
            }
        }
        return cj * GW + ci;   // niente acqua vicina: si tiene la cella (ripiego)
    }

    // Dijkstra sull'acqua da un insieme di celle di partenza, fermato a `radius`.
    // Restituisce Map(idProvincia → distanza) di ogni terra bagnata dall'acqua
    // percorsa, saltando `selfIdx` (l'indice della provincia di partenza, o -1 se
    // non c'è: la spedizione salpa da un punto in mare aperto, non da una costa).
    // `onWater(cell, d, i, j)` — se dato — è chiamato per ogni cella d'acqua
    // finalizzata: serve a chi naviga per direzione (sail), non alla portata.
    // Le distanze sono in unità SVG, le stesse di §9.2.
    function floodWater(svg, startCells, radius, selfIdx, onWater) {
        const g = gridOf(svg);
        const out = new Map();
        if (!(radius > 0) || !startCells || !startCells.length) return out;
        indexTinyIslands(svg, g);
        // Il tipo di scafo arriva qui come portata: entro quella della Nave i
        // mari costano MENO (sconto della Nave); alla portata esatta del Veliero
        // costano DI PIÙ (170 oceano / 120 mare); le altre portate non si pesano.
        const RG = (global.SeaRoutes && global.SeaRoutes.RANGE) || { barca: 12, vascello: 170 };
        const pesaMari = !!g.inner && radius <= RG.barca;
        // Il VELIERO (regola dell'utente 2026-11-27) fa 170 negli oceani e 120
        // nei mari: ogni passo in un mare COSTA 170/120. Vale per la sua portata
        // esatta, non per le altre portate lunghe (spedizioni ecc.).
        const pesaVeliero = !!g.inner && !pesaMari && radius === RG.vascello;

        // Coda a bucket: le distanze crescono di CELL o CELL·√2, quindi un passo
        // di CELL/4 basta a ordinarle senza inventare uno heap.
        const STEP = CELL / 4;
        const nb = Math.ceil(radius / STEP) + 2;
        const buckets = new Array(nb);
        const dist = new Float32Array(GW * GH).fill(Infinity);
        const push = (cell, d) => {
            if (d > radius || d >= dist[cell]) return;
            dist[cell] = d;
            const b = Math.min(nb - 1, Math.floor(d / STEP));
            (buckets[b] || (buckets[b] = [])).push(cell);
        };
        startCells.forEach(c => push(c, 0));

        for (let b = 0; b < nb; b++) {
            const q = buckets[b];
            if (!q) continue;
            for (let h = 0; h < q.length; h++) {
                const cell = q[h];
                const d = dist[cell];
                if (d > (b + 1) * STEP) continue;      // rimesso in coda più avanti
                const i = cell % GW, j = (cell / GW) | 0;
                if (onWater) onWater(cell, d, i, j);
                // Isolotti che stanno DENTRO questa cella d'acqua (§ isole piccole).
                const tiny = g.tiny.get(cell);
                if (tiny) tiny.forEach(p => {
                    if (p === selfIdx) return;
                    const prev = out.get(g.ids[p]);
                    if (prev === undefined || d < prev) out.set(g.ids[p], d);
                });
                for (let dj = -1; dj <= 1; dj++) {
                    for (let di = -1; di <= 1; di++) {
                        if (!di && !dj) continue;
                        const ni = i + di, nj = j + dj;
                        if (ni < 0 || nj < 0 || ni >= GW || nj >= GH) continue;
                        const k = nj * GW + ni;
                        const kind = kindAt(svg, g, ni, nj);
                        if (kind === LAND) {
                            // Terra bagnata da questa cella d'acqua: la provincia è
                            // raggiungibile a questa distanza.
                            const p = g.prov[k];
                            if (p !== NO_PROV && p !== selfIdx && bagna(g, p, di, dj, i, j)) {
                                const prev = out.get(g.ids[p]);
                                if (prev === undefined || d < prev) out.set(g.ids[p], d);
                            }
                            continue;
                        }
                        const passo = (di && dj) ? DIAG : CELL;
                        push(k, d + (g.inner && g.inner[k]
                            ? passo * (pesaMari ? INNER_COST : pesaVeliero ? VESSEL_SEA_COST : 1)
                            : passo));
                    }
                }
            }
        }
        return out;
    }

    // Dijkstra sull'acqua fermato a `radius`, da una PROVINCIA costiera.
    function distances(svg, provId, radius) {
        const g = gridOf(svg);
        const start = coastCellsOf(svg, g, provId);
        if (!start.length) return new Map();       // provincia senza sbocco: niente mare
        const self = g.index.has(provId) ? g.index.get(provId) : -1;
        return floodWater(svg, start, radius, self, null);
    }

    // Province raggiungibili entro `radius` da un PUNTO in mare aperto (§9.2, rotte
    // lunghe): è la portata di una spedizione ferma lì, cioè le coste che avvista.
    function reachFromPoint(svg, x, y, radius) {
        const cell = nearestWaterCell(svg, x, y);
        return new Set(floodWater(svg, [cell], radius, -1, null).keys());
    }

    // NAVIGAZIONE PER DIREZIONE (§9.2, rotte lunghe). Da (x,y) in mare aperto, una
    // spedizione avanza di una portata piena verso `dir` (uno degli 8 punti
    // cardinali) SEGUENDO L'ACQUA: gira le penisole, non attraversa la terra.
    // Restituisce la cella d'acqua raggiungibile entro `range` che va PIÙ LONTANO
    // nella direzione voluta (massima proiezione sul versore). Se l'acqua non porta
    // da nessuna parte in quella direzione (nave imbottigliata), resta ferma.
    const DIRV = {
        N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0],
        NE: [0.70710678, -0.70710678], NW: [-0.70710678, -0.70710678],
        SE: [0.70710678, 0.70710678], SW: [-0.70710678, 0.70710678]
    };
    // `fromProv` (facoltativo): la nave sta ancora lasciando quella provincia, quindi
    // salpa da TUTTA la sua costa — il punto (x,y) dov'è disegnata è solo grafica.
    function sail(svg, x, y, dir, range, fromProv) {
        const startCell = nearestWaterCell(svg, x, y);
        const costa = fromProv ? coastCellsOf(svg, gridOf(svg), fromProv) : [];
        const s = cellCenter(startCell);
        const v = DIRV[dir];
        if (!v || !(range > 0)) return { x: s.x, y: s.y, moved: 0 };
        let best = startCell, bestScore = 0;
        floodWater(svg, costa.length ? costa : [startCell], range, -1, (cell, d, i, j) => {
            const cx = (i + 0.5) * CELL, cy = (j + 0.5) * CELL;
            const score = (cx - s.x) * v[0] + (cy - s.y) * v[1];
            if (score > bestScore) { bestScore = score; best = cell; }
        });
        const c = cellCenter(best);
        return { x: c.x, y: c.y, moved: bestScore };
    }

    // Set degli id raggiungibili entro `radius` (esclusa la provincia di partenza).
    function reach(svg, provId, radius) {
        const pronta = global.Geo ? Geo.reach(provId, radius) : undefined;
        const out = new Set(pronta || distances(svg, provId, radius).keys());
        // Rotte dirette (regola dell'utente): Norvegia e Scozia si raggiungono
        // per mare a prescindere dalla portata della griglia. Vale per ogni nave.
        (SEA_LINKS[provId] || []).forEach(id => out.add(id));
        return out;
    }
    const SEA_LINKS = {
        Western_Norway: ['Highlands', 'Lowlands'],
        Eastern_Norway: ['Highlands'],
        Highlands: ['Western_Norway', 'Eastern_Norway'],
        Lowlands: ['Western_Norway'],
        Marrakech: ['West_Sahara'],
        West_Sahara: ['Marrakech', 'Senegal'],
        Senegal: ['West_Sahara'],
        // Stretto di Bering: sta a cavallo del bordo della mappa, che la griglia non
        // attraversa (regola dell'utente, 2026-12-25: solo questa coppia).
        Chukotka: ['Alaska'],
        Alaska: ['Chukotka']
    };

    // Stessa cosa, memoizzata. `refreshMapDisplay` gira dopo OGNI azione — anche
    // dopo ogni mossa di ogni bot — e deve restare sui ~20 ms: una portata da
    // veliero costa ~30 ms, quindi non si ricalcola a ogni giro. La geografia non
    // cambia mai, quindi la coppia (provincia, raggio) è una chiave definitiva.
    function reachCached(svg, provId, radius) {
        const memo = svg.__seaReach || (svg.__seaReach = new Map());
        const key = provId + '@' + radius;
        let s = memo.get(key);
        if (!s) { s = reach(svg, provId, radius); memo.set(key, s); }
        return s;
    }

    // reachFromPoint memoizzata: la nebbia (refreshMapDisplay) la chiede a ogni
    // azione, e una portata da veliero costa ~30 ms. La posizione di una spedizione
    // è il centro di una cella e cambia solo quando la nave avanza, quindi
    // (cella, raggio) è una chiave stabile fra un turno e l'altro.
    function reachFromPointCached(svg, x, y, radius) {
        const memo = svg.__seaReachPt || (svg.__seaReachPt = new Map());
        const key = Math.round(x) + ',' + Math.round(y) + '@' + radius;
        let s = memo.get(key);
        if (!s) { s = reachFromPoint(svg, x, y, radius); memo.set(key, s); }
        return s;
    }

    // Una provincia ha uno sbocco sul mare vero? (le navi si costruiscono solo lì)
    function hasSeaAccess(svg, provId) {
        return coastCellsOf(svg, gridOf(svg), provId).length > 0;
    }

    global.SeaRoutes = {
        CELL, prepare, reach, reachCached, distances, hasSeaAccess,
        reachFromPoint, reachFromPointCached, sail, costaChiusa,
        INNER_SEAS, INNER_COST, VESSEL_SEA_RANGE, VESSEL_SEA_COST,
        isInnerSea: (svg, x, y) => { const g = svg && (global.SeaRoutes.isReady(svg) ? gridOf(svg) : svg.__seaGrid); return !!(g && g.inner && g.inner[Math.floor(y / CELL) * GW + Math.floor(x / CELL)]); },
        // Portate di §9.2. Chi ne vuole una nuova la aggiunge qui, non sparsa.
        RANGE: { barca: 12, vascello: 170 },
        rangeOf: tipo => (global.SeaRoutes.RANGE[tipo] || 0),
        isReady: svg => !!(svg && ((global.Geo && Geo.ready()) || (svg.__seaGrid && svg.__seaGrid.ready))),
        gridOf
    };
})(window);
