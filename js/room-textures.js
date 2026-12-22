// Texture procedurali della stanza: parquet, tappeto shaggy, bouclé, scacchi, poster, foglie.
import * as THREE from "three";
import { mulberry32, createNoise2D, fbm2, smoothstep } from "./noise.js";
import { canvas, finishTexture, heightToNormal } from "./textures.js";

const hash = (a, b) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
};

/**
 * Parquet a listoni di rovere miele: colore, normal map (fughe) e rugosità.
 * La texture contiene 8 file di listoni, ognuno lungo metà della larghezza.
 */
export function createParquetMaps({ size = 1024, rows = 8, seed = 7 } = {}) {
    const noise = createNoise2D(seed, 64);
    const height = new Float32Array(size * size);
    const cc = canvas(size, size);
    const rc = canvas(size, size);
    const cctx = cc.getContext("2d");
    const rctx = rc.getContext("2d");
    const col = cctx.createImageData(size, size);
    const rough = rctx.createImageData(size, size);
    const rowPx = size / rows;
    const offsets = Array.from({ length: rows }, (_, r) => hash(r, seed));

    for (let y = 0; y < size; y++) {
        const row = Math.floor(y / rowPx);
        const vl = (y % rowPx) / rowPx;
        for (let x = 0; x < size; x++) {
            const u = x / size;
            const along = (((u - offsets[row]) % 1) + 1) % 1; // 0..1 lungo la fila
            const plank = Math.floor(along * 2);
            const l = (along * 2) % 1; // 0..1 lungo il listone
            const h = hash(row * 3.1 + plank, seed + 1);
            // Venature: anelli stirati lungo il listone.
            const warp = fbm2(noise, l * 3 + h * 40, vl * 1.5 + h * 17, 3);
            const rings = Math.sin((vl * 5 + warp * 3.2 + h * 9) * Math.PI * 2) * 0.5 + 0.5;
            const fine = fbm2(noise, l * 40 + h * 13, vl * 3 + h * 5, 2);
            const knot = smoothstep(0.82, 0.9, fbm2(noise, l * 6 + h * 21, vl * 2 + h * 3, 2));
            // Fughe tra le file e tra i listoni.
            const edgeV = Math.min(vl, 1 - vl) * rowPx;
            const edgeU = Math.min(l, 1 - l) * (size / 2);
            const gap = smoothstep(0.4, 1.8, Math.min(edgeV, edgeU));
            const i = y * size + x;
            height[i] = gap * (0.85 + fine * 0.15) + rings * 0.04;
            const tone = (0.86 + h * 0.24) * (1 - rings * 0.1 - knot * 0.25) * (0.94 + fine * 0.12);
            const dark = 0.55 + gap * 0.45;
            col.data[i * 4] = Math.min(255, 200 * tone * dark);
            col.data[i * 4 + 1] = Math.min(255, 140 * tone * dark);
            col.data[i * 4 + 2] = Math.min(255, 86 * tone * dark);
            col.data[i * 4 + 3] = 255;
            const r = 0.32 + rings * 0.12 + (1 - gap) * 0.5;
            rough.data[i * 4] = 255;
            rough.data[i * 4 + 1] = r * 255;
            rough.data[i * 4 + 2] = 0;
            rough.data[i * 4 + 3] = 255;
        }
    }
    cctx.putImageData(col, 0, 0);
    rctx.putImageData(rough, 0, 0);
    const nc = canvas(size, size);
    heightToNormal(height, size, 2.5, nc.getContext("2d"));
    return {
        color: finishTexture(cc, { srgb: true }),
        normal: finishTexture(nc),
        roughness: finishTexture(rc),
    };
}

/**
 * Tappeto: scacchi arancio/rosa con bordo fucsia (colore) e ciuffi (altezza nell'alfa),
 * da usare a "gusci" sovrapposti per il pelo lungo.
 */
