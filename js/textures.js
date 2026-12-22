// Texture procedurali: pelle squamata dell'axolotl, sabbia, corteccia.
import * as THREE from "three";
import { mulberry32, createNoise2D, fbm2, smoothstep } from "./noise.js";

/** Varianti di colore (morph) reali dell'axolotl. */
export const MORPHS = {
    leucistico: {
        label: "Leucistico", level: 1,
        base: "#f1c9c3", belly: "#f8e2dc", dorsal: "#e6b0ab",
        spots: { color: "#4b3a42", count: 70, size: [1.5, 4], alpha: 0.55, area: "dorsal" },
        flecks: null,
        gill: "#d8455f", gillGlow: 0.18, eye: "black",
        sheen: "#ffd9e0", sss: "#ff6f86", iridescence: 0, glow: 0,
    },
    selvatico: {
        label: "Selvatico", level: 2,
        base: "#56573a", belly: "#8d8866", dorsal: "#3f4129",
        spots: { color: "#1f2016", count: 520, size: [3, 11], alpha: 0.7, area: "all" },
        flecks: { color: "#c9b26a", count: 900, size: [0.8, 2.2], alpha: 0.65 },
        gill: "#5d3f43", gillGlow: 0.05, eye: "gold",
        sheen: "#b7b38a", sss: "#6d5a3a", iridescence: 0.25, glow: 0,
    },
    dorato: {
        label: "Dorato albino", level: 4,
        base: "#f0c45e", belly: "#f7dfa2", dorsal: "#e3ad45",
        spots: null,
        flecks: { color: "#fff4c4", count: 1400, size: [0.8, 2.4], alpha: 0.8 },
        gill: "#ee7d6a", gillGlow: 0.2, eye: "albino",
        sheen: "#fff0c0", sss: "#ff9a5a", iridescence: 0.55, glow: 0,
    },
    rame: {
        label: "Rame", level: 6,
        base: "#c58e62", belly: "#e2bf9e", dorsal: "#b07a50",
        spots: { color: "#7b4a2d", count: 650, size: [1.5, 5], alpha: 0.75, area: "all" },
        flecks: null,
        gill: "#c85f55", gillGlow: 0.14, eye: "copper",
        sheen: "#f2c6a2", sss: "#ff7c5a", iridescence: 0.1, glow: 0,
    },
    melanico: {
        label: "Melanico", level: 8,
        base: "#26272b", belly: "#34353b", dorsal: "#1b1c20",
        spots: null, flecks: null,
        gill: "#3b2a35", gillGlow: 0.04, eye: "black",
        sheen: "#7a8796", sss: "#2c2a40", iridescence: 0.15, glow: 0,
    },
    gfp: {
        label: "GFP fluorescente", level: 10,
        base: "#ecd3c6", belly: "#f6e6dc", dorsal: "#dfc0b2",
        spots: { color: "#5a4a52", count: 40, size: [1.5, 3], alpha: 0.4, area: "dorsal" },
        flecks: null,
        gill: "#e24a6a", gillGlow: 0.25, eye: "black",
        sheen: "#d8ffe0", sss: "#7dffa8", iridescence: 0, glow: 1,
    },
};

function canvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
}

function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function finishTexture(c, { srgb = false, repeat = [1, 1], wrap = true } = {}) {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
}

/** Converte una mappa d'altezza (tileable) in normal map. */
function heightToNormal(height, size, strength, ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
            const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
            // Convenzione OpenGL: la riga 0 del canvas corrisponde a v = 1.
            let nx = -dx;
            let ny = dy;
            let nz = 1;
            const len = Math.hypot(nx, ny, nz);
            nx /= len; ny /= len; nz /= len;
            const i = (y * size + x) * 4;
            d[i] = (nx * 0.5 + 0.5) * 255;
            d[i + 1] = (ny * 0.5 + 0.5) * 255;
            d[i + 2] = (nz * 0.5 + 0.5) * 255;
            d[i + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);
}

/**
 * Pelle a scaglie: celle di Voronoi bombate e leggermente embricate,
 * con solchi tra una scaglia e l'altra e micro-rugosità.
 * Restituisce normal map e mappa ORM (R = occlusione, G = rugosità).
 */
