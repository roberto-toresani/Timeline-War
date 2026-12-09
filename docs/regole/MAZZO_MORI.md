# Mazzo del single player — Emirato dei Mori (bozza 2026-12-09)

Secondo mazzo, stesso stile della [Castiglia](MAZZO_CASTIGLIA.md). Regole in
[OBIETTIVI_SOLO.md](OBIETTIVI_SOLO.md). Soglie **indicative**.

- **Partenza**: Tunisia, Costantina, Orano. Tutt'intorno province **sunnite neutrali**
  (Tripoli, Marocco interno, Al-Rif, Sahara); a 2 passi Fez, Marrakech, l'Andalusia e Granada
  (lo Stretto si passa via terra). L'**Egitto è sciita** (i Fatimidi), il **Sahel animista**.
- **Risorse raggiungibili**: Grano 0 (Tunisia) · Pietra 0 (Costantina) · Bestiame 2 (Fez).
  **Niente Legno né Argilla**: il Legno più vicino è in Guinea, l'Argilla nell'Alto Egitto
  (4 passi) o in Estremadura. Quindi:
  - al massimo **3 tipi collegati** finché non prende l'Alto Egitto;
  - una **Città** (2 Argilla dal Mercato) si può chiedere dal ciclo II–III;
  - una **barca** (3 Legno dal Mercato) dal ciclo II–III, una Fortezza dal IV, flotte e Velieri
    dal VI (regola del commercio di `OBIETTIVI_SOLO.md`: 2–3 unità dal ciclo II–III, 4–6 dal IV, 8+ dal VI).
- **Vicini che nascono**: il Portogallo al turno ~11, oltre lo Stretto.
- **Eventi che lo toccano**: la Peste (secolo XIV).
- Le **lotte di fede** dei Mori sono tre: contro i **cristiani** in Iberia e nei presidi
  d'Africa, contro gli **sciiti** d'Egitto (Almohadi e Saladino contro i Fatimidi), contro
  gli **animisti** del Sahel (gli Almoravidi contro il Ghana).

---

## Secolo XI (1000–1099) · ciclo I · "Le vele degli Almoravidi"

Orizzonte: il Maghreb, lo Stretto, il Sahara, l'Andalus del sud, il Sahel occidentale.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Sagrajas** | Yusuf ibn Tashfin passa lo Stretto e batte Alfonso VI (1086) | possiedi Andalusia e Granada (`province`) | si arriva solo per Al-Rif: una strada stretta |
| **Marrakech** | gli Almoravidi fondano Marrakech (1070) e prendono Fez | possiedi Marocco interno, Fez e Marrakech (`province`) | verso ovest, lontano da Tunisi |
| **La guerra al Ghana** | gli Almoravidi contro l'impero del Ghana (1076) | **fede**: strappa agli animisti 2 province fra Mauritania e Mali, anche neutrali (NUOVO `conquisteFede`, NUOVO SET SAHEL) | deserto e distanze |
| **Mahdia** | Pisa e Genova saccheggiano Mahdia (1087) | tieni 3 province costiere con almeno 4 uomini ciascuna (`guarnigioniCostiere`) | **difesa** della costa |

- Secondari: *Le carovane del Sahara* (3 tipi di risorse collegati: il Bestiame è a Fez, 2 conquiste e le strade) · *La guardia di Kairouan* (Sicurezza 3) · *I ribat* (4 uomini in 4 province).
- Terziari: *Il suq di Tunisi* (un Mercato) · *Il dinaro almoravide* (800 monete).

## Secolo XII (1100–1199) · ciclo II · "Gli Almohadi"

Orizzonte: il Maghreb intero, l'Andalus, l'Egitto fatimide. Nasce il Portogallo.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Alarcos** | gli Almohadi battono la Castiglia (1195) | **fede**: strappa ai cristiani 2 province in Iberia (NUOVO `conquisteFede`, SET IBERIA) | contro un regno vero, oltre lo Stretto |
| **L'unità del Maghreb** | Abd al-Mumin unisce il Nordafrica da Marrakech a Tripoli (1160) | possiedi tutte e 5 le province del Maghreb (`regione` MAGHREB) | tutta la costa, da tenere |
| **La fine dei Fatimidi** | Saladino chiude il califfato sciita del Cairo (1171) | **fede**: strappa agli sciiti 2 province d'Egitto (NUOVO `conquisteFede` per confessione, SET EGYPT) | storia possibile: lo fece l'Egitto, non il Maghreb |
| **La frontiera del Tago** | gli Almohadi tengono l'Andalus contro Castiglia e Portogallo | tieni ogni provincia di confine con almeno 5 uomini (`guarnigioniConfine`) | **difesa** su due regni cristiani |

