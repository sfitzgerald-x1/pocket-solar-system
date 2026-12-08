// Pocket Solar System: what is seen of the deep-space drive ("the warp drive"). The game's page only; /ship.js asks
// for this file.
//
// Under the drive the main engines and the retro boosters give more than their push (ship.js: FAR_DRIVE): the
// autopilot uses it far from every world. The flight is ship.js's; this is only how it looks, and what carries it is
// the ship moving in the picture, not decoration at the engines:
//
//   as the drive comes on with the main engines burning: THE LURCH. The ship leaps away along its nose and the camera
//     is left behind: in a sixth of a second the ship is a unit further off; then the camera hauls itself after it,
//     over a second or so, and settles further back than it stood, where it stays while the drive burns. The view
//     punches wider with it and eases most of the way back; for the fifth of a second in which it does, the stars
//     trail outward across the view. At the engines, one hard pulse to mark the instant: a flash at the nozzles and
//     a short wide blast of exhaust, gone in a quarter of a second. The flames run out to about twice their length
//     and whiten, and the trail behind runs wider and paler at its root.
//   while it burns: the tails of the nacelles heat, dull red and then orange, over a few seconds; and stay red for
//     some seconds after the engines cut.
//   as the boosters bite under the drive (the autopilot brakes nose first, on the two boosters at the nose): the
//     same turned round, and smaller. The ship is thrown back at the camera and the camera settles a little nearer;
//     a flash at the nose; the boosters' jets run out, longer and wider than a hand ever sees them, with
//     a light round the nose that shows from behind the ship; the boosters heat.
//   as the drive goes off: the ship sags back toward the camera, a little past where it stood and home; the rest
//     eases away with the drive, and the heat fades over some seconds.
//
// It can be lit and cut at will: every part of it is either eased from the drive's own state or the dying response
// to one kick, so nothing appears or goes in one frame and nothing is left in a wrong state if the drive is cut
// half a second after it lit; a kick soon after another is a smaller one. Nothing is drawn, and step() says null,
// when the drive is off and all of it has died away. Where the visitor asks for less motion
// (prefers-reduced-motion) the camera and the stars are left alone: the flash and the flames remain.
//
//   driveFx.init(gl)      once
//   driveFx.step(o)       once a frame. Returns null when there is nothing of the drive to show, else `out`, below
//       o.time            seconds, the game's own clock
//       o.drive           how much of the drive is on: 0 off … 1 all of the autopilot's (a hand's, lit stronger: more)
//       o.full            how much it will be once it is all on (1 if not given): a kick is as hard as that
//       o.air             how much air the ship is in, 0…1
//       o.high            how high the ship is over the nearest world's surface (low over one, the camera is left less far behind)
//       o.aloft           how many seconds since the ship last stood on a world (not given: long since)
//       o.boost           how hard the main engines are seen to burn, 0…1 (nothing, standing with them off)
//       o.brake           how hard the retro boosters are asked to burn, 0…1
//       o.retro           how long their jets would be drawn without this: their push over their own
//       o.alive           false once the ship is destroyed
//   driveFx.draw(gl, o)   the flash, the blast and the lights, after the ship's own flames (blending on, the
//                         depth test on and the depth mask off, and it leaves them so; attribute arrays 0 to 2
//                         enabled, and it leaves them so; it leaves its own program in use). Also needs
//       o.ax              the ship's axes in the world's: right, up, nose
//       o.eye             the ship from the camera (the world's axes)
//       o.cam             nine numbers: the camera's right, up, forward
//       o.proj, o.depth   the ship's own projection numbers
//       o.scale           the model's size in the world
//   driveFx.lag(nose, look, far, up, high)   where the camera is left as the ship lurches: see lag(), below
//   driveFx.stars(gl, p, focal)   the stars' trails as the view punches wider, straight after the stars are drawn
//                         and before the worlds: p is what /stars.js is given (cam, sky, proj, size, show), focal the
//                         camera's focal length. It puts back the blending and the depth test as it found them.
(() => {
"use strict";
const KIND = "built";
// The lurch, in three strengths, as it is at TWICE the engines' push (the autopilot's drive); a hand's drive lit at
// more is more of it (PUSH, below: at four times, nearly twice everything here).
// far: how far the ship leaps from the camera at its most (the world's units; the camera ordinarily stands 0.75
// behind a ship 0.2 wide). rise, fall: how quickly it leaps, and how slowly the camera makes it up (seconds); soft:
// how much of the first instant is taken off. hold: how much further back the camera then stands for as long as the
// drive burns. punch, wide: how much wider the view punches, and stays (off the focal length). back: how far the
// ship is thrown at the camera when the boosters bite; cut: when the drive, or the engines under it, are cut.
// fx: how much of the rest (the flash, the blast, the flames, the plume, the heat).
const L = {
  subtle: { far: 0.55, rise: 0.070, fall: 0.60, soft: 0.020, hold: 0.28, punch: 0.06, wide: 0.055, back: 0.20, cut: 0.20, fx: 0.8 },
  built:  { far: 1.15, rise: 0.110, fall: 1.80, soft: 0.008, hold: 0.46, punch: 0.09, wide: 0.085, back: 0.30, cut: 0.32, fx: 1.0 },
  bold:   { far: 1.35, rise: 0.040, fall: 0.80, soft: 0.004, hold: 0.66, punch: 0.12, wide: 0.110, back: 0.40, cut: 0.45, fx: 1.25 },
}[KIND], K = L.fx;
// How much there is to see for how much drive: by the drive itself up to all of the autopilot's, and beyond that
// (a hand's, lit stronger) more slowly: three times the autopilot's drive is not quite twice the look.
const PUSH = p => p <= 1 ? Math.max(p, 0) : Math.pow(p, 0.6);
// (the kick is one decaying exponential less a quicker one: nothing at the instant, at its most a moment after, then dying away. PEAK: what that comes to at its most)
const peakOf = (rise, fall) => { const t = Math.log(fall / rise) * rise * fall / (fall - rise); return Math.exp(-t / fall) - Math.exp(-t / rise); };
const PEAK = peakOf(L.rise, L.fall), RISE_N = 1.2 * L.rise, FALL_N = 0.30, PEAK_N = peakOf(RISE_N, FALL_N);   // (…_N: the kicks back at the camera, which are over sooner)
const NEAR = 0.15;                  // the camera never comes nearer the ship than its 0.75 less this (it is eased up to that, not stopped at it)
const STILL = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
const NOZ = [[-0.262, -0.012, -0.875], [0.262, -0.012, -0.875]];   // the main nozzles, in the model's own measure (+z the nose)
const POD = [[-0.118, -0.030, 0.705], [0.118, -0.030, 0.705]];     // the retro boosters' nozzles
const KICK_T = 0.27;                // how long what a kick throws at the engines lasts, seconds
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const sq = x => x > 0 ? x * x : 0;

let gl = null, prog = null, buf = null, uProj = null, uDepth = null;
let last = null, idle = true;
let m = 0, mv = 0;                  // how much of the main engines' drive is shown, and how fast that is changing (it is sprung: it overshoots a little)
let q = 0, e = 0;                   // how much of the retro boosters' drive is shown; and their jets' length, eased
let hm = 0, hq = 0;                 // how hot the nacelles' tails and the boosters have got
let hb = 0, hv = 0;                 // the camera's held place under the drive, as a part of `hold` (sprung: a little past and back)
let ka = 0, kb = 0, na = 0, nb = 0, ku = 0;   // the kicks, forward of the camera and back at it: for each the slow exponential and the quick one; and what they come to, the lurch, with its first instant taken off
let ch = 1;                         // how rested the drive is: a kick straight after another is a smaller one
let wPrev = 0, sr = 0;              // the view's widening last frame, and how fast it is widening (smoothed): the stars trail by that
let armM = true, armQ = true, armC = false;   // whether the next lighting of each is to kick; and whether the main engines' drive, once up, has yet to be cut
let ground = 0;                     // how much there is of a world about the ship (1 in its air or low over it, 0 out in space)
let freed = 1;                      // how much the camera is let stand back: nothing while the ship is on the ground, all of it a second or so after it has left
const kicks = [];                   // [which (0 the main engines lighting, 1 the boosters, 2 the main engines' drive cut), how old, how strong]
const out = {
  flame: 1, fat: 1,                 // the main flames' length, times this; and their width
  glow: 1,                          // the nozzles' light and the flames' brightness, times this
  trail: 0,                         // the trail: how much of the drive is in the exhaust now leaving (0…about 1.7)
  retroLen: 0, retroWide: 1,        // the retro jets: their length (in place of o.retro), and their width, times this
  noz: [0, 0],                      // how hot the nacelles' tails and the boosters are, for the ship's shader (0 cold; 0.5 red; 0.7 orange)
  lurch: 0,                         // the camera: how far it is left behind along the ship's nose (the world's units; less than nothing, thrown forward)
  back: 0, wide: 0,                 // …how much further back it stands, and how much focal length to take off
  streak: 0,                        // how fast the view is widening, a second (for stars())
  live: false,                      // whether draw() has anything to draw
};
const VERT = 7, verts = new Float32Array(6000 * VERT);
let n = 0;                          // how much of `verts` is filled
const put = (p, c, a) => { if (n + VERT > verts.length) return; verts[n] = p[0]; verts[n + 1] = p[1]; verts[n + 2] = p[2]; verts[n + 3] = c[0]; verts[n + 4] = c[1]; verts[n + 5] = c[2]; verts[n + 6] = a; n += VERT; };
const tri = (a, ca, aa, b, cb, ab, c, cc, ac) => { put(a, ca, aa); put(b, cb, ab); put(c, cc, ac); };

const VS = `attribute vec3 a_p; attribute vec4 a_c; uniform vec4 u_proj; uniform vec2 u_depth; varying vec4 v_c;
void main(){ v_c = a_c; gl_Position = vec4(a_p.x * u_proj.x, a_p.y * u_proj.y + a_p.z * u_proj.z, a_p.z * u_depth.x + u_depth.y, a_p.z); }`;
const FS = `precision mediump float; varying vec4 v_c; void main(){ gl_FragColor = v_c; }`;

function init(g){
  gl = g;
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error("drive.js shader:", gl.getShaderInfoLog(s)); return false; }
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, "a_p"); gl.bindAttribLocation(p, 1, "a_c");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error("drive.js link:", gl.getProgramInfoLog(p)); return false; }
  prog = p; uProj = gl.getUniformLocation(p, "u_proj"); uDepth = gl.getUniformLocation(p, "u_depth");
  buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
  return true;
}

