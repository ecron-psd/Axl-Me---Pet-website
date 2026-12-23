// Interfaccia: pulsanti, vassoio del cibo, dialoghi e tastiera.
import { FOODS } from "./game.js";
import { FOOD_ICONS } from "./icons.js";

const FOOD_KEY = "axo-food";
const KEYS = { f: "feed", a: "album", t: "goals", m: "sound", l: "lights", d: "music", s: "listen", v: "front" };
const ARROWS = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] };

const TRAY_BUTTON = "relative grid min-h-[92px] content-start justify-items-center gap-[3px] rounded-[14px] border border-transparent bg-white/6 px-1 pt-2.5 pb-2 text-xs font-semibold transition hover:bg-white/12 aria-checked:border-pink aria-checked:bg-pink/16 sm:min-h-[76px] flat:min-h-[52px]";
const METER = "block h-1 overflow-hidden rounded-full bg-white/12";
const TAG_COLORS = { fav: "text-pink", dis: "text-[#ffb08a]", "": "text-soft" };

/** Vassoio di scelte sotto la barra: si apre da un pulsante, si naviga con le frecce. */
class Tray {
    constructor(id, button, choose) {
        this.el = document.getElementById(id);
        this.button = button;
        this.grid = this.el.querySelector("[data-grid]");
        this.el.addEventListener("keydown", (e) => this.onKey(e));
        this.grid.addEventListener("click", (e) => {
            const item = e.target.closest("[data-key]");
            if (item) choose(item.dataset.key);
        });
        document.addEventListener("pointerdown", (e) => {
            if (!this.el.contains(e.target) && !button.contains(e.target)) this.close();
        });
    }

    add(key, html, attrs) {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.key = key;
        b.className = TRAY_BUTTON;
        b.innerHTML = html;
        for (const [name, value] of Object.entries(attrs)) b.setAttribute(name, value);
        this.grid.append(b);
    }

    get items() {
        return [...this.grid.children];
    }

    open() {
        this.el.hidden = false;
        this.button.setAttribute("aria-expanded", "true");
        (this.items.find((b) => b.getAttribute("aria-checked") === "true") ?? this.items[0]).focus({ preventScroll: true });
    }

    close() {
        this.el.hidden = true;
        this.button.setAttribute("aria-expanded", "false");
    }

    onKey(e) {
        const { items } = this;
        const i = items.indexOf(document.activeElement);
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (step) items[(i + step + items.length) % items.length].focus();
        else if (e.key === "Escape") {
            this.close();
            this.button.focus();
        } else return;
        e.preventDefault();
    }
}

function loadFood() {
    try {
        const saved = localStorage.getItem(FOOD_KEY);
        if (FOODS[saved]) return saved;
    } catch { /* archiviazione non disponibile */ }
    return "verme";
}

export class UI {
    constructor(world) {
        this.world = world;
        this.food = loadFood();
        this.foodButton = document.getElementById("btn-food");
        this.frontButton = document.getElementById("btn-front");
        this.muteButton = document.getElementById("btn-sound");
        this.dialogs = ["album", "goals"].map((id) => document.getElementById(id));
        this.buildFoodTray();
        this.actions = this.buildActions();
        this.bindDialogs();
        document.querySelectorAll("[data-action]").forEach((b) => b.addEventListener("click", () => this.run(b.dataset.action)));
        window.addEventListener("keydown", (e) => this.onKey(e));
        this.renderFoods();
        this.renderMute();
    }

    buildActions() {
        const { game, interactions, sound } = this.world;
        return {
            food: () => this.toggleFood(),
            feed: () => interactions.feedInFront(this.food),
            album: () => this.openDialog("album"),
            goals: () => this.openDialog("goals"),
            front: () => this.world.view.reset(),
            dismiss: () => interactions.hideWelcome(),
            lights: () => interactions.toggleLights(),
            music: () => interactions.toggleMusic(),
            listen: () => this.toggleListen(),
            sound: () => {
                sound.setMuted(!sound.muted);
                this.renderMute();
            },
            reset: () => {
                if (!confirm("Ricominciare da capo? Livello, bisogni, gusti e traguardi verranno azzerati.")) return;
                game.reset();
                game.renderAlbum();
                this.renderFoods();
            },
        };
    }

    run(action) {
        this.world.sound.unlock();
        this.actions[action]?.();
        this.renderSwitches();
    }

