# Ciclo V (1400-1499, turni 41-50) — analisi, stime e proposta di obiettivi

Documento di lavoro, stessa forma di `docs/CICLO4_RICERCA.md`. Letto dal vivo
(`games/main`) al **turno 39**, con Polonia di turno (Impero, Castiglia, Delhi, Cina e Abbasidi
hanno già giocato il 39; mancano Bizantini, Rus', Ungheria, Inghilterra, Francia, Mori,
Selgiuchidi, Portogallo, Mali, Mongoli, Danimarca, Svezia, Giappone, Ayutthaya). Restano
quindi **quasi due turni** per chiudere il ciclo IV (39 e 40). Procedura:
`.claude/skills/obiettivi-ciclo/SKILL.md`.

**Intensità** — nel codice `eccedere` / `avanzare` / `resistere`; qui **AVANZARE / EQUILIBRATO /
DIFENDERE**, decise da `Objectives.passo()` a `closeCycle` (regole nel §1).

**Letture fatte col browser integrato**: Claude in Chrome non era collegato. Dati dal vivo
identici (`firebase.firestore()...games/main` + `Risiko.objectivesFor/objectiveContext`).

---

## 1. Esito del ciclo IV — dove sono e cosa manca

Per ogni regno: voci compiute (✔), cosa manca in numeri, probabilità di chiuderla in 2 turni,
**intensità prevista** per il ciclo V e **verdetto di taratura** (più complessi / simili / più semplici).
Le province di confronto per «province perse» sono quelle di fine ciclo III.

| Regno | ora | cosa manca | prob. | punti finali | intensità C5 | taratura |
|---|---|---|---|---|---|---|
| Inghilterra | 0/10 | **P** Piccardia e Normandia con 8: la Francia ha 16 e 15 uomini, la Piccardia confina con la Fiandra inglese (16). **S** cavalieri 7→8: 50 oro + 1 bestiame (ha 250 e 1). **T** Benessere 3→4 | P 3% · S 90% · T 35% | 3-5 | **AVANZARE** se almeno una voce (17 province = 17 di fine C3); EQUILIBRATO se zero | **più semplici** |
| Abbasidi | 10/10 ✔✔✔ | — | — | 10 | **AVANZARE** | **più complessi** |
| Sacro Impero | 10/10 ✔✔✔ | — | — | 10 | **AVANZARE** | **più complessi** |
| Francia | 7/10 (P, T ✔) | **S** Fortezza: 1500 oro (ha 1050, +450/turno con tassa dura, ma gioca il 40 con la reclutazione già spesa), 1 bestiame in meno (ha 1, ne servono 2) | 45% | 7 o 10 | **AVANZARE** se S, altrimenti **EQUILIBRATO** | simili |
| Castiglia | 2/10 (T ✔) | **P** Al-Rif e Fez cristiane: Al-Rif ha **29 uomini** mori. **S** legno 9→10: basta 1 | P 1% · S 85% | 2 o 5 | **AVANZARE** (15 province = 15; con 1 voce resta) | **più semplici** (P) |
| Rus' | 8/10 (P, S ✔) | **T** cavalieri 13→15: 100 oro ma **0 bestiame** in magazzino | 20% | 8 o 10 | **EQUILIBRATO** (AVANZARE solo se T) | simili |
| Polonia | 3/10 (S ✔) | **P** Pskov 4, Minsk 5, Vitebsk 6: servono 3 uomini (ha 12 a Mazovia). **T** Benessere 2→4: fuori portata | P 85% · T 5% | 8 | **EQUILIBRATO** (con o senza P) | simili |
| Bizantini | 5/10 (S, T ✔) | **P** 5 province d'Anatolia con 5 uomini: ne ha 0 su 5 (Konya 3, Kastamonu 4, le altre 1); l'esercito intero è 29 uomini | 2% | 5 | **AVANZARE** (2 su 3, 18 province > 17) | **più semplici** |
| Ungheria | 5/10 (S, T ✔) | **P** manca la Stiria: è dell'Impero con 9 uomini | 3% | 5 | **EQUILIBRATO** (19 > 16) | simili |
| Mori | 7/10 (P, T ✔) | **S** una conquista navale: ha **0 legno** e 0 navi | 10% | 7 | **EQUILIBRATO** (AVANZARE solo se S) | simili |
| Selgiuchidi | 5/10 (S, T ✔) | **P** Stavropol e Kuban sono della Rus' (4 e 5 uomini), Trabzon/Erzurum 6. Ha **14 province, ne aveva 18** | 2% | 5 | **DIFENDERE** (province perse → scende; già in fondo) | **più semplici** |
| Danimarca | 5/10 (S, T ✔) | **P** una provincia del regno inglese: nessuna confina, 0 navi | 2% | 5 | capitolo fisso | più semplici |
| Svezia | 5/10 (S, T ✔) | **P** Norrbotten ha, Finlandia 1/3 (Oulu); servono 2 province polacche (1 uomo ciascuna) | 25% | 5 | capitolo fisso | simili |
| Delhi | 7/10 + bonus 9/10 | **S** Città: oro 200, 0 argilla. **Bonus** 10ª provincia: neutrali a 3 uomini intorno a Punjab/Delhi | S 5% · B 50% | 7 (+5) | **DIFENDERE** | più semplici |
| Giappone | 7/10 + bonus 2/3 | **S** Città nel Kanto: oro 450 su 800. **Bonus** Busan (neutra, 2 uomini, accanto a Seoul 4) | S 10% · B 70% | 7 (+5) | **DIFENDERE** | più semplici |
| Ayutthaya | 0/10 + bonus 9/10 | **P** Pegu 1, Laos 1 a 3 uomini (ha Yunnan 7). **S** Sicurezza 2→4. **T** Mercato 600 (ha 350). **Bonus** +1 provincia | P 70% · S 20% · T 5% · B 70% | 5-8 (+5) | **EQUILIBRATO** se P | simili |
| Cina | 5/10 + bonus 7/12 | **T** Sicurezza 2→3. **Bonus** nasce a 12 nel vivo (non 6 come in `objectives.js`) | T 40% | 8 (+5?) | **AVANZARE** | simili |
| Portogallo, Mali, Mongoli | — | non hanno un binario: oggi solo la leva di dottrina | — | — | **nuovi, EQUILIBRATO** | — |
| Bulgaria | — | **0 province**: estinta, nessun obiettivo | — | — | — | — |

