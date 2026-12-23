// Soggiorno pop anni '70: pareti bianche, parquet caldo, tappeto shaggy a scacchi,
// divano blu cobalto, poltrona cromata, lampade a fungo, luce del sole dalla finestra.
// Usata da main.js e behavior.js: floorAt, bounds, setHour, update, interactive (oggetti cliccabili),
// solids (ingombri), pouf, sofa, mirror, toggleLights, setMusic.
// Scala: 1 unità = 25 cm.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { softSpot } from "./textures.js";
import {
    createParquetMaps, createRugMaps, createBoucleNormal, createVelvetNormal, createCheckerTexture,
    createPosterTexture, createMonsteraTexture, createPothosTexture, createContactShadowTexture, createRecordLabel,
} from "./room-textures.js";
import { TAU, clamp, mulberry32, smoothstep } from "./noise.js";
import { Solids, box, cylinder } from "./solids.js";
import { Mirror } from "./mirror.js";
import { V, matte, mesh, caster, receiver, solid, group } from "./shapes.js";

export const FLOOR_Y = -2.3;
const F = FLOOR_Y;
const WALL_Z = -8;
const HALF_W = 12;
const CEIL = F + 10.8;
const FRONT_Z = 24;

// Tappeto (centro, mezze misure) e altezza del pelo su cui si appoggia Axl.
const RUG = { x: 0, z: 0.4, hw: 4.4, hd: 3.0, top: 0.1 };

// Direzione della luce del sole (entra dalla finestra sulla parete sinistra).
const _dir = V();
const _c = new THREE.Color();

/** Profilo di tornio addolcito: i punti diventano una curva continua (niente spigoli a gradini). */
function smoothLathe(points, radial = 72, perPoint = 6) {
    const v = points.map(([x, y]) => new THREE.Vector2(x, y));
    const pts = new THREE.SplineCurve(v).getPoints(v.length * perPoint);
    for (const p of pts) p.x = Math.max(0, p.x);
    pts[0].x = v[0].x;
    pts[pts.length - 1].x = v[v.length - 1].x;
    return new THREE.LatheGeometry(pts, radial);
}

/** Scatola con gli spigoli smussati (raggio limitato alle misure). */
function rbox(w, h, d, r = 0.02, seg = 3) {
    return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
}

/** Cuscino imbottito: cubo arrotondato gonfiato al centro, con eventuali pieghe orizzontali. */
function puffy(w, h, d, r, { bulge = 0.08, ridges = 0, ridgeAmp = 0.05, keepUv = false } = {}) {
    let g = new RoundedBoxGeometry(w, h, d, 8, r);
    if (!keepUv) {
        g.deleteAttribute("uv");
        g.deleteAttribute("normal");
        g = mergeVertices(g);
        g.computeVertexNormals();
    }
    const p = g.attributes.position;
    const n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const ax = Math.min(1, Math.abs(x) / (w / 2));
        const ay = Math.min(1, Math.abs(y) / (h / 2));
        const az = Math.min(1, Math.abs(z) / (d / 2));
        let off = bulge * Math.min(w, h, d) * (1 - ax ** 4) * (1 - ay ** 4) * (1 - az ** 4) * 2.2;
        if (ridges) off += ridgeAmp * (0.5 + 0.5 * Math.cos(((y / h) + 0.5) * ridges * TAU)) * (1 - ay ** 6);
        p.setXYZ(i, x + n.getX(i) * off, y + n.getY(i) * off, z + n.getZ(i) * off);
    }
    if (!keepUv) g.computeVertexNormals();
    return g;
}

/** Foglia: rettangolo piegato lungo la nervatura e curvo verso la punta. */
function leafGeometry(cols, rows, fold, curl) {
    const geo = new THREE.PlaneGeometry(1, 1, cols, rows).translate(0, 0.5, 0);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(p.getX(i)) * fold - p.getY(i) ** 2 * curl);
    geo.computeVertexNormals();
    return geo;
}

export class Room {
    constructor({ renderer, scene, quality = "high" }) {
        this.scene = scene;
        this.quality = quality;
        this.low = quality === "low";
        this.group = group();
        scene.add(this.group);
        this.rand = mulberry32(7);
        this.swayers = [];
        this.interactive = []; // { object, kind }
        this.music = false;
        this.armAngle = 0;
        this.shadowTex = createContactShadowTexture();
        this.glowTex = softSpot(64, "255,255,255", [[0, 1], [0.35, 0.45], [1, 0]]);

        scene.fog = null;
        scene.background = new THREE.Color("#efe7dc");

        this.solids = new Solids();
        this.solids.floor = F;
        this.renderer = renderer;
        this.envCache = new Map();
        this.envLevel = -1;
        this.lamps = [];
        this.buildMaterials();
        this.buildLights();
        this.buildShell();
        this.buildRug();
        this.buildSofa();
        this.buildArmchair();
        this.buildGlassTable();
        this.buildSpringTable();
        this.buildShelf();
        this.buildArcLamp();
        this.buildLantern();
        this.buildMirror();
        this.buildPosters();
        this.buildMonstera();
        this.buildPouf();
        this.buildClock();
        this.buildDust();
    }

    // --- Materiali condivisi ------------------------------------------------
    buildMaterials() {
        this.mat = {
            wall: matte("#f1ebe2", 0.95),
            trim: matte("#f7f3ec", 0.6),
            chrome: new THREE.MeshStandardMaterial({ color: "#f2f2f4", metalness: 1, roughness: 0.1 }),
            steel: new THREE.MeshStandardMaterial({ color: "#c9ccd1", metalness: 0.85, roughness: 0.32 }),
            leather: new THREE.MeshPhysicalMaterial({
                color: "#121214", roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.35, sheen: 0.3, sheenColor: new THREE.Color("#3a3a44"),
            }),
            red: new THREE.MeshPhysicalMaterial({ color: "#d5241c", roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 }),
            blackGloss: new THREE.MeshPhysicalMaterial({ color: "#0d0d10", roughness: 0.25, clearcoat: 1 }),
            frame: matte("#1a181c", 0.4, { metalness: 0.2 }),
        };
    }