function rest(){ m = mv = q = hm = hq = hb = hv = ka = kb = na = nb = ku = wPrev = sr = 0; ch = 1; freed = 1; kicks.length = 0; armM = armQ = true; armC = false; idle = true; out.live = false; out.lurch = out.back = out.wide = out.streak = 0; out.fat = 1; lagV[0] = lagV[1] = lagV[2] = 0; }

// One kick, as strong as the drive that gives it (how: the look's measure of it, PUSH). The main engines lighting
// throws the ship forward of the camera; the boosters biting, or the main engines' drive cut, back at it.
function kick(which, how){
  const g = (0.4 + 0.6 * ch) * how; ch = which === 2 ? ch : 0;
  kicks.push([which, 0, g]); if (kicks.length > 6) kicks.shift();
  const top = 1.3 * Math.max(how, 1);
  if (which === 0) {
    // The ceiling: however the kicks are piled (the engines cut and lit again under the drive, at any rhythm), the
    // ship is never thrown further from the camera than one kick of this strength throws it. As much of this kick
    // is given as keeps what is to come within that.
    const most = j => { let m = 0; for (let i = 1; i <= 28; i++) { const t = i * 0.025; m = Math.max(m, ((ka + j) * Math.exp(-t / L.fall) - (kb + j) * Math.exp(-t / L.rise)) / PEAK); } return m; };
    let j = g; const cap = Math.max(Math.max(how, 1) * 1.0005 - Math.max(hb, 0) * L.hold / L.far, 0);   // (less what the camera already holds back by: it is the two together that are kept within one kick's throw)
    if (most(j) > cap) { let lo = 0, hi = g; for (let i = 0; i < 10; i++) { const mid = 0.5 * (lo + hi); if (most(mid) > cap) hi = mid; else lo = mid; } j = lo; }
    ka += j; kb += j;                                                      // (to both: so that the lurch itself does not jump)
  }
  else { const j = Math.min(top - na, g * (which === 1 ? L.back : L.cut) / L.far); na += j; nb += j; }   // (back at the camera: never more than a kick and a third, and the camera's floor holds whatever they come to)
}

