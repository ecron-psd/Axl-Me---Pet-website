// Cibi e giocattoli: oggetti procedurali in scala con Axl (1 unità della stanza = 25 cm).
// Ogni cibo è un gruppo con userData.lift = distanza dal suolo del suo centro.
import * as THREE from "three";

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Tubo con raggio variabile e colori per anello (statico). */
function tube(curve, rings, radial, radiusFn, colorFn) {
    const pos = [];
    const col = [];
    const idx = [];
    const frames = curve.computeFrenetFrames(rings - 1, false);
    const P = new THREE.Vector3();
    const n = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i < rings; i++) {
        const t = i / (rings - 1);
        curve.getPointAt(t, P);
        const r = radiusFn(t);
        colorFn(t, c);
        for (let j = 0; j <= radial; j++) {
            const a = (j / radial) * Math.PI * 2;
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
    const g = new THREE.Group();
    const curve = new THREE.CatmullRomCurve3(
        Array.from({ length: 8 }, (_, i) => V((i / 7 - 0.5) * 0.78, 0, Math.sin(i * 1.25) * 0.09)),
    );
    const a = new THREE.Color("#d0283c");
    const b = new THREE.Color("#ef6a70");
    const geo = tube(curve, 60, 12, (t) => 0.075 * Math.sin(Math.PI * (0.03 + t * 0.94)) ** 0.45,
        (t, c) => c.copy(a).lerp(b, 0.5 + 0.5 * Math.cos(t * Math.PI * 2 * 11)).lerp(b, t > 0.3 && t < 0.42 ? 0.6 : 0));
    const m = new THREE.Mesh(geo, glossy({ sheen: 0.6, sheenColor: new THREE.Color("#ff9a9a") }));
    m.castShadow = true;
    g.add(m);
    g.userData = { lift: 0.07, wiggle: m };
    return g;
}

// --- Gamberetto: corpo a C rosa corallo, coda a ventaglio, antenne -------------------
function shrimp() {
    const g = new THREE.Group();
    const pts = [];
    for (let i = 0; i <= 10; i++) {
        const a = -0.4 + (i / 10) * 3.6;
        const r = 0.23 - i * 0.008;
        pts.push(V(Math.cos(a) * r, 0, Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const base = new THREE.Color("#ff8a5c");
    const band = new THREE.Color("#ffd2b8");
    const geo = tube(curve, 54, 12, (t) => 0.105 * (1 - t * 0.62) * Math.min(1, (t + 0.02) * 10) ** 0.6,
        (t, c) => c.copy(base).lerp(band, Math.max(0, Math.cos(t * Math.PI * 2 * 6)) ** 6 * 0.7));
    const body = new THREE.Mesh(geo, glossy());
    body.castShadow = true;
    g.add(body);
    // Coda a ventaglio.
    const fanMat = new THREE.MeshPhysicalMaterial({ color: "#ff7048", roughness: 0.35, clearcoat: 0.6, side: THREE.DoubleSide });
    const end = curve.getPointAt(1);
    const tan = curve.getTangentAt(1);
    for (const s of [-1, 1]) {
        const fan = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), fanMat);
        fan.scale.set(1, 0.25, 0.55);
        fan.position.copy(end).addScaledVector(tan, 0.05).add(V(0, 0, 0)).addScaledVector(V(-tan.z, 0, tan.x), s * 0.04);
        fan.rotation.y = Math.atan2(-tan.z, tan.x) + s * 0.5;
        g.add(fan);
    }
    // Testa: occhietti e antenne.
    const head = curve.getPointAt(0);
    const eyeMat = new THREE.MeshBasicMaterial({ color: "#1a1014" });
    for (const s of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), eyeMat);
        eye.position.copy(head).add(V(0.02, 0.06, s * 0.05));
        g.add(eye);
        const ant = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(head.clone().add(V(0, 0.05, s * 0.03)), head.clone().add(V(0.18, 0.14, s * 0.12)), head.clone().add(V(0.38, 0.06, s * 0.22))), 10, 0.008, 4),
            fanMat,
        );
        g.add(ant);
    }
    g.userData = { lift: 0.1 };
    return g;
}

