// ============================================================
// CHAT IA (prototipo, single player) — docs/regole/CHAT_IA.md
//
// IL MOTORE DECIDE, L'IA PARLA. Quando un umano scrive in privato a un
// regno-bot, la plancia (player-board.js) prende la DECISIONE come sempre
// (stato vero, azioni messe in coda) e ne ricava la frase preimpostata. Se la
// chat IA è accesa, questo modulo compone la SCHEDA del messaggio — chi parla,
// a chi, il rapporto, il diario dei fatti, la conversazione, la decisione — e
// chiede alla Cloudflare Worker (worker/chat-ia) di dirla con parole vive.
// Qualunque cosa vada storta (rete, rifiuto, promessa non consentita, tempo
// scaduto) si usa la frase preimpostata: la chat non resta mai muta.
//
// Il DIARIO lo scrive il motore, non l'IA: sono i fatti già registrati sui
// regni (aggressioni, rancore, patti). L'IA li può richiamare, non inventare.
//
// Accesa solo in single player e solo con un indirizzo della Worker:
//   ENDPOINT qui sotto, oppure localStorage 'tw_chat_ia' (per le prove).
// ============================================================

(function (root) {
    'use strict';

    // L'indirizzo della Worker pubblicata (vedi worker/chat-ia/README.md).
    const ENDPOINT = 'https://timeline-war-chat-ia.timeline-war.workers.dev';
    const TIMEOUT_MS = 12000;
    const PROMESSE = ['araldo_patto', 'proposta_scambio'];

    const R = () => root.Risiko;

    function endpoint() {
        try { const v = root.localStorage.getItem('tw_chat_ia'); if (v) return v; } catch (e) { /* niente storage */ }
        return ENDPOINT;
    }
    function inSolo() { return !!(R() && R().solo && R().solo()); }

    // Le prove sostituiscono il trasporto con uno finto (niente rete, niente costi).
    let transport = function (url, scheda) {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, TIMEOUT_MS);
        return fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(scheda),
            signal: ctrl ? ctrl.signal : undefined
        }).then(r => r.ok ? r.json() : null).finally(() => clearTimeout(timer));
    };

    function enabled() { return inSolo() && !!(endpoint() || transport.finto); }

    // ---------- la scheda ----------
    function annoDi(turno) { return 1000 + (Math.max(1, turno || 1) - 1) * 10; }
    function labelOf(id) {
        try { const p = R().engine.path(id); return p ? R().provinceLabel(p) : id; } catch (e) { return id; }
    }
    function provinceDi(p) { try { return R().ownedPaths(p.name).length; } catch (e) { return 0; } }
    function confinanti(a, b) {
        try {
            const E = R().engine;
            return R().ownedPaths(a.name).some(pt => E.landNeighbors(pt.id).some(n => E.owner(E.path(n)) === b.name));
        } catch (e) { return false; }
    }
    function fedeDi(p) {
        try { return (root.Bot && root.Bot.faithFamilyOf) ? root.Bot.faithFamilyOf(p) : null; } catch (e) { return null; }
    }

    // I fatti fra i due regni, scritti dal motore: chi ha attaccato chi, dove,
    // quando; chi tiene ancora una provincia dell'altro; i patti in vigore.
    function diario(bot, mitt) {
        const fatti = [];
        (bot.aggressioni || []).filter(a => a && a.chi === mitt.name).forEach(a => {
            fatti.push({ t: a.turno || 0, f: 'Nel ' + annoDi(a.turno) + ' ' + mitt.name + ' ci ha attaccati a ' + labelOf(a.prov) +
                (a.esito === 'presa' ? ' e ce l\'ha presa.' : ', ma l\'abbiamo respinto.') });
        });
        (mitt.aggressioni || []).filter(a => a && a.chi === bot.name).forEach(a => {
            fatti.push({ t: a.turno || 0, f: 'Nel ' + annoDi(a.turno) + ' abbiamo attaccato ' + mitt.name + ' a ' + labelOf(a.prov) +
                (a.esito === 'presa' ? ' e l\'abbiamo presa.' : ', ma siamo stati respinti.') });
        });
        fatti.sort((x, y) => x.t - y.t);
        const out = fatti.map(x => x.f);
        try {
            const E = R().engine;
            (bot.rancore || []).filter(g => g && g.chi === mitt.name && E.owner(E.path(g.prov)) === mitt.name)
                .forEach(g => out.push(mitt.name + ' tiene ancora ' + labelOf(g.prov) + ', che era nostra.'));
        } catch (e) { /* mappa non pronta */ }
        return out.slice(-10);
    }

    function patti(bot, mitt) {
        const D = root.Diplomacy;
        if (!D || !D.pactsWith) return [];
        try { return D.pactsWith(bot, mitt.id).map(p => p.tipo); } catch (e) { return []; }
    }

    // `decisione` = { testo, promesse, intento } dalla plancia; `storia` = i
    // messaggi del filo privato fra i due regni (già in ordine).
    function buildScheda(bot, mitt, m, decisione, storia, canale) {
        const S = root.Bot && root.Bot.strategyOf ? root.Bot.strategyOf(bot) : null;
        const pb = provinceDi(bot), pm = provinceDi(mitt);
        const forza = pb > pm * 1.3 ? 'più forte di lui' : (pm > pb * 1.3 ? 'più debole di lui' : 'alla pari');
        const so = R().solo && R().solo();
        return {
            anno: annoDi(R().turn()),
            canale: canale === 'pubblico' ? 'pubblico' : 'privato',
            regno: {
                nome: bot.name,
                carattere: S ? S.nome : 'Equilibrato',
                motto: S ? S.motto : '',
                fede: fedeDi(bot),
                province: pb,
                livello: so && so.livello === 'difficile' ? 'difficile' : 'normale'
            },
            mittente: { nome: mitt.name, fede: fedeDi(mitt), province: pm },
            rapporto: {
                patti: patti(bot, mitt),
                confinanti: confinanti(bot, mitt),
                forza_nostra: forza
            },
            diario: diario(bot, mitt),
            conversazione: (storia || []).slice(-8).map(x => ({ da: x.regno, testo: String(x.testo || '').slice(0, 300) })),
            // Messaggio SPONTANEO del bot: nessuno gli ha scritto, apre lui.
            iniziativa: !!m.iniziativa,
            messaggio: m.iniziativa ? '(nessuno: scrivi tu per primo)' : String(m.testo || '').slice(0, 600),
            intento_del_messaggio: decisione.intento || 'default',
            // Come scrive di solito il giocatore: il bot ne rispecchia il registro.
            voce_del_giocatore: (decisione.voce || []).filter((t, i, a) => a.indexOf(t) === i).slice(-4),
            registro_del_giocatore: registroDi(m.iniziativa ? (decisione.voce || []) : (decisione.voce || []).concat([String(m.testo || '')])),
            decisione: {
                sostanza: decisione.testo,
                // Vincolante = c'è un fatto o un impegno vero (mercato, patti,
                // rinforzi, iniziative). Se no la sostanza è solo l'umore del bot.
                vincolante: !!((decisione.promesse && decisione.promesse.length) || (decisione.fatti && decisione.fatti.length) ||
                    /^(mercato|alleanza|nonbelligeranza|rinforzi|iniziativa_)/.test(decisione.intento || '')),
                fatti: (decisione.fatti || []).slice(0, 8),
                promesse_consentite: (decisione.promesse || []).filter(p => PROMESSE.indexOf(p) >= 0)
            }
        };
    }

    // IL REGISTRO del giocatore, stimato sul messaggio attuale (che conta più
    // dei vecchi): aulico ("Vostra Maestà", "Iddio"), colloquiale ("ehi",
    // "senti", "come butta") o medio. Un'indicazione netta per l'IA.
    const AULICO = /\b(maestà|maesta|vostra|vostro|sire|iddio|dio|signoria|altezza|omaggio|porge|porgo|codest|messere|prego|supplic|onorat|illustr|reverend)/i;
    const COLLOQUIALE = /\b(ehi|ehy|ciao|ok|okay|senti|dai|tipo|raga|boh|beh|mah|come butta|tranqui|figo|vabb|vabbè|cmq|xk|xché|perché no|ci sta|zio|bro)\b|!{2,}|\?{2,}|ahah|haha|lol/i;
    function registroDi(testi) {
        const t = (testi || []).filter(Boolean);
        if (!t.length) return 'nessun indizio';
        const ora = t[t.length - 1];
        const a = AULICO.test(ora), c = COLLOQUIALE.test(ora);
        if (c && !a) return 'colloquiale';
        if (a && !c) return 'aulico';
        const prima = t.slice(0, -1).join(' ');
        if (COLLOQUIALE.test(prima) && !AULICO.test(prima)) return 'colloquiale';
        if (AULICO.test(prima) && !COLLOQUIALE.test(prima)) return 'aulico';
        return 'medio';
    }

    // La risposta della Worker passa solo se è coerente con la decisione.
    function valida(r, scheda) {
        if (!r || typeof r.testo !== 'string') return null;
        const testo = r.testo.trim();
        if (!testo || testo.length > 500) return null;
        const promesse = Array.isArray(r.promesse) ? r.promesse : [];
        if (promesse.some(p => scheda.decisione.promesse_consentite.indexOf(p) < 0)) return null;
        return { testo, promesse };
    }

    // Promise<string>: il testo da inviare — dell'IA se tutto va, altrimenti
    // la frase preimpostata. Non rifiuta mai.
    function reply(bot, mitt, m, decisione, storia, canale) {
        const ripiego = decisione && decisione.testo;
        if (!enabled() || !bot || !mitt || !decisione || !ripiego) return Promise.resolve(ripiego || null);
        let scheda;
        try { scheda = buildScheda(bot, mitt, m, decisione, storia, canale); }
        catch (e) { console.error('[chat-ia] scheda', e); return Promise.resolve(ripiego); }
        return Promise.resolve()
            .then(() => transport(endpoint(), scheda))
            .then(r => { const ok = valida(r, scheda); return ok ? ok.testo : ripiego; })
            .catch(err => { console.warn('[chat-ia] ripiego:', err && err.message || err); return ripiego; });
    }

    root.AiChat = {
        enabled, reply, buildScheda, valida, PROMESSE,
        _setTransport(fn) { transport = fn; }
    };
})(typeof window !== 'undefined' ? window : globalThis);
