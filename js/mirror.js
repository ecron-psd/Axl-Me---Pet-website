// Specchio dal bordo ondulato, poggiato a terra e inclinato all'indietro: riflette davvero la stanza.
import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { box } from "./solids.js";
import { matte } from "./shapes.js";
import { TAU } from "./noise.js";

const LEAN = 0.13; // inclinazione, in radianti
const HALF = { x: 1.04, y: 1.45 }; // mezze misure

/** Contorno ovale a sette onde. */
function outline(scale) {
    const points = Array.from({ length: 160 }, (_, i) => {
        const a = (i / 160) * TAU;
        const r = scale * (1 + 0.055 * Math.sin(a * 7));
        return new THREE.Vector2(Math.cos(a) * HALF.x * r, Math.sin(a) * HALF.y * r);
    });
    return new THREE.Shape(points);
}

export class Mirror {
    constructor({ x, z, yaw, floor, low }) {
        Object.assign(this, { x, z, yaw });
        const ring = outline(1);
        ring.holes.push(outline(0.84));
        const frame = new THREE.Mesh(
            new THREE.ExtrudeGeometry(ring, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 8 }),
            new THREE.MeshPhysicalMaterial({ color: "#3d6ff0", roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 }),
        );
        frame.castShadow = true;
        const back = new THREE.Mesh(new THREE.ShapeGeometry(outline(0.95)), matte("#c79a5b", 0.8, { side: THREE.BackSide }));
        const size = low ? 320 : 768;
        const glass = new Reflector(new THREE.ShapeGeometry(outline(0.86)), { textureWidth: size, textureHeight: Math.round((size * HALF.y) / HALF.x), color: 0x9fa6ac, multisample: low ? 0 : 4 });
        glass.position.z = 0.03;
        this.halveUpdates(glass);
        this.object = new THREE.Group();
        this.object.add(frame, back, glass);
        this.object.rotation.set(-LEAN, yaw, 0, "YXZ");
        this.object.position.set(x, floor + HALF.y * 1.06 * Math.cos(LEAN) + 0.05, z);
        this.solid = box(x, floor + HALF.y, z, [HALF.x, HALF.y, 0.32], yaw, "specchio");
    }

    /** Il riflesso ridisegna la stanza: basta un fotogramma su due. */
    halveUpdates(glass) {
        const render = glass.onBeforeRender;
        let frame = 0;
        glass.onBeforeRender = (...args) => {
            if (frame++ % 2 === 0) render.apply(glass, args);
        };
    }

    /** Punto a terra da cui Axl si vede riflesso, lasciando vedere il riflesso anche a noi. */
    get spot() {
        const angle = this.yaw - 0.45;
        return { x: this.x + Math.sin(angle) * 2.25, z: this.z + Math.cos(angle) * 2.25 };
    }
}
