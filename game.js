'use strict';
/* Cinder Banner — an original turn-based tactics game.
   Initiative-order turns on a terrain grid: move ranges (BFS with terrain
   costs), weapon ranges, damage forecasts, counterattacks, specials with
   cooldowns, enemy AI, a 3-map campaign with XP / levels / stars, and a
   local save. Every sprite is drawn in code; every sound is synthesised.
   No assets, no network requests. */
const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 1280, H = 800;
const COLS = 10, ROWS = 8, TILE = 72, BX = 30, BY = 104;
const PX = 782, PW = 468; // right panel
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const key = (x, y) => x + ',' + y;
const inB = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
function hash(x, y, s) { let n = (x * 374761393 + y * 668265263 + (s || 0) * 974634211) >>> 0; n = (n ^ (n >> 13)) * 1274126177 >>> 0; return ((n ^ (n >> 16)) >>> 0) / 4294967295; }
let seed = 1234567;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }

/* ---------------- terrain ---------------- */
const TERRAIN = {
  '.': { name: 'Meadow', cost: 1, def: 0, avo: 0 },
  'r': { name: 'Old Road', cost: 1, def: 0, avo: 0 },
  'f': { name: 'Pinewood', cost: 2, def: 2, avo: 15 },
  'h': { name: 'Cinder Hill', cost: 2, def: 1, avo: 10, atk: 1 },
  'F': { name: 'Banner Fort', cost: 1, def: 3, avo: 10, heal: 4 },
  'w': { name: 'River', cost: 99, def: 0, avo: 0 },
  'b': { name: 'Stone Bridge', cost: 1, def: 0, avo: 0 },
  'a': { name: 'Ash Flats', cost: 1, def: 0, avo: 5 },
};

/* ---------------- unit classes ---------------- */
const CLASSES = {
  knight:   { label: 'Knight',   hp: 33, atk: 11, def: 7, spd: 5, move: 4, rmin: 1, rmax: 1, weapon: 'Oathblade',   special: 'Shield Wall', spCd: 3, color: '#3e6fb0', trim: '#d9b45b', blurb: 'Armoured anchor. Shield Wall guards nearby allies.' },
  archer:   { label: 'Archer',   hp: 21, atk: 10, def: 3, spd: 8, move: 5, rmin: 2, rmax: 3, weapon: 'Yew Longbow', special: 'Piercing Shot', spCd: 3, color: '#4d8a4a', trim: '#e6d28a', blurb: 'Strikes from 2-3 tiles. Cannot counter up close.' },
  mage:     { label: 'Pyromancer', hp: 19, atk: 12, def: 2, spd: 6, move: 4, rmin: 1, rmax: 2, weapon: 'Ember Tome', special: 'Ember Nova', spCd: 4, color: '#8a3d6e', trim: '#f0a35e', blurb: 'Fire magic that can leave foes burning.' },
  cleric:   { label: 'Cleric',   hp: 22, atk: 7,  def: 4, spd: 7, move: 5, rmin: 1, rmax: 2, weapon: 'Dawn Staff',  special: 'Radiance', spCd: 4, color: '#c9b458', trim: '#fff3c4', blurb: 'Mends allies instead of attacking them.' },
  cavalier: { label: 'Cavalier', hp: 26, atk: 10, def: 5, spd: 9, move: 7, rmin: 1, rmax: 1, weapon: 'Ash Lance',   special: 'Gallop', spCd: 3, color: '#a04a32', trim: '#f2c14e', blurb: 'Charge: +1 damage per 2 tiles ridden this turn.' },
  raider:   { label: 'Raider',   hp: 22, atk: 9,  def: 3, spd: 8, move: 5, rmin: 1, rmax: 1, weapon: 'Hook Axe',    special: '', spCd: 9, color: '#6e3b2e', trim: '#c98a5a', blurb: 'Fast ash-raider.' },
  brute:    { label: 'Brute',    hp: 33, atk: 11, def: 5, spd: 3, move: 3, rmin: 1, rmax: 1, weapon: 'Cinder Maul', special: '', spCd: 9, color: '#5a4a3a', trim: '#d97b4f', blurb: 'Slow, and hits like a falling chimney.' },
  hexer:    { label: 'Hexer',    hp: 18, atk: 11, def: 2, spd: 6, move: 4, rmin: 1, rmax: 2, weapon: 'Ash Hex',     special: '', spCd: 9, color: '#4a3a6e', trim: '#b48ae0', blurb: 'Curses from two tiles away.' },
  slinger:  { label: 'Slinger',  hp: 19, atk: 9,  def: 2, spd: 7, move: 5, rmin: 2, rmax: 3, weapon: 'Sling',       special: '', spCd: 9, color: '#77683a', trim: '#d9c98a', blurb: 'Pebbles, thrown with conviction.' },
  acolyte:  { label: 'Acolyte',  hp: 20, atk: 6,  def: 3, spd: 7, move: 5, rmin: 1, rmax: 2, weapon: 'Censer',      special: '', spCd: 9, color: '#5e5a6e', trim: '#c4b8e0', blurb: 'Mends the raider host.' },
  warlord:  { label: 'Ash Warlord', hp: 42, atk: 13, def: 6, spd: 6, move: 4, rmin: 1, rmax: 2, weapon: 'Bannerbreaker', special: 'Ember Nova', spCd: 3, color: '#7a1f1f', trim: '#ffb03a', blurb: 'Vex, who burned the banner. End him.' },
};
const HEROES = [
  { id: 'bram', name: 'Bram', cls: 'knight' },
  { id: 'wren', name: 'Wren', cls: 'archer' },
  { id: 'isolde', name: 'Isolde', cls: 'mage' },
  { id: 'tomas', name: 'Tomas', cls: 'cleric' },
  { id: 'sable', name: 'Sable', cls: 'cavalier' },
];

/* ---------------- campaign maps ---------------- */
const MAPS = [
  {
    name: 'I. The Ford of Embers', objective: 'Rout the raider band', par: 6,
    intro: 'Raiders hold the bridge. Cross the river and break them.',
    grid: [
      '..f..w..f.',
      '.ff..w..h.',
      '...r.bb...',
      '.h.r.w..f.',
      '...r.w.ff.',
      '.f.r.w....',
      '..F..w.h..',
      '....rw....',
    ],
    heroes: [[1, 6], [0, 5], [1, 7], [0, 7], [2, 6]],
    foes: [['raider', 6, 2, 'Skarn'], ['raider', 7, 4, 'Moss'], ['slinger', 8, 1, 'Pell'], ['brute', 6, 5, 'Hob'], ['hexer', 8, 6, 'Vessa'], ['raider', 7, 7, 'Rook']],
  },
  {
    name: 'II. Pinewood Ambush', objective: 'Rout the ambush — mind the trees', par: 7,
    intro: 'The pinewood is full of eyes. Forests grant cover: use them.',
    grid: [
      '.ff....ff.',
      'ff..hh..f.',
      '.f..FF..f.',
      '...f..f...',
      '.hh....hh.',
      'f..f..f..f',
      '.f......f.',
      '..r....r..',
    ],
    heroes: [[4, 7], [3, 6], [5, 7], [4, 6], [6, 7]],
    foes: [['raider', 1, 1, 'Skarn'], ['raider', 8, 1, 'Moss'], ['slinger', 0, 3, 'Pell'], ['slinger', 9, 3, 'Ivo'], ['hexer', 4, 1, 'Vessa'], ['brute', 5, 0, 'Hob'], ['acolyte', 5, 1, 'Sister Ash'], ['raider', 2, 4, 'Rook']],
  },
  {
    name: 'III. The Ashen Throne', objective: 'Defeat Vex, the Ash Warlord', par: 8,
    intro: 'Vex waits on the ash flats beneath his stolen banner.',
    grid: [
      'a..h..h..a',
      '.aa....aa.',
      '..f.FF.f..',
      '.a......a.',
      '..h.aa.h..',
      '.f..aa..f.',
      '....rr....',
      '.h..rr..h.',
    ],
    heroes: [[4, 7], [3, 6], [5, 7], [4, 6], [6, 6]],
    foes: [['warlord', 4, 1, 'Vex'], ['brute', 3, 2, 'Hob'], ['brute', 6, 2, 'Ghor'], ['hexer', 2, 1, 'Vessa'], ['slinger', 7, 1, 'Ivo'], ['acolyte', 5, 0, 'Sister Ash'], ['raider', 1, 4, 'Rook'], ['raider', 8, 4, 'Skarn']],
  },
];
const DIFFS = [
  { name: 'Story', hp: -5, atk: -3 },
  { name: 'Normal', hp: -2, atk: -1 },
  { name: 'Hard', hp: 4, atk: 2 },
];

/* ---------------- save ---------------- */
let save = { unlocked: 1, stars: [0, 0, 0], diff: 1, mute: false, levels: {} };
try { const s = JSON.parse(localStorage.getItem('cinder-banner') || 'null'); if (s) save = Object.assign(save, s); } catch (e) { /* fresh save */ }
function persist() { try { localStorage.setItem('cinder-banner', JSON.stringify(save)); } catch (e) { /* private mode */ } }

/* ---------------- game state ---------------- */
let G = null; // battle state
let screen = 'title'; // title | battle
let showHelp = false;
let particles = [], floaters = [], projectiles = [];
let buttons = []; // {x,y,w,h,label,fn,disabled,accent}
let mouse = { x: -1, y: -1 };
let cursor = { x: 1, y: 6 };
let nowMs = 0;

