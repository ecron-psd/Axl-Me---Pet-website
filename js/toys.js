// Cibi e palla: oggetti procedurali in scala con Axl (1 unità della stanza = 25 cm).
// Ogni cibo è un gruppo con userData.lift = distanza dal suolo del suo centro.
import * as THREE from "three";
import { TAU, clamp } from "./noise.js";
import { V, matte, mesh, caster, group, paint } from "./shapes.js";


/** Tubo con raggio variabile e colori per anello (statico). */
function tube(curve, rings, radial, radiusFn, colorFn) {
    const pos = [];
    const col = [];
    const idx = [];
    const frames = curve.computeFrenetFrames(rings - 1, false);
    const P = V();
    const n = V();
    const c = new THREE.Color();
    for (let i = 0; i < rings; i++) {
        const t = i / (rings - 1);
        curve.getPointAt(t, P);
        const r = radiusFn(t);
        colorFn(t, c);
        for (let j = 0; j <= radial; j++) {
            const a = (j / radial) * TAU;
            n.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
            pos.push(P.x + n.x * r, P.y + n.y * r, P.z + n.z * r);
            col.push(c.r, c.g, c.b);
        }
    }
    for (let i = 0; i < rings - 1; i++) {
        for (let j = 0; j < radial; j++) {
            const a = i * (radial + 1) + j;
            const b = a + radial + 1;
            idx.push(a, b, a + 1, b, b + 1, a + 1);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
}

const glossy = (extra = {}) => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.25, ...extra });

// --- Verme: rosso, ad anelli, si contorce ------------------------------------------
function worm() {
    const g = group();
    const curve = new THREE.CatmullRomCurve3(
        Array.from({ length: 8 }, (_, i) => V((i / 7 - 0.5) * 0.78, 0, Math.sin(i * 1.25) * 0.09)),
    );
    const a = new THREE.Color("#d0283c");
    const b = new THREE.Color("#ef6a70");
    const geo = tube(curve, 72, 20, (t) => 0.075 * Math.sin(Math.PI * (0.03 + t * 0.94)) ** 0.45,
        (t, c) => c.copy(a).lerp(b, 0.5 + 0.5 * Math.cos(t * TAU * 11)).lerp(b, t > 0.3 && t < 0.42 ? 0.6 : 0));
    const m = caster(geo, glossy({ sheen: 0.6, sheenColor: new THREE.Color("#ff9a9a") }));
    g.add(m);
    g.userData = { lift: 0.07, wiggle: m };
    return g;
}

// --- Gamberetto: corpo a C rosa corallo, coda a ventaglio, antenne -------------------
function shrimp() {
    const g = group();
    const pts = [];
    for (let i = 0; i <= 10; i++) {
        const a = -0.4 + (i / 10) * 3.6;
        const r = 0.23 - i * 0.008;
        pts.push(V(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const base = new THREE.Color("#ff8a5c");
    const band = new THREE.Color("#ffd2b8");
    const geo = tube(curve, 72, 20, (t) => 0.105 * (1 - t * 0.62) * Math.min(1, (t + 0.02) * 10) ** 0.6,
        (t, c) => c.copy(base).lerp(band, Math.max(0, Math.cos(t * TAU * 6)) ** 6 * 0.7));
    g.add(caster(geo, glossy()));
    // Coda a ventaglio.
    const fanMat = new THREE.MeshPhysicalMaterial({ color: "#ff7048", roughness: 0.35, clearcoat: 0.6, side: THREE.DoubleSide });
    const end = curve.getPointAt(1);
    const tan = curve.getTangentAt(1);
    for (const s of [-1, 1]) {
        const fan = mesh(new THREE.SphereGeometry(0.08, 20, 14), fanMat);
        fan.scale.set(1, 0.25, 0.55);
        fan.position.copy(end).addScaledVector(tan, 0.05).addScaledVector(V(-tan.z, 0, tan.x), s * 0.04);
        fan.rotation.y = Math.atan2(-tan.z, tan.x) + s * 0.5;
        g.add(fan);
    }
    // Testa: occhietti e antenne.
    const head = curve.getPointAt(0);
    const eyeMat = new THREE.MeshBasicMaterial({ color: "#1a1014" });
    for (const s of [-1, 1]) {
        const eye = mesh(new THREE.SphereGeometry(0.022, 14, 10), eyeMat);
        eye.position.copy(head).add(V(0.02, 0.06, s * 0.05));
        g.add(eye);
        g.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(head.clone().add(V(0, 0.05, s * 0.03)), head.clone().add(V(0.18, 0.14, s * 0.12)), head.clone().add(V(0.38, 0.06, s * 0.22))), 16, 0.008, 6), fanMat));
    }
    g.userData = { lift: 0.1 };
    return g;
}

