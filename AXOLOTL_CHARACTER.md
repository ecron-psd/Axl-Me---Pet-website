# Axl: scheda personaggio per three.js (v2, organica)

Il corpo descritto qui è realizzato in `js/axolotl.js`, `js/organic.js` e `js/character.js`. Le parti segnate **[provato]** sono state verificate; quelle segnate **[da provare]** sono proposte.

## 1. Idea in una frase

Un piccolo axolotl color crema che sta in piedi su due zampe, con testone largo, branchie a piuma e coda lunga. Il corpo è **una sola pelle continua**: testa, collo, spalle, zampe e coda si fondono come argilla morbida.

**Carattere:** curioso, gentile, un po' goffo. Reagisce in ritardo di un attimo, poi con tutto il corpo.

**Due regole**
1. **Organico:** nessun volume deve sembrare appoggiato o infilato in un altro.
2. **Pulito:** un dettaglio resta solo se aiuta la silhouette, l'espressione o la sensazione di pelle viva.

## 2. Reference

Cartella `referece web - Copia/Axolotl`. Il corpo segue solo le prime tre.

| File | Prendere | Non prendere |
|---|---|---|
| `Axl (1)` drago sinuoso | Corpo che scorre in un'unica curva, faccia calma e larga, passaggi rosa-lilla nelle ombre, pinna di coda con raggi | Occhi multipli, denti, squame, colori cupi |
| `Axl (2)` studi dipinti | **Riferimento principale.** Pelle crema, guance rosate, occhi blu-viola con bordo, collo morbido, branchie a piuma, dita sottili, pinna ampia attorno alla coda | Tratto a matita, costole |
| `Axl (8)` abissale | Branchie ad arco con filamenti sottili e punte più sature, bordo luminoso, raggi visibili nella pinna, lunga coda a S | Scheletro, denti, artigli, blu elettrico |
| `Axl (9)` mago | **Solo abiti** (sezione 9) | Volumi, colori e posa del corpo |

Sono opere di altri autori: servono come direzione, non vanno ricalcate né pubblicate nel sito.

## 3. Cosa è cambiato rispetto al primo modello

| Problema nel primo modello | Causa | Soluzione |
|---|---|---|
| Sembra un pupazzo assemblato | Testa, corpo, arti e coda sono mesh separate che si compenetrano | Pelle unica da unione morbida di volumi **[provato]** |
| Testa squadrata | Esponente 2.4, sopra e sotto simmetrici | Esponente 2.15, cranio più basso, guance larghe, muso sporgente **[provato]** |
| Branchie simili a corallo | 12 capsule spesse per branchia | 44 filamenti sottili e curvi **[provato]** |
| Occhi quasi neri | Iride senza pupilla distinta né bordo | Pupilla, iride a fibre, anello palpebrale **[provato]** |
| Pelle grigia nella prova isolata | ACES desatura i pastelli, ombre senza luce diffusa | Tone mapping neutro e luce diffusa nel terminatore **[provato]** |
| Pinna che spunta di scatto | Alta solo sopra la coda, attacco con uno spigolo | Nasce dalla schiena e avvolge la coda, con raggi **[provato]** |
| Mani a salsicciotto | Dita corte e tutte uguali | Dita lunghe, affusolate, con polpastrello **[provato]** |

## 4. Convenzioni e scala

- **Unità:** 1 = larghezza di base della testa. Y in alto, il personaggio guarda verso +Z, origine a terra tra i piedi.
- **Lati:** le coordinate con `±x` si specchiano.
- **Scala nella stanza: 1.8** (prima 2.1, circa il 14% in meno). Axl è alto circa 71 cm invece di 84. **[provato]**
- Alla scala sono legati anche l'ombra di contatto (`2.0 × 2.6`) e il raggio di collisione con la palla (`0.56`).

## 5. Proporzioni ed equilibrio

