# Chat IA — i bot parlano con parole vive

Deciso con l'utente il 2026-12-16. Pubblicazione della Worker: `worker/chat-ia/README.md`.

## Il principio: il motore decide, l'IA parla
Come CICERO di Meta (Diplomacy): la decisione la prende il gioco, il modello linguistico la dice soltanto.
Lasciato libero, un modello rompe le promesse circa una volta su due; qui non può.

1. Un umano scrive a un regno-bot, in **privato** o nella **chat pubblica**. In pubblico risponde il regno nominato (anche col nome del popolo: "bizantini", "russi"); se non ne nomina nessuno, in solitaria risponde un regno-bot confinante col mittente, a caso. La scheda dice il `canale`: in pubblico il bot parla sapendo che ascoltano tutti.
2. `player-board.js` → `botReplyDecision`: la decisione di sempre (stato vero, azioni in coda con `queueChatRequest`) → `{ testo, promesse, intento }`. `testo` è la frase preimpostata.
3. Se la chat IA è accesa (`AiChat.enabled()`: basta l’indirizzo della Worker — dal 2026-12-30 anche nella partita ONLINE, regola dell’utente), `js/ai-chat.js` compone la **scheda** e la manda alla Worker.
4. La Worker chiede a Claude `{ testo, promesse }` in uno schema fisso.
5. Passa solo se le promesse stanno fra le `promesse_consentite`. Altrimenti, o se la rete cade, si invia la frase preimpostata. La chat non resta mai muta.

## La scheda (cosa sa il bot)
- `anno`, `regno` (nome, carattere, motto, fede, province, livello), `mittente` (nome, fede, province)
- `rapporto`: patti in vigore, se confinano, forza relativa
- `diario`: fatti scritti dal **motore**, non dall'IA (aggressioni nei due sensi con anno e provincia, province nostre che lui tiene ancora)
- `conversazione`: gli ultimi 8 messaggi del filo privato
- `messaggio`, `intento_del_messaggio`, `decisione` (`sostanza` + `fatti` + `promesse_consentite`)

I **fatti** della decisione li scrive il motore (`player-board.js`), per le domande concrete:
- **mercato** (`merciFatti` + `Bot.chatTradeIdea`): il bot calcola lo scambio che gli conviene DAVVERO adesso (lo stesso del suo turno). Se c'è: "vi manderemo una proposta" con merci e quantità. Se no: "Non siamo interessati per ora, magari in futuro". Più le merci in abbondanza, e che una carovana dell'umano la valuta nel merito.

