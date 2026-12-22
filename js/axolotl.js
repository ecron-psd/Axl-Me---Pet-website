// Axl, l'axolotl: personaggio procedurale costruito secondo AXOLOTL_CHARACTER.md.
// Testone a superellissoide, corpo a pera, branchie a piuma, coda a S con pinna,
// braccia e gambe a tubo morbido mosse con IK a due ossa. Nessuna texture: solo
// colori per vertice, pelle opaca con bordo luminoso (Fresnel).
//
// Il controller (main.js) imposta: yaw, speed, pose ("stand" | "sit" | "sleep"),
// mood (chiave d'umore), look (punto da guardare), dance, tuck; e lancia i gesti con play().
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { AXOLOTL as A, MORPHS } from "./character.js";
import { smoothstep, clamp } from "./noise.js";

const { damp, lerp } = THREE.MathUtils;
const TAU = Math.PI * 2;
const HIPS_Y = A.pivots.hips;
const CHEST_Y = A.pivots.chest;
const NECK_Y = A.pivots.neck;
const HC = A.head.center;
const HA = A.head.size[0] / 2;
const HB = A.head.size[1] / 2;
const HD = A.head.size[2] / 2;
const HE = A.head.exponent;

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _c = new THREE.Color();
const _c2 = new THREE.Color();
const Y_UP = new THREE.Vector3(0, 1, 0);

// --- Superficie della testa (coordinate locali della testa) --------------------
/** Profondità della superellissoide nel punto (x, y), lato frontale. */
function superZ(x, y) {
    const r = 1 - Math.abs(x / HA) ** HE - Math.abs(y / HB) ** HE;
    return r > 0 ? HD * r ** (1 / HE) : 0;
}
/** Muso pieno e largo, appena sporgente (mai a punta). */
const muzzle = (x, y) => 0.034 * Math.exp(-((x / 0.3) ** 2 + ((y + 0.07) / 0.15) ** 2));
/** Superficie frontale reale della testa, muso compreso. */
function faceZ(x, y) {
    const z = superZ(x, y);
    return z + muzzle(x, y) * smoothstep(0, 0.15, z);
}
function faceNormal(x, y, out) {
    const e = 0.004;
    return out.set((faceZ(x - e, y) - faceZ(x + e, y)) / (2 * e), (faceZ(x, y - e) - faceZ(x, y + e)) / (2 * e), 1).normalize();
}

// --- Tubo dinamico con trasporto parallelo dei riferimenti (niente torsioni) ----------
class Tube {
    constructor(rings, radial, material) {
        this.rings = rings;
        this.radial = radial;
        const cols = radial + 1;
        const count = rings * cols;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
        const idx = [];
        for (let i = 0; i < rings - 1; i++) {
            for (let j = 0; j < radial; j++) {
                const a = i * cols + j;
                const b = a + cols;
                idx.push(a, b, a + 1, b, b + 1, a + 1);
            }
        }
        g.setIndex(idx);
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.7, 0), 2);
        this.mesh = new THREE.Mesh(g, material);
        this.mesh.frustumCulled = false;
        this.centers = Array.from({ length: rings }, () => new THREE.Vector3());
        this.radii = new Float32Array(rings);
        this.T = Array.from({ length: rings }, () => new THREE.Vector3());
        this.N = new THREE.Vector3();
        this.B = new THREE.Vector3();
    }

    /** Colore per anello: fn(t) → THREE.Color. */
    paint(fn) {
        const col = this.mesh.geometry.attributes.color;
        const cols = this.radial + 1;
        for (let i = 0; i < this.rings; i++) {
            const c = fn(i / (this.rings - 1));
            for (let j = 0; j < cols; j++) col.setXYZ(i * cols + j, c.r, c.g, c.b);
        }
        col.needsUpdate = true;
    }

    update(upRef = Y_UP) {
        const { rings, radial, centers: C, radii: R, T, N, B } = this;
        const pos = this.mesh.geometry.attributes.position.array;
        const nor = this.mesh.geometry.attributes.normal.array;
        for (let i = 0; i < rings; i++) {
            T[i].subVectors(C[Math.min(rings - 1, i + 1)], C[Math.max(0, i - 1)]).normalize();
        }
        N.copy(upRef).addScaledVector(T[0], -upRef.dot(T[0]));
        if (N.lengthSq() < 1e-6) N.set(1, 0, 0).addScaledVector(T[0], -T[0].x);
        N.normalize();
        const cols = radial + 1;
        let k = 0;
        for (let i = 0; i < rings; i++) {
            const t = T[i];
            if (i > 0) N.addScaledVector(t, -N.dot(t)).normalize();
            B.crossVectors(t, N);
            const i0 = Math.max(0, i - 1);
            const i1 = Math.min(rings - 1, i + 1);
            const slope = (R[i1] - R[i0]) / (C[i1].distanceTo(C[i0]) || 1);
            const c = C[i];
            const r = R[i];
            for (let j = 0; j < cols; j++) {
                const a = (j / radial) * TAU;
                const ca = Math.cos(a);
                const sa = Math.sin(a);
                const dx = N.x * ca + B.x * sa;
                const dy = N.y * ca + B.y * sa;
                const dz = N.z * ca + B.z * sa;
                pos[k] = c.x + dx * r;
                pos[k + 1] = c.y + dy * r;
                pos[k + 2] = c.z + dz * r;
                let nx = dx - t.x * slope;
                let ny = dy - t.y * slope;
                let nz = dz - t.z * slope;
                const l = Math.hypot(nx, ny, nz) || 1;
                nor[k] = nx / l;
                nor[k + 1] = ny / l;
                nor[k + 2] = nz / l;
                k += 3;
            }
        }
        this.mesh.geometry.attributes.position.needsUpdate = true;
        this.mesh.geometry.attributes.normal.needsUpdate = true;
    }
}

/** Tubo statico lungo una curva (per steli e simili). */
function staticTube(curve, rings, radial, radiusFn, mat) {
    const tube = new Tube(rings, radial, mat);
    for (let i = 0; i < rings; i++) {
        const t = i / (rings - 1);
        curve.getPointAt(t, tube.centers[i]);
        tube.radii[i] = radiusFn(t);
    }
    tube.update(new THREE.Vector3(0, 0, 1));
    const g = tube.mesh.geometry;
    g.deleteAttribute("color");
    return g;
}

