// Pose, umori, gesti e balli di Axl: solo dati. axolotl.js li mescola e li anima.
// Unità del personaggio (1 = larghezza della testa), Y in alto, +Z in avanti.
import * as THREE from "three";
import { TAU, smoothstep, clamp } from "./noise.js";

const { lerp } = THREE.MathUtils;

// Velocità con cui ogni parte insegue la posa: il corpo parte, le estremità seguono.
const LAMBDA = {
    hipsX: 6, hipsY: 9, hipsZ: 6, hipsPitch: 7, hipsRoll: 6, hipsYaw: 6,
    chestPitch: 7, chestRoll: 7, chestYaw: 7, chestLift: 8, headPitch: 6, headYaw: 6, headRoll: 6, headFree: 6,
    tailCurl: 2.5, tailWag: 3, tailYaw: 3, tailRoll: 4, toes: 6, tailBend: 3, fist: 12, palm: 6, raise: 9, hold: 10, gills: 4, tremble: 6, open: 12, smile: 8,
    eyes: 14, happyEyes: 12, sleepEyes: 6, eyeScale: 8, blush: 4, squash: 8, follow: 8, grip: 8, hop: 14,
    handL: 11, handR: 9, footL: 12, footR: 12,
};
const VEC_KEYS = ["handL", "handR", "footL", "footR"];
const NUM_KEYS = Object.keys(LAMBDA).filter((k) => !VEC_KEYS.includes(k));

const BODY = {
    hipsX: 0, hipsY: 0, hipsZ: 0, hipsPitch: 0, hipsRoll: 0, hipsYaw: 0,
    chestPitch: 0, chestRoll: 0, chestYaw: 0, chestLift: 0, headPitch: 0, headYaw: 0, headRoll: 0,
    headFree: 0, // 1 = la testa resta dritta anche se il busto è sdraiato
    tailCurl: 0, tailWag: 0, tailYaw: 0, tailRoll: 0,
    tailBend: 0, // curva progressiva verso la punta
    fist: 0, // 1 = mani chiuse a pugno
    palm: 0, // 1 = palmi appoggiati di piatto sul pancino
    raise: 0, // 1 = mani alzate: dita in su e palmi in avanti
    hold: 0, // 1 = palmi uno di fronte all'altro (tenere un boccone, mani giunte)
    toes: 0, // 1 = punte dei piedi in su
    follow: 1, // 1 = le mani seguono il busto, 0 = restano ferme rispetto al pavimento
    grip: 0, // 1 = mani precise, senza oscillazione (mangiare, colpire)
    hop: 0,
    handL: [0.37, 0.47, 0.0], handR: [-0.37, 0.47, 0.0], footL: [0.17, 0.035, 0.06], footR: [-0.17, 0.035, 0.06],
};
const FACE = { gills: 0, tremble: 0, open: 0, smile: 0.6, eyes: 1, happyEyes: 0, sleepEyes: 0, eyeScale: 1, blush: 0, squash: 1 };

const clone = (p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Array.isArray(v) ? [...v] : v]));
export const createParams = () => clone({ ...BODY, ...FACE });
/** Posa completa del corpo; la faccia resta quella dell'umore, se la posa non la indica. */
const pose = (over) => clone({ ...BODY, ...over });

export function copyParams(out, src) {
    for (const k of NUM_KEYS) out[k] = src[k];
    for (const k of VEC_KEYS) for (let i = 0; i < 3; i++) out[k][i] = src[k][i];
    return out;
}

/** Mescola in out i valori (anche parziali) di src con peso w. */
export function mixParams(out, src, w) {
    if (w <= 0) return out;
    for (const k in src) {
        const v = src[k];
        if (typeof v === "number") out[k] = lerp(out[k], v, w);
        else if (Array.isArray(v)) for (let i = 0; i < 3; i++) out[k][i] = lerp(out[k][i], v[i], w);
    }
    return out;
}

/** Avvicina `cur` al bersaglio, ogni valore con la sua velocità. */
export function dampParams(cur, target, dt) {
    for (const k of NUM_KEYS) cur[k] = THREE.MathUtils.damp(cur[k], target[k], LAMBDA[k], dt);
    for (const k of VEC_KEYS) for (let i = 0; i < 3; i++) cur[k][i] = THREE.MathUtils.damp(cur[k][i], target[k][i], LAMBDA[k], dt);
}