function makeUnit(id, name, cls, team, x, y) {
  const c = CLASSES[cls];
  const lv = team === 'hero' ? (save.levels[id] || 1) : 1;
  const d = team === 'foe' ? DIFFS[save.diff] : { hp: 0, atk: 0 };
  const maxHp = c.hp + (lv - 1) * 3 + d.hp;
  return {
    id, name, cls, team, x, y, px: x, py: y, level: lv, xp: 0,
    maxHp, hp: maxHp, atk: c.atk + (lv - 1) + d.atk, def: c.def + Math.floor((lv - 1) / 2),
    spd: c.spd, move: c.move, rmin: c.rmin, rmax: c.rmax,
    cd: 0, burn: 0, guard: 0, movedTiles: 0, alive: true, flash: 0, lunge: 0, lungeDir: [0, 0],
  };
}
function startBattle(mapIdx) {
  const m = MAPS[mapIdx];
  seed = 987654 + mapIdx * 7919;
  const units = [];
  HEROES.forEach((h, i) => units.push(makeUnit(h.id, h.name, h.cls, 'hero', m.heroes[i][0], m.heroes[i][1])));
  m.foes.forEach((f, i) => units.push(makeUnit('foe' + i, f[3], f[0], 'foe', f[1], f[2])));
  G = {
    mapIdx, map: m, units, round: 1, order: [], turnIdx: 0,
    phase: 'move', // move | action | target | special | busy | over
    moveTiles: new Map(), atkTiles: new Set(), hover: null, forecast: null,
    log: [], showRange: false, result: null, stars: 0, kills: 0, aiAt: 0, banner: '', bannerUntil: 0,
    pendingSpecial: false, startedAt: nowMs,
  };
  buildOrder();
  screen = 'battle';
  log(m.name + ' — ' + m.objective + '.');
  beginTurn();
}
function buildOrder() {
  G.order = G.units.filter(u => u.alive).sort((a, b) => (b.spd - a.spd) || (a.team === b.team ? 0 : a.team === 'hero' ? -1 : 1));
}
function active() { return G.order[G.turnIdx]; }
function unitAt(x, y) { return G.units.find(u => u.alive && u.x === x && u.y === y) || null; }
function terrainAt(x, y) { return TERRAIN[G.map.grid[y][x]]; }
function log(s) { G.log.unshift(s); if (G.log.length > 6) G.log.pop(); }
function banner(s) { G.banner = s; G.bannerUntil = nowMs + 1600; }

/* ---------------- movement & ranges ---------------- */
function reachable(u) {
  // Dijkstra over terrain costs; allies pass through, foes block.
  const best = new Map([[key(u.x, u.y), { x: u.x, y: u.y, cost: 0, path: [[u.x, u.y]] }]]);
  const frontier = [{ x: u.x, y: u.y, cost: 0, path: [[u.x, u.y]] }];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inB(nx, ny)) continue;
      const t = terrainAt(nx, ny);
      if (t.cost >= 99) continue;
      const occ = unitAt(nx, ny);
      if (occ && occ.team !== u.team) continue;
      const nc = cur.cost + t.cost;
      if (nc > u.move) continue;
      const k = key(nx, ny);
      if (!best.has(k) || nc < best.get(k).cost) {
        const node = { x: nx, y: ny, cost: nc, path: cur.path.concat([[nx, ny]]) };
        best.set(k, node); frontier.push(node);
      }
    }
  }
  // cannot stop on an occupied tile (except own)
  for (const [k, v] of [...best]) {
    const occ = unitAt(v.x, v.y);
    if (occ && occ !== u) best.delete(k);
  }
  return best;
}
function rangeTiles(x, y, rmin, rmax) {
  const out = new Set();
  for (let dy = -rmax; dy <= rmax; dy++) for (let dx = -rmax; dx <= rmax; dx++) {
    const d = Math.abs(dx) + Math.abs(dy);
    if (d >= rmin && d <= rmax && inB(x + dx, y + dy)) out.add(key(x + dx, y + dy));
  }
  return out;
}
function threatTiles(team) {
  const out = new Set();
  for (const u of G.units) {
    if (!u.alive || u.team !== team) continue;
    for (const [, v] of reachable(u)) for (const k of rangeTiles(v.x, v.y, u.rmin, u.rmax)) out.add(k);
  }
  return out;
}
function targetsFrom(u, x, y, special) {
  const rmin = special && u.cls === 'archer' ? 2 : u.rmin;
  const rmax = special && u.cls === 'archer' ? 4 : (special && (u.cls === 'mage' || u.cls === 'warlord') ? 2 : u.rmax);
  return G.units.filter(t => {
    if (!t.alive) return false;
    const d = Math.abs(t.x - x) + Math.abs(t.y - y);
    if (d < rmin || d > rmax) return false;
    if (u.cls === 'cleric' || u.cls === 'acolyte') return t.team === u.team && t.hp < t.maxHp;
    return t.team !== u.team;
  });
}

/* ---------------- combat maths ---------------- */
function forecast(att, def, opts) {
  opts = opts || {};
  const tDef = opts.pierce ? 0 : terrainAt(def.x, def.y).def;
  const hill = terrainAt(att.x, att.y).atk || 0;
  const charge = att.cls === 'cavalier' ? Math.floor(att.movedTiles / 2) : 0;
  const dmg = Math.max(1, att.atk + hill + charge - def.def - tDef - (def.guard > 0 ? 3 : 0));
  const hit = clamp(92 - terrainAt(def.x, def.y).avo - Math.max(0, def.spd - att.spd) * 2, 45, 100);
  const crit = clamp(6 + Math.max(0, att.spd - def.spd) * 2, 0, 30);
  let counter = null;
  const d = dist(att, def);
  if (!opts.noCounter && def.hp > dmg && d >= def.rmin && d <= def.rmax && def.cls !== 'cleric' && def.cls !== 'acolyte') {
    const cdmg = Math.max(1, def.atk + (terrainAt(def.x, def.y).atk || 0) - att.def - terrainAt(att.x, att.y).def - (att.guard > 0 ? 3 : 0));
    counter = { dmg: cdmg, hit: clamp(92 - terrainAt(att.x, att.y).avo, 45, 100) };
  }
  return { dmg, hit, crit, counter };
}
function floater(x, y, text, color) { floaters.push({ x, y, text, color: color || '#fff', t0: nowMs }); }
function burst(x, y, color, n) {
  for (let i = 0; i < (n || 14); i++) {
    const a = rnd() * Math.PI * 2, v = 30 + rnd() * 90;
    particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, t0: nowMs, life: 500 + rnd() * 500, color, r: 2 + rnd() * 3 });
  }
}
function tileCenter(x, y) { return [BX + x * TILE + TILE / 2, BY + y * TILE + TILE / 2]; }

function gainXp(u, n) {
  if (u.team !== 'hero' || !u.alive) return;
  u.xp += n;
  while (u.xp >= 100) {
    u.xp -= 100; u.level++; u.maxHp += 3; u.hp = Math.min(u.maxHp, u.hp + 6); u.atk += 1;
    if (u.level % 2 === 0) u.def += 1;
    const [cx, cy] = tileCenter(u.x, u.y);
    floater(cx, cy - 44, 'LEVEL ' + u.level + '!', '#ffd75e'); burst(cx, cy, '#ffd75e', 22);
    log(u.name + ' reaches level ' + u.level + '!');
    sfx('level');
  }
}
function hurt(att, def, amount, isCrit) {
  def.hp -= amount; def.flash = nowMs;
  const [cx, cy] = tileCenter(def.x, def.y);
  floater(cx, cy - 40, (isCrit ? 'CRIT ' : '') + '-' + amount, isCrit ? '#ffb03a' : '#ff7a6b');
  burst(cx, cy - 10, isCrit ? '#ffb03a' : '#d94f3d', isCrit ? 22 : 13);
  if (def.hp <= 0 && def.alive) {
    def.alive = false; def.hp = 0;
    burst(cx, cy - 10, '#e8dcc3', 30);
    log(def.name + ' falls!');
    if (def.team === 'foe') G.kills++;
    if (att) gainXp(att, def.cls === 'warlord' ? 90 : 45);
    sfx('fall');
  }
}
function strike(att, def, opts) {
  opts = opts || {};
  const f = forecast(att, def, opts);
  att.lunge = nowMs; att.lungeDir = [Math.sign(def.x - att.x), Math.sign(def.y - att.y)];
  if (dist(att, def) > 1) {
    const [ax, ay] = tileCenter(att.x, att.y), [dx, dy] = tileCenter(def.x, def.y);
    projectiles.push({ x0: ax, y0: ay - 18, x1: dx, y1: dy - 14, t0: nowMs, dur: 260, color: att.cls === 'mage' || att.cls === 'hexer' || att.cls === 'warlord' ? '#f07b3a' : '#e8dcc3' });
  }
  sfx(att.cls === 'mage' || att.cls === 'hexer' ? 'fire' : dist(att, def) > 1 ? 'shoot' : 'swing');
  if (rnd() * 100 >= f.hit) {
    const [cx, cy] = tileCenter(def.x, def.y);
    floater(cx, cy - 40, 'MISS', '#b7c4d9'); log(att.name + ' misses ' + def.name + '.');
    return false;
  }
  const crit = rnd() * 100 < f.crit;
  const dmg = crit ? Math.round(f.dmg * 1.6) : f.dmg;
  log(att.name + ' hits ' + def.name + ' for ' + dmg + (crit ? ' (critical!)' : '') + '.');
  hurt(att, def, dmg, crit);
  if ((att.cls === 'mage' || att.cls === 'hexer') && def.alive && rnd() < 0.45) {
    def.burn = 2; const [cx, cy] = tileCenter(def.x, def.y);
    floater(cx, cy - 58, 'BURNING', '#f07b3a');
  }
  gainXp(att, 18);
  return true;
}
function healUnit(healer, target, amount) {
  const real = Math.min(amount, target.maxHp - target.hp);
  target.hp += real;
  const [cx, cy] = tileCenter(target.x, target.y);
  floater(cx, cy - 40, '+' + real, '#8fe388'); burst(cx, cy - 8, '#8fe388', 14);
  log(healer.name + ' mends ' + target.name + ' for ' + real + '.');
  gainXp(healer, 22); sfx('heal');
}

