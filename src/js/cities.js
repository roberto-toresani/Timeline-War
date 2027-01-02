// ============================================================
// CITTÀ (docs/regole/CITTA.md) — popolarità media, Fedeltà, rivolta,
// demolizione, specializzazione. PURO: niente DOM, niente stato.
//
// Chi chiama misura (distanze, fattori) e passa i numeri; qui si decide.
// Vale in ogni partita (online e single player) dal ciclo IV (FROM_TURN): è chi
// lo collega a deciderlo, questo file non sa nulla di partite.
//
// Distanze in "passi" sulla rete strade+rotte: strada = 1, arco di mare con una
// Nave = 2, arco oceanico con un Veliero = 4. La nave è già un arco della rete
// (GameActions.seaLinksOf): qui il suo peso arriva come `w` sul collegamento.
// ============================================================
(function (root) {
    'use strict';

    // ---------- costanti da tarare (spec §6) ----------
    const CAPITAL_WEIGHT = 2;            // la Capitale vale doppio nella media
    const STEP_ROAD = 1, STEP_SEA = 2, STEP_OCEAN = 4;

    // Fedeltà base per distanza: [passi massimi, valore]. Oltre l'ultimo, o non
    // collegata: 1. La distanza è solo la BASE: i modificatori la correggono.
    const LOYALTY_TABLE = [[2, 4], [4, 3], [7, 2]];
    const LOYALTY_MIN = 1, LOYALTY_MAX = 5;
    const LOYALTY_FAR = 7;               // oltre questi passi la base è già 1
    const LOYALTY_SETTLE_TURNS = 2;      // città appena conquistata: Fedeltà 1
    const REVOLT_MAX_LOYALTY = 2;        // Fedeltà 1 o 2...
    const REVOLT_TURNS = 3;              // ...per 3 turni di fila → rivolta

    const DONATIVO_TURNS = 5;            // un donativo dura mezzo ciclo
    const DONATIVO_BONUS = 1;
    const DONATIVO_CAP = 2;              // non si impila oltre +2

    // Il rimborso vero sta nella tabella unica dello smantellamento
    // (GameRules.DEMOLISH.citta): qui si rilegge, così i due non divergono.
    // Il valore in coda serve solo ai test che caricano cities.js da solo.
    const DEMOLISH_REFUND = (root.GameRules && root.GameRules.DEMOLISH && root.GameRules.DEMOLISH.citta) ||
        { monete: 300, argilla: 2 };   // la Città ne costa 800 + 3P + 2A + 2B
    const SPEC_RADIUS = 3;               // passi dalla città alla risorsa
    const SPEC_YIELD = 1;                // +1 a turno
    const CYCLE_TURNS = 10;              // un ciclo = 10 turni (1 turno = 1 decennio)
    // Il modello città parte dal CICLO IV (turno 31, anno 1300 — regola dell'utente,
    // 2027-01-02: prima era il ciclo V): fino al turno 30 la Popolarità resta quella
    // unica sulla Capitale e la tassa è una sola.
    const FROM_TURN = 31;
    const CONCESSIONE_UNITA = 2;         // unità di risorsa di una Concessione

    function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }
    function cycleOf(turn) { return Math.floor((Math.max(1, turn || 1) - 1) / CYCLE_TURNS) + 1; }

    // ---------- distanze ----------
    // Dijkstra sulle sole province proprie. roads: [{a,b}]; seaLinks: [{a,b,w?}]
    // (w mancante = arco di mare, STEP_SEA). Ritorna Map id → passi dalla sorgente;
    // chi non è nella mappa non è raggiungibile (e le CHIAVI sono la rete).
    function distances(ownedIds, roads, seaLinks, sourceId) {
        const owned = new Set(ownedIds || []);
        const dist = new Map();
        if (!owned.has(sourceId)) return dist;
        const adj = new Map();
        const add = (a, b, w) => {
            if (!owned.has(a) || !owned.has(b)) return;
            if (!adj.has(a)) adj.set(a, []);
            if (!adj.has(b)) adj.set(b, []);
            adj.get(a).push([b, w]);
            adj.get(b).push([a, w]);
        };
        (roads || []).forEach(r => add(r.a, r.b, STEP_ROAD));
        (seaLinks || []).forEach(l => add(l.a, l.b, l.w || STEP_SEA));
        dist.set(sourceId, 0);
        const open = [sourceId];
        while (open.length) {
            let bi = 0;
            for (let i = 1; i < open.length; i++) if (dist.get(open[i]) < dist.get(open[bi])) bi = i;
            const cur = open.splice(bi, 1)[0];
            const d = dist.get(cur);
            (adj.get(cur) || []).forEach(([nx, w]) => {
                const nd = d + w;
                if (!dist.has(nx) || nd < dist.get(nx)) {
                    dist.set(nx, nd);
                    if (open.indexOf(nx) < 0) open.push(nx);
                }
            });
        }
        return dist;
    }

    // ---------- popolarità del regno: media delle città, Capitale ×2 ----------
    function roundRule(x) {
        if (root.Popularity && root.Popularity.roundRule) return root.Popularity.roundRule(x);
        const f = Math.floor(x);
        return (x - f > 0.8) ? f + 1 : f;
    }
    // cities: [{ capitale: bool, totale: 1-5 }]. Nessuna città → null.
    function kingdomPopularity(cities) {
        const list = cities || [];
        if (!list.length) return null;
        let somma = 0, pesi = 0;
        list.forEach(c => {
            const w = c.capitale ? CAPITAL_WEIGHT : 1;
            somma += w * clamp(c.totale || 1, 1, 5);
            pesi += w;
        });
        return clamp(roundRule(somma / pesi), 1, 5);
    }

    // ---------- Fedeltà ----------
    function loyaltyBase(steps) {
        if (steps === undefined || steps === null || !isFinite(steps)) return LOYALTY_MIN;
        for (let i = 0; i < LOYALTY_TABLE.length; i++) if (steps <= LOYALTY_TABLE[i][0]) return LOYALTY_TABLE[i][1];
        return LOYALTY_MIN;
    }
    // Donativi attivi: [{fino}] → bonus (tetto DONATIVO_CAP).
    function donativoBonus(donativi, turn) {
        const n = (donativi || []).filter(d => d && d.fino >= turn).length;
        return Math.min(DONATIVO_CAP, n) * DONATIVO_BONUS;
    }
    // o: { capitale, steps, popolarita, generale, governo, donativi, turn,
    //      sanita (bonus 0/1), politica (-2..+2), conquistataTurno }
    // Ritorna { totale, base, mod, assestamento }.
    function loyalty(o) {
        const x = o || {};
        if (x.capitale) return { totale: LOYALTY_MAX, base: LOYALTY_MAX, mod: {}, assestamento: false };
        const turn = x.turn || 1;
        // Appena conquistata: nuova corona, Fedeltà 1 per due turni, poi la base.
        if (x.conquistataTurno !== undefined && x.conquistataTurno !== null &&
            turn - x.conquistataTurno < LOYALTY_SETTLE_TURNS) {
            return { totale: LOYALTY_MIN, base: LOYALTY_MIN, mod: {}, assestamento: true };
        }
        const base = loyaltyBase(x.steps);
        const mod = {
            popolarita: (x.popolarita >= 4) ? 1 : ((x.popolarita <= 2 && x.popolarita > 0) ? -1 : 0),
            generale: x.generale ? 1 : 0,
            governo: x.governo ? 1 : 0,
            donativi: donativoBonus(x.donativi, turn),
            sanita: x.sanita || 0,       // Sanità 5 nella città: +1 (GameRules.healthTier)
            politica: 0
        };
        // Politica ai gradi estremi: Nobiltà forte (-2) lega i vassalli lontani e
        // allenta i vicini; Popolo forte (+2) il contrario.
        const lontana = !isFinite(x.steps === undefined ? Infinity : x.steps) || x.steps >= 5;
        const vicina = isFinite(x.steps) && x.steps <= 2;
        if (x.politica === -2) mod.politica = lontana ? 1 : (vicina ? -1 : 0);
        else if (x.politica === 2) mod.politica = lontana ? -1 : (vicina ? 1 : 0);
        const totale = clamp(base + mod.popolarita + mod.generale + mod.governo + mod.donativi + mod.sanita + mod.politica,
            LOYALTY_MIN, LOYALTY_MAX);
        return { totale, base, mod, assestamento: false };
    }
    // A Fedeltà 1 la città paga metà tasse e perde la specializzazione.
    function taxFactor(loy) { return loy <= 1 ? 0.5 : 1; }

    // Costo di un donativo: cresce con la distanza (steps assente = scollegata).
    function donativoCost(kind, steps) {
        const s = (steps === undefined || steps === null || !isFinite(steps)) ? Infinity : steps;
        const tier = s <= 2 ? 0 : s <= 4 ? 1 : s <= 7 ? 2 : 3;
        // Concessione: SEMPRE 2 unità di UNA risorsa (regola dell'utente), qualunque la distanza.
        if (kind === 'concessione') return { unita: CONCESSIONE_UNITA };
        return { monete: [100, 150, 200, 300][tier] };
    }
    // Un donativo si può dare se non si supera il tetto; ritorna la voce nuova.
    function giveDonativo(donativi, turn) {
        const attivi = (donativi || []).filter(d => d && d.fino >= turn);
        if (attivi.length >= DONATIVO_CAP) return { ok: false, motivo: 'Fedeltà già al massimo dei donativi (+' + DONATIVO_CAP + ')' };
        return { ok: true, donativi: attivi.concat([{ dal: turn, fino: turn + DONATIVO_TURNS - 1 }]) };
    }

    // ---------- rivolta ----------
    // stato: { basso } turni consecutivi a Fedeltà ≤ 2. Va chiamata una volta per
    // turno, per le sole città non Capitale. Ritorna { basso, rivolta }.
    function revoltStep(stato, loy) {
        const prev = (stato && stato.basso) || 0;
        if (!loy || loy.assestamento) return { basso: 0, rivolta: false };
        const basso = (loy.totale <= REVOLT_MAX_LOYALTY) ? prev + 1 : 0;
        return { basso, rivolta: basso >= REVOLT_TURNS };
    }

    // ---------- demolizione ----------
    function demolish(city) {
        if (!city || city.capitale) return { ok: false, motivo: 'La Capitale non si demolisce' };
        return { ok: true, rimborso: Object.assign({}, DEMOLISH_REFUND) };
    }

    // ---------- specializzazione ----------
    // Risorse tra cui la città può scegliere: quelle di province che la città
    // COLLEGA, cioè nella SUA rete (strade e rotte proprie) entro SPEC_RADIUS passi.
    // Non serve essere collegata alla Capitale: una città su un'isola si specializza
    // nelle risorse della sua isola.
    //   cityDist     = distances(..., cittàId)
    //   resourceOf   = { idProvincia: chiaveRisorsa }
    function specializationOptions(o) {
        const x = o || {};
        const out = [];
        if (x.capitale || !x.cityDist) return out;
        const seen = {};
        x.cityDist.forEach((d, id) => {
            if (d > SPEC_RADIUS) return;
            const r = x.resourceOf && x.resourceOf[id];
            if (r && !seen[r]) { seen[r] = true; out.push(r); }
        });
        return out;
    }
    // spec: { risorsa, cicloCambio, cambi } — `cambi` = cambi fatti nel ciclo
    // `cicloCambio`. La PRIMA scelta non è un cambio: in un ciclo si possono
    // avere al massimo 2 risorse (la prima + un cambio).
    function specializationChange(spec, turn, nuova, opzioni) {
        if ((opzioni || []).indexOf(nuova) < 0) return { ok: false, motivo: 'Risorsa non disponibile per questa città' };
        const s = spec || {};
        if (s.risorsa === nuova) return { ok: false, motivo: 'È già la specializzazione' };
        const ciclo = cycleOf(turn);
        // cicloCambio mai `undefined`: Firestore rifiuterebbe l'INTERA scrittura
        // della partita (bug 2026-12-18: la prima specializzazione bloccava i salvataggi).
        if (!s.risorsa) return { ok: true, spec: { risorsa: nuova, cicloCambio: (s.cicloCambio == null ? null : s.cicloCambio), cambi: s.cambi || 0 } };
        const cambi = (s.cicloCambio === ciclo) ? (s.cambi || 0) : 0;
        if (cambi >= 1) return { ok: false, motivo: 'Un solo cambio a ciclo' };
        return { ok: true, spec: { risorsa: nuova, cicloCambio: ciclo, cambi: cambi + 1 } };
    }
    // Il +1 vero di un turno: solo se la scelta è ancora valida e la Fedeltà non è 1.
    function specializationYield(spec, loy, opzioni) {
        if (!spec || !spec.risorsa) return null;
        if (loy <= 1) return null;
        if ((opzioni || []).indexOf(spec.risorsa) < 0) return null;
        return { risorsa: spec.risorsa, qty: SPEC_YIELD };
    }

    const api = {
        CAPITAL_WEIGHT, STEP_ROAD, STEP_SEA, STEP_OCEAN, LOYALTY_TABLE, LOYALTY_MIN, LOYALTY_MAX,
        LOYALTY_SETTLE_TURNS, REVOLT_MAX_LOYALTY, REVOLT_TURNS, DONATIVO_TURNS, DONATIVO_BONUS,
        DONATIVO_CAP, DEMOLISH_REFUND, SPEC_RADIUS, SPEC_YIELD, CYCLE_TURNS, FROM_TURN, CONCESSIONE_UNITA,
        cycleOf, LOYALTY_FAR, distances, kingdomPopularity, loyaltyBase, donativoBonus, loyalty, taxFactor,
        donativoCost, giveDonativo, revoltStep, demolish,
        specializationOptions, specializationChange, specializationYield
    };
    root.Cities = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
