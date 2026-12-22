# Axolotl: scheda personaggio per three.js

## 1. Idea in una frase

Un piccolo axolotl color crema, testone largo e corpo a pera, che galleggia in posizione semi-eretta. La pelle è opaca e morbida con un bordo luminoso, le branchie rosa si muovono come piume nell'acqua.

**Carattere:** curioso, gentile, un po' goffo. Reagisce in ritardo di un attimo, poi con tutto il corpo.

**Regola di pulizia:** ogni forma deve servire alla silhouette o all'espressione. Se togliendola il personaggio resta riconoscibile e leggibile, va tolta.

## 2. Cosa prendere dalle reference

| # | Reference | Prendere | Non prendere |
|---|---|---|---|
| 1 | Studi dipinti su lilla | Pelle crema, guance rosate, occhi blu-viola, pinna rosa, pose espressive | Tratto a matita, costole, dettagli anatomici |
| 2 | Quattro axolotl a inchiostro | Curve a S di corpo e coda | Contorno nero, texture acquerello |
| 3 | Axolotl con stelline | Bocca ondulata, posa eretta, semplicità generale | Occhi a puntino |
| 4 | Creatura rosa con corona | Posa raccolta su sé stessa, coda lunga che incornicia | Personaggio, corona, elementi cromati |
| 5 | Creaturine tonde con corno | Volumi ridotti al minimo, muso pieno e sporgente | Corno, occhi a spirale |
| 6 | Axolotl in bianco e nero | Mani sulle guance, sfumatura più intensa alle estremità | Pattern, corna ramificate |
| 7 | Axolotl abissale | Bordo luminoso, punte delle branchie più accese | Scheletro, denti, artigli |
| 8 | Axolotl mago | Testa grande su corpo piccolo, posa su una gamba, energia | Vestiti, cappello, bastone |
| 9 | Doodle rosa | Occhi sporgenti, branchie a lobi, coda a pala, varietà di pose | Colore piatto, contorno |
| 10 | Axolotl-drago | Contrasto tra faccia calma e corpo sinuoso | Occhi multipli, denti, scaglie |

Le reference sono opere di altri autori: servono come direzione e non vanno ricalcate. La n. 4 riporta la dicitura "No repost or AI training use" e non è un axolotl: usarla solo come spunto generico di posa, senza inserirla nel progetto.

## 3. Convenzioni

- **Unità:** 1 unità = larghezza della testa.
- **Assi:** Y in alto, il personaggio guarda verso +Z.
- **Origine:** a terra, al centro tra i piedi.
- **Lati:** le coordinate con `±x` si specchiano tra sinistra e destra.
- **Posa neutra:** eretta, braccia morbide lungo i fianchi, coda dietro.

## 4. Proporzioni

| Misura | Valore |
|---|---|
| Altezza totale, branchie escluse | 1.60 |
| Larghezza con branchie aperte | circa 1.9 |
| Altezza testa / altezza totale | circa 42% |
| Larghezza testa / larghezza massima del corpo | 1.00 / 0.58 |
| Lunghezza braccio, mano inclusa | 0.54 |
| Lunghezza coda lungo la curva | 1.30 |

Gerarchia visiva: **testa → branchie → coda → corpo → arti**. Gli arti restano piccoli: ingrandirli toglie tenerezza al personaggio.

## 5. Volumi

### Testa
- Superellissoide 1.00 × 0.68 × 0.74 (L × A × P), esponente circa 2.4, centro `(0, 1.26, 0)`.
- Più larga che alta, a "fagiolo schiacciato". Fronte liscia.
- Muso pieno e largo, appena sporgente. **Mai a punta.**
- Nessun collo: la testa entra di 0.08 nel corpo.

### Corpo
- Pera morbida, da `y 0.20` a `y 1.00`.
- Larghezza 0.42 alle spalle, 0.58 alla pancia (`y 0.46`). Profondità massima 0.50.
- Nessun muscolo, costola o ombelico.

