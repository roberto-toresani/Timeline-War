// ============================================================
// SINGLE PLAYER — partita privata contro l'IA, tutta sul dispositivo.
//
// Si entra da gioca.html, che apre la plancia così:
//     play.html?solo=N                    riprende la partita dello slot N
//     play.html?solo=N&nuova=1&regno=ID&vittoria=obiettivi|conquista
//                                         crea una partita nuova nello slot N
//
// Cosa cambia rispetto alla partita online (games/main), e NIENT'ALTRO:
//  - sync.js non si collega a Firebase (vedi forceLocal): la partita degli
//    amici non può essere né letta né scritta da qui;
//  - lo stato si salva in localStorage sotto una chiave per slot
//    (`tw_solo_save_N`), mai in quella dell'editor/sviluppo;
//  - la plancia comanda il solo regno umano, nasconde i comandi da admin
//    (editor, cambio regno, Papa) e fa girare i bot in questa scheda.
// Va caricato PRIMA di sync.js.
// ============================================================

(function (root) {
    'use strict';

    const PREFIX = 'tw_solo_';
    const SLOTS = 3;

    let q;
    try { q = new URLSearchParams(root.location.search); } catch (e) { q = new URLSearchParams(''); }
    const rawSlot = q.get('solo');
    const active = rawSlot !== null && /^[1-9]$/.test(rawSlot) && +rawSlot <= SLOTS;
    const slot = active ? +rawSlot : null;
    const nuova = active && q.get('nuova') === '1';
    const regno = nuova ? parseInt(q.get('regno'), 10) : null;
    // Vittoria scelta all'avvio (regola dell'utente, 2026-12-09):
    //  obiettivi = il primo regno a 50 Prestigio vince;
    //  conquista = vince chi resta l'unico regno fra i 13 in gioco.
    const vittoria = nuova ? (q.get('vittoria') === 'conquista' ? 'conquista' : 'obiettivi') : null;
    // Livello degli avversari (regola dell'utente, 2026-12-16): normale | difficile.
    // Il Difficile è uno strato sopra il carattere dei bot (bot.js, hardProfile).
    const livello = nuova ? (q.get('livello') === 'difficile' ? 'difficile' : 'normale') : null;

    const PRESTIGIO_VITTORIA = 50;
    const ULTIMO_TURNO = 80;   // ciclo VIII: 1790-1799, poi la partita si chiude
    // I tre regni che nascono a partita in corso (events.js) e il loro evento.
    const REGNI_DOPO = {
        'Sultanato Selgiuchide': 'selgiuchidi',
        'Regno di Portogallo': 'regno-portogallo',
        'Regno di Bulgaria': 'regno-bulgaria'
    };

    // Regni sulla mappa dall'anno 1000 ma SOLO dell'IA (regola dell'utente,
    // 2027-01-01): l'Etiopia fa da antagonista come il Mali nella partita online.
    // Non si sceglie in gioca.html e non gareggia per la vittoria. Il sorteggio
    // dell'umano nell'editor ha lo stesso elenco: SOLO_IA in setup.js.
    const SOLO_IA = ["Impero d'Etiopia"];
    function giocabile(nome) { return SOLO_IA.indexOf(nome) === -1; }

    function saveKey(n) { return PREFIX + 'save_' + (n || slot); }
    function metaKey(n) { return PREFIX + 'meta_' + (n || slot); }

    // Anno del turno: 1 turno = 1 decennio a partire dal 1000 (chronicle.js).
    function yearOf(turn) { return 1000 + ((turn || 1) - 1) * 10; }

    // Il riassunto dello slot che gioca.html mostra senza leggere tutta la partita.
    function writeMeta(snapshot) {
        if (!active || !snapshot || !Array.isArray(snapshot.players)) return;
        const me = snapshot.players.find(p => !p.bot && p.controllo !== 'admin') ||
            snapshot.players.find(p => !p.bot);
        const meta = {
            regno: me ? me.name : '?',
            colore: me ? me.color : '#888',
            turno: snapshot.turn || 1,
            anno: yearOf(snapshot.turn),
            vittoria: snapshot.solo ? snapshot.solo.vittoria : 'obiettivi',
            livello: (snapshot.solo && snapshot.solo.livello) || 'normale',
            esito: (snapshot.solo && snapshot.solo.esito) ? snapshot.solo.esito.tipo : null,
            quando: Date.now()
        };
        try { root.localStorage.setItem(metaKey(), JSON.stringify(meta)); } catch (e) { /* pieno */ }
    }

    function readMeta(n) {
        try { return JSON.parse(root.localStorage.getItem(metaKey(n)) || 'null'); }
        catch (e) { return null; }
    }

    function hasSave(n) {
        try { return !!root.localStorage.getItem(saveKey(n)); } catch (e) { return false; }
    }

    function remove(n) {
        try {
            root.localStorage.removeItem(saveKey(n));
            root.localStorage.removeItem(metaKey(n));
        } catch (e) { /* niente da fare */ }
    }

    function slots() {
        const out = [];
        for (let n = 1; n <= SLOTS; n++) out.push({ n, meta: hasSave(n) ? readMeta(n) : null });
        return out;
    }

    // ---------- fine partita ----------
    // In solitaria l'unico regno senza `bot` è il giocatore (ha controllo 'admin').
    function humanOf(players) { return players.find(p => p && !p.bot) || null; }

    // Verdetto PURO: chi ha vinto, se la partita è finita. `st` = stato solo
    // ({ vittoria, regni }), `fatti` = id degli eventi già scattati, `province`
    // = nome -> province possedute (serve solo allo scadere del tempo a conquista).
    // null = si gioca ancora; altrimenti { tipo: 'vittoria'|'sconfitta', titolo, testo }.
    function verdetto(players, turn, st, fatti, province) {
        if (!st || !Array.isArray(players)) return null;
        const regni = new Set(st.regni || []);
        const inGioco = players.filter(p => regni.has(p.name));
        const me = humanOf(players);
        if (!me) return null;
        const fine = (tipo, titolo, testo) => ({ tipo, titolo, testo });
        if (me.eliminato) {
            return fine('sconfitta', 'Il regno è caduto', me.name + ' non ha più province' +
                (me.eliminato.da ? ": l'ultima l'ha presa " + me.eliminato.da : '') + '.');
        }
        const punti = p => p.puntiPrestigio || 0;
        if (st.vittoria === 'conquista') {
            const nati = Object.keys(REGNI_DOPO).every(n => (fatti || []).indexOf(REGNI_DOPO[n]) !== -1);
            const rivali = inGioco.filter(p => p !== me && !p.eliminato);
            if (nati && !rivali.length) {
                return fine('vittoria', 'Il mondo è tuo', me.name + " è l'unico regno rimasto in piedi.");
            }
        } else {
            const primi = inGioco.filter(p => !p.eliminato && punti(p) >= PRESTIGIO_VITTORIA)
                .sort((a, b) => punti(b) - punti(a));
            if (primi.length) {
                const top = punti(primi[0]);
                if (punti(me) === top) {
                    return fine('vittoria', 'La storia ti ricorda',
                        me.name + ' raggiunge ' + punti(me) + ' punti Prestigio per primo.');
                }
                return fine('sconfitta', 'La storia sceglie un altro', primi[0].name + ' raggiunge ' +
                    top + ' punti Prestigio prima di te (tu: ' + punti(me) + ').');
            }
        }
        // Allo scadere dell'ultimo secolo vince chi è avanti: Prestigio nella
        // partita a obiettivi, province in quella a conquista.
        if ((turn || 1) > ULTIMO_TURNO) {
            const conq = st.vittoria === 'conquista';
            const misura = conq ? (p => (province && province[p.name]) || 0) : punti;
            const unita = conq ? ' province' : ' punti Prestigio';
            const vivi = inGioco.filter(p => !p.eliminato).sort((a, b) => misura(b) - misura(a));
            const primo = vivi[0];
            if (primo && misura(me) >= misura(primo)) {
                return fine('vittoria', 'Il 1800: sei in testa',
                    'Il tempo è finito e ' + me.name + ' è primo con ' + misura(me) + unita + '.');
            }
            return fine('sconfitta', 'Il 1800: il tempo è finito',
                (primo ? primo.name + ' chiude primo con ' + misura(primo) + unita : 'Nessun vincitore') +
                '; tu ' + misura(me) + '.');
        }
        return null;
    }

    // I 13 in gioco: chi è sulla mappa (o ci è stato) + i tre che nascono dopo.
    // I regni solo IA restano fuori, salvo una vecchia partita che ne guida uno.
    function regniInGioco(R) {
        const nomi = R.players().filter(p => (giocabile(p.name) || !p.bot) &&
            (R.engine.ownedPaths(p.name).length || p.eliminato)).map(p => p.name);
        Object.keys(REGNI_DOPO).forEach(n => { if (nomi.indexOf(n) === -1) nomi.push(n); });
        return nomi;
    }

    // Partite create prima della scelta: si considerano "a obiettivi".
    function ensureState(R) {
        let st = R.solo ? R.solo() : null;
        if (st || !R.setSolo) return st;
        st = { vittoria: 'obiettivi', regni: regniInGioco(R), esito: null, seme: 1 };
        R.setSolo(st);
        return st;
    }

    let annunciato = false;
    // La plancia lo chiama a ogni render: la fine si annuncia una volta per sessione.
    function checkEnd() {
        const R = root.Risiko;
        if (!active || !api.ready || api.error || !R || !R.players || !R.engine) return;
        const st = ensureState(R);
        if (!st) return;
        const turno = R.turn ? R.turn() : 1;
        if (!st.esito) {
            const fatti = (R.eventi && R.eventi() && R.eventi().fatti) || [];
            let province = null;
            if (st.vittoria === 'conquista' && turno > ULTIMO_TURNO) {
                province = {};
                R.players().forEach(p => { province[p.name] = R.engine.ownedPaths(p.name).length; });
            }
            const v = verdetto(R.players(), turno, st, fatti, province);
            if (!v) return;
            st.esito = { tipo: v.tipo, titolo: v.titolo, testo: v.testo, turno: turno };
            R.setSolo(st);
        }
        if (annunciato) return;
        annunciato = true;
        if (root.Bot && root.Bot.stop) root.Bot.stop();
        const e = st.esito;
        const testo = e.testo + '\n\n' + (e.tipo === 'vittoria' ? 'Vittoria.' : 'Sconfitta.') +
            ' Puoi restare a guardare la mappa o tornare alle tue partite.';
        if (R.confirm) {
            R.confirm({ title: e.titolo, text: testo, ok: 'Torna alle partite', cancel: 'Resta sulla mappa' },
                () => { root.location.href = 'gioca.html'; });
        }
    }

    // ---------- partita nuova ----------
    // Stessa strada del banco di prova (_dev-start.html): mappa iniziale →
    // GameSetup.newGame con l'umano scelto → beginMatch. La plancia aspetta
    // `ready` prima di entrare nel regno (vedi boot in player-board.js).
    const listeners = [];
    const api = {
        active, slot, nuova, regno, vittoria, livello, SLOTS, PRESTIGIO_VITTORIA, ULTIMO_TURNO, REGNI_DOPO,
        verdetto, checkEnd, giocabile,
        ready: !nuova,
        saveKey, metaKey, writeMeta, readMeta, hasSave, remove, slots, yearOf,
        error: null,
        onReady(cb) { if (api.ready) cb(); else listeners.push(cb); }
    };

    function fireReady() {
        api.ready = true;
        listeners.splice(0).forEach(cb => { try { cb(); } catch (e) { console.error(e); } });
    }

    function startNew() {
        const R = root.Risiko;
        const pronto = R && R.mapReady && R.mapReady() && R.neighborsReady && R.neighborsReady() &&
            root.GameSetup && root.StartMap && root.GameActions;
        if (!pronto) { setTimeout(startNew, 150); return; }
        root.StartMap.read().then(data => {
            // Un vecchio link con l'id dell'Etiopia: ci si ferma PRIMA di toccare lo slot.
            const scelto = ((data && data.players) || R.players()).find(p => p.id === regno);
            if (scelto && !giocabile(scelto.name)) {
                api.error = scelto.name + ' è guidato solo dall\'IA: scegli un altro regno.';
                fireReady();
                return;
            }
            // Lo slot riparte da zero: niente avanzi della partita che c'era prima.
            remove(slot);
            const suMappa = !!(data && data.provinces && Object.keys(data.provinces).length);
            if (suMappa) R.scenario.apply(data);
            setTimeout(() => {
                const res = root.GameSetup.newGame({ mantieniMappa: suMappa, umano: regno });
                if (!res || !res.ok || !res.umano) {
                    api.error = (res && res.msg) || 'Partita non creata.';
                    fireReady();
                    return;
                }
                if (R.setSolo) R.setSolo({ vittoria: vittoria, livello: livello, regni: regniInGioco(R), esito: null,
                    seme: Math.floor(Math.random() * 1e9) });   // estrazione dei mazzi (objectives-solo.js)
                root.GameActions.beginMatch();
                // Un F5 da qui in poi deve RIPRENDERE la partita, non rifarla.
                try { root.history.replaceState(null, '', root.location.pathname + '?solo=' + slot); }
                catch (e) { /* browser vecchio */ }
                fireReady();
                // Se il sorteggio dell'ordine ha messo un bot per primo, si parte.
                if (R.driveBots) R.driveBots();
            }, 300);
        });
    }

    // Ritmo dei bot: la plancia li muove a 600 ms per azione (pensato per chi
    // guarda una partita online), il motore headless a 40. Qui il giocatore
    // aspetta il giro dei nove rivali a ogni turno: 100 ms tiene il giro sui
    // ~10 s (misurato su computer: 5 s a 40 ms) e le mosse restano leggibili.
    const BOT_MS = 100;
    function setBotSpeed() { if (root.Bot && root.Bot.speed) root.Bot.speed(BOT_MS); }

    if (active) {
        const go = () => { setBotSpeed(); if (nuova) startNew(); };
        if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', go);
        else go();
    }

    root.SoloMode = api;
})(typeof window !== 'undefined' ? window : globalThis);
