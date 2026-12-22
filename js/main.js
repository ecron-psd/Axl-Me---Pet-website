import * as THREE from "three";
import { Axolotl } from "./axolotl.js";
import { Room, FLOOR_Y } from "./room.js";
import { shared } from "./shaders.js";
import { Game, FOODS, HOURS_PER_SECOND, SLEEP_SPEEDUP, LATE, WAKE } from "./game.js";
import { Sound, FART_WORDS } from "./audio.js";
import { createFood, createBall } from "./toys.js";
import { clamp } from "./noise.js";
import { cursorCss, setCursor } from "./cursors.js";
import { FOOD_ICONS } from "./icons.js";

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
const CAM_DIST = 10;
const cameraBase = new THREE.Vector3(0, -0.05, CAM_DIST);
const cameraLook = new THREE.Vector3(0, -0.75, 0);

const env = new Room({ renderer, scene, quality });
const sound = new Sound();
const game = new Game(sound);
const axo = new Axolotl({ morph: game.state.morph, quality });
scene.add(axo.root);
axo.root.position.set(0.3, env.floorAt(0.3, 0.2), 0.2);
axo.yaw = 0.4;
game.on("morph", (key) => axo.setMorph(key));

// Ombra morbida di contatto sotto Axl.
const axoShadow = env.contactShadow(1, 1, 0.85);
scene.add(axoShadow);

let bounds = env.bounds(4);
let simTime = 0;

// --- Orologio di gioco ---------------------------------------------------------
// Le ore avanzano da sole: un giorno dura 24 minuti, e mentre Axl dorme il tempo corre
// 8 volte più in fretta. Per le prove: ?hour=21.5 fissa l'ora, ?daylen=120 fa durare un
// giorno 120 secondi (partendo da ?hour, se c'è).
const fixedHour = params.has("hour") ? parseFloat(params.get("hour")) : null;
const dayLength = params.has("daylen") ? parseFloat(params.get("daylen")) : null;
if (fixedHour !== null) game.state.hour = fixedHour;
env.setHour(game.hour);
function advanceClock(dt) {
    if (fixedHour !== null && !dayLength) return;
    const rate = dayLength ? 24 / dayLength : HOURS_PER_SECOND;
    game.advanceHours(dt * rate * (game.asleep ? SLEEP_SPEEDUP : 1));
}

// --- Utilità schermo/mondo ------------------------------------------------
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const damp = THREE.MathUtils.damp;
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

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

function clampToBounds(p, margin = 0) {
    p.x = clamp(p.x, bounds.minX - margin, bounds.maxX + margin);
    p.z = clamp(p.z, bounds.minZ - margin, bounds.maxZ + margin);
    return p;
}

// --- Cibo ---------------------------------------------------------------------
const foods = [];
let currentFood = "verme";
try {
    currentFood = FOODS[localStorage.getItem("axo-food")] ? localStorage.getItem("axo-food") : "verme";
} catch { /* archiviazione non disponibile */ }

function spawnFood(kind, pos) {
    const obj = createFood(kind);
    obj.position.copy(pos);
    obj.rotation.y = Math.random() * Math.PI * 2;
    scene.add(obj);
    const f = { kind, obj, age: 0, resting: false, vy: 0, bounced: false, fade: 1, seed: Math.random() * 10, claimed: false };
    foods.push(f);
    if (foods.length > 5) removeFood(foods.find((x) => !x.claimed));
    return f;
}

function removeFood(f) {
    if (!f) return;
    scene.remove(f.obj);
    const i = foods.indexOf(f);
    if (i >= 0) foods.splice(i, 1);
}

function updateFoods(dt, time) {
    for (const f of [...foods]) {
        f.age += dt;
        if (f.claimed) continue;
        const o = f.obj;
        const p = o.position;
        if (!f.resting) {
            // Cade dall'alto e rimbalza una volta.
            f.vy -= 9.8 * dt;
            p.y += f.vy * dt;
            const floor = env.floorAt(p.x, p.z) + o.userData.lift;
            if (p.y <= floor) {
                p.y = floor;
                if (!f.bounced && f.vy < -2) {
                    f.vy *= -0.28;
                    f.bounced = true;
                    sound.plop();
                } else {
                    f.resting = true;
                    f.restAge = f.age;
                }
            }
        } else if (f.age - f.restAge > 30) {
            f.fade -= dt;
            o.scale.setScalar(Math.max(0.01, f.fade));
            if (f.fade <= 0) removeFood(f);
        }
        // Il verme si contorce.
        if (o.userData.wiggle) {
            o.userData.wiggle.rotation.y = Math.sin(time * 5 + f.seed) * 0.25;
            o.userData.wiggle.rotation.x = Math.sin(time * 7 + f.seed) * 0.15;
        }
    }
}

// --- Palla ----------------------------------------------------------------------
const BALL_R = 0.42;
const ball = createBall(BALL_R);
scene.add(ball);
const ballVel = new THREE.Vector3();
ball.position.set(2.4, env.floorAt(2.4, 1.2) + BALL_R, 1.2);
const ballArea = { minX: -4.6, maxX: 4.6, minZ: -2.9, maxZ: 2.7 };
const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();

function kickBall(dir, power) {
    ballVel.x += dir.x * power;
    ballVel.z += dir.z * power;
}

function updateBall(dt) {
    const p = ball.position;
    ballVel.multiplyScalar(Math.exp(-0.85 * dt));
    p.x += ballVel.x * dt;
    p.z += ballVel.z * dt;
    for (const [k, min, max] of [["x", ballArea.minX, ballArea.maxX], ["z", ballArea.minZ, ballArea.maxZ]]) {
        if (p[k] < min || p[k] > max) {
            p[k] = clamp(p[k], min, max);
            ballVel[k] *= -0.6;
        }
    }
    // Urti con il pouf e con Axl.
    const pf = env.pouf;
    for (const [cx, cz, r, soft] of [[pf.x, pf.z, pf.r + BALL_R, 0], [axo.root.position.x, axo.root.position.z, 0.56 + BALL_R, 1]]) {
        if (soft && poufState) continue;
        const dx = p.x - cx;
        const dz = p.z - cz;
        const d = Math.hypot(dx, dz);
        if (d < r && d > 1e-4) {
            const nx = dx / d;
            const nz = dz / d;
            p.x = cx + nx * r;
            p.z = cz + nz * r;
            const vn = ballVel.x * nx + ballVel.z * nz;
            if (vn < 0) {
                ballVel.x -= (1.6 + soft * 0.2) * vn * nx;
                ballVel.z -= (1.6 + soft * 0.2) * vn * nz;
            }
            if (soft) {
                ballVel.x += nx * 0.4;
                ballVel.z += nz * 0.4;
            }
        }
    }
    p.y = env.floorAt(p.x, p.z) + BALL_R;
    // Rotola davvero.
    const speed = Math.hypot(ballVel.x, ballVel.z);
    if (speed > 1e-3) {
        _axis.set(ballVel.z, 0, -ballVel.x).normalize();
        _q.setFromAxisAngle(_axis, (speed * dt) / BALL_R);
        ball.quaternion.premultiply(_q);
    }
}

