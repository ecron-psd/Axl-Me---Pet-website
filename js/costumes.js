// Travestimenti di Axl. Ognuno lo veste per intero: tuta, scarpe, guanti o polsini, accessori e copricapo.
// I capi si costruiscono con garments.js. Coordinate: tuta e pezzi sul busto a riposo (terra = 0);
// testa = centro della testa; petto = perno a y 0.72 da terra; piedi e mani = loro origine.
import * as THREE from "three";
import { faceZ, faceNormal, skullPoint } from "./head-surface.js";
import { AXOLOTL as A } from "./character.js";
import { smoothstep } from "./noise.js";
import {
    boot, bow, buckleGeometry, buttonGeometry, cape, collar, cuff, fabric, gridGeometry, group, lathe, leather, mesh, metal,
    onBody, rgb, skirt, starGeometry, suit,
} from "./garments.js";

const EYE_X = A.eye.position[0];
const EYE_Y = A.eye.position[1] - A.head.center[1];
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const GOLD = { color: "#d9a441", finish: { metalness: 0.85, roughness: 0.3, sheen: 0 } };

// --- Copricapi e viso -----------------------------------------------------------------------
/** Pezza appoggiata sul viso attorno a (cx, cy), con raggio variabile e foro opzionale. */
function facePatch(cx, cy, inner, outer, color, liftAt = () => 0.012) {
    const n = new THREE.Vector3();
    return mesh(gridGeometry(56, 5, (u, v) => {
        const a = u * Math.PI * 2;
        const r = inner + (outer(a) - inner) * v;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        return V(x, y, faceZ(x, y)).addScaledVector(faceNormal(x, y, n), liftAt(v));
    }), fabric(color));
}

const direction = (angle, elevation) => V(Math.sin(angle) * Math.cos(elevation), Math.sin(elevation), Math.cos(angle) * Math.cos(elevation));

/** Calotta aderente al cranio. `edge(angolo)` è l'elevazione del bordo. */
const skullCap = (color, edge, lift = 0.018) => mesh(gridGeometry(64, 16, (u, v) => {
    const a = u * Math.PI * 2;
    return skullPoint(direction(a, Math.PI / 2 - (Math.PI / 2 - edge(a)) * v), lift, new THREE.Vector3());
}), fabric(color));

/** Appoggia un oggetto piatto sul cranio. */
function onSkull(object, angle, elevation, lift = 0.02) {
    const dir = direction(angle, elevation);
    skullPoint(dir, lift, object.position);
    object.lookAt(object.position.clone().add(dir));
    return object;
}

/** Cono morbido piegato in punta. */
const bentCone = (radius, height, bend, mat) => mesh(gridGeometry(40, 24, (u, v) => {
    const r = radius * (1 - v) ** 0.9 + 0.004;
    const a = u * Math.PI * 2;
    return V(Math.cos(a) * r + bend * v ** 2.4, height * (v - 0.25 * v ** 4), Math.sin(a) * r);
}), mat);

function wizardHat() {
    const night = "#2b3358";
    const brim = gridGeometry(64, 6, (u, v) => {
        const a = u * Math.PI * 2;
        const r = 0.2 + 0.2 * v;
        return V(Math.cos(a) * r, 0.018 * Math.sin(a * 3) * v - 0.05 * v * v, Math.sin(a) * r * 0.86);
    });
    const stars = [[0.06, 0.2, 0.17], [-0.09, 0.3, 0.125], [-0.02, 0.41, 0.075]].map((p, i) =>
        mesh(starGeometry(0.045 - i * 0.01), metal(), p, [-0.35, p[0] * 2, 0.2 * i]));
    const hat = group(
        mesh(brim, fabric(night)), bentCone(0.235, 0.62, -0.2, fabric(night)),
        mesh(new THREE.TorusGeometry(0.222, 0.022, 10, 48), metal(), [0, 0.03, 0], [Math.PI / 2, 0, 0]),
        mesh(new THREE.SphereGeometry(0.03, 16, 12), metal(), [-0.21, 0.46, 0]), ...stars,
    );
    hat.position.set(0, 0.275, -0.02);
    hat.rotation.set(-0.08, 0, 0.06);
    return hat;
}

