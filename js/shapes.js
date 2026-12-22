// Mattoni comuni per costruire gli oggetti 3D: vettori, materiali semplici, mesh già posizionate, colori.
import * as THREE from "three";

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const matte = (color, roughness, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

export function mesh(geo, mat, at = [0, 0, 0], rot = [0, 0, 0]) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...at);
    m.rotation.set(...rot);
    return m;
}

/** Mesh che proietta ombra. */
export function caster(...args) {
    const m = mesh(...args);
    m.castShadow = true;
    return m;
}

/** Mesh che proietta e riceve ombra. */
export function solid(...args) {
    const m = caster(...args);
    m.receiveShadow = true;
    return m;
}

/** Mesh che riceve ombra senza proiettarla. */
export function receiver(...args) {
    const m = mesh(...args);
    m.receiveShadow = true;
    return m;
}

export function group(...children) {
    const g = new THREE.Group();
    if (children.length) g.add(...children);
    return g;
}

/** Colora i vertici: colorAt(x, y, z, i) restituisce un THREE.Color. */
export function paint(geo, colorAt) {
    const p = geo.attributes.position;
    const colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) colorAt(p.getX(i), p.getY(i), p.getZ(i), i).toArray(colors, i * 3);
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return geo;
}
