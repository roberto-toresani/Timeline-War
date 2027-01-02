// ============================================================
// SIMULAZIONI DEL SINGLE PLAYER — partite intere di soli bot (1000 → 1799)
// ------------------------------------------------------------
// Apre src/_dev-sim-solo.html (?local=1: niente Firebase) in un Chrome headless,
// gioca N partite seminate fino al turno 80 e ne misura l'esito:
//  - a CONQUISTA: quanti regni dei 13 restano in piedi, se uno solo vince prima;
//  - a OBIETTIVI: chi tocca per primo 50 Prestigio e quando;
//  - chi è in testa nel 1799 (province / Prestigio) se nessuno ha vinto.
// I bot non sanno quale vittoria è stata scelta: una partita vale per entrambe.
//
// Uso (col server locale acceso su 5500):
//   node simula-solo.js [partite=10] [parallele=3] [seme iniziale=1] [vecchi]
// `vecchi` = bot senza le aperture del single player (per il confronto prima/dopo).
// Scrive il resoconto JSON in salvataggi/simulazioni-solo-<data>.json (git-ignored).
// ============================================================
'use strict';
const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

const N = Number(process.argv[2]) || 10;
const PAR = Number(process.argv[3]) || 3;
const SEME0 = Number(process.argv[4]) || 1;
const VECCHI = process.argv[5] === 'vecchi';
const URL = (process.env.SIM_URL || 'http://localhost:5500/_dev-sim-solo.html?local=1') + (VECCHI ? '&vecchi=1' : '');
const PRESTIGIO_VITTORIA = 50;
const ULTIMO = 80;
const REGNI = ['Regno di Inghilterra', 'Impero Persiano', 'Sacro Romano Impero', 'Regno di Francia',
    'Impero di Spagna', "Gran Ducato di Mosca", 'Ducato di Polonia', 'Impero Bizantino', 'Ducato di Ungheria',
    'Emirato dei Mori', 'Sultanato Selgiuchide', 'Regno di Portogallo', 'Regno di Bulgaria'];

// Un Chrome per partita: più pagine nello stesso Chrome condividono il processo
// e si bloccano a vicenda (il primo lotto a 4 è andato in timeout).
function lancia() {
    return puppeteer.launch({ headless: true, protocolTimeout: 1800000,
        args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
}
async function unaPartita(seme) {
    const browser = await lancia();
    try { return await giocala(browser, seme); } finally { await browser.close(); }
}
async function giocala(browser, seme) {
    const page = await browser.newPage();
    page.on('pageerror', e => console.error(`[seme ${seme}] errore pagina:`, e.message));
    await page.goto(URL, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction('window.SIM && window.SIM.ready', { timeout: 120000 });
    const s = await page.evaluate(seed => window.SIM.setup(seed).then(r => ({ ready: r.ready })), seme);
    if (!s.ready) throw new Error('setup fallito');
    const t0 = Date.now();
    let st;
    do {
        st = await page.evaluate(() => window.SIM.runTo(81, 20000));
        if (st.error) throw new Error(st.error);
    } while (!st.done);
    // Solo quel che serve: per turno, regno → province, Prestigio, eliminato.
    const storia = await page.evaluate(() => window.SIM.data.map(d => ({
        turn: d.turn,
        p: d.players.map(x => [x.name, x.prov, x.prestigio, x.eliminato ? 1 : 0])
    })));
    // Obiettivi: quanti punti per ciclo e per tier (dall'archivio dei cicli chiusi).
    const obiettivi = await page.evaluate(() => window.Risiko.players().map(p => ({
        name: p.name,
        cicli: (p.obiettiviStorico || []).map(c => ({ ciclo: c.ciclo, punti: c.punti,
            items: (c.items || []).map(i => [i.tier, i.titolo, i.completato ? 1 : 0]) }))
    })));
    await page.close();
    return { seme, secondi: Math.round((Date.now() - t0) / 1000), storia, obiettivi };
}

function esito(g) {
    const vivi = t => g.storia.find(d => d.turn === t);
    let conquista = null, obiettivi = null;
    for (const d of g.storia) {
        const inPiedi = d.p.filter(x => REGNI.includes(x[0]) && x[1] > 0 && !x[3]);
        // conquista: un solo regno in piedi, e i tre nati dopo sono già nati (turno ≥ 12)
        if (!conquista && d.turn >= 12 && inPiedi.length === 1) conquista = { turno: d.turn, regno: inPiedi[0][0] };
        const top = d.p.filter(x => REGNI.includes(x[0]) && x[2] >= PRESTIGIO_VITTORIA).sort((a, b) => b[2] - a[2])[0];
        if (!obiettivi && top) obiettivi = { turno: d.turn, regno: top[0], prestigio: top[2] };
    }
    const fine = g.storia[g.storia.length - 1];
    const inPiedi = fine.p.filter(x => REGNI.includes(x[0]) && x[1] > 0 && !x[3]).sort((a, b) => b[1] - a[1]);
    const perPrestigio = fine.p.filter(x => REGNI.includes(x[0])).sort((a, b) => b[2] - a[2]);
    return {
        seme: g.seme, secondi: g.secondi, turnoFinale: fine.turn,
        conquista: conquista || { turno: null, regno: inPiedi[0] && inPiedi[0][0], aiPunti: true },
        regniInPiedi1799: inPiedi.length,
        classificaProvince: inPiedi.slice(0, 5).map(x => `${x[0]} ${x[1]}`),
        obiettivi: obiettivi || { turno: null, regno: perPrestigio[0][0], prestigio: perPrestigio[0][2], aiPunti: true },
        classificaPrestigio: perPrestigio.slice(0, 5).map(x => `${x[0]} ${x[2]}`)
    };
}

(async () => {
    const semi = Array.from({ length: N }, (_, i) => SEME0 + i);
    const partite = [];
    let prossimo = 0;
    async function operaio() {
        while (prossimo < semi.length) {
            const seme = semi[prossimo++];
            try {
                const g = await unaPartita(seme);
                partite.push(g);
                const e = esito(g);
                console.log(`seme ${seme} (${e.secondi}s): conquista ${e.conquista.turno ? 'T' + e.conquista.turno + ' ' + e.conquista.regno : 'ai punti → ' + e.conquista.regno} · in piedi nel 1799: ${e.regniInPiedi1799} · obiettivi ${e.obiettivi.turno ? 'T' + e.obiettivi.turno + ' ' + e.obiettivi.regno : 'ai punti → ' + e.obiettivi.regno + ' ' + e.obiettivi.prestigio}`);
            } catch (err) { console.error(`seme ${seme}: ${err.message}`); }
        }
    }
    await Promise.all(Array.from({ length: PAR }, operaio));
    const esiti = partite.map(esito);
    const dir = path.join(__dirname, '..', 'salvataggi');
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
    const file = path.join(dir, `simulazioni-solo-${new Date().toISOString().slice(0, 10)}-s${SEME0}${VECCHI ? '-vecchi' : ''}.json`);
    fs.writeFileSync(file, JSON.stringify({ esiti, partite }, null, 1));
    console.log('\nresoconto:', file);
})();
