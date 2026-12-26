// Pocket Solar System: what moves in the Earth's air. The game's page only; /ship.js asks for this file.
//
// Birds over the coasts. Small flocks of sea birds wheel over the real coasts by day: flat-faced, a few to a few
// dozen to a flock, at the height the ship flies low at. They veer from the ship as it comes, and are not solid.
// There are none by night, none far out to sea or deep inland, none over the ice; few, and in small flocks, on
// cold coasts.
//
// Where a flock lives is a matter of the game's own Earth (/terrain.js) and of nothing else: the globe is laid
// out in cells (CELLS to the side of each of a cube's six faces), each cell has at most one place where a flock
// might live, and it does live there only if there is both land and sea close round that place. Cells are looked
// at as the camera comes near them, a few a frame, and what was found is kept.
//
// Lightning under the thunderheads. Now and then one of the tall clouds lights from within: a soft light in the cloud
// itself, a paler one on the ground or the sea beneath it, and once in a few times a bolt from the cloud's base to
// the ground. It is rare: a storm has its spells, most are quiet at any moment, and one that is lit flashes every
// few seconds. Where the tall clouds are is /sky.js's to say (sky.storms, sky.storm). No sound.
// Nothing here can flash the screen. A flash is one rise and one slow fall (FLASH: 60 ms up, most of it gone in a
// quarter of a second, the last of it in a second and a half), it is light added to a few units of cloud and never
// to the frame, and no flash anywhere may begin within GAP (half a second) of the one before: so there are never
// more than two in any second on the whole screen. Where the visitor has asked for less motion it rises three
// times more slowly, is half as bright, has no bolt, and none begins within two seconds of the last.
//
// A volcano's glow. Some twenty real volcanoes, each where the real one is: a dull red glow at its summit by night
// and at dusk, a thin plume by day that bends onto the wind, now and then a lazy spatter of glowing bits; from orbit,
// at night, a small red point.
//
// Drifting snow and dust. Low over the snow fields and the ice, and over the deserts, the wind carries thin
// streamers along the ground: white spindrift, sand-coloured dust. They run the way the clouds' wind blows there,
// thicker where it blows harder and in the ship's wash, and catch a low sun. Only near the camera, and only low
// down: air seen moving over the ground, not a storm. Snow is where the ground's own shader draws it (permanent
// ice, or land above a snow line that falls toward the poles, as /ship.js's realShade has it; and the sea's ice,
// where /earth-life.js says there is some); dust where the land cover is desert, and a little over dry scrub.
//
// Everything here is in the planet's own axes, which turn with it. Nothing here changes the ship or the ground;
// nothing is drawn, and next to no work is done, when nothing of it is near (step says so).
//
//   earthFx.init(gl, o)   once, when the real Earth is in. Returns false if it cannot draw.
//       o.radius          the planet's radius at sea level
//       o.terrain         /terrain.js (its samplers take the planet's own axes with z turned about: see `high`)
//       o.ground          p => how far from the planet's centre the ground (or the sea) stands under the place p
//       o.sky             /sky.js's sky object
//       o.glsl            the text the ground's own shaders share: its light (daylight), its haze, its projection
//       o.program         (vs, fs, attributes) => { p, u }: /ship.js's own way of making a program of them
//       o.lightning       where a map of the real world's thunderstorms is to be had, if there is one (see setClimate)
//   earthFx.step(o)       once a frame, before anything is drawn. Returns whether there is anything to draw.
//       o.time            seconds, the game's own clock (if it runs backward, everything is forgotten)
//       o.eye             the camera, from the planet's centre
//       o.ship, o.vel     the ship, from the planet's centre, and its motion through the air
//       o.fwd             the way the camera looks
//       o.sun             toward the sun (a unit vector)
//       o.calm            true while the page's opening is on screen: nothing new of this is shown till it is over
//   earthFx.draw(gl, o, part)   part 0: after the planet's ground, before its clouds; part 1: after its clouds
//                         (what is light in or over them). Depth test on. Also needs
//       o.scene           program => it is made the one in use and told the camera, the globe and the light
//                         Expects attribute array 0 enabled and leaves it so, with 1 and 2 disabled; leaves
//                         blending off, the depth mask on and its own program in use.
//   earthFx.start(name, sun, which)   for the page's ?at=…: where to put the ship to see a thing at once (or null).
//                         Names: coast
//                                storm
//                                volcano (which: its name, as ?at=volcano&volcano=etna; see VOLCANOES)
//                                snow, dunes
//   earthFx.state()       for tests and the curious
(() => {
"use strict";
const ON = { birds: true, bolts: true };              // (each thing here: on)
const EASY = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;   // the visitor has asked for less motion
ON.volcano = true;
ON.drift = true;
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (a, b) => { let n = Math.imul(a, 374761393) + Math.imul(b, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

let gl = null, prog = null, buf = null;
let glow = null, glowBuf = null;
let dprog = null, dbuf = null;
let R = 91.67, T = null, ground = null, sky = null;
const UP_M = 20 / 6371008.8;                           // (heights, if no ground is given: as many times taller than life as /ship.js has the land)
const high = (x, y, z) => T.earth.height(x, y, -z);   // metres over the sea at the place under (x, y, z)
const cover = (x, y, z) => T.earth.cover(x, y, -z);

// ── Birds ────────────────────────────────────────────────────────────────────
const CELLS = 60;                   // cells to the side of a face: each about 2.4 units across
const SEEN = 9.5, FADE = 6.0;       // a flock is gone from sight this far from the camera; and begins to go at this
const NEAR = [0.40, 0.70];          // nearer the camera than this a bird is not drawn; and it is whole from here (the chase camera stands 0.75 behind the ship: so none is drawn whole between the two, and those round the ship are)
const SPAN = 0.056;                 // a bird's wings, tip to tip (the ship's are 0.2; a palm stands 0.3 to 0.5)
const MOST = 120;                   // at most this many birds drawn
const AHEAD = 1.4, SHY = 0.50, GIVE = 0.30;   // they veer from where the ship will be within this many seconds, if that is nearer than this, by at most this
const BIRD_V = 29 * 3, VERT = 10;  // corners at closest approach; place, normal, colour and opacity
const verts = new Float32Array((MOST * BIRD_V + 900) * VERT);   // (the birds; and after them what else is lit as they are: a volcano's plume)
const FACE = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const cellDir = (f, s, t, out) => {                  // the place at (s, t) across face f, each -1..1
  const a = Math.tan(s * 0.7853982), b = Math.tan(t * 0.7853982), l = 1 / Math.hypot(a, b, 1), n = f & 1 ? -1 : 1, k = f >> 1;
  out[k] = n * l; out[(k + 1) % 3] = a * l; out[(k + 2) % 3] = b * l;
  return out;
};
const cellOf = (x, y, z) => {                        // which cell a place is in
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z), k = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2, m = k === 0 ? x : k === 1 ? y : z, f = 2 * k + (m < 0 ? 1 : 0);
  const a = (k === 0 ? y : k === 1 ? z : x) / Math.abs(m), b = (k === 0 ? z : k === 1 ? x : y) / Math.abs(m);
  const i = Math.min(CELLS - 1, Math.floor((Math.atan(a) * 1.2732395 + 1) * 0.5 * CELLS)), j = Math.min(CELLS - 1, Math.floor((Math.atan(b) * 1.2732395 + 1) * 0.5 * CELLS));
  return (f * CELLS + j) * CELLS + i;
};
const cells = new Map();            // what each cell looked at holds: a flock's home, or null
const tmp = [0, 0, 0], tmp2 = [0, 0, 0];
// The flock that lives in a cell, if one does. A place is a coast if, of the ground close round it, some is land
// and some is sea; a flock keeps to the sea's side of it.
const warmCount = id => 7 + Math.floor(22 * hash(id, 43) * hash(id, 47));
function homeOf(id){
  const chance = hash(id, 31);
  if (chance > 0.42) return null;                     // no flock here, regardless of the coast
  const i = id % CELLS, j = Math.floor(id / CELLS) % CELLS, f = Math.floor(id / (CELLS * CELLS));
  for (let go = 0; go < 2; go++) {
    const c = cellDir(f, ((i + 0.1 + 0.8 * hash(id, 11 + go)) / CELLS) * 2 - 1, ((j + 0.1 + 0.8 * hash(id, 23 + go)) / CELLS) * 2 - 1, [0, 0, 0]);
    const e = Math.abs(c[1]) < 0.9 ? [c[2], 0, -c[0]] : [0, -c[2], c[1]], el = Math.hypot(e[0], e[1], e[2]); e[0] /= el; e[1] /= el; e[2] /= el;
    const n = [c[1] * e[2] - c[2] * e[1], c[2] * e[0] - c[0] * e[2], c[0] * e[1] - c[1] * e[0]];
    // the ground round it: at the place, and on rings half a unit and a unit out
    let land = high(c[0], c[1], c[2]) > 0 ? 1 : 0, sx = 0, sy = 0;
    for (let k = 0; k < 16; k++) {
      const a = k * 0.7853982 + (k > 7 ? 0.39 : 0), r = (k > 7 ? 1.0 : 0.5) / R, x = r * Math.cos(a), y = r * Math.sin(a);
      if (high(c[0] + e[0] * x + n[0] * y, c[1] + e[1] * x + n[1] * y, c[2] + e[2] * x + n[2] * y) > 0) land++; else { sx += x; sy += y; }
    }
    if (land < 2 || land > 13) continue;               // open sea, or inland
    const cv = cover(c[0], c[1], c[2]);
    if (cv === 1 || Math.abs(c[1]) > 0.914) continue;   // ice; or beyond 66 degrees, where the land is under snow and the sea may be frozen
    const cold = cv === 2 || cv === 3 || Math.abs(c[1]) > 0.85;   // tundra, taiga, or beyond 58 degrees: few, and few to a flock
    if (cold && chance > 0.20) continue;
    // toward the sea a little, so that the flock is over the shore and the water
    const sl = Math.hypot(sx, sy), off = sl > 1e-9 ? 0.30 / R / sl : 0;
    const d = [c[0] + (e[0] * sx + n[0] * sy) * off, c[1] + (e[1] * sx + n[1] * sy) * off, c[2] + (e[2] * sx + n[2] * sy) * off], dl = Math.hypot(d[0], d[1], d[2]);
    d[0] /= dl; d[1] /= dl; d[2] /= dl;
    if (cover(d[0], d[1], d[2]) === 1) continue;
    const wide = cold ? 0.26 + 0.14 * hash(id, 41) : 0.30 + 0.38 * hash(id, 41);
    const count = cold ? 4 + Math.floor(5 * hash(id, 43)) : warmCount(id);
    return { id, c: d, e, n, wide, count, cold, sea: Math.atan2(sy, sx), turn: hash(id, 53) < 0.5 ? -1 : 1, floor: null, birds: null, show: 0, far: 0, come: 1 };
  }
  return null;
}
// A flock's own numbers, made when it is first come near: how high the ground stands under its ring (twelve places
// round it), and each bird's way of flying.
const BN = 16;                      // numbers a bird: [how far out, where round, how fast, its own middle (2), how high, 4 of its own; then how far it has veered (3) and is veering (3)]
function wake(fl){
  // (the sea's ice is /earth-life.js's to say, where it does: no flock over it)
  const ice = typeof window !== "undefined" && window.earthLife && window.earthLife.seaIce;
  fl.icy = false;                                    // (asked each time the flock is come near: that file's picture of the ice comes a moment after the page)
  if (ice) { try { fl.icy = ice(fl.c[0], fl.c[1], -fl.c[2]) > 0.25; } catch (e) {} }
  fl.floor = new Float32Array(12);
  for (let k = 0; k < 12; k++) {
    let top = R;
    for (const r of [0.55, 1.1]) { const a = k * 0.5235988, x = r * fl.wide * Math.cos(a) / R, y = r * fl.wide * Math.sin(a) / R; tmp[0] = fl.c[0] + fl.e[0] * x + fl.n[0] * y; tmp[1] = fl.c[1] + fl.e[1] * x + fl.n[1] * y; tmp[2] = fl.c[2] + fl.e[2] * x + fl.n[2] * y; top = Math.max(top, ground(tmp)); }
    fl.floor[k] = top;
  }
  for (let k = 0; k < 12; k++) fl.floor[k] = Math.max(fl.floor[k], 0.5 * (fl.floor[(k + 11) % 12] + fl.floor[(k + 1) % 12]) - 0.02);   // (no bird is asked to climb a wall)
  const b = fl.birds = new Float32Array(fl.count * BN);
  for (let i = 0; i < fl.count; i++) {
    // Groups of four ride the same updraft. Stagger their tracks and let a change
    // from flapping to gliding travel back through the group. Each keeps its own beat.
    const q = i * BN, h = k => hash(fl.id * 64 + i, k), group = i >> 2, slot = i & 3;
    const g = k => hash(fl.id * 64 + group, 31 + k), radius = fl.wide * (0.57 + 0.49 * g(1));
    const side = (slot & 1 ? -1 : 1) * slot;
    b[q] = radius + 0.021 * side;
    b[q + 1] = 6.2832 * g(2) - fl.turn * slot * (0.18 + 0.045 / radius);
    b[q + 2] = (0.25 + 0.15 * g(3)) * b[q] / radius;
    b[q + 3] = 0.24 * fl.wide * (g(4) - 0.5); b[q + 4] = 0.24 * fl.wide * (g(5) - 0.5);
    b[q + 5] = 0.18 + 0.45 * g(6) * g(6) + 0.24 * (radius / fl.wide - 0.45) + 0.025 * side + 0.04 * h(6);
    b[q + 6] = g(7) + 0.1 * h(7); b[q + 7] = g(8) - 0.03 * slot;
    b[q + 8] = g(9) - 0.05 * slot; b[q + 9] = h(10);
  }
}
const live = [];                    // the flocks near enough to be seen
const WAIT = 8;                     // after the page's opening dive, this long before anything of this is let in, seconds
let wait = 0;
let lastT = null, lookAt = [9, 9, 9], lookT = -9, calm = 0, nBirds = 0, nNear = 0, nLit = 0, queue = [], qi = 0;   // (nLit: all the lit corners, the birds' first)
// The cells round the camera: those not yet looked at are, a few a frame; and the flocks in sight are kept in `live`.
function look(o){
  const e = o.eye, el = Math.hypot(e[0], e[1], e[2]);
  if (el - R > SEEN + 3) { live.length = 0; queue.length = 0; return; }
  const moved = Math.hypot(e[0] - lookAt[0], e[1] - lookAt[1], e[2] - lookAt[2]);
  if (moved > 0.6 || o.time - lookT > 1) {
    lookAt[0] = e[0]; lookAt[1] = e[1]; lookAt[2] = e[2]; lookT = o.time;
    const u = [e[0] / el, e[1] / el, e[2] / el], a = Math.abs(u[1]) < 0.9 ? [u[2], 0, -u[0]] : [0, -u[2], u[1]], al = Math.hypot(a[0], a[1], a[2]);
    a[0] /= al; a[1] /= al; a[2] /= al;
    const b = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]];
    live.length = 0; queue.length = 0; qi = 0;
    const reach = SEEN + 2.5, st = 1.15;
    for (let y = -reach; y <= reach; y += st) for (let x = -reach; x <= reach; x += st) {
      if (x * x + y * y > reach * reach) continue;
      const id = cellOf(u[0] * R + a[0] * x + b[0] * y, u[1] * R + a[1] * x + b[1] * y, u[2] * R + a[2] * x + b[2] * y), got = cells.get(id);
      if (!got) { if (got === undefined || got === 0) { cells.set(id, 0); queue.push(x * x + y * y, id); } }   // (not yet looked at — or it was to be, and the camera moved on first)
      else if (got.far !== lookT) { got.far = lookT; live.push(got); }
    }
    // (the nearest first)
    const order = []; for (let k = 0; k < queue.length; k += 2) order.push([queue[k], queue[k + 1]]);
    order.sort((p, q) => p[0] - q[0]); queue.length = 0; for (const [, id] of order) if (cells.get(id) === 0) { cells.set(id, -1); queue.push(id); }
    for (const id of queue) cells.set(id, 0);
  }
  for (let k = 0; k < 4 && qi < queue.length; k++, qi++) {   // (a few a frame: each is some forty looks at the ground's height)
    const id = queue[qi], fl = homeOf(id);
    cells.set(id, fl);
    if (fl) { fl.far = lookT; fl.come = 0; live.push(fl); }                 // (found this moment: it is let in over a moment, wherever it is)
  }
}
// The light, as the ground has it by how high the sun stands (/ship.js's daylight): only how much of a day it is.
const dayAt = sy => sstep(-0.07, 0.01, sy);            // birds fly from first light to last: the sun's middle a few degrees under the horizon

function birds(o, dt){
  const e = o.eye, S = o.ship, V = o.vel, t = o.time, sp2 = V[0] * V[0] + V[1] * V[1] + V[2] * V[2];
  const approach = 1 - Math.exp(-dt * 3.2), recover = 1 - Math.exp(-dt * 0.45);
  const detail = sky && sky.quality && sky.quality.level === "performance" ? 2.1 : 3.8;
  let n = 0, near = 0, count = 0;
  // nearest flocks first, so that if there are more birds than can be drawn it is the far ones that are not
  for (const fl of live) { const c = fl.c; fl.d = Math.hypot(c[0] * R - e[0], c[1] * R - e[1], c[2] * R - e[2]); }
  live.sort((p, q) => p.d - q.d);
  for (const fl of live) {
    const c = fl.c, E = fl.e, N = fl.n;
    const day = dayAt(c[0] * o.sun[0] + c[1] * o.sun[1] + c[2] * o.sun[2]);
    if (fl.come < 1) fl.come = Math.min(1, fl.come + dt * 1.5);
    const show = (1 - sstep(FADE, SEEN, fl.d - fl.wide)) * day * calm * fl.come;
    fl.show = show;
    if (show <= 0.003 || fl.icy) { if (fl.birds && fl.d > SEEN + 2) { fl.birds = null; fl.floor = null; } continue; }
    if (!fl.birds) { wake(fl); if (fl.icy) continue; }
    const b = fl.birds, fw = fl.wide;
    // the ship, as the flock has it: across it (x, y) and up (z), from its middle at the sea's height
    const sx = (S[0] - c[0] * R) * E[0] + (S[1] - c[1] * R) * E[1] + (S[2] - c[2] * R) * E[2], sy = (S[0] - c[0] * R) * N[0] + (S[1] - c[1] * R) * N[1] + (S[2] - c[2] * R) * N[2], sz = S[0] * c[0] + S[1] * c[1] + S[2] * c[2] - R;
    const vx = V[0] * E[0] + V[1] * E[1] + V[2] * E[2], vy = V[0] * N[0] + V[1] * N[1] + V[2] * N[2], vz = V[0] * c[0] + V[1] * c[1] + V[2] * c[2];
    const threat = Math.hypot(sx, sy) < fw * 1.5 + SHY + AHEAD * Math.sqrt(sp2) + 0.5 && sz < 3;
    for (let i = 0; i < fl.count; i++) {
      if (count >= MOST) break;
      const q = i * BN, r0 = b[q], w = fl.turn * b[q + 2] / r0, th = b[q + 1] + w * t;
      // its round: a ring about its own middle, a little wider and narrower by turns
      const sw = 0.31 * w * t + 6.2832 * b[q + 6], r = r0 * (1 + 0.16 * Math.sin(sw)), rd = r0 * 0.16 * 0.31 * w * Math.cos(sw), ct = Math.cos(th), st = Math.sin(th);
      let x = b[q + 3] + r * ct, y = b[q + 4] + r * st;
      let ux = rd * ct - r * w * st, uy = rd * st + r * w * ct, uz = 0;         // how it is going
      // how high: over the ground under its place on the ring, and rising and sinking a little as it goes
      const fa = ((Math.atan2(y, x) * 1.9098593) % 12 + 12) % 12, f0 = Math.floor(fa), ff = fa - f0, flo = fl.floor[f0 % 12] + (fl.floor[(f0 + 1) % 12] - fl.floor[f0 % 12]) * ff * ff * (3 - 2 * ff);
      const bob = 0.21 * t + 6.2832 * b[q + 7];
      let z = flo - R + b[q + 5] + 0.045 * Math.sin(bob); uz = 0.045 * 0.21 * Math.cos(bob);
      // The ship coming: where it will pass nearest this bird in the next moments, and the bird gives way from there, soon and smoothly
      let wx = 0, wy = 0, wz = 0;
      if (threat) {
        const px = x - sx, py = y - sy, pz = z - sz, tau = sp2 > 1e-6 ? Math.max(0, Math.min(AHEAD, (px * vx + py * vy + pz * vz) / sp2)) : 0;
        let ax = px - vx * tau, ay = py - vy * tau, az = pz - vz * tau; const d = Math.hypot(ax, ay, az);
        if (d < SHY) {
          if (d < 0.02) { ax = -vy; ay = vx; az = 0; }                           // (dead ahead: to one side)
          const hl = Math.hypot(ax, ay) + 1e-6, k = GIVE * sstep(SHY, 0.12, d) * (1 - 0.4 * tau / AHEAD);
          const side = Math.min(1, hl / (d + 1e-6) + 0.55), rise = Math.max(-0.5, Math.min(0.5, az / (d + 1e-6)));
          wx = ax / hl * k * side; wy = ay / hl * k * side; wz = k * rise;
        }
      }
      if (dt > 0) {
        // (in two steps, each a gentle following of the one before: so its way changes smoothly, with no start)
        const m = wx * wx + wy * wy + wz * wz, had = b[q + 13] ** 2 + b[q + 14] ** 2 + b[q + 15] ** 2, k1 = m > had ? approach : recover, k2 = approach;
        b[q + 13] += (wx - b[q + 13]) * k1; b[q + 14] += (wy - b[q + 14]) * k1; b[q + 15] += (wz - b[q + 15]) * k1;
        const gx = (b[q + 13] - b[q + 10]) * k2, gy = (b[q + 14] - b[q + 11]) * k2, gz = (b[q + 15] - b[q + 12]) * k2;
        b[q + 10] += gx; b[q + 11] += gy; b[q + 12] += gz;
        ux += gx / dt; uy += gy / dt; uz += gz / dt;
      }
      x += b[q + 10]; y += b[q + 11]; z += b[q + 12];
      // where that is, from the eye; and nothing more of a bird that is behind the camera or too near it
      const px = c[0] * (R + z) + E[0] * x + N[0] * y - e[0], py = c[1] * (R + z) + E[1] * x + N[1] * y - e[1], pz = c[2] * (R + z) + E[2] * x + N[2] * y - e[2];
      if (px * o.fwd[0] + py * o.fwd[1] + pz * o.fwd[2] < -0.2) continue;
      const far = Math.sqrt(px * px + py * py + pz * pz);
      const a = show * sstep(NEAR[0], NEAR[1], far);
      if (a <= 0.003) continue;
      const fear = Math.min(1, Math.sqrt(b[q + 13] ** 2 + b[q + 14] ** 2 + b[q + 15] ** 2) / (0.6 * GIVE));
      // its own axes: its nose along its way, level but for its climb; banked into its turn; its wings up and down as it flaps or glides
      const ul = Math.hypot(ux, uy) + 1e-6, climb = Math.max(-0.5, Math.min(0.5, uz / ul));
      const fx = ux / ul, fy = uy / ul, rx = fy, ry = -fx;                      // (its right, level)
      const bank = -fl.turn * Math.atan(b[q + 2] * b[q + 2] / r0 / 0.42) * (1 - 0.6 * fear);   // (the wing on the inside of its round is the lower)
      const cb = Math.cos(bank), sb = Math.sin(bank);
      // (flapping comes in spells, between glides; a bird giving way to the ship flaps the whole time)
      const spell = Math.max(sstep(0.35, 0.75, Math.sin(0.83 * t + 6.2832 * b[q + 8]) + 0.5 * Math.sin(0.31 * t + 9 * b[q + 9])), fear);
      const phase = (19 + 5 * b[q + 9]) * t + 6.2832 * b[q + 8], beat = Math.sin(phase), lag = Math.sin(phase - 0.9);
      const inner = 0.22 + spell * 0.64 * beat, outer = -0.36 + spell * 0.41 * lag;
      const size = SPAN * (0.94 + 0.12 * b[q + 9]) * (1 + 0.10 * far);
      // in the flock's axes: nose F, right Rt, top Tp
      const F0 = fx, F1 = fy, F2 = climb, R0 = rx * cb, R1 = ry * cb, R2 = -sb, T0 = rx * sb - climb * fx * cb, T1 = ry * sb - climb * fy * cb, T2 = cb;
      const ci = Math.cos(inner), si = Math.sin(inner), co = Math.cos(inner + outer), so = Math.sin(inner + outer);
      // Rotate the three axes to the planet once for the whole bird.
      const hx = E[0] * F0 + N[0] * F1 + c[0] * F2, hy = E[1] * F0 + N[1] * F1 + c[1] * F2, hz = E[2] * F0 + N[2] * F1 + c[2] * F2;
      const dx = E[0] * R0 + N[0] * R1 + c[0] * R2, dy = E[1] * R0 + N[1] * R1 + c[1] * R2, dz = E[2] * R0 + N[2] * R1 + c[2] * R2;
      const tx = E[0] * T0 + N[0] * T1 + c[0] * T2, ty = E[1] * T0 + N[1] * T1 + c[1] * T2, tz = E[2] * T0 + N[2] * T1 + c[2] * T2;
      const pt = (f, rr, tt, out) => {
        out[0] = px + (hx * f + dx * rr + tx * tt) * size;
        out[1] = py + (hy * f + dy * rr + ty * tt) * size;
        out[2] = pz + (hz * f + dz * rr + tz * tt) * size;
      };
      const tri = (A, B, C, cr, cg, cb2) => {
        let nx = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), ny = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), nz = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
        const nl = (nx * tx + ny * ty + nz * tz < 0 ? -1 : 1) / (Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12); nx *= nl; ny *= nl; nz *= nl;
        for (let j = 0; j < 3; j++) { const P = j === 0 ? A : j === 1 ? B : C; verts[n] = P[0]; verts[n + 1] = P[1]; verts[n + 2] = P[2]; verts[n + 3] = nx; verts[n + 4] = ny; verts[n + 5] = nz; verts[n + 6] = cr; verts[n + 7] = cg; verts[n + 8] = cb2; verts[n + 9] = a; n += VERT; }
      };
      const close = far < detail, grey = 0.51 + 0.17 * b[q + 9];
      pt(close ? 0.205 : 0.26, 0, 0.046, P0); pt(close ? -0.16 : -0.27, 0, 0, P1);
      pt(0.012, -0.049, 0, P2); pt(0.012, 0.049, 0, P3); pt(0.067, 0, -0.054, P4);
      if (close) {
        // Breast, grey mantle, keel, head and a short amber bill.
        pt(-0.021, 0, 0.039, P5);
        tri(P0,P2,P5,0.95,0.96,0.94); tri(P0,P5,P3,0.95,0.96,0.94);
        tri(P2,P5,P1,grey,grey+0.04,grey+0.11); tri(P5,P3,P1,grey,grey+0.04,grey+0.11);
        tri(P0,P2,P4,0.95,0.95,0.91); tri(P0,P4,P3,0.95,0.95,0.91);
        tri(P2,P1,P4,0.84,0.87,0.89); tri(P4,P1,P3,0.84,0.87,0.89);
        pt(0.19,-0.024,0.004,P6); pt(0.19,0.024,0.004,P7); pt(0.28,0,0.011,P8);
        tri(P6,P0,P4,0.98,0.97,0.92); tri(P4,P0,P7,0.98,0.97,0.92);
        tri(P6,P0,P8,0.98,0.56,0.08); tri(P0,P7,P8,0.98,0.56,0.08);
        const spread = 0.053 + 0.043 * spell;
        pt(-0.245,-spread,-0.009,P5); pt(-0.245,spread,-0.009,P6); pt(-0.28,0,-0.018,P7);
        pt(-0.095,-0.024,-0.002,P2); pt(-0.095,0.024,-0.002,P3);
        tri(P2,P5,P7,0.81,0.85,0.87); tri(P2,P7,P3,0.89,0.92,0.94); tri(P3,P7,P6,0.81,0.85,0.87);
      } else {
        tri(P0,P2,P3,0.94,0.95,0.91); tri(P2,P1,P3,0.73,0.78,0.83); tri(P0,P1,P4,0.90,0.91,0.89);
      }
      // Swept tips flex behind the wrist. Fold back the outer primaries on the upstroke.
      const wrist = 0.03 + 0.23 * ci, lift = 0.23 * si, sweep = 0.044 * spell * Math.max(0, beat - lag);
      for (let sg = -1; sg <= 1; sg += 2) {
        pt(0.091, sg * 0.026, 0.014, P5); pt(-0.106, sg * 0.02, 0.007, P6);
        pt(0.104, sg * wrist, lift, P7); pt(-0.115 - sweep, sg * (wrist + 0.24 * co), lift + 0.24 * so, P8);
        tri(P5,P6,P7,grey+0.08,grey+0.12,grey+0.18);
        if (far > 5.5) { tri(P7,P6,P8,0.24,0.28,0.36); continue; }
        pt(0.035 - sweep, sg * (wrist + 0.13 * co), lift + 0.13 * so, P1);
        if (!close) { tri(P7,P6,P1,grey,grey+0.05,grey+0.13); tri(P1,P6,P8,0.18,0.22,0.29); continue; }
        pt(-0.061, sg * wrist, lift - 0.012, P0);
        pt(-0.104 - sweep, sg * (wrist + 0.10 * co), lift + 0.10 * so - 0.009, P2);
        pt(-0.153 - sweep, sg * (wrist + 0.175 * co), lift + 0.175 * so - 0.009, P3);
        pt(-0.114 - sweep, sg * (wrist + 0.17 * co), lift + 0.17 * so - 0.004, P4);
        tri(P7,P6,P0,0.74,0.79,0.85); tri(P7,P0,P1,grey,grey+0.05,grey+0.13);
        tri(P1,P0,P2,0.31,0.37,0.45); tri(P1,P2,P8,0.055,0.075,0.105);
        tri(P2,P4,P8,0.075,0.095,0.13); tri(P2,P3,P4,0.13,0.16,0.21);
      }
      count++; if (far < 3) near = n;
    }
  }
  nBirds = count; nLit = n / VERT; nNear = near / VERT;
  return n;
}
const P0 = [0, 0, 0], P1 = [0, 0, 0], P2 = [0, 0, 0], P3 = [0, 0, 0], P4 = [0, 0, 0], P5 = [0, 0, 0], P6 = [0, 0, 0], P7 = [0, 0, 0], P8 = [0, 0, 0];

