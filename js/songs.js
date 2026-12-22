// I dischi del giradischi: solo brani liberi da copyright.
// Le composizioni classiche sono di pubblico dominio (autori morti da oltre 70 anni) e
// vengono suonate nota per nota da un pianoforte sintetizzato (piano.js): nessuna registrazione, quindi
// nessun diritto su un'esecuzione. "Soggiorno Soul" è un brano originale generativo.
//
// Notazione: "NOTA:durata" in passi (es. "E5:2"), "r:2" pausa, accordi con "+" ("C4+E4+G4:4").
// stepsPerBeat: quanti passi per battito; bpm: battiti al minuto; dance: tempo del ballo di Axl.
// Ogni nota ha una forza (velocity): canto in primo piano, basso e accordi più leggeri.
// pedal: le note restano legate, come con il pedale abbassato.

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "C#4" → numero MIDI. */
function midiOf(name) {
    const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
    if (!m) throw new Error(`Nota non valida: ${name}`);
    return 12 * (Number(m[3]) + 1) + NOTE[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
}

/** Aggiunge agli eventi una sequenza di note; restituisce il passo finale. */
function seq(events, str, velocity, start = 0) {
    let step = start;
    for (const tok of str.split(/\s+/)) {
        if (!tok || tok === "|") continue;
        const [n, d] = tok.split(":");
        const dur = Number(d);
        if (n !== "r") events.push({ step, notes: n.split("+").map(midiOf), dur, velocity });
        step += dur;
    }
    return step;
}

/** Accompagnamento "um-pa": basso sul tempo forte, accordo sul debole. */
function oompah(events, bars, barSteps, chords) {
    bars.forEach((name, i) => {
        const c = chords[name];
        const s = i * barSteps;
        const half = barSteps / 2;
        const q = barSteps / 4;
        events.push({ step: s, notes: [c.root], dur: q, velocity: 0.55 });
        events.push({ step: s + q, notes: c.chord, dur: q, velocity: 0.36 });
        events.push({ step: s + half, notes: [c.fifth], dur: q, velocity: 0.55 });
        events.push({ step: s + half + q, notes: c.chord, dur: q, velocity: 0.36 });
    });
}

function build(song, fill) {
    const events = [];
    fill(events);
    song.byStep = new Map();
    song.notes = events.flatMap((e) => e.notes);
    for (const e of events) {
        const k = e.step % song.loop;
        if (!song.byStep.has(k)) song.byStep.set(k, []);
        song.byStep.get(k).push(e);
    }
    return song;
}

const MELODY = 0.8;
const C = (...n) => n.map(midiOf);

// Balli adatti al brano (vedi DANCES in poses.js).
const LIVELY = ["sway", "twist", "bounce", "spin", "wave"];
const GENTLE = ["waltz", "sway"];

// --- The Entertainer (Scott Joplin, 1902) — 2/4, sedicesimi --------------------------
const entertainer = build({
    id: "entertainer", title: "The Entertainer", author: "Scott Joplin", year: 1902, license: "pubblico dominio",
    bpm: 76, stepsPerBeat: 4, loop: 13 * 8, repeats: 2, dance: 76, label: "#2448d0", dances: LIVELY,
}, (ev) => {
    seq(ev, `r:6 D4:1 D#4:1
        E4:1 C5:2 E4:1 C5:2 E4:1 C5:4 C5:1 D5:1 D#5:1 E5:1 C5:1
        D5:1 E5:2 B4:1 D5:2 C5:6 r:2 D4:1 D#4:1
        E4:1 C5:2 E4:1 C5:2 E4:1 C5:7 A4:1 G4:1
        F#4:1 A4:1 C5:1 E5:2 D5:1 C5:1 A4:1 D5:6 D4:1 D#4:1
        E4:1 C5:2 E4:1 C5:2 E4:1 C5:4 C5:1 D5:1 D#5:1 E5:1 C5:1
        D5:1 E5:2 B4:1 D5:2 C5:6 r:4`, MELODY);
    oompah(ev, ["G7", "C", "C", "G7", "C", "C", "C", "D7", "G7", "C", "C", "G7", "C"], 8, {
        C: { root: midiOf("C3"), fifth: midiOf("G2"), chord: C("E4", "G4", "C5") },
        G7: { root: midiOf("G2"), fifth: midiOf("D3"), chord: C("F4", "G4", "B4") },
        D7: { root: midiOf("D3"), fifth: midiOf("A2"), chord: C("F#4", "A4", "C5") },
    });
});

// --- Inno alla gioia (Ludwig van Beethoven, 1824) — 4/4, sedicesimi ---------------------
const ode = build({
    id: "ode", title: "Inno alla gioia", author: "Ludwig van Beethoven", year: 1824, license: "pubblico dominio",
    bpm: 108, stepsPerBeat: 4, loop: 16 * 16, repeats: 1, dance: 108, label: "#ffc21f", dances: LIVELY,
}, (ev) => {
    const a = "E5:4 E5:4 F5:4 G5:4 G5:4 F5:4 E5:4 D5:4 C5:4 C5:4 D5:4 E5:4";
    seq(ev, `${a} E5:6 D5:2 D5:8
        ${a} D5:6 C5:2 C5:8
        D5:4 D5:4 E5:4 C5:4 D5:4 E5:2 F5:2 E5:4 C5:4 D5:4 E5:2 F5:2 E5:4 D5:4 C5:4 D5:4 G4:8
        ${a} D5:6 C5:2 C5:8`, MELODY);
    oompah(ev, ["C", "G", "C", "G", "C", "G", "C", "C", "G", "C", "G", "G", "C", "G", "C", "C"], 16, {
        C: { root: midiOf("C3"), fifth: midiOf("G2"), chord: C("E4", "G4", "C5") },
        G: { root: midiOf("G2"), fifth: midiOf("D3"), chord: C("D4", "G4", "B4") },
    });
});

// --- Per Elisa (Ludwig van Beethoven, 1810 circa) — 3/8, sedicesimi -----------------------
const elise = build({
    id: "elise", title: "Per Elisa", author: "Ludwig van Beethoven", year: 1810, license: "pubblico dominio",
    bpm: 130, stepsPerBeat: 2, loop: 8 * 6, repeats: 3, dance: 65, label: "#d6227a", dances: GENTLE, pedal: true,
}, (ev) => {
    seq(ev, `E5:1 D#5:1 E5:1 B4:1 D5:1 C5:1 | A4:2 r:1 C4:1 E4:1 A4:1 | B4:2 r:1 E4:1 G#4:1 B4:1 | C5:2 r:1 E4:1 E5:1 D#5:1
        E5:1 D#5:1 E5:1 B4:1 D5:1 C5:1 | A4:2 r:1 C4:1 E4:1 A4:1 | B4:2 r:1 E4:1 C5:1 B4:1 | A4:4 E5:1 D#5:1`, MELODY);
    seq(ev, `r:6 | A2:1 E3:1 A3:1 r:3 | E2:1 E3:1 G#3:1 r:3 | A2:1 E3:1 A3:1 r:3
        r:6 | A2:1 E3:1 A3:1 r:3 | E2:1 E3:1 G#3:1 r:3 | A2:1 E3:1 A3:1 r:3`, 0.48);
});

// --- Gymnopédie n. 1 (Erik Satie, 1888) — 3/4, un passo = una semiminima ------------------
const gymno = build({
    id: "gymnopedie", title: "Gymnopédie n. 1", author: "Erik Satie", year: 1888, license: "pubblico dominio",
    bpm: 72, stepsPerBeat: 1, loop: 12 * 3, repeats: 2, dance: 36, label: "#5fa36a", dances: GENTLE, pedal: true,
}, (ev) => {
    for (let b = 0; b < 12; b++) {
        const odd = b % 2 === 1;
        seq(ev, odd ? "D2:1 A3+C#4+F#4:2" : "G2:1 B3+D4+F#4:2", odd ? 0.36 : 0.42, b * 3);
    }
    seq(ev, `r:12 | r:1 F#5:1 A5:1 | G5:1 F#5:1 C#5:1 | B4:1 C#5:1 D5:1 | A4:3 | F#4:12`, 0.62);
});

// --- Soggiorno Soul (originale, generativo) ----------------------------------------------
const soul = {
    id: "soul", title: "Soggiorno Soul", author: "brano originale del gioco", year: 2026, license: "libero",
    bpm: 100, stepsPerBeat: 4, loop: 64, repeats: 8, dance: 100, label: "#ff7a1a", dances: LIVELY, generative: true,
};

export const SONGS = [soul, entertainer, ode, elise, gymno];
