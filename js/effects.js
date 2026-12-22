// Effetti leggeri: bolle di sapone da scoppiare e nuvolette delle pernacchie.
import * as THREE from "three";
import { FLOOR_Y } from "./room.js";

const between = (a, b) => THREE.MathUtils.lerp(a, b, Math.random());

/** Bolle dorate: ne salgono al massimo due alla volta. */
export class Bubbles {
    constructor({ scene, glowTex }) {
        this.scene = scene;
        this.items = [];
        this.timer = 10;
        this.geo = new THREE.SphereGeometry(0.28, 32, 20);
        this.mat = new THREE.MeshPhysicalMaterial({
            color: "#fff2c8", roughness: 0.02, metalness: 0, iridescence: 1, iridescenceIOR: 1.33,
            iridescenceThicknessRange: [200, 700], clearcoat: 1, transparent: true, opacity: 0.4,
            depthWrite: false, envMapIntensity: 2.4, emissive: "#ffc04a", emissiveIntensity: 0.12,
        });
        this.glintMat = new THREE.SpriteMaterial({
            map: glowTex, color: "#fff1c4", transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending,
        });
    }

    spawn(bounds) {
        const g = new THREE.Group();
        const glint = new THREE.Sprite(this.glintMat);
        glint.scale.setScalar(0.2);
        glint.position.set(-0.09, 0.1, 0.16);
        g.add(new THREE.Mesh(this.geo, this.mat), glint);
        g.position.set(between(bounds.minX, bounds.maxX), FLOOR_Y + 0.6, between(-1.2, 2.2));
        g.scale.setScalar(0.01);
        this.scene.add(g);
        this.items.push({ g, seed: Math.random() * 10, popping: 0, age: 0 });
    }

    /** Oggetti ancora interi, da cercare sotto il puntatore. */
    get targets() {
        return this.items.filter((b) => !b.popping).map((b) => b.g);
    }

    pop(object) {
        const bubble = this.items.find((b) => b.g === object);
        if (bubble) bubble.popping = 0.01;
    }

    remove(bubble) {
        this.scene.remove(bubble.g);
        this.items = this.items.filter((b) => b !== bubble);
    }

    update(dt, time, motion, { bounds, asleep }) {
        this.timer -= dt;
        if (this.timer <= 0 && this.items.length < 2 && !asleep) {
            this.spawn(bounds);
            this.timer = between(12, 24);
        }
        for (const b of [...this.items]) {
            b.age += dt;
            if (b.popping) {
                b.popping += dt * 5;
                b.g.scale.setScalar(1 + b.popping * 0.6);
                b.g.visible = b.popping < 0.6;
                if (b.popping > 1) this.remove(b);
                continue;
            }
            const wobble = 1 + Math.sin(time * 6 + b.seed) * 0.03;
            b.g.scale.set(wobble, 2 - wobble, wobble).multiplyScalar(Math.min(1, b.age * 2));
            b.g.position.x += Math.sin(time * 0.9 + b.seed) * 0.22 * dt;
            b.g.position.y += 0.26 * dt * motion;
            b.g.position.z += Math.cos(time * 0.7 + b.seed) * 0.1 * dt;
            if (b.g.position.y > FLOOR_Y + 7) this.remove(b);
        }
    }
}

// Quante nuvolette e quanto grandi, per tipo di pernacchia.
const PUFF_LOOK = {
    secca: [4, 0.6], tremolante: [7, 1], umida: [8, 1], raffica: [9, 0.7], sibilo: [3, 0.5], sbuffo: [12, 1.6], tromba: [10, 1.3],
};

export class Puffs {
    constructor({ scene, glowTex }) {
        this.scene = scene;
        this.items = [];
        this.mat = new THREE.SpriteMaterial({ map: glowTex, color: "#d9e89a", transparent: true, opacity: 0.6, depthWrite: false });
    }

    /** Sbuffo da `origin`, spinto nella direzione `back`. */
    burst(kind, origin, back) {
        const [count, size] = PUFF_LOOK[kind] || [6, 1];
        const jitter = (r) => (Math.random() - 0.5) * r;
        for (let i = 0; i < count; i++) {
            const sprite = new THREE.Sprite(this.mat.clone());
            if (kind === "sbuffo") sprite.material.color.set("#c8dc78");
            sprite.position.copy(origin).add(new THREE.Vector3(jitter(0.4), Math.random() * 0.2, jitter(0.4)));
            sprite.scale.setScalar(0.12);
            this.scene.add(sprite);
            this.items.push({
                sprite, size, age: -i * (kind === "raffica" ? 0.11 : 0.05),
                vel: new THREE.Vector3(jitter(0.6) + back.x * 0.6, between(0.3, 0.65), jitter(0.6) + back.z * 0.6),
            });
        }
    }

    update(dt) {
        const LIFE = 1.6;
        for (const p of this.items) {
            p.age += dt;
            if (p.age < 0) continue;
            p.sprite.position.addScaledVector(p.vel, dt);
            p.vel.multiplyScalar(0.97);
            p.sprite.scale.setScalar((0.2 + p.age * 0.9) * p.size);
            p.sprite.material.opacity = Math.max(0, 0.6 * (1 - p.age / LIFE));
            if (p.age > LIFE) {
                this.scene.remove(p.sprite);
                p.sprite.material.dispose();
            }
        }
        this.items = this.items.filter((p) => p.age <= LIFE);
    }
}
