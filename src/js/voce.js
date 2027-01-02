// ============================================================
// PROFILO DI VOCE — come scrive il giocatore (docs/regole/CHAT_IA.md)
//
// La chat IA deve rispondere NELLA LINGUA del giocatore: a chi scrive aulico
// si risponde aulico, a chi scrive diretto si risponde diretto. Prima il
// registro si indovinava sul solo messaggio appena arrivato: bastava una frase
// fuori registro per far cambiare voce al regno.
//
// Qui il registro si IMPARA: ogni messaggio del giocatore aggiorna un profilo
// fatto di contatori (quante volte dà del voi, quanto sono lunghi i periodi,
// che intercalari usa). Il profilo sta sul record del regno (`player.voce`), si
// salva con la partita e cresce turno dopo turno — in rete e nel single player.
//
// Modulo PURO: niente stato globale, niente rete, nessuna dipendenza. Gira
// anche in Node (scripts/prova-voci.js) oltre che nel browser.
//
// Il profilo NON contiene giudizi sul giocatore: solo come scrive. L'IA lo
// riceve nella scheda e lo usa per il tono, mai per la sostanza.
// ============================================================

(function (root, factory) {
    const api = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    if (root) root.Voce = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null), function () {
    'use strict';

    // ---------- i segnali ----------
    // Aulico: formule di corte, invocazioni, umiltà ostentata.
    const AULICO = /\b(maest[àa]|vostra|vostro|vostre|vostri|sire|iddio|dio|signoria|altezza|eccellenza|magnificenza|santit[àa]|omaggio|porg|codest|messere|supplic|onorat|illustr|reverend|egregio|glorios|magnanim|umil|degnat|concedet|cotanto|alfine|siffatt)/i;
    // Colloquiale: intercalari, soprannomi, punteggiatura concitata.
    // (niente "fra", "dai", "tipo": in italiano sono preposizioni, non intercalari)
    const COLLOQUIALE = /\b(ehi|ehy|ciao|ok|okay|senti|raga|boh|beh|mah|vabb|cmq|xk|zio|bro|bella|amm[òo]|pisellon[ei]|pisell[òo])\b|!{2,}|\?{2,}|ahah|haha|lol/i;
    // Latino e liturgia: un tratto forte, chi lo usa lo usa sempre.
    const LATINO = /\b(domine|deus|dei gratia|gloriam|laetissim|non nobis|casus belli|pax|bellum|ora et labora|amen|in hoc signo)\b/i;
    // Parlare crudo: non è un insulto da censurare, è un registro da rispecchiare.
    const CRUDO = /\b(cazz|minchi|stronz|coglion|merd|culo|succhiacazzi|vaffa|porc[ao] )/i;
    const TU = /\b(ti|tu|tuo|tua|tuoi|tue|sei|hai|puoi|dimmi|senti|caro|cara|amico|amica|ciao)\b/gi;
    const VOI = /\b(vi|voi|vostra|vostro|vostri|vostre|siete|avete|possiate|vogliate|sua)\b/gi;

    // Parole che NON sono un tic personale: lingua comune e vocabolario del gioco.
    const COMUNI = new Set(('il lo la i gli le un uno una di del della dei delle da dal dalla in nel nella con per tra fra su sul sulla e ed o ma se che chi cui non come più meno anche solo perch\u00e9 quando dove quale quali questo questa questi queste quel quello quella mio mia nostro nostra vostro vostra loro essere sono siamo sia stato stata essere avere abbiamo hanno avete aver fare fatto fare dire detto potere posso possiamo volere voglio vorrei dovere dobbiamo molto poco tutto tutti tutte ogni altro altra altri sempre mai ora adesso poi prima dopo gi\u00e0 ancora cos\u00ec bene buon buona grazie prego salve ciao turno turni regno regni provincia province truppe soldati uomini monete risorse legno pietra argilla grano bestiame ferro oro attacco attacchi guerra pace patto patti alleanza mercato commercio rotta carovana obiettivo obiettivi mappa nord sud est ovest nostro nostra vostri loro quindi nostri nostre vostri vostre bisogno proposta proposte propongo alcun alcuna alcuni alcune accordo accordi alleato alleati alleanza aiuto saluti potremmo possiamo potrei vorrei dovremmo dovrei sarebbe questa queste territori territorio confine confini parte stati terre prossimo riguardo momento disponibili interesse').split(/\s+/));

    function parole(t) { return String(t || '').toLowerCase().match(/[a-zàèéìòóù']{2,}/g) || []; }
    function frasi(t) { return String(t || '').split(/[.!?…]+/).filter(s => s.trim().length > 2); }
    function urlato(t) {
        const lettere = String(t || '').replace(/[^A-Za-zÀ-ÿ]/g, '');
        if (lettere.length < 15) return false;
        const maiuscole = lettere.replace(/[^A-ZÀ-Þ]/g, '').length;
        return maiuscole / lettere.length > 0.6;
    }
    // Scrive di getto: comincia in minuscolo, niente maiuscole a inizio frase.
    function diGetto(t) {
        const s = String(t || '').trim();
        return s.length > 15 && /^[a-zà-ÿ]/.test(s);
    }

    function profiloVuoto() {
        return { n: 0, parole: 0, frasi: 0, aulico: 0, colloq: 0, latino: 0, crudo: 0,
                 urla: 0, getto: 0, tu: 0, voi: 0, tic: {}, campioni: [], ultimoTs: 0 };
    }

    // Conta UN messaggio dentro il profilo (lo modifica e lo restituisce).
    function conta(prof, testo, fuori) {
        const t = String(testo || '').trim();
        if (t.length < 3) return prof;
        const pa = parole(t);
        prof.n += 1;
        prof.parole += pa.length;
        prof.frasi += Math.max(1, frasi(t).length);
        if (AULICO.test(t)) prof.aulico += 1;
        if (COLLOQUIALE.test(t)) prof.colloq += 1;
        if (LATINO.test(t)) prof.latino += 1;
        if (CRUDO.test(t)) { prof.crudo += 1; prof.colloq += 1; }
        if (urlato(t)) prof.urla += 1;
        if (diGetto(t)) prof.getto += 1;
        const tu = (t.match(TU) || []).length, voi = (t.match(VOI) || []).length;
        if (tu > voi) prof.tu += 1; else if (voi > tu) prof.voi += 1;
        // Tic: parole proprie di questo giocatore, non del gioco né della lingua.
        pa.forEach(w => {
            if (w.length < 5 || COMUNI.has(w) || (fuori && fuori.has(w))) return;
            prof.tic[w] = (prof.tic[w] || 0) + 1;
        });
        // Si tengono pochi campioni: il più lungo, il più corto e l'ultimo.
        prof.campioni = prof.campioni.concat([t.slice(0, 200)]).slice(-12);
        return prof;
    }

    // Aggiunge al profilo i messaggi nuovi (quelli dopo `ultimoTs`). I messaggi
    // sono { testo, ts } come in chat. Torna un profilo NUOVO: la funzione non
    // tocca quello vecchio, così chi chiama decide se salvarlo.
    // `escludi`: nomi di regni e province, che altrimenti finiscono fra i "tic"
    // — quelli dicono DI COSA parla il giocatore, non COME scrive.
    function unisci(prof, messaggi, escludi) {
        const fuori = new Set();
        (escludi || []).forEach(s => parole(s).forEach(w => fuori.add(w)));
        const out = Object.assign(profiloVuoto(), prof || {});
        out.tic = Object.assign({}, (prof && prof.tic) || {});
        out.campioni = ((prof && prof.campioni) || []).slice();
        let ultimo = out.ultimoTs || 0;
        (messaggi || []).forEach(m => {
            const ts = (m && m.ts) || 0;
            if (ts && ts <= (prof && prof.ultimoTs || 0)) return;   // già contato
            conta(out, m && m.testo, fuori);
            if (ts > ultimo) ultimo = ts;
        });
        out.ultimoTs = ultimo;
        // La coda dei tic non cresce all'infinito: si tengono i più usati.
        const voci = Object.keys(out.tic).sort((a, b) => out.tic[b] - out.tic[a]).slice(0, 40);
        const tic = {}; voci.forEach(k => tic[k] = out.tic[k]); out.tic = tic;
        return out;
    }

    // CHE COSA HA POTUTO LEGGERE (regola dell'utente, 2027-01-02): i messaggi di
    // `chi` che `altro` conosce davvero — quelli detti in piazza, che leggono
    // tutti, e quelli scritti a lui. Le lettere private agli altri regni non le
    // ha mai viste: non può rispecchiarne il tono, e tanto meno citarle. Un
    // regno con cui non si è mai parlato non sa come parli: profilo vuoto, e la
    // chat IA ripiega sull'italiano sobrio.
    function visibili(messaggi, chi, altro) {
        return (messaggi || []).filter(m => m && !m.bot && !m.papa && m.regno === chi &&
            (!m.to || m.to === altro) && String(m.testo || '').trim().length > 2)
            .map(m => ({ testo: String(m.testo), ts: m.ts || 0 }));
    }

    function analizza(testi, escludi) {
        return unisci(null, (testi || []).map((t, i) => ({ testo: t, ts: i + 1 })), escludi);
    }

    // ---------- il ritratto, cioè quello che legge l'IA ----------
    // `ora` = il messaggio appena arrivato: conta più del passato (un sovrano
    // che di colpo alza la voce va seguito), ma non cancella l'abitudine.
    function registro(prof, ora) {
        const n = (prof && prof.n) || 0;
        let a = 0, c = 0;
        if (n) { a = ((prof.aulico + prof.latino) / n) * 2; c = (prof.colloq / n) * 2; }
        if (ora) {
            if (AULICO.test(ora) || LATINO.test(ora)) a += 1.5;
            if (COLLOQUIALE.test(ora) || CRUDO.test(ora)) c += 1.5;
        }
        if (!n && !ora) return 'nessun indizio';
        if (a - c >= 0.7) return 'aulico';
        if (c - a >= 0.7) return 'colloquiale';
        return 'medio';
    }

    function ritratto(prof, ora) {
        const p = Object.assign(profiloVuoto(), prof || {});
        const reg = registro(p, ora);
        if (!p.n) return { registro: reg, messaggi: 0, tratti: [], esempi: [] };
        const perFrase = p.parole / Math.max(1, p.frasi);
        const tratti = [];
        if (p.voi > p.tu * 1.5) tratti.push('dà del voi');
        else if (p.tu > p.voi * 1.5) tratti.push('dà del tu');
        if (perFrase < 9) tratti.push('frasi corte');
        else if (perFrase > 20) tratti.push('periodi lunghi');
        if (p.latino >= 2) tratti.push('infila citazioni latine');
        if (p.crudo >= 2) tratti.push('parla crudo, senza riguardi');
        if (p.urla > p.n * 0.6) tratti.push('scrive quasi sempre TUTTO IN MAIUSCOLO');
        else if (p.urla > p.n * 0.25) tratti.push('spesso scrive in maiuscolo, come chi alza la voce');
        if (p.getto > p.n * 0.6) tratti.push('scrive di getto, senza maiuscole');
        const tic = Object.keys(p.tic).filter(k => p.tic[k] >= 4 && p.tic[k] >= p.n * 0.12)
            .sort((x, y) => p.tic[y] - p.tic[x]).slice(0, 4);
        if (tic.length) tratti.push('parole sue ricorrenti: ' + tic.join(', '));
        // Esempi: il più lungo e l'ultimo, che insieme danno la misura.
        const c = p.campioni.slice();
        const lungo = c.slice().sort((x, y) => y.length - x.length)[0];
        const esempi = [];
        if (lungo) esempi.push(lungo);
        const ultimo = c[c.length - 1];
        if (ultimo && ultimo !== lungo) esempi.push(ultimo);
        const corto = c.slice().sort((x, y) => x.length - y.length)[0];
        if (corto && esempi.indexOf(corto) < 0) esempi.push(corto);
        return { registro: reg, messaggi: p.n, tratti, esempi: esempi.slice(0, 3) };
    }

    return { profiloVuoto, conta, unisci, analizza, registro, ritratto, visibili };
});
