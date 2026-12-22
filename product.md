# Product — Mochi, axolotl 3D

> Documento di lavoro. Le sezioni segnate **[DA DEFINIRE]** sono decisioni ancora aperte.

## In una frase

Un piccolo tamagotchi nel browser: Mochi, un axolotl 3D in stile cartone, vive in un soggiorno pop anni '70. Va nutrito e coccolato; il suo umore cambia con il tempo, con quello che gli succede e con l'ora del giorno.

## File

| File | Contenuto |
|---|---|
| `index.html` | Pagina, HUD, dock delle azioni, dialoghi (aiuto, album) |
| `style.css` | Stile dell'interfaccia (vetro color caffè, toni caldi), responsive |
| `js/main.js` | Renderer, camera, input, comportamento di Mochi, cibo, bolle, sonno, ora del giorno, ciclo principale |
| `js/axolotl.js` | Modello procedurale di Mochi e sua animazione (seduto a spirale, cammina, dorme, bocca, braccia) |
| `js/room.js` | La stanza: arredi, luci, finestra, lampade, ciclo giorno/notte. Espone `floorAt`, `bounds`, `setHour`, `update`, `contactShadow` |
| `js/room-textures.js` | Texture procedurali della stanza: parquet, tappeto shaggy, bouclé, velluto, scacchi, poster, foglie, dischi |
| `js/textures.js` | Texture di Mochi (pelle, colori dei morph, occhi) e funzioni di base condivise |
| `js/shaders.js` | Estensioni dei materiali: traslucenza della pelle, ondeggiamento (le caustiche sono spente) |
| `js/game.js` | Stato in stile tamagotchi: bisogni, emozioni, sonno, esperienza, traguardi, salvataggio, HUD |
| `js/audio.js` | Effetti sonori sintetizzati (Web Audio), comprese le pernacchie a tono casuale |
| `js/noise.js` | Rumore procedurale |

## La mascotte

Mochi è un axolotl (*Ambystoma mexicanum*) disegnato come un personaggio da cartone, non realistico. Fa finta di poter vivere fuori dall'acqua.

**Aspetto** (reference: axolotl illustrati, morbidi e allungati)
- Testa grande e tonda, collo stretto, corpo lungo e affusolato, coda molto lunga che finisce in una paletta arrotondata.
- Pelle liscia da pupazzo (le scaglie restano solo come grana leggerissima), guance rosa.
- Occhi grandi e lucidi con un riflesso bianco; sbattono le palpebre e si chiudono quando dorme.
- Branchie a tre lobi morbidi per lato, con la punta tonda.
- Bocca a sorriso che si apre in base all'umore (vedi sotto), con la lingua.
- Quattro zampe proporzionate al corpo. Braccio e avambraccio sono un unico tubo di pelle continuo, senza giunture visibili; le manine hanno dita a pallina.
- Morph (colori): leucistico, selvatico, dorato albino, rame, melanico, GFP fluorescente. **Tutti disponibili da subito** nell'album.

**Pose**
- **Seduto**: la coda si avvolge a spirale come una base a cono e il busto sale dal centro, con la testa in avanti. È la posa di riposo.
- **Cammina**: si abbassa sulle quattro zampe (coppie diagonali, passi ampi) e il corpo ondeggia.
- **Sdraiato**: quando è triste, affamato, annoiato o assonnato.
- **Dorme**: acciambellato a ciambella, occhi chiusi, branchie un po' giù, "z" che salgono.

**Movimenti**
- Seduto si gira di tre quarti verso chi guarda e segue con la testa il puntatore o la camera.
- Le braccine gesticolano: salutano quando è felice, si allungano quando mangia, pendono quando è triste. Ogni zampa ha un suo piccolo movimento.
- Le zampe dietro si ritirano contro il corpo quando è seduto.
- La coda scodinzola quando è contento; le branchie ondeggiano, si arrossano quando è felice e si afflosciano se è triste.

**Bocca e umore**: sorriso aperto quando è contento o giocherellone, spalancata al risveglio, socchiusa se ha fame o è infastidito, sbadigli se ha sonno, russa piano mentre dorme, si apre quando il cibo è vicino e quando addenta.

