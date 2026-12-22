// Axl, l'axolotl: personaggio procedurale costruito secondo AXOLOTL_CHARACTER.md.
// Testa, collo, busto, arti e coda sono una pelle unica (vedi organic.js) mossa da 17 ossa,
// con IK a due ossa per le braccia. Branchie a piuma, pinna a raggi, occhi con iride e palpebra.
// Nessuna texture: colori per vertice, bordo luminoso e luce diffusa nello shader.
//
// Il controller (main.js) imposta: yaw, speed, pose ("stand" | "sit" | "sleep"),
// mood (chiave d'umore), look (punto da guardare), dance, tuck; e lancia i gesti con play().
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { AXOLOTL as A, MORPHS } from "./character.js";
import { smoothstep, clamp } from "./noise.js";
import { smin, chain, surfaceNets } from "./organic.js";

const { damp, lerp } = THREE.MathUtils;
const TAU = Math.PI * 2;
const HIPS_Y = A.pivots.hips;
const CHEST_Y = A.pivots.chest;
const NECK_Y = A.pivots.neck;
const HC = A.head.center;
const HA = A.head.size[0] / 2;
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
// Semialtezze sopra/sotto e altezza della bocca rispetto al centro.
const HBT = A.head.top;
const HBB = A.head.bottom;
const MY = A.mouth.y - A.head.center[1];
const cheekW = (y) => 1 + 0.07 * Math.exp(-(((y + 0.11) / 0.15) ** 2)) - 0.05 * smoothstep(0.05, 0.3, y);
function superZ(x, y) {
    const r = 1 - Math.abs(x / (HA * cheekW(y))) ** HE - Math.abs(y / (y > 0 ? HBT : HBB)) ** HE;
    return r > 0 ? HD * r ** (1 / HE) : 0;
}
const muzzle = (x, y) => 0.075 * Math.exp(-((x / 0.34) ** 2 + ((y + 0.06) / 0.15) ** 2))
    - 0.032 * smoothstep(MY - 0.005, MY - 0.05, y) * Math.exp(-((x / 0.3) ** 4));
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
                
                #if NUM_DIR_LIGHTS > 0
                    float nl = dot(normalize(normal), directionalLights[0].direction);
                    float wrapL = clamp((nl + 0.55) / 1.55, 0.0, 1.0) - clamp(nl, 0.0, 1.0);
                    outgoingLight += diffuseColor.rgb * vec3(1.0, 0.62, 0.58) * max(wrapL, 0.0) * directionalLights[0].color * RECIPROCAL_PI * 0.8;
                #endif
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
function handGeometry(nf = 4) {
    const palm = new THREE.SphereGeometry(1, 16, 12);
    palm.scale(0.054, 0.038, 0.066);
    const parts = [palm];
    for (let d = 0; d < nf; d++) {
        const u = d / (nf - 1);
        const a = -0.85 + 1.7 * u;
        const len = 0.075 + 0.035 * Math.sin(Math.PI * (0.15 + 0.7 * u));
        const f = new THREE.CapsuleGeometry(0.019, len, 4, 8, 6);
        f.rotateX(Math.PI / 2); f.translate(0, 0, len / 2);
        const q = f.attributes.position;
        for (let i = 0; i < q.count; i++) {
            const k = clamp(q.getZ(i) / len, 0, 1);
            const w = 1.15 - 0.55 * k + 0.12 * Math.exp(-(((k - 0.93) / 0.1) ** 2));
            q.setXYZ(i, q.getX(i) * w, q.getY(i) * w - 0.012 * k * k, q.getZ(i));
        }
        f.computeVertexNormals();
        f.rotateY(a); f.translate(Math.sin(a) * 0.035, -0.002, Math.cos(a) * 0.035);
        parts.push(f);
    }
    const g = mergeGeometries(parts);
    const pos = g.attributes.position;
    const tint = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) tint[i] = smoothstep(0.03, 0.14, Math.hypot(pos.getX(i), pos.getZ(i)));
    g.setAttribute("tint", new THREE.BufferAttribute(tint, 1));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
    return g;
}

/** Branchia: stelo conico e 12 filamenti (6 per lato), uniti in una sola geometria.
 *  Locale: +X lungo lo stelo, piano della piuma = XY, +Z in avanti. */
