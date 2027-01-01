# Regole Master — cheat-sheet sempre caricato

## Fasi turno (`GameActions.PHASES`)
`schiera → costruisci → attacca → sposta`
Solo `game-actions.js` muta lo stato. Mai mutare `PLAYERS` direttamente.
`prepareGame` (`turnoDi=null`) → `beginMatch` (sorteggia ordine).
**Cedi il passo** (online, solo regni 🔗 Player, 1 volta a giro): 2 ore attive senza aprire il turno, o bottone prima di muovere → gioca il seguente, si rientra nello stesso giro. `GameActions.cediPasso`, soglia `GameRules.CEDI_MS` → `docs/sync/MULTIPLAYER_SYNC.md`.
Admin vs giocatore: `Risiko.isAdmin()`. `?local=1` → modalità locale + admin.

## Battaglia
`RisikoBattle.winChance(A, D, k)` — unico punto.
k = **1.4** chiuso (monti, foreste, paludi) · k = **2.6** aperto (pianure, steppe, deserti).
Due attacchi per turno (`firstCharge` + `resolveFullBattle`).
Limite conquista: servono ≥ **1.5 × difensori** per garantire successo.
Presidio minimo: `MIN_GARRISON = 1` → `spendableTroops = uomini − 1`.

## Popolarità
`Popularity.score(factors)` → `Popularity.plan(player)`.
Trappola turno 1: tassa leggera + guardia a 10 → salvo al turno 2.
Senza Capitale: `province÷3` reclute invece del normale.

## Produzione / raccolta
Risorse collegate dalla Capitale via route (`connectedOf`).
Isole: solo via nave (`seaLinksOf`). `pesteBlocco` blocca raccolta per 1 turno.

## Costanti chiave
| Costante | Valore |
|---|---|
| `MIN_GARRISON` | 1 |
| `CROCIATA_MINIMO` / `CROCIATA_FORZA` | 6 / 10 |
| `ORDER_MAX_MARKS` | 24 |
| `CHAT_KEEP` | 300 |
| `SeaRoutes.RANGE` Nave / Veliero | 12 (18 nei mari) / 170 (120 nei mari) |
| Bonus mura Città / Fortezza | +1 / +2 (`FORT_BONUS`) |
| Generale | +2 uomini in difesa e in attacco (`GENERAL_VALUE`, `genD`/`genA` in `battle.js`); cade per ultimo: muore solo se non resta nessun superstite (o con la provincia) |
| Prestigio di conquista | Capitale nemica +2, Città nemica +1 (`PRESTIGE_CAPITAL`/`PRESTIGE_CITY`); chi perde la Capitale −1 e la sposta nella sua Città con più uomini, senza benessere (`succeedCapital`) |
| Premi di guerra (`Wars`, guerre con `premi`) | 100 monete a provincia tolta al nemico (50 le altre); prestigio: vittoria piena +5, facile +1, pace negoziata +2, resa −2, riscatto −1; alleati +2 / −1 |
| Penale resa | −2 prestigio attaccando lo sconfitto entro 2 turni dalla resa (`Wars.RESA_TURNS`) |
| Reclute Fortezza | max 5 in tutto: +1 lì, +1 a 4 tue confinanti (le più sguarnite) |
| Cavaliere (attacco aperto / chiuso / vs Città / vs Fortezza / difesa) | 1,4 / 0,8 / 0,75 / 0,65 / 1 |
| `MERC_VALUE` / `MERC_SPREAD` | 1 / 0,25 |
| Spostamenti (dal ciclo III) | 3 Tipo A (max 5 uomini) oppure 1 Tipo B senza limite: a catena, fra due confinanti via terra (oltre 5 uomini, utente 2026-12-31), o in nave oltre 5 fino al carico; col Generale niente tetto, 2 di fila |
| `INNER_COST` Nave mari interni | 12–18 |
| `KNIGHT_VALUE` / `MERC_VALUE` | vedi RISORSE_ECONOMIA |
| Turno mongoli / grande passo | 21 / 36 |
| Peste Nera | turni 35–40 |
| Magazzino tetto per tipo (liv. 1/2/3) | 10 / 20 / 40 — +1000 monete a livello |
| Eccedenza a fine turno | 50 monete ogni 3 (su tutti i tipi), resto perso |
| Manutenzione | truppe ogni 7 turni, sempre (1 Grano/15 fanti, 1 Bestiame/5 cav.); strutture ogni 4 turni, da liv. 2; Grano non pagato: fino a 2 fanti dalla Capitale + 1 da N province a caso (N = Grano mancanti); dopo il turno della paga Grano e Bestiame non si saldano da sé, si sceglie con «Sfama le truppe» / «Nutri i cavalieri»; tregua del Grano turni 35-40 (niente conto; col debito 1 fante dalla Capitale + 1 dalla più popolosa a turno; primo conto dopo al 42) → `RISORSE_ECONOMIA.md` |

## Corpi di spedizione (v1 solo umani)
`B.corpiSpedizione = [{ id, prov, alleato, soldati, cav, merc }]` — struttura parallela su B, mai in `data-pieces`.
Difesa combinata A+B; provincia cade → nessun superstite. Conquista → testa di ponte di B.
Invio = movimento tipo B (esclusivo con tutto il movimento del turno). Destinazione: solo province di A che confinano con un nemico (no neutrali).
Il **rinforzo che si fonde** con l'alleato (provincia alleata confinante o via nave) si fa solo in fase sposta (`finalMove`) ed è movimento **tipo A**. In fase attacca niente marcia in aiuto: `sendReinforcements` rifiuta sempre (regola utente 2026-12-14).
Ritiro = richiamo immediato, costo modalità B (esclusivo con 3 spostamenti modalità A).
→ dettagli: `DIPLOMAZIA_FEDE.md § Corpi di spedizione`

## Gotcha obbligatori
- **`?local=1` sempre** in locale — punta Firebase PRODUZIONE senza.
- **Mai `window.confirm/alert`** → `Risiko.confirm({title,text,ok,tone}, onYes)`.
- **`MultiplayerSync` è `const`**, NON su `window` → `typeof MultiplayerSync !== 'undefined'`.
- **`provincePaths()`** non `querySelectorAll('path.state')` crudo (clone alone costiero).
- **`markerIndex`** non query in cicli su province (`refreshMapDisplay` ~20 ms budget).
- **`ownsBoard(player)`** su ogni pop-up che muta stato e sulle spunte di 📣 Aggiornamenti (admin non consuma pergamene).
- **`data/embedded_map.js`** MAI leggere per intero (~325K token).
- **`function` non `const` arrow** per alias in `app.js` (TDZ in `initMap`).
- **`DEV_ADMIN_BYPASS = true`** solo per test; `false` prima del rilascio.
