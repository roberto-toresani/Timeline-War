# Mazzo del single player — Regno di Inghilterra (bozza 2026-12-09)

Stile della [Castiglia](MAZZO_CASTIGLIA.md), regole in [OBIETTIVI_SOLO.md](OBIETTIVI_SOLO.md).
Cicli I–II scritti per intero; dal III il Primario segue la traccia con soglie dallo stato
(**ancore**), Secondario e Terziario si generano man mano e qui hanno solo i titoli.

- **Partenza**: Home Counties, East Anglia, Midlands. L'isola (13 province con la Scozia) è
  cristiana e neutrale; l'**Irlanda e il continente si raggiungono solo per mare**.
- **Risorse raggiungibili**: Grano 0 (East Anglia) · Pietra 1 (Lancashire) · Legno 2 (Lowlands).
  **Niente Bestiame né Argilla sull'isola**: Città, cavalieri e Generale chiedono Bestiame o
  Argilla: vengono dal **continente** (Olanda per il Bestiame, Lorena per l'Argilla) o dal
  **Mercato** (2:1), quindi una Città si può chiedere dal ciclo II–III. Al massimo **3 tipi collegati** sull'isola.
- Il Legno c'è: le **navi** si possono chiedere presto, appena i Lowlands sono collegati.
- **Eventi che la toccano**: la **crociata inglese** (raduno nelle Home Counties, data mobile
  attorno al turno 21: la mira di raduno è **obbligatoria** nel ciclo che la precede); la Peste (XIV).
- **Lotte di fede**: la crociata in Terra Santa (XII); dal XVI, se il regno passa alla Riforma,
  contro i **cattolici** d'Irlanda e di Spagna (NUOVO `conquisteFede` per confessione).

---

## Secolo XI (1000–1099) · ciclo I · "Unificare l'isola"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Il regno di tutta l'Inghilterra** | Canuto (1016) e Guglielmo (1066) prendono il regno intero | possiedi le 7 province d'Inghilterra e Galles (`province`) | il Galles è montuoso: servono molti uomini |
| **La marca scozzese** | Guglielmo in Scozia, pace di Abernethy (1072) | possiedi i Lowlands con almeno 6 uomini (`regioneGuarnigione`) | conquistare e restare, e lì c'è il Legno |
| **L'anno dei tre re** | 1066: Stamford Bridge e Hastings | tieni 4 province costiere con almeno 4 uomini ciascuna (`guarnigioniCostiere`) | **difesa**: 16 uomini sulla costa e non in conquista |
| **Il Galles di Gruffydd** | Harold doma il Galles (1063) | possiedi il Galles con almeno 5 uomini (`provincia`) | terreno chiuso: la conquista costa il doppio |

- Secondari: *Il Domesday Book* (5 province collegate e 3 tipi: serve prendere Lancashire e Lowlands) · *La pace del re* (Sicurezza 3) · *Il fyrd* (4 uomini in 5 province).
- Terziari: *Il Danegeld* (800 monete in cassa) · *Il mercato di Londra* (un Mercato).

## Secolo XII (1100–1199) · ciclo II · "L'impero angioino"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Cuor di Leone** *(gancio)* | Riccardo parte per la Terza Crociata (1190) | raduna 12 uomini nelle Home Counties (`provincia`) — **obbligatoria** se la crociata inglese cade nel ciclo dopo | uomini fermi a Londra mentre il regno cresce |
| **Lo sbarco angioino** | Enrico II signore di mezza Francia (1154) | possiedi 2 province fra Normandia, Bretagna e Maine, raggiunte per mare (`regione` FRANCIA) | prima barca, primo sbarco: e lì c'è il Bestiame |
| **La Scozia** | Enrico II costringe Guglielmo il Leone (1174) | possiedi Lowlands e Highlands (`province`) | le Highlands hanno un solo accesso |
| **L'Anarchia** | Stefano e Matilde, vent'anni di guerra civile | tieni 6 province con almeno 4 uomini ciascuna (`guarnigioni`) | **difesa** del regno dall'interno |

- Secondari: *La common law di Enrico II* (Sicurezza 3) · *Le strade del regno* (6 strade) · *I castelli normanni* (5 uomini in 4 province).
- Terziari: *La flotta di Dover* (una barca) · *Il mercato di Londra* (un Mercato) · *Il tesoro dello Scacchiere* (1.000 monete).

## Secolo XIII (1200–1299) · ciclo III · "Magna Carta"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La signoria d'Irlanda** | dal 1171 i baroni anglo-normanni in Irlanda | possiedi 2 province d'Irlanda (`regione` IRELAND, via mare) | sbarco e conquista |
| **La Guascogna** | dopo il 1204 resta all'Inghilterra solo il Sud-Ovest francese | possiedi Guienna e Poitou (`province`) | contro la Francia, lontano da casa |
| **Edoardo I in Scozia** | Falkirk (1298), il martello degli Scozzesi | tieni Lowlands e Highlands con almeno 5 uomini ciascuna (`province` + guarnigione) | **difesa** di un nord ribelle |
| **I Cinque Porti** | la flotta delle città della Manica | tieni 4 province costiere con almeno 5 uomini ciascuna (`guarnigioniCostiere`) | **difesa** |

- Titoli: *La Magna Carta* · *Il parlamento di Montfort* · *La lana delle Fiandre* · *Le cattedrali gotiche* · *I castelli del Galles*.

## Secolo XIV (1300–1399) · ciclo IV · "I Cent'anni"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Crécy e Calais** | Edoardo III vince a Crécy e prende Calais (1346–47) | possiedi Piccardia e Normandia (`province`) | la Francia ormai è grande |
| **Poitiers** | il Principe Nero cattura il re di Francia (1356) | possiedi 3 province del regno di Francia (`regione` FRANCIA) | tre fronti sul continente |
| **Bannockburn** | la Scozia batte gli Inglesi (1314) | tieni i Lowlands con almeno 8 uomini (`regioneGuarnigione`) | **difesa** del confine nord |
| **La difesa della Manica** | le incursioni francesi sulle coste | tieni 4 province costiere con almeno 6 uomini ciascuna (`guarnigioniCostiere`) | **difesa**, mentre la Peste uccide |

- Titoli: *La Peste Nera* · *L'Ordine della Giarrettiera* · *Il Buon Parlamento* · *Gli arcieri gallesi* · *Lo Staple di Calais*.

## Secolo XV (1400–1499) · ciclo V · "Agincourt" (un teatro intero)

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Enrico V re di Francia** | Agincourt (1415) e il trattato di Troyes (1420) | possiedi 5 province della Francia del Nord (`regione` NORMANDY_FR) | un teatro intero, oltre il mare |
| **Le ultime piazze** | Castillon (1453): resta solo Calais | tieni Guienna e Piccardia con almeno 8 uomini ciascuna (`province` + guarnigione) | **difesa** |
| **Il Pale d'Irlanda** | il dominio inglese attorno a Dublino | possiedi tutte e 4 le province d'Irlanda (`regione` IRELAND) | l'isola intera |
| **Le Due Rose** | York e Lancaster (1455–85) | tieni 8 province con almeno 5 uomini ciascuna (`guarnigioni`) | **difesa** dall'interno |

- Titoli: *La flotta di Enrico V* · *Caxton e la stampa* · *Il tesoro dei Tudor* · *Le corporazioni di Londra*.

## Secolo XVI (1500–1599) · ciclo VI · "I Tudor"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **L'Invincibile Armata** | la Spagna tenta lo sbarco (1588) | tieni 5 province costiere con almeno 8 uomini ciascuna (`guarnigioniCostiere`) | **difesa**: 40 uomini sulle coste |
| **L'Irlanda dei Tudor** | le piantagioni e la guerra dei Nove Anni | **fede**: strappa ai cattolici 3 province d'Irlanda (NUOVO `conquisteFede` per confessione) — solo se il regno è passato alla Riforma; altrimenti possiedi l'Irlanda con 6 uomini a provincia | l'Irlanda resiste |
| **Roanoke** | la prima colonia in Virginia (1585) | possiedi una provincia del Nord America con almeno 5 uomini (`regioneGuarnigione` AMERICA, via mare) | un oceano da attraversare |
| **I Paesi Bassi** | Leicester in aiuto agli Olandesi (1585) | possiedi 2 province fra Olanda, Gheldria e Frisia (`regione` REGNO_INGLESE oltre l'isola) | contro chi tiene le Fiandre |

- Titoli: *La Royal Navy* · *Elisabetta* · *L'Atto di Supremazia* · *La Borsa di Londra* · *Drake intorno al mondo*.

## Secolo XVII (1600–1699) · ciclo VII · "Il Nuovo Mondo"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Virginia e New England** | Jamestown (1607), Plymouth (1620) | possiedi 3 province del Nord America, con una Città (`tutti`: `regione` AMERICA + `cittaRegione`) | conquistare e restare |
| **Cromwell in Irlanda** | la riconquista del 1649 | **fede**: nessuna provincia cattolica in Irlanda (`regioneSenzaFede` per confessione) — solo da protestanti; altrimenti tieni l'Irlanda con 8 uomini a provincia | tutta l'isola |
| **Il Western Design** | la presa della Giamaica (1655) | possiedi una provincia dei Caraibi (Cuba, Haiti, Santo Domingo o Indie Occidentali) | nel mare degli Spagnoli |
| **Le guerre olandesi** | gli Olandesi nel Medway (1667) | tieni 4 province costiere con almeno 10 uomini ciascuna (`guarnigioniCostiere`) | **difesa** |

- Titoli: *La Gloriosa Rivoluzione* · *Il Bill of Rights* · *La Compagnia delle Indie* · *Il Grande Incendio* · *I Navigation Acts*.

## Secolo XVIII (1700–1799) · ciclo VIII · "L'impero"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Plassey** | Clive vince nel Bengala (1757) | possiedi 2 province delle Indie (`regione` INDIE, via mare) | il mare più lungo del gioco |
| **Québec** | Wolfe prende il Canada francese (1759) | possiedi 5 province del Nord America (`regione` AMERICA) | contro Francia e Spagna |
| **Gibilterra** | presa nel 1704, assediata nel 1779–83 | possiedi una provincia iberica costiera con almeno 8 uomini | conquistare e restare in casa d'altri |
| **La rivolta delle colonie** | Lexington e Yorktown (1775–81) | tieni le province d'America con almeno 6 uomini ciascuna (`regioneGuarnigioni` AMERICA) | **difesa** oltre l'oceano |

- Titoli: *L'Atto di Unione* · *La Banca d'Inghilterra* · *La rivoluzione industriale* · *Rule, Britannia* · *Le compagnie commerciali*.
