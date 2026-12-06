/* =====================================================================
   NICK CANON — fire Lil Nick out of a cannon into piles of toys and dad
   stuff to smash every jar of pee (internal id: nickcanon).
   Drag back from the cannon to aim, then a timing tap: clean = straight
   flight, perfect = stays stiff on impact, botched = limp and spinning.
   10 seeded random levels per run; clear all 10 for the payout.
   Physics: planck.js (side-on). Look: three.js. Nick: Mixamo-rigged GLB
   ragdoll driven bone-by-bone.
   Mounted by js/apps/nickcanon.js:  NickCanon.mount(root, HOST)
     HOST.model(name)  -> url of media/games/nickcanon/<name>.glb
     HOST.audio()      -> the phone's shared AudioContext
     HOST.finished({ tickets })   called once when a full run is cleared
   ===================================================================== */
window.NickCanon = { mount: function (root, HOST) {
'use strict';
HOST = HOST || {};
const THREE = window.THREE, planck = window.planck;
const { Vec2, World, Box, Circle, RevoluteJoint, Edge } = planck;
const offs = []; let alive = true, rafId = 0;
const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); offs.push(() => t.removeEventListener(ev, fn, o)); };
// this phone's three.js (r147) defaults to legacy colour handling; use proper sRGB while the game runs
const CM = THREE.ColorManagement, oldLegacy = CM ? CM.legacyMode : undefined;
if (CM) CM.legacyMode = false;

// ---------------------------------------------------------------- config
const CFG = {
  nickScale: .68,        // Nick GLB units -> meters (his fly pose is ~2 units long)
  gravity: -12,
  pullSpeed: 22,         // m/s at a full pull with a CLEAN launch
  maxPullPx: 150,        // drag distance (screen px) for a full pull
  angleMin: 0, angleMax: 85,
  timingSweep: 1.1,      // seconds for the needle to cross and come back (lower = harder)
  cleanZone: .34, perfectZone: .09,   // share of the bar that counts as clean / perfect (centred)
  perfectStiff: .35,     // PERFECT: Nick stays rigid this many seconds after impact, so he plows through
  botchPower: .85, botchWobble: 6, botchSpin: 11,   // BOTCHED: a bit weaker, up to +/- 6 degrees off, limp and spinning (rad/s)
  jarBreak: .3,          // impulse (N*s) that breaks a jar
  nickDensity: 3.2,
  wood: { density: .55, friction: .6, restitution: .05, color: 0xffffff },
  stone: { density: 2.2, friction: .7, restitution: .02, color: 0xffffff },
  settleSpeed: .09, settleTime: .7, maxShotTime: 8,
  viewW: 11.5,            // meters across in portrait
  throws: 3,
  runTickets: 1000,      // drink tickets for clearing all 10 levels of a run
  model: 'media/games/nickcanon/nick.glb',
};

// ---------------------------------------------------------------- levels: generated from a seed, 10 per run, all at the same (hard) difficulty
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const RUN_LEVELS = 10;
const NAMES = ['Pee Palace', 'Garage Sale', 'Tinkle Toybox', 'Dad\'s Workbench', 'Bladder Backyard', 'Golden Garage', 'Splash Zone', 'Number One Cul-de-sac', 'Whiz Works', 'The Leak', 'Potty Patio', 'Yellow Yard', 'BBQ Bladder', 'Dribble Driveway', 'Pee-ramid Scheme'];
function genLevel(seed, n, variant = 0) {
  const R = mulberry32((seed ^ Math.imul(n + 1, 0x9E3779B1) ^ Math.imul(variant + 1, 0x85EBCA6B)) >>> 0);
  const rr = (a, b) => a + R() * (b - a), pick = a => a[Math.floor(R() * a.length)];
  const d = rr(.8, 1);     // every level is late-run difficulty (no ramp)
  const B = [], J = [];
  const blk = (x, y, w, h, m) => { B.push({ x, y: y + h / 2, w, h, m }); return y + h; };
  const post = (x, y, h, m = 'wood', w = .3) => blk(x, y, w, h, m);
  const slab = (x, y, w, m = 'wood', h = .3) => blk(x, y, w, h, m);
  const cube = (x, y, sz = .6, m = 'stone') => blk(x, y, sz, sz, m);
  const table = (x, y, w, h, m = 'wood', top = m) => { post(x - w / 2 + .15, y, h, m); post(x + w / 2 - .15, y, h, m); return slab(x, y + h, w + .2, top); };
  const jar = (x, y) => J.push({ x, y });
  const stoneish = () => R() < .15 + d * .55 ? 'stone' : 'wood';
  // building blocks; each takes its left edge and returns its width
  const P = {
    table(x) { const w = rr(1.6, 2.4), h = rr(1, 1.7) + d * .4, cx = x + w / 2 + .1; const t = table(cx, 0, w, h, stoneish(), 'wood'); jar(cx, t); if (R() < .2 + d * .3) jar(cx, 0); return w + .2; },
    tower(x) { const lv = 2 + (R() < d ? 1 : 0); let w = rr(1.9, 2.2), y = 0; const cx = x + w / 2 + .1; for (let k = 0; k < lv; k++) { y = table(cx, y, w, rr(.95, 1.2)); if (k < lv - 1 && R() < .45) jar(cx, y); w -= .4; } jar(cx, y); return 2.4; },
    wall(x) { const n = 2 + Math.floor(R() * (2 + d * 2)); let y = 0; for (let k = 0; k < n; k++) y = cube(x + .3, y, .6, R() < .4 + d * .4 ? 'stone' : 'wood'); return .6; },
    pyramid(x) { const rows = 3 + (R() < d ? 1 : 0), s = .62, cx = x + rows * s / 2; for (let r = 0; r < rows; r++) for (let k = 0; k < rows - r; k++) cube(cx + (k - (rows - 1 - r) / 2) * s, r * .6, .6, R() < d * .4 ? 'stone' : 'wood'); jar(cx, rows * .6); return rows * s; },
    pillar(x) { const h = rr(1.8, 2.6) + d, cx = x + .55; const p = post(cx, 0, h, 'stone', .4); jar(cx, slab(cx, p, 1.1, 'wood')); return 1.1; },
    bunker(x) { const w = rr(2.2, 2.8), cx = x + w / 2 + .1; jar(cx, 0); const t = table(cx, 0, w, rr(1.1, 1.4), 'stone', R() < .5 ? 'wood' : 'stone'); if (R() < .55) jar(cx, t); return w + .2; },
  };
  const count = 2 + (R() < .65 ? 1 : 0);
  const pool = Object.keys(P);
  let x = rr(8.5, 10) + d * 2.5, last = '';
  for (let k = 0; k < count; k++) {
    let t, g = 0;
    do t = pick(pool); while ((t === last || (t === 'wall' && k === count - 1)) && g++ < 20);
    last = t; x += P[t](x) + rr(.7, 1.6);
  }
  if (!J.length) { const cx = x + 1.2; jar(cx, table(cx, 0, 1.8, 1.3)); }
  return { name: NAMES[(seed + n * 7 + variant) % NAMES.length], blocks: B, jars: J, maxX: Math.max(...B.map(b => b.x + b.w / 2), ...J.map(j => j.x)) + 3 };
}

// ---------------------------------------------------------------- dom
const $ = id => root.querySelector('#nc-' + id);
const ui = { timing: $('timing'), needle: $('needle'), quitOv: $('quitOv'), hud: $('hud'), hint: $('hint'), toast: $('toast'), lvl: $('lvl'), lvlName: $('lvlName'), jars: $('jars'), nicks: $('nicks'),
  titleOv: $('titleOv'), endOv: $('endOv'), load: $('load'), play: $('playBtn'), snd: $('sndBtn') };

