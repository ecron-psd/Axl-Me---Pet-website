// Soggiorno pop anni '70: pareti bianche, parquet caldo, tappeto shaggy a scacchi,
// divano blu cobalto, poltrona cromata, lampade a fungo, luce del sole dalla finestra.
// Interfaccia usata da main.js: group, floorAt, bounds, setHour, update, contactShadow,
// interactive (oggetti cliccabili: lampade, giradischi, pouf), toggleLights, setMusic, pouf.
// Scala: 1 unità = 25 cm.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { shared } from "./shaders.js";
import { createSoftSprite } from "./textures.js";
import {
    createParquetMaps, createRugMaps, createBoucleNormal, createVelvetNormal, createCheckerTexture,
    createPosterTexture, createMonsteraTexture, createPothosTexture, createContactShadowTexture, createRecordLabel,
} from "./room-textures.js";
import { mulberry32 } from "./noise.js";

export const FLOOR_Y = -2.3;
const F = FLOOR_Y;
const WALL_Z = -8;
const HALF_W = 12;
const CEIL = F + 10.8;
const FRONT_Z = 24;

// Tappeto (centro, mezze misure) e altezza del pelo su cui si appoggia Axl.
const RUG = { x: 0, z: 0.4, hw: 4.4, hd: 3.0, top: 0.1 };

// Direzione della luce del sole (entra dalla finestra sulla parete sinistra).
const _dir = new THREE.Vector3();
const _c = new THREE.Color();

/** Profilo di tornio addolcito: i punti diventano una curva continua (niente spigoli a gradini). */
function smoothLathe(points, radial = 72, perPoint = 6) {
    const v = points.map((p) => (p.isVector2 ? p : new THREE.Vector2(p[0], p[1])));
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
        if (ridges) off += ridgeAmp * (0.5 + 0.5 * Math.cos(((y / h) + 0.5) * ridges * Math.PI * 2)) * (1 - ay ** 6);
        p.setXYZ(i, x + n.getX(i) * off, y + n.getY(i) * off, z + n.getZ(i) * off);
    }
    if (!keepUv) g.computeVertexNormals();
    return g;
}

function shadowed(mesh, cast = true, receive = true) {
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    return mesh;
}

export class Room {
    constructor({ renderer, scene, quality = "high" }) {
        this.scene = scene;
        this.quality = quality;
        this.low = quality === "low";
        this.group = new THREE.Group();
        scene.add(this.group);
        this.rand = mulberry32(7);
        this.swayers = [];
        this.interactive = []; // { object, kind }
        this.music = false;
        this.armAngle = 0;
        this.shadowTex = createContactShadowTexture();
        this.glowTex = createSoftSprite();

        // Fuori dall'acqua: niente caustiche.
        shared.uCausticStrength.value = 0;
        scene.fog = null;
        scene.background = new THREE.Color("#efe7dc");

        this.buildMaterials();
        this.buildLights();
        this.buildEnvMap(renderer);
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
        this.buildFigurines();
        this.buildDust();
    }

    // --- Materiali condivisi ------------------------------------------------
    buildMaterials() {
        this.mat = {
            wall: new THREE.MeshStandardMaterial({ color: "#f1ebe2", roughness: 0.95 }),
            trim: new THREE.MeshStandardMaterial({ color: "#f7f3ec", roughness: 0.6 }),
            chrome: new THREE.MeshStandardMaterial({ color: "#f2f2f4", metalness: 1, roughness: 0.1 }),
            steel: new THREE.MeshStandardMaterial({ color: "#c9ccd1", metalness: 0.85, roughness: 0.32 }),
            leather: new THREE.MeshPhysicalMaterial({
                color: "#121214", roughness: 0.45, clearcoat: 0.6, clearcoatRoughness: 0.35, sheen: 0.3, sheenColor: new THREE.Color("#3a3a44"),
            }),
            red: new THREE.MeshPhysicalMaterial({ color: "#d5241c", roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 }),
            blackGloss: new THREE.MeshPhysicalMaterial({ color: "#0d0d10", roughness: 0.25, clearcoat: 1 }),
            frame: new THREE.MeshStandardMaterial({ color: "#1a181c", roughness: 0.4, metalness: 0.2 }),
        };
    }

    contactShadow(w, d, opacity = 1) {
        const m = new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({
                map: this.shadowTex, transparent: true, depthWrite: false, opacity,
                polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
            }),
        );
        m.rotation.x = -Math.PI / 2;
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
        return s;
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

