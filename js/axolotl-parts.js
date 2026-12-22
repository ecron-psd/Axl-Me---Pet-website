// Pezzi di Axl che restano geometrie a sé: mani e piedi (un volume unico con le dita fuse nel palmo),
// branchie a piuma e i materiali della pelle.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { smoothstep, clamp } from "./noise.js";
import { cone, chain, smin, surfaceNets } from "./organic.js";
import { HEAD_Y, MOUTH_HALF, MOUTH_Y } from "./head-surface.js";

const Y_UP = new THREE.Vector3(0, 1, 0);

const setFloat = (geo, name, array, size) => geo.setAttribute(name, new THREE.BufferAttribute(array, size));
const addColor = (geo) => setFloat(geo, "color", new Float32Array(geo.attributes.position.count * 3), 3);

/**
 * Mano o piede in un solo volume: polso, palmo e dita sono fusi come la pelle del corpo.
 * +Z = verso delle dita, +Y = dorso. `wrist` è la catena che entra nel braccio o nella caviglia.
 */
function extremity({ fingers, spread, length, wrist, palm, scale = 1, cell }) {
    const rays = Array.from({ length: fingers }, (_, i) => {
        const u = i / (fingers - 1);
        const a = spread * (2 * u - 1);
        const len = length * (0.82 + 0.3 * Math.sin(Math.PI * (0.15 + 0.7 * u)));
        const at = (d, y) => [Math.sin(a) * d, y, Math.cos(a) * d];
        // Dito: largo alla radice, si assottiglia e si incurva verso il basso, polpastrello appena accennato.
        return [[...at(0.02, 0), 0.024], [...at(0.02 + len * 0.55, 0.004), 0.0155], [...at(0.02 + len, -0.012), 0.0125]];
    });
    const field = (p) => {
        let d = cone(p, palm[0], palm[1], palm[0][3], palm[1][3]);
        // Il palmo è più largo che spesso.
        d = smin(d, chain(p, wrist, 0.03), 0.045);
        for (const ray of rays) d = smin(d, chain(p, ray, 0.015), 0.026);
        return d;
    };
    const reach = 0.05 + length * 1.15;
    const back = Math.min(...wrist.map((w) => w[2] - w[3])) - 0.02;
    const top = Math.max(0.06, ...wrist.map((w) => w[1] + w[3])) + 0.02;
    const geo = surfaceNets(field, [-reach, -0.07, back], [reach, top, reach], cell);
    const pos = geo.attributes.position;
    const tint = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) tint[i] = smoothstep(0.03, 0.13, Math.hypot(pos.getX(i), pos.getZ(i)) * Math.sign(pos.getZ(i)));
    setFloat(geo, "tint", tint, 1);
    geo.scale(scale, scale, scale);
    addColor(geo);
    return geo;
}

export function handGeometry(low) {
    const geo = extremity({
        fingers: 4, spread: 0.88, length: 0.105, cell: low ? 0.012 : 0.0085,
        palm: [[0, 0, -0.01, 0.036], [0, -0.002, 0.035, 0.036]],
        wrist: [[0, 0, -0.13, 0.026], [0, 0, -0.05, 0.041], [0, 0, 0, 0.036]],
    });
    addFist(geo);
    return geo;
}

/** Forma "pugno": le dita si arrotolano verso il palmo e si stringono tra loro. */
function addFist(geo) {
    const START = 0.05; // dove iniziano le dita
    const RADIUS = 0.024;
    const { position } = geo.attributes;
    const closed = geo.clone();
    const out = closed.attributes.position;
    for (let i = 0; i < position.count; i++) {
        const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
        const along = Math.hypot(x, z) * (z > 0 ? 1 : 0); // distanza dal polso: segue le dita aperte a ventaglio
        const finger = smoothstep(START - 0.02, START + 0.01, along);
        const angle = Math.max(0, along - START) / (RADIUS * 1.35);
        const height = Math.max(0.006, RADIUS + y);
        const squeeze = 1 - 0.45 * smoothstep(0.03, 0.09, along);
        const cz = START + Math.sin(angle) * height;
        const cy = Math.cos(angle) * height - RADIUS;
        out.setXYZ(i, x * squeeze, y + (cy * 1.25 - y) * finger, z + (cz - z) * finger);
    }
    closed.computeVertexNormals();
    geo.morphAttributes.position = [out];
    geo.morphAttributes.normal = [closed.attributes.normal];
}

