import * as THREE from "three";
import { Axolotl, taperedTube } from "./axolotl.js";
import { Environment } from "./environment.js";
import { shared } from "./shaders.js";
import { Game } from "./game.js";
import { Sound } from "./audio.js";
import { clamp, smoothstep } from "./noise.js";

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
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
const cameraBase = new THREE.Vector3(0, 0.3, 8);
const cameraLook = new THREE.Vector3(0, -0.55, 0);

const env = new Environment({ renderer, scene, quality });
const sound = new Sound();
const game = new Game(sound);
const axo = new Axolotl({ morph: game.state.morph, quality });
scene.add(axo.root);
axo.root.position.set(0.4, -0.6, 0);
game.on("morph", (key) => axo.setMorph(key));

let bounds = env.bounds(4);
let halfWidth = 4;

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

// --- Cibo: vermi rossi -----------------------------------------------------
const wormCurve = new THREE.CatmullRomCurve3(
    Array.from({ length: 7 }, (_, i) => new THREE.Vector3((i / 6 - 0.5) * 0.2, Math.sin(i * 1.3) * 0.015, Math.cos(i * 1.1) * 0.012)),
);
const wormGeo = taperedTube(wormCurve, 28, 8, (t) => 0.016 * Math.sin(Math.PI * (0.06 + t * 0.88)) ** 0.5);
const wormMat = new THREE.MeshPhysicalMaterial({
    color: "#9e1420", roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2,
    sheen: 1, sheenColor: new THREE.Color("#ff6a6a"), emissive: "#3a0005",
});
const liveMat = wormMat.clone();
liveMat.emissive.set("#ff3a2a");
liveMat.emissiveIntensity = 0.35;
const markedMat = wormMat.clone();
markedMat.emissive.set("#ffd23a");
markedMat.emissiveIntensity = 0.9;

const foods = [];

function spawnFood(pos, { live = false } = {}) {
    const mesh = new THREE.Mesh(wormGeo, live ? liveMat : wormMat);
    mesh.castShadow = true;
    mesh.position.copy(pos);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    scene.add(mesh);
    const f = {
        mesh, live, marked: false, age: 0, resting: false, gone: false, fade: 1,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4),
        seed: Math.random() * 10,
    };
    foods.push(f);
    if (!live) {
        const dropped = foods.filter((x) => !x.live && !x.gone);
        if (dropped.length > 6) removeFood(dropped[0]);
    }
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
        if (f.live) {
            // Vermi vivi della sfida: si muovono a scatti.
            f.vel.x += (Math.random() - 0.5) * 3 * dt;
            f.vel.y += (Math.random() - 0.5) * 3 * dt;
            f.vel.z += (Math.random() - 0.5) * 2 * dt;
            f.vel.multiplyScalar(0.98);
            p.addScaledVector(f.vel, dt);
            p.x = clamp(p.x, bounds.minX, bounds.maxX);
            p.y = clamp(p.y, bounds.minY, bounds.maxY);
            p.z = clamp(p.z, bounds.minZ, bounds.maxZ);
            if (f.age > 4.2 && !f.marked) {
                f.fade -= dt * 3;
                m.scale.setScalar(Math.max(0.01, f.fade));
                if (f.fade <= 0) removeFood(f);
            }
        } else if (!f.resting) {
            p.y -= (0.32 + Math.sin(time * 3 + f.seed) * 0.08) * dt;
            p.x += Math.sin(time * 2 + f.seed) * 0.12 * dt;
            const floor = env.floorAt(p.x, p.z) + 0.03;
            if (p.y <= floor) {
                p.y = floor;
                f.resting = true;
                f.restAge = f.age;
                sound.plop();
            }
        } else if (f.age - f.restAge > 14) {
            f.fade -= dt;
            m.scale.setScalar(Math.max(0.01, f.fade));
            if (f.fade <= 0) removeFood(f);
        }
        // Il verme si contorce.
        m.rotation.y += Math.sin(time * 6 + f.seed) * dt * (f.resting ? 0.6 : 2.5);
        m.rotation.z = Math.sin(time * 7 + f.seed) * 0.6;
    }
}