// --- Bolle di sapone dorate da scoppiare ------------------------------------
// (nel salvataggio restano "perle", per compatibilità)
const pearlGeo = new THREE.SphereGeometry(0.28, 32, 20);
const pearlMat = new THREE.MeshPhysicalMaterial({
    color: "#fff2c8", roughness: 0.02, metalness: 0, iridescence: 1, iridescenceIOR: 1.33,
    iridescenceThicknessRange: [200, 700], clearcoat: 1, transparent: true, opacity: 0.4,
    depthWrite: false, envMapIntensity: 2.4, emissive: "#ffc04a", emissiveIntensity: 0.12,
});
const glintMat = new THREE.SpriteMaterial({
    map: env.glowTex, color: "#fff1c4", transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending,
});
const pearls = [];
let pearlTimer = 10;

function spawnPearl() {
    const g = new THREE.Group();
    const bubble = new THREE.Mesh(pearlGeo, pearlMat);
    const glint = new THREE.Sprite(glintMat);
    glint.scale.setScalar(0.2);
    glint.position.set(-0.09, 0.1, 0.16);
    g.add(bubble, glint);
    const x = THREE.MathUtils.lerp(bounds.minX, bounds.maxX, Math.random());
    g.position.set(x, FLOOR_Y + 0.6, THREE.MathUtils.lerp(-1.2, 2.2, Math.random()));
    g.scale.setScalar(0.01);
    scene.add(g);
    pearls.push({ g, seed: Math.random() * 10, popping: 0, age: 0 });
}

function updatePearls(dt, time) {
    pearlTimer -= dt;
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
        const wob = 1 + Math.sin(time * 6 + p.seed) * 0.03;
        p.g.scale.set(wob, 2 - wob, wob).multiplyScalar(Math.min(1, p.age * 2));
        p.g.position.y += 0.26 * dt * motion();
        p.g.position.x += Math.sin(time * 0.9 + p.seed) * 0.22 * dt;
        p.g.position.z += Math.cos(time * 0.7 + p.seed) * 0.1 * dt;
        if (p.g.position.y > FLOOR_Y + 7) {
            scene.remove(p.g);
            pearls.splice(pearls.indexOf(p), 1);
        }
    }
}

// --- Comportamento di Axl ----------------------------------------------------
// Compiti (task): mangiare, giocare a palla, saltare sul pouf, passeggiare. Senza compiti
// sta in piedi o seduto a seconda dell'umore, guarda chi gioca, fa gesti, balla se c'è musica.
const WALK = 1.25; // unità al secondo
const EAT_DIST = 1.0; // distanza tra Axl e il cibo quando lo raccoglie
const KICK_DIST = 0.78;
const brain = {
    task: null,
    rest: "stand",
    idleTimer: 5,
    gestureTimer: 6,
    wakeUntil: -1, // svegliato di notte: resta sveglio fino a quest'ora (tempo simulato)
    zTimer: 0,
    fartCooldown: 0,
    refusedAt: -10,
    dancing: false,
    danceTimer: 0,
    danced: false,
    petCooldown: 0,
    goingToBed: -1,
};
let poufState = null;
const pointerWorld = new THREE.Vector3(0, 0, 3);
let pointerActive = false;
let lastPointer = -10;
const clock = new THREE.Clock();

function setTask(task) {
    if (brain.task?.type === "pouf") return false; // a metà salto non si interrompe
    brain.task = task;
    return true;
}

/** Cammina verso un punto; restituisce distanza e angolo residuo. */
function steer(target, dt, speed = WALK, stop = 0.12) {
    const pos = axo.root.position;
    const dx = target.x - pos.x;
    const dz = target.z - pos.z;
    const dist = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    const diff = wrapAngle(want - axo.yaw);
    if (dist > stop) axo.yaw = wrapAngle(axo.yaw + clamp(diff * 4, -2.8, 2.8) * dt);
    const sp = dist > stop ? speed * clamp((dist - stop) / 0.5, 0.3, 1) * Math.max(0, Math.cos(diff)) ** 2 : 0;
    axo.speed = damp(axo.speed, sp, 7, dt);
    return { dist, diff };
}

/** Si gira verso un angolo restando fermo. */
function face(yaw, dt, rate = 3) {
    axo.speed = damp(axo.speed, 0, 7, dt);
    axo.yaw = wrapAngle(axo.yaw + clamp(wrapAngle(yaw - axo.yaw) * rate, -2.2, 2.2) * dt);
}

const yawTo = (p) => Math.atan2(p.x - axo.root.position.x, p.z - axo.root.position.z);

function nearestFood() {
    if (game.isFull || game.asleep) return null;
    let best = null;
    let bestD = Infinity;
    for (const f of foods) {
        if (f.claimed) continue;
        const d = f.obj.position.distanceTo(axo.root.position);
        if (d < bestD) {
            bestD = d;
            best = f;
        }
    }
    return best;
}

/** Reazioni visibili ai cambi d'umore. */
game.on("mood", (key) => {
    if (game.asleep) return;
    if (key === "angry") {
        axo.play("stomp");
        sound.stomp();
    } else if (key === "joy" || key === "morning") {
        if (!axo.busy) axo.play(Math.random() < 0.5 ? "joy" : "wave");
    } else if (key === "sad" || key === "bored" || key === "sleepy" || key === "bloated") {
        brain.idleTimer = Math.min(brain.idleTimer, 1);
    } else if (key === "curious") {
        if (!axo.busy) axo.play("curious");
    }
});

