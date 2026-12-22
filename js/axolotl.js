// Axolotl procedurale: corpo continuo deformato lungo una spina dorsale,
// branchie piumate, zampe con dita, occhi lucidi e pelle squamata.
import * as THREE from "three";
import { MORPHS, createScaleMaps, createSkinColor, createEyeTexture, vToPhi } from "./textures.js";
import { enhance } from "./shaders.js";
import { smoothstep, clamp } from "./noise.js";

const LENGTH = 6.4;
const U_SEG = 260;
const V_SEG = 64;
const PIVOT_U = 0.26;
const COIL_U = 0.215; // da qui in poi, da seduto, il corpo si avvolge a spirale
const HEAD_U = 0.054;

// u, mezza larghezza, mezza altezza, pinna dorsale, pinna ventrale, offset verticale
// Proporzioni da cartone: testa grande e tonda, collo stretto, corpo lungo e affusolato,
// coda che finisce in una paletta arrotondata (pinna dorsale e ventrale più alte in fondo).
const KEYS = [
    [0.0, 0.27, 0.19, 0, 0, 0.0],
    [0.025, 0.35, 0.245, 0, 0, 0.012],
    [0.054, 0.38, 0.27, 0, 0, 0.02],
    [0.083, 0.35, 0.255, 0, 0, 0.018],
    [0.111, 0.215, 0.19, 0, 0, 0.006],
    [0.144, 0.2, 0.19, 0, 0, 0.0],
    [0.208, 0.235, 0.225, 0.004, 0, 0.0],
    [0.288, 0.225, 0.215, 0.015, 0, 0.0],
    [0.374, 0.18, 0.18, 0.03, 0.01, 0.0],
    [0.46, 0.15, 0.155, 0.05, 0.02, 0.0],
    [0.58, 0.11, 0.12, 0.09, 0.06, 0.0],
    [0.7, 0.08, 0.095, 0.13, 0.09, 0.0],
    [0.82, 0.055, 0.075, 0.17, 0.12, 0.0],
    [0.9, 0.04, 0.06, 0.2, 0.15, 0.0],
    [0.95, 0.026, 0.045, 0.19, 0.14, 0.0],
    [0.985, 0.012, 0.022, 0.1, 0.07, 0.0],
    [1.0, 0.0, 0.0, 0.0, 0.0, 0.0],
];

