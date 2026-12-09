# Mazzo del single player — Sacro Romano Impero (bozza 2026-12-09)

Stile della [Castiglia](MAZZO_CASTIGLIA.md), regole in [OBIETTIVI_SOLO.md](OBIETTIVI_SOLO.md).
Cicli I–II scritti per intero; dal III Primario con soglie **ancora**, Secondario e Terziario generati.

- **Partenza**: Anhalt, Sassonia, Franconia, nel cuore di una Germania cristiana e neutrale
  (Baviera, Boemia, Slesia, Brandeburgo, Assia a un passo). Vicini veri: la **Polonia**
  (Grande Polonia, 2 passi) e l'**Ungheria** (Transdanubio, 3 passi).
- **Risorse raggiungibili**: Legno 0 (Anhalt) · Grano 2 (Ruhr) · Bestiame 2 (Moravia) ·
  Pietra 2 (Tirolo). **Lontana**: Argilla 3 (Lorena). La **Città** chiede 2 Argilla: dalla Lorena
  o dal Mercato, dal ciclo II; al massimo **4 tipi collegati** all'inizio,
  e ciascuno costa una conquista.
- Il Legno c'è, ma il mare è lontano: le navi servono solo sul Baltico e nel Mare del Nord.
- **Eventi che lo toccano**: la Peste (XIV); i Turchi (Selgiuchidi) se arrivano nei Balcani.
- **Lotte di fede**: i **pagani** di Prussia e Curlandia (le crociate del Nord); i **musulmani**
  nei Balcani se i Turchi ci arrivano; dal XVI la **Riforma** (NUOVO `conquisteFede` per confessione).

---

## Secolo XI (1000–1099) · ciclo I · "I ducati"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Il regno di Germania** | i Salici tengono insieme i ducati | possiedi le 7 province del cuore tedesco: Anhalt, Sassonia, Franconia, Baviera, Renania, Assia, Brandeburgo (`regione` GERMANIA) | quattro conquiste in quattro direzioni |
| **Il valico del Brennero** | la strada degli imperatori verso Roma | possiedi Baviera, Tirolo e Austria (`province`) | verso le Alpi, e lì c'è la Pietra |
| **La marca dell'Est** | Boemia e Slesia legate all'Impero | possiedi Boemia, Slesia e Moravia (`province`) | contro la Polonia che cresce |
| **Il confine magiaro** | il ricordo di Lechfeld, le marche contro l'Ungheria | tieni ogni provincia di confine con almeno 4 uomini (`guarnigioniConfine`) | **difesa** su due regni |

- Secondari: *Le vie del Reno* (3 tipi collegati: legno più due conquiste fra Ruhr, Moravia e Tirolo) · *Le strade imperiali* (5 strade) · *La pace del Re* (Sicurezza 3).
- Terziari: *Il mercato di Colonia* (un Mercato) · *Il tesoro dei Salici* (800 monete).

## Secolo XII (1100–1199) · ciclo II · "Barbarossa"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Barbarossa in Italia** | le discese del 1154–78 | possiedi 2 province fra Lombardia, Veneto, Romagna ed Emilia (`regione` ITALIA_FED) | oltre le Alpi, contro le città |
| **La crociata dei Venedi** | la crociata del Nord (1147) | **fede**: strappa ai pagani una provincia del Baltico, anche neutrale (NUOVO `conquisteFede`, SET BALTICO) | lontano, oltre la Polonia |
| **Enrico il Leone** | la spinta verso il Baltico, Lubecca (1159) | possiedi Holstein, Meclemburgo e Pomerania (`province`) | il primo sbocco al mare |
| **Legnano** | la Lega Lombarda batte l'imperatore (1176) | tieni Baviera e Tirolo con almeno 6 uomini ciascuna (`province` + guarnigione) | **difesa** dei passi alpini |

- Secondari: *Le città imperiali* (Popolarità 3) · *Le vie dell'Impero* (6 province collegate) · *I ministeriali* (5 uomini in 5 province).
- Terziari: *Il mercato di Lubecca* (un Mercato) · *Il duomo di Spira* (una miglioria) · *La prima Città* (una Città: Argilla dalla Lorena o dal Mercato).

## Secolo XIII (1200–1299) · ciclo III · "Federico II e i Teutonici"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Stupor mundi** | Federico II, re di Germania e di Sicilia | possiedi 4 province d'Italia, almeno una al Sud (`tutti`: `regione` ITALIA_FED + `regione` ITALIA_SUD) | tutta la penisola da attraversare |
| **L'Ordine Teutonico** | la conquista della Prussia (1230–83) | **fede**: strappa ai pagani Prussia orientale e Curlandia (NUOVO `conquisteFede`, SET BALTICO) | in mezzo c'è la Polonia |
| **La Lega Anseatica** | le città del Baltico tedesco | possiedi Holstein, Meclemburgo, Pomerania e Prussia occidentale (`province`) | tutta la costa |
| **Liegnitz** | i Mongoli in Slesia (1241) | tieni Slesia e Moravia con almeno 8 uomini ciascuna (`province` + guarnigione) | **difesa** del confine orientale |

