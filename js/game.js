// Stato del gioco in stile tamagotchi: bisogni che calano col tempo, emozioni che
// reagiscono agli eventi e cambiano la velocità con cui calano, sonno notturno,
// esperienza, livelli, morph e traguardi.
import { MORPHS } from "./textures.js";

const SAVE_KEY = "axo-save-v1";
// Calo di base (punti al secondo); le emozioni lo accelerano o lo rallentano.
const BASE_HUNGER = 1 / 45;
const BASE_HAPPY = 1 / 50;
const BORED_AFTER = 90; // secondi senza attenzioni

export const ACHIEVEMENTS = {
    primo_pasto: { title: "Primo pasto", text: "Mochi ha mangiato il suo primo verme." },
    ghiottone: { title: "Buona forchetta", text: "25 vermi mangiati." },
    coccolone: { title: "Coccolone", text: "15 carezze ricevute." },
    perle: { title: "Acchiappabolle", text: "5 bolle di sapone scoppiate." },
    buonanotte: { title: "Sogni d'oro", text: "Mochi si è addormentato contento." },
    stilista: { title: "Stilista", text: "Provati 3 colori diversi." },
    crescita: { title: "Cresce in fretta", text: "Raggiunto il livello 5." },
    pancia: { title: "Pancia sensibile", text: "Gli hai toccato la pancia. Prrt." },
};

// Emozioni passeggere provocate dagli eventi (durano qualche secondo).
const FEELINGS = {
    joy: "Contentissimo",
    playful: "Giocherellone",
    full: "Pancia piena",
    annoyed: "Infastidito",
    grumpy: "Brontolone, l'hai svegliato",
    morning: "Buongiorno!",
    embarrassed: "Imbarazzato",
};

const xpForLevel = (level) => 60 + level * 40;

function defaultState() {
    return {
        xp: 0, level: 1, hunger: 70, happiness: 70,
        morph: "leucistico", tried: ["leucistico"],
        eaten: 0, pets: 0, pearls: 0,
        achievements: [], lastSeen: Date.now(), seenHelp: false,
    };
}

export class Game {
    constructor(sound) {
        this.sound = sound;
        this.state = this.load();
        this.el = Object.fromEntries(
            ["level", "xp-bar", "xp-text", "mood", "hunger-bar", "happy-bar", "hunger-val", "happy-val",
                "toasts", "fx", "morph-grid", "achievement-list"].map((id) => [id, document.getElementById(id)]),
        );
        this.listeners = {};
        this.saveTimer = 0;
        this.time = 0;
        this.idle = 0; // secondi dall'ultima attenzione
        this.feeling = null; // { key, until }
        this.petTimes = [];
        this.asleep = false;
        this.night = false;
        this.lastMood = null;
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
        // Il tempo passa anche a pagina chiusa, più piano (in parte dorme), senza scendere sotto 10.
        const away = Math.min(86400, Math.max(0, (Date.now() - s.lastSeen) / 1000));
        s.hunger = Math.max(Math.min(s.hunger, 10), s.hunger - away * BASE_HUNGER * 0.6);
        s.happiness = Math.max(Math.min(s.happiness, 10), s.happiness - away * BASE_HAPPY * 0.6);
        if (!MORPHS[s.morph]) s.morph = "leucistico";
        if (!Array.isArray(s.tried)) s.tried = [s.morph];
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
        this.feeling = null;
        this.save();
        this.render();
        this.emit("morph", this.state.morph);
    }

    // --- Emozioni ---------------------------------------------------------------

    feel(key, seconds) {
        this.feeling = { key, until: this.time + seconds };
        this.updateMood();
    }

    get mood() {
        const { hunger, happiness } = this.state;
        if (this.asleep) return { key: "asleep", text: "Dorme" };
        if (this.feeling && this.feeling.until > this.time) return { key: this.feeling.key, text: FEELINGS[this.feeling.key] };
        if (hunger < 20) return { key: "hungry", text: "Ha fame" };
        if (happiness < 20) return { key: "sad", text: "Triste" };
        if (this.night) return { key: "sleepy", text: "Ha sonno" };
        if (this.idle > BORED_AFTER && happiness < 75) return { key: "bored", text: "Si annoia" };
        if (hunger > 85 && happiness > 85) return { key: "ecstatic", text: "Al settimo cielo" };
        if (happiness > 60) return { key: "happy", text: "Felice" };
        if (hunger < 45) return { key: "peckish", text: "Ha un languorino" };
        return { key: "calm", text: "Rilassato" };
    }

    updateMood() {
        const m = this.mood;
        if (m.key !== this.lastMood) {
            this.lastMood = m.key;
            this.emit("mood", m.key);
            this.render();
        }
    }

    get isFull() {
        return this.state.hunger >= 97;
    }

    /** Un'attenzione qualsiasi: azzera la noia. */
    interact() {
        this.idle = 0;
    }