/** Mascherina: due foglie attorno agli occhi che si uniscono sul naso. */
const heroMask = (color) => group(...[1, -1].map((s) => facePatch(s * EYE_X, EYE_Y, 0.1, (a) => {
    const out = Math.cos(a) * s; // 1 verso l'esterno, -1 verso il naso
    return 0.138 + 0.03 * smoothstep(0, 1, Math.sin(a) * 0.6 + out * 0.5) + 0.2 * Math.max(0, -out) ** 5;
}, color)));

function pirateHead() {
    const red = "#c8283a";
    const dots = Array.from({ length: 16 }, (_, i) => {
        const d = onSkull(mesh(new THREE.SphereGeometry(0.022, 12, 8), fabric("#fff7f0")), i * 2.4, 0.74 + (i % 4) * 0.19);
        d.scale.z = 0.3;
        return d;
    });
    const knot = [-1, 1].map((s) => {
        const m = mesh(new THREE.SphereGeometry(0.085, 16, 12), fabric(red), [0.07 * s, 0.14, -0.37], [0.4, 0, s * 0.7]);
        m.scale.set(0.6, 1.3, 0.35);
        return m;
    });
    const strapPoints = [-0.42, -0.3, -0.12, 0.05, 0.2].map((x, i) => {
        const y = EYE_Y + [0.02, 0.07, 0.115, 0.15, 0.17][i];
        return V(x, y, faceZ(x, y) + [0.02, 0.05, 0.03, 0.022, 0.018][i]);
    });
    return group(
        skullCap(red, (a) => 0.44 + 0.12 * Math.cos(a)), ...dots, ...knot,
        facePatch(-EYE_X, EYE_Y, 0.001, () => 0.14, "#1a181c", (v) => 0.105 - 0.085 * v ** 3),
        mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strapPoints), 32, 0.009, 6), leather("#1a181c")),
        mesh(new THREE.TorusGeometry(0.045, 0.01, 10, 28), metal(), [0.47, -0.14, 0.05], [0, 0.6, 0]),
    );
}

function chefHat() {
    const white = fabric("#fbf7f0");
    const puffs = Array.from({ length: 8 }, (_, i) => {
        const a = (i / 7) * Math.PI * 2;
        const top = i === 7;
        return mesh(new THREE.SphereGeometry(top ? 0.19 : 0.13, 24, 18), white, top ? [0, 0.3, 0] : [Math.cos(a) * 0.155, 0.26, Math.sin(a) * 0.155]);
    });
    const hat = group(mesh(lathe([[0.2, 0], [0.206, 0.06], [0.206, 0.16], [0.19, 0.2]]), white), ...puffs);
    hat.position.set(0, 0.25, -0.03);
    hat.rotation.z = -0.1;
    return hat;
}

function beeHead() {
    const dark = fabric("#1a181c");
    const antennae = [-1, 1].flatMap((s) => {
        const path = new THREE.QuadraticBezierCurve3(V(s * 0.12, 0.28, 0.02), V(s * 0.14, 0.5, 0.02), V(s * 0.25, 0.56, 0.1));
        return [mesh(new THREE.TubeGeometry(path, 16, 0.013, 8), dark), mesh(new THREE.SphereGeometry(0.048, 20, 14), fabric("#ffc21f"), path.v2.toArray())];
    });
    // Cuffietta a strisce, bassa sulla nuca e corta sulla fronte.
    const edge = (a) => 0.55 + 0.42 * Math.cos(a) * smoothstep(-0.2, 1, Math.cos(a));
    const hood = skullCap("#ffc21f", edge);
    const stripe = skullCap("#1a181c", (a) => edge(a) + 0.22, 0.021);
    const crown = skullCap("#ffc21f", (a) => edge(a) + 0.42, 0.024);
    return group(...antennae, hood, stripe, crown);
}

