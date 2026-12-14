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

## 3. Gli obiettivi del ciclo V — revisione dell'utente (2026-12-13)

Indicazioni dell'utente:
- **Inghilterra e Francia**: ancora la guerra dei Cent'Anni;
- **Polonia e Rus'**: si scontrano;
- **Ungheria e Impero**: si contendono l'Austria;
- **Svezia e Danimarca**: alleate, nessun Primario fra le due;
- **Bizantini**: mire sul Mediterraneo e sull'Egeo;
- **Castiglia**: sbarca nelle Americhe;
- **Cina**: lotta ai Mongoli ed espansione;
- **Delhi**: indipendenza di risorse e di Città;
- **Ayutthaya**: espansione;
- **Giappone**: conquiste sul continente;
- **Abbasidi e Selgiuchidi**: in lotta con la Rus';
- **Portogallo**: lo gioca l'utente;
- **Cina**: il bonus del ciclo IV è a 12 province (corretto nel codice).

Mori ed Etiopia sono proposte mie, da confermare.

Numeri **fissi** (`fisso: true`). Verificato sullo stato vivo: **nessuna voce nasce compiuta**.

| Regno *(intensità)* | tema | P (5) | S (3) | T (2) |
|---|---|---|---|---|
| Inghilterra *(avanzare)* | Azincourt e Calais | **Azincourt** — possiedi una provincia fra Normandia, Piccardia, Bassi Paesi francesi e Vallonia, con 6 uomini | **Le lane di Calais** — un Mercato in Fiandra | **La pace dei Tudor** — Sicurezza 5 |
| Francia *(equilibrato)* | Giovanna d'Arco e Castillon | **Calais** — conquista la Fiandra e difendila con 8 uomini | **La gendarmeria di Carlo VII** — 12 cavalieri | **I cannoni dei Bureau** — 2 cannoni |
| Castiglia *(avanzare)* | Colombo e Napoli | **Colombo, 1492** — possiedi 2 province dei Caraibi (Cuba, Haiti, Santo Domingo, Indie occidentali) | **Alfonso il Magnanimo** — conquista Apulia, Abruzzo e Calabria | **Il regno di Isabella** — Benessere 4 |
| Sacro Impero *(avanzare)* | Gli Asburgo | **Federico III a Vienna** — tieni Austria, Stiria e Boemia con 10 uomini ciascuna | **Wiener Neustadt** — una Fortezza | **La pace perpetua di Worms** — Popolarità 4 |
| Ungheria *(equilibrato)* | Hunyadi e Mattia Corvino | **Mattia Corvino a Vienna** — conquista l'Austria | **L'Esercito Nero** — 8 province con almeno 3 uomini | **Il rinascimento di Mattia** — Benessere 4 |
| Polonia *(equilibrato)* | Grunwald e Vitoldo | **Vitoldo a Smolensk** — conquista Smolensk e Mogilev, con 3 uomini ciascuna | **Gli ussari alati** — 10 cavalieri | **Il legname di Danzica** — 15 scorte di legno |
| Rus' *(equilibrato)* | Ivan III | **Novgorod** — conquista Novgorod e Pskov, Novgorod con 3 uomini | **Le città del Gran Principe** — 3 Città | **Le fiere di Novgorod** — 4 scambi nel ciclo |
| Abbasidi *(avanzare)* | La Persia contro la Rus' | **Le steppe del Caspio** — conquista Khiva, Uralsk e Astrakhan | **Baghdad risorge** — una Città a Baghdad, con 3 uomini | **Le bombarde del Califfo** — 2 cannoni |
| Selgiuchidi *(difendere)* | Le steppe del Volga | **Verso il Volga** — conquista Stavropol e Calmucchia | **Le città dei beylik** — 3 Città | **La pace armata** — Sicurezza 4 |
| Bizantini *(avanzare)* | Il mare dei Paleologi | **Cipro e Candia** — conquista Cipro con 3 uomini e tieni Creta con 4 | **I granai di Tessalonica** — collega alla Capitale 5 tipi di risorsa | **La guardia varega** — Sicurezza 4 |
| Mori *(equilibrato)* — **proposta** | I Mamelucchi e la Nubia | **La porta della Nubia** — conquista Dongola, Kordofan e Waddai, Dongola con 4 uomini | **I mamelucchi di Barsbay** — 10 cavalieri | **Le carovane del Cairo** — 5 scambi nel ciclo |
| Portogallo *(nuovo)* | Enrico il Navigatore | **La Costa dell'Oro** — conquista Windward Coast, Costa d'Avorio e Ghana | **La caravella di Dias** — un Veliero | **Le spezie di Lisbona** — 4 scambi nel ciclo |
| Mali *(nuovo)* | Sunni Ali e Timbuktu | **Il Niger e Timbuktu** — conquista Timbuktu e Niger, Timbuktu con 4 uomini | **Le moschee di Djenné** — una Città | **I Mansa** — Sicurezza 4 |
| Mongoli *(nuovo)* | Esen Taishi e Tumu | **Le marche di Alxa** — tieni Ningxia, Gansu, Alxa e Uliastai con 5 uomini ciascuna | **Karakorum, via della seta** — un Mercato | **Il popolo delle steppe** — Benessere 3 |
| Etiopia *(nuovo, turno 39)* — **proposta** | Zara Yaqob e Adal | **Gomit, 1445** — conquista Eritrea e Somaliland, con 3 uomini ciascuna | **Debre Berhan** — una Città | **Il mercato di Massaua** — un Mercato · **Bonus** 10 province (5) |
| Danimarca *(fisso)* | Copenaghen e il Sund | **Copenaghen capitale** — conquista la Selandia (via mare) | **I pedaggi del Sund** — 5 scambi nel ciclo | **Il re del Nord** — Benessere 3 |
| Svezia *(fisso)* | Engelbrekt e Viborg | **Il castello di Viborg** — conquista Kuopio e la Carelia occidentale, questa con 4 uomini | **Il rame di Falun** — una Città | **La libertà dei contadini** — Sicurezza 5 |
| Delhi *(difendere)* | Sayyid e Lodi | **Un regno che basta a sé** — collega alla Capitale 5 tipi di risorsa | **La Delhi dei Sayyid** — una Città a Delhi, con 3 uomini | **I granai del Doab** — 2 scorte di ogni tipo |
| Giappone *(difendere)* | Le campagne di Corea | **Oltre Tsushima** — conquista Busan, Sariwon e Pyongyang | **Kyoto risorge** — una Città nel Kansai, con 3 uomini | **Il mercato di Sakai** — un Mercato |
| Ayutthaya *(equilibrato)* | Borommatrailokanat | **Angkor, 1431** — conquista Cambogia, Mekong e Nakhon Ratchasima | **Il Siam dei mandala** — 14 province | **Il mercato del riso** — un Mercato |
| Cina *(avanzare)* | Yongle contro i Mongoli | **La Grande Muraglia** — conquista Ningxia e Alxa, Ningxia con 4 uomini | **Yongle riunisce la Cina** — 4 province fra Shandong, Jiangsu, Suzhou, Zhejiang e Hubei | **Il Gran Canale** — un Mercato |

