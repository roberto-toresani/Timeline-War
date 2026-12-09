# Mazzo del single player — Califfato Abbaside (bozza 2026-12-09)

Stile della [Castiglia](MAZZO_CASTIGLIA.md), regole in [OBIETTIVI_SOLO.md](OBIETTIVI_SOLO.md).
Cicli I–II scritti per intero; dal III Primario con soglie **ancora**, Secondario e Terziario generati.
Dal XVI secolo il Califfato segue il destino della Persia (come la traccia online).

- **Partenza**: Baghdad, Luristan, Bassora (sciita). A un passo Mosul, Deir ez-Zor, Ha'il,
  Fars, Isfahan; a due la Siria, Aleppo, l'Arabia (Hegiaz e Transgiordania **sciiti**: i Fatimidi).
- **Vicini che nascono**: i **Selgiuchidi** al turno ~9, a due passi (Tabriz, Urmia, Diyarbakır).
- **Risorse raggiungibili**: Argilla 0 (Luristan) · Pietra 1 (Deir ez-Zor) · Grano 1 (Ha'il) ·
  Bestiame 2 (Diyarbakır, Kerman). **Niente Legno** (il più vicino è a Balkh, 4 passi): niente
  scorte di Legno; barca dal ciclo II–III col Legno del Mercato, Fortezza dal IV, flotte dal VI.
- **Eventi che lo toccano**: la **Prima Crociata** arriva su Aleppo (data mobile, turno ~11):
  la mira contro i crociati è **obbligatoria** nel ciclo in cui sbarcano; l'**Orda Mongola** se
  tocca i suoi confini; la Peste (XIV).
- **Lotte di fede**: contro gli **sciiti** fatimidi (per confessione) per le Città Sante; contro
  i **cristiani** crociati in Terra Santa.

---

## Secolo XI (1000–1099) · ciclo I · "Il Califfo e i Buyidi"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Sbocco sul Mediterraneo** | la Siria, porta dell'Occidente | possiedi Siria e Aleppo (`province`) | due passi a ovest, verso i Bizantini |
| **Le Città Sante** | i Fatimidi tengono La Mecca e Medina | **fede**: strappa agli sciiti Hegiaz e Transgiordania, anche neutrali (NUOVO `conquisteFede` per confessione) | nel deserto |
| **La Persia dei Buyidi** | gli emiri persiani a Baghdad | possiedi Isfahan, Fars e Iraq persiano (`province`) | e il Fars ha l'Argilla |
| **L'arrivo dei Turchi** | i Selgiuchidi entrano a Baghdad (1055) | tieni ogni provincia di confine con almeno 4 uomini (`guarnigioniConfine`) | **difesa**: nascono a due passi |

- Secondari: *Le vie del Califfo* (3 tipi collegati: l'Argilla più Deir ez-Zor e Ha'il) · *La Casa della Saggezza* (Popolarità 3) · *I ghulam* (4 uomini in 5 province).
- Terziari: *Il suq di Baghdad* (un Mercato) · *Il dinaro del Califfo* (800 monete).

## Secolo XII (1100–1199) · ciclo II · "Contro i Franchi"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La lotta ai Crociati** *(gancio)* | Zengi riprende Edessa (1144) | **fede**: strappa ai cristiani una provincia di Terra Santa (NUOVO `conquisteFede`, SET HOLY_LAND) — **obbligatoria** se la crociata è sbarcata | contro un'oste venuta dal mare |
| **Nur ad-Din** | la Siria unita contro i Franchi | possiedi Siria, Aleppo e Libano con almeno 5 uomini ciascuna | conquistare e restare |
| **an-Nasir** | il Califfo torna sovrano in Iraq e Persia | possiedi 3 province della Persia occidentale (`regione` PERSIA_OVEST) | contro i Selgiuchidi |
| **I sultani selgiuchidi** | il Califfo prigioniero dei Turchi | tieni Mosul e Baghdad con almeno 6 uomini ciascuna (`province` + guarnigione) | **difesa** del cuore |

- Secondari: *Lo splendore del Califfo* (Popolarità 3) · *Le carovane del deserto* (6 province collegate) · *Le sentinelle d'Oriente* (5 uomini in 4 province).
- Terziari: *La madrasa Nizamiyya* (una miglioria) · *Il mercato di Bassora* (un secondo Mercato) · *La seconda Città* (una Città).

## Secolo XIII (1200–1299) · ciclo III · "Baghdad 1258"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Baghdad 1258** *(gancio)* | i Mongoli saccheggiano Baghdad | se l'Orda tocca i tuoi confini: tieni Baghdad con almeno 12 uomini — **obbligatoria**; altrimenti possiedi 3 province della Persia orientale | **difesa** contro l'Orda |
| **La vittoria dell'Islam** | Hattin (1187) e la fine degli Stati crociati (1291) | **fede**: nessuna provincia cristiana in Terra Santa (`regioneSenzaFede` HOLY_LAND) | tutta la regione |
| **Le Città Sante** | il Califfo custode del pellegrinaggio | possiedi Hegiaz, Negd e Ha'il (`province`) | il deserto d'Arabia |
| **Il Golfo** | Hormuz e la via delle spezie | possiedi Fars, Laristan e Kerman (`province`) | verso est |

- Titoli: *Le carovane di Baghdad* · *L'estensione del Califfato* · *Al-Mustansiriyya* · *I mamelucchi*.

## Secolo XIV (1300–1399) · ciclo IV · "Il Califfato e le Città Sante"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Il custode delle Città Sante** | il Califfo e il pellegrinaggio | possiedi 4 province dell'Arabia (`regione` ARABIA_INTERA) | il deserto più largo |
| **Tabriz** | la capitale degli Ilkhanidi | possiedi Tabriz, Urmia e Azerbaigian (`province`) | contro i Turchi |
| **Il Sinai** | la via del Cairo | possiedi Sinai e Basso Egitto (`province`) | verso l'Africa |
| **Tamerlano** | Baghdad saccheggiata (1393, 1401) | tieni il confine orientale con almeno 8 uomini a provincia (`guarnigioniConfine`) | **difesa**, mentre la Peste uccide |

- Titoli: *La Peste a Baghdad* · *Le mura di Baghdad* · *Le carovane di Hormuz* · *Ibn Battuta*.

## Secolo XV (1400–1499) · ciclo V · "La Persia in armi" (un teatro intero)

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La Persia** | dall'Iraq al Khorasan | possiedi 6 delle 7 province di Persia (`regione` PERSIA) | un teatro intero |
| **Le Montoni Bianchi** | gli Aq Qoyunlu fra Anatolia e Persia | possiedi Erzurum, Diyarbakır e Trebisonda (`province`) | contro i Turchi |
| **L'Arabia del Sud** | Yemen e Oman | possiedi Negd, Yemen e Oman (`regione` ARABIA) | in fondo alla penisola |
| **Il confine turco** | Ottomani e Turcomanni | tieni il confine nord-occidentale con almeno 8 uomini a provincia | **difesa** |

- Titoli: *La pace armata* · *Una città in Arabia* · *I miniatori di Herat* · *La via della seta*.

## Secolo XVI (1500–1599) · ciclo VI · "I Safavidi"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Cialdiran** | la sconfitta contro gli Ottomani (1514) | tieni Tabriz e Urmia con almeno 10 uomini ciascuna | **difesa** |
| **Baghdad contesa** | gli Ottomani prendono Baghdad (1534) | tieni Baghdad, Mosul e Bassora con almeno 8 uomini ciascuna (`regioneGuarnigioni` MESOPOTAMIA) | **difesa** del cuore |
| **Il Khorasan** | Herat e Mashhad contro gli Uzbeki | possiedi 4 province della Persia orientale (`regione` PERSIA_EST) | verso est |
| **Il Golfo d'Oman** | i porti del Golfo, per mare | possiedi Oman e Abu Dhabi, via mare (Legno dal Mercato) | serve una flotta senza Legno |

- Titoli: *La fede sciita* · *Le pietre per Isfahan* · *Le vie del bazar* · *Shah Abbas*.

## Secolo XVII (1600–1699) · ciclo VII · "Isfahan"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Hormuz** | Shah Abbas e gli Inglesi cacciano i Portoghesi (1622) | possiedi Laristan e Fars con almeno 8 uomini ciascuna; se il Portogallo ha basi nel Golfo, strappagliele | sul mare |
| **Baghdad ripresa** | la riconquista del 1623 | possiedi tutta la Mesopotamia (`regione` MESOPOTAMIA) | contro chi la tiene |
| **Lo sbarco in Anatolia** | la frontiera occidentale | possiedi 3 province d'Anatolia (`regione` ANATOLIA) | contro i Turchi |
| **Il Caucaso** | Georgia, Armenia, Azerbaigian | tieni Georgia, Armenia e Azerbaigian con almeno 8 uomini ciascuna | **difesa** dei passi |

- Titoli: *Isfahan, metà del mondo* · *Il regno che si governa* · *La piazza dello Scià* · *La seta*.

## Secolo XVIII (1700–1799) · ciclo VIII · "Nadir Shah"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Nadir Shah** | il conquistatore riunisce la Persia (1736) | tieni ogni confine con almeno 10 uomini a provincia (`guarnigioniConfine`) | **difesa** |
| **La marcia su Costantinopoli** | storia possibile | possiedi Hudavendigar e una seconda provincia d'Anatolia occidentale | il cuore turco |
| **Il Bahrein** | preso nel 1753 | possiedi una provincia del Golfo via mare con almeno 6 uomini | sul mare |
| **Il Caucaso del Nord** | Daghestan e Kuban' | possiedi Daghestan, Stavropol' e Kuban' (`province`) | contro la Russia |

- Titoli: *Ogni confine armato* · *Il bazar ben fornito* · *Le casse dello Scià* · *Karim Khan*.
