// Giochi con cui Axl interagisce: palla, sacco da boxe e xilofono.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { createBall } from "./toys.js";
import { clamp } from "./noise.js";

const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();

const gloss = (color, roughness = 0.32) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.7, clearcoatRoughness: 0.2 });

function part(geo, mat, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    return m;
}

// --- Palla ------------------------------------------------------------------------------
const BALL_R = 0.42;

export class Ball {
    constructor(env) {
        this.env = env;
        this.mesh = createBall(BALL_R);
        this.pos = this.mesh.position;
        this.vel = new THREE.Vector3();
        this.pos.set(1.9, env.floorAt(1.9, 1.2) + BALL_R, 1.2);
        this.area = { minX: -4.4, maxX: 4.4, minZ: -2.3, maxZ: 2.2 };
    }

    get speed() {
        return Math.hypot(this.vel.x, this.vel.z);
    }

    kick(dir, power) {
        this.vel.x += dir.x * power;
        this.vel.z += dir.z * power;
    }

    /** Limiti in base a quanto si vede della stanza: la palla non esce dalla portata di Axl. */
    setBounds(bounds) {
        this.area.maxX = Math.min(4.4, bounds.maxX + 1);
        this.area.minX = -this.area.maxX;
    }

    /** obstacles: [{ x, z, r, soft }]; soft = si lascia spingere (Axl). */
    update(dt, obstacles) {
        const { pos, vel, area } = this;
        vel.multiplyScalar(Math.exp(-0.85 * dt));
        pos.addScaledVector(vel, dt);
        for (const o of obstacles) this.collide(o);
        this.bounceOnEdge("x", area.minX, area.maxX);
        this.bounceOnEdge("z", area.minZ, area.maxZ);
        pos.y = this.env.floorAt(pos.x, pos.z) + BALL_R;
        // Rotola davvero.
        if (this.speed > 1e-3) {
            _axis.set(vel.z, 0, -vel.x).normalize();
            this.mesh.quaternion.premultiply(_q.setFromAxisAngle(_axis, (this.speed * dt) / BALL_R));
        }
    }

    bounceOnEdge(axis, min, max) {
        const p = this.pos[axis];
        if (p >= min && p <= max) return;
        this.pos[axis] = clamp(p, min, max);
        const inward = p < min ? 1 : -1;
        this.vel[axis] = inward * Math.max(Math.abs(this.vel[axis]) * 0.7, 0.25);
    }

    collide({ x, z, r, soft = false }) {
        const { pos, vel } = this;
        const dx = pos.x - x;
        const dz = pos.z - z;
        const d = Math.hypot(dx, dz);
        const min = r + BALL_R;
        if (d >= min || d < 1e-4) return;
        const nx = dx / d;
        const nz = dz / d;
        pos.x = x + nx * min;
        pos.z = z + nz * min;
        const toward = vel.x * nx + vel.z * nz;
        const bounce = toward < 0 ? -(soft ? 1.8 : 1.6) * toward : 0;
        const push = bounce + (soft ? 0.4 : 0);
        vel.x += nx * push;
        vel.z += nz * push;
    }
}