// ── Light ────────────────────────────────────────────────────────────────────
// What is only light — a flash in a cloud, a glow on a summit — is added to the picture, not laid over it.
const LV = 7, lowV = new Float32Array(2600 * LV), highV = new Float32Array(1400 * LV);   // the light's own corners — place (from the eye), colour, and how much — under the clouds (drawn in part 0), and in or over them (part 1)
let nLow = 0, nHigh = 0;            // how many of each
// Light, as corners for the picture: `putLow` puts one under the clouds (drawn in part 0), `putHigh` one in or over them (part 1).
const FAR_OFF = [300, 520];         // from further off than this (the Moon is some 320 away) the lights of this file — a volcano's point, a storm's flicker — fade; and by the second they are gone, and nothing is drawn
const putLow = (x, y, z, c, a) => { if (nLow * LV + LV > lowV.length) return; const n = nLow++ * LV; lowV[n] = x; lowV[n + 1] = y; lowV[n + 2] = z; lowV[n + 3] = c[0]; lowV[n + 4] = c[1]; lowV[n + 5] = c[2]; lowV[n + 6] = a; };
const putHigh = (x, y, z, c, a) => { if (nHigh * LV + LV > highV.length) return; const n = nHigh++ * LV; highV[n] = x; highV[n + 1] = y; highV[n + 2] = z; highV[n + 3] = c[0]; highV[n + 4] = c[1]; highV[n + 5] = c[2]; highV[n + 6] = a; };
// A soft round light facing the eye, at a place given from the eye: brightest in its middle (a), gone at its edge (r). m: any way that is not the way to it.
function disc(put, x, y, z, r, c, a, m, c2){
  const d = Math.hypot(x, y, z);
  if (d < 1e-6) return;
  let rx = y * m[2] - z * m[1], ry = z * m[0] - x * m[2], rz = x * m[1] - y * m[0]; const rl = Math.hypot(rx, ry, rz) + 1e-9; rx /= rl; ry /= rl; rz /= rl;
  const ux = (ry * z - rz * y) / d, uy = (rz * x - rx * z) / d, uz = (rx * y - ry * x) / d, e = c2 || c;
  for (let j = 0; j < 8; j++) {
    const c0 = Math.cos(j * 0.7853982), s0 = Math.sin(j * 0.7853982), c1 = Math.cos((j + 1) * 0.7853982), s1 = Math.sin((j + 1) * 0.7853982);
    const i0x = (rx * c0 + ux * s0) * r, i0y = (ry * c0 + uy * s0) * r, i0z = (rz * c0 + uz * s0) * r, i1x = (rx * c1 + ux * s1) * r, i1y = (ry * c1 + uy * s1) * r, i1z = (rz * c1 + uz * s1) * r;
    put(x, y, z, c, a); put(x + 0.45 * i0x, y + 0.45 * i0y, z + 0.45 * i0z, e, 0.42 * a); put(x + 0.45 * i1x, y + 0.45 * i1y, z + 0.45 * i1z, e, 0.42 * a);
    put(x + 0.45 * i0x, y + 0.45 * i0y, z + 0.45 * i0z, e, 0.42 * a); put(x + i0x, y + i0y, z + i0z, e, 0); put(x + 0.45 * i1x, y + 0.45 * i1y, z + 0.45 * i1z, e, 0.42 * a);
    put(x + 0.45 * i1x, y + 0.45 * i1y, z + 0.45 * i1z, e, 0.42 * a); put(x + i0x, y + i0y, z + i0z, e, 0); put(x + i1x, y + i1y, z + i1z, e, 0);
  }
}
// How much of a light at p comes through the air to the eye e (both from the planet's centre): as the ground's own haze has it (/ship.js's haze).
const AIR_H = 4.4;
function through(p, e){
  const d = Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]), hp = Math.max(Math.hypot(p[0], p[1], p[2]) - R, 0), he = Math.max(Math.hypot(e[0], e[1], e[2]) - R, 0), dh = (he - hp) / AIR_H;
  const mean = Math.abs(dh) < 0.02 ? Math.exp(-hp / AIR_H) : (Math.exp(-hp / AIR_H) - Math.exp(-he / AIR_H)) / dh;
  return Math.exp(-Math.pow(d * mean / 40, 1.8));
}
// A small round light: eight corners round a middle.
function disc8(put, x, y, z, r, c, a, m){
  const d = Math.hypot(x, y, z);
  if (d < 1e-6) return;
  let rx = y * m[2] - z * m[1], ry = z * m[0] - x * m[2], rz = x * m[1] - y * m[0]; const rl = Math.hypot(rx, ry, rz) + 1e-9; rx /= rl; ry /= rl; rz /= rl;
  const ux = (ry * z - rz * y) / d, uy = (rz * x - rx * z) / d, uz = (rx * y - ry * x) / d;
  for (let j = 0; j < 8; j++) {
    const c0 = Math.cos(j * 0.7853982) * r, s0 = Math.sin(j * 0.7853982) * r, c1 = Math.cos((j + 1) * 0.7853982) * r, s1 = Math.sin((j + 1) * 0.7853982) * r;
    put(x, y, z, c, a); put(x + rx * c0 + ux * s0, y + ry * c0 + uy * s0, z + rz * c0 + uz * s0, c, 0); put(x + rx * c1 + ux * s1, y + ry * c1 + uy * s1, z + rz * c1 + uz * s1, c, 0);
  }
}

