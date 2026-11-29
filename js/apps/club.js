/* =====================================================================
   COLD START COMEDY CLUB — run the club (internal id: club).
   Book comics from your CSK TCG cards, keep the room happy, clean up,
   then buy upgrades, decor, a theater, GMs and out-of-town clubs.
   Shows run in real time (10 minutes, 30 at the theater) and keep going
   while the phone is closed: come back and see how they went.

   Files (all load only when the app opens):
     js/club/club-sim.js       the rules: shows, crowd, money, venues, GMs
     js/club/club-game.js      the 3D room and the screens
     css/club.css              the look
     js/lib/three.min.js + GLTFLoader.js + SkeletonUtils.js
     media/games/club/bouncer.glb, bartender.glb, cleaner.glb, audience.glb
     media/cards/<card id>.png  card art (gm-1 ... gm-4 are the general managers)
   Drink Tickets: paid at the end of each show you book yourself
   (js/cards.js -> payouts.club).
   ===================================================================== */
(function () {
  'use strict';
  var ID = 'club';

  var ICON = '<svg viewBox="0 0 48 48"><defs><linearGradient id="ccg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1016"/><stop offset="1" stop-color="#0b0a0e"/></linearGradient>' +
    '<radialGradient id="ccl" cx=".5" cy=".15" r=".8"><stop offset="0" stop-color="#ffb547" stop-opacity=".75"/><stop offset="1" stop-color="#ffb547" stop-opacity="0"/></radialGradient></defs>' +
    '<rect x="4" y="4" width="40" height="40" rx="7" fill="url(#ccg)" stroke="#1f1418"/>' +
    '<path d="M18 8h12l7 36H11z" fill="url(#ccl)"/>' +
    '<rect x="8" y="9" width="32" height="9" rx="2" fill="#120b0e" stroke="#ff4b3e" stroke-width="1.2"/>' +
    '<text x="24" y="16.2" text-anchor="middle" font-family="Impact, Arial Black, sans-serif" font-size="7" fill="#ff4b3e" letter-spacing=".4">CLUB</text>' +
    '<rect x="21.3" y="22" width="5.4" height="9" rx="2.7" fill="#b9b2c2" stroke="#3a3540" stroke-width=".8"/>' +
    '<path d="M24 31v9M19 40h10" stroke="#8a8494" stroke-width="1.8" stroke-linecap="round"/>' +
    '<ellipse cx="24" cy="41" rx="12" ry="2" fill="#ffb547" fill-opacity=".25"/></svg>';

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
      if (document.querySelector('link[data-club-css]')) return res();
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = OS.url(href); l.setAttribute('data-club-css', '');
      l.onload = l.onerror = function () { res(); };
      document.head.appendChild(l);
    });
  }
  function loadAll() {
    if (window.ClubGame && window.ClubSim && window.THREE && window.THREE.SkeletonUtils) return Promise.resolve();
    if (wait) return wait;
    var three = window.THREE ? Promise.resolve() : script('js/lib/three.min.js');
    wait = Promise.all([
      style('css/club.css'),
      three.then(function () { return window.THREE.GLTFLoader ? null : script('js/lib/GLTFLoader.js'); })
        .then(function () { return window.THREE.SkeletonUtils ? null : script('js/lib/SkeletonUtils.js'); }),
      window.ClubSim ? null : script('js/club/club-sim.js')
    ]).then(function () { return window.ClubGame ? null : script('js/club/club-game.js'); })
      .catch(function (e) { wait = null; throw e; });
    return wait;
  }

  /* ---------- what the club needs from the phone ---------- */
  function host() {
    var T = OS.tcg; if (T && T.init) T.init();       // a brand-new phone gets the starter deck's comics
    return {
      test: false,
      comics: function () {
        return T ? T.data.cards.filter(function (c) { return c.type === 'comic' && T.count(c.id) > 0; }) : [];
      },
      art: function (id) { return OS.url('media/cards/' + id + '.png'); },
      model: function (name) { return OS.url('media/games/club/' + name + '.glb'); },
      load: function () { return OS.store.get('club:save', null); },
      save: function (s) { OS.store.set('club:save', s); },
      tickets: function () { return T ? T.tickets() : 0; },
      payTickets: function (n) { OS.emit('club-show', { tickets: n }); },     // a show you booked: paid like the other games
      buyTickets: function (n) { if (T) T.add(n, 'Cold Start Comedy Club', true); },   // the cash-for-tickets trade
      notify: function (text) { OS.toast(text); }
    };
  }

  var MARKUP =
    '<div class="app cscc">' +
      '<header class="top">' +
        '<div class="brand">COLD START<small>COMEDY CLUB</small></div>' +
        '<div class="chips"><span class="chip" id="lvl">Level 1</span><span class="chip" id="cash">$300</span><span class="chip" id="tix">0</span></div>' +
      '</header>' +
      '<nav class="venues" id="venues" hidden></nav>' +
      '<div class="roomwrap"><canvas id="room" aria-label="The club room"></canvas><div class="mini" id="mini"></div><button class="zoom" id="zoom">Full view</button><button class="zoom reset" id="resetView" hidden>Reset view</button></div>' +
      '<main id="panel"></main>' +
      '<div id="sheet" hidden></div>' +
      '<div id="toast" hidden></div>' +
    '</div>';

  OS.registerApp({
    id: ID, name: 'Comedy Club', icon: ICON,
    launch: function (root) {
      root.innerHTML = '<div class="cscc-load">Opening the club…</div>';
      var inst = { alive: true, game: null };
      loadAll().then(function () {
        if (!inst.alive) return;
        root.innerHTML = MARKUP;
        try { inst.game = window.ClubGame.mount(root.querySelector('.cscc'), host()); }
        catch (e) { root.innerHTML = '<div class="cscc-load">The club didn\'t open. Close it and try again.</div>'; if (window.console) console.error(e); }
      }).catch(function () {
        if (inst.alive) root.innerHTML = '<div class="cscc-load">Couldn\'t load the club. Check your signal and open it again.</div>';
      });
      return {
        back: function () { return inst.game ? inst.game.back() : false; },
        close: function () { inst.alive = false; if (inst.game) inst.game.close(); inst.game = null; }
      };
    }
  });
})();