/** Interpolazione di Hermite (Catmull-Rom non uniforme) del profilo. */
function sampleProfile(u) {
    let k = 0;
    while (k < KEYS.length - 2 && KEYS[k + 1][0] < u) k++;
    const a = KEYS[k];
    const b = KEYS[k + 1];
    const pa = KEYS[Math.max(0, k - 1)];
    const pb = KEYS[Math.min(KEYS.length - 1, k + 2)];
    const h = b[0] - a[0];
    const t = (u - a[0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const out = [];
    for (let c = 1; c < 6; c++) {
        const m0 = ((b[c] - pa[c]) / (b[0] - pa[0] || 1)) * h;
        const m1 = ((pb[c] - a[c]) / (pb[0] - a[0] || 1)) * h;
        out.push(
            (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * m0 +
            (-2 * t3 + 3 * t2) * b[c] + (t3 - t2) * m1,
        );
    }
    // Muso arrotondato: calotta ellittica nei primi centimetri.
    const cap = Math.sqrt(Math.max(0, 1 - (1 - Math.min(u / 0.075, 1)) ** 2));
    return { w: Math.max(0, out[0]) * cap, h: Math.max(0, out[1]) * cap, fin: Math.max(0, out[2]), finB: Math.max(0, out[3]), y: out[4] };
}

/** Punto della sezione trasversale: [laterale, verticale]. */
function section(u, phi, p = sampleProfile(u)) {
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const head = 1 - smoothstep(0.08, 0.13, u);
    const e = 0.95 - head * 0.1; // sezioni tonde, testa appena squadrata
    let x = p.w * Math.sign(c) * Math.abs(c) ** e;
    let y = p.h * Math.sign(s) * Math.abs(s) ** e;
    if (s < 0) y *= 0.94 - head * 0.05; // ventre appena appiattito
    const fin = s > 0 ? p.fin : p.finB;
    const as = Math.abs(s);
    y += Math.sign(s) * fin * as ** 14;
    const presence = Math.min(1, fin / 0.04);
    x *= 1 - 0.88 * presence * as ** 6;
    return [x, y + p.y];
}

/** Scrive posizioni e normali di un tubo a raggio variabile (array piatti, anche riusati). */
function writeTube(curve, tubular, radial, radiusFn, pos, nor, uv) {
    const frames = curve.computeFrenetFrames(tubular, false);
    const P = new THREE.Vector3();
    const n = new THREE.Vector3();
    let k = 0;
    for (let j = 0; j <= tubular; j++) {
        const t = j / tubular;
        curve.getPointAt(t, P);
        const N = frames.normals[j];
        const B = frames.binormals[j];
        const r = radiusFn(t);
        for (let i = 0; i <= radial; i++) {
            const v = (i / radial) * Math.PI * 2;
            const sin = Math.sin(v);
            const cos = -Math.cos(v);
            n.set(cos * N.x + sin * B.x, cos * N.y + sin * B.y, cos * N.z + sin * B.z).normalize();
            pos[k * 3] = P.x + r * n.x;
            pos[k * 3 + 1] = P.y + r * n.y;
            pos[k * 3 + 2] = P.z + r * n.z;
            nor[k * 3] = n.x;
            nor[k * 3 + 1] = n.y;
            nor[k * 3 + 2] = n.z;
            if (uv) {
                uv[k * 2] = t;
                uv[k * 2 + 1] = i / radial;
            }
            k++;
        }
    }
}

/** Tubo con raggio variabile lungo una curva. */
export function taperedTube(curve, tubular, radial, radiusFn) {
    const count = (tubular + 1) * (radial + 1);
    const pos = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const idx = [];
    writeTube(curve, tubular, radial, radiusFn, pos, nor, uv);
    for (let j = 1; j <= tubular; j++) {
        for (let i = 1; i <= radial; i++) {
            const a = (radial + 1) * (j - 1) + (i - 1);
            const b = (radial + 1) * j + (i - 1);
            const c = (radial + 1) * j + i;
            const d = (radial + 1) * (j - 1) + i;
            idx.push(a, b, d, b, c, d);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
}

const ARM_TUBULAR = 22;
const ARM_RADIAL = 12;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Axolotl {
    constructor({ morph = "leucistico", quality = "high" } = {}) {
        this.root = new THREE.Group();
        this.root.name = "axolotl";
        this.quality = quality;
        this.morphKey = morph;

        // Stato del movimento (impostato dal controller in update).
        this.velocity = new THREE.Vector3();
        this.speed = 0;
        this.yaw = -Math.PI / 2 + 0.5;
        this.pitch = 0;
        this.roll = 0;
        this.yawRate = 0;
        this.headYaw = 0;
        this.headPitch = 0;
        this.phase = 0;
        this.lunge = 0; // 0..1 scatto per mangiare
        this.wiggle = 0; // scodinzolio di felicità
        this.shake = 0; // "no" con la testa
        this.flush = 0; // branchie arrossate
        this.droop = 0; // tristezza
        this.resting = 0; // appoggiato a terra (zampe piantate)
        this.sit = 0; // 0..1 seduto sulla coda: busto eretto, coda arricciata a terra
        this.curl = 1; // verso in cui si avvolge la spirale da seduto (+1 / -1)
        this.flat = 0; // 0..1 spirale stesa a terra (posa per dormire)
        this.groundOffset = 0.25;
        this.mouthOpen = 0; // 0 chiusa, 1 spalancata // distanza tra l'origine e il punto più basso del corpo

        this.maps = createScaleMaps({ size: quality === "low" ? 256 : 512 });
        this.skinCache = new Map();
        this.buildMaterials();
        this.buildBody();
        this.headMount = new THREE.Object3D();
        this.frontMount = new THREE.Object3D();
        this.rearMount = new THREE.Object3D();
        this.root.add(this.headMount, this.frontMount, this.rearMount);
        this.buildHead();
        this.buildGills();
        this.legs = [];
        for (const side of [1, -1]) {
            this.legs.push(this.buildLeg(this.frontMount, 0.18, side, true));
            this.legs.push(this.buildLeg(this.rearMount, 0.31, side, false));
        }
        this.setMorph(morph);
        this.update(0, 0, 1);
    }

    buildMaterials() {
        this.skin = enhance(new THREE.MeshPhysicalMaterial({
            normalMap: this.maps.normal,
            // Pelle liscia da pupazzo: le scaglie restano solo come leggera grana.
            normalScale: new THREE.Vector2(0.04, 0.04),
            roughness: 0.55,
            metalness: 0,
            clearcoat: 0.5,
            clearcoatRoughness: 0.3,
            sheen: 0.6,
            sheenRoughness: 0.45,
            specularIntensity: 0.7,
            emissive: 0x000000,
        }), { sss: { color: new THREE.Color(1, 0.4, 0.5), strength: 0.5 } });

        const limbNormal = this.maps.normal.clone();
        limbNormal.repeat.set(2, 2);
        this.limb = enhance(new THREE.MeshPhysicalMaterial({
            normalMap: limbNormal,
            normalScale: new THREE.Vector2(0.03, 0.03),
            // Stessa finitura della pelle del corpo, così l'attaccatura non si nota.
            roughness: 0.55,
            clearcoat: 0.5,
            clearcoatRoughness: 0.3,
            sheen: 0.6,
            sheenRoughness: 0.45,
            specularIntensity: 0.7,
        }), { sss: { color: new THREE.Color(1, 0.4, 0.5), strength: 0.5 } });

        this.gillMat = enhance(new THREE.MeshPhysicalMaterial({
            roughness: 0.5,
            clearcoat: 0.35,
            clearcoatRoughness: 0.3,
            sheen: 1,
            sheenRoughness: 0.35,
        }), { sss: { color: new THREE.Color(1, 0.3, 0.4), strength: 0.9 } });

        this.eyeMat = new THREE.MeshPhysicalMaterial({
            roughness: 0.08,
            clearcoat: 1,
            clearcoatRoughness: 0.02,
            specularIntensity: 1,
        });
        this.mouthMat = new THREE.MeshStandardMaterial({ color: 0x6a2f3a, roughness: 0.6 });
    }

    buildBody() {
        const rings = U_SEG + 1;
        const cols = V_SEG + 1;
        const count = rings * cols;
        this.ringU = new Float32Array(rings);
        this.ringTop = new Float32Array(rings);
        this.ringBottom = new Float32Array(rings);
        this.restX = new Float32Array(count);
        this.restY = new Float32Array(count);
        const uv = new Float32Array(count * 2);
        for (let i = 0; i < rings; i++) {
            const u = (i / U_SEG) ** 1.12;
            this.ringU[i] = u;
            const p = sampleProfile(u);
            for (let j = 0; j < cols; j++) {
                const v = j / V_SEG;
                const k = i * cols + j;
                const [x, y] = section(u, vToPhi(v), p);
                this.restX[k] = x;
                this.restY[k] = y;
                this.ringTop[i] = Math.max(this.ringTop[i], y);
                this.ringBottom[i] = Math.min(this.ringBottom[i], y);
                uv[k * 2] = u;
                uv[k * 2 + 1] = v;
            }
        }
        const idx = [];
        for (let i = 0; i < U_SEG; i++) {
            for (let j = 0; j < V_SEG; j++) {
                const a = i * cols + j;
                const b = (i + 1) * cols + j;
                idx.push(a, a + 1, b, b, a + 1, b + 1);
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
        g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.4);

        this.body = new THREE.Mesh(g, this.skin);
        this.body.castShadow = true;
        this.body.receiveShadow = true;
        this.body.frustumCulled = false;
        this.root.add(this.body);

        this.spine = {
            pos: Array.from({ length: rings }, () => new THREE.Vector3()),
            fwd: Array.from({ length: rings }, () => new THREE.Vector3()),
            side: Array.from({ length: rings }, () => new THREE.Vector3()),
            up: Array.from({ length: rings }, () => new THREE.Vector3()),
        };
        this.pivotRing = this.ringIndex(PIVOT_U);
    }

    ringIndex(u) {
        let best = 0;
        for (let i = 0; i < this.ringU.length; i++) {
            if (Math.abs(this.ringU[i] - u) < Math.abs(this.ringU[best] - u)) best = i;
        }
        return best;
    }

    /** Punto della superficie a riposo, nel sistema locale del supporto posto in mountU. */
    restPoint(u, phi, mountU, out = new THREE.Vector3()) {
        const [x, y] = section(u, phi);
        return out.set(-(u - mountU) * LENGTH, y, x);
    }

    buildHead() {
        const m = this.headMount;
        m.userData.u = HEAD_U;
        this.headMount.userData.ring = this.ringIndex(HEAD_U);

        // Occhi: grandi perle lucide da cartone, con un riflesso bianco. Si chiudono
        // schiacciandosi (per sbattere le palpebre e per dormire).
        this.eyes = [];
        this.eyeOpen = 1;
        this.blink = 0;
        const R = 0.085;
        const eyeGeo = new THREE.SphereGeometry(R, 28, 18);
        const shineMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
        const shineGeo = new THREE.SphereGeometry(R * 0.28, 12, 8);
        for (const side of [1, -1]) {
            const phi = side > 0 ? Math.PI / 2 - 0.72 : Math.PI / 2 + 0.72;
            const p = this.restPoint(0.036, phi, HEAD_U);
            // lid: allineato agli assi della testa, si schiaccia in verticale per chiudere l'occhio.
            const lid = new THREE.Group();
            lid.position.copy(p);
            const pivot = new THREE.Group();
            lid.add(pivot);
            const dir = new THREE.Vector3(0.55, p.y - 0.02, p.z).normalize();
            pivot.quaternion.setFromUnitVectors(UP, dir);
            const eye = new THREE.Mesh(eyeGeo, this.eyeMat);
            eye.castShadow = true;
            const shine = new THREE.Mesh(shineGeo, shineMat);
            shine.position.set(0.35, 0.82, 0.35).normalize().multiplyScalar(R * 0.98);
            eye.add(shine);
            pivot.add(eye);
            m.add(lid);
            this.eyes.push(lid);
        }

        // Guance rosa.
        const blushMat = new THREE.MeshBasicMaterial({ color: "#ff7f9a", transparent: true, opacity: 0.45, depthWrite: false });
        const blushGeo = new THREE.CircleGeometry(0.055, 24);
        for (const side of [1, -1]) {
            const phi = side > 0 ? -0.05 : Math.PI + 0.05;
            const p = this.restPoint(0.061, phi, HEAD_U);
            const blush = new THREE.Mesh(blushGeo, blushMat);
            const out = new THREE.Vector3(0.15, 0, side).normalize();
            blush.position.copy(p).addScaledVector(out, 0.006);
            blush.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), out);
            blush.scale.set(1.4, 0.9, 1);
            m.add(blush);
        }

        // Bocca: linea sorridente che corre attorno al muso.
        const pts = [];
        for (let k = -12; k <= 12; k++) {
            const t = k / 12;
            const a = Math.abs(t);
            const u = 0.006 + 0.03 * a ** 1.4;
            // Dal centro sotto il muso (-90°) verso i lati, senza arrivare fino alle guance.
            const sweep = (Math.PI / 2 - 0.55) * smoothstep(0, 0.6, a);
            const phi = -Math.PI / 2 + (t >= 0 ? sweep : -sweep);
            const p = this.restPoint(u, phi, HEAD_U);
            p.y += 0.006 + 0.03 * smoothstep(0.55, 1, a); // angoli all'insù: sorriso
            p.multiply(new THREE.Vector3(1, 0.995, 0.995));
            pts.push(p);
        }
        const mouthCurve = new THREE.CatmullRomCurve3(pts);
        const mouth = new THREE.Mesh(
            taperedTube(mouthCurve, 48, 6, (t) => 0.011 * (0.5 + 0.5 * Math.sin(Math.PI * t))),
            this.mouthMat,
        );
        m.add(mouth);

        // Bocca aperta: una "decalcomania" scura che aderisce alla pelle, dal sorriso verso il
        // mento; si allarga con mouthOpen. Dentro c'è la lingua. (Vertici ricalcolati in updateMouth.)
        const decal = (cols, rows, mat) => {
            const g = new THREE.BufferGeometry();
            g.setAttribute("position", new THREE.BufferAttribute(new Float32Array((cols + 1) * (rows + 1) * 3), 3));
            const idx = [];
            for (let j = 0; j < rows; j++) {
                for (let i = 0; i < cols; i++) {
                    const k = j * (cols + 1) + i;
                    idx.push(k, k + cols + 1, k + 1, k + 1, k + cols + 1, k + cols + 2);
                }
            }
            g.setIndex(idx);
            const mesh = new THREE.Mesh(g, mat);
            mesh.frustumCulled = false;
            mesh.userData = { cols, rows };
            m.add(mesh);
            return mesh;
        };
        const flatMat = (color, offset) => new THREE.MeshBasicMaterial({
            color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: offset, polygonOffsetUnits: offset,
        });
        this.mouthHole = decal(24, 4, flatMat("#4a1020", -2));
        this.tongue = decal(12, 3, flatMat("#ff7f95", -4));
        this.mouthShown = -1;

        // Narici.
        const nostrilGeo = new THREE.SphereGeometry(0.011, 10, 8);
        for (const side of [1, -1]) {
            const phi = side > 0 ? Math.PI / 2 - 0.55 : Math.PI / 2 + 0.55;
            const n = new THREE.Mesh(nostrilGeo, this.mouthMat);
            n.position.copy(this.restPoint(0.0086, phi, HEAD_U));
            n.scale.set(1, 0.6, 1);
            m.add(n);
        }
    }

    /** Punto della bocca: t da un angolo all'altro (-1..1), s dal sorriso (0) verso il mento (1). */
    mouthPoint(t, s, open, out) {
        const a = Math.min(1, Math.abs(t));
        const u0 = 0.006 + 0.03 * a ** 1.4;
        const sweep = (Math.PI / 2 - 0.55) * smoothstep(0, 0.6, a);
        const phi = -Math.PI / 2 + (t >= 0 ? sweep : -sweep);
        const h = open * 0.075 * (1 - a * a) ** 0.7;
        this.restPoint(u0 + 0.002 + s * h, phi, HEAD_U, out);
        out.y += (0.006 + 0.03 * smoothstep(0.55, 1, a)) * (1 - s * 0.6);
        out.y *= 1.012;
        out.z *= 1.012;
        out.x += 0.003;
        return out;
    }

    updateMouth(open) {
        const show = open > 0.03;
        this.mouthHole.visible = this.tongue.visible = show;
        if (!show || Math.abs(open - this.mouthShown) < 0.004) return;
        this.mouthShown = open;
        const fill = (mesh, t0, t1, s0, s1) => {
            const { cols, rows } = mesh.userData;
            const arr = mesh.geometry.attributes.position.array;
            for (let j = 0; j <= rows; j++) {
                for (let i = 0; i <= cols; i++) {
                    this.mouthPoint(t0 + ((t1 - t0) * i) / cols, s0 + ((s1 - s0) * j) / rows, open, _v);
                    const k = (j * (cols + 1) + i) * 3;
                    arr[k] = _v.x;
                    arr[k + 1] = _v.y;
                    arr[k + 2] = _v.z;
                }
            }
            mesh.geometry.attributes.position.needsUpdate = true;
            mesh.geometry.computeBoundingSphere();
        };
        fill(this.mouthHole, -1, 1, 0, 1);
        fill(this.tongue, -0.45, 0.45, 0.5, 0.96);
    }

    buildGills() {
        // Branchie da cartone: tre lobi morbidi per lato, spessi e con la punta tonda.
        this.gills = [];
        const lengths = [0.42, 0.36, 0.3];
        const tipGeo = new THREE.SphereGeometry(1, 16, 12);
        for (const side of [1, -1]) {
            for (let r = 0; r < 3; r++) {
                const u = 0.097 + r * 0.006;
                const phi = Math.PI / 2 - side * (0.5 + r * 0.42);
                const base = this.restPoint(u, phi, HEAD_U);
                const radial = new THREE.Vector3(0, base.y, base.z).normalize();
                const len = lengths[r];
                const lift = r === 0 ? 0.5 : r === 1 ? 0.2 : -0.05;
                const ctrl = [0, 0.35, 0.7, 1].map((k) => new THREE.Vector3(
                    -len * k * 0.55,
                    lift * len * k + Math.sin(k * Math.PI) * 0.03,
                    0,
                ).addScaledVector(radial, len * k * 0.85));
                const curve = new THREE.CatmullRomCurve3(ctrl);
                const ramus = new THREE.Group();
                ramus.position.copy(base).addScaledVector(radial, -0.03);
                // Più sottile alla base, gonfio verso la punta.
                const radius = (t) => 0.034 + 0.026 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.5);
                const lobe = new THREE.Mesh(taperedTube(curve, 24, 12, radius), this.gillMat);
                lobe.castShadow = true;
                const tip = new THREE.Mesh(tipGeo, this.gillMat);
                tip.position.copy(curve.getPointAt(1));
                tip.scale.setScalar(radius(1));
                ramus.add(lobe, tip);
                ramus.userData = { side, r, rest: ramus.quaternion.clone() };
                this.headMount.add(ramus);
                this.gills.push(ramus);
            }
        }
    }

    buildLeg(mount, u, side, front) {
        mount.userData.u = u;
        mount.userData.ring = this.ringIndex(u);
        const phi = side > 0 ? -0.42 : Math.PI + 0.42;
        // Gruppo specchiato per il lato sinistro: le rotazioni restano simmetriche.
        const mirror = new THREE.Group();
        mirror.position.copy(this.restPoint(u, phi, u)).multiplyScalar(0.92);
        mirror.scale.z = side;
        mount.add(mirror);
        const shoulder = new THREE.Group();
        mirror.add(shoulder);

        // Zampe proporzionate al corpo. Braccio e avambraccio sono un unico tubo di pelle,
        // ricalcolato a ogni fotogramma attraverso spalla, gomito e polso: niente giunture
        // visibili, e all'attaccatura si allarga dentro il corpo come un'ascella.
        const s = front ? 1 : 1.15;
        const elbow = new THREE.Group();
        elbow.position.z = 0.17 * s;
        shoulder.add(elbow);
        const wrist = new THREE.Group();
        wrist.position.z = 0.15 * s;
        elbow.add(wrist);
        const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), this.limb);
        palm.scale.set(0.056 * s, 0.024 * s, 0.05 * s);
        palm.position.z = 0.025 * s;
        wrist.add(palm);
        const tipGeo = new THREE.SphereGeometry(0.019 * s, 10, 8);
        const digits = front ? 4 : 5;
        for (let d = 0; d < digits; d++) {
            const a = -0.8 + (1.6 * d) / (digits - 1);
            const len = (0.06 + Math.sin((d / (digits - 1)) * Math.PI) * 0.02) * s;
            const curve = new THREE.QuadraticBezierCurve3(
                new THREE.Vector3(0, 0, 0),
                new THREE.Vector3(Math.sin(a) * len * 0.5, -0.004, Math.cos(a) * len * 0.5),
                new THREE.Vector3(Math.sin(a) * len, -0.012, Math.cos(a) * len),
            );
            const finger = new THREE.Mesh(
                taperedTube(curve, 6, 7, () => 0.013 * s),
                this.limb,
            );
            finger.position.z = 0.03 * s;
            finger.castShadow = true;
            const tip = new THREE.Mesh(tipGeo, this.limb);
            tip.position.copy(curve.getPointAt(1));
            finger.add(tip);
            wrist.add(finger);
        }
        // Punto d'ancoraggio dentro il corpo, verso l'asse della spina.
        const anchor = new THREE.Object3D();
        anchor.position.copy(mirror.position).multiplyScalar(0.5);
        mount.add(anchor);
        const upperMid = new THREE.Object3D();
        upperMid.position.z = 0.085 * s;
        shoulder.add(upperMid);
        const handEnd = new THREE.Object3D();
        handEnd.position.z = 0.02 * s;
        wrist.add(handEnd);
        const arm = new THREE.Mesh(
            taperedTube(new THREE.LineCurve3(new THREE.Vector3(), new THREE.Vector3(0, 0, 0.1)), ARM_TUBULAR, ARM_RADIAL, () => 0.04),
            this.limb,
        );
        arm.castShadow = true;
        arm.frustumCulled = false;
        mount.add(arm);
        const pts = Array.from({ length: 6 }, () => new THREE.Vector3());
        const radius = (t) => {
            // Largo e morbido all'attaccatura, poi si assottiglia fino al polso.
            const root = 1 - smoothstep(0, 0.28, t);
            return s * this.legScale(front) * (0.041 - 0.009 * t + root * root * 0.05);
        };
        return {
            shoulder, elbow, wrist, side, front, phase: front ? 0 : Math.PI, seed: (front ? 1.7 : 4.1) + side * 2.3,
            mount, arm, pts, joints: [anchor, shoulder, upperMid, elbow, wrist, handEnd], curve: new THREE.CatmullRomCurve3(pts), radius,
        };
    }

    /** Da seduto le zampe dietro, finite sulla spirale, si ritirano contro il corpo. */
    legScale(front) {
        return front ? 1 : 1 - 0.75 * smoothstep(0.3, 0.9, this.sit);
    }

    setMorph(key) {
        const m = MORPHS[key];
        this.morphKey = key;
        if (!this.skinCache.has(key)) this.skinCache.set(key, createSkinColor(key));
        const map = this.skinCache.get(key);
        this.skin.map = map;
        this.skin.sheenColor.set(m.sheen);
        this.skin.iridescence = m.iridescence;
        this.skin.iridescenceIOR = 1.35;
        this.skin.userData.sssColor.value.set(m.sss);
        this.skin.emissive.set(m.glow ? "#3dff86" : "#000000");
        this.skin.emissiveMap = m.glow ? map : null;
        this.skin.emissiveIntensity = m.glow ? 0.35 : 0;
        this.skin.needsUpdate = true;

        this.limb.color.set(m.base).lerp(new THREE.Color(m.belly), 0.6);
        this.limb.sheenColor.set(m.sheen);
        this.limb.userData.sssColor.value.set(m.sss);
        this.limb.emissive.set(m.glow ? "#3dff86" : "#000000");
        this.limb.emissiveIntensity = m.glow ? 0.3 : 0;

        this.gillBase = new THREE.Color(m.gill);
        this.gillMat.color.copy(this.gillBase);
        this.gillMat.sheenColor.set(m.gill).lerp(new THREE.Color("#ffffff"), 0.4);
        this.gillMat.userData.sssColor.value.set(m.gill).lerp(new THREE.Color("#ff8090"), 0.5);
        this.gillGlow = m.gillGlow;
        this.gillMat.emissive.set(m.glow ? "#46ff8c" : m.gill);
        this.glowing = !!m.glow;

        this.eyeMat.map?.dispose();
        this.eyeMat.map = createEyeTexture(m.eye);
        this.eyeMat.needsUpdate = true;
    }

    /** Posizione del muso in coordinate mondo. */
    mouthWorld(out = new THREE.Vector3()) {
        out.copy(this.spine.pos[0]).addScaledVector(this.spine.fwd[0], 0.03);
        return this.root.localToWorld(out);
    }

    headWorld(out = new THREE.Vector3()) {
        return this.headMount.getWorldPosition(out);
    }

    forwardWorld(out = new THREE.Vector3()) {
        return out.set(Math.cos(this.pitch) * Math.cos(this.yaw), Math.sin(this.pitch), -Math.cos(this.pitch) * Math.sin(this.yaw));
    }

    update(dt, time, motion) {
        const sp = this.spine;
        const speed = this.speed;
        this.phase += dt * (1.6 + Math.min(speed, 3.5) * 4.2 + this.wiggle * 9);
        // A terra il corpo ondeggia meno che in acqua, ma ondeggia mentre cammina.
        const walking = smoothstep(0.03, 0.4, speed);
        const amp = (0.045 + Math.min(speed, 3) * 0.12 + this.wiggle * 0.22) * motion * (1 - this.resting * (0.8 - walking * 0.45));
        const bend = clamp(-this.yawRate * 0.55, -0.9, 0.9);
        const lungeOffset = Math.sin(this.lunge * Math.PI) * 0.12;
        const headYaw = this.headYaw + Math.sin(time * 18) * 0.35 * this.shake;
        const headPitch = this.headPitch - this.droop * 0.12;
        const breathe = Math.sin(time * 1.3) * 0.006 * motion;

        // Angoli lungo la spina dorsale.
        const n = this.ringU.length;
        const sit = this.sit;
        const flat = this.flat;
        // Da seduto: la coda si avvolge a spirale come una base, il busto sale dal centro e
        // la testa guarda avanti. Con "flat" (dorme) la spirale si stende a terra, larga.
        const torso = (1.42 - this.droop * 0.35 + Math.sin(time * 1.3) * 0.02 * motion) * (1 - flat);
        const coilRho = 0.26 * (1 - flat);
        const wag = Math.sin(time * (2.2 + this.wiggle * 9)) * (0.08 + this.wiggle * 0.45) * motion;
        let coil = 0;
        for (let i = 0; i < n; i++) {
            const u = this.ringU[i];
            const headW = 1 - smoothstep(0.036, 0.16, u);
            const a = amp * (0.12 + 1.7 * u * u) * (1 - sit);
            let theta = headYaw * headW + bend * (u - PIVOT_U) * (1 - sit) + a * Math.sin(Math.PI * 2 * 1.05 * u - this.phase);
            let rho = headPitch * headW
                - (0.06 + this.droop * 0.1) * smoothstep(0.55, 1, u) * (1 - this.resting)
                + Math.sin(this.phase * 0.5 - u * 3) * 0.025 * motion * smoothstep(0.4, 1, u) * (1 - this.resting);
            if (sit > 0) {
                const inCoil = smoothstep(COIL_U - 0.06, COIL_U + 0.04, u);
                // Curvatura della spirale: stretta in cima, più larga verso la punta della coda.
                if (i > 0 && u > COIL_U - 0.06) {
                    const t = (u - COIL_U) / (1 - COIL_U);
                    const radius = (0.2 + Math.max(0, t) * 0.45) * (1 + flat * 1.2);
                    coil += ((this.ringU[i] - this.ringU[i - 1]) * LENGTH / radius) * inCoil;
                }
                const neck = smoothstep(0.072, 0.158, u);
                let rhoSit = 0.05 + (torso - 0.05) * neck;
                rhoSit += (coilRho * (1 - 0.55 * smoothstep(COIL_U, 1, u)) - rhoSit) * inCoil;
                rhoSit += headPitch * headW;
                theta += (this.curl * coil + wag * smoothstep(0.85, 1, u)) * sit;
                rho += (rhoSit - rho) * sit;
            }
            const cr = Math.cos(rho);
            sp.fwd[i].set(cr * Math.cos(theta), Math.sin(rho), -cr * Math.sin(theta));
            sp.side[i].set(Math.sin(theta), 0, Math.cos(theta));
            sp.up[i].crossVectors(sp.side[i], sp.fwd[i]).normalize();
        }
        sp.pos[0].set(0, 0, 0);
        for (let i = 1; i < n; i++) {
            const step = (this.ringU[i] - this.ringU[i - 1]) * LENGTH;
            _v.addVectors(sp.fwd[i], sp.fwd[i - 1]).normalize();
            sp.pos[i].copy(sp.pos[i - 1]).addScaledVector(_v, -step);
        }
        _v2.copy(sp.pos[this.pivotRing]);
        _v2.addScaledVector(sp.fwd[this.pivotRing], -lungeOffset);
        for (let i = 0; i < n; i++) sp.pos[i].sub(_v2);
        // Punto più basso del corpo: il controller lo usa per appoggiarlo a terra.
        let low = Infinity;
        for (let i = 0; i < n; i++) {
            const uy = sp.up[i].y;
            low = Math.min(low, sp.pos[i].y + Math.min(uy * this.ringTop[i], uy * this.ringBottom[i]));
        }
        this.groundOffset = -low;

        // Vertici del corpo.
        const pos = this.body.geometry.attributes.position.array;
        const cols = V_SEG + 1;
        for (let i = 0; i < n; i++) {
            const P = sp.pos[i];
            const S = sp.side[i];
            const U = sp.up[i];
            const u = this.ringU[i];
            const swell = 1 + breathe * (1 - Math.abs(u - 0.42) * 3) * (u > 0.25 && u < 0.6 ? 1 : 0);
            for (let j = 0; j < cols; j++) {
                const k = i * cols + j;
                const x = this.restX[k] * swell;
                const y = this.restY[k] * swell;
                pos[k * 3] = P.x + S.x * x + U.x * y;
                pos[k * 3 + 1] = P.y + S.y * x + U.y * y;
                pos[k * 3 + 2] = P.z + S.z * x + U.z * y;
            }
        }
        const geo = this.body.geometry;
        geo.attributes.position.needsUpdate = true;
        geo.computeVertexNormals();
        const nor = geo.attributes.normal.array;
        for (let i = 0; i < n; i++) {
            // Cucitura: media delle normali tra primo e ultimo vertice dell'anello.
            const a = i * cols * 3;
            const b = (i * cols + V_SEG) * 3;
            for (let c = 0; c < 3; c++) {
                const m = (nor[a + c] + nor[b + c]) * 0.5;
                nor[a + c] = nor[b + c] = m;
            }
        }
        for (const [ring, dir] of [[0, 1], [n - 1, -1]]) {
            const f = sp.fwd[ring];
            for (let j = 0; j < cols; j++) {
                const k = (ring * cols + j) * 3;
                nor[k] = f.x * dir;
                nor[k + 1] = f.y * dir;
                nor[k + 2] = f.z * dir;
            }
        }
        geo.attributes.normal.needsUpdate = true;

        // Supporti (testa e zampe) agganciati alla spina.
        for (const mount of [this.headMount, this.frontMount, this.rearMount]) {
            const r = mount.userData.ring;
            mount.position.copy(sp.pos[r]);
            _m.makeBasis(sp.fwd[r], sp.up[r], sp.side[r]);
            mount.quaternion.setFromRotationMatrix(_m);
        }

        // Bocca: si apre con l'umore (impostato dal controller) e quando addenta.
        this.updateMouth(Math.min(1, this.mouthOpen + Math.sin(this.lunge * Math.PI) * 0.9));

        // Occhi: battito di palpebre ogni tanto, chiusi quando dorme.
        this.blink -= dt;
        if (this.blink < -2.5 - Math.random() * 4) this.blink = 0.14;
        const open = Math.max(0.1, this.eyeOpen * (this.blink > 0 ? 0.12 : 1));
        for (const lid of this.eyes) lid.scale.y = open;

        // Branchie: ondeggiano, si aprono quando è felice, si afflosciano se triste.
        const flare = this.flush * 0.25 - this.droop * 0.18;
        for (const g of this.gills) {
            const { side, r } = g.userData;
            const wave = Math.sin(time * (2.2 + speed) + r * 0.9 + (side > 0 ? 0 : 1.3)) * 0.07 * motion;
            g.rotation.set(
                side * (wave * 0.6 + flare * 0.8),
                -speed * 0.06 * side,
                wave - flare * 0.4 + speed * 0.05,
            );
        }
        const glow = this.gillGlow + this.flush * 0.35 + (this.glowing ? 0.5 : 0);
        this.gillMat.emissiveIntensity = glow;

        // Zampe: a terra camminano a coppie diagonali con passi ampi; da seduto le braccine
        // gesticolano (salutano quando è felice, si allungano quando mangia, pendono se è triste)
        // e le zampe dietro poggiano sulla spirale. Ogni zampa ha un suo piccolo movimento.
        const tuck = smoothstep(0.7, 1.8, speed) * (1 - this.resting);
        const gait = smoothstep(0.03, 0.3, speed) * this.resting * (1 - sit);
        const happy = Math.min(1, this.wiggle * 1.2 + this.flush * 0.4);
        const reach = Math.sin(this.lunge * Math.PI);
        for (const leg of this.legs) {
            const ph = time * 2.4 + leg.phase + (leg.side > 0 ? 0 : Math.PI);
            const paddle = Math.sin(ph) * 0.35 * motion * (1 - tuck) * (1 - this.resting * 0.8);
            const rest = this.resting;
            const step = this.phase + leg.phase + (leg.side > 0 ? 0 : Math.PI);
            const swing = Math.sin(step) * 0.85 * gait;
            const lift = Math.max(0, Math.cos(step)) * 0.7 * gait;
            // Irrequietezza: somma di seni lenti, diversa per ogni zampa.
            const fidget = (Math.sin(time * 0.9 + leg.seed) + Math.sin(time * 1.7 + leg.seed * 2.1) * 0.5) * motion;
            let sx = 0.55 + rest * 0.4 - tuck * 0.2 - lift + fidget * 0.05 * (1 - gait);
            let sy = (leg.front ? 0.45 : -0.25) + paddle - tuck * 1.25 + swing + fidget * 0.08 * (1 - gait);
            let ex = 0.45 + rest * 0.35 + Math.cos(ph) * 0.15 * (1 - tuck) + lift * 0.9;
            const ey = (leg.front ? 0.5 : 0.2) - tuck * 0.3;
            let wx = -0.5 - rest * 0.45 + lift * 0.8 - Math.max(0, -Math.cos(step)) * 0.4 * gait;
            if (sit > 0) {
                let a;
                let b;
                let c;
                let w;
                if (leg.front) {
                    const wave = Math.sin(time * 9 + (leg.side > 0 ? 0 : 1.2)) * happy;
                    a = 0.5 - happy * 0.9 + this.droop * 0.5 - reach * 0.3 + fidget * 0.12 + wave * 0.25;
                    b = 1.0 + happy * 0.4 + reach * 0.5 + fidget * 0.15;
                    c = 0.95 - happy * 0.5 - reach * 0.7 + this.droop * 0.3 + wave * 0.4;
                    w = -0.2 + wave * 0.5;
                } else {
                    // Zampe dietro raccolte lungo il fianco, sopra la spirale.
                    a = 0.25 + fidget * 0.05;
                    b = -1.25 + fidget * 0.08;
                    c = 0.9;
                    w = -0.6;
                }
                sx += (a - sx) * sit;
                sy += (b - sy) * sit;
                ex += (c - ex) * sit;
                wx += (w - wx) * sit;
            }
            leg.shoulder.rotation.set(sx, sy, 0, "YXZ");
            leg.shoulder.scale.setScalar(this.legScale(leg.front));
            leg.elbow.rotation.set(ex, ey, 0);
            leg.wrist.rotation.set(wx, 0, 0);
        }

        // Orientamento globale.
        _q.setFromEuler(new THREE.Euler(this.roll, this.yaw, this.pitch, "YZX"));
        this.root.quaternion.copy(_q);

        // Braccia: ricostruisce il tubo di pelle lungo le articolazioni appena posate.
        this.root.updateMatrixWorld(true);
        for (const leg of this.legs) {
            leg.joints.forEach((j, i) => leg.mount.worldToLocal(j.getWorldPosition(leg.pts[i])));
            leg.curve.updateArcLengths();
            const g = leg.arm.geometry;
            writeTube(leg.curve, ARM_TUBULAR, ARM_RADIAL, leg.radius, g.attributes.position.array, g.attributes.normal.array, null);
            g.attributes.position.needsUpdate = true;
            g.attributes.normal.needsUpdate = true;
        }
    }
}
