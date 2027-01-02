# Mappa e Grafica — Implementazione

## Mappa SVG
- Embeddada come stringa in `data/embedded_map.js` (`RAW_SVG_CONTENT`). **MAI leggere per intero** (~1.3 MB).
- `fetch` di `assets/world_map_optimized.svg` è solo fallback.
- **Non usare `querySelectorAll('path.state')` crudo**: il clone `#map-group` di `map-decor.js` ha la stessa `class="state"` → prende nodi fantasma. Usa `provincePaths()`.

## Nord accorciato, ghiacci, mondo continuo (2026-12-25)
- **Nord accorciato** (`scripts/accorcia-nord.js`): la proiezione gonfiava la Russia a ~3 volte il vero. Stretta mista scelta dall'utente (`KW` larghezza, `KH` altezza). Europa, Cina e Giappone fermi; confini, porti e zone uguali. Lo script parte dalla mappa ORIGINALE (`git show 1355274:src/data/embedded_map.js`) e si ferma se la trova già accorciata; poi si rigenera la geografia.
- La Ciukotka non scavalca più il bordo destro (l'Alaska sì). Il passaggio via nave Ciukotka–Alaska è una rotta diretta in `SEA_LINKS` (`sea-routes.js`).
- **Ghiacci** (`iceCap` in `map-decor.js`, `#decor-ice`): coprono il taglio della mappa a ~74° nord, sopra le terre e sotto le pedine. `cut(x)` segue `KH` di `accorcia-nord.js`: si cambiano insieme.
- **Mondo continuo**: `svg.map-view` (viewBox) contiene `svg.map-world` (la mappa vera, `mapSvg()`) e due `<use class="map-copy">` spostati di ±1200, accesi solo quando la vista passa il bordo. `normX()` tiene il centro della vista in 0..1200.
- I clic sulle copie si girano alla provincia vera (`provinceUnder`, `forward`). Chi confronta pixel dello schermo con un elemento della mappa consideri anche ±`Risiko.worldPx()`.
- Il fondale non può sbordare di lato (coprirebbe le copie); motivi e onde devono ripetersi su 1200.
- Le rotte delle navi NON fanno il giro: la griglia di `sea-routes.js` si ferma al bordo, tranne Ciukotka–Alaska (`SEA_LINKS`).
- Costo: ridisegno ~35 ms, ~60-80 ms con le copie accese (Chrome headless).

## Geografia già calcolata (`data/geografia.js` + `js/geo.js`)
- Riquadri, ancore, posto delle risorse, confini, griglia del mare e portate delle navi sono **calcolati una volta** e salvati nel file: prima ogni browser li rifaceva a ogni apertura.
- Si rigenera con `node scripts/genera-geografia.js` quando cambia la mappa o un algoritmo geometrico; `--check` dice se è aggiornato. Poi alzare `?v=`. Il generatore si ferma se anche una sola pedina cade fuori dalla sua provincia o mancano gli approdi (2026-12-21: il Chrome 131 del motore rifiuta `DOMPoint` in `isPointInFill`, e il file era nato con 412 pedine fuori posto e nessuna costa).
- Il file porta l'impronta della mappa: se non combacia si ignora e si calcola dal vivo (lento, mai sbagliato). `?nogeo=1` lo spegne per le prove.
- L'impronta copre la MAPPA, non il codice: cambiato un algoritmo, il file va rigenerato a mano. Fanno eccezione le misure di icone/pedine (`resKey`) e `landNotAdjacent`, che valgono subito.
- Gli approdi (`seaAnchor`) nel file sono assegnati nell'ordine delle province: uguali per tutti, non più dipendenti da chi vara prima.
- Misure (turno 45, Chrome headless): script all'avvio 4,6 → 1,4 s; prima Fedeltà delle città 1-3 s → 4 ms.

## Mappa leggera (`MapDecor.setLight`)
- `html.map-light`: niente fumo, grana, rilievo e onde animate. Di serie sui touch, a scelta sul PC (🪶 in barra e nel menu ⋯). Preferenza in `localStorage.tw_mappa_leggera`.

## map-anchors.js — ancoraggi
- **`landAnchor(id)`**: dove si posano pedine e icone (punto interno sicuro del poligono).
- **`seaAnchor(id)`**: approdo navale, vicino alla costa della SUA provincia ma chiaramente in mare: scafo in acqua e un filo di mare in mezzo (`LARGO` = 1,5 mezze pedine dal centro alla riva; regola dell'utente, 2026-12-26). Si accosta solo negli stretti e dove il mare manca (Santa Fe, foci). Chi è costiero lo decide `hasPort` (più `PORTI`: l'Alto Egitto, per decisione dell'utente 2026-12-24, perché il Mar Rosso è sotto la soglia `SEA_CELLS`), separato dal posto del disegno.
- Coste e laghi: distinti dagli ancoraggi mare aperto.
- **Funzioni come `function`, non `const` arrow** (alias verso MapAnchors in cima alla closure di `app.js`): sono hoisted, non cadono in TDZ. Vedi gotcha principale in CLAUDE.md.
- `boundaryPoints`, `pointInPath`, `mainBodyBBox`, `isCoastalProvince`, `seaAnchor` sono `function` apposta.

## map-decor.js — carta antica
- Stile "carta antica": texture grana, colore mare, alone costiero.
- L'alone costiero è un clone di `#map-group` con `class="state"` → non usare `querySelectorAll` crudo.
- **Telefono/tablet (`pointer: coarse`)**: alone e rilievo si cuociono una volta in un'immagine
  (`bakeLayer` → `#decor-coast-baked`, `#decor-relief-baked`), i cloni escono dal DOM. Onde, nave e serpente
  animati solo con `pointer: fine`: animati, ridisegnavano tutta la mappa (11 fps da fermi).

## Zoom e pan col dito (`wireMapZoom`, app.js)
- Durante il gesto la mappa si muove con un `transform` CSS (`liveBegin`/`liveDraw`): niente ridisegno.
- Il viewBox vero arriva al rilascio (`liveCommit`) o a metà gesto se scala >3/<0,5 o
  spostamento >50% (`liveRecenter`). `apply()` chiude sempre un gesto in volo.
- Mouse e rotella (computer) restano col vecchio percorso `applySoon`.
- Misure CPU 4× (2026-12-08): fermo 11→60 fps, trascinamento 362→18 ms a fotogramma, rilascio 544→81 ms.
- Viene iniettato **prima** di `#map-group` nell'SVG (z-order più basso).

## Render pedine (`renderPiecesForPath`)
- **`markerIndex`** pre-costruito: MAI `querySelectorAll` dentro questo ciclo (budget ~20 ms).
- Disegna una pedina per scafo (senza numero per gli scafi, con pallino solo per le spedizioni).
- Pedina `#pc-cavaliere` mostrata accanto ai fanti.

## Strade
- **`roadPlacement`**: posiziona le strade su archi confinanti, con PCA per scegliere l'asse.
- Strade salvate in `data-roads` sulle province, viaggiano nello snapshot.
- Strada gratuita dalla costruzione della Capitale (non dall'avvio).

## Portata delle navi (`js/sea-routes.js`)
- Distanza calcolata **sull'acqua** via Dijkstra, non in linea d'aria.
- Griglia (~1.5 unità per cella): letta da `data/geografia.js`; senza file, due rasterizzazioni su canvas (`prepare()`, asincrona ~0.5 s).
- **`reachCached` obbligatorio** nei cicli di render: una portata da veliero costa ~30 ms senza cache.
- Portate in `SeaRoutes.RANGE`: Nave 12, Veliero 170.
- **Si parte da tutta la costa della provincia** (`coastCellsOf`), mai dall'approdo disegnato (`seaAnchor` è solo grafica). Anche una spedizione appena salpata: `exp.da` = provincia di partenza, tolto alla prima avanzata; da lì in poi conta la posizione in mare.
- **`PORTI_SOTTILI`** (Castiglia, Angola orientale): riva più stretta di una cella, la griglia la dà ai vicini → costa ricavata dal poligono, in partenza e in arrivo.
- **`ISTMI`** (Nicaragua, Costa Rica, Panama): terra più stretta di una cella, la griglia la bucava e le navi passavano dai Caraibi al Pacifico → lì la cella è terra se anche un solo sottocampione è della provincia. Il canale di Panama non esiste (2027-01-02).
- **`PORTO_CARAIBI`** (le tre sopra più Guatemala, Honduras, Antioquia): due coste ma un porto solo, lato Golfo/Caraibi. `costaChiusa()` scarta il Pacifico in partenza, in arrivo e per il disegno della nave (`seaAnchor`).
- **Mari interni** (`INNER_SEAS`): Mediterraneo+Mar Nero, Baltico, Mar Arabico+Golfo, Caspio → ogni passo costa `INNER_COST = 12/18` (la Nave arriva a 18, non 12). Solo per la Nave.
- **Isole piccole** (Canarie, Egeo, Antille): registrate in `g.tiny` sulle celle d'acqua — non riempiono una cella intera.
- `prepare()` è asincrona: finché non finisce le portate sono vuote; `initMap` ridipinge all'arrivo.
- Ripiego punto-per-punto se il canvas non risponde.

## Scafi (`data-ships`)
- Formato: `data-ships="barca:8,barca:8,vascello:15"` (una voce per scafo, in ordine).
- `piecesOf()` sintetizza → `countPiece(path,'barca')` risponde come sempre.
- `Risiko.engine.ships/addShip/removeShip/setShips` per chi tocca i carichi.
- Salvataggi vecchi: `applyPieceState` converte `barca:2` da `data-pieces` in due scafi vuoti.
- Sulla mappa: una pedina per scafo, **senza numero** (`badge: null`).

## Terreno (`js/terrain.js` + `data/province_terrain.js`)
- `chiuso` (monti, foreste, paludi) o `aperto` (pianure, steppe, deserti).
- Cambia l'ESPONENTE della formula battaglia: k=1.4 chiuso, k=2.6 aperto.
- Geografia fissa — non entra negli snapshot, non si dipinge, non cambia.
- Su `<path>`: `terrainKeyOf(el)`, memoizzato sull'elemento (628 province a ogni refresh).
- Formula battaglia: `RisikoBattle.winChance(A, Deff, k)` — unico punto.
- **Perdite**: base = `min(proprie truppe, forza_nemico × KILL_TERRAIN)` + frazione legata all'equilibrio.
- Vista mappa per terreno: bottone ⛰ → `Risiko.setMapPaint('terreno')`.

## Nebbia
- `computeVisibleProvinces` restituisce `{visible, haze, spie}`.
- `haze`: raggiunto dalle nostre navi/spie — si vede il colore del proprietario, non le truppe.
- `Risiko.isVisible` = `visible ∪ haze`. Chi mostra truppe controlla anche la classe `haze` sul path.

## Modalità di pittura mappa
- `mapPaintMode`: `owner` | `fede` | `terreno`.
- `refreshMapDisplay` ridipinge in base a `mapPaintMode` a ogni azione.
- Chi aggiunge un'azione che cambia proprietario o fede non deve aggiornare la pittura: `refreshMapDisplay` lo fa già.

## `provincePaths()` — l'unico modo sicuro
- Usa `provincePaths()` (app.js) invece di `querySelectorAll('path.state')` crudo.
- L'alone costiero di `map-decor.js` ha la stessa classe e restituisce nodi fantasma.
