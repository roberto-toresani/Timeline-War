// ============================================================
// SIMULAZIONE DELLA CRESCITA — quanto in fretta si espandono i regni al
// Difficile? Tutti bot. Stampa le province medie per regno ai turni 10, 20, 30
// e quante ne hanno strappate ad altri regni.
// Uso (server locale su 5500): node simula-crescita.js [T=20] [semi=1,2,3] [bot.js alternativo]
// Il terzo argomento confronta un'altra versione di js/bot.js senza toccare src/.
// ============================================================
'use strict';
const puppeteer = require('puppeteer'), fs = require('fs');
const T = Number(process.argv[2]) || 20, SEMI = (process.argv[3] || '1,2,3').split(',').map(Number);
const ALT = process.argv[4] ? fs.readFileSync(process.argv[4], 'utf8') : null;
const AVVIO = Date.now(), LIMITE = (Number(process.env.SIM_LIMITE) || 65) * 1000;
async function una(seme) {
    const b = await puppeteer.launch({ headless: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
    try {
        const p = await b.newPage();
        p.on('pageerror', e => console.error('[' + seme + ']', e.message));
        await p.setCacheEnabled(false);
        if (ALT) {
            await p.setRequestInterception(true);
            p.on('request', r => /\/js\/bot\.js/.test(r.url())
                ? r.respond({ contentType: 'text/javascript; charset=utf-8', body: ALT }) : r.continue());
        }
        await p.goto('http://localhost:5500/_dev-sim-solo.html?local=1' + (process.env.NORMALE ? '' : '&difficile=1'), { waitUntil: 'load', timeout: 60000 });
        await p.waitForFunction('window.SIM && window.SIM.ready', { timeout: 60000 });
        await p.evaluate(s => window.SIM.setup(s).then(() => 1), seme);
        let st;
        do { st = await p.evaluate(t => window.SIM.runTo(t, 4000), T); } while (!st.done && !st.error && st.turn < T && Date.now() - AVVIO < LIMITE);
        return await p.evaluate(s => ({ seme: s, fino: window.Risiko.turn(), err: window.SIM.error,
            log: window.SIM.log.filter(l => /interrotto/.test(l)).slice(0, 2),
            prov: window.SIM.data.map(d => ({ t: d.turn, r: d.players.map(x => [x.name, x.prov]) })),
            capitali: window.Risiko.players().reduce((n, q) => n + (q.rancore || []).filter(g => g.peso >= 3).length, 0),
            prese: window.Risiko.players().reduce((n, q) => n + (q.aggressioni || []).filter(a => a.esito === 'presa').length, 0) }), seme);
    } finally { await b.close(); }
}
Promise.all(SEMI.map(s => una(s).catch(e => ({ seme: s, errore: e.message })))).then(r => {
    const ok = r.filter(x => !x.errore), nomi = {};
    r.forEach(x => console.log('seme ' + x.seme + ': ' + (x.errore || 'turno ' + x.fino + ', province strappate fra regni (memoria) ' + x.prese + ', Capitali perdute ' + x.capitali + (x.err ? ' ERR ' + x.err : '') + x.log.join(' '))));
    const turni = [10, 15, 20, 30].filter(t => ok.every(x => x.prov.some(d => d.t === t)));
    ok.forEach(x => x.prov.filter(d => turni.includes(d.t)).forEach(d => d.r.forEach(([n, v]) => { ((nomi[n] = nomi[n] || {})[d.t] = nomi[n][d.t] || []).push(v || 0); })));
    const m = a => a ? (a.reduce((s, v) => s + v, 0) / a.length).toFixed(1) : '-';
    console.log('regno'.padEnd(26) + turni.map(t => ('T' + t).padStart(7)).join(''));
    Object.keys(nomi).forEach(n => console.log(n.padEnd(26) + turni.map(t => m(nomi[n][t]).padStart(7)).join('')));
});
