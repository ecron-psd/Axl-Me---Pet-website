import * as THREE from "three";
import { Axolotl, taperedTube } from "./axolotl.js";
import { Room, FLOOR_Y } from "./room.js";
import { shared } from "./shaders.js";
import { Game } from "./game.js";
import { Sound } from "./audio.js";
import { clamp, smoothstep } from "./noise.js";
import { vToPhi } from "./textures.js";

const params = new URLSearchParams(location.search);
const coarse = matchMedia("(pointer: coarse)").matches;
const quality = params.get("q") || (coarse || Math.min(innerWidth, innerHeight) < 600 ? "low" : "high");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const motion = () => (reducedMotion.matches ? 0.35 : 1);

// --- Renderer -------------------------------------------------------------
const canvas = document.getElementById("scene");
let renderer;
try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (err) {
    document.getElementById("fallback").hidden = false;
    throw err;
}
const maxDpr = quality === "low" ? 1.5 : 2;
let dpr = Math.min(devicePixelRatio, maxDpr);
renderer.setPixelRatio(dpr);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
const CAM_DIST = 9;
const cameraBase = new THREE.Vector3(0, -0.1, CAM_DIST);
const cameraLook = new THREE.Vector3(0, -0.85, 0);

const env = new Room({ renderer, scene, quality });
const sound = new Sound();
const game = new Game(sound);
const axo = new Axolotl({ morph: game.state.morph, quality });
scene.add(axo.root);
axo.root.position.set(0.3, FLOOR_Y, 0.4);
axo.sit = 1;
axo.resting = 1;
axo.yaw = -Math.PI / 2 + 0.5;
game.on("morph", (key) => axo.setMorph(key));

// Ombra morbida di contatto sotto Mochi (il sole lo illumina solo in parte).
const axoShadow = env.contactShadow(1, 1, 0.9);
scene.add(axoShadow);

let bounds = env.bounds(4);

// --- Ora del giorno -----------------------------------------------------------
// Segue l'orologio reale. Per provare: ?hour=21.5 fissa l'ora, ?daylen=120 fa durare
// un giorno intero 120 secondi (partendo da ?hour, o dalle 8).
const fixedHour = params.has("hour") ? parseFloat(params.get("hour")) : null;
const dayLength = params.has("daylen") ? parseFloat(params.get("daylen")) : null;
function currentHour() {
    if (dayLength) return ((fixedHour ?? 8) + (simTime / dayLength) * 24) % 24;
    if (fixedHour !== null) return fixedHour;
    const d = new Date();
    return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}
const isSleepTime = (h) => h >= 22 || h < 7;

// --- Utilità schermo/mondo ------------------------------------------------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();

function toScreen(world) {
    tmp.copy(world).project(camera);
    return { x: (tmp.x * 0.5 + 0.5) * innerWidth, y: (-tmp.y * 0.5 + 0.5) * innerHeight };
}

function setNdc(e) {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
}

function rayToPlaneZ(z, out) {
    const r = raycaster.ray;
    const t = (z - r.origin.z) / r.direction.z;
    return out.copy(r.origin).addScaledVector(r.direction, t);
}

/** Punto del pavimento sotto il puntatore (null se il raggio non scende). */
function rayToFloor(out) {
    const r = raycaster.ray;
    if (r.direction.y > -0.02) return null;
    const t = (FLOOR_Y - r.origin.y) / r.direction.y;
    return out.copy(r.origin).addScaledVector(r.direction, t);
}

function clampToBounds(p) {
    p.x = clamp(p.x, bounds.minX, bounds.maxX);
    p.z = clamp(p.z, bounds.minZ, bounds.maxZ);
    return p;
}

// --- Cibo: vermi rossi -----------------------------------------------------
const wormCurve = new THREE.CatmullRomCurve3(
    Array.from({ length: 7 }, (_, i) => new THREE.Vector3((i / 6 - 0.5) * 0.24, Math.sin(i * 1.3) * 0.018, Math.cos(i * 1.1) * 0.014)),
);
const wormGeo = taperedTube(wormCurve, 28, 8, (t) => 0.022 * Math.sin(Math.PI * (0.06 + t * 0.88)) ** 0.5);
const wormMat = new THREE.MeshPhysicalMaterial({
    color: "#c41e30", roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2,
    sheen: 1, sheenColor: new THREE.Color("#ff6a6a"), emissive: "#3a0005",
});

