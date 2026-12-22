// Pelle continua: unione morbida di volumi (SDF) → surface nets → vertici proiettati sulla superficie.
import * as THREE from "three";
import { clamp } from "./noise.js";

const { lerp } = THREE.MathUtils;

/** Unione morbida di due distanze: `k` è la larghezza del raccordo. */
export function smin(a, b, k) {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
}

/** Distanza da un cono tondo tra a e b. Lascia in cone.t la posizione lungo l'asse (0–1). */
export function cone(p, a, b, ra, rb) {
    const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [x, y, z] = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const t = clamp((x * bx + y * by + z * bz) / (bx * bx + by * by + bz * bz), 0, 1);
    cone.t = t;
    const [u, v, w] = [x - bx * t, y - by * t, z - bz * t];
    return Math.sqrt(u * u + v * v + w * w) - lerp(ra, rb, t);
}

/** Catena di coni tondi, nodi [x, y, z, raggio]. Lascia in chain.u la posizione lungo la catena. */
export function chain(p, nodes, k = 0.05) {
    let d = Infinity;
    let best = Infinity;
    chain.u = 0;
    for (let i = 0; i < nodes.length - 1; i++) {
        const c = cone(p, nodes[i], nodes[i + 1], nodes[i][3], nodes[i + 1][3]);
        if (c < best) {
            best = c;
            chain.u = i + cone.t;
        }
        d = i ? smin(d, c, k) : c;
    }
    return d;
}

/** Valori del campo f su una griglia di passo h. Lontano dalla superficie si saltano campioni. */
function sampleField(f, min, h, [nx, ny, nz]) {
    const values = new Float32Array(nx * ny * nz);
    const p = [0, 0, 0];
    for (let k = 0; k < nz; k++) {
        for (let j = 0; j < ny; j++) {
            const row = nx * (j + ny * k);
            for (let i = 0; i < nx;) {
                p[0] = min[0] + i * h;
                p[1] = min[1] + j * h;
                p[2] = min[2] + k * h;
                const d = f(p);
                const run = Math.max(1, Math.floor((Math.abs(d) * 0.5) / h));
                values.fill(d, row + i, row + Math.min(nx, i + run));
                i += run;
            }
        }
    }
    return values;
}

// I 12 spigoli di una cella: [angolo di partenza, asse].
const EDGES = [0, 1, 2].flatMap((axis) => [0, 1].flatMap((a) => [0, 1].map((b) => {
    const corner = [0, 0, 0];
    corner[(axis + 1) % 3] = a;
    corner[(axis + 2) % 3] = b;
    return [corner, axis];
})));

/** Un vertice per ogni cella attraversata dalla superficie, nella media dei punti di taglio. */
function placeVertices(values, min, h, [nx, ny, nz]) {
    const step = [1, nx, nx * ny];
    const vertexOf = new Int32Array(values.length).fill(-1);
    const positions = [];
    for (let k = 0; k < nz - 1; k++) {
        for (let j = 0; j < ny - 1; j++) {
            for (let i = 0; i < nx - 1; i++) {
                const cell = i + j * step[1] + k * step[2];
                const sum = [0, 0, 0];
                let cuts = 0;
                for (const [corner, axis] of EDGES) {
                    const from = cell + corner[0] + corner[1] * step[1] + corner[2] * step[2];
                    const u = values[from];
                    const w = values[from + step[axis]];
                    if (u < 0 === w < 0) continue;
                    for (let a = 0; a < 3; a++) sum[a] += corner[a];
                    sum[axis] += u / (u - w);
                    cuts++;
                }
                if (!cuts) continue;
                vertexOf[cell] = positions.length / 3;
                positions.push(min[0] + (i + sum[0] / cuts) * h, min[1] + (j + sum[1] / cuts) * h, min[2] + (k + sum[2] / cuts) * h);
            }
        }
    }
    return { vertexOf, positions };
}

/** Due triangoli per ogni spigolo della griglia tagliato: uniscono le quattro celle attorno. */
function connect(values, vertexOf, [nx, ny, nz]) {
    const step = [1, nx, nx * ny];
    const index = [];
    for (let k = 1; k < nz - 1; k++) {
        for (let j = 1; j < ny - 1; j++) {
            for (let i = 1; i < nx - 1; i++) {
                const at = i + j * step[1] + k * step[2];
                const inside = values[at] < 0;
                for (let axis = 0; axis < 3; axis++) {
                    if (inside === values[at + step[axis]] < 0) continue;
                    const u = step[(axis + 1) % 3];
                    const v = step[(axis + 2) % 3];
                    const [a, b, c, d] = [at - u - v, at - v, at, at - u].map((cell) => vertexOf[cell]);
                    if (inside) index.push(a, b, c, a, c, d);
                    else index.push(a, c, b, a, d, c);
                }
            }
        }
    }
    return index;
}

/** Porta i vertici esattamente sulla superficie e ricava le normali dal gradiente del campo. */
function project(f, positions, h) {
    const E = 0.004;
    const position = new Float32Array(positions);
    const normal = new Float32Array(position.length);
    const q = [0, 0, 0];
    const g = [0, 0, 0];
    const gradient = () => {
        for (let a = 0; a < 3; a++) {
            const at = q[a];
            q[a] = at + E;
            const up = f(q);
            q[a] = at - E;
            g[a] = (up - f(q)) / (2 * E);
            q[a] = at;
        }
        return Math.hypot(...g) || 1;
    };
    for (let i = 0; i < position.length; i += 3) {
        for (let a = 0; a < 3; a++) q[a] = position[i + a];
        let length = gradient();
        const d = clamp(f(q), -h, h) / length;
        for (let a = 0; a < 3; a++) q[a] -= (g[a] / length) * d;
        length = gradient();
        for (let a = 0; a < 3; a++) {
            position[i + a] = q[a];
            normal[i + a] = g[a] / length;
        }
    }
    return { position, normal };
}

/** Geometria della superficie f = 0 dentro la scatola min–max, con celle di lato h. */
export function surfaceNets(f, min, max, h) {
    const size = [0, 1, 2].map((a) => Math.ceil((max[a] - min[a]) / h) + 1);
    const values = sampleField(f, min, h, size);
    const { vertexOf, positions } = placeVertices(values, min, h, size);
    const { position, normal } = project(f, positions, h);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    geometry.setIndex(connect(values, vertexOf, size));
    return geometry;
}