// --- Crocchette: tre pastiglie tonde color biscotto ----------------------------------
function pellets() {
    const g = group();
    const prof = [];
    const R = 0.14;
    const H = 0.11;
    for (let i = 0; i <= 20; i++) {
        const a = -Math.PI / 2 + (i / 20) * Math.PI;
        prof.push(new THREE.Vector2(Math.max(0.001, R - 0.04 + Math.cos(a) * 0.04), H / 2 + Math.sin(a) * (H / 2)));
    }
    prof.unshift(new THREE.Vector2(0, 0));
    prof.push(new THREE.Vector2(0, H));
    const geo = new THREE.LatheGeometry(prof, 40);
    const c = new THREE.Color();
    paint(geo, (x, y, z) => c.set(Math.sin(x * 90) * Math.sin(z * 83) * Math.sin(y * 70) > 0.4 ? "#7a4a22" : "#b8803f"));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    [[0, 0, 0], [0.24, 0, 0.1], [0.08, 0, 0.24]].forEach(([x, y, z], i) => {
        g.add(caster(geo, mat, [x - 0.1, y - H / 2, z - 0.11], [(i - 1) * 0.15, i * 1.3, 0]));
    });
    g.userData = { lift: H / 2 };
    return g;
}

// --- Fragola: rossa con semini, foglioline verdi ----------------------------------------
function strawberry() {
    const g = group();
    const prof = [];
    for (let i = 0; i <= 36; i++) {
        const t = i / 36;
        const y = t * 0.36;
        const r = 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.7 * (0.55 + 0.45 * t) + (t > 0.98 ? 0 : 0.001);
        prof.push(new THREE.Vector2(r, y));
    }
    const geo = new THREE.LatheGeometry(prof, 48);
    const { uv } = geo.attributes;
    const [red, seed, light, c] = ["#e0283a", "#ffe07a", "#ff5a5a", "#ffffff"].map((h) => new THREE.Color(h));
    paint(geo, (x, y, z, i) => {
        const v = uv.getY(i);
        const s = Math.sin(uv.getX(i) * TAU * 9 + Math.floor(v * 11) * 1.7) * Math.sin(v * Math.PI * 11);
        return c.copy(red).lerp(seed, s > 0.85 && v > 0.1 && v < 0.92 ? 0.9 : 0).lerp(light, v * 0.2);
    });
    const berry = caster(geo, glossy({ roughness: 0.3 }));
    const leafMat = matte("#3f9a3a", 0.6, { side: THREE.DoubleSide });
    const top = group();
    top.position.y = 0.355;
    for (let k = 0; k < 5; k++) {
        const leaf = mesh(new THREE.SphereGeometry(0.07, 16, 10), leafMat);
        leaf.scale.set(1, 0.18, 0.45);
        const a = (k / 5) * TAU;
        leaf.position.set(Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06);
        leaf.rotation.set(0, -a, 0.35);
        top.add(leaf);
    }
    top.add(mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.07, 10), leafMat, [0, 0.03, 0]));
    const inner = group();
    inner.add(berry, top);
    // Appoggiata su un fianco.
    inner.rotation.z = 1.25;
    inner.position.set(0.16, -0.02, 0);
    g.add(inner);
    g.userData = { lift: 0.14 };
    return g;
}