// ── Lightning ────────────────────────────────────────────────────────────────
const GAP = EASY ? 2.0 : 0.5;       // no flash begins sooner than this after the one before, anywhere
const FLASH = EASY ? [0.20, 0.5] : [0.06, 1.0];   // a flash: how long it takes to come up, seconds; and how bright it is
const SLOT = 0.5;                   // storms are asked whether they flash once in each stretch of this long
const SPELL = 40;                   // a storm is lit or quiet for spells of about this long
const BOLT_FAR = 60;                // no bolt is drawn from further off than this
let stormList = null, asked = false, slotNow = -1, lastFlash = -1e9, forced = -1, forcedTill = -1, forcedAt = null, forcedFrom = -1e9, forcedDone = 0, listT = -1e9, listAsked = false;
let boltOdds = 0.28;                // how many flashes in one, near enough to show it, have a bolt (a test may ask for all)
const flashes = [], flashLog = [];  // those alight now (two at the most); and when each of the last few hundred began
const up3 = (t, rise) => { const x = Math.max(0, Math.min(1, t / rise)); return x * x * (3 - 2 * x); };
// A flash's light, by how long it has been: up, and at once falling, quickly and then slowly. One peak, no flicker.
const flashAt = t => t <= 0 ? 0 : up3(t, FLASH[0]) * (t < FLASH[0] ? 1 : 0.72 * Math.exp(-(t - FLASH[0]) / 0.11) + 0.28 * Math.exp(-(t - FLASH[0]) / 0.42));
const boltAt = t => t <= 0 ? 0 : up3(t, 0.03) * Math.exp(-Math.max(t - 0.03, 0) / 0.075);
// The clouds' own frame is the planet's turned by the wind (sky.wind, by columns: the planet's axes to the clouds'). Back again:
const fromCloud = (q, out) => { const w = sky.wind; out[0] = w[0] * q[0] + w[1] * q[1] + w[2] * q[2]; out[1] = w[3] * q[0] + w[4] * q[1] + w[5] * q[2]; out[2] = w[6] * q[0] + w[7] * q[1] + w[8] * q[2]; return out; };
// Where the thunderheads are: /sky.js's own list of them where it has one (sky.storms: each a place in the clouds'
// frame, a size and a top). Where it has not (an older sky), what stands well above the cloud deck is found here in the
// same way: 6000 places spread evenly over the globe, the densest kept, one to every 8 degrees. Done once, between frames.
// The sky's weather may change (cloud growing over wet land and failing over dry): so its list is asked for again
// every 20 seconds, between frames. A storm is known by where it is in the clouds' frame (its key), not by its place
// in the list: so one that is still there keeps its spells, lit and quiet, when the list is made again.
const keyOf = at => (Math.floor((at[0] + 1) * 40) * 97 + Math.floor((at[1] + 1) * 40)) * 97 + Math.floor((at[2] + 1) * 40);
function findStorms(again){
  if ((stormList && !again) || !sky || !sky.wind || !sky.density) return;
  if (sky.storms) {
    stormList = sky.storms().map(s => ({ at: s.at, size: s.size, top: s.top, key: keyOf(s.at) }));
    if (forcedAt) { forced = -1; let best = 0.9994; stormList.forEach((s, i) => { const d = s.at[0] * forcedAt[0] + s.at[1] * forcedAt[1] + s.at[2] * forcedAt[2]; if (d > best) { best = d; forced = i; } }); }   // (the storm made to light: the one still within two degrees of where it was)
    return;
  }
  const N = 6000, found = [], q = [0, 0, 0], p = [0, 0, 0], r = sky.radius - sky.sea + sky.layer.top + 1.7;
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * i + 1) / N, rr = Math.sqrt(1 - y * y), a = i * 2.399963229728653;
    q[0] = rr * Math.cos(a); q[1] = y; q[2] = rr * Math.sin(a); fromCloud(q, p);
    const d = sky.density(p[0] * r, p[1] * r, p[2] * r);
    if (d > 0.3) found.push({ at: q.slice(), size: Math.min(1, d * 1.4), top: sky.layer.peak - 0.4, key: i });
  }
  found.sort((u, v) => v.size - u.size);
  stormList = [];
  for (const f of found) if (!stormList.some(g => g.at[0] * f.at[0] + g.at[1] * f.at[1] + g.at[2] * f.at[2] > 0.9903)) stormList.push(f);
}
// How much of a thunderhead stands over a place (the planet's axes), 0..1; leaves in stormAt.base and stormAt.top how far from the planet's centre its cloud runs.
function stormAt(p){
  const sea = sky.sea, R0 = sky.radius;
  if (sky.storm) { const v = sky.storm(p[0], p[1], p[2]); stormAt.base = R0 - sea + sky.storm.base; stormAt.top = R0 - sea + sky.storm.top; return v; }
  const l = Math.hypot(p[0], p[1], p[2]), r = (R0 - sea + sky.layer.top + 1.7) / l;
  stormAt.base = R0 - sea + sky.layer.base; stormAt.top = R0 - sea + sky.layer.peak - 0.4;
  return sky.density(p[0] * r, p[1] * r, p[2] * r) > 0.2 ? 1 : 0;
}
// A flash begins in storm i: where in the cloud its light is, what cloud there is round it to be lit, the ground under it, and now and then a bolt.
const fq = [0, 0, 0], fp = [0, 0, 0];
function strike(i, t, eye, far, bolts){
  const st = stormList[i], n = Math.floor(t * 8), h = k => hash(i * 977 + n, k), c = fromCloud(st.at, [0, 0, 0]);
  const e = Math.abs(c[1]) < 0.9 ? [c[2], 0, -c[0]] : [0, -c[2], c[1]], el = Math.hypot(e[0], e[1], e[2]); e[0] /= el; e[1] /= el; e[2] /= el;
  const nn = [c[1] * e[2] - c[2] * e[1], c[2] * e[0] - c[0] * e[2], c[0] * e[1] - c[1] * e[0]];
  // its middle: somewhere in the storm's own tall cloud (a few tries, else the storm's middle)
  let m = c, size = stormAt(c), base = stormAt.base, top = stormAt.top;
  for (let go = 0; go < 4; go++) {
    const a = 6.2832 * h(10 + go), r = 1.6 * Math.sqrt(h(20 + go)) / R, q = [c[0] + (e[0] * Math.cos(a) + nn[0] * Math.sin(a)) * r, c[1] + (e[1] * Math.cos(a) + nn[1] * Math.sin(a)) * r, c[2] + (e[2] * Math.cos(a) + nn[2] * Math.sin(a)) * r];
    const v = stormAt(q); if (v > 0.3) { const l = Math.hypot(q[0], q[1], q[2]); m = q.map(x => x / l); size = v; base = stormAt.base; top = stormAt.top; break; }
  }
  if (size <= (sky.storm ? 0.3 : 0.05)) return null;   // (no tall cloud there after all: the storm is over, or was never there)
  const mid = base + (0.30 + 0.35 * h(3)) * (top - base);
  const fl = { i, t0: t, at: m, r: mid, size, blobs: [], ring: null, bolt: null, far };
  // the cloud round it: places within a couple of units where there is cloud, each lit by how much there is and how near
  for (let k = 0; k < 14 && fl.blobs.length < 6; k++) {
    const a = 6.2832 * h(30 + k), rr = (k ? 1.5 * Math.sqrt(h(50 + k)) : 0), hh = k ? base + 0.2 + h(70 + k) * (top - base - 0.3) : mid;
    const q = [m[0] * hh + (e[0] * Math.cos(a) + nn[0] * Math.sin(a)) * rr, m[1] * hh + (e[1] * Math.cos(a) + nn[1] * Math.sin(a)) * rr, m[2] * hh + (e[2] * Math.cos(a) + nn[2] * Math.sin(a)) * rr];
    const d = sky.density(q[0], q[1], q[2]);
    if (d > 0.05) fl.blobs.push([q[0], q[1], q[2], Math.min(1, 0.35 + d) * (1 - 0.45 * rr / 1.5), 1.0 + 0.5 * h(90 + k)]);
  }
  if (!fl.blobs.length) return null;
  // (kept in the clouds' frame, as the storm is: the wind carries the cloud, and its light with it)
  const w = sky.wind; for (const b of fl.blobs) { const x = w[0] * b[0] + w[3] * b[1] + w[6] * b[2], y = w[1] * b[0] + w[4] * b[1] + w[7] * b[2], z = w[2] * b[0] + w[5] * b[1] + w[8] * b[2]; b[0] = x; b[1] = y; b[2] = z; }
  // the ground beneath: three rings of places round the point under it, each at the ground's own height (as a height over the sea: far off the ground is drawn lower)
  fl.ring = new Float32Array(37 * 4);
  for (let k = 0; k < 37; k++) {
    const ring = k ? 1 + Math.floor((k - 1) / 12) : 0, a = ((k - 1) % 12) * 0.5235988 + ring * 0.26, rr = [0, 1.1, 2.4, 4.0][ring] / R;
    fq[0] = m[0] + (e[0] * Math.cos(a) + nn[0] * Math.sin(a)) * rr; fq[1] = m[1] + (e[1] * Math.cos(a) + nn[1] * Math.sin(a)) * rr; fq[2] = m[2] + (e[2] * Math.cos(a) + nn[2] * Math.sin(a)) * rr;
    const l = Math.hypot(fq[0], fq[1], fq[2]); fq[0] /= l; fq[1] /= l; fq[2] /= l;
    fl.ring[k * 4] = fq[0]; fl.ring[k * 4 + 1] = fq[1]; fl.ring[k * 4 + 2] = fq[2]; fl.ring[k * 4 + 3] = ground(fq) - R;
  }
  // a bolt, about one time in four where it is near enough to be seen as one: a crooked line from the cloud's base to the ground, with a branch
  if (!EASY && far < BOLT_FAR && h(5) < (bolts === undefined ? boltOdds : bolts)) {
    const a = 6.2832 * h(6), off = (0.3 + 1.0 * h(7)) / R, foot = [m[0] + (e[0] * Math.cos(a) + nn[0] * Math.sin(a)) * off, m[1] + (e[1] * Math.cos(a) + nn[1] * Math.sin(a)) * off, m[2] + (e[2] * Math.cos(a) + nn[2] * Math.sin(a)) * off];
    const fl2 = Math.hypot(foot[0], foot[1], foot[2]); foot[0] /= fl2; foot[1] /= fl2; foot[2] /= fl2;
    const g = ground(foot) + 0.01, t0 = base + 0.25, K = 9, pts = [], fork = [];
    // (never close by: none comes down within four units of the camera, where it would be a bright bar across the picture)
    const ex = eye[0], ey = eye[1], ez = eye[2], el2 = Math.hypot(ex, ey, ez), side = Math.hypot(foot[0] * el2 - ex, foot[1] * el2 - ey, foot[2] * el2 - ez);
    if (side >= 4) {
    for (let k = 0; k <= K; k++) {
      const u = k / K, jig = k && k < K ? 0.34 * (1 - 0.5 * u) : 0, r = t0 + (g - t0) * u;
      const dx = jig * (h(100 + k) - 0.5) / R * 2, dy = jig * (h(120 + k) - 0.5) / R * 2;
      pts.push([(m[0] + (foot[0] - m[0]) * u + e[0] * dx + nn[0] * dy) * r, (m[1] + (foot[1] - m[1]) * u + e[1] * dx + nn[1] * dy) * r, (m[2] + (foot[2] - m[2]) * u + e[2] * dx + nn[2] * dy) * r]);
    }
    const k0 = 2 + Math.floor(3 * h(8)), fa = 6.2832 * h(9);
    for (let k = 0; k <= 4; k++) { const b = pts[k0], u = k / 4, out = 0.9 * u, dn = 1.5 * u; fork.push([b[0] + (e[0] * Math.cos(fa) + nn[0] * Math.sin(fa)) * out + (e[0] * (h(140 + k) - 0.5) + nn[0] * (h(150 + k) - 0.5)) * 0.25 * (k ? 1 : 0) - m[0] * dn, b[1] + (e[1] * Math.cos(fa) + nn[1] * Math.sin(fa)) * out + (e[1] * (h(140 + k) - 0.5) + nn[1] * (h(150 + k) - 0.5)) * 0.25 * (k ? 1 : 0) - m[1] * dn, b[2] + (e[2] * Math.cos(fa) + nn[2] * Math.sin(fa)) * out + (e[2] * (h(140 + k) - 0.5) + nn[2] * (h(150 + k) - 0.5)) * 0.25 * (k ? 1 : 0) - m[2] * dn]); }
    // A second scale of smaller bends breaks up the long straight sections.
    // Sample it once so the whole bolt holds still as its light fades.
    const bends = (line, seed, width) => {
      const out = [line[0]];
      for (let j = 1; j < line.length; j++) {
        const a = line[j - 1], b = line[j], f = 0.33 + 0.34 * h(seed + j);
        const dx = width * (h(seed + 10 + j) - 0.5), dy = width * (h(seed + 20 + j) - 0.5);
        out.push([0, 1, 2].map(k => a[k] + (b[k] - a[k]) * f + e[k] * dx + nn[k] * dy), b);
      }
      return out;
    };
    fl.bolt = [bends(pts, 180, 0.23), bends(fork, 210, 0.14)];
    }
  }
  return fl;
}
// Where thunderstorms really are, if the page has a map of it (o.lightning, or earthFx.climate): /terrain/lightning.bin,
// the whole year's mean lightning flash rate from NASA's LIS/OTD climatology (Cecil, D. J., LIS/OTD 0.5 Degree High
// Resolution Full Climatology (HRFC), V2.3.2015, NASA Global Hydrometeorology Resource Center DAAC, Huntsville,
// Alabama, U.S.A., doi:10.5067/LIS/LIS-OTD/DATA302; openly shared, without restriction), reduced
// to one byte for each cell of a grid of latitude and longitude 90 by 45, four degrees a cell: the first row the
// northernmost, the first column at 180 degrees west, running east; each byte a level, 0 for under 0.13 flashes
// a square kilometre a year, five levels to each ten times more, 14 the most there is (the Congo). With it a storm
// flashes twice as often at 14, as often as without at 10, an eighth as often at 0; without it every thunderhead is alike.
let climate = null;
function setClimate(bytes){
  const n = bytes ? bytes.length : 0, w = Math.round(Math.sqrt(2 * n));
  if (!n || w * (w >> 1) !== n) return false;
  climate = { w, h: w >> 1, d: bytes };
  return true;
}
function strikes(p){
  if (!climate) return 1;
  const l = Math.hypot(p[0], p[1], p[2]), lat = Math.asin(p[1] / l), lon = Math.atan2(p[2], p[0]);
  const i = Math.min(climate.w - 1, Math.floor((lon + Math.PI) / 6.2831853 * climate.w)), j = Math.min(climate.h - 1, Math.max(0, Math.floor((1.5707963 - lat) / Math.PI * climate.h)));
  const level = Math.min(14, climate.d[j * climate.w + i]) / 14;   // (as baked nothing is above 14)
  return 0.12 + 1.9 * level * level;
}
// Which storms flash, and when. Once in each SLOT every storm that can be seen, and is in one of its lit spells, is
// asked; of those that say yes the nearest begins a flash — if GAP has gone by since the last one began anywhere.
function storms(o){
  const t = o.time;
  for (let k = flashes.length - 1; k >= 0; k--) if (t - flashes[k].t0 > 1.9 || t < flashes[k].t0) flashes.splice(k, 1);
  if (!stormList) { if (!asked) { asked = true; listT = t; setTimeout(findStorms, 0); } return; }
  if (sky.storms && (t - listT > 20 || t < listT) && !listAsked && !flashes.length) { listAsked = true; listT = t; setTimeout(() => { listAsked = false; try { findStorms(true); } catch (e) {} }, 0); }
  const slot = Math.floor(t / SLOT);
  if (slot === slotNow) return;
  slotNow = slot;
  if (flashes.length >= 2 || t - lastFlash < GAP || calm <= 0) return;
  const e = o.eye, re = Math.hypot(e[0], e[1], e[2]), rs = R + 7, reach = Math.cos(Math.min(3.1, Math.acos(Math.min(1, R / re)) + Math.acos(R / rs)));
  const high = re - R > 30;
  if (re - R > FAR_OFF[1]) return;                      // (from far out in space, where the Earth is a small disc: none)
  if (high && hash(slot, 7) > 0.30) return;            // (from high up, where many storms are in sight at once: fewer)
  let best = -1, near = 1e9;
  const only = forced >= 0 && t < forcedTill;          // (a storm that has been made to light — the ?at=storm start — is the only one that does, meanwhile)
  for (let i = 0; i < stormList.length; i++) {
    const st = stormList[i], must = only && i === forced;
    if (only && !must) continue;
    fromCloud(st.at, fp);
    if (!must) {
      if (hash(st.key, 1000 + Math.floor(t / SPELL + 7.3 * hash(st.key, 3))) > 0.12 + 0.22 * st.size) continue;   // in a quiet spell
      if (hash(st.key, slot) > 0.11 * strikes(fp)) continue;                                                 // not this time (oftener where storms really are, where that is known)
    } else if (forcedDone ? hash(st.key, slot) > 0.25 : t - forcedFrom < 3) continue;   // (its first flash three seconds after it was asked for; then about one every two)
    if ((fp[0] * e[0] + fp[1] * e[1] + fp[2] * e[2]) / re < reach) continue;                           // over the horizon
    const dx = fp[0] * rs - e[0], dy = fp[1] * rs - e[1], dz = fp[2] * rs - e[2], d = Math.hypot(dx, dy, dz);
    if (d > 14 && (dx * o.fwd[0] + dy * o.fwd[1] + dz * o.fwd[2]) / d < 0.25) continue;                 // not in the view
    if (!must && !high && d > 26 && hash(i * 7 + 1, slot) > 0.4) continue;                               // (far off along the horizon: fewer of its flashes are let be seen)
    if (d < near) { near = d; best = i; }
  }
  if (best < 0) return;
  const shown = only && best === forced;
  const fl = strike(best, t, e, near, shown ? (forcedDone ? 0.5 : 1) : boltOdds);   // (a storm made to light is there to be looked at: its first flash has a bolt, and half of those after)
  if (!fl) return;
  if (shown) forcedDone++;
  flashes.push(fl); lastFlash = t; flashLog.push(t); if (flashLog.length > 400) flashLog.shift();
}
// What the lightning has alight.
const BLUE = [0.70, 0.80, 1.0], WHITE = [1, 1, 1];
const LP = new Float32Array(37 * 3), LA = new Float32Array(37);
const RING = (() => { const o = []; for (let j = 0; j < 12; j++) { const a1 = 1 + j, a2 = 1 + (j + 1) % 12, b1 = 13 + j, b2 = 13 + (j + 1) % 12, c1 = 25 + j, c2 = 25 + (j + 1) % 12; o.push(0, a1, a2, a1, b1, a2, a2, b1, b2, b1, c1, b2, b2, c1, c2); } return o; })();   // the ground's light: which of its 37 places make each of its faces
// Where the sky lights its own cloud from within (sky.flash, in the sky's own files: two flashes, each a place from the
// planet's centre in the planet's own axes and a strength 0..1), it is told what is alight each frame. Its light
// shows from under, from over and from low orbit: so there this file's own lights in the cloud are drawn only
// faintly (OWN[0]: a brighter heart to the sky's wide soft light; the two together are one flash, not two), and at their full strength only from far out
// (beyond OWN[1], wholly by OWN[2] units), where a thunderhead is too faint in the sky's own picture to carry it.
const OWN = [0.25, 90, 150], tell8 = [0, 0, 0];
function tellSky(t){
  const f = sky && sky.flash;
  if (!f || f.length < 8) return false;
  for (let k = 0; k < 2; k++) {
    const fl = flashes[k], o = k * 4;
    if (!fl || !ON.bolts) { f[o + 3] = 0; continue; }
    fromCloud(fl.blobs[0], tell8);                     // (a lit place in its cloud, carried on the wind with it)
    f[o] = tell8[0]; f[o + 1] = tell8[1]; f[o + 2] = tell8[2]; f[o + 3] = Math.max(0, Math.min(1, flashAt(t - fl.t0) * FLASH[1] * calm));
  }
  return true;
}
function lightUp(o){
  const skyLit = tellSky(o.time);
  if (!flashes.length) return;
  const e = o.eye, t = o.time, sun = o.sun;
  for (const fl of flashes) {
    const age = t - fl.t0, k = flashAt(age) * FLASH[1], m = fl.at;
    const night = sstep(0.16, -0.08, m[0] * sun[0] + m[1] * sun[1] + m[2] * sun[2]), seen = 0.30 + 0.70 * night;   // by day a flash is a small thing beside the sun
    // the ground under it (far off the ground is drawn lower: the same here)
    const g = fl.ring, far = Math.hypot(m[0] * R - e[0], m[1] * R - e[1], m[2] * R - e[2]), tall = 1 - sstep(46, 62, far);
    fp[0] = m[0] * R; fp[1] = m[1] * R; fp[2] = m[2] * R;
    const ga = 0.30 * k * (0.12 + 0.88 * night) * through(fp, e);
    if (ga > 0.003) {
      for (let j = 0; j < 37; j++) { const r = R + g[j * 4 + 3] * tall + 0.05; LP[j * 3] = g[j * 4] * r - e[0]; LP[j * 3 + 1] = g[j * 4 + 1] * r - e[1]; LP[j * 3 + 2] = g[j * 4 + 2] * r - e[2]; LA[j] = j === 0 ? ga : j < 13 ? 0.62 * ga : j < 25 ? 0.22 * ga : 0; }
      for (let j = 0; j < RING.length; j++) { const q = RING[j]; putLow(LP[q * 3], LP[q * 3 + 1], LP[q * 3 + 2], BLUE, LA[q]); }
    }
    // the bolt: each stretch of it a ribbon facing the eye, white in the middle of a wider pale one
    const kb = boltAt(age) * seen;
    if (fl.bolt && kb > 0.01) for (const line of fl.bolt) for (let j = 0; j + 1 < line.length; j++) {
      const a = line[j], b = line[j + 1], ax = a[0] - e[0], ay = a[1] - e[1], az = a[2] - e[2], bx = b[0] - e[0], by = b[1] - e[1], bz = b[2] - e[2];
      const sx = (by - ay) * az - (bz - az) * ay, sy = (bz - az) * ax - (bx - ax) * az, sz = (bx - ax) * ay - (by - ay) * ax, sl = Math.hypot(sx, sy, sz) + 1e-9, d = Math.hypot(ax, ay, az);
      const fork = line !== fl.bolt[0], close = sstep(1.2, 3.0, Math.min(d, Math.hypot(bx, by, bz)));
      if (close <= 0) continue;
      const u = j / (line.length - 1), v = (j + 1) / (line.length - 1);
      const from = fork ? 0.66 - 0.55 * u : 1, to = fork ? 0.66 - 0.55 * v : 1;
      for (let pass = 0; pass < 2; pass++) {
        const w = (pass ? Math.max(0.018, 0.0015 * d) : Math.max(0.10, 0.0065 * d)) / sl;
        const al = (pass ? 0.95 : 0.30) * kb * close, core = pass ? WHITE : BLUE;
        const aa = fork ? al * (1 - u) : al, ab = fork ? al * (1 - v) : al;
        for (let sg = -1; sg <= 1; sg += 2) {
          const p = sg * w * from, q = sg * w * to;
          putLow(ax, ay, az, core, aa); putLow(ax + sx * p, ay + sy * p, az + sz * p, BLUE, 0); putLow(bx + sx * q, by + sy * q, bz + sz * q, BLUE, 0);
          putLow(ax, ay, az, core, aa); putLow(bx + sx * q, by + sy * q, bz + sz * q, BLUE, 0); putLow(bx, by, bz, core, ab);
        }
      }
    }
    // the cloud: round each lit place a soft light, no wider than a fifth of the way to it
    if (k >= 0.004) for (const b of fl.blobs) {
      fromCloud(b, fp);
      const x = fp[0] - e[0], y = fp[1] - e[1], z = fp[2] - e[2], d = Math.hypot(x, y, z), a = 0.34 * k * seen * b[3] * Math.min(1, d / 2.5) * (1 - 0.45 * sstep(30, 80, d)) * (1 - sstep(FAR_OFF[0], FAR_OFF[1], d)) * (skyLit ? OWN[0] + (1 - OWN[0]) * sstep(OWN[1], OWN[2], d) : 1);   // (from far off and from orbit: fainter, a flicker)
      if (a >= 0.003) disc(putHigh, x, y, z, Math.min(b[4] * 1.25, 0.21 * d), BLUE, a, m);
    }
  }
}

