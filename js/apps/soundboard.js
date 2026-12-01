/* =====================================================================
   SOUND BOARD — a 2-across grid of 8 picture buttons; tap one to play its sound.
   Same structure as the BarkBoard web page.

   To fill it, put these in media/soundboard/ (names must match exactly):
     background.png            the picture behind the board
     image1.png ... image8.png the button pictures, 512 x 512
     audio1.wav ... audio8.wav   the sound for each button
   Tap a button to play its sound once; hold it down to loop the sound
   until you let go. A button with no picture yet shows "Sound N". Change TITLE or COUNT below
   to rename the board or use more or fewer buttons.
   ===================================================================== */
(function () {
  'use strict';
  var TITLE = 'Sound Board';
  var COUNT = 8;
  var DIR = 'media/soundboard/';
  var HOLD_MS = 350;   // hold a button this long (ms) and its sound loops until you let go

  var ICON = '<svg viewBox="0 0 48 48"><rect x="5" y="5" width="38" height="38" rx="7" fill="#f4f1ea" stroke="#5a5a5a"/>' +
    '<g fill="#3d7bd8"><rect x="10" y="10" width="8" height="8" rx="2"/><rect x="20" y="10" width="8" height="8" rx="2" fill="#e8483a"/><rect x="30" y="10" width="8" height="8" rx="2" fill="#2fae5a"/>' +
    '<rect x="10" y="20" width="8" height="8" rx="2" fill="#f2b81c"/><rect x="20" y="20" width="8" height="8" rx="2"/><rect x="30" y="20" width="8" height="8" rx="2" fill="#a24bd8"/>' +
    '<rect x="10" y="30" width="8" height="8" rx="2" fill="#2fae5a"/><rect x="20" y="30" width="8" height="8" rx="2" fill="#f2b81c"/><rect x="30" y="30" width="8" height="8" rx="2" fill="#e8483a"/></g></svg>';

  var CSS =
    '.sb { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; padding: 14px; overflow: hidden;' +
    ' background: #2b2b33 url("' + DIR + 'background.png") center / auto 100% no-repeat; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }' +
    '.sb-card { width: 100%; max-width: 500px; height: 100%; display: flex; flex-direction: column; background: rgba(255, 255, 255, .95); border-radius: 18px; padding: 18px 16px; box-shadow: 0 20px 60px rgba(0, 0, 0, .3); }' +
    '.sb h1 { text-align: center; color: #333; margin: 0 0 16px; font-size: 24px; font-weight: 600; }' +
    '.sb-box { flex: 1; min-height: 0; container-type: size; }' +
    // square buttons, as big as fit: 2 across, 4 down
    '.sb-grid { --s: min(calc(50cqw - 7px), calc(25cqh - 10.5px)); height: 100%; display: grid; grid-template-columns: repeat(2, var(--s)); grid-auto-rows: var(--s); gap: 14px; justify-content: center; align-content: center; }' +
    '.sb-grid::-webkit-scrollbar { width: 6px; } .sb-grid::-webkit-scrollbar-thumb { background: #ddd; border-radius: 4px; }' +
    '.sb-wrap { position: relative; width: 100%; height: 100%; min-height: 0; }' +
    '.sb-btn { position: absolute; inset: 0; width: 100%; height: 100%; border: none; border-radius: 12px; cursor: pointer; overflow: hidden; padding: 0;' +
    ' background: #e0e0e0; color: #999; font-size: 13px; display: flex; align-items: center; justify-content: center; transition: transform .2s ease, box-shadow .2s ease; box-shadow: 0 4px 15px rgba(0, 0, 0, .1); -webkit-tap-highlight-color: transparent; touch-action: manipulation; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }' +
    '.sb-btn:active { transform: translateY(-2px); box-shadow: 0 6px 20px rgba(0, 0, 0, .12); }' +
    '.sb-btn img { width: 100%; height: 100%; object-fit: cover; object-position: center; pointer-events: none; }' +
    '.sb-btn.held { transform: scale(.93); filter: brightness(.85); box-shadow: 0 0 0 4px #f2b81c; }' +
    '.sb-btn.playing { animation: sb-pulse .3s ease-out; }' +
    '@keyframes sb-pulse { 0% { transform: scale(1); } 40% { transform: scale(.92); } 100% { transform: scale(1); } }';

  function addStyle() {
    if (document.getElementById('sb-style')) return;
    var s = document.createElement('style'); s.id = 'sb-style'; s.textContent = CSS; document.head.appendChild(s);
  }

  OS.registerApp({
    id: 'soundboard', name: TITLE, icon: ICON,
    launch: function (root) {
      addStyle();
      root.innerHTML = '<div class="sb"><div class="sb-card"><h1></h1><div class="sb-box"><div class="sb-grid"></div></div></div></div>';
      root.querySelector('h1').textContent = TITLE;
      var grid = root.querySelector('.sb-grid'), playing = [];

      for (var i = 1; i <= COUNT; i++) (function (i) {
        var wrap = document.createElement('div'); wrap.className = 'sb-wrap';
        var btn = document.createElement('button'); btn.className = 'sb-btn'; btn.setAttribute('aria-label', 'Sound ' + i);
        var img = document.createElement('img'); img.src = OS.url(DIR + 'image' + i + '.png'); img.alt = '';
        img.onerror = function () { img.remove(); btn.textContent = 'Sound ' + i; };   // no picture yet
        btn.appendChild(img);
        // tap = play once (taps overlap like the original); hold = loop until you let go
        var cur = null, holdT = 0;
        function play() {
          var a = new Audio(OS.url(DIR + 'audio' + i + '.wav'));
          playing.push(a); a.onended = function () { drop(a); };
          a.play().catch(function () { if (window.console) console.warn('No sound for button ' + i + ' yet (' + DIR + 'audio' + i + '.wav)'); });
          return a;
        }
        function drop(a) { var k = playing.indexOf(a); if (k >= 0) playing.splice(k, 1); }
        function release() {
          clearTimeout(holdT);
          if (cur && cur.loop) { cur.loop = false; cur.pause(); drop(cur); }   // was held: stop right away
          cur = null; btn.classList.remove('held');
        }
        btn.addEventListener('pointerdown', function (e) {
          if (e.button) return;
          release();
          try { btn.setPointerCapture(e.pointerId); } catch (er) {}
          cur = play();
          btn.classList.remove('playing'); void btn.offsetWidth; btn.classList.add('playing');
          setTimeout(function () { btn.classList.remove('playing'); }, 300);
          holdT = setTimeout(function () { if (cur) { cur.loop = true; btn.classList.add('held'); } }, HOLD_MS);
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { btn.addEventListener(ev, release); });
        btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });   // no long-press menu
        wrap.appendChild(btn); grid.appendChild(wrap);
      })(i);

      return {
        close: function () { playing.forEach(function (a) { try { a.pause(); } catch (e) {} }); playing = []; }   // stop sounds when you leave the board
      };
    }
  });
})();
