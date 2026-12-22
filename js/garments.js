// Sartoria: i pezzi con cui si costruiscono i costumi.
// - suit: tuta ricavata dalla pelle stessa, quindi la segue in ogni posa senza farsi bucare;
// - skirt e onBody: gonne, bottoni e fibbie legati alle stesse ossa;
// - boots, cuff, collar, cape: pezzi rigidi agganciati a piedi, polsi e petto.
import * as THREE from "three";
import { cone, smin, surfaceNets } from "./organic.js";
import { bodyPoint, bellySoftness, chestShare } from "./body-surface.js";
import { smoothstep } from "./noise.js";
import { SpringPoint } from "./springs.js";

const BONES = { hips: 0, chest: 1, thighL: 5, thighR: 9 };
const COLLAR_Y = 0.18; // base del collo, dal perno del petto
const NECK = { x: 0.285, z: 0.222, back: -0.02 }; // semiassi del collo vestito
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// --- Materiali ------------------------------------------------------------------------
/** Colore esadecimale → vec3 GLSL (lineare). */
export const rgb = (hex) => `vec3(${new THREE.Color(hex).toArray().map((v) => v.toFixed(4)).join(", ")})`;

const FABRIC = { roughness: 0.82, sheen: 0.55, sheenRoughness: 0.6 };
const sheenOf = (color) => new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.4);

export const fabric = (color, extra = {}) => new THREE.MeshPhysicalMaterial({ color, sheenColor: sheenOf(color), side: THREE.DoubleSide, ...FABRIC, ...extra });
export const leather = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.35, side: THREE.DoubleSide });
export const metal = (color = "#d9a441") => new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness: 0.3 });

const CLOTH_VERTEX = /* glsl */ `
    attribute float aCover;
    attribute vec4 aPart; // braccio (quota, posizione), coda (quota, posizione)
    attribute vec2 aSoft;
    uniform vec3 uJiggleBody;
    varying vec3 vRest;
    varying vec4 vPart;
    varying float vCover;
`;
const CLOTH_FRAGMENT = /* glsl */ `
    varying vec3 vRest;
    varying vec4 vPart;
    varying float vCover;
    float band(float x, float a, float b) { float w = fwidth(x) + 1e-4; return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
    float stripes(float x, float size) { float s = abs(fract(x / size) - 0.5) * 2.0; float w = fwidth(x / size) * 2.0 + 1e-4; return smoothstep(0.5 - w, 0.5 + w, s); }
    float dots(vec2 p, float size, float r) { vec2 q = p / size; q.x += 0.5 * mod(floor(q.y), 2.0); float d = length(fract(q) - 0.5); float w = fwidth(d) + 1e-4; return 1.0 - smoothstep(r - w, r + w, d); }
`;

/**
 * Stoffa disegnata nello shader: `pattern` è GLSL che cambia `c` usando p (punto a riposo),
 * arm e tail (0–1 = quota, .y = posizione lungo braccio o coda) e cover (distanza dall'orlo).
 */
function clothMaterial({ color, pattern = "", trim = null, trimWidth = 0.02, lift = 0, finish = {} }, body) {
    const mat = new THREE.MeshPhysicalMaterial({ color, sheenColor: sheenOf(color), side: THREE.DoubleSide, ...FABRIC, ...finish });
    mat.onBeforeCompile = (sh) => {
        sh.uniforms.uJiggleBody = body.jiggle;
        sh.vertexShader = CLOTH_VERTEX + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
            vRest = position;
            vPart = aPart;
            vCover = aCover;
            transformed += objectNormal * ${lift.toFixed(4)} * smoothstep(-0.01, 0.03, aCover) + uJiggleBody * aSoft.x;`);
        sh.fragmentShader = CLOTH_FRAGMENT + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
            if (vCover < 0.0) discard;
            {
                vec3 p = vRest;
                vec2 arm = vPart.xy, tail = vPart.zw;
                float cover = vCover;
                vec3 c = diffuseColor.rgb;
                ${pattern}
                ${trim ? `c = mix(c, ${rgb(trim)}, 1.0 - smoothstep(${trimWidth.toFixed(4)} - fwidth(cover), ${trimWidth.toFixed(4)} + fwidth(cover), cover));` : ""}
                // Trama del tessuto: sparisce da lontano, dove farebbe effetto moiré.
                float fine = 1.0 - smoothstep(0.2, 0.7, fwidth(p.y) * 160.0);
                c *= 1.0 + 0.07 * fine * sin(p.x * 420.0) * sin(p.y * 420.0);
                diffuseColor.rgb = c;
            }`);
    };
    mat.customProgramCacheKey = () => `cloth|${lift}|${trim}|${trimWidth}|${pattern}`;
    return mat;
}

