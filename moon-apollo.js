// The Apollo LANDERS (window.moonApollo): a lunar module and the flag beside it, standing where each of the six
// landings was. ship.js fetches this file the first time the ship comes near the Moon and not before, so the game's
// opening and a visit that never goes to the Moon never load it; and hands it (A) the Moon, and a kit of its own
// tools (A.kit). If this file never comes, or cannot draw, the Moon is exactly as it was.
//
// ── What is real, and what is not ────────────────────────────────────────────────────────────────────────────────
// THE PLACES are real. Where each lunar module stands, as found in Lunar Reconnaissance Orbiter images (NASA
// NSSDCA, "Apollo Landing Site Coordinates", https://nssdc.gsfc.nasa.gov/planetary/lunar/lunar_sites.html, after
// Wagner et al., Icarus 283, 2017; read 5 December 2026), degrees north and east — see SITES.
// THE LANDER is drawn by hand here, some five hundred flat faces and no picture, from its published sizes (NSSDCA,
// the Apollo 11 Lunar Module's record, 1969-059C): a descent stage that is an octagon 4.2 m across and 1.7 m thick,
// held 1.5 m off the ground on four legs with round pads 9.4 m apart at their far edges, a 1 m engine skirt under
// it, a ladder and a small platform on the forward leg; on it the ascent stage, about 2.8 m high and 4.0 by 4.3 m,
// with its hatch, the two triangular windows over it, the dishes and aerials on its top and a cluster of thrusters
// at each corner. It is drawn AS IT STOOD DURING THE MISSION. What is there today is the descent stage alone: the
// ascent stage flew the crew back up.
// THE FLAG: a 3 by 5 foot nylon flag on a gold pole, held out by a rod through its top hem, there being no air to
// fly it (Platoff, "Where No Flag Has Gone Before", NASA CR-188251, in the Apollo Lunar Surface Journal). It does
// not wave. Apollo 11's stood 10.7 m from the lander's centre, to its north-west, its rod pointing 24 degrees south
// of east and not quite pulled out — which gave it its ripple — the lander itself turned 13.3 degrees
// counterclockwise from east-west with its ladder to the west (ALSJ, "Apollo 11 Photogrammetry", 4.4). That flag was
// blown over by the engine as the crew left; the other five still stand and throw shadows (LROC, "Question
// Answered!", 27 July 2012). All six are drawn standing, as they stood while their crews were there.
// THE SIZE is not real, and cannot be: at this Moon's scale a 9 m lander would be a ten-thousandth of a unit. It is
// drawn SIZE units across its feet — over a thousand times life, like the ship that lands beside it — and the flag
// at its true bearing and distance, at TWICE the lander's scale (FLAG): to scale it is a tenth of the lander's
// width, too small to be read as a flag. And each stands not on the very spot but on the nearest clean
// level ground to it (see spot): the Moon's small craters here are made up, and as big as the drawn lander.
// Nothing here is solid: the ship passes through.
//
//   moon.after(gl, close)   called by ship.js when it has drawn the Moon's ground: draws what is near.
//   moon.site(key)          "apollo11" …: where one stands, for a start beside it (see ship.js's atApollo) —
//                           undefined until it has been stood, null if there is none of that name.
//   moon.placeAt(p)         p: a place from the Moon's centre in its own axes. A lander's name and a line about it,
//                           if p is low and near one (for the readout's cue); else null.
(function(){
"use strict";
window.moonApollo = function(A){
const m = A.moon, kit = A.kit, RAD = Math.PI / 180;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const SIZE = 0.16;                                    // how far across its feet one is drawn, units
const K = SIZE / 9.4;                                 // units to a metre of the model
const FLAG = 2;                                       // the flag: how many times its true size beside the lander — TWICE, the one thing here not to the lander's scale: at its true size (a tenth of the lander's width) it is too small to be read as a flag
const NEAR = 9, FADE = 7;                             // nothing is drawn from further off than this; all of it from nearer than that
const SHADE = [3.5, 5];                               // its shadow on the ground: whole from nearer than the first, none from beyond the second
const SAY = 3, LOW = 1.5, FAR = 0.3;                  // the cue: within this of it, and no higher over it; and how far from the true spot one may be stood
// key; the readout's two lines; where (degrees north, east); which way its ladder faces (degrees east of north);
// its flag: bearing and distance from the lander's centre (degrees, metres), which way its rod points, how far the
// cloth is held out (metres); sun: how high the sun stood while its crew was out, degrees (the start beside it has
// it so). Apollo 11's are measured (ALSJ, "Apollo 11 Photogrammetry"). Of the others the journal's flag pages give:
// 12, between its west and north legs, the lander turned 10 degrees clockwise, the rod's latch failed and the flag
// hung down its pole (droop); 14, north-west; 15, 11 m off on azimuth 30, pointing about 67; 16, north-west, pointing
// somewhat north of west; 17, a flag a fifth larger (it had flown in Mission Control), pointing east. What those
// pages do not give — a distance for 12, 14, 16 and 17, a bearing for 17, the other landers' headings — is placed
// by hand here (mine), like the rest of each crew's camp, which is not drawn.
const SITES = [
  { key: "apollo11", name: "APOLLO 11", line: "TRANQUILITY BASE   \u00b7   JULY 1969", lat: 0.67416, lon: 23.47314, head: 256.7, flag: [309, 10.7, 114, 1.18], sun: 14.7 },
  { key: "apollo12", name: "APOLLO 12", line: "OCEAN OF STORMS   \u00b7   NOVEMBER 1969", lat: -3.0128, lon: -23.4219, head: 280, flag: [325, 11, 110, 1.30], droop: 72, mine: "distance", sun: 9 },
  { key: "apollo14", name: "APOLLO 14", line: "FRA MAURO   \u00b7   FEBRUARY 1971", lat: -3.64589, lon: -17.47194, head: 270, flag: [305, 12, 110, 1.30], mine: "distance, heading", sun: 16 },
  { key: "apollo15", name: "APOLLO 15", line: "HADLEY RILLE   \u00b7   JULY 1971", lat: 26.13239, lon: 3.63330, head: 270, flag: [30, 11, 67, 1.30], mine: "heading", sun: 14 },
  { key: "apollo16", name: "APOLLO 16", line: "DESCARTES HIGHLANDS   \u00b7   APRIL 1972", lat: -8.9734, lon: 15.5011, head: 270, flag: [315, 12, 290, 1.30], mine: "distance, heading", sun: 14 },
  { key: "apollo17", name: "APOLLO 17", line: "TAURUS-LITTROW   \u00b7   DECEMBER 1972", lat: 20.1911, lon: 30.7723, head: 270, flag: [330, 12, 90, 1.30], big: 1.2, mine: "bearing, distance, heading", sun: 14 },
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// A latitude and longitude, in the Moon's own axes: x toward the Earth, y north (as ship.js's ground has them).
const ll = (lat, lon) => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD)];
const compass = (r, deg) => mad(r.north.map(v => v * Math.cos(deg * RAD)), r.east, Math.sin(deg * RAD));   // a bearing there, as a direction along the ground
for (const r of SITES) {
  r.d = ll(r.lat, r.lon); r.true = r.d.map(v => v * m.R);
  r.north = unit(sub(ll(r.lat + 0.05, r.lon), r.d)); r.east = unit(sub(ll(r.lat, r.lon + 0.05), r.d));
  r.at = r.true; r.put = null; r.show = 0; r.last = -1; r.clear = 1; r.ring = 0; r.will = 0; r.best = null; r.far = 1e9; r.fk = FLAG * (r.big || 1); r.buf = r.flag[3] + "/" + (r.droop || 0);
}

// ── The model ────────────────────────────────────────────────────────────────────────────────────────────────────
// Corners: a place (x to its right, y up from the ground, z forward, the way its ladder faces: metres), the face's
// own slope, its colour, and what it is (0: the lander; 2: a thin thing lit on both its sides; 3: the flag's cloth,
// whose "colour" is where on the flag the corner is, and how its fold there takes the light).
const VV = 10;
const GOLD = [0.78, 0.50, 0.13], GOLD2 = [0.66, 0.40, 0.10], GOLD3 = [0.86, 0.60, 0.20], BLACK = [0.035, 0.035, 0.04], DARK = [0.10, 0.10, 0.105], GREY = [0.50, 0.50, 0.48], G2 = [0.42, 0.42, 0.41], G3 = [0.58, 0.58, 0.56], PALE = [0.66, 0.66, 0.64];
const GLASS = [0.02, 0.025, 0.04], STRUT = [0.52, 0.42, 0.22], PAD = [0.70, 0.56, 0.26], POLE = [0.80, 0.62, 0.22], DISH = [0.66, 0.66, 0.64], SKIRT = [0.16, 0.15, 0.15];
function build(flagOnly, span, droop){
  const v = [];
  const tri = (a, b, c, col, part, from) => {
    let n = cross(sub(b, a), sub(c, a)); const l = len(n); if (l < 1e-9) return; n = n.map(x => x / l);
    if (from && dot(n, sub(a, from)) < 0) n = n.map(x => -x);            // (turned away from the middle of what it is a face of)
    for (const p of [a, b, c]) v.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], part || 0);
  };
  const quad = (a, b, c, d, col, part, from) => { tri(a, b, c, col, part, from); tri(a, c, d, col, part, from); };
  // a box: its middle and half its width, height and length; cols: [sides, top]
  const box = (c, h, cols, part) => {
    const P = (i, j, k) => [c[0] + i * h[0], c[1] + j * h[1], c[2] + k * h[2]], side = cols[0], top = cols[1] || cols[0];
    quad(P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1), top, part, c); quad(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), side, part, c);
    quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), side, part, c); quad(P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1), side, part, c);
    quad(P(1, -1, -1), P(1, -1, 1), P(1, 1, 1), P(1, 1, -1), side, part, c); quad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), side, part, c);
  };
  // a beam from p to q, w wide and h deep (four sides, no ends)
  const beam = (p, q, w, h, col, part) => {
    const d = unit(sub(q, p)), s = unit(Math.abs(d[1]) > 0.95 ? cross(d, [1, 0, 0]) : cross(d, [0, 1, 0])), u = cross(s, d), mid = mad(p, sub(q, p), 0.5);
    const C = (e, i, j) => [e[0] + s[0] * i * w / 2 + u[0] * j * h / 2, e[1] + s[1] * i * w / 2 + u[1] * j * h / 2, e[2] + s[2] * i * w / 2 + u[2] * j * h / 2];
    for (const [i0, j0, i1, j1] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) quad(C(p, i0, j0), C(p, i1, j1), C(q, i1, j1), C(q, i0, j0), col, part, mid);
  };
  // a prism about an upright axis: n sides, from y0 (radius r0) to y1 (radius r1), turned by `turn`; cols(i): a side's colour; top, bottom: colours, or null for none
  const prism = (c, n, y0, r0, y1, r1, turn, cols, top, bottom, part) => {
    const P = (i, y, r) => [c[0] + Math.cos(turn + i * 2 * Math.PI / n) * r, y, c[1] + Math.sin(turn + i * 2 * Math.PI / n) * r], mid = [c[0], (y0 + y1) / 2, c[1]];
    for (let i = 0; i < n; i++) quad(P(i, y0, r0), P(i + 1, y0, r0), P(i + 1, y1, r1), P(i, y1, r1), cols(i), part, mid);
    for (let i = 1; i < n - 1; i++) { if (top) tri(P(0, y1, r1), P(i, y1, r1), P(i + 1, y1, r1), top, part, mid); if (bottom) tri(P(0, y0, r0), P(i, y0, r0), P(i + 1, y0, r0), bottom, part, mid); }
  };
  if (flagOnly) {
    // The flag, from its pole's foot: the pole (2.17 m out of the ground), the rod at its top, and the cloth, 0.83 m
    // deep, held out `span` — in five facets that lie a little this way and that: its ripple. x: along the rod.
    // (droop: the rod's latch did not hold, and rod and cloth hang that many degrees down from the pole's top.)
    const H = 2.17, D = 0.83, T = 0.06, N = 5, cd = Math.cos((droop || 0) * RAD), sd = Math.sin((droop || 0) * RAD);
    const hang = q => [q[0] * cd + (q[1] - H) * sd + (droop ? 0.05 : 0), H + (q[1] - H) * cd - q[0] * sd, q[2]];
    beam([0, 0, 0], [0, H + 0.02, 0], T, T, POLE); beam(hang([0, H, 0]), hang([span + 0.03, H, 0]), 0.04, 0.04, POLE);
    const z = [0.0, 0.045, -0.035, 0.05, -0.03, 0.02];
    for (let i = 0; i < N; i++) {
      const x0 = span * i / N, x1 = span * (i + 1) / N, a = hang([x0, H - D, z[i] * 0.6]), b = hang([x1, H - D, z[i + 1] * 0.6]), c = hang([x1, H - 0.02, z[i + 1]]), d = hang([x0, H - 0.02, z[i]]);
      let n = unit(cross(sub(b, a), sub(c, a))); if (n[2] < 0) n = n.map(x => -x);
      for (const [p, uu, vv] of [[a, i / N, 0], [b, (i + 1) / N, 0], [c, (i + 1) / N, 1], [a, i / N, 0], [c, (i + 1) / N, 1], [d, i / N, 1]]) v.push(p[0], p[1], p[2], n[0], n[1], n[2], uu, vv, 0, 3);
    }
    return new Float32Array(v);
  }
  // THE DESCENT STAGE: an octagon 4.2 m across its flats, from 1.5 to 3.2 m; its foil in facets of three golds, the four slant sides darker
  const R8 = 2.1 / Math.cos(Math.PI / 8);
  prism([0, 0], 8, 1.5, R8, 3.2, R8, Math.PI / 8, i => i % 2 ? (i % 4 === 1 ? BLACK : DARK) : (i % 4 ? GOLD : GOLD3), GOLD2, DARK);
  prism([0, 0], 8, 0.55, 0.78, 1.5, 0.36, 0, () => SKIRT, null, BLACK);           // the engine's skirt under it
  // ITS LEGS, one to each flat side that faces forward, back, right and left: the main strut from an outrigger at the stage's top down to the pad, two side struts from the stage's lower corners to its middle, the pad
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, o = [Math.sin(a), 0, Math.cos(a)], s = [Math.cos(a), 0, -Math.sin(a)];   // out along the leg; and across it
    const P = (out, y, side) => [o[0] * out + s[0] * (side || 0), y, o[2] * out + s[2] * (side || 0)];
    const top = P(2.75, 3.05), knee = P(3.55, 1.55), foot = P(4.23, 0.16);
    beam(P(2.1, 3.15, 0.75), top, 0.11, 0.11, STRUT); beam(P(2.1, 3.15, -0.75), top, 0.11, 0.11, STRUT);   // the outrigger
    beam(top, knee, 0.24, 0.24, GOLD); beam(knee, foot, 0.15, 0.15, PALE);                                    // the main strut: its foil-wrapped upper part, and the bright piston below
    beam(P(2.1, 1.6, 1.25), knee, 0.10, 0.10, STRUT); beam(P(2.1, 1.6, -1.25), knee, 0.10, 0.10, STRUT);     // the side struts
    prism([foot[0], foot[2]], 8, 0.0, 0.47, 0.16, 0.40, a, i => i % 2 ? PAD : GOLD2, GOLD3, null);            // the pad
    if (k === 0) {                                     // the forward leg: the ladder up its strut, and the platform before the hatch
      for (const sd of [-0.28, 0.28]) beam(P(2.62, 3.20, sd), P(3.72, 1.10, sd), 0.05, 0.05, PALE);
      for (let i = 0; i < 9; i++) { const t = (i + 0.5) / 9, y = 3.20 - 2.10 * t, out = 2.62 + 1.10 * t; quad(P(out - 0.03, y + 0.05, -0.28), P(out - 0.03, y + 0.05, 0.28), P(out + 0.03, y - 0.05, 0.28), P(out + 0.03, y - 0.05, -0.28), PALE, 2); }
      box([0, 3.24, 2.45], [0.48, 0.035, 0.42], [GREY, PALE]);
    }
  }
  // THE ASCENT STAGE, 3.2 to 6.0 m: flat plates of bare metal, in three close greys, a few of them black.
  // Its cabin, forward: a face of plates — the square hatch low in the middle with a plate sloping back above it,
  // and to either side a plate turned outward and leaning back that holds a triangular window, a cheek below it —
  // drawn back to the round of the cabin behind (2.34 m across).
  { const zb = 0.45, cy = 4.50, mid = [0, cy, 0.9];
    const half = [[0.45, 3.36, 1.72], [1.10, 3.78, 1.34], [1.14, 4.42, 1.30], [0.98, 5.42, 0.96], [0.45, 5.56, 1.14]];   // the face's outline, its right half, from the bottom up
    const O = half.concat(half.slice().reverse().map(q => [-q[0], q[1], q[2]]));                                         // …and round
    const B = O.map(q => { const a = Math.atan2(q[1] - cy, q[0]); return [Math.cos(a) * 1.22, cy + Math.sin(a) * 1.22, zb]; });
    for (let i = 0; i < O.length; i++) { const j = (i + 1) % O.length; quad(O[i], O[j], B[j], B[i], [GREY, G2, GREY, G3, G2, G3, GREY, G2, GREY, DARK][i], 0, mid); }
    for (const sx of [1, -1]) {
      const X = q => [sx * q[0], q[1], q[2]], hi = X([0.45, 4.36, 1.72]);
      quad(X(half[0]), X(half[1]), X(half[2]), hi, sx > 0 ? G2 : GREY, 0, mid);                 // a cheek
      quad(hi, X(half[2]), X(half[3]), X(half[4]), sx > 0 ? G3 : G2, 0, mid);                    // the plate its window is in
      const W = (u, w) => { const a = mad(hi, sub(X(half[2]), hi), u), b = mad(X(half[4]), sub(X(half[3]), X(half[4])), u), q = mad(a, sub(b, a), w); return [q[0] + sx * 0.012, q[1], q[2] + 0.02]; };
      tri(W(0.12, 0.90), W(0.90, 0.86), W(0.22, 0.28), GLASS, 0);                                // the window: wide at its top, its point down and inward
    }
    quad([-0.45, 3.36, 1.72], [0.45, 3.36, 1.72], [0.45, 4.36, 1.72], [-0.45, 4.36, 1.72], G3, 0, mid);     // the plate the hatch is in
    quad([-0.45, 4.36, 1.72], [0.45, 4.36, 1.72], [0.45, 5.56, 1.14], [-0.45, 5.56, 1.14], G2, 0, mid);     // and the one above it, sloping back
    quad([-0.40, 3.42, 1.735], [0.40, 3.42, 1.735], [0.40, 4.22, 1.735], [-0.40, 4.22, 1.735], DARK, 0);    // the hatch
  }
  // …its middle, wider, its roof in two slopes…
  { const X = [0.95, 1.50, 1.50, 0.85], Y = [3.2, 3.75, 5.15, 5.95], z0 = -0.85, z1 = 0.45, mid = [0, 4.5, -0.2], ring = [];
    for (let i = 0; i < 4; i++) ring.push([X[i], Y[i]]); for (let i = 3; i >= 0; i--) ring.push([-X[i], Y[i]]);
    for (let i = 0; i < 8; i++) { const a = ring[i], b = ring[(i + 1) % 8]; quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1], [DARK, G2, G3, GREY, G2, GREY, DARK, DARK][i], 0, mid); }
    for (let i = 1; i < 7; i++) { tri([ring[0][0], ring[0][1], z1], [ring[i][0], ring[i][1], z1], [ring[i + 1][0], ring[i + 1][1], z1], GREY, 0, mid); tri([ring[0][0], ring[0][1], z0], [ring[i][0], ring[i][1], z0], [ring[i + 1][0], ring[i + 1][1], z0], G2, 0, mid); }
  }
  // …a tank's housing bulging from either side of it, in facets (the left one stands further out)…
  for (const [sx, out] of [[1, 2.10], [-1, 2.26]]) {
    const sec = [[1.48, 3.55], [out - 0.16, 3.72], [out, 4.25], [out - 0.16, 4.78], [1.48, 4.98]], z0 = -0.72, z1 = 0.36, mid = [sx * 1.6, 4.25, -0.2];
    for (let i = 0; i < 4; i++) quad([sx * sec[i][0], sec[i][1], z0], [sx * sec[i + 1][0], sec[i + 1][1], z0], [sx * sec[i + 1][0], sec[i + 1][1], z1 - 0.12 * (i === 1 || i === 2 ? 0 : 1)], [sx * sec[i][0], sec[i][1], z1 - 0.12 * (i === 1 || i === 2 ? 0 : 1)], [DARK, G2, G3, GREY][i], 0, mid);
    for (const z of [z0, z1 - 0.12]) for (let i = 1; i < 4; i++) tri([sx * sec[0][0], sec[0][1], z], [sx * sec[i][0], sec[i][1], z], [sx * sec[i + 1][0], sec[i + 1][1], z], z === z0 ? G2 : GREY, 0, mid);
  }
  box([0, 4.40, -1.26], [1.18, 0.86, 0.36], [DARK, G2]);                                                                       // the equipment bay behind, dark
  prism([0, -0.15], 8, 5.80, 0.42, 6.05, 0.42, Math.PI / 8, i => i % 2 ? GREY : G3, G2, null);                                 // the docking tunnel on top
  // the rendezvous radar's dish, over the windows, and the S-band dish on its mast to the right: each a thin disc on a stalk; and two aerials
  const dish = (c, r, nrm, col) => { const n = unit(nrm), s = unit(cross(n, [0.3, 1, 0.2])), u = cross(n, s); for (let i = 1; i < 7; i++) { const a = i * Math.PI / 4, b = a + Math.PI / 4; tri(mad(c, s, r), mad(mad(c, s, Math.cos(a) * r), u, Math.sin(a) * r), mad(mad(c, s, Math.cos(b) * r), u, Math.sin(b) * r), col, 2); } };
  beam([0, 5.50, 1.05], [0, 6.02, 1.22], 0.08, 0.08, G2); dish([0, 6.10, 1.30], 0.34, [0, 0.35, 1], DISH);
  beam([1.20, 5.35, -0.20], [1.52, 6.38, -0.20], 0.07, 0.07, G2); dish([1.56, 6.50, -0.16], 0.38, [0.45, 1, 0.55], DISH);
  beam([-0.75, 5.80, -0.55], [-0.75, 6.75, -0.55], 0.045, 0.045, G3); beam([0.50, 5.85, -0.70], [0.50, 6.60, -0.70], 0.045, 0.045, G3);
  return new Float32Array(v);
}

