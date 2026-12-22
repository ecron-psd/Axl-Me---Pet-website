// Stato del gioco: bisogni, esperienza, livelli, morph sbloccati, traguardi e interfaccia.
import { MORPHS } from "./textures.js";

const SAVE_KEY = "axo-save-v1";
const HUNGER_DECAY = 1 / 40; // punti al secondo
const HAPPY_DECAY = 1 / 30;

export const ACHIEVEMENTS = {
    primo_pasto: { title: "Primo pasto", text: "Mochi ha mangiato il suo primo verme." },
    ghiottone: { title: "Buona forchetta", text: "25 vermi mangiati." },
    coccolone: { title: "Coccolone", text: "15 carezze ricevute." },
    perle: { title: "Cercatore di perle", text: "5 bolle dorate scoppiate." },
    riflessi: { title: "Riflessi fulminei", text: "10 punti in una sfida." },
    crescita: { title: "Cresce in fretta", text: "Raggiunto il livello 5." },
    collezione: { title: "Collezionista", text: "Tutti i morph sbloccati." },
};

const xpForLevel = (level) => 60 + level * 40;

function defaultState() {
    return {
        xp: 0, level: 1, hunger: 70, happiness: 70,
        morph: "leucistico", unlocked: ["leucistico"],
        best: 0, eaten: 0, pets: 0, pearls: 0,
        achievements: [], lastSeen: Date.now(), seenHelp: false,
    };
}

export class Game {
    constructor(sound) {
        this.sound = sound;
        this.state = this.load();
        this.el = Object.fromEntries(
            ["level", "xp-bar", "xp-text", "mood", "hunger-bar", "happy-bar", "hunger-val", "happy-val",
                "toasts", "fx", "challenge-hud", "ch-time", "ch-score", "ch-combo", "morph-grid",
                "achievement-list", "best-score"].map((id) => [id, document.getElementById(id)]),
        );
        this.listeners = {};
        this.saveTimer = 0;
        this.render();
    }

    on(event, fn) {
        (this.listeners[event] ||= []).push(fn);
    }

    emit(event, data) {
        (this.listeners[event] || []).forEach((fn) => fn(data));
    }

    load() {
        let s = defaultState();
        try {
            const raw = localStorage.getItem(SAVE_KEY);
            if (raw) s = { ...s, ...JSON.parse(raw) };
        } catch { /* salvataggio non leggibile: si riparte */ }
        // Il tempo passa anche a pagina chiusa (al massimo un giorno, senza scendere sotto 10).
        const away = Math.min(86400, Math.max(0, (Date.now() - s.lastSeen) / 1000));
        s.hunger = Math.max(Math.min(s.hunger, 10), s.hunger - away * HUNGER_DECAY);
        s.happiness = Math.max(Math.min(s.happiness, 10), s.happiness - away * HAPPY_DECAY);
        if (!MORPHS[s.morph]) s.morph = "leucistico";
        return s;
    }

    save() {
        this.state.lastSeen = Date.now();
        try {
            localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
        } catch { /* archiviazione non disponibile */ }
    }

    reset() {
        this.state = defaultState();
        this.state.seenHelp = true;
        this.save();
        this.render();
        this.emit("morph", this.state.morph);
    }

    get mood() {
        const { hunger, happiness } = this.state;
        if (hunger < 20) return { key: "hungry", text: "Ha fame" };
        if (happiness < 20) return { key: "sad", text: "Si sente solo" };
        if (hunger > 85 && happiness > 85) return { key: "ecstatic", text: "Al settimo cielo" };
        if (happiness > 60) return { key: "happy", text: "Felice" };
        if (hunger < 45) return { key: "peckish", text: "Ha un languorino" };
        return { key: "calm", text: "Rilassato" };
    }

    get isFull() {
        return this.state.hunger >= 97;
    }

    tick(dt, paused) {
        if (!paused) {
            this.state.hunger = Math.max(0, this.state.hunger - dt * HUNGER_DECAY);
            this.state.happiness = Math.max(0, this.state.happiness - dt * HAPPY_DECAY);
        }
        this.saveTimer += dt;
        if (this.saveTimer > 5) {
            this.saveTimer = 0;
            this.save();
            this.render();
        }
    }

    addXP(amount, screen) {
        const s = this.state;
        s.xp += amount;
        if (screen) this.floatText(screen, `+${amount} XP`, "xp");
        while (s.xp >= xpForLevel(s.level)) {
            s.xp -= xpForLevel(s.level);
            s.level++;
            this.sound.chime();
            this.toast(`Livello ${s.level}!`, "Mochi sta crescendo.", "level");
            for (const [key, m] of Object.entries(MORPHS)) {
                if (m.level <= s.level && !s.unlocked.includes(key)) {
                    s.unlocked.push(key);
                    this.toast("Nuovo morph", `${m.label} sbloccato nell'album.`, "unlock");
                }
            }
            if (s.level >= 5) this.unlock("crescita");
            if (s.unlocked.length === Object.keys(MORPHS).length) this.unlock("collezione");
            this.emit("levelup", s.level);
        }
        this.render();
    }

    changeNeed(key, delta) {
        this.state[key] = Math.max(0, Math.min(100, this.state[key] + delta));
        this.render();
    }