function partyHat() {
    const at = (v, a, lift) => V(Math.cos(a) * (0.17 * (1 - v) + lift), 0.42 * v, Math.sin(a) * (0.17 * (1 - v) + lift));
    const spiral = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => at((i / 39) * 0.9 + 0.03, i * 0.5, 0.006)));
    const hat = group(
        mesh(gridGeometry(40, 20, (u, v) => at(v, u * Math.PI * 2, 0.003)), fabric("#d6227a")),
        mesh(new THREE.TubeGeometry(spiral, 160, 0.012, 6), fabric("#7ee3c6")),
        mesh(new THREE.IcosahedronGeometry(0.055, 2), fabric("#ffc21f"), [0, 0.43, 0]),
        mesh(new THREE.TorusGeometry(0.17, 0.02, 10, 40), fabric("#ffc21f"), [0, 0, 0], [Math.PI / 2, 0, 0]),
    );
    hat.position.set(0.1, 0.27, 0);
    hat.rotation.z = -0.22;
    return hat;
}

function beeWings() {
    const mat = new THREE.MeshPhysicalMaterial({ color: "#eaf4ff", roughness: 0.25, clearcoat: 0.6, iridescence: 0.6, side: THREE.DoubleSide });
    const wings = [-1, 1].map((s) => {
        const pivot = new THREE.Group();
        pivot.position.set(s * 0.05, 0.1, -0.22);
        for (const [len, y, tilt] of [[0.3, 0.08, 0.5], [0.22, -0.06, -0.25]]) {
            const w = mesh(new THREE.SphereGeometry(1, 24, 16), mat, [s * len * 0.95, y, -0.05], [0, 0, s * tilt]);
            w.scale.set(len, len * 0.42, 0.012);
            pivot.add(w);
        }
        return pivot;
    });
    let t = 0;
    return {
        object: group(...wings),
        /** Battito leggero, più svelto quando cammina o balla. */
        update(axo, dt, motion) {
            t += dt * (5 + 22 * Math.max(axo.walkW, axo.danceW));
            wings.forEach((w, i) => { w.rotation.y = (i ? 1 : -1) * (-0.35 + 0.22 * Math.sin(t) * motion); });
        },
    };
}