// --- Pezzi legati alle ossa --------------------------------------------------------------
function skinnedMesh(geo, mat, body) {
    const m = new THREE.SkinnedMesh(geo, mat);
    m.bind(body.skeleton, new THREE.Matrix4());
    m.frustumCulled = false;
    m.raycast = () => {};
    return m;
}

/**
 * Tuta: i triangoli della pelle coperti dal vestito, gonfiati di `lift`.
 * neck = altezza del colletto; arm = 2 al polso, 1 al gomito; tail = quante ossa della coda copre.
 */
export function suit({ neck = 0.93, arm = 1.8, tail = 0.8, lift = 0.018, ...look }, body) {
    const { geometry, regions } = body;
    const src = geometry.attributes;
    const n = src.position.count;
    const cover = new Float32Array(n);
    const mix = (limit, share) => 1 + (limit - 1) * smoothstep(0, 0.35, share);
    for (let i = 0; i < n; i++) {
        const r = regions[i];
        cover[i] = Math.min(neck - src.position.getY(i), (0.45 - r.head) * 0.2, mix((arm - r.armU) * 0.22, r.arm), mix((tail - r.tailU) * 0.39, r.tail));
    }
    // Si tengono solo i triangoli coperti almeno in parte.
    const remap = new Map();
    const index = [];
    const all = geometry.index.array;
    for (let t = 0; t < all.length; t += 3) {
        if (cover[all[t]] < 0 && cover[all[t + 1]] < 0 && cover[all[t + 2]] < 0) continue;
        for (let k = 0; k < 3; k++) {
            if (!remap.has(all[t + k])) remap.set(all[t + k], remap.size);
            index.push(remap.get(all[t + k]));
        }
    }
    const kept = [...remap.keys()];
    const geo = new THREE.BufferGeometry();
    for (const name of ["position", "normal", "skinIndex", "skinWeight", "aSoft"]) {
        const { array, itemSize } = src[name];
        const out = new array.constructor(kept.length * itemSize);
        kept.forEach((v, i) => { for (let c = 0; c < itemSize; c++) out[i * itemSize + c] = array[v * itemSize + c]; });
        geo.setAttribute(name, new THREE.BufferAttribute(out, itemSize));
    }
    geo.setAttribute("aCover", new THREE.Float32BufferAttribute(kept.map((v) => cover[v]), 1));
    geo.setAttribute("aPart", new THREE.Float32BufferAttribute(kept.flatMap((v) => [regions[v].arm, regions[v].armU, regions[v].tail, regions[v].tailU]), 4));
    geo.setIndex(index);
    return skinnedMesh(geo, clothMaterial({ lift, ...look }, body), body);
}

/** Lega una geometria già in posizione di riposo alle ossa: weights(x, y, z) → [[osso, peso], …]. */
function rigToBody(geo, mat, body, weights, softAt = null) {
    const { position } = geo.attributes;
    const n = position.count;
    const skinIndex = new Uint16Array(n * 4);
    const skinWeight = new Float32Array(n * 4);
    const soft = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
        const p = [position.getX(i), position.getY(i), position.getZ(i)];
        weights(...p).forEach(([bone, w], k) => {
            skinIndex[i * 4 + k] = bone;
            skinWeight[i * 4 + k] = w;
        });
        soft[i * 2] = softAt ?? bellySoftness(...p);
    }
    geo.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndex, 4));
    geo.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeight, 4));
    geo.setAttribute("aSoft", new THREE.BufferAttribute(soft, 2));
    geo.setAttribute("aPart", new THREE.BufferAttribute(new Float32Array(n * 4), 4));
    if (!geo.attributes.aCover) geo.setAttribute("aCover", new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
    return skinnedMesh(geo, clothMaterial(mat, body), body);
}

/** Applica un oggetto rigido sul busto (bottoni, fibbie, stelle): segue pelle e pancia. */
export function onBody(geo, look, { angle = 0, y, lift = 0.02, spin = 0 }, body) {
    const at = bodyPoint(angle, y, lift);
    const e = 0.02;
    const du = bodyPoint(angle + e, y, lift).sub(bodyPoint(angle - e, y, lift));
    const dv = bodyPoint(angle, y + e, lift).sub(bodyPoint(angle, y - e, lift));
    const normal = du.cross(dv).normalize();
    const up = dv.normalize();
    const right = new THREE.Vector3().crossVectors(up, normal);
    const g = geo.clone().rotateZ(spin).applyMatrix4(new THREE.Matrix4().makeBasis(right, up, normal).setPosition(at));
    const chest = chestShare(y);
    return rigToBody(g, look, body, () => [[BONES.chest, chest], [BONES.hips, 1 - chest]], bellySoftness(at.x, at.y, at.z));
}

