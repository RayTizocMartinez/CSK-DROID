/* =====================================================================
   NICK CANON — fire Lil Nick out of a cannon into piles of toys and dad
   stuff to smash every jar of pee (internal id: nickcanon).
   Drag back from the cannon to aim; a timing tap decides how clean the
   launch is. 10 random levels per run, 3 Nicks per level.

   Files (all load only when the app opens):
     js/nick/nick-game.js     the whole game
     css/nick.css             the look
     js/lib/three.min.js + GLTFLoader.js (shared with Rocco Kart), js/lib/planck.min.js (physics, shared with Ruff Ryderz)
     media/games/nickcanon/nick.glb   Lil Nick (Mixamo rig, one pose clip named fly)
   Drink Tickets (js/cards.js -> payouts.nickcanon): 1000 for clearing all
   10 levels of a run. Giving up or failing pays nothing.
   ===================================================================== */
(function () {
  'use strict';
  var ID = 'nickcanon';

  var ICON = "<svg viewBox=\"0 0 48 48\"><defs><linearGradient id=\"ncg\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#3d8fe0\"/><stop offset=\"1\" stop-color=\"#bfe6ff\"/></linearGradient></defs><rect x=\"4\" y=\"4\" width=\"40\" height=\"40\" rx=\"7\" fill=\"url(#ncg)\" stroke=\"#1a1f2e\"/><rect x=\"4\" y=\"34\" width=\"40\" height=\"10\" rx=\"0\" fill=\"#5fb43c\"/><path d=\"M4 37 h40 v0\" stroke=\"#3f8a26\"/><g transform=\"rotate(-32 15 31)\"><rect x=\"9\" y=\"26.5\" width=\"20\" height=\"9\" rx=\"3\" fill=\"#2b2f38\" stroke=\"#111\"/><rect x=\"26\" y=\"25.5\" width=\"3.5\" height=\"11\" rx=\"1.5\" fill=\"#2b2f38\" stroke=\"#111\"/><rect x=\"14\" y=\"26.5\" width=\"2\" height=\"9\" fill=\"#c9a24a\"/></g><circle cx=\"13\" cy=\"36\" r=\"4.2\" fill=\"#c98a4b\" stroke=\"#5a3418\"/><circle cx=\"13\" cy=\"36\" r=\"1.3\" fill=\"#2b2f38\"/><g transform=\"rotate(-30 32 15)\"><rect x=\"25\" y=\"13\" width=\"9\" height=\"4.5\" rx=\"2\" fill=\"#1a1a1e\"/><circle cx=\"37\" cy=\"15.2\" r=\"3.3\" fill=\"#f0c9a0\" stroke=\"#5a3418\" stroke-width=\".7\"/><path d=\"M34 12.5 q3 -2.5 6 0\" fill=\"#2a1a10\"/></g><path d=\"M27 21 l-3 1.5 M28 23 l-3.5 0\" stroke=\"#fff\" stroke-width=\"1.2\" stroke-linecap=\"round\" opacity=\".8\"/><rect x=\"36\" y=\"27\" width=\"6\" height=\"8\" rx=\"1.5\" fill=\"#cfefff\" stroke=\"#222\" stroke-width=\".8\"/><rect x=\"36.6\" y=\"30\" width=\"4.8\" height=\"4.5\" fill=\"#f2d21b\"/><rect x=\"35.6\" y=\"26\" width=\"6.8\" height=\"1.8\" rx=\".6\" fill=\"#8a8f99\"/></svg>";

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
      if (document.querySelector('link[data-nick-css]')) return res();
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = OS.url(href); l.setAttribute('data-nick-css', '');
      l.onload = l.onerror = function () { res(); };
      document.head.appendChild(l);
    });
  }
  function loadAll() {
    if (window.NickCanon && window.THREE && window.THREE.GLTFLoader && window.planck) return style('css/nick.css');
    if (wait) return wait;
    var three = window.THREE ? Promise.resolve() : script('js/lib/three.min.js');
    wait = Promise.all([
      style('css/nick.css'),
      window.planck ? null : script('js/lib/planck.min.js'),
      three.then(function () { return window.THREE.GLTFLoader ? null : script('js/lib/GLTFLoader.js'); })
        .then(function () { return window.NickCanon ? null : script('js/nick/nick-game.js'); })
    ]).catch(function (e) { wait = null; throw e; });
    return wait;
  }

  var MARKUP = "<div class=\"nc\"><canvas id=\"nc-c\"></canvas><div id=\"nc-hud\" hidden><div class=\"pill\"><div id=\"nc-lvl\">LEVEL 1</div><div id=\"nc-lvlName\"></div><div class=\"row\"><span class=\"ico\" id=\"nc-jars\"></span><span class=\"ico\" id=\"nc-nicks\"></span></div></div><div id=\"nc-tools\"><button class=\"tbtn\" id=\"nc-resetBtn\" title=\"Restart level\">&#8634;</button><button class=\"tbtn\" id=\"nc-quitBtn\">GIVE UP</button><button class=\"tbtn\" id=\"nc-sndBtn\">SND</button></div></div><div id=\"nc-hint\" hidden>Drag back from the cannon to aim</div><div id=\"nc-timing\" hidden><div class=\"tlab\">TAP FOR A CLEAN LAUNCH</div><div class=\"tbar\"><span class=\"clean\"></span><span class=\"perf\"></span><i id=\"nc-needle\"></i></div></div><div id=\"nc-toast\"></div><div class=\"ov\" id=\"nc-titleOv\"><div class=\"card\"><div class=\"title\">NICK<br>CANON</div><div class=\"sub\" id=\"nc-titleSub\">Nick hid his pee in the backyard. Smash every jar in 3 shots. Clear 10 levels in a row to win.</div><div id=\"nc-load\">Loading Nick&hellip;</div><button class=\"big\" id=\"nc-playBtn\" disabled>PLAY</button><div class=\"how\"><b>Aim:</b> drag back from the cannon; further = more power. Let go and a timing bar appears. <b>Green</b> = clean: Nick flies straight like a missile. <b>Gold</b> = perfect: he stays stiff on impact and plows through. Miss it and the launch is <b>botched</b>: Nick flails and spins, a little weaker and off target.<br><b>Look around:</b> drag the screen to pan.<br><b>Win:</b> break every jar before you run out of Nicks. The toys and dad stuff just fall, they don't break. Every run is 10 new random levels; clear them all for <b>1000 drink tickets</b>. Run out of Nicks and you can retry that level.</div></div></div><div class=\"ov\" id=\"nc-quitOv\" hidden><div class=\"card\"><div class=\"res fail\" style=\"font-size:24px\">Give up this run?</div><div class=\"note\" style=\"margin-bottom:10px\">You'll lose your progress. Only finishing all 10 levels pays out.</div><button class=\"big\" id=\"nc-keepBtn\">KEEP FLINGING</button><button class=\"big alt\" id=\"nc-giveUpBtn\">GIVE UP</button></div></div><div class=\"ov\" id=\"nc-endOv\" hidden><div class=\"card\"><div class=\"res\" id=\"nc-resTitle\">ALL JARS SMASHED!</div><div class=\"stats\"><div><span>NICKS USED</span><b id=\"nc-rUsed\">1</b></div><div id=\"nc-tix\"><span id=\"nc-rTixLabel\">PROGRESS</span><b id=\"nc-rTix\">1/10</b></div></div><div class=\"note\" id=\"nc-rNote\"></div><button class=\"big\" id=\"nc-nextBtn\">NEXT LEVEL</button><button class=\"big\" id=\"nc-retryBtn\">RETRY LEVEL</button><button class=\"big\" id=\"nc-newRunBtn\">NEW RUN</button><button class=\"big alt\" id=\"nc-quitRunBtn\">GIVE UP RUN</button></div></div></div>";

  OS.registerApp({
    id: ID, name: 'Nick Canon', icon: ICON,
    launch: function (root) {
      root.innerHTML = '<div class="nc-load">Loading the cannon…</div>';
      var inst = { alive: true, game: null };
      loadAll().then(function () {
        if (!inst.alive) return;
        root.innerHTML = MARKUP;
        try {
          inst.game = window.NickCanon.mount(root.querySelector('.nc'), {
            model: function (name) { return OS.url('media/games/nickcanon/' + name + '.glb'); },
            audio: function () { return OS.audioCtx ? OS.audioCtx() : null; },
            finished: function (r) { OS.emit('game-over:' + ID, { tickets: r.tickets }); }
          });
        } catch (e) { root.innerHTML = '<div class="nc-load">The game didn\'t start. Close it and try again.</div>'; if (window.console) console.error(e); }
      }).catch(function () {
        if (inst.alive) root.innerHTML = '<div class="nc-load">Couldn\'t load the game. Check your signal and open it again.</div>';
      });
      return {
        back: function () { return inst.game ? inst.game.back() : false; },
        close: function () { inst.alive = false; if (inst.game) inst.game.close(); inst.game = null; }
      };
    }
  });
})();
