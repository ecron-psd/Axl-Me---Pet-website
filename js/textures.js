// Funzioni di base per le texture procedurali (usate dalla stanza) e macchie sfumate.
// La pelle di Axl non usa texture: i suoi colori sono in character.js.
import * as THREE from "three";
import { TAU } from "./noise.js";

/** Foglio da disegno: restituisce il contesto 2D (la tela è `ctx.canvas`). */
export function drawing(w, h = w) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c.getContext("2d");
}

export function disc(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
}

export function finishTexture(ctx, { srgb = false, repeat = [1, 1], wrap = true } = {}) {
    const t = new THREE.CanvasTexture(ctx.canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
    t.anisotropy = 8;
    return t;
}

/** Normal map da una mappa d'altezza ripetibile. */
export function normalTexture(height, size, strength, options) {
    const ctx = drawing(size);
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
            const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
            // Convenzione OpenGL: la riga 0 del canvas corrisponde a v = 1.
            const len = Math.hypot(dx, dy, 1);
            d.set([-dx, dy, 1].map((n) => (n / len * 0.5 + 0.5) * 255).concat(255), (y * size + x) * 4);
        }
    }
    ctx.putImageData(img, 0, 0);
    return finishTexture(ctx, options);
}

/** Macchia tonda che sfuma verso il bordo; stops: [posizione, opacità]. */
export function softSpot(size, rgb, stops) {
    const ctx = drawing(size);
    const half = size / 2;
    const g = ctx.createRadialGradient(half, half, 0, half, half, half);
    for (const [at, alpha] of stops) g.addColorStop(at, `rgba(${rgb},${alpha})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return finishTexture(ctx, { srgb: true, wrap: false });
}
