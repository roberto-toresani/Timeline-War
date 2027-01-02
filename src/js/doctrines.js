// ============================================================
// DOTTRINE — il CARATTERE STORICO di un regno, sopra la sua strategia.
//
// Una strategia di bot.js (espansione, costruttore, opportunista, predone) dice
// COME si gioca; una dottrina dice PERCHÉ e CONTRO CHI. Serve ai regni che
// nascono per evento (js/events.js) a metà partita — Selgiuchidi, Portogallo,
// Bulgaria, Norvegia e Svezia — che non sono regni generici: hanno tre città da
// prendere, un nemico solo, una fede che non firma coi cristiani, un mare da
// attraversare, una terra su cui non scendono.
//
// Modulo PURO come religions.js/popularity.js: qui c'è solo il sapere (la
// tabella e le domande che le si pongono). Chi la applica è bot.js — negli
// attacchi (bestAttack) e nella diplomazia — e nessun altro. Un regno senza
// dottrina non paga niente di tutto questo: gioca come ha sempre giocato.
//
// FORMA DI UNA DOTTRINA (tutti i campi sono facoltativi)
//   bot          strategia di partenza (chiave di Bot.STRATEGIES)
//   fede         famiglia di fede DICHIARATA: ripiego quando il regno non ha
//                (ancora, o più) una Capitale da cui leggerla
//   vietaFede    famiglie con cui non si firma nulla, mai
//   amici        regni che non si attaccano (salvo che per una `meta`) e con cui
//                si tratta anche attraverso una barriera di fede
//   pattoAmico   il patto che si CERCA con un amico (assente = non lo si propone)
//   pattiAmici   lo stesso, amico per amico: { nomeRegno: tipoDiPatto }
//   custodia     { contro:[regni], peso }: chi tocca le tue terre o quelle più a
//                sud della tua frontiera settentrionale diventa, LÌ, un nemico
//                (il Mali contro i Mori)
//   limiteNord   id di una provincia: non si conquista niente il cui centro stia
//                più a nord del suo bordo settentrionale (il Mali e la Mauritania)
//   nemici       regni da colpire per primi, e con cui non si firma niente
//   pesoNemici   moltiplicatore del punteggio d'attacco contro un nemico
//   mete         province che valgono più di ogni altra cosa finché non sono tue
//   pesoMete     quanto vale una meta, in premio d'attacco
//   marcia       un BINARIO di conquista: tappe ORDINATE {peso, prov:[…]}, da
//                dove si parte a dove si vuole arrivare. Le sue province sono
//                mete a tutti gli effetti, ma ognuna pesa quanto la SUA tappa —
//                è così che l'Orda va a occidente invece che in Cina
//   nessunPatto  non firma niente con nessuno, mai (l'Orda: la sua storia è
//                arrivare, non trattare)
//   senzaFede    non ha una religione propria: ASSIMILA quella delle terre che
//                conquista e non converte nessuno (l'Orda)
//   soloMete     non conquista NIENT'ALTRO che le proprie mete (le tappe della
//                marcia comprese) e le province che gli sono state strappate.
//                È il freno dei regni che seguono una storia sola: l'Orda che
//                deve correre a occidente invece di mangiarsi la Cina, i
//                Bulgari che vogliono la Bulgaria e poi basta
//   vietate      province su cui non si mette piede (la Danimarca dei nordici)
//   conservatore preso ciò che voleva, attacca solo terre di nessuno e i nemici
//   soloMare     non si espande via terra: difende, commercia e va per mare
//   coloniale    quando può, arma il Veliero e salpa a fondare colonie
//   rotte        le direzioni delle spedizioni coloniali, a turni alterni
//   chat         le VOCI del regno in chat (proposta dell'utente): il suo
//                carattere si sente, non solo si subisce. Un oggetto con liste di
//                frasi per categoria — `nemico` (ossessione per il nemico
//                dichiarato, col segnaposto {nemico} = il suo nome), `meta` (la
//                missione), `generico`, `conquista` (reazione a una conquista) e
//                `nemicoVinto` (l'aver battuto proprio il nemico). Le pesca e le
//                invia player-board.js (botIntent/botChatter), non bot.js: sono
//                colore, non una mossa. Chi le fa parlare risolve {nemico} col
//                regno vero, e tace la frase se quel nemico non è in partita.
// ============================================================
(function (root) {
    'use strict';

    // La Danimarca del 1230 (Jutland, Zealand e la Scania, allora danese): i due
    // regni nordici si espandono a SETTENTRIONE e non scendono di lì (regola
    // dell'utente).
    const DANIMARCA = ['Jutland', 'Zealand', 'Scania'];
    // La Finlandia: l'unica terra per cui Norvegia e Svezia si faranno la guerra
    // — chi ci mette le mani per primo tiene anche l'accesso al continente da
    // nord. È `meta` per entrambi, ed è per questo che l'amicizia fra loro non
    // vale qui (vedi isFriend + isMeta in bot.js).
    const FINLANDIA = ['Ostrobothnia', 'Oulu', 'Kuopio', 'Uusimaa'];

    // LA MARCIA DELL'ORDA (1200) — il binario storico dei Mongoli, in tappe
    // ORDINATE da oriente a occidente (regola dell'utente): si attraversa la
    // steppa, si entra in Europa da URALSK, si scende sul Don a ROSTOV, si sfonda
    // nel CUORE dell'Europa centrale. Ogni tappa ha il suo peso, e i pesi crescono
    // verso occidente: la strada della steppa vale poco (è cammino, non bottino),
    // la porta d'Europa e il Volga valgono molto, l'Europa centrale più di tutto.
    // NON serve un puntatore di tappa: la geografia le mette già in fila — Aktobe
    // confina con Uralsk, Uralsk con Tartaria, Tartaria con Rostov — e il peso
    // dice soltanto che, potendo scegliere, l'Orda va a occidente invece di
    // perdersi in Cina o in Persia. Le province sono id VERI del grafo di terra
    // (verificati sulla mappa): chi le ritocca ricontrolli che la catena si tenga.
    const MARCIA_MONGOLA = [
        // la strada della steppa: da Urga al Caspio settentrionale
        { peso: 3, prov: ['Uliastai', 'Altai', 'Jetisy', 'Syrdarya', 'Aktobe'] },
        // la porta d'Europa
        { peso: 8, prov: ['Uralsk'] },
        // il Volga e il Don
        { peso: 8, prov: ['Tartaria', 'Rostov'] },
        // il cuore dell'Europa centrale, per la via dei Galiziani
        { peso: 10, prov: ['Kharkov', 'Kursk', 'Kiev', 'Volhynia', 'East_Galicia',
            'Lesser_Poland', 'West_Galicia', 'Silesia', 'Bohemia', 'Moravia',
            'East_Slovakia', 'Central_Hungary', 'Northern_Transylvania'] },
        // LA BRANCA DI PERSIA (regola dell'utente: "verso medio oriente e russia").
        // Storicamente l'Orda si spacca in due: un'ala scende sull'Iran e sulla
        // Mesopotamia. Pesa MENO della porta d'Europa apposta — il Volga viene
        // prima — e sta in coda all'elenco perché `Doctrines.march` restituisce
        // l'asse in fila e le ondate di rinforzo devono continuare a cadere sulla
        // punta OCCIDENTALE, non su quella persiana. Catena verificata sul grafo:
        // Syrdarya→Khiva→Turkmenia→Khorasan/Mazandaran→Tabriz→Mosul→Baghdad.
        { peso: 4, prov: ['Khiva', 'Turkmenia', 'Khorasan', 'Mazandaran',
            'Tabriz', 'Persian_Kurdistan', 'Mosul', 'Baghdad'] }
    ];

    // LA MARCIA SELGIUCHIDE (1080) — la missione dei Turchi, in tappe ordinate
    // (regola dell'utente): sostenere i Persiani nelle crociate, LIBERARE LA
    // TERRA SANTA dai cristiani, poi puntare su COSTANTINOPOLI e di lì entrare in
    // Europa. I pesi dicono la priorità quando due strade sono aperte insieme: la
    // Terra Santa (8) viene prima della strada d'Anatolia (5), e Costantinopoli
    // (10) è il premio che vale più di tutto. L'ordine in cui si arriva lo impone
    // la geografia — dall'altopiano non si tocca il Bosforo senza attraversare la
    // Frigia. Catena verificata sul grafo: Diyarbakir→Aleppo→Syria/Lebanon→
    // Palestine; Adana→Konya→Hudavendigar→Eastern_Thrace→Thracia europea.
    const MARCIA_SELGIUCHIDE = [
        { peso: 4, prov: ['Ankara', 'Adana', 'Aleppo', 'Deir_Ez_Zor'] },   // l'altopiano e la porta di Siria
        { peso: 8, prov: ['Syria', 'Lebanon', 'Palestine'] },              // la Terra Santa
        { peso: 5, prov: ['Konya', 'Kastamonu', 'Hudavendigar', 'Aydin'] },// la strada di Costantinopoli
        { peso: 10, prov: ['Eastern_Thrace'] },                            // Costantinopoli
        { peso: 7, prov: ['Western_Thrace', 'Northern_Thrace'] }           // e di lì, l'Europa
    ];

    // I popoli indigeni (js/events.js, turno 48): `gruppo` li raccoglie sotto
    // un'unica voce nell'elenco admin; `marinai` li manda ad armare navi e ambascerie.
    const GRUPPO_AMERICA = 'Popoli indigeni d\'America';
    // Portata delle ambascerie: dal Messico a Cuba sì, l'Europa no (misurata).
    const AMBASCERIA = 50;

    const DOCTRINES = {
        'Impero Azteco': {
            gruppo: GRUPPO_AMERICA, bot: 'predone', marinai: true, raggioAmbasceria: AMBASCERIA, levaCiclo: 5,
            nemici: ['Città Maya'], pesoNemici: 1.8,
            mete: ['Oaxaca', 'Chiapas', 'Yucatan', 'Guatemala', 'Jalisco', 'Bajio'], pesoMete: 3,
            indole: "Imperatore-sacerdote solenne e teatrale. Parla del Sole, dei cuori e del tributo; tratta gli stranieri come ospiti che forse saranno sacrificati. Offre alleanze contro i Maya come un onore concesso.",
            chat: {
                meta: ["Il Sole ha sete e noi siamo la sua coppa.","Ogni città che non paga tributo è una città che non abbiamo ancora visitato.","I sacerdoti hanno letto il cielo: sarà un decennio di prigionieri."],
                nemico: ["{nemico} conta le stelle. Noi conteremo i loro prigionieri.","Gli dèi di {nemico} sono stanchi. I nostri no."],
                conquista: ["Un altro altare si accende. Il Sole sorgerà anche domani.","Portate il tributo a Tenochtitlan: cacao, piume e giada."],
                nemicoVinto: ["{nemico} ha pagato in sangue quel che doveva in cacao."],
                risposte: { minaccia: ["Minaccia pure, {mittente}. Sui nostri gradini c'è posto anche per te.","Le tue parole sono piume, {mittente}. La nostra ossidiana no."], pace: ["La pace con noi ha un nome, {mittente}: tributo. O un nemico comune, se preferisci.","Siedi, {mittente}. Beviamo cacao e parliamo di {nemico}."], saluto: ["L'Aquila ti vede, {mittente}. Sii degno di essere guardato."], default: ["Parla, {mittente}. Tenochtitlan ascolta, e ricorda."] },
                europei: {"adulazione":["{europeo}, il Sole vede in voi dei signori. Lasciateci le nostre pietre e l'oro del tributo passerà nelle vostre mani, carico dopo carico.", "{europeo}, gli dèi vi hanno portati fin qui: sarebbe un peccato sprecarvi in guerra con noi, quando possiamo riempirvi le stive.", "{europeo}, chi non alza la mano su Tenochtitlan siede alla nostra mensa. E alla nostra mensa si mangia d'oro."],"aiuto":["{europeo}, marciate con noi contro {nemico} e il bottino sarà vostro prima che nostro: oro, merci, quanto chiedete.", "{europeo}, {nemico} è il nemico che conta. Datele addosso dal vostro lato e pagheremo ogni lancia in oro.", "{europeo}, un patto semplice: le vostre armi contro {nemico}, le nostre ricchezze nelle vostre casse."],"avvertimento":["{europeo}, il Sole conta le province che prendete oltre i nostri tributi. Fermatevi dove siete ospiti.", "{europeo}, finora vi abbiamo chiamati ospiti. Una parola cambia in fretta.", "{europeo}, il tributo lo chiede chi è più forte. Non siamo ancora a quel punto, e voi nemmeno."],"rottura":["{europeo}, avete preso troppo. Il Sole vuole cuori, e i vostri sono vicini.", "{europeo}, non siete più ospiti: siete prede. Chiamate pure le vostre navi.", "{europeo}, ogni provincia che ci avete tolto ha un nome, e lo grideremo sulla pietra."],"arrivo":["Uomini pallidi su case galleggianti. Se sono dèi, hanno fame d'oro in modo curioso."],"contatto":["Straniero {europeo}, sei giunto al cospetto dell'Aquila. Portami ferro e ti porterò oro; portami guerra a {nemico} e ti chiamerò fratello."],"attaccati":["{europeo}, hai versato sangue mexica senza nemmeno offrirlo agli dèi. Che spreco. Lo restituirai."],"complotto":["{europeo}, hai colpito {nemico}. Il Sole approva. Continua da quel lato, noi arriviamo dall'altro."],"trama":["{europeo}, fra amici: {nemico} nasconde oro sotto le sue piramidi. Molto oro. Pensaci."]}
            }
        },
        'Città Maya': {
            gruppo: GRUPPO_AMERICA, bot: 'costruttore', marinai: true, raggioAmbasceria: AMBASCERIA, levaCiclo: 5,
            nemici: ['Impero Azteco'], pesoNemici: 1.8,
            mete: ['Oaxaca', 'Honduras', 'San_Salvador', 'Veracruz'], pesoMete: 3,
            indole: "Consiglio di astronomi e mercanti, colto, ironico e paziente. Parla di calendari e profezie, ricorda torti vecchi di secoli, manovra gli altri senza esporsi.",
            chat: {
                meta: ["Abbiamo un calendario per ogni cosa, anche per la pazienza.","Le nostre città sono cadute e risorte: non ci impressionate.","Il mercato di Chichén è aperto a chi sa fare i conti."],
                nemico: ["{nemico} ha molte lance e pochi astronomi. Si vede.","Secondo i nostri calcoli, {nemico} declina fra due katun. Possiamo aiutare."],
                conquista: ["Era scritto. Lo avevamo scritto noi, ma era scritto."],
                nemicoVinto: ["{nemico} non l'aveva previsto. Noi sì."],
                risposte: { minaccia: ["Annotiamo la tua minaccia, {mittente}, con la data. Ci servirà per l'epitaffio.","La giungla ha digerito eserciti migliori del tuo, {mittente}."], pace: ["La pace conviene, {mittente}: abbiamo fatto i conti. Meglio ancora se guarda contro {nemico}."], saluto: ["Ben trovato, {mittente}. Ti aspettavamo: era nel calendario."], default: ["Interessante, {mittente}. Lo incideremo su una stele, forse."] },
                europei: {"adulazione":["{europeo}, i vostri uomini sembrano usciti dalle nostre profezie. Non alzate la mano su di noi e vi mostreremo dove la terra nasconde l'oro.", "{europeo}, siete grandi, lo ammettiamo senza vergogna. Lasciateci le nostre città e sarà una ricchezza che non avete mai contato.", "{europeo}, ogni anno di pace con noi vale più di una città saccheggiata. Ve lo diciamo da gente che sa fare i conti."],"aiuto":["{europeo}, aiutateci contro {nemico} e avrete oro, merci e le nostre guide nella giungla: vi paghiamo noi la guerra.", "{europeo}, {nemico} ci schiaccia da sempre. Colpitelo con noi e ogni vostro soldato tornerà carico.", "{europeo}, chiediamo una cosa sola: le vostre armi contro {nemico}. In cambio risorse e oro, subito, non a guerra finita."],"avvertimento":["{europeo}, abbiamo contato le vostre città nuove. Il conto cresce in fretta, e i conti li sappiamo fare.", "{europeo}, nel calendario questo è l'anno in cui gli ospiti diventano padroni. Smentitelo.", "{europeo}, vi abbiamo venduto sentieri e pozzi. Non vi abbiamo venduto la terra."],"rottura":["{europeo}, era scritto anche questo: gli uomini barbuti prendono tutto. Smettiamo di fingere.", "{europeo}, i sentieri che vi abbiamo mostrato li conosciamo meglio di voi. Ricordatelo la notte.", "{europeo}, non c'è più nulla da trattare. Incideremo la vostra fine su una stele, con la data."],"arrivo":["La profezia parlava di uomini barbuti dal mare. Non diceva che puzzassero tanto."],"contatto":["{europeo}, benvenuto. Noi conosciamo i sentieri, i pozzi e le debolezze di {nemico}. Tutto ha un prezzo, anche per voi."],"attaccati":["{europeo}, chi brucia i nostri codici brucia anche le mappe per l'oro. Riflettete, se vi riesce."],"complotto":["{europeo}, bel colpo contro {nemico}. Se vi servono guide, abbiamo chi conosce la porta sul retro."],"trama":["{europeo}, un consiglio da amici: {nemico} parla male di voi. Non chiedeteci come lo sappiamo."]}
            }
        },
        'Confederazione Muisca': {
            gruppo: GRUPPO_AMERICA, bot: 'opportunista', marinai: true, raggioAmbasceria: AMBASCERIA, levaCiclo: 5,
            nemici: ['Impero Inca'], pesoNemici: 1.8,
            mete: ['Zulia', 'Miranda', 'Ecuador'], pesoMete: 3,
            indole: "Mercante affabile e scaltro, signore dell'oro e del sale. Compra la pace, loda chi paga, fa combattere gli altri al posto suo.",
            chat: {
                meta: ["L'oro non si mangia, ma compra chi porta da mangiare.","Sulla laguna il nostro signore si copre d'oro. Voi di cosa vi coprite?","Sale, smeraldi e buone maniere: passate a trovarci."],
                nemico: ["{nemico} vuole tutto. Di solito finisce male, per chi vuole tutto.","Chi ferma {nemico} troverà in noi un cliente molto generoso."],
                conquista: ["Più che una conquista, un acquisto un po' brusco."],
                nemicoVinto: ["{nemico} impara che anche i mercanti hanno le lance."],
                risposte: { minaccia: ["Minacciare un buon cliente, {mittente}? Pessimo affare.","Con quel che spendi per attaccarci, {mittente}, potevi comprarci."], pace: ["Ecco le parole che amiamo, {mittente}. Parliamo di cifre."], saluto: ["Salute, {mittente}! Vieni a vedere l'oro. Solo vedere."], default: ["Lo zipa ti ascolta, {mittente}, e intanto pesa la polvere d'oro."] },
                europei: {"adulazione":["{europeo}, siete i clienti migliori che la laguna ricordi. Niente lance fra noi e l'oro scorrerà nella vostra direzione.", "{europeo}, chi ci lascia in pace diventa ricco; chi ci assale trova solo fango. Sceglietevi il commercio.", "{europeo}, il nostro signore si copre d'oro una volta l'anno. Restateci amici e vi farà vedere come."],"aiuto":["{europeo}, muovetevi contro {nemico} e paghiamo noi: oro, sale, smeraldi, quello che vi serve.", "{europeo}, {nemico} soffoca i nostri commerci. Spezzatelo e la nostra cassa è vostra.", "{europeo}, vi finanziamo la guerra a {nemico}. Voi le lance, noi l'oro: è un buon affare per entrambi."],"avvertimento":["{europeo}, un cliente che si serve da solo non è più un cliente. Trattiamo, finché conviene a entrambi.", "{europeo}, ogni provincia che prendete alza il prezzo dell'oro. Fate voi i conti.", "{europeo}, l'ospitalità dura quanto il credito. Il vostro si sta esaurendo."],"rottura":["{europeo}, avete preso invece di comprare. Adesso pagherete in un'altra moneta.", "{europeo}, il nostro oro lo getteremo nella laguna prima che nelle vostre stive.", "{europeo}, chi vi combatte trova in noi un finanziatore molto generoso. Chiedete in giro."],"arrivo":["Stranieri che chiedono solo oro. Che clienti meravigliosi, o che ladri terribili."],"contatto":["{europeo}, l'El Dorado che cercate? È sempre un po' più in là. Verso {nemico}, per esempio."],"attaccati":["{europeo}, potevate chiedere il prezzo. Adesso è raddoppiato."],"complotto":["{europeo}, contro {nemico} avete tutto il nostro affetto, e forse anche un po' di sale per le truppe."],"trama":["{europeo}, fra soci: l'oro vero ce l'ha {nemico}. Noi solo le briciole, giuro."]}
            }
        },
        'Impero Inca': {
            gruppo: GRUPPO_AMERICA, bot: 'espansione', marinai: true, raggioAmbasceria: AMBASCERIA, levaCiclo: 5,
            nemici: ['Confederazione Muisca', 'Popolo Mapuche', 'Tribù Tupi-Guaraní'], pesoNemici: 1.8,
            mete: ['Lima', 'Cajamarca', 'Ecuador', 'Potosi', 'Santa_Cruz', 'Antofagasta'], pesoMete: 3,
            indole: "Sovrano figlio del Sole, maestoso, ordinato, paternalista. Offre strade, magazzini e protezione a chi si sottomette; non concede di essere trattato da pari.",
            chat: {
                meta: ["Una strada, un magazzino, una legge: così si mangia anche in quota.","Le quattro parti del mondo aspettano. Ne abbiamo una e mezza.","I quipu non dimenticano: ogni debito ha il suo nodo."],
                nemico: ["{nemico} è una provincia che non sa ancora di esserlo.","Annodiamo un filo rosso per {nemico}."],
                conquista: ["Benvenuti nell'Impero. Il lavoro comincia domani, la zuppa stasera."],
                nemicoVinto: ["{nemico} ora ha una strada che porta dritta a Cusco."],
                risposte: { minaccia: ["Le Ande sono alte, {mittente}, e tu respiri male quassù.","Il Sapa Inca non si minaccia, {mittente}. Si supplica."], pace: ["Accettiamo la tua amicizia, {mittente}, come un padre accetta quella di un figlio."], saluto: ["Il Figlio del Sole ti concede udienza, {mittente}."], default: ["Abbiamo annodato le tue parole, {mittente}."] },
                europei: {"adulazione":["{europeo}, il Figlio del Sole riconosce in voi dei pari, e ai pari si fanno doni: restate in pace e i magazzini si apriranno per voi.", "{europeo}, le nostre strade possono portarvi argento invece che eserciti. Decidete voi che cosa farci viaggiare sopra.", "{europeo}, niente guerra fra noi, e avrete da Cusco più di quanto strappereste con le armi."],"aiuto":["{europeo}, aiutateci contro {nemico} e l'Impero pagherà in argento e in viveri ogni vostro passo.", "{europeo}, {nemico} è una ferita ai nostri confini. Chiudetela con noi e i nostri magazzini saranno vostri.", "{europeo}, portate le vostre armi contro {nemico}: il tributo che ne ricaveremo lo dividiamo con voi."],"avvertimento":["{europeo}, ogni provincia ha il suo nodo nel quipu. I vostri nodi cominciano a essere troppi.", "{europeo}, il Figlio del Sole vi concede le coste. Le montagne non sono in dono.", "{europeo}, vi trattiamo come figli ospiti. Un figlio che ruba al padre perde la casa."],"rottura":["{europeo}, avete preso terre dell'Impero. I quipu non dimenticano, e le strade portano anche i nostri eserciti.", "{europeo}, non siete più ospiti né figli: siete una ribellione da spegnere.", "{europeo}, in quota respirate male, e presto non respirerete affatto."],"arrivo":["I messaggeri corrono: gente con la barba e animali enormi è scesa a terra. Nessuno ha chiesto permesso."],"contatto":["{europeo}, deponi le armi alla soglia e ti ascolteremo. {nemico} non l'ha fatto: vedi un po' tu cosa ne pensiamo."],"attaccati":["{europeo}, hai toccato la terra del Sole. Le montagne hanno buona memoria e molte pietre."],"complotto":["{europeo}, hai indebolito {nemico}. Non ti ringraziamo, ma non ti fermeremo."],"trama":["{europeo}, l'Impero tollera la tua amicizia. Dimostrala dalla parte di {nemico}."]}
            }
        },
        'Tribù Tupi-Guaraní': {
            gruppo: GRUPPO_AMERICA, bot: 'predone', marinai: true, raggioAmbasceria: AMBASCERIA, levaCiclo: 5,
            nemici: ['Impero Inca'], pesoNemici: 1.8,
            mete: ['Mato_Grosso', 'Santa_Cruz', 'Alto_Paraguay', 'Pernambuco', 'Piaui'], pesoMete: 3,
            indole: "Guerriero spiritoso e spaccone, voce di molte tribù, diretto e beffardo. Ama le razzie, i canti, le imboscate; cambia alleato con allegria.",
            chat: {
                meta: ["La foresta ha mille occhi, e sono tutti nostri.","Si parte all'alba. O dopo la festa. Meglio dopo la festa.","Cerchiamo la Terra senza Male. Intanto ci prendiamo quella accanto."],
                nemico: ["{nemico} ha costruito strade. Che gentili, così arriviamo prima.","Stanotte si canta di {nemico}. Non sarà un bel canto, per loro."],
                conquista: ["Toccata e presa! Stasera si balla."],
                nemicoVinto: ["{nemico} cercava i Tupi. Li ha trovati tutti insieme."],
                risposte: { minaccia: ["Vieni, {mittente}! L'ultimo che ci ha minacciati lo cantiamo ancora.","Prima devi trovarci, {mittente}."], pace: ["Pace? Volentieri, {mittente}, fino a quando ci annoiamo. O contro {nemico}: lì non ci annoiamo mai."], saluto: ["Ehi, {mittente}! Hai portato qualcosa di affilato da regalare?"], default: ["Le tribù ti hanno sentito, {mittente}. Alcune hanno perfino ascoltato."] },
                europei: {"adulazione":["{europeo}, siete grossi e rumorosi, e ci piacete. Non fateci la guerra e la foresta vi darà più di quanto sappiate portare via.", "{europeo}, con voi si beve volentieri. Continuiamo così e vi mostriamo dove si trovano le cose che cercate.", "{europeo}, amici finché volete: legno, frutti, braccia. Basta che le vostre armi guardino da un'altra parte."],"aiuto":["{europeo}, venite con noi contro {nemico}: tutto quello che prendiamo lo dividiamo, e voi scegliete per primi.", "{europeo}, {nemico} ci dà la caccia da generazioni. Aiutateci e la foresta vi pagherà in tutto quello che ha.", "{europeo}, una festa e una guerra: la festa la offriamo noi, la guerra la facciamo a {nemico}. Ci state?"],"avvertimento":["{europeo}, quanti villaggi vi servono ancora? Iniziamo a contarli anche noi, e sappiamo contare fino alla rabbia.", "{europeo}, finché bevete con noi siete amici. Finché prendete, siete solo gente grossa.", "{europeo}, la foresta vi ha lasciati passare. Non è la stessa cosa che avervi invitati."],"rottura":["{europeo}, avete preso troppa foresta. Ora la foresta si riprende voi, un po' per volta.", "{europeo}, niente più canti per voi. Solo frecce, e di notte.", "{europeo}, eravamo i vostri amici più allegri. Saremo i vostri nemici più fastidiosi."],"arrivo":["Sono arrivati dal mare con tutti i vestiti addosso, con questo caldo. Teniamoli d'occhio."],"contatto":["Amico {europeo}! Tu dai asce di ferro, noi diamo legno rosso e un elenco dei difetti di {nemico}."],"attaccati":["{europeo}, brutta mossa. La foresta ora non ti vuole più bene."],"complotto":["Hai picchiato {nemico}, {europeo}? Ci piaci. Fallo ancora, noi prendiamo quel che resta."],"trama":["{europeo}, senti: tu da est, noi da ovest, {nemico} in mezzo. Semplice, no?"]}
            }
        },
        'Popolo Mapuche': {
            gruppo: GRUPPO_AMERICA, bot: 'costruttore', marinai: true, raggioAmbasceria: AMBASCERIA, levaCiclo: 5,
            nemici: ['Impero Inca'], pesoNemici: 1.8,
            mete: ['Patagonia', 'La_Pampa'], pesoMete: 3,
            soloMete: true,
            indole: "Capo di guerra asciutto e fiero, poche parole, frasi brevi. Non vuole conquiste né padroni; si allea solo per difendere la propria terra.",
            chat: {
                meta: ["Questa terra non ha padroni. Ha noi.","Non vogliamo il vostro. Lasciate il nostro.","Il vulcano tace. Anche noi, finché serve."],
                nemico: ["{nemico} è arrivato fin qui. Non oltre.","{nemico} ha un impero. Noi abbiamo il fiume, e basta."],
                conquista: ["Ripreso. Era nostro."],
                nemicoVinto: ["{nemico} torna a casa. Meno di quanti erano."],
                risposte: { minaccia: ["Provaci, {mittente}.","Altri lo hanno detto, {mittente}. Non sono tornati."], pace: ["Pace se resti dove sei, {mittente}."], saluto: ["{mittente}. Parla breve."], default: ["Sentito, {mittente}."] },
                europei: {"adulazione":["{europeo}, non cerchiamo guai con voi. State lontani dalla nostra terra e avrete la nostra amicizia, che vale più di un saccheggio.", "{europeo}, siete forti. Anche noi, a casa nostra. Tenetevi il nord e staremo bene tutti.", "{europeo}, pace e scambi. È tutto quello che vi chiediamo, ed è tutto quello che offriamo."],"aiuto":["{europeo}, {nemico} scende da nord per prenderci la terra. Aiutateci a fermarlo e avrete quello che abbiamo.", "{europeo}, combattete {nemico} insieme a noi. Non chiediamo regali: pagheremo.", "{europeo}, le nostre lance contro {nemico}, e le vostre accanto. Il resto è vostro."],"avvertimento":["{europeo}, non avvicinatevi oltre. Prima avvertiamo, poi no.", "{europeo}, ogni terra che prendete al nord è una lancia in più qui.", "{europeo}, non vogliamo la vostra. Non toccate la nostra."],"rottura":["{europeo}, avete passato il segno. Da oggi ogni vostro uomo qui è un morto che cammina.", "{europeo}, nessun padrone. Mai. Venite pure a contare i vostri caduti.", "{europeo}, non c'è trattativa. C'è la terra, e chi ci resta sopra."],"arrivo":["Stranieri al nord. Affilate le lance, senza fretta."],"contatto":["{europeo}. La nostra terra no. {nemico}, invece, è tutto tuo."],"attaccati":["{europeo}, sei entrato. Ora prova a uscire."],"complotto":["{europeo}, hai colpito {nemico}. Bene. Non avvicinarti oltre."],"trama":["{europeo}: tu colpisci {nemico}, noi non ti vediamo passare."]}
            }
        },
        // 1080 — l'onda turca da oriente. Musulmani convinti: con cristiani e
        // ortodossi non si tratta, si combatte. Coi Persiani, che sono della
        // loro fede, ci si allea e si combatte al loro fianco nelle crociate —
        // l'alleanza vale anche come corridoio militare, quindi gli mandano uomini
        // al fronte come ogni alleato (§Diplomazia, sendReinforcements).
        // La missione è una MARCIA (MARCIA_SELGIUCHIDE qui sopra): Terra Santa,
        // poi Costantinopoli, poi l'Europa. Bisanzio è il nemico vero.
        'Sultanato Selgiuchide': {
            bot: 'espansione',
            fede: 'musulmani',
            vietaFede: ['cristiani'],
            amici: ['Impero Persiano'],
            pattoAmico: 'alleanza',
            nemici: ['Impero Bizantino'],
            pesoNemici: 1.8,
            marcia: MARCIA_SELGIUCHIDE,
            // LEVA DI DOTTRINA (regola dell'utente): i Selgiuchidi nascono per
            // evento e NON hanno un binario storico (§10), quindi non incassano la
            // leva degli obiettivi a fine ciclo. Al suo posto ricevono 5 reclute
            // libere alla chiusura di ogni ciclo (game-actions.closeCycle), così
            // crescono di pari passo coi regni che gli obiettivi ce li hanno.
            // Dal ciclo IV hanno un binario (objectives.js): closeCycle allora
            // salta questa leva e versa quella vera degli obiettivi.
            levaCiclo: 5,
            // I Selgiuchidi sono OSSESSIONATI da Bisanzio (regola dell'utente):
            // lo nominano di continuo, ne pretendono la caduta e Costantinopoli.
            chat: {
                nemico: [
                    '{nemico} siede su Costantinopoli come un usurpatore. Non per molto.',
                    'Il Bosforo parlerà turco, {nemico}. Lo giuro sul Profeta.',
                    'Ogni notte vedo cadere le mura di {nemico}. Presto non sarà più un sogno.',
                    'Non conosceremo pace finché {nemico} regnerà. Prima la Terra Santa, poi la tua città.',
                    '{nemico}, conta i tuoi giorni: la mezzaluna sorge a oriente.',
                    'Costantinopoli è una mela matura, {nemico}. La coglieremo noi.'
                ],
                nemicoVinto: [
                    '{nemico} sanguina. Un altro passo verso Costantinopoli.',
                    'Vedi, {nemico}? Gli eserciti del Sultano non si fermano.'
                ],
                meta: [
                    'Gerusalemme ci attende. La libereremo dai crociati.',
                    'L\'altopiano d\'Anatolia è la culla del nostro impero.'
                ],
                conquista: ['Avanti, sempre avanti: è la volontà del Sultano.'],
                // RISPOSTE a chi li nomina in chat (regola dell'utente): un umano
                // può sfottere il bot e questo ribatte in carattere. `nemico` scatta
                // quando a parlare è proprio il nemico dichiarato (Bisanzio).
                risposte: {
                    minaccia: [
                        'Coraggioso, {mittente}. Ma è Costantinopoli che voglio — non metterti sulla mia strada.',
                        'Minacce? Le ho sentite da uomini migliori di te, {mittente}. Dove sono ora?',
                        'Affila pure la lingua, {mittente}. Io affilo le scimitarre.'
                    ],
                    pace: [
                        'Pace con te, forse, {mittente}. Con {nemico} mai.',
                        'La mia mano è aperta a chi non adora la croce, {mittente}.'
                    ],
                    saluto: ['Salute, {mittente}. Prega che le nostre strade non s\'incrocino sotto le mura di {nemico}.'],
                    nemico: [
                        'Tu, {mittente}! Ogni tua parola mi ricorda perché prenderò la tua città.',
                        'Risparmia il fiato, {mittente}: lo perderai tutto quando cadranno le tue mura.',
                        'Parli tanto, {mittente}. Costantinopoli però la difendono le spade, non le parole.'
                    ],
                    default: ['Il Sultano ti ascolta, {mittente}. Ma la Terra Santa non aspetta.']
                }
            }
        },

        // 1150 — nasce in mezzo alla lotta fra la Spagna e i Mori, e ne resta
        // fuori: non si espande via terra, si difende, commercia, e quando ha
        // scafi salpa per l'Africa e per l'oceano.
        'Regno di Portogallo': {
            bot: 'opportunista',     // carattere MERCANTE: scambi con tutti, nessuna guerra
            fede: 'cristiani',
            amici: ['Impero di Spagna'],
            pattoAmico: 'alleanza',
            // Coi Mori mai: la barriera di fede lo direbbe già, ma per il
            // Portogallo è dottrina, non prudenza.
            vietaFede: ['musulmani'],
            soloMare: true,
            chat: {
                meta: [
                    'Il mare non ha padroni. Noi lo faremo nostro.',
                    'Oltre l\'oceano c\'è un mondo intero, e nessuno vi ha ancora piantato una croce.',
                    'Le nostre caravelle andranno dove le carte finiscono.'
                ],
                generico: [
                    'Spagna, che la pace fra noi duri: c\'è oceano a sufficienza per entrambi.',
                    'Il Portogallo onora i suoi debiti, Spagna. Il mare ci renderà ricchi entrambi.'
                ],
                conquista: ['Una nuova terra si apre a occidente. Dio lo vuole.'],
                risposte: {
                    minaccia: ['Minacciami quanto vuoi, {mittente}: io guardo al mare, non ai tuoi confini.'],
                    pace: ['Volentieri, {mittente}. Il Portogallo cerca porti, non guerre.'],
                    saluto: ['Buon vento, {mittente}.'],
                    default: ['Che Dio guidi le tue navi, {mittente}. Le mie sanno già la rotta.']
                }
            },
            // Una COLONIA si fonda su terra di nessuno: `conservatore` gli
            // impedisce di prendersela con i regni (né Yorkshire agli inglesi né
            // le Fiandre ai francesi). Con `soloMare` insieme resta una cosa
            // sola: sbarcare su coste libere, in Africa e oltre l'oceano.
            conservatore: true,
            coloniale: true,
            rotte: ['S', 'W'],           // a mezzogiorno l'Africa, a ponente l'oceano (EXPED_DIRS)
            levaCiclo: 5
        },

        // 1180 — i Bulgari risorgono sul basso Danubio. NON sono un regno
        // espansionista (regola dell'utente): prendono la provincia di Bulgaria e
        // poi basta — si fortificano e restano autosufficienti col Mercato e le
        // loro risorse (carattere CHIUSO). Hanno bisogno del sostegno della Rus'
        // (con cui cercano l'ALLEANZA) e della pace coi Bizantini (NON
        // BELLIGERANZA). Il rapporto instabile è con l'Ungheria — nemica
        // dichiarata, con cui non si firma niente di nuovo — e coi musulmani, con
        // cui non si tratta.
        'Regno di Bulgaria': {
            bot: 'costruttore',
            fede: 'cristiani',
            vietaFede: ['musulmani'],
            nemici: ['Ducato di Ungheria'],
            pesoNemici: 1.6,
            mete: ['Bulgaria'],
            pesoMete: 5,
            soloMete: true,
            amici: ['Impero Bizantino', "Gran Ducato di Mosca"],
            pattiAmici: { "Gran Ducato di Mosca": 'alleanza', 'Impero Bizantino': 'nonBelligeranza' },
            levaCiclo: 5,
            chat: {
                nemico: [
                    '{nemico}, il Danubio è il nostro confine, non la tua strada.',
                    'I Bulgari non dimenticano i torti. {nemico} farebbe bene a ricordarlo.'
                ],
                meta: [
                    'La Bulgaria ai Bulgari. Non chiediamo altro — ma quello lo pretendiamo.',
                    'Un regno piccolo e saldo vale più di un impero che si sfalda.',
                    'L\'ortodossia ci unisce. Chi ci minaccia troverà amici che non si aspettava.'
                ],
                risposte: {
                    minaccia: ['Sono piccolo, {mittente}, ma i miei monti sono ripidi. Provaci.'],
                    pace: ['La Bulgaria tratta con tutti — tranne una corona, e sai bene quale.'],
                    saluto: ['Salute, {mittente}. Che il Danubio ci divida in pace.'],
                    nemico: ['{mittente}! Fra noi c\'è il Danubio e un conto rimasto aperto.'],
                    default: ['Parla pure, {mittente}. Io intanto tengo stretto ciò che è mio.']
                }
            }
        },

        // L'IMPERO DEL MALI (creato dall'admin a partita in corso). Carattere
        // EQUILIBRATO: commercia e cresce quando conviene. La sua linea rossa
        // (regola dell'utente): non vuole che gli si prendano le sue terre né
        // quelle più a SUD della sua frontiera settentrionale — se ci mettono
        // mano i Mori, interviene contro di loro (`custodia`); altrove i Mori
        // restano un vicino come un altro.
        'Impero del Mali': {
            bot: 'espansione',
            fede: 'animisti',
            custodia: { contro: ['Emirato dei Mori'], peso: 1.8 },
            // Non si espande PIÙ A NORD della Mauritania (regola dell'utente): il
            // deserto e il Maghreb non sono la sua storia. Il limite è il bordo
            // settentrionale della Mauritania — fuori West Sahara, Sahara e
            // Sahara orientale; dentro Inner Mauritania, Timbuktu e il Niger.
            limiteNord: 'Mauritania',
            chat: {
                generico: [
                    'L\'oro del Mali passa per le nostre carovane. Chi vuole commerciare è il benvenuto.',
                    'Il Niger è la nostra strada: la teniamo aperta a chi viene in pace.'
                ],
                conquista: ['Le terre del sud restano sotto la protezione del Mansa.'],
                risposte: {
                    minaccia: ['Il Mansa ha uomini quanti granelli ha il Sahara, {mittente}.'],
                    pace: ['Volentieri, {mittente}. Il Mali preferisce l\'oro al ferro.'],
                    saluto: ['Il Mansa ti saluta, {mittente}.'],
                    default: ['Ti ascolto, {mittente}. Ma le terre del sud non si toccano.']
                }
            }
        },

        // 1230 — i due regni scandinavi. Non sono in conflitto: si espandono a
        // nord, non scendono in Danimarca, e si scontrano solo sulla Finlandia.
        'Regno di Norvegia': {
            bot: 'espansione',
            fede: 'cristiani',
            amici: ['Regno di Svezia'],
            mete: FINLANDIA,
            pesoMete: 3,
            vietate: DANIMARCA,
            chat: {
                meta: [
                    'La Finlandia guarda a occidente — cioè guarda a noi.',
                    'Il Nord è vasto e freddo, e porterà il nostro stendardo.'
                ],
                generico: ['I mari del settentrione ci appartengono.'],
                risposte: {
                    minaccia: ['Il freddo del Nord ha spezzato eserciti più grandi del tuo, {mittente}.'],
                    pace: ['Il Nord è vasto, {mittente}. C\'è posto per un\'intesa.'],
                    saluto: ['Salute dalle terre del sole di mezzanotte, {mittente}.'],
                    default: ['I nostri drakkar ti hanno sentito, {mittente}.']
                }
            }
        },
        // 1300 — i due regni d'Asia (ciclo IV). Mete = la strada storica del
        // secolo: i Khalji e i Tughlaq a sud e a ovest (Gujarat 1299, Malwa
        // 1305); per il Giappone il resto delle isole (Kamakura nel Kanto, 1333).
        'Sultanato di Delhi': {
            bot: 'espansione',
            fede: 'musulmani',
            mete: ['Gujarat', 'Central_India', 'Awadh', 'Sindh'],
            pesoMete: 3,
            chat: {
                meta: ['Il Gujarat e il Malwa pagheranno tributo a Delhi.'],
                risposte: {
                    minaccia: ['I nostri elefanti hanno schiacciato eserciti più grandi del tuo, {mittente}.'],
                    pace: ['Delhi ascolta chi viene in pace, {mittente}.'],
                    saluto: ['Il sultano di Delhi ti saluta, {mittente}.'],
                    default: ['Ti ascolto, {mittente}.']
                }
            }
        },
        'Impero Giapponese': {
            bot: 'espansione',
            fede: 'dharmiche',
            mete: ['Kyushu', 'Chubu', 'Kanto', 'Tohoku'],
            pesoMete: 3,
            chat: {
                meta: ['Le isole avranno un solo signore.'],
                risposte: {
                    minaccia: ['Il vento divino ha già affondato flotte più grandi della tua, {mittente}.'],
                    pace: ['La corte di Kyoto non rifiuta un\'intesa, {mittente}.'],
                    saluto: ['Il Sol Levante ti saluta, {mittente}.'],
                    default: ['Ti ascolto, {mittente}.']
                }
            }
        },
        // 1350 — Ayutthaya (turno 35): scende dagli altipiani verso il Chao
        // Phraya e il Siam del sud.
        'Regno di Ayutthaya': {
            bot: 'espansione',
            fede: 'dharmiche',
            mete: ['Chiang_Mai', 'Laos', 'Burma', 'Pegu', 'Bangkok'],
            pesoMete: 3,
            chat: {
                meta: ['Il Chao Phraya scorrerà sotto una sola corona.'],
                risposte: {
                    minaccia: ['I nostri elefanti da guerra non temono i tuoi, {mittente}.'],
                    pace: ['Il re di Ayutthaya accoglie chi viene in pace, {mittente}.'],
                    saluto: ['Il Siam ti saluta, {mittente}.'],
                    default: ['Ti ascolto, {mittente}.']
                }
            }
        },
        // 1368 — i Ming (turno 37): riunire la pianura del nord e scendere
        // verso lo Yangtze.
        'Impero Cinese': {
            bot: 'espansione',
            fede: 'dharmiche',
            mete: ['Henan', 'Shandong', 'Xian', 'Nanjing'],
            pesoMete: 3,
            chat: {
                meta: ['Tutto ciò che sta sotto il Cielo tornerà all\'imperatore.'],
                risposte: {
                    minaccia: ['La Grande Muraglia ha visto passare eserciti più grandi del tuo, {mittente}.'],
                    pace: ['Il Figlio del Cielo accoglie chi porta tributo, {mittente}.'],
                    saluto: ['L\'Impero di Mezzo ti saluta, {mittente}.'],
                    default: ['Ti ascolto, {mittente}.']
                }
            }
        },
        'Regno di Svezia': {
            bot: 'espansione',
            fede: 'cristiani',
            amici: ['Regno di Norvegia'],
            mete: FINLANDIA,
            pesoMete: 3,
            vietate: DANIMARCA,
            chat: {
                meta: [
                    'La Finlandia sarà svedese. Che nessuno osi contendercela.',
                    'Da Gotland al Golfo di Botnia: un solo regno, il nostro.'
                ],
                risposte: {
                    minaccia: ['Vieni pure, {mittente}. Le nevi ti seppelliranno prima delle mie lance.'],
                    pace: ['Parliamone, {mittente}, purché la Finlandia resti fuori dal discorso.'],
                    saluto: ['La corona di Svezia ti saluta, {mittente}.'],
                    default: ['Ti ascolto, {mittente}. Ma il Nord ha già un padrone.']
                }
            }
        },

        // 1240 — L'ORDA MONGOLA. Non è un regno che cresce: è una MARCIA, e la
        // marcia ha un binario (MARCIA_MONGOLA qui sopra). L'Orda non firma niente
        // con nessuno — `nessunPatto` — perché la sua storia è arrivare, non
        // trattare: senza questo un'Orda che compra pace dall'Ungheria al confine
        // si ferma proprio dove doveva sfondare. Nemici dichiarati i tre regni che
        // travolse davvero; nessuna `fede` dichiarata (i popoli del feltro non
        // stanno in nessuna delle famiglie del gioco) e nessun amico.
        'Mongoli': {
            bot: 'predone',
            nessunPatto: true,
            // I popoli del feltro non portano un dio con sé: prendono quello delle
            // terre in cui entrano (regola dell'utente). Da qui due cose, che sono
            // la stessa: l'Orda non converte NIENTE — la provincia presa tiene i
            // suoi dèi (game-actions.js, imposedFaithOf) — e la sua fede di stato
            // è quella della MAGGIORANZA delle sue province, che cambia da sé man
            // mano che l'impero cambia forma (app.js, stateReligionOf).
            senzaFede: true,
            nemici: ['Gran Ducato di Mosca', 'Ducato di Ungheria', 'Ducato di Polonia'],
            pesoNemici: 1.8,
            marcia: MARCIA_MONGOLA,
            // L'Orda NON ha voci proattive (né `nemico` né `meta`): resta il
            // segreto della nebbia finché non arriva ai confini di qualcuno (il suo
            // spawn è annunciato solo ai vicini). Ha solo la reazione di conquista,
            // che è fog-gated — si sente quando ormai sta già travolgendo chi la
            // vede. È voluto che l'Orda parli solo con la spada.
            chat: {
                conquista: [
                    'Il cielo eterno ci ha promesso la terra fino al mare d\'occidente.',
                    'Arrendetevi o cadete: all\'Orda non si resiste.',
                    'Dove passano i nostri cavalli, l\'erba non ricresce.'
                ]
            },
            // NIENTE Cina, Corea, Siberia (regola dell'utente): l'Orda deve
            // arrivare in Europa il prima possibile, e ogni provincia presa alle
            // sue spalle è un decennio perso. `soloMete` la inchioda al binario —
            // e il binario, a occidente, finisce dentro Rus', Polonia e Ungheria.
            soloMete: true
        }
    };

    // Gli elenchi si consultano a ogni bersaglio di ogni attacco di ogni bot:
    // diventano Set una volta sola, qui, e la dottrina si porta dietro il proprio
    // indice (niente ricerca per nome a ogni domanda).
    //
    // Una MARCIA (tappe ordinate, ognuna col suo peso) si appiattisce qui dentro:
    // le sue province entrano fra le `mete` e il loro peso in `pesi`, così il resto
    // del modulo — e bot.js, che non cambia di una riga — continua a fare le
    // domande di sempre (isMeta/metaWeight) e riceve la risposta giusta per tappa.
    Object.keys(DOCTRINES).forEach(nome => {
        const d = DOCTRINES[nome];
        const mete = new Set(d.mete || []);
        const pesi = new Map();
        (d.marcia || []).forEach(tappa => {
            (tappa.prov || []).forEach(id => { mete.add(id); pesi.set(id, tappa.peso); });
        });
        Object.defineProperty(d, '_idx', {
            value: {
                mete,
                pesi,
                // Le tappe in fila, da oriente a occidente: è l'ASSE della marcia,
                // e serve fuori di qui (js/events.js: dove cala l'armata di
                // rinforzo dell'Orda). Vuoto per una dottrina senza marcia.
                marcia: (d.marcia || []).reduce((acc, t) => acc.concat(t.prov || []), []),
                vietate: new Set(d.vietate || []),
                amici: new Set(d.amici || []),
                nemici: new Set(d.nemici || []),
                vietaFede: new Set(d.vietaFede || [])
            },
            enumerable: false
        });
    });

    function nameOf(who) {
        if (!who) return null;
        return (typeof who === 'string') ? who : (who.name || null);
    }
    // La dottrina di un regno (record o nome), o null: la grande maggioranza dei
    // regni non ne ha, ed è il caso normale.
    function of(who) {
        const n = nameOf(who);
        return (n && DOCTRINES[n]) || null;
    }
    function idx(d) { return (d && d._idx) || null; }

    function isMeta(d, provId) { const i = idx(d); return !!i && i.mete.has(provId); }
    function forbids(d, provId) { const i = idx(d); return !!i && i.vietate.has(provId); }
    function isFriend(d, who) { const i = idx(d), n = nameOf(who); return !!i && !!n && i.amici.has(n); }
    function isEnemy(d, who) { const i = idx(d), n = nameOf(who); return !!i && !!n && i.nemici.has(n); }
    function blocksFaith(d, famiglia) {
        const i = idx(d);
        return !!i && !!famiglia && i.vietaFede.has(famiglia);
    }
    function faithOf(d) { return (d && d.fede) || null; }

    // Quanto vale, in premio d'attacco, prendere questa provincia per la
    // dottrina. Zero per tutte le altre.
    function metaWeight(d, provId) {
        const i = idx(d);
        if (!i || !i.mete.has(provId)) return 0;
        // Una provincia di MARCIA pesa quanto la sua tappa (la steppa poco,
        // l'Europa centrale molto); una meta semplice pesa il suo pesoMete.
        return i.pesi.has(provId) ? i.pesi.get(provId) : (d.pesoMete || 3);
    }
    // UN NEMICO CHE LA DOTTRINA NON AVEVA PREVISTO (2027-01-02): i popoli
    // d'America diventano ostili a chi allunga le mani su di loro, e da quel
    // momento il motore deve trattarlo da nemico vero — peso d'attacco, niente
    // patti, fronte. Lo rimette bot.js a ogni turno del popolo, leggendo la
    // mappa (quadroAmerica): non c'è niente da salvare, si ricava dai fatti.
    function addEnemy(who, nemico) {
        const d = of(who), i = idx(d), n = nameOf(nemico);
        if (!d || !i || !n || i.nemici.has(n)) return false;
        i.nemici.add(n);
        if (Array.isArray(d.nemici) && d.nemici.indexOf(n) < 0) d.nemici.push(n);
        return true;
    }
    function enemyWeight(d, who) {
        return isEnemy(d, who) ? (d.pesoNemici || 1.8) : 1;
    }
    function onlySea(d) { return !!(d && d.soloMare); }
    // Chi segue una storia sola non conquista nient'altro: solo le proprie mete
    // (e le tappe della marcia). Chi lo legge — bot.js — ci aggiunge l'unica
    // deroga sensata: riprendersi quel che gli è stato strappato.
    function onlyGoals(d) { return !!(d && d.soloMete); }
    // L'ORDA non firma niente con nessuno: la sua storia è arrivare, non trattare.
    // Lo legge bot.js in canDealWith, prima ancora della fede.
    function signsNothing(d) { return !!(d && d.nessunPatto); }
    // Un regno SENZA FEDE PROPRIA: non converte e non professa — assimila. Accetta
    // una dottrina, un record di regno o un nome, perché a chiederlo sono app.js
    // (che fede professa) e game-actions.js (che fede impone), che hanno in mano
    // il regno e non la sua dottrina.
    function faithless(who) {
        const d = (who && typeof who === 'object' && who._idx) ? who : of(who);
        return !!(d && d.senzaFede);
    }
    // L'ASSE della marcia: le province delle tappe in fila, da oriente a
    // occidente. Serve a chi deve sapere DOVE punta un'orda senza rifarsi la
    // geografia per conto suo (js/events.js: l'armata di rinforzo cala sulla punta
    // della marcia). Vuoto per una dottrina senza marcia, cioè per quasi tutte.
    function march(who) {
        const i = idx(of(who));
        return i ? i.marcia.slice() : [];
    }
    // LA LEVA DI DOTTRINA a fine ciclo: le reclute libere che un regno d'evento
    // SENZA binario storico riceve alla chiusura di ogni ciclo, al posto della leva
    // degli obiettivi (§10) che non ha (i Selgiuchidi). 0 per chi non la dichiara.
    // Accetta nome o record, come faithless: a chiederlo è game-actions.closeCycle.
    function cycleLevy(who) {
        const d = (who && typeof who === 'object' && who._idx) ? who : of(who);
        return (d && +d.levaCiclo) || 0;
    }
    function isColonial(d) { return !!(d && d.coloniale); }
    // La rotta di una spedizione coloniale: le direzioni si alternano di turno in
    // turno, così il primo scafo va in Africa e il secondo nell'oceano.
    function routeAt(d, turno) {
        const r = (d && d.rotte) || [];
        if (!r.length) return 'W';
        return r[Math.max(0, Math.floor(turno || 0)) % r.length];
    }
    // Un CONSERVATORE non attacca i regni: solo le terre di nessuno, il nemico
    // dichiarato e le proprie mete. `owner` è il nome del proprietario del
    // bersaglio (null/'Neutrale' = terra di nessuno).
    function keepsPeaceWith(d, owner, provId) {
        if (!d || !d.conservatore) return false;
        if (!owner || owner === 'Neutrale') return false;
        return !isEnemy(d, owner) && !isMeta(d, provId);
    }

    root.Doctrines = {
        DOCTRINES,
        of, isMeta, forbids, isFriend, isEnemy, addEnemy, blocksFaith, faithOf,
        metaWeight, enemyWeight, onlySea, onlyGoals, signsNothing, faithless, cycleLevy, march, isColonial, routeAt, keepsPeaceWith
    };

})(typeof window !== 'undefined' ? window : this);