export function createScaleMaps({ size = 512, cells = 18, seed = 11 } = {}) {
    const rand = mulberry32(seed);
    const pts = new Float32Array(cells * cells * 2);
    const bumpiness = new Float32Array(cells * cells);
    for (let j = 0; j < cells; j++) {
        for (let i = 0; i < cells; i++) {
            const k = j * cells + i;
            pts[k * 2] = i + 0.18 + rand() * 0.64;
            pts[k * 2 + 1] = j + 0.18 + rand() * 0.64;
            bumpiness[k] = 0.75 + rand() * 0.5;
        }
    }
    const noise = createNoise2D(seed + 3, 64);
    const height = new Float32Array(size * size);
    const crevice = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const gx = (x / size) * cells;
            const gy = (y / size) * cells;
            const cx = Math.floor(gx);
            const cy = Math.floor(gy);
            let f1 = 9;
            let f2 = 9;
            let bx = 0;
            let bk = 0;
            for (let oy = -1; oy <= 1; oy++) {
                for (let ox = -1; ox <= 1; ox++) {
                    const ix = cx + ox;
                    const iy = cy + oy;
                    const wx = (ix + cells) % cells;
                    const wy = (iy + cells) % cells;
                    const k = wy * cells + wx;
                    const px = pts[k * 2] + (ix - wx);
                    const py = pts[k * 2 + 1] + (iy - wy);
                    // Celle allungate lungo il corpo, come scaglie sovrapposte.
                    const d = Math.hypot((gx - px) * 0.82, gy - py);
                    if (d < f1) {
                        f2 = f1;
                        f1 = d;
                        bx = px;
                        bk = k;
                    } else if (d < f2) {
                        f2 = d;
                    }
                }
            }
            const edge = f2 - f1;
            const dome = smoothstep(0, 0.42, edge);
            const tilt = (bx - gx) * 0.35 * dome; // embricatura
            const fine = fbm2(noise, (x / size) * 64, (y / size) * 64, 3);
            const i = y * size + x;
            height[i] = dome * 0.9 * bumpiness[bk] + tilt + fine * 0.22;
            crevice[i] = 1 - smoothstep(0, 0.16, edge);
        }
    }

    const nc = canvas(size, size);
    heightToNormal(height, size, 3.2, nc.getContext("2d"));

    const oc = canvas(size, size);
    const octx = oc.getContext("2d");
    const img = octx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) {
        const n = noise((i % size) / size * 32, Math.floor(i / size) / size * 32);
        img.data[i * 4] = (1 - crevice[i] * 0.55) * 255;
        img.data[i * 4 + 1] = Math.min(1, 0.3 + crevice[i] * 0.3 + n * 0.12) * 255;
        img.data[i * 4 + 2] = 0;
        img.data[i * 4 + 3] = 255;
    }
    octx.putImageData(img, 0, 0);

    return {
        normal: finishTexture(nc, { repeat: [7, 3] }),
        orm: finishTexture(oc, { repeat: [7, 3] }),
    };
}

/** Converte il parametro v della sezione nell'angolo reale (vedi axolotl.js). */
export const vToPhi = (v) => Math.PI * 2 * v + 0.4 * Math.sin(Math.PI * 4 * v);

