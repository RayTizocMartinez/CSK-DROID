/* =====================================================================
   COLD START COMEDY CLUB — the room (3D) and the screens.
   Everything the game needs from the outside world goes through HOST,
   so moving into the killdroid means swapping HOST for the phone's own.
   ===================================================================== */
window.ClubGame = { mount: function (root, HOST_IN) {
  'use strict';
  var CS = window.ClubSim, T = window.THREE, alive = true, offs = [];
  function on(target, ev, fn, opt) { target.addEventListener(ev, fn, opt); offs.push(function () { target.removeEventListener(ev, fn, opt); }); }

  /* ---------- HOST: the only part that changes in the killdroid ---------- */
  var HOST = HOST_IN || window.ClubHost || (function () {
    var KEY = 'cscc:save', WALLET = 'cscc:tickets';
    function get(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
    function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
    return {
      comics: function () { return (window.CLUB_CARDS || []).filter(function (c) { return c.type === 'comic'; }); },   // test: you own every comic
      art: function (id) { return 'art/' + id + '.jpg'; },
      model: function (name) { return 'models/' + name + '.glb'; },
      load: function () { return get(KEY, null); },
      save: function (s) { set(KEY, s); },
      tickets: function () { return get(WALLET, 0); },
      payTickets: function (n) { set(WALLET, get(WALLET, 0) + n); },
      notify: function (text) { toast(text); }
    };
  })();

  var $ = function (s, r) { return (r || root).querySelector(s); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function mmss(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  var COMICS = {}; HOST.comics().forEach(function (c) { COMICS[c.id] = c; });
  CS.setCards(COMICS);                       // the club's general manager books from these

  /* ---------- save + catch up ---------- */
  var S = HOST.load();
  if (!S || S.v !== 1) S = CS.newClub();
  // older test saves had 4 bar stools: drop anyone still sitting on one
  if (S.show) S.show.crowd = S.show.crowd.filter(function (p) { return p.seat < CS.SEATS.length; });
  if (S.lastCrowd) S.lastCrowd = S.lastCrowd.filter(function (p) { return p.seat < CS.SEATS.length; });
  if (S.clean) S.clean.messes = S.clean.messes.filter(function (m) { return m.kind !== 'stool'; });
  // theater saves from before GM cards: the Nephew was already running the club
  if (S.theater && S.gm && !S.gmsOwned) { S.gmsOwned = { 'gm-1': 1 }; S.gmId = S.gmId || 'gm-1'; }
  function catchUp() {
    var now = Date.now(), before = S.phase;
    if (S.lastReal) CS.advanceAll(S, Math.max(0, now - S.lastReal) / 1000 * (S.speed || 1));
    S.lastReal = now;
    return before;
  }
  var awayFrom = S.phase === 'show' && S.show ? S.lastSeen || S.show.t : null;
  var theaterBefore = S.theater ? S.theater.phase : null;
  var phaseBefore = catchUp();
  function save() { S.lastReal = Date.now(); HOST.save(S); }

  /* ---------- which venue you're looking at: the club, or the theater once you own it ---------- */
  // VN is the venue's key: 'club', 'theater', 'town1' or 'town2'. Out-of-town clubs use the club's room.
  var VN = 'club';
  try { VN = localStorage.getItem('cscc:venue') || 'club'; } catch (e) {}
  if (!CS.stateFor(S, VN)) VN = 'club';
  function Vs() { return CS.stateFor(S, VN) || S; }
  function VK() { return Vs().venue === 'theater' ? 'theater' : 'club'; }   // which room to draw
  function CL() { return VK() === 'club' ? Vs() : S; }                        // the club whose shop and decor you're looking at
  function vc() { return CS.V(Vs()); }
  function OX() { return VK() === 'theater' ? 60 : 0; }        // the theater is built off to the side of the club
  function money(C, fn) { return C === S ? fn() : CS.withWallet(S, C, fn); }   // every venue spends from one wallet
  function shortName(key) { return key === 'club' ? 'Comedy Club' : key === 'theater' ? 'Theater' : key === 'town1' ? 'Out of Town' : 'Out of Town 2'; }
  function busyLabel(key) { return key === 'club' ? 'At the club' : key === 'theater' ? 'At the theater' : key === 'town1' ? 'Out of town' : 'Out of town 2'; }
  function startHere() { var C = Vs(); money(C, function () { CS.startShow(C, COMICS); }); }

  /* =========================== THE ROOM =========================== */
  var stage3d = $('#room');
  var renderer = new T.WebGLRenderer({ canvas: stage3d, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  var scene = new T.Scene(); scene.background = new T.Color(0x0b0a0e);
  var cam = new T.PerspectiveCamera(40, 1, 0.1, 100);
  var TARGET = new T.Vector3(-0.2, 0, 0.5), DIR = new T.Vector3(2.2, 12, 9.5).normalize();
  var ROOMS = {
    club: { target: [-0.2, 0.5], x: 5.2, z0: -8.2, z1: 8.2, sign: [0, 3.6, -8.1] },
    theater: { target: [-0.3, 0.2], x: 10.2, z0: -11.2, z1: 10.2, sign: [0, 5.3, -10.9] }
  };
  function fit() {
    var w = stage3d.clientWidth || 360, h = stage3d.clientHeight || 300;
    renderer.setSize(w, h, false); cam.aspect = w / h;
    // move the camera in until the room's corners just fit the screen, whatever its shape
    var R = ROOMS[VK()], ox = OX(), corners = [], v = new T.Vector3();
    TARGET.set(R.target[0] + ox, 0, R.target[1]);
    [-R.x, R.x].forEach(function (x) { [R.z0, R.z1].forEach(function (z) { [0, 0.6].forEach(function (y) { corners.push(new T.Vector3(x + ox, y, z)); }); }); });
    corners.push(new T.Vector3(R.sign[0] + ox, R.sign[1], R.sign[2]));   // the top of the sign
    var lo = 4, hi = 80;
    for (var it = 0; it < 22; it++) {
      var d = (lo + hi) / 2;
      cam.position.copy(TARGET).addScaledVector(DIR, d); cam.lookAt(TARGET); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      var fits = corners.every(function (c) { v.copy(c).project(cam); return Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.95; });
      if (fits) hi = d; else lo = d;
    }
    baseD = hi; applyCam();
  }
  /* ---------- the player's camera: drag to turn, pinch or scroll to zoom, two fingers to slide ---------- */
  var baseD = 20, view = { yaw: 0, pitch: 0, zoom: 1, tx: 0, tz: 0 };
  var baseYaw = Math.atan2(DIR.x, DIR.z), basePitch = Math.asin(DIR.y);
  function applyCam() {
    var yaw = baseYaw + view.yaw, pitch = Math.max(0.42, Math.min(1.45, basePitch + view.pitch));
    var dir = new T.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    var tgt = new T.Vector3(TARGET.x + view.tx, 0, TARGET.z + view.tz);
    cam.position.copy(tgt).addScaledVector(dir, baseD * view.zoom); cam.lookAt(tgt); cam.updateProjectionMatrix();
    var moved = Math.abs(view.yaw) > 0.01 || Math.abs(view.pitch) > 0.01 || Math.abs(view.zoom - 1) > 0.01 || Math.abs(view.tx) > 0.05 || Math.abs(view.tz) > 0.05;
    var rb = $('#resetView'); if (rb) rb.hidden = !moved;
  }
  function clampView() {
    view.yaw = Math.max(-0.45, Math.min(1.2, view.yaw));          // the stage wall and bar wall are solid: keep the camera on the open sides
    view.pitch = Math.max(0.42 - basePitch, Math.min(1.45 - basePitch, view.pitch));
    view.zoom = Math.max(0.3, Math.min(1.15, view.zoom));
    var R = ROOMS[VK()]; view.tx = Math.max(-R.x + 0.7, Math.min(R.x - 0.7, view.tx)); view.tz = Math.max(R.z0 + 0.2, Math.min(R.z1 - 0.7, view.tz));
  }
  var pts = {}, dragged = 0, pinch0 = null;
  function ptsList() { return Object.keys(pts).map(function (k) { return pts[k]; }); }
  stage3d.addEventListener('pointerdown', function (e) { pts[e.pointerId] = { x: e.clientX, y: e.clientY }; dragged = 0; pinch0 = null; try { stage3d.setPointerCapture(e.pointerId); } catch (er) {} });
  stage3d.addEventListener('pointermove', function (e) {
    var p0 = pts[e.pointerId]; if (!p0) return;
    var dx = e.clientX - p0.x, dy = e.clientY - p0.y, list = ptsList();
    if (list.length === 1) {
      if (e.buttons === 2 || e.shiftKey) panBy(dx, dy);                   // mouse: right-drag or shift-drag slides
      else { view.yaw -= dx * 0.008; view.pitch += dy * 0.006; }
    } else if (list.length === 2) {
      var o = list[0] === p0 ? list[1] : list[0];
      var dist = Math.hypot(e.clientX - o.x, e.clientY - o.y), was = Math.hypot(p0.x - o.x, p0.y - o.y);
      if (was > 10) view.zoom *= was / dist;
      panBy(dx / 2, dy / 2);
    }
    dragged += Math.abs(dx) + Math.abs(dy);
    p0.x = e.clientX; p0.y = e.clientY; clampView(); applyCam();
  });
  function up(e) { delete pts[e.pointerId]; }
  stage3d.addEventListener('pointerup', up); stage3d.addEventListener('pointercancel', up);
  stage3d.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  stage3d.addEventListener('wheel', function (e) { e.preventDefault(); view.zoom *= Math.exp(e.deltaY * 0.0012); clampView(); applyCam(); }, { passive: false });
  function panBy(dx, dy) {
    // slide along the floor in the direction the camera faces
    var yaw = baseYaw + view.yaw, k = 0.012 * baseD * view.zoom / 10;
    view.tx -= (Math.cos(yaw) * dx + Math.sin(yaw) * dy) * k;
    view.tz -= (-Math.sin(yaw) * dx + Math.cos(yaw) * dy) * k;
  }
  function resetView() { view = { yaw: 0, pitch: 0, zoom: 1, tx: 0, tz: 0 }; applyCam(); }
  var hemi = new T.HemisphereLight(0xb8aed0, 0x2a2533, 0.95); scene.add(hemi); scene.add(new T.AmbientLight(0x3a3448, 0.6));
  var stageProps = new T.Group(); scene.add(stageProps);        // anchored at the middle of the stage floor
  var STAGE_AT = { club: [0, 0.45, -6.2], theater: [0, 0.6, -8.6] }, BAR_AT = { club: [-3.2, 2.6, 7], theater: [-6.6, 2.8, 8.6] };
  var stageLight = new T.PointLight(0xffc27a, 1.6, 12, 1.6); stageLight.position.set(0, 3.55, 1.0); stageProps.add(stageLight);
  var barLight = new T.PointLight(0x7a5cff, 0.9, 7, 1.8); barLight.position.set(-3.2, 2.6, 7); scene.add(barLight);
  function placeProps() {
    var a = STAGE_AT[VK()], b = BAR_AT[VK()], ox = OX();
    stageProps.position.set(a[0] + ox, a[1], a[2]); barLight.position.set(b[0] + ox, b[1], b[2]);
    stageLight.distance = VK() === 'theater' ? 18 : 12;
  }
  var fill = new T.DirectionalLight(0xffffff, 0.45); fill.position.set(4, 10, 6); scene.add(fill);

  function L(c, o) { var m = new T.MeshLambertMaterial({ color: c }); if (o) for (var k in o) m[k] = o[k]; return m; }
  function B(c, o) { var m = new T.MeshBasicMaterial({ color: c }); if (o) for (var k in o) m[k] = o[k]; return m; }
  function box(w, h, d, m, x, y, z, p) { var b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.set(x || 0, y || 0, z || 0); (p || scene).add(b); return b; }
  function canvasTex(w, h, draw) { var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); var t = new T.CanvasTexture(c); t.anisotropy = 4; return t; }

  // black box: floor, two tall walls (stage + left), two low cutaway walls (back + right) so you can see in
  var M = { floor: L(0x221f27), wall: L(0x0e0d11), low: L(0x1c1a21), stage: L(0x232029), edge: L(0x3a3542), chair: L(0x2b2932), chairSeat: L(0x3a3640),
    bar: L(0x3b2416), barTop: L(0x5a3a22), stool: L(0x46404f), door: L(0x5a1414), frame: L(0x2a2730), mic: L(0x9a9aa6), skin: L(0xd9a27e), pants: L(0x1d1c22) };
  box(10, 0.1, 16, M.floor, 0, -0.05, 0);
  box(10, 4.2, 0.2, M.wall, 0, 2.1, -8.1);
  box(0.2, 4.2, 16, M.wall, -5.1, 2.1, 0);
  box(10.4, 0.5, 0.2, M.low, 0, 0.25, 8.1);
  box(0.2, 0.5, 16, M.low, 5.1, 0.25, 0);
  // stage riser, mic, sign
  box(7.2, 0.45, 2.6, M.stage, 0, 0.225, -6.75);
  box(7.2, 0.06, 0.08, M.edge, 0, 0.45, -5.45);
  var mic = new T.Group(); mic.position.set(0.55, 0, 0.25); stageProps.add(mic);
  box(0.03, 1.45, 0.03, M.mic, 0, 0.72, 0, mic); box(0.08, 0.14, 0.08, L(0x222222), 0, 1.5, 0, mic); box(0.3, 0.02, 0.3, M.mic, 0, 0.01, 0, mic);
  var signTex = canvasTex(512, 160, function (g, w, h) {
    g.fillStyle = '#0e0d11'; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#ff2a2a'; g.shadowBlur = 22; g.fillStyle = '#ff5b4d'; g.font = 'bold 66px Bungee, Impact, sans-serif'; g.fillText('COLD START', w / 2, 58);
    g.shadowColor = '#ffffff'; g.shadowBlur = 12; g.fillStyle = '#fff3e6'; g.font = 'bold 34px Bungee, Impact, sans-serif'; g.fillText('COMEDY CLUB', w / 2, 120);
  });
  var sign = new T.Mesh(new T.PlaneGeometry(4.2, 1.31), B(0xffffff, { map: signTex })); sign.position.set(0, 2.85, -7.95); scene.add(sign);
  // spotlight cone + pool of light on the stage
  var poolTex = canvasTex(128, 128, function (g, w) { var r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); r.addColorStop(0, 'rgba(255,214,150,.75)'); r.addColorStop(1, 'rgba(255,214,150,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
  var pool = new T.Mesh(new T.PlaneGeometry(2.8, 2.8), new T.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.01, 0); stageProps.add(pool);
  var cone = new T.Mesh(new T.ConeGeometry(1.25, 4.2, 24, 1, true), new T.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0.07, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }));
  cone.position.set(0, 2.1, 0); stageProps.add(cone);
  // chairs
  var chairs = CS.VEN.club.seats.map(function (s) {
    var g = new T.Group(); g.position.set(s.x, 0, s.z); scene.add(g);
    box(0.62, 0.08, 0.58, M.chairSeat, 0, 0.46, 0, g);
    box(0.62, 0.62, 0.07, M.chair, 0, 0.8, 0.27, g);
    box(0.05, 0.44, 0.05, M.chair, -0.26, 0.22, -0.24, g); box(0.05, 0.44, 0.05, M.chair, 0.26, 0.22, -0.24, g);
    box(0.05, 0.44, 0.05, M.chair, -0.26, 0.22, 0.24, g); box(0.05, 0.44, 0.05, M.chair, 0.26, 0.22, 0.24, g);
    return g;
  });
  function showChairs() { var n = CS.seatCount(CL()); chairs.forEach(function (g, i) { g.visible = i < n; }); }   // rows 5 and 6 appear when bought
  // the bar (back left) and its glowing shelf
  box(3.7, 1.1, 0.7, M.bar, -3.15, 0.55, 6.35); box(3.9, 0.08, 0.86, M.barTop, -3.15, 1.12, 6.35);
  // back bar on the side wall, so it never hides the bartender from the camera
  box(0.3, 0.06, 2.6, M.frame, -4.85, 1.5, 6.6); box(0.3, 0.06, 2.6, M.frame, -4.85, 2.1, 6.6);
  var BOTTLE = [0xff5b4d, 0x4fd18b, 0xffb547, 0x7a5cff, 0x5ec8ff, 0xff7bc0];
  for (var bi = 0; bi < 18; bi++) box(0.12, 0.34, 0.12, B(BOTTLE[bi % BOTTLE.length]), -4.85, (bi % 2 ? 1.7 : 2.3), 5.45 + Math.floor(bi / 2) * 0.27);
  /* ---------- decor you buy: the room slowly turns into a premium club ---------- */
  var decorGroups = {};
  function decorGroup(id) { if (decorGroups[id]) scene.remove(decorGroups[id]); var g = new T.Group(); scene.add(g); decorGroups[id] = g; return g; }
  var brickTex = canvasTex(256, 256, function (g, w, h) {
    g.fillStyle = '#2a1512'; g.fillRect(0, 0, w, h);
    for (var r = 0; r < 8; r++) for (var c = -1; c < 5; c++) {
      var x = c * 64 + (r % 2 ? 32 : 0), y = r * 32, shade = 60 + ((r * 7 + c * 13) % 5) * 9;
      g.fillStyle = 'rgb(' + (shade + 40) + ',' + (shade * 0.42 | 0) + ',' + (shade * 0.32 | 0) + ')'; g.fillRect(x + 3, y + 3, 58, 26);
    }
  }); brickTex.wrapS = brickTex.wrapT = T.RepeatWrapping; brickTex.repeat.set(3, 2);
  var curtainTex = canvasTex(256, 64, function (g, w, h) {
    var gr = g.createLinearGradient(0, 0, w, 0);
    for (var i = 0; i <= 16; i++) gr.addColorStop(i / 16, i % 2 ? '#3a0710' : '#9c1424');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }); curtainTex.wrapS = T.RepeatWrapping; curtainTex.repeat.set(3, 1);
  var carpetTex = canvasTex(128, 128, function (g, w) {
    g.fillStyle = '#2b1030'; g.fillRect(0, 0, w, w); g.strokeStyle = 'rgba(214,166,72,.45)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(64, 8); g.lineTo(120, 64); g.lineTo(64, 120); g.lineTo(8, 64); g.closePath(); g.stroke();
    g.fillStyle = 'rgba(214,166,72,.5)'; g.beginPath(); g.arc(64, 64, 6, 0, 6.29); g.fill();
  }); carpetTex.wrapS = carpetTex.wrapT = T.RepeatWrapping; carpetTex.repeat.set(5, 7);
  var BASE_CHAIR = { seat: 0x3a3640, back: 0x2b2932 };
  function applyDecor() {
    var d = function (id) { return CS.decorLvl(CL(), id); }, g;
    // backdrop behind the stage
    g = decorGroup('backdrop');
    if (d('backdrop') === 1) { var bw = new T.Mesh(new T.PlaneGeometry(7.2, 3.8), L(0xffffff, { map: brickTex })); bw.position.set(0, 2.35, -7.98); g.add(bw); }
    if (d('backdrop') >= 2) {
      var cu = new T.Mesh(new T.PlaneGeometry(7.2, 3.8), L(0xffffff, { map: curtainTex })); cu.position.set(0, 2.35, -7.98); g.add(cu);
      box(7.4, 0.35, 0.2, L(0x6e0b18), 0, 4.2, -7.9, g);                                  // valance
    }
    if (d('backdrop') >= 3) {
      box(7.4, 0.06, 0.22, B(0xd6a648), 0, 4.0, -7.86, g); box(7.4, 0.06, 0.22, B(0xd6a648), 0, 4.4, -7.86, g);
      for (var i = 0; i < 26; i++) {                                                        // marquee bulbs around the sign
        var t = i / 26, px, py, per = 2 * (4.6 + 1.7);
        var dd = t * per; if (dd < 4.6) { px = -2.3 + dd; py = 3.6; } else if (dd < 6.3) { px = 2.3; py = 3.6 - (dd - 4.6); } else if (dd < 10.9) { px = 2.3 - (dd - 6.3); py = 1.9; } else { px = -2.3; py = 1.9 + (dd - 10.9); }
        var bulb = new T.Mesh(new T.SphereGeometry(0.06, 8, 6), B(0xfff1c4)); bulb.position.set(px, py, -7.9); g.add(bulb);
      }
    }
    // floor
    g = decorGroup('floor');
    if (d('floor') >= 2) { var cp = new T.Mesh(new T.PlaneGeometry(9.8, 13.2), L(0xffffff, { map: carpetTex })); cp.rotation.x = -Math.PI / 2; cp.position.set(0, 0.006, 1.3); g.add(cp); }
    if (d('floor') >= 1) {
      var run = new T.Mesh(new T.PlaneGeometry(1.0, 13.2), L(0x8a1424)); run.rotation.x = -Math.PI / 2; run.position.set(0, 0.012, 1.3); g.add(run);
      [-0.52, 0.52].forEach(function (x) { var e = new T.Mesh(new T.PlaneGeometry(0.05, 13.2), B(0xc89a3a)); e.rotation.x = -Math.PI / 2; e.position.set(x, 0.014, 1.3); g.add(e); });
    }
    // seating: recolor every chair
    M.chairSeat.color.setHex(d('chairs') >= 1 ? 0x8a1e2a : BASE_CHAIR.seat);
    M.chair.color.setHex(d('chairs') >= 2 ? 0xb08a3a : d('chairs') >= 1 ? 0x4a1018 : BASE_CHAIR.back);
    // wall of fame: framed posters of your comics on the side wall
    g = decorGroup('wall');
    if (d('wall') >= 1) {
      var list = HOST.comics().slice().sort(function (a, b) { return (CS.RANK[b.rarity] - CS.RANK[a.rarity]) || (b.punch - a.punch); });
      var n = d('wall') >= 2 ? 8 : 4;
      for (var k = 0; k < n && k < list.length; k++) {
        var z = -6 + k * 2.4, y = 2.3;
        if (n === 8) { z = -6.2 + Math.floor(k / 2) * 2.6; y = k % 2 ? 1.3 : 2.55; }
        var fr = box(0.05, 1.0, 1.0, B(0xc89a3a), -5.0, y, z, g);
        var pic = new T.Mesh(new T.PlaneGeometry(0.86, 0.86), new T.MeshLambertMaterial({ map: artTex(list[k].id) })); pic.rotation.y = Math.PI / 2; pic.position.set(-4.97, y, z); g.add(pic);
        if (d('wall') >= 2) box(0.12, 0.05, 0.5, B(0xfff1c4), -4.95, y + 0.56, z, g);
      }
    }
    // house lights
    g = decorGroup('lights');
    if (d('lights') >= 1) {
      [-4, -1.2, 1.6, 4.4].forEach(function (z) {
        for (var i = 0; i <= 14; i++) {
          var x = -4.8 + i * (9.6 / 14), sag = 0.35 * (1 - Math.pow((x / 4.8), 2));
          var b = new T.Mesh(new T.SphereGeometry(0.05, 6, 4), B([0xffe6a0, 0xffb547, 0xff7bc0, 0x5ec8ff][i % 4])); b.position.set(x, 3.6 - sag, z); g.add(b);
        }
      });
    }
    if (d('lights') >= 2) {
      [[-2.2, -2.6], [2.2, -2.6], [-2.2, 1.2], [2.2, 1.2]].forEach(function (q) {
        box(0.02, 0.9, 0.02, L(0x222222), q[0], 3.65, q[1], g);
        var shade = new T.Mesh(new T.ConeGeometry(0.32, 0.28, 12, 1, true), L(0xc89a3a, { side: T.DoubleSide })); shade.position.set(q[0], 3.1, q[1]); g.add(shade);
        var bulb = new T.Mesh(new T.SphereGeometry(0.1, 8, 6), B(0xffe2a8)); bulb.position.set(q[0], 3.0, q[1]); g.add(bulb);
      });
    }
    hemi.intensity = 0.95 + d('lights') * 0.12;
    // bar
    g = decorGroup('bar');
    if (d('bar') >= 1) box(3.7, 0.05, 0.04, B(0x7a5cff), -3.15, 0.12, 5.98, g);
    M.barTop.color.setHex(d('bar') >= 2 ? 0xe6e1d8 : 0x5a3a22);
    if (d('bar') >= 2) for (var bj = 0; bj < 9; bj++) box(0.12, 0.3, 0.12, B(BOTTLE[(bj + 3) % BOTTLE.length]), -4.85, 2.85, 5.45 + bj * 0.27, g);
  }

  // door straight across from the stage, with an exit sign
  var door = new T.Group(); door.position.set(0, 0, 8.05); scene.add(door);
  box(0.12, 2.3, 0.14, M.frame, -0.75, 1.15, 0, door); box(0.12, 2.3, 0.14, M.frame, 0.75, 1.15, 0, door); box(1.62, 0.12, 0.14, M.frame, 0, 2.3, 0, door);
  box(1.38, 2.22, 0.06, M.door, 0, 1.11, 0.03, door);
  var exitTex = canvasTex(128, 48, function (g, w, h) { g.fillStyle = '#0c3b1c'; g.fillRect(0, 0, w, h); g.fillStyle = '#5dff8f'; g.font = 'bold 32px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('EXIT', w / 2, h / 2 + 1); });
  var exit = new T.Mesh(new T.PlaneGeometry(0.6, 0.22), B(0xffffff, { map: exitTex })); exit.position.set(0, 2.6, -0.02); exit.rotation.y = Math.PI; door.add(exit);

  /* ---------- people (color-coded stand-ins until the real models) ---------- */
  var COLORS = { regular: 0x8193ad, heckler: 0xe5483b, bachelorette: 0xff7bc0, phone: 0x39c6e8, drunk: 0xf39a2e, date: 0x9a6bff, scout: 0xf2c230,
    bartender: 0x3fbf6a, bouncer: 0x34323b, host: 0xfff066, janitor: 0x2fb5a6 };
  function person(type, big) {
    var g = new T.Group(), s = big ? 1.12 : 1;
    var body = new T.Group(); g.add(body);
    var hips = new T.Group(); hips.position.y = 0.82 * s; body.add(hips);
    var legs = new T.Group(); hips.add(legs);
    box(0.17 * s, 0.8 * s, 0.2 * s, M.pants, -0.11 * s, -0.4 * s, 0, legs); box(0.17 * s, 0.8 * s, 0.2 * s, M.pants, 0.11 * s, -0.4 * s, 0, legs);
    var torso = box(0.5 * s, 0.62 * s, 0.3 * s, L(COLORS[type]), 0, 0.31 * s, 0, hips);
    var head = box(0.3 * s, 0.32 * s, 0.3 * s, M.skin, 0, 0.82 * s, 0, hips);
    box(0.14 * s, 0.5 * s, 0.16 * s, L(COLORS[type]), -0.33 * s, 0.33 * s, 0, hips); box(0.14 * s, 0.5 * s, 0.16 * s, L(COLORS[type]), 0.33 * s, 0.33 * s, 0, hips);
    if (type === 'bachelorette') box(0.52, 0.08, 0.32, B(0xffffff), 0, 0.42, 0.005, hips).rotation.z = 0.7;
    if (type === 'scout') { box(0.42, 0.04, 0.42, L(0x222222), 0, 1.0, 0, hips); box(0.26, 0.14, 0.26, L(0x222222), 0, 1.08, 0, hips); }
    if (type === 'phone') { var ph = box(0.1, 0.16, 0.02, B(0x9ff0ff), 0.12, 0.42, 0.2, hips); g.userData.phone = ph; }
    if (type === 'bouncer') box(0.52, 0.12, 0.31, B(0xffffff), 0, 0.45, 0.003, hips);
    if (type === 'bartender') box(0.44, 0.5, 0.31, L(0x1d1c22), 0, 0.15, 0.01, hips);
    if (type === 'host') box(0.08, 0.64, 0.31, B(0x111111), 0, 0.31, 0.005, hips);
    g.userData = { body: body, hips: hips, legs: legs, head: head, phase: Math.random() * 6.28 };
    var hit = new T.Mesh(new T.BoxGeometry(0.8, 1.9, 0.8), new T.MeshBasicMaterial({ visible: false })); hit.position.y = 0.95; g.add(hit); g.userData.hit = hit;
    return g;
  }
  function sit(g, on) { var u = g.userData; u.legs.rotation.x = on ? -Math.PI / 2 : 0; u.hips.position.y = on ? 0.52 : 0.82; }
  var STAFF = { club: { bouncers: [], bartenders: [], janitor: null }, theater: { bouncers: [], bartenders: [], janitor: null } };
  function offOf(venue) { return venue === 'theater' ? 60 : 0; }
  function addBouncer(venue, x, z, rot) {
    var f = person('bouncer', true), ox = offOf(venue); f.position.set(x + ox, 0, z); f.rotation.y = rot; scene.add(f);
    STAFF[venue].bouncers.push({ fig: f, post: { x: x + ox, z: z }, rot: rot }); return f;
  }
  function addBartender(venue, x, z) {
    var f = person('bartender'), ox = offOf(venue); f.position.set(x + ox, 0, z); f.rotation.y = Math.PI; scene.add(f);
    STAFF[venue].bartenders.push({ fig: f }); return f;
  }
  function addJanitor(venue, x, z) {
    var f = person('janitor'), piv = new T.Group(), ox = offOf(venue); f.add(piv); f.visible = false; f.position.set(x + ox, 0, z); scene.add(f);
    STAFF[venue].janitor = { fig: f, piv: piv, home: { x: x + ox, z: z } }; return f;
  }
  var bartender = addBartender('club', -3.1, 7.25);
  var bouncer = addBouncer('club', 1.35, 7.4, Math.PI * 0.9);
  var janitor = addJanitor('club', 3.5, 6.5);

  /* ---------- your models for the staff (stand-ins stay if a file is missing) ----------
     bouncer.glb: idle, walk      bartender.glb: idle, special            */
  function loadModel(name, height, cb) {
    if (!T.GLTFLoader) return;
    var packed = window.CLUB_MODELS && window.CLUB_MODELS[name];
    function got(gltf) {
      var m = gltf.scene, mixer = new T.AnimationMixer(m), acts = {};
      gltf.animations.forEach(function (c) { acts[c.name.toLowerCase().replace(/^.*\|/, '')] = mixer.clipAction(c); });
      var first = acts.idle || acts[Object.keys(acts)[0]];
      if (first) { first.play(); mixer.update(0); }
      m.updateMatrixWorld(true);
      var box = new T.Box3(), wp = new T.Vector3(), bones = 0;
      m.traverse(function (o) { if (o.isBone) { box.expandByPoint(o.getWorldPosition(wp)); bones++; } });
      if (!bones) box.setFromObject(m);
      var size = box.getSize(new T.Vector3()); if (!(size.y > 0)) return;
      var sc = height / size.y;
      m.scale.setScalar(sc); m.position.set(-(box.min.x + size.x / 2) * sc, -box.min.y * sc, -(box.min.z + size.z / 2) * sc);
      m.traverse(function (o) {
        if (!o.isMesh) return; o.frustumCulled = false;
        [].concat(o.material).forEach(function (mt) { if (mt.map) mt.map.encoding = T.LinearEncoding; if ('metalness' in mt) { mt.metalness = 0; mt.roughness = 0.85; } mt.needsUpdate = true; });
      });
      cb({ root: m, mixer: mixer, acts: acts, cur: first ? (acts.idle ? 'idle' : Object.keys(acts)[0]) : null });
    }
    if (packed) {   // test page: the model arrives packed as text
      var bin = atob(packed), buf = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      new T.GLTFLoader().parse(buf.buffer, '', got, function () {});
    } else new T.GLTFLoader().load(HOST.model(name), got, null, function () { /* no file: keep the stand-in */ });
  }
  function play(rig, name, fade) {
    if (!rig || !rig.acts[name] || rig.cur === name) return;
    var a = rig.acts[name]; a.reset(); a.play();
    if (rig.cur && rig.acts[rig.cur]) a.crossFadeFrom(rig.acts[rig.cur], fade || 0.25, false);
    rig.cur = name;
  }
  var rigs = {};
  // each model loads once; the first person gets it, everyone after gets a copy
  var modelState = {};
  function cloneRig(r) {
    var root = T.SkeletonUtils ? T.SkeletonUtils.clone(r.root) : r.root.clone(true);
    var mixer = new T.AnimationMixer(root), acts = {};
    Object.keys(r.acts).forEach(function (k) { acts[k] = mixer.clipAction(r.acts[k].getClip()); });
    var cur = acts.idle ? 'idle' : (Object.keys(acts)[0] || null); if (cur) acts[cur].play();
    return { root: root, mixer: mixer, acts: acts, cur: cur };
  }
  function getRig(name, height, cb) {
    var st = modelState[name] || (modelState[name] = { rig: null, used: false, queue: [], loading: false });
    function give() { if (!st.used) { st.used = true; cb(st.rig); } else cb(cloneRig(st.rig)); }
    if (st.rig) return give();
    st.queue.push(give);
    if (!st.loading) { st.loading = true; loadModel(name, height, function (rig) { st.rig = rig; var q = st.queue; st.queue = []; q.forEach(function (f) { f(); }); }); }
  }
  function swapIn(fig, name, height, into) {
    getRig(name, height, function (rig) {
      fig.userData.body.visible = false; (into || fig).add(rig.root); fig.userData.rig = rig; rigs[name] = rigs[name] || rig;
    });
  }
  function dressStaff(venue) {
    var st = STAFF[venue];
    st.bouncers.forEach(function (b) { if (!b.fig.userData.dressed) { b.fig.userData.dressed = 1; swapIn(b.fig, 'bouncer', 1.95); } });
    st.bartenders.forEach(function (b) { if (!b.fig.userData.dressed) { b.fig.userData.dressed = 1; swapIn(b.fig, 'bartender', 1.7); } });
    // the cleaner sits in its own pivot so it can wobble and scrub without fighting its walking direction
    if (st.janitor && !st.janitor.fig.userData.dressed) { st.janitor.fig.userData.dressed = 1; swapIn(st.janitor.fig, 'cleaner', 1.45, st.janitor.piv); }
  }
  dressStaff('club');

  /* ---------- the Cold Start Theater: built off to the side, only once you own it ---------- */
  var theaterRoom = null;
  function buildTheater() {
    if (theaterRoom) return;
    var g = theaterRoom = new T.Group(); g.position.x = 60; scene.add(g);
    var TM = { floor: L(0x1e1820), wall: L(0x0d0b10), low: L(0x1a1720), stage: L(0x2a1f1a), gold: B(0xd6a648), seat: L(0x8a1e2a), back: L(0x6a1420), bar: L(0x2a1810), top: L(0xe6e1d8) };
    // floor, two tall walls (stage + bar side) and two low cutaway walls, like the club
    box(20.4, 0.1, 21.4, TM.floor, 0, -0.05, -0.5, g);
    box(20.4, 6.2, 0.2, TM.wall, 0, 3.1, -11.2, g); box(0.2, 6.2, 21.4, TM.wall, -10.2, 3.1, -0.5, g);
    box(20.8, 0.5, 0.2, TM.low, 0, 0.25, 10.2, g); box(0.2, 0.5, 21.4, TM.low, 10.2, 0.25, -0.5, g);
    // carpet + gold-edged runners down both aisles
    var ct = canvasTex(128, 128, function (c, w) {
      c.fillStyle = '#2b1030'; c.fillRect(0, 0, w, w); c.strokeStyle = 'rgba(214,166,72,.45)'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(64, 8); c.lineTo(120, 64); c.lineTo(64, 120); c.lineTo(8, 64); c.closePath(); c.stroke();
    }); ct.wrapS = ct.wrapT = T.RepeatWrapping; ct.repeat.set(9, 8);
    var cp = new T.Mesh(new T.PlaneGeometry(20, 17.4), L(0xffffff, { map: ct })); cp.rotation.x = -Math.PI / 2; cp.position.set(0, 0.006, 1.4); g.add(cp);
    [-3, 3].forEach(function (x) {
      var run = new T.Mesh(new T.PlaneGeometry(1.0, 17.4), L(0x8a1424)); run.rotation.x = -Math.PI / 2; run.position.set(x, 0.012, 1.4); g.add(run);
      [-0.52, 0.52].forEach(function (e) { var ed = new T.Mesh(new T.PlaneGeometry(0.05, 17.4), TM.gold); ed.rotation.x = -Math.PI / 2; ed.position.set(x + e, 0.014, 1.4); g.add(ed); });
    });
    // the big stage, curtains, marquee
    box(15.2, 0.6, 3.6, TM.stage, 0, 0.3, -9.2, g); box(15.2, 0.08, 0.1, TM.gold, 0, 0.6, -7.42, g);
    var cu = new T.Mesh(new T.PlaneGeometry(15.2, 5.6), L(0xffffff, { map: curtainTex })); cu.position.set(0, 3.4, -11.05); g.add(cu);
    box(15.6, 0.5, 0.25, L(0x6e0b18), 0, 6.0, -10.95, g); box(15.6, 0.08, 0.27, TM.gold, 0, 5.72, -10.9, g);
    var stx = canvasTex(512, 160, function (c, w, h) {
      c.fillStyle = '#0e0d11'; c.fillRect(0, 0, w, h); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.shadowColor = '#ff2a2a'; c.shadowBlur = 22; c.fillStyle = '#ff5b4d'; c.font = 'bold 66px Bungee, Impact, sans-serif'; c.fillText('COLD START', w / 2, 58);
      c.shadowColor = '#ffd27a'; c.shadowBlur = 14; c.fillStyle = '#ffe6b0'; c.font = 'bold 40px Bungee, Impact, sans-serif'; c.fillText('THEATER', w / 2, 122);
    });
    var sg = new T.Mesh(new T.PlaneGeometry(5.4, 1.69), B(0xffffff, { map: stx })); sg.position.set(0, 4.35, -10.9); g.add(sg);
    for (var i = 0; i < 34; i++) {
      var t = i / 34, per = 2 * (5.8 + 2.1), dd = t * per, px, py;
      if (dd < 5.8) { px = -2.9 + dd; py = 5.3; } else if (dd < 7.9) { px = 2.9; py = 5.3 - (dd - 5.8); } else if (dd < 13.7) { px = 2.9 - (dd - 7.9); py = 3.2; } else { px = -2.9; py = 3.2 + (dd - 13.7); }
      var bulb = new T.Mesh(new T.SphereGeometry(0.07, 8, 6), B(0xfff1c4)); bulb.position.set(px, py, -10.85); g.add(bulb);
    }
    // 72 velvet seats, drawn in two batches so the phone doesn't break a sweat
    var seats = CS.VEN.theater.seats, seatM = new T.InstancedMesh(new T.BoxGeometry(0.62, 0.1, 0.58), TM.seat, seats.length), backM = new T.InstancedMesh(new T.BoxGeometry(0.62, 0.7, 0.08), TM.back, seats.length);
    var mt = new T.Matrix4();
    seats.forEach(function (st, k) { mt.makeTranslation(st.x, 0.46, st.z); seatM.setMatrixAt(k, mt); mt.makeTranslation(st.x, 0.82, st.z + 0.27); backM.setMatrixAt(k, mt); });
    g.add(seatM); g.add(backM);
    var legM = new T.InstancedMesh(new T.BoxGeometry(0.5, 0.42, 0.04), TM.gold, seats.length);
    seats.forEach(function (st, k) { mt.makeTranslation(st.x, 0.21, st.z); legM.setMatrixAt(k, mt); }); g.add(legM);
    // the long bar in the back left, with a lit shelf on the side wall
    box(5.6, 1.1, 0.8, TM.bar, -6.6, 0.55, 7.4, g); box(5.8, 0.08, 0.96, TM.top, -6.6, 1.12, 7.4, g); box(5.6, 0.05, 0.04, B(0x7a5cff), -6.6, 0.12, 6.98, g);
    box(0.3, 0.06, 3.4, M.frame, -9.95, 1.5, 8.0, g); box(0.3, 0.06, 3.4, M.frame, -9.95, 2.1, 8.0, g);
    for (var bq = 0; bq < 24; bq++) box(0.12, 0.34, 0.12, B(BOTTLE[bq % BOTTLE.length]), -9.95, (bq % 2 ? 1.7 : 2.3), 6.5 + Math.floor(bq / 2) * 0.27, g);
    // the door, straight across from the stage
    var dr = new T.Group(); dr.position.set(0, 0, 10.05); g.add(dr);
    box(0.14, 2.6, 0.14, M.frame, -1.0, 1.3, 0, dr); box(0.14, 2.6, 0.14, M.frame, 1.0, 1.3, 0, dr); box(2.14, 0.14, 0.14, M.frame, 0, 2.6, 0, dr);
    box(1.86, 2.5, 0.06, M.door, 0, 1.25, 0.03, dr);
    // three chandeliers over the crowd
    [-5.2, 0, 5.2].forEach(function (x) {
      box(0.03, 1.2, 0.03, L(0x222222), x, 5.4, -1.5, g);
      for (var k = 0; k < 10; k++) { var a = k / 10 * Math.PI * 2, b2 = new T.Mesh(new T.SphereGeometry(0.08, 6, 4), B(0xffe6b0)); b2.position.set(x + Math.cos(a) * 0.55, 4.7, -1.5 + Math.sin(a) * 0.55); g.add(b2); }
      var ring = new T.Mesh(new T.TorusGeometry(0.55, 0.03, 6, 20), TM.gold); ring.rotation.x = Math.PI / 2; ring.position.set(x, 4.75, -1.5); g.add(ring);
    });
    // staff: 3 bouncers by the aisles and door, 2 bartenders, a cleaner
    addBouncer('theater', -3, 8.7, Math.PI); addBouncer('theater', 3, 8.7, Math.PI); addBouncer('theater', 1.4, 9.4, Math.PI * 0.95);
    addBartender('theater', -7.8, 8.25); addBartender('theater', -5.4, 8.25);
    addJanitor('theater', 6, 8.6);
    dressStaff('theater');
  }
  if (S.theater) buildTheater();
  var hostFig = person('host'); hostFig.position.set(-0.1, 0, 0.05); stageProps.add(hostFig);

  // the comic on stage: a cardboard cutout of their card art
  var loader = new T.TextureLoader(), texCache = {};
  function artTex(id) { if (!texCache[id]) { texCache[id] = loader.load(HOST.art(id)); } return texCache[id]; }
  var cutout = new T.Group(); cutout.position.set(-0.1, 0, 0); stageProps.add(cutout);
  var cutFace = new T.Mesh(new T.PlaneGeometry(1.25, 1.25), new T.MeshLambertMaterial({ color: 0xffffff })); cutFace.position.y = 1.35; cutout.add(cutFace);
  box(1.31, 1.31, 0.03, L(0x9b7a4e), 0, 1.35, -0.025, cutout);
  box(0.06, 0.75, 0.06, L(0x9b7a4e), 0, 0.37, -0.05, cutout);

  // little floating markers
  function markTex(text, bg, fg) {
    return canvasTex(128, 128, function (g, w) {
      g.fillStyle = bg; g.beginPath(); g.arc(64, 58, 46, 0, 6.29); g.fill(); g.beginPath(); g.moveTo(48, 96); g.lineTo(80, 96); g.lineTo(64, 122); g.fill();
      g.fillStyle = fg || '#fff'; g.font = 'bold ' + (text.length > 2 ? 30 : 64) + 'px Bungee, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 62);
    });
  }
  var MARK = { heckle: markTex('!', '#e5483b'), phone: markTex('!', '#159bbd'), loud: markTex('!', '#e07a10'), woo: markTex('!', '#e0559f'), bomb: markTex('BOMB', '#e5483b'), info: markTex('?', '#3a3542') };
  function sprite(tex, s) { var sp = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); sp.scale.set(s, s, s); sp.renderOrder = 10; return sp; }
  var stageMark = sprite(MARK.bomb, 0.8); stageMark.position.set(-0.1, 2.55, 0); stageMark.visible = false; stageProps.add(stageMark);
  var haTex = canvasTex(128, 64, function (g, w, h) { g.fillStyle = '#ffd34d'; g.font = 'bold 44px Bungee, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('HA!', w / 2, h / 2); });
  var has = []; for (var hi = 0; hi < 8; hi++) { var h = new T.Sprite(new T.SpriteMaterial({ map: haTex, transparent: true, depthTest: false })); h.scale.set(0.7, 0.35, 1); h.visible = false; h.userData.life = 0; scene.add(h); has.push(h); }

  // dice: pops up over whoever the bouncer just rolled for
  var DIE = [null]; [1, 2, 3, 4, 5, 6].forEach(function (v) {
    DIE.push(canvasTex(96, 96, function (g, w) {
      g.fillStyle = '#f7f3ea'; g.strokeStyle = '#111'; g.lineWidth = 4; g.beginPath(); g.roundRect ? g.roundRect(6, 6, 84, 84, 16) : g.rect(6, 6, 84, 84); g.fill(); g.stroke();
      g.fillStyle = v === 1 ? '#e5483b' : '#111';
      var P = { 1: [[48, 48]], 2: [[28, 28], [68, 68]], 3: [[26, 26], [48, 48], [70, 70]], 4: [[28, 28], [68, 28], [28, 68], [68, 68]], 5: [[26, 26], [70, 26], [48, 48], [26, 70], [70, 70]], 6: [[28, 24], [68, 24], [28, 48], [68, 48], [28, 72], [68, 72]] }[v];
      P.forEach(function (q) { g.beginPath(); g.arc(q[0], q[1], v === 1 ? 13 : 9, 0, 6.29); g.fill(); });
    }));
  });
  var dice = []; for (var di = 0; di < 4; di++) { var dsp = sprite(DIE[1], 0.5); dsp.visible = false; scene.add(dsp); dice.push(dsp); }
  function showDice(now) {
    var sp = S.speed || 1, sh = Vs().show, list = sh ? sh.rolls.filter(function (r) { return (now - r.t) / sp < 3.2; }).slice(-4) : [];
    dice.forEach(function (d, i) {
      var r = list[i]; if (!r) { d.visible = false; return; }
      var st0 = p0(r), base = st0;
      function p0(r) { var p = CS.patron(sh, r.pid); if (!p) return { x: OX(), z: -6 }; if (figs[p.id]) return figs[p.id].position; var q = vc().seats[p.seat]; return { x: q.x + OX(), z: q.z }; }
      var age = (now - r.t) / sp, spin = age < 0.7;
      d.visible = true; d.material.map = DIE[spin ? 1 + Math.floor(performance.now() / 70) % 6 : r.v];
      d.position.set(base.x, 2.5 + Math.min(0.3, age * 0.4), base.z);
      var sc = spin ? 0.7 : 0.85 - Math.max(0, age - 2.6) * 1.2; d.scale.set(Math.max(0.01, sc), Math.max(0.01, sc), 1);
    });
  }

  // messes for cleanup
  var messGroup = new T.Group(); scene.add(messGroup);
  var MESS = { cup: function () { var m = new T.Mesh(new T.CylinderGeometry(0.07, 0.05, 0.16, 8), L(0xd23a3a)); m.position.y = 0.08; m.rotation.z = Math.random() < 0.5 ? 1.57 : 0; return m; },
    spill: function () { var m = new T.Mesh(new T.CircleGeometry(0.28, 10), B(0x6b4a1c, { transparent: true, opacity: 0.8 })); m.rotation.x = -Math.PI / 2; m.position.y = 0.012; return m; },
    trash: function () { var m = new T.Mesh(new T.IcosahedronGeometry(0.1, 0), L(0xd8d2c4)); m.position.y = 0.08; return m; },
    napkin: function () { var m = new T.Mesh(new T.PlaneGeometry(0.22, 0.22), L(0xf4f1ea, { side: T.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.y = 0.013; return m; },
    stool: function () { var m = new T.Mesh(new T.CylinderGeometry(0.2, 0.16, 0.8, 10), M.stool); m.rotation.z = Math.PI / 2; m.position.y = 0.2; return m; } };
  var messBuilt = null;
  function buildMesses() {
    while (messGroup.children.length) messGroup.remove(messGroup.children[0]);
    messBuilt = Vs().clean ? Vs().clean.messes : null; messGroup.position.x = OX(); if (!messBuilt) return;
    messBuilt.forEach(function (ms) { var m = MESS[ms.kind](); m.position.x = ms.x; m.position.z = ms.z; m.rotation.y = ms.r; messGroup.add(m); });
  }

  /* ---------- crowd figures follow the simulation ---------- */
  var figs = {};

  /* ---------- your audience guy: audience.glb (head, body, two feet; idle, laugh, walk) ----------
     One model for everybody. Each crowd type gets its shirt tinted to its stand-in color,
     plus a little extra built in code (sash, hat, phone).                                  */
  var AUD = null, shirtMats = {};
  (function () {
    if (!T.GLTFLoader) return;
    var packed = window.CLUB_MODELS && window.CLUB_MODELS.audience;
    function got(gltf) {
      var tpl = gltf.scene; tpl.updateMatrixWorld(true);
      var all = new T.Box3().setFromObject(tpl), torso = null, head = null;
      tpl.traverse(function (o) {
        if (!o.isMesh) return;
        var n = (o.name + ' ' + (o.parent ? o.parent.name : '')).toLowerCase();
        if (/toso|torso|body/.test(n)) torso = torso || o;
        if (/head/.test(n)) head = head || o;
        [].concat(o.material).forEach(function (mt) { if ('metalness' in mt) { mt.metalness = 0; mt.roughness = 0.9; } });
      });
      var tb = torso ? new T.Box3().setFromObject(torso) : all, hb = head ? new T.Box3().setFromObject(head) : all;
      var sc = 1.25 / (all.max.y - all.min.y);                       // a little shorter than the staff
      var clips = {}; gltf.animations.forEach(function (c) { clips[c.name.toLowerCase()] = c; });
      AUD = { tpl: tpl, sc: sc, clips: clips, floorY: -all.min.y * sc, seatY: 0.5 - tb.min.y * sc, torsoTop: tb.max.y * sc, headTop: hb.max.y * sc, torsoMidY: (tb.min.y + tb.max.y) / 2 * sc, torsoFrontZ: tb.max.z * sc };
      // rebuild anyone already standing around as a stand-in
      Object.keys(figs).forEach(function (id) { scene.remove(figs[id]); delete figs[id]; });
    }
    if (packed) {
      var bin = atob(packed), buf = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      new T.GLTFLoader().parse(buf.buffer, '', got, function () {});
    } else new T.GLTFLoader().load(HOST.model('audience'), got, null, function () {});
  })();
  // a range of skin tones, picked at random for each person in the crowd
  var SKINS = [0xf6d3b8, 0xe9b894, 0xd29b70, 0xb97a4f, 0x9a5e3a, 0x7a4528, 0x5a321d, 0x3f2416], skinMats = {};
  function skinFor(i, base) {
    if (!skinMats[i]) { var m = base.clone(); m.color = new T.Color(SKINS[i]); skinMats[i] = m; }
    return skinMats[i];
  }
  function shirtFor(type, base) {
    if (!shirtMats[type]) { var m = base.clone(); m.color = new T.Color(COLORS[type]); shirtMats[type] = m; }
    return shirtMats[type];
  }
  function audienceGuy(type) {
    var g = new T.Group(), inner = AUD.tpl.clone(true), tone = Math.floor(Math.random() * SKINS.length);
    inner.scale.setScalar(AUD.sc);
    var lean = new T.Group(); lean.add(inner); g.add(lean);
    var rest = [];
    inner.traverse(function (o) {
      if (o !== inner) rest.push({ o: o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() });
      if (o.isMesh) o.material = [].concat(o.material).map(function (mt) { return /shirt/i.test(mt.name) ? shirtFor(type, mt) : /skin/i.test(mt.name) ? skinFor(tone, mt) : mt; })[0];
    });
    // extras, in code
    var top = AUD.torsoTop, mid = AUD.torsoMidY, front = AUD.torsoFrontZ;
    if (type === 'bachelorette') { var sash = box(0.5, 0.07, 0.02, B(0xffffff), 0, mid, front + 0.01, lean); sash.rotation.z = 0.7; }
    if (type === 'scout') { box(0.42, 0.03, 0.42, L(0x222222), 0, AUD.headTop + 0.01, 0, lean); box(0.26, 0.13, 0.26, L(0x222222), 0, AUD.headTop + 0.08, 0, lean); }
    var phone = null;
    if (type === 'phone') phone = box(0.09, 0.14, 0.02, B(0x9ff0ff), 0.08, top - 0.02, front + 0.12, lean);
    var mixer = new T.AnimationMixer(inner), acts = {};
    Object.keys(AUD.clips).forEach(function (k) { acts[k] = mixer.clipAction(AUD.clips[k]); });
    var hit = new T.Mesh(new T.BoxGeometry(0.7, 1.4, 0.7), new T.MeshBasicMaterial({ visible: false })); hit.position.y = 0.7; g.add(hit);
    g.userData = { aud: true, lean: lean, inner: inner, mixer: mixer, acts: acts, cur: null, rest: rest, phone: phone, hit: hit, phase: Math.random() * 6.28, mixer0: Math.random() };
    return g;
  }
  function audPlay(u, name, rate) {
    if (!u.acts[name]) name = 'idle';
    if (u.cur !== name) {
      u.mixer.stopAllAction();
      u.rest.forEach(function (r) { r.o.position.copy(r.p); r.o.quaternion.copy(r.q); r.o.scale.copy(r.s); });   // walk moves the feet; put them back
      if (u.acts[name]) { u.acts[name].reset().play(); u.acts[name].time = u.mixer0 * u.acts[name].getClip().duration; }
      u.cur = name;
    }
    u.rate = rate || 1;
  }
  var DOORS = { club: { x: 0, z: 7.4 }, theater: { x: 0, z: 9.4 } };
  function seatPos(i) { return vc().seats[i]; }
  function pathFor(p) {
    var s = seatPos(p.seat), D = DOORS[VK()], a = s.aisle || 0;
    if (VK() === 'theater') return [D, { x: a, z: 8.2 }, { x: a, z: s.z }, { x: s.x, z: s.z }];
    return [D, { x: 0, z: s.z }, { x: s.x, z: s.z }];
  }
  function along(path, f) {
    var segs = [], tot = 0, i;
    for (i = 1; i < path.length; i++) { var d = Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z); segs.push(d); tot += d; }
    var want = f * tot;
    for (i = 0; i < segs.length; i++) { if (want <= segs[i] || i === segs.length - 1) { var k = segs[i] ? Math.min(1, want / segs[i]) : 1; return { x: path[i].x + (path[i + 1].x - path[i].x) * k, z: path[i].z + (path[i + 1].z - path[i].z) * k, dx: path[i + 1].x - path[i].x, dz: path[i + 1].z - path[i].z }; } want -= segs[i]; }
    return path[path.length - 1];
  }
  function syncCrowd(now, dt) {
    var sh = Vs().show, seen = {};
    if (sh) sh.crowd.forEach(function (p) {
      if (p.state === 'out' || p.state === 'gone') return;
      seen[p.id] = 1;
      var g = figs[p.id];
      if (!g) { g = figs[p.id] = AUD ? audienceGuy(p.type) : person(p.type); g.userData.pid = p.id; scene.add(g); }
      var e = now - p.stateT, pos, walking = false;
      if (p.state === 'walking') { pos = along(pathFor(p), Math.min(1, e / 8)); walking = true; }
      else if (p.state === 'leaving') { pos = along(pathFor(p).slice().reverse(), Math.min(1, e / 10)); walking = true; }
      else pos = seatPos(p.seat);
      g.position.x = pos.x + OX(); g.position.z = pos.z;
      var u = g.userData; u.phase += dt * (walking ? 9 : 3);
      if (u.aud) {
        var laughA = Math.max(0, sh.L - 0.4) * (p.type === 'bachelorette' ? 1.6 : 1);
        var is0 = p.issue ? sh.issues.filter(function (x) { return x.id === p.issue; })[0] : null;
        if (walking) { g.rotation.y = Math.atan2(pos.dx || 0, pos.dz || 1); g.position.y = AUD.floorY; u.lean.rotation.x = 0; audPlay(u, 'walk', 1); }
        else {
          g.rotation.y = Math.PI; g.position.y = AUD.seatY;
          if (is0 && (is0.kind === 'heckle' || is0.kind === 'loud' || is0.kind === 'woo')) { audPlay(u, 'laugh', 1.8); u.lean.rotation.x = 0.25 + Math.abs(Math.sin(u.phase * 3)) * 0.12; }   // yelling: lean in and bounce
          else if (laughA > 0) { audPlay(u, 'laugh', 0.8 + Math.min(1.2, laughA)); u.lean.rotation.x = -0.08; }
          else { audPlay(u, 'idle', 1); u.lean.rotation.x = p.mood < 30 ? 0.3 : 0; }   // bored people slump
        }
        if (u.phone) u.phone.visible = !walking;
        u.mixer.update(dt * u.rate);
      } else {
      sit(g, !walking);
      if (walking) { g.rotation.y = Math.atan2(pos.dx || 0, pos.dz || 1); u.body.position.y = Math.abs(Math.sin(u.phase)) * 0.06; u.legs.rotation.x = Math.sin(u.phase) * 0.15; }
      else {
        g.rotation.y = Math.PI;
        var laugh = Math.max(0, sh.L - 0.4) * (p.type === 'bachelorette' ? 1.6 : 1);
        u.body.position.y = laugh > 0 ? Math.abs(Math.sin(u.phase * 2.4)) * Math.min(0.14, laugh * 0.1) : 0;
        u.hips.rotation.x = p.mood < 30 ? 0.18 : 0;                  // bored people slump
      }
      if (u.phone) u.phone.visible = p.issue != null || p.type === 'phone';
      }
      // issue marker
      var is = p.issue ? sh.issues.filter(function (x) { return x.id === p.issue; })[0] : null;
      if (is) {
        if (!u.mark) { u.mark = sprite(MARK[is.kind], 0.55); u.mark.position.y = u.aud ? AUD.headTop + 0.45 - (walking ? 0 : AUD.seatY - AUD.floorY) * 0 : 2.15; g.add(u.mark); }
        u.mark.material.map = MARK[is.kind]; u.mark.visible = true;
        var pulse = 1 + Math.sin(performance.now() / 160) * 0.12; u.mark.scale.set(0.55 * pulse, 0.55 * pulse, 1);
      } else if (u.mark) u.mark.visible = false;
    });
    Object.keys(figs).forEach(function (id) { if (!seen[id]) { scene.remove(figs[id]); delete figs[id]; } });
  }

  var lastHa = 0;
  function laughs(dt) {
    var sh = Vs().show;
    if (sh && sh.L > 1.0 && performance.now() - lastHa > 260) {
      var room = CS.seated(sh); if (room.length) {
        var p = room[Math.floor(Math.random() * room.length)], h = has.filter(function (x) { return !x.visible; })[0], s = seatPos(p.seat);
        if (h) { h.visible = true; h.userData.life = 1; h.position.set(s.x + OX(), 1.9, s.z); lastHa = performance.now(); }
      }
    }
    has.forEach(function (h) { if (!h.visible) return; h.userData.life -= dt * 0.9; h.position.y += dt * 0.6; h.material.opacity = Math.max(0, h.userData.life); if (h.userData.life <= 0) h.visible = false; });
  }

  function syncStage(now) {
    var sh = Vs().show;
    var perf = sh ? CS.performer(sh) : null;
    var onComic = perf && !perf.isBreak;          // the opener's cutout stays up while they host
    cutout.visible = !!onComic; hostFig.visible = false;
    if (onComic) { var tex = artTex(perf.id); if (cutFace.material.map !== tex) { cutFace.material.map = tex; cutFace.material.needsUpdate = true; } cutout.rotation.y = Math.sin(performance.now() / 900) * 0.06; }
    if (hostFig.visible) { hostFig.rotation.y = 0; hostFig.userData.body.position.y = Math.abs(Math.sin(performance.now() / 300)) * 0.03; }
    stageMark.visible = !!(sh && sh.issues.some(function (x) { return x.kind === 'bomb'; }));
    if (stageMark.visible) { var q = 0.8 + Math.sin(performance.now() / 160) * 0.08; stageMark.scale.set(q, q, 1); }
    var lit = Vs().phase === 'show';
    var v = sh ? sh.vibe : 50;
    stageLight.intensity = lit ? 1.0 + v / 60 : 0.35; cone.material.opacity = lit ? 0.04 + v / 1500 : 0.01; pool.material.opacity = lit ? 1 : 0.25;
    stageLight.color.setHSL(lit ? 0.05 + v / 900 : 0.6, 0.8, 0.62);
    // cleanup: janitor works through the messes
    var cl = Vs().phase === 'clean' && Vs().clean;
    if (cl && messBuilt !== Vs().clean.messes) buildMesses();
    if (!cl && messGroup.children.length) { while (messGroup.children.length) messGroup.remove(messGroup.children[0]); messBuilt = null; }
    var J = STAFF[VK()].janitor, janitor = J.fig;
    janitor.visible = !!cl;
    if (cl) {
      var n = messGroup.children.length, f = (Vs().clean.t + Vs().acc) / vc().cleanLen, done = Math.floor(n * f);
      messGroup.children.forEach(function (m, i) { m.visible = i >= done; });
      var tgt = messGroup.children[Math.min(n - 1, done)] || { position: { x: J.home.x - messGroup.position.x, z: J.home.z } };
      var dx = tgt.position.x + messGroup.position.x - janitor.position.x, dz = tgt.position.z + 0.4 - janitor.position.z, d = Math.hypot(dx, dz);
      var moving = d > 0.05, tnow = performance.now() / 1000;
      if (moving) { var stp = Math.min(d, 0.05 * Math.max(1, S.speed)); janitor.position.x += dx / d * stp; janitor.position.z += dz / d * stp; var want = Math.atan2(dx, dz), dr = Math.atan2(Math.sin(want - janitor.rotation.y), Math.cos(want - janitor.rotation.y)); janitor.rotation.y += dr * 0.15; }
      var bot = janitor.userData.rig;
      if (bot) {
        // the robot has no animations: it glides with a little wobble, and scrubs side to side over each mess
        bot.root.parent.rotation.z = moving ? Math.sin(tnow * 7) * 0.035 : 0;
        bot.root.parent.rotation.y = moving ? 0 : Math.sin(tnow * 9) * 0.28;
        bot.root.parent.position.y = moving ? Math.abs(Math.sin(tnow * 14)) * 0.015 : Math.abs(Math.sin(tnow * 18)) * 0.02;
      } else janitor.userData.body.position.y = Math.abs(Math.sin(performance.now() / 140)) * 0.04;
    } else janitor.position.set(J.home.x, 0, J.home.z);
    // the other venue's cleaner stays out of sight
    Object.keys(STAFF).forEach(function (k) { if (k !== VK() && STAFF[k].janitor) STAFF[k].janitor.fig.visible = false; });
  }

  /* ---------- staff: bouncers walk to trouble, bartenders sell the special ---------- */
  var lastSpecial = -1, nextWave = 0;
  function troubleSpots() {
    var sh = Vs().show; if (!sh) return [];
    var list = sh.issues.filter(function (x) { return x.kind === 'heckle' || x.kind === 'phone' || x.kind === 'loud'; });
    list.sort(function (a, b) { return a.deadline - b.deadline; });
    var ox = OX();
    return list.map(function (is) {
      var p = CS.patron(sh, is.pid); if (!p) return null;
      var st = vc().seats[p.seat], ax = (st.aisle || 0) + (st.x < (st.aisle || 0) ? -0.05 : 0.05);
      return { x: ax + ox, z: st.z, fx: st.x + ox, fz: st.z, aisle: (st.aisle || 0) + ox };   // stand in the aisle at their row
    }).filter(Boolean);
  }
  function walkBouncer(b, tgt, dt) {
    var f = b.fig, p = f.position, home = !tgt, t = tgt || b.post;
    var aisle = tgt ? tgt.aisle : null;
    // walk the aisles: get into the aisle first, then up or down it
    var wx = t.x, wz = t.z;
    if (!home && Math.abs(p.x - aisle) > 0.3 && Math.abs(p.z - wz) > 0.3) { wx = aisle; wz = p.z; }
    var dx = wx - p.x, dz = wz - p.z, d = Math.hypot(dx, dz), sp = 2.4 * Math.min(4, S.speed || 1) * dt, walking = d > 0.06;
    if (walking) { var k = Math.min(1, sp / d); p.x += dx * k; p.z += dz * k; f.rotation.y = Math.atan2(dx, dz); }
    else if (!home) f.rotation.y = Math.atan2(t.fx - p.x, t.fz - p.z);
    else f.rotation.y += (b.rot - f.rotation.y) * Math.min(1, dt * 4);
    var rb = f.userData.rig;
    if (rb) { play(rb, walking && rb.acts.walk ? 'walk' : 'idle'); rb.mixer.update(dt); }
    else { var u = f.userData; u.phase += dt * 9; u.body.position.y = walking ? Math.abs(Math.sin(u.phase)) * 0.05 : 0; u.legs.rotation.x = walking ? Math.sin(u.phase) * 0.25 : 0; }
  }
  function staff(dt) {
    var st = STAFF[VK()], spots = troubleSpots(), free = st.bouncers.slice(), plan = [];
    // each problem gets the closest free bouncer, earliest problems first
    spots.forEach(function (t) {
      if (!free.length) return;
      free.sort(function (a, b) { return Math.hypot(a.fig.position.x - t.x, a.fig.position.z - t.z) - Math.hypot(b.fig.position.x - t.x, b.fig.position.z - t.z); });
      plan.push([free.shift(), t]);
    });
    plan.forEach(function (x) { walkBouncer(x[0], x[1], dt); });
    free.forEach(function (b) { walkBouncer(b, null, dt); });
    // bartenders: wave the drink special in, then back to wiping the bar
    var sh = Vs().show, live = sh && sh.t < sh.special.until, wave = false;
    if (sh && sh.special.until !== lastSpecial && live) { lastSpecial = sh.special.until; nextWave = 0; }
    if (live && performance.now() > nextWave) { wave = true; nextWave = performance.now() + Math.max(6000, 20000 / (S.speed || 1)); }
    st.bartenders.forEach(function (bt) {
      var rt = bt.fig.userData.rig;
      if (rt) {
        if (wave && rt.acts.special) { rt.acts.special.reset(); play(rt, 'special'); rt.cur = 'special'; }
        if (rt.cur === 'special' && rt.acts.special && rt.acts.special.time >= rt.acts.special.getClip().duration - 0.3) play(rt, 'idle', 0.4);
        if (!live && rt.cur === 'special') play(rt, 'idle', 0.4);
        rt.mixer.update(dt);
      } else bt.fig.userData.body.position.y = live ? Math.abs(Math.sin(performance.now() / 160)) * 0.08 : 0;
    });
  }

  /* ---------- tapping things in the room ---------- */
  var ray = new T.Raycaster(), ndc = new T.Vector2();
  stage3d.addEventListener('dblclick', resetView);
  stage3d.addEventListener('click', function (e) {
    if (dragged > 8) return;                      // that was a drag, not a tap
    if (!Vs().show) return;
    var r = stage3d.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    var hits = ray.intersectObjects(Object.keys(figs).map(function (k) { return figs[k].userData.hit; }).concat([cutFace]), false);
    if (!hits.length) return;
    var o = hits[0].object;
    if (o === cutFace) { toast(CS.performer(Vs().show).name + ' is on stage.'); return; }
    var g = o.parent, p = CS.patron(Vs().show, g.userData.pid); if (!p) return;
    openPersonSheet(p);
  });

  /* =========================== SCREENS =========================== */
  var panel = $('#panel'), sheet = $('#sheet'), toastEl = $('#toast');
  var toastT = 0;
  function toast(text) { toastEl.textContent = text; toastEl.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { toastEl.hidden = true; }, 2600); }
  function rarityName(r) { return { openmic: 'Open Mic', feature: 'Feature', headliner: 'Headliner', legend: 'Legend' }[r] || r; }
  function moodWord(v) { return v < 25 ? 'Dead' : v < 40 ? 'Cold' : v < 55 ? 'Warm' : v < 70 ? 'Hot' : 'Killing'; }

  function header() {
    var C = CL();
    $('#lvl').innerHTML = 'Level ' + C.level + ' <i>' + CS.LEVELS[C.level - 1] + '</i><span class="pips">' + (C.level < 4 ? '<b class="' + (C.progress >= 1 ? 'on' : '') + '"></b><b></b>' : '') + '</span>';
    $('#cash').textContent = '$' + S.cash.toLocaleString();
    $('#tix').textContent = HOST.tickets();
    var sb = $('#speedBtn'); if (sb) sb.textContent = (S.speed || 1) + '×';
  }

  /* ----- booking (also shown during cleanup) ----- */
  var ROLE_SETS = {
    club: [['opener', 'Opener + host', '2 + 2 min'], ['middle', 'Middle', '3 min'], ['headliner', 'Headliner', '4 min']],
    theater: [['opener', 'Opener + host', '4 + 3 min'], ['feature1', 'Feature', '5 min'], ['feature2', 'Feature', '5 min'], ['feature3', 'Feature', '5 min'], ['headliner', 'Headliner', '7½ min']]
  };
  function ROLES_() { return ROLE_SETS[VK()]; }
  function cleanLineup() { ROLES_().forEach(function (r) { var c = COMICS[Vs().lineup[r[0]]]; if (c && !CS.canBookAt(S, c, VN)) Vs().lineup[r[0]] = null; }); }
  function bookingHTML(cleaning) {
    cleanLineup();
    var fees = CS.feesFor(Vs(), COMICS), ready = ROLES_().every(function (r) { return Vs().lineup[r[0]]; });
    var left = cleaning ? (vc().cleanLen - Vs().clean.t - Vs().acc) / (S.speed || 1) : 0;
    var html = '';
    if (cleaning) html += '<div class="clean"><div class="clean-top"><b>Cleaning up</b><span class="clock" id="cleanClock">' + mmss(left) + '</span></div><div class="bar"><i id="cleanBar" style="width:' + (Vs().clean.t / vc().cleanLen * 100) + '%"></i></div><p>Doors open again when the room is clean. Book your next lineup while you wait.</p></div>';
    var C = CL(), gm = VK() === 'club' && Vs().gm, G = gm ? CS.curGM(Vs()) : null;
    if (gm && !G) {
      html += '<div class="gm needs"><div class="gm-top"><b>This club needs a general manager</b></div>' +
        '<p>Every club needs a GM to open the doors. Nobody is running this one, so it stays dark until you put someone in charge.</p>' +
        '<button class="go" id="gmPick">Pick a GM</button></div>';
    } else if (gm) {
      var today = CS.gmShowsToday(Vs()), gl = (Vs().gmLog || []).slice().reverse().slice(0, 4);
      html += '<div class="gm"><div class="gm-top"><b>Your general manager runs ' + (VN === 'club' ? 'the club' : 'this club') + '</b><span>' + today + ' of ' + G.perDay + ' shows today</span></div>' +
        '<button class="gm-now" id="gmPick">' + gmArt(G) + '<span class="gm-now-txt"><b>' + esc(G.name) + '</b><span>Room +' + G.room + ' · keeps ' + Math.round(G.cut * 100) + '% · ' + G.perDay + ' shows a day</span><em>' + esc(G.perkText) + '</em></span><span class="gm-swap">Change</span></button>' +
        '<p>They open the doors whenever the room is clean, using the lineup and house rules below. If one of your comics is busy at another venue, they book the best free comic instead. GM shows pay club cash, not Drink Tickets.</p>' +
        (gl.length ? '<ol class="gmlog">' + gl.map(function (x) { var st = ''; for (var i = 0; i < 5; i++) st += i < x.stars ? '★' : '☆'; return '<li><span class="st">' + st + '</span><span>' + esc(x.lineup.join(', ')) + '</span><b>' + (x.net >= 0 ? '+$' : '−$') + Math.abs(x.net) + '</b></li>'; }).join('') + '</ol>' : '') + '</div>';
    }
    if (VK() === 'theater') {
      html += '<h2>Tonight at the theater</h2><p class="hint">30-minute shows, five comics, about 70 people. Your opener hosts. Any comic can play the theater, but a comic booked at the club can\'t play here at the same time. Fees are higher here.</p>';
    } else {
      var capNote = C.level >= CS.levelCap(C) && C.level < 4 ? ' Your room is a ' + CS.TIERS[CS.tierOf(C)].name + ': fix it up in the shop to book ' + CS.LEVELS[C.level] + ' comics.' : '';
      html += '<h2>' + (gm ? 'The GM\'s lineup' : 'Tonight\'s lineup') + '</h2><p class="hint">Your opener also hosts: they open the night, bring up each act and close the show.' + capNote + ' You can book ' + CS.LEVELS.slice(0, C.level).join(', ') + ' comics at level ' + C.level + '.' + (C.level < 4 ? ' Two 4-star nights moves you up. A 1 or 2-star night drops you a level.' : '') + '</p>';
    }
    html += '<div class="slots">' + ROLES_().map(function (r) {
      var c = COMICS[Vs().lineup[r[0]]];
      return '<button class="slot' + (c ? ' set r-' + c.rarity : '') + '" data-role="' + r[0] + '">' +
        '<span class="slot-role">' + r[1] + ' <em>' + r[2] + '</em></span>' +
        (c ? '<img src="' + esc(HOST.art(c.id)) + '" alt=""><b>' + esc(c.name) + '</b><span class="stats"><i class="p">' + c.punch + '</i><i class="n">' + c.nerve + '</i></span><span class="fee">' + (CS.fee(c, Vs()) ? '$' + CS.fee(c, Vs()).toLocaleString() : 'Free') + '</span>'
           : '<span class="slot-empty">+</span><b>Pick a comic</b>') + '</button>';
    }).join('') + '</div>';
    html += '<h2>House rules</h2><p class="hint">What your staff does when nobody steps in.</p><div class="rules">' +
      seg('bouncer', 'Bouncer', [['chill', 'Chill'], ['normal', 'One warning'], ['strict', 'Strict']]) +
      '<p class="hint dice">The bouncer settles every problem with a dice roll. <b>Chill</b> talks people down on a 4 or better and never kicks anyone out. <b>One warning</b> warns on a 3+, then bounces repeat offenders. <b>Strict</b> bounces on a 2+. Bouncing calms things fast but makes the room tense, and a 1 can turn it into a scene.</p>' +
      seg('bump', 'Comic bombing', [['never', 'Let them ride'], ['fast', 'Bump them']]) +
      tog('comp', 'Comp a round when the room goes cold') + tog('long', 'Let comics go long when they\'re killing') + '</div>';
    if (!gm) html += '<button class="go" id="start"' + (!ready || cleaning || S.cash < fees ? ' disabled' : '') + '>' +
      (cleaning ? 'Doors open in ' + mmss(left) : !ready ? 'Book ' + (VK() === 'theater' ? 'five' : 'three') + ' comics' : S.cash < fees ? 'Not enough cash for these fees' : 'Open the doors' + (fees ? ' · $' + fees.toLocaleString() + ' in fees' : '')) + '</button>';
    else if (G) html += '<p class="hint gm-note">' + (cleaning ? 'The GM opens the doors again in <b id="gmClock">' + mmss(left) + '</b>.' : CS.gmShowsToday(Vs()) >= G.perDay ? 'That\'s all the shows the GM runs today. The club opens again tomorrow.' : 'The GM will open the doors in a moment.') + '</p>';
    html += '<button class="shop" id="shopBtn"><b>Upgrades and shop</b><span>$' + S.cash.toLocaleString() + ' to spend</span></button>';
    html += legend();
    return html;
  }
  function seg(key, label, opts) { return '<div class="rule"><span>' + label + '</span><div class="seg" data-rule="' + key + '">' + opts.map(function (o) { return '<button data-v="' + o[0] + '" class="' + (Vs().rules[key] === o[0] ? 'on' : '') + '">' + o[1] + '</button>'; }).join('') + '</div></div>'; }
  function tog(key, label) { return '<label class="rule tog"><span>' + label + '</span><input type="checkbox" id="rule-' + key + '" data-tog="' + key + '"' + (Vs().rules[key] ? ' checked' : '') + '><i></i></label>'; }
  function legend() {
    var L2 = [['regular', 'Regular'], ['heckler', 'Heckler'], ['bachelorette', 'Bachelorette'], ['phone', 'Phone guy'], ['drunk', 'Drunk regular'], ['date', 'Date night'], ['scout', 'Industry scout'], ['bartender', 'Bartender'], ['bouncer', 'Bouncer'], ['janitor', 'Cleaner']];
    return '<details class="legend"><summary>Who\'s who in the room</summary><div>' + L2.map(function (x) { return '<span><i style="background:#' + COLORS[x[0]].toString(16).padStart(6, '0') + '"></i>' + x[1] + '</span>'; }).join('') + '</div></details>';
  }
  function wireBooking() {
    panel.querySelectorAll('.slot').forEach(function (b) { b.onclick = function () { pickComic(b.getAttribute('data-role')); }; });
    panel.querySelectorAll('.seg').forEach(function (sg) { sg.querySelectorAll('button').forEach(function (b) { b.onclick = function () { Vs().rules[sg.getAttribute('data-rule')] = b.getAttribute('data-v'); save(); render(); }; }); });
    panel.querySelectorAll('[data-tog]').forEach(function (i) { i.onchange = function () { Vs().rules[i.getAttribute('data-tog')] = i.checked; save(); }; });
    var sb = $('#shopBtn'); if (sb) sb.onclick = openShop;
    var gp = $('#gmPick'); if (gp) gp.onclick = openGMs;
    var st = $('#start'); if (st) st.onclick = function () { if (st.disabled) return; startHere(); Vs().lastSeen = 0; save(); render(); };
  }
  function pickComic(role) {
    var used = {}; ROLES_().forEach(function (r) { if (r[0] !== role && Vs().lineup[r[0]]) used[Vs().lineup[r[0]]] = 1; });
    var list = HOST.comics().slice().sort(function (a, b) { return (CS.RANK[a.rarity] - CS.RANK[b.rarity]) || (b.punch + b.nerve - a.punch - a.nerve); });
    sheet.innerHTML = '<div class="sheet-card"><div class="sheet-head"><b>Book your ' + (role === 'opener' ? 'opener and host' : (CS.ROLE_NAMES[role] || role).toLowerCase()) + '</b><button class="x" aria-label="Close">×</button></div>' +
      '<p class="hint">Punch makes the room laugh. Nerve handles hecklers and cold rooms.</p><div class="picker">' +
      list.map(function (c) {
        var busy = CS.busyAt(S, c.id, VN), lock = !busy && !CS.canBookAt(S, c, VN), taken = used[c.id];
        return '<button class="pick r-' + c.rarity + (lock || taken || busy ? ' off' : '') + '" data-id="' + esc(c.id) + '"' + (lock || taken || busy ? ' disabled' : '') + '>' +
          '<img src="' + esc(HOST.art(c.id)) + '" alt=""><b>' + esc(c.name) + '</b><span class="rar">' + rarityName(c.rarity) + '</span>' +
          '<span class="stats"><i class="p">' + c.punch + '</i><i class="n">' + c.nerve + '</i></span>' +
          '<span class="fee">' + (busy ? busyLabel(busy) : lock ? 'Level ' + (CS.RANK[c.rarity] + 1) : taken ? 'Booked' : CS.fee(c, Vs()) ? '$' + CS.fee(c, Vs()).toLocaleString() : 'Free') + '</span></button>';
      }).join('') + '</div></div>';
    sheet.hidden = false;
    sheet.querySelector('.x').onclick = closeSheet;
    sheet.querySelectorAll('.pick').forEach(function (b) { b.onclick = function () { Vs().lineup[role] = b.getAttribute('data-id'); save(); closeSheet(); render(); }; });
  }
  /* ----- upgrades + shop ----- */
  function pips(l, max) { var h = ''; for (var i = 0; i < max; i++) h += '<b class="' + (i < l ? 'on' : '') + '"></b>'; return '<span class="lvlpips">' + h + '</span>'; }
  var theaterConfirm = false;
  var townConfirm = false;
  function townCard() {
    if (!S.theater) return '';
    var n = (S.towns || []).length; if (n >= CS.MAX_TOWNS) return '';
    var spare = CS.freeGM(S), ok = S.cash >= CS.TOWN_PRICE;
    return '<div class="theater-card town-card"><span class="eyebrow">Expand · ' + (n + 1) + ' of ' + CS.MAX_TOWNS + '</span><b>Open an out-of-town club</b>' +
      '<p>A new Cold Start club in another town. It starts as a dive bar at Open Mic level, with its own decor and upgrades to buy. Every club needs its own general manager. ' +
      (spare ? spare.name + ' is free and can take it.' : 'All your GMs are busy, so you\'ll need to hire another one for it.') + '</p>' +
      (townConfirm ? '<div class="row2"><button id="twYes" class="gold">Open it · $' + CS.TOWN_PRICE.toLocaleString() + '</button><button id="twNo" class="plain">Not yet</button></div>'
        : '<button id="twBuy" class="gold"' + (ok ? '' : ' disabled') + '>' + (ok ? 'Open a club · $' + CS.TOWN_PRICE.toLocaleString() : '$' + CS.TOWN_PRICE.toLocaleString() + ' (you have $' + S.cash.toLocaleString() + ')') + '</button>') + '</div>';
  }
  function wireTown(again) {
    var a = $('#twBuy'); if (a) a.onclick = function () { if (CS.canBuyTown(S)) { townConfirm = true; again(); } };
    var b = $('#twNo'); if (b) b.onclick = function () { townConfirm = false; again(); };
    var c = $('#twYes'); if (c) c.onclick = function () {
      townConfirm = false; var C = CS.buyTown(S); if (!C) return;
      save(); closeSheet(); setVenue(C.key); updateNav(true);
      toast(C.gmId ? 'You opened the ' + C.name + '! ' + CS.gmById(C.gmId).name + ' is running it.' : 'You opened the ' + C.name + '! Pick a GM to open the doors.');
      if (!C.gmId) openGMs();
    };
  }
  function theaterCard() {
    if (S.theater) return '';
    var okTier = CS.tierOf(S) >= 3, okLvl = S.level >= 4, okCash = S.cash >= CS.THEATER_PRICE;
    function row(ok, txt) { return '<li class="' + (ok ? 'ok' : '') + '"><i>' + (ok ? '✓' : '') + '</i>' + txt + '</li>'; }
    return '<div class="theater-card"><span class="eyebrow">The big one</span><b>The Cold Start Theater</b>' +
      '<p>30-minute shows with five comics, about 70 seats, 3 bouncers and 2 bartenders. Your club keeps running under a general manager, who keeps ' + Math.round(CS.GM_CUT * 100) + '% of its door and bar.</p>' +
      '<ul class="reqs">' + row(okTier, 'Your club is a Premium club') + row(okLvl, 'Booking level 4 (Legend)') + row(okCash, '$' + CS.THEATER_PRICE.toLocaleString() + ' (you have $' + S.cash.toLocaleString() + ')') + '</ul>' +
      (theaterConfirm ? '<p class="hint">Spend $' + CS.THEATER_PRICE.toLocaleString() + ' and hand the club to a general manager?</p><div class="row2"><button id="thYes" class="gold">Buy the theater</button><button id="thNo" class="plain">Not yet</button></div>'
        : '<button id="thBuy" class="gold"' + (CS.canBuyTheater(S) ? '' : ' disabled') + '>' + (CS.canBuyTheater(S) ? 'Buy the theater · $' + CS.THEATER_PRICE.toLocaleString() : 'Not yet') + '</button>') + '</div>';
  }
  function openShop() {
    if (VK() === 'theater') return openTheaterShop();
    var C = CL();
    var html = '<div class="sheet-card"><div class="sheet-head"><b>' + (VN === 'club' ? 'Upgrades and shop' : esc(C.name) + ' shop') + ' <small>$' + S.cash.toLocaleString() + '</small></b><button class="x" aria-label="Close">×</button></div>' +
      (VN === 'club' ? theaterCard() : '') + townCard() +
      '<p class="hint">Club cash comes from the door and the bar. Upgrades last forever.</p><div class="upgs">';
    CS.UPGRADES.forEach(function (u) {
      var l = CS.upg(C, u.id), cost = CS.upgradeCost(C, u.id), maxed = cost == null;
      html += '<div class="upg"><div class="upg-top"><b>' + u.name + '</b>' + pips(l, u.max) + '</div>' +
        '<p>' + (l ? '<span class="now-has">Now: ' + u.desc[l - 1] + '</span>' : '') + (maxed ? '' : '<span>' + (l ? 'Next: ' : '') + u.desc[l] + '</span>') + (u.note && l < u.max ? '<em>' + u.note + '</em>' : '') + '</p>' +
        (maxed ? '<button disabled>Maxed out</button>' : '<button data-up="' + u.id + '"' + (S.cash < cost ? ' disabled' : '') + '>Buy $' + cost.toLocaleString() + '</button>') + '</div>';
    });
    var pr = CS.prestige(C), tier = CS.tierOf(C), next = CS.TIERS[tier + 1];
    html += '</div><h2>Make it a premium club</h2><div class="prest"><div class="prest-top"><b>' + CS.TIERS[tier].name + '</b><span>Prestige ' + pr + '</span></div>' +
      '<div class="bar"><i style="width:' + Math.min(100, pr / 10 * 100) + '%"></i></div>' +
      '<p class="hint">' + (next ? 'Reach ' + next.at + ' prestige to become a <b>' + next.name + '</b> and book ' + CS.LEVELS[tier + 1] + ' comics. Each decor upgrade is 1 prestige.' : 'Top of the ladder. Every comic will play here.') + '</p></div><div class="upgs">';
    CS.DECOR.forEach(function (dd) {
      var l = CS.decorLvl(C, dd.id), cost = CS.decorCost(C, dd.id), maxed = cost == null;
      html += '<div class="upg"><div class="upg-top"><b>' + dd.name + '</b>' + pips(l, dd.costs.length) + '</div>' +
        '<p>' + (l ? '<span class="now-has">Now: ' + dd.looks[l - 1] + '</span>' : '') + (maxed ? '' : '<span>' + (l ? 'Next: ' : '') + dd.looks[l] + '</span>') + '</p>' +
        (maxed ? '<button disabled>Done</button>' : '<button data-dec="' + dd.id + '"' + (S.cash < cost ? ' disabled' : '') + '>Buy $' + cost.toLocaleString() + '</button>') + '</div>';
    });
    html += '</div><h2>One-time</h2><div class="upgs">' +
      '<div class="upg"><div class="upg-top"><b>Flyers</b></div><p><span>About 4 extra people at the door for your next show.</span></p>' +
        (C.flyers ? '<button disabled>Ready for next show</button>' : '<button id="buyFly"' + (S.cash < CS.FLYERS ? ' disabled' : '') + '>Buy $' + CS.FLYERS + '</button>') + '</div>' +
      '<div class="upg"><div class="upg-top"><b>Cash for Drink Tickets</b></div><p><span>$' + CS.EXCHANGE.cash + ' of club cash for ' + CS.EXCHANGE.tickets + ' Drink Tickets for the rest of the killdroid.</span><em>' + CS.exchangesLeft(S) + ' of ' + CS.EXCHANGE.perDay + ' left today.</em></p>' +
        '<button id="buyEx"' + (CS.exchangesLeft(S) <= 0 || S.cash < CS.EXCHANGE.cash ? ' disabled' : '') + '>Trade $' + CS.EXCHANGE.cash + '</button></div>' +
      '</div>' + (Vs().phase === 'show' ? '<p class="hint">You can shop after the show.</p>' : '') + '</div>';
    sheet.innerHTML = html; sheet.hidden = false;
    sheet.querySelector('.x').onclick = function () { closeSheet(); render(); };
    sheet.querySelectorAll('[data-up]').forEach(function (b) { b.onclick = function () { var id = b.getAttribute('data-up'); if (money(C, function () { return CS.buyUpgrade(C, id); })) { save(); showChairs(); header(); toast(CS.UPGRADES.filter(function (u) { return u.id === id; })[0].name + ' upgraded'); openShop(); } }; });
    sheet.querySelectorAll('[data-dec]').forEach(function (b) { b.onclick = function () {
      var id = b.getAttribute('data-dec'), before = CS.tierOf(C);
      if (money(C, function () { return CS.buyDecor(C, id); })) {
        save(); applyDecor(); header();
        if (C.leveledByDecor) { C.leveledByDecor = false; save(); toast('The room looks the part. Booking level up: ' + CS.LEVELS[C.level - 1] + ' comics!'); }
        else if (CS.tierOf(C) > before) toast((VN === 'club' ? 'Your club' : 'The ' + C.name) + ' is now a ' + CS.TIERS[CS.tierOf(C)].name + '!');
        else toast('Looking good');
        openShop();
      } }; });
    var tb = $('#thBuy'); if (tb) tb.onclick = function () { if (CS.canBuyTheater(S)) { theaterConfirm = true; openShop(); } };
    var tn = $('#thNo'); if (tn) tn.onclick = function () { theaterConfirm = false; openShop(); };
    var ty = $('#thYes'); if (ty) ty.onclick = function () {
      theaterConfirm = false;
      if (CS.buyTheater(S)) { buildTheater(); save(); closeSheet(); setVenue('theater'); toast('You own the Cold Start Theater! Your GM has the club.'); }
    };
    wireTown(openShop);
    var bf = $('#buyFly'); if (bf) bf.onclick = function () { if (money(C, function () { return CS.buyFlyers(C); })) { save(); header(); toast('Flyers are up around town'); openShop(); } };
    var be = $('#buyEx'); if (be) be.onclick = function () { var n = CS.exchange(S); if (n) { (HOST.buyTickets || HOST.payTickets)(n, 'Cold Start Comedy Club'); save(); header(); toast('+' + n + ' Drink Tickets'); openShop(); } };
  }
  /* ----- GM cards ----- */
  function gmArt(G) {
    // your art goes in art/<id>.jpg; until then, a placeholder with their initials
    var ini = G.name.replace(/^The /, '').split(' ').map(function (w) { return w[0]; }).join('').slice(0, 2);
    return '<span class="gm-art r-' + G.rarity + '"><img src="' + esc(HOST.art(G.id)) + '" alt="" onerror="this.remove()"><i>' + esc(ini) + '</i></span>';
  }
  function openGMs() {
    var key = VK() === 'club' ? VN : 'club', C = CS.stateFor(S, key) || S, cur = CS.curGM(C), many = (S.towns || []).length > 0;
    var html = '<div class="sheet-card"><div class="sheet-head"><b>General managers <small>$' + S.cash.toLocaleString() + '</small></b><button class="x" aria-label="Close">×</button></div>' +
      (many ? '<p class="gm-for">Picking for: <b>' + esc(key === 'club' ? 'Cold Start Comedy Club' : C.name) + '</b></p>' : '') +
      '<p class="hint">Better GMs run a hotter room and more shows a day, but keep a bigger cut of the door and bar. Hire once, then swap between your hires for free.' + (many ? ' Each club needs its own GM. Moving a GM from another club swaps the two.' : '') + '</p><div class="gmcards">' +
      CS.GMS.map(function (G) {
        var owned = CS.ownsGM(S, G.id), here = cur && G.id === cur.id, can = owned || S.cash >= G.hire;
        var at = CS.gmAt(S, G.id), atKey = at ? CS.keyOf(at) : '', atName = at ? (atKey === 'club' ? 'the Comedy Club' : 'the ' + at.name) : '';
        return '<div class="gmcard r-' + G.rarity + (here ? ' cur' : '') + '">' + gmArt(G) +
          '<div class="gmc-body"><b>' + esc(G.name) + '</b><span class="rar">' + rarityName(G.rarity) + '</span>' +
          '<div class="gmc-stats"><span><em>Room</em>+' + G.room + '</span><span><em>Keeps</em>' + Math.round(G.cut * 100) + '%</span><span><em>Shows/day</em>' + G.perDay + '</span></div>' +
          '<p class="perk">' + esc(G.perkText) + '</p><p class="flavor">' + esc(G.flavor) + '</p>' +
          (at && !here && many ? '<p class="gm-at">Running ' + esc(atName) + '</p>' : '') +
          (here ? '<button disabled>Running ' + (many ? 'this club' : 'the club') + '</button>' : '<button data-gm="' + G.id + '"' + (can ? '' : ' disabled') + '>' + (at ? 'Move them here' : owned ? 'Put them in charge' : G.hire ? 'Hire · $' + G.hire.toLocaleString() : 'Hire · free') + '</button>') +
          '</div></div>';
      }).join('') + '</div></div>';
    sheet.innerHTML = html; sheet.hidden = false;
    sheet.querySelector('.x').onclick = function () { closeSheet(); render(); };
    sheet.querySelectorAll('[data-gm]').forEach(function (b) { b.onclick = function () {
      var G = CS.gmById(b.getAttribute('data-gm')), was = CS.ownsGM(S, G.id), old = cur;
      var r = CS.hireGM(S, G.id, key);
      if (r) {
        save(); header(); updateNav(true);
        var other = typeof r === 'string' ? CS.stateFor(S, r) : null;
        toast((was ? '' : 'Hired! ') + G.name + ' is running ' + (many ? 'this club' : 'the club') + ' now.' + (other ? (old ? ' ' + old.name + ' took over ' + (r === 'club' ? 'the Comedy Club' : 'the ' + other.name) + '.' : ' Their old club needs a new GM.') : ''));
        openGMs();
      }
    }; });
  }
  function openTheaterShop() {
    var T0 = S.theater;
    var html = '<div class="sheet-card"><div class="sheet-head"><b>Theater shop <small>$' + S.cash.toLocaleString() + '</small></b><button class="x" aria-label="Close">×</button></div>' +
      townCard() +
      '<p class="hint">The theater comes fully dressed. Club upgrades and decor are in each club\'s shop.</p><div class="upgs">' +
      '<div class="upg"><div class="upg-top"><b>Flyers</b></div><p><span>About 8 extra people at the door for your next theater show.</span></p>' +
        (T0.flyers ? '<button disabled>Ready for next show</button>' : '<button id="buyFlyT"' + (S.cash < CS.FLYERS * 2 ? ' disabled' : '') + '>Buy $' + (CS.FLYERS * 2) + '</button>') + '</div>' +
      '<div class="upg"><div class="upg-top"><b>Cash for Drink Tickets</b></div><p><span>$' + CS.EXCHANGE.cash + ' for ' + CS.EXCHANGE.tickets + ' Drink Tickets.</span><em>' + CS.exchangesLeft(S) + ' of ' + CS.EXCHANGE.perDay + ' left today.</em></p>' +
        '<button id="buyEx"' + (CS.exchangesLeft(S) <= 0 || S.cash < CS.EXCHANGE.cash ? ' disabled' : '') + '>Trade $' + CS.EXCHANGE.cash + '</button></div></div></div>';
    sheet.innerHTML = html; sheet.hidden = false;
    sheet.querySelector('.x').onclick = function () { closeSheet(); render(); };
    wireTown(openTheaterShop);
    var bf = $('#buyFlyT'); if (bf) bf.onclick = function () { if (S.cash >= CS.FLYERS * 2 && !T0.flyers && T0.phase !== 'show') { S.cash -= CS.FLYERS * 2; T0.flyers = 1; save(); header(); toast('Flyers are up around town'); openTheaterShop(); } };
    var be = $('#buyEx'); if (be) be.onclick = function () { var n = CS.exchange(S); if (n) { (HOST.buyTickets || HOST.payTickets)(n, 'Cold Start Comedy Club'); save(); header(); toast('+' + n + ' Drink Tickets'); openTheaterShop(); } };
  }
  function closeSheet() { sheet.hidden = true; sheet.innerHTML = ''; }
  sheet.addEventListener('click', function (e) { if (e.target === sheet) closeSheet(); });

  /* ----- the show ----- */
  var ISSUE_LABEL = { heckle: 'Heckler', phone: 'Phone guy', loud: 'Drunk regular', woo: 'Bachelorette party', bomb: 'Comic bombing' };
  function issueWhere(is) {
    if (is.kind === 'bomb') return 'on stage';
    var p = CS.patron(Vs().show, is.pid); if (!p) return '';
    var s = vc().seats[p.seat]; return s.bar ? 'at the bar' : 'row ' + s.row;
  }
  function showHTML() {
    var sh = Vs().show, s = CS.slotAt(sh.t, sh), perf = CS.performer(sh);
    var role = perf.isBreak ? 'Break' : perf.hosting ? 'Hosting' : (CS.ROLE_NAMES[s.role] || s.role);
    var remain = (vc().showLen - sh.t - Vs().acc) / (S.speed || 1);
    var G = VK() === 'club' && Vs().gm ? CS.curGM(Vs()) : null;
    var noGM = VK() === 'club' && Vs().gm && !G;
    return (noGM ? '<button class="gm-now slim needs" id="gmPick"><span class="gm-now-txt"><b>Nobody is running this club</b><span>This show finishes, then the doors stay shut until you pick a GM.</span></span><span class="gm-swap">Pick</span></button>' : '') +
      (G ? '<button class="gm-now slim" id="gmPick">' + gmArt(G) + '<span class="gm-now-txt"><b>' + esc(G.name) + ' is running tonight</b><span>Room +' + G.room + ' · keeps ' + Math.round(G.cut * 100) + '% · ' + CS.gmShowsToday(Vs()) + ' of ' + G.perDay + ' shows today</span></span><span class="gm-swap">GMs</span></button>' : '') +
      '<div class="now" id="now">' + nowHTML() + '</div>' +
      '<div class="vibe"><div class="vibe-top"><span>Room</span><b id="vibeWord">' + moodWord(sh.vibe) + '</b></div><div class="bar vibe-bar"><i id="vibeBar" style="width:' + sh.vibe + '%"></i></div></div>' +
      '<div class="money"><span>Door <b id="mDoor">$' + sh.door + '</b></span><span>Bar <b id="mBar">$' + sh.bar + '</b></span><span>Crowd <b id="mCrowd">' + CS.seated(sh).length + '</b></span></div>' +
      '<h2>Trouble in the room</h2><div id="issues" class="issues"></div>' +
      '<div class="special" id="special"></div>' +
      '<h2>Tonight</h2><ol id="feed" class="feed"></ol>' + legend();
  }
  function nowKey() { var sh = Vs().show, p = CS.performer(sh); return p.id + (p.hosting ? ':h' : '') + (p.isBreak ? ':b' : ''); }
  function nowHTML() {
    var sh = Vs().show, s = CS.slotAt(sh.t, sh), perf = CS.performer(sh);
    var role = perf.isBreak ? 'Break' : perf.hosting ? 'Hosting' : (CS.ROLE_NAMES[s.role] || s.role);
    var remain = (vc().showLen - sh.t - Vs().acc) / (S.speed || 1);
    return '' +
        (perf.isBreak ? '<div class="now-art host"></div>' : '<img class="now-art" src="' + esc(HOST.art(perf.id)) + '" alt="">') +
        '<div class="now-txt"><span class="now-role">' + role + '</span><b>' + esc(perf.name) + '</b><span class="now-clock">Show ends in <em id="showClock">' + mmss(remain) + '</em></span></div>';
  }
  var lastIssueKey = '', lastFeed = -1, lastNow = '';
  function updateShow() {
    var sh = Vs().show; if (!sh) return;
    var remain = (vc().showLen - sh.t - Vs().acc) / (S.speed || 1);
    var el, nk = nowKey();
    if (nk !== lastNow && (el = $('#now'))) { lastNow = nk; el.innerHTML = nowHTML(); }
    if ((el = $('#showClock'))) el.textContent = mmss(remain);
    if ((el = $('#vibeBar'))) { el.style.width = sh.vibe.toFixed(1) + '%'; el.className = sh.vibe < 40 ? 'cold' : sh.vibe < 60 ? '' : 'hot'; }
    if ((el = $('#vibeWord'))) el.textContent = moodWord(sh.vibe);
    if ((el = $('#mDoor'))) el.textContent = '$' + sh.door;
    if ((el = $('#mBar'))) el.textContent = '$' + sh.bar;
    if ((el = $('#mCrowd'))) el.textContent = CS.seated(sh).length;
    var sp = $('#special');
    if (sp) {
      var on = sh.t < sh.special.until, wait = sh.special.ready - sh.t;
      sp.className = 'special' + (on ? ' live' : '');
      sp.innerHTML = on ? 'Drink special is on <em>' + mmss((sh.special.until - sh.t) / (S.speed || 1)) + '</em>' : '<span>Drink specials</span><em>' + (sh.specials ? sh.specials + ' so far. ' : '') + 'The bartender calls one when your host gets the room going.</em>';
    }
    var box = $('#issues');
    if (box) {
      var key = sh.issues.map(function (x) { return x.id + ':' + x.deadline; }).join(',');
      if (key !== lastIssueKey) {
        lastIssueKey = key;
        box.innerHTML = sh.issues.length ? sh.issues.map(function (is) {
          var who = is.kind === 'bomb' ? (Vs().rules.bump === 'fast' ? 'Getting bumped in' : 'Riding it out,') : is.kind === 'woo' ? 'Host deals with it in' : 'Bouncer rolls in';
          return '<div class="issue k-' + is.kind + '" data-id="' + is.id + '"><div class="issue-top"><i></i><b>' + ISSUE_LABEL[is.kind] + '</b><span>' + issueWhere(is) + '</span></div>' +
            '<div class="issue-wait">' + who + ' <em class="cd"></em></div></div>';
        }).join('') : '<p class="calm">All quiet.</p>';
      }
      box.querySelectorAll('.issue').forEach(function (row) {
        var is = sh.issues.filter(function (x) { return x.id === +row.getAttribute('data-id'); })[0]; if (!is) return;
        row.querySelector('.cd').textContent = mmss((is.deadline - sh.t) / (S.speed || 1));
      });
    }
    var feed = $('#feed');
    if (feed && sh.log.length !== lastFeed) {
      lastFeed = sh.log.length;
      feed.innerHTML = sh.log.slice(-8).reverse().map(function (l) { return '<li class="f-' + l.kind + '"><time>' + mmss(l.t) + '</time>' + esc(l.text) + '</li>'; }).join('');
    }
  }
  function openPersonSheet(p) {
    sheet.innerHTML = '<div class="sheet-card"><div class="sheet-head"><b>' + CS.NAMES[p.type] + '</b><button class="x" aria-label="Close">×</button></div>' +
      '<div class="person"><span>Mood</span><div class="bar"><i style="width:' + p.mood + '%"></i></div><b>' + moodWord(p.mood) + '</b></div>' +
      (p.issue ? '<p class="hint"><b>Causing trouble.</b> The bouncer is on the way.</p>' : '') + '<p class="hint">' + p.drinks + ' drink' + (p.drinks === 1 ? '' : 's') + ' so far' + (p.cut ? ', cut off' : '') + '. ' + ({ heckler: 'Might start yelling if the room gets cold.', phone: 'Phone comes out when he\'s bored. Bugs the people next to him.', drunk: 'Great for the bar. Gets loud after a few.', bachelorette: 'Loves crowd work. Screams sometimes.', date: 'Leaves together if the night goes bad.', scout: 'Make the room hot and the club moves up faster.', regular: 'Just here for a good time.' }[p.type]) + '</p></div>';
    sheet.hidden = false; sheet.querySelector('.x').onclick = closeSheet;
  }

  /* ----- results + the "while you were gone" recap ----- */
  function resultsHTML(r) {
    var stars = ''; for (var i = 1; i <= 5; i++) stars += '<i class="' + (i <= r.stars ? 'on' : '') + '">★</i>';
    var lvl = r.levelAfter > r.levelBefore ? '<p class="lvl up">Booking level up! You can book ' + CS.LEVELS[r.levelAfter - 1] + ' comics now.</p>'
      : r.levelAfter < r.levelBefore ? '<p class="lvl down">Rough night. Booking level dropped to ' + r.levelAfter + ' (' + CS.LEVELS[r.levelAfter - 1] + ').</p>'
      : r.roomHolds ? '<p class="lvl">You\'ve earned a level up, but the crowd expects a nicer room. Buy decor in the shop to move up.</p>'
      : r.stars >= 4 ? '<p class="lvl">One more good night to level up.</p>' : '';
    if (VK() === 'theater') lvl = '';
    return '<div class="results"><span class="eyebrow">' + (VK() === 'theater' ? 'Theater show ' : 'Show ') + Vs().shows + ' is over</span><div class="stars">' + stars + '</div>' +
      '<h3>' + ['', 'Bombed', 'Rough night', 'Solid show', 'Great show', 'Legendary night'][r.stars] + '</h3>' + lvl +
      '<div class="ledger"><span>Door</span><b>$' + r.door + '</b><span>Bar</span><b>$' + r.bar + '</b>' + (r.comps ? '<span>Comps</span><b>−$' + r.comps + '</b>' : '') +
      (r.scoutHit ? '<span>Scout bonus</span><b>$' + (VK() === 'theater' ? 300 : 100) + '</b>' : '') + '<span>Booking fees (paid up front)</span><b>$' + r.fees + '</b>' +
      '<span class="tot">Cash earned</span><b class="tot">$' + (r.net + (r.scoutHit ? (VK() === 'theater' ? 300 : 100) : 0)).toLocaleString() + '</b><span class="tot">Drink Tickets</span><b class="tot tix">+' + r.tickets + '</b></div>' +
      '<p class="hint">' + r.crowd + ' came in' + (r.walkouts ? ', ' + r.walkouts + ' walked out' : '') + (r.bounced ? ', ' + r.bounced + ' bounced' : '') + '.' + (r.mvp ? ' Best set: <b>' + esc(r.mvp) + '</b>.' : '') + '</p>' +
      r.reviews.map(function (x) { return '<blockquote>' + esc(x) + '</blockquote>'; }).join('') +
      '<button class="go" id="okRes">' + (Vs().phase === 'clean' ? 'Send in the cleanup crew' : 'Book the next show') + '</button></div>';
  }
  function recapHTML(lines, ended) {
    return '<div class="sheet-card"><div class="sheet-head"><b>While you were gone</b><button class="x" aria-label="Close">×</button></div>' +
      '<ol class="feed">' + lines.map(function (l) { return '<li class="f-' + l.kind + '"><time>' + mmss(l.t) + '</time>' + esc(l.text) + '</li>'; }).join('') + '</ol>' +
      '<button class="go" id="okRecap">' + (ended ? 'See the results' : 'Back to the show') + '</button></div>';
  }
  function showRecap(fromT) {
    var log = Vs().show ? Vs().show.log : (Vs().lastLog || []);
    var lines = log.filter(function (l) { return l.t >= fromT && l.kind !== 'info'; }).slice(-12);
    if (!lines.length) lines = log.filter(function (l) { return l.t >= fromT; }).slice(-8);
    if (!lines.length) return;
    sheet.innerHTML = recapHTML(lines, Vs().phase !== 'show');
    sheet.hidden = false;
    sheet.querySelector('.x').onclick = closeSheet; $('#okRecap').onclick = closeSheet;
  }

  /* ----- one render per phase change ----- */
  var shownPhase = '';
  function phKey() { return Vs().phase !== 'show' && Vs().last && !Vs().last.seen ? 'res' : Vs().phase; }
  function render() {
    header();
    var ph = phKey();
    shownPhase = ph;
    if (ph === 'res') {
      panel.innerHTML = resultsHTML(Vs().last);
      $('#okRes').onclick = function () { Vs().last.seen = true; save(); render(); };
    } else if (Vs().phase === 'show') { panel.innerHTML = showHTML(); lastIssueKey = ''; lastFeed = -1; updateShow(); var gp = $('#gmPick'); if (gp) gp.onclick = openGMs; }
    else { panel.innerHTML = bookingHTML(Vs().phase === 'clean'); wireBooking(); }
    panel.scrollTop = 0;
  }

  /* ---------- switching between the club and the theater ---------- */
  var nav = $('#venues');
  function setVenue(v) {
    if (!CS.stateFor(S, v)) v = 'club';
    VN = v; try { localStorage.setItem('cscc:venue', v); } catch (e) {}
    Object.keys(figs).forEach(function (id) { scene.remove(figs[id]); delete figs[id]; });
    while (messGroup.children.length) messGroup.remove(messGroup.children[0]); messBuilt = null;
    lastSpecial = -1; closeSheet();
    view = { yaw: 0, pitch: 0, zoom: 1, tx: 0, tz: 0 };
    showChairs(); applyDecor(); placeProps(); fit(); render(); updateNav(true);
  }
  function venueStatus(st) {
    if (!st) return '';
    var sp = S.speed || 1, c = CS.V(st);
    if (st.phase === 'show' && st.show) return 'Live · ' + mmss((c.showLen - st.show.t - st.acc) / sp);
    if (st.phase === 'clean' && st.clean) return 'Cleaning · ' + mmss((c.cleanLen - st.clean.t - st.acc) / sp);
    if (st.last && !st.last.seen) return 'Results in';
    if (st.gm && !st.gmId) return 'Needs a GM';
    return st.gm ? 'GM booking' : 'Booking';
  }
  var navT = 0;
  function updateNav(force) {
    if (!S.theater) { nav.hidden = true; return; }
    nav.hidden = false;
    if (!force && performance.now() - navT < 500) return; navT = performance.now();
    var html = CS.venues(S).map(function (st) {
      var k = CS.keyOf(st);
      return '<button data-v="' + k + '" class="' + (VN === k ? 'on' : '') + (st.gm && !st.gmId ? ' warn' : '') + '"><b>' + shortName(k) + '</b><span>' + venueStatus(st) + '</span></button>';
    }).join('');
    nav.classList.toggle('many', CS.venues(S).length > 2);
    if (nav.innerHTML !== html) {
      nav.innerHTML = html;
      nav.querySelectorAll('button').forEach(function (b) { b.onclick = function () { if (b.getAttribute('data-v') !== VN) setVenue(b.getAttribute('data-v')); }; });
    }
  }

  /* ---------- full view: hide the controls, keep a little status chip ---------- */
  var app = root.matches('.app') ? root : $('.app'), zoomBtn = $('#zoom'), mini = $('#mini');
  try { if (localStorage.getItem('cscc:big') === '1') app.classList.add('room-big'); } catch (e) {}
  function zoomLabel() { zoomBtn.textContent = app.classList.contains('room-big') ? 'Show controls' : 'Full view'; }
  zoomBtn.onclick = function () {
    app.classList.toggle('room-big'); zoomLabel();
    try { localStorage.setItem('cscc:big', app.classList.contains('room-big') ? '1' : '0'); } catch (e) {}
    setTimeout(fit, 260); fit();
  };
  zoomLabel();
  $('#resetView').onclick = resetView;
  function updateMini() {
    if (!app.classList.contains('room-big')) return;
    var sp = S.speed || 1, txt;
    if (Vs().phase === 'show' && Vs().show) { var sh = Vs().show; txt = esc(CS.performer(sh).name) + ' · ' + moodWord(sh.vibe) + ' · <b>' + mmss((vc().showLen - sh.t - Vs().acc) / sp) + '</b>'; }
    else if (Vs().phase === 'clean' && Vs().clean) txt = 'Cleaning up · <b>' + mmss((vc().cleanLen - Vs().clean.t - Vs().acc) / sp) + '</b>';
    else txt = Vs().last && !Vs().last.seen ? 'Show\'s over. Tap Show controls for results.' : 'Ready to book the next show';
    if (mini.innerHTML !== txt) mini.innerHTML = txt;
  }

  /* ---------- dev tools (test version only) ---------- */
  if ($('#speedBtn')) $('#speedBtn').onclick = function () { catchUp(); S.speed = (S.speed || 1) === 1 ? 10 : 1; save(); header(); toast(S.speed === 10 ? 'Dev speed: a show takes 1 minute' : 'Real speed: a show takes 10 minutes'); render(); };
  if ($('#devBtn')) $('#devBtn').onclick = function () {
    sheet.innerHTML = '<div class="sheet-card"><div class="sheet-head"><b>Test tools</b><button class="x" aria-label="Close">×</button></div>' +
      '<p class="hint">These only exist in the test version.</p><div class="issue-acts big">' +
      '<button id="d-skip">Skip ahead 1 minute</button><button id="d-clean">Finish cleanup now</button><button id="d-cash">+$500 club cash</button><button id="d-cash2">+$50,000 (to test the theater)</button><button id="d-prem">Make this club a Premium club at level 4</button><button id="d-lvl">Booking level +1</button><button id="d-reset" class="danger">Reset the club</button></div>' +
      '<div id="d-confirm" hidden><p class="hint">This wipes the club and starts over. Sure?</p><div class="issue-acts big"><button id="d-yes" class="danger">Yes, reset</button><button id="d-no">Keep it</button></div></div></div>';
    sheet.hidden = false; sheet.querySelector('.x').onclick = closeSheet;
    $('#d-skip').onclick = function () { CS.advanceAll(S, 60); save(); closeSheet(); render(); };
    $('#d-clean').onclick = function () { if (Vs().phase === 'clean') { CS.advanceAll(S, vc().cleanLen); if (Vs().last) Vs().last.seen = true; } save(); closeSheet(); render(); };
    $('#d-cash').onclick = function () { S.cash += 500; save(); header(); closeSheet(); render(); };
    $('#d-cash2').onclick = function () { S.cash += 50000; save(); header(); closeSheet(); render(); };
    $('#d-prem').onclick = function () { var C = CL(); C.decor = { backdrop: 3, floor: 2, chairs: 2, wall: 2, lights: 2, bar: 2 }; C.level = 4; applyDecor(); save(); header(); closeSheet(); render(); };
    $('#d-lvl').onclick = function () { var C = CL(); C.level = Math.min(4, C.level + 1); save(); header(); closeSheet(); render(); };
    $('#d-reset').onclick = function () { $('#d-confirm').hidden = false; };
    $('#d-no').onclick = function () { $('#d-confirm').hidden = true; };
    $('#d-yes').onclick = function () { var sp = S.speed; S = CS.newClub(); S.speed = sp; applyDecor(); showChairs(); save(); closeSheet(); setVenue('club'); };
  };

  /* ---------- the loop ---------- */
  var prev = performance.now(), saveT = 0, paidFor = {};
  CS.venues(S).forEach(function (st) { paidFor[CS.keyOf(st)] = st.shows; });
  function payNew() {
    CS.venues(S).forEach(function (st) {
      var k = CS.keyOf(st); if (paidFor[k] == null) paidFor[k] = st.shows;
      if (st.shows !== paidFor[k] && st.last) { if (st.last.tickets) HOST.payTickets(st.last.tickets, k === 'theater' ? 'Cold Start Theater' : k === 'club' ? 'Cold Start Comedy Club' : st.name); paidFor[k] = st.shows; }
    });
  }
  function loop(now) {
    if (!alive) return;
    requestAnimationFrame(loop);
    var dt = Math.min(0.1, (now - prev) / 1000); prev = now;
    var before = Vs().phase;
    CS.advanceAll(S, dt * (S.speed || 1)); S.lastReal = Date.now();
    if (Vs().show && !document.hidden) Vs().lastSeen = Vs().show.t;
    // a show just ended: pay out the Drink Tickets once
    payNew();
    if (Vs().phase !== before || phKey() !== shownPhase) { closeSheetIfStale(); render(); }
    else if (Vs().phase === 'show') updateShow();
    else if (Vs().phase === 'clean' && Vs().last && Vs().last.seen) {
      var left = (vc().cleanLen - Vs().clean.t - Vs().acc) / (S.speed || 1), c = $('#cleanClock'), b = $('#cleanBar'), st = $('#start');
      if (c) c.textContent = mmss(left); if (b) b.style.width = ((Vs().clean.t + Vs().acc) / vc().cleanLen * 100) + '%'; if (st) st.textContent = 'Doors open in ' + mmss(left);
    }
    var simNow = Vs().show ? Vs().show.t + Vs().acc : 0;
    syncCrowd(simNow, dt); syncStage(simNow); laughs(dt); showDice(simNow); staff(dt); updateMini(); updateNav();
    if (VK() === 'club' && Vs().gm && Vs().phase === 'clean') { var gc = $('#gmClock'); if (gc) gc.textContent = mmss((vc().cleanLen - Vs().clean.t - Vs().acc) / (S.speed || 1)); }
    if ((saveT += dt) > 2) { saveT = 0; save(); }
    renderer.render(scene, cam);
  }
  function closeSheetIfStale() { if (!sheet.hidden && sheet.querySelector('.picker') == null) closeSheet(); }

  // coming back to the tab: catch up and tell them what happened
  var hiddenAt = null;
  on(document, 'visibilitychange', function () {
    if (document.hidden) { hiddenAt = Vs().show ? Vs().show.t : null; save(); return; }
    var from = hiddenAt; hiddenAt = null;
    catchUp(); render();
    if (from != null) { var now = Vs().show ? Vs().show.t : vc().showLen; if (now - from >= 15 || !Vs().show) showRecap(from); }
  });
  on(window, 'pagehide', save);
  on(window, 'resize', fit);
  var ro = window.ResizeObserver ? new ResizeObserver(function () { if (alive) fit(); }) : null;
  if (ro) { ro.observe(stage3d.parentNode); offs.push(function () { ro.disconnect(); }); }
  if (HOST.test === false) { var dv = $('.dev'); if (dv) dv.remove(); }

  // a show that finished while the page was closed still pays out
  if (phaseBefore === 'show' && S.phase !== 'show' && S.last && S.last.tickets) HOST.payTickets(S.last.tickets, 'Cold Start Comedy Club');
  if (theaterBefore === 'show' && S.theater && S.theater.phase !== 'show' && S.theater.last && S.theater.last.tickets) HOST.payTickets(S.theater.last.tickets, 'Cold Start Theater');
  showChairs(); applyDecor(); placeProps(); fit(); render(); updateNav(true); save();
  if (awayFrom != null && (Vs().phase !== 'show' || Vs().show.t - awayFrom >= 15)) showRecap(awayFrom);
  requestAnimationFrame(loop);
  window.CLUB = { S: function () { return S; }, sim: CS };
  return {
    // phone back button: close a sheet first
    back: function () { if (!sheet.hidden) { closeSheet(); return true; } return false; },
    close: function () {
      if (!alive) return; alive = false; save();
      offs.forEach(function (f) { f(); }); offs = [];
      clearTimeout(toastT);
      try { renderer.dispose(); renderer.forceContextLoss(); } catch (e) {}
    }
  };
} };
// the standalone test page mounts itself
if (document.querySelector('.app[data-club-autostart]')) window.ClubGame.mount(document.querySelector('.app[data-club-autostart]'));
