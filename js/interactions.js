// Che cosa succede quando chi gioca tocca Axl, la stanza o i giochi.
import * as THREE from "three";
import { FART_WORDS } from "./audio.js";

const FART_COOLDOWN = 2.2;
const PET_COOLDOWN = 3;

export class Interactions {
    constructor(world) {
        this.world = world;
        this.fartAfter = 0;
        this.cheeksAfter = 0;
        this.refusedAt = -10;
        this.welcome = document.getElementById("welcome");
        if (world.game.state.welcomed) {
            document.getElementById("welcome-title").textContent = "Bentornato!";
            document.getElementById("welcome-text").textContent = "Dammi qualcosa da mangiare, oppure premi Disco e balliamo.";
        }
        // Ogni volta che parte un disco (anche da solo, a fine brano): titolo e colore dell'etichetta.
        world.sound.onSong = (song) => {
            world.env.setMusic(world.sound.musicOn, song.label);
            world.game.toast(`♪ ${song.title}`, `${song.author}${song.generative ? "" : `, ${song.year}`} · ${song.license}`, "music");
        };
    }

    /** Il benvenuto sparisce alla prima cosa che si prova. */
    hideWelcome() {
        this.welcome.dataset.gone = "";
        this.world.game.state.welcomed = true;
    }

    centerScreen() {
        return { x: innerWidth / 2, y: innerHeight * 0.4 };
    }

    // --- Axl -----------------------------------------------------------------------
    pet(zone, screen = this.centerScreen()) {
        const { axo, behavior, game, sound, time } = this.world;
        this.hideWelcome();
        if (behavior.wakeIfAsleep()) return;
        if (zone === "belly" && this.fart(screen)) return;
        const reaction = game.petted(zone === "belly" ? "body" : zone, screen);
        if (reaction === "love" || reaction === "ok") {
            sound.purr();
            if (reaction === "love" && time > this.cheeksAfter && !axo.busy) {
                this.cheeksAfter = time + PET_COOLDOWN;
                axo.play("cheeks");
            }
        } else {
            sound.nope();
            axo.play(reaction === "tail" ? "pout" : "stomp");
        }
    }

    boop(zone, screen = this.centerScreen()) {
        const { axo, behavior, game, sound } = this.world;
        this.hideWelcome();
        if (behavior.wakeIfAsleep()) return;
        if (zone === "belly" && this.fart(screen)) return;
        if (zone === "tail") {
            this.pet("tail", screen);
            return;
        }
        sound.boop();
        game.booped();
        game.floatText(screen, "!", "boop");
        if (game.condition.key === "angry") axo.play("pout");
        else if (!axo.busy) axo.play(Math.random() < 0.5 ? "wave" : "joy");
    }

    fart(screen) {
        const { axo, game, puffs, sound, time } = this.world;
        if (time < this.fartAfter) return false;
        this.fartAfter = time + FART_COOLDOWN;
        const kind = sound.fart();
        const relief = game.farted(screen, FART_WORDS[kind]);
        axo.play(relief ? "cheeks" : "shy");
        puffs.burst(kind, axo.hips.localToWorld(new THREE.Vector3(0, -0.05, -0.32)), axo.forwardWorld().negate());
        return true;
    }

    // --- Cibo ------------------------------------------------------------------------
    /** Lascia cadere il cibo dall'alto sul punto del pavimento indicato. */
    dropFood(kind, point, screen) {
        const { axo, behavior, bounds, env, foods, game, sound, time } = this.world;
        const p = point.clone();
        p.x = THREE.MathUtils.clamp(p.x, bounds.minX - 0.4, bounds.maxX + 0.4);
        p.z = THREE.MathUtils.clamp(p.z, bounds.minZ - 0.4, bounds.maxZ + 0.4);
        // Non dentro un gioco: scivola accanto.
        for (const o of [env.pouf, this.world.bag, this.world.xylo]) {
            const d = Math.hypot(p.x - o.x, p.z - o.z) || 1;
            const r = o.r + 0.5;
            if (d < r) p.set(o.x + ((p.x - o.x) / d) * r, 0, o.z + ((p.z - o.z) / d) * r);
        }
        p.y = env.floorAt(p.x, p.z) + 2.2;
        foods.spawn(kind, p);
        this.hideWelcome();
        game.state.boredom = Math.max(0, game.state.boredom - 1);
        if (behavior.wakeIfAsleep() || !game.isFull) return;
        axo.play("no");
        sound.nope();
        game.refused();
        game.floatText(screen, "no grazie", "nope");
        if (time - this.refusedAt > 6) {
            this.refusedAt = time;
            game.toast("Axl è sazio", "Riprova più tardi, o gioca un po' con lui.");
        }
    }

