# Popolarità, Benessere, Politica e Tassazione

## Formula Popolarità
`Popularity.score(player, turn)` → numero 0-100.
`Popularity.plan(player)` → consigli operativi per il turno.
`popularityFactors(player)`: raccoglie i fattori (tasse, guardia, conquiste, eventi...).

## Fattori chiave
- **Tassazione**: tassa pesante penalizza; tassa leggera lascia il popolo contento.
- **Guardia**: presidio alto nelle province popolose migliora sicurezza → popolarità.
- **Conquista**: conquistare province di fede diversa abbassa la popolarità.
- **Politica**: scelte nobiltà ↔ popolo influenzano il valore di ogni fattore.

## Trappola turno 1
Tassa leggera + guardia a 10 al primo turno → pop sufficientemente alta al turno 2.
Senza questa base si entra nel ciclo decrescente difficile da invertire.

## Grazia insediamento
`player.nato` = turno di nascita del regno.
`Popularity.graceBonus(turn, nato)`: bonus decrescente nei primi turni (regni d'evento).

## Politica del regno (`js/politics.js`)
Asse **nobiltà ↔ popolo**: ogni scelta sposta l'ago.
- Nobiltà: esercito più forte, tasse più alte tollerate, meno produzione.
- Popolo: costo reclute ridotto (apposta), produzione maggiore, meno toleranza militare.
`player.politica` = valore corrente dell'asse; impatta `popularityFactors`.

**Privilegi dei gradi estremi** (`Politics.perks`):
- **Nobiltà forte** (−2) **[REGOLA, utente 2026-12-01]**: **1 cavaliere gratuito a ogni turno**: in fase
  **Costruisci** la tessera Cavaliere costa zero (★) finché ce n'è uno, e lo si recluta nella provincia scelta
  (credito `cavalieriDaSchierare`, consumato da `recruit`; regola dell'utente 2026-12-03). Quelli non presi **si accumulano** (anche con quello del Torneo). Il credito maturato prima del 2026-12-03, quando il cavaliere non si poteva prendere, si butta una volta sola al primo `beginTurn` (`cavGratisPulito`).
  Prima era 1 ogni 2 turni (`PERK_CAVALIERE_OGNI` 2 → 1). Arriva solo da quando i cavalieri sono sbloccati (ciclo II).
- **Popolo forte** (+2): +100 monete a turno (`PERK_MONETE`).
- Su un ciclo: 10 cavalieri contro 1000 monete — non più alla pari, da ritarare se serve.

**Decreti** (`Politics.DECREES`, mutati da `issueDecree`). *Concedi un feudo* (→ nobiltà, dal 2026-11-27): su qualunque provincia propria **non Capitale** con **almeno 5 uomini schierati** (cavalieri compresi), Città incluse. La provincia **torna terra di nessuno per sempre** (`cedeToNoOne`): gli uomini restano col barone come presidio (mercenari → fanti normali, cavalieri restano cavalieri); **tutto il resto si distrugge** (Città, Fortezza, Mercato, Strada, Generale, navi, migliorie civiche), strade e rotte potate. Non tocca il raccolto e non lascia voci in `decretiAttivi`; si riprende solo conquistandola. Il bot lo concede solo su terre senza risorsa, Città, Mercato, Generale né Fortezza, preferendo quella con meno uomini.

## Festa / Malcontento §6.1
`joyTier(felicita)`: legge le **migliorie di Felicità sulla Capitale (0-5)** — non produzione/popolarità — e piega i costi del turno, **dentro il prezzo** (`costFor`), mai come rimborso: un acquisto non può far crescere il tesoro.
- **0-1 Malcontento**: +100 monete sulle costruzioni in monete, +1 su **1 risorsa sorteggiata a turno** (`festaMalusRes`) per quelle senza monete (turno con Pietra → Strada = 2 Pietre).
- **2**: niente.
- **3**: sconto −1 su 1 tipo di risorsa sorteggiato. **4**: su 2 tipi.
- **5**: come 4 + −50 monete sugli acquisti grandi (Città, Fortezza, Mercato, Vascello; la Nave no, non costa monete).

Lo sconto di risorsa vale solo sui costi che chiedono **in tutto almeno 2 unità di risorse** **[REGOLA, utente 2026-12-02]** — più tipi diversi o più unità dello stesso: Nave 3→2 Legno, Veliero 10→9, Argilla del Generale 1→0, Guarnigione su una riga fino a 0. La Strada (1 Pietra e basta) e il Cavaliere (1 Bestiame) no. Le migliorie §6.1 restano fuori dalla Festa. `beginTurn` sorteggia i tipi scontati una volta a turno → `player.festaRisorse` / `festaMalus` / `festaBonusGrandi` (via `refreshFesta(player, true)`). Il piano si aggiorna **subito**, dentro il turno, quando cambiano le Felicità attive (costruzione/riattivazione, manutenzione, trasloco della Capitale): `refreshFesta(player, false)` tiene i sorteggi già fatti e aggiunge solo i tipi nuovi. `payConstruction` paga e basta (il costo è già piegato da `costFor`).

## Impatto Peste Nera (turni 35-40)
`plagueTier`: morti in Capitale, Città e province più popolose; tabella in `EVENTI.md`.
`pesteBlocco` su `player` (Sanità 0-2): blocca `beginTurn` della produzione per 1 turno.
Nessuna Sanità rende immuni: a 5 cadono comunque 1 uomo in Capitale, 1 per Città, 1 nella più popolosa.
