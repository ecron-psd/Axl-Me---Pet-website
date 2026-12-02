import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const stage = document.querySelector("#stage");
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x07040a, 13, 24);
scene.add(new THREE.HemisphereLight(0x8890b8, 0x0a0406, 0.8));

for (const [color, intensity, position] of [
    [0xc4d0ff, 2.2, [-2, 6, 4]],
    [0xff1a2a, 4, [3, 1, -5]],
]) {
    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(...position);
    scene.add(light);
}

const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
const cameraDirection = new THREE.Vector3(0.18, 0.08, 1).normalize();
const cameraTarget = new THREE.Vector3(0, -0.25, 0);
const sphereGeometry = new THREE.SphereGeometry(1, 32, 24);
const boneGeometry = new THREE.CylinderGeometry(0.55, 1, 1, 12);
const up = new THREE.Vector3(0, 1, 0);

function makeMaterial(color, roughness = 0.55) {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.08 });
}

const colors = {
    body: makeMaterial(0x1c1418, 0.38),
    wing: new THREE.MeshStandardMaterial({
        color: 0x320810, roughness: 0.68, side: THREE.DoubleSide,
    }),
    belly: makeMaterial(0x6e0f17),
    bone: makeMaterial(0x2a2026),
    ice: makeMaterial(0x7feaff, 0.25),
    white: makeMaterial(0xe8e2d8, 0.3),
    dark: makeMaterial(0x050307, 0.2),
};

function addSphere(parent, size, position, material) {
    const mesh = new THREE.Mesh(sphereGeometry, material);
    mesh.scale.set(...size);
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
}

function addBone(parent, start, end, radius, material) {
    const from = new THREE.Vector3(...start);
    const to = new THREE.Vector3(...end);
    const direction = to.clone().sub(from);
    const length = direction.length();
    const bone = new THREE.Group();
    const shaft = new THREE.Mesh(boneGeometry, material);
    shaft.scale.set(radius, length, radius);
    shaft.position.y = length / 2;
    bone.add(shaft);

    for (const y of [0, length]) {
        const joint = new THREE.Mesh(sphereGeometry, material);
        joint.scale.setScalar(radius * (y ? 0.55 : 1));
        joint.position.y = y;
        bone.add(joint);
    }

    bone.position.copy(from);
    bone.quaternion.setFromUnitVectors(up, direction.normalize());
    parent.add(bone);
    return bone;
}

class DragonWing {
    constructor(parent, side) {
        this.group = new THREE.Group();
        this.group.position.set(side * 0.38, 0.38, -0.12);
        this.group.scale.x = side;
        parent.add(this.group);

        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.quadraticCurveTo(0.5, 0.12, 1.3, 0.46);
        shape.quadraticCurveTo(1.75, 0.57, 2.05, 0.16);
        shape.quadraticCurveTo(2.02, -0.04, 1.78, -0.24);
        shape.quadraticCurveTo(1.7, -0.45, 1.58, -0.58);
        shape.quadraticCurveTo(1.38, -0.45, 1.18, -0.34);
        shape.quadraticCurveTo(0.95, -0.55, 0.76, -0.5);
        shape.quadraticCurveTo(0.56, -0.28, 0.4, -0.24);
        shape.quadraticCurveTo(0.14, -0.16, 0, 0);

        const membrane = new THREE.ExtrudeGeometry(shape, {
            depth: 0.06, bevelEnabled: true, bevelSegments: 3,
            steps: 1, bevelSize: 0.025, bevelThickness: 0.02, curveSegments: 10,
        });
        membrane.translate(0, 0, -0.03);
        this.group.add(new THREE.Mesh(membrane, colors.wing));

        addBone(this.group, [0, 0, 0.04], [1.32, 0.42, 0.04], 0.14, colors.body);
        for (const [x, y] of [[2.05, 0.16], [1.78, -0.24], [1.58, -0.58], [1.18, -0.34]]) {
            addBone(this.group, [1.3, 0.42, 0.045], [x, y, 0.045], 0.045, colors.bone);
        }
    }

    update(time, delta, offset, motionScale) {
        const phase = time * 2.8 + offset;
        const flap = Math.sin(phase);
        this.group.rotation.z = THREE.MathUtils.damp(
            this.group.rotation.z, flap * 0.28 * motionScale, 7, delta,
        );
        this.group.rotation.y = Math.sin(phase - 0.35) * 0.05 * motionScale;
    }
}

class DragonTail {
    constructor(parent) {
        this.segments = [];
        let joint = parent;

        for (let i = 0; i < 6; i++) {
            const segment = new THREE.Group();
            segment.position.set(0, i === 0 ? -0.82 : -0.38, -0.04);
            joint.add(segment);
            addBone(segment, [0, 0, 0], [0, -0.48, -0.08], 0.22 - i * 0.026, colors.body);
            if (i === 5) addBone(segment, [0, -0.38, -0.07], [0, -0.8, 0.03], 0.12, colors.belly);
            this.segments.push(segment);
            joint = segment;
        }
    }

