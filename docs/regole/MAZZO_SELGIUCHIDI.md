# Mazzo del single player — Sultanato Selgiuchide (i Turchi) (bozza 2026-12-09)

Stile della [Castiglia](MAZZO_CASTIGLIA.md), regole in [OBIETTIVI_SOLO.md](OBIETTIVI_SOLO.md).
Nel single player è **il regno dei Turchi** per tutta la partita: Selgiuchidi, poi beylik
d'Anatolia, poi Ottomani.

- **Nasce** al turno ~9 (data mobile): Tabriz, Urmia, Erzurum, Diyarbakır. Il primo ciclo
  intero è il **II**: il mazzo parte dal secolo XII. Cicli II–III scritti per intero (è la sua
  partenza nota); dal IV soglie **ancora** e Secondario e Terziario generati.
- A un passo: l'Anatolia **cristiana** (Ankara, Trebisonda, Adana), l'Armenia e il Caucaso
  cristiani, Mosul e Aleppo sunnite. A due passi **Baghdad** (Abbasidi) e Konya.
- **Risorse raggiungibili**: Argilla 0 (Urmia) · Bestiame 0 (Diyarbakır) · Pietra 1
  (Azerbaigian, Ankara) · Grano 2 (Caucaso del Nord, Libano, Ha'il). **Niente Legno** (Balkh,
  4 passi): barca dal ciclo II–III col Legno del Mercato, flotte dal VI.
- **Lotte di fede**: contro i **cristiani** d'Anatolia, del Caucaso e dei Balcani (è la sua
  storia); contro gli **sciiti** fatimidi in Libano e Siria (per confessione).

---

## Secolo XII (1100–1199) · ciclo II · "Il sultanato di Rum"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Manzikert** | Alp Arslan apre l'Anatolia (1071) | **fede**: strappa ai cristiani 3 province d'Anatolia, anche neutrali (NUOVO `conquisteFede`, SET ANATOLIA) | contro Bisanzio, che le vuole uguali |
| **Il protettore del Califfo** | Tughril entra a Baghdad (1055) | possiedi Mosul e Baghdad (`province`) | contro gli Abbasidi |
| **Didgori** | Davide il Costruttore batte i Turchi (1121) | tieni Armenia ed Erzurum con almeno 5 uomini ciascuna | **difesa** del Caucaso |
| **Dorileo e Aleppo** | i Turchi contro i crociati | possiedi Aleppo con almeno 5 uomini (`provincia`) | dove sbarca la crociata |