function startEating(f) {
    f.claimed = true;
    brain.task = { type: "eating", food: f };
    const itemRoot = axo.root.worldToLocal(f.obj.position.clone());
    axo.play("eat", {
        item: f.obj,
        itemRoot,
        onBite: (i) => {
            sound.munch();
            if (i === 3) {
                const screen = toScreen(axo.mouthWorld(tmp2));
                removeFood(f);
                sound.gulp();
                brain.meal = { reaction: game.ate(f.kind, screen), screen };
            }
        },
        onDone: () => {
            removeFood(f);
            brain.task = null;
            if (brain.meal) afterMeal(brain.meal.reaction, brain.meal.screen);
            brain.meal = null;
        },
    });
}

/** Reazione al boccone appena finito: preferito, sgradito, dolcetto. */
function afterMeal(reaction, screen) {
    if (reaction === "love") {
        axo.play("cheeks");
        game.floatText(screen, "♥ ♥", "heart");
    } else if (reaction === "dislike") {
        axo.play("no");
        game.floatText(screen, "bleah", "nope");
        sound.nope();
    } else if (reaction === "sweet") {
        axo.play("joy");
    }
}

function fallAsleep(putToBed) {
    if (brain.task?.type === "pouf") return;
    brain.task = null;
    brain.dancing = false;
    axo.dance = 0;
    brain.zTimer = 1;
    game.fellAsleep(putToBed);
    if (putToBed) game.toast("Buonanotte, Axl", "Si è addormentato al buio.", "");
}

/** Qualcuno lo disturba mentre dorme: si sveglia brontolando e resta sveglio un po'. */
function wakeIfAsleep() {
    if (!game.asleep) return false;
    game.wokeUp(true);
    brain.wakeUntil = simTime + 40;
    brain.rest = "stand";
    axo.play("stomp");
    sound.stomp();
    return true;
}

function updateSleep(dt) {
    const h = game.hour;
    const bedtime = game.isBedtime;
    if (game.asleep) {
        if (h >= WAKE && h < 21) {
            game.wokeUp(false);
            brain.wakeUntil = -1;
            brain.rest = "stand";
            axo.play("yawn");
            return;
        }
        brain.zTimer -= dt;
        if (brain.zTimer <= 0) {
            brain.zTimer = 2.4;
            const head = toScreen(axo.headWorld(tmp2));
            game.floatText({ x: head.x + 30, y: head.y - 40 }, "z", "zzz");
        }
        return;
    }
    const free = !brain.task && simTime > brain.wakeUntil;
    if (brain.goingToBed > 0 && simTime > brain.goingToBed) {
        brain.goingToBed = -1;
        if (bedtime && !env.lightsAreOn && !game.asleep) fallAsleep(true);
    }
    if (!bedtime || !free || brain.goingToBed > 0) return;
    // Luci spente quando ha sonno: va a nanna. Altrimenti crolla da solo a tarda notte.
    if (!env.lightsAreOn) {
        axo.play("yawn");
        brain.goingToBed = simTime + 1.6;
    } else if (h >= LATE || h < WAKE - 0.5) {
        fallAsleep(false);
    }
}

