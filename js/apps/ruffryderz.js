/* =====================================================================
   RUFF RYDERZ — Trials-style ATV game (internal id: ruffryderz).
   Ride seeded random tracks with gas and brake; head or body in the dirt
   is a fault and you restart from the last checkpoint.

   Files (all load only when the app opens):
     js/ruff/ruff-game.js         the whole game
     css/ruff.css                 the look
     js/lib/three.min.js + GLTFLoader.js (shared with Rocco Kart), js/lib/planck.min.js (physics)
     media/games/ruffryderz/atv.glb    the ATV (wheel meshes named wheel_*)
     media/games/ruffryderz/ryder.glb  the rider (Mixamo rig, RIDE_NUETRAL pose)
   Drink Tickets (js/cards.js -> payouts.ruffryderz): 1000 for finishing the
   whole track, any medal. Giving up pays nothing.
   ===================================================================== */
(function () {
  'use strict';
  var ID = 'ruffryderz';

  var ICON = "<svg viewBox=\"0 0 48 48\"><defs><linearGradient id=\"rrg\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#5a2a5e\"/><stop offset=\".7\" stop-color=\"#d8613a\"/><stop offset=\"1\" stop-color=\"#ffb15a\"/></linearGradient></defs><rect x=\"4\" y=\"4\" width=\"40\" height=\"40\" rx=\"7\" fill=\"url(#rrg)\" stroke=\"#1b1026\"/><path d=\"M8 30 L12 22 L15 25 L19 19 L23 24 L27 17 L31 23 L35 20 L40 28 L40 36 L8 36 Z\" fill=\"#163027\"/><rect x=\"9\" y=\"14\" width=\"4\" height=\"10\" fill=\"#3a2050\"/><rect x=\"33\" y=\"11\" width=\"5\" height=\"13\" fill=\"#3a2050\"/><rect x=\"10\" y=\"16\" width=\"1.4\" height=\"1.4\" fill=\"#ffd27a\"/><rect x=\"34.5\" y=\"14\" width=\"1.4\" height=\"1.4\" fill=\"#ffd27a\"/><rect x=\"34.5\" y=\"18\" width=\"1.4\" height=\"1.4\" fill=\"#ffd27a\"/><g transform=\"rotate(-14 24 30)\"><path d=\"M12 30 L16 25 L30 25 L36 28 L36 31 L12 32 Z\" fill=\"#e8312a\" stroke=\"#4a0a06\" stroke-width=\"1.1\" stroke-linejoin=\"round\"/><path d=\"M21 25 L23 19 L26 19 L27 25 Z\" fill=\"#1a1a1e\"/><circle cx=\"24.5\" cy=\"17\" r=\"2.6\" fill=\"#f0c9a0\"/><path d=\"M27 21 L31 23\" stroke=\"#1a1a1e\" stroke-width=\"1.6\" stroke-linecap=\"round\"/><circle cx=\"15\" cy=\"33\" r=\"4.2\" fill=\"#1a1a1e\" stroke=\"#8a8a92\"/><circle cx=\"33\" cy=\"33\" r=\"4.2\" fill=\"#1a1a1e\" stroke=\"#8a8a92\"/></g><text x=\"24\" y=\"44.5\" font-family=\"Impact, Arial Black, sans-serif\" font-size=\"7.5\" fill=\"#fff4e0\" text-anchor=\"middle\" stroke=\"#1b1026\" stroke-width=\".6\">RR</text></svg>";

  /* ---------- load the files only when the app opens ---------- */
  var wait = null;
  function script(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = OS.url(src);
      s.onload = function () { res(); }; s.onerror = function () { rej(new Error(src)); };
      document.head.appendChild(s);
    });
  }
  function style(href) {
    return new Promise(function (res) {
      if (document.querySelector('link[data-ruff-css]')) return res();
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = OS.url(href); l.setAttribute('data-ruff-css', '');
      l.onload = l.onerror = function () { res(); };
      document.head.appendChild(l);
    });
  }
  function loadAll() {
    if (window.RuffRyderz && window.THREE && window.THREE.GLTFLoader && window.planck) return style('css/ruff.css');
    if (wait) return wait;
    var three = window.THREE ? Promise.resolve() : script('js/lib/three.min.js');
    wait = Promise.all([
      style('css/ruff.css'),
      window.planck ? null : script('js/lib/planck.min.js'),
      three.then(function () { return window.THREE.GLTFLoader ? null : script('js/lib/GLTFLoader.js'); })
        .then(function () { return window.RuffRyderz ? null : script('js/ruff/ruff-game.js'); })
    ]).catch(function (e) { wait = null; throw e; });
    return wait;
  }

  var MARKUP = "<div class=\"rr\"><canvas id=\"rr-c\" aria-label=\"The track\"></canvas><div id=\"rr-hud\" hidden><div class=\"pill\"><div id=\"rr-time\">0:00.00</div><div id=\"rr-faults\">FAULTS 0</div></div><div id=\"rr-tools\"><button class=\"tbtn\" id=\"rr-cpBtn\" title=\"Back to checkpoint (+1 fault)\">&#8634; CP</button><button class=\"tbtn\" id=\"rr-sndBtn\">SND</button><button class=\"tbtn\" id=\"rr-quitBtn\">GIVE UP</button></div><div id=\"rr-bar\"><div id=\"rr-fill\"></div></div></div><div id=\"rr-pads\" hidden><button class=\"pad\" id=\"rr-brake\">BRAKE<small>tilt fwd</small></button><button class=\"pad\" id=\"rr-gas\">GAS<small>tilt back</small></button></div><div id=\"rr-toast\"></div><div class=\"ov\" id=\"rr-startOv\"><div class=\"card\"><div class=\"title\">RUFF<br>RYDERZ</div><div class=\"sub\" id=\"rr-seedTxt\">Building track&hellip;</div><div id=\"rr-load\">Loading models&hellip;</div><button class=\"big\" id=\"rr-rideBtn\" disabled>RIDE</button><div class=\"how\"><b>GAS</b> throttle. On the ground it pops wheelies, in the air it rotates you back.<br><b>BRAKE</b> brakes and reverses. In the air it rotates you forward.<br>Head or body hits the dirt = fault, back to the last checkpoint.</div></div></div><div class=\"ov\" id=\"rr-quitOv\" hidden><div class=\"card\"><div class=\"msg\">Give up on this track?<small>Only finishing the whole track pays out drink tickets.</small></div><button class=\"big\" id=\"rr-keepBtn\">KEEP RIDING</button><button class=\"big alt\" id=\"rr-giveUpBtn\">GIVE UP</button></div></div><div class=\"ov\" id=\"rr-endOv\" hidden><div class=\"card\"><div class=\"medal\" id=\"rr-medal\">GOLD</div><div class=\"stats\"><div><span>TIME</span><b id=\"rr-rTime\">0:00.00</b></div><div><span>FAULTS</span><b id=\"rr-rFaults\">0</b></div></div><div class=\"stats\"><div id=\"rr-coins\" style=\"grid-column:1/-1\"><span>DRINK TICKETS</span><b id=\"rr-rCoins\">+0</b></div></div><div class=\"par\" id=\"rr-rPar\"></div><button class=\"big\" id=\"rr-retryBtn\">RETRY TRACK</button><button class=\"big alt\" id=\"rr-newBtn\">NEW TRACK</button></div></div></div>";

  OS.registerApp({
    id: ID, name: 'Ruff Ryderz', icon: ICON,
    launch: function (root) {
      root.innerHTML = '<div class="rr-load">Gassing up the ATV…</div>';
      var inst = { alive: true, game: null };
      loadAll().then(function () {
        if (!inst.alive) return;
        root.innerHTML = MARKUP;
        try {
          inst.game = window.RuffRyderz.mount(root.querySelector('.rr'), {
            model: function (name) { return OS.url('media/games/ruffryderz/' + name + '.glb'); },
            audio: function () { return OS.audioCtx ? OS.audioCtx() : null; },
            finished: function (r) { OS.emit('game-over:' + ID, { tickets: r.tickets, medal: r.medal }); }
          });
        } catch (e) { root.innerHTML = '<div class="rr-load">The game didn\'t start. Close it and try again.</div>'; if (window.console) console.error(e); }
      }).catch(function () {
        if (inst.alive) root.innerHTML = '<div class="rr-load">Couldn\'t load the game. Check your signal and open it again.</div>';
      });
      return {
        back: function () { return inst.game ? inst.game.back() : false; },
        close: function () { inst.alive = false; if (inst.game) inst.game.close(); inst.game = null; }
      };
    }
  });
})();
