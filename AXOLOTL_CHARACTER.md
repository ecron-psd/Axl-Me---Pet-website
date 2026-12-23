# Axl: scheda del personaggio (three.js)

Come è fatto Axl, come si muove e dove si trova ogni cosa nel codice. Misure e colori vivono in `js/character.js`: se un numero cambia, si cambia lì e poi qui.

## 1. In breve

Un piccolo axolotl color crema che sta in piedi su due zampe. Testone largo, sei branchie a piuma, pancino tondo, coda lunga che sale a S dietro la schiena.

**Carattere:** curioso, gentile, un po' goffo. Reagisce con un attimo di ritardo, poi con tutto il corpo.

**Tre regole**
1. **Organico.** Testa, collo, spalle, zampe e coda sono una sola pelle continua, come argilla morbida.
2. **Pulito.** Un dettaglio resta solo se aiuta la silhouette, l'espressione o la sensazione di pelle viva.
3. **Presente.** Axl tocca davvero le cose: i piedi stanno a terra, i palmi sul pancino, i pugni sul sacco. Non attraversa niente.

Gerarchia visiva: **testa → branchie → coda → corpo → arti**.

## 2. Reference

Cartella `referece web - Copia/Axolotl`. Sono opere di altri autori: danno la direzione, non si ricalcano e non si pubblicano nel sito.

| File | Prendere | Non prendere |
|---|---|---|
| `Axl (1)` drago sinuoso | Corpo in un'unica curva, faccia larga e calma, ombre rosa-lilla | Occhi multipli, denti, squame |
| `Axl (2)` studi dipinti | **Principale.** Pelle crema, guance rosate, volume della bocca, branchie a piuma, pinna ampia | Tratto a matita, costole |
| `Axl (8)` abissale | Branchie ad arco con punte sature, raggi nella pinna, coda a S | Scheletro, denti, artigli |
| `Axl (9)` mago | Solo gli abiti | Volumi e posa |

## 3. Misure

**Unità:** 1 = larghezza della testa. Y in alto, Axl guarda verso +Z, origine a terra tra i piedi. Nella stanza è ingrandito di **1,8** (1 unità della stanza = 25 cm): è alto circa 71 cm.

| Parte | Misura |
|---|---|
| Altezza, branchie escluse | 1,57 |
| Testa | 1,00 × 0,66 × 0,74, centro a y 1,26; circa il 42% dell'altezza |
| Larghezza alle guance | 1,11 |
| Collo / pancia (diametro) | 0,31 / 0,53 |
| Braccio, mano inclusa | 0,62 |
| Coda, lungo la curva | 2,35 |
| Pinna | alta fino a 0,31, massima al 62% della coda |

