// ============================================================
// EVENTI STORICI — il calendario datato della partita (PURO).
// Crociate, invasioni mongole, Guerra dei Cent'Anni, Peste: fatti che scattano a
// un TURNO preciso (il calendario è compresso, un turno = un decennio) e che
// possono durare per una finestra di turni. È il gemello di js/religions.js
// (SCHISMS): qui stanno le DATE, la narrazione e i PIANIFICATORI puri; l'unico
// posto che MUTA lo stato resta game-actions.js (applyEvents/tickEvents).
//
// FORMA DI UN DESCRITTORE
//   { id:      'mongoli',            // chiave stabile (guardia anti-doppio-scatto)
//     turn:    11,                   // decennio in cui SCATTA (onStart)
//     fino:    20,                   // ultimo decennio ATTIVO (onRound); null = one-shot
//     tipo:    'mongoli',            // tipo pergamena (Risiko.showFoundation)
//     titolo, testo, nota,           // la cronaca srotolata al giocatore
//     dato:    { … },                // config statica dell'evento (province, forze…)
//     onStart(ctx) { … },            // una volta, quando scatta
//     onRound(ctx) { … },            // a ogni giro finché è attivo (dal decennio dopo)
//     onEnd(ctx)   { … } }           // una volta, quando la finestra si chiude
//
// IL CICLO DI VITA vive nel descrittore: onStart/onRound/onEnd chiamano i
// mutatori di `ctx` (ctx.spawnKingdom, ctx.reinforce, ctx.notify, ctx.decimate…), che sono
// funzioni di game-actions. Così ogni set-piece si legge tutto in un posto solo,
// ma le scritture restano concentrate in game-actions. I PIANIFICATORI qui sotto
// (marcia dell'orda, propagazione del contagio) sono invece PURI: l'evento li
// chiama direttamente — stesso modulo — e passa il risultato a `ctx` da applicare
// (come SeaRoutes.sail calcola e game-actions applica).
//
// Il calendario si aggiunge un evento per volta. Oggi contiene: la Prima
// Crociata (turno 11), l'Orda Mongola (21), la crociata inglese (21), la
// Peste Nera (35-39) e i REGNI CHE NASCONO a partita in corso — Selgiuchidi
// (9), Portogallo (16), Bulgaria (19), Norvegia e Svezia (24).
// ============================================================
(function (root) {
    'use strict';

    // LA SOGLIA DI PARTENZA (regola dell'utente, versione finale: "≥ 6 si parte
    // comunque, < 6 non si parte"): sotto i 6 uomini radunati la crociata non
    // muove un uomo — un'oste di 5 non è un'oste. Mirror dell'ancora
    // `resistere` di fr1 e in2-2 in objectives.js (entrambe `resistere: 6`,
    // cioè il minimo che l'autore considera "ci hai almeno provato"): se
    // quell'ancora cambia, questo numero va tenuto allineato. Raggiunto il
    // minimo parte TUTTO quel che c'è al punto di raduno — vedi `eventMuster`
    // in game-actions.js, che non ripiega mai sul resto del regno.
    const CROCIATA_MINIMO = 6;

    // QUANTI NE SALPANO AL PIÙ (regola dell'utente, turno 10 della partita in
    // corso): la crociata francese imbarca SOLO 10 uomini, a prescindere da
    // quanti ce ne siano sulla costa — gli altri restano a casa. Sotto il
    // minimo non parte; fra 6 e 10 parte tutto quel che c'è. È il tetto
    // `forza` di eventMuster. La crociata inglese ha invece un tetto in
    // proporzione: il 90% degli uomini radunati (`quota`, CROCIATA_INGLESE).
    const CROCIATA_FORZA = 10;

    // PRIMA CROCIATA (ciclo 2, turno 11). Solo la FRANCIA marcia su Aleppo
    // (regola dell'utente: Bisanzio NON ha più la chiamata del Papa — il suo
    // obiettivo storico è cambiato, e Gerusalemme la prenderà l'Inghilterra nel
    // ciclo 3, vedi CROCIATA_INGLESE). L'oste è radunata drenando le VERE
    // truppe del regno (§5), TUTTE quelle che trova nel punto di raduno e
    // nessun'altra: non è evocata, e non è nemmeno il numero di un obiettivo —
    // è la sua conseguenza diretta. La Francia ha una `regione` di candidate —
    // le stesse tre coste di MED_FR in objectives.js (obiettivo fr1, "raduna N
    // uomini su una costa mediterranea"): l'oste parte da quella dove il
    // giocatore ha DAVVERO ammassato l'esercito, non da un punto fisso; se
    // nessuna arriva al minimo la crociata non parte affatto. Tenere questo
    // elenco allineato a objectives.js se cambia. Una gamba sola, quindi
    // niente più patto di vista fra i due crociati.
    const PRIMA_CROCIATA = {
        spedizioni: [
            { regno: 'Regno di Francia', regione: ['Provence', 'Languedoc', 'Rhone'], meta: 'Aleppo', forza: CROCIATA_FORZA }
        ]
    };

    // CROCIATA INGLESE (ciclo 3, turno 21). Gli uomini che l'Inghilterra ha
    // radunato a Home Counties alla FINE del ciclo 2 (obiettivo in2-1, "La
    // chiamata del Papa") salpano all'INIZIO del ciclo 3 e sbarcano all'assalto
    // di Gerusalemme (Palestine) — regola dell'utente: è l'Inghilterra, non più
    // Bisanzio, a portare la croce in Terra Santa. `da` è fisso su Home Counties,
    // la stessa provincia che l'obiettivo chiede di riempire: se lì non c'è
    // almeno il minimo, niente crociata (il trasporto è del Papa, §editto, ma
    // la leva resta del giocatore). L'evento scatta al passaggio al turno 21,
    // prima che chiunque giochi il ciclo 3.
    // TETTO DEL 90% (regola dell'utente, come il tetto di 10 della Francia):
    // salpano al più 9 uomini su 10 di quelli a Home Counties, arrotondando per
    // difetto — 9 radunati → 8 partono, 12 → 10, 20 → 18. Il resto resta a casa.
    const CROCIATA_INGLESE = {
        regno: 'Regno di Inghilterra',
        da: 'Home_Counties',
        meta: 'Palestine',  // → Gerusalemme
        quota: 0.9
    };

    // INVASIONE MONGOLA (turno 21 = 1200, scelta dell'utente: si leva presto
    // apposta, così entra in contatto coi popoli d'Occidente entro quattro o
    // cinque decenni invece di arrivare a partita quasi finita).
    // L'Orda sorge nella Mongolia storica — Urga
    // (Ulaanbaatar), Uliastai, Buryatia — tutte neutrali e lontanissime a est: la
    // nebbia le tiene nascoste ai regni europei finché non si avvicina. Nasce come
    // regno vero (colore, ordine dei turni) e **la gioca l'IA** come ogni altro
    // regno d'evento (regola dell'utente: l'Orda deve arrivare, ma non è il
    // giocatore a doverla manovrare). La strategia è `predone`: razzia, colpisce
    // il debole e non ha scrupoli a tradire — il profilo dell'Orda.
    // 35 uomini per stato, 20 a CAVALLO e 15 a piedi (105 in tutto, regola
    // dell'utente): l'Orda è un popolo di cavalieri, e il corridoio di neutrali
    // fino all'Europa è lungo un continente ed è presidiato (neutralGarrison
    // cresce col turno). `soldati` è il totale, `cav` la quota a cavallo dentro.
    // DOVE va, e con che passo, sta in due posti soli: il BINARIO (Uralsk →
    // Rostov → cuore dell'Europa centrale, più l'ala di Persia) è la marcia della
    // sua dottrina (js/doctrines.js), le ONDATE sono qui sotto in `rinforzo`.
    // Fuori dal binario non conquista nulla (`soloMete` nella dottrina): niente
    // Cina, niente Corea, niente Siberia — ogni provincia presa alle spalle è un
    // decennio tolto alla corsa verso occidente.
    const INVASIONE_MONGOLA = {
        name: 'Mongoli',
        turno: 21,          // 1200: il decennio in cui si leva (e da cui si contano le ondate)
        fino: 100,          // la finestra resta aperta: l'Orda non smette di arrivare
        color: '#6b2b2b',   // rosso-bruno di steppa, distinto dai 10 regni
        bot: 'predone',
        province: [
            { id: 'Urga', soldati: 35, cav: 20 },       // il cuore dell'Orda
            { id: 'Uliastai', soldati: 35, cav: 20 },
            { id: 'Buryatia', soldati: 35, cav: 20 }
        ],
        // LE ONDATE (regola dell'utente): le armate di partenza non bastano ad
        // arrivare in Europa e in Medio Oriente, quindi OGNI 5 turni, fino al 1350,
        // l'Orda riceve un bonus in DUE parti:
        //   reclute      10 truppe LIBERE che l'IA schiera dove serve (§5.1: reclute
        //                da schierare — non calano sulla punta, le dispone il bot)
        //   perProvincia 1 uomo su OGNI provincia posseduto, AUTOMATICAMENTE: cresce
        //                con l'impero, così più l'Orda si allarga più regge il fronte
        // `finoAl` (turno 35 = 1349) è l'ultimo decennio in cui piovono rinforzi.
        rinforzo: { ogni: 5, reclute: 10, perProvincia: 1, finoAl: 35 },
        // IL GRANDE PASSO DEL 1350 (turno 36, regola dell'utente): dopo un secolo e
        // mezzo di marcia l'Orda si ferma. Da qui niente più rinforzi, la dottrina
        // di marcia si spegne (`dottrinaSospesa`, letta da bot.js) e la strategia
        // passa a `costruttore`: l'Orda diventa STANZIALE — difende ciò che ha e
        // torna a poter trattare, invece di sfondare a occidente all'infinito.
        stanziale: { turno: 36, bot: 'costruttore' },
        // IL RITIRO DELL'ORDA (turno 31 = 1300, regola dell'utente). L'Orda si
        // ritira nelle steppe d'origine: tiene solo queste sette province e tutte
        // le altre tornano terre di nessuno con un presidio FISSO di 3 uomini, così
        // arabi e russi faticano ancora a spingersi verso est. Da qui il regno è
        // CHIUSO (`costruttore`): si difende, si basta da sé, colpisce solo chi lo
        // invade. Niente più ondate; il grande passo del 1350 non ha più niente da
        // fare perché la dottrina di marcia è già spenta.
        ritiro: {
            turno: 31,
            tiene: ['Tianshan', 'Dzungaria', 'Uliastai', 'Altai', 'Tuva', 'Gansu', 'Alxa'],
            presidio: 3,
            bot: 'costruttore'
        }
    };

    // LA PESTE NERA (turno 35 = 1340-1349: la Peste Nera dilaga in Europa fra il
    // 1347 e il 1351, e il decennio compresso la contiene). A differenza
    // dell'Orda non è scriptata su una geografia: colpisce OGNI regno IN GIOCO,
    // comprese le corone appena sorte — Selgiuchidi, Portogallo, Bulgaria,
    // Norvegia, Svezia e l'Orda stessa, che nella storia vera fu proprio una
    // delle porte da cui la peste entrò in Europa (l'assedio di Caffa, 1347).
    // Resta attiva per `fino` turni — le ondate di ritorno del secondo Trecento
    // — e OGNI turno, per OGNI regno, il conto è GameRules.plagueTier(sanita):
    // quante migliorie di SANITÀ (§6.1) ha sulla Capitale decide quanti uomini
    // cadono e se il raccolto di chi muore salta quel turno. Non è una
    // conquista né un premio: è un peso uguale per tutti, e l'unica leva che il
    // giocatore ha per alleggerirlo è costruire ospedali — prima che bussi, o
    // mentre imperversa (dura abbastanza per poterci ancora rimediare).
    const PESTE = { turno: 35, fino: 40 };   // 35-40 inclusi (regola dell'utente)
    // Regni che la Peste Nera NON tocca (regola dell'utente 2026-12-04): l'Asia
    // orientale e meridionale fuori dalla rotta del contagio verso l'Europa, e
    // i regni scandinavi. L'Impero d'Etiopia (regola dell'utente 2026-12-16).
    const PESTE_ESENTI = new Set(['Mongoli', 'Sultanato di Delhi', 'Impero Giapponese', 'Regno di Ayutthaya',
        'Impero Cinese', 'Regno di Danimarca', 'Regno di Svezia', "Impero d'Etiopia"]);
    const PESTE_RISPARMIATI = {
        tipo: 'peste',
        titolo: 'La Morte Nera',
        testo: 'Dalle vie dei mercanti la peste nera dilaga verso occidente e falcidia le corone d\'Europa. Le tue terre restano fuori dalla sua strada: nel regno non cade nessuno.',
        nota: 'Gli altri regni perderanno uomini fino al 1399: più migliorie di Sanità sulla Capitale, meno vittime.'
    };

    // LA PESTE — un giro: per ogni regno ANCORA IN GIOCO (ha province) legge le
    // migliorie di Sanità sulla sua Capitale e applica il piano che ne esce
    // (GameRules.plagueTier). Un regno senza Capitale (o senza province) non ha
    // nulla da cui leggere sanita, quindi va già al tier 0 — ma `ctx.decimate`
    // senza owned paths ritorna null da sé, quindi qui basta il filtro iniziale.
    // `esordio` cambia solo il tono della pergamena: il primo colpo annuncia
    // l'epidemia, i successivi ne raccontano il seguito.
    function plagueRound(ctx, esordio) {
        const GR = root.GameRules;
        if (!GR) return;
        (ctx.R.players() || []).forEach(regno => {
            if (!ctx.map.ownedPaths(regno.name).length) return;
            // Gli esenti non perdono nessuno, ma la notizia arriva anche a loro
            // (regola dell'utente: la pergamena della peste la ricevono tutti).
            if (PESTE_ESENTI.has(regno.name)) {
                if (esordio) ctx.notify(regno.name, PESTE_RISPARMIATI);
                return;
            }
            const cap = ctx.R.getCapitalPathFor(regno);
            const attive = cap ? ctx.map.welfare(cap).filter(e => !e.dormant).map(e => e.key) : [];
            const sanita = GR.welfareCount(attive, 'sanita');
            const piano = GR.plagueTier(sanita);
            if (!piano) return;
            const esito = ctx.decimate(regno.name, piano);
            if (!esito || !esito.colpiti.length) return;
            // Fino a 4 colpi si nominano uno per uno; oltre (Sanità 0 = tutte le
            // province) si contano per gruppo, o la pergamena diventa un elenco.
            const uomini = n => n + (n === 1 ? ' uomo' : ' uomini');
            const c = esito.colpiti;
            let dettagli;
            if (c.length <= 4) {
                dettagli = c.map(x => (x.capitale ? 'la Capitale' : x.label) + ' (' + uomini(x.persi) + ')')
                    .join(', ').replace(/, ([^,]*)$/, ' e $1');
            } else {
                const parti = [];
                const gruppo = (tipo, uno, tanti) => {
                    const g = c.filter(x => x.tipo === tipo);
                    if (!g.length) return;
                    const tot = g.reduce((s, x) => s + x.persi, 0);
                    parti.push((g.length === 1 ? uno : g.length + ' ' + tanti) + ' (' + uomini(tot) + ')');
                };
                gruppo('capitale', 'la Capitale', 'capitali');
                gruppo('citta', '1 città', 'città');
                gruppo('provincia', '1 provincia', 'province');
                dettagli = parti.join(', ').replace(/, ([^,]*)$/, ' e $1');
            }
            const bloccaTxt = piano.bloccaRaccolta
                ? ' Le loro risorse non si raccolgono questo turno.' : '';
            ctx.notify(regno.name, {
                tipo: 'peste',
                titolo: esordio ? 'La Morte Nera' : 'La peste continua',
                testo: (esordio ? 'La peste nera dilaga nel regno: cadono ' : 'La peste continua a mietere: cadono ')
                    + dettagli + '.' + bloccaTxt,
                nota: 'Più migliorie di Sanità sulla Capitale, meno vittime — da 3 in su il raccolto non si ferma.'
            });
        });
    }

    // ============================================================
    // I REGNI CHE NASCONO A PARTITA IN CORSO (regola dell'utente).
    // Selgiuchidi, Portogallo, Bulgaria, Norvegia e Svezia non sono comparse: sono
    // regni veri, governati dall'IA, che sorgono al loro decennio e crescono
    // lentamente di fianco ai giocatori. Il CARATTERE di ciascuno (chi attacca,
    // con chi tratta, dove non mette piede) sta in js/doctrines.js, indicizzato
    // per NOME — quindi i nomi qui sotto e quelli là devono combaciare.
    //
    // Dove nascono, in una regola sola (ctx.spawnKingdom):
    //   soloLibere   una provincia già di un regno non si tocca — un regno nuovo
    //                non piove addosso a chi c'è
    //   ripiego      per ogni provincia occupata si cerca una terra di nessuno
    //                CONFINANTE con quelle di partenza (i Selgiuchidi devono
    //                comunque sorgere in quell'angolo di mondo)
    //   minProvince  sotto questa soglia il regno NON nasce affatto: se il posto
    //                è occupato, quella storia semplicemente non accade
    //   maxProvince  tetto alle province di partenza: oltre questo numero non si
    //                nasce, per quanti posti liberi ci siano
    // ============================================================

    // 1080 — L'ONDA TURCA. Nasce fra il lago di Van e l'Azerbaigian, con 6 uomini
    // per provincia. Musulmani convinti: la dottrina gli vieta ogni patto coi
    // cristiani e lo lega agli Abbasidi.
    const SELGIUCHIDI = {
        name: 'Sultanato Selgiuchide',
        color: '#b5824a',            // marrone chiaro di steppa anatolica
        bot: 'espansione',
        soloLibere: true, ripiego: true, minProvince: 1,
        province: [
            { id: 'Tabriz', soldati: 6 },
            { id: 'Urmia', soldati: 6 },
            { id: 'Erzurum', soldati: 6 },
            { id: 'Diyarbakir', soldati: 6 }
        ],
        annuncio: {
            tipo: 'regno',
            titolo: 'I Turchi Selgiuchidi',
            testo: 'Da oriente cala un popolo a cavallo: i Selgiuchidi piantano le tende fra Tabriz e l\'alto Tigri, e i loro emiri guardano a occidente.',
            nota: 'Un regno nuovo confina con te.'
        }
    };

    // 1150 — IL PORTOGALLO, fra Castiglia e i Mori. Non vuole espandersi via
    // terra: si difende, commercia e guarda al mare. Per questo parte più ricco
    // (2000 monete) e con del legname in magazzino: sono gli scafi la sua storia.
    const PORTOGALLO = {
        name: 'Regno di Portogallo',
        color: '#006d5b',            // verde-teal delle carte atlantiche
        bot: 'opportunista',         // carattere Mercante (vedi doctrines.js)
        soloLibere: true, minProvince: 1,
        monete: 2000,
        scorte: { legno: 3 },
        province: [
            { id: 'Beira', soldati: 5 },
            { id: 'Estremadura', soldati: 5 },   // la provincia "Portugal" della mappa
            { id: 'Alentejo', soldati: 5 }
        ],
        annuncio: {
            tipo: 'regno',
            titolo: 'Il Regno di Portogallo',
            testo: 'Fra il Douro e il Tago si leva una corona nuova: il Portogallo non chiede terra ai vicini, chiede il mare.',
            nota: 'Un regno nuovo confina con te.'
        }
    };

    // 1180 — I BULGARI risorgono sul basso Danubio, in quel che è rimasto libero.
    // Se non è rimasto niente, non risorgono affatto.
    const BULGARIA = {
        name: 'Regno di Bulgaria',
        color: '#808000',            // verde oliva
        bot: 'costruttore',
        soloLibere: true, minProvince: 1,
        province: [
            { id: 'Moldavia', soldati: 6 },
            { id: 'Bessarabia', soldati: 6 },
            { id: 'Dobrudja', soldati: 6 },
            { id: 'Wallachia', soldati: 6 }
        ],
        annuncio: {
            tipo: 'regno',
            titolo: 'La rivolta bulgara',
            testo: 'Sul basso Danubio i boiari alzano lo stendardo: la Bulgaria torna a essere un regno.',
            nota: 'Un regno nuovo confina con te.'
        }
    };

    // 1230 — I DUE REGNI DEL NORD. Due corone distinte e NON in guerra fra loro:
    // salgono verso il settentrione, non scendono in Danimarca, e si contendono
    // solo la Finlandia (js/doctrines.js). DIECI uomini a testa (regola
    // dell'utente): nascono da una provincia sola, le terre di nessuno di questo
    // decennio ne hanno già quattro, e con otto non si espandevano affatto. Come
    // ogni regno nato per evento hanno la grazia dell'insediamento (§8), che si
    // conta dal loro turno di fondazione (player.nato).
    const NORVEGIA = {
        name: 'Regno di Norvegia',
        color: '#5a6b7c',            // grigio ardesia dei fiordi
        bot: 'espansione',
        soloLibere: true, ripiego: true, minProvince: 1,
        province: [{ id: 'Western_Norway', soldati: 10 }],
        annuncio: {
            tipo: 'regno',
            titolo: 'La corona di Norvegia',
            testo: 'Sui fiordi occidentali una sola casa raccoglie i jarl: nasce il regno di Norvegia.',
            nota: 'Un regno nuovo confina con te.'
        }
    };
    const SVEZIA = {
        name: 'Regno di Svezia',
        color: '#00629b',            // blu acciaio del Baltico
        bot: 'espansione',
        soloLibere: true, ripiego: true, minProvince: 1,
        province: [{ id: 'Gotaland', soldati: 10 }],
        annuncio: {
            tipo: 'regno',
            titolo: 'La corona di Svezia',
            testo: 'Dal Götaland i re degli Svear muovono verso il settentrione: nasce il regno di Svezia.',
            nota: 'Un regno nuovo confina con te.'
        }
    };

    // 1300 — i due regni d'Asia (regola dell'utente, ciclo IV): nascono al
    // turno 31 con 1500 monete, su tre province ciascuno. Senza Capitale, come
    // ogni regno d'evento: la fondano loro.
    const DELHI = {
        name: 'Sultanato di Delhi',
        color: '#1e7f5c',            // verde smeraldo dei sultani
        bot: 'espansione',
        soloLibere: true, ripiego: true, minProvince: 1,
        monete: 1500,
        province: [
            { id: 'Delhi', soldati: 5 },
            { id: 'Rajputana', soldati: 5 },
            { id: 'Punjab', soldati: 5 }
        ],
        annuncio: {
            tipo: 'regno',
            titolo: 'Il Sultanato di Delhi',
            testo: 'Fra il Punjab e le rocche del Rajputana i sultani di Delhi raccolgono l\'India del nord sotto una sola spada.',
            nota: 'Un regno nuovo confina con te.'
        }
    };
    const GIAPPONE = {
        name: 'Impero Giapponese',
        color: '#e8869a',            // rosa dei ciliegi
        bot: 'espansione',
        soloLibere: true, ripiego: true, minProvince: 1,
        monete: 1500,
        province: [
            { id: 'Chugoku', soldati: 5 },
            { id: 'Kansai', soldati: 5 },
            { id: 'Shikoku', soldati: 5 }
        ],
        annuncio: {
            tipo: 'regno',
            titolo: 'L\'Impero Giapponese',
            testo: 'Da Kyoto la corte del Tenno torna a comandare: le isole del Sol Levante entrano nella storia del mondo.',
            nota: 'Un regno nuovo confina con te.'
        }
    };

    // 1350 — IL REGNO DI AYUTTHAYA (regola dell'utente, 2026-12-04): nasce a
    // metà del ciclo IV, al turno 35, con 5 uomini su Kachin, Yunnan e Shan e
    // 1500 monete come gli altri regni d'Asia. Da lì scende verso il Chao
    // Phraya, dove U Thong fonda la città nel 1351.
    const AYUTTHAYA = {
        name: 'Regno di Ayutthaya',
        color: '#c2570c',            // arancione scuro, lo zafferano dei monaci
        bot: 'espansione',
        soloLibere: true, ripiego: true, minProvince: 1,
        monete: 1500,
        province: [
            { id: 'Kachin', soldati: 5 },
            { id: 'Yunnan', soldati: 5 },
            { id: 'Shan_States', soldati: 5 }
        ],
        annuncio: {
            tipo: 'regno',
            titolo: 'Il Regno di Ayutthaya',
            testo: 'Fra le alture dello Yunnan e i principati Shan si leva una corona nuova: il Siam guarda a sud, verso il Chao Phraya.',
            nota: 'Un regno nuovo confina con te.'
        }
    };

    // 1368 — L'IMPERO CINESE (regola dell'utente, 2026-12-11): i Ming cacciano
    // i Yuan e prendono Pechino. Nasce al turno 37, a ciclo IV quasi chiuso,
    // con 5 uomini su Shanxi, Beijing e Zhili e 1500 monete come gli altri
    // regni d'Asia. Giallo imperiale: il colore riservato all'imperatore.
    const CINA = {
        name: 'Impero Cinese',
        color: '#e3a400',            // giallo imperiale
        bot: 'espansione',
        soloLibere: true, ripiego: true, minProvince: 1,
        monete: 1500,
        province: [
            { id: 'Shanxi', soldati: 5 },
            { id: 'Beijing', soldati: 5 },
            { id: 'Zhili', soldati: 5 }
        ],
        annuncio: {
            tipo: 'regno',
            titolo: 'L\'Impero Cinese',
            testo: 'I Ming cacciano i Yuan oltre la Grande Muraglia: da Pechino il Figlio del Cielo torna a governare la Cina.',
            nota: 'Un regno nuovo confina con te.'
        }
    };

    // 1470 — I POPOLI INDIGENI di Centro e Sud America (regola dell'utente,
    // 2026-12-29): popoli DEBOLI — 3 province, 6 uomini l'una, tetto di 4 — sei regni veri dell'IA, in guerra fra loro (js/doctrines.js),
    // senza annuncio. Nella plancia admin stanno sotto un'unica voce
    // (`gruppo` della dottrina). Lo stesso schema servirà al Nord America.
    const AZTECHI = {
        name: 'Impero Azteco', color: '#0e8f6a', bot: 'predone',
        soloLibere: true, ripiego: true, minProvince: 1, maxProvince: 4, monete: 1500,
        province: [{ id: 'Mexico', soldati: 6 }, { id: 'Guerrero', soldati: 6 }, { id: 'Veracruz', soldati: 6 }]
    };
    const MAYA = {
        name: 'Città Maya', color: '#7b4fa3', bot: 'costruttore',
        soloLibere: true, ripiego: true, minProvince: 1, maxProvince: 4, monete: 1500,
        province: [{ id: 'Yucatan', soldati: 6 }, { id: 'Chiapas', soldati: 6 }, { id: 'Guatemala', soldati: 6 }]
    };
    const MUISCA = {
        name: 'Confederazione Muisca', color: '#c9971c', bot: 'opportunista',
        soloLibere: true, ripiego: true, minProvince: 1, maxProvince: 4, monete: 1500,
        province: [{ id: 'Cundinamarca', soldati: 6 }, { id: 'Antioquia', soldati: 6 }, { id: 'Cauca', soldati: 6 }]
    };
    const INCA = {
        name: 'Impero Inca', color: '#b3261e', bot: 'espansione',
        soloLibere: true, ripiego: true, minProvince: 1, maxProvince: 4, monete: 1500,
        province: [{ id: 'Ica', soldati: 6 }, { id: 'Arequipa', soldati: 6 }, { id: 'La_Paz', soldati: 6 }]
    };
    const TUPI = {
        name: 'Tribù Tupi-Guaraní', color: '#4f7d24', bot: 'predone',
        soloLibere: true, ripiego: true, minProvince: 1, maxProvince: 4, monete: 1500,
        province: [{ id: 'Bahia', soldati: 6 }, { id: 'Minas_Gerais', soldati: 6 }, { id: 'Goias', soldati: 6 }]
    };
    const MAPUCHE = {
        name: 'Popolo Mapuche', color: '#2f5f9e', bot: 'costruttore',
        soloLibere: true, ripiego: true, minProvince: 1, maxProvince: 4, monete: 1500,
        province: [{ id: 'Araucania', soldati: 6 }, { id: 'Los_Rios', soldati: 6 }, { id: 'Rio_Negro', soldati: 6 }]
    };
    const POPOLI_INDIGENI = [AZTECHI, MAYA, MUISCA, INCA, TUPI, MAPUCHE];

    // Il calendario. Ogni voce è un descrittore come sopra.
    const EVENTS = [
        {
            id: 'selgiuchidi', turn: 9, fino: null, tipo: 'regno',
            titolo: 'I Turchi Selgiuchidi',
            testo: 'Un popolo a cavallo scende dall\'Asia centrale e si fa signore dell\'altopiano.',
            nota: '',
            onStart(ctx) { ctx.spawnKingdom(SELGIUCHIDI); }
        },
        {
            id: 'regno-portogallo', turn: 11, fino: null, tipo: 'regno',
            titolo: 'Il Regno di Portogallo',
            testo: 'Nella lotta fra Castiglia e i Mori nasce una corona che guarda all\'oceano.',
            nota: '',
            onStart(ctx) { ctx.spawnKingdom(PORTOGALLO); }
        },
        {
            id: 'regno-bulgaria', turn: 11, fino: null, tipo: 'regno',
            titolo: 'La rivolta bulgara',
            testo: 'Sul basso Danubio i boiari alzano lo stendardo: la Bulgaria torna a essere un regno.',
            nota: '',
            onStart(ctx) { ctx.spawnKingdom(BULGARIA); }
        },
        {
            id: 'regni-nordici', turn: 24, fino: null, tipo: 'regno',
            titolo: 'Le corone del Nord',
            testo: 'Norvegia e Svezia si danno un re ciascuna: due regni distinti, non in guerra fra loro.',
            nota: '',
            // Due regni, due spawn: nascono insieme ma restano indipendenti — e
            // ognuno può mancare per conto suo, se il suo feudo è già di qualcuno
            // e non c'è terra libera lì attorno.
            onStart(ctx) { ctx.spawnKingdom(NORVEGIA); ctx.spawnKingdom(SVEZIA); }
        },
        {
            id: 'sultanato-delhi', turn: 31, fino: null, tipo: 'regno',
            titolo: 'Il Sultanato di Delhi',
            testo: 'Nell\'India del nord i sultani di Delhi si fanno signori del Punjab e del Rajputana.',
            nota: '',
            onStart(ctx) { ctx.spawnKingdom(DELHI); }
        },
        {
            id: 'impero-giapponese', turn: 31, fino: null, tipo: 'regno',
            titolo: 'L\'Impero Giapponese',
            testo: 'Fra Kyoto e il mare interno nasce l\'Impero del Sol Levante.',
            nota: '',
            onStart(ctx) { ctx.spawnKingdom(GIAPPONE); }
        },
        {
            // Nato a partita in corso (regola dell'utente, 2026-12-04): con
            // `recupero` scatta anche al primo turno DOPO il 35 se il giro che
            // apriva il 35 l'ha chiuso un client col codice vecchio.
            id: 'regno-ayutthaya', turn: 35, fino: null, tipo: 'regno', recupero: true,
            titolo: 'Il Regno di Ayutthaya',
            testo: 'Dalle alture dello Yunnan e dei principati Shan nasce il regno del Siam.',
            nota: '',
            onStart(ctx) { ctx.spawnKingdom(AYUTTHAYA); }
        },
        {
            id: 'impero-cinese', turn: 37, fino: null, tipo: 'regno', recupero: true,
            titolo: 'L\'Impero Cinese',
            testo: 'I Ming prendono Pechino: la Cina torna ai cinesi.',
            nota: '',
            onStart(ctx) { ctx.spawnKingdom(CINA); }
        },
        {
            // `subitoDal`: nelle partite in rete non aspettano il 1470 né il
            // cambio di decennio, nascono alla prima fine turno (game-actions.js).
            id: 'popoli-indigeni', turn: 48, fino: null, tipo: 'regno', recupero: true, subitoDal: 45,
            titolo: 'I popoli d\'America',
            testo: 'Oltre l\'oceano sei popoli si contendono le loro terre.',
            nota: '',
            onStart(ctx) { POPOLI_INDIGENI.forEach(s => ctx.spawnKingdom(s)); }
        },
        {
            id: 'invasione-mongola', turn: INVASIONE_MONGOLA.turno, fino: INVASIONE_MONGOLA.fino,
            tipo: 'mongoli',
            titolo: 'L\'Orda Mongola',
            testo: 'Dalle steppe d\'Oriente si leva l\'Orda: i popoli del feltro sono uniti, e i loro cavalli guardano a Occidente.',
            nota: '',
            onStart(ctx) {
                // Nasce il regno mongolo in Mongolia. Nessuna pergamena globale: la
                // nebbia deve tenerlo segreto finché non arriva ai confini di qualcuno.
                ctx.spawnKingdom(INVASIONE_MONGOLA);
            },
            // LE ONDATE e IL GRANDE PASSO DEL 1350. Fino al 1349 (finoAl) ogni
            // `ogni` decenni cala un'ondata di rinforzi (reclute libere + un uomo
            // su ogni provincia). Dal 1350 (stanziale.turno) l'Orda si ferma: si
            // spegne la dottrina di marcia e la strategia passa a quella moderata,
            // una volta sola.
            onRound(ctx) {
                const m = INVASIONE_MONGOLA;
                const orda = ctx.R.players().find(p => p.name === m.name);
                // IL RITIRO: una volta sola (`ordaRitirata` sul record del regno,
                // così sopravvive al salvataggio), e prima di tutto il resto —
                // al turno 31 cadrebbe anche un'ondata di rinforzi.
                const rt = m.ritiro;
                if (orda && rt && ctx.turn >= rt.turno && !orda.ordaRitirata) {
                    orda.ordaRitirata = true;
                    orda.dottrinaSospesa = true;               // niente più marcia né soloMete
                    if (!ctx.senzaIA) { orda.bot = rt.bot; orda.controllo = 'ai'; }   // Chiuso, all'IA
                    const esito = ctx.release(m.name, { tiene: rt.tiene, presidio: rt.presidio });
                    ctx.notify([m.name].concat(esito.vicini), {
                        tipo: 'mongoli',
                        titolo: 'L\'Orda si ritira',
                        testo: 'I cavalieri del feltro tornano alle steppe d\'origine. Le terre che tenevano restano senza padrone, ' +
                            'presidiate da chi non è partito con loro.',
                        nota: esito.liberate.length + ' province tornano terre di nessuno.'
                    });
                    return;
                }
                if (orda && orda.ordaRitirata) return;
                if (ctx.turn >= m.stanziale.turno) {
                    const orda = ctx.R.players().find(p => p.name === m.name);
                    if (orda && !orda.dottrinaSospesa) {
                        orda.dottrinaSospesa = true;   // bot.js: da qui gioca senza dottrina
                        // In modalità SENZA IA l'Orda la gioca l'admin: resta bot:null,
                        // non le si riassegna una strategia (regola dell'utente).
                        if (!ctx.senzaIA) orda.bot = m.stanziale.bot;   // difensiva e moderata
                    }
                    return;
                }
                const r = m.rinforzo;
                if (!r || ctx.turn > r.finoAl) return;
                if ((ctx.turn - m.turno) % r.ogni !== 0) return;
                ctx.reinforce(m.name, { reclute: r.reclute, perProvincia: r.perProvincia });
            }
        },
        {
            id: 'prima-crociata', turn: 11, fino: null, tipo: 'crociata',
            titolo: 'La Prima Crociata',
            testo: 'Da Chiaravalle il Papa bandisce la crociata: i Franchi marciano sulla Terra Santa.',
            nota: '',
            // Orchestrazione (regola dell'utente: nel descrittore, con ctx). Raduna
            // l'oste franca, la sbarca all'assalto, avvisa il regno.
            onStart(ctx) {
                crusadeHost(ctx, PRIMA_CROCIATA.spedizioni[0], 'La Prima Crociata');
            }
        },
        {
            id: 'crociata-inglese', turn: 21, fino: null, tipo: 'crociata',
            titolo: 'La crociata inglese',
            testo: 'L\'oste radunata a Home Counties salpa per la Terra Santa: l\'Inghilterra muove su Gerusalemme.',
            nota: '',
            onStart(ctx) {
                const d = CROCIATA_INGLESE;
                crusadeHost(ctx, { regno: d.regno, da: d.da, meta: d.meta, quota: d.quota }, 'La crociata inglese');
            }
        },
        {
            id: 'peste-nera', turn: PESTE.turno, fino: PESTE.fino, tipo: 'peste',
            titolo: 'La Morte Nera',
            testo: 'Dalle vie dei mercanti la peste dilaga fino in Europa: falcidia le corone, feroce con chi non ha ospedali.',
            nota: '',
            onStart(ctx) { plagueRound(ctx, true); },
            onRound(ctx) { plagueRound(ctx, false); }
        }
    ];

    // Raduna un'oste da un regno e la sbarca all'assalto della sua meta,
    // avvisando il regno con la pergamena dal suo punto di vista. Cuore comune
    // a tutte le crociate: una gamba = una chiamata di questa funzione.
    function crusadeHost(ctx, sp, titolo) {
        const host = ctx.muster(sp.regno, { da: sp.da, regione: sp.regione, minimo: CROCIATA_MINIMO, forza: sp.forza, quota: sp.quota });
        if (!host) return null;             // regno morto o sotto il minimo: la crociata non parte
        const e = ctx.assault(sp.regno, sp.meta, host);
        if (!e) return null;
        const testo = e.rinforzo
            ? 'La nostra oste rinforza ' + e.metaLabel + ' in Terra Santa.'
            : (e.vinta
                ? 'La nostra oste espugna ' + e.metaLabel + ': ' + e.superstiti +
                  (e.superstiti === 1 ? ' superstite tiene la città' : ' superstiti tengono la città') +
                  (e.conversione ? ', convertita alla nostra fede' : '') + '.'
                : 'La nostra oste s\'infrange sotto le mura di ' + e.metaLabel +
                  ': la spedizione è perduta.');
        ctx.notify(e.regno, { tipo: 'crociata', titolo, testo, nota: '' });
        return e;
    }

    // Gli eventi che SCATTANO a questo turno (onStart). Come Religions.schismsAt.
    function startingAt(turn) {
        const t = Math.floor(turn || 0);
        return EVENTS.filter(e => e.turn === t);
    }

    // Gli eventi ATTIVI a questo turno: già scattati e con la finestra ancora
    // aperta (fino null = one-shot, attivo solo nel turno di scatto).
    function activeAt(turn) {
        const t = Math.floor(turn || 0);
        return EVENTS.filter(e => e.turn <= t && (e.fino == null ? e.turn === t : t <= e.fino));
    }

    function byId(id) { return EVENTS.find(e => e.id === id) || null; }

    // ---------- PIANIFICATORI PURI (crescono con gli eventi) ----------
    // Qui andranno hordeAdvance(stato, mappa) → bersagli, warLockBetween(a, b,
    // eventi) → bool. Restano funzioni pure: ricevono lo stato, restituiscono
    // un piano, non toccano niente. (La peste non ha bisogno di un pianificatore
    // a parte: il suo piano è GameRules.plagueTier, letto da plagueRound qui sopra.)

    // Single player: eventi che NON scattano (regni fuori dai 13 in gioco).
    // I filtra eventsBook in game-actions.js quando lo stato ha `solo`.
    const SOLO_ESCLUSI = new Set(['regni-nordici', 'sultanato-delhi', 'impero-giapponese', 'regno-ayutthaya']);

    root.Events = {
        EVENTS, SOLO_ESCLUSI,
        startingAt, activeAt, byId
    };

})(typeof window !== 'undefined' ? window : globalThis);
