// ====================== MOTORE DI BATTAGLIA ======================
// Risoluzione di uno scontro fra due province, in base alle sole TRUPPE
// (pedine "soldato"): A = soldati impegnati dall'attaccante, D = soldati del
// difensore. Funzione PURA e senza dipendenze dal DOM: dati A, D (e un RNG
// opzionale) restituisce vincitore e perdite. La UI/aggancio ai click verra'
// costruita a parte; qui c'e' solo la matematica.
//
// Modello (vedi anche il regolamento §9):
//   Difesa effettiva  Deff = D + bonus struttura   (Citta'/Capitale +1, Fortezza +2;
//   sono esclusive, quindi al piu' uno). Le mura difendono anche a guarnigione vuota (D=0).
//   Probabilita' di vittoria dell'attaccante   P_A = A^k / (A^k + Deff^k)
//   L'esponente k amplifica il vantaggio numerico (chi e' piu' grande non e'
//   solo proporzionalmente favorito, ha un vantaggio extra) e lo decide il
//   TERRENO della provincia attaccata (js/terrain.js): k = 2.6 in pianura, dove
//   l'armata numerosa schiera tutti i suoi uomini; k = 1.4 fra monti, gole e
//   paludi, dove il fronte stretto annulla i numeri. Senza terreno k = 2, il
//   valore storico del gioco.
//   Esito:  u ~ U(0,1);  attaccante vince se  u < P_A,  altrimenti difensore.
//   L'attrito (perdite) si calcola sulle TRUPPE REALI (A, D), non su Deff: le mura
//   spostano la probabilita', non fanno vittime extra.
//   Incertezza  I = 4 P_A (1 - P_A)   (1 = 50/50, ~0 = esito quasi certo).
//
//   MERCENARI (§5.3): un mercenario e' un soldato a tutti gli effetti — presidio,
//   spostamenti, costi in soldati — TRANNE nel tiro di battaglia: e' pagato, non
//   giurato. Due effetti distinti, e la separazione E' il punto:
//     VALORE  rho medio 0.85: in linea vale meno di un suddito. Costo piccolo e
//             sempre presente, che sposta la MEDIA.
//     TENUTA  +/- 0.25: quanto renda davvero si sa solo sul campo. E' il prezzo
//             vero, e cresce solo con la QUOTA mercenaria — un'armata al 20% di
//             ventura oscilla del 5%, una tutta mercenaria del 25%.
//   Il tiro e' uno per SCHIERAMENTO (non uno per uomo): tiene il contingente o si
//   sfilaccia, non il singolo. Vale simmetrico anche in difesa, se no comprare
//   ventura per presidiare sarebbe gratis.
//     Truppe efficaci  A_eff = (A - mA) + mA*rho_A   e altrettanto per Deff
//     P_A = A_eff^k / (A_eff^k + Deff_eff^k)
//   Le PERDITE restano sulle truppe reali: la ventura sposta la probabilita', non
//   fa vittime extra — esattamente come le mura.
//
//   CAVALIERI (regola dell'utente 2026-11-27): un cavaliere e' un soldato
//   dappertutto TRANNE nel tiro di battaglia. Nessuna banda: il suo valore e'
//   certo. In ATTACCO vale 1,4 fanti in campo aperto e 0,8 in terreno chiuso
//   (monti, gole, foreste, paludi: js/terrain.js); all'assalto delle MURA del
//   difensore (il `fort`) vale 0,75 contro Citta'/Capitale e 0,65 contro una
//   Fortezza — una carica non scala un muro. Mura e terreno chiuso insieme:
//   vale il peggiore. In DIFESA vale 1, come un fante.
//     Truppe efficaci  A_eff = (A - mA - cA) + mA*rho_A + cA*kv_A
//   Le perdite restano sulle truppe reali, come per ventura e mura.
//
//   PERDITE — tutto ruota attorno all'EQUILIBRIO I = 4 P_A (1 - P_A) (0 = esito
//   scontato, 1 = perfetto 50/50): uno scontro serrato e' un bagno di sangue per
//   TUTTI, uno squilibrato costa poco a chi vince e polverizza chi perde. Ogni
//   media porta un tiro casuale (z ~ U(-1,1)) che garantisce imprevedibilita'
//   SEMPRE, anche in battaglia squilibrata; z sposta l'entita', non il vincitore.
//
//   CHI FA I MORTI E' CHI COMBATTE CONTRO DI TE (regola dell'utente): le perdite
//   non si misurano sul proprio esercito ma sulla FORZA DEL NEMICO, perche' tre
//   difensori non possono uccidere sei uomini solo perche' ne hai portati quindici.
//   La base delle perdite e' quindi il minore fra le proprie truppe e la forza
//   (in uomini, senza mura) dell'avversario moltiplicata per KILL_TERRAIN: fra
//   monti e paludi (chiuso, 1,3) ogni nemico costa un po' di piu' che in pianura
//   (aperto, 1). In uno scontro alla pari la base e' l'esercito intero e nulla
//   cambia; contro un pugno di difensori la base e' quel pugno.
//     base_W = min(W, forza_perdente * KILL_TERRAIN)
//
//   Perdite del VINCITORE (W = sue truppe):
//     loss_W = WIN_LOSS_MIN + (WIN_LOSS_MAX - WIN_LOSS_MIN) * I
//     mu_f   = clamp( loss_W * (1 + CASUALTY_SPREAD * z), 0, 0.95 )
//     C = min(W - 1, max(1, round(base_W * mu_f)))  (al vincitore resta sempre >= 1;
//         almeno un caduto se dall'altra parte qualcuno ha combattuto)
//   20-contro-13 (I alto) dissangua chi vince; 20-contro-5 (I basso) no;
//   15-contro-3 in montagna costa ~2 uomini, mai la meta' dell'esercito.
//
//   Vince l'attaccante -> CONQUISTA: il difensore perde tutte le truppe,
//   l'attaccante conserva A - C ed entra nella provincia.
//   Vince il difensore -> l'attaccante RIPIEGA (non piu' annientato): perde una
//   FRAZIONE delle truppe impegnate, tanto piu' grande quanto piu' la battaglia
//   era pari — stessa direzione delle perdite del vincitore, non il contrario
//   (e con la stessa base: non piu' di quanti il difensore possa abbatterne):
//     base_L = min(A, forza_difensore * KILL_TERRAIN)
//     loss_L = ROUT_LOSS_MIN + (ROUT_LOSS_MAX - ROUT_LOSS_MIN) * I
//     mu_l   = clamp( loss_L * (1 + CASUALTY_SPREAD * zr), 0, 0.95 )
//     persi  = max(1, round(base_L * mu_l))  (sconfitta = almeno un caduto)
//   Scontro sproporzionato perso -> pochi caduti (chi vince aveva pochi uomini
//   per far danno); scontro pari perso -> un bagno di sangue anche per chi
//   perde. Il difensore conserva D - C. (Lo sbarco §9.2 resta totale: la
//   ritirata la applica game-actions, solo all'attacco di terra.)
//
//   IL LIMITE DI CONQUISTA (regola dell'utente, "non è concepibile che 5 uomini
//   ne uccidano 15 in un solo attacco"): sotto i 2 attaccanti ogni 3 difensori
//   (CONQUEST_RATIO, in forza effettiva, mura escluse perche' non uccidono) la
//   provincia non puo' cadere: P_A = 0. E' la stessa idea di KILL_TERRAIN vista
//   dall'altra parte: chi fa i morti e' chi ti combatte contro. Chi e' in forte
//   inferiorita' e viene respinto paga di piu' (ROUT_OUTNUMBERED) e fa meno morti
//   (radice di forzaA/forzaD): raramente ne fa piu' di quanti ne subisce.
//
//   I DUE ATTACCHI (regola dell'utente): con piu' di TWO_CHARGE_MIN uomini per
//   parte una battaglia si divide in due, cosi' chi attacca vede come va e decide
//   se proseguire. firstCharge e' l'esito intermedio: perdite per entrambi,
//   nessuna conquista. Il secondo attacco e' un normale resolveBattle. Il tiro
//   FIRST_SWING e' ANTICORRELATO (se uno va bene l'altro va male): con perdite
//   simili per le due parti le proporzioni non cambierebbero mai, e la scelta di
//   fermarsi sarebbe finta. Chi non puo' fermarsi (sbarchi, editti, crociate,
//   razzie) passa da resolveFullBattle, che fa i due attacchi di seguito.