- Titoli: *Le mura degli Asburgo* · *Il Sachsenspiegel* · *Le università* · *Le miniere di Kutná Hora* · *La Hansa*.

## Secolo XIV (1300–1399) · ciclo IV · "Carlo IV"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Praga** | Carlo IV fa di Praga la capitale dell'Impero | possiedi Boemia, Moravia e Slesia, con una Città in Boemia (`tutti`: `province` + `citta`) | il cuore d'Europa |
| **Marienburg** | lo Stato dell'Ordine sul Baltico | possiedi Prussia occidentale e orientale (`province`) | contro Polonia e Lituania |
| **Gli Svizzeri** | Morgarten (1315) | tieni Tirolo e Svizzera orientale con almeno 6 uomini ciascuna (`province` + guarnigione) | **difesa** in montagna |
| **Stralsund** | la Hansa piega la Danimarca (1370) | possiedi Holstein e Jutland (`province`) | verso il Nord |

- Titoli: *La Bolla d'Oro* · *La Peste Nera* · *L'università di Praga* · *Il ponte Carlo* · *I principi elettori*.

## Secolo XV (1400–1499) · ciclo V · "Gli Asburgo" (un teatro intero)

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Le terre ereditarie** | gli Asburgo e l'Austria | possiedi tutte e 6 le province d'Austria, Boemia e dintorni (`regione` AUSTRIA_EST) | un teatro intero |
| **L'eredità di Borgogna** | Massimiliano sposa Maria di Borgogna (1477) | possiedi Fiandre, Olanda, Vallonia e Franca Contea (`province`) | contro la Francia |
| **Belgrado** | Hunyadi ferma i Turchi (1456) | **fede**: strappa ai musulmani una provincia dei Balcani (NUOVO `conquisteFede`, SET BALCANI) — solo se i Turchi ci sono; altrimenti possiedi Serbia settentrionale e Bosnia | lontano, verso il Danubio |
| **Gli Ussiti** | cinque crociate respinte (1420–31) | tieni la Boemia con almeno 10 uomini (`provincia`) | **difesa** di una terra ribelle |

- Titoli: *Gutenberg* · *Il tesoro dei Fugger* · *La pace perpetua* · *La dieta di Worms*.

## Secolo XVI (1500–1599) · ciclo VI · "Carlo V"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Vienna 1529** | il primo assedio turco | tieni l'Austria con almeno 12 uomini (`provincia`) | **difesa** |
| **Pavia** | Carlo V batte la Francia (1525) | possiedi Lombardia e Piemonte (`province`) | contro la Francia |
| **La fede spezzata** | la Lega di Smalcalda e Mühlberg (1547) | **fede**: strappa ai protestanti 3 province di Germania (NUOVO `conquisteFede` per confessione) — solo se la Riforma è arrivata | contro i tuoi stessi principi |
| **Mohács** | l'eredità ungherese (1526) | possiedi 3 province d'Ungheria (`regione` PANNONIA) | contro l'Ungheria, o contro chi l'ha presa |

- Titoli: *La pace di Augusta* · *L'oro dei Fugger* · *Il Consiglio Aulico* · *Le cave imperiali* · *Le vie del commercio*.

## Secolo XVII (1600–1699) · ciclo VII · "I Trent'anni"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **L'Impero non si sfalda** | la guerra dei Trent'anni (1618–48) | tieni tutte e 7 le province del cuore tedesco con almeno 6 uomini ciascuna (`regioneGuarnigioni` GERMANIA) | **difesa**: 42 uomini |
| **Vienna 1683** | il secondo assedio turco | tieni Austria e Stiria con almeno 12 uomini ciascuna (`province` + guarnigione) | **difesa** |
| **Buda** | la Grande Guerra Turca (1686) | possiedi 4 province d'Ungheria (`regione` PANNONIA); se sono dei Turchi è una lotta di **fede** | il Danubio da risalire |
| **L'Alsazia contesa** | Luigi XIV si prende l'Alsazia | possiedi Alsazia-Lorena e Lorena (`province`) | contro la Francia |

- Titoli: *La pace di Vestfalia* · *Il tesoro per l'Oriente* · *Le pietre per l'ultima difesa* · *Il barocco di Vienna*.

## Secolo XVIII (1700–1799) · ciclo VIII · "Verso Oriente"

| mira | storia | richiesta | sfida |
|---|---|---|---|
| **Eugenio di Savoia** | Belgrado (1717) | possiedi Serbia settentrionale e Bosnia (`province`) | nei Balcani |
| **La Slesia** | la guerra di successione austriaca (1740–48) | tieni la Slesia con almeno 12 uomini (`provincia`) | **difesa** |
| **La spartizione** | la Galizia agli Asburgo (1772) | possiedi Galizia occidentale e orientale (`province`) | contro la Polonia |
| **L'Italia degli Asburgo** | Milano, Napoli e la Toscana dopo Utrecht (1714) | possiedi 2 province d'Italia e una al Sud (`regione` ITALIA_FED + ITALIA_SUD) | tutta la penisola |

- Titoli: *La Prammatica Sanzione* · *Maria Teresa* · *Le riforme di Giuseppe II* · *La rocca imperiale* · *I nuovi commerci*.