// --- Pose ---------------------------------------------------------------------------
export const POSES = {
    // Riposo: peso su un lato, testa inclinata di 4°.
    stand: { ...pose({ hipsRoll: 0.03, chestRoll: -0.015, headRoll: 0.07 }), ...FACE },
    // Seduto a terra con le gambe in avanti.
    sit: pose({
        hipsY: -0.17, hipsPitch: -0.06, chestPitch: 0.14, headPitch: 0.06, headRoll: 0.06,
        handL: [0.3, 0.3, 0.24], handR: [-0.3, 0.3, 0.24], footL: [0.2, 0.06, 0.3], footR: [-0.2, 0.06, 0.3], tailCurl: 0.35, toes: 0.45,
    }),
    // A pancia in giù, testa alta e mani avanti.
    lie: pose({
        hipsY: -0.04, hipsZ: -0.4, hipsPitch: 1.3, chestPitch: -0.3, headFree: 1, headRoll: 0.08, follow: 0,
        handL: [0.24, 0.05, 0.42], handR: [-0.2, 0.05, 0.46], footL: [0.32, 0.05, -0.5], footR: [-0.32, 0.05, -0.46],
        tailWag: 0.25,
    }),
    // Pancia all'aria.
    back: pose({
        hipsY: -0.02, hipsZ: 0.4, hipsPitch: -1.4, headPitch: 0.25, tailYaw: Math.PI, tailRoll: Math.PI, toes: 1,
        handL: [0.36, 0.62, 0.26], handR: [-0.15, 0.55, 0.32], footL: [0.24, 0.42, 0.6], footR: [-0.24, 0.36, 0.62],
    }),
    // Disteso a pancia in giù, busto orizzontale e mento sulle mani (sul divano).
    prone: pose({
        hipsY: -0.01, hipsZ: -0.2, hipsPitch: 1.62, headFree: 1, headPitch: 0.12, headYaw: -0.6, headRoll: 0.08, follow: 0,
        handL: [0.15, 0.08, 0.68], handR: [-0.15, 0.08, 0.7], footL: [0.17, 0.07, -0.5], footR: [-0.17, 0.07, -0.48], toes: -1.9, tailBend: 0.5,
    }),
    // Disteso su un fianco: corpo orizzontale e testa appoggiata.
    stretch: pose({
        hipsX: 0.4, hipsY: -0.01, hipsRoll: 1.52, headFree: 0.08, headRoll: 0.08, follow: 0,
        handR: [-0.62, 0.06, 0.34], handL: [-0.12, 0.34, 0.36], footL: [0.68, 0.36, 0.08], footR: [0.68, 0.12, 0.1], tailYaw: -1.45, tailBend: -0.9, tailRoll: -1.2, toes: 0.4,
    }),
};
// Sonno: disteso a pancia in giù, mani sul divano, occhi chiusi.
POSES.sleep = {
    ...clone(POSES.prone), headPitch: 0.2, headRoll: 0.16,
    eyes: 0, sleepEyes: 1, happyEyes: 0, open: 0, smile: 0.35, gills: -0.45,
};
export const LYING = ["lie", "back", "prone", "stretch", "sleep"];
/** Palmi appoggiati sul pancino. */
export const BELLY_HANDS = { handL: [0.22, 0.56, 0.25], handR: [-0.22, 0.54, 0.25], palm: 1 };
/** Guardia da boxe: pugni davanti al petto, gomiti piegati. */
export const GUARD_HANDS = { handL: [0.17, 0.85, 0.3], handR: [-0.17, 0.87, 0.32], palm: 0, fist: 1 };

// --- Umori: faccia, branchie e mani (chiavi in game.js) -------------------------------
export const MOODS = {
    calm: { smile: 0.6 },
    happy: { smile: 0.85, gills: 0.2 },
    ecstatic: { smile: 1, open: 0.3, gills: 0.6 },
    joy: { smile: 1, open: 0.5, gills: 0.8 },
    playful: { smile: 1, open: 0.3, gills: 0.5 },
    morning: { smile: 1, open: 0.35, gills: 0.6 },
    full: { smile: 0.9, eyes: 0.72, gills: 0.1, ...BELLY_HANDS },
    curious: { smile: 0.5, eyeScale: 1.08, tremble: 0.7, gills: 0.3 },
    dancing: { smile: 1, open: 0.35, gills: 0.6, happyEyes: 0 },
    embarrassed: { smile: 0.3, blush: 1, gills: -0.4 },
    disgusted: { smile: -0.9, gills: -0.3, eyes: 0.75 },
    hungry: { smile: -0.1, open: 0.18, gills: -0.2, handL: [0.21, 0.52, 0.26], handR: [-0.21, 0.5, 0.26], palm: 1 },
    sad: { smile: -0.85, gills: -0.85, eyes: 0.8, handL: [0.23, 0.48, 0.23], handR: [-0.23, 0.46, 0.23], palm: 1 },
    bored: { smile: -0.15, eyes: 0.55, gills: -0.35 },
    sleepy: { smile: 0.2, eyes: 0.45, gills: -0.4 },
    angry: { smile: -1, gills: -0.7, blush: 0.9, eyes: 0.85, handL: [0.31, 0.6, -0.02], handR: [-0.31, 0.6, -0.02], squash: 0.97 },
    bloated: { smile: -0.55, eyes: 0.8, gills: -0.45, handL: [0.24, 0.5, 0.22], handR: [-0.24, 0.48, 0.22], palm: 1 },
    asleep: {},
};