function step(o){
  const time = o.time, dt = last === null ? 0 : time - last;
  last = time;
  if (dt < 0 || dt > 5) rest();                                           // (the page has begun again, or has been away)
  const part = Math.max(0, o.drive || 0), on = Math.min(1, part), lvl = PUSH(part), full = PUSH(Math.max(o.full || 1, part)), alive = o.alive !== false;
  if (on <= 0 && idle) return null;
  // what there is to follow: how much of the drive the main engines are burning with, and the boosters
  const mains = alive ? lvl * Math.max(0, Math.min(1, o.boost || 0)) : 0, raw = alive ? Math.max(o.retro || 0, 0) : 0, brake = alive ? lvl * Math.max(0, Math.min(1, o.brake || 0)) : 0;
  if (idle) { idle = false; e = raw; freed = o.aloft === undefined || o.aloft > 0.15 ? 1 : 0; }
  lagV[0] = lagV[1] = lagV[2] = 0;
  // a lighting kicks: once each time an engine comes up under the drive from nothing; and so does the main engines'
  // drive going, once it has been well up
  if (mains > 0.10 && armM) { armM = false; kick(0, full); } else if (mains < 0.02) armM = true;
  if (brake > 0.10 && armQ) { armQ = false; kick(1, full); } else if (brake < 0.02) armQ = true;
  if (m > 0.6) armC = true;
  if (armC && mains < 0.35 * m) { armC = false; kick(2, Math.min(m, 2)); }
  const still = !!(STILL && STILL.matches), wantH = still ? 0 : mains - 0.30 * brake, step1 = Math.min(Math.max(dt, 0), 0.1);
  const air = Math.max(0, Math.min(1, o.air || 0));
  ground = Math.max(Math.sqrt(air), o.high === undefined ? 0 : 1 - sstep(8, 40, o.high));
  for (let left = step1; left > 1e-6; ) {                                  // (in small steps, so that it comes out the same at any frame rate)
    const h = Math.min(left, 1 / 120); left -= h;
    mv += h * (64 * (mains - m) - 8.8 * mv); m = Math.max(m + h * mv, 0); if (m === 0 && mv < 0) mv = 0;      // the flames: sprung, a little under-damped
    q += (brake - q) * (1 - Math.exp(-12 * h)); e += (raw - e) * (1 - Math.exp(-14 * h));                       // the jets: quick, with no overshoot
    hm += (mains - hm) * h / (mains > hm ? 2.5 : 5); hq += (brake - hq) * h / (brake > hq ? 2.5 : 5);            // heat: slow to come, slower to go
    const w2 = wantH < hb ? 90 : 30, c2 = wantH < hb ? 10.5 : 9.0;                                               // the camera's held place: out to it over most of a second; back from it quicker, a little past and home
    hv += h * (w2 * (wantH - hb) - c2 * hv); hb += h * hv;
    ka *= Math.exp(-h / (mains > 0.10 ? L.fall : 0.45)); kb *= Math.exp(-h / L.rise); na *= Math.exp(-h / FALL_N); nb *= Math.exp(-h / RISE_N);      // the kicks, dying (the leap's long dying is for a drive that burns on: once the main engines' drive is cut it is over in under half a second, so a drive lit for a moment leaps and comes back once, and does not drift out again after it)
    ku += ((ka - kb) / PEAK - (na - nb) / PEAK_N - ku) * (1 - Math.exp(-h / L.soft));
    ch = Math.min(1, ch + h / 1.5);
    { const w = o.aloft === undefined || o.aloft > 0.15 ? 1 : 0; freed += (w - freed) * (1 - Math.exp(-h / (w > freed ? 0.55 : 0.30))); }
  }
  for (let i = kicks.length - 1; i >= 0; i--) { kicks[i][1] += step1; if (kicks[i][1] >= KICK_T) kicks.splice(i, 1); }
  if (on <= 0 && m < 2e-3 && Math.abs(mv) < 2e-3 && q < 2e-3 && hm < 4e-3 && hq < 4e-3 && Math.abs(hb) < 2e-3 && Math.abs(hv) < 4e-3 && ka < 1e-3 && kb < 1e-3 && na < 1e-3 && nb < 1e-3 && Math.abs(ku) < 1e-3 && Math.abs(sr) < 5e-3 && !kicks.length) { rest(); return null; }
  let pm = 0, surge = 0;                                                   // the pulse at the main engines: sharp, and the first slug of exhaust (it is seen going off down the trail)
  for (const k of kicks) if (k[0] === 0) { const come = sstep(0, 0.03, k[1]); pm = Math.max(pm, k[2] * sq(1 - k[1] / 0.22) * come); surge = Math.max(surge, k[2] * sq(1 - k[1] / KICK_T) * come); }
  out.flame = 1 + 1.0 * K * m + 0.7 * K * pm; out.fat = 1 + 0.22 * K * Math.min(m, 2); out.glow = 1 + (0.45 * K * m + 1.3 * K * pm) * (1 - 0.5 * ground);
  // (In a world's air, or low over one, the drive's part in the trail is held to a fifth, as its plume is: a trail is
  // laid by the clock, so a ship barely moving piles it in one place, and wide and pale it stood as a white bloom
  // across a third of the picture behind a ship leaving the ground. And the nozzles' light is half as much more.)
  out.trail = (0.9 * Math.min(K, 1) * m + 0.8 * K * surge) * (1 - 0.8 * ground);
  const w = Math.min(1, 4 * Math.max(on, q));                              // (with the drive off the jets are exactly what they were)
  out.retroLen = raw + (e * (1 + 0.25 * K * on) - raw) * w; out.retroWide = 1 + 1.1 * K * Math.min(q, 1.4);
  out.noz[0] = 0.56 * Math.pow(K, 0.4) * Math.min(hm, 1.5); out.noz[1] = 0.56 * Math.pow(K, 0.4) * Math.min(hq, 1.5);
  // the camera
  const u = still ? 0 : ku, tall = gl && gl.drawingBufferWidth > 0 ? Math.max(1, 0.80 * gl.drawingBufferHeight / gl.drawingBufferWidth) : 1;   // (tall: on a narrow screen the camera stands further off, and the lurch is as much more)
  const ease = x => x >= 0 ? x : -NEAR * Math.tanh(-x / NEAR);            // (never so near that the ship fills the picture)
  // In a world's air, or low over one, the ground and the sea say how fast the ship goes, and it must be seen to be
  // flown: the camera is left much less far behind (the ship is never drawn at less than about half its size), it
  // stands less far back while the drive burns, and the view keeps its width. Out in space, where there is nothing
  // else, the long pull-back. One rule, by how much of a world is about: nothing steps as the ship climbs out.
  // And while the ship stands or rolls on the ground the camera is not left behind or held back at all (it eases
  // out over the second after the ship has left the ground): a camera standing further back than its own place
  // there has whatever grows behind the ship between it and the ship.
  const kFar = u > 0 ? (1 - 0.15 * ground) * freed : 1, kHold = hb > 0 ? (1 - 0.50 * ground) * freed : 1;
  out.back = ease(L.hold * hb * kHold);
  out.lurch = (ease(L.hold * hb * kHold + L.far * u * kFar) - out.back) * tall;
  out.wide = Math.max(-0.08, Math.min(L.wide * hb + L.punch * u * (u > 0 ? 1 - 0.5 * ground : 1), 0.34));
  if (dt > 1e-4) sr += ((out.wide - wPrev) / dt - sr) * (1 - Math.exp(-dt / 0.03));
  wPrev = out.wide; out.streak = still ? 0 : sr;
  out.live = m > 0.02 || q > 0.01 || kicks.length > 0;
  return out;
}

