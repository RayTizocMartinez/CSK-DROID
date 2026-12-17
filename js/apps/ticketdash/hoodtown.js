/* =====================================================================
   OPEN MIC RUN world: the hood <-> Chinatown (Shaolin Josh).
   Loaded only when Josh is picked; everything it makes is thrown away when you switch runner.
   ===================================================================== */
(window.TD_WORLDS = window.TD_WORLDS || {}).hoodtown = function (A) {
  'use strict';
  var T = A.T, canvasTex = A.canvasTex, mat = A.mat, box = A.box, put = A.put, any = A.any;
  var UB = A.UB, UBb = A.UBb, UP = A.UP, unitBox = A.unitBox, CH = A.CH, M = A.M, BLD = A.BLD;
    var ZONE = 240, BLEND = 50;
    function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
    function chinaAt(z) {                       // 0 = hood, 1 = Chinatown, in between = blending
      var s = (((-z + BLEND) % (ZONE * 2)) + ZONE * 2) % (ZONE * 2);   // the run starts in the hood
      var into = smooth((s - (ZONE - BLEND / 2)) / BLEND);
      if (s < ZONE) return Math.max(into, 1 - smooth((s + BLEND / 2) / BLEND));
      return Math.min(into, 1 - smooth((s - (ZONE * 2 - BLEND / 2)) / BLEND));
    }
    var HOOD_SKY = new T.Color(0xb9c2cc), CHINA_SKY = new T.Color(0xffc98a), skyNow = new T.Color();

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
    var S = A.makeSheet(512, 512), sheetAdd = S.add;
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
      redPole: mat(0xb3121b), lantern: A.basic({ color: 0xff3a2a }), lanternCap: mat(0xffcc33), wire: mat(0x222222),
      iron: mat(0x2a2c30), lamp: A.basic({ color: 0xfff3c4 }), awning: [mat(0x1f6fb8), mat(0xc41e1e), mat(0x2f8f4e), mat(0x222222)],
      fence: A.basic({ map: fenceTex, transparent: true, alphaTest: 0.2, side: T.DoubleSide }),
      hoop: mat(0xff6a00), board: mat(0xf4f4f4)
    };

    var ROOF = A.geo(new T.ConeGeometry(0.72, 1, 4, 1)); ROOF.rotateY(Math.PI / 4); ROOF.translate(0, 0.5, 0);
    var LANT = A.geo(new T.CylinderGeometry(0.22, 0.22, 0.38, 8));

    var O = {
      car: [mat(0x6d3b8c), mat(0x2b5f9e), mat(0x8c8c8c), mat(0x9e2b2b)], glass: mat(0x22303d), tire: mat(0x151515), can: mat(0x4f5a52),
      cop: mat(0xffffff, { map: copSignTex }), noLoiter: mat(0xffffff, { map: noLoiterTex }), saw: mat(0xd8d8d8),
      stall: mat(0x8a5a2b), cabbage: mat(0x7fbf3f), orange: mat(0xff9a1f), redBox: mat(0xc41e1e), goldBox: mat(0xf0c04a),
      redWood: mat(0xffffff, { map: goldStripeTex }), fu: mat(0xffffff, { map: fuTex }), redPost: mat(0xb3121b), awn: mat(0xc41e1e)
    };
    function dress(g, deco) {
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
    function make(type, g, skin) {
      if (type === 'ticket') return false;
      if (skin === 'hood' && type === 'block') {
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
      } else return false;
      return true;
    }
    return {
      skins: ['hood', 'china'],
      skin: function (z) { return Math.random() < chinaAt(z) ? 'china' : 'hood'; },
      sky: function (z) { return skyNow.copy(HOOD_SKY).lerp(CHINA_SKY, chinaAt(z)); },
      dress: dress, make: make, shared: [ROOF, LANT]
    };
};
