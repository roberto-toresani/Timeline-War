# Mazzo del single player — Regno di Castiglia (bozza 2026-12-09)

Primo mazzo completo, per fissare lo stile prima degli altri 12. Regole in
[OBIETTIVI_SOLO.md](OBIETTIVI_SOLO.md). Soglie **indicative**: in partita le regola il
calibratore sulla fatica e sul cancello del ciclo.

- **Partenza**: Asturie, Navarra, Castiglia. L'Andalus (Toledo, Badajoz, Valencia, Andalusia,
  Granada, Alentejo) è musulmano e neutrale; i Mori partono in Maghreb (Orano, Costantina, Tunisia).
- **Vicini che nascono**: il Portogallo al turno ~11 (Beira, Estremadura, Alentejo, se libere).
- **Eventi che la toccano**: la Peste (turni ~35–40, secolo XIV).
- **Risorse raggiungibili** (passi via terra dalla partenza, mappa del gioco):
  Pietra 0 (Castiglia) · Grano 1 (Toledo) · Bestiame 1 (Aquitania) e 4 (Fez) ·
  Argilla 2 (Estremadura, dove nasce il Portogallo) · **Legno: nessuno** (il più vicino è
  l'Alvernia, cuore della Francia). Quindi **nessuna scorta di Legno, al massimo
  4 tipi collegati**, e niente barche al ciclo I; l'Argilla raccolta solo prendendo l'Estremadura.
  Il Legno e l'Argilla che mancano si comprano al **Mercato** (2:1), coi tempi della regola del commercio di `OBIETTIVI_SOLO.md`: 2–3 unità dal ciclo II–III, 4–6 dal IV, 8+ dal VI
  (una barca o una Città dal ciclo II–III, una Fortezza dal IV, un Veliero dal VI).
- Lo Stretto si passa **via terra** (Andalusia e Granada confinano con Al-Rif): il Maghreb
  non chiede navi.
- Ogni secolo: **4 mire di Primario** (almeno una di difesa), poi i **titoli** per
  Secondario e Terziario, che restano meccaniche comuni.
- **NUOVO** = template o regione da scrivere in `objectives.js`.

---

## Secolo XI (1000–1099) · ciclo I · "Le taifas"

Orizzonte: Iberia del nord (Galizia, Aragona, Catalogna), l'Andalus.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Toledo** | Alfonso VI entra a Toledo (1085) | **fede**: strappa all'Islam 3 province fra Toledo e l'Andalus, anche neutrali (NUOVO `conquisteFede`, SET ANDALUS) | la prima conquista fuori dal nord cristiano |
| **León e Castiglia** | Ferdinando I unisce le corone (1037) | possiedi Galizia, Aragona e Catalogna (`province`) | tre province in tre direzioni diverse |
| **Il Cid a Valencia** | Rodrigo Díaz prende Valencia (1094) | possiedi Valencia con almeno 5 uomini (`provincia`) | lontana dalla Capitale, sulla costa nemica |
| **Sagrajas** | gli Almoravidi sbarcano e vincono (1086) | tieni ogni provincia di confine con almeno 4 uomini (`guarnigioniConfine`) | **difesa**: il confine cresce a ogni conquista |

- Secondari: *Le strade di frontiera* (5 strade) · *Il Camino de Santiago* (3 tipi di risorse collegati) · *La repoblación* (4 uomini in 5 province).
- Terziari: *Le parias delle taifas* (800 monete in cassa) · *Il mercato di Burgos* (un Mercato).

## Secolo XII (1100–1199) · ciclo II · "Imperator totius Hispaniae"

Orizzonte: tutta l'Iberia. Nasce il Portogallo.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La crociata di Almería** | Alfonso VII con Genova e Pisa (1147) | **fede**: strappa all'Islam 3 province in Iberia (NUOVO `conquisteFede`, SET IBERIA) | il Sud è più difeso: arrivano gli Almohadi |
| **L'imperatore di Spagna** | Alfonso VII incoronato imperatore (1135) | possiedi 8 delle 13 province iberiche (`regione` IBERIA) | metà penisola, per terra |
| **Il Portucale** | Castiglia rivendica la contea ribelle di Afonso Henriques | possiedi Estremadura e Alentejo: prima che nasca il Portogallo, o strappandole a lui (`province`) | storia possibile: una corsa contro un regno che sta per sorgere |
| **Gli Ordini di Calatrava** | gli ordini militari tengono la frontiera; Alarcos (1195) | tieni ogni provincia di confine con l'Islam con almeno 5 uomini (`guarnigioniConfine`) | **difesa** |

- Secondari: *I fueros* (Popolarità 3) · *Le milizie dei concejos* (5 uomini in 4 province) · *Le strade del Tago* (6 province collegate).
- Terziari: *Il mercato di Toledo* (un Mercato) · *La cattedrale di Toledo* (una miglioria nella Capitale) · *Il tesoro di Toledo* (1.000 monete).

## Secolo XIII (1200–1299) · ciclo III · "Las Navas de Tolosa"

Orizzonte: l'Andalus, il Levante, la costa dello Stretto.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Las Navas de Tolosa** | la vittoria del 1212 apre il Sud | **fede**: strappa all'Islam 3 province dell'Andalus (NUOVO `conquisteFede`, SET ANDALUS) | i Mori ormai sono un regno vero |
| **Córdoba e Siviglia** | Ferdinando III prende Córdoba (1236) e Siviglia (1248) | possiedi Andalusia e Badajoz, l'Andalusia con almeno 6 uomini (`tutti`: `province` + guarnigione) | il cuore dell'Andalus, da tenere contro il Marocco |
| **Il Levante** | Valencia (1238) e Murcia (1243) | possiedi Valencia e l'Aragona, Valencia con almeno 6 uomini (`tutti`: `provincia` + `province`) | un secondo fronte, sul Mediterraneo |
| **La frontiera dei Merinidi** | le invasioni dal Marocco (1275) | tieni ogni provincia di confine con almeno 5 uomini (`guarnigioniConfine`) | **difesa**, mentre il Sud si allarga |

- Titoli per Secondario e Terziario (la richiesta la genera lo stato del regno): *La Mesta* · *Il Re Sapiente* · *Le Siete Partidas* · *La scuola di Toledo* · *La prima Città di frontiera* · *Il mercato di Siviglia*.
- Le soglie del Primario sono **ancore**: dal ciclo III le adatta lo stato del regno.

## Secolo XIV (1300–1399) · ciclo IV · "Lo Stretto"

Orizzonte: Granada, lo Stretto (Al-Rif, Fez), il Portogallo, la costa atlantica francese.
**La Peste cade in questo secolo.**

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Río Salado** | la vittoria del 1340 chiude lo Stretto ai Merinidi | **fede**: Al-Rif e Fez non devono restare musulmane (`regioneSenzaFede`, SET STRETTO) | oltre il mare, in Africa |
| **La guardia dello Stretto** | gli assedi di Algeciras e Gibilterra | tieni 3 province costiere del Sud con almeno 6 uomini ciascuna (`guarnigioniCostiere`) | **difesa** mentre la Peste uccide uomini |
| **Aljubarrota** | Giovanni I tenta la corona portoghese (1385) | strappa al Portogallo 2 province (`province` sulle sue terre) | storia possibile: nella realtà fallì |
| **La Rochelle** | Castiglia al fianco della Francia contro l'Inghilterra (1372) | possiedi 2 province fra Aquitania e Guienna (`regione` FRANCIA) | via terra oltre i Pirenei, in una guerra non tua |

- Titoli per Secondario e Terziario (la richiesta la genera lo stato del regno): *La Peste Nera* · *Le Hermandades* · *Il grano di Toledo* · *Il granaio di Siviglia* · *L'Alcázar di Siviglia* · *Il tesoro di Pietro il Crudele*.
- Le soglie del Primario sono **ancore**: dal ciclo III le adatta lo stato del regno.

## Secolo XV (1400–1499) · ciclo V · "I Re Cattolici" (un teatro intero)

Orizzonte: tutta l'Iberia, il Maghreb costiero, la Linguadoca.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Granada** | la caduta del 1492 | **fede**: nessuna provincia musulmana in tutta l'Iberia (`regioneSenzaFede`, SET IBERIA) | tutta la penisola, chiunque tenga le province |
| **Le corone unite** | Isabella e Ferdinando (1469) | possiedi 11 delle 13 province iberiche (`regione` IBERIA) | resta fuori solo il Portogallo |
| **Rossiglione e Cerdagna** | Ferdinando riprende le contee alla Francia (1493) | possiedi la Linguadoca con almeno 6 uomini (`provincia`) | **difesa** e conquista sul confine francese |
| **Melilla** | le piazze d'Africa (1497) | possiedi 2 province del Maghreb con almeno 5 uomini ciascuna (`regioneGuarnigioni` MAGHREB) | **difesa** oltremare, contro i Mori |

- Titoli per Secondario e Terziario (la richiesta la genera lo stato del regno): *Isabella la Cattolica* · *La Santa Hermandad* · *Le cañadas reali* · *La Mesta reale* · *Il Consiglio reale* · *Il tesoro di Granada*.
- Le soglie del Primario sono **ancore**: dal ciclo III le adatta lo stato del regno.

## Secolo XVI (1500–1599) · ciclo VI · "L'impero dove non tramonta il sole"

Orizzonte: le Americhe centrali, l'Italia, il Maghreb, il Mediterraneo.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Cortés** | la conquista del Messico (1519–21) | possiedi 2 province della Nuova Spagna, raggiunte per mare (`regione` AMERICA_CENTRO, `viaSea`) | serve un Veliero, e il legno la Castiglia non ce l'ha: 10 legno solo dal Mercato, al cambio 2:1 (vedi sotto) |
| **Pavia** | Carlo V batte la Francia e prende Milano (1525) | possiedi 2 province dell'Italia del Nord (`regione` ITALIA_NORD) | contro chi tiene la pianura padana |
| **Tunisi** | Carlo V prende Tunisi e La Goletta (1535) | **fede**: strappa all'Islam 2 province del Maghreb (NUOVO `conquisteFede`, SET MAGHREB) | il Maghreb dei Mori, a casa loro |
| **Lepanto** | la Lega Santa contro i Turchi (1571) | tieni 4 province costiere con almeno 8 uomini ciascuna (`guarnigioniCostiere`) | **difesa**: 32 uomini fermi sulle coste |

- Titoli per Secondario e Terziario (la richiesta la genera lo stato del regno): *Il Consiglio delle Indie* · *La Casa de Contratación* · *I tercios* · *La flotta delle Indie* · *L'Escorial* · *Il quinto reale*.
- Le soglie del Primario sono **ancore**: dal ciclo III le adatta lo stato del regno.

## Secolo XVII (1600–1699) · ciclo VII · "L'impero d'argento"

Orizzonte: Sudamerica, le Fiandre, i Pirenei, il Portogallo.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Le città del Perù** | Lima, Potosí e l'argento | possiedi 3 province del Sudamerica, con una Città fra esse (`tutti`: `regione` AMERICA_SUD + `cittaRegione`) | conquistare e restare, a un oceano di distanza |
| **Le Fiandre** | la guerra degli Ottant'anni | possiedi 3 province fra Fiandre e Paesi Bassi (NUOVO SET FIANDRE: Flanders, French_Low_Countries, Holland, Gelre) | in mezzo a Francia e Inghilterra |
| **La Restauração** | il Portogallo si ribella (1640) | tieni Beira, Estremadura e Alentejo con almeno 6 uomini ciascuna (`province` + guarnigione) | **difesa**; si estrae solo se le possiedi già |
| **La pace dei Pirenei** | la guerra con la Francia (1635–59) | tieni Catalogna, Aragona e Navarra con almeno 8 uomini ciascuna (`province` + guarnigione) | **difesa** del confine nord |

- Titoli per Secondario e Terziario (la richiesta la genera lo stato del regno): *L'Unión de Armas di Olivares* · *Il Siglo de Oro* · *La flotta dell'argento* · *La flotta d'argento* · *La fortezza di Cadice* · *Il tesoro di Potosí*.
- Le soglie del Primario sono **ancore**: dal ciclo III le adatta lo stato del regno.

## Secolo XVIII (1700–1799) · ciclo VIII · "I Borboni"

Orizzonte: l'Italia, il Maghreb, il Nord America, il Mediterraneo occidentale.

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Le Due Sicilie** | Carlo di Borbone a Napoli (1734) | possiedi 3 province fra Italia del Sud e Sicilia, con una Città (`tutti`: `regione` + `cittaRegione`) | un regno intero da tenere oltremare |
| **Gibilterra e Minorca** | l'assedio di Gibilterra e la presa di Minorca (1779–82) | tieni 4 province costiere con almeno 10 uomini ciascuna (`guarnigioniCostiere`) | **difesa**: 40 uomini sulle coste |
| **Orano** | la riconquista di Orano (1732) | **fede**: strappa all'Islam 2 province del Maghreb e tienile con almeno 6 uomini (NUOVO `conquisteFede` + guarnigione) | conquistare e restare |
| **La Florida e la Louisiana** | dalla Francia (1763) e dall'Inghilterra (1783) | possiedi 2 province del Nord America, raggiunte per mare (`regione` AMERICA, `viaSea`) | un terzo oceano, contro Inglesi e Francesi |

- Titoli per Secondario e Terziario (la richiesta la genera lo stato del regno): *Le riforme di Carlo III* · *Le intendenze* · *Le Reali Fabbriche* · *La Real Armada* · *Il Banco di San Carlo* · *Una Città nelle Americhe*.
- Le soglie del Primario sono **ancore**: dal ciclo III le adatta lo stato del regno.

---

## Cosa serve di nuovo nel codice (solo per questo mazzo)

| cosa | dove si usa |
|---|---|
| template `conquisteFede` (province strappate a un'altra fede; opzione "anche neutrali") | XI, XII, XIII, XVI, XVIII |
| template `magazzino` (livello del magazzino) | XIV, XVIII |
| SET `FIANDRE`, SET `ITALIA_SUD_SICILIA` | XVII, XVIII |
| guarnigione minima su un elenco di province (oggi `province` non la chiede) | XVII |
| "si estrae solo se": condizione d'estrazione per mira (risorsa collegata, province già tue) | XIII, XVII |
| mire d'oltremare (Americhe, Italia per mare): fatica col legno comprato al Mercato | XVI, XVII, XVIII |
