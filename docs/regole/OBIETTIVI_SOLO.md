# Obiettivi generati del single player — la traccia (BOZZA da discutere)

Stato: **bozza 2026-12-09**, da rivedere con l'utente prima di scrivere codice.
Vale solo per il single player (`SoloMode`). La partita online continua coi binari
storici di `docs/BINARI_STORICI.md`, scritti ciclo per ciclo.

## La difficoltà segue i risultati (2027-01-02, in vigore)

Recensione dell'utente: dal ciclo II gli obiettivi erano banali anche dopo un 10/10. Ora dal **ciclo II** contano i punti del ciclo prima (`gradoDi` in `objectives-solo.js`; i punti arrivano da `closeCycle`):

| punti ciclo prima | grado | Primario | Secondario | Terziario |
|---|---|---|---|---|
| 0-4 | 0 | presidi da almeno 2 leve | passo minimo | passo minimo |
| 5-7 | 1 | 3,5 leve + **crescita** | +1 | passo minimo |
| 8-9 | 2 | 5 leve + crescita | +2 | un po' di più |
| 10 | 3 | 6 leve + crescita | +3, e **due richieste insieme** (solo Difficile) | un po' di più |

- **Leva** = reclute per turno stimate. Un obiettivo «N uomini in N province» deve costare quel numero di leve intere, con un tetto di 20 uomini per provincia.
- **Crescita**: se il Primario non chiede già abbastanza conquiste, si aggiunge «…e porta il regno a N province». Il passo segue le province prese nel ciclo prima, fra 3 e 10.
- Il Terziario resta il più facile. Al livello Normale il grado si ferma a 2.
- Le mire obbligatorie degli eventi restano, con la soglia alzata.

## Perché

1. **Segretezza**: chi gioca da solo non deve imparare gli obiettivi della partita online.
2. **Rigiocabilità**: due partite con lo stesso regno non devono avere gli stessi obiettivi.
3. **Verosimiglianza**: gli obiettivi restano quelli che quel regno, in quel secolo,
   avrebbe potuto davvero inseguire.
4. **Equilibrio**: obiettivi di fatica simile fra regni (serve anche a un futuro multiplayer).

## Il principio: tre domande, tre autori

| domanda | chi risponde | dove |
|---|---|---|
| **cosa** può volere un regno in un secolo | la storia (scritto a mano, una volta sola) | il **mazzo** del regno |
| **quale** voce del mazzo tocca in questa partita | il caso, con regole | il generatore |
| **quanto** chiedere (soglie) | lo stato vero della partita | il calibratore che esiste già (`soglia`, `calibra`) |

È lo stesso patto dei binari ("qui si dice *cosa*, il generatore decide *quanto*"),
con un passo in più: **il cosa non è uno solo, è un mazzo di alternative storiche.**

## La struttura

### I tre gradini (decisi dall'utente, 2026-12-09)

