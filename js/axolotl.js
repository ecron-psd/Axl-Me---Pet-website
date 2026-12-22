// Axolotl procedurale: corpo continuo deformato lungo una spina dorsale,
// branchie piumate, zampe con dita, occhi lucidi e pelle squamata.
import * as THREE from "three";
import { MORPHS, createScaleMaps, createSkinColor, createEyeTexture, vToPhi } from "./textures.js";
import { enhance } from "./shaders.js";
import { smoothstep, clamp } from "./noise.js";

const LENGTH = 3.0;
const U_SEG = 150;
const V_SEG = 64;
const PIVOT_U = 0.36;
const HEAD_U = 0.1;

// u, mezza larghezza, mezza altezza, pinna dorsale, pinna ventrale, offset verticale
const KEYS = [
    [0.0, 0.27, 0.15, 0, 0, 0.0],
    [0.06, 0.31, 0.172, 0, 0, 0.01],
    [0.12, 0.335, 0.188, 0, 0, 0.018],
    [0.17, 0.32, 0.188, 0, 0, 0.018],
    [0.21, 0.255, 0.18, 0, 0, 0.01],
    [0.26, 0.222, 0.186, 0, 0, 0.0],
    [0.34, 0.232, 0.205, 0.004, 0, 0.0],
    [0.44, 0.238, 0.212, 0.03, 0, 0.0],
    [0.53, 0.212, 0.198, 0.07, 0, 0.0],
    [0.6, 0.158, 0.168, 0.12, 0.03, 0.0],
    [0.7, 0.1, 0.128, 0.165, 0.09, 0.0],
    [0.8, 0.064, 0.094, 0.18, 0.11, 0.0],
    [0.9, 0.034, 0.06, 0.14, 0.08, 0.0],
    [0.97, 0.012, 0.025, 0.06, 0.03, 0.0],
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
    const head = 1 - smoothstep(0.15, 0.26, u);
    const e = 0.8 - head * 0.18; // testa più squadrata e piatta
    let x = p.w * Math.sign(c) * Math.abs(c) ** e;
    let y = p.h * Math.sign(s) * Math.abs(s) ** e;
    if (s < 0) y *= 0.86 - head * 0.08; // ventre appiattito
    const fin = s > 0 ? p.fin : p.finB;
    const as = Math.abs(s);
    y += Math.sign(s) * fin * as ** 14;
    const presence = Math.min(1, fin / 0.04);
    x *= 1 - 0.88 * presence * as ** 6;
    return [x, y + p.y];
}