function gillGeometry(L, side, nFil) {
    const curve = new THREE.CubicBezierCurve3(
        new THREE.Vector3(0, 0, 0), new THREE.Vector3(L * 0.4, -side * L * 0.1, 0.01),
        new THREE.Vector3(L * 0.8, side * L * 0.02, -0.02), new THREE.Vector3(L * 0.98, side * L * 0.3, -0.05));
    const stem = staticTube(curve, 20, 8, (t) => 0.004 + 0.052 * (1 - t) ** 1.3, null);
    stem.setAttribute("tint", new THREE.BufferAttribute(new Float32Array(stem.attributes.position.count).map((_, i) => 0.6 * smoothstep(0.1, 1, Math.floor(i / 9) / 19)), 1));
    const parts = [stem];
    const per = nFil / 2, P = new THREE.Vector3(), T = new THREE.Vector3();
    for (let k = 0; k < per; k++) for (const s of [1, -1]) {
        const j = Math.sin(k * 12.9 + s * 4.1 + L * 50) * 0.5;
        const t = clamp(0.14 + (0.85 * (k + j * 0.5)) / (per - 1), 0.1, 0.99);
        curve.getPointAt(t, P); curve.getTangentAt(t, T);
        const len = (0.03 + 0.14 * Math.sin(Math.PI * t ** 0.8) ** 0.8) * (1 + j * 0.25);
        const f = new THREE.CylinderGeometry(0.0025, 0.0115, len, 5, 4);
        f.deleteAttribute("uv"); f.translate(0, len / 2, 0);
        const q = f.attributes.position, tint = new Float32Array(q.count);
        const nrm = new THREE.Vector3(-T.y, T.x, 0).multiplyScalar(s).normalize();
        const dir = nrm.clone().multiplyScalar(0.8).addScaledVector(T, 0.6); dir.z += j * 0.5; dir.normalize();
        for (let i = 0; i < q.count; i++) tint[i] = 0.45 + 0.55 * smoothstep(0, 0.8, q.getY(i) / len);
        f.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y_UP, dir));
        for (let i = 0; i < q.count; i++) {
            const y = clamp((tint[i] - 0.45) / 0.55, 0, 1), c = len * 0.28 * y * y;
            q.setXYZ(i, q.getX(i) + T.x * c + P.x, q.getY(i) + T.y * c + P.y, q.getZ(i) - c * 0.3 + P.z);
        }
        f.computeVertexNormals();
        f.setAttribute("tint", new THREE.BufferAttribute(tint, 1));
        parts.push(f);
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

function mottle(c, pos, i, P) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = Math.sin(x * 9 + 1.3 * Math.sin(y * 7)) * Math.sin(y * 11 + z * 6) * Math.sin(z * 8 + x * 4);
    return c.lerp(P.blush, 0.03 + 0.05 * n);
}
const gillColor = (P, t) => (t < 0.4 ? _c.copy(P.skin).lerp(P.gillBase, t / 0.4) : _c.copy(P.gillBase).lerp(P.gillTip, (t - 0.4) / 0.6));

