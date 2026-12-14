// ============================================================================
//  OBIETTIVI DI PRESTIGIO (§10) — il BINARIO STORICO di ogni regno. Modulo PURO.
//  Come popularity.js e religions.js: qui vivono le REGOLE, app.js fornisce le
//  letture dello stato via un "contesto" (ctx) e player-board.js disegna.
//  Nessuna dipendenza dal DOM: così è testabile e non può divergere fra la
//  plancia e l'IA.
//
//  L'IMPIANTO (regola dell'utente). Gli obiettivi non sono più tre righe fisse
//  per (regno, ciclo): ogni regno ha un BINARIO, cioè la sequenza dei capitoli
//  della sua storia. Il binario NON è indicizzato per ciclo, ma per dove il
//  regno è arrivato nella PROPRIA storia (`player.capitolo`): chi compie un
//  capitolo avanza al successivo, chi non ce la fa lo rifà in intensità minore.
//  Così un regno martellato non resta indietro per sempre (rifà il suo capitolo,
//  che è un obiettivo che PUÒ fare) e un regno che corre non trova obiettivi già
//  completati (riceve il pezzo di storia successivo, non un numero più grande a
//  caso). L'adattamento cambia il PASSO e l'INTENSITÀ, mai il soggetto: il
//  filone storico guida tutto.
//
//  Un capitolo è un blocco di TRE voci — Primario 5 · Secondario 3 · Terziario 2
//  (la forma che il catalogo ha sempre avuto). Ogni voce è un TEMPLATE (21
//  archetipi coprono tutto) più argomenti JSON puri, quindi un'assegnazione si
//  SERIALIZZA e vive nel salvataggio: `test` e `hint` si ricostruiscono al volo.
//
//  Le tre INTENSITÀ (`resistere` · `avanzare` · `eccedere`) sono lo stesso
//  capitolo raccontato a tre scale: l'autore scrive tre ancore e un passo, il
//  generatore sceglie la soglia dentro quella banda.
//
//  Spunta = DAL VIVO (regola dell'utente): `completato` riflette lo stato
//  ATTUALE. Un obiettivo "conquista e difendi" o "costruisci un Mercato" conta
//  solo se lo TIENI quando si fanno i conti (a fine ciclo). Nessun latch.
//
//  I capitoli I e II sono i 60 obiettivi del foglio Obiettivi.xlsx (revisione
//  dell'utente 2026-08-26), riparametrizzati senza cambiarne una soglia:
//  l'ancora `avanzare` di ogni voce È il numero scritto a mano. Il testo del
//  foglio resta la fonte di verità.
//
//  Dal capitolo III in poi il foglio non arriva: i capitoli lunghi si scrivono
//  regno per regno seguendo docs/BINARI_STORICI.md (l'Inghilterra è il primo
//  binario steso fino all'VIII). Le ancore nuove non hanno un foglio dietro, ma
//  la stessa regola: `avanzare` è quel che si chiede a un regno in salute,
//  `resistere` quel che si chiede a uno che le sta prendendo.
// ============================================================================
(function (root) {
    'use strict';

    // --- Insiemi di province (id SVG) -------------------------------------
    // al-Andalus: le province che al Mille nascono musulmane (data/start_religions.js).
    // "3 province che in partenza erano arabe" = 3 di queste ancora tue.
    const ANDALUS = new Set(['Toledo', 'Badajoz', 'Andalusia', 'Granada', 'Valencia', 'Alentejo']);
    // Penisola iberica (per lo sbarco dei Mori "2 province iberiche").
    const IBERIA = new Set(['Galicia', 'Asturias', 'Navarra', 'Castile', 'Aragon', 'Catalonia',
        'Toledo', 'Estremadura', 'Valencia', 'Badajoz', 'Alentejo', 'Andalusia', 'Granada']);
    // Isole Britanniche (per "unifica l'isola" inglese).
    const BRITISH = new Set(['Home_Counties', 'East_Anglia', 'Midlands', 'Wales', 'West_Country',
        'Yorkshire', 'Lancashire', 'Lowlands', 'Highlands', 'Leinster', 'Ulster', 'Munster', 'Connaught']);
    // Coste mediterranee, per regione (raggiungibili dal regno interessato).
    const MED_FR = new Set(['Provence', 'Languedoc', 'Rhone']);        // Francia → crociata
    const ADRIATIC = new Set(['Croatia', 'Dalmatia', 'Istria']);      // Ungheria → Adriatico
    const LEVANT = new Set(['Lebanon', 'Syria', 'Palestine']);         // Abbasidi → Levante
    // Ciclo II: la costa francese dove sbarca l'Inghilterra (Impero angioino).
    // I Bassi Paesi francesi (Artois, la Fiandra rimasta alla corona) stanno qui
    // fra Piccardia e Fiandre: sono suolo di Francia sia per l'attacco inglese
    // sia per la difesa francese. Le Fiandre (contea filo-inglese) restano.
    const NORMANDY_FR = new Set(['Normandy', 'Brittany', 'Picardy', 'Flanders', 'French_Low_Countries', 'Aquitaine', 'Burgundy']);
    // Ciclo II: cuore della Grecia, oltre a Macedonia/Bulgaria già bizantine dal Ciclo I.
    const GREECE = new Set(['Thessalia', 'Attica', 'Peloponnese', 'Crete', 'Albania', 'Northern_Thrace']);
    // Ciclo II: l'Egitto, meta dell'espansione dei Mori verso est.
    const EGYPT = new Set(['Matruh', 'Lower_Egypt', 'Upper_Egypt', 'Middle_Egypt', 'Egyptian_Desert']);
    // Ciclo II: le isole del Mediterraneo occidentale, meta navale di Castiglia.
    const ISLANDS = new Set(['Sicily', 'Sardinia']);
    // Ciclo II: le province di Terra Santa prese dai crociati (Francia/Bisanzio), da riconquistare.
    const HOLY_LAND = new Set(['Palestine', 'Aleppo', 'Lebanon', 'Syria']);
    // L'Irlanda intera: quattro province, il capitolo V inglese (prenderla tutta
    // è caro, ed è il punto — è la conquista che fa mollare la presa sul continente).
    const IRELAND = new Set(['Leinster', 'Ulster', 'Munster', 'Connaught']);
    // Le terre angioine sul continente, Fiandre ESCLUSE: il capitolo III inglese
    // chiede una provincia di Francia *e* le Fiandre, quindi le due richieste
    // devono poter cadere su province diverse.
    const FRANCIA = new Set(['Normandy', 'Brittany', 'Picardy', 'Maine_Anjou', 'Poitou',
        'Guyenne', 'Aquitaine', 'Burgundy']);
    // Il Nuovo Mondo: la costa atlantica delle Tredici Colonie, dove approda la
    // rotta lunga del Veliero (§9.2) e dove l'Inghilterra fonda il suo insediamento.
    const AMERICA = new Set(['Maine', 'New_Hampshire', 'Massachusetts', 'Connecticut', 'New_York',
        'New_Jersey', 'Delaware', 'Maryland', 'Virginia', 'North_Carolina', 'South_Carolina',
        'Georgia', 'Florida']);
    // L'Oriente: le coste dell'India e quelle africane sulla rotta delle Indie.
    // Un solo insieme apposta — la meta è "verso oriente", e la storia si scrive
    // dove il mare porta la spedizione.
    const INDIE = new Set(['Sindh', 'Gujarat', 'Bombay', 'Travancore', 'Madras', 'Andhra',
        'Orissa', 'Bengal', 'Ceylon',
        'Senegal', 'Gambia', 'Guinea', 'Ivory_Coast', 'Ghana', 'Nigeria', 'Niger_Delta', 'Gabon',
        'North_Angola', 'South_Angola', 'Namaqualand', 'Cape_Colony', 'Eastern_Cape', 'Zululand',
        'Mocambique', 'Zanzibar', 'Kenya', 'Somaliland']);
    // Ciclo III bizantino: l'Anatolia asiatica, tutta — 9 province, quel che
    // resta di Bisanzio dopo Manzikert e quel che i Comneni si riprendono.
    const ANATOLIA = new Set(['Trabzon', 'Hudavendigar', 'Aydin', 'Konya', 'Kastamonu',
        'Ankara', 'Erzurum', 'Diyarbakir', 'Adana']);
    // Ciclo III bizantino: oltre la Palestina, verso il deserto e il Libano —
    // la meta SOLO se Bisanzio ha tenuto Gerusalemme (§10, voce condizionale).
    const TRANSGIORDANIA = new Set(['Transjordan', 'Lebanon']);
    // Ciclo IV bizantino: lo sbarco normanno al contrario — Sicilia e Calabria,
    // le due sole terre da prendere via mare.
    const SICILIA_CALABRIA = new Set(['Sicily', 'Calabria']);
    // Ciclo V bizantino: l'Italia meridionale oltre la testa di ponte, se tenuta.
    const ITALIA_SUD = new Set(['Abruzzo', 'Umbria', 'Campania', 'Apulia', 'Calabria']);
    // Ciclo VIII bizantino: le terre che nel Mille erano musulmane e che
    // Bisanzio può realisticamente raggiungere — frontiera anatolica,
    // Mesopotamia, Levante dei Mori e la Sicilia degli emiri
    // (data/start_religions.js, non calcolato: sono le stesse eccezioni,
    // lette una volta e fissate qui come per ANDALUS).
    const ISLAM_ORIGINE = new Set(['Sicily', 'Diyarbakir', 'Mosul', 'Deir_Ez_Zor', 'Aleppo',
        'Syria', 'Palestine', 'Lebanon', 'Transjordan', 'Sinai']);
    // Le regioni dei capitoli III-VIII degli altri otto binari (docs/BINARI_STORICI.md,
    // §"Le regioni" — id verificati su data/map_data.js).
    const MAGHREB = new Set(['Inner_Morocco', 'Oran', 'Constantine', 'Tunisia', 'Tripoli']);
    const ITALIA_NORD = new Set(['Piedmont', 'Lombardy', 'Venetia', 'Tuscany', 'Romagna']);
    const GERMANIA = new Set(['Anhalt', 'Saxony', 'Franconia', 'Bavaria', 'Rhineland', 'Hesse', 'Brandenburg']);
    const AUSTRIA_EST = new Set(['Austria', 'Bohemia', 'Moravia', 'Silesia', 'Styria', 'Tyrol']);
    const RENO = new Set(['Rhineland', 'Flanders', 'Picardy']);
    const BALTICO = new Set(['East_Prussia', 'West_Prussia', 'Pomerania', 'Courland']);
    const POLONIA = new Set(['Mazovia', 'Posen', 'Silesia', 'West_Galicia', 'East_Galicia', 'Volhynia']);
    // La marcia a oriente del ducato (Polonia C2): le terre lituano-rutene in cui
    // la Polonia si espande dopo lo sbocco al mare. È una `regione` scalabile, non
    // un elenco fisso: un ducato che ha già preso Vilnius e Brest nel ciclo I non
    // deve trovarsi un Primario già compiuto al turno 1 del ciclo II — il ratchet
    // (misura + passo) gli chiede comunque di spingersi oltre. Trabocca in RUS_NORD
    // per chi le possiede già tutte.
    const POLONIA_EST = new Set(['Vilnius', 'Brest', 'Minsk', 'Volhynia', 'Mogilev']);
    const PANNONIA = new Set(['Central_Hungary', 'Transdanubia', 'West_Slovakia', 'East_Slovakia', 'Slavonia']);
    // NB: l'id SVG della Serbia è `Northern_Serbia` (nome mostrato "Serbia"); il
    // vecchio `'Serbia'` era un id morto che non combaciava con nessuna provincia
    // posseduta — la regione contava 6 province invece di 7. Corretto.
    const BALCANI = new Set(['Northern_Serbia', 'Bosnia', 'Bulgaria', 'Macedonia', 'Albania', 'Wallachia', 'Moldavia']);
    // I Balcani occidentali (Bisanzio C6, "la rinascita imperiale"): la costa
    // dalmato-albanese che l'impero riprende risalendo dall'Epiro. È una `regione`
    // scalabile, non l'elenco fisso Albania/Serbia/Montenegro che nasceva già
    // compiuto per chi le teneva. Trabocca verso la Pannonia (il Danubio).
    const BALCANI_OVEST = new Set(['Albania', 'Northern_Serbia', 'Montenegro', 'Bosnia', 'Macedonia']);
    const RUS_NORD = new Set(['Novgorod', 'Moscow', 'Tver', 'Pskov', 'Smolensk', 'Ryazan']);
    // La Rutenia contesa fra Polonia e Rus' (Bielorussia + Ucraina): le terre che
    // le due corone si strappano a vicenda. La usano Polonia C7 ("Verso la Russia",
    // trabocca a est in RUS_NORD) e Kievan Rus' C6 ("L'invasione d'Europa",
    // trabocca a ovest in POLONIA). Scalabile: un elenco fisso Kiev/Mogilev nasceva
    // già compiuto per chi le teneva.
    const RUTENIA = new Set(['Kiev', 'Chernihiv', 'Mogilev', 'Minsk', 'Brest', 'Volhynia']);
    // La finestra sul Baltico di Pietro il Grande (Kievan Rus' C8): Ingria e
    // Carelia più le province baltiche estoni-livoni. Trabocca verso il Baltico
    // prussiano (BALTICO).
    const BALTICO_NORD = new Set(['Ingria', 'East_Karelia', 'Talinn', 'Tartu', 'Riga']);
    const EST_RUSSO = new Set(['Kazan', 'Astrakhan', 'Ural', 'Uralsk', 'Perm', 'Tartaria']);
    // Il Caucaso (Kievan Rus' C5, "Le terre orientali armate"): la discesa verso il
    // Caucaso e la Transcaucasia. Scalabile, non l'elenco fisso Stavropol/Dagestan;
    // trabocca in Persia (le guerre russo-persiane) per chi lo tiene tutto.
    const CAUCASO = new Set(['Stavropol', 'Dagestan', 'Kuban', 'Georgia', 'Azerbaijan', 'Armenia']);
    // La Siberia (Kievan Rus', capitolo VII): non è nel foglio delle regioni
    // originali — la marcia di Yermak, id verificati sulla mappa.
    const SIBERIA = new Set(['Krasnoyarsk', 'Buryatia', 'Irkutsk', 'Tomsk', 'Trans_Baikal',
        'Sakhalin', 'Chukotka', 'Kamchatka', 'Amur']);
    const MESOPOTAMIA = new Set(['Baghdad', 'Basra', 'Mosul']);
    const PERSIA = new Set(['Isfahan', 'Fars', 'Khorasan', 'Persian_Kurdistan', 'Irakajemi', 'Tabriz', 'Urmia']);
    // La Persia spezzata in due frontiere per i secondari abbasidi (C2/C3), così
    // non sono l'elenco fisso Isfahan/Irakajemi e Semnan/Khorasan che nasceva già
    // compiuto. OVEST (le marche occidentali, C2) trabocca a EST; EST (l'altopiano
    // orientale, C3) è l'ultima frontiera. Il full PERSIA resta al C4 (ab4-2).
    const PERSIA_OVEST = new Set(['Isfahan', 'Irakajemi', 'Persian_Kurdistan', 'Tabriz', 'Urmia']);
    const PERSIA_EST = new Set(['Semnan', 'Khorasan', 'Kerman', 'Mazandaran', 'Fars']);
    // La penisola arabica: le tre province della penisola sulla mappa (Nejd,
    // Yemen, Oman). Usata da Abbasidi (C4/C5) e Mori (C5).
    const ARABIA = new Set(['Nejd', 'Yemen', 'Oman']);
    // Baltico orientale (Sacro Romano Impero C4): «una provincia baltica tra
    // Tallin, Tartu, Riga e Courland» — possederne almeno una.
    const BALTICO_EST = new Set(['Talinn', 'Tartu', 'Riga', 'Courland']);
    // La via del Baltico (Kievan Rus' C3, obiettivo terziario — regola dell'utente):
    // sul Baltico vale QUALSIASI delle cinque, non solo la costa prussiana. Set a
    // sé per non toccare BALTICO, usato da altri obiettivi.
    const BALTICO_RUS = new Set(['Talinn', 'Tartu', 'Riga', 'Courland', 'East_Prussia']);
    // Cuore dell'impero (Sacro Romano Impero C6): «fonda 2 città tra Austria,
    // Bohemia e Franconia».
    const IMPERO_CENTRO = new Set(['Austria', 'Bohemia', 'Franconia']);
    // «Conquista o Sicilia o Creta» (Mori C3): possederne almeno una.
    const SICILIA_CRETA = new Set(['Sicily', 'Crete']);
    // I Balcani d'Ungheria (Ungheria C2, regola dell'utente): la costa
    // adriatica e il suo retroterra, dall'Istria al Montenegro.
    const BALCANI_HU = new Set(['Istria', 'Slovenia', 'Croatia', 'Bosnia', 'Dalmatia', 'Montenegro']);
    // Le coste bizantine sul MEDITERRANEO (Bisanzio C2, regola dell'utente):
    // stessa logica di MED_FR, un elenco di province. Restano fuori quelle il
    // cui approdo cade sul MAR NERO — misurato con MapAnchors.seaAnchor sulla
    // mappa vera: Eastern_Thrace, Northern_Thrace, Bulgaria e anche
    // Hudavendigar, il cui ormeggio sta a nord del Bosforo.
    const MED_BIZ = new Set(['Western_Thrace', 'Macedonia', 'Thessalia', 'Attica', 'Peloponnese',
        'Crete', 'Albania', 'Aydin', 'Konya', 'Adana']);
    // Africa centro-orientale (Abbasidi C5, richiesta dell'utente): il Corno
    // d'Africa e la costa swahili — Eritrea, Somalia, Kenya e dintorni.
    const AFRICA_CE = new Set(['Eritrea', 'Somaliland', 'Kenya', 'Zanzibar', 'Tanganyika', 'Mocambique', 'Uganda']);
    // Africa sub-sahariana, Maghreb ESCLUSO (Francia C8, richiesta dell'utente:
    // «solo Africa, escludi il Maghreb»): le coste atlantiche e orientali.
    const AFRICA = new Set(['Senegal', 'Gambia', 'Guinea', 'Ivory_Coast', 'Ghana', 'Nigeria',
        'Niger_Delta', 'Gabon', 'North_Angola', 'South_Angola', 'Namaqualand', 'Cape_Colony',
        'Eastern_Cape', 'Zululand', 'Mocambique', 'Zanzibar', 'Kenya', 'Somaliland', 'Eritrea',
        'Tanganyika', 'Uganda']);
    // Le due Americhe coloniali (docs/BINARI_STORICI.md, direzione dell'utente 2026-09-14):
    // AMERICA (sopra) è il Nord — la meta inglese. Queste due sono per i binari coloniali
    // iberici: la Spagna punta a centro+sud, il Portogallo al sud (Brasile). Id verificati
    // su data/map_data.js (spazi → underscore). NON ancora agganciate a nessun capitolo:
    // sono la regione pronta per quando si scriveranno i capitoli coloniali di Spagna/
    // Portogallo (serve prima decidere le mete distinte — §"nodo colonie" nel doc).
    const AMERICA_CENTRO = new Set(['Mexico', 'Veracruz', 'Guerrero', 'Oaxaca', 'Chiapas',
        'Jalisco', 'Bajio', 'Yucatan', 'Guatemala', 'Honduras', 'San_Salvador', 'Nicaragua',
        'Costa_Rica', 'Panama', 'Cuba', 'Haiti', 'Santo_Domingo', 'West_Indies']);
    const AMERICA_SUD = new Set([
        // Nuova Granada e Venezuela
        'Zulia', 'Miranda', 'Bolivar', 'Antioquia', 'Cundinamarca', 'Cauca', 'Guayana', 'Guaviare',
        // Ande: Ecuador, Perù, Alto Perù/Bolivia
        'Ecuador', 'Pastaza', 'Lima', 'Cajamarca', 'Arequipa', 'Ica', 'Acre', 'La_Paz', 'Potosi', 'Santa_Cruz',
        // Brasile
        'Para', 'Maranhao', 'Amazonas', 'Piaui', 'Ceara', 'Paraiba', 'Pernambuco', 'Bahia',
        'Goias', 'Mato_Grosso', 'Minas_Gerais', 'Rio_De_Janeiro', 'Sao_Paulo',
        // Río de la Plata, Cile, Cono Sud
        'Alto_Paraguay', 'Bajo_Paraguay', 'Chaco', 'Corrientes', 'Santa_Fe', 'Buenos_Aires',
        'Uruguay', 'Rio_Grande_Do_Sul', 'Parana', 'Santa_Catarina', 'Tucuman', 'Jujuy',
        'Antofagasta', 'Tarapaca', 'Santiago', 'Araucania', 'Rio_Negro', 'La_Pampa', 'Patagonia']);

    // Aggiunte per il ciclo III (obiettivi scritti dall'utente):
    //  ITALIA_FED  — l'Italia padana di Federico II (Sacro Impero cap III).
    //  EGYPT_SINAI — tutto l'Egitto più il Sinai (Mori cap III, «l'emirato d'Egitto»).
    const ITALIA_FED = new Set(['Lombardy', 'Venetia', 'Romagna', 'Emilia']);
    const EGYPT_SINAI = new Set(['Matruh', 'Lower_Egypt', 'Upper_Egypt', 'Middle_Egypt', 'Egyptian_Desert', 'Sinai']);

    // La Norvegia intera (binario di Danimarca, C«l'impero del Baltico»): le
    // quattro province del regno norvegese, Finnmark artico compreso. Id SVG
    // verificati su data/id_mapping.js (Oslo = Eastern_Norway, Bergen =
    // Western_Norway). «Tutte le province norvegesi» = tutte e quattro.
    const NORVEGIA = new Set(['Western_Norway', 'Eastern_Norway', 'Trondelag', 'Trondheim', 'Finnmark']);

    // Aggiunte per il ciclo IV (obiettivi scritti dall'utente, docs/CICLO4_RICERCA.md).
    const STRETTO = new Set(['Al_Rif', 'Fez']);
    const STEPPA_NERA = new Set(['Kuban', 'Stavropol', 'Kalmykia', 'Astrakhan', 'Uralsk']);
    const DALMAZIA_HU = new Set(['Dalmatia', 'Croatia', 'Slovenia', 'Styria']);
    const ARABIA_INTERA = new Set(['Hail', 'Hedjaz', 'Nejd', 'Yemen', 'Oman', 'Abu_Dhabi']);
    const REGNO_INGLESE = new Set([...BRITISH, 'Friesland', 'Holland', 'Gelre', 'French_Low_Countries']);
    const FINLANDIA = new Set(['Oulu', 'Ostrobothnia', 'Kuopio', 'Uusimaa', 'West_Karelia']);
    const INDIA_KHALJI = new Set(['Gujarat', 'Central_India', 'Sindh', 'Awadh']);
    const GIAPPONE_ISOLE = new Set(['Kyushu', 'Chubu', 'Kanto', 'Tohoku']);
    const COREA_SUD = new Set(['Busan', 'Yangho', 'Seoul']);
    const CINA_NORD = new Set(['Henan', 'Shandong', 'Xian', 'Nanjing']);
    // Ciclo V (docs/CICLO5_RICERCA.md): le province francesi sulla Manica e la Cina di mezzo.
    const CANALE_FR = new Set(['Normandy', 'Picardy', 'French_Low_Countries', 'Wallonia']);
    const CINA_CENTRO = new Set(['Shandong', 'Jiangsu', 'Suzhou', 'Zhejiang', 'Eastern_Hubei', 'Western_Hubei']);
    // Regioni dei mazzi del single player (js/objectives-solo.js).
    const FIANDRE = new Set(['Flanders', 'French_Low_Countries', 'Wallonia', 'Lowlands', 'Holland', 'Gelre']);
    const ITALIA_SUD_SICILIA = new Set(['Abruzzo', 'Campania', 'Apulia', 'Calabria', 'Sicily']);
    const SAHEL = new Set(['Mauritania', 'Inner_Mauritania', 'Western_Mali', 'Eastern_Mali', 'Timbuktu', 'Niger']);
    const NORDAFRICA = new Set([...EGYPT, 'Libya', 'Libyan_Desert', ...MAGHREB]);
    const POLONIA_EST_RUTENIA = new Set([...POLONIA_EST, ...RUTENIA]);
    const CARAIBI = new Set(['Cuba', 'Haiti', 'Santo_Domingo', 'West_Indies', 'Bahamas']);
    const ISOLE_MED = new Set(['Sicily', 'Sardinia', 'Corsica', 'Crete', 'Cyprus']);

    const SETS = {
        STRETTO, STEPPA_NERA, DALMAZIA_HU, ARABIA_INTERA, REGNO_INGLESE, FINLANDIA, INDIA_KHALJI, GIAPPONE_ISOLE,
        COREA_SUD, CINA_NORD, CANALE_FR, CINA_CENTRO, FIANDRE, ITALIA_SUD_SICILIA, SAHEL, NORDAFRICA, CARAIBI, ISOLE_MED, POLONIA_EST_RUTENIA,
        ITALIA_FED, EGYPT_SINAI, NORVEGIA,
        ANDALUS, IBERIA, BRITISH, MED_FR, ADRIATIC, LEVANT, NORMANDY_FR, GREECE, EGYPT,
        ISLANDS, HOLY_LAND, IRELAND, FRANCIA, AMERICA, INDIE,
        ANATOLIA, TRANSGIORDANIA, SICILIA_CALABRIA, ITALIA_SUD, ISLAM_ORIGINE,
        MAGHREB, ITALIA_NORD, GERMANIA, AUSTRIA_EST, RENO, BALTICO, POLONIA, POLONIA_EST, PANNONIA,
        BALCANI, BALCANI_OVEST, RUTENIA, BALTICO_NORD, RUS_NORD, EST_RUSSO, CAUCASO, SIBERIA, MESOPOTAMIA,
        PERSIA, PERSIA_OVEST, PERSIA_EST, ARABIA,
        BALTICO_EST, BALTICO_RUS, IMPERO_CENTRO, SICILIA_CRETA, BALCANI_HU, MED_BIZ, AFRICA_CE, AFRICA,
        AMERICA_CENTRO, AMERICA_SUD
    };

    // "una provincia" / "3 province": il testo di un obiettivo cambia col numero,
    // e a soglia 1 la forma plurale suonerebbe da macchina.
    const pl = (n, uno, molti) => n === 1 ? uno : n + ' ' + molti;

    // ------------------------------------------------------------------------
    //  TEMPLATES — gli archetipi di obiettivo.
    // ------------------------------------------------------------------------
    //  Ogni template dichiara una `misura(ctx, arg)` e il test è SEMPRE
    //  `misura >= soglia`. È questa uniformità che rende possibile generare: la
    //  stessa funzione che dice SE è fatto dice anche DOVE SEI, e quindi da dove
    //  far partire la soglia del ciclo nuovo.
    //
    //  `hint(arg, n)` è la lettura MACCHINA dello stesso obiettivo, per bot.js:
    //  la stessa richiesta spezzata in dati che un bot può confrontare con la
    //  mappa senza reinterpretare il testo italiano. Vocabolario: region (Set,
    //  min[, viaSea, ownedOnly, garrisonAny]) · province/provinces · gold ·
    //  stock (res, min) · roads · connected · connectedTypes · provCount ·
    //  garrisonCount/coastalGarrison ({count, threshold}) · mercato · city
    //  ({min, at, connected}) · ships · shipGarrison · popularity · security.
    //  Vive qui, non in bot.js, per la stessa ragione delle regole pure: un
    //  obiettivo e la sua spinta cambiano insieme, in un solo file.
    //
    //  `misuraCal` (facoltativa) è la misura usata per CALIBRARE la soglia
    //  quando differisce da quella del test: serve ai combinati, dove `misura`
    //  vale -1 finché la parte fissa non è soddisfatta e schiaccerebbe la stima.
    //
    //  Convenzione: una misura che vale -1 dice "non possiedi nemmeno il posto",
    //  così una soglia 0 significa "basta che sia tuo".
    const TEMPLATES = {
        // N province di una regione. La meta geografica, l'archetipo più storico.
        regione: {
            misura: (c, a) => c.ownedIds().filter(id => SETS[a.set].has(id)).length,
            tetto: a => SETS[a.set].size,
            hint: (a, n) => ({ region: SETS[a.set], min: n, viaSea: !!a.viaSea })
        },
        // Una provincia QUALUNQUE della regione, con almeno n uomini: radunare
        // un'oste su una costa, non conquistare la costa intera.
        regioneGuarnigione: {
            misura: (c, a) => c.ownedIds().reduce((m, id) =>
                SETS[a.set].has(id) ? Math.max(m, c.soldiersOn(id)) : m, -1),
            hint: (a, n) => ({ region: SETS[a.set], ownedOnly: true, garrisonAny: n })
        },
        // TUTTE le province elencate, ciascuna con almeno n uomini.
        province: {
            misura: (c, a) => a.ids.reduce((m, id) =>
                Math.min(m, c.owns(id) ? c.soldiersOn(id) : -1), Infinity),
            hint: (a, n) => ({ provinces: a.ids.slice(), min: n })
        },
        // Una provincia precisa, con almeno n uomini (n = 0 → basta possederla).
        provincia: {
            misura: (c, a) => c.owns(a.id) ? c.soldiersOn(a.id) : -1,
            hint: (a, n) => ({ province: a.id, min: n })
        },
        provCount: { misura: c => c.provCount(), hint: (a, n) => ({ provCount: n }) },
        // n province con almeno `arg.soglia` uomini ciascuna.
        guarnigioni: {
            misura: (c, a) => c.ownedIds().filter(id => c.soldiersOn(id) >= a.soglia).length,
            hint: (a, n) => ({ garrisonCount: { count: n, threshold: a.soglia } })
        },
        guarnigioniCostiere: {
            misura: (c, a) => c.ownedIds().filter(id => c.isCoastal(id) && c.soldiersOn(id) >= a.soglia).length,
            hint: (a, n) => ({ coastalGarrison: { count: n, threshold: a.soglia } })
        },
        // n province DI UNA REGIONE con almeno `arg.soglia` uomini ciascuna: il
        // gemello regionale di `guarnigioni`, per un "tieni N terre di un pezzo
        // di mondo, e tienile ARMATE" (l'Anatolia bizantina, non una guarnigione
        // qualunque sparsa nel regno).
        regioneGuarnigioni: {
            misura: (c, a) => c.ownedIds().filter(id => SETS[a.set].has(id) && c.soldiersOn(id) >= a.soglia).length,
            tetto: a => SETS[a.set].size,
            hint: (a, n) => ({ region: SETS[a.set], min: n, garrison: a.soglia })
        },
        // Il MINIMO di soldati fra le proprie province DI CONFINE — quelle che
        // toccano via terra un altro REGNO (regola dell'utente: solo i nemici,
        // NON le terre di nessuno). L'insieme non è un elenco fisso: si
        // ricalcola a ogni lettura sul confine VERO del momento (ctx.borderIds,
        // app.js), quindi un fronte che avanza o arretra sposta da sé quel che
        // l'obiettivo sorveglia. Senza confini con un nemico (un regno isolato,
        // o circondato solo da neutrali) non c'è niente da presidiare e la
        // misura torna Infinity: già fatto.
        guarnigioniConfine: {
            misura: c => {
                const b = c.borderIds();
                if (!b.length) return Infinity;
                return b.reduce((m, id) => Math.min(m, c.soldiersOn(id)), Infinity);
            },
            hint: (a, n) => ({ borderGarrison: n })
        },
        oro: { misura: c => c.monete, hint: (a, n) => ({ gold: n }) },
        scorte: { misura: (c, a) => c.scorteOf(a.res), hint: (a, n) => ({ stock: a.res, min: n }) },
        // Almeno n scorte di OGNI tipo di risorsa (il minimo fra i cinque tipi
        // del §6): «conserva 3 risorse per ogni tipo».
        scorteTutte: {
            misura: c => ['pietra', 'legno', 'argilla', 'grano', 'bestiame']
                .reduce((m, r) => Math.min(m, c.scorteOf(r)), Infinity),
            hint: (a, n) => ({ stockAll: n })
        },
        // CONTATORI SOSTENUTI NEL TEMPO (richiesta dell'utente). Il motore
        // (app.js/game-actions.js) li accumula turno per turno; qui si leggono da
        // ctx come qualunque altra misura. I due per-ciclo (tassa, popolarità)
        // contano i turni di QUESTO ciclo, «N su 10».
        // Conquiste via nave (sbarchi vinti), cumulative nella partita.
        conquisteNavali: { misura: c => c.navalConquests(), hint: (a, n) => ({ navalConquests: n }) },
        // Turni del ciclo con la tassazione alta (dura).
        turniTassaDura: { misura: c => c.taxDuraTurns(), tetto: () => 10, hint: (a, n) => ({ taxDuraTurns: n }) },
        // Turni del ciclo con la Popolarità almeno a `arg.livello`.
        turniPopolarita: {
            misura: (c, a) => c.popTurns(a.livello || 4),
            tetto: () => 10,
            hint: (a, n) => ({ popTurns: n, level: a.livello || 4 })
        },
        strade: { misura: c => c.roadCount(), hint: (a, n) => ({ roads: n }) },
        collegate: { misura: c => c.connectedCount(), hint: (a, n) => ({ connected: n }) },
        tipiCollegati: { misura: c => c.connectedTypes(), hint: (a, n) => ({ connectedTypes: n }) },
        // Province di UNA risorsa collegate alla Capitale (single player, la preparazione).
        collegateRisorsa: {
            misura: (c, a) => c.connectedOfRes ? c.connectedOfRes(a.res) : 0,
            hint: (a, n) => ({ connectedRes: a.res, min: n })
        },
        mercato: { misura: c => c.hasMercato() ? 1 : 0, hint: () => ({ mercato: true }) },
        // Un Mercato su una provincia PRECISA (il «gran mercato» di una città
        // nominata: Stoccolma = Svealand, Oslo = Eastern_Norway). È il gemello
        // mirato di `mercato`, che conta un mercato qualunque del regno: qui il
        // posto fa parte dell'obiettivo, non basta averlo altrove.
        mercatoProvincia: {
            misura: (c, a) => c.mercatoOn(a.id) ? 1 : 0,
            hint: a => ({ mercato: true, at: a.id })
        },
        // Possiedi una Fortezza (§6): booleano come `mercato`. Serve agli ultimi
        // capitoli di un binario che finisce sotto assedio — Polonia VIII,
        // Ungheria VI — dove il punto non è ESPANDERSI ma reggere l'urto.
        fortezza: { misura: c => c.hasFortress() ? 1 : 0, hint: () => ({ fortress: true }) },
        // Presidia la CAPITALE, dovunque sia ADESSO: il gemello di `provincia`
        // per un obiettivo che non può nominare una provincia fissa, perché la
        // Capitale si costruisce, si sposta e si conquista (§Capitale). Misura
        // -1 se il regno non ne ha una — non è "già fatto", è "non c'è nemmeno
        // il posto".
        capitale: {
            misura: c => { const id = c.capitalId(); return id ? c.soldiersOn(id) : -1; },
            hint: (a, n) => ({ capital: true, min: n })
        },
        // CONVERTI <REGIONE> (vocabolario di docs/BINARI_STORICI.md): quante
        // province della regione sono già della TUA famiglia di fede di stato.
        // È il rovescio di ANDALUS/ISLAM_ORIGINE — lì si conta chi è rimasto
        // dell'altra fede, qui chi è già arrivato alla propria (per conquista o
        // per scisma: `isOwnFaith` non guarda la fede di PARTENZA, guarda quella
        // di ADESSO).
        fede: {
            misura: (c, a) => c.ownedIds().filter(id => SETS[a.set].has(id) && c.isOwnFaith(id)).length,
            tetto: a => SETS[a.set].size,
            hint: (a, n) => ({ region: SETS[a.set], min: n, ownFaith: true })
        },
        // Una Città, eventualmente in un posto preciso (`at`) o collegata alla
        // rete (`connected`), con almeno n uomini.
        citta: {
            misura: (c, a) => {
                let ids = c.cityIds();
                if (a.at) ids = ids.filter(id => id === a.at);
                if (a.connected) ids = ids.filter(id => c.isConnected(id));
                return ids.reduce((m, id) => Math.max(m, c.soldiersOn(id)), -1);
            },
            hint: (a, n) => {
                const h = { city: true, min: n };
                if (a.at) h.at = a.at;
                if (a.connected) h.connected = true;
                return h;
            }
        },
        navi: { misura: c => c.shipCount(), hint: (a, n) => ({ ships: n }) },
        // Navi di un TIPO preciso: il Veliero non è una barca più grande, è
        // l'unica chiglia che attraversa un oceano (§9.2), e un capitolo che
        // chiede il Nuovo Mondo deve poter chiedere prima quella.
        naviTipo: {
            misura: (c, a) => c.shipCountOf(a.tipo),
            hint: (a, n) => ({ ships: n, shipType: a.tipo })
        },
        // Una Città dentro una REGIONE, con almeno n uomini. È il gemello di
        // `citta` con `at`: là il posto è una provincia sola (Kiev), qui è un
        // pezzo di mondo — «fonda un insediamento nel Nuovo Mondo» non può
        // nominare la provincia, perché quale sia lo decide dove approda la nave.
        cittaRegione: {
            misura: (c, a) => c.cityIds().reduce((m, id) =>
                SETS[a.set].has(id) ? Math.max(m, c.soldiersOn(id)) : m, -1),
            hint: (a, n) => ({ city: true, min: n, region: SETS[a.set] })
        },
        // Una Città FUORI da una regione, con almeno n uomini: il gemello
        // rovesciato di `cittaRegione` (come `fuoriRegione` sta a `regione`).
        // «una città sul continente» = una Città fuori dalle isole, dovunque
        // sul continente — non una provincia fissa.
        cittaFuoriRegione: {
            misura: (c, a) => c.cityIds().reduce((m, id) =>
                SETS[a.set].has(id) ? m : Math.max(m, c.soldiersOn(id)), -1),
            hint: (a, n) => ({ city: true, min: n })
        },
        // Quante CITTÀ in tutto il regno. Non è `citta`, che ne chiede UNA e la
        // sua guarnigione: qui conta il NUMERO, ed è la misura che distingue un
        // impero da un regno. Una Città costa 1000 monete più pietra, argilla e
        // bestiame (COSTS.citta), quindi tre o quattro insieme sono un traguardo
        // che i primi cicli non possono raggiungere — è per questo che i
        // capitoli tardi ci poggiano sopra (vedi LA SCALA DELL'AMBIZIONE).
        cittaCount: {
            misura: c => c.cityCount(),
            hint: (a, n) => ({ cityCount: n })
        },
        // Quante Città dentro una REGIONE: «fonda 2 Città nel Nuovo Mondo». Il
        // gemello di `cittaRegione` (che ne chiede una sola, con la guarnigione)
        // per i capitoli in cui il punto è quante se ne piantano, non quanto si
        // difende quella che c'è.
        cittaRegioneCount: {
            misura: (c, a) => c.cityIds().filter(id => SETS[a.set].has(id)).length,
            tetto: a => SETS[a.set].size,
            hint: (a, n) => ({ cityCount: n, region: SETS[a.set] })
        },
        // Quante FORTEZZE (§6: 2000 monete e sei risorse diverse). `fortezza` è
        // il booleano "ne hai una"; questo conta, per i capitoli d'impero.
        fortezze: {
            misura: c => c.fortressCount(),
            hint: (a, n) => ({ fortressCount: n })
        },
        // Quante province di una REGIONE hanno una nave ancorata: «costruisci una
        // nave sul Mediterraneo» (Bisanzio C2). Conta il POSTO dell'ormeggio, non
        // la nave qualunque — le coste sul Mar Nero non sono nell'elenco.
        naviRegione: {
            misura: (c, a) => c.shipIds().filter(id => SETS[a.set].has(id)).length,
            tetto: a => SETS[a.set].size,
            hint: (a, n) => ({ ships: n, region: SETS[a.set] })
        },
        // Quante province possiedi FUORI da una regione: «metti piede sul
        // continente» (Inghilterra C2) = una provincia fuori dalle isole.
        fuoriRegione: {
            misura: (c, a) => c.ownedIds().filter(id => !SETS[a.set].has(id)).length,
            hint: (a, n) => ({ outside: SETS[a.set], min: n })
        },
        // Nessuna provincia di una REGIONE è della famiglia di fede indicata,
        // chiunque la tenga (terre di nessuno comprese): «non ci devono essere
        // province musulmane in Iberia» (Castiglia C2, regola dell'utente).
        // Booleano come `mercato`: 1 = regione libera, 0 = no.
        regioneSenzaFede: {
            // `famiglia` può anche essere una confessione ('cattolici', 'protestanti'):
            // il single player la usa per «nessuna provincia cattolica in Irlanda».
            misura: (c, a) => [...SETS[a.set]].some(id => c.faithFamilyOf(id) === a.famiglia ||
                (c.faithKeyOf && c.faithKeyOf(id) === a.famiglia)) ? 0 : 1,
            hint: (a) => ({ region: SETS[a.set], clearOfFaith: a.famiglia })
        },
        // Le MIGLIORIE civiche ATTIVE sulla Capitale (§6.1, Sanità + Felicità,
        // max 10): «costruisci N edifici per il benessere». Le dormienti non
        // contano, come nella Popolarità.
        // Le migliorie di SANITÀ attive sulla Capitale (0-5): la stessa lettura
        // della Peste (GameRules.plagueTier). Ciclo IV: Francia, Mori, Ungheria, Bisanzio.
        sanita: {
            misura: c => (typeof c.sanitaCount === 'function' ? c.sanitaCount() : 0),
            tetto: () => 5,
            hint: (a, n) => ({ sanita: n })
        },
        migliorie: {
            misura: c => c.welfareBuilt(),
            tetto: () => 10,
            hint: (a, n) => ({ welfareBuildings: n })
        },
        // Una provincia con una nave ancorata e almeno n uomini a difenderla.
        naveGuarnigione: {
            misura: c => c.shipIds().reduce((m, id) => Math.max(m, c.soldiersOn(id)), -1),
            hint: (a, n) => ({ ships: 1, shipGarrison: n })
        },
        popolarita: { misura: c => c.popularity(), tetto: () => 5, hint: (a, n) => ({ popularity: n }) },
        sicurezza: { misura: c => c.sicurezza(), tetto: () => 5, hint: (a, n) => ({ security: n }) },
        // Il BENESSERE (§8): l'altra metà della Popolarità, e l'unica che non si
        // compra con la guardia — sale collegando risorse e cibo (§4). Un
        // capitolo che lo chiede sta chiedendo di governare, non di vincere: è il
        // contrappeso giusto a un secolo speso a conquistare.
        benessere: { misura: c => c.benessere(), tetto: () => 5, hint: (a, n) => ({ welfare: n }) },
        // POLITICA DEL REGNO (§8-bis, js/politics.js): quanto la corona pende
        // verso un ceto. Il grado vero (player.politica) va da −2 (Nobiltà forte)
        // a +2 (Popolo forte). Qui la misura è SEMPRE positiva — quanto si pende
        // DALLA PARTE chiesta — così `misura ≥ soglia` resta la regola di tutti:
        //   arg.lato = 'nobili' → −grado (−2 diventa 2)
        //   arg.lato = 'popolo' → +grado
        // Una soglia 2 = «fortemente» (il grado estremo), 1 = «orientata».
        politica: {
            misura: (c, a) => (a.lato === 'popolo' ? c.politicaGrade() : -c.politicaGrade()),
            tetto: () => 2,
            hint: (a, n) => ({ politics: a.lato || 'nobili', strength: n })
        },
        // Quanti CAVALIERI in armi in tutto il regno (§Cavalieri, data-cav).
        cavalieri: { misura: c => c.knightCount(), hint: (a, n) => ({ knights: n }) },
        // Quanti CANNONI in armi in tutto il regno (§Cannoni, data-cann; dal ciclo V).
        cannoni: { misura: c => c.cannonCount(), hint: (a, n) => ({ cannons: n }) },
        // ROTTA COMMERCIALE (§7): quanti scambi il regno ha concluso in QUESTO
        // ciclo (player.commerciCiclo, azzerato da closeCycle come popCiclo). È il
        // modo misurabile di «apri una rotta e mantienila fino a fine ciclo»:
        // tenere viva la rotta = continuare a commerciare durante il ciclo.
        rottaCommerciale: { misura: c => c.tradesThisCycle(), hint: (a, n) => ({ tradeRoute: n }) },
        // LOTTA DI FEDE (single player): «strappa N province ai regni di un'altra
        // fede». Siccome chi conquista CONVERTE la provincia (GameActions,
        // «la fede segue la spada»), la fede di adesso non basta a riconoscerle
        // a fine ciclo: l'elenco dei bersagli (`arg.ids`) lo fissa il generatore
        // quando assegna l'obiettivo — province di quella fede, non ancora tue —
        // e qui si conta quante di quelle sono diventate tue.
        conquisteFede: {
            misura: (c, a) => (a.ids || []).filter(id => c.owns(id)).length,
            tetto: a => (a.ids || []).length,
            hint: (a, n) => ({ provinces: (a.ids || []).slice(), min: 0, count: n })
        },
        // N province fra quelle ELENCATE (single player): «2 fra Char'kov,
        // Cherson e Tauride». Il gemello di `regione` per un elenco scritto a mano.
        elenco: {
            misura: (c, a) => (a.ids || []).filter(id => c.owns(id)).length,
            tetto: a => (a.ids || []).length,
            hint: (a, n) => ({ provinces: (a.ids || []).slice(), min: 0, count: n })
        },
        // UNO FRA (single player): basta UNA delle strade elencate, ognuna con la
        // sua soglia — «vara un Veliero, oppure metti da parte legno e oro per
        // vararlo». 1 = fatto, 0 = no.
        unoDi: {
            misura: (c, a) => (a.opzioni || []).some(p => {
                const t = TEMPLATES[p.tmpl];
                return t && t.misura(c, p.arg || {}) >= p.soglia;
            }) ? 1 : 0,
            tetto: () => 1,
            hint: (a) => ({ oneOf: (a.opzioni || []).length })
        },
        // Combinato: una parte SCALABILE (`capo`) più parti fisse (`altri`) che
        // vanno tutte soddisfatte. Finché le fisse non lo sono la misura è -1,
        // così l'obiettivo non risulta mai completo; per la calibrazione conta
        // però solo il capo, se no la soglia nascerebbe schiacciata.
        tutti: {
            misura: (c, a) => {
                const ok = a.altri.every(p => TEMPLATES[p.tmpl].misura(c, p.arg || {}) >= p.soglia);
                return ok ? TEMPLATES[a.capo.tmpl].misura(c, a.capo.arg || {}) : -1;
            },
            misuraCal: (c, a) => TEMPLATES[a.capo.tmpl].misura(c, a.capo.arg || {}),
            tetto: a => { const t = TEMPLATES[a.capo.tmpl]; return t.tetto ? t.tetto(a.capo.arg || {}) : Infinity; },
            hint: (a, n) => [TEMPLATES[a.capo.tmpl].hint(a.capo.arg || {}, n)]
                .concat(a.altri.map(p => TEMPLATES[p.tmpl].hint(p.arg || {}, p.soglia)))
        }
    };

    // ------------------------------------------------------------------------
    //  I BINARI — la storia di ogni regno, un capitolo per secolo.
    // ------------------------------------------------------------------------
    //  Un capitolo: { ciclo, epoca, tema, voci: [Primario, Secondario, Terziario] }.
    //  `ciclo` è il secolo a cui il capitolo APPARTIENE nella storia vera, non
    //  quello in cui lo si riceve: un regno lento arriva al capitolo III al
    //  quinto ciclo, e va bene così — è la sua storia che è andata più piano.
    //
    //  Una voce: { id, tipo, titolo, tmpl, arg, n:{resistere,avanzare,eccedere,passo},
    //  testo(n), check(n) }. `tipo` serve solo al chip colorato della plancia.
    //  L'ancora `avanzare` è la soglia scritta a mano sul foglio: a intensità
    //  `avanzare` il gioco chiede esattamente quello che chiedeva prima.
    //
    //  LA SCALA DELL'AMBIZIONE (regola dell'utente). Un capitolo tardo non può
    //  chiedere una cosa che era già fattibile nei primi cicli: al ciclo 6 o 7
    //  un regno ha venti province, migliaia di monete e una flotta, e sentirsi
    //  chiedere «prendi 2 province del Maghreb» — che poteva fare al ciclo 2 —
    //  non è un obiettivo, è già fatto. La regola per chi scrive un capitolo:
    //    I-II    la propria terra: 1-3 province vicine, il primo Mercato, la
    //            prima Città, le prime strade.
    //    III-IV  la regione confinante, o unificare la propria; guarnigioni
    //            che cominciano a costare (5-6 uomini a provincia).
    //    V       un TEATRO INTERO: tutta una regione, non una parte.
    //    VI      il primo CANCELLO DI SPESA — quel che i primi cicli non
    //            potevano permettersi: il Veliero (4000 monete, §9.2), la
    //            Fortezza (2000 più sei risorse), la seconda o terza Città.
    //    VII-VIII quel che può fare solo un IMPERO: teatri lontani raggiunti
    //            per mare, PIÙ Città o Fortezze insieme, tesori da migliaia,
    //            e una scala che nessun regno piccolo tocca.
    //  Il modo concreto di rispettare la scala è il combinato `tutti`: al ciclo
    //  7 non si chiede «una regione», si chiede «quella regione E una Città
    //  dentro» — la conquista da sola non basta più, bisogna anche restarci.
    //  I template che contano gli insediamenti (`cittaCount`,
    //  `cittaRegioneCount`, `fortezze`) esistono per questo.
    //
    //  QUEL CHE UN CAPITOLO NON PUÒ DARE PER SCONTATO (regola dell'utente): un
    //  EVENTO. L'invasione mongola (§Eventi) scatta al turno 21, ma l'Orda deve
    //  attraversare mezzo mondo e non è detto che arrivi in tempo — o che
    //  arrivi affatto, se il posto dove nasce è occupato. Un capitolo che
    //  chiedesse di «fermare l'Orda» sarebbe compiuto o impossibile per ragioni
    //  che non dipendono dal giocatore. Perciò i capitoli difensivi chiedono
    //  quel che il giocatore controlla — presidiare i confini, tenere unito il
    //  regno, erigere una Fortezza — e il testo non nomina mai un invasore che
    //  potrebbe non presentarsi. Lo stesso vale per ogni potenza che il gioco
    //  non mette sulla mappa (Ottomani, Ilkhanato, Timuridi): al più danno il
    //  NOME a un capitolo, mai la sua condizione di vittoria.
    const BINARI = {
        'Regno di Castiglia': [
            { ciclo: 1, epoca: '1000-1099', tema: 'La Reconquista comincia', voci: [
                { id: 'ca1', tipo: 'espansione', titolo: 'Reconquista',
                  tmpl: 'regione', arg: { set: 'ANDALUS' },
                  n: { resistere: 1, avanzare: 3, eccedere: 4, passo: 1 },
                  testo: n => `Conquista e difendi ${n} province che in partenza erano arabe.`,
                  check: n => `province con fede di partenza musulmana ≥ ${n}` },
                { id: 'ca2', tipo: 'economia', titolo: 'Il tesoro reale',
                  tmpl: 'oro', arg: {},
                  n: { resistere: 600, avanzare: 1000, eccedere: 1500, passo: 200 },
                  testo: n => `Conserva ${n} monete d’oro.`,
                  check: n => `monete ≥ ${n}` },
                { id: 'ca3', tipo: 'economia', titolo: 'Le strade di frontiera',
                  tmpl: 'strade', arg: {},
                  n: { resistere: 3, avanzare: 5, eccedere: 7, passo: 1 },
                  testo: n => `Costruisci ${n} strade nel tuo regno.`,
                  check: n => `strade nel regno ≥ ${n}` }
            ] },
            { ciclo: 2, epoca: '1100-1199', tema: 'Verso il Tago', voci: [
                // Capitolo tarato a mano sulla partita (regola dell'utente, ciclo II
                // della partita in corso): numeri FISSI, a ogni intensità.
                { id: 'ca2-1', tipo: 'espansione', titolo: 'Avanza la Reconquista', fisso: true,
                  tmpl: 'tutti', arg: { capo: { tmpl: 'provCount', arg: {} },
                                        altri: [{ tmpl: 'regioneSenzaFede', arg: { set: 'IBERIA', famiglia: 'musulmani' }, soglia: 1 }] },
                  n: { avanzare: 12 },
                  testo: n => `Possiedi ${n} province ed elimina la presenza araba dalla penisola iberica — a fine ciclo non deve restarvi nessuna provincia musulmana.`,
                  check: n => `province ≥ ${n} e nessuna provincia musulmana in Iberia` },
                { id: 'ca2-2', tipo: 'crescita', titolo: 'Il benessere del popolo', fisso: true,
                  tmpl: 'popolarita', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Chiudi il ciclo con una Popolarità di livello ${n}.`,
                  check: n => `Popolarità ≥ ${n}` },
                { id: 'ca2-3', tipo: 'navale', titolo: 'I cantieri di Castiglia', fisso: true,
                  tmpl: 'navi', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Costruisci una nave.',
                  check: n => `navi ≥ ${n}` }
            ] },
            // Ciclo III — Las Navas de Tolosa (1212) e la grande avanzata di
            // Ferdinando III: Córdoba 1236, Siviglia 1248. Le città riconquistate
            // si ripopolano; la frontiera con Granada si presidia; la Castiglia
            // affaccia sull'Atlantico (Cádiz, 1262). Obiettivi FISSI (utente).
            { ciclo: 3, epoca: '1200-1299', tema: 'Las Navas de Tolosa', voci: [
                { id: 'ca3-1', tipo: 'crescita', titolo: 'Castiglia e Aragona', fisso: true,
                  tmpl: 'cittaCount', arg: {},
                  n: { avanzare: 2 },
                  testo: n => `Ripopola le terre riconquistate: costruisci ${n} città nel tuo regno.`,
                  check: n => `città ≥ ${n}` },
                { id: 'ca3-2', tipo: 'espansione', titolo: 'La frontiera della cristianità', fisso: true,
                  tmpl: 'province', arg: { ids: ['Granada', 'Andalusia'] },
                  n: { avanzare: 13 },
                  testo: n => `Difendi le province di Granada e Andalusia con almeno ${n} uomini ciascuna.`,
                  check: n => `Granada e Andalusia possedute con soldati ≥ ${n}` },
                { id: 'ca3-3', tipo: 'navale', titolo: 'Nel Mediterraneo', fisso: true,
                  tmpl: 'conquisteNavali', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Esegui con successo una conquista navale.',
                  check: n => `conquiste navali ≥ ${n}` }
            ] },
            // Ciclo IV — Río Salado (1340) e Algeciras (1344): la guerra passa lo
            // Stretto. Obiettivi FISSI scritti dall’utente (2026-11-22, docs/CICLO4_RICERCA.md).
            { ciclo: 4, epoca: '1300-1399', tema: 'Río Salado e lo Stretto', voci: [
                { id: 'ca4-1', tipo: 'espansione', titolo: 'Río Salado', fisso: true,
                  tmpl: 'regioneSenzaFede', arg: { set: 'STRETTO', famiglia: 'musulmani' },
                  n: { avanzare: 1 },
                  testo: () => 'Porta la croce oltre lo Stretto: Al-Rif e Fez non devono restare musulmane (chi le tiene non conta, purché siano cristiane).',
                  check: () => 'nessuna provincia musulmana fra Al_Rif e Fez' },
                { id: 'ca4-2', tipo: 'economia', titolo: 'Le Atarazanas di Siviglia', fisso: true,
                  tmpl: 'scorte', arg: { res: 'legno' },
                  n: { avanzare: 10 },
                  testo: n => `Rifornisci i cantieri delle galee: conserva ${n} scorte di legno.`,
                  check: n => `scorte di legno ≥ ${n}` },
                { id: 'ca4-3', tipo: 'crescita', titolo: 'La Hermandad delle città', fisso: true,
                  tmpl: 'politica', arg: { lato: 'popolo' },
                  n: { avanzare: 2 },
                  testo: () => 'Le città fanno lega col re: chiudi il ciclo con una politica fortemente a favore del popolo.',
                  check: () => 'politica del regno fortemente verso il popolo (grado 2)' }
            ] },
            // Ciclo V — Colombo sbarca nelle Americhe (1492) e Alfonso V prende Napoli (1442).
            // Granada in partita è già castigliana. Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Colombo e Napoli', voci: [
                { id: 'ca5-1', tipo: 'navale', titolo: 'Colombo, 1492', fisso: true,
                  tmpl: 'regione', arg: { set: 'CARAIBI', viaSea: true },
                  n: { avanzare: 2 },
                  testo: n => `Varca l’oceano col Veliero: possiedi ${n} province dei Caraibi (Cuba, Haiti, Santo Domingo, Indie occidentali).`,
                  check: n => `province di CARAIBI possedute ≥ ${n}` },
                { id: 'ca5-2', tipo: 'espansione', titolo: 'Alfonso il Magnanimo', fisso: true,
                  tmpl: 'province', arg: { ids: ['Apulia', 'Abruzzo', 'Calabria'] },
                  n: { avanzare: 0 },
                  testo: n => `Prendi il Regno di Napoli: conquista Apulia, Abruzzo e Calabria.`,
                  check: n => `Apulia, Abruzzo e Calabria possedute` },
                { id: 'ca5-3', tipo: 'crescita', titolo: 'Il regno di Isabella', fisso: true,
                  tmpl: 'benessere', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Porta il Benessere del regno al livello ${n}.`,
                  check: n => `Benessere ≥ ${n}` }
            ] },
            // Ciclo VI — l'impero dove non tramonta il sole: il Veliero E
            // l'approdo insieme (`tutti`), perché la spedizione non è la nave in
            // mare, è dove scende.
            { ciclo: 6, epoca: '1500-1599', tema: 'I conquistadores', voci: [
                { id: 'ca6-1', tipo: 'navale', titolo: 'Cortés e i galeoni della Corona',
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'regione', arg: { set: 'AMERICA_CENTRO', viaSea: true } },
                      altri: [{ tmpl: 'naviTipo', arg: { tipo: 'vascello' }, soglia: 1 }]
                  },
                  n: { resistere: 1, avanzare: 2, eccedere: 3, passo: 1 },
                  testo: n => `Vara un Veliero e manda la Corona oltreoceano: conquista ${pl(n, 'una provincia', 'province')} nella Nuova Spagna.`,
                  check: n => `un Veliero posseduto e province nella Nuova Spagna ≥ ${n}` },
                { id: 'ca6-2', tipo: 'economia', titolo: 'L’oro delle Indie',
                  tmpl: 'oro', arg: {},
                  n: { resistere: 600, avanzare: 1000, eccedere: 1600, passo: 200 },
                  testo: n => `Conserva ${n} monete d’oro.`,
                  check: n => `monete ≥ ${n}` },
                { id: 'ca6-3', tipo: 'navale', titolo: 'Il porto difeso',
                  tmpl: 'naveGuarnigione', arg: {},
                  n: { resistere: 4, avanzare: 6, eccedere: 9, passo: 1 },
                  testo: n => `Difendi con ${n} uomini la provincia dove è ancorata una nave.`,
                  check: n => `una provincia con una nave e soldati ≥ ${n}` }
            ] },
            // Ciclo VII — l'impero si RADICA: non basta più toccare la costa
            // del Nuovo Mondo (era il VI), bisogna piantarci delle Città
            // (revisione dell'utente). Due Città oltreoceano sono 2000 monete
            // più le risorse, portate dove il Veliero le ha scaricate: è la
            // definizione di un obiettivo che al ciclo 2 non esisteva.
            { ciclo: 7, epoca: '1600-1699', tema: 'Pizarro e l’impero d’argento', voci: [
                { id: 'ca7-1', tipo: 'crescita', titolo: 'Le città del Perù',
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'cittaRegioneCount', arg: { set: 'AMERICA_SUD' } },
                      altri: [{ tmpl: 'naviTipo', arg: { tipo: 'vascello' }, soglia: 1 }]
                  },
                  n: { resistere: 1, avanzare: 2, eccedere: 3, passo: 1 },
                  testo: n => `Fonda ${n} Città in Sudamerica.`,
                  check: n => `Città in Sudamerica ≥ ${n} e almeno un Veliero` },
                { id: 'ca7-2', tipo: 'crescita', titolo: 'La pace armata',
                  tmpl: 'sicurezza', arg: {},
                  n: { resistere: 4, avanzare: 5, eccedere: 5, passo: 1 },
                  testo: n => `Tieni la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` },
                { id: 'ca7-3', tipo: 'economia', titolo: 'La prosperità spagnola',
                  tmpl: 'tipiCollegati', arg: {},
                  n: { resistere: 4, avanzare: 5, eccedere: 5, passo: 1 },
                  testo: n => `Possiedi e collega ogni tipo di risorsa: ${n} tipi diversi.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` }
            ] },
            // Ciclo VIII — le riforme borboniche: si governa un impero, e la
            // misura di un impero sono le sue Città. Prima qui c'erano tre voci
            // di governo (Popolarità, Benessere, risorse collegate) e nessuna
            // che chiedesse una scala: un regno da quattro province le poteva
            // compiere tutte e tre.
            { ciclo: 8, epoca: '1700-1799', tema: 'Le riforme borboniche', voci: [
                { id: 'ca8-1', tipo: 'crescita', titolo: 'L’impero amministrato',
                  tmpl: 'cittaCount', arg: {},
                  n: { resistere: 2, avanzare: 4, eccedere: 6, passo: 1 },
                  testo: n => `Amministra l’impero dalle sue capitali di provincia: possiedi ${n} Città.`,
                  check: n => `Città possedute ≥ ${n}` },
                { id: 'ca8-2', tipo: 'crescita', titolo: 'Il buon governo',
                  tmpl: 'popolarita', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Chiudi il ciclo con una Popolarità di livello ${n}.`,
                  check: n => `Popolarità ≥ ${n}` },
                { id: 'ca8-3', tipo: 'espansione', titolo: 'Verso l’Italia',
                  tmpl: 'regione', arg: { set: 'ITALIA_NORD', viaSea: true },
                  n: { resistere: 1, avanzare: 2, eccedere: 4, passo: 1 },
                  testo: n => `Conquista ${n} province in Italia.`,
                  check: n => `province di ITALIA_NORD possedute ≥ ${n}` }
            ] }
        ],
        'Regno di Francia': [
            { ciclo: 1, epoca: '1000-1099', tema: 'L’appello di Clermont', voci: [
                { id: 'fr1', tipo: 'preparazione', titolo: 'La Prima Crociata',
                  tmpl: 'regioneGuarnigione', arg: { set: 'MED_FR' },
                  n: { resistere: 6, avanzare: 10, eccedere: 14, passo: 2 },
                  testo: n => `Raduna ${n} uomini su una costa mediterranea, per il Papa.`,
                  check: n => `una provincia in Provence/Languedoc/Rhone con soldati ≥ ${n}` },
                { id: 'fr2', tipo: 'espansione', titolo: 'Espandere il regno',
                  tmpl: 'provCount', arg: {},
                  n: { resistere: 4, avanzare: 6, eccedere: 8, passo: 1 },
                  testo: n => `Espandi il regno fino a ${n} province.`,
                  check: n => `province ≥ ${n}` },
                { id: 'fr3', tipo: 'economia', titolo: 'Le foreste di Francia',
                  tmpl: 'scorte', arg: { res: 'legno' },
                  n: { resistere: 4, avanzare: 6, eccedere: 9, passo: 2 },
                  testo: n => `Conserva ${n} scorte di legno.`,
                  check: n => `scorte di legno ≥ ${n}` }
            ] },
            { ciclo: 2, epoca: '1100-1199', tema: 'Oltremare', voci: [
                // Capitolo tarato a mano sulla partita (regola dell'utente, ciclo II
                // della partita in corso): numeri FISSI, a ogni intensità.
                { id: 'fr2-1', tipo: 'espansione', titolo: 'L’insediamento dei Crociati', fisso: true,
                  tmpl: 'provincia', arg: { id: 'Aleppo' },
                  n: { avanzare: 8 },
                  testo: n => `Difendi la provincia di Aleppo, in Terra Santa, con almeno ${n} uomini.`,
                  check: n => `possiedi Aleppo con soldati ≥ ${n}` },
                { id: 'fr2-2', tipo: 'espansione', titolo: 'L’estensione feudale', fisso: true,
                  tmpl: 'provCount', arg: {},
                  n: { avanzare: 16 },
                  testo: n => `Conquista e difendi ${n} province.`,
                  check: n => `province ≥ ${n}` },
                { id: 'fr2-3', tipo: 'economia', titolo: 'Le ricchezze del regno', fisso: true,
                  tmpl: 'tipiCollegati', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Collega alla Capitale ${n} tipi di risorse diverse.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` }
            ] },
            // Ciclo III — Bouvines (1214) e la crociata contro gli Albigesi: il
            // dominio reale si riafferma sulla Normandia e sul Midi. Lo stesso
            // pezzo di mondo che l'Inghilterra chiama NORMANDY_FR — è la stessa
            // guerra vista dall'altra sponda.
            { ciclo: 3, epoca: '1200-1299', tema: 'Bouvines e il Midi', voci: [
                // Obiettivi FISSI (utente): l'espansione capetingia verso le marche
                // (Aquitania e l'arco alpino), il buon governo di San Luigi, e la
                // crociata di Luigi IX in Terra Santa (1248-50, 1270).
                { id: 'fr3-1', tipo: 'espansione', titolo: 'Le marche del regno', fisso: true,
                  tmpl: 'province', arg: { ids: ['Aquitaine', 'Piedmont', 'Savoy', 'West_Switzerland'] },
                  n: { avanzare: 1 },
                  testo: () => 'Estendi il dominio reale: conquista Aquitania, Piemonte, Savoia e Svizzera Occidentale.',
                  check: () => 'Aquitaine, Piedmont, Savoy e West_Switzerland possedute' },
                { id: 'fr3-2', tipo: 'crescita', titolo: 'Il regno di San Luigi', fisso: true,
                  tmpl: 'popolarita', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Il buon governo di Luigi IX: chiudi il ciclo con una Popolarità di livello ${n}.`,
                  check: n => `Popolarità ≥ ${n}` },
                { id: 'fr3-3', tipo: 'espansione', titolo: 'Il tramonto dei crociati', fisso: true,
                  tmpl: 'regione', arg: { set: 'HOLY_LAND' },
                  n: { avanzare: 1 },
                  testo: () => 'Porta la croce in Oriente: difendi almeno una provincia in Terra Santa.',
                  check: () => 'almeno 1 provincia di HOLY_LAND posseduta' }
            ] },
            // Ciclo IV — Carlo V il Saggio (re di Francia 1364-1380) e Du Guesclin
            // riprendono le terre cedute a Brétigny. Obiettivi FISSI scritti dall’utente (2026-11-22, docs/CICLO4_RICERCA.md).
            { ciclo: 4, epoca: '1300-1399', tema: 'Carlo V il Saggio', voci: [
                { id: 'fr4-1', tipo: 'espansione', titolo: 'La riscossa di Carlo di Valois', fisso: true,
                  tmpl: 'province', arg: { ids: ['Normandy', 'Brittany', 'Picardy', 'Poitou'] },
                  n: { avanzare: 6 },
                  testo: n => `Respingi l’inglese: difendi Normandia, Bretagna, Piccardia e Poitou con almeno ${n} uomini ciascuna.`,
                  check: n => `Normandy, Brittany, Picardy e Poitou possedute con soldati ≥ ${n}` },
                { id: 'fr4-2', tipo: 'crescita', titolo: 'La Bastiglia di Carlo V', fisso: true,
                  tmpl: 'fortezza', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Fortifica il regno contro l’inglese: costruisci una Fortezza.',
                  check: () => 'possiedi una Fortezza' },
                { id: 'fr4-3', tipo: 'crescita', titolo: 'La Morte Nera a Parigi', fisso: true,
                  tmpl: 'sanita', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Prima che arrivi la Peste: costruisci ${n} migliorie di Sanità sulla Capitale.`,
                  check: n => `migliorie di Sanità attive sulla Capitale ≥ ${n}` }
            ] },
            // Ciclo V — la fine dei Cent’Anni: Orléans (1429), Formigny (1450), Castillon (1453).
            // Fronte doppio con l’Inghilterra sulla Fiandra. Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Giovanna d’Arco e Castillon', voci: [
                { id: 'fr5-1', tipo: 'espansione', titolo: 'Calais', fisso: true,
                  tmpl: 'provincia', arg: { id: 'Flanders' },
                  n: { avanzare: 8 },
                  testo: n => `Caccia l’inglese dal continente: conquista la Fiandra e difendila con almeno ${n} uomini.`,
                  check: n => `possiedi Flanders con soldati ≥ ${n}` },
                { id: 'fr5-2', tipo: 'crescita', titolo: 'La gendarmeria di Carlo VII', fisso: true,
                  tmpl: 'cavalieri', arg: {},
                  n: { avanzare: 12 },
                  testo: n => `Le compagnie d’ordinanza: chiudi il ciclo con ${n} cavalieri nel tuo esercito.`,
                  check: n => `cavalieri ≥ ${n}` },
                { id: 'fr5-3', tipo: 'crescita', titolo: 'I cannoni dei Bureau', fisso: true,
                  tmpl: 'cannoni', arg: {},
                  n: { avanzare: 2 },
                  testo: n => `L’artiglieria di Castillon: chiudi il ciclo con ${n} cannoni nel tuo esercito.`,
                  check: n => `cannoni ≥ ${n}` }
            ] },
            // Ciclo VI — le guerre d'Italia (1494 in poi): Carlo VIII e Francesco I
            // scendono oltre le Alpi. Lo stesso Nord Italia che il Sacro Romano
            // Impero rivendica al suo capitolo III — è la stessa guerra.
            { ciclo: 6, epoca: '1500-1599', tema: 'Le guerre d’Italia e gli Ugonotti', voci: [
                { id: 'fr6-1', tipo: 'espansione', titolo: 'Oltre le Alpi',
                  tmpl: 'regione', arg: { set: 'ITALIA_NORD' },
                  n: { resistere: 1, avanzare: 2, eccedere: 4, passo: 1 },
                  testo: n => `Scendi in Italia e tienila: conquista ${n} province dell’Italia del nord.`,
                  check: n => `province di ITALIA_NORD possedute ≥ ${n}` },
                { id: 'fr6-2', tipo: 'economia', titolo: 'Il legname per le colonie',
                  tmpl: 'scorte', arg: { res: 'legno' },
                  n: { resistere: 6, avanzare: 10, eccedere: 14, passo: 2 },
                  testo: n => `Immagazzina ${n} scorte di legno.`,
                  check: n => `scorte di legno ≥ ${n}` },
                { id: 'fr6-3', tipo: 'economia', titolo: 'Il tesoro per le guerre',
                  tmpl: 'oro', arg: {},
                  n: { resistere: 2000, avanzare: 2800, eccedere: 3600, passo: 300 },
                  testo: n => `Conserva ${n} monete d’oro.`,
                  check: n => `monete ≥ ${n}` }
            ] },
            // Ciclo VII — Richelieu, la Fronda e la revoca dell'Editto di Nantes
            // (1685) segnano il secolo in patria; oltremare la corona fonda la
            // Nuova Francia. (NB: qui si chiedeva un tempo di tenere le tre terre
            // del Reno — RENO è ancora definita fra i SET ma oggi non è più usata
            // da nessun binario; il capitolo è stato riscritto sulla colonia.)
            { ciclo: 7, epoca: '1600-1699', tema: 'I confini naturali e la revoca dell’Editto di Nantes', voci: [
                { id: 'fr7-1', tipo: 'navale', titolo: 'La Nuova Francia',
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'regione', arg: { set: 'AMERICA', viaSea: true } },
                      altri: [{ tmpl: 'naviTipo', arg: { tipo: 'vascello' }, soglia: 1 }]
                  },
                  n: { resistere: 1, avanzare: 3, eccedere: 4, passo: 1 },
                  testo: n => `Vara un Veliero e fonda la Nuova Francia: conquista ${n} province nel Nuovo Mondo.`,
                  check: n => `un Veliero e province in America ≥ ${n}` },
                { id: 'fr7-2', tipo: 'crescita', titolo: 'La pace armata',
                  tmpl: 'sicurezza', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Tieni la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` },
                { id: 'fr7-3', tipo: 'espansione', titolo: 'Il regno esteso',
                  tmpl: 'provCount', arg: {},
                  n: { resistere: 10, avanzare: 13, eccedere: 16, passo: 1 },
                  testo: n => `Difendi un totale di ${n} province.`,
                  check: n => `province ≥ ${n}` }
            ] },
            // Ciclo VIII — le colonie: la Nuova Francia e le Antille, la stessa
            // corsa al Nuovo Mondo dell'Inghilterra e della Castiglia.
            { ciclo: 8, epoca: '1700-1799', tema: 'Le colonie', voci: [
                // Richiesta dell'utente: la parte "Africa" è il set AFRICA
                // subsahariano (Maghreb ESCLUSO), non più INDIE.
                { id: 'fr8-1', tipo: 'navale', titolo: 'Città d’America, presidio d’Africa',
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'cittaRegione', arg: { set: 'AMERICA' } },
                      altri: [{ tmpl: 'regione', arg: { set: 'AFRICA', viaSea: true }, soglia: 1 }]
                  },
                  n: { resistere: 1, avanzare: 2, eccedere: 4, passo: 1 },
                  testo: n => `Costruisci una Città in America (difesa con ${n}) e conquista una provincia in Africa (Maghreb escluso).`,
                  check: n => `una Città in America ≥ ${n} e una provincia d’Africa subsahariana` },
                { id: 'fr8-2', tipo: 'economia', titolo: 'Le compagnie commerciali',
                  tmpl: 'tipiCollegati', arg: {},
                  n: { resistere: 3, avanzare: 5, eccedere: 5, passo: 1 },
                  testo: n => `Raccogli e collega tutti e ${n} i tipi di risorsa esistenti.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` },
                { id: 'fr8-3', tipo: 'crescita', titolo: 'Il buon governo',
                  tmpl: 'popolarita', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Chiudi il ciclo con una Popolarità di livello ${n}.`,
                  check: n => `Popolarità ≥ ${n}` }
            ] }
        ],
        'Emirato dei Mori': [
            { ciclo: 1, epoca: '1000-1099', tema: 'Le vele degli Almoravidi', voci: [
                { id: 'fa1', tipo: 'espansione', titolo: 'Verso al-Andalus',
                  tmpl: 'regione', arg: { set: 'IBERIA' },
                  n: { resistere: 1, avanzare: 2, eccedere: 3, passo: 1 },
                  testo: n => `Conquista e difendi ${pl(n, 'una provincia', 'province')} nella penisola iberica.`,
                  check: n => `province iberiche possedute ≥ ${n}` },
                { id: 'fa2', tipo: 'economia', titolo: 'La pergamena dell’emiro',
                  tmpl: 'collegate', arg: {},
                  n: { resistere: 3, avanzare: 5, eccedere: 7, passo: 1 },
                  testo: n => `Collega ${n} tuoi territori con strade.`,
                  check: n => `province collegate ≥ ${n}` },
                { id: 'fa3', tipo: 'economia', titolo: 'L’emporio del Mediterraneo',
                  tmpl: 'mercato', arg: {},
                  n: { resistere: 1, avanzare: 1, eccedere: 1, passo: 0 },
                  testo: () => 'Costruisci un Mercato.',
                  check: () => 'possiedi un Mercato' }
            ] },
            { ciclo: 2, epoca: '1100-1199', tema: 'Gli Almohadi e l’Egitto', voci: [
                // Capitolo tarato a mano sulla partita (regola dell'utente, ciclo II
                // della partita in corso): numeri FISSI, a ogni intensità.
                { id: 'fa2-1', tipo: 'espansione', titolo: 'Incursioni iberiche', fisso: true,
                  tmpl: 'regione', arg: { set: 'IBERIA' },
                  n: { avanzare: 2 },
                  testo: n => `Conquista e difendi ${pl(n, 'una provincia', 'province')} nella penisola iberica.`,
                  check: n => `province iberiche possedute ≥ ${n}` },
                { id: 'fa2-2', tipo: 'crescita', titolo: 'Il benessere dell’emirato', fisso: true,
                  tmpl: 'migliorie', arg: {},
                  n: { avanzare: 5 },
                  testo: n => `Costruisci ${n} edifici per migliorare il benessere (migliorie di Sanità o Felicità sulla Capitale).`,
                  check: n => `migliorie attive sulla Capitale ≥ ${n}` },
                { id: 'fa2-3', tipo: 'espansione', titolo: 'Verso l’Egitto', fisso: true,
                  tmpl: 'provincia', arg: { id: 'Matruh' },
                  n: { avanzare: 0 },
                  testo: () => 'Conquista la provincia di Matruh, in Egitto.',
                  check: () => 'possiedi Matruh' }
            ] },
            // Ciclo III — l'emirato vira sull'Egitto (riscritto, obiettivi FISSI
            // dell'utente): tolto "Saladino/Gerusalemme" (Terra Santa irraggiungibile
            // per un regno d'Iberia-Maghreb). Qui si conquista la valle del Nilo, si
            // fonda la cittadella del Cairo e si governa la ricchezza del fiume.
            { ciclo: 3, epoca: '1200-1299', tema: 'L’emirato d’Egitto', voci: [
                { id: 'fa3-1', tipo: 'espansione', titolo: 'L’emirato d’Egitto', fisso: true,
                  tmpl: 'regione', arg: { set: 'EGYPT_SINAI' },
                  n: { avanzare: 6 },
                  testo: () => 'Conquista tutta la valle del Nilo: le cinque province egiziane e il Sinai.',
                  check: () => 'tutte le province di EGYPT_SINAI possedute' },
                { id: 'fa3-2', tipo: 'crescita', titolo: 'La cittadella del Cairo', fisso: true,
                  tmpl: 'citta', arg: { at: 'Middle_Egypt' },
                  n: { avanzare: 8 },
                  testo: n => `Fonda il Cairo: costruisci una città in Medio Egitto e difendila con ${n} uomini.`,
                  check: n => `città in Middle_Egypt con soldati ≥ ${n}` },
                { id: 'fa3-3', tipo: 'crescita', titolo: 'Il prestigio Ayyubide', fisso: true,
                  tmpl: 'popolarita', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Chiudi il ciclo con una Popolarità di livello ${n}.`,
                  check: n => `Popolarità ≥ ${n}` }
            ] },
            // Ciclo IV — Merinidi e Mamelucchi: Abu al-Hasan (Tlemcen 1337, Tunisi
            // 1347) e la Peste al Cairo (1348). Obiettivi FISSI scritti dall’utente (2026-11-22, docs/CICLO4_RICERCA.md).
            { ciclo: 4, epoca: '1300-1399', tema: 'Merinidi e Mamelucchi', voci: [
                { id: 'fa4-1', tipo: 'espansione', titolo: 'Il Maghreb dei Merinidi', fisso: true,
                  tmpl: 'province', arg: { ids: ['Inner_Morocco', 'Fez', 'Al_Rif'] },
                  n: { avanzare: 5 },
                  testo: n => `Difendi il Maghreb: possiedi Marocco interno, Fez e Al-Rif con almeno ${n} uomini ciascuna.`,
                  check: n => `Inner_Morocco, Fez e Al_Rif possedute con soldati ≥ ${n}` },
                { id: 'fa4-2', tipo: 'navale', titolo: 'Le galee di Ceuta', fisso: true,
                  tmpl: 'conquisteNavali', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Esegui con successo una conquista navale.',
                  check: n => `conquiste navali nel ciclo ≥ ${n}` },
                { id: 'fa4-3', tipo: 'crescita', titolo: 'La Peste al Cairo', fisso: true,
                  tmpl: 'sanita', arg: {},
                  n: { avanzare: 5 },
                  testo: n => `Prepara il regno alla Peste: costruisci ${n} migliorie di Sanità sulla Capitale.`,
                  check: n => `migliorie di Sanità attive sulla Capitale ≥ ${n}` }
            ] },
            // Ciclo V — i Mamelucchi burji: la Nubia vassalla e le carovane del Cairo.
            // Cipro resta ai Bizantini. Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'I Mamelucchi e la Nubia', voci: [
                { id: 'fa5-1', tipo: 'espansione', titolo: 'La porta della Nubia', fisso: true,
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'provincia', arg: { id: 'Dongola' } },
                      altri: [{ tmpl: 'provincia', arg: { id: 'Kordofan' }, soglia: 0 },
                              { tmpl: 'provincia', arg: { id: 'Waddai' }, soglia: 0 }]
                  },
                  n: { avanzare: 4 },
                  testo: n => `Scendi lungo il Nilo: conquista Dongola, Kordofan e Waddai, Dongola con almeno ${n} uomini.`,
                  check: n => `Kordofan e Waddai possedute, Dongola con soldati ≥ ${n}` },
                { id: 'fa5-2', tipo: 'crescita', titolo: 'I mamelucchi di Barsbay', fisso: true,
                  tmpl: 'cavalieri', arg: {},
                  n: { avanzare: 10 },
                  testo: n => `Chiudi il ciclo con ${n} cavalieri nel tuo esercito.`,
                  check: n => `cavalieri ≥ ${n}` },
                { id: 'fa5-3', tipo: 'economia', titolo: 'Le carovane del Cairo', fisso: true,
                  tmpl: 'rottaCommerciale', arg: {},
                  n: { avanzare: 5 },
                  testo: n => `Concludi ${n} scambi commerciali nel ciclo.`,
                  check: n => `scambi nel ciclo ≥ ${n}` }
            ] },
            // Ciclo VI — il CANCELLO DI SPESA del binario dei Mori: la
            // cittadella del Cairo. Una Fortezza costa 2000 monete e sei
            // risorse diverse (COSTS.fortezza) — nessun regno la mette in piedi
            // nei primi cicli, ed è questo che rende il capitolo un capitolo
            // tardo. Prima qui si chiedeva solo di presidiare l'Egitto, cioè
            // la propria terra di partenza.
            { ciclo: 6, epoca: '1500-1599', tema: 'La cittadella del Cairo', voci: [
                // Il CAPO è la Fortezza, non l'Egitto: una regione che possiedi
                // già è un tetto (`tetto`), e la soglia non può crescerci sopra
                // — l'obiettivo nascerebbe già compiuto. Quel che scala senza
                // tetto sono gli insediamenti che devi ancora costruire.
                { id: 'fa6-1', tipo: 'crescita', titolo: 'Le città dell’emirato',
                  tmpl: 'cittaCount', arg: {},
                  n: { resistere: 1, avanzare: 3, eccedere: 5, passo: 1 },
                  testo: n => `Possiedi ${n} Città in tutto l’emirato.`,
                  check: n => `Città possedute ≥ ${n}` },
                { id: 'fa6-2', tipo: 'espansione', titolo: 'L’emirato si allarga',
                  tmpl: 'provCount', arg: {},
                  n: { resistere: 11, avanzare: 15, eccedere: 18, passo: 1 },
                  testo: n => `Espanditi a ${n} province.`,
                  check: n => `province ≥ ${n}` },
                { id: 'fa6-3', tipo: 'crescita', titolo: 'La pace armata',
                  tmpl: 'sicurezza', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Tieni la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` }
            ] },
            // Ciclo VII — il Nordafrica. È L'ESEMPIO che ha fatto nascere la
            // scala dell'ambizione (regola dell'utente): «2 province del
            // Maghreb» al ciclo 7 era un obiettivo da ciclo 2 — Tripoli
            // confina con l'Egitto e si prende per terra. Adesso il capitolo
            // chiede il Maghreb quasi INTERO e una Città piantata là in fondo,
            // a duemila miglia dal Cairo: quello sì che vuole un impero.
            { ciclo: 7, epoca: '1600-1699', tema: 'Il Nordafrica', voci: [
                { id: 'fa7-1', tipo: 'espansione', titolo: 'Il Nordafrica',
                  tmpl: 'regione', arg: { set: 'MAGHREB' },
                  n: { resistere: 3, avanzare: 5, eccedere: 5, passo: 1 },
                  testo: n => `Difendi l’intera costa nordafricana: possiedi ${n} delle 5 province del Maghreb.`,
                  check: n => `province di MAGHREB possedute ≥ ${n}` },
                { id: 'fa7-2', tipo: 'economia', titolo: 'Le pietre del Cairo',
                  tmpl: 'scorte', arg: { res: 'pietra' },
                  n: { resistere: 3, avanzare: 6, eccedere: 9, passo: 2 },
                  testo: n => `Immagazzina ${n} scorte di pietra.`,
                  check: n => `scorte di pietra ≥ ${n}` },
                { id: 'fa7-3', tipo: 'economia', titolo: 'Le vie del bazar',
                  tmpl: 'tipiCollegati', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Collega alla Capitale almeno ${n} tipi di risorse diverse.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` }
            ] },
            // Ciclo VIII — i bey: l’emirato è ormai una costellazione di
            // città che si governano da sé. La misura è quante ne hai, non che
            // tu ne abbia una (che era l'obiettivo del ciclo 2 francese).
            { ciclo: 8, epoca: '1700-1799', tema: 'I bey e i mamelucchi', voci: [
                { id: 'fa8-1', tipo: 'espansione', titolo: 'La fortezza e la flotta',
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'navi', arg: {} },
                      altri: [{ tmpl: 'fortezza', arg: {}, soglia: 1 }]
                  },
                  n: { resistere: 1, avanzare: 1, eccedere: 2, passo: 1 },
                  testo: n => `Costruisci una Fortezza e ${pl(n, 'una barca', 'barche')} sul mare.`,
                  check: n => `una Fortezza e navi ≥ ${n}` },
                // FOGLIO: «Completa tutte le costruzioni per la sanità». Non c'è un
                // conteggio delle migliorie di Sanità: reso con un Benessere alto.
                // TODO(rivedere): contare le migliorie §6.1 di Sanità.
                { id: 'fa8-2', tipo: 'crescita', titolo: 'La sanità dell’emirato',
                  tmpl: 'benessere', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Investi nella sanità: tieni il Benessere al livello ${n}.`,
                  check: n => `Benessere ≥ ${n}` },
                { id: 'fa8-3', tipo: 'crescita', titolo: 'Il regno che si governa',
                  tmpl: 'popolarita', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Chiudi il ciclo con una Popolarità di livello ${n}.`,
                  check: n => `Popolarità ≥ ${n}` }
            ] }
        ],
        'Regno di Inghilterra': [
            { ciclo: 1, epoca: '1000-1099', tema: 'Unificare l’isola', voci: [
                { id: 'in1', tipo: 'espansione', titolo: 'Unificare l’isola',
                  tmpl: 'regione', arg: { set: 'BRITISH' },
                  n: { resistere: 5, avanzare: 7, eccedere: 9, passo: 1 },
                  testo: n => `Unifica l’isola: possiedi ${n} province delle Isole Britanniche.`,
                  check: n => `province britanniche possedute ≥ ${n}` },
                // Ordine (foglio aggiornato): la lana (bestiame) è il Secondario,
                // la flotta il Terziario.
                { id: 'in2', tipo: 'economia', titolo: 'La ricchezza della lana',
                  tmpl: 'scorte', arg: { res: 'bestiame' },
                  n: { resistere: 2, avanzare: 3, eccedere: 5, passo: 1 },
                  testo: n => `Accumula ${n} scorte di bestiame.`,
                  check: n => `scorte di bestiame ≥ ${n}` },
                { id: 'in3', tipo: 'navale', titolo: 'La flotta',
                  tmpl: 'naveGuarnigione', arg: {},
                  n: { resistere: 4, avanzare: 6, eccedere: 8, passo: 1 },
                  testo: n => `Costruisci una barca e difendi la provincia con ${n} uomini.`,
                  check: n => `una provincia con una nave e soldati ≥ ${n}` }
            ] },
            // Ciclo II — il raduno per la crociata è la mira primaria (regola
            // dell'utente, ritaratura del ciclo II): lo sbarco sul continente gli
            // sta sotto. La guerra vera comincia comunque al IV: qui l'Inghilterra
            // mette il piede sulla riva, non conquista la Francia.
            { ciclo: 2, epoca: '1100-1199', tema: 'L’impero angioino', voci: [
                // Capitolo tarato a mano sulla partita (regola dell'utente, ciclo II
                // della partita in corso): numeri FISSI, a ogni intensità.
                // Il raduno a Home Counties è quello da cui salpa la crociata inglese
                // del turno 21 (events.js): qui diventa il Primario.
                { id: 'in2-1', tipo: 'preparazione', titolo: 'La Crociata di Cuor di Leone', fisso: true,
                  tmpl: 'provincia', arg: { id: 'Home_Counties' },
                  n: { avanzare: 9 },
                  testo: n => `Raduna ${n} uomini a Home Counties per la terza crociata.`,
                  check: n => `soldati a Home Counties ≥ ${n}` },
                { id: 'in2-2', tipo: 'navale', titolo: 'Sbarco sul continente', fisso: true,
                  tmpl: 'tutti', arg: { capo: { tmpl: 'fuoriRegione', arg: { set: 'BRITISH' } },
                                        altri: [{ tmpl: 'navi', arg: {}, soglia: 1 }] },
                  n: { avanzare: 1 },
                  testo: n => `Costruisci una nave e conquista ${pl(n, 'una provincia', 'province')} sul continente.`,
                  check: n => `una nave e province fuori dalle isole ≥ ${n}` },
                { id: 'in2-3', tipo: 'crescita', titolo: 'Edifici del Regno', fisso: true,
                  tmpl: 'migliorie', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Costruisci ${n} edifici per migliorare il benessere (migliorie di Sanità o Felicità sulla Capitale).`,
                  check: n => `migliorie attive sulla Capitale ≥ ${n}` }
            ] },
            // Ciclo III — l'impero angioino sul continente, la Magna Carta (1215)
            // e la signoria d'Irlanda. Obiettivi FISSI (utente).
            { ciclo: 3, epoca: '1200-1299', tema: 'Magna Carta', voci: [
                { id: 'in3-1', tipo: 'espansione', titolo: 'Le terre del continente', fisso: true,
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'fuoriRegione', arg: { set: 'BRITISH' } },
                      altri: [{ tmpl: 'cittaFuoriRegione', arg: { set: 'BRITISH' }, soglia: 6 }]
                  },
                  n: { avanzare: 3 },
                  testo: n => `Conquista ${n} province sul continente europeo e tieni una città sul continente con almeno 6 uomini.`,
                  check: n => `province fuori dalle isole ≥ ${n} e una città sul continente con soldati ≥ 6` },
                { id: 'in3-2', tipo: 'crescita', titolo: 'La Magna Carta', fisso: true,
                  tmpl: 'politica', arg: { lato: 'nobili' },
                  n: { avanzare: 2 },
                  testo: () => 'Concedi la Magna Carta: chiudi il ciclo con una politica fortemente a favore della nobiltà.',
                  check: () => 'politica a Nobiltà forte' },
                { id: 'in3-3', tipo: 'espansione', titolo: 'La signoria d’Irlanda', fisso: true,
                  tmpl: 'regione', arg: { set: 'IRELAND' },
                  n: { avanzare: 2 },
                  testo: n => `Estendi la signoria oltremare: conquista ${n} province in Irlanda.`,
                  check: n => `province d'Irlanda possedute ≥ ${n}` }
            ] },
            // Ciclo IV — i Cent’Anni: Sluys (1340), Crécy (1346), Calais (1347), l’Ordine
            // della Giarrettiera (1348), il Buon Parlamento (1376). Obiettivi FISSI scritti dall’utente (2026-11-22, docs/CICLO4_RICERCA.md).
            { ciclo: 4, epoca: '1300-1399', tema: 'I Cent’Anni', voci: [
                { id: 'in4-1', tipo: 'espansione', titolo: 'Crécy e Calais', fisso: true,
                  tmpl: 'province', arg: { ids: ['Picardy', 'Normandy'] },
                  n: { avanzare: 8 },
                  testo: n => `Sbarca in Francia: conquista Piccardia e Normandia e difendile con almeno ${n} uomini ciascuna.`,
                  check: n => `Picardy e Normandy possedute con soldati ≥ ${n}` },
                { id: 'in4-2', tipo: 'crescita', titolo: 'L’Ordine della Giarrettiera', fisso: true,
                  tmpl: 'cavalieri', arg: {},
                  n: { avanzare: 8 },
                  testo: n => `Arma la cavalleria del re: chiudi il ciclo con ${n} cavalieri nel tuo esercito.`,
                  check: n => `cavalieri ≥ ${n}` },
                { id: 'in4-3', tipo: 'crescita', titolo: 'Il Buon Parlamento', fisso: true,
                  tmpl: 'benessere', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Porta il Benessere del regno al livello ${n}.`,
                  check: n => `Benessere ≥ ${n}` }
            ] },
            // Ciclo V — Azincourt (1415), Troyes (1420), Calais inglese fino al 1558.
            // Fronte doppio con la Francia. Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Azincourt e Calais', voci: [
                { id: 'in5-1', tipo: 'espansione', titolo: 'Azincourt', fisso: true,
                  tmpl: 'regioneGuarnigioni', arg: { set: 'CANALE_FR', soglia: 6 },
                  n: { avanzare: 1 },
                  testo: n => `Torna in Francia: possiedi una provincia fra Normandia, Piccardia, Bassi Paesi francesi e Vallonia, con almeno 6 uomini.`,
                  check: n => `province di CANALE_FR con soldati ≥ 6: almeno ${n}` },
                { id: 'in5-2', tipo: 'economia', titolo: 'Le lane di Calais', fisso: true,
                  tmpl: 'mercatoProvincia', arg: { id: 'Flanders' },
                  n: { avanzare: 1 },
                  testo: n => `Lo staple della lana: costruisci un Mercato in Fiandra.`,
                  check: n => `un Mercato a Flanders` },
                { id: 'in5-3', tipo: 'crescita', titolo: 'La pace dei Tudor', fisso: true,
                  tmpl: 'sicurezza', arg: {},
                  n: { avanzare: 5 },
                  testo: n => `Dopo le Due Rose: porta la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` }
            ] },
            // Ciclo VI — il Veliero, entro la fine del secolo. È l'unica chiglia
            // che attraversi un oceano (§9.2): senza, i due capitoli successivi
            // non esistono.
            { ciclo: 6, epoca: '1500-1599', tema: 'La flotta dei Tudor', voci: [
                { id: 'in6-1', tipo: 'navale', titolo: 'Il Veliero',
                  tmpl: 'naviTipo', arg: { tipo: 'vascello' },
                  n: { resistere: 1, avanzare: 1, eccedere: 2, passo: 1 },
                  testo: n => n > 1 ? `Vara ${n} Velieri entro la fine del secolo.`
                                    : 'Costruisci un Veliero entro la fine del secolo.',
                  check: n => `Velieri posseduti ≥ ${n}` },
                { id: 'in6-2', tipo: 'espansione', titolo: 'L’impero difeso',
                  tmpl: 'provCount', arg: {},
                  n: { resistere: 11, avanzare: 15, eccedere: 18, passo: 1 },
                  testo: n => `Possiedi e difendi ${n} territori.`,
                  check: n => `province ≥ ${n}` },
                { id: 'in6-3', tipo: 'espansione', titolo: 'La testa di ponte sul continente',
                  tmpl: 'regioneGuarnigione', arg: { set: 'FRANCIA' },
                  n: { resistere: 6, avanzare: 10, eccedere: 14, passo: 2 },
                  testo: n => `Difendi con almeno ${n} uomini una tua provincia sul continente.`,
                  check: n => `una provincia francese con soldati ≥ ${n}` }
            ] },
            // Ciclo VII — il Nuovo Mondo. La rotta lunga porta il Veliero oltre
            // l'Atlantico (§9.2) e la storia si chiude solo quando su quella
            // costa nasce una Città: sbarcare è arrivare, fondare è restare.
            { ciclo: 7, epoca: '1600-1699', tema: 'Il Nuovo Mondo', voci: [
                { id: 'in7-1', tipo: 'crescita', titolo: 'L’insediamento',
                  tmpl: 'cittaRegione', arg: { set: 'AMERICA' },
                  n: { resistere: 1, avanzare: 3, eccedere: 5, passo: 1 },
                  testo: n => `Fonda una Città nel Nuovo Mondo e difendila con ${n} uomini.`,
                  check: n => `una Città in America con soldati ≥ ${n}` },
                { id: 'in7-2', tipo: 'navale', titolo: 'Le colonie',
                  tmpl: 'regione', arg: { set: 'AMERICA', viaSea: true },
                  n: { resistere: 2, avanzare: 3, eccedere: 5, passo: 1 },
                  testo: n => `Sbarca in America e possiedi ${pl(n, 'una provincia', 'province')}.`,
                  check: n => `province americane possedute ≥ ${n}` },
                // FOGLIO: «Tieni per 5 turni (non di fila) una Popolarità di 4». Non
                // c'è tracciamento della popolarità sostenuta: reso con la Popolarità
                // di fine ciclo. TODO(rivedere): contare i turni sopra soglia.
                { id: 'in7-3', tipo: 'crescita', titolo: 'Il buon governo delle colonie',
                  tmpl: 'popolarita', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Chiudi il ciclo con una Popolarità di livello ${n}.`,
                  check: n => `Popolarità ≥ ${n}` }
            ] },
            // Ciclo VIII — a oriente: l'India, o le coste d'Africa lungo la sua
            // rotta. Quale delle due lo decide il mare, non il capitolo.
            { ciclo: 8, epoca: '1700-1799', tema: 'Le Indie', voci: [
                { id: 'in8-1', tipo: 'navale', titolo: 'La rotta d’Oriente',
                  tmpl: 'regione', arg: { set: 'INDIE', viaSea: true },
                  n: { resistere: 1, avanzare: 2, eccedere: 3, passo: 1 },
                  testo: n => `Manda il Veliero a oriente: conquista ${pl(n, 'una provincia', 'province')} fra India e coste d’Africa.`,
                  check: n => `province in India o sulle coste africane ≥ ${n}` },
                { id: 'in8-2', tipo: 'navale', titolo: 'La flotta d’altura',
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'navi', arg: {} },
                      altri: [{ tmpl: 'naviTipo', arg: { tipo: 'vascello' }, soglia: 1 }]
                  },
                  n: { resistere: 2, avanzare: 3, eccedere: 4, passo: 1 },
                  testo: n => `Controlla ${n} navi, di cui almeno un Veliero.`,
                  check: n => `navi ≥ ${n} e almeno un Veliero` },
                { id: 'in8-3', tipo: 'crescita', titolo: 'Le spezie sulle tavole',
                  tmpl: 'benessere', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Tieni il Benessere del regno al livello ${n}.`,
                  check: n => `Benessere ≥ ${n}` }
            ] }
        ],
        'Sacro Romano Impero': [
            { ciclo: 1, epoca: '1000-1099', tema: 'I ducati', voci: [
                { id: 'sr1', tipo: 'espansione', titolo: 'Consolidare l’Impero',
                  tmpl: 'guarnigioni', arg: { soglia: 3 },
                  n: { resistere: 3, avanzare: 5, eccedere: 7, passo: 1 },
                  testo: n => `Difendi con almeno 3 uomini un minimo di ${n} territori.`,
                  check: n => `${n} province con soldati ≥ 3 ciascuna` },
                { id: 'sr2', tipo: 'economia', titolo: 'Il legname del Reno',
                  tmpl: 'scorte', arg: { res: 'legno' },
                  n: { resistere: 5, avanzare: 8, eccedere: 12, passo: 2 },
                  testo: n => `Immagazzina ${n} scorte di legno.`,
                  check: n => `scorte di legno ≥ ${n}` },
                { id: 'sr3', tipo: 'espansione', titolo: 'Il valico del Tirolo',
                  tmpl: 'provincia', arg: { id: 'Tyrol' },
                  n: { resistere: 0, avanzare: 0, eccedere: 2, passo: 0 },
                  testo: n => n > 0 ? `Conquista Tyrol e difendila con ${n} uomini.`
                                    : 'Conquista e difendi la regione Tyrol.',
                  check: n => n > 0 ? `possiedi Tyrol con soldati ≥ ${n}` : 'possiedi Tyrol' }
            ] },
            { ciclo: 2, epoca: '1100-1199', tema: 'Le città imperiali', voci: [
                // Capitolo tarato a mano sulla partita (regola dell'utente, ciclo II
                // della partita in corso): numeri FISSI, a ogni intensità.
                { id: 'sr2-1', tipo: 'espansione', titolo: 'L’Impero di Germania', fisso: true,
                  tmpl: 'provCount', arg: {},
                  n: { avanzare: 12 },
                  testo: n => `Conquista e difendi ${n} province.`,
                  check: n => `province ≥ ${n}` },
                { id: 'sr2-2', tipo: 'preparazione', titolo: 'La campagna d’Italia', fisso: true,
                  tmpl: 'provincia', arg: { id: 'South_Tyrol' },
                  n: { avanzare: 10 },
                  testo: n => `Raduna ${n} uomini in South Tyrol per preparare la campagna d’Italia.`,
                  check: n => `possiedi South Tyrol con soldati ≥ ${n}` },
                { id: 'sr2-3', tipo: 'economia', titolo: 'Le vie dell’Impero', fisso: true,
                  tmpl: 'tipiCollegati', arg: {},
                  n: { avanzare: 3 },
                  testo: n => `Collega alla Capitale ${n} tipi di risorse diverse.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` }
            ] },
            // Ciclo III — Federico II scende in Italia (Cortenuova 1237): la contesa
            // con la Lega Lombarda. Poi le città imperiali e la Lega Anseatica (il
            // commercio tedesco del Duecento). Obiettivi FISSI (utente).
            { ciclo: 3, epoca: '1200-1299', tema: 'L’Italia di Federico II', voci: [
                { id: 'sr3-1', tipo: 'espansione', titolo: 'Federico scende in Italia', fisso: true,
                  tmpl: 'regioneGuarnigioni', arg: { set: 'ITALIA_FED', soglia: 3 },
                  n: { avanzare: 3 },
                  testo: n => `Scendi in Italia: conquista ${n} province fra Lombardia, Veneto, Romagna ed Emilia e presidiale con almeno 3 uomini ciascuna.`,
                  check: n => `${n} province di ITALIA_FED con soldati ≥ 3` },
                { id: 'sr3-2', tipo: 'crescita', titolo: 'Le mura degli Asburgo', fisso: true,
                  tmpl: 'cittaCount', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Erigi una città imperiale: costruisci una città nel tuo regno.',
                  check: n => `città ≥ ${n}` },
                { id: 'sr3-3', tipo: 'economia', titolo: 'La Lega Anseatica', fisso: true,
                  tmpl: 'rottaCommerciale', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Apri una rotta commerciale e mantienila fino a fine ciclo (concludi almeno uno scambio nel ciclo).',
                  check: n => `scambi conclusi nel ciclo ≥ ${n}` }
            ] },
            // Ciclo IV — Carlo IV: Praga capitale (1348), la Bolla d’Oro (1356); a nord
            // la Prussia dell’Ordine teutonico (Marienburg, 1309). Obiettivi FISSI scritti dall’utente (2026-11-22, docs/CICLO4_RICERCA.md).
            { ciclo: 4, epoca: '1300-1399', tema: 'Le corone di Carlo IV', voci: [
                { id: 'sr4-1', tipo: 'espansione', titolo: 'Marienburg', fisso: true,
                  tmpl: 'province', arg: { ids: ['West_Prussia', 'East_Prussia'] },
                  n: { avanzare: 8 },
                  testo: n => `Prendi la Prussia dell’Ordine teutonico: possiedi Prussia occidentale e orientale con almeno ${n} uomini ciascuna.`,
                  check: n => `West_Prussia e East_Prussia possedute con soldati ≥ ${n}` },
                { id: 'sr4-2', tipo: 'crescita', titolo: 'Praga, città di Carlo IV', fisso: true,
                  tmpl: 'citta', arg: { at: 'Bohemia' },
                  n: { avanzare: 6 },
                  testo: n => `Costruisci una Città in Boemia e difendila con ${n} uomini.`,
                  check: n => `una Città a Bohemia con soldati ≥ ${n}` },
                { id: 'sr4-3', tipo: 'crescita', titolo: 'La Bolla d’Oro', fisso: true,
                  tmpl: 'politica', arg: { lato: 'nobili' },
                  n: { avanzare: 2 },
                  testo: () => 'Concedi la Bolla d’Oro ai principi elettori: chiudi il ciclo con una politica fortemente a favore della nobiltà.',
                  check: () => 'politica del regno fortemente verso la nobiltà (grado 2)' }
            ] },
            // Ciclo V — Federico III e Mattia Corvino si contendono l’Austria (Vienna 1485).
            // Fronte doppio con l’Ungheria. Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Gli Asburgo', voci: [
                { id: 'sr5-1', tipo: 'espansione', titolo: 'Federico III a Vienna', fisso: true,
                  tmpl: 'province', arg: { ids: ['Austria', 'Styria', 'Bohemia'] },
                  n: { avanzare: 10 },
                  testo: n => `Le terre degli Asburgo: tieni Austria, Stiria e Boemia con almeno ${n} uomini ciascuna.`,
                  check: n => `Austria, Styria e Bohemia possedute, ognuna con soldati ≥ ${n}` },
                { id: 'sr5-2', tipo: 'crescita', titolo: 'Wiener Neustadt', fisso: true,
                  tmpl: 'fortezza', arg: {},
                  n: { avanzare: 1 },
                  testo: n => `La residenza fortificata di Federico III: costruisci una Fortezza.`,
                  check: n => `possiedi una Fortezza` },
                { id: 'sr5-3', tipo: 'crescita', titolo: 'La pace perpetua di Worms', fisso: true,
                  tmpl: 'popolarita', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Chiudi il ciclo con una Popolarità di livello ${n}.`,
                  check: n => `Popolarità ≥ ${n}` }
            ] },
            // Ciclo VI — la fede spezzata: la Riforma (nel calendario compresso
            // del gioco è già accaduta, §Religione) lascia l'Impero diviso. Qui
            // non se ne annuncia l'arrivo — se ne vive la CONSEGUENZA: ricomporre
            // la Germania attorno alla confessione che alla Capitale è rimasta.
            { ciclo: 6, epoca: '1500-1599', tema: 'La fede spezzata', voci: [
                { id: 'sr6-1', tipo: 'crescita', titolo: 'Le città della fede',
                  tmpl: 'cittaRegioneCount', arg: { set: 'IMPERO_CENTRO' },
                  n: { resistere: 1, avanzare: 2, eccedere: 3, passo: 1 },
                  testo: n => `Fonda ${n} Città fra Austria, Bohemia e Franconia.`,
                  check: n => `Città fra Austria/Bohemia/Franconia ≥ ${n}` },
                { id: 'sr6-2', tipo: 'economia', titolo: 'Le cave imperiali',
                  tmpl: 'scorte', arg: { res: 'pietra' },
                  n: { resistere: 4, avanzare: 6, eccedere: 9, passo: 2 },
                  testo: n => `Conserva ${n} scorte di pietra.`,
                  check: n => `scorte di pietra ≥ ${n}` },
                { id: 'sr6-3', tipo: 'economia', titolo: 'Le vie del commercio',
                  tmpl: 'tipiCollegati', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Collega alla Capitale ${n} tipi di risorse diverse.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` }
            ] },
            // Ciclo VII — i Trent'Anni (1618-1648): la devastazione peggiore
            // della storia tedesca. Qui non si conquista, si tiene.
            { ciclo: 7, epoca: '1600-1699', tema: 'I Trent’Anni', voci: [
                // Al ciclo IV si chiedevano 6 province tedesche: chiederne 5 al
                // VII sarebbe stato un passo INDIETRO. Qui l'Impero le tiene
                // quasi tutte, e le tiene fortificate.
                { id: 'sr7-1', tipo: 'espansione', titolo: 'L’Impero non si sfalda',
                  tmpl: 'regione', arg: { set: 'GERMANIA' },
                  n: { resistere: 5, avanzare: 7, eccedere: 7, passo: 1 },
                  testo: n => `Reggi la tempesta di un secolo di guerre: tieni ${n} province tedesche.`,
                  check: n => `province di GERMANIA possedute ≥ ${n}` },
                { id: 'sr7-2', tipo: 'economia', titolo: 'Il tesoro per l’Oriente',
                  tmpl: 'oro', arg: {},
                  n: { resistere: 1800, avanzare: 2800, eccedere: 4200, passo: 400 },
                  testo: n => `Conserva ${n} monete d’oro.`,
                  check: n => `monete ≥ ${n}` },
                { id: 'sr7-3', tipo: 'economia', titolo: 'Le pietre per l’ultima difesa',
                  tmpl: 'scorte', arg: { res: 'pietra' },
                  n: { resistere: 5, avanzare: 8, eccedere: 11, passo: 2 },
                  testo: n => `Conserva ${n} scorte di pietra.`,
                  check: n => `scorte di pietra ≥ ${n}` }
            ] },
            // Ciclo VIII — verso oriente: l'Impero si allunga sui Balcani. Non
            // si nomina l'Ottomano (non è un regno del gioco): il capitolo
            // chiede la terra e l'insediamento che la tiene, non di battere
            // qualcuno che potrebbe non esserci.
            { ciclo: 8, epoca: '1700-1799', tema: 'Verso oriente', voci: [
                // FOGLIO: «Costruisci una fortezza circondata solo da tue province».
                // Non c'è modo di verificare "circondata solo da tue province": reso
                // con il possesso di una Fortezza. TODO(rivedere): il contorno.
                { id: 'sr8-1', tipo: 'espansione', titolo: 'La rocca imperiale',
                  tmpl: 'fortezza', arg: {},
                  n: { resistere: 1, avanzare: 1, eccedere: 1, passo: 0 },
                  testo: () => `Erigi una Fortezza nel cuore dell’Impero.`,
                  check: () => `possiedi una Fortezza` },
                { id: 'sr8-2', tipo: 'crescita', titolo: 'La pace armata',
                  tmpl: 'sicurezza', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Tieni la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` },
                { id: 'sr8-3', tipo: 'economia', titolo: 'I nuovi commerci',
                  tmpl: 'tipiCollegati', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Collega alla Capitale almeno ${n} tipi di risorse diverse.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` }
            ] }
        ],
        'Ducato di Polonia': [
            { ciclo: 1, epoca: '1000-1099', tema: 'Sbocco al mare', voci: [
                { id: 'po1', tipo: 'espansione', titolo: 'Sbocco al mare',
                  tmpl: 'guarnigioniCostiere', arg: { soglia: 3 },
                  n: { resistere: 2, avanzare: 3, eccedere: 5, passo: 1 },
                  testo: n => `Conquista ${n} province che sboccano sul mare e difendile con almeno 3 uomini ciascuna.`,
                  check: n => `${n} province costiere con soldati ≥ 3 ciascuna` },
                { id: 'po2', tipo: 'economia', titolo: 'Il mercato e le mandrie',
                  tmpl: 'tutti', arg: { capo: { tmpl: 'scorte', arg: { res: 'bestiame' } },
                                        altri: [{ tmpl: 'mercato', arg: {}, soglia: 1 }] },
                  n: { resistere: 2, avanzare: 4, eccedere: 6, passo: 1 },
                  testo: n => `Costruisci un Mercato e immagazzina ${n} scorte di bestiame.`,
                  check: n => `un Mercato e scorte di bestiame ≥ ${n}` },
                { id: 'po3', tipo: 'economia', titolo: 'Le vie del regno',
                  tmpl: 'tipiCollegati', arg: {},
                  n: { resistere: 2, avanzare: 3, eccedere: 4, passo: 1 },
                  testo: n => `Collega alla Capitale almeno ${n} tipi di risorse diverse.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` }
            ] },
            { ciclo: 2, epoca: '1100-1199', tema: 'Verso le terre lituane', voci: [
                // Capitolo tarato a mano sulla partita (regola dell'utente, ciclo II
                // della partita in corso): numeri FISSI, a ogni intensità.
                { id: 'po2-1', tipo: 'espansione', titolo: 'L’Ordine Teutonico', fisso: true,
                  tmpl: 'province', arg: { ids: ['Riga', 'Tartu', 'Talinn'] },
                  n: { avanzare: 2 },
                  testo: n => `Diffondi la cristianità nelle terre pagane del Baltico: difendi Riga, Tartu e Tallinn con almeno ${n} uomini ciascuna.`,
                  check: n => `Riga, Tartu e Talinn con soldati ≥ ${n} ciascuna` },
                { id: 'po2-2', tipo: 'crescita', titolo: 'Il regno che prospera', fisso: true,
                  tmpl: 'benessere', arg: {},
                  n: { avanzare: 3 },
                  testo: n => `Raggiungi un Benessere di almeno ${n}.`,
                  check: n => `Benessere ≥ ${n}` },
                { id: 'po2-3', tipo: 'economia', titolo: 'Le foreste polacche', fisso: true,
                  tmpl: 'scorte', arg: { res: 'legno' },
                  n: { avanzare: 8 },
                  testo: n => `Accumula ${n} scorte di legno.`,
                  check: n => `scorte di legno ≥ ${n}` }
            ] },
            // Ciclo III — la frammentazione feudale: il ducato si divide fra i
            // duchi (il vero problema polacco del Duecento). NON si nomina
            // l'Orda: un capitolo non può poggiare su un evento che potrebbe
            // non arrivare in tempo. Tenere insieme il regno è una cosa che il
            // giocatore controlla; l'arrivo di un invasore no.
            { ciclo: 3, epoca: '1200-1299', tema: 'La frammentazione', voci: [
                // Obiettivi FISSI (utente): raccogliere i ducati divisi attorno a
                // una città, l'affrancamento dei villaggi (la colonizzazione del
                // Duecento) e le rotte commerciali del Baltico.
                { id: 'po3-1', tipo: 'espansione', titolo: 'Il rafforzamento interno', fisso: true,
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'cittaCount', arg: {} },
                      altri: [{ tmpl: 'province', arg: { ids: ['Posen', 'Silesia', 'West_Galicia', 'East_Galicia'] }, soglia: 1 }]
                  },
                  n: { avanzare: 1 },
                  testo: () => 'Raccogli i ducati: conquista Posen, Slesia, Galizia Occidentale e Orientale e costruisci una città.',
                  check: () => 'Posen, Silesia, West_Galicia, East_Galicia possedute e città ≥ 1' },
                { id: 'po3-2', tipo: 'crescita', titolo: 'L’affrancamento dei villaggi', fisso: true,
                  tmpl: 'politica', arg: { lato: 'popolo' },
                  n: { avanzare: 2 },
                  testo: () => 'Chiudi il ciclo con una politica fortemente a favore del popolo.',
                  check: () => 'politica a Popolo forte' },
                { id: 'po3-3', tipo: 'economia', titolo: 'L’ambra del Baltico', fisso: true,
                  tmpl: 'rottaCommerciale', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Apri una rotta commerciale e mantienila fino a fine ciclo (concludi almeno uno scambio nel ciclo).',
                  check: n => `scambi conclusi nel ciclo ≥ ${n}` }
            ] },
            // Ciclo IV — Casimiro il Grande (1333-1370) e l’unione di Krewo (1385).
            // Obiettivi FISSI scritti dall’utente (2026-11-22, docs/CICLO4_RICERCA.md).
            { ciclo: 4, epoca: '1300-1399', tema: 'Casimiro il Grande e l’unione di Krewo', voci: [
                { id: 'po4-1', tipo: 'espansione', titolo: 'L’unione di Krewo', fisso: true,
                  tmpl: 'province', arg: { ids: ['Pskov', 'Minsk', 'Vitebsk'] },
                  n: { avanzare: 6 },
                  testo: n => `Unisci la Lituania alla corona e spingiti fino a Pskov: possiedi Pskov, Minsk e Vitebsk con almeno ${n} uomini ciascuna.`,
                  check: n => `Pskov, Minsk e Vitebsk possedute con soldati ≥ ${n}` },
                { id: 'po4-2', tipo: 'crescita', titolo: 'Una Polonia di pietra', fisso: true,
                  tmpl: 'fortezza', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Casimiro la trovò di legno e la lasciò di pietra: costruisci una Fortezza.',
                  check: () => 'possiedi una Fortezza' },
                { id: 'po4-3', tipo: 'crescita', titolo: 'Il re dei contadini', fisso: true,
                  tmpl: 'benessere', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Porta il Benessere del regno al livello ${n}.`,
                  check: n => `Benessere ≥ ${n}` }
            ] },
            // Ciclo V — Grunwald (1410), Vitoldo prende Smolensk (1404).
            // Fronte doppio con la Rus’. Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Grunwald e Vitoldo', voci: [
                { id: 'po5-1', tipo: 'espansione', titolo: 'Vitoldo a Smolensk', fisso: true,
                  tmpl: 'province', arg: { ids: ['Smolensk', 'Mogilev'] },
                  n: { avanzare: 3 },
                  testo: n => `Spingi la Lituania a oriente: conquista Smolensk e Mogilev e difendile con almeno ${n} uomini ciascuna.`,
                  check: n => `Smolensk e Mogilev possedute, ognuna con soldati ≥ ${n}` },
                { id: 'po5-2', tipo: 'crescita', titolo: 'Gli ussari alati', fisso: true,
                  tmpl: 'cavalieri', arg: {},
                  n: { avanzare: 10 },
                  testo: n => `Chiudi il ciclo con ${n} cavalieri nel tuo esercito.`,
                  check: n => `cavalieri ≥ ${n}` },
                { id: 'po5-3', tipo: 'economia', titolo: 'Il legname di Danzica', fisso: true,
                  tmpl: 'scorte', arg: { res: 'legno' },
                  n: { avanzare: 15 },
                  testo: n => `Conserva ${n} scorte di legno.`,
                  check: n => `scorte di legno ≥ ${n}` }
            ] },
            // Ciclo VI — il granaio d'Europa (1500s, età dell'oro del grano
            // polacco): il ciclo del commercio granario riempie l'erario.
            { ciclo: 6, epoca: '1500-1599', tema: 'L’Unione di Lublino e il granaio d’Europa', voci: [
                // Il PRIMARIO è la Città, non l'oro: un tesoro è un livello da
                // TENERE, quindi la sua soglia arriva a dove sei e si ferma
                // (vedi `soglia`) — come mira primaria di un capitolo tardo
                // nascerebbe già compiuta per chiunque abbia le casse piene.
                { id: 'po6-1', tipo: 'crescita', titolo: 'Le città del grano',
                  tmpl: 'cittaCount', arg: {},
                  n: { resistere: 1, avanzare: 3, eccedere: 5, passo: 1 },
                  testo: n => `Il commercio del grano fa fiorire le città: possiedi ${n} Città.`,
                  check: n => `Città possedute ≥ ${n}` },
                { id: 'po6-2', tipo: 'economia', titolo: 'Le vie del grano',
                  tmpl: 'collegate', arg: {},
                  n: { resistere: 7, avanzare: 10, eccedere: 13, passo: 1 },
                  testo: n => `Collega ${n} province alla Capitale con strade.`,
                  check: n => `province collegate ≥ ${n}` },
                { id: 'po6-3', tipo: 'espansione', titolo: 'La guarnigione di Minsk',
                  tmpl: 'provincia', arg: { id: 'Minsk' },
                  n: { resistere: 8, avanzare: 12, eccedere: 16, passo: 2 },
                  testo: n => `Raduna ${n} uomini a Minsk.`,
                  check: n => `soldati a Minsk ≥ ${n}` }
            ] },
            // Ciclo VII — il Diluvio svedese (1655-1660): la devastazione
            // peggiore della storia polacca. Il secondario costruisce già la
            // Fortezza che il capitolo dopo — le spartizioni — chiede di
            // difendere: la pietra del ciclo prima serve a questo.
            { ciclo: 7, epoca: '1600-1699', tema: 'Il diluvio', voci: [
                // SCALABILE (regola dell'utente): la regione RUTENIA col ratchet,
                // non l'elenco fisso Kiev/Mogilev. Trabocca a est nella Rus'
                // settentrionale per chi tiene già la Rutenia (verso Mosca).
                { id: 'po7-1', tipo: 'espansione', titolo: 'Verso la Russia',
                  tmpl: 'regione', arg: { set: 'RUTENIA', oltre: 'RUS_NORD' },
                  n: { resistere: 2, avanzare: 3, eccedere: 4, passo: 1 },
                  testo: n => `Avanza verso la Russia: possiedi ${pl(n, 'una provincia', 'province')} della Rutenia (fra Kiev, Cernihiv, Mogilev, Minsk, Brest e Volinya).`,
                  check: n => `province di RUTENIA possedute ≥ ${n}`,
                  nOltre: { resistere: 1, avanzare: 2, eccedere: 3, passo: 1 },
                  titoloOltre: 'Oltre la Rutenia, verso Mosca',
                  testoOltre: n => `La Rutenia è già tua: spingiti verso Mosca — possiedi ${pl(n, 'una provincia', 'province')} della Rus’ settentrionale.`,
                  checkOltre: n => `province di RUS_NORD possedute ≥ ${n}` },
                { id: 'po7-2', tipo: 'espansione', titolo: 'L’esercito in campo',
                  tmpl: 'guarnigioni', arg: { soglia: 3 },
                  n: { resistere: 7, avanzare: 10, eccedere: 13, passo: 1 },
                  testo: n => `Difendi ${n} province con almeno 3 uomini ciascuna.`,
                  check: n => `${n} province con soldati ≥ 3 ciascuna` },
                { id: 'po7-3', tipo: 'crescita', titolo: 'La pace armata',
                  tmpl: 'sicurezza', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Tieni la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` }
            ] },
            // Ciclo VIII — le spartizioni (1772-1795): le tre potenze si
            // dividono il regno. L'unica cosa che conta è la Capitale, dietro le
            // mura della Fortezza appena costruita.
            { ciclo: 8, epoca: '1700-1799', tema: 'Le spartizioni', voci: [
                { id: 'po8-1', tipo: 'espansione', titolo: 'Il regno esteso',
                  tmpl: 'provCount', arg: {},
                  n: { resistere: 11, avanzare: 15, eccedere: 18, passo: 1 },
                  testo: n => `Raggiungi le ${n} province possedute.`,
                  check: n => `province ≥ ${n}` },
                { id: 'po8-2', tipo: 'espansione', titolo: 'Ogni confine armato',
                  tmpl: 'guarnigioniConfine', arg: {},
                  n: { resistere: 3, avanzare: 5, eccedere: 7, passo: 1 },
                  testo: n => `Rafforza ogni provincia che confina con un regno nemico con almeno ${n} uomini.`,
                  check: n => `ogni provincia confinante con un nemico con soldati ≥ ${n}` },
                { id: 'po8-3', tipo: 'crescita', titolo: 'Il popolo non si arrende',
                  tmpl: 'popolarita', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Chiudi il ciclo con una Popolarità di livello ${n}.`,
                  check: n => `Popolarità ≥ ${n}` }
            ] }
        ],
        'Kievan Ru\'s': [
            { ciclo: 1, epoca: '1000-1099', tema: 'Le terre della Rus’', voci: [
                { id: 'ru1', tipo: 'espansione', titolo: 'Le terre della Rus’',
                  tmpl: 'provCount', arg: {},
                  n: { resistere: 6, avanzare: 9, eccedere: 12, passo: 1 },
                  testo: n => `Conquista ${n} territori.`,
                  check: n => `province ≥ ${n}` },
                { id: 'ru2', tipo: 'economia', titolo: 'Le strade dei fiumi',
                  tmpl: 'tutti', arg: { capo: { tmpl: 'collegate', arg: {} },
                                        altri: [{ tmpl: 'tipiCollegati', arg: {}, soglia: 2 }] },
                  n: { resistere: 4, avanzare: 6, eccedere: 8, passo: 1 },
                  testo: n => `Collega con strade almeno ${n} territori e 2 risorse.`,
                  check: n => `≥ ${n} province collegate e ≥ 2 tipi di risorsa` },
                { id: 'ru3', tipo: 'economia', titolo: 'Le pellicce della steppa',
                  tmpl: 'scorte', arg: { res: 'bestiame' },
                  n: { resistere: 4, avanzare: 6, eccedere: 9, passo: 2 },
                  testo: n => `Immagazzina ${n} scorte di bestiame.`,
                  check: n => `scorte di bestiame ≥ ${n}` }
            ] },
            { ciclo: 2, epoca: '1100-1199', tema: 'La riconquista di Kiev', voci: [
                // Capitolo tarato a mano sulla partita (regola dell'utente, ciclo II
                // della partita in corso): numeri FISSI, a ogni intensità.
                { id: 'ru2-1', tipo: 'espansione', titolo: 'Le terre della Rus’', fisso: true,
                  tmpl: 'tutti', arg: { capo: { tmpl: 'provCount', arg: {} },
                                        altri: [{ tmpl: 'provincia', arg: { id: 'Kiev' }, soglia: 6 }] },
                  n: { avanzare: 15 },
                  testo: n => `Estendi il dominio a ${n} province, tra cui Kiev difesa da almeno 6 uomini.`,
                  check: n => `province ≥ ${n} e Kiev con soldati ≥ 6` },
                { id: 'ru2-2', tipo: 'crescita', titolo: 'Consenso e prosperità', fisso: true,
                  tmpl: 'popolarita', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Chiudi il ciclo con una Popolarità di livello ${n}.`,
                  check: n => `Popolarità ≥ ${n}` },
                { id: 'ru2-3', tipo: 'economia', titolo: 'Le cave della Rus’', fisso: true,
                  tmpl: 'tutti', arg: { capo: { tmpl: 'scorte', arg: { res: 'pietra' } },
                                        altri: [{ tmpl: 'scorte', arg: { res: 'argilla' }, soglia: 3 }] },
                  n: { avanzare: 5 },
                  testo: n => `Immagazzina ${n} scorte di pietra e 3 di argilla.`,
                  check: n => `scorte di pietra ≥ ${n} e di argilla ≥ 3` }
            ] },
            // Ciclo III — le invasioni mongole (1237-1240). Il Primario chiede di
            // TENERE il cuore del regno, non di sconfiggere l'Orda (l'evento
            // potrebbe non arrivare): è una condizione che il giocatore controlla.
            // Obiettivi FISSI (utente).
            { ciclo: 3, epoca: '1200-1299', tema: 'Le invasioni mongole', voci: [
                { id: 'ru3-1', tipo: 'espansione', titolo: 'Le invasioni mongole', fisso: true,
                  tmpl: 'province', arg: { ids: ['Tartaria', 'Kazan', 'Kursk', 'Chernihiv', 'Kiev'] },
                  n: { avanzare: 1 },
                  testo: () => 'Difendi il cuore del regno: chiudi il ciclo possedendo Tartaria, Kazan, Kursk, Chernihiv e Kiev.',
                  check: () => 'Tartaria, Kazan, Kursk, Chernihiv e Kiev possedute' },
                { id: 'ru3-2', tipo: 'crescita', titolo: 'Il consenso del popolo', fisso: true,
                  tmpl: 'popolarita', arg: {},
                  n: { avanzare: 5 },
                  testo: n => `Chiudi il ciclo con una Popolarità di livello ${n}.`,
                  check: n => `Popolarità ≥ ${n}` },
                { id: 'ru3-3', tipo: 'navale', titolo: 'La via del Baltico', fisso: true,
                  tmpl: 'naviRegione', arg: { set: 'BALTICO_RUS' },
                  n: { avanzare: 1 },
                  testo: () => 'Affacciati sul mare: conquista una provincia del Baltico — Tallinn, Tartu, Riga, Courland o Prussia Orientale — e costruiscivi una nave.',
                  check: () => 'una provincia fra Tallinn/Tartu/Riga/Courland/Prussia Orientale con una nave ancorata' }
            ] },
            // Ciclo IV — Dmitrij Donskoj: il raduno di Kolomna e Kulikovo (1380). Il
            // testo non nomina l’Orda: sono province da prendere chiunque le tenga. Obiettivi FISSI scritti dall’utente (2026-11-22, docs/CICLO4_RICERCA.md).
            { ciclo: 4, epoca: '1300-1399', tema: 'Dmitrij Donskoj', voci: [
                { id: 'ru4-1', tipo: 'espansione', titolo: 'Le steppe del Mar Nero', fisso: true,
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'regione', arg: { set: 'STEPPA_NERA' } },
                      altri: [{ tmpl: 'province', arg: { ids: ['Kuban', 'Stavropol'] }, soglia: 3 }]
                  },
                  n: { avanzare: 5 },
                  testo: () => 'Scendi verso il Mar Nero: conquista Kuban, Stavropol, Calmucchia, Astrachan’ e Uralsk, e difendi Kuban e Stavropol con almeno 3 uomini ciascuna.',
                  check: n => `province di STEPPA_NERA possedute ≥ ${n}, Kuban e Stavropol con soldati ≥ 3` },
                { id: 'ru4-2', tipo: 'crescita', titolo: 'Kolomna, la piazza d’armi', fisso: true,
                  tmpl: 'fortezza', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Prepara il raduno dell’esercito: costruisci una Fortezza.',
                  check: () => 'possiedi una Fortezza' },
                { id: 'ru4-3', tipo: 'crescita', titolo: 'Le schiere di Donskoj', fisso: true,
                  tmpl: 'cavalieri', arg: {},
                  n: { avanzare: 15 },
                  testo: n => `Chiudi il ciclo con ${n} cavalieri nel tuo esercito.`,
                  check: n => `cavalieri ≥ ${n}` }
            ] },
            // Ciclo V — Ivan III: Novgorod (1478), l’Ugra (1480), Tver (1485).
            // Fronte con Polonia, Abbasidi e Selgiuchidi. Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Ivan III', voci: [
                { id: 'ru5-1', tipo: 'espansione', titolo: 'Novgorod', fisso: true,
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'provincia', arg: { id: 'Novgorod' } },
                      altri: [{ tmpl: 'provincia', arg: { id: 'Pskov' }, soglia: 0 }]
                  },
                  n: { avanzare: 3 },
                  testo: n => `Ivan III annette le repubbliche del nord: conquista Novgorod e Pskov, Novgorod con almeno ${n} uomini.`,
                  check: n => `Pskov posseduta, Novgorod con soldati ≥ ${n}` },
                { id: 'ru5-2', tipo: 'crescita', titolo: 'Le città del Gran Principe', fisso: true,
                  tmpl: 'cittaCount', arg: {},
                  n: { avanzare: 3 },
                  testo: n => `Fai di ${n} province delle Città.`,
                  check: n => `Città ≥ ${n}` },
                { id: 'ru5-3', tipo: 'economia', titolo: 'Le fiere di Novgorod', fisso: true,
                  tmpl: 'rottaCommerciale', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Concludi ${n} scambi commerciali nel ciclo.`,
                  check: n => `scambi nel ciclo ≥ ${n}` }
            ] },
            // Ciclo VI — verso oriente: Ivan il Terribile prende Kazan e
            // Astrakhan, Yermak apre la strada alla Siberia del capitolo dopo.
            { ciclo: 6, epoca: '1500-1599', tema: 'Verso oriente', voci: [
                // SCALABILE (regola dell'utente): la regione RUTENIA col ratchet,
                // non l'elenco fisso Mogilev/Chernihiv. Trabocca a ovest, in Polonia,
                // per chi tiene già tutta la Rutenia.
                { id: 'ru6-1', tipo: 'espansione', titolo: 'L’invasione d’Europa',
                  tmpl: 'regione', arg: { set: 'RUTENIA', oltre: 'POLONIA' },
                  n: { resistere: 2, avanzare: 3, eccedere: 5, passo: 1 },
                  testo: n => `Comincia l’invasione d’Europa: possiedi ${pl(n, 'una provincia', 'province')} della Rutenia (fra Kiev, Cernihiv, Mogilev, Minsk, Brest e Volinya).`,
                  check: n => `province di RUTENIA possedute ≥ ${n}`,
                  nOltre: { resistere: 1, avanzare: 2, eccedere: 3, passo: 1 },
                  titoloOltre: 'Oltre la Rutenia, in Polonia',
                  testoOltre: n => `La Rutenia è già tua: sfonda a occidente — possiedi ${pl(n, 'una provincia', 'province')} polacche.`,
                  checkOltre: n => `province di POLONIA possedute ≥ ${n}` },
                { id: 'ru6-2', tipo: 'economia', titolo: 'Il tesoro per la Siberia',
                  tmpl: 'oro', arg: {},
                  n: { resistere: 1200, avanzare: 2000, eccedere: 3000, passo: 300 },
                  testo: n => `Conserva ${n} monete d’oro.`,
                  check: n => `monete ≥ ${n}` },
                { id: 'ru6-3', tipo: 'crescita', titolo: 'La pace armata',
                  tmpl: 'sicurezza', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Tieni la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` }
            ] },
            // Ciclo VII — la Siberia: Yermak Timofeevič apre la marcia verso
            // l’estremo Oriente (1580 in poi). Il secondario arma già la flotta
            // che al capitolo dopo apre la finestra sul Baltico.
            { ciclo: 7, epoca: '1600-1699', tema: 'La Siberia', voci: [
                { id: 'ru7-1', tipo: 'espansione', titolo: 'Verso Minsk',
                  tmpl: 'provincia', arg: { id: 'Minsk' },
                  n: { resistere: 0, avanzare: 0, eccedere: 3, passo: 0 },
                  testo: n => n > 0 ? `Conquista Minsk e difendila con ${n} uomini.` : 'Conquista Minsk.',
                  check: n => n > 0 ? `possiedi Minsk con soldati ≥ ${n}` : 'possiedi Minsk' },
                { id: 'ru7-2', tipo: 'espansione', titolo: 'La marcia di Siberia',
                  tmpl: 'regione', arg: { set: 'SIBERIA' },
                  n: { resistere: 1, avanzare: 3, eccedere: 5, passo: 1 },
                  testo: n => `Conquista ${n} terre della Siberia.`,
                  check: n => `province di SIBERIA possedute ≥ ${n}` },
                { id: 'ru7-3', tipo: 'economia', titolo: 'Le vie del regno',
                  tmpl: 'collegate', arg: {},
                  n: { resistere: 7, avanzare: 10, eccedere: 13, passo: 1 },
                  testo: n => `Collega ${n} province con strade.`,
                  check: n => `province collegate ≥ ${n}` }
            ] },
            // Ciclo VIII — la finestra sul Baltico: Pietro il Grande e la Grande
            // Guerra del Nord, San Pietroburgo come porta sull’Europa.
            { ciclo: 8, epoca: '1700-1799', tema: 'La finestra sul Baltico', voci: [
                // SCALABILE (regola dell'utente): la regione BALTICO_NORD col
                // ratchet, non l'elenco fisso Ingria/East Karelia. Trabocca nel
                // Baltico prussiano per chi tiene già la costa estone-livone.
                { id: 'ru8-1', tipo: 'espansione', titolo: 'La finestra sul Baltico',
                  tmpl: 'regione', arg: { set: 'BALTICO_NORD', oltre: 'BALTICO' },
                  n: { resistere: 2, avanzare: 3, eccedere: 4, passo: 1 },
                  testo: n => `Apri la finestra sull’Europa nordica: possiedi ${pl(n, 'una provincia', 'province')} fra Ingria, East Karelia, Tallin, Tartu e Riga.`,
                  check: n => `province del Baltico nord-orientale possedute ≥ ${n}`,
                  nOltre: { resistere: 1, avanzare: 2, eccedere: 3, passo: 1 },
                  titoloOltre: 'Oltre, nel Baltico prussiano',
                  testoOltre: n => `La costa baltica è già tua: spingiti nel Baltico prussiano — possiedi ${pl(n, 'una provincia', 'province')} fra Prussia, Pomerania e Courland.`,
                  checkOltre: n => `province di BALTICO possedute ≥ ${n}` },
                { id: 'ru8-2', tipo: 'crescita', titolo: 'Il regno che si governa',
                  tmpl: 'popolarita', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Chiudi il ciclo con una Popolarità di livello ${n}.`,
                  check: n => `Popolarità ≥ ${n}` },
                { id: 'ru8-3', tipo: 'economia', titolo: 'Le casse dell’impero',
                  tmpl: 'oro', arg: {},
                  n: { resistere: 1500, avanzare: 2500, eccedere: 3800, passo: 400 },
                  testo: n => `Conserva ${n} monete d’oro.`,
                  check: n => `monete ≥ ${n}` }
            ] }
        ],
        'Ducato di Ungheria': [
            { ciclo: 1, epoca: '1000-1099', tema: 'Il regno prospero', voci: [
                { id: 'un1', tipo: 'crescita', titolo: 'Il regno prospero',
                  tmpl: 'sicurezza', arg: {},
                  n: { resistere: 4, avanzare: 5, eccedere: 5, passo: 1 },
                  testo: n => `Ottieni una Sicurezza di livello ${n} entro la fine del ciclo.`,
                  check: n => `Sicurezza (§8) ≥ ${n}` },
                { id: 'un2', tipo: 'espansione', titolo: 'Verso l’Adriatico',
                  tmpl: 'regione', arg: { set: 'ADRIATIC' },
                  n: { resistere: 1, avanzare: 1, eccedere: 2, passo: 1 },
                  testo: n => n > 1 ? `Conquista e difendi ${n} province adriatiche.`
                                    : 'Conquista e difendi l’accesso al Mar Mediterraneo.',
                  check: n => `province adriatiche (Croatia/Dalmatia/Istria) ≥ ${n}` },
                { id: 'un3', tipo: 'economia', titolo: 'Il mercato di Buda',
                  tmpl: 'mercato', arg: {},
                  n: { resistere: 1, avanzare: 1, eccedere: 1, passo: 0 },
                  testo: () => 'Costruisci un Mercato.',
                  check: () => 'possiedi un Mercato' }
            ] },
            { ciclo: 2, epoca: '1100-1199', tema: 'Verso i Balcani', voci: [
                // Capitolo tarato a mano sulla partita (regola dell'utente, ciclo II
                // della partita in corso): numeri FISSI, a ogni intensità.
                { id: 'un2-1', tipo: 'espansione', titolo: 'Il dominio dei Balcani', fisso: true,
                  tmpl: 'regione', arg: { set: 'BALCANI_HU' },
                  n: { avanzare: 4 },
                  testo: n => `Possiedi ${n} delle 6 province balcaniche: Istria, Slovenia, Croazia, Bosnia, Dalmazia e Montenegro.`,
                  check: n => `province balcaniche (Istria/Slovenia/Croatia/Bosnia/Dalmatia/Montenegro) ≥ ${n}` },
                { id: 'un2-2', tipo: 'economia', titolo: 'Le ricchezze di Pannonia', fisso: true,
                  tmpl: 'tipiCollegati', arg: {},
                  n: { avanzare: 3 },
                  testo: n => `Collega alla Capitale ${n} tipi di risorse diverse.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` },
                { id: 'un2-3', tipo: 'economia', titolo: 'Il tesoro di Buda', fisso: true,
                  tmpl: 'oro', arg: {},
                  n: { avanzare: 1000 },
                  testo: n => `Immagazzina ${n} monete.`,
                  check: n => `monete ≥ ${n}` }
            ] },
            // Ciclo III — il dominio dei Balcani, la Bolla d'Oro (1222) e il
            // ripopolamento dopo Mohi (i coloni di Béla IV). Obiettivi FISSI (utente).
            { ciclo: 3, epoca: '1200-1299', tema: 'Le fortezze di pietra', voci: [
                { id: 'un3-1', tipo: 'espansione', titolo: 'Il dominio dei Balcani', fisso: true,
                  tmpl: 'province', arg: { ids: ['Bosnia', 'Northern_Serbia', 'Albania', 'Montenegro'] },
                  n: { avanzare: 3 },
                  testo: n => `Conquista e difendi con almeno ${n} uomini Bosnia, Serbia, Albania e Montenegro.`,
                  check: n => `Bosnia, Serbia, Albania e Montenegro possedute con soldati ≥ ${n}` },
                { id: 'un3-2', tipo: 'crescita', titolo: 'La Bolla d’Oro', fisso: true,
                  tmpl: 'politica', arg: { lato: 'nobili' },
                  n: { avanzare: 2 },
                  testo: () => 'Concedi la Bolla d’Oro: chiudi il ciclo con una politica fortemente a favore della nobiltà.',
                  check: () => 'politica a Nobiltà forte' },
                { id: 'un3-3', tipo: 'crescita', titolo: 'I coloni di Béla', fisso: true,
                  tmpl: 'benessere', arg: {},
                  n: { avanzare: 3 },
                  testo: n => `Ripopola il regno dopo l’invasione: raggiungi un Benessere di almeno ${n}.`,
                  check: n => `Benessere ≥ ${n}` }
            ] },
            // Ciclo IV — Luigi il Grande (1342-1382): la pace di Zara (1358) gli dà la
            // Dalmazia; la peste lo caccia da Napoli (1348). Obiettivi FISSI scritti dall’utente (2026-11-22, docs/CICLO4_RICERCA.md).
            { ciclo: 4, epoca: '1300-1399', tema: 'Luigi il Grande', voci: [
                { id: 'un4-1', tipo: 'espansione', titolo: 'La pace di Zara', fisso: true,
                  tmpl: 'regione', arg: { set: 'DALMAZIA_HU' },
                  n: { avanzare: 4 },
                  testo: () => 'Strappa la costa adriatica e la marca di Stiria: possiedi Dalmazia, Croazia, Slovenia e Stiria.',
                  check: n => `province fra Dalmatia, Croatia, Slovenia e Styria possedute ≥ ${n}` },
                { id: 'un4-2', tipo: 'crescita', titolo: 'La corte di Visegrád', fisso: true,
                  tmpl: 'cittaCount', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Costruisci una Città nel tuo regno.',
                  check: n => `Città ≥ ${n}` },
                { id: 'un4-3', tipo: 'crescita', titolo: 'La peste di Zagabria', fisso: true,
                  tmpl: 'sanita', arg: {},
                  n: { avanzare: 3 },
                  testo: n => `Costruisci ${n} migliorie di Sanità sulla Capitale: la Peste non fermerà più il raccolto.`,
                  check: n => `migliorie di Sanità attive sulla Capitale ≥ ${n}` }
            ] },
            // Ciclo V — Hunyadi a Belgrado (1456), Mattia Corvino a Vienna (1485).
            // Fronte doppio con l’Impero sull’Austria. Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Hunyadi e Mattia Corvino', voci: [
                { id: 'un5-1', tipo: 'espansione', titolo: 'Mattia Corvino a Vienna', fisso: true,
                  tmpl: 'provincia', arg: { id: 'Austria' },
                  n: { avanzare: 0 },
                  testo: n => `Porta la corte a Vienna: conquista l’Austria.`,
                  check: n => `possiedi Austria` },
                { id: 'un5-2', tipo: 'espansione', titolo: 'L’Esercito Nero', fisso: true,
                  tmpl: 'guarnigioni', arg: { soglia: 3 },
                  n: { avanzare: 8 },
                  testo: n => `Tieni ${n} province con almeno 3 uomini ciascuna.`,
                  check: n => `province con soldati ≥ 3: almeno ${n}` },
                { id: 'un5-3', tipo: 'crescita', titolo: 'Il rinascimento di Mattia', fisso: true,
                  tmpl: 'benessere', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Porta il Benessere del regno al livello ${n}.`,
                  check: n => `Benessere ≥ ${n}` }
            ] },
            // Ciclo VI — il cancello di spesa ungherese: la Capitale dietro le
            // mura di una Fortezza (2000 monete e sei risorse), con la pietra
            // messa da parte al ciclo prima. Il capitolo porta il nome del
            // secolo, ma non chiede di battere nessuno: chiede di essere pronti.
            { ciclo: 6, epoca: '1500-1599', tema: 'Il regno in armi', voci: [
                { id: 'un6-1', tipo: 'espansione', titolo: 'L’ultima difesa',
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'capitale', arg: {} },
                      altri: [{ tmpl: 'fortezza', arg: {}, soglia: 1 }]
                  },
                  n: { resistere: 6, avanzare: 10, eccedere: 15, passo: 2 },
                  testo: n => `Chiudi la corona dentro le mura: erigi una Fortezza e tieni la Capitale con almeno ${n} uomini a guardia.`,
                  check: n => `una Fortezza posseduta e soldati alla Capitale ≥ ${n}` },
                { id: 'un6-2', tipo: 'espansione', titolo: 'Il regno non si sgretola',
                  tmpl: 'provCount', arg: {},
                  n: { resistere: 6, avanzare: 9, eccedere: 13, passo: 1 },
                  testo: n => `Non lasciare che il regno si sgretoli: mantieni almeno ${n} province.`,
                  check: n => `province ≥ ${n}` },
                { id: 'un6-3', tipo: 'crescita', titolo: 'La pace armata',
                  tmpl: 'sicurezza', arg: {},
                  n: { resistere: 4, avanzare: 5, eccedere: 5, passo: 1 },
                  testo: n => `Tieni la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` }
            ] },
            // Ciclo VII — la Pannonia INTERA, e una Città a tenerla. Prima qui
            // si chiedevano 3 province su 5, cioè MENO delle 4 del capitolo III:
            // un capitolo tardo non può valere meno di uno precoce.
            { ciclo: 7, epoca: '1600-1699', tema: 'Il regno riunito', voci: [
                { id: 'un7-1', tipo: 'espansione', titolo: 'Riprendersi ogni terra',
                  tmpl: 'regione', arg: { set: 'PANNONIA' },
                  n: { resistere: 4, avanzare: 5, eccedere: 5, passo: 1 },
                  testo: n => `Riprenditi ogni terra del regno: possiedi tutte e ${n} le province della Pannonia.`,
                  check: n => `province di PANNONIA possedute ≥ ${n}` },
                { id: 'un7-2', tipo: 'economia', titolo: 'I nuovi commerci',
                  tmpl: 'tipiCollegati', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Collega alla Capitale almeno ${n} tipi di risorse diverse.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` },
                { id: 'un7-3', tipo: 'espansione', titolo: 'Ogni confine armato',
                  tmpl: 'guarnigioniConfine', arg: {},
                  n: { resistere: 3, avanzare: 5, eccedere: 7, passo: 1 },
                  testo: n => `Rafforza ogni provincia che confina con un regno nemico con almeno ${n} uomini.`,
                  check: n => `ogni provincia confinante con un nemico con soldati ≥ ${n}` }
            ] },
            // Ciclo VIII — oltre la Pannonia: il regno riunito guarda a
            // mezzogiorno. Ripetere "tutta la Pannonia" dopo il VII sarebbe un
            // obiettivo già in tasca; qui la scala è quella dei Balcani.
            { ciclo: 8, epoca: '1700-1799', tema: 'Verso mezzogiorno', voci: [
                { id: 'un8-1', tipo: 'espansione', titolo: 'La corona di Santo Stefano',
                  tmpl: 'regione', arg: { set: 'BALCANI' },
                  n: { resistere: 3, avanzare: 5, eccedere: 7, passo: 1 },
                  testo: n => `Il regno riunito guarda a mezzogiorno: possiedi ${n} delle 7 province balcaniche.`,
                  check: n => `province di BALCANI possedute ≥ ${n}` },
                { id: 'un8-2', tipo: 'crescita', titolo: 'Il regno che prospera',
                  tmpl: 'benessere', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Tieni il Benessere del regno al livello ${n}.`,
                  check: n => `Benessere ≥ ${n}` },
                { id: 'un8-3', tipo: 'economia', titolo: 'I nuovi commerci',
                  tmpl: 'tipiCollegati', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Collega alla Capitale almeno ${n} tipi di risorse diverse.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` }
            ] }
        ],
        'Impero Bizantino': [
            { ciclo: 1, epoca: '1000-1099', tema: 'La riconquista balcanica', voci: [
                { id: 'bi1', tipo: 'espansione', titolo: 'La riconquista balcanica',
                  tmpl: 'province', arg: { ids: ['Macedonia', 'Bulgaria'] },
                  n: { resistere: 0, avanzare: 0, eccedere: 3, passo: 0 },
                  testo: n => n > 0 ? `Conquista Macedonia e Bulgaria e difendile con ${n} uomini ciascuna.`
                                    : 'Conquista e difendi Macedonia e Bulgaria.',
                  check: n => n > 0 ? `Macedonia e Bulgaria, soldati ≥ ${n} ciascuna` : 'possiedi Macedonia e Bulgaria' },
                // Non più "per la crociata": con la storia cambiata Bisanzio non
                // marcia in Terra Santa. L'appello di Alessio I torna a essere quel
                // che fu storicamente — un grido d'aiuto per la frontiera anatolica
                // sfondata dopo Manzicerta. Il raduno è a Hudavendigar (la Bitinia,
                // porta dell'Anatolia), non a Costantinopoli.
                { id: 'bi2', tipo: 'preparazione', titolo: 'L’appello di Alessio I',
                  tmpl: 'provincia', arg: { id: 'Hudavendigar' },
                  n: { resistere: 5, avanzare: 8, eccedere: 11, passo: 2 },
                  testo: n => `Raggruppa ${n} uomini in Hudavendigar per difendere i confini della cristianità.`,
                  check: n => `soldati in Hudavendigar ≥ ${n}` },
                { id: 'bi3', tipo: 'economia', titolo: 'Le vie dell’impero',
                  tmpl: 'collegate', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 6, passo: 1 },
                  testo: n => `Collega almeno ${n} province alla Capitale con strade.`,
                  check: n => `province collegate ≥ ${n}` }
            ] },
            { ciclo: 2, epoca: '1100-1199', tema: 'I Comneni', voci: [
                // Capitolo tarato a mano sulla partita (regola dell'utente, ciclo II
                // della partita in corso): numeri FISSI, a ogni intensità.
                { id: 'bi2-1', tipo: 'espansione', titolo: 'La lotta ai Selgiuchidi', fisso: true,
                  tmpl: 'regioneGuarnigioni', arg: { set: 'ANATOLIA', soglia: 5 },
                  n: { avanzare: 3 },
                  testo: n => `Conquista e difendi ${pl(n, 'una provincia anatolica', 'province anatoliche')} con almeno 5 uomini ciascuna.`,
                  check: n => `${n} province anatoliche con soldati ≥ 5 ciascuna` },
                { id: 'bi2-2', tipo: 'espansione', titolo: 'La riconquista della Grecia', fisso: true,
                  tmpl: 'province', arg: { ids: ['Thessalia', 'Attica', 'Peloponnese'] },
                  n: { avanzare: 0 },
                  testo: () => 'Riconquista la Grecia: possiedi Tessaglia, Attica e Peloponneso.',
                  check: () => 'possiedi Thessalia, Attica e Peloponnese' },
                { id: 'bi2-3', tipo: 'navale', titolo: 'La flotta del Mediterraneo', fisso: true,
                  tmpl: 'naviRegione', arg: { set: 'MED_BIZ' },
                  n: { avanzare: 1 },
                  testo: () => 'Costruisci una nave in una provincia affacciata sul Mediterraneo (non sul Mar Nero): Tracia occidentale, Macedonia, Grecia, Creta, Albania o costa anatolica dell’Egeo.',
                  check: n => `province mediterranee con una nave ≥ ${n}` }
            ] },
            // Ciclo III — la riscossa d'Anatolia (i Comneni oltre la Grecia): la
            // meta primaria è tenere ARMATA la frontiera anatolica, non solo
            // possederla; il popolo di Costantinopoli e i granai d'Anatolia la
            // reggono. Il vecchio ramo condizionale su Gerusalemme (se Bisanzio la
            // teneva, spingi verso la Transgiordania) è CADUTO con la storia
            // cambiata: Bisanzio non è mai stata in Terra Santa, quindi non c'è più
            // niente da proseguire — il ciclo guarda tutto a oriente.
            { ciclo: 3, epoca: '1200-1299', tema: 'Le porte della Grecia', voci: [
                // Obiettivi FISSI (utente): tenere armate le porte dei Balcani verso
                // la Grecia, riportare le vele in Sud Italia (impresa normanna alla
                // rovescia), e schierare la cavalleria pesante dell'impero.
                { id: 'bi3-1', tipo: 'espansione', titolo: 'Le porte della Grecia', fisso: true,
                  tmpl: 'province', arg: { ids: ['Northern_Thrace', 'Skopia', 'Albania'] },
                  n: { avanzare: 8 },
                  testo: n => `Conquista e difendi con almeno ${n} uomini Tracia settentrionale, Skopia e Albania.`,
                  check: n => `Northern_Thrace, Skopia e Albania possedute con soldati ≥ ${n}` },
                { id: 'bi3-2', tipo: 'navale', titolo: 'Le vele verso l’Italia', fisso: true,
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'regione', arg: { set: 'ITALIA_SUD' } },
                      altri: [{ tmpl: 'cittaRegione', arg: { set: 'ITALIA_SUD' }, soglia: 1 }]
                  },
                  n: { avanzare: 2 },
                  testo: n => `Sbarca in Italia: conquista ${n} province del Sud Italia e fondavi una città.`,
                  check: n => `${n} province del Sud Italia possedute e una città lì` },
                { id: 'bi3-3', tipo: 'crescita', titolo: 'I cavalieri dell’impero', fisso: true,
                  tmpl: 'cavalieri', arg: {},
                  n: { avanzare: 10 },
                  testo: n => `Chiudi il ciclo con ${n} cavalieri in armi nel tuo regno.`,
                  check: n => `cavalieri nel regno ≥ ${n}` }
            ] },
            // Ciclo IV — i Turchi in Bitinia: in gioco Bursa e Nicea si possono tenere.
            // Obiettivi FISSI scritti dall’utente (2026-11-22, docs/CICLO4_RICERCA.md).
            { ciclo: 4, epoca: '1300-1399', tema: 'I Turchi in Bitinia', voci: [
                { id: 'bi4-1', tipo: 'espansione', titolo: 'Bursa e Nicea', fisso: true,
                  tmpl: 'regioneGuarnigioni', arg: { set: 'ANATOLIA', soglia: 5 },
                  n: { avanzare: 5 },
                  testo: n => `Tieni la Bitinia e avanza: possiedi ${n} province d’Anatolia con almeno 5 uomini ciascuna.`,
                  check: n => `province d’Anatolia con soldati ≥ 5: almeno ${n}` },
                { id: 'bi4-2', tipo: 'economia', titolo: 'La via Egnatia', fisso: true,
                  tmpl: 'tipiCollegati', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Collega alla Capitale almeno ${n} tipi di risorsa diversi.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` },
                { id: 'bi4-3', tipo: 'crescita', titolo: 'La Peste a Costantinopoli', fisso: true,
                  tmpl: 'sanita', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Prepara la città alla Peste: costruisci ${n} migliorie di Sanità sulla Capitale.`,
                  check: n => `migliorie di Sanità attive sulla Capitale ≥ ${n}` }
            ] },
            // Ciclo V — l’impero si fa marittimo: le mire sul Mediterraneo e sull’Egeo.
            // Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Il mare dei Paleologi', voci: [
                { id: 'bi5-1', tipo: 'navale', titolo: 'Cipro e Candia', fisso: true,
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'provincia', arg: { id: 'Cyprus' } },
                      altri: [{ tmpl: 'provincia', arg: { id: 'Crete' }, soglia: 4 }]
                  },
                  n: { avanzare: 3 },
                  testo: n => `Riprendi il mare: conquista Cipro con almeno ${n} uomini e tieni Creta con almeno 4.`,
                  check: n => `Creta con soldati ≥ 4, Cipro con soldati ≥ ${n}` },
                { id: 'bi5-2', tipo: 'economia', titolo: 'I granai di Tessalonica', fisso: true,
                  tmpl: 'tipiCollegati', arg: {},
                  n: { avanzare: 5 },
                  testo: n => `Collega alla Capitale ${n} tipi di risorsa.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` },
                { id: 'bi5-3', tipo: 'crescita', titolo: 'La guardia varega', fisso: true,
                  tmpl: 'sicurezza', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Porta la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` }
            ] },
            // Ciclo VI — la rinascita imperiale: passata la tempesta, si
            // ricostruisce. Una Città nuova, le strade che la reggono, l'erario
            // che si riempie di nuovo.
            { ciclo: 6, epoca: '1500-1599', tema: 'La rinascita imperiale', voci: [
                // SCALABILE (regola dell'utente): non l'elenco fisso
                // Albania/Serbia/Montenegro, che nasceva già compiuto per chi le
                // teneva. La regione BALCANI_OVEST col ratchet; trabocca verso la
                // Pannonia (il Danubio) per chi le possiede già tutte.
                { id: 'bi6-1', tipo: 'espansione', titolo: 'Verso i Balcani',
                  tmpl: 'regione', arg: { set: 'BALCANI_OVEST', oltre: 'PANNONIA' },
                  n: { resistere: 2, avanzare: 3, eccedere: 4, passo: 1 },
                  testo: n => `Riprendi i Balcani occidentali: possiedi ${pl(n, 'una provincia', 'province')} fra Albania, Serbia, Montenegro, Bosnia e Macedonia.`,
                  check: n => `province dei Balcani occidentali possedute ≥ ${n}`,
                  nOltre: { resistere: 1, avanzare: 2, eccedere: 3, passo: 1 },
                  titoloOltre: 'Oltre i Balcani, al Danubio',
                  testoOltre: n => `I Balcani occidentali sono già tuoi: risali verso il Danubio — possiedi ${pl(n, 'una provincia', 'province')} pannoniche.`,
                  checkOltre: n => `province di PANNONIA possedute ≥ ${n}` },
                { id: 'bi6-2', tipo: 'economia', titolo: 'Le strade imperiali ricostruite',
                  tmpl: 'collegate', arg: {},
                  n: { resistere: 5, avanzare: 7, eccedere: 10, passo: 1 },
                  testo: n => `Collega ${n} tuoi territori con strade.`,
                  check: n => `province collegate ≥ ${n}` },
                { id: 'bi6-3', tipo: 'economia', titolo: 'L’erario ricostituito',
                  tmpl: 'oro', arg: {},
                  n: { resistere: 1500, avanzare: 2500, eccedere: 3800, passo: 400 },
                  testo: n => `Conserva ${n} monete d’oro.`,
                  check: n => `monete ≥ ${n}` }
            ] },
            // Ciclo VII — verso l'Adriatico: i Balcani occidentali, l'ultimo
            // pezzo di terra fra Costantinopoli e l'Italia già presa.
            { ciclo: 7, epoca: '1600-1699', tema: 'Verso l’Adriatico', voci: [
                { id: 'bi7-1', tipo: 'espansione', titolo: 'Verso l’Adriatico',
                  tmpl: 'regione', arg: { set: 'ADRIATIC' },
                  n: { resistere: 1, avanzare: 2, eccedere: 3, passo: 1 },
                  testo: n => `Estendi il controllo sull’Adriatico: possiedi ${pl(n, 'una provincia', 'province')} fra Croazia, Dalmazia e Istria.`,
                  check: n => `province fra Croatia/Dalmatia/Istria possedute ≥ ${n}` },
                { id: 'bi7-2', tipo: 'espansione', titolo: 'L’impero assicurato',
                  tmpl: 'provCount', arg: {},
                  n: { resistere: 9, avanzare: 12, eccedere: 15, passo: 1 },
                  testo: n => `Assicurati ${n} province in tuo possesso.`,
                  check: n => `province ≥ ${n}` },
                { id: 'bi7-3', tipo: 'crescita', titolo: 'La pace armata',
                  tmpl: 'sicurezza', arg: {},
                  n: { resistere: 4, avanzare: 5, eccedere: 5, passo: 1 },
                  testo: n => `Tieni la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` }
            ] },
            // Ciclo VIII — le terre perdute dell'Islam: l'impero che non è
            // caduto si riprende, un pezzo alla volta, quel che nel Mille era
            // musulmano (ANDALUS a parti invertite: qui è Bisanzio a riconquistare).
            { ciclo: 8, epoca: '1700-1799', tema: 'Le terre perdute dell’Islam', voci: [
                { id: 'bi8-1', tipo: 'espansione', titolo: 'La rocca di Costantinopoli',
                  tmpl: 'fortezza', arg: {},
                  n: { resistere: 1, avanzare: 1, eccedere: 1, passo: 0 },
                  testo: () => `Erigi una Fortezza a difesa dell’impero.`,
                  check: () => `possiedi una Fortezza` },
                { id: 'bi8-2', tipo: 'espansione', titolo: 'La capitale inviolata',
                  tmpl: 'capitale', arg: {},
                  n: { resistere: 10, avanzare: 15, eccedere: 20, passo: 1 },
                  testo: n => `Difendi la Capitale con almeno ${n} uomini.`,
                  check: n => `Capitale con soldati ≥ ${n}` },
                { id: 'bi8-3', tipo: 'economia', titolo: 'Le casse dell’impero',
                  tmpl: 'turniTassaDura', arg: {},
                  n: { resistere: 3, avanzare: 5, eccedere: 7, passo: 1 },
                  testo: n => `Tieni la tassazione alta (dura) per almeno ${n} turni su 10.`,
                  check: n => `turni a tassazione dura ≥ ${n}` }
            ] }
        ],
        'Califfato Abbaside': [
            { ciclo: 1, epoca: '1000-1099', tema: 'Sbocco sul Mediterraneo', voci: [
                { id: 'ab1', tipo: 'espansione', titolo: 'Sbocco sul Mediterraneo',
                  tmpl: 'provincia', arg: { id: 'Syria' },
                  n: { resistere: 3, avanzare: 6, eccedere: 9, passo: 2 },
                  testo: n => `Conquista e difendi con almeno ${n} armate la provincia di Syria.`,
                  check: n => `possiedi Syria con soldati ≥ ${n}` },
                { id: 'ab2', tipo: 'economia', titolo: 'Il tesoro del bazar',
                  tmpl: 'oro', arg: {},
                  n: { resistere: 600, avanzare: 1000, eccedere: 1500, passo: 200 },
                  testo: n => `Immagazzina ${n} monete.`,
                  check: n => `monete ≥ ${n}` },
                { id: 'ab3', tipo: 'espansione', titolo: 'Rafforzare il Califfato',
                  tmpl: 'guarnigioni', arg: { soglia: 2 },
                  n: { resistere: 5, avanzare: 7, eccedere: 10, passo: 1 },
                  testo: n => `Conquista e difendi ${n} province con almeno 2 uomini ciascuna.`,
                  check: n => `${n} province con soldati ≥ 2 ciascuna` }
            ] },
            { ciclo: 2, epoca: '1100-1199', tema: 'La Terra Santa', voci: [
                // Capitolo tarato a mano sulla partita (regola dell'utente, ciclo II
                // della partita in corso): numeri FISSI, a ogni intensità.
                { id: 'ab2-1', tipo: 'espansione', titolo: 'La lotta ai Crociati', fisso: true,
                  tmpl: 'regioneGuarnigioni', arg: { set: 'HOLY_LAND', soglia: 5 },
                  n: { avanzare: 2 },
                  testo: n => `Conquista e difendi con almeno 5 uomini ${pl(n, 'una provincia', 'province')} fra Aleppo, Libano, Siria e Palestina.`,
                  check: n => `${n} province di Terra Santa con soldati ≥ 5 ciascuna` },
                { id: 'ab2-2', tipo: 'espansione', titolo: 'Le sentinelle d’Oriente', fisso: true,
                  tmpl: 'province', arg: { ids: ['Isfahan', 'Irakajemi', 'Kerman'] },
                  n: { avanzare: 2 },
                  testo: n => `Conquista Isfahan, Irakajemi e Kerman e presidiale con almeno ${n} uomini l’una.`,
                  check: n => `Isfahan, Irakajemi e Kerman con soldati ≥ ${n} ciascuna` },
                // 4 tipi, ma 3 se il Terziario del ciclo I («Rafforzare il Califfato»)
                // non è stato compiuto (regola dell'utente): lo dice lo storico.
                { id: 'ab2-3', tipo: 'economia', titolo: 'Lo splendore del Califfo', fisso: true,
                  tmpl: 'tipiCollegati', arg: {},
                  n: { avanzare: 4 },
                  nDa: ctx => ({ avanzare: ctx.cicloFatto && ctx.cicloFatto(1, 2) === false ? 3 : 4 }),
                  testo: n => `Collega alla Capitale ${n} tipi di risorse diverse.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` }
            ] },
            // Ciclo III — il cuore del califfato: scacciare i crociati dalla Terra
            // Santa, estendere il dominio, e le carovane di Baghdad (la Via della
            // Seta). Obiettivi FISSI (utente).
            { ciclo: 3, epoca: '1200-1299', tema: 'Il cuore della Mesopotamia', voci: [
                { id: 'ab3-1', tipo: 'espansione', titolo: 'La vittoria dell’Islam', fisso: true,
                  tmpl: 'regioneSenzaFede', arg: { set: 'HOLY_LAND', famiglia: 'cristiani' },
                  n: { avanzare: 1 },
                  testo: () => 'Scaccia i cristiani dalla Terra Santa: nessuna provincia cristiana fra Aleppo, Libano, Siria e Palestina.',
                  check: () => 'nessuna provincia cristiana in HOLY_LAND' },
                { id: 'ab3-2', tipo: 'espansione', titolo: 'L’estensione del Califfato', fisso: true,
                  tmpl: 'provCount', arg: {},
                  n: { avanzare: 16 },
                  testo: n => `Estendi il Califfato a ${n} province.`,
                  check: n => `province ≥ ${n}` },
                { id: 'ab3-3', tipo: 'economia', titolo: 'Le carovane di Baghdad', fisso: true,
                  tmpl: 'rottaCommerciale', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Apri una rotta commerciale e mantienila fino a fine ciclo (concludi almeno uno scambio nel ciclo).',
                  check: n => `scambi conclusi nel ciclo ≥ ${n}` }
            ] },
            // Ciclo IV — il Califfato e le Città Sante; i Jalayiridi costruttori a
            // Baghdad, Hormuz emporio del Golfo. Obiettivi FISSI scritti dall’utente (2026-11-22, docs/CICLO4_RICERCA.md).
            { ciclo: 4, epoca: '1300-1399', tema: 'Il Califfato e le Città Sante', voci: [
                { id: 'ab4-1', tipo: 'espansione', titolo: 'Il custode delle Città Sante', fisso: true,
                  tmpl: 'regione', arg: { set: 'ARABIA_INTERA' },
                  n: { avanzare: 6 },
                  testo: () => 'Conquista l’intera penisola arabica: Hail, Hegiaz, Nejd, Yemen, Oman e Abu Dhabi.',
                  check: n => `province della penisola arabica possedute ≥ ${n}` },
                { id: 'ab4-2', tipo: 'crescita', titolo: 'Le mura di Baghdad', fisso: true,
                  tmpl: 'fortezza', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Fortifica il Califfato: costruisci una Fortezza.',
                  check: () => 'possiedi una Fortezza' },
                { id: 'ab4-3', tipo: 'economia', titolo: 'Le carovane di Hormuz', fisso: true,
                  tmpl: 'rottaCommerciale', arg: {},
                  n: { avanzare: 5 },
                  testo: n => `Concludi ${n} scambi commerciali nel ciclo.`,
                  check: n => `scambi conclusi nel ciclo ≥ ${n}` }
            ] },
            // Ciclo V — Tamerlano a Baghdad (1401), Qara Qoyunlu e Aq Qoyunlu.
            // In lotta con la Rus’ (non belligeranza da rompere). Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'La Persia contro la Rus’', voci: [
                { id: 'ab5-1', tipo: 'espansione', titolo: 'Le steppe del Caspio', fisso: true,
                  tmpl: 'province', arg: { ids: ['Khiva', 'Uralsk', 'Astrakhan'] },
                  n: { avanzare: 0 },
                  testo: n => `Ricaccia la Rus’ dal Caspio: conquista Khiva, Uralsk e Astrakhan.`,
                  check: n => `Khiva, Uralsk e Astrakhan possedute` },
                { id: 'ab5-2', tipo: 'crescita', titolo: 'Baghdad risorge', fisso: true,
                  tmpl: 'citta', arg: { at: 'Baghdad' },
                  n: { avanzare: 3 },
                  testo: n => `Dopo Tamerlano: costruisci una Città a Baghdad e difendila con almeno ${n} uomini.`,
                  check: n => `una Città a Baghdad con soldati ≥ ${n}` },
                { id: 'ab5-3', tipo: 'crescita', titolo: 'Le bombarde del Califfo', fisso: true,
                  tmpl: 'cannoni', arg: {},
                  n: { avanzare: 2 },
                  testo: n => `Chiudi il ciclo con ${n} cannoni nel tuo esercito.`,
                  check: n => `cannoni ≥ ${n}` }
            ] },
            // Ciclo VI — i Safavidi (1501, Shah Ismail impone la fede sciita):
            // ricomporre la Persia attorno alla nuova confessione. Il secondario
            // mette da parte la pietra per Isfahan, la Città del capitolo dopo.
            { ciclo: 6, epoca: '1500-1599', tema: 'I Safavidi', voci: [
                { id: 'ab6-1', tipo: 'crescita', titolo: 'La fede sciita',
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'cittaCount', arg: {} },
                      altri: [{ tmpl: 'fede', arg: { set: 'PERSIA' }, soglia: 5 }]
                  },
                  n: { resistere: 1, avanzare: 2, eccedere: 4, passo: 1 },
                  testo: n => `La confessione nuova si radica dove si costruisce: 5 province persiane della tua fede, e ${n} Città a custodirla.`,
                  check: n => `province di PERSIA della tua fede ≥ 5 e Città ≥ ${n}` },
                { id: 'ab6-2', tipo: 'economia', titolo: 'Le pietre per Isfahan',
                  tmpl: 'scorte', arg: { res: 'pietra' },
                  n: { resistere: 3, avanzare: 5, eccedere: 8, passo: 2 },
                  testo: n => `Immagazzina ${n} scorte di pietra.`,
                  check: n => `scorte di pietra ≥ ${n}` },
                { id: 'ab6-3', tipo: 'economia', titolo: 'Le vie del bazar',
                  tmpl: 'tipiCollegati', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Collega alla Capitale almeno ${n} tipi di risorse diverse.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` }
            ] },
            // Ciclo VII — Isfahan, "metà del mondo": la capitale di Shah Abbas.
            { ciclo: 7, epoca: '1600-1699', tema: 'Isfahan', voci: [
                // «Isfahan è metà del mondo» dicevano di Shah Abbas: una Città
                // sola non lo rende: al ciclo VII il califfato ne ha già più
                // d'una, e il capitolo chiede che la capitale nuova sia la
                // perla di una corona di città.
                { id: 'ab7-1', tipo: 'espansione', titolo: 'L’impero si allarga',
                  tmpl: 'provCount', arg: {},
                  n: { resistere: 12, avanzare: 15, eccedere: 18, passo: 1 },
                  testo: n => `Espandi il dominio del califfato: possiedi almeno ${n} province.`,
                  check: n => `province ≥ ${n}` },
                { id: 'ab7-2', tipo: 'crescita', titolo: 'Il regno che si governa',
                  tmpl: 'popolarita', arg: {},
                  n: { resistere: 3, avanzare: 4, eccedere: 5, passo: 1 },
                  testo: n => `Chiudi il ciclo con una Popolarità di livello ${n}.`,
                  check: n => `Popolarità ≥ ${n}` },
                // FOGLIO: «Sbarca in Turchia per combattere i cristiani». Reso come:
                // possiedi una provincia anatolica, raggiunta via mare.
                { id: 'ab7-3', tipo: 'espansione', titolo: 'Sbarco in Anatolia',
                  tmpl: 'regione', arg: { set: 'ANATOLIA', viaSea: true },
                  n: { resistere: 1, avanzare: 1, eccedere: 2, passo: 1 },
                  testo: n => `Sbarca in Anatolia e strappala ai cristiani: possiedi ${n} sue province.`,
                  check: n => `province di ANATOLIA possedute ≥ ${n}` }
            ] },
            // Ciclo VIII — il declino: la dinastia vacilla, le invasioni afghane
            // premono. Qui non si conquista, si tiene.
            { ciclo: 8, epoca: '1700-1799', tema: 'Il declino', voci: [
                { id: 'ab8-1', tipo: 'espansione', titolo: 'La marcia su Costantinopoli',
                  tmpl: 'provincia', arg: { id: 'Hudavendigar' },
                  n: { resistere: 5, avanzare: 8, eccedere: 10, passo: 1 },
                  testo: n => `Conquista Hudavendigar e presidiala con almeno ${n} uomini.`,
                  check: n => `possiedi Hudavendigar con soldati ≥ ${n}` },
                { id: 'ab8-2', tipo: 'espansione', titolo: 'Ogni confine armato',
                  tmpl: 'guarnigioniConfine', arg: {},
                  n: { resistere: 3, avanzare: 5, eccedere: 7, passo: 1 },
                  testo: n => `Rafforza ogni provincia che confina con un regno nemico con almeno ${n} uomini.`,
                  check: n => `ogni provincia confinante con un nemico con soldati ≥ ${n}` },
                { id: 'ab8-3', tipo: 'economia', titolo: 'Il bazar ben fornito',
                  tmpl: 'scorteTutte', arg: {},
                  n: { resistere: 2, avanzare: 3, eccedere: 5, passo: 1 },
                  testo: n => `Conserva almeno ${n} scorte di OGNI tipo di risorsa.`,
                  check: n => `scorte ≥ ${n} per ciascuno dei 5 tipi` }
            ] }
        ],

        // ------------------------------------------------------------------
        //  I REGNI DEL NORD (§Eventi, nati a corona già sorta: Svezia dal
        //  Götaland al turno 24, Danimarca sul Baltico). Non hanno il binario
        //  lungo dei dieci grandi: un solo capitolo a VOCI FISSE, scritto a
        //  mano dall'utente, che si ripete finché il regno vive — niente
        //  calibrazione, niente ratchet (`fisso: true`). È la loro sola
        //  pagina di storia, e non cambia d'intensità di ciclo in ciclo.
        // ------------------------------------------------------------------
        'Regno di Svezia': [
            { ciclo: 3, epoca: '1200-1299', tema: 'La corona del Nord', voci: [
                // sv1 e sv3 riscritti dall'utente il 2026-11-25 (ritocco anche
                // sull'assegnazione viva del ciclo III).
                { id: 'sv1', tipo: 'espansione', titolo: 'Il regno di Svezia', fisso: true,
                  tmpl: 'province', arg: { ids: ['Svealand', 'Gotaland', 'Scania', 'Norrbotten', 'Gavleborg'] },
                  n: { avanzare: 1 },
                  testo: () => 'Conquista tutta la Svezia: Svealand, Götaland, Scania, Norrbotten e Gävleborg.',
                  check: () => 'Svealand, Gotaland, Scania, Norrbotten e Gavleborg possedute' },
                { id: 'sv2', tipo: 'crescita', titolo: 'La corona e i contadini', fisso: true,
                  tmpl: 'politica', arg: { lato: 'popolo' },
                  n: { avanzare: 1 },
                  testo: () => 'Conduci una politica pro-popolo per accrescere la produzione di risorse.',
                  check: () => 'politica del regno orientata al popolo (grado ≥ 1)' },
                { id: 'sv3', tipo: 'crescita', titolo: 'La legge del regno', fisso: true,
                  tmpl: 'sicurezza', arg: {},
                  n: { avanzare: 3 },
                  testo: n => `Porta la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` }
            ] },
            // Ciclo IV — Magnus Eriksson e il trattato di Nöteborg (1323).
            // Obiettivi FISSI scritti dall’utente (2026-11-22, docs/CICLO4_RICERCA.md).
            { ciclo: 4, epoca: '1300-1399', tema: 'Magnus Eriksson e Nöteborg', voci: [
                { id: 'sv4-1', tipo: 'espansione', titolo: 'Il trattato di Nöteborg', fisso: true,
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'regione', arg: { set: 'FINLANDIA' } },
                      altri: [{ tmpl: 'provincia', arg: { id: 'Norrbotten' }, soglia: 1 }]
                  },
                  n: { avanzare: 3 },
                  testo: n => `Conquista il Norrbotten e ${n} province finlandesi fra Oulu, Ostrobotnia, Kuopio, Uusimaa e Carelia occidentale.`,
                  check: n => `Norrbotten posseduta e province di FINLANDIA ≥ ${n}` },
                { id: 'sv4-2', tipo: 'crescita', titolo: 'Il Landslag di Magnus', fisso: true,
                  tmpl: 'sicurezza', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `La legge del regno: porta la Sicurezza al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` },
                { id: 'sv4-3', tipo: 'economia', titolo: 'Il ferro di Bergslagen', fisso: true,
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'rottaCommerciale', arg: {} },
                      altri: [{ tmpl: 'mercato', arg: {}, soglia: 1 }]
                  },
                  n: { avanzare: 2 },
                  testo: n => `Costruisci un Mercato e concludi ${n} scambi commerciali nel ciclo.`,
                  check: n => `un Mercato e scambi nel ciclo ≥ ${n}` }
            ] },
            // Ciclo V — Engelbrekt (1434), Sten Sture, la guerra russo-svedese per Viborg (1495).
            // Alleata della Danimarca: nessun Primario fra le due. Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Engelbrekt e il castello di Viborg', voci: [
                { id: 'sv5-1', tipo: 'espansione', titolo: 'Il castello di Viborg', fisso: true,
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'provincia', arg: { id: 'West_Karelia' } },
                      altri: [{ tmpl: 'provincia', arg: { id: 'Kuopio' }, soglia: 0 }]
                  },
                  n: { avanzare: 4 },
                  testo: n => `Porta la frontiera in Carelia: conquista Kuopio e la Carelia occidentale, questa con almeno ${n} uomini.`,
                  check: n => `Kuopio posseduta, West_Karelia con soldati ≥ ${n}` },
                { id: 'sv5-2', tipo: 'crescita', titolo: 'Il rame di Falun', fisso: true,
                  tmpl: 'cittaCount', arg: {},
                  n: { avanzare: 1 },
                  testo: n => `Costruisci una Città.`,
                  check: n => `Città ≥ ${n}` },
                { id: 'sv5-3', tipo: 'crescita', titolo: 'La libertà dei contadini', fisso: true,
                  tmpl: 'sicurezza', arg: {},
                  n: { avanzare: 5 },
                  testo: n => `Porta la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` }
            ] }
        ],

        'Regno di Danimarca': [
            { ciclo: 3, epoca: '1200-1299', tema: 'L’impero del Baltico', voci: [
                { id: 'da1', tipo: 'espansione', titolo: 'La marca di Holstein', fisso: true,
                  tmpl: 'provincia', arg: { id: 'Schleswig_Holstein' },
                  n: { avanzare: 6 },
                  testo: n => `Conquista lo Schleswig-Holstein e difendilo con almeno ${n} uomini.`,
                  check: n => `possiedi Schleswig-Holstein con soldati ≥ ${n}` },
                { id: 'da2', tipo: 'espansione', titolo: 'La Norvegia alla corona', fisso: true,
                  tmpl: 'regione', arg: { set: 'NORVEGIA' },
                  n: { avanzare: 4 },
                  testo: n => `Possiedi tutte le ${n} province norvegesi, Finnmark compreso.`,
                  check: n => `province norvegesi possedute ≥ ${n}` },
                // Dal 2026-11-25 (utente): il Mercato vale ovunque, non solo a Oslo.
                { id: 'da3', tipo: 'economia', titolo: 'Il mercato del regno', fisso: true,
                  tmpl: 'mercato', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Costruisci un Mercato nel tuo regno.',
                  check: () => 'possiedi un Mercato' }
            ] },
            // Ciclo IV — Valdemar Atterdag (1340-1375): la pace del regno, la flotta di
            // Visby (1361). Obiettivi FISSI scritti dall’utente (2026-11-22, docs/CICLO4_RICERCA.md).
            { ciclo: 4, epoca: '1300-1399', tema: 'Valdemar Atterdag', voci: [
                { id: 'da4-1', tipo: 'espansione', titolo: 'Il richiamo del Danelaw', fisso: true,
                  tmpl: 'regione', arg: { set: 'REGNO_INGLESE' },
                  n: { avanzare: 1 },
                  testo: () => 'Porta le navi danesi oltre il mare: conquista una provincia del Regno d’Inghilterra (Isole britanniche, Frisia, Olanda, Gheldria o Fiandre francesi).',
                  check: n => `province del regno inglese possedute ≥ ${n}` },
                { id: 'da4-2', tipo: 'crescita', titolo: 'La pace di Valdemar', fisso: true,
                  tmpl: 'sicurezza', arg: {},
                  n: { avanzare: 5 },
                  testo: n => `Porta la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` },
                { id: 'da4-3', tipo: 'economia', titolo: 'La flotta per Visby', fisso: true,
                  tmpl: 'scorte', arg: { res: 'legno' },
                  n: { avanzare: 5 },
                  testo: n => `Conserva ${n} scorte di legno.`,
                  check: n => `scorte di legno ≥ ${n}` }
            ] },
            // Ciclo V — Copenaghen capitale (1443) e il pedaggio del Sund (1429).
            // Alleata della Svezia: nessun Primario fra le due. Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Copenaghen e il Sund', voci: [
                { id: 'da5-1', tipo: 'navale', titolo: 'Copenaghen capitale', fisso: true,
                  tmpl: 'provincia', arg: { id: 'Zealand' },
                  n: { avanzare: 0 },
                  testo: n => `Riprendi la Selandia, la terra di Copenaghen: conquistala via mare.`,
                  check: n => `possiedi Zealand` },
                { id: 'da5-2', tipo: 'economia', titolo: 'I pedaggi del Sund', fisso: true,
                  tmpl: 'rottaCommerciale', arg: {},
                  n: { avanzare: 5 },
                  testo: n => `Concludi ${n} scambi commerciali nel ciclo.`,
                  check: n => `scambi nel ciclo ≥ ${n}` },
                { id: 'da5-3', tipo: 'crescita', titolo: 'Il re del Nord', fisso: true,
                  tmpl: 'benessere', arg: {},
                  n: { avanzare: 3 },
                  testo: n => `Porta il Benessere del regno al livello ${n}.`,
                  check: n => `Benessere ≥ ${n}` }
            ] }
        ],

        // ------------------------------------------------------------------
        //  IL SULTANATO SELGIUCHIDE (§Eventi, nato nel 1080). Fino al ciclo III
        //  bot senza binario, con la leva di dottrina al posto degli obiettivi;
        //  dal ciclo IV giocatore umano (2026-12-02): il suo storico I-III è
        //  ricostruito a mano sulla partita viva (14 punti), da qui i capitoli
        //  a voci FISSE come gli altri regni d'evento.
        // ------------------------------------------------------------------
        'Sultanato Selgiuchide': [
            // Ciclo IV — la fine di Rum (1308) e i beylik: Orhan prende Bursa
            // (1326), i Candaridi tengono Kastamonu, i Karamanidi Konya. Tabriz,
            // capitale dell'Ilkhanato, è il gran bazar fra Persia e Mar Nero; la
            // Morte Nera vi arriva nel 1346-47 (Peste di gioco: turni 35-39).
            { ciclo: 4, epoca: '1300-1399', tema: 'I beylik d’Anatolia', voci: [
                // Primario rivisto dall'utente (2026-12-02): l'Anatolia bizantina è
                // fuori portata, si tengono i confini del Caucaso e del Ponto.
                { id: 'se4-1', tipo: 'espansione', titolo: 'Le marche del Sultano', fisso: true,
                  tmpl: 'province', arg: { ids: ['Stavropol', 'Kuban', 'Trabzon', 'Erzurum'] },
                  n: { avanzare: 6 },
                  testo: n => `Tieni i confini: Stavropol, Kuban, Trabzon ed Erzurum, ciascuna con almeno ${n} uomini.`,
                  check: n => `Stavropol, Kuban, Trabzon ed Erzurum possedute, ognuna con soldati ≥ ${n}` },
                { id: 'se4-2', tipo: 'economia', titolo: 'Il bazar di Tabriz', fisso: true,
                  tmpl: 'rottaCommerciale', arg: {},
                  n: { avanzare: 3 },
                  testo: n => `Concludi ${n} scambi commerciali nel ciclo.`,
                  check: n => `scambi nel ciclo ≥ ${n}` },
                { id: 'se4-3', tipo: 'crescita', titolo: 'La Morte Nera a Tabriz', fisso: true,
                  tmpl: 'sanita', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Porta la Sanità della Capitale a ${n} migliorie (lebbrosario o macelleria).`,
                  check: n => `migliorie di Sanità sulla Capitale ≥ ${n}` }
            ] },
            // Ciclo V — in lotta con la Rus’ sul Caucaso e sul Volga (non belligeranza da rompere).
            // Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Le steppe del Volga', voci: [
                { id: 'se5-1', tipo: 'espansione', titolo: 'Verso il Volga', fisso: true,
                  tmpl: 'province', arg: { ids: ['Stavropol', 'Kalmykia'] },
                  n: { avanzare: 0 },
                  testo: n => `Strappa le steppe alla Rus’: conquista Stavropol e Calmucchia.`,
                  check: n => `Stavropol e Kalmykia possedute` },
                { id: 'se5-2', tipo: 'crescita', titolo: 'Le città dei beylik', fisso: true,
                  tmpl: 'cittaCount', arg: {},
                  n: { avanzare: 3 },
                  testo: n => `Fai di ${n} province delle Città.`,
                  check: n => `Città ≥ ${n}` },
                { id: 'se5-3', tipo: 'crescita', titolo: 'La pace armata', fisso: true,
                  tmpl: 'sicurezza', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Porta la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` }
            ] }
        ],

        // ------------------------------------------------------------------
        //  I REGNI D'ASIA (§Eventi, nati al turno 31 con 1500 monete). Come i
        //  regni del Nord: un capitolo a voci FISSE scritto con l'utente
        //  (2026-11-22, docs/CICLO4_RICERCA.md), che si ripete finché il regno
        //  vive.
        // ------------------------------------------------------------------
        'Sultanato di Delhi': [
            { ciclo: 4, epoca: '1300-1399', tema: 'I Khalji e i Tughlaq', voci: [
                { id: 'de4-1', tipo: 'espansione', titolo: 'Le campagne di Alauddin', fisso: true,
                  tmpl: 'regione', arg: { set: 'INDIA_KHALJI' },
                  n: { avanzare: 4 },
                  testo: () => 'Porta la spada del sultano a sud e a ovest: conquista Gujarat, Malwa, Sind e Awadh.',
                  check: n => `province fra Gujarat, Central_India, Sindh e Awadh possedute ≥ ${n}` },
                { id: 'de4-2', tipo: 'crescita', titolo: 'Le città di Firuz Shah', fisso: true,
                  tmpl: 'cittaCount', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Costruisci una Città oltre la Capitale.',
                  check: n => `Città ≥ ${n}` },
                { id: 'de4-3', tipo: 'economia', titolo: 'Il mercato di Alauddin', fisso: true,
                  tmpl: 'mercato', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Costruisci un Mercato.',
                  check: () => 'possiedi un Mercato' },
                // BONUS (regola dell'utente, 2026-12-04): i regni nati nel 1300
                // hanno un quarto obiettivo da 5 punti per recuperare il
                // prestigio dei cicli che non hanno giocato.
                { id: 'de4-b', tipo: 'espansione', titolo: 'L’impero dei Tughlaq', fisso: true, bonus: true, punti: 5,
                  tmpl: 'provCount', arg: {},
                  n: { avanzare: 10 },
                  testo: n => `Raggiungi ${n} province in tutto.`,
                  check: n => `province possedute ≥ ${n}` }
            ] },
            // Ciclo V — dopo Tamerlano (1398): i Sayyid (1414) e i Lodi (1451).
            // Indipendenza di risorse e città (regola dell’utente). Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Sayyid e Lodi', voci: [
                { id: 'de5-1', tipo: 'economia', titolo: 'Un regno che basta a sé', fisso: true,
                  tmpl: 'tipiCollegati', arg: {},
                  n: { avanzare: 5 },
                  testo: n => `Collega alla Capitale ${n} tipi di risorsa.`,
                  check: n => `tipi di risorsa collegati ≥ ${n}` },
                { id: 'de5-2', tipo: 'crescita', titolo: 'La Delhi dei Sayyid', fisso: true,
                  tmpl: 'citta', arg: { at: 'Delhi' },
                  n: { avanzare: 3 },
                  testo: n => `Fai di Delhi una Città e difendila con almeno ${n} uomini.`,
                  check: n => `una Città a Delhi con soldati ≥ ${n}` },
                { id: 'de5-3', tipo: 'economia', titolo: 'I granai del Doab', fisso: true,
                  tmpl: 'scorteTutte', arg: {},
                  n: { avanzare: 2 },
                  testo: n => `Conserva almeno ${n} scorte di ogni tipo di risorsa.`,
                  check: n => `scorte ≥ ${n} per ciascuno dei 5 tipi` }
            ] }
        ],

        'Impero Giapponese': [
            { ciclo: 4, epoca: '1300-1399', tema: 'Le due Corti', voci: [
                { id: 'gi4-1', tipo: 'espansione', titolo: 'L’unione delle due Corti', fisso: true,
                  tmpl: 'regione', arg: { set: 'GIAPPONE_ISOLE' },
                  n: { avanzare: 4 },
                  testo: () => 'Riunisci le isole sotto un solo signore: possiedi Kyushu, Chubu, Kanto e Tohoku.',
                  check: n => `province fra Kyushu, Chubu, Kanto e Tohoku possedute ≥ ${n}` },
                { id: 'gi4-2', tipo: 'crescita', titolo: 'Kamakura ed Edo', fisso: true,
                  tmpl: 'citta', arg: { at: 'Kanto' },
                  n: { avanzare: 1 },
                  testo: () => 'Costruisci una Città nel Kanto, la terra degli shogun.',
                  check: () => 'una Città a Kanto' },
                { id: 'gi4-3', tipo: 'navale', titolo: 'I pirati wakō', fisso: true,
                  tmpl: 'conquisteNavali', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Esegui con successo una conquista navale.',
                  check: n => `conquiste navali nel ciclo ≥ ${n}` },
                { id: 'gi4-b', tipo: 'espansione', titolo: 'Oltre lo stretto di Tsushima', fisso: true, bonus: true, punti: 5,
                  tmpl: 'regione', arg: { set: 'COREA_SUD' },
                  n: { avanzare: 3 },
                  testo: () => 'Sbarca in Corea: conquista Busan, Yangho e Seoul.',
                  check: n => `province fra Busan, Yangho e Seoul possedute ≥ ${n}` }
            ] },
            // Ciclo V — gli Ashikaga e la guerra di Ōnin (1467); conquiste sul continente.
            // Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Le campagne di Corea', voci: [
                { id: 'gi5-1', tipo: 'espansione', titolo: 'Oltre Tsushima', fisso: true,
                  tmpl: 'province', arg: { ids: ['Busan', 'Sariwon', 'Pyongyang'] },
                  n: { avanzare: 0 },
                  testo: n => `Porta la guerra sul continente: conquista Busan, Sariwon e Pyongyang.`,
                  check: n => `Busan, Sariwon e Pyongyang possedute` },
                { id: 'gi5-2', tipo: 'crescita', titolo: 'Kyoto risorge', fisso: true,
                  tmpl: 'citta', arg: { at: 'Kansai' },
                  n: { avanzare: 3 },
                  testo: n => `Dopo Ōnin: costruisci una Città nel Kansai e difendila con almeno ${n} uomini.`,
                  check: n => `una Città a Kansai con soldati ≥ ${n}` },
                { id: 'gi5-3', tipo: 'economia', titolo: 'Il mercato di Sakai', fisso: true,
                  tmpl: 'mercato', arg: {},
                  n: { avanzare: 1 },
                  testo: n => `Costruisci un Mercato.`,
                  check: n => `possiedi un Mercato` }
            ] }
        ],

        // Nato al turno 35 (1350), a metà del ciclo IV: obiettivi semplici, il
        // primo ciclo è di insediamento. Più il bonus dei regni del 1300.
        // Nato al turno 37 (1368), a tre turni dalla fine del ciclo IV:
        // obiettivi facili (regola dell'utente, 2026-12-11), più il bonus dei
        // regni nati tardi.
        'Impero Cinese': [
            { ciclo: 4, epoca: '1300-1399', tema: 'La cacciata dei Yuan', voci: [
                { id: 'ci4-1', tipo: 'espansione', titolo: 'Il mandato del Cielo', fisso: true,
                  tmpl: 'regione', arg: { set: 'CINA_NORD' },
                  n: { avanzare: 2 },
                  testo: () => 'Riunisci la pianura del nord: conquista 2 province fra Henan, Shandong, Xian e Nanjing.',
                  check: n => `province fra Henan, Shandong, Xian e Nanjing possedute ≥ ${n}` },
                { id: 'ci4-2', tipo: 'economia', titolo: 'Il tesoro dei Ming', fisso: true,
                  tmpl: 'oro', arg: {},
                  n: { avanzare: 1000 },
                  testo: n => `Conserva ${n} monete nel tesoro.`,
                  check: n => `monete ≥ ${n}` },
                { id: 'ci4-3', tipo: 'crescita', titolo: 'La pace di Hongwu', fisso: true,
                  tmpl: 'sicurezza', arg: {},
                  n: { avanzare: 3 },
                  testo: n => `Porta la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` },
                { id: 'ci4-b', tipo: 'espansione', titolo: 'L’Impero di Mezzo', fisso: true, bonus: true, punti: 5,
                  tmpl: 'provCount', arg: {},
                  n: { avanzare: 12 },
                  testo: n => `Raggiungi ${n} province in tutto.`,
                  check: n => `province possedute ≥ ${n}` }
            ] },
            // Ciclo V — Yongle (1402-24) e le campagne contro i Mongoli; Tumu (1449).
            // Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Yongle contro i Mongoli', voci: [
                { id: 'ci5-1', tipo: 'espansione', titolo: 'La Grande Muraglia', fisso: true,
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'provincia', arg: { id: 'Ningxia' } },
                      altri: [{ tmpl: 'provincia', arg: { id: 'Alxa' }, soglia: 0 }]
                  },
                  n: { avanzare: 4 },
                  testo: n => `Ricaccia i Mongoli oltre la Muraglia: conquista Ningxia e Alxa, Ningxia con almeno ${n} uomini.`,
                  check: n => `Alxa posseduta, Ningxia con soldati ≥ ${n}` },
                { id: 'ci5-2', tipo: 'espansione', titolo: 'Yongle riunisce la Cina', fisso: true,
                  tmpl: 'regione', arg: { set: 'CINA_CENTRO' },
                  n: { avanzare: 4 },
                  testo: n => `Conquista ${n} province fra Shandong, Jiangsu, Suzhou, Zhejiang e Hubei.`,
                  check: n => `province di CINA_CENTRO possedute ≥ ${n}` },
                { id: 'ci5-3', tipo: 'economia', titolo: 'Il Gran Canale', fisso: true,
                  tmpl: 'mercato', arg: {},
                  n: { avanzare: 1 },
                  testo: n => `Costruisci un Mercato.`,
                  check: n => `possiedi un Mercato` }
            ] }
        ],

        'Regno di Ayutthaya': [
            { ciclo: 4, epoca: '1300-1399', tema: 'U Thong e la nascita del Siam', voci: [
                { id: 'ay4-1', tipo: 'espansione', titolo: 'La discesa dagli altipiani', fisso: true,
                  tmpl: 'province', arg: { ids: ['Pegu', 'Chiang_Mai', 'Laos'] },
                  n: { avanzare: 3 },
                  testo: n => `Scendi verso il Siam: conquista Pegu, Chiang Mai e Laos e difendile con almeno ${n} uomini ciascuna.`,
                  check: n => `Pegu, Chiang_Mai e Laos possedute, ognuna con soldati ≥ ${n}` },
                { id: 'ay4-2', tipo: 'crescita', titolo: 'La corte di U Thong', fisso: true,
                  tmpl: 'sicurezza', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Porta la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` },
                { id: 'ay4-3', tipo: 'economia', titolo: 'Il mercato del riso', fisso: true,
                  tmpl: 'mercato', arg: {},
                  n: { avanzare: 1 },
                  testo: () => 'Costruisci un Mercato.',
                  check: () => 'possiedi un Mercato' },
                { id: 'ay4-b', tipo: 'espansione', titolo: 'Il regno del Siam', fisso: true, bonus: true, punti: 5,
                  tmpl: 'provCount', arg: {},
                  n: { avanzare: 10 },
                  testo: n => `Raggiungi ${n} province in tutto.`,
                  check: n => `province possedute ≥ ${n}` }
            ] },
            // Ciclo V — Angkor presa (1431), il Sakdi Na di Borommatrailokanat (1448).
            // Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Borommatrailokanat', voci: [
                { id: 'ay5-1', tipo: 'espansione', titolo: 'Angkor, 1431', fisso: true,
                  tmpl: 'province', arg: { ids: ['Cambodia', 'Mekong', 'Nakhon_Ratchasima'] },
                  n: { avanzare: 0 },
                  testo: n => `Scendi sui Khmer: conquista Cambogia, Mekong e Nakhon Ratchasima.`,
                  check: n => `Cambodia, Mekong e Nakhon_Ratchasima possedute` },
                { id: 'ay5-2', tipo: 'espansione', titolo: 'Il Siam dei mandala', fisso: true,
                  tmpl: 'provCount', arg: {},
                  n: { avanzare: 14 },
                  testo: n => `Raggiungi ${n} province in tutto.`,
                  check: n => `province possedute ≥ ${n}` },
                { id: 'ay5-3', tipo: 'economia', titolo: 'Il mercato del riso', fisso: true,
                  tmpl: 'mercato', arg: {},
                  n: { avanzare: 1 },
                  testo: n => `Costruisci un Mercato.`,
                  check: n => `possiedi un Mercato` }
            ] }
        ],

        'Regno di Portogallo': [
            // Ciclo V — Ceuta (1415), Enrico il Navigatore, Elmina (1482), Dias (1488).
            // Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Enrico il Navigatore', voci: [
                { id: 'pt5-1', tipo: 'espansione', titolo: 'La Costa dell’Oro', fisso: true,
                  tmpl: 'province', arg: { ids: ['Windward_Coast', 'Ivory_Coast', 'Ghana'] },
                  n: { avanzare: 0 },
                  testo: n => `Scendi lungo l’Africa: conquista Windward Coast, Costa d’Avorio e Ghana.`,
                  check: n => `Windward_Coast, Ivory_Coast e Ghana possedute` },
                { id: 'pt5-2', tipo: 'navale', titolo: 'La caravella di Dias', fisso: true,
                  tmpl: 'naviTipo', arg: { tipo: 'vascello' },
                  n: { avanzare: 1 },
                  testo: n => `Vara un Veliero per l’oceano.`,
                  check: n => `Velieri posseduti ≥ ${n}` },
                { id: 'pt5-3', tipo: 'economia', titolo: 'Le spezie di Lisbona', fisso: true,
                  tmpl: 'rottaCommerciale', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Concludi ${n} scambi commerciali nel ciclo.`,
                  check: n => `scambi nel ciclo ≥ ${n}` }
            ] }
        ],

        'Impero del Mali': [
            // Ciclo V — Sunni Ali prende Timbuktu (1468): qui il Mali la riprende ai Mori.
            // Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Sunni Ali e Timbuktu', voci: [
                { id: 'ml5-1', tipo: 'espansione', titolo: 'Il Niger e Timbuktu', fisso: true,
                  tmpl: 'tutti', arg: {
                      capo: { tmpl: 'provincia', arg: { id: 'Timbuktu' } },
                      altri: [{ tmpl: 'provincia', arg: { id: 'Niger' }, soglia: 0 }]
                  },
                  n: { avanzare: 4 },
                  testo: n => `Riprendi la via del Niger: conquista Timbuktu e il Niger, Timbuktu con almeno ${n} uomini.`,
                  check: n => `Niger posseduta, Timbuktu con soldati ≥ ${n}` },
                { id: 'ml5-2', tipo: 'crescita', titolo: 'Le moschee di Djenné', fisso: true,
                  tmpl: 'cittaCount', arg: {},
                  n: { avanzare: 1 },
                  testo: n => `Costruisci una Città.`,
                  check: n => `Città ≥ ${n}` },
                { id: 'ml5-3', tipo: 'crescita', titolo: 'I Mansa', fisso: true,
                  tmpl: 'sicurezza', arg: {},
                  n: { avanzare: 4 },
                  testo: n => `Porta la Sicurezza del regno al livello ${n}.`,
                  check: n => `Sicurezza ≥ ${n}` }
            ] }
        ],

        'Mongoli': [
            // Ciclo V — gli Oirati di Esen Taishi e Tumu (1449). Primario difensivo: bot Chiuso.
            // Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Esen Taishi e Tumu', voci: [
                { id: 'mo5-1', tipo: 'espansione', titolo: 'Le marche di Alxa', fisso: true,
                  tmpl: 'province', arg: { ids: ['Ningxia', 'Gansu', 'Alxa', 'Uliastai'] },
                  n: { avanzare: 5 },
                  testo: n => `Tieni il confine coi Ming: Ningxia, Gansu, Alxa e Uliastai con almeno ${n} uomini ciascuna.`,
                  check: n => `Ningxia, Gansu, Alxa e Uliastai possedute, ognuna con soldati ≥ ${n}` },
                { id: 'mo5-2', tipo: 'economia', titolo: 'Karakorum, via della seta', fisso: true,
                  tmpl: 'mercato', arg: {},
                  n: { avanzare: 1 },
                  testo: n => `Costruisci un Mercato.`,
                  check: n => `possiedi un Mercato` },
                { id: 'mo5-3', tipo: 'crescita', titolo: 'Il popolo delle steppe', fisso: true,
                  tmpl: 'benessere', arg: {},
                  n: { avanzare: 3 },
                  testo: n => `Porta il Benessere del regno al livello ${n}.`,
                  check: n => `Benessere ≥ ${n}` }
            ] }
        ],

        // Nato al turno 39 (commit d1910c9), a un turno dalla fine del ciclo IV:
        // primo capitolo al ciclo V, obiettivi facili più il bonus dei regni
        // nati tardi (come Cina e Ayutthaya).
        'Impero d\'Etiopia': [
            // Ciclo V — Zara Yaqob (1434-68), la vittoria di Gomit su Adal (1445),
            // Debre Berhan capitale (1456). Voci FISSE (docs/CICLO5_RICERCA.md, rev. utente 2026-12-13).
            { ciclo: 5, epoca: '1400-1499', tema: 'Zara Yaqob e Adal', voci: [
                { id: 'et5-1', tipo: 'espansione', titolo: 'Gomit, 1445', fisso: true,
                  tmpl: 'province', arg: { ids: ['Eritrea', 'Somaliland'] },
                  n: { avanzare: 3 },
                  testo: n => `Respingi Adal dal Corno d’Africa: conquista Eritrea e Somaliland e difendile con almeno ${n} uomini ciascuna.`,
                  check: n => `Eritrea e Somaliland possedute, ognuna con soldati ≥ ${n}` },
                { id: 'et5-2', tipo: 'crescita', titolo: 'Debre Berhan', fisso: true,
                  tmpl: 'cittaCount', arg: {},
                  n: { avanzare: 1 },
                  testo: n => `La città della luce di Zara Yaqob: costruisci una Città.`,
                  check: n => `Città ≥ ${n}` },
                { id: 'et5-3', tipo: 'economia', titolo: 'Il mercato di Massaua', fisso: true,
                  tmpl: 'mercato', arg: {},
                  n: { avanzare: 1 },
                  testo: n => `Costruisci un Mercato.`,
                  check: n => `possiedi un Mercato` },
                { id: 'et5-b', tipo: 'espansione', titolo: 'Il regno del Prete Gianni', fisso: true, bonus: true, punti: 5,
                  tmpl: 'provCount', arg: {},
                  n: { avanzare: 10 },
                  testo: n => `Raggiungi ${n} province in tutto.`,
                  check: n => `province possedute ≥ ${n}` }
            ] }
        ]
    };

    // ------------------------------------------------------------------------
    //  Il motore: dal binario all'assegnazione, dall'assegnazione alla spunta.
    // ------------------------------------------------------------------------

    // I tre gradini di un capitolo. Somma 10: è il tetto del ciclo (§10).
    const TIERS = [
        { tier: 'Primario', punti: 5 },
        { tier: 'Secondario', punti: 3 },
        { tier: 'Terziario', punti: 2 }
    ];
    const INTENSITA = ['resistere', 'avanzare', 'eccedere'];

    // Il FRENO: il capitolo non può superare il ciclo di più di uno (regola
    // dell'utente: un regno può correre, ma gli obiettivi restano plausibili e
    // storicamente attendibili — non ci si può ritrovare a chiedere i confini
    // sul Reno di Richelieu due secoli prima che la Francia normanna abbia
    // ancora finito i Cent'Anni). Era 2: bastava una manciata di cicli forti
    // perché un regno saltasse due capitoli avanti, cioè due secoli di storia
    // scavalcati. Con 1 la deriva massima resta un capitolo, cento anni.
    const FRENO = 1;
    // Sotto queste province il regno è in ginocchio: il capitolo ARRETRA.
    const CROLLO_PROV = 2;
    // Quanto il ritmo del ciclo scorso pesa sul passo, per gradino: al Primario
    // si chiede di fare MEGLIO, al Secondario di ripetersi, al Terziario di non
    // peggiorare.
    const K_TIER = { Primario: 1.2, Secondario: 1.0, Terziario: 0.5 };
    // La BANDA del ritmo è stretta apposta (regola dell'utente: "margine meno alto
    // in positivo e in negativo — non può raddoppiare una richiesta solo perché al
    // turno prima sei andato bene"). Un ciclo brillante amplifica il passo al più
    // di 1,4×, uno disastroso lo riduce al più a 0,75×: l'obiettivo si adatta, ma
    // non impenna. Il tetto vero è nel cap `hi` di `soglia` (eccedere × 1,2), che
    // impedisce alla soglia di sfondare l'ancora più ambiziosa scritta a mano.
    const RITMO_MIN = 0.75, RITMO_MAX = 1.4;
    // I template che si RATCHETTANO per intero: quel che si conquista o si
    // costruisce non si perde spendendolo, quindi la soglia parte da dove sei
    // PIÙ un passo. Gli altri — oro, scorte, Popolarità, Sicurezza — sono
    // livelli da TENERE, non da superare: lì la soglia arriva a dove sei e si
    // ferma, se no un tesoro chiederebbe di non spendere mai e una scorta di
    // non costruire mai. (La banda dell'autore fa comunque da tetto a entrambi.)
    const CRESCITA = new Set(['regione', 'regioneGuarnigione', 'regioneGuarnigioni', 'province', 'provincia',
        'provCount', 'guarnigioni', 'guarnigioniCostiere', 'guarnigioniConfine', 'strade', 'collegate',
        'tipiCollegati', 'mercato', 'mercatoProvincia', 'citta', 'cittaRegione', 'navi', 'naviTipo',
        'naveGuarnigione', 'capitale', 'fortezza', 'fede',
        'cittaCount', 'cittaRegioneCount', 'fortezze',
        'conquisteNavali', 'turniTassaDura', 'turniPopolarita']);
    // Un combinato eredita la natura della sua parte scalabile.
    function cresce(tmpl, arg) {
        if (tmpl === 'tutti') return cresce(arg.capo.tmpl, arg.capo.arg || {});
        return CRESCITA.has(tmpl);
    }

    function cycleOfTurn(turn) { return Math.floor((Math.max(1, turn | 0) - 1) / 10) + 1; }

    // IL TABELLONE DEL PRESTIGIO (regola dell'utente, 2026-11-22): ogni 3 cicli
    // conclusi compare sulla mappa la classifica dei regni per punti di
    // prestigio accumulati, e resta a vista per i primi 3 turni del ciclo nuovo
    // — Ciclo IV (dopo I-III), VII, X… Torna il ciclo del tabellone, 0 se in
    // quel turno non si mostra.
    const TABELLONE_OGNI = 3, TABELLONE_TURNI = 3;
    function leaderboardCycle(turn) {
        if (!turn || turn < 1) return 0;
        const c = cycleOfTurn(turn);
        const nelCiclo = ((turn - 1) % 10) + 1;
        return (c > 1 && (c - 1) % TABELLONE_OGNI === 0 && nelCiclo <= TABELLONE_TURNI) ? c : 0;
    }
    // La classifica: punti accumulati (player.puntiPrestigio), a pari punti per
    // nome; a pari punti stesso posto (1, 1, 3…).
    // Fuori classifica (regola dell'utente, 2026-11-26): i regni d'Asia nati
    // per evento non gareggiano per il prestigio coi regni d'Europa.
    const TABELLONE_ESCLUSI = new Set(['Mongoli', 'Sultanato di Delhi', 'Impero Giapponese', 'Regno di Ayutthaya', 'Impero Cinese']);
    function leaderboard(players) {
        const rows = (players || []).filter(p => !TABELLONE_ESCLUSI.has(p.name))
            .map(p => ({ player: p, punti: p.puntiPrestigio || 0 }))
            .sort((a, b) => b.punti - a.punti || String(a.player.name).localeCompare(String(b.player.name)));
        rows.forEach((r, i) => { r.posto = (i && rows[i - 1].punti === r.punti) ? rows[i - 1].posto : i + 1; });
        return rows;
    }

    // Quanti capitoli ha il binario di un regno (0 = regno senza binario).
    function chapterCount(name) { return (BINARI[name] || []).length; }

    // Il capitolo (1-based) che spetta a un ciclo: l'ultimo il cui `ciclo` non
    // supera quello chiesto. Per i dieci grandi coincide col numero del ciclo
    // (capitolo i = ciclo i). Per i regni nati per evento NO: la Svezia parte
    // dal ciclo III col capitolo 1, e il vecchio `min(ciclo, capitoli)` la
    // spingeva al capitolo del ciclo IV appena ne veniva scritto un secondo,
    // rigenerandole gli obiettivi a metà ciclo (2026-11-25).
    // Il binario ha almeno un capitolo per questo ciclo (o per uno prima)?
    function hasChapterFor(name, cyc) {
        return (BINARI[name] || []).some((cap, i) => (cap.ciclo || i + 1) <= cyc);
    }

    function chapterForCycle(name, cyc) {
        const rail = BINARI[name] || [];
        let idx = 0;
        rail.forEach((cap, i) => { if ((cap.ciclo || i + 1) <= cyc) idx = i + 1; });
        return Math.max(1, idx);
    }

    // La soglia di una voce. Senza `misura` (generatore spento) è l'ancora nuda
    // dell'intensità, cioè il numero scritto a mano sul foglio. Con la misura si
    // CALIBRA, e sono tre vincoli insieme:
    //   · mai sotto l'ancora dell'intensità — è il minimo che l'autore chiede;
    //   · mai già completata alla nascita, per quel che si conquista e si
    //     costruisce (`misura + passo`); un livello da TENERE arriva invece a
    //     dove sei e si ferma;
    //   · sempre dentro la BANDA fra `resistere` e mezza volta `eccedere`, e mai
    //     oltre il TETTO naturale del template — una regione di 13 province non
    //     può chiederne 15, e la Popolarità si ferma a 5. Senza, il ratchet di un
    //     regno che possiede già tutta l'Iberia generava un obiettivo impossibile.
    // Il passo si allunga o si accorcia col RITMO del ciclo scorso e col
    // gradino: al Primario si chiede di fare meglio, al Terziario di reggere.
    // Una voce `fisso: true` non si calibra affatto: la soglia è il numero
    // scritto a mano, a ogni intensità e qualunque cosa il regno abbia già
    // (regola dell'utente, capitolo II tarato a mano sulla partita). Serve ai
    // «difendi» — Aleppo con 8 uomini dopo una crociata che ne sbarca 11 resta
    // 8, non diventa 12.
    function soglia(voce, intensita, misura, opts) {
        const n = voce.n || {};
        const anc = typeof n[intensita] === 'number' ? n[intensita] : (n.avanzare || 0);
        if (voce.fisso) return typeof n.avanzare === 'number' ? n.avanzare : anc;
        if (typeof misura !== 'number' || !isFinite(misura)) return anc;
        opts = opts || {};
        const k = K_TIER[opts.tier] || 1;
        const rit = Math.min(RITMO_MAX, Math.max(RITMO_MIN,
            typeof opts.ritmo === 'number' && isFinite(opts.ritmo) ? opts.ritmo : 1));
        const base = typeof n.passo === 'number' ? n.passo : 1;
        const passo = base ? Math.max(1, Math.round(base * k * rit)) : 0;
        const ratchet = cresce(voce.tmpl, voce.arg || {}) ? misura + passo : misura;
        const lo = typeof n.resistere === 'number' ? n.resistere : anc;
        const t = TEMPLATES[voce.tmpl];
        const tetto = t && t.tetto ? t.tetto(voce.arg || {}) : Infinity;
        const hiAncora = Math.round((typeof n.eccedere === 'number' ? n.eccedere : anc) * 1.2);
        // La banda si ALLUNGA fino al tetto naturale quando il regno ha già
        // corso oltre l'ambizione scritta a mano (regola dell'utente: "se ho
        // già 6 uomini a Home Counties l'obiettivo sarà radunarne 15, non 10 —
        // non sparisce"). Senza questo `Math.min` ributtava il ratchet sotto
        // 1,2×eccedere, cioè SOTTO quel che il regno ha già: un obiettivo che
        // nasce già completo non è un obiettivo alzato, è un premio a caso.
        // Il limite resta il tetto vero del template (una regione di 13
        // province non può chiederne 15): oltre quello serve un traboccamento
        // in una regione nuova (`arg.oltre`, vedi `generate`/`withOverflow`),
        // non un numero più grande sulla stessa.
        const hi = Math.min(tetto, Math.max(lo, hiAncora, ratchet));
        return Math.min(Math.max(anc, ratchet, lo), hi);
    }

    // Il RITMO del ciclo appena chiuso: quanto il regno è cresciuto, in una
    // cifra sola, dentro la banda stretta [RITMO_MIN, RITMO_MAX] = 0,75 fermo/in
    // ritirata · 1 normale · 1,4 corsa. Si legge dalle province perché sono la
    // misura che ogni regno ha (un tesoro può essere zero per scelta, le province no).
    function ritmoDa(profilo, precedente) {
        if (!profilo || !precedente || !precedente.province) return 1;
        const cresc = (profilo.province - precedente.province) / precedente.province;
        if (cresc <= 0) return RITMO_MIN;
        return Math.min(RITMO_MAX, 1 + cresc);
    }

    // IL PUNTATORE. Dato com'è andato il ciclo, dove si trova ora il regno nella
    // sua storia e con che respiro affronta il pezzo successivo.
    // SI AVANZA IN OGNI CASO (regola dell'utente): la storia di un regno scorre
    // di UN capitolo per ciclo, che il precedente sia stato compiuto o no. Un
    // capitolo non si RIFÀ mai e non si ARRETRA mai — prima un regno che non
    // completava il Primario restava inchiodato allo stesso capitolo per l'intera
    // partita (la Francia bloccata su fr1, che chiede una costa mediterranea che
    // può non possedere). Quel che cambia col merito è solo l'INTENSITÀ con cui si
    // affronta il pezzo successivo: chi ha fatto bene lo prende al respiro pieno,
    // chi le ha prese lo prende a intensità minore — ma lo prende. Il numero del
    // ciclo entra solo come freno (il capitolo non supera `ciclo + FRENO`).
    // L'intensità è una SCALA a tre gradini e si sale o si scende di uno per
    // volta: un gradino per volta consolida invece di far oscillare.
    function giu(i) { return INTENSITA[Math.max(0, INTENSITA.indexOf(i) - 1)] || 'resistere'; }

    // o = { primarioFatto, fatti, intensita, province, provincePrec,
    //       capitalePersa, capitolo, ciclo, capitoli }
    function passo(o) {
        o = o || {};
        const capitoli = Math.max(1, o.capitoli | 0 || 1);
        const cap = Math.max(1, o.capitolo | 0 || 1);
        const ciclo = Math.max(1, o.ciclo | 0 || 1);
        const ora = INTENSITA.indexOf(o.intensita) >= 0 ? o.intensita : 'avanzare';
        // Il capitolo AVANZA sempre di uno, entro il freno e la fine del binario.
        const avanti = (intensita, motivo) => ({
            capitolo: Math.min(cap + 1, Math.min(capitoli, ciclo + FRENO)),
            intensita: intensita, motivo: motivo
        });
        // Crollo: il regno è in ginocchio. Si avanza comunque, ma al respiro minimo.
        if (o.province <= CROLLO_PROV || o.capitalePersa) return avanti('resistere', 'crollo');
        // Capitolo COMPIUTO: col trittico in tasca il pezzo dopo si affronta al massimo.
        if (o.primarioFatto) return avanti(o.fatti >= 3 ? 'eccedere' : 'avanzare',
            o.fatti >= 3 ? 'trionfo' : 'compiuto');
        const perse = typeof o.provincePrec === 'number' && o.province < o.provincePrec;
        // Due obiettivi su tre e il regno non arretra: si sale di un gradino.
        if (o.fatti >= 2 && !perse) return avanti(ora === 'resistere' ? 'avanzare' : ora, 'quasi');
        // Un obiettivo solo: stessa intensità sul capitolo nuovo.
        if (o.fatti >= 1 && !perse) return avanti(ora, 'parziale');
        // Niente fatto, o province perdute: si avanza, ma un gradino più in basso.
        return avanti(giu(ora), perse ? 'arretrato' : 'fermo');
    }

    // Un capitolo di norma elenca le sue tre voci come un array fisso. Il
    // modulo supporta anche una `voci` che è una FUNZIONE `(ctx) => [...]`, per
    // un capitolo il cui pezzo di storia dipende da com'è andato quello PRIMA:
    // la si chiama con lo stato di ADESSO (lo stesso ctx con cui si calibra la
    // soglia), così la scelta si congela alla generazione come ogni altra
    // soglia. Oggi NESSUN binario la usa — i due condizionali bizantini (se
    // teneva la Palestina/l'Italia spingeva oltre) sono caduti con la storia
    // riscritta: Bisanzio non va più in Terra Santa. La capacità resta.
    function voicesOf(cap, ctx) {
        if (typeof cap.voci === 'function') {
            try { return cap.voci(ctx) || []; } catch (e) { return []; }
        }
        return cap.voci;
    }

    // IL TRABOCCAMENTO (regola dell'utente: un capitolo non si salta MAI — se
    // il regno ha già conquistato l'INTERA regione che una voce `regione`
    // chiede, PRIMA ancora che il capitolo cominci, quella voce non può
    // limitarsi a certificare un fatto vecchio: deve traboccare in una regione
    // storicamente successiva, con un obiettivo vero da fare ADESSO). Solo
    // l'autore del binario decide dove si può traboccare: la voce dichiara
    // `arg.oltre` (il nome del SET successivo), `nOltre` (le SUE ancore, non
    // quelle del capitolo vecchio) e `testoOltre`/`checkOltre` (e
    // opzionalmente `titoloOltre`) — senza tutti e quattro non scatta niente.
    //
    // `nOltre` è il punto della PONDERAZIONE (regola dell'utente: "non puoi
    // passare da 'conquista altre 2-3 province in Spagna' a un obiettivo
    // quasi impossibile come prendere TUTTO il Nordafrica" — e non puoi
    // chiedere alla Germania 8 province italiane solo perché ha già la sua
    // massima estensione storica). Riusare l'`n` del capitolo vecchio
    // sballava la scala due volte: la sua `eccedere` era tarata su una
    // regione magari grande il doppio o il triplo, e finiva SEMPRE clampata
    // al tetto della regione nuova — cioè chiedeva l'intera regione nuova in
    // un colpo solo, non un passo avanti. `nOltre` invece è scritto a mano
    // dall'autore sulla scala GIUSTA: un'ambizione modesta, storicamente
    // credibile per quel punto della storia — spesso la stessa cifra che un
    // capitolo successivo del binario chiede DAVVERO per quella regione,
    // abbassata di un gradino perché arriva in anticipo.
    function withOverflow(v, ctx) {
        const a = v.arg || {};
        if (v.tmpl !== 'regione' || !a.oltre || !ctx || !v.nOltre || !v.testoOltre || !v.checkOltre) return v;
        const base = SETS[a.set];
        if (!base || !base.size) return v;
        const fatte = ctx.ownedIds().filter(id => base.has(id)).length;
        if (fatte < base.size) return v;
        return Object.assign({}, v, {
            titolo: v.titoloOltre || v.titolo,
            testo: v.testoOltre,
            check: v.checkOltre,
            n: v.nOltre,
            arg: Object.assign({}, a, { set: a.oltre, oltre: null })
        });
    }

    // Il capitolo di un regno, per indice (1-based). Un indice oltre la fine del
    // binario ricade sull'ultimo scritto, così un regno non resta senza
    // obiettivi mentre i capitoli tardi non sono ancora stati scritti.
    function chapter(name, idx) {
        const rail = BINARI[name];
        if (!rail || !rail.length) return null;
        return rail[Math.min(Math.max(1, idx | 0 || 1), rail.length) - 1];
    }

    // Genera l'ASSEGNAZIONE di un ciclo: la forma serializzabile che finisce nel
    // record del giocatore. `opts`: { ciclo, capitolo, intensita, turno, calibra }.
    // `calibra` accende il generatore (soglie sulla misura attuale); spento, le
    // soglie sono le ancore, cioè il catalogo scritto a mano.
    function generate(name, ctx, opts) {
        opts = opts || {};
        // SINGLE PLAYER: gli obiettivi vengono dai mazzi (js/objectives-solo.js),
        // non dal binario della partita online. Un regno senza mazzo ricade qui.
        if (opts.solo && root.ObiettiviSolo && root.ObiettiviSolo.has(name)) {
            const sa = root.ObiettiviSolo.generate(name, ctx, opts);
            if (sa) return sa;
        }
        // Un regno il cui binario comincia DOPO questo ciclo (Portogallo, Mali,
        // Mongoli: primo capitolo al ciclo V) non ha obiettivi prima: senza la
        // guardia `chapter()` ripiegava sul capitolo V già nei turni del IV, e
        // la ricostruzione dei cicli vecchi gli avrebbe regalato prestigio.
        if (opts.ciclo && !hasChapterFor(name, opts.ciclo)) return null;
        const cap = chapter(name, opts.capitolo || opts.ciclo || 1);
        if (!cap) return null;
        const intensita = INTENSITA.indexOf(opts.intensita) >= 0 ? opts.intensita : 'avanzare';
        // `nDa(ctx)` (facoltativa): le ancore di una voce che dipendono da com'è
        // andato il ciclo PRIMA (Abbasidi C2: 4 tipi, 3 se il Terziario del ciclo
        // I è mancato). Si risolve qui, con lo stesso ctx della calibrazione.
        const voci = voicesOf(cap, ctx).map(v => withOverflow(v, ctx)).map(v => {
            if (typeof v.nDa !== 'function' || !ctx) return v;
            try { return Object.assign({}, v, { n: v.nDa(ctx) || v.n }); } catch (e) { return v; }
        });
        const items = voci.map((v, i) => {
            const t = TEMPLATES[v.tmpl];
            // Il BONUS (regola dell'utente, 2026-12-04): una quarta voce fuori
            // dai tre gradini, coi suoi punti, per i regni nati tardi.
            const tr = v.bonus ? { tier: 'Bonus', punti: v.punti || 5 } : TIERS[i];
            let mis = null;
            if (opts.calibra && t && ctx) {
                try { mis = (t.misuraCal || t.misura)(ctx, v.arg || {}); } catch (e) { mis = null; }
            }
            const n = soglia(v, intensita, mis, { tier: tr.tier, ritmo: opts.ritmo });
            return {
                id: v.id, tier: tr.tier, punti: tr.punti, tipo: v.tipo,
                tmpl: v.tmpl, arg: v.arg || {}, soglia: n,
                titolo: v.titolo, descrizione: v.testo(n), check: v.check(n),
                base: typeof mis === 'number' && isFinite(mis) ? mis : null
            };
        });
        return {
            ciclo: Math.max(1, opts.ciclo | 0 || 1),
            capitolo: (BINARI[name] || []).indexOf(cap) + 1,
            intensita: intensita, epoca: cap.epoca, tema: cap.tema,
            generatoAl: opts.turno | 0 || 0, items: items
        };
    }

    // Valuta un'assegnazione contro lo stato. Accetta anche la vecchia firma
    // `evaluate(nomeRegno, ctx, ciclo)`: in quel caso l'assegnazione si genera
    // al volo dal binario (è la strada di chi non ne ha ancora una salvata).
    // Torna null se il regno non ha un binario (partita fuori dai 10 regni).
    function evaluate(assegnazione, ctx, cycle) {
        let a = assegnazione;
        if (typeof a === 'string') a = generate(a, ctx, { ciclo: cycle || 1 });
        if (!a || !a.items) return null;
        let punti = 0, puntiMax = 0;
        const items = a.items.map(it => {
            const t = TEMPLATES[it.tmpl];
            let mis = -1;
            try { if (t) mis = t.misura(ctx, it.arg || {}); } catch (e) { mis = -1; }
            const ok = mis >= it.soglia;
            puntiMax += it.punti;
            if (ok) punti += it.punti;
            return {
                id: it.id, tier: it.tier, punti: it.punti, tipo: it.tipo,
                titolo: it.titolo, descrizione: it.descrizione, check: it.check,
                soglia: it.soglia, base: it.base, misura: mis, completato: ok,
                hint: t && t.hint ? t.hint(it.arg || {}, it.soglia) : null
            };
        });
        return {
            ciclo: a.ciclo, capitolo: a.capitolo, intensita: a.intensita,
            epoca: a.epoca, tema: a.tema,
            items: items, punti: punti, puntiMax: puntiMax
        };
    }

    // ------------------------------------------------------------------------
    //  LA LEVA (regola dell'utente): un obiettivo compiuto non paga solo in
    //  prestigio — una promessa lontana che si accumula in player.puntiPrestigio
    //  senza soglie né conversioni — ma in UOMINI, subito. Chi porta a casa un
    //  obiettivo riceve tanti soldati quanti erano i suoi punti (5 · 3 · 2, cioè
    //  al massimo 10 per ciclo) da schierare dal PRIMO TURNO del ciclo successivo.
    //  È di proposito un handicap, come il punteggio: dieci uomini sono mezzo
    //  ciclo di reclutamento per un regno da sei province e un'inezia per chi ne
    //  ha trenta. Qui sta solo il CONTO (modulo puro); a versare gli uomini è
    //  GameActions.closeCycle, l'unico punto che chiude un ciclo.
    const LEVA_PER_PUNTO = 1;
    function leva(snap) {
        if (!snap || typeof snap.punti !== 'number') return 0;
        return Math.max(0, Math.round(snap.punti * LEVA_PER_PUNTO));
    }

    const api = {
        BINARI, TEMPLATES, SETS, TIERS, INTENSITA, FRENO, CROLLO_PROV, K_TIER,
        LEVA_PER_PUNTO, leva,
        cycleOfTurn, leaderboardCycle, leaderboard, TABELLONE_OGNI, TABELLONE_TURNI,
        chapter, chapterCount, chapterForCycle, hasChapterFor, soglia, ritmoDa, passo, withOverflow,
        generate, evaluate
    };

    root.Objectives = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;

})(typeof window !== 'undefined' ? window : globalThis);
