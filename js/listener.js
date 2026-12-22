// Orecchio di Axl: riconosce la musica dal microfono e ne segue il ritmo.
// L'audio si analizza solo qui, nel browser: non viene riprodotto, registrato né inviato.
import { clamp } from "./noise.js";

const RATE = 50; // campioni al secondo dell'inviluppo
const HISTORY = RATE * 6; // secondi su cui si cerca il ritmo
const MIN_LEVEL = 0.006; // sotto questa ampiezza è silenzio
const TEMPO = { min: 60, max: 180 };

/**
 * Ritmo di un inviluppo di "attacchi": autocorrelazione tra 60 e 180 battiti al minuto.
 * strength (0–1) dice quanto il ritmo è regolare: alta per la musica, bassa per voci e rumori.
 */
function findBeat(onsets) {
    const n = onsets.length;
    const mean = onsets.reduce((a, b) => a + b, 0) / n;
    const x = onsets.map((v) => v - mean);
    const energy = x.reduce((a, v) => a + v * v, 0) || 1;
    const correlation = (lag) => {
        let sum = 0;
        for (let i = lag; i < n; i++) sum += x[i] * x[i - lag];
        return (sum / energy) * (n / (n - lag));
    };
    let best = { lag: 0, score: 0 };
    for (let lag = Math.floor((60 * RATE) / TEMPO.max); lag <= Math.ceil((60 * RATE) / TEMPO.min); lag++) {
        // A parità di regolarità si preferisce un passo comodo da ballare, attorno a 110.
        const bpm = (60 * RATE) / lag;
        const score = correlation(lag) * Math.exp(-0.5 * Math.log2(bpm / 110) ** 2);
        if (score > best.score) best = { lag, score };
    }
    if (!best.lag) return { bpm: 0, strength: 0, phase: 0 };
    // Affina tra due campioni, poi cerca su quale istante cadono i colpi.
    const [a, b, c] = [-1, 0, 1].map((d) => correlation(best.lag + d));
    const bend = a - 2 * b + c;
    const period = best.lag + (bend < 0 ? (0.5 * (a - c)) / bend : 0);
    let phase = 0;
    let top = -Infinity;
    for (let p = 0; p < period; p++) {
        let sum = 0;
        for (let i = n - 1 - p; i >= 0; i -= period) sum += onsets[Math.round(i)] ?? 0;
        if (sum > top) [top, phase] = [sum, p];
    }
    return { bpm: (60 * RATE) / period, strength: clamp(b, 0, 1), phase: phase / period };
}

export class Listener {
    constructor() {
        this.on = false;
        this.hearsMusic = false;
        this.beat = 0; // battiti contati da quando sente musica
        this.bpm = 0;
        this.confidence = 0;
    }

    /** Accende o spegne il microfono: "on", "off" o "denied". */
    async toggle() {
        if (this.on) {
            this.stop();
            return "off";
        }
        try {
            this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
        } catch {
            return "denied";
        }
        this.context = new AudioContext();
        await this.listenTo(this.context.createMediaStreamSource(this.stream));
        return "on";
    }

    /** Collega una sorgente audio al misuratore di bande (non agli altoparlanti). */
    async listenTo(source) {
        const { context } = source;
        await context.audioWorklet.addModule(new URL("./listener-worklet.js", import.meta.url));
        this.meter = new AudioWorkletNode(context, "band-meter", { numberOfOutputs: 0 });
        this.meter.port.onmessage = ({ data }) => this.sample(data);
        source.connect(this.meter);
        this.previous = [0, 0, 0];
        this.onsets = [];
        this.level = 0;
        this.sinceBeat = 0;
        this.confidence = 0;
        this.on = true;
    }

    stop() {
        if (this.meter) this.meter.port.onmessage = null;
        this.meter?.port.close();
        this.stream?.getTracks().forEach((track) => track.stop());
        this.context?.close();
        this.stream = this.context = this.meter = null;
        this.on = this.hearsMusic = false;
    }

    /** Un campione dell'inviluppo: quanto cresce il volume (in decibel) di bassi, medi e alti. */
    sample(bands) {
        const { previous, onsets } = this;
        this.level += (Math.hypot(...bands) - this.level) * 0.03;
        let onset = 0;
        bands.forEach((band, i) => {
            const loudness = Math.max(0, 1 + Math.log10(band + 1e-6) / 3.5);
            onset += Math.max(0, loudness - previous[i]);
            previous[i] = loudness;
        });
        onsets.push(onset);
        if (onsets.length > HISTORY) onsets.shift();
        if (++this.sinceBeat < RATE / 2 || onsets.length < HISTORY / 2) return;
        this.sinceBeat = 0;
        this.judge(findBeat(onsets));
    }

    /** Ogni mezzo secondo: è musica? La fiducia sale e scende piano, così Axl non parte a ogni rumore. */
    judge({ bpm, strength, phase }) {
        const musical = this.level > MIN_LEVEL && strength > 0.22;
        this.confidence = clamp(this.confidence + (musical ? 0.2 : -0.14), 0, 1);
        const heard = this.hearsMusic;
        this.hearsMusic = this.confidence > (heard ? 0.25 : 0.7);
        if (!musical) return;
        this.bpm = Math.abs(bpm - this.bpm) > 12 || !heard ? bpm : this.bpm + (bpm - this.bpm) * 0.3;
        // Aggancia il battito a quello sentito, per la via più corta.
        const error = phase - (this.beat % 1);
        this.beat += (error - Math.round(error)) * (heard ? 0.35 : 1);
        if (this.beat < 0) this.beat += 1; // al primo aggancio può andare sotto zero
    }

    update(dt) {
        if (this.hearsMusic) this.beat += (dt * this.bpm) / 60;
    }
}
