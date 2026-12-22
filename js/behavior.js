// Comportamento di Axl: che cosa fa, dove va, quando si riposa.
// Un compito (task) alla volta: cibo, palla, pouf, divano, sacco, xilofono, passeggiata.
// Senza compiti è l'umore a decidere come si mette e che cosa fa; balla se sente musica e guarda chi gioca.
import * as THREE from "three";
import { LATE, WAKE } from "./game.js";
import { XYLO_TUNE } from "./playthings.js";
import { AXOLOTL as A } from "./character.js";
import { clamp } from "./noise.js";
import { wrapAngle } from "./springs.js";
import { nextWaypoint } from "./navigation.js";

const { damp, lerp } = THREE.MathUtils;

const WALK = 1.25; // unità al secondo
const BODY_R = 0.72; // ingombro di Axl
const EAT_DIST = 1.0;
const KICK_DIST = 1.05; // appena fuori dalla portata degli urti, così non spinge via la palla
const PUNCH_DIST = 1.35;
const XYLO_DIST = 0.95;
const HUM_BPM = 104; // a che tempo balla da solo, senza musica
const LIMITS = { minX: -5.2, maxX: 5.2, minZ: -3.2, maxZ: 3.0 }; // tra i mobili, oltre i quali non cammina mai

const ON_PERCH = new Set(["up", "stay", "bounce", "down"]);
// Compiti che si possono lasciare per andare a mangiare.
const LIGHT_TASKS = new Set(["wander", "ball", "sofa", "bag", "xylo", "mirror"]);

// Come si mette quando non fa niente: le pose ripetute sono più probabili.
const RESTS = {
    calm: ["stand", "stand", "stand", "sit", "sofa"], happy: ["stand", "stand", "stand", "sit"], ecstatic: ["stand"], playful: ["stand"],
    full: ["sit"], hungry: ["stand", "stand", "sit"], bloated: ["back", "stretch"], sad: ["lie", "stretch", "sofa"], bored: ["lie", "back", "sofa"],
    sleepy: ["sofa", "sofa", "sit"], angry: ["stand"],
};
// Che cosa gli viene voglia di fare: probabilità a ogni pausa.
const WISHES = {
    calm: { wander: 0.3, mirror: 0.06, xylo: 0.04 }, happy: { wander: 0.35, dance: 0.1, mirror: 0.08, ball: 0.08 },
    ecstatic: { dance: 0.35, pouf: 0.15, wander: 0.2, xylo: 0.1 }, playful: { ball: 0.3, bag: 0.1, xylo: 0.1, wander: 0.3 },
    bored: { ball: 0.18, xylo: 0.12, wander: 0.12, mirror: 0.06 }, angry: { bag: 0.45, wander: 0.2 }, hungry: { wander: 0.25 },
};
// Come si mette sul divano secondo l'umore.
const SOFA_RESTS = { sad: ["prone", "stretch"], bored: ["prone", "stretch"], sleepy: ["prone"], bloated: ["stretch"], full: ["sit"] };
// Posto e orientamento di ogni posa sul divano: sdraiato, il corpo segue la seduta.
const SOFA_SPOTS = {
    sit: { dx: 0, dz: 0, yaw: 0.2 }, prone: { dx: 1.25, dz: 0.1, yaw: Math.PI / 2 }, sleep: { dx: 1.25, dz: 0.1, yaw: Math.PI / 2 }, stretch: { dx: -1.1, dz: 0.25, yaw: 0.05 },
};
// Spazio che serve per sdraiarsi a terra: punti [x, z] attorno ad Axl, nelle sue unità.
const LYING_ROOM = {
    lie: [[0, 0.9], [0, 0.4], [0, -0.4]], stretch: [[-0.9, 0.05], [-0.3, 0.05], [0.5, 0.05]], back: [[0, -0.85], [0, -0.3], [0, 0.5], [0, 1.1]],
};
const OPEN_SPOTS = [{ x: 0.3, z: 0.5 }, { x: 1.6, z: 0.6 }, { x: -0.8, z: 0.9 }, { x: 0, z: -0.6 }];

const IDLE_GESTURES = {
    angry: ["stomp", "pout"], bored: ["sigh"], sleepy: ["yawn"], sad: ["pout", "sigh"], hungry: ["sigh"], bloated: ["pout"],
    ecstatic: ["joy", "wave", "cheeks"], happy: ["wave", "curious"], calm: ["curious"],
};
const LOW_MOODS = new Set(["sad", "bored", "bloated", "sleepy", "hungry"]);