// --- Pesciolino: azzurro con la pancia chiara, adagiato su un fianco ------------------------
function fish() {
    const g = group();
    const body = new THREE.SphereGeometry(1, 40, 28);
    const p = body.attributes.position;
    const [top, belly, c] = ["#3f86c9", "#cde9ff", "#ffffff"].map((h) => new THREE.Color(h));
    paint(body, (x, y, z, i) => {
        // Più affusolato verso la coda (x negativo), muso tondo.
        const taper = 1 - Math.max(0, -x) * 0.45;
        p.setXYZ(i, x * 0.26, y * 0.075 * taper, z * 0.13 * taper);
        return c.copy(top).lerp(belly, clamp(0.5 - z * taper * 0.9, 0, 1));
    });
    body.computeVertexNormals();
    g.add(caster(body, glossy({ roughness: 0.3, sheen: 0.6, sheenColor: new THREE.Color("#bfe3ff") })));
    // Coda e pinna dorsale: ventagli morbidi.
    const finMat = new THREE.MeshPhysicalMaterial({ color: "#2f74b8", roughness: 0.35, clearcoat: 0.5, side: THREE.DoubleSide });
    const tail = mesh(new THREE.SphereGeometry(0.1, 24, 16), finMat);
    tail.scale.set(0.7, 0.18, 1.1);
    tail.position.set(-0.28, 0, 0);
    const dorsal = mesh(new THREE.SphereGeometry(0.08, 20, 12), finMat);
    dorsal.scale.set(1, 0.15, 0.55);
    dorsal.position.set(-0.02, 0, 0.12);
    g.add(tail, dorsal);
    // Occhio sul fianco rivolto in alto.
    const eye = mesh(new THREE.SphereGeometry(0.03, 16, 12), new THREE.MeshPhysicalMaterial({ color: "#14121a", roughness: 0.1, clearcoat: 1 }), [0.15, 0.055, 0.025]);
    const shine = mesh(new THREE.SphereGeometry(0.01, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" }), [0.16, 0.08, 0.035]);
    g.add(eye, shine);
    g.userData = { lift: 0.07 };
    return g;
}

// --- Mirtilli: quattro bacche blu con la "corona" e il velo pruinoso ---------------------
function blueberries() {
    const g = group();
    const mat = new THREE.MeshPhysicalMaterial({
        color: "#3d4fbf", roughness: 0.45, sheen: 1, sheenColor: new THREE.Color("#b4c0ff"), sheenRoughness: 0.6, clearcoat: 0.2,
    });
    const crownMat = matte("#1e2560", 0.7);
    const r = 0.085;
    [[0, 0], [0.16, 0.05], [0.05, 0.15], [-0.11, 0.1]].forEach(([x, z], i) => {
        const b = mesh(new THREE.SphereGeometry(r, 32, 24), mat);
        b.scale.set(1, 0.9, 1);
        b.position.set(x - 0.03, 0, z - 0.07);
        b.castShadow = true;
        b.add(mesh(new THREE.TorusGeometry(r * 0.28, r * 0.09, 8, 20), crownMat, [0, r * 0.86, 0], [Math.PI / 2 + (i - 1.5) * 0.3, 0, 0]));
        g.add(b);
    });
    g.userData = { lift: r * 0.9 };
    return g;
}

const MAKERS = { verme: worm, gamberetto: shrimp, pesciolino: fish, crocchetta: pellets, fragola: strawberry, mirtilli: blueberries };

/** Tutti i cibi sono ingranditi: si vedono bene anche tra le mani di Axl. */
const FOOD_SCALE = 1.6;

export function createFood(kind) {
    const g = (MAKERS[kind] || worm)();
    g.scale.setScalar(FOOD_SCALE);
    g.userData.lift *= FOOD_SCALE;
    g.userData.kind = kind;
    return g;
}

/** Pallone da spiaggia a spicchi pop. */
export function createBall(radius = 0.42) {
    const geo = new THREE.SphereGeometry(radius, 48, 32);
    const colors = ["#ff7a1a", "#ffc21f", "#2448d0", "#d6227a", "#f3ead8", "#3fae8a"].map((h) => new THREE.Color(h));
    const white = new THREE.Color("#fbf7f0");
    paint(geo, (x, y, z) => (Math.abs(y) > radius * 0.86 ? white : colors[Math.floor(((Math.atan2(z, x) + Math.PI) / TAU) * 6) % 6]));
    const ball = caster(geo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.15 }));
    ball.userData.kind = "ball";
    return ball;
}