## Gioco (stile tamagotchi)

- **Nutri**: tocco sul pavimento (o pulsante *Nutri* / tasto F) → un verme cade dall'alto e rimbalza sul tappeto; Mochi si abbassa, cammina fin lì e lo mangia. Da sazio lo rifiuta scuotendo la testa e si infastidisce un po'.
- **Coccole**: trascinare sopra Mochi. Tocco breve = buffetto. Troppe carezze di fila lo infastidiscono.
- **Pancia**: toccandogli la pancia scappa una pernacchia. Il tono è casuale tra cinque tipi (trombone, squittio, raffica, bollicine, sbuffo lungo), con intonazione, durata e vibrato variabili. Esce una nuvoletta, la scritta cambia col tipo, Mochi arrossisce ed è imbarazzato.
- **Bolle**: ogni tanto sale una bolla di sapone dorata e iridescente: si scoppia toccandola.
- **Bisogni**: sazietà e felicità calano col tempo, anche a pagina chiusa (più piano, senza scendere sotto 10).
- **Emozioni**: l'umore dipende dai bisogni e dagli eventi recenti e cambia la velocità con cui calano i bisogni:
  - affamato → la felicità cala 2,2 volte più in fretta;
  - annoiato (90 s senza attenzioni) → ×1,8;
  - infastidito o brontolone → ×2,5;
  - contentissimo o giocherellone → la felicità quasi non cala, ma viene più fame;
  - mentre dorme consuma poco e, se non ha fame, recupera buonumore.