const REST_PITCH = [-0.62, -0.3, 0.02, 0.22, 0.38, 0.45];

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
        handL: [0.4, 1.05, 0.29], handR: [-0.4, 1.05, 0.29], chestLift: 0.03, headPitch: 0.1,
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
        this.buildSkin();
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
        const base = this.finMat.onBeforeCompile;
        this.finMat.onBeforeCompile = (sh) => {
            base(sh);
            sh.vertexShader = "attribute vec2 aFin;\nvarying vec2 vFin;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvFin = aFin;");
            sh.fragmentShader = "varying vec2 vFin;\n" + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
                float ray = abs(fract(vFin.x * 34.0 - vFin.y * 1.6) - 0.5) * 2.0;
                float vein = smoothstep(0.80, 1.0, ray) * (1.0 - 0.6 * vFin.y);
                diffuseColor.rgb *= mix(vec3(1.0), vec3(0.86, 0.60, 0.68), vein * 0.55);
                diffuseColor.a = mix(0.92, 0.50, smoothstep(0.0, 0.9, vFin.y)) + vein * 0.12 + 0.25 * smoothstep(0.94, 1.0, vFin.y);`);
        };
        this.finMat.customProgramCacheKey = () => "axo-fin2";
        this.eyeMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 });
        this.lidMat = new THREE.MeshPhysicalMaterial({ color: "#D98FA6", roughness: 0.45, clearcoat: 0.4 });
        this.shineMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
        this.lineMat = new THREE.MeshBasicMaterial({ color: "#B5566A" });
        const flat = (offset) => new THREE.MeshBasicMaterial({
            side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset,
        });
        this.insideMat = flat(-2);
        this.tongueMat = flat(-4);
        this.blushMat = new THREE.MeshBasicMaterial({ map: blushTexture(), transparent: true, depthWrite: false, opacity: 0 });
    }

    /** Volumi della pelle a riposo, in coordinate di root. */
    skinField() {
        const t0 = A.tail.start, n = A.tail.bones, seg = A.tail.length / n;
        const T = [[...t0]];
        for (let i = 0; i < n; i++) { const p = REST_PITCH[i], a = T[i]; T.push([0, a[1] + Math.sin(p) * seg, a[2] - Math.cos(p) * seg]); }
        this.tailRest = T;
        const tail = T.map((p, i) => [...p, Math.max(0.02, lerp(A.tail.radius[0], A.tail.radius[1], (i / n) ** 0.8))]);
        const torso = A.spine;
        const limbs = this.limbs.map((L) => {
            const s = L.s, arm = L.kind === "arm";
            const a = arm ? [s * A.arm.shoulder[0], A.arm.shoulder[1], A.arm.shoulder[2]] : [s * A.leg.hip[0], A.leg.hip[1], A.leg.hip[2]];
            const d = arm ? [s * 0.8, -0.58, 0.12] : null;
            const b = arm ? a.map((v, i) => v + d[i] * L.l1) : [s * 0.18, 0.165, 0.07];
            const c = arm ? b.map((v, i) => v + d[i] * (L.l2 - 0.03)) : [s * 0.17, 0.06, 0.03];
            const [r0, r1] = L.r;
            L.rest = [a, b, c].map((p) => new THREE.Vector3(...p));
            return [[...a, r0], [...b, lerp(r0, r1, 0.62)], [...c, r1]];
        });
        const P = [0, 0, 0], info = { head: 0, body: 0, tail: 0, limb: [0, 0, 0, 0], u: [0, 0, 0, 0], tu: 0 };
        const head = (p) => {
            const y = p[1] - HC[1]; let z = p[2]; const x = p[0];
            z -= muzzle(x, y) * smoothstep(0, 0.15, z);
            const rho = (Math.abs(x / (HA * cheekW(y))) ** HE + Math.abs(y / (y > 0 ? HBT : HBB)) ** HE + Math.abs(z / HD) ** HE) ** (1 / HE);
            return Math.sqrt(x * x + y * y + z * z) * (1 - 1 / Math.max(rho, 0.05));
        };
        const f = (p) => {
            P[0] = p[0] / 1.07; P[1] = p[1]; P[2] = p[2];
            info.body = chain(P, torso);
            // Lontano da una parte il suo volume non conta: saltarlo dimezza i tempi.
            info.tail = 9; info.tu = 0;
            if (p[1] < 0.85 && p[2] < 0.4) { info.tail = chain(p, tail, 0.012); info.tu = chain.u; }
            info.head = p[1] > 0.78 ? head(p) : 9;
            let d = smin(info.body, info.tail, 0.16);
            for (let i = 0; i < 4; i++) {
                const near = this.limbs[i].s * p[0] > -0.14
                    && (i % 2 === 0 ? p[1] > 0.35 && p[1] < 1.12 && p[2] > -0.4 : p[1] < 0.55 && p[2] > -0.4);
                info.limb[i] = near ? chain(p, limbs[i]) : 9;
                info.u[i] = near ? chain.u : 0;
            }
            for (let i = 0; i < 4; i++) d = smin(d, info.limb[i], limbs[i][0][1] > 0.5 ? 0.13 : 0.085);
            return smin(d, info.head, 0.11);
        };
        return { f, info };
    }

    buildSkin() {
        const t0 = performance.now();
        const { f, info } = this.skinField();
        this.field = f;
        const g = surfaceNets(f, [-0.62, -0.03, -1.85], [0.62, 1.64, 0.52], this.low ? 0.032 : 0.023);
        const pos = g.attributes.position, n = pos.count;
        // Ossa: 0 anche, 1 petto, 2 testa, 3-10 arti (2 ciascuno), 11-16 coda
        const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
        this.skinTint = { ext: new Float32Array(n), head: new Float32Array(n) };
        const p = [0, 0, 0], w = new Float32Array(17);
        for (let i = 0; i < n; i++) {
            p[0] = pos.getX(i); p[1] = pos.getY(i); p[2] = pos.getZ(i); f(p); w.fill(0);
            let left = 1; const y = p[1];
            const wh = smoothstep(-0.07, 0.07, info.body - info.head) * smoothstep(0.86, 1.0, y);
            w[2] += wh; left -= wh; let ext = 0;
            for (let k = 0; k < 4 && left > 0; k++) {
                const other = Math.min(info.body, info.tail);
                const wl = smoothstep(-0.075, 0.075, other - info.limb[k]) * left * (k % 2 === 0 ? 1 : 1 - smoothstep(0.3, 0.42, y));
                const lo = smoothstep(0.68, 1.32, info.u[k]);
                w[3 + k * 2] += wl * (1 - lo); w[4 + k * 2] += wl * lo; left -= wl;
                ext = Math.max(ext, wl * smoothstep(0.9, 2, info.u[k]) * 0.4);
            }
            const wt = smoothstep(-0.09, 0.09, info.body - info.tail) * left, tb = clamp(info.tu - 0.5, 0, 5), b0 = Math.floor(tb), fr = smoothstep(0, 1, tb - b0);
            w[11 + b0] += wt * (1 - fr); w[Math.min(16, 12 + b0)] += wt * fr; left -= wt;
            ext = Math.max(ext, wt * smoothstep(1.5, 6, info.tu) * 0.6);
            const cw = smoothstep(0.42, 0.88, y); w[1] += left * cw; w[0] += left * (1 - cw);
            const o = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4), sum = o.reduce((a, b) => a + w[b], 0);
            o.forEach((b, j) => { si[i * 4 + j] = b; sw[i * 4 + j] = w[b] / sum; });
            this.skinTint.ext[i] = ext; this.skinTint.head[i] = wh;
        }
        g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
        g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
        this.bones = Array.from({ length: 17 }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; this.root.add(b); return b; });
        const m = new THREE.SkinnedMesh(g, this.skin);
        m.bind(new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
        m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.userData.part = "skin";
        m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, -0.3), 1.9);
        g.boundingSphere = m.boundingSphere.clone();
        this.root.add(m); this.skinMesh = m;
        this.buildTouch();
        this.finBack = Array.from({ length: 8 }, (_, i) => { const y = lerp(A.fin.startY, 0.56, i / 7); let z = -0.7; while (f([0, y, z]) > 0 && z < 0) z += 0.004; return [y, z]; });
        this.buildMs = performance.now() - t0;
    }

    /** Volumi invisibili per carezze e clic: colpire la pelle animata sarebbe lento. */
    buildTouch() {
        this.skinMesh.raycast = () => {};
        const geo = new THREE.SphereGeometry(1, 14, 10), mat = new THREE.MeshBasicMaterial();
        const add = (part, parent, p, sx, sy = sx, sz = sx) => {
            const m = new THREE.Mesh(geo, mat);
            m.visible = false; m.userData.part = part; m.position.set(...p); m.scale.set(sx, sy, sz);
            parent.add(m);
            return m;
        };
        add("head", this.head, [0, -0.01, 0.01], 0.53, 0.34, 0.4);
        add("body", this.chest, [0, 0.07, -0.01], 0.22, 0.28, 0.2);
        add("body", this.hips, [0, 0.17, 0.02], 0.285, 0.3, 0.26);
        this.touchLimbs = this.limbs.map((L) => [0.35, 0.8].map(() => add("limb", this.root, [0, 0, 0], L.kind === "arm" ? 0.065 : 0.09)));
        this.touchTail = [1, 2, 3, 4, 5].map((i) => add("tail", this.root, [0, 0, 0], lerp(0.2, 0.12, (i - 1) / 4)));
    }

    /** Matrici delle ossa come spostamento rispetto alla posa di riposo. */
    updateSkin(F) {
        const B = this.bones, M = (i) => B[i].matrix, inv = (y) => new THREE.Matrix4().makeTranslation(0, -y, 0);
        const br = 1 + this.breath * 0.012;
        const hc = new THREE.Matrix4().multiplyMatrices(this.hips.matrix, this.chest.matrix);
        M(0).copy(this.hips.matrix).scale(_v.set(br, 1, br)).multiply(inv(HIPS_Y));
        M(1).copy(hc).multiply(inv(CHEST_Y));
        M(2).multiplyMatrices(hc, this.neck.matrix).multiply(inv(NECK_Y));
        const seg = (bone, ra, rb, a, b, Q, stretch) => {
            const rd = rb.clone().sub(ra), cd = b.clone().sub(a), k = stretch ? cd.length() / rd.length() : 1; rd.normalize(); cd.normalize();
            const start = rd.clone().applyQuaternion(Q);
            const q = new THREE.Quaternion().setFromUnitVectors(start, cd).multiply(Q);
            const m = M(bone).makeRotationFromQuaternion(q);
            if (k !== 1) { const s = clamp(k, 0.55, 1.5) - 1, e = new THREE.Matrix4().set(1 + s * rd.x * rd.x, s * rd.x * rd.y, s * rd.x * rd.z, 0, s * rd.x * rd.y, 1 + s * rd.y * rd.y, s * rd.y * rd.z, 0, s * rd.x * rd.z, s * rd.y * rd.z, 1 + s * rd.z * rd.z, 0, 0, 0, 0, 1); m.multiply(e); }
            m.setPosition(0, 0, 0); const o = ra.clone().applyMatrix4(m); m.setPosition(a.x - o.x, a.y - o.y, a.z - o.z);
        };
        const qc = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(hc));
        const qh = this.hips.quaternion;
        this.limbs.forEach((L, k) => {
            const arm = L.kind === "arm", Q = arm ? qc : qh;
            seg(3 + k * 2, L.rest[0], L.rest[1], L.sp, L.elbow, Q, !arm);
            seg(4 + k * 2, L.rest[1], L.rest[2], L.elbow, L.tip, Q, !arm);
        });
        const basis = (d) => { const u = new THREE.Vector3(0, 1, 0).addScaledVector(d, -d.y).normalize(); return new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(d, u), u, d); };
        for (let i = 0; i < 6; i++) {
            const ra = new THREE.Vector3(...this.tailRest[i]), rd = new THREE.Vector3(...this.tailRest[i + 1]).sub(ra).normalize();
            const a = this.tailBones[i], cd = this.tailBones[i + 1].clone().sub(a).normalize();
            const m = M(11 + i).multiplyMatrices(basis(cd), basis(rd).transpose());
            const o = ra.applyMatrix4(m); m.setPosition(a.x - o.x, a.y - o.y, a.z - o.z);
        }
        for (const b of B) b.matrixWorldNeedsUpdate = true;
        this.touchLimbs.forEach(([a, b], i) => {
            const L = this.limbs[i];
            a.position.lerpVectors(L.sp, L.elbow, 0.8);
            b.position.lerpVectors(L.elbow, L.tip, 0.6);
        });
        this.touchTail.forEach((t, i) => t.position.copy(this.tailBones[i + 1]));
    }

    mesh(geo, mat, part, parent, shadow = true) {
        const m = new THREE.Mesh(geo, mat);
        m.userData.part = part;
        m.castShadow = shadow;
        parent.add(m);
        return m;
    }

    buildBody() {}

    buildHead() {
        // Occhi: affondati, quasi tutto iride, più chiari in basso, due riflessi uguali.
        const R = A.eye.radius;
        const eg = new THREE.SphereGeometry(R, 32, 24);
        const ep = eg.attributes.position;
        eg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(ep.count * 3), 3));
        this.eyeGeo = eg;
        const bigShine = new THREE.SphereGeometry(R * 0.27, 12, 8);
        const smallShine = new THREE.SphereGeometry(R * 0.12, 8, 6);
        const arcGeo = new THREE.TorusGeometry(R * 0.78, 0.012, 6, 18, Math.PI);
        this.eyes = [];
        for (const s of [1, -1]) {
            const [ex, ey] = A.eye.position;
            const fz = faceZ(ex, ey - HC[1]);
            const ez = fz - R * 0.5;
            const lid = new THREE.Group();
            lid.position.set(s * ex, ey - HC[1], ez);
            const ball = this.mesh(eg, this.eyeMat, "head", lid);
            const shine1 = this.mesh(bigShine, this.shineMat, "head", lid, false);
            shine1.position.set(-0.32, 0.5, 0.8).normalize().multiplyScalar(R * 0.97);
            const shine2 = this.mesh(smallShine, this.shineMat, "head", lid, false);
            shine2.position.set(0.42, -0.42, 0.8).normalize().multiplyScalar(R * 0.99);
            const rim = this.mesh(new THREE.TorusGeometry(R * 0.9, 0.0085, 6, 28), this.lidMat, "head", this.head, false);
            const nn0 = faceNormal(s * ex, ey - HC[1], new THREE.Vector3());
            rim.position.set(s * ex, ey - HC[1], ez).addScaledVector(nn0, R * 0.44);
            rim.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nn0);
            this.rims = this.rims || []; this.rims.push(rim);
            // Occhi chiusi: arco (∩ felice, ∪ nel sonno).
            const arc = this.mesh(arcGeo, this.lineMat, "head", this.head, false);
            arc.position.set(s * ex, ey - HC[1] - 0.012, ez).addScaledVector(nn0, R * 0.6);
            arc.userData.q = rim.quaternion.clone();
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
                const m = this.mesh(gillGeometry(L, s, this.low ? 24 : G.filaments), this.gillMat, "head", pivot);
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
        const foot = handGeometry(5);
        foot.scale(1.3, 1.15, 1.3);
        this.footGeo = foot;
        this.limbs = [];
        for (const s of [1, -1]) {
            // Braccio: spalla (±0.20, 0.86, 0.04), 0.42 fino al polso + 0.12 di mano.
            const handMesh = this.mesh(hand, this.skin, "limb", this.root);
            this.limbs.push({
                kind: "arm", s, end: handMesh,
                anchor: new THREE.Vector3(s * A.arm.shoulder[0], A.arm.shoulder[1] - CHEST_Y, A.arm.shoulder[2]),
                inner: new THREE.Vector3(s * 0.08, A.arm.shoulder[1] - CHEST_Y + 0.02, 0.0),
                l1: A.arm.length / 2, l2: A.arm.length / 2 + 0.05,
                r: A.arm.radius, key: s > 0 ? "handL" : "handR",
                pole: new THREE.Vector3(s * 0.75, -0.55, -0.35).normalize(),
                elbow: new THREE.Vector3(), tip: new THREE.Vector3(), sp: new THREE.Vector3(), spIn: new THREE.Vector3(),
            });
            // Gamba: corta e tozza, anca (±0.15, 0.24, 0.02).
            const footMesh = this.mesh(foot, this.skin, "limb", this.root);
            this.limbs.push({
                kind: "leg", s, end: footMesh,
                anchor: new THREE.Vector3(s * A.leg.hip[0], A.leg.hip[1] - HIPS_Y, A.leg.hip[2]),
                inner: new THREE.Vector3(s * 0.08, A.leg.hip[1] - HIPS_Y + 0.08, 0.0),
                l1: A.leg.length / 2, l2: A.leg.length / 2,
                r: A.leg.radius, key: s > 0 ? "footL" : "footR",
                pole: new THREE.Vector3(s * 0.3, 0.1, 1).normalize(),
                elbow: new THREE.Vector3(), tip: new THREE.Vector3(), sp: new THREE.Vector3(), spIn: new THREE.Vector3(),
            });
        }
    }

    buildTail() {
        // Coda: 6 ossa lungo una curva a S, raggio da 0.17 a 0.02; pinna a nastro sulla stessa curva.
        this.tailN = this.low ? 34 : 46;
        this.tail = {
            rings: this.tailN,
            centers: Array.from({ length: this.tailN }, () => new THREE.Vector3()),
            radii: new Float32Array(this.tailN),
        };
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
        const fa = new Float32Array(n * 4 * 2);
        for (let i = 0; i < n * 4; i++) { fa[i * 2] = Math.floor(i / 4) / (n - 1); fa[i * 2 + 1] = i % 2; }
        g.setAttribute("aFin", new THREE.BufferAttribute(fa, 2));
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

        {
            const pos = this.skinMesh.geometry.attributes.position, col = this.skinMesh.geometry.attributes.color;
            for (let i = 0; i < pos.count; i++) {
                const x = Math.abs(pos.getX(i)), y = pos.getY(i), z = pos.getZ(i), h = y - HC[1], H = this.skinTint.head[i];
                const chin = smoothstep(-0.1, -0.3, h) * smoothstep(-0.05, 0.2, z) * H;
                const belly = smoothstep(0.05, 0.2, z) * smoothstep(0.24, 0.4, y) * (1 - smoothstep(0.7, 0.95, y));
                const cheek = Math.exp(-((x - 0.345) ** 2 + (h + 0.095) ** 2) / 0.0085) * smoothstep(0.05, 0.2, z) * 0.75 * H;
                const root = Math.exp(-((x - 0.47) ** 2 + (h - 0.02) ** 2 + (z + 0.06) ** 2) / 0.014) * 0.7 * H;
                _c.copy(P.skin).lerp(P.belly, Math.max(chin, belly) * 0.7).lerp(P.blush, Math.max(cheek, root, this.skinTint.ext[i], belly * 0.14));
                mottle(_c, pos, i, P); write(col, i, _c);
            }
            col.needsUpdate = true;
        }

        for (const geo of [this.handGeo, this.footGeo]) {
            const col = geo.attributes.color;
            const tint = geo.attributes.tint;
            for (let i = 0; i < col.count; i++) write(col, i, _c.copy(P.skin).lerp(P.blush, 0.12 + 0.6 * tint.getX(i)));
            col.needsUpdate = true;
        }

        for (const pivot of this.gills) {
            const geo = pivot.children[0].geometry;
            const col = geo.attributes.color;
            const tint = geo.attributes.tint;
            for (let i = 0; i < col.count; i++) write(col, i, gillColor(P, tint.getX(i)));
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
            const xx = ep.getX(i) / A.eye.radius, zz = ep.getZ(i) / A.eye.radius;
            const ang = Math.acos(clamp(zz, -1, 1)), az = Math.atan2(y, xx);
            const iris = smoothstep(0.42, 0.56, ang) * (1 - smoothstep(0.95, 1.2, ang));
            const fib = 0.88 + 0.12 * Math.sin(az * 24);
            _c.copy(P.eye).multiplyScalar(0.35).lerp(_c2.copy(P.eye).lerp(P.eyeGlow, 0.35 + 0.65 * smoothstep(0.5, -0.8, y)).multiplyScalar(fib * 1.5), iris);
            write(ec, i, _c);
        }
        ec.needsUpdate = true;
        this.lidMat.color.copy(P.skin).lerp(P.mouthLine, 0.55);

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
        return this.hips.localToWorld(out.set(0, A.spine[3][1] - HIPS_Y, 0.27));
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
            // Tra le mani il boccone si rimpicciolisce un po', così non copre il muso.
            item.scale.setScalar(Math.max(0.01, (o.scale0 ?? 1) * (1 - 0.3 * grab) * (1 - bites / 3.2)));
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

        this.updateFace(F, dt, time, motion);
        this.updateGills(F, time, motion);
        this.updateLimbs(F);
        this.updateTail(F, time, motion);
        this.updateSkin(F);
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
            if (showArc) e.arc.quaternion.copy(e.arc.userData.q).multiply(_q.setFromAxisAngle(_v.set(0, 0, 1), F.sleepEyes > F.happyEyes ? Math.PI : 0));
        }
        for (const rm of this.rims) { rm.visible = !showArc; rm.scale.set(F.eyeScale, Math.max(0.1, open) * F.eyeScale, 1); }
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
                put(f.array, i * 6, t * hw, top(t), 0.009);
                put(f.array, i * 6 + 3, t * hw, bot(t), 0.009);
            }
            f.needsUpdate = true;
            const tg = this.tongue.geometry.attributes.position;
            const tc = this.tongue.userData.cols;
            for (let i = 0; i <= tc; i++) {
                const t = (-1 + (2 * i) / tc) * 0.52;
                const lo = bot(t) + 0.004;
                const h = (top(t) - bot(t)) * 0.52 * Math.sqrt(Math.max(0, 1 - (t / 0.52) ** 2));
                put(tg.array, i * 6, t * hw, lo + h, 0.013);
                put(tg.array, i * 6 + 3, t * hw, lo, 0.013);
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
                tube.centers[i].set(x, y, faceZ(x, y) + 0.009);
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
            let dir;
            if (L.kind === "arm") {
                solveIK(L.sp, target.clone(), L.l1, L.l2, L.pole, L.elbow, L.tip);
                dir = _v2.subVectors(L.tip, L.elbow).normalize();
            } else {
                // Gamba corta: due ossa dall'anca alla caviglia, il ginocchio è appena accennato.
                const ankle = L.tip.copy(target).add(_v3.set(0, 0.03, -0.035));
                L.elbow.copy(L.sp).lerp(ankle, 0.5).add(_v3.set(L.s * 0.02, 0, 0.05));
            }

            // Mano / piede: dita in avanti, dorso in alto.
            const end = L.end;
            if (L.kind === "arm") {
                end.position.copy(L.tip).addScaledVector(dir, 0.012);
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
        const restYaw = [0.05, 0.25, 0.7, 0.95, 0.55, -0.1];
        const curlYaw = [0.25, 0.95, 1.6, 2.2, 2.7, 3.05];
        const restPitch = REST_PITCH;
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
            let r = lerp(r0, r1, t ** 0.62);
            if (t > 0.9) r *= Math.sqrt(Math.max(0, 1 - (t - 0.9) / 0.1)) * 0.6 + 0.4 * (1 - (t - 0.9) / 0.1);
            tube.radii[i] = r;
            // Appoggiata a terra: mai sotto il pavimento.
            tube.centers[i].y = Math.max(tube.centers[i].y, r * 0.92 + 0.005);
        }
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
            const [y, bz] = this.finBack ? this.finBack[i] : [0.5, -0.2];
            const z = bz + 0.02;
            inner.set(0, y - HIPS_Y, z).applyMatrix4(this.hips.matrix);
            up.set(0, 0.25, -1).transformDirection(this.hips.matrix);
            const h = 0.004 + 0.05 * smoothstep(0, 1, u);
            outer.copy(inner).addScaledVector(up, h);
            side.set(1, 0, 0).transformDirection(this.hips.matrix);
            put(inner, side);
            put(outer, side);
            put(inner, side);
            put(inner, side);
        }
        const T = new THREE.Vector3(), jIn = inner.clone(), jOut = outer.clone();
        for (let i = 0; i < tube.rings; i++) {
            const t = i / (tube.rings - 1);
            const c = tube.centers[i];
            const r = tube.radii[i];
            T.subVectors(tube.centers[Math.min(tube.rings - 1, i + 1)], tube.centers[Math.max(0, i - 1)]).normalize();
            up.set(0, 1, 0).addScaledVector(T, -T.y).normalize();
            side.crossVectors(T, up);
            let h;
            if (t < peak) h = 0.085 + (H - 0.085) * smoothstep(0, 1, t / peak);
            else h = H * Math.sqrt(Math.max(0, 1 - ((t - peak) / (1 - peak)) ** 2.2));
            inner.copy(c).addScaledVector(up, r * 0.7);
            outer.copy(c).addScaledVector(up, r * 0.7 + h);
            if (t < 0.24) { const j = 1 - smoothstep(0.02, 0.24, t); inner.lerp(jIn, j); outer.lerp(jOut, j); }
            put(inner, side);
            put(outer, side);
            h *= 1 + 0.035 * Math.sin(t * 38);
            const hl = h * 0.75 * smoothstep(0.12, 0.6, t);
            inner.copy(c).addScaledVector(up, -r * 0.7);
            outer.copy(c).addScaledVector(up, -(r + hl));
            outer.y = Math.max(outer.y, 0.006);
            put(inner, side);
            put(outer, side);
        }
        this.finMesh.geometry.attributes.position.needsUpdate = true;
        this.finMesh.geometry.attributes.normal.needsUpdate = true;
    }
}