// --- Gesti --------------------------------------------------------------------------
export const bell = (k, a = 0.15, b = 0.2) => smoothstep(0, a, k) * (1 - smoothstep(1 - b, 1, k));
const side = (m) => (m > 0 ? "handL" : "handR");

/** Gesti: fn(k 0..1, secondi, m = lato ±1, opzioni) → valori di posa (parziali). */
export const GESTURES = {
    // Saluto: una mano in alto che oscilla 3 volte, il corpo si inclina verso la mano.
    wave: { dur: 1.6, fn: (k, t, m) => ({
        [side(m)]: [m * (0.52 + Math.sin(k * TAU * 3) * 0.07), 1.16, 0.27], raise: 1,
        chestRoll: -m * 0.14, hipsRoll: -m * 0.04, headRoll: -m * 0.08, smile: 1, open: 0.3, gills: 0.7,
    }) },
    // Mani sulle guance: spalle su, testa giù, guance rosa, occhi chiusi ad arco.
    cheeks: { dur: 2.0, fn: () => ({
        handL: [0.38, 1.0, 0.3], handR: [-0.38, 1.0, 0.3], raise: 1, chestLift: 0.03, headPitch: 0.1,
        blush: 1, happyEyes: 1, eyes: 0, smile: 0.9, gills: 0.35,
    }) },
    // Gioia: piccolo salto, braccia aperte, una gamba sollevata.
    joy: { dur: 1.4, fn: (k, t, m) => {
        const jump = Math.sin(Math.PI * clamp((k - 0.18) / 0.5, 0, 1));
        return {
            handL: [0.55, 1.14, 0.18], handR: [-0.55, 1.14, 0.18], raise: 1, hop: 0.17 * jump,
            [m > 0 ? "footL" : "footR"]: [m * 0.2, 0.035 + 0.12 * smoothstep(0.1, 0.4, k), 0.1],
            open: 0.7, smile: 1, gills: 1, hipsPitch: -0.05,
        };
    } },
    // Timidezza: busto ruotato, sguardo di lato, mani giunte davanti.
    shy: { dur: 2.2, noLook: true, fn: (k, t, m) => ({
        handL: [0.065, 0.74, 0.3], handR: [-0.065, 0.74, 0.3], hold: 1, chestYaw: m * 0.26, headYaw: m * 0.36,
        headPitch: 0.12, open: 0, smile: 0.25, gills: -0.7, blush: 0.85,
    }) },
    // Curiosità: si sporge avanti, testa inclinata, occhi più grandi, branchie che tremano.
    curious: { dur: 1.8, fn: (k, t, m) => ({
        chestPitch: 0.21, headRoll: m * 0.24, eyeScale: 1.08, tremble: 1, gills: 0.35, smile: 0.5,
    }) },
    // Broncio: testa giù, corpo compresso, bocca rovesciata.
    pout: { dur: 2.0, fn: () => ({
        handL: [0.26, 0.5, 0.1], handR: [-0.26, 0.5, 0.1], headPitch: 0.14, squash: 0.96, smile: -1, gills: -0.8,
    }) },
    // "No" con la testa (cibo rifiutato).
    no: { dur: 1.1, noLook: true, fn: (k) => ({
        headYaw: Math.sin(k * TAU * 2.5) * 0.38, smile: -0.6, gills: -0.3, headPitch: 0.04,
    }) },
    // Sbadiglio con stiracchiata.
    yawn: { dur: 1.9, fn: (k) => {
        const o = Math.sin(Math.PI * clamp((k - 0.1) / 0.75, 0, 1));
        return {
            handL: [0.57, 1.18, 0.1], handR: [-0.57, 1.14, 0.1], raise: 0.8, open: o, eyes: 0.12, headPitch: -0.2,
            chestPitch: -0.08, smile: 0, gills: 0.4, chestLift: 0.03,
        };
    } },
    // Sospiro (annoiato).
    sigh: { dur: 1.7, fn: (k) => ({
        chestLift: -0.035, chestPitch: 0.09, headPitch: 0.13, gills: -0.55, eyes: 0.5,
        open: 0.15 * Math.sin(Math.PI * k), smile: -0.2,
    }) },
    // Pestone (arrabbiato).
    stomp: { dur: 1.0, fn: (k, t, m) => {
        const up = Math.sin(Math.PI * clamp(k / 0.55, 0, 1));
        return {
            [m > 0 ? "footL" : "footR"]: [m * 0.18, 0.035 + 0.13 * up, 0.08], hipsRoll: m * 0.05,
            squash: 0.97, smile: -1, blush: 1, gills: -0.7, headPitch: 0.1,
        };
    } },
    // Calcio alla palla.
    kick: { dur: 0.8, fn: (k, t, m) => {
        const back = smoothstep(0, 0.35, k) * (1 - smoothstep(0.35, 0.5, k));
        const fwd = smoothstep(0.35, 0.5, k) * (1 - smoothstep(0.65, 1, k));
        return {
            [m > 0 ? "footL" : "footR"]: [m * 0.15, 0.04 + 0.1 * (back + fwd), 0.06 - 0.12 * back + 0.34 * fwd],
            handL: [0.4, 0.74, 0.12], handR: [-0.4, 0.74, 0.12], raise: 0.5, hipsPitch: -0.08 * fwd, smile: 1, open: 0.45 * fwd,
            gills: 0.6, hipsRoll: m * 0.06,
        };
    } },
    // Mangiare: si china, raccoglie il boccone con le mani, lo porta alla bocca e mastica.
    eat: { dur: 2.6, noLook: true, fn: (k, t, m, o) => {
        const reach = smoothstep(0, 0.24, k) * (1 - smoothstep(0.32, 0.46, k));
        const lift = smoothstep(0.32, 0.46, k);
        const chew = k > 0.46 ? Math.max(0, Math.sin(((k - 0.46) / 0.54) * Math.PI * 3)) : 0;
        const it = o.itemRoot || { x: 0, y: 0.06, z: 0.5 };
        const p = {
            hipsY: -0.12 * reach, hipsPitch: 0.42 * reach, chestPitch: 0.42 * reach, headPitch: 0.26 * reach + 0.04,
            open: 0.35 * reach + 0.5 * chew, smile: 0.7, gills: 0.2 + 0.4 * lift, follow: lift, grip: 1, hold: lift, palm: 0,
            handL: [lerp(it.x + 0.08, 0.1, lift), lerp(it.y + 0.03, 0.96, lift), lerp(it.z, 0.4, lift)],
            handR: [lerp(it.x - 0.08, -0.1, lift), lerp(it.y + 0.03, 0.95, lift), lerp(it.z, 0.4, lift)],
            eyes: 1 - 0.6 * chew,
        };
        return p;
    } },
    // Pugno al sacco: carica, colpisce ruotando il busto, torna in guardia.
    punch: { dur: 0.42, fn: (k, t, m) => {
        const ext = smoothstep(0.15, 0.42, k) * (1 - smoothstep(0.5, 0.95, k));
        const guard = m > 0 ? "handR" : "handL";
        return {
            [side(m)]: [m * lerp(0.18, 0.05, ext), 0.85, lerp(0.3, 0.66, ext)], [guard]: [-m * 0.17, 0.87, 0.3], fist: 1, palm: 0,
            chestYaw: -m * 0.34 * ext, hipsYaw: -m * 0.12 * ext, chestPitch: 0.1 * ext, smile: 0.5, open: 0.35 * ext, gills: 0.5, grip: 1,
        };
    } },
    // Colpetto sullo xilofono: una mano scende, l'altra resta alta.
    drum: { dur: 0.4, fn: (k, t, m, o) => {
        const hit = smoothstep(0.1, 0.42, k) * (1 - smoothstep(0.45, 0.9, k));
        const x = o.x ?? m * 0.12;
        const rest = m > 0 ? "handR" : "handL";
        return {
            // Il polso resta sopra la barra: la toccano le dita.
            [side(m)]: [x, lerp(0.8, (o.y ?? 0.58) + 0.035, hit), 0.39], [rest]: [-m * 0.2, 0.76, 0.35],
            chestPitch: 0.12 + 0.05 * hit, headPitch: 0.14 + 0.06 * hit, headRoll: m * 0.07, smile: 1, open: 0.2, gills: 0.5, grip: 1,
        };
    } },
};

