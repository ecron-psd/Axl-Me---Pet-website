// Effetti sonori e musica sintetizzati con Web Audio: nessun file da scaricare.
import { mulberry32 } from "./noise.js";
import { SONGS } from "./songs.js";
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Le 7 pernacchie di Axl: suoni fissi, sempre uguali, ognuno con il suo carattere.
// Il modello: aria che fa vibrare un "lembo" (treno d'impulsi irregolare, come una corda
// vocale), con turbolenza, bollicine d'umido e la risonanza del corpo. Le irregolarità
// (jitter, shimmer, bollicine) vengono da un generatore con seme fisso: suonano organiche
// ma ogni tipo è identico ogni volta.
//   bursts: [inizio, durata, spinta] · f0: frequenza del lembo · fall: quanto scende
//   jitter/shimmer: irregolarità di periodo e ampiezza per ciclo · flutter: [Hz, profondità]
//   open: quota d'apertura del lembo · noise: aria · wet: umido · tone/body: filtri del corpo
const FART_KINDS = {
    // Corta e asciutta.
    secca: { seed: 11, bursts: [[0, 0.2, 0.95]], f0: 140, fall: 0.75, jitter: 0.08, shimmer: 0.25, flutter: [12, 0.2], open: 0.42, noise: 0.25, wet: 0, tone: 1150, body: 220 },
    // Lunga, con il tremolio del lembo che sbatte.
    tremolante: { seed: 23, bursts: [[0, 0.85, 0.88]], f0: 68, fall: 0.8, jitter: 0.11, shimmer: 0.35, flutter: [19, 0.68], open: 0.47, noise: 0.3, wet: 0.08, tone: 650, body: 150 },
    // Umida, piena di bollicine.
    umida: { seed: 37, bursts: [[0, 0.55, 0.75]], f0: 86, fall: 0.72, jitter: 0.26, shimmer: 0.55, flutter: [8, 0.45], open: 0.52, noise: 0.5, wet: 0.85, tone: 820, body: 190 },
    // A raffica: cinque colpetti sempre più deboli.
    raffica: {
        seed: 41, bursts: [[0, 0.09, 0.95], [0.17, 0.07, 0.8], [0.31, 0.11, 0.68], [0.5, 0.06, 0.5], [0.62, 0.08, 0.38]],
        f0: 110, fall: 0.85, jitter: 0.11, shimmer: 0.3, flutter: [12, 0.15], open: 0.44, noise: 0.3, wet: 0.15, tone: 900, body: 205,
    },
    // Fischio stretto e acuto.
    sibilo: { seed: 53, bursts: [[0, 0.6, 0.68]], f0: 360, fall: 0.84, jitter: 0.035, shimmer: 0.15, flutter: [7, 0.22], open: 0.25, noise: 0.35, wet: 0, tone: 2700, body: 480 },
    // Silenziosa ma… quasi solo aria.
    sbuffo: { seed: 67, bursts: [[0, 1.0, 0.55]], f0: 90, fall: 0.8, jitter: 0.25, shimmer: 0.6, flutter: [6, 0.5], open: 0.5, noise: 1, wet: 0, tone: 900, body: 260, pulse: 0.12 },
    // Il trombone: lunga, grave, che scende e finisce sputacchiando.
    tromba: { seed: 79, bursts: [[0, 1.05, 1]], f0: 82, fall: 0.58, jitter: 0.065, shimmer: 0.25, flutter: [9, 0.2], open: 0.48, noise: 0.2, wet: 0.15, tone: 750, body: 135, sputter: 15 },
};

