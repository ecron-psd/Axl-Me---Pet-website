// Estensioni dei materiali standard di Three.js:
// caustiche subacquee, traslucenza della pelle (finto subsurface) e ondeggiamento delle piante.
import * as THREE from "three";

export const shared = {
    uTime: { value: 0 },
    uCausticStrength: { value: 1 },
    uCausticColor: { value: new THREE.Color(0xc8f4ff) },
};

const CAUSTIC_GLSL = /* glsl */ `
uniform float uTime;
uniform float uCausticStrength;
uniform vec3 uCausticColor;
uniform float uCausticLocal;
varying vec3 vCWorldPos;
varying vec3 vCWorldNormal;

// "Tileable water caustic" (pattern classico ad iterazioni di seni).
float causticPattern(vec2 p, float t) {
    const float TAU = 6.28318530718;
    vec2 q = mod(p * TAU, TAU) - 250.0;
    vec2 i = q;
    float c = 1.0;
    float inten = 0.005;
    for (int n = 0; n < 4; n++) {
        float tt = t * (1.0 - (3.5 / float(n + 1)));
        i = q + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
        c += 1.0 / length(vec2(q.x / (sin(i.x + tt) / inten), q.y / (cos(i.y + tt) / inten)));
    }
    c /= 4.0;
    c = 1.17 - pow(c, 1.4);
    return clamp(pow(abs(c), 8.0), 0.0, 1.6);
}
`;

const SSS_GLSL = /* glsl */ `
uniform vec3 uSssColor;
uniform float uSssStrength;
`;

const SWAY_GLSL = /* glsl */ `
uniform float uTime;
uniform float uSwayAmp;
uniform float uSwaySpeed;
`;

/**
 * @param {THREE.Material} material
 * @param {{ caustics?: number, sss?: {color: THREE.Color, strength: number}, sway?: {amp: number, speed: number} }} options
 */
export function enhance(material, options = {}) {
    const { caustics = 0, sss = null, sway = null } = options;
    material.userData.enhance = options;
    if (sss) {
        material.userData.sssColor = { value: sss.color };
        material.userData.sssStrength = { value: sss.strength };
    }

    material.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = shared.uTime;
        let vs = shader.vertexShader;
        let fs = shader.fragmentShader;

        if (sway) {
            shader.uniforms.uSwayAmp = { value: sway.amp };
            shader.uniforms.uSwaySpeed = { value: sway.speed };
            vs = SWAY_GLSL + vs.replace(
                "#include <begin_vertex>",
                /* glsl */ `#include <begin_vertex>
                #ifdef USE_INSTANCING
                    vec2 swayId = instanceMatrix[3].xz;
                #else
                    vec2 swayId = vec2(0.0);
                #endif
                float swayH = position.y * position.y;
                float swayPh = uTime * uSwaySpeed + swayId.x * 0.7 + swayId.y * 1.3;
                transformed.x += (sin(swayPh) + 0.3 * sin(swayPh * 2.3 + position.y * 3.0)) * uSwayAmp * swayH;
                transformed.z += cos(swayPh * 0.8 + 1.0) * uSwayAmp * 0.6 * swayH;`,
            );
        }

        if (caustics > 0) {
            shader.uniforms.uCausticStrength = shared.uCausticStrength;
            shader.uniforms.uCausticColor = shared.uCausticColor;
            shader.uniforms.uCausticLocal = { value: caustics };
            vs = "varying vec3 vCWorldPos;\nvarying vec3 vCWorldNormal;\n" + vs.replace(
                "#include <project_vertex>",
                /* glsl */ `#include <project_vertex>
                {
                    vec4 cwp = vec4(transformed, 1.0);
                    vec3 cwn = objectNormal;
                    #ifdef USE_INSTANCING
                        cwp = instanceMatrix * cwp;
                        cwn = mat3(instanceMatrix) * cwn;
                    #endif
                    vCWorldPos = (modelMatrix * cwp).xyz;
                    vCWorldNormal = normalize(mat3(modelMatrix) * cwn);
                }`,
            );
            fs = CAUSTIC_GLSL + fs.replace(
                "#include <opaque_fragment>",
                /* glsl */ `{
                    float facing = clamp(vCWorldNormal.y * 0.6 + 0.4, 0.0, 1.0);
                    vec2 cp = vCWorldPos.xz * 0.32 + vCWorldPos.y * 0.04;
                    float c = causticPattern(cp, uTime * 0.45) * 0.65
                            + causticPattern(cp * 1.37 + 0.31, uTime * 0.38) * 0.45;
                    outgoingLight += diffuseColor.rgb * uCausticColor * c * facing * uCausticStrength * uCausticLocal;
                }
                #include <opaque_fragment>`,
            );
        }

        if (sss) {
            shader.uniforms.uSssColor = material.userData.sssColor;
            shader.uniforms.uSssStrength = material.userData.sssStrength;
            fs = SSS_GLSL + fs.replace(
                "#include <opaque_fragment>",
                /* glsl */ `{
                    // Luce che attraversa i bordi sottili (pinne, branchie, dita).
                    float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
                    outgoingLight += diffuseColor.rgb * uSssColor * pow(rim, 2.2) * uSssStrength;
                }
                #include <opaque_fragment>`,
            );
        }

        shader.vertexShader = vs;
        shader.fragmentShader = fs;
    };
    material.customProgramCacheKey = () =>
        `enh-${caustics > 0}-${!!sss}-${!!sway}`;
    return material;
}
