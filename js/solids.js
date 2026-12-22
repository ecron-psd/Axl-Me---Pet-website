// Ingombri dei mobili: forme semplici (scatole e cilindri) da cui coda, mani e branchie stanno fuori.
// Coordinate della stanza.
import * as THREE from "three";
import { clamp } from "./noise.js";

const _n = new THREE.Vector3();

/** Scatola girata di `yaw` attorno alla verticale. half = mezze misure. */
export function box(x, y, z, half, yaw = 0, name = "") {
    const [hx, hy, hz] = half;
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    return {
        name, x, z, reach: Math.hypot(hx, hz),
        /** Distanza di p dalla superficie (negativa dentro) e direzione per uscirne. */
        nearest(p, normal) {
            const dx = p.x - x;
            const dz = p.z - z;
            const l = [dx * c - dz * s, p.y - y, dx * s + dz * c];
            const over = [Math.abs(l[0]) - hx, Math.abs(l[1]) - hy, Math.abs(l[2]) - hz];
            const n = [0, 0, 0];
            let d;
            if (Math.max(...over) > 0) {
                over.forEach((o, i) => { n[i] = Math.max(0, o) * Math.sign(l[i]); });
                d = Math.hypot(...n);
                for (let i = 0; i < 3; i++) n[i] /= d;
            } else {
                const i = over.indexOf(Math.max(...over));
                n[i] = Math.sign(l[i]) || 1;
                d = over[i];
            }
            normal.set(n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c);
            return d;
        },
    };
}

/** Cilindro verticale tra le quote y0 e y1. */
export function cylinder(x, z, r, y0, y1, name = "") {
    return {
        name, x, z, reach: r,
        nearest(p, normal) {
            const dx = p.x - x;
            const dz = p.z - z;
            const flat = Math.hypot(dx, dz) || 1e-4;
            const side = flat - r;
            const cap = Math.abs(p.y - (y0 + y1) / 2) - (y1 - y0) / 2;
            const up = Math.sign(p.y - (y0 + y1) / 2) || 1;
            if (side > 0 && cap > 0) {
                const d = Math.hypot(side, cap);
                normal.set(((dx / flat) * side) / d, (up * cap) / d, ((dz / flat) * side) / d);
                return d;
            }
            if (side > cap) normal.set(dx / flat, 0, dz / flat);
            else normal.set(0, up, 0);
            return Math.max(side, cap);
        },
    };
}

export class Solids {
    constructor(list = []) {
        this.list = list;
    }

    add(...solids) {
        this.list.push(...solids);
    }

    /** Quanto spazio c'è tra p e l'ostacolo più vicino. */
    clearance(p) {
        return this.list.reduce((d, solid) => Math.min(d, solid.nearest(p, _n)), Infinity);
    }

    /** Porta p ad almeno `radius` da ogni ostacolo. Restituisce true se l'ha spostato. */
    push(p, radius) {
        let moved = false;
        for (let i = 0; i < 4; i++) {
            let clean = true;
            for (const solid of this.list) {
                const depth = radius - solid.nearest(p, _n);
                if (depth <= 1e-4) continue;
                p.addScaledVector(_n, clamp(depth, 0, 2));
                clean = false;
            }
            if (clean) break;
            moved = true;
        }
        return moved;
    }
}
