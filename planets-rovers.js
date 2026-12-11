// Mars's ROVERS (window.planetsRovers): two small machines standing where the real ones are. /planets.js fetches
// this file with Mars's real data (as it does /planets-moons.js), so the game's opening and a visit that never goes
// to Mars never load it; and hands it (A) the Mars world, the planets' projection (A.head) and the GPU's tools
// ship.js gave it (A.tools). If this file never comes, or cannot draw, Mars is exactly as it was.
//
// ── What is real, and what is not ────────────────────────────────────────────────────────────────────────────────
// THE PLACES are real. Where each landed, as NASA gives it (NASA GISS, "Mars24 Sunclock: Mars Landers",
// https://www.giss.nasa.gov/tools/mars24/help/landers.html, read 5 December 2026):
//   Perseverance (Mars 2020, with the Ingenuity helicopter): 18 February 2021, Jezero crater, 18.44° N 77.45° E
//     ("Octavia E. Butler Landing"), on the crater's floor at the foot of its river delta;
//   Curiosity (Mars Science Laboratory): 6 August 2012, Gale crater, 4.59° S 137.44° E ("Bradbury Landing"), on the
//     crater's floor north-west of its central mountain, Aeolis Mons (Mount Sharp).
// The craters' names are the International Astronomical Union's (Gazetteer of Planetary Nomenclature,
// https://planetarynames.wr.usgs.gov/: Jezero, feature 14300; Gale, feature 2071).
// THE MACHINES are drawn by hand here, a few hundred flat faces each and no picture, from the published sizes (NASA,
// "Perseverance Rover Components": 3 m long, 2.7 m wide, 2.2 m tall; six wheels of 52.6 cm, Curiosity's 50.8 cm and
// wider): six wheels on a rocker-bogie, the deck, the mast and its camera head, the arm folded at the front, the
// power unit slanting up at the back, the dish. Perseverance has the larger head and turret, and Ingenuity stands
// a little way off; Curiosity's deck is plainer and its wheels wider.
// THE SIZE is not real, and cannot be: at this world's scale a 3 m rover would be a ten-thousandth of a pixel. Each
// is drawn SIZE units long — some thousand times life, like the ship that lands beside it — which is wider than the
// river delta Perseverance climbed. Neither drives: each stands where it landed, with a short run of tracks behind
// it, and looks slowly about (not at all, where the visitor has asked for less motion). Nothing here is solid: the
// ship passes through.
//
// ── How ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// Mars's ground near the camera is a mesh of flat triangles some 0.19 units across, and a rover is a fraction of
// that: so each is stood on the very triangle that is DRAWN under it (the chunks ship.js is drawing say where their
// corners are; the height at each is Mars's own, as the chunk was built with): the most nearly level face within a
// cell of its true place (see place). Its shadow and its
// tracks are laid on the same triangles round it, by one small program that works out, for each point of ground,
// whether the sun's ray from it meets the machine (as ship.js does the ship's own shadow). Lit as Mars's ground is
// (the same sun, the same air: see /planets.js, kind 2).
// Costs nothing till Mars's ground is built and the camera is within NEAR units of one of them.
//
//   m.after(gl, o, seen)        called by ship.js when it has drawn Mars's ground: draws what is near. o: as
//                               /planets.js's draw has it (eye, cam, proj, depth, sun, sunR, time, shadeOf);
//                               seen: the near chunks drawn this frame ([chunk, …] each: where each is in the
//                               maps, x0 and z0, and how wide its cells are).
//   m.rover(key)                "jezero" or "gale": where one is, for a start (see ship.js's atRover) — undefined
//                               till Mars's heights have come, null if there is none of that name.
//   m.placeAt(p)                p: a place from Mars's centre in its own axes. If p is within 3 units of one and
//                               under 1.5 over its ground: { name, line, at } (what the readout's cue says of it,
//                               and where it is); else null.
(function(){
"use strict";
window.planetsRovers = function(A){
const m = A.mars, T = window.terrain, RAD = Math.PI / 180;
const SIZE = 0.08;                                    // how long one is drawn, units
const K = SIZE / 3.0;                                 // units to a metre of the model
const NEAR = 9, FADE = 7;                             // nothing is drawn from further off than this; all of it from nearer than that
const EASY = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
// key, the words the readout says, where (degrees north, degrees east), which way it faces (degrees east of north),
// and its kind (0: Perseverance's build; 1: Curiosity's). Perseverance faces the delta, west-north-west of where it
// landed; Curiosity the mountain, to its south-east.
const ROVERS = [
  { key: "jezero", name: "PERSEVERANCE", place: "JEZERO CRATER", since: 2021, lat: 18.44, lon: 77.45, head: 295, kind: 0, heli: [-5.2, 3.4] },
  { key: "gale", name: "CURIOSITY", place: "GALE CRATER", since: 2012, lat: -4.59, lon: 137.44, head: 140, toward: [-5.08, 137.85], kind: 1, heli: null },
];
const DIM = [{ r: 0.263, hw: 0.17, head: [0.24, 0.13, 0.14], turret: 0.26 }, { r: 0.254, hw: 0.21, head: [0.19, 0.11, 0.12], turret: 0.19 }];
const WZ = [1.15, 0.08, -1.05], WX = 1.15;            // the wheels: how far forward each pair is, and how far out, metres
const MAST = [0.55, 0.70];                            // the mast: where it stands on the deck (x, z)

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const own = d => [d[0], d[1], -d[2]];                 // a direction of /terrain.js's, in Mars's own axes (its pictures are laid as in a mirror, z for -z)
for (const r of ROVERS) {
  r.d = own(T.fromLatLon(r.lat, r.lon));
  r.north = unit(sub(own(T.fromLatLon(r.lat + 0.05, r.lon)), r.d)); r.east = unit(sub(own(T.fromLatLon(r.lat, r.lon + 0.05)), r.d));
  const h = r.head * RAD; r.way = unit(mad(r.north.map(v => v * Math.cos(h)), r.east, Math.sin(h)));
  r.at = r.d.map(v => v * m.R); r.put = null; r.show = 0; r.last = -1; r.line = r.place + "   \u00b7   SINCE " + r.since;
}

// ── The models ───────────────────────────────────────────────────────────────────────────────────────────────────
// Corners: a place (x right, y up from the ground, z forward: metres), the face's own slope, its colour, and what
// it is part of (0: the machine; 1: the mast's head, which turns; 2: a thin thing lit on both its sides).
const VV = 10;
function build(kind, heli){
  const v = [], D = DIM[kind];
  const tri = (a, b, c, col, part, from) => {
    let n = cross(sub(b, a), sub(c, a)); const l = len(n); if (l < 1e-9) return; n = n.map(x => x / l);
    if (from && dot(n, sub(a, from)) < 0) n = n.map(x => -x);            // (turned away from the middle of what it is a face of)
    for (const p of [a, b, c]) v.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], part || 0);
  };
  const quad = (a, b, c, d, col, part, from) => { tri(a, b, c, col, part, from); tri(a, c, d, col, part, from); };
  // a box: its middle and half its width, height and length; cols: one colour, or [sides, top]
  const box = (c, h, cols, part) => {
    const P = (i, j, k) => [c[0] + i * h[0], c[1] + j * h[1], c[2] + k * h[2]], side = cols.length === 2 ? cols[0] : cols, top = cols.length === 2 ? cols[1] : cols;
    quad(P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1), top, part, c); quad(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), side, part, c);
    quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), side, part, c); quad(P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1), side, part, c);
    quad(P(1, -1, -1), P(1, -1, 1), P(1, 1, 1), P(1, 1, -1), side, part, c); quad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), side, part, c);
  };
  // a beam from p to q, w wide and h deep
  const beam = (p, q, w, h, col, part) => {
    const d = unit(sub(q, p)), s = unit(Math.abs(d[1]) > 0.95 ? cross(d, [1, 0, 0]) : cross(d, [0, 1, 0])), u = cross(s, d), mid = mad(p, sub(q, p), 0.5);
    const C = (e, i, j) => [e[0] + s[0] * i * w / 2 + u[0] * j * h / 2, e[1] + s[1] * i * w / 2 + u[1] * j * h / 2, e[2] + s[2] * i * w / 2 + u[2] * j * h / 2];
    for (const [i0, j0, i1, j1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) quad(C(p, i0, j0), C(p, i1, j1), C(q, i1, j1), C(q, i0, j0), col, part, mid);
    quad(C(p, -1, -1), C(p, 1, -1), C(p, 1, 1), C(p, -1, 1), col, part, mid); quad(C(q, -1, -1), C(q, 1, -1), C(q, 1, 1), C(q, -1, 1), col, part, mid);
  };
  // a wheel: eight flat treads round an axle that lies across the machine; its outer face a paler hub
  const wheel = (x, z, r, hw, out) => {
    const c = [x, r, z], R8 = i => [Math.cos(i * 0.7853982 + 0.3927) * r, Math.sin(i * 0.7853982 + 0.3927) * r];
    for (let i = 0; i < 8; i++) {
      const a = R8(i), b = R8(i + 1);
      quad([x - hw, r + a[1], z + a[0]], [x + hw, r + a[1], z + a[0]], [x + hw, r + b[1], z + b[0]], [x - hw, r + b[1], z + b[0]], TYRE, 0, c);
      tri([x + out * hw, r, z], [x + out * hw, r + a[1], z + a[0]], [x + out * hw, r + b[1], z + b[0]], i % 2 ? HUB : HUB2, 0, c);
    }
  };
  if (heli) {                                          // Ingenuity: a small box on four splayed legs, two blades one over the other, a little panel on top
    for (const [i, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) beam([i * 0.06, 0.30, k * 0.06], [i * 0.34, 0.0, k * 0.34], 0.035, 0.035, LEG);
    box([0, 0.335, 0], [0.085, 0.085, 0.10], [GOLD, GOLD]); beam([0, 0.42, 0], [0, 0.66, 0], 0.03, 0.03, LEG);
    quad([-0.6, 0.53, -0.045], [0.6, 0.53, -0.045], [0.6, 0.53, 0.045], [-0.6, 0.53, 0.045], BLADE, 2); quad([-0.045, 0.60, -0.6], [0.045, 0.60, -0.6], [0.045, 0.60, 0.6], [-0.045, 0.60, 0.6], BLADE, 2);
    box([0, 0.67, 0], [0.21, 0.012, 0.085], [BLADE, PANEL]);
    return new Float32Array(v);
  }
  for (const s of [-1, 1]) {
    for (const z of WZ) wheel(s * WX, z, D.r, D.hw, s);
    // the rocker (from the front wheel up to its pivot on the body's side, and back down to the bogie's) and the bogie (the middle wheel and the rear one)
    const x = s * 0.93, F = [x, 0.34, WZ[0]], P = [x, 0.90, 0.22], B = [x, 0.56, -0.50], M = [x, 0.34, WZ[1]], R = [x, 0.34, WZ[2]];
    beam(F, P, 0.07, 0.09, STRUT); beam(P, B, 0.07, 0.09, STRUT); beam(B, M, 0.06, 0.08, STRUT); beam(B, R, 0.06, 0.08, STRUT);
    for (const z of WZ) beam([x, 0.30, z], [s * (WX - D.hw), 0.30, z], 0.07, 0.07, STRUT);     // (each wheel's own short axle)
  }
  box([0, 0.86, -0.05], [0.80, 0.20, 1.00], [BODY, BODY]);                    // the body
  box([0, 1.08, -0.05], [0.86, 0.025, 1.06], [EDGE, DECK]);                   // its deck
  box([0, 1.135, 0.22], [0.93, 0.025, 0.045], [STRUT, STRUT]);                // the bar across it that joins the two rockers
  beam([MAST[0], 1.10, MAST[1]], [MAST[0], 2.2 - 2 * D.head[1] - 0.02, MAST[1]], 0.09, 0.09, MASTC);   // the mast
  const hy = 2.2 - D.head[1];                                                 // its head: 2.2 m at its top, as the real one's
  box([MAST[0], hy, MAST[1] + 0.03], D.head, [WHITE, WHITE], 1);
  box([MAST[0] - 0.36 * D.head[0], hy + 0.15 * D.head[1], MAST[1] + 0.03 + D.head[2]], [0.44 * D.head[0], 0.62 * D.head[1], 0.012], [EYE, EYE], 1);   // its great eye
  box([MAST[0] + 0.52 * D.head[0], hy - 0.2 * D.head[1], MAST[1] + 0.03 + D.head[2]], [0.30 * D.head[0], 0.36 * D.head[1], 0.012], [EYE, EYE], 1);    // and the pair beside it
  beam([0, 0.98, -1.02], [0, 1.44, -1.66], 0.52, 0.50, RTG); beam([0, 1.40, -1.60], [0, 1.47, -1.70], 0.40, 0.38, STRUT);   // the power unit, slanting up behind
  beam([-0.62, 0.90, 1.02], [0.36, 0.84, 1.20], 0.11, 0.11, ARM);            // the arm, folded across the front
  box([0.36 + D.turret * 0.6, 0.84, 1.24], [D.turret, D.turret, 0.8 * D.turret], [TURRET, TURRET]);   // and the turret at its end
  for (let i = 0; i < 6; i++) {                                               // the dish: six-sided, flat on a short post behind the mast
    const a = i * 1.0471976, b = a + 1.0471976, c = [-0.44, 1.36, -0.50], r = 0.30;
    tri(c, [c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r], [c[0] + Math.cos(b) * r, c[1], c[2] + Math.sin(b) * r], DISH, 2);
  }
  beam([-0.44, 1.10, -0.50], [-0.44, 1.355, -0.50], 0.06, 0.06, MASTC);
  beam([0.62, 1.10, -0.84], [0.62, 1.46, -0.84], 0.07, 0.07, MASTC);         // the short aerial
  if (kind === 0) { box([-0.05, 0.90, 0.98], [0.34, 0.17, 0.05], [EYE, EYE]); box([-0.40, 1.16, 0.45], [0.18, 0.055, 0.22], [EDGE, STRUT]); box([0.30, 1.15, -0.55], [0.22, 0.045, 0.16], [EDGE, GOLD]); }   // Perseverance: the drill's carousel in its front, and more on its deck
  return new Float32Array(v);
}
const TYRE = [0.085, 0.082, 0.085], HUB = [0.30, 0.28, 0.27], HUB2 = [0.20, 0.19, 0.18], STRUT = [0.13, 0.125, 0.125], BODY = [0.46, 0.43, 0.40], DECK = [0.80, 0.78, 0.74], EDGE = [0.60, 0.57, 0.53];
const MASTC = [0.62, 0.60, 0.57], WHITE = [0.84, 0.83, 0.80], EYE = [0.035, 0.035, 0.045], RTG = [0.74, 0.73, 0.70], ARM = [0.52, 0.50, 0.48], TURRET = [0.34, 0.32, 0.31], DISH = [0.66, 0.50, 0.30];
const LEG = [0.16, 0.15, 0.15], GOLD = [0.62, 0.50, 0.30], BLADE = [0.07, 0.07, 0.075], PANEL = [0.05, 0.06, 0.13];

// ── Its programs ─────────────────────────────────────────────────────────────────────────────────────────────────
// The machine: every face one colour, worked out at its corners. u_m: the machine's own axes (and its size) in the
// system's; u_c: where it stands, from the eye; u_look: the mast's place, and how far its head is turned.
// (The ship's lamps, where ship.js has them — sky.pilot.lamp: its own light, worked out by its own formula, added to
// the sun's and the air's; where it has none, no light is added.)
const lampOf = () => typeof window !== "undefined" && window.sky && window.sky.pilot && window.sky.pilot.lamp && window.sky.pilot.lamp.glsl ? window.sky.pilot.lamp : null;
const VS = () => `attribute vec3 a_p; attribute vec3 a_n; attribute vec4 a_c;
uniform mat3 u_m, u_cam; uniform vec3 u_c; uniform vec4 u_look;
uniform vec3 u_L, u_lit, u_amb;   // toward the sun, in the machine's own axes; the sun's light there, and the air's
varying vec3 v_col;
` + A.head + (lampOf() ? lampOf().glsl : "vec3 lamp(vec3 P, vec3 n){ return vec3(0.0); }\n") + `void main(){
  vec3 p = a_p, n = a_n;
  if (a_c.a > 0.5 && a_c.a < 1.5) { vec2 q = p.xz - u_look.xy; p.xz = u_look.xy + vec2(q.x * u_look.z + q.y * u_look.w, q.y * u_look.z - q.x * u_look.w); n.xz = vec2(n.x * u_look.z + n.z * u_look.w, n.z * u_look.z - n.x * u_look.w); }
  float ndl = a_c.a > 1.5 ? abs(dot(n, u_L)) : max(dot(n, u_L), 0.0);
  v_col = pow(a_c.rgb * (u_lit * pow(ndl, 0.80) + u_amb * (0.62 + 0.38 * n.y) + lamp(p * ${K.toFixed(6)}, n) + 0.004), vec3(0.4545));   // (as Mars's ground is lit: see /planets.js)
  gl_Position = project((u_c + u_m * p) * u_cam);
}`;
const FS = `precision mediump float;
varying vec3 v_col; uniform float u_fade;
void main(){
  if (u_fade < 0.999 && fract(dot(floor(gl_FragCoord.xy), vec2(0.7548777, 0.5698403))) > u_fade) discard;   // (coming into sight: a few of its points, then more — nothing is laid over the ground half-seen)
  gl_FragColor = vec4(v_col, 1.0);
}`;
// Its shadow and its tracks: the ground's own triangles round it, laid again a hair over the ground, each point
// darkened by how much of the sun the machine hides from it (boxes, as ship.js takes the ship's hull for) and by
// the two lines its wheels have left behind it. Multiplied into the picture: what is drawn is how much of the
// ground's own colour is left.
const DVS = `attribute vec3 a_p;
uniform mat3 u_m, u_cam; uniform vec3 u_c;
varying vec3 v_l;
` + A.head + `void main(){ v_l = a_p; gl_Position = project((u_c + u_m * a_p) * u_cam); }`;
const DFS = ship => (ship ? ship.head : "") + `precision highp float;
varying vec3 v_l;
` + (ship ? ship.glsl : "") + `
uniform vec3 u_L, u_sh;           // toward the sun, in the machine's own axes; what is left of the ground's colour in its full shadow
uniform vec4 u_k;                 // units to a metre; how dark its tracks; how much of all this is drawn; the furthest from it anything is laid, units
uniform vec4 u_dim;               // half a wheel's width, its radius; half the head's width; the turret's half-width
uniform vec4 u_heli;              // where the helicopter stands, in the machine's own axes, metres (w 0: there is none)
float bx(vec3 o, vec3 d, vec3 lo, vec3 hi){
  vec3 a = (lo - o) / d, b = (hi - o) / d, t0 = min(a, b), t1 = max(a, b);
  float near = max(max(t0.x, t0.y), max(t0.z, 0.0)), far = min(t1.x, min(t1.y, t1.z));
  return 1.0 - smoothstep(0.0, 0.03 + 0.06 * near, far - near);
}
void main(){
  vec3 o = v_l / u_k.x; o.y = max(o.y, 0.0);
  float lit = 1.0, edge = 1.0 - smoothstep(0.80 * u_k.w, u_k.w, length(v_l.xz));
  if (u_L.y > 0.03 && edge > 0.0) {
    vec3 d = u_L + step(abs(u_L), vec3(1e-4)) * 2e-4, oc = o - vec3(0.0, 1.0, 0.0), c = oc - d * dot(oc, d);
    if (dot(c, c) < 6.5 && dot(oc, d) < 2.5) {           // (the ray passes near it: most of the ground's does not)
      float hw = u_dim.x, r = u_dim.y;
      lit = bx(o, d, vec3(-0.86, 0.64, -1.11), vec3(0.86, 1.11, 1.01));
      for (int i = 0; i < 3; i++) { float z = i == 0 ? ${WZ[0].toFixed(2)} : i == 1 ? ${WZ[1].toFixed(2)} : ${WZ[2].toFixed(2)};
        lit *= bx(o, d, vec3(${WX.toFixed(2)} - hw, 0.0, z - 0.9 * r), vec3(${WX.toFixed(2)} + hw, 2.0 * r, z + 0.9 * r)) * bx(o, d, vec3(-${WX.toFixed(2)} - hw, 0.0, z - 0.9 * r), vec3(-${WX.toFixed(2)} + hw, 2.0 * r, z + 0.9 * r)); }
      lit *= bx(o, d, vec3(0.88, 0.30, -1.05), vec3(0.98, 0.90, 1.15)) * bx(o, d, vec3(-0.98, 0.30, -1.05), vec3(-0.88, 0.90, 1.15));          // the rockers
      lit *= bx(o, d, vec3(${(MAST[0] - 0.045).toFixed(3)}, 1.10, ${(MAST[1] - 0.045).toFixed(3)}), vec3(${(MAST[0] + 0.045).toFixed(3)}, 2.0, ${(MAST[1] + 0.045).toFixed(3)}));   // the mast
      lit *= bx(o, d, vec3(${MAST[0].toFixed(2)} - u_dim.z, 1.95, ${(MAST[1] - 0.10).toFixed(2)}), vec3(${MAST[0].toFixed(2)} + u_dim.z, 2.2, ${(MAST[1] + 0.16).toFixed(2)}));              // its head
      lit *= bx(o, d, vec3(-0.26, 0.90, -1.72), vec3(0.26, 1.50, -1.05));                                                                    // the power unit
      lit *= bx(o, d, vec3(-0.66, 0.74, 1.0), vec3(0.36 + 1.6 * u_dim.w, 0.84 + u_dim.w, 1.30));                                             // the arm and its turret
    }
    if (u_heli.w > 0.5) { vec3 h = o - u_heli.xyz; h.y = max(h.y, 0.0); vec3 hc = h - vec3(0.0, 0.5, 0.0), cc = hc - d * dot(hc, d);
      if (dot(cc, cc) < 0.6) lit *= bx(h, d, vec3(-0.085, 0.25, -0.10), vec3(0.085, 0.42, 0.10)) * bx(h, d, vec3(-0.6, 0.52, -0.045), vec3(0.6, 0.545, 0.045)) * bx(h, d, vec3(-0.045, 0.59, -0.6), vec3(0.045, 0.615, 0.6)) * bx(h, d, vec3(-0.21, 0.655, -0.085), vec3(0.21, 0.68, 0.085)); }
  }
  // its tracks: two lines, a wheel wide, from under it back the way it came; fading out
  float ax = abs(abs(o.x) - ${WX.toFixed(2)}), tr = (1.0 - smoothstep(u_dim.x - 0.05, u_dim.x + 0.07, ax)) * smoothstep(-8.5, -4.0, o.z) * (1.0 - smoothstep(1.2, 1.5, o.z)) * (1.0 - smoothstep(0.5, 1.4, abs(v_l.y / u_k.x)));   // (…and where the ground leaves the plane it stands on — a wall behind it, at twelve times life — they are not carried up it)
  if (lit > 0.999 && tr < 0.004) discard;                 // (nothing of it falls here)
  vec3 left = mix(vec3(1.0), u_sh, (1.0 - lit) * edge * u_k.z${ship ? " * shipShade(v_l)" : ""}) * (1.0 - u_k.y * tr * edge * u_k.z);   // (where the ship's own shadow lies the sun is gone already: this one takes nothing more)
  gl_FragColor = vec4(left, 1.0);
}`;

let job = null, progs, bufs = null;
function ready(gl){
  const t = A.tools();
  if (progs !== undefined) return !!progs;
  if (!t || !t.later) return false;
  if (!job) { job = [t.later(VS(), FS, ["a_p", "a_n", "a_c"]), t.later(DVS, DFS(t.ship), ["a_p"])]; return false; }   // (made without holding a frame up for them)
  const a = job[0].done(), b = job[1].done();
  if (a === undefined || b === undefined) return false;
  job = null; progs = a && b ? [a, b] : null;
  if (progs) {
    bufs = { model: [0, 1].map(k => { const d = build(k), buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); return { buf, n: d.length / VV }; }), decal: gl.createBuffer() };
    const h = build(0, true); bufs.heli = { buf: gl.createBuffer(), n: h.length / VV }; gl.bindBuffer(gl.ARRAY_BUFFER, bufs.heli.buf); gl.bufferData(gl.ARRAY_BUFFER, h, gl.STATIC_DRAW);
  }
  return !!progs;
}