// --- Sacco da boxe a molla -----------------------------------------------------------------
export class PunchingBag {
    constructor(env, x, z) {
        Object.assign(this, { x, z, r: 0.5, kind: "bag" });
        this.object = new THREE.Group();
        this.object.position.set(x, env.floorAt(x, z), z);
        const black = gloss("#1a181c", 0.45);
        const red = gloss("#d5241c");
        const white = gloss("#f7f1e6", 0.5);
        const base = part(new THREE.CylinderGeometry(0.52, 0.62, 0.16, 48), black, 0, 0.08, 0);
        const coil = new THREE.CatmullRomCurve3(Array.from({ length: 60 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.7) * 0.1, i * 0.0062, Math.sin(i * 0.7) * 0.1)));
        const spring = part(new THREE.TubeGeometry(coil, 240, 0.022, 8), new THREE.MeshStandardMaterial({ color: "#c9ccd1", metalness: 0.85, roughness: 0.3 }), 0, 0.16, 0);
        // Tutto quello che sta sopra la molla oscilla attorno a questo perno.
        this.pivot = new THREE.Group();
        this.pivot.position.y = 0.2;
        this.pivot.add(
            part(new THREE.CylinderGeometry(0.06, 0.06, 0.6, 20), black, 0, 0.45, 0),
            part(new THREE.CapsuleGeometry(0.4, 0.62, 16, 48), red, 0, 1.3, 0),
            part(new THREE.CylinderGeometry(0.408, 0.408, 0.1, 48), white, 0, 1.52, 0),
            part(new THREE.CylinderGeometry(0.408, 0.408, 0.1, 48), white, 0, 1.08, 0),
        );
        this.object.add(base, spring, this.pivot);
        this.tilt = new THREE.Vector2();
        this.vel = new THREE.Vector2();
        env.group.add(this.object);
        env.groundShadow(x, z, 1.9, 1.9, 0, 0.8);
        env.clickable(this.object, "bag");
    }

    hit(dir, power = 1) {
        this.vel.x += dir.x * 5 * power;
        this.vel.y += dir.z * 5 * power;
    }

    update(dt) {
        // Molla smorzata; passi brevi per restare stabile.
        for (let i = 0; i < 4; i++) {
            const h = dt / 4;
            this.vel.addScaledVector(this.tilt, -90 * h).multiplyScalar(Math.exp(-2.6 * h));
            this.tilt.addScaledVector(this.vel, h).clampLength(0, 0.6);
        }
        this.pivot.rotation.set(this.tilt.y, 0, -this.tilt.x);
    }
}

// --- Xilofono -----------------------------------------------------------------------------
const BAR_COLORS = ["#d5241c", "#ff7a1a", "#ffc21f", "#5fa36a", "#3fae8a", "#2448d0", "#7a4fd0", "#d6227a"];
const BAR_Y = 1.02; // altezza delle barre: a portata di mano di Axl
export const XYLO_TUNE = [0, 1, 2, 0, 0, 1, 2, 0, 2, 3, 4, 2, 3, 4]; // Fra Martino

export class Xylophone {
    constructor(env, x, z) {
        Object.assign(this, { x, z, r: 0.65, kind: "xylo" });
        this.object = new THREE.Group();
        this.object.position.set(x, env.floorAt(x, z), z);
        const wood = new THREE.MeshStandardMaterial({ color: "#c79a5b", roughness: 0.6 });
        const peg = gloss("#f7f1e6");
        for (const s of [-1, 1]) {
            const rail = part(new RoundedBoxGeometry(1.42, 0.08, 0.08, 3, 0.03), wood, 0, BAR_Y - 0.07, s * 0.16);
            rail.rotation.y = s * 0.07;
            this.object.add(rail);
            for (const e of [-1, 1]) {
                const leg = part(new THREE.CylinderGeometry(0.04, 0.03, BAR_Y - 0.07, 16), wood, e * 0.6, (BAR_Y - 0.07) / 2, s * 0.2);
                leg.rotation.set(s * 0.1, 0, e * -0.08);
                this.object.add(leg);
            }
        }
        this.bars = BAR_COLORS.map((color, i) => {
            const length = 0.62 - i * 0.035;
            const bar = part(new RoundedBoxGeometry(0.145, 0.05, length, 3, 0.022), gloss(color), this.barX(i), BAR_Y, 0);
            for (const s of [-1, 1]) bar.add(part(new THREE.SphereGeometry(0.02, 12, 8), peg, 0, 0.026, s * length * 0.38));
            bar.userData.bar = i;
            this.object.add(bar);
            return { mesh: bar, bounce: 0 };
        });
        env.group.add(this.object);
        env.groundShadow(x, z, 1.9, 1.1, 0, 0.55);
        env.clickable(this.object, "xylo");
    }

    /** Altezza della faccia superiore delle barre da terra. */
    get top() {
        return BAR_Y + 0.025;
    }

    /** Posizione della barra: dal punto di vista di Axl (di fronte a noi) le note gravi sono a destra. */
    barX(i) {
        return (i - 3.5) * 0.165;
    }

    strike(i) {
        this.bars[i].bounce = 1;
    }

    update(dt, time) {
        for (const b of this.bars) {
            b.bounce *= Math.exp(-dt * 7);
            b.mesh.position.y = BAR_Y - 0.035 * b.bounce * Math.abs(Math.sin(time * 30));
        }
    }
}
