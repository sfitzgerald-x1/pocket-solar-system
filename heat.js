// Pocket Solar System: what the sun's heat does to the ship. The game's page only; /ship.js asks for this file.
//
// Close to the sun the ship's hull heats. It glows by how hot it is, as anything does: dull red, red, orange,
// yellow, and white at the very last; hottest on the faces turned to the sun, and at its thin ends, its wingtips
// and its nose. And it sheds: first vapour, streaming off its tips; then sparks, off its hot faces; and in the last
// moments before the sun has it, glowing chips of the hull itself, which cool to cinders as they tumble away. All
// of it is carried away from the sun, and back along the way the ship came.
//
// It is heat, not a switch. How hot the hull would get if held at a height is a fixed curve (see settles); how hot
// it is now runs after that: it heats in about half a second, and cools more slowly, quickly at first while it is
// very hot and then for some seconds as a dull red, as a thing that loses its heat by glowing does. Which side is
// hot runs after the side that faces the sun, so a ship that rolls over shows for a moment where it had been
// facing. Leave, and it cools, and what it shed is gone.
//
// Nothing here changes the ship or how it flies; and nothing happens anywhere but near the sun: beyond FAR above
// its surface step() does no work and says so, and the hull's heat is held to nothing well before that.
//
//   heatFx.init(gl, mesh, count, scale)   once: the ship's own mesh (ten numbers a vertex: place, normal, colour),
//                                         how many of its vertices are hull, and the model's size in the world
//   heatFx.step(o)      once a frame, before the ship is drawn. Returns null far from the sun, else what the ship's
//                       shader needs: { mean, grad, wrap, light, live, t }   (see `out`, below)
//       o.time          seconds, the game's own clock (if it runs backward, everything is forgotten)
//       o.pos, o.vel    the ship from the sun's centre, and its velocity as the sun sees it (the world's axes)
//       o.ax            the ship's axes in the world's: right, up, nose
//       o.push          what its engines are giving along those axes, units/s² (what it sheds is left behind by it)
//       o.radius        the sun's radius
//       o.alive         false once the ship is destroyed: nothing more is shed, and what was flies on
//   heatFx.draw(gl, o)  what it has shed, after the ship's hull is drawn (depth test on). Also needs
//       o.eye           the ship from the camera (the world's axes)
//       o.cam           nine numbers: the camera's right, up, forward
//       o.proj, o.depth the ship's own projection numbers
//                       Expects attribute arrays 0 to 2 enabled and leaves them so; leaves blending off and the
//                       depth mask on; leaves its own program in use.
//   heatFx.settles(h)   how hot the hull gets, held h above the sun's surface (0 cold; 1 yellow; 1.25 white)
//   heatFx.state()      for tests and the curious: how hot now, and how many pieces are in flight
(() => {
"use strict";
const UNIT = 110;                   // heights below are for a sun of this radius, and scale with it
const FAR = 800;                    // this far above the surface, nothing at all is done
const COLD = [120, 320];            // the hull can hold no heat beyond these heights: all of it, none of it
const K4 = 0.9, K1 = 0.45, UP = 2.0;   // how fast it loses heat and takes it up: by glowing (as the fourth power) and by soaking through (per second); and, taking it up, from the gas round it besides
const TURN = 0.9;                   // how fast the hot side comes round to the side facing the sun, per second
const SIDE = 0.38;                  // how much hotter the side facing the sun is than the hull as a whole, and the far side cooler
const TINT = [1.0, 0.70, 0.48], BRIGHT = 0.6;   // the sun's light, close to: its colour (sun.js's own suggestion) and how much stronger
const SPARKS = 150, CHIPS = 64;     // at most this many of each in flight
const TAILS = 4, LINKS = 14, LINK_T = 0.05;     // the streamers of vapour off its tips: how many, and each kept as this many points, one laid down every so often (seconds)
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// How hot the hull gets if it stays h above the surface. Two things heat it: the gas it flies in, which thins out
// quickly with height as the glow at the sun's edge does, and the sun's own glare, which reaches further. Nothing
// to see from the height the autopilot's orbit keeps (40); a dull red by 10; orange at 3; white on the surface.
const settles = h => h >= 45 ? 0 : 1.25 * (0.55 * Math.exp(-Math.max(h, 0) / 2.2) + 0.45 * Math.exp(-Math.max(h, 0) / 11)) * sstep(45, 24, h);

let gl = null, prog = null, buf = null, uProj = null, uDepth = null;
let tris = null, total = 0;         // the hull's faces, to shed from: corners, normal, colour, and the running sum of their areas
let T = 0, last = null, alive = true;   // how hot the hull is as a whole; the time it was last worked out; and whether there was a ship then
const hotSide = [0, 0, 0];          // which side of it is hot, in its own axes (as long as 1 when one side has faced the sun a while)
const out = {
  t: 0,                             // how hot the hull is as a whole
  mean: 0, grad: [0, 0, 0],         // for the ship's shader: a face whose normal is n is  mean + n . grad  hot (grad in the world's axes)
  wrap: 0,                          // how far round the ship the sun's light reaches: the sine of half the sun's width, from there (0 far off)
  light: [1, 1, 1],                 // what the sun's light on the ship is multiplied by
  live: 0,                          // how many shed pieces are in flight
};
// What is shed, each piece kept from the ship's middle, in the world's axes: [kind, age, life, x, y, z, vx, vy, vz, heat, size, a, b, c]
const N = 14, pool = new Float32Array((SPARKS + CHIPS) * N), free = [SPARKS, CHIPS], base = [0, SPARKS];
const count = [0, 0], owed = [0, 0];
// The streamers: where on the hull each leaves it (the model's tips, found in init), and its points, newest first: [x, y, z, vx, vy, vz, how strong]
const tips = new Float32Array(TAILS * 3), tail = new Float32Array(TAILS * LINKS * 7), TP = 7;
let tailT = 0, tailOn = 0;          // how long since a point was laid down; and how much of any streamer is left to see
const waver = new Float32Array(TAILS * 3);      // each streamer's own unsteadiness: which way its vapour is leaving just now, a little
const VERT = 7, verts = new Float32Array((SPARKS * 3 + CHIPS * 3 + TAILS * LINKS * 12) * VERT);
let seed = 0x2f6e2b1;
const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const VS = `attribute vec3 a_p; attribute vec4 a_c; uniform vec4 u_proj; uniform vec2 u_depth; varying vec4 v_c;
void main(){ v_c = a_c; gl_Position = vec4(a_p.x * u_proj.x, a_p.y * u_proj.y + a_p.z * u_proj.z, a_p.z * u_depth.x + u_depth.y, a_p.z); }`;
const FS = `precision mediump float; varying vec4 v_c; void main(){ gl_FragColor = v_c; }`;

function init(g, mesh, n, scale){
  gl = g;
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error("heat.js shader:", gl.getShaderInfoLog(s)); return false; }
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, "a_p"); gl.bindAttribLocation(p, 1, "a_c");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error("heat.js link:", gl.getProgramInfoLog(p)); return false; }
  prog = p; uProj = gl.getUniformLocation(p, "u_proj"); uDepth = gl.getUniformLocation(p, "u_depth");
  buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
  // the hull's faces: [9 numbers of corners, 3 of normal, how thin the ship is there, the sum of areas so far]
  const m = Math.floor(n / 3); tris = new Float32Array(m * 14); total = 0;
  for (let i = 0; i < m; i++) {
    const o = i * 30, q = i * 14;
    for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) tris[q + k * 3 + j] = mesh[o + k * 10 + j] * scale;
    const ax = tris[q + 3] - tris[q], ay = tris[q + 4] - tris[q + 1], az = tris[q + 5] - tris[q + 2], bx = tris[q + 6] - tris[q], by = tris[q + 7] - tris[q + 1], bz = tris[q + 8] - tris[q + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1e-9;
    if (nx * mesh[o + 3] + ny * mesh[o + 4] + nz * mesh[o + 5] < 0) { nx = -nx; ny = -ny; nz = -nz; }
    tris[q + 9] = nx / l; tris[q + 10] = ny / l; tris[q + 11] = nz / l;
    const cx = (mesh[o] + mesh[o + 10] + mesh[o + 20]) / 3, cz = (mesh[o + 2] + mesh[o + 12] + mesh[o + 22]) / 3;
    tris[q + 12] = thin(Math.hypot(cx, cz));
    total += 0.5 * l; tris[q + 13] = total;
  }
  // its tips: the furthest out and back on a wing, and the top of a tail fin, and the same again on the other side
  let wing = 0, fin = 0;
  for (let i = 0; i < n; i++) { const a = i * 10; if (mesh[a] - 0.3 * mesh[a + 2] > mesh[wing] - 0.3 * mesh[wing + 2]) wing = a; if (mesh[a] > 0 && mesh[a + 1] - 0.3 * mesh[a + 2] > mesh[fin + 1] - 0.3 * mesh[fin + 2]) fin = a; }
  [wing, wing, fin, fin].forEach((a, i) => { tips[i * 3] = mesh[a] * scale * (i & 1 ? -1 : 1); tips[i * 3 + 1] = mesh[a + 1] * scale; tips[i * 3 + 2] = mesh[a + 2] * scale; });
  return true;
}
// Its thin ends run hotter than its middle: by how far from its middle a place is, in the model's own measure
// (wingtips at 1, the nose at 1.24). The ship's shader has the same line.
const thin = d => 0.90 + 0.22 * sstep(0.25, 1.1, d);