// ── The ground under one ─────────────────────────────────────────────────────────────────────────────────────────
// Mars's maps: six faces side by side (see ship.js's onGlobe, which the tools hand on). Each face's own axes are
// found from it once, and with them where a direction is in the maps (and on which face).
let faces = null;
function mapOf(d, out){
  const t = A.tools();
  if (!faces) { faces = []; const p = [0, 0, 0], e = 0.02;
    for (let f = 0; f < 6; f++) { const x = t.faceX(f), N = unit(t.onGlobe(m, x, 0, p)), a = unit(t.onGlobe(m, x + e, 0, p)), b = unit(t.onGlobe(m, x, e, p));
      faces.push([unit(mad(a.map(v => v / dot(a, N)), N, -1)), unit(mad(b.map(v => v / dot(b, N)), N, -1)), N, x]); } }
  let best = 0, most = -2;
  for (let f = 0; f < 6; f++) { const c = dot(d, faces[f][2]); if (c > most) { most = c; best = f; } }
  const F = faces[best], w = dot(d, F[2]);
  out[0] = F[3] + m.R * Math.atan(dot(d, F[0]) / w); out[1] = m.R * Math.atan(dot(d, F[1]) / w); out[2] = best;
  return out;
}
// The ground that is DRAWN near the camera: a mesh of square cells CELLS to a chunk's side (ship.js's N; a chunk
// that is being drawn says how wide its own are, and is believed), each cut in two flat triangles along the
// diagonal from its corner (x + cell, z) to (x, z + cell); the height at a corner is Mars's own (m.land: what the
// chunk was built with — see ship.js's buildGround). The triangle with its right angle at the cell's low corner
// (low) or at its high one, in Mars's own axes from its centre, into g3: the right angle first.
const CELLS = 40, g3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], gp = [0, 0, 0];
function corners(X, Z, cell, low){
  const t = A.tools(), at = (x, z, out) => { t.onGlobe(m, x, z, gp); const k = (m.R + m.land(gp)) / m.R; out[0] = gp[0] * k; out[1] = gp[1] * k; out[2] = gp[2] * k; };
  if (low) { at(X, Z, g3[0]); at(X + cell, Z, g3[1]); at(X, Z + cell, g3[2]); } else { at(X + cell, Z + cell, g3[0]); at(X, Z + cell, g3[1]); at(X + cell, Z, g3[2]); }
}
const onFace = (u, v) => [0, 1, 2].map(k => g3[0][k] + u * (g3[1][k] - g3[0][k]) + v * (g3[2][k] - g3[0][k]));
const upOf = O => { let U = unit(cross(sub(g3[1], g3[0]), sub(g3[2], g3[0]))); if (dot(U, O) < 0) U = U.map(x => -x); return U; };
// The drawn ground at a place (a direction from Mars's centre): the point of the mesh under it, and the mesh's slope there.
function ground(d, cell){
  const q = mapOf(d, [0, 0, 0]), gx = faces[q[2]][3] - m.half, i = Math.floor((q[0] - gx) / cell), j = Math.floor((q[1] + m.half) / cell), u = (q[0] - gx) / cell - i, v = (q[1] + m.half) / cell - j, low = u + v <= 1;
  corners(gx + i * cell, -m.half + j * cell, cell, low);
  const O = onFace(low ? u : 1 - u, low ? v : 1 - v); return { O, U: upOf(O), x: q[0], z: q[1] };
}
// Where one stands, worked out once (and again only if the mesh's cells turn out another size): on ONE face of the
// drawn ground, the whole of it — its own face if that slopes twelve degrees or less, else the face among
// those round its true place that is the most nearly so and the least far (the real machines stand on plains; at twelve times life a real two-degree slope is a hillside, and
// nothing here is truer than the map's own cell, some 17 km) — facing as nearly the way it is told as lets its tracks
// lie on the ground behind it; the helicopter a few metres off; and the ground's triangles round it, for its shadow
// and tracks. Mars's heights are asked whether or not its ground has yet taken the smooth ball's place.
const DEC = 2, xz = [0, 0, 0];
function place(r, cell){
  if (r.put && r.put.cell === cell) return r.put;
  const was = m.solid; m.solid = true;
  try {
    mapOf(r.d, xz);
    const gx = faces[xz[2]][3] - m.half, i0 = Math.floor((xz[0] - gx) / cell), j0 = Math.floor((xz[1] + m.half) / cell), fit = 1.95 * K / cell, IN = 0.2929;   // (fit: how far from the triangle's edges its middle must be, in cells — its wheels reach 1.95 m from its middle)
    // which way it faces from a place: toward what it is told to face (r.toward: the highest ground the game has near
    // a named place), or as it is told (r.head) turned by as little as lays its tracks most nearly on the ground;
    // and how far the ground behind it, where its tracks lie, leaves the plane it stands on (as a slope)
    const compass = (h, U) => { const a = h * RAD, w = mad(r.north.map(x => x * Math.cos(a)), r.east, Math.sin(a)); return unit(mad(w, U, -dot(w, U))); };
    const climbOf = (O, U, F) => { let c = 0; for (const back of [3.5, 6, 8.5]) { const g = ground(unit(mad(O, F, -back * K)), cell); c = Math.max(c, Math.abs(dot(sub(g.O, O), U)) / (back * K)); } return c; };
    const facing = (O, U) => {
      if (r.aim) { const w = sub(r.aim, O), h = Math.atan2(dot(w, r.east), dot(w, r.north)) / RAD; return { head: (h + 360) % 360, climb: climbOf(O, U, compass(h, U)) }; }
      let head = r.head, least = 1e9, climb = 0;
      for (const turn of [0, 20, -20, 40, -40, 60, -60, 80, -80]) { const c = climbOf(O, U, compass(r.head + turn, U)), sc = c + 0.0012 * Math.abs(turn); if (sc < least) { least = sc; head = r.head + turn; climb = c; } }
      return { head, climb };
    };
    if (r.toward && !r.aim) {                              // (the summit it faces: the highest ground the game has within half a degree of the named place)
      let top = -1e9;
      for (let a = -0.5; a <= 0.5; a += 0.0625) for (let c = -0.5; c <= 0.5; c += 0.0625) { const d = own(T.fromLatLon(r.toward[0] + a, r.toward[1] + c)), h = m.land(d.map(x => x * m.R)); if (h > top) { top = h; r.aim = d.map(x => x * (m.R + h)); r.aimAt = [r.toward[0] + a, r.toward[1] + c, h]; } }
    }
    let best = null;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) for (const low of [true, false]) {
      const X = gx + (i0 + di) * cell, Z = -m.half + (j0 + dj) * cell;
      let u = (xz[0] - X) / cell, v = (xz[1] - Z) / cell; if (!low) { u = 1 - u; v = 1 - v; }
      if (fit >= IN) u = v = IN;                             // (it only just fits, or does not: the middle of the face)
      else for (let k = 0; k < 6; k++) { u = Math.max(u, fit); v = Math.max(v, fit); const over = u + v - (1 - 1.41421 * fit); if (over > 0) { u -= over / 2; v -= over / 2; } }
      corners(X, Z, cell, low);
      const O = onFace(u, v), U = upOf(O), off = Math.hypot((low ? u : 1 - u) * cell + X - xz[0], (low ? v : 1 - v) * cell + Z - xz[1]), tilt = Math.acos(Math.min(1, dot(U, unit(O)))), f = facing(O, U);
      const score = Math.max(tilt - 0.21, 0) + 0.9 * off + (r.aim ? 0 : 1.5 * Math.max(f.climb - 0.12, 0));   // (twelve degrees of slope and under are as good as level: it is moved only off what is steeper; and one free to turn, off ground whose rise behind it no turn avoids)
      if (!best || score < best.score) best = { score, O, U, off, X, Z, head: f.head, climb: f.climb };
    }
    const { O, U, head } = best, F = compass(head, U); let R = compass(head + 90, U); R = unit(mad(R, F, -dot(R, F)));
    const put = { cell, O, U, F, R, head, off: best.off, tilt: Math.acos(Math.min(1, dot(U, unit(O)))) / RAD, heli: null, tris: null, mid: null, saw: -1, n: 0, dec: null, reach: Math.min((DEC + 0.25) * cell * 0.82, 10.5 * K) };
    // the ground's triangles round it (each: its three corners, in the machine's own axes; and its middle in the maps, by which it is known whether that ground is being drawn)
    const tris = [], mid = [], lift = 0.0009;
    for (let dj = -DEC; dj <= DEC; dj++) for (let di = -DEC; di <= DEC; di++) for (const low of [true, false]) {
      const X = best.X + di * cell, Z = best.Z + dj * cell; if (Math.abs(X + cell / 2 - faces[xz[2]][3]) > m.half || Math.abs(Z + cell / 2) > m.half) continue;   // (off the edge of this face of the maps)
      corners(X, Z, cell, low);
      const cx = (g3[0][0] + g3[1][0] + g3[2][0]) / 3 - O[0], cy = (g3[0][1] + g3[1][1] + g3[2][1]) / 3 - O[1], cz = (g3[0][2] + g3[1][2] + g3[2][2]) / 3 - O[2];
      if (Math.hypot(cx, cy, cz) > put.reach + 0.5 * cell) continue;   // (too far from it for its shadow or its tracks to reach: not laid)
      for (let k = 0; k < 3; k++) { const d = sub(g3[k], O); tris.push(dot(d, R), dot(d, U) + lift, dot(d, F)); }
      mid.push(X + (low ? 0.3 : 0.7) * cell, Z + (low ? 0.3 : 0.7) * cell);
    }
    put.tris = new Float32Array(tris); put.mid = mid; put.dec = new Float32Array(tris.length);
    if (r.heli) {                                          // the helicopter: a few metres off, on the ground that is drawn there
      const g = ground(unit(mad(mad(O, R, r.heli[0] * K), F, r.heli[1] * K)), cell), HF = unit(mad(F, g.U, -dot(F, g.U))); let HR = mad(R, g.U, -dot(R, g.U)); HR = unit(mad(HR, HF, -dot(HR, HF)));
      const d = sub(g.O, O); put.heli = { O: g.O, U: g.U, F: HF, R: HR, at: [dot(d, R) / K, dot(d, U) / K, dot(d, F) / K], x: g.x, z: g.z };
    }
    mapOf(unit(O), xz); put.x = xz[0]; put.z = xz[1]; r.at = O;
    return r.put = put;
  } finally { m.solid = was; }
}
// Whether the ground at a place in the maps is being drawn as near ground (the chunks ship.js is drawing now):
// how wide that chunk's cells are, or 0.
function drawn(seen, x, z){
  for (const e of seen) { const c = e[0]; if (c.b === m && c.cell && x >= c.x0 && x < c.x0 + m.ch && z >= c.z0 && z < c.z0 + m.ch) return c.cell; }
  return 0;
}
// One, if the ground under it is being drawn: where it stands, and (afresh whenever the chunks drawn are others)
// which of the triangles round it are drawn too.
function stand(r, seen){
  let p = r.put || place(r, m.ch / CELLS);
  const cell = drawn(seen, p.x, p.z);
  if (!cell) return null;
  if (Math.abs(cell - p.cell) > 1e-6) p = place(r, cell);
  if (p.saw !== seen.length) { p.saw = seen.length; let q = 0;
    for (let k = 0; k < p.mid.length; k += 2) if (drawn(seen, p.mid[k], p.mid[k + 1])) { for (let a = 0; a < 9; a++) p.dec[q + a] = p.tris[(k / 2) * 9 + a]; q += 9; }
    p.n = q / 3; }
  return p;
}

