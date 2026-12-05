/* =====================================================================
   RUFF RYDERZ — Trials-style ATV game (internal id: ruffryderz).
   Side-on physics (planck.js) with a 3D look (three.js), seeded random
   tracks, checkpoints, ragdoll bails. Rider: Mixamo-rigged GLB leaned
   in code with IK so hands and feet stay on the ATV.
   Mounted by js/apps/ruffryderz.js:  RuffRyderz.mount(root, HOST)
     HOST.model(name)  -> url of media/games/ruffryderz/<name>.glb
     HOST.audio()      -> the phone's shared AudioContext
     HOST.finished({ tickets, medal })   called once per finished track
   ===================================================================== */
window.RuffRyderz = { mount: function (root, HOST) {
'use strict';
HOST = HOST || {};
const THREE = window.THREE, planck = window.planck;
const { Vec2, World, Box, Circle, Chain, WheelJoint, RevoluteJoint } = planck;
const offs = []; let alive = true, rafId = 0;
const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); offs.push(() => t.removeEventListener(ev, fn, o)); };
// this phone's three.js (r147) defaults to legacy colour handling; use proper sRGB while the game runs
const CM = THREE.ColorManagement, oldLegacy = CM ? CM.legacyMode : undefined;
if (CM) CM.legacyMode = false;
// merge non-indexed copies of geometries that share the same attributes
function mergeGeometries(list) {
  const gs = list.map(g => g.index ? g.toNonIndexed() : g), names = Object.keys(gs[0].attributes), out = new THREE.BufferGeometry();
  names.forEach(n => {
    const size = gs[0].attributes[n].itemSize, total = gs.reduce((s, g) => s + g.attributes[n].array.length, 0), arr = new Float32Array(total);
    let o = 0; gs.forEach(g => { arr.set(g.attributes[n].array, o); o += g.attributes[n].array.length; });
    out.setAttribute(n, new THREE.BufferAttribute(arr, size));
  });
  return out;
}

// ---------------------------------------------------------------- config
const CFG = {
  S: 0.14,              // model units -> meters (both GLBs share one scale)
  gravity: -15,
  topSpeed: 17,         // m/s
  motorTorque: 12,
  wheelieMax: .55,      // past this pitch (vs the ground under the rear wheel) the throttle is eased off
  launch: .7,           // fraction of torque at standstill (ramps to full by ~6 m/s)
  brakeTorque: 14,
  reverseSpeed: 3.5,
  suspHz: 4.2, suspDamp: 0.75,
  airSpin: 4.6, airGain: 10,     // tilt in the air (target rad/s, responsiveness)
  groundSpin: 1.4, groundGain: 1,
  chunks: 18, cpEvery: 3,
  viewW: 8.5, viewHmin: 7.5,     // meters visible across / tall at minimum
  models: { kart: 'media/games/ruffryderz/atv.glb', rider: 'media/games/ruffryderz/ryder.glb' },
  finishTickets: 1000,  // drink tickets for finishing the whole track (any medal)
};

// ---------------------------------------------------------------- dom
const $ = id => root.querySelector('#rr-' + id);
const ui = {
  hud: $('hud'), pads: $('pads'), time: $('time'), faults: $('faults'), fill: $('fill'), bar: $('bar'),
  toast: $('toast'), startOv: $('startOv'), endOv: $('endOv'), load: $('load'), seed: $('seedTxt'),
  ride: $('rideBtn'), quitOv: $('quitOv'), cp: $('cpBtn'), snd: $('sndBtn'), gas: $('gas'), brake: $('brake'),
};

// ---------------------------------------------------------------- renderer / scene
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.outputEncoding = THREE.sRGBEncoding;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 600);
let camDist = 40;

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const skyTex = canvasTex(4, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#1b1026'); gr.addColorStop(.45, '#5a2a5e'); gr.addColorStop(.75, '#d8613a'); gr.addColorStop(1, '#ffb15a');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, false);
skyTex.magFilter = THREE.LinearFilter;
scene.background = skyTex;
scene.fog = new THREE.Fog(0x9c4a4f, 60, 220);
scene.add(new THREE.HemisphereLight(0xffd2a8, 0x3a1830, 1.6 / Math.PI));   // r147 legacy light units
const sun = new THREE.DirectionalLight(0xffe0b8, 1.8 / Math.PI); sun.position.set(-6, 10, 12); scene.add(sun);

const dirtTex = canvasTex(64, 64, (g, w, h) => {
  const bands = ['#6b3a26', '#7a4430', '#5d3020', '#86503a', '#6f3c28'];
  for (let y = 0; y < h; y++) { g.fillStyle = bands[Math.floor(y / 8) % bands.length]; g.fillRect(0, y, w, 1); }
  for (let i = 0; i < 260; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(0,0,0,.18)' : 'rgba(255,220,180,.10)'; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 2, 2); }
});
const grassTex = canvasTex(32, 32, (g, w, h) => {
  g.fillStyle = '#8a5a34'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 160; i++) { g.fillStyle = ['#a06a3c', '#74482a', '#b9834d'][i % 3]; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 2, 2); }
});
const crateTex = canvasTex(32, 32, (g, w, h) => {
  g.fillStyle = '#b07a3a'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#5a3412'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, w - 3, h - 3);
  g.beginPath(); g.moveTo(2, 2); g.lineTo(w - 2, h - 2); g.moveTo(w - 2, 2); g.lineTo(2, h - 2); g.stroke();
}, false);
const checkTex = canvasTex(16, 8, (g, w, h) => {
  for (let x = 0; x < w; x += 2) for (let y = 0; y < h; y += 2) { g.fillStyle = ((x + y) / 2) % 2 ? '#111' : '#fff'; g.fillRect(x, y, 2, 2); }
}, false);

// ---------------------------------------------------------------- input
const input = { gas: false, brake: false };
function bindPad(el, key) {
  const on = e => { e.preventDefault(); input[key] = true; el.classList.add('on'); el.setPointerCapture?.(e.pointerId); audioInit(); };
  const off = e => { input[key] = false; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
  el.addEventListener('contextmenu', e => e.preventDefault());
}
bindPad(ui.gas, 'gas'); bindPad(ui.brake, 'brake');
const keyMap = { ArrowRight: 'gas', ArrowUp: 'gas', KeyD: 'gas', KeyW: 'gas', ArrowLeft: 'brake', ArrowDown: 'brake', KeyA: 'brake', KeyS: 'brake' };
on(window, 'keydown', e => {
  if (keyMap[e.code]) { input[keyMap[e.code]] = true; audioInit(); e.preventDefault(); }
  if (e.code === 'KeyR' && G.state === 'play') manualRespawn();
});
on(window, 'keyup', e => { if (keyMap[e.code]) input[keyMap[e.code]] = false; });
on(window, 'blur', () => { input.gas = input.brake = false; });

// ---------------------------------------------------------------- audio (tiny engine synth)
let AC = null, eng = null, muted = false;
try { muted = localStorage.getItem('ruff:muted') === '1'; } catch (e) {}
ui.snd.textContent = muted ? 'MUTE' : 'SND';
function audioInit() {
  if (AC) return;
  try {
    AC = HOST.audio ? HOST.audio() : new (window.AudioContext || window.webkitAudioContext)();
    if (!AC) return;
    if (AC.state === 'suspended' && AC.resume) AC.resume();
    const o1 = AC.createOscillator(), o2 = AC.createOscillator(), f = AC.createBiquadFilter(), gN = AC.createGain();
    o1.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 700; gN.gain.value = 0;
    o1.connect(f); o2.connect(f); f.connect(gN); gN.connect(AC.destination); o1.start(); o2.start();
    eng = { o1, o2, f, g: gN };
  } catch (e) { AC = null; }
}
function thud() {
  if (!AC || muted) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
  o.type = 'triangle'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + .35);
  g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .4);
  o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + .45);
}
ui.snd.addEventListener('click', () => {
  audioInit(); muted = !muted; ui.snd.textContent = muted ? 'MUTE' : 'SND';
  try { localStorage.setItem('ruff:muted', muted ? '1' : '0'); } catch (e) {}
});

