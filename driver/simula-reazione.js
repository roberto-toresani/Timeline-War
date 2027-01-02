// ============================================================
// SIMULAZIONE DELLA REAZIONE — i regni IA si difendono da chi dilaga?
// L'Inghilterra imita il giocatore spavaldo (conquista e lascia 1 uomo); gli
// altri giocano al livello Difficile. Misura, fino al turno T:
//   province dell'Inghilterra, attacchi subiti, province perse, province
//   riprese dal vecchio padrone, occasioni colte (bot con 5+ uomini accanto a
//   una sua provincia con 1-2), Capitali prese e riprese.
// Uso (server locale su 5500): node simula-reazione.js [T=40] [semi=1,2,3,4] [regno]
// ============================================================
'use strict';
const puppeteer = require('puppeteer');
const T = Number(process.argv[2]) || 40;
const SEMI = (process.argv[3] || '1,2,3,4').split(',').map(Number);
const AVVIO = Date.now(), LIMITE = (Number(process.env.SIM_LIMITE) || 65) * 1000;   // oltre, si danno i risultati parziali
const CHI = process.argv[4] || 'Regno di Inghilterra';
const URL = (process.env.SIM_URL || 'http://localhost:5500/_dev-sim-solo.html') + '?local=1&difficile=1&spavaldo=' + encodeURIComponent(CHI);
async function una(seme) {
    const b = await puppeteer.launch({ headless: true, protocolTimeout: 600000,
        args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
    try {
        const p = await b.newPage();
        p.on('pageerror', e => console.error('[' + seme + ']', e.message));
        await p.goto(URL, { waitUntil: 'load', timeout: 120000 });
        await p.waitForFunction('window.SIM && window.SIM.ready', { timeout: 120000 });
        await p.evaluate(s => window.SIM.setup(s).then(() => 1), seme);
        const t0 = Date.now();
        let st;
        do { st = await p.evaluate(t => window.SIM.runTo(t, 5000), T); } while (!st.done && !st.error && st.turn < T && Date.now() - AVVIO < LIMITE);
        return await p.evaluate((seme, chi, sec) => {
            const S = window.SIM, r = S.reaz;
            const prov = {}; S.data.forEach(d => { if (d.turn % 10 === 0) prov['T' + d.turn] = (d.players.find(x => x.name === chi) || {}).prov; });
            const fine = S.data[S.data.length - 1].players;
            return { seme, sec, fino: window.Risiko.turn(), err: S.error, log: S.log.filter(l => /interrotto/.test(l)).slice(0, 3), prov, attacchi: r.attacchi, perse: r.perse, riprese: r.riprese,
                occasioni: r.occasioni + ' → colte ' + r.colte,
                capitali: Object.values(r.capitali).map(c => c.da + ' T' + c.t + (c.ripresa ? ' ripresa T' + c.ripresa : ' persa')),
                altri: fine.filter(x => x.name !== chi && x.prov).map(x => x.name.split(' ').pop() + ' ' + x.prov).join(', '),
                obiettivi: (window.Risiko.players().find(x => x.name === chi).obiettiviStorico || []).map(c => c.punti) };
        }, seme, CHI, Math.round((Date.now() - t0) / 1000));
    } finally { await b.close(); }
}
Promise.all(SEMI.map(s => una(s).catch(e => ({ seme: s, errore: e.message })).then(x => console.log(JSON.stringify(x)))));
