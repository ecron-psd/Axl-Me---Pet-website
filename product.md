# Product — Axl, axolotl 3D

> Documento di lavoro. Le sezioni segnate **[DA DEFINIRE]** sono decisioni ancora aperte.

## In una frase

Un piccolo tamagotchi nel browser: Axl, un axolotl 3D in stile cartone, vive in un soggiorno pop anni '70. Va nutrito, coccolato e fatto giocare con gli oggetti della stanza; il suo umore cambia con i bisogni, con quello che gli succede e con le ore del giorno, che passano da sole.

## File

| File | Contenuto |
|---|---|
| `index.html` | Pagina e interfaccia, con le classi di **Tailwind**; colori e font sono nel tema in cima al file |
| `style.css` | Solo ciò che non è interfaccia: cursore della scena, attesa del caricamento, movimento ridotto |
| `js/main.js` | Renderer, camera, orologio, ciclo principale; crea gli oggetti e li mette in comune |
| **Axl** | |
| `js/character.js` | Misure e colori, dalla scheda `AXOLOTL_CHARACTER.md` |
| `js/axolotl.js`, `js/axolotl-parts.js` | Pelle, ossa, animazione, contatti; mani, piedi, branchie, materiali |
| `js/head-surface.js`, `js/body-surface.js`, `js/organic.js` | Superfici del corpo e loro fusione in una pelle unica |
| `js/poses.js`, `js/springs.js` | Pose, umori, gesti e balli; molle |
| `js/garments.js`, `js/costumes.js` | Pezzi di sartoria e i sei costumi |
| `js/behavior.js`, `js/navigation.js`, `js/solids.js` | Che cosa fa Axl, che strada prende, ingombri dei mobili |
| **Stanza e giochi** | |
| `js/room.js`, `js/room-textures.js`, `js/textures.js`, `js/mirror.js` | Arredi, luci, giorno e notte; texture; specchio |
| `js/playthings.js`, `js/toys.js`, `js/foods.js`, `js/effects.js` | Palla, sacco, xilofono; forme dei cibi; cibo a terra; bolle e nuvolette |
| **Suono** | |
| `js/audio.js`, `js/songs.js`, `js/piano.js`, `js/piano-voice.js` | Effetti e giradischi, brani, pianoforte (le note si calcolano in un worker) |
| `js/listener.js`, `js/listener-worklet.js` | Microfono: riconosce la musica e ne segue il tempo |
| **Gioco e interfaccia** | |
| `js/game.js` | Bisogni, umori, cibi, traguardi, salvataggio |
| `js/ui.js`, `js/input.js`, `js/interactions.js`, `js/cursors.js`, `js/icons.js` | Pulsanti e tastiera, puntatore, effetti dei tocchi, cursori, icone |
| `js/testing.js`, `js/noise.js`, `js/shapes.js` | Parametri di prova; funzioni matematiche; scorciatoie per mesh e materiali |

## La mascotte

Axl (fino al 22 dicembre si chiamava Mochi) è un axolotl (*Ambystoma mexicanum*) disegnato come un personaggio da cartone. Segue la scheda **`AXOLOTL_CHARACTER.md`**: misure, colori e gesti vengono da lì e vivono in `js/character.js`.

Aspetto, pose, gesti, costumi e regole di movimento sono descritti lì. In breve: pelle unica color crema, sei branchie a piuma, coda a S verticale, spalle morbide, mani che si chiudono a pugno. **Le pose le sceglie Axl in base all'umore**: non c'è un menu per comandarle.

## Gioco (stile tamagotchi, con un tocco di Pokémon-io-e-te)

**Bisogni**: sazietà e felicità calano col tempo (anche a pagina chiusa, più piano, senza scendere sotto 10).

**Stati d'animo.** Dipendono dai bisogni e da tre valori nascosti (noia, rabbia, gonfiore). Ogni stato negativo si cura in modo diverso, e la cura è scritta sotto il nome di Axl:

| Stato | Quando | Cura | Effetto |
|---|---|---|---|
| Arrabbiato | Svegliato di notte, coda toccata, troppe carezze, cibo sgradito, cibo rifiutato | Lasciarlo in pace (6 s senza fastidi), mettere un disco, dargli una fragola | Felicità ×2,5, pestoni, mani sui fianchi, non balla |
| Mal di pancia | Ha mangiato da già pieno, o troppi dolci di fila | Massaggiargli la pancia (scappa una pernacchia di sollievo) | Felicità ×1,6, mani sulla pancia |
| Affamato | Sazietà sotto 25 | Dargli da mangiare | Felicità ×2,2 |
| Triste | Felicità sotto 30 | Carezze sulla testa (valgono quasi il doppio) | Si siede, branchie giù |
| Assonnato | Dalle 21:30 alle 7 | Spegnere tutte le luci: va a nanna | Sbadiglia, occhi socchiusi |
| Annoiato | Noia sopra 60 (sale da sola) | Giocare: palla, pouf, musica, bolle | Felicità ×1,8, sospira, a volte va da solo a calciare la palla |

Stati positivi: Al settimo cielo, Felice, Sazio, Tranquillo. Emozioni passeggere: Contentissimo, Giocherellone, Imbarazzato, Buongiorno!, Si scatena (balla), Bleah!, Che sollievo.

**Cibo** (scelta nel dock, tasti 1–6): verme, gamberetto, pesciolino, crocchetta (riempie ma annoia), fragola e mirtilli (dolcetti, calmano la rabbia). Il selettore mostra per ogni cibo un'icona a colori, due barrette (quanto sazia e quanto rallegra) e la descrizione al passaggio del mouse. Il cibo è grande (1,6×) e tra le mani di Axl si rimpicciolisce un po' per non coprirgli il muso. Ogni partita Axl ha un **cibo preferito** (salta di gioia) e uno **sgradito** (lo mangia ma si arrabbia): si scoprono provando e vengono segnati nella scelta. Il cibo cade dall'alto, Axl ci va, lo raccoglie e lo mangia in tre morsi; da sazio lo rifiuta.

**Carezze** (trascinare su Axl) con zone diverse: testa = la adora (mani sulle guance), corpo = gli piace, pancia = pernacchia, coda = non gli piace. Tocco breve = saluto o saltello.

**Pernacchie**: sette suoni fissi (secca, tremolante, umida, a raffica, sibilo, sbuffo, trombone), mai lo stesso due volte di fila. Ognuno è sintetizzato campione per campione (un "lembo" che vibra con periodo e ampiezza irregolari, pressione dell'aria che sale e cala, bollicine d'umido, risonanza del corpo), ma con un seme fisso: suona organico e ogni tipo è sempre identico. Viene calcolato una volta sola e poi riusato. Anche la scritta e la nuvoletta sono fisse per ogni tipo.

**Interazioni con la stanza** (ispirate a Pokémon-io-e-te: si gioca con il personaggio attraverso gli oggetti):
- **Palla**: toccala e rotola; Axl la rincorre e la calcia (fino a 3 volte). Se si annoia ci gioca da solo.
- **Pouf**: toccalo e Axl ci sale con un salto, rimbalza tre volte e scende salutando.
- **Giradischi**: toccalo per cambiare disco (il pulsante **Disco** lo accende e lo spegne). Il disco gira con l'etichetta del suo colore, il braccio si appoggia, parte un avviso con titolo e autore, Axl balla a tratti. A fine brano passa da solo al disco successivo. La musica calma la rabbia e cura la noia.
  - Dischi, tutti liberi da copyright: *Soggiorno Soul* (brano originale generativo), *The Entertainer* (Scott Joplin, 1902), *Inno alla gioia* (Beethoven, 1824), *Per Elisa* (Beethoven, 1810 circa), *Gymnopédie n. 1* (Erik Satie, 1888). Le composizioni sono di pubblico dominio e le suona il sintetizzatore del gioco: non ci sono registrazioni né file audio.