// ---------------------------------------------------------------- seeded track generator
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

function genTrack(seed) {
  const R = mulberry32(seed), rr = (a, b) => a + R() * (b - a);
  const P = []; let x = -16, y = 0;
  const add = (nx, ny) => { const l = P[P.length - 1]; if (l && Math.hypot(nx - l[0], ny - l[1]) < 0.02) return; P.push([nx, ny]); x = nx; y = ny; };
  const curve = (len, h, fn, n = 12) => { const x0 = x, y0 = y; for (let k = 1; k <= n; k++) { const t = k / n; add(x0 + len * t, y0 + h * fn(t)); } };
  const crates = [], cps = [], chunks = [];
  // climbable ledge: short vertical lip, then a steep ramp (a sheer face taller than a wheel can't be climbed)
  const bevel = rise => { const lip = Math.min(rise, .12); add(x, y + lip); if (rise > lip) add(x + (rise - lip) * 1.3, y + rise - lip); };
  P.push([-16, 10]); add(-16, 0); add(12, 0);
  cps.push({ x: 0, y: 0 });
  if (CFG.debugFlat) { add(400, 0); P.push([400, 10]); return { seed, points: P, crates, cps, finishX: 380, finishY: 0, par: 50 }; }

  const G = {
    bumps(d) { const n = Math.floor(rr(3, 5)); for (let i = 0; i < n; i++) curve(rr(2.6, 4), rr(.18, .34) + d * .24, t => Math.sin(Math.PI * t), 10); },
    rough(d) { const len = rr(6, 10), x0 = x, b = y; for (let s = .6; s < len; s += .6) add(x0 + s, b + rr(0, .16 + d * .26)); add(x0 + len, b); },
    kicker(d) { const L = rr(3.5, 5), h = rr(.8, 1.3) + d * .8; curve(L, h, t => t ** 1.6, 10); add(x + .4, y); add(x, y - h - rr(0, 1.2) * d); },
    gap(d) { const b = y, h = rr(1, 1.5) + d * .6, g = rr(2, 3) + d * 2.6; curve(rr(3.5, 4.5), h, t => t ** 1.6, 10); add(x + .4, y); add(x, b - 3); add(x + g, b - 3); add(x, b + h - .5); curve(rr(4, 6), -(h - .5), t => t, 6); },
    stairsUp(d) { const n = Math.floor(rr(3, 6)), rise = rr(.18, .3) + d * .16, run = rr(1.1, 1.7); for (let i = 0; i < n; i++) { bevel(rise); add(x + run, y); } },
    stairsDown(d) { const n = Math.floor(rr(3, 6)), rise = rr(.25, .4) + d * .3, run = rr(1, 1.6); for (let i = 0; i < n; i++) { add(x, y - rise); add(x + run, y); } },
    hill(d) { const H = rr(2.5, 4) + d * 2.5; curve(Math.max(rr(12, 18), H * 4), H, t => Math.sin(Math.PI * t) ** 2, 26); },
    valley(d) { const D = rr(2, 3.5) + d * 2; curve(Math.max(rr(10, 16), D * 4), -D, t => Math.sin(Math.PI * t) ** 2, 22); },
    step(d) { const r = rr(.3, .5) + d * .35; bevel(r); add(x + rr(3, 5), y); add(x, y - r * rr(.5, 1.6)); },
    table(d) { const H = rr(1.2, 2) + d * 1.2; curve(H * 1.6, H, t => t, 4); add(x + rr(3, 6) + d * 4, y); curve(H * 1.4, -H, t => t, 4); },
    crates(d) { const len = rr(7, 10), x0 = x, s = .5, n = Math.floor(rr(2, 3.5) + d * 2); add(x0 + len, y); for (let i = 0; i < n; i++) { const cx = x0 + 1.5 + (len - 3) * (i + R() * .5) / n; const stack = R() < .15 + d * .3 ? 2 : 1; for (let k = 0; k < stack; k++) crates.push({ x: cx, y: y + s / 2 + k * s + .01, s }); } },
    drop(d) { add(x + 1, y); add(x, y - (rr(1.2, 2.2) + d * 2)); add(x + 2, y); },
  };
  const easy = ['bumps', 'rough', 'table', 'hill', 'step'];
  const all = Object.keys(G);
  let last = '';
  for (let i = 0; i < CFG.chunks; i++) {
    const d = i / (CFG.chunks - 1);
    if (i > 0 && i % CFG.cpEvery === 0) { add(x + 3, y); cps.push({ x: x - 1.6, y }); add(x + 2, y); }
    const pool = i < 2 ? easy : all;
    let t; do t = pool[Math.floor(R() * pool.length)]; while (t === last);
    last = t; chunks.push({ t, x0: x }); G[t](d);
    add(x + rr(2.5, 4), y);
  }
  add(x + 8, y); const finishX = x - 2, finishY = y; add(x + 34, y); P.push([x, y + 10]);
  return { seed, points: P, crates, cps, chunks, finishX, finishY, par: Math.round(finishX / 6.3) };
}

// ---------------------------------------------------------------- models
const loader = new THREE.GLTFLoader();
const loadOne = (url, i) => new Promise((res, rej) => {
  const emb = window.RUFF_MODELS && window.RUFF_MODELS[i];   // optional embedded copy (base64) for hosts that can't serve .glb
  if (emb) { const bin = Uint8Array.from(atob(emb), c => c.charCodeAt(0)); loadPct[i] = 1; showLoad(); return loader.parse(bin.buffer, '', res, rej); }
  loader.load(url, res, ev => { if (ev.lengthComputable) loadPct[i] = ev.loaded / ev.total; showLoad(); }, rej);
});
const loadPct = [0, 0];
function showLoad() { ui.load.textContent = `Loading models ${Math.round((loadPct[0] + loadPct[1]) * 50)}%`; }

const M = {}; // model data
const atvGroup = new THREE.Group(); atvGroup.scale.setScalar(CFG.S); scene.add(atvGroup);
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const ZAX = new THREE.Vector3(0, 0, 1);