/** Gonna o falde: cono morbido attorno ai fianchi, aperto di `gap` radianti attorno a `open`. */
export function skirt({ top = 0.46, bottom = 0.16, flare = 0.1, gap = 1.0, open = Math.PI, folds = 9, ...look }, body) {
    const geo = gridGeometry(72, 10, (u, v) => {
        const a = open + gap / 2 + u * (Math.PI * 2 - gap);
        const y = top + (bottom - top) * v;
        const r = bodyPoint(a, Math.max(y, 0.38), 0.026);
        const out = 1 + (flare / 0.29) * v * (1 + 0.16 * Math.sin(a * folds)) ;
        return V(r.x * out, y, r.z * out);
    });
    const hem = geo.attributes.uv;
    const width = Math.PI * 2 * 0.3;
    geo.setAttribute("aCover", new THREE.Float32BufferAttribute(Array.from({ length: hem.count }, (_, i) =>
        Math.min((1 - hem.getY(i)) * (top - bottom), gap > 0 ? Math.min(hem.getX(i), 1 - hem.getX(i)) * width : 1) + 0.001), 1));
    return rigToBody(geo, look, body, (x, y) => {
        const leg = 0.75 * smoothstep(top - 0.04, bottom + 0.04, y);
        const left = smoothstep(-0.12, 0.12, x);
        return [[BONES.hips, 1 - leg], [BONES.thighL, leg * left], [BONES.thighR, leg * (1 - left)]];
    });
}

// --- Pezzi rigidi ---------------------------------------------------------------------------
export function mesh(geo, mat, at = [0, 0, 0], rot = [0, 0, 0]) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...at);
    m.rotation.set(...rot);
    return m;
}

export function group(...children) {
    const g = new THREE.Group();
    g.add(...children);
    return g;
}

/** Griglia (u, v) → punto, come geometria con normali. */
export function gridGeometry(cols, rows, at) {
    const pos = [];
    const uv = [];
    const idx = [];
    for (let j = 0; j <= rows; j++) {
        for (let i = 0; i <= cols; i++) {
            pos.push(...at(i / cols, j / rows).toArray());
            uv.push(i / cols, j / rows);
            if (i === cols || j === rows) continue;
            const a = j * (cols + 1) + i;
            idx.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
}

/** Solido di rotazione morbido da coppie [raggio, altezza]. */
export const lathe = (points) => new THREE.LatheGeometry(new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(points.length * 6), 40);

export function starGeometry(r, depth = 0.012) {
    const shape = new THREE.Shape();
    for (let i = 0; i <= 10; i++) {
        const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        const d = i % 2 ? r * 0.45 : r;
        shape[i ? "lineTo" : "moveTo"](Math.cos(a) * d, Math.sin(a) * d);
    }
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 });
}

export const buttonGeometry = (r = 0.02) => new THREE.SphereGeometry(r, 16, 10).scale(1, 1, 0.5);

/** Fibbia rettangolare con il foro in mezzo. */
export function buckleGeometry(w = 0.075, h = 0.06) {
    const box = (x, y) => [[-x, -y], [x, -y], [x, y], [-x, y]].map(([a, b]) => new THREE.Vector2(a, b));
    const shape = new THREE.Shape(box(w, h));
    shape.holes.push(new THREE.Path(box(w * 0.62, h * 0.55)));
    return new THREE.ExtrudeGeometry(shape, { depth: 0.01, bevelEnabled: true, bevelSize: 0.007, bevelThickness: 0.007, bevelSegments: 2 });
}