(function (root) {
    'use strict';

    function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }

    // Arrotondamento A SORTE dei caduti: la parte decimale e' la probabilita' di
    // un morto in piu' (1,3 -> 1 sette volte su dieci, 2 tre volte). La media
    // resta quella del conto; un arrotondamento secco invece la schiaccia sui
    // piccoli numeri — 15-contro-3 in pianura, ~1,1 attesi, dava SEMPRE 1, mai 2
    // (regola dell'utente: "delle volte anche 2 perdite").
    function roundRand(x, rng) {
        const f = Math.floor(x);
        return f + (rng() < x - f ? 1 : 0);
    }

    // Esponente di default: nessun terreno = il valore storico del gioco.
    const DEFAULT_EXP = 2;

    // Probabilita' di vittoria dell'attaccante, sola. E' l'UNICO posto in cui la
    // formula vive: il pronostico della plancia e quello del bot chiamano qui,
    // cosi' quel che si promette al giocatore e quel che poi succede non possono
    // divergere. Deff = difensori + bonus struttura; k = esponente del terreno.
    function winChance(A, Deff, k) {
        A = Math.max(0, A);
        Deff = Math.max(0, Deff);
        if (A <= 0) return 0;
        k = (k > 0) ? k : DEFAULT_EXP;
        const a = Math.pow(A, k), d = Math.pow(Deff, k);
        return a / (a + d);        // A>0 => denominatore > 0 (Deff=0 => 1)
    }

    // ====================== IL LIMITE DI CONQUISTA ======================
    // Quanti difensori puo' abbattere ogni attaccante, al massimo: 1,5 vuol dire 2
    // attaccanti ogni 3 difensori. Si misura sulla FORZA in uomini (ventura e
    // cavalieri compresi), le mura no: spostano la probabilita', non uccidono.
    const CONQUEST_RATIO = 1.5;
    function canConquer(forzaA, forzaD) { return forzaA * CONQUEST_RATIO >= forzaD; }
    // winChance col limite: `dEff` comprende le mura, che qui si tolgono.
    function conquestChance(forzaA, dEff, fort, k) {
        return canConquer(forzaA, Math.max(0, dEff - (fort || 0))) ? winChance(forzaA, dEff, k) : 0;
    }

    // ====================== I DUE ATTACCHI ======================
    const TWO_CHARGE_MIN = 10;   // PIU' di tanti uomini per parte: due attacchi
    const FIRST_LOSS = 0.30;     // quota media persa nel primo attacco
    const FIRST_SWING = 0.70;    // quanto puo' scartare, a favore di uno e a danno dell'altro
    function needsTwoCharges(A, D) { return A > TWO_CHARGE_MIN && D > TWO_CHARGE_MIN; }

    // ====================== MERCENARI (§5.3) ======================
    // Le due manopole della ventura. Sono QUI e non sparse: chi vuole mercenari
    // piu' leggeri alza MERC_VALUE e abbassa MERC_SPREAD, e non deve toccare
    // altro — pronostico della plancia e testa dell'IA leggono da qui.
    const MERC_VALUE = 1;       // quanto vale in linea un mercenario, in media (regola
                                // dell'utente 2026-11-27: come un soldato, ma incerto)
    const MERC_SPREAD = 0.25;   // di quanto quel valore puo' scartare, sul campo
    const MERC_MIN = MERC_VALUE - MERC_SPREAD;
    const MERC_MAX = MERC_VALUE + MERC_SPREAD;

    // ====================== CAVALIERI ======================
    // Le manopole del cavaliere, tutte qui: plancia e IA leggono da qui.
    // Regola dell'utente 2026-11-27, valori ASSOLUTI (in fanti), non moltiplicati:
    //   attacco in campo aperto 1,4 · in terreno chiuso 0,8 (20% meno di un fante)
    //   assalto a Citta'/Capitale 0,75 (25% meno) · a Fortezza 0,65 (35% meno)
    //   in DIFESA vale 1, come un fante.
    // Mura e terreno chiuso insieme: vale il peggiore dei due.
    const KNIGHT_VALUE = 1.4;     // in attacco, in campo aperto: +40% su un fante
    const KNIGHT_VS_CITY = 0.75;  // all'assalto di una Citta' o di una Capitale
    const KNIGHT_VS_FORT = 0.65;  // all'assalto di una Fortezza
    const KNIGHT_DEFENCE = 1;     // in difesa, ovunque

    // Il terreno (regola dell'utente): fra monti e paludi la carica non c'e'.
    // Chiave = Terrain key della provincia contesa; senza terreno = aperto.
    const KNIGHT_TERRAIN = { aperto: KNIGHT_VALUE, chiuso: 0.8 };
    function knightTerrain(terreno) {
        const t = KNIGHT_TERRAIN[terreno];
        return t > 0 ? t : KNIGHT_VALUE;
    }

    // ====================== CANNONI (regola dell'utente 2026-12-11) ======================
    // Il pezzo d'assedio: il contrario del cavaliere. Il cavaliere teme le mura
    // (vale meno contro Città/Fortezza); il cannone è fatto apposta per
    // sfondarle, quindi le mura lo rendono PIÙ forte, non meno. Stesso schema di
    // KNIGHT_*, segno invertito sulla componente mura.
    //   attacco in campo aperto 2,5 fanti · in terreno chiuso 2 (un pezzo
    //   fisso soffre meno la marcia di un cavaliere, ma non è comunque agile)
    //   assalto a Città/Capitale 3,0 · a Fortezza 3,5 — l'unica truppa che le
    //   mura rafforzano invece di frenare.
    //   in DIFESA vale 2: una batteria che para il colpo, non solo lo tira.
    //   (campo e difesa alzati dall'utente il 2026-12-23: erano 2 / 1,5 / 1,5)
    const CANNON_VALUE = 2.5;      // in attacco, in campo aperto
    const CANNON_VS_CITY = 3.0;    // all'assalto di una Città o di una Capitale
    const CANNON_VS_FORT = 3.5;    // all'assalto di una Fortezza
    const CANNON_DEFENCE = 2.0;    // in difesa, ovunque

    const CANNON_TERRAIN = { aperto: CANNON_VALUE, chiuso: 2.0 };
    function cannonTerrain(terreno) {
        const t = CANNON_TERRAIN[terreno];
        return t > 0 ? t : CANNON_VALUE;
    }

    // Quanto vale un cannone che ATTACCA: il MIGLIORE fra il valore di campo (lo
    // penalizza solo il terreno) e il valore d'assedio (se c'è un muro da
    // sfondare) — mai il peggiore, come invece fa il cavaliere con knightAttackValue.
    function cannonAttackValue(fort, terreno) {
        fort = Math.max(0, Math.floor(fort || 0));
        const campo = cannonTerrain(terreno);
        const mura = fort >= fortThreshold() ? CANNON_VS_FORT : fort >= 1 ? CANNON_VS_CITY : 0;
        return Math.round(Math.max(campo, mura) * 100) / 100;
    }
    // ...e uno che DIFENDE: vale una batteria fissa, mura o non mura, monti o pianura.
    function cannonDefenceValue(terreno) {
        return CANNON_DEFENCE;
    }

    // Soglia del bonus mura che vuol dire Fortezza (GameRules.FORT_BONUS = 2;
    // Citta'/Capitale = 1). Letta dal motore se c'e', cosi' non divergono.
    function fortThreshold() {
        return (root.GameRules && root.GameRules.FORT_BONUS) || 2;
    }

    // Quanto vale un cavaliere che ATTACCA, dato il bonus mura del difensore
    // (GameRules.defenceBonus: 0 nessuna, 1 Citta'/Capitale, 2 Fortezza) e il
    // terreno della provincia attaccata.
    function knightAttackValue(fort, terreno) {
        fort = Math.max(0, Math.floor(fort || 0));
        const campo = knightTerrain(terreno);
        const mura = fort >= fortThreshold() ? KNIGHT_VS_FORT : fort >= 1 ? KNIGHT_VS_CITY : Infinity;
        return Math.round(Math.min(campo, mura) * 100) / 100;
    }
    // ...e uno che DIFENDE: vale un fante, mura o non mura, monti o pianura.
    function knightDefenceValue(terreno) {
        return KNIGHT_DEFENCE;
    }

    // ====================== PERDITE E RITIRATA (§9) ======================
    // Le manopole delle perdite, tutte qui. Tutto ruota attorno all'EQUILIBRIO
    // della battaglia I = 4*P_A*P_D (0 = esito scontato, 1 = perfetto 50/50):
    // uno scontro serrato e' un bagno di sangue per TUTTI, uno squilibrato costa
    // poco a chi vince e polverizza chi perde.
    //
    // 1) Perdite del VINCITORE: frazione media persa, cresce con I. Lopsided
    //    (I->0) paga il 60% della forza nemica; battaglia pari (I->1) resta con
    //    un pugno di uomini. Cosi' 20-contro-13 dissangua chi vince, 20-contro-5 no.
    const WIN_LOSS_MIN = 0.60;  // frazione persa dal vincitore in uno scontro scontato (regola
                                // dell'utente: a 0,35 si perdevano pochissime truppe — ora ogni
                                // difensore costa ~2/3 di uomo in pianura, ~1 in montagna)
    const WIN_LOSS_MAX = 0.90;  // ...e in un perfetto 50/50
    // 2) Perdite dell'attaccante SCONFITTO (ripiega, non e' annientato): frazione
    //    media che NON torna a casa, cresce con l'EQUILIBRIO I come le perdite
    //    del vincitore (§ sopra) — non il contrario. Un piccolo che sbaraglia un
    //    grande non puo' infliggergli piu' morti di quanti uomini abbia lui
    //    stesso da menare le mani: se lo scontro era nettamente sproporzionato
    //    sulla carta (I basso), la sconfitta e' rapida e pulita per ENTRAMBI —
    //    il perdente si ritira con poche perdite, non annientato da un pugno di
    //    difensori. Solo uno scontro alla pari (I alto), vinto o perso, e' un
    //    bagno di sangue per tutti. E' una FRAZIONE, cosi' scala con la taglia
    //    dell'armata.
    const ROUT_LOSS_MIN = 0.50; // frazione persa in una sconfitta netta (scontro sproporzionato)
    const ROUT_LOSS_MAX = 0.70; // ...e in uno scontro alla pari perso
    // ...e quanto in piu' paga chi attacca in inferiorita' (si somma per 1 - A/D):
    // 5 contro 15 vengono respinti con perdite gravi, senza far piu' morti di loro.
    const ROUT_OUTNUMBERED = 0.35;
    // 3) Ampiezza casuale attorno a OGNI media (z ~ U(-1,1)): garantisce
    //    imprevedibilita' SEMPRE, anche in una battaglia squilibrata.
    const CASUALTY_SPREAD = 0.35;
    // I morti del difensore che respinge oscillano di piu': e' da qui che esce la
    // piccola probabilita' che pochi attaccanti ne facciano piu' di quanti ne subiscono.
    const REPEL_SPREAD = 0.55;
    // 4) Quanti morti fa ogni uomo del nemico, a seconda del terreno della
    //    provincia contesa: e' il tetto della base delle perdite (vedi sopra).
    //    Fra monti e paludi si muore di piu', ma tre difensori restano tre.
    const KILL_TERRAIN = { aperto: 1, chiuso: 1.3 };
    function killTerrain(terreno) {
        const t = KILL_TERRAIN[terreno];
        return t > 0 ? t : 1;
    }

    // Resa del contingente di ventura per un tiro z ~ U(-1,1).
    function mercYield(z) { return clamp(MERC_VALUE + MERC_SPREAD * z, 0, 2); }

    // Truppe EFFICACI: i regolari valgono 1, i mercenari `rho`. Funziona anche su
    // Deff (= difensori + mura): si toglie merc*(1-rho), e le mura non sono uomini
    // di ventura, quindi non ne vengono toccate.
    // I CAVALIERI (cav, che valgono kv l'uno) si sommano allo stesso modo: sono
    // uomini fuori dalla ventura, quindi la loro quota si conta su n - merc.
    // I CANNONI (cann, che valgono kvc l'uno — regola dell'utente 2026-12-11) si
    // sommano nello stesso modo, sulla quota che resta dopo ventura e cavalieri.
    function effective(n, merc, rho, cav, kv, cann, kvc) {
        n = Math.max(0, n);
        merc = clamp(merc || 0, 0, n);
        cav = clamp(cav || 0, 0, Math.max(0, n - merc));
        cann = clamp(cann || 0, 0, Math.max(0, n - merc - cav));
        const k = (kv > 0) ? kv : KNIGHT_VALUE;
        const kc = (kvc > 0) ? kvc : CANNON_VALUE;
        return Math.max(0, n - merc * (1 - rho) + cav * (k - 1) + cann * (kc - 1));
    }

    // Punti di quadratura sulla U(-1,1) (regola del punto medio, 5 celle): serve a
    // fare la media della PROBABILITA', non la probabilita' della media — con un
    // esponente le due cose non coincidono.
    const QUAD = [-0.8, -0.4, 0, 0.4, 0.8];

    // PRONOSTICO ONESTO. Con dei mercenari in campo la risposta non e' un numero
    // ma una banda: `p` e' la media (quel che si promette al giocatore), `min` e
    // `max` gli estremi (quel che si rischia). Senza mercenari i tre valori
    // coincidono e si torna esattamente a winChance. E' l'unico posto da cui
    // plancia e IA leggono un pronostico: se divergessero, il gioco mentirebbe.
    // CAVALIERI: `cavA`/`cavD` quanti per parte; `fort` (il bonus mura, gia'
    // sommato in Deff) serve solo a sapere quanto vale un cavaliere che attacca.
    // CANNONI: `cannA`/`cannD` quanti per parte, stessa idea (regola dell'utente
    // 2026-12-11) ma il loro valore CRESCE con le mura invece di calare.
    function winForecast(A, Deff, k, mercA, mercD, cavA, cavD, fort, terreno, cannA, cannD) {
        A = Math.max(0, A); Deff = Math.max(0, Deff);
        mercA = clamp(Math.floor(mercA || 0), 0, A);
        mercD = clamp(Math.floor(mercD || 0), 0, Deff);
        cavA = clamp(Math.floor(cavA || 0), 0, A - mercA);
        cavD = clamp(Math.floor(cavD || 0), 0, Deff - mercD);
        cannA = clamp(Math.floor(cannA || 0), 0, Math.max(0, A - mercA - cavA));
        cannD = clamp(Math.floor(cannD || 0), 0, Math.max(0, Deff - mercD - cavD));
        const kvA = knightAttackValue(fort, terreno), kvD = knightDefenceValue(terreno);
        const kvcA = cannonAttackValue(fort, terreno), kvcD = cannonDefenceValue(terreno);
        fort = Math.max(0, fort || 0);
        const extra = {
            cavA: cavA, cavD: cavD, kvA: kvA, kvD: kvD,
            cannA: cannA, cannD: cannD, kvcA: kvcA, kvcD: kvcD
        };
        if (!mercA && !mercD) {
            const p = conquestChance(effective(A, 0, 1, cavA, kvA, cannA, kvcA), effective(Deff, 0, 1, cavD, kvD, cannD, kvcD), fort, k);
            return Object.assign({ p: p, min: p, max: p, banda: 0, mercA: 0, mercD: 0 }, extra);
        }
        let s = 0;
        for (let i = 0; i < QUAD.length; i++) {
            const ea = effective(A, mercA, mercYield(QUAD[i]), cavA, kvA, cannA, kvcA);
            for (let j = 0; j < QUAD.length; j++) {
                s += conquestChance(ea, effective(Deff, mercD, mercYield(QUAD[j]), cavD, kvD, cannD, kvcD), fort, k);
            }
        }
        // Il caso peggiore e' la mia ventura che si sfalda MENTRE regge la sua.
        const min = conquestChance(effective(A, mercA, MERC_MIN, cavA, kvA, cannA, kvcA), effective(Deff, mercD, MERC_MAX, cavD, kvD, cannD, kvcD), fort, k);
        const max = conquestChance(effective(A, mercA, MERC_MAX, cavA, kvA, cannA, kvcA), effective(Deff, mercD, MERC_MIN, cavD, kvD, cannD, kvcD), fort, k);
        return Object.assign({
            p: s / (QUAD.length * QUAD.length),
            min: min, max: max, banda: max - min,
            mercA: mercA, mercD: mercD
        }, extra);
    }

    // Risolve una battaglia. rng() opzionale: deve restituire U(0,1) (default
    // Math.random); iniettabile per test deterministici. `esponente` viene dal
    // terreno della provincia attaccata (Terrain.exponent); omesso vale 2.
    // Restituisce null se non c'e' battaglia possibile (nessuna truppa da
    // entrambe le parti). Tutti i valori casuali e intermedi vengono restituiti
    // per trasparenza/log.
    // IL GENERALE IN DIFESA (regola dell'utente 2026-11-27): `genD` = uomini che
    // il Generale della provincia attaccata vale in battaglia (2, o 0 se non
    // c'e'). Contano come difensori VERI — nella probabilita', nella forza che fa
    // i morti e nel limite di conquista — ma non sono soldati: non subiscono
    // perdite (il Generale cade solo con la provincia, game-actions).
    // IL GENERALE IN ATTACCO (regola dell'utente 2026-12-02): `genA` = uomini che
    // vale il Generale che guida l'assalto (2, o 0). Si sommano alla forza
    // dell'attaccante come uomini veri, ma non sono soldati: le perdite cadono
    // sulle truppe. Il Generale e' l'ULTIMO a cadere — muore solo se non resta
    // nessun superstite (lo decide game-actions su attackerSurvivors).
    function resolveBattle(A, D, fort, rng, esponente, mercA, mercD, cavA, cavD, terreno, genD, genA, cannA, cannD) {
        // Retro-compat: se il 3o argomento e' una funzione, e' il rng (nessun bonus).
        if (typeof fort === 'function') { rng = fort; fort = 0; }
        rng = rng || Math.random;
        A = Math.max(0, Math.floor(A));
        D = Math.max(0, Math.floor(D));
        fort = Math.max(0, Math.floor(fort || 0)); // bonus difensivo: Citta'/Capitale +1, Fortezza +2
        genD = Math.max(0, Math.floor(genD || 0));
        genA = Math.max(0, Math.floor(genA || 0));
        const k = (esponente > 0) ? esponente : DEFAULT_EXP;
        if (A === 0) return null;                   // niente attacco senza truppe impegnate

        // Difensori "virtuali": le mura difendono anche a guarnigione vuota (D=0);
        // il Generale vale i suoi uomini.
        const Deff = D + fort + genD;

        // La ventura tira la sua TENUTA, un tiro per schieramento. Si tira SOLO se
        // ce n'e': senza mercenari la sequenza casuale resta identica a prima,
        // quindi i test con rng iniettato non cambiano di una virgola.
        mercA = clamp(Math.floor(mercA || 0), 0, A);
        mercD = clamp(Math.floor(mercD || 0), 0, D);
        const rhoA = mercA ? mercYield(rng() * 2 - 1) : 1;
        const rhoD = mercD ? mercYield(rng() * 2 - 1) : 1;
        // CAVALIERI: nessun tiro, il loro valore e' certo. In attacco lo decidono
        // le mura del difensore, in difesa vale sempre KNIGHT_VALUE.
        cavA = clamp(Math.floor(cavA || 0), 0, A - mercA);
        cavD = clamp(Math.floor(cavD || 0), 0, D - mercD);
        // CANNONI: stesso principio, nessun tiro — ma le mura li rendono più forti.
        cannA = clamp(Math.floor(cannA || 0), 0, Math.max(0, A - mercA - cavA));
        cannD = clamp(Math.floor(cannD || 0), 0, Math.max(0, D - mercD - cavD));
        const kvA = knightAttackValue(fort, terreno), kvD = knightDefenceValue(terreno);
        const kvcA = cannonAttackValue(fort, terreno), kvcD = cannonDefenceValue(terreno);
        const Aeff = effective(A, mercA, rhoA, cavA, kvA, cannA, kvcA) + genA;
        const DeffM = effective(Deff, mercD, rhoD, cavD, kvD, cannD, kvcD);

        // Chi fa i morti: la FORZA in uomini di ciascuna parte (ventura e
        // cavalieri compresi, le MURA no — spostano la probabilita', non uccidono).
        // effective() e' lineare, quindi togliere `fort` da DeffM da' gli uomini.
        const kt = killTerrain(terreno);
        const forzaA = Aeff, forzaD = Math.max(0, DeffM - fort);

        // L'equilibrio I si misura sulla probabilita' della formula: il limite di
        // conquista decide se la provincia puo' cadere, non quanto e' serrato lo scontro.
        const rawP = winChance(Aeff, DeffM, k);
        const P_A = canConquer(forzaA, forzaD) ? rawP : 0;
        const P_D = 1 - P_A;
        const I = 4 * rawP * (1 - rawP);

        const u = rng();
        const attackerWins = u < P_A;

        // Vincitore in termini di truppe iniziali.
        const W = attackerWins ? A : D;
        // Quanto l'attaccante e' in inferiorita': 1 alla pari o in vantaggio.
        const ratio = forzaD > 0 ? Math.min(1, forzaA / forzaD) : 1;
        // Respinti in pochi, si fanno meno morti della forza che si ha.
        const baseW = Math.min(W, (attackerWins ? forzaD : forzaA) * kt) * (attackerWins ? 1 : Math.sqrt(ratio));

        // Perdite del VINCITORE: frazione media legata all'EQUILIBRIO I, piu' un
        // tiro casuale che garantisce imprevedibilita' anche in uno scontro
        // squilibrato. Piu' la battaglia e' pari, piu' anche chi vince si dissangua
        // — ma sempre su una base che il nemico puo' davvero abbattere.
        const z = rng() * 2 - 1;                             // U(-1,1)
        const lossW = WIN_LOSS_MIN + (WIN_LOSS_MAX - WIN_LOSS_MIN) * I;
        const muF = clamp(lossW * (1 + (attackerWins ? CASUALTY_SPREAD : REPEL_SPREAD) * z), 0, 0.95);
        const minC = (attackerWins ? D : A) > 0 ? 1 : 0;     // chi ha combattuto fa almeno un morto
        const C = Math.max(0, Math.min(W - 1, Math.max(minC, roundRand(baseW * muF, rng)))); // vincitore tiene >= 1
        const winnerSurvivors = W - C;

        // ESITO PER I DUE SCHIERAMENTI.
        //   Vince l'attaccante -> CONQUISTA: il difensore e' spazzato via (la
        //   provincia cambia mano, non puo' restare presidiata dal vinto).
        //   Vince il difensore -> l'attaccante RIPIEGA, non e' piu' annientato:
        //   perde una FRAZIONE delle truppe impegnate, tanto piu' grande quanto
        //   piu' la battaglia era equilibrata — stessa logica delle perdite del
        //   vincitore (§ sopra), non il contrario: uno scontro nettamente
        //   sproporzionato e' una sconfitta rapida e pulita anche per chi perde.
        //   Almeno un caduto sempre; la rotta totale (0 superstiti) esce solo
        //   nella coda alta di `I`, quindi di rado. E' game-actions a riportare i
        //   superstiti alla provincia di partenza; lo sbarco resta totale (§9.2).
        let attackerSurvivors, defenderSurvivors, zr = 0, lossL = 0, muL = 0;
        if (attackerWins) {
            attackerSurvivors = winnerSurvivors;
            defenderSurvivors = 0;
        } else {
            defenderSurvivors = winnerSurvivors;
            zr = rng() * 2 - 1;                              // U(-1,1), tiro della ritirata
            lossL = ROUT_LOSS_MIN + (ROUT_LOSS_MAX - ROUT_LOSS_MIN) * I + ROUT_OUTNUMBERED * (1 - ratio);
            muL = clamp(lossL * (1 + CASUALTY_SPREAD * zr), 0, 0.95);
            const baseL = Math.min(A, forzaD * kt);          // non piu' di quanti il difensore ne abbatta
            const lost = Math.min(A, Math.max(1, roundRand(baseL * muL, rng))); // sconfitta = almeno un caduto
            attackerSurvivors = Math.max(0, A - lost);
        }

        return {
            attackerWins: attackerWins,
            winner: attackerWins ? 'attacker' : 'defender',
            attackerSurvivors: attackerSurvivors,
            defenderSurvivors: defenderSurvivors,
            losses: C,                 // truppe perse dal vincitore
            // Valori diagnostici (utili per log/animazioni/bilanciamento):
            fort: fort, genD: genD, genA: genA, Deff: Deff, esponente: k,
            // Ventura (§5.3): quanti erano e quanto hanno reso. Il rapporto di
            // battaglia li mostra — e' la parte di esito che il giocatore non
            // puo' dedurre da solo.
            mercA: mercA, mercD: mercD, rhoA: rhoA, rhoD: rhoD,
            // Cavalieri in campo e quanto valeva ciascuno (in attacco dipende dalle mura).
            cavA: cavA, cavD: cavD, kvA: kvA, kvD: kvD,
            // Cannoni in campo: stesso conto, ma le mura li fanno rendere di più.
            cannA: cannA, cannD: cannD, kvcA: kvcA, kvcD: kvcD,
            Aeff: Aeff, DeffMerc: DeffM,
            P_A: P_A, P_D: P_D, I: I,
            u: u, z: z, zr: zr,
            lossW: lossW, muF: muF, lossL: lossL, muL: muL
        };
    }

    // Quanti della ventura, dei cavalieri e dei cannoni restano dopo `perdite`:
    // la ventura cade per prima, poi fanti, cavalieri e cannoni in proporzione
    // (come in game-actions — GameRules.casualtySplit fa lo stesso conto).
    function afterLosses(n, merc, cav, perdite, cann) {
        cann = cann || 0;
        const mercLeft = Math.max(0, merc - perdite);
        const resto = Math.max(0, perdite - merc);
        const regolari = Math.max(0, n - merc);
        const quotaPool = cav + cann;
        let cavLeft = cav, cannLeft = cann;
        if (quotaPool > 0) {
            const perseQuote = Math.min(quotaPool, Math.round(resto * quotaPool / regolari));
            const perseCav = Math.round(perseQuote * cav / quotaPool);
            cavLeft = Math.max(0, cav - perseCav);
            cannLeft = Math.max(0, cann - (perseQuote - perseCav));
        }
        const rimasti = Math.max(0, n - perdite);
        const rimastiNonMerc = Math.max(0, rimasti - mercLeft);
        if (cavLeft + cannLeft > rimastiNonMerc) {
            // Clamp proporzionale: non più di quanti uomini restino davvero.
            const scala = rimastiNonMerc / Math.max(1, cavLeft + cannLeft);
            cavLeft = Math.floor(cavLeft * scala);
            cannLeft = Math.max(0, rimastiNonMerc - cavLeft);
        }
        return { n: rimasti, merc: mercLeft, cav: cavLeft, cann: cannLeft };
    }

    // IL PRIMO ATTACCO: stessi argomenti di resolveBattle. Nessuno conquista e
    // nessuno resta a zero; `vittoria` e' chi ne esce meglio: piu' morti inflitti,
    // a pari morti la quota piu' piccola del proprio esercito, a pari quota no.
    function firstCharge(A, D, fort, rng, esponente, mercA, mercD, cavA, cavD, terreno, genD, genA, cannA, cannD) {
        rng = rng || Math.random;
        A = Math.max(0, Math.floor(A));
        D = Math.max(0, Math.floor(D));
        fort = Math.max(0, Math.floor(fort || 0));
        genD = Math.max(0, Math.floor(genD || 0));   // il Generale fa morti, non ne subisce
        genA = Math.max(0, Math.floor(genA || 0));   // idem quello che guida l'assalto
        const k = (esponente > 0) ? esponente : DEFAULT_EXP;
        mercA = clamp(Math.floor(mercA || 0), 0, A);
        mercD = clamp(Math.floor(mercD || 0), 0, D);
        cavA = clamp(Math.floor(cavA || 0), 0, A - mercA);
        cavD = clamp(Math.floor(cavD || 0), 0, D - mercD);
        cannA = clamp(Math.floor(cannA || 0), 0, Math.max(0, A - mercA - cavA));
        cannD = clamp(Math.floor(cannD || 0), 0, Math.max(0, D - mercD - cavD));
        const rhoA = mercA ? mercYield(rng() * 2 - 1) : 1;
        const rhoD = mercD ? mercYield(rng() * 2 - 1) : 1;
        const kvA = knightAttackValue(fort, terreno), kvD = knightDefenceValue(terreno);
        const kvcA = cannonAttackValue(fort, terreno), kvcD = cannonDefenceValue(terreno);
        const forzaA = effective(A, mercA, rhoA, cavA, kvA, cannA, kvcA) + genA;
        const forzaD = effective(D, mercD, rhoD, cavD, kvD, cannD, kvcD) + genD;
        const kt = killTerrain(terreno);
        const z = rng() * 2 - 1;     // >0: va male a chi attacca; <0: va male a chi difende
        const lossA = clamp(roundRand(Math.min(A, forzaD * kt) * FIRST_LOSS * (1 + FIRST_SWING * z), rng), 1, A - 1);
        const lossD = clamp(roundRand(Math.min(D, forzaA * kt) * FIRST_LOSS * (1 - FIRST_SWING * z), rng), 1, D - 1);
        const vittoria = lossD > lossA || (lossD === lossA && lossA * D < lossD * A);
        const restaA = afterLosses(A, mercA, cavA, lossA, cannA), restaD = afterLosses(D, mercD, cavD, lossD, cannD);
        // La percentuale per il secondo attacco, se partono tutti i superstiti.
        const next = winForecast(restaA.n + genA, restaD.n + fort + genD, k, restaA.merc, restaD.merc, restaA.cav, restaD.cav, fort, terreno, restaA.cann, restaD.cann);
        const Deff = D + fort + genD;
        return {
            intermedio: true, vittoria: vittoria,
            attackerWins: false, winner: vittoria ? 'attacker' : 'defender',
            attackerSurvivors: A - lossA, defenderSurvivors: D - lossD,
            losses: lossD, lossA: lossA, lossD: lossD, restaA: restaA, restaD: restaD,
            P_next: next.p,
            fort: fort, genD: genD, genA: genA, Deff: Deff, esponente: k,
            mercA: mercA, mercD: mercD, rhoA: rhoA, rhoD: rhoD,
            cavA: cavA, cavD: cavD, kvA: kvA, kvD: kvD,
            cannA: cannA, cannD: cannD, kvcA: kvcA, kvcD: kvcD,
            Aeff: forzaA, DeffMerc: forzaD + fort,
            P_A: next.p, P_D: 1 - next.p, I: 0, u: 0, z: z, zr: 0
        };
    }

    // La battaglia intera per chi non puo' fermarsi a meta' (sbarchi, spedizioni,
    // editti, crociate, razzie): stessi argomenti e stessi campi di resolveBattle,
    // con le perdite dei due attacchi sommate. Fino a 10 uomini per parte e' un
    // resolveBattle qualunque.
    function resolveFullBattle(A, D, fort, rng, esponente, mercA, mercD, cavA, cavD, terreno, genD, genA, cannA, cannD) {
        if (typeof fort === 'function') { rng = fort; fort = 0; }
        if (!needsTwoCharges(Math.floor(A), Math.floor(D))) {
            return resolveBattle(A, D, fort, rng, esponente, mercA, mercD, cavA, cavD, terreno, genD, genA, cannA, cannD);
        }
        const f = firstCharge(A, D, fort, rng, esponente, mercA, mercD, cavA, cavD, terreno, genD, genA, cannA, cannD);
        const fine = resolveBattle(f.restaA.n, f.restaD.n, fort, rng, esponente,
            f.restaA.merc, f.restaD.merc, f.restaA.cav, f.restaD.cav, terreno, genD, genA,
            f.restaA.cann, f.restaD.cann);
        return Object.assign({}, fine, {
            primoAttacco: f,
            losses: (fine.attackerWins ? f.lossA : f.lossD) + fine.losses
        });
    }

    const api = {
        resolveBattle: resolveBattle, winChance: winChance, winForecast: winForecast,
        firstCharge: firstCharge, resolveFullBattle: resolveFullBattle,
        needsTwoCharges: needsTwoCharges, canConquer: canConquer,
        CONQUEST_RATIO: CONQUEST_RATIO, TWO_CHARGE_MIN: TWO_CHARGE_MIN,
        mercYield: mercYield, effective: effective, clamp: clamp,
        knightAttackValue: knightAttackValue, knightDefenceValue: knightDefenceValue,
        KNIGHT_TERRAIN: KNIGHT_TERRAIN,
        KNIGHT_VALUE: KNIGHT_VALUE, KNIGHT_VS_CITY: KNIGHT_VS_CITY, KNIGHT_VS_FORT: KNIGHT_VS_FORT,
        KNIGHT_DEFENCE: KNIGHT_DEFENCE,
        cannonAttackValue: cannonAttackValue, cannonDefenceValue: cannonDefenceValue,
        CANNON_TERRAIN: CANNON_TERRAIN,
        CANNON_VALUE: CANNON_VALUE, CANNON_VS_CITY: CANNON_VS_CITY, CANNON_VS_FORT: CANNON_VS_FORT,
        CANNON_DEFENCE: CANNON_DEFENCE,
        afterLosses: afterLosses,
        DEFAULT_EXP: DEFAULT_EXP,
        MERC_VALUE: MERC_VALUE, MERC_SPREAD: MERC_SPREAD, MERC_MIN: MERC_MIN, MERC_MAX: MERC_MAX
    };

    // Espone sia come global browser (window.RisikoBattle) sia come modulo Node
    // (per test da riga di comando), senza build step.
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.RisikoBattle = api;
})(typeof window !== 'undefined' ? window : this);