    ate(screen, { snack = false } = {}) {
        this.state.eaten++;
        this.changeNeed("hunger", snack ? 6 : 14);
        this.changeNeed("happiness", 3);
        this.addXP(snack ? 4 : 8, screen);
        this.unlock("primo_pasto");
        if (this.state.eaten >= 25) this.unlock("ghiottone");
    }

    petted(screen) {
        this.state.pets++;
        this.changeNeed("happiness", 5);
        this.addXP(3);
        this.floatText(screen, "♥", "heart");
        if (this.state.pets >= 15) this.unlock("coccolone");
    }

    pearl(screen) {
        this.state.pearls++;
        this.addXP(15, screen);
        this.changeNeed("happiness", 4);
        if (this.state.pearls >= 5) this.unlock("perle");
    }

    challengeEnded(score) {
        const record = score > this.state.best;
        if (record) this.state.best = score;
        if (score >= 10) this.unlock("riflessi");
        this.addXP(score * 5);
        this.changeNeed("happiness", Math.min(20, score * 2));
        this.save();
        this.render();
        return record;
    }

    unlock(id) {
        if (this.state.achievements.includes(id)) return;
        this.state.achievements.push(id);
        const a = ACHIEVEMENTS[id];
        this.sound.chime();
        this.toast(`Traguardo: ${a.title}`, a.text, "achievement");
        this.save();
    }

    setMorph(key) {
        if (!this.state.unlocked.includes(key)) return;
        this.state.morph = key;
        this.save();
        this.render();
        this.emit("morph", key);
    }

    // --- Interfaccia ---

    render() {
        const s = this.state;
        const e = this.el;
        e.level.textContent = `Lv ${s.level}`;
        const need = xpForLevel(s.level);
        e["xp-bar"].style.transform = `scaleX(${s.xp / need})`;
        e["xp-text"].textContent = `${Math.floor(s.xp)} / ${need} XP`;
        e.mood.textContent = this.mood.text;
        e.mood.dataset.mood = this.mood.key;
        e["hunger-bar"].style.transform = `scaleX(${s.hunger / 100})`;
        e["happy-bar"].style.transform = `scaleX(${s.happiness / 100})`;
        e["hunger-bar"].parentElement.dataset.low = s.hunger < 25;
        e["happy-bar"].parentElement.dataset.low = s.happiness < 25;
        e["hunger-val"].textContent = Math.round(s.hunger);
        e["happy-val"].textContent = Math.round(s.happiness);
        e["best-score"].textContent = s.best;
    }

    renderAlbum() {
        const s = this.state;
        this.el["morph-grid"].replaceChildren(...Object.entries(MORPHS).map(([key, m]) => {
            const locked = !s.unlocked.includes(key);
            const b = document.createElement("button");
            b.type = "button";
            b.className = "morph";
            b.disabled = locked;
            b.setAttribute("aria-pressed", String(s.morph === key));
            b.style.setProperty("--a", m.base);
            b.style.setProperty("--b", m.gill);
            b.innerHTML = `<span class="swatch" aria-hidden="true"></span>
                <span class="morph-name">${m.label}</span>
                <span class="morph-meta">${locked ? `Livello ${m.level}` : s.morph === key ? "In uso" : "Disponibile"}</span>`;
            b.addEventListener("click", () => {
                this.setMorph(key);
                this.renderAlbum();
            });
            return b;
        }));
        this.el["achievement-list"].replaceChildren(...Object.entries(ACHIEVEMENTS).map(([id, a]) => {
            const li = document.createElement("li");
            const done = s.achievements.includes(id);
            li.className = done ? "done" : "";
            li.innerHTML = `<strong>${a.title}</strong><span>${a.text}</span>`;
            li.setAttribute("aria-label", `${a.title}: ${done ? "ottenuto" : "da ottenere"}`);
            return li;
        }));
    }

    toast(title, text, kind = "") {
        const t = document.createElement("div");
        t.className = `toast ${kind}`;
        t.innerHTML = `<strong></strong><span></span>`;
        t.firstChild.textContent = title;
        t.lastChild.textContent = text;
        this.el.toasts.append(t);
        while (this.el.toasts.children.length > 3) this.el.toasts.firstChild.remove();
        setTimeout(() => t.classList.add("out"), 3200);
        setTimeout(() => t.remove(), 3700);
    }

    floatText(screen, text, kind) {
        if (!screen) return;
        const s = document.createElement("span");
        s.className = `float ${kind}`;
        s.textContent = text;
        s.style.left = `${screen.x}px`;
        s.style.top = `${screen.y}px`;
        s.style.setProperty("--drift", `${(Math.random() - 0.5) * 60}px`);
        this.el.fx.append(s);
        setTimeout(() => s.remove(), 1400);
    }

    showChallenge(on) {
        this.el["challenge-hud"].hidden = !on;
        document.body.classList.toggle("in-challenge", on);
    }

    updateChallenge(time, score, combo) {
        this.el["ch-time"].textContent = Math.ceil(time);
        this.el["ch-score"].textContent = score;
        this.el["ch-combo"].textContent = combo > 1 ? `combo ×${combo}` : "";
    }
}