function updateBrain(dt, time) {
    const pos = axo.root.position;
    updateSleep(dt);
    brain.petCooldown -= dt;

    const mood = game.mood.key;
    const cond = game.condition.key;
    let look = null;
    axo.tuck = damp(axo.tuck, 0, 8, dt);

    if (game.asleep) {
        axo.pose = "sleep";
        axo.speed = damp(axo.speed, 0, 6, dt);
        axo.dance = 0;
        axo.moodKey = "asleep";
        axo.look = null;
        return;
    }

    // Cibo a terra: va a mangiarlo (se non è sazio).
    const food = nearestFood();
    if (food && (!brain.task || brain.task.type === "wander" || brain.task.type === "ball") && !axo.busy) {
        setTask({ type: "food", food });
    }

    const task = brain.task;
    if (task?.type === "food") {
        const f = task.food;
        if (f.claimed || !foods.includes(f) || game.isFull) {
            brain.task = null;
        } else {
            const fp = f.obj.position;
            // Punto davanti al cibo, dalla parte in cui si trova Axl.
            const dir = tmp.set(pos.x - fp.x, 0, pos.z - fp.z);
            if (dir.lengthSq() < 1e-4) dir.set(0, 0, 1);
            dir.normalize();
            const spot = tmp2.copy(fp).addScaledVector(dir, EAT_DIST);
            clampToBounds(spot, 0.6);
            const { dist } = steer(spot, dt, game.mood.key === "hungry" ? WALK * 1.35 : WALK, 0.08);
            look = fp;
            if (dist < 0.25 && f.resting) {
                face(yawTo(fp), dt, 5);
                if (Math.abs(wrapAngle(yawTo(fp) - axo.yaw)) < 0.15) startEating(f);
            }
        }
    } else if (task?.type === "eating") {
        axo.speed = damp(axo.speed, 0, 8, dt);
    } else if (task?.type === "ball") {
        look = ball.position;
        if (simTime > task.until || task.kicks >= task.max) {
            if (!axo.busy) {
                brain.task = null;
                axo.play("joy");
            }
        } else if (!axo.busy) {
            // Si mette dietro la palla rispetto al centro del tappeto, poi calcia.
            const bp = ball.position;
            const goal = tmp.set(-bp.x * 0.6 + (Math.random() - 0.5) * 0.01, 0, -bp.z * 0.6 - 0.6);
            const away = goal.sub(bp).setY(0);
            if (away.lengthSq() < 0.01) away.set(0, 0, -1);
            away.normalize();
            const spot = tmp2.copy(bp).addScaledVector(away, -KICK_DIST);
            const moving = Math.hypot(ballVel.x, ballVel.z) > 0.6;
            const { dist } = steer(moving ? bp : spot, dt, WALK * 1.3, moving ? KICK_DIST : 0.1);
            if (!moving && dist < 0.3) {
                face(yawTo(bp), dt, 6);
                if (Math.abs(wrapAngle(yawTo(bp) - axo.yaw)) < 0.2) {
                    task.kicks++;
                    axo.play("kick", {
                        mirror: Math.random() < 0.5 ? 1 : -1,
                        onHit: () => {
                            const fwd = axo.forwardWorld(new THREE.Vector3());
                            if (ball.position.distanceTo(pos) < KICK_DIST + 0.6) {
                                fwd.x += (Math.random() - 0.5) * 0.5;
                                kickBall(fwd.normalize(), 3.4 + Math.random());
                                sound.kick();
                                game.played("ball", toScreen(ball.position));
                            }
                        },
                    });
                }
            }
        }
    } else if (task?.type === "pouf") {
        updatePouf(dt, task);
        look = null;
    } else if (task?.type === "wander") {
        const { dist } = steer(task.target, dt, mood === "playful" ? WALK * 1.2 : WALK * 0.85);
        if (dist < 0.2 || simTime > task.until) brain.task = null;
    } else {
        // Nessun compito: fermo, rivolto di tre quarti verso chi guarda.
        brain.idleTimer -= dt;
        face(brain.restYaw ?? 0.4, dt, 2);
        if (brain.idleTimer <= 0) pickIdle(cond);
    }

    // Musica: balla a tratti (se non è arrabbiato e non ha altro da fare).
    const canDance = sound.musicOn && !brain.task && cond !== "angry" && !axo.busy;
    brain.danceTimer -= dt;
    if (canDance && brain.danceTimer <= 0) {
        brain.dancing = !brain.dancing;
        brain.danceTimer = brain.dancing ? 10 + Math.random() * 6 : 3 + Math.random() * 3;
        if (brain.dancing) {
            game.startedDancing();
            brain.danced = true;
        }
    }
    if (!canDance) brain.dancing = false;
    axo.dance = brain.dancing ? 1 : 0;
    axo.beat = sound.beat;

    // Gesti d'umore, ogni tanto.
    brain.gestureTimer -= dt;
    if (brain.gestureTimer <= 0 && !brain.task && !axo.gesture && !brain.dancing) {
        brain.gestureTimer = 6 + Math.random() * 5;
        const g = {
            angry: ["stomp", "pout"], bored: ["sigh"], sleepy: ["yawn"], sad: ["pout", "sigh"], hungry: ["sigh"],
            bloated: ["pout"], ecstatic: ["joy", "wave", "cheeks"], happy: ["wave", "curious"], calm: ["curious"],
        }[cond];
        if (g && Math.random() < 0.75) {
            const name = g[Math.floor(Math.random() * g.length)];
            axo.play(name);
            if (name === "stomp") sound.stomp();
        }
    }

    // Posa: seduto quando è giù (o rimpinzato), in piedi altrimenti.
    const moving = !!brain.task && brain.task.type !== "eating";
    axo.pose = !moving && brain.rest === "sit" && !brain.dancing ? "sit" : "stand";
    axo.moodKey = brain.dancing && !game.mood.bad ? "dancing" : mood;

    // Sguardo: il compito, poi il puntatore, poi la camera.
    if (!look) look = pointerActive || time - lastPointer < 4 ? pointerWorld : camera.position;
    axo.look = look;

    // Movimento.
    if (!poufState) {
        const fwd = axo.forwardWorld(tmp);
        pos.x += fwd.x * axo.speed * dt;
        pos.z += fwd.z * axo.speed * dt;
        clampToBounds(pos, { food: 0.6, pouf: 3 }[brain.task?.type] ?? 0);
        avoidPouf(pos);
        pos.y = damp(pos.y, env.floorAt(pos.x, pos.z), 12, dt);
    }
}

function avoidPouf(pos) {
    const pf = env.pouf;
    const r = pf.r + 0.62;
    const dx = pos.x - pf.x;
    const dz = pos.z - pf.z;
    const d = Math.hypot(dx, dz);
    if (d < r && d > 1e-4) {
        pos.x = pf.x + (dx / d) * r;
        pos.z = pf.z + (dz / d) * r;
    }
}

function pickIdle(cond) {
    const low = ["sad", "bored", "bloated", "sleepy", "hungry"].includes(cond);
    brain.rest = low && Math.random() < 0.7 ? "sit" : "stand";
    brain.restYaw = (Math.random() - 0.5) * 0.9;
    brain.idleTimer = 5 + Math.random() * 6;
    const r = Math.random();
    // Se si annoia, a volte va da solo a dare un calcio alla palla.
    if ((cond === "bored" && r < 0.35) || (cond === "playful" && r < 0.25)) {
        setTask({ type: "ball", kicks: 0, max: 1, until: simTime + 10, self: true });
        return;
    }
    const walk = cond === "playful" || cond === "ecstatic" || cond === "happy" ? 0.45 : low ? 0.12 : 0.3;
    if (r < walk) {
        const target = new THREE.Vector3(
            THREE.MathUtils.lerp(bounds.minX, bounds.maxX, Math.random()), 0,
            THREE.MathUtils.lerp(bounds.minZ, bounds.maxZ * 0.6, Math.random()),
        );
        brain.rest = "stand";
        setTask({ type: "wander", target, until: simTime + 10 });
    }
}

// --- Pouf: ci va, salta sopra, rimbalza, scende -----------------------------------------
function goToPouf() {
    if (game.asleep || brain.task?.type === "eating" || brain.task?.type === "pouf") return false;
    brain.task = { type: "pouf", phase: "go", t: 0, bounces: 0 };
    brain.dancing = false;
    return true;
}