- Secondari: *Averroè a Cordova* (Popolarità 3) · *Le strade dell'Atlante* (5 strade) · *I masmuda* (5 uomini in 4 province).
- Terziari: *La Giralda* (una miglioria nella Capitale) · *Il suq di Siviglia* (un Mercato in Andalusia).

## Secolo XIII (1200–1299) · ciclo III · "Merinidi e Nasridi"

Orizzonte: l'Andalus, il Maghreb, l'Egitto.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La rivincita di Las Navas** | dopo il 1212 l'Andalus si sfalda | **fede**: strappa ai cristiani 2 province dell'Andalus (NUOVO `conquisteFede`, SET ANDALUS) | la Castiglia ormai è forte |
| **Granada nasride** | il regno di Granada resiste dal 1238 | tieni Granada e Andalusia con almeno 6 uomini ciascuna (`province` + guarnigione) | **difesa** dell'ultimo Andalus |
| **L'Egitto** | Ayyubidi e Mamelucchi; l'Egitto come granaio dell'Islam | possiedi 3 province d'Egitto (`regione` EGYPT) | il deserto libico in mezzo |
| **La crociata di Tunisi** | San Luigi sbarca a Tunisi e muore (1270) | tieni Tunisia e Costantina con almeno 7 uomini ciascuna (`province` + guarnigione) | **difesa** del cuore dell'emirato |

- Titoli per Secondario e Terziario (la richiesta la genera lo stato del regno): *Le vie dell'oro sahariano* · *La disciplina mamelucca* · *I granai di Tunisi* · *La madrasa* · *Il suq di Fez*.
- Le soglie del Primario sono **ancore**: dal ciclo III le adatta lo stato del regno.

## Secolo XIV (1300–1399) · ciclo IV · "Lo Stretto e la Peste"

Orizzonte: il Maghreb, lo Stretto, l'Egitto, il Sahel. **La Peste cade in questo secolo.**

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **L'impero di Abu al-Hasan** | il sultano merinide unisce il Maghreb (1347) | possiedi le 5 province del Maghreb più Fez e Al-Rif (`tutti`: `regione` MAGHREB + `regione` STRETTO) | sette province, mentre la Peste uccide |
| **Gibilterra** | Río Salado (1340) e gli assedi dello Stretto | tieni Al-Rif e Andalusia (o Granada) con almeno 7 uomini ciascuna (`province` + guarnigione) | **difesa** del passaggio |
| **Il Cairo dei Mamelucchi** | l'Egitto più ricco del Mediterraneo | possiedi 4 province d'Egitto (`regione` EGYPT) | e lì c'è l'Argilla che manca |
| **L'oro di Mansa Musa** | il pellegrinaggio del 1324 rivela l'oro del Mali | possiedi Mali orientale e occidentale (`province`) | lontano, nel deserto |

- Titoli per Secondario e Terziario (la richiesta la genera lo stato del regno): *La Peste Nera* · *Ibn Khaldun* · *Le carovane* · *Il magazzino di Fez* · *Il tesoro merinide*.
- Le soglie del Primario sono **ancore**: dal ciclo III le adatta lo stato del regno.

## Secolo XV (1400–1499) · ciclo V · "Ceuta e Granada" (un teatro intero)

Orizzonte: lo Stretto, l'Andalus, l'Egitto e il Sinai, il Sahel.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Ceuta** | il Portogallo prende Ceuta (1415) e Tangeri (1471) | tieni Al-Rif, Fez e Marocco interno con almeno 6 uomini ciascuna (`regioneGuarnigioni`) | **difesa** contro chi arriva dal mare |
| **Salvare Granada** | la caduta del 1492 | **fede**: strappa ai cristiani 3 province in Iberia (NUOVO `conquisteFede`, SET IBERIA) | storia possibile: rovesciare la Reconquista |
| **Il Nilo e il Sinai** | l'Egitto mamelucco intero | possiedi tutto l'Egitto col Sinai (`regione` EGYPT_SINAI) | un teatro intero, 6 province |
| **Le rotte del sale** | Timbuctù, capitale del sapere e del sale | possiedi 4 province del Sahel (NUOVO SET SAHEL) | lontano, e il Songhai cresce |

- Titoli per Secondario e Terziario (la richiesta la genera lo stato del regno): *Le vie del bazar* · *I Wattasidi* · *I ribat della costa* · *Il porto di Alessandria* · *La moschea di al-Azhar*.
- Le soglie del Primario sono **ancore**: dal ciclo III le adatta lo stato del regno.

## Secolo XVI (1500–1599) · ciclo VI · "Corsari e sultani"