/* ---------------- turn flow ---------------- */
function beginTurn() {
  if (checkEnd()) return;
  let u = active();
  let guard = 0;
  while ((!u || !u.alive) && guard++ < 40) { advance(); u = active(); if (checkEnd()) return; }
  if (!u) return;
  u.movedTiles = 0;
  if (u.cd > 0) u.cd--;
  if (u.guard > 0) u.guard--;
  const t = terrainAt(u.x, u.y);
  if (t.heal && u.hp < u.maxHp) healUnit(u, u, t.heal);
  if (u.burn > 0) {
    u.burn--; log(u.name + ' burns for 2.');
    hurt(null, u, 2, false);
    if (!u.alive) { setTimeoutSafe(endTurn, 650); G.phase = 'busy'; return; }
  }
  cursor = { x: u.x, y: u.y };
  G.forecast = null; G.pendingSpecial = false;
  if (u.team === 'hero') {
    G.phase = 'move';
    G.moveTiles = reachable(u);
    G.atkTiles = rangeTiles(u.x, u.y, u.rmin, u.rmax);
    banner(u.name + ' — your move');
  } else {
    G.phase = 'busy';
    G.aiAt = nowMs + 750;
    banner(u.name + ' acts…');
  }
}
function advance() {
  G.turnIdx++;
  if (G.turnIdx >= G.order.length) {
    G.round++; buildOrder(); G.turnIdx = 0;
    log('— Round ' + G.round + ' —');
    banner('Round ' + G.round);
  }
}
function endTurn() {
  if (!G || G.phase === 'over') return;
  advance(); beginTurn();
}
let timers = [];
function setTimeoutSafe(fn, ms) { timers.push({ at: nowMs + ms, fn }); }
function checkEnd() {
  if (!G || G.phase === 'over') return true;
  const heroes = G.units.filter(u => u.alive && u.team === 'hero');
  const foes = G.units.filter(u => u.alive && u.team === 'foe');
  const bossDown = G.mapIdx === 2 && !G.units.some(u => u.cls === 'warlord' && u.alive);
  if (heroes.length === 0) { finish(false); return true; }
  if (foes.length === 0 || bossDown) { finish(true); return true; }
  return false;
}
function finish(won) {
  G.phase = 'over'; G.result = won ? 'victory' : 'defeat';
  const heroesAlive = G.units.filter(u => u.alive && u.team === 'hero').length;
  G.stars = won ? 1 + (heroesAlive >= 4 ? 1 : 0) + (G.round <= G.map.par ? 1 : 0) : 0;
  if (won) {
    save.unlocked = Math.max(save.unlocked, Math.min(3, G.mapIdx + 2));
    save.stars[G.mapIdx] = Math.max(save.stars[G.mapIdx], G.stars);
    for (const u of G.units) if (u.team === 'hero') save.levels[u.id] = Math.max(save.levels[u.id] || 1, u.level);
    persist(); sfx('victory');
  } else sfx('defeat');
  banner(won ? 'VICTORY' : 'DEFEAT');
}

/* ---------------- player actions ---------------- */
function doMove(u, node, then) {
  const path = node.path;
  u.movedTiles = path.length - 1;
  G.phase = 'busy';
  let i = 0;
  const step = () => {
    if (i >= path.length - 1) { u.x = node.x; u.y = node.y; u.px = u.x; u.py = u.y; then && then(); return; }
    i++;
    const [tx, ty] = path[i];
    const sx = u.px, sy = u.py, t0 = nowMs;
    const anim = () => {
      const k = clamp((nowMs - t0) / 130, 0, 1);
      u.px = sx + (tx - sx) * k; u.py = sy + (ty - sy) * k;
      if (k < 1) setTimeoutSafe(anim, 16); else { u.x = tx; u.y = ty; sfx('step'); step(); }
    };
    anim();
  };
  step();
}
function afterMove() {
  const u = active();
  G.phase = 'action';
  G.atkTiles = rangeTiles(u.x, u.y, u.rmin, u.rmax);
  cursor = { x: u.x, y: u.y };
}
function playerAttack(target, special) {
  const u = active();
  G.phase = 'busy'; G.forecast = null;
  if (special) u.cd = CLASSES[u.cls].spCd;
  if (u.cls === 'cleric') { healUnit(u, target, 10 + u.level * 2); setTimeoutSafe(endTurn, 700); return; }
  const hit = strike(u, target, { pierce: special && u.cls === 'archer' });
  setTimeoutSafe(() => {
    if (checkEnd()) return;
    if (target.alive && dist(u, target) >= target.rmin && dist(u, target) <= target.rmax && target.cls !== 'cleric' && target.cls !== 'acolyte') {
      strike(target, u, { noCounter: true });
      setTimeoutSafe(() => { if (!checkEnd()) endTurn(); }, 650);
    } else endTurn();
  }, 620);
  return hit;
}
function playerSpecial() {
  const u = active();
  if (u.cd > 0) return;
  if (u.cls === 'knight') {
    u.cd = CLASSES.knight.spCd; u.guard = 2;
    for (const a of G.units) if (a.alive && a.team === 'hero' && dist(u, a) <= 1) a.guard = 2;
    const [cx, cy] = tileCenter(u.x, u.y);
    floater(cx, cy - 46, 'SHIELD WALL', '#9fc3e8'); burst(cx, cy - 10, '#9fc3e8', 18);
    log('Bram raises the Shield Wall.'); sfx('guard');
    G.phase = 'busy'; setTimeoutSafe(endTurn, 750);
  } else if (u.cls === 'cleric') {
    u.cd = CLASSES.cleric.spCd;
    for (const a of G.units) if (a.alive && a.team === 'hero' && a.hp < a.maxHp) healUnit(u, a, 6);
    log('Tomas calls down Radiance.'); G.phase = 'busy'; setTimeoutSafe(endTurn, 800);
  } else if (u.cls === 'cavalier') {
    u.cd = CLASSES.cavalier.spCd;
    log('Sable gallops on!');
    G.moveTiles = reachable(Object.assign({}, u, { move: 4 }));
    G.phase = 'move'; G.gallop = true;
  } else {
    // archer piercing / mage nova: pick a target tile
    G.pendingSpecial = true; G.phase = 'target';
    const rmax = u.cls === 'archer' ? 4 : 2;
    G.atkTiles = rangeTiles(u.x, u.y, u.rmin, rmax);
    log('Choose a target for ' + CLASSES[u.cls].special + '.');
  }
}
function novaAt(u, tx, ty) {
  u.cd = CLASSES[u.cls].spCd; G.phase = 'busy';
  const [cx, cy] = tileCenter(tx, ty);
  burst(cx, cy, '#f07b3a', 42); burst(cx, cy, '#ffd75e', 24); sfx('nova');
  log(u.name + ' unleashes Ember Nova!');
  for (const t of G.units.filter(t => t.alive && t.team !== u.team && Math.abs(t.x - tx) + Math.abs(t.y - ty) <= 1)) {
    hurt(u, t, Math.max(2, u.atk - 3 - t.def), false);
    if (t.alive) t.burn = 2;
  }
  gainXp(u, 25);
  setTimeoutSafe(() => { if (!checkEnd()) endTurn(); }, 850);
}

/* ---------------- enemy AI ---------------- */
function aiTurn() {
  const u = active();
  if (!u || !u.alive || G.phase === 'over') return;
  const moves = [...reachable(u).values()];
  let best = null;
  const isHealer = u.cls === 'acolyte';
  for (const mv of moves) {
    const probe = Object.assign({}, u, { x: mv.x, y: mv.y, movedTiles: mv.path.length - 1 });
    const tgts = targetsFrom(probe, mv.x, mv.y, false);
    const terrainBonus = terrainAt(mv.x, mv.y).def * 2 + terrainAt(mv.x, mv.y).avo / 8;
    if (tgts.length === 0) {
      // drift toward nearest hero, prefer cover
      const heroes = G.units.filter(t => t.alive && t.team === 'hero');
      const near = Math.min(...heroes.map(h => Math.abs(h.x - mv.x) + Math.abs(h.y - mv.y)));
      const score = -near * 3 + terrainBonus - mv.cost * 0.2;
      if (!best || score > best.score) best = { mv, target: null, score };
      continue;
    }
    for (const t of tgts) {
      let score;
      if (isHealer) score = (t.maxHp - t.hp) * 2.2 + terrainBonus;
      else {
        const f = forecast(probe, t, {});
        score = f.dmg * (f.hit / 100) * 2 + terrainBonus;
        if (f.dmg >= t.hp) score += 60;                    // secure the kill
        if (t.cls === 'cleric' || t.cls === 'mage') score += 7; // hunt the soft targets
        if (f.counter) score -= f.counter.dmg * 0.9;        // respect counterattacks
        score += (1 - t.hp / t.maxHp) * 6;                  // focus the wounded
      }
      if (!best || score > best.score) best = { mv, target: t, score };
    }
  }
  if (!best) { endTurn(); return; }
  const node = best.mv, target = best.target;
  doMove(u, node, () => {
    if (checkEnd()) return;
    // boss nova when hurt and heroes cluster
    if (u.cls === 'warlord' && u.cd === 0 && u.hp < u.maxHp * 0.6) {
      const cluster = G.units.filter(t => t.alive && t.team === 'hero' && dist(u, t) <= 2);
      if (cluster.length >= 2) { novaAt(u, cluster[0].x, cluster[0].y); return; }
    }
    if (!target || !target.alive) { log(u.name + ' advances.'); setTimeoutSafe(endTurn, 420); return; }
    if (isHealer) { healUnit(u, target, 9); setTimeoutSafe(endTurn, 700); return; }
    strike(u, target, {});
    setTimeoutSafe(() => {
      if (checkEnd()) return;
      if (target.alive && dist(u, target) >= target.rmin && dist(u, target) <= target.rmax && target.cls !== 'cleric') {
        strike(target, u, { noCounter: true });
        setTimeoutSafe(() => { if (!checkEnd()) endTurn(); }, 650);
      } else endTurn();
    }, 620);
  });
}