const foods = [];

function spawnFood(pos) {
    const mesh = new THREE.Mesh(wormGeo, wormMat);
    mesh.castShadow = true;
    mesh.position.copy(pos);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    scene.add(mesh);
    const f = { mesh, age: 0, resting: false, gone: false, fade: 1, vy: 0, bounced: false, seed: Math.random() * 10 };
    foods.push(f);
    if (foods.length > 6) removeFood(foods[0]);
    return f;
}

function removeFood(f) {
    f.gone = true;
    scene.remove(f.mesh);
    foods.splice(foods.indexOf(f), 1);
}

function updateFoods(dt, time) {
    for (const f of [...foods]) {
        f.age += dt;
        const m = f.mesh;
        const p = m.position;
        if (!f.resting) {
            // Cade dalla mano e rimbalza una volta sul tappeto.
            f.vy -= 9.8 * dt;
            p.y += f.vy * dt;
            const floor = env.floorAt(p.x, p.z) + 0.04;
            if (p.y <= floor) {
                p.y = floor;
                if (!f.bounced && f.vy < -2) {
                    f.vy *= -0.25;
                    f.bounced = true;
                    sound.plop();
                } else {
                    f.resting = true;
                    f.restAge = f.age;
                    m.rotation.x = 0;
                }
            }
        } else if (f.age - f.restAge > 14) {
            f.fade -= dt;
            m.scale.setScalar(Math.max(0.01, f.fade));
            if (f.fade <= 0) removeFood(f);
        }
        // Il verme si contorce.
        m.rotation.y += Math.sin(time * 6 + f.seed) * dt * (f.resting ? 0.6 : 2.5);
        m.rotation.z = Math.sin(time * 7 + f.seed) * (f.resting ? 0.25 : 0.6);
    }
}

// --- Bolle di sapone dorate da scoppiare ------------------------------------
// (nel salvataggio restano "perle", per compatibilità)
const pearlGeo = new THREE.SphereGeometry(0.2, 32, 20);
const pearlMat = new THREE.MeshPhysicalMaterial({
    color: "#fff2c8", roughness: 0.02, metalness: 0, iridescence: 1, iridescenceIOR: 1.33,
    iridescenceThicknessRange: [200, 700], clearcoat: 1, transparent: true, opacity: 0.4,
    depthWrite: false, envMapIntensity: 2.4, emissive: "#ffc04a", emissiveIntensity: 0.12,
});
const glintMat = new THREE.SpriteMaterial({
    map: env.glowTex, color: "#fff1c4", transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending,
});
const pearls = [];
let pearlTimer = 8;

function spawnPearl() {
    const g = new THREE.Group();
    const bubble = new THREE.Mesh(pearlGeo, pearlMat);
    const glint = new THREE.Sprite(glintMat);
    glint.scale.setScalar(0.16);
    glint.position.set(-0.07, 0.08, 0.12);
    g.add(bubble, glint);
    const x = THREE.MathUtils.lerp(bounds.minX, bounds.maxX, Math.random());
    g.position.set(x, FLOOR_Y + 0.5, THREE.MathUtils.lerp(-1.5, 2.2, Math.random()));
    g.scale.setScalar(0.01);
    scene.add(g);
    pearls.push({ g, seed: Math.random() * 10, popping: 0, age: 0 });
}

function updatePearls(dt, time) {
    pearlTimer -= dt;
    // Di notte, mentre dorme, niente bolle.
    if (pearlTimer <= 0 && pearls.length < 2 && !game.asleep) {
        spawnPearl();
        pearlTimer = 12 + Math.random() * 12;
    }
    for (const p of [...pearls]) {
        p.age += dt;
        if (p.popping > 0) {
            p.popping += dt * 5;
            p.g.scale.setScalar(1 + p.popping * 0.6);
            p.g.visible = p.popping < 0.6;
            if (p.popping > 1) {
                scene.remove(p.g);
                pearls.splice(pearls.indexOf(p), 1);
            }
            continue;
        }
        // Sale piano, ondeggiando e "respirando" come una vera bolla.
        const wob = 1 + Math.sin(time * 6 + p.seed) * 0.03;
        p.g.scale.set(wob, 2 - wob, wob).multiplyScalar(Math.min(1, p.age * 2));
        p.g.position.y += 0.26 * dt * motion();
        p.g.position.x += Math.sin(time * 0.9 + p.seed) * 0.22 * dt;
        p.g.position.z += Math.cos(time * 0.7 + p.seed) * 0.1 * dt;
        if (p.g.position.y > FLOOR_Y + 6.5) {
            scene.remove(p.g);
            pearls.splice(pearls.indexOf(p), 1);
        }
    }
}

