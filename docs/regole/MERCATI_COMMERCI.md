# Mercati, Commerci e Rotte

## Costruzione Mercato
- Sblocca la banca 2:1 e le carovane verso altri regni.
- **Incompatibilità**: Mercato e Fortezza non possono coesistere nella stessa provincia.
- Demolizione Mercato: rimane con 2 uomini + 100 monete rimborso.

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
3. **Avete un patto `commercio preferenziale`** — è il requisito diplomatico minimo; l'alleanza non è necessaria, ma non impedisce le rotte.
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

### Standing
- Avere una rotta attiva con un regno → +10 standing (vedi `DIPLOMAZIA_FEDE.md § Criteri di standing`, criterio 3b).
- Razziare → `aggressione` verso entrambi i capi → penalità standing automatica.

## Rotte commerciali navali — mercato di rotta [PROGETTO, utente 2026-12-04, non implementato]

Una rotta navale è un **mercato condiviso**: tracciato fisso che attraversa certi mari e tocca
certi porti storici. Chi ha un **Mercato su un mare attraversato dalla rotta** vende e compra con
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
- Max **3 voci aperte per Mercato** (lotti + ordini insieme).
- Lotti e ordini **scadono dopo 3 turni**: merce invenduta e monete non spese tornano a chi le aveva messe.

### Ancora da decidere
1. Tracciato delle rotte (Hansa, Levante, Spezie, Seta di mare…), porti toccati, apertura per epoche.
2. Accesso: Mercato costiero sul mare della rotta; vantaggi del porto storico.
3. Dazi negli stretti (vedi sotto, in progettazione).
4. Pirateria: Vascelli che bloccano un tratto (più avanti).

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
