// Scrive src/data/geografia.js: la geografia della mappa già calcolata.
//
//   node scripts/genera-geografia.js           rigenera il file
//   node scripts/genera-geografia.js --check   dice solo se è aggiornato
//
// VA RILANCIATO quando cambia data/embedded_map.js, o un algoritmo/costante di
// map-anchors.js, sea-routes.js (griglia, mari, portate) o del posto delle
// risorse e dei confini in app.js. Poi si alza ?v= di data/geografia.js in
// index.html e play.html. Usa il Chrome headless del motore (driver/).
const fs = require('fs'), path = require('path'), http = require('http');
const puppeteer = require('../driver/node_modules/puppeteer');
const SRC = path.join(__dirname, '..', 'src'), OUT = path.join(SRC, 'data', 'geografia.js');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

(async () => {
    const server = http.createServer((q, r) => {
        const f = path.join(SRC, decodeURIComponent(q.url.split('?')[0]));
        if (!f.startsWith(SRC) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404); return r.end(); }
        r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
        fs.createReadStream(f).pipe(r);
    }).listen(0, '127.0.0.1');
    await new Promise(ok => server.once('listening', ok));
    const browser = await puppeteer.launch({ headless: 'new' });
    try {
        const page = await browser.newPage();
        await page.goto('http://127.0.0.1:' + server.address().port + '/index.html?local=1&nogeo=1');
        await page.waitForFunction(() => window.Risiko && Risiko.neighborsReady() &&
            SeaRoutes.isReady(document.querySelector('#map-group').ownerSVGElement), { timeout: 60000 });
        const dump = await page.evaluate(() => JSON.stringify(Risiko.geoDump()));
        // Mai scrivere una geografia con le pedine fuori dalle province: se il test
        // "punto dentro la provincia" non funziona in questo Chrome, ci si ferma qui.
        const rotto = await page.evaluate(d => {
            const svg = document.querySelector('#map-group').ownerSVGElement;
            const dentro = (el, x, y) => {
                const p = svg.createSVGPoint(); p.x = x; p.y = y;
                return el.isPointInFill(p);
            };
            const g = JSON.parse(d);
            return {
                fuori: g.ids.filter((id, i) => g.landAnchor[i] &&
                    !dentro(document.getElementById(id), g.landAnchor[i][0], g.landAnchor[i][1])),
                approdi: g.seaAnchor.filter(Boolean).length
            };
        }, dump);
        if (rotto.fuori.length || !rotto.approdi) {
            throw new Error('geografia sbagliata, non scritta: ' + rotto.fuori.length +
                ' pedine fuori provincia (' + rotto.fuori.slice(0, 5).join(', ') + '), ' + rotto.approdi + ' approdi');
        }
        const out = '// GENERATO da scripts/genera-geografia.js — non modificare a mano.\nconst GEO_DATA = ' + dump + ';\n';
        const old = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r/g, '') : '';
        if (old === out) console.log('geografia.js è aggiornato.');
        else if (process.argv.includes('--check')) { console.error('geografia.js NON è aggiornato: rigenerarlo.'); process.exitCode = 1; }
        else { fs.writeFileSync(OUT, out); console.log('Scritto', OUT, Math.round(out.length / 1024) + ' KB. Alzare ?v= in index.html e play.html.'); }
    } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exit(1); });
