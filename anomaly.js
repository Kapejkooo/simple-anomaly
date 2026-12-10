// Simple Anomaly – a tiny game in the style of "Carrion", written to be easy to read.
//
// You are the anomaly: a purple blob that moves ONLY with its tentacles. Each tentacle shoots out, grabs
// rock and pulls the body after it; a tentacle that is left behind lets go and grabs again further ahead.
// Hold the mouse button / your finger where the anomaly should crawl.
// Tentacles also grab people – they pull them in, the anomaly eats them, glows softly white and grows.
// Spikes tear pieces off: the anomaly flashes red and white and gets smaller. The bigger it is, the easier
// the spikes hit it. Every dungeon has a HATCH (you drop in there) and a hidden VENT (the way out).
// Find the vent and the next dungeon is built – bigger, deeper, with more spikes. No end, no score.
//
// Every dungeon is built in front of you, like in many roguelikes ("binary space partition"):
//   1. BINARY SPACE PARTITION – cut the area in two, cut the halves again, and again
//   2. CARVE ROOMS            – carve one room into every small part
//   3. LINK CORRIDORS         – walk back up the cuts and link the two sides of every cut with a corridor
//
// Classes (one job each):
//   Level     – builds a dungeon (and remembers every step, so it can be shown being built), draws it
//   Person    – a villager who walks around and runs away
//   Particles – blood, torn-off pieces, dust, vent sparks
//   Arm       – one tentacle: grab rock, pull, let go, catch people
//   Anomaly   – the body (a soft blob), its arms, eating, getting hurt
//   Game      – input, camera, the order of things (build -> play -> vent -> build ...), drawing
// No libraries. Works with mouse and touch.
'use strict';