function forget(){ T = 0; hotSide[0] = hotSide[1] = hotSide[2] = 0; count[0] = count[1] = 0; owed[0] = owed[1] = 0; pool.fill(0); tail.fill(0); tailT = 0; tailOn = 0; out.live = 0; }

// One more piece, of a kind, off a place on the hull that is hot enough for it.
const site = [0, 0, 0, 0, 0, 0, 0];   // where, the face's normal there (both in the world's axes), and how hot
function pick(o, least){
  const A = o.ax;
  for (let go = 0; go < 3; go++) {
    const want = rnd() * total; let lo = 0, hi = tris.length / 14 - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (tris[mid * 14 + 13] < want) lo = mid + 1; else hi = mid; }
    const q = lo * 14, nx = tris[q + 9], ny = tris[q + 10], nz = tris[q + 11];
    const hot = T * (1 - SIDE + SIDE * (nx * hotSide[0] + ny * hotSide[1] + nz * hotSide[2])) * tris[q + 12];
    if (rnd() > sstep(least, least + 0.55, hot)) continue;                // the hotter a face, the likelier
    let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const w = 1 - u - v;
    const x = tris[q] * w + tris[q + 3] * u + tris[q + 6] * v, y = tris[q + 1] * w + tris[q + 4] * u + tris[q + 7] * v, z = tris[q + 2] * w + tris[q + 5] * u + tris[q + 8] * v;
    for (let i = 0; i < 3; i++) { site[i] = A[0][i] * x + A[1][i] * y + A[2][i] * z; site[3 + i] = A[0][i] * nx + A[1][i] * ny + A[2][i] * nz; }
    site[6] = hot;
    return true;
  }
  return false;
}
function shed(o, kind){
  if (count[kind] >= free[kind] || !pick(o, kind === 1 ? 0.55 : 0.26)) return;
  // (a free place in the pool: the first whose life is over)
  let at = -1;
  for (let i = 0; i < free[kind]; i++) { const q = (base[kind] + i) * N; if (pool[q + 2] <= 0) { at = q; break; } }
  if (at < 0) return;
  const off = kind === 1 ? 0.07 + 0.16 * rnd() : 0.10 + 0.30 * rnd(), wild = 0.07;   // it leaves square to the face it came off, and a little any way
  pool[at] = kind; pool[at + 1] = 0;
  pool[at + 2] = kind === 1 ? 0.9 + 0.9 * rnd() : 0.35 + 0.65 * rnd();
  for (let i = 0; i < 3; i++) { pool[at + 3 + i] = site[i] + site[3 + i] * 0.002; pool[at + 6 + i] = site[3 + i] * off + (rnd() - 0.5) * 2 * wild; }
  pool[at + 9] = site[6] * (0.92 + 0.22 * rnd());
  pool[at + 10] = kind === 1 ? 0.005 + 0.009 * rnd() * rnd() : 0.0022 + 0.0030 * rnd();
  pool[at + 11] = rnd(); pool[at + 12] = rnd(); pool[at + 13] = rnd();
  count[kind]++;
}