// --- Comportamento di Mochi ----------------------------------------------------
// Fuori dall'acqua sta seduto sulla coda arrotolata; per spostarsi si abbassa e cammina.
// Di notte dorme acciambellato; quando è triste, affamato o annoiato si sdraia.
const brain = {
    wander: new THREE.Vector3(0.3, FLOOR_Y, 0.4),
    wanderTimer: 6,
    mode: "sit", // sit | walk | lie | sleep
    poseSide: 1,
    refused: 0,
    wakeUntil: -1, // svegliato di notte: resta sveglio fino a quest'ora (tempo simulato)
    zTimer: 0,
    yawn: 0,
    fart: 0,
};
// Quanto apre la bocca per ogni umore.
const MOUTH = { joy: 0.75, ecstatic: 0.5, playful: 0.6, morning: 0.8, happy: 0.22, hungry: 0.3, annoyed: 0.15, grumpy: 0.12, embarrassed: 0.4 };
const pointerWorld = new THREE.Vector3(0, 0, 3);
let pointerActive = false;
let lastInteraction = -10;
const clock = new THREE.Clock();

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = THREE.MathUtils.damp;

function sitDown() {
    brain.mode = "sit";
    brain.poseSide = Math.random() < 0.5 ? -1 : 1;
    brain.wanderTimer = 6 + Math.random() * 6;
}

function pickWander() {
    const mood = game.mood.key;
    const r = Math.random();
    const low = mood === "sad" || mood === "hungry" || mood === "bored";
    const lieBias = low ? 0.5 : mood === "sleepy" ? 0.35 : 0.08;
    const walkBias = mood === "playful" || mood === "joy" || mood === "ecstatic" ? 0.6 : low ? 0.15 : 0.4;
    if (r < lieBias) {
        brain.mode = "lie";
        brain.wanderTimer = 7 + Math.random() * 6;
    } else if (r < lieBias + walkBias) {
        brain.mode = "walk";
        brain.wander.set(
            THREE.MathUtils.lerp(bounds.minX, bounds.maxX, Math.random()),
            FLOOR_Y,
            THREE.MathUtils.lerp(bounds.minZ, bounds.maxZ * 0.7, Math.random()),
        );
        brain.wanderTimer = 14;
    } else {
        sitDown();
    }
}

/** Reazioni visibili ai cambi d'umore (stile tamagotchi). */
game.on("mood", (key) => {
    if (brain.mode === "sleep") return;
    if (key === "joy" || key === "morning") {
        axo.wiggle = 1;
        axo.flush = 1;
    } else if (key === "playful") {
        axo.wiggle = Math.max(axo.wiggle, 0.7);
        if (brain.mode !== "walk" && Math.random() < 0.6) {
            brain.wanderTimer = 0;
        }
    } else if (key === "annoyed" || key === "grumpy") {
        axo.shake = 1;
        sound.nope();
    } else if (key === "bored" || key === "sad" || key === "hungry") {
        if (brain.mode === "sit") brain.wanderTimer = Math.min(brain.wanderTimer, 1);
    }
});

function chooseFood() {
    if (game.isFull) return null;
    const mouth = axo.mouthWorld(tmp2);
    let best = null;
    let bestD = Infinity;
    for (const f of foods) {
        if (f.gone) continue;
        const d = f.mesh.position.distanceTo(mouth);
        if (d < bestD) {
            bestD = d;
            best = f;
        }
    }
    return best;
}

function eat(f) {
    const screen = toScreen(f.mesh.position);
    removeFood(f);
    axo.lunge = 0.001;
    axo.flush = 1;
    sound.gulp();
    game.ate(screen);
}