// ── The wind ─────────────────────────────────────────────────────────────────
const windAxis = [0.35, 0.90, 0.26];   // the line the wind turns the clouds about (/sky.js's setWind; found afresh from sky.wind as it turns: see windNow)
let windWas = null, windT = -9;
// Which way the wind turns the air: about what line. From how sky.wind has changed over the last few seconds.
function windNow(t){
  if (!sky || !sky.wind) return;
  if (!windWas || t < windT) { windWas = Float32Array.from(sky.wind); windT = t; return; }
  if (t - windT < 3) return;
  // (now × then⁻¹ is a small turn about that line: twice its sine times the line is what is left of it less its transpose)
  const A = sky.wind, B = windWas, m = (r, c) => A[r] * B[c] + A[3 + r] * B[3 + c] + A[6 + r] * B[6 + c];
  const x = m(2, 1) - m(1, 2), y = m(0, 2) - m(2, 0), z = m(1, 0) - m(0, 1), l = Math.hypot(x, y, z);
  if (l > 1e-4) { windAxis[0] = x / l; windAxis[1] = y / l; windAxis[2] = z / l; }
  windWas.set(A); windT = t;
}
// The way the wind blows over a place (a unit vector along the ground), and leaves in windOver.speed how hard, 0..1 (none at the wind's own poles).
function windOver(p, out){
  const a = windAxis, x = -(a[1] * p[2] - a[2] * p[1]), y = -(a[2] * p[0] - a[0] * p[2]), z = -(a[0] * p[1] - a[1] * p[0]), l = Math.hypot(x, y, z), pl = Math.hypot(p[0], p[1], p[2]);
  out[0] = x / (l + 1e-9); out[1] = y / (l + 1e-9); out[2] = z / (l + 1e-9); windOver.speed = l / pl;
  return out;
}

