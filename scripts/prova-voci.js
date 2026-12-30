#!/usr/bin/env node
// ============================================================
// PROVA DELLE VOCI — come risponderebbe l'IA ai messaggi veri dei giocatori
//
// Legge un archivio di chat (quello della partita online sta in
// salvataggi/film-partita-online/chat.json), ricava il PROFILO DI VOCE di ogni
// regno umano (js/voce.js) e mostra, messaggio per messaggio, la scheda che
// arriverebbe alla chat IA: registro, tratti, esempi, carattere del bot che
// risponde (js/doctrines.js).
//
// Con --worker chiama davvero la Cloudflare Worker e stampa le PAROLE di Claude.
// Senza, non tocca la rete e non costa nulla: si legge la scheda e basta.
//
// ATTENZIONE: qui la DECISIONE del motore non c'è (serve la partita viva), e si
// usa una decisione di comodo ricavata dalle parole del messaggio. In partita la
// sostanza la detta game-actions/bot.js — questa prova serve alla VOCE, non alle
// decisioni.
//
//   node scripts/prova-voci.js                      profili di tutti i regni
//   node scripts/prova-voci.js --regno Castiglia    solo quel regno, coi messaggi
//   node scripts/prova-voci.js --regno Castiglia --worker --n 6
// ============================================================

const fs = require('fs');
const path = require('path');

const RADICE = path.join(__dirname, '..');
globalThis.window = globalThis;
const Voce = require(path.join(RADICE, 'src/js/voce.js'));
require(path.join(RADICE, 'src/js/doctrines.js'));
const Doctrines = globalThis.Doctrines;

const arg = (nome, pre) => {
    const i = process.argv.indexOf('--' + nome);
    return i < 0 ? pre : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true);
};
const CHAT = arg('chat', path.join(RADICE, 'salvataggi/film-partita-online/chat.json'));
const SOLO_REGNO = arg('regno', null);
const QUANTI = parseInt(arg('n', 8), 10) || 8;
const USA_WORKER = !!arg('worker', false);
const ENDPOINT = arg('endpoint', 'https://timeline-war-chat-ia.timeline-war.workers.dev');
const ORIGINE = arg('origine', 'http://localhost:5500');

// I sei popoli d'America: a turno rispondono loro (sono i regni con `gruppo`).
const POPOLI = ['Impero Azteco', 'Città Maya', 'Confederazione Muisca', 'Impero Inca', 'Tribù Tupi-Guaraní', 'Popolo Mapuche'];

const msgs = JSON.parse(fs.readFileSync(CHAT, 'utf8'))
    .filter(m => m && m.regno && m.testo && !m.bot && !m.papa && m.regno !== 'Il Papa');
const REGNI = [...new Set(msgs.map(m => m.regno))];

function profiloDi(nome) {
    const suoi = msgs.filter(m => m.regno === nome).map(m => ({ testo: m.testo, ts: m.ts || 0 }));
    return { prof: Voce.unisci(null, suoi, REGNI), suoi };
}

// Decisione di COMODO (vedi l'avvertenza in testa): dalle parole del messaggio
// si indovina l'intento e si scrive una sostanza plausibile, del tipo che il
// motore produce davvero.
function decisioneFinta(testo, bot) {
    const t = String(testo).toLowerCase();
    if (/mercat|commerc|scambi|rotta|carovan|risors|legno|grano|pietra|argilla|bestiame/.test(t))
        return { intento: 'mercato', testo: 'Il nostro mercato è aperto, ma non trattiamo con chi non confina con noi né ha un patto con noi.',
            fatti: ['Non confiniamo e non abbiamo patti: senza l\'uno o l\'altro la rotta non si apre.'], promesse: [] };
    if (/allean|patto|non belliger|pace|accordo/.test(t))
        return { intento: 'nonbelligeranza', testo: 'Accettiamo una non belligeranza: al nostro turno vi manderemo l\'araldo.',
            fatti: ['Non c\'è sangue fra noi: un patto si può firmare.'], promesse: ['araldo_patto'] };
    if (/guerra|attacc|vendetta|invas|cavalleria|truppe|minacc/.test(t))
        return { intento: 'minaccia', testo: 'Le vostre parole non ci spaventano: le nostre province sono presidiate.',
            fatti: [], promesse: [] };
    if (/salut|piacere|incontr|conoscere|buongiorno|sono /.test(t))
        return { intento: 'saluto', testo: 'Vi salutiamo: per ora ci limitiamo a guardarvi.', fatti: [], promesse: [] };
    return { intento: 'default', testo: 'Prendiamo atto delle vostre parole, nulla di più per ora.', fatti: [], promesse: [] };
}

