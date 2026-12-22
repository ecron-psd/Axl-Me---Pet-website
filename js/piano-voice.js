// Voce del pianoforte: calcola una nota come somma di armoniche che si spengono a velocità diverse,
// con il colpo del martelletto e le corde doppie leggermente scordate. Gira in un worker (in fondo al
// file), così la scena non si ferma mentre le note vengono preparate.
import { mulberry32 } from "./noise.js";

const DURATION = 4;
const SILENCE = 2e-4;
const TAU = Math.PI * 2;
const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** Campioni di una corda di pianoforte alla nota MIDI data. */
export function renderNote(midi, sampleRate) {
    const f0 = frequency(midi);
    const out = new Float32Array(Math.floor(DURATION * sampleRate));
    const stiffness = 0.00012 * 2 ** ((midi - 48) / 14); // le corde vere hanno armoniche un po' crescenti
    const decay = 0.42 * 2 ** ((midi - 60) / 17); // le note acute si spengono prima
    const partials = Math.min(22, Math.floor((sampleRate * 0.42) / f0));
    for (let n = 1; n <= partials; n++) {
        const f = n * f0 * Math.sqrt(1 + stiffness * n * n);
        if (f > sampleRate * 0.45) break;
        // Il martelletto colpisce a 1/8 della corda: attenua le armoniche vicine all'ottava.
        const strike = Math.abs(Math.sin((n * Math.PI) / 8)) + 0.06;
        const level = (strike / n ** 1.25) * Math.exp(-f / 5200);
        const rate = decay * (1 + 0.32 * n);
        for (const [detune, share] of [[1, 0.6], [1.00055, 0.4]]) {
            // Oscillatore ricorsivo: un seno senza chiamare Math.sin a ogni campione.
            const w = (TAU * f * detune) / sampleRate;
            const k = 2 * Math.cos(w);
            const phase = n * 1.7 * detune;
            let a = Math.sin(phase - w);
            let b = Math.sin(phase - 2 * w);
            // Due velocità di spegnimento: attacco brillante, coda lunga.
            let fast = level * share * 0.75;
            let slow = level * share * 0.25;
            const fastStep = Math.exp((-rate * 3.2) / sampleRate);
            const slowStep = Math.exp((-rate * 0.75) / sampleRate);
            // Quando un'armonica non si sente più si passa alla successiva.
            for (let i = 0; i < out.length && fast + slow > SILENCE; i++) {
                const s = k * a - b;
                b = a;
                a = s;
                out[i] += s * (fast + slow);
                fast *= fastStep;
                slow *= slowStep;
            }
        }
    }
    // Colpo di legno e feltro all'inizio.
    const rand = mulberry32(midi);
    let low = 0;
    const thumpLength = Math.floor(0.05 * sampleRate);
    for (let i = 0; i < thumpLength; i++) {
        low += (rand() * 2 - 1 - low) * 0.12;
        out[i] += low * 0.5 * Math.exp((-i / sampleRate) * 90);
    }
    let peak = 0;
    for (const s of out) peak = Math.max(peak, Math.abs(s));
    const attack = Math.floor(0.002 * sampleRate);
    const fade = Math.floor(0.2 * sampleRate);
    for (let i = 0; i < out.length; i++) {
        out[i] *= Math.min(1, i / attack, (out.length - i) / fade) / peak;
    }
    return out;
}

// Usato come worker: riceve { midi, sampleRate }, risponde con i campioni.
if (typeof WorkerGlobalScope !== "undefined") {
    self.onmessage = ({ data: { midi, sampleRate } }) => {
        const samples = renderNote(midi, sampleRate);
        self.postMessage({ midi, samples }, [samples.buffer]);
    };
}
