// Cursori a manina: la mano cambia in base a quello che si può fare sotto il puntatore,
// con un piccolo distintivo che dice cosa succede (cibo scelto, carezza, luce, musica…).
// Sono SVG generati qui: ogni mano è un'unione di forme semplici con un unico contorno.

const SKIN = "#FBEFE6";
const LINE = "#3a1f17";

// Mano che indica (dito alzato): punta del dito = punto attivo.
const POINT = `
<rect x="9.5" y="1.5" width="5.2" height="17" rx="2.6"/>
<rect x="14.2" y="10.5" width="4.8" height="9" rx="2.4"/>
<rect x="18.5" y="12" width="4.6" height="8" rx="2.3"/>
<rect x="22.6" y="14" width="4.2" height="7" rx="2.1"/>
<rect x="9.5" y="15.5" width="17.3" height="13.5" rx="5.5"/>
<rect x="4" y="15" width="5" height="10.5" rx="2.5" transform="rotate(-38 6.5 20)"/>`;
const POINT_LINES = "M14.4 15.2v3M18.7 16.6v2.4M22.8 18.2v2";

// Mano aperta (carezze): centro del palmo = punto attivo.
const OPEN = `
<rect x="8.6" y="6" width="4.6" height="13" rx="2.3"/>
<rect x="12.9" y="3" width="4.6" height="15" rx="2.3"/>
<rect x="17.2" y="4" width="4.6" height="14" rx="2.3"/>
<rect x="21.4" y="7.5" width="4.2" height="11.5" rx="2.1"/>
<rect x="8.6" y="13.5" width="17" height="15" rx="6"/>
<rect x="3.5" y="13" width="5" height="11" rx="2.5" transform="rotate(-40 6 18.5)"/>`;
const OPEN_LINES = "M13.05 13.5v2.5M17.35 13v2.5M21.55 13.5v2.5";

// Distintivi (centrati in 25,25).
const BADGE_ICONS = {
    heart: `<path d="M25 28.6l-3.3-3.1a2 2 0 0 1 3.3-2.5 2 2 0 0 1 3.3 2.5z" fill="#ff8ea1"/>`,
    puff: `<circle cx="23" cy="26" r="1.8" fill="#d9e89a"/><circle cx="25.5" cy="24" r="2.2" fill="#d9e89a"/><circle cx="27.6" cy="26.3" r="1.7" fill="#d9e89a"/>`,
    zzz: `<path d="M22.6 22.4h4.6l-4.6 5.2h4.6" fill="none" stroke="#c9d2ff" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>`,
    lamp: `<circle cx="25" cy="24" r="2.6" fill="#ffc21f"/><rect x="23.8" y="26.4" width="2.4" height="1.9" rx=".5" fill="#f3ead8"/>`,
    music: `<circle cx="24" cy="27" r="1.6" fill="#ffcf6b"/><rect x="25" y="21.4" width="1.1" height="5.6" fill="#ffcf6b"/><path d="M26.1 21.4l2.3 1.2v1.6l-2.3-1.1z" fill="#ffcf6b"/>`,
    jump: `<path d="M25 28V21.6M22.3 24.3L25 21.6l2.7 2.7" fill="none" stroke="#7ee3c6" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`,
    ball: `<circle cx="25" cy="25" r="3.3" fill="#ffc21f"/><path d="M21.7 25a3.3 3.3 0 0 0 6.6 0z" fill="#2448d0"/><path d="M25 21.7v6.6" stroke="#d6227a" stroke-width="1.2"/>`,
    bubble: `<circle cx="25" cy="25" r="3" fill="none" stroke="#ffcf6b" stroke-width="1.3"/><circle cx="24" cy="24" r=".8" fill="#fff"/>`,
    glove: `<rect x="21.8" y="22" width="5.6" height="4.6" rx="2" fill="#e8432e"/><rect x="26" y="23.4" width="2.6" height="2.6" rx="1.2" fill="#e8432e"/><rect x="22.4" y="27" width="4" height="1.6" rx=".6" fill="#fff"/>`,
    sofa: `<rect x="21.4" y="22.4" width="7.2" height="3.4" rx="1.4" fill="#5a78f0"/><rect x="20.8" y="25" width="8.4" height="3" rx="1.2" fill="#2448d0"/>`,
    mirror: `<ellipse cx="25" cy="25" rx="3" ry="3.9" fill="#dfe9f5" stroke="#3d6ff0" stroke-width="1.5"/><path d="M23.8 25.6l2-2.4" stroke="#fff" stroke-width="1" stroke-linecap="round"/>`,
    clock: `<circle cx="25" cy="25" r="3.6" fill="#f7f1e6" stroke="#ff7a1a" stroke-width="1.2"/><path d="M25 22.8V25l1.8 1" fill="none" stroke="#1a181c" stroke-width="1" stroke-linecap="round"/>`,
    verme: `<path d="M21.8 26.2c1-2 2-.1 3.2-1.5s2.2.5 3.2-1.2" fill="none" stroke="#ef6a70" stroke-width="1.9" stroke-linecap="round"/>`,
    gamberetto: `<path d="M27.6 22.8a3 3 0 1 0-.5 4.7" fill="none" stroke="#ff8a5c" stroke-width="1.9" stroke-linecap="round"/><path d="M27.1 27.5l1.4 1M27.1 27.5l.3 1.6" stroke="#ff8a5c" stroke-width="1" stroke-linecap="round"/>`,
    pesciolino: `<path d="M21.6 25c1.2-2.2 4.4-2.6 6.2 0-1.8 2.6-5 2.2-6.2 0z" fill="#5aa9e6"/><path d="M27.6 25l1.8-1.5v3z" fill="#3f86c9"/><circle cx="23" cy="24.5" r=".55" fill="#14121a"/>`,
    mirtilli: `<circle cx="23.6" cy="26.2" r="1.6" fill="#5b6ce0"/><circle cx="26.4" cy="26.2" r="1.6" fill="#5b6ce0"/><circle cx="25" cy="23.6" r="1.6" fill="#5b6ce0"/>`,
    crocchetta: `<circle cx="23.6" cy="26.2" r="1.4" fill="#c58a46"/><circle cx="26.4" cy="26.2" r="1.4" fill="#c58a46"/><circle cx="25" cy="23.7" r="1.4" fill="#c58a46"/>`,
    fragola: `<path d="M25 28.6c-2-1-3.2-3-3-4.6.8-.7 1.9-.8 3-.3 1.1-.5 2.2-.4 3 .3.2 1.6-1 3.6-3 4.6z" fill="#e0283a"/><path d="M23.6 22.4l1.4 1.2 1.4-1.2" fill="none" stroke="#5fc25a" stroke-width="1.1" stroke-linecap="round"/>`,
};

