// ============================================================================
// geo.js — GEOGRAFIA GIÀ CALCOLATA. Legge data/geografia.js (GEO_DATA) e lo
// serve a map-anchors, sea-routes e app: riquadri, ancore, posto delle
// risorse, confini, griglia del mare e portate delle navi. La mappa non cambia
// da una partita all'altra, ma prima ogni browser rifaceva questi conti a ogni
// apertura (~3,7 s su PC, molto di più sul telefono).
//
// Il file lo scrive `node scripts/genera-geografia.js`, UNA volta, quando
// cambia la mappa o un algoritmo geometrico. Porta l'impronta della mappa da
// cui nasce: se non combacia (file dimenticato, mappa vecchia in cache) si
// ignora e si torna a calcolare tutto dal vivo — lento, mai sbagliato.
// `?nogeo=1` lo spegne a mano: serve al generatore e alle prove.
// ============================================================================
(function (global) {
    'use strict';

    const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const enc = n => B64[n >> 6] + B64[n & 63];               // 0..4095 in 2 caratteri
    const VAL = {};
    for (let i = 0; i < 64; i++) VAL[B64.charCodeAt(i)] = i;
    const dec = (s, i) => (VAL[s.charCodeAt(i)] << 6) | VAL[s.charCodeAt(i + 1)];

    // Impronta FNV-1a. I \r si saltano: git può cambiare i fine riga.
    function hash(s) {
        let h = 0x811c9dc5;
        for (let i = 0; i < s.length; i++) {
            const c = s.charCodeAt(i);
            if (c === 13) continue;
            h = Math.imul(h ^ c, 0x01000193);
        }
        return (h >>> 0).toString(16);
    }

    let data, idx = null;
    function get() {
        if (data !== undefined) return data;
        data = null;
        if (typeof GEO_DATA === 'undefined' || typeof RAW_SVG_CONTENT === 'undefined') return data;
        if (/[?&]nogeo=1/.test(global.location ? global.location.search : '')) return data;
        if (GEO_DATA.mappa !== hash(RAW_SVG_CONTENT)) {
            console.warn('[geo] data/geografia.js non corrisponde alla mappa: calcolo dal vivo. ' +
                'Rigenerarlo con: node scripts/genera-geografia.js');
            return data;
        }
        data = GEO_DATA;
        idx = new Map(data.ids.map((id, i) => [id, i]));
        return data;
    }
    function at(id) {
        if (!get()) return -1;
        const i = idx.get(id);
        return i === undefined ? -1 : i;
    }
    // Una stringa di indici → id, nell'ordine in cui li dava il calcolo vero.
    function idList(s) {
        const out = [];
        for (let i = 0; i < s.length; i += 2) out.push(data.ids[dec(s, i)]);
        return out;
    }

    // Per tutte le funzioni: undefined = "non lo so, calcolalo tu".
    function bbox(id) {
        const i = at(id); if (i < 0) return undefined;
        const b = data.bbox[i];
        return b ? { x: b[0], y: b[1], w: b[2], h: b[3] } : null;
    }
    function point(list, id) {
        const i = at(id); if (i < 0) return undefined;
        const p = data[list][i];
        return p ? { x: p[0], y: p[1], r: p[2] } : null;
    }
    // `key`: le misure con cui sono stati scelti i posti; cambiate quelle, si ricalcola.
    function resource(id, key) {
        const i = at(id); if (i < 0 || data.resKey !== key) return undefined;
        const p = data.res[i];
        return p ? { x: p[0], y: p[1], size: p[2] } : undefined;
    }
    // { full, land } come computeNeighborGraph, o null. `playable` = id giocabili.
    function neighbors(playable) {
        if (!get() || data.giocabili !== hash(playable.join())) return null;
        const graph = list => {
            const g = {};
            playable.forEach(id => { g[id] = new Set(idList(list[idx.get(id)])); });
            return g;
        };
        return { full: graph(data.full), land: graph(data.land) };
    }
    function reach(id, radius) {
        const i = at(id); if (i < 0) return undefined;
        const per = data.reach[radius];
        return per ? idList(per[i]) : undefined;
    }
    // Griglia del mare, a corse (valore, lunghezza): 0 acqua, 1 terra senza
    // provincia, p+2 terra della provincia p.
    function grid(kind, prov) {
        if (!get()) return null;
        const s = data.grid;
        let k = 0;
        for (let i = 0; i < s.length; i += 4) {
            const v = dec(s, i), end = k + dec(s, i + 2);
            kind.fill(v === 0 ? 0 : 1, k, end);
            prov.fill(v < 2 ? -1 : v - 2, k, end);
            k = end;
        }
        return data.ids.slice();
    }
    function encodeGrid(kind, prov) {
        let s = '', k = 0;
        const val = i => kind[i] === 0 ? 0 : prov[i] + 2;
        while (k < kind.length) {
            const v = val(k);
            let n = 1;
            while (n < 4095 && k + n < kind.length && val(k + n) === v) n++;
            s += enc(v) + enc(n);
            k += n;
        }
        return s;
    }

    global.Geo = {
        ready: () => !!get(), hash, enc, encodeGrid,
        bbox, land: id => point('landAnchor', id), sea: id => point('seaAnchor', id),
        resource, neighbors, reach, grid
    };
})(window);
