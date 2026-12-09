# Mazzo del single player — Regno di Francia (bozza 2026-12-09)

Stile della [Castiglia](MAZZO_CASTIGLIA.md), regole in [OBIETTIVI_SOLO.md](OBIETTIVI_SOLO.md).
Cicli I–II scritti per intero; dal III Primario con soglie **ancora**, Secondario e Terziario generati.

- **Partenza**: Maine-Angiò, Orléans, Alvernia-Limosino, nel mezzo di una Francia cristiana e
  neutrale (Normandia, Bretagna, Poitou, Piccardia, Borgogna, Guienna, Rodano, Linguadoca a un passo).
- **Risorse raggiungibili**: Legno 0 (Alvernia) · Pietra 1 (Piccardia) · Bestiame 2 (Aquitania).
  **Lontane**: Argilla 3 (Lorena), Grano 3 (Toledo, in Spagna) e 4 (Ruhr, verso l'Impero).
  Quindi: **niente scorte di Grano** finché non ne prende una provincia; la **Città** chiede 2 Argilla: dalla
  Lorena o dal Mercato, dal ciclo II; al massimo **3 tipi collegati** all'inizio.
- Il Legno c'è: le navi si possono chiedere presto.
- **Eventi che la toccano**: la **Prima Crociata** (raduno su una costa mediterranea, data mobile
  attorno al turno 11: la mira di raduno è **obbligatoria** nel ciclo che la precede); la Peste (XIV).
- **Lotte di fede**: le crociate (Iberia, Terra Santa, Tunisi); dal XVI gli **Ugonotti**
  (NUOVO `conquisteFede` per confessione).

---

## Secolo XI (1000–1099) · ciclo I · "L'appello di Clermont"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La Prima Crociata** *(gancio)* | Urbano II predica a Clermont (1095) | raduna 10 uomini su una costa mediterranea: Provenza, Linguadoca o Rodano (`regioneGuarnigione` MED_FR) — **obbligatoria** se la crociata cade all'inizio del ciclo dopo | uomini lontani da casa nel primo secolo |
| **Il dominio reale** | i Capetingi contro i grandi feudi | possiedi 6 province fra Normandia, Bretagna, Piccardia, Borgogna, Poitou e Guienna (`regione` FRANCIA) | sei conquiste in dieci turni |
| **Barbastro** | i cavalieri francesi in Spagna, la crociata del 1064 | **fede**: strappa all'Islam una provincia in Iberia, anche neutrale (NUOVO `conquisteFede`, SET IBERIA) | tre passi oltre i Pirenei |
| **La Normandia di Guglielmo** | il duca più forte del re | tieni ogni provincia di confine con almeno 4 uomini (`guarnigioniConfine`) | **difesa**: il confine si allunga a ogni conquista |

- Secondari: *Le fiere di Champagne* (3 tipi collegati: serve prendere Piccardia e Aquitania) · *La Pace di Dio* (Sicurezza 3) · *I castellani* (4 uomini in 6 province).
- Terziari: *Il mercato di Parigi* (un Mercato) · *Il tesoro di Saint-Denis* (800 monete).

## Secolo XII (1100–1199) · ciclo II · "Oltremare"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Gli Stati crociati** | il principato d'Antiochia, la contea di Tripoli | difendi Aleppo con almeno 8 uomini (`provincia`) — si estrae solo se la crociata è partita | tenere una provincia lontanissima |
| **Contro i Plantageneti** | Luigi VII e Filippo Augusto contro Enrico II | strappa all'Inghilterra 2 province sul continente; se non ne ha, possiedi Normandia e Guienna (`province`) | contro un regno vero, o contro il tempo |
| **La Seconda Crociata** | Luigi VII in Oriente (1147) | **fede**: strappa all'Islam una provincia in Terra Santa (NUOVO `conquisteFede`, SET HOLY_LAND) | per mare, contro chi tiene la Siria |
| **La frontiera dell'Impero** | Bouvines si prepara: Fiandre e Champagne contese | tieni ogni provincia di confine con almeno 5 uomini (`guarnigioniConfine`) | **difesa** su due regni |

- Secondari: *Suger e il re* (Popolarità 3) · *Le strade dei Capetingi* (6 province collegate) · *I baroni fedeli* (5 uomini in 5 province).
- Terziari: *Il gotico di Saint-Denis* (una miglioria) · *Il porto di Marsiglia* (una barca) · *La prima Città* (una Città: Argilla dalla Lorena o dal Mercato).

## Secolo XIII (1200–1299) · ciclo III · "Bouvines e il Midi"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Bouvines** | Filippo Augusto batte Impero, Inghilterra e Fiandre (1214) | possiedi Normandia e Fiandre (`province`) | i due nemici insieme |
| **Il Midi** | la crociata albigese (1209–29) porta il Sud al re | possiedi Linguadoca e Provenza con almeno 6 uomini ciascuna (`province` + guarnigione) | il Sud, lontano da Parigi |
| **San Luigi oltremare** | Damietta (1249) e Tunisi (1270) | **fede**: strappa all'Islam una provincia d'Egitto o del Maghreb (NUOVO `conquisteFede`, via mare) | lo sbarco più lungo del secolo |
| **Le marche del regno** | i confini con l'Impero e l'Aragona | tieni ogni provincia di confine con almeno 6 uomini (`guarnigioniConfine`) | **difesa** |

- Titoli: *Il regno di San Luigi* · *La Sainte-Chapelle* · *Il Parlamento di Parigi* · *Le fiere di Champagne* · *La Sorbona*.

## Secolo XIV (1300–1399) · ciclo IV · "I Valois"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Crécy e Poitiers** | le due grandi sconfitte (1346, 1356) | tieni Normandia e Piccardia con almeno 8 uomini ciascuna (`province` + guarnigione) | **difesa** contro chi sbarca |
| **Du Guesclin** | Carlo V riprende quasi tutto agli Inglesi | possiedi Guienna e Poitou (`province`) | contro l'Inghilterra sul continente |
| **Avignone** | il Papa in Provenza (1309–77) | possiedi Provenza e Rodano con almeno 6 uomini ciascuna (`province` + guarnigione) | tenere la città del Papa |
| **Roosebeke** | Carlo VI schiaccia le Fiandre (1382) | possiedi Fiandre e Paesi Bassi francesi (`province`) | le città più ricche d'Europa |

- Titoli: *La Morte Nera a Parigi* · *La Bastiglia di Carlo V* · *Gli Stati Generali* · *Il franco d'oro* · *La biblioteca del Louvre*.

## Secolo XV (1400–1499) · ciclo V · "Cacciare l'inglese" (un teatro intero)

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Giovanna d'Arco** | Orléans (1429), Castillon (1453) | possiedi tutte e 7 le province della Francia del Nord (`regione` NORMANDY_FR) | un teatro intero |
| **Nancy** | muore Carlo il Temerario, la Borgogna torna al re (1477) | possiedi Borgogna, Franca Contea e Lorena (`province`) | contro l'Impero |
| **Carlo VIII in Italia** | la discesa del 1494 | possiedi 2 province dell'Italia del Nord (`regione` ITALIA_NORD) | oltre le Alpi |
| **La guerra del Bene Pubblico** | i principi contro Luigi XI (1465) | tieni 8 province con almeno 5 uomini ciascuna (`guarnigioni`) | **difesa** dall'interno |

- Titoli: *Il regno che si rialza* · *L'esercito permanente* · *La Prammatica Sanzione* · *Il tesoro per l'Italia*.

## Secolo XVI (1500–1599) · ciclo VI · "L'Italia e gli Ugonotti"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Marignano** | Francesco I prende Milano (1515) | possiedi Lombardia, Piemonte e una terza provincia del Nord Italia (`regione` ITALIA_NORD) | l'Impero la vuole uguale |
| **Le guerre di religione** | la notte di San Bartolomeo (1572) | **fede**: strappa ai protestanti 2 province (NUOVO `conquisteFede` per confessione) — solo se la Francia resta cattolica e la Riforma è arrivata | contro i tuoi stessi sudditi |
| **I Tre Vescovati** | Metz, Toul e Verdun (1552) | possiedi Lorena e Alsazia-Lorena (`province`) | contro l'Impero |
| **Pavia** | Francesco I prigioniero (1525) | tieni ogni provincia di confine con almeno 8 uomini (`guarnigioniConfine`) | **difesa** su Spagna e Impero |

- Titoli: *Il castello di Chambord* · *Jacques Cartier* · *L'Editto di Nantes* · *Il collegio di Francia* · *Il tesoro per le guerre*.

## Secolo XVII (1600–1699) · ciclo VII · "Il Re Sole"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La Nuova Francia** | Québec (1608), Montréal (1642) | possiedi 2 province del Nord America, con una Città (`tutti`: `regione` AMERICA + `cittaRegione`) | un oceano e gli Inglesi |
| **Il Reno** | i "confini naturali" di Richelieu e Luigi XIV | possiedi Renania, Fiandre, Piccardia e Alsazia-Lorena (`tutti`: `regione` RENO + `provincia`) | contro l'Impero |
| **Rocroi** | la Spagna invade dal Nord (1643) | tieni Piccardia, Champagne e Paesi Bassi francesi con almeno 8 uomini ciascuna | **difesa** |
| **La revoca dell'Editto** | Luigi XIV caccia gli Ugonotti (1685) | **fede**: nessuna provincia protestante in Francia (`regioneSenzaFede` per confessione) — solo se la Riforma è arrivata; altrimenti Sicurezza e guarnigioni | tutto il regno |

- Titoli: *Versailles* · *Colbert* · *Vauban* · *L'Accademia* · *La Compagnia delle Indie Orientali*.

## Secolo XVIII (1700–1799) · ciclo VIII · "Le colonie"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La Louisiana** | La Nouvelle-Orléans (1718) | possiedi 3 province del Nord America (`regione` AMERICA) | contro Inghilterra e Spagna |
| **Dupleix** | Pondichéry e il sogno indiano (1740–54) | possiedi 2 province delle Indie (`regione` INDIE, via mare) | il mare più lungo |
| **La Corsica** | comprata a Genova e conquistata (1768) | possiedi la Corsica con almeno 6 uomini | sbarco su un'isola |
| **Fontenoy** | la frontiera delle Fiandre (1745) | tieni Fiandre, Piccardia e Paesi Bassi francesi con almeno 10 uomini ciascuna | **difesa** |

- Titoli: *L'Enciclopedia* · *I fisiocratici* · *Il buon governo* · *Le compagnie commerciali* · *Le strade dei Ponts et Chaussées*.
