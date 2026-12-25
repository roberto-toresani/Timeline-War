// Accorcia il nord della mappa: la proiezione di MapChart (Miller) gonfia la
// Russia a ~3 volte il vero. Qui si stringe soprattutto in larghezza, poco in
// altezza (variante "mista" scelta dall'utente, 2026-12-25). Europa, Cina e
// Giappone restano dove sono; i confini non cambiano, perché ogni punto si
// sposta in base alla sola posizione.
//
//   node scripts/accorcia-nord.js <mappa originale> [uscita]
//
// VA DATO SOLO alla mappa NON ancora accorciata (si ferma se trova il segno):
//   git show 1355274:src/data/embedded_map.js > originale.js
// Poi: node scripts/genera-geografia.js e alzare ?v= di mappa e geografia.
const fs = require('fs'), path = require('path');
const SEGNO = '<!-- nord accorciato -->';

const sst = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const KW = 0.25, KH = 0.25, X0 = 790;

// quanto conta la latitudine per la stretta: 0 a sud, 1 all'estremo nord
const lat = y => 1 - sst(38, 140, y);

function warp(x, y, id) {
    // altezza: dappertutto tranne che sopra l'Europa
    const w = x > 1200 ? 1 : Math.max(sst(760, 880, x), 1 - sst(400, 545, x));
    const t = 120 - y;
    const Y = t <= 0 ? y : y + w * KH * t * t / (t + 30);
    // larghezza: solo l'Asia. L'Alaska tocca il bordo destro con le Aleutine:
    // resta attaccata al resto delle sue isole.
    if (x <= X0 || id === 'Alaska') return [x, Y];
    // oltre il Mare di Ochotsk la stretta cambia meno con la latitudine: se no
    // la Kamchatka, lunga da nord a sud, si corica
    const v = lat(y) + (0.6 - lat(y)) * 0.5 * sst(1085, 1130, x) * (1 - sst(125, 150, y));
    return [x - KW * v * (x - X0) * sst(X0, 900, x), Y];
}

// ---- lettura del tracciato: tutto in M/L/C/Q/Z assoluti
function leggi(d) {
    const num = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/y;
    let i = 0, x = 0, y = 0, sx = 0, sy = 0, c = '', pc = null, pq = null;
    const out = [];
    const ws = () => { while (i < d.length && /[\s,]/.test(d[i])) i++; };
    const n = () => { ws(); num.lastIndex = i; const m = num.exec(d); if (!m) throw new Error('numero atteso: ' + d.slice(i, i + 20)); i = num.lastIndex; return +m[0]; };
    const flag = () => { ws(); return +d[i++]; };
    for (;;) {
        ws(); if (i >= d.length) break;
        if (/[a-z]/i.test(d[i])) c = d[i++];
        const r = c === c.toLowerCase(), C = c.toUpperCase();
        const P = () => { const a = n(), b = n(); return r ? [x + a, y + b] : [a, b]; };
        let nc = null, nq = null;
        if (C === 'Z') { out.push(['Z']); x = sx; y = sy; }
        else if (C === 'M') { [x, y] = P(); sx = x; sy = y; out.push(['M', x, y]); c = r ? 'l' : 'L'; }
        else if (C === 'L') { [x, y] = P(); out.push(['L', x, y]); }
        else if (C === 'H') { const a = n(); x = r ? x + a : a; out.push(['L', x, y]); }
        else if (C === 'V') { const a = n(); y = r ? y + a : a; out.push(['L', x, y]); }
        else if (C === 'C' || C === 'S') {
            const a = C === 'C' ? P() : pc ? [2 * x - pc[0], 2 * y - pc[1]] : [x, y];
            const b = P(), e = P(); out.push(['C', ...a, ...b, ...e]); nc = b; [x, y] = e;
        } else if (C === 'Q' || C === 'T') {
            const a = C === 'Q' ? P() : pq ? [2 * x - pq[0], 2 * y - pq[1]] : [x, y];
            const e = P(); out.push(['Q', ...a, ...e]); nq = a; [x, y] = e;
        } else if (C === 'A') {
            const rx = n(), ry = n(), rot = n(), fa = flag(), fs = flag(), e = P();
            arco(x, y, rx, ry, rot, fa, fs, e[0], e[1]).forEach(s => out.push(s)); [x, y] = e;
        } else throw new Error('comando ' + c);
        pc = nc; pq = nq;
    }
    return out;
}

