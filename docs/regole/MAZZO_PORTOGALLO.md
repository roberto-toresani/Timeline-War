# Mazzo del single player — Regno di Portogallo (bozza 2026-12-09)

Stile della [Castiglia](MAZZO_CASTIGLIA.md), regole in [OBIETTIVI_SOLO.md](OBIETTIVI_SOLO.md).

- **Nasce** al turno ~11 (data mobile): Beira, Estremadura, Alentejo (sunnita), con 2.000
  monete e 3 Legno in magazzino. Il mazzo parte dal **secolo XII (ciclo II)**; cicli II–III
  scritti per intero, dal IV soglie **ancora** e Secondario e Terziario generati.
- A un passo: Galizia (cristiana, neutrale), **Castiglia** (la provincia di Castiglia), Badajoz e
  Andalusia (sunnite). È stretto fra Castiglia e Mori: per questo guarda al **mare**.
- **Risorse raggiungibili**: Argilla 0 (Estremadura) · Pietra 1 (ma è la Castiglia: va presa
  o comprata) · Grano 2 (Toledo). **Lontano**: Bestiame 3. **Niente Legno**: i 3 di partenza
  bastano per una barca; poi Legno dal Mercato (barche dal ciclo II–III, flotte dal VI).
  Fra tutti è il regno che **deve** commerciare: il Mercato è quasi sempre il primo Terziario.
- **Lotte di fede**: contro i **musulmani** in Iberia e in Marocco (la Reconquista, Ceuta,
  Alcácer Quibir).

---

## Secolo XII (1100–1199) · ciclo II · "Afonso Henriques"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Ourique e Lisbona** | la vittoria del 1139 e Lisbona presa coi crociati (1147) | **fede**: strappa all'Islam Badajoz e Andalusia (NUOVO `conquisteFede`) | il Sud, contro chi arriva dal Marocco |
| **La Galizia** | Afonso contro il re di León | possiedi la Galizia con almeno 5 uomini (`provincia`) | contro la Castiglia, che la vuole |
| **Zamora** | la Castiglia riconosce il regno (1143) | tieni ogni provincia di confine con almeno 5 uomini (`guarnigioniConfine`) | **difesa** del regno appena nato |
| **Silves** | la presa del 1189 con la flotta dei crociati | possiedi Granada o Andalusia con almeno 5 uomini (`regioneGuarnigione` ANDALUS) | lontano, sulla costa del Sud |

- Secondari: *Le terre del Tago* (collega Toledo e 4 province) · *Il re fondatore* (Sicurezza 3) · *Gli ordini militari* (4 uomini in 4 province).
- Terziari: *Il mercato di Lisbona* (un Mercato) · *La prima caravella* (una barca, col Legno di partenza).

## Secolo XIII (1200–1299) · ciclo III · "L'Algarve"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **L'Algarve** | Afonso III completa la Reconquista portoghese (1249) | **fede**: strappa all'Islam 2 province del Sud iberico (NUOVO `conquisteFede`, SET ANDALUS) | contro i Mori |
| **Las Navas** | i Portoghesi con la Castiglia (1212) | possiedi Toledo (`provincia`) | e lì c'è il Grano |
| **Alcañices** | il confine fissato con la Castiglia (1297) | tieni il confine con la Castiglia con almeno 6 uomini a provincia | **difesa** |
| **La flotta di Dinis** | la marina reale e i Genovesi (1317) | tieni 3 province costiere con almeno 5 uomini ciascuna (`guarnigioniCostiere`) | **difesa** del mare |

- Secondari: *Il re poeta* (Popolarità 3) · *L'università di Coimbra* (Benessere 3) · *Le pinete di Leiria* (6 province collegate).
- Terziari: *Il porto di Lisbona* (2 barche, Legno dal Mercato) · *La cattedrale di Lisbona* (una miglioria).