/* ---------------- synthesised audio ---------------- */
let AC = null;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } }
  if (AC && AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(freq, dur, type, vol, slideTo, delay) {
  if (save.mute) return;
  const ac = audio(); if (!ac) return;
  const t0 = ac.currentTime + (delay || 0);
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  g.gain.setValueAtTime(vol || 0.12, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ac.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
function noiseHit(dur, vol, freq) {
  if (save.mute) return;
  const ac = audio(); if (!ac) return;
  const n = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, n, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = ac.createBufferSource(); src.buffer = buf;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 900;
  const g = ac.createGain(); g.gain.value = vol || 0.15;
  src.connect(f).connect(g).connect(ac.destination); src.start();
}
function sfx(name) {
  if (save.mute || !AC) return; // only after first user gesture created AC
  switch (name) {
    case 'select': tone(660, 0.07, 'triangle', 0.07); break;
    case 'step': noiseHit(0.05, 0.03, 500); break;
    case 'swing': noiseHit(0.14, 0.12, 1600); tone(220, 0.12, 'sawtooth', 0.04, 90); break;
    case 'shoot': tone(900, 0.16, 'triangle', 0.07, 300); break;
    case 'fire': noiseHit(0.3, 0.14, 700); tone(180, 0.3, 'sawtooth', 0.05, 60); break;
    case 'nova': noiseHit(0.55, 0.22, 420); tone(90, 0.55, 'sine', 0.2, 40); break;
    case 'heal': tone(523, 0.22, 'sine', 0.09); tone(784, 0.3, 'sine', 0.09, null, 0.12); break;
    case 'guard': tone(330, 0.18, 'square', 0.05); tone(440, 0.22, 'square', 0.05, null, 0.1); break;
    case 'fall': tone(300, 0.45, 'triangle', 0.12, 70); break;
    case 'level': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, null, i * 0.11)); break;
    case 'victory': [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.4, 'triangle', 0.12, null, i * 0.16)); break;
    case 'defeat': [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, 'triangle', 0.11, null, i * 0.2)); break;
  }
}