        // Luci delle lampade: si accendono la sera. Su "low" solo lanterna e lampada ad arco.
        this.lamps = [];
    }

    /** Registra una lampada: luce puntiforme (facoltativa), materiale che brilla e alone. */
    addLamp({ light = null, mats = [], glows = [], base = 1, nightLight = false }) {
        // override: null = segue l'ora, true/false = accesa/spenta a mano. level = luce attuale (morbida).
        this.lamps.push({ light, mats, glows, base, nightLight, override: null, level: 0 });
        return this.lamps.length - 1;
    }

    buildEnvMap(renderer) {
        this.renderer = renderer;
        this.envCache = new Map();
        this.envLevel = -1;
    }

    /**
     * Mappa d'ambiente per i riflessi e la luce diffusa, per un livello di luce del giorno (0..4).
     * (three 0.160 non ha scene.environmentIntensity: l'intensità si regola nei colori.)
     */
    envFor(level) {
        if (this.envCache.has(level)) return this.envCache.get(level);
        const day = level / 4;
        const K = 0.1 + 0.26 * day;
        const env = new THREE.Scene();
        const wall = new THREE.Color("#e9dfd2").lerp(new THREE.Color("#6f7aa8"), (1 - day) * 0.5);
        const box = new THREE.Mesh(
            new THREE.BoxGeometry(24, 11, 24),
            new THREE.MeshBasicMaterial({ color: wall.multiplyScalar(K), side: THREE.BackSide }),
        );
        box.position.y = 3;
        env.add(box);
        const panel = (w, h, color, pos, look) => {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
            m.position.copy(pos);
            m.lookAt(look);
            env.add(m);
        };
        const lamps = 0.4 + (1 - day) * 1.2;
        panel(24, 24, new THREE.Color("#8a5a36").multiplyScalar(K), new THREE.Vector3(0, -2.4, 0), new THREE.Vector3(0, 10, 0));
        panel(9, 6, new THREE.Color(5, 4.2, 3.2).multiplyScalar(0.05 + day * 0.4).lerp(new THREE.Color(0.08, 0.1, 0.22), 1 - day),
            new THREE.Vector3(-11.8, 4, 2), new THREE.Vector3(0, 3, 2));
        panel(8, 2.5, new THREE.Color("#2747c8").multiplyScalar(K), new THREE.Vector3(-1, -0.5, -11.8), new THREE.Vector3(-1, -0.5, 0));
        panel(1.5, 1.5, new THREE.Color(3, 1.6, 0.6).multiplyScalar(lamps * 0.4), new THREE.Vector3(6, 2, -11.8), new THREE.Vector3(6, 2, 0));
        panel(1.5, 1.5, new THREE.Color(3, 1.2, 1.8).multiplyScalar(lamps * 0.4), new THREE.Vector3(-8, 0, -6), new THREE.Vector3(0, 0, 0));
        panel(2, 2, new THREE.Color(3, 2.4, 1.6).multiplyScalar(lamps * 0.4), new THREE.Vector3(2.6, 7, -3.6), new THREE.Vector3(0, 0, 0));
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
        const ss = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a))) ** 2 * (3 - 2 * Math.min(1, Math.max(0, (x - a) / (b - a))));
        const day = ss(5.5, 8, h) * (1 - ss(18, 20.5, h));
        const golden = day * (1 - Math.min(1, Math.max(0, Math.min(h - 6.5, 19 - h) / 2.5)));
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
        const auto = ss(0.2, 0.85, night);
        // Ogni lampada segue l'ora, a meno che qualcuno non l'abbia accesa o spenta a mano.
        this.autoLights = auto;
        for (const l of this.lamps) {
            const target = l.override === null ? auto : l.override ? 1 : 0;
            l.level += (target - l.level) * 0.12;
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
        this.daylight = day;
    }

    lampIsOn(i) {
        const l = this.lamps[i];
        return l.override === null ? (this.autoLights ?? 0) > 0.5 : l.override;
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
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, FRONT_Z - WALL_Z), floorMat);
        floor.rotation.x = -Math.PI / 2;
        floor.position.set(0, F, (FRONT_Z + WALL_Z) / 2);
        floor.receiveShadow = true;
        this.group.add(floor);

        const wall = this.mat.wall;
        const back = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, CEIL - F), wall), true, true);
        back.position.set(0, (F + CEIL) / 2, WALL_Z);
        this.group.add(back);

        const ceiling = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, FRONT_Z - WALL_Z), wall), true, false);
        ceiling.rotation.x = Math.PI / 2;
        ceiling.position.set(0, CEIL, (FRONT_Z + WALL_Z) / 2);
        this.group.add(ceiling);

        const right = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(FRONT_Z - WALL_Z, CEIL - F), wall), true, true);
        right.rotation.y = -Math.PI / 2;
        right.position.set(HALF_W, (F + CEIL) / 2, (FRONT_Z + WALL_Z) / 2);
        this.group.add(right);

        // Parete sinistra con una portafinestra: in coordinate locali x = -z del mondo.
        const win = { z0: -2, z1: 11, y0: F + 0.6, y1: F + 9.4 };
        const shape = new THREE.Shape();
        shape.moveTo(-FRONT_Z, F);
        shape.lineTo(-WALL_Z, F);
        shape.lineTo(-WALL_Z, CEIL);
        shape.lineTo(-FRONT_Z, CEIL);
        shape.closePath();
        const hole = new THREE.Path();
        hole.moveTo(-win.z1, win.y0);
        hole.lineTo(-win.z1, win.y1);
        hole.lineTo(-win.z0, win.y1);
        hole.lineTo(-win.z0, win.y0);
        hole.closePath();
        shape.holes.push(hole);
        const left = shadowed(new THREE.Mesh(new THREE.ShapeGeometry(shape), wall), true, true);
        left.rotation.y = Math.PI / 2;
        left.position.x = -HALF_W;
        this.group.add(left);
        // Infissi: proiettano la croce della finestra sul pavimento.
        const bar = (dz, dy, z, y) => {
            const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.25, dy, dz), this.mat.trim), true, false);
            m.position.set(-HALF_W + 0.05, y, z);
            this.group.add(m);
        };
        const midZ = (win.z0 + win.z1) / 2;
        bar(0.22, win.y1 - win.y0, midZ, (win.y0 + win.y1) / 2);
        bar(win.z1 - win.z0, 0.22, midZ, F + 6.2);
        bar(0.3, win.y1 - win.y0, win.z0 + 0.15, (win.y0 + win.y1) / 2);
        bar(0.3, win.y1 - win.y0, win.z1 - 0.15, (win.y0 + win.y1) / 2);
        bar(win.z1 - win.z0, 0.3, midZ, win.y1 - 0.15);
        this.window = win;

        // Battiscopa.
        const skirting = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2, 0.32, 0.08), this.mat.trim);
        skirting.position.set(0, F + 0.16, WALL_Z + 0.04);
        skirting.receiveShadow = true;
        this.group.add(skirting);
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

        const base = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: maps.color, roughness: 1, color: "#9a8a86" }));
        base.position.set(RUG.x, F + 0.012, RUG.z);
        base.receiveShadow = true;
        this.group.add(base);

        // Pelo lungo: gusci sovrapposti con soglia d'alfa crescente.
        const shells = this.low ? 7 : 14;
        const height = 0.16;
        for (let k = 1; k <= shells; k++) {
            const t = k / shells;
            const m = new THREE.MeshStandardMaterial({
                map: maps.color, alphaMap: maps.tufts, alphaTest: 0.08 + t * 0.85, roughness: 1,
                color: new THREE.Color().setScalar(0.55 + 0.45 * t ** 0.7),
            });
            const shell = new THREE.Mesh(geo, m);
            shell.position.set(RUG.x + t * t * 0.02, F + 0.012 + t * height, RUG.z + t * t * 0.012);
            shell.receiveShadow = true;
            this.group.add(shell);
        }
        this.groundShadow(RUG.x, RUG.z, w + 0.6, d + 0.6, 0, 0.35);
    }

    // --- Divano blu cobalto in stile Togo -------------------------------------
    buildSofa() {
        const velvet = new THREE.MeshPhysicalMaterial({
            color: "#2448d0", roughness: 0.78, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color("#8fa6ff"),
            normalMap: createVelvetNormal(), normalScale: new THREE.Vector2(0.25, 0.25),
        });
        const g = new THREE.Group();
        const seat = shadowed(new THREE.Mesh(puffy(7.2, 1.5, 3.4, 0.6, { bulge: 0.06, ridges: 2, ridgeAmp: 0.05 }), velvet));
        seat.position.set(0, 0.75, 0.2);
        const backrest = shadowed(new THREE.Mesh(puffy(7.2, 2.6, 1.5, 0.65, { bulge: 0.08, ridges: 4, ridgeAmp: 0.07 }), velvet));
        backrest.position.set(0, 1.6, -1.25);
        backrest.rotation.x = -0.2;
        g.add(seat, backrest);
        for (const s of [-1, 1]) {
            const arm = shadowed(new THREE.Mesh(puffy(1.3, 1.9, 3.6, 0.6, { bulge: 0.1, ridges: 3, ridgeAmp: 0.06 }), velvet));
            arm.position.set(s * 3.85, 0.95, 0);
            arm.rotation.z = s * -0.08;
            g.add(arm);
        }
        // Cuscini a scacchi.
        const checker = new THREE.MeshStandardMaterial({ map: createCheckerTexture({ cells: 6 }), roughness: 0.85 });
        const pillow = puffy(1.5, 1.4, 0.45, 0.2, { bulge: 0.18, keepUv: true });
        const p1 = shadowed(new THREE.Mesh(pillow, checker));
        p1.position.set(-2.3, 2.1, -0.4);
        p1.rotation.set(-0.25, 0.25, 0.12);
        const p2 = shadowed(new THREE.Mesh(pillow, checker));
        p2.position.set(2.5, 2.05, -0.35);
        p2.rotation.set(-0.3, -0.3, -0.2);
        g.add(p1, p2);
        g.position.set(-1.4, F, WALL_Z + 2.15);
        this.group.add(g);
        this.groundShadow(-1.4, WALL_Z + 2.15, 10, 4.6, 0, 0.9);
    }

    // --- Poltrona in pelle nera con telaio cromato ----------------------------
    buildArmchair() {
        const g = new THREE.Group();
        const L = this.mat.leather;
        const seat = shadowed(new THREE.Mesh(puffy(2.1, 0.75, 2.2, 0.18, { bulge: 0.12 }), L));
        seat.position.set(0, 1.0, 0.15);
        const back = shadowed(new THREE.Mesh(puffy(3.0, 1.6, 0.6, 0.18, { bulge: 0.12 }), L));
        back.position.set(0, 1.55, -1.1);
        g.add(seat, back);
        for (const s of [-1, 1]) {
            const arm = shadowed(new THREE.Mesh(puffy(0.55, 1.25, 2.85, 0.16, { bulge: 0.1 }), L));
            arm.position.set(s * 1.25, 1.27, -0.05);
            g.add(arm);
        }
        // Telaio: due anelli rettangolari di tubo cromato e montanti.
        const C = this.mat.chrome;
        const tube = (a, b) => {
            const len = a.distanceTo(b);
            const m = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, len, 24), C), true, false);
            m.position.addVectors(a, b).multiplyScalar(0.5);
            m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
            g.add(m);
        };
        const V = (x, y, z) => new THREE.Vector3(x, y, z);
        for (const y of [0.6, 1.9]) {
            const hz = 1.45;
            const hx = 1.55;
            tube(V(-hx, y, -hz), V(hx, y, -hz));
            tube(V(-hx, y, -hz), V(-hx, y, hz));
            tube(V(hx, y, -hz), V(hx, y, hz));
            if (y < 1) tube(V(-hx, y, hz), V(hx, y, hz));
        }
        for (const [x, z] of [[-1.55, -1.45], [1.55, -1.45], [-1.55, 1.45], [1.55, 1.45]]) {
            tube(V(x, 0.05, z), V(x, 1.9, z));
        }
        g.position.set(7.4, F, -3.6);
        g.rotation.y = -0.75;
        this.group.add(g);
        this.groundShadow(7.4, -3.6, 4.2, 4.2, 0.75, 0.75);
    }

    // --- Tavolino in vetro e acciaio, con vaso a scacchi ------------------------
    buildGlassTable() {
        const g = new THREE.Group();
        const glass = new THREE.MeshPhysicalMaterial({
            color: "#d8efe6", roughness: 0.04, metalness: 0, transparent: true, opacity: 0.3,
            clearcoat: 1, depthWrite: false, envMapIntensity: 1.6,
        });
        const top = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.07, 64), glass);
        top.position.y = 1.62;
        top.renderOrder = 2;
        g.add(top);
        const rim = shadowed(new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.045, 16, 96), this.mat.chrome), true, false);
        rim.rotation.x = Math.PI / 2;
        rim.position.y = 1.55;
        g.add(rim);
        for (let k = 0; k < 4; k++) {
            const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
            const leg = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.55, 24), this.mat.chrome), true, false);
            leg.position.set(Math.cos(a) * 1.1, 0.78, Math.sin(a) * 1.1);
            g.add(leg);
        }
        // Vaso a scacchi.
        const prof = [[0, 0], [0.32, 0], [0.42, 0.25], [0.45, 0.6], [0.32, 1.0], [0.2, 1.2], [0.24, 1.3], [0.2, 1.3]]
            .map(([x, y]) => new THREE.Vector2(x, y));
        const vaseMat = new THREE.MeshPhysicalMaterial({
            map: createCheckerTexture({ cells: 8, repeat: [3, 2] }), roughness: 0.2, clearcoat: 1,
        });
        const vase = shadowed(new THREE.Mesh(smoothLathe(prof, 72), vaseMat));
        vase.position.set(0.3, 1.66, -0.2);
        g.add(vase);
        // Due steli secchi.
        for (const [dx, h, tilt] of [[-0.05, 1.6, -0.25], [0.06, 1.9, 0.18]]) {
            const curve = new THREE.QuadraticBezierCurve3(
                new THREE.Vector3(0, 0, 0), new THREE.Vector3(tilt * 0.4, h * 0.6, 0), new THREE.Vector3(tilt * 1.4, h, 0.1),
            );
            const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.015, 8), new THREE.MeshStandardMaterial({ color: "#c79a5b", roughness: 0.8 }));
            stem.position.set(0.3 + dx, 2.9, -0.2);
            stem.castShadow = true;
            g.add(stem);
            const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 24, 16), new THREE.MeshStandardMaterial({ color: "#e8c98f", roughness: 0.9 }));
            head.scale.set(0.8, 1.4, 0.8);
            head.position.set(0.3 + dx + tilt * 1.4, 2.9 + h, -0.1);
            g.add(head);
        }
        g.position.set(4.6, F, -4.9);
        this.group.add(g);
        this.groundShadow(4.6, -4.9, 3.0, 3.0, 0, 0.5);
    }

    // --- Lampada a fungo ------------------------------------------------------
    mushroomLamp(color, scale, x, y, z, light = false) {
        const g = new THREE.Group();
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
        const s = shadowed(new THREE.Mesh(smoothLathe(stem, 72), mat));
        const c = shadowed(new THREE.Mesh(smoothLathe(cap, 72), capMat));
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
        const g = new THREE.Group();
        const R = this.mat.red;
        const top = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.12, 72), R));
        top.position.y = 2.05;
        const base = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.8, 0.1, 72), R));
        base.position.y = 0.05;
        g.add(top, base);
        const turns = 6;
        const pts = [];
        for (let i = 0; i <= 160; i++) {
            const t = i / 160;
            const a = t * turns * Math.PI * 2;
            const r = 0.5 - Math.sin(t * Math.PI) * 0.12;
            pts.push(new THREE.Vector3(Math.cos(a) * r, 0.1 + t * 1.9, Math.sin(a) * r));
        }
        const coil = shadowed(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 400, 0.055, 12), R));
        g.add(coil);
        g.position.set(-6.6, F, -5.4);
        this.group.add(g);
        this.groundShadow(-6.6, -5.4, 2.2, 2.2, 0, 0.6);
        this.mushroomLamp("#ffc21f", 1.05, -6.6, F + 2.11, -5.4, true);
        // Lampada rosa a terra, sul lato.
        this.mushroomLamp("#ff8db7", 1.45, -6.4, F, -1.4, false);
        this.groundShadow(-6.4, -1.4, 1.8, 1.8, 0, 0.6);
    }

    // --- Scaffale metallico con dischi e giradischi -----------------------------
    buildShelf() {
        const g = new THREE.Group();
        const W = 5.2;
        const D = 1.4;
        const S = this.mat.steel;
        for (const [x, z] of [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]]) {
            const post = shadowed(new THREE.Mesh(rbox(0.09, 3.9, 0.09, 0.03), S));
            post.position.set(x, 1.95, z);
            g.add(post);
        }
        for (const y of [0.35, 2.0, 3.85]) {
            const shelf = shadowed(new THREE.Mesh(rbox(W + 0.12, 0.07, D + 0.1, 0.03), S));
            shelf.position.y = y;
            g.add(shelf);
        }
        // Dischi in piedi sul ripiano basso.
        const sleeves = ["#ff7a1a", "#2448d0", "#f3ead8", "#d6227a", "#ffc21f", "#1a181c", "#5fa36a", "#ff8db7", "#e8432e"];
        const rand = this.rand;
        let x = -W / 2 + 0.25;
        while (x < W / 2 - 0.4) {
            const t = 0.04 + rand() * 0.04;
            const m = new THREE.Mesh(
                rbox(t, 1.24, 1.24, 0.015, 2),
                new THREE.MeshStandardMaterial({ color: sleeves[Math.floor(rand() * sleeves.length)], roughness: 0.7 }),
            );
            m.position.set(x, 0.39 + 0.62, 0);
            m.rotation.z = (rand() - 0.5) * 0.06;
            m.castShadow = true;
            g.add(m);
            x += t + 0.015;
            if (rand() < 0.08) x += 0.25;
        }
        // Ripiano centrale: pila di dischi e una copertina esposta.
        for (let k = 0; k < 6; k++) {
            const m = new THREE.Mesh(
                rbox(1.24, 0.05, 1.24, 0.02, 2),
                new THREE.MeshStandardMaterial({ color: sleeves[(k * 4) % sleeves.length], roughness: 0.7 }),
            );
            m.position.set(-1.4, 2.06 + k * 0.05, 0);
            m.rotation.y = (rand() - 0.5) * 0.2;
            m.castShadow = true;
            g.add(m);
        }
        const cover = new THREE.Mesh(rbox(1.24, 1.24, 0.04, 0.02, 2), new THREE.MeshStandardMaterial({ map: createPosterTexture(0), roughness: 0.7 }));
        cover.position.set(1.1, 2.66, -0.35);
        cover.rotation.x = -0.12;
        cover.castShadow = true;
        g.add(cover);
        // Giradischi.
        const plinth = shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.3, 1.4, 6, 0.08), new THREE.MeshStandardMaterial({ color: "#f3efe8", roughness: 0.4 })));
        plinth.position.set(-0.9, 4.04, 0);
        const platter = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.06, 72), this.mat.steel));
        platter.position.set(-1.05, 4.22, 0);
        const record = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.02, 72), [
            new THREE.MeshStandardMaterial({ color: "#0c0c0e", roughness: 0.3 }),
            new THREE.MeshStandardMaterial({ map: createRecordLabel("#ff7a1a"), roughness: 0.35 }),
            new THREE.MeshStandardMaterial({ color: "#0c0c0e" }),
        ]);
        record.position.set(-1.05, 4.26, 0);
        this.record = record;
        // Braccio del giradischi con perno: si sposta sul disco quando suona.
        const armPivot = new THREE.Group();
        armPivot.position.set(-0.2, 4.34, -0.45);
        const arm = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 16), this.mat.chrome));
        arm.rotation.set(Math.PI / 2, 0, 0);
        arm.position.set(0, 0, 0.45);
        const head = shadowed(new THREE.Mesh(rbox(0.08, 0.05, 0.14, 0.02), this.mat.frame));
        head.position.set(0, -0.02, 0.9);
        armPivot.add(arm, head);
        armPivot.rotation.y = 0.35;
        this.tonearm = armPivot;
        const turntable = new THREE.Group();
        turntable.add(plinth, platter, record, armPivot);
        g.add(turntable);
        this.clickable(turntable, "record");
        // Vaso di pothos con rami ricadenti.
        const pot = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.3, 0.6, 56), new THREE.MeshStandardMaterial({ color: "#f3efe8", roughness: 0.55 })));
        pot.position.set(1.6, 4.18, 0.05);
        g.add(pot);
        g.position.set(6.4, F, WALL_Z + 0.85);
        this.group.add(g);
        this.groundShadow(6.4, WALL_Z + 0.85, 6.2, 2.2, 0, 0.7);
        this.mushroomLamp("#ff7a1a", 0.95, 6.4 + 0.9, F + 3.89, WALL_Z + 0.85, true);
        this.buildPothos(new THREE.Vector3(6.4 + 1.6, F + 4.45, WALL_Z + 0.9));
    }

    buildPothos(origin) {
        const tex = createPothosTexture();
        const leafGeo = new THREE.PlaneGeometry(1, 1, 2, 3);
        leafGeo.translate(0, 0.5, 0);
        {
            const p = leafGeo.attributes.position;
            for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(p.getX(i)) * 0.25 - p.getY(i) * p.getY(i) * 0.1);
            leafGeo.computeVertexNormals();
        }
        const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5 });
        const vines = [
            [[0, 0, 0], [0.5, -0.2, 0.5], [0.7, -1.4, 0.75], [0.8, -2.8, 0.8], [0.6, -3.6, 0.75]],
            [[0, 0, 0], [-0.4, -0.1, 0.5], [-0.7, -0.9, 0.8], [-0.9, -1.9, 0.85]],
            [[0, 0, 0], [0.2, 0.1, 0.4], [1.0, -0.6, 0.7], [1.3, -1.6, 0.75], [1.2, -2.4, 0.7]],
        ].map((pts) => new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z).add(origin))));
        const stemMat = new THREE.MeshStandardMaterial({ color: "#4f7a33", roughness: 0.7 });
        const perVine = 13;
        const inst = new THREE.InstancedMesh(leafGeo, mat, vines.length * perVine + 8);
        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        const e = new THREE.Euler();
        const s = new THREE.Vector3();
        const P = new THREE.Vector3();
        let n = 0;
        const rand = this.rand;
        vines.forEach((curve, vi) => {
            const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.025, 8), stemMat);
            stem.castShadow = true;
            this.group.add(stem);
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
            P.copy(origin).add(new THREE.Vector3((rand() - 0.5) * 0.4, 0.05, (rand() - 0.5) * 0.4));
            s.setScalar(0.45 + rand() * 0.1);
            e.set(-0.3 - rand() * 0.6, (k / 8) * Math.PI * 2, 0);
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
        const g = new THREE.Group();
        const base = shadowed(new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.5, 0.75, 6, 0.12), new THREE.MeshPhysicalMaterial({ color: "#f4f1ec", roughness: 0.22, clearcoat: 1 })));
        base.position.set(0, 0.25, 0);
        g.add(base);
        const pts = [[0, 0.5, 0], [0.05, 3, 0.05], [0.4, 6.2, 0.4], [1.7, 8.2, 1.2], [3.4, 8.3, 2.1], [4.5, 7.4, 2.6], [4.8, 6.9, 2.7]];
        const curve = new THREE.CatmullRomCurve3(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
        const arc = shadowed(new THREE.Mesh(new THREE.TubeGeometry(curve, 160, 0.06, 16), this.mat.chrome));
        g.add(arc);
        const shade = shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.85, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2.1), this.mat.chrome));
        shade.material = this.mat.chrome.clone();
        shade.material.side = THREE.DoubleSide;
        shade.position.set(4.8, 6.75, 2.7);
        g.add(shade);
        const bulbMat = new THREE.MeshStandardMaterial({ color: "#000000", emissive: "#ffd9a8" });
        bulbMat.userData.emOff = 0.3;
        bulbMat.userData.emOn = 3;
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 32, 20), bulbMat);
        bulb.position.set(4.8, 6.72, 2.7);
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
        const lantern = new THREE.Mesh(new THREE.LatheGeometry(pts, 72), paper);
        lantern.position.set(2.6, F + 7.2, -3.6);
        lantern.castShadow = true;
        this.group.add(lantern);
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, CEIL - (F + 8.2), 10), this.mat.frame);
        cord.position.set(2.6, (CEIL + F + 8.2) / 2, -3.6);
        this.group.add(cord);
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

    // --- Specchio ondulato blu --------------------------------------------------
    buildMirror() {
        const outline = (scale) => {
            const s = new THREE.Shape();
            const N = 160;
            for (let i = 0; i <= N; i++) {
                const a = (i / N) * Math.PI * 2;
                const r = scale * (1 + 0.055 * Math.sin(a * 7));
                const x = Math.cos(a) * 1.25 * r;
                const y = Math.sin(a) * 1.75 * r;
                if (i === 0) s.moveTo(x, y);
                else s.lineTo(x, y);
            }
            return s;
        };
        const frameShape = outline(1);
        frameShape.holes.push(outline(0.8));
        const frame = new THREE.Mesh(
            new THREE.ExtrudeGeometry(frameShape, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 8, curveSegments: 4 }),
            new THREE.MeshPhysicalMaterial({ color: "#3d6ff0", roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 }),
        );
        const glass = new THREE.Mesh(new THREE.ShapeGeometry(outline(0.82)), new THREE.MeshStandardMaterial({ color: "#dfe6ee", metalness: 1, roughness: 0.03 }));
        glass.position.z = 0.04;
        const g = new THREE.Group();
        g.add(frame, glass);
        frame.castShadow = true;
        g.position.set(6.4, F + 6.6, WALL_Z + 0.02);
        this.group.add(g);
    }

    // --- Poster -----------------------------------------------------------------
    buildPosters() {
        [[-3.9, 0], [-0.4, 1]].forEach(([x, kind]) => {
            const w = 2.4;
            const h = 3.2;
            const frame = shadowed(new THREE.Mesh(rbox(w + 0.16, h + 0.16, 0.08, 0.035), this.mat.frame), true, true);
            frame.position.set(x, F + 6.0, WALL_Z + 0.05);
            const art = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: createPosterTexture(kind), roughness: 0.55 }));
            art.position.set(x, F + 6.0, WALL_Z + 0.1);
            art.receiveShadow = true;
            this.group.add(frame, art);
        });
    }

    // --- Monstera in vaso ---------------------------------------------------------
    buildMonstera() {
        const g = new THREE.Group();
        const potProfile = [[0, 0], [0.75, 0], [0.9, 0.2], [0.95, 1.5], [0.88, 1.55], [0.8, 1.45], [0, 1.45]];
        const pot = shadowed(new THREE.Mesh(
            smoothLathe(potProfile, 72),
            new THREE.MeshStandardMaterial({ color: "#c8653c", roughness: 0.85 }),
        ));
        g.add(pot);
        const leafGeo = new THREE.PlaneGeometry(1, 1, 6, 8);
        leafGeo.translate(0, 0.5, 0);
        {
            const p = leafGeo.attributes.position;
            for (let i = 0; i < p.count; i++) {
                const x = p.getX(i);
                const y = p.getY(i);
                p.setZ(i, Math.abs(x) * 0.35 - y * y * 0.35);
            }
            leafGeo.computeVertexNormals();
        }
        const leafMat = new THREE.MeshStandardMaterial({ map: createMonsteraTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.45 });
        const stemMat = new THREE.MeshStandardMaterial({ color: "#3f6b2e", roughness: 0.7 });
        const rand = this.rand;
        const N = 9;
        for (let k = 0; k < N; k++) {
            const a = (k / N) * Math.PI * 2 + rand() * 0.4;
            const lean = 0.5 + rand() * 0.9;
            const h = 2.6 + rand() * 2.2;
            const end = new THREE.Vector3(Math.cos(a) * lean * 1.6, h, Math.sin(a) * lean * 1.6);
            const curve = new THREE.QuadraticBezierCurve3(
                new THREE.Vector3(0, 1.3, 0), new THREE.Vector3(end.x * 0.3, h * 0.75, end.z * 0.3), end,
            );
            const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.035, 10), stemMat);
            stem.castShadow = true;
            g.add(stem);
            const leaf = shadowed(new THREE.Mesh(leafGeo, leafMat));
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

    // --- Pupazzetti in vinile (personaggi originali) sul tavolino di vetro --------------
    buildFigurines() {
        const gloss = (color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2 });
        const ink = new THREE.MeshBasicMaterial({ color: "#1a181c" });
        const ball = (r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => {
            const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 24), mat);
            m.position.set(x, y, z);
            m.scale.set(sx, sy, sz);
            m.castShadow = true;
            return m;
        };
        const eyes = (g, y, z, gap, r = 0.022) => {
            for (const s of [-1, 1]) g.add(ball(r, ink, s * gap, y, z));
        };
        const makers = {
            // Gnocco: fagiolo color panna con il berretto blu e il pompon.
            gnocco: () => {
                const g = new THREE.Group();
                g.add(ball(0.17, gloss("#f6ead8"), 0, 0.2, 0, 1, 1.15, 0.95));
                const hat = new THREE.Mesh(new THREE.SphereGeometry(0.155, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), gloss("#2448d0"));
                hat.position.y = 0.3;
                hat.scale.set(1.02, 0.75, 1.02);
                const brim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 12, 40), gloss("#ffc21f"));
                brim.rotation.x = Math.PI / 2;
                brim.position.y = 0.3;
                g.add(hat, brim, ball(0.04, gloss("#ff7a1a"), 0, 0.43, 0));
                eyes(g, 0.24, 0.155, 0.055);
                g.add(ball(0.03, gloss("#ff8db7"), 0.1, 0.18, 0.13, 1, 0.6, 0.4), ball(0.03, gloss("#ff8db7"), -0.1, 0.18, 0.13, 1, 0.6, 0.4));
                return g;
            },
            // Rocco: uccellino giallo a pera, becco arancio e ciuffo.
            rocco: () => {
                const g = new THREE.Group();
                g.add(ball(0.15, gloss("#ffc21f"), 0, 0.16, 0, 1, 1.1, 1));
                g.add(ball(0.11, gloss("#ffc21f"), 0, 0.34, 0.01));
                const beak = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.09, 20), gloss("#ff7a1a"));
                beak.rotation.x = Math.PI / 2;
                beak.position.set(0, 0.33, 0.13);
                g.add(beak);
                for (const s of [-1, 0, 1]) g.add(ball(0.022, gloss("#e8432e"), s * 0.03, 0.46, -0.01, 1, 1.8, 1));
                for (const s of [-1, 1]) g.add(ball(0.06, gloss("#f0a81a"), s * 0.15, 0.16, 0, 0.5, 1, 1));
                eyes(g, 0.37, 0.095, 0.045, 0.018);
                return g;
            },
            // Lino: omino-fungo con il cappello rosso a pois.
            lino: () => {
                const g = new THREE.Group();
                const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.14, 8, 24), gloss("#f7f1e6"));
                body.position.y = 0.16;
                body.castShadow = true;
                const cap = new THREE.Mesh(new THREE.SphereGeometry(0.17, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), gloss("#d5241c"));
                cap.position.y = 0.3;
                cap.scale.set(1, 0.7, 1);
                cap.castShadow = true;
                g.add(body, cap);
                [[0, 0.41, 0.03], [0.1, 0.36, 0.08], [-0.1, 0.36, 0.07], [0.05, 0.37, -0.1], [-0.08, 0.37, -0.08]].forEach(([x, y, z]) =>
                    g.add(ball(0.025, gloss("#ffffff"), x, y, z, 1, 0.5, 1)));
                eyes(g, 0.2, 0.085, 0.035, 0.016);
                return g;
            },
        };
        // Sul piano del tavolino di vetro (centro 4.6, -4.9), accanto al vaso.
        const spots = [["gnocco", -0.75, 0.35, 0.5], ["rocco", -0.25, 0.75, -0.2], ["lino", 0.45, 0.65, -0.6]];
        this.figures = spots.map(([name, dx, dz, rot], i) => {
            const g = makers[name]();
            g.position.set(4.6 + dx, F + 1.655, -4.9 + dz);
            g.rotation.y = rot;
            this.group.add(g);
            this.clickable(g, "figure");
            g.traverse((o) => {
                o.userData.figure = i;
            });
            return { g, name: name[0].toUpperCase() + name.slice(1), wobble: 0, rot };
        });
    }

    /** Un pupazzetto toccato: dondola e saltella. Restituisce il suo nome. */
    pokeFigure(i) {
        const f = this.figures[i];
        if (!f) return "";
        f.wobble = 1;
        return f.name;
    }

    // --- Orologio da parete anni '70: segna l'ora del gioco ---------------------------
    buildClock() {
        const g = new THREE.Group();
        const R = 0.95;
        const rim = shadowed(new THREE.Mesh(
            new THREE.CylinderGeometry(R, R, 0.2, 96),
            new THREE.MeshPhysicalMaterial({ color: "#ff7a1a", roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 }),
        ), true, false);
        rim.rotation.x = Math.PI / 2;
        const face = new THREE.Mesh(new THREE.CircleGeometry(R * 0.84, 96), new THREE.MeshStandardMaterial({ color: "#f7f1e6", roughness: 0.6 }));
        face.position.z = 0.102;
        face.receiveShadow = true;
        g.add(rim, face);
        // Tacche delle ore: le quattro principali più grandi e blu.
        const dark = new THREE.MeshStandardMaterial({ color: "#1a181c", roughness: 0.5 });
        const blue = new THREE.MeshStandardMaterial({ color: "#2448d0", roughness: 0.4 });
        for (let i = 0; i < 12; i++) {
            const major = i % 3 === 0;
            const tick = new THREE.Mesh(rbox(major ? 0.08 : 0.04, major ? 0.2 : 0.11, 0.02, 0.012, 2), major ? blue : dark);
            const a = (i / 12) * Math.PI * 2;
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
        const date = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.21), new THREE.MeshBasicMaterial({ map: dateTex }));
        date.position.set(0, -0.36, 0.106);
        g.add(date);
        // Lancette (perno al centro) e bottone rosso.
        const hand = (w, len, z) => {
            const geo = rbox(w, len, 0.025, 0.012, 2);
            geo.translate(0, len / 2 - 0.06, 0);
            const m = shadowed(new THREE.Mesh(geo, dark), true, false);
            m.position.z = z;
            g.add(m);
            return m;
        };
        const hour = hand(0.075, 0.48, 0.125);
        const minute = hand(0.05, 0.7, 0.145);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 32), this.mat.red);
        cap.rotation.x = Math.PI / 2;
        cap.position.z = 0.165;
        g.add(cap);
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
        k.hour.rotation.z = -((hour % 12) / 12) * Math.PI * 2;
        k.minute.rotation.z = -(hour % 1) * Math.PI * 2;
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
        const pouf = shadowed(new THREE.Mesh(new THREE.LatheGeometry(pts, 72), mat));
        // Sul bordo del tappeto, in vista: Axl ci salta sopra.
        const px = -3.3;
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
        return { minX: -w, maxX: w, minY: F, maxY: F + 4, minZ: -2.4, maxZ: 2.2 };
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
        // Pupazzetti toccati: dondolano e saltellano, poi si fermano.
        for (const f of this.figures) {
            if (f.wobble <= 0.001) continue;
            f.wobble *= Math.exp(-dt * 2.5);
            f.g.rotation.z = Math.sin(time * 18) * 0.25 * f.wobble;
            f.g.rotation.y = f.rot + Math.sin(time * 9) * 0.3 * f.wobble;
            f.g.position.y = F + 1.655 + Math.abs(Math.sin(time * 12)) * 0.08 * f.wobble;
        }
        // Il pouf si schiaccia quando Axl ci salta sopra.
        const p = this.pouf;
        p.squash *= Math.exp(-dt * 6);
        p.mesh.scale.set(1 + p.squash * 0.08, 1 - p.squash * 0.15, 1 + p.squash * 0.08);
        this.lantern.rotation.y += dt * 0.05 * motion;
        for (const s of this.swayers) s.obj.rotation.x = s.base + Math.sin(time * 0.6 + s.phase) * 0.015 * motion;
    }
}
