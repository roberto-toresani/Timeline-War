# Chat IA — i bot parlano con parole vive (single player, prototipo)

Deciso con l'utente il 2026-12-16. Pubblicazione della Worker: `worker/chat-ia/README.md`.

## Il principio: il motore decide, l'IA parla
Come CICERO di Meta (Diplomacy): la decisione la prende il gioco, il modello linguistico la dice soltanto.
Lasciato libero, un modello rompe le promesse circa una volta su due; qui non può.

1. Un umano scrive a un regno-bot, in **privato** o nella **chat pubblica**. In pubblico risponde il regno nominato (anche col nome del popolo: "bizantini", "russi"); se non ne nomina nessuno, in solitaria risponde un regno-bot confinante col mittente, a caso. La scheda dice il `canale`: in pubblico il bot parla sapendo che ascoltano tutti.
2. `player-board.js` → `botReplyDecision`: la decisione di sempre (stato vero, azioni in coda con `queueChatRequest`) → `{ testo, promesse, intento }`. `testo` è la frase preimpostata.
3. Se la chat IA è accesa (`AiChat.enabled()`: single player + indirizzo della Worker), `js/ai-chat.js` compone la **scheda** e la manda alla Worker.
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

## Stato del prototipo
- ✅ Chat privata e pubblica coi bot, solo in single player
- ✅ Ripiego sulla frase preimpostata (provato: risposta buona, promessa non consentita, rete giù)
- ⏳ Worker da pubblicare (account Cloudflare + chiave della Claude Console)
- ❌ Messaggi spontanei dei bot, promesse a parole oltre ai due tipi, voce propria per ogni regno (oggi: carattere + fede)