/* ---------------- drawing helpers ---------------- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(s, x, y, size, color, align, bold) {
  ctx.font = (bold ? 'bold ' : '') + size + 'px Georgia, serif';
  ctx.fillStyle = color || '#e8dcc3'; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
function wrap(s, x, y, maxW, size, color, lh) {
  ctx.font = size + 'px Georgia, serif';
  const words = s.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW && line) { text(line, x, yy, size, color); line = ''; yy += lh || size + 5; }
    line += w + ' ';
  }
  if (line) text(line.trim(), x, yy, size, color);
  return yy;
}
function button(x, y, w, h, label, fn, opts) {
  opts = opts || {};
  const hover = mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
  ctx.fillStyle = opts.disabled ? '#3a332a' : hover ? '#6b5322' : (opts.accent ? '#7a4a1f' : '#4a3b26');
  rr(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = opts.disabled ? '#554a3a' : '#c9a45c'; ctx.lineWidth = 1.5; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, opts.size || 17, opts.disabled ? '#8a7d63' : '#f2e4c0', 'center', true);
  if (!opts.disabled) buttons.push({ x, y, w, h, fn });
}

function drawTerrain(x, y) {
  const ch = G.map.grid[y][x];
  const px = BX + x * TILE, py = BY + y * TILE;
  const v = hash(x, y, G.mapIdx);
  const base = { '.': ['#5d7a3d', '#557238'], 'r': ['#9a8258', '#8f774e'], 'f': ['#47663a', '#406033'], 'h': ['#8a6f4d', '#7d6545'], 'F': ['#7d7466', '#726a5c'], 'w': ['#2e5f7a', '#2a5872'], 'b': ['#8d7c5e', '#827254'], 'a': ['#6e625a', '#655a52'] }[ch];
  ctx.fillStyle = base[v > 0.5 ? 0 : 1]; ctx.fillRect(px, py, TILE, TILE);
  // speckle
  ctx.fillStyle = 'rgba(0,0,0,0.10)';
  for (let i = 0; i < 5; i++) ctx.fillRect(px + hash(x, y, i + 3) * 64 + 3, py + hash(y, x, i + 9) * 64 + 3, 3, 2);
  if (ch === '.' && v > 0.72) { // wildflowers
    ctx.fillStyle = v > 0.88 ? '#e8b4c8' : '#f2d98a';
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(px + 12 + hash(x, i, y) * 48, py + 12 + hash(y, i, x) * 48, 2.4, 0, 7); ctx.fill(); }
  }
  if (ch === 'r' || ch === 'b') {
    ctx.strokeStyle = 'rgba(60,45,25,0.35)'; ctx.lineWidth = 2;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(px + 6, py + i * 18); ctx.lineTo(px + TILE - 6, py + i * 18 + (v - 0.5) * 6); ctx.stroke(); }
  }
  if (ch === 'w') {
    ctx.strokeStyle = 'rgba(190,225,245,0.55)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 16 + i * 20 + Math.sin(nowMs / 600 + x + i) * 2;
      ctx.beginPath(); ctx.moveTo(px + 8, wy);
      ctx.quadraticCurveTo(px + 24, wy - 5, px + 38, wy); ctx.quadraticCurveTo(px + 52, wy + 5, px + 64, wy); ctx.stroke();
    }
  }
  if (ch === 'f') {
    for (const [ox, oy, s] of [[22, 40, 1], [48, 34, 0.8], [36, 54, 0.65]]) {
      ctx.fillStyle = '#4a3520'; ctx.fillRect(px + ox - 2.5 * s, py + oy, 5 * s, 10 * s);
      ctx.fillStyle = '#2e5230';
      for (let i = 0; i < 3; i++) {
        const wdt = (26 - i * 6) * s, ty = py + oy - 6 - i * 13 * s;
        ctx.beginPath(); ctx.moveTo(px + ox - wdt / 2, ty); ctx.lineTo(px + ox + wdt / 2, ty); ctx.lineTo(px + ox, ty - 16 * s); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,220,150,0.20)';
      ctx.beginPath(); ctx.moveTo(px + ox, py + oy - 44 * s); ctx.lineTo(px + ox + 8 * s, py + oy - 18 * s); ctx.lineTo(px + ox, py + oy - 18 * s); ctx.closePath(); ctx.fill();
    }
  }
  if (ch === 'h') {
    ctx.fillStyle = '#6e5638';
    ctx.beginPath(); ctx.moveTo(px + 8, py + 58); ctx.lineTo(px + 36, py + 16); ctx.lineTo(px + 64, py + 58); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#9a7c52';
    ctx.beginPath(); ctx.moveTo(px + 36, py + 16); ctx.lineTo(px + 64, py + 58); ctx.lineTo(px + 36, py + 58); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8dcc3';
    ctx.beginPath(); ctx.moveTo(px + 28, py + 28); ctx.lineTo(px + 36, py + 16); ctx.lineTo(px + 44, py + 28); ctx.lineTo(px + 38, py + 24); ctx.lineTo(px + 33, py + 27); ctx.closePath(); ctx.fill();
  }
  if (ch === 'F') {
    ctx.fillStyle = '#5d564b'; ctx.fillRect(px + 8, py + 22, TILE - 16, 38);
    ctx.fillStyle = '#6e6659';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 8 + i * 15, py + 12, 9, 14);
    ctx.fillStyle = '#3a332a'; rr(px + 29, py + 38, 14, 22, 6); ctx.fill();
    ctx.strokeStyle = '#2e2a24'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px + 36, py + 12); ctx.lineTo(px + 36, py - 2); ctx.stroke();
    ctx.fillStyle = '#b03a2e';
    ctx.beginPath(); ctx.moveTo(px + 36, py - 2); ctx.lineTo(px + 52, py + 3); ctx.lineTo(px + 36, py + 8); ctx.closePath(); ctx.fill();
  }
  if (ch === 'a' && v > 0.6) { // drifting ash motes / dead shrub
    ctx.strokeStyle = '#3f3833'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px + 36, py + 56); ctx.lineTo(px + 30, py + 38); ctx.moveTo(px + 36, py + 56); ctx.lineTo(px + 44, py + 40); ctx.moveTo(px + 36, py + 56); ctx.lineTo(px + 36, py + 34); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(20,14,8,0.35)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawUnit(u) {
  const c = CLASSES[u.cls];
  const isActive = G && active() === u && G.phase !== 'over';
  let cx = BX + u.px * TILE + TILE / 2, cy = BY + u.py * TILE + TILE / 2 + 3;
  if (nowMs - u.lunge < 240) {
    const k = Math.sin((nowMs - u.lunge) / 240 * Math.PI) * 14;
    cx += u.lungeDir[0] * k; cy += u.lungeDir[1] * k;
  }
  const bob = isActive ? Math.sin(nowMs / 260) * 2 : 0;
  cy += bob;
  const s = u.cls === 'warlord' || u.cls === 'brute' ? 1.18 : 1;
  // shadow + team ring
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 22 * s, 20 * s, 7 * s, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = u.team === 'hero' ? '#6db3f2' : '#f2786b'; ctx.lineWidth = isActive ? 3.5 : 2;
  ctx.beginPath(); ctx.ellipse(cx, cy + 22 * s, 21 * s, 8 * s, 0, 0, 7); ctx.stroke();
  if (isActive) {
    ctx.strokeStyle = 'rgba(255,215,94,' + (0.55 + 0.4 * Math.sin(nowMs / 200)) + ')'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(cx, cy + 22 * s, 26 * s, 10 * s, 0, 0, 7); ctx.stroke();
  }
  const flash = nowMs - u.flash < 160;
  const body = flash ? '#ffffff' : c.color;
  // horse for cavalier
  if (u.cls === 'cavalier') {
    ctx.fillStyle = flash ? '#fff' : '#5d4630';
    rr(cx - 24, cy + 2, 44, 17, 8); ctx.fill();
    ctx.beginPath(); ctx.moveTo(cx + 14, cy + 6); ctx.lineTo(cx + 28, cy - 12); ctx.lineTo(cx + 34, cy - 6); ctx.lineTo(cx + 24, cy + 10); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3a2c1e';
    for (const lx of [-18, -6, 8, 16]) ctx.fillRect(cx + lx, cy + 16, 5, 13);
    ctx.strokeStyle = '#3a2c1e'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx - 24, cy + 4); ctx.quadraticCurveTo(cx - 34, cy + 14, cx - 30, cy + 26); ctx.stroke();
  }
  // cloak / torso
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(cx - 15 * s, cy + 22 * s); ctx.quadraticCurveTo(cx - 16 * s, cy - 6 * s, cx - 8 * s, cy - 14 * s);
  ctx.lineTo(cx + 8 * s, cy - 14 * s); ctx.quadraticCurveTo(cx + 16 * s, cy - 6 * s, cx + 15 * s, cy + 22 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = c.trim; ctx.fillRect(cx - 9 * s, cy - 2 * s, 18 * s, 4 * s); // belt / sash
  // head
  ctx.fillStyle = flash ? '#fff' : '#e8c39a';
  ctx.beginPath(); ctx.arc(cx, cy - 22 * s, 9.5 * s, 0, 7); ctx.fill();
  // headgear per class
  ctx.fillStyle = body;
  if (u.cls === 'knight' || u.cls === 'brute' || u.cls === 'warlord') {
    ctx.beginPath(); ctx.arc(cx, cy - 24 * s, 10.5 * s, Math.PI, 0); ctx.fill();
    ctx.fillRect(cx - 10.5 * s, cy - 25 * s, 21 * s, 4 * s);
    ctx.fillStyle = c.trim; ctx.fillRect(cx - 1.5 * s, cy - 38 * s, 3 * s, 8 * s); // plume spike
    if (u.cls === 'warlord') { // horns
      ctx.strokeStyle = '#e8dcc3'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(cx - 9, cy - 30); ctx.quadraticCurveTo(cx - 20, cy - 36, cx - 18, cy - 46); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 9, cy - 30); ctx.quadraticCurveTo(cx + 20, cy - 36, cx + 18, cy - 46); ctx.stroke();
    }
  } else if (u.cls === 'mage' || u.cls === 'hexer' || u.cls === 'acolyte') {
    ctx.beginPath(); ctx.moveTo(cx - 13 * s, cy - 24 * s); ctx.lineTo(cx + 13 * s, cy - 24 * s); ctx.lineTo(cx + 3 * s, cy - 46 * s); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.trim; ctx.beginPath(); ctx.arc(cx + 3 * s, cy - 46 * s, 3 * s, 0, 7); ctx.fill();
  } else if (u.cls === 'cleric') {
    ctx.strokeStyle = c.trim; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(cx, cy - 36 * s, 9 * s, 3.5 * s, 0, 0, 7); ctx.stroke();
  } else { // hood / cap
    ctx.beginPath(); ctx.arc(cx, cy - 23 * s, 10.5 * s, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  }
  // weapon
  ctx.strokeStyle = '#d9d9d9'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  const wx = cx + 15 * s, wy = cy - 4 * s;
  if (u.cls === 'archer' || u.cls === 'slinger') {
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(wx, wy - 6, 15, -1.2, 1.2); ctx.stroke();
    ctx.strokeStyle = '#e8dcc3'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(wx + 15 * Math.cos(-1.2), wy - 6 + 15 * Math.sin(-1.2)); ctx.lineTo(wx + 15 * Math.cos(1.2), wy - 6 + 15 * Math.sin(1.2)); ctx.stroke();
  } else if (u.cls === 'mage' || u.cls === 'cleric' || u.cls === 'hexer' || u.cls === 'acolyte') {
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(wx, wy + 16); ctx.lineTo(wx + 3, wy - 26); ctx.stroke();
    ctx.fillStyle = u.cls === 'cleric' ? '#ffe98a' : '#f07b3a';
    ctx.beginPath(); ctx.arc(wx + 3, wy - 30, 5.5, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,200,90,0.35)';
    ctx.beginPath(); ctx.arc(wx + 3, wy - 30, 10 + Math.sin(nowMs / 300) * 2, 0, 7); ctx.fill();
  } else if (u.cls === 'cavalier' || u.cls === 'warlord') {
    ctx.beginPath(); ctx.moveTo(wx - 6, wy + 12); ctx.lineTo(wx + 14, wy - 30); ctx.stroke();
    ctx.fillStyle = c.trim;
    ctx.beginPath(); ctx.moveTo(wx + 14, wy - 30); ctx.lineTo(wx + 4, wy - 16); ctx.lineTo(wx + 16, wy - 14); ctx.closePath(); ctx.fill();
  } else if (u.cls === 'brute' || u.cls === 'raider') {
    ctx.strokeStyle = '#7a5a34'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(wx, wy + 14); ctx.lineTo(wx + 6, wy - 20); ctx.stroke();
    ctx.fillStyle = '#9a9a9a'; rr(wx - 2, wy - 30, 17, 13, 3); ctx.fill();
  } else { // knight sword + shield
    ctx.beginPath(); ctx.moveTo(wx, wy + 6); ctx.lineTo(wx + 8, wy - 24); ctx.stroke();
    ctx.fillStyle = '#8a97a8';
    ctx.beginPath(); ctx.moveTo(cx - 22, cy - 12); ctx.lineTo(cx - 8, cy - 12); ctx.lineTo(cx - 8, cy + 6); ctx.quadraticCurveTo(cx - 15, cy + 14, cx - 22, cy + 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c.trim; ctx.beginPath(); ctx.arc(cx - 15, cy - 3, 3.4, 0, 7); ctx.fill();
  }
  // status icons
  let ix = cx - 18;
  if (u.burn > 0) { text('♨', ix, cy - 40 * s, 15, '#f07b3a', 'center', true); ix += 15; }
  if (u.guard > 0) { text('⛨', ix, cy - 40 * s, 14, '#9fc3e8', 'center', true); }
  // hp bar
  const bw = 46, bx = cx - bw / 2, by = cy + 30 * s;
  ctx.fillStyle = 'rgba(10,8,6,0.75)'; rr(bx - 1, by - 1, bw + 2, 9, 3); ctx.fill();
  const frac = clamp(u.hp / u.maxHp, 0, 1);
  ctx.fillStyle = frac > 0.5 ? '#7ec850' : frac > 0.25 ? '#e8b93a' : '#e04a3a';
  if (frac > 0) { rr(bx, by, bw * frac, 7, 3); ctx.fill(); }
  text(u.hp + '', cx, by + 3.5, 10, '#fff', 'center', true);
}

/* ---------------- battle screen ---------------- */
function drawBattle() {
  // backdrop
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#241a12'); grad.addColorStop(1, '#171009');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  // header
  ctx.fillStyle = '#2e2114'; ctx.fillRect(0, 0, W, 62);
  ctx.fillStyle = '#c9a45c'; ctx.fillRect(0, 62, W, 2);
  text('⚑ CINDER BANNER', 30, 32, 26, '#f2d98a', 'left', true);
  text(G.map.name, 330, 24, 19, '#e8dcc3', 'left', true);
  text(G.map.objective + '   ·   Round ' + G.round + '   ·   ' + DIFFS[save.diff].name, 330, 47, 15, '#b7a37e');
  const heroes = G.units.filter(u => u.alive && u.team === 'hero').length;
  const foes = G.units.filter(u => u.alive && u.team === 'foe').length;
  text('Heroes ' + heroes + '  vs  Foes ' + foes, 1010, 32, 18, '#e8dcc3', 'center', true);
  button(1136, 13, 52, 36, save.mute ? '🔇' : '🔊', () => { save.mute = !save.mute; persist(); }, { size: 17 });
  button(1196, 13, 56, 36, 'Help', () => { showHelp = !showHelp; }, { size: 15 });

  // board frame
  ctx.fillStyle = '#120d08'; rr(BX - 8, BY - 8, COLS * TILE + 16, ROWS * TILE + 16, 10); ctx.fill();
  ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 2; ctx.stroke();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrain(x, y);

  const u = active();
  // enemy threat overlay
  if (G.showRange) {
    ctx.fillStyle = 'rgba(224,74,58,0.13)';
    for (const k of threatTiles('foe')) { const [x, y] = k.split(',').map(Number); ctx.fillRect(BX + x * TILE + 2, BY + y * TILE + 2, TILE - 4, TILE - 4); }
  }
  // move range
  if (G.phase === 'move' && u && u.team === 'hero') {
    for (const [, v] of G.moveTiles) {
      ctx.fillStyle = 'rgba(80,150,240,0.30)';
      ctx.fillRect(BX + v.x * TILE + 2, BY + v.y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(160,205,255,0.7)'; ctx.lineWidth = 1.5;
      ctx.strokeRect(BX + v.x * TILE + 2.5, BY + v.y * TILE + 2.5, TILE - 5, TILE - 5);
    }
    // attack reach from all move tiles (faint red fringe)
    ctx.fillStyle = 'rgba(224,74,58,0.19)';
    const reach = new Set();
    for (const [, v] of G.moveTiles) for (const k of rangeTiles(v.x, v.y, u.rmin, u.rmax)) if (!G.moveTiles.has(k)) reach.add(k);
    for (const k of reach) { const [x, y] = k.split(',').map(Number); ctx.fillRect(BX + x * TILE + 5, BY + y * TILE + 5, TILE - 10, TILE - 10); }
    // path preview to cursor
    const node = G.moveTiles.get(key(cursor.x, cursor.y));
    if (node && node.path.length > 1) {
      ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 4; ctx.setLineDash([8, 6]); ctx.lineCap = 'round';
      ctx.beginPath();
      node.path.forEach(([x, y], i) => { const [cx, cy] = tileCenter(x, y); i ? ctx.lineTo(cx, cy) : ctx.moveTo(cx, cy); });
      ctx.stroke(); ctx.setLineDash([]);
    }
  }
  // attack / target range
  if ((G.phase === 'action' || G.phase === 'target') && u) {
    for (const k of G.atkTiles) {
      const [x, y] = k.split(',').map(Number);
      const t = unitAt(x, y);
      const valid = t && targetsFrom(u, u.x, u.y, G.pendingSpecial).includes(t);
      ctx.fillStyle = valid ? 'rgba(255,90,60,0.45)' : 'rgba(224,74,58,0.20)';
      ctx.fillRect(BX + x * TILE + 2, BY + y * TILE + 2, TILE - 4, TILE - 4);
      if (valid) { ctx.strokeStyle = '#ffb03a'; ctx.lineWidth = 2.5; ctx.strokeRect(BX + x * TILE + 3, BY + y * TILE + 3, TILE - 6, TILE - 6); }
    }
  }
  // cursor
  ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 3;
  const cp = 3 + Math.sin(nowMs / 220) * 1.5;
  ctx.strokeRect(BX + cursor.x * TILE + cp, BY + cursor.y * TILE + cp, TILE - cp * 2, TILE - cp * 2);

  // units sorted by row
  for (const un of G.units.filter(un => un.alive).sort((a, b) => a.py - b.py)) drawUnit(un);

  // projectiles / particles / floaters
  for (const p of projectiles) {
    const k = clamp((nowMs - p.t0) / p.dur, 0, 1);
    const x = p.x0 + (p.x1 - p.x0) * k, y = p.y0 + (p.y1 - p.y0) * k - Math.sin(k * Math.PI) * 34;
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,160,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - (p.x1 - p.x0) * 0.06, y - (p.y1 - p.y0) * 0.06 + 4); ctx.stroke();
  }
  for (const p of particles) {
    const age = (nowMs - p.t0) / 1000;
    ctx.globalAlpha = clamp(1 - (nowMs - p.t0) / p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x + p.vx * age, p.y + p.vy * age + 130 * age * age, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of floaters) {
    const age = nowMs - f.t0;
    ctx.globalAlpha = clamp(1 - age / 1300, 0, 1);
    ctx.font = 'bold 21px Georgia, serif'; ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.strokeText(f.text, f.x, f.y - age * 0.045);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y - age * 0.045);
  }
  ctx.globalAlpha = 1;

  // banner toast
  if (G.banner && nowMs < G.bannerUntil) {
    ctx.globalAlpha = clamp((G.bannerUntil - nowMs) / 400, 0, 1);
    ctx.fillStyle = 'rgba(20,13,7,0.85)'; rr(200, 74, 380, 40, 9); ctx.fill();
    ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 1.5; ctx.stroke();
    text(G.banner, 390, 95, 20, '#f2d98a', 'center', true);
    ctx.globalAlpha = 1;
  }

  drawPanel(u);
  if (G.phase === 'over') drawResult();
  if (showHelp) drawHelp();
}