function updatePouf(dt, task) {
    const pf = env.pouf;
    const pos = axo.root.position;
    const center = tmp.set(pf.x, 0, pf.z);
    if (task.phase === "go") {
        task.t += dt;
        if (task.t > 10) {
            brain.task = null; // non ci arriva: lascia perdere
            return;
        }
        const dir = tmp2.set(pos.x - pf.x, 0, pos.z - pf.z);
        if (dir.lengthSq() < 1e-3) dir.set(1, 0, 1);
        dir.normalize();
        const spot = dir.multiplyScalar(pf.r + 0.65).add(center);
        const { dist } = steer(spot, dt, WALK * 1.2, 0.08);
        if (dist < 0.25) {
            face(yawTo(center), dt, 6);
            if (Math.abs(wrapAngle(yawTo(center) - axo.yaw)) < 0.2) {
                task.phase = "up";
                task.t = 0;
                task.from = pos.clone();
                task.to = new THREE.Vector3(pf.x, pf.top - 0.06, pf.z);
                poufState = task;
                sound.boing();
            }
        }
        return;
    }
    axo.speed = 0;
    task.t += dt;
    if (task.phase === "up" || task.phase === "down") {
        const k = Math.min(1, task.t / 0.6);
        pos.lerpVectors(task.from, task.to, k);
        pos.y += Math.sin(Math.PI * k) * 0.45;
        axo.tuck = Math.sin(Math.PI * k);
        if (k >= 1) {
            pf.squash = task.phase === "up" ? 1 : 0;
            if (task.phase === "up") {
                task.phase = "bounce";
                task.t = 0;
                axo.play("joy", { dur: 1.8 });
            } else {
                brain.task = null;
                poufState = null;
                game.played("pouf", toScreen(axo.headWorld(tmp2)));
                axo.play("wave");
            }
        }
    } else if (task.phase === "bounce") {
        // Tre rimbalzi sul pouf.
        const period = 0.62;
        const k = (task.t % period) / period;
        const n = Math.floor(task.t / period);
        if (n !== task.bounces) {
            task.bounces = n;
            pf.squash = 1;
            if (n < 3) sound.boing();
        }
        pos.set(pf.x, pf.top - 0.06 + Math.sin(Math.PI * k) * 0.32 * (n < 3 ? 1 : 0), pf.z);
        axo.tuck = Math.sin(Math.PI * k) * 0.6;
        face(0, dt, 4);
        if (n >= 3) {
            task.phase = "down";
            task.t = 0;
            task.from = pos.clone();
            const out = new THREE.Vector3(0.6, 0, 1).normalize().multiplyScalar(pf.r + 0.75);
            task.to = new THREE.Vector3(pf.x + out.x, 0, pf.z + out.z);
            task.to.y = env.floorAt(task.to.x, task.to.z);
            sound.boing();
        }
    }
}

// --- Pernacchietta ------------------------------------------------------------
const puffMat = new THREE.SpriteMaterial({ map: env.glowTex, color: "#d9e89a", transparent: true, opacity: 0.6, depthWrite: false });
const puffs = [];

function fart(screen) {
    if (simTime < brain.fartCooldown) return false;
    brain.fartCooldown = simTime + 2.2;
    const kind = sound.fart();
    const relief = game.farted(screen, FART_WORDS[kind]);
    axo.play(relief ? "cheeks" : "shy");
    // Nuvoletta dal fondo della schiena: grandezza e quantità secondo il tipo.
    const look = {
        secca: [4, 0.6], tremolante: [7, 1], umida: [8, 1], raffica: [9, 0.7], sibilo: [3, 0.5], sbuffo: [12, 1.6], tromba: [10, 1.3],
    }[kind] || [6, 1];
    const origin = axo.hips.localToWorld(new THREE.Vector3(0, -0.05, -0.32));
    for (let i = 0; i < look[0]; i++) {
        const s = new THREE.Sprite(puffMat.clone());
        if (kind === "sbuffo") s.material.color.set("#c8dc78");
        s.position.copy(origin).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, Math.random() * 0.2, (Math.random() - 0.5) * 0.4));
        s.scale.setScalar(0.12);
        scene.add(s);
        const back = axo.forwardWorld(new THREE.Vector3()).multiplyScalar(-0.6);
        puffs.push({
            s, age: -i * (kind === "raffica" ? 0.11 : 0.05), size: look[1],
            vel: new THREE.Vector3((Math.random() - 0.5) * 0.6 + back.x, 0.3 + Math.random() * 0.35, (Math.random() - 0.5) * 0.6 + back.z),
        });
    }
    return true;
}

function updatePuffs(dt) {
    for (const p of [...puffs]) {
        p.age += dt;
        if (p.age < 0) continue;
        p.s.position.addScaledVector(p.vel, dt);
        p.vel.multiplyScalar(0.97);
        p.s.scale.setScalar((0.2 + p.age * 0.9) * p.size);
        p.s.material.opacity = Math.max(0, 0.6 * (1 - p.age / 1.6));
        if (p.age > 1.6) {
            scene.remove(p.s);
            p.s.material.dispose();
            puffs.splice(puffs.indexOf(p), 1);
        }
    }
}

// --- Interazioni con Axl -------------------------------------------------------
function pet(zone, screen) {
    hideHint();
    if (wakeIfAsleep()) return;
    if (zone === "belly" && fart(screen)) return;
    const r = game.petted(zone === "belly" ? "body" : zone, screen);
    if (r === "love") {
        sound.purr();
        if (brain.petCooldown <= 0 && !axo.busy) {
            brain.petCooldown = 3;
            axo.play("cheeks");
        }
    } else if (r === "ok") {
        sound.purr();
    } else if (r === "tail") {
        sound.nope();
        axo.play("pout");
    } else {
        sound.nope();
        axo.play("stomp");
    }
}

function boop(zone, screen) {
    hideHint();
    if (wakeIfAsleep()) return;
    if (zone === "belly" && fart(screen)) return;
    if (zone === "tail") return pet("tail", screen);
    sound.boop();
    game.booped();
    game.floatText(screen, "!", "boop");
    if (game.condition.key === "angry") axo.play("pout");
    else if (!axo.busy) axo.play(Math.random() < 0.5 ? "wave" : "joy");
}

// --- Interazioni con la stanza -------------------------------------------------------
/** Pupazzetto toccato: dondola e squittisce; Axl si incuriosisce. */
function pokeFigure(screen, i) {
    const name = env.pokeFigure(i);
    sound.boop();
    game.floatText(screen, name, "boop");
    if (!game.asleep && !axo.busy && !brain.task) axo.play("curious");
}