// ── Volcanoes ────────────────────────────────────────────────────────────────
// Some twenty real ones, each where the real one is: by night and at dusk a dull red glow at its summit, by day a thin
// plume of steam that rises and bends onto the wind, and now and then a lazy spatter of glowing bits. Something to
// fly to; and from orbit, at night, a small red point (the towns' lights are a warm yellow).
// Where: latitude and longitude from Wikidata (CC0: https://www.wikidata.org/wiki/Wikidata:Licensing), as read on
// 4 December 2026; each line below ends with its item there. All have erupted in the last twenty years. Each is kept
// only if the game's own Earth has land there, and its summit is the highest ground the game has within a sixth of a unit (11 km).
const VOLCANOES = [
  ["Etna", 37.7508, 14.9932],                 // Q16990
  ["Fagradalsfjall", 63.905, -22.2725],       // Q27015522
  ["Nyiragongo", -1.5167, 29.25],             // Q214696
  ["Erta Ale", 13.603, 40.6634],              // Q903
  ["Mount Cameroon", 4.2167, 9.1725],         // Q190562
  ["Piton de la Fournaise", -21.2431, 55.7072],   // Q1049644
  ["Kilauea", 19.4211, -155.2868],            // Q188698
  ["Popocatepetl", 19.0234, -98.6234],        // Q181157
  ["Fuego", 14.4747, -90.8808],               // Q859376
  ["Nevado del Ruiz", 4.8953, -75.3225],      // Q233351
  ["Sabancaya", -15.7867, -71.8575],          // Q337974
  ["Villarrica", -39.42, -71.9392],           // Q1048225
  ["Shishaldin", 54.75, -163.9667],           // Q682455
  ["Sakurajima", 31.5806, 130.6581],          // Q128841
  ["Klyuchevskaya Sopka", 56.0667, 160.6333], // Q210252
  ["Mayon", 13.2567, 123.685],                // Q1484
  ["Merapi", -7.5414, 110.4461],              // Q134108
  ["Semeru", -8.1, 112.9167],                 // Q270158
  ["Sinabung", 3.17, 98.3919],                // Q207678
  ["Erebus", -77.5333, 167.2833],             // Q188982
];
const VOLC_SEEN = 34;               // its plume is gone from sight this far off (its glow is seen from as far as the air lets it be)
const RED = [1.0, 0.13, 0.03], EMBER = [1.0, 0.36, 0.08], HOT = [1.0, 0.62, 0.22];
const HOTN = [1.0, 0.62, 0.22];
let volcanoes = null, volcAsked = false;
function findVolcanoes(){
  if (volcanoes) return;
  volcanoes = [];
  VOLCANOES.forEach(([name, lat, lon], i) => {
    const la = lat * 0.0174532925, lo = lon * 0.0174532925, c = [Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo)];
    const e = Math.abs(c[1]) < 0.9 ? [c[2], 0, -c[0]] : [0, -c[2], c[1]], el = Math.hypot(e[0], e[1], e[2]); e[0] /= el; e[1] /= el; e[2] /= el;
    const n = [c[1] * e[2] - c[2] * e[1], c[2] * e[0] - c[0] * e[2], c[0] * e[1] - c[1] * e[0]];
    let best = c, top = ground(c), land = high(c[0], c[1], c[2]) > 0;
    for (let k = 0; k < 24; k++) {
      const a = (k % 12) * 0.5235988, r = (0.08 + 0.08 * Math.floor(k / 12)) / R, q = [c[0] + (e[0] * Math.cos(a) + n[0] * Math.sin(a)) * r, c[1] + (e[1] * Math.cos(a) + n[1] * Math.sin(a)) * r, c[2] + (e[2] * Math.cos(a) + n[2] * Math.sin(a)) * r];
      const l = Math.hypot(q[0], q[1], q[2]); q[0] /= l; q[1] /= l; q[2] /= l;
      if (high(q[0], q[1], q[2]) <= 0) continue;
      const g = ground(q); if (!land || g > top) { top = g; best = q; land = true; }
    }
    if (!land || top - R < 0.02) return;              // (the game's Earth has no land there: no volcano stands on the sea)
    volcanoes.push({ name, i, at: best, h: top - R, e, n, lat, lon });
  });
}
const vp = [0, 0, 0], vw = [0, 0, 0];
const PK = 12, PS = 8, plumeSize = (PK + 1) * PS;
const PC = new Float32Array((PK + 1) * 3), PR = new Float32Array(plumeSize * 3), PN = new Float32Array(plumeSize * 3);
const PA = new Float32Array(plumeSize), PG = new Float32Array(plumeSize), spark = [1, 0, 0];
function volcano(o){
  if (!volcanoes) { if (!volcAsked) { volcAsked = true; setTimeout(findVolcanoes, 0); } return; }
  const e = o.eye, t = o.time, sun = o.sun, re = Math.hypot(e[0], e[1], e[2]);
  for (const v of volcanoes) {
    const m = v.at, facing = (m[0] * e[0] + m[1] * e[1] + m[2] * e[2]) / re;
    if (facing < R / re - 0.02) continue;              // over the horizon
    const flat = Math.hypot(m[0] * R - e[0], m[1] * R - e[1], m[2] * R - e[2]), tall = 1 - sstep(46, 62, flat), r = R + v.h * tall;
    const x = m[0] * (r + 0.03) - e[0], y = m[1] * (r + 0.03) - e[1], z = m[2] * (r + 0.03) - e[2], d = Math.hypot(x, y, z);
    if (d > 14 && (x * o.fwd[0] + y * o.fwd[1] + z * o.fwd[2]) / d < 0.2) continue;   // behind the camera
    const sy = m[0] * sun[0] + m[1] * sun[1] + m[2] * sun[2], night = sstep(0.14, -0.10, sy), day = 1 - night;
    vp[0] = m[0] * r; vp[1] = m[1] * r; vp[2] = m[2] * r;
    const air = through(vp, e), breath = 0.86 + 0.10 * Math.sin(0.61 * t + 2.1 * v.i) + 0.04 * Math.sin(1.7 * t + v.i);
    // its glow: a hot heart, and a dull red round it; kept large enough to be a point of light from far off
    const k = (0.10 + 0.90 * night) * air * breath * calm * (1 - sstep(FAR_OFF[0], FAR_OFF[1], d));   // (and from far out in space: none)
    if (k > 0.01) {
      const fr = sstep(12, 40, d); HOTN[1] = HOT[1] + (0.30 - HOT[1]) * fr; HOTN[2] = HOT[2] + (0.07 - HOT[2]) * fr;   // (from far off its heart is redder: a red point, where a town's lights are yellow)
      disc(putLow, x, y, z, Math.max(0.060, 0.0016 * d), HOTN, Math.min(1, 1.3 * k), m, EMBER);
      disc(putLow, x, y, z, Math.max(0.45, 0.0050 * d), RED, 0.40 * k * (0.35 + 0.65 * night), m);
      // (and on the foot of its plume, from under)
      if (d < VOLC_SEEN) disc(putLow, x + m[0] * 0.22, y + m[1] * 0.22, z + m[2] * 0.22, 0.30, RED, 0.22 * k * night, m);
      // (from over the clouds: a little of it, on whatever cloud lies over it)
      const over = sstep(sky ? sky.layer.top + 1 : 7, sky ? sky.layer.peak + 4 : 14, re - R) * night * breath * calm;
      if (over > 0.02) disc(putHigh, x, y, z, Math.max(0.5, 0.0058 * d), RED, 0.22 * over, m);
    }
    if (d > VOLC_SEEN) continue;
    const near = (1 - sstep(0.6 * VOLC_SEEN, VOLC_SEEN, d)) * calm;
    windOver(m, vw);
    const blow = 0.35 + 0.65 * windOver.speed;
    // Steam rolls up from the vent and bends downwind. Density, tint and radius
    // share the same moving eddies so dark ash travels with each billow.
    const al = 1.0 * near * (0.30 + 0.70 * day);
    if (al > 0.01) {
      const ph = 2.3 * v.i;
      for (let k = 0; k <= PK; k++) {
        const sk = k / PK, wave = 10 * sk - 0.9 * t + ph;
        const rise = 0.025 + 1.15 * (1 - Math.exp(-2.2 * sk)) + 0.047 * sk * Math.sin(wave);
        const dr = 2.3 * blow * Math.pow(sk, 1.5), sway = sk * (0.083 * Math.sin(3.1 * sk - 0.23 * t + ph) + 0.039 * Math.cos(wave));
        const q = k * 3; PC[q] = m[0] * (r + rise) + vw[0] * dr + v.e[0] * sway - e[0]; PC[q + 1] = m[1] * (r + rise) + vw[1] * dr + v.e[1] * sway - e[1]; PC[q + 2] = m[2] * (r + rise) + vw[2] * dr + v.e[2] * sway - e[2];
      }
      for (let k = 0; k <= PK; k++) {
        // (a ring round the column's middle line there, square to the way it runs)
        const sk = k / PK, q = k * 3, q0 = Math.max(k - 1, 0) * 3, q1 = Math.min(k + 1, PK) * 3;
        let tx = PC[q1] - PC[q0], ty = PC[q1 + 1] - PC[q0 + 1], tz = PC[q1 + 2] - PC[q0 + 2]; const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
        let ax = ty * v.n[2] - tz * v.n[1], ay = tz * v.n[0] - tx * v.n[2], az = tx * v.n[1] - ty * v.n[0]; const aL = Math.hypot(ax, ay, az) + 1e-9; ax /= aL; ay /= aL; az /= aL;
        const bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax, r0 = 0.024 + 0.17 * Math.pow(sk, 0.85);
        const fade = al * sstep(0, 0.07, sk) * (1 - sstep(0.40, 1, sk));
        const roll = 10 * sk - 0.9 * t + ph;
        for (let j = 0; j < PS; j++) {
          const th = j * 2 * Math.PI / PS + 1.1 * sk, cj = Math.cos(th), sj = Math.sin(th), i = k * PS + j, o = i * 3;
          const eddy = 0.52 * Math.sin(roll + 2 * th) + 0.30 * Math.cos(roll * 1.8 - 3 * th) + 0.18 * Math.sin(roll);
          const rr = r0 * (1 + 0.32 * eddy);
          PN[o] = ax * cj + bx * sj; PN[o + 1] = ay * cj + by * sj; PN[o + 2] = az * cj + bz * sj;
          PR[o] = PC[q] + PN[o] * rr; PR[o + 1] = PC[q + 1] + PN[o + 1] * rr; PR[o + 2] = PC[q + 2] + PN[o + 2] * rr;
          const face = -(PN[o] * PR[o] + PN[o + 1] * PR[o + 1] + PN[o + 2] * PR[o + 2]) / (Math.hypot(PR[o], PR[o + 1], PR[o + 2]) + 1e-9);
          PA[i] = fade * (0.78 + 0.21 * eddy) * sstep(-0.07, 0.82, face);
          PG[i] = 0.60 + 0.30 * sk - 0.085 * eddy;
        }
      }
      for (let k = 0; k < PK; k++) for (let j = 0; j < PS; j++) {
        const j1 = (j + 1) % PS, a0 = (k * PS + j) * 3, a1 = (k * PS + j1) * 3, b0 = ((k + 1) * PS + j) * 3, b1 = ((k + 1) * PS + j1) * 3;
        lump(a0, a1, b1); lump(a0, b1, b0);
      }
    }
    // a spatter: now and then a handful of glowing bits thrown up from the summit, slowly, falling back and cooling
    if (d < 22) {
      const SP = 11, n0 = Math.floor(t / SP + 0.61 * v.i), t0 = (n0 - 0.61 * v.i) * SP + 2.5 * hash(v.i, n0), age = t - t0;
      if (age > 0 && age < 3.2 && hash(v.i + 50, n0) < 0.7) for (let j = 0; j < 7; j++) {
        const h1 = hash(v.i * 31 + j, n0), h2 = hash(v.i * 37 + j, n0 + 3), h3 = hash(v.i * 41 + j, n0 + 5), life = 1.8 + 1.2 * h3;
        if (age > life) continue;
        const az = 6.2832 * h1, out = (0.05 + 0.10 * h2) * age, up = (0.26 + 0.16 * h3) * age - 0.13 * age * age;
        if (up < -0.03) continue;
        const cool = 1 - age / life, a = Math.min(1, age / 0.15) * cool * (0.25 + 0.75 * night) * air * calm * (1 - sstep(14, 22, d));
        spark[1] = RED[1] + (HOT[1] - RED[1]) * cool; spark[2] = RED[2] + (HOT[2] - RED[2]) * cool * cool;
        disc8(putLow, x + m[0] * up + (v.e[0] * Math.cos(az) + v.n[0] * Math.sin(az)) * out, y + m[1] * up + (v.e[1] * Math.cos(az) + v.n[1] * Math.sin(az)) * out, z + m[2] * up + (v.e[2] * Math.cos(az) + v.n[2] * Math.sin(az)) * out,
          Math.max(0.012 + 0.008 * h2, 0.0011 * d), spark, 0.9 * a, m);
      }
    }
  }
}
// Smooth the plume's lighting across rings. A triangle with no visible steam is
// omitted before upload. The same buffer and draw call also carry the birds.
function lump(A, B, C){
  if (nLit * VERT + 3 * VERT > verts.length || !(PA[A / 3] + PA[B / 3] + PA[C / 3] > 0.002)) return;
  for (let j = 0; j < 3; j++) {
    const q = j === 0 ? A : j === 1 ? B : C, i = q / 3, grey = PG[i], n = nLit++ * VERT;
    const heat = 1 - sstep(0, 0.42, Math.floor(i / PS) / PK);
    verts[n] = PR[q]; verts[n + 1] = PR[q + 1]; verts[n + 2] = PR[q + 2];
    verts[n + 3] = PN[q]; verts[n + 4] = PN[q + 1]; verts[n + 5] = PN[q + 2];
    verts[n + 6] = grey + 0.19 * heat; verts[n + 7] = grey; verts[n + 8] = grey + 0.036 - 0.19 * heat;
    verts[n + 9] = PA[i];
  }
}