| Misura | Valore |
|---|---|
| Altezza totale, branchie escluse | 1.57 |
| Altezza testa / altezza totale | circa 42% |
| Larghezza massima, alle guance | circa 1.11 |
| Diametro collo / pancia | circa 0.33 / 0.54 |
| Braccio, mano inclusa | circa 0.57 |
| Coda lungo la curva | 1.75 |

Gerarchia visiva: **testa → branchie → coda → corpo → arti**.

### Come sta su due zampe
- **Appoggio a tre punti:** due piedi larghi e la base della coda, che sfiora il pavimento.
- Il baricentro della pelle a riposo è a `z -0.06`. I piedi vanno da `z -0.03` a `0.27`: cade appena dietro i talloni, quindi **la coda serve davvero a reggerlo**. **[provato]**
- Pancia leggermente avanti, collo leggermente indietro, testa di nuovo avanti: una S verticale.
- Se la coda si alza, il busto deve inclinarsi in avanti di 5–8° per compensare.

## 6. Anatomia

### 6.1 Colonna e busto
Catena di sfere fuse, non un cilindro.

| Punto | Posizione | Raggio |
|---|---|---|
| Collo alto | `(0, 1.08, -0.03)` | 0.15 |
| Collo basso | `(0, 0.93, -0.035)` | 0.155 |
| Petto | `(0, 0.78, -0.01)` | 0.195 |
| Pancia | `(0, 0.52, 0.035)` | 0.25 |
| Bacino | `(0, 0.38, 0)` | 0.215 |

- Il busto è allargato del 7% in X.
- Il collo è corto ma **visibile**, e si allarga dolcemente sotto la mandibola.
- Spalle spioventi. Niente costole, muscoli o ombelico.

### 6.2 Testa
- Base 1.00 × 0.66 × 0.74, centro `(0, 1.26, 0)`. Semialtezza 0.31 sopra e 0.35 sotto.
- **Guance:** 7% più larghe a `y -0.11` dal centro. **Cranio:** si stringe del 5% in alto.
- **Muso:** sporge di 0.075, largo e tondo. Mai a punta.
- **Labbro:** sotto la bocca la superficie rientra di 0.032. Questa piccola ombra dà realismo anche a bocca chiusa.

### 6.3 Occhi
- Raggio 0.112, a `x ±0.31`, `y 1.30`. Centro mezzo raggio sotto la superficie della testa.
- **Pupilla:** scura, grande, senza bordo netto.
- **Iride:** viola, più luminosa in basso, con 24 fibre appena percettibili.
- **Bordo dell'iride:** torna scuro.
- **Anello palpebrale:** toro sottile (0.0085) color pelle-rosa, orientato come la superficie. Si schiaccia con il battito e sparisce a occhi chiusi.
- **Riflessi:** uno grande in alto e uno piccolo opposto, uguali nei due occhi.
- **Occhi chiusi:** arco appoggiato sulla superficie, ∩ felice e ∪ nel sonno.

### 6.4 Bocca e narici
- Linea a onda larga 0.44, a `y 1.16`, proiettata sul muso. Angoli leggermente in su.
- Aperta: fagiolo scuro con lingua tonda, senza denti. Va staccata di 0.009 dalla pelle, altrimenti affiorano triangoli simili a denti.
- Narici minuscole a `x ±0.06`.

### 6.5 Branchie
Tre per lato, dietro le guance, inclinate all'indietro di 15°.

| Branchia | Lunghezza | Angolo |
|---|---|---|
| Alta | 0.56 | +48° |
| Media | 0.60 | +12° |
| Bassa | 0.48 | -22° |

- **Stelo:** arco che si piega verso l'alto, raggio da 0.056 a 0.004.
- **Filamenti:** 44 per branchia, coni sottili (da 0.0115 a 0.0025) che si curvano verso la punta.
- **Lunghezza dei filamenti:** da 0.03 alle estremità a circa 0.17 al centro. Così la sagoma diventa una foglia.
- **Irregolarità:** ±12% su posizione e lunghezza. Senza, sembrano pettini.
- **Colore:** crema alla radice, rosa a metà, magenta in punta.

