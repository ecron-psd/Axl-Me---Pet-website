// Pelle unica: unione morbida di volumi (SDF) -> surface nets -> vertici proiettati sulla superficie.
import * as THREE from "three";
import { smoothstep, clamp } from "./noise.js";
const mix = (a, b, t) => a + (b - a) * t;
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
/** Cono tondo tra a e b; restituisce la distanza e lascia t in cone.t */
export function cone(p, a, b, ra, rb) {
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], x = p[0] - a[0], y = p[1] - a[1], z = p[2] - a[2];
    const t = clamp((x * bx + y * by + z * bz) / (bx * bx + by * by + bz * bz), 0, 1);
    cone.t = t;
    const u = x - bx * t, v = y - by * t, w = z - bz * t;
    return Math.sqrt(u * u + v * v + w * w) - mix(ra, rb, t);
}
/** Catena di coni tondi [x, y, z, raggio]; in chain.u la posizione lungo la catena. */
export function chain(p, nodes, k = 0.05) {
    let d = 9, best = 9; chain.u = 0;
    for (let i = 0; i < nodes.length - 1; i++) {
        const c = cone(p, nodes[i], nodes[i + 1], nodes[i][3], nodes[i + 1][3]);
        if (c < best) { best = c; chain.u = i + cone.t; }
        d = smin(d, c, k);
    }
    return d;
}
export function surfaceNets(f, min, max, h) {
    const n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / h) + 1), [nx, ny, nz] = n;
    const v = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k), p = [0, 0, 0];
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx;) {
        p[0] = min[0] + i * h; p[1] = min[1] + j * h; p[2] = min[2] + k * h;
        const d = f(p); v[id(i, j, k)] = d;
        // lontano dalla superficie si saltano campioni
        let s = 1; const skip = Math.floor((Math.abs(d) * 0.5) / h) - 1;
        while (s <= skip && i + s < nx) { v[id(i + s, j, k)] = d; s++; }
        i += s;
    }
    const map = new Int32Array(v.length).fill(-1), pos = [], idx = [];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        let c = 0, x = 0, y = 0, z = 0;
        const g = (a, b, e) => v[id(i + a, j + b, k + e)];
        const edge = (a, b, e, A, B, E) => { const u = g(a, b, e), w = g(A, B, E); if (u < 0 !== w < 0) { const t = u / (u - w); x += mix(a, A, t); y += mix(b, B, t); z += mix(e, E, t); c++; } };
        for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { edge(0, a, b, 1, a, b); edge(a, 0, b, a, 1, b); edge(a, b, 0, a, b, 1); }
        if (c) { map[id(i, j, k)] = pos.length / 3; pos.push(min[0] + (i + x / c) * h, min[1] + (j + y / c) * h, min[2] + (k + z / c) * h); }
    }
    const quad = (a, b, c, d, flip) => { if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const u = v[id(i, j, k)] < 0;
        if (u !== v[id(i + 1, j, k)] < 0) quad(map[id(i, j - 1, k - 1)], map[id(i, j, k - 1)], map[id(i, j, k)], map[id(i, j - 1, k)], !u);
        if (u !== v[id(i, j + 1, k)] < 0) quad(map[id(i - 1, j, k - 1)], map[id(i - 1, j, k)], map[id(i, j, k)], map[id(i, j, k - 1)], !u);
        if (u !== v[id(i, j, k + 1)] < 0) quad(map[id(i - 1, j - 1, k)], map[id(i, j - 1, k)], map[id(i, j, k)], map[id(i - 1, j, k)], !u);
    }
    // proiezione sulla superficie e normali dal gradiente
    const P = new Float32Array(pos), N = new Float32Array(P.length), e = 0.004;
    for (let i = 0; i < P.length; i += 3) {
        const q = [P[i], P[i + 1], P[i + 2]]; let g, l;
        for (let it = 0; it < 2; it++) {
            g = [0, 1, 2].map((a) => { const o = q[a]; q[a] = o + e; const u = f(q); q[a] = o - e; const w = f(q); q[a] = o; return (u - w) / (2 * e); });
            l = Math.hypot(...g) || 1;
            if (it < 1) { const d = clamp(f(q), -h, h) / l; for (let a = 0; a < 3; a++) q[a] -= (g[a] / l) * d; }
        }
        for (let a = 0; a < 3; a++) { P[i + a] = q[a]; N[i + a] = g[a] / l; }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(P, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(N, 3)); geo.setIndex(idx);
    return geo;
}