function schedaPer(botNome, mittNome, m, prof, storia) {
    const d = Doctrines.of(botNome) || {};
    const dec = decisioneFinta(m.testo, botNome);
    const rit = Voce.ritratto(prof, String(m.testo || ''));
    return {
        anno: 1000 + (Math.max(1, m.turno || 1) - 1) * 10,
        canale: m.to ? 'privato' : 'pubblico',
        regno: { nome: botNome, carattere: d.indole || '', motto: '', fede: 'nativi', province: 6, livello: 'normale' },
        mittente: { nome: mittNome, fede: 'cristiani', province: 20 },
        rapporto: { patti: [], confinanti: false, forza_nostra: 'più debole di lui' },
        diario: [],
        conversazione: (storia || []).slice(-6).map(x => ({ da: x.regno, testo: String(x.testo).slice(0, 300) })),
        iniziativa: false,
        messaggio: String(m.testo).slice(0, 600),
        intento_del_messaggio: dec.intento,
        voce_del_giocatore: rit.esempi,
        registro_del_giocatore: rit.registro,
        profilo_voce: { messaggi: rit.messaggi, tratti: rit.tratti },
        decisione: { sostanza: dec.testo, vincolante: true, fatti: dec.fatti, promesse_consentite: dec.promesse }
    };
}

function chiediAllaWorker(scheda) {
    return fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Origin': ORIGINE },
        body: JSON.stringify(scheda)
    }).then(r => r.json()).then(r => r && r.testo ? r.testo : '[nessuna risposta: ' + JSON.stringify(r) + ']')
      .catch(e => '[rete: ' + e.message + ']');
}

(async function () {
    const elenco = SOLO_REGNO
        ? REGNI.filter(r => r.toLowerCase().includes(String(SOLO_REGNO).toLowerCase()))
        : REGNI;
    if (!elenco.length) { console.log('Nessun regno trovato per "' + SOLO_REGNO + '".'); return; }

    console.log('ARCHIVIO: ' + CHAT + '  (' + msgs.length + ' messaggi di ' + REGNI.length + ' regni)\n');
    if (!SOLO_REGNO) {
        console.log('PROFILI DI VOCE'.padEnd(26) + 'msg  registro      tratti');
        elenco.map(r => [r, profiloDi(r).prof]).sort((a, b) => b[1].n - a[1].n).forEach(([r, prof]) => {
            const rit = Voce.ritratto(prof);
            console.log(('  ' + r).padEnd(26) + String(rit.messaggi).padStart(3) + '  ' +
                rit.registro.padEnd(13) + rit.tratti.join('; '));
        });
        console.log('\nPer vedere le risposte: --regno <nome> [--worker]');
        return;
    }

    for (const regno of elenco) {
        const { prof, suoi } = profiloDi(regno);
        const rit = Voce.ritratto(prof);
        console.log('='.repeat(72));
        console.log(regno + '  —  ' + rit.messaggi + ' messaggi, registro ' + rit.registro.toUpperCase());
        console.log('tratti: ' + (rit.tratti.join('; ') || '—'));
        console.log('='.repeat(72));
        const scelti = suoi.slice(-QUANTI);
        for (let i = 0; i < scelti.length; i++) {
            const grezzo = msgs.filter(m => m.regno === regno)[suoi.length - scelti.length + i];
            const bot = POPOLI[i % POPOLI.length];
            const scheda = schedaPer(bot, regno, grezzo, prof, msgs.filter(m => m.regno === regno).slice(0, suoi.length - scelti.length + i));
            console.log('\n[T' + (grezzo.turno || '?') + '] ' + regno + ' → ' + (grezzo.to || 'piazza'));
            console.log('  « ' + String(grezzo.testo).replace(/\s+/g, ' ').slice(0, 200) + ' »');
            console.log('  scheda: registro ' + scheda.registro_del_giocatore + ' · intento ' + scheda.intento_del_messaggio +
                ' · promesse [' + scheda.decisione.promesse_consentite.join(', ') + ']');
            console.log('  motore: ' + scheda.decisione.sostanza);
            if (USA_WORKER) {
                const testo = await chiediAllaWorker(scheda);
                console.log('  ' + bot.toUpperCase() + ': ' + testo);
            } else {
                console.log('  (' + bot + ' risponderebbe qui — rilancia con --worker per le parole vere)');
            }
        }
        console.log('');
    }
})();
