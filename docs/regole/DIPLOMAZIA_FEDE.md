# Diplomazia, Rapporti, Patti tra Regni e Fede

## 5 tipi di patto (`Diplomacy.GRANTS`)
1. **Non-belligeranza**: nessun attacco reciproco.
2. **Alleanza**: concede non-aggressione, **vista** (automatica) e **rinforzi**; i rinforzi sono anche il requisito per ospitare un corpo di spedizione (serve poi che l'alleato apra il fronte — vedi sotto).
3. **Commercio preferenziale**: sconto sui dazi navali, niente embargo, +15 al rapporto; apre le **rotte di terra** anche sotto 'Amichevoli' (vedi `MERCATI_COMMERCI.md § Prerequisiti`).
4. **Vassallaggio**: il vassallo cede risorse, il signore protegge.
5. **Tregua**: pausa temporanea (N turni), poi scade.

## Con chi si può trattare (contatto)
Si tratta (araldi, patti, chat privata) solo con i regni con cui si è **in contatto** (`diploKingdomsVisibili` in player-board.js):
- confinano di terra adesso, o hanno confinato almeno una volta (`regniConosciuti`, aggiornato a fine turno);
- c'è un patto attivo;
- un tuo corpo di spedizione li fronteggia;
- **contatto via mare**: ci hai mandato una nave.

Vedere un regno (nebbia, spia, portata di una nave) **non** basta.

### Contatto via mare (`GameActions.seaContact`)
- Serve uno scafo **usabile** (Nave o Veliero, non dormiente) in una tua provincia, la cui portata (§9.2) tocchi **una provincia qualsiasi** del regno di destinazione.
- Si fa dalla scheda **⛵ Contatto via mare** del foglio Diplomazia, che elenca i regni raggiungibili e non ancora conosciuti (`seaContactTargets`). Nessun vincolo di fase: basta il proprio turno.
- **Una nave per turno** (`player.contattoMareTurno`). La nave **non si consuma**: resta all'ancora.
- Effetto: i due regni entrano a vicenda in `regniConosciuti`, **per sempre**, come dopo un confine di terra. Il destinatario riceve un avviso (`pattiAvvisi`, tipo `contattoMare`) con la provincia d'approdo.
- Per scegliere lo scafo e l'approdo si preferisce la Nave al Veliero, e una città o Capitale a una costa qualunque.
- Lo standing non prende il −6 "confinate senza accordi": i due regni non confinano.

## Regole patti
- Patti sono **mutui**: entrambi devono accettare (`expirePacts` / consenso).
- Rottura unilaterale: penalità standing + `recordGrudge` sul tradito.
- **Scioglimento concordato** (alleanza piena o a tempo): `requestDissolve` invia all'alleato una richiesta (offerta con `sciogli: true` in `pattiProposte`, visibile fra gli araldi e come pop-up). Se accetta, il patto cade da entrambi i lati **gratis**, senza il "patto rotto" nello standing, e i corpi di spedizione rientrano. Se rifiuta, l'alleanza resta (avviso `sciogliRifiutato`) e chi vuole uscire può ancora romperla pagando −1 prestigio. Il bot accetta, tranne all'amico di dottrina. Bottone «🕊 Chiedi» accanto a «Sciogli» in Patti attivi e nella scheda rapporti.
- `expirePacts(turn)`: rimuove patti scaduti a fine turno.
- Max patti attivi: vedi `PACT_MAX` in diplomacy.js.

## Rinforzi
- `askReinforcements(from, to, qty)`: richiesta all'alleato.
- `sendReinforcements(from, to, qty)`: alleato invia (costa un'azione costruzione).
- **Tradire**: inviare truppe e poi attaccare → standing crolla a minimo.

## Condivisioni diplomatiche

**Mostra fronte** (`showFront` / `hideFront`, dato `player.frontiMostrati = [{a, nemico}]`): A apre a un alleato B il proprio confine con un avversario X. È una **concessione unilaterale** — A clicca e apre, nessuna accettazione di B — **revocabile** in ogni momento (`hideFront`). Si fa dalla **sezione Diplomazia**, nella scheda dell'alleato: un bottone per ogni nemico che A confina.
- **Prerequisito obbligatorio del corpo di spedizione**: B può inviare un corpo su una provincia di A **solo** se A le ha aperto il fronte col nemico che quella provincia confina (`canSendCorpsTo`). Senza fronte aperto, l'invio è rifiutato.
- A può aprire fronti diversi (nemici diversi) allo stesso alleato, e lo stesso fronte a più alleati.
- Unidirezionale: A apre a B, non viceversa.

**Condivisione vista**: oggi la vista sulle province dell'alleato arriva **automaticamente** col privilegio `vista` dell'alleanza (`sharesVision` / `GRANTS.alleanza`), non come condivisione opt-in separata. (Una "condividi vista" esplicita e opt-in resta un'estensione futura.)

## Guerra dichiarata (`js/wars.js`, dal 2026-11-30)

Una guerra ufficiale fra due regni, con un **bottino** che cresce ogni turno e che lo sconfitto paga alla fine. Gli altri regni possono schierarsi: conviene farlo presto.

### Dichiarazione
- Si dichiara dal foglio **Diplomazia**, solo a un regno **in contatto** (vedi *Con chi si può trattare*). Niente guerre a regni lontani che non si conoscono.
- Dichiarare guerra a un regno con cui si ha un patto attivo **rompe il patto**, con la penalità di standing (e di prestigio, se è un'alleanza) già prevista.
- La dichiarazione arriva come avviso (`pattiAvvisi`) solo ai regni **confinanti via terra** con l'aggressore o con l'aggredito, o **legati a uno dei due da un patto in vigore** (regola dell'utente 2026-12-11). Averli solo conosciuti per nave non basta. Solo loro vedono la guerra nella sezione *Guerre in corso* (oltre a chi ne fa parte) — `warAudience`.

### Schierarsi
- Ogni schieramento ha un **nome di alleanza** fatto dagli aggettivi dei regni: prima il capo, poi gli alleati nell'ordine di entrata ("Alleanza polacco-svedese", "franco-spagnola", "unghero-germanica"; oltre tre regni "(+N)"). Senza alleati è il nome del capo. Tabella in `Wars.allianceName` (`js/wars.js`).
- Ogni regno avvisato può schierarsi con una delle due parti, in qualunque turno finché la guerra è aperta.
- Un regno che ha un patto con entrambi deve scegliere: schierarsi contro uno dei due **rompe il patto** con quello.
- **Schierarsi non basta: si ENTRA in guerra col primo attacco** (regola dell'utente 2026-12-09; `member.entrato`, `Wars.entered`, `warEntryByAttack`).
  - Schierarsi è una **dichiarazione d'intenti**: il regno compare nella fazione come *schierato* ed entra nel 💬 Consiglio di guerra, ma **non matura quota, non paga e non incassa**.
  - Entra in guerra col **primo attacco** — anche respinto, anche senza conquista — contro il **capo nemico o un suo alleato**. Valgono anche lo **sbarco** e l'attacco di un **corpo di spedizione**.
  - Da quel turno matura la sua quota (50 a turno): il premio per chi arriva presto resta, ma conta il primo colpo, non il clic.
  - **Finanziare non fa entrare**: il *sussidio di guerra* (monete a un regno del proprio schieramento) resta possibile anche da schierato, ma senza un attacco non dà diritto al bottino.
  - Lo schieramento prende il **nome d'alleanza** e il **colore** solo dai regni entrati in guerra; gli schierati compaiono a parte, in chiaro.
- **Ritirarsi**: un alleato può uscire dalla guerra in qualunque momento, **gratis**.
  - **Solo schierato** (mai entrato): esce e basta, non ha nulla in conto.
  - **Entrato**: la sua quota si **congela** al turno del ritiro e resta nel conto. Se il suo schieramento **perde**, la paga come gli altri; se **vince**, **non incassa** nulla. Ritirarsi limita il debito, non lo cancella: conviene sostenere l'alleato fino in fondo.

### Bottino
Ogni partecipante matura una **quota** a ogni turno di guerra:

| Chi | Quota | Da quando |
|---|---|---|
| Capo di schieramento (aggressore o aggredito) | 100 monete / turno | dalla dichiarazione |
| Alleato | 50 monete / turno | dal turno del suo **primo attacco** contro lo schieramento nemico (non dallo schieramento) |

A guerra finita:
- **Chi perde paga**: lo sconfitto e ciascun suo alleato **entrato in guerra** versano la propria quota maturata. La somma è il **bottino**. Chi si era solo schierato non paga.
- **Chi vince spartisce**: il bottino si divide fra il vincitore e i suoi alleati **in proporzione alle loro quote maturate** (100 a turno il capo, 50 a turno l'alleato).
- **Debito**: chi non può pagare subito versa quanto ha e il resto diventa debito. Il debito si preleva **d'obbligo a ogni turno**, **al massimo 200 monete a turno**, finché non è saldato. Le rate vanno ai vincitori con la stessa proporzione.

### Premi di guerra (regola dell'utente 2026-12-25)
Solo per le guerre con `w.premi` (dichiarate da allora); le precedenti finiscono con le regole vecchie. Online e single player.
- **100 monete** (`Wars.WAR_BOUNTY`) invece di 50 per ogni provincia tolta al nemico di guerra: capo o alleato già entrato (`Wars.takesInWar`). L'attaccante solo schierato vale, perché l'attacco lo fa entrare. Neutrali e terzi: sempre 50.
- `w.prese = {A: [prov], B: [prov]}`: province **diverse** prese da ciascun lato, segnate in `applyBattleOutcome`.
- **Conteggio visibile** (2026-12-26): `GameActions.warTakes(w)` → prese e ancora tenute per lato, anche nelle guerre senza `premi`. `Wars.takesOf` unisce `w.prese` alle `aggressioni` con esito `presa` dal turno `w.dal`: recupera le guerre vecchie e le mosse di pagine non aggiornate. `w.prima` esclude le prese dello stesso turno precedenti alla dichiarazione.
- **Avviso ai regni esterni**: `warTakeNotice` (tipo `guerraPrese`) a `warAudience` e agli altri membri, una voce per guerra e turno che si aggiorna; senza nomi di province.
- **Prestigio** a fine guerra (`Wars.prestigeOutcome`, applicato in `finishWar`, mai sotto zero):

| Fine | Capo vincente | Alleato vincente | Capo perdente | Alleato perdente |
|---|---|---|---|---|
| Resa piena: dal 3° turno di guerra e almeno 2 province prese (`Wars.fullVictory`) | +5 | +2 | −2 | −1 |
| Resa prima di allora | +1 | +1 | −2 | −1 |
| Riscatto o silenzio | +1 | +1 | −1 | 0 |
| Pace negoziata (chi incassa, solo a condizioni piene) | +2 | +2 | 0 | 0 |
| Pace bianca | 0 | 0 | 0 | 0 |

- Contano solo gli alleati **entrati**. Il ritirato non prende premi, ma perde 1 se il suo lato si arrende.
- La caduta di un capo senza più province vale come una resa.
- La pace negoziata senza condizioni piene dà 0, o due amici si passerebbero prestigio per una moneta.
- I bot incassano i premi ma decidono come prima.

### Ultimatum all'aggredito (regola dell'utente 2026-12-08)
- Chi subisce la dichiarazione **deve rispondere entro i suoi 2 turni** (`Wars.REPLY_TURNS`):
  - **💰 Paga 300** (`ransomWar`, `Wars.RANSOM`): è una **resa**. La guerra finisce, l'aggressore incassa 300 (spartiti col suo lato come un bottino; quel che manca diventa debito). In cambio, attaccare chi ha pagato **entro 2 turni** costa **−2 prestigio**, come dopo ogni resa.
  - **⚔ Accetta** (`answerWar`; vale anche attaccare l'aggressore o un suo alleato, o trattare la pace bianca): i 300 diventano il **bottino di partenza** — `w.base = 300` sulla quota di ciascun capo — che poi cresce di turno in turno. Arrendersi prima di aver risposto conta come accettare: si paga base + quota.
  - **Silenzio**: a fine del 2° turno del difensore paga 300 **d'ufficio** (`warUltimatumTick` in `endTurn`, `w.fine.silenzio`), e attaccarlo dopo **non costa nulla**. Il conto è sui turni del difensore (`w.attese`), non sui giri.
- Record: `w.risposta = null | turno`, `w.attese`, `w.base`. Le guerre nate prima della regola (senza `risposta`) valgono come accettate.

### Rapporti
- Finché la guerra è aperta, due regni **su lati opposti** — capi, o alleati già **entrati** col primo attacco, non ritirati — hanno **−30** nel rapporto diplomatico (voce "in guerra", regola dell'utente 2026-12-13). Gli schierati non ancora entrati non lo prendono. A guerra finita il −30 sparisce; restano i torti delle battaglie combattute.
- Chi sta **sullo stesso lato** (capi o alleati entrati, non ritirati) ha il rapporto **"Alleati"**, qualunque sia il punteggio. Lo stesso vale per un'**alleanza firmata** (alleanza o alleanza a tempo), anche fuori da una guerra (regola dell'utente 2026-12-13). Il punteggio resta quello calcolato: cambia solo il livello.
- Motore: `Wars.atWarBetween(guerre, a, b)` → `ctx.inGuerra` di `Diplomacy.standing` (`WAR_WEIGHT`), passato dalla tabella Diplomazia e dai bot; `Wars.alliedInWar` → `ctx.alleatiInGuerra`, almeno livello `warm`. Solo `areAllied` (alleanza firmata) dà `allied`: senza firma il massimo è 'Amichevoli' (2026-12-24).

### Fine della guerra
- **Resa**: uno dei due capi chiede la resa e diventa lo sconfitto. È l'unico modo di perdere: la caduta della Capitale **non** obbliga alla resa.
- **Pace negoziata** (regola dell'utente 2026-12-14): in **qualunque turno** un capo propone una cifra e chi la paga — il suo schieramento o l'altro (`proposeTreaty(player, warId, importo, pagaIo)`, record `w.trattato = {da, importo, pagaLato, turno}`). Massimo: il bottino pieno maturato dal lato che paga (`Wars.treatyMax`). L'altro capo accetta o rifiuta (`answerTreaty`); una proposta nuova sostituisce la vecchia. Se accetta, la guerra finisce come vinta dal lato che incassa, ma si paga **solo la cifra**, divisa fra i membri del lato che paga in proporzione alle quote (ritirati compresi; `Wars.treatySettlement`), incassata come un bottino; quel che manca diventa debito. **Non è una resa**: niente −2 prestigio per chi attacca dopo (`w.fine.trattato`). Un rifiuto lascia `w.trattatoRifiutato`.
- **Pace bianca**: possibile solo **nei primi 2 turni** di guerra (`WHITE_PEACE_TURNS`, utente 2026-12-08), se tutti e due i capi la accettano. Il bottino in palio (300 compresi) si cancella, nessuno paga.
- **Attaccare dopo la resa**: attaccare lo sconfitto **entro 2 turni** dalla resa costa **−2 punti prestigio** (regola dell'utente 2026-12-02, `Wars.RESA_TURNS`; le guerre finite restano in archivio per quei turni).

### Nel motore
- Conti puri in `js/wars.js` (quote, spartizione, pace bianca). Mutatori in `game-actions.js`: `declareWar`, `joinWar`, `leaveWar`, `surrenderWar`, `whitePeace`, `warSubsidy`, `answerWar`, `ransomWar`; `tickWars` a fine giro (rate dei debiti, archivio). L'ingresso in guerra lo registra `warEntryByAttack`, chiamata da `attack` e `corpsAttack` a battaglia applicata; un alleato senza `entrato` (guerre di prima) vale entrato dal turno in cui si è schierato.
- La guerra vive sul record dell'aggressore (`player.guerre`); i debiti su quello del debitore (`player.debitiGuerra`).
- Un capo che resta senza province perde la guerra a fine giro.
- Plancia: foglio 🕊 → **⚔ Guerre in corso**: stemmi, mini mappa coi colori dei due capi (ogni schieramento: 75% colore del capo + 25% media degli alleati; tratteggio sui difensori se i due colori si somigliano). Chat di gruppo per schieramento: 💬 Consiglio di guerra (messaggi con `gruppo`), quote e bottino, azioni.
- Avvisi in `pattiAvvisi` (tipi `guerra*`).

### Bot (`bot.js`, `warPlan`)
Una mossa di guerra per turno, in fase costruisci, dopo gli araldi. Le forze sono i soldati dei regni schierati (solo gli entrati in guerra, ritirati esclusi).
- **Ultimatum** (da aggredito, prima di tutto): paga il riscatto se il suo lato è sotto la soglia di resa del carattere e ha 300 monete; altrimenti accetta.
- **Pace bianca** (da capo, primi 2 turni): la propone o la accetta se il suo lato ha meno di 1,1× le forze nemiche (Guerrafondaio: 0,8×).
- **Pace negoziata**: una proposta ricevuta la valuta prima di tutto. Se paga lui, accetta fino al 35% del bottino pieno quando è più forte, fino all'80% quando è più debole; se incassa, accetta da 60% (Guerrafondaio 80%) quando è più forte, dal 30% quando è più debole. Da capo, finita la finestra della pace bianca, se il suo lato è sotto 0,9× offre di pagare il 50% del bottino che rischia (70% se è già sotto la soglia di resa); dopo un rifiuto aspetta 2 turni. La resa resta l'ultima strada.
- **Resa** (da capo, dal 2° turno): se il suo lato scende sotto una quota delle forze nemiche — Equilibrato 0,5, Chiuso 0,6, Mercante 0,65, Guerrafondaio 0,35.
- **Ritiro** (da alleato): se il suo lato ha meno di 0,7× le forze nemiche.
- **Entrare** (da schierato): nessuna mossa apposta — il nemico di guerra pesa già ×1,35 nella scelta dei bersagli, e il primo attacco lo fa entrare.
- **Schierarsi**: dal lato che, con lui dentro, ha almeno 1,25× le forze dell'altro; mai contro un amico di dottrina o un regno con cui ha un patto (il Guerrafondaio sì, se è una preda). Con un capo con cui non si tratta (fede, dottrina) solo per interesse: preda, nemico di dottrina o rancore. Il Chiuso entra solo per un amico di dottrina, il Mercante solo per un regno con cui ha un patto. Al massimo 2 guerre aperte.
- **Dichiarare**: solo il Guerrafondaio, o chi ha un nemico di dottrina; a un vicino senza patti, almeno 1,8× più debole; una guerra da capo alla volta.
- **In attacco**: il nemico di guerra vale ×1,35 nel punteggio dei bersagli; chi si è appena arreso a lui quasi non si tocca (eviterebbe il −2 prestigio).

## Standing (`Diplomacy.standing`)
- Numero −100 / +100 per coppia di regni.
- `why[]`: lista motivi (tradimento, patto rispettato, aiuto...); si sfuma nel tempo (`fade`).
- Standing basso blocca nuovi patti anche se fede compatibile.
- `ctx`: `{ confinanti, turno, fedeMia, fedeSua, truppe_confine }` — passato dal chiamante. Lo costruisce `GameActions.relationOf(player, altro)`, usato da foglio Diplomazia, rotte di terra e bot (`standingWith`).

### Criteri di standing

| # | Criterio | Delta |
|---|---|---|
| 1 | Patti attivi firmati | variabile (il più pesante) |
| 2 | Stessa fede | +18 |
| 2 | Fedi sorelle (Catt/Ort, Sunn/Sciita) | **−15** (rivali: si contendono le stesse anime) |
| 2 | Fedi di famiglie diverse | −10 |
| 3 | Scambi commerciali conclusi | +7 cadauno, cap +28 |
| 3b | **Attivi commercialmente**: rotta di terra aperta, oppure ≥3 scambi via rotta navale (`rottaScambi`, uno a turno) — utente 2026-12-24 | +10 fisso, una volta sola |
| 4 | Rinforzi ricevuti (aiuti) | pesato per età, cap +27 |
| 5 | Consensi di passaggio concessi | +4 cadauno, cap +8 |
| 6 | Province prese in guerra | −(6 + 5×peso) × fade, cap −50 |
| 6 | Attacchi respinti | −5 × fade, cap −20 |
| 7 | Patti traditi / rotti da lui | −30 / −14 cadauno |
| 8 | Confinano senza accordi | −6 |
| 8b | Confini armati (>6 soldati in tutto nelle SUE province che toccano le tue, senza accordi). Attivo dal 2026-12-24: prima il conto era sbagliato e non scattava mai | −8 aggiuntivi |

## Bot e diplomazia
- **Fede blocca prima**: famiglie di fede diverse non firmano (`canDealWith`).
- Nemico dichiarato in dottrina → mai trattare.
- Propone non-belligeranza solo se il vicino è nettamente più forte.
- Max 2 patti attivi per i bot.
- `diploAnswers`: risponde agli araldi; `diploProposals`: propone autonomamente.
- `helpAskPlan`/`helpSendPlan`: un rinforzo per turno per parte.

## Religione e fede
- `data-religione` su ogni `<path>`: fede corrente della provincia.
- `stateReligionOf(player)`: fede maggioritaria del regno.
- Dati di partenza: `data/start_religions.js` (eccezioni per nome provincia).

## Fede segue la spada
- `convertOnConquest(path, newOwner)`: conquista → la provincia prende la fede del conquistatore.
- `imposedFaithOf(player)`: fede che il regno impone alle province conquistate.
- `syncKingdomFaiths` / `syncStateFaiths`: riallineamento di massa dopo eventi.

## Scismi
- **Grande Scisma** (turno 5): divisione Cattolici/Ortodossi.
- **Riforma** (turno 52): nascita Protestanti dal blocco cattolico.
- Scismi applicati da `applyEvents` → `syncKingdomFaiths` → `syncStateFaiths`.
- Dopo uno scisma, patti tra fedi ora incompatibili restano in vigore ma non si rinnovano.

## Corpi di spedizione

Meccanica avanzata (v1 solo umani): B invia un'armata su una provincia di A (alleato con patto alleanza/rinforzi). Le truppe **mantengono colore e proprietà di B** e sono **comandate da B al suo turno**.

### Architettura — struttura parallela sul mittente
```
B.corpiSpedizione = [{ id, prov, alleato:'A', soldati, cav, merc }]
```
La provincia resta di A. Il corpo **non entra in `data-pieces`** della provincia ospite (l'invariante "truppe appartengono al proprietario della provincia" è preservata). I punti del motore che devono leggere i corpi: combattimento, render, turno di B.

### Ciclo di vita

**Rinforzo che si fonde = tipo A** (regola utente 2026-12-14): mandare uomini che diventano dell'alleato si fa solo in fase **sposta**, verso una provincia alleata confinante con una tua (o via nave), ed è uno spostamento di tipo A (fino a 3, max 5 uomini). In fase **attacca** si attacca soltanto: niente *marcia in aiuto*. Le richieste d'aiuto si esaudiscono con questo rinforzo.

**Invio** (fase **sposta**, movimento tipo B): l'invio di un corpo di spedizione **è** il movimento di tipo B — l'unica grande mossa che attraversa più province. Usarlo esclude qualsiasi altro spostamento quel turno (sia il tipo B normale, sia i 3 spostamenti tipo A). Serve un **patto di alleanza o rinforzi** con l'ospite A, **e** che A ti abbia **aperto il fronte** con il nemico su quella provincia (vedi *Mostra fronte*): senza fronte aperto l'invio è rifiutato. Il corpo arriva al turno 1, è usabile dal turno 2. **Un corpo solo per provincia**: un secondo invio nella stessa provincia ospite si **somma** al corpo già lì (una voce sola in `corpiSpedizione`). Prima accodava una voce nuova: due file di pedine sulla mappa e solo la prima comandabile dalla plancia (`find(c => c.prov === path.id)`). La fusione vale anche al caricamento, per le partite già in corso (`normalizePlayer` → `mergeCorps` in `app.js`).

**Ospitalità / difesa**: il corpo difende **sempre insieme** alla guarnigione di A (anche nel turno di A). Non conta per il presidio minimo di A né per la sua produzione/§8.

**Comando (turno di B)**: il corpo è un'armata di B a tutti gli effetti, parcheggiata su suolo alleato. Le armate muovibili di B = truppe nelle province di B **+** corpi su province alleate. Una mossa / un attacco per turno (§1 standard).

**UX — la provincia alleata si tratta come tua**: dove hai un corpo, clicchi la provincia sulla mappa e agisci come se fosse tua — in fase **attacca** scegli il bersaglio adiacente, in fase **sposta** scegli se ritirare gli uomini. Comandi **solo il tuo corpo**: la guarnigione dell'alleato resta sua (difende insieme, ma non la muovi tu).

**Base di proiezione**: dalla provincia ospite B può attaccare **qualunque** provincia nemica adiacente (A fa da base). Un corpo **non può attaccare il proprio ospite** (niente pugnalata dall'interno — il tradimento resta quello di confine). Se ad A non sta bene, rompe l'alleanza e il corpo torna a casa da solo (vedi *Fine del patto*).

**Conquista**: la provincia presa **va a B** (testa di ponte sua), con la ripartizione conquista di B.

**Ritiro (richiamo immediato)**: il corpo rientra nella provincia di B **più vicina** e si rifonde nella guarnigione. Costa come la **modalità B dello spostamento di fine turno** (l'unica grande mossa): quel turno occupa tutto il movimento ed è **esclusivo con i 3 spostamenti modalità A**. Anche l'invio è modalità B (vedi *Invio*).

**Fine del patto (rientro automatico)**: il corpo sta su suolo di A solo finché fra A e B c'è un patto che concede l'accesso militare (alleanza, alleanza a tempo o rinforzi). Quando l'ultimo di questi patti **scade o viene rotto** (anche per tradimento), i corpi di B presso A — e quelli di A presso B — **rientrano da soli**, gratis, nella provincia del proprio regno più vicina (via terra; altrimenti nella Capitale) e si rifondono nella guarnigione. Non consuma lo spostamento. Senza più province il corpo si scioglie. Il proprietario del corpo riceve un avviso (`pattiAvvisi`, tipo `corpoRientrato`); chi rompe il patto lo legge nel messaggio. Se resta un altro patto che concede l'accesso (es. scade l'alleanza a tempo ma c'è ancora "rinforzi"), il corpo resta dov'è. Nel tradimento durante un attacco il rientro avviene **a battaglia applicata**, non prima.

**Il tuo corpo non ti combatte contro**: se B attacca una provincia dove ha un proprio corpo, quel corpo non difende (resta fermo). Se B la conquista, il corpo torna fra i suoi nella provincia più vicina.

### Difesa e perdite
Sul fronte condiviso le due armate si **sommano**: soldati di A + soldati di B, con le rispettive ventura e cavalieri; terreno e mura sono quelli della provincia ospite, contati una volta sola. La somma vale anche per il limite di conquista e per la soglia dei due attacchi (§9).
- **Difesa che regge**: perdite ripartite in **proporzione** (ventura per prima in ciascuno).
- **Provincia che cade**: cadono guarnigione di A **e** corpo di B — nessun superstite. È il prezzo dell'impegno oltreconfine.

### §8 / Sicurezza
Il corpo di B non cambia la Sicurezza di A (la proprietà delle province non cambia).

### Bot (v1)
Comandare un corpo è **solo umano** (come spie/spedizioni). I bot continuano a usare `sendReinforcements` (fusione classica). Un umano può mandare un corpo da un alleato-bot (il bot ospita, l'umano comanda).

### Render
Pedine di B sulla provincia di A disegnate col **colore di B** + coccarda "corpo di spedizione". Visibili a B e a chi vede le truppe di quella provincia (confine / `vista` / spia).

### Punti di impatto nel motore
| File | Cosa cambia |
|---|---|
| `game-actions.js` | invio crea entry in `corpiSpedizione`; turno B include corpi come armate mossibili |
| `battle.js` | difensori = `data-pieces`(A) + corpi di B su quella prov |
| `game-actions.js` (attacco) | origine attacco/movimento ammessa anche su provincia altrui (solo per corpi) |
| `game-rules.js` / `kingdom-stats.js` | corpi esclusi da presidio/produzione/§8 di A |
| `sync.js` | `corpiSpedizione` serializzato nel documento Firestore |
| `refreshMapDisplay` | render con colore B + coccarda |