/** Gesti che non si interrompono con un saluto o un tocco. */
export const BUSY_GESTURES = new Set(["eat", "kick", "punch", "drum"]);

// --- Balli -------------------------------------------------------------------------------
// fn(b) con b in battiti → valori di posa. Le mani restano sempre fuori dalla sagoma della testa.
const swing = (b) => Math.sin(b * Math.PI);
const pulse = (b) => Math.abs(Math.sin(b * Math.PI));
const step = (b, w) => ({ footL: [0.18, 0.035 + w * Math.max(0, swing(b)), 0.06], footR: [-0.18, 0.035 + w * Math.max(0, -swing(b)), 0.06] });
const HAPPY = { smile: 1, open: 0.3, tailWag: 1 };

export const DANCES = {
    // Ondeggia da un piede all'altro, una mano alla volta sale.
    sway: (b) => ({
        ...HAPPY, ...step(b, 0.07), gills: 0.55 + 0.35 * Math.sin(b * TAU),
        handL: [0.42, 0.7 + 0.42 * Math.max(0, swing(b)), 0.24], handR: [-0.42, 0.7 + 0.42 * Math.max(0, -swing(b)), 0.24], raise: 0.7,
        hipsRoll: 0.13 * swing(b), chestRoll: -0.08 * swing(b), headRoll: 0.1 * swing(b), headPitch: -0.03 + 0.06 * Math.sin(b * TAU),
        hipsY: -0.035 * pulse(b + 0.2),
    }),
    // Twist: bacino e petto girano in versi opposti, braccia piegate ai fianchi.
    twist: (b) => ({
        ...HAPPY, gills: 0.6, hipsYaw: 0.34 * swing(b), chestYaw: -0.55 * swing(b), headYaw: 0.18 * swing(b),
        hipsY: -0.07 - 0.03 * pulse(b), chestPitch: 0.08,
        handL: [0.3, 0.76, 0.26 + 0.1 * swing(b)], handR: [-0.3, 0.76, 0.26 - 0.1 * swing(b)], fist: 1, palm: 0,
    }),
    // Onda: braccia larghe che ondeggiano in opposizione, come un'onda che attraversa il corpo.
    wave: (b) => ({
        ...HAPPY, gills: 0.7, hipsRoll: 0.1 * swing(b), chestRoll: -0.14 * swing(b - 0.25), headRoll: -0.12 * swing(b - 0.5),
        handL: [0.48, 0.92 + 0.2 * swing(b - 0.6), 0.22], handR: [-0.48, 0.92 - 0.2 * swing(b), 0.22], raise: 0.6, hipsY: -0.02 * pulse(b),
    }),
    // Saltelli con i pugnetti che pompano.
    bounce: (b) => ({
        ...HAPPY, gills: 0.4 + 0.5 * pulse(b), open: 0.45, hop: 0.09 * pulse(b), squash: 0.95 + 0.08 * pulse(b), headPitch: 0.1 - 0.12 * pulse(b),
        handL: [0.27, 0.72 + 0.16 * pulse(b), 0.32], handR: [-0.27, 0.88 - 0.16 * pulse(b), 0.32], fist: 1, palm: 0,
    }),
    // Giravolta: un giro intero ogni quattro battiti, braccia aperte.
    spin: (b) => ({
        ...HAPPY, ...step(b, 0.05), gills: 0.9, handL: [0.52, 1.02, 0.16], handR: [-0.52, 1.02, 0.16], raise: 0.8, hipsRoll: 0.05 * swing(b), hipsY: -0.02 * pulse(b),
    }),
    // Valzer lento per i brani tranquilli: occhi chiusi, braccia tonde.
    waltz: (b) => ({
        ...step(b, 0.03), smile: 0.9, eyes: 0, happyEyes: 1, tailWag: 0.5, gills: 0.2 + 0.2 * swing(b),
        handL: [0.34, 0.82 + 0.08 * swing(b), 0.3], handR: [-0.34, 0.82 - 0.08 * swing(b), 0.3], raise: 0.55, palm: 0,
        hipsRoll: 0.09 * swing(b), chestRoll: 0.05 * swing(b), headRoll: 0.14 * swing(b - 0.2), hipsYaw: 0.12 * swing(b / 2),
    }),
};
/** Giro su sé stesso (radianti) dei balli che ruotano. */
export const danceTurn = (name, b) => (name === "spin" ? TAU * smoothstep(0.1, 0.9, (b / 4) % 1) : 0);