/** Tubo con raggio variabile lungo una curva. */
export function taperedTube(curve, tubular, radial, radiusFn) {
    const frames = curve.computeFrenetFrames(tubular, false);
    const pos = [];
    const nor = [];
    const uv = [];
    const idx = [];
    const P = new THREE.Vector3();
    const n = new THREE.Vector3();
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
            pos.push(P.x + r * n.x, P.y + r * n.y, P.z + r * n.z);
            nor.push(n.x, n.y, n.z);
            uv.push(t, i / radial);
        }
    }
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
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
}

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
        this.resting = 0; // appoggiato sul fondo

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
            this.legs.push(this.buildLeg(this.frontMount, 0.29, side, true));
            this.legs.push(this.buildLeg(this.rearMount, 0.55, side, false));
        }
        this.setMorph(morph);
        this.update(0, 0, 1);
    }

    buildMaterials() {
        this.skin = enhance(new THREE.MeshPhysicalMaterial({
            normalMap: this.maps.normal,
            normalScale: new THREE.Vector2(0.55, 0.55),
            roughnessMap: this.maps.orm,
            aoMap: this.maps.orm,
            aoMapIntensity: 0.85,
            roughness: 1,
            metalness: 0,
            clearcoat: 0.6,
            clearcoatRoughness: 0.22,
            clearcoatNormalMap: this.maps.normal,
            clearcoatNormalScale: new THREE.Vector2(0.25, 0.25),
            sheen: 0.6,
            sheenRoughness: 0.45,
            specularIntensity: 0.7,
            emissive: 0x000000,
        }), { caustics: 0.55, sss: { color: new THREE.Color(1, 0.4, 0.5), strength: 0.5 } });

        const limbNormal = this.maps.normal.clone();
        limbNormal.repeat.set(2, 2);
        this.limb = enhance(new THREE.MeshPhysicalMaterial({
            normalMap: limbNormal,
            normalScale: new THREE.Vector2(0.4, 0.4),
            roughness: 0.42,
            clearcoat: 0.6,
            clearcoatRoughness: 0.25,
            sheen: 0.6,
            sheenRoughness: 0.45,
        }), { caustics: 0.5, sss: { color: new THREE.Color(1, 0.4, 0.5), strength: 0.7 } });

        this.gillMat = enhance(new THREE.MeshPhysicalMaterial({
            roughness: 0.5,
            clearcoat: 0.35,
            clearcoatRoughness: 0.3,
            sheen: 1,
            sheenRoughness: 0.35,
        }), { caustics: 0.35, sss: { color: new THREE.Color(1, 0.3, 0.4), strength: 0.9 } });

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

        // Occhi: piccole perle lucide sui lati superiori della testa.
        this.eyes = [];
        const eyeGeo = new THREE.SphereGeometry(0.043, 24, 16);
        for (const side of [1, -1]) {
            const phi = side > 0 ? Math.PI / 2 - 0.62 : Math.PI / 2 + 0.62;
            const p = this.restPoint(0.075, phi, HEAD_U);
            const eye = new THREE.Mesh(eyeGeo, this.eyeMat);
            eye.position.copy(p);
            const dir = new THREE.Vector3(0.35, p.y - 0.01, p.z).normalize();
            eye.quaternion.setFromUnitVectors(UP, dir);
            eye.position.addScaledVector(dir, -0.012);
            eye.castShadow = true;
            m.add(eye);
            this.eyes.push(eye);
        }

        // Bocca: linea sorridente che corre attorno al muso.
        const pts = [];
        for (let k = -12; k <= 12; k++) {
            const t = k / 12;
            const a = Math.abs(t);
            const u = 0.016 + 0.1 * a ** 1.25;
            // Dal centro sotto il muso (-90°) fino ai lati (-0.22 rad a destra, -π+0.22 a sinistra).
            const sweep = (Math.PI / 2 - 0.22) * smoothstep(0, 0.45, a);
            const phi = -Math.PI / 2 + (t >= 0 ? sweep : -sweep);
            const p = this.restPoint(u, phi, HEAD_U);
            p.y += 0.004 + 0.02 * smoothstep(0.6, 1, a); // angoli all'insù: sorriso
            p.multiply(new THREE.Vector3(1, 0.995, 0.995));
            pts.push(p);
        }
        const mouthCurve = new THREE.CatmullRomCurve3(pts);
        const mouth = new THREE.Mesh(
            taperedTube(mouthCurve, 48, 6, (t) => 0.0048 * (0.45 + 0.55 * Math.sin(Math.PI * t))),
            this.mouthMat,
        );
        m.add(mouth);

        // Narici.
        const nostrilGeo = new THREE.SphereGeometry(0.011, 10, 8);
        for (const side of [1, -1]) {
            const phi = side > 0 ? Math.PI / 2 - 0.55 : Math.PI / 2 + 0.55;
            const n = new THREE.Mesh(nostrilGeo, this.mouthMat);
            n.position.copy(this.restPoint(0.016, phi, HEAD_U));
            n.scale.set(1, 0.6, 1);
            m.add(n);
        }
    }

    buildGills() {
        this.gills = [];
        const filament = taperedTube(
            new THREE.QuadraticBezierCurve3(
                new THREE.Vector3(0, 0, 0),
                new THREE.Vector3(0.008, 0.5, 0),
                new THREE.Vector3(0.03, 1, 0),
            ),
            4, 5, (t) => 0.085 * (1 - t * 0.7),
        );
        const perRow = this.quality === "low" ? 20 : 30;
        const lengths = [0.5, 0.43, 0.36];
        for (const side of [1, -1]) {
            for (let r = 0; r < 3; r++) {
                const u = 0.19 + r * 0.014;
                const phi = Math.PI / 2 - side * (0.42 + r * 0.38);
                const base = this.restPoint(u, phi, HEAD_U);
                const radial = new THREE.Vector3(0, base.y, base.z).normalize();
                const len = lengths[r];
                const lift = r === 0 ? 0.26 : r === 1 ? 0.12 : 0.02;
                const ctrl = [0, 0.33, 0.62, 0.84, 1].map((k) => new THREE.Vector3(
                    -len * (0.05 + k * 0.78) - k * k * len * 0.15,
                    lift * len * k * (1 + k),
                    0,
                ).addScaledVector(radial, len * (0.25 * k + 0.35 * Math.sin(k * Math.PI * 0.6))));
                ctrl[0].set(0, 0, 0);
                const curve = new THREE.CatmullRomCurve3(ctrl);
                const ramus = new THREE.Group();
                ramus.position.copy(base).addScaledVector(radial, -0.01);
                const stalk = new THREE.Mesh(
                    taperedTube(curve, 24, 8, (t) => 0.026 * (1 - t * 0.72)),
                    this.gillMat,
                );
                stalk.castShadow = true;
                ramus.add(stalk);

                // Filamenti (fimbrie) su tre file, verso l'esterno e all'indietro.
                const count = perRow * 3;
                const inst = new THREE.InstancedMesh(filament, this.gillMat, count);
                inst.castShadow = true;
                const P = new THREE.Vector3();
                const T = new THREE.Vector3();
                const s1 = new THREE.Vector3();
                const s2 = new THREE.Vector3();
                const dir = new THREE.Vector3();
                const scale = new THREE.Vector3();
                let n = 0;
                for (let row = 0; row < 3; row++) {
                    for (let k = 0; k < perRow; k++) {
                        const t = 0.12 + (0.86 * (k + row * 0.33)) / perRow;
                        curve.getPointAt(Math.min(t, 1), P);
                        curve.getTangentAt(Math.min(t, 1), T);
                        s1.crossVectors(T, UP).normalize();
                        if (s1.lengthSq() < 0.01) s1.set(0, 0, 1);
                        s2.crossVectors(s1, T).normalize();
                        const ang = (row - 1) * 1.0;
                        dir.copy(s2).multiplyScalar(Math.cos(ang) * 0.75)
                            .addScaledVector(s1, Math.sin(ang) * 0.9)
                            .addScaledVector(T, -0.45)
                            .normalize();
                        _q.setFromUnitVectors(UP, dir);
                        const l = (0.11 - t * 0.06) * (0.85 + ((k * 7 + row * 3) % 5) * 0.06);
                        scale.set(l, l, l);
                        _m.compose(P, _q, scale);
                        inst.setMatrixAt(n++, _m);
                    }
                }
                ramus.add(inst);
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

        const capsule = (r, len) => {
            const g = new THREE.CapsuleGeometry(r, len, 6, 12);
            g.rotateX(Math.PI / 2);
            g.translate(0, 0, len / 2);
            return g;
        };
        const s = front ? 1 : 1.12;
        const upper = new THREE.Mesh(capsule(0.045 * s, 0.13 * s), this.limb);
        upper.castShadow = true;
        shoulder.add(upper);
        const elbow = new THREE.Group();
        elbow.position.z = 0.14 * s;
        shoulder.add(elbow);
        const lower = new THREE.Mesh(capsule(0.035 * s, 0.11 * s), this.limb);
        lower.castShadow = true;
        elbow.add(lower);
        const wrist = new THREE.Group();
        wrist.position.z = 0.12 * s;
        elbow.add(wrist);
        const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), this.limb);
        palm.scale.set(0.05 * s, 0.018 * s, 0.045 * s);
        palm.position.z = 0.025 * s;
        wrist.add(palm);
        const digits = front ? 4 : 5;
        for (let d = 0; d < digits; d++) {
            const a = -0.75 + (1.5 * d) / (digits - 1);
            const len = (0.06 + Math.sin((d / (digits - 1)) * Math.PI) * 0.025) * s;
            const curve = new THREE.QuadraticBezierCurve3(
                new THREE.Vector3(0, 0, 0),
                new THREE.Vector3(Math.sin(a) * len * 0.5, -0.004, Math.cos(a) * len * 0.5),
                new THREE.Vector3(Math.sin(a) * len, -0.012, Math.cos(a) * len),
            );
            const finger = new THREE.Mesh(
                taperedTube(curve, 6, 7, (t) => 0.012 * s * (1 - t * 0.45) * (t > 0.92 ? Math.sqrt((1 - t) / 0.08) : 1)),
                this.limb,
            );
            finger.position.z = 0.03 * s;
            finger.castShadow = true;
            wrist.add(finger);
        }
        return { shoulder, elbow, wrist, side, front, phase: front ? 0 : Math.PI };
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

        this.limb.color.set(m.base).lerp(new THREE.Color(m.belly), 0.35);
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
        const amp = (0.045 + Math.min(speed, 3) * 0.12 + this.wiggle * 0.22) * motion * (1 - this.resting * 0.8);
        const bend = clamp(-this.yawRate * 0.55, -0.9, 0.9);
        const lungeOffset = Math.sin(this.lunge * Math.PI) * 0.12;
        const headYaw = this.headYaw + Math.sin(time * 18) * 0.35 * this.shake;
        const headPitch = this.headPitch - this.droop * 0.12;
        const breathe = Math.sin(time * 1.3) * 0.006 * motion;

        // Angoli lungo la spina dorsale.
        const n = this.ringU.length;
        for (let i = 0; i < n; i++) {
            const u = this.ringU[i];
            const headW = 1 - smoothstep(0.06, 0.32, u);
            const a = amp * (0.12 + 1.7 * u * u);
            const theta = headYaw * headW + bend * (u - PIVOT_U) + a * Math.sin(Math.PI * 2 * 1.05 * u - this.phase);
            const rho = headPitch * headW
                - (0.06 + this.droop * 0.1) * smoothstep(0.55, 1, u) * (1 - this.resting * 0.6)
                + Math.sin(this.phase * 0.5 - u * 3) * 0.025 * motion * smoothstep(0.4, 1, u);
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

        // Zampe: pagaiano piano, si ripiegano lungo il corpo in velocità.
        const tuck = smoothstep(0.7, 1.8, speed) * (1 - this.resting);
        for (const leg of this.legs) {
            const ph = time * 2.4 + leg.phase + (leg.side > 0 ? 0 : Math.PI);
            const paddle = Math.sin(ph) * 0.35 * motion * (1 - tuck) * (1 - this.resting * 0.8);
            const rest = this.resting;
            leg.shoulder.rotation.set(
                0.55 + rest * 0.45 - tuck * 0.2,
                (leg.front ? 0.35 : -0.15) + paddle - tuck * 1.25,
                0,
                "YXZ",
            );
            leg.elbow.rotation.set(0.5 + rest * 0.3 + Math.cos(ph) * 0.15 * (1 - tuck), (leg.front ? 0.5 : 0.2) - tuck * 0.3, 0);
            leg.wrist.rotation.set(-0.5 - rest * 0.5, 0, 0);
        }

        // Orientamento globale.
        _q.setFromEuler(new THREE.Euler(this.roll, this.yaw, this.pitch, "YZX"));
        this.root.quaternion.copy(_q);
    }
}
