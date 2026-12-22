// Effetti sonori sintetizzati con Web Audio: nessun file da scaricare.
export class Sound {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.ambient = null;
        try {
            this.muted = localStorage.getItem("axo-muted") === "1";
        } catch {
            this.muted = false;
        }
    }

    /** Va chiamato dentro un gesto dell'utente (clic, tocco, tasto). */
    unlock() {
        if (this.ctx) {
            if (this.ctx.state === "suspended") this.ctx.resume();
            return;
        }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.7;
        this.master.connect(this.ctx.destination);
        this.startAmbient();
    }

    setMuted(muted) {
        this.muted = muted;
        try {
            localStorage.setItem("axo-muted", muted ? "1" : "0");
        } catch { /* archiviazione non disponibile */ }
        if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.05);
    }

    startAmbient() {
        // Rumore marrone filtrato: il ronzio ovattato dell'acquario.
        const ctx = this.ctx;
        const len = ctx.sampleRate * 4;
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
            last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
            d[i] = last * 3.5;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 420;
        const g = ctx.createGain();
        g.gain.value = 0.09;
        src.connect(lp).connect(g).connect(this.master);
        src.start();
        this.ambient = src;
    }

    tone({ type = "sine", from = 440, to = from, dur = 0.2, gain = 0.3, delay = 0, q = 0 }) {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime + delay;
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(from, t);
        o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        let node = o;
        if (q) {
            const f = this.ctx.createBiquadFilter();
            f.type = "bandpass";
            f.frequency.value = from;
            f.Q.value = q;
            o.connect(f);
            node = f;
        }
        node.connect(g).connect(this.master);
        o.start(t);
        o.stop(t + dur + 0.05);
    }

    pop() {
        this.tone({ from: 900, to: 1800, dur: 0.09, gain: 0.25 });
        this.tone({ from: 300, to: 120, dur: 0.08, gain: 0.15, delay: 0.02 });
    }

    plop() {
        this.tone({ from: 520, to: 160, dur: 0.16, gain: 0.22 });
    }

    gulp() {
        this.tone({ from: 180, to: 60, dur: 0.22, gain: 0.45 });
        this.tone({ type: "triangle", from: 600, to: 260, dur: 0.12, gain: 0.12, delay: 0.05 });
    }

    boop() {
        this.tone({ type: "triangle", from: 660, to: 990, dur: 0.14, gain: 0.2 });
    }

    purr() {
        this.tone({ type: "sawtooth", from: 95, to: 80, dur: 0.35, gain: 0.08, q: 4 });
        this.tone({ type: "sine", from: 740, to: 880, dur: 0.18, gain: 0.08, delay: 0.08 });
    }

    nope() {
        this.tone({ type: "square", from: 220, to: 180, dur: 0.12, gain: 0.08 });
        this.tone({ type: "square", from: 200, to: 150, dur: 0.14, gain: 0.08, delay: 0.14 });
    }

    chime() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
            this.tone({ type: "triangle", from: f, dur: 0.5, gain: 0.18, delay: i * 0.09 }),
        );
    }

    tick() {
        this.tone({ type: "square", from: 1400, dur: 0.03, gain: 0.05 });
    }
}