// --- IK a due ossa ------------------------------------------------------------
/** Da root verso target con ossa l1 e l2; il gomito si piega verso pole. */
function solveIK(root, target, l1, l2, pole, elbow, end) {
    const dir = _v3.subVectors(target, root);
    let d = dir.length();
    dir.divideScalar(d || 1);
    d = clamp(d, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const sinA = Math.sqrt(1 - cosA * cosA);
    const n = _v2.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    elbow.copy(root).addScaledVector(dir, cosA * l1).addScaledVector(n, sinA * l1);
    end.copy(root).addScaledVector(dir, d);
}

// --- Rim light (Fresnel) aggiunto ai materiali fisici -------------------------------
function withRim(mat, power = 3, intensity = 0.35) {
    mat.userData.rimColor = { value: new THREE.Color("#B9A8FF") };
    mat.userData.rimIntensity = { value: intensity };
    mat.onBeforeCompile = (sh) => {
        sh.uniforms.uRimColor = mat.userData.rimColor;
        sh.uniforms.uRimIntensity = mat.userData.rimIntensity;
        sh.fragmentShader = "uniform vec3 uRimColor;\nuniform float uRimIntensity;\n" + sh.fragmentShader.replace(
            "#include <opaque_fragment>",
            /* glsl */ `{
                float fres = 1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
                outgoingLight += uRimColor * pow(fres, ${power.toFixed(1)}) * uRimIntensity;
            }
            #include <opaque_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => `axo-rim-${power}`;
    return mat;
}

// --- Geometrie di base ------------------------------------------------------------
/** Mano (e piede): palmo tondo con 4 dita corte. +Z = verso delle dita, +Y = dorso. */
function handGeometry() {
    const palm = new THREE.SphereGeometry(1, 14, 10);
    palm.scale(0.062, 0.034, 0.058);
    const parts = [palm];
    for (let d = 0; d < 4; d++) {
        const a = -0.62 + (1.24 * d) / 3;
        const len = d === 1 || d === 2 ? 0.05 : 0.038;
        const f = new THREE.CapsuleGeometry(0.021, len, 3, 8);
        f.rotateX(Math.PI / 2);
        f.translate(0, 0, len / 2);
        f.rotateY(a);
        f.translate(Math.sin(a) * 0.04, -0.004, Math.cos(a) * 0.04);
        parts.push(f);
    }
    const g = mergeGeometries(parts);
    const pos = g.attributes.position;
    const tint = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) tint[i] = smoothstep(0.03, 0.08, Math.hypot(pos.getX(i), pos.getZ(i)));
    g.setAttribute("tint", new THREE.BufferAttribute(tint, 1));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
    return g;
}

/** Branchia: stelo conico e 12 filamenti (6 per lato), uniti in una sola geometria.
 *  Locale: +X lungo lo stelo, piano della piuma = XY, +Z in avanti. */
function gillGeometry(L, side, nFil) {
    const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(L * 0.5, side * L * 0.1, 0),
        new THREE.Vector3(L, side * L * 0.05, -0.01),
    );
    const stem = staticTube(curve, 12, 8, (t) => lerp(0.045, 0.015, t) * (t > 0.96 ? Math.sqrt(Math.max(0, (1 - t) / 0.04)) * 0.6 + 0.4 : 1), null);
    const stemTint = new Float32Array(stem.attributes.position.count).map((_, i) => smoothstep(0.35, 1, Math.floor(i / 9) / 11) * 0.7);
    stem.setAttribute("tint", new THREE.BufferAttribute(stemTint, 1));
    const parts = [stem];
    const per = nFil / 2;
    const P = new THREE.Vector3();
    const T = new THREE.Vector3();
    for (let k = 0; k < per; k++) {
        const t = 0.26 + (0.68 * k) / (per - 1);
        curve.getPointAt(t, P);
        curve.getTangentAt(t, T);
        for (const s of [1, -1]) {
            const len = lerp(0.06, 0.12, Math.sin(Math.PI * ((k + 0.5) / per))) * (t > 0.85 ? 0.85 : 1);
            const dir = new THREE.Vector3(0, s, 0).multiplyScalar(Math.sin(0.82)).addScaledVector(T, Math.cos(0.82));
            dir.z += (s > 0 ? 0.18 : 0.3) * (k % 2 ? 1 : -0.6);
            dir.normalize();
            const r = 0.024;
            const f = new THREE.CapsuleGeometry(r, len, 3, 6);
            f.deleteAttribute("uv");
            f.translate(0, len / 2 + r * 0.5, 0);
            f.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y_UP, dir));
            f.translate(P.x, P.y, P.z);
            const tint = new Float32Array(f.attributes.position.count);
            const fp = f.attributes.position;
            for (let i = 0; i < fp.count; i++) {
                const along = _v.set(fp.getX(i), fp.getY(i), fp.getZ(i)).sub(P).dot(dir) / (len + r);
                tint[i] = 0.55 + 0.45 * smoothstep(0, 1, along);
            }
            f.setAttribute("tint", new THREE.BufferAttribute(tint, 1));
            parts.push(f);
        }
    }
    const g = mergeGeometries(parts);
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    return g;
}

/** Texture morbida per il rossore delle guance (alone senza bordo). */
function blushTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.45, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

// --- Parametri di posa ------------------------------------------------------------
const NUM_KEYS = [
    "hipsY", "hipsPitch", "hipsRoll", "hipsYaw", "chestPitch", "chestRoll", "chestYaw", "chestLift",
    "headPitch", "headYaw", "headRoll", "tailCurl", "tailWag", "gills", "tremble", "open", "smile",
    "eyes", "happyEyes", "sleepEyes", "eyeScale", "blush", "squash", "follow", "hop",
];
const VEC_KEYS = ["handL", "handR", "footL", "footR"];

function params(over = {}) {
    const p = {
        hipsY: 0, hipsPitch: 0, hipsRoll: 0, hipsYaw: 0, chestPitch: 0, chestRoll: 0, chestYaw: 0, chestLift: 0,
        headPitch: 0, headYaw: 0, headRoll: 0, tailCurl: 0, tailWag: 0, gills: 0, tremble: 0, open: 0, smile: 0.6,
        eyes: 1, happyEyes: 0, sleepEyes: 0, eyeScale: 1, blush: 0, squash: 1, follow: 1, hop: 0,
        handL: [0.34, 0.56, 0.12], handR: [-0.34, 0.56, 0.12], footL: [0.17, 0.035, 0.06], footR: [-0.17, 0.035, 0.06],
    };
    for (const [k, v] of Object.entries(over)) p[k] = Array.isArray(v) ? [...v] : v;
    return p;
}

function copyParams(out, src) {
    for (const k of NUM_KEYS) out[k] = src[k];
    for (const k of VEC_KEYS) {
        out[k][0] = src[k][0];
        out[k][1] = src[k][1];
        out[k][2] = src[k][2];
    }
    return out;
}

/** Mescola in out i valori (anche parziali) di src con peso w. */
function mixParams(out, src, w) {
    if (w <= 0) return out;
    for (const k in src) {
        const v = src[k];
        if (typeof v === "number") out[k] += (v - out[k]) * w;
        else if (Array.isArray(v)) for (let i = 0; i < 3; i++) out[k][i] += (v[i] - out[k][i]) * w;
    }
    return out;
}

// Velocità con cui ogni parte insegue la posa: il corpo parte, le estremità seguono.
const LAMBDA = {
    hipsY: 9, hipsPitch: 7, hipsRoll: 6, hipsYaw: 6, chestPitch: 7, chestRoll: 7, chestYaw: 7, chestLift: 8,
    headPitch: 6, headYaw: 6, headRoll: 6, tailCurl: 2.5, tailWag: 3, gills: 4, tremble: 6, open: 12, smile: 8,
    eyes: 14, happyEyes: 12, sleepEyes: 6, eyeScale: 8, blush: 4, squash: 8, follow: 8, hop: 14,
    handL: 11, handR: 9, footL: 12, footR: 12,
};

// Pose di base.
const POSES = {
    // Riposo: peso su un lato, testa inclinata di 4°.
    stand: params({ hipsRoll: 0.03, chestRoll: -0.015, headRoll: 0.07 }),
    // Seduto a terra con le gambe in avanti (giù di morale, annoiato, rimpinzato).
    sit: params({
        hipsY: -0.17, hipsPitch: -0.06, chestPitch: 0.14, headPitch: 0.06, headRoll: 0.06,
        handL: [0.3, 0.3, 0.24], handR: [-0.3, 0.3, 0.24], footL: [0.2, 0.06, 0.3], footR: [-0.2, 0.06, 0.3], tailCurl: 0.35,
    }),
    // Sonno: raggomitolato, mani sotto il mento, coda attorno.
    sleep: params({
        hipsY: -0.18, hipsPitch: 0.18, chestPitch: 0.24, headPitch: 0.22, headRoll: 0.16,
        handL: [0.11, 0.9, 0.36], handR: [-0.11, 0.9, 0.36], footL: [0.2, 0.06, 0.28], footR: [-0.2, 0.06, 0.28],
        tailCurl: 1, eyes: 0, sleepEyes: 1, smile: 0.35, gills: -0.45,
    }),
};

// Faccia, branchie e mani per ogni umore (vedi game.js per le chiavi).
const MOODS = {
    calm: { smile: 0.6 },
    happy: { smile: 0.85, gills: 0.2 },
    ecstatic: { smile: 1, open: 0.3, gills: 0.6 },
    joy: { smile: 1, open: 0.5, gills: 0.8 },
    playful: { smile: 1, open: 0.3, gills: 0.5 },
    morning: { smile: 1, open: 0.35, gills: 0.6 },
    full: { smile: 0.9, eyes: 0.72, gills: 0.1, handL: [0.12, 0.5, 0.3], handR: [-0.12, 0.5, 0.3] },
    curious: { smile: 0.5, eyeScale: 1.08, tremble: 0.7, gills: 0.3 },
    dancing: { smile: 1, open: 0.35, gills: 0.6, happyEyes: 0 },
    embarrassed: { smile: 0.3, blush: 1, gills: -0.4 },
    disgusted: { smile: -0.9, gills: -0.3, eyes: 0.75 },
    hungry: { smile: -0.1, open: 0.18, gills: -0.2, handL: [0.13, 0.52, 0.3], handR: [-0.13, 0.5, 0.3] },
    sad: { smile: -0.85, gills: -0.85, eyes: 0.8, handL: [0.1, 0.4, 0.33], handR: [-0.1, 0.4, 0.33] },
    bored: { smile: -0.15, eyes: 0.55, gills: -0.35 },
    sleepy: { smile: 0.2, eyes: 0.45, gills: -0.4 },
    angry: { smile: -1, gills: -0.7, blush: 0.9, eyes: 0.85, handL: [0.31, 0.6, -0.02], handR: [-0.31, 0.6, -0.02], squash: 0.97 },
    bloated: { smile: -0.55, eyes: 0.8, gills: -0.45, handL: [0.12, 0.5, 0.31], handR: [-0.12, 0.49, 0.31] },
    asleep: {},
};

const bell = (k, a = 0.15, b = 0.2) => smoothstep(0, a, k) * (1 - smoothstep(1 - b, 1, k));
const side = (m) => (m > 0 ? "handL" : "handR");

/** Gesti: fn(k 0..1, secondi, m = lato ±1, opzioni) → valori di posa (parziali). */
const GESTURES = {
    // Saluto: una mano in alto che oscilla 3 volte, il corpo si inclina verso la mano.
    wave: { dur: 1.6, fn: (k, t, m) => ({
        [side(m)]: [m * (0.58 + Math.sin(k * TAU * 3) * 0.07), 1.14, 0.2],
        chestRoll: -m * 0.14, hipsRoll: -m * 0.04, headRoll: -m * 0.08, smile: 1, open: 0.3, gills: 0.7,
    }) },
    // Mani sulle guance: spalle su, testa giù, guance rosa, occhi chiusi ad arco.
    cheeks: { dur: 2.0, fn: () => ({
        handL: [0.38, 1.08, 0.26], handR: [-0.38, 1.08, 0.26], chestLift: 0.03, headPitch: 0.1,
        blush: 1, happyEyes: 1, eyes: 0, smile: 0.9, gills: 0.35,
    }) },
    // Gioia: piccolo salto, braccia aperte, una gamba sollevata.
    joy: { dur: 1.4, fn: (k, t, m) => {
        const jump = Math.sin(Math.PI * clamp((k - 0.18) / 0.5, 0, 1));
        return {
            handL: [0.66, 0.98, 0.1], handR: [-0.66, 0.98, 0.1], hop: 0.17 * jump,
            [m > 0 ? "footL" : "footR"]: [m * 0.2, 0.035 + 0.12 * smoothstep(0.1, 0.4, k), 0.1],
            open: 0.7, smile: 1, gills: 1, hipsPitch: -0.05,
        };
    } },
    // Timidezza: busto ruotato, sguardo di lato, mani giunte davanti.
    shy: { dur: 2.2, noLook: true, fn: (k, t, m) => ({
        handL: [0.07, 0.74, 0.34], handR: [-0.07, 0.74, 0.34], chestYaw: m * 0.26, headYaw: m * 0.36,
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
            handL: [0.3, 1.45, -0.02], handR: [-0.3, 1.45, -0.02], open: o, eyes: 0.12, headPitch: -0.2,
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
            handL: [0.5, 0.8, -0.02], handR: [-0.5, 0.8, -0.02], hipsPitch: -0.08 * fwd, smile: 1, open: 0.45 * fwd,
            gills: 0.6, hipsRoll: m * 0.06,
        };
    } },
    // Mangiare: si china, raccoglie il boccone con le mani, lo porta alla bocca e mastica.
    eat: { dur: 2.6, noLook: true, fn: (k, t, m, o) => {
        const reach = smoothstep(0, 0.24, k) * (1 - smoothstep(0.32, 0.46, k));
        const lift = smoothstep(0.32, 0.46, k);
        const chew = k > 0.46 ? Math.max(0, Math.sin(((k - 0.46) / 0.54) * Math.PI * 3)) : 0;
        const it = o.itemRoot || _v.set(0, 0.06, 0.5);
        const p = {
            hipsY: -0.12 * reach, hipsPitch: 0.42 * reach, chestPitch: 0.42 * reach, headPitch: 0.26 * reach + 0.04,
            open: 0.35 * reach + 0.5 * chew, smile: 0.7, gills: 0.2 + 0.4 * lift, follow: lift,
            handL: [lerp(it.x + 0.08, 0.075, lift), lerp(it.y + 0.03, 1.06, lift), lerp(it.z, 0.42, lift)],
            handR: [lerp(it.x - 0.08, -0.075, lift), lerp(it.y + 0.03, 1.04, lift), lerp(it.z, 0.42, lift)],
            eyes: 1 - 0.6 * chew,
        };
        return p;
    } },
};

// =====================================================================================
export class Axolotl {
    constructor({ morph = "leucistico", quality = "high" } = {}) {
        this.quality = quality;
        this.low = quality === "low";
        this.root = new THREE.Group();
        this.root.name = "axolotl";
        this.root.scale.setScalar(A.scale);

        this.hips = new THREE.Group();
        this.hips.position.y = HIPS_Y;
        this.chest = new THREE.Group();
        this.chest.position.y = CHEST_Y - HIPS_Y;
        this.neck = new THREE.Group();
        this.neck.position.y = NECK_Y - CHEST_Y;
        this.head = new THREE.Group();
        this.head.position.y = HC[1] - NECK_Y;
        this.root.add(this.hips);
        this.hips.add(this.chest);
        this.chest.add(this.neck);
        this.neck.add(this.head);
        this.chestRest = new THREE.Matrix4().makeTranslation(0, CHEST_Y, 0);
        this.chestRestInv = this.chestRest.clone().invert();

        // Stato impostato dal controller.
        this.yaw = 0;
        this.speed = 0; // unità della stanza al secondo
        this.pose = "stand";
        this.moodKey = "calm";
        this.look = null;
        this.dance = 0;
        this.beat = 0;
        this.tuck = 0;
        this.hold = null; // oggetto tenuto in mano (cibo)

        this.gesture = null;
        this.poseW = { stand: 1, sit: 0, sleep: 0 };
        this.danceW = 0;
        this.walkW = 0;
        this.stepPhase = 0;
        this.blinkT = 3;
        this.blink = 0;
        this.restSide = 1;
        this.restTimer = 6;
        this.eyeYaw = 0;
        this.eyePitch = 0;
        this.lookYaw = 0;
        this.lookPitch = 0;
        this.cur = params();
        this.tgt = params();
        this.fin = params();
        this.mouthKey = "";

        this.buildMaterials();
        this.buildBody();
        this.buildHead();
        this.buildGills();
        this.buildLimbs();
        this.buildTail();
        this.setMorph(morph);
        this.update(0, 0, 1);
    }

    // --- Costruzione -------------------------------------------------------------
    buildMaterials() {
        this.skin = withRim(new THREE.MeshPhysicalMaterial({
            vertexColors: true, roughness: 0.55, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.45,
            sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color("#fff0f4"),
        }));
        this.gillMat = withRim(new THREE.MeshPhysicalMaterial({
            vertexColors: true, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.45, emissiveIntensity: 0.1,
        }), 2.5, 0.45);
        this.finMat = withRim(new THREE.MeshPhysicalMaterial({
            vertexColors: true, roughness: 0.5, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false,
            emissiveIntensity: 0,
        }), 2, 0.4);
        this.eyeMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 });
        this.shineMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
        this.lineMat = new THREE.MeshBasicMaterial({ color: "#B5566A" });
        const flat = (offset) => new THREE.MeshBasicMaterial({
            side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset,
        });
        this.insideMat = flat(-2);
        this.tongueMat = flat(-4);
        this.blushMat = new THREE.MeshBasicMaterial({ map: blushTexture(), transparent: true, depthWrite: false, opacity: 0 });
    }

    mesh(geo, mat, part, parent, shadow = true) {
        const m = new THREE.Mesh(geo, mat);
        m.userData.part = part;
        m.castShadow = shadow;
        parent.add(m);
        return m;
    }

    buildBody() {
        // Pera morbida: spalle 0.42, pancia 0.58 a y 0.46, profondità 0.50. Niente muscoli né ombelico.
        const b = A.body;
        const prof = [
            [0, b.yMin], [0.12, b.yMin + 0.012], [0.21, b.yMin + 0.05], [0.265, 0.33], [b.bellyW / 2, b.bellyY],
            [0.282, 0.58], [0.25, 0.72], [0.222, 0.86], [b.shoulderW / 2, 0.96], [0.17, 1.04], [0.0, 1.09],
        ].map(([r, y]) => new THREE.Vector2(r, y));
        const curve = new THREE.SplineCurve(prof);
        const pts = curve.getPoints(this.low ? 18 : 26);
        pts[0].x = 0;
        pts[pts.length - 1].x = 0;
        let g = new THREE.LatheGeometry(pts, this.low ? 22 : 32, Math.PI);
        g.deleteAttribute("uv");
        g.deleteAttribute("normal");
        g = mergeVertices(g);
        const pos = g.attributes.position;
        const depth = b.depth / b.bellyW;
        const wBelly = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i++) {
            const y = pos.getY(i);
            const z = pos.getZ(i) * depth;
            pos.setZ(i, z);
            pos.setY(i, y - HIPS_Y);
            wBelly[i] = smoothstep(0.02, 0.2, z) * smoothstep(0.22, 0.36, y) * (1 - smoothstep(0.7, 0.92, y));
        }
        g.computeVertexNormals();
        g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
        this.bodyRest = Float32Array.from(pos.array);
        this.bodyBelly = wBelly;
        this.bodyBend = Float32Array.from({ length: pos.count }, (_, i) => smoothstep(0.42, 0.9, this.bodyRest[i * 3 + 1] + HIPS_Y));
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.35, 0), 0.75);
        this.body = this.mesh(g, this.skin, "body", this.hips);
        this.body.receiveShadow = true;
        this.body.frustumCulled = false;
    }

    buildHead() {
        // Superellissoide 1.00 × 0.68 × 0.74, esponente 2.4: un fagiolo schiacciato.
        const seg = this.low ? [36, 24] : [52, 36];
        let g = new THREE.SphereGeometry(1, seg[0], seg[1], -Math.PI / 2);
        g.deleteAttribute("uv");
        g.deleteAttribute("normal");
        g = mergeVertices(g);
        const pos = g.attributes.position;
        const n = pos.count;
        this.headW = { belly: new Float32Array(n), blush: new Float32Array(n), ext: new Float32Array(n) };
        for (let i = 0; i < n; i++) {
            const dx = pos.getX(i);
            const dy = pos.getY(i);
            const dz = pos.getZ(i);
            const t = (Math.abs(dx / HA) ** HE + Math.abs(dy / HB) ** HE + Math.abs(dz / HD) ** HE) ** (-1 / HE);
            const x = dx * t;
            const y = dy * t;
            let z = dz * t;
            z += muzzle(x, y) * smoothstep(0, 0.15, z);
            pos.setXYZ(i, x, y, z);
            this.headW.belly[i] = smoothstep(-0.06, -0.24, y) * smoothstep(-0.05, 0.2, z) * 0.85;
            this.headW.blush[i] = Math.exp(-(((Math.abs(x) - 0.335) ** 2) + (y + 0.085) ** 2) / 0.0075) * smoothstep(0.05, 0.2, z) * 0.75;
            this.headW.ext[i] = Math.exp(-(((Math.abs(x) - 0.47) ** 2) + (y - 0.02) ** 2 + (z + 0.04) ** 2) / 0.012) * 0.7;
        }
        g.computeVertexNormals();
        g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
        this.headMesh = this.mesh(g, this.skin, "head", this.head);
        this.headMesh.receiveShadow = true;

        // Occhi: affondati, quasi tutto iride, più chiari in basso, due riflessi uguali.
        const R = A.eye.radius;
        const eg = new THREE.SphereGeometry(R, 24, 16);
        const ep = eg.attributes.position;
        eg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(ep.count * 3), 3));
        this.eyeGeo = eg;
        const bigShine = new THREE.SphereGeometry(R * 0.27, 12, 8);
        const smallShine = new THREE.SphereGeometry(R * 0.12, 8, 6);
        const arcGeo = new THREE.TorusGeometry(R * 0.78, 0.012, 6, 18, Math.PI);
        this.eyes = [];
        for (const s of [1, -1]) {
            const [ex, ey, ez] = A.eye.position;
            const lid = new THREE.Group();
            lid.position.set(s * ex, ey - HC[1], ez);
            const ball = this.mesh(eg, this.eyeMat, "head", lid);
            const shine1 = this.mesh(bigShine, this.shineMat, "head", lid, false);
            shine1.position.set(-0.32, 0.5, 0.8).normalize().multiplyScalar(R * 0.97);
            const shine2 = this.mesh(smallShine, this.shineMat, "head", lid, false);
            shine2.position.set(0.42, -0.42, 0.8).normalize().multiplyScalar(R * 0.99);
            // Occhi chiusi: arco (∩ felice, ∪ nel sonno).
            const arc = this.mesh(arcGeo, this.lineMat, "head", this.head, false);
            arc.position.set(s * ex, ey - HC[1] - 0.012, ez + R * 0.72);
            arc.visible = false;
            this.head.add(lid);
            this.eyes.push({ lid, ball, arc, side: s, shines: [shine1, shine2] });
        }

        // Narici: due puntini minuscoli.
        const ng = new THREE.SphereGeometry(0.011, 8, 6);
        for (const s of [1, -1]) {
            const x = s * 0.06;
            const y = -0.02;
            const nn = this.mesh(ng, this.lineMat, "head", this.head, false);
            nn.position.set(x, y, faceZ(x, y) - 0.002);
            nn.scale.set(1, 0.7, 0.6);
        }

        // Rossore delle guance (si accende con l'emozione).
        const bg = new THREE.PlaneGeometry(0.2, 0.13);
        this.blushes = [];
        for (const s of [1, -1]) {
            const x = s * 0.33;
            const y = -0.085;
            const bl = this.mesh(bg, this.blushMat, "head", this.head, false);
            bl.position.set(x, y, faceZ(x, y) + 0.01);
            bl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), faceNormal(x, y, _v));
            bl.renderOrder = 2;
            this.blushes.push(bl);
        }

        // Bocca: linea a onda proiettata sul muso; aperta diventa un fagiolo scuro con la lingua.
        const strip = (cols, mat) => {
            const sg = new THREE.BufferGeometry();
            sg.setAttribute("position", new THREE.BufferAttribute(new Float32Array((cols + 1) * 2 * 3), 3));
            const idx = [];
            for (let i = 0; i < cols; i++) {
                const a = i * 2;
                idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
            }
            sg.setIndex(idx);
            sg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.1, 0.35), 0.4);
            const sm = this.mesh(sg, mat, "head", this.head, false);
            sm.userData.cols = cols;
            sm.frustumCulled = false;
            return sm;
        };
        this.mouthFill = strip(24, this.insideMat);
        this.tongue = strip(14, this.tongueMat);
        this.lipTop = new Tube(20, 6, this.lineMat);
        this.lipBottom = new Tube(20, 6, this.lineMat);
        for (const t of [this.lipTop, this.lipBottom]) {
            t.mesh.geometry.deleteAttribute("color");
            t.mesh.userData.part = "head";
            this.head.add(t.mesh);
        }
    }

    buildGills() {
        // Tre per lato, dietro le guance, inclinate all'indietro di 15°.
        const G = A.gills;
        const tb = THREE.MathUtils.degToRad(G.tiltBack);
        const baseY = [0.1, 0.025, -0.055];
        this.gills = [];
        for (const s of [1, -1]) {
            for (let r = 0; r < 3; r++) {
                const L = G.lengths[r];
                const th = THREE.MathUtils.degToRad(G.angles[r]);
                const pivot = new THREE.Group();
                pivot.position.set(s * (G.x - 0.035), baseY[r], -0.05 - r * 0.012);
                const X = new THREE.Vector3(s * Math.cos(th), Math.sin(th), 0).multiplyScalar(Math.cos(tb));
                X.z = -Math.sin(tb);
                X.normalize();
                const Z = new THREE.Vector3(0, 0, 1).addScaledVector(X, -X.z).normalize();
                const Yv = new THREE.Vector3().crossVectors(Z, X);
                pivot.quaternion.setFromRotationMatrix(_m.makeBasis(X, Yv, Z));
                const m = this.mesh(gillGeometry(L, s, G.filaments), this.gillMat, "head", pivot);
                pivot.userData = { s, r, rest: pivot.quaternion.clone(), phase: r * 1.1 + (s > 0 ? 0 : 0.6) };
                this.head.add(pivot);
                this.gills.push(pivot);
                m.userData.gill = true;
            }
        }
    }

    buildLimbs() {
        const hand = handGeometry();
        this.handGeo = hand;
        const foot = hand.clone();
        foot.scale(1.3, 1.15, 1.3);
        this.footGeo = foot;
        this.limbs = [];
        for (const s of [1, -1]) {
            // Braccio: spalla (±0.20, 0.86, 0.04), 0.42 fino al polso + 0.12 di mano.
            const arm = new Tube(16, this.low ? 8 : 10, this.skin);
            arm.mesh.userData.part = "limb";
            arm.mesh.castShadow = true;
            this.root.add(arm.mesh);
            const handMesh = this.mesh(hand, this.skin, "limb", this.root);
            this.limbs.push({
                kind: "arm", s, tube: arm, end: handMesh,
                anchor: new THREE.Vector3(s * A.arm.shoulder[0], A.arm.shoulder[1] - CHEST_Y, A.arm.shoulder[2]),
                inner: new THREE.Vector3(s * 0.08, A.arm.shoulder[1] - CHEST_Y + 0.02, 0.0),
                l1: A.arm.length / 2, l2: A.arm.length / 2 + 0.05,
                r: A.arm.radius, key: s > 0 ? "handL" : "handR",
                pole: new THREE.Vector3(s * 0.75, -0.55, -0.35).normalize(),
                elbow: new THREE.Vector3(), tip: new THREE.Vector3(), sp: new THREE.Vector3(), spIn: new THREE.Vector3(),
            });
            // Gamba: corta e tozza, anca (±0.15, 0.24, 0.02).
            const leg = new Tube(12, this.low ? 8 : 10, this.skin);
            leg.mesh.userData.part = "limb";
            leg.mesh.castShadow = true;
            this.root.add(leg.mesh);
            const footMesh = this.mesh(foot, this.skin, "limb", this.root);
            this.limbs.push({
                kind: "leg", s, tube: leg, end: footMesh,
                anchor: new THREE.Vector3(s * A.leg.hip[0], A.leg.hip[1] - HIPS_Y, A.leg.hip[2]),
                inner: new THREE.Vector3(s * 0.08, A.leg.hip[1] - HIPS_Y + 0.08, 0.0),
                l1: A.leg.length / 2, l2: A.leg.length / 2,
                r: A.leg.radius, key: s > 0 ? "footL" : "footR",
                pole: new THREE.Vector3(s * 0.3, 0.1, 1).normalize(),
                elbow: new THREE.Vector3(), tip: new THREE.Vector3(), sp: new THREE.Vector3(), spIn: new THREE.Vector3(),
            });
        }
        this.limbCurve = new THREE.CatmullRomCurve3([0, 1, 2, 3].map(() => new THREE.Vector3()), false, "centripetal");
    }

    buildTail() {
        // Coda: 6 ossa lungo una curva a S, raggio da 0.17 a 0.02; pinna a nastro sulla stessa curva.
        this.tailN = this.low ? 34 : 46;
        this.tail = new Tube(this.tailN, this.low ? 10 : 14, this.skin);
        this.tail.mesh.userData.part = "tail";
        this.tail.mesh.castShadow = true;
        this.root.add(this.tail.mesh);
        this.tailBones = Array.from({ length: A.tail.bones + 1 }, () => new THREE.Vector3());
        this.tailCurve = new THREE.CatmullRomCurve3(this.tailBones, false, "centripetal");
        this.tailUp = new THREE.Vector3();

        // Pinna: nastro unico da metà schiena alla punta (sopra) e sotto la seconda metà della coda.
        const backN = 8;
        this.finBackN = backN;
        const n = backN + this.tailN;
        this.finN = n;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 4 * 4), 4));
        const idx = [];
        for (let i = 0; i < n - 1; i++) {
            for (const off of [0, 2]) {
                const a = i * 4 + off;
                const b = (i + 1) * 4 + off;
                idx.push(a, b, a + 1, b, b + 1, a + 1);
            }
        }
        g.setIndex(idx);
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, -0.5), 1.4);
        this.finMesh = this.mesh(g, this.finMat, "tail", this.root, false);
        this.finMesh.frustumCulled = false;
        this.finMesh.renderOrder = 1;
    }

    // --- Colori ---------------------------------------------------------------------
    setMorph(key) {
        const m = MORPHS[key] || MORPHS.leucistico;
        this.morphKey = MORPHS[key] ? key : "leucistico";
        const P = {};
        for (const [k, v] of Object.entries(m)) if (typeof v === "string" && v.startsWith("#")) P[k] = new THREE.Color(v);
        this.palette = P;
        const write = (attr, i, c) => attr.setXYZ(i, c.r, c.g, c.b);

        const hc = this.headMesh.geometry.attributes.color;
        for (let i = 0; i < hc.count; i++) {
            _c.copy(P.skin).lerp(P.belly, this.headW.belly[i]).lerp(P.blush, Math.max(this.headW.blush[i], this.headW.ext[i]));
            write(hc, i, _c);
        }
        hc.needsUpdate = true;
        const bc = this.body.geometry.attributes.color;
        for (let i = 0; i < bc.count; i++) write(bc, i, _c.copy(P.skin).lerp(P.belly, this.bodyBelly[i]));
        bc.needsUpdate = true;

        for (const geo of [this.handGeo, this.footGeo]) {
            const col = geo.attributes.color;
            const tint = geo.attributes.tint;
            for (let i = 0; i < col.count; i++) write(col, i, _c.copy(P.skin).lerp(P.blush, 0.35 + 0.4 * tint.getX(i)));
            col.needsUpdate = true;
        }
        for (const l of this.limbs) l.tube.paint((t) => _c.copy(P.skin).lerp(P.blush, smoothstep(0.55, 1, t) * 0.35));
        this.tail.paint((t) => _c.copy(P.skin).lerp(P.blush, smoothstep(0.35, 1, t) * 0.6));

        for (const pivot of this.gills) {
            const geo = pivot.children[0].geometry;
            const col = geo.attributes.color;
            const tint = geo.attributes.tint;
            for (let i = 0; i < col.count; i++) write(col, i, _c.copy(P.gillBase).lerp(P.gillTip, tint.getX(i)));
            col.needsUpdate = true;
        }
        const fc = this.finMesh.geometry.attributes.color;
        for (let i = 0; i < fc.count; i++) {
            const outer = i % 2;
            const c = _c.copy(P.fin).lerp(P.gillTip, outer * 0.28);
            fc.setXYZW(i, c.r, c.g, c.b, outer ? 0.55 : 0.95);
        }
        fc.needsUpdate = true;

        const ec = this.eyeGeo.attributes.color;
        const ep = this.eyeGeo.attributes.position;
        for (let i = 0; i < ec.count; i++) {
            const y = ep.getY(i) / A.eye.radius;
            write(ec, i, _c.copy(P.eye).lerp(P.eyeGlow, smoothstep(0.1, -0.85, y) * 0.85));
        }
        ec.needsUpdate = true;

        this.lineMat.color.copy(P.mouthLine);
        this.insideMat.color.copy(P.mouthInside);
        this.tongueMat.color.copy(P.tongue);
        this.blushMat.color.copy(P.gillBase).lerp(P.blush, 0.3);
        for (const mat of [this.skin, this.gillMat, this.finMat]) mat.userData.rimColor.value.copy(P.rim);
        this.glow = !!m.glow;
        this.gillMat.emissive.copy(this.glow ? P.gillTip : P.gillTip);
        this.gillMat.emissiveIntensity = this.glow ? 0.45 : 0.08;
        this.finMat.emissive.copy(P.gillTip);
        this.finMat.emissiveIntensity = this.glow ? 0.3 : 0;
        this.skin.userData.rimIntensity.value = this.glow ? 0.5 : 0.35;
    }

    // --- Interfaccia per il controller --------------------------------------------------
    /** Avvia un gesto. Il gesto "eat" non si interrompe. */
    play(name, opts = {}) {
        const g = GESTURES[name];
        if (!g) return false;
        if (this.gesture && this.gesture.name === "eat" && name !== "eat") return false;
        if (this.gesture?.opts.onDone && this.gesture.name !== name) this.gesture.opts.onCancel?.();
        this.gesture = { name, g, t: 0, dur: opts.dur ?? g.dur, m: opts.mirror ?? (Math.random() < 0.5 ? 1 : -1), opts, fired: {} };
        return true;
    }

    get busy() {
        return !!this.gesture && (this.gesture.name === "eat" || this.gesture.name === "kick");
    }

    get gestureName() {
        return this.gesture?.name ?? null;
    }

    /** Parte toccata da un raggio: "head", "belly", "body", "tail", "limb". */
    partAt(hit) {
        const part = hit.object.userData.part || "body";
        if (part === "body") {
            const p = this.hips.worldToLocal(_v.copy(hit.point));
            if (p.z > 0.06 && p.y > -0.08 && p.y < 0.45) return "belly";
        }
        return part;
    }

    mouthWorld(out = new THREE.Vector3()) {
        out.set(0, A.mouth.y - HC[1], faceZ(0, A.mouth.y - HC[1]));
        return this.head.localToWorld(out);
    }

    headWorld(out = new THREE.Vector3()) {
        return this.head.getWorldPosition(out);
    }

    bellyWorld(out = new THREE.Vector3()) {
        return this.hips.localToWorld(out.set(0, A.body.bellyY - HIPS_Y, 0.2));
    }

    forwardWorld(out = new THREE.Vector3()) {
        return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    }

    // --- Animazione ------------------------------------------------------------------
    buildTarget(dt, time, motion) {
        const T = copyParams(this.tgt, POSES.stand);
        // Peso su un lato che cambia ogni tanto.
        this.restTimer -= dt;
        if (this.restTimer < 0) {
            this.restTimer = 6 + Math.random() * 6;
            this.restSide *= -1;
        }
        T.hipsRoll *= this.restSide;
        T.chestRoll *= this.restSide;
        T.headRoll *= this.restSide;

        // Umore: faccia, branchie, posizione delle mani.
        mixParams(T, MOODS[this.moodKey] || MOODS.calm, 1);

        // Pose (pesi che si inseguono morbidamente).
        for (const k of ["stand", "sit", "sleep"]) this.poseW[k] = damp(this.poseW[k], this.pose === k ? 1 : 0, 2.6, dt);
        mixParams(T, POSES.sit, this.poseW.sit);
        mixParams(T, POSES.sleep, this.poseW.sleep);

        // Ballo a tempo di musica.
        this.danceW = damp(this.danceW, this.dance, 3, dt);
        if (this.danceW > 0.01) {
            const B = this.beat * TAU;
            const w = this.danceW * motion;
            const sw = Math.sin(B / 2);
            mixParams(T, {
                handL: [0.5, 0.95 + 0.32 * Math.max(0, sw), 0.14],
                handR: [-0.5, 0.95 + 0.32 * Math.max(0, -sw), 0.14],
                hipsRoll: 0.13 * sw, chestRoll: -0.08 * sw, headRoll: 0.1 * sw, headPitch: -0.06 + 0.07 * Math.sin(B),
                hipsY: -0.035 * Math.abs(Math.sin(B / 2 + 0.6)), gills: 0.55 + 0.35 * Math.sin(B), tailWag: 1,
                footL: [0.18, 0.035 + 0.07 * Math.max(0, sw), 0.06], footR: [-0.18, 0.035 + 0.07 * Math.max(0, -sw), 0.06],
                smile: 1, open: 0.3,
            }, w);
        }

        // Gesto in corso, con dissolvenza in entrata e in uscita.
        const G = this.gesture;
        let noLook = false;
        if (G) {
            G.t += dt;
            const k = Math.min(1, G.t / G.dur);
            const vals = G.g.fn(k, G.t, G.m, G.opts);
            mixParams(T, vals, G.name === "eat" ? 1 : bell(k));
            noLook = !!G.g.noLook;
            const o = G.opts;
            if (G.name === "eat") this.updateEat(k, o);
            if (o.onHit && !G.fired.hit && k > 0.42) {
                G.fired.hit = true;
                o.onHit();
            }
            if (k >= 1) {
                this.gesture = null;
                o.onDone?.();
            }
        }

        // Sguardo: prima gli occhi, poi la testa (±25° in orizzontale, ±15° in verticale).
        let ly = 0;
        let lp = 0;
        if (this.look && this.poseW.sleep < 0.5 && !noLook) {
            const local = this.root.worldToLocal(_v.copy(this.look));
            local.sub(_v2.set(0, HC[1] + T.hipsY, 0));
            ly = Math.atan2(local.x, Math.max(0.05, local.z));
            lp = -Math.atan2(local.y, Math.hypot(local.x, local.z));
            if (local.z < -0.2) ly *= 0.4;
        }
        this.eyeYaw = damp(this.eyeYaw, clamp(ly, -0.5, 0.5), 16, dt);
        this.eyePitch = damp(this.eyePitch, clamp(lp, -0.4, 0.4), 16, dt);
        this.lookYaw = damp(this.lookYaw, clamp(ly, -0.44, 0.44), 4.5, dt);
        this.lookPitch = damp(this.lookPitch, clamp(lp, -0.26, 0.26), 4.5, dt);
        T.headYaw += this.lookYaw * (1 - this.poseW.sleep);
        T.headPitch += this.lookPitch * (1 - this.poseW.sleep);
        return T;
    }

    updateEat(k, o) {
        const item = o.item;
        if (!item) return;
        if (!o.start) o.start = item.position.clone();
        if (k > 0.3) {
            // Il boccone passa dal pavimento alle mani, poi resta tra le mani davanti alla bocca.
            const a = this.limbs[0].tip;
            const b = this.limbs[2].tip;
            _v.addVectors(a, b).multiplyScalar(0.5);
            _v.z += 0.05;
            this.root.localToWorld(_v);
            const grab = smoothstep(0.3, 0.4, k);
            item.position.copy(o.start).lerp(_v, grab);
            const bites = k < 0.55 ? 0 : k < 0.72 ? 1 : k < 0.89 ? 2 : 3;
            if (bites !== (o.bites ?? 0)) {
                o.bites = bites;
                o.onBite?.(bites);
            }
            item.scale.setScalar(Math.max(0.01, (o.scale0 ?? 1) * (1 - bites / 3.2)));
            if (k > 0.97) item.visible = false;
        }
        if (o.scale0 === undefined) o.scale0 = item.scale.x;
    }

    update(dt, time, motion = 1) {
        this.lastDt = dt;
        const T = this.buildTarget(dt, time, motion);
        const C = this.cur;
        const d = Math.min(dt, 0.05);
        for (const k of NUM_KEYS) C[k] = dt ? damp(C[k], T[k], LAMBDA[k], d) : T[k];
        for (const k of VEC_KEYS) for (let i = 0; i < 3; i++) C[k][i] = dt ? damp(C[k][i], T[k][i], LAMBDA[k], d) : T[k][i];
        const F = copyParams(this.fin, C);

        // --- Strati additivi (non smorzati): camminata, galleggiamento, respiro ---
        const sp = this.speed / A.scale;
        this.walkW = damp(this.walkW, smoothstep(0.03, 0.2, sp), 6, d);
        const stride = 0.2;
        this.stepPhase += d * clamp((sp * Math.PI) / stride, 0, 16) + d * this.walkW * 2;
        const ph = this.stepPhase;
        const w = this.walkW * (1 - this.poseW.sleep);
        if (w > 0.001) {
            const s = Math.sin(ph);
            F.hipsRoll += 0.1 * s * w;
            F.hipsYaw += 0.06 * s * w;
            F.chestRoll -= 0.05 * s * w;
            F.headRoll -= 0.04 * s * w;
            F.hipsY += 0.022 * Math.abs(Math.cos(ph)) * w;
            for (const [key, p] of [["footL", ph], ["footR", ph + Math.PI]]) {
                F[key][2] += -(stride / 2) * Math.cos(p) * w;
                F[key][1] += Math.max(0, Math.sin(p)) * 0.085 * w;
            }
            F.handL[2] += 0.07 * Math.cos(ph) * w;
            F.handR[2] -= 0.07 * Math.cos(ph) * w;
            F.handL[0] += 0.03 * w;
            F.handR[0] -= 0.03 * w;
        }
        // Galleggia appena (siamo fuori dall'acqua: niente ampiezze da acquario).
        F.hipsY += Math.sin((time * TAU) / 4) * 0.012 * motion * (1 - w);
        F.hipsY += F.hop;
        for (const key of ["footL", "footR"]) {
            F[key][1] += F.hop + this.tuck * 0.12;
            F[key][2] += this.tuck * 0.04;
        }
        const breathP = this.poseW.sleep > 0.5 ? 5 : 3.2;
        this.breath = Math.sin((time * TAU) / breathP);

        this.applyRig(F, d, time, motion);
    }

    applyRig(F, dt, time, motion) {
        this.root.rotation.set(0, this.yaw, 0);
        const sq = F.squash;
        this.hips.position.y = HIPS_Y + F.hipsY;
        this.hips.rotation.set(F.hipsPitch, F.hipsYaw, F.hipsRoll, "YXZ");
        this.hips.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
        this.chest.position.y = CHEST_Y - HIPS_Y + F.chestLift;
        this.chest.rotation.set(F.chestPitch, F.chestYaw, F.chestRoll, "YXZ");
        const tremor = Math.sin(time * 41) * 0.012 * F.tremble;
        this.neck.rotation.set(F.headPitch, F.headYaw, F.headRoll + tremor, "YXZ");
        this.root.updateMatrixWorld(true);

        this.deformBody(F);
        this.updateFace(F, dt, time, motion);
        this.updateGills(F, time, motion);
        this.updateLimbs(F);
        this.updateTail(F, time, motion);
    }

    deformBody(F) {
        // Pelle continua: la parte alta del corpo segue il petto (2 ossa sulla CPU) e la pancia respira.
        _m.multiplyMatrices(this.chest.matrix, _m2.makeTranslation(0, -(CHEST_Y - HIPS_Y), 0));
        const e = _m.elements;
        const rest = this.bodyRest;
        const pos = this.body.geometry.attributes.position.array;
        const b = 1 + this.breath * 0.02;
        for (let i = 0, n = rest.length / 3; i < n; i++) {
            const k = i * 3;
            const bw = this.bodyBelly[i] * 0.6 + 0.4 * smoothstep(0.1, 0.4, rest[k + 1] + 0.3);
            const s = 1 + (b - 1) * bw;
            const x = rest[k] * s;
            const y = rest[k + 1];
            const z = rest[k + 2] * s;
            const w = this.bodyBend[i];
            const tx = e[0] * x + e[4] * y + e[8] * z + e[12];
            const ty = e[1] * x + e[5] * y + e[9] * z + e[13];
            const tz = e[2] * x + e[6] * y + e[10] * z + e[14];
            pos[k] = x + (tx - x) * w;
            pos[k + 1] = y + (ty - y) * w;
            pos[k + 2] = z + (tz - z) * w;
        }
        this.body.geometry.attributes.position.needsUpdate = true;
        this.body.geometry.computeVertexNormals();
    }

    updateFace(F, dt, time, motion) {
        // Battito di ciglia: 140 ms, ogni 3–6 s.
        this.blinkT -= dt;
        if (this.blinkT < 0) {
            this.blinkT = 3 + Math.random() * 3;
            this.blink = 0.14;
        }
        this.blink = Math.max(0, this.blink - dt);
        const blink = this.blink > 0 ? Math.sin((1 - this.blink / 0.14) * Math.PI) : 0;
        const open = clamp(F.eyes * (1 - blink * 0.92), 0, 1);
        const arcs = Math.max(F.happyEyes, F.sleepEyes);
        const showArc = open < 0.2 && arcs > 0.4;
        for (const e of this.eyes) {
            e.lid.scale.set(F.eyeScale, Math.max(0.06, open) * F.eyeScale, F.eyeScale);
            e.lid.visible = !showArc;
            e.ball.rotation.set(this.eyePitch, this.eyeYaw, 0);
            e.arc.visible = showArc;
            if (showArc) e.arc.rotation.z = F.sleepEyes > F.happyEyes ? Math.PI : 0;
        }
        this.blushMat.opacity = clamp(F.blush, 0, 1) * 0.75;

        // Bocca (ricalcolata solo se cambia).
        const smile = Math.round(F.smile * 60) / 60;
        const op = Math.round(clamp(F.open, 0, 1) * 60) / 60;
        const key = `${smile}|${op}`;
        if (key !== this.mouthKey) {
            this.mouthKey = key;
            this.updateMouth(smile, op);
        }
    }

    /** Linea della bocca a onda (y nella testa) per t ∈ [-1, 1]. */
    mouthY(t, smile) {
        const a = Math.abs(t);
        const y0 = A.mouth.y - HC[1];
        const corners = (smile >= 0 ? 0.05 : 0.042) * smile * a ** 2.1;
        const wave = 0.0075 * (1 - a * a) * Math.cos(TAU * t) * (smile >= 0 ? 1 : -1) * Math.min(1, Math.abs(smile) * 2 + 0.3);
        return y0 + corners + wave;
    }

    updateMouth(smile, open) {
        const hw = (A.mouth.width / 2) * (1 + open * 0.08);
        const top = (t) => this.mouthY(t, smile);
        const bot = (t) => top(t) - open * 0.13 * Math.max(0, 1 - t * t) ** 0.75;
        const put = (arr, k, x, y, off) => {
            arr[k] = x;
            arr[k + 1] = y;
            arr[k + 2] = faceZ(x, y) + off;
        };
        const shown = open > 0.025;
        this.mouthFill.visible = this.tongue.visible = this.lipBottom.mesh.visible = shown;
        if (shown) {
            const f = this.mouthFill.geometry.attributes.position;
            const cols = this.mouthFill.userData.cols;
            for (let i = 0; i <= cols; i++) {
                const t = -1 + (2 * i) / cols;
                put(f.array, i * 6, t * hw, top(t), 0.004);
                put(f.array, i * 6 + 3, t * hw, bot(t), 0.004);
            }
            f.needsUpdate = true;
            const tg = this.tongue.geometry.attributes.position;
            const tc = this.tongue.userData.cols;
            for (let i = 0; i <= tc; i++) {
                const t = (-1 + (2 * i) / tc) * 0.52;
                const lo = bot(t) + 0.004;
                const h = (top(t) - bot(t)) * 0.52 * Math.sqrt(Math.max(0, 1 - (t / 0.52) ** 2));
                put(tg.array, i * 6, t * hw, lo + h, 0.007);
                put(tg.array, i * 6 + 3, t * hw, lo, 0.007);
            }
            tg.needsUpdate = true;
        }
        for (const [tube, fn] of [[this.lipTop, top], [this.lipBottom, bot]]) {
            if (tube === this.lipBottom && !shown) continue;
            const n = tube.rings;
            for (let i = 0; i < n; i++) {
                const t = -1 + (2 * i) / (n - 1);
                const x = t * hw;
                const y = fn(t);
                tube.centers[i].set(x, y, faceZ(x, y) + 0.004);
                tube.radii[i] = 0.0085 * Math.sin(Math.PI * (0.04 + 0.92 * (i / (n - 1)))) ** 0.5 * (tube === this.lipBottom ? 0.7 : 1);
            }
            tube.update(_v.set(0, 0, 1));
        }
    }

    updateGills(F, time, motion) {
        // Aperte e alte = gioia; a ventaglio = calma; abbassate indietro = timidezza/tristezza.
        const lift = F.gills;
        for (const g of this.gills) {
            const { s, r, rest, phase } = g.userData;
            const sway = Math.sin((time * TAU) / 2.8 + phase) * 0.105 * motion;
            const trem = Math.sin(time * 38 + r * 2 + s) * 0.07 * F.tremble;
            // Giù di morale le branchie si afflosciano molto di più di quanto si alzino.
            const up = (lift >= 0 ? lift * (0.32 - r * 0.04) : lift * (0.6 + r * 0.05)) + sway * (1 + Math.min(0, lift) * 0.6) + trem;
            const back = Math.max(0, -lift) * 0.8 + (lift > 0 ? -lift * 0.1 : 0);
            _q.setFromEuler(new THREE.Euler(0, back, s * up, "YZX"));
            g.quaternion.copy(rest).multiply(_q);
        }
        const glow = this.glow ? 0.45 : 0.08;
        this.gillMat.emissiveIntensity = glow + Math.max(0, lift) * 0.06 + F.blush * 0.04;
    }

    updateLimbs(F) {
        // Trasformazione del petto rispetto alla posa neutra: i target "seguono" il busto.
        _m.multiplyMatrices(this.hips.matrix, this.chest.matrix);
        const chestM = _m;
        _m2.multiplyMatrices(chestM, this.chestRestInv);
        const followM = _m2;
        const hipsM = this.hips.matrix;
        for (const L of this.limbs) {
            const t = F[L.key];
            const target = _v.set(t[0], t[1], t[2]);
            if (L.kind === "arm") {
                if (F.follow > 0) target.lerp(_v2.copy(target).applyMatrix4(followM), F.follow);
                L.sp.copy(L.anchor).applyMatrix4(chestM);
                L.spIn.copy(L.inner).applyMatrix4(chestM);
            } else {
                target.y = Math.max(target.y, 0.03);
                L.sp.copy(L.anchor).applyMatrix4(hipsM);
                L.spIn.copy(L.inner).applyMatrix4(hipsM);
            }
            const tube = L.tube;
            const n = tube.rings;
            const [r0, r1] = L.r;
            let dir;
            if (L.kind === "arm") {
                solveIK(L.sp, _v3.copy(target).clone(), L.l1, L.l2, L.pole, L.elbow, L.tip);
                // Tubo morbido: dentro il corpo → spalla → gomito → polso.
                dir = _v2.subVectors(L.tip, L.elbow).normalize();
                const wrist = new THREE.Vector3().copy(L.tip).addScaledVector(dir, -0.05);
                const pts = this.limbCurve.points;
                pts[0].copy(L.spIn);
                pts[1].copy(L.sp);
                pts[2].copy(L.elbow);
                pts[3].copy(wrist);
                this.limbCurve.updateArcLengths();
                for (let i = 0; i < n; i++) {
                    const u = i / (n - 1);
                    this.limbCurve.getPoint(u, tube.centers[i]);
                    tube.radii[i] = lerp(r0, r1, smoothstep(0.25, 1, u)) * (u < 0.2 ? 0.9 + u * 0.5 : 1);
                }
            } else {
                // Gamba corta e tozza: un'unica curva morbida dall'anca alla caviglia, senza ginocchio marcato.
                // L'estremità è una calotta che si appoggia sul piede.
                const ankle = L.tip.copy(target).add(_v3.set(0, 0.03, -0.035));
                const ctrl = L.elbow.copy(L.sp).lerp(ankle, 0.5).add(_v3.set(L.s * 0.02, 0, 0.05));
                for (let i = 0; i < n; i++) {
                    const u = i / (n - 1);
                    const a = (1 - u) * (1 - u);
                    const b = 2 * u * (1 - u);
                    const c = u * u;
                    tube.centers[i].set(
                        a * L.spIn.x + b * ctrl.x + c * ankle.x,
                        a * L.spIn.y + b * ctrl.y + c * ankle.y,
                        a * L.spIn.z + b * ctrl.z + c * ankle.z,
                    );
                    const cap = u > 0.72 ? Math.sqrt(Math.max(0, 1 - ((u - 0.72) / 0.28) ** 2)) : 1;
                    tube.radii[i] = lerp(r0, r1, smoothstep(0.3, 0.72, u)) * cap;
                }
            }
            tube.update(L.kind === "arm" ? _v3.set(0, 0, 1) : _v3.set(L.s, 0, 0));

            // Mano / piede: dita in avanti, dorso in alto.
            const end = L.end;
            if (L.kind === "arm") {
                end.position.copy(L.tip);
                const fwd = dir;
                const up = _v3.set(0, 1, 0).lerp(new THREE.Vector3(0, 0, -1), smoothstep(0.3, 0.9, fwd.y));
                if (fwd.y < -0.3) up.lerp(new THREE.Vector3(L.s, 0.2, 0), smoothstep(-0.3, -0.85, fwd.y));
                this.orient(end, fwd, up);
            } else {
                end.position.set(target.x, target.y, target.z);
                const fwd = new THREE.Vector3(L.s * 0.22, 0, 1).normalize();
                fwd.y = -Math.max(0, target.y - 0.05) * 0.8;
                this.orient(end, fwd.normalize(), _v3.set(0, 1, 0));
            }
        }
    }

    orient(obj, fwd, upRef) {
        const z = fwd.clone().normalize();
        const x = new THREE.Vector3().crossVectors(upRef, z);
        if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
        x.normalize();
        const y = new THREE.Vector3().crossVectors(z, x);
        obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    }

    updateTail(F, time, motion) {
        // Catena di 6 ossa con angoli assoluti: a riposo una S a terra, nel sonno avvolta davanti.
        const n = A.tail.bones;
        const seg = A.tail.length / n;
        this.tailSide = damp(this.tailSide ?? this.restSide, this.restSide, 0.8, this.lastDt || 0);
        const s = this.tailSide;
        const restYaw = [0, -0.16, -0.3, -0.08, 0.38, 0.85];
        const curlYaw = [0.25, 0.95, 1.6, 2.2, 2.7, 3.05];
        const restPitch = [-0.78, -0.42, -0.1, 0, 0.06, 0.16];
        const curlPitch = [-0.7, -0.3, -0.05, 0, 0.02, 0.06];
        const wag = F.tailWag;
        const waveA = (0.1 + wag * 0.28 + this.walkW * 0.18) * motion;
        const waveF = (TAU / 3.5) * (1 + wag * 2.2 + this.walkW * 1.2);
        const bones = this.tailBones;
        bones[0].set(0, A.tail.start[1] - HIPS_Y, A.tail.start[2]).applyMatrix4(this.hips.matrix);
        const yaw0 = F.hipsYaw;
        for (let i = 0; i < n; i++) {
            const k = (i + 1) / n;
            const curl = F.tailCurl;
            let yaw = lerp(restYaw[i], curlYaw[i], curl) * s + yaw0;
            yaw += Math.sin(time * waveF - i * 0.85) * waveA * k * (1 - curl * 0.7);
            const pitch = lerp(restPitch[i], curlPitch[i], curl) + Math.sin(time * waveF * 0.5 - i) * 0.03 * motion * k;
            const cp = Math.cos(pitch);
            bones[i + 1].set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp).multiplyScalar(seg).add(bones[i]);
        }
        this.tailCurve.updateArcLengths();
        const tube = this.tail;
        const N = tube.rings;
        const [r0, r1] = A.tail.radius;
        for (let i = 0; i < N; i++) {
            const t = i / (N - 1);
            this.tailCurve.getPointAt(t, tube.centers[i]);
            let r = lerp(r0, r1, t ** 0.85);
            if (t > 0.9) r *= Math.sqrt(Math.max(0, 1 - (t - 0.9) / 0.1)) * 0.6 + 0.4 * (1 - (t - 0.9) / 0.1);
            tube.radii[i] = r;
            // Appoggiata a terra: mai sotto il pavimento.
            tube.centers[i].y = Math.max(tube.centers[i].y, r * 0.92 + 0.005);
        }
        tube.update(Y_UP);
        this.updateFin(F);
    }

    updateFin(F) {
        // Nastro sottile: nasce a metà schiena, segue la coda sopra (e sotto nella seconda metà),
        // altezza massima 0.42 al 60% della coda, termina a pala arrotondata.
        const pos = this.finMesh.geometry.attributes.position.array;
        const nor = this.finMesh.geometry.attributes.normal.array;
        const tube = this.tail;
        const backN = this.finBackN;
        const H = A.fin.maxHeight;
        const peak = A.fin.peakAt;
        let k = 0;
        const put = (p, n) => {
            pos[k] = p.x;
            pos[k + 1] = p.y;
            pos[k + 2] = p.z;
            nor[k] = n.x;
            nor[k + 1] = n.y;
            nor[k + 2] = n.z;
            k += 3;
        };
        const side = new THREE.Vector3();
        const inner = new THREE.Vector3();
        const outer = new THREE.Vector3();
        const up = new THREE.Vector3();
        // Tratto sulla schiena: dal centro della schiena verso la base della coda.
        for (let i = 0; i < backN; i++) {
            const u = i / backN;
            const y = lerp(A.fin.startY, A.tail.start[1] + 0.06, u);
            const z = -(this.bodyRadiusAt(y) * (A.body.depth / A.body.bellyW)) + 0.015;
            inner.set(0, y - HIPS_Y, z).applyMatrix4(this.hips.matrix);
            up.set(0, 0.25, -1).transformDirection(this.hips.matrix);
            const h = 0.025 + 0.06 * smoothstep(0, 1, u);
            outer.copy(inner).addScaledVector(up, h);
            side.set(1, 0, 0).transformDirection(this.hips.matrix);
            put(inner, side);
            put(outer, side);
            put(inner, side);
            put(inner, side);
        }
        const T = new THREE.Vector3();
        for (let i = 0; i < tube.rings; i++) {
            const t = i / (tube.rings - 1);
            const c = tube.centers[i];
            const r = tube.radii[i];
            T.subVectors(tube.centers[Math.min(tube.rings - 1, i + 1)], tube.centers[Math.max(0, i - 1)]).normalize();
            up.set(0, 1, 0).addScaledVector(T, -T.y).normalize();
            side.crossVectors(T, up);
            let h;
            if (t < peak) h = 0.085 + (H - 0.085) * smoothstep(0, 1, t / peak) ** 1.3;
            else h = H * Math.sqrt(Math.max(0, 1 - ((t - peak) / (1 - peak)) ** 2.2));
            inner.copy(c).addScaledVector(up, r * 0.7);
            outer.copy(c).addScaledVector(up, r * 0.7 + h);
            put(inner, side);
            put(outer, side);
            const hl = h * 0.45 * smoothstep(0.42, 0.7, t);
            inner.copy(c).addScaledVector(up, -r * 0.7);
            outer.copy(c).addScaledVector(up, -(r + hl));
            outer.y = Math.max(outer.y, 0.006);
            put(inner, side);
            put(outer, side);
        }
        this.finMesh.geometry.attributes.position.needsUpdate = true;
        this.finMesh.geometry.attributes.normal.needsUpdate = true;
    }

    bodyRadiusAt(y) {
        // Raggio orizzontale del corpo a riposo all'altezza y (approssimato dal profilo).
        const pts = [[0.2, 0.0], [0.25, 0.21], [0.33, 0.265], [0.46, 0.29], [0.58, 0.282], [0.72, 0.25], [0.86, 0.222], [0.96, 0.21]];
        for (let i = 0; i < pts.length - 1; i++) {
            if (y <= pts[i + 1][0]) {
                const t = (y - pts[i][0]) / (pts[i + 1][0] - pts[i][0]);
                return lerp(pts[i][1], pts[i + 1][1], clamp(t, 0, 1));
            }
        }
        return 0.21;
    }
}