export function createRugMaps({ cols = 6, rows = 4, size = 1024, seed = 4 } = {}) {
    const noise = createNoise2D(seed, 64);
    const w = size;
    const h = Math.round((size * rows) / cols);
    const cc = canvas(w, h);
    const ctx = cc.getContext("2d");
    const img = ctx.createImageData(w, h);
    const orange = [242, 112, 28];
    const pink = [250, 168, 186];
    const fuchsia = [214, 34, 120];
    const border = 0.09; // in frazione dell'altezza
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const u = x / w;
            const v = y / h;
            const n = (fbm2(noise, u * 24, v * 16, 3) - 0.5) * 0.035; // bordi sfrangiati
            const bx = Math.min(u, 1 - u) * (w / h);
            const by = Math.min(v, 1 - v);
            let c;
            if (Math.min(bx, by) + n < border) c = fuchsia;
            else {
                const iu = (u - border * (h / w)) / (1 - 2 * border * (h / w));
                const iv = (v - border) / (1 - 2 * border);
                const ci = Math.floor(iu * cols + n * 4);
                const cj = Math.floor(iv * rows + n * 4);
                c = (ci + cj) % 2 === 0 ? orange : pink;
            }
            const tone = 0.9 + fbm2(noise, u * 64, v * 40, 2) * 0.2;
            const i = (y * w + x) * 4;
            img.data[i] = Math.min(255, c[0] * tone);
            img.data[i + 1] = Math.min(255, c[1] * tone);
            img.data[i + 2] = Math.min(255, c[2] * tone);
            img.data[i + 3] = 255;
        }
    }
    ctx.putImageData(img, 0, 0);

    // Ciuffi: valore = altezza del filo (0 = base, 1 = punta).
    const ts = 256;
    const tc = canvas(ts, ts);
    const tctx = tc.getContext("2d");
    const tuft = new Float32Array(ts * ts);
    const rand = mulberry32(seed + 9);
    for (let k = 0; k < 2600; k++) {
        const cx = rand() * ts;
        const cy = rand() * ts;
        const r = 1.6 + rand() * 2.6;
        const top = 0.45 + rand() * 0.55;
        for (let oy = -4; oy <= 4; oy++) {
            for (let ox = -4; ox <= 4; ox++) {
                const d = Math.hypot(ox, oy) / r;
                if (d > 1) continue;
                const px = (Math.floor(cx + ox) + ts) % ts;
                const py = (Math.floor(cy + oy) + ts) % ts;
                const val = top * (1 - d * d * 0.6);
                if (val > tuft[py * ts + px]) tuft[py * ts + px] = val;
            }
        }
    }
    const timg = tctx.createImageData(ts, ts);
    for (let i = 0; i < ts * ts; i++) {
        const v = tuft[i] * 255;
        timg.data[i * 4] = timg.data[i * 4 + 1] = timg.data[i * 4 + 2] = v;
        timg.data[i * 4 + 3] = 255;
    }
    tctx.putImageData(timg, 0, 0);
    const tufts = finishTexture(tc, { repeat: [14, 14 * (rows / cols)] });
    tufts.magFilter = THREE.NearestFilter;

    return { color: finishTexture(cc, { srgb: true, wrap: false }), tufts };
}

/** Bouclé: tanti piccoli riccioli di lana (normal map). */
export function createBoucleNormal({ size = 256, seed = 12 } = {}) {
    const rand = mulberry32(seed);
    const height = new Float32Array(size * size);
    for (let k = 0; k < 1400; k++) {
        const cx = rand() * size;
        const cy = rand() * size;
        const r = 2 + rand() * 2.5;
        const ext = Math.ceil(r + 2);
        for (let oy = -ext; oy <= ext; oy++) {
            for (let ox = -ext; ox <= ext; ox++) {
                const d = Math.hypot(ox, oy);
                const ring = Math.max(0, 1 - Math.abs(d - r) / 1.3);
                if (!ring) continue;
                const i = ((Math.floor(cy + oy) + size) % size) * size + ((Math.floor(cx + ox) + size) % size);
                height[i] = Math.max(height[i], ring * (0.6 + rand() * 0.4));
            }
        }
    }
    const nc = canvas(size, size);
    heightToNormal(height, size, 1.6, nc.getContext("2d"));
    return finishTexture(nc, { repeat: [4, 3] });
}