    tick(dt) {
        const s = this.state;
        this.time += dt;
        this.idle += dt;
        const mood = this.mood.key;
        let h = BASE_HUNGER;
        let p = BASE_HAPPY;
        if (this.asleep) {
            // Dormendo consuma poco e, se non ha fame, si ricarica di buonumore.
            h *= 0.3;
            p = s.hunger > 25 ? -0.03 : p * 0.3;
        } else {
            if (s.hunger < 25) p *= 2.2; // la fame lo rende triste
            if (mood === "bored") p *= 1.8;
            if (mood === "annoyed" || mood === "grumpy") p *= 2.5;
            if (mood === "joy" || mood === "playful") {
                p *= 0.25; // l'allegria dura
                h *= 1.3; // e mette appetito
            }
            if (mood === "sleepy") p *= 1.3;
            if (s.happiness > 80) h *= 1.1;
        }
        s.hunger = Math.max(0, Math.min(100, s.hunger - dt * h));
        s.happiness = Math.max(0, Math.min(100, s.happiness - dt * p));
        if (this.feeling && this.feeling.until <= this.time) this.feeling = null;
        this.updateMood();

        this.saveTimer += dt;
        if (this.saveTimer > 5) {
            this.saveTimer = 0;
            this.save();
            this.render();
        }
    }

    // --- Eventi -------------------------------------------------------------------

    addXP(amount, screen) {
        const s = this.state;
        s.xp += amount;
        if (screen) this.floatText(screen, `+${amount} XP`, "xp");
        while (s.xp >= xpForLevel(s.level)) {
            s.xp -= xpForLevel(s.level);
            s.level++;
            this.sound.chime();
            this.toast(`Livello ${s.level}!`, "Mochi sta crescendo.", "level");
            if (s.level >= 5) this.unlock("crescita");
            this.emit("levelup", s.level);
        }
        this.render();
    }

    changeNeed(key, delta) {
        this.state[key] = Math.max(0, Math.min(100, this.state[key] + delta));
        this.render();
    }

    ate(screen) {
        const wasHungry = this.state.hunger < 45;
        this.interact();
        this.state.eaten++;
        this.changeNeed("hunger", 14);
        this.changeNeed("happiness", wasHungry ? 7 : 3);
        this.addXP(8, screen);
        if (this.state.hunger > 90) this.feel("full", 6);
        else if (wasHungry) this.feel("joy", 6);
        this.unlock("primo_pasto");
        if (this.state.eaten >= 25) this.unlock("ghiottone");
    }

    /** Cibo offerto quando è già sazio. */
    refused() {
        this.interact();
        this.changeNeed("happiness", -2);
        this.feel("annoyed", 3);
    }

    /** Carezza: fa piacere, ma troppe di fila lo infastidiscono. Restituisce false se non gradita. */
    petted(screen) {
        this.interact();
        this.petTimes = this.petTimes.filter((t) => this.time - t < 6);
        this.petTimes.push(this.time);
        if (this.petTimes.length > 7) {
            this.changeNeed("happiness", -3);
            this.feel("annoyed", 5);
            this.floatText(screen, "uff", "nope");
            return false;
        }
        this.state.pets++;
        this.changeNeed("happiness", 5);
        this.addXP(3);
        this.floatText(screen, "♥", "heart");
        if (this.state.pets >= 15) this.unlock("coccolone");
        if (this.state.happiness > 80) this.feel("joy", 4);
        return true;
    }

    booped() {
        this.interact();
        this.changeNeed("happiness", 1);
        this.feel("playful", 4);
    }

    /** Pancia toccata: scappa una pernacchietta. Un po' di vergogna, ma ride. */
    farted(screen, word = "prrt!") {
        this.interact();
        this.changeNeed("happiness", 2);
        this.feel("embarrassed", 4);
        this.floatText(screen, word, "fart");
        this.unlock("pancia");
    }

    pearl(screen) {
        this.interact();
        this.state.pearls++;
        this.addXP(15, screen);
        this.changeNeed("happiness", 4);
        this.feel("playful", 6);
        if (this.state.pearls >= 5) this.unlock("perle");
    }

    fellAsleep() {
        this.asleep = true;
        this.feeling = null;
        if (this.state.happiness > 60) this.unlock("buonanotte");
        this.updateMood();
    }

    /** Svegliato: di notte da qualcuno (brontola), oppure al mattino da solo (di buonumore). */
    wokeUp(byUser) {
        this.asleep = false;
        if (byUser) {
            this.changeNeed("happiness", -6);
            this.feel("grumpy", 6);
        } else {
            this.changeNeed("happiness", 6);
            this.feel("morning", 5);
        }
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
        if (!MORPHS[key] || key === this.state.morph) return;
        const s = this.state;
        s.morph = key;
        if (!s.tried.includes(key)) s.tried.push(key);
        if (s.tried.length >= 3) this.unlock("stilista");
        this.interact();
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
        const mood = this.mood;
        e.mood.textContent = mood.text;
        e.mood.dataset.mood = mood.key;
        e["hunger-bar"].style.transform = `scaleX(${s.hunger / 100})`;
        e["happy-bar"].style.transform = `scaleX(${s.happiness / 100})`;
        e["hunger-bar"].parentElement.dataset.low = s.hunger < 25;
        e["happy-bar"].parentElement.dataset.low = s.happiness < 25;
        e["hunger-val"].textContent = Math.round(s.hunger);
        e["happy-val"].textContent = Math.round(s.happiness);
    }

    renderAlbum() {
        const s = this.state;
        this.el["morph-grid"].replaceChildren(...Object.entries(MORPHS).map(([key, m]) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "morph";
            b.setAttribute("aria-pressed", String(s.morph === key));
            b.style.setProperty("--a", m.base);
            b.style.setProperty("--b", m.gill);
            b.innerHTML = `<span class="swatch" aria-hidden="true"></span>
                <span class="morph-name">${m.label}</span>
                <span class="morph-meta">${s.morph === key ? "In uso" : "Disponibile"}</span>`;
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
}