// ── Drifting snow and dust ───────────────────────────────────────────────────
// The ground is laid out in small cells (DCELLS to the side of a face: 0.6 units each); a cell has up to two
// streamers, by how much of it is snow or sand; a streamer is a thin ribbon lying along the wind just over the
// ground, its corners made once (nine looks at the ground's height) when the camera first comes near, and kept.
// What is seen of it is a streak — a pale head with a thinning tail, a third of the ribbon long — that runs down
// it with the wind, in the shader: so a frame costs the script nothing unless the camera has come over new ground.
const DCELLS = 240, D_SEEN = 5.3, D_HIGH = 3.2;   // cells to the side of a face; streamers are gone this far from the camera; and none are drawn from higher than this over the ground
const D_SEG = 8, D_V = 10, D_ONE = D_SEG * 6 * D_V;   // stretches to a streamer; numbers to a corner (a place on its middle line; the way it runs there, as long as half its width; how far along, which edge, its own number, how strong: + snow, - dust); numbers to a streamer
const D_MOST = 420, driftV = new Float32Array(D_MOST * D_ONE);
const ROUGH = [0.10, 0.035];         // a streamer is not laid where the ground rises or falls by more than the first between two of its nine places, or bends by more than the second at one
const dcells = new Map();          // a cell's streamers (a Float32Array), or null
let dAt = -1, dCount = 0, dQueue = [], dqi = 0, dDirty = false, dFade = 0, dGround = 0, dLive = [];
const dDir = (f, i, j, a, b, out) => cellDirN(DCELLS, f, i, j, a, b, out);
function cellDirN(N, f, i, j, a, b, out){
  const s = Math.tan((((i + a) / N) * 2 - 1) * 0.7853982), t = Math.tan((((j + b) / N) * 2 - 1) * 0.7853982), l = 1 / Math.hypot(s, t, 1), n = f & 1 ? -1 : 1, k = f >> 1;
  out[k] = n * l; out[(k + 1) % 3] = s * l; out[(k + 2) % 3] = t * l;
  return out;
}
function cellOfN(N, x, y, z){
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z), k = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2, m = k === 0 ? x : k === 1 ? y : z, f = 2 * k + (m < 0 ? 1 : 0);
  const a = (k === 0 ? y : k === 1 ? z : x) / Math.abs(m), b = (k === 0 ? z : k === 1 ? x : y) / Math.abs(m);
  const i = Math.min(N - 1, Math.floor((Math.atan(a) * 1.2732395 + 1) * 0.5 * N)), j = Math.min(N - 1, Math.floor((Math.atan(b) * 1.2732395 + 1) * 0.5 * N));
  return (f * N + j) * N + i;
}
// How much of the ground at a place (a unit vector) is snow or ice, and how much is sand: leaves them in loose.snow and loose.sand, 0..1.
const loose = { snow: 0, sand: 0 };
function looseAt(p){
  const m = high(p[0], p[1], p[2]); loose.snow = loose.sand = 0;
  if (m <= 0) {                                        // the sea: only its ice
    const ice = typeof window !== "undefined" && window.earthLife && window.earthLife.seaIce;
    if (ice) { try { loose.snow = sstep(0.35, 0.8, ice(p[0], p[1], -p[2])); } catch (e) {} }
    return;
  }
  const cv = cover(p[0], p[1], p[2]), w = T.earth.weights, lat = Math.abs(p[1]);
  const line = 5200 - 5600 * sstep(0.45, 0.96, lat);    // the snow line, metres: as the ground's shader has it
  loose.snow = Math.max(sstep(line - 400, line + 500, m), sstep(0.35, 0.65, w[1]));
  loose.sand = cv === 0 ? 0 : (w[9] + 0.35 * w[8]) * (1 - loose.snow);
}
const dq = [0, 0, 0], dw = [0, 0, 0], dc = [0, 0, 0];
function streamersOf(id){
  const i = id % DCELLS, j = Math.floor(id / DCELLS) % DCELLS, f = Math.floor(id / (DCELLS * DCELLS));
  dDir(f, i, j, 0.5, 0.5, dq); looseAt(dq);
  const snow = loose.snow, sand = loose.sand, much = Math.max(snow, sand);
  if (much < 0.12) return null;
  windOver(dq, dw);
  const count = Math.min(2, Math.floor(much * (0.45 + 0.85 * windOver.speed) + hash(id, 3)));
  if (!count) return null;
  const out = new Float32Array(count * D_ONE); let n = 0;
  for (let k = 0; k < count; k++) {
    const c = dDir(f, i, j, hash(id, 10 + k), hash(id, 20 + k), [0, 0, 0]);
    windOver(c, dw);
    const sx = c[1] * dw[2] - c[2] * dw[1], sy = c[2] * dw[0] - c[0] * dw[2], sz = c[0] * dw[1] - c[1] * dw[0];   // across the wind
    const L = 1.5 + 1.0 * hash(id, 30 + k), wide = 0.013 + 0.014 * hash(id, 40 + k), lift = 0.035 + 0.025 * hash(id, 50 + k), own = hash(id, 60 + k), ph = 6.2832 * hash(id, 70 + k);
    const strong = (0.55 + 0.45 * much) * (0.60 + 0.40 * windOver.speed) * (snow >= sand ? 1 : -1);
    // (both its ends must lie on the same loose ground as its cell: none runs out over grass, rock or open water)
    let off = false;
    for (let sg = -1; sg <= 1 && !off; sg += 2) {
      const al = sg * 0.5 * L / R; dc[0] = c[0] + dw[0] * al; dc[1] = c[1] + dw[1] * al; dc[2] = c[2] + dw[2] * al;
      const l = Math.hypot(dc[0], dc[1], dc[2]); dc[0] /= l; dc[1] /= l; dc[2] /= l; looseAt(dc);
      if ((snow >= sand ? loose.snow : loose.sand) < 0.12) off = true;
    }
    if (off) continue;
    let lx = 0, ly = 0, lz = 0, lw = 0, lg = 0, lg2 = 0, rough = false; const n0 = n;
    for (let q = 0; q <= D_SEG; q++) {
      const u = q / D_SEG, along = (u - 0.5) * L / R, wig = 0.10 * Math.sin(ph + 4.4 * u) / R;
      dc[0] = c[0] + dw[0] * along + sx * wig; dc[1] = c[1] + dw[1] * along + sy * wig; dc[2] = c[2] + dw[2] * along + sz * wig;
      const l = Math.hypot(dc[0], dc[1], dc[2]); dc[0] /= l; dc[1] /= l; dc[2] /= l;
      const gr = Math.max(ground(dc), R), w = wide * (0.75 + 0.5 * u), r = gr + lift + w, ax = dc[0] * r, ay = dc[1] * r, az = dc[2] * r;   // (its middle line: half its width over the ground, and a little)
      // (only over even ground: a steady slope it runs up or down — an ice cap's flank, a dune's back — but it does not climb a crag, nor bend over a crest or across a gully)
      if (q && Math.abs(gr - lg) > ROUGH[0]) rough = true;
      if (q > 1 && Math.abs(gr - 2 * lg + lg2) > ROUGH[1]) rough = true;
      lg2 = lg; lg = gr;
      if (q) {
        const u0 = (q - 1) / D_SEG;
        for (let m = 0; m < 6; m++) {
          const first = m === 0 || m === 1 || m === 3, V = m === 0 || m === 2 || m === 5 ? -1 : 1, ww = first ? lw : w;
          out[n] = first ? lx : ax; out[n + 1] = first ? ly : ay; out[n + 2] = first ? lz : az; out[n + 3] = dw[0] * ww; out[n + 4] = dw[1] * ww; out[n + 5] = dw[2] * ww;
          out[n + 6] = first ? u0 : u; out[n + 7] = V; out[n + 8] = own; out[n + 9] = strong; n += D_V;
        }
      }
      lx = ax; ly = ay; lz = az; lw = w;
    }
    if (rough) n = n0;
  }
  if (!n) return null;
  if (n < out.length) return out.slice(0, n);
  return out;
}
// The cells round the camera: new ones are made, a few a frame; and when what is near has changed, the corners of all of them are gathered again.
function drift(o){
  const e = o.eye, el = Math.hypot(e[0], e[1], e[2]);
  dCount = 0; dFade = 0;
  if (el - R > D_HIGH + 6) { dAt = -1; return; }
  const u = [e[0] / el, e[1] / el, e[2] / el], here = cellOfN(DCELLS, u[0], u[1], u[2]);
  if (here !== dAt) {
    dAt = here; dGround = ground(u);
    const a = Math.abs(u[1]) < 0.9 ? [u[2], 0, -u[0]] : [0, -u[2], u[1]], al = Math.hypot(a[0], a[1], a[2]); a[0] /= al; a[1] /= al; a[2] /= al;
    const b = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]], st = 0.42, reach = D_SEEN + 0.6, seen = new Set(), order = [];
    for (let y = -reach; y <= reach; y += st) for (let x = -reach; x <= reach; x += st) {
      if (x * x + y * y > reach * reach) continue;
      const id = cellOfN(DCELLS, u[0] * R + a[0] * x + b[0] * y, u[1] * R + a[1] * x + b[1] * y, u[2] * R + a[2] * x + b[2] * y);
      if (!seen.has(id)) { seen.add(id); order.push([x * x + y * y, id]); }
    }
    order.sort((p, q) => p[0] - q[0]);
    dLive = order.map(p => p[1]); dQueue = dLive.filter(id => !dcells.has(id)); dqi = 0; dDirty = true;
    if (dcells.size > 5000) for (const id of dcells.keys()) { if (!seen.has(id)) dcells.delete(id); if (dcells.size < 2500) break; }   // (what was made long ago and far away is let go)
  }
  for (let k = 0; k < 5 && dqi < dQueue.length; k++, dqi++) { const id = dQueue[dqi], got = streamersOf(id); dcells.set(id, got); if (got) dDirty = true; }
  dFade = (1 - sstep(0.5 * D_HIGH, D_HIGH, el - dGround)) * calm;
  if (dFade <= 0.003) return;
  if (dDirty) {
    dDirty = false; let n = 0;
    for (const id of dLive) { const got = dcells.get(id); if (got && n + got.length <= driftV.length) { driftV.set(got, n); n += got.length; } }
    dSent = n / D_V; dNew = true;
  }
  dCount = dSent;
}
let dSent = 0, dNew = false;
// A streamer's corner. Its ribbon is turned about its own line to face the eye, is never thinner than a pixel and a
// half (it is widened with distance and made the fainter for it: so it does not sparkle), is lit as the ground is
// and brighter against a low sun, and is stirred by the ship's wash; where its streak is, is worked out here, the
// streak's shape in the fragment shader.
const vsDrift = glsl => `attribute vec3 a_p, a_n; attribute vec4 a_k;
uniform float u_fade;
varying vec4 v_c; varying vec3 v_k;
` + glsl + `void main(){
  vec3 W = a_p, up = normalize(W);
  float stir = 0.0;
  for (int i = 0; i < 4; i++){ vec3 d = W - u_wake[i].xyz; stir += u_wake[i].w * exp(-dot(d, d) / 0.20); }
  stir = min(stir, 1.0);
  vec3 rel = W - u_eye;
  float d0 = length(rel), hw = length(a_n) * (1.0 + 0.9 * stir), least = 0.0030 * d0, wider = max(hw, least);
  vec3 across = cross(a_n, rel);
  float al = length(across), endOn = smoothstep(0.05, 0.25, al / (length(a_n) * d0 + 1e-6));   // (seen along its own length a ribbon is a point: it is let go)
  W += across / max(al, 1e-6) * (a_k.y * wider) + up * (0.03 * stir);
  rel = W - u_eye; float dist = length(rel);
  ${/float\s+sunLeft\s*\(\s*vec3/.test(glsl) ? "ECL = sunLeft(W);" : ""}
  daylight(up);
  float snow = step(0.0, a_k.w), strong = abs(a_k.w);
  float toSun = pow(max(dot(rel / dist, LDIR), 0.0), 3.0), lowSun = 1.0 - smoothstep(0.05, 0.45, dot(up, u_sun));
  vec3 alb = mix(vec3(0.95, 0.86, 0.70), vec3(0.96, 0.98, 1.0), snow);
  vec3 light = AMBC + SUNC * (0.80 + 0.55 * toSun * lowSun);   // (loose snow and dust are lit through: not by the slope they lie over)
  float a = u_fade * endOn * strong * mix(0.48, 0.64, snow) * (hw / wider) * (1.0 + 0.8 * stir) * (0.80 + 0.45 * toSun * lowSun) * (1.0 - smoothstep(0.55 * ${D_SEEN.toFixed(1)}, 0.92 * ${D_SEEN.toFixed(1)}, dist)) * smoothstep(0.45, 1.5, dist);
  v_c = vec4(haze(show(alb * light), W, rel), min(a, 0.8));
  v_k = vec3(a_k.x, a_k.y, 1.44 * fract(u_time * (0.15 + 0.07 * a_k.z) + 7.0 * a_k.z));   // (each at its own steady pace: the streak's head goes down its ribbon, and off its end, in five to seven seconds)
  gl_Position = project(rel * u_cam);
}`;
const FS_DRIFT = `precision mediump float; varying vec4 v_c; varying vec3 v_k;
void main(){
  float t = (v_k.z - v_k.x) / 0.42;                                           // how far behind the streak's head, in streaks
  float along = smoothstep(0.0, 0.14, t) * pow(max(1.0 - t, 0.0), 1.4);         // a soft head, a long thinning tail
  float across = clamp(1.0 - abs(v_k.y) / (0.30 + 0.70 * clamp(1.0 - t, 0.0, 1.0)), 0.0, 1.0);   // (the tail is the narrower)
  float ends = smoothstep(0.0, 0.10, v_k.x) * (1.0 - smoothstep(0.86, 1.0, v_k.x));
  gl_FragColor = vec4(v_c.rgb, v_c.a * along * across * ends);
}`;