**Mai le tendenze in chat** (regola dell'utente, 2026-12-16): le risposte strategiche del Difficile (es. carovane di iniziativa dal terzo ciclo) sono inclinazioni, non regole. Non entrano nei fatti e non sono un motivo per rifiutare una proposta che conviene.
- **rinforzi** (`rinforziFatti`): cosa fa il patto (truppe solo dopo la firma); per ogni regno nominato (anche "russi", "mori", "tedeschi": `POPOLI`) se ha davvero attaccato il mittente negli ultimi 3 turni, se confiniamo, i patti con lui, le province.

La Worker taglia una risposta troppo lunga alla fine dell'ultima frase intera (420 caratteri).

Promesse possibili oggi: `araldo_patto` (alleanza, non belligeranza o rinforzi messi in coda), `proposta_scambio` (mercato).

## Il bot parla come il giocatore
Richiesta dell'utente, 2026-12-18: se il giocatore scrive in modo storico e aulico, il bot risponde aulico; se scrive diretto e rilassato, il bot si fa diretto anche lui.
- `voce_del_giocatore`: i suoi ultimi 4 messaggi (pubblici e privati), da `playerVoice` in `player-board.js`.
- `registro_del_giocatore`: stimato in `ai-chat.js` sul messaggio attuale (conta più dei vecchi): **aulico** ("Maestà", "Vostra", "Iddio", "Sire"…), **colloquiale** ("ehi", "senti", "come butta", "!!"…), **medio**.
- In colloquiale il bot usa il nome breve ("Polonia") e può dare del tu, senza slang da internet; non commenta mai il tono del giocatore.
- `decisione.vincolante`: true se c'è un fatto o un impegno vero (mercato, patti, rinforzi, iniziative). Se è false, la frase fissa è solo l'umore del bot e l'IA risponde liberamente nel merito, senza impegni.

## I bot scrivono per primi (in privato)
Richiesta dell'utente, 2026-12-18: i bot "possono, non devono sempre" aprire loro una conversazione privata. A fine turno di un bot (`botReachOut` in `player-board.js`, solo in solitaria e solo se è in contatto col giocatore) il **motore** cerca un motivo vero:

| Motivo | Quando | Probabilità |
|---|---|---|
| Torto | il giocatore lo ha attaccato nell'ultimo giro | 60% |
| Aiuto | un terzo regno lo ha attaccato nell'ultimo giro: "da che parte state?" | 45% |
| Scambio | `Bot.chatTradeIdea` trova uno scambio che gli conviene; la proposta parte al suo turno | 35% |
| Saluto | primo contatto col giocatore | 35% |
| Patto | confinano, nessun patto, il bot firmerebbe una non belligeranza; l'araldo parte al suo turno | 25% |
| Circostanza | nessun altro motivo | 12% |

Si prende il motivo più forte e si tira il dado. Al più **un** messaggio spontaneo per giro di turni, e lo stesso bot non riscrive prima di 3 turni.

**Dal 2027-01-02** (recensione: «tutti mi scrivevano le stesse identiche cose», e la Francia muta dopo aver perso la Capitale):
- motivi nuovi: Capitale perduta (sempre, subito), province ancora in mano sua, provincia ripresa, Capitale altrui caduta, confine lasciato vuoto, regno troppo grande. Tolta la frase di circostanza senza un fatto dietro;
- un torto fresco passa davanti alla regola «uno per giro»; la Capitale perduta accorcia la pausa a 2 turni. Gli altri motivi non si ripetono due volte di fila;
- ogni regno ha la sua **penna** (`regno.penna`: asciutta, ironica, solenne, pratica…), stabile per tutta la partita; ogni lettera ha un **taglio** (come attacca) e una **consegna** estratta a caso. La consegna è un atteggiamento, mai una frase: se è una frase, l'IA la ricopia;
- la scheda porta la conversazione vera e le ultime lettere degli altri regni, da non imitare;
- la Worker usa `effort: medium` quando apre il discorso il bot (circa 5-6 s), `low` nelle risposte.
 La scheda ha `iniziativa: true`: la Worker apre la conversazione invece di rispondere.

I messaggi dei bot si leggono come quelli del giocatore: testo dritto, non corsivo.

## Stato del prototipo
- ✅ Chat privata e pubblica coi bot, in single player e online
- ✅ Online risponde la plancia di CHI HA SCRITTO (`mayAnswer` in player-board.js): l’id fisso del messaggio evita i doppioni se risponde anche l’admin. Gli impegni presi a parole (`queueChatRequest`) si salvano con `patchPlayer`, perché chi scrive non sta giocando il turno del bot
- ✅ INIZIATIVA dei bot (`Bot.reachOut` in js/bot.js, dal 2026-12-31, regola dell'utente): un regno dell'IA ogni tanto apre LUI la conversazione privata con un umano, e **solo nel proprio turno** (gira dentro `turnScript`, quindi in rete parte anche dal motore headless; prima stava in player-board.js ed era single player soltanto — online non è mai partita). Il motivo lo sceglie il motore (`reachOutReason`: torto fresco 0.6, chiedere da che parte stai 0.45, scambio conveniente 0.35, patto 0.25, saluto di primo contatto 0.35, circostanza 0.12) e, se promette, l'azione è già in coda (`queueChatRequest`). Freni: un regno non riapre bocca prima di 3 turni (`player.ultimaIniziativa`), uno solo per giro, l'Orda tace
- ✅ SA SOLO QUELLO CHE HA LETTO (2027-01-02, regola dell'utente): un regno conosce del suo interlocutore soltanto le lettere che si sono scambiati, quello che ha detto in piazza, e i fatti visibili sulla mappa. Il profilo di voce si ricostruisce ogni volta con `Voce.visibili(chat, chi, altro)` — piazza più lettere ricevute da lui — e non vive più su `player.voce`, che era il corpus intero, lettere private ad altri regni comprese. Con chi non ha mai parlato il registro resta `nessun indizio` e la chat IA ripiega sull'italiano sobrio. `nostre_lettere_recenti` sono le ultime lettere di CHI SCRIVE (prima erano quelle degli altri regni allo stesso giocatore: roba mai letta). Il prompt del Worker lo ripete come divieto
- ✅ Il comportamento dei sei popoli d'America ha una scheda sua: **`POPOLI_AMERICA.md`** (indoli, stadi, parole, freni). Si aggiorna a ogni decisione nuova
- ✅ TRE STADI coi popoli d'America (`quadroAmerica` in bot.js, 2027-01-02): **amichevole** finché non ci ha fatto torti → **diffidente** se ha colpito un popolo almeno una volta o tiene 8+ province in America → **ostile** se ha attaccato NOI, tiene una nostra provincia, o ha colpito i popoli 3 volte. Colonizzare terre vuote non è un'offesa; allungare le mani sui popoli sì. A ogni stadio le sue frasi: `contatto` (accoglienza), `avvertimento`, `rottura`, tutte scritte in carattere per ciascuno dei sei popoli in `doctrines.js`. La rottura si dice UNA volta (notaVoce `rotto:<id>`), poi restano le reazioni `attaccati`, al massimo una ogni due turni
- ✅ NIENTE CHAT GLOBALE dai bot (2027-01-02, regola dell'utente): nessun regno dell'IA apre la piazza di sua iniziativa. L'annuncio pubblico dello sbarco dei popoli americani è diventato una parola in PRIVATO a chi è sbarcato davvero (e solo se in contatto): al turno 47 i sei popoli avevano riempito la chat globale con cinque annunci nello stesso giro, letti anche da Giappone e Delhi. In piazza i bot rispondono solo se qualcuno li nomina.
- ✅ UNA VOCE PER GIRO: `popoloSpeaks` e `Bot.reachOut` condividono la stessa sbarra (`iniziativaGiro`). Passa davanti solo un fatto grave e fresco (un attacco appena subito), così una reazione vera non resta zitta.
- ✅ QUANDO APRE IL BOT, niente messaggi veri del giocatore nella scheda (`voce_del_giocatore: []` se `iniziativa`): il modello li leggeva come appena ricevuti e rispondeva a cose mai dette — i Maya alla Castiglia, «abbiamo letto le tue parole», che non aveva scritto nulla. Resta il ritratto astratto (registro + tratti). Il prompt del Worker lo ripete come divieto.
- ✅ PROFILO DI VOCE del giocatore (`src/js/voce.js`, dal 2026-12-30): il registro non si indovina più sul solo messaggio appena arrivato, si impara su TUTTI i suoi messaggi. Contatori su `player.voce` (registro, tu/voi, lunghezza dei periodi, maiuscolo, latino, parole sue ricorrenti), aggiornati a ogni giro di chat da `imparaVoceMia` (player-board.js) e salvati con la partita: online la chat tiene solo gli ultimi 60 messaggi, il profilo resta. Nella scheda diventano `registro_del_giocatore`, `profilo_voce.tratti` e `voce_del_giocatore`. Il messaggio attuale pesa comunque di più (`Voce.registro`). Vale in rete e nel single player; prova: `node scripts/prova-voci.js`, skill `voci-ia`
- ✅ Voci dei POPOLI INDIGENI (js/bot.js, `popoloSpeaks`): primo incontro, sbarco, attacco subito, complotto e trame passano dall’IA con i fatti del motore; mai impegni, al più una voce ogni 3 turni per popolo
- ✅ Ripiego sulla frase preimpostata (provato: risposta buona, promessa non consentita, rete giù)
- ✅ Worker pubblicata: https://timeline-war-chat-ia.timeline-war.workers.dev (Haiku 5.5)
- ✅ Messaggi privati spontanei dei bot
- ❌ Promesse a parole oltre ai due tipi, voce propria per ogni regno (oggi: carattere + fede)
