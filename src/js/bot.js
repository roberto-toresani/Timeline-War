// ============================================================
// REGNI GOVERNATI DALL'IA (i "bot").
// Un bot è un giocatore normale con un campo in più: `player.bot` = chiave di
// STRATEGIES. Non ha poteri speciali — gioca passando dalle STESSE azioni del
// giocatore umano (game-actions.js), quindi rispetta fasi, presidio minimo,
// costi e conquiste. Se una regola cambia lì, cambia anche per loro.
//
// Il turno del bot è un GENERATORE: ogni `yield` è un'azione già eseguita, e il
// driver aspetta qualche centinaio di millisecondi prima di riprendere. Serve a
// poterli GUARDARE giocare sulla mappa (vedi la vista generale in play.html);
// non è una pausa di comodo, è la velocità di lettura della partita.
//
// Chi muove i bot: solo chi ha i permessi di scrittura (Risiko.isAdmin()), come
// per qualsiasi altra scrittura di stato — vedi firebase/firestore.rules.
// ============================================================

(function (root) {
    'use strict';

    const R = () => root.Risiko;
    const E = () => root.Risiko.engine;
    const GA = () => root.GameActions;
    const GR = () => root.GameRules;
    const D = () => root.Diplomacy;   // DIPLOMAZIA (§Diplomazia): la relazione pura

    // ---------- profili di gioco ----------
    // Ogni strategia è un modo diverso di rispondere a tre domande: dove metto le
    // reclute, cosa costruisco, quando attacco. I numeri sono tarati sul modello
    // di battaglia (battle.js: P = A²/(A²+D²)), non scelti a caso:
    //   soglia .55 → basta un leggero vantaggio numerico;  .80 → serve il doppio.
    // `popTarget` è il livello di Popolarità che il regno considera irrinunciabile.
    // 3 è la soglia dei malus: sotto, ogni turno si perdono reclute e risorse (§8),
    // e un regno da tre province con Popolarità 1 raccoglie ZERO — non è una
    // penalità, è un pozzo da cui non si esce più. Chi vuole vivere ci arriva
    // prima di pensare a qualsiasi altra cosa. `guardiaCapitale` non è più un
    // numero fisso: il piano (vedi popPlan) calcola quanti soldati servono
    // DAVVERO, e questo resta solo il ripiego se la Capitale non c'è ancora.
    //
    // I QUATTRO CARATTERI (regola dell'utente, 2026-11-21). Le CHIAVI restano
    // quelle di prima (costruttore, opportunista, espansione, predone) perché le
    // usano la partita in corso, le dottrine e gli eventi; cambiano nome e
    // comportamento. Oltre ai numeri di sempre, ogni carattere dichiara:
    //   guerra       COSA attacca — 'difesa' (solo per riprendersi il suo e
    //                rispondere a chi l'ha invaso), 'risorse' (solo terre di
    //                nessuno con una risorsa), 'conviene', 'sempre'
    //   mercatoDa    da quale turno di vita del regno costruisce il Mercato
    //   commerci     carovane aperte al massimo; `commerciSoglia` quanto deve
    //                mancare una risorsa per comprarla; `vende` 'mai' | 'bisogno'
    //                (solo a casse vuote) | 'sempre'
    //   diplomazia   'pace' (offre la non belligeranza a ogni vicino con cui può
    //                trattare), 'bisogno' (paura, guerre in stallo, fede vicina),
    //                'nessuna' (solo se sta per essere schiacciato); `pattiMax`;
    //                `alleanze` 'mai' | 'amici' | 'forti'
    //   mercLibero   compra mercenari a ogni turno con l'oro che avanza, non solo
    //                per chiudere un attacco; `mercDifesa` li compra per tappare
    //                un confine cruciale scoperto
    //   premioCapitale quanto vale, in premio d'attacco, una Capitale nemica
    const STRATEGIES = {
        espansione: {
            nome: 'Equilibrato',
            motto: 'conquista quando conviene, commercia, firma per necessità',
            soglia: 0.62, maxAttacchi: 4, impegno: 0.9, riservaCasa: 0, guardiaCapitale: 7,
            popTarget: 3,
            pesoNeutrali: 1.3, pesoGiocatori: 1,
            avanzata: 0.9,          // quota di superstiti che resta nella provincia presa
            build: ['capitale', 'strada', 'mercato', 'citta'],
            mercenari: 3,           // quanti se ne possono comprare in un turno, se servono a vincere
            cavalieri: 3,           // quanti cavalieri al massimo per turno (Bestiame permettendo)
            baratto: 1.1,           // quanto deve ricevere per ogni unità che dà (§7)
            tradimento: 0.4,        // §Diplomazia: quanto è disposto a tradire un patto (0-1)
            dispiegamento: 'punta',
            guerra: 'conviene', mercatoDa: 3,
            commerci: 2, commerciSoglia: 0.3, vende: 'bisogno',
            diplomazia: 'bisogno', pattiMax: 3, alleanze: 'forti',
            premioCapitale: 1.2
        },
        costruttore: {
            nome: 'Chiuso',
            motto: 'si basta da sé: si fortifica, e colpisce solo chi lo invade',
            soglia: 0.72, maxAttacchi: 3, impegno: 0.9, riservaCasa: 1, guardiaCapitale: 9,
            popTarget: 4,
            pesoNeutrali: 1, pesoGiocatori: 1,
            avanzata: 0.6,
            build: ['capitale', 'mercato', 'strada', 'citta', 'fortezza'],
            mercenari: 2,
            cavalieri: 2,
            baratto: 1.5,           // tratta poco, e solo se ci guadagna
            tradimento: 0.05,       // la parola data vale
            dispiegamento: 'fronte',
            guerra: 'difesa', mercatoDa: 1,
            commerci: 1, commerciSoglia: 0.8, vende: 'mai',
            diplomazia: 'pace', pattiMax: 5, alleanze: 'amici',
            mercDifesa: true,
            premioCapitale: 1.2
        },
        opportunista: {
            nome: 'Mercante',
            motto: 'nessuna guerra: nuove risorse per terra e per mare, e scambi con tutti',
            soglia: 0.72, maxAttacchi: 2, impegno: 0.9, riservaCasa: 1, guardiaCapitale: 8,
            popTarget: 4,
            pesoNeutrali: 1.6, pesoGiocatori: 0.6,
            avanzata: 0.7,
            build: ['capitale', 'mercato', 'strada', 'citta'],
            mercenari: 1,
            cavalieri: 1,
            baratto: 0.8,           // gli basta poco: lo scambio è il suo mestiere
            tradimento: 0.05,
            dispiegamento: 'fronte',
            guerra: 'risorse', mercatoDa: 1,
            commerci: 3, commerciSoglia: 0.2, vende: 'sempre',
            diplomazia: 'pace', pattiMax: 6, alleanze: 'forti',
            premioCapitale: 0
        },
        predone: {
            nome: 'Guerrafondaio',
            motto: 'si allarga in fretta, punta alle Capitali, non concede alleanze',
            soglia: 0.58, maxAttacchi: 6, impegno: 1, riservaCasa: 0, guardiaCapitale: 6,
            popTarget: 3,
            pesoNeutrali: 1, pesoGiocatori: 1.6,
            avanzata: 1,
            build: ['capitale', 'strada', 'mercato', 'citta'],
            mercenari: 4,
            cavalieri: 5,
            baratto: 2.5,           // prende quello che vuole: quasi non baratta
            tradimento: 1,          // nessuna lealtà: un patto è solo una copertura
            dispiegamento: 'punta',
            guerra: 'sempre', mercatoDa: 5,
            commerci: 1, commerciSoglia: 0.6, vende: 'bisogno',
            diplomazia: 'nessuna', pattiMax: 1, alleanze: 'mai',
            mercLibero: true,
            premioCapitale: 3
        }
    };

    const KEYS = Object.keys(STRATEGIES);

    // ---------- DOTTRINA: il carattere storico, sopra la strategia ----------
    // I regni che nascono per evento (js/events.js) non sono regni generici: i
    // Selgiuchidi hanno tre città da prendere e non firmano coi cristiani, il
    // Portogallo non si espande via terra, i nordici non scendono in Danimarca e
    // si contendono solo la Finlandia. Tutto questo vive in js/doctrines.js
    // (puro, per NOME di regno); qui c'è solo il ponte. Chi non ha dottrina —
    // cioè quasi tutti — non paga nulla di tutto ciò.
    const DOC = () => root.Doctrines;
    // Un regno può SOSPENDERE la sua dottrina a partita in corso (l'Orda dal 1350,
    // js/events.js: si ferma, difende e torna a trattare). Da qui in poi gioca come
    // un regno qualunque — nessuna marcia, nessun nemico dichiarato, nessun divieto
    // di patti — con la sola strategia di STRATEGIES. È l'UNICO ponte alla dottrina,
    // quindi spegnerlo qui la spegne dappertutto in bot.js (marchTip la ripesca per
    // nome: va gattato anche là).
    function doctrineOf(player) {
        if (player && player.dottrinaSospesa) return null;
        return DOC() ? DOC().of(player) : null;
    }

    // I regni solo IA, fuori dalla gara per la vittoria.
    const diContorno = p => !!p && /Etiopia|Mali/.test(p.name);
    // SINGLE PLAYER (regola dell'utente, 2027-01-02): «tutti i regni devono essere
    // agguerriti, espandersi e conquistare velocemente ma saggiamente. L'unico
    // approccio mercante che tollero è il Portogallo. Francia, Sacro Romano
    // Impero, Russia e Selgiuchidi super espansivi». Il carattere sorteggiato
    // vale ancora per scegliere fra Equilibrato e Guerrafondaio; i Chiusi e i
    // Mercanti giocano da Equilibrati. Si decide alla LETTURA, non alla partenza:
    // così vale anche per le partite già cominciate. Online non cambia niente, e
    // restano com'erano i regni di contorno e i popoli d'America.
    const SUPER = ['Regno di Francia', 'Sacro Romano Impero', "Gran Ducato di Mosca", 'Sultanato Selgiuchide'];
    const MERCANTI = ['Regno di Portogallo'];
    function inSolitaria() { return !!(R().solo && R().solo()) && !root.__simBotVecchi; }
    function isSuper(player) { return !!player && SUPER.indexOf(player.name) >= 0 && inSolitaria(); }
    function strategyKey(player) {
        const k = player && player.bot;
        if (!k || !STRATEGIES[k]) return null;
        if (!inSolitaria() || diContorno(player) || (DOC() && (DOC().of(player.name) || {}).gruppo)) return k;
        if (MERCANTI.indexOf(player.name) >= 0) return 'opportunista';
        // I super espansivi non sono Guerrafondai: la prova ha mostrato che Francia e
        // Impero si dissanguavano fra loro con le terre libere accanto. Base
        // Equilibrata, più spinta (hardProfile).
        if (SUPER.indexOf(player.name) >= 0) return 'espansione';
        return k === 'predone' ? k : 'espansione';
    }
    function strategyOf(player) {
        const k = strategyKey(player);
        return k ? STRATEGIES[k] : null;
    }
    function isBot(player) { return !!strategyOf(player); }
    function labelOf(player) {
        const s = strategyOf(player);
        return s ? s.nome : 'Umano';
    }

    // ---------- lettura della mappa ----------

    function pathOf(id) { return E().path(id); }
    function troopsAt(id) { const p = pathOf(id); return p ? E().countPiece(p, 'soldato') : 0; }
    function ownerAt(id) { const p = pathOf(id); return p ? E().owner(p) : null; }
    function unitsAt(id) { const p = pathOf(id); return p ? GA().unitsOf([p]) : null; }
    function roomAt(id) {
        const max = (typeof PIECES !== 'undefined' && PIECES.soldato && PIECES.soldato.max) || 30;
        return Math.max(0, max - troopsAt(id));
    }
    // Pronostico su un bersaglio di GA().attackTargets: truppe + mura + TERRENO
    // (§9) + VENTURA delle due parti (§5.3). Non ricalcola niente, chiama la
    // stessa formula della battaglia — così il bot non attacca in montagna
    // credendo di essere in pianura, né conta su mercenari come su sudditi.
    // `fromId` serve a sapere quanti dei partenti sono di ventura: senza, il bot
    // comprerebbe mercenari fidandosi di un pronostico che li ignora.
    // I CAVALIERI entrano nello stesso conto: quelli del difensore valgono 1,
    // i propri valgono quel che concedono le mura del bersaglio (RisikoBattle).
    function winProbMerc(A, t, mercA, cavA) {
        return RisikoBattle.winForecast(A, (t.troops || 0) + (t.fort || 0) + (t.gen || 0), t.esponente,
            mercA || 0, t.merc || 0, cavA || 0, t.cav || 0, t.fort || 0, t.terreno).p;
    }
    function winProb(A, t, fromId) {
        const voluti = knightsFor(fromId, A, t);
        return winProbMerc(A, t, fromId ? GA().mercEngagedWith(fromId, A, voluti) : 0,
            fromId ? GA().cavEngaged(fromId, A, voluti) : 0);
    }

    // FANTI E CAVALIERI (regola dell'utente): reparti distinti, e il bot sceglie
    // come un giocatore che sa le regole. Contro le MURA (Città, Capitale,
    // Fortezza) o in terreno CHIUSO il cavaliere rende meno di quel che vale a
    // casa (RisikoBattle.knightAttackValue): lì partono prima i fanti, e i
    // cavalieri solo se i fanti non bastano a fare il numero (0 = "il meno
    // possibile", troopsLeaving rialza da sé). Altrove undefined: la cavalleria
    // carica per prima, com'è giusto in campo aperto.
    function knightsFor(fromId, A, t) {
        if (!fromId || !t) return undefined;
        if (!GA().cavOf(fromId)) return undefined;
        const kv = RisikoBattle.knightAttackValue(t.fort || 0, t.terreno);
        if (!(kv < RisikoBattle.knightDefenceValue(t.terreno) || kv < 1.2)) return undefined;
        // Il numero ESATTO di cavalieri: solo quelli che servono quando i fanti non
        // bastano. Il motore prende alla lettera un ordine per reparti (orderFail):
        // chiedere 0 cavalieri con 5 fanti per un attacco da 7 viene rifiutato.
        const cav = GA().cavOf(fromId), fanti = troopsAt(fromId) - cav;
        return Math.min(cav, Math.max(0, Math.floor(A) - fanti));
    }

    // ---------- il presidio contro le razzie delle terre di nessuno ----------
    // Una neutrale di fede diversa marcia solo a 3 contro 1 (GameRules.neutralCanRaid):
    // basta quindi un pugno di uomini per chiudere quel confine, e il punto è
    // sapere QUANTI. `raidFloor` è il rovescio della regola applicato a una
    // provincia: il presidio sotto il quale una terra di nessuno confinante
    // potrebbe prendersela. Il bot lo tratta come un pavimento — ci schiera fin
    // lì e non scende mai sotto, né attaccando né spostando.
    // Senza questo conto lasciava 1 soldato sui confini neutrali e perdeva
    // province a ogni giro: non per una guerra, per distrazione.
    // Fede diversa = razzia possibile; stessa fede = quel confine è tranquillo
    // per sempre, e non vale la pena presidiarlo.
    // `salvo` = una neutrale da NON contare, perché la si sta per attaccare: se
    // l'attacco riesce quel confine non esiste più, e tenersi in casa il presidio
    // contro la provincia che si vuole prendere significherebbe non prenderla mai.
    function raidFloor(id, salvo) {
        const min = GR().MIN_GARRISON;
        const p = pathOf(id);
        if (!p || typeof Religions === 'undefined') return min;
        const mia = E().religion(p);
        return E().landNeighbors(id).reduce((need, n) => {
            if (n === salvo) return need;
            const np = pathOf(n);
            if (!np || E().owner(np)) return need;             // solo terre di nessuno
            if (GR().isPapalNeutral(n)) return need;           // le terre del Papa non razziano
            const nf = E().religion(np);
            if (!nf || Religions.sameFaith(nf, mia)) return need;
            return Math.max(need, GR().neutralSafeGarrison(E().countPiece(np, 'soldato')));
        }, min);
    }

    // ---------- L'ISTINTO DI SOPRAVVIVENZA: la difesa contro un REGNO ----------
    // `raidFloor` chiude la porta alle terre di nessuno; questo chiude la porta a
    // un VICINO in armi. Un esercito ammassato al confine è la minaccia vera: se
    // la provincia è troppo sguarnita cade al primo assalto, e se quella provincia
    // è la Capitale cade la partita (§8). Prima il bot vedeva la minaccia solo
    // come un "peso" morbido nello schieramento e spediva comunque tutti gli
    // uomini all'attacco dall'altra parte: nessun istinto di conservazione.
    //
    // `enemyThreat` è l'esercito nemico più forte che potrebbe piombare qui: il
    // MASSIMO degli SPENDIBILI (§5) dei vicini di un altro regno (le neutrali le
    // conta già raidFloor). `defenseFloor` lo traduce in un presidio: abbastanza
    // uomini perché il confine non sia preda a colpo sicuro — sul proprio terreno
    // (§9) tenerne circa i tre quarti è già una difesa seria — ma MAI oltre un
    // tetto, perché un pavimento troppo alto è l'altro modo di perdere: tutti a
    // presidiare, nessuno a conquistare. `salvo` = il nemico che si sta per
    // attaccare proprio da qui: prenderlo TOGLIE la minaccia, quindi non si conta
    // (come il `salvo` di raidFloor), se no il regno non contrattaccherebbe mai.
    const DEFEND_RATIO = 0.7;   // quanta parte dell'esercito nemico si eguaglia
    const DEFENSE_CAP = 12;     // nessuna provincia pretende più uomini di così
    const BETRAY_RELUCTANCE = 0.6;  // §Diplomazia: pedaggio fisso sullo score di un tradimento
    // DOTTRINA: quanto si sconta l'attacco a un AMICO storico (Selgiuchidi e
    // Persiani, i due regni nordici). Più caro di un tradimento: un patto si
    // rompe per un buon bottino, un'amicizia di sangue no.
    const FRIEND_DISCOUNT = 0.25;
    const FRIEND_TOLL = 0.8;
    // `max` = l'esercito ostile più forte al confine; `regni` = quanti vicini sono
    // di un regno non in pace con noi (anche se oggi hanno un uomo solo).
    function enemyThreatInfo(player, id, salvo) {
        return E().landNeighbors(id).reduce((acc, n) => {
            if (n === salvo) return acc;
            const np = pathOf(n);
            if (!np) return acc;
            const chi = E().owner(np);
            if (!chi || chi === player.name) return acc;   // libero o mio: non è un invasore
            // Un partner di non aggressione (§Diplomazia) non ti invade: il suo
            // confine è tranquillo e non chiede presidio. Vale finché il patto
            // regge — se lui tradisce, al giro dopo torna a contare.
            const altro = D() ? R().players().find(p => p.name === chi) : null;
            if (altro && D().grantsNonAggression(player, altro)) return acc;
            acc.regni++;
            acc.max = Math.max(acc.max, GR().spendableTroops(E().countPiece(np, 'soldato')));
            // Un NEMICO DI GUERRA dichiarata non si presidia col tetto ordinario
            // (regola dell'utente, 2026-12-12): è un confine che l'uno o l'altro
            // ha scelto di aprire sul serio, non una scaramuccia di frontiera.
            if (altro && warsOn() && atWarWith(player, altro)) acc.guerra = true;
            return acc;
        }, { max: 0, regni: 0, guerra: false });
    }
    function enemyThreat(player, id, salvo) { return enemyThreatInfo(player, id, salvo).max; }

    // LE PROVINCE CRUCIALI (regola dell'utente, e quel che fanno i giocatori: nella
    // partita vera nessuno lascia a 1-2 uomini un Mercato o una risorsa al confine
    // con un regno). Mercato, Città, Fortezza e risorse non si perdono per
    // distrazione: sul confine di un regno ostile tengono almeno CRUCIAL_MIN uomini
    // e pareggiano per intero l'esercito che le guarda, invece dei tre quarti.
    const CRUCIAL_MIN = 3;
    const CRUCIAL_CAP = 16;
    function isCrucial(id) {
        const u = unitsAt(id) || {};
        return !!(u.mercato || u.citta || u.capitale || u.fortezza || R().resourceKeyOf(pathOf(id)));
    }
    function defenseFloor(player, id, salvo) {
        const info = enemyThreatInfo(player, id, salvo);
        // DIFFICILE (recensione dell'utente, 2027-01-02: "come se tutti stessero
        // dormendo"): davanti a un grosso esercito ogni confine pretendeva 12-16
        // uomini, e l'intera leva finiva in presidi che non potevano attaccare.
        // Qui il presidio è un velo; gli uomini servono a colpire.
        if (isHard(player) && !diContorno(player)) {
            if (info.regni && isCrucial(id)) return Math.min(HARD.PRESIDIO_RISORSA, Math.max(CRUCIAL_MIN, Math.ceil(info.max * 0.6)));
            return info.max < 2 ? 0 : Math.min(HARD.PRESIDIO, Math.ceil(info.max * 0.5));
        }
        if (info.regni && isCrucial(id)) {
            const base = Math.max(CRUCIAL_MIN, info.max);
            return info.guerra ? base : Math.min(CRUCIAL_CAP, base);
        }
        if (info.max < 2) return 0;                        // un uomo solo non è un'invasione
        const base = Math.ceil(info.max * DEFEND_RATIO);
        return info.guerra ? base : Math.min(DEFENSE_CAP, base);
    }
    // Il pavimento COMPLESSIVO di una provincia: né una razzia né un vicino in
    // armi devono trovarla sguarnita. È l'unico numero che survey, gli attacchi e
    // gli spostamenti usano come "quanti restano comunque qui".
    function holdFloor(player, id, salvo) {
        // Banco di prova (driver/simula-reazione.js): il regno che imita il
        // giocatore spavaldo conquista e lascia un uomo solo dietro di sé.
        if (root.__simSpavaldo && root.__simSpavaldo === player.name) return GR().MIN_GARRISON;
        return Math.max(raidFloor(id, salvo), defenseFloor(player, id, salvo));
    }

    // Ritratto di una provincia del regno: quanto vale come base di partenza e
    // quanto è esposta. Tutto quello che decide il bot esce da qui.
    function survey(player) {
        return E().ownedPaths(player.name).map(path => {
            const id = path.id;
            const vicini = E().landNeighbors(id).filter(n => ownerAt(n) !== player.name);
            const minaccia = vicini.reduce((s, n) => {
                const chi = ownerAt(n);
                return s + troopsAt(n) * (chi ? 1.5 : 0.6);   // un regno vicino pesa più di una terra neutra
            }, 0);
            const debolezza = vicini.reduce((m, n) => Math.max(m, 1 / (1 + troopsAt(n))), 0);
            // Il presidio tiene conto ANCHE del vicino in armi, non solo delle
            // razzie: così le reclute vanno a rinforzare i confini minacciati e gli
            // attacchi/spostamenti non li lasciano scoperti (istinto di difesa).
            const presidio = holdFloor(player, id);
            return {
                id, path,
                truppe: troopsAt(id),
                spare: GR().spendableTroops(troopsAt(id)),
                // Quel che può DAVVERO uscire di qui: il presidio minimo (§5) non
                // basta dove una neutrale ostile aspetta il confine sguarnito.
                mobili: Math.max(0, Math.min(GR().spendableTroops(troopsAt(id)),
                    troopsAt(id) - presidio)),
                presidio,
                scoperta: Math.max(0, presidio - troopsAt(id)),
                fronte: vicini.length > 0,
                vicini, minaccia, debolezza
            };
        });
    }

    // ---------- IL PIANO DEL REGNO (Popolarità, §8) ----------
    // La cosa che ammazzava i bot non era la guerra: era restare a Popolarità 1.
    // A quel livello si perdono 2 reclute e 2 risorse a turno, cioè l'intero
    // raccolto di un regno piccolo — niente truppe, niente costruzioni, niente
    // modo di rimediare. E le due leve per uscirne (tassa più leggera, guardia
    // cittadina più alta) non costano quasi nulla: bastava chiederselo.
    //
    // `popState` è quel "chiederselo": misura i fattori veri sulla mappa
    // (Risiko.popularityFactors, gli stessi che vede il pannello del giocatore) e
    // li dà a Popularity.plan, che risponde con la combinazione più economica di
    // tassazione e guardia che raggiunge il livello voluto. Da lì escono tre
    // decisioni: quanto tassare, quanti soldati tenere in Capitale, e quanto vale
    // una conquista che toglie una nemica dal confine della Capitale.
    const FOOD_RES = ['grano', 'bestiame'];

    function popState(player, s, og) {
        const cap = R().getCapitalPathFor(player);
        if (!cap || typeof root.Popularity === 'undefined' || !R().popularityFactors) return null;

        const collegate = GA().connectedOf(player);
        const m = R().popularityFactors(player, cap, collegate);
        const units = GA().unitsOf(E().ownedPaths(player.name));

        // Quanti soldati può ARRIVARE ad avere la Capitale in questo turno: quelli
        // che ci sono, più le reclute in mano, più il massimo che un solo
        // spostamento di fine turno può portarci. Chiedere un piano da 10 soldati
        // quando se ne possono avere 7 è chiedere un piano che non si eseguirà.
        const reclute = (player.recluteDaSchierare || 0) + (GA().boundPool(player)[cap.id] || 0);
        let trasferibili = 0;
        GA().ownAdjacent(player, cap.id).forEach(id => {
            trasferibili = Math.max(trasferibili, GR().spendableTroops(troopsAt(id)));
        });
        const maxSoldiers = Math.min(m.soldiers + reclute + trasferibili,
            m.soldiers + roomAt(cap.id));

        // Un obiettivo aperto può chiedere più Popolarità/Sicurezza di quanta la
        // strategia già ne persegua (§10): il target vero è il più alto dei due.
        const target = Math.max(s.popTarget || 3, (og && og.popTarget) || 0);
        const piano = root.Popularity.plan(m, {
            target,
            maxSoldiers,
            cities: Math.max(1, units.citta + units.capitale)
        });

        // I tipi di risorsa GIÀ collegati: serve a sapere se una provincia nuova
        // porterebbe varietà (§8) o solo un doppione.
        const tipiCollegati = new Set();
        collegate.forEach(id => {
            const k = R().resourceKeyOf(pathOf(id));
            if (k) tipiCollegati.add(k);
        });

        // I confinanti della Capitale, una volta sola: `popValueOf` li interroga
        // per ogni bersaglio di ogni provincia, e sono sempre gli stessi.
        return {
            cap, m, piano, collegate, tipiCollegati,
            capNeigh: new Set(E().landNeighbors(cap.id))
        };
    }

    // Quanti soldati vuole la Capitale. Il piano lo calcola; senza piano (Capitale
    // non ancora costruita) resta il numero fisso della strategia.
    // Sotto i 5 il piano non chiederà mai di scendere — `P_guardia` conta i soldati
    // OLTRE i cinque, quindi da 5 in giù la Popolarità non guadagna nulla — ma un
    // regno con la Capitale a 1 uomo la perde al primo che passa, e con lei la
    // Popolarità, il raccolto e la partita. Il piano ottimizza il popolo; questo
    // pavimento ricorda che la Capitale va comunque difesa.
    const GUARD_FLOOR = 5;
    function guardWanted(st, s) {
        if (s && s._grazia) return s.guardiaCapitale;     // single player, grazia: vedi gracePush
        // DIFFICILE (risposta 9): prima 10 uomini fissi in Capitale, poi i confini.
        if (s && s._hard) return Math.max(s._guardia || HARD.GUARDIA, Math.min(HARD.GUARDIA, st ? st.piano.soldiers : 0));
        return Math.max(GUARD_FLOOR, st ? st.piano.soldiers : (s.guardiaCapitale || 6));
    }
    // La guardia che la Capitale vuole DAVVERO: quella che ottimizza la Popolarità
    // (guardWanted) in tempo di pace, ma ALZATA a difesa quando un regno le è
    // arrivato alle porte (holdFloor). Senza minaccia resta al livello del piano e
    // gli uomini in più escono a conquistare — non marciscono in Capitale (regola
    // dell'utente); con l'invasore al confine, invece, la si rinforza per prima.
    function capitalGuard(player, s, st, cap) {
        const c = cap || (st ? st.cap : R().getCapitalPathFor(player));
        const base = guardWanted(st, s);
        return c ? Math.max(base, holdFloor(player, c.id)) : base;
    }

    // Quanto vale, in Popolarità, mettere le mani su questa provincia. Due voci:
    // una nemica in meno al confine della Capitale (Sicurezza) e una risorsa che
    // porta varietà o cibo (Benessere). La seconda conta solo se la provincia è
    // COLLEGABILE — una risorsa scollegata non entra nel Benessere né nel raccolto
    // (§4), e prometterselo sarebbe barare col proprio pronostico.
    function popValueOf(st, provId, viaMare) {
        if (!st) return 0;
        const delta = {};
        if (st.capNeigh.has(provId)) {
            delta.enemyBorders = Math.max(0, st.m.enemyBorders - 1);
        }
        const k = R().resourceKeyOf(pathOf(provId));
        if (k && !viaMare && E().landNeighbors(provId).some(n => st.collegate.has(n))) {
            if (!st.tipiCollegati.has(k)) delta.varieta = st.m.varieta + 1;
            if (FOOD_RES.indexOf(k) >= 0) delta.foodProv = st.m.foodProv + 1;
        }
        if (!Object.keys(delta).length) return 0;
        return root.Popularity.gainIf(st.m, delta);
    }

    // ---------- LA VENDETTA (lettura del rancore) ----------
    // Il torto lo scrive la conquista (game-actions.applyBattleOutcome, unico
    // punto): `player.rancore` elenca le province PREZIOSE strappate al regno e chi
    // le ha prese, col `peso` di quanto bruciano (Capitale 3, Città/Fortezza 2,
    // risorsa 1). Qui lo si legge: quanto vale, IN PIÙ, riprendersi questa
    // provincia. Il rancore ha effetto solo finché il bersaglio ha senso — se chi
    // l'ha presa non la tiene più (l'ha persa a sua volta) la vendetta ha smarrito
    // il colpevole e tace. Quando la provincia torna nostra il rancore si spegne
    // da sé (clearGrudge in game-actions), quindi qui non serve potarlo.
    function grudgeAgainst(player, provId) {
        const lista = player && player.rancore;
        if (!Array.isArray(lista) || !lista.length) return 0;
        const chi = ownerAt(provId);
        if (!chi || chi === player.name) return 0;
        return lista.reduce((peso, g) => {
            if (g.prov !== provId) return peso;
            if (g.chi && g.chi !== chi) return peso;      // colpevole diverso: non è la stessa offesa
            return Math.max(peso, g.peso || 1);
        }, 0);
    }

    // ---------- COSA PRENDERE PRIMA: la lezione dei giocatori ----------
    // Nella partita vera tutti e dieci i regni umani, entro il turno 9, avevano
    // chiuso l'ANELLO attorno alla Capitale (4/4, 6/6, 7/7 vicini presi): è la
    // Sicurezza (§8, `P_conf = 5 − vicini non tuoi`) e quindi due terzi della
    // Popolarità. Solo dopo si allargavano verso le risorse. `popValueOf` non lo
    // vedeva: finché i vicini stranieri sono più di cinque, togliercene uno non
    // muove `P_conf` di un punto e il guadagno risultava ZERO — così il bot
    // andava a conquistare altrove e l'anello restava aperto per sempre.
    // Qui l'anello vale per quel che è: un traguardo da completare, una provincia
    // per volta, con più urgenza nei primi decenni.
    const RING_BONUS = 1.0;
    const RING_EARLY_TURNS = 15;       // anni di vita del regno in cui l'anello viene prima di tutto
    function ringBonus(player, st, t) {
        if (!st || t.viaMare || !st.capNeigh.has(t.id)) return 0;
        const eta = R().turn() - (player.nato || 1);
        return RING_BONUS * (eta < RING_EARLY_TURNS ? 1.6 : 1);
    }
    // Una provincia con una risorsa vale in sé, collegabile oggi o no: la strada
    // si posa dopo (nextRoad), ed è quel che i giocatori fanno — si prende il
    // campo di grano, poi lo si collega. Grano e pietra pesano di più (Cibo e
    // strade), un tipo che il regno non ha ancora di più ancora.
    function resourceBonus(player, st, t) {
        if (t.viaMare) return 0;
        const k = R().resourceKeyOf(pathOf(t.id));
        if (!k) return 0;
        let v = 0.5;
        if (STRATEGIC_RES.indexOf(k) >= 0) v += 0.4;
        if (st && !st.tipiCollegati.has(k)) v += 0.4;
        // Senza pietra non si posano strade e tutte le altre risorse restano
        // scollegate: la prima cava vale doppio.
        if (k === 'pietra' && st && !st.tipiCollegati.has('pietra')) v += 0.5;
        return v;
    }
    // RISPONDERE A UN'INVASIONE (regola dell'utente; nella partita vera quasi ogni
    // regno invaso ha restituito il colpo). Il registro `aggressioni` (scritto da
    // recordAggression in game-actions) dice chi ci ha attaccato e cosa ci ha
    // preso: una provincia che ci hanno strappato di recente e che tengono ancora
    // vale un premio a sé — anche se spoglia, che il rancore non registra — e chi
    // ci ha aggredito negli ultimi decenni diventa un bersaglio preferito.
    const RETAKE_TURNS = 5;
    const RETAKE_BONUS = 1.2;
    const AGGRESSOR_WEIGHT = 1.3;
    function recentAggressions(player) {
        const now = R().turn();
        return (player.aggressioni || []).filter(a => a && now - (a.turno || 0) <= RETAKE_TURNS);
    }
    function retakeBonus(player, t) {
        if (!t.owner || t.owner === 'Neutrale') return 0;
        const presa = recentAggressions(player).some(a =>
            a.esito === 'presa' && a.prov === t.id && a.chi === t.owner);
        return presa ? RETAKE_BONUS : 0;
    }
    function aggressorWeight(player, owner) {
        if (!owner || owner === 'Neutrale') return 1;
        return recentAggressions(player).some(a => a.chi === owner) ? AGGRESSOR_WEIGHT : 1;
    }
    // LA CUSTODIA (dottrina `custodia`, il Mali): un regno che non tollera che un
    // altro si prenda le SUE terre o quelle più a SUD della sua frontiera
    // settentrionale. Contro quel regno, e solo su quelle province, interviene
    // come contro un nemico dichiarato; altrove lo tratta come un vicino qualunque.
    function guardedArea(player, doc, t) {
        if (!doc || !doc.custodia || !t.owner || t.owner === 'Neutrale') return false;
        if ((doc.custodia.contro || []).indexOf(t.owner) < 0) return false;
        const c = E().provinceCenter ? E().provinceCenter(pathOf(t.id)) : null;
        if (!c) return false;
        const mie = E().ownedPaths(player.name);
        if (!mie.length) return false;
        const nord = Math.min.apply(null, mie.map(p => { const k = E().provinceCenter(p); return k ? k.y : Infinity; }));
        return c.y >= nord;
    }

    // IL LIMITE NORD (dottrina `limiteNord`, il Mali): oltre il bordo
    // settentrionale di quella provincia il regno non si espande. La geografia non
    // cambia mai, quindi il bordo si misura una volta sola per dottrina.
    const northEdgeCache = new Map();
    function beyondNorthLimit(doc, provId) {
        if (!doc || !doc.limiteNord) return false;
        let bordo = northEdgeCache.get(doc.limiteNord);
        if (bordo === undefined) {
            const ref = pathOf(doc.limiteNord);
            bordo = ref ? ref.getBBox().y : null;
            northEdgeCache.set(doc.limiteNord, bordo);
        }
        if (bordo === null) return false;
        const c = E().provinceCenter ? E().provinceCenter(pathOf(provId)) : null;
        return !!c && c.y < bordo;
    }

    // COSA PUÒ ATTACCARE QUESTO CARATTERE (s.guerra). Difendersi vale per tutti:
    // riprendersi una provincia strappata (rancore o aggressione recente) e
    // rispondere a chi ci ha invaso negli ultimi decenni è sempre permesso — è
    // il "interviene solo se invaso" del Chiuso. Le mete della dottrina e la
    // custodia sono la storia del regno e passano comunque.
    function profileAllows(player, s, doc, t) {
        const g = s.guerra || 'conviene';
        if (g === 'conviene' || g === 'sempre') return true;
        // DIFFICILE: riprendersi il proprio, cogliere una provincia sguarnita e
        // frenare un vicino che dilaga è di tutti i caratteri, anche del Chiuso
        // e del Mercante.
        if (s._hard && t.owner && t.owner !== 'Neutrale' &&
            (lostProvince(player, t.id) || troopsAt(t.id) <= HARD.SGUARNITA || isOverlord(player, t.owner))) return true;
        // SINGLE PLAYER (regola dell'utente, 2026-12-09): le simulazioni hanno
        // mostrato Chiusi e Mercanti fermi a 3-4 province per otto secoli, con la
        // mappa vuota e gli obiettivi irraggiungibili. In solitaria:
        //  - un obiettivo aperto apre SEMPRE il suo bersaglio, come una meta storica;
        //  - le terre di nessuno sono aperte a tutti i caratteri (il Mercante le
        //    preferisce comunque con una risorsa, via resourceBonus).
        // Verso gli altri REGNI il carattere resta quello di sempre. La partita
        // online non cambia (stato `solo` assente).
        // (`__simBotVecchi`: solo diagnostica, il banco _dev-sim-solo.html confronta prima/dopo.)
        if (R().solo && R().solo() && !root.__simBotVecchi) {
            if (!t.owner || t.owner === 'Neutrale') return true;
            if (objectiveTargets(player).has(t.id)) return true;
        }
        if (retakeBonus(player, t) > 0 || grudgeAgainst(player, t.id) > 0) return true;
        if (aggressorWeight(player, t.owner) > 1) return true;
        if (doc && (DOC().isMeta(doc, t.id) || guardedArea(player, doc, t))) return true;
        if (g === 'risorse') {
            const neutrale = !t.owner || t.owner === 'Neutrale';
            return neutrale && !!R().resourceKeyOf(pathOf(t.id));
        }
        return false;                                   // 'difesa': nient'altro
    }

    // SAPER FERMARSI: la memoria del turno in corso. Un assalto respinto vuol dire
    // che il pronostico era troppo ottimista o il nemico più tenace del previsto:
    // non si ributtano gli uomini contro la stessa provincia nello stesso turno, e
    // contro quel regno si attacca solo con un margine in più. Una conquista,
    // invece, è la spinta a continuare — il giro d'attacchi va avanti da sé.
    const REPELLED_MARGIN = 0.12;
    // `prese` (province conquistate in questo turno), `fermo` (dopo una grossa
    // sconfitta) e `azzardo` servono solo al livello Difficile (hardTarget).
    function freshTurnMemo() {
        return { respintiProv: new Set(), respintiRegno: new Map(), prese: new Set(), fermo: false, azzardo: false };
    }
    let turnMemo = freshTurnMemo();
    function resetTurnMemo() { turnMemo = freshTurnMemo(); }
    function noteAttack(esito) {
        if (!esito || !esito.battle || esito.intermedio) return;
        if (esito.conquistata) { if (esito.toId) turnMemo.prese.add(esito.toId); return; }
        // DIFFICILE (risposta 4): nei primi due cicli, dopo una sconfitta che è
        // costata almeno HARD.SCONFITTA uomini non si attacca più nel turno.
        if (R().turn() <= HARD.INIZIO && (esito.perditeAttaccante || 0) >= HARD.SCONFITTA) turnMemo.fermo = true;
        if (esito.toId) turnMemo.respintiProv.add(esito.toId);
        const chi = esito.difensore || 'Neutrale';
        turnMemo.respintiRegno.set(chi, (turnMemo.respintiRegno.get(chi) || 0) + 1);
    }

    // ---------- OBIETTIVI DI PRESTIGIO (§10): i bot li perseguono DAVVERO ----------
    // js/objectives.js porta, su ogni obiettivo del ciclo, un `hint`: la STESSA
    // richiesta del `check` spezzata in dati che un bot può confrontare con la
    // mappa (vocabolario in testa a quel file), non una seconda regola. Il
    // `hint` arriva ORA sulla valutazione stessa (Risiko.objectivesFor), che lo
    // ricostruisce dal template e dalla soglia dell'assegnazione: non c'è più un
    // catalogo da ripescare per NOME di regno, perché gli obiettivi sono
    // generati per capitolo. Si scartano i già completati e quel che resta
    // diventa spinte concrete:
    // bersagli d'attacco da preferire, province da presidiare a una soglia,
    // monete e scorte da non spendere sotto un tetto, un sito di costruzione
    // preciso. Senza questo un bot gioca bene ma alla cieca — mai il bersaglio
    // che il foglio degli obiettivi chiede — ed è esattamente la domanda a cui
    // una partita di prova deve rispondere: sono obiettivi fattibili?
    function objectiveGoals(player) {
        if (typeof root.Objectives === 'undefined' || !R().objectivesFor) return [];
        const ev = R().objectivesFor(player);
        if (!ev || !ev.items) return [];
        return ev.items
            .filter(it => it.hint && !it.completato)
            .map(it => ({ id: it.id, punti: it.punti, hints: Array.isArray(it.hint) ? it.hint : [it.hint] }));
    }

    // Le province che gli obiettivi aperti del regno chiedono di prendere (una
    // provincia, un elenco, una regione). Memo per regno e turno: profileAllows
    // gira su ogni vicino di ogni provincia, e la valutazione degli obiettivi costa.
    const objTargetMemo = new Map();
    function objectiveTargets(player) {
        const turn = R().turn ? R().turn() : 0;
        const m = objTargetMemo.get(player.name);
        if (m && m.turn === turn) return m.ids;
        const ids = new Set();
        try {
            objectiveGoals(player).forEach(g => g.hints.forEach(h => {
                if (!h) return;
                if (h.province) ids.add(h.province);
                if (h.provinces) h.provinces.forEach(id => ids.add(id));
                if (h.region && h.region.forEach) h.region.forEach(id => ids.add(id));
            }));
        } catch (e) { /* senza obiettivi: nessun bersaglio in più */ }
        objTargetMemo.set(player.name, { turn, ids });
        return ids;
    }

    // Quante monete NON toccare perché un obiettivo aperto chiede un tesoro. Solo
    // negli ultimi turni del ciclo si fa sul serio (`left <= 3`): prima le monete
    // servono a costruire, un tesoro messo via troppo presto è un regno fermo.
    function objectiveGoldFloor(goals) {
        let floor = 0;
        goals.forEach(g => g.hints.forEach(h => { if (h.gold) floor = Math.max(floor, h.gold); }));
        if (!floor) return 0;
        const turn = R().turn ? R().turn() : 1;
        const left = 10 - ((Math.max(1, turn) - 1) % 10);
        return left > 3 ? Math.round(floor * 0.4) : floor;
    }

    // Scorte minime da non svendere perché un obiettivo aperto le vuole in
    // magazzino. `resourceNeed` le tratta come un bisogno vero: il Mercato non
    // le vende (bassa `avanza()`) e la banca le compra.
    function objectiveStockFloor(goals) {
        const floor = {};
        goals.forEach(g => g.hints.forEach(h => {
            if (h.stock && typeof h.min === 'number') floor[h.stock] = Math.max(floor[h.stock] || 0, h.min);
        }));
        return floor;
    }

    // Il livello di Popolarità/Sicurezza/Benessere che un obiettivo chiede, se
    // più alto di quello che la strategia già persegue (popState). Le due
    // componenti non hanno un piano a sé: alzare il target di Popolarità totale
    // spinge le leve che le fanno salire (tassa e guardia per la Sicurezza,
    // strade e risorse collegate per il Benessere — che `roadWorth` e
    // `popValueOf` già inseguono), quindi è l'approssimazione giusta.
    function objectivePopTarget(goals) {
        let target = 0;
        goals.forEach(g => g.hints.forEach(h => {
            if (typeof h.popularity === 'number') target = Math.max(target, h.popularity);
            if (typeof h.security === 'number') target = Math.max(target, h.security);
            if (typeof h.welfare === 'number') target = Math.max(target, h.welfare);
        }));
        return Math.min(5, target);
    }

    // Qualunque obiettivo "province ≥ N" rende utile una terra in più anche
    // fuori da una regione precisa: un piccolo premio piatto su OGNI bersaglio,
    // proporzionale ai punti in palio.
    function objectiveProvCountBonus(goals) {
        let bonus = 0;
        goals.forEach(g => g.hints.forEach(h => { if (h.provCount) bonus = Math.max(bonus, g.punti * 0.06); }));
        return bonus;
    }

    // Quanto vale, in punteggio d'attacco, prendere QUESTA provincia per gli
    // obiettivi ancora aperti: la somma dei pesi di ogni regione/provincia che la
    // riguarda (i punti dell'obiettivo, 5/3/2, contano più del generico
    // `provCount`, che vale per qualunque terra e quindi pesa poco a bersaglio
    // singolo).
    function objectiveAttackWeight(og, provId) {
        if (!og) return 0;
        let peso = og.provCountBonus || 0;
        og.goals.forEach(g => g.hints.forEach(h => {
            if (h.region && h.region.has(provId)) peso += g.punti * 0.5;
            if (h.province === provId) peso += g.punti * 0.7;
            if (h.provinces && h.provinces.indexOf(provId) >= 0) peso += g.punti * 0.6;
        }));
        return peso;
    }

    // A quale provincia (già mia) un obiettivo chiede una soglia di soldati:
    // radunare un'oste per il Papa, tenere un avamposto, difendere Tyrol. Il
    // MASSIMO fra tutti gli obiettivi che la riguardano, così due richieste sulla
    // stessa provincia non si sommano. `garrisonAny` (una costa qualunque del
    // set, non tutte) sceglie quella già mia più avanti verso la soglia.
    function objectiveGarrisonNeeds(player, goals) {
        const need = new Map();
        const mine = id => ownerAt(id) === player.name;
        goals.forEach(g => g.hints.forEach(h => {
            if (h.province && typeof h.min === 'number' && h.min > 0 && mine(h.province)) {
                need.set(h.province, Math.max(need.get(h.province) || 0, h.min));
            }
            if (h.provinces && typeof h.min === 'number' && h.min > 0) {
                h.provinces.filter(mine).forEach(id => need.set(id, Math.max(need.get(id) || 0, h.min)));
            }
            if (h.garrisonAny && h.region) {
                let best = null;
                h.region.forEach(id => {
                    if (!mine(id)) return;
                    if (!best || troopsAt(id) > troopsAt(best)) best = id;
                });
                if (best) need.set(best, Math.max(need.get(best) || 0, h.garrisonAny));
            }
            if (h.shipGarrison) {
                let best = null;
                E().ownedPaths(player.name).forEach(p => {
                    if (!E().ships(p).length) return;
                    if (!best || troopsAt(p.id) > troopsAt(best)) best = p.id;
                });
                if (best) need.set(best, Math.max(need.get(best) || 0, h.shipGarrison));
            }
            if (h.city && typeof h.min === 'number' && h.min > 0) {
                // Un `at` esplicito (es. Kiev) vale solo finché non è mio: se non
                // lo possiedo ancora non c'è niente da presidiare lì, e ricadere
                // su una Città qualunque garrigerebbe il posto sbagliato.
                const at = h.at ? (mine(h.at) ? h.at : null)
                    : (E().ownedPaths(player.name).find(p => (unitsAt(p.id) || {}).citta) || {}).id;
                if (at) need.set(at, Math.max(need.get(at) || 0, h.min));
            }
        }));
        return need;
    }

    // La provincia dove un obiettivo vuole la Città PROPRIO lì (es. Kiev per la
    // Rus'), se ne ha una in sospeso. `siteFor` la usa come sito forzato: se è
    // fra i siti papabili (mia, libera, si può pagare) la sceglie, altrimenti
    // ricade sul punteggio generico.
    function objectiveCityAt(goals) {
        let at = null;
        goals.forEach(g => g.hints.forEach(h => { if (h.city && h.at) at = h.at; }));
        return at;
    }

    // Tutto quel che serve al resto del turno, calcolato una volta sola: gli
    // obiettivi aperti cambiano poco durante un turno di un bot, quindi non c'è
    // bisogno di rileggerli a ogni azione (come invece `st`, che una conquista
    // può cambiare da un momento all'altro).
    function objectiveState(player) {
        const goals = objectiveGoals(player);
        if (!goals.length) return null;
        return {
            goals,
            provCountBonus: objectiveProvCountBonus(goals),
            garrisonNeeds: objectiveGarrisonNeeds(player, goals),
            goldFloor: objectiveGoldFloor(goals),
            stockFloor: objectiveStockFloor(goals),
            popTarget: objectivePopTarget(goals),
            cityAt: objectiveCityAt(goals)
        };
    }

    // ---------- FASE 1 · schieramento ----------

    // Ripartisce N reclute fra le province secondo i pesi, col metodo dei resti
    // maggiori: nessuna recluta si perde per arrotondamento.
    function share(n, entries) {
        const tot = entries.reduce((s, e) => s + e.peso, 0);
        if (!tot || !n) return [];
        const quota = entries.map(e => ({ id: e.id, esatto: n * e.peso / tot }));
        const out = quota.map(q => ({ id: q.id, n: Math.floor(q.esatto) }));
        let resto = n - out.reduce((s, o) => s + o.n, 0);
        quota.map((q, i) => ({ i, f: q.esatto - Math.floor(q.esatto) }))
            .sort((a, b) => b.f - a.f)
            .forEach(x => { if (resto > 0) { out[x.i].n++; resto--; } });
        return out.filter(o => o.n > 0);
    }

    // Da quale provincia di confine conviene preparare il prossimo attacco: quella
    // che guarda il bersaglio di terra che vale di più per quanto costa prenderlo.
    // Il valore è lo stesso di bestAttack (anello, risorse, riconquista, rancore,
    // obiettivi, dottrina), il costo sono i difensori. Rispetta le stesse porte
    // chiuse: patti senza consenso, terre vietate, amici di dottrina, `soloMete`.
    function spearhead(player, s, st, og, base) {
        const doc = doctrineOf(player);
        if (doc && DOC().onlySea(doc)) return null;
        let best = null;
        base.forEach(p => {
            p.vicini.forEach(n => {
                const chi = ownerAt(n);
                const t = { id: n, owner: chi || 'Neutrale', viaMare: false };
                if (chi) {
                    const altro = R().players().find(x => x.name === chi);
                    if (altro && D() && D().grantsNonAggression(player, altro)) return;
                }
                if (doc) {
                    if (DOC().forbids(doc, n)) return;
                    if (beyondNorthLimit(doc, n)) return;
                    if (DOC().keepsPeaceWith(doc, t.owner, n)) return;
                    if (DOC().onlyGoals(doc) && !DOC().isMeta(doc, n) && !grudgeAgainst(player, n)) return;
                    if (DOC().isFriend(doc, t.owner) && !DOC().isMeta(doc, n)) return;
                }
                if (!profileAllows(player, s, doc, t)) return;
                const premio = 1 + ringBonus(player, st, t) + resourceBonus(player, st, t)
                    + (s._hard ? lostProvince(player, n) * 2 : 0)
                    + retakeBonus(player, t) + grudgeAgainst(player, n) * 1.5
                    + objectiveAttackWeight(og, n) + (doc ? DOC().metaWeight(doc, n) : 0);
                const peso = (chi ? s.pesoGiocatori : s.pesoNeutrali)
                    * (doc ? DOC().enemyWeight(doc, t.owner) : 1) * aggressorWeight(player, t.owner)
                    * (guardedArea(player, doc, t) ? (doc.custodia.peso || 1.8) : 1);
                const val = premio * peso / (1 + troopsAt(n));
                if (!best || val > best.val) best = { id: p.id, val };
            });
        });
        return best;
    }

    function deployPlan(player, s, st, og) {
        let pool = player.recluteDaSchierare || 0;
        if (!pool) return [];
        const prov = survey(player);
        if (!prov.length) return [];

        const piano = [];

        // DIFFICILE — LA RICONQUISTA prima di tutto: gli uomini vanno accanto
        // alla provincia perduta, finché bastano a riprenderla.
        if (s._hard) {
            const r = retakeFront(player, s, pool);
            const n = r ? Math.min(r.n, pool, roomAt(r.id)) : 0;
            if (n > 0) { piano.push({ id: r.id, n }); pool -= n; }
        }
        if (!pool) return piano;

        // PRIMA DI TUTTO: la guardia della Capitale. La Popolarità (§8) conta i
        // soldati OLTRE i cinque presenti nella Capitale, e ogni livello perso
        // costa reclute e risorse a ogni turno: riempire la guardia vale più di
        // qualsiasi provincia in più. È la prima cosa che fa un bot.
        // Quanti ne servono lo dice il piano, non un numero fisso: la guardia
        // rende a scatti (5 soldati = 0 punti, 10 = 5, il massimo), quindi
        // parcheggiarne 7 significa spendere metà leva e 12 buttarne due.
        const cap = st ? st.cap : R().getCapitalPathFor(player);
        if (cap) {
            // Con un invasore alle porte la guardia richiesta sale (capitalGuard):
            // difendere il seggio viene prima di qualsiasi provincia in più.
            const manca = capitalGuard(player, s, st, cap) - troopsAt(cap.id);
            const n = Math.min(Math.max(0, manca), pool, roomAt(cap.id));
            if (n > 0) { piano.push({ id: cap.id, n }); pool -= n; }
        }
        if (!pool) return piano;

        // DIFFICILE: l'uomo che posa la strada verso la prima Pietra (o il Legno).
        if (s._hard && st) {
            const l = firstLink(player, st);
            if (l && troopsAt(l.a) - holdFloor(player, l.a) < 1 && roomAt(l.a) > 0) {
                const n = Math.min(pool, 1 + Math.max(0, holdFloor(player, l.a) - troopsAt(l.a)));
                piano.push({ id: l.a, n }); pool -= n;
            }
        }
        if (!pool) return piano;

        // IL SITO DEL MERCATO: costa 3 uomini pagati sulla provincia (§6), fuori
        // da Capitale e Città. Chi lo vuole presto (il Chiuso e il Mercante, dal
        // secondo turno) ma sparpaglia le reclute non trovava mai una provincia
        // che potesse pagarlo, e lo costruiva al sesto turno. Se il Mercato è
        // in programma e nessun sito può pagarlo, si riempie quello più vicino.
        // Il sito si sceglie come lo sceglierà siteFor — interno prima, poi meno
        // minacciato — e si riempie fino a pagare il costo OLTRE il presidio.
        if (cap && wantsBuild(player, 'mercato', st, s) && !siteFor(player, 'mercato', s, og)) {
            const serve = (GR().COSTS.mercato || {}).soldati || 3;
            const sito = prov.filter(p => {
                const u = unitsAt(p.id) || {};
                return !(u.capitale || u.citta || u.fortezza);
            }).sort((a, b) =>
                (kingdomBorder(player, a.id) - kingdomBorder(player, b.id)) ||
                (a.minaccia - b.minaccia) || (b.mobili - a.mobili))[0];
            if (sito) {
                const n = Math.min(serve + Math.max(1, sito.presidio) - sito.truppe, pool, roomAt(sito.id));
                if (n > 0) { piano.push({ id: sito.id, n }); pool -= n; }
            }
        }
        if (!pool) return piano;

        // SUBITO DOPO: i confini che una terra di nessuno potrebbe razziare.
        // Costa pochissimo — di solito 1 o 2 uomini, perché la razzia vuole 3
        // contro 1 — e ogni recluta spesa qui vale una provincia intera: quella
        // persa a fine giro sarebbe tornata neutrale, con le sue costruzioni, e
        // andrebbe riconquistata da capo. Si comincia dalle più scoperte.
        prov.filter(p => p.scoperta > 0 && p.id !== (cap && cap.id))
            .sort((a, b) => b.scoperta - a.scoperta)
            .forEach(p => {
                if (!pool) return;
                const n = Math.min(p.scoperta, pool, roomAt(p.id));
                if (n > 0) { piano.push({ id: p.id, n }); pool -= n; }
            });
        if (!pool) return piano;

        // OBIETTIVI (§10): province che un obiettivo aperto vuole vedere a una
        // soglia precisa di soldati (un'oste da radunare per il Papa, un
        // avamposto da tenere). Vale una provincia intera anche qui, e spesso è
        // la parte più facile del foglio: bastano reclute, non conquiste.
        if (og && og.garrisonNeeds && og.garrisonNeeds.size) {
            Array.from(og.garrisonNeeds.entries())
                .sort((a, b) => b[1] - a[1])
                .forEach(([id, min]) => {
                    if (!pool) return;
                    const manca = min - troopsAt(id);
                    const n = Math.min(Math.max(0, manca), pool, roomAt(id));
                    if (n > 0) { piano.push({ id, n }); pool -= n; }
                });
        }
        if (!pool) return piano;

        // IL FRONTE DI GUERRA (regola dell'utente, 2026-12-12): una guerra
        // dichiarata non deve spegnersi da sola solo perché il primo pronostico
        // non passa. Prima della punta di lancia generica, chi ha un nemico di
        // guerra al confine rinforza quella provincia finché l'attacco diventa
        // possibile — invece di restare fermo per il resto della partita.
        if (pool) {
            const fronte = warFrontBoost(player, s, og, pool);
            if (fronte) {
                const n = Math.min(fronte.serve, pool, roomAt(fronte.id));
                if (n > 0) { piano.push({ id: fronte.id, n }); pool -= n; }
            }
        }
        if (!pool) return piano;

        // La Capitale ha già avuto la sua guardia qui sopra: oltre quella, una
        // recluta in più lì dentro non alza la Popolarità e non va a combattere.
        // Nella partita vera i giocatori la tengono attorno a 10; i bot la
        // gonfiavano fino a 15-30 uomini fermi mentre i confini restavano a 1.
        const capPiena = cap && troopsAt(cap.id) >= capitalGuard(player, s, st, cap);
        const fuoriCap = prov.filter(p => !(capPiena && p.id === cap.id));
        const fronte = fuoriCap.filter(p => p.fronte);
        const base = fronte.length ? fronte : (fuoriCap.length ? fuoriCap : prov);

        // LA PUNTA DI LANCIA (la lezione dei giocatori). Un regno che spalma le
        // reclute su ogni provincia non ha mai abbastanza uomini in un punto solo
        // per attaccare: nelle simulazioni l'Inghilterra-bot è rimasta a 4
        // province dal turno 2 al 12 con l'esercito che passava da 13 a 25 uomini.
        // I giocatori ammassano su UNA provincia di partenza e avanzano. Quale lo
        // dice il bersaglio che conviene (spearhead): l'anello della Capitale, le
        // risorse, la riconquista — non il vicino più debole e basta. Chi ha il
        // carattere da "punta" ci mette due terzi delle reclute, gli altri metà.
        if (fronte.length) {
            const lancia = spearhead(player, s, st, og, base);
            if (lancia) {
                const quota = s.dispiegamento === 'punta' ? 0.66 : 0.5;
                const grosso = Math.min(Math.max(1, Math.round(pool * quota)), roomAt(lancia.id));
                if (grosso > 0) { piano.push({ id: lancia.id, n: grosso }); pool -= grosso; }
                const altri = base.filter(p => p.id !== lancia.id);
                if (pool > 0) {
                    share(pool, (altri.length ? altri : base).map(p => ({ id: p.id, peso: 1 + p.minaccia * 0.5 })))
                        .forEach(x => piano.push(x));
                }
                return piano.filter(x => x.n > 0);
            }
        }

        // "minaccia": tutto dove il nemico preme di più. "fronte": distribuito.
        const pesi = base.map(p => ({
            id: p.id,
            peso: s.dispiegamento === 'minaccia' ? 1 + p.minaccia * 2 : 1 + p.minaccia * 0.5
        }));
        share(pool, pesi).forEach(x => piano.push(x));
        return piano.filter(x => x.n > 0);
    }

    // ---------- FASE 2 · costruzioni ----------

    // Prima strada utile: collega una provincia SCOLLEGATA a una già collegata
    // alla Capitale (§4). È la costruzione che sblocca la raccolta, quindi viene
    // prima di tutto il resto; con `stradeGratis` non costa nulla.
    //
    // QUALE collegare per prima non è indifferente. Una provincia collegata dà
    // una risorsa a turno (§4), ma se quella risorsa è un TIPO NUOVO alza anche la
    // varietà, e se è Grano o Bestiame alza il Cibo: sono due delle quattro voci
    // del Benessere (§8), cioè un terzo della Popolarità. Prima si ordinava solo
    // per "ha una risorsa": un doppione di legno valeva quanto il primo campo di
    // grano del regno.
    function roadWorth(st, id) {
        const k = R().resourceKeyOf(pathOf(id));
        if (!k) return 0;
        let val = 1;                                  // +1 risorsa a turno, sempre
        if (k === 'pietra') val += 0.5;               // la pietra fa le strade dopo
        if (st) {
            const delta = {};
            if (!st.tipiCollegati.has(k)) delta.varieta = st.m.varieta + 1;
            if (FOOD_RES.indexOf(k) >= 0) delta.foodProv = st.m.foodProv + 1;
            if (Object.keys(delta).length) val += root.Popularity.gainIf(st.m, delta) * 12;
        }
        return val;
    }

    // Il gancio non è indifferente: la Strada costa 1 Pietra e **1 soldato pagato
    // sulla provincia di aggancio** (§6, `COSTS.strada`), e col presidio minimo
    // (§5) un aggancio con un solo uomo non può pagarlo. Prendendo il primo
    // aggancio che càpita — com'era prima — bastava che quello avesse 1 soldato
    // per far fallire la strada, e con essa TUTTE le strade del turno: i bot
    // finivano con 60 Pietra in cassa e metà regno scollegato, cioè senza raccolto
    // e senza Benessere. Quindi si guardano tutti gli agganci possibili e si tiene
    // solo chi può pagare, preferendo il più guarnito.
    // UNA STRADA SERVE SOLO SE PORTA A QUALCOSA (regola dell'utente, ed è quel che
    // fanno i giocatori: nella partita vera quasi ogni strada umana tocca una
    // risorsa, mentre i bot ne costruivano metà verso province vuote — Pietra e
    // uomini buttati, e il regno restava con un solo tipo di risorsa collegato).
    // La meta è una provincia propria SCOLLEGATA con una risorsa o una Città; la
    // strada da posare è il primo passo del percorso più corto, dentro il proprio
    // territorio, che la unisce alla rete. Una provincia vuota si collega solo
    // quando sta su quel percorso. Il valore si sconta per i passi che restano:
    // una risorsa a tre strade di distanza vale meno di una a portata.
    function nextRoad(player, st) {
        const collegate = st ? st.collegate : GA().connectedOf(player);
        if (!collegate.size) return null;
        const mie = new Set(E().ownedPaths(player.name).map(p => p.id));
        const gratis = (player.stradeGratis || 0) > 0;
        const serve = GR().COSTS.strada.soldati || 1;
        const candidate = [];
        const prime = isHard(player) ? ['pietra', 'legno'].filter(k => wantsLink(player, st, k)) : [];
        const linkBonus = id => prime.indexOf(R().resourceKeyOf(pathOf(id))) >= 0 ? 4 : 0;
        mie.forEach(meta => {
            if (collegate.has(meta)) return;
            const u = unitsAt(meta) || {};
            const valore = roadWorth(st, meta) + (u.citta ? 1.5 : 0) + (isHard(player) ? linkBonus(meta) : 0);
            if (valore <= 0) return;
            // BFS dalla meta, solo su province mie, fino a toccare la rete.
            const prima = new Map([[meta, null]]);
            const coda = [meta];
            let trovato = null;
            for (let i = 0; i < coda.length && !trovato; i++) {
                const x = coda[i];
                for (const n of E().landNeighbors(x)) {
                    if (!mie.has(n) || prima.has(n)) continue;
                    if (collegate.has(n)) {
                        // `x` è scollegata e tocca la rete: qui va la prima strada.
                        if (E().hasRoad(x, n)) continue;
                        // Il soldato della strada esce dall'aggancio: solo se resta
                        // sopra il presidio che quel confine richiede (holdFloor).
                        const paga = Math.min(GR().spendableTroops(troopsAt(n)),
                            troopsAt(n) - holdFloor(player, n));
                        if (!gratis && paga < serve) continue;
                        trovato = { a: n, b: x, paga };
                        break;
                    }
                    prima.set(n, x);
                    coda.push(n);
                }
            }
            if (!trovato) return;
            let passi = 1;
            for (let y = trovato.b; y !== meta; y = prima.get(y)) passi++;
            candidate.push({ a: trovato.a, b: trovato.b, valore: valore / passi, paga: trovato.paga });
        });
        if (!candidate.length) return null;
        candidate.sort((x, y) => (y.valore - x.valore) || (y.paga - x.paga));
        return candidate[0];
    }

    // ---------- DOVE SIEDE LA CAPITALE ----------
    // Non è una costruzione come le altre: la Capitale DECIDE due terzi della
    // Popolarità (§8). La Sicurezza si misura sui suoi confini (`P_conf = 5 − e`,
    // e = province non tue che la toccano, terre di nessuno comprese), e il
    // Benessere si misura sulla rete di strade che parte da lei (§4) — una
    // Capitale in un angolo del regno lascia metà province scollegate per sempre.
    // Sbagliare questa scelta al turno 1 costa l'intera partita, ed è il motivo
    // per cui i regni dell'IA si bloccavano: sceglievano la provincia con più
    // soldati, che è quasi sempre quella di frontiera.
    //
    // Il punteggio pesa quel che conta davvero, nell'ordine:
    //   PROTEZIONE  — `P_conf` che avrebbe se sedesse lì. Vale doppio: è la metà
    //                 della Sicurezza e l'unico fattore che non si può comprare.
    //   RISORSE     — quante ne raggiunge attraverso il PROPRIO territorio, con
    //                 uno sconto per ogni passo di distanza (ogni passo è una
    //                 strada da costruire: 1 Pietra e 1 soldato). Un tipo mai
    //                 visto e il cibo pesano di più, perché sono due delle
    //                 quattro voci del Benessere.
    //   PRESENZA    — dove ci sono già uomini, e lontano da dove il nemico preme.
    const CAPITAL_REACH = 3;        // passi di territorio proprio che si guardano

    // COME LA SCELGONO I GIOCATORI (partita vera, 10 regni su 10 studiati): quasi
    // mai SOPRA una risorsa ai margini del feudo, quasi sempre sulla provincia
    // CENTRALE che ha accanto grano o pietra — anche se quella provincia vicina è
    // ancora terra di nessuno, perché è la prima che si va a prendere (l'anello
    // della Capitale, vedi bestAttack). Prima il bot contava solo le risorse
    // raggiungibili DENTRO il proprio territorio, cioè al turno 1 quasi solo le
    // tre province di partenza, e finiva sulla provincia che aveva la risorsa
    // anche se stava in un angolo.
    const STRATEGIC_RES = ['grano', 'pietra'];   // cibo per il Benessere, pietra per le strade
    function resourceWeight(k, tipi) {
        let peso = 1;
        if (!tipi.has(k)) { peso += 1; tipi.add(k); }
        if (STRATEGIC_RES.indexOf(k) >= 0) peso += 1.2;
        else if (FOOD_RES.indexOf(k) >= 0) peso += 0.5;
        return peso;
    }
    function capitalScore(player, p) {
        const mie = new Set(E().ownedPaths(player.name).map(x => x.id));
        const vicini = E().landNeighbors(p.id);
        const stranieri = vicini.filter(n => !mie.has(n)).length;
        const pConf = Math.max(0, Math.min(5, 5 - stranieri));

        // Le risorse: la provincia stessa, poi i vicini di terra di CHIUNQUE (una
        // neutrale si conquista, quella di un regno costa una guerra e pesa meno),
        // poi quel che si raggiunge più lontano attraverso il proprio territorio.
        const tipi = new Set();
        let risorse = 0;
        const conta = (id, fattore) => {
            const k = R().resourceKeyOf(pathOf(id));
            if (k) risorse += resourceWeight(k, tipi) * fattore;
        };
        conta(p.id, 1);
        vicini.forEach(n => {
            const chi = ownerAt(n);
            conta(n, mie.has(n) ? 0.95 : (!chi ? 0.8 : 0.35));
        });
        let onda = vicini.filter(n => mie.has(n));
        const visti = new Set([p.id].concat(vicini));
        for (let dist = 2; dist <= CAPITAL_REACH && onda.length; dist++) {
            const prossima = [];
            onda.forEach(id => E().landNeighbors(id).forEach(n => {
                if (visti.has(n) || !mie.has(n)) return;
                visti.add(n);
                conta(n, 1 / dist);
                prossima.push(n);
            }));
            onda = prossima;
        }

        // CENTRALITÀ: più province proprie la toccano, più la rete di strade parte
        // dal mezzo del regno e meno confini scoperti ha il seggio.
        const centro = vicini.filter(n => mie.has(n)).length;

        // Il salto da 1 a 0 non è un punto come gli altri: a `P_conf = 0` la
        // Sicurezza dipende solo dalla guardia, cioè si dimezza per sempre. È la
        // trappola del turno 1 (§8) resa permanente da una scelta di sito, e vale
        // una penalità a sé — se no un campo di grano basta a farci sedere sopra
        // una Capitale con sei confini nemici.
        const protezione = pConf * 2 - (pConf === 0 ? 2 : 0);
        return protezione + risorse + centro * 0.8 + (p.truppe || 0) * 0.1 - (p.minaccia || 0) * 0.15;
    }

    // Dove mettere una costruzione.
    // Il costo in soldati si paga SULLA PROVINCIA (§6) e sopra il presidio minimo
    // (§5): un sito che non può pagarlo non è un sito, e sceglierlo lo stesso
    // significa rinunciare alla costruzione anche quando un'altra provincia del
    // regno l'avrebbe pagata senza problemi. È lo stesso inciampo che teneva i
    // bot senza Mercato (4 soldati) per tutta la partita.
    function siteFor(player, type, s, og) {
        const serve = (GR().COSTS[type] || {}).soldati || 0;
        const insediamento = (type === 'capitale' || type === 'citta' || type === 'fortezza');
        let prov = survey(player).filter(p => {
            const u = unitsAt(p.id);
            if (!u) return false;
            if (u.capitale || u.citta || u.fortezza) return false;   // insediamenti esclusivi
            // Mercato e insediamenti si escludono a vicenda: un insediamento non va
            // dove c'è già un Mercato, e il Mercato non va su un insediamento (già
            // escluso sopra).
            if (insediamento && u.mercato) return false;
            return true;
        });
        // Il costo in uomini si paga con quelli OLTRE il presidio della provincia
        // (`mobili`: oltre il minimo del §5 E oltre quel che il confine richiede,
        // holdFloor), non oltre il solo minimo. Bug dei Mongoli (turno 32): il
        // Mercato a Merz, 5 uomini davanti ai 7 dei Persiani, ne pagò 3 e lasciò
        // quel confine a 2.
        if (serve) {
            const paganti = prov.filter(p => p.mobili >= serve);
            if (!paganti.length) return null;
            prov = paganti;
        }
        if (!prov.length) return null;
        // OBIETTIVI (§10): la Città che un obiettivo vuole PROPRIO in una
        // provincia (es. Kiev per la Rus') si costruisce lì se è fra i siti
        // papabili; altrimenti si ricade sul punteggio generico.
        if (type === 'citta' && og && og.cityAt) {
            const forced = prov.find(p => p.id === og.cityAt);
            if (forced) return forced;
        }
        if (type === 'capitale') {
            // Il punteggio si calcola UNA volta per provincia: dentro il
            // comparatore verrebbe rifatto a ogni confronto, e ognuno costa una
            // visita del territorio.
            const pesate = prov.map(p => ({ p, punti: capitalScore(player, p) }));
            pesate.sort((a, b) => b.punti - a.punti);
            return pesate.length ? pesate[0].p : null;
        }
        if (type === 'fortezza') {
            return prov.slice().sort((a, b) => b.minaccia - a.minaccia)[0] || null;
        }
        // Città e Mercato: nell'entroterra collegato, dove non verranno presi il
        // turno dopo. (Il Mercato deve stare in una provincia del regno e basta,
        // ma metterlo in prima linea è un modo per regalarlo al vicino.)
        // Prima le province che non toccano nessun regno (interne o solo verso
        // terre di nessuno), poi la minaccia più bassa.
        const rete = GA().connectedOf(player);
        const buone = prov.filter(p => rete.has(p.id));
        const pool = buone.length ? buone : prov;
        // Un Mercato su una ROTTA NAVALE rende di più: a pari sicurezza vince.
        const rotta = id => (type === 'mercato' && GA().navalOn && GA().navalOn() && root.NavalRoutes.routesAt(id).length) ? 0 : 1;
        return pool.slice().sort((a, b) =>
            (kingdomBorder(player, a.id) - kingdomBorder(player, b.id)) || (rotta(a.id) - rotta(b.id)) || (a.minaccia - b.minaccia))[0] || null;
    }
    // 1 se la provincia confina con un regno (non in pace con noi), 0 se no.
    function kingdomBorder(player, id) {
        return enemyThreatInfo(player, id).regni > 0 ? 1 : 0;
    }

    function canBuild(player, type, provId) {
        const cost = GR().COSTS[type];
        if (!cost) return false;
        return GR().canAfford(player, cost, GR().spendableTroops(troopsAt(provId))).ok;
    }

    // ---------- FASE 2 · NAVI: rompere l'assedio del mare (§9.2) ----------
    // Un regno costiero che ha finito le province a portata di TERRA non deve
    // fermarsi: costruisce una Nave e sbarca sul continente. È il caso
    // dell'Inghilterra oltre la Manica e dei Mori oltre Gibilterra — senza
    // scafo restavano bloccati sull'isola/in Africa perché `attackTargets`
    // mostra un bersaglio di mare SOLO se una nave è già ancorata lì (§9.2), e
    // quindi `bestAttack` finiva a vuoto e il turno moriva. La macchina d'assalto
    // sa già sbarcare: l'unico pezzo che mancava era COSTRUIRE la nave.
    // Si punta sulla Nave (barca), non sul Veliero: costa pochissimo — 1 Legno e
    // 3 soldati — e con portata 12 attraversa gli stretti; il Veliero (4000
    // monete) è per gli oceani, non per l'espansione ordinaria.
    const BOAT = 'barca';

    // Le coste nemiche/neutrali che uno scafo con questa portata raggiunge da
    // `id` e che la TERRAFERMA non tocca: è questo che rende utile una nave.
    // Vuoto = qui una nave non aprirebbe niente.
    function seaPreyFrom(player, id, range) {
        const r = range || E().shipRange(BOAT);
        if (!(r > 0)) return [];
        const terra = new Set(E().landNeighbors(id));   // già raggiungibili a piedi
        const out = [];
        E().seaReach(id, r).forEach(tid => {
            if (terra.has(tid)) return;
            const tp = pathOf(tid);
            if (tp && E().owner(tp) !== player.name) out.push(tid);
        });
        return out;
    }

    // Il regno ha GIÀ uno scafo pronto a colpire una preda oltremare? Se sì non se
    // ne costruisce un altro: prima si usa quello che c'è (bestAttack lo farà da
    // sé), poi semmai se ne arma un secondo.
    function hasReadyShip(player) {
        return E().ownedPaths(player.name).some(pp => {
            const hulls = GA().hullsOf ? GA().hullsOf(pp) : E().ships(pp);
            if (!hulls.length) return false;
            return hulls.some(h => seaPreyFrom(player, pp.id, E().shipRange(h.tipo)).length > 0);
        });
    }

    // Dove (e se) costruire una Nave. La provincia costiera che può pagarla (Legno
    // + 3 soldati sopra il presidio §5) e da cui si raggiungono più prede
    // oltremare, con abbastanza uomini da riempire poi lo scafo per lo sbarco.
    function shipPlan(player, s, st) {
        if (((player.scorte || {}).legno || 0) < ((GR().COSTS[BOAT] || {}).legno || 1)) return null;
        if (hasReadyShip(player) && !needsShip(player)) return null; // usa prima quella che hai
        const serve = (GR().COSTS[BOAT] || {}).soldati || 3;
        // MARINAI: la nave si arma anche senza prede oltremare, meglio se dalla
        // costa che raggiunge uno straniero.
        if (needsShip(player)) {
            const molo = survey(player).filter(p => !E().ships(p.path).length &&
                E().canPlacePiece(p.path, BOAT).ok && p.spare >= serve)
                .sort((a, b) => (reachesStranger(player, b.id) - reachesStranger(player, a.id)) || b.spare - a.spare)[0];
            if (molo) return { id: molo.id, punti: 1 };
        }
        let best = null;
        survey(player).forEach(p => {
            if (E().ships(p.path).length) return;            // già una nave qui
            if (!E().canPlacePiece(p.path, BOAT).ok) return; // non è costiera
            if (p.spare < serve) return;                     // non può armarla
            // Solo le prede che il CARATTERE permette: per il Mercante le coste
            // libere con una risorsa, per il Chiuso nulla salvo riprendersi il suo.
            const doc = doctrineOf(player);
            const prede = seaPreyFrom(player, p.id).filter(id =>
                !beyondNorthLimit(doc, id) &&
                profileAllows(player, s, doc, { id, owner: ownerAt(id) || 'Neutrale', viaMare: true }));
            if (!prede.length) return;
            // Uomini che resterebbero da imbarcare dopo aver pagato la ciurma e
            // lasciato il presidio: se nessuno può sbarcare, la nave è inutile ora.
            const sbarco = p.truppe - serve - p.presidio;
            if (sbarco < 1) return;
            const punti = prede.length + sbarco * 0.1;
            if (!best || punti > best.punti) best = { id: p.id, punti };
        });
        return best;
    }

    // ---------- I POPOLI MARINAI (dottrina `marinai`, js/doctrines.js) ----------
    // Regola dell'utente: armano navi appena possono, per entrare in contatto
    // con gli stranieri e tramare contro i rivali.
    // Da `id` un'ambasceria arriverebbe a uno straniero non ancora conosciuto?
    function reachesStranger(player, id) {
        const r = (doctrineOf(player) || {}).raggioAmbasceria || 0;
        return Array.from(E().seaReach(id, r) || []).some(x => {
            const p = playerByName(ownerAt(x));
            return p && p.id !== player.id && straniero(p) && !inContatto(player, p);
        });
    }
    // Serve una Nave: la prima, o una che da un'altra costa raggiunga lo straniero.
    function needsShip(player) {
        if (!(doctrineOf(player) || {}).marinai) return false;
        const mie = E().ownedPaths(player.name);
        const navi = mie.filter(p => E().ships(p).length);
        if (!navi.length) return true;
        return !navi.some(p => reachesStranger(player, p.id)) &&
            mie.some(p => !E().ships(p).length && reachesStranger(player, p.id));
    }
    const straniero = p => !(DOC() && (DOC().of(p.name) || {}).gruppo);
    const inContatto = (a, b) => !!(GA().alreadyInContact && GA().alreadyInContact(a, b));
    // Un'ambasceria per turno a chi la nave raggiunge: prima gli stranieri.
    function embassyTarget(player) {
        if (!(doctrineOf(player) || {}).marinai || !GA().seaContactTargets || GA().seaContactUsed(player)) return null;
        const mete = GA().seaContactTargets(player);
        return mete.find(t => { const p = playerById(t.id); return p && straniero(p); }) || mete[0] || null;
    }

    // LE VOCI davanti agli stranieri: al più UNA per turno del popolo. Partono da
    // qui (non dalla plancia) così escono anche quando i bot li muove l'editor.
    // ============================================================
    // IL BOT PARLA PER PRIMO — e solo nel SUO turno (regola dell'utente,
    // 2026-12-31)
    //
    // Un regno dell'IA ogni tanto apre lui la conversazione privata con un
    // umano: un torto fresco, un aiuto chiesto, uno scambio che gli conviene, un
    // patto, un saluto di primo contatto. Il motivo lo sceglie il MOTORE
    // (reachOutReason, sotto) sullo stato vero; l'IA ci mette solo le parole
    // (js/ai-chat.js), e se promette qualcosa l'azione è già in coda.
    //
    // Sta QUI e non nella plancia perché la plancia (player-board.js) la carica
    // solo play.html: online i bot li muove il motore headless su index.html, e
    // un'iniziativa scritta là non sarebbe mai partita. Dentro turnScript, poi,
    // "nel suo turno" è garantito dalla costruzione: gira quando tocca a lui.
    //
    // Freni: un regno riapre bocca non prima di 3 turni (`ultimaIniziativa`, sul
    // record, così vale anche fra una corsa e l'altra del motore), uno solo per
    // giro in una stessa sessione, e ogni motivo ha il suo dado.
    // ============================================================
    const INIZIATIVA_PAUSA = 3;
    let iniziativaGiro = -1;

    // Gli attacchi che `chi` ci ha fatto negli ultimi `entro` turni.
    function torriRecenti(player, chi, entro) {
        const oggi = R().turn();
        return (player.aggressioni || []).filter(a => a && a.chi === chi.name && oggi - (a.turno || 0) <= entro);
    }
    function confinaCon(a, b) {
        try {
            return E().ownedPaths(a.name).some(pt => E().landNeighbors(pt.id)
                .some(n => E().owner(E().path(n)) === b.name));
        } catch (e) { return false; }
    }
    function nomeProv(id) {
        try { const p = E().path(id); return p ? R().provinceLabel(p) : id; } catch (e) { return id; }
    }
    function annoDel(turno) { return 1000 + (Math.max(1, turno || 1) - 1) * 10; }

    // Gli intenti degli ultimi messaggi spontanei: due di fila uguali no.
    let ultimiIntenti = [];
    const unaDi = a => a[Math.floor(Math.random() * a.length)];
    // Un torto subito non aspetta il suo turno di parola: passa davanti alla
    // regola «uno per giro» (recensione dell'utente, 2027-01-02: presa la Capitale
    // di Francia, la Francia è rimasta muta).
    const URGENTI = ['iniziativa_capitale', 'iniziativa_torto', 'iniziativa_ripresa'];
    // Da dove attacca il discorso: cambia a ogni messaggio, così due lettere
    // sullo stesso fatto non cominciano uguali.
    const TAGLI = ['comincia dal fatto, senza saluti né appellativi', 'comincia con una domanda diretta',
        'comincia dal luogo e da chi ci vive', 'una sola frase, secca', 'comincia da ciò che si dice a corte o fra la tua gente',
        'comincia da ciò che farai o non farai tu', 'tono trattenuto: di\' meno di quello che pensi'];

    // Cosa deve FARE il messaggio, per l'IA: un atteggiamento, mai una frase (le
    // ricopiava alla lettera). Se ne estrae uno a caso. Le frasi di `testo` sono
    // il ripiego quando l'IA non risponde.
    const CONSEGNE = {
        iniziativa_capitale: [
            'Ha la tua Capitale. Minaccialo apertamente: verrai a prendertela con le armi.',
            'Ha la tua Capitale. Sfidalo: chiedigli quanti uomini è disposto a perdere per tenerla.',
            'Ha la tua Capitale. Sei gelido: poche parole, nessun insulto, si capisce che la guerra continua.',
            'Ha la tua Capitale. Racconta che cosa è successo in città il giorno della caduta e che cosa giura adesso la corte.'],
        iniziativa_torto: [
            'Minaccia precisa: quella provincia te la riprendi.',
            'Sarcasmo sulla sua impresa: che bravura, prendersela con quella provincia.',
            'Sfida: gli uomini che ha lasciato là non basteranno.',
            'Accusa diretta: pretendi che spieghi perché ha attaccato proprio te.',
            'Avvertimento calmo: quella terra gli costerà più di quanto rende.',
            'Riferisci che cosa si dice di lui fra la gente di quella provincia.'],
        iniziativa_ripresa: [
            'Hai appena preso la provincia: annunciaglielo da vincitore, con gusto.',
            'Hai appena preso la provincia: diglielo senza enfasi, come una cosa ovvia.',
            'Hai appena preso la provincia: consigliagli di non riprovarci.'],
        iniziativa_timore: [
            'Ha fatto cadere la Capitale di un altro regno vicino a te: chiedigli se il prossimo sei tu.',
            'Ha fatto cadere la Capitale di un altro regno vicino a te: avvertilo che da te troverà le mura piene.'],
        iniziativa_confine: [
            'Ha quasi svuotato una provincia al tuo confine: faglielo notare con malizia.',
            'Ha quasi svuotato una provincia al tuo confine: chiedigli se è distrazione o invito.'],
        iniziativa_potenza: [
            'È molto più grande di te e confina con te: chiedigli dove intende fermarsi.',
            'È molto più grande di te e confina con te: digli che i grandi regni cadono dai confini.'],
        iniziativa_aiuto: [
            'Un altro regno ti ha attaccato: raccontaglielo e chiedi da che parte sta.',
            'Un altro regno ti ha attaccato: mettilo in guardia, e chiedigli che ne pensa.'],
        iniziativa_scambio: ['Proponi lo scambio scritto nei fatti, da mercante a mercante. La proposta è in arrivo.',
            'Spiega che cosa ti manca e che cosa dai in cambio, in una riga. La proposta è in arrivo.'],
        iniziativa_patto: ['Proponi un patto di non belligeranza: conviene a tutti e due. L\'araldo è in arrivo.',
            'Proponi di non farvi la guerra, senza troppi giri. L\'araldo è in arrivo.'],
        iniziativa_saluto: ['Primo contatto: di\' chi sei e che cosa pensi di questo nuovo vicino.',
            'Primo contatto: fagli una domanda sul suo regno.']
    };

    // Il MOTIVO per cui questo regno scriverebbe a questo umano, adesso: intento,
    // sostanza da dire, promesse davvero mantenibili, fatti veri, peso del dado.
    function reachOutReason(player, umano) {
        const oggi = R().turn(), D = root.Diplomacy, nome = umano.name;
        const T = (intento, testo, promesse, fatti, peso) => ({ intento, testo, promesse: promesse || [], fatti: fatti || [], peso });
        const motivi = [];
        const torti = torriRecenti(player, umano, 1);
        const nostre = lostProvinces(player).filter(x => ownerAt(x.id) === nome);
        const quando = id => { const a = (player.aggressioni || []).filter(x => x && x.chi === nome && x.prov === id && x.esito === 'presa').pop(); return a ? a.turno || 0 : 0; };
        const fresca = id => oggi - quando(id) <= 1;
        const restano = E().ownedPaths(player.name).length;
        // LA CAPITALE: il torto massimo. Subito, e poi ogni tanto finché la tiene.
        const cap = nostre.find(x => x.peso >= 3);
        if (cap) {
            const dove = nomeProv(cap.id);
            motivi.push(T('iniziativa_capitale', unaDi([
                dove + ' era la nostra Capitale. Finché ci sono i vostri uomini, fra noi non c\'è pace.',
                'Ci avete tolto ' + dove + ' e con lei la corona. Verremo a riprenderla.',
                'Godetevi ' + dove + ', finché dura. Il nostro popolo non la considera vostra.',
                'Avete preso la nostra Capitale, ' + nome + '. Non pensate che la questione sia chiusa.']), [],
                ['Nel ' + annoDel(quando(cap.id)) + ' ' + nome + ' ci ha preso ' + dove + ', che era la nostra Capitale, e la tiene ancora.',
                 'Ci restano ' + restano + ' province.'], fresca(cap.id) ? 1 : 0.6));
        }
        const altreNostre = nostre.filter(x => x.peso < 3);
        if (torti.length || altreNostre.length) {
            const t0 = torti[torti.length - 1], resp = t0 && t0.esito !== 'presa';
            const nomi = altreNostre.slice(0, 3).map(x => nomeProv(x.id)).join(', ');
            const dove = t0 ? nomeProv(t0.prov) : nomi;
            const fatti = torti.slice(-3).map(a => 'Nel ' + annoDel(a.turno) + ' ' + nome + ' ci ha attaccati a ' + nomeProv(a.prov) +
                (a.esito === 'presa' ? ' e ce l\'ha presa.' : ', ma l\'abbiamo respinto.'));
            if (nomi) fatti.push(nome + ' tiene ancora ' + nomi + ', che erano nostre.');
            motivi.push(T('iniziativa_torto', unaDi(resp ? [
                'I vostri uomini sono ancora a terra davanti a ' + dove + '. Ne mandate altri?',
                dove + ' ha retto. La prossima volta veniamo noi.',
                'Avete provato a prendere ' + dove + '. Ce ne ricorderemo.'] : [
                dove + ' non è vostra, qualunque bandiera ci abbiate messo.',
                'Chi prende ' + dove + ' si prende anche noi come nemici.',
                'Vi siete serviti da soli a ' + dove + '. Torneremo a parlarne, e non per lettera.',
                'A ' + dove + ' c\'è gente nostra sotto i vostri soldati. Non la lasciamo lì.']), [], fatti,
                torti.length ? 0.85 : 0.3));
        }
        // CI SIAMO RIPRESI IL NOSTRO (o gli abbiamo tolto del suo).
        const colpi = (umano.aggressioni || []).filter(a => a && a.chi === player.name && a.esito === 'presa' &&
            oggi - (a.turno || 0) <= 1 && ownerAt(a.prov) === player.name);
        if (colpi.length) {
            const c = colpi[colpi.length - 1], dove = nomeProv(c.prov);
            const era = (player.aggressioni || []).some(a => a && a.prov === c.prov && a.chi === nome && a.esito === 'presa');
            motivi.push(T('iniziativa_ripresa', unaDi(era ? [
                dove + ' è di nuovo nostra. Era solo questione di tempo.',
                'Le campane di ' + dove + ' suonano per noi, stanotte. Riportate a casa i vostri.'] : [
                dove + ' è caduta. Dovevate difenderla meglio.',
                'Da oggi a ' + dove + ' si risponde a noi.']), [],
                ['Nel ' + annoDel(c.turno) + (era ? ' ci siamo ripresi ' + dove + ', che ' + nome + ' ci aveva tolto.'
                    : ' abbiamo preso ' + dove + ' a ' + nome + '.')], 0.75));
        }
        // HA FATTO CADERE UNA CAPITALE ALTRUI: chi gli sta vicino se ne accorge.
        const caduto = R().players().find(p => p.id !== player.id && p.id !== umano.id && (p.rancore || [])
            .some(g => g && g.chi === nome && g.peso >= 3 && oggi - (g.turno || 0) <= 2));
        if (caduto && confinaCon(player, umano)) {
            motivi.push(T('iniziativa_timore', unaDi([
                'Dopo ' + caduto.name + ', a chi tocca?',
                'Abbiamo saputo di ' + caduto.name + '. Qui si rinforzano le mura.']), [],
                [nome + ' ha preso la Capitale di ' + caduto.name + '.', 'Confiniamo con ' + nome + '.'], 0.4));
        }
        // UN CONFINE LASCIATO VUOTO: lo si nota, e lo si dice.
        const vuote = [];
        E().ownedPaths(player.name).forEach(p => E().landNeighbors(p.id).forEach(n => {
            if (ownerAt(n) === nome && troopsAt(n) <= 2 && troopsAt(p.id) >= 5 && vuote.indexOf(n) < 0) vuote.push(n);
        }));
        const inPace = !!(D && D.grantsNonAggression && D.grantsNonAggression(player, umano));
        if (vuote.length && !inPace) {
            const dove = nomeProv(vuote[0]);
            motivi.push(T('iniziativa_confine', unaDi([
                'A ' + dove + ' vediamo pochi fuochi accesi la notte. Siete sicuri di volerla?',
                'Chi avete lasciato a guardia di ' + dove + '? Dalle nostre torri non si vede nessuno.']), [],
                [nome + ' ha lasciato a ' + dove + ' solo ' + (troopsAt(vuote[0]) === 1 ? 'un uomo' : troopsAt(vuote[0]) + ' uomini') + ', al nostro confine.'], 0.35));
        }
        // È DIVENTATO TROPPO GRANDE.
        if (isOverlord(player, nome) && confinaCon(player, umano)) {
            const sue = E().ownedPaths(nome).length;
            motivi.push(T('iniziativa_potenza', unaDi([
                'Ogni anno i vostri confini sono più vicini ai nostri. Dove pensate di fermarvi?',
                sue + ' province, e ancora non vi bastano?']), [],
                [nome + ' ha ' + sue + ' province, noi ' + restano + '.'], 0.3));
        }
        // Un terzo ci ha appena attaccati: da che parte sta il giocatore?
        const altri = (player.aggressioni || []).filter(a => a && a.chi !== nome && oggi - (a.turno || 0) <= 1);
        if (altri.length && !torti.length) {
            const x = altri[0].chi, xp = R().players().find(p => p.name === x);
            const fatti = [x + ' ci ha attaccati a ' + nomeProv(altri[0].prov) + ' in questo giro.'];
            if (xp) fatti.push(confinaCon(umano, xp) ? nome + ' confina con ' + x + '.' : nome + ' non confina con ' + x + '.');
            motivi.push(T('iniziativa_aiuto', unaDi([
                nome + ', ' + x + ' ci ha attaccati. Da che parte state?',
                'Si combatte a ' + nomeProv(altri[0].prov) + ': è opera di ' + x + '. Voi che ne pensate?',
                x + ' ci è addosso. Oggi a noi, domani a chi?']), [], fatti, 0.45));
        }
        // Uno scambio che ci conviene davvero adesso (lo stesso calcolo del turno).
        if (GA().hasMarket(player) && GA().canTradeWith(player, umano)) {
            let idea = null;
            try { idea = api.chatTradeIdea(player, umano); } catch (e) { idea = null; }
            if (idea) {
                // `chatTradeIdea` torna { offro: {tipo, n}, chiedo: {tipo, n} }:
                // i fatti dicono le merci VERE, quelle che l'araldo porterebbe.
                const merce = x => x ? (x.n + ' di ' + (x.tipo === 'monete' ? 'monete' : x.tipo)) : null;
                const da = merce(idea.chiedo), per = merce(idea.offro);
                const fatti = [];
                if (da) fatti.push('Ci serve ' + da + '.');
                if (per) fatti.push('In cambio possiamo dare ' + per + '.');
                motivi.push(T('iniziativa_scambio', (da ? unaDi(['Ci serve ' + da + '.', 'Cerchiamo ' + da + '.', 'I nostri magazzini chiedono ' + da + '.']) : 'Avremmo uno scambio da fare.') +
                    (per ? ' In cambio ' + unaDi(['possiamo darvi ', 'offriamo ', 'c\'è ']) + per + '.' : '') + ' Vi mandiamo la proposta.',
                    ['proposta_scambio'], fatti, 0.35));
            }
        }
        // Un patto che firmeremmo volentieri, con un vicino senza patti.
        if (D && D.pactsWith && !D.pactsWith(player, umano.id).length && confinaCon(player, umano) && !torti.length) {
            const st = strategyOf(player);
            if (st && wouldAcceptPact(player, st, umano, 'nonBelligeranza')) {
                motivi.push(T('iniziativa_patto', unaDi(['Abbiamo entrambi altro da fare che guardarci dal confine. Vi mandiamo un araldo: un patto di non belligeranza.',
                    nome + ', meglio vicini tranquilli che nemici stanchi. L\'araldo vi porterà un patto di non belligeranza.']),
                    ['araldo_patto'], ['Confiniamo con ' + nome + ' e non abbiamo patti con lui.'], 0.25));
            }
        }
        // Il primo contatto: un saluto di circostanza, una volta sola per regno.
        if (GA().notaVoce && GA().notaVoce(player, 'saluto:' + umano.id)) {
            motivi.push(T('iniziativa_saluto', 'Salute a voi, ' + nome + '. Ora che le nostre terre si toccano, sarà bene conoscerci.', [],
                ['Siamo appena entrati in contatto con ' + nome + '.'], 0.35));
        }
        // Le chiacchiere di circostanza, senza un fatto dietro, non si scrivono
        // più: erano quelle che suonavano tutte uguali.
        const urgente = x => URGENTI.indexOf(x.intento) >= 0 && x.peso >= 0.75;
        const nuovi = motivi.filter(x => urgente(x) || ultimiIntenti.indexOf(x.intento) < 0);
        nuovi.sort((a, b) => b.peso - a.peso);
        const m = nuovi[0];
        if (m) m.urgente = urgente(m);
        if (!m || Math.random() > m.peso) return null;
        if (m.intento === 'iniziativa_scambio') GA().queueChatRequest(player, umano.id, 'scambio');
        if (m.intento === 'iniziativa_patto') GA().queueChatRequest(player, umano.id, 'nonBelligeranza');
        return m;
    }

    // Il profilo di voce di chi ascolta, costruito SOLO su ciò che questo regno
    // ha potuto leggere: la piazza e le lettere ricevute da lui (Voce.visibili).
    // Niente `player.voce`: quello è il corpus intero del giocatore, lettere
    // private agli altri regni comprese, e un regno che non gli ha mai parlato
    // non sa come parli (regola dell'utente, 2027-01-02).
    function voceVista(player, umano) {
        const V = root.Voce, tutti = root.ChatStoria ? root.ChatStoria() : [];
        if (!V || !tutti.length) return null;
        try {
            const testi = V.visibili(tutti, umano.name, player.name).map(x => x.testo);
            return testi.length ? V.analizza(testi, R().players().map(p => p.name)) : null;
        } catch (e) { return null; }
    }

    function reachOut(player) {
        if (typeof MultiplayerSync === 'undefined' || !MultiplayerSync.sendChat) return;
        if (!player || !E().ownedPaths(player.name).length) return;
        if (DOC().faithless && DOC().faithless(player)) return;      // l'Orda tace
        const oggi = R().turn();
        // Un fatto grave e fresco passa davanti alla regola «uno per giro»; solo la
        // Capitale perduta accorcia anche la pausa del singolo regno.
        const silenzio = oggi - (player.ultimaIniziativa == null ? -99 : player.ultimaIniziativa);
        const fermo = iniziativaGiro === oggi || silenzio < INIZIATIVA_PAUSA;
        if (silenzio < 2) return;
        const umani = R().players().filter(p => p.id !== player.id && !isBot(p) &&
            E().ownedPaths(p.name).length && inContatto(player, p));
        if (!umani.length) return;
        // A chi: a quello con cui c'è la cosa più forte da dirsi.
        let scelto = null;
        umani.forEach(u => {
            let d = null;
            if (fermo && !torriRecenti(player, u, 1).length && !torriRecenti(u, player, 1).length) return;
            try { d = reachOutReason(player, u); } catch (e) { console.warn('[iniziativa]', e && e.message); d = null; }
            if (d && fermo && !(d.urgente && (silenzio >= INIZIATIVA_PAUSA || d.intento === 'iniziativa_capitale'))) d = null;
            if (d && (!scelto || d.peso > scelto.dec.peso)) scelto = { u, dec: d };
        });
        if (!scelto) return;
        iniziativaGiro = oggi;
        player.ultimaIniziativa = oggi;
        const dec = scelto.dec, umano = scelto.u;
        ultimiIntenti = ultimiIntenti.concat([dec.intento]).slice(-2);
        const chiave = ('bot-ini-' + player.id + '-t' + oggi).replace(/[^A-Za-z0-9_-]/g, '_');
        const invia = t => MultiplayerSync.sendChat({
            testo: t || dec.testo, regno: player.name, colore: player.color, aid: player.id,
            bot: true, turno: oggi, to: umano.name, toId: umano.id
        }, chiave);
        const ia = root.AiChat;
        if (ia && ia.enabled()) {
            // Il profilo di voce (js/voce.js) viaggia sul record del giocatore:
            // anche quando apre lui, il bot gli parla nella sua lingua.
            dec.profilo = voceVista(player, umano);
            dec.sostanza = CONSEGNE[dec.intento] ? unaDi(CONSEGNE[dec.intento]) : undefined;
            dec.taglio = unaDi(TAGLI);
            // Il filo già scambiato fra i due, e le lettere che gli altri regni
            // gli hanno appena mandato: servono a non ripetere le stesse formule.
            const tutti = root.ChatStoria ? root.ChatStoria() : [];
            const filo = tutti.filter(x => x && ((x.regno === umano.name && x.to === player.name) || (x.regno === player.name && x.to === umano.name)));
            // Le NOSTRE ultime lettere, per non ripetere sempre le stesse formule.
            // Prima qui finivano quelle degli altri regni allo stesso giocatore:
            // lettere private che noi non abbiamo mai letto.
            dec.altriMessaggi = tutti.filter(x => x && x.bot && x.regno === player.name).slice(-5).map(x => x.testo);
            ia.reply(player, umano, { testo: '', iniziativa: true, regno: umano.name }, dec, filo, 'privato')
                .then(invia).catch(() => invia(null));
        } else invia(null);
    }

    // Chi ha allungato le mani sui popoli diventa un nemico VERO per il motore,
    // non solo a parole: peso d'attacco, niente patti, fronte. Si ricava dalla
    // mappa a ogni turno del popolo, quindi vale anche dopo un ricaricamento e
    // per il motore headless (regola dell'utente, 2027-01-02: «se continua ad
    // espandersi dovranno rivedere la loro posizione e attaccarlo»).
    function aggiornaNemici(player) {
        const d = doctrineOf(player);
        if (!d || !d.chat || !d.chat.europei || !DOC().addEnemy) return;
        R().players().forEach(p => {
            if (p.id === player.id || !E().ownedPaths(p.name).length) return;
            if ((doctrineOf(p) || {}).gruppo === d.gruppo) return;     // gli altri popoli li ha già in dottrina
            if (quadroAmerica(player, p).stadio === 'ostile') DOC().addEnemy(player.name, p.name);
        });
    }

    function popoloSpeaks(player) {
        const d = doctrineOf(player), v = d && d.chat && d.chat.europei;
        if (!v || typeof MultiplayerSync === 'undefined' || !MultiplayerSync.sendChat) return;
        const oggi = R().turn();
        // UNA voce di colore per giro in tutto il mondo — la stessa sbarra
        // dell'iniziativa dei bot (iniziativaGiro). Sei popoli che parlano tutti
        // nello stesso giro sono un muro di testo, non un mondo che vive. Ma un
        // FATTO non si tace per un turno di fila altrui: un attacco subito, il
        // primo incontro e il peggiorare del rapporto passano sempre.
        const fermo = iniziativaGiro === oggi;
        const vivi = R().players().filter(p => p.id !== player.id && E().ownedPaths(p.name).length);
        const europei = vivi.filter(straniero);
        // I rivali da nominare sono gli altri POPOLI d'America: l'europeo che
        // diventa nemico (addEnemy, sotto) non deve finire in «{nemico}», o si
        // finirebbe a chiedergli aiuto contro se stesso.
        const rivali = vivi.filter(p => DOC().isEnemy(d, p.name) &&
            (doctrineOf(p) || {}).gruppo === d.gruppo);
        const rivale = rivali.length ? rivali[oggi % rivali.length] : null;
        const pick = a => a[Math.floor(Math.random() * a.length)];
        const dice = (tipo, a, nemico) => {
            let testo = pick(v[tipo]);
            if (testo.indexOf('{nemico}') >= 0 && !nemico) return false;
            testo = testo.split('{nemico}').join(nemico ? nemico.name : '').split('{europeo}').join(a ? a.name : '');
            const chiave = ('voce-' + player.id + '-' + tipo + '-t' + oggi).replace(/[^A-Za-z0-9_-]/g, '_');
            const invia = t => {
                const msg = { testo: t || testo, regno: player.name, colore: player.color, aid: player.id, bot: true, turno: oggi };
                if (a) { msg.to = a.name; msg.toId = a.id; }
                MultiplayerSync.sendChat(msg, chiave);
            };
            // CHAT IA (js/ai-chat.js): la stessa voce, detta con parole vive. La
            // frase scritta qui resta il ripiego e la SOSTANZA che l'IA deve dire:
            // niente impegni, è colore. Senza Worker si invia così com'è.
            // Chiedendo aiuto si promette oro e merci: l'impegno è vero, la
            // proposta di scambio parte al nostro turno (queueChatRequest, sotto).
            const promesse = tipo === 'aiuto' && GA().hasMarket(player) ? ['proposta_scambio'] : [];
            const ia = root.AiChat;
            if (ia && ia.enabled() && a) {
                const dec = { testo, intento: 'voce_popolo', promesse: promesse, fatti: fattiVoce(player, a, nemico, tipo),
                    // Anche quando apre lui, il popolo parla nella lingua di chi ascolta:
                    // il profilo di voce (js/voce.js) viaggia sul record del regno.
                    profilo: voceVista(player, a) };
                ia.reply(player, a, { testo: '', iniziativa: true, regno: a.name }, dec, [], 'privato')
                    .then(invia).catch(() => invia(null));
            } else invia(null);
            player.ultimaVoce = oggi;
            // Un regno parla UNA volta per turno: chi ha già detto la sua come
            // popolo non scrive anche come «iniziativa» (reachOut legge questo).
            player.ultimaIniziativa = oggi;
            iniziativaGiro = oggi;
            return true;
        };
        // Un popolo non parla a ogni turno: le reazioni vere (un attacco, il primo
        // incontro) passano sempre, le trame solo ogni tanto.
        const tacePerOra = oggi - (player.ultimaVoce || -9) < 3;
        const recenti = chi => (chi.aggressioni || []).filter(x => x && oggi - (x.turno || 0) <= 1);
        // 1. IL RAPPORTO PEGGIORA: prima un avvertimento, poi la rottura. Sta in
        //    cima perché si dice una volta sola (notaVoce) e deve arrivare prima
        //    della reazione al singolo attacco, che invece si ripete.
        for (const e of europei) {
            if (!inContatto(player, e)) continue;
            const st = quadroAmerica(player, e).stadio;
            if (st === 'ostile' && GA().notaVoce(player, 'rotto:' + e.id)) {
                GA().notaVoce(player, 'avviso:' + e.id);
                GA().notaVoce(player, 'contatto:' + e.id);
                return dice('rottura', e, rivale);
            }
            if (st === 'diffidente' && GA().notaVoce(player, 'avviso:' + e.id)) {
                GA().notaVoce(player, 'contatto:' + e.id);
                return dice('avvertimento', e, rivale);
            }
        }
        // 2. Uno straniero ci ha attaccati: si reagisce, ma non a ogni turno di
        //    guerra — una volta ogni due basta a farsi sentire.
        const aggressore = europei.find(e => recenti(player).some(x => x.chi === e.name));
        if (aggressore && oggi - (player.ultimaVoce == null ? -9 : player.ultimaVoce) >= 2)
            return dice('attaccati', aggressore, rivale);
        // 2-bis. Primo incontro: col tono dello stadio — chi arriva dopo aver già
        //    preso mezza America non si accoglie da ospite.
        const nuovo = europei.find(e => inContatto(player, e) && !(player.vociDette || []).includes('contatto:' + e.id));
        if (nuovo && rivale && GA().notaVoce(player, 'contatto:' + nuovo.id)) return dice('contatto', nuovo, rivale);
        // 3. Uno straniero ha colpito un rivale.
        // 3. SUBITO DOPO IL PRIMO INCONTRO: aiuto contro il rivale di sempre, e
        //    si paga (regola dell'utente, 2027-01-02). Una volta per regno.
        const alleato = europei.find(e => inContatto(player, e) &&
            (player.vociDette || []).includes('contatto:' + e.id) &&
            !(player.vociDette || []).includes('aiuto:' + e.id) &&
            quadroAmerica(player, e).stadio === 'amichevole');
        if (alleato && rivale && GA().notaVoce(player, 'aiuto:' + alleato.id)) {
            if (GA().hasMarket(player)) GA().queueChatRequest(player, alleato.id, 'scambio');
            return dice('aiuto', alleato, rivale);
        }
        // 4. FINCHÉ È UN OSPITE lo si adula: grandi ricchezze in cambio di pace.
        //    È l'unica voce di colore che conta davvero, quindi viene prima
        //    delle altre, ma rispetta sia la sbarra del giro sia la pausa.
        if (!fermo && !tacePerOra) {
            const ospite = europei.find(e => inContatto(player, e) &&
                quadroAmerica(player, e).stadio === 'amichevole');
            if (ospite && Math.random() < 0.5) return dice('adulazione', ospite, rivale);
        }
        if (!fermo) for (const r of rivali) {
            const chi = europei.find(e => inContatto(player, e) && recenti(r).some(x => x.chi === e.name));
            if (chi) return dice('complotto', chi, r);
        }
        // 4. Lo sbarco: se ne parla in PRIVATO con chi è sbarcato, non in piazza
        //    (regola dell'utente, 2027-01-02: al turno 47 i sei popoli avevano
        //    riempito la chat globale con cinque annunci nello stesso giro, letti
        //    da Giappone e Delhi che con l'America non c'entrano nulla).
        //    Serve da ripiego quando il primo incontro non ha un rivale da
        //    nominare: le frasi di `contatto` lo nominano quasi tutte.
        const sbarcato = europei.find(e => inContatto(player, e) &&
            E().ownedPaths(e.name).some(p => isAmerica(p.id)));
        if (!fermo && sbarcato && GA().notaVoce(player, 'arrivo')) return dice('arrivo', sbarcato, rivale);
        // 5. Con chi siamo in contatto, ogni tanto si trama.
        if (fermo || tacePerOra) return;
        const amico = europei.find(e => inContatto(player, e));
        if (amico && rivale && quadroAmerica(player, amico).stadio !== 'ostile' && Math.random() < 0.25)
            return dice('trama', amico, rivale);
    }
    // I fatti VERI che l'IA può richiamare in una voce del popolo: chi è il
    // rivale, se confina con lo straniero, se c'è un torto fresco. Mai inventati.
    // I TRE STADI del rapporto fra un popolo d'America e un regno d'oltremare
    // (regola dell'utente, 2027-01-02): prima ospiti, poi sospetti, poi nemici.
    // A deciderlo è quello che si vede sulla mappa — quanta America tiene e
    // quanti colpi ha dato ai popoli — non un umore sorteggiato. Così la Spagna,
    // che in pochi turni si prende il Centro America, se li ritrova contro per
    // quello che ha fatto, non perché era scritto da qualche parte.
    function quadroAmerica(player, e) {
        const mio = doctrineOf(player), gruppo = mio && mio.gruppo;
        const popoli = R().players().filter(p => {
            const d = doctrineOf(p);
            return d && gruppo && d.gruppo === gruppo && E().ownedPaths(p.name).length;
        });
        const sue = E().ownedPaths(e.name).filter(p => isAmerica(p.id)).length;
        let colpi = 0;
        popoli.forEach(p => { colpi += (p.aggressioni || []).filter(a => a && a.chi === e.name).length; });
        const suNoi = (player.aggressioni || []).some(a => a && a.chi === e.name);
        const nostre = lostProvinces(player).filter(x => ownerAt(x.id) === e.name).length;
        // Ostili per un TORTO, non per la taglia: colonizzare terre vuote non è
        // un'offesa, prendere le nostre lo è. Così l'arco resta quello vero —
        // prima ospiti (e li si adula, e gli si chiede aiuto contro il rivale),
        // poi sospetti, nemici quando allungano le mani su di noi. La soglia di
        // 14 province in America è alta apposta: al turno 47 la Spagna ne aveva
        // una decina e i Maya dovevano ancora corteggiarla.
        const stadio = (suNoi || nostre || colpi >= 3) ? 'ostile'
            : (colpi >= 1 || sue >= 14) ? 'diffidente' : 'amichevole';
        return { sue, colpi, nostre, stadio };
    }

    function fattiVoce(player, straniero, nemico, tipo) {
        const f = ['Siamo uno dei popoli d\'America. ' +
            (straniero ? straniero.name + ' è un regno venuto da oltre il mare.' : '')];
        if (nemico) f.push(nemico.name + ' è il nostro rivale di sempre fra i popoli d\'America.');
        if (tipo === 'attaccati' && straniero) f.push(straniero.name + ' ci ha attaccati in questo giro di turni.');
        if (tipo === 'complotto' && nemico && straniero) f.push(straniero.name + ' ha attaccato ' + nemico.name + ' in questo giro.');
        if (tipo === 'contatto' && straniero) f.push('È il nostro primo incontro con ' + straniero.name + '.');
        if (tipo === 'aiuto' && straniero && nemico) {
            f.push('Gli chiediamo di attaccare ' + nemico.name + ' insieme a noi.');
            f.push(GA().hasMarket(player)
                ? 'In cambio gli manderemo oro e merci dal nostro Mercato: la proposta di scambio parte al nostro turno.'
                : 'In cambio gli promettiamo oro e merci, quando avremo un Mercato per mandarglieli.');
        }
        if (tipo === 'adulazione' && straniero) {
            f.push('Lo lusinghiamo: vogliamo che non ci attacchi.');
            f.push('Gli promettiamo grandi ricchezze finché resta in pace con noi.');
        }
        if (tipo === 'rottura' && straniero) f.push('Da ora lo trattiamo da nemico: i nostri guerrieri lo attaccheranno.');
        if (straniero) {
            const q = quadroAmerica(player, straniero);
            f.push(straniero.name + ' tiene ' + q.sue + ' province in America' +
                (q.colpi ? ' e ha attaccato i popoli d\'America ' + q.colpi + ' volte' : ' e non ha mai attaccato i popoli d\'America') +
                (q.nostre ? ', e ' + q.nostre + ' delle nostre sono in mano sua' : '') + '.');
            f.push(q.stadio === 'ostile' ? 'Per noi ormai è un nemico: ha preso troppo.'
                : q.stadio === 'diffidente' ? 'Lo guardiamo con sospetto: si prende troppa terra.'
                : 'Per ora è un ospite: non ci ha ancora fatto torti.');
        }
        f.push('Non prendiamo impegni: questa è una presa di posizione, non un patto.');
        return f;
    }

    // L'emisfero occidentale della mappa (le Americhe stanno a sinistra di x=500).
    function isAmerica(id) {
        const p = pathOf(id);
        if (!p || !p.getBBox) return false;
        const b = p.getBBox();
        return b.width < 200 && b.x + b.width / 2 < 440;
    }

    // Il regno "vuole il mare"? Serve all'economia: se sì e manca il Legno, lo si
    // compra/baratta (vedi resourceNeed) così la Nave si potrà poi costruire.
    function wantsSea(player) {
        if (needsShip(player) && !hasReadyShip(player)) return survey(player).some(p => E().canPlacePiece(p.path, BOAT).ok);
        return survey(player).some(p =>
            !E().ships(p.path).length && E().canPlacePiece(p.path, BOAT).ok &&
            seaPreyFrom(player, p.id).length > 0);
    }

    // ---------- IL MARE DEI COLONIALI (dottrina `coloniale`, js/doctrines.js) ----------
    // Il Portogallo non prende terra ai vicini: la sua espansione è oltremare
    // (regola dell'utente). Due gambe, tutte e due sulle azioni che il giocatore
    // ha già — nessuna scorciatoia:
    //   - la NAVE (barca) porta le prime teste di ponte in Africa, e a farlo sono
    //     shipPlan/bestAttack come per qualunque altro regno costiero;
    //   - il VELIERO (§9.2) apre le ROTTE LUNGHE: si salpa in una direzione e si
    //     naviga di decennio in decennio finché non si avvista una costa dove
    //     scendere. È l'unico modo di arrivare in America, e costa quanto vale
    //     (4000 monete): un regno che non fa la guerra ci arriva col commercio.
    // Una rotta per volta: finché una spedizione è in mare non se ne arma un'altra.
    const OCEAN = 'vascello';
    const COLONY_CREW = 6;   // ciurma minima perché una rotta lunga abbia senso
    function isColonial(player) {
        return !!(DOC() && DOC().isColonial(doctrineOf(player)));
    }
    function oceanHullAt(player) {
        return E().ownedPaths(player.name)
            .find(p => (GA().hullsOf ? GA().hullsOf(p) : E().ships(p)).some(h => h.tipo === OCEAN)) || null;
    }
    // Dove armare il Veliero: la costa più popolosa che può ospitarlo e pagarlo.
    function colonyShipPlan(player) {
        if (!isColonial(player)) return null;
        if ((player.spedizioni || []).length || oceanHullAt(player)) return null;
        let best = null;
        survey(player).forEach(p => {
            if (E().ships(p.path).some(h => h.tipo === OCEAN)) return;
            if (!E().canPlacePiece(p.path, OCEAN).ok) return;   // non è costiera
            if (!canBuild(player, OCEAN, p.id)) return;
            if (p.mobili < 3) return;                           // nessuna ciurma da imbarcare
            if (!best || p.truppe > best.truppe) best = { id: p.id, truppe: p.truppe };
        });
        return best;
    }
    // Salpare: la ciurma è quel che può lasciare la provincia senza scoprirla
    // (holdFloor), fino alla capienza dello scafo. La rotta la dà la dottrina e
    // si alterna di decennio in decennio: a mezzogiorno l'Africa, a ponente
    // l'oceano.
    function colonyLaunch(player) {
        if (!isColonial(player)) return null;
        if ((player.spedizioni || []).length) return null;
        const porto = oceanHullAt(player);
        if (!porto) return null;
        const truppe = E().countPiece(porto, 'soldato');
        const mobili = Math.max(0, Math.min(GR().spendableTroops(truppe),
            truppe - holdFloor(player, porto.id)));
        const carico = Math.min(E().shipCapacity(OCEAN), mobili);
        // Una ciurma di tre uomini non fonda niente: sbarcherebbe sotto la soglia
        // di rischio della strategia e resterebbe a navigare finché il mare non se
        // la prende (§9.2). Meglio aspettare che il porto si riempia.
        if (carico < COLONY_CREW) return null;
        return { fromId: porto.id, dir: DOC().routeAt(doctrineOf(player), R().turn()), carico };
    }
    // Approdo: fra le coste avvistate si scende su quella che si può tenere. Una
    // costa VUOTA vale più di una difesa da spezzare — si viene a fondare, non a
    // fare la guerra — e su un partner di non aggressione o su un amico di
    // dottrina non si sbarca affatto.
    function colonyLandings(player, s) {
        const out = [];
        if (!isColonial(player)) return out;
        const doc = doctrineOf(player);
        (player.spedizioni || []).forEach(exp => {
            let best = null;
            GA().expeditionTargets(player, exp).forEach(t => {
                if (t.mia) return;                       // tornare a casa non è una colonia
                if (DOC().forbids(doc, t.id)) return;
                if (beyondNorthLimit(doc, t.id)) return;
                const altro = (t.owner && t.owner !== 'Neutrale')
                    ? R().players().find(p => p.name === t.owner) : null;
                if (altro && D() && D().grantsNonAggression(player, altro)) return;
                if (altro && DOC().isFriend(doc, t.owner)) return;
                const p100 = RisikoBattle.winForecast(exp.carico,
                    (t.troops || 0) + (t.fort || 0) + (t.gen || 0), t.esponente, exp.merc || 0, t.merc || 0,
                    exp.cav || 0, t.cav || 0, t.fort || 0, t.terreno).p;
                if (p100 < s.soglia) return;
                const punti = p100 + (altro ? 0 : 0.3);
                if (!best || punti > best.punti) best = { expId: exp.id, toId: t.id, punti };
            });
            if (best) out.push(best);
        });
        return out;
    }

    // TRASLOCARE il seggio (GameActions.moveCapital, 500 monete). Una Capitale
    // scelta bene al turno 1 può diventare pessima al turno 10: il regno cresce da
    // una parte sola e la vecchia sede si ritrova sul confine, con `P_conf` a zero
    // e mezza Sicurezza persa per sempre. Muoverla è caro, quindi si fa solo
    // quando il guadagno è netto e i soldi non servono ad altro.
    // La vecchia sede diventa Città — non si perde niente, anzi si guadagna un
    // secondo esattore (§7).
    function capitalPlan(player, s, st, og) {
        if (!st || !GA().moveCapital) return null;
        const costo = (GR().COSTS.capitale || {}).monete || 500;
        if ((player.monete || 0) < costo + coinReserve(player, s, og)) return null;

        const prov = survey(player);
        const sede = prov.find(p => p.id === st.cap.id);
        if (!sede) return null;
        const attuale = capitalScore(player, sede);
        let meglio = null;
        prov.forEach(p => {
            if (p.id === st.cap.id) return;
            const u = unitsAt(p.id);
            // Il seggio si trasloca solo su una propria Città (regola dell'utente):
            // la Città viene assorbita dalla Capitale. Le altre province non sono
            // mete valide.
            if (!u || !u.citta) return;
            const punti = capitalScore(player, p);
            if (!meglio || punti > meglio.punti) meglio = { id: p.id, punti };
        });
        // Soglia alta apposta: 500 monete sono metà Città, e un trasloco per mezzo
        // punto è il modo migliore di non costruire mai niente.
        if (!meglio || meglio.punti < attuale + 3) return null;
        return { provId: meglio.id, guadagno: meglio.punti - attuale };
    }

    // Vale la pena costruirlo, adesso? Non basta potersi permettere una cosa per
    // doverla comprare. Qui c'è un solo caso, ed è il MERCATO — l'edificio che i
    // bot ignoravano e che invece è la loro via d'uscita quando la pietra non ce
    // l'hanno: senza pietra niente strade, senza strade niente province collegate,
    // e senza province collegate il Benessere (§8) e il raccolto (§4) restano a
    // zero. Col Mercato si comprano 1 pietra ogni 2 unità di un'altra risorsa
    // (§7), e il regno riparte.
    // Ma solo se serve davvero: se la pietra la produce già o ne ha in scorta il
    // Mercato è 800 monete buttate, e se non raccoglie NIENTE la banca non ha
    // niente da prendere in cambio — un mercato vuoto non commercia.
    // PRESTO, MA NON SUBITO (regola dell'utente, e il ritmo dei giocatori: nella
    // partita vera metà dei regni aveva il Mercato al turno 12 e 9 su 10 al 28).
    // Al turno 1 le monete vanno alla Capitale; dal quarto turno di vita del regno
    // il Mercato viene prima della Città, anche a magazzino vuoto — senza Mercato
    // non si compra coi soldi da chi ha la merce (§7), ed è così che i bot
    // finivano con mille monete in cassa e un solo tipo di risorsa. La sola
    // condizione è che manchi davvero qualcosa: chi raccoglie già tutti e cinque i
    // tipi non ha niente da comprare.
    const MARKET_FROM_AGE = 3;
    function wantsBuild(player, type, st, s) {
        if (type !== 'mercato') return true;
        if (GA().hasMarket(player)) return false;
        if (!R().getCapitalPathFor(player)) return false;
        const da = (s && s.mercatoDa !== undefined) ? s.mercatoDa : MARKET_FROM_AGE;
        if (R().turn() - (player.nato || 1) < da) return false;
        const collegate = st ? st.collegate : GA().connectedOf(player);
        const tipi = new Set();
        collegate.forEach(id => {
            const k = R().resourceKeyOf(pathOf(id));
            if (k) tipi.add(k);
        });
        return tipi.size < GR().RES.length;
    }

    // MIGLIORIE CIVICHE (§6.1): Sanità/Felicità sulla Capitale alzano il Benessere
    // (§8), cioè un terzo della Popolarità, e costano solo 3 unità di una risorsa.
    // Il bot le completa IN BASE ALLE RISORSE CHE HA (regola dell'utente): fra le
    // migliorie che avvicinano il Benessere, sceglie quella la cui risorsa gli
    // AVANZA di più — così spende ciò che ha in eccesso e le due sezioni
    // (Sanità/Felicità) crescono secondo il magazzino, non con un ordine fisso.
    // Sempre solo con le ECCEDENZE — mai sotto RESERVE, che è la scorta minima da
    // lasciare a un edificio vero. Senza queste migliorie un regno resta inchiodato
    // in basso: la baseline neutra di un tempo non esiste più, il Benessere parte
    // da zero e va costruito.
    // Di una risorsa si tiene 1 unità di scorta; la PIETRA ne tiene di più finché
    // ci sono strade utili da posare (nextRoad), perché una strada verso una
    // risorsa vale più di una miglioria. Con la scorta a 3 (com'era) un bot doveva
    // avere 6 unità dello stesso tipo prima di spenderne 3 e non ci arrivava mai:
    // i giocatori, al turno 28, avevano 6-9 migliorie in Capitale, i bot 0-2.
    const WELFARE_RESERVE = 1;
    const WELFARE_ROAD_STONE = 3;
    const PLAGUE_PREP_TURNS = 8;     // quanti decenni prima della peste si comincia a prepararla
    const PLAGUE_SAFE_SANITA = 5;    // con 5 migliorie di Sanità la peste fa il danno minimo (plagueTier)
    const WELFARE_PER_TURN = 2;  // quante migliorie al massimo per turno
    // MANUTENZIONE: c'è un debito o una struttura dormiente che le scorte di
    // adesso possono pagare? (payUpkeep paga quel che può, quindi basta una
    // sola voce saldabile.)
    function upkeepDue(player) {
        if (!GA().upkeepPreview) return false;
        const st = player.manutenzione || {};
        const sc = player.scorte || {};
        // Grano e Bestiame delle truppe hanno il loro comando (payTroopGrain): vedi sotto.
        if (st.pietraStrade > 0 && sc.pietra > 0) return true;
        return GA().dormantList(player).some(d => {
            const cost = GR().UPKEEP_STRUCT[d.tipo] || {};
            return Object.keys(cost).every(r => (sc[r] || 0) >= cost[r]);
        });
    }

    // MAGAZZINO: si amplia quando una scorta è a un passo dal tetto (entro 2)
    // e restano le 1000 monete oltre la riserva per le prossime costruzioni.
    // Dal livello 1 al 2 si accende la manutenzione delle strutture: il bot ci
    // va solo se raccoglie abbastanza da reggerla (almeno 3 tipi collegati).
    function warehousePlan(player, s, og) {
        if (!GR().warehouseUpgradeCost) return false;
        const lvl = GR().warehouseLevel(player);
        const cost = GR().warehouseUpgradeCost(lvl);
        if (!cost) return false;
        const cap = GR().warehouseCap(lvl);
        const sc = player.scorte || {};
        if (!GR().RES.some(k => (sc[k] || 0) >= cap - 2)) return false;
        const riserva = coinReserve(player, s, og) || 0;
        if ((player.monete || 0) < cost.monete + riserva) return false;
        if (lvl + 1 === GR().STRUCT_UPKEEP_LEVEL) {
            const tipi = GR().RES.filter(k => (sc[k] || 0) > 0).length;
            if (tipi < 3) return false;
        }
        return true;
    }

    // La peste è vicina (o in corso) e la Capitale non ha ancora tutte le
    // migliorie di Sanità? Una sola lettura, usata da welfarePlan e resourceNeed.
    function plagueThreat(player, st) {
        if (!st || !st.cap) return false;
        const peste = (root.Events && root.Events.byId) ? root.Events.byId('peste-nera') : null;
        if (!peste) return false;
        const turno = R().turn();
        return turno >= peste.turn - PLAGUE_PREP_TURNS && turno <= (peste.fino || peste.turn) &&
            (st.m.sanita || 0) < PLAGUE_SAFE_SANITA;
    }
    // SANITÀ DAL CICLO V (GameRules.healthTier): sotto HEALTH_SAFE ogni città
    // perde uomini a ogni turno. Sulla Capitale è urgente come la peste.
    function healthThreat(player, st) {
        if (plagueThreat(player, st)) return true;
        return !!(st && st.cap && GA().cityModelOn && GA().cityModelOn() &&
            (st.m.sanita || 0) < GR().HEALTH_SAFE);
    }
    // Le migliorie di Sanità per le ALTRE città, con le sole eccedenze: prima la
    // città più vicina alla soglia, che è quella che smette prima di sanguinare.
    // Una dormiente si riattiva (costa 1). Fuori dalla Capitale una miglioria nuova
    // costa 2 e non 3 (WELFARE_COST_CITY, utente 2027-01-02). Ritorna [{ key, prov }].
    function cityHealthPlan(player, st) {
        if (!st || !st.cap || !GA().cityModelOn || !GA().cityModelOn()) return [];
        const idx = GR().WELFARE_INDEX;
        const scorte = Object.assign({}, player.scorte || {});
        const riservaPietra = nextRoad(player, st) ? WELFARE_ROAD_STONE : WELFARE_RESERVE;
        const out = [];
        GA().welfareHubs(player).filter(p => p.id !== st.cap.id)
            .map(p => ({ p, n: GA().healthOf(p) }))
            .filter(x => x.n < GR().HEALTH_SAFE)
            .sort((a, b) => b.n - a.n)
            .forEach(x => {
                const stato = {};
                E().welfare(x.p).forEach(e => { stato[e.key] = e; });
                Object.keys(idx).filter(k => idx[k].cat === 'sanita' && !(stato[k] && !stato[k].dormant))
                    .map(k => ({ k, res: idx[k].res, costo: stato[k] ? 1 : GR().WELFARE_COST_CITY }))
                    .sort((a, b) => a.costo - b.costo || (scorte[b.res] || 0) - (scorte[a.res] || 0))
                    .forEach(c => {
                        if (x.n >= GR().HEALTH_SAFE || out.length >= WELFARE_PER_TURN) return;
                        const tieni = c.res === 'pietra' ? riservaPietra : WELFARE_RESERVE;
                        if ((scorte[c.res] || 0) < c.costo + tieni) return;
                        scorte[c.res] -= c.costo;
                        x.n++;
                        out.push({ key: c.k, prov: x.p.id });
                    });
            });
        return out;
    }

    // Le risorse delle migliorie di Sanità non ancora costruite sulla Capitale.
    function plagueResources(player, st) {
        if (!healthThreat(player, st)) return [];
        const built = new Set(E().welfare(st.cap).map(e => e.key));
        const idx = GR().WELFARE_INDEX;
        const out = new Set();
        Object.keys(idx).forEach(k => { if (idx[k].cat === 'sanita' && !built.has(k)) out.add(idx[k].res); });
        return Array.from(out);
    }

    function welfarePlan(player, s, st) {
        if (!st || !st.cap || typeof root.Popularity === 'undefined') return [];
        const cap = st.cap;
        const built = new Set(E().welfare(cap).map(e => e.key));   // attive o dormienti: non si ricostruiscono
        const scorte = Object.assign({}, player.scorte || {});   // copia: non tocco le vere
        const m = Object.assign({}, st.m);                       // sanita/felicita simulati
        const cost = GR().WELFARE_COST;
        const idx = GR().WELFARE_INDEX;
        const out = [];
        const riserva = { pietra: nextRoad(player, st) ? WELFARE_ROAD_STONE : WELFARE_RESERVE };
        // LA PESTE SI PREPARA PRIMA (astuzia da giocatore): ogni miglioria di
        // Sanità sulla Capitale riduce i morti della Peste Nera, fino al minimo con
        // 5 (plagueTier). Nei decenni che la precedono, e finché dura, la Sanità
        // passa davanti a tutto. Le date vengono da events.js, non da un numero
        // copiato qui.
        // Dal ciclo V vale lo stesso finché la Capitale perde uomini (healthThreat).
        const temiPeste = healthThreat(player, st);

        while (out.length < WELFARE_PER_TURN) {
            let best = null;
            Object.keys(idx).forEach(k => {
                if (built.has(k) || out.indexOf(k) >= 0) return;
                const res = idx[k].res;
                const have = scorte[res] || 0;
                if (have < cost + (riserva[res] || WELFARE_RESERVE)) return;   // niente eccedenza
                const cat = idx[k].cat;
                const cur = (cat === 'sanita') ? m.sanita : m.felicita;
                const delta = (cat === 'sanita') ? { sanita: cur + 1 } : { felicita: cur + 1 };
                const gain = root.Popularity.gainIf(m, delta);
                if (gain <= 0 && !(temiPeste && cat === 'sanita')) return;   // non muove il Benessere (salvo la peste)
                // Priorità alla risorsa di cui ha PIÙ eccedenza; a parità, il
                // guadagno maggiore. È così che "completa in base a ciò che ha".
                // Con la peste alle porte la Sanità viene prima di tutto.
                const urgente = temiPeste && cat === 'sanita';
                const bestUrgente = best && temiPeste && best.cat === 'sanita';
                if (bestUrgente && !urgente) return;
                if (!best || (urgente && !bestUrgente) || have > best.have || (have === best.have && gain > best.gain)) {
                    best = { k, cat, cur, gain, res, have };
                }
            });
            if (!best) break;
            out.push(best.k);
            if (best.cat === 'sanita') m.sanita = best.cur + 1; else m.felicita = best.cur + 1;
            scorte[best.res] = (scorte[best.res] || 0) - cost;
        }
        return out;
    }

    // La banca, cioè L'ESTERO (§7): 2 unità di quel che avanza → 1 di quel che
    // manca, subito e senza contrattare con nessuno. È il canale più affidabile
    // che un regno abbia — l'altro regno può rifiutare, la banca no — e quindi è
    // quello che sblocca davvero una costruzione ferma.
    // Cosa comprare lo dice il BISOGNO (`resourceNeed`), non la scorta più bassa:
    // avere zero Legno non è un problema se il Legno non serve a niente di quel
    // che si vuole costruire, mentre l'Argilla a 1 può bloccare una Città da mille
    // monete. Si tiene sempre un margine su ciò che si dà via: svuotare una scorta
    // per riempirne un'altra sposta soltanto il problema.
    // ---------- POLITICA DEL REGNO (§8-bis, js/politics.js) ----------
    // Un bot sceglie da che parte stare secondo il suo CARATTERE, non secondo
    // il conto del turno: chi fa la guerra vuole uomini, chi costruisce vuole
    // raccolto. Poi emana il decreto più conveniente in quella direzione fra
    // quelli che può permettersi, una seduta per volta come il giocatore.
    // Guerrafondaio coi signori (uomini e cavalieri), Equilibrato nel mezzo,
    // Chiuso verso il popolo (raccolto), Mercante tutto sul popolo (monete).
    const POLICY_BY_PROFILE = { espansione: 0, predone: -2, opportunista: 2, costruttore: 1 };

    function POL() { return (typeof Politics !== 'undefined') ? Politics : null; }

    function policyPlan(player, s, st, og) {
        const P = POL();
        if (!P) return null;
        const turno = R().turn();
        const cap = R().getCapitalPathFor(player);
        if (!cap) return null;                       // senza Capitale il Consiglio non siede
        if (!P.councilSlot(turno, player.nato || 1)) return null;
        if ((GA().councilIssued(player, turno) || []).length >= P.MAX_DECREES) return null;

        // Dove si vuole arrivare. Il grado estremo si cerca solo con un regno
        // contento: a Popolarità bassa non dà niente di più del moderato e in
        // compenso costa un decreto in più ogni ciclo.
        const pop = (st && st.piano && st.piano.pop) || null;
        let voluto = POLICY_BY_PROFILE[strategyKey(player)] !== undefined ? POLICY_BY_PROFILE[strategyKey(player)] : 0;
        // DIFFICILE (risposta 15): niente decreti prima di avere almeno 6
        // reclute e 3 risorse a turno; poi in guerra la nobiltà (più soldati,
        // un cavaliere a turno), in pace il popolo.
        if (s && s._hard) {
            if (hardRecruits(player) < HARD.RECLUTE_POLITICA || hardResources(st) < HARD.RISORSE_POLITICA) return null;
            voluto = hardAtWar(player) ? -1 : 1;
        }
        if (Math.abs(voluto) === 2 && (!pop || pop < 4)) voluto = voluto > 0 ? 1 : -1;

        // Un regno senza risorse collegate non ha un raccolto da favorire: per
        // lui la via del popolo non vale niente, e tanto vale armare i baroni.
        if (voluto > 0 && st && st.tipiCollegati !== undefined && st.tipiCollegati === 0) voluto = 0;

        const grado = player.politica || 0;
        if (grado === voluto) return null;
        const verso = voluto > grado ? 1 : -1;

        // Il decreto: il primo del verso giusto che si può pagare senza
        // intaccare la riserva per la prossima costruzione (coinReserve) né le
        // risorse che quella costruzione chiede.
        const riserva = coinReserve(player, s, og) || 0;
        for (const d of P.decreesFor(verso)) {
            const v = P.canIssue(d.id, {
                turno: turno, nato: player.nato || 1, grado: grado,
                emanati: GA().councilIssued(player, turno) || [], haCapitale: true
            });
            if (!v.ok) continue;
            if ((d.costo.monete || 0) > Math.max(0, (player.monete || 0) - riserva)) continue;
            const scorteOk = Object.keys(d.costo.scorte || {}).every(k =>
                (player.scorte[k] || 0) >= d.costo.scorte[k]);
            if (!scorteOk) continue;

            if (!d.prov) return { id: d.id, provId: null };
            const provId = policyProvince(player, d);
            if (provId) return { id: d.id, provId: provId };
        }
        return null;
    }

    // Dove posare un decreto che chiede una provincia. Il criterio è "quella
    // che costa meno": una corvée su un doppione di risorsa già raccolta
    // altrove, un'affrancatura su una collegata con uomini da cedere, una
    // franchigia sulla Città che non è la Capitale. Il FEUDO cede la provincia
    // per sempre: il bot lo concede solo su una terra senza risorsa, senza
    // Città e senza difese — se non ce n'è, il feudo non si fa.
    function policyProvince(player, d) {
        const mie = E().ownedPaths(player.name);
        const collegate = GA().connectedOf(player);
        const occupate = new Set((player.decretiAttivi || []).map(a => a.prov));
        const tipiRete = new Map();
        collegate.forEach(id => {
            const k = R().resourceKeyOf(pathOf(id));
            if (k) tipiRete.set(k, (tipiRete.get(k) || 0) + 1);
        });
        const cand = [];

        mie.forEach(path => {
            if (occupate.has(path.id)) return;
            if (d.cede) {
                // Tutto quel che c'è sopra si distrugge: niente Città, Mercato, Generale.
                if (['capitale', 'citta', 'mercato', 'generale'].some(t => E().countPiece(path, t) > 0)) return;
                if (R().resourceKeyOf(path)) return;
                if (d.prov.minUomini && E().countPiece(path, 'soldato') < d.prov.minUomini) return;
                if (GR().defenceBonus(GA().unitsOf([path])) > 0) return;   // niente Fortezze
                // Meno uomini ci lascia, meno costa: 5 al barone, non 12.
                cand.push({ id: path.id, costo: E().countPiece(path, 'soldato') });
                return;
            }
            // Il motore rifiuta un decreto su una provincia fuori dalla rete (§4):
            // non avrebbe effetto. Nelle simulazioni metà dei decreti del bot
            // finiva così, su un feudo scollegato scelto apposta perché "costa
            // meno": si sceglie fra le collegate e basta.
            if (!collegate.has(path.id)) return;
            const cap = E().countPiece(path, 'capitale') > 0;
            const citta = E().countPiece(path, 'citta') > 0;
            if (d.prov.noCapitale && cap) return;
            if (d.prov.noCitta && citta) return;
            if (d.prov.tipo === 'risorsa' && !R().resourceKeyOf(path)) return;
            if (d.prov.tipo === 'citta' && !citta) return;
            if (d.prov.soldati && GR().spendableTroops(E().countPiece(path, 'soldato')) < d.prov.soldati) return;

            // Più basso è il punteggio, meno costa cederla: un doppione di un tipo
            // già raccolto altrove pesa meno dell'unica cava del regno.
            const k = R().resourceKeyOf(path);
            let costo = (k && (tipiRete.get(k) || 0) > 1) ? 0 : 2;
            if (d.id === 'affranca') costo = 0;   // qui conviene una collegata qualunque
            cand.push({ id: path.id, costo: costo });
        });

        cand.sort((a, b) => a.costo - b.costo);
        return cand.length ? cand[0].id : null;
    }

    function bankPlan(player, s, st, og) {
        if (!GA().hasMarket(player)) return null;
        const scorte = player.scorte || {};
        const need = resourceNeed(player, s, st, og);

        const dai = GR().RES.slice()
            .sort((a, b) => ((scorte[b] || 0) - need[b] * 4) - ((scorte[a] || 0) - need[a] * 4))[0];
        if (!dai) return null;
        // Due non si toccano — ma la prima Pietra, che apre la cava, e il Legno di
        // chi ha davanti solo il mare valgono più della scorta (Difficile).
        const urge = !!(s && s._hard) && ((wantsLink(player, st, 'pietra') && !(scorte.pietra > 0)) ||
            (need.legno >= 2));
        const avanzo = (scorte[dai] || 0) - (urge ? 0 : 2);
        if (avanzo < GR().TRADE_RATE) return null;

        const prendi = GR().RES.filter(k => k !== dai)
            .sort((a, b) => need[b] - need[a])[0];
        if (!prendi || need[prendi] <= 0) return null;
        // Non si baratta per pareggiare due scorte già simili: sarebbe solo attrito.
        if (!urge && (scorte[prendi] || 0) >= (scorte[dai] || 0) - GR().TRADE_RATE) return null;

        const n = Math.min(3, Math.floor(avanzo / GR().TRADE_RATE));
        return n > 0 ? { dai, prendi, n } : null;
    }

    // ---------- FASE 2 · commerci (§7) ----------
    // Un bot col Mercato commercia come tutto il resto: passando dalle azioni del
    // giocatore. Fa due cose, entrambe in fase costruzioni.
    //
    // Quanto vale una merce per un bot, in monete: l'oro vale il suo taglio, una
    // risorsa vale COIN_PER_RES (le risorse sono più scarse del denaro, quindi
    // valgono più di 100). Serve a confrontare offerte in oro e in risorse.
    const COIN_PER_RES = 150;
    // IL PREZZO DI MERCATO (regola dell'utente, 2026-12-16): "normalmente si
    // scambia una risorsa per 100 monete, non di più; se già possiedi quella
    // risorsa anche per 50, se proprio ti serve max 150". È il MASSIMO che un bot
    // offre o accetta di pagare per una risorsa.
    const PREZZO_RISORSA = { possiede: 50, normale: 100, serve: 150 };
    function prezzoMax(player, tipo, need) {
        const ha = (player && player.scorte && player.scorte[tipo]) || 0;
        const voglia = need ? (need[tipo] || 0) : 0;
        if (voglia > 0.6 && ha < 2) return PREZZO_RISORSA.serve;
        if (ha >= 1) return PREZZO_RISORSA.possiede;
        return PREZZO_RISORSA.normale;
    }
    // Solo nelle partite in solitaria: la partita online con gli amici resta coi
    // prezzi di prima (memoria "fase A: partita live intatta").
    function prezziNuovi() { return !!(R().solo && R().solo()); }
    // Il prezzo di una proposta in oro: il massimo, a multipli di GOLD_UNIT.
    function prezzoOfferta(player, chiedo, need) {
        const u = GR().GOLD_UNIT;
        if (!prezziNuovi()) return Math.ceil(chiedo.n * COIN_PER_RES * 1.4 / u) * u;
        return Math.max(u, Math.floor(chiedo.n * prezzoMax(player, chiedo.tipo, need) / u) * u);
    }

    // QUANTO SERVE ciascuna risorsa, adesso, a QUESTO regno. È il numero che
    // mancava: senza, "2 Argilla" valeva come "2 Legno" anche per un regno che ha
    // dieci Legno in magazzino e non può costruire la Città solo perché l'Argilla
    // è zero. Un mercato che tratta tutto allo stesso prezzo non serve a niente,
    // ed è per questo che i regni si bloccavano con le casse piene.
    //
    // Il bisogno esce dalle COSTRUZIONI IN PROGRAMMA (s.build, in ordine: le prime
    // pesano di più) confrontate con le scorte, più una voce fissa per la Pietra —
    // la Pietra è la strada, la strada è la provincia collegata, e la provincia
    // collegata è il Benessere (§8) e il raccolto (§4). Quel che abbonda non si
    // desidera più: da lì in poi è merce di scambio.
    function resourceNeed(player, s, st, og) {
        const scorte = (player && player.scorte) || {};
        const need = {};
        GR().RES.forEach(k => { need[k] = 0; });

        ((s && s.build) || []).forEach((type, i) => {
            const cost = GR().COSTS[type] || {};
            const peso = 1 / (1 + i);
            GR().RES.forEach(k => {
                const serve = cost[k] || 0;
                if (!serve) return;
                const manca = serve - (scorte[k] || 0);
                if (manca > 0) need[k] += peso * Math.min(1, manca / serve);
            });
        });

        // La PIETRA non si conta come le altre: non è un ingrediente, è la STRADA
        // (1 Pietra l'una), cioè la provincia collegata, cioè il raccolto (§4) e il
        // Benessere (§8). Finché ci sono province scollegate ne serve, e tanta —
        // senza questa riga i bot vendevano allegramente 4 Pietra per 300 monete
        // avendo mezzo regno da collegare.
        const rete = st ? st.collegate : GA().connectedOf(player);
        const scollegate = E().ownedPaths(player.name).filter(p => !rete.has(p.id)).length;
        if (scollegate > 0) {
            need.pietra = Math.max(need.pietra, Math.min(1.2, scollegate / 3));
        } else if ((scorte.pietra || 0) < 2) {
            need.pietra += 0.4;
        }

        // Il LEGNO della Nave (§9.2): un regno costiero che vuole sbarcare sul
        // continente ne ha bisogno per la barca (COSTS.barca). La barca non è in
        // s.build, quindi senza questa riga il bisogno di legno resta zero e il
        // regno non compra mai il legname per attraversare il mare — resta
        // bloccato sull'isola. Con questa, banca e carovane glielo procurano.
        if (wantsSea(player)) {
            const serveLegno = (GR().COSTS[BOAT] || {}).legno || 3;
            if ((scorte.legno || 0) < serveLegno) need.legno = Math.max(need.legno, s && s._hard && landlocked(player) ? 2 : 0.9);
        }

        // ...e così la nave che fa della Capitale un emporio di ROTTA NAVALE.
        if (((scorte.legno || 0) < ((GR().COSTS[BOAT] || {}).legno || 3)) && navalShipSite(player)) {
            need.legno = Math.max(need.legno, 0.7);
        }

        // Il LEGNAME DEL VELIERO: un regno COLONIALE (js/doctrines.js) ne vuole
        // dieci per la rotta lunga (§9.2), e il Veliero non sta in `s.build` più
        // di quanto ci stia la barca. Senza questa riga il Portogallo aspetterebbe
        // per sempre un legname che nessuno gli procura.
        if (isColonial(player) && !(player.spedizioni || []).length && !oceanHullAt(player)) {
            GR().RES.forEach(k => {
                const serve = (GR().COSTS[OCEAN] || {})[k] || 0;
                if (serve && (scorte[k] || 0) < serve) need[k] = Math.max(need[k], 1);
            });
        }

        // LA PESTE IN ARRIVO: le risorse delle migliorie di Sanità che mancano
        // sulla Capitale diventano un bisogno vero, così banca e carovane le
        // procurano in tempo (welfarePlan le costruisce per prime).
        plagueResources(player, st).forEach(k => {
            if ((scorte[k] || 0) < GR().WELFARE_COST + WELFARE_RESERVE) need[k] = Math.max(need[k], 0.9);
        });

        // L'abbondanza raffredda il desiderio, ma non cancella un fabbisogno già
        // contato: dieci Pietra con dieci province da collegare restano poche.
        GR().RES.forEach(k => {
            if ((scorte[k] || 0) >= 8) need[k] = Math.max(0, need[k] - 0.6);
        });

        // MANUTENZIONE (docs/regole/RISORSE_ECONOMIA.md): il conto del prossimo
        // giro e i debiti aperti sono un bisogno vero, e il più urgente — un
        // debito di Grano costa un fante a OGNI turno. Senza questa riga i bot
        // non compravano mai il Grano per le truppe e sanguinavano disertori.
        if (GA().upkeepPreview) {
            const pv = GA().upkeepPreview(player);
            const deb = player.manutenzione || {};
            const dovuto = Object.assign({}, pv.risorse);
            dovuto.grano += deb.grano || 0;
            dovuto.bestiame += deb.bestiame || 0;
            dovuto.pietra += deb.pietraStrade || 0;
            (pv.dormienti || []).forEach(d => {
                const c = GR().UPKEEP_STRUCT[d.tipo] || {};
                Object.keys(c).forEach(r => { dovuto[r] += c[r]; });
            });
            GR().RES.forEach(k => {
                if (!dovuto[k]) return;
                const manca = dovuto[k] - (scorte[k] || 0);
                if (manca > 0) need[k] = Math.max(need[k], (deb.grano && k === 'grano') ? 1.5 : 1.1);
            });
        }

        // OBIETTIVI (§10): una scorta che un obiettivo aperto vuole in magazzino
        // e non c'è ancora è un bisogno vero — così il Mercato non la svende
        // (bassa `avanza()`, vedi tradePlan) e la banca la compra per prima.
        if (og && og.stockFloor) {
            Object.keys(og.stockFloor).forEach(k => {
                if ((scorte[k] || 0) < og.stockFloor[k]) need[k] = Math.max(need[k], 1);
            });
        }
        return need;
    }

    // Quanto vale una merce PER CHI GUARDA: l'oro vale il suo taglio, una risorsa
    // vale il suo prezzo di base moltiplicato per quanto la si desidera. Vale in
    // tutte e due le direzioni — dare via l'ultima Argilla costa caro tanto quanto
    // riceverla vale, ed è giusto così.
    function goodValue(g, need) {
        if (!g) return 0;
        if (g.tipo === 'monete') return g.n;
        const voglia = need ? (need[g.tipo] || 0) : 0.4;
        return g.n * COIN_PER_RES * (0.6 + voglia);
    }
    function haveGood(player, g) {
        return g.tipo === 'monete' ? (player.monete || 0) : ((player.scorte && player.scorte[g.tipo]) || 0);
    }
    //
    // RISPONDE alle carovane arrivate: accetta se ci guadagna abbastanza (il VALORE
    // che riceve è almeno `baratto` volte quello che consegna) e se ha la merce; se
    // no rifiuta, così il pegno torna al mittente invece di marcire. Rispondere non
    // chiede turno né fase (vedi acceptTrade), ma il bot lo fa nel suo turno
    // perché è lì che il generatore gira.
    // L'oro e le risorse si confrontano solo passando da un valore comune
    // (goodValue): senza, "200 monete" e "2 pietra" non sono paragonabili, e la
    // merce chiesta in oro va cercata nel tesoro, non nelle scorte.
    function tradeAnswers(player, s, st, og) {
        const mosse = [];
        const soglia = (s && s.baratto) || 1.1;
        const need = resourceNeed(player, s, st, og);
        // Il magazzino si scala mano a mano: le risposte si decidono tutte insieme
        // ma si eseguono una per una, e accettare la prima carovana può togliere
        // proprio l'oro che serviva alla seconda. Senza questo conto il bot
        // accettava e poi si sentiva rispondere "non hai 300 monete da consegnare".
        const cassa = { monete: player.monete || 0 };
        GR().RES.forEach(k => { cassa[k] = (player.scorte || {})[k] || 0; });

        GA().tradeInbox(player).forEach(o => {
            // Oltre 100 monete a risorsa non si paga, anche se la merce servirebbe.
            const caro = prezziNuovi() && o.chiedo.tipo === 'monete' && o.offro.tipo !== 'monete' &&
                o.chiedo.n > o.offro.n * prezzoMax(player, o.offro.tipo, need);
            const conviene = !caro && goodValue(o.offro, need) >= goodValue(o.chiedo, need) * soglia;
            const posso = (cassa[o.chiedo.tipo] || 0) >= o.chiedo.n;
            if (conviene && posso) {
                cassa[o.chiedo.tipo] -= o.chiedo.n;
                cassa[o.offro.tipo] = (cassa[o.offro.tipo] || 0) + o.offro.n;
                mosse.push({ kind: 'accept', id: o.id });
            } else {
                mosse.push({ kind: 'refuse', id: o.id });
            }
        });
        return mosse;
    }

    // ROTTE DI TERRA (§7, utente 2026-12-24): il bot risponde alle proposte, ne
    // manda di sue e scioglie quelle che non gli convengono più. Una rotta è un
    // accordo che si ripete OGNI turno, quindi si promette solo merce che il
    // raccolto rinnova, o di cui il magazzino è pieno.
    const ROUTE_RETRY = 5;      // turni prima di ribussare allo stesso regno
    function routeBook(player, s, st, og) {
        const need = resourceNeed(player, s, st, og);
        const f = GA().productionForecast(player).risorse;
        const ho = k => (player.scorte || {})[k] || 0;
        return {
            need,
            // Può mandare `n` unità di `k` a ogni giro senza restarne a corto?
            regge: (k, n) => need[k] < 0.3 && ho(k) >= n && (f[k].totale >= n || ho(k) >= 4 * n)
        };
    }
    // Con questo regno si terrebbe aperta una rotta? Non in guerra, non col
    // rancore, non con chi si è 'Tesi' o 'Ostili' (salvo patto di commercio).
    function routeFriend(player, altro) {
        if (!altro || atWarWith(player, altro) || holdsGrudge(player, altro)) return false;
        if (DOC() && (DOC().signsNothing(doctrineOf(player)) || DOC().isEnemy(doctrineOf(player), altro.name))) return false;
        if (D().allowsTradeRoute(player, altro)) return true;
        const lv = GA().relationOf(player, altro).level;
        return lv !== 'tense' && lv !== 'hostile';
    }
    function routeAnswers(player, s, st, og) {
        const arrivate = GA().routeInbox(player);
        if (!arrivate.length) return [];
        const libro = routeBook(player, s, st, og);
        const soglia = (s && s.baratto) || 1.1;
        const promesse = {};
        return arrivate.map(o => {
            const mitt = R().players().find(p => p.id === o.da);
            const mio = x => String(x.da) === String(player.id);
            const valore = l => l.reduce((v, x) => v + goodValue(x, libro.need), 0);
            const esce = o.risorse.filter(mio), entra = o.risorse.filter(x => !mio(x));
            const si = routeFriend(player, mitt) && GA().routePlan(mitt, player).ok &&
                esce.every(x => libro.regge(x.tipo, x.n + (promesse[x.tipo] || 0))) &&
                valore(entra) + GR().ROUTE_BONUS >= valore(esce) * soglia;
            if (si) esce.forEach(x => { promesse[x.tipo] = (promesse[x.tipo] || 0) + x.n; });
            return { ok: si, id: o.id };
        });
    }
    // Una proposta per turno: un'eccedenza mia contro la merce che più mi manca
    // (o di cui ho meno), presa da chi ne ha davvero e a cui la mia non avanza.
    function routeProposal(player, s, st, og) {
        if (!GA().hasMarket(player)) return null;
        if (s && s._hard && R().turn() < HARD.COMMERCI_DA) return null;
        if (GA().routesOf(player).length >= ((s && s.commerci) || 2)) return null;
        const T = R().turn(), inviate = player.rotteInviate || {};
        const altri = R().players().filter(p => p.id !== player.id && E().ownedPaths(p.name).length &&
            !(inviate[p.id] && T - inviate[p.id] < ROUTE_RETRY) &&
            !GA().routesOf(player).some(r => String(r.conId) === String(p.id)) &&
            GA().hasMarket(p) && GA().routeAllowed(player, p) && routeFriend(player, p));
        if (!altri.length) return null;
        const libro = routeBook(player, s, st, og);
        const ho = (p, k) => (p.scorte || {})[k] || 0;
        const mando = GR().RES.filter(k => libro.regge(k, 1)).sort((a, b) => ho(player, b) - ho(player, a));
        if (!mando.length) return null;
        const cerco = GR().RES.slice().sort((a, b) => (libro.need[b] - libro.need[a]) || (ho(player, a) - ho(player, b)));
        const idee = [];
        altri.forEach(p => {
            const k = cerco.find(x => ho(p, x) >= 4 && ho(p, x) > ho(player, x));
            const d = k && mando.filter(x => x !== k).sort((a, b) => ho(p, a) - ho(p, b))[0];
            if (d && ho(p, d) < ho(p, k)) idee.push({ p, k, d, v: libro.need[k] * 10 + ho(p, k) - ho(p, d) });
        });
        // Il corridoio costa un giro della mappa: si cerca solo per le tre migliori.
        for (const x of idee.sort((a, b) => b.v - a.v).slice(0, 3)) {
            const risorse = [{ tipo: x.d, n: 1, da: player.id }, { tipo: x.k, n: 1, da: x.p.id }];
            if (GA().routeCheck(player, x.p.id, risorse).ok) return { toId: x.p.id, risorse };
        }
        return null;
    }
    // Si scioglie la rotta con un nemico di guerra, o che porta via una merce
    // diventata indispensabile (il mantenimento non coperto pesa almeno 1,1).
    function routesToDrop(player, s, st, og) {
        const mie = GA().routesOf(player);
        if (!mie.length) return [];
        const need = resourceNeed(player, s, st, og);
        return mie.filter(r => {
            const altro = R().players().find(p => String(p.id) === String(r.conId));
            return (altro && atWarWith(player, altro)) ||
                r.risorse.some(x => String(x.da) === String(player.id) && need[x.tipo] >= 1.1);
        }).map(r => r.id);
    }

    // Dove aprire il Mercato di rotta: solo con l'oro che avanza oltre la
    // prossima costruzione e coi soldati oltre il presidio, lontano dai regni
    // ostili se si può.
    const NAVAL_FROM_AGE = 5;
    function navalMarketSite(player, s, og) {
        if (!GA().navalOn || !GA().navalOn() || !R().getCapitalPathFor(player)) return null;
        if (R().turn() - (player.nato || 1) < NAVAL_FROM_AGE) return null;
        // Un emporio c'è già, o basta svegliarlo o dargli la nave (Capitale).
        if (GA().navalPorts(player).some(x => ['', 'dormiente', 'nave'].indexOf(x.manca) >= 0)) return null;
        const costo = GR().COSTS.mercato;
        if ((player.monete || 0) < (costo.monete || 0) + Math.min(400, coinReserve(player, s, og))) return null;
        const sito = survey(player).filter(p => {
            const u = root.NavalRoutes.routesAt(p.id).length ? unitsAt(p.id) : null;
            return u && !u.capitale && !u.citta && !u.fortezza && !u.mercato &&
                p.mobili >= (costo.soldati || 0) && canBuild(player, 'mercato', p.id);
        }).sort((a, b) => (kingdomBorder(player, a.id) - kingdomBorder(player, b.id)) || (a.minaccia - b.minaccia))[0];
        return sito ? sito.id : null;
    }

    // La NAVE del mercante: serve solo alla Capitale che sta su una rotta.
    function navalShipSite(player) {
        if (!GA().navalOn || !GA().navalOn() || GA().navalMarkets(player).length) return null;
        const porti = new Set(GA().navalPorts(player).filter(x => x.manca === 'nave').map(x => x.id));
        const serve = (GR().COSTS[BOAT] || {}).soldati || 1;
        const sito = survey(player).filter(p => porti.has(p.id) && p.mobili >= serve)
            .sort((a, b) => a.minaccia - b.minaccia)[0];
        return sito ? sito.id : null;
    }

    // ROTTE NAVALI (js/naval-routes.js): il bot fa il mercante con poche regole.
    //   evade gli ordini con quel che gli avanza; compra dai lotti quel che gli
    //   manca, se merce e dazi stanno nel suo prezzo massimo; mette in vendita le
    //   eccedenze; ordina quel che nessuno vende; tiene un dazio moderato.
    // Ogni mossa rilegge scorte e listino: la precedente li ha cambiati.
    function* navalMoves(player, s, st, og) {
        if (!GA().navalOn || !GA().navalOn()) return;
        for (const nodo of GA().straitsHeld(player)) {
            if (!(player.rottaDazi || {})[nodo]) yield GA().setStraitToll(player, nodo, 50);
        }
        const mercati = GA().navalMarkets(player);
        if (!mercati.length) return;
        const N = root.NavalRoutes;
        const ho = k => (player.scorte || {})[k] || 0;
        const need = () => resourceNeed(player, s, st, og);
        const altrui = tipo => GA().navalBoard().filter(x => x.v.tipo === tipo && x.owner.id !== player.id);

        for (const x of altrui('ordine')) {
            const n = Math.min(x.v.n, ho(x.v.res) - 2);
            if (n > 0 && need()[x.v.res] < 0.3 && GA().navalQuote(player, x.v.id, n).ok) yield GA().fillOrder(player, x.v.id, n);
        }

        const riserva = coinReserve(player, s, og);
        const mancano = GR().RES.filter(k => need()[k] > 0.3 && ho(k) < 3).sort((a, b) => need()[b] - need()[a]);
        for (const k of mancano) {
            let best = null;
            altrui('lotto').filter(x => x.v.res === k).forEach(x => {
                const n = Math.min(x.v.n, 3);
                ['monete'].concat(x.v.accetta || []).forEach(paga => {
                    if (paga !== 'monete' && need()[paga] >= 0.3) return;
                    const q = GA().navalQuote(player, x.v.id, n, paga);
                    if (!q.ok) return;
                    const oro = q.pago.monete + q.viaggio.totale;
                    if (oro && (player.monete || 0) - oro < riserva) return;
                    // La merce che avanza vale poco per chi la dà: metà del prezzo.
                    const costo = oro + (q.pago.res ? q.pago.n * 50 : 0);
                    if (costo <= n * prezzoMax(player, k, need()) && (!best || costo < best.costo)) best = { id: x.v.id, n, paga, costo };
                });
            });
            if (best) yield GA().buyLot(player, best.id, best.n, best.paga);
        }

        // Al più due voci proprie alla volta, una nuova per tipo a turno.
        const mie = () => player.rottaVoci || [];
        const rottaDi = m => N.routesAt(m)[Math.floor(Math.random() * N.routesAt(m).length)];
        const posto = mercati[Math.floor(Math.random() * mercati.length)];
        const merce = GR().RES.filter(k => ho(k) >= 4 && need()[k] < 0.3).sort((a, b) => ho(b) - ho(a))[0];
        if (merce && mie().length < 2 && !mie().some(v => v.tipo === 'lotto' && v.res === merce)) {
            const accetta = GR().RES.filter(k => k !== merce && ho(k) < 6).sort((a, b) => need()[b] - need()[a]).slice(0, N.MAX_ACCETTA);
            yield GA().navalPlace(player, { tipo: 'lotto', rotta: rottaDi(posto), prov: posto, res: merce, n: Math.min(5, ho(merce) - 2), accetta });
        }
        const cerco = mancano.find(k => ho(k) < 3 && !mie().some(v => v.tipo === 'ordine' && v.res === k));
        if (cerco && mie().length < 2 && (player.monete || 0) - riserva >= 300) {
            yield GA().navalPlace(player, { tipo: 'ordine', rotta: rottaDi(posto), prov: posto, res: cerco, n: 2, max: 150 });
        }
    }

    // PROPONE carovane agli altri regni (§7). Prima ne partiva UNA sola, verso un
    // regno TIRATO A SORTE, e solo se le scorte erano molto sbilanciate: quasi
    // sempre finiva da qualcuno che quella merce non l'aveva, e il regno restava
    // fermo con l'Argilla a zero e mille monete in cassa.
    //
    // Adesso il bot fa quello che farebbe un mercante:
    //   COMPRA quel che gli manca (`resourceNeed`) da CHI CE L'HA DAVVERO — il
    //     magazzino altrui si legge, non si indovina — pagando con quel che gli
    //     avanza, oppure con ORO se non ha eccedenze (§7: oro→risorse è ammesso).
    //   VENDE quel che gli avanza in cambio di oro quando le casse sono vuote:
    //     una scorta ferma non costruisce niente.
    // Manda fino a TRADE_MAX_PENDING proposte, tenendo il conto della merce già
    // impegnata: l'offerta lascia SUBITO il magazzino come pegno, quindi promettere
    // due volte la stessa Pietra vuol dire vedersi rifiutare la seconda carovana.
    function tradePlan(player, s, st, og) {
        if (!GA().hasMarket(player)) return [];
        // DIFFICILE (risposta 16): le carovane ai regni solo dopo il secondo
        // ciclo — prima il Mercato serve a scambiare con la banca.
        if (s && s._hard && R().turn() < HARD.COMMERCI_DA) return [];
        // Il CARATTERE dice quante carovane tenere in viaggio: il Mercante tutte,
        // il Chiuso e il Guerrafondaio una sola.
        const tetto = Math.min(GR().TRADE_MAX_PENDING, (s && s.commerci) || GR().TRADE_MAX_PENDING);
        const spazio = tetto - GA().tradeOutbox(player).length;
        if (spazio < 1) return [];
        const sogliaBisogno = (s && s.commerciSoglia !== undefined) ? s.commerciSoglia : 0.3;
        const vende = (s && s.vende) || 'bisogno';

        // Chi ha già una nostra carovana ferma davanti alla porta non ne riceve
        // un'altra: o non ha ancora risposto, o non risponderà (un regno umano
        // può lasciarla lì per sempre). Senza questo filtro tutti i bot finivano
        // per scaricare le eccedenze sullo stesso regno più ricco, che le teneva
        // in casella mentre la merce restava impegnata come pegno.
        const inAttesa = new Set(GA().tradeOutbox(player).map(o => o.a));
        // Stessa regola dell'umano (plancia): si propone solo a chi si confina
        // (anche di recente) o con cui c'è un patto — un bot non deve bussare
        // a porte che un giocatore non potrebbe nemmeno scegliere dal menu.
        const altri = R().players().filter(p =>
            p.id !== player.id && !inAttesa.has(p.id) && E().ownedPaths(p.name).length &&
            GA().canTradeWith(player, p));
        if (!altri.length) return [];

        const need = resourceNeed(player, s, st, og);
        const cassa = { monete: player.monete || 0 };
        GR().RES.forEach(k => { cassa[k] = (player.scorte || {})[k] || 0; });
        const riserva = coinReserve(player, s, og);

        const avanza = () => GR().RES
            .filter(k => cassa[k] >= 5 && need[k] < 0.3)
            .sort((a, b) => cassa[b] - cassa[a])[0] || null;

        const proposte = [];
        // --- comprare quel che manca ---
        GR().RES
            .filter(k => need[k] > sogliaBisogno && cassa[k] < 3)
            .sort((a, b) => need[b] - need[a])
            .forEach(k => {
                if (proposte.length >= spazio) return;
                // Fra i tre magazzini più forniti si sceglie a caso: bussare ogni
                // turno alla stessa porta che ha già detto no è il modo migliore
                // di non comprare mai niente, e ogni regno ha una sua idea di
                // quanto deve guadagnarci (`baratto`).
                const forniti = altri.slice()
                    .sort((a, b) => ((b.scorte || {})[k] || 0) - ((a.scorte || {})[k] || 0))
                    .filter(p => ((p.scorte || {})[k] || 0) >= 2)
                    .slice(0, 3);
                if (!forniti.length) return;                            // non ce l'ha nessuno
                const chi = forniti[Math.floor(Math.random() * forniti.length)];

                const chiedo = { tipo: k, n: 2 };
                const merce = avanza();
                let offro = null;
                if (merce) { offro = { tipo: merce, n: 3 }; cassa[merce] -= 3; }
                else {
                    // In oro si paga il PREZZO DI MERCATO più il sovrapprezzo di
                    // chi ha fretta: chi vende deve guadagnarci, se no rifiuta e
                    // la carovana torna indietro con le mani vuote.
                    const prezzo = prezzoOfferta(player, chiedo, need);
                    if (cassa.monete - riserva >= prezzo) { offro = { tipo: 'monete', n: prezzo }; cassa.monete -= prezzo; }
                }
                if (offro) proposte.push({ toId: chi.id, offro, chiedo });
            });

        // --- vendere quel che avanza, se servono monete ---
        if (proposte.length < spazio && vende !== 'mai' &&
            (vende === 'sempre' || (player.monete || 0) < 600)) {
            const merce = avanza();
            if (merce && cassa[merce] >= 6) {
                // Fra i tre più ricchi, uno a caso: bussare sempre alla porta del
                // regno più facoltoso vuol dire fare la fila dietro le carovane di
                // tutti gli altri.
                const ricchi = altri.slice()
                    .sort((a, b) => (b.monete || 0) - (a.monete || 0))
                    .filter(p => (p.monete || 0) >= 400)
                    .slice(0, 3);
                if (ricchi.length) {
                    const chi = ricchi[Math.floor(Math.random() * ricchi.length)];
                    cassa[merce] -= 4;
                    proposte.push({ toId: chi.id, offro: { tipo: merce, n: 4 }, chiedo: { tipo: 'monete', n: 300 } });
                }
            }
        }
        return proposte.slice(0, spazio);
    }

    // Un'offerta di commercio mirata A UN SOLO PARTNER — stessa logica di
    // tradePlan (compra il bisogno, se no vende l'eccedenza), usata quando un
    // umano ha chiesto in chat se il bot ha un Mercato/vuole commerciare
    // (chatRequestMoves). Null = il Mercato c'è ed è raggiungibile, ma al
    // momento non c'è niente da comprare né da vendere.
    function chatTradeOffer(player, altro, s, st, og) {
        if (!GA().hasMarket(player) || !GA().canTradeWith(player, altro)) return null;
        const tetto = Math.min(GR().TRADE_MAX_PENDING, (s && s.commerci) || GR().TRADE_MAX_PENDING);
        if (GA().tradeOutbox(player).length >= tetto) return null;
        if (GA().tradeOutbox(player).some(o => String(o.a) === String(altro.id))) return null;
        const sogliaBisogno = (s && s.commerciSoglia !== undefined) ? s.commerciSoglia : 0.3;
        const need = resourceNeed(player, s, st, og);
        const cassa = { monete: player.monete || 0 };
        GR().RES.forEach(k => { cassa[k] = (player.scorte || {})[k] || 0; });
        const riserva = coinReserve(player, s, og);
        const avanza = () => GR().RES.filter(k => cassa[k] >= 5 && need[k] < 0.3)
            .sort((a, b) => cassa[b] - cassa[a])[0] || null;

        const bisogno = GR().RES
            .filter(k => need[k] > sogliaBisogno && cassa[k] < 3 && ((altro.scorte || {})[k] || 0) >= 2)
            .sort((a, b) => need[b] - need[a])[0];
        if (bisogno) {
            const chiedo = { tipo: bisogno, n: 2 };
            const merce = avanza();
            if (merce) return { offro: { tipo: merce, n: 3 }, chiedo };
            const prezzo = prezzoOfferta(player, chiedo, need);
            if (cassa.monete - riserva >= prezzo) return { offro: { tipo: 'monete', n: prezzo }, chiedo };
        }

        const vende = (s && s.vende) || 'bisogno';
        if (vende !== 'mai' && (vende === 'sempre' || (player.monete || 0) < 600)) {
            const merce = avanza();
            if (merce && cassa[merce] >= 6 && (altro.monete || 0) >= 400) {
                return { offro: { tipo: merce, n: 4 }, chiedo: { tipo: 'monete', n: 300 } };
            }
        }
        return null;
    }

    // LE RICHIESTE FATTE A VOCE IN CHAT (regola dell'utente, 2026-12-12): un
    // umano ha chiesto esplicitamente mercato/alleanza/non belligeranza/
    // rinforzi (player-board.js, GA().queueChatRequest); qui, al primo turno
    // utile del bot, l'intenzione diventa un'azione vera — con le STESSE
    // regole di chiunque altro (wouldAcceptPact, canTradeWith/alreadyInContact):
    // chiedere in chat non è una scorciatoia per ottenere di più.
    const CHAT_PATTO_TIPI = new Set(['alleanza', 'alleanzaTempo', 'nonBelligeranza', 'rinforzi']);
    function* chatRequestMoves(player, s, st, og) {
        const richieste = GA().takeChatRequests ? GA().takeChatRequests(player) : [];
        if (!richieste.length) return;
        const partnerCount = D() ? D().partnersOf(player, R().players()).length : 0;
        for (const r of richieste) {
            const altro = R().players().find(p => String(p.id) === String(r.fromId));
            if (!altro || !E().ownedPaths(altro.name).length) continue;
            if (r.tipo === 'scambio') {
                const offerta = chatTradeOffer(player, altro, s, st, og);
                if (offerta) yield GA().proposeTrade(player, altro.id, offerta.offro, offerta.chiedo);
            } else if (CHAT_PATTO_TIPI.has(r.tipo) && D()) {
                if (!wouldAcceptPact(player, s, altro, r.tipo, partnerCount)) continue;
                if (!D().canPropose(player, altro, r.tipo).ok) continue;
                if (!GA().alreadyInContact || !GA().alreadyInContact(player, altro)) continue;
                yield GA().proposePact(player, altro.id, r.tipo);
            }
        }
    }

    // ---------- FASE 3 · attacchi ----------

    // Il miglior attacco possibile in questo momento, o null se nessuno supera
    // la soglia di rischio della strategia.
    // `extra` (facoltativo) = soldati che si potrebbero AGGIUNGERE alla provincia
    // di partenza comprando mercenari: serve a chiedersi "quale attacco si
    // sbloccherebbe se spendessi?" prima di spendere davvero (vedi mercenaryPlan).
    function bestAttack(player, s, st, extra, og) {
        let best = null;
        const doc = doctrineOf(player);
        // Il rapporto con un regno si calcola UNA volta per chiamata: bestAttack
        // gira su tutte le province per tutti i bersagli, e standing ricostruisce
        // le sue liste a ogni lettura.
        const relCache = new Map();
        const cap = st ? st.cap : R().getCapitalPathFor(player);
        const guardiaPiano = guardWanted(st, s);
        const rinforzo = Math.max(0, extra || 0);
        survey(player).forEach(p => {
            // Dalla Capitale non parte mai la guardia: quei soldati non sono
            // truppe di manovra, sono il livello di Popolarità del regno (§8).
            if (p.spare < 1) return;
            GA().attackTargets(player, p.id).forEach(t => {
                // E da nessuna provincia parte il presidio: né quello anti-razzia
                // né quello contro un vicino in armi (holdFloor). Svuotare un
                // confine per prendere una provincia, e perderne un'altra per la
                // porta lasciata aperta, non è un guadagno. Il pavimento si
                // ricalcola per BERSAGLIO saltando il bersaglio stesso: se la
                // minaccia è proprio la provincia che si sta per attaccare,
                // tenersi in casa gli uomini per difendersene vorrebbe dire non
                // attaccarla mai. La Capitale non scende comunque sotto la guardia
                // che le chiede la Popolarità.
                const salvo = t.viaMare ? null : t.id;
                // Per riprendersi il proprio si va con tutti: resta il minimo
                // (in Capitale una guardia ridotta).
                const mia = s._hard && lostProvince(player, t.id) > 0;
                const suolo = mia ? retakeKeep(player, p.id, cap)
                    : (cap && cap.id === p.id)
                    ? (capitalSortie(player, s, t, cap) ? 2 : Math.max(guardiaPiano, holdFloor(player, p.id, salvo)))
                    : holdFloor(player, p.id, salvo);
                const tetto = Math.max(0, Math.min(p.spare, p.truppe - suolo));
                const disponibili = Math.max(0, tetto - (mia ? 0 : s.riservaCasa)) + rinforzo;
                if (disponibili < 1) return;
                // Sbarco (§9.2): non partono tutti i disponibili, parte quel che
                // sta sullo scafo. Il bot deve fare il conto con lo stesso tetto
                // del giocatore, se no pronostica su un'armata che non s'imbarca.
                const imbarcabili = t.viaMare ? Math.min(disponibili, t.carico) : disponibili;
                if (imbarcabili < 1) return;
                // SAPER FERMARSI: dove ci hanno respinto in questo turno non si
                // torna, e contro chi ci ha respinto serve un margine in più.
                if (turnMemo.respintiProv.has(t.id)) return;
                const respinto = turnMemo.respintiRegno.get(t.owner || 'Neutrale') || 0;
                const p100 = winProb(imbarcabili, t, p.id);
                // DIFFICILE: la soglia si fa per bersaglio (terreno, mura, mare,
                // colpo decisivo, leva delle 3 province) e alcuni bersagli
                // sono vietati (stesso esercito due volte, Capitale che non si
                // tiene, tradimento che non vale la pena). Vedi hardTarget.
                const hard = s._hard ? hardTarget(player, s, st, p, t, imbarcabili, p100) : null;
                if (s._hard && !hard) return;
                const soglia = Math.min(0.95, (hard ? hard.soglia : s.soglia) + respinto * REPELLED_MARGIN);
                if (p100 < soglia) return;
                // TRADIMENTO (§Diplomazia): un bersaglio di un partner di non
                // aggressione si colpisce solo col suo CONSENSO (t.consenso, gratis
                // e senza rottura) o TRADENDO. Un bot FEDELE (propensione ~0) lo
                // salta e basta; gli altri lo valutano, ma il bottino deve valere
                // lo strappo — lo score è poi scontato più in basso. È la traduzione
                // di "opportunisti a scaglioni": ogni carattere ha la sua soglia.
                const tradimento = !!(t.patto && !t.consenso);
                if (tradimento && (s.tradimento || 0) <= 0) return;
                // DOTTRINA (js/doctrines.js): le porte chiuse, prima ancora di
                // fare i conti. Una terra su cui il regno non mette piede (la
                // Danimarca dei nordici); un regno che non si espande via terra
                // (il Portogallo: le sue conquiste sono sbarchi, non confini); un
                // conservatore che coi regni non se la prende, tranne il nemico
                // dichiarato e le proprie mete.
                // E il freno più stretto di tutti, `soloMete`: chi segue una
                // storia sola non conquista NIENT'ALTRO — l'Orda che deve correre
                // a occidente non si mangia la Cina alle spalle, i Bulgari presa
                // la Bulgaria non prendono altro. L'unica deroga è riprendersi
                // quel che gli è stato strappato (il rancore, che vale solo per
                // le province che contavano): difendersi non è espandersi.
                if (doc) {
                    if (DOC().forbids(doc, t.id)) return;
                    if (beyondNorthLimit(doc, t.id)) return;
                    if (DOC().onlySea(doc) && !t.viaMare) return;
                    if (DOC().keepsPeaceWith(doc, t.owner, t.id)) return;
                    if (DOC().onlyGoals(doc) && !DOC().isMeta(doc, t.id) &&
                        !grudgeAgainst(player, t.id)) return;
                }
                // IL CARATTERE: il Chiuso colpisce solo per difendersi, il
                // Mercante solo terre di nessuno con una risorsa.
                if (!profileAllows(player, s, doc, t)) return;
                const custodia = guardedArea(player, doc, t);
                const u = unitsAt(t.id) || {};
                // Il premio dice QUANTO vale la provincia, non quanto è facile.
                // La voce più pesante è la Popolarità: togliere una nemica dal
                // confine della Capitale o annettere il primo campo di grano vale
                // più di una città presa, perché rende a ogni turno per sempre.
                // `popValueOf` lo misura sulla formula vera (§8) e spesso risponde
                // ZERO — con 7 nemiche al confine le prime conquiste non muovono
                // nulla, ed è giusto che l'IA lo sappia invece di illudersi.
                // La VENDETTA (regola dell'utente): riprendersi una provincia
                // preziosa che ci hanno strappato vale un premio a sé, tanto più
                // grosso quanto più bruciava perderla (peso 1-3 dal rancore). A
                // parità di bersagli il bot torna dov'è stato colpito invece di
                // vagare.
                // LO SBARCO sul continente vale un premio a sé (§9.2): oltremare la
                // Popolarità non conta (la costa presa non è collegata, popValueOf
                // tace), ma una testa di ponte è espansione vera — è così che
                // l'Inghilterra passa la Manica e i Mori Gibilterra invece di
                // restare fermi. Senza, un attacco di mare aveva premio ~1 e perdeva
                // sempre contro qualsiasi conquista di terra.
                // OBIETTIVI (§10): una provincia che il foglio degli obiettivi
                // chiede vale un premio a sé, tanto più grosso quanto più punti
                // mette in palio — è così che un bot "prova davvero" a fare la
                // Reconquista invece di conquistare la prima provincia debole.
                // DOTTRINA: una META vale più di ogni altra cosa finché non è
                // tua (le tre città dei Selgiuchidi, la Bulgaria dei Bulgari, la
                // Finlandia dei nordici), e un NEMICO DICHIARATO si colpisce
                // prima di chiunque altro.
                const premio = 1 + (u.capitale ? (s.premioCapitale !== undefined ? s.premioCapitale : 1.2) : 0)
                    + (u.citta ? 0.6 : 0) + (u.fortezza ? 0.4 : 0)
                    + popValueOf(st, t.id, t.viaMare) * 6
                    + grudgeAgainst(player, t.id) * 1.5
                    + (t.viaMare ? 0.8 : 0)
                    + objectiveAttackWeight(og, t.id) * (s._hard && !(og && og._tardi) ? HARD.OBIETTIVI : 1)
                    + (doc ? DOC().metaWeight(doc, t.id) : 0)
                    // La lezione dei giocatori: prima l'anello della Capitale, poi
                    // le risorse; e chi ci ha strappato una provincia se la vede
                    // ripresa.
                    + ringBonus(player, st, t)
                    + resourceBonus(player, st, t)
                    + retakeBonus(player, t);
                const peso = ((t.owner === 'Neutrale' || !ownerAt(t.id)) ? s.pesoNeutrali : s.pesoGiocatori)
                    * (doc ? DOC().enemyWeight(doc, t.owner) : 1)
                    * aggressorWeight(player, t.owner)
                    * (custodia ? (doc.custodia.peso || 1.8) : 1)
                    * (hard ? hard.peso : 1);
                let score = (p100 - soglia + 0.1) * premio * peso;
                // IL RAPPORTO (§Diplomazia): un vicino con cui si sta bene si
                // colpisce meno volentieri, uno che ci ha già derubati di più.
                // Sul binario storico (nemico dichiarato o meta della dottrina)
                // il fattore vale 1 e la storia va avanti comunque.
                score *= relationFactor(player, s, doc, t, relCache);
                // L'AMICO DI DOTTRINA non si attacca — "a meno che non sia
                // assolutamente conveniente" (regola dell'utente): stesso
                // meccanismo del tradimento, ma con un pedaggio più caro, così
                // solo un bottino enorme lo giustifica. L'eccezione è una META:
                // è per la Finlandia che Norvegia e Svezia si guarderanno male,
                // e per Aleppo che i Selgiuchidi passeranno sui Persiani.
                if (doc && DOC().isFriend(doc, t.owner) && !DOC().isMeta(doc, t.id)) {
                    score = score * FRIEND_DISCOUNT - FRIEND_TOLL;
                    if (score <= 0) return;
                }
                // Il tradimento paga un pedaggio: lo score si sconta per la
                // propensione del carattere e per una riluttanza fissa (la fiducia
                // rotta, il rancore che ne nasce). Così un partner si attacca solo
                // se vale MOLTO più di una conquista qualunque, e i fedeli non lo
                // fanno mai. `consenso` non paga pedaggio: è un attacco autorizzato.
                // Il Difficile tradisce solo per un colpo grosso (hardTarget l'ha
                // già verificato): lì non si paga il pedaggio ordinario.
                if (tradimento && !hard) {
                    score = score * (s.tradimento || 0) - BETRAY_RELUCTANCE;
                    if (score <= 0) return;
                }
                if (!best || score > best.score) {
                    best = {
                        fromId: p.id, toId: t.id, disponibili: imbarcabili, target: t, score, p100,
                        tradimento,
                        // Quanti uomini avrebbe SENZA il rinforzo immaginato: serve a
                        // mercenaryPlan per trovare quanti gliene mancano davvero.
                        base: Math.max(0, disponibili - rinforzo)
                    };
                }
            });
        });
        return best;
    }

    // ---------- FASE 2 · mercenari (§5.3) ----------
    // I mercenari RESTANO (150 monete l'uno), ma restano come ventura: in linea
    // valgono meno di un suddito e quanto rendano si sa solo sul campo (§9). Sono
    // quindi due spese in una — monete oggi, affidabilità per sempre — e la regola
    // di prima vale ancora, per una ragione nuova:
    //
    // si comprano SOLO per chiudere un attacco che senza di loro non si farebbe.
    // Se il miglior bersaglio è già sopra soglia non servono; se resta sotto
    // soglia anche con tutti quelli comprabili, non si spende niente. Comprarne
    // per averne vorrebbe dire annacquare per sempre l'esercito che li ospita —
    // e con Mercato (800) e Città (1000) da pagare, quelle monete servono altrove.
    //
    // Il conto lo fa `winProbMerc` sulla formula vera, con la quota che la
    // provincia AVREBBE dopo l'acquisto: un bot che pronosticasse coi mercenari
    // contati come sudditi comprerebbe per raggiungere una soglia che poi non
    // raggiunge.
    //
    // La riserva è l'altra metà della regola: le monete che servono alla prossima
    // costruzione in programma non si toccano. Un mercenario oggi non vale una
    // Città mai.
    // Quanto oro NON si tocca: quello della prossima costruzione davvero a
    // portata, cioè quella di cui si hanno già le risorse. Prima si teneva da
    // parte il costo PIÙ ALTO della lista — 2000 monete per una Fortezza che non
    // si potrà costruire per venti turni — e il risultato era un regno che non
    // spendeva mai niente e intanto restava fermo. Se non c'è niente a portata la
    // riserva è zero: i soldi servono a essere spesi.
    function coinReserve(player, s, og) {
        const scorte = player.scorte || {};
        let riserva = 0;
        (s.build || []).forEach(type => {
            const cost = GR().COSTS[type] || {};
            const monete = cost.monete || 0;
            if (!monete) return;
            if (type === 'capitale' && R().getCapitalPathFor(player)) return;
            if (type === 'mercato' && GA().hasMarket(player)) return;
            // DIFFICILE: senza i 3 uomini per il Mercato l'oro non si congela — serve a
            // crescere, e il Mercato verrà (marketMuster quando la cassa basta a tutto).
            if (type === 'mercato' && s._hard && s.guerra !== 'risorse' && !siteFor(player, 'mercato', s, og)) return;
            if (GR().RES.some(k => (cost[k] || 0) > (scorte[k] || 0))) return;
            if (!riserva || monete < riserva) riserva = monete;
        });
        // OBIETTIVI (§10): un tesoro che un obiettivo aperto chiede è oro da non
        // spendere, non solo da accumulare — negli ultimi turni del ciclo diventa
        // il pavimento vero (objectiveGoldFloor).
        if (og && og.goldFloor) riserva = Math.max(riserva, og.goldFloor);
        // DIFFICILE (risposta 17): mai tutta la cassa in un turno — resta almeno
        // un turno di entrate per l'imprevisto. Non in vendetta (risposta 20):
        // lì le monete servono a mercenari e cavalieri subito.
        if (s && s._hard && !s._vendetta) riserva = Math.max(riserva, hardIncome(player));
        // DOTTRINA COLONIALE: le 4000 monete del Veliero si mettono da parte solo
        // quando il legname c'è già — stessa regola di sopra ("la prossima
        // costruzione RAGGIUNGIBILE"): tenerle da parte prima vorrebbe dire non
        // comprare mai il legname con cui renderlo raggiungibile.
        if (isColonial(player) && !(player.spedizioni || []).length && !oceanHullAt(player)) {
            const costo = GR().COSTS[OCEAN] || {};
            if (!GR().RES.some(k => (costo[k] || 0) > (scorte[k] || 0))) {
                riserva = Math.max(riserva, costo.monete || 0);
            }
        }
        return riserva;
    }

    function mercenaryPlan(player, s, st, og) {
        const quanti = s.mercenari || 0;
        if (!quanti) return null;
        const prezzo = GR().COSTS.mercenario.monete;
        const budget = Math.floor(Math.max(0, (player.monete || 0) - coinReserve(player, s, og)) / prezzo);
        const tetto = Math.min(quanti, budget);
        if (tetto < 1) return null;

        // Se un attacco lo porta già a casa così, i mercenari sono soldi buttati.
        if (bestAttack(player, s, st, 0, og)) return null;

        // Che cosa si sbloccherebbe spendendo tutto il comprabile? Una domanda
        // sola: `bestAttack` costa una scansione di tutto il regno, e chiederla
        // una volta per ogni numero da 1 al tetto sarebbe lo stesso conto fatto
        // cinque volte. Trovato il bersaglio, il numero minimo che basta si
        // calcola sulla formula, senza rifare il giro.
        const b = bestAttack(player, s, st, tetto, og);
        if (!b) return null;
        const mercOra = GA().mercOf(b.fromId);
        const truppeOra = troopsAt(b.fromId);
        for (let n = 1; n <= Math.min(tetto, roomAt(b.fromId)); n++) {
            const forza = b.target.viaMare ? Math.min(b.base + n, b.target.carico) : b.base + n;
            // Quota di ventura della provincia DOPO l'acquisto: i mercenari comprati
            // entrano nel mucchio e partono insieme agli altri, in proporzione.
            const mercA = GR().mercShare(mercOra + n, truppeOra + n, forza);
            if (winProbMerc(forza, b.target, mercA,
                GA().cavEngaged(b.fromId, forza, knightsFor(b.fromId, forza, b.target))) >= s.soglia) {
                return { provId: b.fromId, n };
            }
        }
        return null;
    }

    // ---------- MERCENARI DI CARATTERE ----------
    // Il GUERRAFONDAIO li compra a ogni turno con l'oro che avanza oltre la
    // riserva della prossima costruzione, e li posa sulla punta di lancia: per lui
    // un esercito più grande è sempre la scelta giusta. Il CHIUSO li compra per
    // tappare un confine cruciale scoperto (mercDifesa): si rinforza invece di
    // allargarsi. Gli altri restano alla regola di sempre (mercenaryPlan: solo per
    // chiudere un attacco).
    const MERC_FREE_BUFFER = 200;   // monete che il guerrafondaio lascia comunque in cassa
    function characterMercPlan(player, s, st, og) {
        if (!s.mercLibero && !s.mercDifesa) return null;
        const prezzo = (GR().costFor ? GR().costFor('mercenario', player) : GR().COSTS.mercenario).monete || 100;
        const libere = (player.monete || 0) - coinReserve(player, s, og) - (s.mercLibero && !s._hard ? MERC_FREE_BUFFER : 0);
        let n = Math.min(s.mercenari || 0, Math.floor(Math.max(0, libere) / prezzo));
        if (n < 1) return null;
        const prov = survey(player);
        if (s.mercDifesa) {
            const buco = prov.filter(p => p.scoperta > 0 && isCrucial(p.id))
                .sort((a, b) => b.scoperta - a.scoperta)[0];
            if (!buco) return null;
            n = Math.min(n, buco.scoperta, roomAt(buco.id));
            return n > 0 ? { provId: buco.id, n } : null;
        }
        const lancia = spearhead(player, s, st, og, prov.filter(p => p.fronte));
        if (!lancia) return null;
        n = Math.min(n, roomAt(lancia.id));
        return n > 0 ? { provId: lancia.id, n } : null;
    }

    // ---------- FASE 2 · cavalieri ----------
    // Un cavaliere costa poco in oro (50) ma una bestia (1 Bestiame), e vale 1,4
    // fanti all'attacco in campo aperto (in difesa 1): è il modo migliore di trasformare il
    // Bestiame in eccesso in forza. Due freni, perché il Bestiame serve anche ad
    // altro: (1) non si tocca quello che chiedono le costruzioni in programma
    // (Città, Fortezza, Generale…) né quello che un obiettivo vuole in magazzino;
    // (2) non si tocca l'oro della prossima costruzione (coinReserve), come per i
    // mercenari. DOVE: sulla provincia da cui partirà il prossimo attacco, se è
    // in campo aperto e senza mura (lì il cavaliere rende); altrimenti sul
    // confine più minacciato, dove in difesa vale 1, come un fante.
    function knightReserveBeast(player, s, og) {
        let riserva = 0;
        (s.build || []).forEach(type => {
            if (type === 'capitale' && R().getCapitalPathFor(player)) return;
            if (type === 'mercato' && GA().hasMarket(player)) return;
            riserva = Math.max(riserva, (GR().COSTS[type] || {}).bestiame || 0);
        });
        if (og && og.stockFloor && og.stockFloor.bestiame) riserva = Math.max(riserva, og.stockFloor.bestiame);
        return riserva;
    }
    function knightPlan(player, s, st, og) {
        const quanti = s.cavalieri || 0;
        if (!quanti) return null;
        if (!GR().isUnlocked('cavaliere', R().turn())) return null;   // dal ciclo II
        const cost = GR().costFor('cavaliere', player);
        const bestie = ((player.scorte || {}).bestiame || 0) - knightReserveBeast(player, s, og);
        const perBestia = cost.bestiame || 0;
        const perOro = cost.monete || 0;
        const oro = Math.max(0, (player.monete || 0) - coinReserve(player, s, og));
        let n = quanti;
        if (perBestia) n = Math.min(n, Math.floor(Math.max(0, bestie) / perBestia));
        if (perOro) n = Math.min(n, Math.floor(oro / perOro));
        if (n < 1) return null;

        // Dove: la base del prossimo attacco, se lì la carica rende.
        const b = bestAttack(player, s, st, 0, og);
        if (b && !b.target.viaMare && knightsFor(b.fromId, 1, b.target) === undefined) {
            return { provId: b.fromId, n: Math.min(n, roomAt(b.fromId)) };
        }
        // Altrimenti il confine più scoperto o minacciato (in difesa vale 1, come un fante).
        let dove = null, peggio = -1;
        survey(player).forEach(p => {
            const minaccia = (p.scoperta || 0) * 2 + (p.minaccia || 0);
            if (minaccia > peggio) { peggio = minaccia; dove = p.id; }
        });
        if (!dove || peggio <= 0) return null;
        return { provId: dove, n: Math.min(n, roomAt(dove)) };
    }

    // Quante truppe impegnare: il minimo che tiene la probabilità sopra soglia,
    // poi corretto dall'aggressività (chi è aggressivo manda tutto e sfonda).
    function engagedFor(best, s) {
        // DIFFICILE (risposta 7): dal mare si parte con quanti più uomini possibile.
        if (s._hard && best.target.viaMare) return Math.max(1, best.disponibili);
        const D = best.target.troops + best.target.fort;
        let minimo = 1;
        while (minimo < best.disponibili && winProb(minimo, best.target, best.fromId) < s.soglia) {
            minimo++;
        }
        const voluto = Math.ceil(best.disponibili * s.impegno);
        return Math.max(1, Math.min(best.disponibili, Math.max(minimo + (D > 0 ? 1 : 0), voluto)));
    }

    // ---------- FASE 4 · spostamento ----------

    // ---------- LA COLONNA DELLA MARCIA (dottrina `marcia`) ----------
    // Un'orda che tiene il grosso dell'esercito in Mongolia non arriva in Europa.
    // La conquista porta avanti solo i superstiti della punta — che si assottiglia
    // di provincia in provincia, perché ognuna presa ne trattiene almeno uno — e
    // le retrovie restano piene di uomini che non hanno più niente da attaccare
    // (`soloMete` chiude loro anche la Cina). Lo spostamento di fine turno, che
    // per tutti è UNO SOLO fra province confinanti, diventa allora la COLONNA:
    // il grosso che avanza di una provincia verso la PUNTA della marcia. Nessun
    // potere speciale — è la stessa GameActions.finalMove del giocatore.
    //
    // La punta è la prima tappa del binario non ancora nostra (lo stesso criterio
    // con cui le ondate di rinforzo scelgono dove calare, js/events.js); la
    // direzione la dà una BFS di distanze in confini di terra da quella provincia:
    // si sposta chi ha più uomini verso il vicino che è più vicino alla meta.
    function marchTip(player) {
        if (player && player.dottrinaSospesa) return null;   // dottrina sospesa: niente marcia
        const asse = DOC() ? DOC().march(player.name) : [];
        if (!asse.length) return null;
        return asse.find(id => ownerAt(id) !== player.name) || null;
    }
    function landDistancesFrom(id) {
        const dist = new Map([[id, 0]]);
        const q = [id];
        for (let i = 0; i < q.length; i++) {
            const d = dist.get(q[i]) + 1;
            E().landNeighbors(q[i]).forEach(n => {
                if (!dist.has(n)) { dist.set(n, d); q.push(n); }
            });
        }
        return dist;
    }
    function marchMove(player, s, st) {
        const tip = marchTip(player);
        if (!tip) return null;
        const dist = landDistancesFrom(tip);
        const cap = st ? st.cap : R().getCapitalPathFor(player);
        const guardia = capitalGuard(player, s, st, cap);
        // Dalla Capitale non si sguarnisce, come in movePlan: la Popolarità del
        // regno sta lì dentro anche mentre si marcia.
        const partenti = p => (cap && p.id === cap.id)
            ? Math.max(0, Math.min(p.spare, p.truppe - guardia))
            : p.mobili;
        const prov = survey(player);
        const ciclo3 = Math.floor((R().turn() - 1) / 10) >= 2;
        // Dal ciclo III la colonna può fare UN balzo a catena: il grosso delle
        // retrovie fino alla provincia propria più vicina alla punta.
        if (ciclo3 && !player.tipoSpostamento) {
            const fonte = prov.map(p => ({ p, n: partenti(p) }))
                .filter(x => x.n >= CHAIN_MIN).sort((a, b) => b.n - a.n)[0];
            if (fonte) {
                const dFrom = dist.has(fonte.p.id) ? dist.get(fonte.p.id) : Infinity;
                let meta = null;
                ownReach(player, fonte.p.id).forEach(id => {
                    if (E().areLandAdjacent(fonte.p.id, id)) return;
                    const d = dist.has(id) ? dist.get(id) : Infinity;
                    if (d < dFrom && (!meta || d < meta.d)) meta = { id, d };
                });
                if (meta) {
                    const n = Math.min(fonte.n, roomAt(meta.id));
                    if (n >= CHAIN_MIN) return { fromId: fonte.p.id, toId: meta.id, n };
                }
            }
        }
        const capA = ciclo3 ? MOVE_A_CAP : Infinity;
        let best = null;
        prov.forEach(p => {
            const via = partenti(p);
            if (via < 1) return;
            const dFrom = dist.has(p.id) ? dist.get(p.id) : Infinity;
            GA().ownAdjacent(player, p.id).forEach(n => {
                const dTo = dist.has(n) ? dist.get(n) : Infinity;
                if (!(dTo < dFrom)) return;                 // si marcia solo in avanti
                const quanti = Math.min(via, roomAt(n), capA);
                if (quanti < 1) return;
                // Il grosso per primo; a parità di uomini, il passo più avanzato.
                const punti = quanti * 10 - dTo;
                if (!best || punti > best.punti) best = { fromId: p.id, toId: n, n: quanti, punti };
            });
        });
        return best;
    }

    const MOVE_A_CAP = 5;      // uomini per spostamento fra confinanti, dal ciclo III
    const CHAIN_MIN = 6;       // sotto, la catena non vale: bastano le mosse da cinque

    // Le province mie raggiungibili da `fromId` camminando solo sul mio territorio
    // (lo stesso conto di game-actions.ownReachable, che non è esposto).
    function ownReach(player, fromId) {
        const mie = new Set(E().ownedPaths(player.name).map(p => p.id));
        const visti = new Set([fromId]);
        const coda = [fromId];
        for (let i = 0; i < coda.length; i++) {
            E().landNeighbors(coda[i]).forEach(n => {
                if (mie.has(n) && !visti.has(n)) { visti.add(n); coda.push(n); }
            });
        }
        visti.delete(fromId);
        return visti;
    }

    // LO SPOSTAMENTO A CATENA (dal ciclo III): il grosso delle retrovie, in un
    // colpo solo, dove serve davvero — la Capitale sotto guardia, il confine più
    // scoperto, la soglia di un obiettivo, la punta di lancia. È esclusivo (chiude
    // gli spostamenti del turno), quindi vale solo se porta almeno CHAIN_MIN
    // uomini e la meta non è una confinante (lì basta una mossa da cinque, e il
    // motore la tratterebbe come tale).
    function chainMovePlan(player, s, st, og, prov, partenti, guardia, cap) {
        const fonte = prov
            .filter(p => !p.fronte || (cap && p.id === cap.id))
            .map(p => ({ p, n: partenti(p) }))
            .filter(x => x.n >= CHAIN_MIN)
            .sort((a, b) => b.n - a.n)[0];
        if (!fonte) return null;
        const mete = [];
        if (cap && cap.id !== fonte.p.id && troopsAt(cap.id) < guardia) {
            mete.push({ id: cap.id, manca: guardia - troopsAt(cap.id) });
        }
        prov.filter(p => p.scoperta > 0 && p.id !== fonte.p.id)
            .sort((a, b) => b.scoperta - a.scoperta)
            .forEach(p => mete.push({ id: p.id, manca: p.scoperta }));
        if (og && og.garrisonNeeds) {
            og.garrisonNeeds.forEach((min, id) => {
                const m = min - troopsAt(id);
                if (m > 0 && id !== fonte.p.id) mete.push({ id, manca: m });
            });
        }
        const lancia = spearhead(player, s, st, og, prov.filter(p => p.fronte));
        if (lancia && lancia.id !== fonte.p.id) mete.push({ id: lancia.id, manca: Infinity });
        const raggiungibili = ownReach(player, fonte.p.id);
        for (const m of mete) {
            if (!raggiungibili.has(m.id) || E().areLandAdjacent(fonte.p.id, m.id)) continue;
            const n = Math.min(fonte.n, m.manca, roomAt(m.id));
            if (n >= CHAIN_MIN) return { fromId: fonte.p.id, toId: m.id, n };
        }
        return null;
    }

    // IL RINFORZO A STAFFETTA (regola dell'utente, 2026-12-12): un esercito
    // fermo in un angolo del regno — tipicamente la Capitale, dove si accumula
    // la guardia in eccesso — non si muoveva MAI se non toccava già il fronte:
    // `retro` sceglie una sola provincia interna (la più piena) e la sposta solo
    // se è adiacente al fronte o alla punta di lancia, quindi un esercito a due
    // o più passi dal bersaglio restava fermo per sempre, anche con una vendetta
    // già riconosciuta (spearhead) come bersaglio preferito. Come la colonna
    // della dottrina (marchMove: BFS sulle distanze), ma per QUALUNQUE regno:
    // ogni turno, la provincia con più uomini in esubero fa un passo verso il
    // vicino proprio che avvicina di più alla punta di lancia — non serve più
    // che la singola provincia più piena sia già al confine.
    function relayMove(player, s, st, og, prov, partenti) {
        const lancia = spearhead(player, s, st, og, prov.filter(p => p.fronte));
        if (!lancia) return null;
        const dist = landDistancesFrom(lancia.id);
        let best = null;
        prov.forEach(p => {
            const via = partenti(p);
            if (via < 1) return;
            const dFrom = dist.has(p.id) ? dist.get(p.id) : Infinity;
            if (dFrom === 0) return;             // è già la provincia di lancio
            GA().ownAdjacent(player, p.id).forEach(n => {
                const dTo = dist.has(n) ? dist.get(n) : Infinity;
                if (!(dTo < dFrom)) return;       // si marcia solo in avanti
                const quanti = Math.min(via, roomAt(n));
                if (quanti < 1) return;
                if (!best || via > best.via) best = { fromId: p.id, toId: n, n: quanti, via };
            });
        });
        return best;
    }

    function movePlan(player, s, st, og) {
        const prov = survey(player);
        const cap = st ? st.cap : R().getCapitalPathFor(player);
        // Guardia che tiene conto dell'invasore: se preme sulla Capitale, l'ultimo
        // spostamento del turno serve a rinforzarla, non a portare truppe al fronte
        // offensivo.
        const guardia = capitalGuard(player, s, st, cap);

        // Dalla CAPITALE non si sguarnisce: quel che eccede la guardia voluta è
        // tutto ciò che può partire. Senza questo la Capitale finiva scelta come
        // "retrovia" — è la provincia più interna, quindi quasi mai sul fronte —
        // e restava con 1 uomo: la Popolarità, il raccolto e la partita stanno
        // tutti lì dentro. Dalle altre parte quel che eccede il presidio
        // anti-razzia (`mobili`), non il presidio minimo del §5.
        const partenti = p => (cap && p.id === cap.id)
            ? Math.max(0, Math.min(p.spare, p.truppe - guardia))
            : p.mobili;

        // DAL CICLO III lo spostamento cambia (game-actions.finalMove): o UNO a
        // catena attraverso il proprio territorio, senza limite di uomini, o fino a
        // tre fra confinanti da al massimo cinque uomini. Il bot ne faceva sempre
        // uno solo e senza tetto, e con più di cinque uomini il motore lo
        // rifiutava: dal turno 21 i bot non spostavano più niente, e le retrovie
        // restavano piene di uomini fermi. La catena si usa per portare il grosso
        // dove serve; le mosse da cinque per i ritocchi.
        const ciclo3 = Math.floor((R().turn() - 1) / 10) >= 2;
        const capA = ciclo3 ? MOVE_A_CAP : Infinity;
        if (ciclo3 && !player.tipoSpostamento) {
            const catena = chainMovePlan(player, s, st, og, prov, partenti, guardia, cap);
            if (catena) return catena;
        }

        const retro = prov.filter(p => !p.fronte && partenti(p) > 0)
            .sort((a, b) => partenti(b) - partenti(a))[0];
        if (!retro) return null;
        const quanti = n => Math.min(n, capA);

        // Priorità allo spostamento verso la Capitale finché la guardia è sotto
        // quota: un turno di Popolarità bassa costa più di una provincia difesa
        // male. Ed è l'ULTIMA occasione del turno per arrivarci — al primo turno
        // le reclute sono zero (il malus se le mangia) e questo spostamento è
        // l'unico modo di riempire la guardia.
        if (cap && cap.id !== retro.id && troopsAt(cap.id) < guardia &&
            GA().ownAdjacent(player, retro.id).has(cap.id)) {
            const n = quanti(Math.min(partenti(retro), guardia - troopsAt(cap.id), roomAt(cap.id)));
            if (n > 0) return { fromId: retro.id, toId: cap.id, n };
        }

        // Poi le porte lasciate aperte: le razzie si risolvono a fine giro, quindi
        // questo spostamento è l'ULTIMA occasione per chiudere un confine che una
        // terra di nessuno può prendersi. Un attacco appena vinto lascia spesso
        // la provincia di partenza con un uomo solo: è qui che si rimedia.
        const scoperta = prov.filter(p => p.scoperta > 0 && p.id !== retro.id)
            .sort((a, b) => b.scoperta - a.scoperta)[0];
        if (scoperta && GA().ownAdjacent(player, retro.id).has(scoperta.id)) {
            const n = quanti(Math.min(partenti(retro), scoperta.scoperta, roomAt(scoperta.id)));
            if (n > 0) return { fromId: retro.id, toId: scoperta.id, n };
        }

        // OBIETTIVI (§10): la provincia con la lacuna più grande verso una soglia
        // richiesta (un'oste da radunare, un avamposto da tenere) si rinforza
        // prima del fronte generico — è la stessa priorità di deployPlan, qui
        // per l'ultimo movimento del turno.
        if (og && og.garrisonNeeds && og.garrisonNeeds.size) {
            let target = null, manca = 0;
            og.garrisonNeeds.forEach((min, id) => {
                const m = min - troopsAt(id);
                if (m > manca) { manca = m; target = id; }
            });
            if (target && target !== retro.id && GA().ownAdjacent(player, retro.id).has(target)) {
                const n = quanti(Math.min(partenti(retro), manca, roomAt(target)));
                if (n > 0) return { fromId: retro.id, toId: target, n };
            }
        }

        // Le retrovie alimentano la PUNTA DI LANCIA, se le confina: è lì che si
        // prepara il prossimo attacco (spearhead, come lo schieramento).
        const vicine = GA().ownAdjacent(player, retro.id);
        const lancia = spearhead(player, s, st, og, prov.filter(p => p.fronte));
        if (lancia && lancia.id !== retro.id && vicine.has(lancia.id)) {
            const n = quanti(Math.min(partenti(retro), roomAt(lancia.id)));
            if (n > 0) return { fromId: retro.id, toId: lancia.id, n };
        }

        const fronte = prov.filter(p => p.fronte)
            .sort((a, b) => (b.minaccia - b.truppe) - (a.minaccia - a.truppe))[0];
        if (fronte && fronte.id !== retro.id && GA().ownAdjacent(player, retro.id).has(fronte.id)) {
            const n = quanti(Math.min(partenti(retro), roomAt(fronte.id)));
            if (n > 0) return { fromId: retro.id, toId: fronte.id, n };
        }

        // NESSUNA delle mosse dirette sopra ha funzionato perché la provincia
        // più piena non confina col fronte: la staffetta la avvicina comunque
        // un passo, invece di lasciarla ferma per il resto della partita.
        const staffetta = relayMove(player, s, st, og, prov, partenti);
        return staffetta ? { fromId: staffetta.fromId, toId: staffetta.toId, n: quanti(staffetta.n) } : null;
    }

    // ---------- DIPLOMAZIA (§Diplomazia) ----------
    // I bot fanno diplomazia "per bisogno" (regola dell'utente): non tessono reti
    // per il gusto di farlo, ma comprano pace quando un fronte scotta e accettano
    // i patti che convengono. La lealtà è nell'attacco: `bestAttack` non colpisce
    // un partner se non tradendo, e tradisce solo secondo il carattere
    // (`s.tradimento`). Qui restano proposte e risposte.
    function kingdomStrength(p) {
        return E().ownedPaths(p.name).reduce((n, pt) => n + E().countPiece(pt, 'soldato'), 0);
    }
    function botBorders(player, other) {
        return E().ownedPaths(player.name).some(pt =>
            E().landNeighbors(pt.id).some(n => ownerAt(n) === other.name));
    }
    // Un vicino-regno più DEBOLE che confina con me è una preda: un bot aggressivo
    // (pesoGiocatori alto) preferisce mangiarselo piuttosto che firmarci la pace.
    function isJuicyPrey(player, s, other) {
        return botBorders(player, other) &&
            (s.pesoGiocatori || 1) >= 1 &&
            kingdomStrength(other) < kingdomStrength(player) * 0.8;
    }
    function pendingBetween(player, other) {
        return (other.pattiProposte || []).some(o => String(o.da) === String(player.id)) ||
               (player.pattiProposte || []).some(o => String(o.da) === String(other.id));
    }
    // ---------- LA GUERRA È LA REGOLA, LA DIPLOMAZIA L'ECCEZIONE ----------
    // (regola dell'utente: "essendo un gioco di guerra, si deve fare la guerra").
    // Un'IA non manda araldi di alleanza a chiunque incontri. Tre muri, in ordine:
    //   1. LA FEDE. Fra famiglie diverse non si firma niente — né si chiede né si
    //      accetta. Gli unici patti che scavalcano la fede sono quelli stretti da
    //      un EVENTO (le crociate: ctx.pact in game-actions, che non passa di qui).
    //   2. LA DOTTRINA (js/doctrines.js). Un nemico dichiarato non si tratta mai;
    //      un amico storico si tratta sempre, fede o no.
    //   3. IL BISOGNO, e solo quello. Si compra pace da chi al confine è più forte
    //      di noi, non da chiunque passi; e mai oltre PACT_MAX patti in essere —
    //      un regno che ha firmato con mezzo mondo non fa più guerra a nessuno.
    const PACT_MAX = 3;           // patti attivi al massimo (l'amico di dottrina è a parte)
    const PACT_FAITH_AGE = 5;     // dopo quanti turni di vita si cerca la pace coi correligionari
    const WAR_STALL_TURNS = 2;    // turni senza conquiste che rendono una guerra "in stallo"
    const PACT_NEED = 1.2;        // quanto più forte dev'essere il fronte per comprarne la pace
    const PACT_MIN_THREAT = 4;    // sotto questo, la minaccia non vale un araldo

    // La FAMIGLIA di fede di un regno: quella della sua Capitale (§Religione).
    // Senza Capitale — un regno appena nato, o che l'ha appena persa — vale la
    // fede DICHIARATA dalla dottrina, e in ultimo la fede della maggioranza delle
    // sue province: un impero non diventa apolide perché gli hanno preso il seggio.
    function faithFamilyOf(player) {
        if (typeof Religions === 'undefined' || !player) return null;
        const fede = R().stateReligionOf ? R().stateReligionOf(player) : null;
        if (fede) return Religions.familyOf(fede);
        const dichiarata = DOC() ? DOC().faithOf(doctrineOf(player)) : null;
        if (dichiarata) return dichiarata;
        const conta = new Map();
        E().ownedPaths(player.name).forEach(p => {
            const f = Religions.familyOf(E().religion(p));
            if (f) conta.set(f, (conta.get(f) || 0) + 1);
        });
        let best = null;
        conta.forEach((n, f) => { if (!best || n > best.n) best = { f, n }; });
        return best ? best.f : null;
    }

    // Si può anche solo PARLARE di patti con questo regno?
    function canDealWith(player, other) {
        if (!player || !other) return false;
        const mio = doctrineOf(player), suo = doctrineOf(other);
        if (DOC()) {
            // Chi non firma NIENTE con nessuno (l'Orda) chiude la porta prima di
            // qualunque conto: non c'è fede, amicizia o bisogno che la riapra.
            if (DOC().signsNothing(mio) || DOC().signsNothing(suo)) return false;
            const miaFede = faithFamilyOf(player), suaFede = faithFamilyOf(other);
            // La dottrina prima di tutto: una fede nemica chiude la porta anche a
            // chi la fede generica lascerebbe passare, e viceversa un amico
            // storico la tiene aperta comunque.
            if (DOC().blocksFaith(mio, suaFede) || DOC().blocksFaith(suo, miaFede)) return false;
            if (DOC().isEnemy(mio, other.name) || DOC().isEnemy(suo, player.name)) return false;
            if (DOC().isFriend(mio, other.name) || DOC().isFriend(suo, player.name)) return true;
            if (!miaFede || !suaFede) return true;   // fede ignota: non s'inventa un muro
            return miaFede === suaFede;
        }
        const a = faithFamilyOf(player), b = faithFamilyOf(other);
        return (!a || !b) ? true : a === b;
    }
    // Un'amicizia di dottrina basta che la dichiari UNA delle due parti: la
    // La Spagna non ha dottrina, ma il Portogallo la nomina amica, e deve poter
    // firmare con lei anche se agli occhi della Spagna è solo un vicino debole
    // (regola dell'utente: "i portoghesi accetteranno patti con la Spagna").
    function isDoctrineFriend(player, other) {
        if (!DOC() || !player || !other) return false;
        return DOC().isFriend(doctrineOf(player), other.name) ||
               DOC().isFriend(doctrineOf(other), player.name);
    }

    // IL RANCORE CHIUDE LA PACE: con chi tiene ancora una provincia preziosa che ci
    // ha strappato non si firma — prima la si riprende (bestAttack ne fa un premio).
    function holdsGrudge(player, other) {
        return (player.rancore || []).some(g =>
            g && g.chi === other.name && (g.peso || 0) >= 1 && ownerAt(g.prov) === other.name);
    }
    // Una GUERRA IN STALLO con un vicino: ci si è attaccati a vicenda di recente e
    // negli ultimi turni nessuno dei due ha preso niente all'altro. È il momento in
    // cui, nella partita vera, i giocatori firmavano la non belligeranza (Rus' e
    // Polonia, Bulgaria e Ungheria, Rus' e Selgiuchidi: due-quattro turni di colpi
    // e poi la pace).
    function warStalled(player, other) {
        const now = R().turn();
        const recenti = (lista, chi) => (lista || []).filter(a => a && a.chi === chi && now - (a.turno || 0) <= RETAKE_TURNS);
        const daLui = recenti(player.aggressioni, other.name);
        const daMe = recenti(other.aggressioni, player.name);
        if (!daLui.length || !daMe.length) return false;
        const fresche = daLui.concat(daMe).filter(a => a.esito === 'presa' && now - (a.turno || 0) < WAR_STALL_TURNS);
        return !fresche.length;
    }
    function aggressedRecently(player, other) {
        const now = R().turn();
        const da = (lista, chi) => (lista || []).some(a => a && a.chi === chi && now - (a.turno || 0) <= RETAKE_TURNS);
        return da(player.aggressioni, other.name) || da(other.aggressioni, player.name);
    }

    // Accetterebbe `player` un patto `tipo` offerto da `mitt`? Stessa domanda
    // sia che l'araldo sia già arrivato (diploAnswers) sia che sia solo la
    // RICHIESTA fatta a voce in chat (chatRequestMoves, regola dell'utente
    // 2026-12-12: "ai bot si applicano le stesse regole degli umani" — un bot
    // non deve dire sì in chat e no all'araldo, o viceversa).
    function wouldAcceptPact(player, s, mitt, tipo, partnerCount) {
        if (!D() || !mitt || !E().ownedPaths(mitt.name).length) return false;
        if (!canDealWith(player, mitt)) return false;
        const partner = partnerCount != null ? partnerCount : D().partnersOf(player, R().players()).length;
        const amico = isDoctrineFriend(player, mitt);
        if (!amico && partner >= (s.pattiMax || PACT_MAX)) return false;
        // Il rancore chiude la porta, salvo che chi propone ci schiacci: allora
        // la pace è necessità, non perdono.
        if (!amico && holdsGrudge(player, mitt) &&
            kingdomStrength(mitt) < kingdomStrength(player) * 1.3) return false;
        // DIFFICILE (risposta 20): chi ci ha attaccato non ha pace per 5 turni,
        // o finché non abbiamo ripreso il nostro — salvo che ci schiacci.
        // Con chi ci tiene la Capitale o una Città, mai: schiacciati o no.
        if (!amico && isHard(player) && lostProvinces(player).some(x => x.peso >= 2 && ownerAt(x.id) === mitt.name)) return false;
        if (!amico && isHard(player) && hardGrudge(player, mitt) &&
            kingdomStrength(mitt) < kingdomStrength(player) * 2.5) return false;
        if (amico) return true;
        // DIFFICILE: chi ha già la pace con mezzo mondo non ne ottiene altra, se
        // no basta un giro di araldi per non avere più frontiere.
        if (isHard(player) && D().partnersOf(mitt, R().players()).length >= HARD.AMICI_MAX) return false;
        const preda = isJuicyPrey(player, s, mitt);
        const forte = kingdomStrength(mitt) >= kingdomStrength(player) * 0.6;
        const alleanza = D().costsPrestige(tipo);
        // IL CARATTERE: il Guerrafondaio non concede alleanze e firma la non
        // belligeranza solo con chi è più forte di lui; il Chiuso le alleanze
        // le stringe solo con gli amici di dottrina; il Chiuso e il Mercante
        // la pace leggera la accettano sempre.
        if (alleanza) return s.alleanze === 'forti' ? (!preda && forte) : false;
        if (s.diplomazia === 'nessuna') return kingdomStrength(mitt) >= kingdomStrength(player) * 1.2;
        if (s.diplomazia === 'pace') return true;
        return !preda;
    }

    // Risposte agli araldi arrivati: si accettano i patti che convengono, e solo
    // da chi si può trattare — la logica vera è in wouldAcceptPact, qui solo il
    // giro sulla casella.
    function diploAnswers(player, s) {
        if (!D()) return [];
        const partner = D().partnersOf(player, R().players()).length;
        return (player.pattiProposte || []).slice().map(off => {
            const mitt = R().players().find(p => p.id === off.da);
            // Scioglimento concordato di un'alleanza: il bot lo concede, tranne
            // all'amico di dottrina (quello che cerca di sua scelta).
            const accetta = off.sciogli
                ? !!mitt && !isDoctrineFriend(player, mitt)
                : wouldAcceptPact(player, s, mitt, off.tipo, partner);
            return { id: off.id, kind: accetta ? 'accept' : 'decline' };
        });
    }

    // Un solo araldo per turno, e solo per due ragioni.
    //   L'AMICO DI DOTTRINA: l'unico patto che un regno cerca senza esservi
    //   costretto (i Selgiuchidi si alleano coi Persiani, il Portogallo firma
    //   la non belligeranza con la Spagna).
    //   LA PAURA: un fronte dove il vicino è nettamente più forte di noi. Non "un
    //   vicino armato" — uno che ci schiaccia: la pace si compra quando serve, se
    //   no si combatte.
    function diploProposals(player, s) {
        if (!D()) return null;
        const doc = doctrineOf(player);
        // L'amico di dottrina: il patto lo dice la dottrina, anche uno per amico
        // (`pattiAmici`: la Bulgaria cerca l'alleanza con la Rus' e la non
        // belligeranza coi Bizantini).
        if (doc && (doc.pattoAmico || doc.pattiAmici)) {
            const tipoPer = nome => (doc.pattiAmici && doc.pattiAmici[nome]) || doc.pattoAmico || null;
            const amico = (doc.amici || [])
                .map(n => R().players().find(p => p.name === n))
                .find(p => p && tipoPer(p.name) && E().ownedPaths(p.name).length &&
                    !D().pactsWith(player, p.id).some(x => x.tipo === tipoPer(p.name)) && !pendingBetween(player, p) &&
                    !(GA().pactRefusedRecently && GA().pactRefusedRecently(p, player.id, tipoPer(p.name))));
            if (amico) return { toId: amico.id, tipo: tipoPer(amico.name) };
        }
        if (D().partnersOf(player, R().players()).length >= (s.pattiMax || PACT_MAX)) return null;

        // I popoli marinai cercano l'intesa con lo straniero appena lo conoscono.
        if (doc && doc.marinai) {
            const ospite = R().players().find(p => p.id !== player.id && straniero(p) &&
                E().ownedPaths(p.name).length && inContatto(player, p) && canDealWith(player, p) &&
                !D().grantsNonAggression(player, p) && !pendingBetween(player, p) && !holdsGrudge(player, p) &&
                !(GA().pactRefusedRecently && GA().pactRefusedRecently(p, player.id, 'nonBelligeranza')));
            if (ospite) return { toId: ospite.id, tipo: 'nonBelligeranza' };
        }

        // Per ogni regno confinante: quanto è forte LUI sul confine e quanto siamo
        // forti NOI di fronte a lui.
        const fronti = new Map();
        E().ownedPaths(player.name).forEach(pt => {
            const mia = E().countPiece(pt, 'soldato');
            E().landNeighbors(pt.id).forEach(n => {
                const owner = ownerAt(n);
                if (!owner || owner === player.name) return;
                const other = R().players().find(p => p.name === owner);
                if (!other) return;   // neutrale: non si tratta
                if (isHard(player) && hardGrudge(player, other)) return;   // risposta 20: niente araldi a chi ci ha colpito
                const forza = GR().spendableTroops(E().countPiece(pathOf(n), 'soldato'));
                const f = fronti.get(other.id) || { minaccia: 0, mia: 0 };
                f.minaccia = Math.max(f.minaccia, forza);
                f.mia = Math.max(f.mia, mia);
                fronti.set(other.id, f);
            });
        });
        let target = null, best = 0;
        fronti.forEach((f, id) => {
            const other = R().players().find(p => p.id === id);
            if (!other) return;
            if (f.minaccia < PACT_MIN_THREAT) return;           // minaccia trascurabile
            if (f.minaccia < f.mia * PACT_NEED) return;         // reggo il confine: si combatte
            if (!canDealWith(player, other)) return;            // fede o dottrina: non si tratta
            if (D().grantsNonAggression(player, other)) return; // già in pace
            if (pendingBetween(player, other)) return;          // araldo già in viaggio
            // Ci ha appena detto di no: non si insiste a ogni turno (cooldown in
            // game-actions). Senza, la stessa proposta tornava 2-3 volte dopo un
            // rifiuto — il bug dell'araldo dell'utente.
            if (GA().pactRefusedRecently && GA().pactRefusedRecently(other, player.id, 'nonBelligeranza')) return;
            if (isJuicyPrey(player, s, other)) return;          // preferisco attaccarlo
            if (f.minaccia > best) { best = f.minaccia; target = other; }
        });
        if (target) return { toId: target.id, tipo: 'nonBelligeranza' };
        // Il Guerrafondaio chiede la pace solo per paura (qui sopra), mai per altro.
        if (s.diplomazia === 'nessuna') return null;

        // Le altre due ragioni per cui i GIOCATORI firmano, nell'ordine:
        //   LA GUERRA IN STALLO — ci si è colpiti a vicenda e nessuno avanza più;
        //   LA FEDE VICINA — un correligionario al confine, nessuna offesa recente
        //     fra noi, e un altro fronte su cui spendere gli uomini: la pace su un
        //     fianco è un esercito libero sull'altro.
        // Il rancore le blocca entrambe (holdsGrudge): prima si riprende il torto.
        const eta = R().turn() - (player.nato || 1);
        const libero = other => other && canDealWith(player, other) &&
            !D().grantsNonAggression(player, other) && !pendingBetween(player, other) &&
            !holdsGrudge(player, other) &&
            !(GA().pactRefusedRecently && GA().pactRefusedRecently(other, player.id, 'nonBelligeranza'));
        const vicini = Array.from(fronti.keys()).map(id => R().players().find(p => p.id === id)).filter(libero);
        const stallo = vicini.find(o => warStalled(player, o));
        if (stallo) return { toId: stallo.id, tipo: 'nonBelligeranza' };
        // Il Chiuso e il Mercante offrono la pace a ogni vicino con cui possono
        // trattare, senza aspettare né fede vicina né un altro fronte: la pace è
        // il loro modo di stare al mondo. Prima il più forte.
        if (s.diplomazia === 'pace') {
            const vicino = vicini.slice().sort((a, b) => kingdomStrength(b) - kingdomStrength(a))[0];
            return vicino ? { toId: vicino.id, tipo: 'nonBelligeranza' } : null;
        }
        if (eta < PACT_FAITH_AGE) return null;
        const mia = faithFamilyOf(player);
        if (!mia) return null;
        // Un altro fronte: un confine con una terra di nessuno o con un regno
        // diverso da quello con cui si firma.
        const altroFronte = o => E().ownedPaths(player.name).some(pt =>
            E().landNeighbors(pt.id).some(n => { const w = ownerAt(n); return w !== player.name && w !== o.name; }));
        const fratello = vicini
            .filter(o => faithFamilyOf(o) === mia && !aggressedRecently(player, o) &&
                !isJuicyPrey(player, s, o) && altroFronte(o))
            .sort((a, b) => kingdomStrength(b) - kingdomStrength(a))[0];
        return fratello ? { toId: fratello.id, tipo: 'nonBelligeranza' } : null;
    }

    // ============================================================
    // IL RAPPORTO PESA SULL'ATTACCO — MA LA STORIA PESA DI PIÙ
    // (regola dell'utente: "l'IA può combinare i propri obiettivi storici con lo
    // stato di amicizia. Ma i mongoli attaccheranno la Russia anche se ci hanno
    // scambiato qualcosa, e lo stesso vale per i Selgiuchidi contro i cristiani e
    // i bizantini").
    //
    // Il livello di rapporto (Diplomacy.standing, l'unica formula) entra nel
    // punteggio d'attacco come un MOLTIPLICATORE: si colpisce meno volentieri chi
    // ha la tua stessa fede, chi ti manda carovane, chi ti ha mandato uomini al
    // fronte; più volentieri chi ti ha già strappato province o rotto la parola.
    // Non è un divieto — un bottino grosso vince comunque — ed è il pezzo che
    // mancava perché la diplomazia si vedesse anche fuori dai patti firmati.
    //
    // LA DEROGA È IL PUNTO: sul BINARIO STORICO il rapporto non conta niente. Un
    // nemico DICHIARATO dalla dottrina (`nemici`) e una META della dottrina
    // (`mete`, che per l'Orda sono le tappe della marcia) si attaccano allo stesso
    // modo qualunque cosa sia successo fra i due regni. Un'orda che si ferma
    // davanti alla Rus' perché ci ha fatto commercio non arriva in Europa, e i
    // Selgiuchidi che risparmiano Bisanzio non fanno la storia che devono fare.
    //
    // Il CARATTERE modula quanto pesa: chi tradisce facilmente (predone,
    // opportunista) bada poco ai buoni rapporti; un costruttore ci bada molto.
    // Si riusa `s.tradimento`, che è già la scala della slealtà — un secondo
    // numero per profilo direbbe la stessa cosa con un altro nome.
    const REL_WEIGHT = 0.6;      // quanto un rapporto ottimo raffredda l'attacco
    const REL_SPITE  = 0.35;     // quanto un rapporto pessimo lo scalda

    function standingWith(player, other, cache) {
        if (!D() || !other) return 0;
        const k = other.name;
        if (!cache.has(k)) cache.set(k, GA().relationOf(player, other).score);
        return cache.get(k);
    }

    // Il moltiplicatore da applicare al punteggio d'attacco. 1 = il rapporto non
    // dice niente (bersaglio neutrale, nessun precedente, oppure la deroga
    // storica).
    function relationFactor(player, s, doc, t, cache) {
        if (!t.owner || t.owner === 'Neutrale') return 1;     // le terre di nessuno non hanno diplomazia
        // GUERRA DICHIARATA: il nemico di guerra è il bersaglio preferito; chi si
        // è appena arreso a noi non si tocca (costerebbe prestigio).
        const nemico = R().players().find(p => p.name === t.owner);
        if (nemico) {
            if (surrenderedTo(player, nemico)) return 0.05;
            if (atWarWith(player, nemico)) return WAR_TARGET_BONUS;
        }
        // LA DEROGA STORICA: il binario passa sopra il rapporto.
        if (doc && (DOC().isEnemy(doc, t.owner) || DOC().isMeta(doc, t.id) || guardedArea(player, doc, t))) return 1;
        const other = R().players().find(p => p.name === t.owner);
        if (!other) return 1;
        const rel = standingWith(player, other, cache);
        if (!rel) return 1;
        if (rel > 0) {
            const cura = REL_WEIGHT * (1 - (s.tradimento || 0) * 0.6);
            return Math.max(0.25, 1 - cura * (rel / 100));
        }
        return 1 + REL_SPITE * (-rel / 100);
    }

    // ============================================================
    // GUERRA DICHIARATA (docs/regole/DIPLOMAZIA_FEDE.md § Guerra, js/wars.js)
    //
    // Il bot la usa col suo carattere, contando solo le forze in campo (soldati
    // dei regni schierati, ritirati esclusi):
    //   DICHIARA   solo il Guerrafondaio (e chi ha un nemico di dottrina): a un
    //              vicino senza patti, molto più debole. Una guerra da capo alla volta.
    //   SI SCHIERA dal lato che vince largo, con un capo con cui può trattare;
    //              mai contro un amico o un regno con cui ha un patto (il
    //              Guerrafondaio sì, se il nemico è una preda).
    //   ULTIMATUM  da aggredito: risponde sempre al primo turno — accetta se
    //              regge, altrimenti paga 300 (resa protetta). Mai il silenzio.
    //   PACE       da capo, nei primi 2 turni: la propone/accetta se non vince.
    //   RESA       da capo, quando è schiacciato: meglio pagare ora che dopo.
    //   RITIRO     da alleato, quando il proprio lato sta perdendo.
    // Un'azione di guerra per turno, come gli araldi.
    // ============================================================
    const W = () => root.Wars;
    const WAR_TARGET_BONUS = 1.35;   // quanto più volentieri si colpisce il nemico di guerra
    const WAR_DECLARE_RATIO = 1.8;   // quanto più forte del bersaglio per dichiarare
    const WAR_JOIN_RATIO = 1.25;     // margine del lato scelto (con me dentro) sull'altro
    const WAR_MAX_JOINED = 2;        // guerre aperte al massimo, da capo o da alleato
    const WAR_SURRENDER = { espansione: 0.5, costruttore: 0.6, opportunista: 0.65, predone: 0.35 };

    function warsOn() { return !!(W() && GA() && GA().openWars); }
    function atWarWith(player, other) {
        if (!warsOn()) return false;
        return GA().openWars().some(w => {
            const a = W().sideOf(w, player.id), b = W().sideOf(w, other.id);
            if (!a || !b || a === b) return false;
            return W().memberOf(w, player.id).ritiro == null && W().memberOf(w, other.id).ritiro == null;
        });
    }
    function surrenderedTo(player, other) {
        if (!warsOn() || !GA().allWars) return false;
        const t = R().turn();
        // Il riscatto pagato d'ufficio (silenzio) non protegge: colpirlo è gratis.
        return GA().allWars().some(w => w.fine && !w.fine.bianca && w.fine.vince && !w.fine.silenzio &&
            t <= w.fine.turno + W().RESA_TURNS &&
            W().sideOf(w, player.id) === w.fine.vince && W().sideOf(w, other.id) === W().other(w.fine.vince));
    }
    function sideStrength(w, lato, extra) {
        let n = W().members(w, lato).filter(m => m.ritiro == null && W().entered(m)).reduce((tot, m) => {
            const p = R().players().find(x => String(x.id) === String(m.id));
            return tot + (p ? kingdomStrength(p) : 0);
        }, 0);
        if (extra) n += kingdomStrength(extra);
        return n;
    }
    function hasPactWith(player, other) {
        return !!(D() && (D().pactsWith(player, other.id).length || D().pactsWith(other, player.id).length));
    }
    function playerById(id) { return R().players().find(p => String(p.id) === String(id)) || null; }

    // QUANTO RINFORZARE IL FRONTE DI GUERRA (regola dell'utente, 2026-12-12): se
    // il primo pronostico contro un nemico di guerra dichiarata non passa la
    // soglia del carattere, il regno non resta fermo — cerca quanti uomini IN
    // PIÙ, nella provincia di confine, basterebbero a farla passare, e li chiede
    // come reclute prima della punta di lancia generica. Un tetto ragionevole
    // (il doppio dei difensori, comunque mai più del pool o dello spazio) evita
    // di buttarci dentro tutto il regno se il bersaglio è semplicemente troppo
    // forte: lì il bot rinuncia, non si impoverisce per niente.
    function warFrontBoost(player, s, og, pool) {
        if (!pool || !warsOn()) return null;
        const nemici = new Set(R().players()
            .filter(o => o.name !== player.name && atWarWith(player, o))
            .map(o => o.name));
        if (!nemici.size) return null;
        const cap = R().getCapitalPathFor(player);
        let best = null;
        survey(player).forEach(p => {
            if (cap && p.id === cap.id) return;   // la guardia della Capitale ha già la sua regola
            GA().attackTargets(player, p.id).forEach(t => {
                if (t.viaMare || !t.owner || !nemici.has(t.owner)) return;
                const suolo = holdFloor(player, p.id, t.id);
                const attuali = Math.max(0, troopsAt(p.id) - suolo);
                if (winProb(attuali, t, p.id) >= s.soglia) return;    // ci riesce già
                const tetto = Math.min(pool, roomAt(p.id), Math.max(4, (t.troops || 0) * 2));
                let serve = 0;
                for (let add = 1; add <= tetto; add++) {
                    if (winProb(attuali + add, t, p.id) >= s.soglia) { serve = add; break; }
                }
                if (!serve) return;    // nemmeno il massimo ragionevole basta: non ci si prova
                const premio = objectiveAttackWeight(og, t.id) + grudgeAgainst(player, t.id) * 1.5 + 1;
                if (!best || premio > best.premio || (premio === best.premio && serve < best.serve)) {
                    best = { id: p.id, serve, premio };
                }
            });
        });
        return best;
    }

    function warPlan(player, s) {
        if (!warsOn()) return null;
        // `strategyOf` torna l'OGGETTO, non la chiave: i confronti qui sotto non
        // scattavano mai e nessuno dichiarava guerra per carattere. Corretto nel
        // single player; online resta com'è finché l'utente non decide.
        const key = inSolitaria() ? strategyKey(player) : strategyOf(player);
        const t = R().turn();
        const mie = GA().warsOf(player);

        // 0. ULTIMATUM (regola dell'utente 2026-12-08): l'aggredito risponde
        // SEMPRE, al primo turno utile. Le tre strade:
        //  - ACCETTA: 300 in palio a testa, poi +100 a turno. Se ce la fa a
        //    reggere (forze del suo lato ≥ soglia di resa del carattere) combatte.
        //  - PAGA 300: è una resa, ma lo protegge (chi lo attacca entro 2 turni
        //    perde 2 prestigio). Se è schiacciato paga, anche a debito.
        //  - SILENZIO: costa gli stessi 300 senza protezione — mai.
        for (const w of mie) {
            if (!W().awaitingReply || !W().awaitingReply(w) || String(w.dif) !== String(player.id)) continue;
            const mio = sideStrength(w, 'B'), suo = sideStrength(w, 'A');
            const limite = WAR_SURRENDER[key] != null ? WAR_SURRENDER[key] : 0.5;
            // Accettare mette 300 + le quote sul piatto: chi non ha in cassa
            // nemmeno il riscatto vuole un margine in più per rischiarle.
            const povero = (player.monete || 0) < W().RANSOM;
            const soglia = povero ? Math.min(1, limite * 1.5) : limite;
            return { kind: mio >= suo * soglia ? 'accetta' : 'riscatto', warId: w.id };
        }

        // 0. PACE NEGOZIATA ricevuta: si guarda chi paga e quanto rispetto al
        //    bottino pieno, e quanto è forte il proprio lato.
        for (const w of mie) {
            const me = W().memberOf(w, player.id);
            const tr = w.trattato;
            if (!me.capo || !tr || String(tr.da) === String(player.id) || !W().treatySettlement) continue;
            const mio = sideStrength(w, me.lato), suo = sideStrength(w, W().other(me.lato));
            const forte = mio >= suo;
            let ok;
            if (tr.pagaLato === me.lato) {
                // Pago io: accetto se costa meno del bottino che rischio, tanto più se perdo.
                const pieno = W().treatyMax(w, me.lato, t);
                ok = tr.importo <= pieno * (forte ? 0.35 : 0.8);
            } else {
                // Incasso io: accetto se vale abbastanza del bottino che spero.
                const pieno = W().treatyMax(w, W().other(me.lato), t);
                ok = tr.importo >= pieno * (forte ? (key === 'predone' ? 0.8 : 0.6) : 0.3);
            }
            return { kind: ok ? 'trattatoSi' : 'trattatoNo', warId: w.id };
        }

        // 1. Da capo: pace bianca, poi pace negoziata, poi resa.
        for (const w of mie) {
            const me = W().memberOf(w, player.id);
            if (!me.capo) continue;
            const mio = sideStrength(w, me.lato), suo = sideStrength(w, W().other(me.lato));
            const altroCapo = W().leaderOf(w, W().other(me.lato));
            if (W().whitePeaceOpen(w, t)) {
                const proposta = w.paceDa != null && String(w.paceDa) === String(altroCapo);
                const soglia = key === 'predone' ? 0.8 : 1.1;      // il Guerrafondaio la vuole solo se sta male
                if (mio < suo * soglia && (proposta || w.paceDa == null)) return { kind: 'pace', warId: w.id };
            }
            const limite = WAR_SURRENDER[key] != null ? WAR_SURRENDER[key] : 0.5;
            // Sotto, ma non ancora alla resa: offre metà del bottino che rischia.
            // Una proposta per volta, e non subito dopo un rifiuto.
            const rif = w.trattatoRifiutato;
            const appenaRifiutato = rif && String(rif.da) === String(player.id) && t - rif.turno < 2;
            if (W().treatySettlement && !W().whitePeaceOpen(w, t) && mio < suo * 0.9 && !w.trattato && !appenaRifiutato) {
                const pieno = W().treatyMax(w, me.lato, t);
                const offerta = Math.round(pieno * (mio < suo * limite ? 0.7 : 0.5) / 10) * 10;
                if (offerta > 0) return { kind: 'trattato', warId: w.id, importo: offerta };
            }
            if (W().warTurns(w, t) >= 2 && mio < suo * limite) return { kind: 'resa', warId: w.id };
        }
        // 2. Da alleato: ritiro se il proprio lato è sotto.
        for (const w of mie) {
            const me = W().memberOf(w, player.id);
            if (me.capo || me.ritiro != null) continue;
            if (sideStrength(w, me.lato) < sideStrength(w, W().other(me.lato)) * 0.7) return { kind: 'ritiro', warId: w.id };
        }
        if (mie.length >= WAR_MAX_JOINED) return null;

        // 3. Schierarsi: il lato che vince largo, con un capo con cui si tratta.
        let best = null;
        GA().warJoinable(player).forEach(w => {
            ['A', 'B'].forEach(lato => {
                const capo = playerById(W().leaderOf(w, lato));
                const nemico = playerById(W().leaderOf(w, W().other(lato)));
                if (!capo || !nemico) return;
                if (isDoctrineFriend(player, nemico)) return;
                const preda = isJuicyPrey(player, s, nemico);
                if (hasPactWith(player, nemico) && !(preda && (s.tradimento || 0) >= 0.9)) return;
                const amico = isDoctrineFriend(player, capo) || hasPactWith(player, capo);
                const nemicoDoc = !!(DOC() && DOC().isEnemy(doctrineOf(player), nemico.name));
                const rancore = holdsGrudge(player, nemico);
                // Con un capo con cui non si tratta (fede, dottrina) ci si schiera
                // solo per interesse: il nemico è una preda, un nemico storico o
                // ci deve una provincia. Il nemico del mio nemico...
                if (!amico && !canDealWith(player, capo) && !(preda || nemicoDoc || rancore)) return;
                // Il Chiuso entra solo per un amico di dottrina; il Mercante per un alleato.
                if (key === 'costruttore' && !isDoctrineFriend(player, capo)) return;
                if (key === 'opportunista' && !amico) return;
                const mio = sideStrength(w, lato, player), suo = sideStrength(w, W().other(lato));
                if (mio < suo * WAR_JOIN_RATIO) return;
                const score = mio / Math.max(1, suo) + (amico ? 0.5 : 0) + (preda ? 0.5 : 0) +
                    (nemicoDoc ? 1 : 0) + (rancore ? 0.5 : 0);
                if (!best || score > best.score) best = { kind: 'schierati', warId: w.id, lato, score };
            });
        });
        if (best) return best;

        // 4. Dichiarare: Guerrafondaio, o un nemico di dottrina a portata.
        if (mie.some(w => W().memberOf(w, player.id).capo)) return null;
        const doc = doctrineOf(player);
        let preda = null;
        GA().warTargets(player).forEach(p => {
            if (!botBorders(player, p) || hasPactWith(player, p) || isDoctrineFriend(player, p)) return;
            const nemicoDoc = !!(DOC() && doc && DOC().isEnemy(doc, p.name));
            // DIFFICILE: la guerra si dichiara anche per riavere una Capitale o una Città.
            const sacrosanta = !!(s && s._hard) && lostProvinces(player).some(x => x.peso >= 2 && ownerAt(x.id) === p.name);
            if (key !== 'predone' && !isSuper(player) && !nemicoDoc && !sacrosanta) return;
            const ratio = kingdomStrength(player) / Math.max(1, kingdomStrength(p));
            if (ratio < (s && s._hard ? (sacrosanta ? 1.1 : isSuper(player) ? HARD.GUERRA_SUPER : HARD.GUERRA) : WAR_DECLARE_RATIO)) return;
            const score = ratio + (nemicoDoc ? 2 : 0) + (holdsGrudge(player, p) ? 1 : 0);
            if (!preda || score > preda.score) preda = { kind: 'dichiara', toId: p.id, score };
        });
        return preda;
    }

    // ============================================================
    // ALLEATI: CHIEDERE UOMINI E MANDARNE (§Diplomazia)
    //
    // È la parte dell'alleanza che si vede sulla mappa, e un bot non ha bisogno
    // di ragionamenti nuovi per usarla: sa già dov'è scoperto (survey.scoperta,
    // cioè quanto gli manca per reggere il pavimento §5.4/istinto di difesa) e sa
    // già quanti uomini gli avanzano (survey.mobili). Da lì:
    //   CHIEDE dove il confine cede, e lo chiede all'alleato che PUÒ arrivarci
    //     (un grido d'aiuto a chi non confina con quella provincia è rumore).
    //   MANDA quel che gli avanza DOPO gli attacchi: gli uomini che restano in
    //     casa a far niente valgono di più al fronte di un amico.
    // Uno per turno per parte, come gli araldi dei patti: due alleati che si
    // travasano truppe a ogni tornata sarebbero un solo esercito con due nomi.
    // ============================================================
    const HELP_KEEP = 2;     // uomini che restano comunque, oltre il pavimento

    function helpAskPlan(player) {
        if (!D() || !GA().helpOutbox) return null;
        const alleati = D().partnersOf(player, R().players(), 'rinforzi');
        if (!alleati.length) return null;
        // La provincia più scoperta rispetto al suo pavimento: è lì che serve.
        let worst = null;
        survey(player).forEach(p => {
            if (p.scoperta > 0 && (!worst || p.scoperta > worst.scoperta)) worst = p;
        });
        if (!worst) return null;
        const gia = GA().helpOutbox(player);
        const chi = alleati.find(a =>
            E().landNeighbors(worst.id).some(n => ownerAt(n) === a.name) &&
            !gia.some(h => String(h.prov) === String(worst.id) && String(h.a) === String(a.id)));
        return chi ? { toId: chi.id, provId: worst.id } : null;
    }

    function helpSendPlan(player) {
        if (!D() || !GA().helpInbox) return null;
        const inbox = GA().helpInbox(player);
        if (!inbox.length) return null;
        const mie = survey(player);
        for (const h of inbox) {
            const chi = R().players().find(p => String(p.id) === String(h.da));
            if (!chi || !D().allowsReinforce(player, chi)) continue;
            if (ownerAt(h.prov) !== chi.name) continue;      // quel fronte non è più suo
            const base = mie
                .filter(p => E().landNeighbors(p.id).indexOf(h.prov) >= 0 && p.mobili > HELP_KEEP)
                .sort((a, b) => b.mobili - a.mobili)[0];
            if (!base) continue;
            const n = Math.min(base.mobili - HELP_KEEP, Math.max(1, Math.floor(base.mobili / 2)));
            if (n > 0) return { fromId: base.id, toId: h.prov, n };
        }
        return null;
    }

    // ============================================================
    // IL TURNO DEL BOT
    // Ogni `yield` è un'azione già applicata alla mappa: il driver la mostra e
    // poi riprende. Le decisioni si prendono alla ripresa, quindi ogni passo
    // vede la mappa aggiornata dal passo precedente.
    // ============================================================

    // IL CARATTERE CAMBIA CON LA SITUAZIONE (regola dell'utente). Due casi:
    //   il GUERRAFONDAIO che ha il popolo contro (Popolarità sotto 3) o la
    //     Capitale minacciata smette di allargarsi: pochi attacchi, più sicuri,
    //     reclute sui confini e niente mercenari a pioggia — prima si salva casa;
    //   il CHIUSO a cui hanno appena strappato una provincia passa al
    //     contrattacco finché il torto è fresco (RETAKE_TURNS): ammassa sulla
    //     frontiera dell'aggressore e colpisce. Cosa può colpire resta deciso da
    //     profileAllows — solo l'aggressore e il suo.
    function situational(player, base, st) {
        if (!st || !st.cap || typeof root.Popularity === 'undefined') return base;
        const popNow = root.Popularity.score(st.m).totale;
        const capMinacciata = enemyThreat(player, st.cap.id) > troopsAt(st.cap.id);
        if (base.guerra === 'sempre' && (popNow < 3 || capMinacciata)) {
            return Object.assign({}, base, {
                maxAttacchi: 2, soglia: base.soglia + 0.1, mercLibero: false, dispiegamento: 'fronte'
            });
        }
        if (base.guerra === 'difesa' && recentAggressions(player).some(a => a.esito === 'presa')) {
            return Object.assign({}, base, {
                maxAttacchi: Math.max(base.maxAttacchi, 4), soglia: Math.min(base.soglia, 0.62),
                dispiegamento: 'punta', avanzata: 1
            });
        }
        return base;
    }

    // ============================================================
    // IL LIVELLO DIFFICILE (single player, regole dell'utente 2026-12-16)
    // Le 30 risposte dell'utente su come gioca un bravo giocatore, tradotte in
    // numeri: docs/regole/AI_DIFFICILE.md (il numero fra parentesi nei commenti
    // è quello della risposta). Non è un carattere nuovo: è uno strato che si
    // posa SOPRA il carattere del regno (Equilibrato, Chiuso, Mercante,
    // Guerrafondaio), così i regni restano diversi fra loro (30). Nessun
    // vantaggio nascosto (29): stesse regole, stesse azioni, stessa nebbia —
    // solo decisioni migliori.
    // Si accende con `solo.livello === 'difficile'` (scelto in gioca.html); la
    // partita online e il livello Normale non cambiano. `__botDifficile` lo
    // forza a mano per le prove headless.
    // ============================================================
    const HARD = {
        SOGLIA: 0.72,          // (1) sotto il 72% non si attacca
        APERTO: -0.03,         // (1) in campo aperto ci si concede un attacco in più
        CHIUSO: 0.04,          // (1) in terreno chiuso si rifiuta
        MURA: 0.04,            // (1) Città, Capitale e Fortezza alzano la soglia
        COLPO: 0.64,           // (1) il colpo decisivo: oltre quella provincia il nemico non ha rinforzi
        LEVA: 0.65,            // (4) la provincia che fa scattare +1 recluta (multiplo di 3)
        MARE: 0.78,            // (7) sbarco: almeno 78%
        SPIANATA: 0.75,        // (3) "strada spianata": il secondo assalto dello stesso esercito
        NEUTRALI: -0.05,       // le terre di nessuno non contrattaccano: ci si concede di più
        SOGLIA_SUPER: 0.67,    // Francia, Sacro Romano Impero, Rus', Selgiuchidi
        ATTACCHI_SUPER: 8,
        GUERRA: 1.5,           // quanto più forti per dichiarare guerra…
        GUERRA_SUPER: 1.25,    // …e per i quattro super espansivi
        SCONFITTA: 3,          // (4) uomini persi in un assalto respinto = grossa sconfitta
        INIZIO: 20,            // (3)(4) le "prime fasi": i primi due cicli
        GUARDIA: 10,           // (9) uomini fissi in Capitale
        POP: 4,                // (14) Popolarità almeno 3, meglio di più
        COMMERCI_DA: 21,       // (16) carovane dal ciclo III
        FORTEZZA_DA: 31,       // (11) la Fortezza non è dei primi cicli
        RECLUTE_POLITICA: 6,   // (15) decreti solo con 6+ reclute a turno…
        RISORSE_POLITICA: 3,   // (15) …e 3+ risorse collegate
        RANCORE: 5,            // (20) turni senza patti con chi ci ha attaccato
        OBIETTIVI: 1.5,        // (24) un bersaglio d'obiettivo pesa di più…
        TARDI: 7,              // (24) …fino al 7º turno del ciclo: poi si prediligono le conquiste
        CONQUISTA_TARDI: 1.2,  // (24) quanto pesa in più una conquista a fine ciclo
        FEDE_STESSA: 0.6,      // (8)(27) un correligionario si attacca meno volentieri…
        FEDE_ALTRA: 1.15,      // (27) …un infedele un po' di più
        FRONTE: 1.25,          // (28) il fronte scelto per il ciclo
        AZZARDO: 0.08,         // (30) probabilità per turno di un assalto azzardato
        AZZARDO_SCONTO: 0.07,  // (30) di quanto scende la soglia per quell'assalto
        // Recensione dell'utente dopo la prima partita vera (2027-01-02)
        PRESIDIO: 4,           // tetto del presidio su un confine qualunque
        PRESIDIO_RISORSA: 6,   // …e su risorse, Città e Mercati
        SGUARNITA: 2,          // fino a 2 uomini una provincia nemica è un'occasione
        PESO_SGUARNITA: 1.6,   // quanto pesa in più
        RIPRESA: 0.60,         // soglia per riprendersi una provincia perduta
        RIPRESA_CAPITALE: 0.52,// …e la Capitale: ci si prova appena è più sì che no
        RIPRESA_GUARDIA: 3,    // uomini che restano in Capitale quando si va a riprendere il proprio
        RIPRESA_TURNI: 15,     // per quanto una provincia qualunque resta "nostra"
        ATTACCHI: 5,           // attacchi per turno, almeno
        EGEMONE: 1.5,          // un vicino con 1,5× le nostre province (e almeno 12) fa paura
        PESO_EGEMONE: 1.4,
        AMICI_MAX: 2,          // chi ha già 2 patti non ne ottiene altri: niente pace universale
        ESTRO: 0.15            // (30) ±15% sul punteggio: due partite non sono uguali
    };
    function isHard(player) {
        if (root.__simSpavaldo && player && root.__simSpavaldo === player.name) return false;
        if (root.__botDifficile === true) return true;
        // Banco di prova: un elenco di NOMI di regno rende Difficili solo quelli.
        if (Array.isArray(root.__botDifficile)) return !!player && root.__botDifficile.indexOf(player.name) >= 0;
        if (root.__simBotVecchi) return false;
        const so = R().solo && R().solo();
        return !!(so && so.livello === 'difficile');
    }
    // Quanto brucia una provincia perduta che il colpevole tiene ancora: 3 la
    // Capitale, 2 una Città, 1 tutto il resto. 0 = non è nostra. La Capitale, le
    // Città e le risorse non si dimenticano mai; le altre per RIPRESA_TURNI.
    function lostProvince(player, provId) {
        const chi = ownerAt(provId);
        if (chi === player.name) return 0;
        const g = (player.rancore || []).find(x => x && x.prov === provId && x.chi === chi);
        if (g) return Math.max(1, g.peso || 1);
        // Passata intanto a un terzo, o tornata terra di nessuno: resta nostra.
        const ora = R().turn();
        const a = (player.aggressioni || []).find(x => x && x.esito === 'presa' && x.prov === provId &&
            ora - (x.turno || 0) <= HARD.RIPRESA_TURNI);
        return !a ? 0 : (a.chi === chi ? Math.max(1, a.peso || 1) : 1);
    }
    function lostProvinces(player) {
        const ids = new Set();
        (player.rancore || []).forEach(g => g && ids.add(g.prov));
        (player.aggressioni || []).forEach(a => { if (a && a.esito === 'presa') ids.add(a.prov); });
        return Array.from(ids).map(id => ({ id, peso: lostProvince(player, id) }))
            .filter(x => x.peso > 0).sort((a, b) => b.peso - a.peso);
    }
    // Quanti uomini restano comunque quando si va a riprendersi il proprio.
    function retakeKeep(player, provId, cap) {
        return cap && cap.id === provId ? HARD.RIPRESA_GUARDIA : GR().MIN_GARRISON;
    }
    // Un regno CONFINANTE che dilaga. Vale per chiunque, umano o IA, e solo per
    // chi lo tocca: non è una lega contro il giocatore (risposta 21).
    function isOverlord(player, nome) {
        const lui = E().ownedPaths(nome).length;
        return lui >= 12 && lui >= E().ownedPaths(player.name).length * HARD.EGEMONE;
    }
    // Dove ammassare per la riconquista: la provincia nostra accanto a quella
    // perduta (prima la Capitale) e quanti uomini servono. Se la leva di oggi
    // non basta se ne mettono comunque due terzi: si riprova il turno dopo.
    function retakeFront(player, s, pool) {
        let attesa = null;
        const cap = R().getCapitalPathFor(player);
        for (const l of lostProvinces(player)) {
            const soglia = l.peso >= 3 ? HARD.RIPRESA_CAPITALE : HARD.RIPRESA;
            let best = null;
            E().landNeighbors(l.id).forEach(n => {
                if (ownerAt(n) !== player.name) return;
                const t = GA().attackTargets(player, n).find(x => x.id === l.id && !x.viaMare);
                if (!t) return;
                const ora = Math.max(0, troopsAt(n) - retakeKeep(player, n, cap));
                const tetto = Math.min(pool, roomAt(n));
                let serve = null;
                for (let add = 0; add <= tetto; add++) {
                    if (ora + add > 0 && winProb(ora + add, t, n) >= soglia + 0.05) { serve = add; break; }
                }
                const c = { id: n, serve, ora };
                if (!best || (c.serve !== null && (best.serve === null || c.serve < best.serve)) ||
                    (c.serve === null && best.serve === null && c.ora > best.ora)) best = c;
            });
            if (!best) continue;
            if (best.serve !== null) return { id: best.id, n: Math.min(pool, best.serve + (l.peso >= 2 ? 2 : 0)) };
            if (!attesa) attesa = { id: best.id, n: Math.ceil(pool * 0.67) };
        }
        return attesa;
    }
    function playerByName(name) { return R().players().find(p => p.name === name) || null; }
    function hardIncome(player) {
        if (typeof KingdomStats === 'undefined') return 0;
        try {
            return KingdomStats.income(GA().unitsOf(E().ownedPaths(player.name)), player.tassazione || 'normale').total || 0;
        } catch (e) { return 0; }
    }
    // Reclute a turno, stima: 1 ogni 3 province + Città e Capitale (§5.1).
    function hardRecruits(player) {
        const paths = E().ownedPaths(player.name);
        const u = GA().unitsOf(paths) || {};
        return Math.floor(paths.length / 3) + (u.citta || 0) + (u.capitale || 0);
    }
    // Risorse a turno: le province con una risorsa collegate alla Capitale.
    function hardResources(st) {
        if (!st || !st.collegate) return 0;
        let n = 0;
        st.collegate.forEach(id => { if (R().resourceKeyOf(pathOf(id))) n++; });
        return n;
    }
    function hardAtWar(player) {
        if (recentAggressions(player).length) return true;
        return warsOn() && R().players().some(o => o.id !== player.id && atWarWith(player, o));
    }
    // (20) Il rancore del Difficile: chi ci ha attaccato negli ultimi 5 turni, o
    // tiene ancora una provincia preziosa nostra.
    function hardGrudge(player, other) {
        if (!other) return false;
        const now = R().turn();
        if ((player.aggressioni || []).some(a => a && a.chi === other.name && now - (a.turno || 0) <= HARD.RANCORE)) return true;
        return holdsGrudge(player, other);
    }
    // (5)(8)(19)(20) Si riesce a TENERE la provincia al giro dopo? I superstiti
    // stimati contro l'esercito più forte che può riprenderla (più le reclute
    // fresche del padrone). Sul proprio terreno bastano i tre quarti.
    function holdable(player, t, forza) {
        const difesa = (t.troops || 0) + (t.fort || 0);
        const superstiti = Math.max(1, forza - Math.ceil(difesa * 0.6));
        let contro = 0;
        E().landNeighbors(t.id).forEach(n => {
            const w = ownerAt(n);
            if (!w || w === player.name) return;
            const altro = playerByName(w);
            if (altro && D() && D().grantsNonAggression(player, altro) && w !== t.owner) return;
            contro = Math.max(contro, GR().spendableTroops(troopsAt(n)));
        });
        if (t.owner && t.owner !== 'Neutrale') contro += 3;
        return superstiti >= contro * 0.75;
    }
    // (1) Il colpo decisivo: dietro questa provincia il nemico non ha rinforzi
    // (i suoi confinanti hanno al più un uomo) e qui c'è il grosso del suo esercito.
    function lastStand(player, t) {
        if (!t.owner || t.owner === 'Neutrale') return false;
        const altro = playerByName(t.owner);
        if (!altro) return false;
        const dietro = E().landNeighbors(t.id).filter(n => ownerAt(n) === t.owner);
        if (dietro.some(n => troopsAt(n) > 1)) return false;
        const tot = kingdomStrength(altro);
        return tot > 0 && (t.troops || 0) >= tot * 0.4;
    }
    // (8)(19) Il tradimento vale solo per un colpo grosso che si può tenere: una
    // risorsa che il regno non ha, una Capitale o una Città. Mai contro la
    // stessa fede.
    function betrayalWorth(player, st, t, forza) {
        const altro = playerByName(t.owner);
        const a = faithFamilyOf(player), b = altro ? faithFamilyOf(altro) : null;
        if (a && b && a === b) return false;
        if (!holdable(player, t, forza)) return false;
        const u = unitsAt(t.id) || {};
        if (u.capitale || u.citta) return true;
        const k = R().resourceKeyOf(pathOf(t.id));
        if (!k) return false;
        const ho = E().ownedPaths(player.name).some(p => R().resourceKeyOf(p) === k);
        return !ho;
    }
    // (28) Il fronte del ciclo: all'inizio di ogni ciclo il bot sceglie UN regno
    // confinante su cui spingere (preferibilmente di altra fede, e il più debole
    // in rapporto a noi), fra quelli con cui non c'è un patto. Senza confinanti
    // ostili il ciclo è dei neutrali (null).
    const cycleFronts = new Map();
    function cycleFront(player) {
        const ciclo = Math.floor((R().turn() - 1) / 10);
        const key = player.id + ':' + ciclo;
        if (cycleFronts.has(key)) return cycleFronts.get(key);
        const mia = faithFamilyOf(player), forza = kingdomStrength(player);
        let best = null, bestScore = 0;
        R().players().forEach(o => {
            if (o.id === player.id || !E().ownedPaths(o.name).length) return;
            if (!botBorders(player, o)) return;
            if (D() && D().grantsNonAggression(player, o)) return;
            if (isDoctrineFriend(player, o)) return;
            const fede = faithFamilyOf(o);
            const score = (mia && fede && mia !== fede ? 1.5 : 1) * (forza + 1) / (kingdomStrength(o) + 1);
            if (score > bestScore) { bestScore = score; best = o.name; }
        });
        cycleFronts.set(key, best);
        return best;
    }
    // (30) Un pizzico di estro, ma STABILE nel turno: lo stesso bersaglio ha lo
    // stesso estro in tutte le domande del turno (mercenari, cavalieri, attacco).
    function hardJitter(player, toId) {
        const str = player.id + '|' + R().turn() + '|' + toId;
        let h = 2166136261;
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
        const u = ((h >>> 0) % 10000) / 10000;            // 0..1
        return 1 + (u * 2 - 1) * HARD.ESTRO;
    }

    // Il verdetto del Difficile su un bersaglio: { soglia, peso } o null (vietato).
    function hardTarget(player, s, st, p, t, forza, p100) {
        const u = unitsAt(t.id) || {};
        const neutrale = !t.owner || t.owner === 'Neutrale';
        const presto = R().turn() <= HARD.INIZIO;
        let soglia = s.soglia;
        const perduta = lostProvince(player, t.id);
        const sguarnita = !neutrale && (t.troops || 0) <= HARD.SGUARNITA;
        // LA RICONQUISTA (recensione dell'utente, 2027-01-02): "cercare in tutti i
        // modi di riconquistarla". Niente veti — né "la terrò?", né lo stesso
        // esercito due volte, né la sconfitta di prima: solo una soglia bassa.
        if (perduta && !(t.patto && !t.consenso)) {
            soglia = perduta >= 3 ? HARD.RIPRESA_CAPITALE : HARD.RIPRESA;
            if (t.viaMare) soglia += 0.05;
            return { soglia, peso: hardJitter(player, t.id) * (1 + perduta) };
        }
        // (1) terreno e mura
        if (t.terreno === 'aperto') soglia += HARD.APERTO;
        else if (t.terreno === 'chiuso') soglia += HARD.CHIUSO;
        if (u.citta || u.capitale || u.fortezza || t.fort) soglia += HARD.MURA;
        // (4) la leva: la provincia neutrale, circondata da neutrali o da noi,
        // che porta il regno a un multiplo di 3 province (+1 recluta a turno)
        const mie = E().ownedPaths(player.name).length;
        const leva = neutrale && !t.viaMare && (mie + 1) % 3 === 0 &&
            E().landNeighbors(t.id).every(n => { const w = ownerAt(n); return !w || w === player.name; });
        if (neutrale && s.guerra !== 'risorse' && !diContorno(player)) soglia += HARD.NEUTRALI;
        if (leva) soglia = Math.min(soglia, HARD.LEVA);
        // (4) dopo una grossa sconfitta, nei primi cicli, si attacca solo la leva
        if (turnMemo.fermo && !leva) return null;
        // (3) nei primi cicli lo stesso esercito non fa due conquiste di fila,
        // salvo strada spianata (neutrale e vittoria quasi certa)
        if (presto && turnMemo.prese.has(p.id) && !(neutrale && p100 >= HARD.SPIANATA)) return null;
        // (7) dal mare: solo neutrali o una risorsa sguarnita, e almeno il 78%
        if (t.viaMare) {
            const risorsaSguarnita = !!R().resourceKeyOf(pathOf(t.id)) && (t.troops || 0) <= 2;
            if (!neutrale && !risorsaSguarnita && !sguarnita) return null;
            soglia = Math.max(soglia, HARD.MARE);
        }
        // (1) il colpo decisivo
        if (!neutrale && !t.viaMare && lastStand(player, t)) soglia = Math.min(soglia, HARD.COLPO);
        // (5) una Capitale nemica solo se poi la si tiene
        if (!neutrale && u.capitale && !holdable(player, t, forza)) return null;
        // (8)(19) il tradimento
        if (t.patto && !t.consenso && !betrayalWorth(player, st, t, forza)) return null;
        // (30) l'assalto azzardato del turno
        if (turnMemo.azzardo) soglia -= HARD.AZZARDO_SCONTO;
        // pesi: fede (27), fronte del ciclo (28), estro (30)
        let peso = hardJitter(player, t.id);
        if (!neutrale) {
            const altro = playerByName(t.owner);
            const a = faithFamilyOf(player), b = altro ? faithFamilyOf(altro) : null;
            if (a && b) peso *= (a === b ? HARD.FEDE_STESSA : HARD.FEDE_ALTRA);
            if (t.owner === cycleFront(player)) peso *= HARD.FRONTE;
            if (sguarnita) peso *= HARD.PESO_SGUARNITA;
            if (isOverlord(player, t.owner)) peso *= HARD.PESO_EGEMONE;
        }
        return { soglia: Math.max(0.55, Math.min(0.95, soglia)), peso };
    }

    // (3) Dopo la conquista: si pareggiano gli uomini fra la provincia di
    // partenza e quella presa; se davanti c'è un nemico numeroso vanno tutti al
    // confine, se il pericolo è dietro si torna indietro.
    function hardOccupants(player, pend) {
        const max = pend.superstiti;
        const tot = (pend.presidioAttuale || 0) + max;
        const avanti = enemyThreat(player, pend.toId), dietro = enemyThreat(player, pend.fromId);
        let n;
        if (avanti > Math.max(2, dietro * 1.5)) n = max;
        else if (dietro > Math.max(2, avanti * 1.5)) n = 1;
        else n = Math.round(tot / 2);
        n = Math.max(n, Math.min(max, raidFloor(pend.toId)));
        return Math.max(1, Math.min(max, n));
    }

    // (24) A FINE CICLO (dal 7º turno) con obiettivi ancora aperti: si
    // prediligono le conquiste, ma se c'è possibilità si fanno gli obiettivi.
    // Un bersaglio d'obiettivo resta premiato (lo si attacca solo se è sopra
    // soglia, quindi solo se è "possibile"), ma senza la spinta in più; il tesoro
    // che un obiettivo chiede si tiene solo se è ancora raggiungibile con le
    // entrate dei turni rimasti — altrimenti quell'oro va alle conquiste.
    function hardObjectives(player, s, og) {
        if (!s || !s._hard || !og) return og;
        const pos = ((R().turn() - 1) % 10) + 1;
        if (pos < HARD.TARDI) return og;
        const left = 10 - pos + 1;
        let oro = 0;
        og.goals.forEach(g => (g.hints || []).forEach(h => { if (h.gold) oro = Math.max(oro, h.gold); }));
        const o = Object.assign({}, og, { _tardi: true });
        if (oro && (player.monete || 0) + hardIncome(player) * left < oro) o.goldFloor = 0;
        return o;
    }
    function hardLateProfile(s, og) {
        if (!s || !s._hard || !og || !og._tardi) return s;
        return Object.assign({}, s, {
            maxAttacchi: (s.maxAttacchi || 0) + 1,
            pesoGiocatori: (s.pesoGiocatori || 1) * HARD.CONQUISTA_TARDI,
            pesoNeutrali: (s.pesoNeutrali || 1) * HARD.CONQUISTA_TARDI
        });
    }

    // Il profilo del turno, col Difficile posato sopra il carattere.
    // Uomini da tenere in Capitale: 3 se nessun regno è a due province di
    // distanza, 5 se è vicino, da 6 a 10 se confina, secondo quanto è armato.
    function hardGuard(player) {
        const cap = R().getCapitalPathFor(player);
        if (!cap) return HARD.GUARDIA;
        const nemico = id => { const w = ownerAt(id); return !!w && w !== player.name; };
        const vic = Array.from(E().landNeighbors(cap.id));
        if (vic.some(nemico)) return Math.max(4, Math.min(HARD.GUARDIA, Math.ceil(enemyThreat(player, cap.id) * 1.2) + 1));
        return vic.some(v => Array.from(E().landNeighbors(v)).some(nemico)) ? 5 : 3;
    }

    // LA SORTITA DALLA CAPITALE: se nessun regno confina con la Capitale, la terra
    // di nessuno accanto si prende con la sua guarnigione (ne restano 2, e i
    // superstiti sono alla porta). Prima otto uomini stavano a guardare tre
    // neutrali per dieci turni (2027-01-02).
    function capitalSortie(player, s, t, cap) {
        if (!s || !s._hard || s.guerra === 'risorse' || diContorno(player) || t.viaMare) return false;
        if (t.owner && t.owner !== 'Neutrale') return false;
        // Un vicino con pochi uomini non ferma la sortita: 2 in casa bastano a tenerlo.
        return enemyThreat(player, cap.id) <= 2;
    }

    // ---------- LA PRIMA PIETRA E IL PRIMO LEGNO ----------
    // (2027-01-02) L'Inghilterra passava la partita con 40 uomini fermi sull'isola:
    // niente Pietra → niente strade → niente Legno → niente nave. Chi non ha
    // ancora la risorsa sulla rete la collega per prima.
    function wantsLink(player, st, key) {
        if (!st) return false;
        if (key === 'legno' && !wantsSea(player)) return false;
        return !Array.from(st.collegate).some(id => R().resourceKeyOf(pathOf(id)) === key) &&
            E().ownedPaths(player.name).some(p => R().resourceKeyOf(p) === key);
    }
    // La strada che la collega subito: { a (sulla rete), b } o null.
    function firstLink(player, st) {
        for (const key of ['pietra', 'legno']) {
            if (!wantsLink(player, st, key)) continue;
            for (const p of E().ownedPaths(player.name)) {
                if (R().resourceKeyOf(p) !== key) continue;
                const a = Array.from(E().landNeighbors(p.id)).filter(n => st.collegate.has(n))
                    .sort((x, y) => troopsAt(y) - troopsAt(x))[0];
                if (a) return { a, b: p.id, key };
            }
        }
        return null;
    }
    // Un regno senza più confini di terra: davanti ha solo il mare.
    function landlocked(player) { return survey(player).every(p => !p.fronte); }

    // Il Mercato si paga con 3 uomini su una provincia: un regno piccolo non li
    // metteva mai insieme, e teneva da parte le 600 monete per tutta la partita.
    // Chi ha oro abbastanza li assolda. { provId, n } o null.
    function marketMuster(player, s, st, og) {
        if (!s || !s._hard || !st || GA().hasMarket(player) || siteFor(player, 'mercato', s, og)) return null;
        const costo = GR().COSTS.mercato, prezzo = GR().costFor('mercenario', player).monete || 100;
        const sito = survey(player).filter(p => {
            const u = unitsAt(p.id) || {};
            return !(u.capitale || u.citta || u.fortezza);
        }).map(p => ({ id: p.id, minaccia: p.minaccia, regno: kingdomBorder(player, p.id),
            n: Math.max(1, costo.soldati + Math.max(1, p.presidio) - p.truppe) }))
            .filter(p => p.n <= roomAt(p.id) && (player.monete || 0) >= costo.monete + p.n * prezzo)
            .sort((a, b) => (a.regno - b.regno) || (a.n - b.n) || (a.minaccia - b.minaccia))[0];
        return sito ? { provId: sito.id, n: sito.n } : null;
    }

    // Quante terre di nessuno toccano il regno (via terra).
    function freeNeighbours(player) {
        const v = new Set();
        E().ownedPaths(player.name).forEach(p => E().landNeighbors(p.id).forEach(n => {
            const w = ownerAt(n);
            if (!w || w === 'Neutrale') v.add(n);
        }));
        return v.size;
    }

    function hardProfile(player, s) {
        if (!s || !isHard(player)) return s;
        const o = Object.assign({}, s, { _hard: true });
        const contorno = diContorno(player), mercante = s.guerra === 'risorse';
        // (1) soglia 72%, appena mossa dal carattere (il Guerrafondaio ~70%,
        // il Chiuso ~74%) — (30) i regni restano diversi
        o.soglia = Math.max(0.68, Math.min(0.8, HARD.SOGLIA + (s.soglia - 0.65) * 0.25));
        // La guardia segue il PERICOLO: dieci uomini fermi in Capitale erano un
        // terzo dell'esercito, anche senza un nemico in vista (2027-01-02).
        o._super = isSuper(player);
        o._guardia = s._grazia ? undefined : hardGuard(player);
        o.popTarget = mercante ? HARD.POP : 3;                      // (14)
        o.mercatoDa = 1;                                            // (16)
        o.mercenari = Math.max(s.mercenari || 0, 3);                // (13)
        o.cavalieri = Math.max(s.cavalieri || 0, 3);                // (13)
        // I regni di contorno (solo IA, fuori dalla gara) restano al loro passo: con
        // l'Africa vuota davanti, l'Etiopia arrivava a 55 province al turno 28.
        if (!diContorno(player)) o.maxAttacchi = Math.max(s.maxAttacchi || 0, HARD.ATTACCHI);
        else if (E().ownedPaths(player.name).length >= 25) o.maxAttacchi = 1;
        o.pesoGiocatori = Math.max(s.pesoGiocatori || 0, 1);
        o.tradimento = Math.max(s.tradimento || 0, 0.5);            // (19) filtrato da betrayalWorth
        // (18) un buono stratega si fa amici tutti i vicini; il Guerrafondaio
        // per necessità, ma non più "mai"
        // (2027-01-02) …ma la pace con tutti li addormentava: ora solo per bisogno.
        o.diplomazia = mercante ? 'pace' : 'bisogno';
        o.pattiMax = mercante ? 3 : o._super ? 1 : 2;
        if (!mercante && !contorno) {
            // L'oro che avanza diventa uomini sulla punta di lancia.
            o.mercLibero = true;
            o.mercenari = Math.max(o.mercenari, o._super ? 6 : 4);
            o.riservaCasa = 0;
            o.impegno = 1;
            o.avanzata = Math.max(s.avanzata || 0, 0.9);
            o.dispiegamento = 'punta';
            // Prima le terre di nessuno, finché ce n'è al confine: costano meno e
            // non si vendicano. Poi i regni.
            const libere = freeNeighbours(player);
            o.pesoNeutrali = libere ? 2 : 1.3;
            o.pesoGiocatori = libere ? 0.8 : 1.5;
            if (o._super) {
                o.soglia = HARD.SOGLIA_SUPER;
                o.maxAttacchi = HARD.ATTACCHI_SUPER;
            }
        }
        // (11) la Fortezza dal ciclo IV
        if (R().turn() >= HARD.FORTEZZA_DA && (s.build || []).indexOf('fortezza') < 0) {
            o.build = (s.build || []).concat(['fortezza']);
        }
        // (20) la vendetta calibrata: si spende, si ammassa sulla punta, si colpisce
        if (lostProvinces(player).length) {
            o._vendetta = true;
            o.dispiegamento = 'punta';
            o.maxAttacchi = Math.max(o.maxAttacchi, 6);
            o.mercenari = Math.max(o.mercenari, 8);
        }
        return o;
    }

    // Porta il giocatore fino alla fase richiesta (le fasi vanno solo avanti).
    function* advanceTo(player, fase) {
        const target = GA().PHASES.indexOf(fase);
        let guardia = GA().PHASES.length;
        while (GA().phaseIndex(player) < target && guardia-- > 0) {
            yield GA().nextPhase(player);
        }
    }

    // SINGLE PLAYER, LA GRAZIA DELL'INSEDIAMENTO (regola dell'utente, 2026-12-09):
    // nei primi turni di vita del regno (Popularity.graceBonus > 0) TUTTI i regni
    // si espandono, qualunque sia il carattere; la Capitale si presidia sul serio
    // solo quando la grazia svanisce. In grazia la Popolarità ha già il suo +2,
    // quindi la guardia del piano (che la Sicurezza ripaga) non serve: bastano 2
    // uomini, e se un regno arriva alle porte `holdFloor` la rialza comunque.
    // La partita online non cambia (stato `solo` assente).
    function gracePush(player, s) {
        if (!s || !(R().solo && R().solo()) || root.__simBotVecchi) return s;
        const P = root.Popularity;
        const turn = R().turn ? R().turn() : 1;
        if (!P || !P.graceBonus || !(P.graceBonus(turn, player.nato || 1) > 0)) return s;
        return Object.assign({}, s, {
            _grazia: true, guardiaCapitale: 2, riservaCasa: 0,
            soglia: Math.min(s.soglia, 0.6), maxAttacchi: Math.max(s.maxAttacchi, 4),
            pesoNeutrali: Math.max(s.pesoNeutrali, 2), pesoGiocatori: Math.min(s.pesoGiocatori, 0.8)
        });
    }

    // ---------- LE CITTÀ (docs/regole/CITTA.md) ----------
    // Una città a Fedeltà 1-2 per tre turni di fila si ribella e porta via la
    // provincia: il bot la tiene d'occhio. Ordine di cura, dal meno al più caro:
    // tassa Leggera (alza la Popolarità locale), donativo (Sussidio se i soldi
    // ci sono, altrimenti Concessione di una risorsa avanzata), e come ultima
    // spiaggia — se la rivolta è al prossimo turno — la demolizione, che salva
    // la provincia e gli uomini (+300 monete, +2 Argille) invece di perderli.
    function concessionRes(player, unita) {
        const scorte = player.scorte || {};
        let best = null;
        ['pietra', 'legno', 'argilla', 'grano', 'bestiame'].forEach(k => {
            const margine = (scorte[k] || 0) - unita;
            const tieni = (k === 'grano' || k === 'bestiame') ? 3 : 1;   // il cibo serve alle truppe
            if (margine >= tieni && (!best || (scorte[k] || 0) > (scorte[best] || 0))) best = k;
        });
        return best;
    }

    // Le città che nemmeno tasse e donativi hanno salvato: la rivolta scatta al
    // prossimo inizio turno e si porta via la provincia e gli uomini. Smantellarle
    // salva almeno quelli (+300 monete, +2 Argille). Gira in FASE COSTRUZIONI,
    // l'unica in cui un edificio si può smantellare.
    function* cityDemolish(player) {
        const rep = GA().cityReport(player);
        if (!rep) return;
        const perse = rep.list.filter(c => !c.capitale && c.fedelta.totale <= 2 &&
            !c.fedelta.assestamento && c.basso >= 2);
        for (const c of perse) {
            const r = GA().demolishCity(player, c.id);
            if (r && r.ok) yield r;
        }
    }

    function* cityPlan(player, s, st, og) {
        let rep = GA().cityReport(player);
        if (!rep) return;
        const citta = () => rep.list.filter(c => !c.capitale);
        // 1. Tassa locale: Leggera dove la Fedeltà è in pericolo, altrimenti quella
        //    del piano del regno.
        for (const c of citta()) {
            const voluta = (c.fedelta.totale <= 2 || c.basso > 0) ? 'leggera'
                : ((st && st.piano.tax) || player.tassazione || 'normale');
            if (c.tassa !== voluta) yield GA().setCityTax(player, c.id, voluta);
        }
        rep = GA().cityReport(player) || rep;
        // 2. Donativi e demolizione, le più in pericolo per prime.
        const inPericolo = citta().filter(c => c.fedelta.totale <= 2 && !c.fedelta.assestamento)
            .sort((a, b) => b.basso - a.basso);
        for (const c0 of inPericolo) {
            let c = c0;
            for (let k = 0; k < 2 && c && c.fedelta.totale <= 2; k++) {
                const urgente = c.basso >= 2;
                const costo = root.Cities.donativoCost('sussidio', c.steps).monete;
                const libere = (player.monete || 0) - (urgente ? 0 : coinReserve(player, s, og));
                let r = null;
                if (libere >= costo) {
                    r = GA().donateCity(player, c.id, 'sussidio');
                } else {
                    const unita = root.Cities.donativoCost('concessione', c.steps).unita;
                    const res = concessionRes(player, unita);
                    if (res) r = GA().donateCity(player, c.id, 'concessione', res);
                }
                if (!r || !r.ok) break;
                yield r;
                rep = GA().cityReport(player) || rep;
                c = rep.list.find(x => x.id === c0.id);
            }
            // Ultima spiaggia: la rivolta scatta al prossimo inizio turno e nulla la
            // ferma. Ma lo smantellamento è una voce di FASE COSTRUZIONI (regola
            // dell'utente 2027-01-02) e qui siamo ancora prima dello schieramento:
            // se ne occupa cityDemolish(), più avanti nel turno, sulle città che
            // tasse e donativi non hanno salvato.
        }
        // 3. Specializzazione: se la città non ne ha, prende la risorsa di cui il
        //    regno è più scarso fra quelle collegate a lei.
        for (const c of citta()) {
            if (c.fedelta.totale <= 1 || !c.opzioni.length) continue;
            if (c.spec && c.spec.risorsa && c.opzioni.indexOf(c.spec.risorsa) >= 0) continue;
            const scorte = player.scorte || {};
            const scelta = c.opzioni.slice().sort((a, b) => (scorte[a] || 0) - (scorte[b] || 0))[0];
            const r = GA().specializeCity(player, c.id, scelta);
            if (r && r.ok) yield r;
        }
    }

    function* turnScript(player) {
        let s = hardProfile(player, gracePush(player, strategyOf(player)));
        if (!s) return;
        if (!E().ownedPaths(player.name).length) return;   // regno annientato: niente da fare
        resetTurnMemo();
        // DIFFICILE (30): ogni tanto un turno con un assalto azzardato.
        if (s._hard) turnMemo.azzardo = Math.random() < HARD.AZZARDO;

        // Gli obiettivi di prestigio (§10) ancora aperti, letti UNA volta per
        // turno: cambiano poco da un'azione all'altra, a differenza di `st` (che
        // una conquista o una strada aggiornano di continuo).
        // DIFFICILE (24): a fine ciclo si prediligono le conquiste.
        const og = hardObjectives(player, s, objectiveState(player));
        s = hardLateProfile(s, og);

        aggiornaNemici(player);   // chi ci ha preso la terra è un nemico, non un ospite
        popoloSpeaks(player);
        reachOut(player);          // a volte apre lui la conversazione, nel SUO turno
        const meta = embassyTarget(player);
        if (meta) yield GA().seaContact(player, meta.id);

        // Turno ripreso a metà (pagina ricaricata mentre giocava l'IA): prima si
        // chiude la conquista in sospeso, poi si riparte dalla fase in cui è
        // rimasto — non dalla prima, che il motore rifiuterebbe.
        const sospesa = GA().conquestPending(player);
        if (sospesa) {
            yield GA().resolveConquest(player, s._hard ? hardOccupants(player, sospesa)
                : Math.max(1, Math.round(sospesa.superstiti * s.avanzata)));
        }

        // --- LA TASSAZIONE, PRIMA DI TUTTO ---
        // Non costa niente, non consuma la fase, e vale fino a 2 punti di
        // Popolarità (§8): è la leva più economica che il regno abbia. Il piano
        // sceglie il livello più redditizio che regge il target, quindi le tasse
        // scendono quando il popolo mugugna e RISALGONO da sé appena Sicurezza e
        // Benessere se lo possono permettere.
        let st = popState(player, s, og);
        if (st && st.piano.tax !== player.tassazione) {
            yield GA().setTax(player, st.piano.tax);
            st = popState(player, s, og);
        }
        // --- LE CITTÀ (modello città, dal ciclo V): Fedeltà, tassa locale, specializzazione ---
        if (GA().cityModelOn && GA().cityModelOn()) {
            yield* cityPlan(player, s, st, og);
            st = popState(player, s, og);
        }
        s = situational(player, s, st);

        // --- FASE 1 · schieramento ---
        if (GA().phaseOf(player) === 'schiera') {
            if (GA().boundTotal(player)) { yield GA().deployAllBound(player); st = popState(player, s, og); }
            for (const passo of deployPlan(player, s, st, og)) {
                if (!(player.recluteDaSchierare > 0)) break;
                const n = Math.min(passo.n, player.recluteDaSchierare, roomAt(passo.id));
                if (n > 0) yield GA().deploy(player, passo.id, n);
            }
            st = popState(player, s, og);
        }
        yield* advanceTo(player, 'costruisci');

        // --- FASE 2 · costruzioni ---
        // Le città spacciate vengono giù per prime: il rimborso entra in cassa
        // prima che il resto della fase decida cosa comprare.
        if (GA().phaseOf(player) === 'costruisci' && GA().cityModelOn && GA().cityModelOn()) {
            yield* cityDemolish(player);
            st = popState(player, s, og);
        }
        // ROTTE NAVALI per prime: dopo la banca (2:1) e i cantieri non resterebbe
        // merce da vendere, e la rotta paga meglio della banca.
        if (GA().phaseOf(player) === 'costruisci') {
            for (const res of navalMoves(player, s, st, og)) yield res;
        }
        let costruite = GA().phaseOf(player) === 'costruisci' ? 0 : 99;

        // La banca PRIMA di costruire (§7): il Mercato esiste per comprare la
        // pietra che manca, e una pietra comprata dopo aver rinunciato alla
        // strada resta in magazzino per un turno intero. Si fa la spesa, poi si
        // costruisce.
        if (GA().phaseOf(player) === 'costruisci') {
            const banca = bankPlan(player, s, st, og);
            if (banca) yield GA().tradeWithBank(player, banca.dai, banca.prendi, banca.n);
        }

        // MANUTENZIONE (docs/regole/RISORSE_ECONOMIA.md): prima di spendere si
        // salda — un fante che diserta a ogni turno o una Città che non paga le
        // tasse costano più di qualunque cosa si possa costruire con quella risorsa.
        if (GA().phaseOf(player) === 'costruisci' && upkeepDue(player)) {
            yield GA().payUpkeep(player);
            st = popState(player, s, og);
        }
        // IL GRANO DELLE TRUPPE (regola dell'utente 2026-12-03): non si salda
        // più da sé, è una scelta. Il bot sfama sempre, con quel che ha: i
        // disertori costano più di qualunque cosa comprabile con quel Grano.
        // Idem il Bestiame dei cavalieri.
        for (const res of ['grano', 'bestiame']) {
            if (GA().phaseOf(player) === 'costruisci' && GA().payTroopGrain &&
                ((player.manutenzione || {})[res] > 0) && ((player.scorte || {})[res] > 0)) {
                yield GA().payTroopGrain(player, res);
                st = popState(player, s, og);
            }
        }

        // Il seggio si è ritrovato sul confine? Si trasloca (500 monete). Va fatto
        // PRIMA delle strade del turno: la rete di collegamenti parte dalla
        // Capitale, e spostarla dopo aver costruito significa costruire dal punto
        // sbagliato.
        if (GA().phaseOf(player) === 'costruisci') {
            const trasloco = capitalPlan(player, s, st, og);
            if (trasloco) {
                yield GA().moveCapital(player, trasloco.provId);
                st = popState(player, s, og);
            }
        }

        const muratori = GA().phaseOf(player) === 'costruisci' ? marketMuster(player, s, st, og) : null;
        for (let k = 0; muratori && k < muratori.n; k++) {
            const r = GA().recruit(player, muratori.provId, 'mercenario');
            if (!r || !r.ok) break;
            yield r;
        }

        for (const type of s.build) {
            if (costruite >= 3) break;
            if (type === 'strada') {
                // Le strade hanno un budget SOLO LORO e non consumano quello degli
                // edifici: collegare il regno è la precondizione di tutto il resto
                // (§4 il raccolto, §8 il Benessere), e un tetto di 3 costruzioni
                // condiviso lo faceva sempre perdere contro una Città. Due per
                // turno di norma — il limite serve a non mangiarsi tutta la pietra
                // — ma quando la pietra abbonda quel motivo non esiste più.
                const maxStrade = ((player.scorte || {}).pietra > 10) ? 4 : 2;
                for (let k = 0; k < maxStrade; k++) {
                    const road = nextRoad(player, st);
                    if (!road) break;
                    const gratis = (player.stradeGratis || 0) > 0;
                    if (!gratis && !canBuild(player, 'strada', road.a)) break;
                    yield GA().buildRoad(player, road.a, road.b);
                    st = popState(player, s, og);       // una strada cambia il Benessere
                }
                continue;
            }
            if (type === 'capitale' && R().getCapitalPathFor(player)) continue;
            if (!wantsBuild(player, type, st, s)) continue;
            const sito = siteFor(player, type, s, og);
            if (!sito || !canBuild(player, type, sito.id)) continue;
            yield GA().build(player, sito.id, type);
            costruite++;
        }
        // L'EMPORIO: chi possiede una provincia di una rotta e non ha
        // ancora un Mercato lì ne apre uno, anche se è il secondo.
        if (costruite < 3) {
            const porto = navalMarketSite(player, s, og);
            if (porto) { yield GA().build(player, porto, 'mercato'); costruite++; }
        }
        const molo = navalShipSite(player);
        if (molo && canBuild(player, BOAT, molo)) yield GA().build(player, molo, BOAT);

        // Migliorie civiche (§6.1): dopo gli edifici veri, le eccedenze di risorsa
        // vanno in Sanità/Felicità sulla Capitale — Benessere a poco prezzo.
        if (GA().phaseOf(player) === 'costruisci' && st) {
            for (const key of welfarePlan(player, s, st)) {
                yield GA().buildWelfare(player, key);
                st = popState(player, s, og);   // ogni miglioria cambia il Benessere
            }
            for (const w of cityHealthPlan(player, st)) yield GA().buildWelfare(player, w.key, w.prov);
        }

        // MAGAZZINO: se dopo le costruzioni una scorta sta ancora per traboccare
        // e la cassa lo regge, si amplia invece di svendere a fine turno.
        if (GA().phaseOf(player) === 'costruisci' && warehousePlan(player, s, og)) {
            yield GA().upgradeWarehouse(player);
        }

        // POLITICA DEL REGNO (§8-bis): il decreto del Consiglio si emana DOPO
        // le costruzioni, non prima. Al turno 1 un regno la Capitale non ce
        // l'ha ancora quando comincia la fase — la costruisce qui sotto — e
        // senza Capitale il Consiglio non siede: messo in testa alla fase, il
        // decreto non partiva mai al primo ciclo. Dopo gli edifici veri il
        // seggio c'è, e quel che resta in cassa è spesa discrezionale, che è
        // esattamente con cui un decreto deve competere.
        {
            const dec = policyPlan(player, s, st, og);
            if (dec) {
                yield GA().issueDecree(player, dec.id, dec.provId || null);
                st = popState(player, s, og);
            }
        }

        // NAVE (§9.2): se il regno è costiero e ha finito le prede di terra ma ne
        // ha oltremare (l'Inghilterra dietro la Manica, i Mori dietro
        // Gibilterra), si arma una barca sulla costa giusta. Da lì l'attacco di
        // mare lo fa `bestAttack` da sé, perché ora `attackTargets` vede lo scafo.
        if (GA().phaseOf(player) === 'costruisci') {
            const nave = shipPlan(player, s, st);
            if (nave && canBuild(player, BOAT, nave.id)) {
                yield GA().build(player, nave.id, BOAT);
                st = popState(player, s, og);
            }
        }

        // VELIERO (§9.2): solo un regno COLONIALE (js/doctrines.js) lo arma, e
        // solo per la rotta lunga — è la nave con cui il Portogallo va a fondare
        // colonie in Africa e oltre l'oceano.
        if (GA().phaseOf(player) === 'costruisci') {
            const oceano = colonyShipPlan(player);
            if (oceano) {
                yield GA().build(player, oceano.id, OCEAN);
                st = popState(player, s, og);
            }
        }

        // Commerci (§7): prima si risponde alle carovane arrivate (il pegno di chi
        // ha proposto non deve marcire), poi si mandano le proprie — quel che
        // manca si compra, quel che avanza si vende. Tutto dentro la fase
        // costruzioni, come per l'umano.
        if (GA().phaseOf(player) === 'costruisci') {
            // Richieste fatte A VOCE in chat (regola dell'utente, 2026-12-12): un
            // umano ha chiesto mercato/alleanza/non belligeranza/rinforzi e il bot
            // ha risposto sul momento (player-board.js) — qui, al primo turno utile,
            // l'intenzione diventa un'azione vera, PRIMA della normale iniziativa.
            for (const m of chatRequestMoves(player, s, st, og)) yield m;
            for (const m of tradeAnswers(player, s, st, og)) {
                yield m.kind === 'accept' ? GA().acceptTrade(player, m.id) : GA().refuseTrade(player, m.id);
            }
            for (const prop of tradePlan(player, s, st, og)) {
                yield GA().proposeTrade(player, prop.toId, prop.offro, prop.chiedo);
            }
            // Rotte di terra: sciogliere, rispondere, proporre.
            for (const id of routesToDrop(player, s, st, og)) yield GA().cancelRoute(player, id);
            for (const a of routeAnswers(player, s, st, og)) {
                yield a.ok ? GA().acceptRoute(player, a.id) : GA().declineRoute(player, a.id);
            }
            const rotta = routeProposal(player, s, st, og);
            if (rotta) yield GA().proposeRoute(player, rotta.toId, rotta.risorse);
            // Diplomazia (§Diplomazia): prima si risponde agli araldi arrivati,
            // poi si manda il proprio se un fronte scotta. proposePact/acceptPact
            // non vogliono la fase (solo il turno), ma restiamo qui per ordine.
            for (const a of diploAnswers(player, s)) {
                yield a.kind === 'accept' ? GA().acceptPact(player, a.id) : GA().declinePact(player, a.id);
            }
            const patto = diploProposals(player, s);
            if (patto) yield GA().proposePact(player, patto.toId, patto.tipo);
            // GUERRA DICHIARATA: una mossa per turno (pace, resa, ritiro,
            // schierarsi o dichiarare), col carattere del regno.
            const guerra = warPlan(player, s);
            if (guerra) {
                if (guerra.kind === 'accetta') yield GA().answerWar(player, guerra.warId);
                else if (guerra.kind === 'riscatto') yield GA().ransomWar(player, guerra.warId);
                else if (guerra.kind === 'pace') yield GA().whitePeace(player, guerra.warId);
                else if (guerra.kind === 'trattato') yield GA().proposeTreaty(player, guerra.warId, guerra.importo, true);
                else if (guerra.kind === 'trattatoSi') yield GA().answerTreaty(player, guerra.warId, true);
                else if (guerra.kind === 'trattatoNo') yield GA().answerTreaty(player, guerra.warId, false);
                else if (guerra.kind === 'resa') yield GA().surrenderWar(player, guerra.warId);
                else if (guerra.kind === 'ritiro') yield GA().leaveWar(player, guerra.warId);
                else if (guerra.kind === 'schierati') yield GA().joinWar(player, guerra.warId, guerra.lato);
                else if (guerra.kind === 'dichiara') yield GA().declareWar(player, guerra.toId);
            }
            // E, se un confine cede, si chiede aiuto all'alleato che ci arriva
            // (§Diplomazia): un araldo per turno, come i patti.
            const sos = helpAskPlan(player);
            if (sos) yield GA().askReinforcements(player, sos.toId, sos.provId);
        }

        // Mercenari: monete convertite in muscoli per questo turno soltanto, e
        // solo se chiudono un attacco che senza di loro non si farebbe.
        if (GA().phaseOf(player) === 'costruisci') {
            const merc = mercenaryPlan(player, s, st, og) || characterMercPlan(player, s, st, og);
            for (let k = 0; merc && k < merc.n; k++) {
                const r = GA().recruit(player, merc.provId, 'mercenario');
                if (!r || !r.ok) break;
                yield r;
            }
            // Cavalieri: Bestiame in eccesso convertito in cavalleria.
            const cav = knightPlan(player, s, st, og);
            for (let k = 0; cav && k < cav.n; k++) {
                const r = GA().recruit(player, cav.provId, 'cavaliere');
                if (!r || !r.ok) break;
                yield r;
            }
        }
        yield* advanceTo(player, 'attacca');

        // --- FASE 3 · attacchi ---
        // Prima di tutto le SPEDIZIONI già in mare (dottrina coloniale): una
        // ciurma che ha avvistato una costa dove può reggersi scende lì. Va prima
        // degli attacchi perché una colonia fondata è terra guadagnata senza
        // toccare i confini di casa.
        if (GA().phaseOf(player) === 'attacca') {
            for (const app of colonyLandings(player, s)) {
                yield GA().expeditionLand(player, app.expId, app.toId);
            }
            // E subito dopo SALPA il Veliero appena armato, PRIMA degli attacchi:
            // se lo si lasciasse lì, `bestAttack` se ne servirebbe come di uno
            // scafo qualunque per il primo sbarco a tiro, e la rotta lunga non
            // partirebbe mai. La divisione dei compiti è quella del §9.2: la
            // Nave per le coste vicine, il Veliero per l'oceano.
            const rotta = colonyLaunch(player);
            if (rotta) yield GA().launchExpedition(player, rotta.fromId, rotta.dir, rotta.carico);
        }
        const maxAttacchi = GA().phaseOf(player) === 'attacca' ? s.maxAttacchi : 0;
        for (let k = 0; k < maxAttacchi; k++) {
            const best = bestAttack(player, s, st, undefined, og);
            if (!best) break;
            const engaged = engagedFor(best, s);
            // Il 7º argomento è il TRADIMENTO (§Diplomazia): serve solo quando il
            // bersaglio è di un partner senza consenso — bestAttack l'ha già deciso.
            const voluti = knightsFor(best.fromId, engaged, best.target);
            const esito = GA().attack(player, best.fromId, best.toId,
                voluti === undefined ? engaged : { n: engaged, cav: voluti },
                undefined, undefined, best.tradimento);
            yield esito;
            noteAttack(esito);
            // L'azzardo vale per un assalto solo (30).
            if (esito && esito.battle && !esito.intermedio) turnMemo.azzardo = false;
            // Il primo attacco (§9) non conta fra quelli del turno: è metà di una
            // battaglia, e costa uomini a ogni colpo, quindi il giro finisce da sé.
            if (esito && esito.intermedio) k--;
            // La conquista si chiude SUBITO: finché è aperta il motore blocca
            // qualsiasi altra azione (compreso il passaggio di fase).
            const pend = GA().conquestPending(player);
            if (pend) {
                const occupanti = s._hard ? hardOccupants(player, pend)
                    : Math.max(1, Math.round(pend.superstiti * s.avanzata));
                yield GA().resolveConquest(player, occupanti);
            }
            st = popState(player, s, og);      // una conquista cambia confini e risorse
        }

        yield* advanceTo(player, 'sposta');

        // Quel che avanza DOPO gli attacchi va in aiuto di un alleato che l'ha
        // chiesto (§Diplomazia). Regola dell'utente 2026-12-14: in fase d'attacco
        // si attacca soltanto; il rinforzo a una provincia alleata confinante è
        // uno spostamento di Tipo A (dal ciclo III max 5 uomini), e gli altri
        // restano per la propria manovra.
        if (GA().phaseOf(player) === 'sposta' && (player.spostamentiRimasti || 0) > 0) {
            const aiuto = helpSendPlan(player);
            if (aiuto) {
                const capAiuto = Math.floor((R().turn() - 1) / 10) >= 2 ? MOVE_A_CAP : Infinity;
                yield GA().finalMove(player, aiuto.fromId, aiuto.toId, Math.min(aiuto.n, capAiuto));
            }
        }

        // --- FASE 4 · spostamento ---
        // Tante mosse quante ne concede il motore (una prima del ciclo III, poi
        // fino a tre da cinque uomini, oppure una a catena che le chiude tutte).
        for (let k = 0; k < 3 && GA().phaseOf(player) === 'sposta' && (player.spostamentiRimasti || 0) > 0; k++) {
            const stm = popState(player, s, og);
            // Chi ha una MARCIA muove la colonna verso la punta; se non c'è un
            // passo avanti da fare, vale lo spostamento di sempre.
            const mossa = marchMove(player, s, stm) || movePlan(player, s, stm, og);
            if (!mossa) break;
            const r = GA().finalMove(player, mossa.fromId, mossa.toId, mossa.n);
            yield r;
            if (!r || r.ok === false) break;
        }
    }

    // ============================================================
    // DRIVER — fa scorrere i turni dei bot finché non tocca a un umano.
    // ============================================================

    let timer = null;
    let active = false;
    let velocita = 600;          // ms fra un'azione e la successiva

    function currentPlayer() {
        const t = R().turnoDi();
        return R().players().find(p => p.id === t) || null;
    }

    function botOfTurn() {
        const p = currentPlayer();
        return isBot(p) ? p : null;
    }

    function emit(type, player, result) {
        if (typeof api.onEvent === 'function') {
            try { api.onEvent({ type, player, result }); } catch (e) { console.error(e); }
        }
    }

    // La scena della battaglia si vede anche quando attacca l'IA: la carica, il
    // lampo e i caduti sono il modo in cui la partita si racconta. Quello che il
    // bot NON fa è muovere la telecamera: `playBattleFx` disegna dove le province
    // già stanno, `fitToProvinces` invece inquadra d'ufficio — e con una battaglia
    // ogni pochi decimi di secondo la mappa diventava un frullatore.
    function showResult(player, result) {
        if (!result) return;
        // La scena si vede solo se almeno una delle due province è fuori dalla
        // nebbia: una battaglia dall'altra parte del mondo non deve arrivare a
        // chi non potrebbe saperne nulla (Risiko.isVisible → null = nessuna
        // nebbia, cioè editor o vista generale).
        const guardabile = !R().isVisible ||
            R().isVisible(result.toId) || R().isVisible(result.fromId);
        if (result.battle && guardabile && R().playBattleFx) R().playBattleFx(result);
        emit('action', player, result);
    }

    function playTurn(player) {
        active = true;
        emit('start', player, null);
        const it = turnScript(player);

        // ANTI-STALL (bug dell'utente: "più regni si bloccano, si riattivano solo con
        // Ctrl+F5"). Se una qualsiasi delle chiamate del `tick` — showResult, endTurn,
        // botOfTurn, playTurn ricorsivo — lancia un'eccezione, il setTimeout successivo
        // non viene armato e `active` resta true PER SEMPRE: da lì `Bot.run` rifiuta
        // ("sto già girando") e `maybeDriveBots` non prova nemmeno a ripartire perché
        // `isRunning()` continua a dire di sì. Il watchdog del motore headless
        // (`Risiko.driveBots`) non sblocca (rientra e rispetta lo stesso guard),
        // quindi l'unica cura era il reload. Ora ogni ramo del tick è avvolto in un
        // try/catch che, se qualcosa esplode, RESETTA `active` e lascia che la catena
        // riparta al prossimo giro di watchdog invece di piantarsi.
        const bail = (err) => {
            console.error('[bot] tick interrotto', err);
            try { clearTimeout(timer); } catch (e) {}
            timer = null;
            active = false;
            try { emit('idle', currentPlayer(), null); } catch (e) {}
        };

        const tick = () => {
            let step;
            try { step = it.next(); }
            catch (err) { console.error('[bot] turno interrotto', err); step = { done: true }; }

            if (!step.done) {
                try { showResult(player, step.value); }
                catch (err) { bail(err); return; }
                timer = setTimeout(tick, velocita);
                return;
            }

            // SALVAGUARDIA multi-client (bug dell'utente: "un bug mi impedisce di
            // giocare il mio turno"). Chiudo il turno SOLO se è ancora quello del bot
            // che ho appena giocato. applyCloudState→applyTurnState sovrascrive
            // `turnoDi` da OGNI snapshot in arrivo, senza protezione: con una plancia
            // aperta (o un echo di Firebase) `turnoDi` può essere passato all'UMANO
            // mentre il turnScript girava, e allora GA().endTurn() chiuderebbe il
            // turno di chi c'è ORA — cioè l'umano, saltandolo. Se non è più il mio
            // bot, mollo: allo stato autorevole ci pensa il prossimo snapshot.
            let stillMine = false;
            try { stillMine = !!R() && R().turnoDi() === player.id; }
            catch (err) { bail(err); return; }
            if (!stillMine) {
                active = false;
                try { emit('idle', currentPlayer(), null); } catch (e) {}
                return;
            }

            let fine;
            try { fine = GA().endTurn(); }
            catch (err) { bail(err); return; }
            try { emit('end', player, fine); } catch (e) {}
            timer = setTimeout(() => {
                let next = null;
                try { next = botOfTurn(); }
                catch (err) { bail(err); return; }
                if (next) {
                    try { playTurn(next); }
                    catch (err) { bail(err); }
                    return;
                }
                active = false;
                try { emit('idle', currentPlayer(), null); } catch (e) {}
            }, velocita);
        };

        timer = setTimeout(tick, velocita);
    }

    // Da chiamare dopo ogni fine turno umano (e all'apertura della pagina):
    // se tocca a un bot, la catena parte e si ferma da sola quando torna a un
    // giocatore in carne e ossa.
    function run() {
        if (active) return false;
        if (!R() || !R().isAdmin()) return false;   // scrive lo stato: solo chi può
        const p = botOfTurn();
        if (!p) return false;
        // I confini arrivano in differita (vedi neighborsReady in app.js): far
        // giocare un bot prima vorrebbe dire fargli vedere una mappa di isole —
        // niente attacchi, niente strade, turno buttato. Si aspetta e basta.
        if (R().neighborsReady && !R().neighborsReady()) {
            clearTimeout(timer);
            timer = setTimeout(run, 300);
            return false;
        }
        playTurn(p);
        return true;
    }

    function stop() {
        clearTimeout(timer);
        timer = null;
        active = false;
    }

    // Assegna una strategia a ogni regno tranne quello umano (usato da setup.js).
    function assignStrategies(players, humanId, rng) {
        const rand = rng || Math.random;
        // `humanId` può essere un id singolo (com'era), oppure un Set/array di id:
        // i regni umani sono più d'uno quando si seguono 2+ regni con l'IA sugli altri.
        const umani = (humanId instanceof Set) ? humanId
            : new Set((Array.isArray(humanId) ? humanId
                : (humanId === null || humanId === undefined ? [] : [humanId])));
        const mazzo = [];
        while (mazzo.length < players.length) KEYS.forEach(k => mazzo.push(k));
        // mescolata: due regni vicini non devono per forza giocare allo stesso modo
        for (let i = mazzo.length - 1; i > 0; i--) {
            const j = Math.floor(rand() * (i + 1));
            [mazzo[i], mazzo[j]] = [mazzo[j], mazzo[i]];
        }
        let k = 0;
        players.forEach(p => {
            p.bot = umani.has(p.id) ? null : mazzo[k++];
        });
        return players;
    }

    // ---------- IL CONSIGLIO (registro del turno → educare i bot) ----------
    // Cosa farebbe l'IA al posto di un regno, SENZA muovere niente: lo legge il
    // registro del turno (game-actions.js) per mettere accanto alla mossa di un
    // umano quella che avrebbe fatto un bot, così si confrontano gli stili e si
    // tarano soglie e pesi su come gioca davvero la gente. Per un umano si usa
    // la strategia del regno se ne ha una, altrimenti l'Equilibrato.
    // Non deve sporcare il turno di un bot in corso: la memoria del turno
    // (respinti) si mette da parte e si rimette com'era.
    function advice(player, fase) {
        if (!player) return null;
        const chiave = (player.bot && STRATEGIES[player.bot]) ? player.bot : 'espansione';
        const salva = turnMemo;
        try {
            resetTurnMemo();
            const s0 = STRATEGIES[chiave];
            const og = objectiveState(player);
            const st = popState(player, s0, og);
            const s = situational(player, s0, st);
            if (fase === 'schiera') {
                return { strategia: chiave,
                         schiera: deployPlan(player, s, st, og).map(x => ({ p: x.id, n: x.n })) };
            }
            if (fase === 'attacca') {
                const b = bestAttack(player, s, st, 0, og);
                if (!b) return { strategia: chiave, attacco: null };
                const A = engagedFor(b, s);
                return { strategia: chiave, soglia: Math.round(s.soglia * 100), attacco: {
                    da: b.fromId, verso: b.toId, dif: b.target.owner || 'Neutrale',
                    A, D: b.target.troops, P: Math.round(winProb(A, b.target, b.fromId) * 100)
                } };
            }
            return null;
        } catch (e) {
            return null;
        } finally {
            turnMemo = salva;
        }
    }

    const api = {
        STRATEGIES, KEYS,
        advice,
        isBot, strategyOf, labelOf, assignStrategies, wouldAcceptPact,
        run, stop, playTurn,
        // Diagnostica/banco di prova (NON usato dal gioco): il cervello del turno
        // e il regno di turno, per un driver headless che li faccia girare in
        // modo sincrono (scripts/_dev-sim.html). Sono riferimenti alle stesse
        // funzioni interne: non cambiano nulla del comportamento.
        turnScript, botOfTurn,
        // Vista semplice da telefono: il posto consigliato per la PRIMA Capitale di un
        // regno umano, con lo stesso criterio dei bot (capitalScore via siteFor).
        // Restituisce l'id della provincia o null.
        suggestCapital(player) {
            try { const p = siteFor(player, 'capitale', null, null); return p ? p.id : null; }
            catch (e) { return null; }
        },
        // La famiglia di fede di un regno (Capitale → dottrina → maggioranza delle
        // province): la stessa che pesa sui patti, riusata dalla chat del Papa.
        faithFamilyOf,
        warPlan,
        // Chat (player-board.js): lo scambio che il bot proporrebbe DAVVERO a
        // `altro` adesso, con lo stesso calcolo del suo turno (chatTradeOffer);
        // null = niente che gli convenga. Le tendenze del Difficile (carovane di
        // sua iniziativa dal terzo ciclo) non c'entrano: una richiesta si valuta
        // nel merito.
        chatTradeIdea(player, altro) {
            try {
                let s = hardProfile(player, gracePush(player, strategyOf(player)));
                if (!s || !altro) return null;
                const og = hardObjectives(player, s, objectiveState(player));
                s = hardLateProfile(s, og);
                return chatTradeOffer(player, altro, s, popState(player, s, og), og);
            } catch (e) { return null; }
        },
        isRunning: () => active,
        speed(ms) { if (ms > 0) velocita = ms; return velocita; },
        onEvent: null
    };

    root.Bot = api;

})(typeof window !== 'undefined' ? window : globalThis);