// ── Its programs ─────────────────────────────────────────────────────────────────────────────────────────────────
const G = kit.glsl, LAMP = G.WORLD.indexOf("vec3 lamp(") >= 0;   // (the ship's lamps: one term, once ship.js's own chunk has them)
// What of the lander stands in the sun's way, for its shadow on the ground and on itself: its two stages and its
// tanks taken for boxes (each a little inside the faces drawn, so that no lit face is in its own box), in the
// lander's own axes, metres. body(o, d): how much of the sun reaches o along d — 1: all of it. Sharp close to what
// hides it and softer with distance, the sun being a disc.
const OCC = `float bx(vec3 o, vec3 d, vec3 lo, vec3 hi){
  vec3 a = (lo - o) / d, b = (hi - o) / d, t0 = min(a, b), t1 = max(a, b);
  float near = max(max(t0.x, t0.y), max(t0.z, 0.0)), far = min(t1.x, min(t1.y, t1.z));
  return 1.0 - smoothstep(0.0, 0.04 + 0.018 * near, far - near);
}
float body(vec3 o, vec3 d){
  float lit = bx(o, d, vec3(-2.06, 1.52, -0.85), vec3(2.06, 3.18, 0.85)) * bx(o, d, vec3(-0.85, 1.52, -2.06), vec3(0.85, 3.18, 2.06)) * bx(o, d, vec3(-1.47, 1.52, -1.47), vec3(1.47, 3.18, 1.47));   // the descent stage: an octagon, as three boxes
  lit *= bx(o, d, vec3(-1.46, 3.78, -0.83), vec3(1.46, 5.12, 0.43)) * bx(o, d, vec3(-0.90, 3.24, -0.83), vec3(0.90, 5.88, 0.43));   // the ascent stage's middle
  lit *= bx(o, d, vec3(-0.84, 3.62, 0.40), vec3(0.84, 5.36, 1.22)) * bx(o, d, vec3(-0.43, 3.40, 1.10), vec3(0.43, 4.34, 1.69));    // its cabin
  lit *= bx(o, d, vec3(-2.20, 3.80, -0.70), vec3(2.04, 4.70, 0.22)) * bx(o, d, vec3(-1.16, 3.56, -1.60), vec3(1.16, 5.24, -0.92)); // its tanks; the bay behind
  return lit;
}
// (…and the same more plainly, five boxes, for its shadow on the ground, where a corner more or less is not seen and every point of ground near its shadow asks)
float hull(vec3 o, vec3 d){
  return bx(o, d, vec3(-1.92, 1.5, -1.92), vec3(1.92, 3.2, 1.92)) * bx(o, d, vec3(-1.46, 3.2, -0.83), vec3(1.46, 5.85, 0.43)) * bx(o, d, vec3(-0.95, 3.4, 0.43), vec3(0.95, 5.5, 1.70))
       * bx(o, d, vec3(-2.20, 3.70, -0.70), vec3(2.04, 4.85, 0.30)) * bx(o, d, vec3(-1.16, 3.56, -1.60), vec3(1.16, 5.24, -0.83));
}
`;
// The lander and the flag: every face one colour, lit as the Moon's ground is — the sun (less what of it the Earth
// hides, in an eclipse; none at night; none in a mountain's shadow, u_lit.x; and none where the lander's own body
// stands in its way: v_o, the place on the lander, u_L, the way to the sun, both in its own axes), a little of the
// sunlit ground's light thrown back up onto the faces the sun does not reach, the Earth's light, and the ship's
// lamps where ship.js has them. u_m: its own axes, and its size, in the Moon's; u_at: its foot, from the Moon's centre.
const VS = `attribute vec3 a_p; attribute vec3 a_n; attribute vec4 a_c;
uniform mat3 u_m; uniform vec3 u_at; uniform vec4 u_lit;
varying vec3 v_sunl, v_rest, v_o; varying vec4 v_c;
` + G.WORLD + G.HEAD + G.ECLIPSE + `void main(){
  vec3 W = u_at + u_m * a_p, n = normalize(u_m * a_n), up = normalize(u_at);
  float ndl = dot(n, u_sun), thin = step(1.5, a_c.a), high = max(dot(up, u_sun), 0.0);
  ndl = thin > 0.5 ? abs(ndl) * (ndl > 0.0 ? 1.0 : 0.6) : max(ndl, 0.0);
  vec3 sun = sunlight(vec3(1.60, 1.52, 1.40), u_at) * smoothstep(-0.03, 0.05, dot(up, u_sun)) * u_lit.x;
  v_sunl = sun * pow(ndl, 0.85);
  v_rest = sun * 0.30 * sqrt(high) * (0.35 + 0.65 * (0.5 - 0.5 * dot(n, up)))
         + 0.012 + vec3(0.05, 0.075, 0.12) * max(dot(n, u_other), 0.0) * (0.5 + 0.5 * dot(u_other, -u_sun))${LAMP ? " + lamp(W, n)" : ""};
  v_c = a_c; v_o = a_p;
  gl_Position = project((W - u_eye) * u_cam);
}`;
// (The flag's cloth: thirteen stripes, the blue field in its upper corner by the pole, fifty stars in nine rows —
// each edge softened by the width of a pixel there, so that small it is its colours evenly mixed and never crawls.)
const FS = G.FS_HEAD + (kit.fine ? "" : "#define fwidth(x) ((x) * 0.0 + 0.04)\n") + `varying vec3 v_sunl, v_rest, v_o; varying vec4 v_c;
uniform vec4 u_lit, u_L;   // u_lit.y: how much of it is shown yet; u_L: toward the sun, in the lander's own axes; w: 1 for the lander (its body shades it), 0 for the flag
` + OCC + `vec3 flag(vec2 uv){
  float s = (1.0 - uv.y) * 13.0, w = max(fwidth(s), 1e-4), t = fract(s * 0.5);
  float red = clamp((0.25 - abs(t - 0.25)) * 2.0 / w + 0.5, 0.0, 1.0);
  vec3 col = mix(vec3(0.84), vec3(0.447, 0.016, 0.035), red);
  vec2 q = vec2(uv.x / 0.4, (uv.y - 6.0 / 13.0) * 13.0 / 7.0), qw = max(fwidth(q), vec2(1e-4));
  float field = clamp((1.0 - q.x) / qw.x + 0.5, 0.0, 1.0) * clamp(q.y / qw.y + 0.5, 0.0, 1.0);
  vec2 g = q * vec2(12.0, 10.0), a = vec2(g.x + g.y, g.x - g.y) * 0.5, f = fract(a + 0.5) - 0.5, d = vec2(f.x + f.y, f.x - f.y);
  float px = max(qw.x * 12.0, qw.y * 10.0), star = clamp((0.30 - length(d)) / px + 0.5, 0.0, 1.0) * step(0.5, g.x) * step(g.x, 11.5) * step(0.5, g.y) * step(g.y, 9.5);
  star = mix(star, 0.12, smoothstep(0.25, 0.9, px));
  return mix(col, mix(vec3(0.045, 0.044, 0.156), vec3(0.84), star), field);
}
void main(){
  if (u_lit.y < 0.999 && fract(dot(floor(gl_FragCoord.xy), vec2(0.7548777, 0.5698403))) > u_lit.y) discard;   // (coming into sight: a few of its points, then more — as the rovers on Mars do)
  vec3 alb = v_c.a > 2.5 ? flag(v_c.xy) : v_c.rgb, d = u_L.xyz + step(abs(u_L.xyz), vec3(1e-4)) * 2e-4;
  float lit = u_L.w > 0.5 && u_L.y > 0.0 ? body(v_o + d * 0.06, d) : 1.0;   // (from a little off the face, toward the sun)
  gl_FragColor = vec4(pow(max(alb * (v_sunl * lit + v_rest), 0.0), vec3(0.4545)), 1.0);
}`;
// Its shadow: the Moon's own ground near it, drawn again (its corners placed exactly as ship.js's moonVs places
// them, and each layer of that ground behind the next as ship.js draws them), dark wherever the sun's ray from that
// point of the ground meets the lander or the flag — its body as above, its legs, the pole and the dishes as rods
// and balls, the cloth for the flat thing it is. So it lies on the real ground, into its hollows and over its
// rises, however coarsely that ground is being drawn. v_o: the point of ground, from the lander's foot, in the
// lander's own axes, metres. v_P: the same point from the Moon's centre, for the ship's own shadow (ship.js's, where
// it gives it: kit.glsl.SHIP).
const SVS = `attribute vec3 a_p; attribute vec3 a_n; attribute float a_d; attribute vec4 a_k; attribute vec4 a_c;
uniform float u_tall; uniform vec4 u_fine; uniform float u_cell, u_soft;
uniform vec3 u_at; uniform mat3 u_inv;
varying vec3 v_o; varying vec3 v_P;
` + G.WORLD + G.HEAD + `void main(){
  vec3 e, n, dir = onGlobe(vec3(a_p.x, u_sea, a_p.z), e, n) / u_R;
  float far = length(dir - u_fine.xyz) * u_R, f = u_fine.w > 0.0 ? max(smoothstep(0.60 * u_fine.w, 0.82 * u_fine.w, far), u_soft) : 0.0, y = mix(a_p.y, a_c.w, f);
  vec3 P = dir * (u_R + (y - u_sea) * u_tall);
  v_o = u_inv * (P - u_at); v_P = P;
  gl_Position = project((P - u_eye) * u_cam * 0.9992);   // (a hair nearer the eye than the ground it is laid on, and in the same place in the picture)
}`;
const SFS = (G.SHIP ? G.SHIP.head : "") + `precision highp float;
varying vec3 v_o; varying vec3 v_P;
` + (G.SHIP ? G.SHIP.glsl : "") + `
uniform vec3 u_L;                 // toward the sun, in the lander's own axes
uniform vec4 u_k;                 // how dark its full shadow is; how far from it any is laid, metres; the flag's size
uniform vec4 u_flag, u_rod;       // the flag's foot (x, y, z) and how far its cloth is held out; the way its rod points (x, z), and how far it hangs down (its cosine and sine)
` + OCC + `float rod(vec3 o, vec3 d, vec3 a, vec3 b, float r){
  vec3 u = b - a, w = o - a; float uu = dot(u, u), ud = dot(u, d);
  float s = clamp((dot(w, u) - ud * dot(w, d)) / max(uu - ud * ud, 1e-5), 0.0, 1.0), t = max(dot(a + u * s - o, d), 0.0);
  s = clamp(dot(o + d * t - a, u) / uu, 0.0, 1.0);
  float soft = 0.02 + 0.009 * t;
  return smoothstep(r - soft, r + soft, length(o + d * t - a - u * s));
}
float ball(vec3 o, vec3 d, vec3 c, float r){ float t = max(dot(c - o, d), 0.0), soft = 0.02 + 0.009 * t; return smoothstep(r - soft, r + soft, length(o + d * t - c)); }
void main(){
  vec3 o = v_o, d = u_L; float lit = 1.0;
  if (dot(o.xz, o.xz) > u_k.y * u_k.y || d.y < 0.01) discard;   // (u_k.y: no shadow is laid further from the lander than this)
  d += step(abs(d), vec3(1e-4)) * 2e-4;
  vec3 oc = o - vec3(0.0, 3.4, 0.0), c = oc - d * dot(oc, d); float off = dot(c, c);
  if (off < 42.0 && dot(oc, d) < 7.0) {                    // (the ray passes near the lander: most of the ground's does not)
    if (off < 15.5) lit = hull(o, d) * ball(o, d, vec3(0.0, 1.0, 0.0), 0.60) * ball(o, d, vec3(1.56, 6.50, -0.16), 0.36) * ball(o, d, vec3(0.0, 6.10, 1.30), 0.32);   // (…and nearer still: its body, the engine's skirt, the dishes)
    for (int i = 0; i < 4; i++) {                          // its legs, each a rod from the stage's shoulder to the pad, and the pad
      vec2 w = i == 0 ? vec2(0.0, 1.0) : i == 1 ? vec2(1.0, 0.0) : i == 2 ? vec2(0.0, -1.0) : vec2(-1.0, 0.0);
      lit *= rod(o, d, vec3(w.x * 2.45, 3.1, w.y * 2.45), vec3(w.x * 4.23, 0.16, w.y * 4.23), 0.12) * ball(o, d, vec3(w.x * 4.23, 0.10, w.y * 4.23), 0.44);
    }
  }
  vec3 fo = (o - u_flag.xyz) / u_k.z, fc = fo - vec3(0.0, 1.2, 0.0), cc = fc - d * dot(fc, d);
  if (dot(cc, cc) < 4.5 && dot(fc, d) < 3.0) {
    lit *= rod(fo, d, vec3(0.0), vec3(0.0, 2.19, 0.0), 0.035);
    // its cloth: a flat thing in the upright plane its rod lies in, from the pole's top out along the rod (which hangs down by u_rod.zw) and 0.83 m down from it
    vec3 X = vec3(u_rod.x, 0.0, u_rod.y), N = vec3(-u_rod.y, 0.0, u_rod.x); float dn = dot(d, N);
    if (abs(dn) > 1e-4) { float t = -dot(fo, N) / dn; if (t > 0.0) { vec3 h = fo + d * t; float soft = 0.015 + 0.009 * t;
      vec2 q = vec2(dot(h, X), h.y - 2.17), r = vec2(q.x * u_rod.z - q.y * u_rod.w, q.x * u_rod.w + q.y * u_rod.z);   // (along the rod; and up from it)
      lit *= 1.0 - smoothstep(-soft, soft, min(min(r.x, u_flag.w - r.x), min(r.y + 0.83, -r.y))); } }
  }
  float edge = 1.0 - smoothstep(0.92 * u_k.y, u_k.y, length(o.xz));
  gl_FragColor = vec4(0.0, 0.0, 0.0, (1.0 - lit) * u_k.x * edge${G.SHIP ? " * shipShade(v_P)" : ""});   // (where the ship's own shadow lies the sun is gone already: this one takes nothing more)
}`;

