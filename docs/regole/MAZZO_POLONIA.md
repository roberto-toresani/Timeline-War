# Mazzo del single player — Ducato di Polonia (bozza 2026-12-09)

Stile della [Castiglia](MAZZO_CASTIGLIA.md), regole in [OBIETTIVI_SOLO.md](OBIETTIVI_SOLO.md).
Cicli I–II scritti per intero; dal III Primario con soglie **ancora**, Secondario e Terziario generati.

- **Partenza**: Masovia, Grande Polonia, Piccola Polonia. A un passo la **Prussia pagana**
  (Prussia orientale) e la **Lituania pagana** (Vilnius); a due la Curlandia e Riga, pagane anche
  loro. Vicini veri: il **Sacro Romano Impero** (Sassonia, 2 passi) e l'**Ungheria** (3 passi).
- **Risorse raggiungibili**: Legno 0 (Grande Polonia) · Pietra 1 (Prussia orientale) ·
  Bestiame 2 (Curlandia, Moravia) · Argilla 2 (Kiev). **Lontano**: Grano 3 (Valacchia).
  Le scorte di Grano si chiedono solo dopo aver preso una provincia di grano; il resto c'è,
  ma ogni tipo oltre il Legno costa una conquista.
- Il Legno c'è: le navi sul Baltico si possono chiedere dal ciclo II.
- **Eventi che la toccano**: la Peste (XIV, storicamente la Polonia fu quasi risparmiata);
  i Turchi se arrivano in Moldavia.
- **Lotte di fede**: i **pagani** di Prussia e Lituania (XI–XIV, a un passo da casa); i
  **musulmani** (Turchi, Tatari) dal XV; gli **ortodossi** della Moscovia per confessione.

---

## Secolo XI (1000–1099) · ciclo I · "I Piast"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Sbocco al mare** | Boleslao il Prode e la Pomerania | possiedi Prussia occidentale e Pomerania (`province`) | il mare è a due passi, ma la Pomerania confina con l'Impero |
| **Sant'Adalberto** | il vescovo martire dei Prussiani (997) | **fede**: strappa ai pagani la Prussia orientale e Vilnius, anche neutrali (NUOVO `conquisteFede`) | e in Prussia c'è la Pietra |
| **Boleslao a Kiev** | la spedizione del 1018 | possiedi Volinia, Brest e Kiev (`province`) | verso est, e Kiev ha l'Argilla |
| **Le guerre con l'Impero** | Enrico II contro Boleslao (1002–18) | tieni ogni provincia di confine con almeno 4 uomini (`guarnigioniConfine`) | **difesa** su due fronti |

- Secondari: *Le vie del regno* (3 tipi collegati: serve la Prussia o Kiev) · *Il regno di Boleslao* (Sicurezza 3) · *I grodi* (4 uomini in 5 province).
- Terziari: *Il mercato di Cracovia* (un Mercato) · *La corona di Gniezno* (800 monete).

## Secolo XII (1100–1199) · ciclo II · "Boccatorta e la frammentazione"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La Lituania pagana** | le spedizioni contro Jatvingi e Lituani | **fede**: strappa ai pagani 2 province fra Vilnius, Curlandia e Riga (NUOVO `conquisteFede`) | foreste e paludi del Nord |
| **Boleslao Boccatorta** | Pomerania e Slesia riunite (1102–38) | possiedi Slesia, Posnania e Pomerania (`province`) | l'Impero le vuole uguali |
| **La Galizia contesa** | Halych fra Polacchi, Ungheresi e Rus' | possiedi Galizia occidentale e orientale (`province`) | tre regni sullo stesso confine |
| **Il testamento di Boccatorta** | il regno diviso fra i figli (1138) | tieni 6 province con almeno 4 uomini ciascuna (`guarnigioni`) | **difesa** dall'interno |

- Secondari: *Il regno che prospera* (Benessere 3) · *Le strade dei duchi* (6 province collegate) · *I castellani* (5 uomini in 4 province).
- Terziari: *La prima Città* (una Città: Argilla da Kiev o dal Mercato) · *Il porto di Danzica* (una barca) · *Il duomo di Płock* (una miglioria).

## Secolo XIII (1200–1299) · ciclo III · "I cavalieri teutonici"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La Prussia** | Corrado di Masovia chiama l'Ordine (1226) | **fede**: strappa ai pagani Prussia orientale e Curlandia (NUOVO `conquisteFede`, SET BALTICO) | prima che lo faccia l'Impero |
| **Legnica** | Enrico il Pio contro i Mongoli (1241) | tieni Slesia e Piccola Polonia con almeno 7 uomini ciascuna (`province` + guarnigione) | **difesa** |
| **La Rutenia** | Daniele di Galizia e i principi ruteni | possiedi 3 province di Rutenia (`regione` RUTENIA) | contro la Rus' |
| **Danzica** | Pomerania e Prussia occidentale contese con l'Ordine | tieni Pomerania e Prussia occidentale con almeno 6 uomini ciascuna | **difesa** del mare |

