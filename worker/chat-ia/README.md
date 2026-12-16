# Chat IA — Cloudflare Worker

Custodisce la chiave dell'API di Claude per la chat dei bot del single player.
Il perché e il disegno sono in `docs/regole/CHAT_IA.md`.

## Pubblicarla (una volta)

Servono: un account Cloudflare (gratuito), un account sulla Claude Console con credito, Node.js.

1. Crea una chiave API sulla Claude Console (platform.claude.com → API Keys). Non incollarla in nessun file.
2. In questa cartella:
   ```
   npm install
   npx wrangler login
   npx wrangler secret put ANTHROPIC_API_KEY
   npx wrangler deploy
   ```
   `wrangler login` apre il browser per entrare in Cloudflare; `secret put` chiede di incollare la chiave nel terminale (resta solo su Cloudflare).
3. `deploy` stampa l'indirizzo, tipo `https://timeline-war-chat-ia.<tuo-nome>.workers.dev`.
4. Mettilo in `src/js/ai-chat.js`, costante `ENDPOINT`. Per provarlo prima solo sul tuo browser, nella console della pagina:
   ```
   localStorage.setItem('tw_chat_ia', 'https://timeline-war-chat-ia.<tuo-nome>.workers.dev')
   ```

## Configurazione

`wrangler.toml`:
- `MODELLO`: il modello Claude. Default `claude-haiku-5-5` (circa 0,04 centesimi a messaggio).
- `ORIGINI`: i siti che possono chiamarla (il sito su GitHub Pages e il server locale).

## Protezioni

- La chiave è un segreto di Cloudflare, mai nel browser.
- Il prompt di sistema e lo schema della risposta stanno nella Worker: dal browser arriva solo la scheda del messaggio.
- Solo le origini in `ORIGINI`; scheda al massimo 12 KB; 20 richieste al minuto per IP (freno semplice, per istanza).
- Una promessa fuori dalla decisione del motore viene scartata (qui e di nuovo nel gioco).
- Consigliato: nel pannello Cloudflare, una regola di Rate Limiting sulla Worker e un tetto di spesa mensile sulla Claude Console.