function fallAsleep() {
    brain.mode = "sleep";
    brain.zTimer = 1;
    game.fellAsleep();
}

/** Qualcuno lo disturba mentre dorme: si sveglia brontolando e resta sveglio un po'. */
function wakeIfAsleep() {
    if (brain.mode !== "sleep") return false;
    game.wokeUp(true);
    brain.wakeUntil = simTime + 40;
    sitDown();
    return true;
}

function updateSleep(dt, hour, food) {
    const night = isSleepTime(hour);
    game.night = night && brain.mode !== "sleep";
    if (brain.mode === "sleep") {
        if (!night) {
            game.wokeUp(false);
            sitDown();
        } else {
            brain.zTimer -= dt;
            if (brain.zTimer <= 0) {
                brain.zTimer = 2.4;
                const head = toScreen(axo.headWorld(tmp2));
                game.floatText({ x: head.x + 18, y: head.y - 24 }, "z", "zzz");
            }
        }
    } else if (night && !food && simTime > brain.wakeUntil && brain.mode !== "walk") {
        fallAsleep();
    }
}

function updateBrain(dt, time, hour) {
    const pos = axo.root.position;
    const mouth = axo.mouthWorld(new THREE.Vector3());
    const food = chooseFood();
    const mood = game.mood.key;
    updateSleep(dt, hour, food);
    if (food && brain.mode === "sleep") wakeIfAsleep();

    let target = null;
    let maxSpeed = mood === "sad" || mood === "sleepy" ? 0.45 : mood === "playful" ? 0.95 : 0.7;
    let turnMax = 1.6;

    if (food) {
        target = food.mesh.position;
        maxSpeed = mood === "hungry" ? 1.6 : 1.2;
        turnMax = 2.4;
        brain.mode = "walk";
        brain.wanderTimer = 1.5; // appena finito, si rimette seduto
        if (mouth.distanceTo(target) < 0.34) eat(food);
    } else if (brain.mode !== "sleep") {
        brain.wanderTimer -= dt;
        if (brain.wanderTimer <= 0) {
            if (brain.mode === "walk") sitDown();
            else pickWander();
        }
        if (brain.mode === "walk") target = brain.wander;
    }

    // Seduto sulla spirale quando sta fermo (o acciambellato se dorme), giù sulle zampe per muoversi.
    const sleeping = brain.mode === "sleep";
    const wantsDown = !!target || brain.mode === "lie";
    axo.sit = damp(axo.sit, wantsDown ? 0 : 1, wantsDown ? 5 : 2, dt);
    axo.flat = damp(axo.flat, sleeping ? 1 : 0, 1.5, dt);
    axo.eyeOpen = damp(axo.eyeOpen, sleeping ? 0 : mood === "sleepy" ? 0.55 : 1, sleeping ? 1.2 : 4, dt);
    const canWalk = axo.sit < 0.35;

    let desiredYaw = axo.yaw;
    let desiredSpeed = 0;
    if (target) {
        const dx = target.x - mouth.x;
        const dz = target.z - mouth.z;
        const dist = Math.hypot(dx, dz);
        desiredYaw = Math.atan2(-dz, dx);
        const diff = Math.abs(wrapAngle(desiredYaw - axo.yaw));
        desiredSpeed = canWalk ? maxSpeed * clamp(dist / 0.9, 0.15, 1) * Math.max(0.15, Math.cos(diff)) : 0;
        if (!food && dist < 0.35) sitDown();
    } else if (brain.mode === "sit") {
        // Seduto: si gira di tre quarti verso chi guarda.
        desiredYaw = -Math.PI / 2 + brain.poseSide * 0.5;
        axo.curl = damp(axo.curl, -brain.poseSide, 1.5, dt);
    }

    const diff = wrapAngle(desiredYaw - axo.yaw);
    const yawRate = clamp(diff * 2.2, -turnMax, turnMax) * (target ? 1 : 0.45);
    axo.yawRate = damp(axo.yawRate, yawRate, 6, dt);
    axo.yaw = wrapAngle(axo.yaw + axo.yawRate * dt);
    axo.pitch = 0;
    axo.roll = 0;
    axo.resting = 1;
    axo.speed = damp(axo.speed, desiredSpeed, 3, dt);

    const fwd = axo.forwardWorld(tmp);
    pos.x += fwd.x * axo.speed * dt;
    pos.z += fwd.z * axo.speed * dt;
    clampToBounds(pos);
    // Appoggiato a terra: il punto più basso del corpo tocca il pavimento (o il pelo del tappeto).
    pos.y = damp(pos.y, env.floorAt(pos.x, pos.z) + axo.groundOffset - 0.03, 12, dt);

    // La testa segue il cibo o il puntatore; seduto, altrimenti guarda verso la camera.
    const look = sleeping ? null
        : food ? food.mesh.position
        : pointerActive || time - lastInteraction < 4 ? pointerWorld
        : brain.mode === "sit" && axo.sit > 0.6 ? camera.position : null;
    let hy = 0;
    let hp = sleeping ? -0.25 : 0;
    if (look) {
        const local = tmp.copy(look).sub(axo.headWorld(tmp2)).applyQuaternion(axo.root.quaternion.clone().invert());
        const ahead = smoothstep(-0.6, 0.2, local.x / (local.length() || 1));
        hy = clamp(Math.atan2(-local.z, Math.max(0.05, local.x)), -0.75, 0.75) * ahead;
        hp = clamp(Math.atan2(local.y, Math.hypot(local.x, local.z)), -0.4, 0.45) * ahead;
    }
    axo.headYaw = damp(axo.headYaw, hy, 4, dt);
    axo.headPitch = damp(axo.headPitch, hp, 4, dt);

    // Animazioni a decadimento.
    if (axo.lunge > 0) {
        axo.lunge += dt * 3;
        if (axo.lunge >= 1) axo.lunge = 0;
    }
    axo.flush = damp(axo.flush, 0, 0.8, dt);
    axo.wiggle = damp(axo.wiggle, 0, 1.6, dt);
    axo.shake = damp(axo.shake, 0, 2.5, dt);
    const down = mood === "sad" || mood === "hungry" || mood === "bored" ? 1 : mood === "sleepy" ? 0.5 : 0;
    axo.droop = damp(axo.droop, down, 0.5, dt);

    // Bocca: sorride aperta quando è contento, sbadiglia se ha sonno, russa piano se dorme,
    // la apre in attesa quando il cibo è vicino.
    brain.yawn -= dt;
    if (mood === "sleepy" && brain.yawn < -6 - Math.random() * 6) brain.yawn = 1.6;
    let mo = MOUTH[mood] ?? 0;
    if (sleeping) mo = 0.08 + Math.max(0, Math.sin(time * 0.9)) * 0.12;
    else if (brain.yawn > 0) mo = Math.sin((1 - brain.yawn / 1.6) * Math.PI);
    else if (food && mouth.distanceTo(food.mesh.position) < 1.2) mo = 0.55;
    if (brain.fart > 0) mo = 0.45;
    if (params.has("mouth")) mo = parseFloat(params.get("mouth")); // solo per le prove
    brain.fart -= dt;
    axo.mouthOpen = damp(axo.mouthOpen, mo, 7, dt);
}

