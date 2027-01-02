# RISIKO ONLINE — Progettazione del gioco (regolamento completo)

Documento di design del "vero gioco". Fissa le regole date dall'utente e propone
in modo concreto le parti lasciate aperte. Fonte di verità per l'implementazione.

Legenda: **[REGOLA]** = deciso dall'utente · **[PROPOSTA]** = proposta da confermare/tarare.

Modello di consegna: **[REGOLA] online sequenziale asincrono (play-by-email).** Si stabilisce
un ordine di gioco; ogni giocatore gioca il proprio turno completo, poi al successivo arriva
una **mail** e parte una finestra di **6–8 ore** per giocare. Un **admin** configura la partita
(assegna province iniziali, ecc.). In sviluppo si testa in **locale con l'admin**; il livello
asincrono (login per-giocatore, notifiche, timer) si aggiunge sopra (§2.2).

---

## 1. Panoramica

Ambientazione medievale dall'anno 1000. Ogni giocatore controlla un regno e punta a
espandersi, sviluppare infrastrutture e gestire risorse. Tre pilastri:

1. **Espansione territoriale** — conquistare province.
2. **Logistica** — collegare le province alla Capitale via strade per raccogliere risorse.
3. **Equilibrio interno** — la Popolarità (1–5) che modula produzione e prestigio.

**[PROPOSTA] Anno/turni:** 1 turno = 10 anni (già presente: "1000 AD", +10/turno).
Partita a scadenza (es. 50 turni → anno 1500) con possibili vittorie anticipate (§10).

---

## 2. Struttura del turno

Ogni turno appartiene a un giocatore. In ordine:

### Fase 1 — Produzione & entrate (automatica, a inizio turno)
Eseguita solo per i regni che possiedono almeno una **Capitale** (senza Capitale non si
raccoglie nulla, [REGOLA]).
1. **Ricalcolo Popolarità** (§8).
2. **Rendita truppe** (§5.1): base = ⌊province ÷ 3⌋ + bonus edifici + modificatore Popolarità.
   Le reclute compaiono nella Capitale.
3. **Raccolta risorse** (§4): +1 unità del proprio tipo per ogni provincia **collegata**,
   ± modificatore Popolarità.
4. **Entrate monete** (§7): province collegate × tassa base + rendita Città + effetti Popolarità.
5. **Prestigio**: +1 se Popolarità 5, −1 se Popolarità 1 (§10).

### Fase 2 — Azioni del giocatore (manuali, admin)
In qualsiasi ordine, finché ci sono risorse/monete/soldati:
- **Costruire** strutture/unità (§6) — spende scorte, monete e soldati.
- **Reclutare** Mercenari (restano, ma sono di ventura: §5.3) e Guarnigioni (solo questo turno).
- **Muovere** truppe nella propria rete collegata (§5.2).
- **Attaccare** province adiacenti o raggiungibili via Nave/Vascello (§9).

### Fase 3 — Fine turno
- Guarnigioni e Mercenari **restano**: sono truppe permanenti (§5.3).
- Si passa al giocatore successivo. Completato il giro, avanza il numero di turno globale.

### 2.1 Ordine dei turni e "conquista + avanzata" nello stesso turno

