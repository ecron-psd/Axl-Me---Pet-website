// Percorsi sul pavimento: aggira gli ostacoli rotondi della stanza.
// Se la via è libera si va dritti; altrimenti si cerca la strada su una griglia.
import { clamp } from "./noise.js";

const CELL = 0.25;
const NEIGHBOURS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.42], [1, -1, 1.42], [-1, 1, 1.42], [-1, -1, 1.42]];

/** true se il segmento a→b non attraversa nessun cerchio { x, z, r }. */
function clearLine(a, b, circles) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz || 1e-6;
    return circles.every((c) => {
        const t = clamp(((c.x - a.x) * dx + (c.z - a.z) * dz) / len2, 0, 1);
        return Math.hypot(a.x + dx * t - c.x, a.z + dz * t - c.z) >= c.r;
    });
}

/**
 * Prossimo punto verso cui camminare per arrivare a `goal`, oppure null se non ci si arriva.
 * circles: ostacoli già allargati dell'ingombro di chi cammina. limits: { minX, maxX, minZ, maxZ }.
 */
export function nextWaypoint(start, goal, circles, limits) {
    if (clearLine(start, goal, circles)) return goal;
    const cols = Math.floor((limits.maxX - limits.minX) / CELL) + 1;
    const rows = Math.floor((limits.maxZ - limits.minZ) / CELL) + 1;
    const point = (i) => ({ x: limits.minX + (i % cols) * CELL, z: limits.minZ + Math.floor(i / cols) * CELL });
    const free = Array.from({ length: cols * rows }, (_, i) => {
        const p = point(i);
        return circles.every((c) => Math.hypot(p.x - c.x, p.z - c.z) >= c.r + 0.02);
    });
    /** Cella libera più vicina a un punto (che può stare al bordo di un ostacolo). */
    const nearestCell = (p) => {
        let best = -1;
        let bestD = 0.8;
        free.forEach((ok, i) => {
            const q = point(i);
            const d = Math.hypot(q.x - p.x, q.z - p.z);
            if (ok && d < bestD) {
                bestD = d;
                best = i;
            }
        });
        return best;
    };
    const from = nearestCell(start);
    const to = nearestCell(goal);
    if (from < 0 || to < 0) return null;

    // Distanze calcolate dall'arrivo: poi basta scendere dalla partenza.
    const cost = new Float32Array(free.length).fill(Infinity);
    cost[to] = 0;
    let queue = [to];
    while (queue.length) {
        const later = [];
        for (const i of queue) {
            for (const [cx, cz, step] of NEIGHBOURS) {
                const x = (i % cols) + cx;
                const j = i + cx + cz * cols;
                if (x < 0 || x >= cols || !free[j] || cost[i] + step >= cost[j]) continue;
                cost[j] = cost[i] + step;
                later.push(j);
            }
        }
        queue = later;
    }
    if (cost[from] === Infinity) return null;

    // Il punto più lontano del percorso che si vede in linea retta: niente zig-zag sulla griglia.
    let result = point(from);
    for (let i = from; i !== to;) {
        for (const [cx, cz] of NEIGHBOURS) {
            const j = i + cx + cz * cols;
            if (free[j] && Math.abs((j % cols) - (i % cols)) <= 1 && cost[j] < cost[i]) {
                i = j;
                break;
            }
        }
        if (clearLine(start, point(i), circles)) result = point(i);
    }
    return result;
}