function lambertize(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const nm = mats.map(m => new THREE.MeshLambertMaterial({ color: m.color ? m.color.clone() : 0xffffff, map: m.map || null, side: m.side, transparent: m.transparent, alphaTest: m.alphaTest }));
    o.material = Array.isArray(o.material) ? nm : nm[0];
    if (o.isSkinnedMesh) o.frustumCulled = false;
  });
}

function setupModels(kart, rider) {
  const atvRoot = kart.scene, riderRoot = rider.scene;
  lambertize(atvRoot); lambertize(riderRoot);
  // wheels: recentre each onto a pivot at its axle
  const wheels = [];
  [...atvRoot.children].forEach(o => {
    if (!/wheel/i.test(o.name)) return;
    const bb = new THREE.Box3().setFromObject(o), c = bb.getCenter(V());
    const pivot = new THREE.Group(); pivot.position.copy(c); atvRoot.add(pivot);
    pivot.add(o); o.position.sub(c);
    wheels.push({ pivot, c, r: (bb.max.y - bb.min.y) / 2 });
  });
  if (wheels.length < 2) throw new Error('ATV GLB needs meshes named wheel_*');
  const midX = wheels.reduce((s, w) => s + w.c.x, 0) / wheels.length;
  const front = wheels.filter(w => w.c.x > midX), rear = wheels.filter(w => w.c.x <= midX);
  const avg = arr => ({ x: arr.reduce((s, w) => s + w.c.x, 0) / arr.length, y: arr.reduce((s, w) => s + w.c.y, 0) / arr.length });
  M.wheel = { bottom: Math.min(...wheels.map(w => w.c.y - w.r)), r: wheels[0].r, front: { ...avg(front), pivots: front.map(w => w.pivot) }, rear: { ...avg(rear), pivots: rear.map(w => w.pivot) } };
  // body bounds (non-wheel)
  const bodyBox = new THREE.Box3();
  atvRoot.children.forEach(o => { if (o.isMesh || (o.isGroup && o.children.some(ch => ch.isMesh) && !wheels.some(w => w.pivot === o))) bodyBox.expandByObject(o); });
  M.body = bodyBox;

  atvGroup.add(atvRoot); atvGroup.add(riderRoot);
  M.atvRoot = atvRoot; M.riderRoot = riderRoot;

  // bones
  const B = {};
  riderRoot.traverse(o => { if (o.isBone) B[o.name.replace(/^mixamorig[:_]?/i, '')] = o; });
  const need = ['Hips', 'Spine1', 'Neck', 'Head', 'HeadTop_End', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
  const miss = need.filter(n => !B[n]); if (miss.length) throw new Error('Rider missing bones: ' + miss.join(', '));
  M.B = B;
  // neutral pose from the clip (frame 0), snapshotted; mixer never updated again
  const clip = rider.animations.find(a => /N(UE|EU)TRAL/i.test(a.name)) || rider.animations[0];
  if (clip) { const mixer = new THREE.AnimationMixer(riderRoot); mixer.clipAction(clip).play(); mixer.update(0); }
  M.neutral = []; riderRoot.traverse(o => { if (o.isBone) M.neutral.push([o, o.position.clone(), o.quaternion.clone()]); });
  atvGroup.updateMatrixWorld(true);
  const L = n => atvGroup.worldToLocal(B[n].getWorldPosition(V()));   // in model units
  M.loc = {}; ['Hips', 'Neck', 'Head', 'HeadTop_End', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot'].forEach(n => M.loc[n] = L(n));
}

function restoreNeutral() { for (const [b, p, q] of M.neutral) { b.position.copy(p); b.quaternion.copy(q); } }

// ---------------------------------------------------------------- rider lean + IK
const _q = Q(), _q2 = Q(), _v = V();
function setWorldQuat(bone, qw) { bone.parent.getWorldQuaternion(_q); bone.quaternion.copy(_q.invert().multiply(qw)); bone.updateMatrixWorld(true); }
function rotateWorld(bone, angle) { _q2.setFromAxisAngle(ZAX, angle); setWorldQuat(bone, _q2.multiply(bone.getWorldQuaternion(Q()))); }
function twoBoneIK(a, b, c, T) {
  const A = a.getWorldPosition(V()), Bp = b.getWorldPosition(V()), C = c.getWorldPosition(V());
  const la = A.distanceTo(Bp), lb = Bp.distanceTo(C);
  const dir = T.clone().sub(A); let dist = dir.length(); if (dist < 1e-6) return;
  dir.divideScalar(dist); dist = THREE.MathUtils.clamp(dist, Math.abs(la - lb) + 1e-4, la + lb - 1e-4);
  const ab = Bp.clone().sub(A), pole = ab.clone().sub(dir.clone().multiplyScalar(ab.dot(dir)));
  if (pole.lengthSq() < 1e-10) pole.set(0, 1, 0); pole.normalize();
  const cosA = (la * la + dist * dist - lb * lb) / (2 * la * dist), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const Bn = A.clone().addScaledVector(dir, cosA * la).addScaledVector(pole, sinA * la);
  setWorldQuat(a, Q().setFromUnitVectors(ab.normalize(), Bn.sub(A).normalize()).multiply(a.getWorldQuaternion(Q())));
  const B2 = b.getWorldPosition(V()), C2 = c.getWorldPosition(V());
  setWorldQuat(b, Q().setFromUnitVectors(C2.sub(B2).normalize(), T.clone().sub(B2).normalize()).multiply(b.getWorldQuaternion(Q())));
}
function poseRider(lean) {     // lean > 0 = back, < 0 = forward (radians-ish)
  const B = M.B, loc = M.loc;
  restoreNeutral(); M.riderRoot.updateMatrixWorld(true);
  const back = Math.max(0, lean), fwd = Math.max(0, -lean);
  const off = new THREE.Vector3(-3.2 * back + 3.4 * fwd, -0.4 * back + 2.6 * fwd, 0);
  const hw = atvGroup.localToWorld(loc.Hips.clone().add(off));
  B.Hips.position.copy(B.Hips.parent.worldToLocal(hw)); B.Hips.updateMatrixWorld(true);
  rotateWorld(B.Hips, lean * 0.75);
  rotateWorld(B.Spine1, lean * 0.45);
  rotateWorld(B.Neck, -lean * 0.8);
  const T = n => atvGroup.localToWorld(loc[n].clone());
  twoBoneIK(B.LeftArm, B.LeftForeArm, B.LeftHand, T('LeftHand'));
  twoBoneIK(B.RightArm, B.RightForeArm, B.RightHand, T('RightHand'));
  twoBoneIK(B.LeftUpLeg, B.LeftLeg, B.LeftFoot, T('LeftFoot'));
  twoBoneIK(B.RightUpLeg, B.RightLeg, B.RightFoot, T('RightFoot'));
}

// ---------------------------------------------------------------- game state
const G = { run: 0, state: 'load', track: null, world: null, bike: null, rag: null, crates: [], cpIdx: 0, faults: 0, t: 0, timing: false,
  crashT: 0, finished: false, lean: 0, stuckT: 0, seed: 0 };
let trackMeshes = [];

function buildWorld(track) {
  const S = CFG.S;
  const w = new World({ gravity: Vec2(0, CFG.gravity) });
  const ground = w.createBody();
  ground.createFixture(new Chain(track.points.map(p => Vec2(p[0], p[1])), false), { friction: 0.95, userData: 'ground' });
  G.crates = track.crates.map(c => {
    const b = w.createDynamicBody({ position: Vec2(c.x, c.y), angularDamping: .2 });
    b.createFixture(new Box(c.s / 2, c.s / 2), { density: .5, friction: .7, userData: 'ground' });
    const m = new THREE.Mesh(new THREE.BoxGeometry(c.s, c.s, c.s), new THREE.MeshLambertMaterial({ map: crateTex }));
    scene.add(m); trackMeshes.push(m);
    return { b, m };
  });
  return w;
}

function createBike(x, y) {
  const S = CFG.S, w = G.world, wh = M.wheel, bb = M.body, loc = M.loc;
  const chassis = w.createDynamicBody({ position: Vec2(x, y), angularDamping: .25, allowSleep: false });
  // main chassis box (lower half of the body so the handlebars don't snag)
  const cx0 = bb.min.x * S + .1, cx1 = bb.max.x * S - .15, cy0 = (wh.rear.y + wh.r * .25) * S, cy1 = (bb.min.y + (bb.max.y - bb.min.y) * .7) * S;
  chassis.createFixture(new Box((cx1 - cx0) / 2, (cy1 - cy0) / 2, Vec2((cx0 + cx1) / 2, (cy0 + cy1) / 2), 0), { density: 2.4, friction: .4, filterGroupIndex: -1, userData: 'chassis' });
  // rider sensors: torso + head (touching ground = crash). They still add mass up high.
  const hp = loc.Hips, nk = loc.Neck, ht = loc.HeadTop_End, hd = loc.Head;
  const tx = (hp.x + nk.x) / 2 * S, ty = (hp.y + nk.y) / 2 * S, tl = Math.hypot(nk.x - hp.x, nk.y - hp.y) * S;
  const tang = Math.atan2(nk.y - hp.y, nk.x - hp.x);
  const torso = chassis.createFixture(new Box(tl * .42, tl * .22, Vec2(tx, ty), tang), { density: .9, isSensor: true, filterGroupIndex: -1, userData: 'rider' });
  const hr = Math.hypot(ht.x - hd.x, ht.y - hd.y) * S * .55;
  const head = chassis.createFixture(new Circle(Vec2((hd.x + ht.x) / 2 * S, (hd.y + ht.y) / 2 * S), hr), { density: .8, isSensor: true, filterGroupIndex: -1, userData: 'rider' });
  const mkWheel = d => {
    const b = w.createDynamicBody({ position: Vec2(x + d.x * S, y + d.y * S), allowSleep: false });
    b.createFixture(new Circle(wh.r * S), { density: 1.1, friction: 1.4, restitution: .02, filterGroupIndex: -1, userData: 'wheel' });
    const j = w.createJoint(new WheelJoint({ enableMotor: true, motorSpeed: 0, maxMotorTorque: .2, frequencyHz: CFG.suspHz, dampingRatio: CFG.suspDamp }, chassis, b, b.getPosition(), Vec2(0, 1)));
    return { b, j, d };
  };
  const bike = { chassis, rear: mkWheel(wh.rear), front: mkWheel(wh.front), torso, head };
  bike.Isys = chassis.getInertia() + [bike.rear, bike.front].reduce((s, wl) => s + wl.b.getMass() * ((wl.d.x * S) ** 2 + (wl.d.y * S) ** 2), 0);
  return bike;
}
function destroyBike() {
  const b = G.bike; if (!b) return;
  G.world.destroyBody(b.rear.b); G.world.destroyBody(b.front.b); G.world.destroyBody(b.chassis); G.bike = null;
}

function touching(body, filter) {
  for (let ce = body.getContactList(); ce; ce = ce.next) {
    const c = ce.contact; if (!c.isTouching()) continue;
    if (filter(c.getFixtureA(), c.getFixtureB())) return true;
  }
  return false;
}
function groundAngle(wb) {   // slope under a wheel from its contact normal, or null
  for (let ce = wb.getContactList(); ce; ce = ce.next) {
    const c = ce.contact; if (!c.isTouching()) continue;
    const fa = c.getFixtureA(), fb = c.getFixtureB();
    if (fa.getUserData() !== 'ground' && fb.getUserData() !== 'ground') continue;
    const n = c.getWorldManifold(null).normal; const sg = fa.getBody() === wb ? -1 : 1;
    return Math.atan2(-n.x * sg, n.y * sg);
  }
  return null;
}
const wheelOnGround = wb => touching(wb, (a, b) => (a.getUserData() === 'ground' || b.getUserData() === 'ground'));
const riderHit = ch => touching(ch, (a, b) => (a.getUserData() === 'rider' && b.getUserData() === 'ground') || (b.getUserData() === 'rider' && a.getUserData() === 'ground'));

// ---------------------------------------------------------------- ragdoll
const SEGS = [
  { k: 'torso', from: 'Hips', to: 'Neck', w: .5, dens: 1.4 },
  { k: 'head', from: 'Neck', to: 'HeadTop_End', p: 'torso', lim: [-.8, .6], circle: true, dens: .8 },
  { k: 'uaL', from: 'LeftArm', to: 'LeftForeArm', p: 'torso', lim: [-1.5, 2.6], w: .16, dens: 1 },
  { k: 'faL', from: 'LeftForeArm', to: 'LeftHand', p: 'uaL', lim: [-.4, 2.2], w: .14, dens: 1 },
  { k: 'uaR', from: 'RightArm', to: 'RightForeArm', p: 'torso', lim: [-1.5, 2.6], w: .16, dens: 1 },
  { k: 'faR', from: 'RightForeArm', to: 'RightHand', p: 'uaR', lim: [-.4, 2.2], w: .14, dens: 1 },
  { k: 'thL', from: 'LeftUpLeg', to: 'LeftLeg', p: 'torso', lim: [-2, 1.4], w: .2, dens: 1.2 },
  { k: 'shL', from: 'LeftLeg', to: 'LeftFoot', p: 'thL', lim: [-1, 1.4], w: .16, dens: 1.1 },
  { k: 'thR', from: 'RightUpLeg', to: 'RightLeg', p: 'torso', lim: [-2, 1.4], w: .2, dens: 1.2 },
  { k: 'shR', from: 'RightLeg', to: 'RightFoot', p: 'thR', lim: [-1, 1.4], w: .16, dens: 1.1 },
];
function startRagdoll() {
  const B = M.B, w = G.world, ch = G.bike.chassis;
  const wp = n => B[n].getWorldPosition(V());
  const unit = wp('Hips').distanceTo(wp('Neck'));
  const parts = {};
  for (const s of SEGS) {
    const A = wp(s.from), Bw = wp(s.to), mid = A.clone().add(Bw).multiplyScalar(.5);
    const len = Math.max(.05, Math.hypot(Bw.x - A.x, Bw.y - A.y)), ang = Math.atan2(Bw.y - A.y, Bw.x - A.x);
    const body = w.createDynamicBody({ position: Vec2(mid.x, mid.y), angle: ang, angularDamping: .8, linearDamping: .05 });
    const shape = s.circle ? new Circle(len * .45) : new Box(len / 2, unit * s.w / 2);
    body.createFixture(shape, { density: s.dens, friction: .7, restitution: .08, filterGroupIndex: -2, userData: 'body' });
    body.setLinearVelocity(ch.getLinearVelocityFromWorldPoint(Vec2(mid.x, mid.y)));
    body.setAngularVelocity(ch.getAngularVelocity());
    const part = { body, bone: B[s.from], a0: ang, q0: B[s.from].getWorldQuaternion(Q()) };
    if (s.k === 'torso') { part.local = body.getLocalPoint(Vec2(A.x, A.y)); part.z = A.z; }
    if (s.p) {
      const J = A; // joint at the segment's start bone
      w.createJoint(new RevoluteJoint({ enableLimit: true, lowerAngle: s.lim[0], upperAngle: s.lim[1] }, parts[s.p].body, body, Vec2(J.x, J.y)));
    }
    parts[s.k] = part;
  }
  scene.attach(M.riderRoot);          // detach from the ATV, keep world transform
  G.rag = parts;
  // ATV loses its rider: drop the sensors
  ch.destroyFixture(G.bike.torso); ch.destroyFixture(G.bike.head);
}
function syncRagdoll() {
  const parts = G.rag; if (!parts) return;
  for (const s of SEGS) {
    const p = parts[s.k], b = p.body, bone = p.bone;
    if (s.k === 'torso') {
      const hp = b.getWorldPoint(p.local);
      bone.position.copy(bone.parent.worldToLocal(_v.set(hp.x, hp.y, p.z)));
    }
    _q2.setFromAxisAngle(ZAX, b.getAngle() - p.a0);
    setWorldQuat(bone, _q2.multiply(p.q0.clone()));
  }
}
function destroyRagdoll() {
  if (!G.rag) return;
  for (const k in G.rag) G.world.destroyBody(G.rag[k].body);
  G.rag = null;
  M.riderRoot.position.set(0, 0, 0); M.riderRoot.quaternion.identity(); M.riderRoot.scale.set(1, 1, 1);
  atvGroup.add(M.riderRoot);
}

// ---------------------------------------------------------------- track visuals
function buildTrackMeshes(track) {
  for (const m of trackMeshes) { scene.remove(m); m.geometry?.dispose(); }
  trackMeshes = [];
  const P = track.points, D = 2.2, BOT = -70;
  // top surface
  const top = [], topUV = [], side = [], sideUV = [];
  for (let i = 0; i < P.length - 1; i++) {
    const [x0, y0] = P[i], [x1, y1] = P[i + 1];
    const s0 = i, u0 = x0 * .5, u1 = x1 * .5;
    top.push(x0, y0, D, x1, y1, D, x1, y1, -D, x0, y0, D, x1, y1, -D, x0, y0, -D);
    topUV.push(u0, 1, u1, 1, u1, 0, u0, 1, u1, 0, u0, 0);
    if (x1 - x0 > 1e-4) {
      side.push(x0, y0, D, x0, BOT, D, x1, BOT, D, x0, y0, D, x1, BOT, D, x1, y1, D);
      const k = .25; sideUV.push(x0 * k, y0 * k, x0 * k, BOT * k, x1 * k, BOT * k, x0 * k, y0 * k, x1 * k, BOT * k, x1 * k, y1 * k);
    }
  }
  const mk = (pos, uv, tex, color) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex, color, side: THREE.DoubleSide }));
    scene.add(m); trackMeshes.push(m);
  };
  mk(top, topUV, grassTex, 0xffffff); mk(side, sideUV, dirtTex, 0xffffff);
  // background: abstract tree-filled city (Portland vibes), seeded per track
  const R = mulberry32(track.seed ^ 0x9e3779b9), rr = (a, b) => a + R() * (b - a);
  const P2 = track.points, bx0 = -90, bx1 = track.finishX + 120;
  let yi = 0;
  const yAt = X => {          // track height at X (clamped), points are sorted by x
    if (X <= P2[1][0]) return P2[1][1];
    if (X >= P2[P2.length - 2][0]) return P2[P2.length - 2][1];
    while (yi > 0 && P2[yi][0] > X) yi--;
    while (yi < P2.length - 2 && P2[yi + 1][0] < X) yi++;
    const [a, ay] = P2[yi], [b, by] = P2[yi + 1];
    return b - a < 1e-4 ? Math.max(ay, by) : ay + (by - ay) * (X - a) / (b - a);
  };
  const ys = X => { let t = 0; for (let k = -2; k <= 2; k++) t += yAt(X + k * 8); return t / 5; };   // smoothed
  const addMesh = m => { scene.add(m); trackMeshes.push(m); return m; };
  // ground fill strips so nothing shows sky under the trees
  const strip = (z, col, lift, drop) => {
    const pos = [];
    for (let x = bx0; x < bx1; x += 6) {
      const a = ys(x) * drop + lift, b = ys(x + 6) * drop + lift;
      pos.push(x, a, z, x, -140, z, x + 6, -140, z, x, a, z, x + 6, -140, z, x + 6, b, z);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    addMesh(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col })));
  };
  // building layers: merged boxes, window texture tiled by real size
  const winTex = (face, lit) => canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = face; g.fillRect(0, 0, w, h);
    for (let y = 4; y < h; y += 16) for (let x = 4; x < w; x += 16) {
      const on = Math.random() < lit;
      g.fillStyle = on ? ['#ffd27a', '#ffb347', '#fff0b8'][Math.random() * 3 | 0] : 'rgba(0,0,0,.35)';
      g.fillRect(x, y, 8, 10);
    }
  });
  [
    { z: -42, h: [3, 10], w: [4, 8], face: '#4b2a5c', lit: .45, drop: .9 },
    { z: -72, h: [5, 16], w: [5, 10], face: '#3a2050', lit: .35, drop: .7 },
    { z: -112, h: [8, 26], w: [6, 12], face: '#2b1842', lit: .25, drop: .5 },
  ].forEach(L => {
    const parts = [];
    for (let x = bx0; x < bx1;) {
      const w = rr(...L.w), h = rr(...L.h) * (R() < .12 ? 1.7 : 1), d = rr(4, 8);
      const base = ys(x + w / 2) * L.drop - 4, top = base + h, bot = -140;
      const g = new THREE.BoxGeometry(w, top - bot, d);
      const uv = g.attributes.uv;     // scale UVs so windows keep their size (one tile = 3m)
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 3, uv.getY(i) * (top - bot) / 3);
      g.translate(x + w / 2, (top + bot) / 2, L.z - rr(0, 6));
      parts.push(g);
      x += w + rr(0, 2.5);
    }
    addMesh(new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ map: winTex(L.face, L.lit) })));
    parts.forEach(g => g.dispose());
  });
  // evergreen trees: trunk + two stacked cones, instanced per band
  const tp = [new THREE.CylinderGeometry(.06, .08, .3, 5).translate(0, .15, 0), new THREE.ConeGeometry(.42, .6, 7).translate(0, .52, 0), new THREE.ConeGeometry(.3, .48, 7).translate(0, .82, 0)];
  const tc = [[.2, .12, .1], [.06, .15, .13], [.08, .19, .16]];
  tp.forEach((g, i) => { const n = g.attributes.position.count, c = new Float32Array(n * 3); for (let k = 0; k < n; k++) c.set(tc[i], k * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); });
  const treeGeo = mergeGeometries(tp.map(g => g.toNonIndexed()));
  const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const m4 = new THREE.Matrix4(), qq = Q(), sc = V(), ps = V(), up = new THREE.Vector3(0, 1, 0);
  [
    { z: [-16, -10], gap: [1.8, 3.8], h: [3, 6], drop: 1, lift: -.6, ground: 0x2a1a28 },
    { z: [-34, -24], gap: [1, 2], h: [4, 8], drop: .95, lift: -1, ground: 0x24172a },
    { z: [-64, -50], gap: [1.2, 2.4], h: [5, 10], drop: .8, lift: -1, ground: 0x1f1428 },
    { z: [-104, -86], gap: [1.8, 3.2], h: [7, 13], drop: .6, lift: -1, ground: 0x1a1126 },
  ].forEach(Bd => {
    strip(Bd.z[0] - 1, Bd.ground, Bd.lift, Bd.drop);
    const mats = [];
    for (let x = bx0; x < bx1; x += rr(...Bd.gap)) {
      if (Bd.z[0] > -20 && R() < .35) continue;          // let the near band breathe
      const h = rr(...Bd.h), z = rr(...Bd.z);
      ps.set(x, ys(x) * Bd.drop + Bd.lift - .2, z); qq.setFromAxisAngle(up, R() * 6.28); sc.set(h * rr(.75, 1.1), h, h * rr(.75, 1.1));
      mats.push(m4.compose(ps, qq, sc).clone());
    }
    const im = new THREE.InstancedMesh(treeGeo, treeMat, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    addMesh(im);
  });
  // far skyline props that drift with the camera: a snowy volcano and soft ridges
  const sky = new THREE.Group(); sky.position.z = -230;
  const fogMix = (c, t) => new THREE.Color(c).lerp(new THREE.Color(0x9c4a4f), t);
  const peak = new THREE.Mesh(new THREE.ConeGeometry(80, 70, 7, 1), new THREE.MeshBasicMaterial({ color: fogMix(0x4e2c5e, .35), fog: false }));
  peak.position.set(60, 20, 0); sky.add(peak);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(25, 22, 7, 1), new THREE.MeshBasicMaterial({ color: fogMix(0xf3d6e4, .25), fog: false }));
  cap.position.set(60, 44.1, 0); sky.add(cap);
  [[-80, 26, 60], [150, 22, 70], [-200, 30, 55]].forEach(([x, h, r]) => { const c = new THREE.Mesh(new THREE.ConeGeometry(r, h * 2, 6, 1), new THREE.MeshBasicMaterial({ color: fogMix(0x3e2350, .45), fog: false })); c.position.set(x, h - 15, 10); sky.add(c); });
  addMesh(sky); G.sky = sky;
  // checkpoint flags
  G.flags = track.cps.map((cp, i) => {
    const grp = new THREE.Group(); grp.position.set(cp.x, cp.y, -D + .2);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 2.6, 6), new THREE.MeshLambertMaterial({ color: 0xdddddd }));
    pole.position.y = 1.3; grp.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(.9, .55), new THREE.MeshLambertMaterial({ color: i === 0 ? 0x7dff8a : 0xff8a1f, side: THREE.DoubleSide }));
    flag.position.set(.47, 2.3, 0); grp.add(flag);
    scene.add(grp); trackMeshes.push(grp);
    return flag;
  });
  // finish: checkered banner + line
  const fin = new THREE.Group(); fin.position.set(track.finishX, track.finishY, 0);
  const bm = new THREE.MeshLambertMaterial({ map: checkTex, side: THREE.DoubleSide });
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.2), bm); banner.position.set(0, 4.2, -D); fin.add(banner);
  [-1.5, 1.5].forEach(dx => { const p = new THREE.Mesh(new THREE.CylinderGeometry(.08, .08, 4.8, 6), new THREE.MeshLambertMaterial({ color: 0xeeeeee })); p.position.set(dx, 2.4, -D); fin.add(p); });
  const line = new THREE.Mesh(new THREE.PlaneGeometry(.6, D * 2), bm); line.rotation.x = -Math.PI / 2; line.position.y = .02; fin.add(line);
  scene.add(fin); trackMeshes.push(fin);
  // checkpoint ticks on the progress bar
  ui.bar.querySelectorAll('.tick').forEach(t => t.remove());
  track.cps.slice(1).forEach(cp => { const t = document.createElement('div'); t.className = 'tick'; t.style.left = (cp.x / track.finishX * 100).toFixed(1) + '%'; ui.bar.appendChild(t); });
}