// ---------------------------------------------------------------- settings
const TILE = 8;                                    // one tile = 8 x 8 pixels
const MIN_R = 5, MAX_R = 11;                       // the anomaly's smallest and biggest radius (corridors are 3 tiles = 24 px wide)
const AIR = 0, ROCK = 1, SPIKE_UP = 2, SPIKE_DOWN = 3, SPIKE_RIGHT = 4, SPIKE_LEFT = 5;
const COL = {
  bg: '#05060a', room: '#0d1019', grid: '#121727', rock: '#241f33', rock2: '#2e2742', edge: '#2fd6c8',
  steel: '#8a93a8', steelHi: '#e8edf5', ink: '#08080e', plate: '#3b4050',
  body: '#7a2cf0', body2: '#5418c0', body3: '#a678ff', blood: '#b3122e', blood2: '#ff4d6d',
  vent: '#46e08a', hatch: '#e0b45b', split: '#2fd6c8', link: '#b06cff',
};
const SHIRTS = ['#d8742e', '#4f7ea7', '#7b3fa8', '#3f8a4a', '#b33d3d', '#e0b45b', '#6c6b70'];
const PERSON = [   // the same little people as in Kapejko Village (6 x 10 pixels, two walking frames)
  ['.oooo.', 'ohhhho', 'ohssho', 'oseseo', '.osso.', 'occcco', 'sccccs', 'oppppo', 'op..po', 'oo..oo'],
  ['.oooo.', 'ohhhho', 'ohssho', 'oseseo', '.osso.', 'occcco', 'sccccs', 'oppppo', '.oppo.', '.oooo.'],
];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function dice(seed) {                              // a small seeded dice: the same seed always builds the same dungeon
  let s = seed | 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------- Level
class Level {
  constructor(seed, depth) {
    const R = dice(seed), ri = (a, b) => a + Math.floor(R() * (b - a + 1));
    this.depth = depth;
    this.w = Math.min(104, 52 + depth * 8); this.h = Math.min(72, 36 + depth * 6);   // grows in every direction, level after level
    this.tiles = new Uint8Array(this.w * this.h).fill(ROCK);
    this.splits = []; this.rooms = []; this.links = [];                              // the steps, kept for the build animation
    // 1. binary space partition
    const MINW = 12, MINH = 11;
    const split = (n, depthInTree) => {
      const canV = n.w >= MINW * 2, canH = n.h >= MINH * 2;
      if (!canV && !canH) return n;
      let vertical = canV && (!canH || n.w / n.h > 1.2 || (n.h / n.w <= 1.2 && R() < 0.5));
      if (vertical) {
        const cut = ri(Math.max(MINW, Math.floor(n.w * 0.38)), Math.min(n.w - MINW, Math.ceil(n.w * 0.62)));
        this.splits.push({ x1: n.x + cut, y1: n.y, x2: n.x + cut, y2: n.y + n.h, d: depthInTree });
        n.a = split({ x: n.x, y: n.y, w: cut, h: n.h }, depthInTree + 1); n.b = split({ x: n.x + cut, y: n.y, w: n.w - cut, h: n.h }, depthInTree + 1);
      } else {
        const cut = ri(Math.max(MINH, Math.floor(n.h * 0.38)), Math.min(n.h - MINH, Math.ceil(n.h * 0.62)));
        this.splits.push({ x1: n.x, y1: n.y + cut, x2: n.x + n.w, y2: n.y + cut, d: depthInTree });
        n.a = split({ x: n.x, y: n.y, w: n.w, h: cut }, depthInTree + 1); n.b = split({ x: n.x, y: n.y + cut, w: n.w, h: n.h - cut }, depthInTree + 1);
      }
      return n;
    };
    const tree = split({ x: 1, y: 1, w: this.w - 2, h: this.h - 2 }, 0);
    this.splits.sort((p, q) => p.d - q.d);                                            // shown from the big cuts to the small ones
    // 2. carve one room into every leaf (at least 6 tiles high, so there is room to climb)
    const carve = (n) => {
      if (n.a) { carve(n.a); carve(n.b); return; }
      const rw = ri(Math.max(7, Math.floor(n.w * 0.55)), n.w - 2), rh = ri(Math.max(6, Math.floor(n.h * 0.55)), n.h - 2);
      const room = { x: n.x + ri(1, n.w - rw - 1), y: n.y + ri(1, n.h - rh - 1), w: rw, h: rh };
      room.cx = room.x + Math.floor(room.w / 2); room.cy = room.y + Math.floor(room.h / 2);
      n.room = room; this.rooms.push(room); this.dig(room.x, room.y, room.x + room.w - 1, room.y + room.h - 1);
    };
    carve(tree);
    // 3. link corridors: for every cut, join the closest pair of rooms from its two sides (so every room is reachable)
    const roomsOf = (n) => n.room ? [n.room] : [...roomsOf(n.a), ...roomsOf(n.b)];
    const link = (n) => {
      if (!n.a) return; link(n.a); link(n.b);
      let best = null;
      for (const p of roomsOf(n.a)) for (const q of roomsOf(n.b)) { const d = Math.abs(p.cx - q.cx) + Math.abs(p.cy - q.cy); if (!best || d < best.d) best = { p, q, d }; }
      const { p, q } = best, corner = R() < 0.5 ? { x: q.cx, y: p.cy } : { x: p.cx, y: q.cy };
      this.corridor(p, corner, q);
      this.links.push([{ x: p.cx, y: p.cy }, corner, { x: q.cx, y: q.cy }]);
    };
    link(tree);
    // the hatch (you drop in) and the vent (the way out): the vent is in the room that is the longest walk away
    this.start = this.rooms[ri(0, this.rooms.length - 1)];
    const far = this.walk(this.start.cx, this.start.cy);
    this.exit = this.rooms.filter((r) => r !== this.start).sort((a, b) => (far[b.cy * this.w + b.cx] || 0) - (far[a.cy * this.w + a.cx] || 0))[0] || this.start;
    this.hatch = { x: this.start.cx, y: this.start.y };                               // in the ceiling of the start room
    this.vent = this.floorSpot(this.exit, R) || { x: this.exit.cx, y: this.exit.y + this.exit.h - 1 };
    // spikes: on floors, ceilings and walls; more the deeper you go; never next to the hatch or the vent
    const danger = Math.min(0.42, 0.1 + depth * 0.05), safe = (x, y) => Math.abs(x - this.hatch.x) + Math.abs(y - this.hatch.y) > 6 && Math.abs(x - this.vent.x) + Math.abs(y - this.vent.y) > 5;
    for (const r of this.rooms) {
      const runs = (len, place) => { let x = 0; while (x < len) { if (R() < danger * 0.35) { const n = ri(2, 4); for (let k = 0; k < n && x < len; k++, x++) place(x); x += ri(2, 4); } else x++; } };
      runs(r.w, (i) => { const x = r.x + i, y = r.y + r.h - 1; if (this.at(x, y) === AIR && this.at(x, y + 1) === ROCK && safe(x, y)) this.set(x, y, SPIKE_UP); });
      if (depth > 0) runs(r.w, (i) => { const x = r.x + i, y = r.y; if (this.at(x, y) === AIR && this.at(x, y - 1) === ROCK && safe(x, y)) this.set(x, y, SPIKE_DOWN); });
      if (depth > 1) runs(r.h - 2, (i) => { const y = r.y + 1 + i; if (this.at(r.x, y) === AIR && this.at(r.x - 1, y) === ROCK && safe(r.x, y)) this.set(r.x, y, SPIKE_RIGHT);
        if (this.at(r.x + r.w - 1, y) === AIR && this.at(r.x + r.w, y) === ROCK && safe(r.x + r.w - 1, y) && R() < 0.5) this.set(r.x + r.w - 1, y, SPIKE_LEFT); });
    }
    // people: on room floors (none in the start room, so you have a moment)
    this.people = [];
    for (const r of this.rooms) {
      if (r === this.start) continue;
      const n = ri(0, 2) + (depth > 1 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const x = ri(r.x + 1, r.x + r.w - 2), y = r.y + r.h - 1;
        if (this.at(x, y) === AIR && this.at(x, y + 1) === ROCK) this.people.push(new Person(x * TILE + 4, (y + 1) * TILE, R));
      }
    }
    this.sparkT = 0; this.picture = null;
  }
  corridor(p, c, q) {                                  // two straight pieces, 3 tiles wide: p -> corner -> q
    for (const [a, b] of [[p, c], [c, { x: q.cx, y: q.cy }]]) {
      const ax = a.cx ?? a.x, ay = a.cy ?? a.y;
      this.dig(Math.min(ax, b.x) - 1, Math.min(ay, b.y) - 1, Math.max(ax, b.x) + 1, Math.max(ay, b.y) + 1);
    }
  }
  walk(sx, sy) {                                       // how many steps from the start to every tile (to put the vent far away)
    const d = new Int32Array(this.w * this.h).fill(-1), q = [sy * this.w + sx]; d[q[0]] = 0;
    for (let i = 0; i < q.length; i++) { const k = q[i], x = k % this.w, y = (k / this.w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = (y + dy) * this.w + x + dx; if (this.at(x + dx, y + dy) !== ROCK && d[n] < 0) { d[n] = d[k] + 1; q.push(n); } } }
    return d;
  }
  floorSpot(r, R) {                                    // a floor tile with rock under it (for the vent)
    for (let tries = 0; tries < 30; tries++) { const x = r.x + 1 + Math.floor(R() * (r.w - 2)), y = r.y + r.h - 1;
      if ([-1, 0, 1].every((k) => this.at(x + k, y) === AIR && this.at(x + k, y + 1) === ROCK)) return { x, y }; }
    return null;
  }
  dig(x1, y1, x2, y2) { for (let y = Math.max(1, y1); y <= Math.min(this.h - 2, y2); y++) for (let x = Math.max(1, x1); x <= Math.min(this.w - 2, x2); x++) this.tiles[y * this.w + x] = AIR; }
  at(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? ROCK : this.tiles[y * this.w + x]; }
  set(x, y, v) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.tiles[y * this.w + x] = v; }
  tile(px, py) { return this.at(Math.floor(px / TILE), Math.floor(py / TILE)); }
  solid(px, py) { return this.tile(px, py) === ROCK; }
  draw() {                                             // the whole dungeon as one picture
    const c = document.createElement('canvas'); c.width = this.w * TILE; c.height = this.h * TILE; const g = c.getContext('2d');
    g.fillStyle = COL.rock; g.fillRect(0, 0, c.width, c.height);
    const rock = (x, y) => this.at(x, y) === ROCK;
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const px = x * TILE, py = y * TILE, t = this.at(x, y);
      if (t === ROCK) { if ((x * 7 + y * 13) % 11 === 0) { g.fillStyle = COL.rock2; g.fillRect(px + 2, py + 3, 3, 1); g.fillRect(px + 3, py + 4, 1, 1); } continue; }
      g.fillStyle = COL.room; g.fillRect(px, py, TILE, TILE);
      g.fillStyle = COL.grid; g.fillRect(px, py, TILE, 1); g.fillRect(px, py, 1, TILE);
      g.fillStyle = COL.edge;                          // the glowing line where air meets rock (like in the video)
      if (rock(x, y - 1)) g.fillRect(px, py, TILE, 1);
      if (rock(x, y + 1)) g.fillRect(px, py + TILE - 1, TILE, 1);
      if (rock(x - 1, y)) g.fillRect(px, py, 1, TILE);
      if (rock(x + 1, y)) g.fillRect(px + TILE - 1, py, 1, TILE);
      if (t >= SPIKE_UP) drawSpikes(g, px, py, t);
    }
    // the hatch in the ceiling: a yellow-black frame with an open flap
    const hx = this.hatch.x * TILE - TILE, hy = this.hatch.y * TILE - 3;
    g.fillStyle = COL.ink; g.fillRect(hx - 1, hy - 1, TILE * 3 + 2, 5);
    for (let i = 0; i < TILE * 3; i++) { g.fillStyle = Math.floor(i / 3) % 2 ? COL.hatch : COL.ink; g.fillRect(hx + i, hy, 1, 3); }
    // the vent in the floor: a dark grate (it glows a little, drawn in Game)
    const vx = this.vent.x * TILE - TILE, vy = (this.vent.y + 1) * TILE - 2;
    g.fillStyle = COL.ink; g.fillRect(vx - 1, vy - 1, TILE * 3 + 2, 6);
    g.fillStyle = '#1d3b2c'; g.fillRect(vx, vy, TILE * 3, 4);
    g.fillStyle = COL.vent; for (let i = 1; i < TILE * 3; i += 3) g.fillRect(vx + i, vy + 1, 1, 2);
    this.picture = c;
  }
}

