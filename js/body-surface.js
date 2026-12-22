// Superficie del busto di Axl a riposo (coordinate di root): usata da pelle, braccia e costumi.
import * as THREE from "three";
import { AXOLOTL as A } from "./character.js";
import { chain } from "./organic.js";
import { smoothstep } from "./noise.js";

const WIDEN = 1.07; // il busto è un po' più largo che profondo

/** Distanza dal busto: catena di sfere lungo la colonna. */
export function bodyDistance(p) {
    return chain([p[0] / WIDEN, p[1], p[2]], A.spine);
}

/** Punto sul busto all'altezza y, nella direzione `angle` (0 = davanti, π/2 = sinistra di Axl). */
export function bodyPoint(angle, y, lift = 0) {
    const x = Math.sin(angle);
    const z = Math.cos(angle);
    let r = 0.05;
    while (r < 0.6 && bodyDistance([x * r, y, z * r]) < lift) r += 0.002;
    return new THREE.Vector3(x * r, y, z * r);
}

/** Quanto un punto segue il petto (il resto segue il bacino). */
export const chestShare = (y) => smoothstep(0.36, 0.92, y);

/** Quanto un punto ondeggia insieme alla pancia. */
export const bellySoftness = (x, y, z) => Math.exp(-(x * x + (y - 0.5) ** 2 + (z - 0.22) ** 2) / 0.05);