// ---------------------------------------------------------------- flow
function newRun(seed) {
  G.seed = seed >>> 0; G.run++;
  G.track = genTrack(G.seed);
  if (G.world) { destroyRagdoll(); G.bike = null; G.crates.forEach(c => scene.remove(c.m)); }
  buildTrackMeshes(G.track);
  G.world = buildWorld(G.track);
  G.cpIdx = 0; G.faults = 0; G.t = 0; G.timing = false; G.finished = false; G.crashT = 0; G.lean = 0; G.stuckT = 0;
  spawnAt(0);
  ui.seed.textContent = `Track #${G.seed.toString(36).toUpperCase()}`;
  updHud();
}
function spawnAt(i) {
  destroyRagdoll(); destroyBike();
  const cp = G.track.cps[i];
  G.bike = createBike(cp.x, cp.y - M.wheel.bottom * CFG.S + .004);
  G.spawnT = 0;
  G.crashT = 0; G.lean = 0; G.stuckT = 0;
  syncBikeVisual(); poseRider(0);
  camSnap = true;
}
function crash() {
  if (G.crashT || G.finished) return;
  G.crashT = performance.now();
  G.faults++; updHud();
  startRagdoll(); thud(); toast('FAULT!', '#ff3b4e');
  shake = .35;
}
function manualRespawn() {
  if (G.finished) return;
  if (!G.crashT) { G.faults++; updHud(); }
  spawnAt(G.cpIdx);
}
function finish() {
  G.finished = true; G.timing = false;
  const par = G.track.par, t = G.t, f = G.faults;
  const medal = (f === 0 && t <= par) ? 'gold' : (f <= 3 && t <= par * 1.35) ? 'silver' : 'bronze';
  const coins = CFG.finishTickets;
  toast('FINISH!', '#7dff8a');
  award(coins, medal);
  const run = G.run;
  setTimeout(() => {
    if (run !== G.run) return;
    const md = $('medal'); md.className = 'medal ' + medal; md.textContent = medal.toUpperCase();
    $('rTime').textContent = fmt(t); $('rFaults').textContent = f; $('rCoins').textContent = '+' + coins;
    $('rPar').hidden = false; $('rPar').textContent = `Gold: 0 faults under ${fmt(par)}  ·  Silver: 3 or fewer faults under ${fmt(par * 1.35)}`;
    ui.endOv.hidden = false; ui.pads.hidden = true; G.state = 'end';
  }, 1400);
}
// drink tickets: the phone pays them out (js/apps/ruffryderz.js -> js/cards.js payouts.ruffryderz)
function award(coins, medal) {
  try { if (HOST.finished) HOST.finished({ tickets: coins, medal }); } catch (e) { if (window.console) console.error(e); }
}
function giveUp() {
  ui.quitOv.hidden = true;
  G.finished = true; G.timing = false; G.state = 'end'; G.run++;
  const md = $('medal'); md.className = 'medal quit'; md.textContent = 'GAVE UP';
  $('rTime').textContent = fmt(G.t); $('rFaults').textContent = G.faults; $('rCoins').textContent = '+0';
  $('rPar').hidden = true;
  ui.endOv.hidden = false; ui.pads.hidden = true;
}

