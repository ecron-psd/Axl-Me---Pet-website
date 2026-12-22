// Axl, l'axolotl: personaggio procedurale costruito secondo AXOLOTL_CHARACTER.md.
// Testa, bocca, collo, busto, arti e coda sono una pelle unica mossa da 29 ossa.
//
// Moduli: head-surface.js (forma della testa), axolotl-parts.js (mani, branchie, materiali),
// poses.js (pose, umori, gesti, balli), springs.js (movimenti morbidi), costumes.js (travestimenti).
//
// Il controller (behavior.js) imposta: yaw, speed, pose, moodKey, look, dance, danceSet, beat, tuck,
// solids (gli ingombri della stanza), fists; e lancia i gesti con play().
import * as THREE from "three";
import { AXOLOTL as A, MORPHS } from "./character.js";
import { smoothstep, clamp } from "./noise.js";
import { smin, chain, surfaceNets } from "./organic.js";
import { HEAD_Y, MOUTH_Y, headDistance, faceZ, faceNormal } from "./head-surface.js";
import { handGeometry, footGeometry, gillGeometry, blushTexture, withRim, skinMaterial, finMaterial } from "./axolotl-parts.js";
import { POSES, LYING, BELLY_HANDS, MOODS, GESTURES, BUSY_GESTURES, DANCES, danceTurn, bell, createParams, copyParams, mixParams, dampParams } from "./poses.js";
import { SpringPoint, SpringAngle } from "./springs.js";
import { createCostume } from "./costumes.js";
import { bodyDistance, bellySoftness, chestShare } from "./body-surface.js";

const { damp, lerp, degToRad } = THREE.MathUtils;
const TAU = Math.PI * 2;
const { hips: HIPS_Y, chest: CHEST_Y, neck: NECK_Y } = A.pivots;
const TAIL_N = A.tail.bones;
const TAIL_SEG = A.tail.length / TAIL_N;
const TAIL_LINKS = 18; // ossa della pelle lungo la coda: tante e corte, così la curva non mostra gomiti
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

// Indici delle ossa della pelle.
const BONE = { hips: 0, chest: 1, head: 2, limbs: 3, tail: 11, count: 11 + TAIL_LINKS };

// Pieghe possibili di una branchia: [indietro, in su], dalla più naturale.
const FOLDS = [[0, 0], [0.45, 0], [0.9, 0], [0, 0.5], [0, -0.5], [0.6, 0.6], [0.6, -0.6], [0, 1], [0, -1], [-0.6, 0], [-1.2, 0], [-1, 0.6], [-1, -0.6], [0.9, 1.1], [0.9, -1.1]];

// Il braccio si fonde nel busto alla spalla e se ne stacca subito dopo: alzandolo non si tira dietro il fianco.
const awayFromShoulder = (u) => smoothstep(0.05, 0.6, u);

// Variabili di lavoro riusate a ogni fotogramma.
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();
const _c2 = new THREE.Color();

const gauss = (d2, s) => Math.exp(-d2 / s);
/** Curva morbida (B-spline) guidata dai nodi della coda, divisa in tratti uguali: scrive i punti in `out`. */
const _spline = Array.from({ length: 73 }, () => new THREE.Vector3());
function smoothTail(nodes, out) {
    const last = nodes.length - 1;
    const node = (i) => nodes[clamp(i, 0, last)];
    const along = [0];
    _spline.forEach((p, j) => {
        const u = (j / (_spline.length - 1)) * (last + 2) - 1;
        const i = Math.min(last, Math.floor(u));
        const t = u - i;
        const weights = [(1 - t) ** 3, 3 * t ** 3 - 6 * t * t + 4, -3 * t ** 3 + 3 * t * t + 3 * t + 1, t ** 3];
        p.set(0, 0, 0);
        weights.forEach((w, k) => p.addScaledVector(node(i - 1 + k), w / 6));
        if (j) along.push(along[j - 1] + p.distanceTo(_spline[j - 1]));
    });
    let j = 1;
    out.forEach((p, i) => {
        const target = (i / (out.length - 1)) * along.at(-1);
        while (j < along.length - 1 && along[j] < target) j++;
        p.lerpVectors(_spline[j - 1], _spline[j], (target - along[j - 1]) / (along[j] - along[j - 1]));
    });
}

const tailRadius = (t) => lerp(A.tail.radius[0], A.tail.radius[1], t ** 0.8);

