// Gira nel thread audio: ogni 1/50 di secondo comunica quanto sono forti bassi, medi e alti.
// Qui il tempo è esatto anche quando la pagina è impegnata a disegnare.
const RATE = 50;
const CUTS = [160, 2200]; // Hz: confine bassi/medi e medi/alti

class BandMeter extends AudioWorkletProcessor {
    constructor() {
        super();
        this.smooth = CUTS.map((hz) => 1 - Math.exp((-2 * Math.PI * hz) / sampleRate));
        this.low = [0, 0];
        this.sums = [0, 0, 0];
        this.count = 0;
        this.size = Math.round(sampleRate / RATE);
    }

    process([input]) {
        const samples = input[0];
        if (!samples) return true;
        const { low, sums, smooth } = this;
        for (const v of samples) {
            for (let i = 0; i < 2; i++) low[i] += (v - low[i]) * smooth[i];
            sums[0] += low[0] ** 2;
            sums[1] += (low[1] - low[0]) ** 2;
            sums[2] += (v - low[1]) ** 2;
            if (++this.count < this.size) continue;
            this.port.postMessage(sums.map((s) => Math.sqrt(s / this.size)));
            sums.fill(0);
            this.count = 0;
        }
        return true;
    }
}
registerProcessor("band-meter", BandMeter);