// arco SVG → cubiche (formule dell'appendice B.2.4 delle specifiche)
function arco(x1, y1, rx, ry, rot, fa, fs, x2, y2) {
    if (x1 === x2 && y1 === y2) return [];
    rx = Math.abs(rx); ry = Math.abs(ry);
    if (!rx || !ry) return [['L', x2, y2]];
    const f = rot * Math.PI / 180, co = Math.cos(f), si = Math.sin(f);
    const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = co * dx + si * dy, yp = -si * dx + co * dy;
    const l = xp * xp / (rx * rx) + yp * yp / (ry * ry);
    if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
    const den = rx * rx * yp * yp + ry * ry * xp * xp;
    const k = (fa === fs ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - den) / den));
    const cxp = k * rx * yp / ry, cyp = -k * ry * xp / rx;
    const cx = co * cxp - si * cyp + (x1 + x2) / 2, cy = si * cxp + co * cyp + (y1 + y2) / 2;
    const a1 = Math.atan2((yp - cyp) / ry, (xp - cxp) / rx);
    let da = Math.atan2((-yp - cyp) / ry, (-xp - cxp) / rx) - a1;
    if (fs && da < 0) da += 2 * Math.PI; if (!fs && da > 0) da -= 2 * Math.PI;
    const N = Math.ceil(Math.abs(da) / (Math.PI / 2) - 1e-9), s = da / N, h = 4 / 3 * Math.tan(s / 4), out = [];
    const pt = (u, v) => [cx + rx * u * co - ry * v * si, cy + rx * u * si + ry * v * co];
    for (let j = 0; j < N; j++) {
        const a = a1 + j * s, b = a + s;
        const p = pt(Math.cos(a) - h * Math.sin(a), Math.sin(a) + h * Math.cos(a));
        const q = pt(Math.cos(b) + h * Math.sin(b), Math.sin(b) - h * Math.cos(b));
        out.push(['C', ...p, ...q, ...(j === N - 1 ? [x2, y2] : pt(Math.cos(b), Math.sin(b)))]);
    }
    return out;
}

// ---- la Ciukotka scavalca il bordo destro: i pezzi di sinistra tornano a est
// (+1200) e si saldano alla terraferma lungo la cucitura.
function ricuci(segs) {
    const subs = [];
    segs.forEach(s => { if (s[0] === 'M') subs.push([]); subs[subs.length - 1].push(s); });
    subs.forEach(sub => { if (sub[0][1] < 100) sub.forEach(s => { for (let j = 1; j < s.length; j += 2) s[j] += 1200; }); });
    return subs;
}

function trasforma(d, id) {
    let segs = leggi(d), subs = null;
    if (id === 'Chukotka') { subs = ricuci(segs); segs = saldate(subs); }
    const f = v => String(+v.toFixed(2));
    let out = '', px = 0, py = 0;
    segs.forEach(s => {
        if (s[0] === 'Z') { out += 'Z'; return; }
        const q = [];
        if (s[0] === 'L') {
            // i tratti lunghi si spezzano, altrimenti resterebbero dritti dove
            // i vicini si curvano
            const k = Math.ceil(Math.hypot(s[1] - px, s[2] - py) / 3) || 1;
            for (let j = 1; j < k; j++) q.push('L' + warp(px + (s[1] - px) * j / k, py + (s[2] - py) * j / k, id).map(f).join(' '));
        }
        const p = [];
        for (let j = 1; j < s.length; j += 2) p.push(...warp(s[j], s[j + 1], id));
        out += q.join('') + s[0] + p.map(f).join(' ');
        px = s[s.length - 2]; py = s[s.length - 1];
    });
    return out;
}