export const footGeometry = (low) => extremity({
    fingers: 5, spread: 0.92, length: 0.1, scale: 1.3, cell: low ? 0.012 : 0.0085,
    palm: [[0, 0.004, -0.02, 0.04], [0, 0, 0.035, 0.034]],
    wrist: [[0, 0.085, -0.04, 0.036], [0, 0.03, -0.03, 0.048], [0, 0, 0, 0.036]],
});

/** Tubo lungo una curva con raggio variabile. */
function taperedTube(curve, rings, radial, radiusAt) {
    const geo = new THREE.TubeGeometry(curve, rings - 1, 1, radial);
    const pos = geo.attributes.position;
    const c = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
        const t = Math.floor(i / (radial + 1)) / (rings - 1);
        curve.getPointAt(t, c);
        v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(radiusAt(t)).add(c);
        pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.deleteAttribute("uv");
    return geo;
}

/** Un filamento: cono sottile che parte da `base` e si curva verso la punta dello stelo. */
function filament(base, tangent, side, len, jitter) {
    const geo = new THREE.CylinderGeometry(0.0025, 0.0115, len, 5, 4);
    geo.deleteAttribute("uv");
    geo.translate(0, len / 2, 0);
    const pos = geo.attributes.position;
    const along = Float32Array.from({ length: pos.count }, (_, i) => pos.getY(i) / len);
    const dir = new THREE.Vector3(-tangent.y * side, tangent.x * side, 0).normalize().multiplyScalar(0.8).addScaledVector(tangent, 0.6);
    dir.z += jitter * 0.5;
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y_UP, dir.normalize()));
    for (let i = 0; i < pos.count; i++) {
        const bend = len * 0.28 * along[i] ** 2;
        pos.setXYZ(i, pos.getX(i) + tangent.x * bend + base.x, pos.getY(i) + tangent.y * bend + base.y, pos.getZ(i) - bend * 0.3 + base.z);
    }
    geo.computeVertexNormals();
    setFloat(geo, "tint", along.map((t) => 0.45 + 0.55 * smoothstep(0, 0.8, t)), 1);
    return geo;
}

/** Branchia: stelo ad arco e filamenti ai due lati. Locale: +X lungo lo stelo, piano della piuma XY. */
export function gillGeometry(L, side, filaments) {
    const RINGS = 20;
    const RADIAL = 8;
    const curve = new THREE.CubicBezierCurve3(
        new THREE.Vector3(0, 0, 0), new THREE.Vector3(L * 0.4, -side * L * 0.1, 0.01),
        new THREE.Vector3(L * 0.8, side * L * 0.02, -0.02), new THREE.Vector3(L * 0.98, side * L * 0.3, -0.05),
    );
    const stem = taperedTube(curve, RINGS, RADIAL, (t) => 0.004 + 0.052 * (1 - t) ** 1.3);
    setFloat(stem, "tint", Float32Array.from({ length: stem.attributes.position.count }, (_, i) =>
        0.6 * smoothstep(0.1, 1, Math.floor(i / (RADIAL + 1)) / (RINGS - 1))), 1);
    const parts = [stem];
    const perSide = filaments / 2;
    for (let k = 0; k < perSide; k++) {
        for (const s of [1, -1]) {
            // Piccole irregolarità ripetibili: senza, sembrerebbe un pettine.
            const jitter = Math.sin(k * 12.9 + s * 4.1 + L * 50) * 0.5;
            const t = clamp(0.14 + (0.85 * (k + jitter * 0.5)) / (perSide - 1), 0.1, 0.99);
            const len = (0.03 + 0.14 * Math.sin(Math.PI * t ** 0.8) ** 0.8) * (1 + jitter * 0.25);
            parts.push(filament(curve.getPointAt(t), curve.getTangentAt(t), s, len, jitter));
        }
    }
    const geo = mergeGeometries(parts);
    addColor(geo);
    return geo;
}

