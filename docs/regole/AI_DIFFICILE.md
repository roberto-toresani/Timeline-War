# IA Difficile — il modello (single player)

Fonte: le 30 risposte dell'utente del 2026-12-16 su come gioca un giocatore esperto.
Codice: `src/js/bot.js`, sezione **IL LIVELLO DIFFICILE** (`HARD`, `hardProfile`, `hardTarget`, `hardOccupants`).

## Come si accende
- In `gioca.html` si sceglie **Avversari: 🛡 Normale / 🔥 Difficile**. Il livello arriva a `play.html?...&livello=difficile`, `solo.js` lo salva in `solo.livello`.
- Il Difficile **non è un carattere nuovo**: è uno strato sopra il carattere del regno (Equilibrato, Chiuso, Mercante, Guerrafondaio). I regni restano diversi fra loro (30).
- **Nessun vantaggio** (29): stesse regole, stesse azioni, stessa nebbia.
- La partita online e il livello Normale non cambiano.
- Banco di prova: `window.__botDifficile = true` (tutti) oppure un array di nomi di regno (solo quelli), in `_dev-sim-solo.html`.

## Le regole (numero = risposta)

| # | Regola | Valore | Stato |
|---|---|---|---|
| 1 | Soglia minima d'attacco | 72% (Guerrafondaio ~70%, Chiuso ~74%) | ✅ |
| 1 | Terreno aperto / chiuso | −3% / +4% | ✅ |
| 1 | Città, Capitale, Fortezza | +4% | ✅ |
| 1 | Colpo decisivo: dietro la provincia il nemico ha ≤1 uomo, e lì c'è ≥40% del suo esercito | soglia scende a 64% | ✅ |
| 2 | Prima i neutrali | anello Capitale e risorse già premiati; peso neutrali del carattere | ✅ (già c'era) |
| 3 | Nei primi 2 cicli lo stesso esercito non fa 2 conquiste di fila | salvo neutrale con ≥85% | ✅ |
| 3 | Dopo la conquista: stessi uomini nelle due province; tutti avanti se davanti c'è un nemico numeroso; 1 solo avanti se il pericolo è dietro | — | ✅ |
| 4 | Dopo una sconfitta che costa ≥3 uomini (primi 2 cicli) si smette di attaccare nel turno | — | ✅ |
| 4 | Eccezione: la neutrale, circondata da neutrali, che porta le province a un multiplo di 3 (+1 recluta) | soglia 65% | ✅ |
| 5 | Capitale nemica solo se la si tiene al turno dopo | stima: superstiti ≥ ¾ del contrattacco più forte (+3 reclute) | ✅ |
| 6 | Niente attacchi di solo logoramento | — | ✅ (già così) |
| 7 | Sbarco: solo neutrali o risorsa sguarnita (≤2 uomini), almeno 78%, con tutti gli uomini imbarcabili | — | ✅ |
| 8 | Patti rispettati; mai tradire la stessa fede | — | ✅ |
| 9 | Prima 10 uomini fissi in Capitale, poi i confini caldi | 10 (non durante la grazia d'insediamento) | ✅ |
| 10 | 1 uomo nelle retrovie se il confine è ben difeso | presidi del motore (`holdFloor`) | ✅ (già c'era) |
| 11 | Fortezza: non nei primi cicli | dal ciclo IV | ✅ |
| 12 | Minacciato da uno più forte: rinforza, chiede pace | diplomazia del carattere | ✅ (già c'era) — cedere province/pagare: ❌ |
| 13 | Mercenari per chiudere un attacco; cavalieri col bestiame in avanzo | fino a 3 per turno (5 in vendetta) | ✅ |
| 14 | Popolarità sempre alta | obiettivo 4 | ✅ |
| 15 | Decreti solo con ≥6 reclute e ≥3 risorse a turno; guerra → nobiltà, pace → popolo | — | ✅ |
| 16 | Mercato dal primo turno; carovane ai regni solo dal ciclo III | turno 21 | ✅ |
| 17 | Riserva: almeno un turno di entrate in cassa | non in vendetta | ✅ |
| 18 | Pace con tutti i vicini (il Guerrafondaio solo per necessità) | fino a 3 patti | ✅ |
| 19 | Tradimento solo per: risorsa che manca, Capitale o Città, e solo se la tiene | — | ✅ — "diventare il più forte": ❌ |
| 20 | Rancore: nessun patto con chi l'ha attaccato per 5 turni o finché non riprende il suo (salvo che quello sia 1,5× più forte) | — | ✅ |
| 20 | Vendetta calibrata: spende in mercenari, ammassa sulla punta, riprende solo se tiene | — | ✅ |
| 21 | Non tutti contro il giocatore | nessuna coalizione automatica | ✅ (già così) |
| 22 | Guerre di religione dichiarate, i correligionari si schierano | — | ⏳ da verificare in `warPlan` |
| 23 | Spie dopo il turno 15 | — | ❌ i bot non usano spie |
| 24 | Obiettivi prima di tutto | bersagli d'obiettivo ×1,5 | ✅ |
| 24 | Dal 7º turno del ciclo, con obiettivi aperti: si prediligono le conquiste (+1 attacco, conquiste ×1,2, niente spinta extra agli obiettivi), ma se c'è possibilità si fanno gli obiettivi: il bersaglio d'obiettivo resta premiato e l'oro chiesto si tiene solo se è ancora raggiungibile con le entrate dei turni rimasti | — | ✅ |
| 25 | Non sabota gli obiettivi altrui | — | ✅ |
| 26 | Sfruttare i Mongoli e gli eventi | — | ❌ |
| 27 | La fede guida alleanze e guerre | correligionario ×0,6, infedele ×1,15 | ✅ |
| 28 | Un progetto per ciclo | "fronte del ciclo": il vicino ostile più debole, meglio se di altra fede, ×1,25 | ✅ |
| 29 | Nessun vantaggio | — | ✅ |
| 30 | Imprevedibile | ±15% stabile sul punteggio; 8% dei turni un assalto azzardato (−7% soglia) | ✅ |

## Prima prova (2026-12-16)
Banco `_dev-sim-solo.html`, seme 11, 40 turni, metà dei regni Difficili. Stessa partita rigiocata con tutti Normali. I 6 regni:

| Regno | Difficile: province / Prestigio | Normale: province / Prestigio |
|---|---|---|
| Inghilterra | 29 / 18 | 9 / 12 |
| Sacro Romano Impero | 32 / 11 | 38 / 7 |
| Castiglia | 11 / 17 | 1 / 2 |
| Polonia | 30 / 25 | 14 / 10 |
| Ungheria | 14 / 9 | 4 / 2 |
| Etiopia | 49 / 0 | 48 / 0 |
| **Totale** | **165 / 80** | **114 / 33** |

Un seme solo: indicativo. Prossimo passo: partita vera con l'utente.
