// Parametri dell'indirizzo per le prove. In uso normale non fanno nulla.
//   ?cam=close|side     inquadratura fissa
//   ?pose=lie&mood=sad  Axl fermo in una posa e in un umore
//   ?g=wave             fa partire un gesto
//   ?act=feed:fragola,pouf,sofa,bag,xylo,mirror,ball,music,next,lights,lamp:0,tray,album,head,belly
//   ?warm=10            simula 10 secondi prima del primo fotogramma
//   ?debug              espone window.__axo
const STEP = 0.05;

const CAMERAS = {
    close: { base: [1.0, 0.2, 6.5], look: -0.4, yaw: 0.25 },
    side: { base: [6, -0.4, 2.5], look: -1.0, yaw: Math.PI / 2 },
};

export function applyTestParams(params, { world, view, ui, simulate }) {
    const { axo, behavior, env, interactions } = world;
    const run = (seconds) => {
        for (let i = 0; i < seconds / STEP; i++) simulate(STEP);
    };

    const cam = CAMERAS[params.get("cam")];
    if (cam) {
        view.fixed = true;
        view.base.set(...cam.base);
        view.look.set(0, cam.look, 0);
        axo.root.position.set(0, env.floorAt(0, 0), 0);
        axo.yaw = cam.yaw;
    }
    if (params.has("pose")) {
        world.frozen = true;
        axo.pose = params.get("pose");
        axo.moodKey = params.get("mood") || (axo.pose === "sleep" ? "asleep" : "calm");
        axo.look = world.camera.position;
    }

    const actions = {
        feed: (kind) => interactions.feedInFront(kind || ui.food),
        ball: () => interactions.kickBall({ x: 0.3, z: -1 }),
        music: () => interactions.toggleMusic(),
        next: () => interactions.toggleMusic(undefined, true),
        lights: () => interactions.toggleLights(),
        lamp: (i) => interactions.toggleLights(undefined, Number(i)),
        tray: () => ui.toggleFood(),
        album: () => ui.openDialog("album"),
        head: () => interactions.pet("head"),
        belly: () => interactions.pet("belly"),
    };
    for (const kind of ["pouf", "sofa", "bag", "xylo", "mirror"]) actions[kind] = () => interactions.invite(kind);
    for (const entry of (params.get("act") || "").split(",")) {
        const [name, arg] = entry.split(":");
        actions[name]?.(arg);
    }

    if (params.has("g")) axo.play(params.get("g"), { mirror: 1 });
    if (params.has("warm")) run(parseFloat(params.get("warm")));
    if (params.has("debug")) window.__axo = { ...world, world, behavior, ui, view, actions, run };
}