/** Tocco sull'orologio: la data vera di oggi (solo quando lo si tocca). */
function showToday(screen) {
    const today = new Date();
    env.showRealDate(today);
    sound.click();
    game.floatText(screen, today.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric" }), "boop");
}

/** Interruttori: lamp = indice di una lampada (solo quella), oppure tutte insieme. */
function toggleLights(screen, lamp = null) {
    const single = lamp !== null && lamp !== undefined;
    const on = single ? env.toggleLamp(lamp) : env.toggleLights();
    sound.click();
    const dark = !env.lightsAreOn;
    game.floatText(screen, single ? (on ? "accesa" : dark ? "buio" : "spenta") : on ? "luci accese" : "luci spente", "boop");
    if (on && game.asleep) wakeIfAsleep();
    else if (dark && game.isBedtime && !game.asleep) {
        brain.wakeUntil = -1;
        brain.task = brain.task?.type === "pouf" ? brain.task : null;
    }
}

/**
 * Giradischi. next = false: acceso/spento (pulsante "Disco", tasto D).
 * next = true: tocco sul giradischi, cambia disco (o lo accende se era spento).
 */
function toggleMusic(screen, next = false) {
    const wasOn = sound.musicOn;
    sound.unlock();
    if (next && wasOn) sound.nextSong();
    else sound.setMusic(!wasOn);
    const on = sound.musicOn;
    env.setMusic(on, sound.song.label);
    game.music = on;
    sound.click();
    game.floatText(screen, on ? "♪ ♫" : "stop", "boop");
    brain.danceTimer = 1.2;
    brain.dancing = false;
    if (on && game.asleep) wakeIfAsleep();
    else if (on && !wasOn && !axo.busy) axo.play("curious");
}

// Ogni volta che parte un disco (anche da solo, a fine brano): titolo e colore dell'etichetta.
sound.onSong = (song) => {
    env.setMusic(sound.musicOn, song.label);
    game.toast(`♪ ${song.title}`, `${song.author}${song.generative ? "" : `, ${song.year}`} · ${song.license}`, "music");
};

function clickBall(dirHint) {
    hideHint();
    const d = tmp.set(dirHint.x, 0, dirHint.z);
    if (d.lengthSq() < 1e-4) d.set(0, 0, -1);
    d.normalize();
    d.x += (Math.random() - 0.5) * 0.6;
    kickBall(d.normalize(), 4.2);
    sound.kick();
    if (game.asleep) return;
    game.played("ball", toScreen(ball.position));
    if (game.condition.key !== "angry" && brain.task?.type !== "eating") {
        setTask({ type: "ball", kicks: 0, max: 3, until: simTime + 16 });
        brain.rest = "stand";
        if (!axo.busy) axo.play("curious");
    }
}

// --- Input ------------------------------------------------------------------
const press = { id: null, x: 0, y: 0, time: 0, kind: null, zone: null, stroke: 0, lastX: 0, lastY: 0 };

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

/** Cosa c'è sotto il puntatore: Axl (con la zona), la palla o un oggetto della stanza. */
function pick() {
    const targets = [axo.root, ball, ...env.interactive.map((i) => i.object)];
    const hit = raycaster.intersectObjects(targets, true)[0];
    if (!hit) return null;
    if (hit.object.userData.part) return { kind: "axo", zone: axo.partAt(hit), hit };
    return { kind: hit.object.userData.kind, lamp: hit.object.userData.lamp ?? null, figure: hit.object.userData.figure ?? null, hit };
}

// --- Cursore a manina ---------------------------------------------------------
// La mano indica (oggetti, pavimento) o si apre (su Axl); il distintivo dice cosa succede.
const mouse = { x: 0, y: 0, inside: false, next: 0 };
document.documentElement.style.setProperty("--cur-point", cursorCss("point"));
setCursor(canvas, "point", currentFood);

function updateCursor() {
    if (!mouse.inside) return;
    if (press.id !== null && press.kind === "axo") return setCursor(canvas, "stroke", game.asleep ? "zzz" : "heart");
    const at = { clientX: mouse.x, clientY: mouse.y };
    setNdc(at);
    if (hitScreen(pearls.filter((p) => !p.popping).map((p) => p.g), at, 38)) return setCursor(canvas, "point", "bubble");
    const p = pick();
    if (p?.kind === "axo") {
        const icon = game.asleep ? "zzz" : { head: "heart", belly: "puff" }[p.zone] ?? null;
        return setCursor(canvas, "open", icon);
    }
    if (p) return setCursor(canvas, "point", { lamp: "lamp", record: "music", pouf: "jump", ball: "ball", clock: "clock", figure: "star" }[p.kind] ?? null);
    // Pavimento: si lascia cadere il cibo scelto.
    setCursor(canvas, "point", rayToFloor(tmp) ? currentFood : null);
}

canvas.addEventListener("pointerenter", (e) => {
    mouse.inside = e.pointerType === "mouse";
});

canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType === "mouse") {
        mouse.x = e.clientX;
        mouse.y = e.clientY;
        mouse.inside = true;
        updateCursor();
    }
    setNdc(e);
    rayToPlaneZ(1.6, pointerWorld);
    pointerActive = true;
    lastPointer = simTime;
    if (press.id === e.pointerId && press.kind === "axo") {
        press.stroke += Math.hypot(e.clientX - press.lastX, e.clientY - press.lastY);
        press.lastX = e.clientX;
        press.lastY = e.clientY;
        if (press.stroke > 90) {
            press.stroke = 0;
            const p = pick();
            pet(p?.kind === "axo" ? p.zone : press.zone, { x: e.clientX, y: e.clientY - 10 });
        }
    }
});

canvas.addEventListener("pointerleave", () => {
    pointerActive = false;
    mouse.inside = false;
});

canvas.addEventListener("pointerdown", (e) => {
    sound.unlock();
    closeTray();
    setNdc(e);
    rayToPlaneZ(1.6, pointerWorld);
    lastPointer = simTime;
    const radius = e.pointerType === "touch" ? 52 : 38;
    const pearl = hitScreen(pearls.filter((p) => !p.popping).map((p) => p.g), e, radius);
    if (pearl) {
        const p = pearls.find((x) => x.g === pearl);
        p.popping = 0.01;
        sound.pop();
        game.played("pearl", { x: e.clientX, y: e.clientY });
        return;
    }
    const p = pick();
    Object.assign(press, {
        id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY,
        time: performance.now(), kind: p?.kind ?? null, zone: p?.zone ?? null, lamp: p?.lamp ?? null, figure: p?.figure ?? null, stroke: 0,
    });
    if (press.kind === "axo") canvas.setPointerCapture(e.pointerId);
    updateCursor();
});