function step(o){
  const R = o.radius, k = UNIT / R, r = Math.hypot(o.pos[0], o.pos[1], o.pos[2]), h = (r - R) * k;
  const time = o.time, dt = last === null ? 0 : time - last;
  if (dt < 0 || last === null || (o.alive && !alive)) forget();           // (the page has begun again; or the ship has, after it was destroyed)
  last = time; alive = !!o.alive;
  if (h > FAR) { if (T > 0 || out.live) forget(); return null; }
  const A = o.ax, toSun = [-o.pos[0] / r, -o.pos[1] / r, -o.pos[2] / r];
  const sb = [A[0][0] * toSun[0] + A[0][1] * toSun[1] + A[0][2] * toSun[2], A[1][0] * toSun[0] + A[1][1] * toSun[1] + A[1][2] * toSun[2], A[2][0] * toSun[0] + A[2][1] * toSun[1] + A[2][2] * toSun[2]];
  // how hot: toward what it would settle at here, in small steps (so that it comes out the same at any frame rate)
  const eq = settles(h);
  if (dt > 2) T = eq;
  else for (let left = dt; left > 1e-6; ) { const e = Math.min(left, 1 / 120); T += e * (K4 * (eq * eq * eq * eq - T * T * T * T) + (eq > T ? UP : K1) * (eq - T)); left -= e; }
  T = Math.max(0, Math.min(T, 1.3 * (1 - sstep(COLD[0], COLD[1], h))));
  if (T < 1e-4 && eq === 0) T = 0;
  // which side: toward the side that faces the sun
  { const f = T > 0 ? 1 - Math.exp(-TURN * Math.min(dt, 2)) : 1; for (let i = 0; i < 3; i++) hotSide[i] += (sb[i] - hotSide[i]) * f; }
  out.t = T; out.mean = T * (1 - SIDE);
  for (let i = 0; i < 3; i++) out.grad[i] = T * SIDE * (A[0][i] * hotSide[0] + A[1][i] * hotSide[1] + A[2][i] * hotSide[2]);
  // its light: the nearer, the stronger and the redder, and reaching further round the ship
  const near = (R / r) * (R / r) * (1 - sstep(0.4 * FAR, FAR, h));
  out.wrap = (R / r) * (1 - sstep(0.4 * FAR, FAR, h));
  for (let i = 0; i < 3; i++) out.light[i] = (1 + BRIGHT * near) * (1 + (TINT[i] - 1) * Math.min(1, 1.25 * near));

  // What it sheds. More, the hotter: vapour off its tips from the first, sparks once it is red, chips of itself at the last.
  const e = Math.min(dt, 0.1), sp = Math.hypot(o.vel[0], o.vel[1], o.vel[2]), back = 0.55 * (1 - Math.exp(-sp / 4)) / (sp || 1);
  const P = o.push, burn = [0, 0, 0];
  if (P) for (let i = 0; i < 3; i++) burn[i] = A[0][i] * P[0] + A[1][i] * P[1] + A[2][i] * P[2];
  if (o.alive && e > 0) {
    owed[0] += e * (6 * sstep(0.26, 0.5, T) + 130 * Math.pow(sstep(0.35, 1.2, T), 1.6));
    owed[1] += e * 60 * sstep(0.80, 1.20, T);
    for (let kind = 0; kind < 2; kind++) { let n = 0; while (owed[kind] >= 1 && n++ < 12) { owed[kind] -= 1; shed(o, kind); } if (owed[kind] > 1) owed[kind] = 1; }
  }
  // Where each piece has got to. It is blown away from the sun, and left behind by the ship: back along the way
  // the ship is going, and by whatever its engines are pushing it with. (The lighter the piece, the sooner.)
  let live = 0;
  if (count[0] + count[1]) for (let kind = 0; kind < 2; kind++) {
    const blow = kind === 1 ? 0.16 : 0.36, take = 1 - Math.exp(-e * (kind === 1 ? 1.1 : 2.4)), lag = kind === 1 ? 0.7 : 1;
    for (let i = 0; i < free[kind]; i++) {
      const q = (base[kind] + i) * N;
      if (pool[q + 2] <= 0) continue;
      pool[q + 1] += e;
      if (pool[q + 1] >= pool[q + 2]) { pool[q + 2] = 0; count[kind]--; continue; }
      for (let j = 0; j < 3; j++) {
        pool[q + 6 + j] += (-toSun[j] * blow - o.vel[j] * back * lag - pool[q + 6 + j]) * take - burn[j] * e;
        pool[q + 3 + j] += pool[q + 6 + j] * e;
      }
      live++;
    }
  }
  // The streamers: vapour boiling off its tips, each a line of points carried off the same way, a new one laid down
  // at the tip every LINK_T, as strong as the hull is then hot.
  const steam = o.alive ? sstep(0.08, 0.50, T) : 0;
  if (steam > 0 || tailOn > 0) {
    const take = 1 - Math.exp(-e * 5);
    tailT += e;
    let laid = 0;
    while (tailT >= LINK_T && laid++ < 3) {
      tailT -= LINK_T;
      tail.copyWithin(TP, 0, tail.length - TP);                             // (every point moves one down its line; the oldest is dropped)
      for (let k = 0; k < TAILS; k++) {
        const q = k * LINKS * TP, x = tips[k * 3], y = tips[k * 3 + 1], z = tips[k * 3 + 2];
        if (k) for (let j = 0; j < TP; j++) tail[q + j] = 0;                  // (what copyWithin brought across from the line before)
        for (let j = 0; j < 3; j++) { waver[k * 3 + j] = 0.78 * waver[k * 3 + j] + (rnd() - 0.5) * 0.045; tail[q + j] = A[0][j] * x + A[1][j] * y + A[2][j] * z; tail[q + 3 + j] = waver[k * 3 + j]; }
        tail[q + 6] = steam;
      }
    }
    if (tailT > LINK_T) tailT = LINK_T;
    tailOn = 0;
    for (let i = 0; i < TAILS * LINKS; i++) {
      const q = i * TP;
      if (tail[q + 6] <= 0) continue;
      for (let j = 0; j < 3; j++) { tail[q + 3 + j] += (-toSun[j] * 0.46 - o.vel[j] * back - tail[q + 3 + j]) * take - burn[j] * e; tail[q + j] += tail[q + 3 + j] * e; }
      tailOn = Math.max(tailOn, tail[q + 6]);
    }
    if (tailOn > 0) live++;
  }
  out.live = live;
  return out;
}