| gradino | natura | esempi |
|---|---|---|
| **Primario (5p)** | **la spada**: conquiste, espansione, difesa di un confine con N uomini, **lotte di fede** (strappare N province a regni di un'altra fede) | prendi la Bulgaria; tieni il confine anatolico con 5 uomini; strappa 3 province all'Islam |
| **Secondario (3p)** | **il governo**: traguardi che chiedono più passi messi insieme | Sicurezza, Benessere, Popolarità a N; N strade; N tipi di risorse collegati; N uomini in N province; scorte |
| **Terziario (2p)** | **una spesa**: costo alto ma alla portata di tutti, compibile in un turno solo (anche l'ultimo del ciclo) | costruisci un Mercato; una miglioria; una barca; un tesoro in cassa |

### 1. Il mazzo delle mire (solo il Primario)

Per ogni regno e per ogni secolo (1000–1799, 8 secoli) si scrivono **4 mire**
alternative, **tutte di spada o di fede**, tutte storicamente fondate: un fatto vero,
un'ambizione vera o una **storia possibile vicina**.

Regole del mazzo:
- **Orizzonte geografico per secolo**: ogni regno ha, per secolo, l'elenco delle
  regioni (SET di `objectives.js`) dove può guardare. Una mira non esce mai
  dall'orizzonte del suo secolo (la Francia del 1000 non guarda il Baltico).
- **Varietà dentro la spada**: in ogni mazzo almeno una mira di **difesa** (tenere
  un confine con N uomini) accanto a quelle di conquista, così anche un regno sotto
  pressione ha un Primario giocabile. Le **lotte di fede** si scrivono dove la storia
  le ha avute (Reconquista, crociate, Bisanzio contro l'Islam, Polonia contro i pagani).
- **Ganci con gli eventi**: la mira legata a un evento (Crociata, Reconquista,
  Mongoli…) è **obbligatoria** nel ciclo in cui l'evento cade, nella data mobile della
  partita; il mazzo si pesca negli altri cicli.
- **Scala dell'ambizione**: si rispetta la tabella di `BINARI_STORICI.md` (cicli I–II
  la propria terra, III–IV la regione vicina, V un teatro intero, VII–VIII cose da impero).

### 2. Secondario e Terziario: generati man mano, dallo stato del regno

Secondario e Terziario **non si scrivono in anticipo** (correzione dell'utente, 2026-12-09):
dal ciclo III in poi dipendono troppo da quel che il regno ha fatto prima. «Fonda una Città»
al ciclo VI è un regalo, perché a quel punto monete e risorse ci sono. Si generano a ogni
cambio ciclo, sui **bisogni veri** e sullo **stato vero** del regno. Il secolo dà solo il
**titolo** (il Domesday Book per le strade inglesi, la Mesta per il bestiame castigliano):
la meccanica è comune, il colore no.

### 2-bis. I due tempi della partita

| cicli | Primario | Secondario e Terziario |
|---|---|---|
| **I–II** | dal mazzo, soglie scritte a mano (la partenza è nota) | scritti a mano anche loro, verificati sui numeri di partenza |
| **III–VIII** | dal mazzo: la **traccia storica** dice *cosa*; *quanto* lo decide lo stato del regno (uomini da tenere, province da prendere, a seconda di dove è arrivato) | **generati** dallo stato, col passo minimo qui sotto |

### 2-ter. Il passo minimo (nessun regalo)

Un obiettivo non vale se lo stato del regno lo rende banale. «Collega 2 risorse» per i Mori
è un regalo: la Capitale sulla Pietra, una strada verso il Grano al turno dopo, fatto.

- **Secondario**: dallo stato di inizio ciclo deve chiedere almeno **3 turni di lavoro** e
  **almeno due cose diverse** (una conquista e una strada; una miglioria e un turno di tasse
  leggere; uomini spostati e una provincia nuova). Se basta una mossa, la soglia sale.
- **Terziario**: una spesa pari a **4–7 turni delle entrate attuali** del regno, non un
  oggetto fisso. Al ciclo I è un Mercato; al ciclo VI, con entrate cinque volte più alte, è
  una Fortezza o due Città insieme.
- **Mai già compiuto**: un obiettivo che a inizio ciclo è già vero, o lo diventa con la sola
  produzione del turno, si scarta (è la regola del ratchet dei binari).
- **Relativo, non assoluto**: dal ciclo III le richieste si contano a partire da quel che il
  regno ha («porta le Città da 3 a 5», «collega altri 2 tipi»), non da zero.

### 3. L'estrazione

- Ogni partita ha un **seme**: le estrazioni sono casuali ma riproducibili (utile
  per i test e per una futura "sfida della settimana").
- **Mai la stessa mira due cicli di fila.** Una mira fallita può tornare più avanti,
  a intensità minore.
- Il capitolo segue `player.capitolo` come nei binari: chi resta indietro pesca dal
  mazzo del secolo in cui *è* arrivato, non da quello del calendario.

## L'equilibrio: la "fatica" di un obiettivo

Ogni obiettivo candidato riceve dal generatore una stima di **fatica**, misurata in
**turni di entrate del regno** che servono a compierlo:

| natura | come si stima la fatica |
|---|---|
| conquista | uomini che servono (difensori stimati × 1,5, terreno, mura) ÷ reclute per turno, + turni di marcia |
| guarnigione / difesa | uomini da tenere fermi ÷ reclute per turno |
| costruzione | costo in monete e risorse ÷ entrate per turno — **ma vedi "La fattibilità delle costruzioni": conta la risorsa più lenta, non la media** |
| economia (scorte, oro) | quantità ÷ produzione per turno |
| governo (Popolarità, politica) | gradini da salire × costo tipico di un gradino |

**Fasce di fatica per gradino**, in turni (un ciclo = 10 turni), da tarare:

| gradino | fascia |
|---|---|
| Primario (5p) | 5–7 turni |
| Secondario (3p) | 3–4 turni, almeno 3, e almeno due azioni diverse |
| Terziario (2p) | una spesa pari a 4–7 turni delle entrate **attuali**, che si compie in un turno solo |

Il generatore, per ogni gradino, estrae più candidati, regola la soglia di ognuno
dentro la fascia, e tiene il primo candidato che ci sta. Se nessuno ci sta (il regno
è a pezzi, o fortissimo), si allarga la fascia e lo si scrive nel registro.

**Verifica**: simulazioni senza giocatore (il banco di prova c'è già), 13 regni × N
partite. Obiettivo: per ogni gradino, **tasso di completamento simile fra regni**
(scarto massimo da decidere, proposta ±10 punti percentuali). Un regno che sfora si
ritocca nel mazzo, non nel codice.

## La fattibilità delle costruzioni (correzione dell'utente, 2026-12-09)

"3 navi in porto + un Mercato vuol dire 9 legno e un sacco di soldi già nel primo ciclo:
vuol dire collegare subito il legno e non usarlo mai per nient'altro." Giusto, e i numeri
veri lo confermano.

### Cosa ha davvero un regno a fine ciclo I

Dalla partita online al turno 11 (dieci umani, copia `_live-copy.json`):

| | minimo | massimo | nota |
|---|---|---|---|
| province | 7 | 14 | |
| uomini | 17 | 38 | |
| monete in cassa | 100 | 1.000 | si parte con 1.000, la Capitale ne costa 500, le tasse ne danno 100 a turno |
| strade | 0 | 7 | |
| province con risorsa | 2 | 7 | quasi sempre **una sola per tipo** → 1 unità a turno di quel tipo |
| scorte di un tipo | 0 | 8 | |
| Mercati | 3 regni su 10 | | 600 monete = 6 turni di tasse |
| navi | **nessuno** | | |
| Città | **nessuno** | | |

### Le regole per ogni obiettivo di costruzione o di scorte

1. **La risorsa più lenta decide.** La fatica è il massimo, tipo per tipo, di
   `(quantità che serve − scorte) ÷ unità raccolte a turno di quel tipo`, più
   `monete ÷ entrate`. 9 legno con una sola provincia di legno = 9 turni: fuori fascia
   anche per un Primario.
2. **Niente risorsa, niente obiettivo.** Se il regno non ha una provincia di quel tipo
   collegata (o a un passo dalla rete), la mira non si estrae: si pesca un'altra del mazzo.
3. **La risorsa ha altri usi.** Dalla produzione si toglie quel che il regno spende di
   sicuro: Grano e Bestiame per la paga delle truppe ogni 7 turni, Pietra per le strade.
   Un obiettivo non deve obbligare a lasciare l'esercito senza paga.
4. **Il tetto del magazzino.** Al livello 1 si tengono al massimo 10 unità per tipo
   (20 al 2, 40 al 3). Un obiettivo di scorte non chiede mai più del tetto del magazzino
   che il regno ha; se vuole di più, chiede anche di ingrandirlo (+1.000 monete) e la
   fatica lo conta.
5. **Gli insiemi si sommano.** In un obiettivo `tutti` (Mercato + navi) i costi si
   sommano prima di calcolare la fatica, non si stimano pezzo per pezzo.
6. **Il cancello di costruzione per ciclo**, tetto fisso sopra la fatica:

| ciclo | cosa si può chiedere di costruire |
|---|---|
| I | strade, 1 Mercato (Terziario), 1 barca solo se il regno ha già il legno collegato, oro fino a ~800 |
| II | 1 Mercato, 1–2 barche, la prima Città (Terziario tardo o Secondario), migliorie della Capitale |
| III–IV | 2 Città, rotte commerciali, magazzino al livello 2 |
| V | Fortezza, flotte di 3–4 barche |
| VI+ | Veliero, più Città e Fortezze insieme (scala dell'ambizione di `BINARI_STORICI.md`) |

Il cancello si tara con le simulazioni: i numeri sopra sono quelli che gli umani della
partita online hanno raggiunto, non quelli che un regno ben giocato potrebbe raggiungere.

## Le risorse che ogni regno può davvero avere (correzione dell'utente, 2026-12-09)

"La Spagna è impossibile che abbia il legno: non c'è quella risorsa a distanza ragionevole."
Misurato sulla mappa del gioco (passi via terra dalle province di partenza, le risorse sono
fisse per mappa). **Vicina** = a 0–2 passi e non nel cuore di un altro regno; **lontana** =
3–4 passi o dentro un rivale; **assente** = oltre.

| regno | vicine | lontane / in mano altrui | assenti |
|---|---|---|---|
| Castiglia | Pietra, Grano, Bestiame (Aquitania) | Argilla (Estremadura, nasce il Portogallo) | **Legno** |
| Emirato dei Mori | Grano, Pietra, Bestiame (Fez) | — | **Legno, Argilla** |
| Inghilterra | Grano, Pietra, Legno (Lowlands) | — | **Bestiame, Argilla** (solo via mare) |
| Francia | Legno, Pietra, Bestiame | Argilla (Lorena), Grano (Toledo) | — |
| Sacro Romano Impero | Legno, Grano, Bestiame, Pietra | Argilla (Lorena) | — |
| Polonia | Legno, Pietra, Bestiame, Argilla | Grano (Valacchia) | — |
| Gran Ducato di Mosca | Pietra, Bestiame, Grano, Legno | Argilla (Kiev) | — |
| Ungheria | tutte e 5 | — | — |
| Bisanzio | Bestiame, Legno, Pietra | Grano (Valacchia, Libano), Argilla (Urmia) | — |
| Impero Persiano | Argilla, Pietra, Grano, Bestiame | — | **Legno** |
| Selgiuchidi | Argilla, Bestiame, Pietra, Grano | — | **Legno** |
| Portogallo | Argilla | Pietra (è la Castiglia), Grano (Toledo), Bestiame | **Legno** (parte con 3 in magazzino) |
| Bulgaria | tutte e 5 | — | — |

**La regola, per tutti i regni:**
1. Un obiettivo di **scorte** o di **tipi collegati** chiede solo risorse **vicine**. Il conto
   dei "tipi collegati" ha come tetto le risorse vicine del regno (Castiglia 3–4, Ungheria 5).
2. Una **costruzione** che chiede una risorsa **assente** o **lontana** si può chiedere lo stesso:
   la risorsa si **compra al Mercato** (cambio 2:1) o arriva con una rotta commerciale. Ma il
   commercio chiede tempo, quindi conta **quante unità mancano** (correzione dell'utente, 2026-12-09):

   | unità della risorsa mancante | esempi | da quando |
   |---|---|---|
   | 2–3 | una Città senza Argilla (2), una barca senza Legno (3) | **ciclo II–III**, e solo se il Mercato c'è già o è il Terziario dello stesso ciclo |
   | 4–6 | una Fortezza senza Legno (4) o senza Argilla (4) | **ciclo IV** |
   | 8 e oltre | un Veliero senza Legno (10), flotte | **ciclo VI** (con l'oltremare) |

   Mai al **ciclo I**: lì non c'è il tempo di fare il Mercato *e* di commerciare. La fatica conta il
   Mercato se manca, le risorse da dare in cambio (il doppio) e i turni per raccoglierle.
3. Una risorsa **lontana** entra negli obiettivi solo quando il regno ci è arrivato (la provincia
   è sua e collegata), o come Primario di conquista che la va a prendere.
4. Le mire di Primario che richiedono navi: chi ha il Legno vicino (Inghilterra, Francia,
   Bisanzio, SRI, Polonia, Rus', Ungheria, Bulgaria) dal ciclo II; gli altri una barca dal
   ciclo II–III col Legno comprato, l'oltremare vero (Americhe, flotte) dal **ciclo VI**.

## Esempi di mazzi (bozza 2026-12-09, rev. coi tre gradini)

**Mazzi completi (8 secoli): [Spagna](MAZZO_SPAGNA.md) (stile approvato), [Mori](MAZZO_MORI.md), [Inghilterra](MAZZO_INGHILTERRA.md), [Francia](MAZZO_FRANCIA.md), [Sacro Romano Impero](MAZZO_SRI.md), [Polonia](MAZZO_POLONIA.md), [Gran Ducato di Mosca](MAZZO_MOSCA.md), [Ungheria](MAZZO_UNGHERIA.md), [Bisanzio](MAZZO_BISANZIO.md), [Persia](MAZZO_PERSIA.md), [Selgiuchidi](MAZZO_SELGIUCHIDI.md), [Portogallo](MAZZO_PORTOGALLO.md), [Bulgaria](MAZZO_BULGARIA.md). Tutti e 13 scritti (bozza).**

Le soglie sono **indicative**: in partita le regola il calibratore sulla fatica.
Fra parentesi i template di `objectives.js`; **NUOVO** = template da scrivere.
Sotto ogni mazzo, qualche Secondario e Terziario col nome del secolo.

### Regno di Inghilterra — secolo XI (1000–1099), ciclo I

| mira (Primario) | storia | richiesta | sfida |
|---|---|---|---|
| Il regno di tutta l'Inghilterra | Canuto (1016) e Guglielmo (1066) prendono il regno intero | possiedi tutte e 7 le province d'Inghilterra e Galles (`province`) | il Galles è montuoso: servono molti uomini |
| La marca scozzese | Guglielmo in Scozia, pace di Abernethy (1072) | possiedi i Lowlands con almeno 6 uomini (`regioneGuarnigione`) | conquistare e restare, 6 uomini fermi al confine |
| L'anno dei tre re | 1066: Stamford Bridge e Hastings, due sbarchi in un mese | tieni 4 province costiere con almeno 4 uomini ciascuna (`guarnigioniCostiere`) | difesa: 16 uomini sulla costa e non in conquista |
| Le Marche gallesi | i baroni normanni avanzano in Galles | tieni tutto il confine con almeno 4 uomini su ogni provincia (`guarnigioniConfine`) | difesa di un confine che si allunga a ogni conquista |

Secondari: *Il Domesday Book* (5 province collegate e 3 tipi di risorse), *La pace del re* (Sicurezza 3).
Terziari: *Il Danegeld* (800 monete in cassa), *Il mercato di Londra* (un Mercato).

### Impero Bizantino — secolo XI (1000–1099), ciclo I

| mira (Primario) | storia | richiesta | sfida |
|---|---|---|---|
| Il Bulgaroctono | Basilio II annette la Bulgaria (1018) | possiedi Bulgaria, Macedonia e Serbia settentrionale (`province`) | tre fronti montani; la Bulgaria rinasce come regno al turno ~11 |
| La frontiera di Manzikert | la sconfitta del 1071 apre l'Anatolia ai Turchi | tieni 5 province d'Anatolia, quelle di confine con almeno 5 uomini (`tutti`: `regione` + `guarnigioniConfine`) | i Selgiuchidi nascono lì al turno ~9 |
| La spada contro l'Islam | le campagne di Basilio II in Siria, Antiochia bizantina | **fede**: strappa a regni musulmani 2 province fra Siria e Aleppo (NUOVO `conquisteFede`) | contro l'Abbaside, a sud dei monti del Tauro |
| La spedizione di Maniace | Giorgio Maniace sbarca in Sicilia (1038) | possiedi la Sicilia o la Calabria (`regione` SICILIA_CALABRIA, 1 su 2) | serve una barca: si estrae solo col legno collegato |

Secondari: *La macchina del fisco* (Popolarità 3 con tassa normale), *Le vie imperiali* (N uomini su N province di confine).
Terziari: *La Crisobolla* (un Mercato in una provincia costiera), *Il solido d'oro* (tesoro in cassa).

### Impero di Spagna — secolo XIII (1200–1299), ciclo III

| mira (Primario) | storia | richiesta | sfida |
|---|---|---|---|
| Las Navas de Tolosa | la vittoria del 1212 apre il Sud | **fede**: strappa all'Islam 3 province dell'Andalus (NUOVO `conquisteFede` su ANDALUS) | l'avversario è un regno vero, non un neutrale |
| Córdoba e Siviglia | Ferdinando III prende Córdoba (1236) e Siviglia (1248) | possiedi Andalusia e Badajoz, l'Andalusia con almeno 6 uomini | niente navi: la Castiglia non ha legno |
| Il Levante | Valencia cade nel 1238, Murcia nel 1243 | possiedi Valencia con almeno 6 uomini (`provincia`) | fronte nuovo, lontano dalla Capitale |
| La frontiera dei Merinidi | le invasioni dal Marocco (1275) | tieni il confine meridionale con almeno 5 uomini su ogni provincia (`guarnigioniConfine`) | difesa, mentre il Sud si allarga |

Secondari: *La Mesta* (8 scorte di bestiame), *Il Re Sapiente* (Popolarità 4).
Terziari: *La scuola di Toledo* (una miglioria nella Capitale), *Le Cortes* (un Mercato).

### Ducato di Polonia — secolo XV (1400–1499), ciclo V (un teatro intero)

| mira (Primario) | storia | richiesta | sfida |
|---|---|---|---|
| Grunwald e Toruń | la vittoria sui Teutonici (1410) e la Prussia Reale (1466) | possiedi tutto il Baltico: Prussia orientale e occidentale, Pomerania, Curlandia (`regione` BALTICO) | tutta la regione, non una parte |
| L'Unione di Krewo | Polonia e Lituania sotto i Jagelloni | possiedi 4 province di Lituania e Bielorussia (`regione` POLONIA_EST) | un fronte largo, verso la Rus' |
| I Jagelloni sul Danubio | Ladislao re d'Ungheria (1440), Varna (1444) | possiedi 3 province di Pannonia (`regione` PANNONIA) | contro l'Ungheria, che a quel punto è grande |
| Le steppe di Podolia | le razzie tatare e le prime guerre col Turco | tieni le province di Rutenia con almeno 6 uomini ciascuna (`regioneGuarnigioni`) | difesa di una frontiera aperta, terreno di steppa |

Secondari: *Il granaio d'Europa* (scorte di grano col magazzino al livello 2), *Nihil novi* (politica verso la nobiltà, `politica`).
Terziari: *Il porto di Danzica* (un Mercato in Prussia occidentale), *Il tesoro dei Jagelloni*.

### Il template nuovo che serve: `conquisteFede`

«Strappa N province a regni di un'altra fede»: conta le province che a inizio ciclo
erano di un **regno** (non neutrali) di un'altra famiglia di fede e a fine ciclo sono
tue. Facoltativo un SET per restringerlo a una regione. È la lotta di fede chiesta
dall'utente; oggi c'è solo `regioneSenzaFede` (nessuna provincia di una fede in una
regione), che resta per i capitoli tardi.

### Il confine del verosimile

Si scrive **sì** a quel che quel regno ha fatto, tentato o rivendicato in quel secolo, anche
se allora è fallito (Bisanzio in Sicilia, i Jagelloni in Ungheria).
Si scrive **no** a quel che nessuno ha mai pensato: la Polonia in Italia, l'Inghilterra in
Terra Santa nel secolo XI (Riccardo ci va nel XII: lì sì), Castiglia nel Baltico.

## Regni che nascono a partita in corso

Selgiuchidi, Portogallo, Bulgaria hanno mazzi propri **solo dai secoli in cui
esistono**. Nessun altro regno d'evento entra nel single player.

## Vittoria e regni in gioco (fatto nel codice, 2026-12-09)

- **Scelta all'avvio** in `gioca.html` (*Come si vince*): `play.html?…&vittoria=obiettivi|conquista`.
  Lo stato porta `solo = { vittoria, regni, esito }` (`Risiko.solo()`), salvato con la partita;
  la partita online ha `solo = null` e non cambia.
- **Obiettivi**: vince il primo dei 13 regni a **50 punti Prestigio** (`puntiPrestigio`); se ci
  arriva prima un bot, è sconfitta. Mongoli e regni d'evento non contano.
- **Conquista**: vittoria quando i tre regni nati dopo sono già comparsi e nessun altro dei 13
  è ancora in piedi (`player.eliminato`).
- **Sconfitta** sempre se il regno del giocatore viene eliminato.
- **Fine del tempo** (confermato dall'utente): dopo il turno 80 (1790–1799) vince chi è in testa: Prestigio a obiettivi,
  province a conquista. **Da simulare**: quante partite a conquista finiscono con un solo regno in piedi e quante ai punti nel 1799.
- Il verdetto è `SoloMode.verdetto` (puro, in `js/solo.js`); la plancia chiama
  `SoloMode.checkEnd()` dopo ogni ridisegno: annuncio una volta, bot fermati,
  «Torna alle partite» / «Resta sulla mappa». L'elenco delle partite mostra modalità ed esito.
- **13 regni**: in solitaria `eventsBook` (game-actions.js) salta gli eventi in
  `Events.SOLO_ESCLUSI` (Nordici, Delhi, Giappone, Ayutthaya). Restano Turchi (turno 9),
  Portogallo e Bulgaria (turno 11), le crociate, l'Orda e la Peste.
- **Etiopia solo IA** (regola dell'utente, 2027-01-01): resta sulla mappa dal 1000 come antagonista,
  come il Mali online. Non si sceglie in `gioca.html`, il sorteggio dell'editor non lo dà mai all'umano e non è
  fra i 13 (`SOLO_IA` in `solo.js` e `setup.js`). Le partite già iniziate tengono l'elenco salvato.

## Il generatore nel codice (2026-12-09)

- `js/objectives-solo.js` (`ObiettiviSolo`): i mazzi (`MAZZI[regno][ciclo]`) scritti coi
  mattoni `B.*` (`possiedi`, `una`, `regione`, `regioneArmata`, `fede`, `senzaFede`, `confine`,
  `coste`, `tutti`, e per i cicli I–II `sicurezza`, `strade`, `tipi`, `guarnigioni`, `mercato`, `oro`…).
  Condizioni d'estrazione in `SE.*` (`possiedi`, `confinaCon`, `tiene`, `evento`): `quando` per
  «si estrae solo se», `obbligatoria` per le mire legate agli eventi.
- `Objectives.generate` delega al mazzo solo con `opts.solo` (stato `solo` della partita); la
  partita online non cambia. Estrazione ripetibile: seme della partita (`solo.seme`) + regno + ciclo.
- **Primario**: una mira fra le 4 che si possono dare (condizione vera, almeno un bersaglio, mai
  già compiuta). Cicli I–II soglie fisse; dal III ancore alzate dallo stato (`Objectives.soglia`).
  Se nessuna si può dare: «Allargare il regno» (+3 province).
- **Lotte di fede** (`conquisteFede`): chi conquista converte, quindi alla generazione si fissa
  l'elenco dei bersagli (province di quella fede non tue, nella regione o entro 3 passi) e si
  conta quante ne diventano tue. Con `bersagli: '<regno>'` si contano le province di quel regno.
- **Secondario dal III**: uno fra Sicurezza/Benessere/Popolarità +2 livelli, strade +3+ciclo/2,
  province collegate +3, presidi (+3 province con 3+ciclo uomini).
  Fra le opzioni anche la **Politica del regno** (pendere verso nobiltà o popolo, grado 1–2) e,
  con un Mercato, gli **scambi con altri regni** nel ciclo (2 + ciclo/3).
- **Terziario dal III — il PIÙ FACILE dei tre** (regola dell'utente): una spesa entro ~4 turni
  di entrate — Mercato (se manca), una Città in più, una miglioria, 2 province collegate in più,
  o un tesoro (monete + 3 turni). Fortezze e Velieri non sono mai Terziari.
- **Preparazione delle spese grosse** (regola dell'utente): una mira può dichiarare
  `prep: 'veliero' | 'flotta' | 'fortezza'`. Il ciclo PRIMA, il Terziario diventa un passo
  piccolo verso quella spesa, uno a scelta: *collega alla Capitale 2 province di Legno* (Pietra
  per la Fortezza; offerto solo se il regno le possiede già: bastano le strade), *oppure chiudi
  il ciclo con 1.000 monete*; per la flotta anche *vara una nave in più*. Salta se già fatto.
  Nel ciclo dopo, se il regno è pronto, la mira preparata passa davanti all'estrazione.
  Marcate: le traversate oceaniche (Castiglia, Inghilterra, Francia, Portogallo) a Veliero;
  isole e sbarchi a flotta; Vienna 1529, Belgrado, il 1453 a Fortezza.
- **Capitoli scritti a mano** (con secondari e terziari elencati): soglie fisse anche sulle mire.
  Sono i cicli I–II, e per i regni nati dopo (Selgiuchidi, Portogallo, Bulgaria) i cicli II–III;
  prima della loro nascita vale il primo capitolo.
- Mazzi in codice: **tutti e 13**. Castiglia in `objectives-solo.js` (esempio commentato), gli
  altri 12 in `js/mazzi-solo.js`. Mire obbligatorie: Prima Crociata (Francia, finché non parte),
  Cuor di Leone (Inghilterra, finché non parte la crociata inglese), Kulikovo, Baghdad 1258,
  Köse Dağ e Mohi se l'Orda confina, la lotta ai Crociati (Abbasidi) se la crociata è sbarcata.
  Le mire contro i protestanti valgono solo se il regno non è protestante; Irlanda Tudor e
  Cromwell solo se lo è.

## Domande aperte (per l'utente)

1. ~~Quante mire per secolo?~~ **Deciso (2026-12-09): 4.**
2. Quanto lontano può andare la "storia possibile"? Proposta: solo ambizioni
   **tentate davvero** o **dichiarate** da quel regno in quel secolo, mai invenzioni.
3. ~~Le mire legate agli eventi restano obbligatorie o estraibili?~~
   **Deciso (2026-12-09): obbligatorie.** La mira collegata a un evento (Crociata,
   Reconquista, Mongoli…) occupa il Primario del ciclo in cui l'evento cade, nella
   data mobile estratta per quella partita; il mazzo si pesca solo per gli altri cicli.
4. Fasce di fatica: vanno bene 5–7 / 3–4 / 1–2 turni?
5. Chi scrive i 13 mazzi: io una bozza per regno da correggere insieme (come per i
   cicli online), un regno alla volta?

## Chi anticipa la storia (2027-01-02, in vigore)
Regola dell'utente: se un regno conquista prima del tempo terre che la storia non gli dà ancora, il Primario continua a seguire la storia, ma gli obiettivi devono tenerne conto: inerenti e molto complessi, per frenare l'espansione fuori controllo.

`anticipo()` in `objectives-solo.js`, dal **ciclo II**. Una provincia è **in anticipo** se non sta fra le terre di casa (`CASA`), né fra quelle chieste dai capitoli del regno fino al secolo in corso. Di una regione il secolo concede quante province ne chiede, non di più.

| province in anticipo | grado | Primario = mira del secolo **e insieme** | Secondario |
|---|---|---|---|
| 3-5 | 1 | presidio su tutte le terre di quel teatro (fino a 6) + una Città laggiù | province collegate alla Capitale + un livello di governo |
| 6-9 | 2 | come sopra + Popolarità 4 | come sopra, più strade |
| 10 o più | 3 | come sopra, con due Città | come sopra + un secondo livello |

- Il **teatro** è la regione con più terre in anticipo (`TEATRI`) e dà il titolo al Secondario («I grandi vassalli di Francia»). Se le terre sono sparse, si chiede solo il presidio.
- Chi è in anticipo **non** riceve la richiesta di crescere («…e porta il regno a N province»).
- Gli uomini chiesti si misurano in leve, come gli altri presidi.
- Vale per tutti i regni, IA compresa. Si decide a inizio ciclo: quel che si prende durante il ciclo conta dal successivo.
- Prova: `node driver/prova-anticipo.js`.