    contactShadow(w, d, opacity = 1) {
        const m = mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
            map: this.shadowTex, transparent: true, depthWrite: false, opacity,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
        }), [0, 0, 0], [-Math.PI / 2, 0, 0]);
        m.scale.set(w, d, 1);
        m.renderOrder = 1;
        return m;
    }

    /** Aggiunge un'ombra di contatto sotto un oggetto appoggiato a terra. */
    groundShadow(x, z, w, d, rot = 0, opacity = 1) {
        const s = this.contactShadow(w, d, opacity);
        s.position.set(x, this.floorAt(x, z) + 0.005, z);
        s.rotation.z = rot;
        this.group.add(s);
    }

    // --- Luci ---------------------------------------------------------------
    buildLights() {
        this.hemi = new THREE.HemisphereLight(0xfff3e4, 0xb07a4e, 0.55);
        this.group.add(this.hemi);

        // Sole caldo dalla finestra a sinistra (di notte diventa la luce fredda della luna):
        // le pareti fanno da maschera, resta solo il riquadro della finestra.
        const sun = new THREE.DirectionalLight(0xffd29a, 6);
        sun.target.position.set(-1, F, 1);
        sun.castShadow = true;
        const size = this.low ? 1024 : 2048;
        sun.shadow.mapSize.set(size, size);
        const cam = sun.shadow.camera;
        cam.left = -19; cam.right = 19; cam.top = 15; cam.bottom = -15;
        cam.near = 10; cam.far = 75;
        sun.shadow.bias = -0.0005;
        sun.shadow.normalBias = 0.03;
        this.group.add(sun, sun.target);
        this.sun = sun;

        // Riempimento morbido dal lato della camera, per non avere zone nere.
        this.fill = new THREE.DirectionalLight(0xfff0e0, 0.4);
        this.fill.position.set(2, 4, 12);
        this.group.add(this.fill);
    }

    /** Registra una lampada: luce puntiforme (facoltativa), materiale che brilla e alone. */
    addLamp({ light = null, mats = [], glows = [], base = 1, nightLight = false }) {
        // override: null = segue l'ora, true/false = accesa/spenta a mano. level = luce attuale (morbida).
        this.lamps.push({ light, mats, glows, base, nightLight, override: null, level: 0 });
        return this.lamps.length - 1;
    }

    /**
     * Mappa d'ambiente per i riflessi e la luce diffusa, per un livello di luce del giorno (0..4).
     * (three 0.160 non ha scene.environmentIntensity: l'intensità si regola nei colori.)
     */
    envFor(level) {
        if (this.envCache.has(level)) return this.envCache.get(level);
        const day = level / 4;
        const K = 0.1 + 0.26 * day;
        const lamps = (0.4 + (1 - day) * 1.2) * 0.4;
        const env = new THREE.Scene();
        const wall = new THREE.Color("#e9dfd2").lerp(new THREE.Color("#6f7aa8"), (1 - day) * 0.5).multiplyScalar(K);
        env.add(mesh(new THREE.BoxGeometry(24, 11, 24), new THREE.MeshBasicMaterial({ color: wall, side: THREE.BackSide }), [0, 3, 0]));
        const panel = (w, h, color, at, look) => {
            const m = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }), at);
            m.lookAt(...look);
            env.add(m);
        };
        const sky = new THREE.Color(5, 4.2, 3.2).multiplyScalar(0.05 + day * 0.4).lerp(new THREE.Color(0.08, 0.1, 0.22), 1 - day);
        panel(24, 24, new THREE.Color("#8a5a36").multiplyScalar(K), [0, -2.4, 0], [0, 10, 0]);
        panel(9, 6, sky, [-11.8, 4, 2], [0, 3, 2]);
        panel(8, 2.5, new THREE.Color("#2747c8").multiplyScalar(K), [-1, -0.5, -11.8], [-1, -0.5, 0]);
        panel(1.5, 1.5, new THREE.Color(3, 1.6, 0.6).multiplyScalar(lamps), [6, 2, -11.8], [6, 2, 0]);
        panel(1.5, 1.5, new THREE.Color(3, 1.2, 1.8).multiplyScalar(lamps), [-8, 0, -6], [0, 0, 0]);
        panel(2, 2, new THREE.Color(3, 2.4, 1.6).multiplyScalar(lamps), [2.6, 7, -3.6], [0, 0, 0]);
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        const tex = pmrem.fromScene(env, 0.03).texture;
        pmrem.dispose();
        this.envCache.set(level, tex);
        return tex;
    }

    /**
     * Ora del giorno (0..24): sole, colore della luce, luna, lampade.
     * Alba 5:30–8, tramonto 18–20:30; di notte (23–6) le lampade restano basse, tranne la lanterna.
     */
    setHour(h) {
        const day = smoothstep(5.5, 8, h) * (1 - smoothstep(18, 20.5, h));
        const golden = day * (1 - clamp(Math.min(h - 6.5, 19 - h) / 2.5, 0, 1));
        const night = 1 - day;
        // Sole basso e arancio all'alba e al tramonto, luna azzurra di notte.
        const elev = 0.62 - golden * 0.18;
        _dir.set(1, -elev, -0.42).normalize();
        this.sun.position.copy(this.sun.target.position).addScaledVector(_dir, -40);
        this.sun.color.set("#ffd9a8").lerp(_c.set("#ff8f45"), golden).lerp(_c.set("#7f9cff"), night);
        this.sun.intensity = 6 * day + 0.9 * night;
        this.hemi.intensity = 0.2 + 0.4 * day;
        this.hemi.color.set("#fff3e4").lerp(_c.set("#8a96c8"), night * 0.7);
        this.fill.intensity = 0.15 + 0.3 * day;
        const sleepHours = h >= 23 || h < 6;
        const auto = smoothstep(0.2, 0.85, night);
        // Ogni lampada segue l'ora, a meno che qualcuno non l'abbia accesa o spenta a mano.
        this.autoLights = auto;
        for (const l of this.lamps) {
            l.level += (Number(l.override ?? auto) - l.level) * 0.12;
            const dim = l.override === true ? 1 : sleepHours && !l.nightLight ? 0.25 : 1;
            const k = l.level * dim;
            if (l.light) l.light.intensity = l.base * k;
            for (const m of l.mats) m.emissiveIntensity = (m.userData.emOff ?? 0.15) + (m.userData.emOn ?? 1) * k;
            for (const g of l.glows) g.material.opacity = 0.05 + 0.45 * k;
        }
        this.dust.material.opacity = 0.7 * day;
        // Al mattino le lampade tornano automatiche.
        if (h >= 7 && h < 7.25) for (const l of this.lamps) l.override = null;
        const level = Math.round(day * 4);
        if (level !== this.envLevel) {
            this.envLevel = level;
            this.scene.environment = this.envFor(level);
        }
    }

    lampIsOn(i) {
        return this.lamps[i].override ?? (this.autoLights ?? 0) > 0.5;
    }

    /** Accende o spegne una sola lampada. Restituisce true se ora è accesa. */
    toggleLamp(i) {
        const on = !this.lampIsOn(i);
        this.lamps[i].override = on;
        return on;
    }

    /** Tutte insieme: se ce n'è almeno una accesa le spegne tutte, altrimenti le accende. */
    toggleLights() {
        const on = !this.lightsAreOn;
        for (const l of this.lamps) l.override = on;
        return on;
    }

    /** C'è almeno una lampada accesa? (Al buio completo Axl va a nanna.) */
    get lightsAreOn() {
        return this.lamps.some((_, i) => this.lampIsOn(i));
    }

    /** Il giradischi: il disco gira e il braccio si appoggia solo quando suona. */
    setMusic(on, labelColor = null) {
        this.music = on;
        // Ogni disco ha l'etichetta del suo colore.
        if (labelColor && labelColor !== this.labelColor) {
            this.labelColor = labelColor;
            const mat = this.record.material[1];
            mat.map?.dispose();
            mat.map = createRecordLabel(labelColor);
            mat.needsUpdate = true;
        }
    }

    /** Registra un oggetto cliccabile. */
    clickable(object, kind, lamp = null) {
        object.traverse((o) => {
            o.userData.kind = kind;
            if (lamp !== null) o.userData.lamp = lamp;
        });
        this.interactive.push({ object, kind });
    }

    // --- Pareti, pavimento, finestra -----------------------------------------
    buildShell() {
        const parquet = createParquetMaps({ size: this.low ? 512 : 1024 });
        // Listoni da 12 cm × 1,2 m: la texture copre 8 file (0,96 m) × 2 listoni (2,4 m).
        const rep = [(HALF_W * 2) / 9.6, (FRONT_Z - WALL_Z) / 3.84];
        for (const t of [parquet.color, parquet.normal, parquet.roughness]) t.repeat.set(...rep);
        const floorMat = new THREE.MeshStandardMaterial({
            map: parquet.color, normalMap: parquet.normal, roughnessMap: parquet.roughness,
            normalScale: new THREE.Vector2(0.8, 0.8), roughness: 1, envMapIntensity: 0.9,
        });
        this.group.add(receiver(new THREE.PlaneGeometry(HALF_W * 2, FRONT_Z - WALL_Z), floorMat, [0, F, (FRONT_Z + WALL_Z) / 2], [-Math.PI / 2, 0, 0]));

        const wall = this.mat.wall;
        this.group.add(solid(new THREE.PlaneGeometry(HALF_W * 2, CEIL - F), wall, [0, (F + CEIL) / 2, WALL_Z]));

        this.group.add(caster(new THREE.PlaneGeometry(HALF_W * 2, FRONT_Z - WALL_Z), wall, [0, CEIL, (FRONT_Z + WALL_Z) / 2], [Math.PI / 2, 0, 0]));

        this.group.add(solid(new THREE.PlaneGeometry(FRONT_Z - WALL_Z, CEIL - F), wall, [HALF_W, (F + CEIL) / 2, (FRONT_Z + WALL_Z) / 2], [0, -Math.PI / 2, 0]));

        // Parete sinistra con una portafinestra: in coordinate locali x = -z del mondo.
        const win = { z0: -2, z1: 11, y0: F + 0.6, y1: F + 9.4 };
        const outline = (points) => points.map(([x, y]) => new THREE.Vector2(x, y));
        const shape = new THREE.Shape(outline([[-FRONT_Z, F], [-WALL_Z, F], [-WALL_Z, CEIL], [-FRONT_Z, CEIL]]));
        shape.holes.push(new THREE.Path(outline([[-win.z1, win.y0], [-win.z1, win.y1], [-win.z0, win.y1], [-win.z0, win.y0]])));
        this.group.add(solid(new THREE.ShapeGeometry(shape), wall, [-HALF_W, 0, 0], [0, Math.PI / 2, 0]));
        // Infissi: proiettano la croce della finestra sul pavimento.
        this.windowFrame = this.mat.trim.clone();
        const [midZ, midY, width, height] = [(win.z0 + win.z1) / 2, (win.y0 + win.y1) / 2, win.z1 - win.z0, win.y1 - win.y0];
        for (const [dz, dy, z, y] of [
            [0.22, height, midZ, midY], [width, 0.22, midZ, F + 6.2],
            [0.3, height, win.z0 + 0.15, midY], [0.3, height, win.z1 - 0.15, midY], [width, 0.3, midZ, win.y1 - 0.15],
        ]) this.group.add(caster(new THREE.BoxGeometry(0.25, dy, dz), this.windowFrame, [-HALF_W + 0.05, y, z]));

        // Battiscopa.
        this.group.add(receiver(new THREE.BoxGeometry(HALF_W * 2, 0.32, 0.08), this.mat.trim, [0, F + 0.16, WALL_Z + 0.04]));
    }

    /** Con la camera fuori dalla finestra gli infissi non si disegnano (coprirebbero Axl); la loro ombra resta. */
    seeThrough(camera) {
        const inside = camera.position.x > -HALF_W + 0.6;
        this.windowFrame.colorWrite = this.windowFrame.depthWrite = inside;
    }

    floorAt(x, z) {
        const inRug = Math.abs(x - RUG.x) < RUG.hw - 0.1 && Math.abs(z - RUG.z) < RUG.hd - 0.1;
        return F + (inRug ? RUG.top : 0);
    }

    // --- Tappeto shaggy -------------------------------------------------------
    buildRug() {
        const maps = createRugMaps({ size: this.low ? 512 : 1024 });
        const w = RUG.hw * 2;
        const d = RUG.hd * 2;
        const shape = new THREE.Shape();
        const r = 0.35;
        shape.moveTo(-w / 2 + r, -d / 2);
        shape.lineTo(w / 2 - r, -d / 2);
        shape.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
        shape.lineTo(w / 2, d / 2 - r);
        shape.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2);
        shape.lineTo(-w / 2 + r, d / 2);
        shape.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r);
        shape.lineTo(-w / 2, -d / 2 + r);
        shape.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
        const geo = new THREE.ShapeGeometry(shape, 6);
        const uv = geo.attributes.uv;
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / d + 0.5);
        geo.rotateX(-Math.PI / 2);

        this.group.add(receiver(geo, new THREE.MeshStandardMaterial({ map: maps.color, roughness: 1, color: "#9a8a86" }), [RUG.x, F + 0.012, RUG.z]));

        // Pelo lungo: gusci sovrapposti con soglia d'alfa crescente.
        const shells = this.low ? 7 : 14;
        const height = 0.16;
        for (let k = 1; k <= shells; k++) {
            const t = k / shells;
            const m = new THREE.MeshStandardMaterial({
                map: maps.color, alphaMap: maps.tufts, alphaTest: 0.08 + t * 0.85, roughness: 1,
                color: new THREE.Color().setScalar(0.55 + 0.45 * t ** 0.7),
            });
            this.group.add(receiver(geo, m, [RUG.x + t * t * 0.02, F + 0.012 + t * height, RUG.z + t * t * 0.012]));
        }
        this.groundShadow(RUG.x, RUG.z, w + 0.6, d + 0.6, 0, 0.35);
    }

    // --- Divano blu cobalto in stile Togo -------------------------------------
    buildSofa() {
        const velvet = new THREE.MeshPhysicalMaterial({
            color: "#2448d0", roughness: 0.78, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color("#8fa6ff"),
            normalMap: createVelvetNormal(), normalScale: new THREE.Vector2(0.25, 0.25),
        });
        const g = group();
        const seat = solid(puffy(7.2, 1.5, 3.4, 0.6, { bulge: 0.06, ridges: 2, ridgeAmp: 0.05 }), velvet, [0, 0.75, 0.2]);
        const backrest = solid(puffy(7.2, 2.6, 1.5, 0.65, { bulge: 0.08, ridges: 4, ridgeAmp: 0.07 }), velvet, [0, 1.6, -1.25], [-0.2, 0, 0]);
        g.add(seat, backrest);
        for (const s of [-1, 1]) {
            g.add(solid(puffy(1.3, 1.9, 3.6, 0.6, { bulge: 0.1, ridges: 3, ridgeAmp: 0.06 }), velvet, [s * 3.85, 0.95, 0], [0, 0, s * -0.08]));
        }
        // Cuscini a scacchi.
        const checker = new THREE.MeshStandardMaterial({ map: createCheckerTexture({ cells: 6 }), roughness: 0.85 });
        const pillow = puffy(1.5, 1.4, 0.45, 0.2, { bulge: 0.18, keepUv: true });
        const p1 = solid(pillow, checker, [-2.3, 2.1, -0.4], [-0.25, 0.25, 0.12]);
        const p2 = solid(pillow, checker, [2.5, 2.05, -0.35], [-0.3, -0.3, -0.2]);
        g.add(p1, p2);
        g.position.set(-1.4, F, WALL_Z + 2.15);
        this.group.add(g);
        this.clickable(g, "sofa");
        // Posto di Axl: centro e altezza della seduta, bordo davanti, inizio dello schienale.
        this.sofa = { x: -1.4, z: g.position.z + 0.85, top: F + 1.52, front: g.position.z + 1.9, back: g.position.z - 0.55 };
        const { x, z } = g.position;
        this.solids.add(
            box(x, F + 0.74, z + 0.2, [3.6, 0.74, 1.7], 0, "seduta"),
            box(x, F + 1.5, z - 1.2, [3.6, 1.45, 0.75], 0, "schienale"),
            box(x - 3.85, F + 0.95, z, [0.68, 0.95, 1.8], 0, "bracciolo"),
            box(x + 3.85, F + 0.95, z, [0.68, 0.95, 1.8], 0, "bracciolo"),
            box(x - 2.3, F + 2.1, z - 0.4, [0.75, 0.7, 0.3], 0.25, "cuscino"),
            box(x + 2.5, F + 2.05, z - 0.35, [0.75, 0.7, 0.3], -0.3, "cuscino"),
        );
        this.groundShadow(-1.4, WALL_Z + 2.15, 10, 4.6, 0, 0.9);
    }

    // --- Poltrona in pelle nera con telaio cromato ----------------------------
    buildArmchair() {
        const g = group();
        const L = this.mat.leather;
        const seat = solid(puffy(2.1, 0.75, 2.2, 0.18, { bulge: 0.12 }), L, [0, 1.0, 0.15]);
        const back = solid(puffy(3.0, 1.6, 0.6, 0.18, { bulge: 0.12 }), L, [0, 1.55, -1.1]);
        g.add(seat, back);
        for (const s of [-1, 1]) {
            g.add(solid(puffy(0.55, 1.25, 2.85, 0.16, { bulge: 0.1 }), L, [s * 1.25, 1.27, -0.05]));
        }
        // Telaio: due anelli rettangolari di tubo cromato e montanti.
        const tube = (a, b) => {
            const m = caster(new THREE.CylinderGeometry(0.055, 0.055, a.distanceTo(b), 24), this.mat.chrome);
            m.position.addVectors(a, b).multiplyScalar(0.5);
            m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
            g.add(m);
        };
        const [hx, hz] = [1.55, 1.45];
        const corners = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]];
        corners.forEach(([x, z], i) => {
            const [nx, nz] = corners[(i + 1) % 4];
            tube(V(x, 0.05, z), V(x, 1.9, z));
            tube(V(x, 0.6, z), V(nx, 0.6, nz));
            if (i !== 2) tube(V(x, 1.9, z), V(nx, 1.9, nz)); // davanti, in alto, è aperta
        });
        g.position.set(8.2, F, -4.0);
        g.rotation.y = -0.75;
        this.group.add(g);
        this.solids.add(box(8.2, F + 1.2, -4.0, [1.65, 1.2, 1.5], -0.75, "poltrona"));
        this.groundShadow(8.2, -4.0, 4.2, 4.2, 0.75, 0.75);
    }

    // --- Tavolino in vetro e acciaio, con vaso a scacchi ------------------------
    buildGlassTable() {
        const g = group();
        const glass = new THREE.MeshPhysicalMaterial({
            color: "#d8efe6", roughness: 0.04, metalness: 0, transparent: true, opacity: 0.3,
            clearcoat: 1, depthWrite: false, envMapIntensity: 1.6,
        });
        const top = mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.07, 64), glass, [0, 1.62, 0]);
        top.renderOrder = 2;
        g.add(top, caster(new THREE.TorusGeometry(1.1, 0.045, 16, 96), this.mat.chrome, [0, 1.55, 0], [Math.PI / 2, 0, 0]));
        for (let k = 0; k < 4; k++) {
            const a = (k / 4) * TAU + Math.PI / 4;
            g.add(caster(new THREE.CylinderGeometry(0.05, 0.05, 1.55, 24), this.mat.chrome, [Math.cos(a) * 1.1, 0.78, Math.sin(a) * 1.1]));
        }
        // Vaso a scacchi.
        const prof = [[0, 0], [0.32, 0], [0.42, 0.25], [0.45, 0.6], [0.32, 1.0], [0.2, 1.2], [0.24, 1.3], [0.2, 1.3]];
        const vaseMat = new THREE.MeshPhysicalMaterial({
            map: createCheckerTexture({ cells: 8, repeat: [3, 2] }), roughness: 0.2, clearcoat: 1,
        });
        g.add(solid(smoothLathe(prof, 72), vaseMat, [0.3, 1.66, -0.2]));
        // Due steli secchi.
        for (const [dx, h, tilt] of [[-0.05, 1.6, -0.25], [0.06, 1.9, 0.18]]) {
            const curve = new THREE.QuadraticBezierCurve3(
                V(0, 0, 0), V(tilt * 0.4, h * 0.6, 0), V(tilt * 1.4, h, 0.1),
            );
            g.add(caster(new THREE.TubeGeometry(curve, 24, 0.015, 8), matte("#c79a5b", 0.8), [0.3 + dx, 2.9, -0.2]));
            const head = mesh(new THREE.SphereGeometry(0.12, 24, 16), matte("#e8c98f", 0.9));
            head.scale.set(0.8, 1.4, 0.8);
            head.position.set(0.3 + dx + tilt * 1.4, 2.9 + h, -0.1);
            g.add(head);
        }
        g.position.set(4.55, F, -5.2);
        this.group.add(g);
        this.groundShadow(4.6, -4.9, 3.0, 3.0, 0, 0.5);
    }

    // --- Lampada a fungo ------------------------------------------------------
    mushroomLamp(color, scale, x, y, z, light = false) {
        const g = group();
        const mat = new THREE.MeshPhysicalMaterial({
            color, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05,
            emissive: color, emissiveIntensity: 0.35,
        });
        mat.userData.emOff = 0.12;
        mat.userData.emOn = 0.35;
        const capMat = mat.clone();
        capMat.userData.emOff = 0.15;
        capMat.userData.emOn = 1.1;
        const stem = [[0, 0], [0.42, 0], [0.44, 0.06], [0.3, 0.14], [0.13, 0.32], [0.1, 0.7], [0.1, 1.0], [0, 1.0]];
        const cap = [[0, 1.0], [0.25, 0.98], [0.62, 0.92], [0.68, 1.0], [0.62, 1.24], [0.42, 1.42], [0, 1.5]];
        const s = solid(smoothLathe(stem, 72), mat);
        const c = solid(smoothLathe(cap, 72), capMat);
        g.add(s, c);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
            map: this.glowTex, color, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        glow.position.y = 0.95;
        glow.scale.setScalar(2.6);
        g.add(glow);
        let l = null;
        if (light && !this.low) {
            l = new THREE.PointLight(color, 0, 7, 2);
            l.position.y = 0.85;
            g.add(l);
        }
        const lampId = this.addLamp({ light: l, mats: [mat, capMat], glows: [glow], base: 3 });
        g.scale.setScalar(scale);
        g.position.set(x, y, z);
        this.group.add(g);
        this.clickable(s, "lamp", lampId);
        this.clickable(c, "lamp", lampId);
        return g;
    }

    // --- Tavolino rosso a molla con lampada gialla ------------------------------
    buildSpringTable() {
        const g = group();
        const R = this.mat.red;
        const top = solid(new THREE.CylinderGeometry(0.95, 0.95, 0.12, 72), R, [0, 2.05, 0]);
        const base = solid(new THREE.CylinderGeometry(0.75, 0.8, 0.1, 72), R, [0, 0.05, 0]);
        g.add(top, base);
        const turns = 6;
        const pts = [];
        for (let i = 0; i <= 160; i++) {
            const t = i / 160;
            const a = t * turns * TAU;
            const r = 0.5 - Math.sin(t * Math.PI) * 0.12;
            pts.push(V(Math.cos(a) * r, 0.1 + t * 1.9, Math.sin(a) * r));
        }
        g.add(solid(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 400, 0.055, 12), R));
        g.position.set(-6.6, F, -5.4);
        this.group.add(g);
        this.groundShadow(-6.6, -5.4, 2.2, 2.2, 0, 0.6);
        this.mushroomLamp("#ffc21f", 1.05, -6.6, F + 2.11, -5.4, true);
        // Lampada rosa a terra, sul lato.
        this.mushroomLamp("#ff8db7", 1.45, -6.6, F, -3.2, false);
        this.solids.add(cylinder(-6.6, -5.4, 0.98, F, F + 3.7, "tavolino"), cylinder(-6.6, -3.2, 1.0, F, F + 2.2, "lampada"));
        this.groundShadow(-6.6, -3.2, 1.8, 1.8, 0, 0.6);
    }

    // --- Scaffale metallico con dischi e giradischi -----------------------------
    buildShelf() {
        const g = group();
        const W = 5.2;
        const D = 1.4;
        const S = this.mat.steel;
        for (const [x, z] of [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]]) {
            g.add(solid(rbox(0.09, 3.9, 0.09, 0.03), S, [x, 1.95, z]));
        }
        for (const y of [0.35, 2.0, 3.85]) {
            g.add(solid(rbox(W + 0.12, 0.07, D + 0.1, 0.03), S, [0, y, 0]));
        }
        // Dischi in piedi sul ripiano basso.
        const sleeves = ["#ff7a1a", "#2448d0", "#f3ead8", "#d6227a", "#ffc21f", "#1a181c", "#5fa36a", "#ff8db7", "#e8432e"];
        const rand = this.rand;
        let x = -W / 2 + 0.25;
        while (x < W / 2 - 0.4) {
            const t = 0.04 + rand() * 0.04;
            g.add(caster(rbox(t, 1.24, 1.24, 0.015, 2), matte(sleeves[Math.floor(rand() * sleeves.length)], 0.7), [x, 0.39 + 0.62, 0], [0, 0, (rand() - 0.5) * 0.06]));
            x += t + 0.015;
            if (rand() < 0.08) x += 0.25;
        }
        // Ripiano centrale: pila di dischi e una copertina esposta.
        for (let k = 0; k < 6; k++) {
            g.add(caster(rbox(1.24, 0.05, 1.24, 0.02, 2), matte(sleeves[(k * 4) % sleeves.length], 0.7), [-1.4, 2.06 + k * 0.05, 0], [0, (rand() - 0.5) * 0.2, 0]));
        }
        g.add(caster(rbox(1.24, 1.24, 0.04, 0.02, 2), new THREE.MeshStandardMaterial({ map: createPosterTexture(0), roughness: 0.7 }), [1.1, 2.66, -0.35], [-0.12, 0, 0]));
        // Giradischi.
        const plinth = solid(new RoundedBoxGeometry(1.9, 0.3, 1.4, 6, 0.08), matte("#f3efe8", 0.4), [-0.9, 4.04, 0]);
        const platter = solid(new THREE.CylinderGeometry(0.6, 0.6, 0.06, 72), this.mat.steel, [-1.05, 4.22, 0]);
        const record = mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.02, 72), [
            matte("#0c0c0e", 0.3),
            new THREE.MeshStandardMaterial({ map: createRecordLabel("#ff7a1a"), roughness: 0.35 }),
            new THREE.MeshStandardMaterial({ color: "#0c0c0e" }),
        ], [-1.05, 4.26, 0]);
        this.record = record;
        // Braccio del giradischi con perno: si sposta sul disco quando suona.
        const armPivot = group();
        armPivot.position.set(-0.2, 4.34, -0.45);
        const arm = solid(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 16), this.mat.chrome, [0, 0, 0.45], [Math.PI / 2, 0, 0]);
        const head = solid(rbox(0.08, 0.05, 0.14, 0.02), this.mat.frame, [0, -0.02, 0.9]);
        armPivot.add(arm, head);
        armPivot.rotation.y = 0.35;
        this.tonearm = armPivot;
        const turntable = group();
        turntable.add(plinth, platter, record, armPivot);
        g.add(turntable);
        this.clickable(turntable, "record");
        // Vaso di pothos con rami ricadenti.
        g.add(solid(new THREE.CylinderGeometry(0.38, 0.3, 0.6, 56), matte("#f3efe8", 0.55), [1.6, 4.18, 0.05]));
        g.position.set(6.4, F, WALL_Z + 0.85);
        this.group.add(g);
        this.groundShadow(6.4, WALL_Z + 0.85, 6.2, 2.2, 0, 0.7);
        this.mushroomLamp("#ff7a1a", 0.95, 6.4 + 0.9, F + 3.89, WALL_Z + 0.85, true);
        this.buildPothos(V(6.4 + 1.6, F + 4.45, WALL_Z + 0.9));
    }

    buildPothos(origin) {
        const tex = createPothosTexture();
        const leafGeo = leafGeometry(2, 3, 0.25, 0.1);
        const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5 });
        const vines = [
            [[0, 0, 0], [0.5, -0.2, 0.5], [0.7, -1.4, 0.75], [0.8, -2.8, 0.8], [0.6, -3.6, 0.75]],
            [[0, 0, 0], [-0.4, -0.1, 0.5], [-0.7, -0.9, 0.8], [-0.9, -1.9, 0.85]],
            [[0, 0, 0], [0.2, 0.1, 0.4], [1.0, -0.6, 0.7], [1.3, -1.6, 0.75], [1.2, -2.4, 0.7]],
        ].map((pts) => new THREE.CatmullRomCurve3(pts.map((p) => V(...p).add(origin))));
        const stemMat = matte("#4f7a33", 0.7);
        const perVine = 13;
        const inst = new THREE.InstancedMesh(leafGeo, mat, vines.length * perVine + 8);
        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        const e = new THREE.Euler();
        const s = V();
        const P = V();
        let n = 0;
        const rand = this.rand;
        vines.forEach((curve, vi) => {
            this.group.add(caster(new THREE.TubeGeometry(curve, 48, 0.025, 8), stemMat));
            for (let k = 0; k < perVine; k++) {
                curve.getPointAt(0.06 + (k / perVine) * 0.92, P);
                const size = 0.42 - k * 0.012 + rand() * 0.08;
                s.setScalar(size);
                e.set(-0.6 + rand() * 0.6, (k % 2 ? 1 : -1) * (0.6 + rand() * 0.6) + vi, (rand() - 0.5) * 0.8);
                q.setFromEuler(e);
                m.compose(P, q, s);
                inst.setMatrixAt(n++, m);
            }
        });
        // Ciuffo sopra il vaso.
        for (let k = 0; k < 8; k++) {
            P.copy(origin).add(V((rand() - 0.5) * 0.4, 0.05, (rand() - 0.5) * 0.4));
            s.setScalar(0.45 + rand() * 0.1);
            e.set(-0.3 - rand() * 0.6, (k / 8) * TAU, 0);
            q.setFromEuler(e);
            m.compose(P, q, s);
            inst.setMatrixAt(n++, m);
        }
        inst.count = n;
        inst.castShadow = true;
        this.group.add(inst);
    }

    // --- Lampada ad arco cromata -----------------------------------------------
    buildArcLamp() {
        const g = group();
        const base = solid(new RoundedBoxGeometry(1.1, 0.5, 0.75, 6, 0.12), new THREE.MeshPhysicalMaterial({ color: "#f4f1ec", roughness: 0.22, clearcoat: 1 }), [0, 0.25, 0]);
        g.add(base);
        const pts = [[0, 0.5, 0], [0.05, 3, 0.05], [0.4, 6.2, 0.4], [1.7, 8.2, 1.2], [3.4, 8.3, 2.1], [4.5, 7.4, 2.6], [4.8, 6.9, 2.7]];
        const curve = new THREE.CatmullRomCurve3(pts.map((p) => V(...p)));
        g.add(solid(new THREE.TubeGeometry(curve, 160, 0.06, 16), this.mat.chrome));
        const shade = solid(new THREE.SphereGeometry(0.85, 64, 24, 0, TAU, 0, Math.PI / 2.1), this.mat.chrome);
        shade.material = this.mat.chrome.clone();
        shade.material.side = THREE.DoubleSide;
        shade.position.set(4.8, 6.75, 2.7);
        g.add(shade);
        const bulbMat = new THREE.MeshStandardMaterial({ color: "#000000", emissive: "#ffd9a8" });
        bulbMat.userData.emOff = 0.3;
        bulbMat.userData.emOn = 3;
        const bulb = mesh(new THREE.SphereGeometry(0.28, 32, 20), bulbMat, [4.8, 6.72, 2.7]);
        g.add(bulb);
        const l = new THREE.PointLight(0xffd6a0, 0, 12, 2);
        l.position.set(4.8, 6.4, 2.7);
        g.add(l);
        const arcId = this.addLamp({ light: l, mats: [bulbMat], base: 7 });
        g.position.set(-9.6, F, -6.6);
        this.group.add(g);
        this.clickable(base, "lamp", arcId);
        this.clickable(shade, "lamp", arcId);
        this.clickable(bulb, "lamp", arcId);
        this.groundShadow(-9.6, -6.6, 1.8, 1.4, 0, 0.7);
    }

    // --- Lanterna di carta sferica -----------------------------------------------
    buildLantern() {
        const pts = [];
        const R = 1.1;
        for (let i = 0; i <= 64; i++) {
            const t = (i / 64) * Math.PI;
            const rib = 1 + 0.025 * Math.cos(t * 26);
            pts.push(new THREE.Vector2(Math.sin(t) * R * rib + 0.001, -Math.cos(t) * R * 0.96));
        }
        const paper = new THREE.MeshStandardMaterial({
            color: "#fff8ee", roughness: 0.9, emissive: "#ffd9a6", emissiveIntensity: 1.1, side: THREE.DoubleSide,
        });
        const lantern = caster(new THREE.LatheGeometry(pts, 72), paper, [2.6, F + 7.2, -3.6]);
        this.group.add(lantern);
        this.group.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, CEIL - (F + 8.2), 10), this.mat.frame, [2.6, (CEIL + F + 8.2) / 2, -3.6]));
        paper.userData.emOff = 0.2;
        paper.userData.emOn = 1.1;
        // La lanterna fa da lucina notturna: resta accesa anche mentre Axl dorme.
        const l = new THREE.PointLight(0xffd8a8, 0, 14, 2);
        l.position.copy(lantern.position);
        this.group.add(l);
        const lanternId = this.addLamp({ light: l, mats: [paper], base: 6, nightLight: true });
        this.lantern = lantern;
        this.clickable(lantern, "lamp", lanternId);
    }

    // --- Specchio ondulato blu, appoggiato accanto alla poltrona ------------------
    buildMirror() {
        this.mirror = new Mirror({ x: 6.05, z: -3.2, yaw: -0.8, floor: F, low: this.low });
        this.group.add(this.mirror.object);
        this.clickable(this.mirror.object, "mirror");
        this.solids.add(this.mirror.solid);
        this.groundShadow(this.mirror.x, this.mirror.z - 0.1, 2.6, 0.9, -this.mirror.yaw, 0.7);
    }

    // --- Poster -----------------------------------------------------------------
    buildPosters() {
        [[-3.9, 0], [-0.4, 1]].forEach(([x, kind]) => {
            const w = 2.4;
            const h = 3.2;
            const frame = solid(rbox(w + 0.16, h + 0.16, 0.08, 0.035), this.mat.frame, [x, F + 6.0, WALL_Z + 0.05]);
            const art = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: createPosterTexture(kind), roughness: 0.55 }), [x, F + 6.0, WALL_Z + 0.1]);
            art.receiveShadow = true;
            this.group.add(frame, art);
        });
    }

    // --- Monstera in vaso ---------------------------------------------------------
    buildMonstera() {
        const g = group();
        const potProfile = [[0, 0], [0.75, 0], [0.9, 0.2], [0.95, 1.5], [0.88, 1.55], [0.8, 1.45], [0, 1.45]];
        g.add(solid(smoothLathe(potProfile, 72), matte("#c8653c", 0.85)));
        const leafGeo = leafGeometry(6, 8, 0.35, 0.35);
        const leafMat = new THREE.MeshStandardMaterial({ map: createMonsteraTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.45 });
        const stemMat = matte("#3f6b2e", 0.7);
        const rand = this.rand;
        const N = 9;
        for (let k = 0; k < N; k++) {
            const a = (k / N) * TAU + rand() * 0.4;
            const lean = 0.5 + rand() * 0.9;
            const h = 2.6 + rand() * 2.2;
            const end = V(Math.cos(a) * lean * 1.6, h, Math.sin(a) * lean * 1.6);
            const curve = new THREE.QuadraticBezierCurve3(
                V(0, 1.3, 0), V(end.x * 0.3, h * 0.75, end.z * 0.3), end,
            );
            g.add(caster(new THREE.TubeGeometry(curve, 24, 0.035, 10), stemMat));
            const leaf = solid(leafGeo, leafMat);
            const size = 1.6 + rand() * 0.9;
            leaf.scale.setScalar(size);
            leaf.position.copy(end);
            leaf.rotation.set(-0.9 - rand() * 0.5, -a + Math.PI / 2, 0, "YXZ");
            g.add(leaf);
            this.swayers.push({ obj: leaf, base: leaf.rotation.x, phase: rand() * 6 });
        }
        g.position.set(-10.1, F, -6.4);
        this.group.add(g);
        this.groundShadow(-10.1, -6.4, 2.4, 2.4, 0, 0.7);
    }

    // --- Orologio da parete anni '70: segna l'ora del gioco ---------------------------
    buildClock() {
        const g = group();
        const R = 0.95;
        const rim = caster(new THREE.CylinderGeometry(R, R, 0.2, 96), new THREE.MeshPhysicalMaterial({ color: "#ff7a1a", roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 }), [0, 0, 0], [Math.PI / 2, 0, 0]);
        const face = mesh(new THREE.CircleGeometry(R * 0.84, 96), matte("#f7f1e6", 0.6), [0, 0, 0.102]);
        face.receiveShadow = true;
        g.add(rim, face);
        // Tacche delle ore: le quattro principali più grandi e blu.
        const dark = matte("#1a181c", 0.5);
        const blue = matte("#2448d0", 0.4);
        for (let i = 0; i < 12; i++) {
            const major = i % 3 === 0;
            const tick = mesh(rbox(major ? 0.08 : 0.04, major ? 0.2 : 0.11, 0.02, 0.012, 2), major ? blue : dark);
            const a = (i / 12) * TAU;
            tick.position.set(Math.sin(a) * R * 0.68, Math.cos(a) * R * 0.68, 0.11);
            tick.rotation.z = -a;
            g.add(tick);
        }
        // Finestrella con il numero del giorno.
        const c = document.createElement("canvas");
        c.width = 128;
        c.height = 80;
        const dateTex = new THREE.CanvasTexture(c);
        dateTex.colorSpace = THREE.SRGBColorSpace;
        g.add(mesh(new THREE.PlaneGeometry(0.34, 0.21), new THREE.MeshBasicMaterial({ map: dateTex }), [0, -0.36, 0.106]));
        // Lancette (perno al centro) e bottone rosso.
        const hand = (w, len, z) => {
            const geo = rbox(w, len, 0.025, 0.012, 2);
            geo.translate(0, len / 2 - 0.06, 0);
            const m = caster(geo, dark, [0, 0, z]);
            g.add(m);
            return m;
        };
        const hour = hand(0.075, 0.48, 0.125);
        const minute = hand(0.05, 0.7, 0.145);
        g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 32), this.mat.red, [0, 0, 0.165], [Math.PI / 2, 0, 0]));
        g.position.set(2.9, F + 5.4, WALL_Z + 0.1);
        this.group.add(g);
        this.clock = { hour, minute, dateTex, ctx: c.getContext("2d"), label: "", realUntil: 0, real: "" };
        this.clickable(g, "clock");
    }

    /** Tocco sull'orologio: la finestrella mostra la data di oggi ("22 DIC") per qualche secondo. */
    showRealDate(date = new Date()) {
        const months = ["GEN", "FEB", "MAR", "APR", "MAG", "GIU", "LUG", "AGO", "SET", "OTT", "NOV", "DIC"];
        this.clock.real = `${date.getDate()} ${months[date.getMonth()]}`;
        this.clock.realUntil = performance.now() + 6000;
    }

    /** Muove le lancette sull'ora del gioco e aggiorna il giorno nella finestrella. */
    setClock(hour, day) {
        const k = this.clock;
        k.hour.rotation.z = -((hour % 12) / 12) * TAU;
        k.minute.rotation.z = -(hour % 1) * TAU;
        // Di solito la finestrella mostra il giorno del gioco; dopo un tocco, per qualche secondo, la data vera.
        const real = performance.now() < k.realUntil;
        const label = real ? k.real : String(day);
        if (label !== k.label) {
            k.label = label;
            const ctx = k.ctx;
            ctx.fillStyle = "#1a181c";
            ctx.fillRect(0, 0, 128, 80);
            ctx.fillStyle = "#ffcf6b";
            ctx.font = real ? "800 34px Figtree, system-ui, sans-serif" : "800 56px Figtree, system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(label, 64, 43);
            k.dateTex.needsUpdate = true;
        }
    }

    // --- Pouf bouclé -------------------------------------------------------------
    buildPouf() {
        const pts = [];
        const R = 1.15;
        const H = 1.25;
        for (let i = 0; i <= 40; i++) {
            const t = i / 40;
            // Superellisse: fianchi dritti, bordi molto arrotondati.
            const a = -Math.PI / 2 + t * Math.PI;
            const c = Math.cos(a);
            const s = Math.sin(a);
            pts.push(new THREE.Vector2(Math.sign(c) * Math.abs(c) ** 0.45 * R + 0.001, (Math.sign(s) * Math.abs(s) ** 0.6 * 0.5 + 0.5) * H));
        }
        const mat = new THREE.MeshPhysicalMaterial({
            color: "#f1ebe0", roughness: 0.95, sheen: 1, sheenColor: new THREE.Color("#ffffff"), sheenRoughness: 0.8,
            normalMap: createBoucleNormal(), normalScale: new THREE.Vector2(1.2, 1.2),
        });
        const pouf = solid(new THREE.LatheGeometry(pts, 72), mat);
        // Sul bordo del tappeto, in vista: Axl ci salta sopra.
        const px = -2.85;
        const pz = -1.2;
        const base = this.floorAt(px, pz);
        pouf.position.set(px, base, pz);
        this.group.add(pouf);
        this.groundShadow(px, pz, 3.0, 3.0, 0, 0.8);
        this.pouf = { x: px, z: pz, r: R, top: base + H, mesh: pouf, squash: 0 };
        this.clickable(pouf, "pouf");
    }

    // --- Pulviscolo nel raggio di sole -----------------------------------------------
    buildDust() {
        const count = this.low ? 120 : 260;
        const pos = new Float32Array(count * 3);
        const rand = this.rand;
        for (let i = 0; i < count; i++) {
            pos[i * 3] = -11 + rand() * 13;
            pos[i * 3 + 1] = F + rand() * 8;
            pos[i * 3 + 2] = -3 + rand() * 11;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        this.dust = new THREE.Points(geo, new THREE.PointsMaterial({
            size: 0.035, map: this.glowTex, transparent: true, opacity: 0.7, depthWrite: false,
            color: "#fff0d0", blending: THREE.AdditiveBlending,
        }));
        this.group.add(this.dust);
    }

    /** Area calpestabile per Axl (sul tappeto e attorno), dati i limiti visibili della camera. */
    bounds(halfWidth) {
        const w = Math.max(0.8, Math.min(halfWidth - 2.1, 4.0));
        return { minX: -w, maxX: w, minY: F, maxY: F + 4, minZ: -1.6, maxZ: 2.0 };
    }

    update(dt, time, motion) {
        // Pulviscolo che fluttua lentamente.
        const arr = this.dust.geometry.attributes.position.array;
        for (let i = 0; i < arr.length; i += 3) {
            arr[i] += Math.sin(time * 0.3 + i) * 0.002 * motion;
            arr[i + 1] += Math.sin(time * 0.2 + i * 0.37) * 0.0015 * motion;
            arr[i + 2] += Math.cos(time * 0.25 + i * 0.11) * 0.0015 * motion;
        }
        this.dust.geometry.attributes.position.needsUpdate = true;
        // Il disco gira (solo se suona), la lanterna e le foglie si muovono appena.
        this.spin = (this.spin || 0) + ((this.music ? 3.5 : 0) - (this.spin || 0)) * Math.min(1, dt * 2);
        this.record.rotation.y -= dt * this.spin;
        this.armAngle += ((this.music ? -0.28 : 0.35) - this.armAngle) * Math.min(1, dt * 3);
        this.tonearm.rotation.y = this.armAngle;
        // Il pouf si schiaccia quando Axl ci salta sopra.
        const p = this.pouf;
        p.squash *= Math.exp(-dt * 6);
        p.mesh.scale.set(1 + p.squash * 0.08, 1 - p.squash * 0.15, 1 + p.squash * 0.08);
        this.lantern.rotation.y += dt * 0.05 * motion;
        for (const s of this.swayers) s.obj.rotation.x = s.base + Math.sin(time * 0.6 + s.phase) * 0.015 * motion;
    }
}