function drawPanel(u) {
  ctx.fillStyle = '#211812'; rr(PX, BY - 8, PW, ROWS * TILE + 16, 10); ctx.fill();
  ctx.strokeStyle = '#8a6d3b'; ctx.lineWidth = 2; ctx.stroke();
  let y = BY + 14;
  // initiative / turn order
  text('TURN ORDER', PX + 18, y, 15, '#c9a45c', 'left', true);
  text('by speed', PX + PW - 18, y, 13, '#8a7d63', 'right');
  y += 22;
  const order = G.order.filter(un => un.alive);
  const startI = Math.max(0, order.indexOf(u));
  const shown = order.slice(startI).concat(order.slice(0, startI)).slice(0, 9);
  shown.forEach((un, i) => {
    const cx = PX + 34 + i * 49;
    const isNow = un === u;
    ctx.fillStyle = isNow ? '#6b5322' : '#2e2418';
    rr(cx - 22, y - 6, 44, 52, 8); ctx.fill();
    ctx.strokeStyle = isNow ? '#ffd75e' : un.team === 'hero' ? '#3e6fb0' : '#a03a2e';
    ctx.lineWidth = isNow ? 2.5 : 1.5; ctx.stroke();
    ctx.fillStyle = CLASSES[un.cls].color;
    ctx.beginPath(); ctx.arc(cx, y + 12, 11, 0, 7); ctx.fill();
    ctx.fillStyle = '#e8c39a'; ctx.beginPath(); ctx.arc(cx, y + 8, 6.5, 0, 7); ctx.fill();
    text(un.name.slice(0, 5), cx, y + 32, 11, isNow ? '#ffd75e' : '#cbbd9c', 'center', isNow);
    if (i === 0) text('▼', cx, y - 14, 12, '#ffd75e', 'center', true);
  });
  y += 62;
  ctx.fillStyle = '#4a3b26'; ctx.fillRect(PX + 16, y, PW - 32, 1.5); y += 16;

  // inspected unit: hover/cursor unit, else active
  const insp = unitAt(cursor.x, cursor.y) || u;
  if (insp) {
    const c = CLASSES[insp.cls];
    ctx.fillStyle = c.color; rr(PX + 18, y - 4, 54, 54, 9); ctx.fill();
    ctx.fillStyle = '#e8c39a'; ctx.beginPath(); ctx.arc(PX + 45, y + 18, 13, 0, 7); ctx.fill();
    ctx.fillStyle = c.color; ctx.beginPath(); ctx.arc(PX + 45, y + 14, 14, Math.PI, 0); ctx.fill();
    text(insp.name, PX + 86, y + 8, 24, insp.team === 'hero' ? '#a8d0f5' : '#f5a89a', 'left', true);
    text(c.label + '  ·  Lv ' + insp.level + (insp.team === 'hero' ? '  ·  XP ' + insp.xp + '/100' : ''), PX + 86, y + 32, 15, '#cbbd9c');
    text(c.weapon, PX + PW - 18, y + 8, 15, '#f2d98a', 'right', true);
    const terr = terrainAt(insp.x, insp.y);
    text('on ' + terr.name + (terr.def ? ' (+' + terr.def + ' def)' : ''), PX + PW - 18, y + 32, 13, '#8a7d63', 'right');
    y += 62;
    // hp bar
    ctx.fillStyle = '#120d08'; rr(PX + 18, y, PW - 36, 16, 5); ctx.fill();
    const frac = clamp(insp.hp / insp.maxHp, 0, 1);
    ctx.fillStyle = frac > 0.5 ? '#7ec850' : frac > 0.25 ? '#e8b93a' : '#e04a3a';
    if (frac > 0) { rr(PX + 19, y + 1, (PW - 38) * frac, 14, 5); ctx.fill(); }
    text('HP ' + insp.hp + ' / ' + insp.maxHp, PX + PW / 2, y + 8, 13, '#fff', 'center', true);
    y += 30;
    const stats = [['ATK', insp.atk], ['DEF', insp.def], ['SPD', insp.spd], ['MOVE', insp.move], ['RANGE', insp.rmin + '-' + insp.rmax]];
    stats.forEach(([k2, v], i) => {
      const sx = PX + 18 + i * 90;
      ctx.fillStyle = '#2e2418'; rr(sx, y - 6, 82, 42, 7); ctx.fill();
      text(k2, sx + 41, y + 4, 11, '#8a7d63', 'center', true);
      text(v + '', sx + 41, y + 23, 19, '#f2e4c0', 'center', true);
    });
    y += 50;
    if (c.special) text('★ ' + c.special + (insp.cd > 0 ? '  (ready in ' + insp.cd + ')' : '  (ready)'), PX + 18, y, 15, insp.cd > 0 ? '#8a7d63' : '#ffd75e');
    else text(c.blurb, PX + 18, y, 14, '#b7a37e');
    y += 24;
  }

  // forecast / prompt
  ctx.fillStyle = '#4a3b26'; ctx.fillRect(PX + 16, y, PW - 32, 1.5); y += 18;
  if (G.forecast && u) {
    const f = G.forecast, t = f.target;
    ctx.fillStyle = '#33241a'; rr(PX + 16, y - 8, PW - 32, 86, 9); ctx.fill();
    ctx.strokeStyle = '#c96a3a'; ctx.lineWidth = 1.5; ctx.stroke();
    text((f.heal ? 'Mend ' : 'Attack ') + t.name, PX + 30, y + 8, 18, '#ffb03a', 'left', true);
    if (f.heal) {
      text('Restores ' + Math.min(10 + u.level * 2, t.maxHp - t.hp) + ' HP', PX + 30, y + 36, 16, '#8fe388');
      text('Click to confirm · Esc to cancel', PX + 30, y + 60, 13, '#b7a37e');
    } else {
      text('Damage ' + f.dmg + '   Hit ' + f.hit + '%   Crit ' + f.crit + '%', PX + 30, y + 36, 17, '#f2e4c0', 'left', true);
      text(f.dmg >= t.hp ? '☠ This blow would fell ' + t.name + ' — no counter.' :
        f.counter ? 'Counter: ' + f.counter.dmg + ' dmg at ' + f.counter.hit + '% hit.' : 'No counterattack possible.',
        PX + 30, y + 60, 14, f.dmg >= t.hp ? '#8fe388' : '#e8a89a');
    }
    y += 96;
  } else if (G.phase === 'move' && u && u.team === 'hero') {
    text(u.name + ' to move — blue tiles, red fringe is weapon reach.', PX + 18, y + 4, 15, '#a8d0f5');
    text('Click a blue tile (or arrows + Enter).', PX + 18, y + 27, 14, '#b7a37e');
    y += 52;
  } else if (G.phase === 'action' && u) {
    const tgts = targetsFrom(u, u.x, u.y, false);
    text(tgts.length ? 'Choose a target in the red tiles, or:' : 'No target in range. Special, or wait.', PX + 18, y + 4, 15, '#f5a89a');
    y += 30;
  } else if (G.phase === 'target') {
    text('Pick the tile for ' + CLASSES[u.cls].special + '.', PX + 18, y + 4, 15, '#ffb03a');
    y += 30;
  } else if (G.phase === 'busy' && u && u.team === 'foe') {
    text(u.name + ' is plotting…', PX + 18, y + 4, 15, '#e8a89a');
    y += 30;
  } else y += 12;

  // action buttons
  if (u && u.team === 'hero' && (G.phase === 'action' || G.phase === 'move')) {
    const bw = (PW - 48) / 2;
    if (G.phase === 'action') {
      const sp = CLASSES[u.cls].special;
      button(PX + 16, y, bw, 42, '★ ' + sp + (u.cd > 0 ? ' (' + u.cd + ')' : ''), playerSpecial, { disabled: u.cd > 0, accent: true, size: 15 });
      button(PX + 32 + bw, y, bw, 42, 'Wait', () => { G.phase = 'busy'; log(u.name + ' waits.'); setTimeoutSafe(endTurn, 350); });
      y += 52;
    }
    button(PX + 16, y, bw, 38, G.showRange ? 'Hide foe range' : 'Show foe range (R)', () => { G.showRange = !G.showRange; }, { size: 14 });
    button(PX + 32 + bw, y, bw, 38, 'Retreat to camp', () => { screen = 'title'; G = null; }, { size: 14 });
    y += 48;
  }

  // battle log
  ctx.fillStyle = '#4a3b26'; ctx.fillRect(PX + 16, y, PW - 32, 1.5); y += 16;
  text('BATTLE LOG', PX + 18, y, 13, '#c9a45c', 'left', true); y += 20;
  G.log.slice(0, 5).forEach((s, i) => { text(s, PX + 18, y + i * 20, 14, i === 0 ? '#e8dcc3' : '#9a8a6d'); });
}