// --- Input ------------------------------------------------------------------
const press = { id: null, x: 0, y: 0, time: 0, onAxo: false, stroke: 0, lastX: 0, lastY: 0 };

function hitScreen(objects, e, radius) {
    let best = null;
    let bestD = radius;
    for (const o of objects) {
        const s = toScreen(o.position);
        const d = Math.hypot(s.x - e.clientX, s.y - e.clientY);
        if (d < bestD) {
            bestD = d;
            best = o;
        }
    }
    return best;
}

function hitsAxolotl() {
    return raycaster.intersectObject(axo.root, true).length > 0;
}

/** Il puntatore è sulla pancia? (lato ventrale del busto, dalle coordinate uv del corpo) */
function hitsBelly() {
    const hit = raycaster.intersectObject(axo.root, true)[0];
    if (!hit || hit.object !== axo.body || !hit.uv) return false;
    const u = hit.uv.x;
    return u > 0.12 && u < 0.34 && Math.sin(vToPhi(hit.uv.y)) < -0.3;
}

// --- Pernacchietta ------------------------------------------------------------
const puffMat = new THREE.SpriteMaterial({ map: env.glowTex, color: "#d9e89a", transparent: true, opacity: 0.6, depthWrite: false });
const puffs = [];
let fartCooldown = 0;

