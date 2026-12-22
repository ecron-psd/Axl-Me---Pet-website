// Funzioni di base per le texture procedurali (usate dalla stanza) e sprite morbido.
// Axl non usa texture: i suoi colori sono in character.js.
import * as THREE from "three";

export function canvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
}

export function finishTexture(c, { srgb = false, repeat = [1, 1], wrap = true } = {}) {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
}

/** Converte una mappa d'altezza (tileable) in normal map. */
export function heightToNormal(height, size, strength, ctx) {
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