const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s.toFixed(2).padStart(5, '0')}`; };
function updHud() { ui.faults.textContent = `FAULTS ${G.faults}`; }
let toastTimer = 0;
function toast(txt, col) { ui.toast.textContent = txt; ui.toast.style.color = col; ui.toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 1100); }

ui.ride.addEventListener('click', () => { audioInit(); ui.startOv.hidden = true; ui.hud.hidden = false; ui.pads.hidden = false; G.state = 'play'; });
$('retryBtn').addEventListener('click', () => { newRun(G.seed); ui.endOv.hidden = true; ui.pads.hidden = false; G.state = 'play'; });
$('newBtn').addEventListener('click', () => { newRun(Math.random() * 2 ** 32); ui.endOv.hidden = true; ui.pads.hidden = false; G.state = 'play'; });
ui.cp.addEventListener('click', () => { if (G.state === 'play') manualRespawn(); });
$('quitBtn').addEventListener('click', () => { if (G.state !== 'play' || G.finished) return; input.gas = input.brake = false; G.state = 'confirm'; ui.quitOv.hidden = false; });
$('keepBtn').addEventListener('click', () => { ui.quitOv.hidden = true; G.state = 'play'; lastT = performance.now(); });
$('giveUpBtn').addEventListener('click', giveUp);

// ---------------------------------------------------------------- simulation step
const DT = 1 / 60;
function step() {
  const bike = G.bike, ch = bike.chassis, S = CFG.S, r = M.wheel.r * S;
  const playing = G.state === 'play' && !G.crashT && !G.finished;
  const gas = playing && input.gas, brake = (playing && input.brake) || G.finished;
  if (playing && (gas || brake) && !G.timing && G.t === 0) G.timing = true;
  const rj = bike.rear.j, fj = bike.front.j;
  const vx = ch.getLinearVelocity().x;
  if (G.crashT) { rj.setMaxMotorTorque(.05); fj.setMaxMotorTorque(.05); rj.setMotorSpeed(0); fj.setMotorSpeed(0); }
  else if (gas && !brake) {
    let k = (CFG.launch + (1 - CFG.launch) * Math.min(1, Math.abs(vx) / 6)) * Math.min(1, .25 + G.spawnT / .8);
    const ga = groundAngle(bike.rear.b);
    if (ga !== null && !wheelOnGround(bike.front.b)) {
      // rider throws weight forward on big wheelies / steep climbs: nose-down assist + a little less throttle
      const over = ch.getAngle() - ga - CFG.wheelieMax;
      if (over > 0) { k *= Math.max(.55, 1 - over * 1.2); ch.applyTorque(-bike.Isys * 14 * over - bike.Isys * 2 * Math.max(0, ch.getAngularVelocity()), true); G.autoLean = Math.min(1, over * 3); }
    }
    rj.setMotorSpeed(-CFG.topSpeed / r); rj.setMaxMotorTorque(CFG.motorTorque * k); fj.setMotorSpeed(0); fj.setMaxMotorTorque(.03); }
  else if (brake && vx < .6 && !G.finished) { rj.setMotorSpeed(CFG.reverseSpeed / r); rj.setMaxMotorTorque(CFG.motorTorque * .5); fj.setMotorSpeed(0); fj.setMaxMotorTorque(.03); }
  else if (G.finished) { rj.setMotorSpeed(0); fj.setMotorSpeed(0); rj.setMaxMotorTorque(2.5); fj.setMaxMotorTorque(.2); }
  else if (brake) { rj.setMotorSpeed(0); fj.setMotorSpeed(0); rj.setMaxMotorTorque(CFG.brakeTorque); fj.setMaxMotorTorque(CFG.brakeTorque * .55); }
  else { rj.setMotorSpeed(0); fj.setMotorSpeed(0); rj.setMaxMotorTorque(.12); fj.setMaxMotorTorque(.06); }
  const air = !wheelOnGround(bike.rear.b) && !wheelOnGround(bike.front.b);
  const dir = (gas ? 1 : 0) - (brake && !G.finished ? 1 : 0);
  if (dir && !G.crashT) {
    const target = dir * (air ? CFG.airSpin : CFG.groundSpin), gain = air ? CFG.airGain : CFG.groundGain;
    let tq = bike.Isys * gain * (target - ch.getAngularVelocity());
    if (!air && Math.sign(tq) !== dir) tq *= .3;
    ch.applyTorque(tq, true);
  }
  G.world.step(DT, 8, 3);
  G.spawnT += DT;
  if (G.timing) G.t += DT;
  if (!G.crashT && riderHit(ch)) crash();
  // landed on its back (rack/fenders holding the rider off the dirt) still counts as a bail
  const wa = Math.atan2(Math.sin(ch.getAngle()), Math.cos(ch.getAngle()));
  G.backT = (Math.abs(wa) > 1.45 && touching(ch, (a, b) => (a.getUserData() === 'chassis' && b.getUserData() === 'ground') || (b.getUserData() === 'chassis' && a.getUserData() === 'ground'))) ? (G.backT || 0) + DT : 0;
  if (!G.crashT && G.backT > .35) crash();
  if (!G.crashT && ch.getPosition().y < -40) crash();
  // checkpoints / finish
  const px = ch.getPosition().x, cps = G.track.cps;
  if (!G.crashT && G.cpIdx + 1 < cps.length && px > cps[G.cpIdx + 1].x) { G.cpIdx++; G.flags[G.cpIdx].material.color.set(0x7dff8a); toast('CHECKPOINT', '#ff8a1f'); }
  if (!G.finished && !G.crashT && px >= G.track.finishX && G.state === 'play') finish();
  if (G.crashT && performance.now() - G.crashT > 1900 && !G.finished) spawnAt(G.cpIdx);
  // stuck hint
  const sp = ch.getLinearVelocity().length();
  G.stuckT = (playing && G.timing && sp < .35) ? G.stuckT + DT : 0;
  ui.cp.classList.toggle('pulse', G.stuckT > 3.5);
  G.air = air;
}

// ---------------------------------------------------------------- visuals sync
function syncBikeVisual() {
  const b = G.bike, ch = b.chassis, p = ch.getPosition(), S = CFG.S;
  atvGroup.position.set(p.x, p.y, 0); atvGroup.rotation.set(0, 0, ch.getAngle());
  for (const wl of [b.rear, b.front]) {
    const lp = ch.getLocalPoint(wl.b.getPosition());
    const pivots = wl === b.rear ? M.wheel.rear.pivots : M.wheel.front.pivots;
    for (const pv of pivots) { pv.position.x = lp.x / S; pv.position.y = lp.y / S; pv.rotation.z = wl.b.getAngle() - ch.getAngle(); }
  }
}

let camSnap = true, shake = 0;
const camT = new THREE.Vector3(), look = { x: 2 };
function updCamera(dt) {
  const ch = G.bike.chassis, p = ch.getPosition(), v = ch.getLinearVelocity();
  let fx = p.x, fy = p.y;
  if (G.rag) { const tp = G.rag.torso.body.getPosition(); fx = (fx + tp.x) / 2; fy = (fy + tp.y) / 2; }
  look.x += (THREE.MathUtils.clamp(v.x * .16, -1.2, 2.2) + .5 - look.x) * Math.min(1, dt * 2);
  const tx = fx + look.x, ty = fy + 1.6;
  if (camSnap) { camT.set(tx, ty, 0); camSnap = false; }
  camT.x += (tx - camT.x) * (1 - Math.exp(-dt * 6));
  camT.y += (ty - camT.y) * (1 - Math.exp(-dt * 3.5));
  shake = Math.max(0, shake - dt);
  const sx = shake ? (Math.random() - .5) * shake * .8 : 0, sy = shake ? (Math.random() - .5) * shake * .8 : 0;
  camera.position.set(camT.x + sx, camT.y + camDist * .09 + sy, camDist);
  camera.lookAt(camT.x + sx, camT.y + sy, 0);
  if (G.sky) { G.sky.position.x = camera.position.x * .92; G.sky.position.y = camera.position.y * .6; }
}
function resize() {
  const w = root.clientWidth || innerWidth, h = root.clientHeight || innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const tf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  camDist = Math.max(CFG.viewW / 2 / (tf * camera.aspect), CFG.viewHmin / 2 / tf);
  camera.updateProjectionMatrix();
  scene.fog.near = camDist + 15; scene.fog.far = camDist + 170;
}
const ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
if (ro) ro.observe(root); else on(window, 'resize', resize);
resize();

function updAudio() {
  if (!eng) return;
  const t = AC.currentTime, b = G.bike;
  const rpm = b ? Math.abs(b.rear.b.getAngularVelocity()) : 0;
  const on = G.state === 'play' && !G.crashT && !muted && !G.finished;
  const f = 38 + Math.min(rpm, 60) * 2.4 + (input.gas ? 18 : 0);
  eng.o1.frequency.setTargetAtTime(f, t, .06); eng.o2.frequency.setTargetAtTime(f * .5 + 1.5, t, .06);
  eng.f.frequency.setTargetAtTime(400 + rpm * 18, t, .1);
  eng.g.gain.setTargetAtTime(on ? (input.gas ? .07 : .035) : 0, t, .08);
}

// ---------------------------------------------------------------- loop
let acc = 0, lastT = performance.now();
function frame(now) {
  if (!alive) return;
  rafId = requestAnimationFrame(frame);
  let dt = Math.min(.1, (now - lastT) / 1000); lastT = now;
  if (G.world && G.bike) {
    if (G.state === 'confirm') dt = 0;   // paused while the give-up prompt is open
    acc += dt; let n = 0;
    while (acc >= DT && n < 5) { step(); acc -= DT; n++; }
    if (n === 5) acc = 0;
    syncBikeVisual();
    for (const c of G.crates) { const p = c.b.getPosition(); c.m.position.set(p.x, p.y, 0); c.m.rotation.z = c.b.getAngle(); }
    if (G.rag) syncRagdoll();
    else {
      const playing = G.state === 'play' && !G.finished;
      let tgt = playing ? (input.gas && !input.brake ? .42 : input.brake ? -.45 : 0) : 0;
      if (G.autoLean) { tgt = Math.min(tgt, -.45 * G.autoLean); G.autoLean = Math.max(0, G.autoLean - dt * 2); }
      G.lean += (tgt - G.lean) * Math.min(1, dt * 7);
      atvGroup.updateMatrixWorld(true);
      poseRider(G.lean);
    }
    updCamera(dt);
    ui.time.textContent = fmt(G.t);
    ui.fill.style.width = Math.max(0, Math.min(100, G.bike.chassis.getPosition().x / G.track.finishX * 100)) + '%';
    updAudio();
  }
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------- boot
const murl = (name, fallback) => HOST.model ? HOST.model(name) : fallback;
Promise.all([loadOne(murl('atv', CFG.models.kart), 0), loadOne(murl('ryder', CFG.models.rider), 1)]).then(([k, r]) => {
  if (!alive) return;
  setupModels(k, r);
  newRun(Math.random() * 2 ** 32);
  G.state = 'ready';
  ui.load.textContent = ''; ui.ride.disabled = false;
}).catch(err => { if (window.console) console.error(err); if (alive) ui.load.textContent = 'Couldn\'t load the ATV. Check your signal and open it again.'; });
rafId = requestAnimationFrame(frame);

// test hook (harmless)
window.__ruff = { G, CFG, input, M, newRun, spawnAt, groundAngle, start: () => ui.ride.click() };

return {
  // phone back button: closes the give-up prompt, or asks to give up mid-ride; otherwise leaves the app
  back: function () {
    if (G.state === 'confirm') { ui.quitOv.hidden = true; G.state = 'play'; lastT = performance.now(); return true; }
    if (G.state === 'play' && !G.finished) { input.gas = input.brake = false; G.state = 'confirm'; ui.quitOv.hidden = false; return true; }
    return false;
  },
  close: function () {
    alive = false; cancelAnimationFrame(rafId); clearTimeout(toastTimer);
    offs.forEach(f => f()); if (ro) ro.disconnect();
    if (eng) { try { eng.o1.stop(); eng.o2.stop(); eng.g.disconnect(); } catch (e) {} eng = null; }
    scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
    });
    [skyTex, dirtTex, grassTex, crateTex, checkTex].forEach(t => t.dispose());
    renderer.dispose(); if (renderer.forceContextLoss) renderer.forceContextLoss();
    if (CM) CM.legacyMode = oldLegacy;
    if (window.__ruff && window.__ruff.G === G) delete window.__ruff;
  }
};
}};