Punti: sono i punti **a chiusura**, stimati con le probabilità in tabella.

**Regole di `passo()`** (richiamate): Primario + 3 su 3 → AVANZARE · Primario fatto → EQUILIBRATO ·
2 su 3 senza perdere province → resta · 1 su 3 senza perdite → resta · altrimenti scende · Capitale
persa o ≤ 2 province → DIFENDERE. Le «province perse» sono rispetto a fine ciclo III.

**Peste**: finisce con il turno 40. Nel ciclo V **non** c'è nessuna Peste in gioco: nessun obiettivo di
Sanità (non è storico per il 1400 del gioco, e Sanità 0 non fa male a nessuno). Delhi, Giappone,
Ayutthaya e Cina hanno comunque Sanità 0.

**Novità del ciclo V**: i **cannoni** si sbloccano al turno 41 (`GameRules.UNLOCK_TURN.cannone`,
template `cannoni` già in `objectives.js`) e la **popolarità per città + Fedeltà** parte dal turno 41
(commit `5444b79`). Per i cannoni c'è un posto storico ovvio (Orbán a Costantinopoli 1453, i Bureau
francesi a Castillon 1453, le bombarde di Ferdinando a Ronda 1485): li uso in tre regni.
Nessun obiettivo per ora sulla Fedeltà: non c'è un template (vedi §4, nodi).

---

## 2. Il filo del secolo

- **La fine dei Cent'Anni (1415-1453)** — Azincourt 1415 e Enrico V in Normandia, **Troyes 1420**,
  Orléans e Giovanna d'Arco 1429, **Formigny 1450** e **Castillon 1453**. Calais resta inglese fino
  al 1558. In gioco la guerra si combatte **sulla Fiandra**: l'Inghilterra tiene Flanders con 16
  uomini, la Francia le sta intorno con 15-16 a Piccardia, Bassi Paesi francesi e Vallonia.
- **Granada (1482-1492)** e l'Atlantico — in gioco Granada è già castigliana. Rimangono Colombo (1492)
  e Napoli di Alfonso il Magnanimo (1442): Apulia, Abruzzo e Calabria sono bizantine con **1 uomo**.
