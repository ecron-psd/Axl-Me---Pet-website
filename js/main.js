// Avvio: renderer, camera, stanza e ciclo principale. Il resto vive nei moduli:
// behavior.js (cosa fa Axl), interactions.js (cosa succede quando tocchi), input.js (puntatore),
// ui.js (pulsanti e vassoi), foods.js, playthings.js ed effects.js (oggetti nella stanza).
import * as THREE from "three";
import { Axolotl } from "./axolotl.js";
import { Room } from "./room.js";
import { Game, HOURS_PER_SECOND, SLEEP_SPEEDUP } from "./game.js";
import { Sound } from "./audio.js";
import { Foods } from "./foods.js";
import { Bubbles, Puffs } from "./effects.js";
import { Ball, PunchingBag, Xylophone } from "./playthings.js";
import { Behavior } from "./behavior.js";
import { Interactions } from "./interactions.js";
import { Input } from "./input.js";
import { UI } from "./ui.js";
import { Listener } from "./listener.js";
import { cylinder } from "./solids.js";
import { clamp } from "./noise.js";
import { applyTestParams } from "./testing.js";

const { damp, degToRad } = THREE.MathUtils;
const params = new URLSearchParams(location.search);
const coarse = matchMedia("(pointer: coarse)").matches;
const quality = params.get("q") || (coarse || Math.min(innerWidth, innerHeight) < 600 ? "low" : "high");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const motion = () => (reducedMotion.matches ? 0.35 : 1);

// --- Renderer e camera --------------------------------------------------------
const canvas = document.getElementById("scene");
let renderer;
try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (err) {
    document.getElementById("fallback").hidden = false;
    throw err;
}
const MIN_PIXEL_RATIO = 0.7;
let pixelRatio = Math.min(devicePixelRatio, 1.5);
renderer.setPixelRatio(pixelRatio);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const CAM_DIST = 10;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
/** Inquadratura: posizione e punto guardato a riposo; `follow` = quanto segue Axl; `fixed` = prove. */
const view = { base: new THREE.Vector3(0, -0.05, CAM_DIST), look: new THREE.Vector3(0, -0.75, 0), follow: new THREE.Vector2(), lift: 0, fixed: false };

// --- Mondo: gli oggetti condivisi dai moduli --------------------------------------
const env = new Room({ renderer, scene, quality });
const sound = new Sound();
const game = new Game(sound);
const axo = new Axolotl({ morph: game.state.morph, costume: game.state.costume, quality });
const _screen = new THREE.Vector3();
const _head = new THREE.Vector3();

const world = {
    scene, camera, env, sound, game, axo,
    time: 0, // secondi simulati
    bounds: env.bounds(4), // area in cui Axl passeggia, secondo quanto si vede
    foods: new Foods({ scene, env, sound }),
    ball: new Ball(env),
    bag: new PunchingBag(env, 2.0, -2.8),
    xylo: new Xylophone(env, -5.05, 0.3), // a sinistra del pouf,
    listener: new Listener(),
    bubbles: new Bubbles({ scene, glowTex: env.glowTex }),
    puffs: new Puffs({ scene, glowTex: env.glowTex }),
    /** Posizione sullo schermo (pixel) di un punto della stanza. */
    toScreen(point) {
        _screen.copy(point).project(camera);
        return { x: (_screen.x * 0.5 + 0.5) * innerWidth, y: (-_screen.y * 0.5 + 0.5) * innerHeight };
    },
    attention: () => input.attention ?? camera.position,
};
world.behavior = new Behavior(world);
world.interactions = new Interactions(world);
const ui = new UI(world);
const input = new Input(world, canvas, ui);
const { behavior, ball, bag, xylo, foods, bubbles, puffs } = world;

scene.add(axo.root, ball.mesh);
axo.root.position.set(0.3, env.floorAt(0.3, 0.2), 0.2);
axo.yaw = 0.4;
for (const [o, height] of [[env.pouf, 1.25], [bag, 2.35]]) {
    const y = env.floorAt(o.x, o.z);
    env.solids.add(cylinder(o.x, o.z, o.kind === "bag" ? 0.42 : o.r, y, y + height, o.kind ?? "pouf"));
}
axo.solids = env.solids;
game.on("morph", (key) => axo.setMorph(key));
game.on("costume", (key) => axo.setCostume(key));

// Ombra morbida di contatto sotto Axl.
const axoShadow = env.contactShadow(1, 1, 0.85);
scene.add(axoShadow);

// --- Orologio di gioco ------------------------------------------------------------
// Un giorno dura 24 minuti; mentre Axl dorme il tempo corre 8 volte più in fretta.
// Per le prove: ?hour=21.5 fissa l'ora, ?daylen=120 fa durare un giorno 120 secondi.
const dayLength = parseFloat(params.get("daylen")) || null;
const clockStopped = params.has("hour") && !dayLength;
if (params.has("hour")) game.state.hour = parseFloat(params.get("hour"));

function advanceClock(dt) {
    if (!clockStopped) game.advanceHours(dt * (dayLength ? 24 / dayLength : HOURS_PER_SECOND) * (game.asleep ? SLEEP_SPEEDUP : 1));
    env.setHour(game.hour);
    env.setClock(game.hour, game.state.day);
    game.renderClock(game.hour);
}

// --- Simulazione ---------------------------------------------------------------------
function simulate(dt) {
    const m = motion();
    world.time += dt;
    advanceClock(dt);
    env.update(dt, world.time, m);
    foods.update(dt, world.time);
    ball.update(dt, ballObstacles());
    bag.update(dt);
    xylo.update(dt, world.time);
    bubbles.update(dt, world.time, m, { bounds: world.bounds, asleep: game.asleep });
    puffs.update(dt);
    world.listener.update(dt);
    if (!world.frozen) behavior.update(dt);
    axo.update(dt, world.time, m);
    updateAxoShadow();
    game.tick(dt, { dancing: behavior.dancing && !game.asleep });
}