## Secolo XIV (1300–1399) · ciclo IV · "Aljubarrota"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Aljubarrota** | la vittoria sulla Castiglia (1385) | tieni Beira, Estremadura e Alentejo con almeno 8 uomini ciascuna | **difesa** |
| **La corona di Castiglia** | Ferdinando I pretende il trono (1369) | possiedi Galizia e Castiglia (`province`) | storia possibile |
| **Le Canarie** | le prime spedizioni atlantiche (1341) | esegui una conquista navale sulla costa africana (`conquisteNavali`) | in mare aperto |
| **Il Salado** | i Portoghesi al Río Salado (1340) | **fede**: strappa all'Islam una provincia dello Stretto (NUOVO `conquisteFede`, SET STRETTO) | oltre lo Stretto |

- Titoli: *La Peste a Lisbona* · *Il trattato di Windsor* · *Le leggi delle sesmarias* · *I mercanti di Porto*.

## Secolo XV (1400–1499) · ciclo V · "Enrico il Navigatore"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Ceuta e Tangeri** | presa di Ceuta (1415) e Tangeri (1471) | **fede**: strappa all'Islam Al-Rif e Fez (NUOVO `conquisteFede`) | in Marocco |
| **La costa d'Africa** | Capo Bojador, il Senegal, la Guinea | possiedi 2 province della costa africana fra Mauritania, Senegal, Gambia e Guinea, via mare | e in Guinea c'è il Legno |
| **Toro** | la guerra di successione castigliana (1475–79) | tieni il confine con la Castiglia con almeno 8 uomini a provincia | **difesa** |
| **Arzila** | le piazze del Marocco atlantico | possiedi il Marocco interno con almeno 6 uomini | conquistare e restare |

- Titoli: *Sagres* · *La caravella* · *Il capo di Buona Speranza* · *Il tesoro di Guinea*.

## Secolo XVI (1500–1599) · ciclo VI · "L'impero dei mari"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Goa** | Albuquerque prende Goa (1510) | possiedi 2 province delle Indie (`regione` INDIE, via mare) | la rotta più lunga del gioco |
| **Il Brasile** | Cabral sbarca (1500) | possiedi 3 province del Sudamerica (`regione` AMERICA_SUD) | un oceano intero |
| **Alcácer Quibir** | re Sebastiano in Marocco (1578) | **fede**: strappa all'Islam 2 province del Maghreb (NUOVO `conquisteFede`) | nella realtà finì in disastro |
| **Il 1580** | l'unione con la Spagna | tieni Beira, Estremadura e Alentejo con almeno 8 uomini ciascuna | **difesa** dell'indipendenza |

- Titoli: *Camões* · *La Casa da Índia* · *Il pepe di Calicut* · *I Gerolamini*.

## Secolo XVII (1600–1699) · ciclo VII · "La Restauração"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **La Restauração** | la rivolta contro la Spagna (1640) | tieni ogni confine con almeno 10 uomini a provincia (`guarnigioniConfine`) | **difesa** |
| **Il Brasile olandese** | la riconquista di Recife (1654) | possiedi 5 province del Sudamerica (`regione` AMERICA_SUD) | contro chi ci è arrivato prima |
| **L'Angola** | la riconquista di Luanda (1648) | possiedi Angola settentrionale e meridionale (`province`, via mare) | in Africa |
| **Le Indie** | contro Olandesi e Inglesi | tieni le province delle Indie con almeno 6 uomini ciascuna | **difesa** oltremare |

- Titoli: *I Braganza* · *Lo zucchero del Brasile* · *Il vino di Porto* · *La Compagnia del Brasile*.

## Secolo XVIII (1700–1799) · ciclo VIII · "L'oro del Brasile"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Minas Gerais** | la corsa all'oro (dal 1693) | possiedi Minas Gerais e Goiás, con una Città (`tutti`: `province` + `cittaRegione`) | nell'interno del Brasile |
| **Il Mozambico** | le basi dell'Africa orientale | possiedi Mozambico e Zanzibar (`province`, via mare) | il Capo da doppiare |
| **La guerra fantastica** | la Spagna invade (1762) | tieni ogni confine con almeno 10 uomini a provincia (`guarnigioniConfine`) | **difesa** |
| **Il Río de la Plata** | Colonia do Sacramento contesa | possiedi Uruguay e Rio Grande do Sul (`province`) | contro la Spagna |

- Titoli: *Il terremoto di Lisbona* · *Pombal* · *Mafra* · *L'oro del Brasile*.