// Where the camera is left, from where it would stand: lag(the ship's nose, the way the camera looks, how far it
// stands from the ship, straight up, the ship's height over the world) says the step to take off its place.
// Along the ship's nose, by the lurch; but across the view no further than keeps the ship well in the picture
// (seen from the side it jumps forward across the frame, not out of it); toward the camera, if the nose points
// back at it, no nearer than the camera's floor; and low over a world not downward (a climbing ship's camera is
// left behind at its own height, not sunk toward the ground).
const lagV = [0, 0, 0];
function lag(nose, look, far, up, high){
  const Lr = out.lurch; let x = nose[0], y = nose[1], z = nose[2];
  if (up) { const dn = x * up[0] + y * up[1] + z * up[2], sink = (Lr > 0 ? Math.max(dn, 0) : Math.min(dn, 0)) * (1 - sstep(3, 10, high)); x -= up[0] * sink; y -= up[1] * sink; z -= up[2] * sink; }
  const a = x * look[0] + y * look[1] + z * look[2], px = x - a * look[0], py = y - a * look[1], pz = z - a * look[2], pl = Math.hypot(px, py, pz);
  const asp = gl && gl.drawingBufferHeight > 0 ? gl.drawingBufferWidth / gl.drawingBufferHeight : 1.6, cap = 0.42 * far * Math.min(1, asp / 1.6);
  const across = pl > 1e-6 && cap > 1e-6 ? cap * Math.tanh(Lr * pl / cap) / pl : 0;
  let deep = Lr * a;                                                       // (along the view: further off, as the ship leaps away from a camera behind it)
  if (deep < 0) { const room = Math.max(far - (0.75 - NEAR) * Math.max(1, 0.80 / asp), 0); deep = room > 1e-3 ? -room * Math.tanh(-deep / room) : 0; }   // (…but should its nose point back at the camera, as it can under the autopilot, it leaps toward it: never nearer than the camera's floor)
  lagV[0] = deep * look[0] + across * px; lagV[1] = deep * look[1] + across * py; lagV[2] = deep * look[2] + across * pz;
  return lagV;
}

