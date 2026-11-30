/* =====================================================================
   ROCCO KART 69 — Trattoria tracks.
   Tour-style controls (auto-gas, drag to steer, drag hard to drift,
   let go for a mini-turbo) with an N64 look: low-res blurry render,
   tiny textures, fog, painted sky, cut-out trees.
   One race, 3 laps, you + 3 rivals, 50/100/150cc.
   The track is built from a centerline, so later a path from Blender
   can replace the oval without changing the race logic.
   ===================================================================== */
window.RoccoKart = { mount: function (root, HOST) {
  'use strict';
  HOST = HOST || {};
  var T = window.THREE, alive = true, offs = [];
  var $ = function (s) { return root.querySelector(s); };
  var $$ = function (s) { return root.querySelectorAll(s); };
  function on(t, ev, fn, o) { t.addEventListener(ev, fn, o); offs.push(function () { t.removeEventListener(ev, fn, o); }); }
  // screen pixels -> the page's own pixels (the phone scales its screen to fit the window)
  function zoom() { var w = root.getBoundingClientRect().width; return w && root.offsetWidth ? w / root.offsetWidth : 1; }

  /* ---------- tuning ---------- */
  var LAPS = 3, ROAD = 7, CURB = 1.1, WALL = 11.5, KART_LEN = 2.1;
  var CLASSES = {                 // top speed in m/s, rival skill (share of top speed)
    50:  { top: 17, ai: 0.9, turn: 1.2 },
    100: { top: 21, ai: 0.955, turn: 1.15 },
    150: { top: 25, ai: 0.985, turn: 1.1 }
  };
  var DRIFT_LV = [0.6, 1.3, 2.1], BOOST_FOR = [0.55, 0.95, 1.35], SPARK = [0x55b8ff, 0xff9a2a, 0xff5ad2];
  var POINTS = [9, 6, 3, 1];
  // the four drivers. pose = which of the model's actions is the seated pose; livery = repaint the kart
  var DRIVERS = [
    { id: 'racer-1', name: 'Super Rocco', color: 0xe8312a, pose: 7 },
    { id: 'racer-2', name: 'Little Nick', color: 0x2f6bff, pose: 0 },
    { id: 'racer-3', name: 'CSK Ray', color: 0x2f8f3a, pose: 0, cam: 1.1 },   // he's comically big: lift the camera so he doesn't block the road
    { id: 'racer-4', name: 'Kill Bill Bill', color: 0xd8e01c, pose: 6 }
  ];
  var PICK = 'racer-2';
  try { var pk = localStorage.getItem('kart:driver'); if (DRIVERS.some(function (d) { return d.id === pk; })) PICK = pk; } catch (er) {}
  function driver(id) { return DRIVERS.filter(function (d) { return d.id === id; })[0]; }
  var CC = 100;
  var TEST = { auto: false, steps: 1 };     // for automated checks only

  /* ---------- the track: a centerline sampled every metre ---------- */
  function ovalPath(L, R) {
    var pts = [], step = 1, x, z, a, i;
    // right straight heading +Z, top bend, left straight heading -Z, bottom bend
    for (z = -L / 2; z < L / 2; z += step) pts.push([R, z]);
    var arc = Math.PI * R, n = Math.round(arc / step);
    for (i = 0; i < n; i++) { a = i / n * Math.PI; pts.push([R * Math.cos(a), L / 2 + R * Math.sin(a)]); }
    for (z = L / 2; z > -L / 2; z -= step) pts.push([-R, z]);
    for (i = 0; i < n; i++) { a = Math.PI + i / n * Math.PI; pts.push([R * Math.cos(a), -L / 2 + R * Math.sin(a)]); }
    return pts;
  }
  function makeTrack(raw) {
    var n = raw.length, P = [], len = 0;
    for (var i = 0; i < n; i++) {
      var p = raw[i], q = raw[(i + 1) % n], r = raw[(i - 1 + n) % n];
      var tx = q[0] - r[0], tz = q[1] - r[1], tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      P.push({ x: p[0], z: p[1], tx: tx, tz: tz, nx: -tz, nz: tx, s: len });   // n points to the left of travel
      len += Math.hypot(q[0] - p[0], q[1] - p[1]);
    }
    return { P: P, n: n, len: len };
  }
  // the start line sits partway down the right straight
  // smooth closed curve through control points (centripetal Catmull-Rom), resampled every metre
  function splinePath(C) {
    function cr(p0, p1, p2, p3, t) {
      function tj(ti, a, b) { return ti + Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])); }
      var t0 = 0, t1 = tj(t0, p0, p1), t2 = tj(t1, p1, p2), t3 = tj(t2, p2, p3), tt = t1 + (t2 - t1) * t;
      function L(a, b, ta, tb) { return [(tb - tt) / (tb - ta) * a[0] + (tt - ta) / (tb - ta) * b[0], (tb - tt) / (tb - ta) * a[1] + (tt - ta) / (tb - ta) * b[1]]; }
      var A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
      return L(L(A1, A2, t0, t2), L(A2, A3, t1, t3), t1, t2);
    }
    var n = C.length, dense = [], i, k;
    for (i = 0; i < n; i++) for (k = 0; k < 120; k++) dense.push(cr(C[(i - 1 + n) % n], C[i], C[(i + 1) % n], C[(i + 2) % n], k / 120));
    var out = [dense[0]], acc = 0;
    for (i = 1; i <= dense.length; i++) {
      var a = dense[i - 1], b = dense[i % dense.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      while (acc + d >= 1) { var t = (1 - acc) / d; a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; out.push(a); d = Math.hypot(b[0] - a[0], b[1] - a[1]); acc = 0; }
      acc += d;
    }
    var last = out[out.length - 1]; if (Math.hypot(last[0] - out[0][0], last[1] - out[0][1]) < 0.5) out.pop();
    return out;
  }
  // tracks: the centerline, where the start line sits, and coordinates for the boost pads and cloche rows
  // the Rocco Cup: four tracks shaped like Italian things. Points are drawn as they look on the minimap.
  var TRACKS = {
    olive: { name: 'Olive Crossing', note: 'An olive, pimento and all', theme: 'olive', startAt: [0, -85],
      path: function () { return splinePath([[0,-85],[-70,-78],[-120,-55],[-150,-30],[-148,-2],[-134,20],[-134,44],[-124,70],[-70,92],[0,98],[70,92],[125,66],[152,25],[150,-25],[120,-62],[65,-82]]); } },
    vino: { name: 'Vino Vines', note: 'A bottle of red, neck and all', theme: 'vino', startAt: [0, -118],
      path: function () { return splinePath([[0,-118],[-55,-112],[-68,-60],[-66,20],[-60,62],[-42,92],[-27,118],[-25,170],[-31,194],[-24,214],[0,224],[24,214],[31,194],[25,170],[27,118],[42,92],[60,62],[66,20],[68,-60],[55,-112]]); } },
    pasta: { name: 'Pasta Pass', note: 'A farfalle bowtie', theme: 'pasta', startAt: [-95, -92],
      path: function () { return splinePath([[-75,-86],[-115,-96],[-142,-74],[-158,-40],[-146,0],[-158,40],[-142,74],[-115,96],[-75,86],[-45,45],[-15,27],[15,27],[45,45],[75,86],[115,96],[142,74],[158,40],[146,0],[158,-40],[142,-74],[115,-96],[75,-86],[45,-45],[15,-27],[-15,-27],[-45,-45]]); } },
    boot: { name: 'The Boot', note: 'A little Italy, heel and toe', theme: 'boot', startAt: [0, 195],
      path: function () { return splinePath([[95,175],[35,198],[-35,192],[-90,172],[-100,140],[-100,95],[-118,45],[-145,0],[-185,-42],[-218,-64],[-228,-95],[-204,-114],[-170,-106],[-142,-122],[-130,-160],[-126,-192],[-116,-230],[-82,-240],[-64,-208],[-62,-160],[-25,-82],[25,-25],[70,40],[112,100],[128,148]]); } },
    oval: { name: 'Trattoria Oval', short: 'Oval', note: 'Two long straights, two big bends',
      path: function () { return ovalPath(150, 46); }, start: 40,
      pads: [[-46, 15]], boxes: [[46, 35], [-46, -30], [3, -121]] },
    test: { name: 'Test Track', short: 'Test Track', note: 'Hairpins, an S-bend and a long back straight',
      path: function () { return splinePath([[-90, -90], [40, -90], [100, -72], [118, -25], [92, 15], [95, 55], [122, 88], [125, 125], [100, 150], [60, 142], [28, 106], [-12, 98], [-48, 126], [-95, 132], [-128, 95], [-132, -30], [-118, -82]]); },
      start: 40, pads: [[-131, 10]], boxes: [[25, -90], [94, 40], [-75, 134], [-131, -45]] }
  };
  var CUP = ['olive', 'vino', 'pasta', 'boot'];
  var TRACK_ID = 'olive';
  var SINGLE = 'olive';
  try { var tsv = localStorage.getItem('kart:track'); if (TRACKS[tsv]) SINGLE = tsv; } catch (er) {}
  var TR = makeTrack(TRACKS[TRACK_ID].path());
  var START_I = 0;

  function nearest(px, pz, guess) {   // nearest centerline sample, searched around the last one
    var best = guess, bd = 1e9, n = TR.n;
    for (var k = -18; k <= 18; k++) {
      var i = (guess + k + n) % n, p = TR.P[i], d = (p.x - px) * (p.x - px) + (p.z - pz) * (p.z - pz);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function nearestFull(px, pz) {
    var best = 0, bd = 1e9;
    for (var i = 0; i < TR.n; i++) { var p = TR.P[i], d = (p.x - px) * (p.x - px) + (p.z - pz) * (p.z - pz); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  function lateral(i, px, pz) { var p = TR.P[i]; return (px - p.x) * p.nx + (pz - p.z) * p.nz; }

  /* ---------- renderer: low-res, blurry upscale = N64 ---------- */
  var canvas = $('#view');
  var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.outputEncoding = T.sRGBEncoding;
  var scene = new T.Scene();
  var FOG = 0xf2b27e;
  scene.fog = new T.Fog(FOG, 70, 260);
  scene.background = new T.Color(FOG);
  var camera = new T.PerspectiveCamera(70, 1, 0.5, 900);
  scene.add(new T.HemisphereLight(0xffe6c8, 0x8a4a3a, 1.0));
  var sun = new T.DirectionalLight(0xffc690, 0.75); sun.position.set(-90, 70, 50); scene.add(sun);

  function fit() {
    var w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    var target = 300;                                      // render about 300px on the short side, like a 64
    renderer.setPixelRatio(Math.min(1, target / Math.min(w, h)));
    renderer.setSize(w, h, false);
    var aspect = w / h; camera.aspect = aspect;
    var hf = 78 * Math.PI / 180, vf = 2 * Math.atan(Math.tan(hf / 2) / aspect) * 180 / Math.PI;
    camera.fov = Math.max(58, Math.min(84, vf)); camera.updateProjectionMatrix();
  }
  on(window, 'resize', fit);

  /* ---------- tiny painted textures ---------- */
  function tex(w, h, draw, rep) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d'); draw(g, w, h);
    var t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding;
    t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
    if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; }
    return t;
  }
  function noise(g, w, h, base, amt, n) {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (var i = 0; i < n; i++) { var v = (Math.random() - .5) * amt; g.fillStyle = v > 0 ? 'rgba(255,255,255,' + v + ')' : 'rgba(0,0,0,' + (-v) + ')'; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 2, 2); }
  }
  // Trattoria: the course is a giant restaurant table at dusk. The road is the bare wooden tabletop,
  // everything off the road is a red gingham tablecloth, the rails are breadsticks, and the scenery
  // is what's on the table: Chianti bottles with candles, a plate of spaghetti, meatballs, tomatoes.
  var TX = {
    road: tex(32, 32, function (g, w, h) {           // walnut planks running along the road
      g.fillStyle = '#7a4527'; g.fillRect(0, 0, w, h);
      for (var x = 0; x < w; x++) { var v = Math.sin(x * 1.7) * 0.5 + Math.random() * 0.5; g.fillStyle = 'rgba(' + (v > .5 ? '255,210,160,' + (v - .5) * .25 : '40,15,5,' + (.5 - v) * .35) + ')'; g.fillRect(x, 0, 1, h); }
      for (var i = 0; i < 40; i++) { g.fillStyle = 'rgba(40,15,5,.25)'; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 1, 3 + Math.random() * 6); }
      g.fillStyle = 'rgba(30,10,4,.7)'; g.fillRect(0, 0, 1, h); g.fillRect(16, 0, 1, h);
      g.fillStyle = 'rgba(30,10,4,.5)'; g.fillRect(0, 0, 16, 1); g.fillRect(16, 20, 16, 1);
    }, true),
    cloth: tex(32, 32, function (g, w, h) {          // red gingham
      for (var cx = 0; cx < 4; cx++) for (var cy = 0; cy < 4; cy++) {
        var a = cx % 2 === 0, b = cy % 2 === 0;
        g.fillStyle = a && b ? '#b3141f' : a || b ? '#e7868a' : '#fbf1e4'; g.fillRect(cx * 8, cy * 8, 8, 8);
      }
      for (var i = 0; i < 160; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.12)' : 'rgba(80,0,0,.1)'; g.fillRect(Math.random() * w | 0, Math.random() * h | 0, 1, 1); }
    }, true),
    curb: tex(24, 4, function (g, w, h) { g.fillStyle = '#1f8a3a'; g.fillRect(0, 0, 8, h); g.fillStyle = '#fbf1e4'; g.fillRect(8, 0, 8, h); g.fillStyle = '#c8202a'; g.fillRect(16, 0, 8, h); }, true),
    sticks: tex(32, 32, function (g, w, h) {         // three breadsticks stacked, gaps see-through
      g.clearRect(0, 0, w, h);
      [2, 12, 22].forEach(function (y) {
        var gr = g.createLinearGradient(0, y, 0, y + 8); gr.addColorStop(0, '#f6d999'); gr.addColorStop(.45, '#d9a253'); gr.addColorStop(1, '#8f5a22');
        g.fillStyle = gr; g.fillRect(0, y, w, 8);
        for (var i = 0; i < 14; i++) { g.fillStyle = Math.random() < .6 ? 'rgba(255,248,220,.8)' : 'rgba(90,50,15,.5)'; g.fillRect(Math.random() * w | 0, y + 1 + Math.random() * 6 | 0, 1, 1); }
      });
    }, true),
    check: tex(16, 4, function (g, w, h) { for (var x = 0; x < 16; x++) for (var y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fafafa'; g.fillRect(x, y, 1, 1); } }, true),
    pad: tex(32, 32, function (g, w, h) { g.fillStyle = '#1f8a3a'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffe38a'; for (var k = 0; k < 2; k++) { var y = 4 + k * 14; g.beginPath(); g.moveTo(4, y + 10); g.lineTo(16, y); g.lineTo(28, y + 10); g.lineTo(28, y + 14); g.lineTo(16, y + 4); g.lineTo(4, y + 14); g.fill(); } }),
    basil: tex(32, 48, function (g, w, h) {          // basil in a terracotta pot
      g.fillStyle = '#b5532a'; g.beginPath(); g.moveTo(7, 30); g.lineTo(25, 30); g.lineTo(22, 47); g.lineTo(10, 47); g.fill();
      g.fillStyle = '#d06a3a'; g.fillRect(6, 28, 20, 5); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(6, 32, 20, 1);
      [[16, 14, 9, '#2f7d2c'], [9, 20, 7, '#3d9a36'], [23, 20, 7, '#3d9a36'], [12, 10, 6, '#4fb447'], [20, 9, 6, '#4fb447'], [16, 24, 6, '#2f7d2c']].forEach(function (l) {
        g.fillStyle = l[3]; g.beginPath(); g.ellipse(l[0], l[1], l[2] * .75, l[2], 0, 0, 7); g.fill();
      });
      g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(13, 6, 2, 6);
    }),
    leaf: tex(16, 16, function (g, w, h) { g.fillStyle = '#3d9a36'; g.beginPath(); g.ellipse(8, 8, 5, 7.5, .5, 0, 7); g.fill(); g.strokeStyle = '#2a6a26'; g.beginPath(); g.moveTo(4, 13); g.lineTo(12, 3); g.stroke(); }),
    straw: tex(16, 16, function (g, w, h) { g.fillStyle = '#c9a25a'; g.fillRect(0, 0, w, h); for (var y = 0; y < h; y += 2) { g.fillStyle = y % 4 ? 'rgba(120,80,30,.35)' : 'rgba(255,240,190,.3)'; g.fillRect(0, y, w, 1); } for (var x = 0; x < w; x += 4) { g.fillStyle = 'rgba(110,70,25,.3)'; g.fillRect(x, 0, 1, h); } }, true),
    shadow: tex(32, 32, function (g, w, h) { var gr = g.createRadialGradient(16, 16, 2, 16, 16, 16); gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }),
    spark: tex(16, 16, function (g, w, h) { var gr = g.createRadialGradient(8, 8, 0, 8, 8, 8); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.4, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }),
    cloud: tex(64, 32, function (g, w, h) { g.fillStyle = '#ffd9c2'; [[16, 20, 11], [30, 14, 13], [46, 19, 11], [26, 22, 9], [40, 23, 9]].forEach(function (c) { g.beginPath(); g.arc(c[0], c[1], c[2], 0, 7); g.fill(); }); })
  };

  /* ---------- building the course ---------- */
  function strip(pos, uv, n) {
    var idx = []; for (var i = 0; i < n; i++) { var k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals(); return g;
  }
  // a ribbon between two sideways offsets from the centerline
  function ribbon(a, b, y, map, vPer, uRep) {
    var pos = [], uv = [], n = TR.n;
    for (var i = 0; i <= n; i++) {
      var p = TR.P[i % n], s = i === n ? TR.len : p.s;
      pos.push(p.x + p.nx * a, y, p.z + p.nz * a, p.x + p.nx * b, y, p.z + p.nz * b);
      uv.push(0, s / vPer, uRep || 1, s / vPer);
    }
    var m = new T.Mesh(strip(pos, uv, n), new T.MeshLambertMaterial({ map: map, side: T.DoubleSide }));
    world.add(m); return m;
  }
  // breadstick rails: a see-through upright ribbon
  function railRibbon(off, h) {
    var pos = [], uv = [], n = TR.n;
    for (var i = 0; i <= n; i++) {
      var p = TR.P[i % n], s = i === n ? TR.len : p.s, x = p.x + p.nx * off, z = p.z + p.nz * off;
      pos.push(x, 0.15, z, x, h, z); uv.push(s / 9, 0, s / 9, 1);
    }
    world.add(new T.Mesh(strip(pos, uv, n), new T.MeshLambertMaterial({ map: TX.sticks, side: T.DoubleSide, alphaTest: 0.5, transparent: false })));
  }
  function clear(x, z, r) { var j = nearestFull(x, z); return Math.abs(lateral(j, x, z)) > WALL + r + 0.8; }
  function onTable(x, z, y) { var m = new T.Group(); m.position.set(x, y == null ? -0.3 : y, z); world.add(m); return m; }
  function lathe(points, mat, seg) { return new T.Mesh(new T.LatheGeometry(points.map(function (p) { return new T.Vector2(p[0], p[1]); }), seg || 8), mat); }
  var M = {
    glass: new T.MeshLambertMaterial({ color: 0x2f6b35, emissive: 0x0b2a10, flatShading: true }),
    straw: new T.MeshLambertMaterial({ map: TX.straw, flatShading: true }),
    wax: new T.MeshLambertMaterial({ color: 0xf6ecd2, emissive: 0x3a2a10 }),
    meat: new T.MeshLambertMaterial({ color: 0x6b3620, flatShading: true }),
    sauce: new T.MeshLambertMaterial({ color: 0xb3221a, flatShading: true }),
    tomato: new T.MeshLambertMaterial({ color: 0xd9261c, emissive: 0x2a0000, flatShading: true }),
    stem: new T.MeshLambertMaterial({ color: 0x2f7d2c, flatShading: true }),
    plate: new T.MeshLambertMaterial({ color: 0xf7f1e6, flatShading: true }),
    noodle: new T.MeshLambertMaterial({ color: 0xf2d27a, flatShading: true }),
    cheese: new T.MeshLambertMaterial({ color: 0xf0d58a, flatShading: true }),
    rind: new T.MeshLambertMaterial({ color: 0xc99a45, flatShading: true }),
    wood: new T.MeshLambertMaterial({ color: 0x5a3018, flatShading: true }),
    metal: new T.MeshLambertMaterial({ color: 0xc9c4bc, flatShading: true }),
    wine: new T.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }),
    red: new T.MeshLambertMaterial({ color: 0x6a0c1a, emissive: 0x2a0008 }),
    oil: new T.MeshLambertMaterial({ color: 0xc9a62a, emissive: 0x3a2a00, transparent: true, opacity: 0.8 }),
    basket: new T.MeshLambertMaterial({ map: TX.straw, flatShading: true }),
    bread: new T.MeshLambertMaterial({ color: 0xd9a253, flatShading: true }),
    pole: new T.MeshLambertMaterial({ color: 0x2a1a12 })
  };
  var flameMat = new T.SpriteMaterial({ map: TX.spark, color: 0xffb347, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false });
  var bulbMat = new T.SpriteMaterial({ map: TX.spark, color: 0xffd27a, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false });
  var flames = [];

  function chianti(x, z, s) {        // straw-wrapped bottle with a candle and dripping wax
    var g = onTable(x, z);
    g.add(lathe([[0, 0], [2.3, 0.1], [2.6, 1.2], [2.6, 3.6], [2.1, 4.8], [0.9, 5.8], [0.6, 7.6], [0.7, 8], [0, 8]], M.glass, 9));
    var basket = lathe([[0, 0], [2.45, 0], [2.75, 1.2], [2.75, 3.4], [2.3, 4.1], [2.0, 4.1]], M.straw, 9); basket.scale.setScalar(1.02); g.add(basket);
    var candle = new T.Mesh(new T.CylinderGeometry(0.55, 0.6, 2.4, 7), M.wax); candle.position.y = 9.1; g.add(candle);
    for (var i = 0; i < 5; i++) { var a = i / 5 * Math.PI * 2 + Math.random(), drip = new T.Mesh(new T.CylinderGeometry(0.2, 0.25, 1 + Math.random() * 2.2, 5), M.wax); drip.position.set(Math.cos(a) * 0.7, 7.6 - drip.geometry.parameters.height / 2 + 0.8, Math.sin(a) * 0.7); g.add(drip); }
    var f = new T.Sprite(flameMat); f.scale.set(1.2, 2, 1); f.position.y = 10.9; g.add(f); flames.push(f);
    g.scale.setScalar(s); return g;
  }
  function meatball(x, z, r, y) { var m = new T.Mesh(new T.IcosahedronGeometry(r, 1), M.meat); m.position.set(x, (y == null ? -0.3 : y) + r * 0.85, z); m.rotation.set(Math.random() * 3, Math.random() * 3, 0); world.add(m); return m; }
  function tomato(x, z, r) {
    var g = onTable(x, z), b = new T.Mesh(new T.IcosahedronGeometry(r, 1), M.tomato); b.scale.y = 0.82; b.position.y = r * 0.8; g.add(b);
    for (var i = 0; i < 5; i++) { var l = new T.Mesh(new T.ConeGeometry(r * 0.12, r * 0.6, 3), M.stem); var a = i / 5 * Math.PI * 2; l.position.set(Math.cos(a) * r * 0.22, r * 1.6, Math.sin(a) * r * 0.22); l.rotation.set(Math.sin(a) * 1.3, 0, -Math.cos(a) * 1.3); g.add(l); }
    return g;
  }
  function spaghettiPlate(x, z) {
    var g = onTable(x, z);
    g.add(lathe([[0, 0], [10, 0], [14.5, 0.9], [15.2, 1.4], [14.6, 1.5], [9.5, 0.6], [0, 0.6]], M.plate, 16));
    var sauce = new T.Mesh(new T.CylinderGeometry(7.5, 8.5, 0.6, 12), M.sauce); sauce.position.y = 1.0; g.add(sauce);
    for (var i = 0; i < 7; i++) {
      var k = new T.Mesh(new T.TorusKnotGeometry(3.2 + Math.random(), 0.32, 40, 4, 2 + (i % 3), 3), M.noodle);
      k.rotation.set(Math.PI / 2 + (Math.random() - .5) * .6, 0, Math.random() * 6); k.scale.set(1, 1, 0.45);
      k.position.set((Math.random() - .5) * 5, 2 + i * 0.25, (Math.random() - .5) * 5); g.add(k);
    }
    [[2.5, 1.5], [-2.8, 1.2], [0.4, -3], [-0.5, 3.2]].forEach(function (p) { var m = new T.Mesh(new T.IcosahedronGeometry(1.9, 1), M.meat); m.position.set(p[0], 4.2, p[1]); g.add(m); });
    var lf = new T.SpriteMaterial({ map: TX.leaf, transparent: true, alphaTest: 0.4 });
    for (var j = 0; j < 4; j++) { var sp = new T.Sprite(lf); sp.scale.set(1.8, 1.8, 1); sp.position.set((Math.random() - .5) * 6, 6.2, (Math.random() - .5) * 6); g.add(sp); }
    var fork = new T.Group(), handle = new T.Mesh(new T.BoxGeometry(0.6, 0.3, 12), M.metal); handle.position.z = -6; fork.add(handle);
    for (var t = -1.5; t <= 1.5; t++) { var tine = new T.Mesh(new T.BoxGeometry(0.22, 0.25, 3), M.metal); tine.position.set(t * 0.45, 0, 1.4); fork.add(tine); }
    fork.position.set(3, 5.4, -2); fork.rotation.set(-0.7, 0.6, 0); g.add(fork);
    return g;
  }
  function parmesan(x, z, s) {
    var g = onTable(x, z), shape = new T.Shape(); shape.moveTo(0, 0); shape.lineTo(6, -2); shape.lineTo(6, 2); shape.lineTo(0, 0);
    var w = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: 3.2, bevelEnabled: false }), M.cheese); w.rotation.x = -Math.PI / 2; g.add(w);
    var r = new T.Mesh(new T.BoxGeometry(0.6, 3.2, 4.1), M.rind); r.position.set(6.1, 1.6, 0); g.add(r);
    g.scale.setScalar(s); g.rotation.y = Math.random() * 6; return g;
  }
  function wineGlass(x, z, s) {
    var g = onTable(x, z);
    g.add(lathe([[0, 0], [2.2, 0], [2.2, 0.25], [0.3, 0.5], [0.25, 4.5], [1.3, 5.2], [2.4, 6.6], [2.5, 8.6], [2.45, 8.6], [2.3, 6.7], [0, 5.4]], M.wine, 12));
    var w = lathe([[0, 5.45], [1.25, 5.45], [2.1, 6.4], [2.25, 7.1], [0, 7.1]], M.red, 12); g.add(w);
    g.scale.setScalar(s); return g;
  }
  function pepperMill(x, z, s) {
    var g = onTable(x, z);
    g.add(lathe([[0, 0], [1.5, 0], [1.6, 0.6], [1.15, 2.5], [1.15, 6], [1.55, 7.2], [1.4, 8.6], [0.4, 9.2], [0.4, 9.8], [0, 9.8]], M.wood, 8));
    g.scale.setScalar(s); return g;
  }
  function oliveOil(x, z, s) {
    var g = onTable(x, z);
    g.add(lathe([[0, 0], [1.6, 0], [1.7, 5], [0.6, 6.5], [0.45, 8], [0, 8]], M.oil, 8));
    var cork = new T.Mesh(new T.CylinderGeometry(0.5, 0.45, 0.9, 6), M.wood); cork.position.y = 8.3; g.add(cork);
    g.scale.setScalar(s); return g;
  }
  function breadBasket(x, z, ry) {
    var g = onTable(x, z);
    g.add(lathe([[0, 0], [5, 0], [6.5, 3.2], [6.8, 3.4], [6.4, 3.4], [4.9, 0.4], [0, 0.4]], M.basket, 12));
    for (var i = 0; i < 6; i++) {
      var loaf = new T.Mesh(new T.CapsuleGeometry(1.1, 4.2, 2, 6), M.bread); loaf.rotation.set(Math.PI / 2 - 0.4 + Math.random() * .3, 0, (i - 2.5) * 0.35);
      loaf.position.set((i - 2.5) * 1.6, 3.6, (Math.random() - .5) * 2); g.add(loaf);
    }
    var napkin = new T.Mesh(new T.ConeGeometry(4.5, 3, 4, 1, true), M.plate); napkin.position.set(0, 3.8, -2.5); napkin.rotation.x = 0.4; g.add(napkin);
    g.rotation.y = ry || 0; return g;
  }
  function stringLights(i, height) {       // a festoon of bulbs strung across the road
    var p = TR.P[i], a = new T.Vector3(p.x + p.nx * (WALL + 1.5), height, p.z + p.nz * (WALL + 1.5)), b = new T.Vector3(p.x - p.nx * (WALL + 1.5), height, p.z - p.nz * (WALL + 1.5));
    [a, b].forEach(function (q) { var pole = new T.Mesh(new T.CylinderGeometry(0.22, 0.28, height, 5), M.pole); pole.position.set(q.x, height / 2, q.z); world.add(pole); });
    var pts = [];
    for (var k = 0; k <= 16; k++) { var t = k / 16, q = a.clone().lerp(b, t); q.y -= Math.sin(t * Math.PI) * 2.2; pts.push(q); if (k % 2 === 0 && k && k < 16) { var bl = new T.Sprite(bulbMat); bl.scale.setScalar(1.3); bl.position.copy(q).y -= 0.35; world.add(bl); } }
    world.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: 0x2a1a12 })));
  }

  function turnAt(i, w) { var a = TR.P[(i - w + TR.n) % TR.n], b = TR.P[(i + w) % TR.n], d = Math.atan2(b.tz, b.tx) - Math.atan2(a.tz, a.tx); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
  function bends() {               // the tightest point of each bend, and which way it turns
    var out = [], i;
    for (i = 0; i < TR.n; i++) {
      var t = turnAt(i, 10); if (Math.abs(t) < 0.35) continue;
      if (Math.abs(turnAt((i - 1 + TR.n) % TR.n, 10)) > Math.abs(t) || Math.abs(turnAt((i + 1) % TR.n, 10)) > Math.abs(t)) continue;
      if (out.some(function (o) { return Math.abs(wrapD(TR.P[o.i].s - TR.P[i].s)) < 45; })) continue;
      out.push({ i: i, sd: Math.sign(t) });
    }
    return out;
  }
  /* ---------- themed props ---------- */
  function mat(c, o) { var m = new T.MeshLambertMaterial(Object.assign({ color: c, flatShading: true }, o || {})); return m; }
  var MT = {
    olive: mat(0x6b8a24), oliveDark: mat(0x3a4a14), pimento: mat(0xd7261c), bark: mat(0x6a5a48), leafy: mat(0x8fa262), leafy2: mat(0x6f8a4a),
    bowl: mat(0x2f5fae), bowlIn: mat(0xf4ecdc), barrel: mat(0x8a5230), band: mat(0x3a3a3a), grape: mat(0x5a1f6a), grape2: mat(0x7a2f8a), vine: mat(0x3f7a2a), post: mat(0x6b4a2a),
    pasta: mat(0xf0cf72), pastaDark: mat(0xd9ae4a), stone: mat(0xefe6d2), stone2: mat(0xd6c8a8), tufa: mat(0xd8b27a), tufaDark: mat(0xa87e4a),
    black: mat(0x1a1a1e), gold: mat(0xd9b13a), silver: mat(0xc9ccd2), red: mat(0xc8202a), green: mat(0x1f8a3a), white: mat(0xf7f2e6), lemon: mat(0xf2d43a), land: mat(0x7aa64a)
  };
  function giantOlive(x, z, s, stand) {
    var g = onTable(x, z), body = new T.Mesh(new T.IcosahedronGeometry(1, 1), MT.olive); body.scale.set(1.5, 1.05, 1.05);
    var pim = new T.Mesh(new T.IcosahedronGeometry(0.42, 0), MT.pimento); pim.position.x = 1.38; pim.scale.set(0.5, 1, 1);
    var o = new T.Group(); o.add(body, pim); if (stand) o.rotation.z = Math.PI / 2; o.position.y = stand ? 1.5 : 1.0; o.rotation.y = Math.random() * 6; g.add(o);
    g.scale.setScalar(s); return g;
  }
  function oliveTree(x, z, s) {
    var g = onTable(x, z);
    var t1 = new T.Mesh(new T.CylinderGeometry(0.5, 0.9, 4, 6), MT.bark); t1.position.y = 2; t1.rotation.z = 0.25; g.add(t1);
    var t2 = new T.Mesh(new T.CylinderGeometry(0.35, 0.5, 3, 6), MT.bark); t2.position.set(0.7, 4.6, 0); t2.rotation.z = -0.4; g.add(t2);
    [[0, 6.4, 0, 2.8, MT.leafy], [1.8, 6, 0.8, 2.1, MT.leafy2], [-1.6, 5.8, -0.6, 2.2, MT.leafy2], [0.4, 7.4, -1, 1.9, MT.leafy]].forEach(function (c) {
      var b = new T.Mesh(new T.IcosahedronGeometry(c[3], 0), c[4]); b.position.set(c[0], c[1], c[2]); b.scale.y = 0.7; g.add(b);
    });
    for (var i = 0; i < 6; i++) { var ol = new T.Mesh(new T.IcosahedronGeometry(0.28, 0), i % 2 ? MT.olive : MT.oliveDark); var a = Math.random() * 6; ol.position.set(Math.cos(a) * 2.2, 5.2 + Math.random(), Math.sin(a) * 2.2); g.add(ol); }
    g.scale.setScalar(s); g.rotation.y = Math.random() * 6; return g;
  }
  function oliveBowl(x, z, s) {
    var g = onTable(x, z);
    g.add(lathe([[0, 0], [2.2, 0], [3.8, 1.6], [4.4, 2.6], [4.0, 2.6], [3.4, 1.8], [0, 1.1]], MT.bowl, 12));
    for (var i = 0; i < 18; i++) { var a = Math.random() * 6, r = Math.random() * 2.8, ol = new T.Mesh(new T.IcosahedronGeometry(0.7, 0), MT.olive); ol.scale.set(1.3, 1, 1); ol.position.set(Math.cos(a) * r, 1.8 + Math.random() * 0.9, Math.sin(a) * r); ol.rotation.y = a; g.add(ol); }
    g.scale.setScalar(s); return g;
  }
  function barrel(x, z, s, lying) {
    var b = new T.Group();
    b.add(lathe([[0, 0], [2.2, 0], [2.6, 1.2], [2.75, 2.5], [2.6, 3.8], [2.2, 5], [0, 5]], MT.barrel, 12));
    [0.5, 1.6, 3.4, 4.5].forEach(function (y) { var r = 2.2 + Math.sin(y / 5 * Math.PI) * 0.55; var bd = new T.Mesh(new T.TorusGeometry(r + 0.05, 0.12, 4, 14), MT.band); bd.rotation.x = Math.PI / 2; bd.position.y = y; b.add(bd); });
    var g = onTable(x, z); if (lying) { b.rotation.z = Math.PI / 2; b.position.set(2.5, 2.7, 0); } g.add(b); g.rotation.y = Math.random() * 6; g.scale.setScalar(s); return g;
  }
  function grapes(x, z, s) {
    var g = onTable(x, z);
    var rows = [5, 4, 4, 3, 2, 1], y = 1;
    rows.forEach(function (n, r) { for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2 + r, rr = n > 1 ? 0.55 * n / 2 : 0; var b = new T.Mesh(new T.IcosahedronGeometry(0.55, 1), (i + r) % 3 ? MT.grape : MT.grape2); b.position.set(Math.cos(a) * rr, 6 - r * 0.85 - y, Math.sin(a) * rr); g.add(b); } });
    var stem = new T.Mesh(new T.CylinderGeometry(0.12, 0.12, 1.4, 4), MT.post); stem.position.y = 5.6; g.add(stem);
    var lf = new T.Mesh(new T.IcosahedronGeometry(1.2, 0), MT.vine); lf.scale.set(1.3, 0.25, 1); lf.position.set(0.9, 5.4, 0); g.add(lf);
    g.scale.setScalar(s); return g;
  }
  function vineRow(x, z, len, ry) {
    var g = onTable(x, z); g.rotation.y = ry;
    for (var i = 0; i <= len; i += 6) { var p = new T.Mesh(new T.BoxGeometry(0.35, 3.4, 0.35), MT.post); p.position.set(i - len / 2, 1.7, 0); g.add(p); }
    var hedge = new T.Mesh(new T.BoxGeometry(len, 1.6, 1.6), MT.vine); hedge.position.y = 2.6; g.add(hedge);
    for (var j = 0; j < len / 2.2; j++) { var c = new T.Mesh(new T.IcosahedronGeometry(0.42, 0), j % 2 ? MT.grape : MT.grape2); c.position.set(-len / 2 + j * 2.2 + Math.random(), 1.6, (Math.random() < .5 ? -1 : 1) * 0.85); c.scale.y = 1.4; g.add(c); }
    return g;
  }
  function farfalle(x, z, s) {
    var sh = new T.Shape(), pts = [];
    for (var i = 0; i <= 12; i++) { var t = i / 12; pts.push([2.6, -1.6 + t * 3.2 + (i % 2 ? 0.12 : 0)]); }
    sh.moveTo(0, -0.45); sh.lineTo(2.6, -1.6);
    for (var k = 0; k <= 8; k++) sh.lineTo(2.6 + (k % 2 ? 0.25 : 0), -1.6 + k * 0.4);
    sh.lineTo(0, 0.45);
    sh.lineTo(-2.6, 1.6); for (var k2 = 0; k2 <= 8; k2++) sh.lineTo(-2.6 - (k2 % 2 ? 0.25 : 0), 1.6 - k2 * 0.4);
    sh.lineTo(0, -0.45);
    var m = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 0.25, bevelEnabled: false }), MT.pasta);
    var pinch = new T.Mesh(new T.CylinderGeometry(0.35, 0.35, 1.1, 6), MT.pastaDark); pinch.position.z = 0.12;
    var o = new T.Group(); o.add(m, pinch); o.rotation.x = -Math.PI / 2 + 0.25; o.position.y = 0.5;
    var g = onTable(x, z); g.add(o); g.rotation.y = Math.random() * 6; g.scale.setScalar(s); return g;
  }
  function penne(x, z, s) {
    var t = new T.Mesh(new T.CylinderGeometry(0.75, 0.75, 4.2, 10, 1, true), Object.assign(MT.pasta.clone(), { side: T.DoubleSide }));
    t.rotation.z = Math.PI / 2 - 0.18; t.position.y = 0.9;
    var g = onTable(x, z); g.add(t); g.rotation.y = Math.random() * 6; g.scale.setScalar(s); return g;
  }
  function pisa(x, z, s) {
    var g = onTable(x, z), tower = new T.Group();
    for (var i = 0; i < 7; i++) {
      var r = 2.4, seg = new T.Mesh(new T.CylinderGeometry(r, r, 2.4, 14), i % 2 ? MT.stone : MT.stone2); seg.position.y = 1.2 + i * 2.6; tower.add(seg);
      var lip = new T.Mesh(new T.CylinderGeometry(r + 0.35, r + 0.35, 0.25, 14), MT.white); lip.position.y = 2.5 + i * 2.6; tower.add(lip);
    }
    var bell = new T.Mesh(new T.CylinderGeometry(1.6, 1.6, 2.4, 12), MT.stone); bell.position.y = 7 * 2.6 + 1.2; tower.add(bell);
    var cap = new T.Mesh(new T.ConeGeometry(1.7, 0.8, 12), MT.stone2); cap.position.y = 7 * 2.6 + 2.8; tower.add(cap);
    tower.rotation.z = 0.09; g.add(tower); g.scale.setScalar(s); return g;
  }
  function colosseum(x, z, s) {
    var archTex = tex(64, 32, function (c, w, h) { c.fillStyle = '#d8b27a'; c.fillRect(0, 0, w, h); for (var row = 0; row < 3; row++) for (var col = 0; col < 4; col++) { c.fillStyle = '#5a3a1e'; c.fillRect(col * 16 + 4, row * 10 + 3, 8, 6); c.beginPath(); c.arc(col * 16 + 8, row * 10 + 3, 4, Math.PI, 0); c.fill(); } c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, 9, w, 1); c.fillRect(0, 19, w, 1); }, true);
    archTex.repeat.set(8, 1);
    var g = onTable(x, z), wallM = new T.MeshLambertMaterial({ map: archTex, side: T.DoubleSide });
    var outer = new T.Mesh(new T.CylinderGeometry(12, 12, 9, 24, 1, true, 0, Math.PI * 1.55), wallM); outer.position.y = 4.5; outer.scale.z = 0.75; g.add(outer);
    var low = new T.Mesh(new T.CylinderGeometry(12, 12, 5, 24, 1, true, Math.PI * 1.55, Math.PI * 0.45), wallM); low.position.y = 2.5; low.scale.z = 0.75; g.add(low);
    var inner = new T.Mesh(new T.CylinderGeometry(8.5, 8.5, 6, 20, 1, true), wallM); inner.position.y = 3; inner.scale.z = 0.7; g.add(inner);
    var floor = new T.Mesh(new T.CylinderGeometry(8.4, 8.4, 0.4, 20), MT.tufaDark); floor.scale.z = 0.7; floor.position.y = 0.2; g.add(floor);
    g.scale.setScalar(s); g.rotation.y = Math.random() * 6; return g;
  }
  function gondola(x, z, s) {
    var sh = new T.Shape(); sh.moveTo(-7, 2.2); sh.quadraticCurveTo(-6, 0, -3, 0); sh.lineTo(3, 0); sh.quadraticCurveTo(6.5, 0, 7.5, 3.2); sh.lineTo(7.1, 3.3); sh.quadraticCurveTo(6, 1.1, 3, 1.1); sh.lineTo(-3, 1.1); sh.quadraticCurveTo(-5.5, 1.1, -6.6, 2.6); sh.closePath();
    var hull = new T.Mesh(new T.ExtrudeGeometry(sh, { depth: 1.6, bevelEnabled: false }), MT.black); hull.position.z = -0.8;
    var seat = new T.Mesh(new T.BoxGeometry(2.2, 0.6, 1.4), MT.red); seat.position.set(0, 1.3, 0);
    var oar = new T.Mesh(new T.CylinderGeometry(0.08, 0.08, 7, 4), MT.post); oar.position.set(-4, 2.6, 0.5); oar.rotation.z = 0.5;
    var g = onTable(x, z, -0.2); g.add(hull, seat, oar); g.rotation.y = Math.random() * 6; g.scale.setScalar(s); return g;
  }
  function flag(x, z, s) {
    var g = onTable(x, z), pole = new T.Mesh(new T.CylinderGeometry(0.12, 0.12, 8, 5), MT.silver); pole.position.y = 4; g.add(pole);
    [MT.green, MT.white, MT.red].forEach(function (m, i) { var p = new T.Mesh(new T.BoxGeometry(1.2, 2.4, 0.08), m); p.position.set(0.6 + i * 1.2, 6.7, 0); g.add(p); });
    g.rotation.y = Math.random() * 6; g.scale.setScalar(s); return g;
  }
  function moka(x, z, s) {
    var g = onTable(x, z);
    g.add(lathe([[0, 0], [1.8, 0], [1.3, 2.2], [1.25, 2.4], [1.6, 2.6], [1.9, 4.6], [1.6, 4.9], [0.5, 5.4], [0, 5.4]], MT.silver, 8));
    var h = new T.Mesh(new T.BoxGeometry(0.4, 2.2, 0.5), MT.black); h.position.set(-2.1, 3.6, 0); g.add(h);
    var sp = new T.Mesh(new T.ConeGeometry(0.35, 1, 4), MT.silver); sp.position.set(1.9, 4.6, 0); sp.rotation.z = -0.9; g.add(sp);
    g.scale.setScalar(s); g.rotation.y = Math.random() * 6; return g;
  }
  function pizza(x, z, s, type) {
    var top = new T.MeshLambertMaterial({ map: new T.CanvasTexture(drawIcon(type || 'pepperoni', 96)) }); top.map.encoding = T.sRGBEncoding;
    var m = new T.Mesh(new T.CylinderGeometry(6, 6, 0.6, 20), [mat(0xc98a3a), top, mat(0xc98a3a)]); m.position.y = 0.3;
    var g = onTable(x, z); g.add(m); g.rotation.y = Math.random() * 6; g.scale.setScalar(s); return g;
  }
  function lemon(x, z, s) { var m = new T.Mesh(new T.IcosahedronGeometry(1, 1), MT.lemon); m.scale.set(1.35, 1, 1); m.position.y = 0.9; var g = onTable(x, z); g.add(m); g.rotation.y = Math.random() * 6; g.scale.setScalar(s); return g; }

  /* ---------- per-track looks ---------- */
  function clothTex(dark, mid, light) {
    return tex(32, 32, function (g) {
      for (var cx = 0; cx < 4; cx++) for (var cy = 0; cy < 4; cy++) { var a = cx % 2 === 0, b = cy % 2 === 0; g.fillStyle = a && b ? dark : a || b ? mid : light; g.fillRect(cx * 8, cy * 8, 8, 8); }
      for (var i = 0; i < 160; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.12)' : 'rgba(0,0,0,.08)'; g.fillRect(Math.random() * 32 | 0, Math.random() * 32 | 0, 1, 1); }
    }, true);
  }
  var CLOTHS = {
    red: ['#b3141f', '#e7868a', '#fbf1e4'], green: ['#3f6e1e', '#9fbf7a', '#f6f1e0'], wine: ['#5e0f2c', '#b06a86', '#f8eef0'], blue: ['#1f5fae', '#86b0e0', '#f2f6fb']
  };
  // fill the inside of the loop: the olive's flesh, the bottle's glass, the pasta, the land of Italy
  function infield(color, y, extra) {
    var area = 0, n = TR.n;
    for (var i = 0; i < n; i++) { var a = TR.P[i], b = TR.P[(i + 1) % n]; area += a.x * b.z - b.x * a.z; }
    var sd = area > 0 ? 1 : -1, off = WALL + 0.5, sh = new T.Shape();
    for (var k = 0; k < n; k += 2) { var p = TR.P[k], x = p.x + p.nx * off * sd, z = p.z + p.nz * off * sd; if (!k) sh.moveTo(x, -z); else sh.lineTo(x, -z); }
    var m = new T.Mesh(new T.ShapeGeometry(sh), new T.MeshLambertMaterial({ color: color }));
    m.rotation.x = -Math.PI / 2; m.position.y = y == null ? -0.24 : y; world.add(m);
    return sd;
  }
  // place one prop at a map position (the shapes are drawn as you see them on the minimap), if it doesn't sit on the road
  function at(x, z, r, make) { var wx = -x, wz = z; if (clear(wx, wz, r)) { make(wx, wz); return true; } return false; }
  var THEMES = {
    trattoria: { cloth: 'red', props: function () {
      spaghettiPlate(0, 0);
      [[parmesan, -14, 36, 1.4], [oliveOil, 16, -34, 1.1], [pepperMill, -18, -40, 1], [wineGlass, 18, 30, 1.15]].forEach(function (d) { if (clear(d[1], d[2], 4)) d[0](d[1], d[2], d[3]); });
      bends().forEach(function (b) { onBend(b, function (x, z) { chianti(x, z, 1.1 + Math.random() * 0.2); }); });
      around(4, WALL + 8, WALL + 30, 4, function (x, z) { chianti(x, z, 0.9 + Math.random() * 0.4); });
      around(6, WALL + 6, WALL + 34, 3, function (x, z) { wineGlass(x, z, 0.9 + Math.random() * 0.4); });
      around(10, WALL + 4, WALL + 40, 3, function (x, z) { tomato(x, z, 1.8 + Math.random() * 1.6); });
      around(10, WALL + 4, WALL + 40, 2.5, function (x, z) { meatball(x, z, 1.4 + Math.random() * 1.2); });
      around(3, WALL + 8, WALL + 30, 5, function (x, z) { parmesan(x, z, 1 + Math.random() * 0.5); });
    } },
    olive: { cloth: 'green', props: function () {
      infield(0x6b8a24);
      at(105, 32, 13, function (x, z) { var p = new T.Mesh(new T.CircleGeometry(14, 16), mat(0xd7261c)); p.rotation.x = -Math.PI / 2; p.position.set(x, -0.2, z); world.add(p); });   // the pimento
      at(0, 0, 8, function (x, z) { oliveBowl(x, z, 2.2); });
      [[-80, 30], [-60, -40], [40, 40], [60, -30], [-100, -10], [90, 0]].forEach(function (p) { at(p[0], p[1], 6, function (x, z) { oliveTree(x, z, 1.3 + Math.random() * 0.4); }); });
      [[-30, 50], [30, -50], [-110, 30], [70, 60]].forEach(function (p) { at(p[0], p[1], 4, function (x, z) { giantOlive(x, z, 2 + Math.random(), Math.random() < .4); }); });
      bends().forEach(function (b) { onBend(b, function (x, z) { oliveTree(x, z, 1.2); }); });
      around(10, WALL + 8, WALL + 40, 6, function (x, z) { oliveTree(x, z, 1 + Math.random() * 0.5); });
      around(10, WALL + 4, WALL + 36, 3, function (x, z) { giantOlive(x, z, 1.4 + Math.random() * 1.2, Math.random() < .3); });
      around(4, WALL + 6, WALL + 30, 5, function (x, z) { oliveBowl(x, z, 1 + Math.random() * 0.4); });
      around(5, WALL + 5, WALL + 30, 3, function (x, z) { oliveOil(x, z, 1 + Math.random() * 0.4); });
    } },
    vino: { cloth: 'wine', props: function () {
      infield(0x1f4a2a);
      // the bottle's label
      at(0, -20, 10, function (x, z) { var l = new T.Mesh(new T.PlaneGeometry(70, 60), new T.MeshLambertMaterial({ map: tex(64, 56, function (c, w, h) { c.fillStyle = '#f4ead2'; c.fillRect(0, 0, w, h); c.strokeStyle = '#7a1030'; c.lineWidth = 3; c.strokeRect(3, 3, w - 6, h - 6); c.fillStyle = '#7a1030'; c.font = 'bold 11px Georgia, serif'; c.textAlign = 'center'; c.fillText('ROCCO', w / 2, 24); c.font = 'bold 9px Georgia, serif'; c.fillText('ROSSO 69', w / 2, 38); }) })); l.rotation.x = -Math.PI / 2; l.position.set(x, -0.2, z); world.add(l); });
      [[-20, 40, 0], [20, 40, 0], [0, 70, 0]].forEach(function (p) { at(p[0], p[1], 5, function (x, z) { barrel(x, z, 1.1, true); }); });
      at(0, -70, 6, function (x, z) { grapes(x, z, 2.2); });
      [[-30, -60], [30, -60]].forEach(function (p) { at(p[0], p[1], 4, function (x, z) { wineGlass(x, z, 1.3); }); });
      bends().forEach(function (b) { onBend(b, function (x, z) { chianti(x, z, 1.1); }); });
      around(14, WALL + 10, WALL + 40, 8, function (x, z) { var r = vineRow(x, z, 18 + Math.random() * 10, Math.random() * 6); });
      around(8, WALL + 6, WALL + 36, 4, function (x, z) { barrel(x, z, 0.9 + Math.random() * 0.3, Math.random() < .5); });
      around(8, WALL + 5, WALL + 36, 4, function (x, z) { grapes(x, z, 1.1 + Math.random() * 0.6); });
      around(6, WALL + 5, WALL + 30, 3, function (x, z) { wineGlass(x, z, 1 + Math.random() * 0.3); });
    } },
    pasta: { cloth: 'red', props: function () {
      infield(0xf0cf72);
      [[-95, 0], [95, 0]].forEach(function (p) { at(p[0], p[1], 14, function (x, z) { spaghettiPlate(x, z); }); });
      [[-60, 50], [60, -50], [-70, -55], [70, 55]].forEach(function (p) { at(p[0], p[1], 4, function (x, z) { meatball(x, z, 2.6); }); });
      [[-120, 50], [120, -50]].forEach(function (p) { at(p[0], p[1], 5, function (x, z) { parmesan(x, z, 1.4); }); });
      bends().forEach(function (b) { onBend(b, function (x, z) { if (Math.random() < .5) penne(x, z, 2); else farfalle(x, z, 2.2); }); });
      around(12, WALL + 5, WALL + 40, 4, function (x, z) { farfalle(x, z, 1.6 + Math.random()); });
      around(12, WALL + 5, WALL + 40, 4, function (x, z) { penne(x, z, 1.5 + Math.random()); });
      around(8, WALL + 4, WALL + 36, 3, function (x, z) { meatball(x, z, 1.5 + Math.random()); });
      around(8, WALL + 4, WALL + 36, 3, function (x, z) { tomato(x, z, 1.8 + Math.random()); });
      around(3, WALL + 8, WALL + 30, 4, function (x, z) { pepperMill(x, z, 1); });
    } },
    boot: { cloth: 'blue', props: function () {
      infield(0x7aa64a);
      // Sicily, off the toe
      var sic = new T.Shape(); [[70, -272], [-15, -290], [32, -322]].forEach(function (p, i) { if (!i) sic.moveTo(-p[0], -p[1]); else sic.lineTo(-p[0], -p[1]); }); sic.closePath();
      var sm = new T.Mesh(new T.ShapeGeometry(sic), new T.MeshLambertMaterial({ color: 0x9ab04a })); sm.rotation.x = -Math.PI / 2; sm.position.y = -0.24; world.add(sm);
      [[30, -295], [42, -303], [20, -305]].forEach(function (p) { lemon(-p[0], p[1], 2); });
      at(-60, 75, 6, function (x, z) { pisa(x, z, 1.1); });            // Pisa, Tuscany
      at(5, 0, 14, function (x, z) { colosseum(x, z, 1); });           // Rome
      at(50, -95, 9, function (x, z) { pizza(x, z, 1.2, 'cheese'); }); // Naples
      at(0, 150, 6, function (x, z) { moka(x, z, 1.4); });             // the north
      at(135, 150, 8, function (x, z) { gondola(x, z, 1.4); });        // Venice, out on the sea
      at(185, 110, 8, function (x, z) { gondola(x, z, 1.2); });
      bends().forEach(function (b) { onBend(b, function (x, z) { flag(x, z, 1.2); }); });
      around(8, WALL + 6, WALL + 30, 3, function (x, z) { flag(x, z, 1); });
      around(6, WALL + 6, WALL + 30, 4, function (x, z) { moka(x, z, 0.9 + Math.random() * 0.4); });
      around(6, WALL + 6, WALL + 30, 4, function (x, z) { lemon(x, z, 1.4 + Math.random()); });
      around(5, WALL + 6, WALL + 30, 4, function (x, z) { wineGlass(x, z, 1); });
      around(3, WALL + 10, WALL + 30, 9, function (x, z) { pizza(x, z, 0.7, Math.random() < .5 ? 'cheese' : 'pepperoni'); });
    } }
  };
  function onBend(b, make) { var p = TR.P[b.i], off = -b.sd * (WALL + 10), x = p.x + p.nx * off, z = p.z + p.nz * off; if (clear(x, z, 4)) make(x, z); }
  function around(n, minOff, maxOff, r, make) {
    var made = 0, guard = 0;
    while (made < n && guard++ < n * 40) {
      var i = Math.random() * TR.n | 0, p = TR.P[i], off = minOff + Math.random() * (maxOff - minOff), sd = Math.random() < 0.6 ? 1 : -1;
      var x = p.x + p.nx * off * sd, z = p.z + p.nz * off * sd;
      if (THEME_ID === 'trattoria' && Math.abs(x) < 30 && Math.abs(z) < 30) continue;        // keep the plate clear
      if (!clear(x, z, r)) continue;
      if (placed.some(function (q) { return (q[0] - x) * (q[0] - x) + (q[1] - z) * (q[1] - z) < (q[2] + r) * (q[2] + r); })) continue;
      placed.push([x, z, r]); make(x, z); made++;
    }
  }
  var placed = [], THEME_ID = 'trattoria';

  function buildCourse() {
    var theme = THEMES[TRACKS[TRACK_ID].theme || 'trattoria']; THEME_ID = TRACKS[TRACK_ID].theme || 'trattoria'; placed = [];
    var cl = CLOTHS[theme.cloth], clothT = clothTex(cl[0], cl[1], cl[2]);
    var ground = new T.Mesh(new T.PlaneGeometry(1600, 1600), new T.MeshLambertMaterial({ map: clothT }));
    clothT.repeat.set(260, 260); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.3; world.add(ground);   // well below the road so phones' coarse depth buffers don't flicker
    ribbon(-ROAD, ROAD, 0.0, TX.road, 7, 3);          // the bare wooden table is the road
    ribbon(ROAD, ROAD + CURB, 0.04, TX.curb, 4.5);
    ribbon(-ROAD - CURB, -ROAD, 0.04, TX.curb, 4.5);
    railRibbon(WALL, 1.5); railRibbon(-WALL, 1.5);
    // start line
    var sp = TR.P[START_I];
    var line = new T.Mesh(new T.PlaneGeometry(ROAD * 2, 1.6), new T.MeshLambertMaterial({ map: TX.check }));
    line.rotation.x = -Math.PI / 2; line.rotation.z = Math.atan2(sp.tx, sp.tz);
    line.position.set(sp.x, 0.05, sp.z); world.add(line);
    // start gate: two pepper-mill posts and a striped awning
    var gate = new T.Group();
    [-1, 1].forEach(function (sd) { var post = lathe([[0, 0], [0.9, 0], [0.7, 1.5], [0.7, 6.8], [0.95, 7.4], [0.3, 8.2], [0, 8.2]], M.wood, 8); post.position.set(sd * (ROAD + 2.4), 0, 0); gate.add(post); });
    var awning = new T.Mesh(new T.BoxGeometry(ROAD * 2 + 5.6, 1.7, 0.5), new T.MeshBasicMaterial({ map: tex(128, 16, function (g, w, h) {
      for (var x = 0; x < w; x += 16) { g.fillStyle = (x / 16) % 2 ? '#fbf1e4' : '#b3141f'; g.fillRect(x, 0, 16, h); }
      g.fillStyle = 'rgba(42,16,12,.85)'; g.fillRect(14, 2, 100, 12);
      g.fillStyle = '#f5c542'; g.font = 'bold 10px Georgia, serif'; g.textAlign = 'center'; g.fillText('ROCCO KART 69', w / 2, 11.5);
    }) }));
    awning.position.y = 7.2; gate.add(awning);
    var scallop = new T.Mesh(new T.CylinderGeometry(0.5, 0.5, ROAD * 2 + 5.6, 4, 1, false, 0, Math.PI), new T.MeshLambertMaterial({ color: 0xb3141f })); scallop.rotation.z = Math.PI / 2; scallop.position.y = 6.3; gate.add(scallop);
    gate.position.set(sp.x, 0, sp.z); gate.rotation.y = Math.atan2(sp.tx, sp.tz); world.add(gate);
    PADS.forEach(function (pd) {
      var p = TR.P[pd.i], m = new T.Mesh(new T.PlaneGeometry(3.2, 3.2), new T.MeshBasicMaterial({ map: TX.pad }));
      m.rotation.x = -Math.PI / 2; m.rotation.z = Math.atan2(p.tx, p.tz) + Math.PI;
      m.position.set(p.x + p.nx * pd.lat, 0.06, p.z + p.nz * pd.lat); world.add(m);
    });
    // festoon lights over the start
    [-26, 8, 42, 76].forEach(function (d) { stringLights((START_I + d + TR.n) % TR.n, 9.5); });
    // the bread basket by the start, then this track's own scenery, then basil pots to fill the gaps
    var spp = TR.P[(START_I + 18) % TR.n], bx = spp.x - spp.nx * (WALL + 9), bz = spp.z - spp.nz * (WALL + 9);
    if (clear(bx, bz, 7)) { breadBasket(bx, bz, Math.atan2(spp.tx, spp.tz)); placed.push([bx, bz, 7]); }
    theme.props();
    var basilMat = new T.SpriteMaterial({ map: TX.basil, transparent: true, alphaTest: 0.4, fog: true });
    around(50, WALL + 3, WALL + 45, 1.5, function (x, z) { var s = new T.Sprite(basilMat), sc = 3.6 + Math.random() * 2.2; s.scale.set(sc * 0.66, sc, 1); s.position.set(x, sc / 2 - 0.4, z); world.add(s); });
    // dusk sky over Tuscan hills and cypress trees, around wherever the track is
    var b = trackBounds(), R0 = b.r + 150;
    var skyG = new T.SphereGeometry(700, 16, 10), cols = [], pa = skyG.attributes.position;
    for (var v = 0; v < pa.count; v++) { var yy = Math.max(0, pa.getY(v) / 700); var c = new T.Color(FOG).lerp(new T.Color(0xe0705a), Math.min(1, yy * 3)).lerp(new T.Color(0x3b2a6b), Math.pow(yy, 0.7)); cols.push(c.r, c.g, c.b); }
    skyG.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
    var sky = new T.Mesh(skyG, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false })); sky.position.set(b.cx, 0, b.cz); world.add(sky);
    var hillM = new T.MeshLambertMaterial({ color: 0x9a8a48, flatShading: true }), cyM = new T.MeshLambertMaterial({ color: 0x24402a, flatShading: true });
    for (var hI = 0; hI < 24; hI++) {
      var ang = hI / 24 * Math.PI * 2 + Math.random() * 0.2, rr = R0 + 60 + Math.random() * 60, hh = 28 + Math.random() * 40;
      var hill = new T.Mesh(new T.SphereGeometry(70 + Math.random() * 40, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), hillM); hill.scale.y = hh / 80; hill.position.set(b.cx + Math.cos(ang) * rr, -4, b.cz + Math.sin(ang) * rr); world.add(hill);
    }
    for (var cI = 0; cI < 40; cI++) { var ca = Math.random() * Math.PI * 2, cr = R0 + Math.random() * 40, chh = 16 + Math.random() * 14, cy = new T.Mesh(new T.ConeGeometry(2.6, chh, 5), cyM); cy.position.set(b.cx + Math.cos(ca) * cr, chh / 2, b.cz + Math.sin(ca) * cr); world.add(cy); }
    var cloudM = new T.SpriteMaterial({ map: TX.cloud, transparent: true, fog: false, opacity: 0.85 });
    for (var k2 = 0; k2 < 12; k2++) { var a2 = Math.random() * Math.PI * 2, clo = new T.Sprite(cloudM); clo.scale.set(90, 40, 1); clo.position.set(b.cx + Math.cos(a2) * 560, 110 + Math.random() * 90, b.cz + Math.sin(a2) * 560); world.add(clo); }
  }
  function trackBounds() {
    var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    TR.P.forEach(function (p) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); });
    var cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    return { cx: cx, cz: cz, r: Math.hypot(x1 - x0, z1 - z0) / 2 };
  }
  var PADS = [], world = new T.Group(); scene.add(world);

  /* ---------- karts ---------- */
  var TEMPLATES = {}, TEMPLATE = null;
  function loadKart(cb) {
    var left = DRIVERS.length;
    DRIVERS.forEach(function (d) {
      var data = window.KART_MODELS && window.KART_MODELS[d.id];
      var done = function (g) { if (!alive) return; TEMPLATES[d.id] = g; if (--left === 0) { TEMPLATE = true; cb(); } };
      var fail = function (e) { if (window.console) console.error(e); $('#startBtn').innerHTML = '<span class="loading">A kart didn\'t load. Close and try again.</span>'; };
      if (!data && HOST.model) { new T.GLTFLoader().load(HOST.model(d.id), done, null, fail); return; }
      var bin = atob(data), buf = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      new T.GLTFLoader().parse(buf.buffer, '', done, fail);
    });
  }
  function makeKartMesh(d) {
    var tpl = TEMPLATES[d.id], color = d.livery != null ? d.livery : null;
    var root = T.SkeletonUtils.clone(tpl.scene);
    var clip = tpl.animations[d.pose || 0] || tpl.animations[0];
    if (clip) { var mx = new T.AnimationMixer(root); mx.clipAction(clip).play(); mx.update(0); }
    var wheels = {};
    root.traverse(function (o) {
      if (/^wheel_(fl|fr|bl|br)$/.test(o.name)) wheels[o.name.slice(6)] = { o: o, q: o.quaternion.clone() };
      if (o.isMesh) {
        o.frustumCulled = false;
        var mats = [].concat(o.material).map(function (m) {
          if (color != null && m.name === 'livery') { m = m.clone(); m.color = new T.Color(color); }
          return m;
        });
        o.material = mats.length > 1 ? mats : mats[0];
      }
    });
    root.updateMatrixWorld(true);
    // size and seat the kart by its frame and wheels: a skinned driver's box is the unposed body, not the seated one
    var box = new T.Box3();
    root.traverse(function (o) { if (o.isMesh && !o.isSkinnedMesh) box.expandByObject(o); });
    if (box.isEmpty()) box.setFromObject(root);
    var size = box.getSize(new T.Vector3());
    var sc = KART_LEN / size.z;
    root.scale.setScalar(sc);
    root.position.set(-(box.min.x + size.x / 2) * sc, -box.min.y * sc, -(box.min.z + size.z / 2) * sc);
    var body = new T.Group(); body.add(root);          // body leans and hops
    var g = new T.Group(); g.add(body);                 // g follows the track
    var sh = new T.Mesh(new T.PlaneGeometry(2.2, 3), new T.MeshBasicMaterial({ map: TX.shadow, transparent: true, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.09; g.add(sh);
    scene.add(g);
    return { g: g, body: body, wheels: wheels };
  }

  /* ---------- sparks ---------- */
  var sparks = [], sparkMats = SPARK.map(function (c) { return new T.SpriteMaterial({ map: TX.spark, color: c, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }); });
  var boostMat = new T.SpriteMaterial({ map: TX.spark, color: 0x9ff7ff, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
  function spark(mat, x, y, z, vx, vy, vz, life, size) {
    var s = sparks.find(function (p) { return !p.alive; });
    if (!s) { s = { sp: new T.Sprite(mat) }; scene.add(s.sp); sparks.push(s); }
    s.sp.material = mat; s.alive = true; s.sp.visible = true; s.sp.position.set(x, y, z); s.v = [vx, vy, vz]; s.life = s.max = life; s.size = size;
  }
  function updateSparks(dt) {
    sparks.forEach(function (s) {
      if (!s.alive) return; s.life -= dt; if (s.life <= 0) { s.alive = false; s.sp.visible = false; return; }
      s.sp.position.x += s.v[0] * dt; s.sp.position.y += s.v[1] * dt; s.sp.position.z += s.v[2] * dt; s.v[1] -= 9 * dt;
      var k = s.life / s.max; s.sp.scale.setScalar(s.size * (0.4 + k));
    });
  }

  /* ---------- items ----------
     Drive through a silver cloche to get a dish:
       olive      a burst of speed
       oil        drop a slick behind you; whoever drives over it spins out
       cheese     a cheese pizza thrown straight ahead; it bounces off the breadsticks
       pepperoni  a pepperoni pizza that chases the kart ahead of you
     Tap the screen (a quick tap, no drag) or the item box to use it. */
  var ITEMS = {
    olive:     { name: 'Olive', icon: null },
    oil:       { name: 'Olive oil', icon: null },
    cheese:    { name: 'Cheese pizza', icon: null },
    pepperoni: { name: 'Pepperoni pizza', icon: null }
  };
  // what you're likely to get depends on your place: leaders get defense, the back of the pack gets help
  var ODDS = [
    { oil: 45, cheese: 40, olive: 15, pepperoni: 0 },
    { oil: 25, cheese: 30, olive: 30, pepperoni: 15 },
    { oil: 10, cheese: 20, olive: 38, pepperoni: 32 },
    { oil: 5, cheese: 15, olive: 42, pepperoni: 38 }
  ];
  var SPIN_T = 1.1;
  function drawIcon(type, size) {
    var c = document.createElement('canvas'); c.width = c.height = size; var g = c.getContext('2d'), s = size / 64;
    g.scale(s, s); g.lineJoin = 'round';
    if (type === 'olive') {
      g.fillStyle = '#4a7a1e'; g.strokeStyle = '#1e2e0a'; g.lineWidth = 3;
      g.beginPath(); g.ellipse(32, 34, 17, 22, -0.35, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#7fae3a'; g.beginPath(); g.ellipse(26, 26, 6, 9, -0.35, 0, 7); g.fill();
      g.fillStyle = '#d8261c'; g.strokeStyle = '#5a0a06'; g.beginPath(); g.ellipse(38, 18, 6, 4.5, -0.35, 0, 7); g.fill(); g.stroke();
    } else if (type === 'oil') {
      g.fillStyle = '#d9b13a'; g.strokeStyle = '#4a3400'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(24, 58); g.lineTo(40, 58); g.lineTo(41, 26); g.lineTo(35, 18); g.lineTo(35, 8); g.lineTo(29, 8); g.lineTo(29, 18); g.lineTo(23, 26); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#7a4527'; g.fillRect(28, 3, 8, 7); g.strokeRect(28, 3, 8, 7);
      g.fillStyle = '#4a7a1e'; g.beginPath(); g.ellipse(32, 42, 5, 7, 0.4, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(26, 28, 3, 22);
    } else {
      g.fillStyle = '#d89a4a'; g.strokeStyle = '#4a2a10'; g.lineWidth = 3;
      g.beginPath(); g.arc(32, 32, 26, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#f6d36a'; g.beginPath(); g.arc(32, 32, 20, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,240,180,.8)'; [[24, 26], [38, 40], [40, 24], [26, 40]].forEach(function (p) { g.beginPath(); g.arc(p[0], p[1], 3, 0, 7); g.fill(); });
      if (type === 'pepperoni') { g.fillStyle = '#c0281c'; g.strokeStyle = '#5a0a06'; g.lineWidth = 1.5; [[32, 22], [22, 34], [42, 34], [32, 44], [32, 33]].forEach(function (p) { g.beginPath(); g.arc(p[0], p[1], 4.6, 0, 7); g.fill(); g.stroke(); }); }
      else { g.fillStyle = '#e9a83a'; [[30, 30], [36, 36], [28, 38]].forEach(function (p) { g.beginPath(); g.arc(p[0], p[1], 2.4, 0, 7); g.fill(); }); }
      g.strokeStyle = 'rgba(120,70,20,.6)'; g.lineWidth = 1.5; for (var a = 0; a < 6; a++) { g.beginPath(); g.moveTo(32, 32); g.lineTo(32 + Math.cos(a * 1.047) * 20, 32 + Math.sin(a * 1.047) * 20); g.stroke(); }
    }
    return c;
  }
  Object.keys(ITEMS).forEach(function (k) { ITEMS[k].icon = drawIcon(k, 96).toDataURL(); });

  var boxes = [], shots = [], slicks = [];
  var BOX_ROWS = [];
  var cloM = {
    dome: new T.MeshLambertMaterial({ color: 0xd8dde4, emissive: 0x30343a, flatShading: true }),
    plate: new T.MeshLambertMaterial({ color: 0xb8bcc4, flatShading: true })
  };
  var sparkleMat = new T.SpriteMaterial({ map: TX.spark, color: 0xfff1b0, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
  function buildBoxes() {
    BOX_ROWS.forEach(function (i) {
      [-4.5, -1.5, 1.5, 4.5].forEach(function (lat) {
        var p = TR.P[i], g = new T.Group();
        var dome = lathe([[0, 0], [1.05, 0], [1.0, 0.45], [0.75, 0.9], [0.35, 1.12], [0, 1.15]], cloM.dome, 10); g.add(dome);
        var knob = new T.Mesh(new T.SphereGeometry(0.16, 6, 4), cloM.dome); knob.position.y = 1.25; g.add(knob);
        var plate = new T.Mesh(new T.CylinderGeometry(1.25, 1.1, 0.12, 12), cloM.plate); g.add(plate);
        var sp = new T.Sprite(sparkleMat); sp.scale.setScalar(0.9); sp.position.set(0.5, 1.2, 0.4); g.add(sp);
        g.position.set(p.x + p.nx * lat, 0.9, p.z + p.nz * lat); world.add(g);
        boxes.push({ g: g, i: i, lat: lat, x: g.position.x, z: g.position.z, off: 0, ph: Math.random() * 6 });
      });
    });
  }
  function pizzaMesh(type) {
    var top = new T.MeshLambertMaterial({ map: new T.CanvasTexture(drawIcon(type, 64)) }); top.map.encoding = T.sRGBEncoding;
    var crust = new T.MeshLambertMaterial({ color: 0xc98a3a, flatShading: true });
    var m = new T.Mesh(new T.CylinderGeometry(0.85, 0.85, 0.16, 14), [crust, top, crust]);
    var g = new T.Group(); g.add(m); scene.add(g); return g;
  }
  function slickMesh() {
    var shape = new T.Shape(), n = 11;
    for (var i = 0; i <= n; i++) { var a = i / n * Math.PI * 2, r = 1.3 + Math.random() * 0.55; if (!i) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    var m = new T.Mesh(new T.ShapeGeometry(shape), new T.MeshLambertMaterial({ color: 0xd9b13a, emissive: 0x5a4000, transparent: true, opacity: 0.85, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.07;
    var shine = new T.Mesh(new T.CircleGeometry(0.45, 8), new T.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, opacity: 0.6, depthWrite: false })); shine.position.set(-0.4, 0.3, 0.01); m.add(shine);
    var bottle = new T.Group(); bottle.add(lathe([[0, 0], [0.32, 0], [0.34, 1], [0.12, 1.3], [0.09, 1.6], [0, 1.6]], M.oil, 7)); bottle.rotation.z = Math.PI / 2 - 0.15; bottle.position.set(0.9, 0.3, 0.3);
    var g = new T.Group(); g.add(m); g.add(bottle); scene.add(g); return g;
  }
  function resetItems() {
    shots.forEach(function (s) { scene.remove(s.g); }); slicks.forEach(function (s) { scene.remove(s.g); });
    shots = []; slicks = []; boxes.forEach(function (b) { b.off = 0; b.g.visible = true; });
  }
  function rollItem(k) {
    var place = standings().indexOf(k), odds = ODDS[Math.min(3, Math.max(0, place))], tot = 0, r;
    Object.keys(odds).forEach(function (t) { tot += odds[t]; }); r = Math.random() * tot;
    var pick = 'olive'; Object.keys(odds).some(function (t) { r -= odds[t]; if (r <= 0) { pick = t; return true; } return false; });
    return pick;
  }
  function pickUp(k) {
    if (k.item || k.roll > 0) return;
    k.roll = k.me ? 1.0 : 0.6; k.rollItem = rollItem(k);
    k.useAt = 1.2 + Math.random() * 3.5;                      // rivals hold an item a moment before using it
  }
  function spinOut(k) {
    if (k.spin > 0 || k.done) return;
    k.spin = SPIN_T; k.drift = 0; k.charge = 0; k.boost = 0; k.v *= 0.55;
    if (k.me) flash('SPUN OUT!', 'warn small', 0.9);
  }
  function aheadOf(k) { var st = standings(), i = st.indexOf(k); return i > 0 ? st[i - 1] : null; }
  function useItem(k) {
    if (!k.item || R.phase !== 'race' || k.spin > 0) return;
    var t = k.item; k.item = null;
    var fx = Math.sin(k.h), fz = Math.cos(k.h);
    if (t === 'olive') { k.boost = Math.max(k.boost, 1.3); boostBurst(k); }
    else if (t === 'oil') {
      var g = slickMesh(); g.position.set(k.x - fx * 2.4, 0, k.z - fz * 2.4); g.rotation.y = Math.random() * 6;
      slicks.push({ g: g, x: g.position.x, z: g.position.z, owner: k, grace: 0.8, life: 45 });
    } else {
      var target = t === 'pepperoni' ? aheadOf(k) : null;
      var pg = pizzaMesh(t), sx = k.x + fx * 1.8, sz = k.z + fz * 1.8;
      pg.position.set(sx, 0.55, sz);
      shots.push({ g: pg, type: t, x: sx, z: sz, h: k.h, v: CLASSES[CC].top * 1.55, i: k.i, lat: k.lat, owner: k, grace: 0.35, life: t === 'cheese' ? 7 : 10, bounces: 0, target: target });
    }
    if (k.me) updateSlot(true);
  }
  function stepItems(dt) {
    var cfg = CLASSES[CC];
    // cloches spin, and come back a few seconds after someone takes one
    boxes.forEach(function (b) {
      if (b.off > 0) { b.off -= dt; if (b.off <= 0) b.g.visible = true; }
      b.g.rotation.y += dt * 1.6; b.g.position.y = 0.75 + Math.sin(R.clock * 3 + b.ph) * 0.15;
      if (b.off > 0 || R.phase === 'count') return;
      karts.forEach(function (k) {
        if (k.done || b.off > 0) return;
        if ((k.x - b.x) * (k.x - b.x) + (k.z - b.z) * (k.z - b.z) < 2.2 * 2.2) { b.off = 3; b.g.visible = false; pickUp(k); if (k.me) burst(b.x, b.z, sparkleMat, 8); }
      });
    });
    karts.forEach(function (k) {
      if (k.roll > 0) { k.roll -= dt; if (k.roll <= 0) { k.item = k.rollItem; k.rollItem = null; if (k.me) updateSlot(true); } }
      if (!k.me && k.item && R.phase === 'race') { k.useAt -= dt; if (k.useAt <= 0) useItem(k); }
      if (k.me && TEST.auto && k.item && R.phase === 'race') { k.useAt = (k.useAt || 1) - dt; if (k.useAt <= 0) useItem(k); }
    });
    // pizzas
    shots = shots.filter(function (s) {
      s.life -= dt; s.grace -= dt;
      if (s.life <= 0) { scene.remove(s.g); return false; }
      if (s.type === 'pepperoni' && s.target && !s.target.done) {
        var T2 = s.target, gap = wrapD(T2.dist % TR.len - TR.P[s.i].s);
        var aim;
        if (Math.abs(gap) < 14) aim = Math.atan2(T2.x - s.x, T2.z - s.z);                         // close: go straight for them
        else { var q = TR.P[(s.i + 8) % TR.n], lt = s.lat + (T2.lat - s.lat) * 0.3; aim = Math.atan2(q.x + q.nx * lt - s.x, q.z + q.nz * lt - s.z); }   // follow the road
        var d = aim - s.h; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        s.h += Math.max(-1, Math.min(1, d)) * Math.min(1, dt * 6);
      }
      s.x += Math.sin(s.h) * s.v * dt; s.z += Math.cos(s.h) * s.v * dt;
      s.i = nearest(s.x, s.z, s.i); s.lat = lateral(s.i, s.x, s.z);
      var lim = WALL - 0.7;
      if (Math.abs(s.lat) > lim) {
        var p = TR.P[s.i], sg = Math.sign(s.lat);
        s.x -= p.nx * (Math.abs(s.lat) - lim) * sg; s.z -= p.nz * (Math.abs(s.lat) - lim) * sg;
        // bounce: mirror the heading across the road's direction
        var vx = Math.sin(s.h), vz = Math.cos(s.h), dn = vx * p.nx + vz * p.nz; vx -= 2 * dn * p.nx; vz -= 2 * dn * p.nz; s.h = Math.atan2(vx, vz);
        s.bounces++;
        if (s.type === 'cheese' && s.bounces > 5) { scene.remove(s.g); return false; }
      }
      s.g.position.set(s.x, 0.55, s.z); s.g.rotation.y += dt * 14;
      // hit a kart
      var hit = karts.find(function (k) { return !k.done && !(k === s.owner && s.grace > 0) && (k.x - s.x) * (k.x - s.x) + (k.z - s.z) * (k.z - s.z) < 1.5 * 1.5; });
      if (hit) { spinOut(hit); burst(s.x, s.z, s.type === 'pepperoni' ? sparkMats[1] : boostMat, 10); scene.remove(s.g); return false; }
      return true;
    });
    // oil slicks
    slicks = slicks.filter(function (o) {
      o.life -= dt; o.grace -= dt;
      if (o.life <= 0) { scene.remove(o.g); return false; }
      var hit = karts.find(function (k) { return !k.done && !(k === o.owner && o.grace > 0) && (k.x - o.x) * (k.x - o.x) + (k.z - o.z) * (k.z - o.z) < 1.8 * 1.8; });
      if (hit) { spinOut(hit); scene.remove(o.g); return false; }
      // a pizza that slides into a slick is lost in it
      var sh = shots.find(function (s) { return (s.x - o.x) * (s.x - o.x) + (s.z - o.z) * (s.z - o.z) < 1.8 * 1.8; });
      if (sh) { scene.remove(sh.g); shots.splice(shots.indexOf(sh), 1); scene.remove(o.g); return false; }
      return true;
    });
  }
  function burst(x, z, mat, n) { for (var i = 0; i < n; i++) spark(mat, x, 0.9, z, (Math.random() - .5) * 6, 2 + Math.random() * 3, (Math.random() - .5) * 6, 0.4, 0.8); }

  /* item box in the HUD */
  var slotEl = null, slotKey = '';
  function updateSlot(force) {
    if (!slotEl) slotEl = $('#slot');
    var k = me, key = k.roll > 0 ? 'roll' : (k.item || '');
    if (!force && key === slotKey && key !== 'roll') return;
    slotKey = key;
    if (key === 'roll') { var ks = Object.keys(ITEMS), pick = ks[Math.floor(R.clock * 14) % ks.length]; slotEl.innerHTML = '<img alt="" src="' + ITEMS[pick].icon + '">'; slotEl.className = 'slot rolling'; }
    else if (key) { slotEl.innerHTML = '<img alt="' + ITEMS[key].name + '" src="' + ITEMS[key].icon + '"><span>TAP</span>'; slotEl.className = 'slot ready'; slotEl.setAttribute('aria-label', 'Use ' + ITEMS[key].name); }
    else { slotEl.innerHTML = ''; slotEl.className = 'slot'; slotEl.setAttribute('aria-label', 'No item'); }
  }

  /* ---------- race state ---------- */
  var karts = [], me = null, R = null;
  function newRace() {
    var cfg = CLASSES[CC];
    karts.forEach(function (k) { scene.remove(k.m.g); });
    karts = [];
    // grid: two rows behind the line, you start at the back
    var grid = [[-5, 3], [-5, -3], [-11, 3], [-11, -3]];
    var who = DRIVERS.filter(function (d) { return d.id !== PICK; }).concat([driver(PICK)]);
    who.forEach(function (w, n) {
      var gi = (START_I + grid[n][0] + TR.n) % TR.n, p = TR.P[gi];
      var k = {
        id: w.id, name: w.name, color: w.color, me: w.id === PICK, m: makeKartMesh(w),
        x: p.x + p.nx * grid[n][1], z: p.z + p.nz * grid[n][1], h: Math.atan2(p.tx, p.tz),
        v: 0, steer: 0, i: gi, dist: p.s - TR.P[START_I].s, lat: grid[n][1],
        drift: 0, charge: 0, boost: 0, hop: 0, spin: 0, lean: 0, done: false, time: 0,
        steerIn: 0, item: null, roll: 0, spin: 0, wheelSpin: 0, skill: cfg.ai * (0.985 + n * 0.012), lane: grid[n][1], laneT: grid[n][1], laneClock: 0, wob: Math.random() * 10
      };
      if (k.dist > TR.len / 2) k.dist -= TR.len;
      karts.push(k);
    });
    me = karts[karts.length - 1];
    R = { phase: 'count', t: -3.6, clock: 0, finishOrder: [], over: false, lastLap: 1, msg: null, msgT: 0, rocket: false };
    sparks.forEach(function (s) { s.alive = false; s.sp.visible = false; });
    camSnap = true; resetItems(); slotKey = '?'; updateSlot(true);
  }

  /* ---------- input ---------- */
  // two control styles: 'button' = drag to steer + hold the DRIFT button; 'swipe' = drag hard to drift, lift to boost
  var CTRL = 'button';
  try { if (localStorage.getItem('kart:ctrl') === 'swipe') CTRL = 'swipe'; } catch (er) {}
  var touch = { on: false, id: null, x0: 0, y0: 0, x: 0 }, btn = { on: false, id: null }, keys = {};
  var game = $('#game'), pad = $('#pad'), dbtn = $('#driftBtn');
  function span() { return Math.max(60, root.getBoundingClientRect().width * 0.2); }
  game.addEventListener('pointerdown', function (e) {
    if (touch.on) { if (me) useItem(me); return; }          // first finger steers; a second finger's tap uses your item
    touch.on = true; touch.id = e.pointerId; touch.x0 = touch.x = e.clientX; touch.y0 = e.clientY; touch.t0 = performance.now();
    try { game.setPointerCapture(e.pointerId); } catch (er) {}
    hideHint(); showPad();
  });
  game.addEventListener('pointermove', function (e) { if (touch.on && e.pointerId === touch.id) touch.x = e.clientX; });
  ['pointerup', 'pointercancel'].forEach(function (ev) { game.addEventListener(ev, function (e) {
    if (e.pointerId !== touch.id) return;
    if (ev === 'pointerup' && performance.now() - touch.t0 < 260 && Math.abs(e.clientX - touch.x0) < 14 && me) useItem(me);   // a quick tap uses your item
    touch.on = false; touch.id = null; pad.hidden = true;
  }); });
  var slotBtn = $('#slot');
  slotBtn.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); if (me) useItem(me); });
  dbtn.addEventListener('pointerdown', function (e) {
    e.preventDefault(); e.stopPropagation(); btn.on = true; btn.id = e.pointerId; dbtn.classList.add('down');
    try { dbtn.setPointerCapture(e.pointerId); } catch (er) {}
    if (me && R && R.phase === 'race' && !me.drift) me.hop = 0.18;
    hideHint();
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { dbtn.addEventListener(ev, function (e) { if (e.pointerId === btn.id) { btn.on = false; btn.id = null; dbtn.classList.remove('down'); } }); });
  function showPad() {
    var w = span() * 2;
    var rb = root.getBoundingClientRect(), z = zoom();
    pad.style.width = (w / z) + 'px'; pad.style.left = ((touch.x0 - rb.left) / z - w / z / 2) + 'px'; pad.style.top = ((touch.y0 - rb.top) / z - 9) + 'px';
    pad.classList.toggle('zones', CTRL === 'swipe'); pad.hidden = false;
  }
  function kbSteerHeld() { return !!(keys.ArrowLeft || keys.ArrowRight || keys.a || keys.d || keys.A || keys.D); }
  function driftKey() { return !!(keys[' '] || keys.Shift); }
  on(window, 'keydown', function (e) { if (!keys[e.key] && (e.key === 'ArrowUp' || e.key === 'x' || e.key === 'X' || e.key === 'Enter') && me && R && R.phase === 'race') useItem(me); keys[e.key] = true; if (/Arrow|^ $/.test(e.key)) { e.preventDefault(); hideHint(); } if (e.key === 'Escape' && R && R.phase === 'race') pause(true); });
  on(window, 'keyup', function (e) { keys[e.key] = false; });
  function readSteer(dt) {
    var kb = (keys.ArrowRight || keys.d || keys.D ? 1 : 0) - (keys.ArrowLeft || keys.a || keys.A ? 1 : 0);
    if (kb) { var hard = CTRL === 'button' || driftKey(); me.steerIn += (kb * (hard ? 1 : 0.72) - me.steerIn) * Math.min(1, dt * 9); return; }
    if (touch.on) { me.steerIn = Math.max(-1, Math.min(1, (touch.x - touch.x0) / span())); return; }
    me.steerIn += (0 - me.steerIn) * Math.min(1, dt * 12);
  }
  var hintShown = true;
  function hideHint() { if (hintShown && R && R.phase === 'race') { hintShown = false; $('#hint').hidden = true; } }

  /* ---------- physics ---------- */
  function wrapD(d) { var L = TR.len; while (d > L / 2) d -= L; while (d < -L / 2) d += L; return d; }
  function stepKart(k, dt, cfg, leaderDist) {
    var racing = (R.phase === 'race' || R.phase === 'finish') && !k.done, ghost = k.done;
    // steering input: you, or the rival's line
    if (k.me && !k.done && !TEST.auto) {
      k.steer = k.steerIn || 0;
    } else {
      k.laneClock -= dt;
      if (k.laneClock <= 0) { k.laneClock = 2 + Math.random() * 3; k.laneT = (Math.random() * 2 - 1) * (ROAD - 2); }
      k.lane += (k.laneT - k.lane) * Math.min(1, dt * 0.6);
      var ahead = TR.P[(k.i + 9) % TR.n], tx = ahead.x + ahead.nx * k.lane, tz = ahead.z + ahead.nz * k.lane;
      var want = Math.atan2(tx - k.x, tz - k.z), diff = want - k.h;
      while (diff > Math.PI) diff -= 2 * Math.PI; while (diff < -Math.PI) diff += 2 * Math.PI;
      k.steer = Math.max(-1, Math.min(1, -diff * 2.4));
    }
    if (k.spin > 0) { k.spin -= dt; k.steer = 0; }
    // speed
    var top = cfg.top, target = 0;
    if (racing || ghost) {
      target = top;
      if (!k.me) {
        var gap = k.dist - me.dist;                     // rubber band: rivals ease off ahead, push from behind
        var band = gap > 25 ? 0.93 : gap > 10 ? 0.97 : gap < -30 ? 1.1 : gap < -12 ? 1.05 : 1;
        target = top * k.skill * band * (1 + Math.sin(R.clock * 0.7 + k.wob) * 0.015);
      }
      if (ghost) target = top * 0.7;
      if (Math.abs(k.lat) > ROAD + 0.4) target *= 0.55;   // grass
      if (k.drift) target *= 0.97;
      if (k.boost > 0) target = Math.max(target, top * 1.32);
      if (k.spin > 0) target = Math.min(target, top * 0.12);
    }
    var acc = target > k.v ? (k.boost > 0 ? 4 : 1.05) : 1.8;
    k.v += (target - k.v) * Math.min(1, acc * dt);
    if (k.boost > 0) k.boost -= dt;
    // drifting (you only; rivals just lean on hard turns)
    var turn = cfg.turn * Math.min(1, k.v / 7) * (k.v > 0.5 ? 1 : 0), yaw;
    if (k.me && racing && !(k.spin > 0)) {
      // button: hold DRIFT and steer to slide that way, let go of DRIFT to boost
      // swipe: drag past the marks to slide, keep your finger down to keep sliding, lift to boost
      var held = CTRL === 'button' ? (btn.on || driftKey()) : (touch.on || kbSteerHeld());
      var startNow = CTRL === 'button' ? held && Math.abs(k.steer) > 0.25 : Math.abs(k.steer) >= 0.8;
      if (!k.drift && startNow && k.v > top * 0.45) { k.drift = Math.sign(k.steer); k.charge = 0; k.hop = 0.18; }
      if (k.drift) {
        var into = Math.sign(k.steer) === k.drift ? Math.abs(k.steer) : 0;
        if (!held) {
          var lv = k.charge >= DRIFT_LV[2] ? 3 : k.charge >= DRIFT_LV[1] ? 2 : k.charge >= DRIFT_LV[0] ? 1 : 0;
          if (lv) { k.boost = Math.max(k.boost, BOOST_FOR[lv - 1]); boostBurst(k); }
          k.drift = 0; k.charge = 0;
        } else {
          k.charge += dt * (0.7 + into * 0.5);
          yaw = turn * (k.drift * 0.5 + k.steer * 0.45);   // a drift holds a curve on its own; steer in to tighten, out to widen
        }
      }
    }
    if (yaw === undefined) yaw = turn * k.steer;
    k.h -= yaw * dt;
    k.x += Math.sin(k.h) * k.v * dt; k.z += Math.cos(k.h) * k.v * dt;
    // where on the track
    var ni = nearest(k.x, k.z, k.i), ds = wrapD(TR.P[ni].s - TR.P[k.i].s);
    k.i = ni; k.dist += ds; k.lat = lateral(ni, k.x, k.z);
    var lim = WALL - 0.9;
    if (Math.abs(k.lat) > lim) {                         // bump the wall
      var p = TR.P[ni], push = Math.abs(k.lat) - lim, sg = Math.sign(k.lat);
      k.x -= p.nx * push * sg; k.z -= p.nz * push * sg; k.lat = sg * lim;
      var along = Math.atan2(p.tx, p.tz), dh = k.h - along; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
      k.h = along + dh * 0.5; k.v *= Math.pow(0.6, dt * 4); k.wallT = (k.wallT || 0) + dt;
      if (k.me && k.drift) { k.drift = 0; k.charge = 0; }
    }
    // boost pads
    if (racing) PADS.forEach(function (pd) {
      var dd = Math.abs(wrapD(TR.P[pd.i].s - TR.P[k.i].s));
      if (dd < 1.7 && Math.abs(k.lat - pd.lat) < 1.8 && k.padT !== pd.i) { k.padT = pd.i; k.boost = Math.max(k.boost, 1.1); if (k.me) boostBurst(k); }
      else if (dd > 6 && k.padT === pd.i) k.padT = null;
    });
    // laps and the finish
    if (racing) {
      var lap = Math.floor(k.dist / TR.len) + 1;
      if (k.dist >= LAPS * TR.len) { k.done = true; k.time = R.clock; R.finishOrder.push(k); if (k.me) finish(); }
      else if (k.me && lap > R.lastLap) { R.lastLap = lap; flash(lap === LAPS ? 'FINAL LAP!' : 'LAP ' + lap, lap === LAPS ? 'warn small' : 'small', 1.6); }
    }
    // looks
    k.wheelSpin = (k.wheelSpin || 0) + k.v * dt / 0.32;
    k.hop = Math.max(0, k.hop - dt);
    var leanT = k.drift ? k.drift * 0.42 : (!k.me && Math.abs(k.steer) > 0.75 ? Math.sign(k.steer) * 0.25 : 0);
    k.lean += (leanT - k.lean) * Math.min(1, dt * 8);
  }
  function collide() {
    for (var a = 0; a < karts.length; a++) for (var b = a + 1; b < karts.length; b++) {
      var A = karts[a], B = karts[b], dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz), min = 1.75;
      if (d < min && d > 0.001) {
        var push = (min - d) / 2, nx = dx / d, nz = dz / d;
        A.x -= nx * push; A.z -= nz * push; B.x += nx * push; B.z += nz * push;
        var f = A.dist > B.dist ? [B, A] : [A, B]; f[0].v *= 0.985;          // whoever's behind loses a little
      }
    }
  }
  function boostBurst(k) {
    for (var i = 0; i < 10; i++) spark(boostMat, k.x - Math.sin(k.h) * 1.2, 0.6, k.z - Math.cos(k.h) * 1.2, (Math.random() - .5) * 3 - Math.sin(k.h) * 6, 1 + Math.random() * 2, (Math.random() - .5) * 3 - Math.cos(k.h) * 6, 0.35, 0.9);
  }

  /* ---------- drawing the karts ---------- */
  var qa = new T.Quaternion(), qb = new T.Quaternion(), Y = new T.Vector3(0, 1, 0);
  function placeKart(k, dt) {
    var m = k.m;
    m.g.position.set(k.x, 0, k.z); m.g.rotation.y = k.h;
    var hopY = k.hop > 0 ? Math.sin((0.18 - k.hop) / 0.18 * Math.PI) * 0.35 : 0;
    var bump = k.v > 1 ? Math.sin(R.clock * 30 + k.wob) * 0.015 : 0;
    m.body.position.y = hopY + bump;
    m.body.rotation.y = -k.lean + (k.spin > 0 ? (1 - k.spin / SPIN_T) * Math.PI * 4 : 0);   // tail out in a drift; two full turns in a spin-out
    m.body.rotation.z = -k.steer * 0.06 - k.lean * 0.12;
    ['fl', 'fr', 'bl', 'br'].forEach(function (n) {
      var w = m.wheels[n]; if (!w) return;
      qa.setFromAxisAngle(Y, n[0] === 'f' ? -k.steer * 0.42 : 0);
      qb.setFromAxisAngle(Y, k.wheelSpin);
      w.o.quaternion.copy(qa).multiply(w.q).multiply(qb);
    });
    // drift sparks from the back wheels
    if (k.drift && k.charge >= DRIFT_LV[0] && Math.random() < 0.9) {
      var lv = k.charge >= DRIFT_LV[2] ? 2 : k.charge >= DRIFT_LV[1] ? 1 : 0, bx = k.x - Math.sin(k.h) * 0.9, bz = k.z - Math.cos(k.h) * 0.9;
      [-1, 1].forEach(function (sd) {
        var sx = bx + Math.cos(k.h) * sd * 0.65, sz = bz - Math.sin(k.h) * sd * 0.65;
        spark(sparkMats[lv], sx, 0.25, sz, (Math.random() - .5) * 3, 1.5 + Math.random() * 2, (Math.random() - .5) * 3, 0.22, 0.35 + lv * 0.08);
      });
    }
    if (k.boost > 0 && Math.random() < 0.7) spark(boostMat, k.x - Math.sin(k.h) * 1.15, 0.55, k.z - Math.cos(k.h) * 1.15, -Math.sin(k.h) * 4, 0.5, -Math.cos(k.h) * 4, 0.2, 0.55);
  }

  /* ---------- camera ---------- */
  var camSnap = true, camPos = new T.Vector3(), camLook = new T.Vector3(), camH = 0;
  function updateCamera(dt) {
    var k = me, target = k.h - k.lean * 0.35;
    var d = target - camH; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    camH += d * (camSnap ? 1 : Math.min(1, dt * 5));
    var lift = (driver(PICK) && driver(PICK).cam) || 0, back = 5.6 + lift * 1.2 + Math.min(1.2, k.v / 25), up = 2.6 + lift;
    var px = k.x - Math.sin(camH) * back, pz = k.z - Math.cos(camH) * back;
    var lx = k.x + Math.sin(camH) * 5, lz = k.z + Math.cos(camH) * 5;
    if (camSnap) { camPos.set(px, up, pz); camLook.set(lx, 1.1, lz); camSnap = false; }
    else { camPos.lerp(new T.Vector3(px, up, pz), Math.min(1, dt * 10)); camLook.lerp(new T.Vector3(lx, 1.1, lz), Math.min(1, dt * 12)); }
    camera.position.copy(camPos); camera.lookAt(camLook);
    var fovT = (k.boost > 0 ? 6 : 0);
    camera.fov += ((camera.userData.base || camera.fov) + fovT - camera.fov) * Math.min(1, dt * 4);
    camera.updateProjectionMatrix();
  }

  /* ---------- HUD ---------- */
  var mapCtx = $('#map').getContext('2d'), mapBox = null;
  function fitMap() {
    var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    TR.P.forEach(function (p) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); });
    var pad = 16, sc = Math.min((184 - pad * 2) / (x1 - x0), (240 - pad * 2) / (z1 - z0));
    mapBox = { f: function (x, z) { return [92 - (x - (x0 + x1) / 2) * sc, 120 - (z - (z0 + z1) / 2) * sc]; } };
  }
  function loadTrack(id) {
    TRACK_ID = id; var D = TRACKS[id];
    TR = makeTrack(D.path());
    START_I = D.startAt ? nearestFull(D.startAt[0], D.startAt[1]) : D.start;
    PADS = []; BOX_ROWS = [];
    if (D.pads) {
      D.pads.forEach(function (c) { var i = nearestFull(c[0], c[1]); PADS.push({ i: i, lat: -2.5 }, { i: i, lat: 2.5 }); });
      BOX_ROWS = D.boxes.map(function (c) { return nearestFull(c[0], c[1]); });
    } else {
      // boost pads on the straightest stretch away from the start; cloche rows spread around the lap
      var best = -1, bestT = 1e9;
      for (var i = 0; i < TR.n; i += 3) {
        var gap = Math.abs(wrapD(TR.P[i].s - TR.P[START_I].s)); if (gap < 120) continue;
        var t = Math.abs(turnAt(i, 25)); if (t < bestT) { bestT = t; best = i; }
      }
      if (best >= 0) PADS.push({ i: best, lat: -2.5 }, { i: best, lat: 2.5 });
      [0.12, 0.4, 0.7].forEach(function (f) {
        var c = (START_I + Math.round(f * TR.n)) % TR.n, pick = c, pt = 1e9;
        for (var k = -30; k <= 30; k += 3) { var j = (c + k + TR.n) % TR.n, tt = Math.abs(turnAt(j, 8)); if (tt < pt) { pt = tt; pick = j; } }
        BOX_ROWS.push(pick);
      });
    }
    scene.remove(world); world = new T.Group(); scene.add(world);
    boxes = []; flames = [];
    buildCourse(); buildBoxes(); fitMap();
  }
  function drawMap() {
    var g = mapCtx; g.clearRect(0, 0, 184, 240);
    g.lineJoin = 'round'; g.beginPath();
    TR.P.forEach(function (p, i) { if (i % 4) return; var q = mapBox.f(p.x, p.z); if (!i) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]); });
    g.closePath(); g.strokeStyle = '#10131f'; g.lineWidth = 14; g.stroke(); g.strokeStyle = '#e8e4da'; g.lineWidth = 8; g.stroke();
    var sp = mapBox.f(TR.P[START_I].x, TR.P[START_I].z); g.fillStyle = '#10131f'; g.fillRect(sp[0] - 9, sp[1] - 2, 18, 4);
    karts.slice().sort(function (a, b) { return a.me - b.me; }).forEach(function (k) {
      var q = mapBox.f(k.x, k.z); g.beginPath(); g.arc(q[0], q[1], k.me ? 8 : 6, 0, 7);
      g.fillStyle = '#' + new T.Color(k.color).getHexString();
      g.fill(); g.lineWidth = 3; g.strokeStyle = k.me ? '#fff8e6' : '#10131f'; g.stroke();
    });
  }
  function ord(n) { return n === 1 ? 'ST' : n === 2 ? 'ND' : n === 3 ? 'RD' : 'TH'; }
  function standings() {
    return karts.slice().sort(function (a, b) {
      if (a.done && b.done) return R.finishOrder.indexOf(a) - R.finishOrder.indexOf(b);
      if (a.done) return -1; if (b.done) return 1; return b.dist - a.dist;
    });
  }
  function mmss(t) { t = Math.max(0, t); var m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); }
  var lastPos = 0;
  function hud() {
    var place = standings().indexOf(me) + 1;
    if (place !== lastPos) { lastPos = place; var pe = $('#pos'); pe.className = 'pos out p' + place; pe.innerHTML = place + '<sup>' + ord(place) + '</sup>'; }
    var lap = Math.max(1, Math.min(LAPS, Math.floor(me.dist / TR.len) + 1));
    $('#lap').innerHTML = 'LAP ' + lap + '<small>/' + LAPS + '</small>';
    $('#time').textContent = mmss(me.done ? me.time : R.clock);
    var sp = $('#speed'); sp.firstChild.nodeValue = Math.round(me.v * 3.6 * 2.2); sp.classList.toggle('boost', me.boost > 0);
    var lvl = me.drift ? (me.charge >= DRIFT_LV[2] ? 3 : me.charge >= DRIFT_LV[1] ? 2 : me.charge >= DRIFT_LV[0] ? 1 : 0) : -1;
    var lvlCls = lvl < 0 ? '' : ['lv0', 'lv1', 'lv2', 'lv3'][lvl];
    if (!pad.hidden) { $('#padKnob').style.left = (50 + me.steerIn * 50) + '%'; pad.className = 'pad ' + (CTRL === 'swipe' ? 'zones ' : '') + lvlCls; }
    if (dbtn.dataset.l !== lvlCls) { dbtn.dataset.l = lvlCls; dbtn.className = 'driftbtn' + (btn.on ? ' down' : '') + (lvlCls ? ' ' + lvlCls : ''); }
    updateSlot();
    drawMap();
  }
  function flash(text, cls, secs) {
    var el = $('#mid'); el.hidden = false; el.className = 'mid out pop ' + (cls || ''); el.textContent = text;
    void el.offsetWidth; R.msgT = secs;
  }

  /* ---------- race flow ---------- */
  function finish() {
    flash('GOAL!', 'go', 9);
    R.phase = 'finish'; R.finishT = 2.6;
  }
  function showResults() {
    // anyone still racing gets a projected time from their pace
    karts.forEach(function (k) {
      if (k.done) return;
      var left = LAPS * TR.len - k.dist, pace = Math.max(8, k.v || CLASSES[CC].top * 0.8);
      k.time = R.clock + left / pace; k.done = true;
    });
    var order = karts.slice().sort(function (a, b) { return a.time - b.time; });
    var place = order.indexOf(me) + 1;
    $('#resHead').textContent = place + ord(place) + (place === 1 ? '!' : '');
    $('#resSub').textContent = CC + 'cc · ' + TRACKS[TRACK_ID].name + (GP ? ' · race ' + (GP.i + 1) + ' of ' + CUP.length : '');
    var html = order.map(function (k, i) {
      return '<div class="row' + (k.me ? ' me' : '') + '"><span class="pl">' + (i + 1) + '</span><span class="nm">' + k.name + (k.me ? ' (you)' : '') + '</span><span class="tm">' + mmss(k.time) + '</span><span class="pt">+' + POINTS[i] + '</span></div>';
    }).join('');
    if (GP) {
      order.forEach(function (k, i) { GP.pts[k.id] = (GP.pts[k.id] || 0) + POINTS[i]; });
      var last = GP.i === CUP.length - 1;
      var table = DRIVERS.slice().sort(function (a, b) { return (GP.pts[b.id] || 0) - (GP.pts[a.id] || 0); });
      html += '<div class="label cup-label">' + (last ? 'Final cup standings' : 'Cup standings') + '</div>' + table.map(function (d, i) {
        return '<div class="row' + (d.id === PICK ? ' me' : '') + '"><span class="pl">' + (i + 1) + '</span><span class="nm">' + d.name + (d.id === PICK ? ' (you)' : '') + '</span><span class="tm"></span><span class="pt">' + (GP.pts[d.id] || 0) + ' pts</span></div>';
      }).join('');
      if (last) {
        var cupPlace = table.findIndex(function (d) { return d.id === PICK; }) + 1;
        $('#resHead').textContent = cupPlace === 1 ? 'ROCCO CUP WINNER!' : cupPlace + ord(cupPlace) + ' IN THE CUP';
      }
      $('#againBtn').textContent = last ? 'New cup' : 'Next: ' + TRACKS[CUP[GP.i + 1]].name;
      $('#menuBtn').textContent = last ? 'Menu' : 'Quit cup';
    } else { $('#againBtn').textContent = 'Race again'; $('#menuBtn').textContent = 'Change setup'; }
    $('#resRows').innerHTML = html;
    $('#hud').hidden = true; $('#results').hidden = false; R.phase = 'over';
    if (HOST.raceDone) {
      var cupDone = GP && GP.i === CUP.length - 1, cupPlace = 0;
      if (cupDone) cupPlace = DRIVERS.slice().sort(function (a, b) { return (GP.pts[b.id] || 0) - (GP.pts[a.id] || 0); }).findIndex(function (d) { return d.id === PICK; }) + 1;
      try { HOST.raceDone({ place: place, cc: CC, track: TRACK_ID, cup: !!GP, cupDone: cupDone, cupPlace: cupPlace }); } catch (er) {}
    }
  }
  function startRace() {
    newRace();
    $('#kmenu').hidden = true; $('#results').hidden = true; $('#paused').hidden = true; $('#hud').hidden = false;
    $('#hint').hidden = false; hintShown = true; lastPos = 0; touch.on = false; touch.id = null; btn.on = false; pad.hidden = true;
    dbtn.hidden = CTRL !== 'button';
    $('#hint span').textContent = CTRL === 'button' ? 'Drag to steer · hold DRIFT in a turn, let go to boost' : 'Drag to steer · drag past the marks to drift, lift to boost';
    me.steerIn = 0;
  }
  var paused = false;
  function pause(on) {
    if (!R || (R.phase !== 'race' && R.phase !== 'count')) return;
    paused = on; $('#paused').hidden = !on; touch.on = false; touch.id = null; btn.on = false; pad.hidden = true;
  }

  /* ---------- main loop ---------- */
  var last = performance.now(), countShown = null;
  function loop(now) {
    if (!alive) return;
    requestAnimationFrame(loop);
    var dt = Math.min(1 / 30, (now - last) / 1000); last = now;
    if (!R || !TEMPLATE || R.phase === 'over') { if (idleK) idleK(dt); renderer.render(scene, camera); return; }
    if (!paused && R.phase !== 'over') {
      var cfg = CLASSES[CC];
      if (R.phase === 'count') {
        R.t += dt;
        var n = Math.ceil(-R.t);
        if (R.t < 0 && n <= 3 && n !== countShown) { countShown = n; flash(String(n), '', 1); }
        if (R.t >= 0) {
          R.phase = 'race'; countShown = null; flash('GO!', 'go', 0.9);
          if (touch.on || btn.on || keys[' ']) { me.boost = 1.0; boostBurst(me); }       // rocket start
          karts.forEach(function (k) { if (!k.me) k.boost = Math.random() < 0.5 ? 0.6 : 0; });
        }
      } else {
        R.clock += dt;
        if (R.phase === 'finish') { R.finishT -= dt; if (R.finishT <= 0) showResults(); }
      }
      if (R.phase !== 'count') { readSteer(dt); for (var st = 0; st < TEST.steps; st++) { karts.forEach(function (k) { stepKart(k, dt, cfg); }); collide(); stepItems(dt); if (st) R.clock += dt; } }
      else readSteer(dt);
      if (R.msgT > 0) { R.msgT -= dt; if (R.msgT <= 0) $('#mid').hidden = true; }
      updateSparks(dt);
      karts.forEach(function (k) { placeKart(k, dt); });
      updateCamera(dt);
      if (R.phase !== 'over') hud();
    }
    var ft = now / 1000; flames.forEach(function (f, i) { var w = 1 + Math.sin(ft * 13 + i * 2.1) * 0.08 + Math.sin(ft * 7.3 + i) * 0.06; f.scale.set(1.2 * w, 2 * (2 - w), 1); });
    renderer.render(scene, camera);
  }

  /* ---------- menus ---------- */
  $('#classes').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    CC = +b.getAttribute('data-cc');
    [].forEach.call($$('#classes button'), function (x) { x.classList.toggle('on', x === b); });
    try { localStorage.setItem('kart:cc', CC); } catch (er) {}
  });
  try { var savedCC = +localStorage.getItem('kart:cc'); if (CLASSES[savedCC]) { CC = savedCC; [].forEach.call($$('#classes button'), function (x) { x.classList.toggle('on', +x.getAttribute('data-cc') === CC); }); } } catch (er) {}
  function showCtrl() {
    [].forEach.call($$('#ctrls button'), function (x) { x.classList.toggle('on', x.getAttribute('data-ctrl') === CTRL); });
    [].forEach.call($$('[data-how]'), function (x) { x.hidden = x.getAttribute('data-how') !== CTRL; });
  }
  $('#ctrls').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    CTRL = b.getAttribute('data-ctrl'); showCtrl();
    try { localStorage.setItem('kart:ctrl', CTRL); } catch (er) {}
  });
  showCtrl();
  // grand prix: four races in a row, points carry over
  var GP = null, MODE = 'gp';
  try { if (localStorage.getItem('kart:mode') === 'single') MODE = 'single'; } catch (er) {}
  function goTrack(id) { if (id === TRACK_ID) return; karts.forEach(function (k) { scene.remove(k.m.g); }); karts = []; me = null; R = null; loadTrack(id); }
  function begin() {
    if (MODE === 'gp') { GP = { i: 0, pts: {} }; goTrack(CUP[0]); } else { GP = null; goTrack(SINGLE); }
    startRace();
  }
  $('#startBtn').onclick = begin;
  $('#againBtn').onclick = function () {
    if (GP) { if (GP.i < CUP.length - 1) { GP.i++; goTrack(CUP[GP.i]); startRace(); } else begin(); }
    else startRace();
  };
  $('#menuBtn').onclick = function () { GP = null; $('#results').hidden = true; $('#kmenu').hidden = false; };
  $('#pauseBtn').onclick = function (e) { e.stopPropagation(); pause(true); };
  $('#pauseBtn').addEventListener('pointerdown', function (e) { e.stopPropagation(); });
  $('#resumeBtn').onclick = function () { pause(false); };
  $('#quitBtn').onclick = function () { GP = null; paused = false; $('#paused').hidden = true; $('#hud').hidden = true; R.phase = 'over'; $('#kmenu').hidden = false; idleCam(); };
  on(document, 'visibilitychange', function () { if (document.hidden) pause(true); });

  // the menu sits over a slow fly-around of the track
  var idleK = null;
  function idleCam() {
    var a = 0;
    idleK = function (dt) { var bb = trackBounds(), r = bb.r + 70; if (window.__top) { scene.fog.far = 5000; camera.position.set(bb.cx, bb.r * 2.3, bb.cz + 1); camera.lookAt(bb.cx, 0, bb.cz); return; } a += dt * 0.08; camera.position.set(bb.cx + Math.cos(a) * r, 95, bb.cz + Math.sin(a) * r); camera.lookAt(bb.cx, 0, bb.cz); };
  }

  fit(); camera.userData.base = camera.fov;
  on(window, 'resize', function () { camera.userData.base = camera.fov; });
  loadTrack(MODE === 'single' ? SINGLE : CUP[0]); idleCam();
  function showTrack() {
    [].forEach.call($$('#tracks button'), function (x) { x.classList.toggle('on', x.getAttribute('data-track') === SINGLE); });
    [].forEach.call($$('#modes button'), function (x) { x.classList.toggle('on', x.getAttribute('data-mode') === MODE); });
    $('#trackGroup').hidden = MODE !== 'single';
    $('#trackName').textContent = MODE === 'gp' ? 'ROCCO CUP · 4 RACES' : TRACKS[SINGLE].name.toUpperCase();
    $('#modeNote').textContent = MODE === 'gp' ? 'Four races, 3 laps each' : TRACKS[SINGLE].note + ' · 3 laps';
  }
  $('#tracks').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    SINGLE = b.getAttribute('data-track'); goTrack(SINGLE); showTrack();
    try { localStorage.setItem('kart:track', SINGLE); } catch (er) {}
  });
  $('#modes').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    MODE = b.getAttribute('data-mode'); goTrack(MODE === 'gp' ? CUP[0] : SINGLE); showTrack();
    try { localStorage.setItem('kart:mode', MODE); } catch (er) {}
  });
  showTrack();
  requestAnimationFrame(loop);
  function showDrivers() {
    [].forEach.call($$('#drivers button'), function (x) { x.classList.toggle('on', x.getAttribute('data-driver') === PICK); });
  }
  function portraits() {          // render each driver once into a little picture for the menu
    try {
      var r2 = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r2.setSize(160, 160); r2.outputEncoding = T.sRGBEncoding;
      var sc2 = new T.Scene(); sc2.add(new T.HemisphereLight(0xfff1dc, 0x7a3a2a, 1.1)); var dl = new T.DirectionalLight(0xffffff, 0.7); dl.position.set(3, 5, 4); sc2.add(dl);
      var cam2 = new T.PerspectiveCamera(30, 1, 0.1, 50);
      DRIVERS.forEach(function (d) {
        var k = makeKartMesh(d); scene.remove(k.g); sc2.add(k.g); k.g.rotation.y = -0.6;
        cam2.position.set(2.6, 2.2, 4.2); cam2.lookAt(0, 0.8, 0);
        r2.render(sc2, cam2);
        var img = $('#drivers [data-driver="' + d.id + '"] i');
        if (img) img.style.backgroundImage = 'url(' + r2.domElement.toDataURL() + ')';
        sc2.remove(k.g);
      });
      r2.dispose(); r2.forceContextLoss();
    } catch (e) { console.warn(e); }
  }
  $('#drivers').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    PICK = b.getAttribute('data-driver'); showDrivers();
    try { localStorage.setItem('kart:driver', PICK); } catch (er) {}
  });
  showDrivers();
  loadKart(function () { portraits(); var b = $('#startBtn'); b.disabled = false; b.textContent = 'Start race'; });
  window.KART = { TEST: TEST, host: function () { return HOST; }, items: function () { return { shots: shots.length, slicks: slicks.length }; }, useItem: function (t) { me.item = t; useItem(me); }, spinOut: spinOut, R: function () { return R; }, me: function () { return me; }, karts: function () { return karts; }, TR: function () { return TR; } };
  return {
    // phone back button: pause a race, or close the pause menu
    back: function () {
      if (R && (R.phase === 'race' || R.phase === 'count')) { if (!paused) { pause(true); return true; } pause(false); return true; }
      return false;
    },
    close: function () {
      if (!alive) return; alive = false;
      offs.forEach(function (f) { f(); }); offs = [];
      try { renderer.dispose(); renderer.forceContextLoss(); } catch (e) {}
    }
  };
} };
if (document.querySelector('[data-kart-autostart]')) window.RoccoKart.mount(document.body);
