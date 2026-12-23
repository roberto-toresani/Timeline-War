// Test del modulo puro js/naval-routes.js — node scripts/test-naval-routes.js
'use strict';
const assert = require('assert');
const N = require('../src/js/naval-routes.js');
const eq = assert.deepStrictEqual;

// Percorsi e snodi attraversati
eq(N.path('levante', 'Holland', 'Beira').snodi, []);
eq(N.path('levante', 'Holland', 'Crimea').snodi, ['gibilterra', 'messina', 'bosforo']);
eq(N.path('levante', 'Holland', 'Crimea').prov.length, 12);
eq(N.path('levante', 'Venetia', 'Lower_Egypt').snodi, [], 'dal bivio non si passa Messina');
eq(N.path('levante', 'Lower_Egypt', 'Crimea').snodi, ['bosforo']);
eq(N.path('spezie', 'Kenya', 'Gujarat').snodi, [], 'Kenya sta fuori da Bab el-Mandeb');
eq(N.path('spezie', 'Upper_Egypt', 'Basra').snodi, ['bab', 'hormuz']);
eq(N.path('seta', 'Bombay', 'Kansai').snodi, ['malacca']);
eq(N.path('boreale', 'Uusimaa', 'East_Anglia').snodi, ['oresund']);
// Mercato su una sponda: sta nello snodo, non lo attraversa
eq(N.path('levante', 'Sicily', 'Catalonia').snodi, []);
eq(N.path('levante', 'Sicily', 'Crete').snodi, []);
eq(N.path('levante', 'Sicily', 'Calabria').prov, ['Sicily', 'Calabria']);
eq(N.path('levante', 'Holland', 'Uusimaa'), null);
eq(N.routesAt('Holland'), ['boreale', 'levante']);
eq(N.routesAt('Lazio'), []);

// Prezzi: tre gradini, scambio mai peggiore della banca
const lotto = (res, n, accetta) => ({ rotta: 'seta', tipo: 'lotto', res, n, accetta: accetta || [], turno: 1 });
const ordine = (res, n) => ({ rotta: 'seta', tipo: 'ordine', res, n, turno: 1 });
const p = (voci, acq, t) => N.market('seta', 'grano', voci, acq, t || 1).prezzo;
eq(p([]), 150);
eq(p([lotto('grano', 3)]), 100);
eq(p([lotto('grano', 3), ordine('grano', 3)]), 150);
eq(p([ordine('grano', 2)]), 200);
eq(p([lotto('legno', 3, ['grano'])]), 200);
eq(p([], [{ rotta: 'seta', res: 'grano', n: 2, turno: 1 }], 3), 200, 'acquisto ancora in memoria');
eq(p([], [{ rotta: 'seta', res: 'grano', n: 2, turno: 1 }], 4), 150, 'acquisto dimenticato');
eq(p([Object.assign(lotto('grano', 9), { rotta: 'levante' })]), 150, 'le rotte non si mescolano');
assert.ok(N.PREZZI.rara / N.PREZZI.abbondante <= 2);

// Pagamenti
eq(N.payment(450, 'monete'), { res: null, n: 0, monete: 450 });
eq(N.payment(200, 'legno', 100), { res: 'legno', n: 2, monete: 0 });
eq(N.payment(150, 'legno', 100), { res: 'legno', n: 1, monete: 50 });
eq(N.payment(100, 'legno', 200), null);

// Dazi
eq(N.toll(100, null), 100);
eq(N.toll(100, 'commercio'), 50);
eq(N.toll(50, 'commercio'), 0);
eq(N.toll(100, 'alleanza'), 0);
eq(N.toll(100, 'suo'), 0);
eq(N.toll(undefined, null), 0);

// Visione: 3 turni
const vis = [{ prov: ['Crete'], turno: 5 }];
eq([5, 7, 8, 4].map(t => N.vision(vis, t).size), [1, 1, 0, 0]);
eq([1, 3, 4].map(t => N.expired({ turno: 1 }, t)), [false, false, true]);

// Ogni provincia esiste sulla mappa
const geo = require('fs').readFileSync(__dirname + '/../src/data/geografia.js', 'utf8');
Object.keys(N.ROTTE).forEach(r => N.provincesOf(r).forEach(id => assert.ok(geo.includes('"' + id + '"'), id)));
console.log('naval-routes: tutto a posto');