function draw(g, o){
  if (!prog || !out.live) return;
  const V = o.cam, E = o.eye, A = o.ax, S = o.scale;
  // the ship's middle and its three axes as the camera has them
  const c0 = [V[0] * E[0] + V[1] * E[1] + V[2] * E[2], V[3] * E[0] + V[4] * E[1] + V[5] * E[2], V[6] * E[0] + V[7] * E[1] + V[8] * E[2]];
  const ax = A.map(a => [(V[0] * a[0] + V[1] * a[1] + V[2] * a[2]) * S, (V[3] * a[0] + V[4] * a[1] + V[5] * a[2]) * S, (V[6] * a[0] + V[7] * a[1] + V[8] * a[2]) * S]);
  const at = (x, y, z, r) => { r[0] = c0[0] + ax[0][0] * x + ax[1][0] * y + ax[2][0] * z; r[1] = c0[1] + ax[0][1] * x + ax[1][1] * y + ax[2][1] * z; r[2] = c0[2] + ax[0][2] * x + ax[1][2] * y + ax[2][2] * z; return r; };
  n = 0;
  const p1 = [0, 0, 0], p2 = [0, 0, 0], p3 = [0, 0, 0], p4 = [0, 0, 0];
  const WHITE = [1.0, 0.92, 0.74], WARM = [1.0, 0.70, 0.40], AMBER = [1.0, 0.72, 0.42];
  // a round of light facing the camera: bright in the middle, nothing at its edge
  const round = (c, rad, sides, col, edge, f) => { for (let i = 0; i < sides; i++) { const a0 = i * 6.2832 / sides, a1 = a0 + 6.2832 / sides; p3[0] = c[0] + rad * Math.cos(a0); p3[1] = c[1] + rad * Math.sin(a0); p3[2] = c[2]; p4[0] = c[0] + rad * Math.cos(a1); p4[1] = c[1] + rad * Math.sin(a1); p4[2] = c[2]; tri(c, col, f, p3, edge, 0, p4, edge, 0); } };
  // one wide plume of exhaust from a pair of nozzles: r0 at them, r1 at its far end, `far` along the engines' line
  const plume = (NN, r0, r1, far, a) => {
    const y = NN[0][1], z0 = NN[0][2], z1 = z0 + far;
    for (let i = 0; i < 8; i++) {
      const a0 = i * 0.785398, a1 = a0 + 0.785398;
      at(r0 * Math.cos(a0), y + r0 * Math.sin(a0), z0, p1); at(r0 * Math.cos(a1), y + r0 * Math.sin(a1), z0, p2);
      at(r1 * Math.cos(a0), y + r1 * Math.sin(a0), z1, p3); at(r1 * Math.cos(a1), y + r1 * Math.sin(a1), z1, p4);
      tri(p1, WHITE, a, p3, WARM, 0, p4, WARM, 0); tri(p1, WHITE, a, p4, WARM, 0, p2, WHITE, a);
    }
  };
  // While the main engines burn under the drive: their exhaust opening wide behind them, as it does where there is
  // little or nothing to hold it in. Steady: it does not flicker.
  if (m > 0.02) { const mm = Math.min(m, 2), r0 = Math.abs(NOZ[0][0]) + 0.08; plume(NOZ, r0, r0 + (0.55 + 0.45 * mm) * (1 - 0.6 * ground), -(3.5 + 3.0 * mm) * (1 - 0.4 * ground), Math.min(0.2, 0.085 * K * mm) * (1 - 0.8 * ground)); }   // (in a world's air it is held in: shorter, narrower and much fainter, heat near the ship and not a beam)
  for (const k of kicks) {
    const main = k[0] !== 1, age = k[1], gk = Math.min(k[2], 2), NN = main ? NOZ : POD, way = main ? -1 : 1, sz = (main ? 1 : 0.6) * (0.75 + 0.25 * gk), come = sstep(0, 0.03, age), soft = k[0] === 2 ? 0.45 : 1;
    // The flash: at each nozzle, for a sixth of a second (as the drive is cut, a lesser one: the last of it).
    const f = sq(1 - age / 0.17) * Math.min(1, 1.1 * K * gk) * come * soft;
    if (f > 0.004) for (const N of NN) round(at(N[0], N[1], N[2], p1), (0.5 + 2.6 * age) * sz * S, 12, WHITE, WARM, f);
    // The blast: one short wide plume of exhaust from the pair of them, wider than any trail, opening as it goes
    // and gone in a quarter of a second.
    const ub = age / 0.26;
    if (ub < 1 && k[0] !== 2) { const grow = 1 - sq(1 - ub), r0 = Math.abs(NN[0][0]) + 0.10 * sz; plume(NN, r0, r0 + 1.3 * grow * sz, way * (1.0 + 5.0 * grow) * sz, (main ? 0.42 : 0.36) * Math.min(1, K * gk) * Math.pow(1 - ub, 1.5) * come); }
  }
  // The light round the nose while the boosters brake under the drive: a round of it at each, facing the camera.
  // From behind, the ship hides its middle and the rest shows past the nose.
  if (q > 0.01) {
    for (const N of POD) round(at(N[0], N[1], N[2] + 0.06, p1), 0.26 * (1 + 0.3 * Math.min(q, 2)) * S, 12, AMBER, AMBER, Math.min(0.6, 0.26 * K * q));
    round(at(0, POD[0][1], POD[0][2] + 0.45, p1), (1.0 + 0.25 * Math.min(q, 2)) * S, 16, AMBER, AMBER, Math.min(0.3, 0.11 * K * q));    // (and a wider, fainter one ahead of the nose, the two jets' light together: from right behind, the ship stands against it)
  }
  if (!n) return;
  g.useProgram(prog);
  g.uniform4f(uProj, o.proj[0], o.proj[1], o.proj[2], 1); g.uniform2f(uDepth, o.depth[0], o.depth[1]);
  g.bindBuffer(g.ARRAY_BUFFER, buf);
  g.bufferSubData(g.ARRAY_BUFFER, 0, verts.subarray(0, n));
  g.disableVertexAttribArray(2);
  g.vertexAttribPointer(0, 3, g.FLOAT, false, VERT * 4, 0);
  g.vertexAttribPointer(1, 4, g.FLOAT, false, VERT * 4, 12);
  g.blendFunc(g.SRC_ALPHA, g.ONE);
  g.drawArrays(g.TRIANGLES, 0, n / VERT);
  g.enableVertexAttribArray(2);
}