### 6.6 Arti
- **Braccia:** spalla `(±0.165, 0.85, 0.03)`, raggio da 0.092 a 0.038. Nascono larghe dal petto e si assottigliano fino al polso.
- **Gambe:** anca `(±0.15, 0.29, 0.02)`, raggio da 0.112 a 0.062. Coscia piena, caviglia sottile.
- **Mani:** 4 dita. **Piedi:** 5 dita, scala 1.3. È la vera anatomia dell'axolotl.
- **Dita:** a ventaglio (±49°), lunghe 0.09–0.11, più strette a metà e con un piccolo polpastrello.

### 6.7 Coda e pinna
- **Coda:** parte dentro il bacino da `(0, 0.36, -0.06)`, raggio da 0.215 a 0.012. La base è larga quanto il bacino.
- **Curva:** scende, sfiora terra e risale. Inclinazioni delle 6 ossa: `-0.62, -0.30, 0.02, 0.22, 0.38, 0.45` rad.
- **Pinna:** nasce sulla schiena a `y 0.74` alta quasi zero, poi segue la coda sopra e sotto.
- **Altezza pinna:** 0.27 sopra e circa 0.20 sotto, massima al 62% della coda.
- **Raggi:** circa 34, sottili e inclinati, più visibili vicino alla coda.
- **Opacità:** 0.92 all'attacco, 0.50 verso il bordo, con un filo più denso sul margine.
- **Bordo:** ondulazione del 3.5%.

## 7. Pelle, colore e luce

**Sensazione:** pelle umida e sottile, con la luce che entra un poco. Non plastica, non porcellana.

### Strati
1. **Base:** crema.
2. **Zone chiare:** gola e pancia.
3. **Zone irrorate:** guance, attacco delle branchie, dita, punta della coda.
4. **Variazione organica:** macchie larghe e quasi invisibili verso `blush`, tra -2% e +8%. Calcolate sui vertici, non come texture: così non scivolano quando si muove.
5. **Luce diffusa:** nella zona tra luce e ombra la pelle vira al rosa caldo.
6. **Bordo luminoso** lilla.

Niente contorni, pori, squame o venature evidenti.

| Token | Hex | Uso |
|---|---|---|
| `skin` | `#FBEFE6` | Base |
| `belly` | `#FFF7F0` | Pancia, gola |
| `blush` | `#F4A6AE` | Zone irrorate |
| `gillBase` | `#F29DB0` | Metà delle branchie |
| `gillTip` | `#E0447A` | Punte dei filamenti |
| `fin` | `#E9AEBB` | Pinna |
| `eye` / `eyeGlow` | `#2A2466` / `#5A4BD0` | Iride |
| `mouthLine` | `#B5566A` | Bocca, narici, archi degli occhi |
| `mouthInside` / `tongue` | `#8E2F47` / `#F07F8C` | Bocca aperta |
| `rim` | `#B9A8FF` | Bordo luminoso |

Le altre varianti (selvatico, dorato, rame, melanico, GFP) usano gli stessi token.

### Materiali

| Parte | Impostazioni |
|---|---|
| Pelle | `MeshPhysicalMaterial`, `roughness 0.55`, `clearcoat 0.25`, `clearcoatRoughness 0.45`, `sheen 0.35`, vertex color |
| Branchie | Come la pelle, `emissive` massimo 0.15 |
| Pinna | Trasparente, `DoubleSide`, `depthWrite false`, raggi e opacità nello shader |
| Occhi | `roughness 0.08`, `clearcoat 1` |

**Luce diffusa nel terminatore** (in `onBeforeCompile`, prima di `opaque_fragment`):

```glsl
float nl = dot(normalize(normal), directionalLights[0].direction);
float w  = clamp((nl + 0.55) / 1.55, 0.0, 1.0) - clamp(nl, 0.0, 1.0);
outgoingLight += diffuseColor.rgb * vec3(1.0, 0.62, 0.58) * max(w, 0.0)
               * directionalLights[0].color * RECIPROCAL_PI * 0.8;
```

