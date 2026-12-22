// Pianoforte: suona note già calcolate da piano-voice.js, con pedale, smorzatori e un po' di stanza.
// Nessun campione da scaricare.
import { mulberry32 } from "./noise.js";

const SAMPLE_STEP = 3; // si calcola una nota ogni tre semitoni; le altre cambiano solo velocità
const rootOf = (midi) => Math.round(midi / SAMPLE_STEP) * SAMPLE_STEP;

export class Piano {
    constructor(ctx) {
        this.ctx = ctx;
        this.buffers = new Map();
        this.input = ctx.createGain();
        this.output = ctx.createGain();
        // Cassa armonica e stanza: una coda breve e scura.
        const reverb = ctx.createConvolver();
        reverb.buffer = this.roomImpulse(1.6);
        const wet = ctx.createGain();
        wet.gain.value = 0.22;
        this.input.connect(this.output);
        this.input.connect(reverb).connect(wet).connect(this.output);
    }

    roomImpulse(seconds) {
        const { ctx } = this;
        const length = Math.floor(seconds * ctx.sampleRate);
        const buf = ctx.createBuffer(2, length, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
            const rand = mulberry32(5 + ch);
            const d = buf.getChannelData(ch);
            let low = 0;
            for (let i = 0; i < length; i++) {
                low += (rand() * 2 - 1 - low) * 0.35;
                d[i] = low * Math.exp((-i / length) * 6) * 0.35;
            }
        }
        return buf;
    }

    /** Calcola le note che mancano per un brano; la promessa si risolve quando sono tutte pronte. */
    prepare(notes) {
        const roots = [...new Set(notes.map(rootOf))];
        return Promise.all(roots.map((midi) => {
            if (!this.buffers.has(midi)) this.buffers.set(midi, this.render(midi));
            return this.buffers.get(midi);
        }));
    }

    /** Chiede una nota al worker; quando arriva, l'AudioBuffer prende il posto della promessa. */
    render(midi) {
        this.worker ??= new Worker(new URL("./piano-voice.js", import.meta.url), { type: "module" });
        const { ctx, worker, buffers } = this;
        return new Promise((resolve) => {
            const receive = ({ data }) => {
                if (data.midi !== midi) return;
                worker.removeEventListener("message", receive);
                const buffer = ctx.createBuffer(1, data.samples.length, ctx.sampleRate);
                buffer.copyToChannel(data.samples, 0);
                buffers.set(midi, buffer);
                resolve();
            };
            worker.addEventListener("message", receive);
            worker.postMessage({ midi, sampleRate: ctx.sampleRate });
        });
    }

    /** Suona una nota: velocity 0–1 cambia volume e brillantezza (prima serve prepare); al rilascio lo smorzatore la ferma. */
    play(midi, at, length, velocity, pedal = false) {
        const { ctx } = this;
        const root = rootOf(midi);
        const src = ctx.createBufferSource();
        src.buffer = this.buffers.get(root);
        src.playbackRate.value = 2 ** ((midi - root) / 12);
        const tone = ctx.createBiquadFilter();
        tone.type = "lowpass";
        tone.frequency.value = 900 + 7500 * velocity ** 1.5;
        const gain = ctx.createGain();
        const pan = ctx.createStereoPanner();
        pan.pan.value = Math.max(-0.5, Math.min(0.5, (midi - 62) / 45)); // bassi a sinistra, acuti a destra
        const level = 0.8 * velocity ** 1.4;
        const release = at + length + (pedal ? 1.2 : 0.02);
        gain.gain.setValueAtTime(level, at);
        gain.gain.setValueAtTime(level, release);
        gain.gain.setTargetAtTime(0, release, pedal ? 0.35 : 0.09);
        src.connect(tone).connect(gain).connect(pan).connect(this.input);
        src.start(at);
        src.stop(release + 2);
    }
}
