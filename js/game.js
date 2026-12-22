// Stato del gioco in stile tamagotchi: sazietà e felicità che calano col tempo,
// stati d'animo positivi e negativi (ognuno con la sua cura), cibi con gusti personali,
// orologio di gioco con giorni che passano, esperienza, livelli, aspetto e traguardi.
import { MORPHS } from "./character.js";
import { COSTUME_LIST, isCostume } from "./costumes.js";

const SAVE_KEY = "axo-save-v1";

// Calo di base (punti al secondo); gli stati d'animo lo accelerano o lo rallentano.
const BASE_HUNGER = 1 / 30;
const NIGHT_HUNGER = 2.8; // sazietà persa per ogni ora di sonno: circa 25 in una notte
const NIGHT_FLOOR = 5; // dormendo non arriva mai a zero
const BASE_HAPPY = 1 / 50;
const BORED_RATE = 0.7; // noia al secondo, quando nessuno gioca con lui

// Orologio di gioco: un giorno dura DAY_MINUTES minuti reali; mentre dorme il tempo corre più veloce.
const DAY_MINUTES = 24;
export const SLEEP_SPEEDUP = 8;
export const HOURS_PER_SECOND = 24 / (DAY_MINUTES * 60);
const BEDTIME = 21.5; // da qui ha sonno
export const LATE = 23.5; // da qui crolla da solo
export const WAKE = 7;

export const FOODS = {
    verme: { label: "Verme", hunger: 16, happy: 3, xp: 8, text: "Il classico: nutriente e saporito." },
    gamberetto: { label: "Gamberetto", hunger: 22, happy: 6, xp: 12, text: "Gustoso e saziante." },
    pesciolino: { label: "Pesciolino", hunger: 25, happy: 7, xp: 12, text: "Il suo cibo naturale: sazia e mette allegria." },
    crocchetta: { label: "Crocchetta", hunger: 30, happy: 0, xp: 6, text: "Riempie tanto, ma è un po' noiosa." },
    fragola: { label: "Fragola", hunger: 6, happy: 12, xp: 10, sweet: true, text: "Un dolcetto: mette di buonumore e calma la rabbia." },
    mirtilli: { label: "Mirtilli", hunger: 9, happy: 9, xp: 8, sweet: true, text: "Dolci e leggeri: buonumore senza appesantire, calmano la rabbia." },
};

/**
 * Stati d'animo. Quelli negativi hanno una cura diversa ciascuno; il primo che si
 * verifica (in quest'ordine) è quello mostrato.
 */
export const MOODS = {
    asleep: { text: "Dorme" },
    angry: { text: "Arrabbiato", bad: true, cure: "Fallo sfogare al sacco, metti un disco o dagli una fragola" },
    bloated: { text: "Mal di pancia", bad: true, cure: "Massaggiagli la pancia" },
    hungry: { text: "Affamato", bad: true, cure: "Dagli da mangiare" },
    sad: { text: "Triste", bad: true, cure: "Accarezzalo sulla testa" },
    sleepy: { text: "Assonnato", bad: true, cure: "Spegni le luci per metterlo a nanna" },
    bored: { text: "Annoiato", bad: true, cure: "Gioca con lui: palla, pouf, sacco, xilofono, musica o bolle" },
    ecstatic: { text: "Al settimo cielo" },
    full: { text: "Sazio" },
    happy: { text: "Felice" },
    calm: { text: "Tranquillo" },
    // Emozioni passeggere, provocate dagli eventi.
    joy: { text: "Contentissimo" },
    playful: { text: "Giocherellone" },
    embarrassed: { text: "Imbarazzato" },
    morning: { text: "Buongiorno!" },
    curious: { text: "Curioso" },
    dancing: { text: "Si scatena" },
    disgusted: { text: "Bleah!" },
    relieved: { text: "Che sollievo" },
};