    feedInFront(kind) {
        const { axo, behavior, toScreen, env } = this.world;
        const p = axo.root.position.clone().addScaledVector(axo.forwardWorld(), 1.6);
        if (behavior.perch === "sofa") p.z = env.sofa.front + 2.2;
        this.dropFood(kind, p, toScreen(p));
    }

    // --- Giochi ------------------------------------------------------------------------
    kickBall(direction) {
        const { axo, ball, behavior, game, sound, time, toScreen } = this.world;
        this.hideWelcome();
        const dir = new THREE.Vector3(direction.x, 0, direction.z);
        if (dir.lengthSq() < 1e-4) dir.set(0, 0, -1);
        dir.normalize().x += (Math.random() - 0.5) * 0.6;
        ball.kick(dir.normalize(), 4.2);
        sound.kick();
        if (game.asleep) return;
        game.played("ball", toScreen(ball.pos));
        if (game.condition.key === "angry") return;
        if (behavior.request({ type: "ball", kicks: 0, max: 3, until: time + 30 }) && !axo.busy) axo.play("curious");
    }

    /** Un tocco su pouf, divano, sacco, xilofono o specchio: Axl ci va. */
    invite(kind, screen = this.centerScreen(), bar = null) {
        const { axo, bag, behavior, game, sound, xylo } = this.world;
        this.hideWelcome();
        if (kind === "bag") {
            bag.hit({ x: 0.5, z: -0.7 }, 0.7);
            sound.punch();
        }
        if (kind === "xylo") {
            const i = bar ?? 0;
            xylo.strike(i);
            sound.xylo(i);
        }
        if (behavior.task?.type === kind) return;
        const word = { pouf: "hop!", sofa: "hop!", bag: "pow!", xylo: "♪", mirror: "oh!" }[kind];
        const task = kind === "pouf" || kind === "sofa" ? { type: kind, phase: "go" } : { type: kind };
        if (behavior.request(task)) game.floatText(screen, word, "boop");
        else if (game.asleep && kind !== "pouf" && kind !== "sofa") behavior.wakeIfAsleep();
        else if (!axo.busy && !game.asleep) axo.play("curious");
    }

    popBubble(object, screen) {
        const { bubbles, game, sound } = this.world;
        bubbles.pop(object);
        sound.pop();
        game.played("pearl", screen);
    }

    // --- Stanza -------------------------------------------------------------------------
    /** Tocco sull'orologio: la data vera di oggi. */
    showToday(screen) {
        const { env, game, sound } = this.world;
        const today = new Date();
        env.showRealDate(today);
        sound.click();
        game.floatText(screen, today.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric" }), "boop");
    }

    /** Interruttori: una lampada sola (indice), oppure tutte insieme (null). */
    toggleLights(screen = this.centerScreen(), lamp = null) {
        const { behavior, env, game, sound } = this.world;
        const single = lamp !== null;
        const on = single ? env.toggleLamp(lamp) : env.toggleLights();
        const dark = !env.lightsAreOn;
        sound.click();
        const offWord = dark ? "buio" : "spenta";
        game.floatText(screen, single ? (on ? "accesa" : offWord) : on ? "luci accese" : "luci spente", "boop");
        if (on) behavior.wakeIfAsleep();
        else if (dark && game.isBedtime && !game.asleep) {
            behavior.wakeUntil = -1;
            if (!behavior.perch && behavior.task?.type !== "eating") behavior.task = null;
        }
    }

    /**
     * Giradischi. next = false: acceso/spento (pulsante "Disco").
     * next = true: cambia disco, o lo accende se era spento (tocco sul giradischi).
     */
    toggleMusic(screen = this.centerScreen(), next = false) {
        const { axo, behavior, env, game, sound } = this.world;
        const wasOn = sound.musicOn;
        sound.unlock();
        if (next && wasOn) sound.nextSong();
        else sound.setMusic(!wasOn);
        const on = sound.musicOn;
        env.setMusic(on, sound.song.label);
        sound.click();
        game.floatText(screen, on ? "♪ ♫" : "stop", "boop");
        behavior.dancing = false;
        behavior.danceTimer = 1.2;
        if (!on) return;
        if (!behavior.wakeIfAsleep() && !wasOn && !axo.busy) axo.play("curious");
    }
}
