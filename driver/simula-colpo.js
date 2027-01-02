// Il caso della recensione: al turno 6 l'Inghilterra si ritrova in mano la
// Capitale di Francia e due province a testa di altri regni, con N uomini.
// In quanti turni se le riprendono? Uso: node simula-colpo.js [semi] [uomini=1]
'use strict';
const puppeteer = require('puppeteer');
const SEMI = (process.argv[2] || '1,2,3,4').split(',').map(Number), UOMINI = Number(process.argv[3]) || 1;
const CHI = 'Regno di Inghilterra', INIZIO = 6, FINE = 11, AVVIO = Date.now();
const ALTRI = ['Impero Persiano', 'Impero Bizantino', "Gran Ducato di Mosca", 'Ducato di Ungheria'];
const URL = 'http://localhost:5500/_dev-sim-solo.html?local=1&difficile=1&spavaldo=' + encodeURIComponent(CHI) + (process.env.SIM_EXTRA || '');
async function una(seme) {
    const b = await puppeteer.launch({ headless: true, args: ['--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
    try {
        const p = await b.newPage();
        p.on('pageerror', e => console.error('[' + seme + ']', e.message));
        await p.goto(URL, { waitUntil: 'load', timeout: 60000 });
        await p.waitForFunction('window.SIM && window.SIM.ready', { timeout: 60000 });
        await p.evaluate(s => window.SIM.setup(s).then(() => 1), seme);
        const fino = async t => { let st; do { st = await p.evaluate(t => window.SIM.runTo(t, 5000), t); } while (st.turn < t && !st.error && Date.now() - AVVIO < 60000); return st; };
        await fino(INIZIO);
        const prese = await p.evaluate((f, a, n) => window.SIM.colpo(f, a, n), 'Regno di Francia', ALTRI, UOMINI);
        const quando = {};
        let st;
        for (let t = INIZIO + 1; t <= FINE; t++) {
            st = await fino(t);
            await p.evaluate(() => { const S = window.SIM, R = window.Risiko, c = S.prese.find(x => x.capitale); if (!c) return;
                const E = R.engine, f = R.players().find(x => x.name === c.da);
                (S.diarioCap = S.diarioCap || []).push('T' + R.turn() + ' cap:' + E.owner(E.path(c.id)).slice(-8) + '/' + R.countPiece(E.path(c.id), 'soldato') +
                    ' accanto:' + Array.from(E.landNeighbors(c.id)).filter(n => E.owner(E.path(n)) === c.da).map(n => R.countPiece(E.path(n), 'soldato')).join('+') +
                    ' prov:' + R.ownedPaths(c.da).length + ' bot:' + f.bot); });
            (await p.evaluate(() => window.SIM.chiTiene())).forEach(x => { if (!quando[x.id] && x.ora === x.da) quando[x.id] = t - INIZIO; });
        }
        const mancate = process.env.PERCHE ? await p.evaluate(() => { const R = window.Risiko, E = R.engine;
            return window.SIM.chiTiene().filter(x => x.ora !== x.da).map(x => { const pl = R.players().find(q => q.name === x.da);
                const acc = Array.from(E.landNeighbors(x.id)).filter(n => E.owner(E.path(n)) === x.da);
                const sp = R.players().find(q => q.name === window.__simSpavaldo);
                return [x.da.split(' ').pop(), x.id, 'tiene:' + x.ora + '/' + R.countPiece(E.path(x.id), 'soldato'), 'accanto:' + acc.map(n => R.countPiece(E.path(n), 'soldato')).join('+'),
                    'prov:' + R.ownedPaths(x.da).length, 'uomini:' + R.ownedPaths(x.da).map(q => R.countPiece(q, 'soldato')).join(','), pl.bot, 'patto:' + window.Diplomacy.grantsNonAggression(pl, sp),
                    'attacchi:' + (sp.aggressioni || []).filter(a => a.prov === x.id).length, 'fedeStessa:' + (window.Bot.faithFamilyOf(pl) === window.Bot.faithFamilyOf(sp))].join(' '); }); }) : undefined;
        const diario = await p.evaluate(() => window.SIM.diarioCap || []);
        const cap = prese.find(x => x.capitale);
        const resto = prese.filter(x => !x.capitale);
        console.log(JSON.stringify({ seme, fino: st.turn, err: st.error, log: st.logTail.filter(l => /interrotto/.test(l)),
            capitale: cap ? cap.id + (quando[cap.id] ? ' ripresa dopo ' + quando[cap.id] + ' turni' : ' MAI') : 'non c\'era',
            altre: resto.filter(x => quando[x.id]).length + ' riprese su ' + resto.length, francia: process.env.PERCHE ? undefined : diario, mancate, inQuantiTurni: resto.map(x => quando[x.id] || '-').join(' ') }));
    } finally { await b.close(); }
}
Promise.all(SEMI.map(s => una(s).catch(e => console.log(JSON.stringify({ seme: s, errore: e.message })))));
