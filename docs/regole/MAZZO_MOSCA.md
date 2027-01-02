# Mazzo del single player — Gran Ducato di Mosca (bozza 2026-12-09)

Stile della [Spagna](MAZZO_SPAGNA.md), regole in [OBIETTIVI_SOLO.md](OBIETTIVI_SOLO.md).
Cicli I–II scritti per intero; dal III Primario con soglie **ancora**, Secondario e Terziario generati.

- **Partenza**: Mosca, Tver, Rjazan' — non Kiev, che è a 3 passi. Tutt'intorno terre cristiane
  e neutrali (Novgorod, Pskov, Smolensk, Jaroslavl'); a 2 passi i **musulmani** del Volga
  (Kazan, Ural'sk) e i **pagani** del Baltico e della Carelia (Ingria, Tartu, Riga).
- **Risorse raggiungibili**: Pietra 1 (Jaroslavl') · Bestiame 1 (Tartaria) · Grano 2 (Rostov) ·
  Legno 2 (Mogilev). **Lontana**: Argilla 3 (Kiev). Quattro tipi vicini, ma nessuno in casa:
  ogni tipo collegato costa una conquista.
- **Eventi che la toccano**: l'**Orda Mongola** (sorge in Mongolia, arriva verso ovest più tardi):
  la mira di difesa contro l'Orda è **obbligatoria** nel ciclo in cui l'Orda tocca i suoi confini;
  la Peste (XIV).
- **Lotte di fede**: i **musulmani** del Volga e della Crimea; i **pagani** del Baltico e della
  Carelia; i **cattolici** (Teutonici, Polonia) per confessione.

---

## Secolo XI (1000–1099) · ciclo I · "Le terre della Rus'"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Jaroslav il Saggio** | la Rus' riunita (1036) | possiedi tutte e 6 le province del Nord russo: Novgorod, Mosca, Tver, Pskov, Smolensk, Rjazan' (`regione` RUS_NORD) | tre conquiste a nord e a ovest |
| **Kiev, madre delle città** | il trono dei gran principi | possiedi Kiev e Černihiv (`province`) | tre passi a sud-ovest, e Kiev ha l'Argilla |
| **I Bulgari del Volga** | le spedizioni contro Bolghar | **fede**: strappa ai musulmani Kazan, anche neutrale (NUOVO `conquisteFede`) | due passi verso est |
| **I Cumani** | i Polovcy invadono la steppa (dal 1061) | tieni ogni provincia di confine con almeno 4 uomini (`guarnigioniConfine`) | **difesa** su una frontiera aperta |

- Secondari: *Le vie dei fiumi* (3 tipi collegati: Jaroslavl', Tartaria, Rostov) · *La Russkaja Pravda* (Sicurezza 3) · *Le družine* (4 uomini in 5 province).
- Terziari: *Il mercato di Novgorod* (un Mercato) · *Le pellicce del Nord* (800 monete).

## Secolo XII (1100–1199) · ciclo II · "Vladimir e Suzdal'"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Il sacco di Kiev** | Andrej Bogoljubskij prende Kiev (1169) | possiedi Kiev e Černihiv, Kiev con almeno 6 uomini (`tutti`: `province` + guarnigione) | lontano da Mosca |
| **I pagani del Baltico** | le campagne in Estonia e Carelia | **fede**: strappa ai pagani 2 province fra Ingria, Carelia orientale, Tartu e Riga (NUOVO `conquisteFede`) | paludi e foreste |
| **Il principe Igor** | la spedizione contro i Cumani (1185) | possiedi 2 province della steppa fra Char'kov, Cherson e Tauride (`province`) | in campo aperto, verso il Mar Nero |
| **La Repubblica di Novgorod** | Novgorod si difende da Svedesi e Teutonici | tieni Novgorod e Pskov con almeno 5 uomini ciascuna (`province` + guarnigione) | **difesa** del Nord |

- Secondari: *Il Cremlino di legno* (Popolarità 3) · *Le strade dei principi* (6 province collegate) · *I boiari* (5 uomini in 4 province).
- Terziari: *La Dormizione di Vladimir* (una miglioria) · *La prima Città* (una Città: Argilla da Kiev o dal Mercato) · *Le barche del Volga* (una barca).

## Secolo XIII (1200–1299) · ciclo III · "Nevskij"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La Neva e il lago Peipus** | Aleksandr Nevskij ferma Svedesi e Teutonici (1240–42) | tieni Novgorod, Pskov e Tartu con almeno 7 uomini ciascuna | **difesa** del Nord |
| **L'Estonia pagana** | le terre dei Ciudi | **fede**: strappa ai pagani 2 province del Baltico del Nord (NUOVO `conquisteFede`, SET BALTICO_NORD) | contro chi arriva dal mare |
| **Il Volga** | Nižnij Novgorod fondata (1221) contro i Bulgari | possiedi Kazan e Nižnij Novgorod (`province`); Kazan è una lotta di **fede** | due fronti sul fiume |
| **Daniele di Galizia** | il regno rutenio fra Polonia e Ungheria | possiedi Galizia orientale e Volinia (`province`) | contro Polonia e Ungheria |

- Titoli: *Il consenso del popolo* · *Le chiese di Vladimir* · *Il tributo* · *La via del Baltico*.

## Secolo XIV (1300–1399) · ciclo IV · "Dmitrij Donskoj"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Kulikovo** *(gancio)* | Dmitrij batte l'Orda (1380) | se l'Orda tocca i tuoi confini: tieni il confine meridionale e orientale con almeno 8 uomini a provincia — **obbligatoria** quel ciclo; altrimenti strappa ai musulmani 2 province del Volga (**fede**) | **difesa** contro il nemico più forte del gioco |
| **Ivan Kalita** | Mosca "raccoglie le terre russe" | possiedi le 6 province del Nord russo e Nižnij Novgorod (`regione` RUS_NORD + `provincia`) | tutto il Nord insieme |
| **Il Mar Nero** | le steppe dell'Orda d'Oro | possiedi Tauride e Kuban' (`province`) | lontano, in campo aperto |
| **Olgerd** | la Lituania assedia Mosca (1368) | tieni Smolensk e Tver con almeno 8 uomini ciascuna | **difesa** a ovest |

- Titoli: *La Peste Nera* · *Kolomna, la piazza d'armi* · *Sergio di Radonež* · *Il Cremlino di pietra* · *Le schiere di Donskoj*.

## Secolo XV (1400–1499) · ciclo V · "Ivan III" (un teatro intero)

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Oltre il Volga** | le terre dell'Orda che si sfalda | possiedi tutte e 6 le province dell'Est russo (`regione` EST_RUSSO) | un teatro intero |
| **Novgorod la Grande** | Ivan III annette Novgorod (1478) | possiedi Novgorod, Pskov, Arcangelo e Carelia orientale (`province`) | fino al Mar Bianco |
| **L'Ugra** | la fine del giogo tataro (1480) | **fede**: strappa ai musulmani 2 province fra Kazan, Astrachan' e Ural'sk (NUOVO `conquisteFede`) | contro i khanati |
| **La frontiera lituana** | le guerre con la Lituania (1487–1503) | tieni il confine occidentale con almeno 8 uomini a provincia (`guarnigioniConfine`) | **difesa** |

- Titoli: *La Terza Roma* · *Il Sudebnik* · *L'aquila bicipite* · *Il regno che prospera*.

## Secolo XVI (1500–1599) · ciclo VI · "Ivan il Terribile"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Kazan e Astrachan'** | Ivan IV prende i due khanati (1552–56) | **fede**: strappa ai musulmani Kazan, Astrachan' e una terza provincia del Volga (NUOVO `conquisteFede`) | il Volga intero |
| **Ermak** | i cosacchi passano gli Urali (1582) | possiedi Perm', Surgut e Čeljabinsk (`province`) | la Siberia comincia |
| **La Livonia** | la guerra di Livonia (1558–83) | possiedi 2 province del Baltico orientale (`regione` BALTICO_EST) | contro Polonia e Ordine |
| **Molodi** | i Tatari di Crimea respinti (1572) | tieni le province meridionali con almeno 8 uomini ciascuna (`guarnigioniConfine`) | **difesa** |

- Titoli: *L'Opričnina* · *Lo zar di tutte le Russie* · *Il tesoro per la Siberia* · *La pace armata* · *San Basilio*.

## Secolo XVII (1600–1699) · ciclo VII · "I Torbidi e la Siberia"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **I Torbidi** | i Polacchi a Mosca (1610–12) | tieni Mosca e Smolensk con almeno 10 uomini ciascuna | **difesa** del cuore |
| **Andrusovo** | Smolensk e Kiev tornano russe (1667) | possiedi Smolensk, Kiev e Černihiv (`province`) | contro la Polonia |
| **Fino al Pacifico** | i cosacchi a Ochotsk (1647) | possiedi 4 province della Siberia (`regione` SIBERIA) | le distanze più lunghe del gioco |
| **Azov** | Pietro prende Azov (1696) | possiedi il Kuban' con almeno 6 uomini (`provincia`) | sul Mar Nero |

- Titoli: *I Romanov* · *Lo Sobornoe Uloženie* · *Le vie del regno* · *Le saline di Perm'*.

## Secolo XVIII (1700–1799) · ciclo VIII · "L'Impero"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La finestra sul Baltico** | Pietroburgo (1703) | possiedi tutte e 5 le province del Baltico del Nord (`regione` BALTICO_NORD) | un teatro intero |
| **La Crimea** | Caterina annette la Crimea (1783) | possiedi Tauride, Crimea e Cherson; se sono di musulmani è una lotta di **fede** | il Mar Nero intero |
| **Il Caucaso** | le prime guerre caucasiche | possiedi 3 province del Caucaso (`regione` CAUCASO) | montagne |
| **Poltava** | la guerra del Nord (1709) | tieni il confine occidentale con almeno 10 uomini a provincia (`guarnigioniConfine`) | **difesa** |

- Titoli: *La Tavola dei ranghi* · *L'Accademia delle Scienze* · *Il regno che si governa* · *Le casse dell'impero*.