// ── Drawing ──────────────────────────────────────────────────────────────────────────────────────────────────────
// How far the mast's head is turned, radians: it looks one way, holds, and turns slowly to another.
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function look(t, i){
  if (EASY) return 0.35 - 0.7 * i;
  const T0 = 11, k = Math.floor(t / T0 + 0.37 * i), f = (t / T0 + 0.37 * i) - k, a = (hash(k + 17 * i) - 0.5) * 2.0, b = (hash(k + 1 + 17 * i) - 0.5) * 2.0;
  return a + (b - a) * sstep(0.55, 1.0, f);
}
const m3 = new Float32Array(9), lit3 = [0, 0, 0], amb3 = [0, 0, 0], sh3 = [0, 0, 0];
const outof = v => [0, 1, 2].map(k => m.ax[0][k] * v[0] + m.ax[1][k] * v[1] + m.ax[2][k] * v[2]);   // from Mars's own axes to the system's
const into = v => [dot(v, m.ax[0]), dot(v, m.ax[1]), dot(v, m.ax[2])];
function setM(gl, u, X, Y, Z, k){ const a = outof(X), b = outof(Y), c = outof(Z); for (let i = 0; i < 3; i++) { m3[i] = a[i] * k; m3[3 + i] = b[i] * k; m3[6 + i] = c[i] * k; } gl.uniformMatrix3fv(u, false, m3); }
function after(gl, o, seen){
  after.drawn = 0;
  after.why = after.off ? "off" : m.rise < 1 ? "rising" : !m.eye ? "no eye" : "";
  if (after.why) return;
  let any = false;
  for (const r of ROVERS) { const e = m.eye; r.far = Math.hypot(e[0] - r.at[0], e[1] - r.at[1], e[2] - r.at[2]); if (r.far < NEAR + 1) any = true; else r.show = 0; }
  if (!any) { after.why = "far"; return; }
  if (!ready(gl)) { after.why = progs === null ? "no program" : "making"; return; }
  let drew = false;
  for (let i = 0; i < ROVERS.length; i++) {
    const r = ROVERS[i]; if (r.far >= NEAR + 1) continue;
    const p = stand(r, seen);
    if (!p) { r.show = 0; after.why = "no near ground"; continue; }                    // (the near ground under it is not built yet, or is behind the camera)
    const dt = r.last < 0 ? 0 : clamp(o.time - r.last, 0, 0.1); r.last = o.time; r.show = Math.min(1, r.show + dt * 1.6);
    const C = [0, 1, 2].map(k => m.pos[k] - o.eye[k]), c = mad(C, outof(p.O), 1), far = len(c), fade = r.show * (1 - sstep(FADE, NEAR, far));
    if (fade <= 0.004) continue;
    // the light there, as Mars's ground has it: the sun (less what of it the Earth hides, once a round of Mars's track), and the air's
    const toS = sub(sub(o.sun, m.pos), outof(p.O)), sd = len(toS), Lo = into(toS.map(x => x / sd)), up = unit(p.O), dL = dot(up, Lo), soft = Math.max(Math.asin(Math.min(1, o.sunR / sd)), 0.02), day = sstep(-soft, soft, dL);
    const sh = o.shadeOf ? o.shadeOf(m) : null, seenSun = sh ? sunSeen(sub(o.sun, mad(m.pos, outof(p.O), 1)), o.sunR, sub(sh.by.pos, mad(m.pos, outof(p.O), 1)), sh.by.R) : 1;
    const S = [1.55 * seenSun + 0.10 * (sh ? sh.red : 0) * Math.pow(1 - seenSun, 6), 1.46 * seenSun + 0.022 * (sh ? sh.red : 0) * Math.pow(1 - seenSun, 6), 1.32 * seenSun + 0.010 * (sh ? sh.red : 0) * Math.pow(1 - seenSun, 6)];
    const airLit = clamp(Math.max(S[0], S[1]) / 1.46, 0.05, 1), air = airLit * sstep(-0.15, 0.25, dL), AIR = [0.118, 0.078, 0.054];
    const L = [dot(Lo, p.R), dot(Lo, p.U), dot(Lo, p.F)], gl0 = Math.pow(0.25 * Math.max(dL, 0) + 0.75 * Math.max(L[1], 0), 0.80) * day;
    for (let k = 0; k < 3; k++) { lit3[k] = S[k] * day; amb3[k] = AIR[k] * air; sh3[k] = Math.pow((amb3[k] + 0.004) / (S[k] * gl0 + amb3[k] + 0.004), 0.4545); }
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    // its shadow and tracks, on the ground
    if (p.n) { const D = progs[1], u = D.u;
      gl.useProgram(D.p);
      gl.uniform4f(u.proj, o.proj[0], o.proj[1], o.proj[2], 1); gl.uniform2f(u.depth, o.depth[0], o.depth[1]); gl.uniformMatrix3fv(u.cam, false, o.cam);
      gl.uniform3f(u.c, c[0], c[1], c[2]); setM(gl, u.m, p.R, p.U, p.F, 1);
      gl.uniform3f(u.L, L[0], L[1], L[2]); gl.uniform3f(u.sh, sh3[0], sh3[1], sh3[2]);
      if (u.ship) { const X = outof(p.R), Y = outof(p.U), Z = outof(p.F); A.tools().ship.tell(gl, u, [0, 1, 2].map(k => o.eye[k] + c[k]), v => [dot(v, X), dot(v, Y), dot(v, Z)]); }   // (the ship's own shadow, in this machine's axes: see ship.js)
      gl.uniform4f(u.k, K, 0.15 * (0.35 + 0.65 * day) * (1 - sstep(3.5, 6.5, far)), fade, p.reach);
      gl.uniform4f(u.dim, DIM[r.kind].hw, DIM[r.kind].r, DIM[r.kind].head[0], DIM[r.kind].turret);
      if (p.heli && drawn(seen, p.heli.x, p.heli.z)) gl.uniform4f(u.heli, p.heli.at[0], p.heli.at[1], p.heli.at[2], 1); else gl.uniform4f(u.heli, 0, 0, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, bufs.decal); gl.bufferData(gl.ARRAY_BUFFER, p.dec.subarray(0, p.n * 3), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ZERO); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -3);
      gl.drawArrays(gl.TRIANGLES, 0, p.n);
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.BLEND); gl.depthMask(true);
    }
    // the machine; and the helicopter
    const M = progs[0], u = M.u, ang = look(o.time + (after.ahead || 0), i);   // (ahead: for tests — the head as it will be that many seconds on, with everything else as it is)
    gl.useProgram(M.p);
    gl.uniform4f(u.proj, o.proj[0], o.proj[1], o.proj[2], 1); gl.uniform2f(u.depth, o.depth[0], o.depth[1]); gl.uniformMatrix3fv(u.cam, false, o.cam);
    gl.uniform3f(u.lit, lit3[0], lit3[1], lit3[2]); gl.uniform3f(u.amb, amb3[0], amb3[1], amb3[2]); gl.uniform1f(u.fade, fade);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
    const lamp = u.lamp ? lampOf() : null;
    const one = (B, q, c1, Lq, turn) => {
      if (lamp) { const X = outof(q.R), Y = outof(q.U), Z = outof(q.F); lamp.tell(gl, u, [0, 1, 2].map(k => o.eye[k] + c1[k]), v => [dot(v, X), dot(v, Y), dot(v, Z)]); }
      gl.uniform3f(u.c, c1[0], c1[1], c1[2]); setM(gl, u.m, q.R, q.U, q.F, K); gl.uniform3f(u.L, Lq[0], Lq[1], Lq[2]);
      gl.uniform4f(u.look, MAST[0], MAST[1], Math.cos(turn), Math.sin(turn));
      gl.bindBuffer(gl.ARRAY_BUFFER, B.buf); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VV * 4, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, VV * 4, 12); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, VV * 4, 24);
      gl.drawArrays(gl.TRIANGLES, 0, B.n); after.drawn += B.n;
    };
    one(bufs.model[r.kind], p, c, L, ang);
    if (p.heli && drawn(seen, p.heli.x, p.heli.z)) one(bufs.heli, p.heli, mad(C, outof(p.heli.O), 1), [dot(Lo, p.heli.R), dot(Lo, p.heli.U), dot(Lo, p.heli.F)], 0);
    gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
    drew = true;
  }
  if (drew) { gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enableVertexAttribArray(0); }   // (as the ground left it)
}
// How much of the sun's disc is seen from a place past a world that may stand before it (s, b: the sun and that
// world from the place; their radii): where two circles overlap, as ship.js's shader has it.
function sunSeen(s, sR, b, bR){
  const ls = len(s), lb = len(b), rs = Math.asin(Math.min(1, sR / ls)), rb = Math.asin(Math.min(1, bR / lb)), d = Math.max(Math.acos(clamp(dot(s, b) / (ls * lb), -1, 1)), 1e-5);
  if (d >= rs + rb) return 1;
  if (d <= Math.abs(rb - rs)) return rb >= rs ? 0 : 1 - rb * rb / (rs * rs);
  const over = rs * rs * Math.acos(clamp((d * d + rs * rs - rb * rb) / (2 * d * rs), -1, 1)) + rb * rb * Math.acos(clamp((d * d + rb * rb - rs * rs) / (2 * d * rb), -1, 1)) - 0.5 * Math.sqrt(Math.max((rs + rb - d) * (d + rs - rb) * (d - rs + rb) * (d + rs + rb), 0));
  return clamp(1 - over / (Math.PI * rs * rs), 0, 1);
}

