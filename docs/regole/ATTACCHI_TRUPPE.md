# Attacchi, Difese, Invasioni e Truppe

## Fasi attacco
- `firstCharge`: primo attacco del turno (flag `player.firstCharge`).
- `resolveBattle(from, to, units)`: calcola esito, ritorna `{won, lossA, lossD}`.
- `resolveFullBattle`: applica esito, aggiorna province, modale conquista.
- **Due attacchi per turno** (contati da `player.attacchi`).
- Limite conquista: attaccante deve avere ≥ `1.5 × difensori` per essere favorito.

## Presidio minimo
- `MIN_GARRISON = 1` (GameRules): una truppa rimane sempre.
- `spendableTroops(path)` = `countPiece(path,'uomo') − MIN_GARRISON`.
- Cavalieri contano come truppe per il presidio ma hanno `KNIGHT_VALUE` separato.

## Conquista e modale
- Conquista apre `#ui-conquest`: scelta quante truppe portare nella provincia.
- `player.conquista` tiene traccia della conquista pendente in quel turno.
- `ownsBoard(player)` su ogni azione del modale — l'admin osservatore non deve consumare pergamene.

## Capitale
- Costruzione: una per regno, in `costruisci`. `seatCapital(id)`.
- Spostamento Capitale: costa 500 monete + un'azione costruzione.
- Conquista Capitale nemica: il regno perde metà truppe su tutte le province.
- Conquista Città nemica: +1 prestigio (regola dell'utente 2026-12-02, solo da un regno, non dalle neutrali).
- Conquista Capitale nemica: +2 prestigio e **tutto il tesoro** del vinto (monete + scorte) al
  conquistatore (`seizeTreasury` in `applyBattleOutcome`). Il tetto del magazzino scatta a fine turno.
- **Successione** (regola dell'utente 2026-12-02): chi perde la Capitale (conquista, razzia, liberazione d'evento)
  ne ha subito una nuova nella sua **Città con più uomini** (`succeedCapital`), gratis; senza Città resta senza Capitale. La nuova sede parte **senza edifici del benessere**
  (azzerati anche se la Città li aveva, es. Capitale nemica declassata; regola dell'utente 2026-12-08). Perderla costa **−1 prestigio** (`PRESTIGE_CAPITAL_LOST`, non per gli eventi).
- Senza più province il regno è **eliminato**: esce dal giro dei turni (`eliminateKingdom`,
  campo `player.eliminato`). Perdere la Capitale da sola non elimina.
- Senza Capitale: `province÷3` reclute libere (non il normale calcolo).

## Spostamento finale (`moveArmed`)
- Solo nella fase `sposta`: trascina truppe da A a B adiacente o via nave.
- Dal ciclo III: **3 Tipo A** (confinante o nave, max 5 uomini) **oppure 1 Tipo B** senza limite di uomini. Il banner di conferma dice «Ne hai altri N» (A) o «Non hai altri spostamenti» (B).
- **Tipo B anche fra due CONFINANTI** (regola dell'utente 2026-12-31): non è più solo la catena. Più di 5 uomini verso una propria confinante via terra è un Tipo B (`_marciaB` in `finalMove`), l'unico spostamento del turno; fino a 5 resta un Tipo A. Stessa forma della traversata in nave. Il tetto per la plancia lo dà `GameActions.moveCap`, che ora torna `Infinity` su una confinante propria finché `player.tipoSpostamento` non è `'A'`. I **bot** non la usano: per il grosso delle truppe preferiscono la catena, che arriva più lontano.
- **In nave** (regola dell'utente 2026-12-23): verso una propria costa fino a 5 uomini è Tipo A (3 viaggi, una nave ciascuno); **oltre 5, fino al carico delle navi, è Tipo B** (`_traversata` in `finalMove`), l'unico spostamento del turno. Tetto per la plancia: `GameActions.moveCap`. Verso un alleato sempre max 5.
- **Generale** (`finalMove(..., conGenerale)`): con lui un Tipo A non ha il tetto di 5; può fare **2 spostamenti di fila** (conto in `player.generaliMossi`, azzerato a inizio turno), ognuno fra i 3 del turno. Mai da solo (almeno 1 soldato), mai a catena, mai verso un alleato o dove c'è già un Generale. Si sceglie con la spunta **🎖 Generale** nella scheda di spostamento, insieme agli uomini.
- Conquista: il Generale della provincia presa cade con lei (non passa al vincitore).
- **In attacco** (`attack(..., conGenerale)`, regola dell'utente 2026-12-02): il Generale della partenza può guidare l'assalto, vale **+2 uomini** (`genA` in `battle.js`) e cade **per ultimo** — muore solo se non torna nessuno (rotta totale, sbarco perso). Vinta la provincia avanza, respinto rientra. Bot: non lo usano ancora.
- In difesa il Generale vale **+2 uomini** (`GameRules.generalDefence` → ultimo argomento `genD` di `resolveBattle`/`firstCharge`/`resolveFullBattle`; nei pronostici `t.gen` si somma ai difensori). Contano in probabilità, morti inflitti e limite di conquista; non subiscono perdite.
- Via nave: richiede scafo con capienza, provincia costiera di partenza e arrivo.
- `reachCached` obbligatorio nei cicli di render per le portate.

## Cannoni (dal ciclo V, turno 41)
- Quota di `soldato` come i Cavalieri (`data-cann` su `app.js`, non un `PIECES` a sé): `cannOf`/`cannEngaged`/`addCann` nel motore.
- Costo: 400 monete + 1 Pietra + 2 Argilla (`COSTS.cannone`). Nessun limite per provincia, nessun prerequisito.
- Valore (`battle.js`, `cannonAttackValue`/`cannonDefenceValue`): 2,5 fanti in campo aperto, 2 in terreno chiuso (utente 2026-12-23); **3 contro Città/Capitale, 3,5 contro Fortezza** — l'unica truppa che le mura RAFFORZANO invece di frenare (`Math.max(campo, mura)`, al contrario del Cavaliere che usa `Math.min`). In difesa vale sempre 2.
- **Resta a casa di default** (regola dell'utente): a differenza dei Cavalieri (che partono per primi se non scelti), un Cannone marcia solo se il giocatore lo sceglie esplicitamente nel cursore d'ordine (`cannWanted` in `GameRules.troopsLeaving`). Stesso principio su attacco, spostamento, corpi di spedizione, conquista (UI a 3 reparti in `player-board.js`: fanti/cavalieri/cannoni).
- **Spostamento** **[REGOLA, utente 2026-12-14]**: il cannone si sposta solo verso una provincia **confinante via terra** (Tipo A, o il Tipo B fra confinanti del 2026-12-31: è lo stesso passo di confine), e **una volta sola a turno** (`player.cannoniMossi`, azzerato in `beginTurn`; `cannonMoveFail`/`cannonsFree` in `game-actions.js`). Niente spostamento a catena (Tipo B), niente corpo di spedizione, niente nave.
- **Immune alla Peste** (`plagueVictims` lo esclude dal lotto dei morti) e **niente consumo di Grano/Bestiame** (`upkeepInventory` lo sottrae dal conto dei fanti): è una macchina, non un uomo.
- Bot: non lo usano ancora (stesso scoping del Generale).

## Neutrali
- `neutralGarrison`: presidio fisso delle province neutrali.
- `isFarProvince`: province lontane dalle Capitali iniziali, presidio maggiore.
- `farZone`: `'americhe'` (2 fino al turno 50, poi 3) o `'oriente'` = Asia + Africa nera (2 fino al 44, poi 3 dal 45, 4 dal 51, 5 dal 61, 6 dal 71; rialzo una tantum a 3 delle neutrali sotto quota, utente 2026-12-20).
- `neutralCanRaid`: neutrali di fede diversa possono razziare confini.
- **Una razzia per regno per giro** (`neutralRaids` in `endTurn`): ogni regno scoperto viene razziato da UNA neutrale estratta a sorte; ogni neutrale marcia al massimo una volta.
- **Conquista in superiorità** (regola dell'utente 2026-12-08): razzia vinta → la neutrale di partenza resta intatta, la provincia presa riceve attaccanti − 1 (= `spendableTroops`), a prescindere dalle perdite. Razzia respinta → gli attaccanti partiti cadono.
- **Lazio e Umbria** (terre del Papa, `GameRules.isPapalNeutral`) non razziano mai.

## Smantellamento
**Ogni edificio si smantella, e SOLO in fase `costruisci`** (regola dell'utente 2027-01-02), nelle proprie province. Unico mutatore: `GameActions.demolish(player, provId, tipo)`; la strada ha il suo, `GameActions.destroyRoad(player, aId, bId)` (due capi). `destroyMarket`, `destroyShip` e `demolishCity` restano come alias e passano di lì.

Rimborsi — tabella unica `GameRules.DEMOLISH`, testo pronto con `GameRules.demolishText(tipo)`:

| Edificio | Recupero |
|---|---|
| Strada | +1 uomo |
| Nave (`barca`) | +1 uomo, +1 Legno |
| Mercato | +2 uomini, +100 monete |
| Città (`citta`) | +300 monete, +2 Argille |
| Fortezza | +400 monete, +2 Pietre, +1 Legno |
| Veliero (`vascello`) | +500 monete, +3 Legni |

- Circa un quarto del prezzo: mai il pieno valore, o conquistare (o disfare e rifare) varrebbe più che costruire.
- Gli **uomini** tornano sulla provincia fino al presidio massimo (`roomFor`): quelli che non ci stanno si perdono.
- **La Capitale non si smantella**: si trasloca (`moveCapital`).
- La Città non dipende più dal modello città: si smantella anche prima del turno 31. `clearCityTraces` porta via migliorie civiche, voce dormiente della città e scheda (`player.citta[id]`).
- Ogni smantellamento chiama `pruneDeadRoutes()`: un Mercato o una nave in meno può aver tolto un capolinea.
- Le strutture **dormienti** non vanno ripulite a mano: `dormantList()` conta quante ne restano di quel tipo e butta le voci in più.

## Schieramento libere / obbligatorie
- Reclute libere: distribuite a piacere nelle province del regno.
- Reclute obbligatorie (da Capitale): almeno 1 in Capitale se sotto soglia.
- In `schiera`: `GameActions.deploy(playerId, provinciaId, qty)`.