// --- Crocchette: tre pastiglie tonde color biscotto ----------------------------------
function pellets() {
    const g = new THREE.Group();
    const prof = [];
    const R = 0.14;
    const H = 0.11;
    for (let i = 0; i <= 12; i++) {
        const a = -Math.PI / 2 + (i / 12) * Math.PI;
        prof.push(new THREE.Vector2(Math.max(0.001, R - 0.04 + Math.cos(a) * 0.04), H / 2 + Math.sin(a) * (H / 2)));
    }
    prof.unshift(new THREE.Vector2(0, 0));
    prof.push(new THREE.Vector2(0, H));
    const geo = new THREE.LatheGeometry(prof, 24);
    const col = [];
    const p = geo.attributes.position;
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
        const spot = Math.sin(p.getX(i) * 90) * Math.sin(p.getZ(i) * 83) * Math.sin(p.getY(i) * 70) > 0.4;
        c.set(spot ? "#7a4a22" : "#b8803f");
        col.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    [[0, 0, 0], [0.24, 0, 0.1], [0.08, 0, 0.24]].forEach(([x, y, z], i) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x - 0.1, y - H / 2, z - 0.11);
        m.rotation.set((i - 1) * 0.15, i * 1.3, 0);
        m.castShadow = true;
        g.add(m);
    });
    g.userData = { lift: H / 2 };
    return g;
}

// --- Fragola: rossa con semini, foglioline verdi ----------------------------------------
function strawberry() {
    const g = new THREE.Group();
    const prof = [];
    for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        const y = t * 0.36;
        const r = 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.05)) ** 0.7 * (0.55 + 0.45 * t) + (t > 0.98 ? 0 : 0.001);
        prof.push(new THREE.Vector2(r, y));
    }
    const geo = new THREE.LatheGeometry(prof, 28);
    const col = [];
    const p = geo.attributes.position;
    const uv = geo.attributes.uv;
    const red = new THREE.Color("#e0283a");
    const seed = new THREE.Color("#ffe07a");
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        const s = Math.sin(u * Math.PI * 2 * 9 + Math.floor(v * 11) * 1.7) * Math.sin(v * Math.PI * 11);
        c.copy(red).lerp(seed, s > 0.85 && v > 0.1 && v < 0.92 ? 0.9 : 0).lerp(new THREE.Color("#ff5a5a"), v * 0.2);
        col.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const berry = new THREE.Mesh(geo, glossy({ roughness: 0.3 }));
    berry.castShadow = true;
    const leafMat = new THREE.MeshStandardMaterial({ color: "#3f9a3a", roughness: 0.6, side: THREE.DoubleSide });
    const top = new THREE.Group();
    top.position.y = 0.355;
    for (let k = 0; k < 5; k++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 6), leafMat);
        leaf.scale.set(1, 0.18, 0.45);
        const a = (k / 5) * Math.PI * 2;
        leaf.position.set(Math.cos(a) * 0.06, 0, Math.sin(a) * 0.06);
        leaf.rotation.set(0, -a, 0.35);
        top.add(leaf);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.07, 6), leafMat);
    stem.position.y = 0.03;
    top.add(stem);
    const inner = new THREE.Group();
    inner.add(berry, top);
    // Appoggiata su un fianco.
    inner.rotation.z = 1.25;
    inner.position.set(0.16, -0.02, 0);
    g.add(inner);
    g.userData = { lift: 0.14 };
    return g;
}

const MAKERS = { verme: worm, gamberetto: shrimp, crocchetta: pellets, fragola: strawberry };

export function createFood(kind) {
    const g = (MAKERS[kind] || worm)();
    g.userData.kind = kind;
    return g;
}

/** Pallone da spiaggia a spicchi pop. */
export function createBall(radius = 0.42) {
    const geo = new THREE.SphereGeometry(radius, 36, 24);
    const colors = ["#ff7a1a", "#ffc21f", "#2448d0", "#d6227a", "#f3ead8", "#3fae8a"].map((h) => new THREE.Color(h));
    const white = new THREE.Color("#fbf7f0");
    const p = geo.attributes.position;
    const col = [];
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const a = (Math.atan2(z, x) + Math.PI) / (Math.PI * 2);
        const c = Math.abs(y) > radius * 0.86 ? white : colors[Math.floor(a * 6) % 6];
        col.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.15 }));
    mesh.castShadow = true;
    mesh.userData.kind = "ball";
    return mesh;
}