    update(time, motionScale) {
        this.segments.forEach((segment, index) => {
            segment.rotation.y = Math.sin(time * 1.6 - index * 0.55) * 0.08 * motionScale;
            segment.rotation.x = Math.sin(time * 1.8 - index * 0.4) * 0.035 * motionScale;
        });
    }
}

class Dragon {
    constructor() {
        this.group = new THREE.Group();
        this.body = new THREE.Group();
        this.group.add(this.body);

        const profile = new THREE.SplineCurve([
            [0.12, 0.96], [0.2, 0.78], [0.44, 0.55], [0.47, 0.3],
            [0.34, 0.04], [0.3, -0.42], [0.35, -0.68], [0.2, -0.94], [0.12, -1.02],
        ].map(([radius, y]) => new THREE.Vector2(radius, y)));
        const torso = new THREE.Mesh(
            new THREE.LatheGeometry(profile.getPoints(48), 40),
            colors.body,
        );
        this.body.add(torso);
        addSphere(this.body, [0.27, 0.57, 0.09], [0, -0.12, 0.31], colors.belly);
        addSphere(this.body, [0.56, 0.34, 0.36], [0, 0.42, 0], colors.body);
        addSphere(this.body, [0.34, 0.23, 0.28], [0, -0.66, 0], colors.body);

        this.head = new THREE.Group();
        this.head.position.set(0, 1.05, 0.14);
        this.group.add(this.head);
        addSphere(this.head, [0.38, 0.34, 0.35], [0, 0.12, 0], colors.body);
        addSphere(this.head, [0.25, 0.18, 0.54], [0, -0.02, 0.39], colors.belly);
        addSphere(this.head, [0.24, 0.1, 0.38], [0, -0.2, 0.43], colors.body);

        for (const side of [-1, 1]) {
            addSphere(this.head, [0.15, 0.16, 0.08], [side * 0.25, 0.2, 0.25], colors.white);
            addSphere(this.head, [0.07, 0.09, 0.04], [side * 0.25, 0.2, 0.32], colors.ice);
            addSphere(this.head, [0.025, 0.07, 0.025], [side * 0.25, 0.2, 0.36], colors.dark);
            addSphere(this.head, [0.035, 0.025, 0.025], [side * 0.12, 0.08, 0.88], colors.dark);
            addBone(this.head, [side * 0.25, 0.3, -0.03], [side * 0.7, 0.66, -0.12], 0.13, colors.bone);
            addBone(this.body, [side * 0.4, 0.48, 0], [side * 0.72, 0.12, 0.2], 0.12, colors.bone);
            addBone(this.body, [side * 0.72, 0.12, 0.2], [side * 0.84, 0.17, 0.35], 0.055, colors.dark);
        }

        this.wings = [-1, 1].map((side) => new DragonWing(this.body, side));
        this.tail = new DragonTail(this.body);
    }

    update(time, delta, pointer, motionScale) {
        this.head.rotation.y = THREE.MathUtils.damp(this.head.rotation.y, pointer.x * 0.45, 4, delta);
        this.head.rotation.x = THREE.MathUtils.damp(this.head.rotation.x, -pointer.y * 0.25, 4, delta);
        this.body.rotation.y = THREE.MathUtils.damp(this.body.rotation.y, pointer.x * 0.12, 2, delta);
        this.body.position.y = Math.sin(time * 2) * 0.035 * motionScale;
        this.wings.forEach((wing, index) =>
            wing.update(time, delta, index * Math.PI, motionScale),
        );
        this.tail.update(time, motionScale);
    }
}

const dragon = new Dragon();
scene.add(dragon.group);

const pointer = new THREE.Vector2();
let frameId = 0;
const clock = new THREE.Clock();
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

window.addEventListener("pointermove", (event) => {
    pointer.set(
        (event.clientX / innerWidth) * 2 - 1,
        1 - (event.clientY / innerHeight) * 2,
    );
});
window.addEventListener("pointerout", (event) => {
    if (!event.relatedTarget) pointer.set(0, 0);
});

function resize() {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const aspect = width / height;
    renderer.setSize(width, height);
    camera.aspect = aspect;
    const distance = Math.max(14, 4.8 / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * aspect));
    camera.position.copy(cameraTarget).addScaledVector(cameraDirection, distance);
    camera.lookAt(cameraTarget);
    camera.updateProjectionMatrix();
}

new ResizeObserver(resize).observe(stage);

function animate() {
    frameId = 0;
    if (document.hidden) return;

    const delta = Math.min(clock.getDelta(), 0.05);
    const time = clock.elapsedTime;
    dragon.update(time, delta, pointer, prefersReducedMotion.matches ? 0.25 : 1);

    renderer.render(scene, camera);
    frameId = requestAnimationFrame(animate);
}

document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        cancelAnimationFrame(frameId);
        frameId = 0;
    } else if (!frameId) {
        clock.getDelta();
        frameId = requestAnimationFrame(animate);
    }
});

resize();
renderer.render(scene, camera);
frameId = requestAnimationFrame(animate);
