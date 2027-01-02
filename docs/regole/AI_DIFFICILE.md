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

## Reattività (recensione dell'utente, 2027-01-02)
Prima partita vera (Inghilterra, obiettivi): "come se tutti stessero dormendo". Presa la Capitale, la Francia non reagiva; in Oriente nessuno toccava province con 1 uomo. Queste regole **correggono** la tabella qui sopra dove dicono altro (righe 5, 7, 9, 18, 20).

| Cosa | Numero (`HARD` in `bot.js`) |
|---|---|
| **Riconquista**: gli uomini nuovi vanno prima di tutto accanto alla provincia perduta; nessun veto "la terrò?" | soglia 60%, Capitale 52%, via mare +5% |
| Quanto dura la memoria | Capitale, Città, risorse: sempre. Altre: 15 turni |
| Uomini che restano quando si va a riprendere il proprio | 1, in Capitale 3 |
| **Provincia sguarnita** (fino a 2 uomini) di un regno senza patto: attaccabile da ogni carattere, anche Chiuso e Mercante, anche via mare | peso ×1,6 |
| **Vicino che dilaga** (almeno 12 province e 1,5× le nostre): attaccabile da ogni carattere. Vale per chiunque, non solo per l'umano | peso ×1,4 |
| Presidi più leggeri ai confini (prima 12-16 uomini fermi) | tetto 5, risorse e Città 7 |
| Attacchi per turno | almeno 5; 6 con terre da riprendere |
| Niente pace universale | chi ha già 3 patti non ne ottiene altri dall'IA |
| Niente patti con chi tiene la nostra Capitale o una Città | sempre |
| Regni solo IA (Etiopia, Mali): vecchio passo, e 1 attacco a turno oltre 25 province | — |

Restano valide: nessun vantaggio nascosto, nessuna coalizione automatica contro il giocatore, patti rispettati.

**Misura**, 4 partite di circa 27 turni con un'Inghilterra che conquista e lascia 1 uomo (`driver/simula-reazione.js`): province perse dall'Inghilterra da 12 a 25, riprese dal vecchio padrone da 6 a 16. Campione piccolo: indicativo.
**Il caso della recensione** (`driver/simula-colpo.js`: Capitale di Francia e due province a testa ad altri 4 regni, con 1 uomo), 3 partite: Capitale ripresa 3 volte su 3 al primo turno, 19 delle altre 24 province riprese entro 5 turni.

## Regni agguerriti (2027-01-02, solo single player)
Regola dell'utente: «tutti i regni devono essere agguerriti, espandersi e conquistare velocemente ma saggiamente. L'unico approccio mercante che tollero è il Portogallo». Dove dice altro, questa sezione **corregge** le tabelle sopra.

**Caratteri** (`strategyKey` in `bot.js`, a entrambi i livelli, anche nelle partite già iniziate):
- Portogallo: Mercante, l'unico.
- Francia, Sacro Romano Impero, Gran Ducato di Mosca, Selgiuchidi: super espansivi. Base Equilibrata; al Difficile soglia 67%, 8 attacchi, 6 mercenari a turno, 1 patto.
- Gli altri: Equilibrato o Guerrafondaio. Nessun Chiuso.
- Fuori dalla regola: Etiopia, Mali, popoli d'America.

**Solo al Difficile** (Portogallo ed Etiopia/Mali esclusi):

| Cosa | Come |
|---|---|
| Terre di nessuno | prima dei regni finché ce n'è al confine; soglia −5% |
| Guardia in Capitale | segue la minaccia: 3 lontano dai nemici, 5 vicino, 4-10 se confina |
| Sortita dalla Capitale contro terre di nessuno | permessa se il vicino più forte ha al massimo 2 uomini; ne restano 2 |
| Mercato | se mancano i 3 uomini li assolda quando l'oro basta a tutto; altrimenti non congela le 600 monete |
| Oro che avanza | mercenari sulla punta |
| Prima Pietra e primo Legno | collegati prima di tutto; la banca può dare fondo alla scorta |
| Regno con davanti solo il mare | il Legno per la nave passa davanti a tutto |
| Patti | 2 al massimo (1 i super espansivi, 3 il Portogallo), chiesti solo per bisogno |
| Guerra dichiarata | rapporto di forze 1,5 (1,25 i super espansivi; 1,1 per riavere una Capitale o una Città) |

**Errore corretto**: `warPlan` confrontava il carattere con l'oggetto sbagliato, quindi nessuno dichiarava mai guerra per carattere. Corretto nel single player; **online è rimasto com'era** (da decidere).

**Misura**: `driver/simula-crescita.js` (`NORMALE=1` per il livello Normale).