canvas.addEventListener("pointerup", (e) => {
    if (press.id !== e.pointerId) return;
    press.id = null;
    updateCursor();
    const moved = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    const quick = performance.now() - press.time < 450;
    const screen = { x: e.clientX, y: e.clientY };
    setNdc(e);
    if (press.kind === "axo") {
        if (moved < 10 && quick) boop(press.zone, screen);
        return;
    }
    if (moved > 14) return;
    if (press.kind === "ball") return clickBall(raycaster.ray.direction);
    if (press.kind === "lamp") return toggleLights(screen, press.lamp);
    if (press.kind === "record") return toggleMusic(screen, true);
    if (press.kind === "clock") return showToday(screen);
    if (press.kind === "figure") return pokeFigure(screen, press.figure);
    if (press.kind === "pouf") {
        if (game.asleep) return;
        hideHint();
        if (goToPouf()) game.floatText(screen, "hop!", "boop");
        return;
    }
    const fp = rayToFloor(new THREE.Vector3());
    if (fp) dropFoodAt(fp, screen);
});

canvas.addEventListener("pointercancel", () => {
    press.id = null;
});

/** Lascia cadere il cibo scelto dall'alto sul punto del pavimento indicato. */
function dropFoodAt(p, screen, kind = currentFood) {
    clampToBounds(p, 0.4);
    p.y = env.floorAt(p.x, p.z) + 2.2;
    spawnFood(kind, p);
    hideHint();
    game.state.boredom = Math.max(0, game.state.boredom - 1);
    if (game.isFull && !game.asleep) {
        axo.play("no");
        sound.nope();
        game.refused();
        if (simTime - brain.refusedAt > 6) {
            brain.refusedAt = simTime;
            game.toast("Axl è sazio", "Riprova più tardi, o gioca un po' con lui.", "");
        }
        game.floatText(screen, "no grazie", "nope");
    } else if (game.asleep) {
        wakeIfAsleep();
    }
}

function feedInFront(kind = currentFood) {
    const head = axo.root.position.clone();
    const fwd = axo.forwardWorld(new THREE.Vector3());
    const p = head.addScaledVector(fwd, 1.6);
    dropFoodAt(p, toScreen(p), kind);
}

// --- Interfaccia: pulsanti, cibo, dialoghi, tastiera ------------------------------
const dialogs = ["help", "album"].map((id) => document.getElementById(id));
const tray = document.getElementById("food-tray");
const foodBtn = document.getElementById("btn-food");

// Selettore: una scheda per cibo con icona a colori, due barrette (quanto sazia e quanto
// rallegra) e l'etichetta del preferito o dello sgradito, una volta scoperti.
const trayGrid = document.getElementById("tray-grid");
const maxHunger = Math.max(...Object.values(FOODS).map((f) => f.hunger));
const maxHappy = Math.max(...Object.values(FOODS).map((f) => f.happy));
Object.entries(FOODS).forEach(([k, f], i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "menuitemradio");
    b.dataset.food = k;
    b.title = f.text;
    b.setAttribute("aria-keyshortcuts", String(i + 1));
    b.setAttribute("aria-label", `${f.label}: sazietà più ${f.hunger}, felicità più ${f.happy}. ${f.text}`);
    b.innerHTML = `${FOOD_ICONS[k]}<span class="name">${f.label}</span>
        <span class="meters" aria-hidden="true"><i class="meter hunger" style="--v:${f.hunger / maxHunger}"></i><i class="meter happy" style="--v:${f.happy / maxHappy}"></i></span>
        <span class="tag"></span><kbd aria-hidden="true">${i + 1}</kbd>`;
    trayGrid.append(b);
});

function renderTray() {
    const s = game.state;
    tray.querySelectorAll("[data-food]").forEach((b) => {
        const k = b.dataset.food;
        b.setAttribute("aria-checked", String(k === currentFood));
        const tag = b.querySelector(".tag");
        tag.textContent = s.knownFav && s.favorite === k ? "♥ preferito" : s.knownDis && s.disliked === k ? "non gli piace" : "";
        tag.dataset.kind = s.knownFav && s.favorite === k ? "fav" : "dis";
    });
    foodBtn.querySelector(".label").textContent = FOODS[currentFood].label;
    foodBtn.querySelector("svg").outerHTML = FOOD_ICONS[currentFood];
}

function openTray() {
    renderTray();
    tray.hidden = false;
    foodBtn.setAttribute("aria-expanded", "true");
    tray.querySelector(`[data-food="${currentFood}"]`).focus({ preventScroll: true });
}

function closeTray() {
    if (tray.hidden) return;
    tray.hidden = true;
    foodBtn.setAttribute("aria-expanded", "false");
}

function selectFood(kind, drop = true) {
    currentFood = kind;
    setCursor(canvas, "point", kind);
    try {
        localStorage.setItem("axo-food", kind);
    } catch { /* archiviazione non disponibile */ }
    renderTray();
    closeTray();
    if (drop) feedInFront(kind);
}

tray.querySelectorAll("[data-food]").forEach((b) => b.addEventListener("click", () => {
    sound.unlock();
    selectFood(b.dataset.food);
}));
tray.addEventListener("keydown", (e) => {
    const items = [...tray.querySelectorAll("[data-food]")];
    const i = items.indexOf(document.activeElement);
    if (e.key === "ArrowRight" || e.key === "ArrowDown") items[(i + 1) % items.length].focus();
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") items[(i - 1 + items.length) % items.length].focus();
    else if (e.key === "Escape") {
        closeTray();
        foodBtn.focus();
    } else return;
    e.preventDefault();
});
document.addEventListener("pointerdown", (e) => {
    if (!tray.hidden && !tray.contains(e.target) && !foodBtn.contains(e.target)) closeTray();
});