function fart(screen) {
    if (simTime < fartCooldown) return false;
    fartCooldown = simTime + 2.5;
    // Il tono è casuale (vedi Sound.fart); la scritta segue il tipo uscito.
    const words = { trombone: "prrrööt", squeak: "pfiii!", burst: "pot pot pot", bubbly: "blblbl", long: "prrrrrrt..." };
    const kind = sound.fart();
    game.farted(screen, words[kind] || ["prrt!", "pfff", "pot!"][Math.floor(Math.random() * 3)]);
    axo.flush = 1;
    axo.wiggle = 0.8;
    brain.fart = 0.8;
    // Nuvoletta che esce dal fondo del busto.
    const ring = axo.ringIndex(0.3);
    const origin = axo.root.localToWorld(axo.spine.pos[ring].clone());
    for (let i = 0; i < 7; i++) {
        const s = new THREE.Sprite(puffMat.clone());
        s.position.copy(origin).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, Math.random() * 0.15, (Math.random() - 0.5) * 0.3));
        s.scale.setScalar(0.1);
        scene.add(s);
        puffs.push({ s, age: -i * 0.05, vel: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.25 + Math.random() * 0.3, (Math.random() - 0.5) * 0.5) });
    }
    return true;
}

function updatePuffs(dt) {
    for (const p of [...puffs]) {
        p.age += dt;
        if (p.age < 0) continue;
        p.s.position.addScaledVector(p.vel, dt);
        p.vel.multiplyScalar(0.97);
        p.s.scale.setScalar(0.15 + p.age * 0.7);
        p.s.material.opacity = Math.max(0, 0.6 * (1 - p.age / 1.5));
        if (p.age > 1.5) {
            scene.remove(p.s);
            p.s.material.dispose();
            puffs.splice(puffs.indexOf(p), 1);
        }
    }
}

canvas.addEventListener("pointermove", (e) => {
    setNdc(e);
    rayToPlaneZ(1.6, pointerWorld);
    pointerActive = true;
    lastInteraction = simTime;
    if (press.id === e.pointerId && press.onAxo) {
        press.stroke += Math.hypot(e.clientX - press.lastX, e.clientY - press.lastY);
        press.lastX = e.clientX;
        press.lastY = e.clientY;
        if (press.stroke > 90) {
            press.stroke = 0;
            const at = { x: e.clientX, y: e.clientY - 10 };
            if (!(hitsBelly() && brain.mode !== "sleep" && fart(at))) pet(at);
        }
    } else if (e.pointerType === "mouse") {
        canvas.dataset.cursor = hitsAxolotl() ? "pet" : "feed";
    }
});

canvas.addEventListener("pointerleave", () => {
    pointerActive = false;
});

canvas.addEventListener("pointerdown", (e) => {
    sound.unlock();
    setNdc(e);
    rayToPlaneZ(1.6, pointerWorld);
    lastInteraction = simTime;
    const radius = e.pointerType === "touch" ? 48 : 34;

    const pearl = hitScreen(pearls.filter((p) => !p.popping).map((p) => p.g), e, radius);
    if (pearl) {
        const p = pearls.find((x) => x.g === pearl);
        p.popping = 0.01;
        sound.pop();
        game.pearl({ x: e.clientX, y: e.clientY });
        return;
    }
    Object.assign(press, {
        id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY,
        time: performance.now(), onAxo: hitsAxolotl(), stroke: 0,
    });
    if (press.onAxo) canvas.setPointerCapture(e.pointerId);
});

canvas.addEventListener("pointerup", (e) => {
    if (press.id !== e.pointerId) return;
    press.id = null;
    const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    const quick = performance.now() - press.time < 400;
    if (press.onAxo) {
        if (moved < 10 && quick) {
            setNdc(e);
            const at = { x: e.clientX, y: e.clientY };
            if (!(hitsBelly() && brain.mode !== "sleep" && fart(at))) boop(at);
        }
        return;
    }
    if (moved < 14) {
        setNdc(e);
        const p = rayToFloor(new THREE.Vector3());
        if (p) dropFoodAt(p, { x: e.clientX, y: e.clientY });
    }
});