Requisito: un giocatore deve poter **conquistare e proseguire l'invasione nello stesso turno**
(attacchi a catena, reagendo all'esito). Questo richiede di **vedere il risultato** di un
attacco prima di decidere il successivo → è incompatibile con turni **realmente simultanei**
(dove tutti danno gli ordini "alla cieca" e si risolvono insieme).

**Scelta [REGOLA] hotseat: turni SEQUENZIALI.** Un giocatore alla volta gioca il turno
completo; gli attacchi a catena funzionano naturalmente (reagisci a ogni esito). È anche il
modello di Risiko/Civilization. L'ordine si **sorteggia una volta** all'avvio e poi resta **fisso**
per tutta la partita (regola dell'utente: il primo giocatore non ruota fra un round e l'altro).

**Se in futuro si vorrà il multiplayer "tutti insieme":** l'unico modo per conservare la
catena è il modello **a impulsi (WeGo)** — il turno si divide in N impulsi; in ogni impulso
ciascuno dà **un** comando, si risolvono, poi si passa all'impulso successivo potendo reagire.
Una catena di conquiste si sviluppa lungo gli impulsi. Va definita la regola dei **conflitti**
(due che attaccano lo stesso bersaglio nello stesso impulso: difesa piena contro entrambi, o
priorità). È più complesso: consigliato solo dopo che il gioco sequenziale è solido.

### 2.2 Livello asincrono (play-by-email) — infrastruttura **[REGOLA/PROPOSTA]**

Turni **sequenziali ma asincroni**: i giocatori non sono insieme; ognuno gioca nella sua
finestra. Serve:
- **Login per-giocatore (Firebase Auth):** ogni account è legato a un regno. Le regole
  Firestore consentono di scrivere **solo nel proprio turno** e **solo le proprie azioni**
  (oggi `firestore.rules` permette la scrittura al solo admin: va esteso).
- **[REGOLA] Admin onnipotente:** l'admin ha **totale libertà e controllo** — può accedere
  alla **visualizzazione di qualsiasi giocatore** e svolgerne il turno (da solo, o in chiamata
  **insieme** al player), **scavalcando** ordine di turno e timer. È anche il "piano B" quando
  un giocatore resta inattivo troppo a lungo. (Corrisponde all'attuale modalità admin;
  `firestore.rules` deve continuare a dare all'admin scrittura piena su tutto.)
- **Stato "di chi è il turno":** in `games/main` → `turnoDi` (id giocatore) + `scadenza`
  (timestamp). Alla fine del turno si imposta il successivo e la nuova scadenza (+6–8h).
- **Notifica via mail:** GitHub Pages è statico e **non può inviare mail**. Opzioni:
  1. **Firebase Cloud Functions** + estensione "Trigger Email" o servizio SMTP (SendGrid/
     Mailgun): al cambio di `turnoDi`, invia la mail. *Richiede piano Firebase Blaze (a consumo).*
  2. **EmailJS** lato client: la mail parte dal browser di chi **conclude** il turno. Zero
     backend, ma dipende da quel browser ed espone una chiave pubblica. Ripiego semplice.
- **Timer 6–8h (auto-avanzamento):** cosa succede se un giocatore non gioca in tempo?
  - Meccanismo: **Cloud Function schedulata** (cron, piano Blaze) che a scadenza passa il turno;
    oppure **controllo pigro** — quando un qualsiasi utente apre il sito si verifica se la
    scadenza è passata e in tal caso si avanza (senza backend, ma la mail al successivo parte
    solo quando qualcuno visita).
  - **[REGOLA] Effetto del timeout — "turno automatico":**
    - **Produzione automatica** completa (risorse, oro/monete): sempre applicata.
    - **Soldati allocati automaticamente** in modo **difensivo** (mai attacchi automatici,
      convenzione Diplomacy). Politica di default: **come il turno precedente**; oppure la
      macro-scelta fatta via mail (vedi sotto).
    - **Nessuna eliminazione per inattività:** si perde solo restando senza province (§10).
      L'assenza ripetuta = turni automatici difensivi, il regno resta in gioco.

### 2.3 Ordini rapidi via mail (A/B/C) **[REGOLA]**

Nella mail "è il tuo turno" ci sono pulsanti che permettono una **decisione macro con un clic,
senza giocare il turno completo**. Tecnicamente (EmailJS invia solo, non riceve) sono **link**
a una **pagina minima "ordine rapido"**: il clic registra la scelta in Firestore e conferma
("Ordine registrato ✓"), poi il turno automatico la esegue. Opzioni proposte:

- **A — Distribuisci le truppe ai confini:** reclute e ridistribuzione verso le province di
  confine con nemici (difesa perimetrale).
- **B — Rafforza Capitale e Città:** reclute concentrate su Capitale/Città (protezione del
  cuore + guardia cittadina per la Popolarità).
- **C — Entra subito:** link diretto all'app per attacchi/strategie complesse (turno normale).

Se non si clicca nulla e scade il timer → default = **come il turno precedente** (o B se non
c'è storico). *Grazia/AI [PROPOSTA]:* nessun limite di turni saltati (niente boot); si può
valutare in futuro un "autopilota difensivo" più intelligente dopo N assenze.

**Sequenza di sviluppo consigliata:** costruire e validare **prima** tutta la logica di gioco
in locale (admin), **poi** aggiungere questo livello asincrono. Le mail/timer richiedono un
progetto Firebase reale (oggi `firebase-config.js` ha placeholder) ed eventualmente il piano a
consumo.

---

## 3. Modello di stato (schema dati)

Estende lo stato attuale (già: `data-owner` e `data-resource` per provincia, elenco
giocatori, turno, storico). Salvato in localStorage/Firestore e in Save/Load.

### Per giocatore (regno)
```
{
  id, name, color,
  monete: int,                 // tesoro
  puntiPrestigio: int,         // prestigio permanente (§10): obiettivi + Capitali nemiche − alleanze rotte
  tassazione: 'leggera'|'normale'|'dura',
  capitaleProvincia: id|null,  // provincia con la Capitale (chiave per la Popolarità, §8)
  popolarita: 1..5,            // calcolata (§8): totale + i 3 componenti Difesa/Benessere/Tassa
  scorte: { pietra, legno, grano, bestiame, argilla },  // risorse accumulate
  spie: [ { prov, turno } ],   // perlustrazioni in corso (§9.3): dove e da quando.
                               // La scadenza non si salva, si calcola dal turno
  // Migliorie civiche (§6.1): NON stanno sul record del regno ma sul path della
  // Capitale (data-welfare="acquedotto,teatro"): sono opere della città, così
  // spostare la Capitale le annulla e conquistarla le trasferisce (vedi §6.1).
  obiettivi: {                 // obiettivi del ciclo di 10 turni corrente (§10)
    primario:   { descrizione, completato },   // 6 punti
    secondario: { descrizione, completato },   // 2 punti
    terziario:  { descrizione, completato }     // 2 punti
  }
}
```

### Per provincia
```
{
  owner,                       // giocatore o nessuno (neutra)
  risorsa,                     // tipo prodotto (già esistente): pietra|legno|grano|bestiame|argilla|nessuna
  truppe: int,                 // soldati stanziati nella provincia
  edifici: {
    capitale: bool,
    citta: bool,
    fortezza: bool,
    mercato: bool
  }
}
```

### Strade (collegamenti) e navi (scafi)
```
strade: [ [provA, provB], ... ]   // archi non orientati tra province controllate
scafi: [                          // OGNI nave è un oggetto a sé: ha identità e carico
  { id, tipo: 'barca'|'vascello', owner, prov, carico: int, rotta?, pos?: {x,y} },
  ...
]
```
Le navi **non sono archi** e **non si impilano**: ogni scafo è un'entità singola con un suo
carico di uomini, perché quel numero va **mostrato** a chi la vede o la intercetta (§9.2). Due
Navi nella stessa provincia sono due pedine distinte — 16 uomini possono partire come 8+8 su
due scafi diretti a due bersagli diversi. Uno scafo è ancorato a una provincia costiera
(`prov`) e da lì proietta la sua **portata**; un Veliero in rotta lunga sta in mare aperto,
fuori da ogni provincia, e allora porta con sé `pos` e la `rotta` che sta seguendo.

Questo **non** è il modello attuale del codice: oggi le pedine vivono in `data-pieces` come
`"tipo:quantità"` (`barca` e `vascello` hanno `max: 15` in `data/piece_icons.js`) e si
disegnano come un marker unico con un pallino col numero. Gli scafi vanno tirati fuori da lì:
lista propria nello stato, marker propri sulla mappa, uno per scafo, ciascuno con il suo carico.
Una provincia è **collegata** se raggiungibile dalla Capitale (o da una Città) percorrendo
solo **strade** tra province **dello stesso proprietario** (§4). **Le navi non collegano**
(§9.2): oltremare si produce solo dopo aver fondato una Città.

Nota: `truppe` per-provincia è **[PROPOSTA]** (le truppe sono unità che si spostano e
presidiano; la Capitale ne ospita per la "guardia cittadina").

---

## 4. Risorse e raccolta

- **[REGOLA]** Le risorse le producono le province (tipo fisso `risorsa`).
- **[REGOLA]** Si raccolgono solo dalle province **collegate alla Capitale via strade**.
  Senza Capitale, nessuna raccolta.
- **[REGOLA]** La **Città** funge da capitale secondaria: collega localmente le province
  attorno a sé (una provincia collegata a una Città collegata alla rete conta come collegata).
- **[REGOLA]** Produzione: **1 unità/turno** del proprio tipo per provincia collegata (fisso).
  La meccanica dello "sviluppo" del vecchio gioco **non esiste** più.
- **[PROPOSTA]** La diversità di risorse collegate (tipi distinti, max 5) alimenta la
  Popolarità (§8), non moltiplica la resa.

Connettività (algoritmo): grafo dei collegamenti = archi `strade` i cui due estremi
sono province dello **stesso** proprietario; le province nella componente connessa che
contiene una **Capitale o Città** del giocatore sono "collegate".

---

## 5. Truppe

### 5.1 Rendita a inizio turno
`reclute = ⌊(#province controllate) ÷ 3⌋` **[REGOLA]**
`+ 1 per ogni Città` **[REGOLA]**
`+ 1 per ogni Fortezza nella sua provincia, e + 1 in ogni tua provincia che le confina via terra`
**[REGOLA, utente 2026-11-27]** (due Fortezze vicine sommano; prima era +5 nella sola provincia)
`+ modificatore Popolarità` (−2…+2, §8) **[REGOLA]**
`+ eventuali Mercenari e Guarnigioni (permanenti, §5.3) reclutati` **[REGOLA]**
→ Le reclute permanenti compaiono nella **Capitale** **[PROPOSTA]**.

### 5.2 Movimento (fase Sposta) **[REGOLA]**
- **Cicli I–II**: **1 spostamento** per turno, verso una tua provincia confinante (o via nave).
- **Dal ciclo III** (turno 21) si sceglie fra:
  - **Tipo A** — fino a **3 spostamenti**, ognuno verso una provincia **confinante** (o via nave),
    **massimo 5 uomini** ciascuno;
  - **Tipo B** — **1 solo spostamento**, **senza limite di uomini**, che esclude gli A. Vale
    **a catena** verso una tua provincia **non confinante** collegata via terra attraverso il tuo
    territorio, e **[REGOLA, utente 2026-12-31]** anche **fra due province confinanti**: più di
    **5 uomini** verso una tua confinante via terra è un Tipo B, cioè l'unico spostamento del turno
    (fino a 5 resta un Tipo A). Il rinforzo a un **alleato** resta sempre Tipo A, max 5 uomini.
  - **In nave** **[REGOLA, utente 2026-12-23]** verso una propria costa valgono entrambi: fino a 3
    viaggi Tipo A da **5 uomini** (la nave resta all'arrivo, quindi una nave per viaggio), oppure
    **1 traversata Tipo B** con più di 5 uomini, fino al **carico delle navi** dello stesso tipo
    ancorate lì (una Nave 8). Il rinforzo a un alleato resta Tipo A.
- **Cannoni** **[REGOLA, utente 2026-12-14]**: si spostano solo verso una provincia **confinante
  via terra** — con un Tipo A o col Tipo B fra confinanti, che è lo stesso passo — **una volta a
  turno**; mai a catena, col corpo di spedizione o in nave.
- **Truppe a un alleato** **[REGOLA, utente 2026-12-14]** — solo in fase **Sposta** (in fase
  Attacca si attacca e basta, niente "marcia in aiuto"):
  - **rinforzo** a una provincia alleata **confinante** con una tua (o via nave): gli uomini
    diventano suoi ed è uno spostamento di **Tipo A** (fino a 3, max 5 uomini ciascuno);
  - **corpo di spedizione** sul **fronte dell'alleato**: è lo spostamento di **Tipo B**, esclude
    ogni altro spostamento del turno.
- **Banner di conferma**: un Tipo A dice quanti spostamenti restano («Ne hai altri 2»), un Tipo B
  dice «Non hai altri spostamenti».
- **Generale** **[REGOLA, utente 2026-11-27]**: se uno spostamento Tipo A porta con sé il
  Generale della provincia di partenza, **non ha il tetto di 5 uomini** (restano il presidio
  minimo e il carico delle navi). Il Generale può farlo **2 volte di fila** nello stesso turno
  (A→B, poi B→C): ognuna conta fra i 3 spostamenti del turno. Non viaggia a catena (Tipo B), non
  va in rinforzo a un alleato e non entra in una provincia che ha già un Generale.
- **Nave / Veliero**: portata di mare e sbarchi hanno regole proprie — vedi **§9.2**. Nessuna
  nave attraversa un oceano in un turno.

### 5.3 Valori delle unità speciali
- **Generale** = vale 2 soldati **in difesa** della sua provincia **[REGOLA]** (non subisce
  perdite, §9), e conta per la Popolarità se nella Capitale. Si muove con le truppe (§5.2). La **peste non lo colpisce**. Se la sua provincia cade in mano
  nemica, il Generale cade con lei (non passa al vincitore).
- **Mercenario** = 1 soldato **permanente** ma **di ventura** (100 monete) **[REGOLA]**: in
  battaglia vale **come un soldato**, ma l'esito con loro schierati resta incerto (§9.0). Sono
  i **primi a disertare** se la manutenzione delle truppe non è pagata e i **primi a cadere**
  in battaglia, negli attacchi come negli sbarchi.
- **Cavaliere** (dal ciclo II, 50 monete + 1 Bestiame) **[REGOLA, utente 2026-11-27]**: in
  **attacco** vale **1,4** fanti in campo aperto e **0,8** in terreno chiuso; all'assalto delle
  mura **0,75** contro Città/Capitale e **0,65** contro una Fortezza (mura e terreno chiuso
  insieme: vale il peggiore). In **difesa** vale **1**, come un fante.
- **Guarnigione** = 2 soldati di rinforzo **permanenti** (truppe normali) **[REGOLA]**.

#### La ventura **[REGOLA]**
Un mercenario è un soldato come gli altri **dappertutto**: presidio minimo (§5), spostamenti,
costi in soldati delle costruzioni. Si distingue in un punto solo, la **battaglia**.

Ogni provincia porta il conto di quanti dei suoi soldati sono di ventura. Quel numero **segue
gli uomini**:
- **Partenze** (attacco, spostamento, rientro dei superstiti, editto): parte la quota
  **proporzionale**. Non si sceglie chi mandare — potersi tenere i sudditi a casa e spedire
  sempre la ventura vorrebbe dire comprare truppe senza mai pagarne il difetto.
- **Perdite**: cadono **per primi i mercenari**. È il contingente che si sfalda per primo, ed è
  anche il modo in cui la quota si ripulisce da sé: nessun esercito resta inaffidabile per sempre.
- **Conquista**: i contratti non passano di mano. La ventura del vinto muore con lui; nella
  provincia presa resta solo quella arrivata con i vincitori.

L'effetto sul combattimento è nel **§9**.

### 5.4 Terre di nessuno: presidio e razzie **[REGOLA, utente]**
Nessuna provincia neutrale è vuota, e nessuna è un avversario in più: sono un **attrito**.

- **Presidio**: 2 soldati, **+1 ogni 10 turni fino a un massimo di 6**
  (`GameRules.neutralGarrison`, tetto `NEUTRAL_MAX`). Il presidio si
  alza soltanto, e una provincia conquistata esce dal conteggio perché non è più neutrale.
  - **Terre lontane** [REGOLA, utente]: Americhe, Asia (Cina, India, Sud-Est asiatico,
    corridoio mongolo) e Africa sub-sahariana restano a **2** fino al 5º ciclo (turno 50)
    e salgono a **3** dal 6º (turno 51), poi si fermano — così la conquista navale col
    Veliero e la marcia dell'Orda non sono troppo dure. Classificazione geografica
    (`GameRules.isFarProvince`); il core (Europa, Mediterraneo, Nord Africa, Arabia,
    Persia, Rus' occidentale) segue la crescita normale.
  - **Oriente e Africa crescono ogni 10 turni** [REGOLA, utente 2026-12-20]: il calendario
    lento resta solo per le Americhe. Asia e Africa sub-sahariana (`GameRules.farZone` =
    `'oriente'`) stanno a **2** fino al turno 44, poi **3** dal 45, 4 dal 51, 5 dal 61, 6 dal 71.
    Al passaggio, una volta per partita, ogni loro neutrale sotto i 3 uomini sale a **3**
    (rialzo una tantum in `garrisonNeutrals`, guardia `neutrali-oriente-min3` in `eventi.fatti`).
  La crescita è lenta apposta: a un uomo ogni 5 turni le terre di nessuno diventavano
  imprendibili a metà partita, e l'espansione si fermava per aritmetica invece che per guerra.
  **E si ferma** [REGOLA, utente]: dal turno 41 in poi ogni terra di nessuno resta a 6 uomini
  per il resto della partita. Il 6 non è un numero estetico, è il rovescio della regola delle
  razzie qui sotto: 6 uomini ne spendono 5 (§5), e 5 non basta a schiacciare 3-contro-1 due
  difensori. Cioè **una provincia presidiata da 2 uomini non potrà più essere razziata da
  nessuno, mai**: l'attrito delle neutrali ha un tetto conoscibile in anticipo, e nel tardo
  gioco non diventa un secondo fronte.
- **Razzie**: a fine giro una neutrale può marciare contro un vicino, ma **solo** se
  - il vicino è di **fede diversa** (§ religioni: la stessa fede non si tocca), **e**
  - è in **schiacciante inferiorità: 3 attaccanti per ogni difensore**
    (`GameRules.neutralCanRaid`). Il presidio minimo (§5) vale anche per le neutrali, quindi
    il caso limite è **4 soldati neutrali contro 1 difensore**.
  - **Una razzia per regno per giro** [REGOLA, utente]: ogni regno scoperto **viene
    razziato**, ma da **una sola** neutrale per giro (estratta a sorte fra quelle che lo
    minacciano), sulla sua provincia più debole a tiro. Regni diversi vengono razziati tutti
    nello stesso giro; una neutrale marcia una volta sola.
  - **Le terre del Papa non razziano** [REGOLA, utente]: Lazio e Umbria, pur neutrali, non
    marciano mai (`GameRules.isPapalNeutral`).

  Prima bastava 1 soldato in più e le razzie erano continue: una neutrale da 3 uomini
  strappava una provincia difesa da 2, e nessun confine reggeva. Ora la razzia è la punizione
  per una **porta lasciata aperta**, non un secondo fronte.
- **Conquista in superiorità** [REGOLA, utente 2026-12-08]: vinta la razzia i neutrali **non
  si indeboliscono**. La provincia di partenza **resta intatta** e quella presa riceve
  **attaccanti − 1** soldati (4 neutrali contro 1 → partenza 4, presa 3), qualunque siano le
  perdite in battaglia. Respinta la razzia, invece, gli attaccanti partiti cadono davvero.
- Vinta la razzia, la provincia **torna neutrale**; le costruzioni restano e
  cambiano colore, come in ogni conquista. Torna neutrale **anche la sua fede**: prende la
  confessione della neutrale che l'ha razziata e si **libera dal vincolo di conquista**
  (§9), tornando soggetta agli scismi come ogni altra terra di nessuno.
- Il rovescio della regola — quanti uomini bastano perché quel confine sia chiuso — è
  `GameRules.neutralSafeGarrison`, ed è quello che **l'IA usa per difendersi prima** che la
  razzia accada: ci schiera fin lì, e non scende sotto quel pavimento né attaccando né
  spostando.

---

## 6. Costruzioni e unità (costi ed effetti)

Costi **[REGOLA]** (esatti come da regolamento). Effetti dettagliati/piazzamento **[PROPOSTA]**
dove indicato.

| Elemento | Costo | Effetto |
|---|---|---|
| **Strada** | 1 Pietra + 1 soldato | Collega due province controllate adiacenti. |
| **Nave** | 3 Legno + 1 soldato | Solo su provincia **costiera**. Portata di mare **12**, carico **8** soldati (§9.2). |
| **Capitale** | 500 monete (0 soldati) | I regni **non partono** con una Capitale: la prima si costruisce al turno 1. **Conta come una Città a tutti gli effetti** (difesa **+1**, paga le tasse, +1 soldato/turno, hub di collegamento) e in più: obbligatoria per la raccolta, attiva la Popolarità, **1 sola per regno**, dà **1 strada gratuita**. **Spostabile** su una provincia propria per altre **500 monete** (la vecchia sede → Città). Conquistando una Capitale nemica: se non ne hai una è tua; se ne hai già una scegli se promuoverla (la vecchia → Città) o lasciarla Città. |
| **Città** | 3 Pietra + 2 Argilla + 2 Bestiame + 800 monete | Capitale secondaria (collegamento locale). Difesa **+1**. Alla costruzione: **+1 Pietra** (una tantum). Ogni turno: **+1 soldato** e **monete da tassazione** (§7). |
| **Fortezza** | 6 Pietra + 4 Legno + 4 Argilla + 2 Bestiame + 2 Grano + 1500 monete | Struttura **militare a parte**: **non costruibile** dove c'è già una Capitale/Città. Difesa **+2**. Ogni turno: **fino a 5 soldati in tutto**: +1 nella sua provincia e **+1 in fino a 4 tue province confinanti, le più sguarnite** (§5.1). |
| **Veliero** (Vascello) | 10 Legno + 2 Argilla + 4 Bestiame + 4 Grano + 1800 monete | Solo su provincia **costiera**. Portata **170 negli oceani** (Atlantico, Pacifico, Indiano, Etiopico) e **120 nei mari**, carico **15** soldati, navigazione a rotta oltre la portata (§9.2). |
| **Mercato** | 3 soldati + 600 monete | Apre i commerci: scambio con l'estero **2:1** e trattative fra regni. |
| **Generale** | 3 Bestiame + 3 Grano + 1 Argilla + 200 monete | Vale 2 soldati in difesa della sua provincia. Negli spostamenti porta quanti uomini vuoi e può muoversi 2 volte di fila (§5.2). Immune alla peste. |
| **Mercenario** | 100 monete | +1 soldato **permanente**, ma di ventura: in battaglia vale meno di un suddito e rende un numero incerto (§5.3, §9). |
| **Guarnigione** | 1 Bestiame + 1 Grano + 1 Argilla | +2 soldati di rinforzo permanenti (truppe normali). |
| **Spia** | 200 monete | Perlustra per **3 turni** una provincia lontana e le sue limitrofe: se ne vedono i **proprietari**, non le truppe (§9.3). |

**Interpretazioni [PROPOSTA]:**
- Città "+1 Pietra" = **[REGOLA]** bonus **una tantum** alla costruzione (+1 Pietra alle scorte),
  non uno sconto ricorrente.
- Capitale/Città/Fortezza si costruiscono su una **provincia controllata**; Strada/Nave
  collegano **due** province controllate.

### 6.0 Smantellare un edificio **[REGOLA, utente 2027-01-02]**

**Ogni** edificio si può smantellare, e **solo in fase Costruzioni**, nelle proprie province: è
amministrazione, non un atto di guerra. Si recupera **un quarto scarso** del prezzo — mai il
pieno valore, o conquistare (o disfare e rifare) varrebbe più che costruire.

| Edificio | Recuperi |
|---|---|
| **Strada** | +1 uomo |
| **Nave** | +1 uomo, +1 Legno |
| **Mercato** | +2 uomini, +100 monete |
| **Città** | +300 monete, +2 Argille |
| **Fortezza** | +400 monete, +2 Pietre, +1 Legno |
| **Veliero** | +500 monete, +3 Legni |

- Gli **uomini** tornano sulla provincia fino al presidio massimo (§5): quelli che non ci
  stanno si perdono.
- La **Capitale** non si smantella: si **trasloca** (500 monete).
- Serve anche a smettere di pagare la **manutenzione** di ciò che non rende più, a liberarsi
  di un Mercato doppio preso al nemico e a togliere una Fortezza conquistata.
- Una **strada** in meno può staccare una provincia dalla Capitale e fermarne la raccolta (§4).
- Un **Mercato** che sparisce scioglie subito le rotte che vi facevano capolinea.

### 6.1 Migliorie civiche — Salute e Svago **[REGOLA]**

Migliorie **una tantum** (non ripetibili) che alzano il **Benessere** (§8). Ogni categoria ha
**5 migliorie, una per tipo di risorsa**; ognuna completata dà **+1 punto** al suo indice
(max 5). Costo: una sola risorsa, **3 unità sulla Capitale** e **2 su una Città**
(**[REGOLA, utente 2027-01-02]**: l'opera della capitale è la vetrina del regno, in provincia si
fa con meno); nient'altro. La **manutenzione** (1 unità ogni 5 turni) e la **riattivazione** di
una dormiente (1 unità) restano uguali ovunque, e le migliorie **non si smantellano** (§6.0).
Si costruiscono **SULLA
Capitale** — e, dal ciclo V (modello città), su ogni **Città** propria, dalla scheda del polo;
sono opere della città, non del regno: spostare la Capitale le **annulla**
(non è più la stessa città); conquistare una Capitale nemica le **eredita** (restano sulla
provincia, come le altre costruzioni). Vivono in `data-welfare` sulla provincia; le costruisce
`GameActions.buildWelfare`, le conta `popularityFactors` (app.js) leggendo la Capitale.

**Salute e sanità** → indice **Sanità**
| Miglioria | Costo |
|---|---|
| Acquedotto | 3 Pietra |
| Lebbrosario | 3 Legno |
| Ospedale | 3 Argilla |
| Erboristeria | 3 Grano |
| Macelleria | 3 Bestiame |

**Felicità e svago** → indice **Felicità**
| Miglioria | Costo |
|---|---|
| Teatro | 3 Pietra |
| Palchi e arene | 3 Legno |
| Taverna | 3 Argilla |
| Sagra del grano | 3 Grano |
| Fiera del bestiame | 3 Bestiame |

I costi in tabella sono quelli della **Capitale**. Su una **Città** ognuna costa **2 unità**
della stessa risorsa (`GameRules.welfareCost(key, suCitta)`).

**Manutenzione [REGOLA, utente].** Ogni **5 turni globali** (sincronizzati: turni multipli di 5)
ogni miglioria reclama un **contributo di 1 unità** della sua risorsa. È **auto-pagato dal
magazzino** — nessuna micro-gestione: se la risorsa c'è, si scala. Se manca:
- miglioria **attiva → dormiente**: smette di contare per il Benessere (§8) ma **resta in piedi**;
- miglioria **dormiente → crollo**: viene rimossa, e per riaverla si **ricostruisce a prezzo pieno** (3 sulla Capitale, 2 su una Città).

Fra un prelievo e l'altro il giocatore ha i **5 turni** per procurare la risorsa (raccolta o
commercio); una miglioria dormiente si **riattiva** pagando subito 1 unità (dalla sottosezione
Benessere) o in automatico alla manutenzione successiva se la risorsa è tornata. Una miglioria è
**esente** finché non ha compiuto il primo ciclo pieno (turno di costruzione ≤ turno−5): ha
sempre almeno 5 turni prima del primo contributo. Vale per **tutti** (umano e IA, auto-pagato);
l'umano vede l'esito nella **pergamena** a inizio turno. `GameActions.maintainWelfare` in
`beginTurn`; stato per edificio in `data-welfare` come `chiave:turnoCostruzione(:d se dormiente)`.

Effetto pratico: la manutenzione è **banale** per i tipi di risorsa che produci, una **tassa 2:1
via banca** per quelli che non produci — quindi conviene costruire ampio **solo nella propria base
di risorse** (è la stessa logica con cui l'IA sceglie, `welfarePlan` in `bot.js`).

**Perché costruire Sanità: la Peste Nera.** L'indice Sanità non alza solo il Benessere — è
anche l'unica difesa contro l'evento storico della peste (turni 35-40 inclusi, `js/events.js`):
`GameRules.plagueTier` legge le stesse 0-5 migliorie sulla Capitale e decide quanti uomini
cadono ogni decennio e se il raccolto delle province colpite salta il turno dopo. Le
"province più popolose" si contano escludendo Capitale e Città. Nessuno è immune:

| Sanità | Capitale | ogni Città | province più popolose (no Capitale/Città) | raccolto |
|---|---|---|---|---|
| 0 | 3 | 2 | 2 in **tutte** | bloccato |
| 1 | 3 | — | 2 nelle top 3 | bloccato |
| 2 | 2 | 2 | 2 nelle top 3 | bloccato |
| 3 | 1 | 2 | 2 nelle top 3 | libero |
| 4 | 1 | 1 | 1 nelle top 3 | libero |
| 5 | 1 | 1 | 1 nella più popolosa | libero |

**Chi muore di peste [REGOLA, utente 2026-11-27]** (`GameRules.plagueVictims`): la peste colpisce
soldati **a caso** — i mercenari non cadono per primi come in battaglia. I **cavalieri** non vengono
colpiti nelle province dove i fanti sono **almeno il triplo** dei cavalieri (si guarda la provincia
prima del contagio); altrove — fanti meno del triplo, pari o cavalieri in maggioranza — ogni morto
ha il **30%** di probabilità di essere un cavaliere. Il **Generale** non è mai colpito.

**Sanità dopo la peste [REGOLA, utente 2026-12-28]** — dal ciclo V (turno 41; partita online dal turno 48, col preavviso in 📣: `GameRules.healthFrom`), a inizio turno, per **ogni città** (Capitale compresa) secondo la **sua** Sanità attiva (`GameRules.healthTier`, `GameActions.cityHealth`):

| Sanità | Effetto ogni turno |
|---|---|
| 0-1 | si ammalano 2 uomini in tutto nelle province attorno + 1 in città |
| 2 | si ammalano 2 uomini in tutto nelle province attorno |
| 3 | si ammala 1 uomo nelle province attorno |
| 4 | niente |
| 5 | +1 uomo in una provincia attorno a caso, +1 Fedeltà alla città |

«Attorno» = province proprie confinanti via terra. Chi si ammala è perso: si toglie un fante alla volta dalla più popolosa; mai sotto il presidio minimo, mai cavalieri o cannoni. Nessuna grazia per città nuove o conquistate. L'esito va in `welfareAvvisi` (`kind: 'sanita'`). I bot portano a 4 prima la Capitale, poi le altre città con le eccedenze (`cityHealthPlan`).

**Perché costruire Felicità: la Festa (e il suo rovescio, il Malcontento).** Permanente, non
un evento a calendario: `GameRules.joyTier` legge le stesse 0-5 migliorie di Felicità e piega
i costi di costruzione del turno, **dentro il prezzo** (`GameRules.costFor`), non come rimborso
dopo il pagamento — così un acquisto non può mai far crescere il tesoro. Per soglia:

| Migliorie Felicità | Effetto sulle costruzioni del turno |
|---|---|
| **0-1** | **Malcontento**: costano di più — **+100 monete** su quelle in monete, **+1 su una risorsa sorteggiata a turno** per quelle senza monete (es. il turno in cui esce Pietra, una Strada costa 2 Pietre). Non vale finché il regno non ha una Capitale. |
| **2** | Niente. |
| **3** | Sconto di **1 unità** su **1 tipo** di risorsa (sorteggiato a ogni turno). |
| **4** | Sconto di **1 unità** su **2 tipi** di risorsa (sorteggiati). |
| **5** | Come 4, **più −50 monete** sugli acquisti grandi (Città, Fortezza, Mercato, Vascello). |

Lo sconto di risorsa vale solo sui costi che chiedono **in tutto almeno 2 unità di risorse** **[REGOLA, utente 2026-12-02]** — più tipi diversi o più unità dello stesso: Nave 3→2 Legno, Veliero 10→9, Argilla del Generale 1→0, Guarnigione su una riga fino a 0. La Strada (1 Pietra e basta) e il Cavaliere (1 Bestiame) no. Le migliorie §6.1 restano fuori dalla Festa. Lo sconto in monete del tier 5
vale solo sugli acquisti grandi **che le monete le hanno** (la Nave non costa monete, quindi non
ne riceve: uno sconto in monete su un acquisto senza monete sarebbe oro regalato). Le migliorie
§6.1 restano del tutto fuori dalla Festa (né sconto né malus). Sanità e Felicità costano le stesse
5 risorse: è una scelta fra assicurarsi e godersela, non una somma comoda di entrambe.

---

## 7. Economia delle monete

- **[REGOLA] Solo le Città pagano le tasse.** Nient'altro genera monete di rendita (scelta
  voluta per tenere basso il denaro e alto il peso relativo dei costi).
- **Entrate/turno:** `Σ(#Città) × tassa(livello)`, dove la **Capitale conta come Città** (§6).
- **[REGOLA] tassa per Città:** Leggera **50** · Normale **100** · Dura **150**.
- Quindi con la sola Capitale si incassa già 1× la tassa; altre Città moltiplicano le entrate.
- **Uscite:** costi di costruzione/reclutamento (§6).
- **Rotte navali [REGOLA]:** quattro rotte fisse con lotti, ordini, prezzi di domanda e offerta e dazi agli snodi → `docs/regole/MERCATI_COMMERCI.md`.
- **Mercato [REGOLA]:** converte risorse con la banca al rapporto **2:1** (2 di un tipo → 1 a scelta).

---

## 8. Popolarità (1–5)

Attiva quando il regno ha una **Capitale**. La **Capitale è l'elemento chiave** (ma non l'unico)
su cui si misura la popolarità: il sistema tiene **sempre traccia della provincia-capitale** di
ogni giocatore (§3).

**Formula [REGOLA]:** `Popolarità = arrotonda( (Difesa + Benessere + Tassa) / 3 )` (clamp 1–5),
dove ciascun componente ha il proprio calcolo.

Implementata in `src/js/popularity.js` (funzione pura, come `battle.js` per il §9): `app.js`
si limita a **misurare** i fattori sulla mappa e le passa i numeri. Lo stesso modulo risponde
anche alla domanda inversa — `plan()`: quale **tassazione** e quanta **guardia** servono per
arrivare a un dato livello, e quanto costano. È la funzione con cui i regni governati dall'IA
decidono le tasse (`js/bot.js`), e potrà servire a un consiglio in plancia per il giocatore.

**Arrotondamento [REGOLA]:** per **difetto**, salvo quando la parte decimale è **> 0,8**, allora
per eccesso. `arrotonda(x) = (x − floor(x) > 0.8) ? ceil(x) : floor(x)`.
Es.: 2,83 → 3 · 2,5 → 2 · 4,8 → 4 · 3,9 → 4.

### Livello Difesa — `(P_conf + P_guardia) / 2 + generale` **[REGOLA]**
- **P_conf** (province nemiche confinanti con la Capitale, punti su 5): `5 − e`, con `e` = numero
  di province nemiche a contatto (max 5). → 0 nemiche = 5 · 1 = 4 · 2 = 3 · 3 = 2 · 4 = 1 · ≥5 = 0
  **ECCEZIONE — alleati** [REGOLA, utente 2026-12-14]: le province di un regno con cui hai un'**alleanza piena o a tempo** non contano come nemiche (né per la Capitale né per le Città). I patti leggeri (non belligeranza, rinforzi, vista, commercio) non bastano.
  **Nemica = ogni provincia che non è tua, terre di nessuno comprese** [REGOLA, utente]: le
  neutrali sono presidiate (§5.4) e razziano, quindi minacciano come un regno.
- **P_guardia** (guardia cittadina, punti su 5): `min(5, max(0, soldatiCapitale − 5))` — ogni
  soldato oltre i 5 nella Capitale vale 1, fino a 5. → 7 soldati = 2 · 10+ = 5
- **Generale nella Capitale**: `+1` (ce l'hai o non ce l'hai)
- `Difesa = (P_conf + P_guardia) / 2 + (generale ? 1 : 0)` → intervallo **0–6**

### Livello Benessere — `(Risorse + Cibo + Sanità + Felicità) / 4` **[REGOLA]**
- **Risorse** (diversità, su 5): numero di **tipi distinti** di risorsa collegati.
  *Es.: 5 province di solo Bestiame collegate → Risorse = 1 (un solo tipo), ma Cibo = 5.*
- **Cibo** (su 5): province di **Grano/Bestiame** collegate, `min(5, conteggio)`. Si contano le
  **province**, non la raccolta: il ±N di risorse dato dalla Popolarità **non entra** qui
  [REGOLA, utente] — altrimenti il Benessere si nutrirebbe di sé stesso.
- **Sanità** (su 5): numero di **migliorie di salute** completate sulla Capitale (una per tipo
  di risorsa, §6.1).
- **Felicità** (su 5): numero di **migliorie di svago** completate sulla Capitale (una per tipo
  di risorsa, §6.1).
- Sanità e Felicità sono **in gioco** [REGOLA, utente]: partono da **0** e si alzano costruendo
  (§6.1). Non c'è più una baseline neutra — il Benessere parte basso e va costruito; per l'IA
  è una leva in più (`welfarePlan` in `bot.js` spende le eccedenze in migliorie).
- `Benessere = (Risorse + Cibo + Sanità + Felicità) / 4` → intervallo **0–5**

### Livello Tassa **[REGOLA]**
- Leggera → **5** · Normale → **3** · Dura → **1**.
- Trade-off: la tassa **dura** dà più monete (§7, 150) ma popolarità minima; la **leggera** dà
  meno monete (50) ma popolarità massima.

### Grazia dell'insediamento **[REGOLA, utente]**
Bonus **decrescente** alla Popolarità nei primi decenni, ancorato al **turno globale** (l'età
del mondo, non del singolo regno): `grazia(turno) = turno > 5 ? 0 : max(0, 2 − ⌊(turno−1)/3⌋)`
→ **turni 1-3: +2 · 4-5: +1 · 6+: 0** (dura al massimo fino al turno 5). Si somma al livello
(dopo l'arrotondamento, prima del clamp 1–5).
Serve perché, tolta la baseline neutra del Benessere (§6.1), un regno appena nato — senza
strade né migliorie civiche — precipiterebbe a Popolarità 1 (−2 reclute, −2 risorse: raccolto
zero) prima di avere i mezzi per rimediare. La grazia gli dà i decenni per costruirseli, poi
svanisce. Vale per tutti (umano e IA), vive in `popularity.js` (`graceBonus`, passata come
`m.turn`). Costanti `GRACE_START`/`GRACE_EVERY`/`GRACE_LAST`.

### Effetti per livello **[REGOLA]**
| Liv | Soldati/turno | Risorse/turno |
|---|---|---|
| 1 | −2 | −2 |
| 2 | −1 | −1 |
| 3 | 0 | 0 |
| 4 | +1 | +1 |
| 5 | +2 | +2 |

**[PROPOSTA]** "Risorse/turno ±N" = N unità totali aggiunte/tolte alla raccolta del turno
(sui tipi raccolti). Da confermare.

**Nota Prestigio:** la Popolarità **non** dà più prestigio (regola dell'utente). Le fonti di
prestigio sono ora solo tre — obiettivi, Capitale nemica presa (+1), alleanza rotta (−1). Vedi §10.

### Pannello Popolarità (UI) **[REGOLA]**
Nella **scheda personale** del giocatore, a partire dalla **costruzione della Capitale**, compare
un **pannello dedicato** che si **aggiorna automaticamente** ed evolve, mostrando:
- **Popolarità** totale (1–5) e l'effetto corrente (soldati/risorse).
- I tre componenti **Difesa / Benessere / Tassa** con il loro livello e il **dettaglio dei
  sotto-fattori** (province nemiche confinanti con la Capitale, guardia cittadina, generale,
  diversità risorse, cibo collegato, livello di tassazione).
- Il **selettore di Tassazione** (leggera/normale/dura).

---

## 9. Combattimento e conquista **[REGOLA]**

Modello **probabilistico**: il più numeroso è favorito in modo **super-lineare** (l'esponente),
ma il più debole ha una probabilità non nulla **finché ha almeno 2 uomini ogni 3 difensori**. Implementato in `src/js/battle.js`
(funzione pura `resolveBattle(A, D, fort, rng, esponente, mercA, mercD)`, testata).

**Limite di conquista [REGOLA]:** sotto i **2 attaccanti ogni 3 difensori** (in forza effettiva,
mura escluse) la provincia non può cadere: l'attacco viene respinto e fa solo perdite. Chi attacca
in forte inferiorità subisce di norma più morti di quanti ne fa.

**Due attacchi [REGOLA]:** con **più di 10 uomini per parte** la battaglia si divide in due. Il primo
attacco è un esito intermedio — **Vittoria** o **Sconfitta**, secondo chi ha fatto più morti — con
perdite per entrambi e nessuna conquista. Chi attacca può fare altro e, nella stessa fase e dalla
stessa provincia, attaccare di nuovo: questo secondo attacco decide (**Conquistata** o **Sconfitta**).
Sbarchi, spedizioni, editti, crociate e razzie non si fermano: fanno i due attacchi di seguito.

**Bersagli validi:** provincia nemica/neutra **adiacente via terra**, oppure costiera dentro la
**portata di mare** di una propria Nave/Veliero (§9.2) — che a tutti gli effetti la rende limitrofa.

**Valori:**
- `A` = truppe attaccanti **impegnate** (l'attaccante **sceglie quante**), **+2 se le guida il Generale** della provincia
  di partenza **[REGOLA, utente 2026-12-02]** (`genA`): contano come uomini veri ma le perdite cadono sulle truppe.
  Il Generale cade **per ultimo**: muore solo se dell'assalto non resta nessun superstite (rotta totale, sbarco perso);
  vinta la provincia avanza con le truppe, respinto rientra con loro.
- `D` = **tutte** le truppe del difensore (difende sempre con tutto il disponibile), **+2 se nella
  provincia c'è un Generale** **[REGOLA, utente 2026-11-27]**: quei 2 contano come uomini veri
  (probabilità, morti inflitti, limite di conquista) e cade per ultimo — in difesa muore solo se la
  provincia viene presa (`GameRules.generalDefence`, parametro `genD` di `battle.js`).
- `Deff = D + bonus struttura` — bonus: **Città/Capitale +1**, **Fortezza +2** (esclusive → al più
  uno). Le **mura difendono anche a guarnigione vuota** (D=0). Neutra senza truppe né strutture:
  `Deff = 0` → l'attaccante vince.
- `k` = **esponente del terreno** della provincia **attaccata** (vedi sotto).

**Probabilità di vittoria dell'attaccante:** `P_A = A_eff^k / (A_eff^k + Deff_eff^k)`, dove
`A_eff` e `Deff_eff` sono le truppe **efficaci** dopo la ventura (§9.0; senza mercenari valgono
`A` e `Deff` e la formula è quella di sempre).
Esempi (D=5, terreno neutro k=2, nessun mercenario): A5 → 50% · A8 → 72% · A10 → 80%;
**Città (+1)** pareggio a **A6**; **Fortezza (+2)** pareggio a **A7** (A10 → 67%).

### 9.0 Ventura: quanto valgono i mercenari in battaglia **[REGOLA]**

Un mercenario è pagato, non giurato. In media **vale come un suddito** (regola dell'utente
2026-11-27, prima 0,85), ma **quanto valga davvero si sa solo sul campo**: il suo prezzo non è
la forza, è l'incertezza.

| | | |
|---|---|---|
| **valore** | `ρ` medio **1** | un mercenario conta 1 soldato in media |
| **tenuta** | `ρ` scarta di **±0,25** | quanto rende davvero: apre la **banda** |

`ρ = 1 + 0,25·z`, `z ~ U(−1,1)` → resa fra **0,75 e 1,25**. Il tiro è **uno per
schieramento**, non uno per uomo: tiene il contingente o si sfilaccia, non il singolo.

`A_eff = (A − mA) + mA·ρ_A` e altrettanto per il difensore (`mD` sottratti da `Deff`; le mura
non sono uomini di ventura e non ne vengono toccate). Vale **simmetrico anche in difesa**: se
no, comprare ventura per presidiare sarebbe gratis.

Le **perdite** restano sulle truppe reali: la ventura sposta la probabilità, non fa vittime
extra — esattamente come le mura.

**Cosa cambia davvero** (A=12 contro Deff=8, k=2):

| mercenari fra i 12 | P_A media | banda reale |
|---|---|---|
| 0 | 69% | 69% (certa) |
| 6 (metà) | 69% | 63–74% |
| 12 (tutti) | 68% | 56–78% |

La media resta quasi ferma, l'incertezza si apre di 22 punti. Un'armata di ventura non è **più
debole**: è **meno sicura**, ed è esattamente questo che si compra con 100 monete.

**Il pronostico resta onesto.** Con dei mercenari in campo la plancia non può promettere un
numero: mostra la **media** (`RisikoBattle.winForecast`) e dice la **banda**. La stessa
funzione la chiama l'IA — se divergessero, il gioco mentirebbe a uno dei due.

Manopole in `src/js/battle.js`: `MERC_VALUE` (1) e `MERC_SPREAD` (0,25). Sono lì e in
nessun altro posto.

### 9.1 Terreno **[REGOLA]**

Ogni provincia della mappa è **`chiuso`** o **`aperto`** — nessuna terza via. È la geografia, non
stato di partita: sta in `src/data/province_terrain.js` (tutte e 628 le province), le regole in
`src/js/terrain.js`. Non entra negli snapshot, non si dipinge nell'editor, non cambia mai.

Il terreno **non è un bonus difensivo** come le mura (quelle sommano difensori virtuali). È la
misura di **quanto conta il numero**: cambia l'esponente `k`.

| terreno | `k` | cos'è | cosa vuol dire |
|---|---|---|---|
| `aperto` | **2,6** | pianure, steppe, deserti aperti, grandi valli | c'è spazio per schierare tutti: il vantaggio numerico si moltiplica |
| (nessuno) | 2,0 | ripiego se `terrain.js` non c'è | il vecchio quadrato |
| `chiuso` | **1,4** | monti, gole, foreste, paludi, coste a fiordo, isole montuose | fronte stretto: un drappello può reggere a un'armata |

Conta **il terreno della provincia attaccata**: è lì che si combatte.

| A/Deff | `chiuso` | neutro | `aperto` |
|---|---|---|---|
| 1,5× | 64% | 69% | 74% |
| 2× | 73% | 80% | 86% |
| 3× | 82% | 90% | 95% |
| 4× | 87% | 94% | 97% |

Un 3-contro-1 in montagna lascia al difensore quasi il doppio delle possibilità che in pianura.
Attaccare in salita si può — si paga.

**Criterio di assegnazione** (documentato in testa a `province_terrain.js`): `chiuso` dove il
terreno ha storicamente favorito i piccoli reparti (Termopili, Roncisvalle, Teutoburgo, Morgarten,
il Rif, la Sierra Maestra, il Darién); `aperto` dove le armate numerose hanno potuto pesare
(Gaugamela, Canne, i Campi Catalaunici, Mohács, Kursk). Nel dubbio ha vinto il tratto che ha
**deciso le guerre** di quel territorio, non la percentuale di rilievo. Bilancio: 326 `chiuso`,
302 `aperto`.

**Dove si vede:** il pronostico della plancia e il rapporto di battaglia mostrano il terreno
accanto alla percentuale; il bottone **⛰ Terreno** (plancia ed editor) colora la mappa per
terreno — solo pittura, come la vista per fede. I **bot** leggono lo stesso campo dai bersagli di
`attackTargets` e usano la stessa `RisikoBattle.winChance`: non attaccano in montagna credendo di
essere in pianura.

**Attrito (perdite), calcolato sulle TRUPPE REALI (le mura spostano la probabilità, non fanno
vittime extra).** Tutto ruota attorno all'**EQUILIBRIO** `I = 4·P_A·P_D` (0 = esito scontato,
1 = perfetto 50/50): **uno scontro serrato è un bagno di sangue per tutti, uno squilibrato costa
poco a chi vince e polverizza chi perde**. Ogni media porta un tiro casuale `z ~ U(−1,1)` che
**garantisce imprevedibilità sempre**, anche in battaglia squilibrata (sposta l'entità, non il vincitore).
- **[REGOLA] I morti li fa il NEMICO, non la propria taglia** (regola dell'utente: 15-contro-3
  in terreno chiuso costava 5-7 uomini — tre difensori non possono distruggere metà di un
  esercito). La base delle perdite è `min(proprie truppe, forza del nemico × KILL_TERRAIN)`: la
  forza è in uomini (ventura e cavalieri pesati, **mura escluse**) e `KILL_TERRAIN` vale 1,3 in
  terreno **chiuso**, 1 in **aperto** — fra monti e paludi si muore di più, ma tre difensori
  restano tre. In uno scontro alla pari la base è l'esercito intero e nulla cambia.
- **[REGOLA] Perdite del VINCITORE** (`W` = sue truppe): `lossW = WIN_LOSS_MIN + (WIN_LOSS_MAX −
  WIN_LOSS_MIN)·I` → `muF = clamp(lossW·(1 + CASUALTY_SPREAD·z), 0, 0.95)` → `C = min(W−1,
  max(1, round(base·muF)))`, al vincitore resta sempre **≥ 1** e c'è almeno un caduto se
  dall'altra parte qualcuno ha combattuto. **La frazione va dal 60% al 90%** (`WIN_LOSS_MIN`/
  `WIN_LOSS_MAX`; per chi ripiega `ROUT_LOSS_MIN` 50% → `ROUT_LOSS_MAX` 70% — regola
  dell'utente, in due tempi: a 10% e poi a 35% si perdevano pochissime truppe). Ogni difensore
  costa così circa due terzi di uomo in pianura e uno in montagna. 20-contro-13 (I alto)
  dissangua chi vince; 30-contro-10 in pianura costa in media 6,6 uomini; 12-contro-6 4,5 in
  pianura e 6,3 in montagna; 9-contro-3 in montagna 3 (mai la metà dell'armata); 6-contro-2
  in pianura 1-2.
  **L'arrotondamento dei caduti è a sorte** (`roundRand`, per vincitore e respinto): la parte
  decimale è la probabilità di un morto in più, così la media resta quella del conto e i
  piccoli numeri non si schiacciano sempre sullo stesso intero (regola dell'utente).
- **Attaccante vince** → difensore azzerato, entrano `A−C`. **[REGOLA] Le costruzioni NON
  vengono rase**: Capitale/Città/Fortezza/Mercato/navi restano sulla provincia e
  cambiano semplicemente proprietario (e colore). Il **Generale** no: cade con la provincia.
- **[REGOLA] Difensore regge → l'attaccante RIPIEGA, non è più annientato.** In una disfatta
  di **terra** l'attaccante perde una **frazione**, tanto più grande quanto più la battaglia era
  pari, della stessa base del vincitore (non più di quanti il difensore ne possa abbattere):
  `lossL = ROUT_LOSS_MIN + (ROUT_LOSS_MAX − ROUT_LOSS_MIN)·I` → `persi = max(1, round(base·lossL·(1 +
  CASUALTY_SPREAD·z)))`, e i superstiti tornano alla provincia di partenza. Disfatta netta
  (15-contro-3 perso) → **1-2 caduti**; scontro pari perso → un bagno di sangue. Rientrano coi
  mercenari (le perdite colpiscono prima la ventura). Almeno un caduto sempre; la **rotta
  totale** esce solo nella coda alta di `I`, quindi **di rado**. Il difensore tiene `D−C`. Lo **sbarco** (§9.2) resta **totale**:
  chi non conquista la spiaggia è perduto con la nave, senza ritirata.
- **Strade**: una strada appartiene al colore di chi l'ha costruita. La conquista di UNA delle
  due province che collega **non la distrugge**: sparisce solo quando **entrambe** le province
  sono passate a un colore diverso da quello della strada.
- **[REGOLA] La fede segue la spada**: la provincia conquistata **cambia fede** e prende la
  confessione **esatta** del conquistatore, cioè la sua religione di stato (quella della sua
  Capitale: cattolica, ortodossa, sunnita, sciita…). Vale per **ogni** regno, sia contro un altro
  regno sia sulle **terre di nessuno**, e vale per l'attacco via terra, per lo sbarco e per lo
  sbarco d'editto (crociata). Nessuna conversione se il conquistatore non ha Capitale (niente
  religione di stato). Conseguenze: le neutrali convertite
  smettono di razziare un regno della stessa fede (§terre di nessuno), gli obiettivi di prestigio
  per famiglia cambiano conto, e perdere la Capitale può ridipingere la fede di tutto l'impero
  alla conquista successiva.
- **[REGOLA] La conquista FISSA la fede**: una provincia presa tiene la fede del regno che l'ha
  conquistata anche attraverso gli **scismi** futuri — la Riforma o il Grande Scisma non la
  ridipingono più. Il vincolo si mette a **ogni** conquista (pure quando la fede non cambia perché
  già dello stesso credo) e sopravvive al salvataggio; cade solo se un altro regno riconquista la
  provincia, che allora prende la fede del nuovo padrone. Serve a non veder cambiare colore a una
  provincia appena presa solo perché ricade nel rettangolo geografico di uno scisma.
- **[REGOLA] …ma il vincolo lega alla CORONA, non a un istante**. È la stessa regola letta fino
  in fondo, ed è dove si perdeva:
  - una provincia vincolata segue la fede di stato **corrente** del suo regno, anche se quella
    cambia dopo (scisma sulla Capitale, trasloco del seggio, promozione di una Capitale presa):
    il riallineamento è **immediato** quando il seggio si muove o si costruisce, e comunque a
    ogni giro completo;
  - il vincolo **non protegge la Capitale**: uno scisma raggiunge il seggio anche quando siede
    su una provincia conquistata (presa a un nemico, o Città di conquista su cui si è
    traslocato). Senza questa eccezione quel regno — e con lui tutto il suo impero, che lo
    segue — restava fuori da ogni scisma per il resto della partita;
  - il vincolo **si scioglie** appena la provincia smette di avere un padrone: razziata da una
    terra di nessuno, restituita per editto, o rifondata da un regno che nasce (§eventi). Una
    neutrale non è agganciata a nessuna corona, quindi torna soggetta agli scismi;
  - un **passaggio di mano per editto** (provincia assegnata o consegnata) converte e vincola
    come una conquista: non esiste una porta di servizio da cui una provincia cambia padrone
    senza cambiare fede;
  - una **partita nuova riparte dalle confessioni del Mille**: gli scismi stanno sul calendario,
    quindi il turno 1 non può ereditare la Riforma della partita precedente.
- **[REGOLA] Poche confessioni definitive** (leggibilità): cattolici, protestanti, ortodossi;
  sunniti, sciiti; induisti, buddhisti; animisti e pagani nelle terre remote; culti nativi nelle
  Americhe. I sotto-scismi storici (anglicani, calvinisti, vecchi credenti, wahhabiti) sono stati
  accorpati e la Riforma produce **solo** i protestanti; le fedi senza province in gioco (ebrei,
  shintoisti) sono state ritirate. Un dato d'archivio che le nomina si legge come la fede in cui
  sono confluite (Religions.LEGACY).

### 9.2 Mare: portata, carico, sbarco **[REGOLA]**

**La portata si misura sull'acqua, non in linea d'aria.** Il raggio si propaga per rotta di
mare: gira attorno alle penisole, passa per gli stretti, si ferma sulle coste. Un cerchio
geometrico non funziona e non è un dettaglio — misurato su questa mappa, dalla Normandia il
**Languedoc** (costa mediterranea, oltre tutta la Francia) dista **16,4** unità in linea d'aria
e le **Asturie 21,8**: un cerchio abbastanza largo da mostrare la Spagna del nord farebbe
attaccare Montpellier a una nave ferma nella Manica.

Unità di misura: la mappa è **1200×575**, 1 unità ≈ **33 km**. Riferimento comodo:
**Barcellona–Gerusalemme per mare = 111 unità**.

| | portata | carico | dove |
|---|---|---|---|
| **Nave** | **12** | **8** soldati | solo provincia costiera |
| **Veliero** | **170** oceani · **120** mari | **15** soldati | solo provincia costiera |

**Oceani e mari [REGOLA, utente 2026-11-27].** Sono **oceani** l'Atlantico (Mare del Nord
compreso), il Pacifico, l'Indiano e l'Etiopico; sono **mari** i bacini chiusi di
`INNER_SEAS` in `js/sea-routes.js` — Mediterraneo e Mar Nero, Baltico, Mar Arabico con Mar Rosso
e Golfo Persico, Caspio. Il Veliero fa **170** in oceano e **120** nei mari: ogni tratto di mare
gli costa 170/120 della portata, quindi una rotta mista paga ciascun tratto per quel che è. La
Nave va al contrario (12 in oceano, 18 nei mari): è nata per le acque chiuse.

**Tutto ciò che sta dentro la portata è provincia limitrofa a tutti gli effetti**: si vede sulla
mappa e si attacca subito, senza passaggi intermedi né turni di avvicinamento. Oltre la portata
c'è il buio.

Quanto apre una portata (province raggiungibili, **misurate** sulla mappa vera il 2026-11-27,
con la regola oceani/mari):

| nave ancorata a | Nave (12) | Veliero (170/120) |
|---|---|---|
| Catalogna (Barcellona) | 10 | 105 |
| Sicilia | 14 | 91 |
| Normandia | 8 | 85 |

Esempi di Nave (12), come li calcola `js/sea-routes.js`: Normandia → West Country, Home
Counties, East Anglia, Fiandre, **Olanda**; Sicilia → Calabria, Tunisia, Campania, Puglia,
Sardegna, Abruzzo, Lazio. È la traversata di uno stretto o di un mare breve, mai un mare intero.

**Rotte lunghe (solo Veliero).** Oltre la portata il giocatore indica una **rotta** — uno degli 8
punti cardinali — e ogni turno il veliero avanza di una portata piena, scoprendo quel che gli
entra nel raggio; può fermarsi appena avvista una terra nuova. Turni di navigazione da
Barcellona, **misurati prima della regola oceani/mari** (nei mari ora si va più corti: in un
turno da Barcellona non si arriva più a Gerusalemme né all'Islanda — da rimisurare):

| turni | mete |
|---|---|
| **1** | tutto il Mediterraneo (Gerusalemme compresa), Senegal, Guinea, Sierra Leone, Islanda |
| **2** | Groenlandia, Terranova, Brasile, Virginia, **Cuba**, Florida, **Capo di Buona Speranza**, Yucatan |
| **3** | Messico, Veracruz, Zanzibar, Somalia |
| **4** | Yemen, Oman, **India**, **Sumatra, Malacca, Giava** |

**Panama e Suez non esistono** (istmo di Panama chiuso dal 2027-01-02: dai Caraibi non si vede il Pacifico): per l'Asia si passa dal Capo. Verificato sulla mappa — Barcellona→Yemen
misura 560 unità (giro dell'Africa), non 230 (Mar Rosso).

**Il pedaggio del mare (naufragi e morìa).** Una rotta lunga non è gratis: più a lungo una
spedizione resta al largo, più il mare la logora. A **ogni** turno di navigazione si tira il
rischio, e cresce col numero di turni passati in mare aperto — piccolo all'inizio, poi via via
più duro:

| turni in mare | esito |
|---|---|
| **1** | 15% di perdere il 10% della ciurma |
| **2** | 30% di perdere il 10%, 15% di perdere il 20% |
| **3** | 45% il 10%, 30% il 20%, 15% il 30% |
| **…** | ogni turno aggiunge una fascia e alza le probabilità; a **7** la perdita è certa |

Le perdite colpiscono i **mercenari per primi** (§5.3). Se il mare si prende tutta la ciurma è il
**naufragio**: nave e uomini spariscono. Non c'è ritorno da una spedizione — o si approda, o si
paga il mare — e questo è il freno che impedisce di tenere un Veliero a vagare in eterno.

**Lo sbarco è la nave stessa.** Attaccare via mare significa **approdare**: la nave lascia la sua
provincia, si porta dietro il carico e combatte nella provincia bersaglio, col terreno di
quella provincia (§9.1).
- **Vinta** → nave e superstiti occupano la provincia presa. La nave è ora ancorata lì e la
  portata successiva si misura da quella costa: **la flotta avanza con la conquista**.
  **Lo sbarco è totale**: chi scende resta a terra, non esiste la ripartizione fra chi
  occupa e chi rientra che invece si fa dopo una conquista via terra. Per riportare
  indietro degli uomini c'è lo **spostamento di fine turno**, con la nave come mezzo di
  trasporto — una scelta successiva e visibile, non un ripensamento dentro l'assalto.
- **Persa** → l'attaccante perde tutte le truppe impegnate **e la nave, che passa al difensore**.

Sbarco solo su provincia **costiera**. Il carico è il tetto **per scafo**: un'invasione vera si
programma con più navi (3 Navi = 6 Legno + 6 soldati = **24 uomini a turno** oltre la Manica).

**Ogni scafo è una pedina a sé** (§3): non si impilano e non si contano come i soldati. Ognuno
imbarca il suo carico e lo **mostra** — 16 uomini si dividono in 8+8 su due Navi che possono
partire per due bersagli diversi, e chi le avvista sa quanti uomini portano. È anche la ragione
per cui il carico dev'essere un dato dello scafo e non della provincia: serve a chi guarda, non
solo a chi muove.

**Le navi seguono la provincia.** Chi conquista una provincia eredita le navi che vi sono
ancorate, Veliero compreso: è lo stesso principio delle costruzioni (§9 — non si rade nulla,
cambia il colore).

**Le navi non collegano** (§4). Uno scafo porta uomini, non rifornimenti: una conquista
d'oltremare **non è collegata** alla Capitale e quindi **non produce nulla** finché non vi si
costruisce una **Città**, che da lì fa da capitale secondaria per tutto quel che le sta attorno.
Prendere una costa è a buon mercato; farla rendere è l'investimento vero. Il Veliero da 4000
monete ti **apre** un continente, la Città da 1000 te lo fa diventare impero.

**Aperto, da definire:** lo **scontro navale in mare aperto** — due velieri che si incontrano
durante una rotta lunga si combattono. Rimandato di proposito: nel calendario compresso i
velieri sono roba del 1500, cioè a molti turni dall'inizio, e tutto il resto funziona senza.

---

### 9.3 Spie: guardare lontano senza andarci **[REGOLA]**

Fino a qui il mondo si scopre in due modi soltanto, e tutti e due **costano territorio**: si
vede quel che confina con le proprie province e quel che raggiungono le proprie navi (§9.2).
Chi non ha coste e non ha ancora conquistato niente gioca a occhi chiusi su tutto il resto
della mappa. La **spia** è la terza strada, e l'unica che si compra con l'oro.

| | valore |
|---|---|
| **Costo** | **200 monete** |
| **Durata** | **3 turni** (quello dell'invio e i due successivi) |
| **Quante insieme** | **3** per regno |
| **Quanto lontano** | fino a **5 confini** di distanza dal proprio territorio |
| **Che cosa vede** | la provincia e le sue **limitrofe**: di chi sono, non quante truppe hanno |
| **Quando si manda** | fase **costruisci** del proprio turno |

**Vede le bandiere, non le guarnigioni.** È esattamente la **nebbia leggera** del §9.2, quella
che dà una nave: la provincia prende il colore del suo proprietario (o resta neutra), se ne
vedono le **risorse**, e le sue pedine restano nascoste. Una spia riconosce di chi è un
castello e che cosa produce quella terra, non conta gli uomini che ci stanno dentro — e questo
tiene la spia dall'essere una scorciatoia all'attacco: dice **dove** guardare e **cosa c'è da
prendere**, non **quanto** è difeso.

**Una spia non si vede, e non si scopre. [REGOLA]** Chi la subisce non sa di averla: non c'è
segno sulla mappa, non c'è avviso, non c'è controspionaggio. Il segno violetto sulla provincia
perlustrata lo vede **soltanto il regno che ha pagato la spia** — nella vista generale (🌍) non
compare per nessuno. Quindi non esiste il gesto "caccia la spia": l'unica difesa è che dura
tre turni e poi rientra da sé. È voluto — una perlustrazione che si può scoprire diventerebbe
una seconda guerra, con una sua economia e i suoi turni, e questo gioco non la vuole.

**Si manda solo dove non si vede già.** Non è una restrizione di comodo: 200 monete per
guardare la provincia che confina con la propria sarebbero monete buttate, e il gioco non deve
permettere di buttarle per distrazione. Il vincolo vale anche verso il mare — se lì arriva già
un Veliero, quella provincia non è una meta.

**La distanza si conta in province, non in unità di mappa**: 5 confini percorsi via terra,
attraversando le terre di chiunque (una spia passa, è il suo mestiere). È l'unica misura che il
giocatore può verificare guardando la carta invece di doverla prendere per buona. Un regno
interamente insulare non ha mete via terra: per lui il mondo si apre con le navi, non con le
spie.

**Vedere "cosa succede" viene da sé.** Il registro delle mosse dell'IA e la scena della
battaglia mostrano solo ciò che tocca una provincia **visibile**: con una spia in campo, le
conquiste e gli scontri di quella zona lontana cominciano ad apparire nel registro. Non serve
un rapporto a parte — è il racconto normale della partita che si allarga fin dove arriva
l'occhio comprato.

**Non è una pedina.** Non sta sulla mappa, non presidia, non si sposta, non si può catturare:
è una spesa che apre una finestra e la richiude da sé dopo tre decenni. Sulla mappa il suo
padrone vede soltanto **dove** sta guardando (il contorno della provincia perlustrata).

---

## 10. Prestigio — vittoria, cicli e obiettivi **[REGOLA]**

Il **Prestigio** è uno degli obiettivi principali (con la conquista territoriale e l'eliminazione
degli avversari): misura il successo politico, economico e strategico del regno.

- **Nessuna scadenza fissa a turni.** La partita si chiude quando lo si **decide**.
- **Sconfitta:** un giocatore è eliminato quando **perde tutte le province**.
- **Vittoria:** vince chi ha **più Punti Prestigio** al momento in cui si decide di terminare la
  partita. (Restare l'**unico regno** in gioco è comunque una vittoria immediata.)
- **Il Prestigio è un solo contatore permanente** (`player.puntiPrestigio`): non si azzera a
  fine ciclo e non c'è più conversione in "Punti d'Oro" (regola dell'utente, 2026-09-21).

### Fonti di prestigio (regola dell'utente)
- **Obiettivi del ciclo** — Primario 5, Secondario 3, Terziario 2 (max 10 per ciclo). Rimangono
  il canale principale: guidano il **binario storico** di ogni regno (vedi cicli qui sotto).
- **Conquista di una Capitale nemica: +2 Prestigio**, **di una Città nemica: +1** **[REGOLA, utente 2026-12-02]**, a prescindere dagli obiettivi. Vale sia
  che venga *adottata* (prima Capitale del vincitore) sia che venga *declassata* a Città (chi
  ne aveva già una). In più il conquistatore incassa **tutto il tesoro** del vinto: monete e
  scorte (2026-11-29).
- **Eliminazione:** il regno rimasto senza province esce dal gioco (tolto dal giro dei turni).
- **Rottura di un'ALLEANZA: −1 Prestigio.** Solo alleanza (piena o a tempo); i patti leggeri
  — non belligeranza, invio di rinforzi, condivisione della vista — si sciolgono **gratis**.

**Popolarità e Punto d'Oro rimossi (2026-09-21):** la Popolarità non produce più prestigio
(né bonus né malus). Il vecchio sistema a ciclo di 10 punti convertiti in "Punto Prestigio
d'Oro" è stato tolto: il contatore è unico e permanente.

- **Perdere la propria Capitale: −1 Prestigio** **[REGOLA, utente 2026-12-02]** (conquista o razzia,
  `PRESTIGE_CAPITAL_LOST`). Il seggio passa **subito e gratis** alla propria **Città con più uomini**
  (`succeedCapital` in `game-actions.js`; migliorie civiche perse, anche quelle della Città erede); senza Città si resta senza Capitale. *(Le Città non danno prestigio di conquista, salvo decisione futura.)*

### Cicli di 10 turni
Gli **obiettivi** si assegnano a cicli di 10 turni. All'inizio di ogni ciclo, ogni regno riceve
una serie di obiettivi da completare entro i 10 turni successivi, **bilanciati** in base allo
stato della partita e **ispirati al contesto storico** del regno rappresentato. Il prestigio
guadagnato con un obiettivo si versa nel contatore permanente e non si perde a fine ciclo.

### La LEVA: un obiettivo compiuto vale UOMINI **[REGOLA]**
Il prestigio è una promessa lontana — si incassa a fine partita — e da solo non basta a far
inseguire gli obiettivi. Perciò ogni obiettivo compiuto paga **subito**, in soldati: **tanti
uomini quanti erano i suoi punti** (Primario 5 · Secondario 3 · Terziario 2, quindi al massimo
**10 per ciclo**), che entrano nelle **reclute libere** e si schierano dove si vuole **a partire
dal primo turno del ciclo successivo**.

È di proposito un **handicap**, come il punteggio: dieci uomini sono mezzo ciclo di reclutamento
per un regno da sei province e un'inezia per chi ne ha trenta. Vale per tutti, giocatori e IA.

### Prossimo passo
Progettare **esempi concreti di obiettivi** (per civiltà/situazione di gioco): è lì che si gioca
il vero bilanciamento. → *in discussione.*

---

## 11. Valori iniziali **[REGOLA]**

- Province iniziali: assegnate dall'admin (come oggi).
- Tesoro iniziale: **1000 monete**.
- Soldati iniziali: **5 per provincia** posseduta all'inizio.
- Scorte risorse iniziali: **0** (vanno raccolte costruendo Capitale + strade).
- Tassazione iniziale: **normale**. Popolarità iniziale: calcolata (tipicamente 3).

---

## 12. UI (hotseat)

- **Cruscotto regno** (per il giocatore di turno): monete, scorte (5 risorse), prestigio,
  Popolarità (1–5 con effetto), selettore Tassazione, #province.
- **Pannello provincia** (al click): proprietario, risorsa, truppe, edifici, stato "collegata".
  Pulsanti azione per il giocatore di turno: Costruisci ▸ (Strada/Capitale/Città/Fortezza/
  Mercato/Vascello) · Recluta ▸ (Mercenario/Guarnigione/Generale) · Muovi · Attacca.
- **Mappa**: badge numerico truppe e icone edifici sugli angoli della provincia (l'icona
  risorsa è già presente).
- **Fine turno**: esegue la Fase 1 del giocatore successivo e mostra un riepilogo (rendite,
  raccolte, variazioni Popolarità/Prestigio).

---

## 13. Roadmap di implementazione

1. **Fondamenta**: schema di stato (§3), cruscotto regno, persistenza; rendita truppe base.
2. **Costruzioni**: piazzamento + scalata costi (§6), a partire da Capitale e Strada.
3. **Logistica & raccolta**: connettività (§4) e Fase 1 automatica (raccolta + monete).
4. **Popolarità** (§8) e Tassazione (§7) con effetti.
5. **Movimento** (§5.2) e **Combattimento/Conquista** (§9).
6. **Prestigio/Vittoria** (§10), riepiloghi di fine turno, rifiniture UI.

---

## 14. Stato delle decisioni

**Confermate [REGOLA]:**
- Combattimento **probabilistico** `P_A = A^k/(A^k+Deff^k)`, `k` dal terreno, con attrito anti-valanga (§9,
  `battle.js`), bonus difensivi **Città/Capitale +1, Fortezza +2** (in `Deff = D + bonus`).
- **Mercenari permanenti ma di ventura** (100 monete): valgono 1 soldato in media, con uno
  scarto di ±0,25 tirato a ogni battaglia (§9.0). Si tracciano per provincia, partono in quota
  proporzionale e cadono per primi (§5.3).
- Vittoria: **soglia di prestigio** (proposta 30) **oppure** eliminazione degli altri; si
  **perde** restando senza province. Nessuna scadenza a turni.
- Tassazione: **solo le Città**, 50/100/150 (leggera/normale/dura).
- Valori iniziali: **1000 monete**, **5 soldati/provincia**, **0 scorte**.
- Città: **+1 Pietra una tantum** alla costruzione, poi +1 soldato + monete-tasse/turno.
- Risorse: **1/turno per provincia collegata** (niente sviluppo).
- **Popolarità** (§8): formula `(Difesa+Benessere+Tassa)/3`, i tre indici coi loro calcoli,
  migliorie civiche (§6.1), arrotondamento (>0,8), pannello dedicato.
- **Prestigio** (§10): un solo contatore permanente `puntiPrestigio`. Fonti: obiettivi del ciclo
  (5/3/2), conquista di una Capitale nemica (+1), rottura di un'alleanza (−1, solo alleanza).
  **Vittoria = più prestigio** quando si decide di finire (o ultimo regno in gioco); niente
  malus per la Capitale persa e la Popolarità non produce più prestigio.

**Ancora aperte:**
- **Obiettivi di ciclo**: progettare esempi concreti (per civiltà/situazione) — *prossima discussione*.