// ── The light, and the drawing ──────────────────────────────────────────────
// Places come from the eye, in the planet's axes. The light on a face is the ground's own: /ship.js hands over the
// text of what its ground's shaders share (o.glsl: daylight, haze, and in an eclipse the Moon's shadow) and sets
// what that needs each frame (o.scene), so there is one copy of it. A face is flat, and seen from under it is
// paler than from over it, as a gull is.
const vsOf = glsl => `attribute vec3 a_p, a_n; attribute vec4 a_c;
varying vec4 v_c;
` + glsl + `void main(){
  vec3 W = u_eye + a_p, up = normalize(W), n = a_n;
  float under = step(0.0, dot(n, a_p));
  n *= 1.0 - 2.0 * under;
  ${/float\s+sunLeft\s*\(\s*vec3/.test(glsl) ? "ECL = sunLeft(W);" : ""}
  daylight(up);
  vec3 light = AMBC * (0.75 + 0.25 * dot(n, up)) + SUNC * (0.22 + 0.9 * max(dot(n, LDIR), 0.0));
  // Pale underwings keep the dark primary feathers and the warm bill distinct.
  float pale = 0.75 * under * smoothstep(0.12, 0.56, a_c.b);
  v_c = vec4(haze(show(mix(a_c.rgb, vec3(0.90, 0.91, 0.89), pale) * light), W, a_p), a_c.a);
  gl_Position = project(a_p * u_cam);
}`;
const FS = `precision mediump float; varying vec4 v_c; void main(){ gl_FragColor = v_c; }`;
// Light, added to what is there: only placed.
const vsGlow = glsl => `attribute vec3 a_p; attribute vec4 a_c;
varying vec4 v_c;
` + glsl + `void main(){ v_c = a_c; gl_Position = project(a_p * u_cam); }`;

function init(g, o){
  gl = g; R = o.radius; T = o.terrain; sky = o.sky || null;
  ground = o.ground || (p => R + Math.max(0, high(p[0], p[1], p[2])) * UP_M * R);
  if (!T || !T.earth || !T.earth.ready) { T = null; return false; }
  if (!gl) return true;                                 // (no picture to draw into: for tests of where things are)
  prog = o.program(vsOf(o.glsl), FS, ["a_p", "a_n", "a_c"]);
  if (!prog) { T = null; return false; }
  buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
  glow = o.program(vsGlow(o.glsl), FS, ["a_p", "a_c"]);
  if (glow) { glowBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, glowBuf); gl.bufferData(gl.ARRAY_BUFFER, Math.max(lowV.byteLength, highV.byteLength), gl.DYNAMIC_DRAW); }
  if (o.lightning && typeof fetch !== "undefined") fetch(o.lightning).then(r => r.ok ? r.arrayBuffer() : null).then(b => { if (b) setClimate(new Uint8Array(b)); }).catch(() => {});
  dprog = o.program(vsDrift(o.glsl), FS_DRIFT, ["a_p", "a_n", "a_k"]);
  if (dprog) { dbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, dbuf); gl.bufferData(gl.ARRAY_BUFFER, driftV.byteLength, gl.DYNAMIC_DRAW); }
  return true;
}
function forget(){
  for (const fl of live) { fl.birds = null; fl.floor = null; }
  live.length = 0; queue.length = 0; lookT = -9; calm = 0; nBirds = nLit = nNear = 0;
  nLow = nHigh = 0;
  flashes.length = 0; slotNow = -1; lastFlash = -1e9;
  windWas = null;
  dAt = -1; dCount = 0;
}