/** Unione di forme con contorno unico: prima tutte spesse e scure, poi tutte chiare sopra. */
function hand(shapes, lines, transform = "") {
    return `<g transform="${transform}">
<g fill="${LINE}" stroke="${LINE}" stroke-width="2.6" stroke-linejoin="round">${shapes}</g>
<g fill="${SKIN}">${shapes}</g>
<path d="${lines}" fill="none" stroke="${LINE}" stroke-width="1.1" stroke-linecap="round" opacity=".55"/></g>`;
}

function badge(icon) {
    if (!icon) return "";
    return `<circle cx="25" cy="25" r="6.6" fill="${LINE}" stroke="${SKIN}" stroke-width="1.4"/>${BADGE_ICONS[icon] || ""}`;
}

/** Cursori disponibili: forma della mano, punto attivo, distintivo, cursore di riserva. */
const SHAPES = {
    point: { svg: (b) => hand(POINT, POINT_LINES, b ? "scale(.84)" : ""), hot: (b) => (b ? [10, 2] : [12, 2]), fallback: "pointer" },
    open: { svg: (b) => hand(OPEN, OPEN_LINES, b ? "scale(.86)" : ""), hot: (b) => (b ? [14, 14] : [16, 16]), fallback: "grab" },
    stroke: { svg: () => hand(OPEN, OPEN_LINES, "rotate(-18 16 16) scale(.86)"), hot: () => [14, 14], fallback: "grabbing" },
};

const cache = new Map();

/** Valore CSS `cursor` per una mano con (eventuale) distintivo. */
export function cursorCss(shape = "point", icon = null) {
    const key = `${shape}|${icon}`;
    if (cache.has(key)) return cache.get(key);
    const s = SHAPES[shape];
    const b = !!icon;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">${s.svg(b)}${badge(icon)}</svg>`;
    const [hx, hy] = s.hot(b);
    const css = `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hx} ${hy}, ${s.fallback}`;
    cache.set(key, css);
    return css;
}

/** Imposta la manina su un elemento solo se cambia. */
export function setCursor(el, shape, icon) {
    const css = cursorCss(shape, icon);
    if (el.dataset.cursorKey !== `${shape}|${icon}`) {
        el.dataset.cursorKey = `${shape}|${icon}`;
        el.style.cursor = css;
    }
}
