// ============================================================
// PROVA DEGLI OBIETTIVI DI CHI ANTICIPA LA STORIA (js/objectives-solo.js).
// Porta una partita a fine ciclo I, regala ad alcuni regni terre fuori dal loro
// secolo e stampa gli obiettivi che ricevono; poi genera TUTTI i cicli II-VIII
// di tutti i regni cercando errori e testi rotti.
// Uso (server locale su 5500): node prova-anticipo.js
// ============================================================
'use strict';
const puppeteer = require('puppeteer');
const CASI = [
    ['Regno di Inghilterra', []],
    ['Regno di Inghilterra', ['Normandy', 'Brittany', 'Picardy', 'Maine_Anjou', 'Poitou']],
    ['Regno di Inghilterra', ['Normandy', 'Brittany', 'Picardy', 'Maine_Anjou', 'Poitou', 'Guyenne', 'Flanders', 'Holland', 'Aragon']],
    ['Regno di Francia', ['Aragon', 'Catalonia', 'Valencia', 'Andalusia', 'Galicia']]
];
async function una([nome, terre]) {
    const b = await puppeteer.launch({ headless: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
    try {
        const p = await b.newPage(); const err = [];
        p.on('pageerror', e => err.push(e.message));
        await p.setCacheEnabled(false);
        await p.goto('http://localhost:5500/_dev-sim-solo.html?local=1&difficile=1', { waitUntil: 'load' });
        await p.waitForFunction('window.SIM && window.SIM.ready');
        await p.evaluate(() => window.SIM.setup(1).then(() => 1));
        let st; const vai = async t => { do { st = await p.evaluate(t => window.SIM.runTo(t, 4000), t); } while (!st.done && !st.error && st.turn < t); };
        await vai(10);
        const mancano = await p.evaluate((nome, terre) => {
            const E = window.Risiko.engine, no = [];
            terre.forEach(id => { const e = E.path(id); if (!e) { no.push(id); return; } E.setOwner(e, nome); });
            const O = window.Objectives, g = O.generate; window.__ctx = {};
            O.generate = function (n, c, o) { window.__ctx[n] = [c, o]; return g.apply(this, arguments); };
            return no;
        }, nome, terre);
        await vai(11);
        return await p.evaluate((nome, mancano) => {
            const q = window.Risiko.players().find(x => x.name === nome), a = q.obiettiviCiclo, rotti = []; let n = 0, conAnt = 0;
            Object.keys(window.__ctx).forEach(k => {
                const [c, o] = window.__ctx[k];
                for (let cic = 2; cic <= 8; cic++) for (const punti of [0, 6, 8, 10]) {
                    try {
                        const r = window.ObiettiviSolo.generate(k, c, Object.assign({}, o, { ciclo: cic, esito: { punti, puntiMax: 10, province: 12, provincePrec: 6 } }));
                        if (!r) continue; n++; if (r.anticipo) conAnt++;
                        r.items.forEach(i => { if (/undefined|NaN|null/.test(i.descrizione + i.check + i.titolo) || !(i.soglia >= 0)) rotti.push(k + ' ' + cic + ': ' + i.descrizione + ' | ' + i.check); });
                        const ev = window.Objectives.evaluate(r, c);
                        if (!ev) rotti.push(k + ' ' + cic + ' non valutabile');
                    } catch (e) { rotti.push(k + ' ' + cic + ': ' + e.message); }
                }
            });
            const ev = window.Objectives.evaluate(a, window.__ctx[nome][0]);
            return nome + ' province ' + window.Risiko.engine.ownedPaths(nome).length + ' ciclo ' + a.ciclo + ' anticipo ' + a.anticipo + ' grado ' + a.grado + (mancano.length ? ' ID INESISTENTI ' + mancano : '') +
                a.items.map(i => '\n  [' + i.tier + '] ' + i.titolo + ' — ' + i.descrizione + '\n      ' + i.check).join('') +
                '\n  valutazione: ' + JSON.stringify(ev).slice(0, 500) + '\n  generati ' + n + ' (con anticipo ' + conAnt + '), rotti ' + rotti.length + ' ' + rotti.slice(0, 4).join(' ## ');
        }, nome, mancano) + (err.length ? '\n  ERRORI ' + err.slice(0, 3) : '');
    } finally { await b.close(); }
}
Promise.all(CASI.map(c => una(c).catch(e => c[0] + ' FALLITO ' + e.message))).then(r => console.log(r.join('\n\n')));
