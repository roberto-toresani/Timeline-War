/* ============================================================
   GUIDA DEL GIOCATORE — contenuti del regolamento per chi gioca.
   Letta da guida.html (ricerca per parola chiave).

   Scritta PER I GIOCATORI: niente formule interne, niente strategie
   dei bot, niente binari storici degli obiettivi. Quando cambia una
   regola nel motore, si aggiorna anche la voce qui.

   Ogni voce:
     id     chiave unica (serve ai rimandi "vedi anche")
     cat    capitolo
     titolo titolo della voce
     tag    parole chiave in più per la ricerca (sinonimi, plurali)
     testo  HTML semplice (p, ul, li, b, table)
     vedi   id di voci collegate
   ============================================================ */
const GUIDA_CAPITOLI = [
    'Primi passi', 'Il turno', 'Truppe', 'Battaglia', 'Costruzioni',
    'Risorse ed economia', 'Popolarità e politica', 'Mare', 'Diplomazia',
    'Guerra dichiarata', 'Fede', 'Commercio', 'Eventi', 'Prestigio e obiettivi'
];

const GUIDA = [

/* ---------------- PRIMI PASSI ---------------- */
{ id: 'scopo', cat: 'Primi passi', titolo: 'Scopo del gioco',
  tag: 'vittoria vincere fine partita obiettivo',
  testo: `<p>Guidi un regno medievale a partire dall'anno 1000. Ogni turno vale <b>10 anni</b>.</p>
<p>Vince chi ha <b>più Punti Prestigio</b> quando si decide di chiudere la partita. Restare l'unico regno in gioco è vittoria immediata.</p>
<p>Si viene <b>eliminati</b> solo perdendo <b>tutte</b> le province. Perdere la Capitale costa 1 Prestigio ma non elimina: la tua Città con più uomini diventa la nuova Capitale (senza edifici del benessere).</p>`,
  vedi: ['prestigio', 'obiettivi', 'inizio'] },

{ id: 'inizio', cat: 'Primi passi', titolo: 'Come si parte',
  tag: 'valori iniziali partenza primo turno monete iniziali',
  testo: `<ul>
<li><b>1000 monete</b> nel tesoro.</li>
<li><b>5 soldati</b> per ogni provincia iniziale.</li>
<li><b>Nessuna risorsa</b> in magazzino e <b>nessuna Capitale</b>: la prima cosa da fare è costruirla (500 monete).</li>
<li>Tassazione iniziale: normale.</li>
</ul>
<p>Consiglio per il primo turno: Capitale, tassa <b>leggera</b> e almeno <b>10 uomini</b> in Capitale. Così la Popolarità parte bene e non si entra in una spirale negativa.</p>`,
  vedi: ['capitale', 'popolarita', 'tasse'] },

{ id: 'asincrono', cat: 'Primi passi', titolo: 'Turni online e mail',
  tag: 'mail email notifica ordine dei turni timeout turno automatico cedi il passo pronto attesa',
  testo: `<p>Si gioca <b>uno alla volta</b>, in un ordine sorteggiato all'inizio che resta fisso per tutta la partita.</p>
<p>Quando tocca a te arriva una <b>mail</b>. Hai <b>6 ore</b> per giocare; di notte, dalle 23:30 alle 8:30, il tempo non scorre. Se non giochi in tempo, il turno viene giocato in automatico in modo <b>difensivo</b> (produzione sì, attacchi mai). Non si viene mai eliminati per assenza.</p>
<p><b>⏩ Cedi il passo.</b> Serve a non fermare gli altri quando non puoi giocare subito:</p>
<ul>
<li>Se non apri il turno entro <b>2 ore</b>, gioca intanto il regno dopo di te. Puoi anche cedere tu, dalla mail o col bottone <b>⏩ Cedi</b>, ma solo prima di aver mosso.</li>
<li>Se cedi tu, il tuo turno <b>slitta di uno</b>: rigiochi appena un altro regno ha finito.</li>
<li>Se ti ha scavalcato il gioco, basta aprire la plancia e toccarla: giochi appena finisce il regno di turno. Se non ti fai vivo, giochi per <b>ultimo</b> in quel giro.</li>
<li>Quando tocca di nuovo a te arriva un'altra mail e hai <b>4 ore</b>. Vale <b>una volta a giro</b>.</li>
<li>Reclute ed entrate del turno sono già tue, ma mentre aspetti gli altri possono <b>attaccarti</b>.</li>
</ul>`,
  vedi: ['fasi'] },

{ id: 'livello-ia', cat: 'Primi passi', titolo: 'Livello degli avversari (partita in solitaria)',
  tag: 'difficolta difficile normale ia bot computer avversari solitaria single player',
  testo: `<p>Nella partita in solitaria scegli all'inizio come giocano i regni guidati dall'IA:</p>
<ul>
<li><b>🛡 Normale</b>: ogni regno segue il suo carattere.</li>
<li><b>🔥 Difficile</b>: l'IA ragiona come un giocatore esperto. Attacca solo a colpo sicuro, tiene la Popolarità alta, si espande in fretta cominciando dalle terre di nessuno, fa pochi patti e solo per bisogno, si vendica di chi la colpisce e tradisce solo per un colpo grosso. Chi perde una provincia cerca di <b>riprendersela</b>, e per la Capitale non si dà pace. Una provincia con 1 o 2 uomini è un invito per ogni vicino senza un patto con te, e un regno che cresce troppo diventa un bersaglio.</li>
</ul>
<p>In entrambi i livelli l'IA rispetta le stesse regole tue: niente risorse in più, niente sguardo oltre la nebbia.</p>
<p>L'<b>Impero d'Etiopia</b> è sulla mappa dall'anno 1000 ma lo guida sempre l'IA: non si può scegliere e non conta per la vittoria, né a obiettivi né a conquista.</p>`,
  vedi: ['scopo', 'inizio'] },

/* ---------------- IL TURNO ---------------- */
{ id: 'fasi', cat: 'Il turno', titolo: 'Le quattro fasi del turno',
  tag: 'schiera costruisci attacca sposta ordine fase',
  testo: `<p>Ogni turno ha quattro fasi, in quest'ordine:</p>
<ol>
<li><b>Schiera</b> — metti in campo le reclute del turno.</li>
<li><b>Costruisci</b> — strade, città, navi, migliorie, spie, patti.</li>
<li><b>Attacca</b> — conquiste via terra o via nave.</li>
<li><b>Sposta</b> — ultimi spostamenti di truppe.</li>
</ol>
<p>A inizio turno, in automatico, si raccolgono risorse e monete e si calcolano le reclute.</p>
<p>Diplomazia, chat, banca e proposte di scambio si usano in <b>qualunque fase</b> del tuo turno.</p>`,
  vedi: ['produzione', 'reclute', 'spostamenti'] },

{ id: 'aggiornamenti', cat: 'Il turno', titolo: 'Aggiornamenti: le notizie del regno',
  tag: 'aggiornamenti notifiche notizie avvisi news messaggi pergamena leggere spuntare così sia',
  testo: `<p>Tutte le notizie arrivano nel pannello <b>📣 Aggiornamenti</b>, a sinistra sulla mappa: province perse, patti, guerre, eventi, commerci, manutenzione, lettere del Papa. Non si aprono da sole: il numero rosso dice quante ne hai <b>da leggere</b>. Fa eccezione la <b>dichiarazione di guerra</b> contro di te, che si apre a inizio turno.</p>
<p>Clicca una notizia per aprirla e premi <b>Così sia</b> per spuntarla. Se la chiudi con la ✕ resta da leggere.</p>
<p>Le proposte di patto restano nell'elenco finché non rispondi. Le notizie non lette si conservano per il ciclo in corso e quello prima.</p>`,
  vedi: ['eventi'] },

{ id: 'produzione', cat: 'Il turno', titolo: 'Inizio turno: cosa arriva da solo',
  tag: 'raccolta entrate rendita automatica inizio turno',
  testo: `<p>Solo se hai una <b>Capitale</b>, a inizio turno:</p>
<ul>
<li>si ricalcola la <b>Popolarità</b>;</li>
<li>arrivano le <b>reclute</b>;</li>
<li>ogni provincia <b>collegata</b> produce <b>1 unità</b> della sua risorsa;</li>
<li>ogni Città (Capitale compresa) paga le <b>tasse</b>.</li>
</ul>
<p>Senza Capitale non si raccoglie nulla.</p>`,
  vedi: ['collegamento', 'reclute', 'tasse', 'popolarita'] },

/* ---------------- TRUPPE ---------------- */
{ id: 'reclute', cat: 'Truppe', titolo: 'Reclute: quanti soldati arrivano',
  tag: 'rinforzi soldati nuovi rendita truppe schierare',
  testo: `<p>Ogni turno ricevi:</p>
<ul>
<li><b>1 soldato ogni 3 province</b> (per difetto);</li>
<li><b>+1</b> per ogni Città (Capitale compresa);</li>
<li><b>+1</b> nella provincia di ogni Fortezza e <b>+1</b> in ogni tua provincia che le confina;</li>
<li>da <b>−2 a +2</b> secondo la Popolarità.</li>
</ul>
<p>Le reclute si schierano nella fase <b>Schiera</b>.</p>`,
  vedi: ['popolarita', 'fortezza', 'citta'] },

{ id: 'presidio', cat: 'Truppe', titolo: 'Presidio minimo',
  tag: 'guarnigione minima ultimo soldato lasciare',
  testo: `<p>In ogni tua provincia deve restare sempre <b>almeno 1 uomo</b>. Non puoi attaccare né spostare l'ultimo soldato.</p>`,
  vedi: ['spostamenti', 'attacco'] },

{ id: 'spostamenti', cat: 'Truppe', titolo: 'Spostamenti (fase Sposta)',
  tag: 'muovere truppe tipo A tipo B catena movimento',
  testo: `<p><b>Turni 1–20</b>: 1 spostamento verso una tua provincia confinante (o via nave).</p>
<p><b>Dal turno 21</b> scegli fra:</p>
<ul>
<li><b>Tipo A</b>: fino a <b>3 spostamenti</b>, ognuno verso una provincia confinante (o via nave), <b>massimo 5 uomini</b> ciascuno.</li>
<li><b>Tipo B</b>: <b>1 solo spostamento</b>, <b>senza limite</b> di uomini. Esclude i Tipo A. Puoi farlo <b>a catena</b> verso una tua provincia lontana collegata via terra, <b>oppure fra due province confinanti</b>: più di 5 uomini verso una tua confinante è già un Tipo B, cioè l'unico spostamento del turno (fino a 5 resta un Tipo A).</li>
<li><b>In nave</b> verso una tua costa puoi usare l'uno o l'altro: fino a 3 viaggi da <b>5 uomini</b> (Tipo A, una nave per viaggio), oppure <b>1 solo viaggio</b> con più di 5 uomini, fino al carico delle navi (Tipo B: una Nave ne porta 8).</li>
</ul>
<p>Con il <b>Generale</b> uno spostamento Tipo A non ha il tetto di 5 uomini.</p>
<p>I <b>cannoni</b> si spostano solo verso una provincia <b>confinante</b>, una volta a turno (Tipo A o Tipo B, è lo stesso passo): mai a catena, in nave o col corpo di spedizione.</p>
<p><b>Truppe a un alleato</b>: i <b>rinforzi</b> a una sua provincia confinante con le tue sono uno spostamento <b>Tipo A</b> (sempre max 5 uomini); il <b>corpo di spedizione</b> sul suo fronte è lo spostamento <b>Tipo B</b>. In fase d'attacco si attacca soltanto.</p>`,
  vedi: ['generale', 'presidio', 'nave', 'corpi'] },

{ id: 'generale', cat: 'Truppe', titolo: 'Generale',
  tag: 'comandante difesa capitano',
  testo: `<p>Costo: <b>200 monete + 3 Bestiame + 3 Grano + 1 Argilla</b>.</p>
<ul>
<li>In battaglia vale <b>2 uomini</b>, sia in difesa della sua provincia sia quando guida un assalto (pulsante <b>🎖 Manda il Generale</b> in fase Attacca).</li>
<li>È sempre <b>l'ultimo a cadere</b>: muore solo se cadono tutti gli uomini con lui, cioè quando un suo assalto finisce senza superstiti (anche uno sbarco perso) o quando la sua provincia viene presa.</li>
<li>Si sposta <b>insieme ad almeno 1 soldato</b>, mai da solo: in fase Sposta clicca la meta e spunta <b>🎖 Generale</b> nella scheda dove scegli gli uomini.</li>
<li>Negli spostamenti porta <b>quanti uomini vuoi</b> e può muoversi <b>2 volte di fila</b> nello stesso turno.</li>
<li>Non viaggia a catena, non va da un alleato, non entra dove c'è già un Generale.</li>
<li>In Capitale dà <b>+1 alla Difesa</b> della Popolarità.</li>
<li>È <b>immune alla peste</b>.</li>
</ul>`,
  vedi: ['spostamenti', 'popolarita', 'peste'] },

{ id: 'mercenari', cat: 'Truppe', titolo: 'Mercenari (ventura)',
  tag: 'mercenario soldati di ventura comprare truppe incerto',
  testo: `<p>Costo: <b>100 monete</b> l'uno. Restano per sempre.</p>
<ul>
<li>In battaglia valgono <b>in media 1 soldato</b>, ma con un margine di incertezza (fra 0,75 e 1,25): l'esito diventa meno prevedibile.</li>
<li>Sono i <b>primi a cadere</b> in battaglia e i <b>primi a disertare</b> se non paghi la manutenzione.</li>
<li>Quando una provincia viene conquistata, i suoi mercenari cadono combattendo insieme agli altri difensori.</li>
</ul>`,
  vedi: ['battaglia', 'manutenzione'] },

{ id: 'cavalieri', cat: 'Truppe', titolo: 'Cavalieri',
  tag: 'cavaliere cavalleria cavalli bestiame',
  testo: `<p>Disponibili <b>dal turno 11</b>. Costo: <b>50 monete + 1 Bestiame</b>.</p>
<table><tr><th>Situazione</th><th>Vale</th></tr>
<tr><td>Attacco in terreno aperto</td><td>1,4 fanti</td></tr>
<tr><td>Attacco in terreno chiuso</td><td>0,8 fanti</td></tr>
<tr><td>Assalto a Città / Capitale</td><td>0,75 fanti</td></tr>
<tr><td>Assalto a Fortezza</td><td>0,65 fanti</td></tr>
<tr><td>Difesa</td><td>1 fante</td></tr></table>
<p>Mura e terreno chiuso insieme: vale il peggiore. Mantenimento: 1 Bestiame ogni 5 cavalieri ogni 7 turni.</p>`,
  vedi: ['terreno', 'manutenzione', 'politica'] },

{ id: 'cannoni', cat: 'Truppe', titolo: 'Cannoni',
  tag: 'cannone artiglieria assedio mura bombarda',
  testo: `<p>Disponibili <b>dal turno 41</b>. Costo: <b>400 monete + 1 Pietra + 2 Argilla</b>.</p>
<table><tr><th>Situazione</th><th>Vale</th></tr>
<tr><td>Attacco in terreno aperto</td><td>2,5 fanti</td></tr>
<tr><td>Attacco in terreno chiuso</td><td>2 fanti</td></tr>
<tr><td>Assalto a Città / Capitale</td><td>3 fanti</td></tr>
<tr><td>Assalto a Fortezza</td><td>3,5 fanti</td></tr>
<tr><td>Difesa</td><td>2 fanti</td></tr></table>
<p>Mura e terreno chiuso insieme: vale il migliore. Non consuma Grano né Bestiame e la peste non lo colpisce.</p>
<p>Resta a casa finché non scegli tu di mandarlo. Si sposta solo verso una provincia confinante, una volta a turno.</p>`,
  vedi: ['terreno', 'spostamenti', 'cavalieri'] },

{ id: 'guarnigione', cat: 'Truppe', titolo: 'Guarnigione',
  tag: 'rinforzo due soldati',
  testo: `<p>Costo: <b>1 Bestiame + 1 Grano + 1 Argilla</b>. Dà <b>2 soldati</b> normali e permanenti.</p>`,
  vedi: ['reclute'] },

{ id: 'neutrali', cat: 'Truppe', titolo: 'Terre di nessuno e razzie',
  tag: 'neutrali province neutre razzia razziatori presidio neutrale papa',
  testo: `<p>Le province neutrali hanno sempre un presidio: <b>2 uomini</b> all'inizio, che crescono di 1 ogni 10 turni fino a <b>6</b>.</p>
<p><b>Asia e Africa nera</b> crescono più tardi: 2 uomini fino al turno 44, poi <b>3</b> dal turno 45, 4 dal 51, 5 dal 61 e 6 dal 71. Le <b>Americhe</b> restano a 2 fino al turno 50, poi 3.</p>
<p><b>Razzie</b>: a fine giro una neutrale può attaccare una tua provincia confinante solo se:</p>
<ul><li>è di <b>fede diversa</b> dalla tua, <b>e</b></li>
<li>ha almeno <b>3 uomini per ogni tuo difensore</b>.</li></ul>
<p>Ogni regno subisce <b>al massimo una razzia per giro</b>. Le terre del Papa (Lazio, Umbria) non razziano mai.</p>
<p>Se la razzia riesce, la provincia torna neutrale.</p>`,
  vedi: ['fede', 'attacco'] },

/* ---------------- BATTAGLIA ---------------- */
{ id: 'attacco', cat: 'Battaglia', titolo: 'Come si attacca',
  tag: 'attaccare conquista conquistare bersaglio invasione',
  testo: `<p>In fase <b>Attacca</b> puoi colpire una provincia nemica o neutrale <b>confinante via terra</b>, oppure una costa dentro la <b>portata di una tua nave</b>.</p>
<ul>
<li>Scegli tu <b>quanti uomini</b> mandare. Il difensore difende sempre con tutti.</li>
<li>Prima di confermare vedi la <b>probabilità di vittoria</b>.</li>
<li>Se vinci entri nella provincia: <b>le costruzioni restano</b> e diventano tue (il Generale nemico cade con la provincia).</li>
<li>Se perdi, i superstiti tornano indietro.</li>
</ul>`,
  vedi: ['battaglia', 'due-attacchi', 'limite-conquista', 'sbarco'] },

{ id: 'battaglia', cat: 'Battaglia', titolo: 'Probabilità e perdite',
  tag: 'percentuale probabilità vittoria morti perdite caduti calcolo',
  testo: `<p>Chi ha più uomini è favorito, e il vantaggio cresce più che in proporzione. Esempi con 5 difensori in terreno medio: 5 attaccanti → 50%, 8 → 72%, 10 → 80%.</p>
<p><b>Perdite</b>: i morti li fa il nemico. Uno scontro alla pari è un bagno di sangue per tutti; uno squilibrato costa poco a chi vince.</p>
<p>Il vincitore perde di solito fra il 60% e il 90% della forza nemica; chi viene respinto perde una parte delle sue truppe e torna indietro.</p>`,
  vedi: ['terreno', 'mura', 'mercenari', 'limite-conquista'] },

{ id: 'limite-conquista', cat: 'Battaglia', titolo: 'Limite di conquista',
  tag: 'minimo attaccanti respinto impossibile',
  testo: `<p>Sotto i <b>2 attaccanti ogni 3 difensori</b> la provincia <b>non può cadere</b>: l'attacco fa solo perdite.</p>
<p>Per essere davvero favorito servono circa <b>1,5 volte</b> i difensori.</p>`,
  vedi: ['battaglia'] },

{ id: 'due-attacchi', cat: 'Battaglia', titolo: 'Battaglie grandi: due attacchi',
  tag: 'secondo attacco prima carica battaglia lunga',
  testo: `<p>Se ci sono <b>più di 10 uomini per parte</b>, la battaglia si divide in due.</p>
<ul>
<li>Il <b>primo attacco</b> fa perdite a entrambi ma non conquista.</li>
<li>Poi, nella stessa fase e dalla stessa provincia, puoi lanciare il <b>secondo attacco</b>, che decide.</li>
</ul>
<p>In mezzo puoi fare altro (per esempio comprare mercenari).</p>`,
  vedi: ['attacco'] },

{ id: 'terreno', cat: 'Battaglia', titolo: 'Terreno: aperto o chiuso',
  tag: 'montagna monti foresta palude pianura steppa deserto',
  testo: `<p>Ogni provincia è <b>aperta</b> (pianure, steppe, deserti) o <b>chiusa</b> (monti, foreste, paludi). Conta il terreno della provincia <b>attaccata</b>.</p>
<table><tr><th>Rapporto forze</th><th>Chiuso</th><th>Aperto</th></tr>
<tr><td>1,5 a 1</td><td>64%</td><td>74%</td></tr>
<tr><td>2 a 1</td><td>73%</td><td>86%</td></tr>
<tr><td>3 a 1</td><td>82%</td><td>95%</td></tr></table>
<p>In montagna pochi uomini resistono a molti. Il pulsante <b>⛰ Terreno</b> colora la mappa.</p>`,
  vedi: ['battaglia', 'cavalieri'] },

{ id: 'mura', cat: 'Battaglia', titolo: 'Mura: Città, Capitale, Fortezza',
  tag: 'difesa bonus mura fortificazione',
  testo: `<ul>
<li>Città e Capitale: <b>+1</b> difensore.</li>
<li>Fortezza: <b>+2</b> difensori.</li>
<li>Generale: <b>+2</b> difensori (vale 2 anche quando attacca).</li>
</ul>
<p>Le mura difendono anche se la provincia è vuota.</p>`,
  vedi: ['fortezza', 'citta', 'generale'] },

{ id: 'capitale-presa', cat: 'Battaglia', titolo: 'Conquistare una Capitale o una Città nemica',
  tag: 'tesoro bottino capitale nemica presa citta nemica',
  testo: `<p><b>Città nemica</b>: <b>+1 Prestigio</b>.</p>
<p><b>Capitale nemica</b>:</p>
<ul>
<li><b>+2 Prestigio</b>.</li>
<li>Prendi <b>tutto il tesoro</b> del vinto: monete e scorte.</li>
<li>Se non hai una Capitale diventa la tua; se ce l'hai, scegli se tenerla come Città o promuoverla.</li>
<li>Il vinto perde 1 Prestigio e sposta la Capitale nella sua Città con più uomini, senza edifici del benessere (senza Città resta senza Capitale).</li>
<li>Le migliorie civiche su quella Capitale passano a te.</li>
</ul>`,
  vedi: ['capitale', 'prestigio'] },

/* ---------------- COSTRUZIONI ---------------- */
{ id: 'costi', cat: 'Costruzioni', titolo: 'Tabella dei costi',
  tag: 'prezzi listino quanto costa costo',
  testo: `<table><tr><th>Cosa</th><th>Monete</th><th>Altro</th></tr>
<tr><td>Strada</td><td>—</td><td>1 Pietra + 1 soldato</td></tr>
<tr><td>Nave</td><td>—</td><td>3 Legno + 1 soldato</td></tr>
<tr><td>Capitale</td><td>500</td><td>—</td></tr>
<tr><td>Città</td><td>800</td><td>3 Pietra, 2 Argilla, 2 Bestiame</td></tr>
<tr><td>Fortezza</td><td>1500</td><td>6 Pietra, 4 Legno, 4 Argilla, 2 Bestiame, 2 Grano</td></tr>
<tr><td>Veliero</td><td>1800</td><td>10 Legno, 2 Argilla, 4 Bestiame, 4 Grano</td></tr>
<tr><td>Mercato</td><td>600</td><td>3 soldati</td></tr>
<tr><td>Generale</td><td>200</td><td>3 Bestiame, 3 Grano, 1 Argilla</td></tr>
<tr><td>Mercenario</td><td>100</td><td>—</td></tr>
<tr><td>Guarnigione</td><td>—</td><td>1 Bestiame, 1 Grano, 1 Argilla</td></tr>
<tr><td>Cavaliere</td><td>50</td><td>1 Bestiame</td></tr>
<tr><td>Cannone</td><td>400</td><td>1 Pietra, 2 Argilla</td></tr>
<tr><td>Spia</td><td>200</td><td>—</td></tr>
<tr><td>Miglioria civica</td><td>—</td><td>3 della risorsa indicata</td></tr>
<tr><td>Ampliare il magazzino</td><td>1000</td><td>—</td></tr></table>
<p>Sono i prezzi base. In plancia puoi vedere un prezzo diverso: è lo sconto o il rincaro della Felicità di questo turno (vedi Festa e Malcontento).</p>`,
  vedi: ['festa', 'migliorie', 'magazzino'] },

{ id: 'capitale', cat: 'Costruzioni', titolo: 'Capitale',
  tag: 'sede seggio spostare capitale',
  testo: `<p>Costo: <b>500 monete</b>. Una sola per regno. È la cosa più importante da costruire.</p>
<ul>
<li>Senza Capitale <b>niente raccolta</b>, niente tasse, niente Popolarità.</li>
<li>Vale come una Città: difesa +1, paga le tasse, +1 recluta a turno.</li>
<li>Dà <b>1 strada gratuita</b>.</li>
<li>Si può <b>spostare</b> per altre 500 monete: la vecchia sede diventa Città, ma le migliorie civiche si perdono.</li>
</ul>
<p><b>Se perdi la Capitale</b> (conquistata o razziata): perdi <b>1 Prestigio</b> e la tua <b>Città con più uomini</b> diventa subito, gratis, la nuova Capitale, <b>senza edifici del benessere</b> (anche se quella Città ne aveva). Se non hai Città resti senza Capitale e devi costruirne una nuova.</p>`,
  vedi: ['citta', 'migliorie', 'popolarita', 'capitale-presa'] },

{ id: 'citta', cat: 'Costruzioni', titolo: 'Città',
  tag: 'citta capitale secondaria tasse',
  testo: `<p>Costo: <b>800 monete + 3 Pietra + 2 Argilla + 2 Bestiame</b>.</p>
<ul>
<li>Difesa <b>+1</b>, <b>+1 recluta</b> a turno, paga le <b>tasse</b>.</li>
<li>Fa da <b>capitale secondaria</b>: collega le province attorno a sé.</li>
<li>Alla costruzione dà <b>+1 Pietra</b> una volta sola.</li>
<li>Oltremare è l'unico modo per far produrre le terre conquistate via nave.</li>
</ul>`,
  vedi: ['tasse', 'collegamento', 'nave'] },

{ id: 'fortezza', cat: 'Costruzioni', titolo: 'Fortezza',
  tag: 'castello difesa militare',
  testo: `<p>Costo: <b>1500 monete + 6 Pietra + 4 Legno + 4 Argilla + 2 Bestiame + 2 Grano</b>.</p>
<ul>
<li>Difesa <b>+2</b>.</li>
<li>Ogni turno <b>fino a 5 soldati</b>: +1 nella sua provincia e <b>+1 in fino a 4 tue province confinanti</b>, le più sguarnite.</li>
<li>Non si costruisce dove c'è già una Capitale, una Città o un Mercato.</li>
</ul>`,
  vedi: ['mura', 'reclute'] },

{ id: 'strada', cat: 'Costruzioni', titolo: 'Strade',
  tag: 'strada collegare rete',
  testo: `<p>Costo: <b>1 Pietra + 1 soldato</b>. Collega due tue province confinanti.</p>
<p>Servono a <b>collegare</b> le province alla Capitale: solo le province collegate producono.</p>
<p>Una strada sparisce solo quando <b>entrambe</b> le province che collega passano ad altri.</p>`,
  vedi: ['collegamento'] },

{ id: 'collegamento', cat: 'Costruzioni', titolo: 'Province collegate',
  tag: 'collegata scollegata rete strade raccolta isolata',
  testo: `<p>Una provincia è <b>collegata</b> se dalla Capitale (o da una Città) ci arrivi percorrendo solo <b>strade fra tue province</b>.</p>
<p>Solo le province collegate producono risorse e contano per la Popolarità.</p>
<p>Le navi <b>non collegano</b>: oltremare serve una Città.</p>`,
  vedi: ['strada', 'citta', 'produzione'] },

{ id: 'mercato', cat: 'Costruzioni', titolo: 'Mercato',
  tag: 'banca commercio scambi',
  testo: `<p>Costo: <b>600 monete + 3 soldati</b>.</p>
<ul>
<li>Apre la <b>banca</b>: 2 unità di una risorsa → 1 di un'altra a scelta.</li>
<li>Apre le <b>carovane</b> e le <b>rotte commerciali</b> con gli altri regni. Su una provincia di una <b>rotta navale</b> diventa un <b>emporio commerciale</b>.</li>
<li>Non può stare nella stessa provincia di una Capitale, una Città o una Fortezza.</li>
</ul>`,
  vedi: ['banca', 'rotte'] },

{ id: 'smantellare', cat: 'Costruzioni', titolo: 'Smantellare un edificio',
  tag: 'smantellare demolire demolizione abbattere rimborso manutenzione',
  testo: `<p><b>Ogni</b> edificio si può smantellare, e <b>solo in fase Costruzioni</b>, nelle tue province: è amministrazione, non un atto di guerra. Si recupera <b>un quarto scarso</b> del prezzo — mai tutto, o conquistare (o disfare e rifare) varrebbe più che costruire.</p>
<table><tr><th>Edificio</th><th>Recuperi</th></tr>
<tr><td>Strada</td><td>+1 uomo</td></tr>
<tr><td>Nave</td><td>+1 uomo, +1 Legno</td></tr>
<tr><td>Mercato</td><td>+2 uomini, +100 monete</td></tr>
<tr><td>Città</td><td>+300 monete, +2 Argille</td></tr>
<tr><td>Fortezza</td><td>+400 monete, +2 Pietre, +1 Legno</td></tr>
<tr><td>Veliero</td><td>+500 monete, +3 Legni</td></tr></table>
<ul>
<li>Gli <b>uomini</b> tornano sulla provincia, fino al presidio massimo: se è già al completo si perdono.</li>
<li>La <b>Capitale</b> non si smantella: si <b>trasloca</b> (500 monete).</li>
<li>Serve anche a smettere di pagare la <b>manutenzione</b> di ciò che non rende più, e a liberarsi di un Mercato doppio o di una Fortezza presa al nemico.</li>
<li>Una <b>strada</b> in meno può staccare una provincia dalla Capitale e fermarne la raccolta. Le strade si smantellano dalla provincia, una per vicino.</li>
<li>Un Mercato che sparisce <b>scioglie subito</b> le rotte che vi facevano capolinea.</li>
<li>Le <b>migliorie civiche</b> (Sanità e Felicità) non si smantellano: una volta costruite restano.</li>
</ul>`,
  vedi: ['costi', 'manutenzione', 'collegamento'] },

{ id: 'spie', cat: 'Costruzioni', titolo: 'Spie',
  tag: 'spia spionaggio vedere nebbia perlustrare',
  testo: `<p>Costo: <b>200 monete</b>. Si manda in fase Costruisci.</p>
<ul>
<li>Guarda una provincia <b>fino a 5 confini</b> di distanza e le sue vicine, per <b>3 turni</b>.</li>
<li>Vede <b>di chi sono</b> e <b>cosa producono</b>, <b>non</b> quante truppe hanno.</li>
<li>Massimo <b>3 spie</b> insieme. Non si possono scoprire.</li>
<li>Si manda solo dove non vedi già.</li>
</ul>`,
  vedi: ['nebbia'] },

{ id: 'nebbia', cat: 'Costruzioni', titolo: 'Cosa vedo della mappa',
  tag: 'nebbia visibilità vista nascosto',
  testo: `<p>Vedi le tue province, quelle che confinano con te e quelle dentro la portata delle tue navi.</p>
<p>Più in là si vede con le <b>spie</b> o con un'<b>alleanza</b> (che condivide la vista).</p>`,
  vedi: ['spie', 'patti'] },

{ id: 'migliorie', cat: 'Costruzioni', titolo: 'Migliorie civiche: Sanità e Felicità',
  tag: 'acquedotto lebbrosario ospedale erboristeria macelleria teatro arene taverna sagra fiera benessere',
  testo: `<p>Si costruiscono <b>sulla Capitale</b> (dal turno 31 anche nelle altre città), una volta sola ciascuna. Costano una sola risorsa: <b>3 unità sulla Capitale</b>, <b>2 in una Città</b> — l'opera della capitale è la vetrina del regno, in provincia si fa con meno.</p>
<table><tr><th>Risorsa</th><th>Sanità</th><th>Felicità</th></tr>
<tr><td>Pietra</td><td>Acquedotto</td><td>Teatro</td></tr>
<tr><td>Legno</td><td>Lebbrosario</td><td>Palchi e arene</td></tr>
<tr><td>Argilla</td><td>Ospedale</td><td>Taverna</td></tr>
<tr><td>Grano</td><td>Erboristeria</td><td>Sagra del grano</td></tr>
<tr><td>Bestiame</td><td>Macelleria</td><td>Fiera del bestiame</td></tr></table>
<ul>
<li>Ognuna dà <b>+1</b> al suo indice (massimo 5), che alza il Benessere.</li>
<li>La <b>Sanità</b> protegge dalla peste e dalle malattie; la <b>Felicità</b> abbassa i prezzi.</li>
<li><b>Dal turno 41</b> (dal <b>48</b> nella partita online) la Sanità di <b>ogni città</b>, Capitale compresa, conta a ogni inizio turno:
<table><tr><th>Sanità</th><th>Effetto ogni turno</th></tr>
<tr><td>0–1</td><td>si ammalano 2 uomini nelle province attorno e 1 in città</td></tr>
<tr><td>2</td><td>si ammalano 2 uomini nelle province attorno</td></tr>
<tr><td>3</td><td>si ammala 1 uomo nelle province attorno</td></tr>
<tr><td>4</td><td>niente</td></tr>
<tr><td>5</td><td>+1 uomo in una provincia attorno a caso e +1 Fedeltà alla città</td></tr></table>
«Attorno» = le tue province confinanti via terra. Chi si ammala è perso. Si parte dalle più popolose; si ammalano solo i fanti e non si scende mai sotto il presidio minimo.</li>
<li>Ogni <b>5 turni</b> ognuna chiede 1 unità della sua risorsa, ovunque sia. Se manca diventa <b>dormiente</b>; se manca ancora <b>crolla</b>. Riattivarne una dormiente costa sempre <b>1</b>.</li>
<li>Spostare la Capitale le annulla. <b>Non si smantellano</b>: una miglioria costruita è per sempre.</li>
</ul>`,
  vedi: ['festa', 'peste', 'popolarita'] },

/* ---------------- RISORSE ED ECONOMIA ---------------- */
{ id: 'risorse', cat: 'Risorse ed economia', titolo: 'Le cinque risorse',
  tag: 'pietra legno grano bestiame argilla scorte',
  testo: `<p>Le risorse sono <b>Pietra, Legno, Grano, Bestiame, Argilla</b>. Ogni provincia ne produce al massimo una, <b>1 unità a turno</b>, se è collegata.</p>
<p>Le <b>monete</b> sono un canale a parte: arrivano dalle tasse.</p>`,
  vedi: ['collegamento', 'magazzino', 'banca'] },

{ id: 'tasse', cat: 'Risorse ed economia', titolo: 'Tasse e monete',
  tag: 'tassazione leggera normale dura entrate oro soldi',
  testo: `<p><b>Solo le Città pagano le tasse</b> (la Capitale conta come Città).</p>
<table><tr><th>Tassa</th><th>Monete per Città</th><th>Effetto su Popolarità</th></tr>
<tr><td>Leggera</td><td>50</td><td>migliore</td></tr>
<tr><td>Normale</td><td>100</td><td>media</td></tr>
<tr><td>Dura</td><td>150</td><td>peggiore</td></tr></table>`,
  vedi: ['popolarita', 'citta'] },

{ id: 'magazzino', cat: 'Risorse ed economia', titolo: 'Magazzino (tetto delle scorte)',
  tag: 'tetto limite eccedenza vendita automatica ampliare',
  testo: `<p>Puoi tenere al massimo un certo numero di unità <b>per ogni tipo</b> di risorsa.</p>
<p>Accanto a ogni scorta vedi quanta ne <b>entra o esce</b> al prossimo raccolto: conta raccolto, carovane e mantenimento in scadenza. La voce <b>popolarità</b> è il bonus o malus del regno (−2 unità in tutto a livello 1, −1 a 2, +1 a 4, +2 a 5): toglie dalle risorse più abbondanti e aggiunge alle più scarse fra quelle raccolte. La voce <b>politica</b> è quel che spostano nobiltà o popolo e i decreti in corso.</p>
<table><tr><th>Livello</th><th>Tetto per tipo</th><th>Costo</th></tr>
<tr><td>1</td><td>10</td><td>—</td></tr>
<tr><td>2</td><td>20</td><td>1000 monete</td></tr>
<tr><td>3</td><td>40</td><td>1000 monete</td></tr></table>
<p>A fine turno quel che supera il tetto si vende da solo: <b>50 monete ogni 3 unità</b>, il resto si perde.</p>
<p>Attenzione: passare al livello 2 <b>accende la manutenzione delle strutture</b>.</p>`,
  vedi: ['manutenzione'] },

{ id: 'manutenzione', cat: 'Risorse ed economia', titolo: 'Manutenzione',
  tag: 'mantenimento upkeep diserzione dormiente zzz costi fissi',
  testo: `<p><b>Truppe — ogni 7 turni, sempre:</b></p>
<ul><li>1 Grano ogni 15 fanti;</li><li>1 Bestiame ogni 5 cavalieri.</li></ul>
<p><b>Strutture — ogni 4 turni, solo con magazzino di livello 2 o più:</b></p>
<ul><li>1 Pietra ogni 5 strade;</li><li>1 Pietra per Capitale e per Fortezza;</li>
<li>1 Argilla per Città;</li><li>1 Legno per Mercato e per nave.</li></ul>
<p>Struttura non pagata → <b>💤 dormiente</b>: resta in piedi ma non rende. Si riattiva pagando («Salda la manutenzione»).</p>
<p>Truppe non pagate → <b>diserzione</b> a ogni turno scoperto (vedi sotto).</p>`,
  vedi: ['diserzione', 'magazzino', 'migliorie'] },

{ id: 'diserzione', cat: 'Risorse ed economia', titolo: 'Diserzione',
  tag: 'disertori grano mancante fame soldati scappano',
  testo: `<p>Se manca il <b>Grano</b> per le truppe, con <b>N</b> Grano mancanti a ogni turno partono:</p>
<ul><li>N fanti dalla Capitale (al massimo 2);</li>
<li>più 1 fante da N province diverse scelte a caso fra quelle con più di 4 uomini.</li></ul>
<p>Se manca il <b>Bestiame</b>, parte 1 cavaliere a turno.</p>
<p>Disertano per primi i mercenari. Mai sotto il presidio minimo.</p>`,
  vedi: ['manutenzione', 'mercenari'] },

{ id: 'festa', cat: 'Risorse ed economia', titolo: 'Festa e Malcontento (prezzi)',
  tag: 'sconto felicità malcontento prezzi più alti',
  testo: `<p>Il numero di migliorie di <b>Felicità</b> sulla Capitale cambia i prezzi del turno:</p>
<table><tr><th>Felicità</th><th>Effetto</th></tr>
<tr><td>0–1</td><td><b>Malcontento</b>: +100 monete sulle costruzioni in monete, +1 su una risorsa sorteggiata per le altre</td></tr>
<tr><td>2</td><td>niente</td></tr>
<tr><td>3</td><td>−1 su 1 tipo di risorsa sorteggiato</td></tr>
<tr><td>4</td><td>−1 su 2 tipi di risorsa</td></tr>
<tr><td>5</td><td>come 4, più −50 monete su Città, Fortezza, Mercato, Veliero</td></tr></table>
<p><b>Senza Capitale non c'è Malcontento</b>: finché non la costruisci paghi i prezzi base. Da quando c'è, vale la tabella.</p>
<p>Lo sconto vale sulle costruzioni che chiedono <b>almeno 2 unità di risorse</b>: più risorse diverse, o più unità della stessa. La Nave (3 Legno) scende a 2, il Veliero da 10 a 9 Legno, l'Argilla del Generale da 1 a 0. La Strada (1 Pietra e basta) e il Cavaliere (1 Bestiame) non si scontano, e nemmeno le migliorie civiche.</p>
<p>Il sorteggio cambia a ogni turno: per questo in plancia lo stesso oggetto può costare diversamente da un turno all'altro.</p>`,
  vedi: ['migliorie', 'costi'] },

/* ---------------- POPOLARITÀ E POLITICA ---------------- */
{ id: 'popolarita', cat: 'Popolarità e politica', titolo: 'Popolarità (da 1 a 5)',
  tag: 'popolarita contento malcontento difesa benessere tassa',
  testo: `<p>È la media di tre voci: <b>Difesa</b>, <b>Benessere</b> e <b>Tassa</b>.</p>
<table><tr><th>Livello</th><th>Reclute</th><th>Risorse</th></tr>
<tr><td>1</td><td>−2</td><td>−2</td></tr><tr><td>2</td><td>−1</td><td>−1</td></tr>
<tr><td>3</td><td>0</td><td>0</td></tr><tr><td>4</td><td>+1</td><td>+1</td></tr>
<tr><td>5</td><td>+2</td><td>+2</td></tr></table>
<ul>
<li><b>Difesa</b>: poche province non tue attorno alla Capitale (le terre di un <b>alleato</b> con alleanza piena o a tempo non contano come nemiche; neutrali e altri regni sì), molti soldati in Capitale (ogni uomo oltre il 5° conta, fino a 10), Generale in Capitale.</li>
<li><b>Benessere</b>: tipi diversi di risorse collegate, province di Grano e Bestiame, Sanità, Felicità. Dal ciclo IV (turno 31) si conta <b>per città</b>: la Capitale conta tutta la rete collegata, le altre città solo risorse e cibo entro 3 passi (vedi <i>Città</i>).</li>
<li><b>Tassa</b>: leggera 5, normale 3, dura 1.</li>
</ul>
<p>Nei primi 5 turni c'è un bonus d'avvio (+2 fino al turno 3, +1 fino al 5).</p>`,
  vedi: ['tasse', 'migliorie', 'generale'] },

{ id: 'citta', cat: 'Popolarità e politica', titolo: 'Città: Popolarità e Fedeltà (dal ciclo IV)',
  tag: 'citta fedelta rivolta donativi sussidio concessione specializzazione demolire benessere cibo',
  testo: `<p>Dal <b>ciclo IV (turno 31)</b> ogni Città ha la <b>sua</b> Popolarità e la sua <b>Fedeltà</b>. La Popolarità del regno è la media delle città, la <b>Capitale vale doppio</b>. Clicca l'icona di una città sulla mappa per la sua scheda.</p>
<ul>
<li><b>Benessere locale</b>: varietà di risorse e cibo si contano solo entro <b>3 passi</b> dalla città (strada 1, nave 2, Veliero 4). La <b>Capitale</b> non ha questo limite: conta tutte le province collegate del regno. Una <b>Concessione</b> (2 unità di una risorsa) vale, per 5 turni, come una provincia di quella risorsa nel Benessere della città (se è Grano o Bestiame, anche come cibo).</li>
<li><b>Scheda della città</b>: cliccando l'icona (o la sua riga nella Corona) si apre la sua Popolarità con il dettaglio di Sicurezza, Benessere e Tassa. La Corona mostra solo il livello del regno e una riga per città.</li>
<li><b>Migliorie civiche</b>: Sanità e Felicità si costruiscono anche nelle città, dalla loro scheda (Benessere). Ogni città ha le sue e le mantiene (1 risorsa ogni 5 turni).</li>
<li><b>Tassa</b>: si sceglie per ogni città, parte da Normale.</li>
<li><b>Fedeltà</b> (1–5): parte dalla <b>distanza dalla Capitale</b> in passi (un confine = 1 passo, anche su terre altrui; un tratto di mare = 4): entro 2 passi 4, entro 4 passi 3, entro 7 passi 2, oltre 1. Strade e navi non contano, poi cambia con Popolarità della città, Generale presente, donativi e politica. Per <b>alzarla</b>: alza la sua Popolarità (a 1-2 toglie 1, a 4-5 dà +1), mettici un Generale, fai un donativo, porta la sua Sanità a 5 (+1). La scheda della città elenca le leve ancora aperte. A Fedeltà 1 le tasse si dimezzano e si perde la specializzazione.</li>
<li><b>Rivolta</b>: Fedeltà 1 o 2 per <b>3 turni di fila</b> e la città diventa neutrale, con uomini e migliorie dentro. La Capitale non si ribella.</li>
<li><b>Donativi</b>: Sussidio (monete, costa di più con la distanza) o Concessione (sempre 2 unità di una risorsa, anche verso un'isola) danno <b>+1 Fedeltà per 5 turni</b>, al massimo +2.</li>
<li><b>Specializzazione</b>: una città può dare <b>+1</b> a turno di una risorsa della sua zona (province proprie collegate alla città entro 3 passi: più le navi che arrivano o arriverebbero in portata; non serve il collegamento alla Capitale, anche su un'isola). Un cambio a ciclo.</li>
<li><b>Smantellamento</b>: una Città (non la Capitale) si smantella <b>in fase Costruzioni</b> per <b>+300 monete e +2 Argille</b>; la provincia e gli uomini restano (vedi <i>Smantellare un edificio</i>).</li>
</ul>`,
  vedi: ['popolarita', 'tasse', 'migliorie'] },


{ id: 'politica', cat: 'Popolarità e politica', titolo: 'Politica: nobiltà o popolo',
  tag: 'nobilta popolo ceti decreti feudo politica del regno',
  testo: `<p>Le tue scelte spostano un ago fra <b>nobiltà</b> e <b>popolo</b>.</p>
<ul>
<li><b>Nobiltà forte</b> (estremo): <b>1 cavaliere gratis a ogni turno</b>, da schierare dove vuoi (dal turno 11).</li>
<li><b>Popolo forte</b> (estremo): <b>+100 monete</b> a ogni turno.</li>
</ul>
<p>L'ago ha 5 gradi: <b>Nobiltà forte</b>, <b>Pro-nobiltà</b>, <b>Equilibrio</b>, <b>Pro-popolo</b>, <b>Popolo forte</b>. Non si sceglie a mano: lo spostano i <b>decreti</b>.</p>
<p>La Popolarità decide <b>quanto</b> ricevi, la politica <b>come si divide</b>. In Equilibrio reclute e risorse seguono la tabella della Popolarità. Verso la nobiltà ricevi <b>+1 recluta e −1 risorsa</b>; verso il popolo <b>+1 risorsa e −1 recluta</b>. Il totale non cambia: se un lato non ha niente da togliere, il malus passa all'altro.</p>
<p>I gradi estremi aggiungono un privilegio:</p>
<ul>
<li><b>Nobiltà forte</b>: <b>1 cavaliere gratis a ogni turno</b>, da schierare dove vuoi (dal turno 11). Quelli non presi si accumulano.</li>
<li><b>Popolo forte</b>: <b>+100 monete</b> a ogni turno.</li>
</ul>`,
  vedi: ['decreti', 'cavalieri', 'popolarita'] },

{ id: 'decreti', cat: 'Popolarità e politica', titolo: 'Decreti del Consiglio della Corona',
  tag: 'decreto decreti consiglio corona torneo corvee feudo decime granai affranca servi franchigia seduta straordinario',
  testo: `<p>Un decreto sposta la politica di <b>un passo</b> verso la nobiltà o verso il popolo, e ha sempre un prezzo.</p>
<p><b>Quando</b>: solo mentre siede il <b>Consiglio della Corona</b>, due volte per ciclo (10 turni):</p>
<ul>
<li><b>Consiglio d'apertura</b>: i primi 3 turni del ciclo (turni 1-3, 11-13, 21-23…). Un regno nato da un evento lo ha anche nei suoi primi 3 turni.</li>
<li><b>Consiglio straordinario</b>: il 7° turno del ciclo (turni 7, 17, 27…), un turno solo.</li>
</ul>
<p>Ogni seduta vale <b>un decreto solo</b>. Si emana in qualunque fase del tuo turno e non la consuma. <b>Senza Capitale il Consiglio non siede</b>: niente decreti, e la politica resta ferma dov'era.</p>
<p><b>Il ritorno all'Equilibrio</b>: all'inizio di ogni ciclo l'ago torna indietro di un passo. Chi era a un estremo scende al moderato e perde il privilegio finché non emana un altro decreto. I favori si dimenticano: i decreti servono anche solo a mantenere la politica che hai.</p>
<p>Non puoi emanare un decreto che spingerebbe oltre l'estremo, né lo stesso decreto due volte nella stessa seduta. Su una provincia può esserci un solo decreto in corso.</p>
<table><tr><th>Decreto</th><th>Verso</th><th>Prezzo</th><th>Effetto</th></tr>
<tr><td>🏆 Bandisci un torneo</td><td>Nobiltà</td><td>200 monete + 2 Bestiame</td><td>Dal turno dopo, 1 cavaliere gratis da reclutare in Costruisci (dal ciclo II)</td></tr>
<tr><td>⛏ Corvée per i signori</td><td>Nobiltà</td><td>Una tua provincia con risorsa, collegata, non Capitale</td><td>+2 Pietra subito; quella provincia non raccoglie fino a fine ciclo</td></tr>
<tr><td>🏰 Concedi un feudo</td><td>Nobiltà</td><td>Una tua provincia non Capitale con almeno 5 uomini (cavalieri compresi)</td><td>La provincia torna <b>terra di nessuno per sempre</b>: gli uomini restano lì come presidio (i mercenari diventano fanti), ogni costruzione e nave si distrugge</td></tr>
<tr><td>💰 Esenta dalle decime</td><td>Popolo</td><td>300 monete</td><td>Nessun altro effetto</td></tr>
<tr><td>🌾 Apri i granai</td><td>Popolo</td><td>3 Grano</td><td>Nessun altro effetto</td></tr>
<tr><td>🔓 Affranca i servi</td><td>Popolo</td><td>2 uomini (oltre al presidio) da una tua provincia con risorsa, collegata</td><td>Fino a fine ciclo quella provincia rende +1 della sua risorsa</td></tr>
<tr><td>📜 Carta di franchigia</td><td>Popolo</td><td>Una tua Città, non Capitale</td><td>Dal turno dopo, quella Città non paga tasse per 3 turni</td></tr></table>
<p>Per ogni ceto c'è un decreto in monete, uno in risorse e uno che si paga sulla mappa: una strada resta sempre aperta, qualunque cosa ti manchi.</p>
<p>Corvée e affrancamento valgono solo su province <b>collegate</b>: su una scollegata non si raccoglie comunque. Se perdi la provincia, il suo decreto si spegne.</p>`,
  vedi: ['politica', 'cavalieri', 'tasse'] },

/* ---------------- MARE ---------------- */
{ id: 'nave', cat: 'Mare', titolo: 'Nave',
  tag: 'barca navi portata carico costa',
  testo: `<p>Costo: <b>3 Legno + 1 soldato</b>. Solo su provincia costiera.</p>
<ul>
<li>Porta <b>8 soldati</b>.</li>
<li>Portata <b>12</b> negli oceani, <b>18</b> nei mari chiusi (Mediterraneo, Mar Nero, Baltico…): la traversata di uno stretto, non di un mare intero.</li>
<li>Tutto ciò che è nella portata conta come <b>confinante</b>: si vede e si attacca.</li>
<li>La portata si conta da <b>tutta la costa</b> della provincia, non dal punto in cui è disegnata la nave. Vale anche per il Veliero, pure quando salpa in spedizione.</li>
<li><b>Panama e Suez sono chiusi</b>: i canali non esistono. Dai Caraibi al Pacifico si passa soltanto girando l'America; dal Mediterraneo all'Asia si passa dal Capo. Guatemala, Honduras, Nicaragua, Costa Rica, Panama e Antioquia toccano entrambi gli oceani, ma hanno il porto <b>solo sul lato del Golfo del Messico e dei Caraibi</b>: da lì si salpa e da lì si sbarca.</li>
<li><b>Prima di costruirla</b>: seleziona una tua provincia sul mare e premi <b>⛵ Nave</b> o <b>🚢 Veliero</b> in «Portata da qui»: le mete si accendono in azzurro sulla mappa. Oppure seleziona la provincia che ti interessa: la riga «Via mare» dice da quali tue coste ci si arriva (⚓ = la nave è già lì).</li>
</ul>`,
  vedi: ['sbarco', 'veliero', 'collegamento'] },

{ id: 'veliero', cat: 'Mare', titolo: 'Veliero',
  tag: 'vascello oceano spedizione rotta lunga',
  testo: `<p>Costo: <b>1800 monete + 10 Legno + 2 Argilla + 4 Bestiame + 4 Grano</b>.</p>
<ul>
<li>Porta <b>15 soldati</b>.</li>
<li>Portata <b>170</b> negli oceani, <b>120</b> nei mari.</li>
<li>Può partire in <b>spedizione</b> verso uno degli 8 punti cardinali e avanzare turno dopo turno: scegli la rotta sulla bussola e premi <b>Parti</b>. Il primo tratto lo fa all'inizio del tuo turno seguente: fino ad allora la vedi ancora vicino alla costa. Poi, a ogni turno, <b>approdi</b> su una costa in vista o la lasci <b>proseguire</b>.</li>
<li>Per <b>sbarcare</b> clicca sulla mappa una costa accesa: la nave si sceglie da sola. Vale anche per i Velieri già in mare.</li>
</ul>
<p>Suez non esiste: per l'Asia si passa dal Capo di Buona Speranza.</p>`,
  vedi: ['spedizioni', 'sbarco'] },

{ id: 'sbarco', cat: 'Mare', titolo: 'Sbarco (attacco dal mare)',
  tag: 'sbarcare invasione navale approdo',
  testo: `<ul>
<li>La nave lascia la sua provincia e combatte nella costa bersaglio, col terreno di quella.</li>
<li><b>Vinci</b>: nave e superstiti restano lì, e la portata si misura dalla nuova costa.</li>
<li><b>Perdi</b>: perdi <b>tutti</b> gli uomini e la nave passa al difensore. Niente ritirata.</li>
</ul>
<p>Le terre prese via mare <b>non producono</b> finché non ci costruisci una Città.</p>`,
  vedi: ['nave', 'citta'] },

{ id: 'spedizioni', cat: 'Mare', titolo: 'Spedizioni e naufragi',
  tag: 'naufragio rotta lunga mare aperto',
  testo: `<p>Ogni turno in mare aperto c'è il rischio di perdere parte della ciurma: piccolo al primo turno (15% di perdere il 10%), poi sempre più alto; al 7° turno la perdita è certa. Muoiono prima i mercenari.</p>
<p>Se il mare si prende tutti è <b>naufragio</b>. Da una spedizione non si torna: o si approda, o si paga il mare.</p>`,
  vedi: ['veliero'] },

/* ---------------- DIPLOMAZIA ---------------- */
{ id: 'contatto', cat: 'Diplomazia', titolo: 'Con chi posso trattare',
  tag: 'contatto conoscere regni araldo contatto via mare',
  testo: `<p>Tratti (araldi, patti, chat privata) solo con i regni <b>in contatto</b>:</p>
<ul>
<li>che confinano con te ora o hanno confinato in passato;</li>
<li>con cui hai un patto;</li>
<li>raggiunti con il <b>⛵ Contatto via mare</b>: una tua nave arriva a toccare una loro provincia (una volta per turno, la nave non si consuma).</li>
</ul>
<p>Vederli con una spia non basta.</p>`,
  vedi: ['patti', 'nave'] },

{ id: 'parlare-ia', cat: 'Diplomazia', titolo: 'Parlare con i regni dell’IA',
  tag: 'chat ia bot risposte tono registro promesse araldo',
  testo: `<p>I regni guidati dall’IA <b>rispondono in chat</b>, in privato e in piazza, con il carattere del loro regno.</p>
<ul>
<li>Ti rispondono <b>nel tuo stesso tono</b>: se scrivi aulico ti rispondono aulico, se scrivi diretto ti rispondono diretto. Imparano come scrivi dai tuoi messaggi, partita dopo partita.</li>
<li>Le <b>parole</b> sono loro, la <b>sostanza</b> no: accettare, rifiutare, minacciare o prendere tempo lo decide il motore sullo stato vero della partita. Non si convince un regno a parole.</li>
<li>I popoli d'America all'inizio ti <b>corteggiano</b>: ti promettono ricchezze se non li attacchi e ti chiedono aiuto contro il loro rivale di sempre, pagandoti in oro e merci. Se accetti, lo scambio arriva davvero.</li>
<li>I popoli d'America ti giudicano da quello che <b>fai</b>: finché non li tocchi sei un ospite, se ti prendi mezzo continente ti avvertono, se attacchi loro o i loro vicini rompono i rapporti e non tornano indietro.</li>
<li>Un regno conosce solo ciò che gli hai <b>scritto tu</b> o che hai detto in <b>piazza</b>: le tue lettere agli altri non le legge nessuno.</li>
<li>Ogni tanto sono <b>loro a scriverti per primi</b>, in privato e sempre <b>durante il loro turno</b>: un torto fresco da ricordare, una domanda su da che parte stai, uno scambio o un patto da proporre, un saluto al primo contatto.</li>
<li>Quando promettono qualcosa («<i>al nostro turno vi manderemo l’araldo</i>») l’impegno è <b>vero</b>: l’azione è già in coda per il loro turno.</li>
</ul>`,
  vedi: ['contatto', 'patti'] },

{ id: 'patti', cat: 'Diplomazia', titolo: 'Patti',
  tag: 'alleanza non belligeranza tregua vassallaggio commercio preferenziale rinforzi vista',
  testo: `<ul>
<li><b>Non belligeranza</b>: niente attacchi reciproci.</li>
<li><b>Alleanza</b> (anche a tempo): niente attacchi, <b>vista condivisa</b>, <b>rinforzi</b>.</li>
<li><b>Rinforzi</b>: potete mandarvi truppe.</li>
<li><b>Commercio preferenziale</b>: migliora i rapporti, sconta i dazi sulle rotte navali e apre le rotte commerciali anche senza un rapporto Amichevole.</li>
</ul>
<p>Un patto vale solo se <b>tutti e due</b> accettano. Romperlo peggiora i rapporti; rompere un'<b>alleanza</b> costa <b>−1 Prestigio</b>. I patti leggeri si sciolgono gratis.</p>`,
  vedi: ['rapporti', 'corpi', 'rotte'] },

{ id: 'rapporti', cat: 'Diplomazia', titolo: 'Rapporti fra regni',
  tag: 'standing reputazione relazioni fiducia rancore',
  testo: `<p>La mappa del foglio <b>Diplomazia</b> colora ogni regno in contatto secondo il rapporto con te: verde amico, rosso nemico, più scuro = più forte; tu sei bianco, i neutrali grigi, le altre terre grigio scuro. Filo pieno = alleanza, punteggiato = altro patto, rosso = guerra. Clicca un regno per aprirne la scheda. Le caselle in alto sono filtri: un clic mostra solo quei regni, un altro clic li rimostra tutti.</p>
<p>Il rapporto si chiama <b>Alleati</b> solo se avete firmato un'alleanza (piena o a tempo). Senza, per quanto sia buono, al massimo siete <b>Amichevoli</b>.</p>
<p>Ogni coppia di regni ha un punteggio di rapporti. Migliorano con: stessa fede, scambi conclusi, rinforzi ricevuti, patti firmati.</p>
<p><b>Attivi commercialmente</b> (+10): vale quando avete una rotta commerciale aperta, oppure almeno <b>3 scambi</b> su una rotta navale (se ne conta uno a turno).</p>
<p>Peggiorano con: province prese, attacchi, patti traditi, fedi rivali e confini senza accordi: −6 se vi toccate e non avete patti, altri <b>−8</b> (<b>confini armati</b>) se l'altro tiene più di <b>6 soldati</b> in tutto nelle province che toccano le tue. Un patto qualsiasi toglie entrambi.</p>
<p>Con rapporti molto bassi i patti non si firmano.</p>`,
  vedi: ['patti', 'fede'] },

{ id: 'fronte', cat: 'Diplomazia', titolo: 'Mostra fronte',
  tag: 'aprire fronte alleato confine',
  testo: `<p>Dal foglio Diplomazia puoi <b>aprire a un alleato</b> il tuo confine con un nemico. È una tua concessione, revocabile quando vuoi.</p>
<p>Serve perché l'alleato possa mandarti un <b>corpo di spedizione</b> su quel fronte.</p>
<p>Anche una <b>richiesta di rinforzi</b> apre il fronte: finché è aperta, l'alleato può mandare il corpo sulla provincia che hai indicato, se confina con un nemico.</p>`,
  vedi: ['corpi'] },

{ id: 'corpi', cat: 'Diplomazia', titolo: 'Corpi di spedizione',
  tag: 'truppe alleate esercito presso alleato testa di ponte',
  testo: `<p>Puoi mandare un'armata in una provincia di un alleato. Gli uomini restano <b>tuoi</b> e li comandi tu nel tuo turno.</p>
<ul>
<li>Serve un patto di <b>alleanza o rinforzi</b> e che l'alleato ti abbia <b>aperto il fronte</b>.</li>
<li>L'invio usa tutto lo spostamento del turno. Il corpo si usa dal turno dopo.</li>
<li>Su una provincia tieni <b>un corpo solo</b>: un secondo invio lì si unisce agli uomini già presenti.</li>
<li>Difende insieme all'alleato. Se la provincia cade, cade anche il corpo.</li>
<li>Da lì puoi attaccare i nemici vicini; le conquiste sono tue. Non puoi attaccare chi ti ospita.</li>
<li>Se il patto finisce, il corpo torna a casa da solo.</li>
</ul>`,
  vedi: ['fronte', 'patti'] },

/* ---------------- GUERRA DICHIARATA ---------------- */
{ id: 'guerra', cat: 'Guerra dichiarata', titolo: 'Dichiarare guerra',
  tag: 'guerra dichiarazione schierarsi alleanza di guerra',
  testo: `<p>Dal foglio Diplomazia dichiari guerra a un regno <b>in contatto</b>. Se avevi un patto con lui, si rompe.</p>
<p>Tutti i regni in contatto con le due parti vengono avvisati e possono <b>schierarsi</b> da una parte, in qualunque turno.</p>
<p>Un alleato non è obbligato a combattere: può anche solo mandare <b>monete</b> al capo (sussidio di guerra).</p>
<p>Chi subisce la dichiarazione <b>deve rispondere entro 2 turni</b> (vedi <i>Rispondere a una dichiarazione</i>).</p>`,
  vedi: ['ultimatum', 'bottino', 'fine-guerra'] },

{ id: 'ultimatum', cat: 'Guerra dichiarata', titolo: 'Rispondere a una dichiarazione',
  tag: 'ultimatum accettare guerra riscatto 300 rispondere silenzio',
  testo: `<p>Se ti dichiarano guerra hai <b>2 dei tuoi turni</b> per rispondere, dal foglio Diplomazia → Guerre in corso:</p>
<ul>
<li><b>⚔ Accetta la guerra</b> (vale anche <b>attaccare</b> chi te l'ha dichiarata, o un suo alleato): <b>300 monete</b> diventano il bottino di partenza per ciascun capo, e poi crescono di turno in turno.</li>
<li><b>💰 Paga 300</b>: è una <b>resa</b>. La guerra finisce, chi ti ha attaccato incassa 300 monete. In cambio, se ti attacca <b>entro 2 turni</b> perde <b>2 Prestigio</b>.</li>
<li><b>Non rispondi</b>: alla fine del tuo 2° turno paghi <b>300 monete d'ufficio</b>, e attaccarti dopo <b>non costa nulla</b>.</li>
</ul>
<p>Se ti arrendi prima di aver risposto, conta come se avessi accettato: paghi i 300 più la tua quota. Quel che non hai diventa debito.</p>`,
  vedi: ['guerra', 'bottino', 'fine-guerra'] },

{ id: 'bottino', cat: 'Guerra dichiarata', titolo: 'Bottino di guerra',
  tag: 'quota debito di guerra pagare risarcimento',
  testo: `<p>Ogni turno di guerra matura una <b>quota</b>: <b>100 monete</b> per i capi, <b>50</b> per gli alleati (da quando si sono schierati).</p>
<ul>
<li>Se la guerra è stata <b>accettata</b>, ogni capo parte già da <b>300 monete</b> di quota.</li>
<li>Alla fine, <b>chi perde paga</b> la propria quota; chi vince si divide il totale in proporzione.</li>
<li>Chi non può pagare fa <b>debito</b>: gli vengono tolte fino a 200 monete a turno finché non salda.</li>
<li>Un alleato può <b>ritirarsi</b> gratis: la sua quota si ferma, ma se la sua parte perde la paga lo stesso, e se vince non incassa.</li>
</ul>`,
  vedi: ['guerra', 'fine-guerra'] },

{ id: 'fine-guerra', cat: 'Guerra dichiarata', titolo: 'Come finisce una guerra',
  tag: 'resa pace bianca negoziata trattato arrendersi',
  testo: `<ul>
<li><b>Resa</b>: uno dei due capi si arrende e perde. È l'unico modo di perdere: la caduta della Capitale non basta.</li>
<li><b>Riscatto</b>: nei primi 2 turni chi ha subito la dichiarazione può pagare 300 monete e chiudere, perdendo 1 Prestigio (vedi <i>Rispondere a una dichiarazione</i>).</li>
<li><b>Pace bianca</b>: solo nei <b>primi 2 turni</b>, se entrambi i capi accettano. Il bottino in palio si cancella e nessuno paga.</li>
<li><b>Pace negoziata</b>: in <b>qualunque turno</b> un capo propone una cifra, pagata dal suo schieramento o dall'altro, fino al bottino pieno maturato da chi paga. Se l'altro capo accetta, la guerra finisce e si paga solo quella cifra, divisa fra i membri in proporzione alle quote; quel che manca in cassa diventa debito. Non è una resa: attaccare dopo non costa Prestigio. Se rifiuta, si combatte ancora e si può proporre di nuovo.</li>
<li>Attaccare chi si è arreso <b>entro i 2 turni successivi</b> alla resa costa <b>−2 Prestigio</b>.</li>
</ul>`,
  vedi: ['bottino', 'premi-guerra'] },

{ id: 'premi-guerra', cat: 'Guerra dichiarata', titolo: 'Premi di guerra',
  tag: 'prestigio guerra vittoria sconfitta resa provincia 100 monete conquista',
  testo: `<p>Ogni provincia tolta al <b>nemico di guerra</b> (il capo o un suo alleato già entrato) paga <b>100 monete</b> invece di 50. Le terre neutrali e gli altri regni pagano sempre 50.</p>
<p>Quando la guerra finisce cambia il <b>Prestigio</b>:</p>
<table><tr><th>Come finisce</th><th>Capo che vince</th><th>Capo che perde</th></tr>
<tr><td><b>Vittoria piena</b>: resa dal 3° turno di guerra, con almeno 2 province diverse prese al nemico</td><td>+5</td><td>−2</td></tr>
<tr><td>Resa prima di allora</td><td>+1</td><td>−2</td></tr>
<tr><td>Riscatto di 300 monete, anche d'ufficio</td><td>+1</td><td>−1</td></tr>
<tr><td>Pace negoziata</td><td>+2 a chi incassa, solo con le condizioni della vittoria piena</td><td>0</td></tr>
<tr><td>Pace bianca</td><td>0</td><td>0</td></tr></table>
<ul>
<li><b>Alleati entrati in guerra</b>: +2 se vincono (+1 se la vittoria non è piena), −1 se il loro capo si arrende. Chi si è solo schierato non guadagna e non perde.</li>
<li>Chi si <b>ritira</b> non prende il premio, ma perde 1 se il suo schieramento si arrende.</li>
<li>Il foglio <b>Diplomazia → Guerre</b> mostra quante province ogni schieramento ha strappato all'altro e quante ne tiene ancora. Lo vedono anche i regni esterni avvisati della guerra, che a ogni turno di conquiste ricevono una notizia in <b>📣 Aggiornamenti</b>.</li>
<li>Contano insieme le province prese da tutto lo schieramento. Il Prestigio non scende mai sotto zero.</li>
<li>Le guerre dichiarate prima di questa regola finiscono con le regole di allora.</li>
</ul>`,
  vedi: ['fine-guerra', 'prestigio'] },

/* ---------------- FEDE ---------------- */
{ id: 'fede', cat: 'Fede', titolo: 'Fede e conquista',
  tag: 'religione cattolici ortodossi sunniti sciiti protestanti conversione',
  testo: `<p>Ogni provincia ha una fede. Quando la conquisti <b>prende la fede del tuo regno</b> (quella della tua Capitale) e la tiene anche dopo gli scismi.</p>
<p>La fede conta per le <b>razzie</b> delle neutrali (solo fedi diverse razziano) e per i <b>rapporti</b> fra regni (stessa fede aiuta, fedi rivali peggiorano).</p>`,
  vedi: ['scismi', 'neutrali', 'rapporti'] },

{ id: 'scismi', cat: 'Fede', titolo: 'Scismi',
  tag: 'grande scisma riforma protestante',
  testo: `<p>Durante la partita la cristianità si divide:</p>
<ul><li><b>Grande Scisma</b> (turno 5): cattolici e ortodossi.</li>
<li><b>Riforma</b> (turno 52): nascono i protestanti.</li></ul>
<p>Le province che hai conquistato seguono la fede del tuo regno, non lo scisma.</p>`,
  vedi: ['fede'] },

/* ---------------- COMMERCIO ---------------- */
{ id: 'banca', cat: 'Commercio', titolo: 'Banca 2:1',
  tag: 'cambio scambio risorse banca',
  testo: `<p>Con un Mercato cambi <b>2 unità</b> di una risorsa in <b>1</b> di un'altra a scelta. Sempre disponibile, in qualunque fase del tuo turno.</p>
<p>In cima al foglio <b>Mercato</b> vedi quanto rende il regno a ogni turno e da dove viene: province, città, popolarità, carovane. La mappa mostra risorse, città specializzate, carovane e rotte navali: le risorse sbiadite sono in province <b>non collegate</b> e non si raccolgono.</p>`,
  vedi: ['mercato', 'carovane'] },

{ id: 'carovane', cat: 'Commercio', titolo: 'Carovane fra regni',
  tag: 'scambio proposta commercio regni',
  testo: `<p>Con un Mercato proponi scambi di risorse o monete a un altro regno. L'altro accetta o rifiuta. Non puoi mandare una seconda carovana a chi non ha ancora risposto.</p>
<p>Ogni scambio concluso migliora i rapporti.</p>`,
  vedi: ['banca', 'rotte'] },

{ id: 'rotte', cat: 'Commercio', titolo: 'Rotte commerciali',
  tag: 'rotta corridoio carovana fissa razziare',
  testo: `<p>Un accordo permanente fra due Mercati di regni diversi: ogni turno parte una carovana con fino a 2 risorse concordate e <b>+50 monete a testa</b>.</p>
<p>Servono: un Mercato a testa, un rapporto almeno <b>Amichevole</b> e un <b>corridoio di terra</b> fra i due Mercati. L'alleanza non serve: qualche scambio e una non belligeranza di solito bastano. Col patto di <b>commercio preferenziale</b> la apri anche con rapporti più freddi. Ogni Mercato regge al massimo 2 rotte (1 per regno).</p>
<p>Chi possiede una provincia del corridoio può <b>lasciar passare</b> o <b>razziare</b> (si prende il carico, ma peggiora i rapporti con entrambi).</p>
<p>Se uno dei due Mercati cade, la rotta si scioglie.</p>
<p>Anche i <b>regni dell'IA</b> rispondono alle proposte, nel loro turno, e ne mandano. Accettano se la merce che ricevono vale quella che danno, se la possono mandare ogni turno e se con te non sono Tesi, Ostili o in guerra.</p>`,
  vedi: ['mercato', 'patti', 'rottenavali'] },

{ id: 'rottenavali', cat: 'Commercio', titolo: 'Rotte navali',
  tag: 'mare lotto ordine prezzo dazio snodo stretto approdo emporio embargo',
  testo: `<p>Quattro rotte fisse sul mare: Tratta Boreale, Rotta del Levante, Via delle Spezie e Seta Orientale. Compri e vendi con chiunque sia sulla stessa rotta, anche se non vi conoscete.</p>
<p><b>Empori commerciali.</b> Per comprare e vendere ti serve un emporio in una delle province della rotta (anche una provincia di uno snodo va bene):</p>
<ul>
<li>un <b>Mercato attivo</b> in quella provincia: la nave non serve;</li>
<li>oppure la <b>Capitale</b> in quella provincia, con <b>una nave in porto</b>.</li>
</ul>
<p>Città e Fortezza non fanno emporio, e dove ci sono il Mercato non si può costruire. Nel foglio Mercato vedi solo le rotte su cui possiedi almeno una provincia: empori in <b>verde mare</b>, snodi in <b>porpora</b>. Le voci già aperte restano anche se la nave della Capitale salpa; se perdi il Mercato si chiudono e tutto torna a te.</p>
<ul>
<li><b>Lotto</b>: metti in vendita una risorsa. Accetti sempre monete e, se vuoi, fino a 2 altre risorse.</li>
<li><b>Ordine</b>: cerchi una risorsa e dici quanto paghi al massimo (100, 150 o 200 l'una). Le monete restano in custodia, quel che avanza torna a te.</li>
<li>Al massimo <b>3 voci aperte</b> per emporio. Scadono dopo <b>3 turni</b> e tutto torna a casa.</li>
</ul>
<table><tr><th>Merce sulla rotta</th><th>Prezzo</th></tr>
<tr><td>Abbondante</td><td>100</td></tr><tr><td>Normale</td><td>150</td></tr><tr><td>Rara</td><td>200</td></tr></table>
<p><b>Snodi strategici e dazi.</b> Chi possiede <b>entrambe le province</b> di uno snodo, con una <b>Città</b> o la <b>Capitale</b> su almeno una, può chiedere 0, 50 o 100 monete a scambio. Paga chi compra e più snodi si sommano. Gli alleati passano gratis; col commercio preferenziale si paga un gradino in meno. Lo snodo si può anche <b>chiudere</b> a un regno: è un atto ostile.</p>
<p><b>Chi compra</b> vede per <b>3 turni</b> gli empori e gli snodi lungo il viaggio: colore del regno e risorse, mai le truppe.</p>
<p>Dopo <b>3 scambi</b> con lo stesso regno, contandone uno a turno, siete <b>in contatto</b> e potete trattare; da lì siete anche <b>attivi commercialmente</b>, e il rapporto migliora.</p>`,
  vedi: ['mercato', 'banca', 'patti'] },

/* ---------------- EVENTI ---------------- */
{ id: 'peste', cat: 'Eventi', titolo: 'Peste Nera',
  tag: 'peste epidemia sanità morti',
  testo: `<p>Colpisce i regni per diversi turni a metà del Trecento (turni 35–40). Ne restano fuori, lontani dalla rotta del contagio: <b>Mongoli, Sultanato di Delhi, Impero Giapponese, Regno di Ayutthaya, Impero Cinese, Danimarca, Svezia ed Etiopia</b>.</p>
<p>Più alta è la <b>Sanità</b> della Capitale, meno uomini muoiono. Con Sanità 0–2 salta anche il raccolto del turno dopo.</p>
<table><tr><th>Sanità</th><th>Capitale</th><th>ogni Città</th><th>altre province</th><th>raccolto</th></tr>
<tr><td>0</td><td>3</td><td>2</td><td>2 in tutte</td><td>bloccato</td></tr>
<tr><td>1</td><td>3</td><td>—</td><td>2 nelle 3 più popolose</td><td>bloccato</td></tr>
<tr><td>2</td><td>2</td><td>2</td><td>2 nelle 3 più popolose</td><td>bloccato</td></tr>
<tr><td>3</td><td>1</td><td>2</td><td>2 nelle 3 più popolose</td><td>libero</td></tr>
<tr><td>4</td><td>1</td><td>1</td><td>1 nelle 3 più popolose</td><td>libero</td></tr>
<tr><td>5</td><td>1</td><td>1</td><td>1 nella più popolosa</td><td>libero</td></tr></table>
<p>I cavalieri si salvano dove i fanti sono almeno il triplo. Il Generale non muore mai di peste.</p>`,
  vedi: ['migliorie'] },

{ id: 'eventi', cat: 'Eventi', titolo: 'Eventi storici',
  tag: 'crociata crociate nuovi regni invasioni cronache pergamena',
  testo: `<p>La storia va avanti da sola: crociate, invasioni, nuovi regni che nascono sulla mappa, scismi, la peste.</p>
<p>Quando un evento ti tocca, la notizia arriva fra gli <b>📣 Aggiornamenti</b>.</p>`,
  vedi: ['peste', 'scismi'] },

{ id: "popoli-america", cat: "Eventi", titolo: "Popoli d’America",
  tag: "indigeni america aztechi maya inca muisca tupi mapuche",
  testo: `<p>Sei popoli di Centro e Sud America sono <b>regni veri</b>, giocati dall’IA: <b>Aztechi, Maya, Muisca, Inca, Tupi-Guaraní e Mapuche</b>. Nascono dal 1470 (nelle partite in rete già in corso, subito).</p>
<p>Nascono piccoli, con <b>3 province</b> a testa (mai più di 4) e 6 uomini per provincia: il resto delle Americhe è terra di nessuno, e devono conquistarsela come tutti. Valgono le regole di tutti. Sono rivali fra loro, hanno ciascuno un proprio carattere e ti scrivono in chat (primo incontro, sbarchi, attacchi, trame contro i loro rivali), armano una Nave appena possono per mandare ambasciatori agli europei arrivati nei loro mari (dal Messico fino a Cuba, mai oltre l’oceano) e a fine ciclo ricevono <b>5 reclute</b> libere. Non entrano nella classifica del prestigio.</p>`,
  vedi: ["eventi"] },

/* ---------------- PRESTIGIO E OBIETTIVI ---------------- */
{ id: 'prestigio', cat: 'Prestigio e obiettivi', titolo: 'Prestigio',
  tag: 'punti prestigio punteggio classifica',
  testo: `<p>Un solo contatore, che non si azzera mai. Si guadagna e si perde così:</p>
<ul>
<li><b>Obiettivi</b> del ciclo: 5 / 3 / 2 punti.</li>
<li><b>Capitale nemica</b> conquistata: +2.</li>
<li><b>Città nemica</b> conquistata: +1.</li>
<li><b>La tua Capitale</b> perduta: −1.</li>
<li><b>Alleanza</b> rotta: −1.</li>
<li>Attaccare chi ti si è arreso in guerra, entro i 2 turni successivi: −2.</li>
<li><b>Guerra dichiarata</b> vinta: fino a +5; persa: fino a −2 (vedi <i>Premi di guerra</i>).</li>
</ul>`,
  vedi: ['obiettivi', 'premi-guerra', 'scopo'] },

{ id: 'obiettivi', cat: 'Prestigio e obiettivi', titolo: 'Obiettivi del ciclo',
  tag: 'obiettivo primario secondario terziario ciclo dieci turni leva',
  testo: `<p>La partita è divisa in <b>cicli di 10 turni</b>. A ogni ciclo ogni regno riceve tre obiettivi ispirati alla sua storia:</p>
<table><tr><th>Obiettivo</th><th>Prestigio</th><th>Soldati bonus</th></tr>
<tr><td>Primario</td><td>5</td><td>5</td></tr>
<tr><td>Secondario</td><td>3</td><td>3</td></tr>
<tr><td>Terziario</td><td>2</td><td>2</td></tr>
<tr><td>Bonus (solo regni nati nel Trecento)</td><td>5</td><td>—</td></tr></table>
<p>Il quarto obiettivo <b>Bonus</b> dei regni nati tardi dà solo prestigio, nessun soldato. I soldati bonus arrivano come reclute libere <b>all'inizio del ciclo dopo</b>. Gli obiettivi si vedono dal pulsante 🎯.</p>
<p>Nel <b>single player</b>, dal secondo ciclo, la difficoltà segue i tuoi risultati: dopo un ciclo perfetto gli obiettivi chiedono più uomini e più province (al livello Difficile il Secondario può chiedere due cose insieme); dopo un ciclo andato male sono più morbidi.</p>
<p><b>Chi corre avanti alla storia</b>: se tieni 3 o più province che il tuo regno a quel secolo non aveva ancora, il Primario resta quello storico ma chiede anche di <b>governare le conquiste</b>: presidiarle, fondarvi una Città e, se sono tante, tenere alta la Popolarità. Il Secondario chiede di collegarle alla Capitale. In cambio non ti si chiede di allargarti ancora.</p>`,
  vedi: ['prestigio'] }

];
