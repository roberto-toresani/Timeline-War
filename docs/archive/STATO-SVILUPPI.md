# RISIKO ONLINE — Stato e sviluppi

Documento di stato **condiviso tra tutte le chat**. Riporta la versione attuale del gioco
e dei suoi sistemi. Va aggiornato **ogni volta che si fa un progresso** (in qualunque chat),
e in particolare al momento del commit.

- **Ultimo aggiornamento:** 2026-12-21 (geografia già calcolata, mappa leggera)
- **Branch corrente:** `main`
- **Ultimo commit:** vedi `git log` — Conquista: le azioni rileggono il regno vivo

## Sistemi in gioco (stato attuale)

- **Mappa interattiva** — SVG storica embeddata (`data/embedded_map.js`), province
  selezionabili, colori, nomi ingranditi, scaling del pannello col ridimensionamento.
- **Geografia già calcolata** — ancore, confini, griglia del mare e portate in `src/data/geografia.js`, generato una volta da `scripts/genera-geografia.js` (da rilanciare a ogni modifica della mappa). Corretto il 2026-12-21: pedine fuori provincia, approdi assenti e portate incomplete.
- **Mappa leggera** — senza fumo, grana e rilievo: di serie sui telefoni, a scelta sul PC (🪶).
- **Giocatori e turni** — gestione giocatori, turni, colori, UI.
- **Risorse** — sistema risorse per provincia; nebbia via terra.
- **Cavaliere** — unità acquistabile in fase Costruzioni dal ciclo II (turno 11 = 1100; 50 monete + 1 Bestiame), schierata nella provincia d'acquisto, permanente. In battaglia vale 1,45 fanti (sempre in difesa), 0,9 all'assalto di Città/Capitale, 0,7 di una Fortezza; in terreno chiuso ogni valore ×0,75. Fanti e cavalieri sono reparti distinti: in attacco, sbarco, spedizione, spostamento e ripartizione della conquista si sceglie quanti di ciascuno (sulla nave si scambiano il posto). Pedina propria sulla mappa (scudo senza croce). I bot li comprano col Bestiame in eccesso e mandano prima i fanti contro le mura.
- **🔄 Aggiorna tutti** — bottone admin nell'editor: dopo un deploy ricarica ogni pagina aperta del gioco (canale presence/app-reload). Vale dalle pagine aperte con questa versione in poi; il motore in cloud va riavviato a parte.
- **Religione** — ogni provincia ha una fede (`data-religione`), ogni regno ha la
  religione di **stato** = quella della sua Capitale. Al Mille i cristiani sono un
  popolo solo (`cristiani`), l'Islam è già diviso (sunniti/sciiti). Assegnazione di
  partenza in due passi (`js/religions.js` + `data/start_religions.js`): eccezioni per
  nome nelle frontiere fini (Al-Andalus, Sicilia degli emiri, Terra Santa fatimide,
  Baltico pagano, Etiopia copta) e blocchi regionali per coordinate per tutto il resto.
  Tre effetti: **scismi** su calendario compresso (Grande Scisma turno 5, Riforma
  turno 12, Wahhabismo 16, Vecchi Credenti 18) che spezzano una fede e srotolano una
  pergamena; **terre di nessuno per fede** (una neutrale della tua religione ti lascia
  in pace, una di fede diversa può razziarti e, se vince, si **riprende** la provincia);
  **vista mappa per fede** (bottone ☩, colora per religione invece che per regno).
  Ganci pronti per gli obiettivi di prestigio "conquista N province cristiane/arabe"
  (`Risiko.provincesByFamily`, `Religions.sameFamily`).
  **La fede segue la spada, e il vincolo lega alla corona**: una provincia conquistata prende
  la religione di stato del vincitore e resta agganciata alla sua Capitale — riallineata
  **subito** quando il seggio si costruisce, si sposta o si promuove (`Risiko.syncStateFaiths`)
  e comunque a ogni giro. Lo scisma raggiunge la Capitale **anche** quando siede su terra
  conquistata; il vincolo si scioglie appena la provincia perde il padrone (razzia neutrale,
  editto, regno che nasce); un passaggio di mano per editto converte come una conquista; e una
  **partita nuova riparte dalle confessioni del Mille** (`Risiko.resetReligions` in
  `startGame`), invece di ereditare la Riforma di quella precedente.