- **Emozioni passeggere**: Contentissimo, Giocherellone, Pancia piena, Infastidito, Brontolone (svegliato di notte), Buongiorno!, Imbarazzato.
- **Reazioni visibili**: scodinzola e arrossisce se è contento, scuote la testa se è infastidito, si sdraia se è giù.
- **Progressione**: esperienza e livelli; 8 traguardi (primo pasto, buona forchetta, coccolone, acchiappabolle, sogni d'oro, stilista, cresce in fretta, pancia sensibile).
- **Rimossi**: i pulsanti *Coccola* e *Sfida* e la sfida lampo (sono nella cronologia git, se servissero).

## Ambientazione: il soggiorno

Stanza pulita e colorata, in stile design anni '70 / pop (scala: 1 unità = 25 cm).
- Pareti bianche, parquet a listoni di rovere miele, battiscopa.
- Tappeto shaggy a scacchi arancio/rosa con bordo fucsia (pelo vero, fatto a strati).
- Divano blu cobalto morbido in stile Togo con cuscini a scacchi bianco/nero.
- Poltrona in pelle nera con telaio di tubo cromato; tavolino rotondo in vetro e acciaio con vaso a scacchi e steli secchi.
- Tavolino rosso a molla con lampada a fungo gialla; lampada a fungo rosa a terra; lampada arancio sullo scaffale.
- Scaffale metallico con dischi, giradischi (il disco gira) e pothos ricadente.
- Lampada ad arco cromata con base bianca, lanterna di carta sferica appesa.
- Specchio ondulato blu, due poster grafici senza scritte, monstera in vaso di terracotta, pouf bouclé.
- Luce del sole dalla portafinestra a sinistra, con l'ombra degli infissi sul pavimento; pulviscolo nel raggio di sole; ombre morbide di contatto sotto i mobili e sotto Mochi.

### Ciclo giorno/notte

Segue l'**ora reale** del dispositivo.
- **Giorno**: sole caldo dalla finestra.
- **Alba e tramonto** (5:30–8 e 18–20:30): sole più basso e arancio.
- **Sera**: si accendono le lampade, con luci, alone e paralume che brillano.
- **Notte**: luce fredda della luna; dalle 23 alle 6 le lampade restano basse e solo la lanterna fa da lucina notturna.
- **Sonno**: Mochi dorme dalle 22 alle 7. Se lo si accarezza, gli si dà un buffetto o del cibo si sveglia brontolando e resta sveglio 40 s. Al mattino si sveglia da solo, di buonumore.
- La luce diffusa e i riflessi usano 5 mappe d'ambiente, una per fascia di luce, create al primo uso.

## Tecnologie

- HTML, CSS e JavaScript senza processo di build, pubblicabile così com'è su GitHub Pages.
- **Three.js** `0.160.0` da CDN (import map). Attenzione: in questa versione `scene.environmentIntensity` non esiste, quindi l'intensità dell'ambiente si regola nei colori della scena d'ambiente (`room.js`, `envFor`).
- Font: Fraunces (titoli) e Figtree (interfaccia).

## Requisiti di base

- Funziona su desktop e mobile, al tocco e con la tastiera (F nutri, A album, H aiuto, M audio).
- Rispetta la riduzione delle animazioni del sistema.
- Qualità adattiva: meno dettagli su telefono (`low`: meno strati del tappeto, ombre più piccole, solo due luci delle lampade), risoluzione ridotta se i fotogrammi calano.

## Parametri di prova (URL)

| Parametro | Effetto |
|---|---|
| `?skipintro` | Salta il dialogo iniziale |
| `?q=low` / `?q=high` | Forza la qualità |
| `?hour=21.5` | Fissa l'ora del giorno |
| `?daylen=120` | Un giorno intero dura 120 secondi (parte da `hour`, o dalle 8) |
| `?cam=close` / `?cam=side` | Inquadrature ravvicinate; con `&pose=sit\|walk\|lie\|sleep` |
| `?mouth=0.8` | Forza l'apertura della bocca |
| `?warm=4` | Simula 4 secondi prima del primo fotogramma (utile per gli screenshot headless) |
| `?debug` | Espone `window.__axo` (`step(n)`, stato di gioco, Mochi, cervello) |

## Registro della sessione (22 dicembre 2026)

1. **Dall'acquario alla stanza**: il fondale subacqueo (`environment.js`, rimosso) è sostituito dal soggiorno pop in `room.js` e `room-textures.js`. Niente più acqua né caustiche; le perle dorate sono diventate bolle di sapone; il cibo cade a terra invece di affondare.
2. **Mochi fuori dall'acqua**: seduto sulla coda sul tappeto, cammina per raggiungere il cibo; camera e HUD riallineati ai toni caldi (vetro color caffè, sfondo crema).
3. **Personaggio da cartone**: pelle liscia, occhi grandi con riflesso e palpebre, guance rosa, branchie a lobi.
4. **Nuove proporzioni** (dai reference): testa grande, corpo affusolato, coda molto più lunga (6,4 unità invece di 3) con paletta; da seduto la coda si arrotola a spirale sotto il busto.
5. **Bocca** sistemata e apribile secondo l'umore; **braccia** come un unico tubo di pelle, proporzionate e più mobili.
6. **Tamagotchi**: emozioni che reagiscono agli eventi e modulano il calo dei bisogni; tutte le skin sbloccate; pulsanti Coccola e Sfida rimossi.
7. **Ciclo giorno/notte** sull'ora reale, con sonno, lampade e luna.
8. **Pancia**: pernacchia con randomizzatore dei toni.
9. **Poster e copertina del disco** senza scritte.

## Prossimi passi

1. **[DA DEFINIRE]** Pubblicazione su GitHub Pages (gestita a parte, in attesa del repository).
2. **[DA DEFINIRE]** Pubblico e uso del sito oltre al gioco.
3. Migliorie proposte (da scegliere):
   - Mochi cammina nella stanza evitando i mobili, e va da solo verso un gioco (pouf, tappeto, raggio di sole).
   - Oggetti interattivi: accendere e spegnere le lampade, avviare il giradischi con musica, aprire la finestra.
   - Specchio che riflette davvero la stanza e Mochi (riflesso in tempo reale, costoso su telefono).
   - Cielo visibile da una finestra sulla parete di fondo, che cambia con l'ora.
   - Più espressioni: sopracciglia o occhi a mezzaluna quando ride, lacrimuccia da triste.
   - Una terza necessità (energia o pulizia) e piccoli minigiochi al posto della sfida rimossa.
   - Notifiche o promemoria ("Mochi ha fame") con un manifest PWA, per giocarci come un vero tamagotchi.
   - Accessori sbloccabili (cappellini, papillon) al posto dei morph a livelli.