### Occhi
- Sfere di raggio 0.095, centro `(±0.30, 1.30, 0.28)`: affondate nella testa, sporgono di circa un terzo.
- Molto distanti tra loro. È il tratto che fa leggere "axolotl".
- Quasi tutto iride scura, senza sclera visibile. Sfumatura più chiara verso il basso.
- Un riflesso grande in alto e uno piccolo opposto, uguali nei due occhi.

### Bocca
- Linea sottile a onda, larga 0.44, a `y 1.16`, proiettata sulla superficie del muso.
- Angoli leggermente in su: sorride anche a riposo.
- Aperta: forma a fagiolo con interno scuro e lingua tonda. Niente denti.
- Narici: due puntini minuscoli. Sono il primo dettaglio da eliminare se disturbano.

### Branchie
Tre per lato, attaccate dietro le guance a `x ±0.46`, inclinate all'indietro di 15°.

| Branchia | Lunghezza | Angolo sull'orizzontale |
|---|---|---|
| Alta | 0.46 | +50° |
| Media | 0.52 | +15° |
| Bassa | 0.40 | -20° |

- Stelo conico e curvo, raggio da 0.045 a 0.015.
- 12 filamenti per branchia, 6 per lato: capsule morbide lunghe 0.06–0.12, più lunghe a metà stelo.
- Da lontano ogni branchia deve leggersi come **una sola piuma**, non come un ciuffo di peli.

### Braccia e gambe
- Tubi morbidi che si assottigliano appena, senza gomiti o ginocchia marcati.
- **Braccia:** spalla `(±0.20, 0.86, 0.04)`, raggio da 0.075 a 0.055. 0.42 fino al polso, più 0.12 di mano.
- **Gambe:** anca `(±0.15, 0.24, 0.02)`, raggio da 0.11 a 0.085, corte e tozze.
- **Mani e piedi:** palmo tondo con 4 dita corte e arrotondate. L'axolotl reale ha 5 dita dietro: qui sono 4 per riusare la stessa forma.

### Coda e pinna
- Parte da `(0, 0.34, -0.20)`, raggio da 0.17 a 0.02, curva a S.
- La pinna è un nastro sottile unico: nasce a metà schiena (`y 0.70`), segue la coda sopra e sotto e termina a pala arrotondata.
- Altezza massima della pinna 0.42, al 60% della coda.

## 6. Pelle e colore

**Sensazione:** gomma morbida e umida, come un mochi appena bagnato. Non plastica lucida, non pelle realistica.

- Superficie completamente liscia: niente pori, macchie, rughe, normal map o texture.
- Il colore passa da crema al centro a rosa alle estremità, con sfumature ampie.
- Guance rosate, senza bordo netto.
- Bordo luminoso lilla sui profili, per suggerire traslucenza.
- **Nessun contorno nero.**

| Token | Hex | Uso |
|---|---|---|
| `skin` | `#FBEFE6` | Testa, corpo, arti |
| `belly` | `#FFF7F0` | Pancia, sotto il muso |
| `blush` | `#F4A6AE` | Guance, dita, attaccatura delle branchie |
| `gillBase` | `#F08FA0` | Steli |
| `gillTip` | `#E0447A` | Filamenti e punte |
| `fin` | `#E9AEBB` | Pinna |
| `eye` | `#2A2466` | Occhio |
| `eyeGlow` | `#5A4BD0` | Parte bassa dell'iride |
| `mouthLine` | `#B5566A` | Linea della bocca, narici |
| `mouthInside` | `#8E2F47` | Interno della bocca |
| `tongue` | `#F07F8C` | Lingua |
| `rim` | `#B9A8FF` | Bordo luminoso |
| `background` | `#CBBFE1` | Sfondo |

Il magenta di `gillTip` è l'accento più saturo: usarlo solo sulle branchie.

## 7. Gestures

### Principi
1. **Parte il corpo, le estremità seguono.** Branchie e coda arrivano con 80–150 ms di ritardo.
2. **Tutto avviene in acqua.** Partenze morbide, arrivi lenti, nessuno scatto meccanico.
3. **Mai simmetria perfetta.** Sfasare destra e sinistra di 50–100 ms e inclinare la testa di qualche grado.
4. **Una posa, un'idea.** Il gesto deve leggersi anche in sola silhouette.