/** Stivale o scarpa: suola piatta, punta tonda, gambale fino a `height`. curl = punta all'insù. */
export function boot({ color, sole = "#2a1c18", height = 0.17, curl = 0, trim = null }) {
    const FLOOR = -0.033;
    const field = (p) => {
        const q = [p[0] / 1.35, p[1], p[2]];
        let d = cone(q, [0, 0.03, 0], [0, 0.022, 0.12], 0.078, 0.078);
        d = smin(d, cone(p, [0, 0.03, -0.03], [0, height, -0.045], 0.088, 0.086), 0.05);
        if (curl) d = smin(d, cone(p, [0, 0.02, 0.17], [0, 0.05 + curl, 0.27], 0.05, 0.012), 0.05);
        return Math.max(d, FLOOR - p[1], p[1] - height);
    };
    const geo = surfaceNets(field, [-0.16, -0.06, -0.17], [0.16, height + 0.03, curl ? 0.32 : 0.24], 0.013);
    const { position } = geo.attributes;
    const [main, bottom] = [new THREE.Color(color), new THREE.Color(sole)];
    geo.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: position.count }, (_, i) =>
        (position.getY(i) < FLOOR + 0.02 ? bottom : main).toArray()).flat(), 3));
    const g = group(mesh(geo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3 })));
    if (trim) g.add(mesh(new THREE.TorusGeometry(0.088, 0.016, 10, 32), fabric(trim), [0, height - 0.012, -0.045], [Math.PI / 2, 0, 0]));
    return g;
}

/** Polsino attorno al polso; flare > 0 = manica a campana. */
export function cuff({ color, flare = 0, length = 0.05, trim = null }) {
    const r = 0.056;
    const profile = [[r, -0.04 - length], [r + flare * 0.4, -0.04 - length * 0.4], [r + 0.004 + flare, -0.03]];
    const geo = lathe(profile).rotateX(Math.PI / 2);
    const g = group(mesh(geo, fabric(color)));
    g.add(mesh(new THREE.TorusGeometry(r + 0.004 + flare, 0.009, 8, 32), fabric(trim ?? color), [0, 0, -0.03]));
    return g;
}

/** Colletto morbido attorno al collo. */
export function collar(color, thickness = 0.04, y = COLLAR_Y) {
    const ring = Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2;
        return V(Math.sin(a) * NECK.x, y, Math.cos(a) * NECK.z + NECK.back);
    });
    return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring, true), 64, thickness, 12, true), fabric(color));
}

/** Papillon: due falde e un nodo sotto il mento. */
export function bow(color, size = 1, knot = color) {
    const wing = new THREE.SphereGeometry(0.085 * size, 20, 14);
    const wings = [-1, 1].map((s) => {
        const w = mesh(wing, fabric(color), [s * 0.085 * size, 0, 0], [0, 0, s * 0.25]);
        w.scale.set(1, 0.7, 0.4);
        return w;
    });
    const g = group(...wings, mesh(new THREE.SphereGeometry(0.036 * size, 16, 12), fabric(knot), [0, 0, 0.02]));
    g.position.set(0, COLLAR_Y - 0.03, 0.255);
    return g;
}

/** Mantella: aperta davanti, segue il petto in ritardo e si gonfia quando si muove. */
export function cape({ color, lining = color, length = 0.46 }) {
    const COLS = 24;
    const ROWS = 10;
    const rest = (u, v, inset = 0) => {
        const a = Math.PI + (u - 0.5) * 2.7;
        const fold = 1 + 0.05 * v * Math.sin(u * Math.PI * 9);
        const x = (NECK.x + 0.02 + 0.1 * Math.sqrt(v) - inset) * fold;
        const z = (NECK.z + 0.02 + 0.17 * v - inset) * fold;
        return V(Math.sin(a) * x, COLLAR_Y - length * v, Math.cos(a) * z + NECK.back);
    };
    const layers = [[color, 0], [lining, 0.008]].map(([c, inset]) => {
        const geo = gridGeometry(COLS, ROWS, (u, v) => rest(u, v, inset));
        return { geo, base: geo.attributes.position.array.slice(), object: mesh(geo, fabric(c)) };
    });
    const spring = new SpringPoint(1.5, 0.25, 0.5);
    const at = new THREE.Vector3();
    return {
        object: group(...layers.map((l) => l.object), collar(lining, 0.03), mesh(new THREE.SphereGeometry(0.035, 16, 12), metal(), [0, COLLAR_Y, 0.235])),
        update(axo, dt, motion) {
            const lag = axo.toLocal(spring.step(axo.chest.getWorldPosition(at), dt), motion);
            for (const { geo, base } of layers) {
                const p = geo.attributes.position;
                for (let i = 0; i < p.count; i++) {
                    const swing = (Math.floor(i / (COLS + 1)) / ROWS) ** 2;
                    // In avanti si ferma subito: non deve entrare nella schiena.
                    p.setXYZ(i, base[i * 3] + lag.x * swing, base[i * 3 + 1] + Math.max(0, -lag.z) * swing * 0.4, base[i * 3 + 2] + Math.min(0.02, lag.z) * swing * 1.4);
                }
                p.needsUpdate = true;
                geo.computeVertexNormals();
            }
        },
    };
}
