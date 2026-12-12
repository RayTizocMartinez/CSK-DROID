/* =====================================================================
   LOGAN'S RUN — a space cowboy serial (internal id: logansrun).
   Drag up and down to ride; the ray gun fires itself. Procedural sectors,
   an outlaw mothership boss every 10th sector.

   Files (load only when the app opens):
     js/logans/logans-game.js   the whole game (art is built in, no media files)
     css/logans.css             the frame around it
   Drink Tickets (js/cards.js -> payouts.logansrun): 1000 for every boss
   destroyed. Normal sectors, dying or giving up pay nothing.
   ===================================================================== */
(function () {
  'use strict';
  var ID = 'logansrun';

  var ICON = '<svg viewBox="0 0 48 48">' +
    '<defs><linearGradient id="g-lr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2340"/><stop offset="1" stop-color="#3b1e4e"/></linearGradient></defs>' +
    '<rect x="4" y="4" width="40" height="40" rx="7" fill="url(#g-lr)" stroke="#0b1020"/>' +
    '<circle cx="12" cy="11" r="1" fill="#fff1bd"/><circle cx="36" cy="9" r="1.3" fill="#fff1bd"/><circle cx="40" cy="20" r=".8" fill="#fff1bd"/><circle cx="9" cy="24" r=".8" fill="#fff1bd"/><path d="M28 13 l.8 2 2 .8 -2 .8 -.8 2 -.8 -2 -2 -.8 2 -.8z" fill="#fff1bd"/>' +
    '<circle cx="37" cy="37" r="5" fill="#e0aa3e"/><ellipse cx="37" cy="37" rx="9" ry="2.2" fill="none" stroke="#efe3c6" stroke-width="1.4"/>' +
    '<path d="M6 31 l6 -2 v6 z" fill="#d9643a"/><path d="M8 31 l3.5 -1 v3 z" fill="#e0aa3e"/>' +
    '<path d="M14 26 l-3 -5 h4 l4 5z" fill="#9a9fa6"/><path d="M14 36 l-3 4 h4 l4 -4z" fill="#9a9fa6"/>' +
    '<path d="M12 28 h20 l6 3 -6 3 h-20z" fill="#d3d5d6" stroke="#2a2522" stroke-width=".6"/><rect x="13" y="28" width="2.5" height="6" fill="#2a2522"/><rect x="12" y="28" width="1.2" height="6" fill="#d9643a"/>' +
    '<rect x="20" y="20" width="5" height="8" rx="1.5" fill="#e8e4dc" stroke="#2a2522" stroke-width=".5"/>' +
    '<circle cx="22.5" cy="17" r="3.2" fill="#9fd0bf" opacity=".85" stroke="#2a2522" stroke-width=".5"/>' +
    '<path d="M17.5 14.6 q5 -1.6 10 0 l-1.2 .8 h-7.6z" fill="#8a4a24"/><rect x="20.2" y="11.6" width="4.6" height="3" rx="1" fill="#8a4a24"/>' +
    '<path d="M25 23 h5 v1.6 h-5z" fill="#e8e4dc"/><path d="M29.5 22 h4 l1 1.4 -1 1.4 h-4z" fill="#3f8f88"/>' +
    '<rect x="5" y="40" width="10" height="2" fill="#ff3b30"/><rect x="17" y="40" width="7" height="2" fill="#3de8ff"/></svg>';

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
      if (document.querySelector('link[data-lr-css]')) return res();
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = OS.url(href); l.setAttribute('data-lr-css', '');
      l.onload = l.onerror = function () { res(); };
      document.head.appendChild(l);
    });
  }
  function loadAll() {
    if (window.LogansRun) return style('css/logans.css');
    if (wait) return wait;
    wait = Promise.all([style('css/logans.css'), script('js/logans/logans-game.js')])
      .catch(function (e) { wait = null; throw e; });
    return wait;
  }

  OS.registerApp({
    id: ID, name: "Logan's Run", icon: ICON,
    launch: function (root) {
      root.innerHTML = '<div class="lr-load">SADDLING UP&hellip;</div>';
      var inst = { alive: true, game: null };
      loadAll().then(function () {
        if (!inst.alive) return;
        root.innerHTML = '<div class="lr"><canvas></canvas></div>';
        try {
          inst.game = window.LogansRun.mount(root.querySelector('.lr'), {
            audio: function () { return OS.audioCtx ? OS.audioCtx() : null; },
            muted: function () { return !!OS.silent; },
            finished: function (r) { OS.emit('game-over:' + ID, { tickets: r.tickets }); }
          });
        } catch (e) { root.innerHTML = '<div class="lr-load">The game didn\'t start. Close it and try again.</div>'; if (window.console) console.error(e); }
      }).catch(function () {
        if (inst.alive) root.innerHTML = '<div class="lr-load">Couldn\'t load the game. Check your signal and open it again.</div>';
      });
      return {
        back: function () { return inst.game ? inst.game.back() : false; },
        close: function () { inst.alive = false; if (inst.game) inst.game.close(); inst.game = null; }
      };
    }
  });
})();
