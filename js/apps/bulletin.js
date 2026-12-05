/* =====================================================================
   BULLETIN — a cork board of this week's flyers. Tap one to see it big.

   Every week, swap the pictures in media/bulletin/ (names must match exactly):
     costume.png                 the costume contest flyer
     lineup1.png ... lineup6.png the lineup flyers
     random1.png ... random4.png anything else (open mic, merch, guests...)
   Make them 1080 x 1350 (4:5). .png, .jpg, .jpeg and .webp all work. A slot with no picture is simply
   left off the board, so delete the ones you don't need that week.

   The icon gets a "1" badge once a day until the visitor opens the board.
   Change SLOTS below to add, rename or reorder the flyer spots.
   ===================================================================== */
(function () {
  'use strict';
  var TITLE = 'Bulletin';
  var DIR = 'media/bulletin/';
  var EXTS = ['.png', '.jpg', '.jpeg', '.webp'];

  // [file name, label shown on the board]. Board order follows this list.
  var SLOTS = [['costume', 'COSTUME CONTEST THIS WEEK']];
  for (var n = 1; n <= 6; n++) SLOTS.push(['lineup' + n, "ON THIS WEEK'S SHOW"]);
  for (n = 1; n <= 4; n++) SLOTS.push(['random' + n, '']);

  var ICON = '<svg viewBox="0 0 48 48"><rect x="4" y="6" width="40" height="36" rx="3" fill="#7a4b22"/>' +
    '<rect x="7" y="9" width="34" height="30" rx="1" fill="#c99560"/>' +
    '<g fill="#a8743f" opacity=".5"><circle cx="12" cy="34" r="1"/><circle cx="36" cy="14" r="1"/><circle cx="30" cy="35" r="1"/><circle cx="20" cy="12" r="1"/></g>' +
    '<rect x="10" y="12" width="13" height="17" fill="#fff" transform="rotate(-6 16 20)"/>' +
    '<rect x="12" y="15" width="9" height="2" fill="#ff3b30" transform="rotate(-6 16 20)"/>' +
    '<rect x="12" y="19" width="8" height="1.5" fill="#555" transform="rotate(-6 16 20)"/>' +
    '<rect x="26" y="17" width="12" height="16" fill="#ffd23a" transform="rotate(5 32 25)"/>' +
    '<rect x="28" y="20" width="8" height="1.5" fill="#333" transform="rotate(5 32 25)"/>' +
    '<rect x="28" y="23" width="6" height="1.5" fill="#333" transform="rotate(5 32 25)"/>' +
    '<circle cx="16" cy="12.5" r="2.2" fill="#e8243c" stroke="#7a0010" stroke-width=".6"/>' +
    '<circle cx="32" cy="17.5" r="2.2" fill="#2a8cff" stroke="#003a80" stroke-width=".6"/></svg>';

  var CSS =
    '.bb { position: absolute; inset: 0; display: flex; flex-direction: column; overflow: hidden; background: #6b4220;' +
    ' font-family: "Droid Sans", Roboto, Arial, sans-serif; }' +
    '.bb-head { flex: none; padding: 9px 12px 7px; background: linear-gradient(#5a3518, #4a2b12); color: #fff; border-bottom: 2px solid #2e1a0a;' +
    ' display: flex; align-items: baseline; gap: 8px; box-shadow: 0 2px 6px rgba(0,0,0,.5); position: relative; z-index: 2; }' +
    '.bb-head b { font-size: 17px; letter-spacing: 1px; text-transform: uppercase; }' +
    '.bb-head span { font-size: 12px; color: #ffd23a; margin-left: auto; white-space: nowrap; }' +
    '.bb-cork { flex: 1; overflow-y: auto; -webkit-overflow-scrolling: touch; padding: 16px 12px 24px;' +
    ' background-color: #c4915c;' +
    ' background-image: radial-gradient(rgba(90,50,15,.35) 1px, transparent 1.6px), radial-gradient(rgba(255,230,190,.25) 1px, transparent 1.6px),' +
    ' radial-gradient(rgba(90,50,15,.2) 1.5px, transparent 2px);' +
    ' background-size: 7px 7px, 11px 11px, 17px 17px; background-position: 0 0, 3px 5px, 8px 2px;' +
    ' box-shadow: inset 0 0 0 6px #8a5a2c, inset 0 0 18px rgba(0,0,0,.45); }' +
    '.bb-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px 14px; }' +
    '.bb-pin { position: relative; padding: 0; border: 0; background: #fff; cursor: pointer; aspect-ratio: 4 / 5;' +
    ' box-shadow: 1px 3px 6px rgba(0,0,0,.45); transition: transform .15s; -webkit-tap-highlight-color: transparent; }' +
    '.bb-pin:active { transform: scale(.95) !important; }' +
    '.bb-pin img { position: absolute; inset: 4px; width: calc(100% - 8px); height: calc(100% - 8px); object-fit: cover; object-position: center; display: block; }' +
    '.bb-pin::after { content: ""; position: absolute; top: -7px; left: 50%; width: 14px; height: 14px; margin-left: -7px; border-radius: 50%;' +
    ' background: radial-gradient(circle at 35% 35%, #fff8 0 2px, var(--pin, #e8243c) 3px); box-shadow: 1px 2px 2px rgba(0,0,0,.5); z-index: 2; }' +
    '.bb-pin.big { grid-column: 1 / -1; width: 66%; justify-self: center; }' +
    '.bb-tag { position: absolute; left: 50%; bottom: -9px; transform: translateX(-50%) rotate(-2deg); z-index: 2; white-space: nowrap;' +
    ' background: rgba(255,240,170,.92); color: #222; font: 700 10px/1 "Droid Sans", Arial, sans-serif; letter-spacing: .5px; padding: 4px 7px;' +
    ' box-shadow: 0 1px 2px rgba(0,0,0,.35); }' +
    '.bb-pin.big .bb-tag { background: #ff3b30; color: #fff; font-size: 12px; padding: 5px 9px; }' +
    '.bb-empty { margin: 40px 16px; padding: 22px 16px; background: #fffbe6; color: #333; text-align: center; font-size: 15px; line-height: 1.4;' +
    ' transform: rotate(-1.5deg); box-shadow: 1px 3px 6px rgba(0,0,0,.4); position: relative; }' +
    '.bb-empty::after { content: ""; position: absolute; top: -7px; left: 50%; width: 14px; height: 14px; margin-left: -7px; border-radius: 50%;' +
    ' background: radial-gradient(circle at 35% 35%, #fff8 0 2px, #2fae5a 3px); box-shadow: 1px 2px 2px rgba(0,0,0,.5); }' +
    '.bb-loading { color: #fff; text-align: center; margin-top: 40px; text-shadow: 0 1px 2px #000; }' +
    /* big view */
    '.bb-view { position: absolute; inset: 0; z-index: 10; background: rgba(0,0,0,.94); display: flex; flex-direction: column;' +
    ' opacity: 0; transition: opacity .18s; touch-action: none; }' +
    '.bb-view.on { opacity: 1; }' +
    '.bb-view-img { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 10px; }' +
    '.bb-view-img img { max-width: 100%; max-height: 100%; object-fit: contain; box-shadow: 0 4px 20px rgba(0,0,0,.8);' +
    ' transform: scale(.85); transition: transform .2s; user-select: none; -webkit-user-drag: none; pointer-events: none; }' +
    '.bb-view.on .bb-view-img img { transform: scale(1); }' +
    '.bb-view-bar { flex: none; display: flex; align-items: center; justify-content: space-between; padding: 8px 10px 12px; color: #fff; font-size: 13px; }' +
    '.bb-view-bar button { background: #333; color: #fff; border: 1px solid #555; border-radius: 4px; font-size: 18px; width: 44px; height: 34px; }' +
    '.bb-view-bar button:disabled { opacity: .3; }' +
    '.bb-view-bar .bb-cap { text-align: center; flex: 1; padding: 0 6px; }' +
    '.bb-view-bar .bb-cap small { display: block; color: #aaa; font-size: 11px; margin-top: 2px; }';

  var PINS = ['#e8243c', '#2a8cff', '#2fae5a', '#ffb02e', '#a24bd8', '#ff6ad5'];

  function addStyle() {
    if (document.getElementById('bb-style')) return;
    var s = document.createElement('style'); s.id = 'bb-style'; s.textContent = CSS; document.head.appendChild(s);
  }

  /* ---------- find which flyers are up this week ---------- */
  // load one slot, trying each extension; cb(src or null)
  function probe(name, cb) {
    var k = 0, im = new Image();
    im.onload = function () { cb(im.src); };
    im.onerror = function () { if (++k < EXTS.length) im.src = OS.url(DIR + name + EXTS[k]); else cb(null); };
    im.src = OS.url(DIR + name + EXTS[0]);
  }
  // cb(list of { name, label, src }) in SLOTS order
  function findFlyers(cb) {
    var found = new Array(SLOTS.length), left = SLOTS.length;
    SLOTS.forEach(function (s, i) {
      probe(s[0], function (src) {
        if (src) found[i] = { name: s[0], label: s[1], src: src };
        if (--left === 0) cb(found.filter(Boolean));
      });
    });
  }

  /* ---------- daily badge ---------- */
  function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  var hasFlyers = false;
  function refreshBadge() {
    OS.badges = OS.badges || {};
    OS.badges.bulletin = hasFlyers && OS.store.get('bulletin:seen', '') !== today() ? 1 : 0;
    if (OS.updateBadges) OS.updateBadges();
  }
  function markSeen() { OS.store.set('bulletin:seen', today()); refreshBadge(); }
  // check once the phone has loaded (only badge if something is actually posted),
  // then re-check every minute so a new day brings the badge back
  window.addEventListener('load', function () {
    findFlyers(function (list) { hasFlyers = list.length > 0; refreshBadge(); });
  });
  setInterval(refreshBadge, 60000);

  /* ---------- the next show, for the header ---------- */
  function showDateText() {
    var C = OS.C || {}, w = (C.show || {}).weekly || {}, ns = OS.nextShow ? OS.nextShow() : null;
    if (!ns) return 'This week';
    try {
      var d = new Date(ns.start), tz = w.timeZone || 'America/Chicago';
      var day = d.toLocaleDateString('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' });
      var tm = d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(' ', '');
      return day.replace(',', '') + ' · ' + tm;
    } catch (e) { return 'This week'; }
  }

  OS.registerApp({
    id: 'bulletin', name: TITLE, icon: ICON,
    launch: function (root) {
      addStyle();
      markSeen();
      root.innerHTML = '<div class="bb"><div class="bb-head"><b></b><span></span></div>' +
        '<div class="bb-cork"><div class="bb-loading">Loading flyers…</div></div></div>';
      root.querySelector('.bb-head b').textContent = TITLE;
      root.querySelector('.bb-head span').textContent = showDateText();
      var cork = root.querySelector('.bb-cork'), bbRoot = root.querySelector('.bb');
      var flyers = [], view = null, cur = 0, closed = false;

      findFlyers(function (list) {
        if (closed) return;
        flyers = list; hasFlyers = list.length > 0; refreshBadge();
        cork.innerHTML = '';
        if (!list.length) {
          cork.innerHTML = '<div class="bb-empty"><b>Nothing posted yet.</b><br>Check back before the show.</div>';
          return;
        }
        var grid = OS.el('div', 'bb-grid');
        list.forEach(function (f, i) {
          var b = OS.el('button', 'bb-pin' + (f.name === 'costume' ? ' big' : ''));
          b.style.transform = 'rotate(' + (((i * 37) % 7) - 3) * 0.8 + 'deg)';   // a little crooked, same every time
          b.style.setProperty('--pin', PINS[i % PINS.length]);
          b.setAttribute('aria-label', f.label || 'Flyer');
          var img = new Image(); img.src = f.src; img.alt = '';
          b.appendChild(img);
          if (f.label) b.appendChild(OS.el('span', 'bb-tag', OS.esc(f.label)));
          b.onclick = function () { openView(i); };
          grid.appendChild(b);
        });
        cork.appendChild(grid);
      });

      /* ----- big view: tap outside the arrows to close, swipe for next/previous ----- */
      function openView(i) {
        cur = i;
        view = OS.el('div', 'bb-view',
          '<div class="bb-view-img"><img alt=""></div>' +
          '<div class="bb-view-bar"><button class="prev" aria-label="Previous">‹</button>' +
          '<div class="bb-cap"></div><button class="next" aria-label="Next">›</button></div>');
        bbRoot.appendChild(view);
        show();
        requestAnimationFrame(function () { if (view) view.classList.add('on'); });
        view.querySelector('.prev').onclick = function (e) { e.stopPropagation(); go(-1); };
        view.querySelector('.next').onclick = function (e) { e.stopPropagation(); go(1); };
        var sx = null, sy = 0;
        view.addEventListener('pointerdown', function (e) { if (e.target.closest('button')) return; sx = e.clientX; sy = e.clientY; });
        view.addEventListener('pointerup', function (e) {
          if (sx === null) return;
          var dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
          if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
          else if (Math.abs(dx) < 10 && Math.abs(dy) < 10) closeView();
        });
      }
      function show() {
        var f = flyers[cur];
        view.querySelector('img').src = f.src;
        view.querySelector('.bb-cap').innerHTML = OS.esc(f.label || '') +
          '<small>' + (cur + 1) + ' / ' + flyers.length + ' · tap to close</small>';
        view.querySelector('.prev').disabled = cur === 0;
        view.querySelector('.next').disabled = cur === flyers.length - 1;
      }
      function go(d) {
        var n = cur + d;
        if (n < 0 || n >= flyers.length) return;
        cur = n; show();
      }
      function closeView() {
        if (!view) return;
        var v = view; view = null;
        v.classList.remove('on');
        setTimeout(function () { v.remove(); }, 180);
      }

      return {
        back: function () { if (view) { closeView(); return true; } return false; },
        close: function () { closed = true; }
      };
    }
  });
})();