// --- Perle: bolle dorate da scoppiare -------------------------------------
const pearlGeo = new THREE.SphereGeometry(0.11, 32, 20);
const pearlMat = new THREE.MeshPhysicalMaterial({
    color: "#ffd36b", metalness: 0.35, roughness: 0.12, iridescence: 1, iridescenceIOR: 1.6,
    clearcoat: 1, emissive: "#ffb21a", emissiveIntensity: 0.4,
});
const shellMat = new THREE.MeshPhysicalMaterial({
    color: "#ffffff", roughness: 0.02, transparent: true, opacity: 0.22, clearcoat: 1, depthWrite: false,
});
const pearls = [];
let pearlTimer = 8;

function spawnPearl() {
    const g = new THREE.Group();
    const core = new THREE.Mesh(pearlGeo, pearlMat);
    const shell = new THREE.Mesh(pearlGeo, shellMat);
    shell.scale.setScalar(1.5);
    g.add(core, shell);
    const x = THREE.MathUtils.lerp(bounds.minX, bounds.maxX, Math.random());
    g.position.set(x, env.floorAt(x, 0.5) + 0.2, 0.5 + Math.random() * 0.6);
    scene.add(g);
    pearls.push({ g, seed: Math.random() * 10, popping: 0 });
}

function updatePearls(dt, time) {
    pearlTimer -= dt;
    if (pearlTimer <= 0 && pearls.length < 2 && !challenge.active) {
        spawnPearl();
        pearlTimer = 12 + Math.random() * 12;
    }
    for (const p of [...pearls]) {
        if (p.popping > 0) {
            p.popping += dt * 4;
            p.g.scale.setScalar(1 + p.popping);
            shellMat.opacity = 0.22;
            p.g.children[0].visible = false;
            if (p.popping > 1) {
                scene.remove(p.g);
                pearls.splice(pearls.indexOf(p), 1);
            }
            continue;
        }
        p.g.position.y += 0.32 * dt * motion();
        p.g.position.x += Math.sin(time * 1.5 + p.seed) * 0.15 * dt;
        p.g.rotation.y += dt;
        if (p.g.position.y > 4.2) {
            scene.remove(p.g);
            pearls.splice(pearls.indexOf(p), 1);
        }
    }
}

// --- Sfida lampo ------------------------------------------------------------
const challenge = { active: false, time: 0, score: 0, combo: 1, lastCatch: -10, spawn: 0 };

function startChallenge() {
    if (challenge.active) return;
    closeDialogs();
    sound.unlock();
    Object.assign(challenge, { active: true, time: 30, score: 0, combo: 1, lastCatch: -10, spawn: 0.4 });
    for (const f of [...foods]) removeFood(f);
    game.showChallenge(true);
    game.toast("Sfida lampo", "Tocca i vermi luminosi: Mochi li acchiappa al volo.", "challenge");
    sound.chime();
}

function endChallenge() {
    challenge.active = false;
    for (const f of [...foods]) if (f.live) removeFood(f);
    game.showChallenge(false);
    const record = game.challengeEnded(challenge.score);
    document.getElementById("result-score").textContent = challenge.score;
    document.getElementById("result-note").textContent = record
        ? "Nuovo record personale!"
        : `Record: ${game.state.best}`;
    document.getElementById("result-xp").textContent = `+${challenge.score * 5} XP`;
    openDialog("result");
}