/** La palla rimbalza sui giochi e su Axl; quando lui si prepara a calciarla non la spinge via. */
function ballObstacles() {
    const list = [env.pouf, bag, xylo];
    const waiting = behavior.task?.type === "ball" && ball.speed < 0.6;
    if (!behavior.perch && !waiting) list.push({ x: axo.root.position.x, z: axo.root.position.z, r: 0.56 + 0.2 * axo.lying, soft: true });
    if (axo.lying > 0.3 && !behavior.perch) {
        // Sdraiato occupa più posto: la palla gira al largo anche da testa e piedi.
        const head = axo.headWorld(_head);
        const { x, z } = axo.root.position;
        list.push({ x: head.x, z: head.z, r: 1.15, soft: true }, { x: 1.6 * x - 0.6 * head.x, z: 1.6 * z - 0.6 * head.z, r: 0.7, soft: true });
    }
    return list;
}

function updateAxoShadow() {
    const { x, z } = axo.root.position;
    const onSofa = behavior.perch === "sofa";
    const ground = onSofa ? env.sofa.top - 0.02 : env.floorAt(x, z) + 0.1;
    const height = axo.root.position.y - ground;
    // L'ombra si allunga verso la coda, e in avanti quando è sulla schiena.
    const onSide = axo.pose === "stretch";
    const offset = axo.pose === "back" ? 0.5 : -0.45 - 0.35 * axo.lying;
    const angle = axo.yaw + (onSide ? -Math.PI / 2 : 0);
    axoShadow.position.set(x + Math.sin(angle) * offset, ground + 0.02, z + Math.cos(angle) * offset);
    axoShadow.scale.set(2.0 + 0.6 * axo.lying, 2.6 + 0.8 * axo.lying, 1);
    axoShadow.rotation.z = angle;
    axoShadow.material.opacity = (onSofa ? 0.55 : 0.85) * clamp(1 - height * 1.5, 0, 1);
}

// --- Camera ------------------------------------------------------------------------------
const _target = new THREE.Vector3();
const _lookAt = new THREE.Vector3();

/** Segue Axl con un leggero ritardo, sale con lui e si avvicina quando è sul divano. */
function updateCamera(dt) {
    const m = motion();
    const { base, look, follow } = view;
    const p = axo.root.position;
    const track = view.fixed ? 0 : 1;
    view.lift = damp(view.lift, Math.max(0, p.y - env.floorAt(p.x, p.z)), 2.5, dt);
    follow.x = damp(follow.x, clamp(p.x, -4.5, 4.5) * track, 1.2, dt);
    follow.y = damp(follow.y, clamp(p.z, -5, 3) * track, 1.2, dt);
    const closer = Math.max(0, -3 - follow.y) * 1.2;
    const px = input.active ? input.ndc.x : 0;
    const py = input.active ? input.ndc.y : 0;
    _target.set(base.x + px * 0.35 * m + follow.x * 0.45, base.y + py * 0.2 * m + view.lift * 0.5, base.z + follow.y * 0.35 - closer);
    for (const axis of ["x", "y", "z"]) camera.position[axis] = damp(camera.position[axis], _target[axis], 2, dt);
    _lookAt.set(look.x + follow.x * 0.6, look.y + view.lift * 0.85, look.z + follow.y * 0.3);
    camera.lookAt(_lookAt);
}

function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.fov = camera.aspect < 0.8 ? 42 : 38;
    camera.updateProjectionMatrix();
    // Lontano abbastanza da far stare Axl (branchie comprese) anche su telefono verticale.
    const tanHalf = Math.tan(degToRad(camera.fov / 2));
    const dist = Math.max(CAM_DIST, 3.0 / (tanHalf * camera.aspect));
    if (!view.fixed) view.base.set(0, -0.05 + (dist - CAM_DIST) * 0.1, dist);
    world.bounds = env.bounds(tanHalf * dist * camera.aspect);
    ball.setBounds(world.bounds);
}

/** Se i fotogrammi rallentano, abbassa la risoluzione quanto serve per tornare verso i 40 al secondo. */
const FRAME_BUDGET = 0.025;
const frames = { time: 0, count: 0 };
function adaptQuality(delta) {
    if (delta > 0.5) return; // pagina in secondo piano, non lenta
    frames.time += delta;
    if (++frames.count < 30) return;
    const average = frames.time / frames.count;
    frames.time = frames.count = 0;
    if (average < FRAME_BUDGET * 1.1 || pixelRatio <= MIN_PIXEL_RATIO) return;
    pixelRatio = Math.max(MIN_PIXEL_RATIO, pixelRatio * Math.max(0.7, Math.sqrt(FRAME_BUDGET / average)));
    renderer.setPixelRatio(pixelRatio);
    resize();
}

// --- Ciclo principale ------------------------------------------------------------------------
const clock = new THREE.Clock();
let running = true;

function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    const delta = clock.getDelta();
    const dt = Math.min(delta, 0.05);
    simulate(dt);
    updateCamera(dt);
    renderer.render(scene, camera);
    adaptQuality(delta);
    input.refreshCursor();
    ui.renderSwitches();
}

window.addEventListener("resize", resize);
window.addEventListener("pagehide", () => game.save());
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

resize();
env.setHour(game.hour);
if (params.has("skipintro")) world.interactions.hideWelcome();
applyTestParams(params, { world, view, ui, simulate });
camera.position.copy(view.base);
camera.lookAt(view.look);
document.body.classList.add("ready");
frame();