let job = null, progs, bufs = null;
function ready(gl){
  if (progs !== undefined) return !!progs;
  if (!job) { job = [kit.later(VS, FS, ["a_p", "a_n", "a_c"]), kit.later(SVS, SFS, ["a_p", "a_n", "a_d", "a_k", "a_c"])]; return false; }   // (made without holding a frame up for them)
  const a = job[0].done(), b = job[1].done();
  if (a === undefined || b === undefined) return false;
  job = null; progs = a && b ? [a, b] : null;
  if (progs) {
    // (the lander and each kind of flag in ONE buffer, so that a frame points at it once: what each draw costs is mostly the telling)
    const parts = [build(false)], at = new Map(); let n = parts[0].length / VV;
    for (const r of SITES) if (!at.has(r.buf)) { const d = build(true, r.flag[3], r.droop); at.set(r.buf, [n, d.length / VV]); n += d.length / VV; parts.push(d); }
    const all = new Float32Array(n * VV); let o = 0; for (const d of parts) { all.set(d, o); o += d.length; }
    bufs = { buf: gl.createBuffer(), lander: [0, parts[0].length / VV], flags: at };
    gl.bindBuffer(gl.ARRAY_BUFFER, bufs.buf); gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW);
  }
  return !!progs;
}

// ── Where one stands ─────────────────────────────────────────────────────────────────────────────────────────────
// The game's own ground at a direction (in the Moon's own axes): how far from the Moon's centre it stands.
const ground = d => kit.groundR(m, kit.outof(m, d));
const crater = p => { const q = kit.inMap(p); return m.fx ? m.fx.height(q.f, q.x - kit.faceX(q.f), q.z) : 0; };   // what a solid made-up crater adds to the ground there (0: none)
// A place tried: the ground under its four pads (each at its middle and at four places round its rim), under its
// middle and under the flag. Its score (the less the better): none if a made-up crater lies under a pad or the flag,
// or the ground between its legs stands up into it or falls well away; else how far its pads are off one plane, and
// how steep that plane is. Leaves the plane in `fit` (a, b: its slope to the lander's right and forward).
const fit = { c: 0, a: 0, b: 0, worst: 0, slope: 0 }, PADS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function tryAt(r, x, z){
  const C = mad(mad(r.true, r.east, x), r.north, z), way = compass(r, r.head), side = compass(r, r.head + 90), L = 4.23 * K, rim = 0.7 * K, tol = 0.06 * K;   // (tol: a crater's outermost flank, a twentieth of a metre of the model, is let be)
  let holed = false; const h = [0, 0, 0, 0];
  for (let k = 0; k < 4; k++) {
    const Q = mad(mad(C, side, PADS[k][0] * L), way, PADS[k][1] * L);
    h[k] = ground(unit(Q)) - m.R;
    for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (Math.abs(crater(unit(mad(mad(Q, side, i * rim), way, j * rim)))) > tol) holed = true;
  }
  fit.a = (h[0] - h[1]) / (2 * L); fit.b = (h[2] - h[3]) / (2 * L); fit.c = (h[0] + h[1] + h[2] + h[3]) / 4; fit.slope = Math.hypot(fit.a, fit.b);
  fit.worst = Math.abs(h[0] + h[1] - h[2] - h[3]) / 4;
  const mid = ground(unit(C)) - m.R - fit.c; if (mid > 0.45 * K || mid < -1.2 * K) holed = true;
  if (Math.abs(crater(unit(mad(C, compass(r, r.flag[0]), r.flag[1] * K)))) > tol) holed = true;
  return (holed ? 1 : 0) + 4 * fit.worst / SIZE + 0.08 * fit.slope + 1.5 * Math.max(fit.slope - 0.2, 0) + 0.02 * Math.hypot(x, z) / FAR;
}
// The nearest clean, level ground to the true spot: tried ring by ring outward from it, a few places a frame, until
// one will do (no made-up crater under a pad or the flag, its pads on one plane to an eighth of a metre of the model,
// that plane no steeper than one in five) — and taken at once if that plane is level (LEVEL: one in ten). If it leans
// more, the search goes on a little further out (MORE rings) for a level place, and failing one takes the least
// leaning of those that would do: a lander is not left canted on a hillside with flat ground a short walk away.
// Or, by FAR out with none that will do, the best there was. Then it is stood there: its foot on the plane that fits that ground, tilted
// as the ground is (to 12 degrees at the most), its ladder the way it faced; the flag upright at its own bearing
// and distance, on the ground that is there.
function spot(r, budget){
  if (r.put) return r.put;
  const LEVEL = 0.1, MORE = 16, STEP = 0.005;          // (rings this far apart, and places this far apart round each: a third of a pad's width, so that no clean place among the made-up craters is stepped over)
  for (let tries = 0; tries < budget && !r.done; ) {
    const ring = r.ring, count = ring ? Math.round(2 * Math.PI * ring) : 1;
    for (let k = r.k || 0; k < count; k++) {
      if (tries >= budget) { r.k = k; return null; }
      const a = k / count * 2 * Math.PI, x = ring * STEP * Math.cos(a), z = ring * STEP * Math.sin(a), score = tryAt(r, x, z); tries++;
      const ok = score < 1 && fit.worst < 0.12 * K && fit.slope < 0.2;
      if (ok ? !r.will || fit.slope < r.best.slope : !r.will && (!r.best || score < r.best.score)) r.best = { x, z, score, worst: fit.worst, slope: fit.slope };
      if (ok && !r.will) r.will = ring + 1;            // (the first ring with a place that will do, counted from one)
      if (ok && fit.slope < LEVEL) { r.done = true; break; }
    }
    r.k = 0; r.ring++;
    if (r.ring * STEP > FAR || (r.will && r.ring >= r.will + MORE)) r.done = true;
  }
  if (!r.done) return null;
  const b = r.best; tryAt(r, b.x, b.z);
  const C = unit(mad(mad(r.true, r.east, b.x), r.north, b.z));
  const way0 = compass(r, r.head), side0 = compass(r, r.head + 90);
  let U = unit(mad(mad(C, side0, -fit.a), way0, -fit.b)); const tilt = Math.acos(clamp(dot(U, C), -1, 1));
  if (tilt > 12 * RAD) U = unit(mad(C.map(v => v * Math.cos(12 * RAD)), unit(sub(U, C.map(v => v * dot(U, C)))), Math.sin(12 * RAD)));
  const O = C.map(v => v * (m.R + fit.c - 0.05 * K)), way = way0, F = unit(mad(way, U, -dot(way, U))), side = side0;
  let R = mad(side, U, -dot(side, U)); R = unit(mad(R, F, -dot(R, F)));
  const fd = unit(mad(O, compass(r, r.flag[0]), r.flag[1] * K)), FO = fd.map(v => v * (ground(fd) - 0.02 * K * r.fk)), FU = unit(mad(fd, r.east, r.mine ? 0 : -0.035)), fx = compass(r, r.flag[2]), FX = unit(mad(fx, FU, -dot(fx, FU))), FZ = cross(FX, FU);
  r.at = O;
  return r.put = { O, U, F, R, FO, FU, FX, FZ, off: Math.hypot(b.x, b.z), east: b.x, north: b.z, worst: b.worst, slope: b.slope, tilt: Math.min(tilt, 12 * RAD) / RAD, holed: b.score >= 1 };
}
// Whether the sun's ray from a lander's top clears the land (a mountain's shadow, at a low sun, is long): looked
// for a few times a second, with the ground's own heights, out to five units (and as much further as the Moon is
// larger than 64 / pi in radius: its heights, and so its shadows, are larger with it); eased, so nothing snaps dark.
function clearOf(r, sunM, dt){
  r.since = (r.since || 0) + dt;
  if (r.want === undefined || r.since > 0.25) {
    r.since = 0; r.want = 1;
    const top = mad(r.put.O, r.put.U, 5 * K);
    if (dot(unit(top), sunM) > -0.05) for (let t = 0.12, far = 5.2 * Math.round(m.R * Math.PI / 64); t < far; t *= 1.37) { const q = mad(top, sunM, t); if (len(q) - ground(unit(q)) < -0.002) { r.want = 0; break; } }
    if (r.clear === undefined) r.clear = r.want;
  }
  r.clear += clamp(r.want - r.clear, -dt * 1.5, dt * 1.5);
  return r.clear;
}

