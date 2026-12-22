// Fondale d'acquario: sabbia, sassi, rocce con muschio, legno, piante che ondeggiano,
// raggi di luce, superficie dell'acqua, particelle e bolle.
// Modulo autonomo: si può sostituire con un'altra ambientazione che esponga la stessa interfaccia
// (group, floorAt, bounds, update).
import * as THREE from "three";
import { createSandMaps, createBarkNormal, createSoftSprite } from "./textures.js";
import { enhance, shared } from "./shaders.js";
import { mulberry32, createNoise2D, createNoise3D, fbm2, fbm3, smoothstep } from "./noise.js";
import { taperedTube } from "./axolotl.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

/** Icosaedro con vertici condivisi: normali morbide dopo la deformazione. */
function smoothIco(detail) {
    const g = new THREE.IcosahedronGeometry(1, detail);
    g.deleteAttribute("normal");
    g.deleteAttribute("uv");
    return mergeVertices(g);
}

export const WATER = {
    top: new THREE.Color("#4fa3a6"),
    mid: new THREE.Color("#174b55"),
    deep: new THREE.Color("#04161b"),
};

const FLOOR_Y = -2.3;

export class Environment {
    constructor({ renderer, scene, quality = "high" }) {
        this.scene = scene;
        this.quality = quality;
        this.group = new THREE.Group();
        scene.add(this.group);
        this.rand = mulberry32(42);
        this.floorNoise = createNoise2D(9, 64);

        scene.fog = new THREE.FogExp2(WATER.mid, 0.052);
        this.buildBackdrop();
        this.buildLights();
        this.buildEnvMap(renderer);
        this.buildFloor();
        this.buildRocks();
        this.buildPebbles();
        this.buildDriftwood();
        this.buildPlants();
        this.buildLightShafts();
        this.buildSurface();
        this.buildParticles();
        this.buildBubbles();
    }

    /** Altezza della sabbia in (x, z). */
    floorAt(x, z) {
        const n = fbm2(this.floorNoise, x * 0.12 + 32, z * 0.12 + 32, 4);
        const back = smoothstep(-3, -14, z) * 1.6;
        return FLOOR_Y + (n - 0.5) * 0.55 + back;
    }

    buildBackdrop() {
        const geo = new THREE.SphereGeometry(90, 32, 16);
        const mat = new THREE.ShaderMaterial({
            side: THREE.BackSide,
            depthWrite: false,
            fog: false,
            uniforms: {
                top: { value: WATER.top },
                mid: { value: WATER.mid },
                deep: { value: WATER.deep },
                uTime: shared.uTime,
            },
            vertexShader: /* glsl */ `
                varying vec3 vDir;
                void main() {
                    vDir = normalize(position);
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }`,
            fragmentShader: /* glsl */ `
                uniform vec3 top; uniform vec3 mid; uniform vec3 deep; uniform float uTime;
                varying vec3 vDir;
                void main() {
                    float y = vDir.y;
                    vec3 c = mix(deep, mid, smoothstep(-0.35, 0.05, y));
                    c = mix(c, top, smoothstep(0.05, 0.55, y));
                    // Bagliore del sole filtrato dalla superficie.
                    float sun = pow(max(dot(vDir, normalize(vec3(0.25, 1.0, -0.35))), 0.0), 14.0);
                    c += vec3(0.55, 0.8, 0.8) * sun * 0.6;
                    gl_FragColor = vec4(c, 1.0);
                    #include <colorspace_fragment>
                }`,
        });
        this.backdrop = new THREE.Mesh(geo, mat);
        this.backdrop.renderOrder = -1;
        this.group.add(this.backdrop);
    }

    buildLights() {
        const hemi = new THREE.HemisphereLight(0xbfeff0, 0x5a4a32, 0.9);
        this.group.add(hemi);

        const sun = new THREE.DirectionalLight(0xfff3dc, 2.6);
        sun.position.set(2.5, 10, 4);
        sun.target.position.set(0, FLOOR_Y, 0);
        sun.castShadow = true;
        const size = this.quality === "low" ? 1024 : 2048;
        sun.shadow.mapSize.set(size, size);
        const cam = sun.shadow.camera;
        cam.left = -9; cam.right = 9; cam.top = 7; cam.bottom = -7;
        cam.near = 2; cam.far = 24;
        sun.shadow.bias = -0.0004;
        sun.shadow.normalBias = 0.025;
        this.group.add(sun, sun.target);
        this.sun = sun;

        // Controluce freddo per staccare la sagoma dallo sfondo.
        const rim = new THREE.DirectionalLight(0x8fe3ee, 1.4);
        rim.position.set(-3, 2.5, -6);
        this.group.add(rim);
        // Riempimento caldo dal davanti.
        const fill = new THREE.DirectionalLight(0xffd6c4, 0.55);
        fill.position.set(1, 0.5, 8);
        this.group.add(fill);
    }