const ACHIEVEMENTS = {
    primo_pasto: { title: "Primo pasto", text: "Axl ha mangiato per la prima volta." },
    ghiottone: { title: "Buona forchetta", text: "25 bocconi mangiati." },
    buongustaio: { title: "Buongustaio", text: "Hai scoperto il suo cibo preferito." },
    coccolone: { title: "Coccolone", text: "15 carezze ricevute." },
    perle: { title: "Acchiappabolle", text: "5 bolle di sapone scoppiate." },
    calciatore: { title: "Calciatore", text: "5 calci alla palla." },
    trampolino: { title: "Trampolino", text: "Ha saltato sul pouf." },
    pugile: { title: "Peso piuma", text: "Una serie di pugni al sacco." },
    musicista: { title: "Musicista", text: "Ha suonato lo xilofono." },
    divano: { title: "Re del divano", text: "Si è messo comodo sul divano." },
    vanitoso: { title: "Che bello che sono", text: "Si è ammirato allo specchio." },
    dj: { title: "Ballerino", text: "Ha ballato a tempo di musica." },
    buonanotte: { title: "Sogni d'oro", text: "L'hai messo a nanna spegnendo le luci." },
    stilista: { title: "Stilista", text: "Provati 3 colori diversi." },
    guardaroba: { title: "In maschera", text: "Provati 3 travestimenti." },
    crescita: { title: "Cresce in fretta", text: "Raggiunto il livello 5." },
    pancia: { title: "Pancia sensibile", text: "Gli hai toccato la pancia. Prrt." },
};

// Classi Tailwind degli elementi creati qui.
const goalIcon = (color, body) => `<svg viewBox="0 0 24 24" class="icon absolute top-1/2 left-2.5 -translate-y-1/2 ${color}" aria-hidden="true">${body}</svg>`;
const LOCK_ICON = goalIcon("text-soft", '<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>');
const CHECK_ICON = goalIcon("text-gold", '<circle cx="12" cy="12" r="8.5"/><path d="M8.3 12.3l2.6 2.6 4.8-5.4"/>');
const GOAL = {
    done: "relative grid gap-0.5 rounded-xl bg-white/8 py-2 pr-3 pl-11 text-sm",
    locked: "relative grid gap-0.5 rounded-xl bg-black/30 py-2 pr-3 pl-11 text-sm text-soft",
};
const CHOICE = "grid grid-cols-[36px_1fr] items-center gap-x-2.5 rounded-[14px] border border-line bg-white/5 p-2.5 text-left hover:bg-white/10 aria-pressed:border-pink aria-pressed:bg-pink/14";
const TOAST = "grid animate-pop gap-0.5 rounded-[14px] border border-l-4 border-line bg-coffee px-3.5 py-2.5 transition duration-400 data-out:-translate-y-2 data-out:opacity-0";
const TOAST_COLORS = { level: "border-l-gold", achievement: "border-l-gold", unlock: "border-l-pink", music: "border-l-sky" };
const FLOAT = "absolute animate-rise font-extrabold whitespace-nowrap [text-shadow:0_2px_8px_rgb(0_0_0/0.4)]";
const FLOAT_COLORS = {
    xp: "text-gold", heart: "text-[1.8rem] text-pink", boop: "text-[1.6rem] text-white", nope: "text-sm text-[#ffd0c2]",
    zzz: "font-display text-2xl text-[#dfe6ff] [animation-duration:2.4s]", fart: "font-display text-[1.4rem] text-[#e3f0a0]",
};

const xpForLevel = (level) => 60 + level * 40;
const clamp100 = (v) => Math.max(0, Math.min(100, v));

function pickTastes() {
    const all = Object.keys(FOODS);
    const fav = all[Math.floor(Math.random() * all.length)];
    const others = all.filter((k) => k !== fav && !FOODS[k].sweet);
    return { favorite: fav, disliked: others[Math.floor(Math.random() * others.length)] };
}

function defaultState() {
    return {
        xp: 0, level: 1, hunger: 70, happiness: 70, boredom: 20, anger: 0, bloat: 0,
        morph: "leucistico", tried: ["leucistico"], costume: "nessuno", worn: [],
        eaten: 0, pets: 0, pearls: 0, kicks: 0,
        ...pickTastes(), knownFav: false, knownDis: false,
        hour: 9, day: 1, startDate: Date.now(),
        achievements: [], lastSeen: Date.now(), welcomed: false,
    };
}