    onKey(e) {
        if (e.target.closest?.("input, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
        if (document.querySelector("dialog[open]")) return;
        const key = e.key.toLowerCase();
        const food = Object.keys(FOODS)[Number(key) - 1];
        if (food) this.selectFood(food);
        else if (KEYS[key]) this.run(KEYS[key]);
        else if (ARROWS[e.key] && !e.defaultPrevented) this.world.view.rotate(...ARROWS[e.key]);
    }

    // --- Vassoi -----------------------------------------------------------------------
    toggleFood() {
        if (!this.foodTray.el.hidden) {
            this.foodTray.close();
            return;
        }
        this.renderFoods();
        this.foodTray.open();
    }

    closeTrays() {
        this.foodTray.close();
    }

    /** Una scheda per cibo: icona, due barrette (quanto sazia e quanto rallegra), gusto scoperto. */
    buildFoodTray() {
        const list = Object.entries(FOODS);
        const maxHunger = Math.max(...list.map(([, f]) => f.hunger));
        const maxHappy = Math.max(...list.map(([, f]) => f.happy));
        this.foodTray = new Tray("food-tray", this.foodButton, (key) => this.selectFood(key));
        list.forEach(([key, f], i) => {
            this.foodTray.add(key, `${FOOD_ICONS[key]}<span>${f.label}</span>
                <span class="grid w-[70%] gap-[3px] flat:hidden" aria-hidden="true">
                    <i class="${METER}"><i class="block h-full rounded-full bg-peach" style="width:${(100 * f.hunger) / maxHunger}%"></i></i>
                    <i class="${METER}"><i class="block h-full rounded-full bg-pink" style="width:${(100 * f.happy) / maxHappy}%"></i></i>
                </span>
                <span data-tag></span><kbd class="absolute top-1 left-2 font-sans text-[0.6rem] text-soft" aria-hidden="true">${i + 1}</kbd>`, {
                role: "menuitemradio", title: f.text, "aria-keyshortcuts": i + 1,
                "aria-label": `${f.label}: sazietà più ${f.hunger}, felicità più ${f.happy}. ${f.text}`,
            });
        });
    }

    renderFoods() {
        const s = this.world.game.state;
        for (const b of this.foodTray.items) {
            const { key } = b.dataset;
            const taste = s.knownFav && s.favorite === key ? "fav" : s.knownDis && s.disliked === key ? "dis" : "";
            const tag = b.querySelector("[data-tag]");
            b.setAttribute("aria-checked", String(key === this.food));
            tag.textContent = { fav: "♥ preferito", dis: "non gli piace" }[taste] ?? "";
            tag.className = `min-h-[1em] text-[0.65rem] font-bold flat:hidden ${TAG_COLORS[taste]}`;
        }
        this.foodButton.querySelector("[data-label]").textContent = FOODS[this.food].label;
        this.foodButton.querySelector("svg").outerHTML = FOOD_ICONS[this.food];
    }

    /** Sceglie un cibo e ne lascia cadere uno davanti ad Axl. */
    selectFood(kind) {
        this.food = kind;
        try {
            localStorage.setItem(FOOD_KEY, kind);
        } catch { /* archiviazione non disponibile */ }
        this.world.sound.unlock();
        this.renderFoods();
        this.closeTrays();
        this.world.interactions.feedInFront(kind);
    }

    // --- Dialoghi e audio ----------------------------------------------------------------
    openDialog(id) {
        this.closeTrays();
        for (const d of this.dialogs) d.close();
        if (id === "album") this.world.game.renderAlbum();
        else this.world.game.renderGoals();
        this.dialogs.find((d) => d.id === id).showModal();
    }

    bindDialogs() {
        const { sound } = this.world;
        for (const d of this.dialogs) {
            d.addEventListener("click", (e) => {
                if (e.target === d) d.close(); // clic sullo sfondo
            });
            d.addEventListener("close", () => sound.unlock());
        }
    }

    /** Microfono: Axl sente la musica che c'è in giro. */
    async toggleListen() {
        const { game, listener } = this.world;
        const result = await listener.toggle();
        const on = result === "on";
        const button = document.getElementById("btn-listen");
        button.setAttribute("aria-pressed", String(on));
        button.querySelector("[data-label]").textContent = on ? "In ascolto" : "Ascolta";
        if (on) game.toast("Axl ti ascolta", "Metti della musica vicino al microfono: ballerà a tempo.", "music");
        if (result === "denied") game.toast("Microfono non disponibile", "Consenti il microfono nel browser per fargli sentire la musica.");
    }

    renderMute() {
        const { muted } = this.world.sound;
        this.muteButton.setAttribute("aria-pressed", String(!muted));
        this.muteButton.title = muted ? "Riattiva l'audio (M)" : "Togli l'audio (M)";
    }

    /** Luci e Disco sono rosa finché sono accesi, chiunque li abbia accesi (anche la sera, da sole). */
    renderSwitches() {
        this.frontButton.hidden = !this.world.view.turned;
        const { env, sound } = this.world;
        for (const [id, on] of [["btn-lights", env.lightsAreOn], ["btn-music", sound.musicOn]]) {
            const button = document.getElementById(id);
            if (button.ariaPressed !== String(on)) button.ariaPressed = String(on);
        }
    }
}
