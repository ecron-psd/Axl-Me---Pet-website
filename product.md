# Product — Mochi, axolotl 3D

> Documento di lavoro. Le sezioni segnate **[DA DEFINIRE]** sono decisioni ancora aperte.

## In una frase

Un piccolo gioco nel browser: Mochi, un axolotl 3D fotorealistico, vive in un acquario e va nutrito, coccolato e fatto crescere.

## File

| File | Contenuto |
|---|---|
| `index.html` | Pagina, HUD, dock delle azioni, dialoghi (aiuto, album, risultato sfida) |
| `style.css` | Stile dell'interfaccia, responsive (telefono verticale/orizzontale, tablet, desktop) |
| `js/main.js` | Renderer, camera, input, comportamento dell'axolotl, cibo, perle, sfida, ciclo principale |
| `js/axolotl.js` | Modello procedurale dell'axolotl e sua animazione |
| `js/environment.js` | Ambientazione (fondale d'acquario). Sostituibile: espone `floorAt`, `bounds`, `update` |
| `js/textures.js` | Texture procedurali: pelle squamata, colori dei morph, occhi, sabbia, corteccia |
| `js/shaders.js` | Estensioni dei materiali: caustiche, traslucenza della pelle, ondeggiamento delle piante |
| `js/game.js` | Stato di gioco, salvataggio, livelli, traguardi, aggiornamento HUD |
| `js/audio.js` | Effetti sonori sintetizzati (Web Audio) |
| `js/noise.js` | Rumore procedurale |

## La mascotte

Mochi è un axolotl (*Ambystoma mexicanum*).

**Aspetto**
- Corpo unico e sinuoso costruito lungo una spina dorsale: testa larga e piatta, collo, busto, coda appiattita con pinna dorsale e ventrale.
- Pelle squamata: normal map di scaglie embricate, rugosità bagnata (clearcoat), sheen e traslucenza sui bordi sottili.
- Tre branchie piumate per lato con filamenti, occhi lucidi senza palpebre, bocca a sorriso, quattro zampe (4 dita davanti, 5 dietro).
- Morph sbloccabili: leucistico, selvatico, dorato albino, rame, melanico, GFP fluorescente.

**Comportamento**
- Nuota con un'ondulazione che parte dalla testa e cresce verso la coda; in curva il corpo si piega.
- Le zampe pagaiano piano e si ripiegano in velocità; le branchie ondeggiano, si arrossano quando è felice, si afflosciano se è triste.
- La testa segue il cibo o il puntatore. A riposo si gira verso chi guarda o si appoggia sul fondo.

## Gioco

- **Nutri**: tocco sull'acqua → cade un verme, Mochi lo raggiunge e lo mangia. Da sazio rifiuta scuotendo la testa.
- **Coccole**: trascinare sopra Mochi. Tocco breve = buffetto.
- **Perle**: bolle dorate che salgono ogni tanto, da scoppiare.
- **Sfida lampo**: 30 secondi, si toccano i vermi luminosi; combo fino a ×5; record salvato.
- **Progressione**: esperienza e livelli, morph sbloccati per livello, 7 traguardi.
- Sazietà e felicità calano nel tempo, anche a pagina chiusa (salvataggio in `localStorage`).

## Tecnologie

- HTML, CSS e JavaScript senza processo di build, pubblicabile così com'è su GitHub Pages.
- **Three.js** `0.160.0` da CDN (import map).
- Font: Fraunces (titoli) e Figtree (interfaccia).

## Requisiti di base

- Funziona su desktop e mobile, al tocco e con la tastiera (F, C, S, A, H, M).
- Rispetta la riduzione delle animazioni del sistema.
- Qualità adattiva: meno dettagli su telefono, risoluzione ridotta se i fotogrammi calano.
- Prova delle inquadrature: `?cam=close`, `?skipintro`, `?q=low`.

## Prossimi passi

1. Ambientazione: stanzetta 3D in stile design (Mochi seduto sulla coda, sul tappeto, fuori dall'acqua).
2. **[DA DEFINIRE]** Pubblico e uso del sito oltre al gioco.