// The stars' trails. As the view punches wider every star moves in toward the middle of it, the further out the
// faster; for that fifth of a second each is drawn with the trail of where it has just been: a thin taper, outward.
// (The brightest stars are the sky's own, from /stars.js; the rest of the field is this file's, fixed in the sky.)
const FIELD = [];
let fieldNamed = false;
{ let x = 0x2545F491; const rnd = () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; };
  for (let i = 0; i < 520; i++) { const z = 2 * rnd() - 1, a = 6.2832 * rnd(), r = Math.sqrt(1 - z * z), b = rnd(); FIELD.push([r * Math.cos(a), r * Math.sin(a), z, 0.22 + 0.6 * b * b]); } }
function stars(g, p, focal){
  if (!prog || !p || !(Math.abs(out.streak) > 0.05)) return;
  const show = Math.min(1, p.show || 0); if (show < 0.05) return;
  const sig = out.streak * (out.streak > 0 ? 0.085 : 0.04) * Math.sqrt(K) / Math.max(focal || 1, 0.3);      // how far a star has come across the view in the time the eye keeps it, as a part of its distance from the middle
  if (Math.abs(sig) < 0.004) return;
  if (!fieldNamed && window.starsFx && window.starsFx.named && p.sky) { fieldNamed = true; for (const name in window.starsFx.named) { const w = window.starsFx.toWorld(p.sky, window.starsFx.named[name]); FIELD.push([w[0], w[1], w[2], 1]); } }
  const V = p.cam, pr = p.proj, H = p.size ? p.size[1] : g.drawingBufferHeight, px = 0.5 * H * pr[1], hw = 0.0015 / pr[1], unit = H / 800;
  const xMax = 1.05 / pr[0], yMax = 1.05 / pr[1], y0 = -pr[2] / pr[1];
  n = 0;
  const A = [0, 0, 1], B = [0, 0, 1], C = [0, 0, 1], WHITE = [0.86, 0.92, 1.0];
  // (the sun's glare in the eye leaves no stars near it, and so no trails of them: as /stars.js washes them out, by p.sun, p.sunSize and p.sunSeen where it is given them)
  const sun = p.sun && p.sunSize > 0 ? p.sun : null, w2 = sun ? 36 * Math.min(p.sunSize, 1) * Math.min(p.sunSize, 1) * (p.sunSeen === undefined ? 1 : Math.max(0, Math.min(1, p.sunSeen))) : 0;
  for (const d of FIELD) {
    const cz = V[6] * d[0] + V[7] * d[1] + V[8] * d[2]; if (cz < 0.25) continue;
    const x = (V[0] * d[0] + V[1] * d[1] + V[2] * d[2]) / cz, y = (V[3] * d[0] + V[4] * d[1] + V[5] * d[2]) / cz;
    if (Math.abs(x) > xMax || Math.abs(y - y0) > yMax) continue;
    const r = Math.hypot(x, y); let a = d[3] * show * sstep(1.5, 14, r * Math.abs(sig) * px / unit);
    if (w2 > 0) { const qx = d[0] - sun[0], qy = d[1] - sun[1], qz = d[2] - sun[2], w = w2 / Math.max(qx * qx + qy * qy + qz * qz, 0.125 * w2 + 1e-6); a *= Math.exp(-w * w * w); }
    if (a < 0.01 || r < 1e-4) continue;
    const nx = -y / r * hw, ny = x / r * hw;
    A[0] = x - nx; A[1] = y - ny; B[0] = x + nx; B[1] = y + ny; C[0] = x * (1 + sig); C[1] = y * (1 + sig);
    tri(A, WHITE, a, B, WHITE, a, C, WHITE, 0);
  }
  if (!n) return;
  const wasBlend = g.isEnabled(g.BLEND), wasDepth = g.isEnabled(g.DEPTH_TEST);
  g.useProgram(prog);
  g.uniform4f(uProj, pr[0], pr[1], pr[2], 1); g.uniform2f(uDepth, 0, 0);
  g.bindBuffer(g.ARRAY_BUFFER, buf);
  g.bufferSubData(g.ARRAY_BUFFER, 0, verts.subarray(0, n));
  g.enableVertexAttribArray(0); g.enableVertexAttribArray(1); for (let i = 2; i < 5; i++) g.disableVertexAttribArray(i);
  g.vertexAttribPointer(0, 3, g.FLOAT, false, VERT * 4, 0);
  g.vertexAttribPointer(1, 4, g.FLOAT, false, VERT * 4, 12);
  g.disable(g.DEPTH_TEST); g.enable(g.BLEND); g.blendFunc(g.SRC_ALPHA, g.ONE);
  g.drawArrays(g.TRIANGLES, 0, n / VERT);
  g.disableVertexAttribArray(1); g.blendFunc(g.ONE, g.ONE);
  if (!wasBlend) g.disable(g.BLEND);
  if (wasDepth) g.enable(g.DEPTH_TEST);
}

window.driveFx = { init, step, draw, stars, lag, strength: K, kind: KIND, state: () => ({ idle, m, q, e, hm, hq, back: out.back, wide: out.wide, lurch: out.lurch, streak: out.streak, rings: kicks.length, charge: ch }) };
})();
