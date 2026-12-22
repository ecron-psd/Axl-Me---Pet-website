// Rumore procedurale deterministico, usato per texture e geometrie.

export function mulberry32(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const smooth = (t) => t * t * (3 - 2 * t);

/** Value noise 2D ripetibile (tileable) con periodo intero. */
export function createNoise2D(seed, period = 64) {
    const rand = mulberry32(seed);
    const grid = new Float32Array(period * period);
    for (let i = 0; i < grid.length; i++) grid[i] = rand();
    const wrap = (n) => ((n % period) + period) % period;

    return (x, y) => {
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        const sx = smooth(x - xi);
        const sy = smooth(y - yi);
        const x0 = wrap(xi);
        const y0 = wrap(yi);
        const x1 = (x0 + 1) % period;
        const y1 = (y0 + 1) % period;
        const a = grid[y0 * period + x0];
        const b = grid[y0 * period + x1];
        const c = grid[y1 * period + x0];
        const d = grid[y1 * period + x1];
        return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
    };
}

/** Somma di ottave (fBm) normalizzata in [0, 1]. */
export function fbm2(noise, x, y, octaves = 4, gain = 0.5) {
    let amp = 1;
    let freq = 1;
    let sum = 0;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
        sum += noise(x * freq + o * 13, y * freq + o * 7) * amp;
        norm += amp;
        amp *= gain;
        freq *= 2;
    }
    return sum / norm;
}

/** Value noise 3D (non ripetibile) per deformare le rocce. */
export function createNoise3D(seed) {
    const rand = mulberry32(seed);
    const perm = new Uint8Array(512);
    const values = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
        perm[i] = i;
        values[i] = rand();
    }
    for (let i = 255; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [perm[i], perm[j]] = [perm[j], perm[i]];
    }
    for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
    const v = (x, y, z) => values[perm[perm[perm[x & 255] + (y & 255)] + (z & 255)]];

    return (x, y, z) => {
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        const zi = Math.floor(z);
        const fx = smooth(x - xi);
        const fy = smooth(y - yi);
        const fz = smooth(z - zi);
        const lerp = (a, b, t) => a + (b - a) * t;
        const x00 = lerp(v(xi, yi, zi), v(xi + 1, yi, zi), fx);
        const x10 = lerp(v(xi, yi + 1, zi), v(xi + 1, yi + 1, zi), fx);
        const x01 = lerp(v(xi, yi, zi + 1), v(xi + 1, yi, zi + 1), fx);
        const x11 = lerp(v(xi, yi + 1, zi + 1), v(xi + 1, yi + 1, zi + 1), fx);
        return lerp(lerp(x00, x10, fy), lerp(x01, x11, fy), fz);
    };
}

export function fbm3(noise, x, y, z, octaves = 4) {
    let amp = 1;
    let freq = 1;
    let sum = 0;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
        sum += noise(x * freq, y * freq, z * freq) * amp;
        norm += amp;
        amp *= 0.5;
        freq *= 2.03;
    }
    return sum / norm;
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smoothstep = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
};