### Le branchie esprimono l'emozione
- **Aperte e alte:** gioia, sorpresa.
- **Morbide, a ventaglio:** calma.
- **Abbassate all'indietro:** timidezza, tristezza.
- **Un tremolio rapido:** curiosità.

### Movimento continuo (idle)

| Elemento | Movimento | Periodo |
|---|---|---|
| Corpo | Galleggia di ±0.03 in Y | 4 s |
| Respiro | Pancia ±2% | 3.2 s |
| Coda | Onda dalla base alla punta, ampiezza crescente | 3.5 s |
| Branchie | Oscillano di ±6°, sfasate tra loro | 2.8 s |
| Occhi | Battito di 140 ms | Casuale, ogni 3–6 s |

### Libreria di gesti

I target indicano il centro della mano, da raggiungere con IK a due ossa. Con `±x` valgono per entrambe le mani.

| Gesto | Target mano | Corpo e testa | Faccia e branchie | Durata |
|---|---|---|---|---|
| **Riposo** | `(±0.34, 0.56, 0.12)` | Peso su un lato, testa inclinata di 4° | Bocca a onda, branchie morbide | Loop |
| **Saluto** | Una mano a `(0.58, 1.14, 0.20)`, oscilla 3 volte | Si inclina verso la mano di 8° | Sorriso, branchie si aprono | 1.6 s |
| **Mani sulle guance** | `(±0.38, 1.08, 0.26)` | Spalle su, testa giù di 6° | Guance più rosa, occhi chiusi ad arco | 2.0 s |
| **Gioia** | `(±0.66, 0.98, 0.10)` | Piccolo salto, una gamba sollevata | Bocca aperta, branchie alte | 1.4 s |
| **Timidezza** | `(±0.07, 0.74, 0.34)` | Busto ruotato di 15°, sguardo di lato | Bocca piccola, branchie basse | 2.2 s |
| **Curiosità** | Riposo | Si sporge avanti di 12°, testa inclinata di 14° | Occhi al 108%, branchie tremolano | 1.8 s |
| **Broncio** | Riposo, più vicino ai fianchi | Testa giù di 8°, corpo compresso al 96% | Onda della bocca rovesciata, branchie basse | 2.0 s |
| **Sonno** | Raccolte sotto il mento | Corpo raggomitolato, coda attorno | Occhi chiusi, respiro di 5 s | Loop |
| **Nuoto** | Lungo i fianchi | Corpo orizzontale, onda a S fino alla coda | Branchie piegate all'indietro | Loop, 1.2 s |

**Interazione:** occhi e testa seguono il puntatore, prima gli occhi e poi la testa dopo 100 ms. Limiti della testa: ±25° in orizzontale, ±15° in verticale. Al clic: saluto o gioia.

## 8. Realizzazione in three.js

### Geometria
Personaggio interamente procedurale, senza modelli o texture esterni.

| Parte | Costruzione |
|---|---|
| Testa | Sfera deformata in superellissoide |
| Corpo e coda | Un'unica superficie: anelli lungo una `CatmullRomCurve3` con profilo di raggio, `SkinnedMesh` |
| Pinna | Nastro costruito sulla stessa curva e legato alle stesse ossa |
| Arti | Tubi rastremati con estremità chiuse, 2 ossa ciascuno, dita unite nella stessa geometria |
| Branchie | Stelo e filamenti uniti in una geometria per branchia, un pivot alla base |
| Bocca | Curva proiettata sulla testa con raycast; forma aperta separata |

Le giunzioni si nascondono facendo compenetrare i volumi, con lo stesso materiale e lo stesso colore nel punto di contatto. Per questo la pelle deve essere **opaca**: l'effetto traslucido è simulato.

### Gerarchia

```text
axolotl
└─ root                 galleggiamento
   └─ hips
      ├─ legL / legR
      ├─ tail01 … tail06
      └─ spine
         └─ chest
            ├─ armL / armR
            └─ head
               ├─ eyeL / eyeR
               ├─ mouth
               └─ gillL1…3 / gillR1…3
```