- **I Portoghesi in Africa** — Ceuta 1415, la Costa dell'Oro (Elmina 1482, Windward/Ivory/Ghana).
- **Impero, Boemia, Ungheria** — Sigismondo e i **Hussiti** (1419-36), Federico III e il diritto sulla
  corona ungherese, **Mattia Corvino** (Moravia 1469, Vienna 1485). Il Primario dell'Impero e quello
  dell'Ungheria si toccano sulle stesse province.
- **Polonia, Lituania, Moscovia** — **Grunwald 1410**, Vitoldo prende Smolensk (1404), la **guerra dei
  Tredici anni** (1454-66), Ivan III annette **Novgorod** (1478) e finisce la Grande Orda all'**Ugra** (1480).
- **I Balcani e Costantinopoli** — **Varna 1444**, la **caduta di Costantinopoli (1453)**, la Morea (1460).
- **L'Oriente** — Tamerlano a Baghdad (1401), **Qara Qoyunlu / Aq Qoyunlu**; i Mamelucchi di Barsbay
  a **Cipro (1426)**; la Cina dei Ming: **Yongle** e **Zheng He**, **Tumu 1449**; il Giappone di **Ōnin (1467)**.
- **Il Nord** — l'**Unione di Kalmar** (Eric di Pomerania, il Sund 1429, Engelbrekt 1434, **Brunkeberg 1471**).
- **L'Africa** — Sunni Ali a Timbuktu (1468): la caduta del Mali.

---

## 3. Gli obiettivi del ciclo V — scelti dall'utente (2026-12-14)

La proposta mia è stata sostituita dalle scelte dell'utente. Il metodo che ne esce è in
`.claude/skills/obiettivi-ciclo/SKILL.md`, alla sezione «Il metodo dell'utente».

Verificato sullo stato vivo del turno 39: nessuna voce nasce compiuta.

| Regno | P (5) | S (3) | T (2) |
|---|---|---|---|
| Abbasidi | **Le steppe del Caspio** — Turkmenia, Khiva, Uralsk e Merv (Merz), con una Città fra esse | **Oltre Bab el-Mandeb** — una provincia del Corno d'Africa ⚠ | **Le bombarde del Califfo** — 2 cannoni |
| Sacro Impero | **L'ascesa degli Asburgo** — Frisia, Olanda e Gheldria *(rivisto il 2026-12-25)* | **La corona di San Venceslao** — Boemia e Moravia, 8 uomini ciascuna | **Wiener Neustadt** — una Fortezza |
| Castiglia | **Le guerre d'Italia** — Toscana, Emilia e Romagna, 3 uomini ciascuna | **Colombo, 1492** — 2 province dei Caraibi | **Il regno di Isabella** — Benessere 4 |
| Polonia | **Vitoldo sul Dnepr** — Kiev, Smolensk e Mogilev | **Gli ussari alati** — 10 cavalieri | **Le vie della Vistola** — 4 tipi di risorsa collegati |
| Bizantini | **Il mare dei Paleologi** — Creta con 10 uomini, Cipro, e una fra Libia, Matruh e Basso Egitto | **I dynatoi** — Sicurezza 4, politica verso la Nobiltà | **I granai di Tessalonica** — 3 scorte di ogni risorsa |
| Rus' | **Il Gran Principato** — Novgorod, Tobolsk, Surgut, Ob, Alto Enisej | **La reggia di Ivan III** — 4 Città (2 nuove) e Popolarità 4 | **Le fiere di Novgorod** — 4 scambi |
| Ungheria | **Mattia Corvino a Vienna** — Austria | **L'Esercito Nero** — 4 uomini su ogni provincia di confine coi regni senza alleanza esplicita (la non belligeranza non basta) | **Il rinascimento di Mattia** — Benessere 4 |
| Inghilterra | **Azincourt** — Bassi Paesi francesi, e 2 province sul continente in tutto | **Le Due Rose** — Popolarità 4, politica verso il Popolo | **Cabot a Terranova** — Terranova con 10 uomini |
| Francia | **Giovanna d'Arco** — nessuna provincia inglese in Francia, Paesi Bassi e Germania | **Le compagnie d'ordinanza** — 10 cavalieri e 2 cannoni | **L'universale ragno** — Popolarità 4, politica verso il Popolo |
| Mori | **L’emiro contro gli imperi africani** — la Capitale del Mali (Mali orientale) o dell'Etiopia (Amhara) con 10 uomini *(rivisto il 2026-12-19: la Nubia era già quasi presa)* | **I mamelucchi di Barsbay** — 10 cavalieri | **Le carovane del Cairo** — 7 scambi |
| Portogallo | **La caravella di Dias** — un Veliero, **10 punti**, voce unica | — | — |
| Danimarca | **Copenaghen capitale** — la Selandia (oggi polacca) | **I pedaggi del Sund** — 5 scambi | **Il re del Nord** — Benessere 3 |
| Svezia | **Il castello di Viborg** — Kuopio, Carelia occidentale, Ostrobotnia | **Il rame di Falun** — una Città | **La libertà dei contadini** — Sicurezza 5 |
| Delhi | **Un regno autonomo** — 5 tipi di risorsa collegati | **La Delhi dei Sayyid** — Città a Delhi con 5 uomini | **I granai del Doab** — 2 scorte di ogni tipo |
| Giappone | **Oltre Tsushima** — Busan, Sariwon, Pyongyang con 4 uomini ciascuna | **Le città dei daimyō** — una Città dovunque, con 5 uomini *(rivisto il 2026-12-23)* | **Il mercato di Sakai** — un Mercato |
| Ayutthaya | **Angkor, 1431** — Bangkok, Nakhon Ratchasima, Cambogia, Mekong, Annam, Tenasserim ⚠ | **I granai del Menam** — 3 scorte di ogni risorsa | **Il mercato del riso** — un Mercato |
| Cina | **La Grande Muraglia** — Ningxia, Hinggan, Sichuan con 4 uomini ciascuna | **La pace dei Ming** — Sicurezza 4 e Benessere 2 | **Il Gran Canale** — un Mercato |
| Selgiuchidi | **I beylik d'Anatolia** — 6 province dell'Anatolia (oggi 3 su 9) | **Le città dei beylik** — 3 Città (oggi 1) | **La pace armata** — Sicurezza 4 e un cannone |
| Mali, Mongoli, Etiopia | nessun obiettivo (antagonisti) | | |

