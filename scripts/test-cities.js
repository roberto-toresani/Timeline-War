// Test del modulo puro js/cities.js — node scripts/test-cities.js
'use strict';
const assert = require('assert');
global.Popularity = require('../src/js/popularity.js');
const C = require('../src/js/cities.js');

// Mappa finta: ING-a-b-c-d catena di strade; ISOLA agganciata a d da un Veliero (w 4)
const owned = ['cap', 'a', 'b', 'c', 'd', 'isola', 'fuori'];
const roads = [{ a: 'cap', b: 'a' }, { a: 'a', b: 'b' }, { a: 'b', b: 'c' }, { a: 'c', b: 'd' }];
const dCap = C.distances(owned, roads, [{ a: 'isola', b: 'd', w: C.STEP_OCEAN }], 'cap');
assert.strictEqual(dCap.get('d'), 4);
assert.strictEqual(dCap.get('isola'), 8);
assert.ok(!dCap.has('fuori'), 'provincia scollegata fuori dalla rete');
const dNave = C.distances(owned, roads, [{ a: 'isola', b: 'd' }], 'cap');
assert.strictEqual(dNave.get('isola'), 6, 'arco di mare = 2 passi');

// Media: Capitale x2 — (5*2 + 3 + 1)/4 = 3.5 → 3 (per difetto)
assert.strictEqual(C.kingdomPopularity([{ capitale: true, totale: 5 }, { totale: 3 }, { totale: 1 }]), 3);
assert.strictEqual(C.kingdomPopularity([]), null);
// Solo Capitale
assert.strictEqual(C.kingdomPopularity([{ capitale: true, totale: 4 }]), 4);

// Fedeltà: base per distanza
assert.strictEqual(C.loyaltyBase(1), 4);
assert.strictEqual(C.loyaltyBase(3), 3);
assert.strictEqual(C.loyaltyBase(6), 2);
assert.strictEqual(C.loyaltyBase(9), 1);
assert.strictEqual(C.loyaltyBase(undefined), 1);
assert.strictEqual(C.loyalty({ capitale: true }).totale, 5);
// Colonia scollegata base 1, ma Generale + governo → 3: non si ribella
assert.strictEqual(C.loyalty({ steps: undefined, generale: true, governo: true, turn: 20 }).totale, 3);
// Popolarità: 5 → +1, 1 → -1, clamp 1-5
assert.strictEqual(C.loyalty({ steps: 1, popolarita: 5, generale: true, governo: true, turn: 20 }).totale, 5);
assert.strictEqual(C.loyalty({ steps: 9, popolarita: 1, turn: 20 }).totale, 1);
// Donativi: tetto +2
const don3 = [{ fino: 30 }, { fino: 30 }, { fino: 30 }];
assert.strictEqual(C.donativoBonus(don3, 25), 2);
assert.strictEqual(C.donativoBonus([{ fino: 10 }], 25), 0, 'scaduto');
assert.strictEqual(C.giveDonativo(don3.slice(0, 2), 25).ok, false);
assert.strictEqual(C.giveDonativo([], 25).donativi[0].fino, 29);
// Politica estrema
assert.strictEqual(C.loyalty({ steps: 8, politica: -2, turn: 20 }).totale, 2);
assert.strictEqual(C.loyalty({ steps: 1, politica: -2, turn: 20 }).totale, 3);
assert.strictEqual(C.loyalty({ steps: 8, politica: 2, turn: 20 }).totale, 1);
// Conquista: Fedeltà 1 per 2 turni, il conto della rivolta non parte
const conq = C.loyalty({ steps: 1, turn: 21, conquistataTurno: 20 });
assert.strictEqual(conq.totale, 1); assert.ok(conq.assestamento);
assert.strictEqual(C.loyalty({ steps: 1, turn: 22, conquistataTurno: 20 }).totale, 4);
assert.deepStrictEqual(C.revoltStep({ basso: 2 }, conq), { basso: 0, rivolta: false });
assert.strictEqual(C.taxFactor(1), 0.5); assert.strictEqual(C.taxFactor(2), 1);

