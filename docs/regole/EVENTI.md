# Eventi Storici, Spie e Spedizioni

## Framework eventi (`js/events.js`)
- Modulo puro: descrittori `{id, turn, fino, tipo, titolo, testo, onStart, onRound, onEnd}`.
- **Solo `game-actions.js`** applica: `applyEvents(turn)` + `tickEvents(turn)` in `endTurn`, prima di scismi/razzie.
- `onStart(ctx)` usa verbi: `muster`, `assault`, `pact`, `notify`, `spawnKingdom`, ecc.
- Stato persistente: `R().eventi() = { attivi:[...], fatti:[] }`. `fatti` = guardia anti-doppio scatto.
- `tickEvents` salta l'evento nel suo stesso giro di scatto (`rec.dal === turn`).

## Prima Crociata (turno 11)
Francia → Aleppo. Oste radunata dalla regione più piena (`MED_FR`).
Drena le vere truppe (`ctx.muster`). Min 6 uomini (`CROCIATA_MINIMO`), tetto 10 (`CROCIATA_FORZA`).
Funzione condivisa: `crusadeHost` in events.js.

## Crociata inglese (turno 21)
Inghilterra → Gerusalemme, da `Home_Counties`. Quota 90% degli uomini presenti.

## Invasione mongola (turno 21)
Nasce regno IA `predone` (`ctx.spawnKingdom`). Province: Urga, Uliastai, Buryatia — 35 uomini.
Dottrina: marcia verso occidente, `soloMete`, `nessunPatto`, `senzaFede`.
Rinforzi ogni 5 turni fino al 1350. **Grande passo turno 36**: `dottrinaSospesa=true`, bot → `costruttore`.
**Ritiro dell'Orda turno 31** (regola dell'utente, `INVASIONE_MONGOLA.ritiro`): l'Orda tiene solo Tianshan, Dzungaria,
Uliastai, Altai, Tuva, Gansu, Alxa; tutte le altre sue province tornano neutrali con **3 uomini** (`ctx.release` →
`GameActions.eventRelease`: Capitale→Città, via ventura/cavalieri/navi, vincolo di fede sciolto, strade potate).
Poi `dottrinaSospesa`, bot → `costruttore` (Chiuso), `controllo:'ai'`, niente più ondate; `player.ordaRitirata`
impedisce di ripeterlo. Pergamena "L'Orda si ritira" all'Orda e ai regni confinanti. Il presidio poi segue il
calendario normale delle neutrali (si alza soltanto): le terre del core salgono a 4 già dal turno 31.

## Selgiuchidi (turno 9)
Province: Tabriz, Urmia, Erzurum, Diyarbakir (6 uomini). Marcia → Terra Santa → Costantinopoli.
`levaCiclo: 5` — 5 reclute libere a ogni ciclo chiuso.

## Sultanato di Delhi e Impero Giapponese (turno 31)
- **Sultanato di Delhi**: Delhi, Rajputana, Punjab (5 uomini ciascuna), 1500 monete, fede musulmana, Equilibrato; mete Gujarat, Central_India, Awadh, Sindh.
- **Impero Giapponese**: Chugoku, Kansai, Shikoku (5 uomini ciascuna), 1500 monete, fede dharmica, Equilibrato; mete Kyushu, Chubu, Kanto, Tohoku. Una Città nel Kanto si chiama Edo.
- Obiettivi: un capitolo fisso ciascuno (`objectives.js`, ciclo IV).
- **Bonus** (2026-12-04): quarta voce da 5 punti fuori dai tre gradini (`bonus: true` nel binario). Delhi: 10 province in tutto. Giappone: Busan, Yangho e Seoul.

## Impero Cinese (turno 37)
- Shanxi, Beijing, Zhili (5 uomini ciascuna), 1500 monete, giallo imperiale `#e3a400`, fede dharmica; mete Henan, Shandong, Xian, Nanjing.
- Nato a partita in corso al turno 37 (fatto nascere sul vivo e messo in coda al giro).
- Obiettivi ciclo IV (facili): 2 province fra Henan/Shandong/Xian/Nanjing (5) · 1000 monete (3) · Sicurezza 3 (2) · Bonus: 12 province in tutto (5). Fuori dal tabellone del prestigio.
- Obiettivi ciclo V: Ningxia, Hinggan e Sichuan con 4 uomini (5) · Sicurezza 4 e Benessere 2 (3) · un Mercato (2) (`docs/CICLO5_RICERCA.md`).

## Regno di Ayutthaya (turno 35)
- Kachin, Yunnan, Shan (5 uomini ciascuna), 1500 monete, arancione scuro `#c2570c`, fede dharmica; mete Chiang_Mai, Laos, Burma, Pegu, Bangkok.
- Evento con `recupero: true`: aggiunto a partita in corso, scatta anche al primo turno dopo il 35 se nessun client l'ha applicato.
- Obiettivi ciclo IV: Pegu, Chiang Mai e Laos con 3 uomini ciascuna (5) · Sicurezza 4 (3) · un Mercato (2) · Bonus: 10 province in tutto (5). Fuori dal tabellone del prestigio come Delhi e Giappone.