export class Game {
    constructor(sound) {
        this.sound = sound;
        this.state = this.load();
        this.el = Object.fromEntries(
            ["level", "xp-bar", "xp-text", "mood", "mood-dot", "mood-cure", "hunger-bar", "happy-bar", "hunger-val", "happy-val",
                "clock", "since", "toasts", "fx", "morph-grid", "costume-grid", "achievement-list", "achievement-count"].map((id) => [id, document.getElementById(id)]),
        );
        this.listeners = {};
        this.saveTimer = 0;
        this.time = 0;
        this.calmFor = 0; // secondi dall'ultimo fastidio (la rabbia passa se lo si lascia in pace)
        this.feeling = null; // { key, until }
        this.petTimes = [];
        this.sweetTimes = [];
        this.asleep = false;
        this.music = false;
        this.lastMood = null;
        this.lastClock = "";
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
        // Il tempo passa anche a pagina chiusa: i bisogni calano più piano (senza scendere sotto 10)
        // e l'orologio di gioco va avanti.
        const away = Math.min(3 * 86400, Math.max(0, (Date.now() - s.lastSeen) / 1000));
        s.hunger = Math.max(Math.min(s.hunger, 10), s.hunger - away * BASE_HUNGER * 0.6);
        s.happiness = Math.max(Math.min(s.happiness, 10), s.happiness - away * BASE_HAPPY * 0.6);
        if (away > 600) {
            s.boredom = Math.max(s.boredom, 55);
            s.anger = 0;
            s.bloat = 0;
        }
        const hours = s.hour + away * HOURS_PER_SECOND;
        s.day += Math.floor(hours / 24);
        s.hour = hours % 24;
        if (!MORPHS[s.morph]) s.morph = "leucistico";
        if (!Array.isArray(s.tried)) s.tried = [s.morph];
        if (!isCostume(s.costume)) s.costume = "nessuno";
        if (!Array.isArray(s.worn)) s.worn = [];
        if (!s.startDate) s.startDate = Date.now(); // partite salvate prima che esistesse la data d'inizio
        if (!FOODS[s.favorite] || !FOODS[s.disliked]) Object.assign(s, pickTastes());
        return s;
    }

    save() {
        this.state.lastSeen = Date.now();
        try {
            localStorage.setItem(SAVE_KEY, JSON.stringify(this.state));
        } catch { /* archiviazione non disponibile */ }
    }

    reset() {
        const hour = this.state.hour;
        const day = this.state.day;
        this.state = defaultState();
        Object.assign(this.state, { welcomed: true, hour, day });
        this.feeling = null;
        this.save();
        this.render();
        this.emit("morph", this.state.morph);
        this.emit("costume", this.state.costume);
    }

    // --- Orologio ------------------------------------------------------------------
    get hour() {
        return this.state.hour;
    }

    /** Fa avanzare l'orologio di gioco di h ore. */
    advanceHours(h) {
        const s = this.state;
        s.hour += h;
        while (s.hour >= 24) {
            s.hour -= 24;
            s.day++;
            this.toast(`Giorno ${s.day}`, "Un nuovo giorno con Axl.", "");
        }
    }

    get isBedtime() {
        const h = this.state.hour;
        return h >= BEDTIME || h < WAKE;
    }

    // --- Stati d'animo ---------------------------------------------------------------
    feel(key, seconds) {
        this.feeling = { key, until: this.time + seconds };
        this.updateMood();
    }

