/* =====================================================================
   OPEN MIC RUN world: the Spin Cycle (Tidey).
   Loaded only when Tidey is picked; everything it makes is thrown away when you switch runner.
   ===================================================================== */
(window.TD_WORLDS = window.TD_WORLDS || {}).trip = function (A) {
  'use strict';
  var T = A.T, canvasTex = A.canvasTex, mat = A.mat, box = A.box, put = A.put, any = A.any;
  var UB = A.UB, UBb = A.UBb, UP = A.UP, unitBox = A.unitBox, CH = A.CH, M = A.M, BLD = A.BLD;
  var S = A.makeSheet(512, 256), sheetAdd = S.add, SHEET = S.mat;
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
    function bmat(c, map) { return A.basic({ color: c, map: map || null }); }
    var TRIP = {
      road: bmat(0xffffff, trippyRoadTex), walk: bmat(0xffffff, checkTex), line: bmat(0xffffff), curb: bmat(0xff3fa4),
      machine: [0xf6f2ff, 0xffd6ec, 0xd4f6ff, 0xeaffd2, 0xfff1c2].map(function (c) { return mat(c, { shininess: 70 }); }),
      panel: mat(0xffffff, { map: panelTex }), ring: mat(0x6c6a7a, { shininess: 90 }), swirl: bmat(0xffffff, swirlTex),
      jug: [0xff6a00, 0x2b7cff, 0xa6ff2e, 0xff3fa4, 0xb26bff].map(function (c) { return mat(c, { shininess: 80 }); }), cap: mat(0xfff7e0),
      towel: [0xff8ac8, 0x8ae8ff, 0xfff27a, 0xb5ff8a, 0xd0a8ff, 0xff9f6a].map(function (c) { return mat(c, { map: towelTex }); }),
      wire: mat(0x2a2140), pin: mat(0xd9b27c), sock: [0xff3fa4, 0x36e0ff, 0xffdd00, 0xffffff].map(function (c) { return mat(c); }),
      basket: mat(0xc98a4b), bubble: A.basic({ color: 0xdff6ff, transparent: true, opacity: 0.35, depthWrite: false }),
      pod: A.phong({ color: 0xffffff, map: swirlTex, shininess: 120, specular: new T.Color(0xffffff), transparent: true, opacity: 0.92 })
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
    var CYL = A.geo(new T.CylinderGeometry(0.5, 0.5, 1, 20)); CYL.rotateX(Math.PI / 2);             // faces +z
    var DISC = A.geo(new T.CircleGeometry(0.5, 20));
    var POD = A.geo(new T.SphereGeometry(0.5, 14, 10));
    var JUG = A.geo(new T.CylinderGeometry(0.5, 0.5, 1, 14)); JUG.translate(0, 0.5, 0);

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
    bub.frustumCulled = pods.frustumCulled = false; A.scene.add(bub); A.scene.add(pods);
    var bubs = [], podS = [], _o = new T.Object3D();
    for (var bi2 = 0; bi2 < NB; bi2++) bubs.push({ x: (Math.random() - 0.5) * 16, y: Math.random() * 12, z: -Math.random() * 90, s: 0.3 + Math.random() * 1.2, v: 0.6 + Math.random() });
    for (var pi2 = 0; pi2 < NP; pi2++) podS.push({ x: (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 6), y: 5 + Math.random() * 8, z: -10 - Math.random() * 90, s: 1.2 + Math.random() * 1.6, a: Math.random() * 6 });
    function animTrip(dt, P) {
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

    var skyNow = new T.Color();
    return {
      skins: ['trip'], skin: function () { return 'trip'; }, sky: function () { return skyNow.setHSL((tripT * 0.03) % 1, 0.6, 0.76); },
      dress: dressTrip, make: function (type, g) { if (type === 'ticket') return false; makeTrip(type, g); return true; },
      curb: TRIP.curb, line: TRIP.line, anim: animTrip, shared: [CYL, DISC, POD, JUG],
      dispose: function () { A.scene.remove(bub); A.scene.remove(pods); bub.dispose(); pods.dispose(); }
    };
};