export const FART_WORDS = {
    secca: "pot!",
    tremolante: "brrrrrr",
    umida: "sprtz",
    raffica: "pot pot pot",
    sibilo: "fiiiii",
    sbuffo: "fssss...",
    tromba: "PRÖÖÖT",
};
// "Soggiorno Soul", il brano originale del giradischi: soul anni '70, Fmaj7 · Em7 · Dm7 · Cmaj7.
const CHORDS = [
    [53, 57, 60, 64], // Fmaj7
    [52, 55, 59, 62], // Em7
    [50, 53, 57, 60], // Dm7
    [48, 52, 55, 59], // Cmaj7
];
const SCALE = [72, 74, 76, 79, 81, 84]; // pentatonica di Do
const midi = (n) => 440 * 2 ** ((n - 69) / 12);

export class Sound {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.lastFart = null;
        this.musicOn = false;
        this.songIndex = 0;
        this.onSong = null; // avviso quando cambia disco
        this.musicStart = 0;
        try {
            this.muted = localStorage.getItem("axo-muted") === "1";
        } catch {
            this.muted = false;
        }
    }

    /** Va chiamato dentro un gesto dell'utente (clic, tocco, tasto). */
    unlock() {
        if (this.ctx) {
            if (this.ctx.state === "suspended") this.ctx.resume();
            return;
        }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.7;
        this.master.connect(this.ctx.destination);
        this.startAmbient();
        if (this.musicOn) this.startMusicNodes();
    }

    setMuted(muted) {
        this.muted = muted;
        try {
            localStorage.setItem("axo-muted", muted ? "1" : "0");
        } catch { /* archiviazione non disponibile */ }
        if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.05);
    }

    startAmbient() {
        // Rumore marrone filtrato: il brusio tenue della stanza.
        const ctx = this.ctx;
        const len = ctx.sampleRate * 4;
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
            last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
            d[i] = last * 3.5;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 420;
        const g = ctx.createGain();
        g.gain.value = 0.045;
        src.connect(lp).connect(g).connect(this.master);
        src.start();
    }

    tone({ type = "sine", from = 440, to = from, dur = 0.2, gain = 0.3, delay = 0, q = 0, at = null, out = null }) {
        if (!this.ctx || this.muted) return;
        const t = at ?? this.ctx.currentTime + delay;
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(from, t);
        o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        let node = o;
        if (q) {
            const f = this.ctx.createBiquadFilter();
            f.type = "bandpass";
            f.frequency.value = from;
            f.Q.value = q;
            o.connect(f);
            node = f;
        }
        node.connect(g).connect(out || this.master);
        o.start(t);
        o.stop(t + dur + 0.05);
    }

    noise({ dur = 0.1, gain = 0.2, type = "bandpass", freq = 1000, q = 1, at = null, out = null }) {
        if (!this.ctx || this.muted) return;
        const ctx = this.ctx;
        const t = at ?? ctx.currentTime;
        if (!this.noiseBuf) {
            const len = ctx.sampleRate;
            this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
            const d = this.noiseBuf.getChannelData(0);
            for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        }
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = freq;
        f.Q.value = q;
        const g = ctx.createGain();
        g.gain.setValueAtTime(gain, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(f).connect(g).connect(out || this.master);
        src.start(t, Math.random() * 0.5);
        src.stop(t + dur + 0.02);
    }

    pop() {
        this.tone({ from: 900, to: 1800, dur: 0.09, gain: 0.25 });
        this.tone({ from: 300, to: 120, dur: 0.08, gain: 0.15, delay: 0.02 });
    }

    plop() {
        this.tone({ from: 520, to: 160, dur: 0.16, gain: 0.22 });
    }

    /** Morso: scricchiolio breve. */
    munch() {
        this.noise({ dur: 0.07, gain: 0.25, freq: rnd(1400, 2400), q: 1.5 });
        this.noise({ dur: 0.05, gain: 0.18, freq: rnd(700, 1100), q: 2, at: this.ctx ? this.ctx.currentTime + 0.06 : 0 });
    }

    gulp() {
        this.tone({ from: 180, to: 60, dur: 0.22, gain: 0.45 });
        this.tone({ type: "triangle", from: 600, to: 260, dur: 0.12, gain: 0.12, delay: 0.05 });
    }

    boop() {
        this.tone({ type: "triangle", from: 660, to: 990, dur: 0.14, gain: 0.2 });
    }

    purr() {
        this.tone({ type: "sawtooth", from: 95, to: 80, dur: 0.35, gain: 0.08, q: 4 });
        this.tone({ type: "sine", from: 740, to: 880, dur: 0.18, gain: 0.08, delay: 0.08 });
    }

    nope() {
        this.tone({ type: "square", from: 220, to: 180, dur: 0.12, gain: 0.08 });
        this.tone({ type: "square", from: 200, to: 150, dur: 0.14, gain: 0.08, delay: 0.14 });
    }

    stomp() {
        this.tone({ from: 120, to: 45, dur: 0.18, gain: 0.4 });
        this.noise({ dur: 0.08, gain: 0.12, type: "lowpass", freq: 400 });
    }

    kick() {
        this.tone({ from: 160, to: 70, dur: 0.12, gain: 0.35 });
        this.tone({ type: "triangle", from: 500, to: 700, dur: 0.08, gain: 0.08, delay: 0.01 });
    }

    boing() {
        this.tone({ type: "sine", from: 180, to: 520, dur: 0.28, gain: 0.25 });
        this.tone({ type: "triangle", from: 360, to: 900, dur: 0.22, gain: 0.06, delay: 0.02 });
    }

    click() {
        this.tone({ type: "square", from: 1800, to: 1200, dur: 0.025, gain: 0.06 });
        this.tone({ type: "square", from: 900, dur: 0.02, gain: 0.04, delay: 0.05 });
    }

    chime() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
            this.tone({ type: "triangle", from: f, dur: 0.5, gain: 0.18, delay: i * 0.09 }),
        );
    }

    // --- Pernacchie ----------------------------------------------------------------
    /**
     * Pernacchia: uno dei 7 tipi (mai lo stesso due volte di fila). Ogni tipo è un suono
     * fisso: viene calcolato una volta sola, campione per campione, e poi riusato identico.
     * Restituisce il tipo uscito.
     */
    fart() {
        const kinds = Object.keys(FART_KINDS).filter((k) => k !== this.lastFart);
        const kind = pick(kinds);
        this.lastFart = kind;
        if (!this.ctx || this.muted) return kind;
        const P = FART_KINDS[kind];
        this.fartCache ||= new Map();
        if (!this.fartCache.has(kind)) this.fartCache.set(kind, this.renderFart(P));
        const ctx = this.ctx;
        const src = ctx.createBufferSource();
        src.buffer = this.fartCache.get(kind);
        const body = ctx.createBiquadFilter();
        body.type = "peaking";
        body.frequency.value = P.body;
        body.Q.value = 1.3;
        body.gain.value = 7;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = P.tone;
        lp.Q.value = 0.9;
        const g = ctx.createGain();
        g.gain.value = 0.85;
        src.connect(body).connect(lp).connect(g).connect(this.master);
        src.start();
        return kind;
    }

    /**
     * Sintesi di una pernacchia: periodo e ampiezza di ogni ciclo del lembo variano (jitter e
     * shimmer), la pressione dell'aria sale, oscilla e cala, l'umido aggiunge bollicine.
     * Tutto il "caso" viene dal seme del tipo, quindi il risultato è sempre lo stesso.
     */
    renderFart(P) {
        const R = mulberry32(P.seed);
        const r = (a, b) => a + R() * (b - a);
        const ctx = this.ctx;
        const sr = ctx.sampleRate;
        const last = P.bursts.reduce((m, b) => Math.max(m, b[0] + b[1]), 0);
        const dur = last + 0.12;
        const n = Math.ceil(dur * sr);
        const buf = ctx.createBuffer(1, n, sr);
        const d = buf.getChannelData(0);

        // Deriva lenta (somma di seni): la spinta non è mai regolare.
        const waves = Array.from({ length: 3 }, () => [r(0.7, 3.5), r(0, 6.3), r(0.3, 1)]);
        const drift = (t) => waves.reduce((s, [f, ph, a]) => s + Math.sin(t * f * 6.283 + ph) * a, 0) / 2.2;
        const pressure = (t) => {
            let p = 0;
            for (const [s, len, amp] of P.bursts) {
                if (len <= 0 || t < s || t > s + len + 0.08) continue;
                const k = t - s;
                const att = Math.min(1, k / Math.min(0.03, len * 0.3));
                const rel = k > len ? Math.max(0, 1 - (k - len) / 0.08) : 1;
                const sag = 1 - 0.35 * (k / len); // la spinta cala verso la fine
                p = Math.max(p, amp * att * att * rel * sag);
            }
            if (P.sputter && t > last * 0.78 && t < last + 0.05) {
                // Finale sputacchiato: la pressione si spezza a singhiozzo.
                p *= Math.sin(t * P.sputter * 6.283) > -0.2 ? 1 : 0.08;
            }
            return Math.max(0, p * (1 + drift(t) * 0.18));
        };

        let phase = 0;
        let jit = 1;
        let shim = 1;
        let hp = 0;
        let hpPrev = 0;
        const bubbles = [];
        const pulseAmp = P.pulse ?? 1;
        const flutterPh = r(0, 6.283);
        for (let i = 0; i < n; i++) {
            const t = i / sr;
            const p = pressure(t);
            const prog = t / last;
            const f = P.f0 * (1 - (1 - P.fall) * prog) * (0.55 + 0.45 * Math.min(1, p)) * (1 + drift(t * 1.7) * 0.08) * jit;
            phase += f / sr;
            if (phase >= 1) {
                phase -= 1;
                // Ogni ciclo del lembo è diverso dal precedente.
                jit = 1 + (R() * 2 - 1) * P.jitter;
                shim = 1 + (R() * 2 - 1) * P.shimmer;
                if (P.wet > 0 && R() < P.wet * 0.08) shim *= 0.15; // un ciclo "salta"
            }
            const fl = 1 - P.flutter[1] * (0.5 + 0.5 * Math.sin(t * P.flutter[0] * 6.283 + flutterPh));
            const pulse = phase < P.open ? Math.sin((Math.PI * phase) / P.open) ** 2 : 0;
            const air = (R() * 2 - 1) * P.noise * (0.3 + 0.7 * pulse);
            let s = ((pulse - P.open * 0.5) * shim * fl * pulseAmp + air * 0.5) * p;
            // Bollicine d'umido: brevi oscillazioni smorzate.
            if (P.wet > 0 && p > 0.1 && R() < (P.wet * 45) / sr) {
                bubbles.push({ t0: t, f: r(140, 650), dec: r(0.006, 0.025), a: r(0.15, 0.4) * p });
            }
            for (let b = bubbles.length - 1; b >= 0; b--) {
                const B = bubbles[b];
                const k = t - B.t0;
                if (k > B.dec * 5) {
                    bubbles.splice(b, 1);
                    continue;
                }
                s += Math.sin(k * B.f * 6.283) * Math.exp(-k / B.dec) * B.a;
            }
            // Blocco della componente continua e leggera saturazione (il "raschio").
            hp = s - hpPrev + 0.995 * hp;
            hpPrev = s;
            d[i] = Math.tanh(hp * 1.8) * 0.8;
        }
        for (let i = 0; i < 64 && i < n; i++) d[n - 1 - i] *= i / 64;
        return buf;
    }

    // --- Musica del giradischi --------------------------------------------------------
    /** Il disco sul piatto. */
    get song() {
        return SONGS[this.songIndex];
    }

    /** Battiti (del ballo) trascorsi dall'inizio del disco: vale anche ad audio spento. */
    get beat() {
        if (!this.musicOn) return 0;
        return ((performance.now() - this.musicStart) / 1000) * (this.song.dance / 60);
    }

    /** Accende o spegne il giradischi (riparte dal disco su cui era rimasto). */
    setMusic(on) {
        if (on === this.musicOn) return;
        this.musicOn = on;
        if (on) this.playSong(this.songIndex);
        else this.stopMusicNodes();
    }

    /** Mette sul piatto il disco successivo (e lo fa suonare). */
    nextSong() {
        this.musicOn = true;
        this.playSong((this.songIndex + 1) % SONGS.length);
    }

    playSong(i) {
        this.songIndex = i;
        this.musicStart = performance.now();
        this.step = 0;
        if (this.ctx) this.startMusicNodes();
        this.onSong?.(this.song);
    }

    startMusicNodes() {
        this.stopMusicNodes();
        const ctx = this.ctx;
        this.musicBus = ctx.createGain();
        this.musicBus.gain.value = 0.0001;
        this.musicBus.gain.exponentialRampToValueAtTime(0.55, ctx.currentTime + 0.6);
        // Un velo di "vinile": fruscio e crepitii.
        const len = ctx.sampleRate * 2;
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const dd = buf.getChannelData(0);
        for (let i = 0; i < len; i++) dd[i] = Math.random() < 0.0008 ? rnd(-0.8, 0.8) : (Math.random() * 2 - 1) * 0.02;
        const crackle = ctx.createBufferSource();
        crackle.buffer = buf;
        crackle.loop = true;
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = 1500;
        const cg = ctx.createGain();
        cg.gain.value = 0.25;
        crackle.connect(hp).connect(cg).connect(this.musicBus);
        crackle.start();
        this.crackle = crackle;
        this.musicBus.connect(this.master);
        this.step = 0;
        this.nextStepTime = ctx.currentTime + 0.08;
        this.scheduler = setInterval(() => this.scheduleMusic(), 40);
    }

    stopMusicNodes() {
        clearInterval(this.scheduler);
        this.scheduler = null;
        if (this.musicBus) {
            const bus = this.musicBus;
            const crackle = this.crackle;
            bus.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.15);
            setTimeout(() => {
                bus.disconnect();
                crackle?.stop();
            }, 700);
            this.musicBus = null;
        }
    }

    scheduleMusic() {
        if (!this.ctx || !this.musicBus) return;
        const ctx = this.ctx;
        while (this.nextStepTime < ctx.currentTime + 0.15) {
            const song = this.song;
            const stepDur = 60 / song.bpm / song.stepsPerBeat;
            // Finito il disco (dopo qualche ripetizione) passa al successivo.
            if (this.step >= song.loop * song.repeats) {
                this.songIndex = (this.songIndex + 1) % SONGS.length;
                this.step = 0;
                this.musicStart = performance.now() + (this.nextStepTime - ctx.currentTime) * 1000;
                this.onSong?.(this.song);
                this.nextStepTime += 0.6; // una pausa tra un disco e l'altro
                continue;
            }
            if (song.generative) this.playSoulStep(this.step, this.nextStepTime, stepDur);
            else this.playSongStep(song, this.step, this.nextStepTime, stepDur);
            this.step++;
            this.nextStepTime += stepDur;
        }
    }

    /** Un passo di un brano scritto: note degli strumenti e batteria leggera. */
    playSongStep(song, step, t, sd) {
        if (this.muted) return;
        const out = this.musicBus;
        const s = step % song.loop;
        for (const e of song.byStep.get(s) || []) {
            const len = e.dur * sd;
            for (const n of e.notes) this.instrument(e.inst, midi(n), len, t, out, e.notes.length);
        }
        if (song.drums === "rag" && s % 2 === 0) {
            this.noise({ dur: 0.035, gain: s % 4 === 2 ? 0.05 : 0.025, type: "highpass", freq: 7000, q: 0.5, at: t, out });
        } else if (song.drums === "march") {
            const b = s % 16;
            if (b === 0 || b === 8) this.tone({ from: 110, to: 45, dur: 0.2, gain: 0.35, at: t, out });
            if (b === 4 || b === 12) this.noise({ dur: 0.1, gain: 0.09, freq: 1800, q: 0.8, at: t, out });
            if (b % 2 === 0) this.noise({ dur: 0.03, gain: 0.025, type: "highpass", freq: 7000, q: 0.5, at: t, out });
        }
    }

    /** Strumenti sintetizzati. */
    instrument(kind, f, len, t, out, voices = 1) {
        const v = 1 / Math.sqrt(voices);
        if (kind === "piano") {
            // Attacco netto, coda che si spegne (con un po' di risonanza come col pedale).
            const ring = Math.min(2.2, Math.max(0.35, len * 2.5));
            this.tone({ type: "sine", from: f, dur: ring, gain: 0.13 * v, at: t, out });
            this.tone({ type: "triangle", from: f * 2, dur: ring * 0.35, gain: 0.025 * v, at: t, out });
        } else if (kind === "lead") {
            this.tone({ type: "triangle", from: f, dur: len * 0.95, gain: 0.1 * v, at: t, out });
            this.tone({ type: "sine", from: f * 2, dur: len * 0.6, gain: 0.025 * v, at: t, out });
        } else if (kind === "bass") {
            this.tone({ type: "triangle", from: f, dur: Math.max(0.2, len * 1.1), gain: 0.28, at: t, out });
        } else if (kind === "comp") {
            this.tone({ type: "sine", from: f, dur: Math.max(0.15, len * 0.9), gain: 0.05 * v, at: t, out });
        } else if (kind === "pad") {
            this.tone({ type: "sine", from: f, dur: len * 1.15, gain: 0.07 * v, at: t, out });
        }
    }

    /** Soggiorno Soul: groove generativo (sempre in tono, mai uguale). */
    playSoulStep(step, t, sd) {
        if (this.muted) return;
        const out = this.musicBus;
        const s = step % 16;
        const chord = CHORDS[Math.floor(step / 16) % CHORDS.length];
        // Cassa e rullante morbidi, charleston in levare.
        if (s === 0 || s === 10) this.tone({ from: 110, to: 42, dur: 0.22, gain: 0.5, at: t, out });
        if (s === 4 || s === 12) this.noise({ dur: 0.14, gain: 0.16, freq: 1800, q: 0.8, at: t, out });
        if (s % 2 === 0) this.noise({ dur: 0.04, gain: s % 4 === 2 ? 0.07 : 0.035, type: "highpass", freq: 7000, q: 0.5, at: t, out });
        // Basso: fondamentale, quinta e un'ottava che rimbalza.
        const bass = { 0: 0, 3: 0, 6: 7, 8: 12, 11: 7, 14: 0 }[s];
        if (bass !== undefined) this.tone({ type: "triangle", from: midi(chord[0] - 12 + bass), dur: sd * 2.2, gain: 0.32, at: t, out });
        // Piano elettrico: accordi in levare, sincopati.
        if (s === 2 || s === 7 || s === 10 || s === 15) {
            for (const nn of chord) {
                this.tone({ type: "sine", from: midi(nn), dur: sd * 3.2, gain: 0.06, at: t, out });
                this.tone({ type: "triangle", from: midi(nn + 12), dur: sd * 1.5, gain: 0.015, at: t, out });
            }
        }
        // Melodia: note della pentatonica, a caso ma sempre in tono.
        if (s % 2 === 0 && Math.random() < 0.32) {
            const note = pick(SCALE);
            this.tone({ type: "sine", from: midi(note), to: midi(note) * 0.995, dur: sd * rnd(1.5, 3.5), gain: 0.07, at: t, out });
        }
    }
}
