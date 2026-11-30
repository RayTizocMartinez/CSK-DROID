/* =====================================================================
   ROCCO KART 69 — kart racing across a giant trattoria table (internal id: roccokart).
   Four drivers, drifting, pizza and olive-oil items, and the Rocco Cup:
   Olive Crossing, Vino Vines, Pasta Pass and The Boot.

   Files (all load only when the app opens):
     js/kart/kart-game.js        the whole game (the same file as the test page)
     css/kart.css                the look
     js/lib/three.min.js + GLTFLoader.js + SkeletonUtils.js
     media/games/kart/racer-1.glb ... racer-4.glb   the four karts
     media/fonts/bowlby-one-400.woff2, rubik-*.woff2
   Drink Tickets (js/cards.js -> payouts.roccokart), paid after every race:
     by place 15 / 10 / 6 / 3, times 1 (50cc), 1.5 (100cc) or 2 (150cc),
     plus a cup bonus after race 4 of the Rocco Cup: 25 / 15 / 8 / 0, same multiplier.
   ===================================================================== */
(function () {
  'use strict';
  var ID = 'roccokart';
  var RACE_PAY = [15, 10, 6, 3], CUP_PAY = [25, 15, 8, 0], CLASS_X = { 50: 1, 100: 1.5, 150: 2 };

  var ICON = '<svg viewBox="0 0 48 48"><defs><linearGradient id="rkg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a1712"/><stop offset="1" stop-color="#1a0a07"/></linearGradient></defs>' +
    '<rect x="4" y="4" width="40" height="40" rx="7" fill="url(#rkg)" stroke="#2a100c"/>' +
    '<g fill="#fbf1e4"><rect x="8" y="9" width="4" height="4"/><rect x="16" y="9" width="4" height="4"/><rect x="12" y="13" width="4" height="4"/><rect x="20" y="13" width="4" height="4"/></g>' +
    '<g fill="#b3141f"><rect x="12" y="9" width="4" height="4"/><rect x="20" y="9" width="4" height="4"/><rect x="8" y="13" width="4" height="4"/><rect x="16" y="13" width="4" height="4"/></g>' +
    '<path d="M10 31 L14 25 L30 24 L37 29 L38 33 L10 34 Z" fill="#e8312a" stroke="#5a0a06" stroke-width="1.2" stroke-linejoin="round"/>' +
    '<rect x="24" y="19" width="5" height="6" rx="1.5" fill="#5a3a22"/><circle cx="26.5" cy="17.5" r="3" fill="#f0c9a0"/><path d="M23.5 16.5 Q26.5 12 29.5 16.5 Z" fill="#c8202a"/>' +
    '<circle cx="15" cy="35" r="4" fill="#1a1a1e" stroke="#6a6a72"/><circle cx="33" cy="35" r="4" fill="#1a1a1e" stroke="#6a6a72"/>' +
    '<text x="34" y="20" font-family="Impact, Arial Black, sans-serif" font-size="9" fill="#f5c542" text-anchor="middle">69</text></svg>';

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
      if (document.querySelector('link[data-kart-css]')) return res();
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = OS.url(href); l.setAttribute('data-kart-css', '');
      l.onload = l.onerror = function () { res(); };
      document.head.appendChild(l);
    });
  }
  function loadAll() {
    if (window.RoccoKart && window.THREE && window.THREE.GLTFLoader && window.THREE.SkeletonUtils) return style('css/kart.css');
    if (wait) return wait;
    var three = window.THREE ? Promise.resolve() : script('js/lib/three.min.js');
    wait = Promise.all([
      style('css/kart.css'),
      three.then(function () { return window.THREE.GLTFLoader ? null : script('js/lib/GLTFLoader.js'); })
        .then(function () { return window.THREE.SkeletonUtils ? null : script('js/lib/SkeletonUtils.js'); })
        .then(function () { return window.RoccoKart ? null : script('js/kart/kart-game.js'); })
    ]).catch(function (e) { wait = null; throw e; });
    return wait;
  }

  /* ---------- Drink Tickets after each race ---------- */
  function pay(r) {
    var x = CLASS_X[r.cc] || 1, n = Math.round((RACE_PAY[r.place - 1] || 0) * x);
    if (r.cupDone) n += Math.round((CUP_PAY[r.cupPlace - 1] || 0) * x);
    if (n > 0) OS.emit('game-over:' + ID, { tickets: n });
  }

  var MARKUP = "<div class=\"rk\"><div id=\"game\"><canvas id=\"view\" aria-label=\"The race track\"></canvas></div><div class=\"hud\" id=\"hud\" hidden><div class=\"tl\"><div class=\"lap out\" id=\"lap\">LAP 1<small>/3</small></div><div class=\"time out\" id=\"time\">0:00.00</div></div><div class=\"tr\"><div class=\"pos out p4\" id=\"pos\">4<sup>TH</sup></div><canvas id=\"map\" width=\"184\" height=\"240\" aria-label=\"Track map\"></canvas></div><button class=\"slot\" id=\"slot\" aria-label=\"No item\"></button><div class=\"mid out\" id=\"mid\" hidden></div><div class=\"hint\" id=\"hint\"><span>Drag left and right to steer \u00b7 drag hard to drift</span></div><div class=\"speed out\" id=\"speed\">0<small>KM/H</small></div><button class=\"pausebtn\" id=\"pauseBtn\" aria-label=\"Pause\">II</button><button class=\"driftbtn\" id=\"driftBtn\" aria-label=\"Drift\">DRIFT</button><div class=\"pad\" id=\"pad\" hidden><i class=\"zl\"></i><i class=\"zr\"></i><b id=\"padKnob\"></b></div></div><div class=\"menu\" id=\"kmenu\"><div class=\"card\"><div class=\"title\"><b>ROCCO KART 69</b><span id=\"trackName\">ROCCO CUP \u00b7 4 RACES</span><em id=\"modeNote\">Four races, 3 laps each</em></div><div class=\"group\"><div class=\"label\">Mode</div><div class=\"classes two\" id=\"modes\"><button data-mode=\"gp\">Rocco Cup<small>4 races, points add up</small></button><button data-mode=\"single\">Single race<small>Pick a track</small></button></div></div><div class=\"group\" id=\"trackGroup\" hidden><div class=\"label\">Track</div><div class=\"classes two\" id=\"tracks\"><button data-track=\"olive\">Olive Crossing<small>An olive, pimento and all</small></button><button data-track=\"vino\">Vino Vines<small>A bottle of red</small></button><button data-track=\"pasta\">Pasta Pass<small>A farfalle bowtie</small></button><button data-track=\"boot\">The Boot<small>A little Italy</small></button><button data-track=\"test\">Test Track<small>Practice</small></button><button data-track=\"oval\">Oval<small>Practice</small></button></div></div><div class=\"group\"><div class=\"label\">Engine class</div><div class=\"classes\" id=\"classes\"><button data-cc=\"50\">50cc<small>Easy</small></button><button data-cc=\"100\" class=\"on\">100cc<small>Normal</small></button><button data-cc=\"150\">150cc<small>Fast</small></button></div></div><div class=\"group\"><div class=\"label\">Driver</div><div class=\"drivers\" id=\"drivers\"><button data-driver=\"racer-1\"><i style=\"--c:#e8312a\"></i><b>Super Rocco</b></button><button data-driver=\"racer-2\"><i style=\"--c:#2f6bff\"></i><b>Little Nick</b></button><button data-driver=\"racer-3\"><i style=\"--c:#2f8f3a\"></i><b>CSK Ray</b></button><button data-driver=\"racer-4\"><i style=\"--c:#d8e01c\"></i><b>Kill Bill Bill</b></button></div></div><div class=\"group\"><div class=\"label\">Controls</div><div class=\"classes two\" id=\"ctrls\"><button data-ctrl=\"button\" class=\"on\">Drift button<small>Two thumbs</small></button><button data-ctrl=\"swipe\">Swipe<small>One thumb</small></button></div></div><details class=\"howto\"><summary>How to play</summary><div class=\"how\" data-how=\"button\"><div><b>Steer:</b> touch anywhere and drag left or right. The kart drives itself.</div><div><b>Drift:</b> going into a turn, hold the DRIFT button with your other thumb while you steer. The button glows blue, then orange, then pink. Let go of it to boost.</div><div><b>Items:</b> drive through a silver cloche. Tap the screen (or the item box) to use what's inside: an olive for speed, olive oil to drop behind you, a cheese pizza to throw straight ahead, or a pepperoni pizza that chases the kart in front.</div><div><b>Rocket start:</b> hold the screen or DRIFT when it says GO.</div><div><b>Keyboard:</b> arrow keys steer, hold Space to drift, Up arrow uses your item.</div></div><div class=\"how\" data-how=\"swipe\" hidden><div><b>Steer:</b> touch anywhere and drag left or right. A bar under your thumb shows how far you're turning.</div><div><b>Drift:</b> drag past the marks at either end of the bar. You keep drifting as long as your finger stays down, even if you ease off. The bar glows blue, then orange, then pink. Lift your finger to boost.</div><div><b>Items:</b> drive through a silver cloche, then tap the item box at the top (or tap with a second finger) to use it.</div><div><b>Rocket start:</b> keep your finger down when it says GO.</div><div><b>Keyboard:</b> arrow keys steer, hold Space with an arrow to drift, Up arrow uses your item.</div></div></details><button class=\"go-btn\" id=\"startBtn\" disabled><span class=\"loading\">Loading karts\u2026</span></button></div></div><div class=\"menu\" id=\"results\" hidden><div class=\"card\"><div class=\"title\"><b id=\"resHead\">1ST!</b><span id=\"resSub\">100cc \u00b7 Test Track</span></div><div class=\"res\" id=\"resRows\"></div><div class=\"row2\"><button class=\"plain\" id=\"menuBtn\">Change class</button><button class=\"go-btn\" id=\"againBtn\">Race again</button></div></div></div><div class=\"menu\" id=\"paused\" hidden><div class=\"card\"><div class=\"title\"><b>PAUSED</b></div><div class=\"row2\"><button class=\"plain\" id=\"quitBtn\">Quit race</button><button class=\"go-btn\" id=\"resumeBtn\">Resume</button></div></div></div></div>";

  OS.registerApp({
    id: ID, name: 'Rocco Kart 69', icon: ICON,
    launch: function (root) {
      root.innerHTML = '<div class="rk-load">Warming up the karts…</div>';
      var inst = { alive: true, game: null };
      loadAll().then(function () {
        if (!inst.alive) return;
        root.innerHTML = MARKUP;
        try {
          inst.game = window.RoccoKart.mount(root.querySelector('.rk'), {
            model: function (id) { return OS.url('media/games/kart/' + id + '.glb'); },
            raceDone: pay
          });
        } catch (e) { root.innerHTML = '<div class="rk-load">The game didn\'t start. Close it and try again.</div>'; if (window.console) console.error(e); }
      }).catch(function () {
        if (inst.alive) root.innerHTML = '<div class="rk-load">Couldn\'t load the game. Check your signal and open it again.</div>';
      });
      return {
        back: function () { return inst.game ? inst.game.back() : false; },
        close: function () { inst.alive = false; if (inst.game) inst.game.close(); inst.game = null; }
      };
    }
  });
})();