/** IK a due ossa: da root verso target; il gomito si piega verso pole. */
function solveIK(root, target, l1, l2, pole, elbow, end) {
    const dir = _v3.subVectors(target, root);
    const len = dir.length() || 1;
    dir.divideScalar(len);
    const d = clamp(len, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
    const cos = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const bend = _v2.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    elbow.copy(root).addScaledVector(dir, cos * l1).addScaledVector(bend, Math.sqrt(1 - cos * cos) * l1);
    end.copy(root).addScaledVector(dir, d);
}

/** Orienta un oggetto: +Z verso fwd, +Y il più vicino possibile a up. */
function orient(obj, fwd, up) {
    const z = fwd.clone().normalize();
    const x = new THREE.Vector3().crossVectors(up, z);
    if (x.lengthSq() < 1e-6) x.copy(X_AXIS);
    x.normalize();
    obj.quaternion.setFromRotationMatrix(_m.makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
}

/** Matrice che allunga lo spazio di un fattore k lungo l'asse d. */
function stretchAlong(d, k) {
    const s = k - 1;
    return new THREE.Matrix4().set(
        1 + s * d.x * d.x, s * d.x * d.y, s * d.x * d.z, 0,
        s * d.x * d.y, 1 + s * d.y * d.y, s * d.y * d.z, 0,
        s * d.x * d.z, s * d.y * d.z, 1 + s * d.z * d.z, 0,
        0, 0, 0, 1,
    );
}

/** Sposta la matrice in modo che il punto a riposo `rest` finisca in `at`. */
function pinTo(m, rest, at) {
    m.setPosition(0, 0, 0);
    const o = _v.copy(rest).applyMatrix4(m);
    m.setPosition(at.x - o.x, at.y - o.y, at.z - o.z);
}

const pivotInverse = (y) => new THREE.Matrix4().makeTranslation(0, -y, 0);
const HIPS_INV = pivotInverse(HIPS_Y);
const CHEST_INV = pivotInverse(CHEST_Y);
const NECK_INV = pivotInverse(NECK_Y);

export class Axolotl {
    constructor({ morph = "leucistico", costume = "nessuno", quality = "high" } = {}) {
        this.low = quality === "low";
        this.root = new THREE.Group();
        this.root.name = "axolotl";
        this.root.scale.setScalar(A.scale);
        const joint = (parent, y) => {
            const g = new THREE.Group();
            g.position.y = y;
            parent.add(g);
            return g;
        };
        this.hips = joint(this.root, HIPS_Y);
        this.chest = joint(this.hips, CHEST_Y - HIPS_Y);
        this.neck = joint(this.chest, NECK_Y - CHEST_Y);
        this.head = joint(this.neck, HEAD_Y - NECK_Y);

        // Stato impostato dal controller.
        this.yaw = 0;
        this.speed = 0; // unità della stanza al secondo
        this.pose = "stand";
        this.moodKey = "calm";
        this.look = null;
        this.dance = 0;
        this.danceSet = ["sway"];
        this.beat = 0;
        this.tuck = 0;
        this.solids = null; // ingombri della stanza (vedi solids.js)

        // Stato interno dell'animazione.
        this.gesture = null;
        this.fists = 0; // 1 = mani chiuse a pugno (boxe)
        this.poseW = Object.fromEntries(Object.keys(POSES).filter((k) => k !== "stand").map((k) => [k, 0]));
        this.bellyW = 0;
        this.danceW = 0;
        this.turn = 0;
        this.walkW = 0;
        this.stepPhase = 0;
        this.breath = 0;
        this.blinkT = 3;
        this.blink = 0;
        this.restSide = 1;
        this.restTimer = 6;
        this.handsOnBelly = true;
        this.tailSide = 1;
        this.gaze = { eyeYaw: 0, eyePitch: 0, yaw: 0, pitch: 0 };
        this.cur = createParams();
        this.tgt = createParams();
        this.fin = createParams();

        this.springs = {
            chest: new SpringPoint(2.1, 0.2, 0.2),
            belly: new SpringPoint(3.0, 0.16, 0.11),
            cheeks: new SpringPoint(3.6, 0.18, 0.07),
            handL: new SpringPoint(2.3, 0.3, 0.26),
            handR: new SpringPoint(2.1, 0.3, 0.26),
            gillsL: new SpringPoint(2.4, 0.18, 0.3),
            gillsR: new SpringPoint(2.2, 0.18, 0.3),
            // La coda è più lenta verso la punta: il movimento la percorre come una frusta morbida.
            tail: Array.from({ length: TAIL_N }, (_, i) => ({
                yaw: new SpringAngle(lerp(1.9, 0.85, i / (TAIL_N - 1)), 0.26, 0.25 + 0.14 * i),
                pitch: new SpringAngle(lerp(2.4, 1.3, i / (TAIL_N - 1)), 0.28, 0.12 + 0.05 * i),
            })),
        };
        this.lastTailBase = new THREE.Vector3();

        this.buildMaterials();
        this.buildFace();
        this.buildGills();
        this.buildLimbs();
        this.buildTail();
        this.buildSkin();
        this.setMorph(morph);
        this.setCostume(costume);
        this.update(0, 0, 1);
    }

    // --- Costruzione ---------------------------------------------------------------
    buildMaterials() {
        this.skin = skinMaterial();
        this.finMat = finMaterial();
        this.gillMat = withRim(new THREE.MeshPhysicalMaterial({
            vertexColors: true, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.45, emissiveIntensity: 0.1,
        }), 2.5, 0.45);
        this.eyeMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 });
        this.lidMat = new THREE.MeshPhysicalMaterial({ roughness: 0.45, clearcoat: 0.4 });
        this.hiddenMat = new THREE.MeshBasicMaterial({ visible: false }); // piedi dentro le scarpe
        this.shineMat = new THREE.MeshBasicMaterial({ color: "#ffffff" });
        this.lineMat = new THREE.MeshBasicMaterial();
        this.blushMat = new THREE.MeshBasicMaterial({ map: blushTexture(), transparent: true, depthWrite: false, opacity: 0 });
    }

    mesh(geo, mat, part, parent, shadow = true) {
        const m = new THREE.Mesh(geo, mat);
        m.userData.part = part;
        m.castShadow = shadow;
        parent.add(m);
        return m;
    }

    buildFace() {
        const R = A.eye.radius;
        const [ex, eyeY] = A.eye.position;
        const ey = eyeY - HEAD_Y;
        const eyeZ = faceZ(ex, ey) - R * 0.5; // affondati per mezzo raggio
        this.eyeGeo = new THREE.SphereGeometry(R, 32, 24);
        this.eyeGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(this.eyeGeo.attributes.position.count * 3), 3));
        const bigShine = new THREE.SphereGeometry(R * 0.27, 12, 8);
        const smallShine = new THREE.SphereGeometry(R * 0.12, 8, 6);
        const arcGeo = new THREE.TorusGeometry(R * 0.78, 0.012, 6, 18, Math.PI);
        const rimGeo = new THREE.TorusGeometry(R * 0.9, 0.0085, 6, 28);
        const nostrilGeo = new THREE.SphereGeometry(0.011, 8, 6);
        const blushGeo = new THREE.PlaneGeometry(0.2, 0.13);

        this.eyes = [1, -1].map((s) => {
            const normal = faceNormal(s * ex, ey, new THREE.Vector3());
            const lid = new THREE.Group();
            lid.position.set(s * ex, ey, eyeZ);
            this.head.add(lid);
            const ball = this.mesh(this.eyeGeo, this.eyeMat, "head", lid);
            this.mesh(bigShine, this.shineMat, "head", lid, false).position.set(-0.32, 0.5, 0.8).setLength(R * 0.97);
            this.mesh(smallShine, this.shineMat, "head", lid, false).position.set(0.42, -0.42, 0.8).setLength(R * 0.99);
            const rim = this.mesh(rimGeo, this.lidMat, "head", this.head, false);
            rim.position.copy(lid.position).addScaledVector(normal, R * 0.44);
            rim.quaternion.setFromUnitVectors(Z_AXIS, normal);
            // Occhio chiuso: arco (∩ felice, ∪ nel sonno).
            const arc = this.mesh(arcGeo, this.lineMat, "head", this.head, false);
            arc.position.copy(lid.position).addScaledVector(normal, R * 0.6);
            arc.position.y -= 0.012;
            arc.visible = false;

            const nostril = this.mesh(nostrilGeo, this.lineMat, "head", this.head, false);
            nostril.position.set(s * 0.06, -0.01, faceZ(0.06, -0.01) - 0.002);
            nostril.scale.set(1, 0.7, 0.6);

            const blush = this.mesh(blushGeo, this.blushMat, "head", this.head, false);
            blush.position.set(s * 0.36, -0.085, faceZ(0.36, -0.085) + 0.012);
            blush.quaternion.setFromUnitVectors(Z_AXIS, faceNormal(s * 0.36, -0.085, _v));
            blush.renderOrder = 2;
            return { lid, ball, rim, arc };
        });

    }

    buildGills() {
        // Tre per lato, dietro le guance, inclinate all'indietro.
        const G = A.gills;
        const tilt = degToRad(G.tiltBack);
        const baseY = [0.1, 0.025, -0.055];
        this.gills = [];
        for (const s of [1, -1]) {
            G.lengths.forEach((length, r) => {
                const angle = degToRad(G.angles[r]);
                const pivot = new THREE.Group();
                pivot.position.set(s * (G.x - 0.035), baseY[r], -0.05 - r * 0.012);
                const x = new THREE.Vector3(s * Math.cos(angle) * Math.cos(tilt), Math.sin(angle) * Math.cos(tilt), -Math.sin(tilt)).normalize();
                const z = new THREE.Vector3(0, 0, 1).addScaledVector(x, -x.z).normalize();
                pivot.quaternion.setFromRotationMatrix(_m.makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
                this.mesh(gillGeometry(length, s, this.low ? 24 : G.filaments), this.gillMat, "head", pivot);
                pivot.userData = { s, r, rest: pivot.quaternion.clone(), phase: r * 1.1 + (s > 0 ? 0 : 0.6), length, fold: [0, 0], curl: 0 };
                this.head.add(pivot);
                this.gills.push(pivot);
            });
        }
    }

    buildLimbs() {
        this.handGeo = handGeometry(this.low);
        this.footGeo = footGeometry(this.low);
        const limb = (kind, s) => {
            const arm = kind === "arm";
            const root = arm ? A.arm.shoulder : A.leg.hip;
            return {
                kind, s, arm,
                key: `${arm ? "hand" : "foot"}${s > 0 ? "L" : "R"}`,
                end: this.mesh(arm ? this.handGeo : this.footGeo, this.skin, "limb", this.root),
                anchor: new THREE.Vector3(s * root[0], root[1] - (arm ? CHEST_Y : HIPS_Y), root[2]),
                l1: A.arm.length / 2, l2: A.arm.length / 2 + 0.05,
                radius: arm ? A.arm.radius : A.leg.radius,
                pole: new THREE.Vector3(s * 0.75, -0.55, -0.35).normalize(),
                start: new THREE.Vector3(), elbow: new THREE.Vector3(), tip: new THREE.Vector3(),
            };
        };
        // Ordine delle ossa: braccio e gamba sinistri, braccio e gamba destri.
        this.limbs = [limb("arm", 1), limb("leg", 1), limb("arm", -1), limb("leg", -1)];
    }

    buildTail() {
        this.tailBones = Array.from({ length: TAIL_N + 1 }, () => new THREE.Vector3());
        this.tailLine = Array.from({ length: TAIL_LINKS + 1 }, () => new THREE.Vector3()); // la stessa coda, senza spigoli
        this.tailCurve = new THREE.CatmullRomCurve3(this.tailLine, false, "centripetal");
        this.tailUps = Array.from({ length: TAIL_N }, () => new THREE.Vector3(0, 1, 0));
        this.tailRings = this.low ? 34 : 46;
        this.finBackRings = 8;

        // Pinna: due nastri (sopra e sotto) che partono dalla schiena e avvolgono la coda.
        const n = this.finBackRings + this.tailRings;
        const g = new THREE.BufferGeometry();
        const dynamic = () => new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage);
        g.setAttribute("position", dynamic());
        g.setAttribute("normal", dynamic());
        g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3));
        g.setAttribute("aFin", new THREE.BufferAttribute(
            Float32Array.from({ length: n * 8 }, (_, i) => (i % 2 ? (i >> 1) % 2 : Math.floor(i / 8) / (n - 1))), 2));
        const idx = [];
        for (let i = 0; i < n - 1; i++) {
            for (const off of [0, 2]) {
                const a = i * 4 + off;
                const b = a + 4;
                idx.push(a, b, a + 1, b, b + 1, a + 1);
            }
        }
        g.setIndex(idx);
        this.finMesh = this.mesh(g, this.finMat, "tail", this.root);
        this.finMesh.frustumCulled = false;
        this.finMesh.raycast = () => {}; // si tocca attraverso i volumi della coda
    }

    /** Punti di riposo della coda e degli arti: definiscono sia la pelle sia le ossa. */
    restPoints() {
        const tail = [new THREE.Vector3(...A.tail.start)];
        for (let i = 0; i < TAIL_N; i++) {
            const pitch = A.tail.restPitch[i];
            const next = tail[i].clone().add(_v.set(0, Math.sin(pitch), -Math.cos(pitch)).multiplyScalar(TAIL_SEG));
            next.y = Math.max(next.y, tailRadius((i + 1) / TAIL_N) * 0.95);
            tail.push(next);
        }
        this.tailRest = Array.from({ length: TAIL_LINKS + 1 }, () => new THREE.Vector3());
        smoothTail(tail, this.tailRest);
        for (const L of this.limbs) {
            const root = L.anchor.clone().setY(L.anchor.y + (L.arm ? CHEST_Y : HIPS_Y));
            if (L.arm) {
                const dir = _v.set(L.s * 0.8, -0.58, 0.12);
                const elbow = root.clone().addScaledVector(dir, L.l1);
                L.rest = [root, elbow, elbow.clone().addScaledVector(dir, L.l2 - 0.03)];
            } else {
                L.rest = [root, new THREE.Vector3(L.s * 0.18, 0.165, 0.07), new THREE.Vector3(L.s * 0.17, 0.06, 0.03)];
            }
        }
    }

    /** Volumi della pelle a riposo (coordinate di root): `f` è il campo, `info` le distanze dalle parti. */
    skinField() {
        this.restPoints();
        const tail = this.tailRest.map((p, i) => [p.x, p.y, p.z, tailRadius(i / TAIL_LINKS)]);
        const limbs = this.limbs.map((L) => {
            const [r0, r1] = L.radius;
            return L.rest.map((p, i) => [p.x, p.y, p.z, [r0, lerp(r0, r1, 0.62), r1][i]]);
        });
        const info = { head: 0, body: 0, tail: 0, tailU: 0, limb: [0, 0, 0, 0], limbU: [0, 0, 0, 0] };
        const FAR = 9; // lontano da una parte il suo volume non conta: saltarlo dimezza i tempi
        const nearLimb = (L, p) => L.s * p[0] > -0.14 && p[2] > -0.4 && (L.arm ? p[1] > 0.35 && p[1] < 1.12 : p[1] < 0.6);
        const f = (p) => {
            info.body = bodyDistance(p);
            const nearTail = p[1] < 0.9 && p[2] < 0.4;
            info.tail = nearTail ? chain(p, tail, 0.001) : FAR;
            info.tailU = nearTail ? (chain.u * TAIL_N) / TAIL_LINKS : 0; // in nodi: 0 alla base, TAIL_N in punta
            info.head = p[1] > 0.78 ? headDistance(p[0], p[1] - HEAD_Y, p[2]) : FAR;
            let d = smin(info.body, info.tail, A.blend.tail);
            this.limbs.forEach((L, i) => {
                const near = nearLimb(L, p);
                info.limb[i] = near ? chain(p, limbs[i]) : FAR;
                info.limbU[i] = near ? chain.u : 0;
                d = smin(d, info.limb[i], L.arm ? lerp(A.blend.shoulder, 0.05, awayFromShoulder(info.limbU[i])) : A.blend.leg);
            });
            return smin(d, info.head, A.blend.neck);
        };
        return { f, info };
    }

    /** Pesi delle ossa in un punto già valutato dal campo. Restituisce anche quanto il punto è "estremità" e "testa". */
    boneWeights(p, info, w) {
        w.fill(0);
        const y = p[1];
        const head = smoothstep(-0.09, 0.09, info.body - info.head) * smoothstep(0.84, 1.02, y);
        w[BONE.head] = head;
        let left = 1 - head;
        let extremity = 0;
        const trunk = Math.min(info.body, info.tail);
        for (let k = 0; k < 4; k++) {
            const soft = this.limbs[k].arm ? lerp(0.13, 0.04, awayFromShoulder(info.limbU[k])) : 0.085; // spalle sfumate: la pelle si piega senza pieghe nette
            const share = smoothstep(-soft, soft, trunk - info.limb[k]) * left * (this.limbs[k].arm ? 1 : 1 - smoothstep(0.3, 0.44, y));
            const lower = smoothstep(0.62, 1.38, info.limbU[k]);
            w[BONE.limbs + k * 2] = share * (1 - lower);
            w[BONE.limbs + k * 2 + 1] = share * lower;
            left -= share;
            extremity = Math.max(extremity, share * smoothstep(0.9, 2, info.limbU[k]) * 0.4);
        }
        const tail = smoothstep(-0.09, 0.09, info.body - info.tail) * left;
        const u = clamp((info.tailU * TAIL_LINKS) / TAIL_N - 0.5, 0, TAIL_LINKS - 1);
        const bone = Math.floor(u);
        const next = u - bone;
        w[BONE.tail + bone] += tail * (1 - next);
        w[BONE.tail + Math.min(TAIL_LINKS - 1, bone + 1)] += tail * next;
        left -= tail;
        extremity = Math.max(extremity, tail * smoothstep(1.5, 6, info.tailU) * 0.6);
        const chest = chestShare(y);
        w[BONE.chest] += left * chest;
        w[BONE.hips] += left * (1 - chest);
        const arms = w[BONE.limbs] + w[BONE.limbs + 1] + w[BONE.limbs + 4] + w[BONE.limbs + 5];
        return { head, extremity, arm: arms, armU: p[0] > 0 ? info.limbU[0] : info.limbU[2], tail, tailU: info.tailU };
    }

    buildSkin() {
        const t0 = performance.now();
        const { f, info } = this.skinField();
        const g = surfaceNets(f, [-0.64, -0.04, -2.5], [0.64, 1.64, 0.54], this.low ? 0.032 : 0.023);
        const pos = g.attributes.position;
        const n = pos.count;
        const skinIndex = new Uint16Array(n * 4);
        const skinWeight = new Float32Array(n * 4);
        const soft = new Float32Array(n * 2); // quanto ondeggiano pancia e guance
        this.regions = []; // quale parte del corpo è ogni vertice: serve ai costumi
        this.tint = { extremity: new Float32Array(n), head: new Float32Array(n) };
        const w = new Float32Array(BONE.count);
        for (let i = 0; i < n; i++) {
            const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
            f(p);
            const part = this.boneWeights(p, info, w);
            const top = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4);
            const sum = top.reduce((acc, b) => acc + w[b], 0);
            top.forEach((b, j) => {
                skinIndex[i * 4 + j] = b;
                skinWeight[i * 4 + j] = w[b] / sum;
            });
            this.tint.extremity[i] = part.extremity;
            this.tint.head[i] = part.head;
            this.regions.push(part);
            soft[i * 2] = bellySoftness(...p) * (1 - part.head);
            soft[i * 2 + 1] = gauss((Math.abs(p[0]) - 0.42) ** 2 + (p[1] - 1.14) ** 2 + (p[2] - 0.14) ** 2, 0.022) * part.head;
        }
        g.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndex, 4));
        g.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeight, 4));
        g.setAttribute("aSoft", new THREE.BufferAttribute(soft, 2));
        g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3));

        this.bones = Array.from({ length: BONE.count }, () => {
            const b = new THREE.Bone();
            b.matrixAutoUpdate = false;
            this.root.add(b);
            return b;
        });
        // Le matrici delle ossa sono spostamenti dalla posa di riposo: le inverse sono l'identità.
        const m = new THREE.SkinnedMesh(g, this.skin);
        m.bind(new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4())), new THREE.Matrix4());
        m.castShadow = m.receiveShadow = true;
        m.frustumCulled = false;
        m.userData.part = "skin";
        m.raycast = () => {}; // colpire la pelle animata sarebbe lento: ci pensano i volumi invisibili
        this.root.add(m);
        this.skinMesh = m;
        this.buildTouch();
        this.finBack = this.measureBack(f);
        this.buildMs = performance.now() - t0;
    }

    /** Linea della schiena da cui nasce la pinna: coppie [y, z] sulla superficie. */
    measureBack(f) {
        return Array.from({ length: this.finBackRings }, (_, i) => {
            const y = lerp(A.fin.startY, 0.56, i / (this.finBackRings - 1));
            let z = -0.7;
            while (f([0, y, z]) > 0 && z < 0) z += 0.004;
            return [y, z];
        });
    }

    /** Volumi invisibili per carezze e clic. */
    buildTouch() {
        const geo = new THREE.SphereGeometry(1, 14, 10);
        const mat = new THREE.MeshBasicMaterial();
        const add = (part, parent, [x, y, z], sx, sy = sx, sz = sx) => {
            const m = this.mesh(geo, mat, part, parent, false);
            m.visible = false;
            m.position.set(x, y, z);
            m.scale.set(sx, sy, sz);
            return m;
        };
        add("head", this.head, [0, -0.01, 0.01], 0.53, 0.34, 0.42);
        add("body", this.chest, [0, 0.07, -0.01], 0.22, 0.28, 0.2);
        add("body", this.hips, [0, 0.17, 0.02], 0.29, 0.3, 0.27);
        this.touchLimbs = this.limbs.map((L) => [0, 1].map(() => add("limb", this.root, [0, 0, 0], L.arm ? 0.065 : 0.09)));
        this.touchTail = this.tailBones.slice(1).map((_, i) => add("tail", this.root, [0, 0, 0], lerp(0.2, 0.12, i / (TAIL_N - 1))));
    }

    // --- Aspetto ----------------------------------------------------------------------
    setMorph(key) {
        const morph = MORPHS[key] || MORPHS.leucistico;
        this.morphKey = MORPHS[key] ? key : "leucistico";
        this.glow = !!morph.glow;
        const P = Object.fromEntries(Object.entries(morph).filter(([, v]) => String(v).startsWith("#")).map(([k, v]) => [k, new THREE.Color(v)]));
        /** Ricolora una geometria: fn(i) restituisce il colore del vertice i. */
        const paint = (geo, fn) => {
            const col = geo.attributes.color;
            for (let i = 0; i < col.count; i++) {
                const c = fn(i);
                col.setXYZ(i, c.r, c.g, c.b);
            }
            col.needsUpdate = true;
        };

        const pos = this.skinMesh.geometry.attributes.position;
        paint(this.skinMesh.geometry, (i) => {
            const x = Math.abs(pos.getX(i)), y = pos.getY(i), z = pos.getZ(i);
            const h = y - HEAD_Y;
            const head = this.tint.head[i];
            const front = smoothstep(0.05, 0.2, z);
            const chin = smoothstep(-0.1, -0.3, h) * smoothstep(-0.05, 0.2, z) * head;
            const belly = front * smoothstep(0.24, 0.4, y) * (1 - smoothstep(0.7, 0.95, y));
            const cheek = gauss((x - 0.37) ** 2 + (h + 0.095) ** 2, 0.0085) * front * 0.75 * head;
            const gillRoot = gauss((x - 0.47) ** 2 + (h - 0.02) ** 2 + (z + 0.06) ** 2, 0.014) * 0.7 * head;
            // Variazioni larghe e quasi invisibili: tolgono l'effetto plastica.
            const mottle = 0.03 + 0.05 * Math.sin(x * 9 + 1.3 * Math.sin(y * 7)) * Math.sin(y * 11 + z * 6) * Math.sin(z * 8 + x * 4);
            return _c.copy(P.skin).lerp(P.belly, Math.max(chin, belly) * 0.7)
                .lerp(P.blush, Math.max(cheek, gillRoot, this.tint.extremity[i], belly * 0.14)).lerp(P.blush, mottle);
        });
        // Mani e piedi partono dal colore del polso, così l'attacco non si vede.
        for (const geo of [this.handGeo, this.footGeo]) {
            const tint = geo.attributes.tint;
            paint(geo, (i) => _c.copy(P.skin).lerp(P.blush, 0.36 + 0.3 * tint.getX(i)));
        }
        for (const pivot of this.gills) {
            const geo = pivot.children[0].geometry;
            const tint = geo.attributes.tint;
            paint(geo, (i) => {
                const t = tint.getX(i);
                return t < 0.4 ? _c.copy(P.skin).lerp(P.gillBase, t / 0.4) : _c.copy(P.gillBase).lerp(P.gillTip, (t - 0.4) / 0.6);
            });
        }
        paint(this.finMesh.geometry, (i) => _c.copy(P.fin).lerp(i % 2 ? P.gillTip : P.skin, i % 2 ? 0.14 : 0.35));

        const eye = this.eyeGeo.attributes.position;
        paint(this.eyeGeo, (i) => {
            const x = eye.getX(i) / A.eye.radius, y = eye.getY(i) / A.eye.radius, z = eye.getZ(i) / A.eye.radius;
            const angle = Math.acos(clamp(z, -1, 1));
            const iris = smoothstep(0.42, 0.56, angle) * (1 - smoothstep(0.95, 1.2, angle));
            const fibre = 0.88 + 0.12 * Math.sin(Math.atan2(y, x) * 24);
            _c2.copy(P.eye).lerp(P.eyeGlow, 0.35 + 0.65 * smoothstep(0.5, -0.8, y)).multiplyScalar(fibre * 1.5);
            return _c.copy(P.eye).multiplyScalar(0.35).lerp(_c2, iris);
        });

        this.lidMat.color.copy(P.skin).lerp(P.mouthLine, 0.55);
        this.lineMat.color.copy(P.mouthLine);
        this.blushMat.color.copy(P.gillBase).lerp(P.blush, 0.3);
        this.skin.userData.skin.uLip.value.copy(P.mouthLine);
        this.skin.userData.skin.uInside.value.copy(P.mouthInside);
        this.skin.userData.skin.uTongue.value.copy(P.tongue);
        for (const mat of [this.skin, this.gillMat, this.finMat]) mat.userData.rim.uRimColor.value.copy(P.rim);
        this.skin.userData.rim.uRimIntensity.value = this.glow ? 0.5 : 0.35;
        for (const mat of [this.gillMat, this.finMat]) mat.emissive.copy(P.gillTip);
        this.finMat.emissiveIntensity = this.glow ? 0.3 : 0.04;
    }

    /** Travestimento completo: tuta legata alla pelle, scarpe, guanti, accessori (vedi costumes.js). */
    setCostume(key) {
        this.costume?.dispose();
        this.costume = createCostume(key, {
            geometry: this.skinMesh.geometry, regions: this.regions, skeleton: this.skinMesh.skeleton, jiggle: this.skin.userData.skin.uJiggleBody,
        });
        const limb = (to, side) => this.limbs.find((L) => L.s === side && L.arm === (to === "hand")).end;
        for (const L of this.limbs) L.end.material = (L.arm ? this.costume.glove : this.costume.shoes && this.hiddenMat) || this.skin;
        for (const { to, side, object } of this.costume.parts) {
            object.traverse((o) => {
                o.userData.part = { head: "head", foot: "limb", hand: "limb" }[to] ?? "body";
                o.castShadow = !!o.isMesh;
            });
            (side ? limb(to, side) : this[to]).add(object);
        }
    }

    // --- Interfaccia per il controller ----------------------------------------------------
    /** Avvia un gesto. Il gesto "eat" non si interrompe. */
    play(name, opts = {}) {
        const g = GESTURES[name];
        if (!g || (this.gesture?.name === "eat" && name !== "eat")) return false;
        this.gesture = { name, g, t: 0, dur: opts.dur ?? g.dur, m: opts.mirror ?? (Math.random() < 0.5 ? 1 : -1), opts, hit: false };
        return true;
    }

    get busy() {
        return BUSY_GESTURES.has(this.gesture?.name);
    }

    /** 1 = in piedi, 0 = sdraiato: finché non si è rialzato non cammina. */
    get upright() {
        return clamp(1 - this.lying - this.poseW.sit, 0, 1);
    }

    get lying() {
        return LYING.reduce((acc, k) => acc + this.poseW[k], 0);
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
        return this.head.localToWorld(out.set(0, MOUTH_Y, faceZ(0, MOUTH_Y)));
    }

    headWorld(out = new THREE.Vector3()) {
        return this.head.getWorldPosition(out);
    }

    forwardWorld(out = new THREE.Vector3()) {
        return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    }

    // --- Posa desiderata --------------------------------------------------------------------
    /** Somma, nell'ordine: riposo, umore, posa, ballo, gesto, sguardo. */
    buildTarget(dt, motion) {
        const T = copyParams(this.tgt, POSES.stand);
        this.restTimer -= dt;
        if (this.restTimer < 0) {
            this.restTimer = 6 + Math.random() * 6;
            this.restSide *= -1; // il peso passa sull'altro piede
            this.handsOnBelly = Math.random() < 0.55;
        }
        for (const k of ["hipsRoll", "chestRoll", "headRoll"]) T[k] *= this.restSide;
        // A riposo le braccia pendono morbide lungo i fianchi, oppure i palmi stanno sul pancino.
        this.bellyW = damp(this.bellyW, this.handsOnBelly && this.speed < 0.1 ? 1 : 0, 3, dt);
        mixParams(T, BELLY_HANDS, this.bellyW);
        mixParams(T, MOODS[this.moodKey] || MOODS.calm, 1);
        for (const k in this.poseW) {
            this.poseW[k] = damp(this.poseW[k], this.pose === k ? 1 : 0, 2.6, dt);
            mixParams(T, POSES[k], this.poseW[k]);
        }
        // Anche da seduto, se è sazio o ha fame, si tiene il pancino.
        const { handL, handR } = MOODS[this.moodKey] ?? {};
        if (handL && this.moodKey !== "angry") mixParams(T, { handL, handR, palm: 1 }, this.poseW.sit);
        this.applyDance(T, dt, motion);
        const noLook = this.applyGesture(T, dt);
        T.fist = Math.max(T.fist, this.fists);
        this.applyGaze(T, dt, noLook);
        return T;
    }

    applyDance(T, dt, motion) {
        this.danceW = damp(this.danceW, this.dance * this.upright, 3, dt);
        this.turn = 0;
        if (this.danceW < 0.01) return;
        // Un ballo diverso ogni otto battiti.
        const style = this.danceSet[Math.floor(this.beat / 8) % this.danceSet.length];
        const w = this.danceW * motion;
        mixParams(T, DANCES[style](this.beat), w);
        this.turn = danceTurn(style, this.beat) * (w > 0.5 ? 1 : 0);
    }

    applyGesture(T, dt) {
        const G = this.gesture;
        if (!G) return false;
        G.t += dt;
        const k = Math.min(1, G.t / G.dur);
        const vals = G.g.fn(k, G.t, G.m, G.opts);
        if (this.lying > 0.3) {
            // Da sdraiato muove solo busto, mani e faccia; le mani seguono il busto.
            for (const key of ["footL", "footR", "hipsY", "hipsPitch", "hipsRoll", "hop"]) delete vals[key];
            if (vals.handL || vals.handR) vals.follow = 1;
        }
        mixParams(T, vals, this.busy ? 1 : bell(k));
        if (G.name === "eat") this.updateEat(k, G.opts);
        if (!G.hit && k > 0.42) {
            G.hit = true;
            G.opts.onHit?.();
        }
        if (k >= 1) {
            this.gesture = null;
            G.opts.onDone?.();
        }
        return !!G.g.noLook;
    }

    /** Sguardo: prima gli occhi, poi la testa (±25° in orizzontale, ±15° in verticale). */
    applyGaze(T, dt, noLook) {
        const free = 1 - this.poseW.sleep - this.poseW.back;
        let yaw = 0;
        let pitch = 0;
        if (this.look && free > 0.5 && !noLook) {
            const p = this.root.worldToLocal(_v.copy(this.look)).sub(this.root.worldToLocal(this.headWorld(_v2)));
            yaw = Math.atan2(p.x, Math.max(0.05, p.z)) * (p.z < -0.2 ? 0.4 : 1);
            pitch = -Math.atan2(p.y, Math.hypot(p.x, p.z));
        }
        const g = this.gaze;
        g.eyeYaw = damp(g.eyeYaw, clamp(yaw, -0.5, 0.5), 16, dt);
        g.eyePitch = damp(g.eyePitch, clamp(pitch, -0.4, 0.4), 16, dt);
        g.yaw = damp(g.yaw, clamp(yaw, -0.44, 0.44), 4.5, dt);
        g.pitch = damp(g.pitch, clamp(pitch, -0.26, 0.26), 4.5, dt);
        T.headYaw += g.yaw * free;
        T.headPitch += g.pitch * free;
    }

    /** Il boccone passa dal pavimento alle mani, poi resta davanti alla bocca finché non è finito. */
    updateEat(k, o) {
        const item = o.item;
        if (!item) return;
        o.from ??= item.position.clone();
        o.fullScale ??= item.scale.x;
        if (k <= 0.3) return;
        const grab = smoothstep(0.3, 0.4, k);
        const between = _v.addVectors(this.limbs[0].tip, this.limbs[2].tip).multiplyScalar(0.5);
        between.z += 0.05;
        item.position.copy(o.from).lerp(this.root.localToWorld(between), grab);
        const bites = [0.55, 0.72, 0.89].filter((t) => k >= t).length;
        if (bites !== (o.bites ?? 0)) {
            o.bites = bites;
            o.onBite?.(bites);
        }
        // Tra le mani il boccone si rimpicciolisce un po', così non copre il muso.
        item.scale.setScalar(Math.max(0.01, o.fullScale * (1 - 0.3 * grab) * (1 - bites / 3.2)));
        if (k > 0.97) item.visible = false;
    }

    // --- Aggiornamento ------------------------------------------------------------------------
    update(dt, time, motion = 1) {
        const d = Math.min(dt, 0.05);
        const target = this.buildTarget(dt, motion);
        if (dt) dampParams(this.cur, target, d);
        else copyParams(this.cur, target);
        const F = copyParams(this.fin, this.cur);
        this.addWalk(F, d);
        this.addFloat(F, time, motion);
        this.applyRig(F, d, time, motion);
    }

    /** Camminata: passi, bacino e braccia in opposizione (strato non smorzato). */
    addWalk(F, dt) {
        const speed = this.speed / A.scale;
        const stride = 0.2;
        this.walkW = damp(this.walkW, smoothstep(0.03, 0.2, speed), 6, dt);
        this.stepPhase += dt * (clamp((speed * Math.PI) / stride, 0, 16) + this.walkW * 2);
        const w = this.walkW * this.upright;
        if (w < 0.001) return;
        const ph = this.stepPhase;
        const s = Math.sin(ph);
        F.hipsRoll += 0.12 * s * w;
        F.hipsYaw += 0.09 * s * w;
        F.chestRoll -= 0.07 * s * w;
        F.chestYaw -= 0.08 * s * w;
        F.headRoll -= 0.04 * s * w;
        F.hipsY += 0.026 * Math.abs(Math.cos(ph)) * w;
        for (const [key, p] of [["footL", ph], ["footR", ph + Math.PI]]) {
            F[key][2] -= (stride / 2) * Math.cos(p) * w;
            F[key][1] += Math.max(0, Math.sin(p)) * 0.085 * w;
        }
        for (const [key, side] of [["handL", 1], ["handR", -1]]) {
            // Le braccia dondolano appena, avanti e indietro, in opposizione ai passi.
            F[key][2] += side * 0.09 * Math.cos(ph) * w;
            F[key][1] += 0.015 * Math.abs(Math.cos(ph)) * w;
        }
    }

    /** Respiro, dondolio a riposo, salto. */
    addFloat(F, time, motion) {
        const calm = (1 - this.walkW) * this.upright * motion;
        F.hipsY += Math.sin((time * TAU) / 4) * 0.012 * calm + F.hop;
        F.chestRoll += Math.sin((time * TAU) / 5.3) * 0.018 * calm;
        for (const [key, side] of [["handL", 0], ["handR", 1.3]]) {
            F[key][1] += Math.sin((time * TAU) / 3.2 + side) * 0.012 * calm * (1 - F.grip);
            F[key][2] += Math.sin((time * TAU) / 4.1 + side) * 0.018 * calm * (1 - F.grip);
        }
        for (const key of ["footL", "footR"]) {
            F[key][1] += F.hop + this.tuck * 0.12;
            F[key][2] += this.tuck * 0.04;
        }
        this.breath = Math.sin((time * TAU) / (this.poseW.sleep > 0.5 ? 5 : 3.2));
    }

    applyRig(F, dt, time, motion) {
        this.root.rotation.set(0, this.yaw + this.turn, 0);
        const { hips, chest, neck, springs } = this;
        hips.position.set(F.hipsX, HIPS_Y + F.hipsY, F.hipsZ);
        hips.rotation.set(F.hipsPitch, F.hipsYaw, F.hipsRoll, "YXZ");
        chest.position.y = CHEST_Y - HIPS_Y + F.chestLift;
        chest.rotation.set(F.chestPitch, F.chestYaw, F.chestRoll, "YXZ");
        this.root.updateWorldMatrix(true, false);
        hips.updateWorldMatrix(false, false);
        chest.updateWorldMatrix(false, false);

        // Il busto trascina la testa; quando sale o scende il corpo si allunga e si schiaccia.
        const lag = this.toLocal(springs.chest.step(chest.getWorldPosition(_v), dt), motion);
        const squash = F.squash * (1 - clamp(lag.y * 0.9, -0.09, 0.09));
        hips.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash));
        const tremor = Math.sin(time * 41) * 0.012 * F.tremble;
        neck.quaternion.setFromEuler(_e.set(F.headPitch + lag.z * 1.1, F.headYaw, F.headRoll - lag.x * 1.3 + tremor, "YXZ"));
        if (F.headFree > 0) {
            // Testa dritta rispetto al pavimento, qualunque sia l'inclinazione del busto.
            _q.copy(hips.quaternion).multiply(chest.quaternion).invert().multiply(neck.quaternion);
            neck.quaternion.slerp(_q, F.headFree);
        }
        this.root.updateMatrixWorld(true);
        this.chestM = new THREE.Matrix4().multiplyMatrices(hips.matrix, chest.matrix);
        this.headM = new THREE.Matrix4().multiplyMatrices(this.chestM, neck.matrix);

        this.updateJiggle(dt, motion);
        this.updateFace(F, dt);
        this.updateGills(F, dt, time, motion);
        for (const L of this.limbs) (L.arm ? this.updateArm : this.updateLeg).call(this, L, F, dt, motion);
        this.updateTail(F, dt, time, motion);
        this.updateFin();
        this.updateSkin();
        this.costume.update?.(this, dt, motion);
    }

    /** Spostamento dal mondo alle unità e agli assi di Axl. */
    toLocal(offset, motion = 1) {
        return offset.clone().applyAxisAngle(Y_AXIS, -this.root.rotation.y).multiplyScalar(motion / A.scale);
    }

    /** Pancia e guance ondeggiano per inerzia. */
    updateJiggle(dt, motion) {
        const { uJiggleBody, uJiggleHead } = this.skin.userData.skin;
        const belly = this.springs.belly.step(this.hips.localToWorld(_v.set(0, 0.2, 0.2)), dt);
        uJiggleBody.value.copy(this.toLocal(belly, motion)).applyQuaternion(_q.copy(this.hips.quaternion).invert());
        const cheeks = this.springs.cheeks.step(this.headWorld(_v), dt);
        uJiggleHead.value.copy(this.toLocal(cheeks, motion));
    }

    updateFace(F, dt) {
        // Battito di ciglia: 140 ms, ogni 3–6 s.
        this.blinkT -= dt;
        if (this.blinkT < 0) {
            this.blinkT = 3 + Math.random() * 3;
            this.blink = 0.14;
        }
        this.blink = Math.max(0, this.blink - dt);
        const blink = Math.sin((1 - this.blink / 0.14) * Math.PI);
        const open = clamp(F.eyes * (1 - blink * 0.92), 0, 1);
        const closed = open < 0.2 && Math.max(F.happyEyes, F.sleepEyes) > 0.4;
        const flip = F.sleepEyes > F.happyEyes ? Math.PI : 0;
        for (const e of this.eyes) {
            e.lid.visible = e.rim.visible = !closed;
            e.arc.visible = closed;
            e.lid.scale.set(F.eyeScale, Math.max(0.06, open) * F.eyeScale, F.eyeScale);
            e.rim.scale.set(F.eyeScale, Math.max(0.1, open) * F.eyeScale, 1);
            e.ball.rotation.set(this.gaze.eyePitch, this.gaze.eyeYaw, 0);
            e.arc.quaternion.copy(e.rim.quaternion).multiply(_q.setFromAxisAngle(Z_AXIS, flip));
        }
        this.blushMat.opacity = clamp(F.blush, 0, 1) * 0.75;

        this.skin.userData.skin.uMouth.value.set(F.smile, clamp(F.open, 0, 1));
    }

    updateGills(F, dt, time, motion) {
        // Aperte e alte = gioia; a ventaglio = calma; abbassate indietro = timidezza o tristezza.
        const lift = F.gills;
        const down = Math.max(0, -lift);
        const lag = {};
        for (const [s, key] of [[1, "gillsL"], [-1, "gillsR"]]) {
            const tip = this.head.localToWorld(_v.set(s * 0.8, 0.15, -0.1));
            lag[s] = this.toLocal(this.springs[key].step(tip, dt), motion);
        }
        for (const g of this.gills) {
            const { s, r, rest, phase } = g.userData;
            const sway = Math.sin((time * TAU) / 2.8 + phase) * 0.105 * motion * (1 - down * 0.6);
            const tremble = Math.sin(time * 38 + r * 2 + s) * 0.07 * F.tremble;
            // Giù di morale le branchie si afflosciano molto di più di quanto si alzino.
            const raise = lift >= 0 ? lift * (0.32 - r * 0.04) : lift * (0.6 + r * 0.05);
            const up = raise + sway + tremble + clamp(lag[s].y * 2.6, -0.45, 0.45);
            const back = down * 0.8 - Math.max(0, lift) * 0.1 - clamp(lag[s].z * 2.4, -0.4, 0.4);
            const turn = (fold, lift) => g.quaternion.copy(rest).multiply(_q.setFromEuler(_e.set(0, (back + fold) * s, s * (up + lift), "YZX")));
            this.foldGill(g, turn, dt);
        }
        this.gillMat.emissiveIntensity = (this.glow ? 0.45 : 0.08) + Math.max(0, lift) * 0.06 + F.blush * 0.04;
    }

    /** Se una branchia toccherebbe un mobile, il pavimento o il cuscino, si piega dalla parte più libera. */
    foldGill(g, turn, dt) {
        const { fold, length } = g.userData;
        if (this.solids) {
            let best = Infinity;
            let choice = FOLDS[0];
            let squeezed = 0; // quanto resterebbe dentro anche nella piega migliore
            const tip = new THREE.Vector3();
            for (const option of FOLDS) {
                turn(...option);
                let depth = 0;
                for (const [t, r] of [[0.55, 0.1], [0.98, 0.07]]) {
                    this.head.localToWorld(tip.set(length * t, 0, 0).applyQuaternion(g.quaternion).add(g.position));
                    const space = Math.min(this.solids.clearance(tip), tip.y - this.solids.floor);
                    depth += Math.max(0, r * A.scale - space);
                }
                const cost = depth * 12 + Math.abs(option[0]) * 0.3 + Math.abs(option[1]) * 0.4;
                if (cost < best) [best, choice, squeezed] = [cost, option, depth];
                if (option === FOLDS[0] && !depth) break;
            }
            for (let i = 0; i < 2; i++) fold[i] = damp(fold[i], choice[i], 12, dt);
            // Senza spazio in nessuna direzione la branchia si ritira.
            g.userData.curl = damp(g.userData.curl, clamp(squeezed / (length * A.scale) * 1.6, 0, 0.75), 12, dt);
            g.scale.setScalar(1 - g.userData.curl);
        }
        turn(...fold);
    }

    // --- Arti -------------------------------------------------------------------------------
    /**
     * Distanza di un punto (coordinate di root) da testa e busto nella posa attuale.
     * Ogni parte viene riportata alla posa di riposo, dove la sua forma è nota.
     */
    bodyClearance(p) {
        const head = _v3.copy(p).applyMatrix4(this.headInv);
        let d = headDistance(head.x, head.y + NECK_Y - HEAD_Y, head.z);
        for (const [inv, y0] of [[this.chestInv, CHEST_Y], [this.hipsInv, HIPS_Y]]) {
            const q = _v3.copy(p).applyMatrix4(inv);
            d = Math.min(d, bodyDistance([q.x, q.y + y0, q.z]));
        }
        return d;
    }

    /** Direzione che allontana p dal corpo. */
    awayFromBody(p, out) {
        const e = 0.01;
        const probe = new THREE.Vector3();
        const slope = (axis) => this.bodyClearance(probe.copy(p).addScaledVector(axis, e)) - this.bodyClearance(probe.copy(p).addScaledVector(axis, -e));
        return out.set(slope(X_AXIS), slope(Y_AXIS), slope(Z_AXIS)).normalize();
    }

    /** Spinge p fuori dal corpo finché resta spazio per un raggio r. Restituisce quanto era entrato. */
    pushOut(p, r) {
        const depth = r - this.bodyClearance(p);
        if (depth > 0) p.addScaledVector(this.awayFromBody(p, new THREE.Vector3()), depth);
        return Math.max(0, depth);
    }

    updateArm(L, F, dt, motion) {
        if (L.s > 0) {
            // Una volta per fotogramma: inverse usate da bodyClearance.
            this.headInv = this.headM.clone().invert();
            this.chestInv = this.chestM.clone().invert();
            this.hipsInv = this.hips.matrix.clone().invert();
        }
        const target = new THREE.Vector3(...F[L.key]);
        if (F.follow > 0) {
            const carried = _v.copy(target).applyMatrix4(CHEST_INV).applyMatrix4(this.chestM);
            target.lerp(carried, F.follow);
        }
        const spring = this.springs[L.key].step(this.root.localToWorld(_v.copy(target)), dt);
        target.add(this.toLocal(spring, motion * (1 - F.grip)));
        L.start.copy(L.anchor).applyMatrix4(this.chestM);

        // La mano resta fuori da testa e busto e a portata di braccio.
        const reach = L.l1 + L.l2 - 0.002;
        // Il palmo si appiattisce solo all'altezza del pancino: chi saluta ha la mano libera.
        const palm = F.palm * (1 - smoothstep(0.64, 0.74, target.y));
        for (let i = 0; i < 4; i++) {
            let inside = this.pushOut(target, lerp(0.056, 0.032, palm) + this.costume.thickness) > 0;
            if (this.solids?.push(this.root.localToWorld(_v.copy(target)), 0.05 * A.scale)) {
                target.copy(this.root.worldToLocal(_v));
                inside = true;
            }
            if (this.solids && F.fist < 0.5) {
                // Anche le dita restano fuori dai mobili (di lato: sopra una seduta si appoggiano).
                _v2.subVectors(target, L.elbow).setLength(0.11).add(target);
                this.root.localToWorld(_v.copy(_v2));
                if (this.solids.push(_v, 0.03 * A.scale)) {
                    const shift = this.root.worldToLocal(_v).sub(_v2);
                    target.x += shift.x;
                    target.z += shift.z;
                    inside = true;
                }
            }
            target.y = Math.max(target.y, 0.045);
            const d = _v.subVectors(target, L.start);
            if (d.length() > reach) target.copy(L.start).add(d.setLength(reach));
            else if (!inside) break;
        }
        // Se gomito o avambraccio toccano il corpo, il gomito si apre verso l'esterno.
        const pole = L.pole.clone();
        if (F.follow > 0) pole.applyQuaternion(_q.setFromRotationMatrix(_m.extractRotation(this.chestM)));
        for (let i = 0; i < 6; i++) {
            solveIK(L.start, target, L.l1, L.l2, pole, L.elbow, L.tip);
            let moved = false;
            for (const [t, r] of [[0, 0.055], [0.45, 0.05], [0.8, 0.045]]) {
                const p = new THREE.Vector3().lerpVectors(L.elbow, L.tip, t);
                const depth = r * (1 - 0.4 * palm) + 0.012 * (1 - palm) + this.costume.thickness - this.bodyClearance(p);
                if (depth <= 0.002) continue;
                // Anche la mano si scosta: da solo il gomito non basta quando il braccio è teso.
                const away = this.awayFromBody(p, new THREE.Vector3());
                pole.addScaledVector(away, depth * 9);
                target.addScaledVector(away, depth * t);
                moved = true;
            }
            if (L.elbow.y < 0.06) {
                pole.y += 0.5;
                moved = true;
            }
            if (!moved) break;
            pole.normalize();
        }
        this.poseHand(L, palm);
    }

    /** Mano: continua l'avambraccio; a contatto con il corpo si appoggia di piatto. */
    poseHand(L, palm) {
        const dir = new THREE.Vector3().subVectors(L.tip, L.elbow).normalize();
        const up = new THREE.Vector3(0, 1, 0).lerp(_v.set(0, 0, -1), smoothstep(0.3, 0.9, dir.y));
        if (dir.y < -0.3) up.lerp(_v.set(L.s, 0.2, 0), smoothstep(-0.3, -0.85, dir.y));
        const fingers = new THREE.Vector3();
        const away = new THREE.Vector3();
        for (let i = 0; i < 4; i++) {
            fingers.copy(L.tip).addScaledVector(dir, 0.12);
            const depth = 0.035 - this.bodyClearance(fingers);
            if (depth <= 0) break;
            this.awayFromBody(fingers, away);
            dir.addScaledVector(away, depth / 0.12 + 0.05).normalize();
            up.lerp(away, 0.7);
        }
        this.layPalm(L, dir, up, palm);
        // Appoggiata a terra: dita orizzontali.
        const floor = L.tip.y + dir.y * 0.12 - 0.03;
        if (floor < 0) dir.setY(dir.y - floor / 0.12).normalize();
        L.end.position.copy(L.tip).addScaledVector(dir, 0.012);
        L.end.morphTargetInfluences[0] = this.fin.fist;
        orient(L.end, dir, up);
    }

    /** Palmo sul pancino: dita verso il centro, distese lungo la pelle. */
    layPalm(L, dir, up, weight) {
        if (weight < 0.01) return;
        const away = this.awayFromBody(L.tip, new THREE.Vector3());
        const along = new THREE.Vector3(-L.s, -0.45, 0);
        const tips = new THREE.Vector3();
        for (let i = 0; i < 4; i++) {
            along.addScaledVector(away, -along.dot(away)).normalize();
            const gap = this.bodyClearance(tips.copy(L.tip).addScaledVector(along, 0.11)) - 0.022 - this.costume.thickness;
            along.addScaledVector(away, -gap / 0.11);
            away.addScaledVector(this.awayFromBody(tips, _v2), 0.5).normalize();
        }
        dir.lerp(along.normalize(), weight).normalize();
        up.lerp(away, weight);
    }

    updateLeg(L, F) {
        const foot = new THREE.Vector3(...F[L.key]);
        foot.y = Math.max(foot.y, 0.035);
        L.start.copy(L.anchor).applyMatrix4(this.hips.matrix);
        const toes = F.toes * (Math.PI / 2);
        const fwd = new THREE.Vector3(L.s * 0.22, Math.sin(toes) - Math.max(0, foot.y - 0.05) * 0.8 * (1 - F.toes), Math.cos(toes));
        const up = new THREE.Vector3(0, Math.cos(toes), -Math.sin(toes));
        const reach = _v.subVectors(foot, L.start);
        if (reach.length() > 0.42) foot.copy(L.start).add(reach.setLength(0.42));
        orient(L.end, fwd, up);
        L.end.position.copy(foot);
        // Gamba corta: dall'anca alla caviglia, il ginocchio è appena accennato.
        L.tip.set(0, 0.04, -0.035).applyQuaternion(L.end.quaternion).add(foot);
        L.elbow.lerpVectors(L.start, L.tip, 0.5).add(_v.set(L.s * 0.02, 0.05 * Math.sin(toes), 0.05 * Math.cos(toes)));
    }

    // --- Coda ---------------------------------------------------------------------------------
    /** Sei ossa con angoli nel mondo: molle in catena, così la coda resta indietro e poi arriva. */
    updateTail(F, dt, time, motion) {
        const FLOOR_YAW = [0.05, 0.22, 0.6, 0.85, 0.5, -0.15]; // a terra serpeggia; in piedi la S è tutta in verticale
        const CURL_YAW = [0.5, 1.3, 2.1, 2.9, 3.6, 4.3];
        const CURL_PITCH = [-0.7, -0.3, -0.05, 0, 0.02, 0.04];
        this.tailSide = damp(this.tailSide, this.restSide, 0.8, dt);
        const lively = F.tailWag + this.walkW;
        const waveSize = (0.13 + F.tailWag * 0.3 + this.walkW * 0.2) * motion * (1 - F.tailCurl * 0.7);
        this.tailPhase = (this.tailPhase ?? 0) + dt * (TAU / 3.5) * (1 + lively * 1.8);
        const bones = this.tailBones;
        bones[0].set(0, A.tail.start[1] - HIPS_Y, A.tail.start[2]).applyMatrix4(this.hips.matrix);
        bones[0].y = Math.max(bones[0].y, tailRadius(0) * 0.8);

        // Se la base si sposta di lato, la punta resta dov'era.
        const base = this.root.localToWorld(_v.copy(bones[0]));
        const drift = this.toLocal(_v2.subVectors(base, this.lastTailBase), motion);
        this.lastTailBase.copy(base);
        const jumped = drift.lengthSq() > 0.5 || !dt;
        const heading = this.root.rotation.y;
        for (let i = 0; i < TAIL_N; i++) {
            const k = (i + 1) / TAIL_N;
            const spring = this.springs.tail[i];
            if (!jumped) {
                spring.yaw.push(drift.x * 7 * (0.4 + k) * (1 - 0.6 * this.upright));
                spring.pitch.push(-drift.y * 6 * (0.3 + k));
            }
            let yaw = lerp(FLOOR_YAW[i] * (1 - this.upright), CURL_YAW[i], F.tailCurl) * this.tailSide + F.hipsYaw + F.tailYaw + (F.tailBend * i) / (TAIL_N - 1);
            yaw += Math.sin(this.tailPhase - i * 0.85) * waveSize * k;
            const world = spring.yaw.step(yaw + heading, dt);
            const floor = lerp(A.tail.restPitch[i], CURL_PITCH[i], Math.max(F.tailCurl, Math.min(1, this.lying)));
            const rest = lerp(floor, A.tail.standPitch[i], this.upright);
            const pitch = spring.pitch.step(rest + Math.sin(this.tailPhase * 0.5 - i) * 0.03 * motion * k, dt);
            const local = world - heading;
            const flat = Math.cos(pitch) * TAIL_SEG;
            const next = bones[i + 1].set(-Math.sin(local) * flat, Math.sin(pitch) * TAIL_SEG, -Math.cos(local) * flat).add(bones[i]);
            // Appoggiata a terra: mai sotto il pavimento.
            next.y = Math.max(next.y, tailRadius(k) * 0.95 + 0.01);
            this.keepTailOut(bones[i], next, k);
            // La torsione del bacino si scioglie lungo la coda.
            const dir = _v.subVectors(next, bones[i]).normalize();
            // Dorso della coda: perpendicolare al segmento anche quando è verticale.
            const up = this.tailUps[i].set(Math.sin(local) * Math.sin(pitch), Math.cos(pitch), Math.cos(local) * Math.sin(pitch));
            up.addScaledVector(dir, -dir.dot(up)).normalize().applyAxisAngle(dir, F.tailRoll * (1 - i / (TAIL_N - 1)));
        }
        smoothTail(bones, this.tailLine);
    }

    /** Dorso della coda nel punto t (0–1), perpendicolare a `dir`. */
    tailUpAt(t, dir, out) {
        const u = clamp(t * TAIL_N - 0.5, 0, TAIL_N - 1);
        const i = Math.min(TAIL_N - 2, Math.floor(u));
        return out.lerpVectors(this.tailUps[i], this.tailUps[i + 1], u - i).addScaledVector(dir, -out.dot(dir)).normalize();
    }

    /** Tiene un segmento della coda fuori dai mobili, senza cambiarne la lunghezza. */
    keepTailOut(from, to, k) {
        if (!this.solids) return;
        const radius = (tailRadius(k) + A.fin.maxHeight * 0.6 * smoothstep(0.1, 0.5, k)) * A.scale;
        const middle = new THREE.Vector3();
        const world = new THREE.Vector3();
        for (let i = 0; i < 4; i++) {
            let moved = this.solids.push(this.root.localToWorld(world.copy(to)), radius);
            if (moved) to.copy(this.root.worldToLocal(world));
            // Anche a metà segmento: così non taglia gli spigoli.
            middle.lerpVectors(from, to, 0.5);
            if (this.solids.push(this.root.localToWorld(world.copy(middle)), radius)) {
                to.addScaledVector(this.root.worldToLocal(world).sub(middle), 1.5);
                moved = true;
            }
            if (!moved) return;
            to.sub(from).setLength(TAIL_SEG).add(from);
        }
    }

    /** Pinna: nasce sulla schiena, avvolge la coda sopra e sotto, finisce a pala. */
    updateFin() {
        const { position, normal } = this.finMesh.geometry.attributes;
        const { maxHeight: H, peakAt } = A.fin;
        const side = new THREE.Vector3();
        const inner = new THREE.Vector3();
        const outer = new THREE.Vector3();
        const up = new THREE.Vector3();
        const tangent = new THREE.Vector3();
        const center = new THREE.Vector3();
        let k = 0;
        const put = (p) => {
            position.setXYZ(k, p.x, p.y, p.z);
            normal.setXYZ(k++, side.x, side.y, side.z);
        };
        // Tratto sulla schiena.
        side.copy(X_AXIS).transformDirection(this.hips.matrix);
        up.set(0, 0.25, -1).transformDirection(this.hips.matrix);
        this.finBack.forEach(([y, z], i) => {
            inner.set(0, y - HIPS_Y, z + 0.02).applyMatrix4(this.hips.matrix);
            outer.copy(inner).addScaledVector(up, 0.004 + 0.05 * smoothstep(0, 1, i / this.finBackRings));
            put(inner);
            put(outer);
            put(inner);
            put(inner);
        });
        const joinIn = inner.clone();
        const joinOut = outer.clone();
        // Tratto lungo la coda.
        this.tailCurve.updateArcLengths();
        for (let i = 0; i < this.tailRings; i++) {
            const t = i / (this.tailRings - 1);
            const r = tailRadius(t);
            this.tailCurve.getPointAt(t, center);
            this.tailCurve.getTangentAt(t, tangent);
            this.tailUpAt(t, tangent, up);
            side.crossVectors(tangent, up);
            const height = t < peakAt
                ? 0.085 + (H - 0.085) * smoothstep(0, 1, t / peakAt)
                : H * Math.max(0, 1 - ((t - peakAt) / (1 - peakAt)) ** 1.7) ** 0.85;
            inner.copy(center).addScaledVector(up, r * 0.7);
            outer.copy(inner).addScaledVector(up, height);
            const join = 1 - smoothstep(0.02, 0.24, t);
            put(inner.lerp(joinIn, join));
            put(outer.lerp(joinOut, join));
            const ripple = 1 + 0.035 * Math.sin(t * 38);
            inner.copy(center).addScaledVector(up, -r * 0.7);
            outer.copy(center).addScaledVector(up, -(r + height * ripple * 0.75 * smoothstep(0.12, 0.6, t)));
            outer.y = Math.max(outer.y, 0.006);
            put(inner);
            put(outer);
        }
        position.needsUpdate = normal.needsUpdate = true;
    }

    // --- Ossa della pelle -----------------------------------------------------------------------
    /** Matrici delle ossa come spostamento rispetto alla posa di riposo. */
    updateSkin() {
        const bone = (i) => this.bones[i].matrix;
        const breath = 1 + this.breath * 0.014;
        bone(BONE.hips).copy(this.hips.matrix).scale(_v.set(breath, 1, breath)).multiply(HIPS_INV);
        bone(BONE.chest).copy(this.chestM).multiply(CHEST_INV);
        bone(BONE.head).copy(this.headM).multiply(NECK_INV);

        const chestQ = new THREE.Quaternion().setFromRotationMatrix(_m.extractRotation(this.chestM));
        this.limbs.forEach((L, k) => {
            const base = L.arm ? chestQ : this.hips.quaternion;
            this.limbBone(bone(BONE.limbs + k * 2), L.rest[0], L.rest[1], L.start, L.elbow, base, !L.arm);
            this.limbBone(bone(BONE.limbs + k * 2 + 1), L.rest[1], L.rest[2], L.elbow, L.tip, base, !L.arm);
            this.touchLimbs[k][0].position.lerpVectors(L.start, L.elbow, 0.8);
            this.touchLimbs[k][1].position.lerpVectors(L.elbow, L.tip, 0.6);
        });

        const basis = (dir, up) => new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(dir, up), up, dir);
        const liveUp = new THREE.Vector3();
        for (let i = 0; i < TAIL_LINKS; i++) {
            const restDir = new THREE.Vector3().subVectors(this.tailRest[i + 1], this.tailRest[i]).normalize();
            const restUp = new THREE.Vector3(0, 1, 0).addScaledVector(restDir, -restDir.y).normalize();
            const dir = new THREE.Vector3().subVectors(this.tailLine[i + 1], this.tailLine[i]).normalize();
            this.tailUpAt((i + 0.5) / TAIL_LINKS, dir, liveUp);
            // Ogni osso si allunga quanto il suo tratto di curva: i vicini combaciano e la pelle resta liscia.
            const stretch = this.tailLine[i + 1].distanceTo(this.tailLine[i]) / this.tailRest[i + 1].distanceTo(this.tailRest[i]);
            const m = bone(BONE.tail + i).multiplyMatrices(basis(dir, liveUp).scale(_v.set(1, 1, stretch)), basis(restDir, restUp).transpose());
            pinTo(m, this.tailRest[i], this.tailLine[i]);
        }
        this.touchTail.forEach((volume, i) => volume.position.copy(this.tailBones[i + 1]));
        for (const b of this.bones) b.matrixWorldNeedsUpdate = true;
    }

    /** Osso di un arto: porta il segmento a riposo (ra→rb) su quello attuale (a→b). */
    limbBone(m, ra, rb, a, b, base, stretch) {
        const rest = new THREE.Vector3().subVectors(rb, ra);
        const now = new THREE.Vector3().subVectors(b, a);
        const k = stretch ? clamp(now.length() / rest.length(), 0.55, 1.6) : 1;
        rest.normalize();
        now.normalize();
        _q.setFromUnitVectors(_v.copy(rest).applyQuaternion(base), now).multiply(base);
        m.makeRotationFromQuaternion(_q);
        if (k !== 1) m.multiply(stretchAlong(rest, k));
        pinTo(m, ra, a);
    }
}