### Note per regno (stato al turno 39)

- **Castiglia** — 3250 oro, 9 legno: il Veliero (1800 + 10 legno) c'è quasi, poi servono uomini sul Veliero
  per due sbarchi su neutrali da 2. Napoli: Bisanzio ha 1 uomo per provincia; **non belligeranza da rompere**.
- **Impero e Ungheria** — l'Austria ha 9 uomini; l'Impero deve portare Austria, Stiria (9) e Boemia (7) a 10,
  l'Ungheria (56 uomini, 0 oro) deve prenderla. Nessun patto fra i due.
- **Rus'** — tre fronti voluti: Polonia (Novgorod/Pskov contro Smolensk/Mogilev), Abbasidi (Khiva 5, Uralsk 3,
  Astrakhan 2), Selgiuchidi (Stavropol 4, Calmucchia 4). Patti da rompere: Rus'↔Polonia, Abbasidi→Rus'
  (non belligeranza + visibilità), Selgiuchidi→Rus' (non belligeranza).
- **Bizantini** — Cipro è neutrale con 5 uomini e si prende solo via mare: serve una nave (3 legno, ne
  ha 1). Creta ha 1 uomo e una Città.
- **Mori** — Dongola 3, Kordofan 2, Waddai 3, neutrali accanto a Darfur/Alto Egitto. Dongola e Kordofan
  toccano anche l'**Etiopia**: le due proposte si contendono la Nubia.