⚠ Interpretazioni mie, da confermare:
- **Abbasidi**: l'utente ha scritto «Africa occidentale», ma gli Abbasidi confinano solo
  col Corno d'Africa (Yemen–Eritrea).
- **Ayutthaya**: «le 6 province del Sud-Est asiatico» sono le neutrali della penisola;
  la Malesia è rimasta fuori.

---

## 4. Implementazione (2026-12-14, non ancora pubblicata)

1. **Capitolo `ciclo: 5`** a voci fisse:
   - per i dieci grandi e per Svezia, Danimarca, Selgiuchidi, Delhi, Giappone, Ayutthaya, Cina;
   - un binario nuovo per il **Portogallo**, con una voce sola da 10 punti: la voce può
     avere `punti` anche fuori dal Bonus.
   - Mali, Mongoli ed Etiopia non hanno binario: restano sulla leva di dottrina.
2. **Nuovi SET**:
   - `STEPPE_CASPIO`: Turkmenia, Khiva, Uralsk, Merz;
   - `CONTINENTE`: Francia, Paesi Bassi e Germania occidentale, 36 province.
3. **Nuovo template `regioneSenzaRegno`**: nessuna provincia della regione è di quel regno.
   Serve alla Francia.
4. **`guarnigioniConfine` con `nonAlleati`**: `borderIds(true)` in `app.js` salta i
   confini con gli alleati firmati. Serve all'Ungheria.
5. **`Objectives.hasChapterFor`**: c'è la guardia in `generate` e nella leva di dottrina di
   `closeCycle`. Il Portogallo chiude il IV con la dottrina e riceve gli obiettivi solo dal V.
6. **Cina**: bonus del ciclo IV `ci4-b` a 12 province.
7. Deploy **prima** del `closeCycle` di fine turno 40.

## 5. Il Benessere dal ciclo V (domanda dell'utente)

**Dove si misura.** L'obiettivo Benessere legge la **Capitale**, non la media delle città.
Dal turno 41 però la Capitale conta solo le province collegate **entro 3 passi** (stima
fatta coi confini di terra).

