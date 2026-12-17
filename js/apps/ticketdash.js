/* =====================================================================
   OPEN MIC RUN — a low-poly 3D endless runner, in portrait (internal id: ticketdash).
   Pick a runner on the title screen; each one has their own world:
     Kill Bill Bill  -> Bill City (the original street)
     Shaolin Josh    -> the hood, blending into Chinatown and back, forever
     Mayor Will      -> an old newspaper political cartoon
     Tidey           -> the Spin Cycle: a laundromat on an acid trip
   Swipe left / right to change lanes, up (or tap) to jump, down to slide.
   Every ticket you grab is a Drink Ticket for the CSK TCG / Killmiibos shop.

   Runner models: media/games/ticketdash/runner.glb (Bill), josh.glb (Josh), will.glb (Will), tidey.glb (Tidey).
   The worlds and obstacles are all built in code.
   3D library: js/lib/three.min.js (loads only when the game opens)
   Settings: js/content.js -> games.ticketdash
   ===================================================================== */
(function () {
  'use strict';
  var C = OS.C;
  var ID = 'ticketdash';
  var DEFAULTS = {
    name: 'Open Mic Run',
    model: 'media/games/ticketdash/runner.glb',   // your runner (if the file isn't there, the built-in guy runs)
    modelHeight: 1.9,      // how tall he stands in the game (the built-in guy is 1.9)
    startSpeed: 13,        // street units a second
    maxSpeed: 34,
    speedUp: 0.22,         // speed added each second
    bodyColor: '#f2c230',  // the runner's suit
    maskColor: '#141414',  // his ski mask
    pomColor: '#ff3b3b',   // the pom-pom on the mask
    signText: 'LOW CLEARANCE',
    rewards: [],           // { tickets: 100, action: {...} } best run ever, once
    // who you can run as. world: 'city' (Bill's street), 'hoodtown' (hood <-> Chinatown), 'cartoon' (political cartoon) or 'trip' (laundry acid trip).
    // model: a GLB with a run animation (jump / slide / idle optional). Missing file = the built-in guy.
    runners: [
      { id: 'bill', name: 'Kill Bill Bill', world: 'city', worldName: 'Bill City', model: null },          // null = uses "model" above
      { id: 'josh', name: 'Shaolin Josh', world: 'hoodtown', worldName: 'The Hood \u00b7 Chinatown', model: 'media/games/ticketdash/josh.glb',
        bodyColor: '#f2b414', maskColor: '#1a1210', pomColor: '#3a2416' },
      { id: 'will', name: 'Mayor Will', world: 'cartoon', worldName: 'The Political Cartoon', model: 'media/games/ticketdash/will.glb',
        bodyColor: '#1d1d22', maskColor: '#f0c9a0', pomColor: '#efe2b8' },
      { id: 'tidey', name: 'Tidey', world: 'trip', worldName: 'The Spin Cycle', model: 'media/games/ticketdash/tidey.glb',
        bodyColor: '#ff5a1f', maskColor: '#e8231a', pomColor: '#f2f2f2' }
    ]
  };
  function cfg() { var g = (C.games || {})[ID] || {}, o = {}, k; for (k in DEFAULTS) o[k] = DEFAULTS[k]; for (k in g) o[k] = g[k]; return o; }

  var ICON = '<svg viewBox="0 0 48 48"><defs><linearGradient id="tdg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd3ff"/><stop offset=".55" stop-color="#cfeeff"/><stop offset=".56" stop-color="#5a5f6a"/><stop offset="1" stop-color="#3a3e46"/></linearGradient></defs>' +
    '<rect x="4" y="4" width="40" height="40" rx="7" fill="url(#tdg)" stroke="#1f2228"/>' +
    '<path d="M24 26L12 44M24 26l12 18M24 26v18" stroke="#fff" stroke-opacity=".55" stroke-width="1.2"/>' +
    '<polygon points="20,15 28,15 29,27 19,27" fill="#f2c230" stroke="#7a5a00" stroke-width=".8"/>' +
    '<polygon points="20.5,8.5 27.5,8.5 28.5,14.5 19.5,14.5" fill="#141414"/><circle cx="24" cy="7.4" r="1.9" fill="#ff3b3b"/>' +
    '<path d="M21 27l-3 8M27 27l3 7M20 16l-4 6M28 16l4 5" stroke="#f2c230" stroke-width="3" stroke-linecap="round"/>' +
    '<g transform="rotate(-14 37 13)"><rect x="31" y="9" width="12" height="7" rx="1" fill="#ffd84d" stroke="#8a6a00" stroke-width=".8"/><circle cx="31" cy="12.5" r="1.4" fill="#cfeeff"/><circle cx="43" cy="12.5" r="1.4" fill="#cfeeff"/></g></svg>';

  /* ---------- load the 3D library only when needed ---------- */
  var threeWait = null;
  function loadThree() {
    if (window.THREE) return Promise.resolve();
    if (threeWait) return threeWait;
    function script(src) {
      return new Promise(function (res, rej) {
        var s = document.createElement('script'); s.src = OS.url(src);
        s.onload = function () { res(); }; s.onerror = function () { rej(new Error(src)); };
        document.head.appendChild(s);
      });
    }
    // three first, then the model loader that plugs into it (the game still works if only the loader fails)
    threeWait = script('js/lib/three.min.js').then(function () { return script('js/lib/GLTFLoader.js').catch(function () {}); })
      .catch(function (e) { threeWait = null; throw e; });
    return threeWait;
  }

  function beep(f, d, w, v) { if (!OS.silent) OS.beep(f, d, w, v); }
  var SFX = {
    ticket: function (n) { beep(1046 + Math.min(12, n % 13) * 45, 0.05, 0, 0.05); },
    jump: function () { beep(392, 0.05, 0, 0.05); beep(587, 0.07, 0.04, 0.05); },
    slide: function () { beep(220, 0.08, 0, 0.05); beep(165, 0.1, 0.05, 0.04); },
    lane: function () { beep(660, 0.025, 0, 0.03); },
    crash: function () { beep([110, 117], 0.25, 0, 0.12); [392, 330, 262, 196].forEach(function (f, i) { beep(f, 0.12, 0.18 + i * 0.1, 0.07); }); },
    start: function () { beep(523, 0.07, 0, 0.06); beep(659, 0.07, 0.08, 0.06); beep(784, 0.12, 0.16, 0.06); }
  };

  var LANES = [-2, 0, 2];

  var CSS = '.td-pick{display:flex;align-items:center;gap:6px;margin:4px 0 8px}' +
    '.td-pick button{flex:0 0 38px;height:44px;border:0;border-radius:8px;background:#223;color:#fff;font:bold 20px Arial,sans-serif}' +
    '.td-pick button:active{transform:translateY(1px)}' +
    '.td-who{flex:1;min-width:0}.td-who b{display:block;font-size:17px;color:#223}.td-who small{display:block;font-size:12px;color:#8a6a00;font-weight:bold}' +
    '.td-dots{display:flex;justify-content:center;gap:6px;margin:0 0 6px}.td-dots i{width:7px;height:7px;border-radius:50%;background:#ccd}.td-dots i.on{background:#e0a800}';
  function addStyle() { if (document.getElementById('td-style')) return; var st = document.createElement('style'); st.id = 'td-style'; st.textContent = CSS; document.head.appendChild(st); }

  OS.registerApp({
    id: ID, name: cfg().name, icon: ICON,
    launch: function (root) {
      var K = cfg();
      addStyle();
      root.classList.add('td');
      root.innerHTML = '<div class="td-load">loading…</div>';
      var inst = { alive: true, game: null };
      loadThree().then(function () { if (inst.alive) inst.game = game(root, K); })
        .catch(function () { if (inst.alive) root.innerHTML = '<div class="td-load">Couldn\'t load the game. Check your signal and open it again.</div>'; });
      return {
        back: function () { return inst.game ? inst.game.back() : false; },
        close: function () { inst.alive = false; if (inst.game) inst.game.close(); }
      };
    }
  });

  /* ======================================================================= */
  function game(root, K) {
    var T = window.THREE;
    root.innerHTML =
      '<canvas class="game-canvas td-cv"></canvas>' +
      '<div class="td-hud"><div class="td-tix"><i></i><b>0</b></div><div class="td-m">0 m</div></div>' +
      '<div class="td-over"></div>';
    var cv = root.querySelector('.td-cv'), hudT = root.querySelector('.td-tix b'), hudM = root.querySelector('.td-m'), over = root.querySelector('.td-over');

    /* ---------- renderer, scene, camera ---------- */
    var renderer = new T.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' });
    var SKY = 0xa9dcff;
    var scene = new T.Scene(); scene.background = new T.Color(SKY); scene.fog = new T.Fog(SKY, 38, 105);
    var cam = new T.PerspectiveCamera(62, 0.56, 0.1, 108);
    scene.add(new T.HemisphereLight(0xffffff, 0x7c8796, 0.95));
    var sun = new T.DirectionalLight(0xffffff, 0.75); sun.position.set(3, 10, -4); scene.add(sun);
    var prCap = 1.25;          // sharpness cap; drops by itself on phones that can't keep up
    function resize() {
      var w = root.clientWidth || 320, h = root.clientHeight || 560;
      renderer.setPixelRatio(Math.min(prCap, (window.devicePixelRatio || 1) * (OS.scale || 1)));
      renderer.setSize(w, h, false);
      cam.aspect = w / h; cam.updateProjectionMatrix();
    }
    resize(); window.addEventListener('resize', resize);

    /* ---------- little canvas textures (no image files) ---------- */
    function canvasTex(w, h, draw) { var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); var t = new T.CanvasTexture(c); t.magFilter = T.NearestFilter; return t; }
    var winTex = canvasTex(32, 32, function (g, w, h) {
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#5d6f86';
      g.fillRect(4, 5, 9, 9); g.fillRect(19, 5, 9, 9); g.fillRect(4, 19, 9, 9); g.fillRect(19, 19, 9, 9);
    });
    winTex.wrapS = winTex.wrapT = T.RepeatWrapping; winTex.repeat.set(2, 5);
    var stripeTex = canvasTex(64, 8, function (g) { for (var i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#fff' : '#e53030'; g.fillRect(i * 8, 0, 8, 8); } });
    var ticketTex = canvasTex(64, 32, function (g, w, h) {
      g.fillStyle = '#ffd84d'; g.fillRect(0, 0, w, h); g.strokeStyle = '#a07800'; g.lineWidth = 2; g.setLineDash([3, 2]); g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = '#7a5a00'; g.font = 'bold 11px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('DRINK', w / 2, 11); g.fillText('TICKET', w / 2, 22);
    });
    var signTex = canvasTex(128, 32, function (g, w, h) {
      g.fillStyle = '#ffcc00'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
      g.font = 'bold 15px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(K.signText).slice(0, 16), w / 2, h / 2 + 1);
    });

    /* ---------- materials ---------- */
    // Lambert: lit per corner instead of per pixel, much cheaper on phones; boxes still look flat-shaded
    function mat(c, o) { var m = new T.MeshLambertMaterial({ color: c }); if (o) for (var k in o) if (k !== 'shininess' && k !== 'specular') m[k] = o[k]; return m; }
    var M = {
      road: mat(0x4a4e57), line: mat(0xf4f4f4), walk: mat(0xb9bcc4), curb: mat(0x8e929b),
      body: mat(K.bodyColor, { shininess: 90, specular: new T.Color(0x887744) }), mask: mat(K.maskColor), eye: mat(0xffffff), pom: mat(K.pomColor), shoe: mat(0x222222),
      dumpster: mat(0x2f8f4e), lid: mat(0x23663a), crate: mat(0xb07a3c), pole: mat(0x666a72),
      stripe: mat(0xffffff, { map: stripeTex }), sign: mat(0xffffff, { map: signTex }),
      ticket: new T.MeshBasicMaterial({ map: ticketTex, side: T.DoubleSide }),
      shadow: new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false })
    };
    var BLD = [0xf7b2a6, 0xffe08a, 0x9fd8c8, 0xb8c6ff, 0xf2f2f2, 0xd9a3e8, 0xffc48a].map(function (c) { return mat(c, { map: winTex }); });

    /* ---------- baking: many little boxes -> a few big meshes ----------
       Phones slow down with lots of separate objects (each one is a draw call), so the scenery
       of each street chunk and each obstacle is merged into one mesh per kind of material.
       A material's colour becomes a vertex colour, so every plain colour shares one material. */
    var bakeMats = {};
    function bakeMat(src) {
      var basic = !!src.isMeshBasicMaterial;
      var key = (basic ? 'b' : 'p') + (src.map ? src.map.uuid : '-') + (src.transparent ? 't' : '') + (src.alphaTest || '') + ('s' + src.side) + (src.transparent ? src.opacity : '');
      if (!bakeMats[key]) bakeMats[key] = basic
        ? new T.MeshBasicMaterial({ map: src.map || null, vertexColors: true, transparent: src.transparent, alphaTest: src.alphaTest, side: src.side })
        : new T.MeshLambertMaterial({ map: src.map || null, vertexColors: true, transparent: src.transparent, opacity: src.opacity });
      return bakeMats[key];
    }
    var _v = new T.Vector3(), _nm = new T.Matrix3();
    // baking runs as a job, so recycled street chunks can be baked a slice at a time while you run
    function bakeJob(src, dst) {
      var buckets = {}, list = [];
      src.updateMatrixWorld(true);
      src.traverse(function (o) {
        if (!o.isMesh) return;
        var m = bakeMat(o.material);
        if (!buckets[m.uuid]) { buckets[m.uuid] = { mat: m, parts: [] }; list.push(buckets[m.uuid]); }
        buckets[m.uuid].parts.push(o);
      });
      return { list: list, dst: dst, bi: 0, pi: 0, i: 0, arr: null, out: [], done: false };
    }
    function runJob(job, budget) {
      var t0 = performance.now();
      while (job.bi < job.list.length) {
        var B = job.list[job.bi];
        if (!job.arr) {
          var n = 0; B.parts.forEach(function (o) { var g = o.geometry; n += g.index ? g.index.count : g.attributes.position.count; });
          job.arr = { pos: new Float32Array(n * 3), nor: new Float32Array(n * 3), uv: new Float32Array(n * 2), col: new Float32Array(n * 3) };
          job.pi = 0; job.i = 0;
        }
        var A = job.arr, pos = A.pos, nor = A.nor, uvs = A.uv, col = A.col;
        while (job.pi < B.parts.length) {
          var o = B.parts[job.pi++], g = o.geometry, pa = g.attributes.position.array, na = g.attributes.normal.array;
          var ua = g.attributes.uv ? g.attributes.uv.array : null, ia = g.index ? g.index.array : null;
          var c = o.material.color, r = o.userData.uv, cnt = ia ? ia.length : pa.length / 3, i = job.i;
          var e = o.matrixWorld.elements; _nm.getNormalMatrix(o.matrixWorld); var q = _nm.elements;
          for (var j = 0; j < cnt; j++, i++) {
            var a = ia ? ia[j] : j, x = pa[a * 3], y = pa[a * 3 + 1], z = pa[a * 3 + 2];
            pos[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
            x = na[a * 3]; y = na[a * 3 + 1]; z = na[a * 3 + 2];
            var nx = q[0] * x + q[3] * y + q[6] * z, ny = q[1] * x + q[4] * y + q[7] * z, nz = q[2] * x + q[5] * y + q[8] * z, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
            nor[i * 3] = nx / l; nor[i * 3 + 1] = ny / l; nor[i * 3 + 2] = nz / l;
            var u = ua ? ua[a * 2] : 0, w = ua ? ua[a * 2 + 1] : 0;
            if (r) { u = r[0] + u * (r[2] - r[0]); w = r[1] + w * (r[3] - r[1]); }   // a sign's spot on the sign sheet
            uvs[i * 2] = u; uvs[i * 2 + 1] = w;
            col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
          }
          job.i = i;
          if (performance.now() - t0 > budget) return false;
        }
        var geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
        geo.setAttribute('uv', new T.BufferAttribute(uvs, 2)); geo.setAttribute('color', new T.BufferAttribute(col, 3));
        geo.computeBoundingSphere();
        job.out.push(new T.Mesh(geo, B.mat));
        job.arr = null; job.bi++;
        if (performance.now() - t0 > budget) return false;
      }
      // swap the new scenery in all at once
      clearBaked(job.dst); job.out.forEach(function (m) { job.dst.add(m); }); job.done = true;
      return true;
    }
    function bake(src, dst) { runJob(bakeJob(src, dst), Infinity); }
    function clearBaked(g) { while (g.children.length) { var o = g.children[0]; g.remove(o); if (o.geometry) o.geometry.dispose(); } }

    /* ---------- the runner (boxes + one low-poly ball) ---------- */
    function box(w, h, d, m, x, y, z) { var b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.set(x || 0, y || 0, z || 0); return b; }
    function pivot(parent, x, y, z) { var g = new T.Group(); g.position.set(x, y, z || 0); parent.add(g); return g; }
    var R = new T.Group(); scene.add(R);
    var hips = pivot(R, 0, 0.95, 0);
    var upper = pivot(hips, 0, 0, 0);
    upper.add(box(0.56, 0.7, 0.32, M.body, 0, 0.38, 0));
    var head = new T.Mesh(new T.IcosahedronGeometry(0.25, 1), M.mask); head.position.set(0, 0.98, 0); upper.add(head);
    var pom = new T.Mesh(new T.IcosahedronGeometry(0.09, 0), M.pom); pom.position.set(0, 0.27, 0); head.add(pom);
    head.add(box(0.08, 0.06, 0.04, M.eye, -0.08, 0.04, -0.235)); head.add(box(0.08, 0.06, 0.04, M.eye, 0.08, 0.04, -0.235));
    function limb(parent, x, y, upLen, loLen, w, foot) {
      var top = pivot(parent, x, y, 0); top.add(box(w, upLen, w, M.body, 0, -upLen / 2, 0));
      var mid = pivot(top, 0, -upLen, 0); mid.add(box(w * 0.92, loLen, w * 0.92, M.body, 0, -loLen / 2, 0));
      if (foot) mid.add(box(w * 1.05, 0.1, w * 1.6, M.shoe, 0, -loLen, -w * 0.3));
      return { top: top, mid: mid };
    }
    var armL = limb(upper, -0.36, 0.68, 0.36, 0.34, 0.15), armR = limb(upper, 0.36, 0.68, 0.36, 0.34, 0.15);
    var legL = limb(hips, -0.15, 0, 0.47, 0.44, 0.2, true), legR = limb(hips, 0.15, 0, 0.47, 0.44, 0.2, true);
    var shadow = new T.Mesh(new T.CircleGeometry(0.5, 12), M.shadow); shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02; scene.add(shadow);

    function pose(phase, mode, k) {
      // mode: run / jump / slide / fall / idle
      var s = Math.sin(phase), c = Math.cos(phase);
      var L = { hipsY: 0.95, lean: -0.18, lh: s * 0.95, lk: -Math.max(0, c) * 1.3 - 0.15, rh: -s * 0.95, rk: -Math.max(0, -c) * 1.3 - 0.15,
        la: -s * 0.85, le: 1.3, ra: s * 0.85, re: 1.3, rootX: 0, bob: Math.abs(s) * 0.08 };
      if (mode === 'jump') { L.lh = 1.0; L.lk = -1.5; L.rh = -0.25; L.rk = -0.6; L.la = -2.4; L.ra = -2.2; L.le = 0.3; L.re = 0.3; L.lean = -0.05; L.bob = 0; }
      if (mode === 'slide') { L.hipsY = 0.42; L.lean = 1.15; L.lh = 1.45; L.rh = 1.25; L.lk = -0.1; L.rk = -0.5; L.la = -0.6; L.ra = 0.9; L.le = 0.3; L.re = 0.3; L.bob = 0; }
      if (mode === 'fall') { L.hipsY = 0.18; L.rootX = -1.45; L.lean = 0; L.lh = 0.2; L.rh = -0.2; L.lk = -0.3; L.rk = -0.1; L.la = -2.8; L.ra = -2.6; L.le = 0.2; L.re = 0.2; L.bob = 0; }
      if (mode === 'idle') { var b = Math.sin(phase * 0.5); L.lean = 0; L.lh = L.rh = 0; L.lk = L.rk = 0; L.la = 0.1; L.ra = -0.1; L.le = L.re = 0.25; L.bob = b * 0.02; }
      var a = k == null ? 1 : k;
      function to(o, prop, v) { o[prop] += (v - o[prop]) * a; }
      to(hips.position, 'y', L.hipsY + L.bob); to(upper.rotation, 'x', L.lean); to(R.rotation, 'x', L.rootX);
      to(legL.top.rotation, 'x', L.lh); to(legL.mid.rotation, 'x', L.lk); to(legR.top.rotation, 'x', L.rh); to(legR.mid.rotation, 'x', L.rk);
      to(armL.top.rotation, 'x', L.la); to(armL.mid.rotation, 'x', L.le); to(armR.top.rotation, 'x', L.ra); to(armR.mid.rotation, 'x', L.re);
    }

    /* ---------- runner models (one GLB per runner) ----------
       Animations named run (needed), jump, slide, fall, idle (all optional).
       Missing ones are faked by tilting the whole body. A missing file = the built-in guy. */
    var RUNNERS = (K.runners && K.runners.length ? K.runners : [{ id: 'bill', name: 'Runner', world: 'city', worldName: 'The City' }]);
    var CM = null, cmCache = {}, runner = null;
    function tintBuiltIn(r) {
      M.body.color.set(r.bodyColor || K.bodyColor); M.mask.color.set(r.maskColor || K.maskColor); M.pom.color.set(r.pomColor || K.pomColor);
    }
    function showModel(entry) {
      if (CM) R.remove(CM.holder);
      CM = entry && typeof entry === 'object' ? entry : null;
      if (CM) { R.add(CM.holder); CM.cur = null; hips.visible = false; R.rotation.x = 0; }
      else hips.visible = true;
    }
    function loadModel(r) {
      var url = r.model || (r.id === 'bill' ? K.model : null), h = r.height || K.modelHeight;
      if (!T.GLTFLoader || !url) { cmCache[r.id] = 'none'; return; }
      cmCache[r.id] = 'loading';
      new T.GLTFLoader().load(OS.url(url), function (gltf) {
        if (!running) return;
        var m = gltf.scene;
        var mixer = new T.AnimationMixer(m), acts = {};
        gltf.animations.forEach(function (c) {
          var n = c.name.toLowerCase();
          ['run', 'jump', 'slide', 'fall', 'idle'].forEach(function (k) { if (!acts[k] && n.indexOf(k) >= 0) acts[k] = mixer.clipAction(c); });
        });
        if (!acts.run && gltf.animations[0]) acts.run = mixer.clipAction(gltf.animations[0]);
        // measure him in his running pose, so the run's own hip offset doesn't push him off his shadow
        if (acts.run) { acts.run.play(); mixer.update(0); }
        m.updateMatrixWorld(true);
        var bx = new T.Box3(), wp = new T.Vector3(), bones = 0;
        m.traverse(function (o) { if (o.isBone) { bx.expandByPoint(o.getWorldPosition(wp)); bones++; } });
        if (!bones) bx.setFromObject(m);
        var size = bx.getSize(new T.Vector3()); if (!(size.y > 0)) { cmCache[r.id] = 'none'; return; }
        var sc = h / size.y;
        m.scale.setScalar(sc);
        m.position.set(-(bx.min.x + size.x / 2) * sc, -bx.min.y * sc, -(bx.min.z + size.z / 2) * sc);
        var turn = new T.Group(); turn.rotation.y = Math.PI; turn.add(m);          // Blender's front faces the camera; turn him to face down the street
        var holder = new T.Group(); holder.add(turn);                                // tilts at his feet for faked moves
        m.traverse(function (o) {
          if (!o.isMesh) return;
          o.frustumCulled = false; o.userData.own = true;
          // swap the model's PBR material for a cheap Lambert one with the same picture
          var ms = [].concat(o.material).map(function (mt) {
            if (mt.map) mt.map.encoding = T.LinearEncoding;
            var lm = new T.MeshLambertMaterial({ map: mt.map || null, color: mt.color ? mt.color.clone() : 0xffffff, transparent: mt.transparent, alphaTest: mt.alphaTest, side: mt.side });
            mt.dispose(); return lm;
          });
          o.material = Array.isArray(o.material) ? ms : ms[0];
        });
        if (acts.run) acts.run.stop();
        ['jump', 'slide', 'fall'].forEach(function (k) { if (acts[k]) { acts[k].setLoop(T.LoopOnce); acts[k].clampWhenFinished = true; } });
        cmCache[r.id] = { holder: holder, turn: turn, mixer: mixer, acts: acts, cur: null, models: m };
        if (runner === r) showModel(cmCache[r.id]);
      }, null, function () { cmCache[r.id] = 'none'; });
    }
    function useRunner(r) {
      runner = r; tintBuiltIn(r);
      if (!(r.id in cmCache)) loadModel(r);
      showModel(cmCache[r.id]);
    }
    function poseModel(mode, dt) {
      var want = CM.acts[mode] ? mode : (mode === 'fall' && !CM.acts.fall ? CM.cur : 'run');
      if (want && want !== CM.cur && CM.acts[want]) {
        var a = CM.acts[want]; a.reset(); a.play();
        if (CM.cur && CM.acts[CM.cur]) a.crossFadeFrom(CM.acts[CM.cur], 0.12, false);
        CM.cur = want;
      }
      var faked = !CM.acts[mode], tilt = 0, lift = 0, rate = 1;
      if (mode === 'run') rate = 0.85 + (speed - K.startSpeed) / Math.max(1, K.maxSpeed - K.startSpeed) * 0.75;
      if (mode === 'idle' && faked) rate = 0.45;
      if (mode === 'jump' && faked) { tilt = -0.3; rate = 0.35; }
      if (mode === 'slide' && faked) { tilt = 1.15; lift = 0.05; rate = 0.12; }
      if (mode === 'fall' && faked) { tilt = -1.5; lift = 0.12; rate = 0; }
      var k = Math.min(1, dt * 12);
      CM.holder.rotation.x += (tilt - CM.holder.rotation.x) * k;
      CM.holder.position.y += (lift - CM.holder.position.y) * k;
      CM.mixer.update(dt * rate);
    }

    /* ---------- worlds ----------
       city:     Bill's street, the original look.
       hoodtown: Josh's world. The hood (brick, graffiti, chain-link, corner stores) runs into
                 Chinatown (pagoda roofs, lanterns over the street, a gate on the way in) and back,
                 forever. ZONE street units of each, blending over BLEND units. */
    var ZONE = 240, BLEND = 50;
    function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
    function chinaAt(z) {                       // 0 = hood, 1 = Chinatown, in between = blending
      var s = (((-z + BLEND) % (ZONE * 2)) + ZONE * 2) % (ZONE * 2);   // the run starts in the hood
      var into = smooth((s - (ZONE - BLEND / 2)) / BLEND);
      if (s < ZONE) return Math.max(into, 1 - smooth((s + BLEND / 2) / BLEND));
      return Math.min(into, 1 - smooth((s - (ZONE * 2 - BLEND / 2)) / BLEND));
    }
    var world = 'city';
    function skinAt(z) { return world === 'hoodtown' ? (Math.random() < chinaAt(z) ? 'china' : 'hood') : world === 'cartoon' ? 'toon' : world === 'trip' ? 'trip' : ''; }

    var HOOD_SKY = new T.Color(0xb9c2cc), CHINA_SKY = new T.Color(0xffc98a), CITY_SKY = new T.Color(SKY), skyNow = new T.Color(SKY);
    var TOON_SKY = new T.Color(0xf1e4c4);
    function skyAt(z) { return world === 'hoodtown' ? skyNow.copy(HOOD_SKY).lerp(CHINA_SKY, chinaAt(z)) : world === 'cartoon' ? skyNow.copy(TOON_SKY) : world === 'trip' ? skyNow.setHSL((tripT * 0.03) % 1, 0.6, 0.76) : skyNow.copy(CITY_SKY); }

    /* textures for the hood and Chinatown (all drawn in code) */
    var brickTex = canvasTex(64, 64, function (g, w, h) {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,.18)';
      for (var y = 0; y < h; y += 8) { g.fillRect(0, y, w, 1); for (var x = (y / 8) % 2 ? 4 : 0; x < w; x += 8) g.fillRect(x, y, 1, 8); }
      // windows, one of them boarded up
      g.fillStyle = '#2b2f36'; g.fillRect(8, 10, 16, 18); g.fillRect(40, 10, 16, 18); g.fillRect(8, 38, 16, 18);
      g.fillStyle = '#9b7a4e'; g.fillRect(40, 38, 16, 18); g.fillStyle = '#6e5432'; g.fillRect(40, 42, 16, 3); g.fillRect(40, 49, 16, 3);
      g.fillStyle = '#c9ccd2'; g.fillRect(8, 26, 16, 2); g.fillRect(40, 26, 16, 2); g.fillRect(8, 54, 16, 2);
    });
    brickTex.wrapS = brickTex.wrapT = T.RepeatWrapping; brickTex.repeat.set(2, 4);
    var chinaWinTex = canvasTex(32, 32, function (g, w, h) {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#7a1414'; g.fillRect(3, 4, 11, 11); g.fillRect(18, 4, 11, 11); g.fillRect(3, 19, 11, 11); g.fillRect(18, 19, 11, 11);
      g.fillStyle = '#ffd98a'; g.fillRect(5, 6, 7, 7); g.fillRect(20, 6, 7, 7); g.fillRect(5, 21, 7, 7); g.fillRect(20, 21, 7, 7);
      g.fillStyle = '#7a1414'; g.fillRect(8, 6, 1, 7); g.fillRect(23, 6, 1, 7); g.fillRect(8, 21, 1, 7); g.fillRect(23, 21, 1, 7);
    });
    chinaWinTex.wrapS = chinaWinTex.wrapT = T.RepeatWrapping; chinaWinTex.repeat.set(2, 4);
    var tileTex = canvasTex(32, 32, function (g, w, h) {
      g.fillStyle = '#b8584a'; g.fillRect(0, 0, w, h); g.fillStyle = '#9a4537';
      for (var y = 0; y < h; y += 8) { g.fillRect(0, y, w, 1); for (var x = (y / 8) % 2 ? 4 : 0; x < w; x += 8) g.fillRect(x, y, 1, 8); }
    });
    tileTex.wrapS = tileTex.wrapT = T.RepeatWrapping; tileTex.repeat.set(2, 30);
    var crackTex = canvasTex(32, 64, function (g, w, h) {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(4, 10); g.lineTo(12, 18); g.lineTo(10, 30); g.lineTo(20, 38); g.moveTo(26, 44); g.lineTo(18, 56); g.lineTo(24, 62); g.stroke();
      g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 31, w, 2);
    });
    crackTex.wrapS = crackTex.wrapT = T.RepeatWrapping; crackTex.repeat.set(1, 8);
    // every shop sign and graffiti tag is drawn on one sheet, so a whole street of signs is one draw call
    var sheet = document.createElement('canvas'); sheet.width = 512; sheet.height = 1024;
    var sg = sheet.getContext('2d'), sx = 0, sy = 0, rowH = 0;
    function sheetAdd(w, h, draw) {
      if (sx + w > sheet.width) { sx = 0; sy += rowH + 2; rowH = 0; }
      sg.save(); sg.translate(sx, sy); sg.beginPath(); sg.rect(0, 0, w, h); sg.clip(); draw(sg, w, h); sg.restore();
      var r = { atlas: [(sx + 0.5) / sheet.width, 1 - (sy + h - 0.5) / sheet.height, (sx + w - 0.5) / sheet.width, 1 - (sy + 0.5) / sheet.height] };
      sx += w + 2; rowH = Math.max(rowH, h); return r;
    }
    function graffitiTex(seed) {
      return sheetAdd(128, 32, function (g, w, h) {
        var cols = ['#ff3fa4', '#36e0ff', '#a6ff2e', '#ffdd00', '#ff6a00', '#b26bff'], r = seed;
        function rnd() { r = (r * 9301 + 49297) % 233280; return r / 233280; }
        for (var i = 0; i < 5; i++) {
          g.strokeStyle = cols[Math.floor(rnd() * cols.length)]; g.lineWidth = 3 + rnd() * 3; g.lineCap = 'round'; g.beginPath();
          var x = rnd() * w, y = 8 + rnd() * 16; g.moveTo(x, y);
          for (var k = 0; k < 5; k++) { x += (rnd() - 0.3) * 22; y = 6 + rnd() * 20; g.lineTo(x, y); }
          g.stroke();
        }
        g.font = 'bold italic 20px Impact, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = 4; g.strokeStyle = '#111'; g.fillStyle = cols[seed % cols.length];
        var word = ['CSK', 'JOSH', 'KILLAZ', 'COLD', 'OPEN MIC', 'SHAOLIN'][seed % 6];
        g.strokeText(word, w / 2, h / 2 + 1); g.fillText(word, w / 2, h / 2 + 1);
      });
    }
    var GRAF = [1, 2, 3, 4, 5, 6].map(graffitiTex);
    function signMat(text, bg, fg, w, h, font, vertical) {
      return sheetAdd(w, h, function (g) {
        g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.strokeStyle = fg; g.lineWidth = 2; g.strokeRect(3, 3, w - 6, h - 6);
        g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
        if (vertical) { var cs = text.split(''), step = (h - 12) / cs.length; cs.forEach(function (c, i) { g.fillText(c, w / 2, 8 + step * (i + 0.5)); }); }
        else g.fillText(text, w / 2, h / 2 + 1);
      });
    }
    var HOOD_SIGNS = [['LIQUOR', '#1a1a1a', '#ff3b3b'], ['PAWN SHOP', '#ffd400', '#111'], ['24 HR DELI', '#0b3d91', '#fff'], ['CHECK CASHING', '#1f7a35', '#fff'], ['WINGS', '#c41e1e', '#ffe14d'], ['BARBER', '#fff', '#c41e1e']]
      .map(function (a) { return signMat(a[0], a[1], a[2], 128, 32, 'bold 16px Arial', false); });
    var CHINA_WIDE = [['DIM SUM', '#b3121b', '#ffd34d'], ['NOODLE HOUSE', '#14532d', '#ffd34d'], ['TEA HOUSE', '#1d1d1d', '#ffcc33'], ['KUNG FU SCHOOL', '#b3121b', '#ffd34d']]
      .map(function (a) { return signMat(a[0], a[1], a[2], 128, 32, 'bold 15px Arial', false); });
    var GATE_SIGN = signMat('CHINATOWN', '#b3121b', '#ffd34d', 128, 32, 'bold 17px Arial', false);
    var CHINA_SIGNS = [['茶', '#b3121b', '#ffd34d'], ['飯店', '#b3121b', '#ffd34d'], ['中華', '#14532d', '#ffd34d'], ['龍', '#b3121b', '#ffd34d'], ['麵', '#1d1d1d', '#ffcc33'], ['福', '#b3121b', '#ffd34d']]
      .map(function (a) { return signMat(a[0], a[1], a[2], 32, 96, 'bold 24px sans-serif', true); });
    var sheetTex = new T.CanvasTexture(sheet); sheetTex.magFilter = T.NearestFilter;
    var SHEET = new T.MeshBasicMaterial({ map: sheetTex, alphaTest: 0.1 });
    var copSignTex = canvasTex(128, 32, function (g, w, h) {
      for (var i = -2; i < 16; i++) { g.fillStyle = i % 2 ? '#111' : '#ffd400'; g.beginPath(); g.moveTo(i * 10, 0); g.lineTo(i * 10 + 10, 0); g.lineTo(i * 10 + 2, h); g.lineTo(i * 10 - 8, h); g.fill(); }
      g.fillStyle = '#ffd400'; g.fillRect(14, 9, 100, 14); g.fillStyle = '#111'; g.font = 'bold 11px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('POLICE LINE', w / 2, 16);
    });
    var noLoiterTex = canvasTex(128, 32, function (g, w, h) {
      g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c41e1e'; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, h - 4);
      g.fillStyle = '#c41e1e'; g.font = 'bold 14px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('NO LOITERING', w / 2, h / 2 + 1);
    });
    var fuTex = canvasTex(128, 40, function (g, w, h) {
      g.fillStyle = '#b3121b'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd34d'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
      g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('福 · 福 · 福', w / 2, h / 2 + 1);
    });
    var goldStripeTex = canvasTex(64, 8, function (g) { g.fillStyle = '#b3121b'; g.fillRect(0, 0, 64, 8); g.fillStyle = '#ffcc33'; for (var i = 0; i < 8; i++) g.fillRect(i * 8 + 2, 2, 4, 4); });
    var fenceTex = canvasTex(32, 32, function (g, w, h) {
      g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(190,196,204,.95)'; g.lineWidth = 1.4;
      for (var i = -32; i < 64; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 32, 32); g.stroke(); g.beginPath(); g.moveTo(i + 32, 0); g.lineTo(i, 32); g.stroke(); }
    });
    fenceTex.wrapS = fenceTex.wrapT = T.RepeatWrapping;

    var W = {
      brick: [0x9c4a3a, 0x7d3b2f, 0xb5674c, 0x8a8f96, 0x6f6a64, 0xa89a86].map(function (c) { return mat(c, { map: brickTex }); }),
      china: [0xc8302f, 0xe9dcc0, 0x2f7d5b, 0xf0c04a, 0xb52626, 0xe8e0cc].map(function (c) { return mat(c, { map: chinaWinTex }); }),
      roofG: mat(0x1f6b45), roofR: mat(0x8e1f1f), eave: mat(0x3b2a1e), trim: mat(0xd4a23a),
      hoodRoad: mat(0x3b3e44), hoodWalk: mat(0x7d8087, { map: crackTex }), chinaWalk: mat(0xffffff, { map: tileTex }),
      redPole: mat(0xb3121b), lantern: new T.MeshBasicMaterial({ color: 0xff3a2a }), lanternCap: mat(0xffcc33), wire: mat(0x222222),
      iron: mat(0x2a2c30), lamp: new T.MeshBasicMaterial({ color: 0xfff3c4 }), awning: [mat(0x1f6fb8), mat(0xc41e1e), mat(0x2f8f4e), mat(0x222222)],
      fence: new T.MeshBasicMaterial({ map: fenceTex, transparent: true, alphaTest: 0.2, side: T.DoubleSide }),
      hoop: mat(0xff6a00), board: mat(0xf4f4f4)
    };

    /* shared shapes for scenery (scaled, never rebuilt) */
    var UB = new T.BoxGeometry(1, 1, 1);
    var UBb = new T.BoxGeometry(1, 1, 1); UBb.translate(0, 0.5, 0);
    var UP = new T.PlaneGeometry(1, 1);
    var ROOF = new T.ConeGeometry(0.72, 1, 4, 1); ROOF.rotateY(Math.PI / 4); ROOF.translate(0, 0.5, 0);
    var LANT = new T.CylinderGeometry(0.22, 0.22, 0.38, 8);
    function put(parent, geo, m, w, h, d, x, y, z) { var o = new T.Mesh(geo, m.atlas ? SHEET : m); if (m.atlas) o.userData.uv = m.atlas; o.scale.set(w, h, d); o.position.set(x, y, z); parent.add(o); return o; }

    /* ---------- Mayor Will's world: an old newspaper political cartoon ----------
       Flat printed colours on cream paper, ink outlines round everything, cross-hatching,
       civic buildings with columns and domes, bunting, campaign banners and labelled obstacles
       (PORK barrels, ballot boxes, RED TAPE, BUREAUCRACY). */
    var PAPER = 0xf1e4c4, INK = new T.MeshBasicMaterial({ color: 0x1b1712, side: T.BackSide });
    var inkTex = canvasTex(64, 64, function (g, w, h) {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(40,30,20,.22)'; g.lineWidth = 1;
      for (var i = -64; i < 64; i += 5) { g.beginPath(); g.moveTo(i, h); g.lineTo(i + 20, h - 20); g.stroke(); }
      [[8, 6], [38, 6], [8, 34], [38, 34]].forEach(function (p) {
        g.fillStyle = '#f7efd9'; g.fillRect(p[0], p[1], 18, 20);
        g.strokeStyle = 'rgba(27,23,18,.55)'; g.lineWidth = 1;
        for (var k = 0; k < 20; k += 3) { g.beginPath(); g.moveTo(p[0] + k - 2, p[1] + 20); g.lineTo(p[0] + k + 4, p[1] + 12); g.stroke(); }
        g.strokeStyle = '#1b1712'; g.lineWidth = 2; g.strokeRect(p[0], p[1], 18, 20);
        g.lineWidth = 1.2; g.beginPath(); g.moveTo(p[0] + 9, p[1]); g.lineTo(p[0] + 9, p[1] + 20); g.moveTo(p[0], p[1] + 10); g.lineTo(p[0] + 18, p[1] + 10); g.stroke();
      });
    });
    inkTex.wrapS = inkTex.wrapT = T.RepeatWrapping; inkTex.repeat.set(2, 4);
    var paperTex = canvasTex(32, 64, function (g, w, h) {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(40,30,20,.16)'; g.lineWidth = 1;
      for (var i = 0; i < 5; i++) { var y = (i * 7.3 + 3) % h; g.beginPath(); g.moveTo(2 + (i * 5) % 9, y); g.lineTo(w - 2 - (i * 3) % 7, y + ((i % 3) - 1)); g.stroke(); }
    });
    paperTex.wrapS = paperTex.wrapT = T.RepeatWrapping; paperTex.repeat.set(2, 8);
    function tmat(c, map) { return new T.MeshBasicMaterial({ color: c, map: map || null }); }    // flat fill, like a printed cartoon
    var TOON = {
      walls: [0xf3ead2, 0xd9e3ea, 0xf0d3c8, 0xeadfb0, 0xdcdcd0].map(function (c) { return tmat(c, inkTex); }),
      stone: tmat(0xece3cc), dark: tmat(0x3a332b), red: tmat(0xc23b2e), blue: tmat(0x2f5a8f), white: tmat(0xf7f1e3), gold: tmat(0xd9a83a),
      road: tmat(0xd2c6a8, paperTex), walk: tmat(0xebe1c6, paperTex), line: tmat(0x1b1712), curb: tmat(0x8d8270),
      barrel: tmat(0xb8794a), bag: tmat(0xcdb27a), tape: tmat(0xd0342c), cloud: tmat(0xfffaf0), lamp: tmat(0xfff0b3)
    };
    function inkLabel(text, w, h, bg, fg, font) {
      return sheetAdd(w, h, function (g) {
        g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = '#1b1712'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, w - 3, h - 3);
        g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 1);
      });
    }
    var SERIF = 'bold 15px Georgia, "Times New Roman", serif';
    var T_FACADE = ['THE DAILY SPIN', 'TAX OFFICE', 'RED TAPE DEPT.', 'LOBBYISTS INC.', 'CAMPAIGN HQ', 'PORK BARREL CO.', 'FIRST NATL. BANK', 'HALL OF RECORDS']
      .map(function (t) { return inkLabel(t, 128, 32, '#f7efd9', '#1b1712', SERIF); });
    var T_GRAND = ['CITY HALL', 'THE CAPITOL', 'BANK', 'COURT HOUSE'].map(function (t) { return inkLabel(t, 128, 32, '#f7efd9', '#1b1712', 'bold 17px Georgia, serif'); });
    var T_BANNER = ['RE-ELECT MAYOR WILL', 'NO NEW TAXES!*', '*TERMS & CONDITIONS APPLY', 'A CHICKEN IN EVERY POT', 'VOTE EARLY, VOTE OFTEN', 'PROMISES KEPT: TBD']
      .map(function (t, i) { return inkLabel(t, 256, 32, i % 2 ? '#2f5a8f' : '#c23b2e', '#f7efd9', 'bold 18px Georgia, serif'); });
    var T_POSTER = [['VOTE', 'WILL', '#c23b2e'], ['RE-ELECT', 'WILL', '#2f5a8f'], ["HE'S ONE", 'OF US', '#c23b2e'], ['TRUST', 'ME', '#2f5a8f']].map(function (a) {
      return sheetAdd(64, 80, function (g, w, h) {
        g.fillStyle = '#f7efd9'; g.fillRect(0, 0, w, h); g.fillStyle = a[2]; g.fillRect(4, 4, w - 8, h - 8);
        g.strokeStyle = '#1b1712'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, w - 3, h - 3);
        g.fillStyle = '#f7efd9'; g.font = 'bold 13px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('★', w / 2, 18); g.fillText(a[0], w / 2, 42); g.font = 'bold 17px Georgia, serif'; g.fillText(a[1], w / 2, 62);
      });
    });
    var L_PORK = inkLabel('PORK', 64, 28, '#f7efd9', '#1b1712', 'bold 17px Georgia, serif');
    var L_VOTE = inkLabel('VOTE', 64, 28, '#f7efd9', '#c23b2e', 'bold 18px Georgia, serif');
    var L_CASH = inkLabel('$', 32, 32, '#efe2b8', '#1b1712', 'bold 22px Georgia, serif');
    var L_TAPE = inkLabel('RED TAPE', 128, 24, '#d0342c', '#f7efd9', 'bold 15px Georgia, serif');
    var L_BURO = inkLabel('BUREAUCRACY', 128, 32, '#f7efd9', '#1b1712', SERIF);
    sheetTex.needsUpdate = true;

    var COL = new T.CylinderGeometry(0.28, 0.32, 1, 8); COL.translate(0, 0.5, 0);
    var DRUM = new T.CylinderGeometry(0.5, 0.5, 1, 14); DRUM.translate(0, 0.5, 0);
    var DOME = new T.SphereGeometry(0.5, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2);
    var SPH = new T.SphereGeometry(0.5, 10, 7);
    function any(a) { return a[Math.floor(Math.random() * a.length)]; }
    // ink outline: a slightly bigger copy drawn inside out, so only its rim shows
    function outline(grp, pad) {
      pad = pad || 0.07;
      grp.children.slice().forEach(function (o) {
        if (!o.isMesh || o.material === SHEET || o.material === INK || o.userData.noInk) return;
        var gm = o.geometry; if (!gm.boundingBox) gm.computeBoundingBox();
        var sx2 = gm.boundingBox.max.x - gm.boundingBox.min.x, sy2 = gm.boundingBox.max.y - gm.boundingBox.min.y, sz2 = gm.boundingBox.max.z - gm.boundingBox.min.z;
        var hl = new T.Mesh(gm, INK); hl.position.copy(o.position); hl.rotation.copy(o.rotation);
        hl.scale.set(o.scale.x + pad * 2 / Math.max(0.01, sx2), o.scale.y + pad * 2 / Math.max(0.01, sy2), o.scale.z + pad * 2 / Math.max(0.01, sz2));
        grp.add(hl);
      });
    }
    function dressCartoon(g, deco) {
      g.userData.road.material = TOON.road; g.userData.walks.forEach(function (w) { w.material = TOON.walk; });
      var grand = 0;
      g.userData.blds.forEach(function (s0) {
        var sd = s0.side, lz = s0.z, face = sd * 5.4, rot = sd > 0 ? -Math.PI / 2 : Math.PI / 2, b = new T.Group(), lb;
        if (Math.random() < 0.3 && !grand++) {
          // a grand building: steps, columns, a frieze with its name, and a dome
          var w = 7.5, h = 6, d = 9.5, x = sd * (5.4 + w / 2);
          put(b, unitBox, TOON.stone, w + 0.4, 0.5, d + 0.6, x - sd * 0.2, 0, lz);
          put(b, unitBox, any(TOON.walls), w, h, d, x + sd * 0.4, 0.5, lz);
          for (var c = 0; c < 5; c++) put(b, COL, TOON.white, 1, h - 0.6, 1, face + sd * 0.25, 0.5, lz - d / 2 + 1.1 + c * (d - 2.2) / 4);
          put(b, UB, TOON.stone, 1.4, 0.9, d + 0.3, face + sd * 0.35, h + 0.35, lz);
          lb = put(b, UP, any(T_GRAND), 4.2, 0.75, 1, face - sd * 0.37, h + 0.35, lz); lb.rotation.y = rot;
          put(b, DRUM, TOON.stone, 3.4, 1.4, 3.4, x + sd * 0.4, h + 0.5, lz);
          put(b, DOME, Math.random() < 0.5 ? TOON.gold : TOON.blue, 3.6, 3.6, 3.6, x + sd * 0.4, h + 1.9, lz);
          put(b, UB, TOON.dark, 0.08, 1.6, 0.08, x + sd * 0.4, h + 4.4, lz);
          put(b, UB, TOON.red, 0.05, 0.5, 0.8, x + sd * 0.4, h + 4.9, lz + 0.4).userData.noInk = true;
        } else {
          // row houses and offices, each with a sign or a campaign poster
          var w2 = 4 + Math.random() * 3.5, h2 = 6 + Math.random() * 10, d2 = 8 + Math.random() * 1.5, x2 = sd * (5.4 + w2 / 2);
          put(b, unitBox, any(TOON.walls), w2, h2, d2, x2, 0, lz);
          put(b, UB, TOON.dark, w2 + 0.5, 0.35, d2 + 0.5, x2, h2 + 0.17, lz);
          if (Math.random() < 0.55) { lb = put(b, UP, any(T_FACADE), 3.4, 0.85, 1, face - sd * 0.02, 3.1, lz); lb.rotation.y = rot; }
          if (Math.random() < 0.65) { lb = put(b, UP, any(T_POSTER), 1.0, 1.25, 1, face - sd * 0.02, 1.4, lz - 2.6 + Math.random() * 1.2); lb.rotation.y = rot; }
        }
        outline(b, 0.08); deco.add(b);
      });
      // gas lamps along both sidewalks
      [-1, 1].forEach(function (sd) {
        var lp = new T.Group(), z = -CH / 2 + 7 + Math.random() * 16, x = sd * 4.9;
        put(lp, UBb, TOON.dark, 0.14, 3.6, 0.14, x, 0.2, z); put(lp, UB, TOON.lamp, 0.45, 0.55, 0.45, x, 4.05, z); put(lp, UB, TOON.dark, 0.6, 0.12, 0.6, x, 4.38, z);
        outline(lp, 0.05); deco.add(lp);
      });
      // red, white and blue bunting over the street
      var bz = -CH / 2 + 4 + Math.random() * 6, bun = new T.Group();
      put(bun, UB, TOON.dark, 11, 0.04, 0.04, 0, 6.3, bz);
      for (var f = -5; f <= 5; f++) put(bun, UB, [TOON.red, TOON.white, TOON.blue][(f + 6) % 3], 0.42, 0.5, 0.03, f * 0.9, 6.0 - Math.abs(f) * 0.03, bz);
      outline(bun, 0.03); deco.add(bun);
      // a campaign banner across the street, on some blocks
      if (Math.random() < 0.45) {
        var bn = new T.Group(), nz = -CH / 2 + 18 + Math.random() * 8;
        put(bn, UBb, TOON.dark, 0.2, 5.6, 0.2, -3.7, 0, nz); put(bn, UBb, TOON.dark, 0.2, 5.6, 0.2, 3.7, 0, nz);
        put(bn, UB, TOON.white, 7.2, 0.95, 0.06, 0, 5.0, nz);
        put(bn, UP, any(T_BANNER), 7.0, 0.85, 1, 0, 5.0, nz + 0.04);
        outline(bn, 0.05); deco.add(bn);
      }
      // puffy cartoon clouds
      for (var k2 = 0; k2 < 2; k2++) {
        var cl = new T.Group(), cx = (Math.random() < 0.5 ? -1 : 1) * (7 + Math.random() * 7), cy = 13 + Math.random() * 5, cz2 = -CH / 2 + Math.random() * CH;
        put(cl, SPH, TOON.cloud, 3.4, 2.2, 2.4, cx, cy, cz2); put(cl, SPH, TOON.cloud, 2.4, 1.8, 2, cx - 1.8, cy - 0.3, cz2); put(cl, SPH, TOON.cloud, 2.6, 1.9, 2, cx + 1.9, cy - 0.2, cz2);
        outline(cl, 0.12); deco.add(cl);
      }
    }
    // obstacles for the cartoon world (built in make() when skin is 'toon')
    function makeToon(type, g) {
      if (type === 'block') {
        var r = Math.random();
        if (r < 0.34) {                                                    // PORK barrels
          var bar = new T.Mesh(new T.CylinderGeometry(0.75, 0.68, 1.3, 14), TOON.barrel); bar.position.y = 0.65; g.add(bar);
          var bar2 = new T.Mesh(new T.CylinderGeometry(0.55, 0.5, 0.9, 12), TOON.barrel); bar2.position.set(0.05, 1.75, -0.1); g.add(bar2);
          [0.25, 1.05].forEach(function (y) { var hp = new T.Mesh(new T.CylinderGeometry(0.77, 0.77, 0.08, 14), TOON.dark); hp.position.y = y; hp.userData.noInk = true; g.add(hp); });
          var pl = new T.Mesh(new T.PlaneGeometry(0.95, 0.42), SHEET); pl.userData.uv = L_PORK.atlas; pl.position.set(0, 0.68, 0.77); g.add(pl);
        } else if (r < 0.67) {                                             // ballot box on a stand
          g.add(box(1.5, 0.5, 1.3, TOON.dark, 0, 0.25, 0));
          g.add(box(1.6, 1.3, 1.4, TOON.white, 0, 1.15, 0));
          g.add(box(1.62, 0.16, 1.42, TOON.red, 0, 0.62, 0)); g.add(box(1.62, 0.16, 1.42, TOON.blue, 0, 1.68, 0));
          g.add(box(0.8, 0.06, 0.12, TOON.dark, 0, 1.81, 0));
          var vl = new T.Mesh(new T.PlaneGeometry(1.1, 0.46), SHEET); vl.userData.uv = L_VOTE.atlas; vl.position.set(0, 1.15, 0.71); g.add(vl);
        } else {                                                           // a pile of money bags
          [[-0.45, 0.45, 0, 1.0], [0.45, 0.45, 0.1, 1.0], [0, 1.25, 0, 0.95], [0, 0.42, -0.6, 0.9]].forEach(function (p) {
            var bg = new T.Mesh(new T.SphereGeometry(0.5, 10, 7), TOON.bag); bg.scale.set(p[3], p[3] * 1.05, p[3]); bg.position.set(p[0], p[1], p[2]); g.add(bg);
            var tie = new T.Mesh(new T.CylinderGeometry(0.12, 0.2, 0.25, 8), TOON.bag); tie.position.set(p[0], p[1] + p[3] * 0.55, p[2]); g.add(tie);
            var cash = new T.Mesh(new T.PlaneGeometry(0.42, 0.42), SHEET); cash.userData.uv = L_CASH.atlas; cash.position.set(p[0], p[1], p[2] + p[3] * 0.51); g.add(cash);
          });
        }
        g.userData.d = 1.35;
      } else if (type === 'barrier') {                                     // RED TAPE across the lane
        g.add(box(0.14, 0.9, 0.14, TOON.dark, -0.85, 0.45, 0)); g.add(box(0.14, 0.9, 0.14, TOON.dark, 0.85, 0.45, 0));
        g.add(box(0.26, 0.12, 0.26, TOON.gold, -0.85, 0.95, 0)); g.add(box(0.26, 0.12, 0.26, TOON.gold, 0.85, 0.95, 0));
        g.add(box(1.75, 0.34, 0.06, TOON.tape, 0, 0.62, 0));
        var tl = new T.Mesh(new T.PlaneGeometry(1.6, 0.3), SHEET); tl.userData.uv = L_TAPE.atlas; tl.position.set(0, 0.62, 0.04); g.add(tl);
        g.userData.d = 0.3;
      } else if (type === 'bar') {                                         // BUREAUCRACY sign to slide under
        g.add(box(0.14, 1.85, 0.14, TOON.dark, -0.95, 0.92, 0)); g.add(box(0.14, 1.85, 0.14, TOON.dark, 0.95, 0.92, 0));
        g.add(box(1.95, 0.6, 0.08, TOON.white, 0, 1.45, 0));
        var bl = new T.Mesh(new T.PlaneGeometry(1.85, 0.5), SHEET); bl.userData.uv = L_BURO.atlas; bl.position.set(0, 1.45, 0.05); g.add(bl);
        g.userData.d = 0.3;
      }
      outline(g, 0.05);
    }

    /* ---------- Tidey's world: a laundromat on a bad trip ----------
       The sky melts through every colour, the road is a scrolling rainbow, giant washers and
       dryers spin their swirls, detergent jugs and towel towers lean in, laundry hangs over the
       street, bubbles float up and laundry pods drift and spin in the air. */
    var tripT = 0;
    var swirlTex = canvasTex(64, 64, function (g, w, h) {
      var cols = ['#ff3fa4', '#ffdd00', '#36e0ff', '#a6ff2e', '#b26bff', '#ff6a00'];
      for (var r = 32; r > 0; r -= 2) {
        g.fillStyle = cols[(r / 2) % cols.length]; g.beginPath();
        for (var a = 0; a <= Math.PI * 2 + 0.01; a += 0.2) { var rr = r + Math.sin(a * 3 + r * 0.4) * 2.5; g.lineTo(32 + Math.cos(a + r * 0.12) * rr, 32 + Math.sin(a + r * 0.12) * rr); }
        g.fill();
      }
    });
    var trippyRoadTex = canvasTex(64, 64, function (g, w, h) {
      var cols = ['#ff5fb8', '#ffe14d', '#4fe8ff', '#b8ff5a', '#c38bff', '#ff8a3d'];
      g.fillStyle = cols[0]; g.fillRect(0, 0, w, h);
      for (var y = -6; y < h; y += 2) {
        g.fillStyle = cols[Math.floor((y + Math.sin(y * 0.2) * 6 + 64) / 8) % cols.length]; g.beginPath();
        for (var x = 0; x <= w; x += 4) g.lineTo(x, y + Math.sin(x * 0.2 + y * 0.15) * 3);
        g.lineTo(w, y + 6); g.lineTo(0, y + 6); g.fill();
      }
    });
    trippyRoadTex.wrapS = trippyRoadTex.wrapT = T.RepeatWrapping; trippyRoadTex.repeat.set(1, 6);
    var checkTex = canvasTex(16, 16, function (g) { g.fillStyle = '#f4f0ff'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#1e1630'; g.fillRect(0, 0, 8, 8); g.fillRect(8, 8, 8, 8); });
    checkTex.wrapS = checkTex.wrapT = T.RepeatWrapping; checkTex.repeat.set(2, 30);
    var towelTex = canvasTex(16, 32, function (g, w, h) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(0, 4, w, 2); g.fillRect(0, h - 6, w, 2); for (var y = 0; y < h; y += 3) g.fillRect(0, y, w, 1); });
    var panelTex = canvasTex(64, 16, function (g, w, h) {
      g.fillStyle = '#e8e4f2'; g.fillRect(0, 0, w, h); g.fillStyle = '#2a2140'; g.fillRect(4, 4, 18, 8);
      g.fillStyle = '#7dffb0'; g.font = 'bold 7px monospace'; g.fillText('88:88', 5, 11);
      ['#ff3fa4', '#36e0ff', '#ffdd00'].forEach(function (c, i) { g.fillStyle = c; g.beginPath(); g.arc(34 + i * 10, 8, 3.5, 0, 7); g.fill(); });
    });
    function bmat(c, map) { return new T.MeshBasicMaterial({ color: c, map: map || null }); }
    var TRIP = {
      road: bmat(0xffffff, trippyRoadTex), walk: bmat(0xffffff, checkTex), line: bmat(0xffffff), curb: bmat(0xff3fa4),
      machine: [0xf6f2ff, 0xffd6ec, 0xd4f6ff, 0xeaffd2, 0xfff1c2].map(function (c) { return mat(c, { shininess: 70 }); }),
      panel: mat(0xffffff, { map: panelTex }), ring: mat(0x6c6a7a, { shininess: 90 }), swirl: bmat(0xffffff, swirlTex),
      jug: [0xff6a00, 0x2b7cff, 0xa6ff2e, 0xff3fa4, 0xb26bff].map(function (c) { return mat(c, { shininess: 80 }); }), cap: mat(0xfff7e0),
      towel: [0xff8ac8, 0x8ae8ff, 0xfff27a, 0xb5ff8a, 0xd0a8ff, 0xff9f6a].map(function (c) { return mat(c, { map: towelTex }); }),
      wire: mat(0x2a2140), pin: mat(0xd9b27c), sock: [0xff3fa4, 0x36e0ff, 0xffdd00, 0xffffff].map(function (c) { return mat(c); }),
      basket: mat(0xc98a4b), bubble: new T.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.35, depthWrite: false }),
      pod: new T.MeshPhongMaterial({ color: 0xffffff, map: swirlTex, shininess: 120, specular: new T.Color(0xffffff), transparent: true, opacity: 0.92 })
    };
    var L_JUG = ['SUDZ', 'FRESH!!', 'ULTRA', 'SPRING TRIP', 'LINT FREE'].map(function (t, i) {
      return sheetAdd(96, 40, function (g, w, h) {
        g.fillStyle = ['#ffffff', '#fff27a', '#ffffff', '#d4f6ff', '#ffd6ec'][i]; g.beginPath(); g.ellipse(w / 2, h / 2, w / 2 - 2, h / 2 - 2, 0, 0, 7); g.fill();
        g.strokeStyle = '#2a2140'; g.lineWidth = 2; g.stroke();
        g.fillStyle = '#2a2140'; g.font = 'bold italic 14px Arial Black, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, w / 2, h / 2 + 1);
      });
    });
    var L_WET = sheetAdd(64, 64, function (g, w, h) {
      g.fillStyle = '#ffdd00'; g.beginPath(); g.moveTo(w / 2, 3); g.lineTo(w - 3, h - 4); g.lineTo(3, h - 4); g.closePath(); g.fill();
      g.strokeStyle = '#1e1630'; g.lineWidth = 3; g.stroke(); g.fillStyle = '#1e1630'; g.font = 'bold 10px Arial'; g.textAlign = 'center'; g.fillText('WET', w / 2, 38); g.fillText('FLOOR', w / 2, 50);
    });
    sheetTex.needsUpdate = true;
    var CYL = new T.CylinderGeometry(0.5, 0.5, 1, 20); CYL.rotateX(Math.PI / 2);             // faces +z
    var DISC = new T.CircleGeometry(0.5, 20);
    var POD = new T.SphereGeometry(0.5, 14, 10);
    var JUG = new T.CylinderGeometry(0.5, 0.5, 1, 14); JUG.translate(0, 0.5, 0);

    // a washer or dryer, its round door facing "dir" (+1 = towards +z, or a side rotation)
    function washer(parent, x, y, z, s, rotY) {
      var gp = new T.Group(); gp.position.set(x, y, z); gp.rotation.y = rotY || 0; parent.add(gp);
      put(gp, UBb, any(TRIP.machine), s, s * 1.1, s, 0, 0, 0);
      put(gp, UB, TRIP.panel, s * 0.98, s * 0.16, 0.02, 0, s * 0.98, s / 2 + 0.01);
      put(gp, CYL, TRIP.ring, s * 0.72, s * 0.72, 0.08, 0, s * 0.47, s / 2 + 0.03);
      var d = put(gp, DISC, TRIP.swirl, s * 0.58, s * 0.58, 1, 0, s * 0.47, s / 2 + 0.08); d.rotation.z = Math.random() * 6;
      return gp;
    }
    function jug(parent, x, z, s, rotY) {
      var gp = new T.Group(); gp.position.set(x, 0, z); gp.rotation.y = rotY || 0; parent.add(gp);
      var jm = any(TRIP.jug);
      put(gp, UBb, jm, s, s * 1.5, s * 0.7, 0, 0, 0);
      put(gp, JUG, TRIP.cap, s * 0.32, s * 0.3, s * 0.32, -s * 0.22, s * 1.5, 0);
      put(gp, UB, jm, s * 0.14, s * 0.55, s * 0.18, s * 0.38, s * 1.3, 0);                 // handle
      put(gp, UP, any(L_JUG), s * 0.82, s * 0.36, 1, 0, s * 0.7, s * 0.351);
      gp.rotation.z = (Math.random() - 0.5) * 0.25;                                          // everything leans a little
      return gp;
    }
    function towels(parent, x, z, w, n) {
      var gp = new T.Group(); gp.position.set(x, 0, z); parent.add(gp);
      for (var i = 0; i < n; i++) { var t = put(gp, UBb, any(TRIP.towel), w * (0.9 + Math.random() * 0.15), w * 0.22, w * 0.75, Math.sin(i * 1.7) * w * 0.06, i * w * 0.22, 0); t.rotation.y = Math.sin(i * 2.3) * 0.15; }
      return gp;
    }
    function dressTrip(g, deco) {
      g.userData.road.material = TRIP.road; g.userData.walks.forEach(function (w) { w.material = TRIP.walk; });
      g.userData.blds.forEach(function (s0) {
        var sd = s0.side, lz = s0.z, rot = sd > 0 ? -Math.PI / 2 : Math.PI / 2, r = Math.random();
        if (r < 0.45) {                                     // a stack of giant washers and dryers
          var s = 3.2 + Math.random() * 1.5, x = sd * (5.6 + s / 2), levels = 1 + Math.floor(Math.random() * 3);
          for (var l = 0; l < levels; l++) washer(deco, x, l * s * 1.1, lz + (Math.random() - 0.5) * 2, s, rot + (Math.random() - 0.5) * 0.2);
        } else if (r < 0.75) {                              // detergent jugs taller than buildings
          var js = 3 + Math.random() * 2.5; jug(deco, sd * (5.8 + js / 2), lz, js, rot + (Math.random() - 0.5) * 0.5);
          if (Math.random() < 0.5) jug(deco, sd * (6.2 + js * 0.8), lz + 3, js * 0.7, rot - 0.4);
        } else {                                            // a tower of folded towels, or a laundry basket
          if (Math.random() < 0.6) towels(deco, sd * 8, lz, 5 + Math.random() * 1.5, 6 + Math.floor(Math.random() * 10));
          else { put(deco, UBb, TRIP.basket, 5.5, 3.2, 6, sd * 8.4, 0, lz); towels(deco, sd * 8.4, lz, 4, 3).position.y = 2.5; }
        }
      });
      // clothesline over the street with socks and shirts
      if (Math.random() < 0.7) {
        var cz = -CH / 2 + 5 + Math.random() * 20, cy = 6 + Math.random() * 1.5;
        put(deco, UB, TRIP.wire, 12, 0.05, 0.05, 0, cy, cz);
        for (var k = -5; k <= 5; k += 1 + Math.floor(Math.random() * 2)) {
          var sm = any(TRIP.sock), item = Math.random();
          if (item < 0.5) { put(deco, UB, sm, 0.35, 1.0, 0.08, k, cy - 0.55, cz); put(deco, UB, sm, 0.6, 0.3, 0.08, k + 0.15, cy - 1.0, cz); }   // sock
          else { put(deco, UB, any(TRIP.towel), 1.2, 1.1, 0.06, k, cy - 0.6, cz); put(deco, UB, any(TRIP.towel), 2.0, 0.35, 0.06, k, cy - 0.2, cz); }  // shirt
          put(deco, UB, TRIP.pin, 0.12, 0.3, 0.12, k, cy, cz);
        }
      }
      // WET FLOOR signs on the sidewalks
      if (Math.random() < 0.5) { var ws = put(deco, UP, L_WET, 0.9, 0.9, 1, (Math.random() < 0.5 ? -1 : 1) * 4.6, 0.65, -CH / 2 + Math.random() * CH); ws.rotation.y = (Math.random() - 0.5) * 0.6; }
    }
    // obstacles in the laundry world
    function makeTrip(type, g) {
      if (type === 'block') {
        var r = Math.random();
        if (r < 0.4) washer(g, 0, 0, 0, 1.75, 0);
        else if (r < 0.7) { jug(g, 0, 0, 1.25, 0); g.children[0].rotation.z = 0; }
        else towels(g, 0, 0, 1.7, 8);
        g.userData.d = 1.35;
      } else if (type === 'barrier') {                                  // a giant sock across the lane
        var sk = any(TRIP.sock);
        g.add(box(1.7, 0.5, 0.55, sk, -0.05, 0.3, 0)); g.add(box(0.55, 0.85, 0.55, sk, 0.6, 0.45, 0.25)); g.add(box(1.72, 0.14, 0.57, TRIP.machine[0], -0.05, 0.3, 0));
        g.userData.d = 0.3;
      } else if (type === 'bar') {                                      // a clothesline with a towel to slide under
        g.add(box(0.12, 2.1, 0.12, TRIP.wire, -0.95, 1.05, 0)); g.add(box(0.12, 2.1, 0.12, TRIP.wire, 0.95, 1.05, 0));
        g.add(box(1.95, 0.04, 0.04, TRIP.wire, 0, 2.05, 0));
        g.add(box(1.7, 0.75, 0.06, any(TRIP.towel), 0, 1.66, 0));
        g.add(box(0.1, 0.25, 0.1, TRIP.pin, -0.6, 2.02, 0)); g.add(box(0.1, 0.25, 0.1, TRIP.pin, 0.6, 2.02, 0));
        g.userData.d = 0.3;
      }
    }
    // things that move: bubbles drifting up and laundry pods spinning in the air (one draw call each)
    var NB = 36, NP = 10, bub = new T.InstancedMesh(POD, TRIP.bubble, NB), pods = new T.InstancedMesh(POD, TRIP.pod, NP);
    bub.frustumCulled = pods.frustumCulled = false; bub.visible = pods.visible = false; scene.add(bub); scene.add(pods);
    var bubs = [], podS = [], _o = new T.Object3D();
    for (var bi2 = 0; bi2 < NB; bi2++) bubs.push({ x: (Math.random() - 0.5) * 16, y: Math.random() * 12, z: -Math.random() * 90, s: 0.3 + Math.random() * 1.2, v: 0.6 + Math.random() });
    for (var pi2 = 0; pi2 < NP; pi2++) podS.push({ x: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 6), y: 5 + Math.random() * 8, z: -10 - Math.random() * 90, s: 1.2 + Math.random() * 1.6, a: Math.random() * 6 });
    function animTrip(dt) {
      tripT += dt;
      trippyRoadTex.offset.y = (trippyRoadTex.offset.y + dt * 0.35) % 1;
      TRIP.swirl.color.setHSL((tripT * 0.07) % 1, 0.25, 0.85); TRIP.road.color.setHSL((tripT * 0.05 + 0.5) % 1, 0.5, 0.85);
      var pz = P.z;
      bubs.forEach(function (b, i) {
        b.y += b.v * dt; if (b.y > 14 || b.z > pz + 8) { b.y = 0; b.z = pz - 20 - Math.random() * 80; b.x = (Math.random() - 0.5) * 16; }
        _o.position.set(b.x + Math.sin(tripT * 1.3 + i) * 0.4, b.y, b.z); _o.rotation.set(0, 0, 0); _o.scale.setScalar(b.s); _o.updateMatrix(); bub.setMatrixAt(i, _o.matrix);
      });
      podS.forEach(function (p, i) {
        if (p.z > pz + 10) { p.z = pz - 60 - Math.random() * 50; p.y = 5 + Math.random() * 8; }
        p.a += dt;
        _o.position.set(p.x, p.y + Math.sin(p.a * 1.4) * 0.6, p.z); _o.rotation.set(p.a * 0.7, p.a, 0); _o.scale.set(p.s, p.s * 0.62, p.s); _o.updateMatrix(); pods.setMatrixAt(i, _o.matrix);
      });
      bub.instanceMatrix.needsUpdate = true; pods.instanceMatrix.needsUpdate = true;
    }

    /* ---------- the street: chunks that leapfrog forward ---------- */
    var CH = 30, NCH = 6, chunks = [];
    var unitBox = new T.BoxGeometry(1, 1, 1); unitBox.translate(0, 0.5, 0);
    for (var ci = 0; ci < NCH; ci++) {
      var g = new T.Group();
      g.userData.road = box(6.4, 0.1, CH, M.road, 0, -0.05, 0); g.add(g.userData.road);
      g.userData.walks = [];
      [-1, 1].forEach(function (sd) {
        var wk = box(2, 0.25, CH, M.walk, sd * 4.2, 0.075, 0); g.add(wk); g.userData.walks.push(wk);
      });
      g.userData.blds = [];
      [-1, 1].forEach(function (sd) {
        for (var bi = 0; bi < 3; bi++) g.userData.blds.push({ side: sd, z: -CH / 2 + 5 + bi * 10 });
      });
      g.userData.deco = new T.Group(); g.add(g.userData.deco);
      g.position.z = -ci * CH; scene.add(g); chunks.push(g);
      dressChunk(g);
    }
    var jobs = [];
    function dressChunk(g, later) {
      var tmp = new T.Group();
      dressInto(g, tmp);
      var old = g.userData.job; if (old && !old.done) jobs.splice(jobs.indexOf(old), 1);
      var job = g.userData.job = bakeJob(tmp, g.userData.deco);
      if (later) jobs.push(job);                 // while running: bake a slice per frame, keep the old scenery till it's ready
      else runJob(job, Infinity);
    }
    function runJobs(budget) {
      var t0 = performance.now();
      while (jobs.length && performance.now() - t0 < budget) { if (runJob(jobs[0], budget - (performance.now() - t0))) jobs.shift(); }
    }
    function dressInto(g, deco) {
      var toon = world === 'cartoon', trip = world === 'trip';                      // curbs and lane lines
      var cm = toon ? TOON.curb : trip ? TRIP.curb : M.curb, lm = toon ? TOON.line : trip ? TRIP.line : M.line;
      [-1, 1].forEach(function (sd) { put(deco, UB, cm, 0.2, 0.3, CH, sd * 3.2, 0.1, 0); });
      for (var li = 0; li < 5; li++) { put(deco, UB, lm, 0.1, 0.02, 2.2, -1, 0.01, -CH / 2 + 3 + li * 6); put(deco, UB, lm, 0.1, 0.02, 2.2, 1, 0.01, -CH / 2 + 3 + li * 6); }
      if (toon) { dressCartoon(g, deco); return; }
      if (trip) { dressTrip(g, deco); return; }
      if (world !== 'hoodtown') {
        g.userData.road.material = M.road; g.userData.walks.forEach(function (w) { w.material = M.walk; });
        g.userData.blds.forEach(function (s0) {
          var w = 4 + Math.random() * 4, h = 5 + Math.random() * 14;
          put(deco, unitBox, BLD[Math.floor(Math.random() * BLD.length)], w, h, 8 + Math.random() * 2, s0.side * (5.4 + w / 2), 0, s0.z);
        });
        return;
      }
      var cz = g.position.z, cmix = chinaAt(cz);
      g.userData.road.material = W.hoodRoad;
      g.userData.walks.forEach(function (w) { w.material = cmix > 0.5 ? W.chinaWalk : W.hoodWalk; });
      g.userData.blds.forEach(function (s0) {
        var sd = s0.side, lz = s0.z, china = Math.random() < chinaAt(cz + lz);
        var w = 4 + Math.random() * 3.5, h = china ? 5 + Math.random() * 7 : 5 + Math.random() * 11, d = 8 + Math.random() * 1.5;
        var b = put(deco, unitBox, BLD[0], w, h, d, sd * (5.4 + w / 2), 0, lz);
        var face = sd * 5.4 - sd * 0.02;                      // the side of the building facing the street
        if (china) {
          b.material = W.china[Math.floor(Math.random() * W.china.length)];
          // eave all the way round, then a pagoda roof (or a flat tiled lip)
          put(deco, UB, W.eave, w + 1.2, 0.18, d + 1.2, b.position.x, h + 0.09, lz);
          put(deco, UB, Math.random() < 0.5 ? W.roofG : W.roofR, w + 1.5, 0.12, d + 1.5, b.position.x, h + 0.24, lz);
          if (Math.random() < 0.6) put(deco, ROOF, Math.random() < 0.5 ? W.roofG : W.roofR, w + 0.6, 1.4 + Math.random(), d + 0.6, b.position.x, h + 0.3, lz);
          put(deco, UB, W.trim, 0.06, 0.12, d, face - sd * 0.04, 3.2, lz);                         // gold band
          var vs = put(deco, UP, CHINA_SIGNS[Math.floor(Math.random() * CHINA_SIGNS.length)], 0.7, 2.1, 1, face - sd * 0.5, 4.4, lz - d / 2 + 1.2);
          vs.rotation.y = sd > 0 ? -Math.PI / 2 : Math.PI / 2;
          if (Math.random() < 0.6) { var ws = put(deco, UP, CHINA_WIDE[Math.floor(Math.random() * CHINA_WIDE.length)], 3.2, 0.8, 1, face - sd * 0.03, 2.5, lz + 1); ws.rotation.y = sd > 0 ? -Math.PI / 2 : Math.PI / 2; }
        } else {
          b.material = W.brick[Math.floor(Math.random() * W.brick.length)];
          // fire escape zig-zag on the front
          if (h > 9 && Math.random() < 0.7) for (var fy = 4; fy < h - 1; fy += 3) {
            put(deco, UB, W.iron, 0.9, 0.08, 2.6, face - sd * 0.45, fy, lz - 1);
            put(deco, UB, W.iron, 0.05, 1.0, 2.6, face - sd * 0.88, fy + 0.5, lz - 1);
          }
          // graffiti along the bottom
          if (Math.random() < 0.75) { var gr = put(deco, UP, GRAF[Math.floor(Math.random() * GRAF.length)], 3.6, 0.9, 1, face - sd * 0.03, 0.95, lz + (Math.random() - 0.5) * 3); gr.rotation.y = sd > 0 ? -Math.PI / 2 : Math.PI / 2; }
          // corner store: awning + sign
          if (Math.random() < 0.45) {
            put(deco, UB, W.awning[Math.floor(Math.random() * W.awning.length)], 1.1, 0.12, 3.6, face - sd * 0.55, 2.65, lz + 1.5).rotation.z = sd * 0.25;
            var hs = put(deco, UP, HOOD_SIGNS[Math.floor(Math.random() * HOOD_SIGNS.length)], 3.4, 0.85, 1, face - sd * 0.03, 3.35, lz + 1.5); hs.rotation.y = sd > 0 ? -Math.PI / 2 : Math.PI / 2;
          }
        }
      });
      // things along the sidewalks
      [-1, 1].forEach(function (sd) {
        var x = sd * 4.95;
        if (cmix > 0.5) {
          // red lamp posts with a lantern on top
          for (var k = 0; k < 2; k++) { var z = -CH / 2 + 7 + k * 15; put(deco, UBb, W.redPole, 0.14, 3.4, 0.14, x, 0.2, z); put(deco, LANT, W.lantern, 1, 1, 1, x, 3.75, z); }
        } else {
          // street lights, and chain-link between some buildings
          var z2 = -CH / 2 + 10 + Math.random() * 10;
          put(deco, UBb, W.iron, 0.12, 4.4, 0.12, x, 0.2, z2); put(deco, UB, W.iron, 0.9, 0.08, 0.12, x - sd * 0.4, 4.6, z2); put(deco, UB, W.lamp, 0.4, 0.1, 0.25, x - sd * 0.8, 4.55, z2);
          if (Math.random() < 0.5) { var f = put(deco, UP, W.fence, 7, 2.2, 1, sd * 5.3, 1.3, -CH / 2 + 3 + Math.random() * 20); f.rotation.y = Math.PI / 2; f.material.map.repeat.set(5, 1.6); }
        }
      });
      // over the street
      if (cmix > 0.5) {
        // strings of lanterns across the street
        for (var s2 = 0; s2 < 2; s2++) {
          var lz2 = -CH / 2 + 8 + s2 * 14, ly = 5.6;
          put(deco, UB, W.wire, 11, 0.03, 0.03, 0, ly + 0.4, lz2);
          for (var q = -2; q <= 2; q++) { put(deco, LANT, W.lantern, 1, 1, 1, q * 1.6, ly + 0.05 + Math.abs(q) * 0.08, lz2); put(deco, UB, W.lanternCap, 0.3, 0.06, 0.3, q * 1.6, ly + 0.28 + Math.abs(q) * 0.08, lz2); }
        }
      } else if (Math.random() < 0.35) {
        // sneakers on a power line
        var pz = -CH / 2 + 5 + Math.random() * 20;
        put(deco, UB, W.wire, 11, 0.05, 0.05, 0, 6.2, pz);
        put(deco, UB, M.shoe, 0.16, 0.12, 0.34, -0.5, 5.75, pz); put(deco, UB, W.board, 0.16, 0.12, 0.34, -0.25, 5.65, pz);
      }
      // the Chinatown gate where you cross in (and out)
      var c0 = cz + CH / 2, c1 = cz - CH / 2;           // this chunk covers z from c1 to c0
      for (var gs = Math.max(1, Math.ceil((BLEND - c0) / ZONE)); BLEND - gs * ZONE >= c1; gs++) {
        var gz = BLEND - gs * ZONE - cz;
        put(deco, UBb, W.redPole, 0.45, 6.2, 0.45, -3.7, 0, gz); put(deco, UBb, W.redPole, 0.45, 6.2, 0.45, 3.7, 0, gz);
        put(deco, UB, W.redPole, 8.6, 0.4, 0.5, 0, 5.4, gz); put(deco, UB, W.trim, 3.2, 0.8, 0.12, 0, 4.8, gz + 0.25); put(deco, UP, GATE_SIGN, 3, 0.7, 1, 0, 4.8, gz + 0.32);
        put(deco, UB, W.roofG, 9.8, 0.22, 1.4, 0, 6.35, gz); put(deco, ROOF, W.roofG, 9.0, 0.9, 1.2, 0, 6.45, gz);
      }
    }
    function setWorld(w) {
      world = w;
      chunks.forEach(function (g) { dressChunk(g); });
    }

    /* ---------- obstacles + tickets (pooled) ---------- */
    var pools = {}, live = [];
    var O = {
      car: [mat(0x6d3b8c), mat(0x2b5f9e), mat(0x8c8c8c), mat(0x9e2b2b)], glass: mat(0x22303d), tire: mat(0x151515), can: mat(0x4f5a52),
      cop: mat(0xffffff, { map: copSignTex }), noLoiter: mat(0xffffff, { map: noLoiterTex }), saw: mat(0xd8d8d8),
      stall: mat(0x8a5a2b), cabbage: mat(0x7fbf3f), orange: mat(0xff9a1f), redBox: mat(0xc41e1e), goldBox: mat(0xf0c04a),
      redWood: mat(0xffffff, { map: goldStripeTex }), fu: mat(0xffffff, { map: fuTex }), redPost: mat(0xb3121b), awn: mat(0xc41e1e)
    };
    function make(type, skin) {
      var g = new T.Group();
      if (skin === 'trip' && type !== 'ticket') makeTrip(type, g);
      else if (skin === 'toon' && type !== 'ticket') makeToon(type, g);
      else if (skin === 'hood' && type === 'block') {
        if (Math.random() < 0.5) {                                          // beat-up car parked in the lane
          var cm = O.car[Math.floor(Math.random() * O.car.length)];
          g.add(box(1.7, 0.75, 2.7, cm, 0, 0.62, 0)); g.add(box(1.5, 0.6, 1.4, O.glass, 0, 1.3, 0.15)); g.add(box(1.52, 0.08, 1.42, cm, 0, 1.64, 0.15));
          [[-0.85, -0.9], [0.85, -0.9], [-0.85, 0.9], [0.85, 0.9]].forEach(function (w) { g.add(box(0.22, 0.5, 0.5, O.tire, w[0], 0.25, w[1])); });
        } else {                                                            // dumpster with trash cans
          g.add(box(1.7, 1.5, 2.2, M.dumpster, 0, 0.75, 0.2)); g.add(box(1.8, 0.12, 2.3, M.lid, 0, 1.56, 0.2));
          g.add(box(0.6, 0.9, 0.6, O.can, -0.5, 0.45, -1.1)); g.add(box(0.6, 0.9, 0.6, O.can, 0.45, 0.45, -1.15));
        }
        g.userData.d = 1.35;
      } else if (skin === 'hood' && type === 'barrier') {               // police sawhorse
        g.add(box(1.8, 0.3, 0.1, O.cop, 0, 0.72, 0)); g.add(box(1.8, 0.3, 0.1, O.cop, 0, 0.32, 0));
        g.add(box(0.1, 0.9, 0.5, O.saw, -0.8, 0.45, 0)); g.add(box(0.1, 0.9, 0.5, O.saw, 0.8, 0.45, 0));
        g.userData.d = 0.3;
      } else if (skin === 'hood' && type === 'bar') {
        g.add(box(1.9, 0.55, 0.1, O.noLoiter, 0, 1.4, 0));
        g.add(box(0.1, 1.7, 0.1, M.pole, -0.95, 0.85, 0)); g.add(box(0.1, 1.7, 0.1, M.pole, 0.95, 0.85, 0));
        g.userData.d = 0.3;
      } else if (skin === 'china' && type === 'block') {
        if (Math.random() < 0.5) {                                          // produce stall under a red awning
          g.add(box(1.7, 0.9, 2.4, O.stall, 0, 0.45, 0));
          g.add(box(0.75, 0.3, 1.0, O.cabbage, -0.42, 1.05, -0.6)); g.add(box(0.75, 0.3, 1.0, O.orange, 0.42, 1.05, -0.6)); g.add(box(0.75, 0.3, 1.0, O.orange, -0.42, 1.05, 0.6)); g.add(box(0.75, 0.3, 1.0, O.cabbage, 0.42, 1.05, 0.6));
          g.add(box(0.08, 1.2, 0.08, O.redPost, -0.8, 1.5, -1.1)); g.add(box(0.08, 1.2, 0.08, O.redPost, 0.8, 1.5, -1.1)); g.add(box(1.9, 0.1, 2.6, O.awn, 0, 2.12, 0));
        } else {                                                            // a stack of red and gold boxes
          g.add(box(1.6, 0.8, 1.6, O.redBox, 0, 0.4, 0)); g.add(box(1.4, 0.7, 1.4, O.goldBox, 0.05, 1.15, 0.1)); g.add(box(1.1, 0.6, 1.1, O.redBox, -0.05, 1.8, 0));
          g.children[1].rotation.y = 0.25;
        }
        g.userData.d = 1.35;
      } else if (skin === 'china' && type === 'barrier') {              // low red fence with gold studs
        g.add(box(1.8, 0.3, 0.12, O.redWood, 0, 0.72, 0)); g.add(box(1.8, 0.3, 0.12, O.redWood, 0, 0.32, 0));
        g.add(box(0.14, 0.95, 0.4, O.redPost, -0.8, 0.47, 0)); g.add(box(0.14, 0.95, 0.4, O.redPost, 0.8, 0.47, 0));
        g.userData.d = 0.3;
      } else if (skin === 'china' && type === 'bar') {                  // hanging banner
        g.add(box(1.9, 0.6, 0.08, O.fu, 0, 1.42, 0));
        g.add(box(0.12, 1.75, 0.12, O.redPost, -0.95, 0.87, 0)); g.add(box(0.12, 1.75, 0.12, O.redPost, 0.95, 0.87, 0));
        g.add(box(0.3, 0.12, 0.3, O.goldBox, -0.95, 1.78, 0)); g.add(box(0.3, 0.12, 0.3, O.goldBox, 0.95, 1.78, 0));
        g.userData.d = 0.3;
      } else if (type === 'block') {
        if (Math.random() < 0.5) { g.add(box(1.7, 1.9, 2.6, M.dumpster, 0, 0.95, 0)); g.add(box(1.8, 0.12, 2.7, M.lid, 0, 1.96, 0)); }
        else { g.add(box(1.6, 1.0, 1.6, M.crate, 0, 0.5, 0)); g.add(box(1.5, 1.0, 1.5, M.crate, 0, 1.5, 0.1)); g.children[1].rotation.y = 0.3; }
        g.userData.d = 1.35;
      } else if (type === 'barrier') {
        g.add(box(1.8, 0.28, 0.12, M.stripe, 0, 0.72, 0)); g.add(box(1.8, 0.28, 0.12, M.stripe, 0, 0.32, 0));
        g.add(box(0.1, 0.9, 0.5, M.pole, -0.8, 0.45, 0)); g.add(box(0.1, 0.9, 0.5, M.pole, 0.8, 0.45, 0));
        g.userData.d = 0.3;
      } else if (type === 'bar') {
        g.add(box(1.9, 0.55, 0.1, M.sign, 0, 1.4, 0));
        g.add(box(0.1, 1.7, 0.1, M.pole, -0.95, 0.85, 0)); g.add(box(0.1, 1.7, 0.1, M.pole, 0.95, 0.85, 0));
        g.userData.d = 0.3;
      } else if (type === 'ticket') {
        g.add(new T.Mesh(new T.PlaneGeometry(0.8, 0.42), M.ticket));
        g.userData.d = 0.4;
      }
      if (type !== 'ticket') {
        var parts = g; g = new T.Group(); g.userData = parts.userData; bake(parts, g);
        parts.traverse(function (o) { if (o.geometry && SHARED.indexOf(o.geometry) < 0) o.geometry.dispose(); });
      }
      g.userData.type = type; g.userData.pool = type + (type === 'ticket' ? '' : ':' + (skin || '')); scene.add(g); return g;
    }
    var SHARED = [UB, UBb, UP, ROOF, LANT, COL, DRUM, DOME, SPH, CYL, DISC, POD, JUG, unitBox];
    // build a stock of this world's obstacles before the run, so none are built mid-run (that causes hiccups),
    // and have the phone prepare every material once while the title screen is up
    var warmed = {};
    function warm() {
      if (warmed[world]) return; warmed[world] = true;
      var skins = world === 'hoodtown' ? ['hood', 'china'] : [skinAt(0)], made = [];
      skins.forEach(function (sk) {
        [['block', 7], ['barrier', 4], ['bar', 4]].forEach(function (tn) {
          var key = tn[0] + ':' + sk, p = pools[key] || (pools[key] = []);
          while (p.length < tn[1]) { var o = make(tn[0], sk); o.visible = false; p.push(o); made.push(o); }
        });
      });
      var tp = pools.ticket || (pools.ticket = []);
      while (tp.length < 36) { var t = make('ticket', ''); t.visible = false; tp.push(t); made.push(t); }
      made.forEach(function (o) { o.visible = true; o.position.set(0, -50, cam.position.z); });
      try { renderer.compile(scene, cam); } catch (e) {}
      made.forEach(function (o) { o.visible = false; });
    }
    function get(type, x, y, z) {
      var skin = type === 'ticket' ? '' : skinAt(z), key = type + (type === 'ticket' ? '' : ':' + skin);
      var p = pools[key] || (pools[key] = []), o = p.pop() || make(type, skin);
      o.visible = true; o.position.set(x, y || 0, z); o.rotation.set(0, 0, 0); o.userData.got = false; live.push(o); return o;
    }
    function free(o) { o.visible = false; (pools[o.userData.pool] = pools[o.userData.pool] || []).push(o); }

    var nextZ, rows;
    function spawnRow(z, early) {
      var lanes = [null, null, null], r = Math.random(), i;
      function one(t) { lanes[Math.floor(Math.random() * 3)] = t; }
      function shuffle(a) { for (var j = a.length - 1; j > 0; j--) { var k = Math.floor(Math.random() * (j + 1)), t = a[j]; a[j] = a[k]; a[k] = t; } return a; }
      if (early || r < 0.28) one(['block', 'barrier', 'bar', 'block'][Math.floor(Math.random() * 4)]);
      else if (r < 0.48) { lanes = shuffle(['block', 'block', null]); }
      else if (r < 0.6) lanes = ['barrier', 'barrier', 'barrier'];
      else if (r < 0.72) lanes = ['bar', 'bar', 'bar'];
      else if (r < 0.88) lanes = shuffle(['block', 'barrier', Math.random() < 0.5 ? 'bar' : null]);
      else lanes = shuffle(['barrier', 'bar', 'block']);
      for (i = 0; i < 3; i++) if (lanes[i]) get(lanes[i], LANES[i], 0, z);
      // tickets lead you to a way through
      var safe = [], pref = [null, 'barrier', 'bar'];
      for (var q = 0; q < pref.length && !safe.length; q++) for (i = 0; i < 3; i++) if (lanes[i] === pref[q]) safe.push(i);
      var lane = safe[Math.floor(Math.random() * safe.length)], kind = lanes[lane];
      if (Math.random() < 0.85) {
        var n = 5, gap = Math.min(2.6, rows.gap / 7);
        for (i = 0; i < n; i++) {
          // over a barrier: an arc you jump through; under a sign: a low line; open lane: a line leading up to the row
          var tz = kind === 'barrier' || kind === 'bar' ? z + (i - 2) * gap : z + (i + 1) * gap, y = 1.0;
          if (kind === 'barrier') y = 1.0 + Math.max(0, 1.1 - Math.abs(i - 2) * 0.45);
          if (kind === 'bar') y = 0.55;
          get('ticket', LANES[lane], y, tz);
        }
      }
    }

    /* ---------- game state ---------- */
    function bestKey() { return ID + ':best' + (runner && runner.id !== 'bill' ? ':' + runner.id : ''); }   // Bill keeps the old best
    var pickI = Math.max(0, RUNNERS.map(function (r) { return r.id; }).indexOf(OS.store.get(ID + ':runner', RUNNERS[0].id)));
    useRunner(RUNNERS[pickI]); setWorld(runner.world || 'city');
    var state = 'title', best = OS.store.get(bestKey(), { tickets: 0, meters: 0 });
    var P, speed, dist, tix, runT, overT, phase = 0, camShake = 0;
    function reset() {
      live.slice().forEach(free); live = [];
      P = { lane: 1, x: 0, y: 0, vy: 0, z: 0, slideT: 0, air: false, dead: false };
      speed = K.startSpeed; dist = 0; tix = 0; runT = 0;
      rows = { gap: 18 }; nextZ = -40;
      jobs.length = 0;
      chunks.forEach(function (g, i) { g.position.z = -i * CH + CH / 2 - 8; dressChunk(g); });
      warm();
      var sk = skyAt(0); scene.background.copy(sk); scene.fog.color.copy(sk);
      hudT.textContent = '0'; hudM.textContent = '0 m';
    }
    reset();

    function title() {
      state = 'title';
      over.className = 'td-over on low'; root.classList.add('td-title');
      var many = RUNNERS.length > 1;
      over.innerHTML = '<div class="td-card"><h1>' + OS.esc(K.name) + '</h1>' +
        (many ? '<div class="td-pick"><button class="td-prev" aria-label="Previous runner">&#9664;</button>' +
          '<div class="td-who"><b>' + OS.esc(runner.name) + '</b><small>' + OS.esc(runner.worldName || '') + '</small></div>' +
          '<button class="td-next" aria-label="Next runner">&#9654;</button></div>' +
          '<div class="td-dots">' + RUNNERS.map(function (r, i) { return '<i class="' + (i === pickI ? 'on' : '') + '"></i>'; }).join('') + '</div>' : '') +
        '<p>Swipe ← → to switch lanes<br>Swipe ↑ or tap to jump · swipe ↓ to slide</p>' +
        '<p class="td-best">Best: <b>' + best.tickets + '</b> tickets · ' + best.meters + ' m</p>' +
        '<p class="td-pay">Every ticket you grab is a Drink Ticket.</p>' +
        '<button class="td-go">RUN</button></div>';
      over.querySelector('.td-go').onclick = function (e) { e.stopPropagation(); start(); };
      if (many) {
        over.querySelector('.td-prev').onclick = function (e) { e.stopPropagation(); pick(-1); };
        over.querySelector('.td-next').onclick = function (e) { e.stopPropagation(); pick(1); };
      }
    }
    function pick(step) {
      pickI = (pickI + step + RUNNERS.length) % RUNNERS.length;
      useRunner(RUNNERS[pickI]); OS.store.set(ID + ':runner', runner.id);
      best = OS.store.get(bestKey(), { tickets: 0, meters: 0 });
      if (world !== (runner.world || 'city')) { world = runner.world || 'city'; reset(); }
      SFX.lane(); title();
    }
    function start() {
      reset(); state = 'play'; over.className = 'td-over'; over.innerHTML = ''; root.classList.remove('td-title');
      SFX.start(); OS.emit('game-start:' + ID);
    }
    function crash() {
      if (P.dead || (OS.debugDash && OS.debugDash.god)) return;      // god: test hook, never set in normal play
      P.dead = true; state = 'dying'; overT = 1.3; camShake = 0.35; SFX.crash();
      try { navigator.vibrate && navigator.vibrate(120); } catch (e) {}
      var m = Math.floor(dist), newBest = tix > best.tickets || (tix === best.tickets && m > best.meters);
      if (newBest) { best = { tickets: tix, meters: Math.max(m, best.meters) }; OS.store.set(bestKey(), best); }
      else if (m > best.meters) { best.meters = m; OS.store.set(bestKey(), best); }
      OS.emit('game-over:' + ID, { tickets: tix, meters: m, best: best.tickets });
      (K.rewards || []).forEach(function (r) {
        var k = ID + ':' + (r.id || r.tickets);
        if (best.tickets >= r.tickets && !OS.flag(k)) { OS.setFlag(k); OS.run(r.action); }
      });
      setTimeout(function () {
        if (state !== 'dying') return;
        state = 'over'; over.className = 'td-over on';
        over.innerHTML = '<div class="td-card"><h2>WIPEOUT</h2>' +
          '<div class="td-big"><i></i>' + tix + '</div><p>' + m + ' m</p>' +
          (newBest && tix ? '<p class="td-new">NEW BEST!</p>' : '<p class="td-best">Best: ' + best.tickets + ' tickets</p>') +
          '<button class="td-go">RUN AGAIN</button></div>';
        over.querySelector('.td-go').onclick = function (e) { e.stopPropagation(); start(); };
      }, 1100);
    }

    /* ---------- input: swipes, taps, keys ---------- */
    function act(a) {
      if (state !== 'play') return;
      if (a === 'left' && P.lane > 0) { P.lane--; SFX.lane(); }
      else if (a === 'right' && P.lane < 2) { P.lane++; SFX.lane(); }
      else if (a === 'up' && !P.air) { P.vy = 9.6; P.air = true; P.slideT = 0; SFX.jump(); }
      else if (a === 'down') { if (P.air) P.vy = -16; P.slideT = 0.62; SFX.slide(); }
    }
    var sx = null, sy = null, swiped = false;
    function down(x, y) { sx = x; sy = y; swiped = false; }
    function move(x, y) {
      if (sx == null || swiped) return;
      var dx = (x - sx) / (OS.scale || 1), dy = (y - sy) / (OS.scale || 1);
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
      swiped = true;
      act(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down'));
    }
    function up() { if (sx != null && !swiped) act('up'); sx = null; }
    cv.addEventListener('touchstart', function (e) { var t = e.touches[0]; down(t.clientX, t.clientY); e.preventDefault(); }, { passive: false });
    cv.addEventListener('touchmove', function (e) { var t = e.touches[0]; move(t.clientX, t.clientY); e.preventDefault(); }, { passive: false });
    cv.addEventListener('touchend', function (e) { up(); e.preventDefault(); }, { passive: false });
    cv.addEventListener('mousedown', function (e) { down(e.clientX, e.clientY); });
    window.addEventListener('mousemove', onMM); window.addEventListener('mouseup', onMU);
    function onMM(e) { if (sx != null) move(e.clientX, e.clientY); }
    function onMU() { if (sx != null) up(); }
    function onKey(e) {
      var m = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ' ': 'up', ArrowDown: 'down', s: 'down' }[e.key];
      if (!m) return;
      if (state === 'title' && (m === 'left' || m === 'right') && RUNNERS.length > 1) { pick(m === 'left' ? -1 : 1); return; }
      if (state === 'title' || state === 'over') { if (m === 'up') start(); return; }
      act(m); e.preventDefault();
    }
    window.addEventListener('keydown', onKey);

    /* ---------- update ---------- */
    var G = 30, HALF_W = 0.42;
    function update(dt) {
      phase += dt * (state === 'play' ? speed * 0.62 : 3);
      if (state === 'play') {
        runT += dt; speed = Math.min(K.maxSpeed, K.startSpeed + runT * K.speedUp);
        rows.gap = Math.max(15, speed * 1.25);
        var dz = speed * dt, prevZ = P.z; P.z -= dz; dist += dz * 0.5;
        // lanes
        P.x += (LANES[P.lane] - P.x) * Math.min(1, dt * 14);
        // jump / slide
        if (P.air) { P.vy -= G * dt; P.y += P.vy * dt; if (P.y <= 0) { P.y = 0; P.vy = 0; P.air = false; } }
        if (P.slideT > 0) P.slideT -= dt;
        // spawn ahead
        while (nextZ > P.z - 115) { spawnRow(nextZ, dist < 120); nextZ -= rows.gap * (0.8 + Math.random() * 0.5); }
        // hits
        var sliding = P.slideT > 0 && !P.air, top = P.y + (sliding ? 0.9 : 1.95);
        for (var i = 0; i < live.length; i++) {
          var o = live[i], t = o.userData.type, d = o.userData.d;
          if (o.position.z < P.z - d - 0.3 || o.position.z > prevZ + d + 0.3) continue;      // swept, so nothing gets skipped at top speed
          var dxl = Math.abs(o.position.x - P.x);
          if (t === 'ticket') {
            if (!o.userData.got && dxl < 0.9 && Math.abs(o.position.y - (P.y + (sliding ? 0.5 : 1.0))) < 0.95) { o.userData.got = true; o.visible = false; tix++; hudT.textContent = tix; SFX.ticket(tix); bump(); }
            continue;
          }
          if (dxl > 0.9 + HALF_W - 0.25) continue;
          if (t === 'block') crash();
          else if (t === 'barrier' && P.y < 0.85) crash();
          else if (t === 'bar' && top > 1.1) crash();
          if (P.dead) break;
        }
        hudM.textContent = Math.floor(dist) + ' m';
      } else if (state === 'dying') {
        P.z -= Math.max(0, speed * 0.25) * dt; speed *= Math.pow(0.02, dt);
      }
      // recycle stuff behind the camera
      for (var j = live.length - 1; j >= 0; j--) { if (live[j].position.z > P.z + 9) { free(live[j]); live.splice(j, 1); } }
      chunks.forEach(function (g) { if (g.position.z - CH / 2 > P.z + 12) { g.position.z -= CH * NCH; dressChunk(g, true); } });
      runJobs(3);
      // spin tickets
      var spin = performance.now() / 300;
      live.forEach(function (o) { if (o.userData.type === 'ticket') o.rotation.y = spin + o.position.z * 0.3; });

      // runner
      R.position.set(P.x, P.y, P.z);
      R.rotation.z = (P.x - LANES[P.lane]) * 0.12;
      var mode = state === 'title' ? 'idle' : P.dead ? 'fall' : P.air ? 'jump' : P.slideT > 0 ? 'slide' : 'run';
      if (CM) poseModel(mode, dt);
      else pose(phase, mode, mode === 'run' ? Math.min(1, dt * 18) : Math.min(1, dt * 12));
      shadow.position.set(P.x, 0.03, P.z); var sc = Math.max(0.4, 1 - P.y * 0.25); shadow.scale.set(sc, sc, sc);

      // camera: behind and above, looking down the street (closer and in front of him on the title screen)
      var tx, ty, tz, lx, ly, lz;
      if (state === 'title') { tx = 0; ty = 1.7; tz = P.z - 4.8; lx = 0; ly = 0.05; lz = P.z; }
      else { tx = P.x * 0.55; ty = 4.1; tz = P.z + 6.4; lx = P.x * 0.35; ly = 1.0; lz = P.z - 7; }
      var ck = Math.min(1, dt * (state === 'title' ? 3 : 7));
      cam.position.x += (tx - cam.position.x) * ck; cam.position.y += (ty - cam.position.y) * ck; cam.position.z += (tz - cam.position.z) * Math.min(1, dt * 12);
      if (camShake > 0) { camShake -= dt; cam.position.x += (Math.random() - 0.5) * camShake; cam.position.y += (Math.random() - 0.5) * camShake; }
      look.x += (lx - look.x) * ck; look.y += (ly - look.y) * ck; look.z = lz;
      cam.lookAt(look);
      bub.visible = pods.visible = world === 'trip';
      if (world === 'trip') animTrip(dt);
      if (world !== 'city') { var sk = skyAt(P.z - 20); scene.background.lerp(sk, Math.min(1, dt * 2)); scene.fog.color.copy(scene.background); }
      sun.position.set(P.x + 3, 10, P.z - 4); sun.target.position.set(P.x, 0, P.z - 8); sun.target.updateMatrixWorld();
    }
    var look = new T.Vector3(0, 1.3, -5);
    cam.position.set(0, 2.2, -4.6);
    var bumpT = 0, hudBox = root.querySelector('.td-tix');
    function bump() { hudBox.classList.remove('pop'); void hudBox.offsetWidth; hudBox.classList.add('pop'); }

    /* ---------- loop ---------- */
    var raf = 0, last = 0, running = true, perf = { t: 0, n: 0 };
    function frame(t) {
      if (!running) return;
      raf = requestAnimationFrame(frame);
      if (document.hidden) { last = t; return; }
      var raw = (t - (last || t)) / 1000, dt = Math.min(1 / 30, raw); last = t;
      // if the phone keeps missing frames while you run, draw at a lower resolution
      if (state === 'play' && raw > 0 && raw < 0.5) {
        perf.t += raw; perf.n++;
        if (perf.t > 1.5) { if (perf.t / perf.n > 0.021 && prCap > 0.75) { prCap = Math.max(0.75, prCap - 0.25); resize(); } perf.t = perf.n = 0; }
      }
      update(dt);
      renderer.render(scene, cam);
    }
    raf = requestAnimationFrame(frame);
    title();

    OS.debugDash = { god: false, info: function () { return { pr: renderer.getPixelRatio(), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, progs: (renderer.info.programs || []).length }; }, pick: function (i) { pick(i); }, P: function () { return P; }, world: function () { return world; }, act: act, start: start, state: function () { return { state: state, tix: tix, dist: dist, speed: speed, P: P, live: live.length }; }, crash: crash, live: function () { return live.filter(function (o) { return o.visible; }).map(function (o) { return { t: o.userData.type, x: o.position.x, y: o.position.y, z: o.position.z }; }); } };
    return {
      back: function () { if (state === 'play') { crash(); return true; } return false; },
      close: function () {
        running = false; cancelAnimationFrame(raf);
        window.removeEventListener('resize', resize); window.removeEventListener('keydown', onKey);
        window.removeEventListener('mousemove', onMM); window.removeEventListener('mouseup', onMU);
        scene.traverse(function (o) {
          if (o.geometry) o.geometry.dispose();
          if (o.isMesh && o.userData.own) [].concat(o.material).forEach(function (mt) { if (mt.map) mt.map.dispose(); mt.dispose(); });
        });
        Object.keys(cmCache).forEach(function (k) { var e = cmCache[k]; if (e && typeof e === 'object') e.models.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.isMesh) [].concat(o.material).forEach(function (mt) { if (mt.map) mt.map.dispose(); mt.dispose(); }); }); });
        function dm(m) { if (m.map) m.map.dispose(); m.dispose(); }
        [W, O].forEach(function (set) { Object.keys(set).forEach(function (k) { [].concat(set[k]).forEach(dm); }); });
        dm(SHEET); Object.keys(bakeMats).forEach(function (k) { bakeMats[k].dispose(); });
        [UB, UBb, UP, ROOF, LANT, COL, DRUM, DOME, SPH, CYL, DISC, POD, JUG].forEach(function (gm) { gm.dispose(); });
        Object.keys(TRIP).forEach(function (k) { [].concat(TRIP[k]).forEach(dm); }); [swirlTex, trippyRoadTex, checkTex, towelTex, panelTex].forEach(function (t) { t.dispose(); });
        Object.keys(TOON).forEach(function (k) { [].concat(TOON[k]).forEach(dm); }); INK.dispose(); inkTex.dispose(); paperTex.dispose();
        [brickTex, chinaWinTex, tileTex, crackTex, copSignTex, noLoiterTex, fuTex, goldStripeTex, fenceTex].forEach(function (t) { t.dispose(); });
        Object.keys(M).forEach(function (k) { M[k].dispose(); }); BLD.forEach(function (m) { m.dispose(); });
        [winTex, stripeTex, ticketTex, signTex].forEach(function (t) { t.dispose(); });
        renderer.dispose(); try { renderer.forceContextLoss(); } catch (e) {}
      }
    };
  }
})();