function drawResult() {
  ctx.fillStyle = 'rgba(12,8,5,0.72)'; ctx.fillRect(0, 0, W, H);
  const won = G.result === 'victory';
  ctx.fillStyle = '#241a12'; rr(390, 210, 500, 360, 16); ctx.fill();
  ctx.strokeStyle = won ? '#ffd75e' : '#a03a2e'; ctx.lineWidth = 3; ctx.stroke();
  text(won ? '⚑ VICTORY' : 'DEFEAT', 640, 272, 48, won ? '#ffd75e' : '#f2786b', 'center', true);
  if (won) {
    text('★'.repeat(G.stars) + '☆'.repeat(3 - G.stars), 640, 326, 40, '#ffd75e', 'center', true);
    text(G.map.name + ' cleared in ' + G.round + ' rounds (par ' + G.map.par + ')', 640, 368, 17, '#e8dcc3', 'center');
    text(G.units.filter(un => un.alive && un.team === 'hero').length + ' of 5 heroes standing · ' + G.kills + ' foes felled', 640, 396, 16, '#b7a37e', 'center');
    if (G.mapIdx === 2) text('The banner flies again. The isles are free!', 640, 428, 17, '#8fe388', 'center', true);
  } else {
    text('The banner falls… but embers remember.', 640, 340, 18, '#e8dcc3', 'center');
    text('Use forests and forts, check foe range with R,', 640, 376, 16, '#b7a37e', 'center');
    text('and keep Tomas behind the line.', 640, 400, 16, '#b7a37e', 'center');
  }
  if (won && G.mapIdx < 2) button(470, 462, 160, 48, 'Next map ▸', () => startBattle(G.mapIdx + 1), { accent: true });
  else button(470, 462, 160, 48, won ? 'Play again' : 'Retry', () => startBattle(G.mapIdx), { accent: true });
  button(650, 462, 160, 48, 'Camp', () => { screen = 'title'; G = null; });
}

function drawHelp() {
  ctx.fillStyle = 'rgba(12,8,5,0.82)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#241a12'; rr(300, 110, 680, 580, 16); ctx.fill();
  ctx.strokeStyle = '#c9a45c'; ctx.lineWidth = 2.5; ctx.stroke();
  text('HOW TO COMMAND', 640, 152, 30, '#f2d98a', 'center', true);
  const lines = [
    'Units act one at a time in TURN ORDER (fastest first, shown top-right).',
    'On a hero turn: move within the blue tiles, then attack, use a ★ special, or wait.',
    'Red tiles are weapon range. Hover a foe for a damage / hit / counter forecast.',
    'Archers & slingers strike at range 2-3 and cannot counter adjacent foes.',
    'Pinewood: +2 def, +15 avoid, costs 2 to enter. Hill: +1 atk. Fort: +3 def, heals 4.',
    'Rivers block movement — hold the bridge. Mage fire can leave foes burning.',
    'Sable charges: +1 damage per 2 tiles ridden. Bram shields, Tomas mends,',
    'Wren pierces cover, Isolde novas a 3x3 of embers. Specials cool down.',
    'Press R to see every tile the foe can threaten next. Tab jumps between heroes.',
    'Win maps to unlock the next; heroes keep levels between battles. Earn 3 stars',
    'by finishing at par with your company standing.',
  ];
  lines.forEach((s, i) => text(s, 640, 205 + i * 34, 17, '#e8dcc3', 'center'));
  button(560, 606, 160, 46, 'Close (H)', () => { showHelp = false; }, { accent: true });
}

/* ---------------- title / camp screen ---------------- */
function drawTitle() {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#1c2438'); grad.addColorStop(0.55, '#3a2a3a'); grad.addColorStop(1, '#241612');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  // moon + stars
  ctx.fillStyle = '#f2e4c0'; ctx.beginPath(); ctx.arc(1090, 120, 44, 0, 7); ctx.fill();
  ctx.fillStyle = '#1c2438'; ctx.beginPath(); ctx.arc(1112, 104, 40, 0, 7); ctx.fill();
  for (let i = 0; i < 90; i++) {
    ctx.globalAlpha = 0.35 + hash(i, 7) * 0.6;
    ctx.fillStyle = '#fff3d0';
    ctx.fillRect(hash(i, 1) * W, hash(i, 2) * 340, 2, 2);
  }
  ctx.globalAlpha = 1;
  // layered hills + pine silhouettes
  for (const [base, col] of [[520, '#2c3448'], [590, '#232a3a'], [670, '#171d29']]) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, base);
    for (let x = 0; x <= W; x += 80) ctx.lineTo(x, base - 40 - hash(x, base) * 70);
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#10151f';
  for (let i = 0; i < 26; i++) {
    const x = hash(i, 31) * W, y = 640 + hash(i, 32) * 90, s = 0.7 + hash(i, 33);
    ctx.beginPath(); ctx.moveTo(x - 16 * s, y); ctx.lineTo(x + 16 * s, y); ctx.lineTo(x, y - 58 * s); ctx.closePath(); ctx.fill();
  }
  // banner pole with waving banner
  const bx = 640;
  ctx.strokeStyle = '#0e0c0a'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(bx, 470); ctx.lineTo(bx, 168); ctx.stroke();
  ctx.fillStyle = '#b03a2e';
  ctx.beginPath(); ctx.moveTo(bx, 172);
  for (let i = 0; i <= 10; i++) ctx.lineTo(bx + i * 15, 172 + Math.sin(nowMs / 320 + i * 0.8) * 7 + i * 1.6);
  for (let i = 10; i >= 0; i--) ctx.lineTo(bx + i * 15, 238 + Math.sin(nowMs / 320 + i * 0.8 + 0.6) * 7 + i * 1.6);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2d98a'; ctx.beginPath(); ctx.arc(bx + 52, 207 + Math.sin(nowMs / 320 + 2.8) * 6, 17, 0, 7); ctx.fill();
  ctx.fillStyle = '#b03a2e'; ctx.beginPath(); ctx.arc(bx + 58, 201 + Math.sin(nowMs / 320 + 2.8) * 6, 14, 0, 7); ctx.fill();
  // drifting embers
  for (let i = 0; i < 36; i++) {
    const ex = (hash(i, 41) * W + nowMs * 0.012 * (1 + hash(i, 42))) % W;
    const ey = 760 - ((hash(i, 43) * 620 + nowMs * 0.02 * (0.5 + hash(i, 44))) % 620);
    ctx.globalAlpha = 0.35 + 0.5 * Math.abs(Math.sin(nowMs / 500 + i));
    ctx.fillStyle = '#f0a35e'; ctx.beginPath(); ctx.arc(ex, ey, 2 + hash(i, 45) * 2, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;

  text('CINDER BANNER', 640, 96, 64, '#f2d98a', 'center', true);
  text('a turn-based tactics tale in three maps', 640, 140, 20, '#d9c9a8', 'center');
  wrap('Vex the Ash Warlord burned your banner and scattered the company. Lead Bram, Wren, Isolde, Tomas and Sable across river, pinewood and ash — one hero at a time, in turn order — and take it back.',
    330, 292, 620, 17, '#e8dcc3', 24);

  // map cards
  MAPS.forEach((m, i) => {
    const x = 190 + i * 310, y = 392, locked = i + 1 > save.unlocked;
    ctx.fillStyle = locked ? 'rgba(30,26,22,0.92)' : 'rgba(36,26,18,0.95)';
    rr(x, y, 280, 176, 14); ctx.fill();
    ctx.strokeStyle = locked ? '#554a3a' : '#c9a45c'; ctx.lineWidth = 2; ctx.stroke();
    text(m.name, x + 140, y + 34, 20, locked ? '#8a7d63' : '#f2d98a', 'center', true);
    // mini map preview
    const cell = 13, mx = x + 140 - COLS * cell / 2, my = y + 52;
    const cols = { '.': '#5d7a3d', 'r': '#9a8258', 'f': '#2e5230', 'h': '#8a6f4d', 'F': '#b03a2e', 'w': '#2e5f7a', 'b': '#c9b458', 'a': '#6e625a' };
    for (let gy = 0; gy < ROWS; gy++) for (let gx = 0; gx < COLS; gx++) {
      ctx.fillStyle = locked ? '#3a352e' : cols[m.grid[gy][gx]];
      ctx.fillRect(mx + gx * cell + 0.5, my + gy * cell + 0.5, cell - 1, cell - 1);
    }
    if (locked) text('🔒 win the map before', x + 140, y + 150, 15, '#8a7d63', 'center');
    else {
      text('★'.repeat(save.stars[i]) + '☆'.repeat(3 - save.stars[i]) + '   par ' + m.par + ' rounds', x + 140, y + 150, 16, '#ffd75e', 'center', true);
      buttons.push({ x, y, w: 280, h: 176, fn: () => { audio(); sfx('select'); startBattle(i); } });
    }
  });
  text('Click a map to march.  Heroes keep their levels between battles.', 640, 592, 15, '#b7a37e', 'center');
  // difficulty + sound
  DIFFS.forEach((d, i) => {
    button(430 + i * 140, 618, 126, 42, (save.diff === i ? '● ' : '') + d.name,
      () => { save.diff = i; persist(); sfx('select'); }, { accent: save.diff === i, size: 16 });
  });
  button(868, 618, 60, 42, save.mute ? '🔇' : '🔊', () => { save.mute = !save.mute; persist(); }, { size: 17 });
  // roster strip
  HEROES.forEach((h, i) => {
    const x = 300 + i * 140, y = 712;
    ctx.fillStyle = CLASSES[h.cls].color; ctx.beginPath(); ctx.arc(x, y, 17, 0, 7); ctx.fill();
    ctx.fillStyle = '#e8c39a'; ctx.beginPath(); ctx.arc(x, y - 5, 9, 0, 7); ctx.fill();
    text(h.name + ' · ' + CLASSES[h.cls].label, x, y + 32, 13, '#d9c9a8', 'center');
    text('Lv ' + (save.levels[h.id] || 1), x, y + 50, 12, '#8a7d63', 'center');
  });
  if (showHelp) drawHelp();
}

/* ---------------- input ---------------- */
function toGame(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
function tileFromMouse(p) {
  const x = Math.floor((p.x - BX) / TILE), y = Math.floor((p.y - BY) / TILE);
  return inB(x, y) ? { x, y } : null;
}
function refreshForecast() {
  if (!G || G.phase === 'over') return;
  const u = active();
  G.forecast = null;
  if (!u || u.team !== 'hero' || (G.phase !== 'action' && G.phase !== 'target')) return;
  const t = unitAt(cursor.x, cursor.y);
  if (!t || !targetsFrom(u, u.x, u.y, G.pendingSpecial).includes(t)) return;
  if (u.cls === 'cleric') G.forecast = { target: t, heal: true };
  else G.forecast = Object.assign({ target: t }, forecast(u, t, { pierce: G.pendingSpecial && u.cls === 'archer' }));
}
function clickTile(tx, ty) {
  if (!G || G.phase === 'over' || G.phase === 'busy') return;
  const u = active();
  if (!u || u.team !== 'hero') return;
  cursor = { x: tx, y: ty };
  if (G.phase === 'move') {
    const node = G.moveTiles.get(key(tx, ty));
    if (node) {
      sfx('select');
      const wasGallop = G.gallop; G.gallop = false;
      doMove(u, node, () => { if (wasGallop) { G.phase = 'action'; G.atkTiles = rangeTiles(u.x, u.y, u.rmin, u.rmax); } else afterMove(); });
    }
    return;
  }
  if (G.phase === 'action' || G.phase === 'target') {
    const t = unitAt(tx, ty);
    if (G.pendingSpecial && u.cls === 'mage') {
      if (G.atkTiles.has(key(tx, ty))) { G.pendingSpecial = false; novaAt(u, tx, ty); }
      return;
    }
    if (t && targetsFrom(u, u.x, u.y, G.pendingSpecial).includes(t)) {
      const sp = G.pendingSpecial; G.pendingSpecial = false;
      playerAttack(t, sp);
    }
  }
}
cv.addEventListener('pointermove', e => {
  mouse = toGame(e);
  if (screen === 'battle' && G) {
    const t = tileFromMouse(mouse);
    if (t && (t.x !== cursor.x || t.y !== cursor.y)) { cursor = t; refreshForecast(); }
  }
});
cv.addEventListener('pointerdown', e => {
  audio();
  mouse = toGame(e);
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    if (mouse.x >= b.x && mouse.x <= b.x + b.w && mouse.y >= b.y && mouse.y <= b.y + b.h) { b.fn(); return; }
  }
  if (screen === 'battle' && G && !showHelp) {
    const t = tileFromMouse(mouse);
    if (t) clickTile(t.x, t.y);
  }
});
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'h') { showHelp = !showHelp; return; }
  if (screen !== 'battle' || !G) return;
  audio();
  const dirs = { arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1], arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0] };
  if (dirs[k]) {
    cursor.x = clamp(cursor.x + dirs[k][0], 0, COLS - 1);
    cursor.y = clamp(cursor.y + dirs[k][1], 0, ROWS - 1);
    refreshForecast(); e.preventDefault();
  } else if (k === 'enter' || k === ' ') { clickTile(cursor.x, cursor.y); e.preventDefault(); }
  else if (k === 'escape') {
    if (showHelp) showHelp = false;
    else if (G.phase === 'target') { G.pendingSpecial = false; G.phase = 'action'; G.atkTiles = rangeTiles(active().x, active().y, active().rmin, active().rmax); }
    G.forecast = null;
  } else if (k === 'r') G.showRange = !G.showRange;
  else if (k === 'tab') {
    e.preventDefault();
    const u = active();
    if (u) cursor = { x: u.x, y: u.y };
    refreshForecast();
  } else if (k === 'e') {
    const u = active();
    if (u && u.team === 'hero' && G.phase === 'action') { G.phase = 'busy'; log(u.name + ' waits.'); setTimeoutSafe(endTurn, 300); }
  }
});