La formula non tiene conto delle ombre proiettate. Va protetta con `#if NUM_DIR_LIGHTS > 0`.

**Tone mapping:** three.js `0.160` non ha `NeutralToneMapping`. Nella prova isolata è stato aggiunto a mano, con esposizione 1.1. Nella stanza il nuovo Axl è stato provato con l'attuale ACES e il colore regge: cambiarlo non è indispensabile e modificherebbe tutta la scena.

## 8. Gestures

### Principi
1. **Parte il corpo, le estremità seguono** con 80–150 ms di ritardo.
2. **Partenze morbide, arrivi lenti.** Nessuno scatto meccanico.
3. **Mai simmetria perfetta:** destra e sinistra sfasate di 50–100 ms.
4. **Il peso si vede:** prima di alzare un piede, il bacino si sposta sull'altro.
5. **Una posa, un'idea,** leggibile anche in silhouette.

### Branchie ed emozioni
- **Alte e aperte:** gioia. **A ventaglio:** calma.
- **Basse e indietro:** timidezza, tristezza. **Tremolio:** curiosità.

### Movimento continuo

| Elemento | Movimento | Periodo |
|---|---|---|
| Bacino | Sale e scende di ±0.012 | 4 s |
| Respiro | Bacino e pancia ±1.2% | 3.2 s, 5 s nel sonno |
| Coda | Onda dalla base alla punta | 3.5 s |
| Branchie | ±6°, sfasate tra loro | 2.8 s |
| Occhi | Battito di 140 ms | Ogni 3–6 s |

### Libreria

| Gesto | Target mano | Corpo e testa | Faccia e branchie | Durata |
|---|---|---|---|---|
| **Riposo** | `(±0.34, 0.56, 0.12)` | Peso su un lato, testa a 4° | Bocca a onda | Loop |
| **Saluto** | Una mano a `(0.58, 1.14, 0.20)`, 3 oscillazioni | Si inclina di 8° verso la mano | Sorriso, branchie aperte | 1.6 s |
| **Mani sulle guance** | `(±0.40, 1.05, 0.29)` | Spalle su, testa giù di 6° | Guance rosa, occhi ad arco | 2.0 s |
| **Gioia** | `(±0.66, 0.98, 0.10)` | Saltello, una gamba alzata | Bocca aperta, branchie alte | 1.4 s |
| **Timidezza** | `(±0.07, 0.74, 0.34)` | Busto ruotato di 15° | Sguardo di lato, branchie basse | 2.2 s |
| **Curiosità** | Riposo | Si sporge di 12°, testa a 14° | Occhi al 108%, branchie tremano | 1.8 s |
| **Broncio** | `(±0.26, 0.50, 0.10)` | Testa giù di 8°, corpo al 96% | Bocca rovesciata | 2.0 s |
| **Seduto** | `(±0.30, 0.30, 0.24)` | Bacino a terra, gambe avanti | Secondo l'umore | Loop |
| **Sonno** | `(±0.11, 0.90, 0.36)` | Raccolto, coda attorno | Occhi chiusi ∪ | Loop |

Gli altri gesti del gioco (sbadiglio, sospiro, pestone, calcio, "no", mangiare, ballo) restano quelli già definiti in `js/axolotl.js`.

**Verificati con il nuovo corpo:** mani sulle guance, timidezza, sbadiglio, gioia, mangiare, calcio, salto sul pouf, seduto e sonno.

## 9. Abiti (solo da `Axl (9)`) [da provare]

Il personaggio base resta **senza abiti**. Sono un guardaroba opzionale per il pannello **Aspetto**, da ridisegnare in chiave originale.

