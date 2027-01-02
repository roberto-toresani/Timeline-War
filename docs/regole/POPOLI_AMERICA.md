# I popoli d'America — come si comportano

Sei regni dell'IA nati col l'evento `popoli-indigeni` (turno 48; nella partita
online sono entrati al turno 47, fatti scattare a mano il 2026-12-31). Questa è
la scheda del loro **comportamento**: la si aggiorna a ogni decisione nuova.
Le regole generali della chat stanno in `CHAT_IA.md`, l'evento in `EVENTI.md`.

## I sei, e il rivale di sempre

| Popolo | Indole | Rivale fra i popoli | Strategia bot |
|---|---|---|---|
| Impero Azteco | imperatore-sacerdote solenne, teatrale, tratta gli ospiti come futuri sacrifici | Città Maya | predone |
| Città Maya | consiglio di astronomi e mercanti: colto, ironico, paziente, manovra gli altri | Impero Azteco | opportunista |
| Confederazione Muisca | mercante affabile, signore dell'oro e del sale: compra la pace, fa combattere gli altri | Impero Inca | opportunista |
| Impero Inca | figlio del Sole, maestoso e paternalista: offre protezione a chi si sottomette | Muisca, Mapuche, Tupi | espansione |
| Tribù Tupi-Guaraní | guerriero spiritoso e spaccone, razzie e imboscate, cambia alleato con allegria | Impero Inca | predone |
| Popolo Mapuche | capo di guerra asciutto, poche parole: nessuna conquista, nessun padrone | Impero Inca | difensore |

## I tre stadi verso un regno d'oltremare

Li calcola `quadroAmerica(player, europeo)` in `js/bot.js`, sempre dalla mappa
vera, a ogni turno del popolo. Nessuno stato da salvare: i fatti bastano.

| Stadio | Quando | Che cosa fa |
|---|---|---|
| **amichevole** | non ci ha fatto torti, non ha colpito i popoli, tiene meno di 14 province in America | lo **adula** (`adulazione`, ogni ~3 turni: grandi ricchezze se non attacca) e gli **chiede aiuto contro il rivale** (`aiuto`, una volta, subito dopo il primo incontro) pagando in oro e merci |
| **diffidente** | ha colpito un popolo almeno una volta, **oppure** tiene 14+ province in America | un **avvertimento** (una volta per regno): il conto cresce, fermatevi |
| **ostile** | ha attaccato **noi**, tiene una **nostra** provincia, o ha colpito i popoli 3 volte | **rottura** (una volta), e da lì in poi `Doctrines.addEnemy`: per il motore è un nemico vero — peso d'attacco 1.8, niente patti, fronte. Poi restano le reazioni `attaccati`, al massimo una ogni due turni |

La soglia delle 14 province è alta apposta: colonizzare terre vuote non è
un'offesa, allungare le mani sui popoli sì. Al turno 47 Castiglia ne aveva una
decina e i Maya dovevano ancora corteggiarla.

## La richiesta d'aiuto è un impegno vero

Con `aiuto` il popolo promette `proposta_scambio` e mette in coda la richiesta
(`queueChatRequest(popolo, europeo.id, 'scambio')`): al suo turno — già nello
stesso, perché la coda si svuota dopo `popoloSpeaks` — valuta lo scambio con lo
stesso calcolo di sempre e gli manda davvero oro o merci, se ne ha. Senza
Mercato la promessa non parte: chiede aiuto e basta, senza impegnarsi.

## Le parole

Stanno in `js/doctrines.js`, dentro `chat.europei` di ciascun popolo, una voce
per tipo: `contatto`, `aiuto`, `adulazione`, `avvertimento`, `rottura`,
`attaccati`, `complotto`, `trama`, `arrivo`. Sono la **sostanza** che l'IA deve
dire, e il ripiego quando il Worker non risponde. Mai impegni dentro il testo:
gli impegni passano dalle promesse.

## Freni

- Una voce di colore (`adulazione`, `complotto`, `trama`, `arrivo`) per giro in
  tutto il mondo — la stessa sbarra dell'iniziativa dei bot.
- I fatti (attacco subito, primo incontro, avvertimento, rottura) passano sempre.
- Un regno parla una volta per turno: chi ha parlato come popolo non scrive
  anche come «iniziativa».
- Niente chat globale: i popoli scrivono solo a chi sono in contatto.

## Da decidere

- Nord America: sei popoli sullo stesso schema (proposto, non ancora fatto).
- Se il giocatore accetta di combattere il rivale, oggi non c'è modo di
  verificarlo: la promessa di pagamento parte lo stesso.
