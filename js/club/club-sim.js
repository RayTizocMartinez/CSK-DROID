/* =====================================================================
   COLD START COMEDY CLUB — the simulation (no graphics, no page).
   One tick = one second of show time. A show is 600 ticks (10 minutes),
   cleanup is 300 ticks (5 minutes). The page calls ClubSim.advance(S, secs)
   with however much real time passed, so a show keeps going while the
   player is away and catches up instantly when they come back.
   ===================================================================== */
(function (root) {
  'use strict';

  var SHOW_LEN = 600, CLEAN_LEN = 300;
  var SLOTS = [
    { role: 'host', len: 45 }, { role: 'opener', len: 120 }, { role: 'host', len: 20 },
    { role: 'middle', len: 165 }, { role: 'host', len: 20 }, { role: 'headliner', len: 210 }, { role: 'host', len: 20 }
  ];
  // the opener also hosts: does the open, the in-betweens and the close
  var BREAK = { id: 'break', name: 'Short break', punch: 2.5, nerve: 8, host: true, isBreak: true };
  var RANK = { openmic: 0, feature: 1, headliner: 2, legend: 3 };
  var LEVELS = ['Open Mic', 'Feature', 'Headliner', 'Legend'];
  var DOOR = 10, DRINK = 6, SPECIAL_PRICE = 4;
  // seconds before the staff gets there and rolls the dice
  var ISSUE_TIME = { heckle: 12, phone: 15, loud: 12, woo: 10, bomb: 30 };

  // seats: 4 rows of 6 split by a center aisle
  var SEATS = [];
  [-3.4, -2.0, -0.6, 0.8, 2.2, 3.6].forEach(function (z, r) {      // rows 5 and 6 come with the More Seats upgrade
    [-3, -2, -1, 1, 2, 3].forEach(function (x) { SEATS.push({ x: x * 1.0 + (x < 0 ? -0.1 : 0.1), z: z, row: r + 1, bar: false, aisle: 0 }); });
  });

  /* ---------- the theater: 30-minute, 5-comic shows for 72 people ---------- */
  var TSLOTS = [
    { role: 'host', len: 60 }, { role: 'opener', len: 240 }, { role: 'host', len: 30 }, { role: 'feature1', len: 300 }, { role: 'host', len: 30 },
    { role: 'feature2', len: 300 }, { role: 'host', len: 30 }, { role: 'feature3', len: 300 }, { role: 'host', len: 30 }, { role: 'headliner', len: 450 }, { role: 'host', len: 30 }
  ];
  var TSEATS = [];   // 6 rows of 12 in three sections, with two aisles
  [-5, -3.6, -2.2, -0.8, 0.6, 2.0].forEach(function (z, r) {
    [-7.5, -6.5, -5.5, -4.5, -1.5, -0.5, 0.5, 1.5, 4.5, 5.5, 6.5, 7.5].forEach(function (x) { TSEATS.push({ x: x, z: z, row: r + 1, bar: false, aisle: x < 0 ? -3 : 3 }); });
  });
  var VEN = {
    club: { id: 'club', name: 'Cold Start Comedy Club', showLen: 600, cleanLen: 300, slots: SLOTS, seats: SEATS, roles: ['opener', 'middle', 'headliner'], bouncers: 1, bartenders: 1, door: 10 },
    theater: { id: 'theater', name: 'Cold Start Theater', showLen: 1800, cleanLen: 900, slots: TSLOTS, seats: TSEATS, roles: ['opener', 'feature1', 'feature2', 'feature3', 'headliner'], bouncers: 3, bartenders: 2, door: 15 }
  };
  function V(x) { return VEN[(x && x.venue) || 'club']; }
  var ROLE_NAMES = { opener: 'Opener', middle: 'Middle', feature1: 'Feature', feature2: 'Feature', feature3: 'Feature', headliner: 'Headliner' };

  function rnd(S) { // small seeded random so a saved show continues the same way
    S.seed = (S.seed * 1664525 + 1013904223) >>> 0;
    return S.seed / 4294967296;
  }
  function pick(S, arr) { return arr[Math.floor(rnd(S) * arr.length)]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------- a fresh club ---------- */
  /* ---------- upgrades: what club cash buys ---------- */
  var UPGRADES = [
    { id: 'bouncer', name: 'Bouncer training', max: 3, costs: [400, 900, 1800],
      desc: ['+1 to every bouncer roll.', '+2 to every bouncer roll.', '+3 to every roll, and he re-rolls a natural 1.'],
      note: 'A natural 1 is still a 1 until level 3.' },
    { id: 'bar', name: 'Better bartender', max: 3, costs: [300, 700, 1500],
      desc: ['15% more drinks sold.', '30% more drinks sold, and she slows down drunks before they get loud.', '45% more drinks sold.'] },
    { id: 'sound', name: 'Sound system', max: 3, costs: [500, 1200, 2500],
      desc: ['Every comic hits a little harder. Loud tables hurt less.', 'Every comic hits harder. Loud tables hurt a lot less.', 'Pro sound. Every comic hits hardest.'] },
    { id: 'seats', name: 'More seats', max: 2, costs: [800, 2000],
      desc: ['Adds a 5th row: up to 30 people.', 'Adds a 6th row: up to 36 people.'] }
  ];
  /* ---------- decor: makes the room nicer to look at, and earns prestige ----------
     Prestige decides the room's tier. The tier caps your booking level, so to book
     Feature, Headliner and Legend comics you need good shows AND a room to match.   */
  var DECOR = [
    { id: 'backdrop', name: 'Stage backdrop', costs: [250, 900, 2400], looks: ['Brick wall', 'Red velvet curtains', 'Gold trim and marquee bulbs'] },
    { id: 'floor', name: 'Floor', costs: [200, 800], looks: ['Red carpet runner down the aisle', 'Full carpet'] },
    { id: 'chairs', name: 'Seating', costs: [350, 1100], looks: ['Padded velvet seats', 'Velvet seats with brass trim'] },
    { id: 'wall', name: 'Wall of fame', costs: [300, 900], looks: ['4 framed comic posters', '8 posters with picture lights'] },
    { id: 'lights', name: 'House lights', costs: [250, 1000], looks: ['String lights over the crowd', 'Hanging pendant lamps'] },
    { id: 'bar', name: 'Bar', costs: [300, 1000], looks: ['Glowing LED strip', 'Marble top and a stocked shelf'] }
  ];
  var TIERS = [{ name: 'Dive bar', at: 0 }, { name: 'Lounge', at: 3 }, { name: 'Showroom', at: 6 }, { name: 'Premium club', at: 10 }];
  function decorLvl(S, id) { return (S.decor && S.decor[id]) || 0; }
  function prestige(S) { return DECOR.reduce(function (a, d) { return a + decorLvl(S, d.id); }, 0); }
  function tierOf(S) { var p = prestige(S), t = 0; TIERS.forEach(function (x, i) { if (p >= x.at) t = i; }); return t; }
  function levelCap(S) { return tierOf(S) + 1; }
  function decorCost(S, id) { var d = DECOR.filter(function (x) { return x.id === id; })[0], l = decorLvl(S, id); return l >= d.costs.length ? null : d.costs[l]; }
  function buyDecor(S, id) {
    var c = decorCost(S, id); if (c == null || S.cash < c || S.phase === 'show') return false;
    S.cash -= c; S.decor = S.decor || {}; S.decor[id] = decorLvl(S, id) + 1;
    // a level-up you already earned with good shows goes through as soon as the room is nice enough
    if (S.progress >= 2 && S.level < Math.min(4, levelCap(S))) { S.level++; S.progress = 0; S.leveledByDecor = true; }
    return true;
  }

  var FLYERS = 150, EXCHANGE = { cash: 200, tickets: 10, perDay: 3 };
  function upg(S, id) { return (S.upg && S.upg[id]) || 0; }
  function seatCount(S) { return S.venue === 'theater' ? TSEATS.length : 24 + 6 * upg(S, 'seats'); }
  function upgradeCost(S, id) { var u = UPGRADES.filter(function (x) { return x.id === id; })[0], l = upg(S, id); return l >= u.max ? null : u.costs[l]; }
  function buyUpgrade(S, id) {
    var c = upgradeCost(S, id); if (c == null || S.cash < c || S.phase === 'show') return false;
    S.cash -= c; S.upg = S.upg || {}; S.upg[id] = upg(S, id) + 1; return true;
  }
  function buyFlyers(S) { if (S.flyers || S.cash < FLYERS || S.phase === 'show') return false; S.cash -= FLYERS; S.flyers = 1; return true; }
  function dayKey() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function exchangesLeft(S) { var e = S.exchange || {}; return EXCHANGE.perDay - (e.day === dayKey() ? e.n : 0); }
  function exchange(S) {   // returns Drink Tickets to pay out, or 0
    if (exchangesLeft(S) <= 0 || S.cash < EXCHANGE.cash) return 0;
    var e = S.exchange && S.exchange.day === dayKey() ? S.exchange : { day: dayKey(), n: 0 };
    e.n++; S.exchange = e; S.cash -= EXCHANGE.cash; return EXCHANGE.tickets;
  }

  function newClub() {
    return {
      v: 1, seed: (Date.now() ^ 0x5bd1e995) >>> 0,
      cash: 300, level: 1, progress: 0, shows: 0, bestStars: 0,
      rules: { bouncer: 'normal', comp: true, bump: 'never', long: true },
      upg: { bouncer: 0, bar: 0, sound: 0, seats: 0 }, flyers: 0, decor: {},
      lineup: { opener: null, middle: null, headliner: null },
      phase: 'book', show: null, clean: null, last: null, lastSeen: 0,
      acc: 0, speed: 1
    };
  }

  function fee(card, S) { return card.rarity === 'openmic' ? 0 : card.cost * (S && S.venue === 'theater' ? 60 : 25); }  // open mic comics work for drink tickets; the theater pays more
  function canBook(S, card) { return (RANK[card.rarity] || 0) <= S.level - 1; }
  function feesFor(S, cards) { return V(S).roles.reduce(function (a, k) { var c = cards[S.lineup[k]]; return a + (c ? fee(c, S) : 0); }, 0); }

  /* ---------- the crowd that shows up ---------- */
  function makeCrowd(S, byGM) {
    var cap = seatCount(S), flyer = S.flyers ? 4 : 0, SE = V(S).seats, th = S.venue === 'theater';
    var n = th ? Math.min(cap, 54 + flyer * 2 + Math.floor(rnd(S) * 14)) : Math.min(cap, 11 + S.level * 3 + upg(S, 'seats') * 4 + flyer + Math.floor(rnd(S) * 5));
    var SEATS = SE;
    var free = SE.slice(0, cap).map(function (s, i) { return i; });
    // fill front rows first, bar stools last-ish, with some shuffle
    free.sort(function (a, b) { return (SEATS[a].bar ? 9 : SEATS[a].row) + rnd(S) * 2.2 - ((SEATS[b].bar ? 9 : SEATS[b].row) + rnd(S) * 2.2); });
    var out = [], id = 0;
    function add(type, group, t) {
      if (!free.length || out.length >= n) return;
      var seat = free.shift();
      out.push({ id: ++id, type: type, seat: seat, group: group || 0, arriveT: t, stateT: t, state: 'out',
        mood: 50 + rnd(S) * 10 - (type === 'heckler' ? 8 : 0), base: (rnd(S) - 0.5) * 12 - (type === 'heckler' ? 6 : 0), drunk: type === 'drunk' ? 2 : 0, drinks: 0, cut: false,
        issue: null, calmUntil: 0, warned: 0 });
    }
    var g = 0;
    while (out.length < n) {
      var r = rnd(S) * 100, t = Math.floor(rnd(S) < 0.85 ? rnd(S) * (th ? 150 : 80) : (th ? 150 : 80) + rnd(S) * 140);
      if (r < 38) add('regular', 0, t);
      else if (r < 47 + S.level * 2) add('heckler', 0, t + 20);
      else if (r < 60) { g++; var k = 3 + Math.floor(rnd(S) * 2); for (var i = 0; i < k; i++) add('bachelorette', g, t + i * 2); }
      else if (r < 72) add('phone', 0, t);
      else if (r < 84) add('drunk', 0, t);
      else { g++; add('date', g, t); add('date', g, t + 1); }
    }
    var scoutChance = (th ? 0.55 : 0.35) * (byGM && curGM(S).perk === 'scout' ? 2 : 1);
    if (S.level >= 2 && rnd(S) < scoutChance && free.length) add('scout', 0, (th ? 500 : 200) + Math.floor(rnd(S) * (th ? 600 : 180)));
    return out;
  }

  /* ---------- start a show ---------- */
  function startShow(S, cards, byGM) {
    var lu = {};
    V(S).roles.forEach(function (k) {
      var c = cards[S.lineup[k]];
      lu[k] = { id: c.id, name: c.name, punch: c.punch, nerve: c.nerve, rarity: c.rarity, cost: c.cost };
    });
    var fees = feesFor(S, cards);
    S.cash -= fees;
    var flyered = !!S.flyers;
    S.phase = 'show'; S.acc = 0; S.lastSeen = 0;
    S.show = {
      venue: V(S).id, gm: !!byGM, t: 0, lineup: lu, fees: fees, crowd: makeCrowd(S, byGM), gmId: byGM ? curGM(S).id : null, log: [], vibe: 50, vibeSum: 0, vibeN: 0, peak: 0,
      door: 0, bar: 0, comps: 0, walkouts: 0, bounced: 0, special: { until: -1, ready: 0 }, lastComp: -999,
      expect: S.venue === 'theater' ? 11 : (S.level - 1) * 5,   // a bigger room's crowd expects more
      roomBonus: (S.venue === 'theater' ? 5 : tierOf(S) * 1.5) + (byGM ? curGM(S).room : 0),  // a nicer room (and a better GM) puts people in a better mood
      slot: -1, m: 0, ema: 0, bombRun: 0, killRun: 0, killing: false, bumped: false, L: 0, issues: [], nextIssue: 1,
      laughs: 0, best: { name: '', score: -99 }, perSlot: {}, rolls: []
    };
    if (flyered) { S.flyers = 0; say(S, 'Your flyers worked. Extra people at the door tonight.', 'good'); }
    var rest = V(S).roles.slice(1).map(function (k) { return lu[k].name; });
    say(S, (byGM ? 'Your GM opened the doors. ' : 'Doors are open. ') + lu.opener.name + ' hosts and opens, then ' + rest.slice(0, -1).join(', ') + ' and ' + rest[rest.length - 1] + '.', 'info');
  }

  function say(S, text, kind) { S.show.log.push({ t: S.show.t, text: text, kind: kind || 'info' }); if (S.show.log.length > 120) S.show.log.shift(); }
  function slotAt(t, sh) { var SL = V(sh).slots, a = 0; for (var i = 0; i < SL.length; i++) { if (t < a + SL[i].len) return { i: i, start: a, end: a + SL[i].len, role: SL[i].role }; a += SL[i].len; } return { i: SL.length - 1, start: V(sh).showLen, end: V(sh).showLen, role: 'host' }; }
  function performer(sh) {
    var s = slotAt(sh.t, sh);
    var op = sh.lineup.opener;
    if (sh.bumped && sh.slot === s.i) return s.role === 'opener' ? BREAK : hostOf(op);   // bumping the opener's own set cuts to a break
    if (s.role === 'host') return hostOf(op);
    return sh.lineup[s.role];
  }
  function hostOf(op) { return { id: op.id, name: op.name, punch: op.punch, nerve: op.nerve, rarity: op.rarity, host: true, hosting: true }; }
  function seated(sh) { return sh.crowd.filter(function (p) { return p.state === 'seated'; }); }
  function neighbors(sh, p) {
    var SE = V(sh).seats, a = SE[p.seat];
    return seated(sh).filter(function (q) { if (q === p) return false; var b = SE[q.seat]; return b.row === a.row && b.bar === a.bar && Math.abs(b.x - a.x) < 1.3; });
  }
  function where(p, sh) { var s = V(sh).seats[p.seat]; return s.bar ? 'at the bar' : 'row ' + s.row; }
  var NAMES = { regular: 'Regular', heckler: 'Heckler', bachelorette: 'Bachelorette party', phone: 'Guy on his phone', drunk: 'Drunk regular', date: 'Date night couple', scout: 'Industry scout' };

  function openIssue(S, kind, p) {
    var sh = S.show;
    var is = { id: sh.nextIssue++, kind: kind, pid: p ? p.id : 0, t0: sh.t, deadline: sh.t + ISSUE_TIME[kind] };
    // each bouncer handles one problem at a time: extra problems wait their turn
    if (kind === 'heckle' || kind === 'phone' || kind === 'loud') {
      var busy = sh.issues.filter(function (x) { return x.kind === 'heckle' || x.kind === 'phone' || x.kind === 'loud'; }).length;
      if (busy >= V(sh).bouncers) is.deadline += 12 * (busy - V(sh).bouncers + 1);
    }
    sh.issues.push(is); if (p) p.issue = is.id;
    var msg = kind === 'heckle' ? 'A heckler ' + where(p, S.show) + ' is yelling at ' + performer(sh).name + '.'
      : kind === 'phone' ? 'Phone guy ' + where(p, S.show) + ' has his screen at full brightness.'
      : kind === 'loud' ? 'The drunk regular ' + where(p, S.show) + ' is getting loud.'
      : kind === 'woo' ? 'The bachelorette party is screaming WOOO.'
      : performer(sh).name + ' is bombing.';
    say(S, msg, 'issue');
    return is;
  }
  function closeIssue(S, is) {
    var sh = S.show; sh.issues = sh.issues.filter(function (x) { return x !== is; });
    var p = patron(sh, is.pid); if (p && p.issue === is.id) p.issue = null;
  }
  function patron(sh, id) { for (var i = 0; i < sh.crowd.length; i++) if (sh.crowd[i].id === id) return sh.crowd[i]; return null; }
  function leave(S, p, why) {
    var sh = S.show; if (p.state !== 'seated' && p.state !== 'walking') return;
    p.state = 'leaving'; p.stateT = sh.t;
    if (p.issue) { var is = sh.issues.filter(function (x) { return x.id === p.issue; })[0]; if (is) closeIssue(S, is); }
    if (why === 'bounce') { sh.bounced++; seated(sh).forEach(function (q) { if (q !== p) q.mood -= 2.5; }); }
    else { sh.walkouts++; say(S, NAMES[p.type] + ' ' + where(p, S.show) + ' walked out.', 'bad'); }
  }
  function moodAll(sh, d) { seated(sh).forEach(function (q) { q.mood = clamp(q.mood + d, 0, 100); }); }

  /* ---------- what each choice does ---------- */
  // who: 'you' (the player tapped it) or 'staff' (house rules handled it)
  var ACTIONS = {
    heckle: [
      { id: 'warn', label: 'Warn them' }, { id: 'comp', label: 'Comp a drink ($6)' }, { id: 'bounce', label: 'Bounce them' }],
    phone: [{ id: 'ask', label: 'Ask him to put it away' }, { id: 'bounce', label: 'Bounce him' }],
    loud: [{ id: 'water', label: 'Water and a warning' }, { id: 'cut', label: 'Cut him off' }, { id: 'bounce', label: 'Bounce him' }],
    woo: [{ id: 'crowd', label: 'Cue crowd work' }, { id: 'shush', label: 'Shush them' }],
    bomb: [{ id: 'bump', label: 'Bump them' }, { id: 'ride', label: 'Let them ride' }]
  };
  function act(S, issueId, action, who) {
    var sh = S.show; if (!sh) return null;
    var is = sh.issues.filter(function (x) { return x.id === issueId; })[0]; if (!is) return null;
    var p = patron(sh, is.pid), you = who !== 'staff', ok = false, msg = '', perf = performer(sh);
    var luck = rnd(S);
    switch (is.kind + ':' + action) {
      case 'heckle:warn': ok = luck < (you ? 0.65 : 0.45); msg = ok ? 'The heckler settled down.' : 'The heckler ignored the warning.'; if (ok) p.calmUntil = sh.t + 120; p.warned++; break;
      case 'heckle:comp': ok = luck < 0.88; S.show.comps += DRINK; p.drinks++; p.mood += 10; msg = ok ? 'A free drink shut the heckler up.' : 'The heckler took the free drink and kept yelling.'; if (ok) p.calmUntil = sh.t + 150; break;
      case 'heckle:bounce': case 'loud:bounce': case 'phone:bounce': ok = true; msg = NAMES[p.type] + ' got bounced.'; leave(S, p, 'bounce'); break;
      case 'phone:ask': ok = luck < (you ? 0.9 : 0.6); msg = ok ? 'Phone guy put it away.' : 'Phone guy said "one sec" and kept scrolling.'; if (ok) { p.calmUntil = sh.t + 160; p.mood -= 3; } break;
      case 'loud:water': ok = luck < (you ? 0.72 : 0.5); msg = ok ? 'Water calmed the drunk regular down.' : 'The drunk regular yelled "I\'M FINE".'; if (ok) { p.calmUntil = sh.t + 120; p.drunk = Math.max(0, p.drunk - 1); } break;
      case 'loud:cut': ok = true; p.cut = true; p.calmUntil = sh.t + 200; p.mood -= 6; msg = 'The drunk regular got cut off. Quiet now, but no more bar money from him.'; break;
      case 'woo:crowd':
        ok = perf.nerve >= 4 || luck < 0.35;
        if (ok) { moodAll(sh, 5); sh.crowd.forEach(function (q) { if (q.type === 'bachelorette' && q.state === 'seated') q.mood += 6; }); sh.laughs += 3; msg = perf.name + ' roasted the bachelorette party. Huge laugh.'; }
        else { moodAll(sh, -2); msg = perf.name + ' tried crowd work on the bachelorettes. It got weird.'; }
        break;
      case 'woo:shush': ok = true; sh.crowd.forEach(function (q) { if (q.group === p.group) { q.mood -= 4; q.calmUntil = sh.t + 140; } }); msg = 'The bachelorette party got shushed.'; break;
      case 'bomb:bump': ok = true; sh.bumped = true; sh.bombRun = 0;
        msg = slotAt(sh.t, sh).role === 'opener' ? perf.name + ' got cut short. Quick break, bar rush.' : sh.lineup.opener.name + ' bumped ' + perf.name + ' and took the stage back.'; break;
      case 'bomb:ride': ok = true; sh.m += 0.5; sh.bombRun = -25; msg = perf.name + ' is riding it out.'; break;
      default: return null;
    }
    msg = (you ? '' : 'Staff: ') + msg;
    if (ok || action === 'bounce' || action === 'cut' || is.kind === 'woo' || is.kind === 'bomb') closeIssue(S, is);
    else { is.deadline = sh.t + Math.round(ISSUE_TIME[is.kind] * 0.7); is.t0 = sh.t; }
    say(S, msg, ok ? 'good' : 'bad');
    return { ok: ok, text: msg };
  }

  /* ---------- the bouncer rolls a die ----------
     Every problem in the crowd gets settled automatically with a six-sided die.
     The bouncer rule changes what he's going for:
       Chill:       talks them down on a 4+. A 1 makes it worse.
       One warning: warns on a 3+. If they act up again, bounces them on a 2+.
       Strict:      bounces them on a 2+. A 1 turns it into a scene.            */
  function die(S) { return 1 + Math.floor(rnd(S) * 6); }
  function rolled(S, p, v) { var sh = S.show; sh.rolls.push({ t: sh.t, pid: p ? p.id : 0, v: v }); if (sh.rolls.length > 12) sh.rolls.shift(); }
  function retry(S, is, secs) { is.deadline = S.show.t + secs; is.t0 = S.show.t; }
  function calm(S, is, p, secs, text, v) { closeIssue(S, is); p.calmUntil = S.show.t + secs; say(S, 'Bouncer rolled a ' + v + '. ' + text, 'good'); }
  function bounce(S, is, p, v, messy) {
    var who = NAMES[p.type] + ' ' + where(p, S.show);
    leave(S, p, 'bounce');
    if (messy) { moodAll(S.show, -4); say(S, 'Bouncer rolled a 1. Bouncing the ' + who.toLowerCase() + ' turned into a whole scene.', 'bad'); }
    else say(S, 'Bouncer rolled a ' + v + '. ' + who + ' got walked out.', 'info');
  }
  function staffHandle(S, is) {
    var r = S.rules, sh = S.show, p = patron(sh, is.pid);
    if (is.kind === 'bomb') return act(S, is.id, r.bump === 'fast' ? 'bump' : 'ride', 'staff');
    if (is.kind === 'woo') {   // the host decides: roast them or shush them
      var v0 = die(S), host = performer(sh); rolled(S, p, v0);
      if (v0 + (host.nerve >= 5 ? 1 : 0) >= 4) { closeIssue(S, is); moodAll(sh, 5); sh.crowd.forEach(function (q) { if (q.type === 'bachelorette' && q.state === 'seated') q.mood += 6; }); sh.laughs += 3; say(S, 'Rolled a ' + v0 + '. ' + host.name + ' roasted the bachelorette party. Huge laugh.', 'good'); }
      else { closeIssue(S, is); sh.crowd.forEach(function (q) { if (q.group === p.group) { q.mood -= 4; q.calmUntil = sh.t + 140; } }); say(S, 'Rolled a ' + v0 + '. The bachelorette party got shushed.', 'info'); }
      return;
    }
    if (!p) { closeIssue(S, is); return; }
    var tr = upg(S, 'bouncer') + (sh.gmId && gmById(sh.gmId).perk === 'bouncer' ? 1 : 0), v = die(S);
    if (v === 1 && tr >= 3) v = die(S);                 // fully trained: re-roll a natural 1
    rolled(S, p, v);
    var eff = v === 1 ? 1 : v + tr;                      // training adds to the roll, but a natural 1 is still a 1
    var what = is.kind === 'heckle' ? 'The heckler' : is.kind === 'loud' ? 'The drunk regular' : 'Phone guy';
    if (r.bouncer === 'strict') { if (v >= 2) bounce(S, is, p, v, false); else bounce(S, is, p, v, true); return; }
    if (r.bouncer === 'normal' && p.warned >= 1) {
      if (v >= 2) bounce(S, is, p, v, false); else bounce(S, is, p, v, true);
      return;
    }
    var need = r.bouncer === 'chill' ? 4 : 3;
    if (eff >= need) {
      if (is.kind === 'loud') p.drunk = Math.max(0, p.drunk - 1);
      if (is.kind === 'phone') p.mood -= 3;
      calm(S, is, p, r.bouncer === 'chill' ? 150 : 120, what + (is.kind === 'phone' ? ' put it away.' : ' settled down.'), v + (tr && v > 1 ? ' (+' + tr + ' training)' : ''));
      p.warned++;
    } else if (v === 1) {
      moodAll(sh, -2); p.warned++;
      say(S, 'Bouncer rolled a 1. ' + what + ' got louder about it.', 'bad');
      retry(S, is, 15);
    } else {
      p.warned++;
      say(S, 'Bouncer rolled a ' + v + (tr ? ' (+' + tr + ' training)' : '') + '. ' + what + ' ignored the warning.', 'bad');
      retry(S, is, 18);
    }
  }

  function special(S, why) {
    var sh = S.show; if (!sh || sh.t < sh.special.ready) return false;
    sh.special.until = sh.t + 60; sh.special.ready = sh.t + 150; sh.specials = (sh.specials || 0) + 1;
    say(S, why || 'Drink special! $4 drinks for the next minute.', 'good');
    return true;
  }

  /* ---------- one second of show ---------- */
  var TYPE = { regular: 1, heckler: 0.8, bachelorette: 1.35, phone: 0.4, drunk: 1.15, date: 0.95, scout: 0.75 };
  function showTick(S) {
    var sh = S.show, t = sh.t;
    // arrivals: walk in from the door, sit down ~8 seconds later
    sh.crowd.forEach(function (p) {
      if (p.state === 'out' && t >= p.arriveT) { p.state = 'walking'; p.stateT = t; sh.door += V(sh).door; if (p.type === 'scout') say(S, 'An industry scout just walked in. Make it a good night.', 'scout'); }
      else if (p.state === 'walking' && t - p.stateT >= 8) { p.state = 'seated'; p.stateT = t; }
      else if (p.state === 'leaving' && t - p.stateT >= 10) { p.state = 'gone'; p.stateT = t; }
    });
    // who's up
    var s = slotAt(t, sh);
    if (s.i !== sh.slot) {
      var prev = sh.slot >= 0 ? V(sh).slots[sh.slot].role : null;
      if (prev && prev !== 'host' && sh.killing && S.rules.long) { moodAll(sh, 3); say(S, sh.lineup[prev].name + ' went a little long and the room loved it.', 'good'); }
      sh.slot = s.i; sh.bumped = false; sh.bombRun = 0; sh.killRun = 0; sh.killing = false; sh.ema = 0;
      sh.issues.filter(function (x) { return x.kind === 'bomb'; }).forEach(function (x) { closeIssue(S, x); });
      var hn = sh.lineup.opener.name;
      if (s.role === 'opener') { say(S, hn + ' goes into their own set.', 'info'); sh.m = (rnd(S) - 0.5) * 0.4; }
      else if (s.role !== 'host') { say(S, hn + ' brings up ' + sh.lineup[s.role].name + '.', 'info'); sh.m = (rnd(S) - 0.5) * 0.4; }
      else if (t > 0) say(S, t >= V(sh).showLen - 30 ? hn + ' closes out the night.' : hn + ' is back up hosting.', 'info');
      else say(S, hn + ' opens the show as host.', 'info');
    }
    var perf = performer(sh), room = seated(sh);
    // how the set is going this second
    var hecklers = sh.issues.filter(function (x) { return x.kind === 'heckle'; }).length;
    var noise = sh.issues.filter(function (x) { return x.kind === 'loud' || x.kind === 'woo'; }).length;
    sh.m += (rnd(S) - 0.5) * 0.55 - sh.m * 0.06;
    var skill = perf.punch / 8, grit = perf.nerve / 8, spec = t < sh.special.until;
    var star = perf.host ? 0 : [0, 0.15, 0.35, 0.5][RANK[perf.rarity] || 0];   // bigger names get more benefit of the doubt
    var L = -0.45 + skill * 1.7 + star + sh.m * 0.8 + (sh.vibe - 50) / 140 + (spec ? 0.15 : 0) - hecklers * (0.95 - grit * 0.75) - noise * 0.22 * (1 - 0.25 * upg(S, 'sound')) + 0.035 * upg(S, 'sound');
    if (room.length < 6) L -= 0.3;                    // tiny crowds don't laugh
    sh.L = L; sh.ema = sh.ema * 0.92 + L * 0.08;
    var sk = perf.id + (perf.hosting ? ':host' : ''), score = sh.perSlot[sk] || (sh.perSlot[sk] = { name: perf.name, sum: 0, n: 0 });
    score.sum += L; score.n++;
    if (L > 0.8) sh.laughs++;
    // each person drifts toward how much they're enjoying this set (drinks and comps give a bump that fades)
    room.forEach(function (p) {
      var k = L * TYPE[p.type]; if (p.type === 'date' && L < 0) k *= 1.4;
      var want = clamp(50 + p.base - sh.expect + sh.roomBonus + 34 * clamp(k, -1.6, 1.6) + (spec ? 3 : 0), 0, 100);
      p.mood = clamp(p.mood + (want - p.mood) * 0.045, 0, 100);
    });
    sh.issues.forEach(function (is) {
      var p = patron(sh, is.pid); if (!p) return;
      if (is.kind === 'phone') neighbors(sh, p).forEach(function (q) { q.mood = clamp(q.mood - 0.35, 0, 100); });
      if (is.kind === 'heckle' || is.kind === 'loud') neighbors(sh, p).forEach(function (q) { q.mood = clamp(q.mood - 0.2, 0, 100); });
    });
    // the room's vibe
    sh.vibe = room.length ? room.reduce(function (a, p) { return a + p.mood; }, 0) / room.length : 50;
    if (t >= 45) { sh.vibeSum += sh.vibe; sh.vibeN++; sh.peak = Math.max(sh.peak, sh.vibe); }
    // bar
    room.forEach(function (p) {
      if (p.cut) return;
      var c = p.type === 'drunk' ? 0.018 : p.type === 'bachelorette' ? 0.011 : p.type === 'scout' ? 0.003 : 0.006;
      if (spec) c *= 2.2;
      c *= 1 + 0.15 * upg(S, 'bar');
      if (sh.gmId && gmById(sh.gmId).perk === 'bar') c *= 1.1;
      if (perf.isBreak) c *= 3;
      c *= Math.min(1, V(sh).bartenders * 30 / Math.max(1, room.length));   // one bartender can keep up with about 30 people
      if (rnd(S) < c) { p.drinks++; sh.bar += spec ? SPECIAL_PRICE : DRINK; if (p.type === 'drunk' || rnd(S) < 0.3) p.drunk++; p.mood = clamp(p.mood + 1.5, 0, 100); }
    });
    // walkouts
    room.forEach(function (p) {
      if (p.type === 'scout') return;
      if ((p.mood < 22 || (p.type === 'date' && p.mood < 30)) && rnd(S) < 0.04) {
        if (p.type === 'date') sh.crowd.forEach(function (q) { if (q.group === p.group && q.state === 'seated') leave(S, q); });
        else leave(S, p);
      }
    });
    // new problems
    room.forEach(function (p) {
      if (p.issue || t < p.calmUntil || t - p.stateT < 25 || t < 40) return;
      var r = rnd(S);
      if (p.type === 'heckler' && r < 0.01 + (sh.vibe < 45 ? 0.012 : 0)) openIssue(S, 'heckle', p);
      else if (p.type === 'phone' && r < 0.007) openIssue(S, 'phone', p);
      else if (p.type === 'drunk' && p.drunk >= 3 && r < (upg(S, 'bar') >= 2 ? 0.006 : 0.012)) openIssue(S, 'loud', p);
      else if (p.type === 'bachelorette' && r < 0.0035 && !sh.issues.some(function (x) { return x.kind === 'woo'; })) openIssue(S, 'woo', p);
    });
    // a host who has the room going gets the bartender to call a drink special
    if (perf.hosting) {
      sh.hostRun = L > 0.5 ? (sh.hostRun || 0) + 1 : Math.max(0, (sh.hostRun || 0) - 1);
      if (sh.hostRun >= 8 && t >= sh.special.ready) { sh.hostRun = 0; special(S, perf.name + ' has the room rolling. The bartender calls a drink special: $4 drinks for a minute!'); }
    }
    // a comic who's eating it
    if (!perf.host) {
      sh.bombRun = sh.ema < -0.25 ? sh.bombRun + 1 : Math.max(0, sh.bombRun - 2);
      if (sh.bombRun >= 20 && !sh.issues.some(function (x) { return x.kind === 'bomb'; })) openIssue(S, 'bomb', null);
      sh.killRun = sh.ema > 1.0 ? sh.killRun + 1 : 0;
      if (sh.killRun === 25 && !sh.killing) { sh.killing = true; say(S, perf.name + ' is killing!', 'good'); }
    }
    // staff comp a round when the room goes cold
    if (S.rules.comp && !(sh.gmId && gmById(sh.gmId).perk === 'nocomp') && sh.vibe < 38 && t - sh.lastComp > 90 && room.length) {
      sh.lastComp = t;
      room.slice().sort(function (a, b) { return a.mood - b.mood; }).slice(0, 3).forEach(function (p) { p.mood += 9; p.drinks++; sh.comps += DRINK; });
      say(S, 'Staff comped a round to the coldest tables.', 'info');
    }
    // timers ran out: house rules take over
    sh.issues.slice().forEach(function (is) { if (t >= is.deadline) staffHandle(S, is); });
    sh.t++;
    if (sh.t >= V(sh).showLen) endShow(S);
  }

  /* ---------- the night's results ---------- */
  var REVIEWS = {
    1: ['"I have been to funerals with more laughs." - Yelp, 1 star', '"The bartender was funnier than the lineup." - Google review', '"Left at intermission. There was no intermission." - a guy on Reddit'],
    2: ['"Some laughs. Mostly coughing." - Yelp', '"The headliner tried. We all saw him try." - Google review', '"Drinks were cold. So was the room." - Yelp'],
    3: ['"Solid Wednesday. Would come back if nothing else is on." - Yelp', '"A couple of real bangers in there." - Google review', '"Fine! It was fine! Good night out." - a mom on Facebook'],
    4: ['"Cried laughing during the headliner. Mascara everywhere." - Yelp', '"Best room in San Antonio right now." - Google review', '"Brought my dad. He laughed. My dad doesn\'t laugh." - Yelp'],
    5: ['"I hurt something laughing. Worth it." - Yelp, 5 stars', '"Legendary night. People will lie about being there." - Google review', '"This place is on fire. Not literally. Fire marshal please stop calling." - Yelp']
  };
  function endShow(S) {
    var sh = S.show;
    var avg = sh.vibeN ? sh.vibeSum / sh.vibeN : 50;
    var came = Math.max(1, sh.crowd.filter(function (p) { return p.state !== 'out'; }).length);
    // walkouts and bounces count as a share of the crowd, so a bigger room isn't punished for being bigger
    var score = avg + Math.max(0, sh.peak - 70) * 0.25 - sh.walkouts / came * 30 - sh.bounced / came * 21 + Math.min(6, sh.laughs * 0.04);
    var stars = score < 46 ? 1 : score < 56 ? 2 : score < 65 ? 3 : score < 74 ? 4 : 5;
    var scout = sh.crowd.some(function (p) { return p.type === 'scout' && p.state !== 'out'; });
    var mvp = null; Object.keys(sh.perSlot).forEach(function (k) { var x = sh.perSlot[k]; if (/:host$/.test(k) || k === 'break') return; var a = x.sum / Math.max(1, x.n); if (!mvp || a > mvp.avg) mvp = { name: x.name, avg: a }; });
    var gross = sh.door + sh.bar - sh.comps, gmCut = sh.gm ? Math.round((sh.door + sh.bar) * (sh.gmId ? gmById(sh.gmId).cut : GM_CUT)) : 0;
    var net = gross - gmCut;
    var res = { stars: stars, score: Math.round(score), avg: Math.round(avg), door: sh.door, bar: sh.bar, comps: sh.comps, fees: sh.fees, net: net,
      walkouts: sh.walkouts, bounced: sh.bounced, crowd: sh.crowd.filter(function (p) { return p.state !== 'out'; }).length, mvp: mvp ? mvp.name : '',
      scout: scout, scoutHit: scout && stars >= 4, levelBefore: S.level, levelAfter: S.level,
      tickets: sh.gm ? 0 : S.venue === 'theater' ? stars * 15 + (scout && stars >= 4 ? 20 : 0) : stars * 6 + (scout && stars >= 4 ? 10 : 0),
      gm: sh.gm, gmCut: gmCut, venue: V(sh).id, lineup: V(sh).roles.map(function (k) { return sh.lineup[k].name; }),
      reviews: [], seen: !!sh.gm, endedAt: Date.now() };
    var pool = REVIEWS[stars].slice(); for (var i = 0; i < 2; i++) res.reviews.push(pool.splice(Math.floor(rnd(S) * pool.length), 1)[0]);
    S.cash += net + (res.scoutHit ? (S.venue === 'theater' ? 300 : 100) : 0);
    if (S.venue === 'theater') { /* the theater books anyone: no levels to win or lose */ }
    else if (stars >= 4) {
      S.progress = Math.min(2, S.progress + (res.scoutHit ? 2 : 1));
      if (S.progress >= 2 && S.level < 4) {
        if (S.level < levelCap(S)) { S.level++; S.progress = 0; }
        else res.roomHolds = true;          // earned it, but the room isn't nice enough yet
      }
    }
    else if (stars <= 2) { S.level = Math.max(1, S.level - 1); S.progress = 0; }
    res.levelAfter = S.level;
    S.shows++; S.bestStars = Math.max(S.bestStars, stars);
    say(S, 'That\'s the show. ' + stars + (stars === 1 ? ' star.' : ' stars.'), stars >= 4 ? 'good' : stars <= 2 ? 'bad' : 'info');
    // keep only what the cleanup and recap need
    if (sh.gm) { S.gmLog = (S.gmLog || []).concat([{ stars: stars, net: net, cut: gmCut, at: Date.now(), lineup: res.lineup, gm: sh.gmId }]).slice(-12); }
    S.last = res; S.lastLog = sh.log.slice(-40); S.lastCrowd = sh.crowd.map(function (p) { return { seat: p.seat, drinks: p.drinks, state: p.state }; });
    S.phase = 'clean';
    S.clean = { t: 0, messes: makeMesses(S, sh) };
    S.show = null;
    return res;
  }
  function makeMesses(S, sh) {
    var out = [], total = sh.crowd.reduce(function (a, p) { return a + p.drinks; }, 0);
    var n = Math.min(S.venue === 'theater' ? 60 : 26, 6 + Math.round(total * 0.35) + sh.bounced * 2);
    for (var i = 0; i < n; i++) {
      var s = V(S).seats[Math.floor(rnd(S) * seatCount(S))];
      out.push({ kind: pick(S, ['cup', 'cup', 'spill', 'trash', 'napkin']), x: s.x + (rnd(S) - 0.5) * 0.9, z: s.z + (rnd(S) - 0.5) * 0.9 + 0.4, r: rnd(S) * 6.28 });
    }
    return out;
  }

  /* ---------- the general manager: runs the club once you've moved to the theater ----------
     Books your club lineup (or the best comics who are free), opens the doors whenever the
     room is clean, up to GM_PER_DAY shows a day. Takes GM_CUT of the door and bar.
     GM shows pay club cash only, no Drink Tickets.                                          */
  var GM_CUT = 0.25, GM_PER_DAY = 8, THEATER_PRICE = 50000;
  /* ---------- GM cards: who runs the club while you're at the theater ----------
     Better GMs run a hotter room (room) and more shows a day (perDay), but take a bigger
     cut of the door and bar (cut). Each has one perk. Hire once, swap between hires for free.  */
  var GMS = [
    { id: 'gm-1', name: 'The Nephew', rarity: 'openmic', hire: 0, cut: 0.12, room: 0, perDay: 4, perk: 'nocomp',
      perkText: 'Forgets to comp drinks when the room goes cold.', flavor: 'Want to write jokes together some time?' },
    { id: 'gm-2', name: 'The Barback', rarity: 'feature', hire: 6000, cut: 0.15, room: 2, perDay: 6, perk: 'bar',
      perkText: '10% more drinks sold on GM nights.', flavor: 'DRINKS!' },
    { id: 'gm-3', name: 'The Old Owner', rarity: 'headliner', hire: 18000, cut: 0.18, room: 4, perDay: 8, perk: 'bouncer',
      perkText: '+1 to every bouncer roll on GM nights.', flavor: 'Started this club when stand up was illegal.' },
    { id: 'gm-4', name: 'The UNKNOWN Industry Vet', rarity: 'legend', hire: 45000, cut: 0.22, room: 6, perDay: 10, perk: 'scout',
      perkText: 'Industry scouts show up twice as often.', flavor: 'Booked rooms in three cities but no one can prove it.' }
  ];
  function gmById(id) { return GMS.filter(function (g) { return g.id === id; })[0] || GMS[0]; }
  function curGM(C) { return C && C.gmId ? gmById(C.gmId) : null; }
  function ownsGM(S, id) { return !!(S.gmsOwned && S.gmsOwned[id]); }
  // every club (the original and the out-of-town ones) needs its own GM; the theater doesn't
  function hireGM(S, id, key) {
    var g = gmById(id), C = stateFor(S, key || 'club'); if (!S.theater || C.venue === 'theater') return false;
    if (!ownsGM(S, id)) { if (S.cash < g.hire) return false; S.cash -= g.hire; S.gmsOwned = S.gmsOwned || {}; S.gmsOwned[id] = 1; }
    var other = clubs(S).filter(function (c) { return c !== C && c.gmId === id; })[0];
    if (other) other.gmId = C.gmId || null;        // they were running another club: the two GMs trade places
    C.gmId = id; C.gm = true; return other ? keyOf(other) : true;
  }
  function gmAt(S, id) { return clubs(S).filter(function (c) { return c.gmId === id; })[0] || null; }
  function freeGM(S) { return GMS.filter(function (g) { return ownsGM(S, g.id) && !gmAt(S, g.id); })[0] || null; }
  /* ---------- every venue you own ---------- */
  var TOWN_PRICE = 20000, MAX_TOWNS = 2, TOWN_NAMES = ['Out of Town Club', 'Second Out of Town Club'];
  function keyOf(C) { return C.key || (C.venue === 'theater' ? 'theater' : 'club'); }
  function clubs(S) { return [S].concat(S.towns || []); }
  function venues(S) { return [S].concat(S.theater ? [S.theater] : [], S.towns || []); }
  function stateFor(S, key) { return venues(S).filter(function (v) { return keyOf(v) === key; })[0] || null; }
  function canBuyTown(S) { return !!S.theater && (S.towns || []).length < MAX_TOWNS && S.cash >= TOWN_PRICE; }
  function buyTown(S) {
    if (!canBuyTown(S)) return null;
    S.cash -= TOWN_PRICE; S.towns = S.towns || [];
    var n = S.towns.length + 1, C = newClub(), g = freeGM(S);
    delete C.v; delete C.speed; delete C.lastSeen;
    C.key = 'town' + n; C.name = TOWN_NAMES[n - 1]; C.cash = 0; C.gm = true; C.gmId = g ? g.id : null;
    C.seed = (S.seed ^ Math.imul(0x85ebca6b, n)) >>> 0;
    S.towns.push(C); return C;
  }
  var CARDS = {};
  function setCards(map) { CARDS = map || {}; }
  // which other venue has this comic? (a card can only be at one venue at a time) — returns its key, or ''
  function busyAt(S, id, key) {
    var hit = venues(S).filter(function (o) {
      if (keyOf(o) === key) return false;
      var lu = o.show ? o.show.lineup : null;
      if (lu && Object.keys(lu).some(function (k) { return lu[k].id === id; })) return true;
      return Object.keys(o.lineup || {}).some(function (k) { return o.lineup[k] === id; });
    })[0];
    return hit ? keyOf(hit) : '';
  }
  function canBookAt(S, card, key) {
    var C = stateFor(S, key) || S;
    if (busyAt(S, card.id, key)) return false;
    return C.venue === 'theater' ? true : canBook(C, card);
  }
  function gmShowsToday(S) { var g = S.gmDay || {}; return g.day === dayKey() ? g.n : 0; }
  function gmTryStart(S, R) {
    R = R || S; var key = keyOf(S);
    if (!S.gm || !R.theater || !S.gmId || gmShowsToday(S) >= curGM(S).perDay) return false;
    var roles = VEN.club.roles, used = {}, ok = true;
    // keep the player's lineup where it still works, fill the gaps with the best free comics
    roles.forEach(function (k) { var c = CARDS[S.lineup[k]]; if (!c || !canBookAt(R, c, key) || used[c.id]) S.lineup[k] = null; else used[c.id] = 1; });
    var pool = Object.keys(CARDS).map(function (id) { return CARDS[id]; }).filter(function (c) { return !used[c.id] && canBookAt(R, c, key); })
      .sort(function (a, b) { return (b.punch * 2 + b.nerve) - (a.punch * 2 + a.nerve); });
    roles.forEach(function (k) { if (!S.lineup[k]) { var c = pool.filter(function (x) { return !used[x.id] && S.cash >= fee(x, S); })[0] || pool.filter(function (x) { return !used[x.id] && !fee(x, S); })[0]; if (c) { S.lineup[k] = c.id; used[c.id] = 1; } else ok = false; } });
    if (!ok || S.cash < feesFor(S, CARDS)) return false;
    var g = S.gmDay && S.gmDay.day === dayKey() ? S.gmDay : { day: dayKey(), n: 0 }; g.n++; S.gmDay = g;
    startShow(S, CARDS, true);
    return true;
  }
  function canBuyTheater(S) { return !S.theater && tierOf(S) >= 3 && S.level >= 4 && S.cash >= THEATER_PRICE; }
  function buyTheater(S) {
    if (!canBuyTheater(S)) return false;
    S.cash -= THEATER_PRICE; S.gm = true; S.gmId = 'gm-1'; S.gmsOwned = { 'gm-1': 1 };   // the Nephew comes free with the building
    S.theater = { venue: 'theater', seed: (S.seed ^ 0x9e3779b9) >>> 0, level: 4, progress: 0, shows: 0, bestStars: 0,
      rules: { bouncer: 'normal', comp: true, bump: 'never', long: true }, upg: {}, decor: {}, flyers: 0,
      lineup: { opener: null, feature1: null, feature2: null, feature3: null, headliner: null }, phase: 'book', show: null, clean: null, last: null, acc: 0, cash: 0 };
    return true;
  }

  /* ---------- the clock ---------- */
  function advance(S, secs, R) {
    if (S.phase === 'book') {
      if (S.venue !== 'theater' && S.gm && !(S.last && !S.last.seen) && gmTryStart(S, R)) { /* GM opened the doors */ }
      else { S.acc = 0; return; }
    }
    S.acc += secs;
    var guard = 0;
    while (S.acc >= 1 && guard++ < 20000) {
      S.acc -= 1;
      if (S.phase === 'show') showTick(S);
      else if (S.phase === 'clean') {
        S.clean.t++;
        if (S.clean.t >= V(S).cleanLen) {
          S.phase = 'book';
          var keep = S.acc;
          if (S.venue !== 'theater' && S.gm && !(S.last && !S.last.seen) && gmTryStart(S, R)) { S.acc = keep; continue; }   // GM goes straight into the next show, using the leftover time
          S.acc = 0; break;
        }
      }
      else { S.acc = 0; break; }
    }
  }
  // every venue shares one wallet
  function advanceAll(S, secs) {
    advance(S, secs, S);
    if (S.theater) { var T = S.theater; T.cash = S.cash; T.level = 4; advance(T, secs, S); S.cash = T.cash; }
    (S.towns || []).forEach(function (C) { C.cash = S.cash; advance(C, secs, S); S.cash = C.cash; });
  }
  function withWallet(S, T, fn) { T.cash = S.cash; var r = fn(); S.cash = T.cash; return r; }

  root.ClubSim = {
    SHOW_LEN: SHOW_LEN, CLEAN_LEN: CLEAN_LEN, SLOTS: SLOTS, SEATS: SEATS, BREAK: BREAK, LEVELS: LEVELS, RANK: RANK, NAMES: NAMES, ACTIONS: ACTIONS,
    GMS: GMS, gmById: gmById, curGM: curGM, ownsGM: ownsGM, hireGM: hireGM, gmAt: gmAt, freeGM: freeGM,
    TOWN_PRICE: TOWN_PRICE, MAX_TOWNS: MAX_TOWNS, keyOf: keyOf, clubs: clubs, venues: venues, stateFor: stateFor, canBuyTown: canBuyTown, buyTown: buyTown,
    VEN: VEN, ROLE_NAMES: ROLE_NAMES, V: V, GM_CUT: GM_CUT, GM_PER_DAY: GM_PER_DAY, THEATER_PRICE: THEATER_PRICE, setCards: setCards, busyAt: busyAt, canBookAt: canBookAt,
    gmShowsToday: gmShowsToday, canBuyTheater: canBuyTheater, buyTheater: buyTheater, advanceAll: advanceAll, withWallet: withWallet,
    newClub: newClub, DECOR: DECOR, TIERS: TIERS, decorLvl: decorLvl, prestige: prestige, tierOf: tierOf, levelCap: levelCap, decorCost: decorCost, buyDecor: buyDecor, UPGRADES: UPGRADES, FLYERS: FLYERS, EXCHANGE: EXCHANGE, upg: upg, seatCount: seatCount, upgradeCost: upgradeCost, buyUpgrade: buyUpgrade,
    buyFlyers: buyFlyers, exchangesLeft: exchangesLeft, exchange: exchange, fee: fee, canBook: canBook, feesFor: feesFor, startShow: startShow, advance: advance, act: act, special: special,
    slotAt: slotAt, performer: performer, seated: seated, patron: patron
  };
})(typeof window !== 'undefined' ? window : globalThis);