/** Alone morbido per il rossore delle guance. */
export function blushTexture() {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.45, "rgba(255,255,255,0.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

// --- Materiali ------------------------------------------------------------------------
/** Inserisce codice prima o dopo un blocco standard dello shader di three.js. */
const after = (src, chunk, code) => src.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
const before = (src, chunk, code) => src.replace(`#include <${chunk}>`, `${code}\n#include <${chunk}>`);

/** Bordo luminoso (Fresnel) e luce che filtra nella zona tra luce e ombra. */
export function withRim(mat, power = 3, intensity = 0.35, extend = null) {
    const uniforms = { uRimColor: { value: new THREE.Color("#B9A8FF") }, uRimIntensity: { value: intensity } };
    mat.userData.rim = uniforms;
    mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uniforms);
        sh.fragmentShader = "uniform vec3 uRimColor;\nuniform float uRimIntensity;\n" + before(sh.fragmentShader, "opaque_fragment", /* glsl */ `{
            float fres = 1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
            #if NUM_DIR_LIGHTS > 0
                float nl = dot(normalize(normal), directionalLights[0].direction);
                float wrapL = clamp((nl + 0.55) / 1.55, 0.0, 1.0) - clamp(nl, 0.0, 1.0);
                outgoingLight += diffuseColor.rgb * vec3(1.0, 0.62, 0.58) * max(wrapL, 0.0) * directionalLights[0].color * RECIPROCAL_PI * 0.8;
            #endif
            outgoingLight += uRimColor * pow(fres, ${power.toFixed(1)}) * uRimIntensity;
        }`);
        extend?.(sh);
    };
    mat.customProgramCacheKey = () => `axo-rim-${power}-${extend?.name ?? ""}`;
    return mat;
}