- **Popolarità e Prestigio** — Popolarità operativa (§8); Prestigio come contatore permanente
  a tre fonti (obiettivi, +1 Capitale nemica presa, −1 alleanza rotta).
- **Ritocco grafico della mappa (2026-10-14)** — pedine e icone-risorsa **ridotte del
  25%** (tetto, pavimento e fattore proporzionale, `PIECE_*`/`RES_*` in app.js) con il
  pallino del numero un po' più largo (`BADGE_R`) perché resti leggibile; la provincia
  della **Capitale** ha un tono più intenso del colore del regno (`capitalTone`, solo
  vista per proprietario e mai in nebbia leggera). Le icone-risorsa si posano più verso il centro, sempre tutte dentro la loro provincia e, dove c'è spazio, accanto alle pedine e non sotto (`resourceSpot`).
- **Figure di gioco (pedine)** — aggiunte con editor sulla mappa (WIP). Ogni pedina è
  **scontornata di nero** (strato di contorno in `data/piece_icons.js`, costanti `PC_INK`
  / `PC_OUT` / `PC_LINE`): si legge anche de-zoomando e anche quando la provincia ha lo
  stesso colore del giocatore. **Dove** si posano lo decide `js/map-anchors.js`: ancora
  di terra sempre dentro la provincia (prima era il centro del bounding box, che su
  Messico & co. cadeva in mare) e approdo delle navi in acqua aperta verificato contro
  tutte le province. **I laghi non contano come mare** (Ciad, laghi finlandesi, Grandi
  Laghi, fessure fra province): le province costiere sono passate da 447 a 364 e la
  regola vale anche per `canPlacePiece`, quindi lì le navi non si possono proprio
  costruire. Gli approdi si tengono **staccati fra loro** (anticollisione): niente più
  flotte sovrapposte nello stesso braccio di mare. Numeri: su 628 province, col criterio
  vecchio la pedina cadeva fuori dalla provincia in **48** casi, ora in **0**; navi
  finite su terra: **0**. Controllo ripetibile: `/_diag-anchors.html`.
- **Motore di battaglia / Combattimento** — modello probabilistico con bonus difensivo
  ridotto, ora collegato alla UI (vedi sotto).
- **Terreno delle province** — ogni provincia della mappa è `chiuso` (monti, gole,
  foreste, paludi) o `aperto` (pianure, steppe, deserti aperti): **628 su 628 assegnate**
  a mano su base geografica e storica in `data/province_terrain.js` (326 chiuse, 302
  aperte), regole in `js/terrain.js`. Non è un bonus difensivo ma **quanto conta il
  numero**: cambia l'esponente della formula, `P_A = A^k/(A^k+Deff^k)` con k=1.4 in
  chiuso e k=2.6 in aperto (prima era sempre il quadrato). Decide il terreno della
  provincia **attaccata**. Un 3-contro-1 vale 82% in montagna e 95% in pianura: da
  Bavaria, con 4 truppe contro 2 difensori, Bohemia (chiusa) dà 73% e Franconia (aperta)
  86%. Il pronostico della plancia, il rapporto di battaglia e i **bot** passano tutti
  dalla stessa `RisikoBattle.winChance`, quindi nessuno può mentire sulla percentuale.
  Nuova **vista mappa per terreno** (bottone ⛰, plancia ed editor), esclusiva con quella
  per fede. Criterio d'assegnazione documentato in testa al file di dati.
