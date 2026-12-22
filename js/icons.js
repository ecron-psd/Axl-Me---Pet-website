// Icone a colori dei cibi (SVG 24×24) per il selettore e il pulsante del dock.
// Stile: forme piene con contorno scuro morbido, come le manine del cursore.
const L = "#3a1f17";

/** Tratto doppio: contorno scuro sotto, colore sopra (linee "gommose"). */
const rope = (d, color, w = 3.4) =>
    `<path d="${d}" fill="none" stroke="${L}" stroke-width="${w + 2}" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const svg = (body) => `<svg viewBox="0 0 24 24" aria-hidden="true" class="size-[30px]">${body}</svg>`;

export const FOOD_ICONS = {
    verme: svg(rope("M4 15c2.4-4 4.6 1.6 7.2-1.6S15.8 9.4 19.6 12", "#ef6a70") +
        `<circle cx="19.4" cy="11.6" r=".9" fill="${L}"/>`),
    gamberetto: svg(rope("M17.4 7.2a6 6 0 1 0-1.2 9.6", "#ff8a5c", 3.8) +
        `<path d="M16.2 16.8l3.4 2.2-.4-3.6z" fill="#ff7048" stroke="${L}" stroke-width="1.2" stroke-linejoin="round"/>` +
        `<path d="M17.4 7.2l3.2-2.6M17.6 7.6l3.6-.4" stroke="${L}" stroke-width="1" stroke-linecap="round"/>` +
        `<circle cx="15.6" cy="7.4" r=".9" fill="${L}"/>`),
    pesciolino: svg(`<path d="M3.5 12c2.6-4.6 9.2-5.4 13-.2-3.8 5.2-10.4 4.4-13 .2z" fill="#5aa9e6" stroke="${L}" stroke-width="1.3" stroke-linejoin="round"/>` +
        `<path d="M16.4 11.8l4.4-3.4v7z" fill="#3f86c9" stroke="${L}" stroke-width="1.3" stroke-linejoin="round"/>` +
        `<path d="M6 13.4c2.6 1.6 6 1.6 8.8-.2" fill="none" stroke="#bfe3ff" stroke-width="1.2" stroke-linecap="round"/>` +
        `<circle cx="7.4" cy="10.8" r="1.1" fill="${L}"/><circle cx="7.1" cy="10.5" r=".35" fill="#fff"/>`),
    crocchetta: svg([[8, 14.6], [15.6, 15.4], [11.8, 8.6]].map(([x, y]) =>
        `<circle cx="${x}" cy="${y}" r="3.4" fill="#c58a46" stroke="${L}" stroke-width="1.3"/>` +
        `<circle cx="${x - 1}" cy="${y - 0.8}" r=".7" fill="#8a5426"/>`).join("")),
    fragola: svg(`<path d="M12 21c-4.4-2.2-7-6.6-6.4-10.4 1.8-1.6 4.2-1.8 6.4-.6 2.2-1.2 4.6-1 6.4.6.6 3.8-2 8.2-6.4 10.4z" fill="#e0283a" stroke="${L}" stroke-width="1.3" stroke-linejoin="round"/>` +
        `<path d="M8.4 6.6l3.6 3 3.6-3M12 9.6V4.4" fill="none" stroke="#3f9a3a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` +
        [[9.4, 13], [12.6, 12.6], [14.6, 14.8], [10.8, 16.2], [12.8, 18.2]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".55" fill="#ffe07a"/>`).join("")),
    mirtilli: svg([[8.2, 15], [15.6, 14.4], [11.8, 8.8]].map(([x, y]) =>
        `<circle cx="${x}" cy="${y}" r="3.7" fill="#4a5bd0" stroke="${L}" stroke-width="1.3"/>` +
        `<path d="M${x - 0.9} ${y - 2.4}l.9 .9.9-.9" fill="none" stroke="#1e2560" stroke-width=".9" stroke-linecap="round"/>` +
        `<circle cx="${x - 1.3}" cy="${y - 0.4}" r=".6" fill="#b4c0ff" opacity=".8"/>`).join("")),
};