- **Lampade**: ogni lampada (le tre a fungo, quella ad arco, la lanterna) si accende e si spegne per conto suo quando la tocchi; il pulsante **Luci** le comanda tutte insieme. La sera, quando sono tutte spente, Axl va a nanna; accenderne una mentre dorme lo sveglia arrabbiato.
- **Orologio da parete**: toccalo per vedere la data vera di oggi (anche nella finestrella, per qualche secondo).
- **Divano**: Axl ci sale da solo o toccandolo. Si siede, si distende a pancia in giù o su un fianco.
- **Sacco da boxe**: chiude le mani a pugno e lo colpisce; sfoga la rabbia.
- **Xilofono**: a sinistra del pouf; suona una melodia barra per barra. Toccando una barra suona quella nota.
- **Specchio**: appoggiato accanto alla poltrona, riflette davvero la stanza. Axl ci si guarda e fa le smorfie.
- **Microfono** (pulsante **Ascolta**): se sente musica con un ritmo regolare Axl balla a tempo. L'audio si analizza solo nel browser: non viene registrato né inviato.
- **Bolle dorate**: ogni tanto ne sale una, si scoppia toccandola.

**Progressione**: esperienza, livelli e 17 traguardi. Nel pannello **Trofei** quelli ancora da ottenere hanno il lucchetto e il testo sfocato.

**Benvenuto**: al primo avvio un breve messaggio in basso suggerisce due cose da provare. Sparisce da solo appena si gioca.

## Ambientazione: il soggiorno

Stanza pulita e colorata, in stile design anni '70 / pop (scala: 1 unità = 25 cm).
- Pareti bianche, parquet a listoni di rovere miele, battiscopa.
- Tappeto shaggy a scacchi arancio/rosa con bordo fucsia (pelo vero, fatto a strati).
- Divano blu cobalto morbido in stile Togo con cuscini a scacchi bianco/nero.
- Poltrona in pelle nera con telaio di tubo cromato; tavolino rotondo in vetro e acciaio con vaso a scacchi e steli secchi.
- Tavolino rosso a molla con lampada a fungo gialla; lampada a fungo rosa a terra; lampada arancio sullo scaffale.
- Scaffale metallico con dischi, giradischi funzionante e pothos ricadente.
- Lampada ad arco cromata con base bianca, lanterna di carta sferica appesa.
- Specchio ondulato blu appoggiato accanto alla poltrona, sacco da boxe, xilofono, due poster grafici senza scritte, monstera in vaso di terracotta.
- Orologio da parete anni '70 (cornice arancio, tacche blu, lancette nere) che segna l'ora del gioco, con il numero del giorno in una finestrella.
- Pouf bouclé sul bordo del tappeto (in vista, per i salti di Axl) e palla da spiaggia a spicchi.
- Luce del sole dalla portafinestra a sinistra, con l'ombra degli infissi sul pavimento; pulviscolo nel raggio di sole; ombre morbide di contatto.

### Ciclo giornaliero