## Portogallo (turno 11), Bulgaria (turno 11), Norvegia+Svezia (turno 24)
- **Portogallo**: 5 uomini, `soloMare`+`conservatore`, 2000 monete + 3 Legno all'avvio.
- **Bulgaria**: carattere Chiuso, `soloMete` → Bulgaria; alleanza cercata con la Rus' e non belligeranza coi Bizantini (`pattiAmici`); nemica l'Ungheria, nessun patto coi musulmani.
- **Portogallo**: carattere Mercante (`opportunista`).
- **Impero del Mali** (creato dall'admin, nessun evento): Equilibrato; `custodia` contro i Mori a sud della sua frontiera settentrionale.
  Non si espande oltre il bordo nord della Mauritania (`limiteNord`).
- **Norvegia+Svezia**: 10 uomini, Danimarca vietata, meta condivisa Finlandia.

## Peste Nera (turni 35-40 inclusi)
Colpisce ogni regno, ogni turno, tranne gli esenti (`PESTE_ESENTI` in `events.js`: Mongoli, Delhi, Giappone, Ayutthaya, Cina, Danimarca, Svezia, Etiopia — questi ricevono solo la pergamena "risparmiati"). `plagueTier(sanità)` → uomini persi:
| Sanità | Capitale | ogni Città | province più popolose (no Capitale/Città) | raccolto |
|---|---|---|---|---|
| 0 | 3 | 2 | 2 in **tutte** | bloccato |
| 1 | 3 | — | 2 nelle top 3 | bloccato |
| 2 | 2 | 2 | 2 nelle top 3 | bloccato |
| 3 | 1 | 2 | 2 nelle top 3 | libero |
| 4 | 1 | 1 | 1 nelle top 3 | libero |
| 5 | 1 | 1 | 1 nella più popolosa | libero |
`eventDecimate`: presidio minimo rispettato. **Chi muore** (`GameRules.plagueVictims`, regola dell'utente 2026-11-27): soldati **a caso** (i mercenari non cadono per primi); **cavalieri** immuni dove i fanti sono almeno il **triplo** (giudicato prima del contagio), altrove ogni morto ha il **30%** di essere un cavaliere; il **Generale** non è mai colpito.
`pesteBlocco` su `player`: consumato in `beginTurn` del giro dopo.

## `spawnKingdom`
Crea regno a partita in corso, accodato in fondo all'ordine.
`endTurn` rilegge ordine VIVO (`ordAfter`) prima di ruotare.
`soloLibere`: scarta province già di un ALTRO regno; `ripiego` cerca confinanti libere.
Una provincia già del regno che nasce (record riusato, assegnata dall'editor) conta come libera: prende i suoi uomini lì, niente ripiego (bug del 1300: Delhi finiva su Ngari/Awadh/Central_India, il Giappone su Kyushu).
Non nasce con la Capitale. Nome già esistente → RIUSATO (non clonato).
`NON_SORTEGGIABILI` in setup.js. `player.nato` → `Popularity.graceBonus`.

## Cronache (`js/chronicles.js`)
Vignette di colore (non eventi datati). `Chronicles.pick(sit)` su soglie di situazione.
Anti-spam: una sola per regno, cooldown 5 turni, due dello stesso gruppo non insieme.
`recordCronaca` in player-board: la vignetta scelta diventa un avviso in `eventiAvvisi` (📣 Aggiornamenti).

## Spie (`js/spies.js`)
300 monete, 3 turni di durata, max 3 per regno, bersaglio entro 5 confini.
`Spies.active(spie, turno)`: scadenza calcolata a ogni lettura, non salvata.
`markTargets(null, ids, 'spia')`: unico ordine senza provincia di partenza.
I bot non comprano spie (leggono lo stato vero direttamente).

## Spedizioni (`game-actions.js` + `sea-routes.js`)
Solo Veliero, solo umano. Rotta lunga che non si conclude nel turno.
`player.spedizioni = [{id, dir, carico, merc, x, y, turno}]`.
`advanceExpeditions` in `beginTurn`: avanza + pedaggio naufragi (10% per turno, prob 15% da t=1).
`expeditionLand`: conquista normale, sbarco totale.

## Popoli indigeni d'America (turno 48)

Evento `popoli-indigeni` (`js/events.js`): sei regni IA — Impero Azteco, Città Maya, Confederazione Muisca, Impero Inca, Tribù Tupi-Guaraní, Popolo Mapuche — 3 province con 6 uomini, 1500 monete, nessun annuncio. Sono popoli DEBOLI: nascono su quelle tre province e basta, con un tetto di 4 scritto nella spec (`maxProvince: 4`, rispettato da `eventSpawnKingdom`) perché nessuno possa farli sorgere padroni di mezzo continente (regola dell'utente, 2026-12-30). Il resto delle Americhe resta neutrale: devono crescere giocando. Attenzione: una «Nuova partita» lanciata quando i sei esistono già come record dà loro un feudo come a ogni altro regno — non è la nascita per evento. In rete (`subitoDal: 45`) nascono alla prima fine turno; in single player al 48 (1470).

Carattere in `js/doctrines.js`: rivalità (`nemici`, `mete`), `marinai` (Nave appena possibile, mai il Veliero; `raggioAmbasceria: 50` solo per le ambascerie, Messico→Cuba ma non l’Europa; patti con gli stranieri), `indole` e `chat.europei` (voci dette da bot.js, vestite dalla chat IA — docs/regole/CHAT_IA.md), `levaCiclo: 5`, `gruppo` = voce unica nell'elenco regni dell'editor. Per il Nord America: stessi agganci, altro `gruppo`.