### Busto
Catena di sfere fuse: collo `y 1,08` (raggio 0,15) → petto `y 0,78` (0,20) → pancia `y 0,52` (0,265, un po' avanti) → bacino `y 0,38` (0,225). Pancia avanti, collo indietro, testa di nuovo avanti.

### Spalle e braccia
- La spalla è **dentro il busto**, a `(±0,135, 0,85, 0)`: non sporge, la linea del collo scende morbida nel braccio.
- La fusione con il busto è larga alla spalla (0,20) e si stringe subito dopo (0,05). Così l'attacco è morbido, ma quando il braccio si alza non si tira dietro il fianco.
- Raggio da 0,092 alla spalla a 0,038 al polso.

### Mani e piedi
- **Volume unico:** polso, palmo e dita sono fusi. 4 dita alle mani, 5 ai piedi.
- **Pugno:** la stessa mano ha una seconda forma con le dita arrotolate nel palmo. Si usa per la boxe.
- **Palmo:** sul pancino la mano si stende lungo la pelle, dita verso il centro.
- **Mano alzata** (`raise`): dita in su e palmo in avanti, mai piatta come un'ala.
- **Mani a coppa** (`hold`): i palmi si guardano, per tenere un boccone o giungere le mani.

### Coda
| Situazione | Forma |
|---|---|
| In piedi | **S verticale, vista di profilo:** parte dal sedere, scende, risale dietro la schiena, e la punta si ripiega indietro. Da davanti è dritta |
| Seduto | Appoggiata a terra, curva attorno al corpo |
| Sdraiato | Distesa in linea con il corpo |

La guidano 6 nodi con inclinazioni `-0,4 · 0,15 · 1,05 · 1,75 · 1,4 · 0,35` rad (`tail.standPitch`). La pelle segue una curva morbida (B-spline) che passa tra i nodi, con 18 ossa corte che si allungano insieme a lei: niente gomiti. La pinna nasce bassa sulla schiena e avvolge la coda sopra e sotto, con raggi sottili.

### Testa
- **Occhi:** raggio 0,112, a `(±0,31, 1,30)`. Pupilla, iride viola con fibre, anello palpebrale, due riflessi. Chiusi diventano un arco: ∩ felice, ∪ nel sonno.
- **Bocca:** larga 0,6 a `y 1,125`. È una piega vera della pelle: labbro superiore pieno, rientranza sotto, angoli che affondano nelle guance. Aperta mostra cavità e lingua, mai denti.
- **Branchie:** tre per lato, lunghe 0,56 / 0,60 / 0,48, ad angoli di 48°, 12° e −22°. Stelo ad arco con 44 filamenti irregolari (24 in qualità bassa).

## 4. Pelle e colore

Pelle umida e sottile, con la luce che entra un poco. Non plastica, non porcellana.

| Token | Hex | Uso |
|---|---|---|
| `skin` / `belly` | `#FBEFE6` / `#FFF7F0` | Base / pancia e gola |
| `blush` | `#F4A6AE` | Guance, dita, punta della coda |
| `gillBase` / `gillTip` | `#F29DB0` / `#E0447A` | Branchie, da metà alla punta |
| `fin` | `#E9AEBB` | Pinna |
| `eye` / `eyeGlow` | `#2A2466` / `#5A4BD0` | Iride |
| `mouthLine` / `mouthInside` / `tongue` | `#B5566A` / `#8E2F47` / `#F07F8C` | Bocca |
| `rim` | `#B9A8FF` | Bordo luminoso |

- I colori sono sfumati sui vertici, senza texture: non scivolano quando la pelle si muove.
- Tra luce e ombra la pelle vira al rosa caldo.
- Le varianti (selvatico, dorato, rame, melanico, GFP) usano gli stessi token.

## 5. Movimento

1. **Parte il corpo, le estremità seguono.** Coda, mani, branchie, pancia e guance sono legate a molle: arrivano dopo, superano un po' il bersaglio e tornano.
2. **Mai simmetria perfetta** tra destra e sinistra.
3. **Il peso si vede:** prima di alzare un piede il bacino si sposta sull'altro.
4. **Braccia a riposo:** pendono morbide e oscillano appena quando cammina, oppure stanno con i palmi sul pancino.
5. **Movimento ridotto:** se il sistema lo chiede, oscillazioni e molle si attenuano.

| Branchie | Emozione |
|---|---|
| Alte e aperte | Gioia |
| A ventaglio | Calma |
| Basse e indietro | Tristezza, timidezza |
| Tremanti | Curiosità |

## 6. Pose

Le sceglie Axl in base all'umore, mai chi gioca.

| Posa | Contatti da rispettare |
|---|---|
| `stand` in piedi | Piedi a terra, base della coda vicino al pavimento |
| `sit` seduto | Sedere a terra, gambe avanti, palmi sul pancino |
| `lie` pancia in giù, testa alta | Mani e pancia a terra |
| `back` pancia all'aria | Schiena e coda a terra |
| `prone` disteso a pancia in giù | Busto orizzontale, mani sulla seduta |
| `stretch` disteso su un fianco | Corpo orizzontale, testa appoggiata |
| `sleep` sonno | Come `prone`, occhi chiusi, mani sul divano |

| Umore | Come si mette | Che cosa ha voglia di fare |
|---|---|---|
| Tranquillo | In piedi, seduto, sul divano | Passeggia, si guarda allo specchio, suona |
| Felice | In piedi, seduto | Passeggia, balla, palla, specchio |
| Al settimo cielo | In piedi | Balla, pouf, xilofono |
| Giocherellone | In piedi | Palla, sacco, xilofono |
| Sazio | Seduto, palmi sul pancino | — |
| Affamato | In piedi, seduto, mani sul pancino | Gironzola |
| Mal di pancia | Pancia all'aria, su un fianco | — |
| Triste | Sdraiato, sul divano | — |
| Annoiato | Sdraiato, sul divano | Palla, xilofono, specchio |
| Assonnato | Sul divano | Va a dormire al buio |
| Arrabbiato | In piedi, pugni sui fianchi | Prende a pugni il sacco |

**Gesti:** saluto, mani sulle guance, gioia, timidezza, curiosità, broncio, "no", sbadiglio, sospiro, pestone, calcio, pugno, xilofono, mangiare.

**Balli:** `sway`, `twist`, `wave`, `bounce`, `spin`, `waltz`. Ne cambia uno ogni 8 battiti, a tempo con il giradischi o con la musica sentita dal microfono.

## 7. Contatti e collisioni

- **Mani e corpo:** la distanza da testa e busto si calcola sulla stessa superficie da cui nasce la pelle. Se la mano entrerebbe, viene spinta fuori e il gomito si apre.
- **Mobili:** ognuno ha un ingombro semplice, scatola o cilindro, in `js/solids.js`. Coda e mani ne restano fuori; le branchie si piegano dalla parte libera e, se non c'è posto, si ritirano.
- **Camminata:** aggira gli oggetti su una griglia e tiene 0,72 unità di distanza.
- **Divano:** si gira in aria durante il salto, così atterra già orientato.

## 8. Costumi

Sette voci nel pannello **Aspetto**: nessuno, mago, supereroe, pirata, chef, apina, festa. Ogni costume lo veste per intero: tuta, scarpe, guanti o polsini, accessori, copricapo.

- **La tuta è ricavata dalla pelle**, spostata in fuori di 0,018. Usa le stesse ossa, quindi non si buca in nessuna posa.
- Disegni, bordi e cinture sono nello shader del tessuto. Fibbie, bottoni e gonne sono pezzi legati alle ossa.
- I copricapi lasciano libere le branchie e gli occhi.
- La stoffa è opaca, in contrasto con la pelle umida.

## 9. Come è costruito

1. Ogni parte è un volume semplice: catene di coni tondi, più la testa.
2. I volumi si fondono con un minimo morbido (`smin`). Raggi: coda 0,17, spalle 0,20, collo 0,13, gambe 0,10.
3. `surfaceNets` li trasforma in triangoli e riporta ogni vertice sulla superficie esatta.
4. I pesi delle **29 ossa** nascono dalle stesse distanze: bacino, petto, testa, due per arto, 18 per la coda.
5. A ogni fotogramma: posa + umore + gesto + ballo → parametri smorzati → ossa → molle → braccia (IK) → contatti.

| File | Contenuto |
|---|---|
| `character.js` | Misure e varianti di colore |
| `axolotl.js` | Classe `Axolotl`: pelle, ossa, animazione, contatti |
| `axolotl-parts.js` | Mani, piedi, branchie, materiali della pelle |
| `head-surface.js`, `body-surface.js` | Superfici di testa e busto, condivise da pelle, mani e costumi |
| `organic.js` | Fusione dei volumi e creazione della superficie |
| `poses.js` | Pose, umori, gesti e balli: solo dati |
| `springs.js` | Molle |
| `solids.js` | Ingombri dei mobili |
| `garments.js`, `costumes.js` | Sartoria e costumi |
| `behavior.js` | Che cosa fa e quando |

**Per aggiungere** una posa, un gesto o un ballo basta una voce in `poses.js`; un costume, una voce in `costumes.js`; una preferenza d'umore, le tabelle in cima a `behavior.js`.

## 10. Prestazioni

- Qualità bassa (telefoni): celle della pelle da 0,032 invece di 0,023, 24 filamenti per branchia, specchio più piccolo.
- L'animazione di Axl costa 0,6–0,8 ms a fotogramma sul computer di prova.
- Il peso maggiore è disegnare la stanza. Se i fotogrammi calano, `main.js` abbassa la risoluzione da solo, fino a 0,7.
- Clic e carezze colpiscono volumi invisibili semplici, non la pelle.

## 11. Controllo prima di consegnare

- [ ] In silhouette nera si riconosce subito un axolotl.
- [ ] Nessuna giunzione tra testa, spalle, gambe e coda, anche a braccia alzate.
- [ ] Di profilo la coda disegna una S; di fronte è dritta.
- [ ] Mani, coda e branchie non entrano nel corpo né nei mobili.
- [ ] Ogni posa tocca ciò su cui si appoggia.
- [ ] L'umore si legge anche coprendo la bocca.
- [ ] Ogni costume copre tutto il corpo in tutte le pose.

**Da evitare sempre:** contorni neri, denti, artigli, squame, occhi extra, muso appuntito.
