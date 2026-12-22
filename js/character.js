// Misure e colori di Axl: vivono solo qui (vedi AXOLOTL_CHARACTER.md).
// Unità: 1 = larghezza della testa. Y in alto, il personaggio guarda verso +Z,
// origine a terra al centro tra i piedi.

export const AXOLOTL = {
    // Quante unità della stanza vale 1 unità del personaggio (1 unità della stanza = 25 cm).
    scale: 1.8,
    head: { size: [1.0, 0.66, 0.74], top: 0.31, bottom: 0.35, center: [0, 1.26, 0], exponent: 2.15 },
    // Colonna: [x, y, z, raggio] dal collo al bacino, con pancia leggermente in avanti.
    spine: [[0, 1.08, -0.03, 0.15], [0, 0.93, -0.035, 0.155], [0, 0.78, -0.005, 0.2], [0, 0.52, 0.04, 0.265], [0, 0.38, 0.0, 0.225]],
    eye: { radius: 0.112, position: [0.31, 1.3] },
    mouth: { width: 0.6, y: 1.125 },
    gills: { x: 0.46, tiltBack: 15, lengths: [0.56, 0.6, 0.48], angles: [48, 12, -22], filaments: 44 },
    arm: { shoulder: [0.135, 0.85, 0.0], length: 0.42, hand: 0.12, radius: [0.092, 0.038] },
    leg: { hip: [0.15, 0.29, 0.02], length: 0.25, radius: [0.112, 0.062] },
    tail: { start: [0, 0.36, -0.06], length: 2.35, radius: [0.22, 0.012], bones: 6 /* nodi */, restPitch: [-0.52, -0.24, 0.0, 0.1, 0.22, 0.32],
        // In piedi sale a S: scende dal sedere, si alza dietro la schiena e la punta si ripiega indietro.
        standPitch: [-0.4, 0.15, 1.05, 1.75, 1.4, 0.35] },
    fin: { startY: 0.74, maxHeight: 0.31, peakAt: 0.62 },
    // Raggi di fusione tra le parti: più alti = attacchi più morbidi.
    blend: { tail: 0.17, shoulder: 0.2, neck: 0.13, leg: 0.1 },
    // Perni della gerarchia (altezze da terra).
    pivots: { hips: 0.3, chest: 0.72, neck: 1.02 },
};

/**
 * Varianti di colore (morph). Stessi token della scheda: niente macchie né texture,
 * solo sfumature. `glow` fa brillare branchie e pinna (GFP).
 */
export const MORPHS = {
    leucistico: {
        label: "Leucistico",
        skin: "#FBEFE6", belly: "#FFF7F0", blush: "#F4A6AE", gillBase: "#F29DB0", gillTip: "#E0447A",
        fin: "#E9AEBB", eye: "#2A2466", eyeGlow: "#5A4BD0", mouthLine: "#B5566A", mouthInside: "#8E2F47",
        tongue: "#F07F8C", rim: "#B9A8FF",
    },
    selvatico: {
        label: "Selvatico",
        skin: "#9C9868", belly: "#C9C39A", blush: "#B79A72", gillBase: "#8A6A5C", gillTip: "#A8485E",
        fin: "#ABA57C", eye: "#1C1B12", eyeGlow: "#6E7A3E", mouthLine: "#5E4A3A", mouthInside: "#4A2A26",
        tongue: "#D9877E", rim: "#D9E3A6",
    },
    dorato: {
        label: "Dorato albino",
        skin: "#FFE59A", belly: "#FFF4CC", blush: "#FFB491", gillBase: "#FF9F80", gillTip: "#F0604E",
        fin: "#FFD487", eye: "#B8384E", eyeGlow: "#F2858A", mouthLine: "#C0714E", mouthInside: "#8E3A2F",
        tongue: "#F58A7A", rim: "#FFE6B0",
    },
    rame: {
        label: "Rame",
        skin: "#E7AE86", belly: "#F5D3B8", blush: "#EE8E7C", gillBase: "#DC7563", gillTip: "#B83E40",
        fin: "#E8B096", eye: "#3A1E16", eyeGlow: "#A0603E", mouthLine: "#9A4E3A", mouthInside: "#7A2E2A",
        tongue: "#F0857A", rim: "#FFC9A8",
    },
    melanico: {
        label: "Melanico",
        skin: "#4A4958", belly: "#62617A", blush: "#7A6084", gillBase: "#5B4C70", gillTip: "#9256A8",
        fin: "#5A5872", eye: "#0F0E1C", eyeGlow: "#4A44A8", mouthLine: "#2A2836", mouthInside: "#2A1A2A",
        tongue: "#C07890", rim: "#9C94FF",
    },
    gfp: {
        label: "GFP fluorescente", glow: true,
        skin: "#F6EEDF", belly: "#FCF8EE", blush: "#B9EFC6", gillBase: "#7FE39A", gillTip: "#22C766",
        fin: "#A9EDBA", eye: "#1A3626", eyeGlow: "#36C877", mouthLine: "#5E9A6E", mouthInside: "#2E5A3E",
        tongue: "#F07F8C", rim: "#8CFFB0",
    },
};
