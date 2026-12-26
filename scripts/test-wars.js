// Test dei premi di guerra (js/wars.js) — node scripts/test-wars.js
'use strict';
const assert = require('assert');
require('../src/js/wars.js');
const W = globalThis.Wars;
const war = (prese, extra) => Object.assign({
    dal: 10, aggr: 'a', dif: 'b', premi: true, prese: { A: prese, B: [] }, fine: null,
    membri: [
        { id: 'a', lato: 'A', capo: true, dal: 10, ritiro: null },
        { id: 'b', lato: 'B', capo: true, dal: 10, ritiro: null },
        { id: 'c', lato: 'A', capo: false, dal: 10, entrato: 11, ritiro: null },
        { id: 'd', lato: 'B', capo: false, dal: 10, entrato: 11, ritiro: 12 },
        { id: 'e', lato: 'B', capo: false, dal: 10, entrato: null, ritiro: null }
    ]
}, extra);
const esito = (w, vince, tipo, t) => Object.fromEntries(W.prestigeOutcome(w, vince, tipo, t).map(x => [x.id, x.punti]));
const due = ['p1', 'p2'];

assert.deepStrictEqual(esito(war(due), 'A', 'resa', 12), { a: 5, c: 2, b: -2, d: -1 }, 'vittoria piena');
assert.deepStrictEqual(esito(war(due), 'A', 'resa', 11), { a: 1, c: 1, b: -2, d: -1 }, 'troppo presto');
assert.deepStrictEqual(esito(war(['p1']), 'A', 'resa', 15), { a: 1, c: 1, b: -2, d: -1 }, 'una provincia sola');
assert.deepStrictEqual(esito(war(due), 'B', 'resa', 15), { b: 1, a: -2, c: -1 }, 'il ritirato non vince');
assert.deepStrictEqual(esito(war([]), 'A', 'riscatto', 11), { a: 1, c: 1, b: -1 }, 'riscatto');
assert.deepStrictEqual(esito(war(due), 'A', 'trattato', 12), { a: 2, c: 2 }, 'pace negoziata');
assert.deepStrictEqual(esito(war([]), 'A', 'trattato', 15), {}, 'pace comprata');
assert.deepStrictEqual(esito(war(due), null, 'resa', 12), {}, 'pace bianca');
assert.deepStrictEqual(esito(war(due, { premi: undefined }), 'A', 'resa', 12), {}, 'guerra vecchia');

assert.ok(W.takesInWar(war([]), 'a', 'b'));
assert.ok(W.takesInWar(war([]), 'e', 'a'), 'lo schierato entra con questo attacco');
assert.ok(!W.takesInWar(war([]), 'a', 'e'), 'nemico mai entrato');
assert.ok(!W.takesInWar(war([]), 'a', 'd'), 'nemico ritirato');
assert.ok(!W.takesInWar(war([]), 'a', 'c'), 'stesso lato');
assert.ok(!W.takesInWar(war([], { premi: undefined }), 'a', 'b'), 'guerra vecchia');
// Conteggio: guerra vecchia, senza `prese`, ricostruita dalle aggressioni
const g = (chi, prov, turno, esito) => ({ chi, prov, turno, esito: esito || 'presa' });
const regni = agg => [{ id: 'a', name: 'AA', aggressioni: agg.a || [] }, { id: 'b', name: 'BB', aggressioni: agg.b || [] },
    { id: 'z', name: 'ZZ', aggressioni: [] }];
const vecchia = war([], { premi: undefined, prese: undefined });
assert.deepStrictEqual(W.takesOf(vecchia, regni({ b: [g('AA', 'p1', 10), g('AA', 'p1', 12), g('AA', 'p2', 9),
    g('AA', 'p3', 12, 'respinto'), g('ZZ', 'p4', 12)], a: [g('BB', 'p1', 11)] })), { A: ['p1'], B: ['p1'] });
assert.deepStrictEqual(W.takesOf(war(['p9'], { prima: ['AA|p1'] }), regni({ b: [g('AA', 'p1', 10), g('AA', 'p2', 10)] })),
    { A: ['p9', 'p2'], B: [] }, 'prese prima della dichiarazione');
console.log('test-wars: ok');