- Titoli: *Il privilegio di Kalisz* · *Le miniere di sale di Wieliczka* · *L'affrancamento dei villaggi* · *L'ambra del Baltico*.

## Secolo XIV (1300–1399) · ciclo IV · "Casimiro il Grande"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La Rutenia rossa** | Casimiro prende Leopoli e la Volinia (1340–66) | possiedi Galizia orientale, Volinia e Kiev (`province`) | contro Lituania e Rus' |
| **Krewo** | il re Jagellone e la Lituania (1385) | possiedi 3 province di Lituania e Bielorussia (`regione` POLONIA_EST) | un fronte largo |
| **Płowce** | la battaglia contro l'Ordine (1331) | tieni il confine settentrionale con almeno 6 uomini a provincia (`guarnigioniConfine`) | **difesa** |
| **La Slesia** | persa per la Boemia (1335): riprenderla | possiedi la Slesia con almeno 6 uomini (`provincia`) | storia possibile: non tornò |

- Titoli: *Una Polonia di pietra* · *L'università di Cracovia* · *La Peste risparmiata* · *Gli statuti di Wiślica* · *Il re dei contadini*.

## Secolo XV (1400–1499) · ciclo V · "Grunwald" (un teatro intero)

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Grunwald e Toruń** | la vittoria sui Teutonici (1410) e la Prussia Reale (1466) | possiedi tutto il Baltico: le due Prussie, Pomerania, Curlandia (`regione` BALTICO) | tutta la regione |
| **L'unione con la Lituania** | i Jagelloni da Vilnius a Kiev | possiedi 4 province di Lituania e Bielorussia (`regione` POLONIA_EST) | verso la Rus' |
| **I Jagelloni sul Danubio** | Ladislao re d'Ungheria (1440), Varna (1444) | possiedi 3 province d'Ungheria (`regione` PANNONIA) | contro un'Ungheria grande |
| **Le steppe di Podolia** | le razzie tatare | tieni le province di Rutenia con almeno 6 uomini ciascuna (`regioneGuarnigioni` RUTENIA) | **difesa** in steppa aperta |

- Titoli: *Il granaio d'Europa* · *Nihil novi* · *Il porto di Danzica* · *Il tesoro dei Jagelloni* · *Copernico*.

## Secolo XVI (1500–1599) · ciclo VI · "L'età d'oro"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Lublino** | l'unione reale con la Lituania (1569) | possiedi 9 province fra Lituania e Rutenia (`regione` POLONIA_EST + RUTENIA) | il regno più grande d'Europa |
| **La Livonia** | la guerra di Livonia (1558–83) | possiedi Riga, Curlandia e Tartu (`regione` BALTICO_EST) | contro la Rus' |
| **Orsza** | la vittoria sui Moscoviti (1514) | tieni il confine orientale con almeno 8 uomini a provincia (`guarnigioniConfine`) | **difesa** |
| **Báthory a Pskov** | l'assedio del 1581 | possiedi Smolensk e Pskov (`province`) | in terra russa |

- Titoli: *La Confederazione di Varsavia* · *Il Rinascimento di Cracovia* · *La Dieta* · *Le vie del grano* · *I cosacchi registrati*.

## Secolo XVII (1600–1699) · ciclo VII · "Il Diluvio"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Klušino** | i Polacchi entrano a Mosca (1610) | possiedi 2 province del Nord russo (`regione` RUS_NORD) | il cuore del nemico |
| **Il Diluvio** | Svedesi, Russi e cosacchi insieme (1655–60) | tieni le province di Polonia con almeno 8 uomini ciascuna (`regioneGuarnigioni` POLONIA) | **difesa** |
| **Chocim** | contro i Turchi (1621, 1673) | tieni Moldavia e Bessarabia con almeno 8 uomini ciascuna; se sono dei Turchi, strappale (**fede**) | sul Dniestr |
| **Chmel'nyc'kyj** | la rivolta cosacca (1648) | tieni Kiev e Černihiv con almeno 8 uomini ciascuna | **difesa** dell'Ucraina |

- Titoli: *Sobieski* · *Il liberum veto* · *L'esercito in campo* · *La pace armata*.

## Secolo XVIII (1700–1799) · ciclo VIII · "Le spartizioni"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Le spartizioni** | Russia, Prussia e Austria (1772–95) | tieni ogni confine con almeno 10 uomini a provincia (`guarnigioniConfine`) | **difesa** su tre lati |
| **Riprendere la Prussia** | la Prussia ducale, feudo polacco perduto | possiedi Prussia orientale e occidentale (`province`) | storia possibile |
| **La Curlandia** | il ducato vassallo | possiedi Curlandia e Riga (`province`) | contro la Russia |
| **La Grande Guerra del Nord** | la Polonia campo di battaglia (1700–21) | tieni Pomerania e Prussia occidentale con almeno 10 uomini ciascuna | **difesa** del mare |

- Titoli: *La Costituzione del 3 maggio* · *La Commissione dell'educazione* · *Il popolo non si arrende* · *Kościuszko*.