// La bocca fa parte della pelle: lo shader conosce la linea delle labbra (stessa formula di
// mouthLine in head-surface.js), scava la cavità quando si apre e la colora per pixel.
const MOUTH_GLSL = /* glsl */ `
    uniform vec2 uMouth; // sorriso, apertura
    const float M_HALF = ${MOUTH_HALF.toFixed(4)};
    const float M_Y = ${(MOUTH_Y + HEAD_Y).toFixed(4)};
    float mouthT(float x) { return x / (M_HALF * (1.0 - 0.1 * uMouth.y)); }
    float mouthTop(float t) {
        float a = min(1.0, abs(t));
        float corners = (uMouth.x >= 0.0 ? 0.052 : 0.045) * uMouth.x * pow(a, 2.1);
        float wave = 0.006 * (1.0 - a * a) * cos(6.28318 * t) * (uMouth.x >= 0.0 ? 1.0 : -1.0);
        return M_Y + corners + wave * (1.0 - uMouth.y) + 0.012 * uMouth.y * (1.0 - a * a);
    }
    float mouthBottom(float t) { return mouthTop(t) - uMouth.y * 0.165 * pow(max(0.0, 1.0 - t * t), 0.6); }
    /** Lingua: cuscino in fondo alla bocca, 1 al centro e 0 sul bordo (negativo fuori). */
    float tongueAt(float t, float y, float bottom, float h) { return 1.0 - length(vec2(t / 0.58, (y - bottom - h * 0.06) / (h * 0.52))); }
`;
export function skinMaterial() {
    const uniforms = {
        uMouth: { value: new THREE.Vector2(0.6, 0) },
        uLip: { value: new THREE.Color() },
        uInside: { value: new THREE.Color() },
        uTongue: { value: new THREE.Color() },
        uJiggleBody: { value: new THREE.Vector3() },
        uJiggleHead: { value: new THREE.Vector3() },
    };
    const mat = withRim(new THREE.MeshPhysicalMaterial({
        vertexColors: true, roughness: 0.6, clearcoat: 0.18, clearcoatRoughness: 0.5,
        sheen: 0.55, sheenRoughness: 0.55, sheenColor: new THREE.Color("#fff0f4"),
    }), 3, 0.35, function skin(sh) {
        Object.assign(sh.uniforms, uniforms);
        sh.vertexShader = `attribute vec2 aSoft;\nuniform vec3 uJiggleBody;\nuniform vec3 uJiggleHead;\nvarying vec3 vRest;\n${MOUTH_GLSL}` + after(sh.vertexShader, "begin_vertex", /* glsl */ `
            vRest = position;
            transformed += uJiggleBody * aSoft.x + uJiggleHead * aSoft.y;
            if (uMouth.y > 0.01 && position.y > 0.8 && position.z > 0.05) {
                float t = mouthT(position.x);
                float top = mouthTop(t), bottom = mouthBottom(t), h = max(top - bottom, 1e-3);
                float inside = smoothstep(0.0, 0.4, (top - position.y) / h) * smoothstep(0.0, 0.3, (position.y - bottom) / h) * smoothstep(1.0, 0.72, abs(t));
                float tongue = smoothstep(0.0, 0.6, tongueAt(t, position.y, bottom, h));
                transformed.z -= inside * smoothstep(0.1, 0.6, uMouth.y) * (0.13 - 0.09 * tongue);
                float jaw = smoothstep(top, top - 0.14, position.y) * exp(-pow(position.x / 0.36, 4.0)) * smoothstep(0.05, 0.2, position.z);
                transformed.y -= jaw * uMouth.y * 0.045;
            }`);
        sh.fragmentShader = `uniform vec3 uLip;\nuniform vec3 uInside;\nuniform vec3 uTongue;\nvarying vec3 vRest;\n${MOUTH_GLSL}` + after(sh.fragmentShader, "color_fragment", /* glsl */ `
            if (vRest.y > 0.8 && vRest.z > 0.05) {
                float t = mouthT(vRest.x), a = abs(t);
                float top = mouthTop(t), bottom = mouthBottom(t);
                float aa = fwidth(vRest.y) + 1e-4;
                float under = top - vRest.y;
                float ends = 1.0 - smoothstep(0.7, 1.06, a);
                // Ombra morbida sotto il labbro superiore: dà volume anche a bocca chiusa.
                float shade = smoothstep(-0.006, 0.006, under) * exp(-max(under, 0.0) / 0.035) * ends * (1.0 - uMouth.y);
                diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mix(vec3(1.0), uLip, 0.55), shade * 0.55);
                // Interno: scuro in alto, più caldo verso la mandibola.
                float inside = smoothstep(0.0, aa, under) * smoothstep(0.0, aa, vRest.y - bottom) * step(a, 1.0) * smoothstep(0.02, 0.08, uMouth.y);
                float h = max(top - bottom, 1e-3);
                float depth = clamp(under / h, 0.0, 1.0);
                vec3 cavity = uInside * mix(0.3, 1.0, depth) * (1.0 - 0.4 * a);
                float tongue = tongueAt(t, vRest.y, bottom, h);
                float edge = fwidth(tongue) + 1e-4;
                vec3 flesh = uTongue * (0.72 + 0.5 * clamp(tongue, 0.0, 1.0)) * (1.0 - 0.22 * exp(-pow(t / 0.035, 2.0)));
                cavity = mix(cavity, flesh, smoothstep(-edge, edge, tongue) * smoothstep(0.12, 0.3, uMouth.y));
                diffuseColor.rgb = mix(diffuseColor.rgb, cavity, inside);
                // Linea delle labbra: sottile, sfuma dentro le guance.
                float w = 0.0052 * (1.0 - 0.55 * a * a);
                float line = 1.0 - smoothstep(w, w + max(aa, 0.004), abs(under));
                float lower = (1.0 - smoothstep(w * 0.6, w * 0.6 + max(aa, 0.004), abs(vRest.y - bottom))) * smoothstep(0.05, 0.2, uMouth.y) * 0.6;
                diffuseColor.rgb = mix(diffuseColor.rgb, uLip, max(line, lower) * ends * 0.9);
            }`);
    });
    mat.userData.skin = uniforms;
    return mat;
}

/** Pinna: velo opaco con raggi sottili. Opaca, così non si vedono parti sovrapposte in trasparenza. */
export function finMaterial() {
    return withRim(new THREE.MeshPhysicalMaterial({
        vertexColors: true, roughness: 0.55, side: THREE.DoubleSide, sheen: 0.4, sheenColor: new THREE.Color("#fff0f4"),
    }), 2, 0.3, function fin(sh) {
        sh.vertexShader = "attribute vec2 aFin;\nvarying vec2 vFin;\n" + after(sh.vertexShader, "begin_vertex", "vFin = aFin;");
        sh.fragmentShader = "varying vec2 vFin;\n" + after(sh.fragmentShader, "color_fragment", /* glsl */ `
            float ray = abs(fract(vFin.x * 40.0 - vFin.y * 1.6) - 0.5) * 2.0;
            float vein = smoothstep(0.70, 1.0, ray) * (1.0 - 0.7 * vFin.y);
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.84, 0.58, 0.66), vein * 0.6);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.12, smoothstep(0.9, 1.0, vFin.y));`);
    });
}