// Unisce due anelli che si toccano lungo x = 1200: ognuno si apre sul suo
// tratto di cucitura e i due si percorrono di seguito.
function saldate(subs) {
    const SEAM = 1200, EPS = 0.35;
    const chiudi = sub => {           // anello di soli segmenti, senza M e Z
        let [, x, y] = sub[0]; const st = [x, y], ring = [];
        sub.slice(1).forEach(s => { if (s[0] !== 'Z') { ring.push({ a: [x, y], s }); x = s[s.length - 2]; y = s[s.length - 1]; } });
        if (Math.hypot(x - st[0], y - st[1]) > 1e-6) ring.push({ a: [x, y], s: ['L', st[0], st[1]] });
        return ring;
    };
    const fine = g => [g.s[g.s.length - 2], g.s[g.s.length - 1]];
    // la cucitura può essere spezzata in più segmenti: si prende tutta la fila
    // (l'anello va ruotato se comincia proprio lì)
    const su = g => Math.abs(g.a[0] - SEAM) < EPS && Math.abs(fine(g)[0] - SEAM) < EPS;
    const cuc = ring => {
        if (!ring.some(su)) return null;
        while (su(ring[0])) ring.push(ring.shift());
        let best = null;
        for (let i = 0; i < ring.length; i++) if (su(ring[i])) {
            let k = i; while (k + 1 < ring.length && su(ring[k + 1])) k++;
            const y0 = ring[i].a[1], y1 = fine(ring[k])[1], h = Math.abs(y1 - y0);
            if (h > 0.3 && (!best || h > best.h)) best = { i, k, h, y: (y0 + y1) / 2 };
            i = k;
        }
        return best;
    };
    const rings = subs.map(s => ({ s, r: chiudi(s) })).map(o => ({ ...o, c: cuc(o.r), x: o.s[0][1] }));
    const usati = new Set(), out = [];
    rings.forEach((A, i) => {
        if (usati.has(i)) return;
        const j = A.c ? rings.findIndex((B, k) => k > i && !usati.has(k) && B.c && Math.abs(B.c.y - A.c.y) < 1.5) : -1;
        if (j < 0) { out.push(...A.s); return; }
        const B = rings[j]; usati.add(j);
        const gira = o => o.r.slice(o.c.k + 1).concat(o.r.slice(0, o.c.i));
        const a = gira(A), b = gira(B);
        console.log('  cucitura saldata a y =', A.c.y.toFixed(1), 'alta', A.c.h.toFixed(1));
        out.push(['M', ...a[0].a], ...a.map(g => g.s), ['L', ...b[0].a], ...b.map(g => g.s), ['Z']);
    });
    return out;
}

const [, , src, dst] = process.argv;
if (!src) { console.error('Uso: node scripts/accorcia-nord.js <mappa originale> [uscita]'); process.exit(1); }
let txt = fs.readFileSync(src, 'utf8'), n = 0;
if (txt.includes(SEGNO)) { console.error('Questa mappa è già accorciata: serve l\'originale.'); process.exit(1); }
txt = txt.replace(/<path\b[^>]*>/g, tag => {
    const id = (tag.match(/\bid="([^"]*)"/) || [])[1];
    if (!id || !/class="state"/.test(tag)) return tag;
    return tag.replace(/(\sd=")([^"]*)"/, (m, a, d) => {
        // chi non viene toccato resta byte per byte com'era
        const mosso = leggi(d).some(s => { for (let j = 1; j < s.length; j += 2) { const w = warp(s[j], s[j + 1], id); if (Math.abs(w[0] - s[j]) + Math.abs(w[1] - s[j + 1]) > 0.004) return true; } return false; });
        if (!mosso) return m;
        n++; return a + trasforma(d, id) + '"';
    });
});
txt = txt.replace('<g id="map-group"', SEGNO + '<g id="map-group"');
fs.writeFileSync(dst || path.join(__dirname, '..', 'src', 'data', 'embedded_map.js'), txt);
console.log(n + ' province spostate, ' + Math.round(txt.length / 1024) + ' KB');