- **Etiopia** — 6 province da 5 uomini, 1500 oro, nessun Mercato. Eritrea e Somaliland sono neutrali da 2.
  Nato al turno 39: niente obiettivi nel ciclo IV, primo capitolo al V con il bonus dei regni nati tardi.
- **Danimarca** — la Selandia è dell'Impero con 1 uomo (e una Città); si arriva solo per mare dalla
  Norvegia (5 legno: basta per una nave). Nessun patto con l'Impero.
- **Svezia** — Kuopio 1 e Carelia occidentale 1, polacche; dall'Oulu (5). Nessun patto con la Polonia.
- **Delhi** — oggi collega 3 tipi di risorsa alla Capitale; Città a Delhi: 800 oro, ne ha 200.
- **Giappone** — Busan, Sariwon e Pyongyang sono neutrali da 2, accanto a Seoul (4). Busan è anche il
  bonus del ciclo IV: se cade il turno 40, il Primario ne chiede ancora due.
- **Cina** — 16 uomini e 1100 oro; Ningxia (3) e Alxa (3) sono dei Mongoli, che hanno il Primario di
  difenderle: è lo scontro voluto. CINA_CENTRO: neutrali da 2.
- **Portogallo** — lo gioca l'utente: non serve cambiare il carattere del bot. Patto da rompere: non
  belligeranza con il Mali.

---

## 4. Implementazione (fatta il 2026-12-13, non ancora pubblicata)

1. **Capitolo `ciclo: 5`** a voci fisse per tutti i regni tranne la Bulgaria (estinta):
   - i dieci grandi: sostituisce la vecchia bozza calibrata (`ca5-*`, `fr5-*`, …);
   - Svezia, Danimarca, Selgiuchidi, Delhi, Giappone, Ayutthaya, Cina: accodato al ciclo IV;
   - **binari nuovi**: Portogallo, Mali, Mongoli, Impero d'Etiopia.
2. **Nuovi SET**: `CANALE_FR` (Normandy, Picardy, French_Low_Countries, Wallonia) e `CINA_CENTRO`
   (Shandong, Jiangsu, Suzhou, Zhejiang, Eastern_Hubei, Western_Hubei). Id verificati sulla mappa.
3. **`Objectives.hasChapterFor(nome, ciclo)`** e una guardia in `generate`: un regno il cui binario comincia
   dopo il ciclo in corso non ha obiettivi. Senza, Portogallo, Mali, Mongoli ed Etiopia avrebbero ricevuto
   gli obiettivi del V già nei turni 39-40 (`chapter()` ripiega sull'ultimo capitolo scritto).
4. **Leva di dottrina** (`game-actions.js`, `closeCycle`): si guarda il binario del ciclo che si chiude, non
   la sua esistenza. Il Portogallo chiude il ciclo IV ancora con le sue 5 reclute di dottrina; dal V prende
   la leva degli obiettivi.
5. **Cina**: bonus del ciclo IV `ci4-b` da 6 a 12 province, come nel vivo.
6. Nessun template nuovo.
7. Deploy **prima** del `closeCycle` di fine turno 40: gli obiettivi si congelano in `obiettiviCiclo`.

## 5. Nodi rimasti

- **Mori ed Etiopia** sono proposte mie, e si contendono la Nubia (Dongola, Kordofan).
- **Tabellone del prestigio**: l'Etiopia non è fra gli esclusi (`TABELLONE_ESCLUSI`). Il prossimo
  tabellone è al ciclo VII.
- **Fedeltà delle città** (modello dal turno 41): nessun obiettivo, non c'è un template.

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
