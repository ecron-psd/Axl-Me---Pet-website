# Product — Sito di simulazione 3D

> Documento di lavoro. Le sezioni segnate **[DA DEFINIRE]** sono decisioni ancora aperte.

## In una frase

Un sito che mostra simulazioni 3D in tempo reale direttamente nel browser, guidato da una mascotte 3D che reagisce all'utente.

## Stato attuale

| File | Contenuto |
|---|---|
| `index.html` | Pagina principale: mascotte 3D a tutto schermo (Three.js) con stile Tailwind e il testo "sito prova 1" sullo sfondo |
| `dragon.js` | Scena Three.js essenziale e animazione della mascotte |
| `style.css` | Regola minima per il canvas Three.js |

## Cosa fa il prodotto

**[DA DEFINIRE]** Il tipo di simulazione non è ancora scelto. Possibili direzioni:

- **Fisica**: corpi rigidi, gravità, collisioni, fluidi.
- **Scientifica / didattica**: sistema solare, molecole, onde.
- **Configuratore**: oggetti 3D da ruotare, modificare e personalizzare.
- **Sandbox creativa**: l'utente costruisce una scena e la anima.

Domande a cui rispondere:

1. Chi la usa e perché (studenti, curiosi, clienti, portfolio)?
2. L'utente guarda la simulazione o ci interagisce?
3. Ci sono parametri da regolare (velocità, massa, quantità)?
4. Serve salvare o condividere una simulazione?

## Pubblico

**[DA DEFINIRE]** Il pubblico principale è ancora da scegliere. Il progetto nasce come esercizio del corso Web Design II.

## La mascotte

Un drago alato, originale, rosso cremisi e antracite con dettagli azzurro ghiaccio, che fa da guida e da firma visiva del sito.

**Aspetto**
- Testa da drago: muso allungato, mascella chiara con denti, narici, corna ricurve all'indietro e spine sulla nuca.
- Occhi sporgenti con iride azzurro ghiaccio, pupilla a fessura e riflesso.
- Sopracciglia azzurre staccate dalla testa, che fluttuano.
- Collo, busto e coda sono un'unica superficie rossa continua: testa piccola, spalle larghe, petto piatto, vita stretta e placca ventrale chiara. Zampe inferiori piccole, come le braccia di un T-rex, con due artigli.
- Due ali con membrana unica e continua, che si piega insieme alle ossa: braccio dalla spalla al polso e mano grande con tre dita, artigli ricurvi in avanti e un artiglio-pollice.
- Coda: un solo osso rosso con pelle antracite sui due lati, che termina con tre raggi e tre artigli ricurvi in avanti. La pelle delle ali scende lungo i fianchi e si unisce a quella della coda in un blocco unico.

**Comportamento**
- Le ali sbattono di continuo, e più velocemente quando il mouse si muove in fretta. La parte esterna segue con un leggero ritardo, come una frusta.
- Il corpo sale e scende al ritmo del battito.
- La coda ondeggia e resta un po' indietro quando il corpo ruota.
- Gli occhi seguono il cursore in modo quasi immediato, come se lo stessero tracciando.
- La testa segue con un po' di ritardo e ruota su tutti e tre gli assi.
- Il corpo ruota meno e più lentamente, e si inclina con la velocità del mouse.
- Le sopracciglia si alzano quando il mouse si muove velocemente.
- Respira e sbatte le palpebre anche quando l'utente è fermo.

**Evoluzione prevista**
Il personaggio attuale, fatto di forme semplici, è un segnaposto. Verrà sostituito con un modello 3D più complesso (`.glb`) mantenendo lo stesso codice di movimento.

**[DA DEFINIRE]**
- Nome della mascotte.
- Dove compare: solo nella hero o in tutto il sito.
- Reazioni aggiuntive: al clic, allo scroll, agli eventi della simulazione.

## Identità visiva

- **Tema**: scuro.
- **Colori**: sfondo `#07090f`, testo `#e8ecf4`, mascotte rosso cremisi `#d4322c` con membrane antracite `#2b2730` e dettagli azzurro ghiaccio `#35d3e6`, accento acqua `#4de1c1`.
- **Font**: font di sistema (`system-ui`).
- **Tono**: curioso, amichevole, tecnico ma non freddo.

## Tecnologie

- HTML, CSS e JavaScript senza processo di build.
- **Three.js** `0.160.0` per il 3D, caricato da CDN.
- **Tailwind CSS** `3.4.1` (Play CDN) per gli stili della pagina.

## Requisiti di base

- Funziona su desktop e mobile, anche al tocco.
- Rispetta l'impostazione del sistema per ridurre le animazioni.
- Animazioni fluide anche su computer poco potenti: risoluzione del canvas limitata e geometrie leggere.
- Testi in italiano.

## Prossimi passi

1. Decidere il tipo di simulazione e il pubblico.
2. Dare un nome alla mascotte.
3. Integrare la mascotte nella hero di `index.html`.
4. Scegliere tra Tailwind e CSS scritto a mano.
5. Preparare o commissionare il modello 3D definitivo della mascotte.