canvas.addEventListener("pointercancel", () => {
    press.id = null;
});

/** Lascia cadere un verme dall'alto sul punto del pavimento indicato. */
function dropFoodAt(p, screen) {
    clampToBounds(p);
    p.y = env.floorAt(p.x, p.z) + 1.6;
    spawnFood(p);
    hideHint();
    game.interact();
    if (game.isFull) {
        axo.shake = 1;
        sound.nope();
        game.refused();
        if (simTime - brain.refused > 6) {
            brain.refused = simTime;
            game.toast("Mochi è sazio", "Riprova più tardi, o coccolalo un po'.", "");
        }
        game.floatText(screen, "no grazie", "nope");
    }
}

function feedButton() {
    const head = axo.headWorld(new THREE.Vector3());
    const fwd = axo.forwardWorld(new THREE.Vector3());
    fwd.y = 0;
    const p = head.addScaledVector(fwd.normalize(), 1.1);
    dropFoodAt(p, toScreen(p));
}

function pet(screen) {
    hideHint();
    const at = screen || toScreen(axo.headWorld(new THREE.Vector3()));
    if (wakeIfAsleep()) return;
    if (game.petted(at)) {
        axo.flush = 1;
        axo.wiggle = Math.max(axo.wiggle, 0.6);
        sound.purr();
    }
}

function boop(screen) {
    if (wakeIfAsleep()) return;
    axo.wiggle = 1;
    sound.boop();
    game.booped();
    game.floatText(screen, "!", "boop");
}

// --- Interfaccia: pulsanti, dialoghi, tastiera ------------------------------
const dialogs = ["help", "album"].map((id) => document.getElementById(id));

function openDialog(id) {
    closeDialogs();
    const d = document.getElementById(id);
    if (id === "album") game.renderAlbum();
    d.showModal();
}

function closeDialogs() {
    dialogs.forEach((d) => d.open && d.close());
}

dialogs.forEach((d) => {
    d.addEventListener("click", (e) => {
        if (e.target === d) d.close(); // clic sullo sfondo
    });
    d.addEventListener("close", () => {
        sound.unlock();
        if (d.id === "help" && !game.state.seenHelp) {
            game.state.seenHelp = true;
            game.save();
        }
    });
});

const muteBtn = document.getElementById("btn-sound");
function renderMute() {
    muteBtn.setAttribute("aria-pressed", String(!sound.muted));
    muteBtn.querySelector(".label").textContent = sound.muted ? "Audio off" : "Audio on";
}
renderMute();

const actions = {
    feed: feedButton,
    album: () => openDialog("album"),
    help: () => openDialog("help"),
    sound: () => {
        sound.unlock();
        sound.setMuted(!sound.muted);
        renderMute();
    },
    reset: () => {
        if (confirm("Ricominciare da capo? Livello, bisogni e traguardi verranno azzerati.")) {
            game.reset();
            game.renderAlbum();
        }
    },
};

document.querySelectorAll("[data-action]").forEach((b) => {
    b.addEventListener("click", () => {
        sound.unlock();
        actions[b.dataset.action]?.();
    });
});