/** Velluto a coste larghe per il divano. */
export function createVelvetNormal({ size = 256, seed = 3 } = {}) {
    const noise = createNoise2D(seed, 32);
    const height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            height[y * size + x] = fbm2(noise, (x / size) * 32, (y / size) * 32, 4) * 0.6;
        }
    }
    const nc = canvas(size, size);
    heightToNormal(height, size, 2, nc.getContext("2d"));
    return finishTexture(nc, { repeat: [3, 3] });
}

/** Scacchi bianco/nero. */
export function createCheckerTexture({ cells = 8, size = 256, repeat = [1, 1] } = {}) {
    const c = canvas(size, size);
    const ctx = c.getContext("2d");
    const s = size / cells;
    for (let j = 0; j < cells; j++) {
        for (let i = 0; i < cells; i++) {
            ctx.fillStyle = (i + j) % 2 ? "#16151a" : "#f4f0e8";
            ctx.fillRect(i * s, j * s, s, s);
        }
    }
    return finishTexture(c, { srgb: true, repeat });
}

/** Poster grafici in stile anni '70. */
export function createPosterTexture(kind) {
    const w = 480;
    const h = 640;
    const c = canvas(w, h);
    const ctx = c.getContext("2d");
    if (kind === 0) {
        // Sole che tramonta a strisce.
        ctx.fillStyle = "#f3ead8";
        ctx.fillRect(0, 0, w, h);
        const stripes = ["#ffb000", "#ff7a1a", "#e8432e", "#d6227a", "#5b2a86"];
        ctx.save();
        ctx.beginPath();
        ctx.arc(w / 2, 330, 170, 0, Math.PI * 2);
        ctx.clip();
        stripes.forEach((s, i) => {
            ctx.fillStyle = s;
            ctx.fillRect(0, 160 + i * 68, w, 68);
        });
        ctx.restore();
        ctx.fillStyle = "#1d1a22";
        ctx.fillRect(40, 560, w - 80, 6);
        ctx.fillRect(40, 580, (w - 80) * 0.4, 6);
    } else {
        // Onde e cerchi su fondo cobalto.
        ctx.fillStyle = "#2343c4";
        ctx.fillRect(0, 0, w, h);
        const waves = ["#ff8fb8", "#ffc53a", "#ff7a1a", "#f3ead8"];
        waves.forEach((col, k) => {
            ctx.strokeStyle = col;
            ctx.lineWidth = 26;
            ctx.lineCap = "round";
            ctx.beginPath();
            for (let x = -20; x <= w + 20; x += 6) {
                const y = 330 + k * 52 + Math.sin(x / 48 + k * 0.9) * 30;
                if (x === -20) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();
        });
        ctx.fillStyle = "#ffc53a";
        ctx.beginPath();
        ctx.arc(150, 170, 80, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ff8fb8";
        ctx.beginPath();
        ctx.arc(330, 150, 50, 0, Math.PI * 2);
        ctx.fill();
    }
    return finishTexture(c, { srgb: true, wrap: false });
}

/** Foglia di monstera con tagli e fori (alfa nel canale colore). */
export function createMonsteraTexture({ size = 256 } = {}) {
    const c = canvas(size, size);
    const ctx = c.getContext("2d");
    const cx = size / 2;
    // Sagoma a cuore, base in basso.
    ctx.fillStyle = "#2f6e35";
    ctx.beginPath();
    ctx.moveTo(cx, size * 0.97);
    ctx.bezierCurveTo(size * 0.12, size * 0.98, -size * 0.02, size * 0.55, size * 0.12, size * 0.28);
    ctx.bezierCurveTo(size * 0.2, size * 0.08, size * 0.4, size * 0.02, cx, size * 0.08);
    ctx.bezierCurveTo(size * 0.6, size * 0.02, size * 0.8, size * 0.08, size * 0.88, size * 0.28);
    ctx.bezierCurveTo(size * 1.02, size * 0.55, size * 0.88, size * 0.98, cx, size * 0.97);
    ctx.fill();
    // Sfumatura e nervature.
    const g = ctx.createLinearGradient(0, 0, size, 0);
    g.addColorStop(0, "rgba(20,60,25,0.35)");
    g.addColorStop(0.5, "rgba(120,190,110,0.12)");
    g.addColorStop(1, "rgba(20,60,25,0.35)");
    ctx.globalCompositeOperation = "source-atop";
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(170,220,140,0.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, size * 0.95);
    ctx.lineTo(cx, size * 0.1);
    ctx.stroke();
    // Tagli dal bordo verso la nervatura centrale, e fori.
    ctx.globalCompositeOperation = "destination-out";
    ctx.lineCap = "round";
    for (let k = 0; k < 6; k++) {
        const t = 0.2 + k * 0.13;
        for (const side of [-1, 1]) {
            ctx.lineWidth = 7 + k;
            ctx.beginPath();
            ctx.moveTo(cx + side * size * 0.06, size * (t + 0.04));
            ctx.quadraticCurveTo(cx + side * size * 0.3, size * (t - 0.02), cx + side * size * 0.6, size * (t - 0.1));
            ctx.stroke();
            if (k % 2 === 0 && k < 5) {
                ctx.beginPath();
                ctx.ellipse(cx + side * size * 0.13, size * (t + 0.1), 6, 11, side * 0.6, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }
    ctx.globalCompositeOperation = "source-over";
    return finishTexture(c, { srgb: true, wrap: false });
}

/** Foglia di pothos a cuore, screziata. */
export function createPothosTexture({ size = 128 } = {}) {
    const c = canvas(size, size);
    const ctx = c.getContext("2d");
    const cx = size / 2;
    ctx.fillStyle = "#3d8a3a";
    ctx.beginPath();
    ctx.moveTo(cx, size * 0.04);
    ctx.bezierCurveTo(size * 0.7, size * 0.35, size * 0.98, size * 0.7, size * 0.75, size * 0.92);
    ctx.bezierCurveTo(size * 0.62, size * 1.0, cx + 4, size * 0.92, cx, size * 0.84);
    ctx.bezierCurveTo(cx - 4, size * 0.92, size * 0.38, size * 1.0, size * 0.25, size * 0.92);
    ctx.bezierCurveTo(size * 0.02, size * 0.7, size * 0.3, size * 0.35, cx, size * 0.04);
    ctx.fill();
    ctx.globalCompositeOperation = "source-atop";
    const rand = mulberry32(8);
    for (let k = 0; k < 14; k++) {
        ctx.strokeStyle = `rgba(235,230,150,${0.25 + rand() * 0.3})`;
        ctx.lineWidth = 2 + rand() * 4;
        ctx.beginPath();
        const x = cx + (rand() - 0.5) * size * 0.6;
        ctx.moveTo(x, size * (0.2 + rand() * 0.5));
        ctx.lineTo(x + (rand() - 0.5) * 20, size * (0.4 + rand() * 0.5));
        ctx.stroke();
    }
    ctx.strokeStyle = "rgba(190,225,150,0.6)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, size * 0.84);
    ctx.lineTo(cx, size * 0.08);
    ctx.stroke();
    return finishTexture(c, { srgb: true, wrap: false });
}

/** Macchia d'ombra morbida (rettangolo arrotondato sfocato) per l'occlusione a contatto. */
export function createContactShadowTexture({ size = 128 } = {}) {
    const c = canvas(size, size);
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(40,20,10,0.75)");
    g.addColorStop(0.45, "rgba(40,20,10,0.45)");
    g.addColorStop(1, "rgba(40,20,10,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return finishTexture(c, { srgb: true, wrap: false });
}

/** Etichetta colorata per i dischi. */
export function createRecordLabel(color) {
    const c = canvas(128, 128);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(0, 0, 128, 128);
    for (let r = 62; r > 26; r -= 2.2) {
        ctx.strokeStyle = r % 4.4 < 2.2 ? "#18181b" : "#0a0a0c";
        ctx.beginPath();
        ctx.arc(64, 64, r, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(64, 64, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0c0c0e";
    ctx.beginPath();
    ctx.arc(64, 64, 2.5, 0, Math.PI * 2);
    ctx.fill();
    return finishTexture(c, { srgb: true, wrap: false });
}
