# Mercati, Commerci e Rotte

## Costruzione Mercato
- Sblocca la banca 2:1 e le carovane verso altri regni.
- **Incompatibilità**: Mercato e Fortezza non possono coesistere nella stessa provincia.
- Smantellamento Mercato (fase `costruisci`): rimane con 2 uomini + 100 monete di rimborso. Ogni edificio si smantella → `docs/regole/ATTACCHI_TRUPPE.md` § Smantellamento.

## Quando si commercia [REGOLA, utente 2026-11-26]
- Banca e proposte ai regni si usano in **tutto il proprio turno, in qualunque fase** (schiera, costruisci,
  attacca, sposta), come la diplomazia e la chat: `tradeWithBank`/`proposeTrade` chiedono solo `requireTurn`,
  e in plancia `renderTrade` accende i comandi con `isPlaying`. Accettare o rifiutare una carovana resta
  libero da turno e fase.

## Banca 2:1 (`bankPlan`)
- Scambia 2 unità di una risorsa con 1 di qualsiasi altra.
- Canale sicuro: sempre disponibile con Mercato.
- I bot usano `bankPlan` quando `resourceNeed` supera la soglia.

## Carovane (`tradePlan`)
- `acceptTrade` / `recordTrade`: handshake in due fasi.
- `commerciStorico`: storico degli scambi per valutare l'affidabilità.
- Max `TRADE_MAX_PENDING` carovane pendenti per volta.
- Non si manda una seconda carovana a chi non ha ancora risposto.
- Prezzo: eccedenze o oro a prezzo di mercato + sovrapprezzo (`goodValue`).
- **Tetto in oro per risorsa** (regola dell'utente, 2026-12-16; `prezzoMax` in bot.js): **50** monete se il bot quella risorsa ce l'ha già, **100** di norma, **150** al massimo se gli serve davvero (bisogno alto e meno di 2 in magazzino). Vale per l'oro che il bot offre e per quello che accetta di pagare in una carovana altrui.

## Festa §6.1
- `joyTier(player)` 0-3: livello festa (produzione abbondante + popolarità alta).
- `discountedCost` / `costFor`: sconto su costruzioni durante la festa.
- `payConstruction`: applica il costo (scontato o pieno).

## Rotte commerciali (produzione interna)
- Rotte via terra: province adiacenti con strada costruita (`data-roads`).
- Rotte via mare: via nave (Nave o Veliero), `seaLinksOf(player)`.
- `connectedOf(player)`: tutte le province raggiungibili dalla Capitale (terra + mare).
- Senza connessione: la risorsa non conta per la produzione.

## Rotte commerciali inter-regno (`player.rotteCommerciali`) — v1 solo terra

Accordo permanente fra due Mercati di regni diversi. Genera un **tubo ricorrente**: ogni turno parte una carovana che porta le risorse concordate e **+50 monete a testa**.

### Corridoio
- Tracciato alla firma con **BFS sui confini di terra** (meno province attraversate; a parità il più corto geometricamente).
- La linea passa per il **centro esatto** (`MapAnchors.landAnchor`) di ogni provincia attraversata — è geografica e visibile.
- **Congelato alla firma**: se un terzo conquista una provincia del corridoio la rotta non si re-instrada — resta lì, esponendo il corridoio.
- Visibile in nebbia con le stesse regole delle icone-risorsa (vedi la linea dove vedi la provincia), **senza** dettagli di scambio.
- Visibile nella **sezione Mercato** della plancia.
- v1 solo terra; rotte via mare (con intercettazione navale) sono un'estensione futura.

### Economia
- Ogni rotta scambia **fino a 2 tipi di risorsa** concordati alla firma.
- **+50 monete a testa** per ogni turno in cui la carovana arriva.
- Se un capo non ha le risorse concordate quel turno → l'intero scambio **salta** (niente merci, niente +50).

### Cap per Mercato
- 1 Mercato → max **1 rotta verso lo stesso regno**, max **2 rotte totali** verso regni diversi.
- Con più Mercati (province diverse) si possono aprire più rotte.

### Prerequisiti per creare una rotta
Per poter proporre una rotta dalla sezione Mercato devono essere soddisfatte **tutte e cinque** le condizioni:

1. **Hai almeno un Mercato.**
2. **L'altro regno ha almeno un Mercato.**
3. **Il rapporto è almeno 'Amichevoli'** (≥ 15, `GameActions.routeAllowed`) e siete in contatto — regola dell'utente 2026-12-24, l'alleanza non serve. Conta il rapporto di chi propone, ricontrollato alla firma. In alternativa basta il patto `commercio preferenziale` o un'alleanza, qualunque sia il rapporto. Una rotta già aperta non si scioglie se il rapporto cala.
4. **Esiste un corridoio di terra** tra i due Mercati (BFS trova un percorso); se il mare separa completamente i due Mercati, in v1 la rotta non si può creare.
5. **Il cap del Mercato non è esaurito**: max 2 rotte totali per Mercato, max 1 verso lo stesso regno.

Se tutte le condizioni sono soddisfatte, nella sezione Mercato compare il pulsante per proporre la rotta; l'altro regno deve accettare (araldo, come i patti).

### Ciclo di vita
- **Proposta via araldo** (come i patti): entrambi devono avere un Mercato, entrambi accettano, si scelgono le merci.
- Persiste finché un capo la scioglie o il corridoio rimane interrotto `ROUTE_BREAK_TURNS` (3) giri (Mercato dormiente, razzie).
- **Capolinea perso → scioglimento immediato**: se uno dei due Mercati viene conquistato, liberato, ceduto o demolito, la rotta si scioglie subito (`pruneDeadRoutes`), senza tolleranza. Non si trasferisce su un altro Mercato né al conquistatore: va rifatta da capo (proposta via araldo) da un altro Mercato. La linea sulla mappa sparisce nello stesso istante.
- Struttura sul player: `player.rotteCommerciali = [{ id, conId, conNome, prov:[], risorse:[], turnoFirma }]`.

### Terzi sul corridoio
Se un regno terzo possiede una provincia del corridoio, nella sua **sezione Mercato** vede quella rotta e può scegliere:

- **Lascia passare** *(default ogni turno)*: la carovana transita, il terzo non ottiene nulla dal motore (si regola via chat col capo se vuole un compenso). Il flag si azzera a ogni turno — deve scegliere attivamente ogni giro.
- **Razzia** (flag esplicito quel turno): il terzo incassa le risorse in transito e blocca il bonus +50 agli altri capi. Registrato come `aggressione` verso entrambi i capi → deteriora lo standing con entrambi.

**Più razziatori sul corridoio**: il primo lungo il percorso si prende il carico — gli altri a valle restano a secco.

**Nebbia sull'atto di razzia**: il capo non vede chi razzia se non confina né ha `vista`/spia sulla provincia. Riceve solo "una tua rotta è stata interrotta". Se vede la provincia → dettaglio pieno (chi e dove).

### Bot (`bot.js`, fase costruisci — utente 2026-12-24)
- **Rispondono** (`routeAnswers`) nel loro turno: sì se non sono in guerra, non portano rancore, il rapporto non è 'Tesi'/'Ostili' (salvo patto di commercio), quel che ricevono + 50 vale almeno `baratto` volte quel che danno, e la merce la reggono ogni giro (raccolto ≥ quantità, o scorta ≥ 4 volte).
- **Propongono** (`routeProposal`) al più una rotta per turno, 1 unità contro 1: un'eccedenza contro quel che manca. Tetto di rotte = `commerci` del carattere; stesso regno non prima di 5 turni (`player.rotteInviate`). Il Difficile propone dal turno 21.
- **Sciolgono** (`routesToDrop`) la rotta con un nemico di guerra o che porta via merce indispensabile al mantenimento.
- Non razziano.

### Standing
- Avere una rotta attiva con un regno, o ≥3 scambi via rotta navale → voce «attivi commercialmente», +10 standing (vedi `DIPLOMAZIA_FEDE.md § Criteri di standing`, criterio 3b).
- Razziare → `aggressione` verso entrambi i capi → penalità standing automatica.

## Rotte commerciali navali — mercato di rotta [REGOLA, utente 2026-12-23; dal 2026-12-24 anche online]

Una rotta navale è un **mercato condiviso**: tracciato fisso che attraversa certi mari e tocca
certi porti storici. Chi ha un **emporio commerciale** (vedi Accesso) vende e compra con
tutti i regni collegati alla stessa rotta. Distinta dalle rotte inter-regno (bilaterali, via terra).

### Lotto (vendere)
- Una **sola risorsa** per lotto (es. 3 Grano).
- Il venditore indica **fino a 2 risorse accettate** in cambio; le **monete** sono sempre accettate.
- La merce esce subito dal magazzino ed è in **custodia** sulla rotta.
- **Acquisto parziale**: chi compra prende da 1 a N unità; il resto resta in vendita.

### Ordine d'acquisto (comprare senza merce)
- "Cerco N di una risorsa, pago al massimo P a unità", P ∈ {100, 150, 200}.
- Si paga **solo in monete** (un lotto che chiede merce in cambio è già, di fatto, un ordine pagato in merce).
- Custodia: N × P monete escono subito dalla cassa.
- Evasione anche parziale; il venditore incassa il **prezzo di rotta del momento**, mai più di P; la differenza torna a chi ha messo l'ordine.
- Mettendo un lotto, se c'è un ordine per quella risorsa compare **"Vendi subito a X"**.

### Prezzo di rotta — 3 gradini (unità di moneta = 50)
Per ogni risorsa, per rotta:
- **domanda** = unità comprate sulla rotta negli ultimi 3 turni + richieste di quella risorsa nei lotti aperti + unità cercate negli ordini aperti
- **offerta** = unità di quella risorsa nei lotti aperti
- `r = (domanda + 1) / (offerta + 1)`

| Livello | Prezzo | Condizione |
|---|---|---|
| Abbondante | **100** | r < 0,75 |
| Normale | **150** | 0,75 ≤ r ≤ 1,5 |
| Rara | **200** | r > 1,5 |

- Il prezzo si calcola **al momento dello scambio**.
- **Tetto della banca**: forbice 100–200 = fattore 2 → il cambio sulla rotta non è mai peggiore della banca 2:1, di solito migliore. Per questo i gradini sono solo tre.

### Pagamento in merce
- Cambio in base ai prezzi di rotta; la differenza si paga in monete (sempre multipli di 50).
- Es. Grano 200, Legno 100 → 1 Grano = 2 Legno. Grano 150, Legno 100 → 1 Grano = 1 Legno + 50 monete.

### Limiti
- Max **3 voci aperte per emporio** (lotti + ordini insieme).
- Lotti e ordini **scadono dopo 3 turni**: merce invenduta e monete non spese tornano a chi le aveva messe.

### Tracciati (utente 2026-12-23)
Snodi fra parentesi quadre: sono gli stretti dei dazi e dividono la rotta in tratti. Disegno: `src/_diag-rotte.html` (pagina di lavoro).
- **Tratta Boreale**: Uusimaa · East Prussia · Mecklenburg · [Zealand/Scania] · Western Norway · Holland · East Anglia
- **Rotta del Levante**: East Anglia · Holland · Brittany · Beira · [Andalusia/Al Rif] · Catalonia · [Sicily/Calabria], poi si divide:
  - Albania · Venetia
  - Crete · Lower Egypt
  - Crete · [Eastern Thrace/Hudavendigar] · Crimea
- **Via delle Spezie**: Upper Egypt · [Eritrea/Yemen], poi si divide:
  - Kenya
  - Gujarat · Travancore · Pegu
  - [Oman/Laristan] · Basra
- **Seta Orientale**: Bombay · [North Sumatra/Malaya] · Mekong · Guangdong · Fujian · Kansai

### Accesso: gli empori commerciali (utente 2026-12-26)
- Le quattro rotte sono **aperte da subito**, senza epoche.
- **Si vedono solo le rotte su cui si possiede almeno una provincia** (utente 2026-12-24, `navalSeen` in `player-board.js`); chi non ne ha non vede né nomi né tracciati.
- Si opera solo da un **emporio commerciale**: una delle province elencate sopra (approdi e sponde di snodo) con
  - un **Mercato attivo**: la nave **non** serve; oppure
  - la **Capitale** e **una nave in porto** (Nave o Veliero, non dormiente). Non serve un Mercato altrove.
- **Città e Fortezza non fanno emporio**, e il Mercato non può stare dove c'è un insediamento.
- **Upper Egypt** è un porto per decisione dell'utente (2026-12-24): `PORTI` in `map-anchors.js`, sul Mar Rosso.
- Se la nave della Capitale salpa non si commercia finché non torna, ma le voci già aperte restano. Se cadono Mercato o Capitale si chiudono e la custodia torna (`navalSweep`); lo stesso per le voci messe da una Città con la regola di prima.

### Visione di rotta (utente 2026-12-23)
- Il premio per i viaggi lunghi: le province coinvolte nello scambio **escono dalla nebbia** come con una spia. Si vedono proprietario (colore) e risorse, **mai truppe e pedine** (`haze` in `computeVisibleProvinces`).
- Province coinvolte: gli **approdi e le sponde di snodo lungo il percorso** fra i due Mercati, estremi compresi. Non le limitrofe.
- Vede **solo chi compra** (chi paga i dazi); chi vende non vede nulla. Su un ordine d'acquisto compra chi l'ha messo. Dura **3 turni** (come la spia); un nuovo scambio la rinnova.

### Contatto diplomatico (utente 2026-12-23)
- Sulla rotta si commercia anche con regni **non in contatto**.
- Dopo **3 scambi** sulle rotte fra gli stessi due regni (in qualunque direzione) i due entrano **in contatto**, per sempre: `regniConosciuti`, come dopo un confine o una nave (vedi `DIPLOMAZIA_FEDE.md § Con chi si può trattare`).
- Per il conto vale al massimo **1 scambio a turno** per coppia di regni: se no basta comprare un lotto da 3 a pezzi.

### Dazi negli stretti (utente 2026-12-23)
- Ogni rotta è divisa in **tratti** separati dagli **stretti**; ogni Mercato appartiene al tratto del suo mare.
- Scambio nello stesso tratto: nessun dazio. Fra tratti diversi: un dazio per **ogni stretto attraversato**.
- **Riscuote** solo chi possiede **entrambe le sponde** dello snodo, con una **Città** o la **Capitale** su almeno una (la Fortezza non vale più, utente 2026-12-26). Sponde di regni diversi (o una neutrale): **nessun dazio**, si passa liberi.
- **Ordini d'acquisto**: i dazi escono dalle monete in custodia e il tetto dell'ordine li **comprende**; se merce + dazi lo superano, da quel Mercato l'ordine non si può evadere.
- **Paga chi compra**, pedaggio fisso **a scambio** (non a unità); il totale si vede prima di confermare.
- Livello scelto da chi controlla lo stretto, modificabile nel proprio turno: **Libero 0** (di partenza: il dazio è una facoltà, non un obbligo), **Moderato 50**, **Pesante 100** monete.
- **Chiuso**: blocco verso un regno preciso (embargo); conta come **aggressione** per lo standing, come la razzia.
- **Esenzioni**: alleanza → nessun dazio; commercio preferenziale → **un gradino in meno** (100 → 50, 50 → 0).
- Più snodi sul percorso: i dazi **si sommano** (confermato dall'utente), ognuno al regno che lo controlla. Gli snodi non controllati non costano nulla; i propri nemmeno.

### Dove sta nel codice
- `js/naval-routes.js` (puro): tracciati, percorsi, prezzi, dazi, visione. Prove: `node scripts/test-naval-routes.js`.
- `js/game-actions.js`: `navalPlace`, `navalWithdraw`, `buyLot`, `fillOrder`, `setStraitToll`, `setStraitClosed`; `navalQuote` è il preventivo usato da plancia e bot. Scadenze e Mercati persi: `navalSweep`.
- `navalOn()` accende le rotte: single player e partita online.
- Stato sul record del regno: `rottaVoci`, `rottaAcquisti`, `rottaVisione`, `rottaScambi`, `rottaDazi`.
- Per storico, standing e obiettivi conta **1 scambio a turno per coppia** (`commerciCiclo`), se no basta spezzare un lotto.
- L'embargo non si può mettere a un alleato o a chi ha il commercio preferenziale.
- **Bot** (`navalMoves`, `navalMarketSite` in `bot.js`): dal 5° turno aprono un Mercato su una provincia di rotta senza insediamenti; se lì hanno la Capitale ci mettono una Nave; evadono ordini, comprano entro il loro prezzo massimo, vendono le eccedenze, mettono dazio Moderato. Non chiudono mai uno snodo.

### Ancora da decidere
1. Pirateria: Vascelli che bloccano un tratto (più avanti).

## Costi costruzioni (fonte: `COSTS` in `js/game-rules.js`)
| Edificio | Monete | Risorse / soldati |
|---|---|---|
| Strada | — | 1 Pietra + 1 soldato (sulla prima provincia) |
| Barca (Nave) | — | 3 Legno + 1 soldato |
| Capitale | 500 | — (spostabile per 500) |
| Città | 800 | 3 Pietra, 2 Argilla, 2 Bestiame |
| Fortezza | 1500 | 6 Pietra, 4 Legno, 4 Argilla, 2 Bestiame, 2 Grano |
| Mercato | 600 | 3 soldati |
| Vascello | 1800 | 10 Legno, 2 Argilla, 4 Bestiame, 4 Grano |
| Generale | 200 | 3 Bestiame, 3 Grano, 1 Argilla |

> Nessun "Porto" né "Veliero" in `COSTS`. Reclute (Mercenario, Guarnigione, Cavaliere, Spia) e tabella completa: vedi `RISORSE_ECONOMIA.md § Costi reali`.
> Fonte di verità: `COSTS` in `js/game-rules.js`. Verificare prima di citare cifre.