function updateChallenge(dt, time) {
    if (!challenge.active) return;
    challenge.time -= dt;
    challenge.spawn -= dt;
    if (time - challenge.lastCatch > 2.5) challenge.combo = 1;
    if (challenge.spawn <= 0) {
        challenge.spawn = 0.75 + Math.random() * 0.4;
        const head = axo.headWorld(tmp2);
        let p;
        for (let i = 0; i < 6; i++) {
            p = new THREE.Vector3(
                THREE.MathUtils.lerp(bounds.minX, bounds.maxX, Math.random()),
                THREE.MathUtils.lerp(bounds.minY + 0.3, bounds.maxY - 0.3, Math.random()),
                THREE.MathUtils.lerp(-0.5, 1.2, Math.random()),
            );
            if (p.distanceTo(head) > 1.4) break;
        }
        spawnFood(p, { live: true }).mesh.scale.setScalar(1.6);
    }
    game.updateChallenge(Math.max(0, challenge.time), challenge.score, challenge.combo);
    if (challenge.time <= 0) endChallenge();
}

// --- Comportamento dell'axolotl ---------------------------------------------
const brain = {
    wander: new THREE.Vector3(0.5, -0.4, 0),
    wanderTimer: 2,
    mode: "pose", // pose | wander | rest
    poseSide: 1,
    refused: 0,
};
const pointerWorld = new THREE.Vector3(0, 0, 3);
let pointerActive = false;
let lastInteraction = 0;
const clock = new THREE.Clock();

const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = THREE.MathUtils.damp;

function pickWander() {
    const mood = game.mood.key;
    const r = Math.random();
    const restBias = mood === "sad" || mood === "hungry" ? 0.55 : 0.25;
    if (r < restBias) {
        brain.mode = "rest";
        const x = THREE.MathUtils.lerp(bounds.minX, bounds.maxX, Math.random());
        const z = THREE.MathUtils.lerp(-1.6, 0.8, Math.random());
        brain.wander.set(x, env.floorAt(x, z) + 0.2, z);
        brain.wanderTimer = 7 + Math.random() * 6;
    } else if (r < restBias + 0.3) {
        brain.mode = "pose";
        brain.poseSide = Math.random() < 0.5 ? -1 : 1;
        brain.wanderTimer = 5 + Math.random() * 4;
    } else {
        brain.mode = "wander";
        brain.wander.set(
            THREE.MathUtils.lerp(bounds.minX, bounds.maxX, Math.random()),
            THREE.MathUtils.lerp(bounds.minY + 0.2, Math.min(bounds.maxY, 1.6), Math.random()),
            THREE.MathUtils.lerp(bounds.minZ, bounds.maxZ * 0.6, Math.random()),
        );
        brain.wanderTimer = 6 + Math.random() * 5;
    }
}

function chooseFood() {
    const mouth = axo.mouthWorld(tmp2);
    let best = null;
    let bestD = Infinity;
    for (const f of foods) {
        if (f.gone) continue;
        if (f.live ? !f.marked : game.isFull) continue;
        const d = f.mesh.position.distanceTo(mouth);
        if (d < bestD) {
            bestD = d;
            best = f;
        }
    }
    return best;
}

function eat(f, time) {
    const screen = toScreen(f.mesh.position);
    removeFood(f);
    axo.lunge = 0.001;
    axo.flush = 1;
    sound.gulp();
    if (f.live) {
        if (time - challenge.lastCatch < 2.5) challenge.combo = Math.min(challenge.combo + 1, 5);
        challenge.lastCatch = time;
        challenge.score += challenge.combo;
        game.floatText(screen, challenge.combo > 1 ? `+${challenge.combo}` : "+1", "score");
        game.ate(null, { snack: true });
    } else {
        game.ate(screen);
    }
}