window.addEventListener("keydown", (e) => {
    if (e.target.closest?.("input, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
    const map = { f: "feed", a: "album", h: "help", m: "sound" };
    const action = map[e.key.toLowerCase()];
    if (action && !document.querySelector("dialog[open]")) {
        sound.unlock();
        actions[action]();
    }
});

const hint = document.getElementById("hint");
function hideHint() {
    hint.classList.add("gone");
}

if (!game.state.seenHelp && !params.has("skipintro")) openDialog("help");

// --- Dimensioni e qualità adattiva -----------------------------------------
function resize() {
    const w = innerWidth;
    const h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 42 : 38;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    // Lontano abbastanza da far stare Mochi e un po' di tappeto in larghezza anche su telefono verticale.
    const dist = Math.max(CAM_DIST, 2.6 / (tanHalf * camera.aspect));
    if (!params.get("cam")) cameraBase.set(0, -0.1 + (dist - CAM_DIST) * 0.12, dist);
    camera.updateProjectionMatrix();
    bounds = env.bounds(tanHalf * dist * camera.aspect);
}
window.addEventListener("resize", resize);
resize();

let frameTimes = 0;
let frameCount = 0;
function adaptQuality(dt) {
    frameTimes += dt;
    frameCount++;
    if (frameCount < 90) return;
    const avg = frameTimes / frameCount;
    frameTimes = 0;
    frameCount = 0;
    if (avg > 0.026 && dpr > 0.75) {
        dpr = Math.max(0.75, dpr - 0.25);
        renderer.setPixelRatio(dpr);
        resize();
    }
}

// --- Ciclo principale ---------------------------------------------------------
const camTarget = new THREE.Vector3();
let running = true;

let simTime = 0;
function simulate(dt) {
    simTime += dt;
    const time = simTime;
    const m = motion();
    const hour = currentHour();
    shared.uTime.value = time;
    env.setHour(hour);
    env.update(dt, time, m);
    updateFoods(dt, time);
    updatePearls(dt, time);
    updatePuffs(dt);
    updateBrain(dt, time, hour);
    axo.update(dt, time, m);
    updateAxoShadow();
    game.tick(dt);
}

const spineWorld = new THREE.Vector3();
function updateAxoShadow() {
    // Centro della sagoma a terra: media di alcuni punti della spina dorsale.
    const sp = axo.spine.pos;
    let cx = 0;
    let cz = 0;
    let k = 0;
    for (let i = 0; i < sp.length; i += 10) {
        spineWorld.copy(sp[i]);
        axo.root.localToWorld(spineWorld);
        cx += spineWorld.x;
        cz += spineWorld.z;
        k++;
    }
    cx /= k;
    cz /= k;
    const pos = axo.root.position;
    axoShadow.position.set(cx, env.floorAt(pos.x, pos.z) + 0.12, cz);
    const len = THREE.MathUtils.lerp(4.4, 2.2, axo.sit);
    axoShadow.scale.set(len, THREE.MathUtils.lerp(1.2, 2.0, axo.sit), 1);
    axoShadow.rotation.z = axo.yaw;
}

// Solo per i test: ?debug espone un passo di simulazione senza rendering.
if (params.has("debug")) {
    window.__axo = {
        step: (n) => { for (let i = 0; i < n; i++) simulate(0.05); },
        foods, game, axo, brain,
    };
}

function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    const m = motion();
    simulate(dt);

    // Leggero parallasse della camera con il puntatore.
    const px = pointerActive ? ndc.x : 0;
    const py = pointerActive ? ndc.y : 0;
    camTarget.set(cameraBase.x + px * 0.35 * m, cameraBase.y + py * 0.2 * m, cameraBase.z);
    camera.position.x = damp(camera.position.x, camTarget.x, 2, dt);
    camera.position.y = damp(camera.position.y, camTarget.y, 2, dt);
    camera.position.z = damp(camera.position.z, camTarget.z, 2, dt);
    camera.lookAt(cameraLook);

    renderer.render(scene, camera);
    adaptQuality(dt);
}

// Inquadrature di prova: ?cam=close (primo piano), ?cam=side; ?pose=walk|lie|sleep.
if (params.get("cam")) {
    const close = params.get("cam") === "close";
    const side = params.get("cam") === "side";
    cameraBase.set(close ? 1.0 : side ? 5.5 : 0, close ? -0.2 : -0.6, close ? 5 : side ? 2 : 6.5);
    axo.root.position.set(0, FLOOR_Y, 0);
    cameraLook.set(0, close ? -0.9 : -1.3, 0);
    brain.mode = params.get("pose") || "sit";
    brain.wanderTimer = 999;
    if (brain.mode === "sleep") brain.wakeUntil = Infinity;
}
camera.position.copy(cameraBase);
// Solo per le prove: ?warm=N simula N secondi prima del primo fotogramma (pose e luci già assestate).
if (params.has("warm")) for (let i = 0, n = parseFloat(params.get("warm")) * 20; i < n; i++) simulate(0.05);
document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        running = false;
        game.save();
    } else if (!running) {
        running = true;
        clock.getDelta();
        frame();
    }
});
window.addEventListener("pagehide", () => game.save());

document.body.classList.add("ready");
frame();