// The colour of a thing by how hot it is, as the sun's own surface is coloured (sun.js): dull red, red, orange, yellow, white.
const glow = (t, c) => { t = Math.max(t, 0); const t2 = t * t; c[0] = Math.min(1.62 * t, 1); c[1] = Math.min(0.80 * t2, 1); c[2] = Math.min(0.52 * t2 * t2 * t, 1); return c; };
const col = [0, 0, 0];

function draw(g, o){
  if (!prog || !out.live) return;
  const V = o.cam, E = o.eye, pos = o.pos, r = Math.hypot(pos[0], pos[1], pos[2]);
  const sun = [-(V[0] * pos[0] + V[1] * pos[1] + V[2] * pos[2]) / r, -(V[3] * pos[0] + V[4] * pos[1] + V[5] * pos[2]) / r, -(V[6] * pos[0] + V[7] * pos[1] + V[8] * pos[2]) / r];   // toward the sun, as the camera has it
  let n = 0, solid = 0;
  const put = (x, y, z, cr, cg, cb, a) => { verts[n] = x; verts[n + 1] = y; verts[n + 2] = z; verts[n + 3] = cr; verts[n + 4] = cg; verts[n + 5] = cb; verts[n + 6] = a; n += VERT; };
  // first what is drawn as a thing in the light (chips), then what is only light (sparks, and the streamers)
  for (const kind of [1, 0]) {
    if (kind === 0) solid = n / VERT;
    for (let i = 0; i < free[kind]; i++) {
      const q = (base[kind] + i) * N;
      if (pool[q + 2] <= 0) continue;
      const wx = pool[q + 3] + E[0], wy = pool[q + 4] + E[1], wz = pool[q + 5] + E[2];
      const x = V[0] * wx + V[1] * wy + V[2] * wz, y = V[3] * wx + V[4] * wy + V[5] * wz, z = V[6] * wx + V[7] * wy + V[8] * wz;
      if (z < 0.08) continue;
      const vx = V[0] * pool[q + 6] + V[1] * pool[q + 7] + V[2] * pool[q + 8], vy = V[3] * pool[q + 6] + V[4] * pool[q + 7] + V[5] * pool[q + 8], vz = V[6] * pool[q + 6] + V[7] * pool[q + 7] + V[8] * pool[q + 8];
      const age = pool[q + 1], life = pool[q + 2], f = age / life, size = pool[q + 10], h0 = pool[q + 9];
      if (kind === 0) {
        // a spark: a thin streak along the way it is going, bright at its head, cooling as it goes
        const t = h0 * Math.pow(1 - f, 0.8), sp = Math.hypot(vx, vy, vz) + 1e-6, sl = Math.hypot(vx, vy) + 1e-6;
        const L = Math.min(0.010 + 0.11 * sp, 0.085) * Math.min(1, age / 0.08), a = Math.min(1, age / 0.04) * sstep(0.10, 0.34, t);
        const sx = -vy / sl * size, sy = vx / sl * size;
        glow(t, col);
        put(x + sx, y + sy, z, col[0], col[1], col[2], a); put(x - sx, y - sy, z, col[0], col[1], col[2], a);
        put(x - vx / sp * L, y - vy / sp * L, z - vz / sp * L, col[0], col[1] * 0.6, col[2] * 0.3, 0);
      } else {
        // a chip of the hull: a flat three-cornered piece, tumbling, glowing where it broke off and cooling to a cinder, getting smaller as it burns away
        const t = h0 * Math.pow(1 - f, 2.2), s = size * Math.min(1, age / 0.06) * Math.sqrt(1 - f);
        const a1 = 6.2832 * pool[q + 11], a2 = 3.1416 * pool[q + 12], turn = (2.5 + 7 * pool[q + 13]) * age + 6.2832 * pool[q + 12];
        // (it tumbles about one of its own two axes, e, which keeps its direction; the other, f, goes round it)
        const kx = Math.sin(a2) * Math.cos(a1), ky = Math.sin(a2) * Math.sin(a1), kz = Math.cos(a2), ul = Math.hypot(kx, ky);
        const ex = ul > 1e-4 ? ky / ul : 1, ey = ul > 1e-4 ? -kx / ul : 0, ez = 0;
        const wx2 = ky * ez - kz * ey, wy2 = kz * ex - kx * ez, wz2 = kx * ey - ky * ex, c = Math.cos(turn), sn = Math.sin(turn);
        const fx = wx2 * c + kx * sn, fy = wy2 * c + ky * sn, fz = wz2 * c + kz * sn;
        const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx, lit = Math.max(nx * sun[0] + ny * sun[1] + nz * sun[2], -(nx * sun[0] + ny * sun[1] + nz * sun[2]) * 0.25, 0);
        glow(t, col);
        const cr = Math.min(1, col[0] + 0.05 + 0.30 * lit), cg = Math.min(1, col[1] + 0.03 + 0.14 * lit), cb = Math.min(1, col[2] + 0.03 + 0.07 * lit);
        const k1 = 0.6 + 0.8 * pool[q + 11], k2 = 0.5 + 0.7 * pool[q + 13];
        put(x + ex * s * k1, y + ey * s * k1, z + ez * s * k1, cr, cg, cb, 1);
        put(x - ex * s * 0.5 + fx * s * k2, y - ey * s * 0.5 + fy * s * k2, z - ez * s * 0.5 + fz * s * k2, cr, cg, cb, 1);
        put(x - ex * s * 0.4 - fx * s * 0.7, y - ey * s * 0.4 - fy * s * 0.7, z - ez * s * 0.4 - fz * s * 0.7, cr, cg, cb, 1);
      }
    }
  }
  // The streamers: each a ribbon along its line of points, from the tip itself, turned to face the camera; thin and
  // bright where it leaves the hull, wider and fainter down its length.
  if (tailOn > 0) {
    const A = o.ax, c = [], w = [], al = [], near = Math.min(tailT / LINK_T, 1);
    for (let k = 0; k < TAILS; k++) {
      const q0 = k * LINKS * TP; let m = 0;
      // (the tip, where it is now; then the points, each older by LINK_T)
      for (let i = -1; i < LINKS; i++) {
        let wx, wy, wz, strong;
        if (i < 0) { const x = tips[k * 3], y = tips[k * 3 + 1], z = tips[k * 3 + 2]; wx = A[0][0] * x + A[1][0] * y + A[2][0] * z; wy = A[0][1] * x + A[1][1] * y + A[2][1] * z; wz = A[0][2] * x + A[1][2] * y + A[2][2] * z; strong = tail[q0 + 6]; }
        else { const q = q0 + i * TP; wx = tail[q]; wy = tail[q + 1]; wz = tail[q + 2]; strong = tail[q + 6]; }
        wx += E[0]; wy += E[1]; wz += E[2];
        const z = V[6] * wx + V[7] * wy + V[8] * wz;
        if (z < 0.08) break;
        const f = i < 0 ? 0 : (i + near) / LINKS;
        c[m] = [V[0] * wx + V[1] * wy + V[2] * wz, V[3] * wx + V[4] * wy + V[5] * wz, z];
        w[m] = 0.0035 + 0.020 * f; al[m] = 0.45 * strong * Math.pow(1 - f, 1.6) * Math.min(1, f * LINKS + 0.25);
        m++;
      }
      let px = 1, py = 0, pz = 0;
      for (let i = 0; i < m; i++) {
        const a = c[Math.max(i - 1, 0)], b = c[Math.min(i + 1, m - 1)], tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2], p = c[i];
        let sx = ty * p[2] - tz * p[1], sy = tz * p[0] - tx * p[2], sz = tx * p[1] - ty * p[0]; const sl = Math.hypot(sx, sy, sz);
        if (sl > 1e-7) { sx /= sl; sy /= sl; sz /= sl; if (i && sx * px + sy * py + sz * pz < 0) { sx = -sx; sy = -sy; sz = -sz; } px = sx; py = sy; pz = sz; }
        c[i][3] = px * w[i]; c[i][4] = py * w[i]; c[i][5] = pz * w[i];
      }
      for (let i = 0; i + 1 < m; i++) for (let sg = -1; sg <= 1; sg += 2) {
        const p = c[i], r = c[i + 1];
        put(p[0], p[1], p[2], 1.0, 0.74, 0.46, al[i]); put(p[0] + sg * p[3], p[1] + sg * p[4], p[2] + sg * p[5], 1.0, 0.55, 0.28, 0); put(r[0] + sg * r[3], r[1] + sg * r[4], r[2] + sg * r[5], 1.0, 0.55, 0.28, 0);
        put(p[0], p[1], p[2], 1.0, 0.74, 0.46, al[i]); put(r[0] + sg * r[3], r[1] + sg * r[4], r[2] + sg * r[5], 1.0, 0.55, 0.28, 0); put(r[0], r[1], r[2], 1.0, 0.74, 0.46, al[i + 1]);
      }
    }
  }
  if (!n) return;
  g.useProgram(prog);
  g.uniform4f(uProj, o.proj[0], o.proj[1], o.proj[2], 1); g.uniform2f(uDepth, o.depth[0], o.depth[1]);
  g.bindBuffer(g.ARRAY_BUFFER, buf);
  g.bufferSubData(g.ARRAY_BUFFER, 0, verts.subarray(0, n));
  g.disableVertexAttribArray(2);
  g.vertexAttribPointer(0, 3, g.FLOAT, false, VERT * 4, 0);
  g.vertexAttribPointer(1, 4, g.FLOAT, false, VERT * 4, 12);
  g.enable(g.BLEND); g.depthMask(false);
  if (solid) { g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA); g.drawArrays(g.TRIANGLES, 0, solid); }
  if (n / VERT > solid) { g.blendFunc(g.SRC_ALPHA, g.ONE); g.drawArrays(g.TRIANGLES, solid, n / VERT - solid); }
  g.disable(g.BLEND); g.depthMask(true);
  g.enableVertexAttribArray(2);
}

window.heatFx = { init, step, draw, settles, state: () => ({ t: T, hotSide: hotSide.slice(), sparks: count[0], chips: count[1], steam: tailOn }), far: FAR };
})();
