// Puntatore: che cosa c'è sotto il dito o il mouse, tocchi, carezze e cursore a manina.
import * as THREE from "three";
import { FLOOR_Y } from "./room.js";
import { cursorCss, setCursor } from "./cursors.js";

const STROKE = 90; // pixel di trascinamento che valgono una carezza
const TAP = { move: 10, time: 450 };
const LOOK_AHEAD = 1.4; // quanto davanti ad Axl, verso di noi, sta il puntatore che lui guarda
const TURN_RATE = 0.0065; // radianti di visuale per pixel trascinato

const CURSOR_ICONS = {
    lamp: "lamp", record: "music", pouf: "jump", ball: "ball", clock: "clock", bag: "glove", xylo: "music", sofa: "sofa", mirror: "mirror",
};

export class Input {
    constructor(world, canvas, ui) {
        Object.assign(this, { world, canvas, ui });
        this.raycaster = new THREE.Raycaster();
        this.ndc = new THREE.Vector2();
        this.pointer = new THREE.Vector3(0, 0, 3); // punto della stanza indicato dal puntatore
        this.active = false;
        this.lastMove = -10;
        this.mouse = { clientX: 0, clientY: 0, inside: false, next: 0 };
        this.press = null;
        document.documentElement.style.setProperty("--cur-point", cursorCss("point"));
        setCursor(canvas, "point", ui.food);

        const on = (type, fn) => canvas.addEventListener(type, fn);
        on("pointerenter", (e) => { this.mouse.inside = e.pointerType === "mouse"; });
        on("pointermove", (e) => this.onMove(e));
        on("pointerdown", (e) => this.onDown(e));
        on("pointerup", (e) => this.onUp(e));
        on("pointercancel", () => { this.press = null; });
        on("pointerleave", () => {
            this.active = false;
            this.mouse.inside = false;
        });
    }

    /** Dove Axl guarda se non ha altro da fare: il puntatore, se si è mosso da poco. */
    get attention() {
        return this.active || this.world.time - this.lastMove < 4 ? this.pointer : null;
    }

    aim(e) {
        this.ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
        this.raycaster.setFromCamera(this.ndc, this.world.camera);
        return this.raycaster.ray;
    }

    track(e) {
        const ray = this.aim(e);
        this.pointer.copy(ray.origin).addScaledVector(ray.direction, Math.max(1, ray.origin.distanceTo(this.world.axo.headWorld()) - LOOK_AHEAD));
        this.lastMove = this.world.time;
    }

    /** Punto del pavimento sotto il puntatore (null se il raggio non scende). */
    floorPoint() {
        const { origin, direction } = this.raycaster.ray;
        if (direction.y > -0.02) return null;
        return origin.clone().addScaledVector(direction, (FLOOR_Y - origin.y) / direction.y);
    }

    bubbleAt(e, radius) {
        const { bubbles, toScreen } = this.world;
        return bubbles.targets.find((o) => {
            const s = toScreen(o.position);
            return Math.hypot(s.x - e.clientX, s.y - e.clientY) < radius;
        });
    }

    /** Che cosa c'è sotto il puntatore: { kind, zone, lamp, bar }. */
    pick() {
        const { axo, ball, env } = this.world;
        const hit = this.raycaster.intersectObjects([axo.root, ball.mesh, ...env.interactive.map((i) => i.object)], true)[0];
        if (!hit) return null;
        const { part, kind, lamp = null, bar = null } = hit.object.userData;
        return part ? { kind: "axo", zone: axo.partAt(hit) } : { kind, lamp, bar };
    }

    // --- Eventi ----------------------------------------------------------------------
    onMove(e) {
        if (e.pointerType === "mouse") Object.assign(this.mouse, { clientX: e.clientX, clientY: e.clientY, inside: true });
        this.track(e);
        this.active = true;
        this.updateCursor();
        const p = this.press;
        if (p?.id !== e.pointerId) return;
        if (p.kind !== "axo") {
            this.turnView(p, e);
            return;
        }
        p.stroke += Math.hypot(e.clientX - p.lastX, e.clientY - p.lastY);
        p.lastX = e.clientX;
        p.lastY = e.clientY;
        if (p.stroke < STROKE) return;
        p.stroke = 0;
        const under = this.pick();
        this.world.interactions.pet(under?.kind === "axo" ? under.zone : p.zone, { x: e.clientX, y: e.clientY - 10 });
    }

    /** Trascinando fuori da Axl si gira la visuale; finché il dito si sposta poco è ancora un tocco. */
    turnView(p, e) {
        if (!p.turning && Math.hypot(e.clientX - p.x, e.clientY - p.y) <= TAP.move + 4) return;
        if (p.turning) this.world.view.rotate((p.lastX - e.clientX) * TURN_RATE, (e.clientY - p.lastY) * TURN_RATE * 0.7);
        Object.assign(p, { turning: true, lastX: e.clientX, lastY: e.clientY });
    }

    onDown(e) {
        this.world.sound.unlock();
        this.ui.closeTrays();
        this.track(e);
        const bubble = this.bubbleAt(e, e.pointerType === "touch" ? 52 : 38);
        if (bubble) {
            this.world.interactions.popBubble(bubble, { x: e.clientX, y: e.clientY });
            return;
        }
        this.press = {
            ...this.pick(), id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, time: performance.now(), stroke: 0,
        };
        this.canvas.setPointerCapture(e.pointerId);
        this.updateCursor();
    }

    onUp(e) {
        const p = this.press;
        if (p?.id !== e.pointerId) return;
        this.press = null;
        this.aim(e);
        const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
        const screen = { x: e.clientX, y: e.clientY };
        if (p.kind === "axo") {
            if (moved < TAP.move && performance.now() - p.time < TAP.time) this.world.interactions.boop(p.zone, screen);
        } else if (!p.turning && moved <= TAP.move + 4) {
            this.tap(p, screen);
        }
        this.updateCursor();
    }

    tap({ kind, lamp, bar }, screen) {
        const { interactions } = this.world;
        if (kind === "ball") interactions.kickBall(this.raycaster.ray.direction);
        else if (kind === "lamp") interactions.toggleLights(screen, lamp);
        else if (kind === "record") interactions.toggleMusic(screen, true);
        else if (kind === "clock") interactions.showToday(screen);
        else if (kind) interactions.invite(kind, screen, bar);
        else {
            const point = this.floorPoint();
            if (point) interactions.dropFood(this.ui.food, point, screen);
        }
    }

    // --- Cursore ------------------------------------------------------------------------
    /** La mano indica (oggetti, pavimento) o si apre (su Axl); il distintivo dice che cosa succede. */
    updateCursor() {
        if (!this.mouse.inside) return;
        setCursor(this.canvas, ...this.cursorFor());
    }

    cursorFor() {
        const { asleep } = this.world.game;
        if (this.press?.kind === "axo") return ["stroke", asleep ? "zzz" : "heart"];
        if (this.press?.turning) return ["stroke"];
        this.aim(this.mouse);
        if (this.bubbleAt(this.mouse, 38)) return ["point", "bubble"];
        const p = this.pick();
        if (p?.kind === "axo") return ["open", asleep ? "zzz" : { head: "heart", belly: "puff" }[p.zone] ?? null];
        if (p) return ["point", CURSOR_ICONS[p.kind] ?? null];
        return ["point", this.floorPoint() ? this.ui.food : null];
    }

    /** Anche col mouse fermo la manina si aggiorna: Axl o la palla possono passarci sotto. */
    refreshCursor() {
        if (this.press || performance.now() < this.mouse.next) return;
        this.mouse.next = performance.now() + 150;
        this.updateCursor();
    }
}