- **Plancia giocatore (`play.html`)** — pagina separata dall'editor: si apre col link
  d'invito (`play.html?p=CODICE`), inquadra la mappa sulle province del giocatore e mostra
  due pannelloni ancorati. `index.html` resta l'editor dell'admin; link di ritorno
  "🛠 Editor" nella barra della plancia, visibile solo all'admin. Calcoli in
  `js/kingdom-stats.js` (puro), render in `js/player-board.js`, palette centralizzata
  in `css/tokens.css`.
- **Struttura dei pannelli (rifatta)** — durante il turno non si scorre più per cercare
  le cose.
  - **Destra**: in alto un **cruscotto fisso** (oro + entrata, soldati + guardia della
    Capitale, **fede di stato**, striscia delle scorte) che non scorre mai; poi le
    quattro fasi come **cartelle cliccabili** (`#bp-phases`) di cui se ne apre una per
    volta nel corpo (`#bp-body`); in fondo, fisso, il bottone di avanzamento di fase.
    Aprire una cartella che non è la fase in corso è **sbirciare**: i comandi sono
    spenti e un avviso dice perché, col bottone per tornare. Elenco province,
    territorio/rinforzi e legenda costi sono cartelline richiudibili in coda.
  - **Sinistra**: Popolarità (e, quando torneranno, gli **obiettivi di prestigio**)
    prendono tutto lo spazio; regni in gioco e registro dell'IA scendono in fondo, in
    cartelline richiudibili con un tetto d'altezza.
  - **Entrambi i pannelli si chiudono** dalle linguette ai bordi della mappa: chiusi,
    la loro colonna va a zero e la mappa si prende tutto lo schermo.