### Materiali

| Materiale | Tipo | Impostazioni di partenza |
|---|---|---|
| Pelle | `MeshPhysicalMaterial` | `roughness 0.55`, `metalness 0`, `clearcoat 0.25`, `clearcoatRoughness 0.45`, `vertexColors` |
| Branchie | Come la pelle | Emissive `gillTip` molto leggero, massimo 0.15 |
| Pinna | `MeshPhysicalMaterial` | `opacity 0.75`, `transparent`, `DoubleSide`, `depthWrite false` |
| Occhi | `MeshPhysicalMaterial` | `roughness 0.08`, `clearcoat 1` |
| Bocca, riflessi | `MeshBasicMaterial` | Colore pieno |

- Bordo luminoso: termine Fresnel aggiunto con `onBeforeCompile`, colore `rim`, potenza 3, intensità 0.35.
- Sfumature e guance: vertex color, nessuna texture.
- Evitare `transmission`: è costosa e sporca la lettura dei volumi.

### Luce e camera
- `HemisphereLight` lilla-crema per il riempimento.
- Una `DirectionalLight` calda, in alto a sinistra e frontale, con ombre morbide.
- Una luce lilla debole da dietro, per staccare branchie e pinna.
- Camera con FOV 30°, all'altezza del petto. Vista principale a 3/4, ruotata di circa 25°.
- `ACESFilmicToneMapping` tende a desaturare i colori pastello: partire da `NeutralToneMapping`.
- Sfondo a tinta unita e ombra di contatto tenue. Nessun altro elemento in scena.

### Parametri centralizzati

Misure e colori vivono in un solo oggetto, mai sparsi nel codice.

```js
export const AXOLOTL = {
  head:  { size: [1.0, 0.68, 0.74], center: [0, 1.26, 0], exponent: 2.4 },
  body:  { yMin: 0.20, yMax: 1.00, shoulderW: 0.42, bellyW: 0.58, bellyY: 0.46, depth: 0.50 },
  eye:   { radius: 0.095, position: [0.30, 1.30, 0.28] },
  mouth: { width: 0.44, y: 1.16 },
  gills: { x: 0.46, tiltBack: 15, lengths: [0.46, 0.52, 0.40], angles: [50, 15, -20], filaments: 12 },
  arm:   { shoulder: [0.20, 0.86, 0.04], length: 0.42, hand: 0.12, radius: [0.075, 0.055] },
  leg:   { hip: [0.15, 0.24, 0.02], radius: [0.11, 0.085] },
  tail:  { start: [0, 0.34, -0.20], length: 1.30, radius: [0.17, 0.02], bones: 6 },
  fin:   { startY: 0.70, maxHeight: 0.42, peakAt: 0.6 },
};
```

### Limiti tecnici
- Massimo 25.000 triangoli e circa 20 draw call.
- 60 fps su un telefono di fascia media, `pixelRatio` limitato a 2.
- Con `prefers-reduced-motion`: solo respiro e battito di ciglia.

### Ordine di lavoro
1. Volumi in grigio e verifica della silhouette.
2. Occhi e bocca.
3. Branchie, coda e pinna.
4. Colori, materiali e luci.
5. Ossa e idle.
6. Gesti e interazione.

Non passare al punto 2 finché la silhouette non funziona.

## 9. Checklist di qualità

- [ ] In silhouette nera si riconosce subito un axolotl.
- [ ] A 64 px si leggono ancora testa, branchie e occhi.
- [ ] Funziona di fronte, a 3/4, di profilo e da dietro.
- [ ] Nessuna giunzione visibile tra testa, corpo e arti, anche durante i gesti.
- [ ] Le mani non attraversano testa o corpo.
- [ ] Le emozioni si distinguono anche coprendo la bocca.
- [ ] La pelle non sembra né plastica né porcellana.

**Da evitare sempre:** contorni neri, denti, artigli, squame, pattern, accessori, rughe, texture, occhi umani con sclera, muso appuntito, particelle decorative.
