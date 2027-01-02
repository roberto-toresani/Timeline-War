---
name: voci-ia
description: Prova e regola la VOCE dei regni IA — il profilo di voce del giocatore (src/js/voce.js) e le risposte della chat IA. Usala quando l'utente chiede "prova le voci", "come risponderebbe l'IA a X", "simula le risposte dei bot", "il bot non parla come il giocatore", "tara il registro", o quando tocchi doctrines.js / ai-chat.js / il prompt della Worker.
---

# Le voci dei regni IA: profilo del giocatore e risposte

Il principio non si tocca mai: **il motore decide, l'IA parla**
(`docs/regole/CHAT_IA.md`). Una prova delle voci riguarda COME parlano i regni, mai
cosa decidono. Se una risposta dice una cosa sbagliata, il difetto sta nella
decisione (`bot.js`, `player-board.js` → `botReplyDecision`), non nella voce.

## I tre pezzi

| Pezzo | File | Che fa |
|---|---|---|
| Profilo di voce | `src/js/voce.js` | impara come scrive il giocatore: registro, tu/voi, lunghezza, maiuscolo, latino, parole sue. Puro, gira anche in Node |
| Scheda | `src/js/ai-chat.js` | mette profilo + decisione + fatti nella scheda per la Worker |
| Parole | `worker/chat-ia/src/index.js` | il prompt fisso: punto 7 = registro e tratti |

Il profilo vive su `player.voce`, si aggiorna a ogni giro di chat
(`imparaVoceMia` in `player-board.js`) e si salva con la partita: online la chat
tiene solo gli ultimi 60 messaggi, il profilo no.

## Provare senza spendere

```
node scripts/prova-voci.js                      profilo di ogni regno dell'archivio
node scripts/prova-voci.js --regno Castiglia    ultimi messaggi + scheda che ne esce
```
L'archivio predefinito è `salvataggi/film-partita-online/chat.json` (la partita
online vera). Con `--chat <file>` se ne usa un altro.

## Provare con Claude (costa, poco)

```
node scripts/prova-voci.js --regno Inghilterra --worker --n 4
```
Chiama la Worker pubblicata e stampa le parole vere di Haiku. Tieni le chiamate
sotto 20 al minuto (freno della Worker) e chiedi all'utente prima di farne molte.
Nel browser, invece, si prova senza rete sostituendo il trasporto:
`AiChat._setTransport((url, scheda) => Promise.resolve({ testo: '...', promesse: [] }))`.

**Attenzione**: nello script la decisione del motore è di comodo (indovinata dalle
parole). Serve a provare la VOCE. Per provare anche le decisioni serve la partita:
apri `index.html?local=1`, carica uno stato e manda i messaggi con
`MultiplayerSync.sendChat` (il primo giro di chat semina solo il filtro dei
doppioni: il secondo messaggio è quello che fa rispondere il bot).

## Se il registro è sbagliato

1. Guarda il profilo: `node scripts/prova-voci.js --regno <nome>`.
2. I segnali stanno in cima a `src/js/voce.js` (`AULICO`, `COLLOQUIALE`, `LATINO`,
   `CRUDO`, `TU`, `VOI`, `COMUNI`). Niente preposizioni fra gli intercalari
   ("fra", "dai", "tipo" sono italiano normale, non parlato giovane).
3. Le soglie dei tratti stanno in `ritratto()`: sono proporzioni sul numero di
   messaggi, non numeri fissi — un giocatore che urla due volte su sessanta non
   "scrive in maiuscolo".
4. Dopo ogni modifica rilancia lo script su TUTTO l'archivio e guarda che nessun
   regno cambi registro senza motivo.

## Se cambi il prompt della Worker

`worker/chat-ia/src/index.js` → serve il deploy, altrimenti online resta il vecchio:
```
cd worker/chat-ia && npx wrangler deploy
```
I campi nuovi della scheda arrivano comunque al modello (la Worker la inoltra
intera), ma senza una riga nel prompt non li usa davvero.

## Carattere dei regni

L'indole e le frasi preimpostate stanno in `src/js/doctrines.js` (`indole`, `chat`).
Le frasi preimpostate NON sono scarti: sono il ripiego quando la Worker non
risponde, e la sostanza che l'IA deve dire. Se cambi l'indole, riprova le voci.

## Che cosa un regno può sapere (dal 2027-01-02)

Il profilo di voce NON è più il corpus intero del giocatore e non vive più su
`player.voce`: si ricostruisce a ogni messaggio con `Voce.visibili(chat, chi, altro)`,
cioè soltanto quello che ha detto in piazza e le lettere che ha mandato a quel
regno. Chi non gli ha mai parlato non sa come parla: registro `nessun indizio`.

Quindi `scripts/prova-voci.js`, che profila un regno su TUTTO l'archivio, dice come
scrive un giocatore in assoluto, non quello che un singolo bot vede. Per provare
davvero una risposta, filtra prima l'archivio sulle due persone in causa.