// --- Costumi -----------------------------------------------------------------------------------
// build(body) → { skinned: legati alla pelle, head, chest: pezzi rigidi, foot, hand: () → pezzo,
//                 glove: materiale delle mani, update }
const COSTUMES = {
    nessuno: { label: "Nessuno", colors: ["#fbefe6", "#f4a6ae"], build: () => ({}) },
    mago: {
        label: "Mago", colors: ["#2b3358", "#d9a441"],
        build(body) {
            const night = "#2b3358";
            const sky = `c = mix(c, ${rgb("#e8c36a")}, dots(vec2(atan(p.x, p.z) * 0.3, p.y), 0.115, 0.1));`;
            const c = cape({ color: "#3a3f78", lining: "#d9a441", length: 0.5 });
            return {
                skinned: [
                    suit({ color: night, trim: "#d9a441", tail: 1.0, pattern: `${sky} c = mix(c, ${rgb("#7a4fd0")}, band(p.y, 0.45, 0.535) * (1.0 - arm.x) * (1.0 - tail.x));` }, body),
                    skirt({ top: 0.47, bottom: 0.1, flare: 0.15, gap: 0.95, color: night, trim: "#d9a441", trimWidth: 0.028, pattern: sky }, body),
                    onBody(buckleGeometry(0.06, 0.055), GOLD, { y: 0.49, lift: 0.03 }, body),
                    onBody(starGeometry(0.055), GOLD, { y: 0.76, lift: 0.024 }, body),
                ],
                head: wizardHat(), chest: [c.object], update: c.update,
                foot: () => boot({ color: "#4a3a86", trim: "#d9a441", curl: 0.09 }),
                hand: () => cuff({ color: night, flare: 0.045, length: 0.12, trim: "#d9a441" }),
            };
        },
    },
    eroe: {
        label: "Supereroe", colors: ["#d5241c", "#2448d0"],
        build(body) {
            const c = cape({ color: "#d5241c", lining: "#a5150f", length: 0.56 });
            return {
                skinned: [
                    suit({
                        color: "#2448d0", tail: 0.9, trim: "#ffc21f", trimWidth: 0.014, finish: { roughness: 0.5, clearcoat: 0.25 },
                        pattern: `
                            float body = (1.0 - smoothstep(0.2, 0.5, arm.x)) * (1.0 - smoothstep(0.3, 0.6, tail.x));
                            float side = smoothstep(0.2, 0.215, abs(p.x)) * body * step(0.5, p.y);
                            c = mix(c, ${rgb("#1a3192")}, side);
                            float leg = abs(p.x) * 0.55 + 0.2;
                            c = mix(c, ${rgb("#d5241c")}, band(p.y, leg, 0.45) * body);
                            c = mix(c, ${rgb("#ffc21f")}, band(p.y, 0.44, 0.5) * body);`,
                    }, body),
                    onBody(buckleGeometry(0.05, 0.04), GOLD, { y: 0.47, lift: 0.026 }, body),
                    onBody(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 40).rotateX(Math.PI / 2), { color: "#ffc21f" }, { y: 0.71, lift: 0.024 }, body),
                    onBody(starGeometry(0.075), { color: "#d5241c" }, { y: 0.71, lift: 0.034 }, body),
                ],
                head: heroMask("#2448d0"), chest: [c.object], update: c.update,
                foot: () => boot({ color: "#d5241c", sole: "#7c100b", height: 0.19, trim: "#ffc21f" }),
                hand: () => cuff({ color: "#d5241c", flare: 0.02, length: 0.08, trim: "#ffc21f" }),
                glove: leather("#d5241c"),
            };
        },
    },
    pirata: {
        label: "Pirata", colors: ["#c8283a", "#2b3358"],
        build(body) {
            const coat = "#2b3358";
            return {
                skinned: [
                    suit({
                        color: "#fbf4e6", tail: 0.7, trim: coat, trimWidth: 0.02,
                        pattern: `
                            float sleeve = smoothstep(0.2, 0.5, arm.x);
                            c = mix(c, ${rgb("#c8283a")}, stripes(p.y, 0.085) * (1.0 - sleeve));
                            // Giacca aperta davanti, con bordo dorato; pantaloni scuri sotto la cintura.
                            float open = abs(p.x) - 0.06 - 0.12 * smoothstep(0.45, 0.95, p.y);
                            float front = step(0.0, p.z) * (1.0 - sleeve);
                            float jacket = max(1.0 - front, smoothstep(-0.003, 0.003, open));
                            c = mix(c, ${rgb(coat)}, jacket);
                            c = mix(c, ${rgb("#d9a441")}, band(open, 0.0, 0.016) * front);
                            c = mix(c, ${rgb("#d9a441")}, sleeve * band(arm.y, 1.5, 1.56));
                            c = mix(c, ${rgb("#4a3226")}, step(p.y, 0.42) * (1.0 - smoothstep(0.3, 0.6, tail.x)));
                            c = mix(c, ${rgb("#5a3420")}, band(p.y, 0.4, 0.475) * (1.0 - sleeve));`,
                    }, body),
                    skirt({ top: 0.45, bottom: 0.2, flare: 0.1, gap: 1.9, open: 0, folds: 5, color: coat, trim: "#d9a441", trimWidth: 0.018 }, body),
                    onBody(buckleGeometry(0.07, 0.055), GOLD, { y: 0.437, lift: 0.028 }, body),
                    ...[0.58, 0.68, 0.78].flatMap((y) => [-1, 1].map((s) => onBody(buttonGeometry(0.018), GOLD, { angle: s * 0.62, y, lift: 0.024 }, body))),
                ],
                head: pirateHead(), chest: [collar("#c8283a", 0.042)],
                foot: () => boot({ color: "#2a1c18", sole: "#120b09", height: 0.2, trim: "#5a3420" }),
                hand: () => cuff({ color: "#fbf4e6", flare: 0.03, length: 0.06, trim: "#d9a441" }),
            };
        },
    },
    chef: {
        label: "Chef", colors: ["#fbf7f0", "#d5241c"],
        build(body) {
            const white = "#fbf7f0";
            return {
                skinned: [
                    suit({
                        color: white, tail: 0.7, trim: "#d5241c", trimWidth: 0.014,
                        pattern: `
                            float body = 1.0 - smoothstep(0.2, 0.5, arm.x);
                            // Doppiopetto: cucitura e bordo rosso di lato.
                            c = mix(c, ${rgb("#d5241c")}, band(p.x - 0.14 - 0.04 * p.y, 0.0, 0.01) * step(0.0, p.z) * step(0.44, p.y) * body);
                            vec2 cell = step(0.5, fract(vec2(atan(p.x - sign(p.x) * 0.15, p.z) * 0.12 + p.x, p.y) / 0.07));
                            vec3 check = mix(${rgb("#2a2628")}, ${rgb(white)}, 0.5 * (cell.x + cell.y));
                            c = mix(c, check, step(p.y, 0.4) * (1.0 - smoothstep(0.3, 0.6, tail.x)));`,
                    }, body),
                    skirt({ top: 0.48, bottom: 0.15, flare: 0.07, gap: 3.0, folds: 4, color: "#f4ede2", trim: "#d5241c", trimWidth: 0.014 }, body),
                    ...[0.56, 0.66, 0.76].flatMap((y) => [-1, 1].map((s) => onBody(buttonGeometry(0.02), { color: "#d5241c" }, { angle: s * 0.3, y, lift: 0.022 }, body))),
                    onBody(new THREE.BoxGeometry(0.15, 0.1, 0.014), { color: white, trim: null }, { y: 0.4, lift: 0.055 }, body),
                ],
                head: chefHat(), chest: [collar("#d5241c", 0.038), bow("#d5241c", 0.8)],
                foot: () => boot({ color: "#2a2628", height: 0.11 }),
                hand: () => cuff({ color: white, flare: 0.008, length: 0.05, trim: "#d5241c" }),
            };
        },
    },
    ape: {
        label: "Apina", colors: ["#ffc21f", "#1a181c"],
        build(body) {
            const wings = beeWings();
            return {
                skinned: [
                    suit({
                        color: "#ffc21f", tail: 5.2, arm: 1.85, lift: 0.024, finish: { sheen: 1, roughness: 1 },
                        pattern: `
                            float along = mix(mix(p.y, 0.36 - tail.y * 0.39, smoothstep(0.35, 0.65, tail.x)), arm.y * 0.21 + 0.03, smoothstep(0.2, 0.5, arm.x));
                            c = mix(c, ${rgb("#1a181c")}, stripes(along + 0.02, 0.19));
                            // Pancino chiaro e morbido.
                            float tummy = 1.0 - smoothstep(0.13, 0.17, length(vec2(p.x, (p.y - 0.55) * 0.75)));
                            c = mix(c, ${rgb("#ffe9a8")}, tummy * step(0.0, p.z));`,
                    }, body),
                    skirt({ top: 0.45, bottom: 0.24, flare: 0.17, gap: 0.9, folds: 14, color: "#1a181c", trim: "#ffc21f", trimWidth: 0.024 }, body),
                ],
                head: beeHead(), chest: [collar("#fff3cf", 0.06), wings.object], update: wings.update,
                foot: () => boot({ color: "#1a181c", height: 0.15, trim: "#ffc21f" }),
                glove: fabric("#1a181c"),
                hand: () => cuff({ color: "#ffc21f", length: 0.03 }),
            };
        },
    },
    festa: {
        label: "Festa", colors: ["#d6227a", "#7ee3c6"],
        build(body) {
            const jacket = "#d6227a";
            const confetti = [["#ffc21f", 0], ["#7ee3c6", 0.37], ["#ffffff", 0.71]].map(([color, shift]) =>
                `c = mix(c, ${rgb(color)}, 0.9 * dots(vec2(atan(p.x, p.z) * 0.3 + ${shift.toFixed(2)}, p.y + ${(shift * 0.3).toFixed(3)}), 0.17, 0.085) * cloth);`).join("\n");
            return {
                skinned: [
                    suit({
                        color: jacket, tail: 0.8, trim: "#7ee3c6", trimWidth: 0.014,
                        pattern: `
                            float body = 1.0 - smoothstep(0.2, 0.5, arm.x);
                            float legs = step(p.y, 0.42) * (1.0 - smoothstep(0.3, 0.6, tail.x));
                            float front = step(0.0, p.z) * body;
                            // Camicia bianca a V tra due risvolti lucidi.
                            float v = abs(p.x) - 0.3 * (p.y - 0.5);
                            float shirt = front * step(v, 0.0) * step(0.5, p.y);
                            float lapel = front * band(v, 0.0, 0.05) * step(0.5, p.y);
                            float cloth = (1.0 - shirt) * (1.0 - lapel) * (1.0 - legs);
                            ${confetti}
                            c = mix(c, ${rgb("#fffaf2")}, shirt);
                            c = mix(c, ${rgb("#8e1452")}, lapel);
                            c = mix(c, ${rgb("#2b3358")}, legs);
                            c = mix(c, ${rgb("#7ee3c6")}, legs * step(abs(p.z - 0.02), 0.022) * step(0.2, abs(p.x)));`,
                    }, body),
                    skirt({ top: 0.45, bottom: 0.27, flare: 0.06, gap: 1.2, open: 0, folds: 4, color: jacket, trim: "#7ee3c6", trimWidth: 0.014 }, body),
                    ...[0.58, 0.66, 0.74].map((y) => onBody(buttonGeometry(0.014), { color: "#2b3358" }, { y, lift: 0.022 }, body)),
                    onBody(buttonGeometry(0.026), { color: "#ffc21f" }, { y: 0.475, lift: 0.026 }, body),
                    onBody(starGeometry(0.035), { color: "#ffc21f" }, { angle: 0.75, y: 0.74, lift: 0.024 }, body),
                ],
                head: partyHat(), chest: [collar("#fffaf2", 0.03), bow("#2448d0", 1.05, "#ffc21f")],
                foot: () => boot({ color: "#2448d0", sole: "#fffaf2", height: 0.1 }),
                hand: () => cuff({ color: "#fffaf2", length: 0.04 }),
            };
        },
    },
};