function updateBrain(dt, time) {
    const pos = axo.root.position;
    const mouth = axo.mouthWorld(new THREE.Vector3());
    const food = chooseFood();
    const mood = game.mood.key;
    let target = null;
    let maxSpeed = mood === "sad" ? 0.35 : 0.55;
    let turnMax = 1.4;

    if (food) {
        target = food.mesh.position;
        maxSpeed = challenge.active ? 3.4 : 1.5;
        turnMax = challenge.active ? 3.6 : 2.2;
        brain.mode = "wander";
        if (mouth.distanceTo(target) < (challenge.active ? 0.32 : 0.24)) eat(food, time);
    } else {
        brain.wanderTimer -= dt;
        if (brain.wanderTimer <= 0) pickWander();
        if (brain.mode !== "pose") target = brain.wander;
    }

    let desiredYaw = axo.yaw;
    let desiredPitch = 0;
    let desiredSpeed = 0;
    if (target) {
        const dir = tmp.subVectors(target, mouth);
        const dist = dir.length();
        desiredYaw = Math.atan2(-dir.z, dir.x);
        desiredPitch = clamp(Math.atan2(dir.y, Math.hypot(dir.x, dir.z)), -0.55, 0.55);
        const diff = Math.abs(wrapAngle(desiredYaw - axo.yaw));
        desiredSpeed = maxSpeed * clamp(dist / 1.2, 0.12, 1) * Math.max(0.25, Math.cos(diff));
        if (brain.mode === "rest" && !food && dist < 0.5) {
            desiredSpeed = 0;
            desiredPitch = 0;
            desiredYaw = axo.yaw;
        }
        if (brain.mode === "wander" && !food && dist < 0.4) brain.wanderTimer = Math.min(brain.wanderTimer, 0.5);
    } else {
        // In posa: si gira di tre quarti verso chi guarda.
        desiredYaw = -Math.PI / 2 + brain.poseSide * 0.55;
    }

    const resting = brain.mode === "rest" && !food && axo.speed < 0.15 &&
        Math.abs(pos.y - (env.floorAt(pos.x, pos.z) + 0.2)) < 0.3;
    axo.resting = damp(axo.resting, resting ? 1 : 0, 2, dt);

    const diff = wrapAngle(desiredYaw - axo.yaw);
    const yawRate = clamp(diff * 2.2, -turnMax, turnMax) * (target ? 1 : 0.5);
    axo.yawRate = damp(axo.yawRate, yawRate, 6, dt);
    axo.yaw = wrapAngle(axo.yaw + axo.yawRate * dt);
    axo.pitch = damp(axo.pitch, desiredPitch * (1 - axo.resting), 3, dt);
    axo.roll = damp(axo.roll, clamp(-axo.yawRate * 0.18, -0.35, 0.35), 4, dt);
    axo.speed = damp(axo.speed, desiredSpeed, challenge.active ? 5 : 2.5, dt);

    const fwd = axo.forwardWorld(tmp);
    pos.addScaledVector(fwd, axo.speed * dt);
    if (!target || brain.mode === "pose") pos.y += Math.sin(time * 1.1) * 0.08 * dt * motion();
    const floorY = env.floorAt(pos.x, pos.z) + 0.2;
    pos.x = clamp(pos.x, bounds.minX, bounds.maxX);
    pos.y = clamp(pos.y, Math.max(bounds.minY - 0.25, floorY), bounds.maxY);
    pos.z = clamp(pos.z, bounds.minZ, bounds.maxZ);

    // La testa segue il cibo o il puntatore.
    const look = food ? food.mesh.position : pointerActive || time - lastInteraction < 4 ? pointerWorld : null;
    let hy = 0;
    let hp = 0;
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
    axo.droop = damp(axo.droop, mood === "sad" || mood === "hungry" ? 1 : 0, 0.5, dt);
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
            pet({ x: e.clientX, y: e.clientY - 10 });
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
    if (challenge.active) {
        const worm = hitScreen(foods.filter((f) => f.live && !f.marked).map((f) => f.mesh), e, radius + 10);
        if (worm) {
            const f = foods.find((x) => x.mesh === worm);
            f.marked = true;
            worm.material = markedMat;
            sound.tick();
        }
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
        if (moved < 10 && quick) boop({ x: e.clientX, y: e.clientY });
        return;
    }
    if (moved < 14) {
        setNdc(e);
        dropFoodAt(rayToPlaneZ(0.2, new THREE.Vector3()), { x: e.clientX, y: e.clientY });
    }
});

canvas.addEventListener("pointercancel", () => {
    press.id = null;
});

