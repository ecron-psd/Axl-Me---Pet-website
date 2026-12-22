// Superficie della testa di Axl, in coordinate locali della testa (origine al centro).
// Una sola descrizione, usata da pelle, occhi, bocca, abiti e controllo delle mani.
import { AXOLOTL as A } from "./character.js";
import { smoothstep } from "./noise.js";

export const HEAD_Y = A.head.center[1];
const HALF_W = A.head.size[0] / 2;
const HALF_D = A.head.size[2] / 2;
const EXP = A.head.exponent;
const TAU = Math.PI * 2;

export const MOUTH_Y = A.mouth.y - HEAD_Y;
export const MOUTH_HALF = A.mouth.width / 2;
const REST_SMILE = 0.6;

/** Altezza della linea della bocca per t ∈ [-1, 1]. La stessa formula è nello shader (MOUTH_GLSL). */
export function mouthLine(t, smile = REST_SMILE) {
    const a = Math.min(1, Math.abs(t));
    const corners = (smile >= 0 ? 0.052 : 0.045) * smile * a ** 2.1;
    const wave = 0.006 * (1 - a * a) * Math.cos(TAU * t) * (smile >= 0 ? 1 : -1);
    return MOUTH_Y + corners + wave;
}

const cheekWidth = (y) => 1 + 0.07 * Math.exp(-(((y + 0.11) / 0.15) ** 2)) - 0.05 * smoothstep(0.05, 0.3, y);
const halfHeight = (y) => (y > 0 ? A.head.top : A.head.bottom);

/** Rilievo del muso: labbro superiore pieno che sporge, mandibola più indietro, mento tondo. */
function muzzle(x, y) {
    const lip = mouthLine(x / MOUTH_HALF);
    const snout = 0.085 * Math.exp(-((x / 0.38) ** 2 + ((y + 0.07) / 0.14) ** 2));
    const step = 0.05 * smoothstep(lip + 0.008, lip - 0.045, y) * Math.exp(-((x / 0.33) ** 4));
    const chin = 0.03 * Math.exp(-((x / 0.24) ** 2 + ((y - MOUTH_Y + 0.12) / 0.06) ** 2));
    return snout - step + chin;
}

/** Superellissoide: 1 sulla superficie, meno dentro, più fuori. */
function rho(x, y, z) {
    return (Math.abs(x / (HALF_W * cheekWidth(y))) ** EXP + Math.abs(y / halfHeight(y)) ** EXP + Math.abs(z / HALF_D) ** EXP) ** (1 / EXP);
}

/** Distanza (approssimata) di un punto dalla testa: negativa dentro. */
export function headDistance(x, y, z) {
    const r = rho(x, y, z - muzzle(x, y) * smoothstep(0, 0.15, z));
    return Math.sqrt(x * x + y * y + z * z) * (1 - 1 / Math.max(r, 0.05));
}

/** Profondità del viso nel punto (x, y). */
export function faceZ(x, y) {
    const r = 1 - Math.abs(x / (HALF_W * cheekWidth(y))) ** EXP - Math.abs(y / halfHeight(y)) ** EXP;
    const z = r > 0 ? HALF_D * r ** (1 / EXP) : 0;
    return z + muzzle(x, y) * smoothstep(0, 0.15, z);
}

export function faceNormal(x, y, out) {
    const e = 0.004;
    return out.set((faceZ(x - e, y) - faceZ(x + e, y)) / (2 * e), (faceZ(x, y - e) - faceZ(x, y + e)) / (2 * e), 1).normalize();
}

/** Punto del cranio nella direzione data, sollevato di `lift` (per cappelli e bandane). */
export function skullPoint(dir, lift, out) {
    const s = 1 / rho(dir.x, dir.y, dir.z);
    return out.copy(dir).multiplyScalar(s + lift);
}
