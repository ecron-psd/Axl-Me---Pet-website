// Molle smorzate: danno ad Axl i movimenti "morbidi" (code, mani e branchie arrivano dopo il corpo,
// superano un po' il bersaglio e tornano). Passi interni corti: restano stabili anche a pochi fotogrammi.
import * as THREE from "three";
import { V } from "./shapes.js";
import { TAU } from "./noise.js";

const MAX_STEP = 1 / 90;

/** Avanza una molla di un tempo dt chiamando step(h) a passi brevi. */
function substeps(dt, step) {
    const n = Math.ceil(dt / MAX_STEP);
    for (let i = 0; i < n; i++) step(dt / n);
}

class Spring {
    constructor(hz, damping, max) {
        this.k = (TAU * hz) ** 2;
        this.c = 2 * damping * TAU * hz;
        this.max = max; // ritardo massimo
    }
}

/** Punto che insegue un bersaglio nel mondo; `offset` dice quanto è rimasto indietro. */
export class SpringPoint extends Spring {
    constructor(...tuning) {
        super(...tuning);
        this.pos = V();
        this.vel = V();
        this.offset = V();
        this.ready = false;
    }

    step(target, dt) {
        const { pos, vel, offset } = this;
        // Prima volta o spostamento istantaneo: niente frustata.
        if (!this.ready || pos.distanceToSquared(target) > 2) {
            pos.copy(target);
            vel.set(0, 0, 0);
            this.ready = true;
        }
        substeps(dt, (h) => {
            offset.subVectors(target, pos);
            vel.addScaledVector(offset, this.k * h).multiplyScalar(Math.max(0, 1 - this.c * h));
            pos.addScaledVector(vel, h);
        });
        offset.subVectors(pos, target).clampLength(0, this.max);
        pos.addVectors(target, offset);
        return offset;
    }
}

export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Angolo che insegue un altro angolo per la via più breve, con un ritardo massimo. */
export class SpringAngle extends Spring {
    constructor(...tuning) {
        super(...tuning);
        this.value = null;
        this.vel = 0;
    }

    push(impulse) {
        this.vel += impulse;
    }

    step(target, dt) {
        if (this.value === null) this.value = target;
        substeps(dt, (h) => {
            this.vel += wrapAngle(target - this.value) * this.k * h;
            this.vel *= Math.max(0, 1 - this.c * h);
            this.value += this.vel * h;
        });
        const lag = THREE.MathUtils.clamp(wrapAngle(this.value - target), -this.max, this.max);
        this.value = target + lag;
        return this.value;
    }
}