const _look = new THREE.Vector3();
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
const randomSide = () => (Math.random() < 0.5 ? 1 : -1);
const flatDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Behavior {
    /** world: vedi main.js (axo, env, game, sound, foods, ball, bag, xylo, toScreen, bounds, time). */
    constructor(world) {
        this.world = world;
        this.task = null;
        this.rest = "stand";
        this.restYaw = 0.4;
        this.idleTimer = 5;
        this.gestureTimer = 6;
        this.wakeUntil = -1; // svegliato di notte: resta sveglio fino a quest'ora
        this.bedAt = null; // ora in cui si addormenta, dopo lo sbadiglio
        this.zTimer = 0;
        this.dancing = false;
        this.danceTimer = 0;
        this.danceUntil = -1; // ballo improvvisato, anche senza musica
        this.hum = 0; // battiti che ha in testa
        this.look = null;
        this.handlers = {
            food: this.goEat, eating: this.keepEating, ball: this.playBall, pouf: this.usePerch, sofa: this.usePerch,
            bag: this.boxe, xylo: this.playXylo, mirror: this.admire, wander: this.wander,
        };
        world.game.on("mood", (key) => this.reactToMood(key));
    }

    get pos() {
        return this.world.axo.root.position;
    }

    /** "pouf" o "sofa" quando è sopra (o a mezz'aria), altrimenti null. */
    get perch() {
        return ON_PERCH.has(this.task?.phase) ? this.task.type : null;
    }

    get onSofa() {
        return this.task?.type === "sofa" && this.task.phase === "stay";
    }

    // --- Compiti --------------------------------------------------------------------
    /** Chiede un nuovo compito. Se è sul divano prima scende; a metà salto o mentre mangia no. */
    request(task) {
        const { game } = this.world;
        if (game.asleep || this.task?.type === "eating" || this.task?.type === "pouf") return false;
        this.stopDancing();
        this.rest = "stand";
        const next = { t: 0, ...task };
        if (this.perch) {
            this.task.next = next;
            if (this.onSofa) this.leaveSofa();
        } else {
            this.task = next;
        }
        return true;
    }

    /** Si mette in una posa di riposo. Se dov'è non ha spazio per sdraiarsi, prima si sposta. */
    takeRest(name) {
        if (name === "sofa") return this.request({ type: "sofa", phase: "go" });
        const yaw = this.restDirection(name);
        if (yaw !== null) {
            this.rest = name;
            this.restYaw = yaw;
            return true;
        }
        const target = [...OPEN_SPOTS].sort((a, b) => flatDistance(this.pos, a) - flatDistance(this.pos, b)).find((p) => flatDistance(this.pos, p) > 0.5);
        return this.request({ type: "wander", target, until: this.world.time + 10, then: name });
    }

    /** Orientamento che mostra bene la posa e lascia spazio al corpo; null se non c'è posto. */
    restDirection(name) {
        const [from, to] = { lie: [0.5, 0.9], back: [1.1, 1.3], stretch: [0.05, 0.25] }[name] ?? [0, 0.45];
        const turn = lerp(from, to, Math.random()) * randomSide();
        const room = LYING_ROOM[name] ?? [];
        const point = new THREE.Vector3();
        return [turn, -turn, turn * 0.5, -turn * 0.5].find((yaw) => room.every(([x, z]) => {
            point.set(this.pos.x + (x * Math.cos(yaw) + z * Math.sin(yaw)) * A.scale, this.pos.y + 0.6, this.pos.z + (z * Math.cos(yaw) - x * Math.sin(yaw)) * A.scale);
            return this.world.env.solids.clearance(point) > 0.6;
        })) ?? null;
    }

    stopDancing() {
        this.dancing = false;
        this.danceUntil = -1;
    }

    // --- Movimento -------------------------------------------------------------------
    /** Ostacoli rotondi da aggirare. La palla conta solo quando ci sta giocando o sta mangiando. */
    get obstacles() {
        const { env, bag, xylo, ball } = this.world;
        // Lo xilofono è stretto: Axl deve poterci stare vicino per suonarlo.
        const { mirror } = env;
        const list = [env.pouf, bag, { x: xylo.x, z: xylo.z, r: XYLO_DIST - BODY_R - 0.02 }, { x: mirror.x, z: mirror.z, r: 1.1 }];
        if (this.task?.type === "ball") list.push({ x: ball.pos.x, z: ball.pos.z, r: KICK_DIST - BODY_R - 0.1 });
        return list;
    }

    /** Prossima tappa verso un punto, o null se non ci si arriva. Gli ostacoli tengono conto dell'ingombro di Axl. */
    routeTo(target) {
        const circles = this.obstacles.map((o) => ({ x: o.x, z: o.z, r: o.r + BODY_R - 0.03 }));
        return nextWaypoint(this.pos, target, circles, LIMITS);
    }

    /** Cammina verso un punto; restituisce la distanza che manca. */
    steer(target, dt, speed = WALK, stop = 0.1) {
        const { axo } = this.world;
        const dist = flatDistance(this.pos, target);
        const via = this.routeTo(target) ?? target;
        const diff = wrapAngle(this.yawTo(via) - axo.yaw);
        let wanted = 0;
        if (dist > stop) {
            axo.yaw = wrapAngle(axo.yaw + clamp(diff * 4, -2.8, 2.8) * dt);
            wanted = speed * clamp((dist - stop) / 0.5, 0.3, 1) * Math.max(0, Math.cos(diff)) ** 2 * axo.upright ** 3;
        }
        axo.speed = damp(axo.speed, wanted, 7, dt);
        return dist;
    }

    /** Si gira verso un angolo restando fermo; true quando è allineato. */
    face(yaw, dt, rate = 3) {
        const { axo } = this.world;
        axo.speed = damp(axo.speed, 0, 7, dt);
        const diff = wrapAngle(yaw - axo.yaw);
        axo.yaw = wrapAngle(axo.yaw + clamp(diff * rate, -2.2, 2.2) * dt);
        return Math.abs(diff) < 0.17;
    }

    yawTo(p) {
        return Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
    }

    /** Va in un punto e si gira verso `lookAt`; true quando è pronto. */
    approach(spot, lookAt, dt, speed) {
        return this.steer(spot, dt, speed, 0.08) < 0.25 && this.face(this.yawTo(lookAt), dt, 6);
    }

    move(dt) {
        const { axo, env } = this.world;
        const { pos } = this;
        pos.x += Math.sin(axo.yaw) * axo.speed * dt;
        pos.z += Math.cos(axo.yaw) * axo.speed * dt;
        for (const o of this.obstacles) {
            const d = flatDistance(pos, o);
            const r = o.r + BODY_R - 0.02;
            if (d >= r || d < 1e-4) continue;
            pos.x = o.x + ((pos.x - o.x) / d) * r;
            pos.z = o.z + ((pos.z - o.z) / d) * r;
        }
        pos.x = clamp(pos.x, LIMITS.minX, LIMITS.maxX);
        pos.z = clamp(pos.z, LIMITS.minZ, LIMITS.maxZ);
        pos.y = damp(pos.y, env.floorAt(pos.x, pos.z), 12, dt);
    }

    // --- Ciclo ------------------------------------------------------------------------
    update(dt) {
        const { axo, game } = this.world;
        this.updateSleep(dt);
        axo.tuck = damp(axo.tuck, 0, 8, dt);
        this.hum += (dt * HUM_BPM) / 60;
        axo.fists = this.task?.type === "bag" && (this.task.ready || flatDistance(this.pos, this.world.bag) < 2.2) ? 1 : 0;
        game.music = this.rhythm !== null;
        this.look = null;

        if (game.asleep) {
            Object.assign(axo, { pose: "sleep", moodKey: "asleep", dance: 0, look: null });
            axo.speed = damp(axo.speed, 0, 6, dt);
            if (this.onSofa) this.settleOnSofa("sleep", dt);
            return;
        }
        this.noticeFood();
        if (this.task) {
            this.task.t += dt;
            this.handlers[this.task.type].call(this, this.task, dt);
        } else {
            this.idle(dt);
        }
        this.updateDance(dt);
        this.idleGestures(dt);

        axo.pose = this.currentPose();
        axo.moodKey = this.dancing && !game.mood.bad ? "dancing" : game.mood.key;
        axo.look = this.look ?? this.world.attention();
        if (!this.perch) this.move(dt);
    }

    currentPose() {
        if (this.onSofa) return this.task.pose;
        if ((this.task && this.task.type !== "eating") || this.dancing) return "stand";
        return this.task ? "stand" : this.rest;
    }

    // --- Riposo --------------------------------------------------------------------------
    idle(dt) {
        this.idleTimer -= dt;
        this.face(this.restYaw, dt, 2);
        if (this.idleTimer <= 0) this.pickIdle();
    }

    /** Ogni tanto decide che cosa fare, secondo lo stato d'animo. */
    pickIdle() {
        const { game, bounds } = this.world;
        const mood = game.condition.key;
        this.idleTimer = 5 + Math.random() * 6;
        const outside = this.pos.x < bounds.minX - 0.3 || this.pos.x > bounds.maxX + 0.3 || this.pos.z < bounds.minZ - 0.3;
        if (outside) {
            this.follow("wander");
            return;
        }
        let dice = Math.random();
        for (const [wish, chance] of Object.entries(WISHES[mood] ?? {})) {
            dice -= chance;
            if (dice < 0) {
                this.follow(wish);
                return;
            }
        }
        this.takeRest(pickOne(RESTS[mood] ?? RESTS.calm));
        if (this.rest !== "stand") this.idleTimer += 8; // appena sdraiato non si rialza subito
    }

    /** Realizza una voglia. */
    follow(wish) {
        const { bounds, time } = this.world;
        const target = { x: lerp(bounds.minX, bounds.maxX, Math.random()), z: lerp(bounds.minZ, bounds.maxZ * 0.6, Math.random()) };
        const tasks = {
            wander: { type: "wander", target, until: time + 10 }, ball: { type: "ball", kicks: 0, max: 2, until: time + 20 },
            pouf: { type: "pouf", phase: "go" }, bag: { type: "bag" }, xylo: { type: "xylo" }, mirror: { type: "mirror" },
        };
        if (tasks[wish]) this.request(tasks[wish]);
        else this.improvise(8);
    }

    /** Balla per un po' anche senza musica: ha un motivetto in testa. */
    improvise(seconds) {
        this.rest = "stand";
        this.danceUntil = this.world.time + seconds;
        this.danceTimer = 0;
    }

    idleGestures(dt) {
        const { axo, game, sound } = this.world;
        this.gestureTimer -= dt;
        if (this.gestureTimer > 0 || (this.task && !this.onSofa) || axo.gesture || this.dancing) return;
        this.gestureTimer = 6 + Math.random() * 5;
        const options = IDLE_GESTURES[game.condition.key];
        if (!options || Math.random() > 0.75) return;
        const name = pickOne(options);
        axo.play(name);
        if (name === "stomp") sound.stomp();
    }

    /** Reazioni visibili ai cambi d'umore. */
    reactToMood(key) {
        const { axo, game, sound } = this.world;
        if (game.asleep) return;
        if (key === "angry") {
            axo.play("stomp");
            sound.stomp();
        } else if (LOW_MOODS.has(key)) {
            this.idleTimer = Math.min(this.idleTimer, 1);
        } else if (!axo.busy) {
            if (key === "joy" || key === "morning") axo.play(pickOne(["joy", "wave"]));
            if (key === "curious") axo.play("curious");
        }
    }

    /** Musica che sente: il giradischi o, dal microfono, quella che c'è in giro. null = silenzio. */
    get rhythm() {
        const { listener, sound } = this.world;
        if (sound.musicOn) return { beat: sound.beat, dances: sound.song.dances };
        if (!listener.hearsMusic) return null;
        const dances = listener.bpm < 90 ? ["sway", "wave"] : listener.bpm < 135 ? ["sway", "twist", "wave", "bounce"] : ["bounce", "twist", "spin"];
        return { beat: listener.beat, dances };
    }

    /** Con la musica balla a tratti, se non ha altro da fare e non è arrabbiato. */
    updateDance(dt) {
        const { axo, game, time } = this.world;
        const { rhythm } = this;
        const improvised = time < this.danceUntil;
        const willing = !["angry", "sad", "bloated"].includes(game.condition.key);
        // Se parte la musica mentre è sul divano, scende a ballare.
        if (rhythm && willing && this.onSofa && !this.task.bed) this.task.until = Math.min(this.task.until, time + 1.2);
        const free = (improvised || (rhythm && willing)) && !this.task && !axo.busy;
        this.danceTimer -= dt;
        if (!free) {
            this.dancing = false;
        } else if (this.danceTimer <= 0) {
            this.dancing = improvised || !this.dancing;
            this.danceTimer = this.dancing ? 10 + Math.random() * 6 : 3 + Math.random() * 3;
            if (this.dancing && rhythm) game.startedDancing();
        }
        axo.dance = this.dancing ? 1 : 0;
        axo.danceSet = rhythm?.dances ?? ["sway", "bounce", "twist"];
        axo.beat = rhythm?.beat ?? this.hum;
    }

    // --- Sonno -----------------------------------------------------------------------------
    updateSleep(dt) {
        const { axo, env, game, time, toScreen } = this.world;
        const h = game.hour;
        if (game.asleep) {
            if (h >= WAKE && h < 21) {
                game.wokeUp(false);
                this.wakeUntil = -1;
                axo.play("yawn");
                if (this.onSofa) Object.assign(this.task, { bed: false, until: time + 3 });
                return;
            }
            this.zTimer -= dt;
            if (this.zTimer <= 0) {
                this.zTimer = 2.4;
                const head = toScreen(axo.headWorld());
                game.floatText({ x: head.x + 30, y: head.y - 40 }, "z", "zzz");
            }
            return;
        }
        const dark = !env.lightsAreOn;
        if (this.bedAt !== null && time > this.bedAt) {
            this.bedAt = null;
            if (game.isBedtime && dark) this.goToBed(true);
            return;
        }
        const free = (!this.task || this.onSofa) && time > this.wakeUntil;
        if (!game.isBedtime || !free || this.bedAt !== null) return;
        // Al buio va a nanna; con la luce accesa crolla da solo a tarda notte.
        if (dark) {
            axo.play("yawn");
            this.bedAt = time + 1.6;
        } else if (h >= LATE || h < WAKE - 0.5) {
            this.goToBed(false);
        }
    }

    /** Per dormire va sul divano; se c'è già, si addormenta. */
    goToBed(putToBed) {
        if (this.onSofa) this.fallAsleep(putToBed);
        else this.request({ type: "sofa", phase: "go", pose: "prone", bed: true, putToBed });
    }

    fallAsleep(putToBed) {
        const { axo, game } = this.world;
        this.stopDancing();
        this.rest = "stand";
        axo.dance = 0;
        this.zTimer = 1;
        game.fellAsleep(putToBed);
        if (putToBed) game.toast("Buonanotte, Axl", "Si è addormentato al buio.");
    }

    /** Qualcuno lo disturba mentre dorme: brontola e resta sveglio un po'. */
    wakeIfAsleep() {
        const { axo, game, sound, time } = this.world;
        if (!game.asleep) return false;
        game.wokeUp(true);
        this.wakeUntil = time + 40;
        axo.play("stomp");
        sound.stomp();
        return true;
    }

    // --- Cibo -------------------------------------------------------------------------------
    noticeFood() {
        const { axo, foods, game } = this.world;
        if (game.isFull || axo.busy || (this.task && !LIGHT_TASKS.has(this.task.type)) || this.task?.next) return;
        const food = foods.nearest(this.pos);
        if (food) this.request({ type: "food", food });
    }

    goEat({ food, t }, dt) {
        const { game, foods } = this.world;
        if (food.claimed || !foods.has(food) || game.isFull || t > 20) {
            this.task = null;
            return;
        }
        const at = food.obj.position;
        this.look = at;
        // Si ferma davanti al cibo, dalla parte da cui arriva.
        const dx = this.pos.x - at.x;
        const dz = this.pos.z - at.z;
        const d = Math.hypot(dx, dz) || 1;
        const spot = { x: at.x + (dx / d) * EAT_DIST, z: at.z + (dz / d) * EAT_DIST };
        const speed = game.mood.key === "hungry" ? WALK * 1.35 : WALK;
        if (this.steer(spot, dt, speed, 0.08) < 0.25 && food.resting && this.face(this.yawTo(at), dt, 5)) this.eat(food);
    }

    keepEating(task, dt) {
        const { axo } = this.world;
        axo.speed = damp(axo.speed, 0, 8, dt);
    }

    eat(food) {
        const { axo, foods, game, sound, toScreen } = this.world;
        food.claimed = true;
        this.task = { type: "eating", t: 0 };
        let meal = null;
        axo.play("eat", {
            item: food.obj,
            itemRoot: axo.root.worldToLocal(food.obj.position.clone()),
            onBite: (i) => {
                sound.munch();
                if (i < 3) return;
                const screen = toScreen(axo.mouthWorld());
                foods.remove(food);
                sound.gulp();
                meal = { reaction: game.ate(food.kind, screen), screen };
            },
            onDone: () => {
                foods.remove(food);
                this.task = null;
                if (meal) this.afterMeal(meal);
            },
        });
    }

    /** Reazione al boccone appena finito: preferito, sgradito, dolcetto. */
    afterMeal({ reaction, screen }) {
        const { axo, game, sound } = this.world;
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

    // --- Giochi --------------------------------------------------------------------------------
    /** Fine di un gioco: festeggia. */
    celebrate() {
        this.task = null;
        this.world.axo.play("joy");
    }

    playBall(task, dt) {
        const { axo, ball, time } = this.world;
        this.look = ball.pos;
        if (axo.busy) return;
        if (time > task.until || task.kicks >= task.max) {
            this.celebrate();
            return;
        }
        if (ball.speed > 0.6) {
            task.aim = null;
            this.steer(ball.pos, dt, WALK * 1.3, KICK_DIST + 0.2);
            return;
        }
        task.aim ??= this.aimKick();
        const spot = { x: ball.pos.x - task.aim.x * KICK_DIST, z: ball.pos.z - task.aim.z * KICK_DIST };
        if (this.approach(spot, ball.pos, dt, WALK * 1.3)) {
            task.kicks++;
            Object.assign(task, { stuck: 0, closest: Infinity, aim: null });
            axo.play("kick", { onHit: () => this.kick() });
            return;
        }
        // Non riesce a raggiungerla: la palla rotola da sola verso il centro e lui riprova.
        // `stuck` conta i secondi passati senza avvicinarsi.
        const left = flatDistance(this.pos, spot);
        const closer = left < (task.closest ?? Infinity) - 0.05;
        task.closest = closer ? left : task.closest;
        task.stuck = closer ? 0 : (task.stuck ?? 0) + dt;
        if (task.stuck > 2.5) {
            Object.assign(task, { stuck: 0, closest: Infinity, aim: null });
            const d = Math.hypot(ball.pos.x, ball.pos.z) || 1;
            ball.kick({ x: -ball.pos.x / d, z: -ball.pos.z / d }, 1.6);
        }
    }

    /** Direzione del calcio: la migliore, tra 16, con un posto raggiungibile dietro e campo aperto davanti. */
    aimKick() {
        const { ball } = this.world;
        const { x, z } = ball.pos;
        const blocks = this.obstacles.slice(0, 3);
        const free = (px, pz, r) => blocks.every((o) => flatDistance(o, { x: px, z: pz }) > o.r + r);
        const options = Array.from({ length: 16 }, (_, i) => {
            const a = (i / 16) * Math.PI * 2;
            const dir = { x: Math.sin(a), z: Math.cos(a) };
            const spot = { x: x - dir.x * KICK_DIST, z: z - dir.z * KICK_DIST };
            const inside = spot.x > LIMITS.minX && spot.x < LIMITS.maxX && spot.z > LIMITS.minZ && spot.z < LIMITS.maxZ && free(spot.x, spot.z, BODY_R);
            const end = { x: x + dir.x * 2.2, z: z + dir.z * 2.2 };
            const open = free(end.x, end.z, 0.5) && free(x + dir.x, z + dir.z, 0.5);
            const score = (inside ? 10 : 0) + (open ? 3 : 0) - Math.hypot(end.x, end.z) - flatDistance(this.pos, spot) * 0.6;
            return { dir, spot, score };
        }).sort((a, b) => b.score - a.score);
        return (options.find((o) => this.routeTo(o.spot)) ?? options[0]).dir;
    }

    kick() {
        const { axo, ball, game, sound, toScreen } = this.world;
        if (flatDistance(ball.pos, this.pos) > KICK_DIST + 0.5) return;
        const dir = axo.forwardWorld();
        dir.x += (Math.random() - 0.5) * 0.4;
        ball.kick(dir.normalize(), 3.4 + Math.random());
        sound.kick();
        game.played("ball", toScreen(ball.pos));
    }

    /** Sacco: si mette in guardia e tira una serie di pugni alternati. */
    boxe(task, dt) {
        const { axo, bag, game, sound, toScreen } = this.world;
        this.look = _look.set(bag.x, this.pos.y + 1.9, bag.z);
        if (axo.busy) return;
        if (!task.ready) {
            // Di fianco al sacco, così da davanti si vedono entrambi.
            const spot = { x: bag.x - PUNCH_DIST * 0.98, z: bag.z - PUNCH_DIST * 0.2 };
            task.ready = this.approach(spot, bag, dt, WALK * 1.2);
            if (task.t > 14) this.task = null;
            return;
        }
        this.face(this.yawTo(bag), dt, 6);
        task.punches = (task.punches ?? 0) + 1;
        if (task.punches > 8) {
            game.played("bag", toScreen(axo.headWorld()));
            this.celebrate();
            return;
        }
        axo.play("punch", {
            mirror: task.punches % 2 ? 1 : -1,
            onHit: () => {
                bag.hit(axo.forwardWorld(), task.punches === 8 ? 1.5 : 0.8);
                sound.punch();
            },
        });
    }

    /** Xilofono: si mette dietro, rivolto verso di noi, e suona la sua canzoncina. */
    playXylo(task, dt) {
        const { axo, xylo, game, sound, toScreen } = this.world;
        this.look = _look.set(xylo.x, this.pos.y + 0.9, xylo.z);
        if (axo.busy) return;
        if (!task.ready) {
            task.ready = this.approach({ x: xylo.x, z: xylo.z - XYLO_DIST }, xylo, dt, WALK * 1.2);
            if (task.t > 14) this.task = null;
            return;
        }
        task.note = (task.note ?? -1) + 1;
        if (task.note >= XYLO_TUNE.length) {
            game.played("xylo", toScreen(axo.headWorld()));
            this.celebrate();
            return;
        }
        const bar = XYLO_TUNE[task.note];
        const x = (xylo.x + xylo.barX(bar) - this.pos.x) / A.scale;
        axo.play("drum", {
            x, y: xylo.top / A.scale, mirror: task.note % 2 ? 1 : -1,
            onHit: () => {
                xylo.strike(bar);
                sound.xylo(bar);
            },
        });
    }

    /** Specchio: si guarda da ogni lato e si piace. */
    admire(task, dt) {
        const { axo, env, game, toScreen } = this.world;
        const { mirror } = env;
        this.look = _look.set(mirror.x, this.pos.y + 2, mirror.z);
        if (!task.ready) {
            task.ready = this.approach(mirror.spot, mirror, dt, WALK);
            if (task.t > 16) this.task = null;
            return;
        }
        this.face(this.yawTo(mirror), dt, 5);
        if (axo.gesture) return;
        const gesture = ["curious", "wave", "cheeks", "joy"][task.step ?? 0];
        task.step = (task.step ?? 0) + 1;
        if (gesture) {
            axo.play(gesture);
            return;
        }
        this.task = null;
        this.idleTimer = 3;
        this.restYaw = 0.2;
        game.played("mirror", toScreen(axo.headWorld()));
    }

    wander(task, dt) {
        const { game, time } = this.world;
        const speed = game.mood.key === "playful" ? WALK * 1.2 : WALK * 0.85;
        if (this.steer(task.target, dt, speed) < 0.2 || time > task.until) {
            this.task = null;
            this.restYaw = (Math.random() - 0.5) * 0.9;
            if (task.then && this.restDirection(task.then) !== null) this.takeRest(task.then);
        }
    }

    // --- Pouf e divano: ci va, salta sopra, scende -----------------------------------------------
    usePerch(task, dt) {
        this[{ go: "walkToPerch", up: "jump", down: "jump", bounce: "bounce", stay: "stayOnSofa" }[task.phase]](task, dt);
        if (task.phase !== "go") this.world.axo.speed = 0;
    }

    walkToPerch(task, dt) {
        const { env, sound } = this.world;
        if (task.t > 14) {
            this.task = null; // non ci arriva: lascia perdere
            if (task.bed) this.fallAsleep(task.putToBed);
            return;
        }
        const { pouf, sofa } = env;
        let spot;
        let landing;
        if (task.type === "pouf") {
            const d = flatDistance(this.pos, pouf) || 1;
            const r = pouf.r + BODY_R + 0.05;
            spot = { x: pouf.x + ((this.pos.x - pouf.x) / d) * r, z: pouf.z + ((this.pos.z - pouf.z) / d) * r };
            landing = new THREE.Vector3(pouf.x, pouf.top - 0.06, pouf.z);
        } else {
            spot = { x: sofa.x, z: sofa.front + 1.0 };
            task.pose ??= pickOne(SOFA_RESTS[this.world.game.condition.key] ?? ["sit", "sit", "stretch", "prone"]);
            landing = this.sofaSpot(task.pose);
        }
        if (!this.approach(spot, landing, dt, WALK * 1.2)) return;
        this.startJump(task, "up", landing);
        sound.boing();
    }

    startJump(task, phase, to) {
        Object.assign(task, { phase, t: 0, from: this.pos.clone(), to });
    }

    jump(task, dt) {
        const { axo, env, game, sound, time, toScreen } = this.world;
        const k = Math.min(1, task.t / 0.6);
        this.pos.lerpVectors(task.from, task.to, k);
        this.pos.y += Math.sin(Math.PI * k) * 0.45;
        axo.tuck = Math.sin(Math.PI * k);
        // Si gira in aria, così atterra già orientato e non striscia contro lo schienale.
        if (task.type === "sofa" && task.phase === "up") this.face(SOFA_SPOTS[task.pose].yaw, dt, 9);
        if (k < 1) return;
        if (task.phase === "down") {
            this.task = task.next ?? null;
            if (task.type === "pouf") {
                game.played("pouf", toScreen(axo.headWorld()));
                axo.play("wave");
            }
        } else if (task.type === "pouf") {
            env.pouf.squash = 1;
            Object.assign(task, { phase: "bounce", t: 0, count: 0 });
            axo.play("joy", { dur: 1.8 });
        } else {
            sound.plop();
            Object.assign(task, { phase: "stay", until: time + 16 + Math.random() * 10 });
            if (task.next) this.leaveSofa();
            else if (task.bed) this.fallAsleep(task.putToBed);
            else game.played("sofa", toScreen(axo.headWorld()));
        }
    }

    /** Tre rimbalzi sul pouf, poi giù. */
    bounce(task, dt) {
        const { axo, env, sound } = this.world;
        const { pouf } = env;
        const PERIOD = 0.62;
        const count = Math.floor(task.t / PERIOD);
        const height = Math.sin(Math.PI * ((task.t % PERIOD) / PERIOD));
        if (count !== task.count) {
            task.count = count;
            pouf.squash = 1;
            sound.boing();
        }
        this.face(0, dt, 4);
        if (count >= 3) {
            const d = pouf.r + BODY_R + 0.15;
            this.startJump(task, "down", this.groundPoint(pouf.x + d * 0.51, pouf.z + d * 0.86));
            return;
        }
        this.pos.set(pouf.x, pouf.top - 0.06 + height * 0.32, pouf.z);
        axo.tuck = height * 0.6;
    }

    sofaSpot(pose) {
        const { sofa } = this.world.env;
        const { dx, dz } = SOFA_SPOTS[pose];
        return new THREE.Vector3(sofa.x + dx, sofa.top - 0.04, sofa.z + dz);
    }

    /** Si sistema al posto giusto per la posa. */
    settleOnSofa(pose, dt) {
        const spot = this.sofaSpot(pose);
        this.pos.x = damp(this.pos.x, spot.x, 4, dt);
        this.pos.z = damp(this.pos.z, spot.z, 4, dt);
        this.face(SOFA_SPOTS[pose].yaw, dt, 3);
    }

    stayOnSofa(task, dt) {
        const { axo, time } = this.world;
        this.settleOnSofa(task.pose, dt);
        if (time > task.until && !axo.busy) this.leaveSofa();
    }

    leaveSofa() {
        const { env, sound } = this.world;
        this.startJump(this.task, "down", this.groundPoint(env.sofa.x, env.sofa.front + 1.0));
        sound.boing();
    }

    groundPoint(x, z) {
        return new THREE.Vector3(x, this.world.env.floorAt(x, z), z);
    }
}