// ── Drawing ──────────────────────────────────────────────────────────────────────────────────────────────────────
const m3 = new Float32Array(9), box = [0, 0, 0, 0], bx8 = [0, 0, 0, 0, 0, 0, 0, 0];
const setM = (gl, u, X, Y, Z, k) => { for (let i = 0; i < 3; i++) { m3[i] = X[i] * k; m3[3 + i] = Y[i] * k; m3[6 + i] = Z[i] * k; } gl.uniformMatrix3fv(u, false, m3); };
const setInv = (gl, u, X, Y, Z, k) => { for (let i = 0; i < 3; i++) { m3[i * 3] = X[i] / k; m3[i * 3 + 1] = Y[i] / k; m3[i * 3 + 2] = Z[i] / k; } gl.uniformMatrix3fv(u, false, m3); };
function after(gl, close){
  after.why = "";
  if (after.off) { after.why = "off"; return; }
  const eye = kit.eye(), now = kit.time();
  let any = false;
  for (const r of SITES) { r.far = Math.hypot(eye[0] - r.at[0], eye[1] - r.at[1], eye[2] - r.at[2]); if (r.far < NEAR + 3) any = true; else r.show = 0; }
  if (!any) { after.why = "far"; return; }
  if (!ready(gl)) { after.why = progs === null ? "no program" : "making"; return; }
  if (!kit.settled()) { after.why = "ground not settled"; return; }
  const sunM = kit.sun(), near = [];
  after.drawn = 0;
  for (const r of SITES) {
    if (r.far >= NEAR + 3) continue;
    const p = spot(r, 20);
    if (!p || r.far >= NEAR) { if (r.far >= NEAR) r.show = 0; continue; }
    const dt = r.last < 0 ? 0 : clamp(now - r.last, 0, 0.1); r.last = now; r.show = Math.min(1, r.show + dt * 1.6);
    r.fade = r.show * (1 - sstep(FADE, NEAR, r.far));
    if (r.fade > 0.004) { r.lit = clearOf(r, sunM, dt); near.push(r); }
  }
  if (!near.length) return;
  // their shadows, on the ground that is drawn: only where the sun is on that ground, and not from so far off that one would be a speck
  let P = null;
  for (const r of near) {
    const p = r.put, high = dot(unit(p.O), sunM), long = Math.min(8.5 * K / Math.max(high, 0.05), 3.0);   // (as long as the sun is low: to three units at the most)
    const dark = 0.90 * sstep(-0.03, 0.05, high) * r.lit * r.fade * (1 - sstep(SHADE[0], SHADE[1], r.far));   // (its shadow is laid only from near by: it comes in as the camera does)
    if (dark <= 0.01 || high <= 0.012 || long < 0.004 * r.far || after.skip & 1) continue;   // (after.skip: 1, no shadows; 2, no landers — for a test that times each)
    const seen = kit.sunSeen(p.O); if (seen <= 0.02) continue;
    // Only what its shadow can fall on is drawn again: the ground within a box round the lander, the flag and the
    // shadows' run (a0 to a1 down-sun of the lander, b0 to b1 across), and of the picture only the part that box is in.
    const up = unit(p.O), sh = unit(mad(sunM.map(v => -v), up, high)), sd = cross(up, sh), fo = sub(p.FO, p.O), fa = dot(fo, sh), fb = dot(fo, sd), run = long / (7 * K);   // (run: how long a shadow is, to the height of what throws it)
    const a0 = Math.min(-0.55 * SIZE, fa - 0.02), a1 = Math.max(long + 0.55 * SIZE, fa + 2.3 * K * r.fk * run + 0.03), b0 = Math.min(-0.55 * SIZE, fb - 1.6 * K * r.fk), b1 = Math.max(0.55 * SIZE, fb + 1.6 * K * r.fk);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, before = true;
    for (let k = 0; k < 8 && before; k++) {
      before = kit.frame(mad(mad(mad(p.O, sh, k & 1 ? a1 : a0), sd, k & 2 ? b1 : b0), p.U, k & 4 ? 0.12 : -0.08), box);
      x0 = Math.min(x0, box[0]); x1 = Math.max(x1, box[0]); y0 = Math.min(y0, box[1]); y1 = Math.max(y1, box[1]);
    }
    if (before) { x0 = Math.max(Math.floor(x0) - 4, 0); y0 = Math.max(Math.floor(y0) - 4, 0); x1 = Math.min(Math.ceil(x1) + 4, box[2]); y1 = Math.min(Math.ceil(y1) + 4, box[3]); if (x1 <= x0 || y1 <= y0) continue; }   // (none of it is in the picture)
    if (!P) { P = progs[1]; kit.scene(P); gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    if (before) { gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, y0, x1 - x0, y1 - y0); } else gl.disable(gl.SCISSOR_TEST);
    const mid = mad(mad(p.O, sh, (a0 + a1) / 2), sd, (b0 + b1) / 2), reach = Math.hypot(a1 - a0, b1 - b0) / 2, far = Math.max(a1, -a0, b1, -b0) + 0.05;
    gl.uniform3f(P.u.at, p.O[0], p.O[1], p.O[2]); setInv(gl, P.u.inv, p.R, p.U, p.F, K);
    gl.uniform3f(P.u.L, dot(sunM, p.R), dot(sunM, p.U), dot(sunM, p.F));
    gl.uniform4f(P.u.k, dark * sstep(0.0, 0.5, seen), far / K, r.fk, 0);
    gl.uniform4f(P.u.flag, dot(fo, p.R) / K, dot(fo, p.U) / K, dot(fo, p.F) / K, r.flag[3]);
    gl.uniform4f(P.u.rod, dot(p.FX, p.R), dot(p.FX, p.F), Math.cos((r.droop || 0) * RAD), Math.sin((r.droop || 0) * RAD));
    bx8[0] = sh[0]; bx8[1] = sh[1]; bx8[2] = sh[2]; bx8[3] = (a1 - a0) / 2; bx8[4] = sd[0]; bx8[5] = sd[1]; bx8[6] = sd[2]; bx8[7] = (b1 - b0) / 2;
    for (let n = after.again || 1; n > 0; n--) kit.ground(P, mid, reach, bx8);   // (after.again: drawn that many times over, for a test that times it)
  }
  if (P) { gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); }
  // the landers, and their flags
  if (after.skip & 2) return;
  P = progs[0];
  kit.scene(P);
  gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
  gl.bindBuffer(gl.ARRAY_BUFFER, bufs.buf);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VV * 4, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, VV * 4, 12); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, VV * 4, 24);
  const draw = (b, O, X, Y, Z, k, self) => {
    gl.uniform3f(P.u.at, O[0], O[1], O[2]); setM(gl, P.u.m, X, Y, Z, k); gl.uniform4f(P.u.L, dot(sunM, X), dot(sunM, Y), dot(sunM, Z), self);
    gl.drawArrays(gl.TRIANGLES, b[0], b[1]); after.drawn += b[1] / 3;
  };
  for (const r of near) {
    const p = r.put;
    gl.uniform4f(P.u.lit, r.lit, r.fade, 0, 0);
    for (let n = after.again || 1; n > 0; n--) { draw(bufs.lander, p.O, p.R, p.U, p.F, K, 1); draw(bufs.flags.get(r.buf), p.FO, p.FX, p.FU, p.FZ, K * r.fk, 0); }
  }
  gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
}
// (Should any of it ever fail, it is switched off and the drawing left as the Moon's own expects it.)
m.after = (gl, close) => { try { after(gl, close); } catch (e) { after.off = true; m.after = null; try { gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true); for (const i of [1, 2, 3, 4]) gl.disableVertexAttribArray(i); } catch (e2) {} console.warn("Pocket Solar System: the Apollo landers could not be drawn.", e); } };
m.site = key => { const r = SITES.find(q => q.key === key); if (!r) return null; if (!kit.settled()) return undefined; const p = spot(r, 4000); return p ? { at: p.O, flag: p.FO, sun: r.sun, east: r.east, north: r.north } : undefined; };
m.placeAt = p => {
  let best = null, near = SAY * SAY;                    // (the nearest of them: two of the landers stand nearer each other than the cue reaches)
  for (const r of SITES) {
    const dx = p[0] - r.at[0], dy = p[1] - r.at[1], dz = p[2] - r.at[2], far = dx * dx + dy * dy + dz * dz;
    if (far < near && r.put && Math.hypot(p[0], p[1], p[2]) - len(r.at) < LOW) { best = r; near = far; }
  }
  return best;
};
return window.moonApollo.made = { sites: SITES, after, pieces: () => kit.drawn(), state: () => SITES.map(r => ({ key: r.key, far: r.far, show: r.show, put: r.put && { off: r.put.off, east: r.put.east, north: r.put.north, worst: r.put.worst, slope: r.put.slope, tilt: r.put.tilt, holed: r.put.holed }, clear: r.clear })), K, SIZE };
};
})();