Le ore **avanzano da sole** con un orologio di gioco (non più l'ora reale): un giorno dura 24 minuti (1 ora = 1 minuto) e mentre Axl dorme il tempo corre 8 volte più veloce. L'ora si legge sull'orologio da parete (il giorno è nella finestrella); ora e giorno vengono salvati e vanno avanti anche a pagina chiusa.
- **Giorno**: sole caldo dalla finestra. **Alba e tramonto** (5:30–8 e 18–20:30): sole basso e arancio.
- **Sera**: le lampade si accendono da sole (si possono spegnere o accendere a mano; al mattino tornano automatiche).
- **Notte**: luce fredda della luna; dalle 23 alle 6 le lampade restano basse tranne la lanterna.
- **Sonno**: dalle 21:30 Axl è assonnato. Con tutte le luci spente va a nanna; se nessuno lo fa crolla da solo alle 23:30. Alle 7 si sveglia di buonumore. Se lo si sveglia prima brontola e resta sveglio 40 s.
- **Dove dorme**: sul divano, a pancia in giù con le mani sulla seduta. In una notte perde circa 25 punti di sazietà: al mattino ha fame.

## Tecnologie

- HTML, CSS e JavaScript senza processo di build, pubblicabile così com'è su GitHub Pages.
- **Three.js** `0.160.0` da CDN (import map). In questa versione `scene.environmentIntensity` non esiste (vedi `room.js`, `envFor`) e non c'è `NeutralToneMapping` consigliato dalla scheda: si usa `ACESFilmicToneMapping`.
- **Tailwind CSS** `4.1.18` dal CDN, versione per browser: niente build. Per un sito molto visitato converrebbe generare il CSS una volta sola con la CLI.
- Font: Fraunces (titoli) e Figtree (interfaccia).

## Requisiti di base

- In alto a destra, sopra sazietà e felicità, c'è la data d'inizio della partita ("Insieme dal …").
- Il menu è una barra in alto, al centro; profilo e bisogni stanno ai lati. Axl resta sempre libero.
- La camera segue un po' Axl, con un leggero ritardo, e **si gira trascinando** lo sfondo (o con le frecce): circa 70° per lato e verso l'alto. Il pulsante che compare in basso a destra (tasto V) la raddrizza.
- Axl resta sempre intero nell'inquadratura, da ogni angolo e formato (`keepInFrame` in `main.js`). Su telefono verticale la sua scheda diventa una fascia bassa.
- Il titolo della scheda del browser è **Axl & Me**.
- Funziona su desktop e mobile, al tocco e con la tastiera (F cibo, 1–6 scegli cibo, L luci, D disco, S ascolta, A aspetto, T trofei, M audio). I pulsanti **Luci** e **Disco** sono rosa finché sono accesi; quello dell'audio sta in basso a destra. Livello, umore, sazietà e felicità sono tutti nella scheda di Axl, in alto a sinistra.
- Rispetta la riduzione delle animazioni del sistema.
- Qualità adattiva: meno dettagli su telefono, risoluzione ridotta se i fotogrammi calano.

## Parametri di prova (URL)

| Parametro | Effetto |
|---|---|
| `?skipintro` | Nasconde il messaggio di benvenuto |
| `?q=low` / `?q=high` | Forza la qualità |
| `?hour=21.5` | Fissa l'ora del giorno |
| `?daylen=120` | Un giorno intero dura 120 secondi (parte da `hour`, se c'è) |
| `?act=feed:gamberetto,pouf,sofa,bag,xylo,mirror,ball,music,next,lights,lamp:0,tray,album,head,belly,tail` | Azioni eseguite all'avvio (`next` = disco successivo, `lamp:N` = una sola lampada) |
| `?cam=close` / `?cam=side` | Inquadrature ravvicinate |
| `?pose=stand\|sit\|lie\|back\|prone\|stretch\|sleep&mood=angry&g=wave` | Blocca Axl in una posa, con un umore e un gesto |
| `?warm=4` | Simula 4 secondi prima del primo fotogramma (utile per gli screenshot headless) |
| `?debug` | Espone `window.__axo` (`step(n)`, stato di gioco, Axl, cervello, azioni) |

## Registro delle sessioni

**22 dicembre 2026, prima parte**
1. **Dall'acquario alla stanza**: il fondale subacqueo è sostituito dal soggiorno pop; le perle dorate diventano bolle di sapone, il cibo cade a terra.
2. **Axl fuori dall'acqua**, personaggio da cartone, bocca apribile, braccia a tubo unico.
3. **Tamagotchi**: emozioni che reagiscono agli eventi; tutte le skin sbloccate.
4. **Ciclo giorno/notte** sull'ora reale; **pancia** con pernacchia a tono casuale.

**22 dicembre 2026, seconda parte** (da `FIXES.md`)
1. **Nuovo Axl** secondo `AXOLOTL_CHARACTER.md`, molto più grande: testone, corpo a pera, branchie a piuma, coda a S con pinna, IK delle braccia, 12 gesti. Misure e colori in `js/character.js`.
2. **Personaggio adattato alle interazioni**: cammina, si china a raccogliere il cibo e lo mangia, calcia la palla, salta sul pouf, balla, dorme raggomitolato.
3. **Pernacchie organiche e diverse** (7 tipi sintetizzati campione per campione).
4. **Selettore di cibi** (4 cibi, più grandi), con preferito e sgradito da scoprire.
5. **Menu "Album" rinominato "Aspetto"**.
6. **Stati d'animo positivi e negativi**, ognuno con la sua cura indicata nell'HUD.
7. **Interazioni con la stanza**: palla, pouf, giradischi con musica, lampade, zone delle carezze.
8. **Ciclo giornaliero progressivo** con orologio di gioco, giorni contati e notte accelerata.

**22 dicembre 2026, terza parte**
1. **Cursore a manina** al posto del mirino: mano che indica (oggetti, pavimento) o mano aperta (su Axl), con un distintivo per l'azione (cibo scelto, cuore, pernacchia, luce, musica, salto, palla, bolla, orologio, sonno).
2. **Mochi diventa Axl**.
3. **Le 7 pernacchie sono suoni fissi**: organiche ma sempre uguali.
4. **Dischi liberi da copyright** sul giradischi (pubblico dominio + un brano originale), con cambio disco e avviso del titolo.
5. **Orologio fisico sulla parete** al posto di quello nell'HUD.
6. **Lampade indipendenti**: ognuna si accende e si spegne per conto suo.

**22 dicembre 2026, Axl organico**
1. **Corpo in una pelle unica** secondo la nuova versione di `AXOLOTL_CHARACTER.md` (reference 1, 2 e 8), più piccolo del 14%.
2. **Branchie, occhi, mani e pinna rifatti**; pose, gesti e umori restano quelli di prima.
3. Da sistemare: in finestre strette la palla può fermarsi dove Axl non arriva, e lui resta a rincorrerla (succedeva anche prima).

**22 dicembre 2026, quarta parte**
1. **Bordi più morbidi**: più segmenti e profili addolciti (spline) per lampade, vasi, tubi, sfere, cilindri; scatole con gli spigoli smussati; cibi e palla più rotondi.
2. **Cibo (FIXES punto 2) migliorato**: cibo più grande, due cibi nuovi (pesciolino, mirtilli), selettore con icone a colori e barrette.
3. **Pupazzetti originali** sul tavolino (al posto di personaggi di serie esistenti, che hanno i diritti).
4. **Camera che segue Axl**, **data vera sull'orologio** al tocco, **data d'inizio** nell'HUD, titolo **Axl & Me**.

**22 dicembre 2026, quinta parte**
1. **Interfaccia riscritta con Tailwind**, barra in alto, benvenuto breve, trofei bloccati.
2. **Corpo**: coda a S verticale, spalle interne e morbide, mani in un pezzo solo con pugno e palmo, molle.
3. **Pose secondo l'umore**; divano, sacco, xilofono, specchio; sonno sul divano e fame notturna.
4. **Contatti**: Axl non attraversa sé stesso né i mobili.
5. **Costumi completi**, **pianoforte** realistico, **microfono**.
6. Tolti i pupazzetti e gli shader dell'acquario; codice diviso in moduli piccoli.

**23 dicembre 2026**
1. **Braccia corrette** in gesti, umori e balli: un po' più lunghe, mani alzate con le dita in su, palmi sul pancino, cibo tra i palmi, guardia e pugni che arrivano al sacco.
2. **Visuale girevole** e inquadratura adattata al telefono.
3. **Maniche dei costumi**: la pelle sotto non si disegna, quindi non sbuca più.

## Prossimi passi

1. **[DA DEFINIRE]** Pubblicazione su GitHub Pages (gestita a parte, in attesa del repository).
2. **[DA DEFINIRE]** Pubblico e uso del sito oltre al gioco.
3. Migliorie proposte (da scegliere):
   - Altre interazioni nella stanza: aprire la finestra, cuscini da lanciare.
   - Minigiochi brevi (indovina sotto quale cuscino, acchiappa le bolle a tempo).
   - Una terza necessità (pulizia o energia) con il suo stato d'animo e la sua cura.
   - Notifiche o promemoria ("Axl ha fame") con un manifest PWA.