| Capo | Forma | Attacco | Attenzione |
|---|---|---|---|
| **Cappello da mago** | Cono morbido piegato a metà, tesa larga e irregolare | Testa, `y 1.50` | La tesa sta davanti alle branchie alte e non copre gli occhi |
| **Colletto a punte** | Anello smerlato di 8–10 punte | Collo, `y 0.95` | Segue petto e testa a metà |
| **Gilet corto** | Aperto davanti, maniche brevissime | Petto | Lascia libere le spalle |
| **Cintura con fusciacca** | Fascia doppia con due lembi sfrangiati | Bacino, `y 0.42` | I lembi stanno ai lati della coda |
| **Fermaglio a conchiglia** | Piccola conchiglia dorata | Cappello o colletto | Unico dettaglio metallico |
| **Bastone** | Ramo nodoso con punta a tre rebbi | Mano destra | Alto circa 1.5, appoggiato a terra |

**Colori:** blu notte `#2B3358`, prugna `#6B3A6E`, viola `#8A4FD0`, cuoio `#7A5236`, oro `#D9A441`.

**Regole**
- Massimo **tre capi insieme**, altrimenti si perde la silhouette.
- Tessuto opaco (`roughness 0.85`), in contrasto con la pelle umida.
- Fiamme, magia e cerchio a terra sono effetti, non abiti: restano fuori.

**Costruzione:** gilet, colletto e cintura si ricavano dallo stesso campo della pelle, spostato in fuori di 0.012–0.02 e tagliato alle altezze indicate. Usano le stesse ossa, quindi seguono il corpo.

## 10. Architettura delle classi

Oggi il codice usa la classe `Axolotl` (con `skinField()`, `buildSkin()`, `updateSkin()`), la classe `Tube` e le funzioni di `js/organic.js`. La tabella è la **divisione proposta** per separare `js/axolotl.js` in parti piccole. **[da provare]**

| Classe | File | Responsabilità | Metodi principali |
|---|---|---|---|
| `Axolotl` | `axolotl.js` | Punto di accesso usato da `main.js` | `update()`, `play()`, `setMorph()`, `partAt()`, `mouthWorld()` |
| `SkinField` | `organic.js` | Volumi del corpo e loro fusione | `distance(p)`, `influences(p)` |
| `SkinBuilder` | `organic.js` | Dal campo alla mesh con normali e pesi | `build(cell)` |
| `AxolotlRig` | `rig.js` | 17 ossa, IK, catena della coda | `solve(pose)`, `boneDeltas()` |
| `HeadSurface` | `head.js` | Superficie analitica della testa | `z(x, y)`, `normal(x, y)` |
| `Eye` | `face.js` | Iride, riflessi, palpebra, arco | `look()`, `setOpen()`, `setArc()` |
| `Mouth` | `face.js` | Onda, apertura, lingua | `set(smile, open)` |
| `Gill` | `gills.js` | Una branchia: stelo e filamenti | `setLift()`, `sway()` |
| `Extremity` | `limbs.js` | Mano o piede con n dita | `orient()` |
| `TailFin` | `tail.js` | Nastro della pinna e raggi | `update(curve)` |
| `SkinPainter` | `skin.js` | Colori per vertice dai token | `paint(morph)` |
| `SkinMaterial` | `skin.js` | Bordo luminoso e luce diffusa | `create(options)` |
| `PoseMixer` | `pose.js` | Somma posa, umore, gesto e idle | `target()`, `damp()` |
| `GestureLibrary` | `pose.js` | Dati dei gesti e degli umori | `get(name)` |
| `Wardrobe` | `wardrobe.js` | Abiti opzionali | `wear()`, `remove()` |

**Interfaccia da non rompere:** `main.js` usa `root`, `hips`, `yaw`, `speed`, `pose`, `moodKey`, `look`, `dance`, `beat`, `tuck`, `busy`, `gesture`, `play()`, `setMorph()`, `mouthWorld()`, `headWorld()`, `forwardWorld()`. Devono restare uguali.

### Pelle unica: come si costruisce [provato]

1. Ogni parte è un volume semplice: catene di coni tondi, più la testa.
2. I volumi si fondono con un minimo morbido:

```js
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
```

3. `surfaceNets` trasforma il campo in triangoli, poi ogni vertice viene riportato sulla superficie esatta e la normale si legge dal gradiente.
4. I pesi delle ossa nascono dalle distanze: vicino alla spalla un vertice segue sia il petto sia il braccio.
5. Il risultato è una sola `SkinnedMesh`.