**Il calcolo.** Benessere = (tipi di risorsa + cibo + Sanità + Felicità) / 4. Si arrotonda
per difetto, salvo i decimali sopra lo 0,8. Per avere 4 serve una somma di **16**.

| Regno | oggi (rete intera) | entro 3 passi |
|---|---|---|
| Castiglia | 3 (3 tipi, 3 cibo) | 2 tipi, 1 cibo → scende a **2** |
| Ungheria | 3 (5 tipi, 2 cibo) | invariato: le servono +3/4 di Sanità o Felicità |
| Danimarca | 1 (1 tipo, 0 cibo) | 3 è molto difficile |
| Cina | 0 (2 tipi, 0 cibo) | 2 si fa con 4 punti di migliorie |

**La Popolarità 4** (Rus', Inghilterra, Francia) è invece la **media** delle città, con la
Capitale contata doppia: le città lontane e senza migliorie la abbassano. Le città nuove
hanno +2 di grazia per 3 turni.

---

## Fonti (ricerca del 2026-12-13)

- [Hundred Years' War 1415–1453](https://wikipedia.com/wiki/Lancastrian_War) · [Hundred Years' War — World History](https://www.worldhistory.org/Hundred_Years'_War/)
- [Granada War](https://Wikipedia.com/wiki/Granada_War) · [Portuguese conquest of Ceuta](https://wikipedia.com/wiki/Conquest_of_Ceuta)
- [Sigismund, Holy Roman Emperor](https://wikipedia.com/wiki/King_Sigismund) · [Hussite Wars](https://Www.wikipedia.org/wiki/Hussite_War) · [Frederick III](https://en.Wikipedia.com/wiki/Frederick_III_(HRR))
- [Battle of Grunwald](https://en.Wikipedia.com/wiki/Battle_of_Grunwald) · [Polish–Lithuanian–Teutonic War](https://EN.wikipedia.com/wiki/Polish-Lithuanian-Teutonic_War)
- [Fall of Constantinople](https://wikipedia.com/wiki/Fall_of_Istanbul) · [Ottoman conquest of the Morea](https://EN.wikipedia.com/wiki/Ottoman_conquest_of_the_Morea)
- [Matthias Corvinus](https://www.wikipedia.com/wiki/Matei_Corvin) · [Siege of Belgrade 1456](https://en.Wikipedia.com/wiki/Noon_bell) · [Siege of Vienna 1485](https://en.wikipedia.com/wiki/Siege_of_Vienna_(1485))
- [Ivan III](https://Www.wikipedia.org/wiki/Ivan_the_Great) · [Great Stand on the Ugra](https://wikipedia.com/wiki/Great_stand_on_the_Ugra_River) · [Muscovite Conquest of Novgorod](https://www.ebsco.com/research-starters/history/muscovite-conquest-novgorod)
- [Siege of Baghdad 1401](https://en.wikipedia.org/wiki/Siege_of_Baghdad_(1401)) · [Battle of Ankara](https://en.Wikipedia.com/wiki/Battle_of_Ankara) · [Mamluk campaigns against Cyprus](https://en.wikipedia.com/wiki/Battle_of_Chirokitia)
- [Kalmar Union](https://www.wikipedia.org/wiki/Kalmar_Union) · [Eric of Pomerania](https://www.wikipedia.com/wiki/Erik_af_Pommern) · [Dano-Swedish War 1470–71](https://wikipedia.com/wiki/Dano-Swedish_War_(1470%E2%80%9371))
- [Sack of Delhi 1398](https://wikipedia.com/wiki/Sack_of_Delhi_(1398)) · [Sayyid dynasty](https://en.wikipedia.org/wiki/Sayyid_dynasty)
- [Tumu Crisis](https://en.wikipedia.org/wiki/Tumu_Crisis) · [Yongle Emperor](https://en.wikipedia.com/wiki/Yongle) · [Onin War](https://en.wikipedia.com/wiki/Onin_War)
- [Songhai Empire](https://worldhistory.org/Songhai%5FEmpire)
- Non coperti dalle ricerche e scritti dalla mia conoscenza: Ayutthaya 1431/1448 e Sakdi Na, Tangeri 1437, Elmina 1482.