function openDialog(id) {
    closeDialogs();
    closeTray();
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
renderTray();

const centerScreen = () => ({ x: innerWidth / 2, y: innerHeight * 0.4 });
const actions = {
    food: () => (tray.hidden ? openTray() : closeTray()),
    feed: () => feedInFront(),
    album: () => openDialog("album"),
    help: () => openDialog("help"),
    lights: () => toggleLights(centerScreen()),
    music: () => toggleMusic(centerScreen()),
    sound: () => {
        sound.unlock();
        sound.setMuted(!sound.muted);
        renderMute();
    },
    reset: () => {
        if (confirm("Ricominciare da capo? Livello, bisogni, gusti e traguardi verranno azzerati.")) {
            game.reset();
            game.renderAlbum();
            renderTray();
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
    if (document.querySelector("dialog[open]")) return;
    const key = e.key.toLowerCase();
    const foodKeys = Object.keys(FOODS);
    if (key >= "1" && key <= String(foodKeys.length)) {
        sound.unlock();
        selectFood(foodKeys[Number(key) - 1]);
        return;
    }
    const map = { f: "feed", a: "album", h: "help", m: "sound", l: "lights", d: "music" };
    if (map[key]) {
        sound.unlock();
        actions[map[key]]();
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
    // Lontano abbastanza da far stare Axl (branchie comprese) e un po' di tappeto anche su telefono verticale.
    const dist = Math.max(CAM_DIST, 3.0 / (tanHalf * camera.aspect));
    if (!params.get("cam")) cameraBase.set(0, -0.05 + (dist - CAM_DIST) * 0.1, dist);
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
const lookAt = new THREE.Vector3();
let camLift = 0; // la camera sale quando Axl è in alto (sul pouf)
// La visuale segue un po' Axl: si sposta di lato e avanti/indietro con lui, con un leggero ritardo.
const camFollow = new THREE.Vector2();
const FOLLOW = params.get("cam") ? 0 : 1;
let running = true;
let frozen = false; // ?pose: Axl resta nella posa di prova

function simulate(dt) {
    simTime += dt;
    const time = simTime;
    const m = motion();
    advanceClock(dt);
    const hour = game.hour;
    shared.uTime.value = time;
    env.setHour(hour);
    env.setClock(hour, game.state.day);
    env.update(dt, time, m);
    updateFoods(dt, time);
    updateBall(dt);
    updatePearls(dt, time);
    updatePuffs(dt);
    if (!frozen) updateBrain(dt, time);
    axo.update(dt, time, m);
    updateAxoShadow();
    game.tick(dt, { dancing: brain.dancing && !game.asleep });
    game.renderClock(hour);
}

function updateAxoShadow() {
    // Ombra sotto corpo e coda, ruotata con Axl; sparisce quando salta sul pouf.
    const pos = axo.root.position;
    const back = axo.forwardWorld(tmp).multiplyScalar(-0.45);
    axoShadow.position.set(pos.x + back.x, env.floorAt(pos.x, pos.z) + 0.12, pos.z + back.z);
    axoShadow.scale.set(2.0, 2.6, 1);
    axoShadow.rotation.z = axo.yaw;
    axoShadow.material.opacity = poufState ? 0 : 0.85;
}

// Solo per i test: ?debug espone lo stato e alcune azioni.
if (params.has("debug")) {
    window.__axo = {
        step: (n) => { for (let i = 0; i < n; i++) simulate(0.05); },
        foods, game, axo, brain, env, sound, ball, actions,
        camera, feed: (k) => feedInFront(k), pouf: goToPouf, kick: () => clickBall(new THREE.Vector3(0.3, 0, -1)),
        pet: (zone) => pet(zone, centerScreen()), boop: (zone) => boop(zone, centerScreen()),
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
    const lift = Math.max(0, axo.root.position.y - env.floorAt(axo.root.position.x, axo.root.position.z));
    camLift = damp(camLift, lift, 2.5, dt);
    const ap = axo.root.position;
    camFollow.x = damp(camFollow.x, clamp(ap.x, -4.5, 4.5) * FOLLOW, 1.2, dt);
    camFollow.y = damp(camFollow.y, clamp(ap.z, -3, 3) * FOLLOW, 1.2, dt);
    camTarget.set(
        cameraBase.x + px * 0.35 * m + camFollow.x * 0.45,
        cameraBase.y + py * 0.2 * m + camLift * 0.5,
        cameraBase.z + camFollow.y * 0.35,
    );
    camera.position.x = damp(camera.position.x, camTarget.x, 2, dt);
    camera.position.y = damp(camera.position.y, camTarget.y, 2, dt);
    camera.position.z = damp(camera.position.z, camTarget.z, 2, dt);
    lookAt.set(cameraLook.x + camFollow.x * 0.6, cameraLook.y + camLift * 0.85, cameraLook.z + camFollow.y * 0.3);
    camera.lookAt(lookAt);

    renderer.render(scene, camera);
    adaptQuality(dt);
    // Anche col mouse fermo la manina si aggiorna (Axl o la palla possono passarci sotto).
    if (mouse.inside && press.id === null && performance.now() > mouse.next) {
        mouse.next = performance.now() + 150;
        updateCursor();
    }
}

// Inquadrature di prova: ?cam=close (primo piano), ?cam=side; ?pose=stand|sit|sleep; ?mood=...; ?g=gesto.
if (params.get("cam")) {
    const close = params.get("cam") === "close";
    const side = params.get("cam") === "side";
    cameraBase.set(close ? 1.0 : side ? 6 : 0, close ? 0.2 : -0.4, close ? 6.5 : side ? 2.5 : 8);
    cameraLook.set(0, close ? -0.4 : -1.0, 0);
    axo.root.position.set(0, env.floorAt(0, 0), 0);
    axo.yaw = close ? 0.25 : side ? Math.PI / 2 : 0.3;
}
if (params.has("pose")) {
    frozen = true;
    axo.pose = params.get("pose");
    axo.moodKey = params.get("mood") || (axo.pose === "sleep" ? "asleep" : "calm");
    axo.look = camera.position;
}
// Azioni di prova all'avvio: ?act=feed:gamberetto,pouf,ball,music,lights,belly,head
for (const a of (params.get("act") || "").split(",").filter(Boolean)) {
    const [name, arg] = a.split(":");
    if (name === "feed") feedInFront(arg || currentFood);
    else if (name === "pouf") goToPouf();
    else if (name === "ball") clickBall(new THREE.Vector3(0.3, 0, -1));
    else if (name === "music") toggleMusic(centerScreen());
    else if (name === "lights") toggleLights(centerScreen());
    else if (name === "lamp") toggleLights(centerScreen(), Number(arg));
    else if (name === "next") toggleMusic(centerScreen(), true);
    else if (name === "tray") openTray();
    else if (name === "album") openDialog("album");
    else pet(name, centerScreen());
}
if (params.get("g")) axo.play(params.get("g"), { mirror: 1 });
camera.position.copy(cameraBase);
camera.lookAt(cameraLook);
// Solo per le prove: ?warm=N simula N secondi prima del primo fotogramma.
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