| Fusione | Raggio `k` |
|---|---|
| Busto e coda | 0.16 |
| Spalle | 0.13 |
| Testa e collo | 0.11 |
| Gambe | 0.085 |

Aumentare `k` rende più morbido ma cancella la forma: oltre 0.11 le gambe spariscono nel bacino.

### Ossa

| Indice | Osso |
|---|---|
| 0, 1, 2 | Bacino, petto, testa |
| 3–10 | Due per arto, nell'ordine braccio e gamba sinistri, braccio e gamba destri |
| 11–16 | Coda |

Occhi, bocca e branchie restano figli del gruppo testa. Mani e piedi restano mesh separate, appoggiate su polsi e caviglie.

## 11. Parametri

Valori di riferimento. In `js/character.js` ci sono gli stessi numeri, tranne `sink` e `blend`, che per ora stanno in `js/axolotl.js`.

```js
export const AXOLOTL = {
  scale: 1.8,
  head:  { size: [1.0, 0.66, 0.74], top: 0.31, bottom: 0.35, center: [0, 1.26, 0], exponent: 2.15 },
  spine: [[0, 1.08, -0.03, 0.15], [0, 0.93, -0.035, 0.155], [0, 0.78, -0.01, 0.195],
          [0, 0.52, 0.035, 0.25], [0, 0.38, 0, 0.215]],
  eye:   { radius: 0.112, x: 0.31, y: 1.30, sink: 0.5 },
  mouth: { width: 0.44, y: 1.16 },
  gills: { x: 0.46, tiltBack: 15, lengths: [0.56, 0.60, 0.48], angles: [48, 12, -22], filaments: 44 },
  arm:   { shoulder: [0.165, 0.85, 0.03], length: 0.42, hand: 0.12, radius: [0.092, 0.038] },
  leg:   { hip: [0.15, 0.29, 0.02], length: 0.25, radius: [0.112, 0.062] },
  tail:  { start: [0, 0.36, -0.06], length: 1.75, radius: [0.215, 0.012], bones: 6 },
  fin:   { startY: 0.74, maxHeight: 0.27, peakAt: 0.62 },
  blend: { tail: 0.16, shoulder: 0.13, neck: 0.11, leg: 0.085 },
};
```

## 12. Prestazioni

| Voce | Qualità alta | Qualità bassa |
|---|---|---|
| Triangoli totali | circa 52.000 | circa 33.000 |
| Triangoli della sola pelle | circa 25.000 | circa 13.000 |
| Mesh visibili | 28 | 28 |
| Creazione della pelle, solo all'avvio | 0,6–0,7 s | circa 0,4 s |

- **Qualità bassa:** cella da 0.032 invece di 0.023 e 24 filamenti per branchia. **[provato]**
- **Clic e carezze:** non colpiscono la pelle animata ma volumi invisibili semplici (testa, busto, arti, coda). **[provato]**
- I fotogrammi al secondo su telefono vanno ancora misurati.
- Con `prefers-reduced-motion`: solo respiro e battito di ciglia.

## 13. Checklist

- [ ] In silhouette nera si riconosce subito un axolotl.
- [ ] Nessuna giunzione visibile tra testa, collo, spalle, gambe e coda, in tutte le pose.
- [ ] Sta in piedi in modo credibile di fronte, a 3/4 e di profilo.
- [ ] La coda tocca o sfiora terra a riposo e non entra nel pavimento.
- [ ] Le branchie sembrano piume, non pettini né coralli.
- [ ] Pupilla e iride si distinguono alla distanza di gioco.
- [ ] Le mani non attraversano guance e pancia.
- [ ] Le emozioni si leggono anche coprendo la bocca.
- [ ] Tutte le varianti di colore restano leggibili, anche di notte.

**Da evitare sempre:** contorni neri, denti, artigli, squame, scheletro, occhi extra, muso appuntito, volumi incastrati, particelle decorative.