    get mood() {
        const { hunger, happiness, boredom, anger, bloat } = this.state;
        const pick = (key) => ({ key, ...MOODS[key] });
        if (this.asleep) return pick("asleep");
        if (this.feeling && this.feeling.until > this.time) return pick(this.feeling.key);
        if (anger >= 40) return pick("angry");
        if (bloat >= 50) return pick("bloated");
        if (hunger < 25) return pick("hungry");
        if (happiness < 30) return pick("sad");
        if (this.isBedtime) return pick("sleepy");
        if (boredom >= 60) return pick("bored");
        if (hunger >= 92) return pick("full");
        if (hunger > 75 && happiness > 82) return pick("ecstatic");
        if (happiness > 55) return pick("happy");
        return pick("calm");
    }

    /** Lo stato di fondo, ignorando le emozioni passeggere. */
    get condition() {
        const f = this.feeling;
        this.feeling = null;
        const m = this.mood;
        this.feeling = f;
        return m;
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

    /** Un fastidio: la rabbia sale e il conto alla rovescia per calmarsi riparte. */
    annoy(amount) {
        const s = this.state;
        s.anger = clamp100(s.anger + amount);
        this.calmFor = 0;
        if (s.anger >= 40) this.feeling = null;
        this.updateMood();
    }

    tick(dt, { dancing = false } = {}) {
        const s = this.state;
        this.time += dt;
        this.calmFor += dt;
        const mood = this.mood.key;
        let h = BASE_HUNGER;
        let p = BASE_HAPPY;
        if (this.asleep) {
            // La notte dura poco (il tempo corre) ma la sazietà cala lo stesso: al mattino ha un po' di fame.
            h = s.hunger > NIGHT_FLOOR ? NIGHT_HUNGER * HOURS_PER_SECOND * SLEEP_SPEEDUP : 0;
            p = s.hunger > 25 ? -0.04 : p * 0.3;
            s.boredom = Math.max(0, s.boredom - dt * 1.2);
            s.anger = Math.max(0, s.anger - dt * 5);
            s.bloat = Math.max(0, s.bloat - dt * 1);
        } else {
            const mult = {
                hungry: 2.2, bored: 1.8, angry: 2.5, bloated: 1.6, sleepy: 1.3, sad: 1,
                happy: 0.7, ecstatic: 0.5, joy: 0.25, playful: 0.25, dancing: 0.2, relieved: 0.4,
            }[mood] ?? 1;
            p *= mult;
            if (mood === "joy" || mood === "playful" || mood === "dancing") h *= 1.3; // l'allegria mette appetito
            if (mood === "sad") h *= 0.8; // la tristezza toglie l'appetito
            // Noia: sale col tempo, scende solo giocando (o ballando).
            s.boredom = dancing ? Math.max(0, s.boredom - dt * 5) : Math.min(100, s.boredom + dt * BORED_RATE);
            // Rabbia: passa se lo si lascia in pace (6 s senza fastidi), molto più in fretta con la musica.
            const calming = (this.calmFor > 6 ? 3.5 : 0) + (this.music ? 6 : 0);
            s.anger = Math.max(0, s.anger - dt * calming);
            // Mal di pancia: si digerisce piano piano.
            s.bloat = Math.max(0, s.bloat - dt * 0.35);
            if (dancing) s.happiness = clamp100(s.happiness + dt * 0.4);
        }
        s.hunger = clamp100(s.hunger - dt * h);
        s.happiness = clamp100(s.happiness - dt * p);
        if (this.feeling && this.feeling.until <= this.time) this.feeling = null;
        this.updateMood();

        this.saveTimer += dt;
        if (this.saveTimer > 5) {
            this.saveTimer = 0;
            this.save();
            this.render();
        }
    }

    // --- Eventi ---------------------------------------------------------------------
    addXP(amount, screen) {
        const s = this.state;
        s.xp += amount;
        if (screen) this.floatText(screen, `+${amount} XP`, "xp");
        while (s.xp >= xpForLevel(s.level)) {
            s.xp -= xpForLevel(s.level);
            s.level++;
            this.sound.chime();
            this.toast(`Livello ${s.level}!`, "Axl sta crescendo.", "level");
            if (s.level >= 5) this.unlock("crescita");
            this.emit("levelup", s.level);
        }
        this.render();
    }

    changeNeed(key, delta) {
        this.state[key] = clamp100(this.state[key] + delta);
        this.render();
    }

    /**
     * Ha mangiato un boccone. Restituisce la reazione: "love" (preferito), "dislike",
     * "sweet" o "ok". Mangiare già pieno fa venire il mal di pancia.
     */
    ate(foodKey, screen) {
        const s = this.state;
        const f = FOODS[foodKey] || FOODS.verme;
        const wasHungry = s.hunger < 45;
        const wasFull = s.hunger > 82;
        s.eaten++;
        s.boredom = Math.max(0, s.boredom - 5);
        this.changeNeed("hunger", f.hunger);
        this.changeNeed("happiness", f.happy + (wasHungry ? 4 : 0));
        if (wasFull) s.bloat = clamp100(s.bloat + 30 + f.hunger);
        let reaction = "ok";
        if (foodKey === s.favorite) {
            reaction = "love";
            this.changeNeed("happiness", 10);
            if (!s.knownFav) {
                s.knownFav = true;
                this.toast("Il suo preferito!", `Axl va matto per: ${f.label.toLowerCase()}.`, "achievement");
                this.unlock("buongustaio");
            }
            this.feel("joy", 5);
        } else if (foodKey === s.disliked) {
            reaction = "dislike";
            this.changeNeed("happiness", -6);
            this.annoy(18);
            if (!s.knownDis) {
                s.knownDis = true;
                this.toast("Non gli piace", `Axl non sopporta: ${f.label.toLowerCase()}.`, "");
            }
            if (s.anger < 40) this.feel("disgusted", 3);
        } else if (f.sweet) {
            reaction = "sweet";
            s.anger = Math.max(0, s.anger - 55);
            // Troppi dolci di fila: mal di pancia.
            this.sweetTimes = this.sweetTimes.filter((t) => this.time - t < 60);
            this.sweetTimes.push(this.time);
            if (this.sweetTimes.length >= 3) s.bloat = clamp100(s.bloat + 40);
            this.feel("joy", 4);
        } else if (wasHungry) {
            this.feel("joy", 5);
        }
        this.addXP(f.xp, screen);
        if (s.hunger > 92 && reaction === "ok") this.feel("full", 5);
        this.unlock("primo_pasto");
        if (s.eaten >= 25) this.unlock("ghiottone");
        this.updateMood();
        this.render();
        return reaction;
    }

    /** Cibo offerto quando è già sazio. */
    refused() {
        this.changeNeed("happiness", -2);
        this.annoy(10);
    }

    /**
     * Carezza su una parte del corpo. Restituisce "love", "ok", "annoyed" o "tail".
     * La testa è il punto preferito; la coda non gli piace; troppe carezze lo seccano.
     */
    petted(zone, screen) {
        const s = this.state;
        if (zone === "tail") {
            this.changeNeed("happiness", -2);
            this.annoy(14);
            this.floatText(screen, "ehi!", "nope");
            return "tail";
        }
        this.petTimes = this.petTimes.filter((t) => this.time - t < 6);
        this.petTimes.push(this.time);
        if (this.petTimes.length > 8 || s.anger >= 40) {
            this.changeNeed("happiness", -2);
            this.annoy(s.anger >= 40 ? 6 : 25);
            this.floatText(screen, "uff", "nope");
            return "annoyed";
        }
        s.pets++;
        const sad = this.condition.key === "sad";
        const head = zone === "head";
        this.changeNeed("happiness", head ? (sad ? 10 : 6) : 3);
        s.boredom = Math.max(0, s.boredom - 3);
        this.addXP(head ? 3 : 2);
        this.floatText(screen, "♥", "heart");
        if (s.pets >= 15) this.unlock("coccolone");
        if (s.happiness > 80) this.feel("joy", 4);
        return head ? "love" : "ok";
    }

    booped() {
        this.changeNeed("happiness", 1);
        if (this.state.anger < 40) this.feel("playful", 4);
        else this.annoy(4);
    }

    /** Pancia toccata: scappa una pernacchietta. Se aveva mal di pancia, è la cura. */
    farted(screen, word = "prrt!") {
        const s = this.state;
        const relief = s.bloat >= 30;
        this.floatText(screen, word, "fart");
        this.unlock("pancia");
        if (relief) {
            s.bloat = Math.max(0, s.bloat - 45);
            this.changeNeed("happiness", 8);
            this.feel("relieved", 4);
        } else {
            this.changeNeed("happiness", 2);
            this.feel("embarrassed", 4);
        }
        return relief;
    }

    /** Ha giocato: kind = "ball" | "pouf" | "pearl" | "bag" | "xylo" | "sofa" | "mirror". */
    played(kind, screen) {
        const s = this.state;
        const cfg = { ball: [22, 4, 5], pouf: [35, 6, 8], pearl: [18, 4, 15], bag: [30, 6, 8], xylo: [30, 6, 8], sofa: [8, 4, 4], mirror: [15, 6, 5] }[kind] || [10, 2, 2];
        s.boredom = Math.max(0, s.boredom - cfg[0]);
        this.changeNeed("happiness", cfg[1]);
        this.addXP(cfg[2], screen);
        if (s.anger < 40) this.feel("playful", 5);
        if (kind === "ball" && ++s.kicks >= 5) this.unlock("calciatore");
        // Al sacco la rabbia si scarica.
        if (kind === "bag") s.anger = Math.max(0, s.anger - 45);
        const reward = { pouf: "trampolino", bag: "pugile", xylo: "musicista", sofa: "divano", mirror: "vanitoso" }[kind];
        if (reward) this.unlock(reward);
        if (kind === "pearl" && ++s.pearls >= 5) this.unlock("perle");
    }

    startedDancing() {
        this.unlock("dj");
        if (this.state.anger < 40) this.feel("dancing", 6);
    }

    fellAsleep(putToBed) {
        this.asleep = true;
        this.feeling = null;
        if (putToBed) {
            this.changeNeed("happiness", 4);
            this.unlock("buonanotte");
        }
        this.updateMood();
    }

    /** Svegliato: di notte da qualcuno (brontola), oppure al mattino da solo (di buonumore). */
    wokeUp(byUser) {
        this.asleep = false;
        if (byUser) {
            this.changeNeed("happiness", -6);
            this.annoy(55);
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
        if (MORPHS[key]) this.changeLook("morph", key, "tried", "stilista");
    }

    setCostume(key) {
        if (isCostume(key)) this.changeLook("costume", key, "worn", "guardaroba");
    }

    /** Cambia colore o travestimento; dopo tre diversi arriva il traguardo. */
    changeLook(field, key, history, achievement) {
        const s = this.state;
        if (s[field] === key) return;
        s[field] = key;
        if (key !== "nessuno" && !s[history].includes(key)) s[history].push(key);
        if (s[history].length >= 3) this.unlock(achievement);
        this.save();
        this.render();
        this.emit(field, key);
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
        e["mood-dot"].dataset.tone = { ecstatic: "gold", dancing: "gold", asleep: "night" }[mood.key] ?? (mood.bad ? "bad" : "good");
        e["mood-cure"].textContent = mood.cure || "";
        e["mood-cure"].hidden = !mood.cure;
        e["hunger-bar"].style.transform = `scaleX(${s.hunger / 100})`;
        e["happy-bar"].style.transform = `scaleX(${s.happiness / 100})`;
        e["hunger-bar"].parentElement.dataset.low = s.hunger < 25;
        e["happy-bar"].parentElement.dataset.low = s.happiness < 30;
        e["hunger-val"].textContent = Math.round(s.hunger);
        e["happy-val"].textContent = Math.round(s.happiness);
        const start = new Date(s.startDate).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
        e.since.textContent = `Insieme dal ${start}`;
    }

    /** "Giorno 3 · 14:20" (a passi di 10 minuti). */
    clockText(hour = this.state.hour) {
        const h = Math.floor(hour);
        const m = Math.floor(((hour - h) * 60) / 10) * 10;
        return `Giorno ${this.state.day} · ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }

    /** L'orologio vero è sulla parete; qui resta solo il testo per i lettori di schermo. */
    renderClock(hour) {
        const text = this.clockText(hour);
        if (text === this.lastClock) return;
        this.lastClock = text;
        this.el.clock.textContent = text;
    }

    renderAlbum() {
        const s = this.state;
        const colors = Object.entries(MORPHS).map(([key, m]) => ({ key, label: m.label, colors: [m.skin, m.gillTip] }));
        this.renderChoices("morph-grid", colors, s.morph, (key) => this.setMorph(key));
        this.renderChoices("costume-grid", COSTUME_LIST, s.costume, (key) => this.setCostume(key));
    }

    /** Traguardi: quelli non ancora raggiunti restano segreti, con il lucchetto. */
    renderGoals() {
        const { achievements } = this.state;
        this.el["achievement-count"].textContent = `${achievements.length} di ${Object.keys(ACHIEVEMENTS).length} sbloccati`;
        this.el["achievement-list"].replaceChildren(...Object.entries(ACHIEVEMENTS).map(([id, a]) => {
            const li = document.createElement("li");
            const done = achievements.includes(id);
            li.className = done ? GOAL.done : GOAL.locked;
            const secret = "blur-xs select-none";
            li.innerHTML = done ? `${CHECK_ICON}<strong>${a.title}</strong><span class="text-xs text-soft">${a.text}</span>`
                : `${LOCK_ICON}<strong class="${secret}" aria-hidden="true">Traguardo segreto</strong><span class="text-xs ${secret}" aria-hidden="true">Gioca con Axl per scoprirlo</span>`;
            li.setAttribute("aria-label", done ? `${a.title}, ottenuto` : "Traguardo segreto, ancora bloccato");
            return li;
        }));
    }

    /** Griglia di scelte con un campione a due colori; quella in uso è premuta. */
    renderChoices(gridId, items, current, choose) {
        this.el[gridId].replaceChildren(...items.map(({ key, label, colors }) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = CHOICE;
            b.dataset.key = key;
            b.setAttribute("aria-pressed", String(current === key));
            b.style.setProperty("--a", colors[0]);
            b.style.setProperty("--b", colors[1]);
            b.innerHTML = `<span class="row-span-2 size-9 rounded-full bg-[radial-gradient(circle_at_35%_35%,var(--a)_55%,var(--b)_56%)] shadow-[inset_0_-4px_8px_rgb(0_0_0/0.25)]" aria-hidden="true"></span>
                <span class="text-[0.85rem] font-bold">${label}</span>
                <span class="text-[0.72rem] text-soft">${current === key ? "In uso" : "Disponibile"}</span>`;
            b.addEventListener("click", () => {
                choose(key);
                this.renderAlbum();
                this.el[gridId].querySelector(`[data-key="${key}"]`).focus();
            });
            return b;
        }));
    }

    toast(title, text, kind = "") {
        const t = document.createElement("div");
        t.className = `${TOAST} ${TOAST_COLORS[kind] ?? "border-l-mint"}`;
        t.innerHTML = `<strong class="text-[0.9rem]"></strong><span class="text-[0.8rem] text-soft"></span>`;
        t.firstChild.textContent = title;
        t.lastChild.textContent = text;
        this.el.toasts.append(t);
        while (this.el.toasts.children.length > 3) this.el.toasts.firstChild.remove();
        setTimeout(() => { t.dataset.out = ""; }, 3200);
        setTimeout(() => t.remove(), 3700);
    }

    floatText(screen, text, kind) {
        if (!screen) return;
        const s = document.createElement("span");
        s.className = `${FLOAT} ${FLOAT_COLORS[kind] ?? ""}`;
        s.textContent = text;
        s.style.left = `${screen.x}px`;
        s.style.top = `${screen.y}px`;
        s.style.setProperty("--drift", `${(Math.random() - 0.5) * 60}px`);
        this.el.fx.append(s);
        s.addEventListener("animationend", () => s.remove());
    }
}
