/* =====================================================================
   OPEN MIC RUN world: the political cartoon (Mayor Will).
   Loaded only when Will is picked; everything it makes is thrown away when you switch runner.
   ===================================================================== */
(window.TD_WORLDS = window.TD_WORLDS || {}).cartoon = function (A) {
  'use strict';
  var T = A.T, canvasTex = A.canvasTex, mat = A.mat, box = A.box, put = A.put, any = A.any;
  var UB = A.UB, UBb = A.UBb, UP = A.UP, unitBox = A.unitBox, CH = A.CH, M = A.M, BLD = A.BLD;
  var S = A.makeSheet(512, 1024), sheetAdd = S.add, SHEET = S.mat;
    /* ---------- Mayor Will's world: an old newspaper political cartoon ----------
       Flat printed colours on cream paper, ink outlines round everything, cross-hatching,
       civic buildings with columns and domes, bunting, campaign banners and labelled obstacles
       (PORK barrels, ballot boxes, RED TAPE, BUREAUCRACY). */
    var PAPER = 0xf1e4c4, INK = A.basic({ color: 0x1b1712, side: T.BackSide });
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
    function tmat(c, map) { return A.basic({ color: c, map: map || null }); }    // flat fill, like a printed cartoon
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

    var COL = A.geo(new T.CylinderGeometry(0.28, 0.32, 1, 8)); COL.translate(0, 0.5, 0);
    var DRUM = A.geo(new T.CylinderGeometry(0.5, 0.5, 1, 14)); DRUM.translate(0, 0.5, 0);
    var DOME = A.geo(new T.SphereGeometry(0.5, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2));
    var SPH = A.geo(new T.SphereGeometry(0.5, 10, 7));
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

    var SKY = new T.Color(0xf1e4c4);
    return {
      skins: ['toon'], skin: function () { return 'toon'; }, sky: function () { return SKY; },
      dress: dressCartoon, make: function (type, g) { if (type === 'ticket') return false; makeToon(type, g); return true; },
      curb: TOON.curb, line: TOON.line, shared: [COL, DRUM, DOME, SPH]
    };
};