- Secondari: *Le vie di Tabriz* (3 tipi collegati: Argilla, Bestiame e la Pietra dell'Azerbaigian) · *I ghulam del Sultano* (Sicurezza 3) · *Gli atabeg* (4 uomini in 5 province).
- Terziari: *Il bazar di Tabriz* (un Mercato) · *Il tesoro del Sultano* (1.000 monete).

## Secolo XIII (1200–1299) · ciclo III · "Konya e i Mongoli"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Konya** | la capitale di Rum, Kayqubad (1220–37) | possiedi Konya, Ankara e Kastamonu con almeno 5 uomini a Konya | il cuore d'Anatolia |
| **Köse Dağ** *(gancio)* | i Mongoli sconfiggono Rum (1243) | se l'Orda tocca i tuoi confini: tieni il confine orientale con almeno 7 uomini a provincia — **obbligatoria**; altrimenti possiedi Georgia e Armenia | **difesa** contro l'Orda |
| **I porti del Sultano** | Antalya e Sinope, gli sbocchi sul mare | possiedi Aydın, Adana e Trebisonda (`province`) | tre coste diverse |
| **Contro i Fatimidi** | la Siria sunnita | **fede**: strappa agli sciiti Libano e Transgiordania (NUOVO `conquisteFede` per confessione) | verso sud |

- Secondari: *I caravanserragli* (6 province collegate) · *Rumi a Konya* (Popolarità 3) · *I beylik di frontiera* (5 uomini in 5 province).
- Terziari: *La moschea di Alaeddin* (una miglioria) · *La prima Città* (una Città) · *Il porto di Sinope* (una barca, Legno dal Mercato).

## Secolo XIV (1300–1399) · ciclo IV · "Osman"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Bursa** | Orhan prende Bursa (1326) e Nicea (1331) | **fede**: strappa ai cristiani Hudavendigar e una seconda provincia d'Anatolia occidentale (NUOVO `conquisteFede`) | contro Bisanzio |
| **Gallipoli** | il primo passo in Europa (1354) | possiedi una provincia di Tracia (`province`) | oltre gli Stretti |
| **Kosovo** | la battaglia del 1389 | possiedi Macedonia e Serbia settentrionale (`province`) | nei Balcani |
| **Le marche orientali** | Tamerlano alle porte | tieni il confine orientale con almeno 7 uomini a provincia (`guarnigioniConfine`) | **difesa**, mentre la Peste uccide |

- Titoli: *Le marche del Sultano* · *La Morte Nera a Tabriz* · *I giannizzeri* · *Il bazar di Bursa*.

## Secolo XV (1400–1499) · ciclo V · "Costantinopoli" (un teatro intero)

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Il 1453** | Maometto II prende Costantinopoli | **fede**: strappa ai cristiani la Tracia orientale (NUOVO `conquisteFede`) | contro le mura più forti del gioco |
| **L'Anatolia intera** | i beylik riuniti | possiedi tutte e 9 le province d'Anatolia (`regione` ANATOLIA) | un teatro intero |
| **I Balcani** | Varna (1444) e la Bosnia (1463) | possiedi 4 province dei Balcani (`regione` BALCANI) | contro Ungheria e Bulgaria |
| **Otlukbeli** | contro i Montoni Bianchi (1473) | tieni Erzurum e Diyarbakır con almeno 8 uomini ciascuna | **difesa** a est |

- Titoli: *Topkapı* · *Il Gran Bazar* · *La flotta di Gallipoli* · *Il Kanunname*.

## Secolo XVI (1500–1599) · ciclo VI · "Solimano"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Mohács** | la vittoria sull'Ungheria (1526) | **fede**: strappa ai cristiani 3 province di Pannonia (NUOVO `conquisteFede`) | contro Ungheria e Impero |
| **L'Egitto** | Selim prende il Cairo (1517) | possiedi 3 province d'Egitto (`regione` EGYPT) | e le Città Sante |
| **Baghdad** | presa nel 1534 | possiedi tutta la Mesopotamia (`regione` MESOPOTAMIA) | contro gli Abbasidi |
| **Rodi** | i Cavalieri cacciati (1522) | possiedi Creta o Rodi via mare con almeno 6 uomini | flotta senza Legno: dal Mercato |

- Titoli: *Il Magnifico* · *Sinan* · *La flotta di Barbarossa* · *Le capitolazioni*.

## Secolo XVII (1600–1699) · ciclo VII · "Vienna"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Vienna 1683** | il secondo assedio | possiedi l'Austria (`provincia`) | il cuore dell'Impero |
| **Candia** | l'assedio più lungo, Creta presa (1669) | possiedi Creta con almeno 8 uomini | flotta e sbarco |
| **Il Caucaso** | contro la Persia | possiedi Georgia, Armenia e Azerbaigian (`province`) | montagne |
| **La Lega Santa** | la Grande Guerra Turca (1683–99) | tieni le province dei Balcani con almeno 8 uomini ciascuna (`regioneGuarnigioni` BALCANI) | **difesa** |

- Titoli: *I Köprülü* · *Il tesoro del Sultano* · *Evliya Çelebi* · *I giannizzeri*.

## Secolo XVIII (1700–1799) · ciclo VIII · "La questione d'Oriente"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La Crimea** | il khanato vassallo contro la Russia | tieni Tauride e Crimea con almeno 8 uomini ciascuna | **difesa** sul Mar Nero |
| **Belgrado** | ripresa nel 1739 | possiedi Serbia settentrionale e Bosnia (`province`) | contro l'Austria |
| **Il Danubio** | i principati di Valacchia e Moldavia | possiedi Valacchia, Moldavia e Bessarabia (`province`) | contro la Russia |
| **Le riforme di Selim III** | il Nizam-ı Cedid | tieni ogni confine con almeno 10 uomini a provincia (`guarnigioniConfine`) | **difesa** |

- Titoli: *L'epoca dei tulipani* · *La stampa di Müteferrika* · *La pace armata* · *I nuovi commerci*.