function step(o){
  if (!T) return false;
  const t = o.time; let dt = lastT === null ? 0 : t - lastT;
  if (dt < 0 || dt > 5) { forget(); dt = 0; }
  lastT = t; dt = Math.min(dt, 0.1);
  nBirds = nLit = nNear = 0;
  let some = 0;
  nLow = nHigh = 0;
  // (nothing of it comes into the page's opening, nor into the first seconds of the flight after it, which are the title's and the sunset's: then it is let in over a few seconds)
  if (o.calm) { calm = 0; wait = WAIT; } else if (wait > 0) wait -= dt; else calm = Math.min(1, calm + dt / 5);
  if (ON.birds) { look(o); if (live.length && calm > 0) birds(o, dt); }
  if (ON.bolts && glow && sky) { storms(o); lightUp(o); }
  windNow(t);
  if (ON.volcano && glow) volcano(o);
  if (ON.drift && dprog) drift(o); else dCount = 0;
  some += dCount;
  some += nLow + nHigh;
  return some + nLit > 0;
}
function draw(g, o, part){
  if (!prog) return;
  if (part === 0 && dCount && dprog) {
    // the streamers: on the ground, under everything else of this
    o.scene(dprog);
    g.uniform1f(dprog.u.fade, dFade);
    g.bindBuffer(g.ARRAY_BUFFER, dbuf);
    if (dNew) { g.bufferSubData(g.ARRAY_BUFFER, 0, driftV.subarray(0, dCount * D_V)); dNew = false; }
    g.enableVertexAttribArray(1); g.enableVertexAttribArray(2);
    g.vertexAttribPointer(0, 3, g.FLOAT, false, D_V * 4, 0); g.vertexAttribPointer(1, 3, g.FLOAT, false, D_V * 4, 12); g.vertexAttribPointer(2, 4, g.FLOAT, false, D_V * 4, 24);
    g.enable(g.BLEND); g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA); g.depthMask(false);
    g.drawArrays(g.TRIANGLES, 0, dCount);
    g.depthMask(true); g.disable(g.BLEND);
    g.disableVertexAttribArray(1); g.disableVertexAttribArray(2);
  }
  if (part === 0 && nLit) {
    o.scene(prog);                                     // (the camera, the globe and the light, as the ground's programs are told them)
    g.bindBuffer(g.ARRAY_BUFFER, buf);
    g.bufferSubData(g.ARRAY_BUFFER, 0, verts.subarray(0, nLit * VERT));
    g.enableVertexAttribArray(1); g.enableVertexAttribArray(2);
    g.vertexAttribPointer(0, 3, g.FLOAT, false, VERT * 4, 0); g.vertexAttribPointer(1, 3, g.FLOAT, false, VERT * 4, 12); g.vertexAttribPointer(2, 4, g.FLOAT, false, VERT * 4, 24);
    g.enable(g.BLEND); g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
    // (the nearest flocks come first in the buffer: birds near the camera hide and are hidden by the ship; the rest only lie over the ground)
    if (nNear) g.drawArrays(g.TRIANGLES, 0, nNear);
    if (nLit > nNear) { g.depthMask(false); g.drawArrays(g.TRIANGLES, nNear, nLit - nNear); g.depthMask(true); }
    g.disable(g.BLEND);
    g.disableVertexAttribArray(1); g.disableVertexAttribArray(2);
  }
  // the light: added, hidden by the ground but hiding nothing
  const count = part === 0 ? nLow : nHigh;
  if (count && glow) {
    o.scene(glow);
    g.bindBuffer(g.ARRAY_BUFFER, glowBuf);
    g.bufferSubData(g.ARRAY_BUFFER, 0, (part === 0 ? lowV : highV).subarray(0, count * LV));
    g.enableVertexAttribArray(1);
    g.vertexAttribPointer(0, 3, g.FLOAT, false, LV * 4, 0); g.vertexAttribPointer(1, 4, g.FLOAT, false, LV * 4, 12);
    g.enable(g.BLEND); g.blendFunc(g.SRC_ALPHA, g.ONE); g.depthMask(false);
    g.drawArrays(g.TRIANGLES, 0, count);
    g.depthMask(true); g.disable(g.BLEND);
    g.disableVertexAttribArray(1);
  }
}

// Every flock there is (each cell looked at, if it has not been: some 80 ms in all, so only for the ?at=… starts and for tests).
function all(){
  const out = [];
  for (let id = 0; id < 6 * CELLS * CELLS; id++) { let fl = cells.get(id); if (fl === undefined || fl === 0) { fl = homeOf(id); cells.set(id, fl); } if (fl) out.push(fl); }
  return out;
}
// Where to put the ship to see a thing at once (the page's ?at=…): the place, which way to head, how to cruise there,
// and how far to turn the Earth first so that it is the right hour there (`turn`, radians, added to how far it has
// turned) — all in the planet's own axes; null if there is no such thing. which: for a volcano, its name.
function start(name, sun, which){
  if (!T) return null;
  const D = 0.0174532925;
  // (the hour at a place: how far round from noon it is, eastward; 90 degrees is sunset, 180 midnight)
  const turnTo = (c, hour) => Math.atan2(sun[2], sun[0]) - Math.atan2(c[2], c[0]) + hour * D;
  const from = (c, h, far, up) => {                  // from `far` units off along h, `up` over the ground, nose to it
    const q = [0, 1, 2].map(i => c[i] * R - h[i] * far), ql = Math.hypot(q[0], q[1], q[2]), u = q.map(v => v / ql), k = h[0] * u[0] + h[1] * u[1] + h[2] * u[2];
    return { pos: u.map(v => v * (Math.max(ground(u), R) + up)), nose: h.map((v, i) => v - u[i] * k) };
  };
  calm = 1; wait = 0;
  if (name === "coast" || name === "birds") {
    // the largest flock of the warm coasts, in the afternoon; come at it along the shore from 6 units off, low, to pass through its seaward edge
    let best = null, score = -9;
    // The warm flock's count is an upper bound on the score. Skip the coastal height
    // survey for every cell that cannot beat the incumbent, preserving the original tie order.
    for (let id = 0; id < 6 * CELLS * CELLS; id++) {
      if (warmCount(id) <= score) continue;
      let fl = cells.get(id);
      if (fl === undefined || fl === 0) { fl = homeOf(id); cells.set(id, fl); }
      if (!fl) continue;
      const sc = fl.cold ? -1 : fl.count - 40 * Math.abs(Math.abs(fl.c[1]) - 0.42);
      if (sc > score) { score = sc; best = fl; }
    }
    if (!best) return null;
    const a = best.sea + 1.5708, h = [0, 1, 2].map(i => best.e[i] * Math.cos(a) + best.n[i] * Math.sin(a)), k = [0, 1, 2].map(i => best.e[i] * Math.cos(best.sea) + best.n[i] * Math.sin(best.sea));
    const c = [0, 1, 2].map(i => best.c[i] + k[i] * 0.5 * best.wide / R);
    return Object.assign(from(c, h, 6, 0.5), { speed: 1.9, cruise: { height: 0.45, speed: 1.9 }, turn: turnTo(best.c, 38), flock: best });
  }
  if (name === "storm" || name === "lightning") {
    // The ship is stood on the ground (or set down on the sea) in the path of a large thunderhead, its nose to the
    // storm, in the dark an hour after sunset: the wind brings the storm on, over the next minute or so, and it is
    // made to light for the next hundred seconds. (Flown at, a storm is overhead in seconds and then behind: stood
    // before, it is in front the whole while.) Which: the largest, of those away from the poles and from the
    // wind's own poles (where the cloud hardly moves). How far off: some 22 units, where the whole tower is inside
    // the picture (its top 18 degrees up; the picture's top edge is 21) and the upper half of a bolt stands over
    // the horizon of this small world; half a minute on it is 14 units off, its light at the picture's top and
    // its base and bolts well inside.
    // Where it stands must have an open view of the storm: the sea, or ice, desert or scrub (no trees), with no
    // ground rising before it. The storms are tried largest first; the first with such a place before it is taken.
    findStorms();
    if (!stormList || !stormList.length) return null;
    const c = [0, 0, 0], wd = [0, 0, 0], open = v => { const cv = cover(v[0], v[1], v[2]); return cv === 0 || cv === 1 || cv === 8 || cv === 9; };
    const placeOf = i => {
      fromCloud(stormList[i].at, c); windOver(c, wd);
      const far = 14 + 8 * windOver.speed, q = [0, 1, 2].map(k => c[k] * R + wd[k] * far), ql = Math.hypot(q[0], q[1], q[2]), u = q.map(v => v / ql);
      const k = -(wd[0] * u[0] + wd[1] * u[1] + wd[2] * u[2]), n0 = wd.map((v, a) => -v - u[a] * k), nl = Math.hypot(n0[0], n0[1], n0[2]), nose = n0.map(v => v / nl);   // (back along the wind: to the storm)
      // how much the ground before it shuts out: the steepest rise to any of six places on the way to the storm (and trees near by shut out all)
      let shut = open(u) ? 0 : 1; const g = ground(u);
      for (const d of [0.4, 0.8, 1.5, 3, 5, 8]) { const a = [0, 1, 2].map(b => u[b] * R + nose[b] * d), al = Math.hypot(a[0], a[1], a[2]), v = a.map(x => x / al); shut = Math.max(shut, (ground(v) - g - 0.05) / d, d < 1 && !open(v) ? 1 : 0); }
      return { i, u, nose, far, shut, speed: windOver.speed, polar: Math.abs(c[1]) > 0.7 };
    };
    let at = null;
    for (let i = 0; i < stormList.length && i < 60; i++) { const p = placeOf(i); if (p.polar || p.speed < 0.5) continue; if (!at || p.shut < at.shut) at = p; if (p.shut < 0.05) break; }
    if (!at) at = placeOf(0);
    const pick = at.i, u = at.u, nose = at.nose, far = at.far;
    forced = pick; forcedAt = stormList[pick].at.slice(); forcedFrom = lastT || 0; forcedDone = 0; forcedTill = forcedFrom + 100;
    return { pos: u, nose, stand: true, turn: turnTo(u, 108), storm: stormList[pick], index: pick, far, shut: at.shut };
  }
  if (name === "snow" || name === "dunes" || name === "dust") {
    // the snow of the Canadian barrens, or the sands of the Empty Quarter of Arabia — even ground both, and wide — late in the afternoon with the sun low; flown low, toward the sun
    const snow = name === "snow", la = (snow ? 64.0 : 20.5) * D, lo = (snow ? -98.0 : 54.0) * D, c = [Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo)];
    const hour = snow ? 76 : 82, H = hour * D, sd = sun[1], cd = Math.sqrt(1 - sd * sd), east = [-Math.sin(lo), 0, Math.cos(lo)], north = [-Math.sin(la) * Math.cos(lo), Math.cos(la), -Math.sin(la) * Math.sin(lo)];
    // (the way to the sun along the ground at that hour: it is in the west, and a little to the side the pole is not)
    const ke = -cd * Math.sin(H), kn = sd * Math.cos(la) - cd * Math.sin(la) * Math.cos(H), kl = Math.hypot(ke, kn), h = [0, 1, 2].map(i => (east[i] * ke + north[i] * kn) / kl);
    return Object.assign(from(c, h, 0, 0.4), { speed: 1.4, cruise: { height: 0.4, speed: 1.4 }, turn: turnTo(c, hour) });
  }
  if (name === "volcano") {
    findVolcanoes();
    const want = (which || "").toLowerCase(), v = volcanoes.find(x => want && x.name.toLowerCase().replace(/ /g, "").startsWith(want.replace(/[ +]/g, ""))) || volcanoes[0];
    if (!v) return null;
    // from 12 units off, a little over its summit's height, an hour after sunset; unhurried: it is nine seconds away
    const h = [0, 1, 2].map(i => v.e[i] * 0.6 + v.n[i] * 0.8);
    return Object.assign(from(v.at, h, 12, v.h + 0.9), { speed: 1.3, cruise: { height: 1.0, speed: 1.3 }, turn: turnTo(v.at, 104), volcano: v });
  }
  return null;
}

// (what is said of it, and what is handed out, for tests and the curious)
const tell = [() => ({ flocks: live.length, shown: live.filter(f => f.show > 0.003).length, birds: nBirds, cells: cells.size, calm, lit: nLit })];
const kept = { verts: () => [verts, nLit, VERT] };
const api = { init, step, draw, start, on: ON, state: () => Object.assign({}, ...tell.map(f => f())), bufs: () => { const o = {}; for (const k in kept) o[k] = kept[k](); return o; },
  flocks: () => live, all, homeOf, cellOf, cellDir, CELLS, calm: v => { calm = v; wait = 0; } };
tell.push(() => ({ lights: nLow + nHigh })); kept.lowV = () => [lowV, nLow, LV]; kept.highV = () => [highV, nHigh, LV];
tell.push(() => ({ storms: stormList ? stormList.length : -1, flashes: flashes.length }));
Object.assign(api, { storms: () => { findStorms(); return stormList; }, flashes: () => flashes, flashLog: () => flashLog, force: (i, secs) => { forced = i; forcedAt = stormList && stormList[i] ? stormList[i].at.slice() : null; forcedFrom = -1e9; forcedDone = 1; forcedTill = (lastT || 0) + (secs || 60); }, flashAt, gap: GAP, fromCloud, climate: setClimate, strikes, strike, bolts: v => { boltOdds = v; }, OWN, forced: () => forcedAt });
Object.assign(api, { windOver, windAxis });
Object.assign(api, { volcanoes: () => { findVolcanoes(); return volcanoes; } });
tell.push(() => ({ streamers: dCount / (D_SEG * 6), dcells: dcells.size })); kept.driftV = () => [driftV, dCount, D_V];
Object.assign(api, { looseAt, loose, streamersOf, cellOfN, cellDirN, DCELLS, ROUGH, dcells });
if (typeof window !== "undefined") window.earthFx = api; else module.exports = api;
})();
