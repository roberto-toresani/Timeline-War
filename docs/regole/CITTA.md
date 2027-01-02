# Gestione delle città

**Stato (2026-12-12)**: blocco puro fatto in `src/js/cities.js` (media, Fedeltà, rivolta, demolizione, specializzazione) con test in `scripts/test-cities.js`. **Collegato** (online e single player, dal turno 31): `app.js` (`computeCityPopularities`, `computePopularity` = media), `game-actions.js` (sezione CITTÀ: `cityReport`, `cityTurnStart`, mutatori `setCityTax`/`demolishCity`/`specializeCity`/`donateCity`), `game-rules.js` (`turnProduction` con tassa per città), `cities.js` caricato da `play.html` e `index.html`. **UI** (`player-board.js` `cityCard`, `app.js` `popularityCardEl`/`renderPopularityPanel`): la Corona 👑 mostra solo il livello del regno e una riga per polo; cliccando l'ICONA della città sulla mappa si apre al centro della mappa una scheda compatta col nome storico della città (Popolarità, Fedeltà con le sue ragioni, tassa, specializzazione, donativi, demolizione); il foglio 👑 mostra sempre la Popolarità generale e una riga per città (clic = apre la scheda). **Bot** (`bot.js` `cityPlan`, a inizio turno): tassa Leggera sulle città con Fedeltà ≤ 2 (le altre seguono il piano del regno); donativo (Sussidio se i soldi avanzano oltre la riserva, altrimenti Concessione di una risorsa non alimentare in surplus) fino al tetto +2; se la rivolta scatta al prossimo turno e nulla basta, demolisce la città (salva provincia e uomini, +300 monete); specializza le città libere nella risorsa più scarsa fra quelle collegate. **Manca**: miglioria di governo (`governo: false`), grazia sul trasloco della Capitale, popolarità/Fedeltà nel registro del turno.
Vale in OGNI partita — online e single player — dal ciclo V (decisione dell'utente, 2026-12-12: non solo single player).
**Parte dal ciclo IV (turno 31, anno 1300)** — `Cities.FROM_TURN` (regola dell'utente, 2027-01-02: prima era il ciclo V, turno 41): prima la Popolarità resta unica sulla Capitale e la tassa è una sola. Al passaggio le città già esistenti ereditano la tassa del regno (`cityState`), senza grazia; il conto della rivolta parte da lì.

Oggi la Popolarità è un numero per regno, misurato quasi tutto sulla Capitale (`popularityFactors`, app.js). Il nuovo modello la porta **a livello di città**.

## 1. Popolarità per città
- **Sicurezza, Benessere e Tassa** si calcolano per ogni città (Capitale compresa), con la formula §8 di oggi: `(Difesa + Benessere + Tassa)/3 + grazia`, clamp 1-5, `roundRule`.
  - Difesa: nemici confinanti con *quella* città, soldati oltre i 5 *lì*, generale *lì*.
  - Benessere: Sanità e Felicità (§6.1) costruite *su quella città*; **Migliorie civiche per città** (Sanità/Felicità, **2 unità** di una risorsa su una Città contro le **3** della Capitale — regola dell'utente 2027-01-02, `GameRules.WELFARE_COST_CITY`; manutenzione 1 unità ogni 5 turni ovunque, riattivazione 1, e non si smantellano): si costruiscono su ogni polo — Capitale o Città — dalla scheda del polo; contano solo per il Benessere di quel polo (sconti/malcontento della Felicità restano della sola Capitale). Il bot costruisce la Felicità solo sulla Capitale, la Sanità anche nelle altre città. Varietà e cibo **locali**: contano le province collegate entro 3 passi dalla città (`cityZones`); **la Capitale è esclusa dal limite** (regola dell'utente 2026-12-24) e conta tutta la rete collegata del regno; una Concessione di Grano/Bestiame vale una provincia di cibo in più per la durata del donativo.
  - Tassa: Leggera/Normale/Dura **per città**, parte da **Normale**.
- **Popolarità del regno** = media delle città con la **Capitale ×2**, arrotondata con `roundRule`. Decide reclute e risorse come oggi.
- **Grazia di insediamento** per ogni città nuova: stessa dei regni nuovi (`graceBonus`, `nato` = turno di fondazione): +2 turni 1-3, +1 turni 4-5, poi 0.

## 2. Fedeltà (ex "obbedienza")
Quanto una città si sente parte del regno. Distinta dalla Popolarità (benessere del popolo).

- Scala 1-5. **Capitale sempre 5**.
- **Base per distanza GEOGRAFICA** dalla Capitale, in passi, come per le spie: un confine di terra = 1 passo (anche su province altrui), un tratto di mare = **4 passi**. Non conta se la città è collegata da strade o navi (da tarare):
  | Passi | Base |
  |---|---|
  | 1-2 | 4 |
  | 3-4 | 3 |
  | 5-7 | 2 |
  | 8+ | 1 |
- **La distanza è solo la base, non l'unico fattore**: una città lontana (base 1) può restare fedele coi modificatori (es. Generale + miglioria di governo = 3, sopra la soglia di rivolta). Strade e navi non cambiano la base: perdere una nave non fa crollare la Fedeltà.
- **Modificatori**: Popolarità della città (4-5 → +1, 1-2 → −1); migliorie di governo (da definire: Palazzo/Tribunale); Generale presente; donativi; Sanità 5 nella città → +1; Politica (Nobiltà forte: +1 alle città lontane, −1 alle vicine; Popolo forte il contrario).
- **Donativi**: pagati una volta, danno **+1 Fedeltà per 5 turni**. *Sussidio* (monete, costo crescente con la distanza: 100 a 2 passi, 300 a 8) o *Concessione* (**sempre 2 unità di una risorsa**, anche verso un'isola). La Concessione, per i 5 turni, **vale come una provincia di quella risorsa nel Benessere della città** (porta il tipo nella varietà; se è Grano/Bestiame conta anche come cibo). Non si impilano oltre **+2**.
- **UI Fedeltà**: nella scheda della città il riquadro FEDELTÀ sta in alto, con stato (Salda / Stabile / A rischio / In rivolta fra N turni), ripartizione del punteggio e l'elenco "Come migliorarla" con le sole leve ancora aperte (Popolarità della città, Generale, donativi; la distanza è un dato, non una leva).
- **Effetti**: Fedeltà 1 → tasse dimezzate e specializzazione persa.

### Città oltremare e colonie
- La nave è già un arco della rete (`seaLinks`, `GameRules.connected`): **Nave** per i mari (portata 12/18), **Veliero** per gli oceani (170/120). Ancorata, non porta carichi, se dormiente non collega.
- **Distanza in passi**: terra 1 per confine, mare 4 (geografia, `GameActions.geoSteps`). Il collegamento a strade/navi non serve a Fedeltà, specializzazione né Concessione.
- **Senza collegamento**: base 1, ma recuperabile con i modificatori (Popolarità, Generale, miglioria di governo, donativi, Politica). Nessuna grazia speciale sul taglio della rete.
- **Raccolto**: la Città è un hub, quindi la colonia raccoglie in autonomia la sua zona anche senza collegamento con la Capitale.
- **Specializzazione**: non serve il collegamento alla Capitale. La città sceglie fra le risorse che **collega da sé** entro 3 passi: strade proprie, navi che già arrivano e navi che *arriverebbero* (province proprie in portata di una Nave). Una città su un'isola conta le risorse dell'isola più quelle raggiungibili per mare.
- **Donativi**: i Sussidi in monete funzionano anche su città scollegate (tesoro unico); anche le Concessioni si possono fare verso un'isola o una città scollegata (le risorse arrivano comunque). Il Sussidio costa di più con la distanza.

**Sanità dopo la peste [REGOLA, utente 2026-12-28]** — dal ciclo V (turno 41; partita online dal turno 48, col preavviso in 📣: `GameRules.healthFrom`), a inizio turno, per **ogni città** (Capitale compresa) secondo la **sua** Sanità attiva (`GameRules.healthTier`, `GameActions.cityHealth`):

| Sanità | Effetto ogni turno |
|---|---|
| 0-1 | si ammalano 2 uomini in tutto nelle province attorno + 1 in città |
| 2 | si ammalano 2 uomini in tutto nelle province attorno |
| 3 | si ammala 1 uomo nelle province attorno |
| 4 | niente |
| 5 | +1 uomo in una provincia attorno a caso, +1 Fedeltà alla città |

«Attorno» = province proprie confinanti via terra. Chi si ammala è perso: si toglie un fante alla volta dalla più popolosa; mai sotto il presidio minimo, mai cavalieri o cannoni. Nessuna grazia per città nuove o conquistate. L'esito va in `welfareAvvisi` (`kind: 'sanita'`). I bot portano a 4 prima la Capitale, poi le altre città con le eccedenze (`cityHealthPlan`).

## 3. Rivolta (regola A: dipende solo dalla Fedeltà)
- Città **non Capitale** con **Fedeltà 1 o 2 per 3 turni di fila** → rivolta.
- La provincia diventa **neutrale** (terra di nessuno) con **gli uomini dentro**; **le migliorie restano** (le prende chi la riconquista).
- La Capitale è esente.
- La Popolarità non fa ribellare direttamente: alimenta la Fedeltà (−1/+1).
- Casi: Capitale spostata → grazia 2-3 turni; città conquistata → Fedeltà 1 per 2 turni poi base.

## 4. Smantellamento
Si smantella una Città (non la Capitale) e si ricevono **300 monete + 2 Argille** (la Città costa 800 monete, 3 Pietra, 2 Argille, 2 Bestiame: nessun exploit costruisci-smantella). La provincia resta propria, gli uomini restano. Edifici sulla città persi.

**Solo in fase `costruisci`** (regola dell'utente 2027-01-02), come ogni altro edificio: `demolishCity` passa da `GameActions.demolish(player, provId, 'citta')` e il rimborso sta nella tabella unica `GameRules.DEMOLISH.citta` (`Cities.DEMOLISH_REFUND` la rilegge). Non dipende più dal modello città: vale anche prima del turno 31. Nella plancia il comando sta sia nel piede della scheda città sia nel gruppo «Smantella» della cartella Costruisci. Il bot non demolisce più a inizio turno: lo fa `cityDemolish()` in fase costruzioni, sulle città che tasse e donativi non hanno salvato. Vedi `docs/regole/ATTACCHI_TRUPPE.md` § Smantellamento.

## 5. Produzione e specializzazione
- **Raccolto invariato**: una provincia è collegata se una strada la unisce a Capitale o Città (`GameRules.connected`).
- **+1 risorsa a turno** se la città si **specializza** in una risorsa che sia:
  1. in una provincia propria collegata alla città (strade o rotte proprie),
  2. entro **3 passi** di strada/rotta dalla città. Non serve essere collegata alla Capitale.
- Si cambia al massimo **1 volta per ciclo**.
- Più città sulla stessa risorsa **sommano** il +1. La **Capitale non si specializza**.
- La specializzazione si perde a Fedeltà 1.

## 6. Da decidere in implementazione
- Varietà e cibo: rete del regno o locali.
- Tabella distanza → Fedeltà e costi dei donativi: da tarare in test.
- Bonus di governo (edificio vs solo Generale).
- Il bot: quando pagare donativi, quale città presidiare; `Popularity.plan` passa da "Capitale" a "città più bassa".
- Prestazioni: cache per città (non `querySelectorAll` nel ciclo di render).
- Decreto Feudo su una Città: può cedere la città più scontenta e alzare la media (da decidere se bloccare).
- Mutatori nuovi in `GA_MUTATORS` e `ownsBoard` sugli avvisi.
