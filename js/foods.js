// Cibo nella stanza: cade dall'alto, rimbalza, resta a terra finché Axl non lo raccoglie o svanisce.
import * as THREE from "three";
import { createFood } from "./toys.js";
import { TAU } from "./noise.js";

const MAX_ON_FLOOR = 5;
const REST_SECONDS = 30;
const GRAVITY = 9.8;

export class Foods {
    constructor({ scene, env, sound }) {
        Object.assign(this, { scene, env, sound });
        this.items = [];
    }

    spawn(kind, pos) {
        const obj = createFood(kind);
        obj.position.copy(pos);
        obj.rotation.y = Math.random() * TAU;
        this.scene.add(obj);
        this.items.push({ kind, obj, fallSpeed: 0, bounced: false, resting: false, restTime: 0, seed: Math.random() * 10, claimed: false });
        if (this.items.length > MAX_ON_FLOOR) this.remove(this.items.find((f) => !f.claimed));
    }

    remove(food) {
        if (!food) return;
        this.scene.remove(food.obj);
        this.items = this.items.filter((f) => f !== food);
    }

    has(food) {
        return this.items.includes(food);
    }

    nearest(pos) {
        const free = this.items.filter((f) => !f.claimed);
        return free.sort((a, b) => a.obj.position.distanceToSquared(pos) - b.obj.position.distanceToSquared(pos))[0] ?? null;
    }

    update(dt, time) {
        for (const f of [...this.items]) {
            if (f.claimed) continue;
            if (f.resting) this.fade(f, dt);
            else this.fall(f, dt);
            const wiggle = f.obj.userData.wiggle; // il verme si contorce
            if (wiggle) {
                wiggle.rotation.y = Math.sin(time * 5 + f.seed) * 0.25;
                wiggle.rotation.x = Math.sin(time * 7 + f.seed) * 0.15;
            }
        }
    }

    fall(f, dt) {
        const p = f.obj.position;
        f.fallSpeed -= GRAVITY * dt;
        p.y += f.fallSpeed * dt;
        const floor = this.env.floorAt(p.x, p.z) + f.obj.userData.lift;
        if (p.y > floor) return;
        p.y = floor;
        if (!f.bounced && f.fallSpeed < -2) {
            f.fallSpeed *= -0.28;
            f.bounced = true;
            this.sound.plop();
        } else {
            f.resting = true;
            f.fullScale = f.obj.scale.x;
        }
    }

    fade(f, dt) {
        f.restTime += dt;
        const left = 1 - Math.max(0, f.restTime - REST_SECONDS);
        if (left <= 0) this.remove(f);
        else f.obj.scale.setScalar(THREE.MathUtils.clamp(left, 0.01, 1) * f.fullScale);
    }
}