// Spikes like in most platformers: one sharp metal tooth per tile, with a dark outline, a lit side, a shaded side
// and a base plate. Drawn pointing up; the other three directions are the same picture turned.
const SPIKE = [
  '...kk...',
  '...wk...',
  '..kwsk..',
  '..wwsk..',
  '.kwwssk.',
  '.wwwssk.',
  'kwwwsssk',
  'pppppppp',
];
function drawSpikes(g, px, py, t) {
  const pal = { k: COL.ink, w: COL.steelHi, s: COL.steel, p: COL.plate };
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const ch = SPIKE[y][x]; if (ch === '.') continue;
    const [dx, dy] = t === SPIKE_UP ? [x, y] : t === SPIKE_DOWN ? [x, 7 - y] : t === SPIKE_RIGHT ? [7 - y, x] : [y, x];
    g.fillStyle = pal[ch]; g.fillRect(px + dx, py + dy, 1, 1);
  }
}

// ---------------------------------------------------------------- Person
class Person {
  constructor(x, footY, R) {
    this.x = x; this.y = footY; this.dir = R() < 0.5 ? -1 : 1; this.speed = 8 + R() * 8; this.t = R() * 10;
    this.shirt = SHIRTS[Math.floor(R() * SHIRTS.length)]; this.hair = R() < 0.5 ? '#3a2a1f' : '#d8b25a';
    this.state = 'walk';                               // walk -> caught (held by a tentacle) -> eaten
  }
  get head() { return { x: this.x, y: this.y - 6 }; }
  update(dt, game) {
    if (this.state !== 'walk') return;
    const a = game.anomaly, L = game.level; this.t += dt;
    const scared = Math.abs(a.x - this.x) < 70 && Math.abs(a.y - this.y) < 40;
    if (scared) this.dir = a.x < this.x ? 1 : -1;      // run away from it
    const nx = this.x + this.dir * this.speed * (scared ? 3 : 1) * dt, ahead = nx + this.dir * 3;
    if (L.solid(ahead, this.y - 4) || !L.solid(ahead, this.y + 1) || L.tile(ahead, this.y - 2) >= SPIKE_UP) this.dir *= -1; else this.x = nx;
    if (!scared && Math.random() < dt * 0.15) this.dir *= -1;
  }
  draw(g, cx, cy) {
    const map = PERSON[this.state === 'walk' && Math.floor(this.t * 6) % 2 ? 1 : 0], ox = Math.round(this.x - 3 - cx), oy = Math.round(this.y - 10 - cy);
    const pal = { o: COL.ink, h: this.hair, s: '#e9c8a0', e: COL.ink, c: this.shirt, p: '#2e3550' };
    for (let r = 0; r < 10; r++) for (let k = 0; k < 6; k++) { const ch = map[r][this.dir < 0 ? 5 - k : k]; if (ch !== '.') { g.fillStyle = pal[ch]; g.fillRect(ox + k, oy + r, 1, 1); } }
  }
}

// ---------------------------------------------------------------- Particles
class Particles {
  constructor() { this.list = []; }
  add(x, y, vx, vy, c, life, size = 1, grav = 220, out = false) { if (this.list.length < 600) this.list.push({ x, y, vx, vy, c, life, t: 0, size, grav, out }); }
  update(dt, L) {
    for (const p of this.list) { p.t += dt; p.vy += p.grav * dt; const nx = p.x + p.vx * dt, ny = p.y + p.vy * dt;
      if (L && L.solid(nx, ny)) { p.vx *= -0.3; p.vy *= -0.3; } else { p.x = nx; p.y = ny; } }
    this.list = this.list.filter((p) => p.t < p.life);
  }
  draw(g, cx, cy) {
    for (const p of this.list) {
      const x = Math.round(p.x - cx), y = Math.round(p.y - cy);
      if (p.out) { g.fillStyle = COL.ink; g.fillRect(x - 1, y - 1, p.size + 2, p.size + 2); }
      g.fillStyle = p.c; g.fillRect(x, y, p.size, p.size);
    }
  }
}

// ---------------------------------------------------------------- Arm (one tentacle)
class Arm {
  constructor(i, x, y) {
    this.i = i; this.tip = { x, y }; this.from = { x, y };
    this.anchor = null;                                // the rock point it holds
    this.prey = null;                                  // a person it is catching
    this.t = 1;                                        // 0..1 while shooting out to a new point
    this.phase = i * 1.7;
  }
  get holding() { return this.anchor && this.t >= 1; }
  shoot(to) { this.from = { x: this.tip.x, y: this.tip.y }; this.anchor = to; this.t = 0; }
  update(dt, a, game) {
    if (this.prey) {                                   // catching: fly to the person, then pull them into the body
      const p = this.prey;
      if (p.state === 'walk') { this.t = Math.min(1, this.t + dt / 0.14); this.tip.x = lerp(this.from.x, p.head.x, this.t); this.tip.y = lerp(this.from.y, p.head.y, this.t); if (this.t >= 1) p.state = 'caught'; }
      else { this.tip.x += (a.x - this.tip.x) * Math.min(1, dt * 5); this.tip.y += (a.y - this.tip.y) * Math.min(1, dt * 5); p.x = this.tip.x; p.y = this.tip.y + 6;
        if (dist(this.tip, a) < a.r) { p.state = 'eaten'; this.prey = null; a.eat(p, game); } }
      return;
    }
    if (this.anchor) { this.t = Math.min(1, this.t + dt / 0.11); const e = 1 - (1 - this.t) ** 2; this.tip.x = lerp(this.from.x, this.anchor.x, e); this.tip.y = lerp(this.from.y, this.anchor.y, e); return; }
    // free: it hangs and sways next to the body
    const ang = this.phase + Math.sin(a.t * 2 + this.phase) * 0.6, len = a.r + 5 + Math.sin(a.t * 4 + this.i) * 2;
    const tx = a.x + Math.cos(ang) * len, ty = a.y + Math.sin(ang) * len * 0.6 + 4;
    this.tip.x += (tx - this.tip.x) * Math.min(1, dt * 10); this.tip.y += (ty - this.tip.y) * Math.min(1, dt * 10);
  }
}