- **Partita giocabile** — `js/game-rules.js` (costi §6, connettività §4, produzione §2, puro)
  e `js/game-actions.js` (l'unico punto che muta lo stato: schiera, costruisci, strada,
  recluta temporanei, attacca, inizio/fine turno). L'admin avvia la partita e passa i turni
  dall'editor (`#start-game-btn`/`#end-turn-btn`); ogni giocatore agisce solo nel proprio
  turno (`turnoDi`, ordine a rotazione, §2.1). La plancia mostra l'elenco delle proprie
  province (cliccabili, con pallino "collegata"), il pannello azioni sulla provincia
  selezionata (Schiera/Costruisci/Strade/Attacca) e una legenda costi generata da
  `GameRules.COSTS` (mostra/nasconde, dice cosa manca).
  **Conquista**: le costruzioni sopravvivono al cambio di proprietario (non vengono rase);
  una strada sparisce solo quando ENTRAMBE le province che collega passano a un colore
  diverso dal suo (regola confermata dall'utente, `docs/GAME_DESIGN.md` §9).
- **Fase di schieramento (§5.1)** — le reclute di inizio turno nascono in due mucchi:
  **libere** (1 ogni 3 province + modificatore di Popolarità) che il giocatore distribuisce
  dove vuole, e **obbligatorie** (Capitale +1, Città +1, Fortezza +5) che possono andare
  solo nella provincia dell'edificio che le ha prodotte. Finché il turno è aperto le
  reclute schierate **adesso** si possono ritirare e rimettere altrove (− e + su ogni riga
  dell'elenco province); i soldati già presenti prima del turno non si toccano. Le
  obbligatorie non ancora posate vengono schierate d'ufficio alla chiusura del turno.
  Il totale in attesa è visibile nel badge della barra della plancia, nel riquadro
  "Reclute da schierare" e — regno per regno — nel pannello dell'admin.
  Motore: `recluteDaSchierare` / `recluteVincolate` / `schierateTurno` sul giocatore,
  azioni `deploy`, `deployBound`, `deployAllBound`, `undeploy` in `js/game-actions.js`,
  calcolo puro in `KingdomStats.reinforcementPlan`.
- **Conferme in pagina** — `Risiko.confirm` (`askConfirm` in `js/app.js`) al posto di
  `window.confirm`: il dialogo nativo veniva chiuso d'ufficio dal browser del pannello
  d'anteprima e tornava sempre `false`, quindi attacco, fine turno e avvio partita non
  partivano mai. Ora il dialogo è DOM nostro (Invio conferma, Esc annulla).
- **Scena della battaglia** — l'attacco si vede sulla mappa: la mappa si abbassa e restano
  accese le due province, una lama corre dall'attaccante al difensore, l'impatto dà onde
  d'urto, lampo sulla provincia, scossa breve della mappa e i numeri dei caduti che salgono
  dai due campi (`playBattleFx` in `js/app.js` + CSS in `css/style.css`, spento da
  `prefers-reduced-motion`). Nel pannello destro resta il **rapporto di battaglia**:
  impegnati, caduti e superstiti dei due schieramenti, probabilità che si aveva di vincere
  e bottone ↺ per rivedere lo scontro. Prima di attaccare, ogni bersaglio mostra il
  pronostico in % che si aggiorna col numero di truppe scelto.

- **Mappa iniziale (nuovo)** — `js/start-map.js` + `data/start_map.json`. La posizione
  di partenza si dipinge a mano nell'editor e si mette in cassaforte: 🧹 svuota la mappa,
  📌 la salva, 🗺 la rimette identica. Serve a provare l'IA e poi a giocare la partita
  vera sulla **stessa** mappa, con le stesse condizioni. Nel file entrano solo
  proprietari, risorse, pedine, strade e l'anagrafica dei regni: chi la carica torna a
  "partita non avviata" al turno 1 e comincia da `⚔️ Gioca con l'IA (mappa attuale)`.
  Il salvataggio è **un click**: `scripts/serve.ps1` risponde a `POST /_start-map` e
  scrive lui il file in `src/data/` (fuori dal server locale si ripiega sul download).
- **Mappa definitiva in cassaforte (nuovo)** — cartella `src/mappe/`.
  `mappa-definitiva.js` è la copia **congelata** di `data/start_map.json` (10 regni, 30
  province assegnate, 198 risorse, salvata il 2026-08-08): `start_map.json` è viva e il 📌
  la riscrive, questa cambia solo quando lo si decide. `mappa-definitiva.html` è il
  visualizzatore di sola lettura — carta antica con ornamenti, zoom/pan propri, clic su un
  regno nella legenda per isolarlo e volarci sopra, gettoni-risorsa spegnibili, tooltip con
  provincia/regno/risorsa/città storica. Si apre da server
  (`/mappe/mappa-definitiva.html`) **o col doppio clic**: la copia è un `.js` e non un
  `.json` proprio perché da `file://` un `fetch` sarebbe bloccato. Il gioco non carica
  niente da lì; la pagina riusa i moduli esistenti e non duplica dati. Istruzioni per
  rigenerarla in `src/mappe/README.md`.
- **Partita contro l'IA (nuovo)** — `js/bot.js` + `js/setup.js`.
  - **Avvio normale** (bottone ⚔️ nell'editor): si gioca **la mappa che c'è**, con i regni
    già dipinti e i loro confini. A chi non ha una Capitale viene data nella provincia più
    interna, l'economia torna ai valori del §11, il calendario al turno 1, un regno a caso
    è l'umano e gli altri li governa l'IA.
  - **Fix: lo stato salvato non si caricava più.** Gli alias di geometria verso
    `MapAnchors` erano `const arrow` dichiarati sotto il punto in cui `initMap()` li usa:
    zona morta → "Cannot access before initialization" → `loadAutoSave` falliva in
    silenzio (try/catch) e la plancia diceva "Partita non avviata" a partita avviata.
    Ora sono `function` (hoistate).
  - **Sorteggio** (bottone 🎲, l'eccezione): sparecchia la mappa, sorteggia 10 feudi da
    3 province **in Europa, Nord Africa e Arabia** (`GameSetup.REGIONS`), il più distanti
    possibile fra loro (nessuna Capitale regalata: la si costruisce al turno 1 per 500
    monete, e con essa arriva la prima strada gratuita), estrae a
    sorte il regno **umano** e assegna una strategia a tutti gli altri. Il pannello mostra
    chi sei e il link diretto alla tua plancia; la mappa si inquadra sulla regione.
  - **Cinque strategie**: Espansione, Conservatore, Costruttore, Opportunista, Predone —
    cambiano dove schierano, cosa costruiscono, con quale margine di rischio attaccano e
    quanti superstiti lasciano nella provincia presa.
  - I bot **non hanno poteri speciali**: passano dalle stesse azioni di `game-actions.js`
    (fasi, presidio minimo, costi, conquista). Giocano **a passi visibili** (600 ms, vedi
    `Bot.speed`), così la partita si può guardare. Li muove solo chi ha i permessi di
    scrittura (`Risiko.isAdmin()`).
- **Partita in solitaria — tutti i regni tuoi (nuovo)** — bottone 👥 nell'editor
  (`newGame({tuttiUmani:true})`): stessa mappa e stessa economia dell'avvio normale, ma
  **nessun regno all'IA**. Serve a provare le regole di apertura giocando tutti e dieci i
  regni a mano e vedere se ognuno riesce a uscire dalla trappola di Popolarità del turno 1
  (§8). La plancia (`play.html`, senza codice d'invito) **segue il turno da sé**: chiuso un
  turno si entra nel regno successivo, con la **sua** nebbia — dieci regni non vogliono dire
  vedere tutta la mappa (per quello resta il 🌍). Un cambio regno a mano non viene rimbalzato
  indietro: si riprende a seguire al turno dopo.
- **Terre di nessuno presidiate** — ogni provincia neutrale ha **2 soldati** (turni 1-10) e
  ogni **10 turni** la quota sale di 1, **fino a un massimo di 6** (`GameRules.neutralGarrison`,
  tetto `NEUTRAL_MAX`; applicata da `GameActions.garrisonNeutrals` all'avvio e a ogni giro
  completo). Dal turno 41 non crescono più: col 3-contro-1 delle razzie, **2 uomini di
  presidio chiudono un confine per il resto della partita**.
- **Il calendario parte dal turno 1 (nuovo)** — turno 1 = 1000-1009, turno 2 = 1010-1019
  (`Chronicle.FIRST_TURN`). Prima si partiva dal turno 0.
- **Guardare l'IA senza essere trascinati (nuovo)** — la **telecamera non si muove più da
  sola**: `fitToProvinces` è sparito dagli attacchi (propri e dell'IA) e dalla fondazione
  delle città; resta solo sul bottone ↺ del rapporto di battaglia e al primo ingresso nel
  proprio regno. La **scena della battaglia** invece si vede sempre, anche quando attacca
  l'IA: disegna sulle province dove sono, senza inquadrare. Quello che l'IA combina si
  legge nel **registro** del pannello sinistro (`#bp-ailog`).
  **Il racconto rispetta la nebbia**: registro e scena mostrano solo le azioni che toccano
  una provincia visibile, e il conteggio delle province altrui è nascosto finché non si
  passa alla vista generale (🌍). Ogni azione di `game-actions.js` porta con sé la
  provincia (`prov` / `provs` / `fromId`+`toId`), che è quello che permette il filtro
  (`Risiko.isVisible`).
  **Prestazioni**: `refreshMapDisplay` — che gira dopo ogni singola azione, quindi anche
  dopo ogni mossa di ogni bot — costava **1060 ms** perché cercava i marker con due
  `querySelectorAll` per provincia (1256 query a refresh). Con l'indice dei marker in una
  passata sola è passato a **21 ms**: un'azione di bot sulla plancia costa ora ~25 ms
  in tutto (13 dei quali sono il render dei pannelli).
- **Spie (nuovo, §9.3)** — la terza strada per vedere il mondo, e l'unica che si compra:
  **300 monete**, **3 turni**, **3 per regno**, bersaglio entro **5 confini** dal proprio
  territorio e solo **dove non si vede già**. Mostra i **proprietari** della provincia e
  delle sue limitrofe, mai le truppe: è la stessa **nebbia leggera** di una nave (§9.2).
  Non è una pedina — vive in `player.spie` (`[{prov, turno}]`), non presidia e non si
  cattura; la scadenza si **calcola** (`js/spies.js`, puro) invece di essere salvata. Il
  bersaglio si sceglie **sulla mappa**: il bottone accende le province raggiungibili e il
  clic conferma. Con una spia in campo, le mosse dell'IA in quella zona entrano nel
  registro da sé — il racconto rispetta la nebbia, e la nebbia ora arriva più lontano.
  **Una spia nemica sul proprio suolo è invisibile**: nessun segno, nessun avviso, nessun
  controspionaggio (il contorno violetto lo vede solo chi l'ha pagata, e in vista generale
  nessuno). L'unica difesa è che dura tre turni e rientra da sé.
- **Vista generale nella plancia (nuovo)** — bottone 🌍 nella barra: toglie la nebbia e
  mostra tutta la mappa per guardare giocare l'IA; 👑 riporta al proprio regno. Non cambia
  i permessi, solo cosa si vede.
- **Prestigio, tre fonti sole (2026-09-21)** — contatore unico e permanente
  `player.puntiPrestigio`. Sorgenti: **obiettivi** del ciclo (5/3/2, versati da
  `archiveObjectives`), **+1** alla presa di una **Capitale nemica** (in
  `applyBattleOutcome`), **−1** alla rottura di un'**alleanza** piena o a tempo
  (`Diplomacy.BREAK_PRESTIGE = 1`, in `breakPact`; gli accordi leggeri sono gratis).
  Rimossi: il canale Popolarità → prestigio, i "Punti d'Oro", il ciclo cappato a 10
  e il vecchio cruscotto `#bp-prestige-block`.
- **Fix adiacenze** — l'alone costiero (`map-decor.js`) è un clone di `#map-group` senza id
  ma con la stessa classe `state`: entrava nel grafo dei confini come un nodo `""`
  confinante con tutto il mondo. Ora l'elenco delle province passa da `provincePaths()`
  (solo path con id) in `js/app.js`.
- **Zoom fluido sulla mappa (nuovo)** — entrare nella mappa e zoomare sulle province era
  una sequenza di scatti. Il conto lo facevano i **filtri SVG**, che il browser rifà da
  capo a ogni cambio di scala, cioè a ogni tacca di rotella (~29 per attraversare tutta
  l'escursione di zoom). Tre interventi:
  - la **grana della carta** non è più un `feTurbulence` steso su tutto il fondale
    (4800×3000 unità di rumore frattale a 4 ottave, rigenerate a ogni scatto): ora
    `bakeGrain()` in `map-decor.js` cuoce **una volta sola** una piastrella 256×256 di
    rumore ciclico (~55 ms al caricamento) e la ripete con un `<pattern>`;
  - l'**alone costiero** — 628 path clonati dentro due sfocature — si spegne mentre si
    zooma o si trascina (classe `.map-interacting`) e torna 140 ms dopo l'ultimo
    movimento;
  - il **`viewBox` si riscrive una volta per frame** invece che a ogni evento di rotella.
  La carta resta identica: confronto pixel su mare e alone, scarto ≤1/255 sull'alone.
- **Fix alone color sabbia** — il seed iniziale in `initMap` usava ancora
  `querySelectorAll('path.state')` crudo e ridipingeva i 628 path dell'alone costiero
  con il fill delle province. Non si vedeva solo perché la `feColorMatrix` del filtro
  reimpone la tinta blu. Ora anche quel ciclo passa da `provincePaths()`.
- **Commerci (nuovo, §7)** — il **Mercato** (ora **800 monete** + 4 soldati) apre due
  canali, tutti e due dentro la **fase costruzioni**, nella sezione "Commerci" del pannello
  destro (`#fase-commerci`/`#bp-trade`, `renderTrade` in `js/player-board.js`):
  - **Scambio con l'estero (banca 2:1)** — 2 unità di una risorsa che hai → 1 di un'altra,
    subito, senza contrattare. Solo risorse: la banca non tratta oro
    (`GameActions.tradeWithBank`, regole in `GameRules.canBankTrade`).
  - **Proposte fra regni** — mandi a un altro regno un'offerta e ne aspetti la risposta.
    Ogni lato può essere una **risorsa** o **oro** (risorse↔risorse, oro→risorse,
    risorse→oro), non oro↔oro; l'oro si muove a **multipli di 100**. La merce offerta
    parte **subito come pegno** (non si promette due volte la stessa) e torna a chi l'ha
    mandata se rifiutano, se la si ritira o se scade dopo 2 turni. Accettare/rifiutare
    **non** chiede turno né fase — una carovana si accoglie quando arriva. Le proposte
    ricevute stanno sul record di chi le riceve (`player.offerte`); le proprie si ritrovano
    scorrendo gli altri regni (`tradeOutbox`). Motore: `proposeTrade`/`acceptTrade`/
    `refuseTrade`/`cancelTrade`/`expireTrades` in `js/game-actions.js`.
  - **I bot commerciano** con le stesse azioni: rispondono alle carovane (accettano se ci
    guadagnano abbastanza — profilo `baratto` per strategia — e se hanno la merce, oro
    compreso; se no rifiutano così il pegno non marcisce) e mandano una proposta quando
    hanno una risorsa in eccesso e un'altra scarsa (`tradeAnswers`/`tradePlan` in
    `js/bot.js`; oro e risorse confrontati via `goodValue`, `COIN_PER_RES = 150`).

- **Nomi di oceani e mari (nuovo)** — la carta ha i nomi delle acque in latino, nel font
  delle province ('Cinzel'): 7 oceani su due righe in tondo (Glaciale, Atlantico, Pacifico
  su entrambi i bordi, Etiopico, Indiano, Australe) e 6 mari più piccoli in corsivo
  (Nordico, Mediterraneo — coricato sull'angolo del bacino —, Ponto Eusino, Caraibico,
  Arabico, Cinese). Tabella `WATERS` in `js/map-decor.js`, stile in `css/style.css`
  (`.decor-water`). Stanno nel gruppo degli ornamenti, quindi **sotto le terre**: un nome
  che sborda finisce coperto dalla costa. Ogni posizione è stata **misurata** campionando
  la mappa con `isPointInFill` (griglia terra/acqua), non indovinata: sotto il testo resta
  ≤3% di terra, e solo isolotti. Mar Rosso, Golfo Persico, Caspio, Mare del Nord e Baltico
  restano senza nome apposta: sono corridoi da 8-15 unità, illeggibili a quel corpo.

- **Spostamento in due clic (nuovo)** — nella fase `sposta` si sceglie con un clic la
  provincia di **partenza** e con un altro quella di **arrivo**. Prima la partenza era
  d'ufficio la provincia selezionata, cioè quella dove si era chiuso l'attacco: siccome
  ogni provincia propria collegata è anche una meta, cliccarne un'altra apriva un ordine
  invece di cambiare partenza, e per liberarsi bisognava passare da una provincia altrui.
  Ora la partenza va armata apposta (`moveArmed`/`moveOriginPath` in `js/player-board.js`);
  finché non lo è, sulla mappa si accendono in verde le province da cui si può muovere
  (`GameActions.moveOrigins`, classe CSS `order-start`, `markTargets(..., 'partenza')`).
  Quelle non sono ordini: il clic le sceglie e basta. Ricliccare la partenza la libera, e
  nel pannello c'è il bottone "↩ Cambia partenza". Entrando nella fase l'armamento è
  sempre spento, quindi il primo clic è già quello buono.

- **Bersagli a retino, non a contorno (nuovo)** — le province su cui si può agire
  (attacco/spostamento) si segnano con un **retino** di righe diagonali nel colore
  della fase (arancio attacco, oro spostamento), ritagliato **dentro** il poligono,
  più un filo di bordo interno. Prima era un contorno spesso (`stroke-width 1,5` su
  bordi da 0,25) col lampeggio: fra due bersagli confinanti i tratti si saldavano in
  una banda doppia, confusionaria. Il retino sta dentro e non sconfina mai nel vicino.
  Vive su uno strato SVG a parte (`#order-marks` in `js/app.js`, `markTargets`), sopra
  le province e sotto pedine/risorse; pattern e clipPath si creano una volta e si
  riusano. Spie e partenze dello spostamento restano un tratto leggero (sono decine di
  province). C'è la pagina di confronto `src/_diag-highlight.html` (tasti 0-6) che ha
  fatto scegliere fra le alternative. §9.

- **La LEVA degli obiettivi** (§10): un obiettivo compiuto non paga solo in prestigio — che
  è una promessa lontana, e oggi sospesa — ma in **uomini**. Tanti soldati quanti erano i suoi
  punti (5 · 3 · 2, max 10 per ciclo), versati nelle reclute libere e schierabili dal **primo
  turno del ciclo successivo**. Conto puro in `Objectives.leva`, versamento in
  `GameActions.closeCycle`, pergamena "La leva risponde alla corona" a inizio ciclo, riga
  della leva nel foglio 👑 e nello storico. Vale anche per i bot, che leggono lo stesso
  serbatoio.

- **Mail del turno** (motore `driver/` in cloud su GitHub Actions): quando il turno passa a
  un giocatore gli arriva una mail personalizzata per regno. Dal 2026-10-04 il motore gira
  **a catena** (giri da ~3 ore che rilanciano il successivo, cron ogni 20 minuti come rete):
  il cron ogni 10 minuti veniva saltato da GitHub e chi riceveva il turno nei buchi restava
  senza mail. Un invio fallito si ritenta ogni 5 minuti. La mail è in HTML con il bottone
  **"▶ Gioca il turno"** (stesso link da PC e telefono) e, separato, il riquadro **"✋ Non
  puoi giocare?"** con le due scorciatoie che schierano e passano subito il turno.
  Dal 2026-10-12 cambiare l'e-mail o la preferenza delle 6 ore dall'editor a partita in
  corso si salva davvero online (ritocco mirato del solo regno, `MultiplayerSync.patchPlayer`):
  prima il cambio restava sullo schermo dell'admin e la mail partiva al vecchio indirizzo.
- **Scelta post-invasione affidabile online** (2026-10-19): ogni snapshot in arrivo ricrea
  i record dei regni, e un'azione partita da un record vecchio (il cursore d'attacco lo
  tiene da quando si apre) scriveva la presa in sospeso e il bottino nel vuoto: la provincia
  cambiava padrone ma la scelta di quanti lasciarvi non compariva (Francia, Lebanon, turno
  11). Ora ogni funzione di `GameActions` rilegge il regno vivo prima di agire.

## In lavorazione (WIP)

- Rifinitura pedine e loro editor.
- Bilanciamento del motore di battaglia.
- Obiettivi del ciclo (primario/secondario/terziario) e punti prestigio d'oro: ancora
  segnaposto ("assegnato a inizio ciclo") — manca la logica di assegnazione/verifica.
- Migliorie civiche §6.1 (Sanità/Felicità): il Benessere della Popolarità resta a 3 fisso.
- Movimento truppe fra province proprie (§5.2): oggi si sposta solo schierando reclute o
  conquistando. Le reclute del turno in corso si possono spostare (ritirandole e
  rimettendole), ma i soldati già presenti da prima restano dove sono.
- Invio dell'invito per email: oggi il link va copiato a mano dall'editor (bottone 🔗
  sulla scheda di ogni giocatore).

## Note

- Multiplayer Firebase: ancora placeholder (`INSERISCI_...`) → modalità locale, nessuna sync.
- `DEV_ADMIN_BYPASS = true` in `js/app.js`: solo test, da rimettere a `false` prima del rilascio.

---
*Regola: questo file si aggiorna a ogni progresso significativo e a ogni commit. Vedi
`rules and behaviours.md`.*