/** Elenco per il pannello Aspetto. */
export const COSTUME_LIST = Object.entries(COSTUMES).map(([key, { label, colors }]) => ({ key, label, colors }));
export const isCostume = (key) => Object.hasOwn(COSTUMES, key);

/**
 * Costruisce un travestimento. body: { geometry, regions, skeleton, jiggle } della pelle.
 * parts: [{ to, object }] con to = "root", "head", "chest", "foot" o "hand" (questi due: uno per lato).
 */
export function createCostume(key, body) {
    const { skinned = [], head, chest = [], foot, hand, glove = null, update } = (COSTUMES[key] ?? COSTUMES.nessuno).build(body);
    const parts = [
        ...skinned.map((object) => ({ to: "root", object })),
        ...chest.map((object) => ({ to: "chest", object })),
        ...(head ? [{ to: "head", object: head }] : []),
    ];
    for (const side of [1, -1]) {
        if (foot) parts.push({ to: "foot", side, object: foot() });
        if (hand) parts.push({ to: "hand", side, object: hand() });
    }
    return {
        parts, glove, update, shoes: !!foot,
        thickness: skinned.length ? 0.022 : 0, // quanto la stoffa allontana le mani dal corpo
        dispose() {
            glove?.dispose();
            for (const { object } of parts) {
                object.removeFromParent();
                object.traverse((o) => {
                    o.geometry?.dispose();
                    o.material?.dispose();
                });
            }
        },
    };
}
