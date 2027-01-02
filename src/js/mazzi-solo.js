// ============================================================
// I MAZZI DEL SINGLE PLAYER — gli altri 12 regni (la Spagna sta in
// objectives-solo.js, come esempio commentato). Trascritti da
// docs/regole/MAZZO_*.md. Si carica DOPO objectives-solo.js.
//
// Mattoni (ObiettiviSolo.B): possiedi(ids, n uomini) · una(id, n) · alcune(ids, n)
// · regione(set, n) · regioneArmata(set, n, soglia) · raduna(set, n) · fede(fede,
// n, set|[ids]) · senzaFede(set, fede) · confine(n) · coste(n, soglia) ·
// guarnigioni(n, soglia) · sbarchi(n) · tutti(...). Extra: `quando` (si estrae
// solo se), `obbligatoria` (vince l'estrazione), `prep` ('veliero' | 'flotta' |
// 'fortezza': il ciclo prima la prepara), `bersagli` (regno da cui strappare).
// ============================================================

(function (root) {
    'use strict';
    const OS = root.ObiettiviSolo;
    if (!OS) return;
    const B = OS.B, SE = OS.SE;

    Object.assign(OS.NOMI, {
        Inner_Morocco: 'Marocco interno', Constantine: 'Costantina', Tunisia: 'Tunisia', Oran: 'Orano',
        Al_Rif: 'Al-Rif', Fez: 'Fez', Marrakech: 'Marrakech', Eastern_Mali: 'Mali orientale',
        Western_Mali: 'Mali occidentale', Timbuktu: 'Timbuctù', Niger: 'Niger',
        Home_Counties: 'Home Counties', East_Anglia: 'East Anglia', Midlands: 'Midlands', Wales: 'Galles',
        West_Country: 'West Country', Yorkshire: 'Yorkshire', Lancashire: 'Lancashire', Lowlands: 'Lowlands',
        Highlands: 'Highlands', Guyenne: 'Guienna', Poitou: 'Poitou', Picardy: 'Piccardia', Normandy: 'Normandia',
        Flanders: 'Fiandre', French_Low_Countries: 'Paesi Bassi francesi', Provence: 'Provenza', Rhone: 'Rodano',
        Burgundy: 'Borgogna', Franche_Comte: 'Franca Contea', Lorraine: 'Lorena', Alsace_Lorraine: 'Alsazia-Lorena',
        Champagne: 'Champagne', Rhineland: 'Renania', Corsica: 'Corsica', Aleppo: 'Aleppo',
        Bavaria: 'Baviera', Tyrol: 'Tirolo', Austria: 'Austria', Bohemia: 'Boemia', Silesia: 'Slesia',
        Moravia: 'Moravia', Schleswig_Holstein: 'Holstein', Mecklenburg: 'Meclemburgo', Pomerania: 'Pomerania',
        West_Prussia: 'Prussia occidentale', East_Prussia: 'Prussia orientale', East_Switzerland: 'Svizzera orientale',
        Jutland: 'Jutland', Holland: 'Olanda', Wallonia: 'Vallonia', Lombardy: 'Lombardia', Piedmont: 'Piemonte',
        Northern_Serbia: 'Serbia settentrionale', Bosnia: 'Bosnia', West_Galicia: 'Galizia occidentale',
        East_Galicia: 'Galizia orientale', Styria: 'Stiria', Volhynia: 'Volinia', Brest: 'Brest', Kiev: 'Kiev',
        Posen: 'Posnania', Lesser_Poland: 'Piccola Polonia', Vilnius: 'Vilnius', Courland: 'Curlandia', Riga: 'Riga',
        Smolensk: 'Smolensk', Pskov: 'Pskov', Moldavia: 'Moldavia', Bessarabia: 'Bessarabia', Chernihiv: 'Černihiv',
        Novgorod: 'Novgorod', Kazan: 'Kazan', Ingria: 'Ingria', East_Karelia: 'Carelia orientale', Tartu: 'Tartu',
        Kharkov: "Char'kov", Cherson: 'Cherson', Taurida: 'Tauride', Nizhny_Novgorod: 'Nižnij Novgorod',
        Kuban: "Kuban'", Tver: 'Tver', Arkhangelsk: 'Arcangelo', Astrakhan: "Astrachan'", Uralsk: "Ural'sk",
        Perm: "Perm'", Surgut: 'Surgut', Chelyabinsk: 'Čeljabinsk', Moscow: 'Mosca', Crimea: 'Crimea',
        West_Slovakia: 'Slovacchia occidentale', East_Slovakia: 'Slovacchia orientale', Bekes: 'Békés', Banat: 'Banato',
        Croatia: 'Croazia', Slavonia: 'Slavonia', Northern_Transylvania: 'Transilvania', Wallachia: 'Valacchia',
        Central_Hungary: 'Ungheria centrale', Transdanubia: 'Transdanubio', Delvidek: 'Délvidék',
        Montenegro: 'Montenegro', Dalmatia: 'Dalmazia', Istria: 'Istria', Bulgaria: 'Bulgaria',
        Macedonia: 'Macedonia', Skopia: 'Skopje', Albania: 'Albania', Thessalia: 'Tessaglia', Attica: 'Attica',
        Peloponnese: 'Peloponneso', Crete: 'Creta', Cyprus: 'Cipro', Northern_Thrace: 'Tracia settentrionale',
        Eastern_Thrace: 'Tracia orientale', Western_Thrace: 'Tracia occidentale', Hudavendigar: 'Hudavendigar',
        Aydin: 'Aydın', Konya: 'Konya', Kastamonu: 'Kastamonu', Ankara: 'Ankara', Trabzon: 'Trebisonda',
        Adana: 'Adana', Erzurum: 'Erzurum', Diyarbakir: 'Diyarbakır', Armenia: 'Armenia', Georgia: 'Georgia',
        Azerbaijan: 'Azerbaigian', Mosul: 'Mosul', Baghdad: 'Baghdad', Syria: 'Siria', Lebanon: 'Libano',
        Transjordan: 'Transgiordania', Hedjaz: 'Hegiaz', Nejd: 'Negd', Hail: "Ha'il", Isfahan: 'Isfahan',
        Fars: 'Fars', Irakajemi: 'Iraq persiano', Laristan: 'Laristan', Kerman: 'Kerman', Tabriz: 'Tabriz',
        Urmia: 'Urmia', Sinai: 'Sinai', Lower_Egypt: 'Basso Egitto', Oman: 'Oman', Abu_Dhabi: 'Abu Dhabi',
        Dagestan: 'Daghestan', Stavropol: "Stavropol'", Galicia: 'Galizia', Mauritania: 'Mauritania',
        Senegal: 'Senegal', Gambia: 'Gambia', Guinea: 'Guinea', North_Angola: 'Angola settentrionale',
        South_Angola: 'Angola meridionale', Mocambique: 'Mozambico', Zanzibar: 'Zanzibar', Minas_Gerais: 'Minas Gerais',
        Goias: 'Goiás', Uruguay: 'Uruguay', Rio_Grande_Do_Sul: 'Rio Grande do Sul',
        Aquitaine: 'Aquitania', Palestine: 'Palestina'
    });

    const ISLAM = { famiglia: 'musulmani' };
    const CRISTIANI = { famiglia: 'cristiani' };
    const PAGANI = { famiglia: 'pagani' };
    const SCIITI = { confessione: 'sciiti' };
    const CATTOLICI = { confessione: 'cattolici' };
    const PROTESTANTI = { confessione: 'protestanti' };
    const MONGOLI = SE.confinaCon('Mongoli');

    Object.assign(OS.MAZZI, {

        // -------------------------------------------------- EMIRATO DEI MORI
        'Emirato dei Mori': {
            1: { tema: 'Le vele degli Almoravidi',
                primari: [
                    B.possiedi('Sagrajas', ['Andalusia', 'Granada'], 0),
                    B.possiedi('Marrakech', ['Inner_Morocco', 'Fez', 'Marrakech'], 4),
                    B.fede('La guerra al Ghana', { famiglia: 'animisti' }, 2, 'SAHEL', 'nel Sahel'),
                    B.coste('Mahdia', 3, 4)
                ],
                secondari: [B.tipi('Le carovane del Sahara', 3), B.sicurezza('La guardia di Kairouan', 3), B.guarnigioni('I ribat', 4, 4)],
                terziari: [B.mercato('Il suq di Tunisi'), B.oro('Il dinaro almoravide', 800)] },
            2: { tema: 'Gli Almohadi',
                primari: [
                    B.fede('Alarcos', CRISTIANI, 2, 'IBERIA', 'in Iberia'),
                    B.regione("L'unità del Maghreb", 'MAGHREB', 5, 'del Maghreb'),
                    B.fede('La fine dei Fatimidi', SCIITI, 2, 'EGYPT', 'in Egitto'),
                    B.confine('La frontiera del Tago', 5)
                ],
                secondari: [B.popolarita('Averroè a Cordova', 3), B.strade("Le strade dell'Atlante", 5), B.guarnigioni('I masmuda', 4, 5)],
                terziari: [B.migliorie('La Giralda', 1), B.mercato('Il suq di Siviglia')] },
            3: { tema: 'Merinidi e Nasridi',
                primari: [
                    B.fede('La rivincita di Las Navas', CRISTIANI, 2, 'ANDALUS', "nell'Andalus"),
                    B.possiedi('Granada nasride', ['Granada', 'Andalusia'], 6),
                    B.regione("L'Egitto", 'EGYPT', 3, "d'Egitto"),
                    B.possiedi('La crociata di Tunisi', ['Tunisia', 'Constantine'], 7)
                ],
                titoli: ["Le vie dell'oro sahariano", 'La disciplina mamelucca', 'I granai di Tunisi', 'La madrasa', 'Il suq di Fez'] },
            4: { tema: 'Lo Stretto e la Peste',
                primari: [
                    B.tutti("L'impero di Abu al-Hasan", 'espansione', { tmpl: 'regione', arg: { set: 'MAGHREB' } },
                        [{ tmpl: 'regione', arg: { set: 'STRETTO' }, soglia: 2 }], 5,
                        k => `Possiedi ${k} province del Maghreb, più Fez e Al-Rif.`,
                        k => `province del Maghreb ≥ ${k}, Fez e Al-Rif tue`),
                    B.possiedi('Gibilterra', ['Al_Rif', 'Andalusia'], 7),
                    B.regione('Il Cairo dei Mamelucchi', 'EGYPT', 4, "d'Egitto"),
                    B.possiedi("L'oro di Mansa Musa", ['Eastern_Mali', 'Western_Mali'], 0)
                ],
                titoli: ['La Peste Nera', 'Ibn Khaldun', 'Le carovane', 'Il magazzino di Fez', 'Il tesoro merinide'] },
            5: { tema: 'Ceuta e Granada',
                primari: [
                    B.possiedi('Ceuta', ['Al_Rif', 'Fez', 'Inner_Morocco'], 6),
                    B.fede('Salvare Granada', CRISTIANI, 3, 'IBERIA', 'in Iberia'),
                    B.regione('Il Nilo e il Sinai', 'EGYPT_SINAI', 6, "d'Egitto e del Sinai"),
                    B.regione('Le rotte del sale', 'SAHEL', 4, 'del Sahel')
                ],
                titoli: ['Le vie del bazar', 'I Wattasidi', 'I ribat della costa', "Il porto d'Alessandria", 'La moschea di al-Azhar'] },
            6: { tema: 'Corsari e sultani',
                primari: [
                    B.fede('Alcácer Quibir', CRISTIANI, 2, null, 'fra Maghreb, Stretto e Iberia'),
                    B.tutti('Tondibi', 'espansione', { tmpl: 'provincia', arg: { id: 'Timbuktu' } },
                        [{ tmpl: 'province', arg: { ids: ['Niger'] }, soglia: 0 }], 6,
                        k => `Possiedi Timbuctù e il Niger, Timbuctù con almeno ${k} uomini.`,
                        k => `Niger tuo, Timbuctù con ≥ ${k} soldati`),
                    B.sbarchi('Barbarossa', 2, { prep: 'flotta' }),
                    B.coste('Le reggenze', 4, 8)
                ],
                titoli: ['Al-Mansur il Vittorioso', 'Il makhzen', 'I giannizzeri di Algeri', 'La qasba di Marrakech', 'La flotta dei rais', "L'oro del Sudan"] },
            7: { tema: 'Moulay Ismail',
                primari: [
                    B.tutti('Le piazze riprese', 'fede', { tmpl: 'regioneSenzaFede', arg: { set: 'MAGHREB', famiglia: 'cristiani' } },
                        [{ tmpl: 'regioneSenzaFede', arg: { set: 'STRETTO', famiglia: 'cristiani' }, soglia: 1 }], 1,
                        () => 'Nessuna provincia del Maghreb e dello Stretto deve restare cristiana, chiunque la tenga.',
                        () => 'nessuna provincia cristiana in Maghreb e Stretto', { fisso: true }),
                    B.confine("L'esercito nero", 8),
                    B.regione("Dal Nilo all'Atlante", 'NORDAFRICA', 8, 'fra Egitto, Libia e Maghreb'),
                    B.regioneArmata('I corsari di Salé', 'ISOLE_MED', 1, 6, 'del Mediterraneo (le isole)', { prep: 'flotta' })
                ],
                titoli: ['La pace del sultano', 'Meknes splendente', 'I granai del Nilo', 'Una Fortezza sulla costa', "Il tesoro dell'Alawide"] },
            8: { tema: 'I bey e i dey',
                primari: [
                    B.fede('Orano', CRISTIANI, 2, 'MAGHREB', 'nel Maghreb'),
                    B.regione('Ali Bey al-Kabir', 'LEVANT', 2, 'del Levante'),
                    B.regioneArmata('Napoleone in Egitto', 'EGYPT', 4, 10, "d'Egitto"),
                    B.regione('Il Mediterraneo dei rais', 'ISOLE_MED', 2, 'del Mediterraneo (le isole)', { prep: 'flotta' })
                ],
                titoli: ['Il buon governo del bey', 'Le vie del bazar', 'La pace armata', 'La flotta del dey', 'Il tesoro di Algeri', 'Una Città sul Nilo'] }
        },

        // -------------------------------------------------- INGHILTERRA
        'Regno di Inghilterra': {
            1: { tema: "Unificare l'isola",
                primari: [
                    B.possiedi("Il regno di tutta l'Inghilterra", ['Home_Counties', 'East_Anglia', 'Midlands', 'Wales', 'West_Country', 'Yorkshire', 'Lancashire'], 0),
                    B.una('La marca scozzese', 'Lowlands', 6),
                    B.coste("L'anno dei tre re", 4, 4),
                    B.una('Il Galles di Gruffydd', 'Wales', 5)
                ],
                secondari: [B.collegate('Il Domesday Book', 5), B.sicurezza('La pace del re', 3), B.guarnigioni('Il fyrd', 5, 4)],
                terziari: [B.oro('Il Danegeld', 800), B.mercato('Il mercato di Londra')] },
            2: { tema: "L'impero angioino",
                primari: [
                    // La crociata inglese salpa dalle Home Counties al turno 21: il
                    // raduno è OBBLIGATORIO nel ciclo che la precede (regola dell'utente).
                    B.una('Cuor di Leone', 'Home_Counties', 12, { tipo: 'difesa', obbligatoria: SE.primaDi('crociata-inglese') }),
                    B.regione('Lo sbarco angioino', 'FRANCIA', 2, 'del regno di Francia, raggiunte per mare'),
                    B.possiedi('La Scozia', ['Lowlands', 'Highlands'], 4),
                    B.guarnigioni("L'Anarchia", 6, 4)
                ],
                secondari: [B.sicurezza('La common law di Enrico II', 3), B.strade('Le strade del regno', 6), B.guarnigioni('I castelli normanni', 4, 5)],
                terziari: [B.navi('La flotta di Dover', 1), B.mercato('Il mercato di Londra'), B.oro('Il tesoro dello Scacchiere', 1000)] },
            3: { tema: 'Magna Carta',
                primari: [
                    B.regione("La signoria d'Irlanda", 'IRELAND', 2, "d'Irlanda", { prep: 'flotta' }),
                    B.possiedi('La Guascogna', ['Guyenne', 'Poitou'], 0),
                    B.possiedi('Edoardo I in Scozia', ['Lowlands', 'Highlands'], 5),
                    B.coste('I Cinque Porti', 4, 5)
                ],
                titoli: ['La Magna Carta', 'Il parlamento di Montfort', 'La lana delle Fiandre', 'Le cattedrali gotiche', 'I castelli del Galles'] },
            4: { tema: "I Cent'anni",
                primari: [
                    B.possiedi('Crécy e Calais', ['Picardy', 'Normandy'], 0),
                    B.regione('Poitiers', 'FRANCIA', 3, 'del regno di Francia'),
                    B.una('Bannockburn', 'Lowlands', 8, { tipo: 'difesa' }),
                    B.coste('La difesa della Manica', 4, 6)
                ],
                titoli: ['La Peste Nera', "L'Ordine della Giarrettiera", 'Il Buon Parlamento', 'Gli arcieri gallesi', 'Lo Staple di Calais'] },
            5: { tema: 'Agincourt',
                primari: [
                    B.regione('Enrico V re di Francia', 'NORMANDY_FR', 5, 'della Francia del Nord'),
                    B.possiedi('Le ultime piazze', ['Guyenne', 'Picardy'], 8),
                    B.regione("Il Pale d'Irlanda", 'IRELAND', 4, "d'Irlanda"),
                    B.guarnigioni('Le Due Rose', 8, 5)
                ],
                titoli: ['La flotta di Enrico V', 'Caxton e la stampa', 'Il tesoro dei Tudor', 'Le corporazioni di Londra'] },
            6: { tema: 'I Tudor',
                primari: [
                    B.coste("L'Invincibile Armata", 5, 8),
                    B.fede("L'Irlanda dei Tudor", CATTOLICI, 3, 'IRELAND', "d'Irlanda", { quando: SE.fedeDiStato('protestanti') }),
                    B.regioneArmata('Roanoke', 'AMERICA', 1, 5, 'del Nord America', { tipo: 'navale', prep: 'veliero' }),
                    B.regione('I Paesi Bassi', 'FIANDRE', 2, 'dei Paesi Bassi')
                ],
                titoli: ['La Royal Navy', 'Elisabetta', "L'Atto di Supremazia", 'La Borsa di Londra', 'Drake intorno al mondo'] },
            7: { tema: 'Il Nuovo Mondo',
                primari: [
                    B.tutti('Virginia e New England', 'espansione', { tmpl: 'regione', arg: { set: 'AMERICA' } },
                        [{ tmpl: 'cittaRegione', arg: { set: 'AMERICA' }, soglia: 0 }], 3,
                        k => `Possiedi ${k} province del Nord America, con una Città fra esse.`,
                        k => `province del Nord America ≥ ${k} e una Città là`, { prep: 'veliero' }),
                    B.senzaFede('Cromwell in Irlanda', 'IRELAND', 'cattolici', "d'Irlanda", { quando: SE.fedeDiStato('protestanti') }),
                    B.regione('Il Western Design', 'CARAIBI', 1, 'dei Caraibi', { tipo: 'navale', prep: 'veliero' }),
                    B.coste('Le guerre olandesi', 4, 10)
                ],
                titoli: ['La Gloriosa Rivoluzione', 'Il Bill of Rights', 'La Compagnia delle Indie', 'Il Grande Incendio', 'I Navigation Acts'] },
            8: { tema: "L'impero",
                primari: [
                    B.regione('Plassey', 'INDIE', 2, 'delle Indie, raggiunte per mare', { tipo: 'navale', prep: 'veliero' }),
                    B.regione('Québec', 'AMERICA', 5, 'del Nord America'),
                    B.regioneArmata('Gibilterra', 'IBERIA', 1, 8, 'iberiche'),
                    B.regioneArmata('La rivolta delle colonie', 'AMERICA', 3, 6, "d'America")
                ],
                titoli: ["L'Atto di Unione", "La Banca d'Inghilterra", 'La rivoluzione industriale', 'Rule, Britannia', 'Le compagnie commerciali'] }
        },

        // -------------------------------------------------- FRANCIA
        'Regno di Francia': {
            1: { tema: "L'appello di Clermont",
                primari: [
                    // La Prima Crociata parte al turno 11 dalla costa mediterranea:
                    // il raduno è OBBLIGATORIO nel ciclo che la precede.
                    B.raduna('La Prima Crociata', 'MED_FR', 10, 'della costa mediterranea (Provenza, Linguadoca o Rodano)',
                        { obbligatoria: SE.primaDi('prima-crociata') }),
                    B.regione('Il dominio reale', 'FRANCIA', 6, 'fra Normandia, Bretagna, Piccardia, Borgogna, Poitou e Guienna'),
                    B.fede('Barbastro', ISLAM, 1, 'IBERIA', 'in Iberia'),
                    B.confine('La Normandia di Guglielmo', 4)
                ],
                secondari: [B.tipi('Le fiere di Champagne', 3), B.sicurezza('La Pace di Dio', 3), B.guarnigioni('I castellani', 6, 4)],
                terziari: [B.mercato('Il mercato di Parigi'), B.oro('Il tesoro di Saint-Denis', 800)] },
            2: { tema: 'Oltremare',
                primari: [
                    B.una('Gli Stati crociati', 'Aleppo', 8, { tipo: 'difesa', quando: SE.evento('prima-crociata') }),
                    B.fede('Contro i Plantageneti', CRISTIANI, 2, 'FRANCIA', "all'Inghilterra sul continente", {
                        bersagli: 'Regno di Inghilterra',
                        quando: SE.tiene('Regno di Inghilterra', ['Normandy', 'Brittany', 'Picardy', 'Maine_Anjou', 'Poitou', 'Guyenne', 'Aquitaine', 'Burgundy']),
                        testo: k => `Strappa all'Inghilterra ${k} province sul continente.`,
                        check: k => `province prese all'Inghilterra ≥ ${k}` }),
                    B.fede('La Seconda Crociata', ISLAM, 1, 'HOLY_LAND', 'in Terra Santa'),
                    B.confine("La frontiera dell'Impero", 5)
                ],
                secondari: [B.popolarita('Suger e il re', 3), B.collegate('Le strade dei Capetingi', 6), B.guarnigioni('I baroni fedeli', 5, 5)],
                terziari: [B.migliorie('Il gotico di Saint-Denis', 1), B.navi('Il porto di Marsiglia', 1), B.citta('La prima Città', 1)] },
            3: { tema: 'Bouvines e il Midi',
                primari: [
                    B.possiedi('Bouvines', ['Normandy', 'Flanders'], 0),
                    B.possiedi('Il Midi', ['Languedoc', 'Provence'], 6),
                    B.fede('San Luigi oltremare', ISLAM, 1, 'NORDAFRICA', "fra Egitto e Maghreb", { prep: 'flotta' }),
                    B.confine('Le marche del regno', 6)
                ],
                titoli: ['Il regno di San Luigi', 'La Sainte-Chapelle', 'Il Parlamento di Parigi', 'Le fiere di Champagne', 'La Sorbona'] },
            4: { tema: 'I Valois',
                primari: [
                    B.possiedi('Crécy e Poitiers', ['Normandy', 'Picardy'], 8),
                    B.possiedi('Du Guesclin', ['Guyenne', 'Poitou'], 0),
                    B.possiedi('Avignone', ['Provence', 'Rhone'], 6),
                    B.possiedi('Roosebeke', ['Flanders', 'French_Low_Countries'], 0)
                ],
                titoli: ['La Morte Nera a Parigi', 'La Bastiglia di Carlo V', 'Gli Stati Generali', "Il franco d'oro", 'La biblioteca del Louvre'] },
            5: { tema: "Cacciare l'inglese",
                primari: [
                    B.regione("Giovanna d'Arco", 'NORMANDY_FR', 7, 'della Francia del Nord'),
                    B.possiedi('Nancy', ['Burgundy', 'Franche_Comte', 'Lorraine'], 0),
                    B.regione('Carlo VIII in Italia', 'ITALIA_NORD', 2, "dell'Italia del Nord"),
                    B.guarnigioni('La guerra del Bene Pubblico', 8, 5)
                ],
                titoli: ['Il regno che si rialza', "L'esercito permanente", 'La Prammatica Sanzione', "Il tesoro per l'Italia"] },
            6: { tema: "L'Italia e gli Ugonotti",
                primari: [
                    B.regione('Marignano', 'ITALIA_NORD', 3, "dell'Italia del Nord"),
                    B.fede('Le guerre di religione', PROTESTANTI, 2, null, '', { quando: SE.nonFedeDiStato('protestanti') }),
                    B.possiedi('I Tre Vescovati', ['Lorraine', 'Alsace_Lorraine'], 0),
                    B.confine('Pavia', 8)
                ],
                titoli: ['Il castello di Chambord', 'Jacques Cartier', "L'Editto di Nantes", 'Il collegio di Francia', 'Il tesoro per le guerre'] },
            7: { tema: 'Il Re Sole',
                primari: [
                    B.tutti('La Nuova Francia', 'espansione', { tmpl: 'regione', arg: { set: 'AMERICA' } },
                        [{ tmpl: 'cittaRegione', arg: { set: 'AMERICA' }, soglia: 0 }], 2,
                        k => `Possiedi ${k} province del Nord America, con una Città fra esse.`,
                        k => `province del Nord America ≥ ${k} e una Città là`, { prep: 'veliero' }),
                    B.possiedi('Il Reno', ['Rhineland', 'Flanders', 'Picardy', 'Alsace_Lorraine'], 0),
                    B.possiedi('Rocroi', ['Picardy', 'Champagne', 'French_Low_Countries'], 8),
                    B.senzaFede("La revoca dell'Editto", 'FRANCIA', 'protestanti', 'di Francia', { quando: SE.nonFedeDiStato('protestanti') })
                ],
                titoli: ['Versailles', 'Colbert', 'Vauban', "L'Accademia", 'La Compagnia delle Indie Orientali'] },
            8: { tema: 'Le colonie',
                primari: [
                    B.regione('La Louisiana', 'AMERICA', 3, 'del Nord America', { prep: 'veliero' }),
                    B.regione('Dupleix', 'INDIE', 2, 'delle Indie, raggiunte per mare', { tipo: 'navale', prep: 'veliero' }),
                    B.una('La Corsica', 'Corsica', 6, { prep: 'flotta' }),
                    B.possiedi('Fontenoy', ['Flanders', 'Picardy', 'French_Low_Countries'], 10)
                ],
                titoli: ["L'Enciclopedia", 'I fisiocratici', 'Il buon governo', 'Le compagnie commerciali', 'Le strade dei Ponts et Chaussées'] }
        },

        // -------------------------------------------------- SACRO ROMANO IMPERO
        'Sacro Romano Impero': {
            1: { tema: 'I ducati',
                primari: [
                    B.regione('Il regno di Germania', 'GERMANIA', 7, 'del cuore tedesco'),
                    B.possiedi('Il valico del Brennero', ['Bavaria', 'Tyrol', 'Austria'], 4),
                    B.possiedi("La marca dell'Est", ['Bohemia', 'Silesia', 'Moravia'], 4),
                    B.confine('Il confine magiaro', 4)
                ],
                secondari: [B.tipi('Le vie del Reno', 3), B.strade('Le strade imperiali', 5), B.sicurezza('La pace del Re', 3)],
                terziari: [B.mercato('Il mercato di Colonia'), B.oro('Il tesoro dei Salici', 800)] },
            2: { tema: 'Barbarossa',
                primari: [
                    B.regione('Barbarossa in Italia', 'ITALIA_FED', 2, "fra Lombardia, Veneto, Romagna ed Emilia"),
                    B.fede('La crociata dei Venedi', PAGANI, 1, 'BALTICO', 'sul Baltico'),
                    B.possiedi('Enrico il Leone', ['Schleswig_Holstein', 'Mecklenburg', 'Pomerania'], 4),
                    B.possiedi('Legnano', ['Bavaria', 'Tyrol'], 6)
                ],
                secondari: [B.popolarita('Le città imperiali', 3), B.collegate("Le vie dell'Impero", 6), B.guarnigioni('I ministeriali', 5, 5)],
                terziari: [B.mercato('Il mercato di Lubecca'), B.migliorie('Il duomo di Spira', 1), B.citta('La prima Città', 1)] },
            3: { tema: 'Federico II e i Teutonici',
                primari: [
                    B.tutti('Stupor mundi', 'espansione', { tmpl: 'regione', arg: { set: 'ITALIA_FED' } },
                        [{ tmpl: 'regione', arg: { set: 'ITALIA_SUD' }, soglia: 1 }], 3,
                        k => `Possiedi ${k} province dell'Italia del Nord e almeno una del Sud.`,
                        k => `province del Nord Italia ≥ ${k} e una al Sud`),
                    B.fede("L'Ordine Teutonico", PAGANI, 2, 'BALTICO', 'sul Baltico'),
                    B.possiedi('La Lega Anseatica', ['Schleswig_Holstein', 'Mecklenburg', 'Pomerania', 'West_Prussia'], 0),
                    B.possiedi('Liegnitz', ['Silesia', 'Moravia'], 8)
                ],
                titoli: ['Le mura degli Asburgo', 'Il Sachsenspiegel', 'Le università', 'Le miniere di Kutná Hora', 'La Hansa'] },
            4: { tema: 'Carlo IV',
                primari: [
                    B.tutti('Praga', 'espansione', { tmpl: 'province', arg: { ids: ['Bohemia', 'Moravia', 'Silesia'] } },
                        [{ tmpl: 'citta', arg: { at: 'Bohemia' }, soglia: 0 }], 0,
                        k => k ? `Tieni Boemia, Moravia e Slesia con almeno ${k} uomini ciascuna, con una Città in Boemia.` : 'Possiedi Boemia, Moravia e Slesia, con una Città in Boemia.',
                        () => 'Boemia, Moravia e Slesia tue, una Città in Boemia'),
                    B.possiedi('Marienburg', ['West_Prussia', 'East_Prussia'], 0),
                    B.possiedi('Gli Svizzeri', ['Tyrol', 'East_Switzerland'], 6),
                    B.possiedi('Stralsund', ['Schleswig_Holstein', 'Jutland'], 0)
                ],
                titoli: ["La Bolla d'Oro", 'La Peste Nera', "L'università di Praga", 'Il ponte Carlo', 'I principi elettori'] },
            5: { tema: 'Gli Asburgo',
                primari: [
                    B.regione('Le terre ereditarie', 'AUSTRIA_EST', 6, "d'Austria e Boemia"),
                    B.possiedi("L'eredità di Borgogna", ['Flanders', 'Holland', 'Wallonia', 'Franche_Comte'], 0),
                    B.fede('Belgrado', ISLAM, 1, 'BALCANI', 'nei Balcani'),
                    B.una('Gli Ussiti', 'Bohemia', 10, { tipo: 'difesa' })
                ],
                titoli: ['Gutenberg', 'Il tesoro dei Fugger', 'La pace perpetua', 'La dieta di Worms'] },
            6: { tema: 'Carlo V',
                primari: [
                    B.una('Vienna 1529', 'Austria', 12, { tipo: 'difesa', prep: 'fortezza' }),
                    B.possiedi('Pavia', ['Lombardy', 'Piedmont'], 0),
                    B.fede('La fede spezzata', PROTESTANTI, 3, 'GERMANIA', 'in Germania', { quando: SE.nonFedeDiStato('protestanti') }),
                    B.regione('Mohács', 'PANNONIA', 3, "d'Ungheria")
                ],
                titoli: ['La pace di Augusta', "L'oro dei Fugger", 'Il Consiglio Aulico', 'Le cave imperiali', 'Le vie del commercio'] },
            7: { tema: "I Trent'anni",
                primari: [
                    B.regioneArmata("L'Impero non si sfalda", 'GERMANIA', 7, 6, 'del cuore tedesco'),
                    B.possiedi('Vienna 1683', ['Austria', 'Styria'], 12),
                    B.regione('Buda', 'PANNONIA', 4, "d'Ungheria"),
                    B.possiedi("L'Alsazia contesa", ['Alsace_Lorraine', 'Lorraine'], 0)
                ],
                titoli: ['La pace di Vestfalia', "Il tesoro per l'Oriente", "Le pietre per l'ultima difesa", 'Il barocco di Vienna'] },
            8: { tema: 'Verso Oriente',
                primari: [
                    B.possiedi('Eugenio di Savoia', ['Northern_Serbia', 'Bosnia'], 0),
                    B.una('La Slesia', 'Silesia', 12, { tipo: 'difesa' }),
                    B.possiedi('La spartizione', ['West_Galicia', 'East_Galicia'], 0),
                    B.tutti("L'Italia degli Asburgo", 'espansione', { tmpl: 'regione', arg: { set: 'ITALIA_FED' } },
                        [{ tmpl: 'regione', arg: { set: 'ITALIA_SUD' }, soglia: 1 }], 2,
                        k => `Possiedi ${k} province dell'Italia del Nord e almeno una del Sud.`,
                        k => `province del Nord Italia ≥ ${k} e una al Sud`)
                ],
                titoli: ['La Prammatica Sanzione', 'Maria Teresa', 'Le riforme di Giuseppe II', 'La rocca imperiale', 'I nuovi commerci'] }
        },

        // -------------------------------------------------- POLONIA
        'Ducato di Polonia': {
            1: { tema: 'I Piast',
                primari: [
                    B.possiedi('Sbocco al mare', ['West_Prussia', 'Pomerania'], 4),
                    B.fede("Sant'Adalberto", PAGANI, 2, ['East_Prussia', 'Vilnius', 'Courland'], 'fra Prussia e Lituania'),
                    B.possiedi('Boleslao a Kiev', ['Volhynia', 'Brest', 'Kiev'], 0),
                    B.confine("Le guerre con l'Impero", 4)
                ],
                secondari: [B.tipi('Le vie del regno', 3), B.sicurezza('Il regno di Boleslao', 3), B.guarnigioni('I grodi', 5, 4)],
                terziari: [B.mercato('Il mercato di Cracovia'), B.oro('La corona di Gniezno', 800)] },
            2: { tema: 'Boccatorta e la frammentazione',
                primari: [
                    B.fede('La Lituania pagana', PAGANI, 2, ['Vilnius', 'Courland', 'Riga'], 'fra Lituania e Livonia'),
                    B.possiedi('Boleslao Boccatorta', ['Silesia', 'Posen', 'Pomerania'], 4),
                    B.possiedi('La Galizia contesa', ['West_Galicia', 'East_Galicia'], 4),
                    B.guarnigioni('Il testamento di Boccatorta', 6, 4)
                ],
                secondari: [B.benessere('Il regno che prospera', 3), B.collegate('Le strade dei duchi', 6), B.guarnigioni('I castellani', 4, 5)],
                terziari: [B.citta('La prima Città', 1), B.navi('Il porto di Danzica', 1), B.migliorie('Il duomo di Płock', 1)] },
            3: { tema: 'I cavalieri teutonici',
                primari: [
                    B.fede('La Prussia', PAGANI, 2, 'BALTICO', 'sul Baltico'),
                    B.possiedi('Legnica', ['Silesia', 'Lesser_Poland'], 7),
                    B.regione('La Rutenia', 'RUTENIA', 3, 'di Rutenia'),
                    B.possiedi('Danzica', ['Pomerania', 'West_Prussia'], 6)
                ],
                titoli: ['Il privilegio di Kalisz', 'Le miniere di sale di Wieliczka', "L'affrancamento dei villaggi", "L'ambra del Baltico"] },
            4: { tema: 'Casimiro il Grande',
                primari: [
                    B.possiedi('La Rutenia rossa', ['East_Galicia', 'Volhynia', 'Kiev'], 0),
                    B.regione('Krewo', 'POLONIA_EST', 3, 'di Lituania e Bielorussia'),
                    B.confine('Płowce', 6),
                    B.una('La Slesia', 'Silesia', 6)
                ],
                titoli: ['Una Polonia di pietra', "L'università di Cracovia", 'La Peste risparmiata', 'Gli statuti di Wiślica', 'Il re dei contadini'] },
            5: { tema: 'Grunwald',
                primari: [
                    B.regione('Grunwald e Toruń', 'BALTICO', 4, 'del Baltico'),
                    B.regione("L'unione con la Lituania", 'POLONIA_EST', 4, 'di Lituania e Bielorussia'),
                    B.regione('I Jagelloni sul Danubio', 'PANNONIA', 3, "d'Ungheria"),
                    B.regioneArmata('Le steppe di Podolia', 'RUTENIA', 3, 6, 'di Rutenia')
                ],
                titoli: ["Il granaio d'Europa", 'Nihil novi', 'Il porto di Danzica', 'Il tesoro dei Jagelloni', 'Copernico'] },
            6: { tema: "L'età d'oro",
                primari: [
                    B.regione('Lublino', 'POLONIA_EST_RUTENIA', 8, 'fra Lituania e Rutenia'),
                    B.regione('La Livonia', 'BALTICO_EST', 3, 'del Baltico orientale'),
                    B.confine('Orsza', 8),
                    B.possiedi('Báthory a Pskov', ['Smolensk', 'Pskov'], 0)
                ],
                titoli: ['La Confederazione di Varsavia', 'Il Rinascimento di Cracovia', 'La Dieta', 'Le vie del grano', 'I cosacchi registrati'] },
            7: { tema: 'Il Diluvio',
                primari: [
                    B.regione('Klušino', 'RUS_NORD', 2, 'del Nord russo'),
                    B.regioneArmata('Il Diluvio', 'POLONIA', 6, 8, 'di Polonia'),
                    B.possiedi('Chocim', ['Moldavia', 'Bessarabia'], 8),
                    B.possiedi("Chmel'nyc'kyj", ['Kiev', 'Chernihiv'], 8)
                ],
                titoli: ['Sobieski', 'Il liberum veto', "L'esercito in campo", 'La pace armata'] },
            8: { tema: 'Le spartizioni',
                primari: [
                    B.confine('Le spartizioni', 10),
                    B.possiedi('Riprendere la Prussia', ['East_Prussia', 'West_Prussia'], 0),
                    B.possiedi('La Curlandia', ['Courland', 'Riga'], 0),
                    B.possiedi('La Grande Guerra del Nord', ['Pomerania', 'West_Prussia'], 10)
                ],
                titoli: ['La Costituzione del 3 maggio', "La Commissione dell'educazione", 'Il popolo non si arrende', 'Kościuszko'] }
        },

        // -------------------------------------------------- GRAN DUCATO DI MOSCA
        "Gran Ducato di Mosca": {
            1: { tema: "Le terre della Rus'",
                primari: [
                    B.regione('Jaroslav il Saggio', 'RUS_NORD', 6, 'del Nord russo'),
                    B.possiedi('Kiev, madre delle città', ['Kiev', 'Chernihiv'], 4),
                    B.fede('I Bulgari del Volga', ISLAM, 1, ['Kazan'], 'sul Volga'),
                    B.confine('I Cumani', 4)
                ],
                secondari: [B.tipi('Le vie dei fiumi', 3), B.sicurezza('La Russkaja Pravda', 3), B.guarnigioni('Le družine', 5, 4)],
                terziari: [B.mercato('Il mercato di Novgorod'), B.oro('Le pellicce del Nord', 800)] },
            2: { tema: "Vladimir e Suzdal'",
                primari: [
                    B.tutti('Il sacco di Kiev', 'espansione', { tmpl: 'provincia', arg: { id: 'Kiev' } },
                        [{ tmpl: 'province', arg: { ids: ['Chernihiv'] }, soglia: 0 }], 6,
                        k => `Possiedi Kiev e Černihiv, Kiev con almeno ${k} uomini.`,
                        k => `Černihiv tua, Kiev con ≥ ${k} soldati`),
                    B.fede('I pagani del Baltico', PAGANI, 2, ['Ingria', 'East_Karelia', 'Tartu', 'Riga'], 'fra Estonia e Carelia'),
                    B.alcune('Il principe Igor', ['Kharkov', 'Cherson', 'Taurida'], 2),
                    B.possiedi('La Repubblica di Novgorod', ['Novgorod', 'Pskov'], 5)
                ],
                secondari: [B.popolarita('Il Cremlino di legno', 3), B.collegate('Le strade dei principi', 6), B.guarnigioni('I boiari', 4, 5)],
                terziari: [B.migliorie('La Dormizione di Vladimir', 1), B.citta('La prima Città', 1), B.navi('Le barche del Volga', 1)] },
            3: { tema: 'Nevskij',
                primari: [
                    B.possiedi('La Neva e il lago Peipus', ['Novgorod', 'Pskov', 'Tartu'], 7),
                    B.fede("L'Estonia pagana", PAGANI, 2, 'BALTICO_NORD', 'sul Baltico del Nord'),
                    B.possiedi('Il Volga', ['Kazan', 'Nizhny_Novgorod'], 0),
                    B.possiedi('Daniele di Galizia', ['East_Galicia', 'Volhynia'], 0)
                ],
                titoli: ['Il consenso del popolo', 'Le chiese di Vladimir', 'Il tributo', 'La via del Baltico'] },
            4: { tema: 'Dmitrij Donskoj',
                primari: [
                    // L'Orda ai confini: la difesa è OBBLIGATORIA in quel ciclo.
                    B.confine('Kulikovo', 8, { quando: MONGOLI, obbligatoria: MONGOLI }),
                    B.tutti('Ivan Kalita', 'espansione', { tmpl: 'regione', arg: { set: 'RUS_NORD' } },
                        [{ tmpl: 'province', arg: { ids: ['Nizhny_Novgorod'] }, soglia: 0 }], 6,
                        k => `Possiedi ${k} province del Nord russo e Nižnij Novgorod.`,
                        k => `province del Nord russo ≥ ${k}, Nižnij Novgorod tua`),
                    B.possiedi('Il Mar Nero', ['Taurida', 'Kuban'], 0),
                    B.possiedi('Olgerd', ['Smolensk', 'Tver'], 8),
                    B.fede("L'Orda del Volga", ISLAM, 2, 'EST_RUSSO', 'sul Volga', { quando: SE.nonConfinaCon('Mongoli') })
                ],
                titoli: ['La Peste Nera', 'Kolomna, la piazza d’armi', 'Sergio di Radonež', 'Il Cremlino di pietra', 'Le schiere di Donskoj'] },
            5: { tema: 'Ivan III',
                primari: [
                    B.regione('Oltre il Volga', 'EST_RUSSO', 6, "dell'Est russo"),
                    B.possiedi('Novgorod la Grande', ['Novgorod', 'Pskov', 'Arkhangelsk', 'East_Karelia'], 0),
                    B.fede("L'Ugra", ISLAM, 2, ['Kazan', 'Astrakhan', 'Uralsk'], 'sul Volga'),
                    B.confine('La frontiera lituana', 8)
                ],
                titoli: ['La Terza Roma', 'Il Sudebnik', "L'aquila bicipite", 'Il regno che prospera'] },
            6: { tema: 'Ivan il Terribile',
                primari: [
                    B.fede("Kazan e Astrachan'", ISLAM, 3, 'EST_RUSSO', 'sul Volga'),
                    B.possiedi('Ermak', ['Perm', 'Surgut', 'Chelyabinsk'], 0),
                    B.regione('La Livonia', 'BALTICO_EST', 2, 'del Baltico orientale'),
                    B.confine('Molodi', 8)
                ],
                titoli: ["L'Opričnina", 'Lo zar di tutte le Russie', 'Il tesoro per la Siberia', 'La pace armata', 'San Basilio'] },
            7: { tema: 'I Torbidi e la Siberia',
                primari: [
                    B.possiedi('I Torbidi', ['Moscow', 'Smolensk'], 10),
                    B.possiedi('Andrusovo', ['Smolensk', 'Kiev', 'Chernihiv'], 0),
                    B.regione('Fino al Pacifico', 'SIBERIA', 4, 'della Siberia'),
                    B.una('Azov', 'Kuban', 6)
                ],
                titoli: ['I Romanov', 'Lo Sobornoe Uloženie', 'Le vie del regno', "Le saline di Perm'"] },
            8: { tema: "L'Impero",
                primari: [
                    B.regione('La finestra sul Baltico', 'BALTICO_NORD', 5, 'del Baltico del Nord'),
                    B.possiedi('La Crimea', ['Taurida', 'Crimea', 'Cherson'], 0),
                    B.regione('Il Caucaso', 'CAUCASO', 3, 'del Caucaso'),
                    B.confine('Poltava', 10)
                ],
                titoli: ['La Tavola dei ranghi', "L'Accademia delle Scienze", 'Il regno che si governa', "Le casse dell'impero"] }
        },

        // -------------------------------------------------- UNGHERIA
        'Ducato di Ungheria': {
            1: { tema: 'Santo Stefano',
                primari: [
                    B.possiedi('Le terre della corona', ['West_Slovakia', 'East_Slovakia', 'Bekes', 'Banat'], 4),
                    B.possiedi('La Croazia', ['Croatia', 'Slavonia'], 4),
                    B.possiedi('La Transilvania', ['Northern_Transylvania', 'Wallachia'], 4),
                    B.confine("L'Impero alle porte", 4)
                ],
                secondari: [B.tipi('Le ricchezze di Pannonia', 3), B.sicurezza('Le leggi di Stefano', 3), B.guarnigioni('I comitati', 5, 4)],
                terziari: [B.mercato('Il mercato di Buda'), B.oro('La Sacra Corona', 800)] },
            2: { tema: 'Verso il mare',
                primari: [
                    B.regione('La Dalmazia', 'ADRIATIC', 3, "dell'Adriatico (Croazia, Dalmazia, Istria)"),
                    B.possiedi('Il banato di Bosnia', ['Bosnia', 'Northern_Serbia'], 4),
                    B.possiedi('Halych', ['East_Galicia', 'West_Galicia'], 4),
                    B.possiedi('Sirmio', ['Northern_Serbia', 'Slavonia'], 5)
                ],
                secondari: [B.benessere('I coloni sassoni', 3), B.collegate('Le strade del Danubio', 6), B.guarnigioni('I castellani', 4, 5)],
                terziari: [B.citta('La prima Città', 1), B.navi('La flotta di Zara', 1), B.migliorie('La basilica di Esztergom', 1)] },
            3: { tema: "La Bolla d'Oro e i Mongoli",
                primari: [
                    B.possiedi('Mohi', ['Central_Hungary', 'Transdanubia', 'Delvidek'], 7, { obbligatoria: MONGOLI }),
                    B.possiedi('La Bosnia ribelle', ['Bosnia', 'Montenegro', 'Dalmatia'], 0),
                    B.possiedi('Vidin', ['Bulgaria', 'Wallachia'], 0),
                    B.possiedi("L'eredità babenberga", ['Styria', 'Austria'], 0)
                ],
                titoli: ["La Bolla d'Oro", 'Le fortezze di pietra di Béla', 'I coloni di Béla', 'Le miniere d’oro di Kremnica'] },
            4: { tema: 'Gli Angioini',
                primari: [
                    B.regione('La pace di Zara', 'DALMAZIA_HU', 4, 'fra Dalmazia, Croazia, Slovenia e Stiria'),
                    B.regione('Re di Polonia', 'POLONIA', 2, 'di Polonia'),
                    B.regione('Napoli', 'ITALIA_SUD', 1, "dell'Italia del Sud, raggiunta per mare", { prep: 'flotta' }),
                    B.confine('Nicopoli', 6)
                ],
                titoli: ['La corte di Visegrád', 'La peste di Zagabria', "Il fiorino d'oro", "L'università di Pécs"] },
            5: { tema: 'Hunyadi e Mattia',
                primari: [
                    B.una('Belgrado', 'Northern_Serbia', 10, { tipo: 'difesa', prep: 'fortezza' }),
                    B.regione('Mattia a Vienna', 'AUSTRIA_EST', 4, "d'Austria e Boemia"),
                    B.fede('Varna', ISLAM, 2, 'BALCANI', 'nei Balcani'),
                    B.possiedi('La Boemia', ['Bohemia', 'Moravia', 'Silesia'], 0)
                ],
                titoli: ["L'Esercito Nero", 'La Biblioteca Corviniana', "Le pietre per l'ultima difesa", 'Il regno che prospera'] },
            6: { tema: 'Mohács',
                primari: [
                    B.possiedi('Mohács', ['Central_Hungary', 'Transdanubia', 'Delvidek'], 10),
                    B.possiedi('Eger e Szigetvár', ['Slavonia', 'Bekes'], 8),
                    B.possiedi('La Transilvania', ['Northern_Transylvania', 'Wallachia', 'Moldavia'], 0),
                    B.fede('Riprendere Buda', ISLAM, 2, 'PANNONIA', 'in Ungheria')
                ],
                titoli: ['Il regno in armi', 'La Riforma a Debrecen', 'Le fortezze di confine', 'La pace armata'] },
            7: { tema: 'Il regno riunito',
                primari: [
                    B.regione('Buda 1686', 'PANNONIA', 5, "d'Ungheria"),
                    B.fede('Zenta', ISLAM, 2, 'BALCANI', 'nei Balcani'),
                    B.una('Bethlen', 'Northern_Transylvania', 8, { tipo: 'difesa' }),
                    B.regione('La Croazia', 'BALCANI_HU', 4, 'dei Balcani occidentali')
                ],
                titoli: ['I nuovi commerci', 'Ogni confine armato', 'Il Pázmány', 'I conti Esterházy'] },
            8: { tema: 'Verso mezzogiorno',
                primari: [
                    B.regione('La corona di Santo Stefano', 'BALCANI', 4, 'dei Balcani'),
                    B.possiedi('Il Banato', ['Banat', 'Wallachia', 'Northern_Serbia'], 0),
                    B.guarnigioni('Rákóczi', 8, 6),
                    B.possiedi('Fiume', ['Istria', 'Dalmatia'], 6)
                ],
                titoli: ['Maria Teresa e gli Ungheresi', 'Il regno che prospera', "L'Accademia", 'I nuovi commerci'] }
        },

        // -------------------------------------------------- BISANZIO
        'Impero Bizantino': {
            1: { tema: 'Basilio II',
                primari: [
                    B.possiedi('Il Bulgaroctono', ['Bulgaria', 'Macedonia', 'Skopia'], 4),
                    B.tutti('La frontiera di Manzikert', 'difesa', { tmpl: 'regione', arg: { set: 'ANATOLIA' } },
                        [{ tmpl: 'guarnigioniConfine', arg: {}, soglia: 5 }], 5,
                        k => `Possiedi ${k} province d'Anatolia e tieni ogni provincia di confine con almeno 5 uomini.`,
                        k => `province d'Anatolia ≥ ${k}, confini con ≥ 5 soldati`),
                    B.fede('Antiochia e Aleppo', ISLAM, 1, ['Aleppo'], 'oltre il Tauro'),
                    B.possiedi('I Normanni a Durazzo', ['Macedonia', 'Albania'], 4)
                ],
                secondari: [B.tipi("Le vie dell'impero", 3), B.sicurezza('La macchina del fisco', 3), B.guarnigioni('I temi', 5, 4)],
                terziari: [B.mercato('La Crisobolla'), B.oro("Il solido d'oro", 800)] },
            2: { tema: 'I Comneni',
                primari: [
                    B.fede("La riconquista d'Anatolia", ISLAM, 2, 'ANATOLIA', "in Anatolia"),
                    B.possiedi('Antiochia vassalla', ['Adana', 'Aleppo'], 4),
                    B.possiedi('La Grecia', ['Thessalia', 'Attica', 'Peloponnese'], 4),
                    B.possiedi('Asen e Pietro', ['Bulgaria', 'Northern_Thrace'], 5)
                ],
                secondari: [B.popolarita('Anna Comnena', 3), B.collegate('La via Egnatia', 6), B.guarnigioni('Le guarnigioni dei temi', 4, 5)],
                terziari: [B.navi('La flotta imperiale', 2), B.migliorie('Il Pantocratore', 1), B.citta('La prima Città', 1)] },
            3: { tema: 'Il 1204',
                primari: [
                    B.una('Il 1204', 'Eastern_Thrace', 12, { tipo: 'difesa' }),
                    B.possiedi('Nicea', ['Hudavendigar', 'Aydin', 'Konya'], 5),
                    B.possiedi("L'Epiro", ['Albania', 'Thessalia', 'Macedonia'], 0),
                    B.fede('Contro i Latini', CATTOLICI, 2, null, '')
                ],
                titoli: ['Le porte della Grecia', 'I Paleologi', "I cavalieri dell'impero", "Le vele verso l'Italia"] },
            4: { tema: 'I Turchi in Bitinia',
                primari: [
                    B.regioneArmata('Bursa e Nicea', 'ANATOLIA', 3, 7, "d'Anatolia"),
                    B.possiedi('Gallipoli', ['Eastern_Thrace', 'Western_Thrace'], 8),
                    B.possiedi('La Morea', ['Peloponnese', 'Attica', 'Crete'], 0, { prep: 'flotta' }),
                    B.fede('La crociata di Smirne', ISLAM, 1, 'ANATOLIA', "in Anatolia")
                ],
                titoli: ['La Peste a Costantinopoli', 'La via Egnatia', 'Gli esicasti', 'La guerra civile'] },
            5: { tema: 'La Città che non cade',
                primari: [
                    B.una('Il 1453 rovesciato', 'Eastern_Thrace', 15, { tipo: 'difesa', prep: 'fortezza' }),
                    B.fede('Varna', ISLAM, 2, null, 'fra Balcani e Anatolia'),
                    B.regione('La Grecia intera', 'GREECE', 6, 'di Grecia'),
                    B.possiedi('Trebisonda', ['Trabzon', 'Kastamonu'], 0)
                ],
                titoli: ["Il popolo regge l'assedio", 'Il concilio di Firenze', 'Una città in Anatolia', 'Pletone'] },
            6: { tema: 'La rinascita imperiale',
                primari: [
                    B.regione('Verso i Balcani', 'BALCANI_OVEST', 4, 'dei Balcani occidentali'),
                    B.fede("L'Anatolia", ISLAM, 3, 'ANATOLIA', "in Anatolia"),
                    B.coste('Lepanto', 4, 8),
                    B.possiedi('Rodi e Cipro', ['Crete', 'Cyprus'], 0, { prep: 'flotta' })
                ],
                titoli: ['Le strade imperiali ricostruite', "L'erario ricostituito", 'Il patriarcato', 'La flotta di Costantinopoli'] },
            7: { tema: "Verso l'Adriatico",
                primari: [
                    B.regione("L'Adriatico", 'ADRIATIC', 3, "dell'Adriatico"),
                    B.fede('La Siria', ISLAM, 2, 'HOLY_LAND', 'fra Siria e Libano'),
                    B.possiedi('Il Danubio', ['Wallachia', 'Moldavia'], 0),
                    B.confine("L'impero assicurato", 10)
                ],
                titoli: ["L'impero assicurato", 'La pace armata', 'Le scuole del Fanar', 'Il porto di Smirne'] },
            8: { tema: 'Le terre perdute',
                primari: [
                    B.senzaFede('Gerusalemme', 'HOLY_LAND', 'musulmani', 'di Terra Santa'),
                    B.possiedi('La Crimea', ['Taurida', 'Crimea'], 0, { prep: 'flotta' }),
                    B.regione("L'Egitto", 'EGYPT', 2, "d'Egitto"),
                    B.una('La rocca di Costantinopoli', 'Eastern_Thrace', 20, { tipo: 'difesa' })
                ],
                titoli: ['La capitale inviolata', "Le casse dell'impero", 'La rocca imperiale', 'Il nuovo Giustiniano'] }
        },

        // -------------------------------------------------- IMPERO PERSIANO
        'Impero Persiano': {
            1: { tema: 'Il Califfo e i Buyidi',
                primari: [
                    B.possiedi('Sbocco sul Mediterraneo', ['Syria', 'Aleppo'], 4),
                    B.fede('Le Città Sante', SCIITI, 2, ['Hedjaz', 'Transjordan'], "fra l'Hegiaz e la Transgiordania"),
                    B.possiedi('La Persia dei Buyidi', ['Isfahan', 'Fars', 'Irakajemi'], 4),
                    B.confine("L'arrivo dei Turchi", 4)
                ],
                secondari: [B.tipi('Le vie del Califfo', 3), B.popolarita('La Casa della Saggezza', 3), B.guarnigioni('I ghulam', 5, 4)],
                terziari: [B.mercato('Il suq di Baghdad'), B.oro('Il dinaro del Califfo', 800)] },
            2: { tema: 'Contro i Franchi',
                primari: [
                    // Se la crociata è sbarcata, la lotta ai Franchi è OBBLIGATORIA.
                    B.fede('La lotta ai Crociati', CRISTIANI, 1, 'HOLY_LAND', 'in Terra Santa', { obbligatoria: SE.evento('prima-crociata') }),
                    B.possiedi('Nur ad-Din', ['Syria', 'Aleppo', 'Lebanon'], 5),
                    B.regione('an-Nasir', 'PERSIA_OVEST', 3, 'della Persia occidentale'),
                    B.possiedi('I sultani selgiuchidi', ['Mosul', 'Baghdad'], 6)
                ],
                secondari: [B.sicurezza('Lo splendore del Califfo', 3), B.collegate('Le carovane del deserto', 6), B.guarnigioni("Le sentinelle d'Oriente", 4, 5)],
                terziari: [B.migliorie('La madrasa Nizamiyya', 1), B.citta('La prima Città', 1), B.oro('Il tesoro di Bassora', 1000)] },
            3: { tema: 'Baghdad 1258',
                primari: [
                    B.una('Baghdad 1258', 'Baghdad', 12, { tipo: 'difesa', quando: MONGOLI, obbligatoria: MONGOLI }),
                    B.senzaFede("La vittoria dell'Islam", 'HOLY_LAND', 'cristiani', 'di Terra Santa'),
                    B.possiedi('Le Città Sante', ['Hedjaz', 'Nejd', 'Hail'], 0),
                    B.possiedi('Il Golfo', ['Fars', 'Laristan', 'Kerman'], 0)
                ],
                titoli: ['Le carovane di Baghdad', "L'estensione del Califfato", 'Al-Mustansiriyya', 'I mamelucchi'] },
            4: { tema: 'Il Califfato e le Città Sante',
                primari: [
                    B.regione('Il custode delle Città Sante', 'ARABIA_INTERA', 4, "d'Arabia"),
                    B.possiedi('Tabriz', ['Tabriz', 'Urmia', 'Azerbaijan'], 0),
                    B.possiedi('Il Sinai', ['Sinai', 'Lower_Egypt'], 0),
                    B.confine('Tamerlano', 8)
                ],
                titoli: ['La Peste a Baghdad', 'Le mura di Baghdad', 'Le carovane di Hormuz', 'Ibn Battuta'] },
            5: { tema: 'La Persia in armi',
                primari: [
                    B.regione('La Persia', 'PERSIA', 6, 'di Persia'),
                    B.possiedi('I Montoni Bianchi', ['Erzurum', 'Diyarbakir', 'Trabzon'], 0),
                    B.regione("L'Arabia del Sud", 'ARABIA', 3, "dell'Arabia del Sud"),
                    B.confine('Il confine turco', 8)
                ],
                titoli: ['La pace armata', 'Una città in Arabia', 'I miniatori di Herat', 'La via della seta'] },
            6: { tema: 'I Safavidi',
                primari: [
                    B.possiedi('Cialdiran', ['Tabriz', 'Urmia'], 10),
                    B.regioneArmata('Baghdad contesa', 'MESOPOTAMIA', 3, 8, 'di Mesopotamia'),
                    B.regione('Il Khorasan', 'PERSIA_EST', 4, 'della Persia orientale'),
                    B.possiedi("Il Golfo d'Oman", ['Oman', 'Abu_Dhabi'], 0, { prep: 'flotta' })
                ],
                titoli: ['La fede sciita', 'Le pietre per Isfahan', 'Le vie del bazar', 'Shah Abbas'] },
            7: { tema: 'Isfahan',
                primari: [
                    B.possiedi('Hormuz', ['Laristan', 'Fars'], 8),
                    B.regione('Baghdad ripresa', 'MESOPOTAMIA', 3, 'di Mesopotamia'),
                    B.regione("Lo sbarco in Anatolia", 'ANATOLIA', 3, "d'Anatolia"),
                    B.possiedi('Il Caucaso', ['Georgia', 'Armenia', 'Azerbaijan'], 8)
                ],
                titoli: ['Isfahan, metà del mondo', 'Il regno che si governa', 'La piazza dello Scià', 'La seta'] },
            8: { tema: 'Nadir Shah',
                primari: [
                    B.confine('Nadir Shah', 10),
                    B.possiedi('La marcia su Costantinopoli', ['Hudavendigar', 'Aydin'], 0),
                    B.una('Il Bahrein', 'Abu_Dhabi', 6, { prep: 'flotta' }),
                    B.possiedi('Il Caucaso del Nord', ['Dagestan', 'Stavropol', 'Kuban'], 0)
                ],
                titoli: ['Ogni confine armato', 'Il bazar ben fornito', 'Le casse dello Scià', 'Karim Khan'] }
        },

        // -------------------------------------------------- SELGIUCHIDI (nati al turno ~9)
        'Sultanato Selgiuchide': {
            2: { tema: 'Il sultanato di Rum',
                primari: [
                    B.fede('Manzikert', CRISTIANI, 3, 'ANATOLIA', "in Anatolia"),
                    B.possiedi('Il protettore del Califfo', ['Mosul', 'Baghdad'], 0),
                    B.possiedi('Didgori', ['Armenia', 'Erzurum'], 5),
                    B.una('Dorileo e Aleppo', 'Aleppo', 5)
                ],
                secondari: [B.tipi('Le vie di Tabriz', 3), B.sicurezza('I ghulam del Sultano', 3), B.guarnigioni('Gli atabeg', 5, 4)],
                terziari: [B.mercato('Il bazar di Tabriz'), B.oro('Il tesoro del Sultano', 1000)] },
            3: { tema: 'Konya e i Mongoli',
                primari: [
                    B.tutti('Konya', 'espansione', { tmpl: 'provincia', arg: { id: 'Konya' } },
                        [{ tmpl: 'province', arg: { ids: ['Ankara', 'Kastamonu'] }, soglia: 0 }], 5,
                        k => `Possiedi Konya, Ankara e Kastamonu, Konya con almeno ${k} uomini.`,
                        k => `Ankara e Kastamonu tue, Konya con ≥ ${k} soldati`),
                    B.confine('Köse Dağ', 7, { quando: MONGOLI, obbligatoria: MONGOLI }),
                    B.possiedi('I porti del Sultano', ['Aydin', 'Adana', 'Trabzon'], 4),
                    B.fede('Contro i Fatimidi', SCIITI, 2, ['Lebanon', 'Transjordan', 'Syria', 'Palestine'], 'fra Libano e Siria')
                ],
                secondari: [B.collegate('I caravanserragli', 6), B.popolarita('Rumi a Konya', 3), B.guarnigioni('I beylik di frontiera', 5, 5)],
                terziari: [B.migliorie('La moschea di Alaeddin', 1), B.citta('La prima Città', 1), B.navi('Il porto di Sinope', 1)] },
            4: { tema: 'Osman',
                primari: [
                    B.fede('Bursa', CRISTIANI, 2, ['Hudavendigar', 'Aydin', 'Konya', 'Kastamonu'], "nell'Anatolia occidentale"),
                    B.alcune('Gallipoli', ['Eastern_Thrace', 'Western_Thrace', 'Northern_Thrace'], 1),
                    B.possiedi('Kosovo', ['Macedonia', 'Northern_Serbia'], 0),
                    B.confine('Le marche orientali', 7)
                ],
                titoli: ['Le marche del Sultano', 'La Morte Nera a Tabriz', 'I giannizzeri', 'Il bazar di Bursa'] },
            5: { tema: 'Costantinopoli',
                primari: [
                    B.fede('Il 1453', CRISTIANI, 1, ['Eastern_Thrace'], 'a Costantinopoli', { prep: 'fortezza' }),
                    B.regione("L'Anatolia intera", 'ANATOLIA', 9, "d'Anatolia"),
                    B.regione('I Balcani', 'BALCANI', 4, 'dei Balcani'),
                    B.possiedi('Otlukbeli', ['Erzurum', 'Diyarbakir'], 8)
                ],
                titoli: ['Topkapı', 'Il Gran Bazar', 'La flotta di Gallipoli', 'Il Kanunname'] },
            6: { tema: 'Solimano',
                primari: [
                    B.fede('Mohács', CRISTIANI, 3, 'PANNONIA', "in Ungheria"),
                    B.regione("L'Egitto", 'EGYPT', 3, "d'Egitto"),
                    B.regione('Baghdad', 'MESOPOTAMIA', 3, 'di Mesopotamia'),
                    B.alcune('Rodi', ['Crete', 'Cyprus'], 1, { tipo: 'navale', prep: 'flotta' })
                ],
                titoli: ['Il Magnifico', 'Sinan', 'La flotta di Barbarossa', 'Le capitolazioni'] },
            7: { tema: 'Vienna',
                primari: [
                    B.una('Vienna 1683', 'Austria', 0),
                    B.una('Candia', 'Crete', 8, { prep: 'flotta' }),
                    B.possiedi('Il Caucaso', ['Georgia', 'Armenia', 'Azerbaijan'], 0),
                    B.regioneArmata('La Lega Santa', 'BALCANI', 4, 8, 'dei Balcani')
                ],
                titoli: ['I Köprülü', 'Il tesoro del Sultano', 'Evliya Çelebi', 'I giannizzeri'] },
            8: { tema: "La questione d'Oriente",
                primari: [
                    B.possiedi('La Crimea', ['Taurida', 'Crimea'], 8),
                    B.possiedi('Belgrado', ['Northern_Serbia', 'Bosnia'], 0),
                    B.possiedi('Il Danubio', ['Wallachia', 'Moldavia', 'Bessarabia'], 0),
                    B.confine('Le riforme di Selim III', 10)
                ],
                titoli: ["L'epoca dei tulipani", 'La stampa di Müteferrika', 'La pace armata', 'I nuovi commerci'] }
        },

        // -------------------------------------------------- PORTOGALLO (nato al turno ~11)
        'Regno di Portogallo': {
            2: { tema: 'Afonso Henriques',
                primari: [
                    B.fede('Ourique e Lisbona', ISLAM, 2, ['Badajoz', 'Andalusia', 'Toledo'], 'nel Sud iberico'),
                    B.una('La Galizia', 'Galicia', 5),
                    B.confine('Zamora', 5),
                    B.regioneArmata('Silves', 'ANDALUS', 1, 5, "dell'Andalus")
                ],
                secondari: [B.collegate('Le terre del Tago', 5), B.sicurezza('Il re fondatore', 3), B.guarnigioni('Gli ordini militari', 4, 4)],
                terziari: [B.mercato('Il mercato di Lisbona'), B.navi('La prima caravella', 1)] },
            3: { tema: "L'Algarve",
                primari: [
                    B.fede("L'Algarve", ISLAM, 2, 'ANDALUS', "nell'Andalus"),
                    B.una('Las Navas', 'Toledo', 0),
                    B.confine('Alcañices', 6),
                    B.coste('La flotta di Dinis', 3, 5)
                ],
                secondari: [B.popolarita('Il re poeta', 3), B.benessere("L'università di Coimbra", 3), B.collegate('Le pinete di Leiria', 6)],
                terziari: [B.navi('Il porto di Lisbona', 2), B.migliorie('La cattedrale di Lisbona', 1)] },
            4: { tema: 'Aljubarrota',
                primari: [
                    B.possiedi('Aljubarrota', ['Beira', 'Estremadura', 'Alentejo'], 8),
                    B.possiedi('La corona di Castiglia', ['Galicia', 'Castile'], 0),
                    B.sbarchi('Le Canarie', 1, { prep: 'flotta' }),
                    B.fede('Il Salado', ISLAM, 1, 'STRETTO', 'oltre lo Stretto')
                ],
                titoli: ['La Peste a Lisbona', 'Il trattato di Windsor', 'Le leggi delle sesmarias', 'I mercanti di Porto'] },
            5: { tema: 'Enrico il Navigatore',
                primari: [
                    B.fede('Ceuta e Tangeri', ISLAM, 2, ['Al_Rif', 'Fez'], 'in Marocco'),
                    B.alcune("La costa d'Africa", ['Mauritania', 'Senegal', 'Gambia', 'Guinea'], 2, { tipo: 'navale', prep: 'flotta' }),
                    B.confine('Toro', 8),
                    B.una('Arzila', 'Inner_Morocco', 6)
                ],
                titoli: ['Sagres', 'La caravella', 'Il capo di Buona Speranza', 'Il tesoro di Guinea'] },
            6: { tema: "L'impero dei mari",
                primari: [
                    B.regione('Goa', 'INDIE', 2, 'delle Indie, raggiunte per mare', { tipo: 'navale', prep: 'veliero' }),
                    B.regione('Il Brasile', 'AMERICA_SUD', 3, 'del Sudamerica', { tipo: 'navale', prep: 'veliero' }),
                    B.fede('Alcácer Quibir', ISLAM, 2, 'MAGHREB', 'nel Maghreb'),
                    B.possiedi('Il 1580', ['Beira', 'Estremadura', 'Alentejo'], 8)
                ],
                titoli: ['Camões', 'La Casa da Índia', 'Il pepe di Calicut', 'I Gerolamini'] },
            7: { tema: 'La Restauração',
                primari: [
                    B.confine('La Restauração', 10),
                    B.regione('Il Brasile olandese', 'AMERICA_SUD', 5, 'del Sudamerica', { prep: 'veliero' }),
                    B.possiedi("L'Angola", ['North_Angola', 'South_Angola'], 0, { prep: 'veliero' }),
                    B.regioneArmata('Le Indie', 'INDIE', 2, 6, 'delle Indie')
                ],
                titoli: ['I Braganza', 'Lo zucchero del Brasile', 'Il vino di Porto', 'La Compagnia del Brasile'] },
            8: { tema: "L'oro del Brasile",
                primari: [
                    B.tutti('Minas Gerais', 'espansione', { tmpl: 'province', arg: { ids: ['Minas_Gerais', 'Goias'] } },
                        [{ tmpl: 'cittaRegione', arg: { set: 'AMERICA_SUD' }, soglia: 0 }], 0,
                        k => k ? `Tieni Minas Gerais e Goiás con almeno ${k} uomini ciascuna, e una Città in Sudamerica.` : 'Possiedi Minas Gerais e Goiás, e una Città in Sudamerica.',
                        () => 'Minas Gerais e Goiás tue, una Città in Sudamerica'),
                    B.possiedi('Il Mozambico', ['Mocambique', 'Zanzibar'], 0, { prep: 'veliero' }),
                    B.confine('La guerra fantastica', 10),
                    B.possiedi('Il Río de la Plata', ['Uruguay', 'Rio_Grande_Do_Sul'], 0)
                ],
                titoli: ['Il terremoto di Lisbona', 'Pombal', 'Mafra', "L'oro del Brasile"] }
        },

        // -------------------------------------------------- BULGARIA (nata al turno ~11)
        'Regno di Bulgaria': {
            2: { tema: 'Asen e Pietro',
                primari: [
                    B.possiedi('Tărnovo', ['Bulgaria', 'Northern_Thrace'], 4),
                    B.fede('Tryavna', CRISTIANI, 2, null, 'a Bisanzio', {
                        bersagli: 'Impero Bizantino',
                        quando: SE.confinaCon('Impero Bizantino'),
                        testo: k => `Strappa a Bisanzio ${k} province.`,
                        check: k => `province prese a Bisanzio ≥ ${k}` }),
                    B.possiedi('Il Danubio', ['Banat', 'Northern_Serbia'], 4),
                    B.confine('Il regno appena nato', 5)
                ],
                secondari: [B.tipi('Le vie del Danubio', 4), B.sicurezza('Lo zar dei Bulgari', 3), B.guarnigioni('I boiari', 4, 5)],
                terziari: [B.mercato('Il mercato di Tărnovo'), B.navi('Le navi del Mar Nero', 2), B.citta('La prima Città', 1)] },
            3: { tema: 'Ivan Asen II',
                primari: [
                    B.fede('Adrianopoli', CATTOLICI, 1, null, ''),
                    B.possiedi('I tre mari', ['Macedonia', 'Albania', 'Thessalia'], 4),
                    B.possiedi('Vidin', ['Banat', 'Northern_Serbia'], 6),
                    B.possiedi('Kiev', ['Kiev', 'Cherson'], 0)
                ],
                secondari: [B.popolarita('Il secondo impero', 3), B.benessere('La scuola di Tărnovo', 3), B.collegate('Le strade dello zar', 7)],
                terziari: [B.migliorie('La chiesa dei Quaranta Martiri', 1), B.citta('Tsarevets', 1), B.oro('Il tesoro degli Asen', 1000)] },
            4: { tema: 'I Turchi alle porte',
                primari: [
                    B.possiedi('Velbužd', ['Skopia', 'Macedonia'], 6),
                    B.fede('Contro i Turchi', ISLAM, 2, 'BALCANI', 'nei Balcani'),
                    B.possiedi('Il Mar Nero', ['Taurida', 'Cherson'], 0),
                    B.una('Vidin ungherese', 'Wallachia', 8, { tipo: 'difesa' })
                ],
                titoli: ['La Peste Nera', 'Il Vangelo di Ivan Alessandro', 'Gli esicasti di Tărnovo', 'Le fortezze sul Danubio'] },
            5: { tema: 'La Bulgaria che resiste',
                primari: [
                    B.possiedi('Nicopoli rovesciata', ['Bulgaria', 'Wallachia'], 10),
                    B.fede('Varna', ISLAM, 2, null, 'fra Balcani e Anatolia'),
                    B.possiedi('Il Danubio intero', ['Wallachia', 'Moldavia', 'Bessarabia', 'Banat', 'Northern_Transylvania'], 0),
                    B.una('Costantinopoli', 'Eastern_Thrace', 0)
                ],
                titoli: ['Il monastero di Rila', 'I mercanti di Ragusa', 'Il tesoro dello zar', 'La pace armata'] },
            6: { tema: 'Lo zarato del Danubio',
                primari: [
                    B.fede('La Lega Santa', ISLAM, 3, null, 'fra Balcani e Anatolia'),
                    B.possiedi('La Transilvania', ['Northern_Transylvania', 'Banat'], 8),
                    B.possiedi('Il Bosforo', ['Eastern_Thrace', 'Northern_Thrace'], 10),
                    B.possiedi('La Crimea', ['Taurida', 'Crimea'], 0, { prep: 'flotta' })
                ],
                titoli: ['La prima stampa', 'Le vie del grano', "I monasteri dell'Athos", "L'esercito permanente"] },
            7: { tema: 'Le insurrezioni',
                primari: [
                    B.confine('Čiprovtsi', 10),
                    B.possiedi('La Morea', ['Attica', 'Peloponnese'], 0),
                    B.possiedi("L'Ucraina", ['Kiev', 'Chernihiv', 'Kharkov'], 0),
                    B.possiedi('Il Danubio difeso', ['Banat', 'Northern_Serbia', 'Wallachia'], 8)
                ],
                titoli: ['Paisij di Hilendar', 'I mercanti di Čiprovtsi', 'Il regno che si governa', 'La pace armata'] },
            8: { tema: 'La rinascita',
                primari: [
                    B.regione("Le terre dello zarato", 'BALCANI', 5, 'dei Balcani'),
                    B.possiedi('Gli Stretti', ['Eastern_Thrace', 'Hudavendigar'], 0),
                    B.possiedi('La Russia alle porte', ['Bessarabia', 'Moldavia'], 10),
                    B.regione('La Grecia', 'GREECE', 3, 'di Grecia')
                ],
                titoli: ['La Storia slavo-bulgara', 'Le scuole bulgare', 'Il risveglio', 'I nuovi commerci'] }
        }
    });
})(typeof window !== 'undefined' ? window : globalThis);