    buildEnvMap(renderer) {
        // Mappa d'ambiente per i riflessi: gradiente d'acqua con un "cielo" luminoso in alto.
        const envScene = new THREE.Scene();
        const mat = this.backdrop.material.clone();
        envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat));
        const panel = new THREE.Mesh(
            new THREE.PlaneGeometry(8, 8),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.6, 2.6) }),
        );
        panel.position.set(1, 8, -1);
        panel.lookAt(0, 0, 0);
        envScene.add(panel);
        const pmrem = new THREE.PMREMGenerator(renderer);
        this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
        this.scene.environmentIntensity = 0.7;
        pmrem.dispose();
    }

    buildFloor() {
        const seg = this.quality === "low" ? 110 : 200;
        const geo = new THREE.PlaneGeometry(70, 50, seg, Math.round(seg * 0.7));
        geo.rotateX(-Math.PI / 2);
        const p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) {
            p.setY(i, this.floorAt(p.getX(i), p.getZ(i)));
        }
        geo.computeVertexNormals();
        const sand = createSandMaps({ size: this.quality === "low" ? 256 : 512 });
        sand.color.repeat.set(16, 12);
        sand.normal.repeat.set(16, 12);
        const mat = enhance(new THREE.MeshStandardMaterial({
            map: sand.color,
            normalMap: sand.normal,
            normalScale: new THREE.Vector2(0.9, 0.9),
            roughness: 0.95,
        }), { caustics: 1.1 });
        const floor = new THREE.Mesh(geo, mat);
        floor.receiveShadow = true;
        this.group.add(floor);
    }

    buildRocks() {
        const noise = createNoise3D(5);
        const mat = enhance(new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.92,
        }), { caustics: 0.9 });
        const detail = this.quality === "low" ? 3 : 4;
        const rocks = [
            [-6.2, -4.2, 2.3, 1.5, 1.8],
            [-4.3, -5.6, 1.4, 1.1, 1.2],
            [5.6, -4.6, 2.0, 1.7, 1.6],
            [7.4, -3.0, 1.2, 0.8, 1.0],
            [-8.5, -1.5, 1.6, 1.0, 1.4],
            [2.6, -7.5, 2.4, 1.3, 1.6],
        ];
        const moss = new THREE.Color("#5f7a34");
        const stone = new THREE.Color("#6f6a60");
        const dark = new THREE.Color("#3a3833");
        rocks.forEach(([x, z, sx, sy, sz], r) => {
            const geo = smoothIco(detail);
            const pos = geo.attributes.position;
            const v = new THREE.Vector3();
            for (let i = 0; i < pos.count; i++) {
                v.fromBufferAttribute(pos, i);
                const n = fbm3(noise, v.x * 1.4 + r * 10, v.y * 1.4, v.z * 1.4, 5);
                const strata = Math.sin(v.y * 9 + n * 4) * 0.025;
                v.multiplyScalar(0.72 + n * 0.55 + strata);
                pos.setXYZ(i, v.x, v.y, v.z);
            }
            geo.computeVertexNormals();
            const col = new Float32Array(pos.count * 3);
            const nrm = geo.attributes.normal;
            const c = new THREE.Color();
            for (let i = 0; i < pos.count; i++) {
                const up = nrm.getY(i);
                const n = fbm3(noise, pos.getX(i) * 3, pos.getY(i) * 3 + 50, pos.getZ(i) * 3, 3);
                c.copy(stone).lerp(dark, smoothstep(0.3, 0.7, n) * 0.6);
                c.lerp(moss, smoothstep(0.35, 0.85, up + (n - 0.5) * 0.8) * 0.85);
                col.set([c.r, c.g, c.b], i * 3);
            }
            geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
            const mesh = new THREE.Mesh(geo, mat);
            mesh.scale.set(sx, sy, sz);
            mesh.position.set(x, this.floorAt(x, z) + sy * 0.35, z);
            mesh.rotation.y = r * 1.7;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.group.add(mesh);
        });
    }

    buildPebbles() {
        const noise = createNoise3D(8);
        const geo = smoothIco(3);
        const pos = geo.attributes.position;
        const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i);
            v.multiplyScalar(0.8 + fbm3(noise, v.x * 1.2, v.y * 1.2, v.z * 1.2, 3) * 0.4);
            pos.setXYZ(i, v.x, v.y, v.z);
        }
        geo.computeVertexNormals();
        const mat = enhance(new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0 }), { caustics: 1 });
        const count = this.quality === "low" ? 160 : 320;
        const inst = new THREE.InstancedMesh(geo, mat, count);
        const m = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        const e = new THREE.Euler();
        const s = new THREE.Vector3();
        const p = new THREE.Vector3();
        const c = new THREE.Color();
        const palette = ["#8b857a", "#a49a88", "#5d5952", "#b9ad97", "#71665a", "#c8c1b4"];
        const rand = this.rand;
        for (let i = 0; i < count; i++) {
            // Sassi raccolti in gruppi attorno ad alcuni centri.
            const cluster = i % 7;
            const cx = [-5, -2.5, 1.5, 4.5, 6.5, -7, 0][cluster];
            const cz = [-2.5, -1, -3, -1.5, -3.5, -3, 1][cluster];
            const r = Math.pow(rand(), 0.7) * 2.6;
            const a = rand() * Math.PI * 2;
            p.set(cx + Math.cos(a) * r * 1.4, 0, cz + Math.sin(a) * r * 0.8);
            const size = 0.04 + Math.pow(rand(), 3) * 0.28;
            p.y = this.floorAt(p.x, p.z) + size * 0.25;
            s.set(size * (0.8 + rand() * 0.5), size * (0.45 + rand() * 0.3), size * (0.8 + rand() * 0.5));
            q.setFromEuler(e.set(rand() * 0.4, rand() * 6.3, rand() * 0.4));
            m.compose(p, q, s);
            inst.setMatrixAt(i, m);
            inst.setColorAt(i, c.set(palette[Math.floor(rand() * palette.length)]).multiplyScalar(0.8 + rand() * 0.3));
        }
        inst.castShadow = true;
        inst.receiveShadow = true;
        this.group.add(inst);
    }

    buildDriftwood() {
        const bark = createBarkNormal();
        const mat = enhance(new THREE.MeshStandardMaterial({
            color: "#5a4030",
            roughness: 0.88,
            normalMap: bark,
            normalScale: new THREE.Vector2(1.4, 1.4),
        }), { caustics: 0.9 });
        const noise = createNoise2D(3, 32);
        const branch = (points, r0, r1, seed) => {
            const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
            const geo = taperedTube(curve, 60, 14, (t) => {
                const knot = 1 + (noise(t * 20 + seed, seed) - 0.5) * 0.35;
                return (r0 + (r1 - r0) * t) * knot * (t > 0.97 ? 0.6 : 1);
            });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.group.add(mesh);
        };
        const y = (x, z, o = 0) => this.floorAt(x, z) + o;
        branch([[3.0, y(3, -2.2, -0.1), -2.2], [4.2, y(4.2, -2.6, 0.25), -2.6], [5.4, y(5.4, -3.0, 1.0), -3.0], [6.1, y(6.1, -3.3, 2.2), -3.4], [6.4, y(6.4, -3.6, 3.3), -3.8]], 0.22, 0.06, 1);
        branch([[4.6, y(4.6, -2.8, 0.45), -2.8], [4.3, y(4.3, -2.6, 1.2), -2.5], [3.6, y(3.6, -2.4, 1.9), -2.4]], 0.08, 0.025, 4);
        branch([[5.6, y(5.6, -3.0, 1.4), -3.05], [6.6, y(6.6, -2.9, 1.8), -2.7], [7.3, y(7.3, -2.6, 2.4), -2.4]], 0.07, 0.02, 7);
    }

    buildPlants() {
        const rand = this.rand;
        const low = this.quality === "low";
        const add = (geo, mat, count, place) => {
            const inst = new THREE.InstancedMesh(geo, mat, count);
            const m = new THREE.Matrix4();
            const q = new THREE.Quaternion();
            const e = new THREE.Euler();
            const s = new THREE.Vector3();
            const p = new THREE.Vector3();
            const c = new THREE.Color();
            for (let i = 0; i < count; i++) {
                const spec = place(i, p, s, e, c);
                q.setFromEuler(e);
                m.compose(p, q, s);
                inst.setMatrixAt(i, m);
                inst.setColorAt(i, c);
                void spec;
            }
            inst.castShadow = true;
            inst.receiveShadow = true;
            this.group.add(inst);
            return inst;
        };

        // Vallisneria: lunghi nastri che ondeggiano sul fondo.
        const ribbon = new THREE.PlaneGeometry(1, 1, 1, 16);
        ribbon.translate(0, 0.5, 0);
        {
            const p = ribbon.attributes.position;
            for (let i = 0; i < p.count; i++) {
                const y = p.getY(i);
                const x = p.getX(i) * 0.07 * (1 - 0.55 * y * y);
                const twist = y * 1.3;
                p.setXYZ(i, x * Math.cos(twist), y, x * Math.sin(twist) + Math.sin(y * 3) * 0.04);
            }
            ribbon.computeVertexNormals();
        }
        const ribbonMat = enhance(new THREE.MeshStandardMaterial({
            side: THREE.DoubleSide,
            roughness: 0.55,
            emissive: "#1c3a12",
            emissiveIntensity: 0.25,
        }), { caustics: 0.6, sway: { amp: 0.32, speed: 0.9 } });
        const clumps = [[-9, -5], [-7.5, -6.5], [-3, -7], [-1, -8], [3.8, -6], [8.5, -5.5], [10, -3], [-10.5, -2.5], [1, -5]];
        add(ribbon, ribbonMat, low ? 110 : 220, (i, p, s, e, c) => {
            const [cx, cz] = clumps[i % clumps.length];
            p.set(cx + (rand() - 0.5) * 1.8, 0, cz + (rand() - 0.5) * 1.2);
            p.y = this.floorAt(p.x, p.z) - 0.05;
            s.set(1, 1.6 + rand() * 3.2, 1);
            e.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25);
            c.setHSL(0.24 + rand() * 0.07, 0.45 + rand() * 0.2, 0.28 + rand() * 0.14);
        });

        // Prato di Lilaeopsis: ciuffi bassi sul fondale.
        const blade = new THREE.PlaneGeometry(1, 1, 1, 3);
        blade.translate(0, 0.5, 0);
        {
            const p = blade.attributes.position;
            for (let i = 0; i < p.count; i++) {
                const y = p.getY(i);
                p.setX(i, p.getX(i) * 0.03 * (1 - y * 0.85));
                p.setZ(i, y * y * 0.08);
            }
            blade.computeVertexNormals();
        }
        const bladeMat = enhance(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.6 }),
            { caustics: 0.8, sway: { amp: 0.06, speed: 1.4 } });
        const noise = this.floorNoise;
        add(blade, bladeMat, low ? 900 : 2200, (i, p, s, e, c) => {
            let x;
            let z;
            for (let t = 0; t < 8; t++) {
                x = (rand() - 0.5) * 22;
                z = -6 + rand() * 7.5;
                if (fbm2(noise, x * 0.3, z * 0.3, 2) > 0.5) break;
            }
            p.set(x, this.floorAt(x, z) - 0.02, z);
            s.set(1, 0.12 + rand() * 0.28, 1);
            e.set((rand() - 0.5) * 0.5, rand() * Math.PI * 2, (rand() - 0.5) * 0.5);
            c.setHSL(0.22 + rand() * 0.08, 0.5, 0.3 + rand() * 0.15);
        });

        // Anubias: rosette di foglie larghe e scure vicino alle rocce.
        const leaf = new THREE.PlaneGeometry(1, 1, 6, 8);
        leaf.translate(0, 0.5, 0);
        {
            const p = leaf.attributes.position;
            for (let i = 0; i < p.count; i++) {
                const y = p.getY(i);
                const w = Math.sin(Math.PI * Math.min(1, y * 1.05)) * 0.42 * (y < 0.12 ? y / 0.12 * 0.3 + 0.1 : 1);
                const x = p.getX(i) * w * 2;
                p.setXYZ(i, x, y, Math.abs(x) * 0.35 - y * y * 0.25);
            }
            leaf.computeVertexNormals();
        }
        const leafMat = enhance(new THREE.MeshPhysicalMaterial({
            side: THREE.DoubleSide, roughness: 0.38, clearcoat: 0.4, clearcoatRoughness: 0.4,
        }), { caustics: 0.7, sway: { amp: 0.04, speed: 1.1 } });
        const rosettes = [[-5.2, -3.2], [-3.6, -4.6], [4.6, -3.4], [6.9, -2.2], [-7.6, -0.6], [2.2, -5.6]];
        add(leaf, leafMat, low ? 60 : 108, (i, p, s, e, c) => {
            const [cx, cz] = rosettes[i % rosettes.length];
            const k = Math.floor(i / rosettes.length);
            p.set(cx + (rand() - 0.5) * 0.3, 0, cz + (rand() - 0.5) * 0.3);
            p.y = this.floorAt(p.x, p.z) - 0.02;
            const size = 0.35 + rand() * 0.3;
            s.set(size, size * 1.2, size);
            e.set(0.5 + rand() * 0.7, k * 2.39996 + rand() * 0.4, 0, "YXZ");
            c.setHSL(0.3 + rand() * 0.04, 0.45, 0.16 + rand() * 0.08);
        });
    }

    buildLightShafts() {
        const mat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            fog: false,
            uniforms: { uTime: shared.uTime, uSeed: { value: 0 } },
            vertexShader: /* glsl */ `
                varying vec2 vUv;
                void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
            fragmentShader: /* glsl */ `
                uniform float uTime; uniform float uSeed;
                varying vec2 vUv;
                void main() {
                    float edge = smoothstep(0.0, 0.5, vUv.x) * smoothstep(1.0, 0.5, vUv.x);
                    float fade = smoothstep(0.0, 0.6, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
                    float flicker = 0.6 + 0.4 * sin(uTime * 0.7 + uSeed * 4.0 + vUv.x * 6.0);
                    float a = edge * edge * fade * flicker * 0.07;
                    gl_FragColor = vec4(vec3(0.75, 0.95, 0.9) * a, a);
                }`,
        });
        const rand = this.rand;
        for (let i = 0; i < 7; i++) {
            const m = mat.clone();
            m.uniforms.uTime = shared.uTime;
            m.uniforms.uSeed = { value: rand() * 10 };
            const shaft = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
            const w = 0.8 + rand() * 1.8;
            shaft.scale.set(w, 11, 1);
            shaft.position.set(-8 + i * 2.6 + rand(), 1.5, -2 - rand() * 5);
            shaft.rotation.z = 0.22 + (rand() - 0.5) * 0.1;
            this.group.add(shaft);
        }
    }

    buildSurface() {
        // La superficie vista da sotto: increspature luminose che sfumano in lontananza.
        const mat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            fog: false,
            uniforms: { uTime: shared.uTime },
            vertexShader: /* glsl */ `
                varying vec3 vWorld;
                void main() {
                    vec4 w = modelMatrix * vec4(position, 1.0);
                    vWorld = w.xyz;
                    gl_Position = projectionMatrix * viewMatrix * w;
                }`,
            fragmentShader: /* glsl */ `
                uniform float uTime;
                varying vec3 vWorld;
                float wave(vec2 p) {
                    return sin(p.x * 1.3 + uTime * 0.6) * sin(p.y * 1.1 - uTime * 0.5)
                         + 0.5 * sin(p.x * 2.7 - p.y * 1.9 + uTime * 0.9);
                }
                void main() {
                    vec2 p = vWorld.xz * 0.9;
                    float w = wave(p) + 0.5 * wave(p * 2.3 + 4.0);
                    float lines = pow(1.0 - abs(w) * 0.6, 6.0);
                    float d = length(vWorld.xz - cameraPosition.xz);
                    float fade = exp(-d * 0.07);
                    vec3 col = vec3(0.6, 0.92, 0.9) * (0.08 + lines * 0.35) * fade;
                    gl_FragColor = vec4(col, 1.0);
                }`,
        });
        const surface = new THREE.Mesh(new THREE.PlaneGeometry(90, 60), mat);
        surface.rotation.x = Math.PI / 2;
        surface.position.y = 5.4;
        this.group.add(surface);
    }

    buildParticles() {
        const count = this.quality === "low" ? 350 : 800;
        const pos = new Float32Array(count * 3);
        const rand = this.rand;
        for (let i = 0; i < count; i++) {
            pos[i * 3] = (rand() - 0.5) * 24;
            pos[i * 3 + 1] = FLOOR_Y + rand() * 7.5;
            pos[i * 3 + 2] = -8 + rand() * 13;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        const mat = new THREE.PointsMaterial({
            size: 0.04,
            map: createSoftSprite(),
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
            color: "#d8f4ee",
        });
        this.particles = new THREE.Points(geo, mat);
        this.group.add(this.particles);
    }

    buildBubbles() {
        const count = 40;
        const geo = new THREE.SphereGeometry(1, 16, 12);
        const mat = new THREE.MeshPhysicalMaterial({
            color: "#ffffff",
            roughness: 0.02,
            metalness: 0,
            transparent: true,
            opacity: 0.28,
            clearcoat: 1,
            envMapIntensity: 2.5,
            depthWrite: false,
        });
        this.bubbleMesh = new THREE.InstancedMesh(geo, mat, count);
        this.bubbleMesh.frustumCulled = false;
        this.bubbleSource = new THREE.Vector3(-4.6, this.floorAt(-4.6, -2.4) + 0.1, -2.4);
        this.bubbleData = Array.from({ length: count }, () => ({
            y: this.rand() * 7.5,
            speed: 0.7 + this.rand() * 0.8,
            size: 0.025 + this.rand() * 0.05,
            phase: this.rand() * 10,
        }));
        this.group.add(this.bubbleMesh);

        // Pietra porosa del diffusore.
        const stone = new THREE.Mesh(
            new THREE.CylinderGeometry(0.16, 0.2, 0.14, 20),
            enhance(new THREE.MeshStandardMaterial({ color: "#7c7d80", roughness: 0.95 }), { caustics: 0.8 }),
        );
        stone.position.copy(this.bubbleSource).setY(this.bubbleSource.y - 0.03);
        stone.castShadow = stone.receiveShadow = true;
        this.group.add(stone);
    }

    /** Limiti in cui può nuotare l'axolotl, dati i limiti visibili della camera. */
    bounds(halfWidth) {
        const w = Math.max(1.2, halfWidth - 1.3);
        return { minX: -w, maxX: w, minY: FLOOR_Y + 0.45, maxY: 2.6, minZ: -2.4, maxZ: 1.4 };
    }

    update(dt, time, motion) {
        // Particelle in lenta deriva.
        const pos = this.particles.geometry.attributes.position;
        const arr = pos.array;
        for (let i = 0; i < arr.length; i += 3) {
            arr[i] += Math.sin(time * 0.2 + i) * 0.0015 * motion;
            arr[i + 1] += (0.012 + Math.sin(time * 0.3 + i * 0.37) * 0.01) * dt * motion;
            if (arr[i + 1] > 5.2) arr[i + 1] = FLOOR_Y;
        }
        pos.needsUpdate = true;

        // Bolle del diffusore.
        const m = new THREE.Matrix4();
        const p = new THREE.Vector3();
        const s = new THREE.Vector3();
        const q = new THREE.Quaternion();
        this.bubbleData.forEach((b, i) => {
            b.y += b.speed * dt * (0.4 + motion * 0.6);
            if (b.y > 7.7) b.y = 0;
            const wob = Math.sin(time * 4 + b.phase) * 0.04 * b.y * 0.3;
            p.set(this.bubbleSource.x + wob + Math.sin(b.phase) * 0.05, this.bubbleSource.y + b.y, this.bubbleSource.z + Math.cos(time * 3 + b.phase) * 0.03);
            const grow = b.size * (1 + b.y * 0.06);
            s.set(grow, grow * (0.9 + Math.sin(time * 9 + b.phase) * 0.06), grow);
            m.compose(p, q, s);
            this.bubbleMesh.setMatrixAt(i, m);
        });
        this.bubbleMesh.instanceMatrix.needsUpdate = true;
    }
}

export { FLOOR_Y };
