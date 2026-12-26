# UI Plancia — Implementazione

## Struttura generale
- **La mappa è il fondo e prende tutto**: niente tre colonne, niente scorrimento durante il turno.
- **Colonna del turno a destra** (`#board-right`, `--turn-col`): linguetta, aperta/chiusa.
- **Dock** (`#board-dock`, dentro la cornice mappa): pulsanti che aprono fogli a tutta visuale.
- **Fogli** (`#board-sheets`, `showSheet()`): 👑 Corona, 🕊 Diplomazia, ⚖ Mercato. Esc chiude.
  - Corona, Obiettivi e Chat sono `peek` (non coprono la mappa). Mercato e Diplomazia stanno a tutta visuale: la mappa ce l'hanno dentro.
- **Pop-up costi** (`#bp-costs-pop` 📜): apribile/richiudibile in qualsiasi momento, anche sopra un foglio.

## Comandi dalla mappa
- Attacco e spostamento si comandano dalla mappa, non da elenchi.
- `markTargets(fromId, ids, kind)` dipinge sul layer `#order-marks`; `clearTargets()` svuota.
- **kind**: `attacca`/`sposta` → retino + bordo interno; `spia`/`partenza` → trattino leggero.
- Layer `pointer-events:none` → i clic passano al path sotto; `order-clickable` per il cursore.
- `orderTargets` (player-board.js): indice id→bersaglio dell'ultimo render. Se la provincia è lì = ordine; altrimenti = selezione.
- Province accese come **partenza** spostamento NON stanno in `orderTargets` (clic = scelta, non ordine).

## Retino
- **Retino, non contorno**: righe diagonali nel colore della fase, **ritagliate dentro** il poligono.
- Pattern `#order-hatch-*` + clip path per provincia; si creano una volta (`orderClip`/`orderHatch`) e si riusano.
- Pattern `userSpaceOnUse` → scala con lo zoom. Mai dipingere il fill dei path (`refreshMapDisplay` lo sovrascrive).
- `!important` sui tratti CSS residui (`order-spy` in `board.css`): molti path SVG hanno `style="stroke"` inline.

## Cursore d'ordine (`#map-order-hud`)
- Si costruisce una volta (`buildOrderHud`) e poi si aggiorna (`syncOrderHud`).
- Insegue la provincia con `requestAnimationFrame`; rimane dentro la cornice (`placeOrderHud` fa clamp).
- **Riga per reparto** quando la partenza ha cavalieri (`squadRowsHtml`/`setSquad`).
- **Un'unica conferma** per cursore e elenco (`askAttack()` / `askMove()`).
- L'elenco "Tutti i bersagli" resta **sempre chiuso** (aprirsi da sé chiudeva, per la fisarmonica, la bussola del Veliero). Sopra `ORDER_MAX_MARKS = 24` si divide per regno (`byOwner`, classe `bp-owner`, mai `bp-fold`) e la mappa usa un contorno leggero (`order-far`).
- **Il clic vale su ogni bersaglio**, anche di un mezzo non scelto: `openOrder` cambia nave da sé.
- **Spedizioni in mare**: coste cliccabili in `landTargets`, conferma unica `askLanding()`. Le coste proprie valgono solo dopo «Scegli l'approdo sulla mappa».