/* ---------------- screenshot staging (?shot=…) ----------------
   Real game states, arranged deterministically for the cover shots. */
function stageShot(name) {
  if (name === 'title') { save.unlocked = 3; save.stars = [3, 2, 0]; screen = 'title'; return; }
  if (name === 'battle') {
    startBattle(0);
    // Wren (archer, fastest hero) to act: show move + weapon reach
    const wren = G.units.find(u => u.id === 'wren');
    G.turnIdx = G.order.indexOf(wren); G.round = 2;
    wren.x = 3; wren.y = 3; wren.px = 3; wren.py = 3;
    const bram = G.units.find(u => u.id === 'bram'); bram.x = 4; bram.y = 4; bram.px = 4; bram.py = 4; bram.hp = 24;
    const sable = G.units.find(u => u.id === 'sable'); sable.x = 3; sable.y = 5; sable.px = 3; sable.py = 5;
    const skarn = G.units.find(u => u.name === 'Skarn'); skarn.hp = 15;
    G.phase = 'move'; G.moveTiles = reachable(wren); G.showRange = false;
    cursor = { x: 5, y: 3 };
    G.log = ['Wren takes aim across the ford.', 'Bram holds the bridgehead.', '— Round 2 —'];
    banner('Wren — your move');
    return;
  }
  if (name === 'forecast') {
    startBattle(1);
    const bram = G.units.find(u => u.id === 'bram');
    bram.x = 4; bram.y = 3; bram.px = 4; bram.py = 3; bram.hp = 26;
    const hob = G.units.find(u => u.name === 'Hob');
    hob.x = 5; hob.y = 3; hob.px = 5; hob.py = 3; hob.hp = 19;
    const wren = G.units.find(u => u.id === 'wren'); wren.x = 3; wren.y = 5; wren.px = 3; wren.py = 5;
    const isolde = G.units.find(u => u.id === 'isolde'); isolde.x = 6; isolde.y = 5; isolde.px = 6; isolde.py = 5;
    const vessa = G.units.find(u => u.name === 'Vessa'); vessa.burn = 1;
    G.turnIdx = G.order.indexOf(bram); G.round = 3;
    G.phase = 'action'; G.atkTiles = rangeTiles(bram.x, bram.y, bram.rmin, bram.rmax);
    cursor = { x: 5, y: 3 }; refreshForecast();
    G.log = ['Bram faces the brute in the pines.', 'Isolde sets Vessa burning.', '— Round 3 —'];
    banner('Bram — choose a target');
    return;
  }
  if (name === 'boss') {
    startBattle(2);
    G.round = 4; G.showRange = true;
    const vex = G.units.find(u => u.cls === 'warlord'); vex.hp = 27; vex.burn = 1;
    const bram = G.units.find(u => u.id === 'bram'); bram.x = 4; bram.y = 3; bram.px = 4; bram.py = 3; bram.hp = 21; bram.guard = 1;
    const sable = G.units.find(u => u.id === 'sable'); sable.x = 6; sable.y = 4; sable.px = 6; sable.py = 4; sable.hp = 18;
    const isolde = G.units.find(u => u.id === 'isolde'); isolde.x = 3; isolde.y = 5; isolde.px = 3; isolde.py = 5;
    const wren = G.units.find(u => u.id === 'wren'); wren.x = 7; wren.y = 5; wren.px = 7; wren.py = 5;
    const tomas = G.units.find(u => u.id === 'tomas'); tomas.x = 5; tomas.y = 6; tomas.px = 5; tomas.py = 6;
    G.turnIdx = G.order.indexOf(sable);
    G.phase = 'move'; G.moveTiles = reachable(sable);
    cursor = { x: 5, y: 2 };
    G.log = ['Vex burns — the banner is within reach!', 'Bram raises the Shield Wall.', '— Round 4 —'];
    banner('Sable — your move');
    return;
  }
  if (name === 'victory') {
    startBattle(0);
    G.round = 5; G.kills = 6;
    for (const u of G.units) if (u.team === 'foe') u.alive = false;
    const bram = G.units.find(u => u.id === 'bram'); bram.x = 6; bram.y = 3; bram.px = 6; bram.py = 3;
    const wren = G.units.find(u => u.id === 'wren'); wren.x = 5; wren.y = 2; wren.px = 5; wren.py = 2;
    finish(true);
    G.log = ['The ford is ours!', '— Round 5 —'];
  }
}

/* ---------------- main loop ---------------- */
function frame(t) {
  nowMs = t;
  buttons = [];
  // timers
  const due = timers.filter(tm => nowMs >= tm.at);
  timers = timers.filter(tm => nowMs < tm.at);
  for (const tm of due) tm.fn();
  // enemy AI trigger
  if (screen === 'battle' && G && G.phase === 'busy' && active() && active().team === 'foe' && G.aiAt && nowMs >= G.aiAt) {
    G.aiAt = 0; aiTurn();
  }
  particles = particles.filter(p => nowMs - p.t0 < p.life);
  floaters = floaters.filter(f => nowMs - f.t0 < 1300);
  projectiles = projectiles.filter(p => nowMs - p.t0 < p.dur + 40);
  if (screen === 'title') drawTitle();
  else if (G) drawBattle();
  requestAnimationFrame(frame);
}
const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot);
requestAnimationFrame(frame);