// ---------------------------------------------------------------- Anomaly
class Anomaly {
  constructor(x, y) {
    this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.mass = 0; this.r = MIN_R; this.t = 0;
    this.hurt = 0; this.safe = 0; this.glow = 0; this.look = 1; this.regrab = 0; this.shrinkT = 0;
    this.edge = new Float32Array(20).fill(0);          // the soft blob: how far each of 20 points sticks out
    this.arms = []; this.fitArms();
  }
  get size() { return MIN_R + Math.min(MAX_R - MIN_R, Math.sqrt(this.mass) * 1.4); }
  get reach() { return this.r * 1.6 + 26; }
  fitArms() { const n = Math.min(10, 5 + Math.floor(this.mass / 3)); while (this.arms.length < n) this.arms.push(new Arm(this.arms.length, this.x, this.y)); }
  // Find rock to grab: shoot rays around the wished direction and take the best hit.
  findHold(L, dir, taken) {
    let best = null;
    for (let k = 0; k < 18; k++) {
      const ang = (dir ? Math.atan2(dir.y, dir.x) : 0) + (k / 18 - 0.5) * (dir ? 3.4 : Math.PI * 2);
      const cx = Math.cos(ang), cy = Math.sin(ang);
      for (let s = this.r; s <= this.reach; s += 2) {
        const px = this.x + cx * s, py = this.y + cy * s;
        if (!L.solid(px, py)) continue;
        const hit = { x: px - cx * 1.5, y: py - cy * 1.5 };
        let score = (dir ? (cx * dir.x + cy * dir.y) * 2 : cy * 0.6) - s / this.reach * 0.6;
        for (const q of taken) if (q && dist(q, hit) < 9) score -= 1.2;   // spread the tentacles out
        if (!best || score > best.score) best = { ...hit, score };
        break;
      }
    }
    return best;
  }
  update(dt, game, target) {
    const L = game.level; this.t += dt; this.r += (this.size - this.r) * Math.min(1, dt * 3); this.fitArms();
    for (const k of ['hurt', 'safe', 'glow', 'regrab']) if (this[k] > 0) this[k] -= dt;
    const want = target && dist(target, this) > 6, dir = want ? { x: (target.x - this.x) / dist(target, this), y: (target.y - this.y) / dist(target, this) } : null;
    if (dir && Math.abs(dir.x) > 0.2) this.look = Math.sign(dir.x);
    // 1. tentacles: let go of rock that is too far or (while crawling) behind; grab new rock ahead
    const holds = this.arms.filter((a) => a.anchor);
    for (const arm of holds) {
      const d = dist(arm.anchor, this), u = { x: (arm.anchor.x - this.x) / (d || 1), y: (arm.anchor.y - this.y) / (d || 1) };
      const behind = dir && u.x * dir.x + u.y * dir.y < -0.05 && holds.length > 1;
      if (d > this.reach * 1.2 || (behind && this.regrab <= 0)) { arm.anchor = null; if (behind) this.regrab = 0.06; }
    }
    const free = this.arms.find((a) => !a.anchor && !a.prey);
    if (free && this.regrab <= 0) {
      const hold = this.findHold(L, dir, this.arms.map((a) => a.anchor));
      if (hold && (dir || this.arms.filter((a) => a.anchor).length < 3)) { free.shoot(hold); this.regrab = dir ? 0.07 : 0.2; }
    }
    // 2. catch people: a free (or a back) tentacle shoots out and grabs them
    if (this.arms.filter((a) => a.prey).length < 2) for (const p of L.people) {
      if (p.state !== 'walk' || p.hunted || dist(p.head, this) > this.reach * 0.95 || !this.sees(L, p.head)) continue;
      const arm = this.arms.find((a) => !a.anchor && !a.prey) || this.arms.filter((a) => a.anchor && !a.prey).sort((m, n) => (dir ? (m.anchor.x - this.x) * dir.x + (m.anchor.y - this.y) * dir.y : 0) - (dir ? (n.anchor.x - this.x) * dir.x + (n.anchor.y - this.y) * dir.y : 0))[0];
      if (!arm) break;
      arm.anchor = null; arm.prey = p; p.hunted = true; arm.from = { x: arm.tip.x, y: arm.tip.y }; arm.t = 0; break;
    }
    // 3. the body only moves because the tentacles pull it (and falls when nothing holds it)
    const holding = this.arms.filter((a) => a.holding), grip = Math.min(1, holding.length / 2);
    let ax = 0, ay = 300 * (1 - grip) + (dir ? 240 * Math.max(0, dir.y) * grip : 0);   // going down = loosening the grip and letting itself sink
    for (const arm of holding) {                       // a tentacle in front pulls the body to its claw, one at the side only holds
      const dx = arm.anchor.x - this.x, dy = arm.anchor.y - this.y, d = Math.hypot(dx, dy) || 1;
      const pull = dir ? Math.max(0, (dx * dir.x + dy * dir.y) / d) ** 2 : 0.1;
      const k = 260 / Math.max(1.5, holding.length * 0.7);
      ax += dx / d * pull * k; ay += dy / d * pull * k;
    }
    if (dir && holding.length) { ax += dir.x * 330 * grip; ay += dir.y * 330 * grip; }   // and the ones behind push off the rock: so it slides along walls, around corners and out over edges
    this.vx += ax * dt; this.vy += ay * dt;
    const drag = holding.length ? (dir ? 3.2 : 9) : 0.5;                              // holding still = hanging calmly
    this.vx *= Math.max(0, 1 - drag * dt); this.vy *= Math.max(0, 1 - drag * dt);
    const top = 105 - (this.r - MIN_R) * 5, sp = Math.hypot(this.vx, this.vy); if (sp > top * (holding.length ? 1 : 2.4)) { const f = top * (holding.length ? 1 : 2.4) / sp; this.vx *= f; this.vy *= f; }
    const vy0 = this.vy; this.move(this.vx * dt, this.vy * dt, L);
    if (vy0 > 120 && this.vy < 20) this.squish(0.5);   // a hard landing squashes the blob
    for (const arm of this.arms) arm.update(dt, this, game);
    // 4. spikes: the bigger the body, the more points touch them
    if (this.safe <= 0) for (let k = 0; k < 20; k++) {
      const ang = k / 20 * Math.PI * 2, px = this.x + Math.cos(ang) * (this.r + this.edge[k]), py = this.y + Math.sin(ang) * (this.r + this.edge[k]), t = L.tile(px, py);
      if (t < SPIKE_UP) continue;
      const lx = px - Math.floor(px / TILE) * TILE, ly = py - Math.floor(py / TILE) * TILE;
      if ((t === SPIKE_UP && ly > 1) || (t === SPIKE_DOWN && ly < 7) || (t === SPIKE_RIGHT && lx < 7) || (t === SPIKE_LEFT && lx > 1)) { this.spiked(t, game); break; }
    }
    // 5. the soft body: stretches where it moves, bulges toward its tentacles, wobbles
    const vang = Math.atan2(this.vy, this.vx), vstr = Math.min(1, Math.hypot(this.vx, this.vy) / 100);
    for (let k = 0; k < 20; k++) {
      const ang = k / 20 * Math.PI * 2;
      let goal = Math.sin(ang * 3 + this.t * 5) * 0.6 + Math.cos(ang * 2 - this.t * 3) * 0.5 + Math.cos(ang - vang) ** 2 * vstr * this.r * 0.35 - Math.sin(ang - vang) ** 2 * vstr * this.r * 0.12;
      for (const arm of this.arms) if (arm.anchor || arm.prey) { const da = Math.atan2(arm.tip.y - this.y, arm.tip.x - this.x) - ang, c = Math.cos(da); if (c > 0.85) goal += (c - 0.85) * 10; }
      this.edge[k] += (goal - this.edge[k]) * Math.min(1, dt * 10);
    }
  }
  squish(v) { for (let k = 0; k < 20; k++) this.edge[k] += Math.sin(k / 20 * Math.PI * 2) ** 2 * v * this.r * 0.4 - v; }
  sees(L, p) { const d = dist(p, this), n = Math.ceil(d / 3); for (let i = 1; i < n; i++) if (L.solid(lerp(this.x, p.x, i / n), lerp(this.y, p.y, i / n))) return false; return true; }
  move(dx, dy, L) {                                    // move, then push out of the rock (a circle against the tiles)
    this.x += dx; this.y += dy;
    for (let it = 0; it < 3; it++) {
      const r = this.r - 1, x0 = Math.floor((this.x - r) / TILE), x1 = Math.floor((this.x + r) / TILE), y0 = Math.floor((this.y - r) / TILE), y1 = Math.floor((this.y + r) / TILE);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        if (L.at(tx, ty) !== ROCK) continue;
        const nx = clamp(this.x, tx * TILE, tx * TILE + TILE), ny = clamp(this.y, ty * TILE, ty * TILE + TILE), ddx = this.x - nx, ddy = this.y - ny, d = Math.hypot(ddx, ddy);
        if (d >= r) continue;
        if (d > 0.001) { const k = (r - d) / d; this.x += ddx * k; this.y += ddy * k; if (Math.abs(ddx) > Math.abs(ddy)) this.vx *= 0.3; else this.vy *= 0.3; }
        else this.y -= 1;
      }
    }
  }
  eat(p, game) {                                       // one more person: a gulp, a soft white glow, and it grows
    this.mass += 1; this.glow = 0.8; this.squish(0.4);
    for (let i = 0; i < 16; i++) game.fx.add(this.x + (Math.random() - 0.5) * this.r, this.y + (Math.random() - 0.5) * this.r, (Math.random() - 0.5) * 130, -Math.random() * 100, Math.random() < 0.5 ? COL.blood : COL.blood2, 0.5 + Math.random() * 0.5, Math.random() < 0.3 ? 2 : 1);
  }
  spiked(t, game) {                                    // torn by spikes: it loses mass (more when it is big), flashes red and white, jumps back
    const lost = this.mass > 0 ? Math.max(1, Math.ceil(this.mass * 0.25)) : 0;
    this.mass = Math.max(0, this.mass - lost); this.hurt = 0.55; this.safe = 1.0;
    const push = { [SPIKE_UP]: [0, -1], [SPIKE_DOWN]: [0, 1], [SPIKE_RIGHT]: [1, 0], [SPIKE_LEFT]: [-1, 0] }[t];
    this.vx = push[0] * 170 + (Math.random() - 0.5) * 40; this.vy = push[1] * 170 - 40;
    for (const arm of this.arms) arm.anchor = null;   // the shock makes it let go of everything
    this.squish(-0.6);
    const n = 10 + lost * 5;
    for (let i = 0; i < n; i++) game.fx.add(this.x + (Math.random() - 0.5) * this.r, this.y + (Math.random() - 0.5) * this.r, (Math.random() - 0.5) * 180, -50 - Math.random() * 130,
      [COL.body, COL.body2, COL.body3][i % 3], 0.7 + Math.random() * 0.7, i % 3 === 0 ? 3 : 2, 260, true);
    for (let i = 0; i < 8; i++) game.fx.add(this.x, this.y, (Math.random() - 0.5) * 120, (Math.random() - 0.5) * 120, '#ffffff', 0.15, 1, 0);
    game.shake = 0.3;
  }
  color(base) {                                        // red/white flashing when hurt, soft white glow after eating
    if (this.hurt > 0) return Math.floor(this.hurt * 24) % 2 ? '#ffffff' : '#ff2a4a';
    if (this.glow > 0) { const k = Math.min(1, this.glow) * 0.55, h = (s) => parseInt(s, 16), b = base.slice(1); const mix = (i) => Math.round(lerp(h(b.slice(i, i + 2)), 255, k)).toString(16).padStart(2, '0'); return '#' + mix(0) + mix(2) + mix(4); }
    return base;
  }
  draw(g, cx, cy) {
    const X = this.x - cx, Y = this.y - cy, sc = this.shrinkT > 0 ? Math.max(0, 1 - this.shrinkT) : 1;
    for (const arm of this.arms) {                     // tentacles behind the body: thick at the body, thin at the tip, with a claw
      if (!arm.anchor && !arm.prey && sc < 1) continue;
      const tx = arm.tip.x - cx, ty = arm.tip.y - cy, d = Math.hypot(tx - X, ty - Y) || 1, nx = -(ty - Y) / d, ny = (tx - X) / d;
      const wig = Math.sin(this.t * 7 + arm.phase) * Math.min(5, d * 0.18), mx = (X + tx) / 2 + nx * wig, my = (Y + ty) / 2 + ny * wig;
      const steps = Math.max(6, Math.ceil(d / 1.5));
      for (const pass of [0, 1]) for (let s = 0; s <= steps; s++) {
        const u = s / steps, v = 1 - u, x = v * v * X + 2 * v * u * mx + u * u * tx, y = v * v * Y + 2 * v * u * my + u * u * ty;
        const w = (u < 0.35 ? 3 : u < 0.75 ? 2 : 1) + (pass === 0 ? 2 : 0);
        g.fillStyle = pass === 0 ? COL.ink : this.color(u < 0.5 ? COL.body2 : COL.body);
        g.fillRect(Math.round(x - w / 2), Math.round(y - w / 2), w, w);
      }
      const ux = (tx - mx) / (Math.hypot(tx - mx, ty - my) || 1), uy = (ty - my) / (Math.hypot(tx - mx, ty - my) || 1);   // claw: two small hooks
      g.fillStyle = COL.ink; g.fillRect(Math.round(tx + ux * 2 + uy * 2) - 1, Math.round(ty + uy * 2 - ux * 2) - 1, 2, 2); g.fillRect(Math.round(tx + ux * 2 - uy * 2) - 1, Math.round(ty + uy * 2 + ux * 2) - 1, 2, 2);
      g.fillStyle = this.color(COL.body3); g.fillRect(Math.round(tx), Math.round(ty), 1, 1);
    }
    const R = (this.r + 3) * sc, edge = this.edge;     // the body: a soft blob, filled pixel by pixel
    for (let y = -Math.ceil(R + 6); y <= R + 6; y++) for (let x = -Math.ceil(R + 6); x <= R + 6; x++) {
      const d = Math.hypot(x, y); if (d > R + 6) continue;
      const f = ((Math.atan2(y, x) / (Math.PI * 2) + 1) % 1) * 20, i = Math.floor(f) % 20, rr = (this.r + lerp(edge[i], edge[(i + 1) % 20], f - Math.floor(f))) * sc;
      if (d > rr + 1) continue;
      g.fillStyle = d > rr ? COL.ink : this.color(d > rr - 2 ? COL.body2 : (x + y < -rr * 0.5 ? COL.body3 : COL.body));
      g.fillRect(Math.round(X + x), Math.round(Y + y), 1, 1);
    }
    if (sc < 0.3) return;
    const e = Math.max(2, Math.round(this.r / 4)), ex = Math.round(X + this.look * this.r * 0.3), ey = Math.round(Y - this.r * 0.25);   // two square eyes
    for (const o of [-e - 1, 2]) { g.fillStyle = COL.ink; g.fillRect(ex + o, ey, e, e); g.fillStyle = '#ffffff'; g.fillRect(ex + o + (this.look > 0 ? e - 1 : 0), ey, 1, 1); }
  }
}