## Colonna del turno (destra)
- In alto: cruscotto `#bp-status` (una riga sola: oro, province+rinforzi, fede, scorte). Non scorre mai.
  - **Il cruscotto non deve crescere**: ogni riga in più schiaccia le fasi sotto (il bug "non scorre più
    in basso", sistemato rendendo `#board-right` scorribile per intero). Le cose nuove vanno nel corpo
    della fase pertinente, non qui.
- **Costi della corona** (fase Costruisci, cartella aperta `#fase-conti` → `#bp-upkeep`, `renderUpkeepForecast`):
  una riga per voce (truppe ogni 7, strutture ogni 3 da magazzino lvl 2, migliorie §6.1 ogni 5), col turno e
  le risorse chieste; gettone in rosso se le scorte di adesso non bastano (conti in fila scalati dalle stesse
  scorte). Dati da `GameActions.upkeepForecast(player)`, valido per ogni regno (umano o IA).
- Poi: 4 cartelle delle fasi `#bp-phases` con una riga di spiegazione.
- Poi: `#bp-body` (solo la cartella aperta).
- In fondo: bottone di avanzamento (fisso).
- Provincia selezionata: `.bsel-head` + `.bsel-meta` (2 righe, 4 tessere colorate). Id nascosti `p-owner`/`p-resource`/`p-name` ancora presenti perché `app.js` ci scrive a ogni clic.

## Fase costruisci — tessere-icona
- **Tessere-icona**, non elenco di scritte: `buildTile`/`costChips` in player-board.js, griglia `.bp-tiles`.
- Sagoma vera della pedina (symbol `#pc-…`, tinta col colore regno via `currentColor`).
- **Accesa** (`.can`, bordo oro) se fattibile; **spenta** (`.no`, grigio) se no. Gettone mancante in rosso.
- Nota sul motivo solo se è il posto (`opts.nota`), mai se è il prezzo (i gettoni rossi lo dicono già).
- Strade: una tessera per vicino; badge ★ quando gratuite.
- Nuova voce costruibile → aggiungi sagoma a `BUILD_SYMBOL` (e `BUILD_BADGE` se condivide sagoma).

## Aprire/sbirciare cartelle
- `openFolder` decide *cosa si vede*; `player.fase` decide *cosa si può fare*.
- Cartella aperta ≠ fase in corso → `freeze()` spegne i comandi del blocco; `#bp-peek-note` spiega.
- `openFolder` si azzera da sé a cambio di fase vera.

## Fogli
- **👑 Corona**: Popolarità + obiettivi (sinistra, `#board-left` / `.bp-crown`), regno in numeri + regni in gioco + registro IA (destra).
- **⚖ Mercato** e **🕊 Diplomazia** (rivisti 2026-12-24) hanno la stessa struttura `.sm-cols`: striscia dei numeri
  in alto, mappa a sinistra, linguette a destra (`sheetTabs`). Sotto i 1100px si impilano.
  - **Mercato**: striscia = resa a turno di oro e risorse, con la provenienza di ogni unità
    (`GameActions.productionForecast`, stessi conti di `beginTurn`); in grande la scorta col tetto, in alto
    quanto entra o esce (`stockForecast`: raccolto, popolarità e politica come voci distinte, carovane, mantenimento in scadenza; niente somma finale) e la barra
    (pieno = c'è, tratteggio = arriva, rosso = se ne va). Stessi numeri nel riquadro Magazzino del cruscotto; mappa = risorse (spente se non collegate),
    città e specializzazione, strade, carovane con le merci, rotte navali con lotti ▲ e ordini ▼; sotto, le città
    (clic = scheda città). Province di rotta contornate: empori verde mare, snodi porpora (`--emporio`, `--snodo`; stessi colori in `drawNavalRoute`),
    requisiti e stato delle tue province in `navalGuide`. Linguette: Scambi · Carovane · Mare (solo `navalOn`) · Registro.
    Comandi accesi in tutto il proprio turno, in qualunque fase.
  - **Diplomazia**: mappa colorata secondo il rapporto (`standing`; tavolozza unica `REL_COL` per mappa, stemmi ed elenco:
    chi guarda bianco, verdi amici, rossi nemici, neutrali grigi, il resto grigio scuro), filo pieno = alleanza, punteggiato = altro patto.
    Le caselle in alto filtrano elenco e mappa (`REL_FILTRI`, `relUI.filtro`); «Araldi in attesa» è solo informativa. Linguette:
    Regni (clic = scheda con patti, proposta, concessioni, rinforzi, fronti) · Araldi · Guerre.
  - **La mappa** è `js/sheet-map.js`: copia le province una volta sola, senza `id` né `class="state"`, e a ogni render
    cambia solo i riempimenti. La nebbia la applica chi chiama (`R.isVisible`).

## Portata via mare in anticipo (`renderSea`, `#bp-sea`)
- Nella scheda della provincia, in ogni fase e anche fuori turno. Propria costa → tasti Nave/Veliero che accendono le mete
  (`markTargets(..., 'mare')`, classe `order-sea`): sola lettura, `orderTargets` resta vuoto.
- Provincia altrui (anche in nebbia) → da quali proprie coste ci si arriva. Stessa `seaReach` degli attacchi, solo geografia.
- In vista semplice da telefono compare nel cassetto 🔨 Costruzioni.

## Confini sulla mappa
- `Risiko.markBorders` su layer `#border-marks` (separato da `#order-marks`).
- `syncBorderMarks` in player-board: normalmente regni umani confinanti; col foglio 🕊 aperto tutte le frontiere visibili.

## Tour al primo turno
- `startTour`/`maybeStartTour`: tour a fumetti con anello d'oro `.tour-hole` attorno al pezzo.
- **Non copre la visuale**: `#ui-tour` è `pointer-events:none`, il fumetto prende solo i suoi clic.
- Obbligatorio al primo turno (niente Salta/Chiudi); dal secondo compare ❓ Guida.
- Parte solo a partita avviata (`turnoDi` non null) e senza pergamene/conferme aperte.
- Nuova voce importante in plancia → aggiungi passo in `buildTourSteps`.

## 📣 Aggiornamenti (dal 2026-12-25)
- **Unica eccezione**: la guerra dichiarata al regno (`guerraSubita`) si apre da sola nel proprio turno (`showWarDeclared`); chiusa senza «Così sia» torna al turno dopo.
- **Nessun'altra notizia si apre da sola**: conquiste subite, eventi, editti, patti, guerre, rotte, commerci, leva,
  manutenzione, mare, cronache, lettere del Papa, proposte di patto e Consiglio sono voci del pannello
  (`collectUpdates` in player-board.js). Clic → pergamena → **«Così sia»** (`onOk` di `showFoundation`) la spunta;
  ✕, Esc e clic fuori la lasciano da leggere. Proposte: spariscono rispondendo.
- Restano immediate solo le pergamene che rispondono a un gesto del giocatore (fondazioni, eco di una battaglia, approdi).
- **Dove sta il letto**: `letto` sul record. Online si scrive solo nel proprio turno, quindi la spunta va anche in
  localStorage `risiko_letti_<id>` (impronta `noticeKey`) e `flushAcks` la porta sul record al proprio turno.
- Le non lette restano per il ciclo in corso e quello prima, poi le pota `pruneReadNotices` (game-actions.js).
- Avviso nuovo → aggiungilo a `collectUpdates` (e a `NOTICE_LISTS` se ha una lista sua), mai un pop-up automatico.
- **Doni** (`DONI` in game-actions.js, `openGift` in plancia): regalo dell'admin a tutti i regni umani online, si prende solo con «Riscatta» nel proprio turno, una volta (`player.doni`) e solo nel turno globale `turno`. Il primo: Natale 2026, 2 reclute + 200 monete, turno 44.
- In vista semplice da telefono la rail resta con la sola pillola 📣.

## Vista da telefono / mobile
- Versione semplificata: a schermo stretto (≤820px) il pannello è a tutto schermo e a colonna.
- Il bottone Papa ✝ in basso a sinistra (a destra c'è la colonna del turno).
- Plancia completa solo desktop; su telefono si accende la vista semplice.
- **Versione completa da telefono** (chi sceglie 🖥 dal menu ⋯, stessa soglia di `liteQuery`):
  barra in alto bassa (~44px) con ordine stemma → nome (2 righe) → **reclute da schierare** → turno;
  il resto scorre col dito. Aggiornamenti chiusi a pillola 📣 (testata = interruttore,
  `risiko_updates_closed` in localStorage), aperti al massimo metà altezza.
- **Pannelli dentro la cornice mappa** (`OFF_MAP` in `wireMapZoom`, app.js): rail, classifica,
  cursori d'ordine tengono dito e rotella — non spostano la mappa.
- **Pergamene** (`showFoundation`): ✕ sempre in cima, il foglio scorre fra i bastoni e si apre dall'inizio.
- Il bottone "velocità IA" non c'è più: i bot li muove il motore.

## `GA_MUTATORS` — rete sotto l'osservazione admin
- Ogni nuovo mutatore di `GameActions` usato dalla plancia va in `GA_MUTATORS` (player-board.js).
- `observing(player)` → `GA()` consegna un Proxy che rifiuta tutto ciò che c'è in `GA_MUTATORS`.
- Barra in alto per l'admin-osservatore: "👁 Osservi — gioca il suo giocatore".