// ---------------------------------------------------------------- renderer / scene
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.outputEncoding = THREE.sRGBEncoding;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, .5, 600);
let camDist = 30;

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const skyTex = canvasTex(4, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#3d8fe0'); gr.addColorStop(.6, '#8fd0ff'); gr.addColorStop(1, '#e8f6ff'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, false);
skyTex.magFilter = THREE.LinearFilter;
scene.background = skyTex;
scene.fog = new THREE.Fog(0xcfeaff, 60, 200);
scene.add(new THREE.HemisphereLight(0xffffff, 0x5a7a3a, 2.0 / Math.PI));   // r147 legacy light units
const sun = new THREE.DirectionalLight(0xfff2d8, 2.2 / Math.PI); sun.position.set(-8, 14, 12); scene.add(sun);

const woodTex = canvasTex(64, 32, (g, w, h) => {
  g.fillStyle = '#c98a4b'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(90,45,10,${.08 + Math.random() * .12})`; g.fillRect(0, y, w, 1); }
  g.fillStyle = 'rgba(70,35,8,.55)'; g.fillRect(0, 0, w, 2); g.fillRect(0, h - 2, w, 2); g.fillRect(0, 0, 2, h); g.fillRect(w - 2, 0, 2, h);
  for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 3, 1.5, 0, 0, 7); g.fillStyle = 'rgba(80,40,10,.5)'; g.fill(); }
}, false);
const stoneTex = canvasTex(32, 32, (g, w, h) => {
  g.fillStyle = '#9aa0a8'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 140; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(40,44,52,.25)' : 'rgba(255,255,255,.18)'; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 2, 2); }
  g.strokeStyle = 'rgba(40,44,52,.6)'; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2);
}, false);
const grassTex = canvasTex(32, 32, (g, w, h) => { g.fillStyle = '#5fb43c'; g.fillRect(0, 0, w, h); for (let i = 0; i < 160; i++) { g.fillStyle = ['#4e9e30', '#76c94f', '#3f8a26'][i % 3]; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 2, 2); } });
const dirtTex = canvasTex(32, 32, (g, w, h) => { const c = ['#8a5a34', '#7a4c2a', '#9a6a40']; for (let y = 0; y < h; y++) { g.fillStyle = c[(y >> 3) % 3]; g.fillRect(0, y, w, 1); } for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 2, 2); } });

// static scenery: ground strip, hills, clouds, fence, cannon
const STATIC = new THREE.Group(); scene.add(STATIC);
{
  const D = 3, x0 = -40, x1 = 80;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, D * 2), new THREE.MeshLambertMaterial({ map: grassTex }));
  top.material.map.repeat.set((x1 - x0) / 2, D); top.rotation.x = -Math.PI / 2; top.position.set((x0 + x1) / 2, 0, 0); STATIC.add(top);
  const front = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, 40), new THREE.MeshLambertMaterial({ map: dirtTex }));
  front.material.map = dirtTex.clone(); front.material.map.needsUpdate = true; front.material.map.repeat.set((x1 - x0) / 3, 40 / 3);
  front.position.set((x0 + x1) / 2, -20, D); STATIC.add(front);
  // rolling hills
  [[-14, 0x7cc95a, 4], [-30, 0x6ab84c, 8], [-60, 0x8fc7a0, 16]].forEach(([z, col, amp], li) => {
    const pos = []; const ph = li * 2.1;
    for (let x = -80; x < 140; x += 4) { const h = X => amp * (.6 + .4 * Math.sin(X * .06 + ph) * Math.sin(X * .021 + ph * 3)); pos.push(x, h(x), z, x, -30, z, x + 4, -30, z, x, h(x), z, x + 4, -30, z, x + 4, h(x + 4), z); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    STATIC.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col })));
  });
  // clouds
  const cm = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  for (let k = 0; k < 9; k++) { const c = new THREE.Group(); for (let p = 0; p < 4; p++) { const s = new THREE.Mesh(new THREE.SphereGeometry(1.4 + Math.random(), 7, 5), cm); s.position.set(p * 1.6 - 2.4, Math.random() * .8, 0); s.scale.y = .6; c.add(s); } c.position.set(-10 + k * 11, 14 + Math.random() * 8, -40 - Math.random() * 20); STATIC.add(c); }
  // backyard fence
  const fm = new THREE.MeshLambertMaterial({ color: 0xb98a58 });
  for (let x = -6; x < 40; x += 1.2) { const p = new THREE.Mesh(new THREE.BoxGeometry(.18, 1.6, .08), fm); p.position.set(x, .8, -2.2); STATIC.add(p); }
  [.5, 1.2].forEach(y => { const r = new THREE.Mesh(new THREE.BoxGeometry(46, .14, .06), fm); r.position.set(17, y, -2.15); STATIC.add(r); });
  // the neighbors' houses
  const wallCols = [0xf3e3c3, 0xcfe0e8, 0xe8d0c8, 0xdfe8cf, 0xf0f0ea], roofCols = [0x8a4a3a, 0x4a5a6a, 0x6a4a3a, 0x5a5048];
  const winM = new THREE.MeshLambertMaterial({ color: 0x3a4a5a, emissive: 0x101820 }), trimM = new THREE.MeshLambertMaterial({ color: 0xffffff });
  for (let k = 0; k < 9; k++) {
    const hx = -8 + k * 7.2, hz = -12 - (k % 2) * 2.5, w = 5.2 + (k % 3) * .6, h = 3 + (k % 2) * 1.6, d = 4;
    const house = new THREE.Group(); house.position.set(hx, 0, hz);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: wallCols[k % wallCols.length] })); body.position.y = h / 2; house.add(body);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(w * .78, 2, 4), new THREE.MeshLambertMaterial({ color: roofCols[k % roofCols.length] })); roof.rotation.y = Math.PI / 4; roof.scale.z = d / w * 1.1; roof.position.y = h + 1; house.add(roof);
    const rows = h > 4 ? 2 : 1;
    for (let r = 0; r < rows; r++) for (let c = 0; c < 2; c++) { const wn = new THREE.Mesh(new THREE.PlaneGeometry(.9, .8), winM); wn.position.set(-w / 4 + c * w / 2, 1.5 + r * 1.6, d / 2 + .01); house.add(wn); const tr = new THREE.Mesh(new THREE.PlaneGeometry(1.05, .95), trimM); tr.position.set(wn.position.x, wn.position.y, d / 2 + .005); house.add(tr); }
    const door = new THREE.Mesh(new THREE.PlaneGeometry(.8, 1.6), new THREE.MeshLambertMaterial({ color: roofCols[(k + 1) % roofCols.length] })); door.position.set(0, .8, d / 2 + .01); house.add(door);
    STATIC.add(house);
    // a tree between houses
    const tree = new THREE.Group(); tree.position.set(hx + 3.6, 0, hz + 1.5);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.15, .2, 1.6, 6), new THREE.MeshLambertMaterial({ color: 0x6a4a2a })); trunk.position.y = .8; tree.add(trunk);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(1.2 + (k % 3) * .2, 7, 6), new THREE.MeshLambertMaterial({ color: k % 2 ? 0x4e9e30 : 0x5fae3c })); leaf.position.y = 2.4; tree.add(leaf);
    STATIC.add(tree);
  }
}
// cannon
const CANNON = { x: 0, y: 0, pivot: new THREE.Vector3(0, 1.05, 0), len: 1.6, angle: 30 * Math.PI / 180, recoil: 0 };
const cannon = new THREE.Group(); scene.add(cannon);
const barrel = new THREE.Group(); barrel.position.copy(CANNON.pivot); cannon.add(barrel);
{
  const metal = new THREE.MeshLambertMaterial({ color: 0x2b2f38 }), wood = new THREE.MeshLambertMaterial({ map: woodTex });
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(.3, .38, CANNON.len, 14), metal); tube.rotation.z = -Math.PI / 2; tube.position.x = CANNON.len / 2 - .25; barrel.add(tube);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(.3, .07, 6, 16), metal); lip.rotation.y = Math.PI / 2; lip.position.x = CANNON.len - .25; barrel.add(lip);
  const butt = new THREE.Mesh(new THREE.SphereGeometry(.38, 12, 8), metal); butt.position.x = -.25; barrel.add(butt);
  const band = new THREE.Mesh(new THREE.TorusGeometry(.36, .05, 6, 16), new THREE.MeshLambertMaterial({ color: 0xc9a24a })); band.rotation.y = Math.PI / 2; band.position.x = .3; barrel.add(band);
  const carriage = new THREE.Mesh(new THREE.BoxGeometry(1.5, .45, .7), wood); carriage.position.set(-.1, .55, 0); cannon.add(carriage);
  [-.42, .42].forEach(z => { const wh = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, .12, 14), wood); wh.rotation.x = Math.PI / 2; wh.position.set(-.1, .42, z); cannon.add(wh);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, .14, 8), metal); hub.rotation.x = Math.PI / 2; hub.position.set(-.1, .42, z); cannon.add(hub); });
}
function muzzle() { const a = CANNON.angle; return { x: CANNON.pivot.x + Math.cos(a) * (CANNON.len - .1), y: CANNON.pivot.y + Math.sin(a) * (CANNON.len - .1) }; }

// aim dots
const DOTS = 16;
const dotGeo = new THREE.BufferGeometry(); dotGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(DOTS * 3), 3));
const dots = new THREE.Points(dotGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 7, sizeAttenuation: false, transparent: true, opacity: .9 }));
dots.visible = false; scene.add(dots);

// ---------------------------------------------------------------- audio
let AC = null, muted = false, noiseBuf = null;
try { muted = localStorage.getItem('nickcanon:muted') === '1'; } catch (e) {}
ui.snd.textContent = muted ? 'MUTE' : 'SND';
function audioInit() {
  if (AC) return;
  try { AC = HOST.audio ? HOST.audio() : new (window.AudioContext || window.webkitAudioContext)(); if (!AC) return; if (AC.state === 'suspended' && AC.resume) AC.resume(); noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } catch (e) { AC = null; }
}
function noise(dur, freq, type, vol) {
  if (!AC || muted) return;
  const t = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  s.connect(f); f.connect(g); g.connect(AC.destination); s.start(t); s.stop(t + dur + .05);
}
function tone(f0, f1, dur, vol, type = 'sine') {
  if (!AC || muted) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur + .05);
}
const sfx = {
  boom(sp = 15) { const k = Math.min(1, sp / 60); noise(.6 + k * .6, 600 + k * 900, 'lowpass', .6 + k * .3); tone(120, 35, .5 + k * .4, .5, 'triangle'); },
  smash() { noise(.25, 3000, 'highpass', .35); tone(1800, 900, .12, .12, 'square'); noise(.5, 900, 'bandpass', .25); },
  thud(v) { tone(160, 60, .15, Math.min(.25, v * .08), 'triangle'); },
  oof() { tone(320, 140, .25, .18, 'sawtooth'); },
};
let lastThud = 0;
ui.snd.addEventListener('click', () => { audioInit(); muted = !muted; ui.snd.textContent = muted ? 'MUTE' : 'SND'; try { localStorage.setItem('nickcanon:muted', muted ? '1' : '0'); } catch (e) {} });

// ---------------------------------------------------------------- Nick model
const loader = new THREE.GLTFLoader();
const N = {};   // nick data
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), ZAX = new THREE.Vector3(0, 0, 1);
function loadNick() {
  return new Promise((res, rej) => {
    const emb = window.NICK_MODEL;
    const done = gltf => {
      const root = gltf.scene;
      root.traverse(o => { if (o.isMesh) { const m = o.material; o.material = new THREE.MeshLambertMaterial({ map: m.map || null, color: m.color ? m.color.clone() : 0xffffff }); if (o.isSkinnedMesh) o.frustumCulled = false; } });
      N.gltf = gltf; res();
    };
    if (emb) { const bin = Uint8Array.from(atob(emb), c => c.charCodeAt(0)); return loader.parse(bin.buffer, '', done, rej); }
    loader.load(HOST.model ? HOST.model('nick') : CFG.model, done, ev => { if (ev.lengthComputable) ui.load.textContent = `Loading Nick ${Math.round(ev.loaded / ev.total * 100)}%`; }, rej);
  });
}
// each shot gets its own copy of Nick (skinned clone)
function cloneSkinned(src) {
  const map = new Map(), clone = src.clone(true);
  const sb = [], cb = []; src.traverse(o => sb.push(o)); clone.traverse(o => cb.push(o));
  sb.forEach((o, i) => map.set(o, cb[i]));
  clone.traverse(o => { if (o.isSkinnedMesh) { const s = sb[cb.indexOf(o)]; o.skeleton = new THREE.Skeleton(s.skeleton.bones.map(b => map.get(b)), s.skeleton.boneInverses); o.bind(o.skeleton, s.bindMatrix); } });
  return clone;
}
function makeNick() {
  const root = cloneSkinned(N.gltf.scene);
  const wrap = new THREE.Group(); wrap.add(root); wrap.scale.setScalar(CFG.nickScale); scene.add(wrap);
  const B = {}; root.traverse(o => { if (o.isBone) B[o.name.replace(/^mixamorig[:_]?/i, '')] = o; });
  const clip = N.gltf.animations.find(a => /fly/i.test(a.name)) || N.gltf.animations[0];
  if (clip) { const mixer = new THREE.AnimationMixer(root); mixer.clipAction(clip).play(); mixer.update(0); }
  return { wrap, root, B };
}

// ---------------------------------------------------------------- game state
const G = { seed: 0, paused: false, state: 'title', lvl: 0, level: null, world: null, blocks: [], jars: [], nick: null, nicks: [], throwsLeft: 3, used: 0,
  armed: false, shotT: 0, settleT: 0, cam: { x: 5, y: 4 }, camTarget: { x: 5, y: 4 }, follow: false, pan: false, ended: false, run: 0 };
let runsWon = 0;
try { runsWon = +localStorage.getItem('nickcanon:runsWon') || 0; } catch (e) {}

const blockMats = {
  wood: new THREE.MeshLambertMaterial({ map: woodTex }),
  stone: new THREE.MeshLambertMaterial({ map: stoneTex }),
};
// ---------------------------------------------------------------- toys and dad stuff: same collision boxes as before, just dressed differently
// light stuff = old 'wood' (toy blocks, boxes, pool noodles, skateboards), heavy stuff = old 'stone' (toolboxes, coolers, propane, grills)
const J_TEX = (() => {
  const T = (w, h, f, rep) => canvasTex(w, h, f, !!rep);
  const base = (g, w, h, c) => { g.fillStyle = c; g.fillRect(0, 0, w, h); for (let i = 0; i < 50; i++) { g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 3, 2); } };
  const toyBlock = (c, letter) => T(64, 64, (g, w, h) => { base(g, w, h, c); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 5; g.strokeRect(5, 5, w - 10, h - 10); g.fillStyle = '#fff'; g.font = 'bold 38px Impact, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(letter, w / 2, h / 2 + 2); });
  return {
    blockA: toyBlock('#e8402e', 'A'), blockB: toyBlock('#2e7ae8', 'B'), blockC: toyBlock('#2eb84a', 'C'), blockD: toyBlock('#f0b020', 'D'),
    box: T(64, 64, (g, w, h) => { base(g, w, h, '#c79a62'); g.fillStyle = '#d9c9a0'; g.fillRect(w / 2 - 6, 0, 12, h); g.fillStyle = '#3a2a1a'; g.font = 'bold 11px Impact, sans-serif'; g.textAlign = 'center'; g.fillText('GARAGE', w / 2, 50); g.fillText('STUFF', w / 2, 60); }),
    toolbox: T(64, 64, (g, w, h) => { base(g, w, h, '#c8241c'); g.fillStyle = '#8a1410'; g.fillRect(0, 22, w, 3); g.fillRect(0, 42, w, 3); g.fillStyle = '#d8d8d8'; g.fillRect(22, 12, 20, 4); g.fillRect(22, 32, 20, 4); g.fillRect(22, 52, 20, 4); }),
    cooler: T(64, 64, (g, w, h) => { base(g, w, h, '#2a6ac8'); g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, w, 16); g.fillStyle = '#ddd'; g.fillRect(8, 22, 48, 4); g.fillStyle = '#fff'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.fillText('COLD ONES', w / 2, 46); }),
    battery: T(64, 64, (g, w, h) => { base(g, w, h, '#1e1e22'); g.fillStyle = '#d02020'; g.fillRect(8, 4, 12, 8); g.fillStyle = '#202020'; g.fillRect(44, 4, 12, 8); g.fillStyle = '#e8c020'; g.fillRect(6, 30, 52, 12); g.fillStyle = '#1e1e22'; g.font = 'bold 9px sans-serif'; g.textAlign = 'center'; g.fillText('12V', w / 2, 39); }),
    paint: T(64, 64, (g, w, h) => { base(g, w, h, '#bfc4c8'); g.fillStyle = '#f2f2ee'; g.fillRect(6, 18, 52, 32); g.fillStyle = '#3aa0d8'; g.fillRect(6, 30, 52, 8); g.fillStyle = '#3aa0d8'; g.fillRect(12, 0, 6, 18); g.fillStyle = '#333'; g.fillRect(0, 2, w, 2); }),
    noodle: T(32, 64, (g, w, h) => { g.fillStyle = '#ff5ab4'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(6, 0, 5, h); }, true),
    noodle2: T(32, 64, (g, w, h) => { g.fillStyle = '#42d6e8'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(6, 0, 5, h); }, true),
    wiffle: T(32, 64, (g, w, h) => { g.fillStyle = '#f2d21a'; g.fillRect(0, 0, w, h); g.fillStyle = '#c8a810'; for (let y = 4; y < h; y += 10) g.fillRect(0, y, w, 2); }, true),
    golf: T(32, 64, (g, w, h) => { g.fillStyle = '#1e2e5a'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8e8e8'; g.fillRect(0, 20, w, 4); g.fillStyle = '#c82a2a'; g.fillRect(12, 30, 8, 26); }, true),
    propane: T(64, 64, (g, w, h) => { base(g, w, h, '#f0f0ec'); g.fillStyle = '#c82a2a'; g.font = 'bold 10px sans-serif'; g.textAlign = 'center'; g.fillText('PROPANE', w / 2, 34); g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(0, 52, w, 4); }),
    paintStack: T(32, 64, (g, w, h) => { for (let y = 0; y < h; y += 16) { g.fillStyle = '#c4c8cc'; g.fillRect(0, y, w, 16); g.fillStyle = ['#e8402e', '#2e7ae8', '#f0f0ea', '#2eb84a'][(y / 16) % 4]; g.fillRect(0, y + 4, w, 8); g.fillStyle = '#777'; g.fillRect(0, y, w, 1); } }, true),
    skate: T(128, 32, (g, w, h) => { g.fillStyle = '#1a1a1e'; g.fillRect(0, 0, w, h); g.fillStyle = '#ff7a1a'; g.fillRect(0, 10, w, 12); g.fillStyle = '#fff'; g.font = 'bold 11px Impact, sans-serif'; g.fillText('SK8 OR DIE', 30, 20); }),
    lawnchair: T(128, 32, (g, w, h) => { g.fillStyle = '#bfc4c8'; g.fillRect(0, 0, w, h); for (let x = 4; x < w - 4; x += 8) { g.fillStyle = (x / 8) % 2 ? '#2a9a5a' : '#f2f2f2'; g.fillRect(x, 4, 7, h - 8); } }),
    sled: T(128, 32, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ff3a2a'); gr.addColorStop(1, '#a8160e'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(8, 5, 110, 3); }),
    cornhole: T(128, 32, (g, w, h) => { base(g, w, h, '#d8b47a'); g.fillStyle = '#1e4a9a'; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6); g.fillStyle = '#1a1208'; g.beginPath(); g.ellipse(96, 16, 9, 7, 0, 0, 7); g.fill(); }),
    // junkyard stuff (back by request) + extra variety
    cardboard: T(64, 64, (g, w, h) => { base(g, w, h, '#c79a62'); g.fillStyle = '#d9c9a0'; g.fillRect(w / 2 - 6, 0, 12, h); g.fillStyle = '#7a4a1e'; g.font = 'bold 10px sans-serif'; g.fillText('FRAGILE', 6, 50); g.strokeStyle = '#7a4a1e'; g.lineWidth = 2; g.beginPath(); g.moveTo(10, 30); g.lineTo(16, 22); g.lineTo(22, 30); g.stroke(); }),
    tv: T(64, 64, (g, w, h) => { base(g, w, h, '#b9b1a0'); g.fillStyle = '#1c2a22'; g.fillRect(6, 8, 40, 44); g.fillStyle = 'rgba(160,255,200,.15)'; g.fillRect(10, 12, 16, 8); g.fillStyle = '#333'; g.beginPath(); g.arc(55, 20, 4, 0, 7); g.arc(55, 34, 4, 0, 7); g.fill(); for (let y = 44; y < 56; y += 3) g.fillRect(50, y, 10, 1); }),
    microwave: T(64, 64, (g, w, h) => { base(g, w, h, '#e8e6e0'); g.fillStyle = '#2a2a2e'; g.fillRect(5, 12, 40, 40); g.fillStyle = '#556'; g.fillRect(49, 14, 10, 6); g.fillStyle = '#888'; for (let y = 24; y < 50; y += 6) for (let x = 49; x < 60; x += 5) g.fillRect(x, y, 3, 3); }),
    cinder: T(64, 32, (g, w, h) => { base(g, w, h, '#8d8f92'); for (let i = 0; i < 120; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(0,0,0,.15)' : 'rgba(255,255,255,.12)'; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 2, 2); } g.fillStyle = '#4a4c50'; g.fillRect(8, 8, 18, 16); g.fillRect(38, 8, 18, 16); }, true),
    safe: T(64, 64, (g, w, h) => { base(g, w, h, '#4a5058'); g.strokeStyle = '#2a2e34'; g.lineWidth = 3; g.strokeRect(6, 6, 52, 52); g.fillStyle = '#c8c8c0'; g.beginPath(); g.arc(30, 32, 10, 0, 7); g.fill(); g.fillStyle = '#4a5058'; g.beginPath(); g.arc(30, 32, 4, 0, 7); g.fill(); g.fillStyle = '#c8a040'; g.fillRect(46, 26, 4, 14); }),
    speaker: T(64, 64, (g, w, h) => { base(g, w, h, '#1a1a1e'); g.fillStyle = '#333'; g.beginPath(); g.arc(32, 36, 20, 0, 7); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(32, 36, 8, 0, 7); g.fill(); g.fillStyle = '#444'; g.beginPath(); g.arc(32, 10, 5, 0, 7); g.fill(); }),
    puzzle: T(64, 64, (g, w, h) => { const c = ['#e8402e', '#2e7ae8', '#2eb84a', '#f0b020', '#f2f2f2', '#ff7a1a']; g.fillStyle = '#111'; g.fillRect(0, 0, w, h); for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { g.fillStyle = c[(x * 2 + y * 5 + 1) % 6]; g.fillRect(3 + x * 20, 3 + y * 20, 18, 18); } }),
    gift: T(64, 64, (g, w, h) => { base(g, w, h, '#a83ad8'); g.fillStyle = '#f0d040'; g.fillRect(w / 2 - 5, 0, 10, h); g.fillRect(0, h / 2 - 5, w, 10); }),
    beach: T(64, 32, (g, w, h) => { const c = ['#e8402e', '#f2f2f2', '#2e7ae8', '#f2f2f2', '#f0b020', '#f2f2f2']; for (let k = 0; k < 6; k++) { g.fillStyle = c[k]; g.fillRect(k * w / 6, 0, w / 6 + 1, h); } }),
    pallet: T(128, 32, (g, w, h) => { g.fillStyle = '#5a3a1e'; g.fillRect(0, 0, w, h); g.fillStyle = '#c99a5e'; for (let y = 2; y < h; y += 10) g.fillRect(0, y, w, 7); g.fillStyle = '#9a6a38'; [8, 60, 112].forEach(x => g.fillRect(x, 0, 10, h)); }),
    door: T(128, 32, (g, w, h) => { base(g, w, h, '#8a5532'); g.strokeStyle = '#5a3218'; g.lineWidth = 2; [[6, 5, 52, 22], [66, 5, 52, 22]].forEach(r => g.strokeRect(...r)); g.fillStyle = '#d8b44a'; g.beginPath(); g.arc(122, 16, 3, 0, 7); g.fill(); }),
    plywood: T(128, 32, (g, w, h) => { base(g, w, h, '#cdb27c'); g.fillStyle = '#e8462e'; g.font = 'bold 14px Impact, sans-serif'; g.fillText('KEEP OUT', 30, 22); }),
    surf: T(128, 32, (g, w, h) => { g.fillStyle = '#f2f2ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#2ab8c8'; g.fillRect(0, 13, w, 6); g.fillStyle = '#ff7a1a'; g.beginPath(); g.arc(100, 16, 8, 0, 7); g.fill(); }),
    hood: T(128, 32, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#c23a2a'); gr.addColorStop(1, '#7a1e14'); g.fillStyle = gr; g.fillRect(0, 0, w, h); for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(150,80,30,.6)'; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 3 + Math.random() * 6, 2 + Math.random() * 3); } }),
    mattress: T(128, 32, (g, w, h) => { g.fillStyle = '#e8ecf2'; g.fillRect(0, 0, w, h); g.fillStyle = '#7fa6d8'; for (let x = 0; x < w; x += 12) g.fillRect(x, 0, 5, h); g.fillStyle = 'rgba(200,170,60,.35)'; g.beginPath(); g.ellipse(80, 16, 18, 9, 0, 0, 7); g.fill(); }),
    flatscreen: T(128, 32, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = '#1e2a3a'; g.fillRect(4, 3, w - 8, h - 6); g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(20, 4); g.lineTo(60, 28); g.lineTo(50, 6); g.stroke(); }),
    fridge: T(32, 128, (g, w, h) => { base(g, w, h, '#eeeae0'); g.fillStyle = '#c8c4b8'; g.fillRect(0, 44, w, 3); g.fillStyle = '#999'; g.fillRect(24, 14, 3, 22); g.fillRect(24, 56, 3, 30); }),
    heater: T(64, 64, (g, w, h) => { base(g, w, h, '#dcdad2'); g.fillStyle = '#e8b030'; g.fillRect(20, 28, 24, 12); g.fillStyle = '#333'; g.font = 'bold 7px sans-serif'; g.fillText('HOT', 25, 37); }),
    extinguisher: T(64, 64, (g, w, h) => { base(g, w, h, '#d02a20'); g.fillStyle = '#f2f2f2'; g.fillRect(0, 24, w, 16); g.fillStyle = '#d02a20'; g.font = 'bold 8px sans-serif'; g.fillText('FIRE', 22, 35); }),
    rust: T(32, 64, (g, w, h) => { g.fillStyle = '#9a5428'; g.fillRect(0, 0, w, h); for (let i = 0; i < 160; i++) { g.fillStyle = ['#7a3a18', '#b86a30', '#5a2a10', '#c8803a'][i % 4]; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 2, 2); } }, true),
    pvc: T(32, 64, (g, w, h) => { g.fillStyle = '#ecece6'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(0, 0, 6, h); g.fillStyle = '#3a6ad0'; g.fillRect(14, 10, 2, 30); }, true),
    steel: T(32, 64, (g, w, h) => { g.fillStyle = '#7d848c'; g.fillRect(0, 0, w, h); g.fillStyle = '#5a6068'; g.fillRect(0, 20, w, 4); g.fillRect(0, 50, w, 4); }, true),
    rug: T(32, 64, (g, w, h) => { g.fillStyle = '#8a2a3a'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8c070'; for (let y = 0; y < h; y += 12) { g.fillRect(0, y, w, 3); g.fillRect(10, y + 5, 12, 3); } }, true),
    grill: T(128, 32, (g, w, h) => { g.fillStyle = '#2a2a2e'; g.fillRect(0, 0, w, h); g.fillStyle = '#555'; for (let x = 3; x < w; x += 7) g.fillRect(x, 2, 3, h - 4); g.fillStyle = 'rgba(120,60,20,.35)'; g.fillRect(30, 8, 30, 14); }),
  };
})();
const sideMat = {};
const sm = c => sideMat[c] || (sideMat[c] = new THREE.MeshLambertMaterial({ color: c }));
function junkMesh(b, R) {
  const pick = a => a[Math.floor(R() * a.length)], heavy = b.m === 'stone';
  const cube = Math.abs(b.w - b.h) < .05, post = b.h > b.w * 1.8;
  const g = new THREE.Group();
  const SIDE = { toolbox: 0xa81c14, cooler: 0x2a6ac8, battery: 0x1e1e22, paint: 0xbfc4c8, tv: 0xa8a090, microwave: 0xd8d6d0, cinder: 0x8d8f92, safe: 0x3a4048, speaker: 0x1a1a1e,
    box: 0xb88a54, cardboard: 0xb88a54, gift: 0x8a2ab8, puzzle: 0x111111, cornhole: 0xc49a5e, grill: 0x2a2a2e, hood: 0x7a1e14, mattress: 0xd8dce4, flatscreen: 0x111111,
    skate: 0x1a1a1e, lawnchair: 0xbfc4c8, sled: 0xa8160e, pallet: 0x7a4e28, door: 0x6a4024, plywood: 0xb89c68, surf: 0xe8e8e0, fridge: 0xdedad0 };
  const boxy = (k, d, top) => { const fm = new THREE.MeshLambertMaterial({ map: J_TEX[k] }), sd = sm(SIDE[k] || 0x888888); g.add(new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, d), [sd, sd, top ? fm : sd, sd, fm, fm])); };
  const tube = (k, r, cap, rep) => { const t = J_TEX[k].clone(); t.needsUpdate = true; t.repeat.set(1, rep ? Math.max(1, Math.round(b.h / .8)) : 1); g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, b.h, 12), [new THREE.MeshLambertMaterial({ map: t }), sm(cap), sm(cap)])); };
  if (cube) {
    const k = heavy ? pick(['toolbox', 'cooler', 'battery', 'paint', 'tv', 'microwave', 'cinder', 'safe', 'speaker'])
                    : pick(['blockA', 'blockB', 'blockC', 'blockD', 'box', 'cardboard', 'crate', 'gift', 'puzzle', 'beach']);
    if (k === 'crate') g.add(new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, .6), blockMats.wood));
    else if (k === 'beach') g.add(new THREE.Mesh(new THREE.SphereGeometry(b.w / 2, 14, 10), new THREE.MeshLambertMaterial({ map: J_TEX.beach })));
    else if (/^block/.test(k) || k === 'puzzle') g.add(new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, .6), new THREE.MeshLambertMaterial({ map: J_TEX[k] })));
    else if (k === 'cinder') { const t = J_TEX.cinder.clone(); t.needsUpdate = true; t.repeat.set(1, 2); const fm = new THREE.MeshLambertMaterial({ map: t }), sd = sm(SIDE.cinder); g.add(new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, .6), [sd, sd, sd, sd, fm, fm])); }
    else boxy(k, k === 'tv' ? .7 : .6, k === 'cardboard' || k === 'box' || k === 'gift');
    g.rotation.y = (R() - .5) * .3;
  } else if (post) {
    const wide = b.w > .35;
    const k = heavy ? (wide ? pick(['propane', 'golf', 'fridge', 'heater', 'extinguisher']) : pick(['paintStack', 'golf', 'steel', 'cinderStack', 'extinguisher']))
                    : pick(['noodle', 'noodle2', 'wiffle', 'rust', 'pvc', 'plank', 'rug']);
    if (k === 'golf') { tube('golf', b.w / 2 + .02, 0x1e2e5a, true); for (let c = 0; c < 3; c++) { const club = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, .5, 4), sm(0xcccccc)); club.position.set((c - 1) * .06, b.h / 2 + .2, (c % 2) * .05); g.add(club); const head = new THREE.Mesh(new THREE.BoxGeometry(.1, .05, .06), sm(0x888888)); head.position.set((c - 1) * .06 + .03, b.h / 2 + .45, (c % 2) * .05); g.add(head); } }
    else if (k === 'fridge') boxy('fridge', .6);
    else if (k === 'propane' || k === 'heater' || k === 'extinguisher') tube(k, b.w / 2 + .04, k === 'extinguisher' ? 0x9a1a14 : 0xdedad2);
    else if (k === 'cinderStack') { const t = J_TEX.cinder.clone(); t.needsUpdate = true; t.repeat.set(1, Math.max(1, Math.round(b.h / .2)) / 2); const fm = new THREE.MeshLambertMaterial({ map: t }), sd = sm(SIDE.cinder); g.add(new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, .4), [sd, sd, sd, sd, fm, fm])); }
    else if (k === 'plank') { const m = blockMats.wood.clone(); m.map = blockMats.wood.map.clone(); m.map.needsUpdate = true; m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; m.map.repeat.set(1, Math.max(1, b.h / .6)); g.add(new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, .3), m)); }
    else tube(k, b.w / 2, { paintStack: 0x9a9ea2, steel: 0x5a6068, wiffle: 0xc8a810, rust: 0x5a2a10, pvc: 0xd0d0c8, rug: 0xe8c070 }[k] || 0xffffff, true);
  } else {
    const k = heavy ? pick(['cornhole', 'grill', 'hood', 'mattress', 'flatscreen']) : pick(['skate', 'lawnchair', 'sled', 'pallet', 'door', 'plywood', 'surf']);
    boxy(k, k === 'skate' ? .5 : k === 'mattress' ? .8 : k === 'flatscreen' ? .25 : .7, true);
    if (k === 'skate') [-1, 1].forEach(sd => [-.2, .2].forEach(z => { const wh = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, .06, 10), sm(0xf2e6c8)); wh.rotation.x = Math.PI / 2; wh.position.set(sd * (b.w / 2 - .2), -b.h / 2 - .02, z); g.add(wh); }));
  }
  return g;
}

const jarGlass = new THREE.MeshLambertMaterial({ color: 0xcfefff, transparent: true, opacity: .38, depthWrite: false });
const jarPee = new THREE.MeshLambertMaterial({ color: 0xf2d21b, emissive: 0x3a2c00 });
const jarLid = new THREE.MeshLambertMaterial({ color: 0x8a8f99 });
const JAR = { w: .34, h: .46 };
function jarMesh() {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(JAR.w / 2, JAR.w / 2, JAR.h * .9, 14), jarGlass); glass.position.y = -JAR.h * .05;
  const pee = new THREE.Mesh(new THREE.CylinderGeometry(JAR.w / 2 - .03, JAR.w / 2 - .03, JAR.h * .62, 14), jarPee); pee.position.y = -JAR.h * .17;
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(JAR.w / 2 + .01, JAR.w / 2 + .01, JAR.h * .12, 14), jarLid); lid.position.y = JAR.h * .44;
  g.add(pee); g.add(glass); g.add(lid);
  return g;
}

let levelMeshes = [];
function clearLevel() {
  for (const m of levelMeshes) { scene.remove(m); m.traverse?.(o => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); }); }
  levelMeshes = [];
  for (const n of G.nicks) { scene.remove(n.wrap); scene.remove(n.root); }
  G.nicks = []; G.nick = null; fx.length = 0; puffs.length = 0;
}
function loadLevel(i) {
  for (let v = 0; v < 10; v++) { buildWorld(i, v); if (stable()) break; }
  startLevel(i);
}
function stable() {
  for (let k = 0; k < G.level.blocks.length; k++) { const b = G.level.blocks[k], p = G.blocks[k].body.getPosition(); if (Math.hypot(p.x - b.x, p.y - b.y) > .12 || Math.abs(G.blocks[k].body.getAngle()) > .08) return false; }
  for (let k = 0; k < G.level.jars.length; k++) { const j = G.level.jars[k], p = G.jars[k].body.getPosition(); if (Math.hypot(p.x - j.x, p.y - j.y - JAR.h / 2) > .12) return false; }
  return true;
}
function buildWorld(i, variant) {
  clearLevel(); G.run++;
  G.lvl = i; G.level = genLevel(G.seed, i, variant);
  const w = G.world = new World({ gravity: Vec2(0, CFG.gravity) });
  const ground = w.createBody(); ground.createFixture(new Edge(Vec2(-40, 0), Vec2(80, 0)), { friction: .8, userData: { kind: 'ground' } });
  ground.createFixture(new Edge(Vec2(-6, 0), Vec2(-6, 40)), { userData: { kind: 'ground' } });
  G.blocks = G.level.blocks.map((b, k) => {
    const m = CFG[b.m];
    const body = w.createDynamicBody({ position: Vec2(b.x, b.y) });
    body.createFixture(new Box(b.w / 2 - .005, b.h / 2 - .005), { density: m.density, friction: m.friction, restitution: m.restitution, userData: { kind: 'block' } });
    const mesh = junkMesh(b, mulberry32((G.seed + G.lvl * 977 + variant * 31 + k * 131) >>> 0)); scene.add(mesh); levelMeshes.push(mesh);
    return { body, mesh };
  });
  G.jars = G.level.jars.map(j => {
    const body = w.createDynamicBody({ position: Vec2(j.x, j.y + JAR.h / 2) });
    const jar = { body, mesh: jarMesh(), broken: false };
    body.createFixture(new Box(JAR.w / 2, JAR.h / 2), { density: .6, friction: .5, restitution: .05, userData: { kind: 'jar', jar } });
    scene.add(jar.mesh); levelMeshes.push(jar.mesh);
    return jar;
  });
  w.on('post-solve', onPostSolve);
  // settle the stack quietly (jars can't break until the first shot)
  G.armed = false;
  for (let k = 0; k < 90; k++) w.step(1 / 60, 8, 3);
  for (const o of [...G.blocks, ...G.jars]) { o.body.setLinearVelocity(Vec2(0, 0)); o.body.setAngularVelocity(0); o.body.setAwake(false); }
}
function startLevel(i) {
  G.throwsLeft = CFG.throws; G.used = 0; G.ended = false; G.state = 'aim'; G.follow = false; G.pan = false;
  ui.lvl.textContent = `LEVEL ${i + 1}/${RUN_LEVELS}`; ui.lvlName.textContent = G.level.name;
  updHud(); syncVisuals();
  // intro: show the structure, then swing back to the cannon
  G.cam.x = G.camTarget.x = Math.min(G.level.maxX - CFG.viewW * .45, 14); G.cam.y = G.camTarget.y = camY();
  const run = G.run;
  setTimeout(() => { if (run === G.run && G.state === 'aim' && !G.pan) G.camTarget.x = aimCamX(); }, 900);
  ui.hint.textContent = 'Drag back from the cannon to aim'; ui.hint.hidden = false; ui.hint.style.opacity = 1; setPhase('idle'); dots.visible = false;
  ui.hud.hidden = false;
}

// ---------------------------------------------------------------- jars
function onPostSolve(contact, impulse) {
  if (!G.armed) return;
  const a = contact.getFixtureA().getUserData() || {}, b = contact.getFixtureB().getUserData() || {};
  let imp = 0; const ni = impulse.normalImpulses || []; for (let k = 0; k < ni.length; k++) imp = Math.max(imp, ni[k]);
  if (a.kind === 'jar' && imp > CFG.jarBreak) a.jar.pending = true;
  if (b.kind === 'jar' && imp > CFG.jarBreak) b.jar.pending = true;
  // thuds
  const now = performance.now();
  if (imp > .6 && now - lastThud > 90) { lastThud = now; sfx.thud(imp); }
  if ((a.kind === 'nick' || b.kind === 'nick') && G.nick && !G.nick.loose) G.nick.hit = true;
}
function breakJar(j) {
  if (j.broken) return;
  j.broken = true;
  const p = j.body.getPosition();
  G.world.destroyBody(j.body);
  j.mesh.visible = false;
  sfx.smash();
  // splash + shards (simple ballistic particles)
  for (let k = 0; k < 26; k++) {
    const a = Math.random() * Math.PI, s = 2 + Math.random() * 4, pee = k < 18;
    const m = new THREE.Mesh(pee ? new THREE.SphereGeometry(.05 + Math.random() * .06, 5, 4) : new THREE.BoxGeometry(.06, .02, .04), pee ? jarPee : jarGlass);
    m.position.set(p.x, p.y, (Math.random() - .5) * .3); scene.add(m); levelMeshes.push(m);
    fx.push({ m, vx: Math.cos(a) * s * (Math.random() < .5 ? -1 : 1) * .7, vy: Math.sin(a) * s, vr: (Math.random() - .5) * 20, life: 1.2 + Math.random() * .5 });
  }
  // puddle if it broke near the ground
  if (p.y < 1.2) { const pd = new THREE.Mesh(new THREE.CircleGeometry(.5 + Math.random() * .3, 14), new THREE.MeshLambertMaterial({ color: 0xe8c418, transparent: true, opacity: .85 })); pd.rotation.x = -Math.PI / 2; pd.position.set(p.x, .012 + Math.random() * .004, 0); pd.scale.set(1.4, 1, 1); scene.add(pd); levelMeshes.push(pd); }
  const left = G.jars.filter(x => !x.broken).length;
  updHud();
  toast(left ? 'SPLASH!' : 'ALL JARS!');
  if (!left && !G.ended) { G.ended = true; const run = G.run; setTimeout(() => { if (run === G.run) endLevel(true); }, 1400); }
}
const fx = [];

// ---------------------------------------------------------------- Nick ragdoll
const SEGS = [
  { k: 'torso', from: 'Hips', to: 'Neck', w: .55, dens: 1.2 },
  { k: 'head', from: 'Neck', to: 'HeadTop_End', p: 'torso', lim: [-.6, .6], circle: true, dens: .9 },
  { k: 'uaL', from: 'LeftArm', to: 'LeftForeArm', p: 'torso', lim: [-3, .4], w: .18, dens: 1 },
  { k: 'faL', from: 'LeftForeArm', to: 'LeftHand', p: 'uaL', lim: [-.1, 2.3], w: .16, dens: 1 },
  { k: 'uaR', from: 'RightArm', to: 'RightForeArm', p: 'torso', lim: [-3, .4], w: .18, dens: 1 },
  { k: 'faR', from: 'RightForeArm', to: 'RightHand', p: 'uaR', lim: [-.1, 2.3], w: .16, dens: 1 },
  { k: 'thL', from: 'LeftUpLeg', to: 'LeftLeg', p: 'torso', lim: [-.6, 2], w: .22, dens: 1.1 },
  { k: 'shL', from: 'LeftLeg', to: 'LeftFoot', p: 'thL', lim: [-2.2, .1], w: .18, dens: 1.1 },
  { k: 'thR', from: 'RightUpLeg', to: 'RightLeg', p: 'torso', lim: [-.6, 2], w: .22, dens: 1.1 },
  { k: 'shR', from: 'RightLeg', to: 'RightFoot', p: 'thR', lim: [-2.2, .1], w: .18, dens: 1.1 },
];
const _q = Q(), _q2 = Q(), _v = V();
function setWorldQuat(bone, qw) { bone.parent.getWorldQuaternion(_q); bone.quaternion.copy(_q.invert().multiply(qw)); bone.updateMatrixWorld(true); }
function fire(speed, mode = 'clean') {
  const nick = makeNick();
  const a = CANNON.angle, mz = muzzle();
  // put Nick's hips at the muzzle, rotated along the barrel
  nick.wrap.rotation.z = a; nick.wrap.updateMatrixWorld(true);
  const hp = nick.B.Hips.getWorldPosition(V()), hd = nick.B.Head.getWorldPosition(V());
  const mid = hp.clone().add(hd).multiplyScalar(.5);
  nick.wrap.position.set(mz.x - mid.x, mz.y - mid.y, 0); nick.wrap.updateMatrixWorld(true);
  const w = G.world, B = nick.B, wp = n => B[n].getWorldPosition(V());
  const unit = wp('Hips').distanceTo(wp('Neck'));
  const vel = Vec2(Math.cos(a) * speed, Math.sin(a) * speed);
  const parts = {}, joints = [];
  for (const s of SEGS) {
    const A = wp(s.from), Bw = wp(s.to), m = A.clone().add(Bw).multiplyScalar(.5);
    const len = Math.max(.05, Math.hypot(Bw.x - A.x, Bw.y - A.y)), ang = Math.atan2(Bw.y - A.y, Bw.x - A.x);
    const body = w.createDynamicBody({ position: Vec2(m.x, m.y), angle: ang, angularDamping: .6, bullet: true });   // bullet = no tunnelling at silly speeds
    const shape = s.circle ? new Circle(len * .42) : new Box(len / 2, unit * s.w / 2);
    body.createFixture(shape, { density: CFG.nickDensity * s.dens, friction: .6, restitution: .12, filterGroupIndex: -2, userData: { kind: 'nick' } });
    body.setLinearVelocity(vel);
    const part = { body, bone: B[s.from], a0: ang, q0: B[s.from].getWorldQuaternion(Q()) };
    if (s.k === 'torso') { part.local = body.getLocalPoint(Vec2(A.x, A.y)); part.z = A.z; }
    if (s.p) {
      // stiff (held in the fly pose) until he hits something, then the limits open up
      const j = w.createJoint(new RevoluteJoint({ enableLimit: true, lowerAngle: 0, upperAngle: 0 }, parts[s.p].body, body, Vec2(A.x, A.y)));
      joints.push({ j, lim: s.lim });
    }
    parts[s.k] = part;
  }
  scene.attach(nick.root);
  nick.parts = parts; nick.joints = joints; nick.loose = false; nick.hit = false; nick.t = 0; nick.mode = mode;
  nick.stiff = mode === 'perfect' ? CFG.perfectStiff : 0;     // perfect: stays rigid a moment after impact and plows through
  if (mode === 'botch') {                                       // botched: limp from the start, tumbling and flailing
    for (const { j, lim } of joints) j.setLimits(lim[0], lim[1]);
    nick.loose = true;
    const spin = (Math.random() < .5 ? -1 : 1) * (CFG.botchSpin * (.7 + Math.random() * .6));
    for (const k in parts) {
      const b = parts[k].body, v = b.getLinearVelocity();
      b.setAngularDamping(.05); b.setAngularVelocity(spin + (k === 'torso' ? 0 : (Math.random() - .5) * 5));
      const p = b.getPosition(), c = parts.torso.body.getPosition(), rx = p.x - c.x, ry = p.y - c.y;
      b.setLinearVelocity(Vec2(v.x - spin * ry + (k === 'torso' ? 0 : (Math.random() - .5) * 3), v.y + spin * rx + (k === 'torso' ? 0 : (Math.random() - .5) * 3)));
    }
    sfx.oof();
  }
  G.nick = nick; G.nicks.push(nick);
  // only the current and previous Nick stay on screen
  while (G.nicks.length > 2) { const old = G.nicks.shift(); scene.remove(old.wrap); scene.remove(old.root); for (const k in old.parts) w.destroyBody(old.parts[k].body); }
  G.throwsLeft--; G.used++; G.armed = true; G.state = 'flight'; G.shotT = 0; G.settleT = 0; G.follow = true; G.pan = false;
  CANNON.recoil = 1; puff(mz.x, mz.y, a);
  shake = Math.min(1.2, .25 + speed / 80);
  sfx.boom(speed); updHud(); updCtrl();
}
function loosen(nick) {
  if (nick.loose) return; nick.loose = true;
  for (const { j, lim } of nick.joints) j.setLimits(lim[0], lim[1]);
  sfx.oof();
}
function syncNick(nick) {
  for (const s of SEGS) {
    const p = nick.parts[s.k], b = p.body, bone = p.bone;
    if (s.k === 'torso') { const hp = b.getWorldPoint(p.local); bone.position.copy(bone.parent.worldToLocal(_v.set(hp.x, hp.y, p.z))); }
    _q2.setFromAxisAngle(ZAX, b.getAngle() - p.a0);
    setWorldQuat(bone, _q2.multiply(p.q0.clone()));
  }
}
const puffs = [];
function puff(x, y, a) {
  for (let k = 0; k < 10; k++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(.25 + Math.random() * .25, 6, 5), new THREE.MeshBasicMaterial({ color: k < 3 ? 0xffc040 : 0xdddddd, transparent: true, opacity: .9 }));
    m.position.set(x, y, (Math.random() - .5) * .4); scene.add(m); levelMeshes.push(m);
    const sp = Math.random() * 2 + (k < 3 ? 3 : 1);
    puffs.push({ m, vx: Math.cos(a + (Math.random() - .5) * .8) * sp, vy: Math.sin(a + (Math.random() - .5) * .8) * sp + .5, life: .6 + Math.random() * .6, max: 1.2 });
  }
}

// ---------------------------------------------------------------- input: drag back from the cannon to aim, then a timing tap for a clean launch
const aim = { on: false, sx: 0, sy: 0, power: 0 };
const pan = { on: false, sx: 0, cx: 0 };
const T = { phase: 'idle', t: 0, pull: 0, angle: 0 };       // phase: idle | timing
const tri = x => { x -= Math.floor(x); return x < .5 ? x * 2 : 2 - x * 2; };
function worldFromScreen(px, py) {
  const r = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector3((px - r.left) / r.width * 2 - 1, -(py - r.top) / r.height * 2 + 1, .5).unproject(camera);
  const dir = ndc.sub(camera.position).normalize(); const t = -camera.position.z / dir.z;
  return camera.position.clone().addScaledVector(dir, t);
}
const cv = renderer.domElement;
cv.addEventListener('pointerdown', e => {
  audioInit();
  if (G.paused) return;
  if (T.phase === 'timing') { resolveLaunch(); return; }
  if (G.state === 'flight' || G.state === 'settle') { if (G.shotT > 1.2) skipShot(); return; }
  if (G.state !== 'aim' || G.throwsLeft <= 0 || G.ended) return;
  const wpt = worldFromScreen(e.clientX, e.clientY);
  const nearCannon = Math.hypot(wpt.x - CANNON.pivot.x, wpt.y - CANNON.pivot.y) < 3.2;
  cv.setPointerCapture(e.pointerId);
  if (nearCannon) { aim.on = true; aim.sx = e.clientX; aim.sy = e.clientY; aim.power = 0; G.camTarget.x = aimCamX(); G.pan = false; }
  else { pan.on = true; pan.sx = e.clientX; pan.cx = G.camTarget.x; G.pan = true; }
});
cv.addEventListener('pointermove', e => {
  if (aim.on) {
    const dx = aim.sx - e.clientX, dy = e.clientY - aim.sy;   // pull back = aim forward
    const len = Math.hypot(dx, dy);
    aim.power = Math.min(1, len / CFG.maxPullPx);
    if (len > 8) { let ang = Math.atan2(dy, dx) * 180 / Math.PI; ang = Math.max(CFG.angleMin, Math.min(CFG.angleMax, ang)); CANNON.angle = ang * Math.PI / 180; }
    updDots();
  } else if (pan.on) {
    const r = cv.getBoundingClientRect(), mPerPx = viewWidth() / r.width;
    G.camTarget.x = clampCamX(pan.cx - (e.clientX - pan.sx) * mPerPx);
  }
});
const endPtr = () => {
  if (aim.on) { aim.on = false; if (aim.power > .12) startTiming(); else dots.visible = false; }
  pan.on = false;
};
cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr);
function updDots() {
  const a = CANNON.angle, mz = muzzle(), sp = CFG.pullSpeed * aim.power, pos = dotGeo.attributes.position;
  for (let k = 0; k < DOTS; k++) { const t = (k + 1) * .055; pos.setXYZ(k, mz.x + Math.cos(a) * sp * t, mz.y + Math.sin(a) * sp * t + .5 * CFG.gravity * t * t, .3); }
  pos.needsUpdate = true; dots.visible = aim.power > .05;
}
// timing: a needle sweeps the bar; stop it in the green for a clean shot, in the gold for a PERFECT super launch
function startTiming() {
  T.phase = 'timing'; T.t = 0; T.pull = aim.power; T.angle = CANNON.angle;
  ui.timing.hidden = false; ui.hint.style.opacity = 0;
  tone(520, 540, .05, .08, 'square');
}
function setPhase(ph) { if (ph === 'idle') { T.phase = 'idle'; ui.timing.hidden = true; } }
function resolveLaunch() {
  if (T.phase !== 'timing') return;
  const off = Math.abs(tri(T.t / CFG.timingSweep) - .5);
  let speed = CFG.pullSpeed * T.pull, label, col, mode;
  if (off <= CFG.perfectZone / 2) { mode = 'perfect'; label = 'PERFECT!'; col = '#ffd21f'; }
  else if (off <= CFG.cleanZone / 2) { mode = 'clean'; label = 'CLEAN'; col = '#7dff8a'; }
  else { mode = 'botch'; speed *= CFG.botchPower; CANNON.angle = Math.max(0, Math.min(CFG.angleMax * Math.PI / 180, T.angle + (Math.random() - .5) * CFG.botchWobble * Math.PI / 90)); label = 'BOTCHED!'; col = '#ff6b5e'; }
  setPhase('idle');
  toast(label, col);
  fire(speed, mode);
}
function tickAim(dt) {
  if (T.phase !== 'timing' || G.paused) return;
  T.t += dt;
  ui.needle.style.left = (tri(T.t / CFG.timingSweep) * 100) + '%';
  if (T.t > CFG.timingSweep * 3) resolveLaunch();      // waited too long: it fires itself wherever the needle is
}
function updCtrl() { if (G.state !== 'aim' || G.paused || G.ended) setPhase('idle'); }
on(window, 'keydown', e => {
  if (e.code === 'KeyR' && G.state !== 'title') loadLevel(G.lvl);
  if ((e.code === 'Space' || e.code === 'Enter') && T.phase === 'timing') { e.preventDefault(); resolveLaunch(); }
});

// ---------------------------------------------------------------- shot flow
function skipShot() { finishShot(); }
function finishShot() {
  if (G.state !== 'flight' && G.state !== 'settle') return;
  if (G.ended) return;
  const left = G.jars.filter(j => !j.broken).length;
  if (!left) return;
  if (G.throwsLeft <= 0) { G.ended = true; G.state = 'done'; const run = G.run; setTimeout(() => { if (run === G.run) endLevel(false); }, 500); return; }
  G.state = 'aim'; G.follow = false; G.camTarget.x = aimCamX();
  ui.hint.textContent = `${G.throwsLeft} Nick${G.throwsLeft > 1 ? 's' : ''} left`; ui.hint.style.opacity = 1; updCtrl();
}
function endLevel(win) {
  G.state = 'done';
  const last = G.lvl + 1 >= RUN_LEVELS, runWon = win && last;
  if (runWon) { runsWon++; try { localStorage.setItem('nickcanon:runsWon', runsWon); } catch (e) {} award(CFG.runTickets); }
  $('resTitle').textContent = runWon ? 'RUN COMPLETE!' : win ? 'LEVEL CLEARED!' : 'OUT OF NICKS';
  $('resTitle').className = 'res' + (win ? '' : ' fail');
  $('rUsed').textContent = `${G.used} of ${CFG.throws}`;
  $('rTixLabel').textContent = runWon ? 'DRINK TICKETS' : 'PROGRESS';
  $('rTix').textContent = runWon ? '+' + CFG.runTickets : `${G.lvl + (win ? 1 : 0)}/${RUN_LEVELS}`;
  const left = G.jars.filter(j => !j.broken).length;
  $('rNote').textContent = runWon ? `All ${RUN_LEVELS} levels smashed.` : win ? `${RUN_LEVELS - G.lvl - 1} to go. Clear all ${RUN_LEVELS} for ${CFG.runTickets} drink tickets.` : `${left} jar${left > 1 ? 's' : ''} still standing. Retry this level as many times as you like.`;
  $('nextBtn').hidden = !win || last; $('retryBtn').hidden = win;
  $('newRunBtn').hidden = !runWon; $('quitRunBtn').hidden = win;
  ui.endOv.hidden = false; ui.hint.hidden = true; updCtrl();
}
function newRun(seed) {
  G.seed = (seed === undefined ? Math.random() * 2 ** 32 : seed) >>> 0;
  ui.endOv.hidden = true; ui.quitOv.hidden = true; ui.titleOv.hidden = true;
  loadLevel(0);
}
function quitRun() {
  ui.quitOv.hidden = true; ui.endOv.hidden = true; ui.hud.hidden = true; ui.hint.hidden = true; setPhase('idle');
  clearLevel(); G.world = null; G.state = 'title'; G.run++;
  $('titleSub').textContent = runsWon ? `Runs won: ${runsWon}` : 'Smash every jar of pee in 3 shots. Clear 10 levels in a row to win.';
  ui.titleOv.hidden = false;
}
// drink tickets: the phone pays them out (js/apps/nickcanon.js -> js/cards.js payouts.nickcanon)
function award(t) { try { if (HOST.finished) HOST.finished({ tickets: t }); } catch (e) { if (window.console) console.error(e); } }
function updHud() {
  ui.jars.innerHTML = G.jars.map(j => `<i class="${j.broken ? 'off' : ''}"></i>`).join('');
  let h = ''; for (let k = 0; k < CFG.throws; k++) h += `<b class="${k < G.throwsLeft ? '' : 'off'}"></b>`; ui.nicks.innerHTML = h;
}
let toastTimer = 0;
function toast(t, col) { ui.toast.style.color = col || ''; ui.toast.textContent = t; ui.toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 900); }

// ---------------------------------------------------------------- menus
ui.play.addEventListener('click', () => { audioInit(); newRun(); });
$('resetBtn').addEventListener('click', () => { if (G.level && G.state !== 'title' && !G.paused) { ui.endOv.hidden = true; loadLevel(G.lvl); } });
$('retryBtn').addEventListener('click', () => { ui.endOv.hidden = true; loadLevel(G.lvl); });
$('nextBtn').addEventListener('click', () => { ui.endOv.hidden = true; loadLevel(G.lvl + 1); });
$('newRunBtn').addEventListener('click', () => newRun());
$('quitRunBtn').addEventListener('click', quitRun);
$('quitBtn').addEventListener('click', () => { if (G.state === 'title' || !ui.endOv.hidden) return; G.paused = true; ui.quitOv.hidden = false; setPhase('idle'); updCtrl(); });
$('keepBtn').addEventListener('click', () => { G.paused = false; ui.quitOv.hidden = true; lastT = performance.now(); updCtrl(); });
$('giveUpBtn').addEventListener('click', () => { G.paused = false; quitRun(); });

// ---------------------------------------------------------------- camera
function viewWidth() { const tf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); return 2 * camDist * tf * camera.aspect; }
function camY() { const tf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)); return camDist * tf * .55; }   // ground sits in the lower part of the screen
function aimCamX() { return clampCamX(-1.8 + viewWidth() / 2); }
function clampCamX(x) { const hw = viewWidth() / 2, lo = -3 + hw, hi = Math.max(lo, (G.level ? G.level.maxX : 20) + 2 - hw); return Math.max(lo, Math.min(hi, x)); }
let shake = 0;
function updCamera(dt) {
  if (G.follow && G.nick) { const p = G.nick.parts.torso.body.getPosition(); G.camTarget.x = clampCamX(p.x + 1.5); }
  G.cam.x += (G.camTarget.x - G.cam.x) * (1 - Math.exp(-dt * (G.follow ? 5 : pan.on ? 20 : 3.2)));
  G.cam.y = camY();
  shake = Math.max(0, shake - dt);
  const sx = shake ? (Math.random() - .5) * shake : 0, sy = shake ? (Math.random() - .5) * shake : 0;
  camera.position.set(G.cam.x + sx, G.cam.y + 2.2 + sy, camDist);
  camera.lookAt(G.cam.x + sx, G.cam.y + sy, 0);
}
function resize() {
  const w = root.clientWidth || innerWidth, h = root.clientHeight || innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h;
  const tf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  camDist = Math.max(CFG.viewW / 2 / (tf * camera.aspect), 9 / tf);
  camera.updateProjectionMatrix();
  scene.fog.near = camDist + 25; scene.fog.far = camDist + 160;
  if (G.level) { G.camTarget.x = clampCamX(G.camTarget.x); }
}
const ro = window.ResizeObserver ? new ResizeObserver(resize) : null;
if (ro) ro.observe(root); else on(window, 'resize', resize);
resize();

// ---------------------------------------------------------------- loop
function syncVisuals() {
  for (const b of G.blocks) { const p = b.body.getPosition(); b.mesh.position.set(p.x, p.y, 0); b.mesh.rotation.z = b.body.getAngle(); }
  for (const j of G.jars) if (!j.broken) { const p = j.body.getPosition(); j.mesh.position.set(p.x, p.y, 0); j.mesh.rotation.z = j.body.getAngle(); }
  barrel.rotation.z = CANNON.angle;
  barrel.position.set(CANNON.pivot.x - Math.cos(CANNON.angle) * CANNON.recoil * .35, CANNON.pivot.y - Math.sin(CANNON.angle) * CANNON.recoil * .35, 0);
}
function allAtRest() {
  const bodies = [...G.blocks.map(b => b.body), ...G.jars.filter(j => !j.broken).map(j => j.body)];
  if (G.nick) { const tp = G.nick.parts.torso.body.getPosition(); if (tp.x < G.level.maxX + 25 && tp.y > -5 && tp.y < 120) for (const k in G.nick.parts) bodies.push(G.nick.parts[k].body); }
  return bodies.every(b => !b.isAwake() || b.getLinearVelocity().length() < CFG.settleSpeed);
}
const DT = 1 / 60;
function stepOnce() {
  G.world.step(DT, 8, 3);
  for (const j of G.jars) if (j.pending && !j.broken) breakJar(j);
  for (const j of G.jars) if (!j.broken && j.body.getPosition().y < -3) breakJar(j);
  if (G.nick) { const nk = G.nick; nk.t += DT; if (nk.hit && nk.hitT === undefined) nk.hitT = nk.t; if ((nk.hitT !== undefined && nk.t - nk.hitT >= nk.stiff) || nk.t > 3) loosen(nk); }
  if (G.state === 'flight' || G.state === 'settle') {
    G.shotT += DT;
    if (G.shotT > .8) {
      G.state = 'settle';
      G.settleT = allAtRest() ? G.settleT + DT : 0;
      if (G.settleT > CFG.settleTime || G.shotT > CFG.maxShotTime) finishShot();
    }
  }
}
let acc = 0, lastT = performance.now();
function frame(now) {
  if (!alive) return;
  rafId = requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - lastT) / 1000); lastT = now;
  if (G.world && G.state !== 'title' && !G.paused) {
    acc += dt; let n = 0;
    while (acc >= DT && n < 5) { stepOnce(); acc -= DT; n++; }
    if (n === 5) acc = 0;
    CANNON.recoil = Math.max(0, CANNON.recoil - dt * 3);
    syncVisuals();
    for (const nk of G.nicks) syncNick(nk);
    for (let k = fx.length - 1; k >= 0; k--) { const f = fx[k]; f.life -= dt; f.vy += CFG.gravity * dt; f.m.position.x += f.vx * dt; f.m.position.y += f.vy * dt; f.m.rotation.z += f.vr * dt; if (f.m.position.y < .02) { f.m.position.y = .02; f.vy *= -.2; f.vx *= .6; } if (f.life <= 0) { scene.remove(f.m); fx.splice(k, 1); } }
    for (let k = puffs.length - 1; k >= 0; k--) { const f = puffs[k]; f.life -= dt; f.m.position.x += f.vx * dt; f.m.position.y += f.vy * dt; f.vx *= .94; f.vy *= .94; f.m.scale.multiplyScalar(1 + dt * 1.5); f.m.material.opacity = Math.max(0, f.life / f.max); if (f.life <= 0) { scene.remove(f.m); puffs.splice(k, 1); } }
    tickAim(dt);
    updCamera(dt);
  } else updCamera(dt);
  renderer.render(scene, camera);
}

// ---------------------------------------------------------------- boot
loadNick().then(() => { if (!alive) return; ui.load.textContent = ''; ui.play.disabled = false; G.cam.x = G.camTarget.x = 6; })
  .catch(err => { if (window.console) console.error(err); if (alive) ui.load.textContent = 'Couldn\'t load Nick. Check your signal and open it again.'; });
rafId = requestAnimationFrame(frame);
// test hooks: simulate a shot instantly (used to check every level can be cleared)
window.__nc = { G, CFG, loadLevel, fire, CANNON, aim, T, startTiming, resolveLaunch,
  cannonScreen() { const v = CANNON.pivot.clone().project(camera), r = renderer.domElement.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, finishShot, newRun, genLevel,
  quiet: on => { muted = on; },
  shoot(ang, pw) { CANNON.angle = ang * Math.PI / 180; fire(pw <= 1 ? pw * 18.5 : pw); let k = 0; while ((G.state === 'flight' || G.state === 'settle') && k++ < 60 * 9) stepOnce(); return G.jars.filter(j => !j.broken).length; } };

return {
  // phone back button: cancels the timing bar, closes / opens the give-up prompt mid-run; otherwise leaves the app
  back: function () {
    if (T.phase === 'timing') { setPhase('idle'); dots.visible = false; return true; }
    if (!ui.quitOv.hidden) { G.paused = false; ui.quitOv.hidden = true; lastT = performance.now(); return true; }
    if (G.state !== 'title' && G.level && ui.endOv.hidden) { G.paused = true; ui.quitOv.hidden = false; return true; }
    return false;
  },
  close: function () {
    alive = false; cancelAnimationFrame(rafId); clearTimeout(toastTimer);
    offs.forEach(f => f()); if (ro) ro.disconnect();
    scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
    });
    renderer.dispose(); if (renderer.forceContextLoss) renderer.forceContextLoss();
    if (CM) CM.legacyMode = oldLegacy;
    if (window.__nc && window.__nc.G === G) delete window.__nc;
  }
};
}};