Orizzonte: il Maghreb, l'Iberia, il Sahel, le isole del Mediterraneo occidentale.
Dal ciclo VI: flotte e Velieri col Legno comprato al Mercato.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Alcácer Quibir** | la battaglia dei Tre Re: muore il re del Portogallo (1578) | **fede**: strappa ai cristiani 2 province fra Maghreb, Stretto e Iberia (NUOVO `conquisteFede`) | i presidi cristiani sono murati |
| **Tondibi** | il Marocco attraversa il Sahara e batte il Songhai (1591) | possiedi Timbuctù e Niger, Timbuctù con almeno 6 uomini (`tutti`: `province` + guarnigione) | la marcia più lunga del gioco |
| **Barbarossa** | i corsari prendono Algeri e Tunisi, assaltano le coste | esegui 2 conquiste navali (`conquisteNavali`, Legno dal Mercato) | serve una flotta senza avere il Legno |
| **Le reggenze** | Algeri, Tunisi e Tripoli contro la Spagna | tieni 4 province costiere con almeno 8 uomini ciascuna (`guarnigioniCostiere`) | **difesa**: 32 uomini sulla costa |

- Titoli per Secondario e Terziario (la richiesta la genera lo stato del regno): *Al-Mansur il Vittorioso* · *Il makhzen* · *I giannizzeri di Algeri* · *La qasba di Marrakech* · *La flotta dei rais* · *L'oro del Sudan*.
- Le soglie del Primario sono **ancore**: dal ciclo III le adatta lo stato del regno.

## Secolo XVII (1600–1699) · ciclo VII · "Moulay Ismail"

Orizzonte: il Maghreb, l'Egitto e la Libia, le isole.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Le piazze riprese** | Moulay Ismail riprende Larache, Mamora e Tangeri (1681–89) | **fede**: nessuna provincia cristiana in Maghreb e Stretto (`regioneSenzaFede`, SET MAGHREB + STRETTO) | chiunque le tenga |
| **L'esercito nero** | gli Abid al-Bukhari, 150.000 uomini | tieni ogni provincia di confine con almeno 8 uomini (`guarnigioniConfine`) | **difesa** di un confine lunghissimo |
| **Dal Nilo all'Atlante** | il Nordafrica musulmano da un capo all'altro | possiedi 8 province fra Egitto, Libia e Maghreb (NUOVO SET NORDAFRICA) | un impero intero |
| **I corsari di Salé** | i rais arrivano fino all'Islanda (1627) | possiedi un'isola fra Sicilia, Sardegna e Creta con almeno 6 uomini (`regioneGuarnigioni` ISLANDS + SICILIA_CRETA, via mare) | sbarcare e restare |

- Titoli per Secondario e Terziario (la richiesta la genera lo stato del regno): *La pace del sultano* · *Meknes splendente* · *I granai del Nilo* · *Meknes* · *Una Fortezza sulla costa* · *Il tesoro dell'Alawide*.
- Le soglie del Primario sono **ancore**: dal ciclo III le adatta lo stato del regno.

## Secolo XVIII (1700–1799) · ciclo VIII · "I bey e i dey"

Orizzonte: il Maghreb, l'Egitto, il Levante, le isole.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Orano** | Algeri riprende Orano alla Spagna (1792) | **fede**: strappa ai cristiani 2 province del Maghreb e tienile con almeno 6 uomini (NUOVO `conquisteFede` + guarnigione) | conquistare e restare |
| **Ali Bey al-Kabir** | il mamelucco d'Egitto invade la Siria (1771) | possiedi 2 province del Levante (`regione` LEVANT) | oltre il Sinai |
| **Napoleone in Egitto** | lo sbarco francese ad Alessandria (1798) | tieni le province d'Egitto con almeno 10 uomini ciascuna (`regioneGuarnigioni` EGYPT) | **difesa**: 40–50 uomini sul Nilo |
| **Il Mediterraneo dei rais** | i corsari tengono in scacco l'Europa | possiedi 2 isole fra Sicilia, Sardegna e Creta (via mare) | una flotta vera, col Legno comprato |

- Titoli per Secondario e Terziario (la richiesta la genera lo stato del regno): *Il buon governo del bey* · *Le vie del bazar* · *La pace armata* · *La flotta del dey* · *Il tesoro di Algeri* · *Una Città sul Nilo*.
- Le soglie del Primario sono **ancore**: dal ciclo III le adatta lo stato del regno.

---

## Cosa serve di nuovo nel codice (oltre a quel che chiede la Castiglia)

| cosa | dove si usa |
|---|---|
| `conquisteFede` per **confessione** (sciiti), non solo per famiglia | XII |
| `conquisteFede` contro gli **animisti neutrali** | XI |
| SET `SAHEL` (Mauritania, Mali occidentale e orientale, Timbuctù, Niger) | XI, XV, XVI |
| SET `NORDAFRICA` (Egitto + Libia + Maghreb) | XVII |
| guarnigione minima su un elenco di province | XIII, XIV, XVI |