m.after = (gl, o, seen) => { try { after(gl, o, seen); } catch (e) { after.off = true; try { gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.BLEND); gl.depthMask(true); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); } catch (e2) {} } };   // (should it ever fail: no rovers, and Mars as it was)
m.rover = key => { const r = ROVERS.find(q => q.key === key); if (!r) return null; if (!m.terra) return undefined; const p = place(r, m.ch / CELLS); return { name: r.name, at: unit(p.O), nose: p.F.slice() }; };
m.placeAt = p => {
  if (!m.terra) return null;
  for (const r of ROVERS) {
    const l = Math.hypot(p[0], p[1], p[2]), dx = p[0] - r.d[0] * l, dy = p[1] - r.d[1] * l, dz = p[2] - r.d[2] * l;
    if (dx * dx + dy * dy + dz * dz > 12) continue;       // (nowhere near: nothing more is asked)
    const O = place(r, m.ch / CELLS).O, d = Math.hypot(p[0] - O[0], p[1] - O[1], p[2] - O[2]);
    if (d < 3 && l - len(O) < 1.5) return r;
  }
  return null;
};
return window.planetsRovers.made = { rovers: ROVERS, size: SIZE, after, build, why: () => after.why, state: () => ROVERS.map(r => ({ key: r.key, far: r.far, show: r.show, stood: !!r.put, tris: r.put ? r.put.n / 3 : 0, off: r.put ? r.put.off : -1, tilt: r.put ? r.put.tilt : -1, head: r.put ? r.put.head : r.head })) };
};
})();