function dropFoodAt(p, screen) {
    p.x = clamp(p.x, bounds.minX, bounds.maxX);
    p.y = clamp(p.y, env.floorAt(p.x, p.z) + 0.3, bounds.maxY + 0.4);
    spawnFood(p);
    sound.plop();
    hideHint();
    if (game.isFull) {
        axo.shake = 1;
        sound.nope();
        if (simTime - brain.refused > 6) {
            brain.refused = simTime;
            game.toast("Mochi è sazio", "Riprova più tardi, o gioca con lui.", "");
        }
        game.floatText(screen, "no grazie", "nope");
    }
}

function feedButton() {
    const head = axo.headWorld(new THREE.Vector3());
    const fwd = axo.forwardWorld(new THREE.Vector3());
    const p = head.addScaledVector(fwd, 0.7);
    p.y += 1.1;
    p.z = clamp(p.z, -0.5, 1);
    dropFoodAt(p, toScreen(p));
}

function pet(screen) {
    axo.flush = 1;
    axo.wiggle = Math.max(axo.wiggle, 0.6);
    sound.purr();
    game.petted(screen || toScreen(axo.headWorld(new THREE.Vector3())));
    hideHint();
}

function boop(screen) {
    axo.wiggle = 1;
    sound.boop();
    game.changeNeed("happiness", 1);
    game.floatText(screen, "!", "boop");
}

let petCooldown = 0;
function petButton() {
    if (performance.now() < petCooldown) return;
    petCooldown = performance.now() + 700;
    pet();
}

// --- Interfaccia: pulsanti, dialoghi, tastiera ------------------------------
const dialogs = ["help", "album", "result"].map((id) => document.getElementById(id));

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
    pet: petButton,
    challenge: startChallenge,
    album: () => openDialog("album"),
    help: () => openDialog("help"),
    sound: () => {
        sound.unlock();
        sound.setMuted(!sound.muted);
        renderMute();
    },
    reset: () => {
        if (confirm("Ricominciare da capo? Livello, morph e traguardi verranno azzerati.")) {
            game.reset();
            game.renderAlbum();
        }
    },
    again: startChallenge,
};

document.querySelectorAll("[data-action]").forEach((b) => {
    b.addEventListener("click", () => {
        sound.unlock();
        actions[b.dataset.action]?.();
    });
});

window.addEventListener("keydown", (e) => {
    if (e.target.closest?.("input, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
    const map = { f: "feed", c: "pet", s: "challenge", a: "album", h: "help", m: "sound" };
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
    // Lontano abbastanza da far stare l'axolotl in larghezza anche su telefono verticale.
    const dist = Math.max(8, 2.35 / (tanHalf * camera.aspect));
    cameraBase.set(0, 0.3 + (dist - 8) * 0.08, dist);
    camera.updateProjectionMatrix();
    halfWidth = tanHalf * dist * camera.aspect;
    bounds = env.bounds(halfWidth);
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
    shared.uTime.value = time;
    env.update(dt, time, m);
    updateFoods(dt, time);
    updatePearls(dt, time);
    updateChallenge(dt, time);
    updateBrain(dt, time);
    axo.update(dt, time, m);
    game.tick(dt, challenge.active);
}

// Solo per i test: ?debug espone un passo di simulazione senza rendering.
if (params.has("debug")) {
    window.__axo = {
        step: (n) => { for (let i = 0; i < n; i++) simulate(0.05); },
        foods, challenge, game, axo, brain,
        mark: () => foods.filter((f) => f.live).forEach((f) => { f.marked = true; }),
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

// Inquadrature di prova: ?cam=close (primo piano), ?cam=side.
if (params.get("cam")) {
    const close = params.get("cam") === "close";
    cameraBase.set(close ? 1.2 : 0, close ? -0.1 : -0.3, close ? 3.6 : 5);
    axo.root.position.set(0, -0.5, 0);
    cameraLook.set(0, -0.5, 0);
    brain.mode = "pose";
    brain.wanderTimer = 999;
}
camera.position.copy(cameraBase);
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