// Costi donativi crescenti
assert.strictEqual(C.donativoCost('sussidio', 2).monete, 100);
assert.strictEqual(C.donativoCost('concessione', 1).unita, 2);
assert.strictEqual(C.donativoCost('concessione', 9).unita, 2, 'la concessione costa 2 a ogni distanza');
assert.strictEqual(C.donativoCost('sussidio', 8).monete, 300);
assert.strictEqual(C.donativoCost('sussidio', undefined).monete, 300);

// Rivolta: 3 turni di fila a Fedeltà ≤2; una risalita azzera
let st = { basso: 0 };
for (let i = 0; i < 2; i++) { st = C.revoltStep(st, { totale: 2 }); assert.ok(!st.rivolta); }
assert.ok(C.revoltStep(st, { totale: 1 }).rivolta);
assert.deepStrictEqual(C.revoltStep(st, { totale: 3 }), { basso: 0, rivolta: false });

// Demolizione
assert.strictEqual(C.demolish({ capitale: true }).ok, false);
assert.deepStrictEqual(C.demolish({}).rimborso, { monete: 300, argilla: 2 });

// Specializzazione: risorse nella rete della città entro 3 passi (la Capitale non c'entra)
const resourceOf = { a: 'grano', b: 'legno', c: 'pietra', d: 'argilla', isola: 'bestiame', fuori: 'sale' };
const dCity = C.distances(owned, roads, [], 'b');                  // città in b
const opt = C.specializationOptions({ cityId: 'b', cityDist: dCity, capitalDist: dCap, resourceOf });
assert.deepStrictEqual(opt.sort(), ['argilla', 'grano', 'legno', 'pietra'], 'a,b,c,d entro 3 passi; fuori e isola no');
// Colonia sull'isola: si specializza nella sua risorsa anche se l'arco oceanico (4) la isola
const dIsola = C.distances(owned, roads, [{ a: 'isola', b: 'd', w: 4 }], 'isola');
const optI = C.specializationOptions({ cityId: 'isola', cityDist: dIsola, capitalDist: dCap, resourceOf });
assert.deepStrictEqual(optI, ['bestiame'], 'solo la sua risorsa');
// Città staccata dalla Capitale: sceglie comunque fra le risorse che collega da sé
assert.deepStrictEqual(C.specializationOptions({ cityId: 'fuori', cityDist: C.distances(owned, roads, [], 'fuori'), resourceOf }), ['sale']);
assert.deepStrictEqual(C.specializationOptions({ capitale: true, cityId: 'cap', cityDist: dCap, capitalDist: dCap, resourceOf }), []);

// Un cambio a ciclo (turni 1-10 = ciclo I)
let sp = C.specializationChange({}, 3, 'grano', opt);          // prima scelta, libera
assert.ok(sp.ok);
let sp2 = C.specializationChange(sp.spec, 4, 'legno', opt);     // un cambio: ok
assert.ok(sp2.ok);
assert.strictEqual(C.specializationChange(sp2.spec, 5, 'pietra', opt).ok, false, 'secondo cambio nello stesso ciclo');
assert.ok(C.specializationChange(sp2.spec, 11, 'pietra', opt).ok, 'nuovo ciclo');
assert.strictEqual(C.specializationChange(sp.spec, 4, 'grano', opt).ok, false);
assert.strictEqual(C.specializationChange({}, 3, 'sale', opt).ok, false);

// Resa: persa a Fedeltà 1 o se la risorsa non è più disponibile
assert.deepStrictEqual(C.specializationYield({ risorsa: 'grano' }, 3, opt), { risorsa: 'grano', qty: 1 });
assert.strictEqual(C.specializationYield({ risorsa: 'grano' }, 1, opt), null);
assert.strictEqual(C.specializationYield({ risorsa: 'sale' }, 3, opt), null);
assert.strictEqual(C.specializationYield(null, 3, opt), null);

// Il modello parte dal ciclo IV (turno 31)
assert.strictEqual(C.FROM_TURN, 31);
assert.strictEqual(C.cycleOf(C.FROM_TURN), 4, 'turno 31 = ciclo IV');

// Sanità 5: +1 Fedeltà
assert.strictEqual(C.loyalty({ steps: 6, popolarita: 3, sanita: 1, turn: 45 }).totale, C.loyalty({ steps: 6, popolarita: 3, turn: 45 }).totale + 1);

console.log('cities.js: tutti i test passati');