/** Colore della pelle per un morph: ventre chiaro, dorso più scuro, macchie e riflessi. */
export function createSkinColor(morphKey, { width = 1024, height = 512, seed = 5 } = {}) {
    const m = MORPHS[morphKey];
    const c = canvas(width, height);
    const ctx = c.getContext("2d");
    const img = ctx.createImageData(width, height);
    const d = img.data;
    const base = hexToRgb(m.base);
    const belly = hexToRgb(m.belly);
    const dorsal = hexToRgb(m.dorsal);
    const noise = createNoise2D(seed, 32);

    for (let y = 0; y < height; y++) {
        const v = 1 - (y + 0.5) / height;
        const s = Math.sin(vToPhi(v)); // 1 = dorso, -1 = ventre
        const toBelly = 1 - smoothstep(-0.7, 0.15, s);
        const toDorsal = smoothstep(0.35, 1, s);
        for (let x = 0; x < width; x++) {
            const u = x / width;
            const mott = fbm2(noise, u * 24, v * 8, 4) - 0.5;
            const grain = noise(u * 900 % 32, v * 300 % 32) - 0.5;
            const i = (y * width + x) * 4;
            for (let ch = 0; ch < 3; ch++) {
                let col = base[ch] + (belly[ch] - base[ch]) * toBelly;
                col += (dorsal[ch] - col) * toDorsal;
                // Pinna più chiara e traslucida sul bordo.
                const fin = smoothstep(0.985, 1, Math.abs(s)) * smoothstep(0.35, 0.6, u);
                col += (255 - col) * fin * 0.18;
                col *= 1 + mott * 0.22 + grain * 0.05;
                d[i + ch] = Math.max(0, Math.min(255, col));
            }
            d[i + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);

    const rand = mulberry32(seed + 17);
    const paintDots = (spec, soft) => {
        const [r, g, b] = hexToRgb(spec.color);
        for (let n = 0; n < spec.count; n++) {
            const u = rand();
            const v = rand();
            const s = Math.sin(vToPhi(v));
            if (spec.area === "dorsal" && (s < 0.1 || u > 0.75)) continue;
            if (s < -0.6 && rand() < 0.75) continue; // ventre quasi privo di macchie
            const radius = spec.size[0] + rand() * (spec.size[1] - spec.size[0]);
            const x = u * width;
            const y = (1 - v) * height;
            const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
            const a = spec.alpha * (0.5 + rand() * 0.5);
            grad.addColorStop(0, `rgba(${r},${g},${b},${a})`);
            grad.addColorStop(soft ? 0.25 : 0.6, `rgba(${r},${g},${b},${a * 0.8})`);
            grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.ellipse(x, y, radius * (0.8 + rand() * 0.6), radius, rand() * Math.PI, 0, Math.PI * 2);
            ctx.fill();
        }
    };
    if (m.spots) paintDots(m.spots, false);
    if (m.flecks) paintDots({ ...m.flecks, area: "all" }, true);

    return finishTexture(c, { srgb: true, wrap: false });
}

/** Occhio: pupilla nera al polo superiore della sfera, iride colorata attorno. */
export function createEyeTexture(kind) {
    const c = canvas(64, 128);
    const ctx = c.getContext("2d");
    const iris = { black: "#140f12", gold: "#b8913c", albino: "#d98a7a", copper: "#a8603e" }[kind];
    const pupil = kind === "albino" ? "#7a1f2a" : "#020203";
    const g = ctx.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, pupil);
    g.addColorStop(0.16, pupil);
    g.addColorStop(0.2, iris);
    g.addColorStop(0.3, iris);
    g.addColorStop(0.36, "#0c0a0b");
    g.addColorStop(1, "#0c0a0b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 128);
    return finishTexture(c, { srgb: true, wrap: false });
}

/** Sabbia: colore granuloso e normal map con increspature. */
export function createSandMaps({ size = 512, seed = 21 } = {}) {
    const noise = createNoise2D(seed, 64);
    const height = new Float32Array(size * size);
    const cc = canvas(size, size);
    const cctx = cc.getContext("2d");
    const img = cctx.createImageData(size, size);
    const rand = mulberry32(seed);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const u = x / size;
            const v = y / size;
            const warp = fbm2(noise, u * 4, v * 4, 3) * 2.5;
            const ripple = Math.sin((u * 6 + warp) * Math.PI * 2) * 0.5 + 0.5;
            const grain = rand();
            const i = y * size + x;
            height[i] = ripple * 0.6 + fbm2(noise, u * 32, v * 32, 3) * 0.3 + grain * 0.18;
            const tone = 0.82 + fbm2(noise, u * 8, v * 8, 3) * 0.25 + (grain - 0.5) * 0.22;
            const pebble = grain > 0.985 ? 0.55 : 1;
            img.data[i * 4] = 150 * tone * pebble;
            img.data[i * 4 + 1] = 132 * tone * pebble;
            img.data[i * 4 + 2] = 100 * tone * pebble;
            img.data[i * 4 + 3] = 255;
        }
    }
    cctx.putImageData(img, 0, 0);
    const nc = canvas(size, size);
    heightToNormal(height, size, 2.2, nc.getContext("2d"));
    return {
        color: finishTexture(cc, { srgb: true, repeat: [12, 9] }),
        normal: finishTexture(nc, { repeat: [12, 9] }),
    };
}

/** Corteccia / roccia: rumore stirato in una direzione. */
export function createBarkNormal({ size = 256, seed = 33, stretch = 6 } = {}) {
    const noise = createNoise2D(seed, 32);
    const height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const u = x / size;
            const v = y / size;
            height[y * size + x] = fbm2(noise, u * 32, (v * 32) / stretch, 5);
        }
    }
    const nc = canvas(size, size);
    heightToNormal(height, size, 6, nc.getContext("2d"));
    return finishTexture(nc, { repeat: [2, 6] });
}

/** Sprite morbido per particelle e bolle. */
export function createSoftSprite() {
    const c = canvas(64, 64);
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}