// ---------------------------------------------------------------- Game
const STEPS = { split: 1.6, carve: 0.9, link: 1.1, show: 0.7, zoom: 0.8 };   // seconds for each part of the build animation
class Game {
  constructor(canvas) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.fx = new Particles(); this.cam = { x: 0, y: 0 }; this.shake = 0;
    this.pointer = null; this.demo = true; this.depth = 0; this.hint = 0; this.seed = +(new URLSearchParams(location.search).get('seed')) || Math.floor(Math.random() * 1e9);
    const lang = (new URLSearchParams(location.search).get('lang') || document.documentElement.lang || 'en').slice(0, 2);
    this.T = { de: { hint: 'HALTEN ZUM KRIECHEN · FRESSEN · FINDE DEN SCHACHT', depth: 'TIEFE', a: 'BINARY SPACE PARTITION', b: 'RÄUME AUSHÖHLEN', c: 'GÄNGE VERBINDEN' },
               pl: { hint: 'PRZYTRZYMAJ, ABY PEŁZNĄĆ · JEDZ · ZNAJDŹ WYLOT', depth: 'GŁĘBOKOŚĆ', a: 'BINARY SPACE PARTITION', b: 'WYKUWANIE POKOI', c: 'ŁĄCZENIE KORYTARZY' },
               en: { hint: 'HOLD TO CRAWL · EAT · FIND THE VENT', depth: 'DEPTH', a: 'BINARY SPACE PARTITION', b: 'CARVE ROOMS', c: 'LINK CORRIDORS' } }[lang] || null;
    if (!this.T) this.T = { hint: 'HOLD TO CRAWL · EAT · FIND THE VENT', depth: 'DEPTH', a: 'BINARY SPACE PARTITION', b: 'CARVE ROOMS', c: 'LINK CORRIDORS' };
    this.resize(); addEventListener('resize', () => this.resize()); if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    const at = (e) => { const b = canvas.getBoundingClientRect(); return { sx: (e.clientX - b.left) / b.width * this.W, sy: (e.clientY - b.top) / b.height * this.H }; };
    canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); this.pointer = at(e);
      if (this.demo) { this.demo = false; this.hint = 5; } if (this.state === 'build') this.stateT = Math.max(this.stateT, this.buildEnd() - STEPS.zoom); });   // a touch skips the build animation
    canvas.addEventListener('pointermove', (e) => { if (this.pointer) this.pointer = at(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, () => { this.pointer = null; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.newLevel(true);
    this.last = performance.now();
    const loop = (now) => { const dt = Math.min(0.033, (now - this.last) / 1000); this.last = now; if (!document.hidden) { this.update(dt); this.draw(); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
  resize() {                                           // pixel-art size: whole steps on big screens, a bit less on phones
    const b = this.cv.parentElement.getBoundingClientRect(), w = Math.max(200, b.width), h = Math.max(150, b.height);
    const fit = Math.min(w / 260, h / 170), scale = fit >= 2 ? Math.floor(fit) : Math.max(0.5, fit);
    this.W = Math.floor(w / scale); this.H = Math.floor(h / scale);
    this.cv.width = this.W; this.cv.height = this.H; this.cv.style.width = this.W * scale + 'px'; this.cv.style.height = this.H * scale + 'px'; this.g.imageSmoothingEnabled = false;
  }
  buildEnd() { return STEPS.split + STEPS.carve + STEPS.link + STEPS.show + STEPS.zoom; }
  newLevel(first) {
    const keep = this.anomaly;
    this.level = new Level(this.seed + this.depth * 7919, this.depth); this.level.draw();
    const L = this.level, sx = L.hatch.x * TILE + 4, sy = L.hatch.y * TILE + 2;
    this.anomaly = new Anomaly(sx, sy + MIN_R + 2);
    if (keep) { this.anomaly.mass = keep.mass; this.anomaly.r = keep.size; this.anomaly.fitArms(); }
    this.state = 'build'; this.stateT = 0; this.route = null; this.prey = null;
    this.cam.x = clamp(sx - this.W / 2, 0, Math.max(0, L.w * TILE - this.W)); this.cam.y = clamp(sy - this.H / 2, 0, Math.max(0, L.h * TILE - this.H));
  }
  target() {                                           // where it wants to go: your finger / mouse, or the demo's next step
    const a = this.anomaly;
    if (!this.demo) return this.pointer ? { x: this.pointer.sx + this.cam.x, y: this.pointer.sy + this.cam.y } : null;
    const off = this.route && this.route.length && dist(this.route[0], a) > 34;
    if (!this.route || !this.route.length || off || (this.routeT -= 1 / 60) <= 0) { this.route = this.findWay(); this.routeT = 3; }
    const r = this.route; while (r.length > 1 && dist(r[0], a) < 10) r.shift();
    return r[Math.min(r.length - 1, 2)] || null;
  }
  findWay(ventOnly) {                                          // demo only: search over the tiles to the nearest person, else to the vent
    const L = this.level, a = this.anomaly, key = (x, y) => y * L.w + x, sx = Math.floor(a.x / TILE), sy = Math.floor(a.y / TILE);
    const ok = (x, y) => { if (L.at(x, y) !== AIR) return false; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (L.at(x + i, y + j) === ROCK) return false; return true; };
    const near = (x, y) => { for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (L.at(x + i, y + j) === ROCK) return true; return false; };
    if (this.prey && this.prey.state !== 'walk') this.prey = null;     // keep chasing the same person, so the demo does not change its mind
    const hunt = !ventOnly && a.mass < 4 + this.depth * 2 ? (this.prey ? [this.prey] : L.people.filter((p) => p.state === 'walk')) : [];
    const goals = new Map();                                          // any tile close above the person counts (the tentacles reach)
    for (const p of hunt) for (let j = -4; j <= -2; j++) for (let i = -2; i <= 2; i++) goals.set(key(Math.floor(p.x / TILE) + i, Math.floor(p.y / TILE) + j), p);
    if (!goals.size) goals.set(key(L.vent.x, L.vent.y - 1), null);
    const prev = new Map(), q = [];                                   // start from every free tile right around the body
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (ok(sx + i, sy + j) || (i === 0 && j === 0)) { prev.set(key(sx + i, sy + j), -1); q.push([sx + i, sy + j]); }
    let end = null;
    for (let i = 0; i < q.length && i < 9000; i++) { const [x, y] = q[i]; if (goals.has(key(x, y))) { end = [x, y]; this.prey = goals.get(key(x, y)); break; }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = key(nx, ny); if (prev.has(k) || !ok(nx, ny) || (dy !== 1 && !near(nx, ny))) continue; prev.set(k, key(x, y)); q.push([nx, ny]); } }
    const path = []; let k = end ? key(end[0], end[1]) : -1; while (k >= 0) { path.unshift({ x: (k % L.w) * TILE + 4, y: Math.floor(k / L.w) * TILE + 4 }); k = prev.get(k); }
    if (!path.length && !ventOnly) { this.prey = null; return this.findWay(true); }   // nobody reachable: go to the vent
    if (!path.length) path.push({ x: L.vent.x * TILE + 4, y: L.vent.y * TILE });
    return path;
  }
  update(dt) {
    const L = this.level, a = this.anomaly; this.stateT += dt;
    if (this.shake > 0) this.shake -= dt; if (this.hint > 0) this.hint -= dt;
    this.fx.update(dt, this.state === 'build' ? null : L);
    if (this.state === 'build') { if (this.stateT >= this.buildEnd()) { this.state = 'play'; this.stateT = 0; if (!this.demo && this.depth === 0) this.hint = 5; } return; }
    if (this.state === 'vent') {                       // sucked into the vent, then the next dungeon is built
      a.shrinkT = Math.min(1, this.stateT / 0.7); a.x += (L.vent.x * TILE + 4 - a.x) * Math.min(1, dt * 8); a.y += ((L.vent.y + 1) * TILE - a.y) * Math.min(1, dt * 8);
      if (Math.random() < 0.6) this.fx.add(a.x + (Math.random() - 0.5) * 10, a.y, (Math.random() - 0.5) * 20, -30 - Math.random() * 30, COL.vent, 0.5, 1, -20);
      if (this.stateT > 1.0) { this.depth++; this.newLevel(false); }
      return;
    }
    a.update(dt, this, this.target());
    for (const p of L.people) p.update(dt, this);
    L.people = L.people.filter((p) => p.state !== 'eaten');
    if ((L.sparkT -= dt) <= 0) { L.sparkT = 0.25; this.fx.add(L.vent.x * TILE + 4 + (Math.random() - 0.5) * 18, (L.vent.y + 1) * TILE - 2, 0, -12 - Math.random() * 10, COL.vent, 1.2, 1, -2); }   // green sparks rise from the vent
    if (Math.abs(a.x - (L.vent.x * TILE + 4)) < 10 && Math.abs(a.y - (L.vent.y + 1) * TILE) < a.r + 6) { this.state = 'vent'; this.stateT = 0; for (const arm of a.arms) { arm.anchor = null; arm.prey = null; } }
    const tx = clamp(a.x - this.W / 2, 0, Math.max(0, L.w * TILE - this.W)), ty = clamp(a.y - this.H / 2, 0, Math.max(0, L.h * TILE - this.H));
    this.cam.x += (tx - this.cam.x) * Math.min(1, dt * 5); this.cam.y += (ty - this.cam.y) * Math.min(1, dt * 5);
  }
  text(s, x, y, c, size = 8) { const g = this.g; g.font = `bold ${size}px ui-monospace, Consolas, monospace`; g.textAlign = 'center'; g.fillStyle = COL.ink; g.fillText(s, x + 1, y + 1); g.fillStyle = c; g.fillText(s, x, y); }
  draw() {
    const g = this.g, L = this.level; g.fillStyle = COL.bg; g.fillRect(0, 0, this.W, this.H);
    if (this.state === 'build') return this.drawBuild();
    const sx = this.shake > 0 ? Math.round((Math.random() - 0.5) * 4) : 0, cx = Math.round(this.cam.x) + sx, cy = Math.round(this.cam.y);
    g.drawImage(L.picture, -cx, -cy);
    for (const p of L.people) if (p.state !== 'eaten') p.draw(g, cx, cy);
    this.anomaly.draw(g, cx, cy); this.fx.draw(g, cx, cy);
    if (this.hint > 0) { g.globalAlpha = Math.min(1, this.hint); this.text(this.T.hint, this.W / 2, 12, COL.edge, 7); g.globalAlpha = 1; }
    if (this.state === 'vent') { g.fillStyle = `rgba(5,6,10,${clamp((this.stateT - 0.4) / 0.6, 0, 1)})`; g.fillRect(0, 0, this.W, this.H); }
  }
  // The build animation, like the video: the cuts, the rooms, the corridors – then it zooms to the hatch.
  drawBuild() {
    const g = this.g, L = this.level, t = this.stateT, pw = L.w * TILE, ph = L.h * TILE;
    const s = Math.min((this.W - 10) / pw, (this.H - 24) / ph), ox = (this.W - pw * s) / 2, oy = 16 + (this.H - 20 - ph * s) / 2;
    const X = (tx) => ox + tx * TILE * s, Y = (ty) => oy + ty * TILE * s;
    const t1 = STEPS.split, t2 = t1 + STEPS.carve, t3 = t2 + STEPS.link, t4 = t3 + STEPS.show;
    if (t >= t3) {                                     // the finished dungeon, then the zoom down to the hatch
      const z = clamp((t - t4) / STEPS.zoom, 0, 1), e = z * z * (3 - 2 * z), zs = lerp(s, 1, e);
      const fx = lerp(ox, -this.cam.x, e), fy = lerp(oy, -this.cam.y, e);
      g.imageSmoothingEnabled = false; g.drawImage(L.picture, Math.round(fx), Math.round(fy), Math.round(pw * zs), Math.round(ph * zs));
      const hx = fx + (L.hatch.x * TILE + 4) * zs, hy = fy + L.hatch.y * TILE * zs; g.fillStyle = COL.vent; g.fillRect(Math.round(hx) - 2, Math.round(hy) - 1, 4, 4);   // a green dot: where you drop in
      if (z < 0.5) this.text(`${this.T.depth} ${this.depth + 1}`, this.W / 2, 11, '#ffffff', 9);
      if (e > 0.98) this.anomaly.draw(g, Math.round(this.cam.x), Math.round(this.cam.y));
      return;
    }
    g.strokeStyle = COL.edge; g.lineWidth = 1; g.strokeRect(Math.round(X(1)) + 0.5, Math.round(Y(1)) + 0.5, Math.round((L.w - 2) * TILE * s), Math.round((L.h - 2) * TILE * s));
    const n1 = L.splits.length, k1 = clamp(t / t1, 0, 1) * n1;                         // 1. the cuts appear one after another, each line growing
    g.fillStyle = 'rgba(47,214,200,0.06)'; g.fillRect(X(1), Y(1), (L.w - 2) * TILE * s, (L.h - 2) * TILE * s);
    for (let i = 0; i < Math.min(n1, Math.ceil(k1)); i++) {
      const sp = L.splits[i], f = clamp(k1 - i, 0, 1), x2 = lerp(sp.x1, sp.x2, f), y2 = lerp(sp.y1, sp.y2, f);
      g.strokeStyle = t > t1 ? 'rgba(47,214,200,0.35)' : COL.split; g.beginPath(); g.moveTo(Math.round(X(sp.x1)) + 0.5, Math.round(Y(sp.y1)) + 0.5); g.lineTo(Math.round(X(x2)) + 0.5, Math.round(Y(y2)) + 0.5); g.stroke();
      if (f < 1) { g.fillStyle = '#ffffff'; g.fillRect(Math.round(X(x2)) - 1, Math.round(Y(y2)) - 1, 2, 2); }
    }
    if (t > t1) {                                      // 2. a room is carved into every part
      const k2 = clamp((t - t1) / STEPS.carve, 0, 1) * L.rooms.length;
      L.rooms.forEach((r, i) => { if (i >= k2) return; const a = clamp(k2 - i, 0, 1);
        g.fillStyle = `rgba(16,40,52,${a})`; g.fillRect(X(r.x), Y(r.y), r.w * TILE * s, r.h * TILE * s);
        g.strokeStyle = COL.edge; g.strokeRect(Math.round(X(r.x)) + 0.5, Math.round(Y(r.y)) + 0.5, Math.round(r.w * TILE * s), Math.round(r.h * TILE * s)); });
    }
    if (t > t2) {                                      // 3. glowing corridors grow from room to room
      const k3 = clamp((t - t2) / STEPS.link, 0, 1) * L.links.length;
      L.links.forEach((p, i) => { if (i >= k3) return; const f = clamp(k3 - i, 0, 1), [a, b, c] = p;
        const l1 = Math.abs(b.x - a.x) + Math.abs(b.y - a.y), l2 = Math.abs(c.x - b.x) + Math.abs(c.y - b.y), go = f * (l1 + l2);
        const head = go <= l1 ? { x: lerp(a.x, b.x, l1 ? go / l1 : 1), y: lerp(a.y, b.y, l1 ? go / l1 : 1) } : { x: lerp(b.x, c.x, l2 ? (go - l1) / l2 : 1), y: lerp(b.y, c.y, l2 ? (go - l1) / l2 : 1) };
        g.strokeStyle = COL.link; g.lineWidth = 2; g.beginPath(); g.moveTo(X(a.x + 0.5), Y(a.y + 0.5)); if (go > l1) { g.lineTo(X(b.x + 0.5), Y(b.y + 0.5)); } g.lineTo(X(head.x + 0.5), Y(head.y + 0.5)); g.stroke(); g.lineWidth = 1;
        if (f < 1) { g.fillStyle = '#ffffff'; g.fillRect(Math.round(X(head.x + 0.5)) - 2, Math.round(Y(head.y + 0.5)) - 2, 4, 4); } });
    }
    this.text(t < t1 ? this.T.a : t < t2 ? this.T.b : this.T.c, this.W / 2, 11, COL.edge, 8);
  }
}

window.anomalyGame = new Game(document.getElementById('game'));
