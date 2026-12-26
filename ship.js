// The ship — the game's page only: a page whose canvas is marked data-ship. A small craft flies through the sky
// that /sky.js renders, in a small solar system: a small Earth with its real land and seas (from /terrain.js),
// turning once in 330 seconds under a shell of cloud; the Moon going round it; and a sun that can be flown to. When
// the page loads the ship dives in over land at sunset and flies on west, low, keeping pace with the sunset. Take
// the controls (see Controls, below) and it is yours: an aircraft in the air, carried by its wings and driven by
// its rear engines; a spacecraft above it, on orbits that are whatever its speed and height make them.
//
// sky.js owns the canvas and draws the sky and clouds through the camera this file hands it each frame; this file
// draws the worlds (under and through the clouds) and the ship (in front of them).
(() => {
const SCRIPT_DIR = typeof document !== "undefined" && document.currentScript && document.currentScript.src ? new URL(".", document.currentScript.src).href : "";   // this file's own folder: what it asks for is asked for beside it, wherever the game is served from
const sky = window.sky;
if (!sky || !sky.cv.hasAttribute("data-ship")) return;
const NEAR = 0.04;
const gl = sky.gl, BASE = sky.layer.base, TOP = sky.layer.top;   // the cloud base, and the top of the deck

// ── little vector kit ──
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const centroid = pts => { const c = [0, 0, 0]; for (const p of pts) for (let i = 0; i < 3; i++) c[i] += p[i] / pts.length; return c; };
const toLocal = (ax, v) => [dot(ax[0], v), dot(ax[1], v), dot(ax[2], v)];                  // world → that frame
const toWorld = (ax, v) => [ax[0][0] * v[0] + ax[1][0] * v[1] + ax[2][0] * v[2],
                            ax[0][1] * v[0] + ax[1][1] * v[1] + ax[2][1] * v[2],
                            ax[0][2] * v[0] + ax[1][2] * v[1] + ax[2][2] * v[2]];
// A flat polygon's normal (Newell), turned to face away from `mid`.
function outward(pts, mid){
  let n = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  n = norm(n);
  return dot(n, sub(centroid(pts), mid)) < 0 ? [-n[0], -n[1], -n[2]] : n;
}

// ── The ship ────────────────────────────────────────────────────────────────
// +z is the nose, +y up, wingtips at x = ±1. Its lines are angular; its skins are shaded round, and sharp only where
// the ship itself has an edge.
// Each vertex: position, normal (zero = unlit glow), colour, and a fourth number: for glow, its alpha; for the lit
// ship, how it is made and how open to the sky the place is — kind * 2 + open, open from 0 (shut in) to 1 (see
// SHIP_FS: the sky's light on a place is by how much of the sky it sees).
const mesh = [];
const HULL = [0.63, 0.60, 0.56], PLATE = [0.50, 0.48, 0.46], DARK = [0.13, 0.13, 0.15],
      GLASS = [0.05, 0.07, 0.11], METAL = [0.36, 0.35, 0.36], RUST = [0.58, 0.30, 0.17], LIP = [0.19, 0.185, 0.19], SOOT = [0.06, 0.06, 0.07];
const PLAIN = 0, GLAZED = 1, SKIN = 2, WING = 3, POD = 4, BEAD = 5;   // how a face is made: plain; the canopy's glass; the hull's, a wing's and a nacelle's plating (their seams are drawn: SHIP_FS); a lamp
let seed = 7, part = 0;
const partOf = [];                                   // which part each vertex is of (for `open`, below: a part does not shut itself in)
const wear = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return 0.95 + 0.10 * seed / 0x7fffffff; };   // panel-to-panel variation
const vert = (p, n, c, k, a) => { mesh.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0] * k, c[1] * k, c[2] * k, a); partOf.push(part); };
// A flat face: a fan. kind and shade as skin's.
function face(pts, col, mid, kind = PLAIN, shade = 1){
  const n = outward(pts, mid), k = wear();
  for (let i = 1; i + 1 < pts.length; i++) for (const j of [0, i, i + 1]) vert(pts[j], n, col, k, kind * 2 + shade);
}
// A polygon's normal, as long as twice its area, turned to face away from `mid` (or, inside: toward it).
function areaNormal(pts, mid, inside){
  const n = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return (dot(n, sub(centroid(pts), mid)) < 0) !== !!inside ? [-n[0], -n[1], -n[2]] : n;
}
// Skin a row of rings (each a closed loop of the same number of points) with quads, shaded round: each corner's
// normal is that of the faces meeting there, but for those across an edge that turns more than o.crease degrees,
// which stays an edge. col: a colour, or (ring, side) => colour. o.kind: how it is made; o.shade: (ring, side) =>
// how shut in it is by its own shape (a nozzle's inside); o.panel: (ring, side) => which panel a face is of (each
// panel has its own slight wear; by default one to a ring); o.inside: its faces look inward (a nozzle's inside);
// o.mid: a point its faces look away from (by default the middle of each pair of rings).
function skin(rings, col, o = {}){
  const R = rings.length, N = rings[0].length, cosC = Math.cos((o.crease === undefined ? 40 : o.crease) * Math.PI / 180), kind = o.kind || PLAIN, tone = {};
  const fn = [];
  for (let k = 0; k + 1 < R; k++) {
    const a = rings[k], b = rings[k + 1], mid = o.mid || centroid(a.concat(b));
    fn.push(a.map((_, i) => { const j = (i + 1) % N; return areaNormal([a[i], a[j], b[j], b[i]], mid, o.inside); }));
  }
  const unit = fn.map(row => row.map(norm));
  for (let k = 0; k + 1 < R; k++) for (let i = 0; i < N; i++) {
    const f = fn[k][i], u = unit[k][i], j = (i + 1) % N;
    if (Math.hypot(f[0], f[1], f[2]) < 1e-10) continue;
    const corner = (kk, ii) => {
      const n = [0, 0, 0];
      for (const k2 of [kk - 1, kk]) if (k2 >= 0 && k2 < R - 1) for (const i2 of [(ii + N - 1) % N, ii]) if (dot(unit[k2][i2], u) >= cosC) for (let q = 0; q < 3; q++) n[q] += fn[k2][i2][q];
      return norm(n);
    };
    const P = [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]], Q = [corner(k, i), corner(k, j), corner(k + 1, j), corner(k + 1, i)];
    const key = o.panel ? o.panel(k, i) : k, w = tone[key] || (tone[key] = wear()), c = typeof col === "function" ? col(k, i) : col, a = kind * 2 + (o.shade ? o.shade(k, i) : 1);
    for (const q of [0, 1, 2, 0, 2, 3]) vert(P[q], Q[q], c, w, a);
  }
}
// A smooth line through points (xs rising): no bump that the points do not have (a monotone cubic).
function fair(xs, ys){
  const n = xs.length, d = [], m = [];
  for (let i = 0; i + 1 < n; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return x => {
    let i = 0; while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = clamp((x - xs[i]) / h, 0, 1), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
const fairs = (rows, cols) => cols.map(c => fair(rows.map(r => r[0]), rows.map(r => r[c])));
const at = (z, pts, cx = 0, cy = 0) => pts.map(p => [cx + p[0], cy + p[1], z]);
const round = (r, n = 20) => Array.from({ length: n }, (_, i) => [r * Math.cos(i / n * 6.2832), r * Math.sin(i / n * 6.2832)]);
const box = (z, x0, x1, y0, y1) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
const mirror = rings => rings.map(r => r.map(p => [-p[0], p[1], p[2]]));
const both = make => { for (const sd of [1, -1]) make(sd, rings => sd > 0 ? rings : mirror(rings)); };
const PLATES = { crease: 20, panel: (k, i) => k * 64 + i };   // a body of flat plates: every edge an edge, every plate its own

// fuselage: a spine with rounded shoulders, tapering to a long nose
const HULL_AT = [[-0.76, 0.080, -0.040, 0.070, 0.028], [-0.46, 0.132, -0.078, 0.112, 0.044], [0.10, 0.132, -0.078, 0.106, 0.044],
                 [0.56, 0.094, -0.058, 0.068, 0.034], [0.96, 0.044, -0.030, 0.024, 0.016], [1.24, 0.011, -0.012, 0.000, 0.004]];   // along it: z; half its width; its bottom and top; how far its corners are cut
const hullAt = fairs(HULL_AT, [1, 2, 3, 4]);       // (between those it tapers in a curve)
const section = (w, y0, y1, c) => {                   // its section: a box whose corners are rounded (three faces to each) about as far as c cuts them
  const r = Math.min(1.45 * c, w, (y1 - y0) / 2), pts = [];
  for (const [sx, sy, a0] of [[1, -1, -1.5708], [1, 1, 0], [-1, 1, 1.5708], [-1, -1, 3.1416]])
    for (let q = 0; q <= 3; q++) { const a = a0 + q / 3 * 1.5708; pts.push([sx * (w - r) + r * Math.cos(a), (sy < 0 ? y0 + r : y1 - r) + r * Math.sin(a)]); }
  return pts;
};
part = 1;
{ const rings = [-0.76, -0.66, -0.56, -0.46, -0.27, -0.08, 0.10, 0.26, 0.42, 0.56, 0.70, 0.83, 0.96, 1.06, 1.15, 1.21, 1.24].map(z => at(z, section(...hullAt.map(f => f(z))))), mid = centroid([].concat(...rings));
  skin(rings, (k, i) => i === 7 ? PLATE : HULL, { crease: 50, kind: SKIN, panel: (k, i) => (k >> 1) * 4 + (i === 7 ? 0 : i >= 1 && i <= 6 ? 1 : i >= 8 && i <= 13 ? 2 : 3) });   // (its top is a darker spine; its plates: two rings long, and the spine, each side and the belly their own)
  face(rings[0], DARK, mid); face(rings[rings.length - 1], HULL, mid); }
// canopy: low, a glass dome over a frame at its base
part = 2;
{ const CAN = [[-0.14, 0.030, 0.104, 0.010], [0.05, 0.080, 0.100, 0.092], [0.30, 0.076, 0.094, 0.086], [0.57, 0.034, 0.064, 0.018]];   // along it: z; half its width; its foot; its height
  const hex = (w, yb, h) => [[-w, yb], [w, yb], [w * 0.80, yb + h * 0.62], [w * 0.42, yb + h], [-w * 0.42, yb + h], [-w * 0.80, yb + h * 0.62]];
  const can = fairs(CAN, [1, 2, 3]);
  const dome = (w, yb, h) => { const pts = [[-w, yb], [w, yb]]; for (let q = 1; q < 10; q++) { const a = q / 10 * 3.1416, c = Math.cos(a), s = Math.sin(a); pts.push([w * Math.sign(c) * Math.pow(Math.abs(c), 0.80), yb + h * Math.pow(s, 0.72)]); } return pts; };   // (a little squarer than a half ellipse)
  skin([-0.14, -0.09, -0.03, 0.05, 0.13, 0.21, 0.30, 0.38, 0.46, 0.52, 0.57].map(z => at(z, dome(can[0](z), can[1](z), can[2](z)))), GLASS, { crease: 55, kind: GLAZED, panel: () => 0 });
  skin([at(-0.16, hex(0.092, 0.096, 0.012)), at(0.58, hex(0.046, 0.058, 0.010))], PLATE, PLATES); }
// engines: round nacelles tucked against the hull, an intake forward and a nozzle aft, each with a lip and a depth
part = 3;
both((sd, m) => {
  const x = 0.262 * sd, y = -0.012, ring = ([z, r]) => at(z, round(r), x, y), NAC = [[-0.76, 0.088], [-0.58, 0.099], [-0.10, 0.099], [0.20, 0.083], [0.27, 0.062]], rad = fair(NAC.map(v => v[0]), NAC.map(v => v[1]));
  skin([-0.76, -0.67, -0.58, -0.34, -0.10, 0.00, 0.10, 0.20, 0.24, 0.27].map(z => ring([z, rad(z)])), k => k < 2 ? METAL : HULL, { kind: POD, panel: k => k < 2 ? 0 : k < 4 ? 1 : 2 });
  skin([[-0.87, 0.072], [-0.76, 0.088]].map(ring), DARK);                                               // the nozzle: its bell,
  skin([[-0.87, 0.072], [-0.87, 0.066]].map(ring), LIP, { crease: 0, mid: [x, y, 0] });                                //   its lip,
  skin([[-0.87, 0.066], [-0.80, 0.055], [-0.745, 0.036]].map(ring), k => k ? SOOT : DARK, { inside: true, shade: k => k ? 0.25 : 0.45 });   //   its throat,
  face(ring([-0.745, 0.036]), SOOT, [x, y, 0], PLAIN, 0.2);                                           //   and the back of it
  skin([[0.27, 0.062], [0.27, 0.052]].map(ring), PLATE, { crease: 0, mid: [x, y, 0] });                                  // the intake: its lip,
  skin([[0.27, 0.052], [0.215, 0.045]].map(ring), DARK, { inside: true, shade: () => 0.4 });             //   its duct,
  face(ring([0.215, 0.045]), SOOT, [x, y, 0], PLAIN, 0.25);
  skin([[-0.604, 0.0985], [-0.600, 0.103], [-0.555, 0.103], [-0.551, 0.0985]].map(ring), RUST, { panel: () => 0 });   // a band round it
});
// wings: thin, swept, drooping slightly toward the tips; a rounded leading edge, a fine trailing one
part = 4;
const FOIL = [1, 0.82, 0.60, 0.38, 0.20, 0.08, 0.02, 0.003];   // where along its chord its section has a corner: from the trailing edge forward (and the leading edge itself)
const foilT = s => (0.2969 * Math.sqrt(s) - 0.1260 * s - 0.3516 * s * s + 0.2843 * s * s * s - 0.1015 * s * s * s * s) / 0.1 * (1 - 0.14 * s) + 0.14 * s;   // how thick it is there, of its thickest (an aerofoil's; its trailing edge a seventh of that)
const wing = u => {                                  // the wing's section at span fraction u
  const x = 0.30 + 0.67 * u, y = -0.065 * u, t = 1.08 * (0.024 - 0.017 * u), zl = 0.25 - 0.40 * u, zt = -0.50 + 0.05 * u, pts = [];
  for (const s of FOIL) pts.push([x, y + t * foilT(s), zl + (zt - zl) * s]);
  pts.push([x, y, zl]);
  for (let q = FOIL.length - 1; q >= 0; q--) pts.push([x, y - t * foilT(FOIL[q]), zl + (zt - zl) * FOIL[q]]);
  return pts;
};
both((sd, m) => {
  const rings = m([0, 0.09, 0.16, 0.27, 0.42, 0.58, 0.68, 0.84, 1].map(wing));
  skin(rings, k => k === 5 ? RUST : HULL, { crease: 78, kind: WING, panel: (k, i) => (k < 3 ? 0 : k < 5 ? 1 : k) * 2 + (i < 8 ? 0 : 1) });   // (a stripe across it; its plates: three along it, above and below)
  face(rings[rings.length - 1], PLATE, centroid(rings[0]));
});
part = 5;
both((sd, m) => skin(m([box(0.26, 0.11, 0.37, 0.036, 0.058), box(0.82, 0.062, 0.082, 0.020, 0.030)]), HULL, PLATES));            // strakes running forward to the nose
part = 6;
both((sd, m) => { const r = m([box(-0.50, 0.958, 0.984, -0.215, 0.085), box(-0.12, 0.958, 0.984, -0.125, 0.020)]), mid = centroid(r[0].concat(r[1]));   // wingtip fins
  skin(r, PLATE, PLATES); face(r[0], DARK, mid); face(r[1], PLATE, mid); });
part = 7;
both((sd, m) => { const r = m([[[0.250, 0.080, -0.80], [0.272, 0.080, -0.80], [0.368, 0.335, -0.74], [0.356, 0.335, -0.74]],   // tail fins, canted outward
                               [[0.250, 0.080, -0.36], [0.272, 0.080, -0.36], [0.368, 0.335, -0.60], [0.356, 0.335, -0.60]]]), mid = centroid(r[0].concat(r[1]));
  skin(r, HULL, PLATES); face(r[0], PLATE, mid); face(r[1], PLATE, mid); });
// retro boosters: a small pod on each side of the nose, its nozzle facing forward
part = 8;
both((sd, m) => {
  const x = 0.118 * sd, y = -0.030, ring = ([z, r]) => at(z, round(r, 14), x, y);
  skin([[0.40, 0.012], [0.47, 0.034], [0.66, 0.036], [0.705, 0.030]].map(ring), k => k === 2 ? METAL : HULL, { panel: () => 0 });
  face(ring([0.40, 0.012]), HULL, [x, y, 0.5]);
  skin([[0.705, 0.030], [0.705, 0.025]].map(ring), LIP, { crease: 0, mid: [x, y, 0.5] });
  skin([[0.705, 0.025], [0.672, 0.016]].map(ring), DARK, { inside: true, shade: () => 0.35 });
  face(ring([0.672, 0.016]), SOOT, [x, y, 0.5], PLAIN, 0.25);
  skin([[0.637, 0.0355], [0.640, 0.039], [0.668, 0.039], [0.671, 0.0355]].map(ring), RUST, { panel: () => 0 });
});
// lift engines: an upright pod at each wingtip, its nozzle underneath
part = 9;
both((sd, m) => {
  const x = 1.0 * sd, z = -0.30, ring = ([y, r]) => Array.from({ length: 12 }, (_, i) => [x + r * Math.cos(i / 12 * 6.2832 + 0.2618), y, z + r * Math.sin(i / 12 * 6.2832 + 0.2618)]);
  skin([[-0.165, 0.040], [-0.120, 0.052], [0.030, 0.052], [0.062, 0.030]].map(ring), k => k === 0 ? METAL : HULL, { panel: () => 0 });
  face(ring([0.062, 0.030]), PLATE, [x, 0, z]);
  skin([[-0.165, 0.040], [-0.165, 0.034]].map(ring), LIP, { crease: 0, mid: [x, 0, z] });
  skin([[-0.165, 0.034], [-0.125, 0.024]].map(ring), DARK, { inside: true, shade: () => 0.35 });
  face(ring([-0.125, 0.024]), SOOT, [x, 0, z], PLAIN, 0.25);
  skin([[-0.108, 0.0515], [-0.105, 0.056], [-0.080, 0.056], [-0.077, 0.0515]].map(ring), RUST, { panel: () => 0 });
});
{ // a web joining each nacelle to the hull: no slot to see through between them
  part = 10;
  both((sd, m) => skin(m([box(-0.74, 0.05, 0.19, -0.016, -0.010), box(-0.60, 0.09, 0.19, -0.044, 0.016), box(-0.46, 0.10, 0.19, -0.048, 0.020), box(0.10, 0.10, 0.19, -0.048, 0.020), box(0.20, 0.09, 0.20, -0.040, 0.010), box(0.25, 0.09, 0.21, -0.018, -0.012)]), HULL, { crease: 20, panel: (k, i) => i }));   // (fined away to an edge at each end)
  // …and a lamp on each wingtip fin, at the back of its top edge, where it is seen from behind: red to port, green to starboard
  part = 11;
  both((sd, m) => { const c = [0.971 * sd, 0.088, -0.482], r = 0.012, pts = [[0, r, 0], [r, 0, 0], [0, 0, r], [-r, 0, 0], [0, 0, -r], [0, -r, 0]].map(p => [c[0] + p[0], c[1] + p[1], c[2] + p[2]]);
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1], [5, 2, 1], [5, 3, 2], [5, 4, 3], [5, 1, 4]]) for (const q of [i, j, k]) vert(pts[q], norm(sub(pts[q], c)), sd > 0 ? [0.08, 0.66, 0.30] : [0.76, 0.11, 0.08], 1, BEAD * 2 + 1); });
  // …and on the leading edge of each strake a small housing for a headlamp, its glass dark until the lamp is lit (the lamps' light is drawn over it: see LAMP_AT)
  part = 5;
  both((sd, m) => { const x = 0.262 * sd, y = 0.040, ring = ([z, r]) => at(z, round(r, 8), x, y);
    skin([[0.385, 0.003], [0.425, 0.010], [0.470, 0.011]].map(ring), HULL, { panel: () => 0 });
    face(ring([0.470, 0.011]), GLASS, [x, y, 0.4], GLAZED); });
}
{ // a short skid under its nose: standing, it rests on that and on its two wingtip fins (see REST: all three reach 0.215 below its middle). It does not fold
  part = 12;
  const tube = r => { skin(r, LIP, PLATES); const mid = centroid([].concat(...r)); face(r[0], LIP, mid); face(r[r.length - 1], LIP, mid); };
  const sq = (y, z) => [[-0.007, y, z - 0.007], [0.007, y, z - 0.007], [0.007, y, z + 0.007], [-0.007, y, z + 0.007]];
  tube([sq(-0.040, 0.70), sq(-0.207, 0.73)]);                                                                                             // its leg, raked a little forward
  tube([box(0.69, -0.018, 0.018, -0.215, -0.206), box(0.78, -0.018, 0.018, -0.215, -0.206), box(0.82, -0.014, 0.014, -0.200, -0.193)]);   // its shoe, turned up at the toe
}
// How open to the sky each place on it is: how much the ship's other parts stand over it. The ship is taken for a
// few plain solids (as its shadow is, in the ground's shader); a place is shut in by how far inside any solid but
// its own the points up to 0.3 out along its normal are.
{ const sd2 = (px, py, hx, hy) => { const dx = Math.abs(px) - hx, dy = Math.abs(py) - hy; return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0); };
  const sd3 = (dx, dy, dz) => Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dy, dz), 0);
  const nac = fair([-0.87, -0.76, -0.58, -0.10, 0.20, 0.27], [0.072, 0.088, 0.099, 0.099, 0.083, 0.062]);
  const solids = [
    [1, (x, y, z) => { const zc = clamp(z, -0.76, 1.24), w = hullAt[0](zc), y0 = hullAt[1](zc), y1 = hullAt[2](zc), r = Math.min(hullAt[3](zc), w); return Math.max(sd2(x, y - (y0 + y1) / 2, w - r, (y1 - y0) / 2 - r) - r, Math.abs(z - 0.24) - 1.0); }],
    [2, (x, y, z) => (Math.hypot(x / 0.080, (y - 0.10) / 0.092, (z - 0.20) / 0.36) - 1) * 0.08],
    [3, (x, y, z) => Math.max(Math.hypot(x - 0.262, y + 0.012) - nac(clamp(z, -0.87, 0.27)), Math.abs(z + 0.30) - 0.57)],
    [4, (x, y, z) => { const u = clamp((x - 0.30) / 0.67, 0, 1); return sd3(Math.abs(x - 0.635) - 0.335, Math.abs(y + 0.065 * u) - (0.024 - 0.017 * u), Math.max(z - (0.25 - 0.40 * u), (-0.50 + 0.05 * u) - z) * 0.86); }],
    [5, (x, y, z) => { const v = clamp((z - 0.26) / 0.56, 0, 1); return sd3(Math.max((0.11 - 0.048 * v) - x, x - (0.37 - 0.288 * v)), Math.abs(y - (0.047 - 0.022 * v)) - (0.011 - 0.006 * v), Math.abs(z - 0.54) - 0.28); }],
    [6, (x, y, z) => { const v = clamp((z + 0.50) / 0.38, 0, 1); return sd3(Math.abs(x - 0.971) - 0.013, Math.max((-0.215 + 0.09 * v) - y, y - (0.085 - 0.065 * v)), Math.abs(z + 0.31) - 0.19); }],
    [7, (x, y, z) => { const v = clamp((y - 0.08) / 0.255, 0, 1); return sd3(Math.abs(x - (0.261 + 0.101 * v)) - (0.011 - 0.005 * v), Math.abs(y - 0.2075) - 0.1275, Math.max(z - (-0.36 - 0.24 * v), (-0.80 + 0.06 * v) - z)); }],
    [8, (x, y, z) => Math.max(Math.hypot(x - 0.118, y + 0.030) - 0.035, Math.abs(z - 0.5525) - 0.1525)],
    [9, (x, y, z) => Math.max(Math.hypot(x - 1.0, z + 0.30) - 0.052, Math.abs(y + 0.0515) - 0.1135)],
  ];
  const memo = new Map();
  for (let i = 0; i < mesh.length / 10; i++) {
    const o = i * 10, own = partOf[i], key = own + "," + mesh.slice(o, o + 6).map(v => Math.round(v * 2000)).join(",");
    let open = memo.get(key);
    if (open === undefined) {
      let shut = 0;
      if (own < 10) for (let q = 1; q <= 5; q++) {
        const h = 0.06 * q, x = Math.abs(mesh[o] + mesh[o + 3] * h), y = mesh[o + 1] + mesh[o + 4] * h, z = mesh[o + 2] + mesh[o + 5] * h;
        let d = 9; for (const [id, f] of solids) if (id !== own && !(own === 4 && id === 6) && !(own === 6 && id === 4)) d = Math.min(d, f(x, y, z));
        shut += Math.max(h - Math.max(d, 0), 0) / h * (q === 1 ? 0.30 : 0.70 / 4) * (1.15 - 0.15 * q);
      }
      if (own === 10) shut = 0.45;                     // (the webs: down in the slot between hull and nacelle)
      memo.set(key, open = 1 - 0.7 * clamp(shut, 0, 1));
    }
    const kind = Math.floor(mesh[o + 9] / 2), shade = mesh[o + 9] - 2 * kind;
    mesh[o + 9] = kind * 2 + clamp(shade * open, 0.02, 1);
  }
}
const OPAQUE = mesh.length / 10;
// The solid ship's middle, half its length each way, and how far from its middle its furthest corner is, in the
// model: for the picture its shadow is read from (see SHIP_SHADE).
const SHIP_MID = [0, 0, 0], SHIP_HALF = [0, 0, 0]; let SHIP_OUT = 0;
{ const lo = [9, 9, 9], hi = [-9, -9, -9];
  for (let i = 0; i < OPAQUE; i++) for (let q = 0; q < 3; q++) { lo[q] = Math.min(lo[q], mesh[i * 10 + q]); hi[q] = Math.max(hi[q], mesh[i * 10 + q]); }
  for (let q = 0; q < 3; q++) { SHIP_MID[q] = (lo[q] + hi[q]) / 2; SHIP_HALF[q] = (hi[q] - lo[q]) / 2; }
  for (let i = 0; i < OPAQUE; i++) SHIP_OUT = Math.max(SHIP_OUT, Math.hypot(mesh[i * 10] - SHIP_MID[0], mesh[i * 10 + 1] - SHIP_MID[1], mesh[i * 10 + 2] - SHIP_MID[2])); }

// Engine light (unlit, drawn additively): a hot core in each nozzle and a tight halo around it.
function disc(cx, cy, z, r, alpha, core, edge){
  for (let i = 0; i < 16; i++) {
    const a0 = i / 16 * 6.2832, a1 = (i + 1) / 16 * 6.2832;
    mesh.push(cx, cy, z, 0, 0, 0, core[0], core[1], core[2], alpha,
              cx + r * Math.cos(a0), cy + r * Math.sin(a0), z, 0, 0, 0, edge[0], edge[1], edge[2], 0,
              cx + r * Math.cos(a1), cy + r * Math.sin(a1), z, 0, 0, 0, edge[0], edge[1], edge[2], 0);
  }
}
for (const x of [-0.262, 0.262]) {
  disc(x, -0.012, -0.872, 0.074, 1.0, [1.0, 0.90, 0.72], [1.0, 0.55, 0.20]);
  disc(x, -0.012, -0.875, 0.175, 0.42, [1.0, 0.60, 0.24], [1.0, 0.45, 0.15]);
}
const GLOWS = mesh.length / 10 - OPAQUE;
// Booster flame (unlit, additive): a cone from the nozzle at z = 0 back to z = -1, stretched to length when drawn.
for (const [r, len, core, a] of [[0.070, 1.0, [1.0, 0.62, 0.28], 0.55], [0.040, 0.62, [0.80, 0.90, 1.0], 0.95]])
  for (let i = 0; i < 10; i++) {
    const a0 = i / 10 * 6.2832, a1 = (i + 1) / 10 * 6.2832;
    mesh.push(r * Math.cos(a0), r * Math.sin(a0), 0, 0, 0, 0, core[0], core[1], core[2], a,
              r * Math.cos(a1), r * Math.sin(a1), 0, 0, 0, 0, core[0], core[1], core[2], a,
              0, 0, -len, 0, 0, 0, 1.0, 0.45, 0.15, 0);
  }
const FLAME = mesh.length / 10 - OPAQUE - GLOWS;

// Vapour trails: one ribbon per engine, rebuilt every frame from where the engines have been.
const TRAIL_N = 30, TRAIL_DT = 0.055;
const trailPts = [new Float32Array(TRAIL_N * 3), new Float32Array(TRAIL_N * 3)];
const trailHot = new Float32Array(TRAIL_N);        // how hard the boosters were burning when each point was laid
const trailFar = new Float32Array(TRAIL_N);        // …and how much of the autopilot's deep-space drive was in it (see /drive.js)
const trailVel = [new Float32Array(TRAIL_N * 3), new Float32Array(TRAIL_N * 3)];   // and which way the gas there is still going
// The first stretch of a trail bends from its flame's line onto the gas's own. The flame is drawn straight back along
// the hull; the gas lies where it has gone, which in air is back along the ship's way. With the nose off that way
// (in a turn, a roll, or turned freely in thin air) a ribbon drawn through the gas alone left the nozzle at an angle
// to its flame, the two standing as a V. So the ribbon is drawn between the hull's line and the gas: on the hull's
// line at the nozzle, half-way to the gas two and a half flame's lengths along, and nearer the gas the further back,
// without end. It turns the one way and stays turned: seen from behind, down the flame, a few degrees between hull
// and gas are a wide angle on the screen, and a ribbon that swung out past the gas's line to be back on it by a
// set distance (as this did: three quarters as far again, then back, with a corner where it landed) showed as a
// kink in every turn. What is left of that is an eighth, spread over the length of the trail.
const TRAIL_EASE = 2.5, EASE_N = 10;   // how far along the gas's path the ribbon is half-way from the hull's line to the gas, in flame's lengths; and how many points draw the bend
// A smooth line through points that are not evenly spaced: the place u of the way from p1 to p2 (p0 before them, p3
// after). Each point's direction is fitted to its two neighbours by how far off each is. (Taken as evenly spaced, a
// short stretch beside a long one overshot its own end and came back: a fold in the ribbon where the bend's close
// points met the gas's far ones.)
function trailBetween(p0, p1, p2, p3, u){
  const l0 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]), l1 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]), l2 = Math.hypot(p3[0] - p2[0], p3[1] - p2[1], p3[2] - p2[2]);
  const u2 = u * u, u3 = u2 * u, h1 = 2 * u3 - 3 * u2 + 1, h2 = u3 - 2 * u2 + u, h3 = 3 * u2 - 2 * u3, h4 = u3 - u2, q = [0, 0, 0];
  for (let j = 0; j < 3; j++) {
    const d0 = p1[j] - p0[j], d1 = p2[j] - p1[j], d2 = p3[j] - p2[j];
    const m1 = l0 > 1e-9 && l1 > 1e-9 ? (d0 * l1 * l1 / l0 + d1 * l0) / (l0 + l1) : d1, m2 = l2 > 1e-9 && l1 > 1e-9 ? (d1 * l2 + d2 * l1 * l1 / l2) / (l1 + l2) : d1;
    q[j] = h1 * p1[j] + h2 * m1 + h3 * p2[j] + h4 * m2;
  }
  return q;
}
function trailEase(raw, age, back, half){   // raw: the gas, the nozzle first; age: how long each point has been out; back: the hull's way back (all as the camera sees them); half: how far along the ribbon is half-way to the gas
  const s = [0]; let total = 0;
  for (let i = 1; i < raw.length; i++) { total += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1], raw[i][2] - raw[i - 1][2]); s.push(total); }
  const L = Math.min(2 * half, total), p = [], a = [];
  if (!(L > 1e-6)) return { p: raw, a: age };
  const lean = (q, d) => {   /* a place of the gas, d along it, drawn towards the place as far along the hull's line: all of the way at the nozzle, half of it at `half`, less and less after (and never so far as to bring it nearer the camera than the trail is let come) */
    const x = d / half, h = [raw[0][0] + back[0] * d, raw[0][1] + back[1] * d, raw[0][2] + back[2] * d], k = Math.max(0, Math.min(1 / (1 + x * x), h[2] < 0.10 && q[2] > h[2] ? (q[2] - 0.10) / (q[2] - h[2]) : 1));
    return [q[0] + (h[0] - q[0]) * k, q[1] + (h[1] - q[1]) * k, q[2] + (h[2] - q[2]) * k];
  };
  for (let k = 0, j = 0; k <= EASE_N; k++) {
    const d = L * k / EASE_N; while (j < raw.length - 2 && s[j + 1] < d) j++;
    const u = s[j + 1] > s[j] ? (d - s[j]) / (s[j + 1] - s[j]) : 0;
    p.push(lean(trailBetween(raw[Math.max(j - 1, 0)], raw[j], raw[j + 1], raw[Math.min(j + 2, raw.length - 1)], u), d)); a.push(age[j] + (age[j + 1] - age[j]) * u);
  }
  for (let i = 1; i < raw.length; i++) if (s[i] > 2.2 * half) { p.push(lean(raw[i], s[i])); a.push(age[i]); }
  return { p, a };
}
let trailT = 0, trailLive = 0;

// ── A small system ───────────────────────────────────────────────────────────
// The planet is a globe; the moon is a smaller one that goes round it; the sun is a third, a long way off. Every
// place is measured from the planet's centre, along axes that do not turn. The ground of a world is made as six
// flat maps — the faces of a cube — each wrapped onto its sixth of the globe: a place in a map is (x, z) across it
// and y its height, and the six maps lie side by side along x. Everything that makes the ground (islands, plants,
// grass) works in a map, as on a plane, and the shaders do the wrapping.
const PLANET_R = 288 / Math.PI;     // the planet's radius at sea level, 91.7: a quarter of the way round it is 144 units, eighteen chunks of ground; small enough to see it curve and to fly round in a minute and a half, big enough for islands with mountains and open sea between
const MOON_R = 128 / Math.PI;       // the moon's, 40.7: a quarter of the way round it is 64 units
const MOON_GREW = Math.round(MOON_R * Math.PI / 64);   // how many times the size it is of the Moon whose ground's made-up parts were sized (1, or 2): those keep their sizes in units — craters, boulders, pits, the dust's roll — so a larger Moon has more of them, not larger ones
const SEA = -0.60;                  // the height sea level is given in the maps: the sky's units, in which the cloud deck lies from BASE to TOP
const PITCH = 192;                  // how far apart the six maps lie along x
const FACES = [                     // each face's axes: the way its map's x runs, its z, and straight out of it
  [[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
];
const FACE_M = FACES.map(F => new Float32Array([...F[0], ...F[1], ...F[2]]));
const faceX = f => (f - 2.5) * PITCH;                // the middle of a face's map
// g: how hard it pulls at its surface; mu: g R²; half: half the width of one of its maps; top: how high its ground can stand
const planet = { name: "planet", R: PLANET_R, g: 1.2, mu: 1.2 * PLANET_R * PLANET_R, pos: [0, 0, 0], vel: [0, 0, 0], half: 72, top: 5.6, air: 1 };
const moon = { name: "moon", R: MOON_R, g: 0.7, mu: 0.7 * MOON_R * MOON_R, pos: [0, 0, 0], vel: [0, 0, 0], half: 16 * MOON_GREW, top: 0.8 * MOON_GREW, air: 0, far: 420, up: MOON_GREW > 1 ? 23 : 14 };   // (up: how high over it the autopilot parks the ship. A Moon of twice the radius and the same pull is gone round at 4.6 a second where the smaller is at 2.9, and a ship leaving it for the Earth from its far side sheds that and sinks before it climbs: from 23 up it comes no nearer the ground than from 14 over the smaller, about nine)
// The sun: near enough to fly to, and small enough from the planet to be a sun in its sky (2.6° across the half).
// Its pull is Newton's, like the others'. Its surface is where it is drawn, at R (`floor`: how far above that the
// ship is stopped, which is not at all); there is nothing there to stand on, and to touch it is to be destroyed.
// (`hold`: how far off it the autopilot is held, should it come so low: see tick.)
const sun = { name: "sun", R: 220, g: 0.3, mu: 14520, pos: [0, 0, 0], vel: [0, 0, 0], far: 2400, air: 0, top: 4, floor: 0 };   // (R: 10.5 degrees wide from the Earth. It is twice as wide as it was first made, and as heavy as it was: its pull, mu, is by its mass, so nothing that goes round it has moved; g is what that pull comes to at its surface)
const SUN_CUE = 770;                 // how near the sun's centre the ship is told it is in the sun's gravity (for the other worlds, seven of their radii: for the sun that would be beyond Mercury)
planet.label = "EARTH"; planet.the = "EARTH"; moon.label = "MOON"; moon.the = "THE MOON"; sun.label = "SUN"; sun.the = "THE SUN";   // as the readouts name them
// The other planets — Mercury, Venus, Mars — are /planets.js's (which see): each a world like these, with its own
// numbers and its own track round the sun (b.move(t) puts it where it is at a time, and says how it is moving and
// how its way is bending, b.acc). They come a moment after the page has begun (see adoptPlanets); until they have,
// and if they never do, there are none, and every list here is as it always was.
const PLANETS = [], WORLDS = [planet, moon, sun], OTHERS = [moon, sun], HAILS = [moon, planet, sun];   // the planets; every world; every world but the Earth; and the worlds in the order they are looked for on the screen
// Each world's own axes, in the system's, which are fixed to the stars with the planet's centre at their middle.
// The planet turns once a day about its pole (see turnEarth). The moon turns once as it goes
// round, keeping one face to the planet (see setMoon): ax is its axes now, spin how it is turning (rad/s, as a vector).
const WORLD_AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
planet.ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; planet.spin = [0, 0, 0]; sun.ax = WORLD_AX; moon.ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; moon.spin = [0, 0, 0];
const into = (b, v) => b.ax === WORLD_AX ? v : [dot(v, b.ax[0]), dot(v, b.ax[1]), dot(v, b.ax[2])];   // a direction in the system's axes, in a world's own
const outof = (b, v) => b.ax === WORLD_AX ? v : [b.ax[0][0] * v[0] + b.ax[1][0] * v[1] + b.ax[2][0] * v[2], b.ax[0][1] * v[0] + b.ax[1][1] * v[1] + b.ax[2][1] * v[2], b.ax[0][2] * v[0] + b.ax[1][2] * v[1] + b.ax[2][2] * v[2]];
// Where a place in a world's maps is, from the world's centre.
function onGlobe(b, x, y, z, out){
  const f = clamp(Math.floor(x / PITCH + 3), 0, 5), F = FACES[f], ta = Math.tan((x - faceX(f)) / b.R), tb = Math.tan(z / b.R), l = (b.R + y - SEA) / Math.hypot(ta, tb, 1);
  out[0] = (F[0][0] * ta + F[1][0] * tb + F[2][0]) * l; out[1] = (F[0][1] * ta + F[1][1] * tb + F[2][1]) * l; out[2] = (F[0][2] * ta + F[1][2] * tb + F[2][2]) * l;
  return out;
}
// …and back: where the place under (or over) p is in the maps. Leaves inMap.x, inMap.z and inMap.f, its face.
function inMap(b, p){
  const ax = Math.abs(p[0]), ay = Math.abs(p[1]), az = Math.abs(p[2]);
  const f = ax >= ay && ax >= az ? (p[0] > 0 ? 0 : 1) : ay >= az ? (p[1] > 0 ? 2 : 3) : (p[2] > 0 ? 4 : 5), F = FACES[f], w = dot(p, F[2]);
  inMap.f = f; inMap.x = faceX(f) + b.R * Math.atan(dot(p, F[0]) / w); inMap.z = b.R * Math.atan(dot(p, F[1]) / w);
}
// The real worlds. The planet is the Earth and the moon the Moon, small: their shapes come from /terrain.js (which
// see, for where its data is from), fetched once the page is flying. `real` is 0 until it is known whether that
// data has come (no ground is built till then), then 1 if it has, or 2 if it could not be had — when the worlds
// are made up instead, as they were before there was any.
let real = 0, terra = null;
// How much taller than life the land stands: at this size an eight-kilometre mountain would be an eighth of a unit,
// lower than the ship is wide. EARTH_UP and MOON_UP: units of height to a metre of the real thing.
// (The Moon's was 12 until it was flown at 12, 6, 3, 2 and 1, and 3 chosen: its highest ground is 0.36 units, Tycho a
// bowl a unit across and 0.15 deep. Only its MEASURED ground follows this number; the small craters and boulders
// /airless.js makes are life-size whatever it is. What was judged by eye when it was 12 and should not change with
// it — where boulders lie, the land's shadows, the far Moon's shape and shading — is written below in terms of
// MOON_WAS / MOON_TALL, so that it means at any scale what it meant at 12.)
// (The Earth's land is drawn 20 times taller than life. At 40 a range was a wall: Everest's ground stood 3.1 units,
// sixteen times the ship's width, and the Alps 1.9; at 20 they stand 1.6 and 0.95, and a plain before them reads as
// a plain. The heights are a grid's, 26 km to a cell, which holds no peak whole: its Everest is 6,005 m. Much of the
// land's look was written for 40 and says what kind of place a place is, not how tall it is drawn; that is asked of
// the ground as it stood at EARTH_WAS (earthLand.was): the distance from the shore that is made for the real land
// out of its height (see buildGround), and how steep a place is, wherever that tells a mountain's flank from a
// plain — where rock shows, where forest, snow, grass and trees stop, where a river or a town's lamps are hidden
// (steepWas in the ground's shader; the plants' and the grass's own tests). A flank drawn half as steep is still a
// flank. The small islands that were already held to a slope of their own stand as they stood, and are asked as
// they are.)
const EARTH_TALL = 20, EARTH_WAS = 40, MOON_TALL = 3, MOON_WAS = 12;
const EARTH_UP = EARTH_TALL * PLANET_R / 6371008.8, MOON_UP = MOON_TALL * MOON_R / 1737400;
// The Earth's ground at the place under p (from its centre): how high it stands over the sea, in the world's units —
// or, under the sea, how deep (negative). The real shape, with ridges and hills of the land's own roughness added
// where the real thing is too coarse to have them; the coast is left where it is.
const ISLE_SLOPE = 0.6;                                // (rise over half its width, as drawn)
const ISLE_STEEP = 1.0;                                // (and for each island of a patch: its top over how far its innermost land is from its coast, as drawn)
function isleEase(q, one, was){                        // how much of the Earth's exaggeration an island patch's land is given: 1, or less for the steep ones (was: of the exaggeration at EARTH_WAS)
  const up = was ? EARTH_UP * EARTH_WAS / EARTH_TALL : EARTH_UP, ease = was ? "easeWas" : "ease";
  if (q[ease] === undefined) { const rise = q.top * up, half = 0.5 * q.wtop * PLANET_R / 6371.0088; q[ease] = Math.min(1, ISLE_SLOPE * half / Math.max(rise, 1e-6)); }
  // A patch is eased by its tallest island; a small one beside it (La Palma beside Tenerife) is as tall and a third
  // as wide, and at the patch's share would be a wedge: so each island is eased by its own shape too, where the
  // islands' file says what that is (terrain.js: markIsles).
  if (one) { if (one[ease] === undefined) one[ease] = Math.min(q[ease], ISLE_STEEP * one.reach * PLANET_R / 6371.0088 / Math.max(one.top * up, 1e-6)); return one[ease]; }
  return q[ease];
}
function earthLand(p){
  const m = terra.earth.height(p[0], p[1], -p[2]);   // (-z: see realUv)
  earthLand.alt = m;                                  // (its true height over the sea, in metres: the shore is found by it — see shoreCut)
  if (m <= 0) { earthLand.was = m * EARTH_UP * EARTH_WAS / EARTH_TALL; return m * EARTH_UP; }
  // The small real islands (terrain.js: finer patches of the grid) are oceanic volcanoes, steeper than any range the
  // coarse grid can hold: drawn as many times too tall as the rest, the steepest would stand taller than they are wide.
  // So inside a patch the land is raised by less, by as much as keeps that island's mean slope to ISLE_SLOPE — eased
  // in over a cell and a half from the patch's rim, which lies in the sea, so nothing steps.
  const isle = terra.earth.hit;
  const UP = isle ? EARTH_UP * (1 + (isleEase(isle, terra.earth.isle) - 1) * Math.min(terra.earth.deep / 1.5, 1)) : EARTH_UP;
  const UP_WAS = EARTH_UP * EARTH_WAS / EARTH_TALL * (isle ? 1 + (isleEase(isle, terra.earth.isle, true) - 1) * Math.min(terra.earth.deep / 1.5, 1) : 1);
  const l = Math.hypot(p[0], p[1], p[2]), x = p[0] / l, y = p[1] / l, z = p[2] / l;
  let rug = sstep(250, 2600, m), low = sstep(0, 150, m);
  // A lake lies level. The data has it so (Titicaca is 3,810 m from shore to shore); the roughness made up here for
  // high ground would stand ridges a sixth of a unit tall in the middle of it. So where the land's cover says water
  // — on ground high enough to be given any ridges at all — there is none of it.
  if (m > 250) { earthLand.kind = terra.earth.cover(p[0], p[1], -p[2]); const still = 1 - sstep(0.15, 0.85, terra.earth.weights[0]); rug *= still; low *= still; }
  // On the lowlands the fine relief is still there, but both octaves of ridge noise have zero weight.
  const ridged = rug ? 1 + 0.5 * rug * (ridge3(x * 61, y * 61 + 3, z * 61) - 0.45) : 1;
  const rough = low * (0.036 * (vn3(x * 140, y * 140, z * 140 + 5) - 0.5) + (rug ? 0.05 * rug * (vn3(x * 290 + 2, y * 290, z * 290) - 0.5) : 0));
  const h = m * UP * ridged + rough;
  earthLand.was = Math.min(Math.max(m * UP_WAS * ridged + rough, 0.004), planet.top - 0.02);   // (the same place with the land EARTH_WAS times taller than life: the made roughness is of one size at any scale)
  return Math.min(Math.max(h, 0.004), planet.top - 0.02);
}
const spot = [0, 0, 0];
// How thick the planet's air is at a height over its sea: 1 at the sea, thinning fast, and none at all above 16.
const AIR_TOP = 28, AIR_H = 4.4;    // where the air ends; and the height over which it thins to 1/e
const airAt = h => h >= AIR_TOP ? 0 : Math.exp(-Math.max(h, 0) / AIR_H) * (1 - sstep(22, AIR_TOP, h));

// The moon, where the real one's shape is not to be had: grey dust over rock. Bright highlands, rolling and ridged, with ranges of mountains; dark flat seas of
// old lava (its maria), ringed by more mountains; craters of every size — great basins with flat floors and a peak
// in the middle, bowls, and pits — the freshest of them with bright rays of thrown-out dust; winding canyons
// (rilles) to fly along; and fields of boulders. All of it is laid out on the globe itself, not on the maps, so
// nothing shows at the maps' seams.
function h3(ix, iy, iz){
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function vn3(x, y, z){                                // smooth value noise in space, 0..1
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = h3(ix, iy, iz), b = h3(ix + 1, iy, iz), c = h3(ix, iy + 1, iz), d = h3(ix + 1, iy + 1, iz);
  const e = h3(ix, iy, iz + 1), f = h3(ix + 1, iy, iz + 1), g = h3(ix, iy + 1, iz + 1), k = h3(ix + 1, iy + 1, iz + 1);
  const lo = a + (b - a) * fx + (c + (d - c) * fx - a - (b - a) * fx) * fy, hi = e + (f - e) * fx + (g + (k - g) * fx - e - (f - e) * fx) * fy;
  return lo + (hi - lo) * fz;
}
const ridge3 = (x, y, z) => { const n = 1 - Math.abs(2 * vn3(x, y, z) - 1); return n * n; };   // ridged noise: 1 along its crests
const craters = [], rilles = [];
{
  let sd = 0x51f15e;
  const r = () => { sd = (Math.imul(sd ^ (sd >>> 15), 2246822519) + 0x9e3779b9) | 0; return ((sd ^ (sd >>> 13)) >>> 0) / 4294967296; };
  const anyWay = () => { const y = 2 * r() - 1, a = 6.2832 * r(), q = Math.sqrt(1 - y * y); return [q * Math.cos(a), y, q * Math.sin(a)]; };
  for (let i = 0; i < 250; i++) {
    const d = anyWay(), u = r(), big = i < 5, mid = i < 34;
    const rad = big ? 0.20 + 0.12 * u : mid ? 0.075 + 0.085 * u : 0.030 + 0.034 * u * u;   // its radius, as an angle at the moon's centre: basins 4 to 6.5 units across the half, bowls 1.5 to 3.3, pits 0.6 to 1.3
    const deep = MOON_R * rad * (big ? 0.075 : mid ? 0.18 : 0.28) * (0.8 + 0.4 * r());
    const fresh = !big && i % 21 === 7 && rad > 0.036;                         // a young one: it still has its rays
    const e1 = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), e2 = cross(d, e1);
    craters.push({ d, rad, cos: Math.cos(Math.min(3, rad * (fresh ? 7.5 : 1.7))), deep, rim: (big ? 0.50 : 0.42) * deep,
      flat: big ? 0.50 : mid ? 0.22 : 0,                                       // how much of it is level floor
      peak: big ? 0.55 * deep : mid && rad > 0.11 ? 0.40 * deep : 0,           // the mountain in its middle
      fresh, e1, e2, rays: 7 + Math.floor(6 * r()), ph: 6.2832 * r() });
  }
  // Rilles: each runs along a great circle from a place (a) toward another (b), winding from side to side of it.
  // len: its length, w: half its width, amp: how far it winds (all angles at the moon's centre); deep: its depth.
  for (let i = 0; i < 7; i++) {
    const a = anyWay(), b = norm(cross(cross(a, anyWay()), a)), great = i === 0;
    rilles.push({ a, b, n: cross(a, b), len: great ? 2.3 : 0.7 + 0.9 * r(), w: great ? 0.060 : 0.026 + 0.012 * r(), amp: great ? 0.10 : 0.05 + 0.05 * r(),
      f: great ? 5.5 : 9 + 6 * r(), ph: 6.2832 * r(), deep: great ? 1.25 : 0.6 + 0.3 * r() });
  }
}
const MOON_TOP = 2.2;               // nothing on the moon stands higher than this over its datum
// The real Moon's heights, read smoothly. /terrain.js reads them in straight lines from point to point (a point
// every twelfth of a unit), which from far off is all that is wanted; close to, every line between two points is a
// crease in the ground. This reads the same points as a smooth surface through them (Catmull and Rom's curve), at
// a place in one of the Moon's own maps (f: the face; x, z: from its middle), in metres. Each of the Moon's maps is
// one face of the data's grid, turned or mirrored: which, and how, is found once by asking where three places are
// (moonGrid), and checked against /terrain.js's own reading; if it does not agree the straight-line reading is kept.
let moonMaps = null;
function moonGrid(){
  const G = terra.moon.grids.height, n = G.n, w = G.w, H = G.data, q = [0, 0, 0];
  const at = (f, x, z) => {                             // (where /terrain.js looks for a place: it keeps this to itself)
    onGlobe(moon, faceX(f) + x, SEA, z, q); const X = q[0], Y = q[1], Z = -q[2], ax = Math.abs(X), ay = Math.abs(Y), az = Math.abs(Z); let g, u, v;
    if (ax >= ay && ax >= az) { if (X > 0) { g = 0; u = -Z / X; v = Y / X; } else { g = 1; u = -Z / X; v = -Y / X; } }
    else if (ay >= az) { if (Y > 0) { g = 2; u = X / Y; v = -Z / Y; } else { g = 3; u = -X / Y; v = -Z / Y; } }
    else if (Z > 0) { g = 4; u = X / Z; v = Y / Z; } else { g = 5; u = X / Z; v = -Y / Z; }
    return [g, (Math.atan(u) * 2 / Math.PI + 0.5) * n, (Math.atan(v) * 2 / Math.PI + 0.5) * n];
  };
  const maps = [];
  for (let f = 0; f < 6; f++) { const o = at(f, 0, 0), a = at(f, 4, 0), b = at(f, 0, 4); maps.push({ o: o[0] * (n + 1), s0: o[1], t0: o[2], sx: (a[1] - o[1]) / 4, sz: (b[1] - o[1]) / 4, tx: (a[2] - o[2]) / 4, tz: (b[2] - o[2]) / 4 }); }
  const M = { maps, n, w, H };
  for (let k = 0; k < 60; k++) {                         // at the data's own points both readings give the data: at sixty of them, do they?
    const f = k % 6, x = (Math.floor(h3(k, 3, 7) * (n + 1)) / n - 0.5) * 2 * moon.half, z = (Math.floor(h3(k, 5, 1) * (n + 1)) / n - 0.5) * 2 * moon.half;
    onGlobe(moon, faceX(f) + x, SEA, z, q);
    if (Math.abs(moonSmooth(f, x, z, M) - terra.moon.height(q[0], q[1], -q[2])) > 0.5) return null;
  }
  return M;
}
const curve = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
function moonSmooth(f, x, z, M){
  const m = M.maps[f], n = M.n, w = M.w, H = M.H, sv = m.s0 + m.sx * x + m.sz * z, tv = m.t0 + m.tx * x + m.tz * z;
  const i = clamp(Math.floor(sv), 0, n - 1), j = clamp(Math.floor(tv), 0, n - 1), fx = sv - i, fy = tv - j, i0 = m.o + (i > 0 ? i - 1 : 0), i1 = m.o + i, i3 = m.o + (i < n - 1 ? i + 2 : n);
  const j0 = (j > 0 ? j - 1 : 0) * w, j1 = j * w, j2 = j1 + w, j3 = (j < n - 1 ? j + 2 : n) * w;
  return curve(curve(H[j0 + i0], H[j0 + i1], H[j0 + i1 + 1], H[j0 + i3], fx), curve(H[j1 + i0], H[j1 + i1], H[j1 + i1 + 1], H[j1 + i3], fx),
               curve(H[j2 + i0], H[j2 + i1], H[j2 + i1 + 1], H[j2 + i3], fx), curve(H[j3 + i0], H[j3 + i1], H[j3 + i1 + 1], H[j3 + i3], fx), fy);
}
// The moon's ground at the place under p (from its centre): its height, as the maps give heights. Leaves
// moonLand.rim, .floor, .mare and .ray: how much of a crater's rim the place is, how deep in a crater's bowl or a
// canyon, how much of a sea of lava, and how bright with a young crater's rays (each 0..1).
// (Given the place in the Moon's maps as well — f, mx, mz — the real Moon's shape is read smoothly: see moonSmooth.
// That is the ground close to; from far off, and for the ground built to be seen from far off, it is not asked for.
// plain: without the finest of its roughness, which only ground with a corner every twentieth of a unit can hold.)
function moonLand(p, f, mx, mz, plain){
  const l = Math.hypot(p[0], p[1], p[2]), x = p[0] / l, y = p[1] / l, z = p[2] / l;
  if (real === 1) {                                    // the real Moon: its own shape, and the fine roughness of its dust
    const G = MOON_GREW, rough = vn3(x * 23 * G, y * 23 * G + 4, z * 23 * G) - 0.5;
    if (f !== undefined && (Math.abs(mx) > moon.half || Math.abs(mz) > moon.half)) { inMap(moon, p); f = inMap.f; mx = inMap.x - faceX(f); mz = inMap.z; }   // (a place past the edge of its map: on the map it is in)
    let h = (f !== undefined && moonMaps ? moonSmooth(f, mx, mz, moonMaps) : terra.moon.height(x, y, -z)) * MOON_UP + 0.045 * rough + (plain ? 0 : 0.02 * (vn3(x * 61 * G + 3, y * 61 * G, z * 61 * G) - 0.5)), rim = 0, floor = 0;
    // …and small craters at and under the grain of the real thing's picture (it has a point every 7 km, and holds
    // a crater whole from some 20 km across): pits 7 to 14 km across the half, as the real Moon is covered with —
    // one to a cell of a grid, where a cell has one. The largest of them are as large as the smallest craters the
    // picture holds whole.
    const S = 34 * G, gx = x * S, gy = y * S, gz = z * S, ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz);
    if (h3(ix, iy, iz) < 0.6) {
      const r0 = 0.14 + 0.13 * h3(ix + 7, iy + 3, iz + 11), room = 1 - 2 * r0;
      const q = Math.hypot(gx - ix - 0.5 - (h3(ix + 1, iy + 5, iz + 2) - 0.5) * room, gy - iy - 0.5 - (h3(ix + 4, iy + 1, iz + 9) - 0.5) * room, gz - iz - 0.5 - (h3(ix + 8, iy + 6, iz + 3) - 0.5) * room) / r0;
      if (q < 1.7) {
        const deep = MOON_R * r0 / S * 0.34, e = Math.exp(-(q - 1) * (q - 1) / 0.035);
        if (q < 1) { const t2 = q * q, t4 = t2 * t2; h += deep * (0.5 * (t2 + t4 * t2) - 1) + 0.4 * deep * t4 * t4; floor = 1 - t2; rim = e; }
        else { h += 0.4 * deep * e; rim = e; }
      }
    }
    moonLand.rim = rim; moonLand.floor = floor; moonLand.mare = 0; moonLand.ray = 0;
    return SEA + Math.min(h, MOON_TOP);
  }
  // the seas, and the highlands between them
  const m0 = vn3(x * 1.25 + 7.3, y * 1.25 + 1.1, z * 1.25 + 4.7) + 0.22 * (vn3(x * 3.1, y * 3.1 + 9, z * 3.1) - 0.5), mare = sstep(0.585, 0.645, m0);
  const range = sstep(0.42, 0.70, vn3(x * 1.9 + 11, y * 1.9, z * 1.9 + 5));   // where the mountains are
  const shore = Math.exp(-(m0 - 0.575) * (m0 - 0.575) / 0.0016);              // the edge of a sea: its ring of mountains
  let h = 0.55 * (vn3(x * 2.3 + 3, y * 2.3, z * 2.3) - 0.5) + 0.26 * (vn3(x * 6.1, y * 6.1 + 5, z * 6.1) - 0.5)
        + (0.75 * range + 0.55 * shore) * ridge3(x * 3.4 + 2, y * 3.4 + 7, z * 3.4) + (0.16 + 0.30 * range + 0.26 * shore) * ridge3(x * 8.3, y * 8.3 + 1, z * 8.3 + 6)
        + 0.10 * (vn3(x * 17, y * 17, z * 17 + 2) - 0.5) + 0.045 * (vn3(x * 41 + 3, y * 41, z * 41) - 0.5);
  if (mare > 0) h += (-0.42 + 0.05 * ridge3(x * 5.7 + 3, y * 5.7, z * 5.7 + 8) + 0.03 * (vn3(x * 23, y * 23 + 4, z * 23) - 0.5) - h) * mare;   // lava: low and level, wrinkled a little
  let rim = 0, floor = 0, ray = 0;
  for (const c of rilles) {
    const cn = x * c.n[0] + y * c.n[1] + z * c.n[2];
    if (Math.abs(cn) > c.w + 1.5 * c.amp) continue;
    const al = Math.atan2(x * c.b[0] + y * c.b[1] + z * c.b[2], x * c.a[0] + y * c.a[1] + z * c.a[2]);
    if (al < 0 || al > c.len) continue;
    const u = Math.abs(cn - c.amp * (Math.sin(al * c.f + c.ph) + 0.4 * Math.sin(al * c.f * 2.3 + 1.7 * c.ph))) / c.w;
    if (u > 1.6) continue;
    const end = sstep(0, 0.10, al) * sstep(c.len, c.len - 0.10, al), cut = (1 - sstep(0.50, 1.0, u)) * end;   // a level floor between steep walls
    h += -c.deep * cut + 0.10 * c.deep * end * Math.exp(-(u - 1.12) * (u - 1.12) / 0.03);
    floor = Math.max(floor, cut);
  }
  for (const c of craters) {
    const cs = x * c.d[0] + y * c.d[1] + z * c.d[2];
    if (cs < c.cos) continue;
    const q = Math.acos(Math.min(1, cs)) / c.rad;      // 0 at its middle, 1 on its rim
    if (q < 1) {                                       // a bowl, steep under the rim, its floor smoother than the ground about
      const t = c.flat ? Math.max(q - c.flat, 0) / (1 - c.flat) : q, t2 = t * t, t4 = t2 * t2;
      h = h * (0.25 + 0.75 * t4) + c.deep * (0.5 * (t2 + t4 * t2) - 1) + c.rim * t4 * t4;
      if (c.peak) h += c.peak * Math.exp(-q * q / 0.016) * (0.75 + 0.5 * vn3(x * 31, y * 31, z * 31));
      floor = Math.max(floor, 1 - t2); rim *= t4;
    }
    const e = Math.exp(-(q - 1) * (q - 1) / 0.035);
    if (q >= 1) h += c.rim * e;                         // and a raised rim, falling away outside
    rim = Math.max(rim, e);
    if (c.fresh) {                                     // its rays: streaks of bright dust thrown out all round, thinning with distance
      const az = Math.atan2(x * c.e2[0] + y * c.e2[1] + z * c.e2[2], x * c.e1[0] + y * c.e1[1] + z * c.e1[2]);
      const streak = Math.pow(0.5 + 0.5 * Math.cos(az * c.rays + c.ph + 1.6 * Math.sin(az * 3 + c.ph)), 4);
      ray = Math.max(ray, q < 1.15 ? 0.75 : (0.25 + 0.75 * streak) * Math.exp(-(q - 1.15) / (1.2 + 1.6 * streak)));
    }
  }
  moonLand.rim = rim; moonLand.floor = floor; moonLand.mare = mare * (1 - 0.6 * rim); moonLand.ray = ray;
  return SEA + Math.min(h, MOON_TOP);
}
// The Moon's ground close to, once its craters are in (moon.fx: see tendMoon): its real shape read smoothly, and on
// it the craters large enough to be ground — four hundredths of a unit across and up; smaller ones are only drawn.
// This is what the ship stands on, and what is drawn near it (buildTile). p: the place, from the Moon's centre;
// f, x, z: the same place in its maps, from the middle of its face.
const moonNear = (f, x, z, p) => moonLand(p, f, x, z) + moon.fx.height(f, x, z);
// Which way that ground faces at a place, as a chunk of the Moon's ground is told it (a chunk has a corner every
// fifth of a unit, and joins them flat: its own corners would give it the normals of a crumpled sheet, since the
// real points lie a twelfth of a unit apart and most of them fall between its corners). The smooth ground's own lie, measured
// across a fifth of a unit, without the finest roughness. Leaves it in out, as a map has normals (x, up, z).
const tiltP = [0, 0, 0];
function moonTilt(f, x, z, out){
  const X = faceX(f), h = (a, b) => moonLand(onGlobe(moon, X + a, SEA, b, tiltP), f, a, b, true);
  const nx = h(x - 0.1, z) - h(x + 0.1, z), nz = h(x, z - 0.1) - h(x, z + 0.1), l = Math.hypot(nx, 0.2, nz);
  out[0] = nx / l; out[1] = 0.2 / l; out[2] = nz / l; return out;
}
// Boulders: loose rocks lying in fields here and there on the moon. Each is its own place in a map — one to a
// small square of it, where there is one. rockIn(): the rock of the square (i, j) of a face's map, or null;
// leaves rockIn.x, .z (its middle) and .s (its size).
const ROCK_CELL = 0.3;
function rockIn(f, i, j){
  const u = h3(i, j, 977 + f);
  if (u > 0.4) return false;
  const x = (i + 0.2 + 0.6 * h3(i, j, 31 + f)) * ROCK_CELL, z = (j + 0.2 + 0.6 * h3(i, j, 57 + f)) * ROCK_CELL;
  if (Math.abs(x) > moon.half - 0.5 || Math.abs(z) > moon.half - 0.5) return false;
  const F = FACES[f], ta = Math.tan(x / MOON_R), tb = Math.tan(z / MOON_R), l = Math.hypot(ta, tb, 1);
  const dx = (F[0][0] * ta + F[1][0] * tb + F[2][0]) / l, dy = (F[0][1] * ta + F[1][1] * tb + F[2][1]) / l, dz = (F[0][2] * ta + F[1][2] * tb + F[2][2]) / l;
  const field = sstep(0.60, 0.74, vn3(dx * 7.1 + 9, dy * 7.1 + 2, dz * 7.1));   // the fields they lie in
  if (u > 0.4 * field) return false;
  const v = h3(i, j, 113 + f);
  rockIn.x = faceX(f) + x; rockIn.z = z; rockIn.s = 0.014 + 0.062 * v * v * v;
  return true;
}
// How high a boulder stands over the moon's ground at a place in its maps (0 where there is none).
const rockTops = new Map();
function rockTop(r){                                  // how high the boulder moonBoulder draws for r stands over its foot: its highest corner
  let top = rockTops.get(r.n);
  if (top === undefined) {
    const squat = 0.55 + 0.35 * h3(r.n, 7, 91); top = 0;
    for (let k = 0; k < 12; k++) top = Math.max(top, ROCK_V[k][1] * (0.62 + 0.70 * h3(r.n * 13 + k, 1, 401)) * squat + 0.22);
    if (rockTops.size > 4000) rockTops.clear();
    rockTops.set(r.n, top);
  }
  return top * r.s;
}
function rockAt(mx, mz, f){
  const lx = mx - faceX(f);
  let top = 0;
  if (moon.fx) {                                       // (the Moon's close ground has boulders of its own, where its craters and its slopes would leave them: the large ones are solid — see /airless.js)
    const c = 2 * moon.half / moon.fx.rocks[0].cells, i0 = Math.floor((lx + moon.half) / c - 0.5), j0 = Math.floor((mz + moon.half) / c - 0.5);
    for (let j = j0; j <= j0 + 1; j++) for (let i = i0; i <= i0 + 1; i++) {
      const r = moon.fx.rock(f, 0, i, j);
      if (!r) continue;
      const d2 = (lx - r.x) * (lx - r.x) + (mz - r.z) * (mz - r.z), wide = 0.85 * r.s;
      if (d2 < wide * wide) top = Math.max(top, 0.92 * rockTop(r) * Math.sqrt(1 - d2 / (wide * wide)));   // (a dome as high as the boulder drawn there is: see moonBoulder, whose corners rockTop goes through)
    }
    return top;
  }
  const i0 = Math.floor(lx / ROCK_CELL - 0.5), j0 = Math.floor(mz / ROCK_CELL - 0.5);
  for (let j = j0; j <= j0 + 1; j++) for (let i = i0; i <= i0 + 1; i++) {
    if (!rockIn(f, i, j)) continue;
    const d2 = (mx - rockIn.x) * (mx - rockIn.x) + (mz - rockIn.z) * (mz - rockIn.z), s = rockIn.s;
    if (d2 < s * s) top = Math.max(top, 0.8 * s * Math.sqrt(1 - d2 / (s * s)));
  }
  return top;
}
// ── The sea and the islands ─────────────────────────────────────────────────
// Under the clouds: a shallow, mirror-bright tropical sea with a flat island
// here and there — coral sand, rough grass that the wind crosses in waves,
// coconut and fan palms that sway, banana, hibiscus and bougainvillea. The
// colours, the way the grass and the trees answer the wind, the sea's optics
// and the painted turf are carried over from an earlier project; the plants are
// rebuilt here as small faceted models. Everything is made up as you fly.
// Heights are in the sky's units (the cloud layer starts at BASE).
const ISLE = 13;                   // one island at most to each square of this side
function h2(ix, iz){
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function vn(x, z){                                   // smooth value noise, 0..1
  const ix = Math.floor(x), iz = Math.floor(z);
  let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  const a = h2(ix, iz), b = h2(ix + 1, iz), c = h2(ix, iz + 1), d = h2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}
const SHOAL = 2.3;                                    // an island's shallows reach this far offshore
// Islands. No two are alike: in size, from a rock in the sea to a great island with mountains in the clouds; in
// shape, round, long, or a ring round a lagoon; in the lie of their land; and in what grows on them.
const BAR = 0, CAY = 1, MEADOW = 2, JUNGLE = 3, BLOOM = 4, GROVES = 5, VOLCANO = 6, KARST = 7, HIGHLAND = 8, SKERRY = 9, GREAT = 10;
const FLAT = 0, ROLLING = 1, HILLS = 2, MOUNTAIN = 3, CONE = 4, TOWERS = 5, PLATEAU = 6, STACK = 7;       // the lie of the land
// By kind: where the turf begins (units inland) · how much canopy shades the ground · how much of it is in flower ·
// its stone (0: coral sand and pale limestone; 1: black sand and basalt)
const GROWTH = [[2.55, 0, 0, 0], [0.50, 0.15, 0, 0], [0.22, 0.05, 0.15, 0], [0.26, 1, 0, 0], [0.24, 0.30, 1, 0], [0.24, 0.50, 0.1, 0],
                [0.45, 0.30, 0.05, 1], [0.16, 0.85, 0, 0], [0.14, 0.12, 0.10, 0], [2.55, 0, 0, 1], [0.28, 0.85, 0.05, 0]];
const LAND_TOP = SEA + 3.7;                         // nothing stands higher than this: its summits are in the cloud deck
const GREATS = 52;                                  // one great island at most to each square of this side
const isles = new Map(), greats = new Map();
// The six maps are separate squares of sea: an island is part of the world only if it lies, shallows and all,
// inside one of them — so the seams between the faces are open water.
function inFace(v){ const f = Math.floor(v.x / PITCH + 3), m = v.ext + SHOAL + 1.5; return f >= 0 && f < 6 && Math.abs(v.x - faceX(f)) + m < planet.half && Math.abs(v.z) + m < planet.half; }
function isleOf(cx, cz){
  const key = (cx + 32768) * 65536 + cz + 32768;
  let v = isles.get(key);
  if (v === undefined) {
    v = null;
    // Islands come in groups, with open water between the groups.
    if (h2(cx * 7 + 3, cz * 13 - 5) < 0.08 + 0.72 * sstep(0.30, 0.72, vn(cx * 0.21 + 40, cz * 0.21 + 7))) {
      const u = h2(cx + 91, cz - 37), w = h2(cx - 17, cz + 29), w2 = h2(cx + 67, cz + 23), k = Math.floor(8 * h2(cx + 53, cz + 71));
      let r, kind, form = FLAT, rise = 0;
      if (u < 0.25)      { r = 0.45 + 0.50 * w; kind = [BAR, BAR, CAY, CAY, CAY, SKERRY, SKERRY, SKERRY][k]; }   // a sandbar, a cay with a few palms, or a rock
      else if (u < 0.54) { r = 1.10 + 1.20 * w; kind = [CAY, MEADOW, BLOOM, GROVES, MEADOW, GROVES, HIGHLAND, SKERRY][k]; }
      else if (u < 0.84) { r = 2.50 + 2.10 * w; kind = [MEADOW, JUNGLE, BLOOM, GROVES, VOLCANO, KARST, HIGHLAND, JUNGLE][k]; }
      else               { r = 5.50 + 3.00 * w; kind = [JUNGLE, JUNGLE, GROVES, MEADOW, VOLCANO, KARST, HIGHLAND, VOLCANO][k]; }   // a long island
      if (kind === SKERRY)        { form = STACK; r = 0.50 + 0.55 * w; rise = 0.45 + 0.95 * w2; }
      else if (kind === MEADOW)   { form = ROLLING; rise = 0.12 + 0.05 * r; }
      else if (kind === BLOOM || kind === GROVES) { if (r > 2.4) { form = ROLLING; rise = 0.08 + 0.035 * r; } }
      else if (kind === JUNGLE)   { form = HILLS; rise = 0.25 + 0.16 * r; }
      else if (kind === VOLCANO)  { form = CONE; rise = Math.min(0.55 + 0.30 * r, 3.0); }
      else if (kind === KARST)    { form = TOWERS; rise = 0.75 + 0.65 * w2; }
      else if (kind === HIGHLAND) { form = PLATEAU; rise = 0.30 + 0.10 * r; }
      const turn = 6.2832 * h2(cx + 7, cz - 3), long = kind === VOLCANO ? 1 + 0.2 * w2 : 1 + (r > 5 ? 0.3 : 0.9) * Math.pow(h2(cx - 61, cz + 13), 1.5), wob = 0.22 + 0.50 * h2(cx + 31, cz - 59);
      v = {
        x: (cx + 0.5 + 0.40 * (h2(cx + 11, cz + 5) - 0.5)) * ISLE, z: (cz + 0.5 + 0.40 * (h2(cx - 23, cz + 47) - 0.5)) * ISLE,
        r, kind, form, rise, growth: GROWTH[kind], seed: 40 * h2(cx + 5, cz + 77), cos: Math.cos(turn), sin: Math.sin(turn), long, wob,
        lagoon: r > 2.2 && form <= ROLLING && kind !== MEADOW && h2(cx + 19, cz + 43) < 0.36 ? 0.42 + 0.20 * h2(cx - 5, cz - 9) : 0,   // a ring: how much of it is lagoon
        bay: 0,
      };
      v.ext = v.r * (1.13 + 0.5 * wob) * long + 0.2;                              // nothing of it lies further from its centre than this
    }
    if (v && !inFace(v)) v = null;
    if (real) isles.set(key, v);                       // (not kept until it is known which world this is)
  }
  return v;
}
// And here and there a great island: many times the size of the others, with bays, a coastal plain, and mountains.
function greatOf(gx, gz){
  const key = (gx + 32768) * 65536 + gz + 32768;
  let v = greats.get(key);
  if (v === undefined) {
    v = null;
    if (h2(gx * 5 - 11, gz * 9 + 4) < 0.30) {
      const w = h2(gx + 3, gz + 8), w2 = h2(gx - 14, gz + 21), turn = 6.2832 * h2(gx + 41, gz - 6), r = 11 + 10 * w, long = 1 + 0.3 * h2(gx - 9, gz - 17), wob = 0.30 + 0.30 * h2(gx + 2, gz + 55);
      v = {
        x: (gx + 0.5 + 0.30 * (h2(gx + 13, gz - 2) - 0.5)) * GREATS, z: (gz + 0.5 + 0.30 * (h2(gx - 5, gz + 31) - 0.5)) * GREATS,
        r, kind: GREAT, form: MOUNTAIN, rise: 2.3 + 1.2 * w2, growth: GROWTH[GREAT], seed: 40 * h2(gx + 15, gz + 7), cos: Math.cos(turn), sin: Math.sin(turn), long, wob,
        lagoon: 0, bay: 0.22 * r,                                                 // how deep its bays cut
      };
      v.ext = v.r * (1.13 + 0.5 * wob) * long + 0.5 * v.bay + 0.2;
    }
    if (v && !inFace(v)) v = null;
    if (real) greats.set(key, v);
  }
  return v;
}
// How far inland of one island's shore a spot is (+), or how far off it (−).
function isleDist(s, x, z){
  const dx = x - s.x, dz = z - s.z, qx = (dx * s.cos + dz * s.sin) / s.long, qz = dz * s.cos - dx * s.sin;
  const dist = Math.hypot(qx, qz) || 1e-6, ux = qx / dist, uz = qz / dist;
  const wander = s.wob * (vn(ux * 1.5 + s.seed, uz * 1.5 - s.seed) - 0.5) + 0.16 * (vn(ux * 4.3 - s.seed, uz * 4.3 + s.seed) - 0.5)
               + 0.05 * (vn(ux * 11 + s.seed, uz * 11 + s.seed) - 0.5);
  let d = s.r * (1 + wander) - dist;
  if (s.bay) d += s.bay * (vn(x * 0.30 + s.seed, z * 0.30) - 0.5) + 0.5 * (vn(x * 1.1, z * 1.1 + s.seed) - 0.5);
  return s.lagoon ? Math.min(d, dist - s.r * s.lagoon * (1 + 0.6 * wander)) : d;
}
// Every island that reaches into a rectangle, shallows and all.
function islesIn(x0, z0, x1, z1){
  // Only the stand-in world uses these islands. On Earth even the small islands come from terrain.js.
  if (real === 1) return [];
  const out = [], m = SHOAL + 0.5, take = s => { if (s && s.x + s.ext + m > x0 && s.x - s.ext - m < x1 && s.z + s.ext + m > z0 && s.z - s.ext - m < z1) out.push(s); };
  for (let j = Math.floor((z0 - 20) / ISLE); j <= Math.floor((z1 + 20) / ISLE); j++) for (let i = Math.floor((x0 - 20) / ISLE); i <= Math.floor((x1 + 20) / ISLE); i++) take(isleOf(i, j));
  for (let j = Math.floor((z0 - 46) / GREATS); j <= Math.floor((z1 + 46) / GREATS); j++) for (let i = Math.floor((x0 - 46) / GREATS); i <= Math.floor((x1 + 46) / GREATS); i++) take(greatOf(i, j));
  return out;
}
// How far inland a spot is (+) or how far offshore (−), in units, of the islands in a list. Leaves shore.isle, the island it is measured from.
function shoreOf(list, x, z){
  let best = -9; shore.isle = null;
  for (const s of list) {
    if (Math.abs(x - s.x) > s.ext + SHOAL || Math.abs(z - s.z) > s.ext + SHOAL) continue;
    const d = isleDist(s, x, z);
    if (d > best) { best = d; shore.isle = s; }
  }
  return best;
}
const around = new Map();                           // the islands about each 8-unit square, as asked for
function shore(x, z){
  const cx = Math.floor(x / 8), cz = Math.floor(z / 8), key = (cx + 32768) * 65536 + cz + 32768;
  let list = around.get(key);
  if (!list) { if (around.size > 600) around.clear(); list = islesIn(cx * 8, cz * 8, cx * 8 + 8, cz * 8 + 8); if (real) around.set(key, list); }
  return shoreOf(list, x, z);
}
// The lie of an island's land: how high a spot stands above the sea, d inland of its shore.
const fb = (x, z) => 0.5 * vn(x, z) + 0.3 * vn(x * 2.1 + 5, z * 2.1 - 3) + 0.2 * vn(x * 4.3 - 7, z * 4.3 + 2);
const ridge = (x, z) => { let s = 0, a = 0.55, f = 1; for (let i = 0; i < 3; i++) { const n = 1 - Math.abs(2 * vn(x * f + 17 * i, z * f - 9 * i) - 1); s += a * n * n; a *= 0.5; f *= 2.1; } return s; };   // sharp crests
function relief(s, x, z, d){
  const beach = 0.004 + 0.05 * sstep(0, 0.42, d);
  let h;
  switch (s.form) {
    case ROLLING:  h = s.rise * sstep(0.3, 2.2, d) * (0.25 + 0.75 * fb(x * 0.6 + s.seed, z * 0.6)); break;                       // dunes and low hills
    case HILLS:    h = s.rise * Math.pow(sstep(0.35, 0.55 * s.r, d), 0.8) * (0.2 + 0.8 * ridge(x * 0.33 + s.seed, z * 0.33)); break;   // ridges and valleys
    case MOUNTAIN: h = 0.12 * sstep(0.4, 2.5, d) * fb(x * 0.7, z * 0.7)                                                          // a coastal plain, and a range behind it
                     + s.rise * Math.pow(sstep(1.2, 0.62 * s.r, d), 1.25) * (0.28 + 0.72 * ridge(x * 0.15 + s.seed, z * 0.15)); break;
    case CONE: {                                                                                                                 // a volcano: a cone, with a crater in its top
      const dx = x - s.x, dz = z - s.z, rho = Math.hypot((dx * s.cos + dz * s.sin) / s.long, dz * s.cos - dx * s.sin) / s.r;
      const cone = Math.pow(Math.max(0, 1 - 1.12 * rho), 1.5), bowl = rho < 0.17 ? 0.42 * (1 - rho / 0.17) * (1 - rho / 0.17) : 0;
      h = s.rise * sstep(0.15, 1.0, d) * (cone * (0.86 + 0.14 * ridge(x * 0.7, z * 0.7 + s.seed)) - bowl * cone); break;
    }
    case TOWERS: {                                                                                                               // limestone towers, sheer-sided, on a low floor
      const G = 1.7, gx = Math.floor(x / G), gz = Math.floor(z / G), q0 = 1 + 0.25 * (vn(x * 2.3, z * 2.3) - 0.5);
      h = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const cx = gx + i, cz = gz + j;
        if (h2(cx * 3 + 1, cz * 5 + 2) < 0.36) continue;
        const tr = 0.42 + 0.45 * h2(cx + 31, cz + 17), q = Math.hypot(x - (cx + 0.2 + 0.6 * h2(cx + 9, cz - 4)) * G, z - (cz + 0.2 + 0.6 * h2(cx - 6, cz + 13)) * G) * q0;
        if (q < tr) h = Math.max(h, (0.5 + 0.5 * h2(cx - 11, cz + 3)) * (1 - sstep(tr * 0.55, tr, q)));
      }
      h = 0.04 * sstep(0.4, 1.5, d) + s.rise * h * (0.92 + 0.08 * vn(x * 3, z * 3)) * sstep(0.05, 0.45, d); break;
    }
    case PLATEAU: {                                                                                                              // a tableland: cliffs behind a narrow shore
      const edge = 0.18 + 0.50 * vn(x * 0.5 + s.seed, z * 0.5);
      h = s.rise * sstep(edge, edge + 0.22, d) * (0.78 + 0.22 * fb(x * 0.5, z * 0.5 + s.seed)) + 0.3 * s.rise * sstep(1.5, 4.0, d) * ridge(x * 0.4, z * 0.4 + s.seed); break;
    }
    case STACK:    return Math.min(0.004 + s.rise * Math.pow(sstep(0, 0.34, d), 0.7) * (0.75 + 0.25 * vn(x * 2.5, z * 2.5)), LAND_TOP - SEA);   // a rock standing out of the sea
    default:       h = 0.03 * sstep(0.5, 1.8, d) * vn(x * 0.9 + 3, z * 0.9) + 0.05 * sstep(1.5, 4.5, d);                          // flat: a low rise inland and no more
  }
  return Math.min(beach + h, LAND_TOP - SEA);
}
// Ground height on the stand-in world.
function land(x, z){
  const d = shore(x, z);
  return d <= 0 ? SEA : SEA + relief(shore.isle, x, z, d);
}

// Plants. Each kind of plant is modelled once, in a few shapes of its own, standing at the origin (the library: see
// MAKERS), and every plant of the land is one of those shapes drawn where it stands, turned and sized its own way.
// Each corner of a model: position, normal, colour (linear), how far the wind carries it, how much it flutters, its
// rank, where it comes from, and what it is.
// Rank is what a plant shows of itself by distance (see PLANT_VS). 0: there from any distance. More than 0: detail,
// which is not there from far off and grows, from where it comes from, as the ship comes near — the higher the
// rank the nearer. The primary foliage stays visible throughout.
// What it is: -1 palm bark, -2 ridged bark, -3 birch bark, 0 plain geometry,
// 3 flower petals, 4 conifer needles, 5 broadleaf sprays.
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const VEG = { a: new Float32Array(16 * 3 * 512), x: new Uint8Array(4 * 3 * 512), n: 0, kind: 0, rank: 0, from: null, uv: null, normals: null, thin: false };     // where a model is written as it is made (from: where the three corners of the next triangles come from; null: from where they are)
function leaf(out, a, b, c, col, bend, flut){           // one flat triangle; flut: flutter at each corner
  if (out.n + 48 > out.a.length) return;
  const o = out.a;
  let n = out.n, nx, ny, nz;
  if (!out.normals) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  }
  for (let i = 0; i < 3; i++) {
    // Four model attributes, a byte-packed atlas address and two per instance.
    // Scale by 252 so thirds and quarters of an arch are represented exactly.
    const p = i === 0 ? a : i === 1 ? b : c, f = out.from ? out.from[i] : p;
    const uv = out.uv ? out.uv[i] : STILL, m = n / 4;
    out.x[m] = 252 * uv[0]; out.x[m + 1] = 252 * uv[1]; out.x[m + 2] = uv[2];
    o[n++] = p[0]; o[n++] = p[1]; o[n++] = p[2]; o[n++] = bend[i];
    const face = out.normals && out.normals[i];
    o[n++] = face ? face[0] : nx; o[n++] = face ? face[1] : ny; o[n++] = face ? face[2] : nz; o[n++] = flut[i];
    o[n++] = col[0]; o[n++] = col[1]; o[n++] = col[2]; o[n++] = out.rank;
    o[n++] = f[0]; o[n++] = f[1]; o[n++] = f[2]; o[n++] = out.kind;
  }
  out.n = n;
}
const STILL = [0, 0, 0];
function trunk(out, foot, y0, H, lean, r0, r1, col, sway, rnd, segs, sides){   // a stem that leans as it rises; returns its top
  const kind = out.kind;
  if (MATERIALS) { out.kind = -1; sides = 7; }   // palm bark: its scarred rings in PLANT_FS
  const at = f => [foot[0] + lean[0] * f * f, y0 + H * f, foot[1] + lean[1] * f * f], turn = rnd() * 6.28, step = 6.2832 / sides;
  for (let k = 0; k < segs; k++) {
    const f0 = k / segs, f1 = (k + 1) / segs, p0 = at(f0), p1 = at(f1), ra = r0 + (r1 - r0) * f0, rb = r0 + (r1 - r0) * f1;
    const c = [col[0] * (k % 2 ? 0.82 : 1), col[1] * (k % 2 ? 0.82 : 1), col[2] * (k % 2 ? 0.82 : 1)];   // ringed with leaf scars
    for (let i = 0; i < sides; i++) {
      const a0 = turn + i * step, a1 = a0 + step;
      const q = (p, r, a) => [p[0] + r * Math.cos(a), p[1], p[2] + r * Math.sin(a)];
      const A = q(p0, ra, a0), B = q(p0, ra, a1), C = q(p1, rb, a1), D = q(p1, rb, a0), b0 = sway * f0 * f0, b1 = sway * f1 * f1;
      const nA = [Math.cos(a0), 0, Math.sin(a0)], nB = [Math.cos(a1), 0, Math.sin(a1)];
      out.normals = [nA, nB, nB]; leaf(out, A, B, C, c, [b0, b0, b1], STILL, foot);
      out.normals = [nA, nB, nA]; leaf(out, A, C, D, c, [b0, b1, b1], STILL, foot);
    }
  }
  out.kind = kind; out.normals = null;
  return at(1);
}
const PALM = { dark: [0.02, 0.085, 0.022], light: [0.12, 0.34, 0.063], bark: [0.30, 0.26, 0.20] };
const FAN = { dark: [0.014, 0.07, 0.03], light: [0.10, 0.32, 0.075], bark: [0.20, 0.175, 0.14] };
const BANANA = { dark: [0.028, 0.115, 0.02], light: [0.20, 0.46, 0.055], bark: [0.10, 0.16, 0.05] };
const SHRUB = { dark: [0.011, 0.058, 0.017], light: [0.07, 0.25, 0.045] };
const JUNGLE_TREE = { dark: [0.012, 0.062, 0.02], light: [0.075, 0.24, 0.04], bark: [0.21, 0.19, 0.16] };
// (and the real Earth's own: the oaks and beeches of its temperate woods, the spruce of its taiga, the thorn trees of its savanna)
const OAK = { dark: [0.030, 0.095, 0.028], light: [0.15, 0.28, 0.077], bark: [0.19, 0.16, 0.12] };
const SPRUCE = { dark: [0.014, 0.055, 0.032], light: [0.064, 0.163, 0.078], bark: [0.15, 0.11, 0.08], snow: [0.80, 0.84, 0.90] };
const THORN = { dark: [0.030, 0.080, 0.018], light: [0.17, 0.27, 0.060], bark: [0.16, 0.12, 0.085] };
const RAIN = { dark: [0.013, 0.064, 0.029], light: [0.084, 0.27, 0.072], bark: [0.24, 0.215, 0.18] };
const LARCH = { dark: [0.030, 0.085, 0.020], light: [0.20, 0.33, 0.070], bark: [0.20, 0.14, 0.10] };
const BIRCH = { dark: [0.045, 0.12, 0.022], light: [0.20, 0.39, 0.081], bark: [0.66, 0.65, 0.60] };
const PETALS = [[0.86, 0.04, 0.05], [0.90, 0.26, 0.34], [0.74, 0.035, 0.40], [0.92, 0.36, 0.06], [0.90, 0.88, 0.80]];   // hibiscus red and pink; bougainvillea magenta and orange; plumeria white
// Both species use a leaf folded along its midrib. The coconut's central rib
// arches up and back down, while a fan palm opens from one point.
function palmFrond(out, hub, az, up, length, width, col, sway, fan, detail){
  const x = Math.cos(az), z = Math.sin(az), sections = fan ? 1 : MATERIALS ? 4 : 3;
  const bend = [sway, sway, sway], tile = fan ? 9 : 8, rise = Math.sin(up);
  const reach = fan ? Math.cos(up) : 0.55 + 0.45 * Math.cos(up);
  const rib = t => [hub[0] + x * length * t * reach, hub[1] + length * t * (rise - (fan ? 0 : 0.65 * t)), hub[2] + z * length * t * reach];
  const facing = (t, s) => {
    const angle = rise - (fan ? 0 : 1.30 * t);
    return norm([-x * angle - z * s * 0.62, reach, -z * angle + x * s * 0.62]);
  };
  out.kind = 5; out.rank = detail ? MORPH : 0;
  out.from = detail ? [hub, hub, hub] : null;
  for (let k = 0; k < sections; k++) {
    const a = k / sections, b = (k + 1) / sections, A = rib(a), B = rib(b);
    const nA = facing(a, 0), nB = facing(b, 0), uA = [0.5, a, tile], uB = [0.5, b, tile];
    const fa = 0.08 + 0.4 * a, fb = 0.08 + 0.4 * b;
    for (const side of [-1, 1]) {
      const edge = (p, f) => [p[0] - z * side * width, p[1] - width * (fan ? 0.24 : 0.43 + 0.48 * f), p[2] + x * side * width];
      const C = edge(B, b), D = edge(A, a), nC = facing(b, side), nD = facing(a, side);
      const uC = [0.5 + 0.5 * side, b, tile], uD = [0.5 + 0.5 * side, a, tile];
      out.normals = [nA, nB, nC]; out.uv = [uA, uB, uC];
      leaf(out, A, B, C, col, bend, [fa, fb, fb + 0.26]);
      out.normals = [nA, nC, nD]; out.uv = [uA, uC, uD];
      leaf(out, A, C, D, col, bend, [fa, fb + 0.26, fa + 0.26]);
    }
  }
  out.normals = out.uv = out.from = null; out.kind = out.rank = 0;
}
// Coconut palm. Arching, feathered fronds and a cluster of nuts on a leaning trunk.
function coconut(out, x, y, z, rnd, toSea, tall){
  const foot = [x, z], H = (0.30 + 0.20 * rnd()) * tall, a = toSea !== null ? toSea + (rnd() - 0.5) : rnd() * 6.28, lean = H * (0.10 + 0.22 * rnd());
  const sway = 0.20 * H, top = trunk(out, foot, y, H, [Math.cos(a) * lean, Math.sin(a) * lean], 0.012, 0.0065, PALM.bark, sway, rnd, 4, 4);
  const n = 9 + Math.floor(rnd() * 3), bend = [sway, sway, sway];
  for (let i = 0; i < n + 3; i++) {
    const az = (i + 0.16 + rnd() * 0.68) / n * 6.2832, up = 0.03 + 1.13 * rnd();
    const col = mixc(PALM.dark, PALM.light, 0.31 + 0.42 * rnd() + 0.10 * up);
    palmFrond(out, top, az, up, 0.18 + 0.074 * rnd(), 0.045 + 0.018 * rnd(), col, sway, false, i >= n);
  }
  for (let k = 0, m = 2 + Math.floor(rnd() * 3); k < m; k++) {     // its nuts: each a small dark lump of eight faces, hung close under the fronds (there from any distance)
    const t = rnd() * 6.2832, q = 0.011, c = [top[0] + 0.014 * Math.cos(t), top[1] - 0.012 - 0.006 * rnd(), top[2] + 0.014 * Math.sin(t)], col = [0.10 + 0.05 * rnd(), 0.085, 0.03];
    const P = [[c[0] + q, c[1], c[2]], [c[0], c[1], c[2] + q], [c[0] - q, c[1], c[2]], [c[0], c[1], c[2] - q]], U = [c[0], c[1] + q, c[2]], D = [c[0], c[1] - 1.2 * q, c[2]];
    for (let j = 0; j < 4; j++) { leaf(out, P[j], U, P[(j + 1) % 4], col, bend, STILL, foot); leaf(out, P[(j + 1) % 4], D, P[j], [col[0] * 0.7, col[1] * 0.7, col[2] * 0.7], bend, STILL, foot); }
  }
  out.rank = 0; out.from = null;
}
// A fan palm: a stout ringed trunk and a round head of stalked fans.
function fanPalm(out, x, y, z, rnd){
  const foot = [x, z], H = 0.15 + 0.10 * rnd(), sway = 0.09 * H, top = trunk(out, foot, y, H, [0.02 * (rnd() - 0.5), 0.02 * (rnd() - 0.5)], 0.015, 0.011, FAN.bark, sway, rnd, 3, 4);
  const bend = [sway, sway, sway];
  for (let i = 0; i < 10; i++) {
    const az = (i + rnd()) / 10 * 6.2832, up = -0.5 + 1.6 * rnd(), cu = Math.cos(up), su = Math.sin(up), dx = Math.cos(az) * cu, dz = Math.sin(az) * cu;
    const hub = [top[0] + dx * 0.045, top[1] + su * 0.045, top[2] + dz * 0.045], R = 0.045 + 0.02 * rnd(), col = mixc(FAN.dark, FAN.light, 0.2 + 0.6 * rnd());
    const sx = -Math.sin(az), sz = Math.cos(az);
    palmFrond(out, hub, az, up + 0.40, R * 1.25, R, col, sway, true, false);
    leaf(out, top, [hub[0] + sx * 0.003, hub[1], hub[2] + sz * 0.003], [hub[0] - sx * 0.003, hub[1], hub[2] - sz * 0.003], FAN.bark, bend, [0, 0.1, 0.1], foot);
  }
}
// A banana plant: broad soft blades from the ground up, arching over.
function banana(out, x, y, z, rnd){
  const foot = [x, z], n = 6 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const az = (i + rnd() * 0.6) / n * 6.2832, L = 0.09 + 0.07 * rnd(), cx = Math.cos(az), cz = Math.sin(az), rise = 0.9 + 0.5 * rnd(), col = mixc(BANANA.dark, BANANA.light, 0.3 + 0.6 * rnd()), mid = [];
    for (let k = 0; k <= 4; k++) { const s = k / 4; mid.push([x + cx * L * 0.75 * s * s, y + L * (rise * s - 0.55 * s * s * s), z + cz * L * 0.75 * s * s]); }
    for (let k = 0; k < 4; k++) {
      const w0 = k === 0 ? 0.004 : 0.016 * Math.sin(Math.PI * (k / 4) * 0.9 + 0.3), w1 = k === 3 ? 0 : 0.016 * Math.sin(Math.PI * ((k + 1) / 4) * 0.9 + 0.3);
      const e = (p, w, sd) => [p[0] - cz * sd * w, p[1] - 0.004 * Math.abs(sd) * (w > 0 ? 1 : 0), p[2] + cx * sd * w], f0 = k / 4, f1 = (k + 1) / 4, sw = 0.012;
      const c = k === 0 ? BANANA.bark : col;
      for (const sd of [-1, 1]) { leaf(out, mid[k], mid[k + 1], e(mid[k + 1], w1, sd), c, [sw * f0, sw * f1, sw * f1], [f0, f1, f1], foot); leaf(out, mid[k], e(mid[k + 1], w1, sd), e(mid[k], w0, sd), c, [sw * f0, sw * f1, sw * f0], [f0, f1, f0], foot); }
    }
  }
}
// Flowering scrub is a compact crown rooted just below the surface.
function shrub(out, x, y, z, rnd, petal, many, big){
  const foot = [x, z], R = (0.035 + 0.035 * rnd()) * big, Hh = R * (0.7 + 0.4 * rnd());
  leafCluster(out, [x, y + Hh * 0.43, z], [R, Hh * 0.62, R], SHRUB, rnd, 0, 0.42);
  out.kind = 3;
  for (let k = 0; k < many; k++) {                      // flowers, lying on the mound
    const a = rnd() * 6.2832, lat = 0.25 + 1.1 * rnd(), r = R * Math.cos(lat) * 1.04, c = [x + r * Math.cos(a), y + Hh * Math.sin(lat) * 1.08 + 0.002, z + r * Math.sin(a)], q = (many > 16 ? 0.0062 : 0.009) * big;
    const col = [petal[0] * (0.8 + 0.4 * rnd()), petal[1] * (0.8 + 0.4 * rnd()), petal[2] * (0.8 + 0.4 * rnd())];
    leaf(out, [c[0] - q, c[1], c[2] - q], [c[0] + q, c[1], c[2] - q], [c[0], c[1] + q * 0.6, c[2] + q], col, STILL, [0.4, 0.4, 0.4], foot);
  }
  out.kind = 0;
}
// A tree's two ranks of detail: its leaf masses and limbs, and nearer still the leaves that stand out of its crown.
const NEARER = 0.4, NEAREST = 0.8;
// A limb: a tapering stem from a to b, bowed, of so many sides and lengths. sway0, sway1: how far the wind carries its two ends.
function limb(out, a, b, r0, r1, col, sides, segs, bow, sway0, sway1){
  const kind = out.kind;
  if (MATERIALS) out.kind = col === BIRCH.bark ? -3 : -2;
  const at = f => { const k = 4 * f * (1 - f); return [a[0] + (b[0] - a[0]) * f + bow[0] * k, a[1] + (b[1] - a[1]) * f + bow[1] * k, a[2] + (b[2] - a[2]) * f + bow[2] * k]; };
  for (let k = 0; k < segs; k++) {
    const f0 = k / segs, f1 = (k + 1) / segs, p0 = at(f0), p1 = at(f1), ra = r0 + (r1 - r0) * f0, rb = r0 + (r1 - r0) * f1, s0 = sway0 + (sway1 - sway0) * f0 * f0, s1 = sway0 + (sway1 - sway0) * f1 * f1;
    const w = norm(sub(p1, p0)), u = norm(cross(Math.abs(w[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], w)), v = cross(w, u);
    const q = (p, r, an) => [p[0] + r * (u[0] * Math.cos(an) + v[0] * Math.sin(an)), p[1] + r * (u[1] * Math.cos(an) + v[1] * Math.sin(an)), p[2] + r * (u[2] * Math.cos(an) + v[2] * Math.sin(an))];
    for (let i = 0; i < sides; i++) {
      const a0 = 0.7 + i * 6.2832 / sides, a1 = a0 + 6.2832 / sides, A = q(p0, ra, a0), B = q(p0, ra, a1), C = q(p1, rb, a1), D = q(p1, rb, a0), t = (i % 2 ? 0.80 : 1) * (0.9 + 0.04 * ((k * 7 + i * 3) % 5)), c2 = [col[0] * t, col[1] * t, col[2] * t];
      if (out.thin) out.from = [p0, p0, p1];
      leaf(out, A, B, C, c2, [s0, s0, s1], STILL);
      if (!rb) continue;  // one triangle per side at a pointed twig
      if (out.thin) out.from = [p0, p1, p1];
      leaf(out, A, C, D, c2, [s0, s1, s1], STILL);
    }
  }
  out.kind = kind;
  if (out.thin) out.from = null;                       // (out.thin: it comes from its own middle line — a limb that is in its place from the first, and as thick as nothing there)
}
// Branch silhouettes and individual leaves, generated once in a 4x4 atlas. Red and green
// carry local light and warmth, blue marks the woody twigs. All three are premultiplied
// so small filtered leaves keep their colour. Rows 0 and 1 hold temperate and tropical
// clusters. Row 2 holds both palm species and two conifer leaders. Row 3 holds boughs.
function leafAtlas(){
  const side = 512, pixels = new Uint8Array(side * side * 4);
  let seed = 5623979;
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  for (let tile = 0; tile < 16; tile++) {
    const row = tile >> 2, offset = ((tile & 3) + row * side) * 128;
    // A tapered stroke from (x,y) to (x+dx,y+dy). The midrib divides the two
    // sides of a leaf, with a small highlight on its sunward side.
    function stroke(x, y, dx, dy, radius, light, warm, twig){
      const xmin = Math.max(2, Math.floor(Math.min(x, x + dx) - radius)), xmax = Math.min(125, Math.ceil(Math.max(x, x + dx) + radius));
      const ymin = Math.max(2, Math.floor(Math.min(y, y + dy) - radius)), ymax = Math.min(125, Math.ceil(Math.max(y, y + dy) + radius));
      const inv = 1 / (dx * dx + dy * dy + 1e-6), size = Math.sqrt(inv) / radius;
      for (let j = ymin; j <= ymax; j++) for (let i = xmin; i <= xmax; i++) {
        const along = ((i - x) * dx + (j - y) * dy) * inv;
        if (along < 0 || along > 1) continue;
        const across = ((i - x) * dy - (j - y) * dx) * size;
        if (twig ? Math.abs(across) > 1 - 0.35 * along : across * across > 4 * along * (1 - along)) continue;
        const k = (offset + j * side + i) * 4;
        pixels[k] = Math.min(255, light * (twig ? 1 : (across > 0 ? 0.88 : 1.03) + 0.15 * along));
        pixels[k + 1] = warm; pixels[k + 2] = twig ? 255 : 0; pixels[k + 3] = 255;
      }
    }
    const drift = 15 * (rand() - 0.5);
    stroke(64, 2, drift, 113, 2.0, 100, 130, true);
    if (tile === 8) {
      // Coconut. The ribs arch in the model. The side leaflets taper to points here.
      stroke(64, 0, 0, 127, 2.5, 135, 170, false);
      for (let i = 0; i < 91; i++) {
        const f = (i + rand()) / 91, y = 2 + 119 * f, s = i % 2 ? -1 : 1;
        const w = (8 + 53 * Math.sin(Math.PI * f) ** 0.64) * (0.64 + 0.39 * rand());
        const arc = (8 + 0.18 * w) * (1 - f) + 3 * Math.sin(0.42 * i + s);
        stroke(64, y, s * w, arc + 3.5 * rand(), 0.77 + 0.95 * rand(), 91 + 89 * rand(), 74 + 120 * rand(), false);
      }
    } else if (tile === 9) {
      // Fan palm. Pleats and gaps are arranged around one petiole.
      for (let i = 0; i < 39; i++) {
        const a = (i - 19 + 0.5 * rand()) * 0.071, len = 0.83 + 0.17 * rand();
        stroke(64, 2, Math.sin(a) * 61 * len, Math.cos(a) * 124 * len,
          1.95 + 0.84 * rand(), 94 + 96 * rand(), 105 + 80 * rand(), false);
      }
    } else if (tile === 10 || tile === 11) {
      // A tapered secondary leader. Recurved branchlets fill the silhouette
      // between the larger, three-dimensional tiers, especially at a distance.
      for (let k = 0; k < 54; k++) {
        const f = (k + rand()) / 54, sign = k % 2 ? -1 : 1;
        const x = 64 + drift * f, y = 20 + f * 101, a = 0.49 + rand() * 0.55;
        const span = (1 - f) ** 0.79, dx = sign * a * (3 + 58 * span) * (1 - 0.33 * f), dy = 4 - span * (5 + 21 * rand());
        stroke(x, y, dx, dy, 1.4, 89, 102, true);
        const tone = 72 + 29 * f + 55 * rand();
        for (let n = 0; n < 19; n++) {
          const t = n / 20, u = x + t * dx, v = y + t * dy;
          const tip = sign * (2 + 7 * rand()) * (1 - f * 0.6), down = 2 + 6 * rand();
          stroke(u, v, tip, down, 1.50, tone + 37, 88, false);
          stroke(u, v, tip, -down * span, 1.58, tone - 15, 102, false);
        }
      }
    } else if (row === 3) {
      // Alternating offshoots fan out along a drooping branch. Each offshoot
      // has its own paired rows of needles and a shorter spray at its tip.
      for (let k = 0; k < 38; k++) {
        const f = (k + 0.5) / 38, sign = k % 2 ? -1 : 1, x = 64 + drift * f, y = 5 + 105 * f;
        const dx = sign * (46 - 36 * f) * (0.69 + 0.48 * rand()), dy = (18 + 31 * rand()) * (1 - 0.77 * f);
        const tone = 73 + 61 * f + 50 * rand();
        stroke(x, y, dx, dy, 1.2, 94, 145, true);
        for (let i = 1; i <= 24; i++) {
          const u = i / 24, q = 0.13 + 0.18 * rand(), s = (i % 2 ? 1 : -1) * (0.07 + 0.18 * rand());
          stroke(x + dx * u, y + dy * u, dx * q + dy * s, dy * q - dx * s,
            0.66 + 0.73 * rand(), tone * (0.78 + 0.32 * u + 0.24 * rand()), 60 + 133 * rand(), false);
        }
      }
    } else {
      const clusters = row === 0 ? 79 : 58;
      for (let k = 0; k < clusters; k++) {
        const angle = 2.39996 * k + 0.8 * rand(), f = 0.17 + 0.83 * Math.sqrt(rand());
        const reach = f * (48 + 7 * Math.sin(angle * 5 + tile));
        const x = 64 + reach * Math.cos(angle) + drift * 0.4, y = 67 + reach * Math.sin(angle);
        const bx = 64 + drift * y / 124, by = y * (0.31 + 0.42 * rand());
        stroke(bx, by, x - bx, y - by, 0.65 + rand(), 83, 121, true);
        const tone = 59 + 0.55 * y + 50 * rand() + 24 * f, warmth = 59 + 126 * rand();
        for (let i = 0; i < 9; i++) {
          const u = 0.53 + 0.49 * rand(), a = Math.atan2(y - by, x - bx) + (i % 2 ? 1 : -1) * (0.25 + rand());
          const len = (row === 1 ? 14 : 10) * (0.56 + 0.69 * rand());
          stroke(bx + (x - bx) * u, by + (y - by) * u, Math.cos(a) * len, Math.sin(a) * len,
            len * (row === 1 ? 0.24 : 0.32), tone * (0.66 + 0.25 * u + 0.35 * rand()), warmth, false);
        }
      }
    }
  }
  return pixels;
}

// The primary sprays carry the silhouette at every distance. Extra shoots (MORPH)
// unfold from their attachment points, in the same distance band as the palms.
const MORPH = 1.5;
let sprayMap;
function prepareSprays(){
  if (sprayMap) return;
  const data = leafAtlas(), previous = gl.getParameter(gl.TEXTURE_BINDING_2D);
  sprayMap = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, sprayMap);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindTexture(gl.TEXTURE_2D, previous);
}
function bindSprays(){
  if (!sprayMap) prepareSprays();
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, sprayMap);
  gl.uniform1i(plantProg.u.sprays, 3);
  gl.activeTexture(gl.TEXTURE0);
}

// One branch with a leafy cutout. The planes follow the tree in 3D, including
// the roll of each bough. Their normals follow the canopy, independent of the
// plane's facing, so the light wraps around a crown and each spray has volume.
function spray(out, base, tip, side, normal, col, bend, row, rnd, detail){
  const tile = row === 4 ? 10 + Math.floor(2 * rnd()) : row * 4 + Math.floor(4 * rnd());
  const u = rnd() < 0.5 ? 0 : 1;
  const corner = (p, w) => [p[0] + w * side[0], p[1] + w * side[1], p[2] + w * side[2]];
  const A = corner(base, -0.90), B = corner(base, 0.90), C = corner(tip, 1), D = corner(tip, -1);
  const uvA = [u, 0, tile], uvB = [1 - u, 0, tile], uvC = [1 - u, 1, tile], uvD = [u, 1, tile];
  const k = 0.54 / (Math.hypot(...side) || 1), h = row === 3 ? -0.05 : row === 4 ? 0.10 : 0.50;
  const facing = (s, y) => norm([normal[0] + s * k * side[0], normal[1] + y + s * k * side[1], normal[2] + s * k * side[2]]);
  const nA = facing(-1, -h), nB = facing(1, -h), nC = facing(1, h), nD = facing(-1, h);
  const tipMotion = row === 3 ? 0.39 : row === 4 ? 0.19 : 0.56;
  out.kind = row >= 3 ? 4 : 5;
  out.rank = detail ? (tile % 2 ? NEAREST : MORPH) : 0;
  out.from = detail ? [base, base, base] : null;
  out.uv = [uvA, uvB, uvC]; out.normals = [nA, nB, nC];
  leaf(out, A, B, C, col, [bend, bend, bend], [0.09, 0.09, tipMotion]);
  out.uv = [uvA, uvC, uvD]; out.normals = [nA, nC, nD];
  leaf(out, A, C, D, col, [bend, bend, bend], [0.09, tipMotion, tipMotion]);
  out.normals = out.uv = out.from = null; out.kind = out.rank = 0;
}

// Fill one branch tip with overlapping sprays. Upright fans give a broken
// outline from the ground, crossing inclined shoots carry it in a flyover.
function leafCluster(out, c, r, pal, rnd, bend, tone){
  const row = pal === RAIN || pal === SHRUB ? 1 : 0;
  const angle = rnd() * 6.2832, count = pal === BIRCH || pal === SHRUB ? 3 : 4;
  const extra = !MATERIALS ? 3 : count === 3 ? 4 : 6;
  for (let i = 0; i < count + extra; i++) {
    const detail = i >= count, flat = i === count - 1 || pal === THORN && i === 1;
    const a = angle + i * 2.39996 + rnd() * 0.45, x = Math.cos(a), z = Math.sin(a);
    const base = flat ? -1.06 : detail ? 0.04 : -0.28;
    const end = flat ? 1.06 : detail ? 1.04 + 0.23 * rnd() : 0.46 + 0.26 * rnd();
    const bottom = flat ? -0.32 : detail ? -0.42 + rnd() * 0.62 : -1.00;
    const height = flat ? 0.48 : detail ? -0.60 + 1.68 * rnd() : 0.93 + 0.24 * rnd();
    const width = detail ? 0.45 + 0.26 * rnd() : 1.06, roll = (rnd() - 0.5) * (detail ? 0.94 : 0.33);
    const foot = [c[0] + r[0] * x * base, c[1] + r[1] * bottom, c[2] + r[2] * z * base];
    const tip = [c[0] + r[0] * x * end, c[1] + r[1] * height, c[2] + r[2] * z * end];
    const side = [-z * width * r[0], roll * r[1], x * width * r[2]];
    const col = mixc(pal.dark, pal.light, clamp(tone + 0.14 * height + 0.32 * (rnd() - 0.5), 0, 1));
    const normal = [x * 0.55 + c[0], flat ? 0.88 : 0.23 + 0.16 * height, z * 0.55 + c[2]];
    spray(out, foot, tip, side, normal, col, bend, row, rnd, detail);
  }
}

// Rain trees, flowering trees and oaks share a low fork with different crown proportions.
function broad(out, rnd, pal, wide, low, petal){
  const H = (0.11 + 0.07 * rnd()) * (low ? 0.75 : 1.08), R = (0.11 + 0.06 * rnd()) * wide, sway = 0.05 * (H + R);
  const fork = [0.04 * (rnd() - 0.5), H, 0.04 * (rnd() - 0.5)], knee = [fork[0] * 0.45, H * 0.25, fork[2] * 0.18];
  limb(out, [0, -0.01, 0], knee, 0.017, 0.011, pal.bark, 4, 1, STILL, 0, 0.02 * sway);
  limb(out, knee, fork, 0.011, 0.008, pal.bark, 3, 1, STILL, 0.02 * sway, 0.25 * sway);
  limb(out, fork, [fork[0], H + 0.5 * R / wide, fork[2]], 0.008, 0.004, pal.bark, 3, 1, STILL, 0.25 * sway, 0.6 * sway);   // (on up into the crown)
  const n = 5 + Math.floor(rnd() * 3), deep = 1.2 * R / Math.sqrt(wide), tone = 0.18 + 0.25 * rnd(), lobes = [];
  for (let l = 0; l < n; l++) {
    // Oaks fork low into irregular rounded clusters. Rain trees carry a flatter, layered canopy.
    const top = l === 0, a = l / (n - 1) * 6.2832 + rnd() * 0.66, off = top ? 0 : R * (0.40 + 0.37 * rnd());
    const up = top ? deep * (low ? 0.66 : 0.54) : deep * ((low ? 0.04 : 0.16) + 0.41 * rnd());
    const r = R * (top ? 0.59 : 0.38 + 0.26 * rnd()), ry = r * ((low ? 0.79 : 0.53) + 0.34 * rnd()), aspect = 1 + 0.19 * Math.sin(3 * a);
    lobes.push({ c: [fork[0] + off * Math.cos(a), H + up, fork[2] + off * Math.sin(a)], r: [r * aspect, ry, r / aspect], tone: tone + (top ? 0.16 : 0) + 0.26 * (rnd() - 0.5), off });
  }
  for (const L of lobes) {
    if (L.off) {
      // Keep the supporting branch from a distance. Smaller forks emerge closer in.
      const dx = L.c[0] - fork[0], dz = L.c[2] - fork[2];
      const joint = [fork[0] + dx * 0.56, 0.5 * (H + L.c[1]) - 0.22 * L.off, fork[2] + dz * 0.56];
      limb(out, fork, joint, 0.008, 0.005, pal.bark, 3, 1, STILL, 0.25 * sway, 0.44 * sway);
      out.rank = MORPH; out.thin = true;
      for (const side of [-0.36, 0.30]) {
        const end = [L.c[0] + side * dz, L.c[1] + side * L.r[1] * 0.2, L.c[2] - side * dx];
        limb(out, joint, end, 0.0048, 0, pal.bark, 3, 1, STILL, 0.44 * sway, sway);
      }
      out.thin = false; out.rank = 0;
    }
    leafCluster(out, L.c, L.r, pal, rnd, sway, L.tone);
  }
  if (petal) {                                         // in flower: small clusters lying on the crown, at any distance (part of the plain form: the detail grows under them)
    out.kind = 3; out.rank = 0; out.from = null;
    for (const L of lobes) for (let k = 0; k < 4; k++) {
      const t = rnd() * 6.2832, f = 0.8 * Math.sqrt(rnd()), dx = f * Math.cos(t), dz = f * Math.sin(t), dy = Math.sqrt(1 - f * f), q = 0.0065;
      const on = k2 => [L.c[0] + L.r[0] * dx * k2, L.c[1] + L.r[1] * dy * k2 + 0.003, L.c[2] + L.r[2] * dz * k2], near = on(1.02);
      for (let m = 0; m < 3; m++) {
        const u = m * 2.094 + t, ox = 1.5 * q * Math.cos(u), oz = 1.5 * q * Math.sin(u), col = [petal[0] * (0.85 + 0.3 * rnd()), petal[1] * (0.85 + 0.3 * rnd()), petal[2] * (0.85 + 0.3 * rnd())];
        const tri = b => [[b[0] + ox - q, b[1], b[2] + oz - q], [b[0] + ox + q, b[1], b[2] + oz - q], [b[0] + ox, b[1] + 0.5 * q, b[2] + oz + q]], T = tri(near);
        leaf(out, T[0], T[1], T[2], col, [sway, sway, sway], [0.8, 0.8, 0.8]);
      }
    }
    out.kind = 0; out.from = null;
  }
}
// Spruce and larch. Spiralling tiers of drooping, individually rolled boughs
// run all the way up a narrow leader. A smaller offset tier fills in near by.
function conifer(out, rnd, pal, slim, gaps){
  const H = 0.26 + 0.16 * rnd(), R = H * (0.25 + 0.08 * rnd()) * slim, sway = 0.05 * H;
  const tiers = 5 + Math.floor(rnd() * 2), tone = 0.16 + 0.35 * rnd(), turn = rnd() * 6.28;
  const lean = H * 0.09 * (rnd() - 0.5), stem = f => [lean * f * f, H * f, 0];
  limb(out, [0, -0.01, 0], stem(0.95), 0.008, 0.0005, pal.bark, 3, 1, STILL, 0, sway);
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1), y = 0.24 + 0.65 * f, r = R * (1.10 - 0.85 * f) * (0.88 + 0.24 * rnd());
    const count = 3, extra = MATERIALS ? 5 : 2;
    for (let i = 0; i < count + extra; i++) {
      if (rnd() < gaps) continue;
      const detail = i >= count;
      const a = turn + t * 2.39996 + (i + (detail ? 0.50 : 0) + 0.37 * rnd()) * 6.2832 / count;
      const x = Math.cos(a), z = Math.sin(a), length = r * (0.84 + 0.36 * rnd()) * (detail ? 0.84 : 1);
      const start = y + (detail ? 0.06 : 0) + 0.076 * (rnd() - 0.5), p = stem(start);
      const drop = Math.min(H * 0.17, length * (0.37 + 0.42 * rnd()) * (1 - 0.46 * f));
      const tip = [p[0] + length * x, p[1] - drop, p[2] + length * z];
      const width = length * (detail ? 0.48 : 0.62), roll = (rnd() - 0.5) * 1.96;
      const side = [-z * width, width * roll, x * width];
      const col = mixc(pal.dark, pal.light, clamp(tone + 0.28 * f + 0.26 * (rnd() - 0.5), 0, 1));
      spray(out, p, tip, side, [x, 0.32 + 0.31 * rnd(), z], col, sway * start * start, 3, rnd, detail);
    }
  }
  // Two crossed, tapered sprays fill in above the lower whorls, with shorter
  // branchlets up to the tip. These share the motion and colour of the stem.
  const spread = R * (gaps ? 0.64 : 0.79);
  for (let i = 0; i < 2; i++) {
    const a = turn + i * 1.571, x = Math.cos(a), z = Math.sin(a);
    const p = stem(0.11 + i * 0.06), tip = stem(1.08 - i * 0.03);
    p[0] += x * 0.08 * R; p[2] += z * 0.08 * R;
    spray(out, p, tip, [-z * spread, 0, x * spread], [x, 0.26 + i * 0.09, z],
      mixc(pal.dark, pal.light, tone + 0.12), sway, 4, rnd, false);
  }
}

// Birch. Small groups of leaves rise on gently leaning white trunks.
function birch(out, rnd){
  const H = 0.26 + 0.12 * rnd(), sway = 0.07 * H, lean = [0.03 * (rnd() - 0.5), 0, 0.03 * (rnd() - 0.5)], top = [lean[0], H * 0.9, lean[2]];
  limb(out, [0, -0.01, 0], top, 0.0075, 0.0025, BIRCH.bark, 3, 2, STILL, 0, sway);
  const n = 5 + Math.floor(rnd() * 2), tone = 0.35 + 0.3 * rnd(), lobes = [];
  for (let l = 0; l < n; l++) {
    const f = 0.45 + 0.55 * l / (n - 1), a = l * 2.4 + rnd(), off = H * 0.16 * (1.15 - f) * (0.6 + 0.6 * rnd()), r = H * (0.10 + 0.05 * rnd()) * (1.2 - 0.5 * f);
    lobes.push({ c: [lean[0] * f + off * Math.cos(a), H * f, lean[2] * f + off * Math.sin(a)], r: [r, r * 0.85, r], f, tone: tone + 0.15 * (rnd() - 0.5) });
  }
  for (const L of lobes) {
    const at = [lean[0] * L.f, H * L.f * 0.9, lean[2] * L.f], bend = sway * L.f * L.f;
    limb(out, at, L.c, 0.0025, 0, BIRCH.bark, 3, 1, STILL, bend, bend);
    leafCluster(out, L.c, L.r, BIRCH, rnd, bend, L.tone);
  }
}
// An acacia, as stands on a savanna: a trunk that forks low into spreading limbs, each holding up a thin flat pad
// of leaf, the pads level with one another. From far off: a leaning trunk under one wide flat crown.
function acacia(out, rnd){
  const H = 0.15 + 0.07 * rnd(), R = 0.13 + 0.07 * rnd(), sway = 0.04 * H, a0 = rnd() * 6.28, k0 = 0.25 * H * rnd(), lean = [k0 * Math.cos(a0), 0, k0 * Math.sin(a0)];
  const fork = [lean[0] * 0.4, H * 0.45, lean[2] * 0.4], crown = [lean[0], H, lean[2]], tone = 0.30 + 0.3 * rnd(), turn = rnd() * 6.28;
  limb(out, [0, -0.01, 0], fork, 0.013, 0.009, THORN.bark, 4, 1, STILL, 0, 0.1 * sway);
  limb(out, fork, [crown[0], H - 0.01, crown[2]], 0.008, 0.005, THORN.bark, 3, 1, STILL, 0.1 * sway, sway);   // (a stem on up into the crown)
  const n = 4 + Math.floor(rnd() * 3);
  for (let l = 0; l < n; l++) {
    const a = turn + l / n * 6.2832 + rnd() * 0.7, off = l === 0 ? 0.15 * R : R * (0.55 + 0.25 * rnd()), c = [lean[0] + off * Math.cos(a), H * (0.97 + 0.10 * rnd()) + (l === 0 ? 0.03 : 0), lean[2] + off * Math.sin(a)], r = R * (0.42 + 0.18 * rnd());
    limb(out, fork, c, 0.005, 0, THORN.bark, 3, 2, [0, 0.14 * off, 0], 0.1 * sway, sway);
    leafCluster(out, c, [r, r * 0.27, r], THORN, rnd, sway, tone + 0.15 * (rnd() - 0.5));
  }
}
// A boulder: a few rough facets of the island's stone.
const STONE = [[0.42, 0.40, 0.36], [0.075, 0.072, 0.07]];   // pale limestone; basalt
function boulder(out, x, y, z, rnd, size, stone){
  const foot = [x, z], sides = 5 + Math.floor(rnd() * 2), R = size * (0.6 + 0.6 * rnd()), H = R * (0.5 + 0.7 * rnd()), turn = rnd() * 6.28;
  const ring = (rad, hgt) => Array.from({ length: sides }, (_, i) => { const a = turn + (i + 0.4 * rnd()) / sides * 6.2832, r = rad * (0.75 + 0.5 * rnd()); return [x + r * Math.cos(a), y + hgt * (0.8 + 0.4 * rnd()), z + r * Math.sin(a)]; });
  const lo = ring(R, -0.3 * H), mid = ring(R * 0.85, 0.5 * H), top = [x + 0.3 * R * (rnd() - 0.5), y + H, z + 0.3 * R * (rnd() - 0.5)];
  const col = () => { const t = 0.7 + 0.6 * rnd(); return [stone[0] * t, stone[1] * t, stone[2] * t]; };
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    leaf(out, lo[i], mid[j], lo[j], col(), STILL, STILL, foot); leaf(out, lo[i], mid[i], mid[j], col(), STILL, STILL, foot); leaf(out, mid[i], top, mid[j], col(), STILL, STILL, foot);
  }
}

// The library. For each kind of plant: how many shapes of it there are, and how one is made (at the origin, of size
// 1, any flowers white, a palm leaning toward +x; and, for some, by how much the model so made is scaled).
// Loading builds what it can in short slices. The first chunk to need a missing shape builds it on demand.
const WHITE = [1, 1, 1];
const MAKERS = {
  coconut: [4, (o, r) => coconut(o, 0, 0, 0, r, 0, 1)], fan: [3, (o, r) => fanPalm(o, 0, 0, 0, r)], banana: [3, (o, r) => banana(o, 0, 0, 0, r)],
  shrub: [2, (o, r) => shrub(o, 0, 0, 0, r, WHITE, 0, 1)], shrub9: [2, (o, r) => shrub(o, 0, 0, 0, r, WHITE, 9, 1)], shrub18: [2, (o, r) => shrub(o, 0, 0, 0, r, WHITE, 18, 1)],
  shrub26: [2, (o, r) => shrub(o, 0, 0, 0, r, WHITE, 26, 1)], shrub34: [2, (o, r) => shrub(o, 0, 0, 0, r, WHITE, 34, 1)],
  dome: [4, (o, r) => broad(o, r, RAIN, 1.35, false, null), 0.70], domeF: [3, (o, r) => broad(o, r, RAIN, 1.2, false, WHITE), 0.72], oak: [4, (o, r) => broad(o, r, OAK, 1.0, true, null), 0.80, true],
  spruce: [4, (o, r) => conifer(o, r, SPRUCE, 1, 0), 0.84], larch: [3, (o, r) => conifer(o, r, LARCH, 0.9, 0.25), 0.84], birch: [3, (o, r) => birch(o, r), 0.78, true], thorn: [4, (o, r) => acacia(o, r), 0.90],
  rock0: [3, (o, r) => boulder(o, 0, 0, 0, r, 1, STONE[0])], rock1: [3, (o, r) => boulder(o, 0, 0, 0, r, 1, STONE[1])],
};
const LIB = { buf: null, buf2: null, at: 0, room: 3 * 9000, models: [], forms: [], morph: [], kinds: {} };   // (models: where each shape's corners are in the buffer, and how many of them are there from any distance, from nearer, and in all; room: corners it can hold)
const LIB_SORT = new Float32Array(VEG.a.length), LIB_SORT2 = new Uint8Array(VEG.x.length);   // same vertex order for the model and its atlas addresses
const FLOW = { e: null, ax: null, c: 0, env: new Float32Array(16), b: 0, hush: 0, gone: false, cut: false, t: 0 };   // the eye's own motion over the Earth, for the leaves' mottle (see PLANT_VS): where it was and how it looked a frame ago; how much it is moving (c) and the most it has moved in each tenth of a second lately (env, b); how much of the mottle is hidden (hush); whether it has gone altogether and waits for stillness (gone)
function libShape(name, v){                           // which model is shape v of a kind: made now, if this is the first of it to be planted
  const K = LIB.kinds[name] || (LIB.kinds[name] = []);
  if (K[v] !== undefined) return K[v];
  if (!LIB.buf) { LIB.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, LIB.buf); gl.bufferData(gl.ARRAY_BUFFER, LIB.room * 64, gl.STATIC_DRAW); LIB.buf2 = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, LIB.buf2); gl.bufferData(gl.ARRAY_BUFFER, LIB.room * 4, gl.STATIC_DRAW); }
  let s = 0x2f6b1 + v * 7919; for (let i = 0; i < name.length; i++) s = (Math.imul(s, 31) + name.charCodeAt(i)) | 0;
  const rnd = () => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
  VEG.n = 0; VEG.kind = 0; VEG.rank = 0; VEG.from = VEG.uv = VEG.normals = null; VEG.thin = false; MAKERS[name][1](VEG, rnd);
  const big = MAKERS[name][2] || 1;                    // (a kind's own scale: the new trees are made a little large, and brought to the height today's stand)
  if (big !== 1) for (let t = 0; t < VEG.n; t += 16) { VEG.a[t] *= big; VEG.a[t + 1] *= big; VEG.a[t + 2] *= big; VEG.a[t + 3] *= big; VEG.a[t + 12] *= big; VEG.a[t + 13] *= big; VEG.a[t + 14] *= big; }
  // (its triangles put in the order of their ranks: what is there from any distance, then the nearer detail, then the nearest)
  const all = Math.min(VEG.n / 16, LIB.room - LIB.at), at = [0, 0, 0];
  for (let pass = 0, n = 0; pass < 3; pass++) {
    for (let t = 0; t < all * 16; t += 48) { const rank = VEG.a[t + 11]; if ((rank <= 0 ? 0 : rank <= NEARER || rank === MORPH ? 1 : 2) === pass) { LIB_SORT.set(VEG.a.subarray(t, t + 48), n); LIB_SORT2.set(VEG.x.subarray(t / 4, t / 4 + 12), n / 4); n += 48; } }
    at[pass] = n / 16;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, LIB.buf); gl.bufferSubData(gl.ARRAY_BUFFER, LIB.at * 64, LIB_SORT.subarray(0, all * 16));
  gl.bindBuffer(gl.ARRAY_BUFFER, LIB.buf2); gl.bufferSubData(gl.ARRAY_BUFFER, LIB.at * 4, LIB_SORT2.subarray(0, all * 4));
  { let m = false; for (let t = 11; t < all * 16; t += 16) if (VEG.a[t] > 1.25) { m = true; break; } LIB.morph.push(m); }
  LIB.models.push(LIB.at, at[0], at[1], at[2]); LIB.at += all;
  { let reach = 0, bot = 1e9, top = 0;                 // (its form, for the camera's sake: see PLANT_VS)
    for (let t = 0; t < all * 16; t += 16) { reach = Math.max(reach, Math.hypot(VEG.a[t], VEG.a[t + 2])); top = Math.max(top, VEG.a[t + 1]); if (VEG.a[t + 7] > 0.001) bot = Math.min(bot, VEG.a[t + 1]); }
    LIB.forms.push(reach, bot > top ? 0 : Math.max(bot, 0), top, MAKERS[name][3] ? 1 : 0); }   // (…and whether it is a tree that stands leafless on snow)
  return K[v] = LIB.models.length / 4 - 1;
}
const PLANTS = [], PLANT_ORDER = [], PLANT_CAP = 1600, PLANT_BUF = new Float32Array(9 * PLANT_CAP);   // a chunk's plants as they are planted: each its shape (and, after the point, its own number), place, size, turn, tone and one thing more

const CH = 8, N = 40, CELL = CH / N;                  // a chunk of a map; cells per side, for ground with everything on it
const NF = 16, NM = 32;                               // and for bare ground, seen from further off: the planet's, and the moon's (which has no sea to hide its edges)
function quads(n){
  const idx = new Uint16Array(n * n * 6);
  for (let j = 0, q = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
    idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
  }
  return idx;
}
const gridIdx = quads(N), farIdx = quads(NF);
const fineIdx = quads(2 * N), farFineIdx = quads(2 * NF);   // for ground that holds an island's finer heights (see fineHere): built twice as fine each way
// Grass. One sod is made once: SOD_N blades scattered over a square, ordered so that any leading share of them is
// spread evenly over it (each blade: where in the square, its rank in that order, three numbers of its own; and for
// each of its three corners which side of the blade and how far up). Every cell of ground that grows grass draws the
// sod — as many of its blades as the cell's distance from the eye calls for — laid on the cell's own four heights.
// Keep the same roots, wind and downwash in Performance, with fewer and
// slightly wider blades. The CPU and vertex shader share this density curve.
const lightGrass = sky.quality && sky.quality.level === "performance";
const SOD_N = lightGrass ? 256 : 512;
const SOD = (() => {
  const a = new Float32Array(SOD_N * 3 * 8); let s = 0x51ed27;
  const r = () => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
  for (let i = 0, n = 0; i < SOD_N; i++) {
    const u = (0.5 + i * 0.7548776662) % 1, v = (0.5 + i * 0.5698402910) % 1, turn = r(), r1 = r(), r2 = r();
    for (let k = 0; k < 3; k++) { a[n++] = u; a[n++] = v; a[n++] = (i + 0.5) / SOD_N; a[n++] = turn; a[n++] = k === 2 ? 0 : 2 * k - 1; a[n++] = k === 2 ? 1 : 0; a[n++] = r1; a[n++] = r2; }
  }
  return a;
})();
const SODS = new Float32Array(16 * 6400);             // where a chunk's cells of grass are written as it is built (16 numbers a cell)
// How much of the sod a cell shows by its distance from the eye: all of it out to SWARD.full, then less as a power of
// the distance, down to SWARD.thin of it at SWARD.far, with a last fade to nothing from SWARD.fade. A blade stands
// while its rank is under that share, and grows out of the ground as the two meet (see GRASS_VS, which has the same
// numbers): nothing appears at once. GROW: the share is let pass 1 close by, so that the last blade is full grown too.
const SWARD = { full: lightGrass ? 0.48 : 0.6, far: lightGrass ? 7 : 11, fade: lightGrass ? 5.4 : 8.6, thin: 0.05, band: 0.25, close: 4, coarse: 5 };
SWARD.grow = 1 / (1 - SWARD.band); SWARD.power = Math.log(SWARD.grow / SWARD.thin) / Math.log(SWARD.far / SWARD.full);
const DETAIL = lightGrass ? [3.0, 1.45] : [4.5, 2.2];                               // plants: no detail beyond the first distance; all of it within the second (see leaf, and PLANT_VS)
const BORN = [14, 1.0];                              // plants: ground built in sight further off than the first distance has its plants come in over so many seconds from when it is built (see PLANT_VS); nearer ground has them at once
const swardShare = d => SWARD.grow * Math.pow(SWARD.full / Math.max(d, SWARD.full), SWARD.power) * (1 - sstep(SWARD.fade, SWARD.far, d));
const moonIdx = quads(NM);
const NC = 8, coarseIdx = quads(NC + 2);                 // the moon's whole ball, coarsely, with a skirt round each chunk: see buildCoarse
// The ground of one chunk of a world's map, n cells a side, from (x0, z0): null if it is all open sea. Each vertex:
// its place in the map, its normal, how far inland, and its island's growth.
// What grows on the real land, by its kind, for the plants and the grass (which know only islands): rainforest as
// an island's jungle, tropical grassland as its meadow — within the tropics; elsewhere, and on bare ground, nothing.
// And the real land's own kinds of country, which are planted by plantReal: rain forest, taiga, temperate woods,
// savanna, open grassland and farmland, scrub, tundra, and desert.
const RAINFOREST = 11, TAIGA = 12, WOODS = 13, VELD = 14, PLAINS = 15, BUSH = 16, FELL = 17, WASTE = 18;
const wild = (kind, like) => ({ kind, growth: GROWTH[like], real: true, seed: 0 });
// The real land's grass, by its country (rain forest, taiga, woods, savanna, plains, scrub, tundra, desert): how thickly
// it stands at the most (the ground's greenness thins it further: see GRASS_VS), how long its blades are beside the
// plains', and how much of it has run to seed.
const SWARD_REAL = [0.30, 0.50, 0.60, 1, 1, 0.40, 0.45, 0], SWARD_TALL = [1.0, 0.75, 0.8, 1.15, 1.0, 0.9, 0.55, 0.7], SWARD_SEED = [0, 0.03, 0.05, 0.14, 0.08, 0.10, 0, 0];
const WILDS = { jungle: wild(RAINFOREST, JUNGLE), meadow: wild(VELD, MEADOW), taiga: wild(TAIGA, BAR), woods: wild(WOODS, BAR), plains: wild(PLAINS, BAR), bush: wild(BUSH, BAR), fell: wild(FELL, BAR), waste: wild(WASTE, BAR) };
const COUNTRY = [null, null, WILDS.fell, WILDS.taiga, WILDS.woods, WILDS.jungle, WILDS.meadow, WILDS.plains, WILDS.bush, WILDS.waste];   // by terrain.js's class of land cover
// The same broad patches as countryAt's noise3(up * radius * 0.9). Working in
// globe coordinates keeps a grove continuous across chunks and cube faces.
// The shader also uses this field to paint crowns beyond the individual trees.
function groveCorner(x, y, z) {
  x *= 0.1031; y *= 0.1030; z *= 0.0973;
  x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
  const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33);
  const h = (x + y + 2 * d) * (z + d);
  return h - Math.floor(h);
}
function groveRow(x, y, z, t) {
  const left = groveCorner(x, y, z);
  return left + t * (groveCorner(x + 1, y, z) - left);
}
function groveAt(p) {
  const x = 0.9 * p[0], y = 0.9 * p[1], z = 0.9 * p[2];
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const a = sstep(0, 1, x - i), b = sstep(0, 1, y - j), c = sstep(0, 1, z - k);
  const lo = (1-b) * groveRow(i, j, k, a) + b * groveRow(i, j+1, k, a);
  const hi = (1-b) * groveRow(i, j, k+1, a) + b * groveRow(i, j+1, k+1, a);
  return sstep(0.22, 0.70, lo + c * (hi - lo));
}
// The shore. A corner of the ground's mesh that is in the sea lies at the sea's own level (its bed is not in the
// mesh), and the water is drawn where the number inland is under nothing and the ground stands under SHORE_H of
// height: or the sea would be painted up a cliff's face (see LAND_FS). Left at that, a coast follows the mesh and
// not the shore. Where the first corner ashore stands high, the land is drawn from the sea's corner up: a saw of
// teeth a cell deep, all leaning the one way the squares are cut (quads). Where it stands low, the water ends
// where the corners' numbers inland come to nothing between them; and the land's number is never small (the lowest
// land is drawn, and numbered, as standing some metres up) while a shallow sea's is: so the water ends hard by the
// sea's corner wherever the real shore lies between the two, and a low coast is stepped by the cell. So every
// triangle the shore crosses is cut along it. On each edge from a corner in the sea to a corner ashore the shore is
// put where the real ground comes to the sea's level between them, by the two corners' true heights (alt: metres,
// under the sea's level and over it). The corners made there lie at the sea's level, with nothing for their number
// inland; the sea's side of them is flat water, and the land rises from the shore itself. The ship stands on the
// ground as it is cut (standR), and so does what is planted and the grass (buildChunk): all go by shoreCut alone.
// And the beach is laid from that shore: each corner of the ground is told how far off it lies (shoreOff), and the
// ground's sand and the grass's edge both go by that one number (see countryAt): so they meet along a line that
// runs with the water.
// (One thing more is the picture's alone. Beyond its own shallows — where the number inland is under -0.30 — the
// ground draws no water: the sea's own surface shows there, and paints land wherever the chart has land (SEA_FS).
// The chart is far coarser than the mesh, and has land in places off a shore; where the sea is as deep as that at
// a cut triangle's own corner, the ground's water would be a strip between that land and the shore, a channel
// along a cliff's foot. So there a cut triangle's water is left out where the chart has land in it, and the chart's
// land lies against the shore as a strand: see shoreMesh.)
const SHORE_H = 0.006, SHORE = { at: new Float64Array(27), d: [0, 0, 0], h: [0, 0, 0], m: [0, 0, 0], x: [0, 0, 0], y: [0, 0, 0], up: [0, 0, 0], in: [0, 0, 0], inland: 0 };
// How far inland the picture has a corner of the real ground. d: as the planting has it; was: its height as it stood at EARTH_WAS (see buildGround).
const shownD = (d, was) => d > 0 ? d + (14 * was - d) * (1 - sstep(0.006, 0.03, was)) : d;
// Where the shore crosses an edge of the mesh, as a share of the way from its corner in the sea to its corner
// ashore: where the real ground comes to the sea's level, by the two corners' true heights (m0 under it, m1 over).
const shoreOn = (m0, m1) => m0 / (m0 - m1);
// A triangle of the mesh, cut along the shore. d0, d1, d2: how far inland its corners are drawn; h0, h1, h2: how
// high they stand over the sea; m0, m1, m2: their true heights (alt). Returns how many triangles it is cut into
// (none: the shore does not cross it) and leaves their corners in SHORE.at, three numbers each: from which of its
// corners, toward which, and what share of the way (one of its own corners: toward itself, none of the way). A
// corner on the shore is always told from the sea's end of its edge, so the two triangles that share an edge make
// the same corner on it.
function shoreCut(d0, d1, d2, h0, h1, h2, m0, m1, m2){
  const wet = (m0 < 0) + (m1 < 0) + (m2 < 0);
  if (wet % 3 === 0 || !(m0 * m1 * m2)) return 0;      // (all sea, or all land; or a corner on the shore itself)
  const d = SHORE.d, h = SHORE.h, m = SHORE.m, at = SHORE.at; d[0] = d0; d[1] = d1; d[2] = d2; h[0] = h0; h[1] = h1; h[2] = h2; m[0] = m0; m[1] = m1; m[2] = m2;
  // o: the corner that is alone on its side of the shore; a, b: the two after it, in the triangle's own order
  const sea = wet === 1, o = (sea ? m0 < 0 : m0 > 0) ? 0 : (sea ? m1 < 0 : m1 > 0) ? 1 : 2, a = (o + 1) % 3, b = (o + 2) % 3;
  const ta = sea ? shoreOn(m[o], m[a]) : shoreOn(m[a], m[o]), tb = sea ? shoreOn(m[o], m[b]) : shoreOn(m[b], m[o]);
  let n = 0;
  const own = c => { at[n++] = c; at[n++] = c; at[n++] = 0; }, A = () => { at[n++] = sea ? o : a; at[n++] = sea ? a : o; at[n++] = ta; }, B = () => { at[n++] = sea ? o : b; at[n++] = sea ? b : o; at[n++] = tb; };
  own(o); A(); B(); A(); own(a); own(b); A(); own(b); B();   // the corner that is alone, cut off; and the four-sided rest, as two
  return 3;
}
// How high over the sea a triangle that shoreCut has just cut into n stands at a place in it. w1, w2: the place, as
// shares of the triangle's second and third corners. Leaves SHORE.inland: how far inland the place is drawn.
function shoreH(n, w1, w2){
  const at = SHORE.at, h = SHORE.h, d = SHORE.d, x = SHORE.x, y = SHORE.y, up = SHORE.up, inl = SHORE.in;
  let best = -9, out = 0;
  for (let k = 0; k < n; k++) {
    for (let c = 0; c < 3; c++) {                      // each corner of this one: where it is, in the same shares; and how high (one on the shore: at the sea's level)
      const u = at[k * 9 + c * 3], v = at[k * 9 + c * 3 + 1], t = at[k * 9 + c * 3 + 2];
      x[c] = (u === 1 ? 1 - t : 0) + (v === 1 ? t : 0); y[c] = (u === 2 ? 1 - t : 0) + (v === 2 ? t : 0); up[c] = u === v ? h[u] : 0; inl[c] = u === v ? d[u] : 0;
    }
    const den = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2]);
    if (!den) continue;
    const l0 = ((y[1] - y[2]) * (w1 - x[2]) + (x[2] - x[1]) * (w2 - y[2])) / den, l1 = ((y[2] - y[0]) * (w1 - x[2]) + (x[0] - x[2]) * (w2 - y[2])) / den, l2 = 1 - l0 - l1, m = Math.min(l0, l1, l2);
    if (m > best) { best = m; out = l0 * up[0] + l1 * up[1] + l2 * up[2]; SHORE.inland = l0 * inl[0] + l1 * inl[1] + l2 * inl[2]; }   // (the one the place is in; on the edge between two, either)
  }
  return out;
}
// How high over the sea the ground is drawn at a place in a square of the mesh, where the triangle of the square that
// the place is in (as quads cuts it) is cut along the shore; elsewhere -1. (fx, fz): how far across the square the
// place is; ha, hb, hc, hd, da, db, dc, dd and ma, mb, mc, md: the heights over the sea, the numbers inland and
// the true heights of its corners (0,0), (1,0), (0,1), (1,1).
function shoreUp(fx, fz, ha, hb, hc, hd, da, db, dc, dd, ma, mb, mc, md){
  const low = fx + fz < 1, n = low ? shoreCut(da, dc, db, ha, hc, hb, ma, mc, mb) : shoreCut(db, dc, dd, hb, hc, hd, mb, mc, md);
  return !n ? -1 : low ? shoreH(n, fz, fx) : shoreH(n, 1 - fx, fx + fz - 1);
}
// How far from the shore each corner of a chunk's ground lies, along the map, in units: over nothing ashore, under
// it out at sea; no further than SHORE_FAR either way, which is further than any beach is wide. alt: the corners'
// true heights, n cells a side and a row and a column more all round, as buildGround keeps them. The shore is the
// line the mesh is cut along (shoreCut: on each edge, where the real ground comes to the sea's level), in this
// chunk and in the row of squares round it; nothing where there is none of it. (A height over a slope was how the
// beach was told how far off the water was: but the lowest land is drawn as standing some metres up however little
// it stands over the sea, so that told of a square's side and not of the shore.)
const SHORE_FAR = 0.4;
function shoreOff(alt, n, cell){
  const W = n + 3, reach = Math.max(1, Math.ceil(SHORE_FAR / cell)), far = (SHORE_FAR / cell) * (SHORE_FAR / cell);
  let off = null;
  for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) for (let h = 0; h < 2; h++) {
    // (each square's two triangles, as quads cuts it: (0,0) (0,1) (1,0), and (1,0) (0,1) (1,1))
    const k0 = j * W + i + h, k1 = (j + 1) * W + i, k2 = (j + h) * W + i + 1, m0 = alt[k0], m1 = alt[k1], m2 = alt[k2], wet = (m0 < 0) + (m1 < 0) + (m2 < 0);
    if (wet % 3 === 0 || !(m0 * m1 * m2)) continue;
    const sea = wet === 1, ko = (sea ? m0 < 0 : m0 > 0) ? k0 : (sea ? m1 < 0 : m1 > 0) ? k1 : k2, ka = ko === k0 ? k1 : ko === k1 ? k2 : k0, kb = ko === k0 ? k2 : ko === k1 ? k0 : k1;
    const mo = alt[ko], ta = mo / (mo - alt[ka]), tb = mo / (mo - alt[kb]), xo = ko % W, zo = (ko - xo) / W;   // (the corner alone on its side of the shore, and where the shore crosses the two edges from it: in cells)
    const ax = xo + (ka % W - xo) * ta, az = zo + (((ka / W) | 0) - zo) * ta, ux = xo + (kb % W - xo) * tb - ax, uz = zo + (((kb / W) | 0) - zo) * tb - az, l2 = ux * ux + uz * uz;
    if (!off) off = new Float32Array(W * W).fill(far);
    for (let cj = Math.max(0, j - reach + 1), cj1 = Math.min(W - 1, j + reach); cj <= cj1; cj++) for (let ci = Math.max(0, i - reach + 1), ci1 = Math.min(W - 1, i + reach); ci <= ci1; ci++) {
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((ci - ax) * ux + (cj - az) * uz) / l2)) : 0, dx = ci - ax - ux * t, dz = cj - az - uz * t, dd = dx * dx + dz * dz, q = cj * W + ci;
      if (dd < off[q]) off[q] = dd;
    }
  }
  if (off) for (let q = 0; q < W * W; q++) off[q] = (alt[q] < 0 ? -cell : cell) * Math.sqrt(off[q]);
  return off;
}
// A chunk's ground, cut along the shore. grid: its corners as buildGround has made them, n cells a side; alt: their
// true heights, as buildGround keeps them (a row and a column more all round). Returns nothing where no triangle of
// it is cut; else its corners with those made for the cut after them, and its own list of triangles. A corner on
// the shore has what its edge has there of everything (its normal, what grows), but lies at the sea's level, on the
// shore, with nothing for its number inland and nothing for how far off the shore is. Of the triangles a triangle
// is cut into, one that is all water, with the sea at a corner of its own too deep for the ground to draw (under
// -0.30), is left out of the list where the chart has land (chartLand): the sea's surface draws that land there,
// against the shore.
function shoreMesh(grid, n, alt){
  const own = (n + 1) * (n + 1), V = n + 1, W = n + 3, altOf = v => alt[(((v / V) | 0) + 1) * W + v % V + 1];
  let lo = 0, hi = 0;
  for (let v = 6; v < own * 11; v += 11) { const d = grid[v]; if (d < lo) lo = d; else if (d > hi) hi = d; }
  if (!(lo < 0 && hi > 0)) return null;                 // (all land, or all sea: no shore in it)
  const list = n === N ? gridIdx : n === 2 * N ? fineIdx : n === NF ? farIdx : n === 2 * NF ? farFineIdx : quads(n), at = SHORE.at, more = [], made = new Map(), c = [0, 0, 0];
  let idx = null, m = 0;
  for (let q = 0; q < list.length; q += 3) {
    c[0] = list[q]; c[1] = list[q + 1]; c[2] = list[q + 2];
    const d0 = grid[c[0] * 11 + 6], d1 = grid[c[1] * 11 + 6], d2 = grid[c[2] * 11 + 6];
    const k = (d0 < 0) === (d1 < 0) && (d0 < 0) === (d2 < 0) ? 0 : shoreCut(d0, d1, d2, grid[c[0] * 11 + 1] - SEA, grid[c[1] * 11 + 1] - SEA, grid[c[2] * 11 + 1] - SEA, altOf(c[0]), altOf(c[1]), altOf(c[2]));
    if (!k) { if (idx) { idx[m++] = c[0]; idx[m++] = c[1]; idx[m++] = c[2]; } continue; }
    if (!idx) { idx = new Uint16Array(3 * list.length); idx.set(list.subarray(0, q)); m = q; }   // (the first that is cut: the list so far is the grid's own; and no triangle is cut into more than three)
    for (let e = 0; e < k * 9; e += 3) {
      if (e % 9 === 0) {                               // (the next of the triangles it is cut into: is it all the sea's, and deep at a corner of its own; and has the chart land at a corner of it, or at its middle?)
        let wet = true, deep = false, land = false, mx = 0, mz = 0;
        for (let q = e; q < e + 9; q += 3) if (at[q] === at[q + 1]) { const dq = grid[c[at[q]] * 11 + 6]; if (!(dq < 0)) wet = false; else if (dq < -0.30) deep = true; }
        if (wet && deep) for (let q = e; q < e + 9; q += 3) { const u = c[at[q]] * 11, v = c[at[q + 1]] * 11, x = grid[u] + (grid[v] - grid[u]) * at[q + 2], z = grid[u + 2] + (grid[v + 2] - grid[u + 2]) * at[q + 2]; if (chartLand(x, z)) land = true; mx += x / 3; mz += z / 3; }
        if (wet && deep && (land || chartLand(mx, mz))) { e += 6; continue; }
      }
      const u = c[at[e]], v = c[at[e + 1]], t = at[e + 2];
      if (u === v) { idx[m++] = u; continue; }
      let w = made.get(u * 65536 + v);
      if (w === undefined) {
        w = own + more.length / 11; made.set(u * 65536 + v, w);
        for (let i = 0; i < 11; i++) more.push(grid[u * 11 + i] + (grid[v * 11 + i] - grid[u * 11 + i]) * t);
        const p = more.length - 11; more[p + 1] = SEA; more[p + 6] = 0; more[p + 10] = 0;
      }
      idx[m++] = w;
    }
  }
  if (!idx) return null;
  const all = new Float32Array(grid.length + more.length); all.set(grid); all.set(more, grid.length);
  return { grid: all, idx: idx.subarray(0, m) };
}
// A near chunk can take several calls. Keep its own unfinished rows, never a half-written GPU buffer.
const chunkLate = part => part && part.ms > 0 && performance.now() - part.began >= part.ms;
function buildGround(b, x0, z0, n, part){
  const cell = (b.ch || CH) / n, W = n + 3, earth = b === planet && real === 1, list = b === planet ? islesIn(x0 - cell, z0 - cell, x0 + CH + cell, z0 + CH + cell) : null;
  if (list && !list.length && !earth) return null;
  const st = part && part.hts ? part : Object.assign(part || {}, { hts: new Float32Array(W * W), ds: b.land ? null : new Float32Array(W * W), who: list && (!earth || n >= N) ? new Array(W * W) : null, was: list ? new Float32Array(W * W) : null, alt: earth ? new Float32Array(W * W) : null, more: b.land ? null : new Float32Array(W * W * 3), most: -9, j: 0 });
  const { hts, ds, who, was, alt, more } = st, p = [0, 0, 0], j1 = part ? Math.min(W, st.j + part.rows) : W;
  let most = st.most;
  for (let j = st.j; j < j1; j++) for (let i = 0; i < W; i++) {
    if (!i && j > st.j && !(j & 3) && chunkLate(part)) { st.j = j; st.most = most; return part; }
    const k = j * W + i, x = x0 + (i - 1) * cell, z = z0 + (j - 1) * cell;
    if (list) {
      let d = list.length ? shoreOf(list, x, z) : -9, isle = d > -9 ? shore.isle : null, h = d <= 0 ? 0 : relief(isle, x, z, d), stood = h;
      if (earth) {                                     // the real ground, where it stands higher than any island does; its shallows, where they are shallower
        // (The real land has no shore to measure from, so how far "inland" a place is — which the plants, the grass's
        // edge, the beach, the surf and the shallows all go by — is made out of its height: 0.06 and nine times the
        // height it had with the land EARTH_WAS times taller than life, which is what those rules were written for;
        // and at sea, fourteen times its depth at that scale. was: that height, kept for the ground's corners and
        // the planting.)
        const g = earthLand(onGlobe(b, x, SEA, z, p));
        alt[k] = earthLand.alt;
        if (g > h) {
          h = g; stood = earthLand.was; d = 0.06 + 9 * stood; isle = null; more[k * 3] = -1;
          const kind = earthLand.alt > 250 ? earthLand.kind : terra.earth.cover(p[0], p[1], -p[2]), wt = terra.earth.weights;
          more[k * 3 + 1] = wt[0];                                                 // how much of a lake
          if (who && wt[0] < 0.3) isle = kind === 7 && Math.abs(p[1]) < 0.47 * Math.hypot(p[0], p[1], p[2]) && terra.earth.green(p[0], p[1], -p[2]) > 0.35 ? WILDS.meadow : COUNTRY[kind];
        } else if (d <= 0) { if (d <= -9) more[k * 3] = -1; d = Math.max(d, earthLand.was * 14); }   // (the sea is as far "offshore" as it is deep: 14 units of depth to the unit, as its depth stood at EARTH_WAS; and where no island is near, its bed is the real ground's to colour)
      }
      ds[k] = d; if (who) who[k] = isle; hts[k] = SEA + h; was[k] = stood; if (d > most) most = d;
    }
    else if (b.land) { most = 9; hts[k] = SEA + b.land(onGlobe(b, x, SEA, z, p)); }   // (one of the other planets: its own ground — see /planets.js)
    else { most = 9; hts[k] = moonLand(onGlobe(b, x, SEA, z, p)); ds[k] = moonLand.rim; more[k * 3] = moonLand.floor; more[k * 3 + 1] = moonLand.mare; more[k * 3 + 2] = moonLand.ray; }   // (the moon: how much of a rim, and of a crater's floor, go where an island's shore and growth would)
  }
  const sampled = j1 > st.j;
  st.most = most; st.j = j1;
  if (j1 < W) return part;                             // (more rows to come)
  if (most < -0.3) return null;                        // nothing here but water, which is the sea's to draw
  if (sampled && chunkLate(part)) return part;
  if (b.land) {                                        // one of the other planets: bare ground, with a skirt let down all round its edge — so that where a finely built chunk meets a coarse one, no sky shows between their edges
    const M = n + 3, skirted = new Float32Array(M * M * 11), drop = 1.6 * cell;
    for (let j = 0, q = 0; j < M; j++) for (let i = 0; i < M; i++, q += 11) {
      const jj = j < 1 ? 1 : j > n + 1 ? n + 1 : j, ii = i < 1 ? 1 : i > n + 1 ? n + 1 : i, k = jj * W + ii, nx = hts[k - 1] - hts[k + 1], ny = 2 * cell, nz = hts[k - W] - hts[k + W], nl = Math.hypot(nx, ny, nz);
      skirted[q] = x0 + (ii - 1) * cell; skirted[q + 1] = hts[k] - (jj !== j || ii !== i ? drop : 0); skirted[q + 2] = z0 + (jj - 1) * cell; skirted[q + 3] = nx / nl; skirted[q + 4] = ny / nl; skirted[q + 5] = nz / nl;
    }
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, skirted, gl.STATIC_DRAW);
    return { b, grid: buf, most, hts, ds, who, W, cell, x0, z0, veg: null, vegN: 0, grass: null, grassN: 0 };
  }
  const grid = st.grid || new Float32Array((n + 1) * (n + 1) * 11), smooth = b === moon && n === N && moon.fx && moonMaps ? Math.floor(x0 / PITCH + 3) : -1, tilt = [0, 0, 0];   // (the Moon's ground near the camera, once its close look is in: see moonTilt)
  const taller = k => list && more[k * 3] < 0 && hts[k] > SEA ? Math.min(Math.max(was[k] / (hts[k] - SEA), 1), Math.max(EARTH_WAS / EARTH_TALL, 1)) : 0;   // (of the real land; 0: sea, or an island's)
  const row = st.normalRow || 0;
  for (let j = row, q = row * (n + 1) * 11; j <= n; j++) for (let i = 0; i <= n; i++) {
    if (!i && j > row && !(j & 3) && chunkLate(part)) { st.normalRow = j; st.grid = grid; return part; }
    const k = (j + 1) * W + i + 1, nx = hts[k - 1] - hts[k + 1], ny = 2 * cell, nz = hts[k - W] - hts[k + W], nl = Math.hypot(nx, ny, nz);
    grid[q++] = x0 + i * cell; grid[q++] = hts[k]; grid[q++] = z0 + j * cell;
    if (smooth < 0) { grid[q++] = nx / nl; grid[q++] = ny / nl; grid[q++] = nz / nl; } else { moonTilt(smooth, x0 + i * cell - faceX(smooth), z0 + j * cell, tilt); grid[q++] = tilt[0]; grid[q++] = tilt[1]; grid[q++] = tilt[2]; }
    // (how far inland, for the picture: near the shore the real land's is 14 times its height as it stood at EARTH_WAS, as the sea's is 14 times its depth, so that it comes to nothing where the height does: see LAND_FS. The planting keeps the number as it was, in ds.)
    grid[q++] = list && more[k * 3] < 0 ? shownD(ds[k], was[k]) : ds[k];
    if (!list) { grid[q++] = more[k * 3]; grid[q++] = more[k * 3 + 1]; grid[q++] = more[k * 3 + 2]; q++; }
    else if (more[k * 3] < 0) {                        // real ground: marked so (−1), how much of a lake it is, and how many times taller it stood at EARTH_WAS than it is drawn (a corner in the sea: as the lowest land beside it)
      let t = taller(k); if (!t) { t = Math.min(taller(k - 1) || 9, taller(k + 1) || 9, taller(k - W) || 9, taller(k + W) || 9); if (t > 8) t = EARTH_WAS / EARTH_TALL; }
      grid[q++] = -1; grid[q++] = more[k * 3 + 1]; grid[q++] = t; q++;
    }
    else { const g = who[k] ? who[k].growth : GROWTH[0]; grid[q++] = g[0]; grid[q++] = g[1]; grid[q++] = g[2]; grid[q++] = g[3]; }
  }
  const off = earth ? shoreOff(alt, n, cell) : null;   // (how far from the shore each corner is: the last of a corner's numbers, on the real ground, which had no use for it)
  if (earth) for (let j = 0, v = 7; j <= n; j++) for (let i = 0; i <= n; i++, v += 11) if (grid[v] === -1) grid[v + 3] = off ? off[(j + 1) * W + i + 1] : SHORE_FAR;
  const shore = earth ? shoreMesh(grid, n, alt) : null;   // (a coast: cut along its shore, and then drawn by its own list of corners: cutBuf and cutN, as grounds takes them)
  buildGround.alt = alt; buildGround.off = off;        // (the corners' true heights, and how far from the shore they are, for what is planted on this ground: see buildChunk)
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, shore ? shore.grid : grid, gl.STATIC_DRAW);
  let cutBuf = null;
  if (shore) { cutBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cutBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, shore.idx, gl.STATIC_DRAW); }
  return { b, grid: buf, most, hts, ds, who, was, W, cell, n, x0, z0, veg: null, vegN: 0, grass: null, grassN: 0, cutBuf, cutN: shore ? shore.idx.length : -1, cover: earth && n >= N ? chartCover(ds, W, n, cell, x0, z0) : null };   // (cover: which of the chart's texels this ground draws the land of, where it is a chunk of the ground near the camera — see chartMend)
}
// The moon's whole ball, coarsely: every chunk of its map with NC cells a side, all of them built before any of it
// is drawn (tendLand), a few milliseconds' worth a frame — so that the Moon is whole from the first it is seen, not
// a chunk at a time. Each chunk's ground proper takes its place as that is built. A corner here is a corner of that
// finer ground too, at the same height; its normal is the lie of the ground over these wider cells, which from far
// off is the same Moon with a smoother edge to its night. A skirt is let down all round each chunk's edge, so that
// where it meets one built finer no sky shows between their edges. The vertices are the ground's own (buildGround).
// A chunk's coarse ground is let go the moment its ground proper is there (shedCoarse): nothing draws it again, and
// the moon's ground proper, once built, is kept for the visit.
function buildCoarse(p){
  const cell = CH / NC, W = NC + 3, grid = new Float32Array(W * W * 11), hts = new Float32Array(W * W), at = [0, 0, 0], drop = 0.02 * moon.R;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const q = (j * W + i) * 11; hts[j * W + i] = moonLand(onGlobe(moon, p.x0 + (i - 1) * cell, SEA, p.z0 + (j - 1) * cell, at));
    grid[q + 6] = moonLand.rim; grid[q + 7] = moonLand.floor; grid[q + 8] = moonLand.mare; grid[q + 9] = moonLand.ray;
  }
  for (let j = 1; j <= NC + 1; j++) for (let i = 1; i <= NC + 1; i++) {
    const k = j * W + i, q = k * 11, nx = hts[k - 1] - hts[k + 1], nz = hts[k - W] - hts[k + W], nl = Math.hypot(nx, 2 * cell, nz);
    grid[q] = p.x0 + (i - 1) * cell; grid[q + 1] = hts[k]; grid[q + 2] = p.z0 + (j - 1) * cell; grid[q + 3] = nx / nl; grid[q + 4] = 2 * cell / nl; grid[q + 5] = nz / nl;
  }
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {   // the skirt: each corner of the edge again, lower
    const jj = clamp(j, 1, NC + 1), ii = clamp(i, 1, NC + 1); if (jj === j && ii === i) continue;
    const q = (j * W + i) * 11, k = (jj * W + ii) * 11; for (let c = 0; c < 11; c++) grid[q + c] = grid[k + c]; grid[q + 1] -= drop;
  }
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, grid, gl.STATIC_DRAW);
  return { grid: buf };
}
function shedCoarse(p){ if (p.far && p.coarse) { gl.deleteBuffer(p.coarse.grid); p.coarse = null; } }
// The boulders of one chunk of the moon's map: each a rough lump of twenty faces, squat and half sunk in the dust.
// They are given to the GPU as ground is (see buildGround), so the moon's own shader lights them.
const ROCK_V = (() => { const t = 1.618, v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]; return v.map(norm); })();
const ROCK_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
// A boulder of the Moon's close ground (r: where and how big — see /airless.js's rock()): a broken lump of twenty
// flat faces, each corner pushed in or out, longer one way than the other, lying as it fell, and one side of it
// sheared off flat where it broke. Written to out as ground is, with two things more for each corner: which way the
// ground under the boulder faces (in a_k: for its shadow), and its foot and size (a_c: it is drawn growing out of
// its foot as the fine ground it lies on comes — see moonVs).
const rockV = [], rockP = [0, 0, 0], rockT = [0, 0, 0];
function moonBoulder(out, f, r){ const X = faceX(f); airlessBoulder(out, X, r, (a, b) => (onGlobe(moon, X + a, SEA, b, rockP), moonNear(f, a, b, rockP))); }
// (airlessBoulder: the same for any world's ground. X: where its face's map begins along x; r: the boulder, as /airless.js's rock() gives it; h(x, z): how high the ground
// it stands on is at a place in that face's map, from the face's middle. The other planets take it, and rockTop, through /planets.js's tools.)
function airlessBoulder(out, X, r, h){
  const n = r.n, s = r.s, y = h(r.x, r.z), d = Math.max(1.5 * s, 0.012), tilt = rockT;
  { const nx = h(r.x - d, r.z) - h(r.x + d, r.z), nz = h(r.x, r.z - d) - h(r.x, r.z + d), l = Math.hypot(nx, 2 * d, nz); tilt[0] = nx / l; tilt[2] = nz / l;   // (how the ground it lies on faces, craters and all, over its own width: its shadow is laid on that)
    // and how far that holds: the shadow is let run only as far as the ground keeps within an eighth of the boulder's size of that plane, whichever way the sun lies
    // (on a crater's wall or a rough slope, then, a boulder has only the short shadow at its foot; on level ground the long one a low sun gives it)
    const sx = -nx / (2 * d), sz = -nz / (2 * d); let reach = 5;
    for (let k = 0, ways = s > 0.02 ? 12 : 6; k < ways && reach > 1; k++) { const ca = Math.cos(k * 6.2832 / ways + 0.4), sa = Math.sin(k * 6.2832 / ways + 0.4); let ok = 1;
      for (const m of [1.4, 2, 3, 4, 5]) { if (m > reach) break; const ox = ca * m * s, oz = sa * m * s; if (Math.abs(h(r.x + ox, r.z + oz) - y - sx * ox - sz * oz) > 0.12 * s) { reach = ok; break; } ok = m; } }
    tilt[1] = reach / 5; }
  const turn = 6.2832 * h3(n, 3, 211), ct = Math.cos(turn), st = Math.sin(turn), wide = 1 + 0.4 * h3(n, 5, 499), squat = 0.55 + 0.35 * h3(n, 7, 91);
  const ca = 6.2832 * h3(n, 9, 17), cx = Math.cos(ca), cz = Math.sin(ca), cut = 0.45 + 0.4 * h3(n, 11, 23);
  for (let k = 0; k < 12; k++) {
    const w = ROCK_V[k], g = 0.62 + 0.70 * h3(n * 13 + k, 1, 401); let lx = w[0] * g, lz = w[2] * g; const over = lx * cx + lz * cz - cut;
    if (over > 0) { lx -= cx * over; lz -= cz * over; }           // (past the break: brought back onto it)
    lx *= wide;
    rockV[k] = [X + r.x + s * (lx * ct - lz * st), y + s * (w[1] * g * squat + 0.22), r.z + s * (lx * st + lz * ct)];
  }
  for (const t of ROCK_F) {
    const a = rockV[t[0]], b = rockV[t[1]], d = rockV[t[2]], nn = norm(cross(sub(b, a), sub(d, a)));
    for (const q of [a, b, d]) out.push(q[0], q[1], q[2], nn[0], nn[1], nn[2], 0, tilt[0], tilt[2], 0, 1, X + r.x, y, r.z, s * tilt[1]);
  }
}
function buildRocks(c, f){
  if (moon.fx) {                                       // the close ground's large boulders (a chunk is 32 of their cells a side)
    const out = [], K = moon.fx.rocks[0], cw = 2 * moon.half / K.cells, i0 = Math.round((c.x0 - faceX(f) + moon.half) / cw), j0 = Math.round((c.z0 + moon.half) / cw), n = Math.round(CH / cw);
    for (let j = j0; j < j0 + n; j++) for (let i = i0; i < i0 + n; i++) { const r = moon.fx.rock(f, 0, i, j); if (r) moonBoulder(out, f, r); }
    if (!out.length) return;
    c.rocks = gl.createBuffer(); c.rockN = out.length / 15; c.rockS = 60;
    gl.bindBuffer(gl.ARRAY_BUFFER, c.rocks); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW);
    return;
  }
  const out = [], p = [0, 0, 0], v = [];
  const i0 = Math.floor((c.x0 - faceX(f)) / ROCK_CELL), j0 = Math.floor(c.z0 / ROCK_CELL), n = Math.ceil(CH / ROCK_CELL);
  for (let j = j0; j <= j0 + n; j++) for (let i = i0; i <= i0 + n; i++) {
    if (!rockIn(f, i, j)) continue;
    const x = rockIn.x, z = rockIn.z, s = rockIn.s;
    if (x < c.x0 || x >= c.x0 + CH || z < c.z0 || z >= c.z0 + CH) continue;
    const y = (onGlobe(moon, x, SEA, z, p), moon.fx ? moonNear(f, x - faceX(f), z, p) : moonLand(p)), mare = moonLand.mare, turn = 6.2832 * h3(i, j, 211 + f), ct = Math.cos(turn), st = Math.sin(turn), wide = 1 + 0.6 * h3(i, j, 499 + f);
    for (let k = 0; k < 12; k++) {                    // twelve corners, each pushed in or out a little
      const w = ROCK_V[k], g = s * (0.74 + 0.52 * h3(i * 13 + k, j, 401 + f)), lx = w[0] * g * wide, lz = w[2] * g;
      v[k] = [x + lx * ct - lz * st, y + w[1] * g * 0.72 + 0.30 * s, z + lx * st + lz * ct];
    }
    for (const t of ROCK_F) {
      const a = v[t[0]], b = v[t[1]], d = v[t[2]], nn = norm(cross(sub(b, a), sub(d, a)));
      for (const q of [a, b, d]) out.push(q[0], q[1], q[2], nn[0], nn[1], nn[2], 0, 0, mare, 0, 1);
    }
  }
  if (!out.length) return;
  c.rocks = gl.createBuffer(); c.rockN = out.length / 11; c.rockS = 44;
  gl.bindBuffer(gl.ARRAY_BUFFER, c.rocks); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW);
}
// part: as buildGround's; and where part.ms is given the chunk's plants and its grass are spread too. A call that has
// taken so many milliseconds stops where it is (in the planting, between two of its spots; before the plants are
// written out for the GPU; before the grass) and hands the part back, to go on from there at the next call. A fast
// machine still builds a chunk in one call; a slow one builds it in several short ones.
function buildChunk(cx, cz, cells, part){
  cells = cells || N;
  if (part) { part.began = performance.now(); if (part.rest) return part.rest(); }
  const c = buildGround(planet, cx * CH, cz * CH, cells, part), cell = CH / cells;   // (cell: the ground's own cell; CELL and N stay the plants' grid)
  if (c && c === part) return part;                    // (its ground is not all built yet)
  if (!c) return { grid: null };
  const { hts, ds, who, was, W, x0, z0 } = c, alt = buildGround.alt, off = buildGround.off;
  c.hts = c.ds = c.who = c.was = buildGround.alt = buildGround.off = null;
  if (c.most <= 0.1) return c;
  const late = () => chunkLate(part);
  // (A coast, cut along its shore — see shoreCut: how high the cut ground stands over the sea at (fx, fz) of the way across the square whose first corner is k; -1 where it is not cut there.)
  const shown = k => Math.fround(shownD(ds[k], was[k])), cutAt = (k, fx, fz) => shoreUp(fx, fz, hts[k] - SEA, hts[k + 1] - SEA, hts[k + W] - SEA, hts[k + W + 1] - SEA, shown(k), shown(k + 1), shown(k + W), shown(k + W + 1), alt[k], alt[k + 1], alt[k + W], alt[k + W + 1]);
  // (…and the sods on such a square. A sod lies on its square's four corners in two flat halves, as the ground did (see GRASS_VS); and a corner in the sea is at the sea's level, so a half the shore crosses
  // would run out over the water, and over the ground as it is cut. So such a square has a sod for each of its halves that has land in it, the other half of each sunk out of sight. A half all ashore lies
  // as it did. A half the shore crosses is laid along the real ground's own fall: each of its corners at its true height, at as much height drawn to the metre as whichever of its corners ashore has least
  // (fall). That comes to the sea's level along the shore, where the cut ground does, and lies nowhere over it: no blade hangs over the water or the ground. fall: -1, a half all ashore; 9, a half all in the sea.
  // And every sod of the real land carries how far from the shore its four corners are (offQ: as the ground's corners have it, a number of 0 to 254 each, two to a number of the sod's), for the grass's own beach
  // and for its edge at the water: so on such a square the grass is as thick at a corner in the sea as on its land, and ends where the shore is and not across the square.)
  const fall = (ma, ha, mb, hb, mc, hc) => ma > 0 && mb > 0 && mc > 0 ? -1 : Math.min(ma > 0 ? (ha - SEA) / ma : 9, mb > 0 ? (hb - SEA) / mb : 9, mc > 0 ? (hc - SEA) / mc : 9), laid = (f, m) => SEA + Math.max(-8, f * m);
  const offQ = k => off ? Math.round(127 + 127 * Math.max(-1, Math.min(1, off[k] / SHORE_FAR))) : 254;
  // A spot on the ground as it is drawn: its height (returned), and at.d, at.isle and at.steep (rise over run) there.
  const at = (px, pz) => {
    const fx = (px - x0) / cell + 1, fz = (pz - z0) / cell + 1, ix = Math.min(W - 2, Math.floor(fx)), iz = Math.min(W - 2, Math.floor(fz)), tx = fx - ix, tz = fz - iz, k = iz * W + ix;
    const a = hts[k], b = hts[k + 1], cc = hts[k + W], dd = hts[k + W + 1], lower = tx + tz < 1;
    const gx = lower ? b - a : dd - cc, gz = lower ? cc - a : dd - b;
    at.d = (ds[k] * (1 - tx) + ds[k + 1] * tx) * (1 - tz) + (ds[k + W] * (1 - tx) + ds[k + W + 1] * tx) * tz;
    at.isle = who[tx < 0.5 ? (tz < 0.5 ? k : k + W) : (tz < 0.5 ? k + 1 : k + W + 1)];
    at.steep = at.isle && at.isle.real ? Math.hypot(lower ? was[k + 1] - was[k] : was[k + W + 1] - was[k + W], lower ? was[k + W] - was[k] : was[k + W + 1] - was[k + 1]) / cell : Math.hypot(gx, gz) / cell;   // (of the real land: as steep as it stood at EARTH_WAS, which is what the planting's tests were written for)
    if (c.cutN >= 0) { const up = cutAt(k, tx, tz); if (up !== -1) { if (SHORE.inland < 0 && up < SHORE_H) at.d = Math.min(at.d, 0); return SEA + up; } }   // (on the cut ground: and where that is drawn as water, it is the sea, in which nothing is planted)
    return lower ? a + gx * tx + gz * tz : dd - gx * (1 - tx) - gz * (1 - tz);
  };
  // what grows here, the same every time this chunk is built
  let s = (Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) | 0;
  const r = () => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
  // Its plants: each is planted as one of its kind's shapes (see MAKERS) — which, and a number of its own under
  // 0.94 (by which it is thinned far off: see PLANT_VS); where; how big; turned which way; how light or dark its
  // leaves; and one thing more (what colour its flowers are, or how much snow lies on it or under it).
  const grown = part ? [] : PLANTS;                    // (a part keeps its own: another chunk may be planted between its calls)
  grown.length = 0;
  // (a chunk grows one shape of each kind of plant, or two of a kind that has four: all its plants of a kind are then one or two calls to draw; its neighbours grow other shapes)
  const mine = {}, shapeOf = (name, n) => {
    let q = mine[name];
    if (!q) { let h = (Math.imul(cx, 0x27d4eb2d) ^ Math.imul(cz, 0x165667b1)) | 0; for (let i = 0; i < name.length; i++) h = (Math.imul(h, 31) + name.charCodeAt(i)) | 0; h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; q = mine[name] = [h % n, n > 3 ? (h % n + 1 + (h >>> 10) % (n - 1)) % n : -1]; }
    return q[1] >= 0 && r() < 0.5 ? q[1] : q[0];
  };
  const grow = (name, px, y, pz, size, more, turn) => { grown.push(libShape(name, shapeOf(name, MAKERS[name][0])) + 0.94 * r(), px, y, pz, size, turn === undefined ? r() * 6.2832 : turn, r(), more || 0); };
  const bush = (px, y, pz, petal, many, big) => grow(many > 30 ? "shrub34" : many > 22 ? "shrub26" : many > 12 ? "shrub18" : many ? "shrub9" : "shrub", px, y, pz, big, petal);
  const tree = (px, y, pz, size, petal, oak, snow) => grow(oak ? "oak" : petal >= 0 ? "domeF" : "dome", px, y, pz, size, oak ? snow || 0 : Math.max(petal, 0));   // (an oak: how much snow lies where it stands; the others: their flowers' colour)
  // (the real land: how far from the equator this chunk is, and so how high its trees climb and where its snow lies — as the ground's shader has them)
  onGlobe(planet, x0 + CH / 2, SEA, z0 + CH / 2, spot);
  const latS = Math.abs(spot[1]) / Math.hypot(spot[0], spot[1], spot[2]), timber = 3900 - 2900 * sstep(0.30, 0.93, latS), snowLine = 5200 - 5600 * sstep(0.45, 0.96, latS);
  const snowDays = window.earthLife && window.earthLife.snow, riverBy = window.earthLife && window.earthLife.river, lakeIn = window.earthLife && window.earthLife.lake, here = [0, 0, 0];
  const beach = (px, y, pz, tall) => { at(px + 0.15, pz); const gx = at.d; at(px, pz + 0.15); const gz = at.d; at(px, pz); grow("coconut", px, y, pz, tall, 0, Math.atan2(at.d - gz, at.d - gx) + r() - 0.5); };   // a palm leaning out over the water
  const warm = 1 - sstep(0.50, 0.58, latS), lea = LEA.p && LEA.x !== undefined && Math.abs(LEA.x - x0 - CH / 2) < CH / 2 + 1.5 && Math.abs(LEA.z - z0 - CH / 2) < CH / 2 + 1.5;   // (a warm chunk; and one a named meadow lies in or beside)
  if (lea && !LEA.sea && LEA.x > x0 + 0.2 && LEA.x < x0 + CH - 0.2 && LEA.z > z0 + 0.2 && LEA.z < z0 + CH - 0.2) {   // which way the nearest sea lies from the meadow's middle
    at(LEA.x + 0.15, LEA.z); const dx = at.d; at(LEA.x - 0.15, LEA.z); const gx = dx - at.d; at(LEA.x, LEA.z + 0.15); const dz = at.d; at(LEA.x, LEA.z - 0.15); const gz = dz - at.d, g = Math.hypot(gx, gz);
    if (g > 1e-4) LEA.sea = [-gx / g, -gz / g];
  }
  const sea = lea ? LEA.sea : null;
  if (sea && warm > 0.5) for (let k = 0; k < 11; k++) {   // palms beside the ship: more on one side than the other
    const h = n => { const v = Math.sin(k * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); }, to = (k < 8 ? 1 : -1) * (0.5 + 0.5 * h(1)), on = -0.15 + 0.7 * h(2), px = LEA.x + sea[0] * on - sea[1] * to, pz = LEA.z + sea[1] * on + sea[0] * to;
    if (px < x0 || px >= x0 + CH || pz < z0 || pz >= z0 + CH) continue;
    const y = at(px, pz); if (!at.isle || !at.isle.real || at.d < 0.10 || at.steep > 0.5 || y - SEA > 220 * EARTH_UP) continue;
    grow("coconut", px, y, pz, 1.2 + 0.5 * h(3));   // (tall palms only: a fan palm's fronds sit at the camera's height)
  }
  let sown = 0;                                        // (how many of its 640 spots have been tried)
  const sow = () => { for (let k = sown; k < 640; k++) {
    if (k > sown && !(k & 15) && late()) { sown = k; return false; }
    const px = x0 + r() * CH, pz = z0 + r() * CH, pick = r(), keep = r(), y = at(px, pz), d = at.d, isle = at.isle, steep = at.steep, up = y - SEA;
    if (d < 0.10 || !isle) continue;
    const off = lea ? Math.hypot(px - LEA.x, pz - LEA.z) : 9;
    if (off < 0.45) continue;                          // (a named meadow is a clearing)
    let lane = off < 1.1;                              // …and no tree stands where the camera can be, or between it and the sea: a lane through the meadow, wider behind the ship (all round it, until the way to the sea is known)
    if (sea && off < 9) { const on = (px - LEA.x) * sea[0] + (pz - LEA.z) * sea[1], to = Math.abs((pz - LEA.z) * sea[0] - (px - LEA.x) * sea[1]); lane = on > -1.6 && to < 0.5 + 0.45 * Math.max(-on, 0); }
    const kind = isle.kind, stone = isle.growth[3] ? "rock1" : "rock0", drift = vn(px * 0.45 + 9 + isle.seed, pz * 0.45 + 4);   // what grows in drifts and groves, each a mix of its own
    if (isle.real) {                                   // The real land: what grows there in life, as thick as the real place is green.
      const m = up / EARTH_UP, rock = () => grow(stone, px, y, pz, 0.04 + 0.09 * r());
      onGlobe(planet, px, SEA, pz, here);
      let snowy = sstep(snowLine - 400, snowLine + 500, m);
      if (snowDays) {                                  // (where the real snow's picture has come: as the ground's shader has it, see realShade)
        const days = snowDays(here[0], here[1], -here[2]), ls = Math.abs(here[1]) / Math.hypot(here[0], here[1], here[2]);
        if (days >= 0) { const ln = 5200 - 4200 * sstep(0.30, 0.90, ls) + 2400 * (1 - sstep(0.25, 0.75, days)) * sstep(0.15, 0.45, ls); snowy = Math.max(sstep(ln - 400, ln + 500, m), sstep(0.30, 0.60, days)); }
      }
      if (riverBy || lakeIn) {                         // (nothing is planted in a river, or within a tenth of a cell of its bank, or in a lake: where the rivers' and the lakes' pictures have come)
        if ((riverBy && riverBy(here[0], here[1], -here[2]) < 0.1) || (lakeIn && lakeIn(here[0], here[1], -here[2]) > 0)) continue;
      }
      if (steep > 0.75) { if (keep < 0.08 && steep < 2.2) rock(); continue; }                       // too steep for anything but stones
      if (kind === FELL || kind === WASTE) { if (keep < (kind === FELL ? 0.035 : 0.014)) rock(); else if (kind === FELL && keep < 0.05 && snowy < 0.5) bush(px, y, pz, 4, 0, 0.6); continue; }   // tundra and desert: stones, and a little dwarf growth
      if (m > timber + 600 * (pick - 0.5)) { if (keep < 0.04) rock(); continue; }                   // above the trees
      const thick = sstep(0.25, 0.70, terra.earth.green(here[0], here[1], -here[2]));
      const coast = warm * (1 - sstep(120, 220, m)) * (1 - sstep(0.6, 1.3, d)), cold = 1 - warm * (1 - sstep(1200, 2000, m)), coin = vn(px * 7.3 + 5, pz * 7.3 + 1), open = lane;   // a warm low coast; where northern trees grow; a number of the spot's own; in a meadow's lane: no tree
      const palm = () => { if (off > 1.6 && vn(px * 3.1 + 17, pz * 3.1 + 3) < 0.45) grow("fan", px, y, pz, 0.8 + 0.5 * pick); else grow("coconut", px, y, pz, 1.1 + 0.6 * pick); };
      // Cluster trees in stands of different ages. Thin the edges, let light
      // into clearings and keep the camera lane free in every forest type.
      const grove = kind <= PLAINS ? groveAt(here) : 0;
      const vigour = 0.83 + 0.28 * grove + 0.16 * thick - 0.12 * sstep(0.30, 0.70, steep);
      if (kind === RAINFOREST) {                       // a closed canopy of wide domes, a second storey under it, palms standing through — and palms along the shore
        if (open) continue;
        const canopy = (0.24 + 0.25 * thick) * (0.68 + 0.46 * grove);
        if (m < 12 && keep < 0.20) beach(px, y, pz, 1);
        else if (keep < canopy) tree(px, y, pz, Math.min(1.95, (1.05 + 0.70 * r()) * vigour), pick < 0.055 ? 0 : -1);
        else if (keep < canopy + 0.072) grow("banana", px, y, pz, 0.7 + 0.45 * pick);
        else if (keep < canopy + 0.115) grow("fan", px, y, pz, 0.85 + 0.45 * pick);
        else if (keep < canopy + 0.14 && steep < 0.4) grow("coconut", px, y, pz, 1.3 + 0.5 * pick);
        else if (keep < canopy + 0.18) tree(px, y, pz, 0.52 + 0.31 * pick, 4);
      } else if (kind === TAIGA) {
        // Vary the age of neighbouring trees. Each root passes the river,
        // lake and slope tests above, including saplings by the shore.
        if (!open && keep < (0.29 + 0.67 * thick) * (0.42 + 0.73 * grove)) {
          const size = (0.66 + 0.64 * r()) * vigour;
          if (coin < 0.3 * coast) palm();
          else if (coin < coast) tree(px, y, pz, size, -1, true, 0);
          else if (pick < 0.08 + 0.11 * (1 - grove)) grow("birch", px, y, pz, size, snowy);
          else grow(drift > 0.58 ? "larch" : "spruce", px, y, pz, size, snowy);
        } else if (keep > 0.985) rock();
      } else if (kind === WOODS) {
        const canopy = (0.12 + 0.34 * thick) * (0.40 + 0.95 * grove);
        if (!open && keep < canopy) {
          const size = (0.78 + 0.68 * r()) * vigour;
          if (coin < 0.30 * coast) palm();
          else if (pick < (0.08 + 0.37 * sstep(0.60, 0.78, latS)) * cold) grow("spruce", px, y, pz, size, 0.8 * snowy);
          else if (pick > 0.90 - 0.18 * sstep(0.50, 0.70, latS) && cold > 0.5) grow("birch", px, y, pz, size, snowy);
          else tree(px, y, pz, size, -1, true, snowy);
        } else if (keep >= canopy && keep < canopy + 0.08) bush(px, y, pz, 4, 0, 0.65 + 0.6 * pick);
      } else if (kind === VELD) {
        const shade = (0.025 + 0.06 * thick) * (0.48 + grove);
        if (!open && keep < shade) { if (coin < 0.6 * coast) palm(); else grow("thorn", px, y, pz, 0.68 + 0.68 * pick); }
        else if (keep >= shade && keep < shade + 0.035) bush(px, y, pz, 4, 0, 0.9);
      } else if (kind === PLAINS) {
        const copse = sstep(0.65, 0.92, 0.72 * grove + 0.28 * drift);
        if (!open && keep < 0.012 + 0.02 * coast + copse * (0.12 + 0.19 * thick)) {
          const size = (0.65 + 0.62 * r()) * vigour;
          if (coin < 0.7 * coast) palm();
          else if (latS > 0.74) grow("spruce", px, y, pz, size, 0.8 * snowy);
          else if (latS > 0.60 && pick > 0.6) grow("birch", px, y, pz, size, snowy);
          else tree(px, y, pz, size, -1, true, snowy);
        } else if (keep > 0.975) bush(px, y, pz, 4, 0, 0.9);
      } else if (kind === BUSH) {                      // dry scrub: low bushes, stones, the odd thorn tree
        if (keep < 0.07) bush(px, y, pz, 4, 0, 0.7 + 0.6 * r()); else if (keep < 0.09) rock(); else if (keep < 0.097 && latS < 0.5) grow("thorn", px, y, pz, 1);
      }
      continue;
    }
    if (steep > 0.75 || kind === SKERRY) { if (keep < (kind === SKERRY ? 0.5 : 0.10) && steep < 2.2) grow(stone, px, y, pz, 0.05 + 0.07 * r()); continue; }   // too steep for anything but stones
    if (kind === BAR) { if (keep < 0.012) beach(px, y, pz, 0.8); }
    else if (kind === CAY) {                           // sand and palms, and little else
      if (keep < 0.10) { if (d < 0.5) beach(px, y, pz, 1); else grow("coconut", px, y, pz, 0.8 + 0.5 * r()); }
      else if (keep < 0.125 && d > 0.5) bush(px, y, pz, 4, 9, 1);
    } else if (d < 0.45 && up < 0.12) {                // the back of the beach
      if (keep < (kind === MEADOW || kind === HIGHLAND ? 0.07 : kind === VOLCANO ? 0.05 : 0.20)) beach(px, y, pz, 1);
      else if (keep > 0.97 && isle.growth[3]) grow(stone, px, y, pz, 0.06 + 0.08 * r());
    } else if (kind === MEADOW) {                      // open rough, in flower here and there, with a lone tree
      if (keep < 0.035) bush(px, y, pz, Math.floor(pick * 5), 9, 1);
      else if (keep < 0.043) tree(px, y, pz, 1.2, -1);
      else if (keep < 0.050) grow("coconut", px, y, pz, 1);
    } else if (kind === JUNGLE || (kind === GREAT && up < 1.0) || (kind === KARST)) {   // a closed canopy of wide domes, a second storey under it, palms standing through
      const thin = kind === GREAT ? 0.75 : 1;
      if (keep < 0.34 * thin) tree(px, y, pz, 0.9 + 0.9 * r(), pick < 0.08 ? 0 : -1);
      else if (keep < 0.42 * thin) grow("banana", px, y, pz, 1);
      else if (keep < 0.47 * thin) grow("fan", px, y, pz, 1);
      else if (keep < 0.50 * thin && steep < 0.4) grow("coconut", px, y, pz, 1.5);
      else if (keep < 0.53 * thin) tree(px, y, pz, 0.6, 4);
    } else if (kind === GREAT) {                       // above the forest: thinning woods, then open slopes with stones on them, then bare rock
      if (up < 2.0) { if (keep < 0.10) tree(px, y, pz, 0.7 + 0.5 * r(), pick < 0.15 ? 0 : -1); else if (keep < 0.14) bush(px, y, pz, Math.floor(pick * 5), 9, 1.2); else if (keep < 0.17) grow(stone, px, y, pz, 0.06 + 0.10 * r()); }
      else if (keep < 0.07) grow(stone, px, y, pz, 0.06 + 0.12 * r());
    } else if (kind === VOLCANO) {                     // black sand and basalt: trees in red flower low down, ferns, and stones everywhere
      if (up < 0.55) { if (keep < 0.09) tree(px, y, pz, 0.6 + 0.5 * r(), 0); else if (keep < 0.15) grow("banana", px, y, pz, 1); else if (keep < 0.21) grow(stone, px, y, pz, 0.05 + 0.09 * r()); }
      else if (keep < 0.10) grow(stone, px, y, pz, 0.05 + 0.12 * r());
    } else if (kind === HIGHLAND) {                    // a tableland of rough, with stones and the odd tree
      if (keep < 0.030) bush(px, y, pz, Math.floor(pick * 5), 9, 1);
      else if (keep < 0.042) tree(px, y, pz, 1.1, -1);
      else if (keep < 0.075) grow(stone, px, y, pz, 0.05 + 0.10 * r());
    } else if (kind === BLOOM) {                       // thickets in flower, one colour to a drift, under plumeria
      const petal = Math.floor(drift * 9.99) % 4;
      if (keep < 0.46) bush(px, y, pz, petal, pick < 0.6 ? 34 : 18, 1.3 + 1.0 * r());
      else if (keep < 0.51) tree(px, y, pz, 0.6, 4);
      else if (keep < 0.54) grow("banana", px, y, pz, 1);
      else if (keep < 0.555) grow("coconut", px, y, pz, 1);
    } else {                                           // groves, with open rough between them
      if (vn(px * 0.8 + 50, pz * 0.8) < 0.44) { if (keep < 0.05) bush(px, y, pz, Math.floor(pick * 5), 9, 1); else if (keep > 0.99) grow("coconut", px, y, pz, 1); continue; }
      if (keep > 0.34) continue;
      if (drift < 0.36) { if (pick < 0.5) grow("coconut", px, y, pz, 1); else if (pick < 0.75) grow("banana", px, y, pz, 1); else bush(px, y, pz, pick < 0.9 ? 0 : 1, 9, 1); }
      else if (drift < 0.62) { if (pick < 0.42) grow("fan", px, y, pz, 1); else if (pick < 0.76) bush(px, y, pz, pick < 0.6 ? 2 : 3, 26, 1); else grow("coconut", px, y, pz, 1); }
      else { if (pick < 0.40) tree(px, y, pz, 1, -1); else if (pick < 0.62) grow("banana", px, y, pz, 1); else if (pick < 0.80) bush(px, y, pz, pick < 0.7 ? 0 : 4, 9, 1); else grow("fan", px, y, pz, 1); }
    }
  } return true; };
  // One instance per plant. Sorted by shape, then by the block where it stands, so the plain
  // shape can draw the whole range and the detail can draw just the blocks near the eye.
  const pack = () => {
  if (grown !== PLANTS) { PLANTS.length = 0; for (let i = 0; i < grown.length; i++) PLANTS.push(grown[i]); }
  const many = Math.min(PLANTS.length / 8, PLANT_CAP);
  if (many) {
    PLANT_ORDER.length = many; for (let i = 0; i < many; i++) PLANT_ORDER[i] = i;
    const blockOf = q => Math.min(7, Math.floor(PLANTS[q + 1] - x0)) + 8 * Math.min(7, Math.floor(PLANTS[q + 3] - z0));
    PLANT_ORDER.sort((i, j) => Math.floor(PLANTS[i * 8]) - Math.floor(PLANTS[j * 8]) || blockOf(i * 8) - blockOf(j * 8) || PLANTS[i * 8] - PLANTS[j * 8]);
    const shapes = [], blocks = [], mid = [0, 0, 0];
    let n = 0;
    const write = q => { PLANT_BUF[n++] = PLANTS[q + 1]; PLANT_BUF[n++] = PLANTS[q + 2]; PLANT_BUF[n++] = PLANTS[q + 3]; PLANT_BUF[n++] = PLANTS[q + 4]; PLANT_BUF[n++] = PLANTS[q + 5]; PLANT_BUF[n++] = PLANTS[q + 6]; PLANT_BUF[n++] = PLANTS[q + 7]; PLANT_BUF[n++] = PLANTS[q] % 1; };
    for (let i = 0; i < many; i++) {
      const q = PLANT_ORDER[i] * 8, shape = Math.floor(PLANTS[q]), block = blockOf(q), k = blocks.length - 7;
      if (!shapes.length || shapes[shapes.length - 3] !== shape) shapes.push(shape, i, 0);
      shapes[shapes.length - 1]++;
      if (k < 0 || blocks[k] !== shape || blocks[k + 1] !== block) blocks.push(shape, block, i, 0, 0, 0, 0);
      const g = blocks.length - 7; blocks[g + 3]++; blocks[g + 5] += PLANTS[q + 2];
      // One extra scalar per root, after the instance records, for the
      // canopy shadow pass. Reuse the same GPU buffer and lifetime.
      if (MATERIALS) PLANT_BUF[many * 8 + i] = Math.min(0.43, LIB.forms[shape * 4] * PLANTS[q + 4]);
      write(q);
    }
    for (let g = 0; g < blocks.length; g += 7) { onGlobe(planet, x0 + blocks[g + 1] % 8 + 0.5, blocks[g + 5] / blocks[g + 3], z0 + Math.floor(blocks[g + 1] / 8) + 0.5, mid); blocks[g + 4] = mid[0]; blocks[g + 5] = mid[1]; blocks[g + 6] = mid[2]; }   // (the middle of the block, at its plants' height)
    let vlo = 1e9, vhi = -1e9; for (let i = 0; i < many; i++) { const h = PLANTS[i * 8 + 2]; if (h < vlo) vlo = h; if (h > vhi) vhi = h; }
    c.vegMid = onGlobe(planet, x0 + CH / 2, (vlo + vhi) / 2, z0 + CH / 2, [0, 0, 0]); c.vegRad = Math.hypot(0.71 * CH, (vhi - vlo) / 2) + 1.0;   // (the ball its plants are within: for the frame test)
    c.vegN = many; c.shapes = shapes; c.blocks = blocks;
    c.veg = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, c.veg); gl.bufferData(gl.ARRAY_BUFFER, PLANT_BUF.subarray(0, many * (MATERIALS ? 9 : 8)), gl.STATIC_DRAW);
  }
  };
  // Grass: for each cell of the ground (the ground's own cells, so that every blade stands on the ground as it is
  // drawn) that grows any, its corner, its four heights, how thickly grass stands at each of its four corners (0..1:
  // none on the beach, on rock, in a lake; thin under a canopy), and what kind it is. The cells are written in
  // sixty-four blocks, a unit a side, each of which is drawn with as much of the sod as its own distance calls for —
  // in an order that keeps every two-by-two of them together (c.sodGroups), which far enough off are drawn as one.
  const turf = () => {
    const V = cells + 1, thickAt = new Float32Array(V * V), lakeAt = new Float32Array(V * V).fill(-1), lp = [0, 0, 0], snowed = new Uint8Array(V * V);
    const lakeOf = (i, j) => {                          // how much of a lake the land cover says a corner of the real ground is, as the ground's shader is given it (asked only round water)
      const v = j * V + i; if (lakeAt[v] >= 0) return lakeAt[v];
      let l = 0;
      if (hts[(j + 1) * W + i + 1] > SEA) { onGlobe(planet, x0 + i * cell, SEA, z0 + j * cell, lp); terra.earth.cover(lp[0], lp[1], -lp[2]); l = terra.earth.weights[0]; }
      return lakeAt[v] = l;
    };
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const k = (j + 1) * W + i + 1, isle = who[k];
      if (!isle) continue;
      const d = ds[k], up = hts[k] - SEA, steep = Math.hypot(hts[k + 1] - hts[k - 1], hts[k + W] - hts[k - W]) / (2 * cell), kind = isle.kind;
      let t;
      const stoodSteep = isle.real ? Math.hypot(was[k + 1] - was[k - 1], was[k + W] - was[k - W]) / (2 * cell) : steep;   // (of the real land: the slope it had at EARTH_WAS, and below the height: the same faces bare, the same strip bare at the water)
      if (isle.real) t = SWARD_REAL[kind - RAINFOREST] * (1 - sstep(0.45, 0.80, stoodSteep)) * sstep(0.0003, 0.0012, was[k]);
      else if (isle.growth[0] > 2 || kind === SKERRY) t = 0;
      else t = (kind === JUNGLE || kind === KARST || kind === VOLCANO || kind === GREAT ? 0.34 : 1) * Math.max(sstep(isle.growth[0] + 0.02, isle.growth[0] + 0.16, d), sstep(0.09, 0.13, up))
             * sstep(0.12, 0.22, d) * (1 - sstep(0.60, 0.90, steep)) * (1 - sstep(2.2, 2.5, up)) * (kind === VOLCANO ? 1 - sstep(0.5, 0.7, up) : 1);
      if (isle.real && t > 0 && snowDays && stoodSteep < 0.5) { onGlobe(planet, x0 + i * cell, SEA, z0 + j * cell, lp); if (snowDays(lp[0], lp[1], -lp[2]) >= 0.90) snowed[j * V + i] = 1; }   // (certainly under snow: the ground's shader has it lying wherever the picture's days, less the most its ragged edge takes off, pass 0.60: from 0.83)
      thickAt[j * V + i] = t;
    }
    const per = cells / 8, blocks = [], groups = [], mid = [0, 0, 0], ea = [0, 0, 0], eb = [0, 0, 0], third = per * cell / 3;
    let n = 0;
    for (let b = 0; b < 64; b++) {
      const i0 = ((b & 1) | ((b >> 1) & 2) | ((b >> 2) & 4)) * per, j0 = (((b >> 1) & 1) | ((b >> 2) & 2) | ((b >> 3) & 4)) * per, first = n / 16;   // (block b: its bits are its place along the map's two axes, turn about)
      let lo = 1e9, hi = -1e9, most = 0;
      for (let j = j0; j < j0 + per; j++) for (let i = i0; i < i0 + per; i++) {
        const v = j * V + i; let t00 = thickAt[v], t10 = thickAt[v + 1], t01 = thickAt[v + V], t11 = thickAt[v + V + 1];
        if (t00 + t10 + t01 + t11 <= 0 || n + 16 > SODS.length) continue;
        if (snowed[v] && snowed[v + 1] && snowed[v + V] && snowed[v + V + 1]) continue;   // (snow at all four corners: no blade would stand)
        const k = (j + 1) * W + i + 1, isle = who[k] || who[k + 1] || who[k + W] || who[k + W + 1], h00 = hts[k], h10 = hts[k + 1], h01 = hts[k + W], h11 = hts[k + W + 1];
        let halves = 1, fl = -1, fu = -1, m00 = 0, m10 = 0, m01 = 0, m11 = 0;
        if (c.cutN >= 0) { m00 = alt[k]; m10 = alt[k + 1]; m01 = alt[k + W]; m11 = alt[k + W + 1]; if (m00 < 0 || m10 < 0 || m01 < 0 || m11 < 0) { halves = 2; fl = fall(m00, h00, m10, h10, m01, h01); fu = fall(m11, h11, m01, h01, m10, h10); const top = Math.max(m00 < 0 ? 0 : t00, m10 < 0 ? 0 : t10, m01 < 0 ? 0 : t01, m11 < 0 ? 0 : t11); if (m00 < 0) t00 = top; if (m10 < 0) t10 = top; if (m01 < 0) t01 = top; if (m11 < 0) t11 = top; } }   // (a square cut along the shore: a sod for each half — see fall)
        if (isle.real && !(who[k] && who[k + 1] && who[k + W] && who[k + W + 1])) {   // water at a corner, it may be: a lake the land cover tells of
          const l00 = lakeOf(i, j), l10 = lakeOf(i + 1, j), l01 = lakeOf(i, j + 1), l11 = lakeOf(i + 1, j + 1);
          if (Math.max(l00, l10, l01, l11) > 0.05) {     // the cell's grass at its thickest, less by the lake at each corner: under nothing from where the ground's lake passes 0.42 (it draws water from 0.45), and the shader has no blade there
            const T = Math.max(t00, t10, t01, t11), by = (t, l) => t > 0 || l >= 0.3 ? T * Math.min(1, (0.42 - l) / 0.12) : 0;
            t00 = by(t00, l00); t10 = by(t10, l10); t01 = by(t01, l01); t11 = by(t11, l11);
          }
        }
        for (let half = 0; half < halves; half++) {
        let s00 = h00, s10 = h10, s01 = h01, s11 = h11;
        if (halves > 1) { const f = half ? fu : fl; if (f > 8 || n + 16 > SODS.length) continue; if (half) s00 = SEA - 8; else s11 = SEA - 8; if (f >= 0) { if (half) s11 = laid(f, m11); else s00 = laid(f, m00); s10 = laid(f, m10); s01 = laid(f, m01); } }
        SODS[n++] = x0 + i * cell; SODS[n++] = z0 + j * cell; SODS[n++] = cell; SODS[n++] = isle.real ? Math.min(Math.max((was[k] + was[k + 1] + was[k + W] + was[k + W + 1]) / Math.max(h00 + h10 + h01 + h11 - 4 * SEA, 1e-6), 1), Math.max(EARTH_WAS / EARTH_TALL, 1)) : 0;   // (the real land's: how many times taller it stood at EARTH_WAS — 1 or more; 0: an island's)
        SODS[n++] = s00; SODS[n++] = s10; SODS[n++] = s01; SODS[n++] = s11;
        SODS[n++] = t00; SODS[n++] = t10; SODS[n++] = t01; SODS[n++] = t11;
        SODS[n++] = isle.real ? SWARD_TALL[isle.kind - RAINFOREST] : 1; SODS[n++] = isle.real ? SWARD_SEED[isle.kind - RAINFOREST] : 0.13; if (isle.real) { SODS[n++] = offQ(k) + 256 * offQ(k + 1); SODS[n++] = offQ(k + W) + 256 * offQ(k + W + 1); } else { SODS[n++] = isle.growth[1]; SODS[n++] = (ds[k] + ds[k + 1] + ds[k + W] + ds[k + W + 1]) / 4 - isle.growth[0]; }
        }
        lo = Math.min(lo, h00, h10, h01, h11); hi = Math.max(hi, h00, h10, h01, h11); most = Math.max(most, t00, t10, t01, t11);
      }
      if (n / 16 > first) {                              // (the block: where its cells begin, how many; its middle on the globe and how far it reaches from there; how thick its thickest grass; a third of its width along the map's two axes, on the globe; how far a ninth of it reaches from its own middle)
        const bx = x0 + (i0 + per / 2) * cell, by = (lo + hi) / 2, bz = z0 + (j0 + per / 2) * cell;
        onGlobe(planet, bx, by, bz, mid); onGlobe(planet, bx + third, by, bz, ea); onGlobe(planet, bx, by, bz + third, eb);
        blocks.push(first, n / 16 - first, mid[0], mid[1], mid[2], Math.hypot(1.42 * per * cell / 2, (hi - lo) / 2) + 0.1, Math.min(1, most), ea[0] - mid[0], ea[1] - mid[1], ea[2] - mid[2], eb[0] - mid[0], eb[1] - mid[1], eb[2] - mid[2], 0.7072 * third + (hi - lo) / 2 + 0.06);
      } else blocks.push(first, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      if (b % 4 === 0) groups.push(first, 0, 0, 0, 0, 0, 0, 1e9, -1e9, x0 + (i0 + per) * cell, z0 + (j0 + per) * cell);   // (its two-by-two: where its cells begin, how many; its middle and reach, its thickest grass — and, while it is being made, its lowest and highest ground and the middle of its square)
      const g = groups.length - 11;
      if (n / 16 > first) { groups[g + 1] += n / 16 - first; groups[g + 6] = Math.max(groups[g + 6], Math.min(1, most)); groups[g + 7] = Math.min(groups[g + 7], lo); groups[g + 8] = Math.max(groups[g + 8], hi); }
      if (b % 4 === 3 && groups[g + 1]) { onGlobe(planet, groups[g + 9], (groups[g + 7] + groups[g + 8]) / 2, groups[g + 10], mid); groups[g + 2] = mid[0]; groups[g + 3] = mid[1]; groups[g + 4] = mid[2]; groups[g + 5] = Math.hypot(1.42 * per * cell, (groups[g + 8] - groups[g + 7]) / 2) + 0.1; }
    }
    if (n) { c.grassN = n / 16; c.sods = blocks; c.sodGroups = groups; c.rank = (CELL / cell) * (CELL / cell); c.grass = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, c.grass); gl.bufferData(gl.ARRAY_BUFFER, SODS.subarray(0, n), gl.STATIC_DRAW); }
  };
  // The planting, the writing and the grass in turn: a part with a time to keep to stops between them, or in the planting.
  let stage = 0;
  const rest = () => {
    if (stage === 0) { if (!sow()) return part; stage = 1; if (late()) return part; }
    if (stage === 1) { pack(); stage = 2; if (late()) return part; }
    turf();
    if (part) part.rest = part.made = null;
    return c;
  };
  if (part) { part.rest = rest; part.made = c; }       // (made: the chunk so far, whose buffers are let go if it is given up: see tendLand)
  return late() ? part : rest();
}
// Every chunk of every map: the planet's, and the moon's. far: its bare ground, once built (null: open sea);
// near: its ground with everything on it, while the camera is close. mid: its middle, from its world's centre.
const pieces = [];
for (const b of [planet, moon]) for (let f = 0; f < 6; f++) for (let j = 0; j < 2 * b.half / CH; j++) for (let i = 0; i < 2 * b.half / CH; i++) {
  const x0 = faceX(f) - b.half + i * CH, z0 = -b.half + j * CH;
  pieces.push({ b, f, x0, z0, mid: onGlobe(b, x0 + CH / 2, SEA, z0 + CH / 2, [0, 0, 0]), far: undefined, near: null, d: 0 });
}
const earthPieces = pieces.filter(p => p.b === planet), moonPieces = pieces.filter(p => p.b === moon);
let coarseMade = 0, moonOrder = null, moonAt = 0;   // (how many of the Moon's chunks have their coarse ground — p.coarse: see buildCoarse)
// One of the other planets' chunks (see /planets.js: b.ch is the width of one, a whole number of them to a face).
// They are made when the camera comes into the planet's sphere with its real ground in, and let go when it leaves.
function piecesOf(b){
  const out = [], n = Math.round(2 * b.half / b.ch);
  for (let f = 0; f < 6; f++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x0 = faceX(f) - b.half + i * b.ch, z0 = -b.half + j * b.ch;
    out.push({ b, f, x0, z0, mid: onGlobe(b, x0 + b.ch / 2, SEA, z0 + b.ch / 2, [0, 0, 0]), far: undefined, near: null, d: 0 });
  }
  return out;
}
function leaveLand(b){
  for (const p of b.pieces) { if (p.far) gl.deleteBuffer(p.far.grid); if (p.near) gl.deleteBuffer(p.near.grid); p.far = undefined; p.near = null; }
  const gone = p => p.b !== b;
  for (let i = pieces.length - 1; i >= 0; i--) if (pieces[i].b === b) pieces.splice(i, 1);
  nearQueue = nearQueue.filter(gone); farOrder = farOrder.slice(farAt).filter(gone); farAt = 0;
  b.pieces = null; b.todo = 0; b.rise = 0;
}
let landAt = null;                                    // the one of the other planets whose ground the camera is at, if any
let stationAsked = false;                             // the space station (/earth-iss.js): sent for once, a second after the game has begun (so that T finds it from the first)
function tendPlanets(){
  landAt = null;
  if (!stationAsked && !loading && s.t > 1 && window.planetsFx.station) { stationAsked = true; window.planetsFx.station(planet); }
  for (const b of window.planetsFx.late.splice(0)) { b.move(s.t); PLANETS.push(b); WORLDS.push(b); OTHERS.push(b); HAILS.push(b); if (AT_PLANET === b.name) atPlanet(); }   // (worlds that come late: Mars's moons, with Mars's data)
  for (const b of PLANETS) {
    if (!b.land || b.ghost) continue;               // (b.ghost: the space station has no ground to build or to let go)
    const e = b.eye = into(b, sub(camPos, b.pos)), far = len(e);
    if (b.terra && !b.solid && len(sub(s.pos, b.pos)) > b.R + b.top + 1.5) b.solid = true;   // (its real ground has come: it takes the smooth ball's place — but never under a ship that is down among where its hills will be)
    const from = b.sight ? b.R + b.sight[1] : b.reach[1];                // (how near the camera must be for its ground to be built: one seen only under its cloud, not before the camera is nearly in it)
    if (b.solid && !b.pieces && far < from) { b.pieces = piecesOf(b); for (const p of b.pieces) pieces.push(p); b.todo = b.pieces.length; b.fresh = !!b.sight; nearAge = 45; }
    else if (b.pieces && far > (b.sight ? from + 8 : from * 1.25)) leaveLand(b);
    if (b.pieces) { if (!landAt || far < len(landAt.eye)) landAt = b; if (!b.todo && b.rise < 1) b.rise = Math.min(1, b.rise + 1 / 60); }
  }
}
// Keep the ground built. The bare ground of the whole system is built once, a few chunks a frame, nearest the
// camera first, and kept; close to the camera the ground is built again with everything on it, one chunk a frame,
// and let go when the camera has left.
const CHUNK_MS = 2, FAR_MS = 1.5;                    // live terrain budget in ms, for a near chunk or a batch of bare ground
const NEAR_REACH = 26, FAR_REACH = 72;                // (the real Earth is all ground or shallows: its bare ground is built only this near the camera, and let go further off — beyond, the sea's shader paints the land from the chart)
let farOrder = [], farAt = 0, nearQueue = [], nearFrom = null, nearAge = 0;
let camE = [0, 0, 0];                                 // the camera, from the planet's centre, in the planet's own axes
let camIn = [0, 0, 0];                                // the camera, from the moon's centre, in the moon's own axes
const awayOf = p => { const c = p.b === moon ? camIn : p.b === planet ? camE : p.b.eye; return Math.hypot(p.mid[0] - c[0], p.mid[1] - c[1], p.mid[2] - c[2]); };   // (p.b.eye: one of the other planets — see tendPlanets)
// Whether a piece of the Earth's map holds any of the islands' finer ground (terrain.earth.patches: see /terrain.js):
// found once for each piece, by asking the heights at a grid of places over it (finer than the smallest patch) and
// seeing whether any falls in a patch. Such a piece's ground is built twice as fine each way — near, 80 cells a side
// for 40, a point every 0.1 units, about what the patches themselves hold; further off, 32 for 16 — so that an
// island is drawn as what the ship can hit.
const fineP = [0, 0, 0];
function fineHere(p){
  if (p.fine !== undefined) return p.fine;
  if (p.b !== planet || real !== 1 || !terra.earth.patches || !terra.earth.patches.length) return p.fine = false;
  for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) {
    onGlobe(planet, p.x0 + i * CH / 8, SEA, p.z0 + j * CH / 8, fineP);
    terra.earth.height(fineP[0], fineP[1], -fineP[2]);
    if (terra.earth.hit) return p.fine = true;
  }
  return p.fine = false;
}
// Whether the ground drawn at a place of the Earth's maps (x as inMap leaves it) is the finer kind now: true only while
// that piece's finer chunk is whole and is what is drawn there. Its corners are at whole multiples of CELL / 2 from the
// piece's corner, and each of its squares is cut as quads() cuts every other (for what stands the ship on the drawn ground).
const PIECES_SIDE = 2 * planet.half / CH;
function fineMeshAt(x, z){
  const f = clamp(Math.floor(x / PITCH + 3), 0, 5), i = clamp(Math.floor((x - faceX(f) + planet.half) / CH), 0, PIECES_SIDE - 1), j = clamp(Math.floor((z + planet.half) / CH), 0, PIECES_SIDE - 1);
  const p = pieces[(f * PIECES_SIDE + j) * PIECES_SIDE + i];
  return !!(p && p.b === planet && p.near && p.near.grid && p.near.n === 2 * N);
}
function tendLand(busy){                              // busy: this frame has had its share of work already
  tendLand.rich = busy;                                // (whether this frame has built ground with everything on it: see tendFine)
  if (!real) return;                                   // (nothing is built until it is known what the worlds' ground is)
  camIn = into(moon, sub(camPos, moon.pos)); camE = into(planet, camPos);
  if (PLANETS.length) tendPlanets();
  const camL = landAt ? landAt.eye : camE;             // (at one of the other planets, it is by the camera's move over that planet's ground that what to build is looked for again)
  const due = !nearFrom || nearAge >= 45 || Math.hypot(camL[0] - nearFrom[0], camL[1] - nearFrom[1], camL[2] - nearFrom[2]) > 2;   // (the frame that looks round for what to build next builds nothing rich itself)
  if (nearQueue.length && !busy && !due) {
    const p = nearQueue[0];
    if (p.near) nearQueue.shift();
    else {
      // Leave the coarse mesh in place until all rows, normals and scenery are ready.
      busy = tendLand.rich = true;
      const fine = fineHere(p), part = p.brew || (p.brew = { rows: fine ? N / 2 + 1 : N + 3 });
      part.ms = loading || placing ? 0 : CHUNK_MS;
      part.began = performance.now();
      const c = p.b === planet ? buildChunk(p.x0 / CH, p.z0 / CH, fine ? 2 * N : N, part) : buildGround(p.b, p.x0, p.z0, N, part);
      if (c !== part) {
        p.brew = null; p.near = c; nearQueue.shift();
        if (c) {
          if (p.b === moon) buildRocks(c, p.f);
          if (c.cover) chartDue.push(p);
          c.hts = c.ds = c.who = null;
        }
      }
    }
  }
  let made = busy ? 9 : 0;                            // (a frame that builds a chunk with everything on it builds nothing else)
  if (coarseMade < moonPieces.length && (!busy || loading || placing)) {   // (the moon's whole ball, coarsely, before anything else of the bare ground: about three milliseconds' worth a frame — but none of a frame that has already built ground with everything on it, once the page is seen: while it loads, or a link's picture is held, when nothing is seen, it is built with the rest, and so is whole before the first frame)
    for (const t0 = performance.now(); coarseMade < moonPieces.length && performance.now() - t0 < 3; coarseMade++) if (moonPieces[coarseMade].far === undefined) moonPieces[coarseMade].coarse = buildCoarse(moonPieces[coarseMade]);   // (not where the ground proper is there already)
    made = 9;
  }
  // The moon's ground proper waits while the camera is far from it in another world's air: there the frames are that
  // world's, and the moon is a disc in its sky that its coarse ball draws as well. It is built once the camera is out of
  // that air, or near enough the moon that its land's own shadows are looked for (the coarse ball has none) — and then
  // in a turn of its own, nearest the camera first, not in the line below with the Earth's far ground: at speed that
  // line is begun again every few frames, and the pieces of the Earth out of reach would be looked through first.
  const moonWaits = real === 1 && Math.hypot(camIn[0], camIn[1], camIn[2]) > 150 * MOON_GREW && (landAt || Math.hypot(camE[0], camE[1], camE[2]) < PLANET_R + AIR_TOP);
  // All bare ground shares one deadline, including the pieces the camera reaches before their turn.
  // Open sea still costs a whole grid of height samples even when there is no mesh to upload.
  const until = performance.now() + (loading || placing ? 2.5 : FAR_MS);
  if (!moonWaits && made < 3 && moonAt >= 0) {
    if (!moonOrder || (due && moonAt > 0)) { moonOrder = moonPieces.filter(p => p.far === undefined); for (const p of moonOrder) p.d = awayOf(p); moonOrder.sort((p, q) => p.d - q.d); moonAt = 0; }
    while (moonAt < moonOrder.length && made < 3 && (!made || performance.now() < until)) { const p = moonOrder[moonAt++]; if (p.far !== undefined) continue; const c = buildGround(moon, p.x0, p.z0, NM); if (c) { c.hts = c.ds = c.who = null; made += 3 / MOON_GREW; } p.far = c; shedCoarse(p); }   // (a chunk of the moon is three times the work of one of the Earth's far ground — and on a Moon with four times as many of them, two are built a frame)
    if (moonAt >= moonOrder.length && !moonOrder.some(p => p.far === undefined)) { moonAt = -1; if (!moonPieces.some(p => p.coarse)) gl.deleteBuffer(coarseIdxBuf); }   // (all of it is there: and the coarse ball's one list of corners, which nothing will draw with again, is let go with the last of it)
  }
  nearAge++;
  if (due) {
    nearFrom = camL.slice(); nearAge = farAt = 0; nearQueue.length = farOrder.length = 0;
    if (real === 1 && landAt && landAt.fresh) { landAt.fresh = false; landAt.todo = 0; for (const p of landAt.pieces) if (p.far === undefined && awayOf(p) < landAt.sight[0]) landAt.todo++; }   // (what of it must be built before it is shown: what is within sight, this once)
    // Visit each chunk once. Only sort what can actually be built until the next look round. The Moon
    // has its own queue, and most of the Earth is out of reach, especially on a flight to another planet.
    for (const p of pieces) {
      const b = p.b, reach = b === planet && real === 1 ? FAR_REACH : b.sight ? b.sight[0] : Infinity;
      p.d = awayOf(p);
      if (p.d > reach + 18 && p.far !== undefined && !p.near && !p.brew) {
        if (p.far) { gl.deleteBuffer(p.far.grid); if (p.far.cutBuf) gl.deleteBuffer(p.far.cutBuf); }
        p.far = undefined;                         // a chunk with near ground keeps its far ground until the next look
      }
      if (p.far === undefined && b !== moon && (p.d <= reach || p.d < NEAR_REACH + 30)) farOrder.push(p);
      if (!p.far && !(p.far === null && p.fine)) continue;   // (an island can be too small for its far ground to have found: its chunk is built all the same)
      if (p.d < NEAR_REACH && !p.near) nearQueue.push(p);
      else if (p.d > NEAR_REACH + 8 && p.brew) { if (p.brew.made) for (const buf of [p.brew.made.grid, p.brew.made.veg, p.brew.made.grass, p.brew.made.cutBuf]) if (buf) gl.deleteBuffer(buf); p.brew = null; }
      else if (p.d > NEAR_REACH + 8 && p.near) { for (const buf of [p.near.grid, p.near.veg, p.near.grass, p.near.rocks, p.near.cutBuf]) if (buf) gl.deleteBuffer(buf); if (p.near.cover) chartDue.push(p); p.near = null; }
    }
    farOrder.sort((p, q) => p.d - q.d);
  }
  // Work from the freshly sorted queue, never the previous camera's order. Queue newly available
  // close ground now, so that a stationary approach needn't wait another 45 frames for it.
  let sortNear = due;
  while (farAt < farOrder.length && made < 3 && (!made || performance.now() < until)) {
    const p = farOrder[farAt++];
    if (p.far !== undefined) continue;
    const c = p.far = buildGround(p.b, p.x0, p.z0, fineHere(p) ? 2 * NF : NF);
    if (c) c.hts = c.ds = c.who = c.was = null;
    made += p.fine ? 3 : p.b.ball ? 0.5 : c ? 1 : 0.25;
    if (p.b.ball && p.b.todo > 0) p.b.todo--;
    if ((c || p.fine) && p.d < NEAR_REACH && !p.near) { nearQueue.push(p); sortNear = true; }
  }
  if (sortNear) nearQueue.sort((p, q) => p.d - q.d);
  chartMend();
}

// The chart: every island of the planet as a picture of its maps — how far inland or offshore each spot is, and
// what its island grows. The sea is painted from it: its shallows, and any island whose ground is not yet built.
// It is drawn once, a few islands a frame.
const MAPW = 2048, MAPH = 256, MAPCELL = 6 * PITCH / MAPW, MAPX = 3 * PITCH, MAPZ = planet.half;   // texels, and units to a texel (0.5625): the six maps side by side, 1152 by 144 units; and where the picture's corner is in the maps
let chart = { i: 0, at: 0, list: null, d: new Float32Array(MAPW * MAPH).fill(-9), px: new Uint8Array(MAPW * MAPH * 4) };
const chartP = [0, 0, 0];
// The chart's number for the real Earth at one of its texels: how far inland, or (under nothing) how deep; nothing at
// all between two faces' maps. Leaves chartP at the texel's middle on the globe.
function chartReal(i, j){
  const x = (i + 0.5) * MAPCELL - MAPX, z = (j + 0.5) * MAPCELL - MAPZ, f = clamp(Math.floor(x / PITCH + 3), 0, 5);
  if (Math.abs(x - faceX(f)) > MAPZ + MAPCELL) return undefined;
  let g = earthLand(onGlobe(planet, clamp(x, faceX(f) - MAPZ, faceX(f) + MAPZ), SEA, z, chartP)), stood = earthLand.was;
  if (terra.earth.hit && g <= 0) {                  // (among the islands' finer ground, and the texel's middle is sea: the highest of eight more places in the texel, for an island smaller than it)
    for (let q = 0; q < 9; q++) if (q !== 4) { const g2 = earthLand(onGlobe(planet, clamp(x + (q % 3 - 1) * MAPCELL / 3, faceX(f) - MAPZ, faceX(f) + MAPZ), SEA, z + (Math.floor(q / 3) - 1) * MAPCELL / 3, chartP)); if (g2 > g) { g = g2; stood = earthLand.was; } }
    onGlobe(planet, clamp(x, faceX(f) - MAPZ, faceX(f) + MAPZ), SEA, z, chartP);   // (chartP: back to the texel's middle, for what follows)
  }
  return g > 0 ? 0.06 + 9 * stood : Math.max(stood * 14, -2.5);   // (as buildGround makes it: from the ground as it stood at EARTH_WAS)
}
// Whether the sea's own surface paints land at a place in the real Earth's maps, where the ground draws nothing: it
// does where the chart, read between its texels as the picture reads it, comes to no water (see SEA_FS, and
// shoreMesh, which asks). The texels are made as tendChart makes them, and kept as they are asked for.
const chartSeen = new Map();
function chartLand(x, z){
  const u = (x + MAPX) / MAPCELL - 0.5, v = (z + MAPZ) / MAPCELL - 0.5, i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
  const px = (ii, jj) => {
    const key = clamp(jj, 0, MAPH - 1) * MAPW + clamp(ii, 0, MAPW - 1);
    if (chartPx) return chartPx[key * 4];           // the original chart stays in memory. Only the GPU copy is mended
    let b = chartSeen.get(key);
    if (b === undefined) { if (chartSeen.size > 4096) chartSeen.clear(); const d = chartReal(key % MAPW, Math.floor(key / MAPW)); chartSeen.set(key, b = d === undefined ? 0 : Math.round(255 * clamp(Math.fround(d) / 5.12 + 0.5, 0, 1))); }
    return b;
  };
  return (px(i, j) * (1 - fx) + px(i + 1, j) * fx) * (1 - fz) + (px(i, j + 1) * (1 - fx) + px(i + 1, j + 1) * fx) * fz >= 127.5;
}
// The land that the ground near the camera draws is taken out of the chart. The sea's own surface lies under
// everything, and shows wherever the ground draws nothing: beyond the ground's own shallows, and where a cut
// triangle's water is left out. There it painted land wherever the chart had land (SEA_FS); and the chart is far
// coarser than the ground near the camera, so off a shore of that ground it painted a flat strand at a cliff's
// foot, and a pale ring round an island, that the ground knows nothing of. So a texel of the chart whose land a
// near chunk draws is made shallow water (as deep as the texels round it that are sea, and no deeper than a fifth
// of a unit of the chart's number: the ground's own shallows end at three tenths), for as long as that chunk is
// there, and is given its land back when the chunk is let go: the sea is pale at the foot of that shore, as it was
// beside the land the chart had there, and no land is painted. The chart is read between its
// texels, so land that no near chunk draws must keep its whole shape: a texel of land is so changed only if every
// texel round it is the sea's, or is land that a near chunk draws too. Land beyond the near ground, and an islet
// too small for the mesh to have found, are therefore painted from the chart to their last point, as they were.
// (Not for the bare ground further off: its mesh is as coarse as the chart, and as much of what the chart paints
// beside it is real land that the mesh has missed as is not. And only the chart's full size is rewritten, a
// piece's worth at a time as its chunk comes and goes; its smaller copies, read from far off, are left.)
let chartPx = null;                                   // the real Earth's chart as it was made, kept once it has been given to the GPU
const chartDue = [], chartBit = new Uint8Array(18 * 18 * 4);   // the pieces whose near chunk has come or gone since the chart was last put right; and room for one piece's worth of it
// Which of the chart's texels a piece's ground draws the land of: a texel is so where a corner of that ground's own
// mesh, within the texel, is ashore. ds: how far inland the ground's corners are, W to a row (a row and a column
// more all round), n cells a side.
function chartCover(ds, W, n, cell, x0, z0){
  const i0 = Math.ceil((x0 + MAPX) / MAPCELL - 0.5), j0 = Math.ceil((z0 + MAPZ) / MAPCELL - 0.5), w = Math.ceil((x0 + CH + MAPX) / MAPCELL - 0.5) - i0, h = Math.ceil((z0 + CH + MAPZ) / MAPCELL - 0.5) - j0, m = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = (i0 + i + 0.5) * MAPCELL - MAPX - x0, z = (j0 + j + 0.5) * MAPCELL - MAPZ - z0;   // (the texel's middle, from the piece's corner)
    const a0 = Math.max(0, Math.floor((x - MAPCELL / 2) / cell)), a1 = Math.min(n, Math.ceil((x + MAPCELL / 2) / cell)), b0 = Math.max(0, Math.floor((z - MAPCELL / 2) / cell)), b1 = Math.min(n, Math.ceil((z + MAPCELL / 2) / cell));
    look: for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) if (ds[(b + 1) * W + a + 1] > 0) { m[j * w + i] = 1; break look; }
  }
  return { i0, j0, w, h, m };
}
// The column of the chart, within a face's own map, that a column stands for: itself; or, for the one column kept
// beyond each side of a map (it repeats the map's edge: see chartReal), the edge's; or -1, between two maps.
function chartCol(i){
  const x = (i + 0.5) * MAPCELL - MAPX, u = x - faceX(clamp(Math.floor(x / PITCH + 3), 0, 5));
  return Math.abs(u) <= MAPZ ? i : Math.abs(u) <= MAPZ + MAPCELL ? (u < 0 ? i + 1 : i - 1) : -1;
}
// Whether the land at a texel of the chart (a column within a face's own map) is drawn by the ground near the
// camera: by its piece's chunk, if that is there and is what a frame draws.
function chartDrawn(i, j){
  const x = (i + 0.5) * MAPCELL - MAPX, f = clamp(Math.floor(x / PITCH + 3), 0, 5);
  const p = pieces[(f * PIECES_SIDE + Math.min(PIECES_SIDE - 1, Math.floor((j + 0.5) * MAPCELL / CH))) * PIECES_SIDE + clamp(Math.floor((x - faceX(f) + MAPZ) / CH), 0, PIECES_SIDE - 1)];
  const k = p.near && p.near.grid ? p.near.cover : null;
  return !!k && i >= k.i0 && i < k.i0 + k.w && j >= k.j0 && j < k.j0 + k.h && k.m[(j - k.j0) * k.w + i - k.i0] === 1;
}
const chartIsLand = (i, j) => chartPx[(j * MAPW + i) * 4 + 1] > 0 && chartPx[(j * MAPW + i) * 4] > 127;   // (as the chart was made)
// The chart put right about each piece whose near chunk has come or gone: its own texels and one more all round.
function chartMend(){
  if (!chartDue.length) return;
  if (!chartPx) { chartDue.length = 0; return; }       // (the chart is not made yet: when it is, every piece with a chunk is put right at once — see tendChart)
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, mapTex);
  for (const p of chartDue) {
    if (p.b !== planet) continue;
    const i0 = Math.max(0, Math.ceil((p.x0 + MAPX) / MAPCELL - 0.5) - 1), i1 = Math.min(MAPW - 1, Math.ceil((p.x0 + CH + MAPX) / MAPCELL - 0.5)), j0 = Math.max(0, Math.ceil((p.z0 + MAPZ) / MAPCELL - 0.5) - 1), j1 = Math.min(MAPH - 1, Math.ceil((p.z0 + CH + MAPZ) / MAPCELL - 0.5)), w = i1 - i0 + 1;
    let q = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++, q += 4) {
      const at = (j * MAPW + i) * 4, ic = chartCol(i);
      chartBit[q] = chartPx[at]; chartBit[q + 1] = chartPx[at + 1]; chartBit[q + 2] = chartPx[at + 2]; chartBit[q + 3] = chartPx[at + 3];
      if (ic < 0 || !chartIsLand(i, j) || !chartDrawn(ic, j)) continue;
      let sum = 0, seas = 0, whole = true;             // (the texels round it: the sea's depth among them; and is any of them land that no near chunk draws)
      for (let b = -1; b <= 1 && whole; b++) for (let a = -1; a <= 1; a++) {
        const jj = j + b, ii = chartCol(ic + a);
        if ((!a && !b) || jj < 0 || jj >= MAPH || ii < 0) continue;
        if (!chartIsLand(ic + a, jj)) { sum += chartPx[(jj * MAPW + ic + a) * 4]; seas++; } else if (!chartDrawn(ii, jj)) { whole = false; break; }
      }
      if (whole) chartBit[q] = seas ? Math.min(127, Math.max(118, Math.round(sum / seas))) : 118;   // (118: a fifth of a unit under water, by the chart's number)
    }
    gl.texSubImage2D(gl.TEXTURE_2D, 0, i0, j0, w, j1 - j0 + 1, gl.RGBA, gl.UNSIGNED_BYTE, chartBit.subarray(0, q));
  }
  gl.activeTexture(gl.TEXTURE0);
  chartDue.length = 0;
}
function tendChart(budget){
  const job = chart;
  if (!job || !real) return false;
  if (real === 1 && job.at < MAPW * MAPH) {            // the real Earth first: its land (marked so: 255 in the last channel) and how deep its seas, a millisecond or two a frame
    const t0 = performance.now();
    for (; job.at < MAPW * MAPH; job.at++) {
      if ((job.at & 255) === 0 && performance.now() - t0 > (s.t < 3 ? 2.5 : 1.5)) return false;
      const i = job.at % MAPW, d = chartReal(i, (job.at - i) / MAPW);
      if (d === undefined) continue;                    // (between two faces' maps: nothing)
      job.d[job.at] = d;
      if (d > 0) { terra.earth.cover(chartP[0], chartP[1], -chartP[2]); job.px[job.at * 4 + 1] = 255; job.px[job.at * 4 + 2] = Math.round(255 * terra.earth.weights[0]); job.px[job.at * 4 + 3] = 255; }   // (land: marked in two channels at once, as no island is)
    }
  }
  if (!job.list) { job.list = []; for (let f = 0; f < 6; f++) job.list.push(...islesIn(faceX(f) - MAPZ, -MAPZ, faceX(f) + MAPZ, MAPZ)); }
  for (let done = 0; job.i < job.list.length && done < budget;) {
    const s = job.list[job.i++], g = s.growth, ext = s.ext + SHOAL + MAPCELL;
    const i0 = Math.max(0, Math.floor((s.x - ext + MAPX) / MAPCELL)), i1 = Math.min(MAPW - 1, Math.ceil((s.x + ext + MAPX) / MAPCELL));
    const j0 = Math.max(0, Math.floor((s.z - ext + MAPZ) / MAPCELL)), j1 = Math.min(MAPH - 1, Math.ceil((s.z + ext + MAPZ) / MAPCELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const at = j * MAPW + i, d = isleDist(s, (i + 0.5) * MAPCELL - MAPX, (j + 0.5) * MAPCELL - MAPZ);
      if (d > job.d[at]) { job.d[at] = d; job.px[at * 4 + 1] = Math.round(100 * g[0]); job.px[at * 4 + 2] = Math.round(255 * g[1]); job.px[at * 4 + 3] = (g[3] ? 128 : 0) + Math.round(100 * g[2]); }
    }
    done += (i1 - i0 + 1) * (j1 - j0 + 1) + 40;
  }
  if (job.i < job.list.length) return false;
  if (!job.done) {                                     // drawn: now written out (a frame's work of its own) …
    for (let at = 0; at < MAPW * MAPH; at++) job.px[at * 4] = Math.round(255 * clamp(job.d[at] / 5.12 + 0.5, 0, 1));
    return job.done = true;
  }
  gl.activeTexture(gl.TEXTURE2);                       // … and then handed to the GPU (another)
  gl.bindTexture(gl.TEXTURE_2D, mapTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, MAPW, MAPH, 0, gl.RGBA, gl.UNSIGNED_BYTE, job.px);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.activeTexture(gl.TEXTURE0);
  chart = null;
  if (real === 1) { chartPx = job.px; chartSeen.clear(); for (const p of pieces) if (p.b === planet && p.near) chartDue.push(p); chartMend(); }   // (kept, for the land that the ground near the camera draws to be taken out of it and put back)
  return true;
}

// The rough's close-up texture, painted stroke by stroke: short soft
// strokes, each a blade of grass seen from above, lying every way, laid over one
// another until the square is covered several times. It tiles. 0 is a blade in
// shade, 1 one catching the light.
function paintTurf(size){
  const field = new Float32Array(size * size).fill(0.5), mask = size - 1;
  let s = 0x7a12f;
  const r = () => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
  for (let stroke = 0; stroke < 2750; stroke++) {
    const x0 = r() * size, y0 = r() * size, angle = (r() * 2 - 1) * Math.PI, dx = Math.sin(angle), dy = Math.cos(angle), reach = 9 + 13 * r();
    const tone = 0.5 + 0.3 * (r() + r() + r() - 1.5), steps = Math.ceil(reach);
    for (let step = 0; step <= steps; step++) {
      const along = step / steps, cx = x0 + dx * reach * along, cy = y0 + dy * reach * along;
      const half = 0.85 * (1 - 0.7 * along), shade = tone + 0.22 * (along - 0.4), span = Math.ceil(half), px = Math.floor(cx), py = Math.floor(cy);
      for (let oy = -span; oy <= span; oy++) for (let ox = -span; ox <= span; ox++) {
        const rx = px + ox + 0.5 - cx, ry = py + oy + 0.5 - cy, cover = half + 0.5 - Math.sqrt(rx * rx + ry * ry);
        if (cover <= 0) continue;
        const at = ((py + oy) & mask) * size + ((px + ox) & mask);
        field[at] += (shade - field[at]) * Math.min(1, cover);
      }
    }
  }
  const data = new Uint8Array(size * size);
  for (let i = 0; i < data.length; i++) data[i] = Math.round(255 * clamp(field[i], 0, 1));
  return data;
}

// ── GL ──
const HEAD = `uniform vec4 u_proj;        // x, y: clip scale; z: clip y offset per unit depth; w: glow strength
uniform vec2 u_depth;       // depth = z * x + y
vec4 project(vec3 p){ return vec4(p.x * u_proj.x, p.y * u_proj.y + p.z * u_proj.z, p.z * u_depth.x + u_depth.y, p.z); }
`;
// High quality uses two mipmapped surface tiles and a small HDR probe, made locally. Everything below is
// optional: no texture, sampler, extra varying or shader work on the light path. Unit 15 is the probe. 3 and
// 7 are shared with sun.js and aurora.js, which also bind their pictures immediately before drawing.
const MATERIALS = !!sky.materials && gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) >= 16;
const PROBE_LOD = MATERIALS && !!gl.getExtension("EXT_shader_texture_lod");
const PROBE_HEAD = PROBE_LOD ? "#extension GL_EXT_shader_texture_lod : enable\n" : "";
let hullMap, alloyMap, groundMap, probe;
function materialMaps(){
  const n = 128, mask = n - 1, bytes = n * n, heights = new Float32Array(bytes);
  const tile = new Uint8Array(bytes * 4), alloy = new Uint8Array(bytes);
  let state = 23129;   // independent of the world and the flight
  const random = () => (state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 4294967296;
  const index = (x, y) => (y & mask) * n + (x & mask);
  const upload = (data, format) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, n, n, 0, format, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  };
  const byte = v => Math.round(clamp(v, 0, 1) * 255);
  gl.activeTexture(gl.TEXTURE3);
  for (const hull of [false, true]) {
    // Periodic value noise. Small features contribute to the normal but leave the larger forms in the AO.
    heights.fill(0);
    for (let step = 16; step >= 1; step >>= 1) {
      const grid = new Float32Array(bytes);
      for (let j = 0; j < n; j += step) for (let i = 0; i < n; i += step) grid[index(i, j)] = random() - 0.5;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = i - i % step, y = j - j % step, u = (i - x) / step, v = (j - y) / step;
        heights[index(i, j)] += ((1 - v) * ((1 - u) * grid[index(x, y)] + u * grid[index(x + step, y)])
                               + v * ((1 - u) * grid[index(x, y + step)] + u * grid[index(x + step, y + step)])) * (step + 4) / 28;
      }
    }
    for (let j = 0; j < n; j++) {
      const brush = random() - 0.5;
      for (let i = 0; i < n; i++) {
        const k = index(i, j), h = heights[k];
        if (hull) {
          // Recessed inspection panels, their fasteners and the wear of the brushed facing.
          const x = Math.abs(i - 64), y = Math.abs(j - 64), edge = Math.abs(Math.max(x - 53, y - 28));
          const groove = 1 - sstep(0.3, 1.6, edge), bolt = 1 - sstep(1.2, 2.3, Math.hypot(x - 47, y - 22));
          const nick = Math.max(0, (h + 0.23 * brush - 0.24) * 3);
          heights[k] = 0.18 * h + 0.05 * brush - 0.24 * groove - 0.13 * bolt;
          tile[k * 4 + 2] = byte(1 - 0.38 * groove - 0.27 * bolt - 0.12 * nick);
          tile[k * 4 + 3] = byte(0.41 + 0.24 * h + 0.08 * brush - 0.17 * bolt + 0.14 * groove);
          alloy[k] = byte(0.28 + 0.65 * Math.max(bolt, nick) - 0.16 * groove);
        } else {
          tile[k * 4 + 2] = byte(0.975 + 0.38 * h);
          tile[k * 4 + 3] = byte(0.78 - 0.30 * h);
        }
      }
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = index(i, j) * 4;
      tile[k] = byte(0.5 + (heights[index(i - 1, j)] - heights[index(i + 1, j)]) * 0.75);
      tile[k + 1] = byte(0.5 + (heights[index(i, j - 1)] - heights[index(i, j + 1)]) * 0.75);
    }
    if (hull) { hullMap = upload(tile, gl.RGBA); alloyMap = upload(alloy, gl.LUMINANCE); }
    else groundMap = upload(tile, gl.RGBA);
  }
  gl.activeTexture(gl.TEXTURE0);
}

// A local reflection probe for the ship and the water below. The rays are fixed in the stars' frame, so
// banking or orbiting the camera never spins the light. Trace the nearby globe, taking its colour from the
// real maps, and the sun, sky and bright horizon from this hour's light. The sun's disc is in the direct
// BRDF, only its aureole here. Store sqrt(radiance / 8) so filtering works even without float textures.
const PROBE_N = 16;
function makeProbe(){
  const n = PROBE_N, dirs = new Float32Array(6 * n * n * 3);
  for (let f = 0, i = 0; f < 6; f++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    const u = 2 * (k + 0.5) / n - 1, v = 2 * (j + 0.5) / n - 1;
    const ray = f < 2 ? [1, -v, -u] : f < 4 ? [u, 1, v] : [u, -v, 1];
    if (f & 1) { ray[f >> 1] *= -1; ray[f < 4 ? 2 : 0] *= -1; }
    dirs.set(norm(ray), i); i += 3;
  }
  const target = gl.TEXTURE_CUBE_MAP, tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE15); gl.bindTexture(target, tex);
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  for (let f = 0; f < 6; f++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.activeTexture(gl.TEXTURE0);
  return { tex, dirs, pixels: new Uint8Array(n * n * 4), time: -Infinity, frame: new Float32Array(9) };
}
function refreshProbe(){
  const b = refOf(s.pos);
  if (probe.body === b && s.t >= probe.time && s.t - probe.time < 0.125) return;
  probe.body = b; probe.time = s.t;
  const pos = sub(s.pos, b.pos), up = norm(pos), r = Math.max(len(pos), b.R), sunward = norm(sub(sun.pos, s.pos));
  const elevation = dot(up, sunward), limb = Math.sqrt(Math.max(0, 1 - b.R * b.R / (r * r))), air = b === planet ? 1 - shipSpace : 0;
  const hz = sky.haze || ambc, zn = sky.zenith || ambc, local = into(b, pos);
  const { dirs, pixels } = probe;
  const ground = b === moon ? [0.255, 0.245, 0.23] : b.kind === 2 ? [0.40, 0.16, 0.07] : b.cloud ? [0.77, 0.48, 0.23] : [0.19, 0.17, 0.15];
  const ocean = [0.024, 0.12, 0.23], soil = [0.37, 0.25, 0.13], wood = [0.065, 0.14, 0.048];
  gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_CUBE_MAP, probe.tex);
  for (let f = 0, k = 0; f < 6; f++) {
    for (let i = 0; i < pixels.length; i += 4, k += 3) {
      const x = dirs[k], y = dirs[k + 1], z = dirs[k + 2];
      const mu = x * up[0] + y * up[1] + z * up[2], sunCos = x * sunward[0] + y * sunward[1] + z * sunward[2];
      const hit = b === sun ? 0 : (1 - sstep(-0.055, 0.055, mu + limb)) * sstep(0.025, 0.15, b.R / r);
      const skyT = Math.sqrt(Math.max(0, mu)), shine = Math.exp(32 * (sunCos - 1));
      let albedo = ground, green = 0, lit = 0;
      if (hit > 0) {
        const dist = r * Math.max(0, -mu - Math.sqrt(Math.max(0, mu * mu - limb * limb)));
        lit = Math.max(0, (r * elevation + dist * sunCos) / b.R);
        if (b === planet && real === 1) {
          const X = b.ax[0], Y = b.ax[1], Z = b.ax[2];
          const a = local[0] + dist * (x * X[0] + y * X[1] + z * X[2]);
          const c = local[1] + dist * (x * Y[0] + y * Y[1] + z * Y[2]);
          const d = local[2] + dist * (x * Z[0] + y * Z[1] + z * Z[2]);
          if (terra.earth.height(a, c, -d) <= 0) albedo = ocean;
          else { albedo = soil; green = terra.earth.green(a, c, -d); }
        }
      }
      for (let j = 0; j < 3; j++) {
        const skyC = hz[j] + (zn[j] - hz[j]) * skyT;
        const dome = air * (skyC * skyC + 0.35 * ambc[j]) + (1 - air) * ambc[j] * 0.44 + sunc[j] * shine * (0.30 + 1.65 * air);
        const bounce = (albedo[j] + (wood[j] - albedo[j]) * green) * (ambc[j] + lit * sunc[j]);
        pixels[i + j] = 255 * Math.sqrt(clamp(dome + (bounce - dome) * hit, 0, 8) / 8);
      }
      pixels[i + 3] = 255;
    }
    gl.texSubImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, 0, 0, 0, PROBE_N, PROBE_N, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  }
  gl.generateMipmap(gl.TEXTURE_CUBE_MAP); gl.activeTexture(gl.TEXTURE0);
}
function bindMaterial(P, b){
  const U = P.u;
  if (U.surfaceMap) {
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, b ? groundMap : hullMap); gl.uniform1i(U.surfaceMap, 3);
    if (U.alloy) { gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, alloyMap); gl.uniform1i(U.alloy, 7); }
  }
  if (U.probe) {
    gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_CUBE_MAP, probe.tex); gl.uniform1i(U.probe, 15);
    if (b) for (let i = 0; i < 3; i++) probe.frame.set(b.ax[i], 3 * i);
    gl.uniformMatrix3fv(U.probeFrame, false, b ? probe.frame : camW);
  }
  if (U.surfaceMap || U.probe) gl.activeTexture(gl.TEXTURE0);
  if (U.contact) {
    const at = sub(s.pos, b.pos);
    if (s.boom || !s.shipAx || len(at) > b.R + b.top + 0.4) { gl.uniform4f(U.contact, 0, 0, 0, 0); return; }
    const q = into(b, add(at, norm(at), footLift)), sign = b === planet || b === moon ? 1 : -1;
    gl.uniform4f(U.contact, q[0], q[1], sign * q[2], 1);
    for (let i = 0; i < 3; i++) {
      const a = into(b, s.shipAx[i]);
      shipM[i] = a[0] / SCALE; shipM[3 + i] = a[1] / SCALE; shipM[6 + i] = sign * a[2] / SCALE;
    }
    gl.uniformMatrix3fv(U.contactAx, false, shipM);
  }
}
const BRDF = MATERIALS ? `
// GGX distribution, joint Smith visibility and Schlick Fresnel. Returns reflected sunlight, including N.L.
// A finite solar disc puts a floor on the highlight width, even on polished surfaces.
vec3 glint(vec3 n, vec3 eye, vec3 sunDir, float rough, vec3 f0){
  vec3 h = eye + sunDir; h *= inversesqrt(max(dot(h, h), 1.e-6));
  float nh = clamp(dot(n, h), 0.0, 1.0), nv = max(dot(n, eye), 0.001), nl = max(dot(n, sunDir), 0.0);
  float a = max(rough * rough, 0.10), a2 = a * a, d = 1.0 + nh * nh * (a2 - 1.0);
  float vis = 0.5 / max(nl * mix(nv, 1.0, a) + nv * mix(nl, 1.0, a), 0.001);
  return mix(f0, vec3(1.0), pow(clamp(1.0 - dot(h, eye), 0.0, 1.0), 5.0)) * (nl * a2 * vis / (3.14159 * d * d));
}
` : "";
const IMAGE_LIGHT = MATERIALS ? `uniform samplerCube u_probe;
uniform mat3 u_probeFrame;
vec3 environment(vec3 ray, float rough){
  vec3 light = ${PROBE_LOD ? "textureCubeLodEXT(u_probe, u_probeFrame * ray, rough * 3.8)" : "textureCube(u_probe, u_probeFrame * ray, rough * 3.8)"}.rgb;
  return light * light * 8.0;
}
` : "";
const STONE_GLSL = MATERIALS ? BRDF + `uniform sampler2D u_surfaceMap;
uniform vec4 u_contact; uniform mat3 u_contactAx;
// The solid angle of the hull, swept wings and three landing feet, approximated in model space.
// Unlike the solar silhouette this short-range occlusion still grounds a ship in shade or by lamplight.
float contactShade(vec3 position){
  vec3 p = position - u_contact.xyz;
  if (u_contact.w == 0.0 || dot(p, p) > 0.16) return 1.0;
  p = u_contactAx * p; p.x = abs(p.x);
  vec3 body = p * vec3(2.65, 3.4, 1.15), wing = vec3(p.x, p.y * 4.0, (p.z + 0.17 + 0.12 * p.x) * 2.4);
  vec3 fin = p - vec3(0.971, -0.215, -0.50), skid = p - vec3(0.0, -0.215, 0.735);
  skid.z *= 0.65;
  return 1.0 - 0.34 * exp2(-dot(body, body)) - 0.24 * exp2(-dot(wing, wing))
             - 0.50 * exp2(-100.0 * min(dot(fin, fin), dot(skid, skid)));
}
// Triplanar sampling keeps grain fixed on steep cliffs and continuous across cube faces. RG carries
// the tangent normal, B cavity occlusion and A perceptual roughness. Rock, ice and soil are dielectrics.
vec2 stoneDetail(vec3 p, inout vec3 n, float strength){
  vec3 w = n * n; w *= w; w /= w.x + w.y + w.z;
  vec4 a = texture2D(u_surfaceMap, p.yz), b = texture2D(u_surfaceMap, p.zx), c = texture2D(u_surfaceMap, p.xy);
  vec3 slope = vec3(0.0, a.xy - 0.5) * w.x + vec3(b.y - 0.5, 0.0, b.x - 0.5) * w.y + vec3(c.xy - 0.5, 0.0) * w.z;
  n = normalize(n + strength * (slope - dot(slope, n) * n));
  return a.ba * w.x + b.ba * w.y + c.ba * w.z;
}
` : "";
const HULL_LIGHT = MATERIALS ? BRDF + IMAGE_LIGHT + `
uniform sampler2D u_surfaceMap, u_alloy;
uniform mat3 u_rot;
float polish = 0.0;
vec3 hullLight(vec3 base, vec3 n, vec3 view, float open){
  float kind = v_k.x;
  if (kind > 4.5) return base * (0.78 + 0.62 * max(dot(n, view), 0.0));
  bool glass = kind > 0.5 && kind < 1.5;
  // The thin plating follows the model: its long brush strokes run fore and aft. Project on the dominant
  // plane so neither a bank nor a chase camera cut can send a panel swimming over the wing.
  vec3 localN = abs(n * u_rot);
  bool top = localN.y >= max(localN.x, localN.z), end = localN.z > localN.x && !top;
  vec2 uv = (top ? v_m.xz : end ? v_m.xy : v_m.yz) * 1.82 + vec2(0.50, 0.04);
  vec4 tile = texture2D(u_surfaceMap, uv);
  vec2 xy = tile.xy - 0.5;
  vec3 slope = u_rot * (top ? vec3(xy.x, 0.0, xy.y) : end ? vec3(xy, 0.0) : vec3(0.0, xy));
  float bare = 1.0 - smoothstep(0.34, 0.48, base.g);
  float metal = glass ? 0.0 : mix(texture2D(u_alloy, uv).r, 0.78, bare);
  float rough = glass ? 0.125 : clamp(tile.a - 0.085 * bare, 0.22, 0.74);
  float ao = open * (glass ? 1.0 : tile.b);
  if (!glass) n = normalize(n + 0.46 * (slope - n * dot(slope, n)));
  float nv = clamp(dot(n, view), 0.0, 1.0), nl = max(0.0, dot(n, u_sun));
  float grazing = pow(1.0 - nv, 5.0);
  vec3 dye = base * base, f0 = mix(vec3(0.045), dye, metal);
  vec3 fresnel = mix(f0, max(f0, vec3(1.0 - rough)), grazing);
  vec3 dome = environment(n, 0.92);
  vec3 diffuse = (1.0 - fresnel) * (1.0 - metal) * dye;
  vec3 ambient = (0.62 * u_ambc + 0.46 * dome + u_space * vec3(0.070, 0.085, 0.138)) * ao;
  vec3 key = u_sunc * (0.58 + 0.42 * ao);
  vec3 spec = glint(n, view, u_sun, rough, f0);
  vec3 reflected = environment(reflect(-view, n), rough);
  vec3 light = diffuse * (ambient + nl * key * 0.78) + spec * key
             + fresnel * reflected * (ao * (1.0 - 0.35 * rough));
  light += u_space * vec3(0.042, 0.059, 0.095) * grazing * ao;
  // A cool anti-reflective coating on the canopy, with the seat behind it in shadow.
  if (glass) light += vec3(0.012, 0.043, 0.088) * (ambient + 0.16 * key * nl);
  polish = glass ? 0.91 : clamp((0.14 + metal + 0.5 * grazing) * (1.0 - rough) * ao, 0.0, 0.85);
  return sqrt(max(light, 0.0));
}
` : "";
// The ship's light is evaluated per pixel so highlights move continuously over the rounded hull.
const SHIP_VS = `attribute vec3 a_p; attribute vec3 a_n; attribute vec4 a_c;
uniform mat3 u_rot; uniform vec3 u_pos; uniform vec3 u_scale;
uniform vec4 u_fog;         // cloud colour + how deep in cloud the ship is
varying vec4 v_c, v_fog; varying vec3 v_n, v_e, v_m; varying vec2 v_k;   // colour (and a glow's alpha); the cloud; normal and place from the eye; place on the model; how it is made and how open to the sky
` + HEAD + `void main(){
  vec3 p = u_rot * (a_p * u_scale) + u_pos;
  bool lit = dot(a_n, a_n) > 0.5;
  float kind = lit ? floor(a_c.a * 0.5) : -1.0;
  v_k = vec2(kind, lit ? a_c.a - 2.0 * kind : 0.0);
  v_n = lit ? u_rot * a_n : vec3(0.0, 0.0, 1.0); v_e = p; v_m = a_p; v_fog = u_fog;
  v_c = vec4(a_c.rgb, lit ? 1.0 : a_c.a * u_proj.w * (1.0 - 0.6 * u_fog.a));
  gl_Position = project(p);
}`;
const SHIP_FS = PROBE_HEAD + (gl.getExtension("OES_standard_derivatives") ? `#extension GL_OES_standard_derivatives : enable
#define SEAMS
` : ``) + `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec3 u_sun, u_up;   // toward the sun, and world up, in camera space
uniform vec3 u_sunc, u_ambc;   // the light of the sun and of the sky
uniform float u_space;      // how far out of the air the ship is: 0 in it, 1 out of it (see shipLight)
uniform vec2 u_noz;         // the autopilot's deep-space drive (see /drive.js): how hot the nacelles' tails, and the boosters at the nose, have got
uniform vec4 u_heat; uniform float u_wrap;   // near the sun (see /heat.js): how hot the hull is — a face of normal n is u_heat.w + n . u_heat.xyz hot; and how far round the ship the sun's light reaches
varying vec4 v_c, v_fog; varying vec3 v_n, v_e, v_m; varying vec2 v_k;
${HULL_LIGHT}#ifdef SEAMS
// A seam between plates, d from here (in the model's measure): how much of this point of the picture it covers. A
// seam finer than a point of the picture is fainter, not broken: far off it fades and does not glitter.
float seam(float d){ float f = fwidth(d) + 1e-5, w = 0.0022; return clamp((d + w) / f + 0.5, 0.0, 1.0) - clamp((d - w) / f + 0.5, 0.0, 1.0); }
#endif
void main(){
  if (v_k.x < -0.5) { gl_FragColor = v_c; return; }       // glow: as it is
  vec3 n = normalize(v_n), toEye = normalize(-v_e), alb = v_c.rgb, col;
  float open = v_k.y, up = dot(n, u_up) * 0.5 + 0.5, f = dot(n, u_sun), facing = max(dot(n, toEye), 0.0);
#ifdef SEAMS
  if (v_k.x > 1.5 && v_k.x < 4.5) {                       // plating: its seams
    float s = 0.0, z = v_m.z, ax = abs(v_m.x);
    if (v_k.x < 2.5) s = max(max(seam(z + 0.46), seam(z - 0.10)), max(seam(z - 0.62), seam(z - 0.96)));                       // the hull: round it, at four stations
    else if (v_k.x > 3.5) s = max(seam(z + 0.34), seam(z - 0.10));                                                             // a nacelle: round it, at two
    else { float u = (ax - 0.30) / 0.67, zl = 0.25 - 0.40 * u, zt = -0.50 + 0.05 * u, c = (zl - z) / (zl - zt);                // a wing: across it at two places; and its aileron
      s = max(max(seam(ax - 0.481), seam(ax - 0.863) * step(c, 0.74)), max(seam((c - 0.74) * (zl - zt)) * step(0.42, u) * step(u, 0.93), max(seam(ax - 0.5814), seam(ax - 0.9231)) * step(0.74, c))); }
    alb *= 1.0 - 0.30 * s;
  }
#endif
  ${MATERIALS ? 'col = hullLight(alb, n, toEye, open);' : `// Out of the air there is still the stars' light: a very low cool fill, so that the side the sun does not reach
  // is a shape and not a hole in the stars, and a thin cool edge where a skin turns away from the eye. In the air
  // the sky's own light does that work, and there is none of this.
  vec3 stars = vec3(0.090, 0.116, 0.190) * u_space;
  vec3 sky = (mix(u_ambc * 1.25 + u_sunc * 0.11, u_ambc * 1.45, up) + stars) * open;   // light off the clouds below, the sky above: as much of it as the place sees
  float shine = pow(max(dot(reflect(-u_sun, n), toEye), 0.0), 14.0), rim = pow(1.0 - facing, 3.0);
  if (v_k.x > 4.5) col = alb * (0.75 + 0.5 * facing);    // a lamp: its own light
  else if (v_k.x > 0.5 && v_k.x < 1.5) {                  // glass: dark, and the sky in it — more of it the more it is seen aslant — and the sun's glint, kept soft
    vec3 r = reflect(-toEye, n);
    vec3 seen = mix(u_ambc * 1.0 + u_sunc * 0.08, u_ambc * 1.9 + u_sunc * 0.04, smoothstep(-0.3, 0.8, dot(r, u_up)));
    col = alb * (sky + u_sunc * 0.76 * max(f, 0.0)) + seen * (0.06 + 0.55 * rim) * open
        + u_sunc * (0.28 * pow(max(dot(r, u_sun), 0.0), 36.0) + 0.13 * rim);
  } else {
    vec3 light = sky + u_sunc * 0.76 * max(f, 0.0) * (0.60 + 0.40 * open);   // the sun (a little less of it too, down in a corner)
    col = alb * light + u_sunc * 0.60 * (0.40 * shine * open + 0.13 * rim * (0.4 + 0.6 * up));
  }
  if (v_k.x < 4.5) col += stars * 1.8 * rim * rim * rim;   // (the edge: only where a skin is seen all but edge on, so that a flat wing seen aslant is not washed with it)
  `}col = min(col, 0.7 + 0.3 * (1.0 - exp(-max(col - 0.7, 0.0) / 0.3)));   // its brightest is eased toward white and does not reach it: a sunlit side keeps its shape
  if (u_wrap > 0.0) {                                     // near the sun, and only there:
    float t = max((u_heat.w + dot(n, u_heat.xyz)) * (0.90 + 0.22 * smoothstep(0.25, 1.1, length(v_m.xz))), 0.0), t2 = t * t;
    if (f < u_wrap) col += v_c.rgb * u_sunc * 0.76 * ((f + u_wrap) * max(f + u_wrap, 0.0) / (4.0 * u_wrap) - max(f, 0.0));   // it fills the sky below: its light comes round the ship's sides
    col = col * (1.0 - 0.4 * min(t, 1.0)) + vec3(1.62 * t, 0.80 * t2, 0.52 * t2 * t2 * t) * (0.55 + 0.75 * v_c.g);   // and the hull glows by how hot it is: dull red, red, orange, yellow, white (hottest at its thin ends)
  }
  if (u_noz.x + u_noz.y > 0.0) {                          // under the deep-space drive, and for a while after: its engines' own heat, in the metal round them — a nacelle's tail (its throat too), and a booster at the nose
    float ax = abs(v_m.x), t = u_noz.x * (1.0 - smoothstep(-0.90, -0.55, v_m.z)) * (1.0 - smoothstep(0.100, 0.112, length(vec2(ax - 0.262, v_m.y + 0.012))))
                             + u_noz.y * smoothstep(0.45, 0.70, v_m.z) * (1.0 - smoothstep(0.040, 0.052, length(vec2(ax - 0.118, v_m.y + 0.030)))), t2 = t * t;
    col += vec3(1.62 * t, 0.80 * t2, 0.52 * t2 * t2 * t) * (0.55 + 0.75 * v_c.g);
  }
  gl_FragColor = vec4(mix(col, v_fog.rgb, v_fog.a), ${MATERIALS ? "0.55 + polish * 0.4 * (1.0 - v_fog.a)" : "1.0"});
}`;
// What every program of the world shares: the camera, the globe the maps are wrapped on, the light, the wind, the haze.
const LAMP = `// The ship's lamps (Z): two, side by side, lit as one here (from the chase camera their two pools cannot be told
// apart). Their light at a place P whose ground faces n: a beam that runs forward from the lamps along the way they
// point — nothing is lit behind them — bright near its line and soft at its edge, wider than it is high (some
// twenty-two degrees to each side; sixteen below its line and eight above), as a lamp made to light the ground
// ahead is. Less the further off, and nothing past their reach; and by how squarely the ground there faces the
// ship, so that a slope turned to it is bright and one turned from it is dark (never wholly: rough ground throws
// light back the way it came, however low the lamp). It has a ceiling, some way under daylight: close to the nose,
// on snow, it would otherwise be a white hole in the picture. Nothing is worked out while they are out.
uniform vec4 u_lamp;        // where they are (midway between the two), from this world's centre, in its axes; and how bright (0: out)
uniform vec4 u_lampTo;      // the way they point; and how far they reach
uniform vec3 u_lampUp;      // their own up, square to that (a program that is not told it has a round beam)
const float LAMP_SEA = 0.45;                         // how much of them water takes, of what land does
const vec3 LAMP_BACK = vec3(0.10, 0.26, 0.30);         // …and what the water's own body throws back of them, seen at any angle: from low over it the sea's face is all but a mirror of the sky, and the light that goes into it would not be seen at all (little, and sea-green)
vec3 lamp(vec3 P, vec3 n){
  if (u_lamp.w <= 0.0) return vec3(0.0);
  vec3 d = P - u_lamp.xyz; float r2 = dot(d, d), a = dot(d, u_lampTo.xyz);
  if (a <= 0.0 || r2 > u_lampTo.w * u_lampTo.w) return vec3(0.0);
  float y = dot(d, u_lampUp) / a, y2 = y * y, beam = 1.0 - smoothstep(0.10, 1.0, max(r2 / (a * a) - 1.0 - y2, 0.0) * 6.13 + y2 * (y > 0.0 ? 50.6 : 12.2));   // (how far off its line, as its width has it to the side, above and below)
  float r = sqrt(r2) + 1e-4, fall = (1.0 - smoothstep(0.55 * u_lampTo.w, u_lampTo.w, r)) / (1.0 + r2 * 0.04);
  return vec3(1.0, 0.93, 0.80) * (u_lamp.w * 0.3333 * (1.0 - exp(-3.0 * beam * beam * fall * max(0.38 - 0.62 * dot(n, d) / r, 0.0))));
}
`;
const WORLD = `uniform vec3 u_eye; uniform mat3 u_cam;   // the eye, from the centre of the world being drawn; and the camera's axes
uniform vec3 u_sun, u_other;            // toward the sun; and toward the other world of the two (from the planet, the moon)
uniform vec3 u_hzE, u_znE; uniform vec2 u_twE;   // the sky's colours as the eye has them, at its horizon and overhead; how much of a sunset it is there, and 1 if these are given (the Earth: see haze)
uniform float u_time, u_sea, u_R, u_air, u_out;   // u_sea: the height the maps give sea level; u_R: this world's radius there; u_air: 1 if it has air
uniform mat3 u_face; uniform float u_faceX;   // the face a map lies on: its axes, and where the middle of its map is along x
vec3 SUNC, AMBC, HAZE, ZEN, LDIR; float TWI;  // the light at a spot, by how high the sun stands there: see daylight()
` + LAMP + `const vec2 WIND = vec2(0.80, 0.60);
float hash(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 show(vec3 c){ return pow(max(c, 0.0), vec3(0.4545)); }                  // the islands' colours are linear light
float hash3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float noise3(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
// How hard the wind bears on a spot, 0..1: gusts cross the islands in fronts, as they cross long grass.
float gust(vec2 x){
  float a = dot(x, WIND) * 1.9 - u_time * 1.5, b = dot(x, vec2(-WIND.y, WIND.x));
  return 0.5 + 0.5 * sin(a + 1.7 * sin(b * 1.3 + u_time * 0.2) + 0.8 * sin(a * 0.37 + b * 2.1));
}
// The islands grow two roughs. Where the grass is deep rough (1) and where short rough (0): in patches.
float deepAt(vec2 x){ return smoothstep(0.40, 0.60, 0.65 * noise(x * 0.55 + 11.0) + 0.35 * noise(x * 1.9 + 2.0)); }
// The rough's colour at a spot. Short rough is an even, deep green; deep rough is left alone, lush in the
// hollows and bright on the rises. Both lush, as a tropical set's are.
vec3 roughTint(vec2 x, float deep){
  float patchy = smoothstep(0.25, 0.75, 0.6 * noise(x * 0.9) + 0.4 * noise(x * 2.7 + 7.0));
  vec3 kept = mix(vec3(0.034, 0.185, 0.026), vec3(0.07, 0.265, 0.03), patchy);
  vec3 wild = mix(vec3(0.03, 0.17, 0.022), vec3(0.105, 0.33, 0.03), patchy);
  return mix(kept, wild, deep) * vec3(0.58, 0.83, 1.22) * (0.88 + 0.24 * noise(x * 9.0 + 3.0));
}
// A map is flat and the world is not. Where a place in a map (x and z across it, y its height) is on the globe,
// from its centre; e and n: which ways the map's x and z run there.
vec3 onGlobe(vec3 p, out vec3 e, out vec3 n){
  vec3 d = normalize(vec3(tan((p.x - u_faceX) / u_R), tan(p.z / u_R), 1.0));
  e = u_face * normalize(vec3(1.0, 0.0, 0.0) - d * d.x); n = u_face * normalize(vec3(0.0, 1.0, 0.0) - d * d.y);
  return u_face * d * (u_R + p.y - u_sea);
}
// An eclipse of the sun: the Moon's shadow on this world. ECL is the share of the sun's disc the Moon leaves showing
// at the place being lit — 1: all of it; 0: none, in the Moon's full shadow — which whoever lights a place sets, from
// sunLeft, before asking for the daylight there. The full shadow is a cone that narrows behind the Moon, the partial
// shadow one that widens: where a place lies between the two is exact, and the share that goes with it is a curve
// fitted to the true one (the area by which two discs overlap, as ECLIPSE has it for the Moon), within 0.007 of it.
uniform float u_dusk;       // how dark the Moon's shadow has made it at the eye: 0 not at all, 1 in the full shadow
uniform vec4 u_moonAt, u_moonAx, u_moonK;   // the Moon from this world's centre, in its axes, and its radius (0: its shadow is nowhere near, and nothing is worked out); the way its shadow points, and (w) the Moon's own light — 1, but in an eclipse of the Moon; how fast the full shadow narrows along that, how fast the band of partial shadow widens, and (z + w / how far along) how much bigger than the sun the Moon looks
float ECL = 1.0;
// (The share of a disc as wide as rs left showing past one as wide as rb whose centre is d from its own: exactly.)
float discsLeft(float rs, float rb, float d){
  if (d >= rs + rb) return 1.0;
  if (d <= abs(rb - rs)) return rb >= rs ? 0.0 : 1.0 - rb * rb / (rs * rs);
  float over = rs * rs * acos(clamp((d * d + rs * rs - rb * rb) / (2.0 * d * rs), -1.0, 1.0)) + rb * rb * acos(clamp((d * d + rb * rb - rs * rs) / (2.0 * d * rb), -1.0, 1.0))
             - 0.5 * sqrt(max((rs + rb - d) * (d + rs - rb) * (d - rs + rb) * (d + rs + rb), 0.0));
  return clamp(1.0 - over / (3.14159265 * rs * rs), 0.0, 1.0);
}
float sunLeft(vec3 P){
  if (u_moonAt.w <= 0.0) return 1.0;
  vec3 q = P - u_moonAt.xyz;
  float z = dot(q, u_moonAx.xyz);                                               // how far behind the Moon, along its shadow
  if (z <= 0.0) return 1.0;
  if (u_moonK.z < 0.0) {                                                        // (not the Moon but one of the inner planets — u_moonK.z says so by its sign — which may look twice the sun's width, or half: the curve below is fitted for the Moon, so its share is worked out exactly)
    float far = u_moonK.w / -u_moonK.z;                                         // from that planet to the sun
    return discsLeft((u_moonAt.w / -u_moonK.z) / (far + z), u_moonAt.w / z, sqrt(max(dot(q, q) - z * z, 0.0)) * far / (z * (far + z)));
  }
  float x = clamp((sqrt(max(dot(q, q) - z * z, 0.0)) - u_moonAt.w + z * u_moonK.x) / (z * u_moonK.y), 0.0, 1.0);   // how far across the partial shadow: 0 at the full shadow's edge, 1 at the outer edge
  float k = u_moonK.z + u_moonK.w / z - 1.18, w = x * (1.0 - x);
  return x + w * (-0.2011 + x * (2.2174 + x * (-3.1159 + x * 1.9435)) + k * (-1.2954 + x * (2.8124 - x * 1.7207)));
}
// The light at a spot whose "up" is up. The sun is a place in space, so the hour is a matter of where on the globe
// the spot is: day under the sun, night behind the world, and a sunset along the line between. By day a white sun
// and a blue sky; at dusk a low orange sun and a mauve sky; by night what light there is comes from the moon, if
// it is up, or from high overhead.
void daylight(vec3 up){
  float sy = dot(up, u_sun), e = sy + 0.074, day = smoothstep(0.04, 0.45 + 0.20 * u_out, e), dark = smoothstep(0.03 + 0.10 * u_out, -0.20 - 0.14 * u_out, e);
  float moonUp = smoothstep(0.0, 0.25, dot(up, u_other));
  // (u_out: how far out of the air the eye is. A sunset's red is what is seen from inside the air, looking along it;
  // from outside, the line between day and night is a soft fade, the low light on it only a little warm.)
  SUNC = mix(mix(mix(vec3(1.75, 0.90, 0.42), vec3(0.78, 0.70, 0.65), u_out), vec3(1.55, 1.42, 1.25), day), mix(vec3(0.05, 0.07, 0.13), vec3(0.13, 0.16, 0.26), moonUp), dark);
  AMBC = mix(mix(vec3(0.25, 0.23, 0.33), vec3(0.30, 0.38, 0.50), day), vec3(0.050, 0.065, 0.115), dark);
  LDIR = normalize(mix(u_sun + up * (max(sy, 0.15) - sy), normalize(mix(up, u_other + up * (max(dot(up, u_other), 0.2) - dot(up, u_other)), moonUp)), dark));
  float sunUp = smoothstep(-0.10, 0.12, e), twR = smoothstep(-0.21, 0.23, e), d = smoothstep(0.0, 0.55, sunUp);
  TWI = smoothstep(0.06, 0.36, twR) * (1.0 - smoothstep(0.60, 0.98, twR));
  HAZE = mix(mix(vec3(0.060, 0.112, 0.245), vec3(0.330, 0.560, 0.820), d), vec3(0.86, 0.28, 0.09), TWI * 0.7 * (1.0 - u_out));
  ZEN = mix(mix(vec3(0.026, 0.046, 0.115), vec3(0.060, 0.160, 0.420), d), vec3(0.28, 0.14, 0.13), TWI * 0.40 * (1.0 - u_out));
  // The Moon before the sun (ECL: see sunLeft): the sun's light goes by the share of it that is hidden, and the
  // sky's own with it — to a deep twilight, not to night. The air is dark where it is in the full shadow; where it
  // is only part in it, it is lit low and warm, as at a sunset: which is the glow that stands all round the horizon
  // of a place in the full shadow, and is seen from the dark (u_dusk), not from the light. (Seen from outside the
  // air there is no warmth in it: the shadow is only dark.)
  if (ECL < 0.9995) {                               // (not 1: a share worked out at the ground's corners can reach a place a hair under 1 where there is no shadow at all)
    float lost = (1.0 - ECL) * (1.0 - dark), left = 1.0 - (1.0 - sqrt(ECL)) * (1.0 - dark);   // (lost: of the light itself; left: of colours as they are shown, which go as its root)
    SUNC *= 1.0 - lost;
    AMBC = mix(AMBC, vec3(0.085, 0.10, 0.17), lost);
    HAZE = mix(vec3(0.060, 0.085, 0.16), mix(HAZE, vec3(1.0, 0.58, 0.32), 3.0 * left * (1.0 - left) * u_dusk * (1.0 - u_out)), left); ZEN = mix(vec3(0.022, 0.034, 0.085), ZEN, left);
  }
  // …and the Earth before the sun, as the Moon has it (u_moonAx.w: the Moon's own light): the night's light is the Moon's, and goes with it.
  if (u_moonAx.w < 1.0) { float dim = 1.0 - 0.75 * dark * (1.0 - u_moonAx.w); SUNC *= dim; AMBC *= dim; HAZE *= dim; ZEN *= dim; }
}
// The ship's wash: the air it throws aside as it passes, and for a moment after. Which way it pushes at a place
// (along the map's x and z there, e and n), and how hard.
uniform vec4 u_wake[8];                 // where the ship is and has just been, from the planet's centre, and how hard its wash still blows there
uniform float u_wakeT;                  // how long since the last of those was noted
float bump(float x){ float q = 1.0 / (1.0 + x * x); return q * q; }   // (1 at nothing, falling away either side: a crest)
float tuftAt(vec2 x){ return 0.5 + 0.5 * sin(x.x * 83.0 + 2.0 * sin(x.y * 61.0)) * sin(x.y * 71.0 + 2.0 * sin(x.x * 47.0)); }   // a meadow's tussocks: 1 on one, 0 in the hollow between
vec2 wash(vec3 at, vec3 e, vec3 n){
  vec2 push = vec2(0.0);
  for (int i = 0; i < 8; i++){
    vec3 d = at - u_wake[i].xyz;
    push += normalize(vec2(dot(d, e), dot(d, n)) + 1e-4) * (u_wake[i].w * exp(-dot(d, d) / 0.16));
  }
  return push * min(1.0, 1.3 / max(length(push), 1e-4));
}
// The air between: with distance through it everything goes to the colour the sky has at the horizon, and so does
// whatever is about to sink behind the curve of the world — so the far sea and the far islands melt into the sky,
// and the horizon is a soft band, not an edge. From above the air there is little of it in the way, looking down.
// P: where a thing is, from the world's centre; rel: where it is from the eye.
float airAt(float h){ return exp(-max(h, 0.0) / ${AIR_H.toFixed(1)}); }
vec3 haze(vec3 col, vec3 P, vec3 rel){
  float d = length(rel), lp = length(P), hp = lp - u_R, he = length(u_eye) - u_R, dh = (he - hp) / ${AIR_H.toFixed(1)};
  vec3  up = P / lp, V = rel / d;
  float mean = abs(dh) < 0.02 ? airAt(hp) : (airAt(hp) - airAt(he)) / dh;       // how thick the air between is, on the whole
  float down = max(-dot(V, up) - 0.04, 0.0);                                    // how steeply it is looked down on
  // The colours the air between has are the sky's as the eye sees it, at its horizon and overhead (/sky.js: sky.haze,
  // sky.zenith, sky.twi), whichever way it is looked at. (HAZE and ZEN are by the light at the far thing's own place:
  // toward a low sun that place is in full day, away from it in night, and the far sea and the far land stood
  // day-blue, or navy, under a dusk sky.) From outside the air, with an eclipse on or the Moon's light dimmed, and on
  // any world but the Earth, HAZE and ZEN as they are.
  vec3 hzL = HAZE, znL = ZEN; float twL = TWI;
  if (u_twE.y > 0.5 && ECL >= 0.9995 && u_moonAx.w >= 1.0) { float in_ = 1.0 - u_out; hzL = mix(HAZE, u_hzE, in_); znL = mix(ZEN, u_znE, in_); twL = mix(TWI, u_twE.x, in_); }
  vec3 air = mix(znL * 0.95, hzL * mix(0.72, 1.0, exp(-14.0 * down)), exp(-4.0 * down));
  // toward the sun the horizon glows, as the sky above it does
  if (twL > 0.001 && down < 0.55) {
    vec3 vt = V - up * dot(V, up), st = u_sun - up * dot(u_sun, up);
    float az = acos(clamp(dot(normalize(vt + 1e-5), normalize(st + 1e-5)), -1.0, 1.0));
    float ember = twL * clamp(0.85 * exp(-az * 2.3) + 0.34 * exp(-az), 0.0, 1.0) * exp(-14.0 * down);
    air = mix(air, mix(vec3(0.62, 0.13, 0.05), vec3(1.08, 0.70, 0.22), exp(-az * 2.0)), ember * 0.62);
  }
  float limb = sqrt(max(he, 0.0) * (2.0 * u_R + he)) + sqrt(max(hp, 0.0) * (2.0 * u_R + hp));   // how far off a thing this high goes behind the curve
  float edge = smoothstep(0.62, 1.0, d / max(limb, 0.5));                       // going over the curve: into the horizon's own light
  vec3 result = mix(mix(col, air, 1.0 - exp(-pow(d * mean / 40.0, 1.8))), mix(air, hzL, 0.8), edge);
  // Long paths through the atmosphere above the horizon turn blue on the
  // sunlit side. A low sun gives the last strip of daylight a copper rim.
  if (u_twE.y > 0.5 && u_out > 0.0) {
    float sun = dot(up, u_sun);
    float day = smoothstep(-0.12, 0.18, sun);
    float dusk = 1.0 - smoothstep(0.0, 0.17, abs(sun + 0.01));
    float horizon = 1.0 - smoothstep(0.0, 0.56, down);
    result += u_out * ECL * horizon * (vec3(0.018,0.078,0.14) * day
            + vec3(0.19,0.067,0.018) * dusk * (0.4 + 0.6 * edge));
  }
  return mix(col, result, u_air);
}
`;
// The surface of the world: clear shallow water over coral sand, a mirror for the sky wherever it is seen at a
// slant; and the islands' ground, sand and rough.
const REAL = `// The real worlds' own pictures, as /terrain.js has them: a world's six faces side by side, 385 points to a face's
// edge. Where a place in the maps is in such a picture.
vec2 realUv(vec2 x){
  float f = clamp(floor(x.x / ${PITCH.toFixed(1)} + 3.0), 0.0, 5.0);
  vec2 st = clamp(vec2(x.x - (f - 2.5) * ${PITCH.toFixed(1)}, x.y) / (u_R * 1.5707963) + 0.5, 0.0, 1.0);
  // (Those pictures are of the true worlds, on which east is to the right of north. This world is drawn as in a
  // mirror — its right is its up crossed with its forward — so it reads them mirrored, z for -z, and what is seen
  // is the true one: the faces across x turned left for right, those across y top for bottom, those across z both
  // turned and changed for one another.)
  if (f < 1.5) st.x = 1.0 - st.x; else if (f < 3.5) st.y = 1.0 - st.y; else { st.x = 1.0 - st.x; f = 9.0 - f; }
  return vec2((f * 385.0 + 0.5 + st.x * 384.0) / 2310.0, (0.5 + st.y * 384.0) / 385.0);
}
// The same place among its face's cells, 384 to a face's edge, as those pictures lie: xy, in cells; z, which face.
vec3 realCell(vec2 x){
  float f = clamp(floor(x.x / ${PITCH.toFixed(1)} + 3.0), 0.0, 5.0);
  vec2 st = clamp(vec2(x.x - (f - 2.5) * ${PITCH.toFixed(1)}, x.y) / (u_R * 1.5707963) + 0.5, 0.0, 1.0);
  if (f < 1.5) st.x = 1.0 - st.x; else if (f < 3.5) st.y = 1.0 - st.y; else { st.x = 1.0 - st.x; f = 9.0 - f; }
  return vec3(st * 384.0, f);
}
`;
const CLOUD_GRAIN = 0.42;           // the size of the clouds' noise, flying: sky.js's FLY.cldScale
// The clouds' shadows on the ground and the sea. The cloud deck is sky.js's: a field of noise in a frame the wind
// turns slowly round the planet (u_wind: that turn now). A shadow lies where the line from the ground to the sun
// goes through the deck: so the shadows are under the clouds that are seen, a little down-sun of them, and slide
// over the land as the clouds drift. The ground and the sea look the deck up in a picture of it (u_clouds: see
// /earth-life.js); the plants, which are lit at their corners, work the noise out — its first three octaves.
const SHADE_AT = `uniform mat3 u_wind; uniform float u_shade;   // u_shade: how much of the sun a cloud keeps off (0: there are no shadows)
// Where the line from P (a place, from the planet's centre) to the sun crosses the middle of the deck, in the clouds' frame.
vec3 deckOver(vec3 P){
  float b = dot(P, u_sun), rc = u_R + ${(BASE - SEA + 0.65).toFixed(2)};
  return u_wind * (P + u_sun * (sqrt(max(b * b - dot(P, P) + rc * rc, 0.0)) - b));
}
`;
const SHADOWS = SHADE_AT + `float cloudHash(vec3 p){
  p = floor(p); p -= 289.0 * floor(p / 289.0);
  float n = mod((p.x * 34.0 + 1.0) * p.x + p.y, 289.0);
  n = mod((n * 34.0 + 1.0) * n + p.z, 289.0);
  n = mod((n * 34.0 + 1.0) * n, 289.0);
  return fract(n * (1.0 / 41.0) + n * n * (1.0 / 83521.0));
}
float cloudNoise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cloudHash(i), cloudHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(cloudHash(i + vec3(0.0, 1.0, 0.0)), cloudHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(cloudHash(i + vec3(0.0, 0.0, 1.0)), cloudHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(cloudHash(i + vec3(0.0, 1.0, 1.0)), cloudHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
// How much of the sun reaches P: 1 in the open, less under a cloud.
float sunThrough(vec3 P){
  float sy = dot(normalize(P), u_sun);
  if (u_shade <= 0.0 || sy < 0.03) return 1.0;
  vec3 q = deckOver(P) * ${CLOUD_GRAIN.toFixed(2)};
  const mat3 turn = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
  float n = 0.5 * cloudNoise(q); q = turn * q * 2.03; n += 0.25 * cloudNoise(q); q = turn * q * 2.01; n += 0.125 * cloudNoise(q) + 0.031;
  return 1.0 - u_shade * smoothstep(0.44, 0.60, n) * smoothstep(0.03, 0.24, sy);
}
`;
// The clouds' shadow, as it is seen from height. From the ground a cloud's shadow is wide and soft, and there that
// is right. From far above the deck it left the clouds lying flat on the world: a smudge under each, and dark water
// showing between a cloud's own dots. So from SHADOW_FROM units up, coming in by twice that, the shadow has an edge
// (the deck's picture read through a narrow step, from where a cloud begins to be drawn to where it is drawn whole);
// a cloud keeps more of the sun off; and where the eye's own line to a place goes through cloud, the shadow there is
// lifted — which is drawing, not light: the cloud stays white, and its shadow lies beside it, down-sun of it by as
// much as the deck is high. That is what shows the deck standing over the world.
// It is a second pair of programs, the sea's and the ground's, used only from that height (a test made while
// drawing is paid for at every point, whichever way it falls: so the work is not put into the pair that draws the
// low frames, and below that height a frame costs what it did). Start linking during loading. Until both
// are ready the plain pair draws everything, with a second for the new shadow to come in (u_deep).
const SHADOW_FROM = 15;
const SUN_THROUGH = `float sunThrough(vec3 P){
  float sy = dot(normalize(P), u_sun);
  if (u_shade <= 0.0 || sy < 0.03) return 1.0;
  vec3 d = deckOver(P), a = abs(d); float f; vec2 t;                            // which face of the picture, and where on it
  if (a.x >= a.y && a.x >= a.z) { f = d.x > 0.0 ? 0.0 : 1.0; t = d.yz / a.x; }
  else if (a.y >= a.z)          { f = d.y > 0.0 ? 2.0 : 3.0; t = d.zx / a.y; }
  else                          { f = d.z > 0.0 ? 4.0 : 5.0; t = d.xy / a.z; }
  float deck = texture2D(u_clouds, vec2((f * 193.0 + 0.5 + (t.x * 0.5 + 0.5) * 192.0) / 1158.0, (0.5 + (t.y * 0.5 + 0.5) * 192.0) / 772.0)).r;   // (the top quarter of that picture)
  return 1.0 - u_shade * smoothstep(0.04, 0.55, deck) * smoothstep(0.03, 0.24, sy);
}
`;
const SUN_THROUGH_DEEP = `uniform float u_deep;                                  // how far that shadow has come in since its programs were made, 0 to 1
float deckAt(vec3 d){
  vec3 a = abs(d); float f; vec2 t;                                              // which face of the picture, and where on it
  if (a.x >= a.y && a.x >= a.z) { f = d.x > 0.0 ? 0.0 : 1.0; t = d.yz / a.x; }
  else if (a.y >= a.z)          { f = d.y > 0.0 ? 2.0 : 3.0; t = d.zx / a.y; }
  else                          { f = d.z > 0.0 ? 4.0 : 5.0; t = d.xy / a.z; }
  return texture2D(u_clouds, vec2((f * 193.0 + 0.5 + (t.x * 0.5 + 0.5) * 192.0) / 1158.0, (0.5 + (t.y * 0.5 + 0.5) * 192.0) / 772.0)).r;   // (the top quarter of that picture)
}
float sunThrough(vec3 P){
  float sy = dot(normalize(P), u_sun);
  if (u_shade <= 0.0 || sy < 0.03) return 1.0;
  float high = u_deep * smoothstep(${SHADOW_FROM.toFixed(1)}, ${(2 * SHADOW_FROM).toFixed(1)}, length(u_eye) - u_R);
  float sh = smoothstep(mix(0.04, 0.02, high), mix(0.55, 0.43, high), deckAt(deckOver(P)));
  vec3 v = normalize(u_eye - P); float b = dot(P, v), rc = u_R + ${(BASE - SEA + 0.65).toFixed(2)};
  sh *= 1.0 - 0.74 * high * smoothstep(0.02, 0.34, deckAt(u_wind * (P + v * (sqrt(max(b * b - dot(P, P) + rc * rc, 0.0)) - b))));   // (the deck where the eye's line to the place goes through it)
  return 1.0 - (u_shade - 0.11 * high) * sh * smoothstep(0.03, 0.24, sy);
}
`;
const SHADOWS_FS = SHADE_AT + `uniform sampler2D u_clouds;
` + SUN_THROUGH + `// Under the clouds in that picture, three more of the same size, laid out as /terrain.js's pictures are but half as
// fine (see /earth-life.js): what the mountains do to the light. Where a place (d: its direction from the planet's
// centre) is in the one numbered band: found as /terrain.js finds a place (the true Earth's z is this world's -z).
vec2 ridgeUv(vec3 d, float band){
  vec3 a = abs(d); float f; vec2 t;
  if (a.x >= a.y && a.x >= a.z) { if (d.x > 0.0) { f = 0.0; t = vec2(d.z, d.y) / d.x; } else { f = 1.0; t = vec2(d.z, -d.y) / d.x; } }
  else if (a.y >= a.z)          { if (d.y > 0.0) { f = 2.0; t = vec2(d.x, d.z) / d.y; } else { f = 3.0; t = vec2(-d.x, d.z) / d.y; } }
  else                          { if (d.z < 0.0) { f = 4.0; t = vec2(d.x, d.y) / -d.z; } else { f = 5.0; t = vec2(-d.x, d.y) / d.z; } }
  t = atan(t) * 0.6366198 + 0.5;
  return vec2((f * 193.0 + 0.5 + t.x * 192.0) / 1158.0, (band * 193.0 + 0.5 + t.y * 192.0) / 772.0);
}
// The mountains' shadows, when the sun is low. The sun stands over the equator, so everywhere it rises and sets along
// the parallel; bands 1 and 2 hold, for each place, how high the ground stands against the sky looking along the
// parallel each way (the sine of that angle, 1 for 0.5). A place is in shadow while the sun is lower than that: so
// the shadows lie long at sunrise, draw in as the sun climbs, and reach out the other way toward evening, without a
// jump — nothing moves but the sun. Their edges are soft. Toward the poles, where the sun goes round the sky low,
// there are none.
float ridgeShade(vec3 P){
  vec3 d = normalize(P);
  float sy = dot(d, u_sun), side = dot(u_sun, vec3(-d.z, 0.0, d.x)) / max(length(d.xz), 1e-3);
  if (u_shade <= 0.0 || sy > 0.56 || sy < -0.12 || abs(d.y) > 0.98) return 1.0;
  float h = 0.5 * texture2D(u_clouds, ridgeUv(d, side > 0.0 ? 1.0 : 2.0)).r;
  float shadow = smoothstep(sy - 0.03, sy + 0.03, h) * smoothstep(0.012, 0.035, h);
  return 1.0 - 0.85 * shadow * smoothstep(-0.12, -0.03, sy) * smoothstep(0.0, 0.25, abs(side)) * (1.0 - smoothstep(0.90, 0.98, abs(d.y)));
}
// The lie of the land (band 3): whether a place stands above the country round it or below — a ridge, or a hollow —
// from -1 to 1. Seen from above, the land's relief is told by it: the valleys a little darker, the heights lighter.
float lieOf(vec3 d){ return u_shade > 0.0 ? texture2D(u_clouds, ridgeUv(d, 3.0)).r * 2.0 - 1.0 : 0.0; }
// (The plants, lit at their corners, read the same picture where the machine lets a vertex shader read one — nearly
// all do; where it does not they work the clouds' noise out themselves, as they did, and no mountain shades them.)
`;
// Whether the GPU will say how fine a pattern lies on the screen (it nearly always will): the ground's facets are
// drawn only where it does, since they must fade out before they are too fine to draw steadily.
const SHADOWS_VS = gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) > 0 ? SHADOWS_FS : SHADOWS + "float ridgeShade(vec3 P){ return 1.0; }\n";
const LIGHT_BANDS = 5;               // how many pictures lie one above another in /terrain/lights.png: the towns' lights, the sea's ice, the lakes, the reefs, the snow
// Reading those pictures, for any shader that has u_lights (the ground's and the sea's; the grass's, which keeps its
// blades out of the lakes): where a place is in the k-th of them, and how far it is from a real lake's shore — under
// nothing, in the lake. Whoever uses it declares u_lights, and asks nothing of it until u_lit is 1.
const LIGHTS_GLSL = `vec2 bandUv(vec2 uv, float k){ return vec2(uv.x, (k + uv.y) / ${LIGHT_BANDS.toFixed(1)}); }
float lakeShore(vec2 uv){ return (texture2D(u_lights, bandUv(uv, 2.0)).r - 0.5) * 1.5; }
`;
const FINE = !!gl.getExtension("OES_standard_derivatives");
const FS_HEAD = (FINE ? "#extension GL_OES_standard_derivatives : enable\n" : "") + "precision highp float;\n";
// What the real land is at a place, and what colour: the part of the ground's shader (realShade) that the grass's
// (GRASS_VS) shares with it, so that a blade is the colour of the ground it stands on. Whoever uses it declares
// u_earth, u_biome and u_life, and ramp(). Nothing in it asks how fine a pattern lies on the screen: a vertex
// shader can run it.
const COUNTRY_GLSL = `// What kind of country a place of the real land is, and (returned) its colour before anything is drawn on it. P: the
// place in the map (y its height); upv: straight up there; steep: 1 less how nearly level it lies; v3: a fine number
// of the place's own, 0..1 (the ground gives the turf picture's there; 0.5 is its mean). What it finds it leaves in K_….
vec4 K_e; vec3 K_wood; float K_m, K_lat, K_v1, K_v2, K_g, K_warm, K_conifer, K_leafy, K_arid, K_tundra, K_savanna, K_level, K_rocky, K_beach, K_snow, K_run, K_off = -9.0, K_was = ${(EARTH_WAS / EARTH_TALL).toFixed(4)}; vec3 K_true; vec4 K_hue;   // (K_true: the land's true colour at the place, as read; K_hue: what its colour close to is turned toward, and how far that is to be trusted: see hueOf)   // (K_off: how far off the shore the place is, where the ground's corners tell it — the built ground's, and the grass on it; else -9)
vec3 K_rk = vec3(0.0); float K_close = 0.0, K_high = 0.0;   // (K_high: how much of a high plateau the place is. Rock seen close, from the ground's own shader; else nothing: the rock's face there, its tilt and its shade, and how much of the rock is such faces: see rockFace)
// What the land's colour close to is to be turned toward, from its true colour t there: that colour's hue at a
// brightness of 1, with a little of its darkness; and (w) how far to trust it: not where it is grey or white.
vec4 hueOf(vec3 t){
  float hi = max(t.r, max(t.g, t.b)), lo = min(t.r, min(t.g, t.b));
  vec3 seen = t * t * 1.30 + 0.012;
  float real = dot(seen, vec3(0.30, 0.59, 0.11));
  return vec4(seen / real * mix(1.0, clamp(real / 0.40, 0.55, 1.25), 0.35), smoothstep(0.08, 0.25, (hi - lo) / max(hi, 0.02)));
}
// How steep a face of the real land was when the land stood EARTH_WAS times taller than life, from how steep it is
// drawn (both as 1 less how nearly level the face lies): its slope was K_was times what it is now — K_was, how many
// times taller the ground stood there: EARTH_WAS / EARTH_TALL, but for the small islands that were held lower, which
// the built ground's corners say (see buildGround) and the far land's picture does not.
float steepWas(float s){ float c = 1.0 - s; return 1.0 - c / sqrt(c * c + K_was * K_was * (1.0 - c * c)); }
vec3 countryAt(vec3 P, vec3 upv, float steep, float v3){
  float drawn = steep; steep = steepWas(steep);        // (what kind of place it is goes by the slope it had; the beach's reach, below, by the face as it is drawn)
  vec2 uv = realUv(P.xz);
  vec4 e = texture2D(u_earth, uv), bi = mix(vec4(0.0, 0.0, 0.5, 0.0), texture2D(u_biome, vec2(uv.x, uv.y * mix(1.0, 0.6660900, u_tint))), u_life);
  // (the land's true colour there, once it has come (u_hue is over 0 from then): it lies under the biomes in the same
  // picture, half as fine. The built ground has K_hue already, from its corners: see LAND_VS.)
#ifndef K_GIVEN
  float face = floor(uv.x * 6.0);
  K_true = u_hue > 0.0 ? texture2D(u_biome, vec2((face * 193.0 + 0.5 + (uv.x * 2310.0 - face * 385.0 - 0.5) * 0.5) / 2310.0, (385.5 + (uv.y * 385.0 - 0.5) * 0.5) / 578.0)).rgb : vec3(0.5);
  K_hue = hueOf(K_true);
#endif
  float m = max(P.y - u_sea, 0.0) / ${EARTH_UP.toExponential(6)}, lat = abs(upv.y);
  vec3 q = upv * u_R;
  float v1 = noise3(q * 0.9), v2 = noise3(q * 4.3 + 7.0);
  float g = clamp(e.b + 0.20 * (v1 - 0.5) + 0.12 * (v2 - 0.5) + 0.06 * (v3 - 0.5), 0.0, 1.0);
  float warm = 1.0 - smoothstep(0.42, 0.74, lat + m / 14000.0);
  // what kind of country it is, one kind running raggedly into the next
  float ragged = 0.40 * (v2 - 0.5) + 0.15 * (v3 - 0.5);
  float conifer = ramp(0.32, 0.62, bi.r + ragged), leafy = ramp(0.32, 0.62, bi.g + ragged);
  float arid = clamp(bi.b * 2.0 - 1.0, 0.0, 1.0), tundra = clamp(1.0 - bi.b * 2.0, 0.0, 1.0), savanna = bi.a;
  float sg = smoothstep(0.08, 0.27, g), cold = smoothstep(0.52, 0.80, lat);
  float level = 1.0 - ramp(0.02, 0.10, steep), rocky = smoothstep(0.11 + 0.09 * sg, 0.30 + 0.20 * sg, steep);   // (in bare country there is no soil to hide the rock, and it shows on gentler slopes)
  vec3 bare = mix(vec3(0.76, 0.58, 0.35), vec3(0.50, 0.46, 0.39), cold);
  bare = mix(bare, vec3(0.62, 0.42, 0.29), 0.45 * smoothstep(0.45, 0.75, v1) * warm);
  bare = mix(bare, vec3(0.58, 0.38, 0.26), 0.70 * ramp(700.0, 1900.0, m) * (1.0 - cold));   // (bare uplands of the warmer latitudes: ochre and red, the earth of mesas, not a beach's sand)
  vec3 dry = mix(vec3(0.46, 0.46, 0.31), vec3(0.64, 0.57, 0.31), warm);
  vec3 grass = mix(vec3(0.29, 0.40, 0.19), vec3(0.34, 0.50, 0.16), warm);
  vec3 wood = mix(vec3(0.13, 0.25, 0.14), vec3(0.09, 0.31, 0.08), warm);
  vec3 alb = mix(bare, dry, sg);
  alb = mix(alb, grass, smoothstep(0.27, 0.50, g));
  // The high plateaux: stony brown where they are bare and, wherever anything grows, the tawny brown of a steppe in
  // March. (Under the sun this ground is shown half as bright again as its colour here, so that anything paler than
  // this is cream on the screen: the plateaux were a pale sand four kilometres up. Green enough for pasture, it is
  // green still: see countryDrawn.)
  K_high = ramp(1500.0, 3600.0, m);
  alb = mix(alb, mix(vec3(0.27, 0.20, 0.13), vec3(0.23, 0.18, 0.10), sg), 0.85 * K_high);
  // A beach. How far off the sea is (run): the built ground's corners tell it, and the grass's sods after them
  // (K_off: see shoreOff), so that the sand and the grass's edge are one line, and it runs with the shore. Where
  // nothing tells it (the land the sea's surface paints from far off): the ground's height over its slope — if it
  // runs on down as it slopes here, the water is that far away. Sand lies on the
  // last twentieth to seventh of a unit of that, more in one place than another, wherever the shore is low and not a cliff.
  // (Only land within 32 m of the sea's level can be a beach: the rest of the world, and every blade of its grass, is spared the working out.)
  float beach = 0.0, run = 9.0;
  if (m < 32.0) {
    float lie = 1.0 - drawn, strand = 0.07 + 0.09 * v2;   // (a height as it is drawn over the lie as it is drawn: the level distance to the water)
    run = K_off > -8.0 ? K_off : max(P.y - u_sea, 0.0) * lie / max(sqrt(max(1.0 - lie * lie, 0.0)), 0.008);
    beach = (1.0 - smoothstep(0.50 * strand, strand, run)) * (1.0 - smoothstep(18.0, 32.0, m)) * (1.0 - smoothstep(0.30, 0.55, steep)) * (1.0 - smoothstep(0.80, 0.93, lat));
  }
  // Snow. Where it really lay in March (the fifth of u_lights' pictures: for how much of the month the ground was
  // under it), with a ragged edge; and on high ground above a snow line — for the mountains are finer than that
  // picture — a line that is lower the further from the equator, and much higher wherever the picture says the
  // country was bare (so that Tibet, which is high and dry, is not all white). Less of it on a steep face. Until
  // that picture has come: by latitude and height alone, as it was.
  float line = mix(5200.0, -400.0, smoothstep(0.45, 0.96, lat)), lying = 0.0;
  if (u_lit > 0.5) {
    float days = texture2D(u_lights, bandUv(uv, 4.0)).r;
    lying = smoothstep(0.30, 0.60, days + 0.34 * (v2 - 0.5) + 0.12 * (v3 - 0.5));
    line = mix(5200.0, 1000.0, smoothstep(0.30, 0.90, lat)) + 2400.0 * (1.0 - smoothstep(0.25, 0.75, days)) * smoothstep(0.15, 0.45, lat);
  }
  float snow = max(max(smoothstep(line - 400.0, line + 500.0, m + 900.0 * (v2 - 0.5)), lying) * (1.0 - 0.6 * smoothstep(0.35, 0.70, steep)), smoothstep(0.35, 0.65, e.a));
  K_e = e; K_wood = wood; K_m = m; K_lat = lat; K_v1 = v1; K_v2 = v2; K_g = g; K_warm = warm; K_conifer = conifer; K_leafy = leafy; K_arid = arid; K_tundra = tundra; K_savanna = savanna; K_level = level; K_rocky = rocky; K_beach = beach; K_snow = snow; K_run = run;
  return alb;
}
// Where a place lies in its face of the world's maps, for the facets (which are laid from the middle of each face); and the
// coarser facets' own lie over that — turned, 10 of the picture's tiles to a face (the fields, the dunes, the rock).
vec2 faceLoc(vec3 P){ return vec2(P.x - (clamp(floor(P.x / ${PITCH.toFixed(1)} + 3.0), 0.0, 5.0) - 2.5) * ${PITCH.toFixed(1)}, P.z); }
vec2 coarse(vec2 c){ return mat2(0.8, 0.6, -0.6, 0.8) * c * ${(10 * 32 / (2 * planet.half)).toFixed(7)}; }
// …and what is drawn on that country, seen close: alb as countryAt left it (and its K_…), made pasture, fields with their
// crops and hedges, dunes, lichen, rock, beach, snow, and the shade (or, from far, the crowns) of forest. turf: the turf
// picture's grain at the place (0.5: its mean); f1, f2: the facets there at the two sizes, w1, w2 how much each is to be
// seen and a1, a2 how soft its edges are (see facets); dist: how far off the place is seen from. It leaves K_farm,
// K_hedge, K_tilled, K_forest, K_crown and K_erg.
float K_farm, K_hedge, K_tilled, K_forest, K_crown, K_erg;
vec3 countryDrawn(vec3 alb, float steep, float turf, vec4 f1, vec4 f2, float w1, float w2, float a1, float a2, float dist){
  steep = steepWas(steep);
  vec4 e = K_e; vec3 wood = K_wood;
  float m = K_m, lat = K_lat, v1 = K_v1, v2 = K_v2, g = K_g, warm = K_warm, conifer = K_conifer, leafy = K_leafy, arid = K_arid, tundra = K_tundra, savanna = K_savanna, level = K_level, rocky = K_rocky, erg = 0.0, beach = K_beach, snow = K_snow;
  K_hedge = K_tilled = 0.0;
  alb = mix(alb, mix(vec3(0.21, 0.36, 0.15), vec3(0.22, 0.45, 0.11), warm), ramp(0.55, 0.85, g));   // lush pasture, where it is as green as that
  alb *= mix(1.0 + 0.05 * (turf - 0.5), 0.84 + 0.32 * turf, 1.0 - arid);       // the grain of grass, and a fainter one of sand
  // farmland: the gentle, green-enough country of the grasslands outside the tropics' savanna — in patches, fields
  float farm = u_life * (1.0 - max(conifer, leafy)) * (1.0 - arid) * (1.0 - tundra) * (1.0 - savanna) * ramp(0.22, 0.38, g) * level
             * (1.0 - ramp(0.80, 0.88, lat)) * (1.0 - ramp(1200.0, 2200.0, m)) * ramp(0.30, 0.50, v1);
  if (farm > 0.0) {
    // Farmland: no fields are drawn, and no hedges, and nothing with an edge. Over the cast of crops the country
    // ripens in long sweeps, tens of miles across — straw-gold at the heart of the farmed country, deeper green
    // toward its margins — each running into the next. (By the noise that says where farmland is at all: nothing new is worked out.)
    float n = v1 + 0.30 * (v2 - 0.5);
    alb = mix(alb, vec3(0.38, 0.43, 0.18), 0.45 * farm);
    alb = mix(alb, vec3(0.55, 0.49, 0.22), 0.34 * farm * smoothstep(0.50, 0.82, n));
    alb = mix(alb, vec3(0.21, 0.40, 0.12), 0.28 * farm * (1.0 - smoothstep(0.38, 0.62, n)));
  }
  // dry country: a sand sea's dunes are facets, each a shade of its own; stony desert is dotted with dark scrub and stones
  if (arid > 0.0) {
    erg = ramp(0.40, 0.62, v1);
    alb *= mix(vec3(1.0), vec3(0.86, 0.80, 0.74), arid * (1.0 - erg));    // (stony desert: gravel and rock, darker and browner than a sand sea)
    // (A sand sea is all one sand: its dunes are told by the light on their faces, not by a shade to each, which was a
    // quilt from above. And its colour is a quarter darker than it was: under a high sun the old one was past the
    // screen's white, a pale lemon with no shape in it.)
    alb *= (1.0 - 0.26 * arid * erg) * (1.0 - 0.34 * arid * (1.0 - erg) * step(0.62, f1.a) * ramp(0.76, 0.76 + a1, f1.b) * w1);
  }
  // cold country: mottled with moss and lichen
  if (tundra > 0.0) alb = mix(alb, mix(vec3(0.36, 0.31, 0.20), vec3(0.27, 0.34, 0.20), f1.a), 0.55 * tundra * w1 * (1.0 - 0.75 * K_high));   // (less of it on the high plateaux, which are stone and steppe, not moss)
  if (rocky > 0.0) {
    float far = 1.0 - K_close;                                              // (close to, rock's faces are worked out, sharp-edged however near: the facets' picture, soft and stepped seen that near, gives way)
    vec3 rock = mix(vec3(0.45, 0.41, 0.37), vec3(0.53, 0.38, 0.27), 0.80 * warm * arid) * (0.8 + 0.4 * v2) * (1.0 + far * (0.30 * (f2.a - 0.5) * w2 + 0.18 * (f1.a - 0.5) * w1) + 0.24 * K_close * K_rk.z);
    rock *= 1.0 - 0.12 * far * w2 * (1.0 - ramp(0.0, 0.10 + a2, f2.b));              // (a crease where one face of it meets the next)
    alb = mix(alb, rock, rocky);
  }
  // a beach: pale sand in warm country, grey sand and shingle in cold; darker where the sea has just been. A cliff stands in the water as rock.
  if (beach > 0.0) alb = mix(alb, mix(vec3(0.52, 0.50, 0.45), vec3(0.78, 0.69, 0.51), warm) * (0.90 + 0.20 * turf) * mix(0.66, 1.0, smoothstep(0.002, 0.014, K_run)), beach);
  alb = mix(alb, vec3(0.90, 0.93, 0.97) * (1.0 + 0.05 * (f2.a - 0.5) * w2), snow);
  // Forest, where the country is forest, below the tree line and off the steepest ground. Close by, its trees are
  // drawn themselves; further off they are painted: each cell of the facets a crown, the more of its cell the
  // denser the forest, with the ground's shade between the crowns — or its snow, which is bright under a spruce.
  float forest = u_life * max(conifer, leafy) * ramp(0.20, 0.42, g) * (1.0 - ramp(0.28, 0.50, steep)) * (1.0 - beach) * (1.0 - ramp(0.35, 0.65, e.a)), crown = 0.0, painted = ramp(7.0, 20.0, dist);
  if (forest > 0.0) {
    float timber = mix(3900.0, 1000.0, smoothstep(0.30, 0.93, lat));
    forest *= 1.0 - ramp(timber - 400.0, timber + 300.0, m + 500.0 * (v2 - 0.5));
    float needles = conifer / max(conifer + leafy, 1e-3);
    vec3 crownc = mix(wood, vec3(0.050, 0.125, 0.075), needles), under = alb * mix(0.80, 0.96, snow);
    float grove = smoothstep(0.22, 0.70, v1);
    float density = (0.27 + 0.73 * ramp(0.30, 0.75, g)) * mix(0.56, 1.0, grove);
    float open = mix(0.67, 0.035, density * mix(1.0, 0.94, needles));
    // The lighter, younger outer crowns surround the deeper forest green.
    crownc *= mix(vec3(1.21,1.16,0.98), vec3(0.77,0.89,0.92), grove);
    crownc += vec3(0.042,0.050,0.015) * smoothstep(0.43,0.78,v2) * (1.0 - snow);
    crown = ramp(open - a1, open + a1, f1.b) * painted;
    alb = mix(alb, mix(mix(under, crownc, (1.0 - open) * (1.0 - open) * painted), mix(under, crownc * (0.60 + 0.80 * f1.a), crown), w1), forest);
    // Close to, where the crowns are not painted (the trees themselves stand there), the floor of a forest: leaf litter,
    // dark and brown with a little of the wood's own green, the turf's grain in it, and a soft dapple of shade. It was
    // the grass's green, and a forest was a lawn with trees stood on it.
    float floor_ = forest * (1.0 - painted) * (1.0 - snow);
    alb = mix(alb, mix(vec3(0.150, 0.125, 0.060), wood * 1.25, 0.45) * (0.72 + 0.56 * turf) * (1.0 - 0.26 * smoothstep(0.38, 0.66, v2)), (0.55 + 0.38 * grove) * floor_);
  }
  // savanna: tawny grass, dotted with flat-topped trees
  if (savanna > 0.0) alb = mix(alb, vec3(0.07, 0.15, 0.05), u_life * savanna * (1.0 - forest) * level * ramp(0.20, 0.40, g) * step(0.70, f1.a) * ramp(0.42, 0.42 + a1, f1.b) * w1 * painted);
  // Close to, the country takes its hue from the land's true colour there, keeping the light and dark of all that is
  // drawn on it: so it is the colour close to that it is from afar. Not on snow, sand or bare rock.
  alb = mix(alb, K_hue.rgb * dot(alb, vec3(0.30, 0.59, 0.11)), 0.40 * u_hue * K_hue.a * (1.0 - snow) * (1.0 - beach) * (1.0 - 0.7 * rocky));
  K_farm = farm; K_forest = forest; K_crown = crown; K_erg = erg;
  return alb;
}
`;
// The rivers' reading (see SURFACE, where the ground draws them), apart so that the grass can ask it too and keep its
// blades out of them. It declares nothing: whoever uses it declares u_waters, and has realCell (REAL).
const RIVERS_GLSL = `vec2 onEdge(float p){ p *= 0.0625; return p < 1.0 ? vec2(p, 0.0) : p < 2.0 ? vec2(1.0, p - 1.0) : p < 3.0 ? vec2(3.0 - p, 1.0) : vec2(0.0, 4.0 - p); }
float toLine(vec2 q, vec2 a, vec2 b){ vec2 ab = b - a, aq = q - a; return length(aq - ab * clamp(dot(aq, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0)); }
// A river's course across a cell is a curve, not a line ruled from edge to edge (which gave it a corner at every
// edge). At each edge it runs the way the river is going there, which the cell's fourth number tells (one of sixteen
// ways round, for each of its first two crossings: see /earth-life.js, where it is worked out from the cells either
// side). The two cells that share a crossing are told the same line, so the course runs on smoothly from one into
// the next; a river the data draws straight stays straight, and one it turns is turned.
// toCurve: how far q is from the curve from a (leaving along ta) to b (leaving along tb): the nearest place on it is
// sought from the nearest of five places along it.
vec2 wayOf(vec2 v){ return v / max(length(v), 1e-4); }
vec2 way16(float n){ return vec2(cos(n * 0.3926991), sin(n * 0.3926991)); }
float toCurve(vec2 q, vec2 a, vec2 ta, vec2 b, vec2 tb){
  vec2 ab = b - a; float l = 0.36 * length(ab) + 0.04, t = 0.1, dn = 9.0;
  vec2 c1 = a + ta * l, c2 = b + tb * l, A = ab + 3.0 * (c1 - c2), B = 3.0 * (a - 2.0 * c1 + c2), C = 3.0 * (c1 - a);   // (the curve is ((A t + B) t + C) t + a)
  for (int i = 0; i < 5; i++) { float u = 0.1 + 0.2 * float(i); vec2 p = ((A * u + B) * u + C) * u + a - q; float e = dot(p, p); if (e < dn) { dn = e; t = u; } }
  for (int i = 0; i < 2; i++) { vec2 p = ((A * t + B) * t + C) * t + a, v = (3.0 * A * t + 2.0 * B) * t + C; t = clamp(t - dot(p - q, v) / max(dot(v, v), 1e-6), 0.0, 1.0); }
  return length(((A * t + B) * t + C) * t + a - q);
}
// How far q (a place in a cell, 0..1 across it) is from the bank of the cell's river, in cells: under 0 in the water. k: what the cell holds.
float riverOf(vec2 q, vec4 k){
  float wide = floor(k.b / 80.0), third = k.b - 80.0 * wide, r;
  float w2 = floor(k.a / 16.0); vec2 a = onEdge(k.r - 1.0), ta = way16(k.a - 16.0 * w2);
  if (k.g < 0.5) r = toCurve(q, a, ta, vec2(0.5), vec2(0.0));                                    // it rises or ends here
  else {
    vec2 b = onEdge(k.g - 1.0), tb = way16(w2);
    if (third < 0.5) r = toCurve(q, a, ta, b, tb);
    else { vec2 e = onEdge(third - 1.0), m = (a + b + e) / 3.0; r = min(toCurve(q, a, ta, m, vec2(0.0)), min(toCurve(q, b, tb, m, vec2(0.0)), toCurve(q, e, wayOf(m - e), m, vec2(0.0)))); }   // two rivers meet
  }
  return r - (0.060 + 0.035 * wide);
}
vec4 cellAt(vec2 c, float f){ return floor(texture2D(u_waters, vec2((f * 385.0 + c.x + 0.5) / 2310.0, (c.y + 0.5) / 385.0)) * 255.0 + 0.5); }
float riverIn(vec2 g, vec2 c, float f){
  if (min(c.x, c.y) < 0.0 || max(c.x, c.y) > 383.0) return 9.0;
  vec4 k = cellAt(c, f);
  return k.r < 0.5 ? 9.0 : riverOf(g - c, k);
}
// How far a place in the maps is from a river's bank, in cells (9: no river is near). bend: a little by which the
// place is moved first, so that a river has small bends of its own and is not ruled from edge to edge. lakes: left
// 1 if a lake's shore may be near, else 0. (A cell with no river says in its blue what is near it — 251, a river
// in a cell beside it; 252, a lake; 253, both — so most of the land looks no further than its own cell.)
float riverAt(vec2 x, vec2 bend, out float lakes){
  vec3 gc = realCell(x);
  vec2 g = gc.xy + bend, c = clamp(floor(g), 0.0, 383.0);
  vec4 k = cellAt(c, gc.z);
  float r = 9.0;
  lakes = 1.0;
  if (k.r > 0.5) r = riverOf(g - c, k);
  else { lakes = step(251.5, k.b); if (k.b < 250.5 || (k.b > 251.5 && k.b < 252.5)) return 9.0; }   // (no river in it or beside it)
  vec2 q = g - c, s = step(0.5, q) * 2.0 - 1.0, near = min(q, 1.0 - q);
  if (near.x < 0.17) r = min(r, riverIn(g, c + vec2(s.x, 0.0), gc.z));          // the cells beside, where it is near enough to them for their river to reach it
  if (near.y < 0.17) r = min(r, riverIn(g, c + vec2(0.0, s.y), gc.z));
  if (max(near.x, near.y) < 0.17) r = min(r, riverIn(g, c + s, gc.z));
  return r;
}
`;
const SURFACE = STONE_GLSL + IMAGE_LIGHT + REAL + SHADOWS_FS + `uniform vec2 u_cloud;      // the cloud base's height over the sea, and how far its clouds have drifted
uniform sampler2D u_turf;
float waterGloss = 0.0;
// The Earth's life (see /earth-life.js): the facets, what grows where, and the towns' lights by night; u_life is 1
// once they are in.
uniform sampler2D u_detail, u_biome, u_lights; uniform float u_life;
uniform float u_hue;         // how far the land close to has turned to its true colour's hue: 0 to 1 over a few seconds from when that comes
uniform float u_tint;        // 1 once the land's true colour has come: it lies under the biomes in u_biome's picture, which is then 578 rows high, not 385
uniform float u_lit;         // 1 once the lights' picture has come (till then nothing in it is asked for: an empty picture would read as a lake everywhere)
${LIGHTS_GLSL}
// The rivers (u_waters: see /earth-life.js): for each cell of the grid a river crosses, where it meets the cell's
// edge — one, two or three places, each so many sixteenths of a cell round the edge. A river is drawn from one to
// the other, as wide as it is, and so runs unbroken from cell to cell however near it is seen: far thinner than
// the grid, which a picture of the river itself could not be.
uniform sampler2D u_waters;
${RIVERS_GLSL}// One look at the facets. c: where, in cells; keep: how much of them is wanted there at most. Leaves w, how much of
// them can be seen there (none, once a cell is only a pixel or two across), and aa, how wide an edge must be drawn
// to be smooth. Returns a cell's tilt (x, y: 0.5 is level), how far from its edge (z: 0 on it), and its own number (w).
#define ramp(a, b, x) clamp(((x) - (a)) / ((b) - (a)), 0.0, 1.0)
vec4 facets(vec2 c, float keep, out float w, out float aa){
${FINE ? `  vec2 cx = dFdx(c), cy = dFdy(c);
  float pc = sqrt(max(dot(cx, cx), dot(cy, cy)));
  w = u_life * keep * (1.0 - ramp(0.14, 0.42, pc)); aa = 2.0 * pc + 0.004;
  if (w <= 0.0) return vec4(0.5);                                              // (too fine to be seen: not looked up)
  return texture2D(u_detail, c * 0.03125);` : `  w = 0.0; aa = 1.0; return vec4(0.5);`}
}
// Rock's faces, seen close. The facets' picture has sixteen dots to a cell: from far enough that is flat faces, but
// near to, each dot is many pixels and a face's edge is a soft flight of steps. So near to, the faces are worked out:
// the plane cut into cells about scattered points, each cell a face with a tilt and a shade of its own, its edges
// straight and as sharp as the screen is fine, however near. c: the place, one cell to a unit; aa: how much of a
// cell a pixel covers (an edge is that soft, and no softer). Returns the face's tilt (x, y) and shade (z), each -1 to 1.
// (Four cells are looked at, those about the nearest corner of the cells' own grid, the points kept to the middle two
// thirds of their cells so that the nearest is always one of the four (it is not, at a point in thirty thousand). No
// sines in it, and a face's tilt and shade are its point's own numbers: nine cells with sines, for every point of
// rock, was a millisecond a frame.)
vec2 hash2(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract(vec2((p.x + p.y) * p.x, (p.x + p.x) * p.y)); }
vec3 rockFace(vec2 c, float aa){
  vec2 i = floor(c), f = c - i, o = step(0.5, f) - 0.5, h1 = vec2(0.5), h2 = vec2(0.5);
  float d1 = 9.0, d2 = 9.0;
  for (int y = 0; y <= 1; y++) for (int x = 0; x <= 1; x++) {
    vec2 g = o + vec2(float(x), float(y)), h = hash2(i + g - 0.5), r = g + (h - 0.5) * 0.66 - f;
    float dd = dot(r, r);
    if (dd < d1) { d2 = d1; h2 = h1; d1 = dd; h1 = h; } else if (dd < d2) { d2 = dd; h2 = h; }
  }
  vec3 a1 = vec3(h1, fract((h1.x + h1.y) * 5.7)), a2 = vec3(h2, fract((h2.x + h2.y) * 5.7));
  return (mix(a2, a1, clamp(0.5 + 0.25 * (sqrt(d2) - sqrt(d1)) / aa, 0.5, 1.0)) - 0.5) * 2.0;
}
uniform sampler2D u_earth;   // the Earth: its height in the red and green, how green it is in the blue, its ice in the last
float metresAt(vec2 x){ vec4 e = texture2D(u_earth, realUv(x)); return e.r * 65280.0 + e.g * 255.0 - 12000.0; }
// (far: how far off the sea is seen from, 0 close by to 1 from orbit. The sun's glint on a sea seen close is a point
// and a path of light; from high above, every small wave over a wide stretch of sea is catching a little of it, and it
// is a broad pale patch, as in a photograph from space.)
vec3 skyMirror(vec3 R, vec3 up, vec3 P, float far){
  float ry = abs(dot(R, up)) + 0.03;
  R = normalize(R + up * (ry - dot(R, up)));
  ry = dot(R, up);
  vec3 c = mix(HAZE * 1.08, ZEN, pow(ry, 0.45));
  float s = max(dot(R, u_sun), 0.0), s8 = pow(s, 8.0);
  c += SUNC * (0.30 * s8 + 0.52 * s8 * s8 * s8 * s8 * s8) + (SUNC * 0.9 + 0.35 * dot(SUNC, vec3(0.33))) * mix(1.6, 0.34, far) * pow(s, mix(700.0, 40.0, far));
  // the cloud deck overhead, mirrored: where the mirrored ray meets the cloud base
  vec3 pc = (P + R * (u_cloud.x / max(ry, 0.10))) * 0.33 + u_cloud.y;
  float cover = smoothstep(0.44, 0.60, 0.62 * noise3(pc) + 0.38 * noise3(pc * 2.3 + 5.0));
  return mix(c, AMBC * 1.1 + SUNC * (0.38 + 0.2 * s8), 0.72 * cover * smoothstep(0.03, 0.22, ry));
}
// The sea's colour, ready for the screen, before any haze. P: the place, from the planet's centre; x: the same
// place in the maps; rel: where it is from the eye; off: how far offshore, in units.
vec3 seaShade(vec3 P, vec2 x, vec3 rel, float off){
  float dist = length(rel);
  vec3  V = rel / dist, up = normalize(P);
  // ripples: a few trains of small waves crossing the globe, the finer ones dying away sooner with distance
  vec3 sl = vec3(0.775, 0.194, 0.601) * cos(dot(P, vec3(0.775, 0.194, 0.601)) * 9.0 - u_time * 1.7) / (1.0 + 0.10 * dist)
          + vec3(-0.499, 0.549, 0.670) * 0.7 * cos(dot(P, vec3(-0.499, 0.549, 0.670)) * 14.0 - u_time * 2.3 + 1.3) / (1.0 + 0.16 * dist)
          + vec3(0.260, -0.799, -0.542) * 0.5 * cos(dot(P, vec3(0.260, -0.799, -0.542)) * 23.0 - u_time * 3.1 + 4.0) / (1.0 + 0.28 * dist)
          + vec3(-0.699, -0.340, 0.629) * 0.35 * cos(dot(P, vec3(-0.699, -0.340, 0.629)) * 37.0 - u_time * 4.4) / (1.0 + 0.45 * dist);
  // The ship close overhead: its wash presses a path into the water, sends ripples out from it, and throws spray.
  float spray = 0.0, bears = 0.0, most = 0.0;
  vec3 d0 = P - u_wake[0].xyz, rings = vec3(0.0);
  if (dot(d0, d0) < 25.0) for (int i = 0; i < 7; i++){                         // along its track, from each place it was to the one before
    float ha = length(u_wake[i].xyz) - u_R, hb = length(u_wake[i + 1].xyz) - u_R;
    if (u_wake[i + 1].w < 0.001 || min(ha, hb) >= 0.55) continue;
    vec3 a = u_wake[i].xyz * (u_R / (u_R + ha)), ab = u_wake[i + 1].xyz * (u_R / (u_R + hb)) - a;
    float t = clamp(dot(P - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0), r = length(P - a - ab * t);
    float age = (i == 0 ? 0.0 : float(i - 1) * 0.15 + u_wakeT) * (1.0 - t) + (float(i) * 0.15 + u_wakeT) * t, sig = 0.06 + 0.17 * age;
    if (r > 8.0 * sig) continue;  // even the broadest ripple has fallen below 0.000024
    float f = (1.0 - smoothstep(0.10, 0.55, mix(ha, hb, t))) * exp(-age * 1.3);
    spray = max(spray, f * exp(-r * r / (sig * sig)));
    float bear = f * exp(-r * r / (6.0 * sig * sig));                         // (how strongly this stretch of the track bears on the place)
    rings += (P - a - ab * t) / max(r, 1e-3) * (bear * cos(30.0 * r - 13.0 * age)); bears += bear; most = max(most, bear);
  }
  // (the stretches' rings averaged, and as strong as the strongest stretch alone: summed, a slow ship's — all of whose
  // track lies under it, as on a take-off from a shore — tilted the water seven times too far, into swirls and glare)
  sl += rings * (11.0 * most / max(bears, 1e-4));
  // (the ripples, on a sea that is a globe. Seen nearly edge on, as from a ship standing on the shore, they tilt the mirror
  // less: there the same tilt swings the mirrored ray from the horizon's sky far up into the clouds, and the sea was marbled)
  vec3 n = normalize(up - 0.055 * mix(0.25, 1.0, smoothstep(0.03, 0.42, -dot(V, up))) * (sl - up * dot(sl, up)));
  ${MATERIALS ? `// Two crossed, wind-driven capillary wave bands on top of the long swells. The mip chain
  // integrates them at a distance. Project in globe space so no seams cross the ocean at a face boundary.
  float ripples = 1.0 - smoothstep(7.0, 28.0, dist), glitter = 0.0;
  if (ripples > 0.0) {
    vec3 e = normalize(cross(up, vec3(0.37, 0.81, -0.45))), b = cross(up, e);
    vec2 p = vec2(dot(P, vec3(0.65, 0.27, 0.71)), dot(P, vec3(-0.73, 0.51, 0.43)));
    vec2 q = vec2(dot(P, vec3(0.31, 0.91, -0.26)), dot(P, vec3(0.82, -0.22, 0.52)));
    vec2 w1 = texture2D(u_surfaceMap, p * vec2(0.38, 0.82) - u_time * vec2(0.025, 0.061), -0.6).xy - 0.5;
    vec2 w2 = texture2D(u_surfaceMap, q * vec2(1.31, 0.59) + u_time * vec2(-0.043, 0.027), -0.5).xy - 0.5;
    vec2 slope = (w1 + 0.69 * w2) * (0.65 + 0.35 * smoothstep(0.0, 0.18, off));
    n = normalize(n + ripples * (0.39 * slope.x * e + 0.56 * slope.y * b));
    glitter = smoothstep(0.0, 0.105, dot(n - up, -V) + 0.036);
  }
  ` : ""}// At a sunset seen from inside the air (tw) the light on the sea is the hour's, not the day's: the low sun glances off
  // the water and little of it goes under, and what the sky sends down is the sky's own colour then, red and dim. Without
  // this the shoals, looked down on from a little height, stayed a daylight turquoise under a red sky.
  float tw = TWI * (1.0 - u_out); vec3 skyl = mix(AMBC, (HAZE + ZEN) * 0.5, tw);
  vec3 foamL = AMBC * 1.2 + SUNC * 0.75 * (1.0 - 0.60 * tw);
  vec3 foam = show(vec3(0.915, 0.86, 0.80) * mix(min(foamL, vec3(1.0)), foamL / max(1.0, max(foamL.r, max(foamL.g, foamL.b))), tw));   // foam, in the day's light: white by day, the sunset's colour at sunset (brought down whole, not cut off white), dim by night
  // Under the surface: how much of the bed's light comes back up. A tropical sea is clear, lets green and blue
  // through for metres, and is shoal a long way out from a beach; the open sea is shallow too, in pale patches.
  float metres = off * 60.0;
  float path = (0.05 + min(0.05 * metres, 3.0)) / 0.6 + 0.16 * metres;
  vec3 through = exp(-path * vec3(0.9, 0.11, 0.09)) * (1.0 - smoothstep(1.5, 2.3, off));
  float fine = 1.0 / (1.0 + 0.02 * dist * dist);                                 // the bed's fine detail, gone with distance
  // The real sea's depth there, which is what colours it from above: over the shelves and the banks it is shoal and
  // pale, in patches (the North Sea, the Bahamas, the Sunda shelf); over the deeps it is dark, and darkest over the
  // abyss, so that the ridges down the middle of the oceans show faintly.
  float fathom = max(-metresAt(x), 0.0), shelf = 1.0 - smoothstep(30.0, 330.0, fathom), abyss = smoothstep(2600.0, 6200.0, fathom);
  through = max(through, vec3(0.0, 0.10, 0.16) * ((0.16 + 0.84 * shelf) * (0.35 + 0.9 * noise3(P * 0.17 + 2.0)) + 0.55 * shelf));
  // Coral reefs, where the warm seas really have them (the fourth of u_lights' pictures: how far it is to a reef's
  // edge): the reef flat and its lagoon, pale turquoise over white sand, in patches; and along the reef's edge the
  // line of surf where the swell breaks on it.
  float reef = 0.0, reefEdge = 0.0;
  if (u_lit > 0.5 && abs(up.y) < 0.58) {
    float rs = (texture2D(u_lights, bandUv(realUv(x), 3.0)).r - 0.5) * 1.5;
    if (rs < 0.7) {
      rs += 0.50 * (noise(x * 2.1 + 7.0) - 0.5);
      reef = 1.0 - ramp(-0.14, 0.08, rs); reefEdge = (1.0 - ramp(0.0, 0.07, abs(rs - 0.05))) * smoothstep(0.35, 0.60, noise(x * 5.0 + u_time * 0.25));
      through = max(through, reef * vec3(0.16, 0.76, 0.66) * (0.72 + 0.5 * noise(x * 6.0 + 2.0)));
    }
  }
  vec3 bed = mix(vec3(0.86, 0.80, 0.64), vec3(0.74, 0.70, 0.56), mix(0.5, smoothstep(0.38, 0.62, noise(x * 7.0)), fine));
  float net = 0.0;
  if (off < 2.3 && dist < 28.0) net = (1.0 - smoothstep(16.0, 28.0, dist)) * (1.0 - smoothstep(0.0, 0.085, abs(noise(x * 11.0 + u_time * vec2(0.21, -0.13)) - noise(x * 14.0 + 3.0 - u_time * vec2(0.17, 0.19)))));
  vec3 lit = SUNC * 0.27 * (1.0 - 0.80 * tw) + skyl * 0.9;                 // the light that goes under: see tw
  // (toward the poles the sea is cold: darker, greyer, and without the pale shoals of a warm one)
  float cold = smoothstep(0.62, 0.86, abs(up.y));
  through *= 1.0 - 0.75 * cold * smoothstep(0.3, 1.2, off);
  // (at a red sunset the water does not sort the light by colour as it does at noon: there is little green or blue in that
  // light to let through, and the shoals lit by it are dusky, not green)
  through = mix(through, vec3(dot(through, vec3(0.3333))), 0.6 * tw);
  vec3 body = bed * (lit + SUNC * 0.5 * (1.0 - 0.80 * tw) * fine * net * net * smoothstep(0.02, 0.30, off)) * through
            + mix(mix(vec3(0.012, 0.30, 0.52), vec3(0.020, 0.17, 0.33), cold), vec3(0.17, 0.17, 0.21), 0.6 * tw) * mix(vec3(1.0), vec3(0.50, 0.66, 0.80), abyss) * (SUNC * 0.30 * (1.0 - 0.80 * tw) + skyl * 0.9) * (1.0 - through);
  float mirror = 0.06 + 0.94 * pow(1.0 - max(dot(-V, n), 0.0), 4.0);
  vec3 seen = skyMirror(reflect(V, n), up, P, smoothstep(8.0, 60.0, dist));
  ${MATERIALS ? `// Only the local water can use the ship's probe. From orbit every point has its own sky.
  if (dist < 24.0) {
    float nearby = 1.0 - smoothstep(5.0, 24.0, dist);
    vec3 ray = reflect(V, n);
    vec3 env = sqrt(environment(ray, 0.135));
    seen = mix(seen, env, 0.30 * nearby);
    // Broken path of sunlight on the facing wavelets. Keep the troughs cool and cap the GGX peak
    // before the filmic shoulder, or a single tiny crest bleaches the whole reflected sun.
    float visible = smoothstep(-0.10, 0.025, dot(up, u_sun));
    vec3 flash = min(glint(n, -V, u_sun, 0.26, vec3(0.021)), vec3(3.0));
    seen *= mix(vec3(1.0), vec3(0.54, 0.66, 0.78) + vec3(0.34, 0.31, 0.21) * glitter, nearby);
    seen += nearby * visible * SUNC * (0.25 * flash + 0.55 * glitter * smoothstep(0.978, 0.998, dot(ray, u_sun)));
    waterGloss = (0.38 + 0.53 * mirror) * nearby * (1.0 - min(spray, 1.0));
  }
  ` : ""}seen /= max(1.0, max(seen.r, max(seen.g, seen.b)));          // (brighter than the screen can show: brought down whole, so that the sun's glitter keeps the sun's colour and is not a slab of white)
  vec3 col = mix(show(body), seen, mirror);
  ${MATERIALS ? "col += ripples * glitter * smoothstep(0.969, 0.998, dot(reflect(V, n), u_sun)) * min(SUNC, vec3(1.0)) * 0.25;" : ""}
  // The sun's glint from high above: round the place where the sea would mirror the sun to the eye, a broad pale
  // patch with a bright heart — every small wave over hundreds of miles is throwing a little of the sun upward.
  float high = smoothstep(8.0, 60.0, dist);
  // Separate the shallow, light-scattering shelf from the open ocean. Use
  // measured depths, keeping the surface reflection and sea ice independent.
  float blue = smoothstep(60.0, 1600.0, fathom);
  float depthTint = (1.0 - reef) * (1.0 - 0.68 * tw) * (1.0 - mirror);
  vec3 transmission = mix(vec3(0.72, 0.90, 0.94), vec3(0.26, 0.43, 0.66), blue);
  col *= mix(vec3(1.0), transmission, depthTint * smoothstep(2.0, 38.0, dist));
  if (high > 0.0) { float sg = max(dot(reflect(V, up), u_sun), 0.0); col += show(SUNC) * (high * smoothstep(0.02, 0.20, dot(up, u_sun)) * (0.16 * pow(sg, 24.0) + 0.24 * pow(sg, 110.0))); }
  // Sea ice, where the real sea has it in March (the second of u_lights' pictures: see /earth-life.js). Close to,
  // it is floes: the facets' cells, each a plate of ice of its own shade, with the dark sea in the leads between
  // them — hair-wide where the pack is close, and open water with small floes adrift in it at the pack's edge;
  // great cracks cross it at the facets' larger size. From far off it is the white the floes come to, on the whole.
  // It is not a mirror.
  vec2 fl = vec2(x.x - (clamp(floor(x.x / ${PITCH.toFixed(1)} + 3.0), 0.0, 5.0) - 2.5) * ${PITCH.toFixed(1)}, x.y);   // (the place on its own face's map: see realShade)
  if (abs(up.y) > 0.58) {
    vec2 uv = realUv(x);
    float pack = u_life * texture2D(u_lights, bandUv(uv, 1.0)).r;
    if (pack > 0.0) {
      float uneven = noise3(P * 1.9 + 3.0), conc = clamp(pack + 0.55 * (uneven - 0.5) * min(1.0, 3.0 * pack), 0.0, 1.0), w1, w2, a1, a2;
      // Melt along sinuous channels, leaving rafts of neighbouring floes.
      // Vary their edges at a finer scale without shifting them over time.
      float localIce = 1.0 - smoothstep(5.0, 16.0, dist);
      float grain = 0.0;
      if (localIce > 0.0) {
        float tide = noise(fl * vec2(3.8, 7.7) + uneven);
        grain = texture2D(u_turf, fl * 0.46).r - 0.5;
        conc = clamp(conc + (tide - 0.5 + grain * 0.34) * localIce * min(1.0, 3.0 * pack), 0.0, 1.0);
        fl += vec2(tide - 0.5, uneven - 0.5) * (0.098 * localIce);
      }
      vec4 f1 = facets(fl * ${(29 * 32 / (2 * planet.half)).toFixed(7)}, 1.0, w1, a1), f2 = facets(mat2(0.8, 0.6, -0.6, 0.8) * fl * ${(10 * 32 / (2 * planet.half)).toFixed(7)}, 1.0, w2, a2);
      // (where the pack is closest its floes are frozen together into plates, of every size and shape, with no leads in
      // them; elsewhere they are floes with their leads, as they were. So the pack is not a pavement. Which it is goes
      // by the same slow unevenness that the pack's closeness has, and a lead fades out whole: it is never thinner than
      // it was, nor on one side of a floe only, which would be a hairline, and glitter. And only some of the larger
      // facets' sides are cracks.)
      float fragments = localIce * (1.0 - smoothstep(0.50,0.85,conc));
      f1.b += 0.22 * grain * localIce;
      float lead = mix(0.62, 0.05, conc) * (1.0 + fragments * (f1.a - 0.5)), crack = mix(0.30, 0.03, conc), shut = smoothstep(0.35, 0.58, uneven) * smoothstep(0.32, 0.72, conc) * (1.0 - ramp(5.0, 14.0, dist));   // (from far off the plates would be white blotches in the pack: there it is floes all through, as it was)
      // (Over the pack in flight a tenth of the picture changed and changed back from frame to frame: it was the leads,
      // a net of dark lines on white, and nothing else. Three things calm it. In close pack a lead between two floes is
      // not open sea: it is skinned with new ice, and pale; only toward the pack's edge, where the floes drift apart, is
      // it dark water. A lead or a crack is never drawn thinner than the picture can hold (thinner, it broke into
      // dashes): a narrower one is a fainter one of that width. And it is drawn only where it is some pixels wide on the
      // screen: as it narrows there it fades, in strength and never in width, into the white the pack comes to on the whole.)
      float leadw = max(lead, 0.11), crackw = max(crack, 0.10), open_ = mix(1.0, 0.22, smoothstep(0.40, 0.75, conc));
      float seen1 = w1 * ramp(2.0, 5.0, 2.0 * leadw / max(a1 - 0.004, 0.0002)), seen2 = w2 * ramp(2.0, 5.0, 2.0 * crackw / max(a2 - 0.004, 0.0002));
      float cover = (1.0 - open_ * (1.0 - mix(conc * conc, mix(1.0 - (lead / leadw) * (1.0 - ramp(leadw - a1, leadw + a1, f1.b)), 1.0, shut), seen1)))
                  * mix(1.0, 1.0 - (crack / crackw) * (1.0 - ramp(crackw - a2, crackw + a2, f2.b)), seen2 * 0.9 * step(f2.a, 0.45)) * ramp(0.0, 0.12, conc);
      cover *= mix(1.0, smoothstep(0.13, 0.51, conc + 0.24 * (f1.a - 0.5)), fragments * w1);
      waterGloss *= 1.0 - cover;
      vec3 floe = mix(vec3(0.86, 0.90, 0.95), vec3(0.60, 0.71, 0.80), 0.32 * step(0.78, f2.a) * w2) * (0.92 + 0.12 * (f1.a - 0.5) * w1 + 0.10 * (f2.a - 0.5) * w2);
      vec3 t1 = normalize(cross(up, vec3(0.31, 0.83, 0.46))), nf = normalize(up + (t1 * (f2.x - 0.5) + cross(up, t1) * (f2.y - 0.5)) * (0.20 * w2));
      col = mix(col, show(floe * 0.86 * mix(mix(vec3(0.66, 0.77, 0.97), vec3(0.84, 0.89, 0.97), ramp(6.0, 30.0, dist)), vec3(1.0, 0.985, 0.95), smoothstep(0.05, 0.75, 0.7 * dot(nf, LDIR) / max(dot(up, LDIR), 0.15))) * (AMBC * 0.95 + SUNC * (0.22 + 0.9 * max(dot(nf, LDIR), 0.0)))), cover);   // (in the light as snow is: see realShade)
    }
  }
  // the lap of small waves on the sand
  float lap = 0.0;
  if (off < 0.09) lap = smoothstep(0.55, 1.0, sin(off * 95.0 - u_time * 1.9 + 4.0 * noise(x * 3.0))) * (1.0 - smoothstep(0.0, 0.09, off)) * fine;
  if (spray > 0.0005) col = mix(col, foam, min(spray, 1.0) * (0.35 + 0.65 * noise(x * 30.0 + u_time * 3.0)) * 0.85);
  // Surf: on the stretches of coast that lie open to the swell, lines of breakers a little way out, rolling in one
  // after another and broken along their length — more of them the more gently the sea shoals — and the white line
  // on a reef's edge. It is fine work, and goes with distance.
  // (off: the sea's depth here, 1 to sixty metres: the breakers stand over the last hundred metres of it, three or four lines of them)
  float surf = 0.0;
  if (off > 0.05 && off < 1.2 && dist < 45.0) {      // (only where they can be: the open sea, which is nearly all of it, pays nothing for them)
    float roll = sin(off * 13.0 + u_time * 0.85 + 3.0 * noise(x * 1.7)), swell = 0.35 + 0.65 * smoothstep(0.30, 0.62, noise(x * 0.33 + 3.0));
    surf = smoothstep(0.78, 0.97, roll) * smoothstep(0.05, 0.22, off) * (1.0 - smoothstep(0.6, 1.2, off)) * swell * smoothstep(0.34, 0.58, noise(x * 3.1 + vec2(u_time * 0.07, 5.0))) * (0.5 + 0.5 * noise(x * 8.0 + u_time * 0.3)) * (1.0 - smoothstep(30.0, 45.0, dist));   // (each line is broken along its length: no wave breaks for miles at once)
  }
  ${MATERIALS ? `// Break up the white fringe into patches of foam. Use the same mipmapped
  // relief as the small waves so distant breakers merge without shimmer.
  if (dist < 12.0 && (lap + surf + reefEdge) > 0.0) {
    vec2 froth = texture2D(u_surfaceMap, x * vec2(0.77, 1.21) + u_time * vec2(0.04,-0.07)).xy - 0.5;
    float lace = mix(0.38, 1.0, smoothstep(0.0, 0.054, dot(froth, froth)));
    lace = mix(lace, 1.0, smoothstep(3.5, 12.0, dist));
    lap *= lace; surf *= lace; reefEdge *= lace;
  }
  ` : ""}waterGloss *= 1.0 - max(lap, max(surf, reefEdge));
  col = mix(col, foam, 0.85 * max(surf / (1.0 + 0.012 * dist * dist), 0.8 * reefEdge / (1.0 + 0.004 * dist * dist)));
  return mix(col, foam, 0.75 * max(lap, (1.0 - smoothstep(0.0, 0.012, off)) / (1.0 + 0.03 * dist * dist)));   // (the line of foam at the shore goes with height, as the surf does)
}
// An island's ground. P: its place in the map (y its height); n: its normal, and upv: straight up there, in the
// world; d: how far inland; k: where its turf begins, how much canopy shades it, how much of it is in flower, and
// its stone (0 coral sand and pale limestone, 1 black sand and basalt); far: how much its plants are painted on
// it, for want of being drawn.
vec3 groundShade(vec3 P, vec3 n, vec3 upv, float d, vec4 k, float far){
  vec2 x = P.xz;
  float ny = dot(n, upv), up = P.y - u_sea, steep = 1.0 - ny, bare = step(2.0, k.x);
  // sand: coral, the palest and least yellow, or black where the island is volcanic; darker where it is wet; rippled by the wind
  float grain = 0.5 + 0.9 * (0.5 * noise(x * 9.0) + 0.5 * noise(x * 2.1) - 0.5);
  vec3 sand = mix(mix(vec3(0.70, 0.635, 0.50), vec3(0.865, 0.815, 0.69), grain), mix(vec3(0.075, 0.07, 0.066), vec3(0.15, 0.141, 0.133), grain), k.w);
  sand *= 0.965 + 0.035 * sin(dot(x, WIND) * 190.0 + 9.0 * noise(x * 4.0));
  sand *= mix(0.62, 1.0, smoothstep(0.0, 0.07, d));
  // rough grass: its colour from the lie of the land, its grain from the painted turf, and paler where a gust lays it over
  float g = gust(x);
  float deep = deepAt(x);
  vec3 grass = roughTint(x, deep) * (0.60 + 0.50 * texture2D(u_turf, x * 2.6).r) * (0.86 + 0.14 * texture2D(u_turf, x * 0.73 + 0.3).r);
  grass *= (0.80 + 0.45 * g * g) * mix(1.0, 0.84, deep);                        // deep rough stands in its own shade
  float inland = d + 0.10 * (noise(x * 5.0) - 0.5);
  grass = mix(grass, vec3(0.030, 0.050, 0.022), 0.75 * k.y * smoothstep(k.x + 0.10, k.x + 0.45, inland));   // under a canopy: shade, and leaf litter
  // turf begins a way inland, or wherever the ground rises off the beach
  vec3 alb = mix(sand, grass, max(smoothstep(k.x - 0.02, k.x + 0.12, inland), smoothstep(0.09, 0.16, up)) * (1.0 - bare));
  // From far off its plants are a texture: crowns catching the sun and the shade between them, and flower by the drift.
  float grown = far * (1.0 - bare) * smoothstep(k.x + 0.05, k.x + 0.35, d), crowns = noise(x * 5.5) * 0.6 + noise(x * 13.0 + 4.0) * 0.4;
  alb = mix(alb, mix(vec3(0.012, 0.062, 0.02), vec3(0.075, 0.24, 0.04), smoothstep(0.30, 0.75, crowns)) * 1.2, grown * k.y * smoothstep(0.62 - 0.5 * k.y, 0.70 - 0.4 * k.y, crowns + 0.25));
  float drift = noise(x * 0.45 + 9.0);
  vec3 petal = drift < 0.5 ? mix(vec3(0.86, 0.04, 0.05), vec3(0.90, 0.26, 0.34), step(0.25, drift)) : mix(vec3(0.74, 0.035, 0.40), vec3(0.92, 0.36, 0.06), step(0.75, drift));
  alb = mix(alb, petal, 0.55 * grown * k.z * smoothstep(0.45, 0.60, noise(x * 9.0 + 1.0)));
  // Stone, weathered in patches: bare on anything steep, on the heights, over a lava field, and all of a rock in the sea.
  vec3 stone = mix(vec3(0.42, 0.40, 0.36), vec3(0.075, 0.072, 0.07), k.w) * (0.84 + 0.20 * noise(vec2(x.x * 0.9 + x.y * 0.5, up * 2.3))) * (0.78 + 0.44 * noise(x * 6.0));
  float rocky = max(smoothstep(0.20, 0.36, steep + 0.10 * (noise(x * 4.0) - 0.5)), smoothstep(2.3, 2.9, up + 0.5 * noise(x * 1.1)));
  rocky = max(rocky, bare * smoothstep(0.03, 0.10, up));
  rocky = max(rocky, k.w * smoothstep(0.52, 0.66, 0.6 * noise(x * 0.9 + 5.0) + 0.4 * noise(x * 2.3)) * smoothstep(0.15, 0.40, up));
  alb = mix(alb, stone, rocky);
  vec3 light = AMBC * (0.75 + 0.25 * ny) + SUNC * (0.22 + 0.9 * max(dot(n, LDIR), 0.0));
  return show(alb * light);
}
` + COUNTRY_GLSL + `// The real land. P: its place in the map (y its height); n: its normal, and upv: straight up there; d: how far
// inland; lake: how much of a lake it is; dist: how far off it is seen from; mn: its normal in the map's own axes
// (y up); plain: 1 to have only the plain colour of the country, which is much less work (for the sea's picture of
// land that its built ground is about to be drawn over). What grows on it is told by how green the real place is, what kind of country the real place is, where
// it is on the globe and how high: sand and bare rock, dry grass, green grass and ploughland, forest — dark
// conifers in the north, rain forest in the tropics — tundra, and snow on high ground and toward the poles, and
// the ice caps. And it is made, as the ship and the trees are, of flat faces (see facets): a forest far off is its
// crowns, each its own green, with shade or snow between them; farmland is fields, each its own crop, with hedges
// between; rock, dunes and snow are facets that catch the sun or lose it. All of that fades out, to the plain
// colour of the country, before it is too fine to be drawn steadily. By night the towns are lit.
vec3 realShade(vec3 P, vec3 n, vec3 upv, float d, float lake, float dist, vec3 mn, float plain){
  vec2 uv = realUv(P.xz);
  float pxw = ${FINE ? "max(length(dFdx(P.xz)), length(dFdy(P.xz)))" : "0.0012 * dist"};   // how much ground a pixel covers there
#ifdef FAR_LAND
  if (EDGE > 0.5) pxw = EDGEPX;   // (in the sea's picture of far land, at an edge between two of the six maps: see its main)
#endif
  float ny = dot(n, upv), steep = 1.0 - ny, v3 = texture2D(u_turf, P.xz * 0.61 + 0.37).r;   // (the finest of the three from the turf's picture: less work than noise, and steady far off)
  vec3 alb = countryAt(P, upv, steep, v3), wood = K_wood;                        // what kind of country it is, and its colour: see COUNTRY_GLSL, which the grass shares
  vec4 e = K_e;
  float m = K_m, lat = K_lat, v1 = K_v1, v2 = K_v2, g = K_g, warm = K_warm, conifer = K_conifer, leafy = K_leafy, arid = K_arid, tundra = K_tundra, savanna = K_savanna, level = K_level, rocky = K_rocky, erg = 0.0, beach = K_beach, snow = K_snow;
  if (u_life < 0.5 || plain > 0.5) {                   // without the Earth's life, as it was: forest wherever it is greenest — or, plain, wherever the country is forest
    alb = mix(alb, wood * (0.85 + 0.3 * v3), mix(smoothstep(0.52, 0.80, g), 0.8 * max(conifer, leafy) * ramp(0.20, 0.42, g), u_life));
    alb = mix(alb, mix(vec3(0.45, 0.41, 0.37), vec3(0.53, 0.38, 0.27), 0.80 * warm * arid) * (0.8 + 0.4 * v2), rocky);
    alb = mix(mix(alb, mix(vec3(0.52, 0.50, 0.45), vec3(0.78, 0.69, 0.51), warm), beach), vec3(0.90, 0.93, 0.97), snow);
    alb = mix(alb, vec3(0.08, 0.22, 0.33), smoothstep(0.45, 0.75, lake) * (1.0 - snow));
    return show(alb * (AMBC * (0.75 + 0.25 * ny) + SUNC * (0.22 + 0.9 * max(dot(n, LDIR), 0.0))));
  }
  // The facets, at two sizes: on the flat as the map lies; on a steep face, up the face. They are laid from the
  // middle of each face of the world's maps, a whole number of the picture's tiles to a face's width (29 of the
  // finer; of the coarser, which lies turned, 8 along and 6 across), and the picture is the same turned a quarter
  // turn (see /earth-life.js): so where one face ends and the next begins the cells of one run on into the other.
  vec2 loc = faceLoc(P);
  vec2 c = mn.y < 0.70 ? vec2(abs(mn.x) > abs(mn.z) ? loc.y : loc.x, P.y) : loc;
  float w1, w2, a1, a2;
  vec4 f1 = facets(c * ${(29 * 32 / (2 * planet.half)).toFixed(7)}, 1.0, w1, a1), f2 = facets(coarse(c), 1.0, w2, a2);
  float dune = arid * smoothstep(0.34, 0.70, v1 + 0.30 * (v2 - 0.5)) * (1.0 - rocky);   // (how much of a sand sea's dunes the place is: it dies away over a wide and ragged margin, by the country's own noise)
${FINE ? `  { float pr = 0.5 * (a1 - 0.004), wq = u_life * (1.0 - ramp(0.009, 0.018, pr));   // (rock's faces, worked out, wherever a face is many pixels across: they are of the finer facets' size, and give way to those where the picture is sharp enough. On a steep face they stand tall. See rockFace)
    if (rocky > 0.05 && wq > 0.0) { K_rk = rockFace((mn.y < 0.70 ? c * vec2(1.0, 0.55) : mat2(0.8, 0.6, -0.6, 0.8) * c) * ${(29 * 32 / (2 * planet.half)).toFixed(7)}, pr + 0.0015); K_close = wq; } }
` : ""}  alb = countryDrawn(alb, steep, texture2D(u_turf, P.xz * 1.9).r, f1, f2, w1, w2, a1, a2, dist);   // pasture, fields, dunes, rock, beach, snow, forest: see COUNTRY_GLSL
  float forest = K_forest, crown = K_crown; erg = K_erg;
  // the light, on each facet as it lies: rock most of all, then dunes, crowns and snow
  vec3 nl = n;
  float drift = snow * (1.0 - rocky) * (1.0 - forest) * (1.0 - ramp(0.012, 0.045, pxw));   // (snow's drifts: only where a pixel covers less ground than they are wide)
  if (w1 + w2 + K_close + dune > 0.0 || drift > 0.0) {
    vec3 t1 = normalize(cross(upv, vec3(0.31, 0.83, 0.46))), t2 = cross(upv, t1);
    float far = 1.0 - K_close;
    vec2 tilt = K_rk.xy * (0.55 * rocky * K_close) + (f2.xy - 0.5) * (w2 * (1.1 * rocky * far + (1.0 - rocky) * (0.42 * snow + (0.12 + 0.35 * arid * erg) * mix(1.0, ramp(9.0, 18.0, dist), arid * erg))))
              + (f1.xy - 0.5) * (w1 * (0.7 * rocky * far + 0.9 * forest * crown * (1.0 - rocky)));
    // Snow lying level is in long soft drifts, which catch the light or lose it: the plainest noise there is, drawn out
    // long one way. (Two of the finer kind, in the round, cost a third of a millisecond a frame over a snowfield; the
    // turf's picture drawn out is scratches, not drifts.)
    // Keep the large rock faces, but soften polygonal shading across drifts,
    // mixed treetops and scree. Secondary relief follows the slope of cliffs.
    ${MATERIALS ? `float relief = 1.0 - ramp(12.0, 35.0, dist);
    if (relief > 0.0) {
      vec2 grain = texture2D(u_surfaceMap, c * vec2(0.18, 0.33)).xy - 0.5;
      tilt = tilt * (1.0 - relief * mix(0.69, 0.42, rocky))
           + grain * relief * (0.23 + 0.68 * rocky + 0.47 * forest * crown + 0.20 * snow);
    }
    ` : ""}if (drift > 0.0) tilt += drift * 1.35 * (noise(loc * vec2(2.3, 5.5) + 11.0) - 0.5) * vec2(0.8, 0.6);
    // A sand sea's dunes, on its level ground: long ridges lying across the wind, each rising gently to a crest and
    // falling away from it, so that the light runs smoothly over a dune's back and breaks at its crest: a line as sharp
    // as the screen however near, and wandering (by the broad noise the country already has: nothing new is worked out
    // but the ridge itself). They are told by the light alone. A ridge thinner than a few pixels fades out (it does not
    // become a thin line), and from high above they are gone: the whole desert hatched with them was a fingerprint.
    // Their light goes with the sun: a dune's back leans toward wherever the sun stands, level with the ground, and its
    // lee away. (By a lie of their own, fixed, the dunes were plain where the low sun fell across them and all but gone
    // where it fell along them. The same side of a dune is the lit one at every hour, so nothing swings as the sun moves.)
    float ridged = dune * level * u_life * (1.0 - ramp(9.0, 18.0, dist));
    vec3 rd = vec3(0.0);
    if (ridged > 0.0) {
      float rs = fract((mat2(0.8, 0.6, -0.6, 0.8) * loc).x * 4.0 + 2.6 * v1), ra = max(4.0 * pxw, 0.0015);
      rs = rs < 0.62 ? rs * 0.8064516 : 0.5 + (rs - 0.62) * 1.3157895;                     // (the crest stands nearer a dune's lee side)
      vec3 sl = LDIR - upv * dot(LDIR, upv);
      rd = sl * (0.24 * ridged * (1.0 - ramp(0.10, 0.30, ra)) * (0.55 + 0.9 * v2) * (2.0 * rs - 1.0) * clamp(min(rs, 1.0 - rs) / ra, 0.0, 1.0) / max(length(sl), 0.001));
    }
    nl = normalize(n + t1 * tilt.x + t2 * tilt.y + rd);
    float mineral = rocky * (1.0 - snow) * (1.0 - ramp(0.002, 0.022, pxw));
    if (mineral > 0.0) {
      // Follow elevation with shallow tilted seams, broken by local weathering.
      float strata = sin(P.y * 110.0 + 7.0 * v1 + 3.5 * v2 + 1.4 * v3);
      float seam = smoothstep(0.62, 0.99, strata) * smoothstep(0.32, 0.63, v2);
      alb *= mix(vec3(1.0), mix(vec3(0.77,0.82,0.90), vec3(1.05,0.98,0.87), v1) * (1.0 - 0.28 * seam), mineral);
    }
    // Let the green of the understorey cool in shaded groves, and warm
    // the sunlit clearings as individual crowns give way to forest cover.
    float canopy = forest * (1.0 - snow);
    alb *= mix(vec3(1.0), mix(vec3(0.65,0.84,0.95), vec3(1.10,1.08,0.87), v2), canopy);
    alb *= mix(vec3(1.0), vec3(1.06,0.94,0.77), dune * (1.0 - snow) * (0.3 + 0.7 * v2));
  }
  // Snow in its light: white where the sun is full on it, blue in its own shade, and a little under white everywhere
  // (it was the colour of the screen's own white wherever the sun shone at all, so nothing on it could be seen).
  if (snow > 0.0) alb = mix(alb, alb * 0.80 * mix(mix(vec3(0.66, 0.77, 0.97), vec3(0.84, 0.89, 0.97), ramp(6.0, 30.0, dist)), vec3(1.0, 0.985, 0.95), smoothstep(0.05, 0.75, 0.7 * dot(nl, LDIR) / max(dot(upv, LDIR), 0.15))), snow);
  // From far off, the land's true colour (NASA's Blue Marble, for March: under the biomes in u_biome's picture, half
  // as fine): the ochres of the Sahara, Australia's red heart, the dark of the Congo. It comes in with distance —
  // from 18 units off to 60 — over the ground as drawn, which is all there is close by; so there is no line where
  // one gives way to the other. The snow as drawn, and the water, keep their own colour.
  float true_ = u_tint * ramp(18.0, 60.0, dist) * (1.0 - 0.75 * snow);
  if (true_ > 0.0) {
#ifdef K_GIVEN
    vec3 gc = realCell(P.xz);
    vec3 seen = texture2D(u_biome, vec2((gc.z * 193.0 + 0.5 + gc.x * 0.5) / 2310.0, (385.5 + gc.y * 0.5) / 578.0)).rgb;
#else
    vec3 seen = K_true;                                 // (countryAt's reading of it, made at this very point)
#endif
    alb = mix(alb, pow(seen, vec3(2.2)) * 1.30 + 0.012, 0.82 * true_);
  }
  alb *= 1.0 + 0.30 * lieOf(upv) * mix(0.35, 1.0, ramp(6.0, 30.0, dist));        // the lie of the land: most of all from above, where the ground's own shape is too small to see
  ${MATERIALS ? `vec3 terrainSpec = vec3(0.0);
#ifndef FAR_LAND
  if (dist < 14.0) {
    vec3 point = upv * (u_R + P.y - u_sea), view = normalize(u_eye - point);
    float detail = 1.0 - smoothstep(4.0, 14.0, dist);
    vec2 ar = stoneDetail(point * 1.7, nl, detail * (0.36 + 1.05 * rocky) * (1.0 - 0.65 * snow));
    alb *= mix(1.0, ar.x, detail);
    float wetSand = beach * (1.0 - smoothstep(0.005, 0.042, K_run));
    alb *= mix(vec3(1.0), mix(vec3(0.63,0.57,0.49), vec3(0.82,0.77,0.68), v3), beach * detail * (1.0 - snow));
    alb *= mix(vec3(1.0), vec3(0.71, 0.81, 0.92), wetSand * detail * (1.0 - snow));
    float roughness = mix(ar.y, 0.27, wetSand + (1.0 - wetSand) * 0.50 * snow);
    terrainSpec = detail * SUNC * min(glint(nl, view, LDIR, roughness, vec3(0.033)), vec3(0.72)) * (1.0 - forest);
    float grazing = 1.0 - clamp(dot(nl, view), 0.0, 1.0);
    terrainSpec += AMBC * (wetSand * detail * 0.24 * grazing * grazing);
    // Short-range diffusion of blue-green light in snow, strongest just past a ridge's terminator.
    float wrap = clamp((dot(nl, LDIR) + 0.30) / 1.3, 0.0, 1.0) - max(dot(nl, LDIR), 0.0);
    terrainSpec += detail * snow * SUNC * vec3(0.09, 0.19, 0.27) * wrap;
    waterGloss = 0.23 * wetSand * detail;
  }
#endif
  ` : ""}vec3 col = show(alb * (AMBC * (0.75 + 0.25 * ny) + SUNC * (0.22 + 0.9 * max(dot(nl, LDIR), 0.0)))${MATERIALS ? " + terrainSpec" : ""});
  // Fresh water: the rivers, the real lakes (the third of u_lights' pictures: how far it is to a lake's shore),
  // and the lakes the land cover tells of. It lies level whatever the ground under it does, dark, and gives back the
  // sky's colour — so that at dusk a river is a bright thread — and where the country is under snow it is frozen
  // over: ice, a plate lying dead level, a pale blue-grey that is bluer and darker than the snow round it. (It was
  // all but the snow's own white, and under the sun as white as the screen goes: a frozen lake was a level field
  // with no shore, and from far above it was not there at all.) A river thinner than a pixel fades out; none is
  // drawn on a steep face.
  // The sea's edge on the sand: the swash runs up it and back, white, its edge wandering — and, with the sea's own
  // line of foam beyond it, hides the straight line where the ground's facets meet the water.
  if (beach > 0.0 && K_run < 0.012) {
    float reach = 0.0040 + 0.0026 * sin(u_time * 0.8 + 7.0 * v2 + 5.0 * v3) + 0.0030 * (v3 - 0.5);
    float tws = TWI * (1.0 - u_out); vec3 swashL = AMBC * 1.2 + SUNC * 0.75 * (1.0 - 0.60 * tws);   // (the sunset's light on it, brought down whole and not cut off white: as on the sea's own foam beyond it)
    col = mix(col, show(vec3(0.915, 0.86, 0.80) * mix(min(swashL, vec3(1.0)), swashL / max(1.0, max(swashL.r, max(swashL.g, swashL.b))), tws)), 0.80 * beach * (1.0 - smoothstep(0.55 * reach, reach, K_run)) * (1.0 - ramp(0.0035, 0.0100, pxw)));   // (fine work: gone from high up, where it would be a white line drawn round the land)
  }
  float cellw = u_R * 1.5707963 / 384.0, wet = smoothstep(0.45, 0.75, lake), rvk = 9.0, lakeWet = 0.0, deepL = ramp(0.60, 0.95, lake);   // (deepL: how far out from its shore a lake's water is, 0 to 1)
  if (u_life > 0.5) {
    float px = max(pxw, 1e-4) / cellw, lakes, rv = riverAt(P.xz, 0.14 * (vec2(v2, v1) - 0.5), lakes);   // (bent by the broad noise: by the turf's grain a river's edge was a saw's)
    if (rv < px + 0.045) col = mix(col, col * vec3(0.66, 0.71, 0.58), (1.0 - ramp(px, px + 0.045, rv)) * (1.0 - ramp(0.30, 0.55, steepWas(steep))) * (1.0 - ramp(0.012, 0.045, px)) * (1.0 - snow));   // its bank: the ground darkens toward the water
    if (u_lit > 0.5 && (lakes > 0.5 || px > 0.3)) { float ls = lakeShore(uv) + 0.03 * (v3 - 0.5); wet = max(wet, 1.0 - ramp(-px, px, ls)); deepL = max(deepL, ramp(0.0, 0.22, -ls)); }
    rvk = rv; lakeWet = wet;
    // (its strand: along the water a strip of sand, or of mud where the country is cool, wider than the bank is dark)
    if (rv < px + 0.050) col = mix(col, show(mix(vec3(0.27, 0.24, 0.19), vec3(0.50, 0.44, 0.31), K_warm) * (AMBC * 0.9 + SUNC * (0.22 + 0.9 * max(dot(nl, LDIR), 0.0)))), 0.85 * (1.0 - ramp(0.020 + px, 0.050 + px, rv)) * (1.0 - ramp(0.30, 0.55, steepWas(steep))) * (1.0 - ramp(0.012, 0.045, px)) * (1.0 - snow));
    if (rv < px) wet = max(wet, (1.0 - ramp(-px, px, rv)) * (1.0 - ramp(0.30, 0.55, steepWas(steep))) * clamp(0.16 / px, 0.0, 1.0));
  }
  if (wet > 0.0) {
    // (a river is shoal at its banks and deeper in mid stream: paler and greener at the edge, dark in the middle. Not a lake, whose shore is not a river's bank.)
    // (A lake is a clearer blue than a river's mid stream, a little paler along its shore — not the sea's turquoise —
    // and at sunset, seen from inside the air, it gives back more of the sky near the horizon, as the sea beside it does.)
    bool lk = rvk > 8.0 || lakeWet > 0.25; float twL = TWI * (1.0 - u_out), more = twL;
    vec3 water = show(mix(vec3(0.150, 0.230, 0.190), lk ? mix(vec3(0.055, 0.250, 0.290), vec3(0.030, 0.150, 0.245), deepL) : vec3(0.030, 0.120, 0.200), lk ? 1.0 : ramp(0.004, 0.040, -rvk)) * (AMBC + 0.45 * SUNC)) * (0.62 - 0.14 * more) + mix(HAZE, ZEN, 0.35 - 0.20 * more) * (0.40 + 0.14 * more);
    vec3 frozen = show(vec3(0.365, 0.467, 0.582) * (AMBC * 0.95 + SUNC * (0.22 + 0.9 * max(dot(upv, LDIR), 0.0))));
    ${MATERIALS ? `if (dist < 24.0) {
      float nearby = 1.0 - smoothstep(5.0, 24.0, dist);
      vec3 view = normalize(u_eye - upv * (u_R + P.y - u_sea));
      vec3 east = normalize(cross(upv, vec3(0.31, 0.83, 0.46)));
      vec2 ripple = texture2D(u_surfaceMap, loc * vec2(0.48, 1.26) - u_time * vec2(0.013,0.044)).xy - 0.5;
      vec3 wn = normalize(upv + (east * ripple.x + cross(upv, east) * ripple.y) * (lk ? 0.26 : 0.34));
      float fresnel = pow(clamp(1.0 - dot(view, wn), 0.0, 1.0), 5.0);
      water = mix(water, sqrt(environment(reflect(-view, wn), 0.12)), nearby * (0.15 + 0.64 * fresnel));
      water += nearby * min(SUNC * glint(wn, view, LDIR, 0.24, vec3(0.021)), vec3(0.68));
      waterGloss = wet * nearby * mix(0.50 + 0.40 * fresnel, 0.25, snow);
    }
    ` : ""}col = mix(col, mix(water, frozen, smoothstep(0.45, 0.80, snow)), wet);
  }
  // By night, the lights of the towns: close to, lamps — a cell of the facets here and there lit at its middle, more
  // of them the brighter the real place is, each with its pool of light on the ground — and from far off the glow of them all.
  float night = u_life * max(ramp(0.07, -0.09, dot(upv, u_sun)), 1.0 - ramp(0.02, 0.12, ECL)) * (1.0 - ramp(0.15, 0.40, steepWas(steep))) * (1.0 - beach);   // (by night — or in the Moon's shadow; and not on a beach's sand)
  if (night > 0.0) {
    float lit = texture2D(u_lights, bandUv(uv, 0.0)).r * night;   // (the first of that picture's bands: under it are the sea's ice, the lakes, the reefs)
    float many = clamp(lit * 1.9, 0.0, 1.0), on = step(fract(f1.a * 13.7), many) * (0.6 + 0.6 * fract(f1.a * 5.3));
    float pool = ramp(0.40, 0.96, f1.b), lamp = on * (3.2 * ramp(0.91 - a1, 0.91 + a1, f1.b) + 0.55 * pool * pool * pool);   // (a lamp is a point, with a small soft pool of light about it: not its cell lit, nor a bright tile)
    // (not at one's feet: there is nothing there that could be their source, and the grass does not take their light, so they showed between its blades as sparks)
    // Amber residential pools, cooler lamps in the brightest districts,
    // and a continuous low glow once the individual lights shrink to points.
    vec3 source = mix(vec3(1.0,0.66,0.31), vec3(0.91,0.92,1.0), smoothstep(0.28,0.85,lit) * (0.22 + 0.78 * f1.a));
    float bulbs = step(0.004, lit) * (0.35 + 0.65 * lit) * mix(0.37 * many, lamp, w1);
    float spill = lit * (0.09 + 0.43 * lit) * ramp(2.0, 18.0, dist);
    col += (source * bulbs + vec3(1.0,0.53,0.21) * spill) * smoothstep(0.5,2.4,dist) * (1.0 - wet);
  }
  return col;
}
`;
// The sea: a cap of the globe, rings of it round the point under the eye and out to the edge of the world, fine
// close by. And on it every island whose ground is not built yet: painted from the chart.
// The ship's own shadow on the ground: the ship itself, as the sun sees it. Its model is drawn flat into a small
// picture, looking down the sun's ray (shipPicture, further on): white where the ship stands in the sun's way. A
// place on the ground is in its shadow where the ray from it to the sun goes through the white. So the shadow has
// the ship's own outline (its nose, its wings, its two tails, its engines and its pods) as it lies, banked or
// pitched; and it lies on the ground as the ground is, into a crater and over its rim.
// The sun is a disc, so a shadow's edge is as wide as the ground is far from the ship along the ray: SHADE_SUN of
// that. Sharp at its feet, then, and soft under a ship in the air: read from the picture's smaller copies, which
// are the picture blurred (where the browser cannot ask for a copy by name, SHADE_LOD, the edge is the sharp one at
// every height). From higher still the whole of it pales, from SHADE_FAR[0] units along the ray, and is gone by
// SHADE_FAR[1]: under which no ground further than 3 units from the ship is asked.
const SHADE_N = 512, SHADE_R = 1.35 * SHIP_OUT, SHADE_SUN = 0.02, SHADE_FAR = [0.5, 3.0];   // the picture: so many points across, and so far in the model from the ship's middle to its edge (the room about the ship is for its blurred copies)
const SHADE_LOD = !!gl.getExtension("EXT_shader_texture_lod");
const SHIP_HEAD = SHADE_LOD ? "#extension GL_EXT_shader_texture_lod : enable\n" : "";
const SHIP_SHADE = `uniform vec4 u_ship; uniform mat3 u_shipAx;   // where the ship is, and how much of its shadow is wanted; and its axes (a place from the ship, in the ship's own model)
uniform sampler2D u_shipPic; uniform vec4 u_shipX, u_shipY, u_shipZ;   // the picture; a place in the model, across the picture and up it (0 to 1); and along the ray (how far short of the ship a place is, units: w, how far toward the sun the ship's furthest corner is)
float shipRead(vec2 q, float lod){ return ${SHADE_LOD ? "texture2DLodEXT(u_shipPic, q, lod).r" : "texture2D(u_shipPic, q).r"}; }
float shipPic(vec2 q, float lod){                      // the picture there, at one of its copies: a smooth curve through its points (four reads), so that neither its own points nor a small copy's are seen as squares
  vec2 n = vec2(${SHADE_N.toFixed(1)} * exp2(-lod)), p = q * n - 0.5, i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (i - 0.5 + w1 / g0) / n, h1 = (i + 1.5 + w3 / g1) / n;
  return g0.y * (g0.x * shipRead(vec2(h0.x, h0.y), lod) + g1.x * shipRead(vec2(h1.x, h0.y), lod)) + g1.y * (g0.x * shipRead(vec2(h0.x, h1.y), lod) + g1.x * shipRead(vec2(h1.x, h1.y), lod));
}
float shipShade(vec3 P){
  vec3 rel = P - u_ship.xyz;
  if (u_ship.w <= 0.0 || dot(rel, rel) > 9.0) return 1.0;
  vec3 o = u_shipAx * rel;
  float t = dot(o, u_shipZ.xyz);                        // how far short of the ship this place is, along the ray
  vec2 q = vec2(dot(o, u_shipX.xyz) + u_shipX.w, dot(o, u_shipY.xyz) + u_shipY.w);
  if (t < -u_shipZ.w || min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) return 1.0;   // (on the sun's side of all of it; or the ray passes clear of the picture: most of the ground's does)
  float far = max(t, 0.0), lie = abs(u_shipZ.y);        // how far off the ship is, for its shadow's softness here: by its middle; or, where the sun looks on it flatwise, by the plane its wings lie in (which is what the ground under a standing ship is in the shadow of)
  if (lie > 0.02) far = mix(far, max((o.y + 0.03) * 0.01 / u_shipZ.y, 0.0), smoothstep(0.02, 0.05, lie));
  float lod = ${SHADE_LOD ? "min(log2(1.0 + " + (SHADE_SUN * SHADE_N / (2 * SHADE_R * 0.10)).toFixed(2) + " * far), 6.0)" : "0.0"};   // (the edge's width in the picture's points; no copy smaller than the sixth, whose points are still clear of the picture's edge)
  return 1.0 - u_ship.w * shipPic(q, lod) * (1.0 - smoothstep(${SHADE_FAR[0].toFixed(2)}, ${SHADE_FAR[1].toFixed(2)}, far));
}
`;
const SHADE_UNIT = 14;                                 // the texture unit the picture is read on: one no other picture of the game's is given (a machine with fewer units than that has no ship's shadow: none such has the Earth's pictures either)
// On the Earth the ground and the sea ask as the Moon's ground does, at each point of the picture. Its grass and its plants are lit at
// their corners (a blade at its root), and ask there, in their vertex shaders: one reading of the picture's copy
// (shipShadeV; the ship's place is u_shipS there, the grass having a u_ship of its own, its engines' wash). Each only
// where the machine has a unit to spare for one picture more in that shader; where it has not, that part of the
// world is without the ship's shadow, as all of it was.
const SHADE_OK = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) > SHADE_UNIT;
const SHIP_SHADE_FS = SHADE_OK ? SHIP_SHADE : "float shipShade(vec3 P){ return 1.0; }\n";
const SHIP_SHADE_V = `uniform vec4 u_shipS; uniform mat3 u_shipAx; uniform sampler2D u_shipPic; uniform vec4 u_shipX, u_shipY, u_shipZ;
float shipShadeV(vec3 P){
  vec3 rel = P - u_shipS.xyz;
  if (u_shipS.w <= 0.0 || dot(rel, rel) > 9.0) return 1.0;
  vec3 o = u_shipAx * rel;
  float far = dot(o, u_shipZ.xyz);
  vec2 q = vec2(dot(o, u_shipX.xyz) + u_shipX.w, dot(o, u_shipY.xyz) + u_shipY.w);
  if (far < -u_shipZ.w || min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) return 1.0;
  far = max(far, 0.0);
  return 1.0 - u_shipS.w * texture2DLod(u_shipPic, q, min(log2(1.0 + ${(SHADE_SUN * SHADE_N / (2 * SHADE_R * 0.10)).toFixed(2)} * far), 6.0)).r * (1.0 - smoothstep(${SHADE_FAR[0].toFixed(2)}, ${SHADE_FAR[1].toFixed(2)}, far));
}
`;
const shipShadeV = most => SHADE_OK && gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) > most ? SHIP_SHADE_V : "float shipShadeV(vec3 P){ return 1.0; }\n";   // (most: how many pictures that vertex shader reads already)
// With the sun on the horizon a shadow has no end, and what the picture would lay along the ground is scraps of
// one: under SHADE_LOW[0] degrees of sun the Earth has none, and all of it from SHADE_LOW[1].
const SHADE_LOW = [1.5, 5.0].map(a => Math.sin(a * Math.PI / 180));
const SEA_VS = `attribute vec2 a_p;       // how far out a ring is (0 under the eye, 1 at the edge), and which way round
uniform vec3 u_capE, u_capN; uniform float u_cap;   // two ways across the sea under the eye; the angle, at the planet's centre, out to the edge
varying vec3 v_P;
` + WORLD + HEAD + `void main(){
  float th = u_cap * (0.35 * a_p.x + 0.65 * a_p.x * a_p.x * a_p.x * a_p.x);
  v_P = u_R * (cos(th) * normalize(u_eye) + sin(th) * (cos(a_p.y) * u_capE + sin(a_p.y) * u_capN));
  gl_Position = project((v_P - u_eye) * u_cam);
}`;
const SEA_FS = (SHADE_OK ? SHIP_HEAD : "") + FS_HEAD + SHIP_SHADE_FS + `varying vec3 v_P;
uniform sampler2D u_map;    // the chart: the planet's six maps side by side
#define FAR_LAND
float MAPF, EDGE, EDGEPX;   // which of the six maps mapOf last answered from; and, for the point being drawn: 1 where it and a point beside it are on different maps, and how much of the globe a pixel covers there (see main)
` + WORLD + SURFACE + `// Where a place on the globe is in the maps: which face it is on, and where on that face's map.
vec2 mapOf(vec3 d){
  vec3 a = abs(d); float f; vec2 t;
  if (a.x >= a.y && a.x >= a.z) { if (d.x > 0.0) { f = 0.0; t = vec2(-d.z, d.y) / d.x; } else { f = 1.0; t = vec2(d.z, d.y) / -d.x; } }
  else if (a.y >= a.z)          { if (d.y > 0.0) { f = 2.0; t = vec2(d.x, -d.z) / d.y; } else { f = 3.0; t = vec2(d.x, d.z) / -d.y; } }
  else                          { if (d.z > 0.0) { f = 4.0; t = d.xy / d.z; } else { f = 5.0; t = vec2(-d.x, d.y) / -d.z; } }
  MAPF = f;
  return vec2((f - 2.5) * ${PITCH.toFixed(1)} + u_R * atan(t.x), u_R * atan(t.y));
}
void main(){
  vec3 up = normalize(v_P), P = up * u_R, rel = P - u_eye;
  vec2 x = mapOf(up);
  // (The six maps lie side by side, so across an edge between two faces of the globe a place in the maps jumps from
  // one map to another, though the globe does not. The graphics card tells how far apart in a picture two neighbouring
  // points of the screen are by that place, and so do the land's colours below. For the points on either side of an
  // edge it therefore took the chart's smallest copy, which is all one colour, the sea's, and took a pixel to cover a
  // whole map, so that every lake was spread over it: a thin dashed line, sea-blue over grey, along all twelve edges
  // across whatever land lay there, one of them down the middle of Australia, from as high as this chart paints the
  // land. So those points are known (EDGE), read the chart at its full size as the points beside them do, and are
  // told how much ground a pixel covers by the globe itself (EDGEPX).)
  EDGE = 0.0; EDGEPX = 0.0;
${FINE ? "  EDGE = step(0.5, abs(dFdx(MAPF)) + abs(dFdy(MAPF))); EDGEPX = u_R * max(length(dFdx(up)), length(dFdy(up)));\n" : ""}  vec4 m = texture2D(u_map, vec2(x.x / ${(6 * PITCH).toFixed(1)} + 0.5, x.y / ${(2 * planet.half).toFixed(1)} + 0.5), -16.0 * EDGE);
  float d = m.r * 5.12 - 2.56;
  ECL = sunLeft(P);
  daylight(up);
  SUNC *= sunThrough(P) * ridgeShade(P) * shipShade(P);   // (the ship's own shadow, on the water as on the shallows the ground draws beside it)
  ${MATERIALS ? "AMBC *= contactShade(P);" : ""}
  vec3 lampOn = lamp(P, up); AMBC += LAMP_SEA * lampOn;   // (the ship's lamps: water takes less of them than land does)
  vec3 col;
  if (d < 0.0) col = seaShade(P, x, rel, -d) + lampOn * LAMP_BACK;   // (…and what its own body throws back of them: see LAMP_BACK)
  else {
    float a = m.a * 255.0, stone = step(127.5, a);
    // (Real land is marked in two channels at once, as no island is: a bar or a skerry has the whole of the first and
    // half of the second at most, and every other kind under a fifth of the first. The chart is read blended, so along a
    // real coast both marks fall away together toward the sea, and it is land for as long as they keep step and the
    // first is over that fifth. Asked for nearly the whole of it, a low shelving shore failed, and was drawn as an
    // island's ground: a thin dark line round every frozen coast of the Arctic, snow on one side of it and pack ice on
    // the other, where the built ground has none — so that the lines came in under the eye, from the world's edge
    // inward, as the ship rose and the built ground was let go.)
    if (m.g > 0.21 && a > 204.0 * m.g) {                 // the real land: its own colours, and its relief told by the light (a little larger than life, from so far)
      vec3 t1 = normalize(cross(up, vec3(0.31, 0.83, 0.46))), t2 = cross(up, t1);
      float m0 = max(metresAt(x), 0.0), k = 2.2 * ${EARTH_UP.toExponential(6)} / (0.0045 * u_R);
      if (m0 <= 0.0) m0 = (d - 0.06) / (9.0 * ${(EARTH_UP * EARTH_WAS / EARTH_TALL).toExponential(6)});   // (an island of the finer ground: the Earth's own picture has sea there, and the chart tells its height — up to 440 m of it)
      float s1 = (max(metresAt(mapOf(normalize(up + t1 * 0.0045))), 0.0) - m0) * k, s2 = (max(metresAt(mapOf(normalize(up + t2 * 0.0045))), 0.0) - m0) * k;
      col = realShade(vec3(x.x, u_sea + m0 * ${EARTH_UP.toExponential(6)}, x.y), normalize(up - t1 * s1 - t2 * s2), up, d, m.b, length(rel), vec3(0.0, 1.0, 0.0), 1.0 - step(${(FAR_REACH - 12).toFixed(1)}, length(rel)));   // (plain, where the built ground will cover it)
    } else
    col = groundShade(vec3(x.x, u_sea, x.y), up, up, d, vec4(m.g * 2.55, m.b, (a - 128.0 * stone) / 100.0, stone), 1.0);
  }
  gl_FragColor = vec4(haze(col, P, rel), ${MATERIALS ? "0.45 * waterGloss" : "1.0"});
}`;
// A world's ground, built, with (on the planet) the shallows round it: a_d is how far inland (+) or offshore (−) each point lies.
const LAND_VS = `attribute vec3 a_p; attribute vec3 a_n; attribute float a_d; attribute vec4 a_k;
varying vec3 v_P; varying vec3 v_n; varying vec3 v_w; varying float v_d; varying vec4 v_k; varying vec3 v_m; varying float v_ec; varying vec4 v_hue;
${gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) >= 1 ? '#define CORNERS_LOOK' : ''}
uniform sampler2D u_biome; uniform float u_hue;   // the land's true colour (under the biomes in that picture), looked at here, at the ground's corners, once it has come: see countryAt. (CORNERS_LOOK: where a vertex shader can look at a picture at all; where it cannot, the land close to keeps its colour as drawn.)
uniform float u_tall;       // how much of its relief the ground is drawn with: all of it, but for the moon from far off, which is a true ball
uniform float u_reach;      // the planet: how far from the eye its ground is built at all (0, as for the moon: everywhere)
` + WORLD + HEAD + `
#ifdef CORNERS_LOOK
vec4 hueAt(vec2 x){                            // (the place in the worlds' pictures as realCell finds it, see REAL; and hueOf, see COUNTRY_GLSL)
  float f = clamp(floor(x.x / ${PITCH.toFixed(1)} + 3.0), 0.0, 5.0);
  vec2 st = clamp(vec2(x.x - (f - 2.5) * ${PITCH.toFixed(1)}, x.y) / (u_R * 1.5707963) + 0.5, 0.0, 1.0);
  if (f < 1.5) st.x = 1.0 - st.x; else if (f < 3.5) st.y = 1.0 - st.y; else { st.x = 1.0 - st.x; f = 9.0 - f; }
  vec3 t = texture2D(u_biome, vec2((f * 193.0 + 0.5 + st.x * 192.0) / 2310.0, (385.5 + st.y * 192.0) / 578.0)).rgb;
  float hi = max(t.r, max(t.g, t.b)), lo = min(t.r, min(t.g, t.b));
  vec3 seen = t * t * 1.30 + 0.012;
  float real = dot(seen, vec3(0.30, 0.59, 0.11));
  return vec4(seen / real * mix(1.0, clamp(real / 0.40, 0.55, 1.25), 0.35), smoothstep(0.08, 0.25, (hi - lo) / max(hi, 0.02)));
}
#endif
void main(){
  vec3 e, n;
  v_hue = vec4(0.0);
#ifdef CORNERS_LOOK
  if (u_hue > 0.0) v_hue = hueAt(a_p.xz);
#endif
  v_P = onGlobe(vec3(a_p.x, u_sea, a_p.z), e, n);
  // The planet's ground is built only so far from the eye (see tendLand); beyond, the land is the sea's own flat
  // picture of it. So that the built ground does not end in an edge — a slab of mountains or of ice standing over
  // the flat land beyond it — its relief is drawn lower and lower with distance, and has run out to nothing before
  // the built ground does. (From far enough out the whole planet is so: a ball, its relief told by the light.)
  float tall = u_tall * (u_reach > 0.0 ? 1.0 - smoothstep(0.64 * u_reach, 0.86 * u_reach, length(v_P - u_eye)) : 1.0);
  v_P *= 1.0 + (a_p.y - u_sea) * tall / u_R;
  v_n = e * a_n.x + normalize(v_P) * a_n.y + n * a_n.z; v_w = a_p; v_d = a_d; v_k = a_k; v_m = a_n;
  v_ec = sunLeft(v_P);                                   // (the Moon's shadow, worked out at the ground's corners: they are close set beside the shadow's edge)
  gl_Position = project((v_P - u_eye) * u_cam);
}`;
// A small patch in the local tangent plane, shared by ground and blades.
// Red stores contact occlusion and green stores the soft shadow cast away
// from the sun. No second draw of branches and leaves is needed.
const CROWN_RES = 384, CROWN_WIDTH = 16;
const GRASS_SHADOW = MATERIALS && gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) >= 8;
const CROWN_LIGHT = MATERIALS ? `uniform sampler2D u_crowns;
uniform vec3 u_crownX, u_crownY;
uniform float u_crownStrength;
void shadeUnderTrees(vec3 at) {
  if (u_crownStrength <= 0.0) return;
  vec2 q = vec2(dot(at, u_crownX), dot(at, u_crownY));
  float fade = u_crownStrength * (1.0 - smoothstep(0.31, 0.46, length(q)));
  if (fade <= 0.0) return;
  vec2 cover = texture2D(u_crowns, q + 0.5).rg * fade;
  AMBC *= 1.0 - 0.54 * cover.r;
  SUNC *= 1.0 - 0.70 * max(cover.g, cover.r * 0.48);
}
` : "";
const LAND_FS = (SHADE_OK ? SHIP_HEAD : "") + FS_HEAD + SHIP_SHADE_FS + `varying vec3 v_P; varying vec3 v_n; varying vec3 v_w; varying float v_d; varying vec4 v_k; varying vec3 v_m; varying float v_ec; varying vec4 v_hue;
#define K_GIVEN
` + WORLD + SURFACE + CROWN_LIGHT + `void main(){
  // Beyond its own shallows the sea is the sea's to draw: what lies in the sea's surface there is left to it. But only
  // what lies in the sea's surface. A triangle that runs from a high corner of the land down to a corner in deep water
  // is "far offshore" by a_d over most of its length while it still stands high above the sea, and it is the face of
  // the cliff: thrown away, it left the land open underneath, so that one saw in under a tall coast from the water.
  if (v_d < -0.30 && v_w.y - u_sea < 0.006) discard;
  vec3 up = normalize(v_P), rel = v_P - u_eye;
  ECL = v_ec;
  daylight(up);
  SUNC *= sunThrough(v_P) * ridgeShade(v_P) * shipShade(v_P);   // (the ship's own shadow: the sun itself is hidden there, as under a cloud)
  // The waterline is where the ground comes up out of the sea, found here, at each point of the picture, by the
  // ground's own height: what lies in the sea's surface is water (shallow over the sand near the shore), and whatever
  // stands above it is land, however near the shore it is — so against a cliff the sea runs level along its foot.
  bool sea = v_d < 0.0 && v_w.y - u_sea < 0.006;
  // (Not in a lake's shoals. An outlined lake whose bed the heights have at the sea's level or a little under it —
  // the IJsselmeer; the shallows of Lake Eyre — is all shore to the sea's shader, and all surf: a white streak over
  // the lake. Its shallow water is the lake's: fresh and still. Under five metres only (0.04 of the corners'
  // number). Okeechobee and the great lakes, whose beds the heights once had under the sea's level, stand at their
  // own surfaces in the data now (see /terrain.js) and no longer come here.)
  if (sea && v_d > -0.04 && u_lit > 0.5 && lakeShore(realUv(v_w.xz)) < 0.0) sea = false;
  ${MATERIALS ? "AMBC *= contactShade(v_P); if (!sea) shadeUnderTrees(v_P);" : ""}
  vec3 lampOn = lamp(sea ? up * u_R : v_P, sea ? up : normalize(v_n)); AMBC += (sea ? LAMP_SEA : 1.0) * lampOn;   // (the ship's lamps: on the land; and on the water, as the sea's own shader has them)
  float d = max(v_d, 0.0);
  K_hue = v_hue;                                         // (what the land's colour is turned toward, from the ground's corners: see countryAt)
  K_was = v_k.x < -0.5 ? clamp(v_k.z, 1.0, ${Math.max(EARTH_WAS / EARTH_TALL, 1).toFixed(4)}) : 1.0;
  if (v_k.x < -0.5) K_off = v_k.w;                       // (the real ground: how far off the shore the place is, as its corners have it: for the beach — see countryAt)
  vec3 litGround = haze(sea ? seaShade(up * u_R, v_w.xz, rel, -v_d) + lampOn * LAMP_BACK : v_k.x < -0.5 ? realShade(v_w, normalize(v_n), up, d, v_k.y, length(rel), normalize(v_m), 0.0) : groundShade(v_w, normalize(v_n), up, d, v_k, smoothstep(14.0, 26.0, length(rel))), v_P, rel);
  gl_FragColor = vec4(litGround, ${MATERIALS ? "0.45 * waterGloss" : "1.0"});
}`;
// The light in the Earth's full shadow (see ECLIPSE, and shipLight, which share it): toward the shadow's edge, on its axis, the grey-blue at the very edge, and how deep that band is.
const BENT = { edge: [0.66, 0.22, 0.075], core: [0.30, 0.036, 0.016], blue: [0.20, 0.22, 0.25], band: 0.14 };
// The moon's ground, and its boulders. v_d: how much of a crater's rim a place is; v_k: how deep in a crater's
// bowl or a canyon, how much of a sea of lava, how bright with a young crater's rays, and 1 for a boulder. Pale
// dust on the highlands and dark basalt in the seas, under a hard white sun and a black sky — and, on its night
// side, the faint blue light of the planet.
// An eclipse. From any place the sun is a disc on the sky, and so is a world that comes before it, each of its true
// size: sunSeen is the share of the sun's disc that is left showing — 1 all of it, 0 none (the world's full shadow,
// its umbra; between, its penumbra) — so a shadow's edge is the curve and the softness the two discs make it.
// `deep`: how far into the full shadow the place is, 0 at its edge, 1 on its axis. (For the Moon it is worked out
// at each corner of its ground, MOON_VS, a quarter of a unit apart where the shadow's edge is some forty wide:
// done for every point of the picture it gave the same picture, at a millisecond and a half a frame with the Moon
// filling a large screen.)
const ECLIPSE = `uniform vec4 u_shSun, u_shBy;   // the sun, and the world that can come before it: where each is from this world's centre, in this world's axes, and its radius (u_shBy.w 0: nowhere near, and nothing is worked out)
uniform float u_shRed;          // how much of the red light in the full shadow is seen (see moonRed, redSeen): from afar little while any of this world is still in the sun, all of it when none is; from the world itself all of it
float sunSeen(vec3 P, out float deep){
  vec3 s = u_shSun.xyz - P, b = u_shBy.xyz - P;
  float rs = asin(u_shSun.w / length(s)), rb = asin(min(u_shBy.w / length(b), 1.0)), d = max(atan(length(cross(s, b)), dot(s, b)), 1e-5);   // how big each looks, and how far apart their centres are, as angles
  deep = (rb - rs - d) / max(rb - rs, 1e-4);
  float over = rs * rs * acos(clamp((d * d + rs * rs - rb * rb) / (2.0 * d * rs), -1.0, 1.0)) + rb * rb * acos(clamp((d * d + rb * rb - rs * rs) / (2.0 * d * rb), -1.0, 1.0))
             - 0.5 * sqrt(max((rs + rb - d) * (d + rs - rb) * (d - rs + rb) * (d + rs + rb), 0.0));   // the part of the sun's disc the other covers: where two circles overlap
  return clamp(1.0 - over / (3.14159265 * rs * rs), 0.0, 1.0);
}
// The Earth's full shadow is not black. Its air bends sunlight round into it — the light of every sunrise and sunset
// there is, at once — and that is what the Moon is seen by in an eclipse: copper red, deepest on the shadow's axis,
// paler and more orange toward its edge; and just inside the edge a thin grey-blue, the light that came through
// the ozone high up, which takes the red out of it. (It is faint beside any of the sun itself: only as the last of
// the disc goes is it seen at all.) And beside a Moon part of which is still in the sun it is not seen: the part in
// the shadow is a dark bite out of it, as the eye and a photograph have it, and the red comes up as the last of the
// Moon goes in (u_shRed).
vec3 sunlight(vec3 white, vec3 P){
  if (u_shBy.w <= 0.0) return white;
  float deep, seen = sunSeen(P, deep), g = clamp(deep, 0.0, 1.0);
  vec3 bent = mix(vec3(BENT_BLUE), mix(vec3(BENT_EDGE), vec3(BENT_CORE), pow(g, 0.7)), smoothstep(0.0, BENT_BAND, deep));
  return white * seen + bent * u_shRed * pow(1.0 - seen, 6.0);
}
`.replace("BENT_EDGE", BENT.edge + "").replace("BENT_CORE", BENT.core + "").replace("BENT_BLUE", BENT.blue + "").replace("BENT_BAND", BENT.band.toFixed(3));
// The Moon's ground and boulders are placed as the land's are (LAND_VS), and given their sunlight: all of it, but in an eclipse.
const MOON_VS = `attribute vec3 a_p; attribute vec3 a_n; attribute float a_d; attribute vec4 a_k;
varying vec3 v_P; varying vec3 v_n; varying vec3 v_w; varying float v_d; varying vec4 v_k; varying vec3 v_sun;
uniform float u_tall;
` + WORLD + HEAD + ECLIPSE + `void main(){
  vec3 e, n;
  v_P = onGlobe(vec3(a_p.x, u_sea + (a_p.y - u_sea) * u_tall, a_p.z), e, n);
  v_n = e * a_n.x + normalize(v_P) * a_n.y + n * a_n.z; v_w = a_p; v_d = a_d; v_k = a_k;
  v_sun = sunlight(vec3(1.60, 1.52, 1.40), v_P);
  gl_Position = project((v_P - u_eye) * u_cam);
}`;
const MOON_FS = `precision highp float;
varying vec3 v_P; varying vec3 v_n; varying vec3 v_w; varying float v_d; varying vec4 v_k; varying vec3 v_sun;
uniform float u_through;   // by day, in the planet's air: how far the unlit part is seen through (the lit air before it is all there is to see); 0 by night, in space, and in an eclipse of the sun
uniform sampler2D u_moonTex; uniform float u_realMoon, u_far; uniform vec3 u_tint, u_glow;   // the real Moon's picture (its brightness in the blue), and whether there is one; how far off it is seen from (0 near, 1 far); and what the planet's air does to it, seen through that: a slight warmth when it is very low at dusk, and a little of the sky's light added in front of it
` + WORLD + REAL + `void main(){
  vec3 up = normalize(v_P), n = normalize(v_n), q = v_P;
  float h = v_w.y - u_sea, close = 1.0 / (1.0 + 0.004 * dot(v_P - u_eye, v_P - u_eye)), rock = v_k.w, steep = 1.0 - dot(n, up);
  // close to, the dust is rough: small pits and stones, as slopes in the light
  if (close > 0.02 && rock < 0.5) {
    vec3 e1 = normalize(cross(up, vec3(0.31, 0.83, 0.46))), e2 = cross(up, e1);
    float a0 = noise3(q * 5.0) + 0.5 * noise3(q * 19.0), ax = noise3((q + e1 * 0.05) * 5.0) + 0.5 * noise3((q + e1 * 0.014) * 19.0), ay = noise3((q + e2 * 0.05) * 5.0) + 0.5 * noise3((q + e2 * 0.014) * 19.0);
    n = normalize(n - close * (e1 * (ax - a0) + e2 * (ay - a0)) * 0.8);
  }
  float tone = 0.88 + 0.22 * (noise3(q * 0.9) - 0.5) + 0.20 * (noise3(q * 3.3 + 7.0) - 0.5) + close * (0.16 * (noise3(q * 13.0) - 0.5) + 0.12 * (noise3(q * 47.0) - 0.5));
  vec3 alb = mix(vec3(0.80, 0.78, 0.74) * 0.50, vec3(0.62, 0.65, 0.72) * 0.19, v_k.y) * tone * (0.84 + 0.22 * smoothstep(-0.6, 1.6, h));
  alb *= 1.0 + 0.40 * smoothstep(0.10, 0.45, steep);        // bare rock on the steep places: paler than the dust
  alb *= (1.0 + 0.55 * v_d * v_d) * (1.0 - 0.42 * smoothstep(0.0, 0.7, v_k.x));   // craters: bright rims of thrown-out dust, dark floors
  alb = mix(alb, vec3(0.66, 0.65, 0.62) * tone, 0.62 * v_k.z);                    // and the rays of the young ones
  if (u_realMoon > 0.5) {                              // the real Moon: as bright, place by place, as the real one is — dark seas, pale highlands, the rays of Tycho
    float a = texture2D(u_moonTex, realUv(v_w.xz)).b;
    alb = mix(vec3(0.60, 0.63, 0.70), vec3(0.82, 0.80, 0.76), smoothstep(0.30, 0.62, a)) * (0.05 + 0.62 * a * a + 0.10 * a) * mix(tone, 1.0, u_far);
    alb *= 1.0 + (1.0 - u_far) * (0.30 * smoothstep(0.10, 0.45, steep) + 0.30 * v_d * v_d - 0.25 * smoothstep(0.0, 0.7, v_k.x));
  }
  alb = mix(alb, mix(vec3(0.34, 0.33, 0.32), vec3(0.20, 0.21, 0.23), v_k.y) * (0.8 + 0.5 * noise3(q * 9.0)), rock);
  n = normalize(n + (n - up * dot(n, up)) * mix(1.2, 0.0, rock) * (1.0 - u_far));   // (close to, the lie of the land is told a little larger than life, as low light tells it)
  { float ny = dot(n, up); vec3 g = (n - up * ny) / max(ny, 0.05) * (u_realMoon > 0.5 ? ${(MOON_WAS / MOON_TALL).toFixed(4)} : 1.0);   // (the real Moon's slope here as it was drawn at MOON_WAS: the far Moon is shaded as it was then)
    n = normalize(mix(n, up + g / sqrt(1.0 + dot(g, g)) * 0.22, u_far)); }                   // (from far off it is a smooth ball, its relief only a soft shading where the light is low)
  float sun = mix(max(dot(n, u_sun), 0.0), pow(max(dot(n, u_sun), 0.0), 0.62), u_far) * smoothstep(-0.03, 0.05, dot(up, u_sun));
  vec3 col = alb * (v_sun * sun + 0.012 + vec3(0.05, 0.075, 0.12) * max(dot(n, u_other), 0.0) * (0.5 + 0.5 * dot(u_other, -u_sun)) + lamp(v_P, n));   // (v_sun: the sun's light here — all of it, but in an eclipse)
  float lit = smoothstep(0.0, 0.50, sun * max(v_sun.r, max(v_sun.g, v_sun.b))) * step(0.0, dot(up, u_eye - v_P));   // (how well the sun is on the place: where it barely is, the place is no brighter than the sky, and is not seen against it either. And the far side of the ball, which the near side hid when it was solid, is not to show through it)
  gl_FragColor = vec4(show(col) * u_tint + u_glow, 1.0 - u_through * (1.0 - lit));
}`;
// The shadows the land itself throws when the sun is low: a peak's across a plain, a crater wall's across its floor.
// They are found at the ground's corners, not at each pixel (which was tried: ten looks at the heights for every pixel
// of the Moon cost two to three thousandths of a second a frame close to the ground). At a corner the sun's ray is
// followed out over the world's own picture of its heights (the real ones: twelve looks, each farther than the last, as
// far as the highest ground could reach; round the globe and across the edges of the maps, landHigh finding the face
// it is over, so no shadow stops at one), and what is kept is how clear of the land the ray passes: the least, over
// the looks, of its height over the ground for each unit it has gone — the tangent of the angle by which the sun
// clears the land's skyline that way; under nought, the land is in the way. That number is laid across each triangle
// and the shadow's edge drawn where it crosses nought: a sharp edge, straight across each triangle, as everything
// here is faceted. Only what the real data holds throws these; the small craters and the boulders throw their own.
// (Fine ground slides its number to the coarser ground's with its shape — the coarser triangle's three corners are
// looked from as well — so a shadow's edge does not step where fine ground meets coarse.)
const MOON_REAL_TOP = 10300 * MOON_UP;   // the highest the Moon's real ground stands (its data's highest point is 10,288 m)
moon.high = MOON_REAL_TOP + 0.1;         // (and the highest anything drawn of it stands: a boulder on that. What is over the horizon is judged by it — see gather; moon.top is the flight's bound, which has room)
let landShadows = 1;                     // (a test may ask for the ground without them)
// Light thrown back into the Moon's shadows by the sunlit ground about them (a crater's wall that faces away from the
// sun looks at the wall the sun is full on). OFF: 0. It has not been asked for; 0.12 is the strength it was tried
// and pictured at. With it off the shader is, to the letter, without it.
const BOUNCE = 0;
const VTF = gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) > 0;   // can a vertex shader read a picture? (where not, the land throws no shadows)
// landClearGlsl(o): that search, as a chunk for any world's vertex shader (the Moon's own, below; the other planets take
// it through /planets.js's tools). It declares `uniform highp sampler2D <tex>` (the world's heights as /terrain.js
// lays them: six faces side by side, o.cells cells to a face's edge, metres + 12000 in R and G) and `uniform vec4
// <land>` (units to a metre of the real thing; the highest its real ground stands, in units; whether these shadows
// are wanted, 1; and the metres its datum lies over the picture's), and defines `float <name>(vec3 up, vec3 sun)`:
// how clear of the land the sun's ray from that place passes, -0.1 to 0.1, under nought in shadow. up and sun: unit
// vectors in the picture's own axes (those terrain's height(x, y, z) is asked in) — or, with o.mirror, in the axes
// of a world drawn as in a mirror, z for -z, as the Earth and the Moon are here (see realUv). reach, first, grow:
// how far it looks, in units, where its first look is, and how much further each next one (o.looks of them).
function landClearGlsl(o){
  o = o || {};
  const name = o.name || "landClear", tex = o.tex || "u_moonTex", land = o.land || "u_land", n = o.cells || 384, high = name + "High";
  const fl = v => Number.isInteger(v) ? v.toFixed(1) : String(v), reach = fl(o.reach || 5.2), first = fl(o.first || 0.16), grow = fl(o.grow || 1.37), looks = o.looks || 12, span = fl(o.span || 0.1), lift = fl(o.lift || 0.004);   // (span: the clearance kept, each way; lift: how far over the ground the ray begins)
  if (!VTF) return `float ${name}(vec3 up, vec3 sun){ return ${span}; }\n`;
  return `uniform highp sampler2D ${tex};
uniform vec4 ${land};
float ${high}(vec3 D){
  vec3 a = abs(D), l; float f;
` + [[0, 1, "x"], [2, 3, "y"], [4, 5, "z"]].map(([fp, fm, ax], k) => {
    const one = f => `{ f = ${f}.0; l = vec3(${[0, 1, 2].map(i => "dot(D, vec3(" + FACES[f][i].map(v => v.toFixed(1)).join(", ") + "))").join(", ")}); }`;
    return `  ${k ? "else " : ""}${k === 0 ? "if (a.x >= a.y && a.x >= a.z) " : k === 1 ? "if (a.y >= a.z) " : ""}{ if (D.${ax} > 0.0) ${one(fp)} else ${one(fm)} }\n`;
  }).join("") + `  vec2 st = clamp(atan(l.xy / l.z) / 1.5707963 + 0.5, 0.0, 1.0);   // (where in that face's picture: as realUv has it)
` + (o.mirror ? `  if (f < 1.5) st.x = 1.0 - st.x; else if (f < 3.5) st.y = 1.0 - st.y; else { st.x = 1.0 - st.x; f = 9.0 - f; }
` : "") + `  vec4 t = texture2D(${tex}, (vec2(f * ${fl(n + 1)} + st.x * ${fl(n)}, st.y * ${fl(n)}) + 0.5) / vec2(${fl(6 * (n + 1))}, ${fl(n + 1)}));
  return (t.r * 65280.0 + t.g * 255.0 - 12000.0 - ${land}.w) * ${land}.x;
}
float ${name}(vec3 up, vec3 sun){
  float su = dot(up, sun);
  if (${land}.z < 0.5 || su > 0.55 || su < -0.06) return ${span};
  float h0 = ${high}(up) + ${lift}, far = min((${land}.y - h0) / max(su, 0.02), ${reach}), t = ${first}, s = ${span};
  vec3 O = up * (u_R + h0);
  for (int i = 0; i < ${looks}; i++) {
    if (t > far || s < -${span}) break;
    vec3 Q = O + sun * t;
    s = min(s, (length(Q) - u_R - ${high}(Q)) / t);
    t *= ${grow};
  }
  return max(s, -${span});   // (kept between a span each way, a tenth unless said: so that between a corner in shadow and one out of it the edge falls half way, not by how deep in or how far out they are)
}
`;
}
const LAND_CLEAR = landClearGlsl({ mirror: true, span: 0.1 * MOON_TALL / MOON_WAS, lift: 0.004 * MOON_TALL / MOON_WAS * MOON_GREW, reach: 5.2 * MOON_GREW, looks: 10 + 2 * MOON_GREW });   // (a tenth and 0.004 were for the Moon MOON_WAS times tall)
// The Moon's ground close to, once /airless.js is in (which see): the same real brightness and the same sunlight,
// and on them the craters the real map is too coarse to hold — each a slope's tilt, a shadow of its own rim, a tone —
// lit as dust with no air over it is: as bright seen aslant as seen square on (so a slope does not darken toward
// its edge), brighter still looking straight down-sun (every grain hides its own shadow), and black in shadow but
// for the Earth's light and a little of the sun's thrown back off the ground about. All of that is close to: from
// far off (u_far 1) this is MOON_FS to the last bit.
// Its vertices are MOON_VS's, with one thing more: the ground near the ship is drawn again finer (buildTile), and each
// corner of that finer ground knows where the coarser ground it lies in would have put it (a_c: that ground's normal
// and height). Out toward the edge of what is drawn fine a corner slides to the coarser ground's place, so the fine
// ground meets the coarse with no step and nothing ever jumps. (Where the fine ground lies the coarse is not drawn:
// see cutGrid, which leaves it out of what is sent to be drawn. The shader leaves nothing out: one that does cannot be
// hidden behind nearer ground without being worked out, and all the Moon's ground would pay for it.)
const moonVs = `attribute vec3 a_p; attribute vec3 a_n; attribute float a_d; attribute vec4 a_k; attribute vec4 a_c;
varying vec3 v_P; varying vec3 v_n; varying vec3 v_w; varying vec2 v_d; varying vec4 v_k; varying vec3 v_sun;
uniform float u_tall;
uniform vec4 u_fine;        // the middle of this ring of fine ground, which lies a little ahead of the ship (the way to it from the world's centre); and how far round it this ground is drawn fine (0: this is not the fine ground)
uniform float u_cell;       // fine ground: how wide the cells of the coarser ground it lies on are
uniform float u_soft;       // fine ground: how much of the coarser ground's shape all of this ring keeps, for the ship's height (see TILES)
` + WORLD + HEAD + ECLIPSE + LAND_CLEAR + `void main(){
  bool rock = a_k.w > 0.5;                              // (a boulder: a_c is its foot, and it is drawn growing out of that as the fine ground it lies on comes)
  vec3 e, n, at = rock ? a_c.xyz : a_p, dir = onGlobe(vec3(at.x, u_sea, at.z), e, n) / u_R;
  float far = length(dir - u_fine.xyz) * u_R, f = u_fine.w > 0.0 ? max(smoothstep(0.60 * u_fine.w, 0.82 * u_fine.w, far), u_soft) : 0.0, y = mix(a_p.y, a_c.w, f);
  vec3 nn = mix(a_n, a_c.xyz, f);
  if (rock) {
    float by = 1.0 - smoothstep(0.30, 0.75, length(dir * (u_R + a_c.y - u_sea) - u_eye));   // (the camera right up against it: it sinks into its foot, and is not a wall of flat grey across the picture)
    at = mix(a_p, a_c.xyz, max(f, by)); dir = onGlobe(vec3(at.x, u_sea, at.z), e, n) / u_R; y = at.y; nn = a_n;
  }
  v_P = dir * (u_R + (y - u_sea) * u_tall);
  // Fine ground is built in whole tiles, which run on past the ring that is wanted, and out there it has wholly taken
  // the coarser ground's shape and that ground is drawn too (cutGrid leaves a coarser cell out only where all of it
  // is inside the ring): one surface, drawn and lit twice. So a corner of fine ground that far out — past the ring's
  // edge by the coarser cell and a half cutGrid allows, and by one more cell's width across, so that all of every
  // triangle it belongs to has coarser ground drawn over it — is put deep under the ground instead, where the
  // coarser ground hides it and what is hidden is never lit.
  if (!rock && u_fine.w > 0.0 && far > 0.82 * u_fine.w + 3.4 * u_cell) v_P = dir * (0.9 * u_R);
  // how clear of the land's shadows it is (a boulder: where it stands); fine ground's slides to the coarser ground's, as its shape does
  float clear = f < 1.0 || rock ? landClear(dir, u_sun) : 0.0;
  if (f > 0.0 && !rock) {
    vec2 g = vec2(at.x - u_faceX, at.z) / u_cell, i = floor(g + 1e-4), uv = clamp(g - i, 0.0, 1.0); bool low = uv.x + uv.y <= 1.0; vec3 e2, n2;
    vec2 ca = low ? i : i + 1.0; float w0 = low ? 1.0 - uv.x - uv.y : uv.x + uv.y - 1.0, wb = low ? uv.x : 1.0 - uv.y, wc = low ? uv.y : 1.0 - uv.x;   // (the coarser ground's triangle here, and this place's share of each of its corners: as lattice has them)
    float coarse = w0 * landClear(onGlobe(vec3(ca.x * u_cell + u_faceX, u_sea, ca.y * u_cell), e2, n2) / u_R, u_sun)
                 + wb * landClear(onGlobe(vec3((i.x + 1.0) * u_cell + u_faceX, u_sea, i.y * u_cell), e2, n2) / u_R, u_sun)
                 + wc * landClear(onGlobe(vec3(i.x * u_cell + u_faceX, u_sea, (i.y + 1.0) * u_cell), e2, n2) / u_R, u_sun);
    clear = mix(clear, coarse, f);
  }
  v_n = e * nn.x + dir * nn.y + n * nn.z; v_w = vec3(at.x - u_faceX, y, at.z); v_d = vec2(a_d, clear); v_k = a_k;   // (v_w: the place in the map, from the middle of its own face — the faces' maps lie hundreds of units apart along x, and a place carried to each pixel as so large a number is not carried finely enough to find the smallest craters by: they shimmer)
  v_sun = sunlight(vec3(1.60, 1.52, 1.40), v_P);
  gl_Position = project((v_P - u_eye) * u_cam);
}`;
// A boulder's shadow: the boulder itself, drawn again laid flat on the ground under it along the sun's ray — each
// corner slid down the ray to the ground's plane there (a_k: the way that ground faces) — and drawn dark over what
// is there. Its true outline, hard-edged and as long as the sun is low; but no longer than five times the boulder's
// size, nor than the ground about it keeps to the plane it lies on (a_c.w, found as the boulder is built), and thinning
// to nothing toward that, since it is laid flat and the ground is only so flat.
const SHADE_VS = `attribute vec3 a_p; attribute vec3 a_n; attribute vec4 a_k; attribute vec4 a_c;
uniform vec4 u_fine; uniform float u_soft; varying float v_a; varying vec3 v_P;
` + WORLD + HEAD + `void main(){
  vec3 e, n, C = onGlobe(a_c.xyz, e, n), up = normalize(C);
  float far = length(up - u_fine.xyz) * u_R, f = u_fine.w > 0.0 ? max(smoothstep(0.60 * u_fine.w, 0.82 * u_fine.w, far), u_soft) : 0.0;
  f = max(f, 1.0 - smoothstep(0.30, 0.75, length(C - u_eye)));   // (as the boulder does, right by the camera)
  vec3 rel = (a_p - a_c.xyz) * (1.0 - f), W = e * rel.x + up * rel.y + n * rel.z;
  vec3 N = normalize(e * a_k.x + up * sqrt(max(1.0 - a_k.x * a_k.x - a_k.y * a_k.y, 0.05)) + n * a_k.y);
  float h = dot(W, N), sN = dot(u_sun, N); vec3 sT = u_sun - N * sN; float lT = max(length(sT), 1e-4), cap = 5.0 * a_c.w * (1.0 - f) + 1e-5;
  float run = min(max(h, 0.0) / max(sN, 0.02) * lT, cap);
  vec3 P = C + W - N * (h - 0.0006) - sT / lT * run;
  if (dot(e * a_n.x + up * a_n.y + n * a_n.z, u_sun) < 0.0) P = C;   // (only the faces turned to the sun are laid down: they cover the whole shadow once, where all its faces would cover it many times over)
  v_a = 0.88 * smoothstep(0.0, 0.05, sN) * smoothstep(-0.03, 0.05, dot(up, u_sun)) * (1.0 - run / cap);
  v_P = P;
  gl_Position = project((P - u_eye) * u_cam);
}`;
const SHADE_FS = SHIP_HEAD + `precision highp float; varying float v_a; varying vec3 v_P;
` + SHIP_SHADE + `void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, v_a * shipShade(v_P)); }`;   // (where the ship's shadow lies the sun is gone already: a boulder's takes nothing more)
const moonFs = fx => SHIP_HEAD + FS_HEAD + `varying vec3 v_P; varying vec3 v_n; varying vec3 v_w; varying vec2 v_d; varying vec4 v_k; varying vec3 v_sun;
uniform highp sampler2D u_moonTex; uniform float u_far; uniform vec3 u_tint, u_glow;
uniform float u_through;   // by day, in the planet's air: how far the unlit part is seen through (the lit air before it is all there is to see); 0 by night, in space, and in an eclipse of the sun
uniform vec4 u_land;
` + WORLD + REAL + fx.glsl + STONE_GLSL + SHIP_SHADE + `void main(){
  vec3 up = normalize(v_P), nb = normalize(v_n), q = v_P, V = u_eye - v_P;
  float dist = length(V), near = 1.0 - u_far, rock = v_k.w, steep = 1.0 - dot(nb, up);
  V /= dist;
  vec2 m = v_w.xz;                                      // (the place in its face's map, from the face's middle: see moonVs)
  ${FINE ? "vec2 mx = dFdx(m), my = dFdy(m); float px = sqrt(max(dot(mx, mx), dot(my, my)));" : "float px = dist * 0.0016 / max(dot(V, up), 0.2);"}
  if (rock < 0.5) axBegin(m, px, nb, up, u_sun); else axNone(nb);
  float a = texture2D(u_moonTex, realUv(vec2(v_w.x + u_faceX, v_w.z))).b, tone = u_far < 1.0 ? 0.88 + 0.22 * (noise3(q * 0.9) - 0.5) + 0.20 * (noise3(q * 3.3 + 7.0) - 0.5) : 1.0;
  vec3 alb = mix(vec3(0.60, 0.63, 0.70), vec3(0.82, 0.80, 0.76), smoothstep(0.30, 0.62, a)) * (0.05 + 0.62 * a * a + 0.10 * a) * mix(tone, 1.0, u_far);
  alb *= (1.0 + near * (0.30 * smoothstep(0.10, 0.45, steep) + 0.30 * v_d.x * v_d.x - 0.25 * smoothstep(0.0, 0.7, v_k.x))) * AX_alb;
  if (rock > 0.0) alb = mix(alb, mix(vec3(0.60, 0.63, 0.70), vec3(0.82, 0.80, 0.76), smoothstep(0.30, 0.62, a)) * (0.05 + 0.62 * a * a + 0.10 * a) * (0.80 + 0.30 * noise3(q * 9.0)), rock);   // (a boulder is the ground's own stone: as bright as the dust it lies in, a little more or less — it is its faces and its shadow that show it)
  vec3 n = normalize(AX_n + (nb - up * dot(nb, up)) * mix(1.2, 0.0, rock) * near);   // (close to, the lie of the land is told a little larger than life, as low light tells it)
  { float ny = dot(n, up); vec3 g = (n - up * ny) / max(ny, 0.05) * ${(MOON_WAS / MOON_TALL).toFixed(4)};   // (the slope here as it was drawn at MOON_WAS: the far Moon is shaded as it was then)
    n = normalize(mix(n, up + g / sqrt(1.0 + dot(g, g)) * 0.22, u_far)); }                    // (from far off it is a smooth ball, its relief only a soft shading where the light is low)
  ${MATERIALS ? `float detail = 1.0 - smoothstep(4.0, 15.0, dist);
  vec2 ar = vec2(1.0);
  if (detail > 0.0) {
    ar = stoneDetail(v_P * 2.1, n, detail * (0.65 + 0.62 * rock));
    alb *= mix(1.0, ar.x, detail);
  }
  ` : ""}float mu0 = max(dot(n, u_sun), 0.0), mu = max(dot(n, V), 0.0), day = smoothstep(-0.03, 0.05, dot(up, u_sun));
  float lunar = mix(mu0, min(2.0 * mu0 / (mu0 + mu + 0.001), 1.35), 0.45) * (1.0 + 0.5 * exp(-7.0 * sqrt(max(2.0 - 2.0 * dot(V, u_sun), 0.0))));
  float direct = lunar * AX_lit;
  // the land's own shadows: where the number its corners carry (how clear of the land the sun's ray is: see landClear) crosses nought, sharp to a pixel or two
  // (under a high sun what shadows are left are slivers at the foot of the steepest ground, which sharp and black read as cracks: from a sun 22 degrees up they pale, and by 33 are gone, which is where the corners stop looking for them)
  float land = u_land.z > 0.5 ? mix(clamp(v_d.y / ${FINE ? "max(" + (0.006 * MOON_TALL / MOON_WAS).toFixed(5) + ", 1.5 * fwidth(v_d.y))" : (0.02 * MOON_TALL / MOON_WAS).toFixed(5)} + 0.5, 0.0, 1.0), 1.0, smoothstep(0.38, 0.55, dot(up, u_sun))) : 1.0;
  if (direct > 0.002) direct *= shipShade(v_P) * mix(1.0, land, near);
${BOUNCE ? `  vec3 sh = u_sun - up * dot(up, u_sun);   // (light thrown back into shadow by the sunlit ground about it: most on a face turned from the sun, which looks at ground the sun is full on; less in a mountain's shadow, where the lit ground is far off)
  float bounce = ${BOUNCE.toFixed(3)} * (0.25 + 0.75 * clamp(-2.5 * dot(n, sh) / max(length(sh), 0.05), 0.0, 1.0)) * smoothstep(0.0, 0.25, dot(up, u_sun)) * (1.0 - smoothstep(0.0, 0.25, direct)) * mix(0.35, 1.0, land);
` : ""}  float sun = mix(direct + 0.04 * (0.3 + 0.7 * max(dot(up, u_sun), 0.0))${BOUNCE ? " + bounce" : ""}, pow(mu0, 0.62), u_far) * day;
  vec3 col = alb * (v_sun * sun + 0.012 + vec3(0.05, 0.075, 0.12) * max(dot(n, u_other), 0.0) * (0.5 + 0.5 * dot(u_other, -u_sun)) + lamp(v_P, n));   // (v_sun: the sun's light here — all of it, but in an eclipse)
  ${MATERIALS ? `if (detail > 0.0) {
    col += v_sun * glint(n, V, u_sun, ar.y, vec3(0.024)) * detail * min(1.0, direct * 3.0) * day;
    col *= contactShade(v_P);
  }
  ` : ""}float lit = smoothstep(0.0, 0.50, sun * max(v_sun.r, max(v_sun.g, v_sun.b))) * step(0.0, dot(up, u_eye - v_P));
  gl_FragColor = vec4(show(col) * u_tint + u_glow, 1.0 - u_through * (1.0 - lit));
}`;
// Palms, banana, shrubs, broad crowns, conifers and stones: each a shape of the library (a_p, a_n, a_c, a_a: see
// leaf) drawn where one plant stands — a_i: its foot in the map, and its size; a_j: which way it is turned, how
// light or dark its leaves are, one thing more (what colour its flowers, or how much snow lies on it), and a
// number of its own. The w components of a_p, a_n and a_c carry sway, flutter and detail rank.
// a_leaf is the UV and tile in the leaf atlas.
// Every plant of a piece of ground stands, at its full size, from the moment that ground is built — well beyond the
// horizon of a ship flying low — and none is held back by distance: so a tree is first seen as its top coming over
// the curve of the world, and is never seen to grow out of the ground as the ship comes. From high up that far
// ground is in sight as it is built: there its plants come in over a second, face by face, each face whole and in
// its place from the moment it is there (u_born: see BORN), so that a wood does not appear all at once.
const PLANT_VS = `attribute vec4 a_p, a_n, a_c, a_a, a_i, a_j;
attribute vec3 a_leaf;
uniform float u_born;       // how much of this piece of ground's plants is there yet: all of it, but for the first second after ground far off is built (see BORN)
uniform vec4 u_form;        // the shape being drawn, at size 1: how far out from its stem it reaches, how high its leaves begin, how high it ends; and 1 if it is a tree that stands leafless where snow lies
uniform float u_hush;       // how much of the leaves' mottle is hidden: none with the eye at rest, all of it with the eye moving (see FLOW, at the plants' draw)
uniform vec2 u_near;        // detail: none beyond this distance, and all of it once so much nearer (1 over that)
varying vec3 v_c; varying vec4 v_t;
` + WORLD + HEAD + SHADOWS_VS + shipShadeV(1) + `void main(){
  vec3 foot = a_i.xyz, e, n, at = onGlobe(foot, e, n), up = normalize(at);
  float dist = length(at - u_eye);
  v_c = vec3(0.0); v_t = vec4(0.0); gl_Position = vec4(0.0, 0.0, 2.0, 1.0);    // (a corner that is not there: outside the view)
  // All corners of a surface arrive together, even when they have different normals.
  bool foliage = a_a.w > 3.5;
  if (u_born < 1.0 && fract(sin(dot(a_c.rgb, vec3(12.9898, 78.233, 37.719)) + a_j.w * 91.7) * 43758.5453) > u_born) return;
  float ct = cos(a_j.x), st = sin(a_j.x), size = a_i.w;
  // Small branches unfold from the stem. The finest sprays unfurl only
  // inside the nearest band, easing in from zero area at its boundary.
  float dim = 1.0, growth = 1.0;
  vec3 Q = a_p.xyz, nn = a_n.xyz, cc = a_c.rgb;
  if (a_c.w > 0.0) {
    float level = (u_near.x - dist) * u_near.y;
    float gr = a_c.w > 1.25 ? smoothstep(0.0, 0.8, level) : smoothstep(a_c.w - 0.2, 1.0, level);
    if (gr <= 0.0) return;
    Q = mix(a_a.xyz, Q, gr); growth = gr;
  }
  ${MATERIALS ? `// Break up repeated profiles without widening the camera bounds. All parts of a
  // tree, including the plain and detailed crowns, share the same two instance seeds.
  if (a_p.w > 0.0 || a_n.w > 0.0) Q.xz *= 1.0 - 0.19 * vec2(a_j.w, a_j.y);
  ` : ""}// The camera is never inside a plant, and none hides the ship where it stands. A plant the eye comes into is made
  // smaller, whole (never a corner of it alone: it stays a tree, a smaller one), so that its crown stops just short of
  // the eye: by how near its stem the eye is against how far out it reaches (u_form), while the eye is at the height
  // its leaves stand (for the line below: the line, where it passes within the crown's reach of the stem); and any plant whose stem the eye all but touches (0.12 units; gone at 0.03) likewise. In flight
  // that is all: a tree between the eye and the ship stands as it is, and the ship passes behind it. With the ship
  // standing or rolling slowly (under 0.25 units a second; not at all from 0.75: its speed is read off its own track)
  // the same holds for the whole line from the eye most of the way to the ship: a ship at rest is not left behind a tree.
  {
    vec3 he = u_eye - at, hs = u_wake[0].xyz - at;
    vec2 pa = vec2(dot(he, e), dot(he, n)), ab = vec2(dot(hs, e), dot(hs, n)) - pa;   // (the eye, and from it to the ship, as the map lies, from the plant's foot)
    float slow = 1.0 - smoothstep(0.25, 0.75, length(u_wake[1].xyz - u_wake[2].xyz) / 0.15);
    float run = max(dot(ab, ab), 1e-6), t = clamp(dot(-pa, ab) / run, 0.0, 0.9 * slow), d = length(pa + ab * t), reach = u_form.x * a_i.w + 0.02;   // (how near that line comes to its stem)
    float eh = mix(dot(he, up), dot(hs, up), t), in_ = mix(dot(he, up), dot(hs, up), max(t - sqrt(max(reach * reach - d * d, 0.0) / run), 0.0));   // (how high the line is there, and where it comes within the crown's reach)
    float over = smoothstep(u_form.z * a_i.w + 0.04, u_form.z * a_i.w + 0.20, eh), among = smoothstep(u_form.y * a_i.w - 0.10, u_form.y * a_i.w - 0.02, in_) * (1.0 - over);
    Q *= min(mix(1.0, clamp((d - 0.04) / reach, 0.0, 1.0), among), max(smoothstep(0.03, 0.12, d), over));
  }
  vec3 L = Q * size, N = vec3(nn.x * ct - nn.z * st, nn.y, nn.x * st + nn.z * ct);
  vec3 P = foot + vec3(L.x * ct - L.z * st, L.y, L.x * st + L.z * ct), P0 = P;   // the corner's place in the map
  float bend = a_p.w * size, flut = a_n.w * growth;
  float g = gust(foot.xz), rock = sin(u_time * 1.3 + foot.x * 3.1 + foot.z * 1.7);
  P.xz += WIND * (bend * (0.30 + 0.70 * g) * (0.86 + 0.14 * rock));
  P.xz += WIND * (flut * 0.010 * sin(u_time * 3.1 + P0.x * 40.0 + P0.z * 33.0) * (0.4 + 0.6 * g));
  P.y  += flut * 0.007 * sin(u_time * 2.3 + P0.x * 29.0 + P0.z * 17.0) * (0.4 + 0.6 * g) - bend * 0.25 * g;
  // the ship going by: thrown over away from it, and thrashing
  vec2 blown = wash(at + up * (P0.y - foot.y), e, n);
  float whole = 1.1 * bend, leaves = 0.03 * flut;                               // the plant as a whole, from its foot; and its leaves besides
  P.xz += blown * (whole + leaves) + vec2(-blown.y, blown.x) * (0.35 * whole * sin(u_time * 17.0 + foot.x * 31.0 + foot.z * 17.0) + 0.6 * leaves * sin(u_time * 23.0 + P0.x * 60.0 + P0.y * 90.0));
  P.y  -= 0.45 * whole * length(blown);
  vec3 W = at + e * (P.x - foot.x) + up * (P.y - foot.y) + n * (P.z - foot.z), rel = W - u_eye, view = normalize(rel);
  ECL = sunLeft(at);
  daylight(up);
  SUNC *= sunThrough(at) * ridgeShade(at) * shipShadeV(W);   // (the ship's own shadow: asked at this corner, not at the plant's foot)
  AMBC += lamp(W, e * N.x + up * N.y + n * N.z);     // (the ship's lamps)
  float facing = dot(e * N.x + up * N.y + n * N.z, LDIR);
  float winter = u_form.w * smoothstep(0.25, 0.60, a_j.z) * step(4.5, a_a.w);   // a leaf of a tree that stands leafless where snow lies, and how much lies there
  float through = pow(max(dot(view, LDIR), 0.0), 3.0) * flut * (1.0 - winter);  // leaves glow with the sun behind them
  ${MATERIALS ? `// Thin-leaf scattering. Absorption scales with optical path through the leaf.
  float level = Q.y / max(u_form.z, 0.01);
  float thin = flut * (1.0 - winter) * min(1.0, 0.40 + level);
  float path = 1.0 / (0.40 + abs(facing));
  vec3 trans = exp(-vec3(0.89, 0.43, 1.46) * path);
  vec3 sublight = trans * (0.23 * thin * max(-facing, 0.0) + 1.12 * through);
  // Bases of the fronds are in each other's shade. The bark darkens beneath the crown and at the root.
  if (a_a.w < -0.5) {
    SUNC *= 0.46 + 0.50 * max(facing, 0.0);
    dim *= 0.70 + 0.32 * smoothstep(0.0, 0.15, level) - 0.40 * smoothstep(0.52, 0.92, level);
  } else if (flut > 0.05 && (a_a.w < 2.5 || a_a.w > 3.5)) {
    // Cool the shaded inner crown, warm its tips. Accent the outer edge of the lower
    // boughs as well as the top. Use the morphed position so this fades with its mesh.
    float edge = dot(Q.xz, Q.xz) / max(0.0001, u_form.x * u_form.x);
    float exposed = clamp(0.82 * level + 0.48 * edge + 0.19 * N.y - 0.13, 0.0, 1.0);
    SUNC *= 0.56 + 0.62 * exposed;
    AMBC *= mix(vec3(0.63, 0.75, 0.94), vec3(1.09, 1.06, 0.98), exposed);
    cc *= mix(vec3(0.72, 0.93, 1.17), vec3(1.30, 1.06, 0.83), a_j.w);
    cc *= mix(vec3(0.87, 0.97, 1.18), vec3(1.22, 1.05, 0.92), exposed);
  }
  dim *= 1.0 - 0.19 * step(0.05, flut) * (1.0 - smoothstep(0.06, 0.8, flut));
  ` : ""}vec3 light = AMBC * (0.70 + 0.30 * N.y) + SUNC * (0.18 + 0.50 * abs(facing) + 0.35 * max(facing, 0.0) + ${MATERIALS ? "sublight" : "0.9 * through"});
  vec3 col = cc * dim;
  float snow = 0.0;
  if (a_a.w > 3.5 && a_a.w < 4.5) {
    // Snow rests on the upturned parts of the bough. Let it thin towards the
    // swaying tips and lower limbs. Both facing and height follow the morph.
    float depth = a_j.z * (0.50 + 0.32 * Q.y / max(u_form.z, 0.01) + 0.19 * a_j.w);
    float lies = smoothstep(0.20, 0.95, depth * smoothstep(-0.08, 0.57, nn.y));
    snow = (0.82 - 0.61 * flut) * lies;
    col = mix(col, vec3(0.80, 0.84, 0.90), snow);
  }
  else if (a_a.w > 2.5 && a_a.w < 3.5) col *= a_j.z < 0.5 ? vec3(0.86, 0.04, 0.05) : a_j.z < 1.5 ? vec3(0.90, 0.26, 0.34) : a_j.z < 2.5 ? vec3(0.74, 0.035, 0.40) : a_j.z < 3.5 ? vec3(0.92, 0.36, 0.06) : vec3(0.90, 0.88, 0.80);   // its flowers: hibiscus red and pink; bougainvillea magenta and orange; plumeria white
  else if (flut > 0.05) {
    col *= 0.86 + 0.28 * a_j.y;                                                 // its leaves, lighter or darker than its neighbours'
    if (winter > 0.0) {                                                         // on snow: no leaves, its crown the pale haze of its frosted twigs, with snow lying on them as on the conifers' needles
      col = mix(col, vec3(0.185, 0.160, 0.160) * (0.80 + 0.40 * a_j.y) * dim, winter);
      col = mix(col, vec3(0.80, 0.84, 0.90), 0.75 * winter * smoothstep(0.12, 0.88, nn.y));
    }
  }
  v_c = haze(show(col * light), W, rel);
  if (foliage) v_t = vec4(a_leaf.xy / 252.0, a_leaf.z, 4.0 + winter - snow);
  else { vec3 M = Q * a_i.w + vec3(7.0, 3.0, 5.0) * fract(foot.x * 3.7 + foot.z * 2.3), an = abs(nn);   // (where on the plant, for its leaves' mottle: no two plants' alike; seen along the axis the face most faces, so that no face has it edge on and in stripes)
    // …and how much of the mottle is seen: all of it with the eye at rest, none with the eye moving (a crown passing at cruise goes further in a frame than a fleck is wide: every pixel
    // of it would be another fleck each frame). One number for every leaf in the picture, so that it comes and goes as one, never crown by crown.
    v_t = vec4(an.y >= an.x && an.y >= an.z ? M.xz : an.x >= an.z ? M.zy : M.xy, u_hush, flut);
    ${MATERIALS ? "if (a_a.w < -0.5) v_t = vec4(dot(Q.xz, vec2(0.8, 0.6)), Q.y, u_hush, a_a.w);" : ""} }
  gl_Position = project(rel * u_cam);
}`;
// Grass: blades, leaning and rocking with the wind. Each is one of a sod's (see SOD),
// set on its cell of ground: a_b — where in the cell, its rank, a number of its own; a_c — which corner of the blade,
// and two numbers more; a_o — the cell's corner and size, and whether it is the real land's (0 if not: else how many times taller it stood at EARTH_WAS); a_h — the cell's four
// heights; a_n — how thickly grass stands at its four corners; a_k — how long its blades are, how much has run to
// seed, and (an island's) how much canopy shades it and how far inland of its turf's edge it is.
// How many blades stand goes by distance (u_lod: see SWARD): a blade whose rank is over the share shown is not
// there, and grows out of the ground as the share reaches it; the fewer that stand the wider each is, so that the
// grass covers its ground as well from far as from near. And a blade is the colour of the ground it stands on, as
// the ground's own shader would have it there, darker at its foot and lighter at its tip: far off, where few stand,
// they are the ground's colour altogether, and so are never seen to end.
const VTEX = gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) >= 6;   // (the real land's grass asks six of the Earth's pictures what its ground is: where a vertex shader cannot, it is not drawn)
const GRASS_VS = `attribute vec4 a_b; attribute vec4 a_c; attribute vec4 a_o; attribute vec4 a_h; attribute vec4 a_n; attribute vec4 a_k;
uniform vec4 u_lod;         // within this distance every blade stands; the power by which they thin beyond; where the last fade begins, and ends
uniform float u_rank;       // ground twice as fine has cells a quarter the size: each shows a quarter of the sod (4)
uniform vec4 u_meadow;      // a lush meadow: its middle, from the planet's centre, and how far it reaches at full (0: none); it fades over one unit more
uniform float u_pass;       // 1: the second sod, laid over the first in a meadow near the eye
uniform float u_blowOn;     // the engines' blow on the grass (see BLOW): 0 and none of what follows is worked out
uniform vec4 u_ship;        // the point on the ground under the ship, from the planet's centre; and how hard its lift engines blow there
uniform vec4 u_jet;         // the way its main engines' wash runs along the ground (backward from it); and how hard
uniform vec4 u_pressAt;     // where it stands, or last stood; and how much the grass under it is still pressed
uniform vec4 u_ring[6];     // gusts running out over the grass: where each began; and how far it has run
uniform vec2 u_ringK[6];    // …how strong each still is (0: none), and one over its width
uniform float u_ripple;     // 1; 0 where the visitor has asked for less motion
uniform vec4 u_front;       // how far the lift engines' bloom has spread from under the ship, and how strong its edge still is; the same for the main engines' fan
uniform float u_slow;       // 1 about a ship standing or barely moving, when the wash that follows a ship in flight gives way to its engines' own
varying vec3 v_c;
` + WORLD + HEAD + REAL + SHADOWS_VS + shipShadeV(6) + `uniform sampler2D u_earth, u_biome, u_detail, u_lights, u_waters; uniform float u_life, u_tint, u_lit, u_hue;
#define ramp(a, b, x) clamp(((x) - (a)) / ((b) - (a)), 0.0, 1.0)
` + LIGHTS_GLSL + RIVERS_GLSL + COUNTRY_GLSL + `${GRASS_SHADOW ? CROWN_LIGHT : ""}
void main(){
  float size = a_o.z, t = a_c.y;
  vec2 own = vec2(hash(a_o.xy * 13.7 + 2.3 + 5.1 * u_pass), hash(a_o.yx * 9.1 + 7.9 + 3.3 * u_pass)), uv = fract(a_b.xy + own), rr = fract(a_c.zw + own.yx * 7.0);   // (every cell lays the sod its own way round)
  float tx = uv.x, tz = uv.y, lower = step(tx + tz, 1.0), turn = fract(a_b.w + own.x * 5.0);
  float y = mix(a_h.w - (a_h.w - a_h.z) * (1.0 - tx) - (a_h.w - a_h.y) * (1.0 - tz), a_h.x + (a_h.y - a_h.x) * tx + (a_h.z - a_h.x) * tz, lower);   // on the ground as it is drawn: each cell two flat triangles
  vec3 gn = normalize(mix(vec3(a_h.z - a_h.w, size, a_h.y - a_h.w), vec3(a_h.x - a_h.y, size, a_h.x - a_h.z), lower));   // which way that ground faces, in the map's axes
  vec3 root = vec3(a_o.x + tx * size, y, a_o.y + tz * size), fe, fn, root3 = onGlobe(root, fe, fn), fu = normalize(root3), away = root3 - u_eye;
  float dist = length(away), thick = mix(mix(a_n.x, a_n.y, tx), mix(a_n.z, a_n.w, tx), tz), real = step(0.5, a_o.w);
  float fall = ${SWARD.grow.toFixed(5)} * pow(u_lod.x / max(dist, u_lod.x), u_lod.y), share = fall * (1.0 - smoothstep(u_lod.z, u_lod.w, dist));
  float rich = u_meadow.w > 0.0 ? 1.0 - smoothstep(u_meadow.w, u_meadow.w + 1.0, distance(root3, u_meadow.xyz)) : 0.0;
  if (u_pass > 0.5) share *= rich * (1.0 - smoothstep(3.0, 4.5, dist));
  v_c = vec3(0.0); gl_Position = vec4(0.0, 0.0, 2.0, 1.0);                      // (not there: outside the view)
  if (thick < 0.02 || a_b.z * u_rank > share) return;
  vec3 alb; float lush = 0.6, hedge = 0.0, shade = 0.0, deep, seedy = a_k.y;
  if (real > 0.5) {
${VTEX ? `    // the real land: its colour as the ground's own shader has it there (COUNTRY_GLSL), the fields' facets read at the blade's root
    float steep = 1.0 - gn.y;
    { vec2 hi = floor(a_k.zw / 256.0), lo = a_k.zw - 256.0 * hi; vec4 so = (vec4(lo.x, hi.x, lo.y, hi.y) - 127.0) * ${(SHORE_FAR / 127).toFixed(6)};   // (how far off the shore the sod's four corners are: see buildChunk)
      K_off = mix(so.w - (so.w - so.z) * (1.0 - tx) - (so.w - so.y) * (1.0 - tz), so.x + (so.y - so.x) * tx + (so.z - so.x) * tz, lower); }   // (…and the blade's root, across the sod's two halves as its height is)
    if (K_off < 0.0) return;                             // (a root out past the shore: no blade)
    K_was = clamp(a_o.w, 1.0, ${Math.max(EARTH_WAS / EARTH_TALL, 1).toFixed(4)});   // (how many times taller this ground stood at EARTH_WAS: see buildChunk)
    alb = countryAt(root, fu, steep, 0.5);
    alb = countryDrawn(alb, steep, 0.5, vec4(0.5, 0.5, 1.0, 0.5), texture2DLod(u_detail, coarse(faceLoc(root)) * 0.03125, 0.0), 1.0, 1.0, 0.02, 0.02, 0.0);
    alb *= 1.0 + 0.30 * lieOf(fu) * mix(0.35, 1.0, ramp(6.0, 30.0, dist));
    lush = K_g; hedge = K_hedge; shade = K_forest;
    // and how thickly grass stands on it: by how green the place is; none on snow, sand or rock, little on ploughland or in dry country
    // …and none with its root in water. A real lake: clear of its shore by as much as the ground's roughening of the shore can reach (0.015).
    // A river: the ground bends it by the turf's grain, which is not to be had here, by up to 0.07 of a cell: so clear of its bank by that.
    if (u_lit > 0.5) thick *= smoothstep(0.02, 0.07, lakeShore(realUv(root.xz)));
    if (u_life > 0.5) { float lakesNear; thick *= smoothstep(0.075, 0.11, riverAt(root.xz, vec2(0.14 * (K_v2 - 0.5), 0.0), lakesNear)); }
    { float bare = (1.0 - smoothstep(0.25, 0.60, K_snow)) * (1.0 - smoothstep(0.30, 0.60, K_beach)) * (1.0 - smoothstep(0.30, 0.70, K_rocky)), dry = thick / max(mix(mix(a_n.x, a_n.y, tx), mix(a_n.z, a_n.w, tx), tz), 1e-3);   // (dry: 0 in water, 1 clear of it)
      thick *= bare * smoothstep(0.10, 0.34, lush) * (1.0 - 0.6 * K_arid) * (1.0 - 0.9 * K_tilled * (1.0 - hedge));
      thick = mix(thick, max(thick, dry * bare), rich); hedge *= 1.0 - rich; }                // in a meadow: as thick as grass stands anywhere, whatever the country
    if (thick < 0.03) return;
    deep = clamp(0.30 + 0.9 * (a_k.x - 0.75) + 0.5 * (lush - 0.5), 0.0, 1.0);` : `    return;`}
    deep = mix(deep, 1.0, rich); seedy = mix(seedy, max(seedy, 0.05), rich);
    alb = mix(alb, dot(alb, vec3(0.30, 0.60, 0.10)) * vec3(0.38, 1.14, 0.32), 0.60 * (u_meadow.w > 0.0 ? 1.0 - smoothstep(u_meadow.w, u_meadow.w + 3.0, distance(root3, u_meadow.xyz)) : 0.0));   // a meadow's green: deeper, not yellower
  } else {
    deep = deepAt(root.xz);
    alb = roughTint(root.xz, deep) * 0.79 * mix(1.0, 0.84, deep);
    shade = a_k.z * smoothstep(0.10, 0.45, a_k.w);
    alb = mix(alb, vec3(0.030, 0.050, 0.022), 0.6 * shade);                        // under a canopy: shade
    seedy *= step(0.5, deep);
  }
  float rank = a_b.z * u_rank / thick;
  float grow = clamp((share - rank) / (${SWARD.band.toFixed(2)} * share + 1e-5), 0.0, 1.0);
  grow *= grow * (3.0 - 2.0 * grow);
  if (grow <= 0.0) return;
  float widen = ${lightGrass ? "1.25 * " : ""}inversesqrt(clamp(fall * ${(1 - 0.5 * SWARD.band).toFixed(3)}, 0.04, 1.0)), sparse = smoothstep(0.30 * u_lod.w, 0.85 * u_lod.w, dist);
  vec3 view = vec3(dot(away, fe), dot(away, fu), dot(away, fn)) / dist;        // the way it is seen, along the map's own axes
  // Short grass or long: long grass is three times the length, gives more to the wind, rocks more slowly, and
  // some of it has run to seed and stands above the rest, straw at the head. A hedge is taller than either.
  float seeded = step(1.0 - seedy, fract(turn * 7.31 + rr.x * 3.77)) * (1.0 - smoothstep(3.0, 7.0, dist));
  float hollow = 0.0;
  float len = mix(0.0060 + 0.0040 * rr.y, 0.0110 + 0.0080 * rr.y, deep) * mix(1.0, a_k.x, real) * (1.0 + 0.25 * seeded + 0.9 * hedge) * (0.65 + 0.35 * smoothstep(0.05, 0.5, thick)) * grow * mix(1.0, widen, 0.7);   // (the fewer that stand, far off, the taller each as well as the wider: a blade stays a few pixels of grass, not a speck)
  float tuft = tuftAt(root.xz); len *= 1.0 + rich * (0.25 + 0.55 * tuft); hollow = rich * (1.0 - tuft);   // a meadow: taller, in tussocks
  float yaw = turn * 6.2831853;
  vec3 side = vec3(cos(yaw), 0.0, sin(yaw)), across = vec3(view.z, 0.0, -view.x);
  vec2 droop = vec2(-side.z, side.x);
  side = normalize(side + across * (dot(side, across) * 1.5));                  // turn its flat side partly to the eye
  float g = mix(gust(root.xz), 0.5 + 0.5 * sin(dot(root.xz, WIND) * 9.0 - u_time * 2.4 + 2.0 * sin(dot(root.xz, vec2(-WIND.y, WIND.x)) * 3.0 + u_time * 0.3)), 0.35 * rich), give = mix(0.7, 1.0, deep) * (1.0 - 0.6 * hedge), press = (0.25 + 0.75 * g) * give, calm = 1.0 - smoothstep(4.0, 9.0, dist);   // (far off a blade is too thin to be seen to rock: it only leans)
  float beat = u_time * mix(4.0, 2.8, deep) * mix(0.85 + 0.30 * turn, 1.0, rich) + 9.0 * g + 1.6 * rr.y * (1.0 - 0.8 * rich);   // (in a meadow the blades of a place rock together)
  vec2 blown = wash(root3 + fu * len, fe, fn) * (1.0 - u_slow); float crest = 0.0, lee = 0.0;                                 // the ship going by lays it flat, away from it, and thrashing
  vec2 blast = vec2(0.0), lay = vec2(0.0);                                     // …and its engines, near the ground, blow it away from under them; and where it stands the grass is laid outward
  if (u_blowOn > 0.5) {
    vec3 d3 = root3 - u_ship.xyz; vec2 d = vec2(dot(d3, fe), dot(d3, fn)); float r = length(d) + 1e-4;
    if (r < 1.8) {
    if (u_ship.w > 0.004) {
    float reach = u_front.x, x0 = (r - reach) / 0.13, edge = u_front.y, b0 = bump(x0);                // the lift engines: a round bloom, hardest close in, its edge a front running out from under the ship
    blast = (d / r) * (u_ship.w * (0.45 + 0.75 * (1.0 - smoothstep(0.05, 0.40, r))) * (1.0 - smoothstep(0.30, 1.05, r)) * (1.0 - smoothstep(reach - 0.12, reach + 0.02, r)) + 0.5 * edge * b0);
    crest += edge * b0; lee += edge * bump(x0 + 1.7);
    }
    if (u_jet.w > 0.004) {
    vec2 back = vec2(dot(u_jet.xyz, fe), dot(u_jet.xyz, fn)); float along = dot(d, back); vec2 off = d - back * along;
    float reachM = u_front.z, wide = 1.0 - smoothstep(0.08 + 0.30 * along, 0.20 + 0.50 * along, length(off)), xm = (along - reachM) / 0.14, edgeM = u_front.w * wide;
    float fan = u_jet.w * smoothstep(-0.02, 0.10, along) * (1.0 - smoothstep(0.45, 1.5, along)) * wide * (1.0 - smoothstep(reachM - 0.14, reachM + 0.02, along));
    crest += edgeM * bump(xm); lee += edgeM * bump(xm + 1.7);
    blast += (back + off * (0.8 / max(0.25, along))) * (fan * (0.55 + 0.75 * (1.0 - smoothstep(0.10, 0.60, along))));   // the main engines: a fan laid back behind them, spreading, hardest at the nozzles
    }
    for (int i = 0; i < 6; i++) {                                                // the gusts: each a ring running out, quick at first, and fading
      if (u_ringK[i].x <= 0.0) continue;
      vec3 c3 = root3 - u_ring[i].xyz; vec2 c = vec2(dot(c3, fe), dot(c3, fn)); float rr = length(c) + 1e-4;
      float x = (rr - u_ring[i].w) * u_ringK[i].y, gk = u_ringK[i].x * (1.0 - smoothstep(0.9, 1.5, rr)), gb = gk * bump(x);
      blast += (c / rr) * (0.85 * gb); crest += 0.8 * gb; lee += 0.8 * gk * bump(x + 1.7);
    }
    float near = 1.0 - smoothstep(1.4, 1.8, r); blast *= near; crest *= near; lee *= near;
    }
    // Where the ship stands, a clearing: the grass pressed short and laid outward under it and a little way past its
    // feet, so that it is seen resting on the ground and not sunk in the sward. The grass comes back to its full
    // height over a margin as wide again, which the tussocks make ragged and which each blade meets at a place of
    // its own: no edge to it, and no ring.
    vec3 p3 = root3 - u_pressAt.xyz;
    if (dot(p3, p3) < 0.16) {
      vec2 pd = vec2(dot(p3, fe), dot(p3, fn)); float pressed = u_pressAt.w * (1.0 - smoothstep(0.11, 0.29, length(pd) + 0.08 * (tuft - 0.5) + 0.07 * (rr.x - 0.5)));
      len *= 1.0 - (0.52 + 0.12 * rich) * pressed; lay = normalize(pd + 1e-4) * (0.55 * pressed);
    }
    blown += blast;
  }
  vec2 bend = droop * ((0.16 + 0.44 * rr.x) / (1.0 + press + 3.0 * length(blown)))
            + WIND * (0.52 * press + 0.13 * give * (1.0 + 0.6 * seeded) * sin(beat) * calm * (1.0 - 0.65 * rich))
            + vec2(-WIND.y, WIND.x) * (0.08 * give * cos(beat * 0.83 + 5.0 * rr.y) * calm * (1.0 - 0.65 * rich))
            + blown * 1.6 + lay + vec2(-(blown.y - blast.y), blown.x - blast.x) * (0.45 * sin(u_time * 23.0 + 40.0 * turn))
            + vec2(-blast.y, blast.x) * (0.32 * u_ripple * sin(u_time * 11.0 + 40.0 * turn));   // (under the engines it trembles, more slowly than it thrashes in the ship's wake)
  float bl = length(bend), extra = max(bl - 0.60, 0.0), amount = min(bl, 0.60) + 0.36 * extra / (0.36 + extra);
  vec3 over = side * (a_c.x * mix(0.0011, 0.0016, deep) * (0.8 + 0.4 * rr.x) * (1.0 - 0.6 * seeded * t) * widen * grow * (1.0 + 0.12 * rich) * (1.0 - 0.40 * rich * (1.0 - smoothstep(0.25, 0.85, dist))));
  vec3 P = root + over;
  P.xz += bend / max(bl, 1e-4) * (amount * t * t * len);
  P.y  += t * mix(1.0, sqrt(1.0 - amount * amount), t) * len - 0.0008 - (1.0 - t) * dot(gn.xz, over.xz) / max(gn.y, 0.3);   // (its foot a hair under the ground, and on it where the ground slopes)
  vec3 hue = mix(vec3(0.94, 0.98, 1.02), vec3(1.08, 1.04, 0.90), turn);
  // Short grass ends in fresh green; long grass bleaches toward straw at the top, and its seed heads are straw and russet.
  vec3 low = alb * mix(0.74, 1.0, sparse) * mix(vec3(1.0), hue, 0.30), tip = alb * hue * mix(mix(vec3(1.27, 1.25, 1.04), vec3(1.35, 1.29, 0.99), deep), vec3(1.12), max(shade, hedge)) + mix(vec3(0.008, 0.012, 0.0), vec3(0.016, 0.020, 0.001), deep) * (1.0 - max(shade, hedge));
  low *= 1.0 - (0.22 * rich + 0.25 * hollow) * (1.0 - sparse); tip = mix(tip, alb * vec3(1.10, 1.26, 0.90) + vec3(0.003, 0.009, 0.0), 0.7 * rich) * (1.0 - 0.15 * hollow);   // (deep grass: dark between the blades and in the hollows, fresh green at the tips)
  tip = mix(tip, mix(vec3(0.40, 0.31, 0.12), vec3(0.55, 0.46, 0.22), rr.y), seeded);
  tip *= 1.0 + 0.55 * g * g + 0.5 * min(length(blown), 1.0);                    // laid over, the blades show their paler side
  low *= 1.0 + 0.30 * g * g;
  { float laid = min(length(blast), 1.0); crest = min(crest, 1.0); lee = min(lee, 1.0); tip *= 1.0 + 0.30 * laid + 1.2 * crest - 0.25 * lee; low *= 1.0 - 0.06 * laid + 0.6 * crest - 0.42 * lee; }   // (under the engines: laid grass is pale tips on darker feet, still blades; a front is a pale crest with a darker lee behind it)
  tip = mix(tip, alb * (1.12 + 0.30 * g * g), 0.55 * sparse);
  ECL = sunLeft(root3);
  daylight(fu);
  SUNC *= sunThrough(root3) * ridgeShade(root3) * shipShadeV(root3);   // (the ship's own shadow: where the blade stands)
  ${GRASS_SHADOW ? "shadeUnderTrees(root3);" : ""}
  AMBC += lamp(root3, fe * gn.x + fu * gn.y + fn * gn.z);   // (the ship's lamps: the light its ground has)
  float through = 0.8 * pow(max(dot(away / dist, LDIR), 0.0), 3.0);
  vec3 light = AMBC * (0.75 + 0.25 * gn.y) + SUNC * (0.22 + 0.9 * max(dot(fe * gn.x + fu * gn.y + fn * gn.z, LDIR), 0.0));   // the light its ground has
  if (rich > 0.0) {                                                              // a meadow in a low sun: the light on the blades themselves
    vec2 s2 = vec2(dot(LDIR, fe), dot(LDIR, fn)); s2 /= length(s2) + 1e-4; float lowSun = 1.0 - smoothstep(0.25, 0.60, dot(LDIR, fu));
    float facing = abs(dot(vec2(-side.z, side.x), s2)), lee = smoothstep(0.05, 0.45, tuftAt(root.xz + s2 * 0.022) - tuft);   // how squarely its face stands to the sun; and whether a taller tussock stands sunward of it
    light += SUNC * (rich * lowSun * (0.28 * facing * (0.35 + 0.65 * t) - 0.16 * lee));
    light *= 1.0 - 0.22 * rich * lowSun * lee * (1.0 - t);
  }
  ${MATERIALS ? `// A low sun travels through a longer column of blades. The tuft tops remain translucent,
  // with cooler occluded stems under them and a soft hollow in the sward beneath the resting ship.
  float exposed = smoothstep(0.0, 1.0, t);
  float veil = (1.0 - sparse) * (0.55 + 0.45 * thick);
  float mass = veil * (1.0 - exposed) * (0.65 + 0.35 * (1.0 - tuft));
  float field = 1.0 - smoothstep(0.14, 0.7, dot(LDIR, fu));
  light *= 1.0 - vec3(0.72, 0.61, 0.48) * mass;
  if (u_blowOn > 0.5) {
    vec3 off = root3 - u_pressAt.xyz;
    float contact = u_pressAt.w * (1.0 - smoothstep(0.001, 0.025, dot(off, off)));
    light *= 1.0 - 0.48 * contact;
    through *= 1.0 - 0.62 * contact;
  }
  float blocked = clamp(0.74 * (1.0 - tuft) + 0.36 * (1.0 - rr.y) + 0.18 * g, 0.0, 1.0);
  through *= 1.0 - veil * (0.23 + 0.60 * blocked * field);
  tip *= mix(vec3(1.0), vec3(0.92, 1.07, 1.04), veil);
  ` : ""}float up = t * (0.4 + 0.6 * t);
  vec3 W = root3 + fe * (P.x - root.x) + fu * (P.y - root.y) + fn * (P.z - root.z), rel = W - u_eye;
  v_c = haze(show(mix(low, tip, up) * light + SUNC * (alb * 1.8 + vec3(0.06, 0.10, 0.0)) * (through * up * (0.35 + 0.12 * rich))), W, rel);
  gl_Position = project(rel * u_cam);
}`;
const FLAT_FS = `precision mediump float; varying vec3 v_c; void main(){ gl_FragColor = vec4(v_c, ${MATERIALS ? "0.0" : "1.0"}); }`;
// Textured foliage is alpha-tested, writing normal scene depth for shadows,
// fog and temporal reconstruction. A single filtered lookup is enough at all scales.
const PLANT_FS = `precision highp float;
varying vec3 v_c; varying vec4 v_t;
uniform sampler2D u_sprays;
` + WORLD + `void main(){
  vec3 c = v_c;
  if (v_t.w > 2.5) {
    float tile = floor(v_t.z + 0.5), winter = max(v_t.w - 4.0, 0.0), snow = max(4.0 - v_t.w, 0.0);
    vec2 origin = vec2(mod(tile, 4.0), floor(tile * 0.25));
    vec4 leaf = texture2D(u_sprays, (origin + v_t.xy) * 0.25);
    // Round off a spray when it becomes smaller than its last individual mip.
    vec2 q = 2.0 * v_t.xy - 1.0;
    float cut = 0.34 + 0.29 * smoothstep(0.72, 1.33, dot(q, q));
    if (leaf.a - winter * (leaf.a - leaf.b) * 0.76 < cut) discard;
    vec3 ink = leaf.rgb / leaf.a;
    float tone = 0.50 + ink.r;
    vec3 hue = mix(vec3(0.80, 0.97, 1.14), vec3(1.19, 1.04, 0.82), ink.g);
    hue = mix(hue, vec3(1.18, 0.75, 0.54), ink.b);
    c *= mix(tone * hue, vec3(1.0), 0.73 * max(winter, snow));
  } else
  ${MATERIALS ? `if (v_t.w < -0.5) {
    float close = (1.0 - smoothstep(0.8, 3.2, 1.0 / gl_FragCoord.w)) * (1.0 - v_t.z);
    if (close > 0.0) {
      vec2 p = v_t.xy;
      float weather = noise(p * vec2(84.0, 31.0));
      if (v_t.w < -2.5) { // horizontal flecks on pale birch
        float fleck = noise(p * vec2(165.0, 468.0));
        c *= 1.0 - close * (0.71 * smoothstep(0.66, 0.80, fleck) + 0.12 * weather);
      } else {
        float fibre = noise(p * vec2(440.0, 72.0));
        float grain = 0.72 + 0.34 * smoothstep(0.24, 0.68, fibre) + 0.16 * weather;
        if (v_t.w > -1.5) { // scars left by old palm fronds
          float h = fract(p.y * 105.0 + 0.41 * weather + 0.15 * fibre);
          float ridge = smoothstep(0.0, 0.09, h) * (1.0 - smoothstep(0.12, 0.33, h));
          float dusk = smoothstep(0.64, 0.91, h) * (1.0 - smoothstep(0.91, 1.0, h));
          grain = 0.81 + 0.22 * fibre + 0.16 * weather + 0.13 * ridge - 0.22 * dusk;
        }
        c *= mix(vec3(1.0), vec3(0.94, 0.90, 0.87) * grain, close);
      }
    }
  } else if (v_t.w > 0.05) {
    // Coarse clumps survive gentle motion. Fade the fine flecks first to avoid shimmer at speed.
    float dist = 1.0 / gl_FragCoord.w;
    float coarse = (1.0 - smoothstep(3.8, 8.0, dist)) * (1.0 - v_t.z * v_t.z);
    if (coarse > 0.0) {
      float clump = smoothstep(0.22, 0.78, noise(v_t.xy * 31.0));
      float fine = (1.0 - smoothstep(1.6, 4.0, dist)) * (1.0 - v_t.z);
      float speck = fine > 0.0 ? noise(v_t.xy * 122.0) : 0.5;
      c *= 1.0 + 0.33 * coarse * (clump - 0.5) + 0.40 * fine * (speck - 0.5);
    }
  }` : `if (v_t.w > 0.05) {
    float close = (1.0 - smoothstep(3.0, 7.0, 1.0 / gl_FragCoord.w)) * (1.0 - v_t.z);   // (v_t.z: crossing the line of sight too fast for it: see PLANT_VS)
    if (close > 0.0) { vec2 q = v_t.xy * 70.0; c *= mix(1.0, 0.72 + 0.56 * (0.6 * noise(q) + 0.4 * noise(q * 2.7 + 9.0)), close); }
  }`}
  gl_FragColor = vec4(c, ${MATERIALS ? "0.0" : "1.0"});
}`;
function program(vs, fs, attribs){
  return later(vs, fs, attribs).done(true);
}
// A program asked for in the middle of the flight: made without the frame waiting for it, where the browser can do
// that (it nearly always can). done() gives it once it is made — undefined until then, null if it cannot be;
// done(true) waits for it.
const PARALLEL = gl.getExtension("KHR_parallel_shader_compile");
function later(vs, fs, attribs){
  const p = gl.createProgram(), parts = [];
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(p, sh); parts.push(sh); }
  attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  let result;
  return { done(now){
    // Paired programs can finish several frames apart. Only query the uniforms once.
    if (result !== undefined) return result;
    if (PARALLEL && !now && !gl.getProgramParameter(p, PARALLEL.COMPLETION_STATUS_KHR)) return undefined;
    const linked = gl.getProgramParameter(p, gl.LINK_STATUS);
    if (!linked) console.error("ship.js link:", gl.getProgramInfoLog(p), parts.map(sh => gl.getShaderInfoLog(sh)).join("\n"));
    for (const sh of parts) { gl.detachShader(p, sh); gl.deleteShader(sh); }
    parts.length = 0;
    if (!linked) { gl.deleteProgram(p); return result = null; }
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name.replace(/^u_/, "")] = gl.getUniformLocation(p, name); }
    return result = { p, u };
  } };
}
// The lamps' beam, where there is something in the air to show it: mist, cloud, dust, a thick air. Not a shape:
// at each point of the picture, the light the air throws to the eye along the ray through that point — summed from
// where the ray enters the beam to where it leaves it (or meets the ground, or the lamps' reach). The beam has the
// soft edge the pool on the ground has, the light is strongest by the lamps and falls off with the square of the
// distance from them, and the air puts it out on its way there and back: so it is a glow round the nose that thins
// forward into a soft cone, with no edge anywhere. The cone is narrow (bright within four degrees of its line, gone
// by twelve), and the glow right at the lamps is thinned (to half at LAMP_THIN from them): seen from behind the
// ship the eye is nearly on the beam's own line, and it is that near glow, not the beam ahead, that would fill the
// view. The sum is of five points, placed where the light is (evenly in
// the angle the ray turns through as seen from the lamps: so the bright part by the lamps is not missed, and there
// is nothing to shimmer). The two lamps are a quarter of the ship's width apart and their beams are one a ship's
// length ahead: they are summed as one, from midway between. In empty space, and in clear thin air, there is
// nothing to show it and nothing is drawn.
const BEAM_VS = `attribute vec2 a_p; uniform vec4 u_box; uniform float u_at; varying vec2 v_s;
` + HEAD + `void main(){ v_s = u_box.xy + a_p * u_box.zw; gl_Position = vec4(v_s * u_at, u_at * u_depth.x + u_depth.y, u_at); }`;
const BEAM_FS = `precision highp float;
varying vec2 v_s;
uniform vec4 u_proj;
uniform vec3 u_a;           // the lamps, from the eye, in the camera's axes
uniform vec3 u_to;          // the way they point
uniform vec4 u_gnd;         // the ground about them, as a ball: its centre from the eye, and its radius (0: none near)
uniform vec4 u_k;           // the colour and strength of what the air shows; and how far the lamps reach
uniform vec2 u_thick;       // how fast the air puts the light out, for each unit it goes; and the square of how far from the lamps their glow is thinned to half
vec3 w, v; float H, vw;
float lit(float u){                                     // the light at one point of the ray: u, the angle (see above)
  float t = H * tan(u) - vw; vec3 d = w + v * t; float r = length(d) + 1e-4;
  float b = smoothstep(0.9781, 0.9976, dot(d, u_to) / r), r2 = r * r;
  return b * b * r2 / (r2 + u_thick.y) * (1.0 - smoothstep(0.55 * u_k.w, u_k.w, r)) * exp(-u_thick.x * (r + t));
}
void main(){
  v = normalize(vec3(v_s.x / u_proj.x, (v_s.y - u_proj.z) / u_proj.y, 1.0)); w = -u_a;
  float t0 = 0.0, t1 = 1e4;
  if (u_gnd.w > 0.0) { float b = dot(u_gnd.xyz, v), d = b * b - dot(u_gnd.xyz, u_gnd.xyz) + u_gnd.w * u_gnd.w; if (d > 0.0 && b > 0.0) t1 = max(b - sqrt(d), 0.0); }
  // where the ray is within twelve and a half degrees of the way the lamps point, as seen from them: outside that the air shows no light
  float va = dot(v, u_to), wa = dot(w, u_to), ww = dot(w, w); vw = dot(v, w);
  float A = va * va - 0.9531, B = va * wa - 0.9531 * vw, C = wa * wa - 0.9531 * ww, D = B * B - A * C;
  if (abs(A) < 1e-5) A = A < 0.0 ? -1e-5 : 1e-5;
  // (the two places the ray meets that cone, the way that keeps its figures where the ray runs along the cone's side and one of them is far off)
  float q = sqrt(max(D, 0.0)), qq = -(B + (B < 0.0 ? -q : q)), r1 = qq / A, r2 = abs(qq) > 1e-9 ? C / qq : r1;
  if (A > 0.0) {                                        // the ray runs the beam's own way (or straight back up it): once in, it stays in
    if (D > 0.0) { if (va > 0.0) t0 = max(t0, max(r1, r2)); else t1 = min(t1, min(r1, r2)); }
    if (va > 0.0) t0 = max(t0, -wa / va); else t1 = min(t1, -wa / va);   // (ahead of the lamps, not behind them)
  } else {                                              // across it: in at one side, out at the other
    if (D <= 0.0) discard;
    t0 = max(t0, min(r1, r2)); t1 = min(t1, max(r1, r2));
    if (wa + 0.5 * (t0 + min(t1, 1e3)) * va <= 0.0) discard;
  }
  float h2 = max(ww - vw * vw, 0.0), far2 = u_k.w * u_k.w;
  if (h2 >= far2) discard;
  float reach = sqrt(far2 - h2); t0 = max(t0, -vw - reach); t1 = min(t1, -vw + reach);
  if (t1 <= t0) discard;
  H = sqrt(0.09 + h2);                                  // (0.09: the lamps are not points; it keeps the glow at them from being a spike)
  float u0 = atan((t0 + vw) / H), du = atan((t1 + vw) / H) - u0;
  float sum = 0.118463 * (lit(u0 + 0.046910 * du) + lit(u0 + 0.953090 * du)) + 0.239314 * (lit(u0 + 0.230765 * du) + lit(u0 + 0.769235 * du))
            + 0.284444 * lit(u0 + 0.5 * du);
  gl_FragColor = vec4(vec3(1.0, 0.93, 0.80) * (0.5 * u_k.y * (1.0 - exp(-u_k.x * sum * du / H))), 1.0);   // (never more than a glow: what is behind it is still seen through it)
}`;
// Queue independent programs together before the first blocking query. A beam can finish
// linking in the background while the ship flies in clear air.
const beamJob = later(BEAM_VS, BEAM_FS, ["a_p"]);
const [shipProg, seaProg, landProg, moonPlain, plantProg, grassProg] = [
  later(SHIP_VS, SHIP_FS, ["a_p", "a_n", "a_c"]),
  later(SEA_VS, SEA_FS, ["a_p"]),
  later(LAND_VS, LAND_FS, ["a_p", "a_n", "a_d", "a_k"]),
  later(MOON_VS, MOON_FS, ["a_p", "a_n", "a_d", "a_k"]),
  later(PLANT_VS, PLANT_FS, ["a_p", "a_n", "a_c", "a_a", "a_leaf", "a_i", "a_j"]),
  later(GRASS_VS, FLAT_FS, ["a_b", "a_c", "a_o", "a_h", "a_n", "a_k"]),
].map(job => job.done(true));
let moonProg = moonPlain;                             // the crater program takes its place on approach
// The sea's and the ground's programs with the clouds' shadow as it is seen from height (see SHADOW_FROM), when this
// frame is to be drawn by them; else null. deepIn: how far that shadow has come in since they were made.
const deepAsked = [
  later(SEA_VS, SEA_FS.replace(SUN_THROUGH, () => SUN_THROUGH_DEEP), ["a_p"]),
  later(LAND_VS, LAND_FS.replace(SUN_THROUGH, () => SUN_THROUGH_DEEP), ["a_p", "a_n", "a_d", "a_k"]),
];
let deepLast = 0, deepIn = 0;
const deepProg = [undefined, undefined];
function deepPair(){
  const now = performance.now();
  for (let k = 0; k < 2; k++) if (deepProg[k] === undefined) deepProg[k] = deepAsked[k].done();
  if (!deepProg[0] || !deepProg[1]) return null;      // (not made yet; or one cannot be made, and the plain pair draws for good)
  deepIn = Math.min(1, deepIn + (deepLast ? Math.min(0.1, (now - deepLast) / 1000) : 0)); deepLast = now;
  return cam.alt - SEA > SHADOW_FROM ? deepProg : null;
}
const beamBuf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, beamBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
const INST = gl.getExtension("ANGLE_instanced_arrays");   // (one sod drawn for every cell of grass: without it there are no blades, only the ground's own picture of grass)
// The engines' blow on the grass: what the sward's shader is told each frame (see GRASS_VS), and what is remembered from
// frame to frame to tell it — how hard each engine blows on the ground, eased; the gusts that have run out and when
// each began; where the ship stands or last stood, and how pressed the grass there still is.
// A lush meadow, where one has been named (see GRASS_VS: u_meadow): q, a point of the planet's own; r, how far it reaches at full.
const LEA = { p: null, r: 0, twice: !(typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches) };   // (twice: a second sod over the first near the eye; not on a phone or tablet)
function meadowAt(q, r){ if (!q) { LEA.p = null; return; } const k = groundR(planet, outof(planet, q)) / len(q); LEA.p = [q[0] * k, q[1] * k, q[2] * k]; LEA.r = r === undefined ? 1.5 : r; inMap(planet, q); if (LEA.x === undefined || Math.hypot(inMap.x - LEA.x, inMap.z - LEA.z) > 0.01) LEA.sea = null; LEA.x = inMap.x; LEA.z = inMap.z; }   // (and where it is in the maps, for the planting: see plantReal's part of buildGround)
const BLOW = { t: -9, lift: 0, main: 0, press: 0, at: [0, 1e4, 0], ring: new Float32Array(24), born: new Float32Array(6).fill(-99), k: new Float32Array(6), kw: new Float32Array(12), next: 0, last: -9, was: 0, up: -9, liftWas: 0, upM: -9, mainWas: 0, slow: 0, q: null };
const LESS_MOTION = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;   // (the visitor has asked for less motion: the grass leans under the engines, no gust runs over it)
const sodBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sodBuf); gl.bufferData(gl.ARRAY_BUFFER, SOD, gl.STATIC_DRAW);
if (!shipProg || !seaProg || !landProg || !moonProg || !plantProg || !grassProg) return;
if (MATERIALS) { materialMaps(); probe = makeProbe(); }
// The sea's cap: rings round the point under the eye (see SEA_VS), each vertex how far out and which way round.
const seaBuf = gl.createBuffer(), seaIdx = gl.createBuffer(), seaN = (() => {
  const SECT = 96, RINGS = 72, v = new Float32Array((RINGS + 1) * SECT * 2), idx = new Uint16Array(RINGS * SECT * 6);
  for (let i = 0; i <= RINGS; i++) for (let k = 0; k < SECT; k++) {
    const a = i * SECT + k, b = i * SECT + (k + 1) % SECT;
    v[a * 2] = i / RINGS; v[a * 2 + 1] = k * 2 * Math.PI / SECT;
    if (i < RINGS) idx.set([a, a + SECT, b + SECT, a, b + SECT, b], a * 6);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, seaBuf);
  gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, seaIdx);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  return idx.length;
})();
const turfTex = gl.createTexture();
gl.activeTexture(gl.TEXTURE1);
gl.bindTexture(gl.TEXTURE_2D, turfTex);
gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 256, 256, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, paintTurf(256));
gl.generateMipmap(gl.TEXTURE_2D);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
const mapTex = gl.createTexture();                  // the chart (see tendChart)
gl.activeTexture(gl.TEXTURE2);
gl.bindTexture(gl.TEXTURE_2D, mapTex);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));   // all open sea, until the chart is drawn
gl.activeTexture(gl.TEXTURE0);
// Keep the triangle list for heat.js. For drawing, share identical vertices between adjacent
// triangles of the hull, preserving hard edges, seams, and every bit of the material attributes.
const meshBuf = gl.createBuffer(), hullIdx = gl.createBuffer(), glowStart = (() => {
  const v = new Float32Array(mesh), words = new Uint32Array(v.buffer), idx = new Uint16Array(OPAQUE);
  // A table of indices, with an exact comparison on every hit. No per-corner strings at startup.
  const byVertex = new Int32Array(OPAQUE * 2).fill(-1);
  let count = 0;
  for (let i = 0; i < OPAQUE; i++) {
    const at = i * 10;
    let h = 0;
    for (let j = 0; j < 10; j++) h = Math.imul(h ^ words[at + j], 16777619);
    let slot = (h >>> 0) % byVertex.length;
    while (byVertex[slot] >= 0) {
      const prev = byVertex[slot] * 10;
      let j = 0;
      while (j < 10 && words[at + j] === words[prev + j]) j++;
      if (j === 10) break;
      slot = (slot + 1) % byVertex.length;
    }
    if (byVertex[slot] < 0) { v.copyWithin(count * 10, at, at + 10); byVertex[slot] = count++; }
    idx[i] = byVertex[slot];
  }
  v.copyWithin(count * 10, OPAQUE * 10);
  gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf);
  gl.bufferData(gl.ARRAY_BUFFER, v.subarray(0, (count + GLOWS + FLAME) * 10), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, hullIdx);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  return count;
})();
function drawHull(){
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, hullIdx);
  gl.drawElements(gl.TRIANGLES, OPAQUE, gl.UNSIGNED_SHORT, 0);
}
const fineIdxBuf = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, fineIdxBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, fineIdx, gl.STATIC_DRAW);
const farFineIdxBuf = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, farFineIdxBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, farFineIdx, gl.STATIC_DRAW);
const idxBuf = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, gridIdx, gl.STATIC_DRAW);
const farIdxBuf = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, farIdxBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, farIdx, gl.STATIC_DRAW);
const moonIdxBuf = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, moonIdxBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, moonIdx, gl.STATIC_DRAW);
const coarseIdxBuf = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, coarseIdxBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, coarseIdx, gl.STATIC_DRAW);

// ── Flight ──────────────────────────────────────────────────────────────────
// One simulation, Newton's: the ship has a place, a velocity and an attitude, in the planet's axes. Gravity pulls
// it toward the planet and toward the moon (and the sun's tide tugs at it, which matters only far out); its engines
// push the way they are built to, whichever way it points — the two main engines at its tail drive it forward, the
// two retro boosters at its nose slow it, and the two lift engines at its wingtips push it up, along its own top; the planet's air drags on it, by its thickness, and above the
// air nothing does. So there is no top speed and no ceiling: fast enough across the sky, out of the air, is an
// orbit, and it stays one. The moon rides the orbit that the planet's pull gives a body at its distance.
// Time goes in fixed steps (leapfrog: kick, drift, kick), so a free orbit neither gains energy nor loses it.
const SCALE = 0.10;                 // model → world: a 0.2-wide ship
const LOOK_DOWN = 0.10;             // the camera's resting tilt (rad), which puts the horizon above the ship
const CAM_UP = 0.105;               // camera height above the ship's path
const STEP = 1 / 120;               // the physics' step, seconds
const MAIN = 0.9, RETRO = 0.9, LIFT = 2.0;         // what its engines can do, units/s²: the main engines, forward; the retro boosters, back; the lift engines, up
const FAR_DRIVE = 2, FAR_MOST = 120, FAR_HOLD = 520;   // the autopilot's deep-space drive: how many times their push the main engines and the retro boosters give while the autopilot flies the ship far from every world; the most speed it then makes; and how far from the Earth's centre "far" begins — beyond the Moon's track, so that nothing flown between the Earth and the Moon ever has it (the Moon's own hold, which on its far side reaches past this, is as far for it; so is a planet's own hold; and so near the sun, for a leg that ends there)
// The same drive lit BY HAND (an optional thrust for manual flight: "activating warp
// drive"): F, or WARP by touch, lights it and cuts it. While it is lit Space and Shift still say WHEN the engines burn;
// the drive says how hard: WARP times their whole push, main engines and retro boosters alike (a hand's engines out
// of the air give a quarter of their push, so at the default this is eight times what Space gave a moment before).
// IT MAY BE LIT ANYWHERE (as it was flown in its trial: F lights it anywhere, 4 times push, nothing cuts it but the pilot; trying to
// handle it on the Earth is the fun of it): in the air at any height, skimming the sea, standing on the ground, and out of cruise or the page's
// own untouched flight (F takes the ship, as any flying key does). Nothing puts it out but F, a wreck, Enter (the
// autopilot has its own), C (cruise) and the away rule; only beside a small moon the ship keeps station by is it
// refused (the rock is a ship's length off). The air's drag, the wings, the height hold and the landing rule are
// as they are: the pilot fights them. In the air a hand's engines already give their whole push, so there F is WARP times
// that; out of the air, where they give a quarter, it is four times WARP what Space gave. It comes up over a
// quarter of a second, so that the push and the lurch that is seen (drive.js) are one event.
const WARP = 4;                                      // (4: chosen by flying it, about 47 s to Mars)
function warpOut(){ if (s.boom) return planet; const at = sphereOf(s.pos); return at && at.of && !at.mu ? at : null; }   // the world that forbids the drive, or null: only a small moon the ship is beside
const FAR_TURN = 0.2;   // …and its turn guard. On that drive the ship is never asked to close on its world faster than leaves it able to turn onto its way to it: its speed across that way has to be shed before it is there, and the faster it closes the more of it there is (rounding the sun at 60 with its world not far behind it, it came out 16 a second off its way and swept past: at the old 40 it came out 9 off and turned in time). The share of its push counted on for the turning; 0: no guard
const SLIP = [1.0, 6.0], VANE = 6.0;   // in air it flies as a plane does. Its wings: how fast its going sideways, and its going flat-on, are turned into going forward (per second); its fins: how fast its nose swings to the way it is going
const TURN = [1.1, 1.1, 2.0];       // how fast it can turn, rad/s: nose up or down, nose left or right, roll
const DRAG = 0.15;                  // the air's drag at sea level, per second: gentle, and in step with the speed, so that coming into the air — which thickens smoothly from nothing — is smooth at any speed
const airy = a => sstep(0.004, 0.05, a);   // how much of a hold its fins have on air this thick, and its wings on its path: all of it below a height of 6.6, none above 12
const TURN_G = 4.0;                 // the most its wings will turn its path, units/s²
const WING_V = 1.2;                 // its wings: the speed at which they carry its whole weight, at sea level. Their lift goes as the square of its speed and as the air's thickness — so the faster it goes the higher it flies, and slower than this it sinks
// Its wings. What they can do goes as the square of the ship's speed through the air and as the air's thickness: at
// WING_V at sea level it is the ship's weight, and never more than 2.6 times that. Within it they give, by themselves,
// what level flight needs at the speed it is going — its weight less what its going round the world already carries:
// upward when it is slow, nothing at orbital speed, DOWNWARD when it is faster than that — so that in air the ship
// flies where it points, however fast; they turn it when it is banked (BANK_G at a full bank); and they hold its
// height (see holdHeight). Slower than they need, they cannot carry it, and it sinks.
const BANK_G = 1.6;
// Every planet flies like the Earth, low down (a rule of the game, not of physics: every planet is given how it feels to fly
// around the Earth). A world that flies (the Earth; and any world marked fly: Mercury, Venus and Mars
// in /planets.js; not the Moon) has the Earth's own air for the ship to fly in, whatever air it really has: as
// thick at its ground as the Earth's at the sea, thinning the same way, and ending in proportion to the world's size
// (and under the height the autopilot orbits it at). In it the ship has the wings it has at the Earth — the same
// lift at the same speed, so it turns, pulls up and is caught out of a fall as it is there (on a lighter world they
// carry it at a lower speed); under a hand its lift engines, and its other engines out of the air, push as hard
// against its weight as at the Earth (handAt); and they stop breathing at the same share of the world's orbital
// speed. Nothing else is made up:
// every world's pull is its own, and above its air a ship is in orbit or it is not, by its speed and its height.
// THE VIEW NARROWS OUT OF THE AIR. A flat picture draws a round world that stands off its middle as an ellipse,
// longer toward the middle, and the more so the wider the view; and the view was at its widest in space, where
// the round worlds are: engines burning at speed, under a drive, in a wide window. (A world's disc at the side of
// the picture was a quarter longer than it was wide, and more.) So out of the air the lens is longer (LENS_FAR,
// where it is 1 in the air), the engines and sheer speed widen the view a third as much as they do in the air,
// and a window wider than 1.6 sees no wider side to side than one of 1.6 does. A drive's own widening is whole:
// its punch is the drive's. It eases in from three quarters of the way up a flying world's air to three times
// that air's height; and beside a moon too small to pull, where the ship keeps station a ship's length off, from
// LENS_ROCK[0] to LENS_ROCK[1] units from it. Low over any world, and at such a station, the view is what it
// always was. The camera stands further back by as much as the lens is longer (lensK), so the ship is drawn as
// large as ever: it is what is far that is drawn larger, and rounder.
const LENS_FAR = 1.25, LENS_ROCK = [6, 24];
let lensK = 1;
function lensSet(W, H){
  const eng = 0.13 * s.boost + 0.10 * sstep(6, 30, s.v), drv = deepFx ? deepFx.wide : 0, f0 = 1.0 - eng - drv;   // (the view in the air)
  let out = 1;
  for (const b of WORLDS) {
    const h = len(sub(s.pos, b.pos)) - b.R;
    if (FLIES(b)) out = Math.min(out, sstep(0.75, 3.0, h / (AIR_TOP * flyOf(b).air)));
    else if (b.of && !b.mu) out = Math.min(out, sstep(LENS_ROCK[0], LENS_ROCK[1], h));
  }
  const f = f0 + ((LENS_FAR - eng / 3 - drv) * Math.max(1, (W / H) / 1.6) - f0) * out;
  lensK = f / f0;
  return f;
}
planet.lens = () => [cam.focal, lensK];             // (for tests: the focal length, and how much longer it is than the air's)
let AW = planet;                                     // the world whose air the ship is in (the Earth, when it is in none)
const FLIES = b => b === planet || b.fly === true;
function flyOf(b){                                   // a flying world against the Earth: its air's depth, its pull, its orbital speed
  if (!b.flyK) b.flyK = b === planet ? { air: 1, g: 1, v: 1, stall: 1, deep: 1 } : { deep: b.flyDeep || 1, stall: Math.sqrt(b.g / planet.g), air: b.flyAir || Math.min(b.R / PLANET_R, 0.75 * (b.up || 14) / AIR_TOP), g: b.g / planet.g, v: Math.sqrt(b.g * b.R / (planet.g * PLANET_R)) };
  return b.flyK;
}
// The Moon flies low as the Earth does, too (one switch). Its ground stands tall for so small a world, so its flight
// air is not scaled to its size but ends, as every flying world's may at the most, three quarters of the way up to the
// orbit the autopilot left the ship in over a Moon of half this size (14 up: at 10.5; kept there now that it parks at 23). And its pull is strong for its size (0.58 of the Earth's
// on a world two fifths as wide), so under that top the air thins as slowly as its pull is strong (flyDeep: the height
// over which it thins is the Earth's times 0.58, not times 0.375) — as it does, near enough, on every planet, whose
// size and pull go together: else a ship lifting off is out of the air its wings need before they have it, and what
// holds a ship low over the Earth does not hold it there. It looks as airless as ever: only the flying is the Earth's.
const MOON_FLIES = true;
if (MOON_FLIES) { moon.fly = true; moon.flyAir = 0.75 * 14 / AIR_TOP; moon.flyDeep = (moon.g / planet.g) / moon.flyAir; }
const stallOf = (b, h) => WING_V * flyOf(b).stall * Math.exp(Math.max(h, 0) / (2 * AIR_H * flyOf(b).air * flyOf(b).deep));   // the least speed that carries it, at a height over a world's datum
const stallAt = h => stallOf(AW, h);
// The height hold. In air thick enough for its wings to do it (HOLD_AIR: up to 15 over the sea), with no hand on the
// pitch, the ship keeps the height over the ground that it was left at: its wings make whatever lift that takes, up or
// down, and look ahead to ride over what is coming. The pitch keys change the height: it holds wherever they leave it,
// if its nose is left within HOLD_NOSE of level. A nose left higher than that is a climb out: the hold lets go, and
// stays let go for as long as the ship is climbing. It never touches the heading, the speed or the engines.
const HOLD_AIR = 0.03, HOLD_MIN = 0.25, HOLD_NOSE = 0.12;
// The main engines and the retro boosters breathe the air: they give their whole push where it is thick (to a height
// of 7), and less and less as it thins, down to VAC of it in space — where a burn is a fine and gentle thing, and
// leaving a world's hold takes a long one. (The autopilot runs them on their own reserve, at their whole push
// anywhere.) The lift engines are rockets, and push the same everywhere.
// And what the air gives them it gives less of as the ship outruns it (RAM: all of it up to the first speed through
// the air, none past the second) — so in air the ship tops out near the speed of a low orbit, well short of escape.
const VAC = 0.25, RAM = [8.0, 11.5];
const breathAt = (air, v) => VAC + (1 - VAC) * sstep(0, 0.2, air) * (1 - sstep(RAM[0], RAM[1], v));
const LOW = 0.42, LOW_V = 1.26;     // untouched, it flies this high over the ground; and its speed there, a little more than its wings need
const CRUISE = LOW_V;
const REST = 0.0215;                // how far above the ground its middle is, standing on it: on its wingtip fins and the skid under its nose, the lowest things it has (0.215 under its middle, in the model's measure)
const ROLL_T = 1.1;                 // seconds a barrel roll takes
const ROLL_SIDE = 0.85, ROLL_RISE = 0.30;   // how far it carries the ship sideways, and how high the corkscrew swings

const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len = a => Math.hypot(a[0], a[1], a[2]);
// Turn a vector about an axis by the axis's own length, in radians.
function spin(v, w){
  const th = len(w);
  if (th < 1e-9) return v;
  const k = [w[0] / th, w[1] / th, w[2] / th], c = Math.cos(th), sn = Math.sin(th), kv = dot(k, v), kx = cross(k, v);
  return [v[0] * c + kx[0] * sn + k[0] * kv * (1 - c), v[1] * c + kx[1] * sn + k[1] * kv * (1 - c), v[2] * c + kx[2] * sn + k[2] * kv * (1 - c)];
}
// The sun stands still (its year is hours long); the moon goes round the planet, a little off the plane of the sun.
const SUN_DIR = norm([0.42, 0.10, 0.90]);
// (the Moon's orbit: see below, with the frame of the sky)
const WATCH2 = (/[?&](?:transit=(mercury)|eclipse=(venus|mars))\b/.exec(location.search) || []).slice(1).find(Boolean);   // (?transit=mercury, ?eclipse=venus, ?eclipse=mars: one of the other planets' own events — see the end of this file)
const WATCH = (/[?&]eclipse=(moon|sun|corona)\b/.exec(location.search) || [])[1];   // (?eclipse=moon in the page's address: the Moon starts 45 seconds short of the middle of the Earth's shadow, and the ship standing on it. ?eclipse=sun: it starts 30 seconds short of the middle of an eclipse of the sun, and the ship flying where its shadow will pass. ?eclipse=corona: 35 seconds short of one, and the ship standing where its shadow will pass, facing the sun. See below put. Nothing else differs: the eclipses are the geometry's own, as they are every time round)
const MOON_W = Math.sqrt(planet.mu / (moon.far * moon.far * moon.far)), MOON_AT = WATCH === "moon" ? 4.712389 - 45 * MOON_W : WATCH === "sun" ? 1.570796 - 30 * MOON_W : WATCH === "corona" ? 1.570796 - 35 * MOON_W : 2.2;   // how fast it goes round, rad/s; where on its orbit it starts
sun.pos = SUN_DIR.map(v => v * sun.far);
// The Earth turns: once a day about its pole, the way the real one does (eastward, so that the sun rises in the
// east). Its axis points where the real Earth's does, at the north pole of the sky, and the season is fixed, since
// nothing here goes round the sun: it is the March equinox for good, the sun over the equator. (So both poles have
// their day and their night as the Earth turns, and everywhere the sun sets due west.) Its ground, its sea,
// its air and its clouds all turn with it; the sun, the Moon's orbit and the stars do not, and nor does anything in
// orbit — the ground slides by under that. The day is as long as it takes the ship of the load flight, flying west
// along its latitude at its own speed (PACE), to be carried back by the turning as far as it flies: so that ship
// stays where it is under the sun, and its sun stays where it is in the sky — low, ahead and to the left.
const SIDE_YAW = -1.50;                             // cruising, seen from the side: how far round from behind the camera stands, radians (the sign: so that the ship flies from left to right)
let camLift = 0, sideOn = 0, moonSide = 0, moonYaw = 0;   // (by a small moon: which side of the ship the camera keeps it on, and how far round it stands for that)
const SUN_LEFT = 0.23;                              // the load flight's framing: how far left of the middle of the view the setting sun is kept, radians
const DAY = 330, TILT = 0;                          // seconds; and how far south of the equator the sun stands, in radians: not at all (see below)
const EARTH_W = 6.283185307 / DAY;
const POLE = (() => { const q = norm(sub([0, 1, 0], SUN_DIR.map(v => v * SUN_DIR[1]))); return norm(add(q.map(v => v * Math.cos(TILT)), SUN_DIR, -Math.sin(TILT))); })();
const NOON1 = norm(sub(SUN_DIR, POLE.map(v => v * dot(SUN_DIR, POLE)))), NOON2 = cross(NOON1, POLE);   // round the pole: toward the sun (where it is noon), and a quarter turn east of that
// (East is north × up here, not up × north: this world is drawn as in a mirror — see realUv — so everything in it
// that has a hand turns the other way from the true thing, and what is seen turns the true way.)
const LAT = 22 * 0.0174532925, LON0 = 113 * 0.0174532925;   // the load flight's latitude; and the place under it as the page opens: the south coast of China, by the Pearl River's mouth
// Where the page begins, and begins again after a wreck: the ship STANDING on grass by the sea, its engines off, the
// sun low ahead of it and a little to the left. (It takes off from a scenic grassy patch
// instead of dropping into the atmosphere, from a spot that takes it very quickly over the sea; and it
// opens in the last light: a blue afternoon in its first frames, the sun low over the sea as the ship goes and
// half in it soon after, dusk and stars after that. The ship lifts off 2 seconds after the page begins and,
// hanging on its lift engines, which need no speed to carry it, glides slowly out over the water while the sun
// goes on down; 3 seconds later it lights its main engines. It waits so because, once it flies west at the
// sunset's pace, the sun all but stops sinking, and it cannot fly much slower than that, for its wings. The sun
// begins 4 seconds from the sea's edge: later, and the page would open red; sooner, and the ship would fly out
// under a sun still well up.) One record: the place (a west-facing shore, grass down to it, open ocean beyond: the bluffs of Marin, north
// of San Francisco); how far north of west its nose points (so that the sun, which sets due west, stands left of
// the ship and not behind it); how many seconds the sun takes to reach the level from where it stands as the page
// opens; how long the ship stands before, with no hand on it, it takes off by itself; when, from the page's
// beginning, its main engines light; and how far it leans forward as it glides until then. In the page's address
// ?start=sky is the old beginning (the dive at the cloud tops over the south coast of China), ?start=LAT,LON tries
// another place (for looking; nothing in the page offers it).
const PLACES = { florida: [27.80, -82.58] };       // the place: Florida's Gulf coast (chosen of two dozen shores tried: the ship passes over the Gulf before it reaches Texas)
// A page opened by a link that puts the ship somewhere itself (?at=…, ?eclipse=…, ?transit=…) begins as it always
// did, at the old beginning, and is left there for the link to place: the standing start is not for it. (Without
// this the standing start, which puts the ship on its grass once the real Earth has come, took it back from every
// link that had placed it sooner: ?at=moon and ?at=sun always, the planets' links whenever their data came first.)
const LINKED = /[?&](?:at|eclipse|transit)=/.test(location.search);
planet.linked = LINKED;                             // (for tests)
const START = (() => {
  const q = new URLSearchParams(location.search), at = (q.get("start") || "").toLowerCase(), m = /^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(at), p = PLACES[at] || (m ? [clamp(+m[1], -72, 72), +m[2]] : PLACES.florida);   // (Florida's Gulf coast: 11 s of Gulf, then Texas near Corpus Christi)
  return at === "sky" || LINKED ? null : { lat: p[0] * 0.0174532925, lon: p[1] * 0.0174532925, turn: 0.23, sink: 4, stand: 2, go: 5, glide: 5 * 0.0174532925 };
})();
// The untouched ship's route is the START'S OWN LATITUDE, due west (from a start in Florida it passes over
// the Gulf before it reaches Texas): it keeps the sunset by flying west at just the pace the ground turns east under
// it, and that pace falls with the cosine of the latitude, so the furthest from the equator a route can lie is where
// that pace is still more than its wings need OVER HIGH GROUND, where the air is thin and it must fly faster
// (ROUTE_MOST: 28 degrees, by trial — left for two laps at 30 it ran 7 degrees ahead of the sunset after Tibet, at
// 37 it ran clean out into the day; at 28 it keeps within 2). Begun further from the equator than that, it slants to
// that latitude and holds it. (The old beginning, ?start=sky, keeps its own: 22 north.)
const ROUTE_MOST = 28 * 0.0174532925;
// A take-off the ship makes by itself begins with a lift (see liftFirst): how high over the surface it stood on it
// rises on its lift engines before its main engines light, and how long it hangs there. (0.6 is three of its wing
// spans: enough to see the jets under its wingtips burn and the ground fall away, and little enough that the
// sea's edge, which sinks as the eye rises, brings the setting sun back only to rest on the water while it hangs —
// higher, the whole disc comes up again and sets a second time.)
const RISE = 0.6, RISE_BEAT = 0.6;
const RLAT = START ? clamp(START.lat, -ROUTE_MOST, ROUTE_MOST) : LAT;
const PACE = EARTH_W * PLANET_R * Math.cos(RLAT);   // how fast the ground goes east there — and so how fast that ship flies west over it
// Where that ship keeps station: at that latitude, on the evening side, where the sun stands SUNSET high.
const SUNSET = 0;                                    // (radians over the level: on it)
const DUSK = Math.acos(clamp((Math.sin(SUNSET) + Math.sin(RLAT) * Math.sin(TILT)) / (Math.cos(RLAT) * Math.cos(TILT)), -1, 1));   // how far round from noon that is
const STATION = [0, 1, 2].map(i => Math.sin(RLAT) * POLE[i] + Math.cos(RLAT) * (Math.cos(DUSK) * NOON1[i] + Math.sin(DUSK) * NOON2[i]));
// THE HORIZON IT KEEPS THE SUN BY IS THE WORLD'S OWN EDGE, which from any height stands below the level by the
// dip — five and a half degrees over the sea from its low flight, twenty from where the old dive begins; over land,
// the land's own skyline toward the sun. (The horizon fault, cured in the sky's files: they drew the horizon at
// the eye's level and keyed the sunset to that. With the cure a ship kept by the LEVEL would fly in plain day.) The
// sky says what dip it draws (sky.horizonDip, from the camera's height, a frame behind) and the ship's station is
// where the sun's centre stands UNDER degrees below that edge (half its disc showing): further round into the evening by the dip, which it
// follows as it climbs and comes down and as the sea opens ahead of it — smoothly, over DIP_T seconds, and then
// only as fast as it can fly faster or slower than the ground turns; it drifts and catches up, it does not chase.
// Only where the sky says it draws its horizon so (sky.horizonDip a number: 0 from the moment such a sky loads): with older
// sky files everything is as it was, the sun's centre 2.2 under the level. Standing at the beginning it does not
// come into it: there the sun's height is set outright.
const DIP_T = 10, DIP_EYE = 0.11, dips = () => typeof sky.horizonDip === "number";   // (DIP_EYE: how far over the ship the camera rides, standing and in low flight — by what the sky's dip reads there: the sky's dip is the camera's)
const UNDER = 0.5 * 0.0174532925;                    // (0.5 degrees under the edge: half the disc on the water)
const SUN_NEAR = Math.asin(PLANET_R / sun.far);   // (how much lower the sun stands seen from the ground than from the Earth's centre: 2.2 degrees — which is all the old hold "under the level" ever was)
const dipAt = h => dips() ? Math.acos(PLANET_R / (PLANET_R + Math.max(h, 0))) : 0;   // (over the sea, from a height: what the sky will say once it has drawn a frame)
const duskAt = dip => Math.acos(clamp((Math.sin(SUNSET - (dips() ? dip + UNDER - SUN_NEAR : 0)) + Math.sin(RLAT) * Math.sin(TILT)) / (Math.cos(RLAT) * Math.cos(TILT)), -1, 1));
const stationAt = dusk => [0, 1, 2].map(i => Math.sin(RLAT) * POLE[i] + Math.cos(RLAT) * (Math.cos(dusk) * NOON1[i] + Math.sin(dusk) * NOON2[i]));
// What the sky will say from a place, before it has drawn a frame from there (for placing the ship at its
// beginnings): its own reckoning (sunwardDip, in /sky.js), unsmoothed — the skyline toward the sun's bearing,
// twenty-four looks at the ground from where the sea's edge would be inward, each a sixth nearer than the last, never
// above the level and never under the sea's edge.
function dipFrom(p, toSun){                          // p: from the Earth's centre, the world's axes; toSun: any direction toward the sun's bearing
  if (!dips()) return 0;
  const r = len(p), H = Math.max(r - PLANET_R, 0), sea = Math.acos(Math.min(1, PLANET_R / (PLANET_R + H))), up = p.map(v => v / r);
  const t0 = sub(toSun, up.map(v => v * dot(toSun, up))), tl = len(t0); if (tl < 1e-3 || H <= 0) return sea;
  const far = Math.sqrt(H * (2 * PLANET_R + H)); let top = -sea;
  for (let i = 0; i < 24; i++) {
    const a = far * Math.pow(0.833, i) / (PLANET_R + H), c = Math.cos(a), n = Math.sin(a), g = Math.max(groundR(planet, add(up.map(v => v * c), t0, n / tl)), PLANET_R);
    top = Math.max(top, Math.atan2(g * c - (PLANET_R + H), g * n));
  }
  return Math.max(0, Math.min(sea, -top));
}
let dipHeld = 0;                                     // the dip it is keeping the sun under, as it follows it
planet.dipHeld = () => dipHeld;                      // (for tests)
// It keeps to no more dip than its low flight has, and a little: high in the old dive, or carried up over a range,
// the edge it sees is far below it and the sun stands over that edge for a while — coming down sets it, as it
// does. (Keyed to the dive's own height the sun was 15 degrees under the edge by the time it had come down: night.)
const dipMost = () => dipAt(1.5);
let earthAt = DUSK - LON0;                           // how far the Earth had turned at time 0: so that LON0 is under the station as the page opens (and again whenever it begins again)
planet.spin = POLE.map(v => v * -EARTH_W);
// The frame of the sky, all of it from two things: the Earth's pole is the north pole of the real sky, and the sun
// stands where the real one does at the March equinox. So the pole of the ecliptic — of the plane the Earth goes
// round the sun in — leans OBLIQ from the Earth's pole, about the line to the sun; and the Moon's orbit lies 5.1°
// off that plane, as the real one does. (/stars.js is given the same two directions, and draws the real stars to
// them. In this mirrored world the third axis of the sky is sun × pole.)
const OBLIQ = 0.409105, ECLIPTIC = norm(add(POLE.map(v => v * Math.cos(OBLIQ)), cross(SUN_DIR, POLE), -Math.sin(OBLIQ)));
const MOON_N = norm(add(ECLIPTIC, cross(SUN_DIR, ECLIPTIC), 0.0892)), MOON_E1 = norm(cross(MOON_N, SUN_DIR)), MOON_E2 = norm(cross(MOON_E1, MOON_N));   // (MOON_N: the north of its orbit; it goes round eastward, as the Earth turns)
function turnEarth(t){
  const a = earthAt + EARTH_W * t, c = Math.cos(a), sn = Math.sin(a), X = planet.ax[0], Y = planet.ax[1], Z = planet.ax[2];
  for (let i = 0; i < 3; i++) { X[i] = c * NOON1[i] + sn * NOON2[i]; Y[i] = POLE[i]; }      // (the place at longitude L is L + a round from noon)
  Z[0] = X[1] * Y[2] - X[2] * Y[1]; Z[1] = X[2] * Y[0] - X[0] * Y[2]; Z[2] = X[0] * Y[1] - X[1] * Y[0];
}
// How the air is moving at a place in the planet's air: round with the planet.
const windAt = p => AW === planet ? cross(planet.spin, p) : add(AW.vel, cross(AW.spin || [0, 0, 0], sub(p, AW.pos)), 1);
// How strong some of the engines are under a hand, against what they are at the Earth: at a flying world, the
// world's pull against the Earth's. It is the measure of the lift engines there, and of the share of the main
// engines and retro boosters that is left out of the air (VAC) — so that a hop on the lift engines is the hop it is
// at the Earth, and a burn that is a touch in orbit round the Earth is not, round a light world, a way out of its
// reach. In the air the main engines are what they are at the Earth. All of it deep in the world's hold, none at
// the hold's edge. (The autopilot and the cruise fly on the whole of every engine, as everywhere.)
function handAt(p){
  if (typeof PLANETS !== "undefined") for (const b of PLANETS) if (b.fly && b.hold) { const q = Math.hypot(p[0] - b.pos[0], p[1] - b.pos[1], p[2] - b.pos[2]); if (q < b.hold) return 1 + (flyOf(b).g - 1) * (1 - sstep(0.5 * b.hold, 0.9 * b.hold, q)); }
  if (moon.fly) { const q = Math.hypot(p[0] - moon.pos[0], p[1] - moon.pos[1], p[2] - moon.pos[2]); if (q < MOON_HOLD) return 1 + (flyOf(moon).g - 1) * (1 - sstep(0.5 * MOON_HOLD, 0.9 * MOON_HOLD, q)); }   // (the Moon, the same)
  return 1;
}
// Which world's air the ship is in, its height over that world's datum, and how thick the air is there (s.falt,
// s.fair: what it flies by). s.alt and s.air stay what they were, the Earth's, for all that is drawn by them.
const airOf = (b, h) => { const K = flyOf(b); return K.deep === 1 ? airAt(h / K.air) : h >= AIR_TOP * K.air ? 0 : Math.exp(-Math.max(h, 0) / (AIR_H * K.air * K.deep)) * (1 - sstep(22 * K.air, AIR_TOP * K.air, h)); };   // how thick a flying world's air is at a height over its datum
function airNow(){
  AW = planet;
  if (typeof PLANETS !== "undefined") for (const b of PLANETS) if (b.fly && Math.hypot(s.pos[0] - b.pos[0], s.pos[1] - b.pos[1], s.pos[2] - b.pos[2]) < b.R + AIR_TOP * flyOf(b).air) { AW = b; break; }
  if (AW === planet && moon.fly && Math.hypot(s.pos[0] - moon.pos[0], s.pos[1] - moon.pos[1], s.pos[2] - moon.pos[2]) < moon.R + AIR_TOP * flyOf(moon).air) AW = moon;
  s.alt = len(s.pos) - PLANET_R; s.air = airAt(s.alt);
  if (AW === planet) { s.falt = s.alt; s.fair = s.air; } else { s.falt = len(sub(s.pos, AW.pos)) - AW.R; s.fair = airOf(AW, s.falt); }
}
function setMoon(t){
  turnEarth(t);
  const a = MOON_AT + MOON_W * t, c = Math.cos(a), sn = Math.sin(a), v = moon.far * MOON_W;
  for (let i = 0; i < 3; i++) { moon.pos[i] = moon.far * (c * MOON_E1[i] + sn * MOON_E2[i]); moon.vel[i] = v * (c * MOON_E2[i] - sn * MOON_E1[i]); }
  // It keeps its near side to the planet, as the real one does: its own x axis (the middle of that face) points at
  // the planet, its y is the north of its orbit, and so it turns once each time round.
  const X = moon.ax[0], Z = moon.ax[2];
  for (let i = 0; i < 3; i++) X[i] = -moon.pos[i] / moon.far;
  moon.ax[1] = MOON_N; Z[0] = X[1] * MOON_N[2] - X[2] * MOON_N[1]; Z[1] = X[2] * MOON_N[0] - X[0] * MOON_N[2]; Z[2] = X[0] * MOON_N[1] - X[1] * MOON_N[0];
  for (const b of PLANETS) b.move(t);                  // (the other planets, each along its own track: see /planets.js)
}
moon.spin = MOON_N.map(v => v * -MOON_W);
setMoon(0);
// Gravity at p. Each world has its sphere of influence, as the worlds of Outer Wilds have: near the planet the
// ship feels the planet alone, so that an orbit round it is an ellipse that keeps; inside the moon's sphere it feels
// the moon, and of the planet only what the moon feels too — so it falls round the planet with the moon, and an orbit
// round the moon keeps as well. Between the two the one gives way smoothly to the other. Far out the sun's tide
// comes in (the planet falls toward the sun too, so only the difference in the sun's pull is felt).
// Every pull is Newton's, falling off as the square of the distance: so round each world there is one speed for a
// circular orbit at each height, slower the higher, and √2 times it is escape. The worlds are small and heavy for
// their size (as that game's are), so those speeds are several seconds of the engines apart.
const SUN_REACH = [450, 900];                        // inside 450 of the sun's centre the ship feels the sun alone; beyond 900, the planet (and the moon) and only the sun's tide
const MOON_REACH = MOON_GREW > 1 ? [104, 174] : [60, 100], MOON_FADE = MOON_GREW > 1 ? 148 : 85;   // inside the first of the moon's centre the ship falls round the planet just as the moon does; its own pull is whole out to MOON_FADE and gone at the second. (Shares of how far from its middle its pull meets the planet's: 0.98, 1.39 and 1.64 of it. That point is 61 out for a Moon of 20.4 and 106.5 for one of twice the radius and the same pull at its ground: four times the mass, so it moves by the root of that against the two worlds' distance, not by the radius.)
const MOON_HOLD = MOON_GREW > 1 ? 157 : 90, PLANET_HOLD = 1e9, SUN_HOLD = 1100;   // whose gravity the ship is said to be in: the moon's, this near its centre; the planet's, this near its own; beyond both, open space
const SUN_G = sun.pos.map(v => v * sun.mu / (sun.far * sun.far * sun.far));
function gravity(p, out){
  const r = len(p), k = -planet.mu / (r * r * r);
  const mx = p[0] - moon.pos[0], my = p[1] - moon.pos[1], mz = p[2] - moon.pos[2], md = Math.hypot(mx, my, mz), w = 1 - sstep(MOON_REACH[0], MOON_REACH[1], md);
  out[0] = p[0] * k; out[1] = p[1] * k; out[2] = p[2] * k;
  if (w > 0) {
    const km = -moon.mu / (md * md * md) * (1 - sstep(MOON_FADE, MOON_REACH[1], md)), kp = -planet.mu / (moon.far * moon.far * moon.far);
    out[0] += (moon.pos[0] * kp - out[0]) * w + mx * km; out[1] += (moon.pos[1] * kp - out[1]) * w + my * km; out[2] += (moon.pos[2] * kp - out[2]) * w + mz * km;
  }
  const sx = p[0] - sun.pos[0], sy = p[1] - sun.pos[1], sz = p[2] - sun.pos[2], sd = Math.hypot(sx, sy, sz);
  const ks = -sun.mu / (sd * sd * sd);                 // the sun's pull, less what the planet itself feels of it: far from the sun, only its tide; near it, all but the whole of it
  // (Near the sun the ship is the sun's alone: there the sun is a world at rest, and an orbit round it is an ellipse
  // that keeps — neither the planet's pull nor the planet's own fall toward the sun is counted.)
  const far = sstep(SUN_REACH[0], SUN_REACH[1], sd);
  // (And by the Moon it is the Moon's alone, in the same way: the Moon goes round the Earth on its own circle and
  // does not feel the sun, so neither does a ship in its hold — an orbit round the Moon is an ellipse that keeps.)
  const tide = far * (1 - Math.max(w, 0)), keep = 1 - far;
  out[0] = out[0] * far + sx * ks * keep + (sx * ks - SUN_G[0]) * tide; out[1] = out[1] * far + sy * ks * keep + (sy * ks - SUN_G[1]) * tide; out[2] = out[2] * far + sz * ks * keep + (sz * ks - SUN_G[2]) * tide;
  // The other planets, each as the Moon is. Inside a planet's sphere (b.reach) the ship is that planet's: it feels
  // its pull, and is carried along the planet's track with it (b.acc: how that track is bending), so that an orbit
  // round it is an ellipse that keeps; toward the sphere's edge the one gives way smoothly to the other. Outside
  // every planet's sphere nothing here is done at all, and what is felt is to the last digit what it was.
  for (const b of PLANETS) {
    const bx = p[0] - b.pos[0], by = p[1] - b.pos[1], bz = p[2] - b.pos[2], bd = Math.hypot(bx, by, bz);
    if (bd >= b.reach[1]) continue;
    const wb = 1 - sstep(b.reach[0], b.reach[1], bd), kb = -b.mu / (bd * bd * bd) * (1 - sstep(b.fade, b.reach[1], bd));
    out[0] += (b.acc[0] - out[0]) * wb + bx * kb; out[1] += (b.acc[1] - out[1]) * wb + by * kb; out[2] += (b.acc[2] - out[2]) * wb + bz * kb;
  }
  return out;
}
// How far from a world's centre its ground (or its sea) stands under the place p, which is measured from that centre.
function groundR(b, p){
  if (b === sun) return b.R + b.floor;                 // (the sun has no ground: only its surface, where it is drawn)
  if (b.ball) return b.land ? b.R + b.land(into(b, p)) : b.R;   // (one of the other planets: its own ground — a smooth ball until that has come: see /planets.js)
  if (!real) return b.R;                               // (nor has any world, until it is known what its ground is)
  p = into(b, p);                                      // (in the world's own axes, which turn with it)
  if (b === planet && real === 1) return b.R + Math.max(earthLand(p), 0);
  inMap(b, p);
  if (b === moon) { const x = inMap.x, z = inMap.z, f = inMap.f; return b.R - SEA + (moon.fx ? moonNear(f, x - faceX(f), z, p) : moonLand(p)) + rockAt(x, z, f); }
  return b.R + (land(inMap.x, inMap.z) - SEA);
}

// The route it flies with no hand on it: west along its latitude, round the Earth and round again, low over the
// land and the sea — from the south coast of China over Guangxi and the north of Vietnam, Laos, Burma, Bengal and
// the breadth of India; then the Arabian Sea, Arabia, the Sahara, the Atlantic, Cuba and Mexico, and the Pacific.
// In the planet's own axes; phi is how far west of where the page opens.
const routeAt = (phi, out) => { const lon = LON0 - phi, c = Math.cos(RLAT); out[0] = c * Math.cos(lon); out[1] = Math.sin(RLAT); out[2] = c * Math.sin(lon); return out; };

const wake = new Float32Array(32), wakeAt = new Float32Array(8).fill(-99), wakeBlow = new Float32Array(8);   // the ship's wash (see step)
for (let i = 0; i < 8; i++) wake[i * 4 + 1] = 1e4;
const sprayBuf = new Float32Array(21 * 18 * 10), sprayGl = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, sprayGl);
gl.bufferData(gl.ARRAY_BUFFER, sprayBuf.byteLength, gl.DYNAMIC_DRAW);

const s = {
  mode: "intro",                    // intro → auto ⇄ manual
  pos: [0, 0, 0], vel: [0, 0, 0],   // where it is, from the planet's centre, and how it is moving
  ax: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],   // its attitude: its right, its up and its nose
  rate: [0, 0, 0],                  // how it is turning: nose up, nose right, right wing down (rad/s)
  push: [0, 0, 0],                  // what its engines are giving, along its own axes (units/s²)
  drop: 0.62,                       // intro: how far above its place on screen the ship still is (camera units)
  idle: 0, t: 0, look: 0, fog: 0, fogWant: 0, route: true,
  wing: [0, 0, 0, 0],               // what its wings are giving: up its path's own upright, to its right; what they could; what it weighs
  rcs: [0, 0, 0],                   // its attitude jets: how hard a turn is being started (or, the other way, stopped): nose up, nose right, right wing down
  arrived: null,                    // the world the autopilot has just put it in orbit round, and when
  hold: null, holdA: 0, free: false, pitched: false,   // the height hold: { h: the height over the ground it keeps }; the lift it asks for; let go by a pull-up; a hand was on the pitch
  boost: 0,                         // the main engines: 0 off … 1 full
  air: 0, alt: 0, v: 0,             // how thick the air is where it is; its height over the sea; its speed
  on: null,                         // the world it is standing on, if it is
  barrel: null,                     // a barrel roll in progress: { dir, t, f }
  rolled: 0,                        // how far that has turned it, which the camera does not follow
  lag: [0, 0, 0],                   // how far the roll has carried the ship that the camera has yet to follow
  keys: {}, ptr: null, shipAx: null,
  lamps: false,                     // its lamps, on or off (Z): as the visitor leaves them — nothing else switches them, and nothing that flies the ship reads them
  touched: false,                   // whether a hand has ever been on its controls: from then on nothing else flies it (but see AWAY)
  lock: false,                      // the main engines locked on (Space twice)
  idle: 0, away: false,             // how long since any control was touched, seconds; and whether, left alone at the planet, it is flying itself
  stay: false,                      // set down to watch something (an eclipse): left alone there, however long nothing is touched
  seenTop: -9,                      // the highest ground lately seen ahead of a ship that flies itself (over its world's datum)
  lit: 1, parked: 0, aloft: 0,      // its engines: running (1) or off, standing on a world (0); how long it has stood still with nothing asked of them; how long it has been off the ground
  cruise: false, cruiseT: 0, cruiseLaw: "",   // cruise (see cruise): on; since when; and which way it is being flown, on its wings or on its engines
  boom: null,                       // an explosion under way: { t, b: the world it struck, at: where, in that world's own axes }
  onN: null, splash: -9, splashK: 0, // the lie of the surface it is standing on; when it last hit the sea, and how hard
  caution: 0,                       // 1 when it is coming at a surface too fast to land on it
  closing: null, closingSaid: false, // the world it is closing on faster than its own engines could stop it, if any (see closingOn); whether the readout is saying so
  thr: 0,                           // how far open its main engines are (they take a moment to come up), or — below zero — its retro boosters
  target: null,                     // the world locked on to, if any
  pilot: null,                      // the world the autopilot is flying to, while it is
  drive: 1,                         // …and how many times their push its main engines and retro boosters are giving (1, but on the autopilot's deep-space drive: see FAR_DRIVE)
  held: false,                      // …and whether it has arrived, and is holding there
  matching: false,                  // whether the engines are matching a world's velocity
  acc: 0, g: [0, 0, 0],             // time owed to the physics; gravity where it is
};
const cam = { m: new Float32Array(9), pos: [0, 0, 0], alt: 0, focal: 1.0, local: new Float32Array(9), localB: new Float32Array(9), posB: [0, 0, 0], moon: [0, 1e4, 0, 0], sun: 0.092, sunFx: 0, starFx: 0, behind: false };
let camAx = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], camPos = [0, PLANET_R + 5, 0], dist = 0.75, camYaw = null;   // camYaw: how far round the ship the camera stands (null: wherever it wants to, at once)
let camSide = 0, camTilt = 0, camFar = 1;           // (for tests, and for filming the game: stand the camera further round the ship, tip its boom up over the ship, draw it back — see sky.pilot.look. Nothing in the page asks for any of it)
let camHeld = null;                                 // (the same: the camera left standing where it is, on the world it is by, turning to keep the ship in view — see sky.pilot.hold)
let screenView = camAx;                             // the unjittered axes for picking and the readout
let camView = camAx;                               // the axes it looks along: right, up, forward
const trailAir = new Float32Array(TRAIL_N);         // how much air each point of the trails was laid in
const camW = new Float32Array(9);                   // the camera's axes in the planet's, for the world's shaders
let lightUp = [0, 1, 0], nearPlane = NEAR, farPlane = 600;

// Put the ship where the page finds it: high over the cloud tops on its route, diving at them.
// THE ENGINES' KEY, AND GENTLE. At a desk SPACE TURNS THE MAIN ENGINES ON AND OFF: one press lights them and they
// stay lit; the next cuts them. (It is the engines' lock, set by one press where it used to take two.) L changes
// that to HOLD SPACE TO BURN, as it was, with its two quick taps to lock; and back. The choice is kept from one
// visit to the next. By touch nothing
// of that: a finger is the engines.
// G IS GENTLE: the engines at a share of their thrust (GENTLE), for flying slowly and low; G again, and they are
// whole. As F is the boost: and the two are never lit together (the boost lit puts gentle out; G with the boost lit
// cuts the boost). A standing ship is never gentle, so that a take-off is always a take-off; nor one that has just
// been put somewhere or begun again. G flies nothing by itself and takes the ship from nothing. BY TOUCH it is a
// button of the row, GENTLE, lit while it is on; a held finger then burns at that share. A tap on it is not a
// finger flying the ship, and a second finger may tap it while the first flies.
// A ship taken from the game's own flight in a world's air (the page's opening, the cruise, a ship left alone) by a
// flying control is taken WITH ITS ENGINES STILL ON, AND GENTLE, as the game was flying it (START_GENTLE): what the
// engines were asked for is eased to the gentle share over HAND_EASE seconds, so that nothing leaps under the hand.
// What cuts a lit engine: Space, the brake, B, C, the autopilot, coming down onto a world, and whatever puts the
// ship somewhere. Not the boost, and not the mouse.
let spaceHold = (() => { try { return localStorage.getItem("pocket-solar-system-space") === "hold"; } catch (e) { return false; } })();
const GENTLE = 0.5, START_GENTLE = true, HAND_EASE = 1;   // gentle: that share of the engines' thrust; whether a ship taken from the game's flight is taken gentle; and over how long (s) its engines come from what the game was asking to what the pilot has
let gentle = false, engAvg = 0, engLit = false, engSeen = -1e9, handT = -1e9, handFrom = 0;   // (handT, handFrom: when the ship was last taken from the game's flight, and the thrust it had then)
const engShare = () => { const to = gentle ? GENTLE : 1, k = (s.t - handT) / HAND_EASE; return k >= 0 && k < 1 ? handFrom + (to - handFrom) * k : to; };   // the share of the engines' thrust a lit engine burns at
const spaceLow = () => spaceGame() && !(s.rising && Math.abs(s.t - s.rising.seen) < 0.25);   // (the game is flying the ship forward, low in a world's air: past the lift it takes off with)
const spaceToggles = () => !spaceHold && !touchy;
const spaceGame = () => !s.on && (s.mode === "auto" || s.mode === "cruise" || s.mode === "away") && FLIES(AW) && s.fair > 0;   // (the game is flying the ship, in a world's air)
function gentleKey(){                                   // G, its cue and its chip
  if (s.on || s.boom || s.mode === "intro") return;
  gentle = !gentle; if (gentle && s.warp) s.warp = false;   // (with the boost lit: the boost is cut)
  dialAt = -1;
}
// What is shown of the engines while the game flies the ship: whether they are lit, from the thrust asked over the
// last three seconds or so, and not changed more than once in two seconds: so that a law that touches its engines
// for a moment does not blink the cue.
function engSee(h){
  if (s.mode === "manual" || s.mode === "intro") { engAvg = Math.max(s.thr, 0); engLit = s.thr > 0.05; engSeen = -1e9; return; }
  engAvg += (clamp(s.thr, 0, 1) - engAvg) * Math.min(1, h / 3);
  const lit = engAvg > (engLit ? 0.02 : 0.06);
  if (lit !== engLit && Math.abs(s.t - engSeen) > 2) { engLit = lit; engSeen = s.t; }
}
// Space, where it turns the engines on and off (shift: with the brake's key). With them off, or in the game's
// keeping, it lights them, and takes the ship as any flying key does; with them on, it cuts them.
function spacePress(shift){
  if (s.keys.back || shift) return;                      // (not with the brake held)
  const game = spaceGame();
  if (s.lock && !game) { s.lock = false; dialAt = -1; return; }
  if (s.cruise) setCruise(false);
  if (game) { gentle = START_GENTLE; handT = s.t; handFrom = clamp(s.thr, 0, 1); }
  s.lock = true; s.touched = true; s.pilot = null; s.held = false; s.land = null; s.arrived = null; s.away = false; s.idle = 0;
  used.fwd++; engTried = true; dialAt = -1;
}
const SPACE_SAYS = () => spaceHold ? "hold SPACE for the engines   \u00b7   press it twice quickly to lock them on   \u00b7   L: on and off instead" : "SPACE turns the engines on and off   \u00b7   L: hold to burn instead";
const SPACE_TIP = () => spaceHold ? "Hold SPACE for the engines; press it twice quickly to lock them on" : "SPACE: the engines, on and off";
function spaceKey(){                                    // L: Space turns them on and off, or is held to burn. Not a flying key: it takes the ship from nothing
  if (touchy) return;
  spaceHold = !spaceHold; try { localStorage.setItem("pocket-solar-system-space", spaceHold ? "hold" : "toggle"); } catch (e) {}
  if (spaceHold) { if (s.lock && !s.keys.fwd) s.lock = false; }   // (held to burn, and nothing is holding it: they stop)
  else if (s.keys.fwd) { s.keys.fwd = false; s.lock = true; }     // (on and off, with the key down: they are on, and stay so when it is let go)
  engChip.title = SPACE_TIP(); dialAt = -1;
  if (s.mode !== "intro" && !s.boom) { cue.textContent = spaceHold ? "SPACE: HOLD TO BURN" : "SPACE: ON AND OFF"; cueUntil = s.t + 3; }
}
function reset(){
  dipHeld = dipAt(LOW + DIP_EYE);                     // (the dip of the low flight the dive ends in: see dipMost)
  const dusk0 = duskAt(dipHeld);
  earthAt = dusk0 - LON0 - EARTH_W * s.t;             // (it begins where it began: over the same land, at the same sunset)
  turnEarth(s.t);
  const p = stationAt(dusk0), fwd = norm(cross(POLE, p)), right = norm(cross(p, fwd));   // (west)
  const nose = spin(fwd, right.map(v => v * 0.50));             // 0.5 rad nose down
  s.pos = p.map(v => v * (PLANET_R + TOP - SEA + 1.6)); s.vel = add(nose.map(v => v * 1.5 * CRUISE), windAt(s.pos), 1);
  s.ax = [right, cross(nose, right), nose]; s.rate = [0, 0, 0];
  s.mode = "intro"; s.pilot = null; s.drive = 1; s.held = false; s.drop = 0.62; s.touched = false; s.thr = 0; s.on = null; s.barrel = null; s.rolled = 0;
  s.hold = null; s.holdA = 0; s.free = false; s.pitched = false; s.arrived = null;
  gentle = false; handT = -1e9; s.warp = false; s.warpCut = null; s.target = null; s.lock = false; s.idle = 0; s.away = false; s.cruise = false; s.stay = false; s.land = null; s.lit = 1; s.parked = 0; s.aloft = 0; s.seenTop = -9; s.boom = null; s.onN = null; s.splash = -9; s.caution = 0; s.mute = Object.keys(s.keys || {}).some(q => s.keys[q]) ? Object.assign({}, s.keys) : null; s.ptr = null; s.stick = null; s.acc = 0; trailLive = 0;   // (mute: the keys that are down as it is put here — held through a wreck, say: they mean nothing until they have been let go. See pilot())
  gravity(s.pos, s.g);
  airNow(); s.v = 1.5 * CRUISE;
  camAx = [right, p, fwd];
  camPos = add(add(s.pos, nose, -0.75), p, 0.3); camYaw = null;
  s.stood = false; s.startT = -1e9; s.rising = null;
  if (START && real !== 2) standHere(); else if (typeof meadowAt === "function") meadowAt(null);               // (the page's beginning now: standing on the grass. Over the stand-in islands, where that place is open sea, the old one)
}
// The beginning: the Earth turned so that the sun stands as high as START says over that place, on its evening
// side; the ship on its ground there, at rest on it, its nose a little north of west, its engines off.
// A page opened by a link that puts the ship somewhere itself (LINKED) shows nothing of anywhere else. From its first
// frame its picture is held back under the veil (see readout), as after a wreck, with the title and what the page is
// waiting for over it: until the link has put the ship there (put notes it), nothing more is owed (placeMore: a link
// that puts it twice — round a planet, then on its ground), and what the ship is then over is built (placeBuilt).
// While it waits for what may never come (a file, a planet's heights; or the link names no place) it waits PLACE_WAIT
// seconds from when the Earth has come and no more — and no fewer than PLACE_FRAMES[0] frames, so that a machine slow
// to draw is not cut short for that — and the page then begins where it always did. Once the ship is put and its
// world's heights are here, building is only work: it waits for that, PLACE_FRAMES[1] frames at the very most.
let placing = LINKED, placed = false, placedFor = 0, placeMore = false, placeFrom = -1, placeTicks = 0;
const PLACE_WAIT = 8, PLACE_FRAMES = [240, 1200];
let stoodAt = -1e9, groundWait = false, begun = false;   // when it was last put there (the page's clock); whether the picture is being held back until the ground round it is built; and whether the page has begun
function startAt(){ return START ? [Math.cos(START.lat) * Math.cos(START.lon), Math.sin(START.lat), Math.cos(START.lat) * Math.sin(START.lon)] : null; }   // the start's place: its direction from the Earth's centre, in the planet's own axes (null for the old beginning)
function standHere(){
  const A = START.lat, L = START.lon;
  let d = [Math.cos(A) * Math.cos(L), Math.sin(A), Math.cos(A) * Math.sin(L)];
  earthAt = -L - EARTH_W * s.t; turnEarth(s.t);       // (any turn will do to ask the ground's height there: it is the planet's own)
  const d0 = outof(planet, d), g0 = standR(planet, d0), dip0 = dipFrom(d0.map(v => v * (g0 + REST + DIP_EYE)), cross(POLE, d0));   // (the dip the sky will draw from its camera there, looking west)
  const h = START.sink * EARTH_W * Math.cos(A) - dip0;   // how high the sun stands there as it begins: `sink` seconds from the horizon it will set behind (it sets more slowly the further from the equator) — which, where the sky draws the world's true edge, lies under the level by the dip
  const e = h + PLANET_R / sun.far, H = Math.acos(clamp(Math.sin(e) / Math.cos(A), -1, 1));   // (seen from the ground, not from the Earth's centre: the sun is near enough for that to be two degrees)
  earthAt = H - L - EARTH_W * s.t; turnEarth(s.t);
  d = outof(planet, d); const g = standR(planet, d);   // (the ground it will stand on: as it is drawn)
  const west = norm(cross(POLE, d)), n0 = cross(d, west), north = dot(n0, POLE) > 0 ? n0 : n0.map(v => -v);
  const nose = norm(add(west.map(v => v * Math.cos(START.turn)), north, Math.sin(START.turn))), right = norm(cross(d, nose));
  s.pos = d.map(v => v * (g + REST)); s.vel = cross(planet.spin, s.pos); s.ax = [right, d.slice(), nose]; s.rate = [0, 0, 0];
  s.mode = "auto"; s.drop = 0; s.on = planet; s.onN = d.slice(); s.lit = 0; s.parked = 1; s.stood = true; s.startT = s.t;   // (on the ground from the first, so that its engines are off from the first)
  gravity(s.pos, s.g); airNow(); s.v = 0;
  camAx = s.ax.map(a => a.slice()); camPos = add(add(s.pos, nose, -0.75), d, 0.3); camYaw = null;
  washHere();
  if (typeof meadowAt === "function") meadowAt(startAt());   // (the sward made rich round the place it stands: the vegetation's, if it is there)
  stoodAt = performance.now(); groundWait = begun;   // (put there again after a wreck: the picture waits, under its fade, for the ground and what grows on it — see readout)
}
// The wash's track, all of it at the place the ship has just been put: so that nothing reads the put as a flight
// from where it was (what grows under it reads its speed off this track).
function washHere(){ const q = into(planet, s.pos); for (let i = 0; i < 8; i++) { wake[i * 4] = q[0]; wake[i * 4 + 1] = q[1]; wake[i * 4 + 2] = q[2]; wake[i * 4 + 3] = 0; wakeAt[i] = s.t; wakeBlow[i] = 0; } }
reset();

function barrelRoll(dir){ if (!s.barrel && s.mode !== "intro") { s.barrel = { dir, t: 0, f: 0 }; s.touched = true; s.pilot = null; s.held = false; } }

// What is asked of the ship this frame: `want`: its engines — [1] the lift engines, 0..1; [2] the main engines,
// 0..1, or the retro boosters, down to −1; `turn`: turning, each −1..1 (nose up, nose right, right wing down).
const want = [0, 0, 0], turn = [0, 0, 0];
// On the ground and on the sea. Under way on its engines it rolls, or skims, with little to hold it back — so the
// main engines alone bring it to flying speed, and its wings lift it off; with them off it brakes to a stop.
// (How fast each slows it, per second: [driving, braking].) Standing or slow, it settles level on its belly.
const LAND_RUB = [0.25, 2.5], SEA_RUB = [0.5, 1.2];
// Landing and crashing. It can be set down on land, or splashed down on the sea, if it comes to the surface slowly
// enough: what counts is its speed INTO the surface, and — as it first touches — its speed altogether. Faster than
// either limit, on anything solid, and it is destroyed, and the page begins again. (The sun cannot be landed on at
// any speed: whatever touches its surface is destroyed.)
const CRASH = { land: [1.0, 3.5], sea: [1.4, 4.5], sun: [0, 0] };   // [into the surface, altogether], units/s
const BOOM_T = [1.30, 1.70];        // an explosion: when the screen starts to fade, and when the page begins again, seconds
// Left alone at the planet — in its air, or standing on it — for this long with no hand on anything, the ship takes
// itself back to the low flight the page opens with (see pilot). Any control takes it back at once.
const AWAY = 25;
// A ship falling at a flying world with no hand on it — stopped dead beside the Earth and let go, say — has not AWAY
// seconds: it is taken after FALL_IDLE, when it is FALL_SOON or less from the top of that world's air and coming at
// it steeply (FALL_STEEP: the sine of its path's slope there; a ship coming in from orbit comes in shallow, and its
// wings have it, as they always had), or, in the air, when it is diving at the ground with seconds to go. Left to
// itself such a ship met the air with its nose across its way and was mostly lost (3 of 8 from 40 up over the Earth).
const FALL_IDLE = 5, FALL_SOON = 15, FALL_STEEP = 0.34;
function fallingAt(){
  const b = refOf(s.pos); if (!FLIES(b)) return false;
  const d = sub(s.pos, b.pos), r = len(d), rv = sub(s.vel, b.vel), sink = -dot(rv, d) / r; if (sink <= 0) return false;
  const top = b.R + AIR_TOP * flyOf(b).air;
  if (r > top) {                                       // above its air: how soon it is there, and how steeply it will come
    const g = b.mu / (r * r), t = (-sink + Math.sqrt(sink * sink + 2 * g * (r - top))) / g; if (t > FALL_SOON) return false;
    const v2 = dot(rv, rv) + 2 * b.mu * (1 / top - 1 / r), c = cross(d, rv);
    return v2 > 0 && 1 - dot(c, c) / (top * top * v2) > FALL_STEEP * FALL_STEEP;
  }
  const over = r - groundR(b, d) - REST;              // in its air: diving at the ground, a few seconds from it, faster than can be landed
  return sink > 0.85 * CRASH.land[0] && over < 4.0 * sink && sink > 0.5 * len(rv);
}
// A ship COASTING AT A WORLD from out in space — taken from its autopilot by a key in mid-flight and left, say: at
// 40 a second there is nothing to be done for it by the time it is in that world's hold. Nothing takes it (it
// warns only: a caution on the readout, no taking over): coastStrikes() says only what is so, for the readout: the
// world its coast as it stands ends on, the seconds till then, and whether the autopilot could still stop it — or
// null. Its coast is the conic it is on about that world (nothing else bends it much in the time that matters); it
// "strikes" if that passes under the world's ground, or low in its air, where at such a speed the wings cannot turn
// it (a survey of 90 coasts at the Earth and Mars: every ship lost had its nearest point under 4.2 up, and of those
// passing 4.6 up or more none was). Only a ship that world does not hold: one in an orbit of it, however low, is
// never this, nor one falling to it from rest (fallingAt's, and the landing caution's). Never a moon too small to
// pull. And only once time is short: no more than COAST_MORE times what the autopilot would want to stop it, and
// COAST_SPARE seconds besides.
const COAST_MORE = 1.5, COAST_SPARE = 10;
function coastStrikes(){
  if (s.mode !== "manual" || s.on || s.boom || s.land || s.fair > 0.004) return null;
  let hit = null;
  for (const b of typeof WORLDS !== "undefined" ? WORLDS : [planet, moon, sun]) {
    if (b.of && !b.mu) continue;
    const d = sub(s.pos, b.pos), rv = sub(s.vel, b.vel), r = len(d), v2 = dot(rv, rv), closing = -dot(d, rv);
    if (closing <= 0 || v2 < 1) continue;              // going away from it; or hardly moving
    const E = 0.5 * v2 - b.mu / r; if (E <= 0) continue;   // held by it
    const c = cross(d, rv), h2 = dot(c, c), near = h2 / (b.mu + Math.sqrt(b.mu * b.mu + 2 * E * h2));   // the nearest its conic comes to that world's centre
    const floor = b === sun ? b.R + b.floor + 0.3 : b.R + (FLIES(b) ? Math.min(6, 0.45 * AIR_TOP * flyOf(b).air) : (b.top || 0) + 0.3);
    if (near > floor) continue;                        // it misses
    const v = Math.sqrt(v2), miss = Math.sqrt(h2) / v, t = Math.max(closing / v - Math.sqrt(Math.max(floor * floor - miss * miss, 0)), 0) / v, stop = v / (2 * 0.7 * RETRO);
    if (t < COAST_MORE * stop + COAST_SPARE && (!hit || t < hit.t)) hit = { b, t, v, can: t > 0.8 * v / (2 * RETRO) };   // (can: the autopilot, sent to it now, can still stop it. Measured with the far drive landed, Enter at k times v / (2 RETRO) seconds from the strike: at Mars saved down to k = 0.6 at 20, 37, 60 and 90 a second and lost at 0.5; at the Earth saved at 0.8 at 37 and 60, lost at 0.6 at 37. So the offer stands down to 0.8: it errs toward offering, and does not promise what fails)
  }
  return hit;
}
// A slow arrival is not a crash. A ship let go of its lift engines a little way up comes straight back down, and
// by the time it is down its fins have begun to put its nose into the fall: under the plain limit (1.0 into the
// ground) a second or two of the lift key, let go, destroyed it — by a key the readout itself offers. So the limit
// goes by how fast it is going altogether as it comes down: under DROP[0] it may come down any way up; from there to
// DROP[1] what it may have into the surface falls to the plain limit, which is the limit for a landing flown at
// speed; and over the second number of each (3.5 on land) it is destroyed however it comes. Nothing fires to save it.
CRASH.hard = CRASH.land; CRASH.wet = CRASH.sea; CRASH.now = [1.0, 3.5]; CRASH.nowSea = [1.4, 4.5];
const DROP = [2.2, 3.2]; CRASH.drop = DROP;
function landingLimits(speed){                      // the limits in force for a ship going this fast over the surface, altogether
  const k = clamp((speed - DROP[0]) / (DROP[1] - DROP[0]), 0, 1);
  CRASH.now[0] = DROP[0] + (CRASH.hard[0] - DROP[0]) * k; CRASH.nowSea[0] = DROP[0] + (CRASH.wet[0] - DROP[0]) * k;
  CRASH.land = CRASH.now; CRASH.sea = CRASH.nowSea;
}
// Thick pack ice holds the ship. Where most of the sea is ice — by the Earth's own picture of it, once that has come
// (/earth-life.js) — the sea is ground: to land on within the land's limits, to stand on, to take off from. It lies
// at the sea's own level, so there is no step at its edge; short of ICE_HOLDS it is water, as everywhere else.
const ICE_HOLDS = 0.8;
// A lake is water too, at whatever height its ground stands: open fresh water (1) is splashed down on, floated on and
// taken off from as the sea is; a frozen lake (2) is ground, as pack ice is. (/earth-life.js says where the lakes it
// draws are, once its pictures have come; until then, and on a planet without them, there are none.)
// What the ship stands on. The Earth's ground is drawn as a mesh with a corner every MESH of a unit and flat between
// the corners; its height function (groundR) is true at the corners and, between them, up to a few hundredths of a
// unit above or below what is drawn — enough, on rough ground, for a resting ship to look sunk in to its belly, or
// to hang over the grass. So where the ship touches the Earth it is the drawn ground it touches: the height at the
// four corners of the mesh's cell it is over, joined as the mesh joins them (two triangles, cut corner to corner as
// quads() cuts them). Only for touching: what flies the ship looks ahead through groundR, which is the same ground
// to within those hundredths and costs a quarter as much. The Moon's ground near the ship is drawn from its own
// function already; the sea is the sea.
const meshCell = (f, x, z) => fineMeshAt(x, z) ? CELL / 2 : CELL;   // the mesh's cell at a place in the maps: a fifth of a unit, or a tenth where the ground is built finer (the small real islands: fineAt, where the build has it)
const st = { real: -1, cell: 0, i: 0, j: 0, a: 0, b: 0, c: 0, d: 0, da: 0, db: 0, dc: 0, dd: 0, ma: 0, mb: 0, mc: 0, md: 0 }, stP = [0, 0, 0];
const cornerH = (x, z) => Math.max(earthLand(onGlobe(planet, x, SEA, z, stP)), 0);   // (as groundR has the Earth's ground, at a place given in the maps)
const cornerD = () => earthLand.was > 0 ? shownD(0.06 + 9 * earthLand.was, earthLand.was) : Math.max(-9, 14 * earthLand.was);   // (how far inland the corner cornerH has just answered for is drawn: as buildGround has the real ground's, and the real sea's)
const cornerAlt = () => Math.fround(earthLand.alt);   // (…and its true height, as buildGround keeps it)
function standR(b, p){                                // p: from the world's centre, in the world's axes (as groundR takes it)
  if (b !== planet || real !== 1) return groundR(b, p);
  inMap(b, into(b, p));
  const cell = meshCell(inMap.f, inMap.x, inMap.z), u = inMap.x / cell, v = inMap.z / cell, i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
  if (st.i !== i || st.j !== j || st.cell !== cell || st.real !== real) {   // (the corners are kept for as long as it is over the same cell: several frames, as a rule)
    st.i = i; st.j = j; st.cell = cell; st.real = real;
    st.a = cornerH(i * cell, j * cell); st.da = cornerD(); st.ma = cornerAlt(); st.b = cornerH((i + 1) * cell, j * cell); st.db = cornerD(); st.mb = cornerAlt(); st.c = cornerH(i * cell, (j + 1) * cell); st.dc = cornerD(); st.mc = cornerAlt(); st.d = cornerH((i + 1) * cell, (j + 1) * cell); st.dd = cornerD(); st.md = cornerAlt();
  }
  const up = shoreUp(fx, fz, st.a, st.b, st.c, st.d, st.da, st.db, st.dc, st.dd, st.ma, st.mb, st.mc, st.md);   // (a coast: the mesh is cut along its shore, and the ship stands on it as cut: see shoreCut)
  if (up !== -1) return b.R + up;
  return b.R + (fx + fz < 1 ? st.a + (st.b - st.a) * fx + (st.c - st.a) * fz : st.d + (st.c - st.d) * (1 - fx) + (st.b - st.d) * (1 - fz));
}
planet.stand = p => standR(planet, p);                // (for tests: how far from the Earth's centre the ship stands, at a place)
const LAKE_HOLDS = 1.5;                               // (units a second across the water)
function lakeAt(d){                                   // d: from the Earth's centre, in the world's axes
  const L = window.earthLife; if (real !== 1 || !L || !L.lake) return 0;
  const q = into(planet, d), l = len(q);
  return L.lake(q[0] / l, q[1] / l, -q[2] / l);
}
function onIce(d){                                    // d: from the Earth's centre, in the world's axes
  const L = window.earthLife; if (real !== 1 || !L || !L.seaIce) return false;
  const q = into(planet, d), l = len(q);
  return L.seaIce(q[0] / l, q[1] / l, -q[2] / l) > ICE_HOLDS;   // (-z: see realUv)
}
// Turn toward an attitude: nose along f, top along u (both unit vectors; u need not be square to f).
function steer(f, u, gain, most){
  const A = s.ax;
  let r = cross(u, f);
  // (the way wanted is straight along the hint for its top, or straight against it: there is no top to hold to, and
  // the ship keeps its own wings where they are)
  if (dot(r, r) < 4e-4) { r = sub(A[0], f.map(v => v * dot(A[0], f))); if (dot(r, r) < 0.01) r = cross(A[1], f); }
  r = norm(r);
  const u2 = cross(f, r);
  let e = add(add(cross(A[2], f), cross(A[1], u2), 1), cross(A[0], r), 1);   // the turn still to make, as a vector (twice it, for a small one)
  // Half a turn from where it is wanted that sum is nothing, every part of it cancelled, and the ship would sit as
  // it was. (It did: sent to the sun from the Moon's sunward side, its nose along its orbit and the sun straight
  // overhead, it flew into the sun sideways.) There the nose is brought round first, and the rest follows.
  if (dot(A[2], f) + dot(A[1], u2) + dot(A[0], r) < -0.95) { const nf = dot(A[2], f); e = nf < -0.9 ? A[0].slice() : nf > 0.9 ? A[2].slice() : norm(cross(A[2], f)); }
  turn[0] = clamp(-dot(e, A[0]) * 0.5 * gain / TURN[0], -most, most);
  turn[1] = clamp(dot(e, A[1]) * 0.5 * gain / TURN[1], -most, most);
  turn[2] = clamp(-dot(e, A[2]) * 0.5 * gain / TURN[2], -most, most);
}
// The one of the other planets whose sphere a place is in, if any (b.hold: as MOON_HOLD is the Moon's).
const planetAt = p => { let at = null; for (const b of PLANETS) if (Math.hypot(p[0] - b.pos[0], p[1] - b.pos[1], p[2] - b.pos[2]) < b.hold && (!at || b.hold < at.hold)) at = b; return at; };   // (the innermost, where one lies in another: a moon's in its planet's)
// The world whose gravity a place is in, if either's (see MOON_HOLD).
const sphereOf = p => planetAt(p) || (Math.hypot(p[0] - moon.pos[0], p[1] - moon.pos[1], p[2] - moon.pos[2]) < MOON_HOLD ? moon : Math.hypot(p[0] - sun.pos[0], p[1] - sun.pos[1], p[2] - sun.pos[2]) < SUN_HOLD ? sun : len(p) < PLANET_HOLD ? planet : null);
// The world the ship is at: the moon, inside the moon's sphere; otherwise the planet.
const refOf = p => planetAt(p) || (Math.hypot(p[0] - moon.pos[0], p[1] - moon.pos[1], p[2] - moon.pos[2]) < MOON_HOLD ? moon : Math.hypot(p[0] - sun.pos[0], p[1] - sun.pos[1], p[2] - sun.pos[2]) < SUN_HOLD ? sun : planet);
// Ask the engines for an acceleration, given in the world's axes: each engine gives what it can of it — the main
// engines what lies along the nose, the retro boosters what lies against it, the lift engines what lies along the top.
// Cruise: asked for (C, or its button), the ship flies itself low over whatever world it is at, following the lie of
// the ground, never touching it, at a calm pace, for as long as it is left — something to leave running and watch.
// It keeps the way it was going. Any flying control, or C again, hands it straight back. It is one thing with the
// load flight (which is cruise along the sunset, until the first touch) and with the ship left alone in the air
// (which is cruise begun by nobody being there). At each world: how high over the ground, and how fast over it.
const CRUISE_AT = { planet: [LOW, 1.9], moon: [0.70, MOON_GREW > 1 ? 1.8 : 1.3], sun: [6.0, 3.5] };   // (at the Earth: well over the speed its wings need, so that handed back it has time in hand)
// From ?at=moon (which begins over the Moon's line of early morning, to show its ground in a low sun) a cruise over
// the Moon keeps to that line: it is turned, gently and for as long as it is left alone, to go round the Moon where
// the sun stands some six degrees up — a circle that is day all the way round. (Any other cruise goes straight on,
// round a great circle, half of which is night.)
const MORNING = /[?&]at=moon\b/.test(location.search) ? 0.10 : 0;   // the sun's height it keeps to, in radians (0: it does not)
let cruiseView = "chase";                            // how it is watched while it cruises: "chase", from behind, or "side", from abeam (V, or its button); kept for the visit
try { if (sessionStorage.getItem("pocket-solar-system-view") === "side") cruiseView = "side"; } catch (e) {}
let leanAt = null, leanRate = 0, leanOut = false, leanBack = 1;   // the chase camera's lean: how the nose stood over the horizon a frame ago; how fast it has lately been swinging up or down (radians a second); whether it has swung right out of the lean and is still swinging; and how much of the lean is back since
let camSwing = -9;                                  // when the camera was last sent round to another place (it goes briskly for a moment)
// (For a watch — the Moon's shadow followed across the Earth, say — the Earth's cruise can be asked for at another
// height over the ground and another speed through the air: setCruise(true, { height, speed }). It is the same
// cruise, and ends the same way.)
let cruiseAsk = null;
const cruiseAt = b => b === planet && cruiseAsk ? cruiseAsk : CRUISE_AT[b.name] || b.cruise;   // (one of the other planets brings its own)
function setCruise(on, ask){
  if (s.mode === "intro" || s.boom) return s.cruise;
  const asked = on && ask && isFinite(ask.height) && isFinite(ask.speed) ? [clamp(ask.height, 0.3, 20), clamp(ask.speed, 1.3, 6)] : null;
  if (on === s.cruise) { if (on && ask !== undefined) cruiseAsk = asked; return s.cruise; }
  cruiseAsk = asked;
  { const by = sphereOf(s.pos); if (on && (!by || (by.of && !by.mu))) return false; }   // (between the worlds there is nothing to cruise over; nor beside a moon too small to pull)
  s.cruise = on; s.cruiseT = s.t; s.cruiseLaw = ""; camSwing = s.t; s.seenTop = -9; s.drive = 1;
  if (on) { s.touched = true; s.pilot = null; s.held = false; s.lock = false; s.barrel = null; s.arrived = null; s.away = false; s.idle = 0; }
  s.hold = null; s.holdA = 0; s.free = false; s.pitched = false;
  return s.cruise;
}
function setView(v){ if (v !== cruiseView) { cruiseView = v; camSwing = s.t; try { sessionStorage.setItem("pocket-solar-system-view", v); } catch (e) {} } }
// A TAKE-OFF THE SHIP MAKES BY ITSELF — where the page begins, put back after a wreck, left alone on the ground or
// afloat, or asked to cruise from standing — BEGINS WITH A LIFT: it rises level on its lift engines alone (the jets
// under its wingtips), its main engines dark and its nose where it was, to RISE over the surface it stood on; hangs
// there RISE_BEAT; and only then goes, by whichever law flies it. (Its main engines used to light as its feet left
// the ground: a run along the ground, with the jets lit for a second.) Asked each frame by those laws, with the
// world it is at, its place from that world's middle and how fast it is rising; begin: it is on the surface now.
// True while it is lifting, and the engines' and the turning commands are then set here. A hand on a flying
// control ends it at once, as it ends the standing: from that height, with nothing lit, the ship comes down
// slower than a landing allows. until, glide: the take-off at the page's beginning hangs until that moment of the
// game's clock, leaning that far forward, so that its lift engines carry it slowly out (see START).
function liftFirst(b, d, r, up, vr, begin, until, glide){
  if (begin) s.rising = { from: s.t, at: 0, seen: s.t };
  if (s.rising && s.t - s.rising.seen > 0.25) s.rising = null;   // (left from a take-off a hand took over: not this one)
  if (!s.rising) return false;
  const h = r - standR(b, d) - REST, lvl = sub(s.ax[2], up.map(v => v * dot(s.ax[2], up)));
  s.rising.seen = s.t;
  if (!s.rising.at && h > RISE - 0.08) s.rising.at = s.t;
  if ((s.rising.at && s.t - s.rising.at > RISE_BEAT && !(s.t < until)) || s.t - s.rising.from > 9 || len(lvl) < 0.2) { s.rising = null; return false; }   // (up, and hung there; or something has kept it from rising, or stood it on end: on with the flight)
  const fore = norm(lvl), lean = s.rising.at && s.t < until ? glide || 0 : 0;
  steer(lean ? norm(add(fore.map(v => v * Math.cos(lean)), up, -Math.sin(lean))) : fore, up, 3.0, 0.6);   // level, whatever slope it stood on (or, hanging until a given moment, leaning a little forward)
  want[0] = 0; want[2] = 0; turn[0] = turn[1] = turn[2] = 0;
  want[1] = clamp((b.mu / (r * r) + 2.2 * (RISE - h) - 1.8 * vr) / LIFT, 0, 1);   // its weight, and what takes it to that height and stills it there
  return true;
}
// Cruise on its engines. Where there is no air (the Moon, the sun), and at the Earth wherever its wings cannot do
// it — out of the air, high, fast, standing on the ground, or in front of ground too steep to climb on wings — the
// ship is flown on a wanted velocity: across the ground at the world's cruising speed (slower in front of rising
// ground), and up or down toward its cruising height no faster than its lift engines can be sure of stopping. Its
// lift engines carry what weight its speed round the world and its wings do not; its main engines and retro
// boosters make and lose the speed; in air its nose is put down the slope it should go, and its wings take it.
// So from orbit it slows, comes down under power, and levels off low. Returns false when, at the Earth, it is low
// and going fast enough for its wings: then the wings' way of doing it (in pilot, below) has it.
function cruisePowered(dt){
  const b = sphereOf(s.pos) || planet, d = sub(s.pos, b.pos), r = len(d), up = d.map(v => v / r);
  const base = b === planet ? windAt(s.pos) : b.spin ? add(b.vel, cross(b.spin, d), 1) : b.vel;   // how the ground under it (and at the Earth its air) is moving
  let rel = sub(s.vel, base); const vr = dot(rel, up); let hz = sub(rel, up.map(v => v * vr)); const hs = len(hz);
  if (b !== sun && liftFirst(b, d, r, up, vr, !!s.on)) return true;   // (asked to cruise from standing or afloat: up first, on the lift engines alone)
  if (MORNING && b === moon && hs > 0.4 && dt > 0) {    // (see MORNING: its way over the ground is turned toward the line of morning, a few degrees a second at the most, and the ship with it)
    const sd = norm(sub(sun.pos, s.pos)), su = dot(up, sd), toSun = norm(sub(sd, up.map(v => v * su))), go = hz.map(v => v / hs);
    let line = cross(up, toSun); if (dot(line, go) < 0) line = line.map(v => -v);
    const wish = norm(add(line, toSun, clamp(3 * (MORNING - Math.asin(clamp(su, -1, 1))), -0.8, 0.8)));
    const a = clamp(Math.atan2(dot(cross(go, wish), up), dot(go, wish)), -0.10 * dt, 0.10 * dt) * sstep(0, 1.2, s.t - s.cruiseT), ca = Math.cos(a), sa = Math.sin(a);
    const round = v => { const k = dot(v, up) * (1 - ca), x = cross(up, v); return [v[0] * ca + x[0] * sa + up[0] * k, v[1] * ca + x[1] * sa + up[1] * k, v[2] * ca + x[2] * sa + up[2] * k]; };
    hz = round(hz); rel = add(hz, up, vr); for (let i = 0; i < 3; i++) s.vel[i] = base[i] + rel[i];
    s.ax = [round(s.ax[0]), round(s.ax[1]), round(s.ax[2])];
  }
  const H = cruiseAt(b)[0], VC = cruiseAt(b)[1], alt = r - b.R, surf = q => (b === sun ? sun.R + sun.floor : groundR(b, q)) - b.R;
  const nose0 = sub(s.ax[2], up.map(v => v * dot(s.ax[2], up)));
  const fwd = hs > 0.4 ? hz.map(v => v / hs) : len(nose0) > 0.1 ? norm(nose0) : norm(cross(up, s.ax[0]));   // the way it is going over the ground (or, nearly still, the way it points)
  let floor = surf(d); const p = [0, 0, 0], V0 = Math.max(VC, FLIES(b) ? 1.15 * stallOf(b, floor + H) : 0), reach = Math.max(hs, V0);
  const under = floor;
  for (let k = 0, tt = 0.08 * (1 + 0.08 * (frames % 4)); k < 15; k++, tt *= 1.32) {   // the ground ahead, out to some seconds' flying (see pilot: many looks, and a memory)
    for (let i = 0; i < 3; i++) p[i] = d[i] + fwd[i] * tt * reach;
    floor = Math.max(floor, surf(p) - 0.03 * tt * reach);
  }
  floor = s.seenTop = Math.max(floor, s.seenTop - 0.45 * (1 / 60), under);
  const gap = floor + H - alt;                        // how far under its height it is (+), or over it (−)
  if (FLIES(b)) {
    const need = stallOf(b, alt);
    if (s.cruiseLaw === "winged") { if (!s.on && s.fair > 0.15 && hs < VC + 2.1 && hs > 0.85 * need && gap < 1.2 && gap > -4.0) return false; }
    else if (!s.on && s.fair > 0.3 && hs > 1.12 * need && hs < VC + 1.0 && gap < 0.5 && gap > -1.2) { s.cruiseLaw = "winged"; return false; }
  }
  s.cruiseLaw = "powered";
  const ease = sstep(0, 1.2, s.t - s.cruiseT), g = b.mu / (r * r), brake = 0.35 * (LIFT - g);
  const vz = gap > 0 ? Math.min(1.2 * gap + 0.15, 1.6) : -Math.min(Math.sqrt(2 * brake * -gap), b === moon ? 1.4 : 2.4, 0.9 * -gap + 0.02);
  const vh = V0 * clamp(1 - 0.6 * (gap - 0.4), 0.3, 1);
  // the weight its lift engines must carry: gravity, less what going round the world takes off it, less (in air) what its wings carry
  const tang = sub(s.vel, b.vel), tu = dot(tang, up), vf = Math.max(dot(rel, s.ax[2]), 0);
  const wing = FLIES(b) && s.fair > 0 ? Math.min(planet.g * s.fair * vf * vf / (WING_V * WING_V), 2.6 * planet.g) : 0;
  const carry = Math.max(g - (dot(tang, tang) - tu * tu) / r - wing, 0);
  const acc = add(sub(fwd.map(v => v * vh), hz).map(v => v * 1.1), up, carry + 2.2 * (vz - vr));
  const airy0 = FLIES(b) ? airy(s.fair) : 0, slope = Math.asin(clamp(vz / Math.max(hs, 1), -0.45, 0.5)) * airy0;   // (in air, nose down the slope: its wings take it down; with no air, level, and its engines and the world's pull do it)
  steer(norm(add(fwd, up, Math.tan(slope))), up, 3.0 * ease, 0.6);
  thrustFor(acc); want[1] *= ease; want[2] *= ease;
  return true;
}
// LANDING (B). Pressed once, low over a world the ship can stand on, it is SET DOWN where it is: stilled against the
// ground under it, held level, its lift engines carrying what its wings do not, and let down — slower as the
// ground comes up, and all but stopped at the touch. (The only ways down had been to let everything go — from a
// hover on the lift key that is a drop: 1.8 a second into the Earth's ground — or to fly it on.) From FAST low
// flight it brakes first, keeping its height over whatever is ahead, and then comes down. It is flown for the
// pilot as the cruise is, and like the cruise it gives the ship back to any flying control at once: a key or a
// touch PRESSED after B (one that was already down when B was pressed means nothing until it is let go and
// pressed again: B is pressed with the lift key still held, from a hover). Higher than LAND_LOW over the ground,
// out of the air, at the sun, or beside something too small to stand on, B declines, and says why.
// A landing keeps the WORLD it was begun over. (It took it each frame from the world whose air the ship is in;
// braking over rising ground on a small world it can climb out of the top of that air, and its "down" was then
// the Earth's: it rolled over and flew off.) And a ship that B has set down is LEFT STANDING until a control is
// touched, as one stood somewhere to watch is: it is not taken and flown on for being left alone, as a ship left
// in the air is; nor is a landing "left alone" while it lasts.
const LAND_LOW = 4, LAND_SLOW = 1.5;                 // B acts anywhere in a flying world's air. Under LAND_LOW over the ground (units) it sets the ship down as it is: the cruise, the lift key's hover at 2.5, low flight; from higher it comes down first. Under LAND_SLOW against the ground (units/s) it is a hover or a drift, which B simply lets down; faster than that B brakes first. (The wings carry the ship from 1.2 at the Earth's sea level.)
const LAND_KEYS = ["fwd", "back", "up", "pu", "pd", "rl", "rr", "yl", "yr", "match"], LAND_SHOW = 0.93;   // the keys that fly the ship: with one of them down, B is not offered. And how high its chip comes on: under that share of the air's top (it goes off only where B stops acting, at the top itself, so that a ship near the top does not blink it)
const LAND_DOWN = 2.5, LAND_FALL = 6, LAND_DIVE = 0.5;   // from higher than LAND_LOW: the height over the highest ground ahead that it comes down to (the lift key's hover), the fastest it comes down (units/s), and the steepest it noses down to do it with way on (the slope of the dive)
const LAND_RATE = 0.6, LAND_LAST = 0.05, LAND_KEEP = 0.9, LAND_BESIDE = 6;   // how fast it comes down (units/s, and that share of its height a second once under a unit), and at the least; the least height it brakes at; how near a thing too small to stand on B says so
function landNow(w){                                    // the world it is over, how high over what it would stand on, and how fast against that ground
  const b = w || AW, d = b === planet ? s.pos : sub(s.pos, b.pos), r = len(d), up = d.map(v => v / r);
  const base = b === planet ? windAt(s.pos) : b.spin ? add(b.vel, cross(b.spin, d), 1) : b.vel, rel = sub(s.vel, base);
  return { b, d, r, up, rel, h: r - standR(b, d) - REST, v: len(rel) };
}
function landBar(){                                   // why B cannot set the ship down here: a line, or "" where it can
  for (const o of WORLDS) if ((station(o) || o.ghost) && len(sub(s.pos, o.pos)) < o.R + LAND_BESIDE) return touchy ? "TOO SMALL TO LAND ON" : "TOO SMALL TO LAND ON\nX  HOLDS YOU BESIDE IT";
  const at = sphereOf(s.pos);
  if (!at) return "NO WORLD HERE TO LAND ON";
  if (at === sun) return "THE SUN IS NOT FOR LANDING ON";
  if (!FLIES(at)) return "NOTHING TO LAND ON HERE";
  if (at !== AW || refOf(s.pos) !== AW || !(s.fair > 0)) return (touchy ? "LAND IS FOR A WORLD'S AIR" : "B  LANDS FROM A WORLD'S AIR") + "\nFLY DOWN INTO IT FIRST";
  return "";
}
function landKey(){
  if (s.mode === "intro" || s.boom || s.on || s.land) return "";
  let says = s.pilot ? "THE AUTOPILOT IS FLYING\nTAKE THE SHIP BACK FIRST" : landBar();
  if (says) { cue.textContent = says; cueUntil = s.t + 4; return says; }
  if (s.cruise) setCruise(false);                    // (B takes the ship, as a flying key does: from the cruise, from the hand's drive, from the engines' lock)
  s.warp = false; s.lock = false; s.pilot = null; s.held = false; s.arrived = null; s.stay = false; s.touched = true; s.idle = 0; s.away = false;
  s.land = { down: Object.assign({}, s.keys), ptr: s.ptr, stick: s.stick, h0: landNow().h > LAND_LOW ? LAND_DOWN : landNow().h, high: landNow().h > LAND_LOW, coming: false, dive: false, b: AW, braking: false }; dialAt = -1;
  return "landing";
}
function landFly(dt){
  const L = s.land, q = landNow(L.b), b = q.b, up = q.up, vr = dot(q.rel, up), hz = sub(q.rel, up.map(v => v * vr)), hs = len(hz), g = b.mu / (q.r * q.r);
  L.braking = hs > (L.braking ? 0.7 : 1) * LAND_SLOW;   // (fast: it brakes first; and it does not go back to braking for a breath of way)
  const nose0 = sub(s.ax[2], up.map(v => v * dot(s.ax[2], up))), lvl = len(nose0) > 0.1 ? norm(nose0) : norm(cross(up, s.ax[0]));
  // Its nose — or its tail, whichever is nearer — along the way it is going, for as long as it has way on: its
  // main engines and its retro boosters are what take that off. Nearly still, it points as it pointed.
  const way = hs > 0.25 ? hz.map(v => v * (dot(hz, lvl) < 0 ? -1 : 1) / hs) : lvl;
  // Begun high (L.high), it has height to lose first, and loses it as fast as its lift engines can stop again by
  // the height it is coming down to (fall: units/s, with x units still to lose), LAND_FALL at the most.
  const fall = x => Math.min(LAND_FALL, Math.sqrt(2 * 0.7 * Math.max(LIFT * handAt(s.pos) - g, 0.15) * Math.max(x, 0)));
  let vz, over = 0;
  if (L.braking) {                                    // level, at the height it had (LAND_KEEP at the least) over the highest ground it will cross before it has stopped
    const alt = q.r - b.R, go = hz.map(v => v / hs), p = [0, 0, 0]; let floor = standR(b, q.d) + REST - b.R;
    for (let k = 0, tt = 0.1; k < 14; k++, tt *= 1.32) { for (let i = 0; i < 3; i++) p[i] = q.d[i] + go[i] * tt * hs; floor = Math.max(floor, groundR(b, p) - b.R); }
    const keep = Math.max(L.h0, LAND_KEEP); over = alt - floor - keep;
    vz = clamp(1.5 * (floor + keep - alt), -Math.max(0.6, L.high ? fall(over) : 0), 1.6);
  } else { over = q.h - L.h0; vz = -Math.max(clamp(LAND_RATE * q.h, LAND_LAST, LAND_RATE), L.high ? fall(over) : 0); }   // down, slower as the ground comes up, and all but stopped at the touch
  // the weight its lift engines must carry: gravity, less what going round the world takes off it, less (in air) what its wings carry
  const tang = b === planet ? s.vel : sub(s.vel, b.vel), tu = dot(tang, up), vf = Math.max(dot(q.rel, s.ax[2]), 0);
  const wing = s.fair > 0 ? Math.min(planet.g * s.fair * vf * vf / (WING_V * WING_V), 2.6 * planet.g) : 0;
  const carry = Math.max(g - (dot(tang, tang) - tu * tu) / q.r - wing, 0);
  L.coming = !!L.high && over > 0.3;
  // Coming down with way on, in air, it goes where it points: so it points its nose down the way it means to go
  // (no steeper than LAND_DIVE), its retro boosters still slowing it, and levels as the height runs out.
  const dive = L.coming && L.braking && hs > (L.dive ? 1 : 2) && s.fair > 0.01 && dot(hz, way) > 0 ? clamp(-vz / hs, 0, LAND_DIVE) : 0;   // (with way on, its wings are carrying it. With little, it is quicker to stop and fall level)
  L.dive = dive > 0;
  if (dive > 0) {
    steer(norm(add(way, up, -dive)), up, 3.0, 0.6);
    want[2] = clamp(-1.1 * dot(hz, s.ax[2]) / (RETRO * s.drive), -1, 0); want[1] = clamp((carry + 2.2 * (vz - vr)) / LIFT, 0, 1);
  } else if (L.coming && s.fair <= 0.01 && (hs > LAND_SLOW || vr > 0.5)) {   // above the air to speak of, with way on or still rising: its nose (or its tail) along ALL its way, so that what slows it takes its rising off too (a ship going faster than a small world can hold rises out of its air as it slows)
    const e = add(hz, up, Math.max(vr, 0)), el = len(e), f = e.map(v => v * (dot(e, s.ax[2]) < 0 ? -1 : 1) / el);
    steer(f, up, 3.0, 0.6);
    thrustFor(add(e.map(v => -1.1 * v), up, carry + 2.2 * (vz - vr)));
  } else {
    steer(way, up, 3.0, 0.6);
    thrustFor(add(hz.map(v => -(L.coming ? 3 : 1.1) * v), up, carry + 2.2 * (vz - vr)));   // (coming down, what way it has left is taken off smartly: with way on, its wings turn its fall into more)
  }
  want[1] = clamp(want[1] / handAt(s.pos), 0, 1);     // (it is flown in the pilot's keeping, where the lift engines push as a hand's do: see handAt)
}
function thrustFor(a){
  const A = s.ax, z = dot(a, A[2]);
  want[1] = clamp(dot(a, A[1]) / LIFT, 0, 1); want[2] = clamp(z / ((z > 0 ? MAIN : RETRO) * s.drive), -1, 1);   // (s.drive: 1, but on the autopilot's deep-space drive)
}
// The autopilot: fly to a world and go into orbit round it. It works on one thing, the ship's velocity as that
// world sees it. Far off that should be toward the world, and as fast as still leaves room to slow: so at first the
// ship turns its nose to the world and burns its main engines, and from about half way it slows on the retro
// boosters at its nose, without turning round. Coming near, the velocity wanted swings round from "toward it" to
// "round it": the ship is let fall less and less and carried across more and more, until at the orbit's height
// (ORBIT_UP over the world's surface: clear of its ground and, at the Earth, of its air) it is going round at just
// the speed that holds a circle there. Then its engines stop, the autopilot lets go, and it is in orbit: nothing
// holds it there but its speed. It goes round the way it was already going round, if it was; if not, the way the
// world itself turns (eastward, at the Earth). On the way it keeps clear of whatever lies between: it climbs out of
// the planet's air before it makes speed, and goes round the planet or the moon rather than through.
const ORBIT_UP = b => b === planet ? 34 : b === sun ? 40 : b.up || 14;   // (b.up: one of the other planets says its own)
const CLEAR = o => o === planet ? 18 : o === sun ? 14 : o.clear || 5;   // how far over a world's surface the autopilot keeps, leaving it or going by
const PASS_SUN = 80;                // …and how far over the sun's, going by it on the way to something else: out of its heat
const standoff = b => b.R + ORBIT_UP(b);
const MOON_FALL = -planet.mu / (moon.far * moon.far * moon.far);   // the moon falls round the planet: its acceleration, per unit of its place
// A moon of one of the other planets (b.of) is not run down: it goes round its planet faster than a ship beside
// that planet can chase it. The autopilot goes instead to a place on the moon's track ahead of it — the first, going
// round, that the ship can reach before the moon comes near — and waits there. Close in to the planet (Phobos) the
// place turns with the planet, so that the ship waiting at it is at rest over the planet's ground, on its lift
// engines: taken back by a key there and left, it comes down as any ship let go over that ground does (at rest
// beside a planet that turns under it, it was lost more often than not). (That is for a moon that goes round faster than
// its planet turns, as Phobos does: the moon gains on the place at n − w, which is divided by below. A moon far out
// — Deimos — has a place that does not turn: w is 0.) As the moon comes up behind, the place
// sets off along the track ahead of it, gathering speed at MEET_PUSH, so that the moon catches it up just as it
// reaches the moon's own speed: the ship, keeping to the place, is then beside the moon and going with it, and the
// moon itself is what it is flown to from there. The place is not on the moon's track but under it, the planet's
// side, by a little more than the distance the ship keeps from the moon: the moon comes in over the ship. The worlds are
// on fixed tracks, so all of this is known ahead.
// (The place is no world: nothing shows it, nothing can be locked on to it, and the readout speaks of the moon
// throughout.)
const MEET_PUSH = 0.2;              // how hard the place gathers speed, units/s² — what the ship has to find, of the 0.9 its main engines give
const meetAt = { name: "", pos: [0, 0, 0], vel: [0, 0, 0], acc: [0, 0, 0], mu: 0, R: 0, up: 0.3, of: null };   // (up: how near the place the ship is brought)
function meet(b){
  const m = b.of, rel = sub(b.pos, m.pos), a = len(rel), n = len(sub(b.vel, m.vel)) / a, me = sub(s.pos, m.pos);
  let M = s.meet && s.meet.b === b ? s.meet : null;
  const to = sub(b.pos, s.pos), off = len(to), under = !b.ghost && a < 2.6 * m.R && off >= 1.8 && dot(to, rel) / (off * a) >= 0.8;   // (under: a solid moon, close over its planet, within about 35 degrees of straight over the ship)
  if (off < 6 && ((M && M.met) || (!(M && M.run) && !under && len(sub(s.vel, b.vel)) < 1.5))) { if (!M || !M.met) s.meet = { b, met: true }; return b; }   // beside it and going with it: the moon itself (but not while the place is still gathering speed ahead of it: the moon is then still coming up behind at more than the ship could get out of the way of)
  // (Not from under it. There the way to the moon is straight up from the planet, against a pull the lift engines
  // have to carry, and the ship ran on past where it meant to stop and into the moon's ground: a ship in Mars's
  // parking orbit has Phobos pass 5.5 over it. From under it the ship goes to a place on the track, as from
  // anywhere, and the moon comes in over it. A moon far out from its planet is not so: the pull there is slight;
  // and a thing that is not solid has no ground to run into.)
  if (M && M.met) M = null;                           // (it was, and is no longer: begun again)
  // where the place is, and how it is going: `w`, how fast it turns with the planet till it sets off (rad/s); `lead`,
  // how far behind it round the track the moon is when it sets off; `push`, how fast it then gathers speed (rad/s²)
  const o = meetAt, A = a - standoff(b) - 0.5, at = (M, t) => {   // (A: the place is not on the moon's track but under it, nearer the planet by half a unit more than the ship keeps from the moon: so the moon comes in over the ship, never through where it waits — and the ship then has only to climb to it, which by a planet its lift engines do; it has no engine that pushes it down)
    const u = M.run ? t - M.tc : 0, rate = M.w + M.push * u, ang = M.f + M.w * (t - M.t0) + 0.5 * M.push * u * u, c = Math.cos(ang), sn = Math.sin(ang);
    for (let i = 0; i < 3; i++) { const out = c * M.x[i] + sn * M.y[i], on = c * M.y[i] - sn * M.x[i]; o.pos[i] = m.pos[i] + A * out; o.vel[i] = m.vel[i] + A * rate * on; o.acc[i] = (m.acc ? m.acc[i] : 0) - A * rate * rate * out + (M.run ? A * M.push * on : 0); }   // (m.acc: the Earth has none: everything here is as the Earth sees it)
    return o; };
  if (M && !M.run && s.t >= M.tc) { at(M, s.t); if (len(sub(s.pos, o.pos)) < 2.5 && len(sub(s.vel, o.vel)) < 0.6) M.run = true; else M = null; }   // the moon is `lead` behind the place: it sets off — or the ship is not there and at rest yet, and another place is chosen
  if (M && M.run && s.t - M.tc >= 2 * M.lead / (n - M.w)) {   // caught up: the place is the moon — or the ship did not keep up with it, and it is begun again
    if (len(sub(b.pos, s.pos)) < 3 && len(sub(s.vel, b.vel)) < 1.2) { s.meet = { b, met: true }; return b; }
    M = null;
  }
  if (!M) {
    const x = rel.map(q => q / a), y = norm(sub(b.vel, m.vel)), w = a < 2.6 * m.R ? dot(cross(m.spin, x), y) : 0, lead = a * (n - w) * (n - w) / (2 * MEET_PUSH), push = (n - w) * (n - w) / (2 * lead), place = g => add(x.map(q => q * a * Math.cos(g)), y, a * Math.sin(g));
    let f = 0;
    // (b.rounds: the space station's place may be looked for a second time round its track. It comes round every
    // minute and a half, and a ship half the Earth away cannot be waiting ahead of its next passing: it waits for the
    // one after.)
    for (let k = 2; k <= 36 * (b.rounds || 1) - 1 && !f; k++) { const g = k * 0.1745, p = place(g), far = Math.max(len(sub(p, me)), Math.acos(clamp(dot(p, me) / (a * len(me)), -1, 1)) * a), slow = Math.min(far, 2 * a); if ((g - lead) / (n - w) >= slow / 2.4 + 2 * Math.sqrt((far - slow) / 0.6) + 16) f = g; }   // (far: the way there, which goes round the planet if the planet is between; and how long it takes: slowly beside the planet, and across open space as the autopilot does, gathering speed and shedding it)
    M = s.meet = f ? { b, x, y, w, lead, push, f, t0: s.t, tc: s.t + (f - lead) / (n - w), run: false } : { b, x, y, w, lead, push, f: 3.14159, t0: s.t, tc: s.t + 1 + Math.min(len(me) / 60, 20), run: false };   // (too far off to say which: toward the far side of its track for now, and chosen again soon)
  }
  return at(M, s.t);
}
function flyTo(dt){
  const b = s.pilot.of ? meet(s.pilot) : s.pilot, toC = sub(b.pos, s.pos), D = len(toC), dir = toC.map(v => v / D), gap = D - standoff(b);
  const flown = s.mode === "pilot";                    // (the autopilot itself: not cruise's own use of this function, which has no deep-space drive)
  let aim = gap >= 0 ? dir : dir.map(v => -v), most = flown && s.drive > 1 ? FAR_MOST : 60;
  const with_ = s.meet && s.meet.run ? s.pilot : null;   // (a moon the ship is being brought alongside: not a thing in its way)
  for (const o of WORLDS) {
    if (o === b || o === with_ || o.ghost) continue;   // (o.ghost: a thing that is not solid — the space station: nothing steers round it)
    const oc = sub(o.pos, s.pos), od = len(oc), least = o.R + CLEAR(o), out = oc.map(v => -v / od);
    const clear = od < 1.2 * standoff(o) ? Math.max(least, Math.min(od, standoff(o)) / 1.12) : least;   // (leaving a world it is in orbit round, or low over: its way is not bent down under where it is)
    if (od < clear) {                                 // inside what is to be kept clear of: out of it first, and only then along
      const along = sub(aim, out.map(v => v * dot(aim, out)));
      aim = norm(add(out, along, 0.6));
      if (o === planet) most = 7;
    } else {
      const way = o.ball && !o.of ? (gap >= 0 ? dir : dir.map(v => -v)) : aim;   // (one of the other planets is in the way only where it lies on the straight way to where the ship is going: not on a way already bent round something else, which may point anywhere)
      // (A planet's small moon is in the way wherever the way as it now stands goes by it: a way bent up round the
      // planet, to get out from over it, is bent straight at a moon that is overhead.)
      const far = dot(oc, way);
      if (far <= 0 || far >= D) continue;
      const miss = Math.sqrt(Math.max(od * od - far * far, 0)), wide = o === sun && od >= 1.2 * standoff(o) && dot(sub(s.vel, o.vel), oc) > od ? o.R + PASS_SUN : clear;   // (the sun, come toward on the way to something beyond it — at more than 1 a second: so, never by a ship that is leaving it — is given a wider berth)
      if (miss > wide * 1.1) continue;
      let side = sub(way.map(v => v * far), oc);      // from its centre to where the way passes nearest it
      side = len(side) > 1e-3 ? norm(side) : norm(cross(aim, [0.3, 0.9, 0.1]));
      aim = norm(add(aim.map(v => v * far), side, wide * 1.15 - miss));
    }
  }
  const fall = b === moon ? moon.pos.map(v => v * MOON_FALL) : b.acc || [0, 0, 0], pull = sub(s.g, fall);   // the world's pull on the ship, as the world sees it
  // Close to a world its pull is more than the main engines or the retro boosters can answer: there the ship flies
  // level over it, belly to it, and climbs, brakes and holds on its lift engines. Far out it flies nose to its way,
  // on the main engines and the retro boosters.
  const at = refOf(s.pos), ad = sub(s.pos, at.pos), ar = len(ad), away = ad.map(v => v / ar), near = ar < 2.6 * at.R;
  const hard = at.mu / ((at.R + 6) * (at.R + 6));
  const brake = 0.7 * (near && at === b ? Math.min(RETRO * 2, LIFT - hard) : RETRO - Math.min(len(pull), 0.5 * RETRO));   // what it counts on to stop with
  // The deep-space drive. While the autopilot flies the ship far from every world — further than FAR_HOLD from the
  // Earth's centre, outside the Moon's hold and every planet's — and still further from the world it is going to
  // than that world's zone reaches (its hold; the sun's and the Earth's: FAR_HOLD), the main engines and the retro
  // boosters give FAR_DRIVE times their push. It comes on and goes off over a second. It belongs to where the ship
  // is, not to where it set out from or is bound: sent somewhere else in mid-flight, it has what it had. The speed
  // it may make counts on that push for the way outside the zone, and on what it has always had inside it — where
  // everything is as it always was. (A flight on which the drive never comes on — any between the Earth and the
  // Moon — is flown, to the digit, as it always was.)
  const zone = (b.hold || (b === moon ? FAR_HOLD + moon.far : FAR_HOLD)) - standoff(b) + 1 * Math.max(dot(sub(s.vel, b.vel), dir), 0);   // (the Moon's zone is all of the Earth's, as the Moon sees it: the drive is gone wherever the Earth's begins. And a second's flying more, at the speed it is closing: so that the drive has gone by the time it is there)
  if (flown) { const open = len(sub(s.pos, planet.pos)) > FAR_HOLD && len(sub(s.pos, moon.pos)) > MOON_HOLD && PLANETS.every(w => len(sub(s.pos, w.pos)) > w.hold) && gap > zone,   // (by distance alone: outside the Earth's, the moon's, and every other planet's hold — the sun's is the target's zone, or nothing. The moon's own: a moon whose hold reaches further out than FAR_HOLD has that hold kept clear of the drive on its far side too)
     to = open ? FAR_DRIVE : 1, by = (FAR_DRIVE - 1) * (dt || STEP); s.drive += clamp(to - s.drive, -by, by); } else s.drive = 1;
  const room = Math.abs(gap), speed = Math.min(most, flown && s.drive > 1 && room > zone ? Math.sqrt(2 * brake * Math.max(zone - 0.2, 0) + 2 * (brake + 0.7 * RETRO * (s.drive - 1)) * (room - zone)) : Math.sqrt(2 * brake * Math.max(room - 0.2, 0)), 0.8 * room, flown && s.drive > 1 && FAR_TURN > 0 ? (() => { const r = sub(s.vel, b.vel), a = dot(r, aim), off = Math.hypot(r[0] - aim[0] * a, r[1] - aim[1] * a, r[2] - aim[2] * a), cap = FAR_TURN * RETRO * s.drive * room / Math.max(off, 1); return cap / Math.max(Math.min(s.drive - 1, 1), 1e-3); })() : 1e9);   // (with the drive at 1 this is, to the digit, what it always was. The last of them: the turn guard, FAR_TURN — eased in and out with the drive itself)
  const rel = sub(s.vel, b.vel), out = dir.map(v => -v), fallIn = dot(rel, out);
  let round = sub(rel, out.map(v => v * fallIn)), going = len(round);
  const went = going;                                 // (how fast it is going round the world, as it is: `going` is made up below when that is next to nothing)
  if (going < 0.5) { round = cross(b.spin && len(b.spin) > 0 ? b.spin : POLE.map(v => -v), out); going = len(round); if (going < 1e-6) { round = cross(out, [0.3, 0.9, 0.1]); going = len(round); } }
  const here = standoff(b), vc = Math.sqrt(b.mu / Math.max(D, 0.6 * here)), swing = 1 - sstep(0.06 * here, 0.55 * here, gap), vt = vc * swing * (b === planet ? sstep(5.5, 11, D - b.R) : 1);   // (from low in the Earth's air it climbs clear of the ground before it goes round: nothing there stands higher than 5.6)
  const dv = [0, 1, 2].map(i => b.vel[i] + aim[i] * speed + round[i] / going * vt - s.vel[i]);
  if (at !== b && near) {
    // By a world it is leaving or passing, it is never asked to sink toward it faster than its lift engines can stop
    // above the height it keeps clear of there — whatever its way to the other world would have of it.
    const keep = at.R + CLEAR(at), ga = at.mu / (ar * ar), most = -Math.sqrt(2 * 0.6 * Math.max(LIFT - ga, 0.2) * Math.max(ar - keep, 0));
    const asked = dot(dv, away) + dot(sub(s.vel, at.vel), away);
    if (asked < most) for (let i = 0; i < 3; i++) dv[i] += away[i] * (most - asked);
  }
  // Its way to the world it is sent to may be clear and the way it is GOING not. Sent elsewhere in mid-flight it is
  // still falling at 40 toward where it was bound, and turning for the new world swept its path across the old one:
  // it flew into the Earth so. So the path that what is asked would give it is looked at, as each other world sees
  // it: the turn from the way it is going to the way wanted, at the push it has, and straight on after. If that
  // path comes inside what is kept clear round a world, it is asked instead to pass beside that world, on the side
  // its path is on now; and if the way it is going now runs into it, no more speed toward it is asked than the retro
  // boosters can shed short of it.
  {
    const others = typeof WORLDS !== "undefined" ? WORLDS : [planet, moon, sun], clearOf = typeof CLEAR === "function" ? CLEAR : o => o === planet ? 18 : o === sun ? 14 : 5;
    for (const o of others) {
      if (o === b || o === with_ || (o === at && near) || o.ghost) continue;
      const oc = sub(o.pos, s.pos), od = len(oc), keep = 1.15 * (o.R + clearOf(o));
      if (od < keep * 1.02) continue;                 // (inside it: seen to above)
      const rv = sub(s.vel, o.vel), w = [0, 1, 2].map(i => rv[i] + dv[i]), wv = len(w), v = len(rv);
      if (wv < 1 && v < 1) continue;
      const T = len(dv) / (0.7 * MAIN) + 2;           // how long the turn takes
      let least = 1e9, px = 0, py = 0, pz = 0;        // the nearest that path comes to its centre
      for (let k = 1; k <= 16; k++) { const q = T * k / 16, h = 0.5 * q * q / T; px = rv[0] * q + dv[0] * h; py = rv[1] * q + dv[1] * h; pz = rv[2] * q + dv[2] * h; const e = Math.hypot(px - oc[0], py - oc[1], pz - oc[2]); if (e < least) least = e; }
      if (wv > 1e-3) { const ex = oc[0] - px, ey = oc[1] - py, ez = oc[2] - pz, along = (ex * w[0] + ey * w[1] + ez * w[2]) / wv; if (along > 0 && along < D) least = Math.min(least, Math.sqrt(Math.max(ex * ex + ey * ey + ez * ez - along * along, 0))); }   // (no further on than the world it is bound for: what lies beyond that is not in its way)
      if (least >= keep) continue;
      const to = oc.map(q => q / od), vd = v > 0.5 ? rv.map(q => q / v) : w.map(q => q / wv), cap = Math.asin(keep / od), av = Math.acos(clamp(dot(to, vd), -1, 1));
      let side = sub(vd, to.map(q => q * dot(vd, to)));   // the side its path is on now
      if (len(side) < 1e-3) side = sub(w, to.map(q => q * dot(w, to)));
      if (len(side) < 1e-3) side = cross(to, [0.3, 0.9, 0.1]);
      side = norm(side);
      const beside = Math.min(cap * 1.08 + 0.01, 1.5), d = add(to.map(q => q * Math.cos(beside)), side, Math.sin(beside)), ask = d.map(q => q * Math.max(wv, 1));
      if (av < cap) { const most = Math.sqrt(2 * 0.6 * RETRO * Math.max(od - keep, 0)), closing = dot(ask, to); if (closing > most) for (let i = 0; i < 3; i++) ask[i] -= to[i] * (closing - most); }
      for (let i = 0; i < 3; i++) dv[i] = ask[i] - rv[i];
      aim = len(ask) > 0.5 ? norm(ask) : d;
    }
  }
  const n = len(dv);
  // the change wanted; the world's pull answered — but for the share of it that going round takes up
  const push = [0, 1, 2].map(i => dv[i] * 2.0 - pull[i] - out[i] * vt * vt / D);
  s.held = false;
  if (b === s.pilot && room < (b.mu ? Math.min(1.5, 0.5 * here) : 0.25) && Math.abs(fallIn) < Math.min(0.15, 0.06 * here) && Math.abs(went - vc) < Math.min(0.1, 0.1 * here) && s.fair < 0.004) {   // in orbit: engines off, and the ship is the visitor's again
    if (!b.mu) {                                      // (by a world with no pull there is no orbit to be in: the last of its speed beside it, under a tenth of a unit a second, is taken off while its engines run down, and it is handed back at rest)
      const M = s.meet && s.meet.b === b ? s.meet : (s.meet = { b, met: true });
      if (!M.dock) M.dock = s.t;
      for (let i = 0; i < 3; i++) s.vel[i] = b.vel[i];
      want[0] = want[1] = want[2] = 0; turn[0] = turn[1] = turn[2] = 0;
      if (s.t - M.dock < 4 && dot(s.ax[2], dir) < 0.97) { steer(dir, away, 2.5, 0.8); return; }   // (and its nose is brought round to the moon it has come to: four seconds at the most)
      if (s.t - M.dock < 1.5) return;
    }
    s.pilot = null; s.arrived = { b, t: s.t }; want[0] = want[1] = want[2] = 0; turn[0] = turn[1] = turn[2] = 0; return;
  }
  if (!near) {
    // Under way: the nose keeps to the way it is going, and leans from it to put the engines' push where it is
    // wanted — toward the push while the main engines burn, away from it while the retro boosters do.
    const par = dot(push, aim), perp = sub(push, aim.map(v => v * par)), lean = par / (par * par + 0.09), most = 1.2 / Math.max(len(perp) * Math.abs(lean), 1.2);
    steer(norm(add(aim, perp, lean * most)), away, 3.0, 1);
  } else {                                            // by a world: level over it, top away from it, nose (or tail) to whatever is wanted across it
    const flat = sub(push, away.map(v => v * dot(push, away))), fl = len(flat);
    let nose = sub(s.ax[2], away.map(v => v * dot(s.ax[2], away)));
    const east = b === meetAt && s.meet && s.meet.w && at === s.pilot.of ? norm(cross(s.pilot.of.spin, away)) : null;   // (waiting for a moon, at rest over its planet's ground, and setting off ahead of it: nose the way the planet turns, and never more than a quarter turn from it. Taken back by a key there and left, the ship falls and is carried that way over the ground as it falls: nose to that it comes down whole, tail to it it is lost)
    if (fl > 0.06 && len(nose) > 0.1) nose = flat.map(v => v * Math.sign(dot(flat, east || nose) || 1));
    else if (east) nose = east;
    steer(len(nose) > 0.1 ? norm(nose) : s.ax[0], away, 2.5, 0.8);
  }
  thrustFor(push);
}

// How far it is banked: the angle its right wing is down from level, over the world it is at.
// What the lift engines must add, under a hand, to carry a ship that is low over a flying world and too slow for
// its wings (0 to 1 of their push): its weight, less the share its wings already bear at the speed it has; what
// keeps it at the height a take-off rises to; nothing once it is banked well over, or more than a ship's length
// or so above that height. carryLift.done: it has flying speed, or is above that — there is nothing left to carry.
function carryLift(){
  carryLift.done = true;
  if (s.on || !FLIES(AW) || AW === sun || refOf(s.pos) !== AW) return 0;
  const d0 = AW === planet ? s.pos : sub(s.pos, AW.pos), r = len(d0), up = d0.map(v => v / r), vr = dot(AW === planet ? s.vel : sub(s.vel, AW.vel), up), h = r - standR(AW, d0) - REST;
  const q = clamp(dot(sub(s.vel, windAt(s.pos)), s.ax[2]) / stallAt(s.falt), 0, 1);
  carryLift.done = q >= 1 || h >= RISE + 0.9;
  const top = dot(s.ax[1], up);                        // (tilted, the lift engines bear less of its weight along the world's up: they are asked for that much more)
  return clamp((AW.mu / (r * r) * (1 - q * q) / Math.max(top, 0.7) + 1.6 * clamp(RISE - h, -0.2, 0.6) - 1.2 * vr) / (LIFT * handAt(s.pos)), 0, 1) * sstep(0.5, 0.85, top) * (1 - sstep(RISE + 0.3, RISE + 0.9, h));
}
const DRIVE_LOW = 3;                                 // under this height over a world it can fly on, with the hand's drive lit, some keys are kept from putting the ship into the ground (see pilot)
const CARRY_BANK = 32 * 0.0174532925, CARRY_NOSE = [12, 8, 0].map(d => d * 0.0174532925);   // how far a bank key banks a ship its lift engines are carrying; and how far a pitch key raises its nose, lowers it while they carry it, and lowers it once they have let it go
const TOUCH2 = true;   // (flying by touch with few buttons — see where a held touch is read, in pilot — is the game by touch. The pad of buttons a touch screen had before is not reached any more: what is still written for it, wherever TOUCH2 is asked, waits to be taken out)
const DRIVE_SAYS = "BOOST";            // the word a pilot reads for the hand's drive, wherever it is said: the chip, the cue by touch, the readout while it burns, and where it is refused
const TOUCH_BTN = { cruise: true, lamps: true, brake: false, land: true, gentle: true };   // the buttons that way of flying keeps: CRUISE; LIGHTS, where the lamps are offered; BRAKE, out of the air (without it a thumb slows the ship there by turning it round, its engines lit by the hold, or by the autopilot)
const bankNow = () => { const u = norm(sub(s.pos, refOf(s.pos).pos)); return Math.atan2(-dot(s.ax[0], u), dot(s.ax[1], u)); };
const noseLevel = () => 1 - sstep(0.7, 0.95, Math.abs(dot(s.ax[2], norm(sub(s.pos, refOf(s.pos).pos)))));   // (1 with its nose near level, 0 with it straight up or down, where banking means nothing)
function pilot(dt){
  // A key held since before the ship was put where it is — through a wreck and the page's beginning again — is not
  // a command to the new ship: it used to be (a held key repeats), so that the ship was the hand's in its first
  // second, nose down and fast, with the keys that had just wrecked it still pressed. Such a key means nothing until
  // it has been let go.
  let k = s.keys; const W = innerWidth, H = innerHeight;
  if (s.taps) { k = Object.assign({}, k, s.taps); s.taps = null; }   // (a key pressed and let go inside this one frame: read once, as a press — it used to be missed, and a quick tap on a slow frame took the ship from nothing)
  if (s.mute) {
    let any = false; for (const q in s.mute) { if (s.mute[q] && k[q]) any = true; else delete s.mute[q]; }
    if (any) { k = Object.assign({}, k); for (const q in s.mute) k[q] = false; } else s.mute = null;
  }
  if (s.on || s.warp) gentle = false;                   // (standing, and under the boost: never gentle)
  if (s.warp) handT = -1e9;                             // (…and under the boost its engines come up as a held key's do, in half a second: the second's ease from what the game was asking is over)
  want[0] = 0; want[1] = k.up ? 1 : 0; want[2] = (k.fwd || s.lock ? engShare() : 0) - (k.back ? 1 : 0);
  turn[0] = (k.pu ? 1 : 0) - (k.pd ? 1 : 0); turn[1] = (k.yr ? 1 : 0) - (k.yl ? 1 : 0); turn[2] = (k.rr ? 1 : 0) - (k.rl ? 1 : 0);
  // By touch, a phone held sideways: the left thumb's stick (see the sky's pointerdown). ?stick=keys: it is the arrow
  // keys under a thumb and nothing else — up and down the pitch keys, left and right the bank keys, each as far on as
  // the thumb is over (full over, the same flight as the keys to the digit). ?stick=bank: it is the law a held finger
  // has always had (below), measured from where the thumb went down, not from the middle of the screen, and without
  // the engines: it banks to an angle set by how far over the thumb is, and levels again as the thumb comes back.
  if (s.stick && STICK === "keys") { turn[0] = clamp(turn[0] + s.stick.y, -1, 1); turn[2] = clamp(turn[2] + s.stick.x, -1, 1); }
  else if (s.stick) {
    const ease = v => Math.sign(v) * Math.max(Math.abs(v) - 0.12, 0) * 0.74, ex = ease(s.stick.x), inAir = airy(s.fair);
    turn[0] = clamp(turn[0] + ease(s.stick.y), -1, 1); turn[1] = clamp(turn[1] + ex * (1 - 0.65 * inAir), -1, 1);
    if (inAir > 0 && !turn[2]) turn[2] = clamp(((TOUCH2 && s.carried ? clamp(1.25 * ex, -CARRY_BANK, CARRY_BANK) : 1.25 * ex) - bankNow()) * 2.5, -1, 1) * inAir * noseLevel();   // (few buttons, and its lift engines carrying it: no further over than a bank key takes it there)
  }
  if (s.ptr && performance.now() - s.ptr.t0 > 140) {    // a held press: steer toward the pointer, measured from the ship's place on screen, engines lit
    const own = TOUCH2 && !!s.ptr.dbl, r = own ? 56 : 0.22 * Math.min(W, H), ease = v => Math.sign(v) * Math.max(Math.abs(v) - 0.12, 0) * 0.74;   // (nothing close to the ship; and never as hard as the keys)
    // (few buttons, the press that follows a tap and is held — the one that lights the drive: it steers from where it
    // went down, 56 px to full over, as the thumb's stick does, and not from the ship's place on the screen. A
    // thumb at rest low on the screen is then no command: measured from the ship it was full nose-down, and under
    // the drive from standing that was the ground at speed.)
    const mx = own ? s.ptr.x0 : 0.5 * W, my = own ? s.ptr.y0 : 0.54 * H;
    const ex = ease(clamp((s.ptr.x - mx) / r, -1, 1)), inAir = airy(s.fair);
    // In air it turns as a plane does: it banks toward the pointer, and its lift carries it round (with a little
    // rudder to help); out of the air there is nothing to bank against, and it simply swings its nose that way.
    turn[0] += ease(clamp((my - s.ptr.y) / r, -1, 1)); turn[1] += ex * (1 - 0.65 * inAir); want[2] = Math.max(want[2], touchy && gentle ? GENTLE : 1);   // (a finger held: the engines, gentle if that is chosen. The mouse: whole, as it was)
    if (inAir > 0 && !turn[2]) turn[2] = clamp(((TOUCH2 && s.carried ? clamp(1.25 * ex, -CARRY_BANK, CARRY_BANK) : 1.25 * ex) - bankNow()) * 2.5, -1, 1) * inAir * noseLevel();   // (few buttons, and its lift engines carrying it: no further over than a bank key takes it there)
  }
  let hands = want[1] || k.fwd || k.back || turn[0] || turn[1] || turn[2] || s.barrel;   // (the engines' lock is not a hand on the ship)
  // A hand that takes the ship with its main engines while it is still off the ground in a take-off it began by
  // itself — hanging on its lift engines, with no speed for its wings yet — is not set down by doing so: the lift
  // engines go on carrying what the wings cannot, for as long as the main engines are held, until it has flying
  // speed. (It used to be let go the instant a hand took it, and the engines' key pressed in the hang put it on
  // the ground, nose down, to run along it.) The engines' key on a standing ship is a run along the ground, as
  // ever; the lift key is the hover it always was; a key that is not the engines lets the ship come down.
  s.carried = false;
  // WHERE SPACE IS A SWITCH, engines it has lit are the engines' key held: pressed in that hang it sets no key down,
  // only the switch, which is not a hand; so the lift engines let go at once, and the ship came down — onto the
  // ground with Space alone, and with the boost a sag to a tenth of a unit, nose 17 degrees down (on a hillside,
  // into it). Held to burn, Space was always carried.
  if (!(hands || (s.lock && spaceToggles())) || !(want[2] > 0) || want[1] > 0 || s.on || s.mode === "intro") s.carry = false;
  else if (s.rising && s.t - s.rising.seen <= 0.25) s.carry = true;
  if (s.carry) { const lift = carryLift(); if (carryLift.done) s.carry = false; else if (lift > 0) { want[1] = lift; s.carried = true; } }
  // few buttons: by touch a held touch is the whole of flying. It steers and it lights the main engines (the left
  // thumb's stick as well, on a phone held sideways), and it is a hand on the ship wherever on the screen it is.
  // On a ship that is standing, or still rising in a take-off it began by itself, a held touch first lifts it
  // level on its lift engines to the height a take-off rises to; and from there, for as long as it is low and too
  // slow for its wings, those engines carry what the wings cannot yet (see carryLift) — so that a touch flies it
  // off, and does not set it down with its engines lit. Let go, it comes down, as it always has.
  // A press that follows a tap at once, in the same place, and is HELD lights the warp drive for as long as it is
  // held: let go, the drive is cut. (A quick second tap lights nothing; a drive lit by its button or its key is
  // not this press's to cut, and a press that begins while it burns leaves it burning.)
  if (TOUCH2 && s.mode !== "intro" && !s.boom) {
    const now = performance.now(), held = q => !!q && now - q.t0 > 140, touch = held(s.stick) || (held(s.ptr) && s.ptr.type === "touch");
    const dp = s.stick && s.stick.dbl ? s.stick : s.ptr && s.ptr.dbl ? s.ptr : null;
    if (dp && !dp.lit && now - dp.t0 > 200 && !s.pilot) { dp.lit = true; if (!s.warp) { warpKey(); s.warpHeld = s.warp; if (s.warp) used.dbl++; } }
    if (s.warpHeld && !(dp && dp.lit)) { if (s.warp) warpKey(); s.warpHeld = false; }
    if (held(s.stick)) want[2] = Math.max(want[2], gentle ? GENTLE : 1);
    if (touch || held(dp)) hands = true;
    if (touch && !k.up && FLIES(AW) && AW !== sun && (s.on ? s.on === AW : refOf(s.pos) === AW)) {
      if (s.rising && s.rising.at) s.rising = null;      // (it is up: the finger's from here)
      if (s.on || s.rising) { const d0 = AW === planet ? s.pos : sub(s.pos, AW.pos), r = len(d0), up = d0.map(v => v / r), vr = dot(AW === planet ? s.vel : sub(s.vel, AW.vel), up); if (liftFirst(AW, d0, r, up, vr, !!s.on)) { want[1] = clamp(want[1] / handAt(s.pos), 0, 1); s.carried = true; } }
      if (!s.carried && !s.on) { const lift = carryLift(); if (lift > want[1]) { want[1] = lift; s.carried = true; } }
    }
  }
  // …and while they carry it — a ship hanging on its lift engines, with no air over its wings and fins to steady
  // it — a bank key banks it, and a pitch key pitches it, to an angle and no further, and it levels when the key
  // is let go. (With nothing against them the keys, which are rates of turn, rolled it onto its side in the hang,
  // or stood it on its nose or its tail, and it came down.) A key that was down when the carry ended goes on
  // holding its angle until it is let go: the ship is low and has only just its flying speed, and a key that began
  // as a gentle bank does not turn into a roll under the hand that is holding it. Pressed afresh, the keys are the
  // rates they always were. kept: 0, none; 1 or -1, that key held since the carry; 2, let go, and levelling.
  // Low over a world with the drive lit, a nose-down key does nothing, for as long as it is held: the height
  // hold goes on flying the ship. (At four times the push a nose put down for three seconds there was the
  // ground every time.) Under a finger or the stick the same. A nose-up key is the rate it always was; and a
  // ship that comes down into the low air with its nose already well down is not taken hold of.
  { const free = !s.barrel && !s.stick && !s.ptr && !s.on, u = norm(sub(s.pos, refOf(s.pos).pos));
    const wb = refOf(s.pos), wd = sub(s.pos, wb.pos), low = !!s.warp && FLIES(wb) && len(wd) - groundR(wb, wd) < DRIVE_LOW;   // (low over a world it can fly on, with the hand's drive lit)
    const keep = (was, ask, off) => !free ? 0 : ask !== 0 ? (s.carried || was === ask ? ask : 0) : was && off > 0.035 ? 2 : 0;
    const rollAsk = (k.rr ? 1 : 0) - (k.rl ? 1 : 0), pitchAsk = (k.pu ? 1 : 0) - (k.pd ? 1 : 0), bank = bankNow(), nose = Math.asin(clamp(dot(s.ax[2], u), -1, 1));
    s.bankKept = keep(s.bankKept || 0, rollAsk, Math.abs(bank)); s.pitchKept = keep(s.pitchKept || 0, pitchAsk, Math.abs(nose));
    if (s.bankKept) turn[2] = clamp(((s.bankKept === 2 ? 0 : CARRY_BANK * rollAsk) - bank) * 2.5, -1, 1) * noseLevel();
    if (s.pitchKept) turn[0] = clamp(((s.pitchKept === 2 ? 0 : pitchAsk > 0 ? CARRY_NOSE[0] : -CARRY_NOSE[s.carried ? 1 : 2]) - nose) * 3.0, -1, 1);
    s.noseOff = free && !s.carried && pitchAsk < 0 && (!!s.noseOff || (low && nose > -0.05)); if (s.noseOff) turn[0] = 0;
    s.noseOffP = !s.on && !s.barrel && !!(s.stick || s.ptr) && turn[0] < 0 && (!!s.noseOffP || (low && nose > -0.05)); if (s.noseOffP) turn[0] = 0; }
  // (roundWith: for a small thing going round its world close in — the space station, b.circle — and from outside its hold, what X matches is
  // not its own velocity, which on so tight a circle is another way a few units off: a ship matching that from 25 behind
  // it flies on straight and down into the Earth. It is the velocity of a round orbit AT THE SHIP'S OWN PLACE AND HEIGHT,
  // turning the way the station's does: the circle's speed there, across the line from its world's middle. So X held
  // anywhere near leaves the ship in an orbit like the station's, sinking nowhere; lower than the station it then creeps
  // ahead of it, higher it falls behind, which is how it is closed on.)
  const roundWith = b => { const d = sub(s.pos, b.of.pos); return add(b.of.vel, norm(cross(b.spin, d)), Math.sqrt(b.of.mu / len(d))); };
  // (…and only IN SPACE ROUND ITS OWN WORLD — roundAt: the ship off the ground, above all but the thin top of the air
  // (where a ship turning onto the station's way may dip, and must not be let fall), in that world's sphere
  // and not on the pole of the station's track, where "the way it goes round" is no way at all. Anywhere else — standing
  // on the Earth, flying low in its air, out at the Moon with the lock kept — a round orbit going the station's way
  // is nothing to be pushed toward: there X does what it does with nothing locked, and stills the ship against
  // the world it is at.)
  const roundAt = b => !!b.circle && !s.on && s.fair < 0.02 && sphereOf(s.pos) === b.of && len(cross(b.spin, sub(s.pos, b.of.pos))) > 1e-3;
  // (…and from an orbit going the OTHER way round — otherWay — X does not try: it would have to turn the ship right about,
  // with nothing holding it up meanwhile, and the ship comes down. It pushes nothing then, and the cue says why.)
  const otherWay = b => dot(norm(cross(b.spin, sub(s.pos, b.of.pos))), sub(s.vel, b.of.vel)) < 0;
  // Match velocity: while the key is held the ship works to still itself against the locked world (or, with none
  // locked, the world it is at): it turns its nose — or its tail, whichever is nearer — to the way it is drifting,
  // and burns. Gravity is not answered: stilled over a world, it starts to fall.
  s.matching = !!k.match && !hands && s.mode !== "intro";
  if (!k.match) s.matchNo = false;
  else if (s.matching && s.target && roundAt(s.target) && otherWay(s.target)) { s.matching = false; if (!s.matchNo) { s.matchNo = true; cue.textContent = "IT GOES THE OTHER WAY ROUND\n" + (touchy ? "MATCH" : "X") + " CANNOT TURN THE SHIP ABOUT"; cueUntil = s.t + 4; } }   // (once to a press)
  if (s.matching) {
    const near = s.target && s.target.circle && sphereOf(s.pos) !== s.target && !roundAt(s.target) ? null : s.target;   // (the station locked, and the ship neither beside it nor in space round its world: as with nothing locked — see roundAt)
    const mb = near || refOf(s.pos), a = sub(mb === AW && s.fair > 0 ? windAt(s.pos) : mb.circle && sphereOf(s.pos) !== mb ? roundWith(mb) : mb.vel, s.vel), al = len(a);   // (in the planet's air, it is the air — and the ground — that it stills itself against. The space station, from outside its hold: see roundWith)
    if (al > 0.08) steer(a.map(v => v * Math.sign(dot(a, s.ax[2]) || 1) / al), s.ax[1], 3.0, 1);
    thrustFor(a.map(v => v * 3)); hands = true;
  }
  // Being set down (B: see landFly): a flying key or a touch PRESSED since B takes the ship back, as it does from
  // the cruise; one that was down when B was pressed is nothing, until it is let go.
  if (s.land) {
    const L = s.land; let back = !!s.barrel;
    for (const q in L.down) if (!k[q]) delete L.down[q];
    for (const q in k) if (k[q] && !L.down[q]) back = true;
    if (!s.ptr) L.ptr = null; else if (s.ptr !== L.ptr) back = true;
    if (!s.stick) L.stick = null; else if (s.stick !== L.stick) back = true;
    if (back || s.pilot || s.cruise || !FLIES(AW)) s.land = null;
    else {
      if (s.on) { for (const q in L.down) (s.mute || (s.mute = {}))[q] = true; if (s.ptr && s.ptr === L.ptr) s.ptr = null; if (s.stick && s.stick === L.stick) s.stick = null; s.land = null; s.set = s.t + 2.5; s.stay = true; }   // (down. A key still held from before B goes on meaning nothing until it is let go: the lift key held through a landing does not lift it off again)
      want[0] = want[1] = want[2] = 0; turn[0] = turn[1] = turn[2] = 0; hands = false; s.matching = false; s.carried = false; s.carry = false; s.idle = 0;
    }
  }
  // The ship is the visitor's from the first touch of a flying control, and for good: after that nothing flies it
  // but their hands — and the autopilot, while they have it engaged, which any flying control takes it back from.
  if (hands && !k.back && spaceToggles() && spaceGame()) { s.lock = true; gentle = START_GENTLE; engTried = true; handT = s.t; handFrom = clamp(s.thr, 0, 1); if (want[2] === 0) want[2] = handFrom; }   // (taken from the game's flight in a world's air: its engines are left on. Not by the brake)
  if (hands && s.mode !== "intro") { s.touched = true; s.pilot = null; s.held = false; s.idle = 0; s.arrived = null; if (s.cruise) setCruise(false); }
  // Left alone: with no control touched for AWAY seconds, in the planet's air or standing on the planet, the ship
  // flies itself again — off the ground if it is on it, and back to the low flight the page opens with. Never out
  // of the air: there, to be left alone is to orbit.
  s.idle += dt;
  const atPlanet = (s.on === AW && FLIES(AW)) || (!s.on && refOf(s.pos) === AW && s.fair > 0.004);
  // …and a ship FALLING at a world with no hand on it is taken sooner (see fallingAt): it has seconds, not the
  // AWAY it would be given standing or flying. Once taken so it is flown as a cruise is — out to an orbit first if
  // it is far out, then down to low flight — until a control is touched.
  const falling = !s.fell && s.touched && !s.on && !s.pilot && !s.cruise && !s.stay && !s.ptr && !s.stick && s.idle > FALL_IDLE && fallingAt();
  if (s.idle === dt || s.pilot || s.cruise || !s.touched || s.stay) s.away = s.fell = false;   // (stay: a ship set down to watch something is left where it is, until a control is touched)
  else if (!atPlanet && !s.fell && !falling) s.away = false;
  else if (!s.away && (falling || (s.idle > AWAY && !s.ptr && !s.stick))) { s.away = true; s.lock = false; if (falling) { s.fell = true; s.cruiseT = s.t; s.cruiseLaw = ""; s.seenTop = -9; } }
  if (s.mode === "intro") {
    s.hold = null; s.holdA = 0;
    // dive in until the ship is down in the cloud tops
    if (s.falt + SEA < TOP - 0.10) s.mode = "auto";
    return;
  }
  if (s.cruise && !sphereOf(s.pos)) setCruise(false);   // (carried out of every world's hold: there is nothing left to cruise over)
  if (s.warp && (s.pilot || s.cruise || s.away || !s.touched)) s.warp = false;   // (the hand's drive: put out by anything that takes the ship from the hand)
  s.warpNear = null; if (s.warp) { const bar = warpOut(); if (bar) { s.warp = false; s.warpCut = { t: s.t, b: bar }; } }   // (…and by a wreck, or a small moon it has come beside)
  if (!s.pilot) s.drive = s.warp ? s.drive + clamp(WARP - s.drive, 0, (WARP - 1) * dt / 0.25) : 1;   // (the deep-space drive is the autopilot's by its own rule; and the hand's where the hand has lit it, coming up over a quarter of a second. Anyone else's, it is gone)
  s.mode = s.pilot ? "pilot" : s.cruise ? "cruise" : !s.touched ? "auto" : s.away ? "away" : "manual";
  if (s.mode === "manual" || s.mode === "pilot") s.seenTop = -9;   // (in a hand's keeping, or the autopilot's: what was seen ahead is forgotten)
  if (s.mode === "pilot") { flyTo(dt); if (!s.pilot) { s.mode = "manual"; s.drive = 1; } return; }
  if (s.land) { if (s.mode !== "manual") s.land = null; else { s.hold = null; s.holdA = 0; s.free = false; s.pitched = false; s.hover = s.winged = false; s.idle = 0; landFly(dt); return; } }   // (B: set down, for as long as no flying control is pressed)
  if (s.mode === "manual") { holdHeight(turn[0] !== 0 || !!s.barrel); return; }   // its hands' commands, and what the air and the worlds' pull do with them: nothing else (but its wings keep its height)
  s.hold = null; s.holdA = 0; s.free = false; s.pitched = false;
  if (s.mode === "cruise" || (s.mode === "away" && s.fell)) {   // (…or caught falling, with no hand on it: the same way)
    // Far out from its world (well above the height the autopilot orbits at) it goes to it first, the autopilot's
    // way, as far as that orbit; from there, or from anywhere lower, it comes down and cruises.
    const b0 = sphereOf(s.pos) || planet, b = b0.of && !b0.mu ? b0.of : b0, high = len(sub(s.pos, b.pos)) - b.R;   // (b0.of: beside a moon too small to pull, it is that moon's planet it flies over)
    if (high > (s.cruiseLaw === "far" ? 1.15 : 2.2) * ORBIT_UP(b)) {
      s.cruiseLaw = "far"; s.pilot = b; flyTo();
      const there = !s.pilot; s.pilot = null; s.arrived = null;
      if (!there) return;
    }
    if (s.cruiseLaw === "far") s.cruiseLaw = "";
    if (cruisePowered(dt)) return;
  }
  // Put standing on the grass as the page begins (see START), with no hand on it, it stands: still, its engines off,
  // the sun going down ahead of it. After START.stand seconds it takes off by itself — lifting first on its lift engines
  // alone, as every take-off it makes by itself does (liftFirst) — and flies as it always has with no hand on it: to
  // the sunset's own line, and along it for ever.
  if (s.mode === "auto" && s.stood && s.t - s.startT < START.stand) { want[0] = want[1] = want[2] = 0; turn[0] = turn[1] = turn[2] = 0; return; }
  // Until it is touched it flies itself: on down through the clouds, and then low over the land and the sea along
  // the line between day and night, where it is always sunset — its wings carrying it, its main engines keeping the
  // speed they need, its nose following the lie of the ground ahead.
  const d0 = AW === planet ? s.pos : sub(s.pos, AW.pos), r = len(d0), up = d0.map(v => v / r), vr = dot(AW === planet ? s.vel : sub(s.vel, AW.vel), up), away = s.mode !== "auto";   // (away: left alone, or cruising: not the load flight)
  const ease = s.mode === "cruise" ? sstep(0, 1.2, s.t - s.cruiseT) : away ? s.fell ? 1 : sstep(AWAY, AWAY + 2.5, s.idle) : s.stood ? sstep(START.stand, START.stand + 1.5, s.t - s.startT) : 1;   // (taking over a ship left alone, it comes in gently)
  if (liftFirst(AW, d0, r, up, vr, !!s.on && (away || s.stood), !away && s.stood && START ? s.startT + START.go : 0, START ? START.glide : 0)) return;   // (taking off by itself, from where the page begins or left alone on the surface: up first, on the lift engines alone)
  const ub = into(planet, up), phi = LON0 - Math.atan2(ub[2], ub[0]), tgt = outof(planet, routeAt(phi + 6.7 / PLANET_R, [0, 0, 0])), air = sub(s.vel, windAt(s.pos));
  let fwd = norm(sub(tgt, up.map(v => v * dot(tgt, up)))); const p = [0, 0, 0];
  // Its route is its start's own latitude (see RLAT). Begun standing further from the equator than a route can lie,
  // it comes to its route on a slant that KEEPS THE SUNSET: west at just the pace the ground turns east under it
  // there, and with what speed it has over that — it cannot fly slower than its wings need — toward the route.
  let paceHere = PACE;
  if (!away && s.stood) {
    const lat = Math.asin(clamp(ub[1], -1, 1)), off = (RLAT - lat) * PLANET_R;
    if (Math.abs(off) > 0.5) {
      const west = norm(cross(POLE, up)), n0 = cross(up, west), north = dot(n0, POLE) > 0 ? n0 : n0.map(v => -v), vw = EARTH_W * PLANET_R * Math.cos(lat);
      const slant = Math.min(Math.max(Math.acos(clamp(vw / (1.2 * LOW_V), 0, 1)), 0.35), Math.atan(Math.abs(off) / 10)), sg = Math.sign(off);
      fwd = norm(add(west.map(v => v * Math.cos(slant)), north, sg * Math.sin(slant))); paceHere = vw / Math.cos(slant);
    }
  }
  if (away) {                                         // (a ship left alone, or cruising, keeps the way it was going: the load flight alone follows the sunset)
    const now = sub(s.ax[2], up.map(v => v * dot(s.ax[2], up)));
    if (len(now) > 0.2) fwd = norm(now);
  }
  // The ground ahead: it rises to clear what is coming, in good time. It is looked at from close under the nose out
  // to some seconds' flying, closer together near than far and at slightly different places each frame, so that no
  // sharp ridge slips between the looks; and the highest thing found is kept in mind for a moment (seenTop), so that
  // a crest once seen is cleared, and it comes down the far side gently.
  const here = groundR(AW, d0) - AW.R; let floor = here;
  for (let k = 0, d = 0.10 * (1 + 0.08 * (frames % 4)); k < 16; k++, d *= 1.3) {
    for (let i = 0; i < 3; i++) p[i] = d0[i] + fwd[i] * d * Math.max(1, s.v / LOW_V);
    floor = Math.max(floor, groundR(AW, p) - AW.R - 0.04 * d);
  }
  floor = s.seenTop = Math.max(floor, s.seenTop - 0.45 * dt, here);
  const LOWC = Math.max(s.mode === "cruise" ? cruiseAt(AW)[0] : LOW, AW === planet ? 0 : cruiseAt(AW)[0]);   // (the height it keeps: the load flight's; or the cruise's, which may have been asked for)
  const gap = floor + LOWC - s.falt, climb = clamp(0.9 * gap - 0.25 * vr, -0.30, 0.50);   // the slope of the path it wants: up or down toward its height, eased by how fast it is already closing
  const cur = norm(sub(s.ax[2], up.map(v => v * dot(s.ax[2], up)))), off = Math.atan2(dot(cross(cur, fwd), up), dot(cur, fwd));   // how far it has to turn, + to the right
  const yaw = clamp(1.4 * off, -0.32, 0.32), ahead = spin(cur, up.map(v => v * yaw * 0.5));
  const nose = norm(add(ahead, up, Math.tan(climb)));
  steer(nose, spin(up, nose.map(v => v * -2.0 * yaw)), 3.0 * ease, 0.6);        // banking into the turn, so that its lift carries it round
  // Its speed, through the air: never less than its wings need to carry its weight at the height it wants (and a
  // little more to climb on); and, having that, the speed that keeps it under the same sun — the ground's own speed
  // eastward there, flown westward — with something more or less to come back to its station when high ground, which
  // it must cross faster, has carried it ahead. The main engines to gain speed, the retro boosters to lose it.
  const needs = 1.15 * stallAt(floor + LOWC) + 0.3 * clamp(gap, 0, 1.5);
  let lag = 0;
  if (!away) { if (dips()) dipHeld += (Math.min(sky.horizonDip, dipMost()) - dipHeld) * Math.min(1, (dt || STEP) / DIP_T); const al = Math.atan2(dot(up, NOON2), dot(up, NOON1)) - duskAt(dipHeld); lag = (al - 6.283185307 * Math.round(al / 6.283185307)) * PLANET_R * Math.cos(RLAT); }   // how far east of its station it is
  const vf = dot(air, s.ax[2]), speed = Math.max(needs, (s.mode === "cruise" ? cruiseAt(AW)[1] : paceHere) + 0.3 * clamp(lag, -2.5, 5));
  want[2] = clamp(DRAG * s.fair * speed / MAIN + (speed - vf) * 0.9, -0.8, 1) * ease;
  if (away || s.stood) {                              // (…or begun standing on the ground, with no hand on it yet)
    // …and until its wings have the speed to carry it — off the ground or the sea, or caught falling — its lift
    // engines hold it up, and lift it clear.
    const need = stallAt(s.falt), short = 1 - clamp(vf / need, 0, 1) * clamp(vf / need, 0, 1);
    want[1] = clamp((AW.g * short + 1.6 * clamp(gap, -0.2, 0.6) - 1.2 * vr) / LIFT, 0, 1) * ease;
    const under = s.falt - here;                       // (and should the ground come close under it all the same, they push it off)
    if (under < 0.22) want[1] = Math.max(want[1], clamp((0.22 - under) / 0.10, 0, 1) * ease);
    if (s.on || (gap > 0.25 && vf < 0.8 * need)) { want[1] = 1; want[2] = Math.min(want[2], s.on ? 0 : 0.5); }   // (off the surface straight up, and well clear, before it makes speed)
  }
}

// R ALONE — the lift engines held and nothing else asked of the ship (no pitch, no bank, no roll; and no main
// engines or boosters, or with them until it has flying speed): it is lifted LEVEL and comes to a HOVER. It used to loop: rising fast, its fins swung its nose up
// into the climb, its top came round to the horizon and then to the ground, and the lift engines, which push along
// its own up, drove it down again — every time R was held long enough, and into the ground at some places. Now, so
// held, it is kept top to the sky at any height and speed (see where it rights itself), its fins answer only to its
// way ACROSS the ground, and the lift engines' push eases off as it comes up to the height they will carry it to
// (HOVER): it is lifted no faster than the world's own pull could stop it by that height, so the climb slows and
// stops there, on a light world as on a heavy one. The height hold stands aside meanwhile (it would pitch the ship
// against the lift), and takes the height it is let go at, if it is flying. Only low over a world (within HOVER_ZONE
// of its ground): higher, and out in space, R is the plain push along the ship's own up that it always was.
// R WITH THE MAIN ENGINES ("R to lift off, then Space to go", the thumb still on R): from the hover Space runs it
// forward, level; once it has flying speed its wings carry it, the height hold takes it at no less than the hover's
// height, and the lift engines stop pushing. (They used to go on pushing along the ship's own up as its fins swung
// its nose into the climb: the same loop, with speed on.) A pitch, bank or roll key gives the hand the ship as ever.
const HOVER = [2.5, 3.0];                            // R alone: how high over the ground the lift engines carry the ship, and the fastest they lift it, units/s (sky.pilot.hover gives a film other numbers). So low that, let go there with no way on it, it comes down within what a landing allows
const hovering = () => s.mode === "manual" && !!s.hover, winged = () => s.mode === "manual" && !!s.winged;
let HOVER_ZONE = 3 * HOVER[0] + 2;
planet.hoverAt = HOVER;                              // (for tests)
function holdHeight(pitching){
  const d0 = AW === planet ? s.pos : sub(s.pos, AW.pos), r = len(d0), up = d0.map(v => v / r), air = sub(s.vel, windAt(s.pos)), sp = len(air), vr = dot(AW === planet ? s.vel : sub(s.vel, AW.vel), up);
  s.holdA = 0;
  // (R with no pitch, bank or roll asked: see above. Below flying speed it hovers, with the main engines or
  // without them; at flying speed WITH the main engines the wings and this hold have it, and the lift engines rest.)
  const lifted = want[1] > 0 && !s.carried && !turn[0] && !turn[2] && !s.barrel && !s.on && !s.matching && refOf(s.pos) === AW && r - groundR(AW, d0) < HOVER_ZONE;
  s.winged = lifted && (want[2] !== 0 || Math.abs(s.thr) >= 0.05) && s.fair > HOLD_AIR && dot(air, s.ax[2]) >= 0.92 * stallAt(s.falt);
  s.hover = lifted && !s.winged;
  if (s.hover) { s.hold = null; s.pitched = false; s.free = false; return; }
  if (refOf(s.pos) !== AW || s.fair <= HOLD_AIR || sp < 0.92 * stallAt(s.falt)) { s.hold = null; s.pitched = false; if (s.fair <= HOLD_AIR) s.free = false; return; }
  if (pitching) { s.hold = null; s.pitched = true; s.free = false; return; }
  const ground = groundR(AW, d0) - AW.R, over = s.falt - ground;
  if (s.pitched) {                                    // the pitch has just been let go: a nose left well up is a climb out
    s.pitched = false;
    s.free = Math.asin(clamp(dot(s.ax[2], up), -1, 1)) > HOLD_NOSE;
  }
  if (s.free) { if (vr > 0.02 * sp) return; s.free = false; }   // …which lasts as long as it climbs
  if (!s.hold) s.hold = { h: Math.max(over + Math.min(vr, 0) * Math.abs(vr) / 3.0, HOLD_MIN) };   // (coming down, it takes the height it can level off at)
  if (s.winged && s.hold.h < HOVER[0]) s.hold.h = HOVER[0];   // (R held with the main engines, flying: up to the hover's height and held there — a climbing take-off, not a loop)
  // It is done as a pilot would do it, by the pitch: the nose is brought to the slope the path should have — up to
  // gain the height wanted or to clear what is coming, down to lose it — and its wings carry the path after its nose.
  if (s.warp && s.thr > 0.2 && vr >= 0 && over - s.hold.h > 0.5) s.hold.h = over - 0.5;   // (THE ONE SOFTENING: with the hand's drive lit and the main engines burning, a ship thrown above the height it held — while it is still going up — is held where it gets to, half a unit under at the most, and not hauled back down: at such speeds the pull-down ended in the ground — from standing on land at four times, Space alone was lost in 4.5 s every time)
  const h = s.hold.h + (s.carried ? 0 : 0.3 * (1 - Math.max(dot(s.ax[1], up), 0.35))), fl = sub(air, up.map(v => v * dot(air, up))), fll = len(fl), p = [0, 0, 0];   // (banked, a little higher: its pitch raises its nose more slowly then. Not while its lift engines are carrying it: it has no speed to climb with yet, and they hold its height themselves)
  let under = ground, rise = -1e9;
  // (The ground is looked at from a tenth of a second ahead to three seconds ahead, closer together near than far,
  // and at slightly different places each frame, so that no ridge slips between the looks; and what a look has once
  // found is kept in mind for a moment.)
  // (…and ALONG THE TURN IT IS FLYING. Banked, its wings turn it — a quarter of a radian a second at 50 degrees of
  // bank and low flight's speed — and three seconds on it is 40 degrees round from where its nose points now. Looked
  // for along the straight line ahead, ground coming in from the inside of the turn was not seen until it was under
  // the ship: a bank held low over a shore met it. The looks follow the arc its wings' sideways push is flying.)
  const sideways = cross(up, fl.map(v => v / (fll || 1))), om = sp > 0.3 ? clamp(s.wing[1] / sp, -0.8, 0.8) : 0;
  if (fll > 0.3) for (let k = 0, tt = 0.08 * (1 + 0.07 * (frames % 4)); k < 15; k++, tt *= 1.3) {
    const far = tt * sp, a = om * tt, along = Math.abs(a) > 1e-3 ? Math.sin(a) / a : 1, across = Math.abs(a) > 1e-3 ? (1 - Math.cos(a)) / a : 0;
    for (let i = 0; i < 3; i++) p[i] = d0[i] + (fl[i] / fll * along + sideways[i] * across) * far;
    const gi = groundR(AW, p) - AW.R;
    if (tt < 0.75) under = Math.max(under, gi);        // (what is just ahead counts as what is under it: it does not dip behind a crest only to meet the next)
    rise = Math.max(rise, 1.3 * (gi + h - s.falt) / Math.max(tt - 0.15, 0.12));
  }
  s.hold.rise = rise = Math.max(rise, (s.hold.rise === undefined ? -1e9 : s.hold.rise) - 0.12 * Math.max(sp, 1));
  const climb = clamp(Math.max(1.6 * (under + h - s.falt), rise), -0.35 * sp, 0.62 * sp);   // the rate of climb wanted
  const slope = Math.asin(clamp(climb / sp, -0.5, 0.75)), nose = Math.asin(clamp(dot(s.ax[2], up), -1, 1)), level = Math.max(dot(s.ax[1], up), 0.35);
  turn[0] = clamp((slope - nose) * 4.0 / (TURN[0] * level), -1, 1) * clamp(dot(s.ax[1], up) / 0.02, -1, 1);   // (banked, its pitch lifts the nose by less: more of it. Rolled past vertical its pitch lifts the other way, so it is turned over there: the pull that should raise the ship drew it into the ground)
  if (s.on) s.holdA = clamp(3.0 * (h - over), 0, 1.5);                          // (on the ground or the sea, at flying speed: its wings lift it off)
}

// One step of the physics.
function tick(h){
  const A = s.ax, p = s.pos, v = s.vel, g = s.g;
  // turning: the ship's rates follow what is asked of them, quickly; and its attitude follows its rates
  for (let i = 0; i < 3; i++) s.rate[i] += (turn[i] * TURN[i] - s.rate[i]) * Math.min(1, h * 6);
  let w = [0, 0, 0];
  for (let i = 0; i < 3; i++) w[i] = (-s.rate[0] * A[0][i] + s.rate[1] * A[1][i] - s.rate[2] * A[2][i]) * h;
  if (s.on && s.onN) { const c = cross(A[1], want[1] > 0 ? norm(sub(p, s.on.pos)) : s.onN), k = (want[1] > 0 ? 8.0 : s.t < s.set ? 1.0 : 4.0) * h;   /* (set down by B a moment ago: it is laid onto the lie of the ground slowly — on a slope the quicker settling was a lurch, of the ship and of the camera behind it) */ for (let i = 0; i < 3; i++) w[i] += c[i] * k + (s.on.spin ? s.on.spin[i] * h : 0); }   // standing on a surface it settles level on it, on its belly — until its lift engines burn: then it rights itself, top to the sky (see below)
  // In air the ship keeps its attitude to the ground under it as it goes round the world.
  // (The air turns with the planet: everything the air does to the ship, it does by the ship's motion through it.)
  const blow = s.fair > 0 ? windAt(p) : ZERO3, va = [v[0] - blow[0], v[1] - blow[1], v[2] - blow[2]];
  const pw = AW === planet ? p : sub(p, AW.pos), vw = AW === planet ? v : sub(v, AW.vel), r0 = len(pw), wing = s.on ? 0 : airy(s.fair), sp0 = len(va), going = wing * sstep(0.2, 1.2, Math.abs(dot(va, A[2])));
  if (wing > 0) { const c = cross(pw, va), carry = wing / (r0 * r0), turning = AW.spin || ZERO3; for (let i = 0; i < 3; i++) w[i] += (c[i] * carry + turning[i] * wing) * h; }
  // Out of the air, near a world and in the visitor's hands, it is kept the same way: its attitude to that world's
  // horizon, turning once round with each orbit (a turn that, once it has it, costs no thrust to keep) — so a ship
  // in orbit goes on pointing along its path, with the world under it. Far from any world, to the stars.
  if (wing < 1 && s.mode === "manual" && !s.on) {
    const b = refOf(p), d = sub(p, b.pos), rr = len(d), k = (1 - wing) * (1 - sstep(2 * b.R, 5 * b.R, rr - b.R));
    if (k > 0) { const c = cross(d, sub(v, b.vel)), q = k * h / (rr * rr); for (let i = 0; i < 3; i++) w[i] += c[i] * q; }
  }
  // …and its fins swing its nose to the way it is going, as a weathervane's — whichever way it is pointing: coming
  // into the air tail first or flat on, as it may from orbit, it is turned nose to its way (and then its wings bite).
  // (Lifted on its lift engines alone — see R ALONE — they answer only to its way across the ground: not to the climb.)
  const hov = hovering(), flat = hov || !!(s.land && !s.land.dive), vv = flat ? add(va, pw, -dot(va, pw) / (r0 * r0)) : va, spv = flat ? len(vv) : sp0;   // (flat: a landing too, unless it is nosing down its way)
  const vane = wing * Math.max(sstep(0.2, 1.2, Math.abs(dot(vv, A[2]))), sstep(2.5 * flyOf(AW).g, 5.0 * flyOf(AW).g, spv));   // (going forward at all; or going fast any way up — not while it is lifted slowly straight up on its lift engines)
  if (vane > 0 && spv > 1e-4) {
    let c = cross(A[2], vv), cl = len(c) / spv;
    if (dot(vv, A[2]) < 0) { if (cl < 1e-3) { c = A[0].map(x => x * spv); cl = 1; } const k = 0.45 / cl; c = c.map(x => x * k); }   // (pointing backward: turned about steadily, not flung)
    const k = VANE * vane * h / spv;
    for (let i = 0; i < 3; i++) w[i] += c[i] * k;
  }
  // Burning, the lift engines hold the ship upright (there is one at each wingtip: they can). Standing on a hillside
  // it leans with the hill, and its lift engines' push leaned with it: more along the ground than off it, so that it
  // slid across the slope, and sometimes into it. Now it rights itself as they come up, and slow over the ground it
  // stays upright on them — until it is flying on its wings, or a hand turns it.
  // AND IN THE TAKE-OFFS THE GAME MAKES BY ITSELF (s.rising: as the page begins, a ship left alone, a cruise asked
  // for standing). They were left out, and nothing else levelled them: what such a take-off asks of the ship's
  // attitude is cleared before it is read (see liftFirst). Lifted off a hillside with no hand on it, the ship kept
  // the hill's lean, was pushed down the slope tail first, was swung round by its fins, and from some places struck
  // the next rise: from a stand 13 degrees over in the Andes it was 60 degrees over and going 2 a second across the
  // ground when it met the hillside. For these take-offs the righting comes in between about one degree of lean and
  // three and a half (the sines below): a ship standing level, as where the page begins, is flown exactly as it was.
  if (want[1] > 0 && !s.on && (s.mode === "manual" || s.rising) && !turn[0] && !turn[2]) {
    const b = AW !== planet ? AW : refOf(p), q = sub(p, b.pos), ql = len(q), c = cross(A[1], q), k = 6.0 * want[1] * (hov ? 1 : (1 - going) * (1 - sstep(1.5, 4.0, ql - b.R - (b.top || 0)))) * (s.mode === "manual" ? 1 : sstep(0.02, 0.06, len(c) / ql)) * h / ql;   // (R alone: at any height and speed)
    if (k > 0) for (let i = 0; i < 3; i++) w[i] += c[i] * k;
  }
  let f = spin(A[2], w), u = spin(A[1], w);
  f = norm(f); const rt = norm(cross(u, f)); u = cross(f, rt);
  s.ax = [rt, u, f];
  // Its engines, along its own axes.
  // (Under a hand the main engines take half a second to come up to full, so that a tap is a touch of speed.)
  const T = s.push;
  s.thr = s.mode === "manual" ? s.thr + clamp(want[2] - s.thr, -h / 0.12, h / 0.5) : want[2];
  engSee(h);
  const breath0 = s.mode === "pilot" ? s.drive : s.mode === "cruise" || s.land ? 1 : breathAt(s.fair, sp0 / flyOf(AW).v), breath = s.mode === "manual" && s.drive > 1 && !(s.warpNear && s.thr > 0) ? breath0 + (s.drive - breath0) * Math.min((s.drive - 1) / (WARP - 1), 1) : breath0;   /* (under a hand that has lit the drive: the drive's push, in place of a hand's quarter) */   // (flown for the visitor, its engines run on their reserve: their whole push anywhere — and, on the autopilot's way far from every world, more: see FAR_DRIVE)
  const hk = s.mode === "manual" ? handAt(p) : 1;   // (under a hand, at a flying world: see handAt)
  let ease1 = 1;
  if (hov) { const over = r0 - groundR(AW, pw), vr = dot(vw, pw) / r0, most = Math.min(HOVER[1], Math.sqrt(2 * (AW.mu / (r0 * r0)) * Math.max(HOVER[0] - over, 0))); ease1 = clamp((most - vr) / 0.5, 0, 1); }   // (R alone: no faster up than the world's pull can stop by the height it is carried to — as fast as ever near the ground, not at all at the top)
  if (winged()) ease1 = 0;   // (R with the main engines at flying speed: its wings carry it, and the height hold has it — the lift engines' push along the ship's own up is what looped it)
  // The retro engines do not take the drive's push in the air: there, with the drive lit, the brake is the brake
  // it is without it, which slows the ship until it settles. (At four times the push it stopped the ship in the
  // air within a few seconds and then drove it tail-first, and a ship going tail-first through the air is swung
  // round by its fins and tumbles.) Above the air they have the drive's push as the main engines do.
  const breathBack = breath0 + (breath - breath0) * (1 - airy(s.fair));
  T[0] = 0; T[1] = want[1] * LIFT * hk * ease1; T[2] = s.thr > 0 ? s.thr * MAIN * (breath - VAC * (1 - hk)) : s.thr * RETRO * (breathBack - VAC * (1 - hk));
  // Its wings (see BANK_G): what level flight needs, what the hold asks, and what a bank turns it with — square to
  // its way through the air — within what they can do at this speed in this air.
  const vf0 = Math.max(dot(va, A[2]), 0), cap = s.fair > 0 ? Math.min(planet.g * s.fair * vf0 * vf0 / (WING_V * WING_V), 2.6 * planet.g) : 0;
  const wings = [0, 0, 0];
  s.wing[0] = s.wing[1] = 0; s.wing[2] = cap; s.wing[3] = 0;
  if (cap > 0 && sp0 > 0.05) {
    const upv = [pw[0] / r0, pw[1] / r0, pw[2] / r0], vu = dot(va, upv) / sp0, vout = dot(vw, upv);
    const lev = Math.sqrt(Math.max(1 - vu * vu, 0)), weight = -dot(g, upv) + (AW.acc ? dot(AW.acc, upv) : 0) - (dot(vw, vw) - vout * vout) / r0;   // what it weighs, going round the world this fast
    if (lev > 0.05) {
      const fn = clamp((weight + s.holdA) * lev, -cap, cap), side = norm(cross(upv, va));
      const room = Math.sqrt(Math.max(cap * cap - fn * fn, 0)), fs = clamp(-BANK_G * dot(rt, upv) * going, -room, room);   // (a wing down turns it that way)
      for (let i = 0; i < 3; i++) wings[i] = (upv[i] - va[i] / sp0 * vu) / lev * fn + side[i] * fs;
      s.wing[0] = fn; s.wing[1] = fs; s.wing[2] = cap; s.wing[3] = weight;
    }
  }
  for (let i = 0; i < 3; i++) v[i] += g[i] * h * 0.5;                            // kick
  for (let i = 0; i < 3; i++) v[i] += (u[i] * T[1] + f[i] * T[2] + wings[i]) * h;
  if (s.fair > 0) {                                   // the air: drag on all its motion, and its wings' hold on what is not along the nose
    // Its wings do not let it slide flat-on through the air, nor (less) sideways: what speed it has across them
    // they turn along the nose — so it goes where it points, and pulling the nose up, or round when banked, turns it.
    for (let i = 0; i < 3; i++) v[i] -= blow[i];                               // (as the air sees it…)
    const s0 = len(v), vx = dot(v, rt), vy = dot(v, u), across = Math.hypot(SLIP[0] * vx, SLIP[1] * vy), ease = going * Math.min(1, TURN_G / Math.max(across, 1e-6));   // (never harder than TURN_G)
    const side = vx * (1 - 1 / (1 + SLIP[0] * ease * h)), flat = vy * (1 - 1 / (1 + SLIP[1] * ease * h));
    for (let i = 0; i < 3; i++) v[i] -= rt[i] * side + u[i] * flat;
    const s1 = len(v), keep = s1 > 1e-6 ? 1 + 0.85 * (s0 / s1 - 1) : 1;                // (most of that speed is kept: the rest is the drag of turning)
    const cut = keep / (1 + DRAG * s.fair * h);
    for (let i = 0; i < 3; i++) v[i] = v[i] * cut + blow[i];                   // (…and as the stars do, again)
  }
  for (let i = 0; i < 3; i++) p[i] += v[i] * h;                                  // drift
  s.t += h; setMoon(s.t);
  // the ground, of either world: it does not go through it. It may stand on it, and be carried with it.
  const was = s.on;
  s.on = null;
  for (const b of WORLDS) {
    if (b.ghost) continue;                           // (not solid: there is nothing of it to stand on)
    let d = sub(p, b.pos), r = len(d);
    if (r > b.R + b.top + 0.4) continue;
    let gr = standR(b, d) + REST;
    if (r >= gr + (was === b ? 2e-4 : 0)) continue;   // (standing, it is still standing a hair over where it rests: carried round on a turning world its place and the ground's part by the last digits, and for a step in some hundreds it was not "on" the ground it had not left)
    const base = b.spin ? add(b.vel, cross(b.spin, d), 1) : b.vel;             // how the ground there is moving: with its world, and round with it as it turns
    const out = [d[0] / r, d[1] / r, d[2] / r], rel = sub(v, base), low = b === planet && gr - REST < b.R + 1e-6;
    // A lake is water as the sea is, at whatever height its ground stands there: met straight on (what comes down
    // on it stops sinking and keeps its way; it does not glance off the lie of the lake's bed, which the data has
    // sloping as often as level), within the sea's limits, with the sea's splash. A ship left on it is held where
    // it is: come down on a lake with its engines off and going across it at less than LAKE_HOLDS, it is stopped
    // where it lands (a lake is small, and its bed in the data is as often a hillside as a floor: nothing is left
    // to slide or skip away down it). Faster than that it skims and slows, as on the sea.
    const lake = b === planet && !low && lakeAt(d) === 1, sea = b === sun || (low && !onIce(d)) || lake;
    let n = out; const d0 = d, r0 = r;
    if (!sea) {                                       // the lie of the ground there: it is pushed out of a slope square to it — off a cliff, not up it
      const e1 = norm(cross(out, Math.abs(out[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), e2 = cross(out, e1), E = 0.05;
      const g1 = (standR(b, add(d, e1, E)) - standR(b, add(d, e1, -E))) / (2 * E), g2 = (standR(b, add(d, e2, E)) - standR(b, add(d, e2, -E))) / (2 * E);
      n = norm([out[0] - e1[0] * g1 - e2[0] * g2, out[1] - e1[1] * g1 - e2[1] * g2, out[2] - e1[2] * g1 - e2[2] * g2]);
      const far = (gr - r) * dot(n, out);
      d = add(d, n, far); r = len(d); gr = Math.max(standR(b, d) + REST, r);   // (and if that leaves it under ground still, straight up)
    }
    let vn = dot(rel, n);
    landingLimits(len(rel));
    // Too fast into it — or, as it first touches, too fast altogether — and it is destroyed. (Never while it is
    // being flown for the visitor: the autopilots keep within these, and are not punished if they should not.)
    const lim = b === sun ? CRASH.sun : sea ? CRASH.sea : CRASH.land, speed = len(rel);
    if (!s.boom && (b === sun || ((-vn > lim[0] || (was !== b && speed > lim[1])) && (s.mode === "manual" || -vn > 2.5 * lim[0])))) {   // (the sun: at any speed)
      s.boom = { t: 0, b, at: into(b, d.map(x => x * gr / r)) }; s.land = null;
      for (let i = 0; i < 3; i++) { p[i] = b.pos[i] + d[i] * gr / r; v[i] = base[i]; }
      s.on = b; s.lock = false; s.pilot = null; s.held = false; s.away = false;
      break;
    }
    if (sea && was !== b && -vn > 0.12) { s.splash = s.t; s.splashK = clamp(-vn / lim[0], 0.15, 1); }   // a splash, as it comes down on the water
    const driving = want[1] > 0 || want[2] > 0, rub = (sea ? SEA_RUB : LAND_RUB)[driving ? 0 : 1];
    if (vn < 0.05 && !driving && dot(n, out) > 0.6 && speed * speed - vn * vn < (lake ? LAKE_HOLDS * LAKE_HOLDS : sea ? 0.004 : 0.02)) { rel[0] = rel[1] = rel[2] = 0; vn = 0; d = d0; r = r0; gr = standR(b, d) + REST; }   // slow enough, on a surface not too steep, with its engines off, it stays where it is on the ground: it is lifted straight back up onto a slope, not out of it and so down it
    for (let i = 0; i < 3; i++) p[i] = b.pos[i] + d[i] * gr / r;
    const grip = Math.exp(-h * rub);                                           // it rolls, or skims, while its engines drive it; and brakes when they do not
    for (let i = 0; i < 3; i++) v[i] = base[i] + (rel[i] - n[i] * Math.min(vn, 0)) * (vn < 0.05 ? grip : 1);
    if (was !== b && s.lock && s.aloft > 1.5) { s.lock = false; dialAt = -1; }   // (come down out of flight onto a world: the engines' lock is let go — a take-off run that skips is not that)
    s.onN = n;
    s.on = b;
  }
  gravity(p, g);
  for (let i = 0; i < 3; i++) v[i] += g[i] * h * 0.5;                            // kick
  airNow(); s.v = len(s.fair > 0 ? sub(v, windAt(p).map(x => x * airy(s.fair))) : v);   // (its speed: in the air, through the air)
}

const ZERO3 = [0, 0, 0];
let onReset = null;                                 // what the readouts do when the page begins again
let frames = 0;                                     // how many frames have been drawn
// The page waits for the real Earth before it begins: until its ground has come and its chart is drawn — a moment,
// as a rule — nothing moves and nothing but the sky is drawn (the title says what it is waiting for). If the Earth
// does not come in LOAD_WAIT seconds, or cannot be had, the page begins anyway, over the stand-in islands.
const LOAD_WAIT = 8, LIFE_WAIT = 1.5, pageBegan = performance.now();
let lifeAsked = -1;                                   // when the first ground was built and the Earth's pictures were not all in yet (seconds from the page's beginning; -1: not so far)
let loading = true, loadedAt = -1;
const groundIn = () => !!nearFrom && nearAge === 0 && !nearQueue.length && !pieces.some(p => p.far === undefined && awayOf(p) < NEAR_REACH + 30);   // the ground round the ship is built
// What the ship is over is built: any of the other planets near enough to be seen as ground has its real ground, all
// of it that is to be shown (todo: what the page itself waits for before it shows any); and round the camera, on
// whatever world, nothing waits to be built — as groundIn has it, by the last look round, which must have been from
// where the camera now is. (Of a planet's far ground only `todo` is asked: the rest of it comes in behind its haze.)
function placeBuilt(){
  for (const b of PLANETS) if (b.land) {
    const far = len(sub(s.pos, b.pos));
    if (b.asked && !b.terra && far < b.hold) return false;   // (its heights are on their way)
    if (b.terra && far < (b.sight ? b.R + b.sight[1] : b.reach[1]) && !(b.pieces && !b.todo)) return false;
  }
  const c = landAt ? landAt.eye : camE;
  if (typeof coarseMade !== "undefined" && coarseMade < moonPieces.length) return false;   // (where the Moon is drawn from afar as a coarse ball: none of that is drawn until all of it is built — see tendLand — and a link that looks at the Moon from the Earth's sky has nothing else of it to wait for)
  return !!nearFrom && Math.hypot(c[0] - nearFrom[0], c[1] - nearFrom[1], c[2] - nearFrom[2]) <= 2 && !nearQueue.length && !pieces.some(p => !p.b.ball && p.far === undefined && awayOf(p) < NEAR_REACH + 30);
}
// Use the time waiting for terrain data to populate the same buffers that planting uses. Never
// hold the loading screen for this, or a flight beginning away from Earth for a library it won't see.
const warmKinds = Object.keys(MAKERS);
let warmKind = 0, warmVariant = 0;
function warmPlants(){
  if (!INST || len(camPos) > PLANET_R + FAR_REACH) return;
  if (!sprayMap) { prepareSprays(); return; }
  if (warmKind === warmKinds.length) return;
  const until = performance.now() + 2;
  do {
    const name = warmKinds[warmKind];
    libShape(name, warmVariant++);
    if (warmVariant === MAKERS[name][0]) { warmKind++; warmVariant = 0; }
  } while (warmKind < warmKinds.length && performance.now() < until);
}
function stillLoading(){
  if (!loading) return false;
  warmPlants();
  const waited = (performance.now() - pageBegan) / 1000;
  if (real === 1 && chart) for (let k = 0; k < 4 && chart; k++) tendChart(20000);     // (its chart is drawn now, while there is nothing else to do)
  let ground = lifeAsked >= 0;                        // (true: the ground is built already, and it is the pictures that are waited for)
  if (!ground && real && !(real === 1 && chart)) {    // …and then the ground the first frame will show, built before it is shown
    const t0 = performance.now();
    for (let k = 0; k < 60 && !ground && performance.now() - t0 < 12; k++) {
      if (!nearQueue.length) nearAge = 45;
      tendLand(false);
      ground = groundIn();
    }
  }
  if (ground && (MORNING || AT_APOLLO || WATCH === "moon") && real === 1 && window.airless && moonIn !== 2) { tendMoon(0, 10); ground = moonIn === 2; }   // (a page that begins on the Moon: its small craters too, ten milliseconds' worth a frame — they are ground, and the ship will be stood on them)
  // …and the Earth's own pictures (the kinds of country, the night lights, the rivers, the land's true colour: see
  // /earth-life.js). They are asked for as soon as the Earth's ground data has come, and made ready while there is
  // still nothing to see: the first frame waits for them, LIFE_WAIT seconds at the most after the ground is built
  // (a picture that has not come by then is taken up in flight, as all of them once were). Asked for by the first
  // frame that drew the Earth, they were made ready under the visitor's eyes: a tenth of a second and more of work
  // in the first half second of flight, which on a phone was eight or ten frames late one after another.
  if (real === 1) lifeNow();
  if (ground && life && life.whole && !life.whole()) { if (lifeAsked < 0) lifeAsked = waited; if (waited - lifeAsked < LIFE_WAIT) ground = false; }
  if (ground || waited > LOAD_WAIT) {
    if (!real) real = 2;                              // (waited long enough: the stand-in it is, for this visit — see realWorlds)
    loading = false; loadedAt = waited; dialAt = -1;
    if (START) reset();                               // (standing on the ground that has now come; or, if it has not, the old beginning over the stand-in)
    begun = true;
    if (real !== 1) console.warn("Pocket Solar System: the real Earth's data " + (real === 2 ? "could not be loaded" : "has not arrived") + "; flying over a stand-in for it.");
  }
  return loading;
}
// While the page is hidden nothing is drawn and nothing runs: the browser stops calling for frames, and this file
// keeps no timer. When it is seen again the time it was away is made up before the next frame (comeBack): the
// worlds are where they would be — they go by the clock, so that costs nothing — and the ship is where what it was
// doing would have taken it.
//   A short time away (AWAY_REAL seconds or less): flown through, step by step, as if it had been watched.
//   Longer: the autopilot, if it was flying, is flown through to its orbit; then —
//   standing on a world, it has been carried round with it;
//   cruising, or the load flight, or anywhere in the Earth's air or on the Earth (where a ship left alone is flown
//     for its visitor after AWAY seconds): it is put on along its course, low over whatever ground is there now;
//   coasting, out of the air: its path is followed under the worlds' gravity in coarse steps (AWAY_ORBIT of them to
//     a turn of its orbit). If the path comes down into the Earth's air, it is flown from there as a ship left
//     alone is. If it comes down on the Moon or the sun faster than can be landed, the ship is lost, and the page
//     has begun again (a line says so); slower, it is standing there.
// No more than AWAY_MOST of time away is counted. The engines' lock is let go.
const AWAY_REAL = 20, AWAY_MOST = 7 * 86400, AWAY_ORBIT = [100, 40], AWAY_STEPS = 400000;
let hiddenAt = null, owed = 0, catching = false, lostAway = false;
const wallNow = () => Date.now() / 1000;
function pageSeen(hidden){
  if (hidden) { if (hiddenAt === null) hiddenAt = wallNow(); }
  else if (hiddenAt !== null) { owed += Math.max(wallNow() - hiddenAt, 0); hiddenAt = null; }
}
document.addEventListener("visibilitychange", () => { backClear(); pageSeen(document.visibilityState === "hidden"); });
function fly(seconds, until){                         // step by step, as if watched; returns the time flown
  let done = 0;
  for (const n = Math.ceil(seconds / 0.05); done < n && !(until && until()); done++) step(0.05);
  return done * 0.05;
}
function ahead(b, d, fwd, reach){                     // the highest ground from here on, some seconds' flying along a way (over the world's datum)
  const surf = q => (b === sun ? sun.R + sun.floor : groundR(b, q)) - b.R, p = [0, 0, 0];
  let top = surf(d);
  for (const tt of [0.3, 0.7, 1.2, 1.8, 2.6, 3.6, 5.0]) { for (let i = 0; i < 3; i++) p[i] = d[i] + fwd[i] * tt * reach; top = Math.max(top, surf(p)); }
  return top;
}
// Put on along its course: over a world, the way it was going over the ground, for so long, at that world's
// cruising speed — a great circle of it, as the world sees it — and left low over what is there, flying on.
function along(b, seconds, stay){
  const d0 = sub(s.pos, b.pos), r0 = len(d0), up0 = d0.map(v => v / r0);
  const base = b.spin ? add(b.vel, cross(b.spin, d0), 1) : b.vel, rel = sub(s.vel, base), vr = dot(rel, up0);
  let hz = sub(rel, up0.map(v => v * vr));
  if (len(hz) < 0.3) hz = sub(s.ax[2], up0.map(v => v * dot(s.ax[2], up0)));
  if (len(hz) < 0.05) hz = cross(up0, s.ax[0]);
  const [H, V] = s.cruise ? cruiseAt(b) : CRUISE_AT[b.name] || cruiseAt(b), q = into(b, up0), w = into(b, norm(hz)), n = cross(q, w);   // in the world's own axes: where over it, which way, and the axis of its great circle
  s.t += seconds; setMoon(s.t);                        // (the worlds go on to where they are now)
  const turnBy = stay ? 0 : (V * seconds / (b.R + H)) % 6.283185307, c = Math.cos(turnBy), sn = Math.sin(turnBy);
  const q1 = [0, 1, 2].map(i => q[i] * c + cross(n, q)[i] * sn), w1 = cross(n, q1);
  const up = stay ? up0 : outof(b, q1), fwd = stay ? norm(hz) : outof(b, w1), high = ahead(b, up.map(v => v * b.R), fwd, V) + H + 0.12, d = up.map(v => v * (b.R + high));
  for (let i = 0; i < 3; i++) { s.pos[i] = b.pos[i] + d[i]; s.vel[i] = (b.spin ? b.vel[i] + cross(b.spin, d)[i] : b.vel[i]) + fwd[i] * V; }
  const right = norm(cross(up, fwd));
  s.ax = [right, cross(fwd, right), fwd]; s.rate = [0, 0, 0]; s.on = null; s.thr = 0; s.acc = 0; s.barrel = null; s.rolled = 0;
  s.hold = null; s.holdA = 0; s.free = false; s.pitched = false; s.seenTop = -9; if (s.cruise) s.cruiseLaw = "";
}
function carried(b, seconds){                         // standing on a world: carried with it
  const q = into(b, sub(s.pos, b.pos)), ax = s.ax.map(a => into(b, a));
  s.t += seconds; setMoon(s.t);
  const d = outof(b, q);
  for (let i = 0; i < 3; i++) { s.pos[i] = b.pos[i] + d[i]; s.vel[i] = b.vel[i] + (b.spin ? cross(b.spin, d)[i] : 0); }
  s.ax = ax.map(a => outof(b, a)); s.rate = [0, 0, 0];
}
// Coasting: its path under the worlds' gravity, in coarse steps (kick, drift, kick). Returns what ended it, if
// anything did, and leaves the time not yet made up in coast.left.
function coast(seconds){
  const p = s.pos, v = s.vel, g = s.g; let left = seconds, n = 0, h = 0;
  gravity(p, g);
  while (left > 1e-9 && n < AWAY_STEPS) {
    if ((n & 63) === 0) {                             // the step: a share of the time a low orbit of the world it is nearest would take from here
      const b = refOf(p), r = len(sub(p, b.pos)), turns = seconds / (6.2832 * Math.sqrt(r * r * r / b.mu));
      h = 6.2832 * Math.sqrt(r * r * r / b.mu) / clamp(AWAY_STEPS / Math.max(turns, 1e-9), AWAY_ORBIT[1], AWAY_ORBIT[0]);
    }
    const k = Math.min(h, left);
    for (let i = 0; i < 3; i++) { v[i] += g[i] * k * 0.5; p[i] += v[i] * k; }
    s.t += k; left -= k; n++; setMoon(s.t); gravity(p, g);
    for (let i = 0; i < 3; i++) v[i] += g[i] * k * 0.5;
    if (typeof PLANETS !== "undefined") for (const b of PLANETS) if (b.fly && Math.hypot(p[0] - b.pos[0], p[1] - b.pos[1], p[2] - b.pos[2]) < b.R + (AIR_TOP - 6) * flyOf(b).air) { coast.left = left; return b; }
    if (moon.fly && Math.hypot(p[0] - moon.pos[0], p[1] - moon.pos[1], p[2] - moon.pos[2]) < moon.R + (AIR_TOP - 6) * flyOf(moon).air) { coast.left = left; return moon; }   // (the Moon, the same)
    const r = len(p);
    if (r < PLANET_R + AIR_TOP - 6) { coast.left = left; return planet; }
    for (const b of OTHERS) {
      if (b.ghost) continue;
      const d = sub(p, b.pos), rb = len(d);
      if (rb < b.R + b.top + 0.4 && rb < (b === sun ? sun.R + sun.floor : groundR(b, d)) + REST) { coast.left = left; return b; }
    }
  }
  coast.left = 0;
  return null;
}
function comeBack(away){
  catching = true;
  let left = Math.min(away, AWAY_MOST);
  const lose = more => { s.t += more; setMoon(s.t); reset(); if (onReset) onReset(); lostAway = true; };
  if (left <= AWAY_REAL) fly(left);
  else {
    s.lock = false; s.keys = {}; s.ptr = null; s.stick = null; s.land = null; s.idle += left;
    if (s.mode === "intro") left -= fly(Math.min(left, 12), () => s.mode !== "intro");
    if (s.boom) { s.t += left; setMoon(s.t); reset(); if (onReset) onReset(); left = 0; }   // (an explosion it was hidden from: the page has begun again)
    if (s.pilot && left > 0) {                         // the autopilot: flown through to its orbit (it has never been more than a few minutes getting there)
      left -= fly(Math.min(left, 300), () => !s.pilot);
      if (s.pilot && left > 0) { const b = s.pilot, d = norm(sub(s.pos, b.pos)), w = norm(cross(b.spin && len(b.spin) > 0 ? b.spin : POLE.map(x => -x), d)), r = standoff(b), vc = Math.sqrt(b.mu / r);
        for (let i = 0; i < 3; i++) { s.pos[i] = b.pos[i] + d[i] * r; s.vel[i] = b.vel[i] + w[i] * vc; } s.pilot = null; s.held = false; s.arrived = { b, t: s.t }; }
    }
    if (left > 0 && !s.boom) {
      const b = sphereOf(s.pos), low = refOf(s.pos) === AW && s.fair > 0.004;   // (in the Earth's air: where a ship left alone is flown for its visitor)
      if (s.on && (!FLIES(s.on) || s.stay)) carried(s.on, left);   // (standing on the Moon; or set down on the Earth to watch, and left there)
      else if (s.cruise && b) along(b, left);
      else if (!s.touched) along(planet, left, true);   // (the load flight keeps its place at the sunset, and the Earth turns under it)
      else if (low || (s.on && FLIES(s.on))) along(s.on || AW, left);
      else {
        CRASH.land = CRASH.hard; CRASH.sea = CRASH.wet;   // (come down while nobody was there: the plain limits)
        const hit = coast(left);
        if (hit && FLIES(hit)) { AW = hit; along(hit, coast.left); }
        else if (hit) {
          const d = sub(s.pos, hit.pos), r = len(d), rel = sub(s.vel, hit.spin ? add(hit.vel, cross(hit.spin, d), 1) : hit.vel), lim = hit === sun ? CRASH.sun : CRASH.land;
          if (hit === sun || -dot(rel, d) / r > lim[0] || len(rel) > (lim[1] || 1e9)) lose(coast.left);   // (the sun: any touch)
          else { const gr = (hit === sun ? sun.R + sun.floor : groundR(hit, d)) + REST; for (let i = 0; i < 3; i++) s.pos[i] = hit.pos[i] + d[i] * gr / r; s.on = hit; carried(hit, coast.left); }
        }
      }
    }
    setMoon(s.t); gravity(s.pos, s.g);
    airNow(); s.acc = 0;
    camAx = s.ax.map(a => a.slice()); camYaw = null; camLift = 0; trailLive = 0; dialAt = -1;
    if (s.mode !== "intro") fly(0.5);                  // (a moment's flying, so that the first frame seen is of a ship already settled in what it is doing)
  }
  catching = false;
}
// The picture the ship's shadow is read from (see SHIP_SHADE): the solid ship drawn flat, white on nothing, as the
// sun sees it, and its smaller copies made. Drawn at a frame's beginning, before anything is drawn to the page; only
// by day over ground that asks for that shadow (the Moon's close ground; a planet's own ground, where no cloud hides
// the sun; the Earth's: shipSh.by, the world; shipSh.k, how much of it there is, less than all only under a low sun
// on the Earth); and only when the sun has moved in the ship's own axes: not for a ship that stands. shipSh.x, y, z: where a place in the model is across the picture, up it, and along the
// ray (SHIP_SHADE's u_shipX, u_shipY, u_shipZ), as the picture was last drawn. shipSh.ok: there is a shadow this frame.
const PIC_VS = `attribute vec3 a_p; uniform vec4 u_x, u_y;
void main(){ gl_Position = vec4(2.0 * (dot(a_p, u_x.xyz) + u_x.w) - 1.0, 2.0 * (dot(a_p, u_y.xyz) + u_y.w) - 1.0, 0.0, 1.0); }`;
const PIC_FS = `precision mediump float; void main(){ gl_FragColor = vec4(1.0); }`;
const shipSh = { x: new Float32Array(4), y: new Float32Array(4), z: new Float32Array(4), d: [9, 9, 9], job: null, P: undefined, tex: null, fbo: null, ok: false, by: null, k: 1 };
function shipPicture(){
  shipSh.ok = false;
  if (s.boom || !s.shipAx || catching) return;
  let by = moonClose && moonProg === moonClose && len(sub(s.pos, moon.pos)) - moon.R <= 6 ? moon : null;
  if (!by) for (const b of PLANETS) if (b.solid && b.land && !b.cloud && !b.ghost && !b.of && len(sub(s.pos, b.pos)) - b.R <= 6) by = b;   // (one of the other planets, its ground built: not Venus, whose cloud lets no sun through; nor a moon of one or the station, whose programs do not ask)
  if (!by && SHADE_OK && len(sub(s.pos, planet.pos)) - planet.R <= 9) by = planet;   // (the Earth: its highest ground is 2.6 over its sea)
  if (!by) return;                                     // (no ground near that asks for it; or too high for a shadow)
  const at = sub(s.pos, by.pos), far = len(at), toSun = norm(sub(sun.pos, s.pos));
  if (dot(toSun, at) < -0.3 * far) return;             // (night there)
  shipSh.by = by; shipSh.k = by === planet ? sstep(SHADE_LOW[0], SHADE_LOW[1], dot(toSun, at) / far) : 1;
  if (shipSh.k <= 0) return;                           // (the sun too low for one)
  if (shipSh.P === undefined) {                         // its program, made without a frame waiting for it
    if (gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) <= SHADE_UNIT) { shipSh.P = null; return; }   // (the picture is read in a fragment shader: it is the fragment shader's units that count)
    if (!shipSh.job) shipSh.job = later(PIC_VS, PIC_FS, ["a_none", "a_p"]);   // (its corners are read as attribute 1: attribute 0 is left as the sky has it)
    shipSh.P = shipSh.job.done(); if (shipSh.P === undefined) return;
    shipSh.job = null;
  }
  if (!shipSh.P) return;
  if (!shipSh.tex) {
    shipSh.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + SHADE_UNIT); gl.bindTexture(gl.TEXTURE_2D, shipSh.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SHADE_N, SHADE_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);
    shipSh.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, shipSh.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shipSh.tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) shipSh.P = null;   // (it cannot be drawn into: no shadow)
    gl.bindFramebuffer(gl.FRAMEBUFFER, sky.framebuffer); gl.activeTexture(gl.TEXTURE0);
    if (!shipSh.P) return;
  }
  shipSh.ok = true;
  const d = toLocal(s.shipAx, toSun);                  // toward the sun, in the model
  if (Math.abs(d[0] - shipSh.d[0]) + Math.abs(d[1] - shipSh.d[1]) + Math.abs(d[2] - shipSh.d[2]) < 1e-4) return;   // (as it was drawn: it stands)
  shipSh.d = d;
  const X = norm(cross(Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [0, 0, 1], d)), Y = cross(d, X), k = 0.5 / SHADE_R;
  for (let q = 0; q < 3; q++) { shipSh.x[q] = X[q] * k; shipSh.y[q] = Y[q] * k; shipSh.z[q] = -d[q] * SCALE; }
  shipSh.x[3] = 0.5 - dot(SHIP_MID, X) * k; shipSh.y[3] = 0.5 - dot(SHIP_MID, Y) * k;
  shipSh.z[3] = SCALE * (dot(SHIP_MID, d) + Math.abs(d[0]) * SHIP_HALF[0] + Math.abs(d[1]) * SHIP_HALF[1] + Math.abs(d[2]) * SHIP_HALF[2]);
  // (what is changed for it is put back as it was found: the sky draws next, and has its own program, its own corners and its own state)
  const prog = gl.getParameter(gl.CURRENT_PROGRAM), buf = gl.getParameter(gl.ARRAY_BUFFER_BINDING), blend = gl.isEnabled(gl.BLEND), cull = gl.isEnabled(gl.CULL_FACE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shipSh.fbo); gl.viewport(0, 0, SHADE_N, SHADE_N);
  gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(shipSh.P.p); gl.uniform4fv(shipSh.P.u.x, shipSh.x); gl.uniform4fv(shipSh.P.u.y, shipSh.y);
  gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 0);
  drawHull();
  gl.disableVertexAttribArray(1);
  gl.bindFramebuffer(gl.FRAMEBUFFER, sky.framebuffer); gl.viewport(0, 0, cv.width, cv.height);
  gl.activeTexture(gl.TEXTURE0 + SHADE_UNIT); gl.bindTexture(gl.TEXTURE_2D, shipSh.tex); gl.generateMipmap(gl.TEXTURE_2D); gl.activeTexture(gl.TEXTURE0);
  if (blend) gl.enable(gl.BLEND); if (cull) gl.enable(gl.CULL_FACE);
  gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
}
// …and what a program that has SHIP_SHADE is told of it. One of another file's (a planet's ground, what stands on
// it): its places are told from origin, in the axes toFrame turns one of the system's vectors into. (where: the
// uniform its place goes to, if not u_ship; null, and nothing is told.)
function shipTellAt(g, U, origin, toFrame, where){
  if (where === undefined) where = U.ship;
  if (!where) return;
  if (!shipSh.ok) { g.uniform4f(where, 0, 0, 0, 0); return; }   // (no picture: the sampler is left where it is, and is not read)
  const at = toFrame(sub(add(s.pos, norm(sub(s.pos, shipSh.by.pos)), footLift), origin));   // (where it is drawn: lifted off any foot that would be under the ground, see feetClear)
  g.uniform4f(where, at[0], at[1], at[2], shipSh.k);
  g.uniform1i(U.shipPic, SHADE_UNIT);
  g.activeTexture(g.TEXTURE0 + SHADE_UNIT); g.bindTexture(g.TEXTURE_2D, shipSh.tex); g.activeTexture(g.TEXTURE0);
  for (let i = 0; i < 3; i++) { const a = toFrame((s.shipAx || s.ax)[i]); shipM[i] = a[0] / SCALE; shipM[3 + i] = a[1] / SCALE; shipM[6 + i] = a[2] / SCALE; }
  g.uniformMatrix3fv(U.shipAx, false, shipM); g.uniform4fv(U.shipX, shipSh.x); g.uniform4fv(U.shipY, shipSh.y); g.uniform4fv(U.shipZ, shipSh.z);
}
// One of the Moon's ground's, in the Moon's own axes.
function shipTell(P){
  if (!P.u.ship) return;
  const at = into(moon, sub(s.pos, moon.pos)), k = 1 + footLift / len(at);   // (where it is drawn: lifted off any foot that would be under the ground, see feetClear)
  gl.uniform4f(P.u.ship, at[0] * k, at[1] * k, at[2] * k, shipSh.ok ? 1 : 0);
  if (!shipSh.ok) return;                               // (no picture: the sampler is left where it is, and is not read)
  gl.uniform1i(P.u.shipPic, SHADE_UNIT);
  gl.activeTexture(gl.TEXTURE0 + SHADE_UNIT); gl.bindTexture(gl.TEXTURE_2D, shipSh.tex); gl.activeTexture(gl.TEXTURE0);
  for (let i = 0; i < 3; i++) { const a = into(moon, (s.shipAx || s.ax)[i]); shipM[i] = a[0] / SCALE; shipM[3 + i] = a[1] / SCALE; shipM[6 + i] = a[2] / SCALE; }
  gl.uniformMatrix3fv(P.u.shipAx, false, shipM); gl.uniform4fv(P.u.shipX, shipSh.x); gl.uniform4fv(P.u.shipY, shipSh.y); gl.uniform4fv(P.u.shipZ, shipSh.z);
}
function step(dt){
  if (hiddenAt !== null && !catching) return;        // (hidden: nothing is flown; it is made up when the page is seen again)
  if (owed > 0 && !catching && !loading) { const away = owed; owed = 0; if (!placing) comeBack(away); }   // (a page hidden while a link's picture was held has nothing to make up: nothing was flying, and the place opens as it was set — see `placing`)
  if (!catching) frames++;
  if (stillLoading() || placing) dt = 1e-6;          // (…or a link's picture is held — see `placing`: nothing moves under the veil, so the place opens as it was set)
  const W = innerWidth, H = innerHeight;
  deepFx = driveNow();                                   // (the autopilot's deep-space drive, as it is seen: see driveNow)
  dist = (0.75 + 0.14 * s.boost + (deepFx ? deepFx.back : 0)) * Math.max(1, 0.80 / (W / H)) * lensK;   // narrow screens: stand further back so the wings fit (and under the deep-space drive, a little further; and out of the air, by as much as the lens is longer: see lensSet)
  const t0 = s.t;
  if (s.boom) {
    // Destroyed: nothing is flown. The wreck's place stays with the world it struck; the camera holds on it; and
    // after a moment the screen fades, and the page begins again as it began.
    const bm = s.boom, d = outof(bm.b, bm.at);
    bm.t += dt; s.t += dt; setMoon(s.t);
    for (let i = 0; i < 3; i++) { s.pos[i] = bm.b.pos[i] + d[i]; s.vel[i] = bm.b.vel[i] + (bm.b.spin ? cross(bm.b.spin, d)[i] : 0); }
    want[0] = want[1] = want[2] = 0; s.push[0] = s.push[1] = s.push[2] = 0; s.thr = 0;   // (its keys are not read while it is a wreck; which of them are still down when it is put back is what reset() wants to know)
    gravity(s.pos, s.g); airNow(); s.v = 0;
    if (bm.t >= BOOM_T[1]) { reset(); if (onReset) onReset(); }
  } else {
  pilot(dt);
  s.drop += (0 - s.drop) * Math.min(1, dt * 2.2);
  if (s.mode === "intro") {
    // the opening dive is flown on rails: straight down its line, at a steady speed
    for (let i = 0; i < 3; i++) s.pos[i] += s.vel[i] * dt;
    s.t += dt; setMoon(s.t); gravity(s.pos, s.g);
    const r = len(s.pos), up = s.pos.map(v => v / r);
    airNow(); s.v = 1.5 * CRUISE;
    want[0] = want[1] = 0; want[2] = 0.5; s.push[1] = 0; s.push[2] = 0.5 * MAIN;
  } else {
    s.acc = Math.min(s.acc + dt, 0.1);
    while (s.acc >= STEP && !s.boom) { tick(STEP); s.acc -= STEP; }
  }
  }
  // Standing on a world with nothing asked of its engines, they are off: no glow in the nozzles, no wash under it.
  // (s.lit: 1 running … 0 off. They are off from the frame it stands at rest, however it came to stand — put
  // there, set down, or the page begun again — and they come up again smoothly when thrust is asked for. A skim or
  // a bounce is not standing: the ship is moving.)
  {
    const b = s.on, asked = want[1] > 0.01 || Math.abs(want[2]) > 0.01 || s.mode === "intro";
    let still = false;
    if (b && !asked && !s.boom) { const d = sub(s.pos, b.pos), base = b.spin ? add(b.vel, cross(b.spin, d), 1) : b.vel; still = len(sub(s.vel, base)) < 0.08; }
    s.parked = still ? s.parked + dt : 0;
    if (still || (s.stay && !asked)) { s.lit = 0; if (s.stay) s.boost = 0; } else s.lit += (1 - s.lit) * Math.min(1, dt * 6);   // (standing at rest with nothing asked of its engines, it shows no light in its nozzles and blows nothing about: from that frame, however it came to stand. A ship put somewhere to stand is so from its first frame, before it has settled the last hair onto the ground, and whatever its engines were doing where it was)
    // The main engines are shut down while the retro boosters brake the ship, and while the lift engines carry it
    // with no thrust asked: their nozzles go dark, and stay dark until thrust is next asked of them.
    if (want[2] > 0.01 || s.mode === "intro") s.mainsOn = true; else if (want[2] < -0.01 || want[1] > 0.01 || s.parked > 0.3) s.mainsOn = false;   // (and while it is parked: lifted off a cold stand, its main nozzles do not glow for a moment first)
    s.mains = s.mains === undefined ? 1 : s.mains + ((s.mainsOn === false ? 0 : 1) - s.mains) * Math.min(1, dt * 4);
    s.aloft = b ? 0 : s.aloft + dt;
  }
  const simDt = s.t - t0;                              // how much time the ship's own motion has just been taken through (whole steps of the physics)
  const at = refOf(s.pos), up = norm(sub(s.pos, at.pos)), A = s.ax;
  s.boost += (clamp(s.mode === "intro" ? 0.5 : s.thr, 0, 1) - s.boost) * Math.min(1, dt * 5);
  for (let i = 0; i < 3; i++) {
    let ask = s.boom || s.mode === "intro" || s.on ? 0 : clamp((turn[i] * TURN[i] - s.rate[i]) / TURN[i], -1, 1);
    if (i === 2 && s.barrel) ask = s.barrel.dir * (s.barrel.f < 0.22 ? 1 : s.barrel.f > 0.78 ? -1 : 0);   // (a barrel roll: started, and stopped)
    s.rcs[i] += (ask - s.rcs[i]) * Math.min(1, dt * 18);
  }   // (the flames show how far open the engines are)
  // a barrel roll: one full turn about a line beside the flight path, so the ship corkscrews — swinging up and
  // over to that side — and ends a little way across from where it began
  const swing = [0, 0, 0];
  if (s.barrel) {
    const b = s.barrel, f0 = b.f, f = b.f = Math.min(1, (b.t += dt) / ROLL_T);
    const ease = x => x * x * x * (x * (6 * x - 15) + 10);
    const side = x => ROLL_SIDE * (x - Math.sin(6.2832 * x) / 6.2832), rise = x => ROLL_RISE * Math.pow(Math.sin(Math.PI * x), 2);
    s.rolled = b.dir * 6.2832 * ease(f);
    const ds = b.dir * (side(f) - side(f0)), dr = rise(f) - rise(f0);
    for (let i = 0; i < 3; i++) swing[i] = A[0][i] * ds + A[1][i] * dr;
    if (f >= 1) { s.barrel = null; s.rolled = 0; }
    if (!s.on) for (let i = 0; i < 3; i++) s.pos[i] += swing[i];
  }
  for (let i = 0; i < 3; i++) s.lag[i] = (s.lag[i] + 0.7 * swing[i]) * Math.exp(-dt * 1.6);
  s.shipAx = s.rolled ? [spin(A[0], A[2].map(v => v * -s.rolled)), spin(A[1], A[2].map(v => v * -s.rolled)), A[2]] : A;
  lampTend();
  lampGlow = clamp(lampGlow + (s.lamps ? dt / 0.4 : -dt / 0.2), 0, 1);   // (the lamps: 0.4 s coming up, 0.2 going out)
  // The ship's wash, for what grows under it: where it is now, and where it was a moment ago, fading.
  if (s.t - wakeAt[1] > 0.15) { wake.copyWithin(4, 0, 28); wakeAt.copyWithin(1, 0, 7); wakeBlow.copyWithin(1, 0, 7); }
  { const q = into(planet, s.pos); wake[0] = q[0]; wake[1] = q[1]; wake[2] = q[2]; } wakeAt[0] = s.t;   // (in the planet's own axes, as its ground and its sea are)
  wakeBlow[0] = 0.55 * s.lit + 0.75 * s.boost + 2.6 * s.splashK * Math.exp(-(s.t - s.splash) / 0.35);   // (how hard it blows: its engines' wash — none, standing with them off — and any splash it has just made)
  for (let i = 0; i < 8; i++) wake[i * 4 + 3] = wakeBlow[i] * Math.exp(-(s.t - wakeAt[i]) / 0.40);

  // ── chase camera: behind and a little above, swinging round after the ship ──
  // Its own sense of where the ship points lags the ship's. With a hand on the ship it follows the ship's attitude
  // whatever that is; hands off, it keeps its head up, and turns a way toward the sun to put the sunset in the frame.
  // While the autopilot flies, it looks to the world it is flying to, so the ship is seen to turn about and burn.
  const level = s.mode === "manual" ? 0 : 1;
  const wantUp = norm(add(A[1].map(v => v * (1 - 0.78 * level)), up, 0.78 * level));
  const dive = dot(A[2], up);
  let wantF = level ? norm(add(A[2], up, -0.65 * dive)) : A[2];   // …and looks along the ship's way more than down its nose
  {
    // The higher it flies the further the horizon sinks, so the camera looks down after it — at the planet from
    // orbit, at the moon from over it — until the world is far behind, and it looks where the ship is going.
    // (With a hand on the ship too, once it is out of the air and flying across the world, not at it or away from
    // it: a ship in orbit is seen over what it is in orbit of. It is the camera that leans, not the ship.)
    const rr = len(sub(s.pos, at.pos)), edge = at === planet ? Math.min(rr, PLANET_R + TOP - SEA) : at.R, across = Math.sqrt(Math.max(0, 1 - dot(wantF, up) * dot(wantF, up)));
    // (…and not all the way round a flip end over end. The lean goes by where the nose points, and fades as the nose
    // swings up or down away from across the world; in a flip it came back on and went off again twice a turn, so
    // the picture ran ahead of the ship with the world behind, hung with it in view, and twice a turn stood still or
    // went back. Once the nose has swung right out of it the lean now stays off for as long as the nose goes on
    // swinging up or down, and comes back, eased, when it is held. A dive, a climb, a roll, a yaw: as before.)
    { const pa = Math.asin(clamp(dive, -1, 1)); if (leanAt !== null && dt > 1e-4) leanRate += (Math.abs(pa - leanAt) / dt - leanRate) * Math.min(1, dt / 0.35); leanAt = pa;
      if (across < 0.30) leanOut = true; else if (leanRate < 0.20) leanOut = false; leanBack = leanOut ? 0 : Math.min(1, leanBack + dt / 0.8); }
    const lean = level ? 1 : (1 - sstep(0.02, 0.10, s.fair)) * sstep(0.30, 0.65, across) * leanBack;
    const tilt = 0.8 * Math.acos(Math.min(1, edge / rr)) * (1 - sstep(2 * at.R, 5 * at.R, rr - at.R)) * lean;
    if (tilt > 1e-4 && across > 0.05) wantF = spin(wantF, norm(cross(up, wantF)).map(v => v * tilt));
  }
  // (…but not while that would show the ship's BELLY. By the world it is leaving the autopilot holds the ship level
  // over that world, top away from it, and climbs out on its lift engines; where the far world lies about the way
  // the ship's top points — leaving Mars for the Earth, six and a half seconds of every departure — a camera turned
  // to the far world looked straight at the ship's underside. There, and only by the world being left (the same 2.6
  // of its radii the autopilot itself goes by), the camera keeps the view it has of any ship in orbit: behind and
  // above, along its way, the world falling away under it. It turns to the far world as the ship's nose does, when
  // its top is no longer toward it. Where the top is not toward the far world (leaving the Earth for the Moon, most
  // days) and coming to the world it is bound for, it looks to that world as it always has. (Tried and not kept:
  // by distance alone, which hid the Moon for most of a minute leaving the Earth; and looking to the far world
  // across the ship's own level, which showed the ship from in front on some legs.)
  if (s.mode === "pilot" && s.pilot) { const to = sub(s.pilot.pos, s.pos), tl = len(to), far = tl - standoff(s.pilot), by = at !== s.pilot && at.mu ? (1 - sstep(2.2 * at.R, 2.6 * at.R, len(sub(s.pos, at.pos)))) * sstep(0.45, 0.8, dot(A[1], to) / tl) : 0; if (far > 6 && by < 1) { const look = norm(add(to.map(v => v / tl), up, 0.25)); wantF = by > 0 ? norm(add(wantF.map(v => v * by), look, 1 - by)) : look; } }
  let cf = norm(add(camAx[2], sub(wantF, camAx[2]), Math.min(1, dt * 2.2))), cu = norm(add(camAx[1], sub(wantUp, camAx[1]), Math.min(1, dt * 2.0)));
  const cr = norm(cross(cu, cf)); cu = cross(cf, cr);
  camAx = [cr, cu, cf];
  // hands off in the air: how far round toward the sun the camera stands
  let yawWant = 0;
  if (s.mode === "cruise") yawWant = cruiseView === "side" ? SIDE_YAW : 0;   // cruising: from right behind, or from abeam, as the visitor has it
  else if (level && s.fair > 0.02 && s.mode !== "pilot") {
    const az = Math.atan2(dot(SUN_DIR, cr), dot(SUN_DIR, cf)), half = Math.atan(0.5 * (W / H) / cam.focal);   // where the sun is, round from the nose; and half the width of the view
    yawWant = Math.sign(az) * clamp(Math.abs(az) - 0.80 * half, 0, 1.45);
    // (untouched, flying west into the sunset: it stands a little round to the right, which puts the sun ahead and to the left of the ship)
    if (s.mode === "auto" && Math.abs(az) < 0.7) yawWant = az + (s.stood ? Math.min(SUN_LEFT, 0.55 * half) : SUN_LEFT);   // (on a wide screen, with the sun where the load flight keeps it, not at all: the ship is seen from right behind. Begun standing, in a narrow window: not so far left that the sun is at the frame's edge, or over it)
   // (on a wide screen, with the sun where the load flight keeps it, not at all: the ship is seen from right behind)
  }
  // At its station by a moon no bigger than itself the camera stands round the ship so that the rock is seen BESIDE
  // the ship, a ship's width of sky between them, whichever way the ship happens to point: it goes by where the
  // moon is (the side it is already on, kept while the ship is by it), not by the nose. (Unless the moon is nearly
  // straight over or under the ship: then it is clear of it already.)
  // (Round the camera's OWN upright, not the world's: by such a moon "up" is the line from the moon through the ship,
  // and a turn about that only rolls the picture.)
  { const m = s.mode !== "cruise" ? sphereOf(s.pos) : null; let want = 0;
    if (m && m.of && !m.mu) { const to = sub(m.pos, s.pos), D = len(to);
      if (Math.abs(dot(to, cu)) < 0.8 * D) { const az = Math.atan2(dot(to, cr), dot(to, cf)), half = Math.atan(0.5 * (W / H) / cam.focal); if (!moonSide) moonSide = az < 0 ? -1 : 1; want = az - moonSide * Math.min(0.44, 0.75 * half) * (dist + D) / D; } }
    else moonSide = 0;
    moonYaw += (want - moonYaw) * Math.min(1, dt * 0.9); if (Math.abs(moonYaw) < 1e-4 && !want) moonYaw = 0; }
  camYaw += (yawWant - camYaw) * Math.min(1, camYaw === null ? 1 : dt * (s.t - camSwing < 2.2 ? 3.2 : 0.5));   // (sent round to another view, or back from one: briskly, about a second)
  const round = up.map(v => v * (camYaw + camSide)), vu = spin(cu, round), vf = moonYaw ? spin(spin(cf, round), vu.map(v => v * moonYaw)) : spin(cf, round), vr = cross(vu, vf);   // (round the ship: about straight up, so the horizon stays level)
  const tip = camTilt ? vr.map(v => v * camTilt) : null, vfT = tip ? spin(vf, tip) : vf, vuT = tip ? spin(vu, tip) : vu;   // (its boom tipped about its own right, the view with it: the ship keeps its place in the picture. Not tipped, these are vf and vu themselves)
  const boomF = vfT, lookF = spin(vfT, vr.map(v => v * LOOK_DOWN)), lookU = cross(lookF, vr);
  // From the side (cruising): a little nearer, and the ship a little ahead of the middle of the picture.
  sideOn += ((s.mode === "cruise" && cruiseView === "side" ? 1 : 0) - sideOn) * Math.min(1, dt * 2.5);
  const slim = clamp((0.9 - W / H) / 0.45, 0, 1), near = 0.22 - 0.5 * slim;   // (on a tall narrow screen: further off, so that the whole ship is in it)
  camPos = [0, 1, 2].map(i => s.pos[i] - s.lag[i] - dist * camFar * (1 - near * sideOn) * boomF[i] + CAM_UP * (1 - 0.35 * sideOn) * vuT[i] - 0.03 * (1 - slim) * dist * sideOn * vr[i]);
  if (deepFx && deepFx.lurch) { const high = len(sub(s.pos, at.pos)) - at.R, lg = window.driveFx.lag(A[2], vf, dist, up, high); camPos = sub(camPos, lg); if (deepFx.lurch > 0) camPos = add(camPos, up, 0.16 * len(lg) * (1 - sstep(3, 10, high))); }   // (low over a world the camera also rises as it is left behind, a sixth as far: left at its own height among trees or behind a rise, they stood between it and the ship)   // (the deep-space drive lights: the ship leaps away along its nose and the camera is left behind, for a moment: see /drive.js. It is before the lines that keep the camera out of the ground)
  // Standing off to one side, ground may rise between the camera and the ship: the camera is lifted until it sees over it.
  let lift = 0;
  if (Math.abs(camYaw + camSide) > 0.3 && at !== sun) for (const tt of [0.25, 0.5, 0.75]) {
    const q = [0, 1, 2].map(i => camPos[i] + (s.pos[i] - camPos[i]) * tt - at.pos[i]), over = groundR(at, q) + 0.05 - len(q);
    if (over > 0) lift = Math.max(lift, over / (1 - tt));
  }
  camLift += (Math.min(lift, 3) - camLift) * Math.min(1, dt * 5);
  if (camLift > 1e-4) camPos = add(camPos, up, camLift);
  for (const b of WORLDS) {              // the camera does not go into the ground either
    if (b.ghost) continue;
    const d = sub(camPos, b.pos), r = len(d);
    if (r < b.R + b.top + 0.3) { const gr = Math.max(groundR(b, d), standR(b, d)) + 0.06; if (r < gr) camPos = add(b.pos, d, gr / r); }   // (over the ground as it is drawn, too)
  }
  let view = [vr, lookU, lookF];
  if (camHeld) {                                      // (left standing: where it was put down, carried round with its world; it looks at the ship, its head up)
    const at = outof(camHeld.b, camHeld.at);
    camPos = add(camHeld.b.pos, at, 1);
    const f = norm(sub(s.pos, camPos)), r = cross(norm(at), f);   // (its head up: the camera's own vertical, on the world it stands on)
    if (len(r) > 0.05 || !camHeld.right) camHeld.right = len(r) > 1e-6 ? norm(r) : vr;   // (the ship straight over it, or under it: the way it was last turned is kept)
    const u = norm(cross(f, camHeld.right));
    view = [cross(u, f), u, f];
  }
  cam.focal = lensSet(W, H);                            // the engines, and sheer speed, widen the view (and the deep-space drive: wider as it lights, and a little wider while it burns); out of the air it is narrower
  screenView = view;
  // A subpixel rotation of the render view samples every pass at the same
  // place. Flight, picking and the HUD keep their steady camera.
  if (sky.jitter) {
    const units = 1 / (cam.focal * cv.height * sky.view.visH);
    const f = norm(add(add(view[2], view[0], sky.jitter[0] * units), view[1], sky.jitter[1] * units));
    const r = norm(cross(view[1], f));
    view = [r, cross(f, r), f];
  }
  // the local frame at the camera — east, up, north — in which the sky is drawn
  const cl = len(camPos), lu = camPos.map(v => v / cl), le = norm(cross(Math.abs(lu[1]) < 0.99 ? [0, 1, 0] : [1, 0, 0], lu)), ln = cross(lu, le), L = [le, lu, ln];
  for (let a = 0; a < 3; a++) for (let i = 0; i < 3; i++) { cam.m[a * 3 + i] = dot(view[a], L[i]); cam.local[a * 3 + i] = L[a][i]; camW[a * 3 + i] = view[a][i]; }
  camView = view;
  cam.pos = camPos; cam.alt = cl - PLANET_R + SEA;
  cam.posB = into(planet, camPos);
  for (let a = 0; a < 3; a++) { const q = into(planet, L[a]); cam.localB[a * 3] = q[0]; cam.localB[a * 3 + 1] = q[1]; cam.localB[a * 3 + 2] = q[2]; }
  const toSun = norm(sub(sun.pos, camPos)), toMoon = sub(moon.pos, camPos);
  sky.sunDir = [dot(toSun, le), dot(toSun, lu), dot(toSun, ln)];
  cam.moon = [dot(toMoon, le), dot(toMoon, lu), dot(toMoon, ln), MOON_R - 0.4 * MOON_GREW];
  cam.sun = sun.R / Math.max(len(sub(sun.pos, camPos)), 1.02 * sun.R);
  cam.sunFx = sunReady() ? sstep(sky.layer.peak + 1.5, sky.layer.peak + 13, cam.alt) : 0;
  moonShadow(L);
  // The real stars (/stars.js) and the aurora (/aurora.js), where the page has them: what they are told this frame.
  // The stars are shown out of the air, or by night (sky.night: as the sky itself has it, here); the sky leaves
  // its own out then. Under the cloud base either of them calls for the sky to be drawn in three goes — sky, they,
  // cloud — so that the cloud hides them (cam.behind).
  {
    const space = sstep(sky.layer.peak + 1.5, sky.layer.peak + 13, cam.alt);
    cam.starFx = starsReady() ? 1 : 0;
    starP.show = Math.max(space, sky.night || 0, 0.7 * (1 - sstep(0, 0.04, shade.seen))); starP.air = airAt(cl - PLANET_R); starP.up = lu; starP.dip = Math.acos(Math.min(1, PLANET_R / cl));
    starP.sun = toSun; starP.glare[0] = 0.10 - 0.055 * space; starP.glare[1] = 0.55 - 0.465 * space; starP.time = s.t;
    starP.sunSize = cam.sun; starP.sunSeen = cam.sunFx * sunP.visible;   // (the sun's glare in the eye, which washes the sky out round it: how large the sun is from here, and how much of it is in view — as the worlds' own glare has it, a frame behind)
    starP.scale = sky.cv.width / Math.max(1, sky.cv.clientWidth);
    auroraSeen = false;
    if (auroraReady()) {
      fxLens();
      for (let i = 0; i < 3; i++) { auroraP.center[i] = planet.pos[i] - camPos[i]; for (let a = 0; a < 3; a++) auroraP.earth[a * 3 + i] = planet.ax[a][i]; }
      auroraP.time = s.t; auroraP.sun = SUN_DIR;
      try { auroraSeen = !!window.auroraFx.visible(auroraP); } catch (e) { auroraSeen = false; }
    }
    cam.behind = cam.alt < BASE && ((cam.starFx > 0 && starP.show > 0.004) || auroraSeen);
  }   // out of the air the sun is drawn as a world (see drawSun): as the sky's own goes, that one comes
  // how near the nearest ground is, and how far the furthest thing: the depths the scene is drawn between
  let hNear = Math.min(cl - PLANET_R, len(toMoon) - MOON_R);
  for (const b of PLANETS) hNear = Math.min(hNear, len(sub(b.pos, camPos)) - b.R);   // (by one of the other planets, that planet's ground)
  nearPlane = clamp(NEAR + 0.05 * (hNear - 3), NEAR, 0.3);
  farPlane = Math.max(cl + PLANET_R + 20, len(toMoon) + MOON_R + 20, len(sub(sun.pos, camPos)) + 2.5 * sun.R);
  readout(); hudDraw();
  if (!catching) tendLand(tendChart(s.t < 0.5 ? 8000 : 20000) || (s.t < 0.05 && !placing));   // (the first frame has the page's own work to do — but under a link's veil the clock stands still, and its ground is built all the same)
  if (!catching) { tendMoon(len(toMoon), loading || placing ? 10 : false); tendFine(tendLand.rich); }
  if (!apolloAsked && real === 1 && !catching && (len(toMoon) < MOON_R + 120 || AT_APOLLO)) { apolloAsked = true; fetchScript(SCRIPT_DIR + "moon-apollo.js").then(() => { if (window.moonApollo) window.moonApollo({ moon, kit: moonKit }); }).catch(() => {}); }   // (the Apollo landers: sent for the first time the ship comes near the real Moon — see moonKit)

  // how deep in cloud the ship is, for the fade into it
  if ((s.look -= dt) <= 0) { s.look = 0.12; const q = into(planet, s.pos); s.fogWant = sky.density(q[0], q[1], q[2]); }
  s.fog += (s.fogWant - s.fog) * Math.min(1, dt * 4);

  // ── exhaust trails ──
  // Exhaust leaves the nozzles straight back along the thrust, faster the harder the engines burn. In air it is
  // stopped within a ship's length or two, and hangs there as the trail; in space nothing stops it.
  // (They are moved on by the same time the ship has been — the physics' own steps — so that the trail and the
  // nozzle it comes from never slip against each other, however fast the ship is going.)
  trailT += simDt;
  const shift = trailT >= TRAIL_DT, hang = clamp(s.fair * 12, 0, 1);
  if (shift) { trailT = 0; trailLive = Math.min(TRAIL_N, trailLive + 1); trailHot.copyWithin(1, 0, TRAIL_N - 1); }
  trailHot[0] = s.boost;
  if (shift) trailFar.copyWithin(1, 0, TRAIL_N - 1);
  trailFar[0] = deepFx ? deepFx.trail : 0;
  const gust = hang > 0 ? windAt(s.pos) : ZERO3;      // (the air the exhaust is left in is going round with the planet)
  if (shift) trailAir.copyWithin(1, 0, TRAIL_N - 1);
  trailAir[0] = (AW === planet || AW.kind > 0 ? hang : 0) * (s.stay ? 0 : sstep(0.3, 1.2, s.v));   // (what air adds to a trail is vapour, and a world with no air to be seen makes none: the Moon and Mercury are flown as the Earth is, and behind a ship there is only what its engines burn. And it is drawn out of the air by a ship GOING THROUGH it: one that stands, or hangs still on its lift engines, leaves none, where it used to pile up round the nozzles as a pale fan. s.stay: a ship put somewhere to stand is standing from its first frame, whatever speed it was put there with)
  for (let e = 0; e < 2; e++) {
    const pts = trailPts[e], vel = trailVel[e], o = toWorld(s.shipAx, [(e ? 0.262 : -0.262) * SCALE, -0.012 * SCALE, -0.875 * SCALE]);
    if (shift) { pts.copyWithin(3, 0, (TRAIL_N - 1) * 3); vel.copyWithin(3, 0, (TRAIL_N - 1) * 3); }
    const slow = Math.exp(-simDt * hang / 0.14);
    for (let i = 3; i < trailLive * 3; i++) { const bl = gust[i % 3]; pts[i] += vel[i] * simDt; vel[i] = bl + (vel[i] - bl) * slow; }
    const back = s.shipAx[2], jet = 0.5 + 1.6 * s.boost;
    for (let i = 0; i < 3; i++) { pts[i] = s.pos[i] + o[i]; vel[i] = s.vel[i] * (1 - hang) + gust[i] * hang - back[i] * jet; }
  }
  s.closing = closingOn();
  s.strike = coastStrikes();                          // (and whether its coast as it stands ends on a world: for the readout's caution; nothing is done about it)
  shipPicture();                                      // (the picture its shadow is read from: before anything is drawn to the page)
  return cam;
}

// Closing on a world faster than the ship's own engines could stop it. Out of the air a visitor has a quarter of
// the retro boosters' push (VAC); the autopilot flies on the whole of it, and comes at a world at speeds only it can
// shed. So a ship taken back late in the autopilot's approach is in a place its pilot cannot fly out of, and
// nothing said so. This finds that moment (the readout names it and says what will help: the autopilot, again);
// it flies nothing. A world it is merely going by does not count, nor one more than 45 s off, nor the Earth unless
// it is coming very fast (the air and the wings do the stopping there).
function closingOn(){
  if (s.mode !== "manual" || s.on || s.boom || s.land || s.fair > 0.004) return null;
  const mine = VAC * RETRO;
  for (const b of [planet, moon, sun].concat(typeof PLANETS !== "undefined" ? PLANETS : [])) {
    if (b.ghost) continue;
    const d = sub(s.pos, b.pos), r = len(d), rv = sub(s.vel, b.vel), along = -dot(rv, d) / r;
    if (along < (FLIES(b) ? 15 * flyOf(b).v : 4)) continue;
    const v = len(rv), reach = b.R + (b === sun ? sun.floor : b.top || 0), by = Math.sqrt(Math.max(r * r - (along * r / v) * (along * r / v), 0)), room = r - reach;
    if (by > (b.of ? reach + 0.5 : 1.5 * reach + 4) || room <= 0) continue;   // (the room to spare is for worlds: by a moon of another planet, half a unit beyond its ground — Phobos goes over ships in orbit round Mars a few units off, at up to 8 a second)
    if (along * along / (2 * mine) > room && room < 45 * along) return b;
  }
  return null;
}

function lens(P, glow){
  const v = sky.view, asp = sky.cv.width / sky.cv.height;
  gl.uniform4f(P.u.proj, 2 * cam.focal * v.visH / asp, 2 * cam.focal * v.visH, 1 - 2 * v.cy, glow);
  gl.uniform2f(P.u.depth, (farPlane + nearPlane) / (farPlane - nearPlane), -2 * farPlane * nearPlane / (farPlane - nearPlane));
}
// The light on the ship. In air it is the light of the hour where the ship is: a white sun and a blue sky by day,
// a low orange sun and a mauve sky at dusk, the moon's by night. Out of the air it is a hard white sun — unless a
// world stands between — and a black sky.
const sunc = [1.75, 0.90, 0.42], ambc = [0.25, 0.23, 0.33];
let shipSpace = 0;                  // …and how far out of the air it is, 0 to 1: out of it the stars' light is on it too (see the ship's shader)
let lightDir = [0, 0.15, 1];
// An eclipse, in script, as the Moon's shader has it (see ECLIPSE): the share of the sun's disc seen from p past the
// world b. Leaves in eclipseAt how deep in b's full shadow p is (0 its edge, 1 its axis) and how big b looks from p.
const eclipseAt = { deep: 0, size: 0, apart: 0, sun: 0 }, bentNow = [0, 0, 0];
function sunPast(p, b){
  const sv = sub(sun.pos, p), bv = sub(b.pos, p), rs = Math.asin(Math.min(1, sun.R / len(sv))), rb = Math.asin(Math.min(1, b.R / len(bv))), d = Math.max(Math.atan2(len(cross(sv, bv)), dot(sv, bv)), 1e-5);
  eclipseAt.deep = (rb - rs - d) / Math.max(rb - rs, 1e-4); eclipseAt.size = rb; eclipseAt.apart = d; eclipseAt.sun = rs;
  if (dot(bv, bv) > dot(sv, sv)) { eclipseAt.deep = -1; return 1; }   // (a world beyond the sun hides none of it)
  const over = rs * rs * Math.acos(clamp((d * d + rs * rs - rb * rb) / (2 * d * rs), -1, 1)) + rb * rb * Math.acos(clamp((d * d + rb * rb - rs * rs) / (2 * d * rb), -1, 1)) - 0.5 * Math.sqrt(Math.max((rs + rb - d) * (d + rs - rb) * (d - rs + rb) * (d + rs + rb), 0));
  return clamp(1 - over / (Math.PI * rs * rs), 0, 1);
}
// The red light in the Earth's shadow, where sunPast(·, planet) has just looked: k of it. It is light bent round the
// Earth, and reaches only so far in toward it: all of it where the Earth looks no bigger than it does from the Moon,
// none close in (in a low orbit the night is dark, as it was).
function bentLight(k){
  const g = clamp(eclipseAt.deep, 0, 1), t = Math.pow(g, 0.7), inside = sstep(0, BENT.band, eclipseAt.deep), w = k * (1 - sstep(0.25, 0.60, eclipseAt.size));
  for (let i = 0; i < 3; i++) bentNow[i] = w * (BENT.blue[i] + (BENT.edge[i] + (BENT.core[i] - BENT.edge[i]) * t - BENT.blue[i]) * inside);
  return bentNow;
}
// How much of that red is seen on the Moon. While any of the Moon is still in the sun the part of it in the Earth's
// full shadow is a dark bite: the red is there, and far too faint beside the sunlit part to be seen. It comes up as
// the last of the Moon goes into the full shadow, and is all there once it is in — by how deep in that shadow the
// Moon's outermost edge is (from 0.15 short of the shadow's edge, of the shadow's radius, to 0.02 inside it): a
// smooth rise, with no step where the edge goes in or comes out.
function moonRed(){
  const ax = norm(sub(planet.pos, sun.pos)), q = sub(moon.pos, planet.pos), off = add(q, ax, -dot(q, ax)), far = len(off);
  sunPast(add(moon.pos, far > 1e-4 ? off.map(v => v / far) : norm(cross(ax, MOON_N)), MOON_R), planet);
  return 0.04 + 0.96 * sstep(-0.15, 0.02, eclipseAt.deep);
}
// That is the Moon seen from afar. From the Moon itself there is no sunlit Moon beside the eye to drown the red: one
// stands in the shadow with the ground one looks at, under the ring of light round the Earth, and the red is seen
// from the moment the sun is gone from that ground to the moment it comes back (the Moon's shader keeps the red off
// any ground the sun still reaches). So within RED_NEAR[0] of the Moon's middle all of the red is seen; from
// RED_NEAR[1] off, moonRed's share of it, eased between — and the Earth is farther off than that, where the Moon in
// eclipse is seen as it always was.
const RED_NEAR = [40 + 20 * MOON_GREW, 140 + 20 * MOON_GREW];   // (40 and 140 over the Moon's ground, whatever its size)
function redSeen(eye){
  const r = moonRed();
  return r + (1 - r) * (1 - sstep(RED_NEAR[0], RED_NEAR[1], len(sub(eye, moon.pos))));
}
function shipLight(){
  const up = norm(s.pos), toSun = norm(sub(sun.pos, s.pos)), toMoon = norm(sub(moon.pos, s.pos)), sy = dot(up, toSun), my = dot(up, toMoon);
  const e = sy + 0.074, day = sstep(0.04, 0.45, e), dark = sstep(0.03, -0.20, e), moonUp = sstep(0.0, 0.25, my), blend = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t);
  // (a world between: the share of the sun's disc it leaves showing, as the Moon's own shader has it — and in the Earth's shadow, far enough out for it, the red light its air bends in)
  const by = planetAt(s.pos), thick = by && by.airAt ? by.airAt(sub(s.pos, by.pos)) : null, behind = (by ? sunPast(s.pos, by) : 1) * (thick ? thick.sun : 1) * (shade.on && shade.by !== moon && shade.by !== by ? sunPast(s.pos, shade.by) : 1);   // (by one of the other planets, in its sphere: that planet between the ship and the sun; and in its air, if it has air — Venus: what of the sun comes down through it)
  const past = sunPast(s.pos, moon), clear = sunPast(s.pos, planet), lit = past * clear * behind, red = bentLight(past * Math.pow(1 - clear, 6));   // (the ship is seen from beside it, in the shadow it is in: all of the red, as the ground under the eye has it)
  const space = shipSpace = 1 - sstep(0.001, 0.06, s.air);
  const lost = (1 - past) * (1 - dark), dim = (1 - lost) * (1 - 0.75 * dark * (1 - shade.moonlit));   // (in the air, as the ground under it has it — see daylight: the Moon before the sun, and the Earth before the sun as the Moon has it)
  const sc = blend(blend(blend([1.75, 0.90, 0.42], [1.55, 1.42, 1.25], day), blend([0.05, 0.07, 0.13], [0.13, 0.16, 0.26], moonUp), dark).map(v => v * dim), [1.65 * (lit + red[0]), 1.56 * (lit + red[1]), 1.44 * (lit + red[2])], space);
  const ac = blend(blend(blend(blend([0.25, 0.23, 0.33], [0.30, 0.38, 0.50], day), [0.050, 0.065, 0.115], dark), [0.085, 0.10, 0.17], lost).map(v => v * (1 - 0.75 * dark * (1 - shade.moonlit))), [0.035, 0.045, 0.07], space);
  if (thick && thick.k > 0) for (let i = 0; i < 3; i++) { ac[i] += (thick.amb[i] - ac[i]) * thick.k; sc[i] += thick.key[i] * thick.k; }   // (…and the light of that air itself, which is all there is under its cloud: from all round, and more of it from above and the sun's side — so that the ship has a lit side there and is not a flat shape)
  for (let i = 0; i < 3; i++) { sunc[i] = sc[i]; ambc[i] = ac[i]; }
  const low = add(toSun, up, Math.max(sy, 0.15) - sy), night = norm(blend(up, add(toMoon, up, Math.max(my, 0.2) - my), moonUp));
  lightDir = norm(blend(blend(low, night, dark), toSun, space));
  if (thick && thick.k > 0) { const u2 = norm(sub(s.pos, by.pos)), st = dot(toSun, u2); lightDir = norm(blend(lightDir, add(u2, add(toSun, u2, -st), 0.8), thick.k)); }   // (in that air the light comes from overhead, leaning to the sun's side: as its ground is lit)
  lightUp = up;
}
// The Moon's shadow on the Earth, as it stands this frame, for the shaders that light the Earth by it (sunLeft, in
// WORLD) and for the sky (cam.ecl): where the Moon is and which way its shadow points, in the Earth's own turning
// axes and in the camera's local frame; how the shadow's two cones run; the share of the sun seen from the camera;
// and the Moon's own light, which is the night side's. Nothing is asked of any shader unless the shadow is on the
// Earth or its air: the rest of the time the Moon's radius is given as 0.
const shade = { at: new Float32Array(4), ax: new Float32Array([0, 0, 1, 1]), k: new Float32Array(4), on: false, seen: 1, dusk: 0, moonlit: 1, by: moon };   // (by: whose shadow it is — the Moon's, or an inner planet's)
// Whose shadow may be on the Earth at a time: the Moon's, or an inner planet's in line with the sun and the Earth
// (Mercury's: a partial one only, it looks half the sun's width; Venus's: a full eclipse of the sun). One shadow is
// drawn at a time, and which one is never changed while either is on the Earth — the light on the ground and on
// the clouds would step: so where two passes would overlap, one of them throws no shadow for the whole of its pass.
// A planet that looks wider than the sun (Venus) has the say over the Moon: a pass of the Moon's shadow that would
// meet Venus's is without its shadow (4 of Venus's 107 line-ups in 200 hours). The Moon has the say over one that
// does not (Mercury: a third of its line-ups meet the Moon's shadow, and are then a black disc crossing the sun and
// no more). The worlds are on fixed tracks, so all of it is known ahead.
const MONTH = 2 * Math.PI / MOON_W, MOON_LINE = (1.570796 - MOON_AT) / MOON_W;   // the Moon is between the sun and the Earth at MOON_LINE, and every MONTH after
const MOON_PASS = 1.3 * Math.asin(Math.min(1, (MOON_R + moon.far * (sun.R + MOON_R) / (sun.far - moon.far) + PLANET_R + 70) / moon.far)) / MOON_W;   // half the longest its shadow is on the Earth, and some more
function passOf(p){                                   // …and a planet's; and whether it looks wider than the sun from the Earth
  if (p.pass === undefined) { p.pass = 1.3 * Math.asin(Math.min(1, (p.R + (sun.far - p.far) * (sun.R + p.R) / p.far + PLANET_R + 70) / sun.far)) / Math.abs(p.rate); p.wide = p.R / (sun.far - p.far) > sun.R / sun.far; }
  return p.pass;
}
function shadeOwner(now, moonOn){
  const moonUp = t => MOON_LINE + Math.round((t - MOON_LINE) / MONTH) * MONTH;        // the Moon's line-up nearest a time
  const inner = p => p.far < sun.far && !!p.lineUp;
  const inPass = (p, t) => { const tp = p.lineUp(t - passOf(p)); return tp - t <= p.pass ? tp : null; };   // the line-up whose pass a time is in
  const meets = (p, t, h) => p.lineUp(t - h - passOf(p)) <= t + h + p.pass;       // whether a pass of p's overlaps the stretch t ± h
  for (const p of PLANETS) if (inner(p) && passOf(p) && p.wide && inPass(p, now) !== null) return p;
  if (moonOn) { for (const p of PLANETS) if (inner(p) && p.wide && meets(p, moonUp(now), MOON_PASS)) return null; return moon; }
  for (const p of PLANETS) { if (!inner(p) || p.wide) continue;
    const tp = inPass(p, now); if (tp === null) continue;
    if (Math.abs(moonUp(tp) - tp) < MOON_PASS + p.pass) return null;
    for (const q of PLANETS) if (q !== p && inner(q) && meets(q, tp, p.pass)) return null;
    return p; }
  return null;
}
function moonShadow(L){
  let c = moon, cR = MOON_R;
  let d = sub(moon.pos, sun.pos), D = len(d), a = d.map(v => v / D), q = sub(planet.pos, moon.pos), z = dot(q, a);
  const moonOn = z > 0 && Math.sqrt(Math.max(dot(q, q) - z * z, 0)) < MOON_R + z * (sun.R + MOON_R) / D + PLANET_R + 70;
  const own = PLANETS.length ? shadeOwner(s.t, moonOn) : moonOn ? moon : null;
  shade.on = moonOn && own === moon;
  if (own && own !== moon) {                         // an inner planet's
    const p = own, dp = sub(p.pos, sun.pos), Dp = len(dp), ap = dp.map(v => v / Dp), qp = sub(planet.pos, p.pos), zp = dot(qp, ap);
    if (zp > 0 && Math.sqrt(Math.max(dot(qp, qp) - zp * zp, 0)) < p.R + zp * (sun.R + p.R) / Dp + PLANET_R + 70) { c = p; cR = p.R; d = dp; D = Dp; a = ap; q = qp; z = zp; shade.on = true; }
  }
  shade.by = c;
  const mB = into(planet, sub(c.pos, planet.pos)), aB = into(planet, a);
  shade.moonlit = sunPast(moon.pos, planet); if (c !== moon) shade.moonlit *= sunPast(moon.pos, c);   // (the Moon's own light: less in the Earth's shadow — or in that planet's)
  shade.seen = shade.on ? sunPast(camPos, c) : 1; shade.dusk = (1 - Math.sqrt(shade.seen)) * (1 - Math.sqrt(shade.seen));
  shade.at.set(mB); shade.at[3] = shade.on ? cR : 0;
  shade.ax.set(aB); shade.ax[3] = shade.moonlit;
  shade.k[0] = (sun.R - cR) / D; shade.k[1] = 2 * sun.R / D; shade.k[2] = cR / sun.R; shade.k[3] = D * cR / sun.R;
  if (c === moon) cam.ecl = { ax: [dot(a, L[0]), dot(a, L[1]), dot(a, L[2]), shade.on ? 1 : 0], k: shade.k, seen: shade.seen, moonlit: shade.moonlit, r: MOON_R };
  else {                                             // a planet: the sky is given it where it is given the Moon (the dark disc before the sun, and what is lit past it), with its shadow marked as one to be worked out exactly (2); and the worlds' own programs are told the same by the sign of k[2]
    const to = sub(c.pos, camPos);
    cam.moon = [dot(to, L[0]), dot(to, L[1]), dot(to, L[2]), cR * (1 - 0.4 * MOON_GREW / MOON_R)];   // (a little inside its drawn ball, in the proportion the Moon's own mask is)
    cam.ecl = { ax: [dot(a, L[0]), dot(a, L[1]), dot(a, L[2]), 2], k: [shade.k[0], shade.k[1], shade.k[2], shade.k[3]], seen: shade.seen, moonlit: shade.moonlit, r: cR };
    shade.k[2] = -shade.k[2];
  }
}
// What every program of a world is told: the camera, the globe, the light.
const camB = new Float32Array(9);
function scene(P, b){
  gl.useProgram(P.p);
  if (MATERIALS) bindMaterial(P, b);
  lens(P, 1);
  const o = b === planet ? moon : planet, toSun = norm(sub(sun.pos, b.pos)), toO = norm(sub(o.pos, b.pos));
  // (all in the world's own axes, which for the moon turn with it)
  const eye = into(b, sub(camPos, b.pos)), sn = into(b, toSun), ot = into(b, toO);
  let cm = camW;
  if (b.ax !== WORLD_AX) { cm = camB; for (let a = 0; a < 3; a++) { const c = into(b, camView[a]); camB[a * 3] = c[0]; camB[a * 3 + 1] = c[1]; camB[a * 3 + 2] = c[2]; } }
  gl.uniform3f(P.u.eye, eye[0], eye[1], eye[2]);
  gl.uniformMatrix3fv(P.u.cam, false, cm);
  gl.uniform3f(P.u.sun, sn[0], sn[1], sn[2]);
  gl.uniform3f(P.u.other, ot[0], ot[1], ot[2]);
  gl.uniform1f(P.u.time, s.t);
  gl.uniform1f(P.u.sea, SEA);
  gl.uniform1f(P.u.R, b.R);
  gl.uniform1f(P.u.air, b.air);
  if (P.u.out) gl.uniform1f(P.u.out, b === planet ? sstep(BASE - SEA + 1.5, AIR_TOP - 4, cam.alt - SEA) : 1);
  if (P.u.twE) {                                       // the sky's own colours for the eye, for the air between (haze): the Earth's only
    const hz = sky.haze, zn = sky.zenith, on = b === planet && hz && zn && sky.twi !== undefined;
    gl.uniform2f(P.u.twE, on ? sky.twi : 0, on ? 1 : 0);
    if (on) { if (P.u.hzE) gl.uniform3f(P.u.hzE, hz[0], hz[1], hz[2]); if (P.u.znE) gl.uniform3f(P.u.znE, zn[0], zn[1], zn[2]); }
  }
  gl.uniform4fv(P.u["wake[0]"], wake);
  gl.uniform1f(P.u.wakeT, Math.min(s.t - wakeAt[1], 0.15));
  if (P.u.cloud) gl.uniform2f(P.u.cloud, BASE - SEA, s.t * 0.012);
  if (P.u.turf) gl.uniform1i(P.u.turf, 1);
  if (P.u.earth) gl.uniform1i(P.u.earth, 5);
  if (P.u.tall) gl.uniform1f(P.u.tall, 1);
  if (P.u.moonAx) { gl.uniform4fv(P.u.moonAt, shade.at); gl.uniform4fv(P.u.moonAx, shade.ax); gl.uniform4fv(P.u.moonK, shade.k); gl.uniform1f(P.u.dusk, shade.dusk); }   // (the Moon's shadow: see moonShadow)
  if (P.u.lamp) lampTell(gl, P.u, b.pos, v => into(b, v), b.R + (b.top || 0), b.air ? 1 : 2);   // (the ship's lamps)
  if (b === planet && P.u.shipPic) shipTellAt(gl, P.u, b.pos, v => into(b, v), P === plantProg || P === grassProg ? P.u.shipS || null : P.u.ship);   // (the ship's own shadow on the Earth. Its plants' and its grass's programs ask in their vertex shaders, of u_shipS and of nothing else: the grass's u_ship is its engines' wash)
}
// The ship's lamps. Two, under its nose, pointing where it points and dipped a little, as a car's are. Z puts them on
// and out; they take a moment to come up (lampGlow). What they light is each ground's own shader's to draw (lamp(),
// in WORLD, and its like in the other worlds' files): a pool ahead of the ship, LAMP_FAR long at the most — some
// six seconds of ground at the speed it cruises, enough to see a ridge by and turn; from an orbit nothing is in reach
// of them, and no shader is asked for anything.
const LAMP_FAR = 26, LAMP_LIT = 1.8, LAMP_DIP = 0.055, LAMP_AT = [0.262, 0.040, 0.47];   // how far they reach, units; how bright; how far below the nose's line they point, radians; where one is, in the model (on the leading edge of each strake, over the engine's intake: a quarter of the ship's width apart, so that from behind they are seen as two)
const LAMP_THIN = 0.17;                               // how far from the lamps the glow the air shows is thinned to half, units: about a ship's length (see BEAM_FS)
let lampGlow = 0, lampFor = -1, lampIs = null;
const lampAt = { at: [0, 0, 0], to: [0, 0, 1], up: [0, 1, 0], lit: 0 };
// What of the sun's light reaches the ship: none of it in a world's shadow — on its night side, low down, or behind
// it — and little deep in an air as thick as Venus's. (Any world: whichever is between the ship and the sun.)
function lampSun(){
  let lit = sunPast(s.pos, moon) * sunPast(s.pos, planet);
  for (const b of PLANETS) lit *= sunPast(s.pos, b);
  const by = planetAt(s.pos), thick = by && by.airAt ? by.airAt(sub(s.pos, by.pos)) : null, inAir = sstep(0.001, 0.06, s.air);
  if (thick) lit *= thick.sun;
  // (in the Earth's air the day ends as the sky has it there, not as a bare ball would: the sun is still seen a little
  // after it has set behind the ball, and the dusk has light in it — as the ship's own light has it: see shipLight)
  if (inAir > 0) lit += (sunPast(s.pos, moon) * sstep(-0.20, 0.03, dot(norm(s.pos), norm(sub(sun.pos, s.pos))) + 0.074) - lit) * inAir;
  return lit;
}
function lampsNow(){
  if (lampGlow < 0.004 || !s.shipAx || s.boom) return null;
  if (lampFor === s.t + s.pos[0]) return lampIs;       // (once a frame, whoever asks)
  lampFor = s.t + s.pos[0];
  const A = s.shipAx, g = lampGlow * lampGlow * (3 - 2 * lampGlow);
  lampAt.at = add(add(s.pos, A[2], LAMP_AT[2] * SCALE), A[1], LAMP_AT[1] * SCALE);
  lampAt.to = norm(add(A[2], A[1], -Math.tan(LAMP_DIP))); lampAt.up = norm(add(A[1], A[2], Math.tan(LAMP_DIP)));   // (their line; and their own up, square to it)
  // (By day they are on as he left them, and are not seen: beside the sun's light theirs is nothing to the eye. So
  // it is given as the eye would have it: all of it in the dark, an eighth in full sun, and between as the sun goes.)
  lampAt.lit = LAMP_LIT * g * (1 - 0.875 * sstep(0, 0.6, lampSun()));
  return lampIs = lampAt;
}
// Whether to offer them (the button: see the cruise bar): the ship is in the dark, and there is ground within their
// reach or a little more. Looked at four times a second; and once offered it stays till the ship is well into the
// light again, so that it does not come and go along the line of dusk. And it stays for as long as they are on,
// wherever the ship is: by day it is the one sign that they are, and on a touch screen the only way to put them out.
let lampAsk = false, lampAskAt = -9;
// THE LAMPS LIGHT THEMSELVES where they can do anything: the ship in the dark (by lampSun, as the button has it,
// with the same two thresholds so that they do not come and go along the line of dusk), over a world with ground
// in their reach, and low: standing, or in that world's flying air. Not in orbit, not between the worlds. They go
// out again as the ship leaves that, if it was the game that lit them. Z IS THE PILOT'S: Z while they are lit puts
// them out, and the game does not light them again that night; back in daylight that is forgotten. Z while they
// are out lights them by hand, and those stay until Z, by day as by night. They are a light only: nothing of the
// flight is changed by them. (lampBy: who lit them, "game" or "hand"; lampOut: put out by hand, this night;
// lampWas: as the game last left them, so that a hand's change, by the key or the button, is known for one.)
let lampDark = false, lampZone = false, lampBy = "", lampOut = false, lampSeen = -9, lampWas = false;
function lampTend(){
  if (s.lamps !== lampWas) { lampWas = s.lamps; lampBy = s.lamps ? "hand" : ""; lampOut = !s.lamps && lampZone; }
  if (Math.abs(s.t - lampSeen) < 0.25) return;
  lampSeen = s.t;
  const at = sphereOf(s.pos), near = !!at && at !== sun && !s.boom;
  const dark = near && lampSun() < (lampDark ? 0.30 : 0.05);
  if (dark !== lampDark) { lampDark = dark; if (!dark && near) lampOut = false; }
  let zone = false;
  if (dark) { const rel = sub(s.pos, at.pos); zone = len(rel) - groundR(at, rel) < 30 && (!!s.on || s.fair > (lampZone ? 0 : 0.03)); }
  if (zone === lampZone) return;
  lampZone = zone;
  if (zone) { if (!s.lamps && !lampOut) { s.lamps = lampWas = true; lampBy = "game"; } }
  else if (s.lamps && lampBy === "game") { s.lamps = lampWas = false; lampBy = ""; }
}
function lampOffer(at){
  if (s.lamps) return true;
  if (!touchy) return lampZone;           // (at a desk: where they are lit, or would be but for Z)
  if (Math.abs(s.t - lampAskAt) > 0.25) {
    lampAskAt = s.t;
    if (!at || at === sun) lampAsk = false;
    else { const rel = sub(s.pos, at.pos); lampAsk = len(rel) - groundR(at, rel) < 30 && lampSun() < (lampAsk ? 0.30 : 0.05); }
  }
  return lampAsk;
}
// How much the air about the ship shows a beam: nothing in empty space, nor in clear air (the Earth's, out of
// cloud: there the lamps are seen by what they light, and by their own glow at the nose); in the Earth's cloud,
// by how thick it is about the ship; and a great deal in an air as thick as Venus's.
function lampMurk(){
  const by = planetAt(s.pos);
  if (by) { const a = by.airAt ? by.airAt(sub(s.pos, by.pos)) : null; return a ? 0.9 * a.k + (a.ash || 0) : 0; }
  return s.alt < AIR_TOP ? 0.75 * Math.min(1, s.fog * 1.6) : 0;
}
// What a program that lights something by them is told (its u_lamp and u_lampTo, in U as "lamp" and "lampTo"): where
// they are from `origin` (a place in the system's axes: a world's centre, or a thing's own), and the way they point,
// both as `turn` gives a vector of the system's in the program's own axes. Nothing — and so nothing is worked out —
// while they are out, or further from the origin than they reach (and `size`, for a world: its radius). `gain`: on a
// world with no air there is no other light by night and its ground is dark rock, and the eye is wider open for
// both: what they light there is shown twice as bright (2) as on the Earth, where the night has the sky's light.
function lampTell(gl, U, origin, turn, size, gain){
  const L = lampsNow();
  if (!L || L.lit <= 0 || len(sub(L.at, origin)) - (size || 0) > LAMP_FAR) { gl.uniform4f(U.lamp, 0, 0, 0, 0); return; }
  const at = turn(sub(L.at, origin)), to = turn(L.to);
  gl.uniform4f(U.lamp, at[0], at[1], at[2], L.lit * (gain || 1)); gl.uniform4f(U.lampTo, to[0], to[1], to[2], LAMP_FAR);
  if (U.lampUp) { const up = turn(L.up); gl.uniform3f(U.lampUp, up[0], up[1], up[2]); }
}
// The chunks of a world's ground that are in sight: seen, those built with everything on them; bare, the rest.
const seen = [], bare = [], rough = [];              // (rough: the moon's chunks that have only their coarse ground yet — drawMoon draws them)
// A sphere in the camera frustum. Use the actual lens and aspect, including an off-centre
// horizon on embedded pages. Leave a little room at the edges for subpixel camera movement.
function sphereTest(right, up, forward){
  const sy = 2 * cam.focal * sky.view.visH, sx = sy * cv.height / cv.width, tilt = Math.abs(1 - 2 * sky.view.cy);
  const edgeX = Math.hypot(1.01, sx), edgeY = Math.hypot(1.01 + tilt, sy);
  return (dx, dy, dz, rad) => {
    const z = dx * forward[0] + dy * forward[1] + dz * forward[2];
    if (z < -rad) return false;
    if (Math.abs(dx * right[0] + dy * right[1] + dz * right[2]) * sx > z + 0.01 * Math.abs(z) + rad * edgeX) return false;
    return Math.abs(dx * up[0] + dy * up[1] + dz * up[2]) * sy <= z + (tilt + 0.01) * Math.abs(z) + rad * edgeY;
  };
}
function gather(b){
  seen.length = bare.length = rough.length = 0;
  const e = into(b, sub(camPos, b.pos)), re = len(e);
  const visible = sphereTest(into(b, camView[0]), into(b, camView[1]), into(b, camView[2]));
  const ch = b.ch || CH, reach = Math.cos(Math.min(Math.PI, Math.acos(Math.min(1, b.R / re)) + Math.acos(b.R / (b.R + (b.high || b.top))) + 0.75 * ch / b.R)) * re * b.R;
  // Two half-sides on the globe span at most ch, even at a cube seam. At height h the
  // squared chord from the chunk centre grows by (1 + h/R), plus the squared height.
  const rad = Math.sqrt(ch * ch * (1 + b.top / b.R) + b.top * b.top) + 1; // room for crowns and skirts
  const onWorld = b === planet ? earthPieces : b === moon ? moonPieces : b.pieces;
  for (const p of onWorld) {
    if (!(p.far || p.coarse || (p.near && p.near.grid))) continue;
    if (p.near && p.near.veg && p.near.born === undefined) p.near.born = awayOf(p) > BORN[0] ? s.t : -1e9;   // (the first frame they can be drawn, in sight or not)
    const m = p.mid, dx = m[0] - e[0], dy = m[1] - e[1], dz = m[2] - e[2];
    if (m[0] * e[0] + m[1] * e[1] + m[2] * e[2] < reach) continue;               // over the horizon
    if (!visible(dx, dy, dz, rad)) continue;
    if (p.near && p.near.grid) seen.push([p.near, Math.hypot(dx, dy, dz), p]); else if (p.far) bare.push(p); else if (coarseMade === moonPieces.length) rough.push(p);   // (none of the coarse ball is drawn until all of it is built)
  }
}
// Whether any of a world is in the frame.
function inFrame(b){
  const d = sub(b.pos, camPos), rad = b.R + b.top + 8;
  const visible = sphereTest(camView[0], camView[1], camView[2]);
  if (!visible(d[0], d[1], d[2], rad)) return false;
  if (b === moon) {
    // Behind Earth: skip the whole lunar mesh only when even its padded disc fits inside
    // a sphere a unit below sea level. Eclipse lighting is still calculated in step().
    const far = len(d), re = len(camPos);
    if (far - rad > re && re >= PLANET_R) {
      const apart = Math.acos(clamp(-dot(d, camPos) / (far * re), -1, 1));
      if (apart + Math.asin(rad / far) < Math.asin((PLANET_R - 1) / re)) return false;
    }
  }
  return true;
}
let faceNow = -1;
const onFace = (P, p) => { if (p.f !== faceNow) { faceNow = p.f; gl.uniformMatrix3fv(P.u.face, false, FACE_M[p.f]); gl.uniform1f(P.u.faceX, faceX(p.f)); if (P.u.axFace) p.b.fx.face(gl, P, p.f); } };
function ground(P, c, p, count){
  onFace(P, p);
  gl.bindBuffer(gl.ARRAY_BUFFER, c.grid);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 44, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 44, 12);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 44, 24); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 44, 28);
  gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
}
function grounds(P){
  faceNow = -1;
  gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2); gl.enableVertexAttribArray(3);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  let finer = 0;
  for (const [c, , p] of seen) {
    if (c.cutN >= 0) { if (c.cutN) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, c.cutBuf); ground(P, c, p, c.cutN); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); } }   // (the Moon's, where finer ground lies over part of it: see cutGrid)
    else if (c.n === 2 * N) finer++;                   // (ground built twice as fine, an island's: drawn after the rest, with its own list of corners)
    else ground(P, c, p, gridIdx.length);
  }
  if (finer) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, fineIdxBuf); for (const [c, , p] of seen) if (c.n === 2 * N && !(c.cutN >= 0)) ground(P, c, p, fineIdx.length); }
  const lunar = bare.length && bare[0].b === moon;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lunar ? moonIdxBuf : farIdxBuf);
  finer = 0;
  for (const p of bare) {
    if (p.far.cutN >= 0) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.far.cutBuf); ground(P, p.far, p, p.far.cutN); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lunar ? moonIdxBuf : farIdxBuf); }   // (a steep coast's, cut along its shore: see shoreMesh)
    else if (!lunar && p.far.n === 2 * NF) finer++; else ground(P, p.far, p, lunar ? moonIdx.length : farIdx.length);
  }
  if (finer) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, farFineIdxBuf); for (const p of bare) if (p.far.n === 2 * NF && !(p.far.cutN >= 0)) ground(P, p.far, p, farFineIdx.length); }
}
// The Earth's life: the pictures /earth-life.js makes for the ground's shaders (kept on texture units 8 to 11), once
// that file and the real Earth are both in; and what each program that draws the planet is told of them and of the
// clouds' shadows (the wind's turn is sky.js's, where it gives it).
let life = null;     // (its pictures are on texture units 9 and up: 8 is /stars.js's own, for the Milky Way, and whatever is bound there is that)
const CALM = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
function alive(P){
  gl.uniformMatrix3fv(P.u.wind, false, sky.wind || CALM);
  gl.uniform1f(P.u.shade, life && life.shade() ? 0.62 : 0);
  if (P.u.clouds) gl.uniform1i(P.u.clouds, life ? 12 : 1);
  if (P.u.life) { gl.uniform1f(P.u.life, life && life.ready() ? 1 : 0); gl.uniform1i(P.u.detail, life ? 9 : 1); gl.uniform1i(P.u.biome, life ? 10 : 1); gl.uniform1i(P.u.lights, life ? 11 : 1); gl.uniform1i(P.u.waters, life ? 13 : 1); gl.uniform1f(P.u.lit, life && life.lit && life.lit() ? 1 : 0); gl.uniform1f(P.u.tint, life && life.tint && life.tint() ? 1 : 0); if (P.u.hue) gl.uniform1f(P.u.hue, life && life.hue ? life.hue() : 0); }   // (until they are made, any picture that is: none is looked at)
}
// The planet: its sea, its islands and what grows on them.
// The Earth's life: its pictures are made once. While the page is still loading, as a rule (see stillLoading); by the first
// frame that draws the Earth otherwise.
function lifeNow(){
  if (!life && real === 1 && window.earthLife) { try { life = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) < 14 ? null : window.earthLife.make(gl, terra, [9, 10, 11, 12, 13], sky, { R: PLANET_R, up: EARTH_UP }); } catch (e) { life = null; } life = life || { ready: () => false, shade: () => false }; }
}
const canopyVS = WORLD + `attribute vec3 a_foot;
attribute float a_radius;
uniform vec3 u_crownX, u_crownY;
uniform float u_born;
varying float v_power;
void main() {
  vec3 e, n, at = onGlobe(a_foot, e, n);
  vec2 q = vec2(dot(at, u_crownX), dot(at, u_crownY));
  gl_Position = vec4(2.0 * q, 0.0, 1.0);
  gl_PointSize = max(1.0, a_radius * ${(5 * CROWN_RES / CROWN_WIDTH).toFixed(1)});
  v_power = smoothstep(0.045, 0.13, a_radius) * u_born;
}`;
const canopyFS = `precision mediump float;
varying float v_power;
uniform vec2 u_cast;
void main() {
  vec2 p = (gl_PointCoord - 0.5) * vec2(5.0, -5.0);
  float contact = 1.0 - smoothstep(0.0, 1.18, length(p));
  float leaf = 1.0 - smoothstep(0.25, 1.22, length(p - u_cast));
  gl_FragColor = vec4(v_power * vec2(contact, 0.84 * leaf), 0.0, 0.0);
}`;
const canopy = { strength: 0, time: -1, prog: undefined, job: MATERIALS && INST ? later(canopyVS, canopyFS, ["a_foot", "a_radius"]) : null };
function crownMap(eye, east, north) {
  const c = canopy;
  c.strength = 0;
  if (!INST || !LIB.buf || c.prog === null || sky.quality.level === "performance") return;
  const altitude = len(eye) - planet.R;
  if (altitude > 11 || !seen.length) return;
  c.strength = 1 - sstep(6, 11, altitude);
  // The map is fixed to the ground between updates. Include off-camera
  // trees so their shadows don't disappear when the camera turns.
  if (c.x && s.t >= c.time && s.t - c.time < 0.18 && len(sub(eye,c.eye)) < 0.75) return;
  if (!c.prog) {
    c.prog = c.job.done();
    if (!c.prog) { c.strength = 0; return; }
    c.tex = gl.createTexture();
    // Unit 2 held the chart for the sea pass. Leave the cloud buffer on 0.
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, c.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, CROWN_RES, CROWN_RES, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    c.fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, c.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c.tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, sky.framebuffer);
      gl.deleteFramebuffer(c.fbo); gl.deleteTexture(c.tex); gl.deleteProgram(c.prog.p);
      c.prog = c.tex = null; c.strength = 0;
      return;
    }
  }
  c.eye = eye; c.time = s.t;
  c.x = east.map(v => v / CROWN_WIDTH); c.y = north.map(v => v / CROWN_WIDTH);
  const P = c.prog, u = P.u, sunDir = into(planet, norm(sub(sun.pos, planet.pos)));
  gl.bindFramebuffer(gl.FRAMEBUFFER, c.fbo);
  gl.viewport(0, 0, CROWN_RES, CROWN_RES);
  gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  gl.useProgram(P.p);
  gl.uniform1f(u.R, planet.R); gl.uniform1f(u.sea, SEA);
  gl.uniform3fv(u.crownX, c.x); gl.uniform3fv(u.crownY, c.y);
  gl.uniform2f(u.cast, -1.15 * dot(east, sunDir), -1.15 * dot(north, sunDir));
  gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
  faceNow = -1;
  for (const p of earthPieces) {
    const g = p.near;
    if (!g || !g.veg || p.d > CROWN_WIDTH + 4) continue;
    onFace(P, p);
    gl.uniform1f(u.born, Math.min(1, (s.t - g.born) / BORN[1]));
    gl.bindBuffer(gl.ARRAY_BUFFER, g.veg);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 4, g.vegN * 32);
    gl.drawArrays(gl.POINTS, 0, g.vegN);
  }
  gl.disableVertexAttribArray(1); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, sky.framebuffer);
  gl.viewport(0, 0, cv.width, cv.height);
  faceNow = -1;
}
function bindCrowns(P) {
  const c = canopy;
  if (!P.u.crowns) return;
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, c.tex || turfTex); gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(P.u.crowns, 2); gl.uniform1f(P.u.crownStrength, c.strength);
  if (c.strength) {
    gl.uniform3fv(P.u.crownX, c.x); gl.uniform3fv(P.u.crownY, c.y);
  }
}
function drawPlanet(){
  lifeNow();
  const ce = into(planet, camPos), re = len(ce), up = ce.map(v => v / re), e1 = norm(cross(Math.abs(up[1]) < 0.99 ? [0, 1, 0] : [1, 0, 0], up)), e2 = cross(up, e1);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, turfTex);
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, mapTex);
  gl.activeTexture(gl.TEXTURE0);
  const deep = deepPair(), seaP = deep ? deep[0] : seaProg, landP = deep ? deep[1] : landProg;   // (from height, the pair with the clouds' shadow as it is seen from there)
  // the sea first: it curves away, and hides whatever has gone over the horizon
  scene(seaP, planet); alive(seaP);
  if (deep) gl.uniform1f(seaP.u.deep, deepIn);
  gl.uniform1i(seaP.u.map, 2);
  gl.uniform3f(seaP.u.capE, e1[0], e1[1], e1[2]);
  gl.uniform3f(seaP.u.capN, e2[0], e2[1], e2[2]);
  gl.uniform1f(seaP.u.cap, Math.min(Math.PI, Math.acos(Math.min(1, PLANET_R / re)) * 1.03 + 0.03));
  gl.bindBuffer(gl.ARRAY_BUFFER, seaBuf);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, seaIdx);
  gl.drawElements(gl.TRIANGLES, seaN, gl.UNSIGNED_SHORT, 0);
  gather(planet);
  if (!seen.length && !bare.length) return;         // from orbit or over open water, the sea cap and chart are the whole Earth
  // the islands' ground and their own shallows, which lie in the sea's surface and are drawn over it
  if (MATERIALS) crownMap(ce, e1, e2);
  scene(landP, planet); alive(landP); bindCrowns(landP);
  if (deep) gl.uniform1f(landP.u.deep, deepIn);
  gl.uniform1f(landP.u.reach, real === 1 ? FAR_REACH : 0);   // (the made-up planet's ground is built all over it)
  gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -3);
  grounds(landP);
  gl.disable(gl.POLYGON_OFFSET_FILL);
  // (whether a ball of plants or grass, so far from the eye and so big, is in the frame at all: what is not is not drawn)
  // A temporal sample offset is not camera motion and must not fade the leaf texture.
  const fw = into(planet, screenView[2]), rt = into(planet, screenView[0]), tp = into(planet, screenView[1]);
  const inFrameAt = sphereTest(rt, tp, fw);
  // What grows on them: for each chunk, each shape of the library that grows there, drawn once for all its plants
  // (all of them, at any distance: see PLANT_VS).
  if (INST && LIB.buf && seen.length) {
    scene(plantProg, planet); alive(plantProg); bindSprays(); faceNow = -1;
    gl.uniform2f(plantProg.u.near, DETAIL[0], 1 / (DETAIL[0] - DETAIL[1]));
    {                                                // The leaves' mottle and the eye's motion. How much the eye is moving: its speed over the ground, and its turning as that carries a crown three
      // units off across the sight; units a second, taken up within a tenth of a second. With the eye at rest all the mottle is seen; it goes as the eye gathers way (from 0.10, all gone by
      // 0.45: the take-off roll), and once it has gone altogether it does not begin to come back until the eye has been at rest (under 0.10) for a full 1.2 s without a break: so it comes
      // back once, after the ship has stopped AND the camera has done swinging round it, never in the pause between the two; then over most of a second. A camera that jumps (a restart) is not motion.
      const e = into(planet, sub(camPos, planet.pos)), F = FLOW, dt = s.t - F.t;
      if (F.e && dt > 1e-4 && dt < 0.25) {
        const sp = Math.hypot(e[0] - F.e[0], e[1] - F.e[1], e[2] - F.e[2]) / dt;
        const turn = (Math.hypot(fw[0] - F.ax[0], fw[1] - F.ax[1], fw[2] - F.ax[2]) + Math.hypot(rt[0] - F.ax[3], rt[1] - F.ax[4], rt[2] - F.ax[5]) + Math.hypot(tp[0] - F.ax[6], tp[1] - F.ax[7], tp[2] - F.ax[8])) / (2 * dt);
        const jump = (sp > 6 || turn > 12) && !F.cut; F.cut = jump;
        if (!jump) F.c += (Math.min(sp + 3 * turn, 2) - F.c) * (1 - Math.exp(-dt / 0.1));
        const b = Math.floor(s.t / 0.1); if (b !== F.b) { for (let q = Math.max(F.b + 1, b - 15); q <= b; q++) F.env[q & 15] = F.c; F.b = b; }   // (the most it has moved, tenth of a second by tenth)
        if (F.c > F.env[b & 15]) F.env[b & 15] = F.c;
        let most = 0; for (let q = 0; q < 13; q++) most = Math.max(most, F.env[(b - q) & 15]);   // …over the last 1.2 s and what there has been of this tenth
        if (F.c >= 0.45) F.gone = true; else if (most < 0.10) F.gone = false;
        const want = F.gone ? 1 : sstep(0.10, 0.45, most);
        F.hush += (want - F.hush) * (1 - Math.exp(-dt / (want > F.hush ? 0.1 : 0.3)));
      }
      if (dt !== 0) { F.e = e; F.ax = [fw[0], fw[1], fw[2], rt[0], rt[1], rt[2], tp[0], tp[1], tp[2]]; F.t = s.t; }
      gl.uniform1f(plantProg.u.hush, F.hush);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, LIB.buf);
    for (let a = 1; a < 5; a++) gl.enableVertexAttribArray(a);
    for (let a = 0; a < 4; a++) gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 64, a * 16);
    gl.bindBuffer(gl.ARRAY_BUFFER, LIB.buf2);
    gl.vertexAttribPointer(4, 3, gl.UNSIGNED_BYTE, false, 4, 0);
    for (let a = 5; a < 7; a++) { gl.enableVertexAttribArray(a); INST.vertexAttribDivisorANGLE(a, 1); }
    for (const [c, far, p] of seen) {
      if (!c.veg || !inFrameAt(c.vegMid[0] - ce[0], c.vegMid[1] - ce[1], c.vegMid[2] - ce[2], c.vegRad)) continue;   // (a chunk's plants: within its half-width of its middle, and no higher over the sea than the land stands)
      onFace(plantProg, p); gl.uniform1f(plantProg.u.born, Math.min(1, (s.t - c.born) / BORN[1]));
      gl.bindBuffer(gl.ARRAY_BUFFER, c.veg);
      // Every plant's plain form: each shape's plants at one call.
      const near = Math.max(0, far - 0.71 * CH), S = c.shapes;
      for (let k = 0; k < S.length; k += 3) {
        const many = S[k + 2];
        if (!many) continue;
        const at = S[k + 1] * 32;
        gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, at); gl.vertexAttribPointer(6, 4, gl.FLOAT, false, 32, at + 16);
        gl.uniform4f(plantProg.u.form, LIB.forms[S[k] * 4], LIB.forms[S[k] * 4 + 1], LIB.forms[S[k] * 4 + 2], LIB.forms[S[k] * 4 + 3]);
        INST.drawArraysInstancedANGLE(gl.TRIANGLES, LIB.models[S[k] * 4], LIB.models[S[k] * 4 + 1], many);
      }
      if (near >= DETAIL[0]) continue;
      // And close by, their detail over it: block by block, as much of it as the block's own distance calls for
      // (blocks of one shape that call for the same go at one call; a block out of the frame, or too far for any, none).
      const B = c.blocks;
      for (let k = 0; k < B.length; ) {
        const shape = B[k], first = B[k + 2]; let many = 0, upto = 0;
        for (; k < B.length && B[k] === shape; k += 7) {
          const dx = B[k + 4] - ce[0], dy = B[k + 5] - ce[1], dz = B[k + 6] - ce[2], lvl = (DETAIL[0] - Math.max(0, Math.hypot(dx, dy, dz) - 0.9)) / (DETAIL[0] - DETAIL[1]), u = lvl <= (LIB.morph[shape] ? 0 : NEARER - 0.2) || !inFrameAt(dx, dy, dz, 1.4) ? 0 : lvl <= NEAREST - 0.2 ? 2 : 3;   // (a shape whose detail is a morph has it from the band's far edge)
          if (many && u !== upto) break;
          upto = u; many += B[k + 3];
        }
        if (!upto) continue;
        const at = first * 32, M = shape * 4, plain = LIB.models[M + 1];
        gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 32, at); gl.vertexAttribPointer(6, 4, gl.FLOAT, false, 32, at + 16);
        gl.uniform4f(plantProg.u.form, LIB.forms[shape * 4], LIB.forms[shape * 4 + 1], LIB.forms[shape * 4 + 2], LIB.forms[shape * 4 + 3]);
        INST.drawArraysInstancedANGLE(gl.TRIANGLES, LIB.models[M] + plain, LIB.models[M + upto] - plain, many);
      }
    }
    for (let a = 5; a < 7; a++) INST.vertexAttribDivisorANGLE(a, 0);
    gl.disableVertexAttribArray(6);
  }
  // and the grass, where it is near enough to be seen as blades: block by block of each chunk, as much of the sod as the block's distance calls for
  if (INST && seen.length) {
    scene(grassProg, planet); alive(grassProg); bindCrowns(grassProg); faceNow = -1;
    gl.uniform4f(grassProg.u.lod, SWARD.full, SWARD.power, SWARD.fade, SWARD.far);
    { const M = LEA; if (M.p) gl.uniform4f(grassProg.u.meadow, M.p[0], M.p[1], M.p[2], M.r); else gl.uniform4f(grassProg.u.meadow, 0, 0, 0, 0); gl.uniform1f(grassProg.u.pass, 0); }
    {                                                  // the engines' blow on it
      const B = BLOW, gap = s.t - B.t, dt = clamp(gap, 0, 0.1), q = into(planet, s.pos), r = len(q), gr = groundR(planet, s.pos), h = Math.max(r - gr, 0), under = [q[0] * gr / r, q[1] * gr / r, q[2] * gr / r];
      const put = s.t < B.t || s.t - B.t > 1 || (!!B.q && Math.hypot(q[0] - B.q[0], q[1] - B.q[1], q[2] - B.q[2]) > 0.3);   // the game beginning, the clock put back, the page long away, or the ship set down somewhere else at a stroke
      if (s.t < B.t || s.t - B.t > 1) { B.lift = B.main = B.press = B.was = B.liftWas = B.mainWas = B.slow = 0; B.k.fill(0); B.last = B.up = B.upM = -9; B.q = null; }   // (the clock put back, or the page long away: nothing is remembered)
      B.t = s.t;
      { let over = 9; if (B.q && gap > 1e-4 && gap < 0.2) { const m = [q[0] - B.q[0], q[1] - B.q[1], q[2] - B.q[2]], rise = dot(m, q) / r; over = Math.sqrt(Math.max(dot(m, m) - rise * rise, 0)) / gap; }   // how fast it is going over the ground
        B.q = q; B.slow += ((h < 2 ? 1 - clamp((over - 1) / 2, 0, 1) : 0) - B.slow) * Math.min(1, dt * 3); gl.uniform1f(grassProg.u.slow, B.slow); }
      const lift = h < 3 ? s.lit * clamp(s.push[1] / 2, 0, 1) * Math.exp(-h / 0.55) : 0, main = h < 3 ? s.lit * clamp(s.boost, 0, 1) * Math.exp(-h / 0.35) : 0;
      B.lift += (lift - B.lift) * Math.min(1, dt * 7); B.main += (main - B.main) * Math.min(1, dt * 7);
      const standing = !!s.on && h < 0.09 ? 1 : 0;
      B.press += (standing - B.press) * Math.min(1, dt * (standing ? 4 : 1.4)); if (standing) B.at = under;
      if (standing && put) B.press = 1;                   // (found standing there, not seen to land: its clearing is already made, and is not watched sinking in)
      const hard = Math.max(B.lift, 0.6 * B.main);        // a gust when an engine comes up near the ground, and every third of a second while it burns there
      if (!LESS_MOTION && hard > 0.12 && (B.was <= 0.12 || s.t - B.last > 0.33)) { const i = B.next; B.next = (i + 1) % 6; B.ring[i * 4] = under[0]; B.ring[i * 4 + 1] = under[1]; B.ring[i * 4 + 2] = under[2]; B.born[i] = s.t; B.k[i] = B.was <= 0.12 ? Math.max(hard, 0.6) : 0.55 * hard; B.last = s.t; }
      if (B.lift > 0.10 && B.liftWas <= 0.10) B.up = s.t;   // (the lift engines have just come up near the ground: their bloom begins)
      if (B.main > 0.10 && B.mainWas <= 0.10) B.upM = s.t;
      B.liftWas = B.lift; B.mainWas = B.main; B.was = hard;
      let alive = B.lift > 0.004 || B.main > 0.004 || B.press > 0.004;
      for (let i = 0; i < 6; i++) { const age = s.t - B.born[i]; if (age > 2.2 || age < 0) B.k[i] = 0; B.ring[i * 4 + 3] = 1.35 * (1 - Math.exp(-1.5 * age)); B.kw[i * 2] = B.k[i] * Math.exp(-1.3 * age); B.kw[i * 2 + 1] = 1 / (0.10 + 0.10 * age); if (B.k[i] > 0) alive = true; }
      gl.uniform1f(grassProg.u.blowOn, alive ? 1 : 0);
      if (alive) {
        const nose = into(planet, s.shipAx[2]), up = [q[0] / r, q[1] / r, q[2] / r], along = dot(nose, up), back = norm([-(nose[0] - up[0] * along), -(nose[1] - up[1] * along), -(nose[2] - up[2] * along)]);
        gl.uniform4f(grassProg.u.ship, under[0], under[1], under[2], B.lift); gl.uniform4f(grassProg.u.jet, back[0], back[1], back[2], B.main);
        gl.uniform4f(grassProg.u.pressAt, B.at[0], B.at[1], B.at[2], B.press);
        gl.uniform4fv(grassProg.u["ring[0]"], B.ring); gl.uniform2fv(grassProg.u["ringK[0]"], B.kw); gl.uniform1f(grassProg.u.ripple, LESS_MOTION ? 0 : 1); { const a = LESS_MOTION ? 9 : clamp(s.t - B.up, 0, 9), m = LESS_MOTION ? 9 : clamp(s.t - B.upM, 0, 9); gl.uniform4f(grassProg.u.front, 1.05 * (1 - Math.exp(-2.4 * a)), a > 0.012 ? B.lift * Math.exp(-1.6 * a) : 0, 1.5 * (1 - Math.exp(-2.2 * m)), m > 0.012 ? B.main * Math.exp(-1.6 * m) : 0); }
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, sodBuf);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
    for (let a = 1; a < 6; a++) gl.enableVertexAttribArray(a);
    for (let a = 2; a < 6; a++) INST.vertexAttribDivisorANGLE(a, 1);
    for (let pass = 0; pass < (LEA.p && LEA.twice && !lightGrass ? 2 : 1); pass++) {       // (the second time round: a meadow's second sod, near it and near the eye)
    if (pass) gl.uniform1f(grassProg.u.pass, 1);
    for (const [c, far, p] of seen) {
      if (!c.grass || far > (pass ? 4.5 : SWARD.far) + 0.75 * CH) continue;
      const B = c.sods, G = c.sodGroups; let bound = false;
      const draw = (first, cells, blades) => {
        if (!bound) { bound = true; onFace(grassProg, p); gl.uniform1f(grassProg.u.rank, c.rank); gl.bindBuffer(gl.ARRAY_BUFFER, c.grass); }
        const at = first * 64;
        gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 64, at); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 64, at + 16); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 64, at + 32); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 64, at + 48);
        INST.drawArraysInstancedANGLE(gl.TRIANGLES, 0, blades * 3, cells);
      };
      for (let g = 0; g < 16; g++) {
        const q = g * 11;
        if (!G[q + 1]) continue;
        const gx = G[q + 2] - ce[0], gy = G[q + 3] - ce[1], gz = G[q + 4] - ce[2];
        if (!inFrameAt(gx, gy, gz, G[q + 5])) continue;
        if (pass && (Math.hypot(G[q + 2] - LEA.p[0], G[q + 3] - LEA.p[1], G[q + 4] - LEA.p[2]) - G[q + 5] > LEA.r + 1 || Math.hypot(gx, gy, gz) - G[q + 5] > 4.5)) continue;
        const gnear = Math.hypot(gx, gy, gz) - G[q + 5];
        if (gnear >= SWARD.coarse) {                     // far enough off: the four blocks at one call
          const blades = Math.min(SOD_N / c.rank, Math.ceil(SOD_N * swardShare(gnear) * G[q + 6] / c.rank));
          if (blades > 0) draw(G[q], G[q + 1], blades);
          continue;
        }
        for (let k = g * 56; k < g * 56 + 56; k += 14) {
          if (!B[k + 1]) continue;
          const dx = B[k + 2] - ce[0], dy = B[k + 3] - ce[1], dz = B[k + 4] - ce[2], rad = B[k + 5];
          if (!inFrameAt(dx, dy, dz, rad)) continue;
          if (pass && (Math.hypot(B[k + 2] - LEA.p[0], B[k + 3] - LEA.p[1], B[k + 4] - LEA.p[2]) - rad > LEA.r + 1 || Math.hypot(dx, dy, dz) - rad > 4.5)) continue;
          let near = Math.hypot(dx, dy, dz) - rad;
          if (near < SWARD.close) {                        // close by, part by part: only what of it is in the frame is drawn for (the ground under the eye and behind it is not), and by how near that is
            const part = B[k + 13]; near = 1e9;
            for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
              const sx = dx + a * B[k + 7] + b * B[k + 10], sy = dy + a * B[k + 8] + b * B[k + 11], sz = dz + a * B[k + 9] + b * B[k + 12];
              if (inFrameAt(sx, sy, sz, part)) near = Math.min(near, Math.hypot(sx, sy, sz) - part);
            }
            if (near > 1e8) continue;
          }
          const blades = Math.min(SOD_N / c.rank, Math.ceil(SOD_N * swardShare(Math.max(0, near)) * B[k + 6] / c.rank));
          if (blades <= 0) continue;
          draw(B[k], B[k + 1], blades);
        }
      }
    }
    }
    for (let a = 2; a < 6; a++) INST.vertexAttribDivisorANGLE(a, 0);
  }
  for (let a = 1; a < 7; a++) gl.disableVertexAttribArray(a);   // (as whatever is drawn next expects)
}
// From far off the Moon is drawn as the real one looks: a true ball, smooth, as bright place by place as the real
// thing. It is the same Moon wherever it is seen from: one picture, one contrast, drawn one way. All the planet's
// air does to it is what air does, and little of that: a part of the sky's own light is added in front of it, by
// how much air is looked through (MOON_AIR of it at the most, low over the horizon from the ground; a few
// hundredths from the cloud tops; none above the air) — so by day it is a little paler, in a blue sky; and very
// low while the sun is on the horizon it is a little warm. Nothing is switched at any height.
// And by day the part of it the sun is not on is not seen at all, as the real one's is not: the lit air before it
// is as bright as the sky beside it, and it has no light of its own to show against that. So there the sky already
// drawn is left to show through it (u_through) — while no star could be seen through that air: by night, out of
// the air, and with the sun gone behind it, the Moon is the solid ball it is.
let MOON_AIR = 0.30, MOON_WARM = 0.5;                  // (let: a test may set them)
const moonTint = [1, 1, 1], moonGlow = [0, 0, 0];
// ── The Moon's ground near the ship ──
// The Moon's ground is built in chunks, a corner every fifth of a unit: nearly the ship's own width. Near the ship
// it is drawn again finer, twice over: within three units, a corner every twentieth of a unit, which is fine enough
// for the lie of the land but not for a crater (the largest would be six corners across, its wall one: a pit of
// blocks), so that ground holds none as shape; and within a unit, every eightieth — fine enough to hold
// the craters as shapes, with rims the ship can fly between and floors it can stand on. Fine ground is built in tiles that lie where they lie, on each face's own map (so nothing swims as the
// ship moves), one tile a frame, and kept while the ship is near. Each corner of a tile carries two grounds: its
// own, and where the coarser ground it lies in would have it — exactly: the height of that ground's flat triangle
// there — and the shader slides it from the one to the other toward the edge of what is drawn fine (moonVs), which
// is a round patch about the ship; the coarser ground is not drawn under it (cutGrid). So there is no edge to see,
// no crack, and nothing pops: detail gathers under the ship as it comes.
// TILES: for each fineness, how many tiles cross a face (each is 40 cells a side); how far round the ship it is
// drawn; how many sizes of crater it can hold; under what height of the ship it is there at all (from); between
// what heights it takes its own shape (high: none of it over the upper, all of it under the lower); how fast its
// patch may grow, units a frame. over: its heights are over the ground under the ship (otherwise over the Moon's
// datum).
// A ring is there, and has had time to grow to its reach, before any of its own shape shows. So a ship coming down
// sees all the ground of a ring take its shape together and by degrees, as its height falls through `high` (see
// fineSoft): not at the ring's edge as that sweeps outward, one crater after another in a fifth of a second each.
// The finest ring is for a ship close to the ground, and is gone well under the height the ship cruises at (which
// dips as a boulder passes beneath). Its edge lies a unit ahead of the ship, a quarter of the way up the picture
// from there, and at cruising speed every small crater that crossed it went from paint on flat ground to its full
// depth in an eighth of a second.
const TILES = [{ per: 16 * MOON_GREW, reach: 5.2, sizes: 1, from: 12, high: [5, 9], grow: 0.05 }, { per: 64 * MOON_GREW, reach: 1.05, sizes: 3, from: 0.5, high: [0.1, 0.35], over: true, grow: 0.03 }];
const fineSoft = [0, 0];                               // for each ring: how much of the coarser ground's shape it keeps at the ship's height (0: none — it has all its own; 1: all of it)
const fineTiles = [new Map(), new Map()], fineSeen = [[], []], fineR = [0, 0], fineAt = [0, 0, 1], fineMid = [fineAt, [0, 0, 1]], fineLead = [[0, 0, 0], [0, 0, 0]], fineCand = [];   // (fineMid: the middle of each ring, as a way from the Moon's centre; fineAt is the coarser ring's)
let fineAge = 0, fineMs = 0;
const MOON_P0 = pieces.findIndex(p => p.b === moon), MOON_SIDE = 2 * moon.half / CH;
// Ground as a coarser mesh draws it: its heights at the mesh's own corners, c apart, and between them the flat
// triangles the mesh joins them with (two to a square, cut from one corner to the other as quads() cuts them).
// at(x, z): the ground at a corner — [its height as drawn, how much of a rim, of a floor, its height for the normal].
// Gives a function that leaves in `out` what that mesh shows at a place: height, normal (three), rim, floor.
function lattice(c, at){
  const got = new Map();
  const pt = (i, j) => { const key = (i + 2048) * 4096 + j + 2048; let v = got.get(key); if (!v) got.set(key, v = at(i * c, j * c)); return v; };
  const nrm = (i, j) => { const v = pt(i, j); if (!v.n) { const nx = pt(i - 1, j)[3] - pt(i + 1, j)[3], nz = pt(i, j - 1)[3] - pt(i, j + 1)[3], l = Math.hypot(nx, 2 * c, nz); v.n = [nx / l, 2 * c / l, nz / l]; } return v.n; };
  return (x, z, out) => {
    const i = Math.floor(x / c + 1e-7), j = Math.floor(z / c + 1e-7), u = clamp(x / c - i, 0, 1), v = clamp(z / c - j, 0, 1), low = u + v <= 1;
    // (the square's corners a, b, c, d are (i, j), (i + 1, j), (i, j + 1), (i + 1, j + 1); its triangles a c b and b c d)
    const i0 = low ? i : i + 1, j0 = low ? j : j + 1, w0 = low ? 1 - u - v : u + v - 1, wb = low ? u : 1 - v, wc = low ? v : 1 - u;
    const A = pt(i0, j0), B = pt(i + 1, j), C = pt(i, j + 1), nA = w0 > 0 ? nrm(i0, j0) : null, nB = wb > 0 ? nrm(i + 1, j) : null, nC = wc > 0 ? nrm(i, j + 1) : null;
    out[0] = w0 * A[0] + wb * B[0] + wc * C[0]; out[4] = w0 * A[1] + wb * B[1] + wc * C[1]; out[5] = w0 * A[2] + wb * B[2] + wc * C[2];
    for (let k = 0; k < 3; k++) out[1 + k] = (nA ? w0 * nA[k] : 0) + (nB ? wb * nB[k] : 0) + (nC ? wc * nC[k] : 0);
  };
}
// One tile of fine ground: L its fineness, f its face, ti, tj which tile of the face. Each corner: its place, its
// normal (the ground's own, without the craters, whose slopes the shader adds), the rim and floor of the old pits as
// the chunks have them, and the coarser ground's normal and height there (a_c).
function buildTile(L, f, ti, tj){
  const T = TILES[L], n = N, size = 2 * moon.half / T.per, cell = size / n, x0 = ti * size - moon.half, z0 = tj * size - moon.half, fx = moon.fx, X = faceX(f), p = [0, 0, 0], W = n + 3;
  const base = new Float32Array(W * W);                 // the ground's own shape, a cell beyond the tile each way
  for (let j = 0, k = 0; j < W; j++) for (let i = 0; i < W; i++, k++) { const x = x0 + (i - 1) * cell, z = z0 + (j - 1) * cell; base[k] = moonLand(onGlobe(moon, X + x, SEA, z, p), f, x, z); }
  const chunk = lattice(CELL, (x, z) => { const h = moonLand(onGlobe(moon, X + x, SEA, z, p)), v = [h, moonLand.rim, moonLand.floor, h]; if (moonMaps) v.n = moonTilt(f, x, z, [0, 0, 0]); return v; });
  const coarse = L ? lattice(2 * moon.half / TILES[L - 1].per / n, (x, z) => { const h = moonLand(onGlobe(moon, X + x, SEA, z, p), f, x, z); return [h + fx.height(f, x, z, TILES[L - 1].sizes), 0, 0, h]; }) : chunk;
  const out = new Float32Array((n + 1) * (n + 1) * 15), c = [0, 0, 0, 0, 0, 0], t = L ? [0, 0, 0, 0, 0, 0] : c;
  for (let j = 0, q = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const k = (j + 1) * W + i + 1, x = x0 + i * cell, z = z0 + j * cell, nx = base[k - 1] - base[k + 1], ny = 2 * cell, nz = base[k - W] - base[k + W], nl = Math.hypot(nx, ny, nz);
    coarse(x, z, c); if (L) chunk(x, z, t);
    out[q++] = X + x; out[q++] = base[k] + fx.height(f, x, z, T.sizes); out[q++] = z; out[q++] = nx / nl; out[q++] = ny / nl; out[q++] = nz / nl;
    out[q++] = t[4]; out[q++] = t[5]; q += 3; out[q++] = c[1]; out[q++] = c[2]; out[q++] = c[3]; out[q++] = c[0];
  }
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, out, gl.STATIC_DRAW);
  const tile = { b: moon, f, buf, seen: fineAge, rocks: null, rockN: 0, x0: X + x0, z0, cell, dn: 0, cutN: -1 };
  if (!L) {                                             // the small boulders that lie on it (scenery: the ship passes through them; the large ones are the chunks', and solid)
    const rk = [], K = fx.rocks[1], cw = 2 * moon.half / K.cells, m = Math.round(size / cw), i0 = ti * m, j0 = tj * m;
    for (let j = j0; j < j0 + m; j++) for (let i = i0; i < i0 + m; i++) { const r = fx.rock(f, 1, i, j); if (r) moonBoulder(rk, f, r); }
    if (rk.length) { tile.rocks = gl.createBuffer(); tile.rockN = rk.length / 15; gl.bindBuffer(gl.ARRAY_BUFFER, tile.rocks); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rk), gl.STATIC_DRAW); }
  }
  return tile;
}
// Keep the fine ground built about the ship, and say how far round its middle each fineness can be drawn this frame
// (fineR): no further than the nearest tile that is still to build, or whose chunk is; growing a little a frame.
function tendFine(busy){
  fineSeen[0].length = fineSeen[1].length = 0; fineAge++;
  if (!moon.fx) { fineR[0] = fineR[1] = 0; return; }
  if (moonProg !== moonClose) return;                  // (a test has asked for the Moon as it was: nothing fine is drawn, and what is built is kept)
  const d = into(moon, sub(s.pos, moon.pos)), r = len(d), hgt = r - moon.R, q = [0, 0, 0];
  const low = hgt < TILES[0].from ? r - groundR(moon, sub(s.pos, moon.pos)) : hgt, highOf = T => T.over ? low : hgt, there = T => highOf(T) < T.from ? T.reach : 0;   // (the ship's height as a ring goes by it; and how far that ring reaches at that height: all its reach, or none)
  for (let L = 0; L < TILES.length; L++) fineSoft[L] = sstep(TILES[L].high[0], TILES[L].high[1], highOf(TILES[L]));
  // Each ring is laid about a place AHEAD of the ship, along its way over the ground (fineLead: from the place under
  // the ship to the ring's middle, in the Moon's own axes), so that ground takes its final shape far out in front,
  // where it is small on the screen, and not under the ship's nose. The finest ring only as far ahead as leaves the
  // ship well inside the part of it that is wholly fine (the ship stands on the ground it sees); the coarser as far
  // ahead of that as still leaves the finest wholly on ground that has its own shape. None while the ship is still;
  // and the rings follow the ship's turning gently, so that they do not swing about.
  { const rel = sub(s.pos, moon.pos), v = into(moon, sub(sub(s.vel, moon.vel), cross(moon.spin, rel))), vu = dot(v, d) / (r * r), h = [v[0] - d[0] * vu, v[1] - d[1] * vu, v[2] - d[2] * vu], sp = len(h), go = sstep(0.2, 1.0, sp) / Math.max(sp, 1e-6);
    const Ra = there(TILES[0]), Rb = there(TILES[1]);
    const topB = Math.max(0, 0.60 * Rb - 0.3), topA = topB + Math.max(0, 0.60 * Math.min(Ra, (Ra - 1.5 * CELL) / CUT_M) - 1.46 * 2 * moon.half / TILES[1].per - Rb) * 0.94;
    for (let L = 0; L < 2; L++) { const lead = fineLead[L], top = L ? topB : topA, m = fineMid[L]; let ll = 0;
      for (let i = 0; i < 3; i++) { lead[i] += (h[i] * go * top - lead[i]) * 0.06; ll += lead[i] * lead[i]; }
      if (ll < 1e-8) lead[0] = lead[1] = lead[2] = 0;
      const a = d[0] / r + lead[0] / moon.R, b = d[1] / r + lead[1] / moon.R, c = d[2] / r + lead[2] / moon.R, al = Math.hypot(a, b, c); m[0] = a / al; m[1] = b / al; m[2] = c / al; } }
  let want = null, wantD = 1e9;
  for (let L = 0; L < TILES.length; L++) {
    const T = TILES[L], size = 2 * moon.half / T.per, Rw = there(T), map = fineTiles[L], at = fineMid[L];
    if (Rw <= 0) { fineR[L] = 0; continue; }
    let lim = L ? Math.min(Rw, Math.max(0.60 * fineEdge(L - 1) / CUT_M - 1.46 * size - Math.hypot(at[0] - fineAt[0], at[1] - fineAt[1], at[2] - fineAt[2]) * moon.R, 0)) : Rw; fineCand.length = 0;   // (finer ground is drawn in whole tiles, and all of every one must lie where the ground under it still has its own shape, which is told from that ring's own middle: see moonVs)
    for (let f = 0; f < 6; f++) {
      const F = FACES[f], w = dot(at, F[2]);
      if (w < 0.3) continue;
      const mx = moon.R * Math.atan(dot(at, F[0]) / w), mz = moon.R * Math.atan(dot(at, F[1]) / w), rr = (Rw + 2 * size) * 1.45;
      const i0 = Math.max(0, Math.floor((mx - rr + moon.half) / size)), i1 = Math.min(T.per - 1, Math.floor((mx + rr + moon.half) / size)), j0 = Math.max(0, Math.floor((mz - rr + moon.half) / size)), j1 = Math.min(T.per - 1, Math.floor((mz + rr + moon.half) / size));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const xc = (i + 0.5) * size - moon.half, zc = (j + 0.5) * size - moon.half; onGlobe(moon, faceX(f) + xc, SEA, zc, q);
        const dist = Math.hypot(q[0] / moon.R - at[0], q[1] / moon.R - at[1], q[2] / moon.R - at[2]) * moon.R - 0.75 * size;   // how near the ring's middle the nearest of the tile can be
        if (dist > Rw + size) continue;
        const key = (f * 64 * MOON_GREW + j) * 64 * MOON_GREW + i; let t = map.get(key);
        if (!t) { if (dist + L < wantD) { want = [L, f, i, j, key]; wantD = dist + L; } if (dist < lim) lim = Math.max(dist, 0); continue; }
        t.seen = fineAge;
        if (!L) { const pc = pieces[MOON_P0 + (f * MOON_SIDE + Math.floor((zc + moon.half) / CH)) * MOON_SIDE + Math.floor((xc + moon.half) / CH)]; if (!pc.near || !pc.near.grid) { if (dist < lim) lim = Math.max(dist, 0); continue; } }   // (the chunk it lies in is not built yet)
        fineCand.push(t, dist);
      }
    }
    fineR[L] = lim < fineR[L] ? lim : Math.min(lim, fineR[L] + T.grow);
    if (fineR[L] < 0.02 * T.reach) continue;
    for (let k = 0; k < fineCand.length; k += 2) if (fineCand[k + 1] < fineR[L]) { fineCand[k].dn = fineCand[k + 1]; fineSeen[L].push(fineCand[k]); }
  }
  if (want && !busy) { const t0 = performance.now(); fineTiles[want[0]].set(want[4], buildTile(want[0], want[1], want[2], want[3])); fineMs = performance.now() - t0; }
  if (!(fineAge & 63)) for (const map of fineTiles) for (const [key, t] of map) if (fineAge - t.seen > 240) { gl.deleteBuffer(t.buf); if (t.cutBuf) gl.deleteBuffer(t.cutBuf); if (t.rocks) gl.deleteBuffer(t.rocks); map.delete(key); }   // (ground left behind is let go)
}
const shipM = new Float32Array(9);
// The coarser ground is not drawn where the finer lies over it, and that is done here: each frame, for the few chunks
// and tiles a ring of finer ground lies on, the cells wholly inside the ring are left out of the list of what is
// drawn. The ring so cut stops a cell and a half outside where the finer ground has wholly taken the coarser's shape
// (fineEdge), so there the two lie together as one surface, the finer in front (the coarser is drawn a hair behind).
const CUT_M = 0.82;                                  // (moonVs: the share of the reach it is told by which fine ground has wholly taken the coarser shape)
const fineCell = L => L ? 2 * moon.half / TILES[L - 1].per / N : CELL;   // the cells of the ground a ring lies on
const fineEdge = L => Math.max(Math.min(CUT_M * fineR[L], fineR[L] - 1.5 * fineCell(L)), 1e-4);   // how far out a ring's ground has wholly taken the coarser shape: within the ring by a cell and a half of the coarser ground at the least
const cutIdx = new Uint16Array(N * N * 6), cutIn = new Uint8Array((N + 1) * (N + 1)), cutP = [0, 0, 0];
function cutGrid(g, x0, z0, cell, R, mid){          // g: a chunk's ground, or a tile (its corner in the maps, and its cells' width); R: how far the ring cut out of it reaches, about its middle. Leaves g.cutN: how many of g.cutBuf's corners to draw (−1: all of it, as it is)
  const at = g.cutAt || (g.cutAt = [9, 9, 9, -1]);
  if (at[0] === mid[0] && at[1] === mid[1] && at[2] === mid[2] && at[3] === R) return;   // (as it was last frame: the ship is standing)
  at[0] = mid[0]; at[1] = mid[1]; at[2] = mid[2]; at[3] = R;
  if (!g.dirs) { const D = g.dirs = new Float32Array((N + 1) * (N + 1) * 3); for (let j = 0, q = 0; j <= N; j++) for (let i = 0; i <= N; i++) { onGlobe(moon, x0 + i * cell, SEA, z0 + j * cell, cutP); const l = len(cutP); D[q++] = cutP[0] / l; D[q++] = cutP[1] / l; D[q++] = cutP[2] / l; } }
  const D = g.dirs, r2 = R * R / (moon.R * moon.R); let inside = 0;
  for (let k = 0, q = 0; k < cutIn.length; k++, q += 3) { const a = D[q] - mid[0], b = D[q + 1] - mid[1], c = D[q + 2] - mid[2]; inside += cutIn[k] = a * a + b * b + c * c < r2 ? 1 : 0; }
  g.cutN = -1;
  if (inside < 4) return;
  let n = 0;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
    if (cutIn[a] & cutIn[b] & cutIn[c] & cutIn[d]) continue;
    cutIdx[n++] = a; cutIdx[n++] = c; cutIdx[n++] = b; cutIdx[n++] = b; cutIdx[n++] = c; cutIdx[n++] = d;
  }
  if (n === cutIdx.length) return;
  if (!g.cutBuf) g.cutBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.cutBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cutIdx.subarray(0, n), gl.DYNAMIC_DRAW); g.cutN = n;
}
function fineCuts(on){                                // before the Moon's ground is drawn: what of it is left out this frame (on: the fine ground is being drawn)
  const R0 = on && fineSeen[0].length ? fineEdge(0) + 1.5 * CELL : 0, R1 = on && fineSeen[1].length ? fineEdge(1) + 1.5 * fineCell(1) : 0;
  for (const e of seen) {
    const c = e[0], p = e[2], m = p.mid;
    if (R0 > 0 && Math.hypot(m[0] / moon.R - fineAt[0], m[1] / moon.R - fineAt[1], m[2] / moon.R - fineAt[2]) * moon.R < R0 + 0.75 * CH) cutGrid(c, p.x0, p.z0, CELL, R0, fineAt); else { c.cutN = -1; if (c.cutAt) c.cutAt[3] = -1; }
  }
  const b = fineMid[1], w = 2 * moon.half / TILES[0].per;
  for (const t of fineSeen[0]) {
    if (R1 > 0) onGlobe(moon, t.x0 + w / 2, SEA, t.z0 + w / 2, cutP);
    if (R1 > 0 && Math.hypot(cutP[0] / moon.R - b[0], cutP[1] / moon.R - b[1], cutP[2] / moon.R - b[2]) * moon.R - 0.75 * w < R1) cutGrid(t, t.x0, t.z0, t.cell, R1, b); else { t.cutN = -1; if (t.cutAt) t.cutAt[3] = -1; }
  }
}
const fineQ = [0, 0, 0, 0];                            // (…[3]: how many tiles have been drawn so, for tests)
function drawFine(P, at, reach, box){                  // (at, reach: only the tiles within reach of a place from the Moon's centre; box: and within an oblong about it — two ways along the ground and how far it runs each way. For a shadow laid on the ground there: see moonKit)
  gl.enableVertexAttribArray(4);
  for (let L = 0; L < TILES.length; L++) {
    if (!fineSeen[L].length) continue;
    gl.uniform4f(P.u.fine, fineMid[L][0], fineMid[L][1], fineMid[L][2], fineEdge(L) / CUT_M); gl.uniform1f(P.u.cell, fineCell(L)); if (P.u.soft) gl.uniform1f(P.u.soft, fineSoft[L]);
    const under = L + 1 < TILES.length && fineSeen[L + 1].length;   // (ground with finer ground over part of it is drawn a hair behind that)
    if (under) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 32); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    for (const t of fineSeen[L]) {
      const cut = under && t.cutN >= 0;
      if (cut && !t.cutN) continue;
      if (at) { const w = 2 * moon.half / TILES[L].per; onGlobe(moon, t.x0 + w / 2, SEA, t.z0 + w / 2, fineQ); const dx = fineQ[0] - at[0], dy = fineQ[1] - at[1], dz = fineQ[2] - at[2]; if (Math.hypot(dx, dy, dz) > reach + 0.75 * w) continue;
        if (box && (Math.abs(dx * box[0] + dy * box[1] + dz * box[2]) > box[3] + 0.75 * w || Math.abs(dx * box[4] + dy * box[5] + dz * box[6]) > box[7] + 0.75 * w)) continue; fineQ[3]++; }
      onFace(P, t);
      gl.bindBuffer(gl.ARRAY_BUFFER, t.buf);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 60, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 60, 12);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 60, 24); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 60, 28); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 60, 44);
      if (cut) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, t.cutBuf);
      gl.drawElements(gl.TRIANGLES, cut ? t.cutN : gridIdx.length, gl.UNSIGNED_SHORT, 0);
      if (cut) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    }
    if (under) gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  gl.disableVertexAttribArray(4);
}
// The Moon close to: its small craters (see /airless.js), and the program that draws them. Neither is made until the
// Moon is near or is being flown to — the flight over the Earth pays nothing for them — and then a little a frame:
// first how cratered each part of each face is (by how old its ground is: the pale highlands are crowded, the dark
// seas of lava, which are young, have a third as many, and a steep wall keeps few), then the program, which the
// browser makes while the frames go on. When both are ready the Moon's program is changed for it, from far enough
// off that nothing is seen to change. If it cannot be made the Moon is drawn as it was.
let shadeProg = null;                                 // the program that draws the boulders' shadows (made with moonClose)
let moonIn = 0, moonJob = null, moonClose = null;     // 0: not begun; 1: being made; 2: in — or not to be had. moonClose: the program, once made
function tendMoon(far, now){                          // far: how far off the Moon's middle is; now: all at once (the page is only beginning) — or, a number, so many milliseconds' worth at this call, the rest of it finished at once
  if (moonIn === 2) return;
  if (!moonIn) {
    if (!window.airless || real !== 1) { if (!loading) moonIn = 2; return; }   // (it did not come with the ground: not on this visit)
    if (far > 200 + 60 * MOON_GREW && s.target !== moon && s.pilot !== moon) return;
    let steep = 0; const p = [0, 0, 0], q = [0, 0, 0], maps = moonGrid();
    // These millions of slope samples are already in face coordinates. Read the same bilinear
    // heights as terrain.js directly, keeping its face selection at cube seams.
    const high = (f, x, z) => {
      const local = x - faceX(f);
      if (!maps || Math.abs(local) >= moon.half || Math.abs(z) >= moon.half) {
        onGlobe(moon, x, SEA, z, q);
        return terra.moon.height(q[0], q[1], -q[2]) * MOON_UP;
      }
      const m = maps.maps[f], H = maps.H, w = maps.w;
      const s = m.s0 + m.sx * local + m.sz * z, t = m.t0 + m.tx * local + m.tz * z;
      const i = s | 0, j = t | 0, o = j * w + m.o + i, u = s - i, v = t - j;
      const a = H[o], b = H[o + 1], c = H[o + w], d = H[o + w + 1];
      return (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v) * MOON_UP;
    };
    moonIn = 1; moonJob = { P: null, maps, fx: window.airless.field({ R: moon.R, wide: 2 * moon.half, seed: 1969, levels: 8, solid: 3, deep: 0.2, cells: 64 * MOON_GREW, chart: 64 * MOON_GREW, rocks: { cells: MOON_GREW }, age(f, u, v){
      const x = faceX(f) + (u - 0.5) * 2 * moon.half, z = (v - 0.5) * 2 * moon.half; onGlobe(moon, x, SEA, z, p);
      let slope = 0;                                  // (the steepest the real ground is in this square, looked at in nine places)
      for (let k = 0; k < 9; k++) {
        const sx = x + (k % 3 - 1) * 0.17, sz = z + ((k / 3 | 0) - 1) * 0.17;
        const dx = high(f, sx + 0.08, sz) - high(f, sx - 0.08, sz), dz = high(f, sx, sz + 0.08) - high(f, sx, sz - 0.08);
        slope = Math.max(slope, dx * dx + dz * dz);
      }
      slope = Math.sqrt(slope) / 0.16;
      steep = slope;
      return (0.20 + 0.50 * sstep(0.38, 0.56, terra.moon.albedo(p[0], p[1], -p[2]))) * (1 - 0.47 * sstep(0.45, 1.3, slope * MOON_WAS / MOON_TALL));   // (slope: as steep as it was drawn at MOON_WAS, by which the steepness was judged. 0.47: it was 0.65 while the Moon stood MOON_WAS times tall, when such ground was a wall; at 3 it is a slope, which keeps more of its craters: half as many again, for a third of a millisecond a frame in the highlands. At 0 — every crater kept, as on a trial build — it is a millisecond)
    }, rocky: () => sstep(0.4, 1.1, steep * MOON_WAS / MOON_TALL) }) };   // (and boulders lie at the foot of what was steep ground when the Moon stood MOON_WAS times tall — the same places at any scale: asked of the same square, straight after. The craters, above, are thinned by the same steepness: they are the craters the Moon had at MOON_WAS, each where it was. Thinned only where the ground is steep as drawn, which at 3 is hardly anywhere, the highlands carry three times as many and cost a millisecond a frame more there.)
  }
  try {
    const j = moonJob;
    if (!j.fx.fill(now === true ? undefined : now || 1.5)) return;
    if (!j.P) { j.P = later(moonVs, moonFs(j.fx), ["a_p", "a_n", "a_d", "a_k", "a_c"]); j.S = later(SHADE_VS, SHADE_FS, ["a_p", "a_n", "a_d", "a_k", "a_c"]); if (!now) return; }
    const P = j.P.done(now), S = j.S.done(now);
    if (P === undefined || S === undefined) return;
    shadeProg = S;
    if (P) {
      gl.activeTexture(gl.TEXTURE1); j.fx.textures(gl); gl.activeTexture(gl.TEXTURE0);   // (unit 1 is the Earth's ground's, which takes it back each time it is drawn)
      moonMaps = j.maps; moon.fx = j.fx; moonProg = moonClose = P;
      // (The craters are ground: with them the Moon's ground is a little other than it was. That is from far off, as
      // a rule, where no one is standing on it; a ship that is — the page began there — is stood on the ground as it now is.)
      if (s.on === moon) { const d = sub(s.pos, moon.pos), k = (groundR(moon, d) + REST) / len(d); for (let i = 0; i < 3; i++) s.pos[i] = moon.pos[i] + d[i] * k; }
      for (const pc of moonPieces) {                    // restart partially built normals too, so a chunk never mixes two surfaces
        pc.brew = null;
        if (pc.near) { for (const buf of [pc.near.grid, pc.near.rocks, pc.near.cutBuf]) if (buf) gl.deleteBuffer(buf); pc.near = null; }
      }
      nearAge = 45;
    }
  } catch (e) { console.warn("Pocket Solar System: the Moon's craters could not be made.", e); }
  moonIn = 2; moonJob = null;
}
// The Apollo landers (/moon-apollo.js, which see): sent for the first time the ship comes near the real Moon, never in
// the page's opening; if the file does not come there are none. moonKit is what of this file it is handed: the tools
// to make its programs and to set them up as the Moon's own are; the Moon's ground (how high it stands; whether its
// craters are in; and its triangles near a place, drawn again with a program of the file's own that takes moonVs's
// corners, for a shadow laid on them); the light there; and the ship's own shadow, for a shader to ask (glsl.SHIP:
// what goes at a fragment shader's head, and SHIP_SHADE; scene tells a program that has it).
let apolloAsked = false;
const moonTall = far => real === 1 ? 1 - (1 - 0.06 * MOON_WAS / MOON_TALL) * sstep(40 * MOON_GREW, 150 * MOON_GREW, far) : 1;   // how much of its relief the Moon is drawn with, by how far off its middle is (u_tall: from far off the real Moon's shape is 0.72 of life: 6% of what it was at MOON_WAS)
const moonKit = {
  later, groundR, outof, faceX, fine: FINE, glsl: { WORLD, HEAD, ECLIPSE, FS_HEAD, SHIP: { head: SHIP_HEAD, glsl: SHIP_SHADE } },
  inMap: p => { inMap(moon, p); return inMap; },
  settled: () => !!moon.fx || moonIn === 2, drawn: () => fineQ[3],
  eye: () => into(moon, sub(camPos, moon.pos)), time: () => s.t, sun: () => into(moon, norm(sub(sun.pos, moon.pos))),
  sunSeen: p => sunPast(add(moon.pos, outof(moon, p), 1), planet),
  frame(p, out){                                      // where a place (from the Moon's centre, in its own axes) is in the picture, in the drawing's own pixels from its lower left; and whether it is before the camera
    const ok = onScreen(add(moon.pos, outof(moon, p), 1)), box = cvBox || cv.getBoundingClientRect();
    out[0] = (onScreen.x - box.left) / box.width * cv.width; out[1] = (1 - (onScreen.y - box.top) / box.height) * cv.height; out[2] = cv.width; out[3] = cv.height;
    return ok;
  },
  scene(P){                                            // (as drawMoon sets the Moon's own program up)
    scene(P, moon); shipTell(P);
    if (P.u.tall) gl.uniform1f(P.u.tall, moonTall(len(sub(moon.pos, camPos))));
    if (P.u.shSun) {
      const sunM = into(moon, sub(sun.pos, moon.pos)), earthM = into(moon, sub(planet.pos, moon.pos));
      gl.uniform1f(P.u.shRed, redSeen(camPos)); sunPast(moon.pos, planet);
      gl.uniform4f(P.u.shSun, sunM[0], sunM[1], sunM[2], sun.R); gl.uniform4f(P.u.shBy, earthM[0], earthM[1], earthM[2], eclipseAt.apart < eclipseAt.size + eclipseAt.sun + 0.12 ? planet.R : 0);
    }
  },
  ground(P, at, reach, box){                           // (called from moon.after, at the end of drawMoon: what was drawn this frame is still listed. at, reach, box: as drawFine takes them)
    faceNow = -1;
    gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2); gl.enableVertexAttribArray(3);
    gl.uniform4f(P.u.fine, fineAt[0], fineAt[1], fineAt[2], 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    const close = moonProg === moonClose, under = close && fineSeen[0].length > 0;
    if (under) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 64); }   // (the chunks behind the fine ground where the two lie together, as drawMoon has them)
    inMap(moon, at); const af = inMap.f, ax = inMap.x, az = inMap.z;
    for (const [c, , p] of seen) {
      if (p.b !== moon || Math.hypot(p.mid[0] - at[0], p.mid[1] - at[1], p.mid[2] - at[2]) > reach + 0.75 * CH) continue;
      if (p.f === af && (Math.abs(ax - p.x0 - CH / 2) > CH / 2 + reach || Math.abs(az - p.z0 - CH / 2) > CH / 2 + reach)) continue;   // (on the place's own face: only the chunks whose squares come within reach of it)
      if (c.cutN >= 0) { if (c.cutN) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, c.cutBuf); ground(P, c, p, c.cutN); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); } }
      else ground(P, c, p, gridIdx.length);
      fineQ[3]++;
    }
    if (under) gl.disable(gl.POLYGON_OFFSET_FILL);
    if (close && Math.hypot(at[0] / moon.R - fineAt[0], at[1] / moon.R - fineAt[1], at[2] / moon.R - fineAt[2]) * moon.R < Math.max(fineR[0], fineR[1]) + reach) drawFine(P, at, reach, box);   // (the fine ground, where any of it is that near the place)
    for (const i of [1, 2, 3, 4]) gl.disableVertexAttribArray(i);
    faceNow = -1;
  },
};
function drawMoon(){
  gather(moon);
  scene(moonProg, moon);
  const toM = sub(moon.pos, camPos), far = len(toM), rc = len(camPos), up = camPos.map(v => v / rc);
  const rise = dot(up, toM) / far, sunUp = dot(up, norm(sub(sun.pos, camPos)));
  // the air between the eye and it: as thick as it is here, and the longer the lower the Moon stands (1: the whole depth of it, three times over)
  const depth = clamp(airAt(rc - PLANET_R) / Math.max(rise, 0.12) / 3, 0, 1), light = MOON_AIR * depth * sstep(-0.20, 0.05, sunUp) * (0.06 + 0.94 * shade.seen);   // (by night the air has no light of its own to add: the Moon is as it is in space)
  const t = sstep(0, 0.85, Math.max(rise, 0)), hz = sky.haze || [0, 0, 0], zn = sky.zenith || [0, 0, 0];   // the sky's colour about it: the horizon's haze low down, the zenith's high up
  for (let i = 0; i < 3; i++) moonGlow[i] = light * (hz[i] + (zn[i] - hz[i]) * t);
  const warm = MOON_WARM * depth * (1 - sstep(0.0, 0.30, rise)) * (1 - sstep(0.06, 0.30, Math.abs(sunUp)));
  moonTint[0] = 1; moonTint[1] = 1 - 0.26 * warm; moonTint[2] = 1 - 0.50 * warm;
  gl.uniform1i(moonProg.u.moonTex, 6);
  gl.uniform1f(moonProg.u.realMoon, real === 1 ? 1 : 0);
  gl.uniform1f(moonProg.u.far, real === 1 ? sstep(40 * MOON_GREW, 150 * MOON_GREW, far) : 0);
  if (moonProg.u.land) gl.uniform4f(moonProg.u.land, MOON_UP, MOON_REAL_TOP, real === 1 && far < 150 * MOON_GREW ? landShadows : 0, 0);   // (from far off they are not looked for: the far Moon is as it was)
  gl.uniform1f(moonProg.u.tall, moonTall(far));
  gl.uniform3f(moonProg.u.tint, moonTint[0], moonTint[1], moonTint[2]);
  gl.uniform3f(moonProg.u.glow, moonGlow[0], moonGlow[1], moonGlow[2]);
  const through = 1 - sstep(0, 0.3, starP.show);
  gl.uniform1f(moonProg.u.through, through);
  if (through > 0) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); }
  // an eclipse of it: the sun and the Earth as the Moon has them, for its shader to find the Earth's shadow by — asked for only while any of the Moon can be in it
  const sunM = into(moon, sub(sun.pos, moon.pos)), earthM = into(moon, sub(planet.pos, moon.pos));
  const inPlanets = shade.on && shade.by !== moon && sunPast(moon.pos, shade.by) < 1 ? shade.by : null;   // (an inner planet's shadow on the Moon, as on the Earth beside it)
  gl.uniform1f(moonProg.u.shRed, redSeen(camPos));
  if (moonProg.u.axFace) moon.fx.bind(gl, moonProg, 1, 2, 1 - sstep(40 * MOON_GREW, 150 * MOON_GREW, far));   // its craters (units 1 and 2 are the Earth's ground's, which takes them back each time it is drawn)
  sunPast(moon.pos, planet);
  gl.uniform4f(moonProg.u.shSun, sunM[0], sunM[1], sunM[2], sun.R);
  const earthNear = eclipseAt.apart < eclipseAt.size + eclipseAt.sun + 0.12;
  if (inPlanets && !earthNear) { const pM = into(moon, sub(inPlanets.pos, moon.pos)); gl.uniform4f(moonProg.u.shBy, pM[0], pM[1], pM[2], inPlanets.R); gl.uniform1f(moonProg.u.shRed, 0); }   // (no red in a planet's shadow: it is the Earth's air that bends that light)
  else gl.uniform4f(moonProg.u.shBy, earthM[0], earthM[1], earthM[2], earthNear ? planet.R : 0);
  gl.enableVertexAttribArray(0);
  const close = moonProg === moonClose;
  if (close) {                                         // the ground near the ship: where the ship is, for its shadow and for the fine ground about it
    shipTell(moonProg);
    gl.uniform4f(moonProg.u.fine, fineAt[0], fineAt[1], fineAt[2], 0);
  }
  fineCuts(close);                                     // (the chunks are not drawn where the fine ground is)
  const under = close && fineSeen[0].length > 0;
  if (under) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 64); }   // (and where the two lie together, at the fine ground's edge, they are drawn behind it: by enough that the two, which are one surface made of different triangles, never come out the other way round in the rounding)
  grounds(moonProg);
  if (under) gl.disable(gl.POLYGON_OFFSET_FILL);
  if (rough.length) {                                  // (the chunks that have only their coarse ground yet — without the land's own shadows, which corners so far apart cannot place)
    if (moonProg.u.land) gl.uniform4f(moonProg.u.land, MOON_UP, MOON_REAL_TOP, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, coarseIdxBuf); for (const p of rough) ground(moonProg, p.coarse, p, coarseIdx.length);
    if (moonProg.u.land) gl.uniform4f(moonProg.u.land, MOON_UP, MOON_REAL_TOP, real === 1 && far < 150 * MOON_GREW ? landShadows : 0, 0);
  }
  if (close) { drawFine(moonProg); gl.uniform4f(moonProg.u.fine, fineAt[0], fineAt[1], fineAt[2], 0); faceNow = -1; }
  // its boulders, near by: the chunks' (the old ones; or the close ground's large ones) and the fine ground's small ones — their shadows first, laid dark over the ground
  const rocks = (P, own) => {
    gl.uniform4f(P.u.fine, fineAt[0], fineAt[1], fineAt[2], 0); faceNow = -1;
    for (const [c, far, p] of seen) {
      if (!c.rocks || far > (own ? 20 : 12) || (!own && c.rockS !== 60)) continue;
      onFace(P, p);
      gl.bindBuffer(gl.ARRAY_BUFFER, c.rocks);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, c.rockS, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, c.rockS, 12);
      gl.vertexAttribPointer(2, 1, gl.FLOAT, false, c.rockS, 24); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, c.rockS, 28);
      if (c.rockS === 60) { gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 60, 44); } else gl.disableVertexAttribArray(4);
      gl.drawArrays(gl.TRIANGLES, 0, c.rockN);
    }
    if (close && fineSeen[0].length) {
      gl.uniform4f(P.u.fine, fineAt[0], fineAt[1], fineAt[2], fineEdge(0) / CUT_M); if (P.u.soft) gl.uniform1f(P.u.soft, fineSoft[0]); gl.enableVertexAttribArray(4);
      for (const t of fineSeen[0]) {
        if (!t.rocks) continue;
        onFace(P, t);
        gl.bindBuffer(gl.ARRAY_BUFFER, t.rocks);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 60, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 60, 12);
        gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 60, 24); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 60, 28); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 60, 44);
        gl.drawArrays(gl.TRIANGLES, 0, t.rockN);
      }
    }
    gl.disableVertexAttribArray(4);
  };
  if (close && shadeProg && through <= 0) {
    scene(shadeProg, moon); shipTell(shadeProg);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2);
    rocks(shadeProg, false);
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.useProgram(moonProg.p); faceNow = -1;
  }
  rocks(moonProg, true);
  gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.disableVertexAttribArray(3);
  if (through > 0) gl.disable(gl.BLEND);
  if (moon.after) moon.after(gl);                      // (what stands on its ground: the Apollo landers — see /moon-apollo.js)
}
// The sun, out of the planet's air, is drawn by /sun.js (window.sunFx) where the page has it: its body, its corona
// and what it throws off, and its glare. In the air the sky draws the sun itself, and between the two they cross-fade
// (cam.sunFx: how much of it is sun.js's; see step). It is drawn in two parts. Its body goes in first, with depth, so
// the worlds hide it and are hidden by it. Its light — the corona, the arches and flares, and the glare — goes in
// after the planets that stand beyond the sun (drawSunLight) and before everything nearer: so a planet seen past the
// sun's edge has the sun's light over it and is lost in it there, as it would be to the eye, and is not laid on top
// of the light; and every world nearer than the sun is drawn over that light, as it always was.
let sunOk = null;
const sunP = { proj: [0, 0, 0], depth: [0, 0], cam: camW, center: [0, 0, 0], radius: sun.R, time: 0, size: [0, 0], fade: 0, visible: 1 };
const sunReady = () => sunOk === true;                // (the file comes a moment after the page: until it has, the sky's own sun)
function sunInit(){ if (sunOk === null && window.sunFx) { try { sunOk = window.sunFx.init(gl) !== false; } catch (e) { sunOk = false; } gl.activeTexture(gl.TEXTURE0); } }   // (some 40 ms, once: done as the file arrives, between frames)
function drawSun(){
  const v = sky.view, asp = sky.cv.width / sky.cv.height, d = sub(sun.pos, camPos);
  sunP.proj[0] = 2 * cam.focal * v.visH / asp; sunP.proj[1] = 2 * cam.focal * v.visH; sunP.proj[2] = 1 - 2 * v.cy;
  sunP.depth[0] = (farPlane + nearPlane) / (farPlane - nearPlane); sunP.depth[1] = -2 * farPlane * nearPlane / (farPlane - nearPlane);
  sunP.center[0] = d[0]; sunP.center[1] = d[1]; sunP.center[2] = d[2];
  sunP.radius = sun.R; sunP.time = s.t; sunP.size[0] = sky.cv.width; sunP.size[1] = sky.cv.height; sunP.fade = cam.sunFx;
  // how much of its disc the planet or the moon hides from the camera: its glare, which is in the eye, goes with it
  const far = len(d), wide = Math.asin(Math.min(1, sun.R / far));
  let seen = 1;
  for (const b of [planet, moon]) {
    const w = sub(b.pos, camPos), wl = len(w);
    if (wl > far) continue;
    const size = Math.asin(Math.min(1, b.R / wl)), apart = Math.acos(clamp(dot(w, d) / (wl * far), -1, 1));
    seen *= sstep(size - wide, size + wide, apart);
  }
  for (const b of PLANETS) {                         // (and one of the other planets, should it come before the sun)
    if (b.ghost) continue;                           // (not the space station: it is a speck before the sun)
    const w = sub(b.pos, camPos), wl = len(w);
    if (wl > far) continue;
    const size = Math.asin(Math.min(1, b.R / wl)), apart = Math.acos(clamp(dot(w, d) / (wl * far), -1, 1));
    seen *= sstep(size - wide, size + wide, apart);
    if (b.airAt && wl < b.R + 40) seen *= b.airAt(sub(camPos, b.pos)).sun;   // (from within its air: what of the sun comes through)
  }
  sunP.visible = seen;
  sunP.part = 1;                                     // (its body alone: its light waits for the planets beyond it)
  try { window.sunFx.draw(gl, sunP); } catch (e) { sunOk = false; }
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);   // (as the worlds expect it, whatever was done)
  for (let a = 1; a < 5; a++) gl.disableVertexAttribArray(a);
}
// …and its light, as drawSun left it set up for this frame.
function drawSunLight(){
  sunP.part = 2;
  try { window.sunFx.draw(gl, sunP); } catch (e) { sunOk = false; }
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
  for (let a = 1; a < 5; a++) gl.disableVertexAttribArray(a);
}
// The Earth seen from inside its own shadow — from the Moon in an eclipse, most of all — has the sun behind it, and
// a thin ring of red light round its dark disc: the sunlight its air bends round to the eye (/sun.js draws it: see
// ring there). It comes as the sun's disc goes behind the Earth, and from far enough out to be in that light at
// all (as shipLight has it). It goes in after the clouds, over them: it is light in the air above them.
const ringP = { center: [0, 0, 0], radius: PLANET_R, top: 3.5, sun: [0, 0, 0], sunRadius: sun.R, strength: 0, cam: camW, proj: sunP.proj, depth: sunP.depth };
function drawRing(){
  if (!(cam.sunFx > 0) || !window.sunFx.ring) return;
  ringP.strength = cam.sunFx * Math.pow(1 - sunPast(camPos, planet), 3) * (1 - sstep(0.25, 0.60, eclipseAt.size));
  if (ringP.strength < 0.003) return;
  for (let i = 0; i < 3; i++) { ringP.center[i] = planet.pos[i] - camPos[i]; ringP.sun[i] = sun.pos[i] - camPos[i]; }
  try { window.sunFx.ring(gl, ringP); } catch (e) {}
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
}
// The real stars and the Milky Way are drawn by /stars.js (window.starsFx), and the aurora over the Earth's poles
// by /aurora.js (window.auroraFx), where the page has them. Both are lights behind the clouds: the stars go in
// straight after the sky and before anything else (behind()); the aurora after the worlds, which hide it — what
// of it lies beyond the cloud shell before the clouds are laid over (drawWorld(0)), the rest after (drawWorld(1)).
// Under the cloud base, where the clouds are otherwise part of the sky, both go in between sky and cloud.
let starsOk = null, auroraOk = null, auroraSeen = false;
const fxProj = [0, 0, 0], fxDepth = [0, 0], fxSize = [0, 0];
const starP = { cam: camW, sky: null, proj: fxProj, size: fxSize, scale: 1, time: 0, show: 0, air: 0, up: [0, 1, 0], dip: 0, sun: [0, 0, 1], glare: [0.10, 0.55] };
const auroraP = { center: [0, 0, 0], radius: PLANET_R, earth: new Float32Array(9), sun: SUN_DIR, cam: camW, proj: fxProj, depth: fxDepth, time: 0, size: fxSize,
  base: 7.0, top: 11.5, deckTop: sky.layer.top - SEA, part: 0, noDepth: false, strength: 1, airglow: 1 };   // (its foot just over the cloud deck, and the cloud towers standing up into it. base, top: its foot and its top over the sea)
const starsReady = () => starsOk === true && !!window.starsFx.ready, auroraReady = () => auroraOk === true;
function starsInit(){ if (starsOk === null && window.starsFx) { try { starsOk = window.starsFx.init(gl) !== false; starP.sky = window.starsFx.frame(POLE, SUN_DIR); } catch (e) { starsOk = false; } gl.activeTexture(gl.TEXTURE0); } }
function auroraInit(){ if (auroraOk === null && window.auroraFx) { try { auroraOk = window.auroraFx.init(gl) !== false; } catch (e) { auroraOk = false; } gl.activeTexture(gl.TEXTURE0); } }
function fxLens(){
  const v = sky.view, asp = sky.cv.width / sky.cv.height;
  fxProj[0] = 2 * cam.focal * v.visH / asp; fxProj[1] = 2 * cam.focal * v.visH; fxProj[2] = 1 - 2 * v.cy;
  fxDepth[0] = (farPlane + nearPlane) / (farPlane - nearPlane); fxDepth[1] = -2 * farPlane * nearPlane / (farPlane - nearPlane);
  fxSize[0] = sky.cv.width; fxSize[1] = sky.cv.height;
}
// Near the sun the ship heats: its hull glows by how hot it has got, and it sheds vapour, sparks and at the last
// chips of itself. All of that is /heat.js (window.heatFx), where the page has it: it is told where the ship is,
// from the sun, and says how hot (for the ship's shader, see SHIP_VS) and draws what is shed. Far from the sun it
// says nothing, and nothing is done.
let heatOk = null;
const heatP = { time: 0, pos: [0, 0, 0], vel: [0, 0, 0], ax: null, push: null, radius: sun.R, alive: true, eye: [0, 0, 0], cam: camW, proj: fxProj, depth: fxDepth };
function heatInit(){ if (heatOk === null && window.heatFx) { try { heatOk = window.heatFx.init(gl, mesh, OPAQUE, SCALE) !== false; } catch (e) { heatOk = false; } } }
function heatNow(){
  if (heatOk !== true) return null;
  for (let i = 0; i < 3; i++) { heatP.pos[i] = s.pos[i] - sun.pos[i]; heatP.vel[i] = s.vel[i] - sun.vel[i]; heatP.eye[i] = s.pos[i] - camPos[i]; }
  heatP.time = s.t; heatP.ax = s.shipAx; heatP.push = s.push; heatP.alive = !s.boom;
  try { return window.heatFx.step(heatP); } catch (e) { heatOk = false; return null; }
}
// The deep-space drive (FAR_DRIVE: the autopilot's, and the hand's "warp drive"), as it is seen: /drive.js
// (window.driveFx), where the page has it. Each frame it is told how much of the drive is on and what the engines
// are doing, and says how far the camera is left behind as the ship lurches forward and where it then stands, how
// much wider the view, how much longer and brighter the flames, how hot the metal round the engines and how the
// retro jets run; and it draws the flash and the blast at the engines, the light at the nose, and the
// stars' trails as the view widens. With the drive off, and what it left died away, it says nothing: every line
// that asks it then gives what it gave before there was one.
let driveOk = null, deepFx = null;                      // (deepFx: what it said this frame, or null)
const driveP = { time: 0, drive: 0, full: 1, boost: 0, brake: 0, retro: 0, air: 0, high: 1e9, aloft: 1e9, alive: true, ax: null, eye: [0, 0, 0], cam: camW, proj: fxProj, depth: fxDepth, scale: SCALE };
function driveInit(){ if (driveOk === null && window.driveFx) { try { driveOk = window.driveFx.init(gl) !== false; } catch (e) { driveOk = false; } } }
function driveNow(){
  if (driveOk !== true) return null;
  driveP.time = s.t; driveP.drive = ((s.drive || 1) - 1) / (FAR_DRIVE - 1);   // (a hand's, lit stronger than the autopilot's, is more than 1: /drive.js shows more for it)
  driveP.boost = s.warpNear ? 0 : s.boost * s.lit;   // (s.warpNear: too near a world the hand's drive only brakes, and the main engines burn as they ordinarily do)
  driveP.brake = Math.max(-s.thr, 0); driveP.retro = Math.max(-s.push[2], 0) / RETRO; driveP.alive = !s.boom;
  driveP.full = s.warp && typeof WARP === "number" ? (WARP - 1) / (FAR_DRIVE - 1) : 1; driveP.air = Math.max(s.air || 0, s.fair || 0); driveP.high = Math.min(s.alt, s.falt === undefined ? s.alt : s.falt); driveP.aloft = s.aloft;   // (how much drive there will be once it is all up: a hand's may be more than the autopilot's; the air the ship is in, its height over the world it is by, and how long since it stood on one)
  try { return window.driveFx.step(driveP); } catch (e) { driveOk = false; return null; }
}
// What moves in the Earth's air — birds over its coasts and whatever else that file has (it says what) — is
// /earth-fx.js (window.earthFx), where the page has it and the Earth is the real one. Each frame it is told where the
// camera and the ship are, in the planet's own axes, and says whether anything of it is near; what is, it draws over
// the planet's ground, under its clouds, and what of it is light again over them, by the ground's own light (it is
// handed the text the ground's shaders share, and scene() tells its programs what theirs are told).
let fxOk = null, fxSeen = false;
const earthP = { time: 0, eye: null, fwd: null, ship: null, vel: null, sun: null, calm: false, scene: P => scene(P, planet) };
function earthFxInit(){
  if (fxOk !== null || !window.earthFx) return;
  if (!real) return void setTimeout(earthFxInit, 250);   // (the Earth's ground has not come yet)
  try { fxOk = real === 1 && window.earthFx.init(gl, { radius: PLANET_R, terrain: terra, sky, ground: p => PLANET_R + Math.max(earthLand(p), 0), glsl: WORLD + HEAD, program, lightning: SCRIPT_DIR + "terrain/lightning.bin" }) !== false; } catch (e) { fxOk = false; }
  gl.activeTexture(gl.TEXTURE0);
}
function earthFxNow(){
  fxSeen = false;
  if (fxOk !== true) return;
  earthP.time = s.t; earthP.eye = into(planet, camPos); earthP.fwd = into(planet, camView[2]); earthP.ship = into(planet, s.pos); earthP.vel = into(planet, sub(s.vel, windAt(s.pos)));
  earthP.sun = into(planet, norm(sun.pos)); earthP.calm = s.mode === "intro";
  try { fxSeen = !!window.earthFx.step(earthP); } catch (e) { fxOk = false; }
}
function drawEarthFx(part){
  try { window.earthFx.draw(gl, earthP, part); } catch (e) { fxOk = false; }
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
  for (let a = 1; a < 5; a++) gl.disableVertexAttribArray(a);
}
function drawAurora(part, noDepth){
  auroraP.part = part; auroraP.noDepth = noDepth;
  if (sky.dotCell > 0) auroraP.dotCell = sky.dotCell;   // (a cell of the clouds' lattice of dots, as the sky draws it just now: the aurora's dots stand on that lattice at every size of window — reckoned apart, the two came off each other where the sky counts its dots fewer)
  try { window.auroraFx.draw(gl, auroraP); } catch (e) { auroraOk = false; }
  gl.depthMask(true); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
  for (let a = 1; a < 5; a++) gl.disableVertexAttribArray(a);
}
// What is behind the clouds and the worlds: called by the sky once it has drawn itself (under: from under the cloud base).
function behind(under){
  fxLens();
  if (cam.starFx > 0 && starP.show > 0.004) { try { window.starsFx.draw(gl, starP); } catch (e) { starsOk = false; } }
  if (deepFx && deepFx.streak && cam.starFx > 0) { try { window.driveFx.stars(gl, starP, cam.focal); } catch (e) {} }   // (as the deep-space drive lights and the view punches wider: the stars' trails, for that moment)
  if (under && auroraSeen) drawAurora(0, true);
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true); gl.activeTexture(gl.TEXTURE0);
  for (let a = 1; a < 5; a++) gl.disableVertexAttribArray(a);
}
// The other planets: Mercury, Venus and Mars (/planets.js, window.planetsFx: which see). That file says what they
// are — their sizes, their pulls, their tracks round the sun — and draws them; here they are taken into the lists
// of worlds (adoptPlanets), and from then on are locked on to, flown to, gone round and stood on as the Moon is.
// It comes a moment after the page has begun, as /sun.js does. If it does not come, or cannot draw, there are no
// other planets and nothing else is any different.
// They are drawn with the worlds: those beyond the Earth with what lies under its clouds, any nearer than it in
// front. planetP.veil: how much of what is already drawn where a planet stands is light of the Earth's own sky,
// in front of it — all of it by day in the air, none by night or out in space — which a planet's unlit side
// must not hide (see /planets.js).
let planetsOk = null;
const planetP = { list: [], eye: null, cam: camW, proj: fxProj, depth: fxDepth, size: fxSize, sun: sun.pos, sunR: sun.R, time: 0, veil: 0, glare: 0, front: 0, grounded: null, shadeOf: null };
function adoptPlanets(){
  if (planetsOk !== null || !window.planetsFx) return;
  try {
    const list = window.planetsFx.worlds({ sun, toSun: SUN_DIR, ecliptic: ECLIPTIC, pole: POLE, earthR: PLANET_R, earthG: planet.g });
    planetsOk = window.planetsFx.init(gl, { gl, glsl: WORLD + HEAD, stone: STONE_GLSL, eclipse: ECLIPSE, lamp: { glsl: LAMP, tell: lampTell }, ship: { head: SHIP_HEAD, glsl: SHIP_SHADE, tell: shipTellAt }, later, faceX, onGlobe: (b, x, z, out) => onGlobe(b, x, SEA, z, out) }) !== false;
    if (planetsOk) for (const b of list) { b.move(s.t); PLANETS.push(b); WORLDS.push(b); OTHERS.push(b); HAILS.push(b); }
  } catch (e) { planetsOk = false; }
  gl.activeTexture(gl.TEXTURE0);
  if (planetsOk && AT_PLANET) atPlanet();
}
// One of the other planets drawn as ground: its chunks, by the program /planets.js makes for them (b.program) with
// what that program wants of this planet (b.paint) — once every chunk of it is built (b.todo 0), which is before
// the camera is near enough to tell the ball from them: from far off its relief is drawn almost flat (as the
// Moon's is), and should its ground come late it rises from flat over a second (b.rise), not all at once.
let skirtIdx = null;                                  // (the triangles of a skirted chunk, built finely and coarsely: see buildGround)
function planetGround(b){
  if (b.todo || (b.hid && b.hid(len(b.eye)))) return false;   // (…or none of it can be seen: Venus's, from in its cloud or over it)
  let P = null; try { P = b.program(); } catch (e) { b.pieces && leaveLand(b); b.land = null; return false; }
  if (!P) return false;
  gather(b);
  scene(P, b);
  const far = len(b.eye);
  gl.uniform1f(P.u.tall, b.rise * (1 - 0.94 * sstep(2 * b.R, 0.95 * b.reach[1], far)));
  planetP.eye = camPos; planetP.time = s.t;
  b.paint(gl, P, planetP, sstep(2 * b.R, 0.95 * b.reach[1], far));
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enableVertexAttribArray(0);
  if (!skirtIdx) skirtIdx = [N, NF].map(n => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, quads(n + 2), gl.STATIC_DRAW); return buf; });
  faceNow = -1;
  gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2); gl.enableVertexAttribArray(3);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, skirtIdx[0]);
  for (const [c, , p] of seen) ground(P, c, p, (N + 2) * (N + 2) * 6);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, skirtIdx[1]);
  for (const p of bare) ground(P, p.far, p, (NF + 2) * (NF + 2) * 6);
  gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.disableVertexAttribArray(3); gl.activeTexture(gl.TEXTURE0);
  if (b.after) { fxLens(); b.after(gl, planetP, seen); }   // (what stands on its ground: Mars's rovers — see /planets-rovers.js)
  return true;
}
// One of the other planets in the Earth's shadow — Mars, once a round of its track: what its own programs are told
// (see /planets.js: tellShade), as the Moon's are told for an eclipse of the Moon. Nothing, unless some of the
// planet is within the Earth's partial shadow.
const shadeTold = { by: planet, red: 0 };
function shadeOf(b){
  if (b.far < sun.far) return null;
  const es = sub(planet.pos, sun.pos), D = len(es), ax = es.map(v => v / D), q = sub(b.pos, planet.pos), z = dot(q, ax);
  if (z <= 0) return null;
  const off = Math.sqrt(Math.max(dot(q, q) - z * z, 0));
  if (off > PLANET_R + z * (sun.R + PLANET_R) / D + b.R) return null;
  const out = off > 1e-4 ? add(q, ax, -z).map(v => v / off) : norm(cross(ax, [0.3, 0.9, 0.1]));
  sunPast(add(b.pos, out, b.R), planet);            // its outermost edge: the red comes up as the last of it goes into the full shadow (as moonRed has it)
  shadeTold.red = 0.04 + 0.96 * sstep(-0.15, 0.02, eclipseAt.deep);
  return shadeTold;
}
// Which planets go in under the sun's light (see drawSun): those farther from the camera than the sun is. One that
// is also nearer than the Earth or the Moon and stands across it in the view is left to its usual turn, after them:
// it writes no depth, so drawn before them it would be painted over by a world that is behind it.
function underSun(){
  const far = len(sub(sun.pos, camPos));
  for (const b of PLANETS) {
    const v = sub(b.pos, camPos), d = len(v);
    b.under = d > far;
    if (b.under) for (const w of [planet, moon]) {
      const u = sub(w.pos, camPos), l = len(u);
      if (d < l && Math.acos(clamp(dot(v, u) / (d * l), -1, 1)) < Math.asin(Math.min(1, 1.3 * w.R / l)) + Math.asin(Math.min(1, 1.5 * b.R / d))) b.under = false;
    }
  }
}
// The planets: (under) those the sun's light is to lie over, or else those of this turn of the worlds (front: nearer
// than the Earth's middle is, or not) that have not been drawn already.
function drawPlanets(front, under){
  if (planetsOk !== true) return;
  const rc = len(camPos), list = planetP.list; list.length = 0;
  for (const b of PLANETS) if (under ? b.under : !b.under && (len(sub(b.pos, camPos)) < rc && !(b.of === planet && rc < PLANET_R + AIR_TOP)) === !!front) list.push(b);   // (the space station, seen from inside the air, is beyond the clouds though it is nearer than the Earth's middle: it is drawn before them)
  if (!list.length) return;
  planetP.grounded = null;                             // (one with air whose ground has been drawn: its sky is still to draw, round that ground — Venus)
  for (let i = list.length - 1; i >= 0; i--) if (list[i].pieces && planetGround(list[i])) { if (list[i].hid) planetP.grounded = list[i]; else list.splice(i, 1); }   // (one whose real ground is built round the camera is drawn as ground, not as a ball)
  if (!list.length) return;
  fxLens();
  planetP.eye = camPos; planetP.time = s.t; planetP.front = front; planetP.shadeOf = shadeOf; planetP.veil = 1 - sstep(0, 0.3, starP.show); planetP.glare = cam.sunFx * sunP.visible;   // (the veil: as the Moon by day has it — gone once the stars begin to show)
  try { window.planetsFx.draw(gl, planetP); } catch (e) { planetsOk = false; }
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.activeTexture(gl.TEXTURE0);   // (as the worlds expect it, whatever was done)
  for (let a = 1; a < 5; a++) gl.disableVertexAttribArray(a);
}
// The worlds. Called twice a frame: first (0) for what lies under the planet's clouds — the planet, and the moon
// if it is beyond them; then (1) for what stands in front of them — the moon, when the camera is nearer to it.
// Starts the depth buffer the ship then shares.
function drawWorld(front){
  if (loading) return;                               // (waiting for the real Earth: the sky alone)
  const moonNear = len(sub(moon.pos, camPos)) < len(camPos);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  if (!front) {
    if (MATERIALS) { shipLight(); refreshProbe(); }
    gl.clear(gl.DEPTH_BUFFER_BIT);
    for (const b of PLANETS) b.under = false;
    if (cam.sunFx > 0) { drawSun(); underSun(); drawPlanets(0, true); drawSunLight(); }   // (the sun; the planets beyond it; its light over them)
    drawPlanets(0);
    earthFxNow();
    if (inFrame(planet)) { drawPlanet(); if (fxSeen) drawEarthFx(0); }
    if (!moonNear && inFrame(moon)) drawMoon();
    if (auroraSeen && cam.alt >= BASE) { fxLens(); drawAurora(1, false); gl.enable(gl.DEPTH_TEST); }
  } else {
    drawRing();
    if (fxSeen) drawEarthFx(1);                      // (its light in and over the clouds)
    if (moonNear && inFrame(moon)) drawMoon();
    drawPlanets(1);
    if (auroraSeen && cam.alt >= BASE) { fxLens(); drawAurora(2, false); }
  }
  gl.disable(gl.DEPTH_TEST);
}

// Standing, it rests on its two wingtip fins and the skid under its nose (see REST). The flight knows the ground by
// one point, under the ship's middle: so a ship that meets the ground leaning (let fall, it noses down some ten
// degrees) would be drawn with a foot in the ground until it has levelled. It is drawn lifted by however far its
// lowest foot is under, eased over a few frames: by nothing whenever all three are clear, as they are standing.
const FEET = [[-0.971, -0.215, -0.50], [0.971, -0.215, -0.50], [0, -0.215, 0.735]];   // the fins' low back corners and the skid's shoe, in the model
let footLift = 0;
function feetClear(){
  const b = s.on || refOf(s.pos), d = sub(s.pos, b.pos); let under = 0;
  if (!s.boom && b !== sun && b.top !== undefined && len(d) < b.R + b.top + 0.3 && len(d) - standR(b, d) < 0.12) for (const m of FEET) { const p = add(d, toWorld(s.shipAx, m), SCALE); under = Math.max(under, standR(b, p) - len(p)); }
  footLift += (Math.min(under, 0.03) - footLift) * 0.4; if (footLift < 1e-5) footLift = 0;
  return [norm(d), footLift];
}
// The ship, its engine light and its trails, in front of the clouds.
// (the ribbons of the trails, and an explosion's light: built each frame)
// Each point has a centre and two edges. Adjacent stretches share all three, with a gap in the
// index list between engines. Only the changing positions and colours go to the GPU each frame.
const RIBBON_POINTS = 2 * (2 * (TRAIL_N + EASE_N) - 1);
const ribbon = new Float32Array(RIBBON_POINTS * 3 * 10), ribbonGl = gl.createBuffer(), ribbonIdx = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, ribbonGl);
gl.bufferData(gl.ARRAY_BUFFER, ribbon.byteLength, gl.DYNAMIC_DRAW);
{
  const idx = new Uint16Array((RIBBON_POINTS - 1) * 12);
  for (let i = 0; i < RIBBON_POINTS - 1; i++) {
    const k = i * 3;
    idx.set([k, k + 1, k + 4, k, k + 4, k + 3, k, k + 2, k + 5, k, k + 5, k + 3], i * 12);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ribbonIdx);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
}
function hasTrail(){
  for (let i = 0; i < trailLive; i++) if (trailAir[i] || trailHot[i] || trailFar[i]) return true;
  return false;
}
function draw(){
  if (loading) return;
  const P = shipProg;
  gl.useProgram(P.p);
  if (MATERIALS) bindMaterial(P, null); else shipLight();
  const hot = heatNow();                               // (near the sun: how hot the hull is; and its light there is stronger, and redder)
  if (hot) for (let i = 0; i < 3; i++) sunc[i] *= hot.light[i];
  lens(P, (0.92 + 0.08 * Math.sin(s.t * 31)) * (1 + 0.9 * s.boost));
  const sun = toLocal(camView, lightDir), up = toLocal(camView, lightUp);
  gl.uniform3f(P.u.sun, sun[0], sun[1], sun[2]);
  gl.uniform3f(P.u.up, up[0], up[1], up[2]);
  gl.uniform4f(P.u.fog, 1.2 * ambc[0] + 0.36 * sunc[0], 1.2 * ambc[1] + 0.36 * sunc[1], 1.2 * ambc[2] + 0.36 * sunc[2], 0.85 * Math.min(1, s.fog * 1.6));
  gl.uniform3f(P.u.sunc, sunc[0], sunc[1], sunc[2]);
  gl.uniform3f(P.u.ambc, ambc[0], ambc[1], ambc[2]);
  gl.uniform1f(P.u.space, shipSpace);
  { const g = hot ? toLocal(camView, hot.grad) : ZERO3; gl.uniform4f(P.u.heat, g[0], g[1], g[2], hot ? hot.mean : 0); gl.uniform1f(P.u.wrap, hot ? hot.wrap : 0); }
  gl.uniform2f(P.u.noz, deepFx ? deepFx.noz[0] : 0, deepFx ? deepFx.noz[1] : 0);
  const bind = buf => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
  };
  for (let a = 0; a < 3; a++) gl.enableVertexAttribArray(a);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true);

  // the ship: its axes and position seen from the camera
  const ax = s.shipAx.map(a => toLocal(camView, a));
  const rot = [ax[0][0], ax[0][1], ax[0][2], ax[1][0], ax[1][1], ax[1][2], ax[2][0], ax[2][1], ax[2][2]];
  const feet = feetClear(), pos = toLocal(camView, add(sub(s.pos, camPos), feet[0], feet[1]));   // (lifted off any foot that would be under the ground: see feetClear)
  const place = () => { gl.uniformMatrix3fv(P.u.rot, false, rot); gl.uniform3f(P.u.pos, pos[0], pos[1] + s.drop, pos[2]); gl.uniform3f(P.u.scale, SCALE, SCALE, SCALE); };
  if (!s.boom) { place(); bind(meshBuf); drawHull(); }
  if (hot && hot.live) { fxLens(); try { window.heatFx.draw(gl, heatP); } catch (e) { heatOk = false; } gl.useProgram(P.p); }   // what the heat has it shed (it leaves the rest as it found it)

  if (sky.framebuffer) gl.colorMask(true, true, true, false);   // retain motion and gloss under particles
  gl.enable(gl.BLEND); gl.depthMask(false);
  // trails, already in camera space. Each is a ribbon along where its engine's exhaust now is: rounded between the
  // points it is kept as, and turned to face the camera — the way across it carried on from point to point, so
  // that it neither flips nor twists where the trail is seen end on (as it is, from behind a turning ship).
  if (trailLive > 2 && s.drop < 0.02 && !s.boom && hasTrail()) {
    let n = 0, split = 0;
    const frac = clamp(trailT / TRAIL_DT, 0, 1), lerpAt = (arr, a) => { const i = Math.min(Math.floor(a), TRAIL_N - 2); return arr[i] + (arr[i + 1] - arr[i]) * (a - i); };
    for (let e = 0; e < 2; e++) {
      if (e === 1) split = n / 30;
      const raw = [], old = [];
      for (let i = 0; i < trailLive; i++) {
        const q = toLocal(camView, [trailPts[e][3 * i] - camPos[0], trailPts[e][3 * i + 1] - camPos[1], trailPts[e][3 * i + 2] - camPos[2]]);
        if (q[2] < 0.10) {   // the trail ends short of the camera: at that depth itself, wherever between two of its points that falls, and its fade has taken it to nothing by then. (Ended at the last point short of it, it stopped in an edge; and with fewer than three points short of it, as at speed, none of it was drawn: gone for a frame each time a point came by.)
          if (i) { const p = raw[i - 1], u = (p[2] - 0.10) / (p[2] - q[2]); raw.push([p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, 0.10]); old.push(old[i - 1] + (i > 1 ? 1 : frac) * u); }
          break;
        }
        raw.push(q); old.push(i ? i - 1 + frac : 0);   // (how long each has been out: the newest is at the nozzle, the next a part of a step, the rest each a step longer)
      }
      if (raw.length < 2) continue;
      const eased = trailEase(raw, old, [-ax[2][0], -ax[2][1], -ax[2][2]], Math.max(TRAIL_EASE * 2.3 * SCALE * s.boost * (deepFx ? deepFx.flame : 1), 0.25 * SCALE)), P = eased.p, A = eased.a;   // (see trailEase)
      const c = [], at = [];                             // the ribbon's middle line, two points to each one kept; and how far down the trail each is
      for (let i = 0; i < P.length - 1; i++) {
        const p0 = P[Math.max(i - 1, 0)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(i + 2, P.length - 1)];
        for (let k = 0; k < 2; k++) {
          const u = k * 0.5;
          c.push(u ? trailBetween(p0, p1, p2, p3, u) : p1); at.push(A[i] + (A[i + 1] - A[i]) * u);                    // (the newest point is at the nozzle; the rest have each been out a step longer)
        }
      }
      c.push(P[P.length - 1]); at.push(A[A.length - 1]);
      const live = c.length, last = Math.max(trailLive - 2 + frac, 1);
      let prev = null;
      for (let i = 0; i < live; i++) {
        const a = Math.max(at[i], 0), hot = lerpAt(trailHot, a), drv = lerpAt(trailFar, a), w = (0.0065 + 0.05 * a / (TRAIL_N - 1)) * (1 + 0.5 * hot + 0.9 * drv);   // as wide as the nozzle where it leaves it (drv: the deep-space drive in it — wider, stronger and paler; and it begins a little way behind the nozzle, where the flame ends: see the next line but four)
        const tan = sub(c[Math.min(live - 1, i + 1)], c[Math.max(0, i - 1)]), x = cross(tan, c[i]), xl = len(x), tl = len(tan) * len(c[i]) + 1e-9;
        let pr = xl > 1e-9 ? [x[0] / xl, x[1] / xl, x[2] / xl] : [1, 0, 0];           // across the trail, facing the camera
        if (prev) {
          if (dot(pr, prev) < 0) pr = [-pr[0], -pr[1], -pr[2]];
          const sure = sstep(0.10, 0.32, xl / tl);                                   // seen end on, "across it" means little: the point before decides
          if (sure < 1) pr = norm([prev[0] + (pr[0] - prev[0]) * sure, prev[1] + (pr[1] - prev[1]) * sure, prev[2] + (pr[2] - prev[2]) * sure]);
        }
        prev = pr;
        const alpha = (0.16 * lerpAt(trailAir, a) + 0.50 * hot + 0.30 * drv) * (1 - Math.min(drv, 1) * (1 - sstep(0.2, 2.2, a))) * Math.pow(Math.max(1 - a / last, 0), 1.2) * sstep(0.25, 0.80 * pos[2], c[i][2]);   // gone before it reaches the camera
        const h = Math.min(hot + drv, 1), extra = Math.max(hot + drv - 1, 0);   // cool vapour; hot exhaust glows orange; the drive's, paler
        for (let j = 0; j < 3; j++) {
          const offset = j === 0 ? 0 : j === 1 ? -w : w;
          for (let k = 0; k < 3; k++) ribbon[n++] = c[i][k] + offset * pr[k];
          ribbon[n++] = 0; ribbon[n++] = 0; ribbon[n++] = 0;
          ribbon[n++] = 1; ribbon[n++] = 0.86 - 0.22 * h + 0.10 * extra; ribbon[n++] = 0.72 - 0.38 * h + 0.16 * extra;
          ribbon[n++] = j === 0 ? alpha : 0;
        }
      }
    }
    gl.uniformMatrix3fv(P.u.rot, false, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    gl.uniform3f(P.u.pos, 0, 0, 0);
    gl.uniform3f(P.u.scale, 1, 1, 1);
    bind(ribbonGl);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, ribbon.subarray(0, n));
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ribbonIdx);
    if (split > 1) gl.drawElements(gl.TRIANGLES, (split - 1) * 12, gl.UNSIGNED_SHORT, 0);
    if (n / 30 > split + 1) gl.drawElements(gl.TRIANGLES, (n / 30 - split - 1) * 12, gl.UNSIGNED_SHORT, split * 12 * 2);
  }
  // An explosion: a flash, a ball of fire that swells and thins, and sparks thrown out all ways, slowing and
  // falling; all of it light, drawn from nothing but the time since. Then nothing is left, and nothing else is drawn.
  if (s.boom) {
    const tt = s.boom.t, c0 = toLocal(camView, sub(s.pos, camPos)), down = toLocal(camView, norm(sub(s.boom.b.pos, s.pos)));
    let n = 0;
    const put = (x, y, z, r, g, b, a) => { ribbon.set([x, y, z, 0, 0, 0, r, g, b, a], n); n += 10; };
    const disc = (R, r, g, b, a) => { for (let k = 0; k < 20; k++) { const a0 = k * 0.31416, a1 = a0 + 0.31416; put(c0[0], c0[1], c0[2], r, g, b, a); put(c0[0] + R * Math.cos(a0), c0[1] + R * Math.sin(a0), c0[2], r, g * 0.6, b * 0.3, 0); put(c0[0] + R * Math.cos(a1), c0[1] + R * Math.sin(a1), c0[2], r, g * 0.6, b * 0.3, 0); } };
    disc(0.10 + 0.55 * (1 - Math.exp(-tt / 0.07)), 1.0, 0.96, 0.84, Math.exp(-tt / 0.16));             // the flash
    disc(0.16 + 0.42 * (1 - Math.exp(-tt / 0.30)) + 0.10 * tt, 1.0, 0.56, 0.16, 0.85 * Math.exp(-tt / 0.42));   // the fire
    for (let i = 0; i < 44; i++) {                       // the sparks
      const h1 = h3(i, 7, 11), h2 = h3(i, 3, 29), h4 = h3(i, 13, 5), y = 2 * h1 - 1, q = Math.sqrt(1 - y * y), az = 6.2832 * h2, sp = 0.5 + 1.5 * h4;
      const dir = [q * Math.cos(az), y, q * Math.sin(az) * 0.6], out = sp * (1 - Math.exp(-1.6 * tt)) / 1.6, vel = sp * Math.exp(-1.6 * tt), fall = 0.22 * tt * tt;
      const px = c0[0] + dir[0] * out + down[0] * fall, py = c0[1] + dir[1] * out + down[1] * fall, pz = c0[2] + dir[2] * out + down[2] * fall;
      const tx = dir[0] * vel + down[0] * 0.44 * tt, ty = dir[1] * vel + down[1] * 0.44 * tt, tl = Math.hypot(tx, ty) + 1e-6, L = 0.03 + 0.07 * vel, wd = 0.006 + 0.004 * h1;
      const ex = tx / tl * L, ey = ty / tl * L, sx = -ty / tl * wd, sy = tx / tl * wd, a = Math.pow(Math.max(1 - tt / (0.9 + 0.6 * h2), 0), 1.4), g = 0.85 - 0.45 * Math.min(tt, 1);
      put(px + sx, py + sy, pz, 1, g, 0.35, a); put(px - sx, py - sy, pz, 1, g, 0.35, a); put(px - ex, py - ey, pz, 1, g * 0.7, 0.2, 0);
    }
    gl.uniformMatrix3fv(P.u.rot, false, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    gl.uniform3f(P.u.pos, 0, 0, 0);
    gl.uniform3f(P.u.scale, 1, 1, 1);
    bind(ribbonGl);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, ribbon.subarray(0, n));
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.drawArrays(gl.TRIANGLES, 0, n / 10);
    gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);
    if (sky.framebuffer) gl.colorMask(true, true, true, true);
    gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
    return;
  }
  // spray, thrown up off the water where the ship has just passed low over it
  if (s.alt < 0.6 || (s.alt < planet.top + 0.6 && window.earthLife && window.earthLife.lake)) {   // (the sea; or, where the lakes are known, any water it may be low over)
    let n = 0;
    const dark = 1 - 0.86 * Math.min(Math.max(sky.night || 0, 0), 1), warm = 0.6 * Math.min(Math.max(sky.twi || 0, 0), 1), sr = (0.98 + 0.02 * warm) * dark, sg = (0.94 - 0.16 * warm) * dark, sb = (0.90 - 0.30 * warm) * dark;   // (spray is lit by the hour: white by day, warm at sunset, dim by night)
    const frac = Math.min(s.t - wakeAt[1], 0.15), ageOf = i => i ? (i - 1) * 0.15 + frac : 0, w = [0, 0, 0];
    for (let i = 0; i < 7 && wake[i * 4 + 7] > 0.001; i++) for (let m = 0; m < 3; m++) {      // three puffs to each stretch of its track
      const t = (m + 0.5) / 3;
      for (let k = 0; k < 3; k++) w[k] = wake[i * 4 + k] + (wake[i * 4 + 4 + k] - wake[i * 4 + k]) * t;
      const wl = len(w), age = ageOf(i) + (ageOf(i + 1) - ageOf(i)) * t, wi = outof(planet, w), wg = groundR(planet, wi), h = wl - wg;   // (the wash is kept in the planet's axes; h: over the water there, the sea's or a lake's)
      const f = (1 - sstep(0.10, 0.55, h)) * Math.exp(-age * 1.6) * (0.6 + 0.6 * s.boost);
      if (f < 0.02 || n + 180 > sprayBuf.length || (wg > PLANET_R + 1e-4 ? lakeAt(wi) !== 1 : onIce(wi))) continue;   // (off water — the sea's, or a lake's: not off land, nor off ice)
      const j = Math.max(i, 1) * 4, run = Math.hypot(wake[j + 4] - wake[j], wake[j + 5] - wake[j + 1], wake[j + 6] - wake[j + 2]);   // (how far the ship went in that stretch; its first, unfinished, is taken as long as the one before)
      const r = 0.045 + 0.26 * age, lift = (wg + 0.6 * r + 0.10 * age) / wl, c = toLocal(camView, [wi[0] * lift - camPos[0], wi[1] * lift - camPos[1], wi[2] * lift - camPos[2]]), a = 0.22 * f * Math.min(1, Math.max(0.125, run / 0.21)) * (1 - sstep(0.10, 0.30, r / Math.max(c[2], 1e-3))) * sstep(0, 0.10, age);   // (a slow ship's puffs lie on top of one another: each the fainter, or they are a white glare. And one that has come to fill the view is not drawn: the wash lies along the ship's track, where the camera that follows it is, and it looked at the ship through them. And it is thrown up behind the ship, not on it: none in its first tenth of a second)
      if (c[2] < 0.15 || a < 0.004) continue;
      for (let k = 0; k < 6; k++) {
        const t0 = k * 1.0472 + i + m, t1 = t0 + 1.0472;
        sprayBuf.set([c[0], c[1], c[2], 0, 0, 0, sr, sg, sb, a,
                      c[0] + r * Math.cos(t0), c[1] + 0.7 * r * Math.sin(t0), c[2], 0, 0, 0, sr, sg, sb, 0,
                      c[0] + r * Math.cos(t1), c[1] + 0.7 * r * Math.sin(t1), c[2], 0, 0, 0, sr, sg, sb, 0], n);
        n += 30;
      }
    }
    if (n) {
      gl.uniformMatrix3fv(P.u.rot, false, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
      gl.uniform3f(P.u.pos, 0, 0, 0);
      gl.uniform3f(P.u.scale, 1, 1, 1);
      bind(sprayGl);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, sprayBuf.subarray(0, n));
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, n / 10);
    }
  }
  // engine light: a pilot glow in each main nozzle, bright when it burns
  const glow = 0.92 + 0.08 * Math.sin(s.t * 31);
  const pilotGlow = glow * (0.30 * s.lit * (s.mains === undefined ? 1 : s.mains) + 1.6 * s.boost) * (deepFx ? deepFx.glow : 1);   // (standing on a world with its engines off: none. Shut down in flight: none. Under the deep-space drive: brighter)
  place(); bind(meshBuf);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
  if (pilotGlow > 0) { lens(P, pilotGlow); gl.drawArrays(gl.TRIANGLES, glowStart, GLOWS); }
  if (s.boost > 0.02) lens(P, glow * (1 + 0.9 * s.boost) * (deepFx ? deepFx.glow : 1));
  // the main engines' flames, one behind each nozzle, as long as they are burning hard (and longer under the deep-space drive)
  if (s.boost > 0.02) for (const x of [-0.262, 0.262]) {
    const o = toLocal(camView, toWorld(s.shipAx, [x * SCALE, -0.012 * SCALE, -0.875 * SCALE]));
    gl.uniform3f(P.u.pos, pos[0] + o[0], pos[1] + o[1] + s.drop, pos[2] + o[2]);
    gl.uniform3f(P.u.scale, SCALE * (deepFx ? deepFx.fat : 1), SCALE * (deepFx ? deepFx.fat : 1), SCALE * s.boost * (2.3 + 0.35 * Math.sin(s.t * 53 + x * 9)) * (deepFx ? deepFx.flame : 1));
    gl.drawArrays(gl.TRIANGLES, glowStart + GLOWS, FLAME);
  }
  lens(P, glow * (1 + 0.9 * s.boost));
  // The retro boosters at the nose and the lift engines at the wingtips: a jet from each nozzle, as long as it is
  // burning hard — forward from the one, down from the other.
  const T = s.push, jets = [];
  if (T[2] < -0.05 || (deepFx && deepFx.retroLen > 0.05)) for (const x of [-0.118, 0.118]) jets.push([x, -0.030, 0.71, 0, 0, 1, deepFx ? deepFx.retroLen : -T[2] / RETRO, deepFx ? 0.46 * deepFx.retroWide : 0.46]);   // (under the deep-space drive they run out, and fall back, over a moment: see /drive.js)
  if (T[1] > 0.05) for (const x of [-1.0, 1.0]) jets.push([x, -0.17, -0.30, 0, -1, 0, T[1] / LIFT, 0.62]);
  // The attitude jets, at the wingtips: small, and lit only while a turn is being started or stopped — up or down
  // from the two tips together to pitch it (they sit behind its middle), opposite ways to roll it, fore and aft to
  // swing its nose. In thick air its fins and wings do that work, and the jets are barely seen.
  {
    const q = 1 - 0.8 * airy(s.air), pt = s.rcs[0] * q, yw = s.rcs[1] * q, rl = s.rcs[2] * q;
    for (const sd of [-1, 1]) {
      const v = pt + sd * rl, y = sd * yw;              // (this tip to be pushed down, +; pushed back, +)
      if (v > 0.07) jets.push([sd, 0.075, -0.30, 0, 1, 0, 0.12 + 0.62 * Math.min(v, 1), 0.30]);
      if (v < -0.07) jets.push([sd, -0.13, -0.40, 0, -1, 0, 0.12 + 0.62 * Math.min(-v, 1), 0.30]);
      if (y > 0.07) jets.push([sd * 1.02, -0.03, -0.14, 0, 0, 1, 0.12 + 0.62 * Math.min(y, 1), 0.30]);
      if (y < -0.07) jets.push([sd * 1.02, -0.03, -0.46, 0, 0, -1, 0.12 + 0.62 * Math.min(-y, 1), 0.30]);
    }
  }
  for (const j of jets) {
    const z = [-j[3], -j[4], -j[5]], x = Math.abs(z[1]) > 0.5 ? [1, 0, 0] : [0, 1, 0], y = cross(z, x);
    const to = v => toLocal(camView, toWorld(s.shipAx, v)), cx = to(x), cy = to(y), cz = to(z), o = to([j[0] * SCALE, j[1] * SCALE, j[2] * SCALE]);
    gl.uniformMatrix3fv(P.u.rot, false, [cx[0], cx[1], cx[2], cy[0], cy[1], cy[2], cz[0], cz[1], cz[2]]);
    gl.uniform3f(P.u.pos, pos[0] + o[0], pos[1] + o[1] + s.drop, pos[2] + o[2]);
    gl.uniform3f(P.u.scale, SCALE * j[7], SCALE * j[7], SCALE * j[6] * (0.80 + 0.10 * Math.sin(s.t * 47 + j[0] * 31)));
    gl.drawArrays(gl.TRIANGLES, glowStart + GLOWS, FLAME);
  }
  if (deepFx && deepFx.live && !s.boom) { fxLens(); for (let i = 0; i < 3; i++) driveP.eye[i] = s.pos[i] - camPos[i]; driveP.ax = s.shipAx; try { window.driveFx.draw(gl, driveP); } catch (e) { driveOk = false; } gl.useProgram(P.p); }   // the deep-space drive: the flash and the blast as it lights, the plume while it burns, the light at the nose
  // the lamps themselves: a small bright point at each side of the nose, and a little glow round it, as they come up
  if (lampGlow > 0.004) {
    const g = lampGlow * lampGlow * (3 - 2 * lampGlow); let n = 0;
    for (const x of [-LAMP_AT[0], LAMP_AT[0]]) {
      const o = toLocal(camView, toWorld(s.shipAx, [x * SCALE, LAMP_AT[1] * SCALE, LAMP_AT[2] * SCALE])), c = [pos[0] + o[0], pos[1] + o[1] + s.drop, pos[2] + o[2]];
      for (const [r, a, e] of [[0.0055, g, 0.72], [0.020, 0.30 * g, 0.50]]) for (let k = 0; k < 12; k++) {
        const a0 = k * 0.5236, a1 = a0 + 0.5236;
        ribbon.set([c[0], c[1], c[2], 0, 0, 0, 1.0, 0.95, 0.84, a,
                    c[0] + r * Math.cos(a0), c[1] + r * Math.sin(a0), c[2], 0, 0, 0, 1.0, 0.86, e, 0,
                    c[0] + r * Math.cos(a1), c[1] + r * Math.sin(a1), c[2], 0, 0, 0, 1.0, 0.86, e, 0], n);
        n += 30;
      }
    }
    lens(P, 1);
    gl.uniformMatrix3fv(P.u.rot, false, [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    gl.uniform3f(P.u.pos, 0, 0, 0);
    gl.uniform3f(P.u.scale, 1, 1, 1);
    bind(ribbonGl);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, ribbon.subarray(0, n));
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.drawArrays(gl.TRIANGLES, 0, n / 10);
  }

  // …and their beam in the air, where the air shows it (see BEAM_FS): over the part of the picture it can be in,
  // at the lamps' own depth — so the ship, which is nearer than its lamps, and any ground nearer still, hide it.
  const murk = lampGlow > 0.004 ? lampMurk() : 0, L = murk > 0.004 ? lampsNow() : null;
  if (L) {
    const B = beamJob.done(), to = toLocal(camView, L.to), mid = toLocal(camView, sub(L.at, camPos));
    if (B && mid[2] > nearPlane * 1.5) {
      // the part of the picture it can be in: round the lamps, and round the beam as far as any of it is seen (all of the picture, if that goes behind the eye)
      const v = sky.view, asp = sky.cv.width / sky.cv.height, px = 2 * cam.focal * v.visH / asp, py = 2 * cam.focal * v.visH, pz = 1 - 2 * v.cy;
      let x0 = 1, x1 = -1, y0 = 1, y1 = -1, all = false;
      const take = (q, r) => { if (q[2] - r < 0.05) { all = true; return; } const z = q[2] - r, x = q[0] * px / q[2], y = q[1] * py / q[2] + pz, dx = r * px / z, dy = r * py / z; x0 = Math.min(x0, x - dx); x1 = Math.max(x1, x + dx); y0 = Math.min(y0, y - dy); y1 = Math.max(y1, y + dy); };
      take(mid, 0.05);
      for (const d of [2, 5, 10, 0.8 * LAMP_FAR]) take([mid[0] + to[0] * d, mid[1] + to[1] * d, mid[2] + to[2] * d], d * 0.235);   // (0.235: a little over the tangent of twelve and a half degrees)
      if (all) { x0 = y0 = -1; x1 = y1 = 1; }
      x0 = Math.max(x0, -1); y0 = Math.max(y0, -1); x1 = Math.min(x1, 1); y1 = Math.min(y1, 1);
      if (x1 > x0 && y1 > y0) {
        gl.useProgram(B.p);
        lens(B, 1);
        gl.uniform4f(B.u.box, x0, y0, x1 - x0, y1 - y0);
        gl.uniform1f(B.u.at, mid[2]);
        gl.uniform3f(B.u.a, mid[0], mid[1], mid[2]);
        gl.uniform3f(B.u.to, to[0], to[1], to[2]);
        const near = planetAt(s.pos) || (len(sub(s.pos, moon.pos)) < len(s.pos) ? moon : planet), c = toLocal(camView, sub(near.pos, camPos)), rg = near === sun ? 0 : groundR(near, sub(s.pos, near.pos));
        gl.uniform4f(B.u.gnd, c[0], c[1], c[2], rg > 0 ? rg : 0);
        gl.uniform4f(B.u.k, 1.5 * murk, Math.min(1, L.lit / LAMP_LIT), 0, LAMP_FAR);   // (how much the air shows; and the lamps coming up, or lost in daylight)
        gl.uniform2f(B.u.thick, 0.20 * murk, LAMP_THIN * LAMP_THIN);
        gl.bindBuffer(gl.ARRAY_BUFFER, beamBuf);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    }
  }
  gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);
  gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
  if (sky.framebuffer) gl.colorMask(true, true, true, true);
}

// ── Controls ──
// The ship flies the way it is built, and the main engines at its tail are how it is flown: Space burns
// them while it is held, and speed is height — in air its wings lift it by its speed, and out of the air its speed
// across the sky is its orbit. Space twice quickly locks them on; Space again, or the brake, lets them go.
// Shift: the retro boosters, at its nose. R: the lift engines, at its wingtips, for getting off the ground and settling
// onto it. Left and right arrows: bank — and in air a banked ship turns, its lift carrying it round and
// its nose following; twice quickly, a barrel roll to that side. Up and down arrows: nose up, nose down. W A S D are
// the four arrows. Q / E: the rudder. Out of the air the same keys roll it, pitch it and swing its nose, and nothing else: there is no air to
// turn on. With the mouse or a finger, press and hold: the ship banks and turns toward the pointer with its main
// engines lit, and a quick swipe sideways is a barrel roll.
// On the ground or the sea, Space alone runs it up to flying speed and its wings lift it off; R lifts it straight up.
// It can be landed, or splashed down, slowly; struck too fast, it is destroyed and the page begins again.
// A world near the middle of the view, or under the pointer, is marked with its name: a click or a tap on it locks
// on to it (T does too: the Moon, the Earth, the sun, none). A locked world carries its own controls — match velocity
// (X, held), autopilot (Enter), unlock — to click, tap or key. Any of the flying keys takes the ship back from the
// autopilot. From the first touch of a flying control the ship is the visitor's — until it has been left alone at
// the planet for a while (see AWAY), when it flies itself again until any control is touched.
const KEYS = { " ": "fwd", Shift: "back", w: "pu", s: "pd", r: "up", f: "warp", ArrowUp: "pu", ArrowDown: "pd", ArrowLeft: "rl", ArrowRight: "rr", a: "rl", d: "rr", q: "yl", e: "yr", x: "match", t: "lock", Enter: "go", c: "cruise", v: "view" };
// (By a planet that has moons of its own — in its reach, or by one of them — T comes to those moons FIRST, before
// the Earth's Moon and the rest: from Mars's orbit Phobos was seven presses away, behind every other world.)
// (A thing too small to be seen from far — the space station, b.seen — is in T's round, and can be clicked or marked,
// only within that distance of its world's middle. At the Earth it comes second: the first T at home is still the Moon,
// which the worlds' list begins with.)
const offered = b => !b.seen || len(sub(s.pos, b.of.pos)) < b.seen;
const lockOrder = () => { const at = sphereOf(s.pos), home = at && at.of ? at.of : at, mine = home ? HAILS.filter(b => b.of === home && offered(b)) : [], rest = HAILS.filter(b => b.of !== home && offered(b)); return !mine.length ? rest : home === planet ? rest.slice(0, 1).concat(mine, rest.slice(1)) : mine.concat(rest); };
const nextLock = back => { const L = lockOrder(), i = L.indexOf(s.target), n = L.length; return back ? (i < 0 ? L[n - 1] : i ? L[i - 1] : null) : i + 1 < n ? L[i + 1] : null; };   // T goes round them: the moon, the planet, the sun (then Mercury, Venus and Mars, where the page has them), none; Shift + T, the other way
function lock(b){ s.target = b; dialAt = -1; if (!b && s.pilot) { s.pilot = null; s.held = false; } if (b && b.wake) b.wake(); }   // (b.wake: one of the other planets, locked on to, sends for its real ground)
function engage(){
  if (s.mode === "intro") return;
  if (!s.target) lock(refOf(s.pos) === planet ? moon : planet);
  s.touched = true;
  if (spaceToggles() && s.lock) { s.lock = false; dialAt = -1; }   // (engines turned on by Space: the autopilot has its own, and cuts them)
  if (s.pilot === s.target) { s.pilot = null; s.held = false; return; }   // Enter again: hand it back
  s.pilot = s.target; s.held = false; s.barrel = null; s.arrived = null; if (s.cruise) setCruise(false);
}
let spaceTap = -1e9, spaceLetGo = false;
// THE CARD OF CONTROLS IS NOT A CONTROL. Opening it, reading it and closing it leave the flight as it was: the
// autopilot, the cruise, a landing, the boost, the engines' lock, the game's own flight, a ship left standing.
// The key that closes it is used up in closing it (shut: until it is let go). And "?" is typed with Shift, which
// is the brake and goes down first. In the pilot's own hands the brake acts on the frame, as it always did, and
// a "?" that follows only lets it go again (and sets back a lock it let go). While something else has the ship
// (the autopilot, the cruise, a landing, the game's own flight, a ship left standing), where the brake's work is
// to take the ship back, Shift waits BACK_WAIT to see whether it is the Shift of a "?": taken back that much
// later, or when Shift is let go if that is sooner, or not at all if the "?" comes.
// With the card open a bare Shift closes nothing (it may be the Shift of the "?" that will close it), and nor does
// Control, Alt or the command key, alone or with another key: those are the browser's.
// None of this outlives the keys: when the window loses them, the page is hidden, the page begins again, a
// link's picture is held or the ship is wrecked, what was waiting is dropped (backClear), and nothing is held on.
const shut = {}, BACK_WAIT = 350; let backWait = 0, backWas = null, shiftShut = false;
const backNow = held => { backWait = 0; stir(); spaceTap = -1e9; if (s.lock) { s.lock = false; dialAt = -1; } if (!s.keys.back) note("back"); (s.taps || (s.taps = {})).back = true; if (s.cruise) setCruise(false); if (held) s.keys.back = true; };
const backNot = () => { if (backWait) { backWait = 0; shiftShut = true; } else if (backWas && s.keys.back && performance.now() - backWas.t < BACK_WAIT) { s.keys.back = false; if (backWas.lock && !s.lock) { s.lock = true; dialAt = -1; } shiftShut = true; } backWas = null; };
const backClear = () => { backWait = 0; backWas = null; shiftShut = false; };
const backDue = () => { if (!backWait) return; if (placing || s.boom) backClear(); else if (performance.now() - backWait > BACK_WAIT) backNow(true); };             // when the engines' key last went down, for its double tap; and whether that press let a lock go
const lastTap = { rl: -1e9, rr: -1e9 };            // when each roll key last went down, for double-taps
const keyOf = e => KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
const used = { fwd: 0, steer: 0, pitch: 0, up: 0, back: 0, lock: 0, engLock: 0, warp: 0, dbl: 0 };   // how often each thing has been done: a key is suggested only until it has been used
let fwdSince = 0;                                    // since when the engines' key has been held down
const note = k => { if (engOff === 0 && fromOpening && k !== "fwd") dialAt = -1;   /* (the first key after the opening: the prompt line is brought up to date at once, not at the readout's next beat) */ if (k === "fwd") { used.fwd++; fwdSince = performance.now(); if (engOff === 1) dialAt = -1; } else if (k === "rl" || k === "rr" || k === "yl" || k === "yr") used.steer++; else if (k === "pu" || k === "pd") { used.pitch++; used.steer++; } else if (k === "up") used.up++; else if (k === "back") used.back++; };
let woke = 0;                                         // when a key, a button or the pointer was last touched (the cruise's quiet screen comes back at that)
let watching = /[?&](?:eclipse|transit|volcano)=/.test(location.search);   // the page was opened to watch something (an eclipse, a transit, a volcano), and no control has been touched yet
const stir = () => { s.idle = 0; s.away = false; s.stay = false; watching = false; woke = performance.now(); };
// T, or TARGET, while the readout is pointing a world out ("MARS … CLICK, OR T, TO LOCK ON"): that world, the one
// its words name. (It used to go round the list whatever was pointed out: so that T under "MARS … T TO LOCK ON"
// locked the Moon.) With no world pointed out it goes round the list as it always did, and Shift + T the other way,
// always. And pressed again while the same world is still the one pointed out — the view has not changed since the
// last press — it goes round too: so tapping T still steps through every world, and never back and forth between
// two that are both near the middle. After a few seconds without a press, what is pointed out is taken again.
let lockSaw = null, lockAt = -1e9;
function lockHailed(back){
  const now = performance.now(), b = !back && hailing && (hailing !== lockSaw || now - lockAt > 4000) ? hailing : null;
  lockAt = now; lockSaw = null;
  queueMicrotask(() => { lockSaw = hailed(); });       // (what is pointed out once this press has done its work: pressed again under that, it goes round)
  if (b) { used.lock++; lock(b); }
  return !!b;
}
// F (or WARP by touch): the drive lit by hand, or cut. Where it may not be lit, a word of why.
function warpKey(){
  if (s.mode === "intro" || s.boom) return;
  if (s.warp) { s.warp = false; dialAt = -1; return; }
  if (s.pilot) { cue.textContent = "THE AUTOPILOT IS FLYING\nTAKE THE SHIP BACK FIRST"; cueUntil = s.t + 4; return; }
  const bar = warpOut();
  if (bar) { cue.textContent = DRIVE_SAYS + " IS NOT FOR BESIDE " + bar.the; cueUntil = s.t + 4; return; }
  if (s.cruise) setCruise(false);                    // (F takes the ship, as any flying key does)
  s.pilot = null; s.held = false; s.arrived = null; s.stay = false; s.land = null;
  s.warp = true; gentle = false; s.touched = true; s.idle = 0; s.away = false; used.warp++; dialAt = -1;
}
planet.warp = () => { warpKey(); return s.warp; }; planet.warpOut = warpOut; planet.WARP = WARP;   // (for tests)
// C: cruise on, or off. V: while it cruises, the other view of it.
function cruiseKey(){ if (!setCruise(!s.cruise) && !s.cruise && s.mode !== "intro" && !s.boom && (!sphereOf(s.pos) || station(sphereOf(s.pos)))) { cue.textContent = "CRUISE IS FOR FLYING OVER A WORLD\nFLY INTO ONE\u2019S GRAVITY FIRST"; cueUntil = s.t + 4; } dialAt = -1; }
function viewKey(){ if (s.cruise) { setView(cruiseView === "side" ? "chase" : "side"); dialAt = -1; } }   // any control touched: the ship is the visitor's again, at once
// (heldOver: the keys that went down while a link's picture was held — see `placing`. Nothing is flown, locked or opened
// under the veil; and a key still down when it lifts does nothing until it has been let go and pressed again. The
// browser's own keys are left alone throughout.)
const heldOver = {};
addEventListener("keydown", e => {
  const key = e.code || e.key;
  if (e.key === "Shift" && !e.repeat) shiftShut = false;   // (a Shift pressed afresh is itself, whatever became of the last one)
  if (placing) { heldOver[key] = true; return; }
  if (heldOver[key]) { if (e.repeat) return; delete heldOver[key]; }
  if (shut[key]) { if (e.repeat) return; delete shut[key]; }   // (the key that closed the card, still held: nothing; pressed afresh it is itself again)
  if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === "h" || e.key === "H" || e.key === "?")) { if (e.key === "?") backNot(); helpShow(!helpOn); return; }   // (it opens the card, or closes it, and does nothing else)
  if (helpOn) { if (e.key === "Shift") { if (!e.repeat && !s.keys.back) shut[key] = true; return; } if (e.key === "Control" || e.key === "Alt" || e.key === "Meta" || e.metaKey || e.ctrlKey || e.altKey) return; if (!e.repeat) { helpShow(false); shut[key] = true; } return; }   // (any other key closes it, and is used up in doing so; Shift and the browser's own keys close nothing. A Shift already braking when the card opened is not used up, nor by its own repeat: letting it go still lets the brake go)
  if (!e.repeat && (e.key === "z" || e.key === "Z") && !e.metaKey && !e.ctrlKey && !e.altKey) { s.lamps = !s.lamps; return; }   // (the lamps: a light, not a flying key — it takes the ship from nothing)
  if ((e.key === "l" || e.key === "L") && !e.metaKey && !e.ctrlKey && !e.altKey) { if (!e.repeat) spaceKey(); return; }   // (L: Space on and off, or held to burn. See spaceKey)
  if ((e.key === "g" || e.key === "G") && !e.metaKey && !e.ctrlKey && !e.altKey) { if (!e.repeat) gentleKey(); return; }   // (G: gentle, on and off. See gentleKey)
  if (!e.repeat && (e.key === "b" || e.key === "B") && !e.metaKey && !e.ctrlKey && !e.altKey) { stir(); landKey(); return; }   // (B: set the ship down — see landFly)
  if (!e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === HUD_KEY) { hudKey(); return; }   // (the head-up box, hidden or shown: see hudKey. Not a flying key)
  const k = keyOf(e);
  if (!k || e.metaKey || e.ctrlKey || e.altKey) return;
  if (k === "back") { if (backWait) return; if (!e.repeat && !s.keys.back) { if (s.cruise || s.pilot || s.land || s.away || s.stay || s.mode !== "manual") { backWait = performance.now(); return; } backWas = { t: performance.now(), lock: s.lock }; } }   // (see above: is it the Shift of a "?")
  stir();
  if (e.key === " " && spaceToggles()) { e.preventDefault(); if (!e.repeat && s.mode !== "intro" && !s.boom) { spaceTap = -1e9; spacePress(e.shiftKey); } return; }   // (Space turns the engines on and off: one press, once. The key is never "held": its own repeat, and a press under the title or in a wreck, set nothing)
  if (e.key === " " && !e.repeat && s.mode !== "intro" && !s.boom) {   // Space twice quickly: the main engines locked on; Space once lets them go
    e.preventDefault(); const now = performance.now();
    if (now - spaceTap < 320 && !spaceLetGo && !s.keys.back && !e.shiftKey) { spaceTap = -1e9; s.lock = true; used.engLock++; s.touched = true; s.pilot = null; s.held = false; dialAt = -1; return; }   // (twice quickly: the engines are locked on, and burn with the key let go. Not with the brake held, and not across a press of it — Space, Shift, Space is not a double tap: see below)
    spaceTap = s.keys.back || e.shiftKey ? -1e9 : now; spaceLetGo = s.lock;   // (a tap with the brake held is not the first of two, whenever the brake is let go)
    if (s.lock) { s.lock = false; dialAt = -1; }       // (once, with them locked: let go)
  }
  if (k === "back") { spaceTap = -1e9; if (s.lock) { s.lock = false; dialAt = -1; } }   // (the brake: it lets a lock go, and a tap of the engines' key before it is not the first of two)
  if (k === "lock" && !e.repeat && lockHailed(e.shiftKey)) return;   // (T under a world that is being pointed out: that world)
  if (k === "warp") { if (!e.repeat) warpKey(); return; }   // (F: the drive, lit or cut)
  if (k === "lock" || k === "go" || k === "cruise" || k === "view") {
    if (e.repeat) return;
    if (k === "lock") { used.lock++; lock(nextLock(e.shiftKey)); } else if (k === "go") engage(); else if (k === "cruise") cruiseKey(); else viewKey();
    if (k === "go") e.preventDefault();
    return;
  }
  if (!s.keys[k] && (k === "rl" || k === "rr")) {    // a second tap within a third of a second: a barrel roll that way
    const now = performance.now();
    if (now - lastTap[k] < 320) { barrelRoll(k === "rr" ? 1 : -1); lastTap[k] = -1e9; } else lastTap[k] = now;
  }
  if (!s.keys[k]) note(k);
  if (!e.repeat) (s.taps || (s.taps = {}))[k] = true;   // (a key that goes down and up inside one frame is still a press: the flight reads it once, whatever the frame's length — see pilot)
  if (s.cruise) setCruise(false);                    // (any flying key: the ship is handed straight back)
  s.keys[k] = true;
  if (e.key.startsWith("Arrow") || e.key === " ") e.preventDefault();
});
addEventListener("keyup", e => { delete heldOver[e.code || e.key]; if (shut[e.code || e.key]) { delete shut[e.code || e.key]; return; } if (e.key === "Shift" && shiftShut) { shiftShut = false; return; } if (e.key === "Shift" && backWait) { if (placing || s.boom) backClear(); else backNow(false); }   /* (a tap of the brake, over before the wait was: it takes the ship back now) */ if (placing) return; const k = keyOf(e); if (k) { s.keys[k] = e.key === "Shift" && e.shiftKey; stir(); } });   // (one Shift let go with the other still down: the brake is still held)
addEventListener("blur", () => { s.keys = {}; s.ptr = null; s.stick = null; backClear(); });
const cv = sky.cv;
let tapWas = null;                                  // (few buttons: where and when the last quick tap on open picture was)
const tapAgain = e => { const t = tapWas; tapWas = null; if (!TOUCH2 || !t || performance.now() - t.t > 300 || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 40) return false; const b = worldAt(e.clientX, e.clientY); return !(b && lockable(b)); };   // (on a world it is still the tap that locks on)
cv.addEventListener("pointerdown", e => {
  if (e.button > 0 || placing) return;                 // (…nor under a link's veil, which is over the picture and takes the press itself)
  if (s.land && landTap && performance.now() - landTap.t < 400 && Math.hypot(e.clientX - landTap.x, e.clientY - landTap.y) < 30) { e.preventDefault(); return; }   // (the second of two quick taps on LAND: the button is gone by then, and the tap falls on the picture where it was. It is not a finger flying the ship; one put down anywhere else, or later, is)
  // A phone held sideways (see layout): a press that begins in the left two fifths of the picture is the left thumb's
  // stick. Where the thumb went down is its middle; it is full over 56 px from there (nothing in the first 6); a ring
  // is drawn there while it is held. It steers and does nothing else: the engines are on ENGINES, under the other
  // thumb. A quick flick sideways on it rolls, as a swipe does; a tap on a world there locks it, as anywhere.
  // (Upright, and anywhere else on the picture, a held press steers toward the finger with the engines lit, as it
  // always did: measured from the middle of the screen, which a thumb at the corner of a sideways phone cannot
  // reach without covering the ship. ?stick=0 in the address keeps that law everywhere.)
  if (wide && STICK !== "0" && e.pointerType === "touch" && e.clientX < 0.4 * innerWidth) {
    if (s.stick) return;
    stir(); used.steer++; if (TOUCH2) used.fwd++;
    s.stick = { id: e.pointerId, x: 0, y: 0, x0: e.clientX, y0: e.clientY, sx: e.clientX, st: performance.now(), t0: performance.now(), dbl: tapAgain(e) };
    try { cv.setPointerCapture(e.pointerId); } catch (_) {}
    return;
  }
  stir(); used.steer++; used.fwd++;
  s.ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType, sx: e.clientX, st: performance.now(), t0: performance.now(), x0: e.clientX, y0: e.clientY, dbl: tapAgain(e) };
  try { cv.setPointerCapture(e.pointerId); } catch (_) {}
});
let over = null;                                     // where a mouse's pointer is over the sky, and when it last moved
cv.addEventListener("pointerleave", () => { over = null; });
cv.addEventListener("pointermove", e => {
  if (e.pointerType === "mouse") { over = { x: e.clientX, y: e.clientY, t: performance.now() }; woke = over.t; }
  const k = s.stick;
  if (k && k.id === e.pointerId) {
    const dx = e.clientX - k.x0, dy = e.clientY - k.y0, d = Math.hypot(dx, dy), f = d > 6 ? Math.min((d - 6) / 50, 1) / d : 0, now = performance.now();
    if (STICK === "keys") { k.x = dx * f; k.y = -dy * f; } else { k.x = clamp(dx / 56, -1, 1); k.y = clamp(-dy / 56, -1, 1); }   // (the finger's law has its own dead middle)
    if (now - k.st > 200) { k.sx = e.clientX; k.st = now; }
    else if (Math.abs(e.clientX - k.sx) > 0.20 * Math.min(innerWidth, innerHeight)) { barrelRoll(Math.sign(e.clientX - k.sx)); k.sx = e.clientX; k.st = now; }
    return;
  }
  const p = s.ptr;
  if (!p || p.id !== e.pointerId) return;
  p.x = e.clientX; p.y = e.clientY;
  // a quick swipe sideways (a fifth of the screen inside a fifth of a second) rolls that way
  const now = performance.now();
  if (now - p.st > 200) { p.sx = p.x; p.st = now; }
  else if (Math.abs(p.x - p.sx) > 0.20 * Math.min(innerWidth, innerHeight)) { barrelRoll(Math.sign(p.x - p.sx)); p.sx = p.x; p.st = now; }
});
const letGo = e => { if (s.ptr && s.ptr.id === e.pointerId) s.ptr = null; if (s.stick && s.stick.id === e.pointerId) s.stick = null; };
cv.addEventListener("pointerup", e => {               // a quick tap on a world locks on to it
  const p = s.stick && s.stick.id === e.pointerId ? s.stick : s.ptr;
  if (p && p.id === e.pointerId && performance.now() - p.t0 < 280 && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 12) { const b = worldAt(e.clientX, e.clientY); if (b && lockable(b)) lock(b); else if (TOUCH2) tapWas = { t: performance.now(), x: e.clientX, y: e.clientY }; }
  letGo(e);
});
cv.addEventListener("pointercancel", letGo);
// press-and-hold flies: no text selection, long-press menu, pan or pinch on the sky. A second finger lands by accident,
// or on purpose (a button pressed while a thumb flies): it must never zoom the page under the game, and the browser
// must not take the flying touch away to do it.
cv.style.touchAction = "none";
for (const ev of ["gesturestart", "gesturechange", "gestureend"]) addEventListener(ev, e => { if (e.cancelable) e.preventDefault(); });   // (a pinch, where the browser sends it as a gesture of its own)
addEventListener("touchmove", e => { if (e.touches && e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });   // (…and two fingers moving, wherever on the page they went down)
cv.style.userSelect = cv.style.webkitUserSelect = "none";
cv.style.webkitTouchCallout = "none";
cv.addEventListener("contextmenu", e => { if (s.ptr || s.stick) e.preventDefault(); });

// Where a place in space is on the screen: leaves onScreen.x and .y (CSS px), and .k, pixels per unit of size
// there; returns false if it is behind the camera.
let cvBox = null;
addEventListener("resize", () => { cvBox = null; });
function onScreen(p){
  const c = toLocal(screenView, sub(p, camPos)), v = sky.view, asp = cv.width / cv.height, box = cvBox || (cvBox = cv.getBoundingClientRect());
  const z = Math.max(Math.abs(c[2]), 1e-6), sx = 2 * cam.focal * v.visH / asp, sy = 2 * cam.focal * v.visH;
  onScreen.x = box.left + (c[0] * sx / z + 1) * 0.5 * box.width; onScreen.y = box.top + (1 - (c[1] * sy / z + 1 - 2 * v.cy)) * 0.5 * box.height;
  onScreen.k = sy / z * 0.5 * box.height;
  return c[2] > 0;
}
// The world drawn at a point of the screen, if one is: the first that the line of sight through the point meets
// (a world too small in the view to hit is given a little room round it).
function worldAt(x, y, raw){
  const v = sky.view, asp = cv.width / cv.height, box = cvBox || (cvBox = cv.getBoundingClientRect()), sy = 2 * cam.focal * v.visH, sx = sy / asp;
  const ray = norm(toWorld(screenView, [((x - box.left) / box.width * 2 - 1) / sx, 2 * (v.cy - (y - box.top) / box.height) / sy, 1]));
  let best = null, near = 1e9;
  for (const b of HAILS) {
    if (!offered(b)) continue;                         // (not there to be clicked: it must not take a click meant for what is behind it)
    const d = sub(b.pos, camPos), along = dot(d, ray), miss2 = dot(d, d) - along * along, R = Math.max(b.R, (TOUCH2 && touchy ? 30 : 26) * along / (0.5 * sy * box.height));
    if (along <= 0 || miss2 > R * R) continue;
    const hit = along - Math.sqrt(R * R - miss2);
    if (hit < near) { best = b; near = hit; }
  }
  return best && !raw && unseen(best) ? null : best;
}
sky.seenAt = (x, y, raw) => { const b = worldAt(x, y, raw); return b ? b.name || (b === moon ? "moon" : b === planet ? "planet" : "sun") : null; };   // (for tests: the world under a place on the screen; raw: cloud or no cloud)
// A world can be locked on to from wherever it is seen as a world: the moon always; the planet from out of its air.
// A moon too small to pull (one of Mars's): the autopilot ends at a station beside it, not in an orbit round it, and
// the lines about an orbit are about its planet. (s.meet: how the autopilot is meeting it — see meet(), where there is one.)
const station = b => !!b && !!b.of && !b.mu;
const meeting = () => { const M = s.meet; if (!M || M.b !== s.pilot || M.met) return ""; return M.run ? "   \u00b7   " + s.pilot.the + " IS COMING ALONGSIDE" : M.tc > s.t ? "   \u00b7   MEETING IT ON ITS TRACK   \u00b7   " + Math.ceil(M.tc - s.t) + " S" : ""; };
let murk = false, murkCss = null, murkFor = 0; const MURK_REACH = 60;
// Near a world's day side what is behind the words is bright — snow, sunlit grass and sand, cloud from over it, the
// Moon's ground, Venus's cream deck: there the words have a whiter ink and a closer, darker edge. Not by night, not
// out in space, and not with the sun as low as the opening has it. (Near: within MURK_REACH of the Earth's surface
// or a planet's; of the Moon's, 40 for each time its first size that it is — as far as the world fills the foot of the picture. Day: the sun a little way up
// over the place under the ship; it stays till the sun is lower than it came on at.)
function daylit(){
  let b = typeof planetAt === "function" ? planetAt(s.pos) : null;
  if (b && b.ghost) b = b.of;                          // (beside the space station: it is the Earth whose day or night the ship is over, not a thing half a unit across)
  if (!b) b = len(sub(s.pos, moon.pos)) < MOON_R + 40 * MOON_GREW ? moon : planet;
  const d = sub(s.pos, b.pos), r = len(d);
  if (r > b.R + (b === moon ? 40 * MOON_GREW : MURK_REACH)) return false;
  return dot(d, norm(sub(sun.pos, b.pos))) / r > (murk ? 0.10 : 0.15);
}
// Under a world's cloud deck (Venus's) nothing beyond that world can be seen: no other is offered there, and a
// click does not find one. (T still goes round them all: the autopilot can take the ship out to one unseen.)
const unseen = b => { const w = typeof planetAt === "function" ? planetAt(s.pos) : null; return !!w && w !== b && !!w.veiled && w.veiled(sub(camPos, w.pos)); };
const lockable = b => (b !== planet || len(s.pos) - PLANET_R > 1.4 * AIR_TOP) && offered(b);
// The marks. On the locked world: brackets round it, its name, how far off its surface is and how fast the ship is
// closing with it (or drawing away), and its controls. On a world that could be locked — one near the middle of the
// view, or under the pointer — fainter brackets, its name and how far, and the word that a click will lock it.
// And a small readout, bottom left: how fast, how high, and what the ship is doing.
// (Its ink is set on each thing by name, and put back by name: a colour cleared to "" would fall back to the page's
// own, which is black. The shadow is what keeps it readable over bright cloud and the sun's glare.)
const INK = "rgba(255,255,255,.72)", AMBER = "rgba(255,190,110,1)";
const SHADOW = "0 1px 2px rgba(0,0,0,.6),0 0 5px rgba(0,0,0,.4)";
const TEXT = "font:500 11px/1.6 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.12em;color:" + INK + ";text-shadow:" + SHADOW + ";white-space:pre;pointer-events:none";
function marker(ink){
  const m = document.createElement("div"), box = document.createElement("div"), note = document.createElement("div");
  m.style.cssText = "position:fixed;left:0;top:0;z-index:2;display:none;will-change:transform;" + TEXT;
  box.style.cssText = "position:absolute";
  for (const [v, h] of [["top", "left"], ["top", "right"], ["bottom", "left"], ["bottom", "right"]]) {
    const k = document.createElement("div");
    k.style.cssText = "position:absolute;width:9px;height:9px;" + v + ":0;" + h + ":0;border-" + v + ":1px solid " + ink + ";border-" + h + ":1px solid " + ink;
    box.appendChild(k);
  }
  note.style.cssText = "position:absolute;transform:translateX(-50%);text-align:center";
  m.append(box, note);
  document.body.appendChild(m);
  return { m, box, note, on: false, text: "" };
}
const mark = marker("rgba(255,255,255,.85)"), hail = marker("rgba(255,255,255,.5)");
mark.m.setAttribute("role", "group"); mark.m.setAttribute("aria-label", "Locked world");
hail.m.setAttribute("aria-hidden", "true"); hail.note.style.color = "rgba(255,255,255,.6)";
const words = document.createElement("div"), acts = document.createElement("div");
acts.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:5px;pointer-events:auto;max-width:calc(100vw - 24px)";
mark.note.append(words, acts);
const chips = {};
for (const k of ["match", "go", "lock"]) {
  const b = chips[k] = document.createElement("div");
  b.setAttribute("role", "button");
  b.style.cssText = "padding:1px 8px;border:1px solid rgba(255,255,255,.4);border-radius:5px;background:rgba(8,12,28,.45);color:rgba(255,255,255,.86);font-size:10px;cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none";
  const press = on => { b.style.background = on ? "rgba(255,255,255,.26)" : "rgba(8,12,28,.45)"; if (k === "match") s.keys.match = on; };
  b.addEventListener("pointerdown", e => {
    e.preventDefault(); e.stopPropagation();
    try { b.setPointerCapture(e.pointerId); } catch (_) {}
    press(true);
    if (k === "go") engage(); else if (k === "lock") lock(null);
  });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(ev, () => press(false));
  b.addEventListener("contextmenu", e => e.preventDefault());
  acts.appendChild(b);
}
// The readout, bottom left, once the visitor has flown: whose gravity the ship is in, how high it is over the
// ground straight under it (the real ground: zero, standing on it), whether it is climbing or falling and how
// fast, and its speed against that world. In open space, between the worlds' spheres, only its speed. And a line
// across the top of the view for a few seconds, each time it crosses into a world's gravity.
const dial = document.createElement("div"), cue = document.createElement("div");
dial.setAttribute("aria-hidden", "true"); cue.setAttribute("aria-hidden", "true");
dial.style.cssText = "position:fixed;left:22px;bottom:18px;z-index:2;opacity:0;transition:opacity .8s;" + TEXT;
cue.style.cssText = "position:fixed;left:0;right:0;top:max(19%,108px);z-index:2;text-align:center;opacity:0;transition:opacity 1s;" + TEXT + ";white-space:pre-wrap;box-sizing:border-box;padding:0 12px";
document.body.append(dial, cue);
let sphere = planet, cueUntil = -1, dialOn = false, orbiting = false, escaping = false, placeSaid = null, nameAfter = -1;
const NAME_GAP = 4;                 // seconds with no cue between one formation's name and the next
// …and, out of the air and in a world's hold, two small marks on the sky for the ship's own motion (as the world it
// is at sees it): PATH AHEAD, where it is going — the way to burn to raise the far side of its orbit — and PATH
// BEHIND, where it has come from — the way to burn to lower it. They are diamonds with their names under them, so
// as not to be taken for the brackets that mark a world; and they are shown only where they are of use: with the
// orbit readout, near the world (within three of its radii of its ground), or wherever the path is one that escapes.
const way = document.createElement("div"), back = document.createElement("div");
let waysNear = false;
for (const [el, name, mark] of [[way, "PATH AHEAD", "border:1px solid rgba(255,255,255,.85)"], [back, "PATH BEHIND", "border:1px dashed rgba(255,255,255,.7)"]]) {
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:2;display:none;pointer-events:none;will-change:transform";
  const gem = document.createElement("i"), word = document.createElement("span");
  gem.style.cssText = "position:absolute;left:-5px;top:-5px;width:10px;height:10px;box-sizing:border-box;transform:rotate(45deg);" + mark;
  word.textContent = name;
  word.style.cssText = "position:absolute;left:-70px;top:12px;width:140px;text-align:center;white-space:nowrap;font:500 9px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.14em;color:rgba(255,255,255,.62);text-shadow:0 0 6px rgba(0,0,0,.8)";
  el.append(gem, word);
  document.body.appendChild(el);
}
let wayOn = [false, false];
// The controls, in a line or two that fades once the visitor has been flying a while. And, where there is a touch
// screen, a few buttons for what a finger on the sky cannot say: the lift engines, sinking and the retro boosters
// (each held), and locking on.
let dialAt = -1;
const hint = document.createElement("div"), pad = document.createElement("div");
hint.setAttribute("aria-hidden", "true");
hint.style.cssText = "position:fixed;z-index:2;opacity:0;transition:opacity 1.4s;" + TEXT;
pad.style.cssText = "position:fixed;right:12px;bottom:14px;z-index:2;display:none;grid-template-columns:repeat(2,66px);gap:7px;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none";
const padKeys = {};
let padTap = -1e9;
for (const [label, k] of [["ENGINES", "fwd"], ["BRAKE", "back"], ["LIFT", "up"], ["TARGET", "lock"]]) {
  const b = padKeys[k] = document.createElement("div");
  b.textContent = label;
  b.setAttribute("role", "button");
  b.style.cssText = "height:38px;display:flex;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.34);border-radius:9px;background:rgba(8,12,28,.5);font:500 10px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.1em;color:rgba(255,255,255,.8);touch-action:none";
  const press = on => { b.style.background = on ? "rgba(255,255,255,.24)" : "rgba(8,12,28,.5)"; if (k !== "lock") s.keys[k] = on; };
  b.addEventListener("pointerdown", e => {
    e.preventDefault();
    try { b.setPointerCapture(e.pointerId); } catch (_) {}
    press(true); stir(); note(k);
    if (s.keys[k]) { s.touched = true; s.pilot = null; s.held = false; if (s.cruise) setCruise(false); }   // (even the quickest tap of a flying button takes the ship)
    if (k === "fwd") {                                 // ENGINES: a second tap within a third of a second locks them on; a tap while locked lets them go
      const now = performance.now();
      if (s.lock) { s.lock = false; padTap = -1e9; } else if (now - padTap < 340) { s.lock = true; used.engLock++; padTap = -1e9; } else padTap = now;
      dialAt = -1;
    }
    if (k === "lock" && lockHailed(false)) return;     // (TARGET under a world that is being pointed out: that world)
    if (k === "back" && s.lock) { s.lock = false; dialAt = -1; }
    if (k === "lock") { used.lock++; lock(nextLock()); }
  });
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(ev, () => press(false));
  b.addEventListener("contextmenu", e => e.preventDefault());
  pad.appendChild(b);
}
document.body.append(hint, pad);
// Cruise: its button, above the readout, there once the visitor has flown and the ship is at a world; and while it
// cruises, its name, the way out of it, and the button for the other view of it.
const cruiseBar = document.createElement("div"), cruiseWord = document.createElement("div"), cruiseBtn = document.createElement("div"), viewBtn = document.createElement("div");
cruiseBar.style.cssText = "position:fixed;left:22px;bottom:64px;z-index:2;display:none;flex-wrap:wrap;align-items:center;gap:6px 8px;max-width:calc(100vw - 36px);opacity:.9;transition:opacity .8s;" + TEXT + ";pointer-events:none";
cruiseWord.style.cssText = "letter-spacing:.22em;color:rgba(255,255,255,.9)";
for (const [b, act] of [[cruiseBtn, cruiseKey], [viewBtn, viewKey]]) {
  b.setAttribute("role", "button");
  b.style.cssText = "padding:1px 8px;border:1px solid rgba(255,255,255,.4);border-radius:5px;background:rgba(8,12,28,.45);color:rgba(255,255,255,.86);font-size:10px;cursor:pointer;pointer-events:auto;touch-action:none;user-select:none;-webkit-user-select:none";
  b.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); stir(); act(); });
  b.addEventListener("contextmenu", e => e.preventDefault());
}
// The lamps' button, last in the same row: there in the dark near a ground (lampOffer), saying its key where there
// are keys. It is not a hand on the ship: it takes it from nothing, and wakes nothing.
const lampBtn = document.createElement("div");
lampBtn.setAttribute("role", "button"); lampBtn.style.cssText = viewBtn.style.cssText; lampBtn.style.display = "none";
lampBtn.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); s.lamps = !s.lamps; });
lampBtn.addEventListener("contextmenu", e => e.preventDefault());
// The warp drive's, where there are keys: always first in this row (so it never moves as the others come and go), saying its key, lit while the hand's drive burns (by
// touch the drive has its own button over the pad). The drive may be lit anywhere, standing on the ground too, so
// its control is in sight wherever the ship is, at a world or far from every one.
const warpChip = document.createElement("div");
warpChip.setAttribute("role", "button"); warpChip.style.cssText = viewBtn.style.cssText; warpChip.style.display = "none"; warpChip.textContent = "F  " + DRIVE_SAYS; warpChip.look = "";
warpChip.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); stir(); warpKey(); });
warpChip.addEventListener("contextmenu", e => e.preventDefault());
// The main engines' chip, first in that row with keys: the space bar is the engines, and nothing else on the screen
// said so once the first prompt had gone. It is always there at a desk (standing, flying, in space, at every
// world), in one place, so nothing beside it shifts; it is lit while the engines' key is down or the engines are
// locked on; and it may be held with the mouse, which burns them as the key does. Until the engines' key has been
// pressed once in a visit its brightness breathes slowly (nothing moves, and not for a visitor who has asked for
// less motion: for them it is simply a little brighter).
const engChip = document.createElement("div");
engChip.setAttribute("role", "button"); engChip.style.cssText = viewBtn.style.cssText; engChip.style.display = "none"; engChip.textContent = "SPACE  ENGINES"; engChip.look = "";
let engTried = false;
engChip.addEventListener("pointerdown", e => {
  e.preventDefault(); e.stopPropagation(); try { engChip.setPointerCapture(e.pointerId); } catch (_) {}
  if (spaceToggles()) { stir(); spacePress(false); return; }
  s.keys.fwd = true; stir(); note("fwd"); s.touched = true; s.pilot = null; s.held = false; if (s.cruise) setCruise(false);
});
const gentleChip = document.createElement("div");      // (G GENTLE, in the row: at a desk while the box is not drawn)
gentleChip.setAttribute("role", "button"); gentleChip.style.cssText = viewBtn.style.cssText; gentleChip.style.display = "none"; gentleChip.textContent = "G  GENTLE"; gentleChip.title = "G: gentle, a lower thrust for flying slowly; G again for full"; gentleChip.look = "";
gentleChip.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); gentleKey(); });
gentleChip.addEventListener("contextmenu", e => e.preventDefault());
for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) engChip.addEventListener(ev, () => { s.keys.fwd = false; });
engChip.addEventListener("contextmenu", e => e.preventDefault());
const hudChip = document.createElement("div");   // (the head-up box's own chip: see hudKey)
cruiseBar.append(hudChip, engChip, gentleChip, warpChip, cruiseWord, cruiseBtn, viewBtn, lampBtn);
engChip.title = SPACE_TIP(); warpChip.title = "F: boost, four times the engines, the way up to space; F again cuts it"; cruiseBtn.title = "C: cruise. The ship flies low over the ground by itself; C again, or any flying key, takes it back"; viewBtn.title = "V: the cruise's other view"; lampBtn.title = "Z: the lights";
document.body.appendChild(cruiseBar);
let cruiseShown = "", quiet = false;
let touchy = false, hintShown = -1, flown = 0, hintFoot = 0, padLocked = false;
// A phone held sideways (wide: a touch screen in landscape no more than 500 px high) has a layout of its own, for two
// thumbs at its lower corners: see layout. flat: any touch screen in landscape, a tablet's too (the lock's panel).
// And the screen's safe area — a notch at a side, the home bar at the foot — is kept out of: its insets are read
// from a hidden element the page's own env() values pad.
let wide = false, flat = false, dialBox = null, inL = 0, inR = 0, inB = 0, padR = 12, padB = 14, padUp = 112, warpH = 36, hintUp = 0, ringOn = false;
const STICK = "bank";                                // (bank: the finger's own law under the thumb)
const insetEl = document.createElement("div"), ringEl = document.createElement("div"), ringDot = document.createElement("i");
insetEl.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:0 env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
ringEl.setAttribute("aria-hidden", "true");
ringEl.style.cssText = "position:fixed;left:0;top:0;width:112px;height:112px;margin:-56px 0 0 -56px;box-sizing:border-box;border:1px solid rgba(255,255,255,.3);border-radius:50%;z-index:2;display:none;pointer-events:none";
ringDot.style.cssText = "position:absolute;left:50%;top:50%;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;background:rgba(255,255,255,.2)";
ringEl.appendChild(ringDot); document.body.append(insetEl, ringEl);
function stickRing(){                                // the stick's ring, where the thumb went down, and the thumb's place in it
  const k = s.stick;
  if (!!k !== ringOn) { ringOn = !!k; ringEl.style.display = k ? "block" : "none"; }
  if (k) { ringEl.style.transform = "translate(" + k.x0.toFixed(0) + "px," + k.y0.toFixed(0) + "px)"; ringDot.style.transform = "translate(" + (50 * k.x).toFixed(1) + "px," + (-50 * k.y).toFixed(1) + "px)"; }
  const top = barFoot + (titleOn ? (barNamed ? (titleWait ? 40 : 8) : 70) : 8);           // (sideways the readout is at the top left, under the site's bar — and under the title while that is there)
  if (wide && dial.topAt !== top) { dial.topAt = top; dial.style.top = top + "px"; }
}
let gravOwed = null, grav0 = planet;
// The keys are not listed: each is said, in a line where the hint is, when it is of use — and no longer once it
// has been used a time or two, or has been up for its share of time. One at a time, the first that applies:
//   before any control is touched      how to fly at all
//   standing on a world                the lift engines, and the take-off run
//   the engines held a long burn       how to lock them on
//   early on, not yet steered          the steering keys;  not yet burned: the engines' key
//   holding a height a while           the keys that set it
//   out of the air, nothing locked     how to lock on to a world
// (And where they are of use the readout and the marks say their own: the brake when coming at the ground too fast,
// T and the click on a world that can be locked, X and Enter on a locked one, C and V on the cruise's buttons.)
let promptShown = null, holdSince = -1, spaceSince = -1, standSince = -1, leftGround = false;   // (leftGround: it has been off the ground in the visitor's hands since the page began)
let engOff = 0, fromOpening = false;                 // the "engines off" prompt: 0 not yet, 1 up, 2 done with for this visit; and whether the ship, while nothing had been touched, was last seen flying in the opening's own keeping
const promptFor = {};                                // how long each has been up, seconds
// THE CARD OF THE CONTROLS, for whoever looks for them: at a desk H or ? opens it, and the last chip of the row; by
// touch a ?. It opens only when asked for. Any key, a click or a tap closes it (a key then does what it does). The
// game goes on under it. Until it has once been opened (on this visit or an earlier one: the page remembers) its
// chip draws the eye as the engines' does: a brighter edge, its brightness breathing slowly, nothing moving, and
// steady for a visitor who has asked for less motion. ALL ITS WORDS ARE IN THIS ONE TABLE: a heading, then rows of a name and what to do; a row after `null` stands
// apart, below the rest.
const HUD_KEY = "u";                                // the key that hides the head-up box and shows it again (see hudKey)
const CARD_SAYS = {
  keys: ["FLYING THE SHIP", [
    ["FLY", SPACE_SAYS],
    ["STEER", "the arrows or W A S D: left and right bank and turn, up and down climb and dive   \u00b7   Q E rudder"],
    ["GENTLE", "G: a lower thrust, for flying slowly; G again for full"],
    ["BOOST", "F: four times the engines, the way up to space; F again cuts it"],
    ["STOP", "SHIFT brakes   \u00b7   R lifts straight up and hovers"],
    ["GO", "click a world (or T) to lock on   \u00b7   ENTER: the autopilot flies you there   \u00b7   X matches its speed"],
    ["CRUISE", "C: it flies low over the ground by itself   \u00b7   V for the side view"],
    ["LIGHTS", "Z, at night"],
    ["LAND", "B: it sets the ship down gently, from anywhere in a world's air"],
    ["HUD", HUD_KEY.toUpperCase() + ": hide it or show it"],
    null,
    ["ROLLS", "a barrel roll: flick the mouse sideways while it is held, or double tap A or D (\u2190 or \u2192)"],
    ["MOUSE", "hold a click: the engines, steering to the pointer   \u00b7   hold a double click: boost"]], "H, ANY KEY OR A CLICK CLOSES THIS"],
  touch: ["FLYING THE SHIP", [
    ["FLY", "hold anywhere"],
    ["STEER", "slide the finger"],
    ["BOOST", "double tap and hold"],
    ["GO", "tap a world, then AUTOPILOT"],
    ["CRUISE", "it flies low by itself"],
    ["LIGHTS", "at night"], ...(TOUCH_BTN.gentle ? [["GENTLE", "a lower thrust, for flying slowly; again for full"]] : []), ...(TOUCH_BTN.land ? [["LAND", "it sets the ship down, from anywhere in a world's air"]] : []),
    null,
    ["ROLLS", "flick finger sideways"]], "TAP TO CLOSE"],
};
const cardEl = document.createElement("div");
cardEl.setAttribute("role", "dialog"); cardEl.setAttribute("aria-label", "The controls");
cardEl.style.cssText = "position:fixed;left:0;top:0;right:0;bottom:0;z-index:5;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.42)";
document.body.appendChild(cardEl);
let helpOn = false, helpAt = "", helpNew = (() => { try { return !localStorage.getItem("pocket-solar-system-card"); } catch (e) { return true; } })();
function helpShow(on){
  if (on === helpOn) return; helpOn = on; cardEl.style.display = on ? "flex" : "none"; if (!on) return;
  if (helpNew) { helpNew = false; helpAt = ""; try { localStorage.setItem("pocket-solar-system-card", "1"); } catch (e) {} }
  const [head, rows, foot] = touchy ? CARD_SAYS.touch : CARD_SAYS.keys, box = document.createElement("div"), ink = TEXT.replace("pointer-events:none", "pointer-events:auto");
  box.style.cssText = "box-sizing:border-box;max-width:calc(100vw - 28px);max-height:calc(100vh - 20px);overflow:auto;padding:18px 24px 14px;border-radius:10px;background:rgba(8,12,28,.9);border:1px solid rgba(255,255,255,.3);" + ink + ";white-space:normal;letter-spacing:.08em;line-height:1.5;color:rgba(255,255,255,.86)";
  const h = document.createElement("div"); h.textContent = head; h.style.cssText = "font-weight:700;letter-spacing:.2em;color:#fff;margin-bottom:10px"; box.appendChild(h);
  const grid = document.createElement("div"); grid.style.cssText = "display:grid;grid-template-columns:auto 1fr;column-gap:22px;row-gap:5px"; box.appendChild(grid);
  let apart = false;
  for (const row of rows) { if (!row) { apart = true; continue; }
    const x = document.createElement("div"), y = document.createElement("div"); x.textContent = row[0]; x.style.cssText = "font-weight:700;color:#fff;letter-spacing:.14em"; y.textContent = typeof row[1] === "function" ? row[1]() : row[1];
    if (apart) { x.style.marginTop = y.style.marginTop = "9px"; x.style.paddingTop = y.style.paddingTop = "9px"; x.style.borderTop = y.style.borderTop = "1px solid rgba(255,255,255,.22)"; apart = false; }
    grid.appendChild(x); grid.appendChild(y); }
  const f = document.createElement("div"); f.textContent = foot; f.style.cssText = "margin-top:14px;text-align:center;font-size:10px;letter-spacing:.2em;color:rgba(255,255,255,.55)"; box.appendChild(f);
  cardEl.textContent = ""; cardEl.appendChild(box);
}
cardEl.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); helpShow(false); });
const helpChip = document.createElement("div");      // at a desk: the last chip of the row
helpChip.setAttribute("role", "button"); helpChip.style.cssText = viewBtn.style.cssText; helpChip.style.display = "none"; helpChip.textContent = "H  CONTROLS"; helpChip.title = "H: the controls";
helpChip.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); helpShow(!helpOn); });
cruiseBar.appendChild(helpChip);
// B  LAND: a chip that is in the row wherever B would set the ship down and nothing is flying it: anywhere in a
// flying world's air over a world it can stand on (see landBar), at any speed and any height there (from high, B
// brings it down first), with no flying key held, the engines not locked on, no mouse or finger down; in the
// pilot's keeping, the cruise's, or flying itself after being left alone. Not while the game is flying its own
// opening, nor under the autopilot or the boost, and not until half a second after the last flying key or finger has let go, so
// that it does not flash between two touches of a key; nor in the last of a hop, under the height a take-off rises
// to and slower than its wings carry it, when it is on the ground within the second anyway. Its reach is the air's,
// which is a height over the world's datum and not over the ground: so it does not come and go as the ground rolls
// under the ship. It is the LAST in the row, after the card's, so that no other chip moves when it comes and goes.
// By touch it is a LAND button, under the same rule (TOUCH_BTN.land): by touch all flying is on the engines, and
// there is no bringing the ship gently low to ask for it, so it is offered from high. It is at the foot on the left
// when the phone is upright, after CRUISE (and LIGHTS), and over CRUISE when it is sideways: twice the row's gap
// from them, so that a thumb meant for CRUISE does not begin a landing.
const landBtn = document.createElement("div");
landBtn.setAttribute("role", "button"); landBtn.style.cssText = viewBtn.style.cssText; landBtn.style.display = "none"; landBtn.title = "B: land. It sets the ship down here, gently; any flying key takes it back"; landBtn.shown = false;
let landTap = null;                                  // the last tap on LAND: when, and where
landBtn.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); stir(); landKey(); landTap = { t: performance.now(), x: e.clientX, y: e.clientY }; });
landBtn.addEventListener("contextmenu", e => e.preventDefault());
cruiseBar.appendChild(landBtn);
// THE CUES ROUND THE SHIP (at a desk, not by touch). Six of them, in two stacks of three below the ship, one each
// side: at the left R LIFT, C CRUISE, B LAND; at the right F BOOST, SPACE ENGINE, G GENTLE. Each has a place of its
// own and is always there; each is lit while it is so and dim while it is not, and its words do not change. R LIFT is
// lit while R is held, and while the game is lifting the ship off by itself, as the page's opening does: R is that.
// SPACE ENGINE and G GENTLE are lit while the game flies the ship low: that flight is gentle, and the ship is taken
// from it so. While the cues are drawn the row's own chips for the same keys are not. A cue can be clicked for its
// key, as the chips can: a click on one is not the mouse held to fly; and it takes a pointer only while it is shown.
// NOTHING PULSES, but for one thing where Space is held to burn (L): when a pilot's first act is to steer, which takes
// the ship from the opening and stops its engines (see promptNow's "engoff"), the engines' cue has one soft pulse in a
// little over a second until the engines are first asked for.
// U HIDES THE CUES AND SHOWS THEM AGAIN (HUD_KEY), and which it was is remembered from one visit to the next. Hidden,
// the chips are in their row again. It is not a flying key: it takes the ship from nothing. The row at the foot has a
// chip for it, first in the row: U HUD, lit while the cues are shown and dim while they are hidden; a click on it is
// the key.
// They are drawn in SVG over the picture and under every word, mark and button (those are a layer above), in the
// readout's own ink and type. A frame costs the page nothing (but that one opacity); their looks are brought up to
// date five times a second, as the readout's words are.
const HUD_NS = "http://www.w3.org/2000/svg", HUD_TYPE = "font:500 11px ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.12em;paint-order:stroke;stroke:rgba(0,0,0,.5);stroke-width:2.5px;stroke-linejoin:round";
const hud = document.createElement("div");
hud.setAttribute("aria-hidden", "true");
hud.style.cssText = "position:fixed;left:50%;top:calc(50% - 8px);width:0;height:0;z-index:1;pointer-events:none;opacity:0;transition:opacity .8s";
const hudSvg = inside => { const e = document.createElementNS(HUD_NS, "svg"); e.style.cssText = "position:absolute;overflow:visible;pointer-events:none"; (inside || hud).appendChild(e); return e; };
const hudSize = (e, x, y, w, h) => { e.style.left = x.toFixed(1) + "px"; e.style.top = y.toFixed(1) + "px"; e.style.width = w.toFixed(1) + "px"; e.style.height = h.toFixed(1) + "px"; e.setAttribute("viewBox", [x, y, w, h].map(v => v.toFixed(1)).join(" ")); };
const hudNew = (tag, at, inside) => { const e = document.createElementNS(HUD_NS, tag); for (const k in at) e.setAttribute(k, at[k]); inside.appendChild(e); return e; };
const hudWord = (anchor, inside) => hudNew("text", { "text-anchor": anchor, style: HUD_TYPE }, inside);
// (there is room for it in a window of a desk's size; in a smaller one it is not drawn, and the two chips stay in their row)
let hudHid = (() => { try { return localStorage.getItem("pocket-solar-system-hud") === "off"; } catch (e) { return false; } })();
function hudKey(){ if (touchy) return; hudHid = !hudHid; try { localStorage.setItem("pocket-solar-system-hud", hudHid ? "off" : "on"); } catch (e) {} dialAt = -1; }
const hudRoomy = () => !touchy && innerWidth >= 700 && innerHeight >= 480;
hudChip.setAttribute("role", "button"); hudChip.style.cssText = viewBtn.style.cssText; hudChip.style.display = "none"; hudChip.textContent = HUD_KEY.toUpperCase() + "  HUD"; hudChip.title = HUD_KEY.toUpperCase() + ": the head-up box, hidden or shown"; hudChip.look = "";
hudChip.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); hudKey(); });
hudChip.addEventListener("contextmenu", e => e.preventDefault());
const hudFits = () => !hudHid && !touchy && innerWidth >= 700 && innerHeight >= 480;
const hudCue = (anchor, row) => { const sv = hudSvg(); sv.style.willChange = "opacity"; const g = hudNew("g", { fill: "none", "stroke-width": "1" }, sv), r = hudNew("rect", { rx: "3" }, g), w = hudWord(anchor, g); r.style.pointerEvents = "none"; r.style.cursor = "pointer"; return { sv, g, r, w, anchor, row, says: null, lit: null }; };
// TWO STACKS OF THREE, one each side of the ship, each cue in a place of its own and ALWAYS THERE: at the left
// R LIFT, C CRUISE, B LAND; at the right F BOOST, SPACE ENGINE (and under it a third: see where it is made). Each is
// lit while it is so and dim while it is not; its words do not change. (row: 0 the top.)
const HUD_CW = n => 7.92 * n + 9;                      // a cue's width, by the letters of its words
const hudLift = hudCue("start", 0), hudCru = hudCue("start", 1), hudLand = hudCue("start", 2);
const hudBst = hudCue("end", 0), hudEng = hudCue("end", 1), hudGen = hudCue("end", 2), hudCues = [hudLift, hudCru, hudLand, hudBst, hudEng, hudGen];   /* (hudGen: G GENTLE, the third of the right stack, under the engines' cue) */
// A click on a cue is its key (held, for the two that are held), and is nothing to the picture under it.
const hudPress = (q, down, up, quiet) => { q.r.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); if (up) { try { q.r.setPointerCapture(e.pointerId); } catch (_) {} } if (!quiet) stir(); down(e); }); if (up) for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) q.r.addEventListener(ev, () => up()); q.r.addEventListener("contextmenu", e => e.preventDefault()); };
const hudTake = k => { s.keys[k] = true; note(k); s.touched = true; s.pilot = null; s.held = false; if (s.cruise) setCruise(false); };
hudPress(hudEng, () => { if (spaceToggles()) spacePress(false); else { hud.burn = true; hudTake("fwd"); } }, () => { if (hud.burn) { hud.burn = false; s.keys.fwd = false; } });
hudPress(hudGen, () => gentleKey(), null, true);   // (quiet: as its key and its chip, it is not a touch of the flying controls)
hudPress(hudBst, () => warpKey());
hudPress(hudCru, () => cruiseKey());
hudPress(hudLift, () => { hud.lifting = true; hudTake("up"); }, () => { if (hud.lifting) { hud.lifting = false; s.keys.up = false; } });
hudPress(hudLand, e => { landKey(); landTap = { t: performance.now(), x: e.clientX, y: e.clientY }; });
document.body.appendChild(hud);
hud.on = false; hud.W = 0; hud.H = 0; hud.hw = 0; hud.hh = 0; hud.ink = ""; hud.at = -1; hud.now = null; hud.lifting = false; hud.burn = false; hud.eo = 0;
function hudLay(W, H){
  const hw = clamp(0.17 * W, 120, 230), hh = Math.min(0.7 * hw, 0.2 * H);
  hud.W = W; hud.H = H; hud.hw = hw; hud.hh = hh;
  for (const q of hudCues) hudSize(q.sv, -hw - 2, hh - 46, 2 * hw + 4, 70);
  for (const q of hudCues) q.says = null;
}
function hudSay(q, says, lit){
  if (says !== q.says) { q.says = says; q.w.textContent = says; const w = HUD_CW(says.length), up = 22 * (1 - q.row);   // (the stacks' upper two rows are where the two rows of cues were; the third is under them)
    const x = q.anchor === "start" ? -hud.hw + 6 : hud.hw - 6 - w;
    q.w.setAttribute("x", (q.anchor === "start" ? x + 5 : x + w - 4).toFixed(1)); q.w.setAttribute("y", (hud.hh - 10 - up).toFixed(1));
    q.r.setAttribute("x", x.toFixed(1)); q.r.setAttribute("y", (hud.hh - 22 - up).toFixed(1)); q.r.setAttribute("width", w.toFixed(1)); q.r.setAttribute("height", "17"); q.at = [x, hud.hh - 22 - up, w]; }
  // (lit: "" dim, "lit" so, "call" speaking up: as lit, with one soft pulse — see hudDraw)
  if (lit !== q.lit) { q.lit = lit; q.g.setAttribute("opacity", lit ? "1" : ".5"); q.r.setAttribute("fill", lit ? "rgba(255,255,255,.26)" : "rgba(8,12,28,.3)"); if (lit !== "call") q.sv.style.opacity = "1"; }
}
function hudDraw(){
  { const look = !hudRoomy() ? "" : hudHid ? "dim" : "lit"; if (look !== hudChip.look) { hudChip.look = look; hudChip.style.display = look ? "block" : "none"; hudChip.style.background = look === "lit" ? "rgba(255,255,255,.24)" : "rgba(8,12,28,.45)"; } }   // (its chip in the row)
  const want = hudFits() && s.mode !== "intro" && !s.boom && !veilOn && !placing && !helpOn;
  // (the cues take a pointer only while they are shown, and from the moment they are, not when the fade is done; a press still held on one as they are hidden is let go)
  if (want !== hud.on) { hud.on = want; hud.style.opacity = want ? "1" : "0"; for (const q of hudCues) q.r.style.pointerEvents = want ? "all" : "none"; if (!want) { if (hud.lifting) { hud.lifting = false; s.keys.up = false; } if (hud.burn) { hud.burn = false; s.keys.fwd = false; } } }
  if (!want) return;
  if (innerWidth !== hud.W || innerHeight !== hud.H) hudLay(innerWidth, innerHeight);
  const ink = murk ? "rgba(255,255,255,.95)" : "rgba(255,255,255,.66)";
  if (ink !== hud.ink) { hud.ink = ink; for (const q of hudCues) q.g.setAttribute("stroke", ink); for (const q of hudCues) q.w.setAttribute("fill", murk ? "rgba(255,255,255,1)" : INK); }
  if (hudEng.lit === "call") hudEng.sv.style.opacity = LESS_MOTION ? "1" : (0.6 + 0.4 * (0.5 + 0.5 * Math.cos(performance.now() / 190))).toFixed(2);   // (speaking up: one soft pulse in a little over a second)
  if (engOff !== hud.eo || (engOff === 1 && hudEng.lit !== "call")) { hud.eo = engOff; hud.at = -1; }   // (the engines' cue speaks up, and stops, on the frame, not at the words' next beat: and the first of those frames is while the engines' last thrust dies away)
  if (s.t - hud.at < 0.2 && hud.at <= s.t) return;      // (the words, five times a second, as the readout's)
  hud.at = s.t;
  const burning = s.thr > 0.05 || (!!s.keys.fwd && !s.keys.back), boost = !!s.warp || s.drive > 1.05;
  const low = spaceLow(); let eLook = (s.mode === "manual" || s.mode === "intro" ? burning || s.lock : low || engLit) ? "lit" : "", bLook = boost ? "lit" : "";   // (each cue is lit while it is so and dim while it is not: its words do not change)
  if (engOff === 1 && !burning && !s.lock) eLook = "call";   // (the prompt line has the words: see promptNow)
  hudSay(hudEng, "SPACE ENGINE", eLook); hudSay(hudBst, "F  " + DRIVE_SAYS, bLook);
  const rising = !!s.rising && s.mode !== "manual" && Math.abs(s.t - s.rising.seen) < 0.25;   // (a take-off the game is making by itself: up on its lift engines alone, as R does. See liftFirst)
  hudSay(hudLift, "R  LIFT", s.keys.up || rising ? "lit" : ""); hudSay(hudLand, "B  LAND", s.land ? "lit" : "");
  hudSay(hudCru, "C  CRUISE", s.cruise ? "lit" : "");
  hudSay(hudGen, "G  GENTLE", gentle || (START_GENTLE && low) ? "lit" : "");   // (lit too while the game flies the ship low: that flight is gentle, and the ship is taken from it gentle)
  hud.now = { stacks: hudCues.map(q => q.says + ": " + (q.lit || "dim")), places: hudCues.map(q => q.at), gentle: hudGen.says + ": " + (hudGen.lit || "dim"), engines: hudEng.says, enginesLit: hudEng.lit || "dim", boost: hudBst.says, boostLit: hudBst.lit || "dim" };   // (for tests: each cue, its look and its place)
}
let landSince = -1, landNear = false;
function landOffer(few){
  let ok = false;
  if (!(few && !TOUCH_BTN.land) && (s.mode === "manual" || s.mode === "cruise" || s.mode === "away") && !s.pilot && !s.warp && !s.on && !s.boom && !s.land && landBar() === "") {
    const q = landNow();
    landNear = landNear || s.falt < LAND_SHOW * AIR_TOP * flyOf(AW).air;
    ok = landNear && !(q.h < RISE && q.v < WING_V) && !s.ptr && !s.stick && (!s.lock || spaceToggles()) && !LAND_KEYS.some(k => s.keys[k]);
  } else landNear = false;
  if (!ok) { landSince = -1; return false; }
  if (landSince < 0) landSince = s.t;
  return s.t - landSince >= 0.5;
}
const helpBtn = document.createElement("div");       // by touch: a ? at the right, level with CRUISE, when the phone is upright; in the left corner at the foot when it is sideways
helpBtn.setAttribute("role", "button"); helpBtn.setAttribute("aria-label", "The controls");
helpBtn.style.cssText = "position:fixed;z-index:3;display:none;width:44px;height:44px;box-sizing:border-box;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.4);border-radius:5px;background:rgba(8,12,28,.5);transition:opacity .8s;" + TEXT.replace("pointer-events:none", "pointer-events:auto") + ";touch-action:none";
helpBtn.textContent = "?";
helpBtn.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); helpShow(!helpOn); });
document.body.appendChild(helpBtn);
function helpPlace(){                                 // where the ways in to the card stand, and how they look
  const at = touchy ? (wide ? "L" + Math.max(14, inL) : "R" + padR) + "," + padB + (quiet ? "q" : "") + (helpNew ? "n" : "") : helpNew ? "desk n" : "desk";
  if (at !== helpAt) { helpAt = at; helpChip.style.display = touchy ? "none" : "block"; const b = helpBtn.style; b.display = touchy ? "flex" : "none"; b.left = touchy && wide ? Math.max(14, inL) + "px" : "auto"; b.right = touchy && !wide ? padR + "px" : "auto"; b.bottom = (wide ? padB : padB + 51) + "px"; b.opacity = quiet ? "0.16" : "1";
    const e = touchy ? helpBtn : helpChip; e.style.borderColor = helpNew ? "rgba(255,255,255,.75)" : "rgba(255,255,255,.4)"; e.style.background = helpNew ? "rgba(255,255,255,.14)" : touchy ? "rgba(8,12,28,.5)" : "rgba(8,12,28,.45)"; }
  if (helpNew && !LESS_MOTION) (touchy ? helpBtn : helpChip).style.background = "rgba(255,255,255," + (0.05 + 0.17 * (0.5 - 0.5 * Math.cos(performance.now() / 573))).toFixed(3) + ")";   // (a breath every 3.6 s, with the engines' chip's)
}
function promptNow(){
  const now = performance.now(), t2 = TOUCH2 && touchy;
  if (s.boom) return ["", ""];
  if (!s.touched) fromOpening = s.mode === "auto" && !s.on && !placing;
  if (!s.touched && s.stood && s.on) return ["takeoff", touchy ? (t2 ? "HOLD TO TAKE OFF" : "HOLD ENGINES TO TAKE OFF") : "SPACE  TAKES OFF"];   // (standing where the page begins: the one thing to do, and R is not needed for it)
  if (!s.on && s.touched) leftGround = true;
  if (!s.touched) return ["fly", touchy ? (wide && STICK !== "0" ? (t2 ? "HOLD TO FLY   \u00b7   THE LEFT THUMB STEERS" : "ENGINES  DRIVES IT   \u00b7   THE LEFT THUMB STEERS") : "HOLD TO FLY: IT BANKS TO YOUR FINGER") : "SPACE  ENGINES   \u00b7   ARROWS OR W A S D  STEER   \u00b7   OR HOLD THE MOUSE TO FLY"];
  if (s.mode !== "manual") return ["", ""];
  holdSince = s.hold ? (holdSince < 0 ? s.t : holdSince) : -1; spaceSince = s.fair < 0.02 && !s.on ? (spaceSince < 0 ? s.t : spaceSince) : -1;
  standSince = s.on ? (standSince < 0 ? s.t : standSince) : -1;
  if (s.on) {
    if (engOff === 1) engOff = 2;
    if (t2) return s.t - standSince < 20 ? ["lift", "HOLD TO TAKE OFF"] : ["", ""];   // (by touch with few buttons: standing anywhere, the one way up)
    // On the ground. Where there is air a run along it takes off on the wings; where there is none (the Moon, the
    // other planets as they stand) only the lift engines do, and it must not promise otherwise. And it says what
    // will work again, whatever has been used before, to a visitor holding the engines on and going nowhere.
    const stuck = s.keys.fwd && now - fwdSince > 1500;
    if (s.stood && !leftGround && s.fair >= 0.1) return ["takeoff", touchy ? (t2 ? "HOLD TO TAKE OFF" : "HOLD ENGINES TO TAKE OFF") : "SPACE  TAKES OFF"];   // (it has not left the grass it began on yet: still the one thing)
    if (s.fair < 0.1) return used.up < 2 || stuck ? ["liftonly", touchy ? "NO AIR HERE FOR THE WINGS\nLIFT  RISES OFF THE GROUND" : "NO AIR HERE FOR THE WINGS   \u00b7   R  LIFTS OFF"] : ["", ""];
    return used.up < 2 || (stuck && now - fwdSince > 6000) ? ["lift", touchy ? "LIFT  RISES OFF THE GROUND\nENGINES  TAKES OFF ALONG IT" : "R  LIFT OFF   \u00b7   OR SPACE  TO TAKE OFF ALONG THE GROUND"] : ["", ""];
  }
  // The opening flies the ship with its engines lit. A pilot whose first act is to steer (the arrows, W A S D, the
  // rudder) has the ship from that frame, and its engines stop: it is barely over the speed its wings need, and is
  // on the ground five seconds on. This line was blank then. It says what has happened and the key that mends it,
  // until the engines are first asked for (by their key, or a held mouse), the lift engines are, or the ship is on
  // the ground, where the ground's own prompt takes over. Once a visit; not by touch, where a held finger is the engines.
  if (!touchy && spaceHold && engOff < 2) { if (fromOpening && used.steer > 0 && used.fwd < 1 && used.up < 1 && !s.lock) { engOff = 1; return ["engoff", "ENGINES OFF   \u00b7   HOLD SPACE  TO LIGHT THEM"]; } if (engOff === 1 || used.fwd > 0 || used.up > 0) engOff = 2; }
  if (s.keys.fwd && !s.lock && used.engLock < 1 && now - fwdSince > 5000) return ["englock", touchy ? "TAP ENGINES TWICE TO LOCK THEM ON" : "SPACE TWICE  LOCKS THE ENGINES ON"];
  if (flown < 45 && used.steer < 1) return ["steer", touchy ? (wide && STICK !== "0" ? "THE LEFT THUMB STEERS   \u00b7   A FLICK ROLLS" : "HOLD TO STEER   \u00b7   SWIPE TO ROLL") : "ARROWS OR W A S D  BANK AND PITCH   \u00b7   Q E  RUDDER"];
  if (touchy && flown < 45 && used.fwd < 1) return ["burn", t2 ? "HOLD TO FLY" : "ENGINES  DRIVES IT"];   // (with keys the engines' chip says it)
  if (!touchy && holdSince >= 0 && s.t - holdSince > 12 && used.pitch < 2) return ["height", "UP / DOWN ARROWS OR W / S  SET THE HEIGHT IT HOLDS"];
  if (spaceSince >= 0 && s.t - spaceSince > 8 && !s.target && !hailing && used.lock < 1) return ["lockon", touchy ? (t2 ? "TAP A WORLD TO LOCK ON" : "TARGET  LOCKS ON TO A WORLD") : "T  LOCKS ON TO A WORLD"];
  return ["", ""];
}
// The game's name, top left under the site's bar, from the first frame until the visitor takes the controls; and
// under it, while the page waits for the real Earth, what it is waiting for.
const warpEl = document.createElement("div");
warpEl.textContent = DRIVE_SAYS; warpEl.setAttribute("role", "button");
warpEl.style.cssText = "position:fixed;right:12px;bottom:112px;z-index:2;display:none;width:139px;height:34px;align-items:center;justify-content:center;border:1px solid rgba(255,255,255,.34);border-radius:9px;background:rgba(8,12,28,.5);font:500 10px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.1em;color:rgba(255,255,255,.8);touch-action:none;user-select:none;-webkit-user-select:none";
warpEl.addEventListener("pointerdown", e => { e.preventDefault(); stir(); warpKey(); });
document.body.appendChild(warpEl);
let warpShown = null, brakeOn = null;
// few buttons, by touch: of the pad's four buttons only BRAKE is left, and only out of the air, where nothing else
// slows a ship; it keeps its place beside WARP at the foot whether it shows or not. And out of the air a world
// that is not in the picture has a small mark at the picture's edge, on the side it lies: a tap on the mark locks
// on to it, as a tap on the world does. Only the worlds the lock would go to first from where the ship is, never
// the one already locked, and none while the ship is in a world's air.
const edgeEls = [];
// By touch with few buttons there is no BOOST button: the drive is lit by a press that follows a tap and is held, for
// as long as it is held. Two quiet rows at the foot say so, in the readout's ink: once the page's own flight has the
// ship in the air, and once a held touch has flown it three seconds; and never again in the visit once the drive has
// been lit that way.
const driveCue = document.createElement("div");
driveCue.setAttribute("aria-hidden", "true");
driveCue.style.cssText = "position:fixed;z-index:2;display:none;opacity:0;transition:opacity .8s;" + TEXT + ";text-align:right;font-size:9px;line-height:1.5;color:rgba(255,255,255,.62)";
driveCue.textContent = "DOUBLE TAP AND HOLD\nTO " + DRIVE_SAYS;
document.body.appendChild(driveCue);
let cueHeld = 0, cueLast = 0, cueOn = null, cueAt = "";
function driveCueSay(){
  const now = performance.now(), dt = Math.min((now - cueLast) / 1000, 0.1), t2 = TOUCH2 && touchy; cueLast = now;
  if (t2 && (s.ptr || s.stick) && s.mode === "manual" && !s.on) cueHeld += dt;
  const on = t2 && used.dbl < 1 && !s.boom && !s.warp && s.mode !== "pilot" && !quiet && (cueHeld >= 3 || (!s.touched && !s.on && s.mode !== "intro")) && !(wide && titleOn);   // (sideways it stands where the title does, and waits for it)
  if (on) {   // upright: at the foot on the right (left of BRAKE where that is kept); sideways: one row under the readout's, at the top left
    const at = wide ? "w" + Math.max(14, inL) + "," + Math.round(dialOn ? dial.getBoundingClientRect().bottom + 8 : barFoot + 18) : (padR + (TOUCH_BTN.brake ? 74 : 0)) + "," + (padB + 6);
    if (at !== cueAt) { cueAt = at; const q = at.replace("w", "").split(","), c = driveCue.style; driveCue.textContent = wide ? "DOUBLE TAP AND HOLD TO " + DRIVE_SAYS : "DOUBLE TAP AND HOLD\nTO " + DRIVE_SAYS; c.textAlign = wide ? "left" : "right";
      c.left = wide ? q[0] + "px" : "auto"; c.top = wide ? q[1] + "px" : "auto"; c.right = wide ? "auto" : q[0] + "px"; c.bottom = wide ? "auto" : q[1] + "px"; }
  }
  if (on !== cueOn) { cueOn = on; if (on) driveCue.style.display = "block"; driveCue.style.opacity = on ? "1" : "0"; }
}
function touchFew(){
  if (!TOUCH2 || !touchy) { if (edgeEls.shown) { edgeEls.shown = 0; for (const el of edgeEls) el.style.display = "none"; } return; }
  const out = !s.on && !s.boom && s.mode !== "intro" && s.fair < (edgeEls.out ? 0.05 : 0.02), brake = TOUCH_BTN.brake && out; edgeEls.out = out;   // (out of the air: where BRAKE shows, if it is kept, and the marks at the edge)
  if (brake !== brakeOn) { brakeOn = brake; dialAt = -1; padKeys.back.style.visibility = brake ? "visible" : "hidden"; if (!brake && s.keys.back) { s.keys.back = false; padKeys.back.style.background = "rgba(8,12,28,.5)"; } }
  const W = innerWidth, H = innerHeight, spots = [];
  if (out && !quiet) {
    const at = sphereOf(s.pos), home = at && at.of ? at.of : at, x0 = inL + 30, x1 = W - inR - 30, y0 = barFoot + 70, y1 = Math.max(H - (wide ? padB + 190 : padUp + 150), y0 + 60);
    let seen = 0; const notes = [mark, hail].filter(m => m.on).map(m => m.note.getBoundingClientRect());
    for (const b of lockOrder()) {
      if (b === at || (station(b) && b.of !== home)) continue;
      if (++seen > 6) break;
      if (b === s.target || !lockable(b)) continue;
      const front = onScreen(b.pos); let x = onScreen.x, y = onScreen.y;
      if (front && x > 0 && x < W && y > 0 && y < H) continue;   // (in the picture: it is tapped where it is)
      const dx = (x - W / 2) * (front ? 1 : -1), dy = (y - H / 2) * (front ? 1 : -1), f = Math.min(0.5 * (x1 - x0) / Math.max(Math.abs(dx), 1e-6), 0.5 * (y1 - y0) / Math.max(Math.abs(dy), 1e-6));
      x = 0.5 * (x0 + x1) + dx * f; y = 0.5 * (y0 + y1) + dy * f;
      if (y > y1 - 1 && x > x0 + 1 && x < x1 - 1) x = dx < 0 ? x0 : x1;   // (never along the foot of that frame, which is the middle of the picture: a world below is marked at the side it is nearer)
      if (dialBox && x < dialBox.right + 26 && y < dialBox.bottom + (cueOn ? 46 : 28)) y = Math.min(dialBox.bottom + (cueOn ? 46 : 28), y1);   // (sideways on a phone: clear of the readout's rows)
      { const side = x < x0 + 1 || x > x1 - 1, hit = (u, v) => spots.some(q => Math.abs(q.x - u) < 58 && Math.abs(q.y - v) < 46) || (!!dialBox && u < dialBox.right + 26 && v < dialBox.bottom + (cueOn ? 46 : 28));   // (…and never one moved in under the readout's rows, or the cue's)   // (two worlds that lie the same way: the later takes the nearest free place along that side)
        for (let k = 0; k < 9 && hit(x, y); k++) { const step = (k >> 1) + 1, sign = k & 1 ? 1 : -1; const u = side ? x : clamp(spots.length ? x + sign * step * 60 : x, x0, x1), v = side ? clamp(y + sign * step * 46, y0, y1) : y; if (!hit(u, v)) { x = u; y = v; } }
        if (hit(x, y)) continue; }
      if (notes.some(n => x + 24 > n.left && x - 24 < n.right && y + 24 > n.top && y - 24 < n.bottom)) continue;   // (under the lock's words or a pointed-out world's: those are read first)
      spots.push({ b, x, y, a: Math.atan2(dy, dx) });
    }
  }
  for (let i = 0; i < Math.max(spots.length, edgeEls.shown || 0); i++) {
    let el = edgeEls[i];
    if (!el) {
      el = edgeEls[i] = document.createElement("div"); el.setAttribute("role", "button");
      el.style.cssText = "position:fixed;left:0;top:0;z-index:2;display:none;width:44px;height:44px;margin:-22px 0 0 -22px;flex-direction:column;align-items:center;justify-content:center;font:500 9px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.08em;color:rgba(255,255,255,.66);text-shadow:0 0 3px rgba(4,8,20,.95),0 0 7px rgba(4,8,20,.8);white-space:pre;touch-action:none;user-select:none;-webkit-user-select:none";
      el.tip = document.createElement("i"); el.tip.style.cssText = "display:block;width:6px;height:6px;margin:0 0 7px;border-top:1.5px solid rgba(255,255,255,.6);border-right:1.5px solid rgba(255,255,255,.6)";
      el.name = document.createElement("span"); el.append(el.tip, el.name);
      el.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); stir(); if (el.b && lockable(el.b)) lock(el.b); });
      el.addEventListener("contextmenu", e => e.preventDefault());
      document.body.appendChild(el);
    }
    const q = spots[i];
    if (!q) { el.style.display = "none"; el.b = null; continue; }
    if (el.b !== q.b) { el.b = q.b; el.name.textContent = q.b.label; }
    el.style.display = "flex"; el.style.transform = "translate(" + q.x.toFixed(1) + "px," + q.y.toFixed(1) + "px)"; el.tip.style.transform = "rotate(" + (q.a * 57.29578 + 45).toFixed(0) + "deg)";
  }
  edgeEls.shown = spots.length;
}
function warpButton(){ driveCueSay(); const on = touchy && !TOUCH2   /* (with the pad of buttons, which is not reached any more, its button is always in its place, from the first frame: standing, flying, at every world and in space. The drive may be lit from the surface, and a control that may be used is one that can be seen. Where the drive is refused — under the autopilot, beside a small moon — a press says why) */, look = on ? (s.warp ? "lit" : "may") : ""; if (look !== warpShown) { warpShown = look; dialAt = -1; warpEl.style.display = on ? "flex" : "none"; warpEl.style.background = s.warp ? "rgba(255,255,255,.24)" : "rgba(8,12,28,.5)"; } if (!touchy) { const lookC = s.warp ? "lit" : "may"; if (lookC !== warpChip.look) { warpChip.look = lookC; cruiseShown = ""; warpChip.style.background = s.warp ? "rgba(255,255,255,.24)" : "rgba(8,12,28,.45)"; } } }
const titleEl = document.createElement("div");
titleEl.setAttribute("aria-hidden", "true");
titleEl.style.cssText = "position:fixed;left:22px;top:96px;z-index:" + (LINKED ? 4 : 2) + ";opacity:1;transition:opacity 1.6s;" + TEXT;   // (a link's page: over the veil its picture waits under — see `placing`)
titleEl.innerHTML = '<div style="font-size:13px;letter-spacing:.3em;color:rgba(255,255,255,.92)">POCKET SOLAR SYSTEM</div><div style="font-size:9px;letter-spacing:.24em;color:rgba(255,255,255,.6);margin-top:9px"></div>';
document.body.appendChild(titleEl);
// A LINE OF THE PAGE'S. The page that holds the game may hand it one short line to show (sky.pilot.note, a string;
// nothing, or an empty one, shows nothing). The game does not know what it says: it only lays it out, in the
// readout's type at its quietest, where nothing of its own stands — at the top left under the page's bar, as the
// title's last line while the title is there and alone in that place after; on a phone held sideways under the
// readout's rows. It is never in a caution's or a prompt's row and moves nothing: for as long as the lock's
// words, a pointed-out world's or the cue need that place it is not shown; it fades with the rest while the ship
// cruises untouched.
const noteEl = document.createElement("div");
noteEl.setAttribute("aria-hidden", "true");
noteEl.style.cssText = "position:fixed;left:22px;top:140px;z-index:2;display:none;opacity:0;transition:opacity .8s,top .8s;" + TEXT + ";font-size:9px;letter-spacing:.2em;text-transform:uppercase;color:rgba(255,255,255,.5)";
document.body.appendChild(noteEl);
let noteSaid = "", noteAt = -1, noteOn = false;
let titleOn = true, titleWait = "", barNamed = false;   // (barNamed: the page's bar carries the game's name, and is on screen: see measureBar)
function layout(ev){
  // (Whatever the window's width, with a touch screen or without: the readout and the prompt keep inside it, their
  // lines turning where they must — beside the touch pad, where there is one.)
  // A PHONE HELD SIDEWAYS (wide) is laid out for two thumbs at its lower corners, the ship and the horizon clear
  // between them. Under the right thumb a grid two buttons wide, the foot row ENGINES and BRAKE, over it LIFT and
  // TARGET, over that LIGHTS (when the lamps are offered: its place is empty otherwise) and WARP (always), over that the cruise's (each 72 by 46, none in the middle
  // third). The left thumb steers (see the sky's pointerdown). The readout is two short lines at the top left under
  // the site's bar, where no thumb covers it; the prompt and the cue are at the foot, between the thumbs; the lock's
  // words and buttons are in one row under the bar (so too on a tablet held sideways), never over the ship.
  // UPRIGHT, a phone's four pad buttons are 44 px high where they were 40 (so the pad is 8 px taller, and WARP and the
  // least height of the prompt and the cruise's row over it rise by that 8); and every touch layout keeps out of the
  // home bar's inset at the foot and a notch's at the sides. Nothing else moves; a desk's layout not at all.
  const W = innerWidth, H = innerHeight;
  wide = touchy && W > H && H <= 500; flat = touchy && W > H;
  const t2 = TOUCH2 && touchy;                        // (few buttons: nothing stands at the foot on the right but BRAKE, where that is kept)
  { const c = typeof getComputedStyle === "function" ? getComputedStyle(insetEl) : null; inL = c && parseFloat(c.paddingLeft) || 0; inR = c && parseFloat(c.paddingRight) || 0; inB = c && parseFloat(c.paddingBottom) || 0; }
  padR = Math.max(12, inR); padB = Math.max(14, inB);
  const left = touchy ? Math.max(14, inL) : 22, lift = touchy ? padB - 14 : 0, tall = touchy && !wide && W <= 640;
  padUp = (t2 ? 65 : tall ? 120 : 112) + lift;                   // (the least height of what stands over the pad: WARP; and the prompt and the cruise's row, which run the window's width)
  if (ev && TOUCH2 && s.stick && !wide && !s.ptr) { const k = s.stick; s.ptr = { id: k.id, x: k.x0 + 56 * k.x, y: k.y0 - 56 * k.y, type: "touch", sx: k.x0, st: performance.now(), t0: k.t0, x0: k.x0, y0: k.y0, dbl: k.dbl, lit: k.lit }; }   // (few buttons, turned upright with the stick held: there is no stick upright, but the touch is still down, and a held touch flies the ship: its engines are not dropped)
  if (ev) s.stick = null;                              // (the window turned: a held stick is let go, its middle meaning nothing now; a held button stays held)
  dial.style.whiteSpace = hint.style.whiteSpace = "pre-wrap";
  titleEl.firstChild.style.letterSpacing = W < 400 ? ".16em" : ".3em";   // (in the narrowest windows the title keeps clear of what the page has at the right)
  dial.style.maxWidth = wide ? "max(46vw, 346px)" : touchy ? "calc(100vw - 176px)" : "calc(100vw - 44px)"; hint.style.maxWidth = wide ? "none" : touchy ? "calc(100vw - 28px)" : "calc(100vw - 44px)";
  const narrow = W < 1180;
  pad.style.display = touchy ? "grid" : "none";
  pad.style.right = padR + "px"; pad.style.bottom = padB + "px"; pad.style.gridTemplateColumns = wide ? "repeat(2,72px)" : "repeat(2,66px)";
  brakeOn = null; padKeys.back.style.visibility = "";
  for (const k in padKeys) { padKeys[k].style.display = t2 && k !== "back" ? "none" : "flex"; padKeys[k].style.height = wide ? "44px" : tall || t2 ? "42px" : "38px"; padKeys[k].style.order = !wide ? "" : k === "up" ? "1" : k === "lock" ? "2" : k === "fwd" ? "3" : "4"; }
  warpEl.style.right = padR + "px"; warpEl.style.bottom = (t2 ? padB : wide ? padB + 106 : padUp) + "px"; warpEl.style.width = wide ? "70px" : t2 ? "64px" : "139px"; warpEl.style.height = wide ? "44px" : tall || t2 ? "42px" : "34px"; warpH = t2 ? -8 : wide ? 46 : tall ? 44 : 36;   // (upright on a phone it is 44 px high, as the pad's buttons are)
  dial.style.left = left + "px"; dial.style.letterSpacing = touchy ? ".06em" : ".12em";
  dial.style.bottom = wide ? "auto" : (18 + lift) + "px"; dial.topAt = -1; if (!wide) dial.style.top = "auto";
  cruiseBar.style.maxWidth = wide ? "151px" : touchy ? "calc(100vw - 176px)" : "calc(100vw - 36px)";   // (by touch the row of buttons over the readout — CRUISE, LEAVE CRUISE, the view, the lights — keeps left of the pad and the WARP button, as the readout does, and turns onto a second row and a third where it must: four of them ran under the WARP button at 375 wide)
  cruiseBar.style.left = wide ? "auto" : left + "px"; cruiseBar.style.right = wide ? padR + "px" : "auto"; cruiseBar.style.justifyContent = wide ? "flex-end" : ""; cruiseBar.style.gap = wide ? "7px" : "6px 8px"; cruiseBar.foot = -1;
  hint.style.letterSpacing = touchy ? ".06em" : ".12em";
  promptShown = null;
  hint.style.textAlign = wide ? "center" : touchy || narrow ? "left" : "right";
  hint.style.left = wide ? Math.round(0.25 * W) + "px" : touchy ? left + "px" : narrow ? "22px" : "auto"; hint.style.right = wide ? (padR + 163) + "px" : touchy || narrow ? "auto" : "22px";
  hint.style.bottom = wide ? padB + "px" : touchy ? padUp + "px" : narrow ? "44px" : "18px"; hintFoot = 0;
  cue.style.left = wide ? Math.round(0.25 * W) + "px" : "0"; cue.style.right = wide ? (padR + 163) + "px" : "0"; cue.style.bottom = wide ? (padB + 26) + "px" : "auto";
  cruiseShown = "";
  for (const b of [cruiseBtn, viewBtn, lampBtn, landBtn, gentleChip]) { b.style.padding = wide ? "0" : t2 ? "13px 9px" : touchy ? "7px 9px" : "1px 8px"; b.style.width = wide ? "72px" : ""; b.style.height = wide ? "46px" : ""; b.style.boxSizing = wide ? "border-box" : ""; b.style.alignItems = b.style.justifyContent = wide ? "center" : ""; b.style.textAlign = wide ? "center" : ""; }
  landBtn.style.position = wide ? "fixed" : ""; landBtn.style.right = wide ? padR + "px" : ""; landBtn.style.bottom = wide ? (padB + 62) + "px" : ""; landBtn.style.marginLeft = !wide && touchy ? "8px" : ""; landBtn.row = "";
  gentleChip.style.position = wide ? "fixed" : ""; gentleChip.style.right = wide ? (padR + 79) + "px" : ""; gentleChip.style.bottom = wide ? (padB + 53) + "px" : ""; gentleChip.style.order = touchy && !wide ? "1" : "";   /* (GENTLE by touch: upright the last of the row; sideways a button of the right thumb's grid, under the lamps' and beside LAND) */ lampBtn.style.position = wide ? "fixed" : ""; lampBtn.style.right = wide ? (padR + 79) + "px" : ""; lampBtn.style.bottom = wide ? (padB + 106) + "px" : "";
  chips.match.textContent = touchy ? "MATCH" : "X  MATCH VELOCITY"; chips.lock.textContent = touchy ? "UNLOCK" : "T  UNLOCK";
  for (const k in chips) { const c = chips[k].style; c.padding = flat ? "0 11px" : t2 ? "13px 9px" : touchy ? "7px 9px" : "1px 8px"; c.height = flat ? "44px" : ""; c.display = flat ? "flex" : ""; c.alignItems = flat ? "center" : ""; c.textAlign = flat ? "center" : ""; c.lineHeight = flat ? "1.3" : ""; }
  acts.style.flexWrap = flat ? "nowrap" : "wrap";
  titleEl.top = -1;
}
const setTouchy = on => { if (on !== touchy) { touchy = on; layout(); dialAt = -1; } };
addEventListener("resize", layout);
layout();
setTouchy(matchMedia("(pointer: coarse)").matches);
cv.addEventListener("pointerdown", e => { if (e.pointerType === "touch") setTouchy(true); });
const fig = v => v < 100 ? v.toFixed(1) : String(Math.round(v));
// The world that could be locked on to now, if there is one to point out: the one under the mouse; or one near the
// middle of the view. Nothing is pointed out while the ship flies itself over the clouds and no one has touched it.
function hailed(){
  if (s.mode === "intro") return null;
  const W = innerWidth, H = innerHeight, now = performance.now(), mouse = over && now - over.t < 6000;
  if (mouse) { const b = worldAt(over.x, over.y); if (b && b !== s.target && lockable(b)) return b; }
  if (!flown && s.fair > 0.02) return null;
  if (s.drive > 1.05) return null;                    // (under the drive, the hand's or the autopilot's: the camera stands well back, the ship is small, and whatever is ahead is right beside it — the sun's and the Moon's words sat on the ship. A world the pointer is put on is still pointed out, above)
  if (s.stay || watching) return null;                // (set down, or brought, to watch something — an eclipse, a transit, a volcano — on the ground, on the Moon or out in space: no world is offered beside it till a control is touched; but one the pointer is put on, above)
  let best = null, least = 0.26 * Math.min(W, H);
  for (const b of HAILS) {
    if (b === s.target || !lockable(b) || !onScreen(b.pos)) continue;
    const off = Math.hypot(onScreen.x - 0.5 * W, onScreen.y - 0.46 * H);   // (its middle, that is: a world that merely fills the view is not being looked at)
    if (off < least && worldAt(onScreen.x, onScreen.y) === b) { best = b; least = off; }   // (and it is not hidden behind the other)
  }
  // A moon that is a point beside its planet does not win the prompt from the planet: with both near the middle of
  // the view it is the planet that is pointed out (and T then locks the planet) — unless the planet is the world
  // already locked, when its moons are what is left to point out. (The pointer put on a moon points it out always.)
  if (best && best.of && best.of !== s.target && lockable(best.of) && onScreen(best.of.pos) && Math.hypot(onScreen.x - 0.5 * W, onScreen.y - 0.46 * H) < 0.26 * Math.min(W, H)) best = best.of;
  // …and, its planet locked or not, only where it stands clear of its planet on the screen: from far off the pair
  // is one thing, and the moon's words lay across the planet's.
  if (best && best.of && onScreen(best.pos)) { const mx = onScreen.x, my = onScreen.y; if (onScreen(best.of.pos) && Math.hypot(onScreen.x - mx, onScreen.y - my) < 90 + best.of.R * onScreen.k) best = null; }
  // The Earth's own Moon likewise, seen from far off (from Mars the pair is a disc and a point beside it, straight
  // ahead for the whole trip home, and the Moon's words lay over the ship): where the Earth is a small disc and the
  // Moon does not stand clear of it, it is the Earth that is pointed out, or nothing if the Earth is the world locked.
  // (Near the Earth, where it fills the view, the Moon is pointed out as it always was.)
  if (best === moon && onScreen(moon.pos)) { const mx = onScreen.x, my = onScreen.y; if (onScreen(planet.pos) && planet.R * onScreen.k < 80 && Math.hypot(onScreen.x - mx, onScreen.y - my) < 90 + planet.R * onScreen.k) best = planet !== s.target && lockable(planet) ? planet : null; }
  return best;
}
// Put a mark on a world: its brackets round it, its words under it. Out of the frame, the mark waits at the edge
// the world lies toward; and round a world too big for the frame the brackets are left out.
// Whether the ship is low over a world: standing on it, flying in its air, or (where it has none to fly in) within a
// sixth of its radius of its surface.
let markTop = 0, markFoot = 0, cueTop = -1;                          // where the lock's panel is on the screen, and where the cue has been put
let markH = 112, footClear = 62;                                   // how much of the foot of the window the readout's rows take up: the lock's panel keeps above them (measured as the readout is written)
const lowOver = b => b !== sun && (s.on === b || (FLIES(b) ? AW === b && s.fair > 0.004 : len(sub(s.pos, b.pos)) - b.R < 0.15 * b.R));
function place(mk, b, room){
  const front = onScreen(b.pos), W = innerWidth, H = innerHeight;
  let x = onScreen.x, y = onScreen.y, r = Math.max(b.R * onScreen.k + 6, 14), box = true;
  if (mk === mark && lowOver(b)) { box = false; r = 0; x = W / 2; y = barFoot + 20; }   // (the world it is flying low over, or standing on: its words up under the site's bar, out of the picture — not over the ground the whole flight)
  else if (!front || x < 0 || x > W || y < 0 || y > H) {
    const dx = (x - W / 2) * (front ? 1 : -1), dy = (y - H / 2) * (front ? 1 : -1);
    const f = Math.min((W / 2 - 34) / Math.max(Math.abs(dx), 1e-6), (H / 2 - 110) / Math.max(Math.abs(dy), 1e-6));
    x = W / 2 + dx * f; y = Math.min(H / 2 + dy * f, H - (touchy ? 290 : 150)); r = 8;   // (on a phone, clear of the buttons and the readout at the foot of the screen)
  } else if (r > 0.46 * Math.min(W, H)) {              // it fills the view: the words go where the pointer is, or in the middle
    box = false; r = 0;
    if (mk === hail && over) { x = over.x; y = over.y + 18; } else { x = W / 2; y = Math.min(Math.max(y, 0.30 * H), 0.62 * H); }
  }
  mk.m.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)";
  let top = Math.max(Math.min(r + 6, H - y - (touchy ? Math.max(room, mk === mark ? markH : 0) + Math.max(170, padUp + warpH + 8, hintUp + 6) : mk === mark ? markH + footClear : room)), barFoot + 8 - y);
  if (mk === mark && box && station(b) && len(sub(s.pos, b.pos)) < 4) top = barFoot + 8 - y;   // (at its station by a moon no bigger than itself: the brackets stay on the rock, and the words and buttons go up under the site's bar — they lay over the rock and the ship both)
  // …and it keeps clear of the ship, as it does of the readout's rows: a world flown to by the autopilot is
  // straight ahead for the whole trip, and its words and buttons lay across the ship, or just under it. Where they
  // would, they go up under the site's bar (the brackets stay on the world).
  if (mk === mark && front) {
    const mx = clamp(x, 120, W - 120), half = 0.5 * (mk.note.offsetWidth || 190);
    if (onScreen(s.pos) && Math.abs(mx - onScreen.x) < half + 70 && y + top < onScreen.y + 44 && y + top + markH > onScreen.y - 44) top = barFoot + 8 - y;   // (not just above the world's mark: that is where the ship's flames are, seen from behind)
  }
  if (mk === mark && flat) top = (TOUCH2 && wide ? Math.max(barFoot + 8, 52) : barFoot + 8) - y;       // (a touch screen held sideways: the lock's words and buttons are always up under the site's bar, in one row — never in the middle of the short picture, over the ship; the brackets stay on the world)
  if (mk === hail && front && box) {                    // (and a world that is only pointed out: its words go ABOVE its mark where under it they would lie over the ship — seen from well back, as under the drive, the ship is small and right beside whatever is ahead)
    const mx = clamp(x, 120, W - 120), half = 0.5 * (mk.note.offsetWidth || 190), tall = mk.note.offsetHeight || 30;
    if (onScreen(s.pos) && Math.abs(mx - onScreen.x) < half + 50 && y + top < onScreen.y + 40 && y + top + tall > onScreen.y - 40) top = Math.max(-(r + 8 + tall), barFoot + 8 - y);
  }
  if (mk === hail && wide && front) {                   // (a phone held sideways: the picture is short and whatever is ahead is close to the ship; a pointed-out world's words keep off the ship altogether — over it, clear of its top)
    const mx = clamp(x, 120, W - 120), half = 0.5 * (mk.note.offsetWidth || 190), tall = mk.note.offsetHeight || 30;
    if (onScreen(s.pos) && Math.abs(mx - onScreen.x) < half + 62 && y + top < onScreen.y + 46 && y + top + tall > onScreen.y - 46) top = Math.max(onScreen.y - 52 - tall, barFoot + 8) - y;
  }
  if (top < r - 2 && r < 12) box = false;              // (its words have had to come up over the small mark that says which way an unseen world lies: the mark gives way)
  mk.box.style.display = box ? "block" : "none";
  mk.box.style.left = mk.box.style.top = (-r).toFixed(1) + "px"; mk.box.style.width = mk.box.style.height = (2 * r).toFixed(1) + "px";
  mk.note.style.top = top.toFixed(1) + "px";   // (and below the site's bar, when its world is up under it)
  if (mk === mark) { const up = y + top < barFoot + 40 ? "0 0 3px rgba(4,8,20,.95), 0 0 7px rgba(4,8,20,.8)" : ""; if (mk.edge !== up) { mk.edge = up; mk.note.style.textShadow = up; } }   // (up under the bar a bright world may stand behind its words: a darker edge to them there, as the readout has by day)
  if (mk === mark) { markTop = y + top; markFoot = y + top + markH; }   // (where on the screen its words and buttons are: the cue keeps below them)
  { const half = 0.5 * (mk.note.offsetWidth || 190); const keep = TOUCH2 && touchy && !wide && y + top < 52 ? 96 : 0; let cx = mk === mark && wide ? Math.max(W - padR - half, 120) : clamp(x, 120, Math.max(W - Math.max(120, keep + half), 120));   // (kept on the screen; sideways on a phone the lock's row stands at the right, over the right thumb's grid and clear of the readout)
    if (mk === hail && dialBox && y + top < dialBox.bottom + 4 && cx - half < dialBox.right + 12) cx = Math.min(dialBox.right + 12 + half, W - 12 - half);   // (…and a pointed-out world's words stand right of the readout's rows, not across them)
    mk.note.style.left = (cx - x).toFixed(1) + "px"; }
}
const show = (mk, on) => { if (on !== mk.on) { mk.on = on; mk.m.style.display = on ? "block" : "none"; } };
let hailing = null;
// The top of the page is the site's bar's (whatever bar the page has): nothing of the ship's is put in it.
const barEl = document.querySelector(".topbar");
let barFoot = 0;
// WHERE THE PAGE'S BAR ALREADY CARRIES THE GAME'S NAME (a .brand.title in it, with the bar on screen), the corner
// title's first line is not drawn: the name is said once. Its second line, the words of a wait, stands in the first
// one's place; with nothing to wait for the title is nothing, and what stands under it takes its plain place. A
// page with no bar, a bar with another name, or a bar put away (a phone's): the title as it always was.
const barName = barEl && barEl.querySelector ? barEl.querySelector(".brand.title") : null;
const measureBar = () => { barFoot = barEl && !(barEl.classList && barEl.classList.contains("shown")) ? Math.max(0, Math.round(barEl.getBoundingClientRect().bottom)) : 0;   /* (a bar the page keeps put away and lets down over the picture for a moment: no room is made for it) */
  const r = barFoot > 0 && barName ? barName.getBoundingClientRect() : null, named = !!r && r.width > 0 && r.height > 0 && r.bottom > 0;
  if (named !== barNamed) { barNamed = named; titleEl.firstChild.style.display = named ? "none" : ""; titleEl.lastChild.style.marginTop = named ? "0" : "9px"; } };
measureBar(); addEventListener("resize", measureBar); addEventListener("load", measureBar);
// When the ship is destroyed the screen fades for a moment, and the page begins again.
const veilEl = document.createElement("div");
veilEl.setAttribute("aria-hidden", "true");
veilEl.style.cssText = "position:fixed;left:0;top:0;right:0;bottom:0;z-index:" + (LINKED ? 3 : 2) + ";background:#0b0f1e;opacity:" + (LINKED ? 1 : 0) + ";pointer-events:" + (LINKED ? "auto" : "none") + ";touch-action:none;transition:opacity .38s";   // (a link's page: down from its first frame, over the marks the page adds later, and taking the pointer until it lifts, so that no press reaches the picture or its buttons — see `placing`)
document.body.appendChild(veilEl);
let veilOn = LINKED;
onReset = () => { backClear(); restartN++; leftGround = false; flown = 0; dialOn = false; dial.style.opacity = "0"; dial.style.color = INK; cueUntil = -1; sphere = planet; lock(null); dialAt = -1; hintShown = -1; };
function readout(){
  if (groundWait && (groundIn() || performance.now() - stoodAt > 3000)) groundWait = false;   // (put standing at the start after a wreck: the picture comes back when the ground round it, and what grows there, is built — three seconds at the most)
  warpButton(); stickRing(); touchFew(); backDue();
  if (placing && !loading) {                           // (a link's page: see `placing`)
    if (placeFrom < 0) placeFrom = performance.now();
    placeTicks++;
    const owed = !placed || placeMore || PLANETS.some(b => b.land && b.asked && !b.terra && len(sub(s.pos, b.pos)) < b.hold);   // (what may never come)
    if (!owed && placeBuilt()) {                       // (built: half a dozen frames of it are drawn under the veil before that lifts — the camera is where it will rest, and the picture under the veil is the place)
      placedFor++;
      for (const b of PLANETS) if (b.pieces && !b.todo) b.rise = 1;   // (a planet's ground, built under the veil, is shown whole: it does not rise from flat in view, which from a place under its datum is seen from beneath)
    } else placedFor = 0;
    if (owed ? performance.now() - placeFrom > PLACE_WAIT * 1000 && placeTicks > PLACE_FRAMES[0] : placedFor > 6 || placeTicks > PLACE_FRAMES[1]) {
      // The hold ends. The readout is read whole in this same frame (the title goes as the veil begins to lift, not a
      // fifth of a second after); the picture takes the pointer again; and nothing pressed under the veil is carried
      // into the flight.
      placing = false; dialAt = -1; veilEl.style.pointerEvents = "none"; s.keys = {}; s.taps = null; s.ptr = null; s.stick = null;
    }
  }
  const fade = (!!s.boom && s.boom.t > BOOM_T[0]) || groundWait || placing;
  if (fade !== veilOn) { veilOn = fade; veilEl.style.transitionDuration = fade ? ".38s" : ".9s"; veilEl.style.opacity = fade ? "1" : "0"; }
  const b = s.target;
  if (b) place(mark, b, 78);                         // the marks follow their worlds every frame
  if (orbiting || wayOn[0] || wayOn[1]) {
    const rv = sub(s.vel, sphere ? sphere.vel : planet.vel), sp = len(rv), W = innerWidth, H = innerHeight;
    [way, back].forEach((el, i) => {
      // (in front of the camera but out of the frame — as the way ahead is, above it, when the camera leans down over a
      // world — it is kept at the frame's edge on that side; behind the camera, it is not shown)
      const on = orbiting && waysNear && sp > 0.3 && onScreen(add(camPos, rv, (i ? -1 : 1) * 1e4 / sp)) && onScreen.x > -0.6 * W && onScreen.x < 1.6 * W && onScreen.y > -0.9 * H && onScreen.y < 1.9 * H;
      if (on) el.style.transform = "translate(" + clamp(onScreen.x, 16, W - 16).toFixed(1) + "px," + clamp(onScreen.y, barFoot + 14, H - 46).toFixed(1) + "px)";
      if (on !== wayOn[i]) { wayOn[i] = on; el.style.display = on ? "block" : "none"; }
    });
  }
  if (hailing) place(hail, hailing, 44);
  show(mark, !!b); show(hail, !!hailing && !quiet);
  if (s.t - dialAt < 0.2 && dialAt <= s.t) return;
  dialAt = s.t;
  const t2 = TOUCH2 && touchy;
  const pale = daylit();
  murkFor = pale === murk ? 0 : murkFor + 1;           // (…and not until it has been so for a second: no flicker)
  const dim = murkFor >= 5 ? pale : murk;
  if (dim !== murk) { murk = dim; murkFor = 0;         // (the stronger ink, on or off — see daylit: one rule for every line in the readout's type, whoever made it)
    const root = document.documentElement;
    if (root && root.classList && document.head) {     // (…where there is a page: a test may have none)
      if (!murkCss) { murkCss = document.createElement("style"); murkCss.textContent = 'html.pss-murk [style*="ui-monospace"]{text-shadow:0 0 0 rgba(255,255,255,.8),0 0 2px rgba(0,0,0,.95),0 1px 3px rgba(0,0,0,.9),0 0 10px rgba(0,0,0,.75) !important}'; document.head.appendChild(murkCss); }
      root.classList.toggle("pss-murk", dim); } }
  const far = w => fig(Math.max(len(sub(w.pos, s.pos)) - w.R, 0));
  if (b) {
    const d = sub(b.pos, s.pos), closing = dot(sub(s.vel, b.vel), d) / len(d);
    words.textContent = b.label + (flat ? "  \u00b7  " : "\n") + far(b) + "  \u00b7  " + (closing >= 0 ? "CLOSING " : "OPENING ") + fig(Math.abs(closing));
    const go = (touchy ? "" : "ENTER  ") + (s.pilot ? (flat ? "CANCEL\nAUTOPILOT" : "CANCEL AUTOPILOT") : "AUTOPILOT");
    if (go !== mark.text) chips.go.textContent = mark.text = go;
  }
  hailing = hailed();
  if (hailing) hail.note.textContent = hailing.label + "  \u00b7  " + far(hailing) + "\n" + (touchy ? "TAP" : used.lock < 2 ? "CLICK, OR T," : "CLICK") + " TO LOCK ON";
  const want = !touchy && over && performance.now() - over.t < 6000 && hailing && worldAt(over.x, over.y) === hailing ? "pointer" : "";
  if (cv.style.cursor !== want) cv.style.cursor = want;
  const in0 = sphere, at = sphere = sphereOf(s.pos), ref = at || planet, doing = s.boom ? "" : s.mode === "pilot" ? (station(s.pilot) ? "AUTOPILOT   \u00b7   " + (s.pilot.ghost ? "TO " : "TO A STATION BY ") + s.pilot.the + meeting() : "AUTOPILOT   \u00b7   " + (s.drive > 1.05 ? DRIVE_SAYS + "   \u00b7   " : "") + "TO ORBIT ROUND " + s.pilot.the) : s.arrived && s.t - s.arrived.t < 20 && sphereOf(s.pos) === s.arrived.b ? (station(s.arrived.b) ? (s.arrived.b.ghost ? "ALONGSIDE " : "KEEPING STATION BY ") + s.arrived.b.the + "   \u00b7   " + fig(Math.max(len(sub(s.pos, s.arrived.b.pos)) - s.arrived.b.R, 0)) + " OFF" : "IN ORBIT ROUND " + s.arrived.b.the + "   \u00b7   " + fig(len(sub(s.pos, s.arrived.b.pos)) - s.arrived.b.R) + " UP") + "   \u00b7   AUTOPILOT OFF" : s.mode === "cruise" ? "CRUISE   \u00b7   ANY FLYING CONTROL TAKES IT BACK" : s.mode === "away" ? "AUTOPILOT   \u00b7   TOUCH ANY CONTROL TO FLY" : s.matching ? "MATCHING VELOCITY" + (s.target && s.target === at && s.target !== sun && !station(at) && !s.on && s.fair < 0.004 ? "   \u00b7   THIS STOPS IT GOING ROUND " + at.the + ", AND IT WILL FALL" : "") :   /* (matching velocity with the world it is in orbit round stops it going round, and nothing then holds it up: said while X is held, out of that world's air) */ s.warp ? DRIVE_SAYS + (s.warpNear ? "   \u00b7   THIS NEAR " + s.warpNear.the + " IT ONLY BRAKES   \u00b7   " + (touchy ? "BRAKE" : "SHIFT") : (touchy ? (s.lock && !spaceToggles() ? "   \u00b7   ENGINES LOCKED" : "") : (s.lock && !spaceToggles() ? "   \u00b7   ENGINES LOCKED" : "") + "   \u00b7   F  CUTS IT"))   /* (by touch the word alone: the longer words ran to a second row) */ : s.warpCut && s.t - s.warpCut.t < 5 ? DRIVE_SAYS + " CUT   \u00b7   " + (s.warpCut.b.of && !s.warpCut.b.mu ? "TOO NEAR " + s.warpCut.b.the : "") : s.lock && !spaceToggles() ? "ENGINES LOCKED   \u00b7   " + (touchy ? "TAP ENGINES" : "SPACE OR SHIFT") + " TO RELEASE" : "";
  let holding = "";
  if (s.hold && s.mode === "manual" && !s.on) { const q = AW === planet ? s.pos : sub(s.pos, AW.pos), rv = AW === planet ? s.vel : sub(s.vel, AW.vel), up = norm(q), vo = dot(rv, up), across = Math.sqrt(Math.max(dot(rv, rv) - vo * vo, 0)); holding = "HOLDING HEIGHT " + fig(s.hold.h) + (across >= Math.sqrt(AW.mu / len(q)) ?   /* (the world it is flying over: its own orbital speed, about its own centre) */ "   \u00b7   ORBITAL SPEED: EASE UP TO CLIMB OUT" : ""); }
  let going = "SPEED " + fig(ref === AW && s.fair > 0 ? s.v : len(sub(s.vel, ref.vel)));   // (in the air: its speed through the air)
  if (at) {
    const d = sub(s.pos, at.pos), r = len(d), high = Math.max(at === sun ? r - sun.R : r - (r < at.R + at.top + 0.5 ? standR(at, d) : groundR(at, d)) - REST, 0), rate = dot(sub(s.vel, at.vel), d) / r;
    if (t2) going = at.label + "  " + fig(high) + " UP  " + (Math.abs(rate) < 0.05 ? "LEVEL" : (rate > 0 ? "+" : "\u2212") + fig(Math.abs(rate))) + "  " + going.slice(6) + "/S";   // (few buttons: the world, its height, its climb and its speed in one short row)
    else going = at.label + "   ELEVATION " + fig(high) + (wide ? "   " : touchy || innerWidth < 700 ? "\n" : "   ") + (Math.abs(rate) < 0.05 ? "LEVEL" : (rate > 0 ? "CLIMBING " : "FALLING ") + fig(Math.abs(rate))) + "   " + going;
    if (at !== in0 && at.wake) at.wake();              // (one of the other planets, come to: its real ground is sent for)
    if (at !== in0 && !placing && (flown || s.air < 0.02)) { cue.textContent = "ENTERING " + at.the + "\u2019S GRAVITY\nELEVATION " + fig(high); cueUntil = s.t + 5; }
    if ((at.placeAt || at.nameAt) && s.t > cueUntil && !s.boom && s.mode !== "intro" && !placing) {   // (a thing with a name, come to low and close — a world's placeAt says which, if any: its name and a line about it, said once, and again only after the ship has been well away. Mars's rovers: see /planets-rovers.js)
      // (…or one of a world's great formations, come over, low or from its orbit: see /planets-ground.js, PLACES. Those
      // come quickly from an orbit: one is said no sooner than NAME_GAP seconds after the last has gone; and it is
      // forgotten, to be said again another time, only when the ship is ten units clear of its edge.)
      const pl = into(at, d), made = at.placeAt && at.placeAt(pl), r = made || (at.nameAt && at.nameAt(pl));
      if (r && r !== placeSaid && (made || s.t > nameAfter)) { placeSaid = r; cue.textContent = r.name + "\n" + r.line; cueUntil = s.t + 6; if (!made) nameAfter = cueUntil + NAME_GAP; }
      else if (!r && placeSaid && (placeSaid.far ? len(sub(pl.map(x => x * len(placeSaid.at) / len(pl)), placeSaid.at)) - placeSaid.far : len(sub(pl, placeSaid.at))) > 10) placeSaid = null;
    }
    // Out of the air, its orbit: its speed across the sky against the speed that holds a circle at this height, and
    // (Beside a moon too small to pull the ship is not in its gravity but alongside it: the words on coming to it say so,
    // and the orbit told of is the one round its planet.)
    // the lowest and highest points of the path it is on — which is all that its speed and its height decide.
    if (at !== in0 && station(at) && s.t < cueUntil && cue.textContent.indexOf("ENTERING") === 0) cue.textContent = "ALONGSIDE " + at.the + "\n" + fig(high) + (at.ghost ? " OFF" : " OFF ITS GROUND");
    const ob = station(at) ? at.of : at, od = ob === at ? d : sub(s.pos, ob.pos), orr = ob === at ? r : len(od), orate = ob === at ? rate : dot(sub(s.vel, ob.vel), od) / orr;   // (ob: the world its orbit is round — beside a moon too small to pull, that moon's planet)
    orbiting = flown > 0 && !s.on && !s.pilot && !s.land && (!FLIES(ob) || s.fair < 0.004);   // (not while the autopilot flies: it is for the visitor's own burns)
    if (orbiting) {
      const rv = sub(s.vel, ob.vel), v2 = dot(rv, rv), across = Math.sqrt(Math.max(v2 - orate * orate, 0)), e = 0.5 * v2 - ob.mu / orr, l2 = v2 * orr * orr - (orate * orr) * (orate * orr);
      let path = "ESCAPING " + ob.the + "   \u00b7   " + (touchy ? (TOUCH2 && !TOUCH_BTN.brake ? "TURN ROUND TO SLOW" : "BRAKE TO SLOW") : "HOLD SHIFT TO SLOW") + ", OR LOCK ON AND " + (touchy ? "TAP AUTOPILOT" : "PRESS ENTER");
      escaping = e >= 0;
      waysNear = e >= 0 || orr - ob.R < 3 * ob.R;
      if (e < 0) { const a = -ob.mu / (2 * e), ecc = Math.sqrt(Math.max(1 + 2 * e * l2 / (ob.mu * ob.mu), 0)), low = a * (1 - ecc) - ob.R, top = a * (1 + ecc) - ob.R; path = (low < (FLIES(ob) ? 12 * flyOf(ob).air : 0.5) ? "LOW  " + (low < 0 ? "THE GROUND" : fig(low) + (FLIES(ob) ? ob === planet || ob.airAt ? ", IN THE AIR" : ", TOO LOW TO KEEP" : "")) : "LOW " + fig(low)) + "   HIGH " + fig(top) + (ob === planet && top > 300 ? "   \u00b7   NEARLY ESCAPING" : ""); }
      const slim = touchy || innerWidth < 900;
      if (t2) going = going + "  " + (e >= 0 ? "ESCAPING" : path.indexOf("LOW  ") === 0 ? "ORBIT TOO LOW" : ob === at ? "ORBIT" : "ROUND " + ob.the);   // (…and its orbit in a word)
      else if (wide) going = going + "\n" + (ob === at ? "ORBIT" : "ROUND " + ob.the) + "   ACROSS " + fig(across) + " OF " + fig(Math.sqrt(ob.mu / orr)) + "   " + (e >= 0 ? "ESCAPING " + ob.the : path);   // (sideways on a phone: the orbit in one row, under the world's)
      else going = (ob === at ? "ORBIT" : "ORBIT ROUND " + ob.the) + "   SPEED ACROSS " + fig(across) + (slim ? "\n" : "   ") + "CIRCULAR AT THIS HEIGHT " + fig(Math.sqrt(ob.mu / orr)) + (slim ? "\n" : "   ") + path + "\n" + going;
    }
  } else orbiting = false;
  if (!orbiting) escaping = false;
  if (lostAway) { lostAway = false; cue.textContent = "THE SHIP WAS LOST WHILE YOU WERE AWAY\nTHE FLIGHT HAS BEGUN AGAIN"; cueUntil = s.t + 9; }
  // "ENTERING … GRAVITY" is said when the world is near enough to mean something: within six of its radii. The
  // Earth's pull is the main one from eighteen hundred units out, and "ENTERING EARTH'S GRAVITY · ELEVATION 1830" on
  // the way home from Mars read oddly. Said at the edge of a world's reach from further off than that, it is taken
  // back, and said as the ship comes within that distance.
  if (sphere !== grav0) { grav0 = sphere; gravOwed = null; if (sphere && cueUntil > s.t + 4.9 && cue.textContent.startsWith("ENTERING ") && len(sub(s.pos, sphere.pos)) > (sphere === sun ? SUN_CUE : 7 * sphere.R)) { cueUntil = -1; gravOwed = sphere; } }
  if (gravOwed && gravOwed === sphere && len(sub(s.pos, sphere.pos)) < (sphere === sun ? SUN_CUE : 7 * sphere.R) && s.t > cueUntil) { const w = gravOwed, d = sub(s.pos, w.pos); gravOwed = null; cue.textContent = "ENTERING " + w.the + "\u2019S GRAVITY\nELEVATION " + fig(Math.max(len(d) - (w === sun ? sun.R : groundR(w, d)) - REST, 0)); cueUntil = s.t + 5; }
  // The cue keeps clear of the lock's panel: sent up under the site's bar (its world straight ahead under the
  // autopilot, or flown low over) the panel stands where the cue is said, and the two were printed over each other.
  if (wide) { if (cue.where !== "foot") { cue.where = "foot"; cue.style.top = "auto"; } }   // (sideways on a phone the cue is said at the foot, between the thumbs: see layout)
  else { if (cue.where === "foot") { cue.where = ""; cueTop = -1; cue.style.top = "max(19%,108px)"; }
    const ct = Math.max(0.19 * innerHeight, 108), put = mark.on && markFoot > ct - 8 && markTop < ct + 44 ? Math.round(markFoot + 10) : -1;
    if (put !== cueTop && (s.t >= cueUntil || cue.style.opacity !== "1" || put > cueTop)) { cueTop = put; cue.style.top = put < 0 ? "max(19%,108px)" : put + "px"; } }   // (not moved back up while it is being read)
  if (s.t < cueUntil !== (cue.style.opacity === "1")) cue.style.opacity = s.t < cueUntil ? "1" : "0";
  if (t2 && holding) { going += "  HOLD " + fig(s.hold.h); holding = holding.indexOf("ORBITAL SPEED") > 0 ? "ORBITAL SPEED: EASE UP TO CLIMB OUT" : ""; }
  const brief = d => d.indexOf("CRUISE") === 0 ? "" : d.replace("ANY FLYING CONTROL TAKES IT BACK", "HOLD TO TAKE IT BACK").replace("TOUCH ANY CONTROL TO FLY", "HOLD TO FLY").replace(brakeOn ? /$^/ : /   \u00b7   BRAKE$/, "");   // (few buttons: the cruise's own row says that it cruises; and no button is named that is not there)
  const say = [s.land ? (s.land.coming ? "LANDING   \u00b7   COMING DOWN" : s.land.braking ? "LANDING   \u00b7   BRAKING FIRST" : touchy ? "LANDING   \u00b7   A TOUCH TAKES IT BACK" : "LANDING   \u00b7   ANY KEY TAKES IT BACK") : t2 ? brief(doing) : doing, s.warp && (touchy || innerWidth < 700) ? "" : holding].filter(x => x).join("   \u00b7   ");   // (with the drive lit on a narrow screen the height hold's words give way: its first row ran to two)
  dial.textContent = wide ? (going + (say ? "\n" + say : "")).replace(/ {3}/g, "  ").replace(/([A-Z]) (\d)/g, "$1\u00a0$2") : touchy || innerWidth < 900 ? (say ? say + "\n" : "") + going : going + (say ? "   " + say : "");   // (sideways on a phone: the row of the world first, then the orbit, then what it is doing; set a little closer, and no row broken between a word and its number)   // (a narrow window: what it is doing on a line of its own, as on a touch screen)
  footClear = (dialOn ? dial.offsetHeight || 36 : 0) + 26; dialBox = wide && dialOn && !quiet ? dial.getBoundingClientRect() : null; markH = mark.note.offsetHeight || 112;   // (the lock's panel, as tall as it is just now, keeps above the readout's rows, as many as there are just now)
  // Coming at a surface too fast to land on it (see CRASH): the readout says so, in amber, while there is time to act.
  let warn = 0;
  if (at && at !== sun && !s.on && !s.boom && s.mode === "manual" && !s.land) {   // (the sun has its own caution, below. And none while B is setting the ship down: it comes down faster than a hand should, and means to)
    const d = sub(s.pos, at.pos), r = len(d), rv = sub(sub(s.vel, at.vel), at.spin ? cross(at.spin, d) : ZERO3), sink = -dot(rv, d) / r, over = Math.max(at === sun ? r - sun.R - sun.floor : r - groundR(at, d) - REST, 0);
    landingLimits(len(rv));   // (the caution goes by the limits in force at the speed it has: see DROP)
    const lim = at === sun ? CRASH.sun : at === planet && (groundR(at, d) < at.R + 1e-6 ? !onIce(d) : lakeAt(d) === 1) ? CRASH.sea : CRASH.land;
    if ((sink > 0.85 * lim[0] && over < 4.0 * sink) || (len(rv) > 0.92 * lim[1] && sink > 0.05 && over < 1.2)) warn = 1;
  }
  if (escaping) warn = 2;
  // The sun, where there is no landing. Within a few units of its surface: too close. Or falling into it — on a
  // path that ends in it, with little more room left than the lift engines need to stop the fall (against its pull,
  // less what the ship's speed across carries), and three seconds to see it in.
  let scorch = "";
  if (at === sun && !s.boom && s.mode === "manual") {
    const d = sub(s.pos, sun.pos), r = len(d), rv = sub(s.vel, sun.vel), sink = -dot(rv, d) / r, over = r - sun.R - sun.floor, v2 = dot(rv, rv), l2 = (v2 - sink * sink) * r * r;
    const near = l2 / sun.mu / (1 + Math.sqrt(Math.max(1 + 2 * (0.5 * v2 - sun.mu / r) * l2 / (sun.mu * sun.mu), 0)));   // the nearest its path comes to the sun's centre
    if (over < 5) scorch = "TOO CLOSE TO THE SUN";
    else if (sink > 0 && near < sun.R + sun.floor && over < 5 + 3 * sink + sink * sink / Math.max(LIFT - sun.mu / (r * r) + (v2 - sink * sink) / r, 0.2)) scorch = "FALLING INTO THE SUN";
    if (scorch) warn = 3;
  }
  if ((warn === 3) !== (s.caution === 3)) dial.style.textShadow = warn === 3 ? "0 0 5px rgba(0,0,0,.95),0 1px 2px rgba(0,0,0,.9)" : SHADOW;   // (over the sun's own glare the caution needs a darker edge to be read)
  if (warn !== s.caution) { s.caution = warn; dial.style.color = warn ? AMBER : INK; }
  if (warn === 1) dial.textContent += (touchy ? "\n" : "   ") + "TOO FAST TO LAND" + (used.back < 3 && !(t2 && !brakeOn) ? "   \u00b7   " + (touchy ? "BRAKE" : "SHIFT  BRAKE") : "");
  if (warn === 3) dial.textContent += (touchy ? "\n" : "   ") + scorch;
  // Taken back late in the autopilot's approach, closing on a world faster than the visitor's own engines can stop
  // (see closingOn): the readout says so and names what will help, unless a nearer caution is up (too fast to
  // land, the sun's).
  {
    const hit = s.strike, say = (!!s.closing || !!hit) && (warn === 0 || warn === 2);   // (it comes before the word that it is escaping the world it left: that is the lesser matter)
    // (…and where its coast as it stands ends ON that world, the readout says that, with the seconds left and what
    // will save it: said whether or not a hand is on the controls. Nothing takes the ship.)
    if (say && hit) { dial.textContent += "\nON COURSE TO STRIKE " + hit.b.the + "   \u00b7   " + Math.max(Math.ceil(hit.t), 1) + " S" + (wide ? "\n" : "   \u00b7   ") + "TURN AWAY" + (s.warp && hit.t > 1.3 * hit.v / (2 * RETRO * s.drive) ? (touchy ? (t2 && !brakeOn ? "" : ", OR HOLD BRAKE") : ", OR HOLD SHIFT") : "") + (!hit.can ? "" : s.target === hit.b ? (touchy ? ", OR TAP AUTOPILOT" : ", OR ENTER FOR THE AUTOPILOT") : (touchy ? ", OR TAP IT, THEN AUTOPILOT" : ", OR CLICK IT, THEN ENTER")); dial.style.color = AMBER; }
    else if (say) { dial.textContent += "\nCLOSING FAST ON " + s.closing.the + "   \u00b7   " + (s.target === s.closing ? (touchy ? "TAP AUTOPILOT TO BRAKE" : "ENTER LETS THE AUTOPILOT BRAKE") : (touchy ? "TAP IT, THEN AUTOPILOT" : "CLICK IT, THEN ENTER")); dial.style.color = AMBER; }
    else if (s.closingSaid && !warn) dial.style.color = INK;
    s.closingSaid = say;
    if ((wide || t2) && warn === 2 && !say) dial.textContent += "\n" + (t2 && !TOUCH_BTN.brake ? "TURN ROUND TO SLOW" : "BRAKE SLOWS IT") + ", OR LOCK ON AND TAP AUTOPILOT";   // (sideways on a phone the orbit's row says only that it is escaping: what to do about it is a row of its own, and gives way to a nearer caution)
  }
  // Cruising is for watching: a few seconds after the last key or movement of the pointer, everything on the screen
  // but the word CRUISE and its two buttons fades away; any key, or the pointer moving, brings it back.
  const hush = s.mode === "cruise" && performance.now() - woke > 4500;
  if (hush !== quiet) { quiet = hush; dial.style.opacity = hush ? "0" : dialOn ? "1" : "0"; pad.style.opacity = warpEl.style.opacity = hush ? "0.16" : "1"; pad.style.transition = warpEl.style.transition = "opacity .8s"; hintShown = -1; }
  if (!dialOn && (flown || s.fair < 0.02)) { dialOn = true; if (!quiet) dial.style.opacity = "1"; }
  {
    const few = TOUCH2 && touchy, can = s.mode !== "intro" && !s.boom && (s.cruise || !!at) && (!few || TOUCH_BTN.cruise), view = cruiseView === "side" ? "CHASE VIEW" : "SIDE VIEW";
    const lamps = !s.boom && lampOffer(at) && (!few || TOUCH_BTN.lamps);       // (the lamps' button: with the cruise's, or by itself where those are not offered — before the controls are first taken, at night)
    if (s.keys.fwd) engTried = true;
    { const look = gentle ? "lit" : "dim"; if (look !== gentleChip.look) { gentleChip.look = look; gentleChip.style.background = gentle ? "rgba(255,255,255,.24)" : "rgba(8,12,28,.45)"; } }
    const chip = !touchy && !!warpChip.look, eng = touchy ? "" : s.keys.fwd || s.lock ? "lit" : engTried ? "may" : "new", key = (!can ? "" : s.cruise ? "on " + view : "off") + (lamps ? (s.lamps ? " lit" : " dark") : "") + (touchy ? "t" : "k") + (chip ? "w" : "") + eng + (hudFits() ? "h" : "") + (touchy && (s.on || s.pilot) ? "g" : "");
    if (eng === "new" && !LESS_MOTION) engChip.style.background = "rgba(255,255,255," + (0.05 + 0.17 * (0.5 - 0.5 * Math.cos(performance.now() / 573))).toFixed(3) + ")";   // (a breath every 3.6 s)
    if (key !== cruiseShown) {
      cruiseShown = key; cruiseBar.style.display = can || lamps || chip || eng ? "flex" : "none"; warpChip.style.display = chip && !hudFits() ? "block" : "none";
      engChip.style.display = eng && !hudFits() ? "block" : "none"; gentleChip.textContent = touchy ? "GENTLE" : "G  GENTLE"; gentleChip.style.display = (touchy ? can && TOUCH_BTN.gentle && !s.on && !s.pilot : eng && !hudFits() && s.mode !== "intro" && !s.boom) ? (wide ? "flex" : "block") : "none"; engChip.style.background = eng === "lit" ? "rgba(255,255,255,.24)" : eng === "new" ? "rgba(255,255,255,.14)" : "rgba(8,12,28,.45)"; engChip.style.borderColor = eng === "new" ? "rgba(255,255,255,.75)" : "rgba(255,255,255,.4)";
      cruiseWord.textContent = s.cruise ? "CRUISE" : ""; cruiseWord.style.display = can && s.cruise && !wide ? "block" : "none";
      const disp = wide ? "flex" : "block", two = w => wide ? w.replace(" ", "\n") : w;   // (sideways on a phone each is a button of the right thumb's grid, its two words one over the other)
      cruiseBtn.textContent = (touchy ? "" : "C  ") + (s.cruise ? two("LEAVE CRUISE") : "CRUISE"); cruiseBtn.style.display = can && !hudFits() ? disp : "none"; viewBtn.textContent = (touchy ? "" : "V  ") + two(view); viewBtn.style.display = can && s.cruise ? disp : "none";
      lampBtn.textContent = touchy ? (s.lamps ? two("LIGHTS OFF") : "LIGHTS") : "Z  LIGHTS"; lampBtn.style.background = s.lamps ? "rgba(255,255,255,.24)" : "rgba(8,12,28,.45)"; lampBtn.style.display = lamps ? disp : "none";
    }
    { const land = landOffer(few); if (land !== landBtn.shown || touchy !== landBtn.touchy) { landBtn.shown = land; landBtn.touchy = touchy; landBtn.textContent = touchy ? "LAND" : "B  LAND"; landBtn.style.display = land ? (wide ? "flex" : "block") : "none"; landBtn.boxed = null; }
      { const boxed = hudFits(); if (boxed !== landBtn.boxed) { landBtn.boxed = boxed; landBtn.style.display = landBtn.shown && !boxed ? (wide ? "flex" : "block") : "none"; } }   // (while the head-up box is drawn, B LAND is its cue, not the row's chip)
      if (!(landBtn.shown && touchy && !wide)) landBtn.row = "";
      else { const row = [cruiseBtn.style.display, cruiseBtn.textContent, viewBtn.style.display, viewBtn.textContent, lampBtn.style.display, lampBtn.textContent, innerWidth].join("|"); if (row !== landBtn.row) { landBtn.row = row; landBtn.style.marginLeft = "8px"; if (landBtn.offsetLeft <= 9) landBtn.style.marginLeft = "0"; } } }   // (its 8 px more than the row's gap is to keep it from the button before it — looked at when the row's buttons, their words or the screen's width change, not at every redraw: first on a line of the row — where a narrow phone wraps it at night — there is none before it, and it stands at the row's edge)
    if (can || lamps || chip || eng) { const foot = wide ? (TOUCH2 ? padB + (TOUCH_BTN.brake ? 53 : 0) : padB + 106 + (lamps || warpShown ? 53 : 0)) : Math.max(Math.round(innerHeight - dial.getBoundingClientRect().top + 8), touchy ? padUp : 0); if (foot !== cruiseBar.foot) { cruiseBar.foot = foot; cruiseBar.style.bottom = foot + "px"; } }
  }
  const barUp = cruiseBar.style.display !== "none" && (touchy || innerWidth < 1180) ? (touchy ? (TOUCH2 ? 56 : 44) : 30) : 0;   // (where the hint is on the left, it keeps above the cruise button too)
  const crowd = !touchy && innerWidth >= 1180 && !!promptShown && dial.getBoundingClientRect().right > innerWidth - 22 - (hint.offsetWidth || 0) - 28;   // (a wide window, where the prompt stands at the right of the readout's own line: the readout's row has grown long enough to reach it)
  if (wide) { if (hintFoot !== -1) { hintFoot = -1; hint.style.bottom = padB + "px"; } }   // (sideways on a phone: at the foot, between the thumbs)
  else if (touchy || orbiting || hintFoot || barUp || crowd) { const foot = (touchy ? Math.max(Math.round(innerHeight - dial.getBoundingClientRect().top + 10), padUp) + Math.max(barUp, warpH + 8) : (orbiting || barUp || crowd ? Math.round(innerHeight - dial.getBoundingClientRect().top + 8) : 0) + barUp);   /* (by touch the prompt runs the window's width: it keeps above the WARP button, which is always there, as it does above the cruise's row) */ if (foot !== hintFoot) { hintFoot = foot; hint.style.bottom = foot ? foot + "px" : innerWidth < 1180 ? "44px" : "18px"; } }   // (the hint keeps above the readout, however many lines that has)
  padKeys.lock.style.borderColor = s.target ? "rgba(255,255,255,.9)" : "rgba(255,255,255,.34)";
  if (s.lock !== padLocked) { padLocked = s.lock; padKeys.fwd.textContent = s.lock ? "LOCKED" : "ENGINES"; padKeys.fwd.style.borderColor = s.lock ? "rgba(255,190,110,.95)" : "rgba(255,255,255,.34)"; padKeys.fwd.style.color = s.lock ? "rgba(255,205,140,1)" : "rgba(255,255,255,.8)"; }
  // the hint: whatever key is of use now (see promptNow), if any
  if (s.mode === "manual" || s.mode === "pilot" || s.mode === "cruise") { flown += 0.2; }
  helpPlace();
  let [id, said] = promptNow();
  if (id && id !== "fly" && id !== "lift") { promptFor[id] = (promptFor[id] || 0) + 0.2; if (promptFor[id] > 24) said = ""; }
  if (quiet) said = "";
  if (said !== promptShown) { if (!said && engOff === 2 && promptShown && promptShown.startsWith("ENGINES OFF")) hint.textContent = "";   /* (the engines are lit: it is not left to fade saying they are off) */ promptShown = said; if (said) hint.textContent = !touchy && innerWidth < 760 ? said.replace(/   \u00b7   /g, "\n") : said; }   // (a narrow window: each key on a line of its own)
  const shown = said ? 0.86 : 0;
  if (shown !== hintShown) { hintShown = shown; hint.style.opacity = String(shown); }
  hintUp = touchy && !wide && shown > 0 ? (parseFloat(hint.style.bottom) || 0) + hint.offsetHeight : 0;   // (by touch, upright: how far up from the foot the prompt reaches while it shows — a world's words and the lock's buttons keep above it, as above the WARP button)
  // the title: there until the controls are taken; and what the page is waiting for, while it waits
  const wait = loading ? "LOADING THE EARTH" : placing ? "LOADING" : "";
  if (wait !== titleWait) { titleWait = wait; titleEl.lastChild.textContent = wait; }
  const tOn = LINKED ? placing : !s.touched;           // (a link's page: the title is its waiting's, and goes at once with it)
  if (tOn !== titleOn) { titleOn = tOn; titleEl.style.transitionDuration = LINKED || (wide && !tOn) ? "0s" : "1.6s"; titleEl.style.opacity = tOn ? "1" : "0"; }   // (a touch screen held sideways: the readout stands where the title does, so the title goes at once when the ship is taken, not through the readout's first row)
  if (titleOn && titleEl.top !== barFoot) { titleEl.top = barFoot; titleEl.style.top = (barFoot + 18) + "px"; titleEl.style.left = (touchy ? Math.max(14, inL) : 22) + "px"; }
  // the page's line, if it has handed one over (see noteEl)
  { const say = (TOUCH2 && touchy) || typeof sky.pilot.note !== "string" ? "" :   /* (not by touch with few buttons: the screen is kept for the flight) */ sky.pilot.note.replace(/\s+/g, " ").trim().slice(0, 48);
    if (say !== noteSaid) { noteSaid = say; noteEl.textContent = say; noteEl.style.display = say ? "block" : "none"; noteAt = -1; }
    if (say) {
      const at = Math.round(titleOn && !(barNamed && !titleWait) ? titleEl.getBoundingClientRect().bottom + 3 : wide && dialOn ? dial.getBoundingClientRect().bottom + 8 : barFoot + 18), left = touchy ? Math.max(14, inL) : 22;
      if (at !== noteAt) { noteAt = at; noteEl.style.top = at + "px"; noteEl.style.left = left + "px"; }
      const w = noteEl.offsetWidth || 220, h = noteEl.offsetHeight || 14;   // (where it will stand, whether or not it has finished moving there)
      const hits = e => { if (!e || !e.textContent) return false; const q = e.getBoundingClientRect(); return q.width > 0 && q.left < left + w + 10 && q.right > left - 10 && q.top < at + h + 6 && q.bottom > at - 6; };
      const on = !quiet && !(mark.on && hits(mark.note)) && !(hail.on && hits(hail.note)) && !(s.t < cueUntil && hits(cue));
      if (on !== noteOn) { noteOn = on; noteEl.style.opacity = on ? "1" : "0"; }
    } else noteOn = false;
  }
}
// For tests: put the ship somewhere, moving some way, nose some way (or along its motion). The place is in the
// system's axes, as it is now; in the planet's air the motion given is through the air, which turns with the planet.
function put(pos, vel, nose, top){
  const up = top || norm(pos), f = norm(nose || vel), r = norm(cross(up, f));
  s.pos = pos.slice(); AW = planet; s.vel = len(pos) < PLANET_R + 12 ? add(vel, windAt(pos), 1) : vel.slice(); s.ax = [r, cross(f, r), f]; s.rate = [0, 0, 0];   // (in the planet's air, vel is its motion through the air)
  s.mode = "manual"; s.touched = true; s.thr = 0; s.pilot = null; s.drive = 1; s.warp = false; s.land = null; s.held = false; s.on = null; s.acc = 0; s.barrel = null; s.rolled = 0; s.drop = 0; s.idle = 0; s.away = false; s.lock = false; gentle = false; handT = -1e9; s.boom = null; s.hold = null; s.holdA = 0; s.free = false; s.pitched = false; s.arrived = null; s.cruise = false; s.seenTop = -9; s.stay = false;
  gravity(s.pos, s.g); airNow(); s.v = len(vel);
  camAx = s.ax.map(a => a.slice()); camYaw = 0; trailLive = 0; s.stood = false; washHere();
  if (LINKED && !placing && !loading) {               // (put AGAIN, the first hold over: the page has begun again and its link's placing is run again — or a link's files have come after the hold's limit. The picture is held again, dark at once, until the ground there is built: see `placing`)
    placing = true; placeTicks = 0; placeFrom = -1; placeMore = false;
    veilOn = true; veilEl.style.transitionDuration = "0s"; veilEl.style.opacity = "1"; veilEl.style.pointerEvents = "auto";
  }
  if (placing) { placed = true; placedFor = 0; dialAt = -1; }   // (a link's page: the ship has been put — see `placing`. The readout is read whole at the next frame, so that it knows where the ship is before the veil lifts)
}
// ?eclipse=moon: once the Moon's real ground is in, the ship is stood on the Moon where the Earth is low over the horizon — on the most level ground there is round that ring of places — its nose to the Earth: to watch the sun go behind the Earth, and the ground, the ship and the Earth's edge turn red. (It stands there as long as it is left.)
// ?transit=mercury, ?eclipse=venus: the ship is stood on the ground — or set down on the sea — where the planet's
// shadow will pass straight over, level, its nose to where the sun will then be, EVENT_UP high: at the next time the
// planet is in line with the sun and the Earth (or one of the five after it: the first with a clear view of the sun),
// and of the two such places the evening one, so that the day is seen to fail. The Earth turns fast — the sun crosses
// a quarter of the sky in the time Venus takes over it — so the clock is set a little short of that with the sun
// still high, out of sight over the nose: the day dims, and the sun comes down into view with Mercury a dark disc
// on its face (a quarter of its light gone), or wholly hidden by Venus, twice its width — a black disc with the
// corona round it — and sets so.
// ?eclipse=mars: the ship is put before Mars, on the side the sun and the Earth are but a little to one side of the
// line to them (out of the Earth's shadow itself), six of its radii off and at rest beside it, a little short of the
// time Mars goes into the Earth's shadow: to watch it darken and turn red.
// A PAGE OPENED BY A LINK BEGINS AGAIN WHERE THE LINK PUT IT. A link's placing says so as it is about to put the
// ship (keepLink): from then on, whenever the page begins again (the ship destroyed, before the visitor or while
// the page was hidden) the same placing is run again after the page's own beginning, and the ship is where the link
// put it, standing or flying as the link left it. (Some of them always did so for themselves: ?at=moon, ?at=sun,
// the other planets, Mars's moons, a volcano.) A place's hour is found again as it was found the first time: the
// clock is put on to when the sun next stands so over it. A TIMED SIGHT (an eclipse, a transit) is seen again from
// its start and from the same place: the clock is put on by whole rounds of what times it (the Moon's month; the
// planet's round against the Earth) to its next coming, and the Earth is turned back by as much as it turns in
// that time, so that the sun, the Moon and the ground stand as they did when the link first put the ship there.
// The clock is never put back. And should the place itself destroy the ship, again and again within moments of its
// being put there and with no control touched, the page begins the next time as a plain page does, and not there
// for ever.
let sightLate = 0, linkPutAt = -1e9, linkPutReal = 0, linkQuick = 0, restartN = 0, linkSeen = -1;   // how much later than its first time a timed sight now is (seconds); when the page last began again at its link's place (its clock, and the visitor's), and how many times running the ship was then destroyed within moments, untouched
const linkKept = new Set();
// Every link's beginning-again asks linkLoops() first (is the place destroying the ship? counted once for each time
// the page begins again, however many of a page's links ask) and says linkPut() when it has put the ship: from then
// the readouts take the world it was put at as the one it is in, so that being put there is not "entering" it.
const linkLoops = () => { if (linkSeen !== restartN) { linkSeen = restartN; linkQuick = s.t - linkPutAt < 20 && woke < linkPutReal ? linkQuick + 1 : 0; } return linkQuick >= 2; };
const linkPut = () => { linkPutAt = s.t; linkPutReal = performance.now(); sphere = sphereOf(s.pos) || planet; grav0 = sphere; };
function keepLink(go, round){
  if (linkKept.has(go)) return;
  linkKept.add(go);
  const t0 = s.t, e0 = earthAt, was = onReset;
  onReset = () => {
    if (was) was();
    if (linkLoops()) return;                        // (the place is destroying it: the plain beginning this time)
    if (round) { sightLate = Math.max(0, Math.ceil((s.t - t0) / round)) * round; s.t = t0 + sightLate; earthAt = e0 - EARTH_W * sightLate; setMoon(s.t); }
    go(); linkPut();
  };
}
if (WATCH2) { const go = () => {
  const b = PLANETS.find(p => p.name === WATCH2);
  if (!real || (typeof loading !== "undefined" && loading) || !b) return setTimeout(go, 100);
  keepLink(go, 6.283185307 / Math.abs(b.rate));
  if (WATCH2 === "mars") {
    const mid = b.lineUp(s.t + 120); s.t = mid - 95; setMoon(s.t);
    const toE = norm(sub(planet.pos, b.pos)), side = norm(cross(b.north, toE)), from = norm(add(toE.map(v => v * 0.9), side, 0.44)), at = add(b.pos, from, 6 * b.R);
    put(at, b.vel.slice(), from.map(v => -v), b.north); lock(b);
    return;
  }
  const EVENT_UP = 0.38, high0 = Math.sin(EVENT_UP), round = 6.283185307 / Math.abs(b.rate);
  const under = t => { setMoon(t); const d = norm(sub(b.pos, sun.pos)), q = dot(b.pos, d), in2 = q * q - dot(b.pos, b.pos) + PLANET_R * PLANET_R; return in2 < 0 ? null : add(b.pos, d, -q - Math.sqrt(in2)); };   // where its shadow's axis meets the Earth at a time, if it does (the worlds are set to that time: and to the time chosen, below)
  let best = null; const now = s.t;
  if (go.kept) { let j = 0; while (j < 14 && shadeOwner(go.kept.mid + sightLate, false) !== b) { j++; sightLate += round; earthAt -= EARTH_W * round; }   // (seen again after a restart: the same line-up come round again, from the same place; a coming that meets a pass of the Moon's shadow is let go by, and the Earth turned back for the one after)
    if (j < 14) best = { shut: 0, when: go.kept.when + sightLate, place: go.kept.place, ahead: go.kept.ahead, mid: go.kept.mid + sightLate }; }
  for (let k = 0; k < 14 && !(best && best.shut < 0.035); k++) for (const side of [-1, 1]) {
    const mid = b.lineUp(now + 120) + k * round; let near = 0, far = 0;
    if (shadeOwner(mid, false) !== b) continue;       // (a line-up that meets a pass of the Moon's shadow goes without its own: not that one — see shadeOwner)
    for (let m = 1; m < 300 && under(mid + side * m); m++) far = m;   // how long from the middle its axis is on the Earth at all
    for (let i = 0; i < 24; i++) { const m = (near + far) / 2, at = under(mid + side * m); if (at && dot(norm(at), norm(sub(sun.pos, at))) > high0) near = m; else far = m; }
    const when = mid + side * near, hit = under(when); if (!hit) continue;
    const up = norm(hit), toSun = norm(sub(sun.pos, hit)), flat = norm(add(toSun, up, -dot(toSun, up))), across = cross(up, flat), g = groundR(planet, up), place = into(planet, up);
    let shut = g > PLANET_R + 0.01 ? 0.03 : 0;
    for (const yaw of [-0.14, 0, 0.14]) for (let d = 0.4; d < 60; d *= 1.5) {
      const way = norm(add(flat, across, yaw)), to = norm(add(up.map(v => v * Math.cos(d / PLANET_R)), way, Math.sin(d / PLANET_R))), line = norm(sub(to.map(v => v * groundR(planet, to)), up.map(v => v * (g + 0.15))));
      shut = Math.max(shut, dot(line, up) + (g > PLANET_R + 0.01 ? 0.03 : 0));
    }
    const ahead = into(planet, flat); setMoon(when - 12);
    const was = outof(planet, place), morning = dot(was, norm(sub(sun.pos, was.map(v => v * PLANET_R)))) < high0;   // (was the sun lower there a little earlier? then it is morning there)
    if (!best || shut + (morning ? 1 : 0) < best.shut) best = { shut: shut + (morning ? 1 : 0), when, place, ahead, mid };
  }
  if (!best) { setMoon(now); return; }
  if (!go.kept) go.kept = { when: best.when, place: best.place, ahead: best.ahead, mid: best.mid };
  s.t = best.when - (WATCH2 === "venus" ? 40 : 16); setMoon(s.t);
  const up = outof(planet, best.place), nose = outof(planet, best.ahead), at = up.map(v => v * (groundR(planet, up) + REST));
  put(at, [0, 0, 0], nose, up); s.stay = true;
}; go(); }
if (WATCH === "moon") { const go = () => {
  if (!real || (typeof loading !== "undefined" && loading)) return setTimeout(go, 100);
  keepLink(go, 6.283185307 / MOON_W);
  const e = norm(moon.pos).map(v => -v), t = norm(cross(e, MOON_N)), q = cross(e, t), high = u => groundR(moon, norm(u)), was = u => { const p = into(moon, norm(u)); return groundR(moon, norm(u)) + terra.moon.height(p[0], p[1], -p[2]) * (MOON_WAS - MOON_TALL) * MOON_R / 1737400; }; let up = t, least = 1e9;   // (was: the ground with its measured part as tall as it stood at MOON_WAS, by which the smoothest place is chosen: the same place whatever MOON_TALL is, so the eclipse is watched from where it always was)
  for (let k = 0; k < 48; k++) { const a = k * 0.1309, u = norm(add(add(t.map(v => v * Math.cos(a)), q, Math.sin(a)), e, 0.25)), g = was(u), rough = Math.abs(was(add(u, t, 0.03)) - g) + Math.abs(was(add(u, q, 0.03)) - g) + Math.abs(was(add(u, e, 0.03)) - g) + Math.abs(was(add(u, e, -0.03)) - g); if (rough < least) { least = rough; up = u; } }
  const at = add(moon.pos, up, high(up) + REST); put(at, add(moon.vel, cross(moon.spin, sub(at, moon.pos)), 1), norm(add(e, up, -dot(e, up))), up); s.stay = true;   // (stood there to watch: left standing till a control is touched — the Moon flies low as the Earth does now, and a ship left standing on such a world is otherwise taken up again)
}; go(); }
// ?eclipse=sun: the ship is carried along with the Moon's shadow. The flight's cruise (where the page has it) flies
// level at one speed through the air, and the air turns with the Earth: the ship is aimed for that. At the middle of
// the eclipse it is to be where the shadow's spot is, going the spot's way; from there its flight is followed back
// to now, and it is put where that says, going as that says.
// Left alone it is then in the full shadow for some 28 seconds: it sets out before its dawn, meets a sun already
// bitten as it rises, and comes out toward its dusk. (First the Moon's Earthward ground is built, which otherwise
// waits its turn behind all the Earth's that such a flight comes to — and the Moon is the black disc before the sun.)
//
// ?eclipse=corona: the ship is stood on the ground — or set down on the sea — in the middle of the shadow's path, level,
// its nose to the sun, at a place where the sun will be CORONA_UP high as the shadow's axis crosses it: low enough
// to be in the picture from a ship standing level. There, 18 seconds on, the Moon comes over the sun, the day goes
// to twilight, and for two seconds the sun is a black disc with its corona round it. (Two seconds is all a place on
// the ground gets, anywhere: the long darkness is the flight's, ?eclipse=sun.) Such a place may have a mountain
// before the sun: so the places of this eclipse and of the seven after it are looked at, the morning one and the
// evening one of each, and the first with a clear view is taken — the game's clock is set on to that eclipse, which
// is as real as the first; the Earth has only turned to another face under it.
const CORONA_UP = 0.25;
if (WATCH === "sun" || WATCH === "corona") { const go = () => {
  if (!real || (typeof loading !== "undefined" && loading)) return setTimeout(go, 100);
  keepLink(go, 6.283185307 / MOON_W);
  // (Nothing of the moon is built for this: in the Earth's sky it is its whole coarse ball, as on every page — see
  // buildCoarse and tendLand — and what an eclipse of the sun shows of it is its night side, a black disc.)
  if (WATCH === "corona") {
    const round = 6.283185307 / MOON_W, noon = (1.570796 - MOON_AT) / MOON_W + sightLate, high0 = Math.sin(CORONA_UP);   // (sightLate: seen again after a restart, it is the eclipse then coming)
    const under = t => { setMoon(t); const d = norm(sub(moon.pos, sun.pos)), b = dot(moon.pos, d); return add(moon.pos, d, -b - Math.sqrt(b * b - dot(moon.pos, moon.pos) + PLANET_R * PLANET_R)); };   // where the shadow's axis meets the Earth at a time (the worlds are set to that time: and to the time chosen, below)
    let best = null;
    for (let k = 0; k < 8 && !(best && best.shut < 0.035); k++) for (const side of [-1, 1]) {   // this eclipse and the seven after it, each in its morning and its evening: the first with a clear view of the sun
      let near = 12, far = 15.5;                       // how long from the middle of the eclipse the axis is where the sun stands that high: found by halving
      for (let i = 0; i < 24; i++) { const m = (near + far) / 2, at = under(noon + k * round + side * m); if (dot(norm(at), norm(sub(sun.pos, at))) > high0) near = m; else far = m; }
      const when = noon + k * round + side * near, hit = under(when), up = norm(hit), toSun = norm(sub(sun.pos, hit)), flat = norm(add(toSun, up, -dot(toSun, up))), across = cross(up, flat), g = groundR(planet, up);
      let shut = g > PLANET_R + 0.01 ? 0.03 : 0;       // how high the ground stands before the sun, seen from there (and a little against land, for its trees)
      for (const yaw of [-0.14, 0, 0.14]) for (let d = 0.4; d < 60; d *= 1.5) {
        const way = norm(add(flat, across, yaw)), to = norm(add(up.map(v => v * Math.cos(d / PLANET_R)), way, Math.sin(d / PLANET_R))), line = norm(sub(to.map(v => v * groundR(planet, to)), up.map(v => v * (g + 0.15))));
        shut = Math.max(shut, dot(line, up) + (g > PLANET_R + 0.01 ? 0.03 : 0));
      }
      if (!best || shut < best.shut) best = { shut, when, place: into(planet, up), ahead: into(planet, flat) };   // (the place, and the way to the sun from it, as the turning Earth has them then)
    }
    s.t = best.when - 18; setMoon(s.t);                // the clock is set 18 seconds short of the shadow's coming there, as the sun rises or before it sets…
    const up = outof(planet, best.place), nose = outof(planet, best.ahead), at = up.map(v => v * (groundR(planet, up) + REST));   // (…and that place is here now)
    put(at, [0, 0, 0], nose, up); s.stay = true;      // (at rest in the air there, which is at rest on the ground. stay: it is not to be taken and flown on for being left alone, as a ship left in the air is)
    return;
  }
  const H = 3, V = 4.7, mid = (1.570796 - MOON_AT) / MOON_W + sightLate, r = PLANET_R + H;
  const spot = t => {                                 // where the shadow's axis meets that height at a time
    const a = MOON_AT + MOON_W * t, m = add(MOON_E1.map(x => x * moon.far * Math.cos(a)), MOON_E2, moon.far * Math.sin(a)), d = norm(sub(m, sun.pos)), b = dot(m, d);
    return add(m, d, -b - Math.sqrt(b * b - dot(m, m) + r * r));
  };
  // (Measured, such a flight keeps to one great circle in the system's fixed axes, the air's turning only speeding
  // or slowing it along that and setting its nose a little across it. The spot keeps to a great circle too, the one
  // the Moon's orbit cuts in the Earth: so the ship is put on that one, to be at its middle when the spot is.)
  const u = norm(spot(mid)), ahead = sub(spot(mid + 0.05), spot(mid)), v = norm(add(ahead, u, -dot(ahead, u))), n = cross(u, v);
  const flown = t => {                                // where such a flight is at a time, and its velocity through the air there: followed from the middle of the eclipse, back or on
    let phi = 0, at, way, wind, fast;
    for (let k = Math.round(Math.abs(t - mid) / 0.02), h = t < mid ? -0.02 : 0.02; ; k--) {
      at = add(u.map(x => x * r * Math.cos(phi)), v, r * Math.sin(phi)); way = add(u.map(x => -x * Math.sin(phi)), v, Math.cos(phi)); wind = windAt(at);
      fast = dot(wind, way) + Math.sqrt(Math.max(V * V - dot(wind, n) * dot(wind, n), 0));   // its speed along the circle: its own, less what goes to holding against the air's drift across it, and the air's own along it
      if (k <= 0) break;
      phi += fast / r * h;
    }
    return [at, add(way.map(x => x * fast), wind, -1)];
  };
  const [at, vel] = flown(s.t);
  put(at, vel, norm(vel), norm(at));
  if (typeof setCruise !== "function") return;
  setCruise(true, { height: H, speed: V });
  const trim = setInterval(() => {                    // (ground that rises under it slows it: its speed is trimmed to keep it to its place on that flight)
    if (s.mode !== "cruise" || s.t > mid + 16) return clearInterval(trim);
    const [due, going] = flown(s.t);
    setCruise(true, { height: H, speed: clamp(V + 0.5 * dot(sub(due, s.pos), norm(going)), 3.6, 6) });
  }, 300);
}; go(); }
// The rest of the page's own files come after it has begun, so that nothing waits on them (and a page that does not
// fly never asks for them): the sun's look now, the worlds' real ground once the first frame is drawn.
const fetchScript = src => new Promise((done, fail) => { const el = document.createElement("script"); el.src = src; el.async = true; el.onload = done; el.onerror = fail; document.head.appendChild(el); });
fetchScript(SCRIPT_DIR + "drive.js").then(() => setTimeout(driveInit, 0)).catch(() => {});   // (what is seen of the autopilot's deep-space drive: small)
fetchScript(SCRIPT_DIR + "heat.js").then(() => setTimeout(heatInit, 0)).catch(() => {});   // (what the sun's heat does to the ship: small, and wanted only near the sun)
fetchScript(SCRIPT_DIR + "planets.js").then(() => setTimeout(adoptPlanets, 0)).catch(() => {});   // (the other planets: what they are, and their look from far off — a small file; their real ground is sent for only when one of them is locked on to or come to)
fetchScript(SCRIPT_DIR + "sun.js").then(() => setTimeout(sunInit, 0)).catch(() => {});   // (its shaders and its texture are made as it arrives — some 40 ms, once — not in the middle of a frame)
// The Earth's and the Moon's real ground, from /terrain.js and /terrain/*.bin. Data: NOAA NCEI ETOPO 2022 (CC0); NASA MODIS land cover and
// greenness via GIBS (CC0); NASA Scientific Visualization Studio CGI Moon Kit, from LRO LOLA and LROC (public domain). terrain.js gives the full credits.
function realWorlds(){
  if (real === 2) return;                             // (too late: the page has begun over the stand-in, and stays on it)
  const T = window.terrain, pic = (unit, g) => {
    const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, g.w, g.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, g.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
  };
  pic(5, T.earth.grids.rgba); pic(6, T.moon.grids.rgba);   // (units 5 and 6 are theirs for good: nothing else binds there)
  terra = T; real = 1;
}
fetchScript(SCRIPT_DIR + "terrain.js").then(() => window.terrain.load()).then(realWorlds).catch(() => { real = 2; });   // (asked for at once: the page does not begin until it has come — see stillLoading)
// …and with it /airless.js, the Moon's small craters (see tendMoon). It is asked for now, not after the first frame,
// so that it is in before the page begins: what it adds to the Moon must never arrive under a ship already
// standing there. It is small, and nothing waits on it: if it has not come by the time the page begins, or does not
// come at all, the Moon is as it was without it, for this visit.
fetchScript(SCRIPT_DIR + "airless.js").catch(() => {});
requestAnimationFrame(() => requestAnimationFrame(() => {
  // …and the lights of the sky: the aurora, and the real stars (which fetch their own data; until that is in, and
  // wherever the page has no star map, the sky draws its own).
  // (The star map is asked for only where the page says it has one — its canvas marked data-stars: a page without
  // the files is not made to look for them.)
  if (sky.cv.hasAttribute("data-stars"))
    fetchScript(SCRIPT_DIR + "stars.js").then(() => setTimeout(() => { starsInit(); if (starsOk) window.starsFx.load(); }, 0)).catch(() => {});
  fetchScript(SCRIPT_DIR + "aurora.js").then(() => setTimeout(auroraInit, 0)).catch(() => {});
  fetchScript(SCRIPT_DIR + "earth-fx.js").then(() => setTimeout(earthFxInit, 0)).catch(() => {});   // what moves in its air (see earthFxInit)
  fetchScript(SCRIPT_DIR + "earth-life.js").catch(() => {});       // the Earth's life: what its ground's shaders are given (see drawPlanet)
}));
sky.sea = SEA; sky.radius = PLANET_R;
// (the last few are for tests: the worlds, the ground under a place, and putting the ship somewhere)
sky.pilot = { step, draw, drawWorld, behind, meadow: (r, q) => meadowAt(r === null ? null : q || into(planet, s.pos), r), awayFor: sec => { owed += sec; }, pageSeen, comeBack, loading: () => loading, placing: () => placing, loadedAt: () => loadedAt, used, cruise: (on, ask) => setCruise(on, ask), view: v => { if (v) setView(v); return cruiseView; }, moonAir: (a, w) => { MOON_AIR = a; MOON_WARM = w; }, moonCraters: on => { if (moonClose) moonProg = on ? moonClose : moonPlain; return !!moonClose; }, landShadows: on => { landShadows = on ? 1 : 0; return landShadows; }, moonNow: () => { tendMoon(0, true); return !!moon.fx; }, fine: () => ({ R: fineR.slice(), drawn: fineSeen.map(a => a.length), built: fineTiles.map(m => m.size), ms: fineMs }), sky: { pole: POLE, ecliptic: ECLIPTIC, moonNorth: MOON_N, starP, auroraP, seen: () => [cam.starFx, starP.show, auroraSeen, cam.behind] }, state: s, planet, moon, sun, groundR, gravity, reset, put, lock, engage, standoff, worldAt, onScreen, pieces, moonLand, marks: { mark, hail, chips, dial, cue, way, back }, asked: () => [want.slice(), turn.slice()], CRASH, AWAY, limits: { land: CRASH.land, sea: CRASH.sea, wing: WING_V }, sunTo: d => { const l = Math.hypot(d[0], d[1], d[2]); for (let i = 0; i < 3; i++) { SUN_DIR[i] = d[i] / l; sun.pos[i] = SUN_DIR[i] * sun.far; SUN_G[i] = sun.pos[i] * sun.mu / (sun.far * sun.far * sun.far); } }, ready: () => real, toGlobe: (x, z, out) => onGlobe(planet, x, SEA, z, out || [0, 0, 0]), features: { craters, rilles, rockIn }, sphereOf, REST, reach: { moon: MOON_REACH, moonHold: MOON_HOLD, planetHold: PLANET_HOLD, sunHold: SUN_HOLD }, into, outof, hailed: () => hailing, look: (a, tilt, far) => { camSide = a || 0; camTilt = tilt || 0; camFar = far || 1; }, hold: on => { const b = refOf(camPos); camHeld = on ? { b, at: into(b, sub(camPos, b.pos)) } : null; return !!camHeld; }, bank: () => bankNow(), route: { at: (phi, out) => { const q = outof(planet, routeAt(phi, out)); out[0] = q[0]; out[1] = q[1]; out[2] = q[2]; return out; }, sun: SUN_DIR, get ring(){ return [outof(planet, routeAt(0, [0, 0, 0])), outof(planet, routeAt(1.5707963, [0, 0, 0]))].map(v => norm(sub(v, POLE.map(x => x * dot(v, POLE))))); }, station: STATION, pole: POLE, lat: LAT, day: DAY, pace: PACE }, toEarth: v => into(planet, v), fromEarth: v => outof(planet, v), windAt, cam: () => ({ pos: camPos, view: camView, near: nearPlane, far: farPlane }) };
// With ?at=moon in the page's address the ship begins in a low orbit round the Moon, 1.2 over its datum, from pole
// to pole along the line of early morning (or late evening, whichever the Earth's side has): over ground on which
// the sun stands twelve degrees up at the most, so every rim and stone throws a shadow. (Half of each round, some
// twenty seconds, is over the night side.) It begins there again after it is destroyed.
if (/[?&]at=moon\b/.test(location.search)) {
  const atMoon = () => {
    const sd = norm(sub(sun.pos, moon.pos)), k = norm(cross(MOON_N, sd)), side = dot(k, sub(planet.pos, moon.pos)) > 0 ? 0.978 : -0.978, u0 = norm(add(k.map(v => v * side), sd, 0.208));
    const r = moon.R + 1.2, up = norm(add(u0.map(v => v * 0.259), MOON_N, -0.966)), fwd = norm(add(u0.map(v => v * 0.966), MOON_N, 0.259));   // (from 75 degrees south, northward: the lit half of the round is all before it)
    put(add(moon.pos, up, r), add(moon.vel, fwd, Math.sqrt(moon.mu / r)), fwd, up);
    setCruise(true);                                   // (the Moon flies low as the Earth does: 1.2 up is in its flight air, where a ship left alone slows and settles — so it begins in cruise, which keeps to the morning line for as long as it is left)
  }, was = onReset;
  onReset = () => { if (was) was(); if (linkLoops()) return; atMoon(); linkPut(); };
  atMoon();
}
// With ?at=coast in the page's address (or another of the places /earth-fx.js knows: it lists them) the ship begins
// somewhere that file has a thing to show, at an hour that shows it — the Earth is turned to that hour — cruising
// toward it, or (for a storm) stood on the ground before it.
{ const q = new URLSearchParams(location.search), at = q.get("at");
  if (at && at !== "sun") { const go = () => {
    if (loading || fxOk === null) return void setTimeout(go, 150);
    let v = null; try { v = fxOk && window.earthFx.start(at, into(planet, norm(sun.pos)), q.get(at)); } catch (e) {}
    if (!v) return;
    keepLink(go, 0);
    if (v.turn) { earthAt += v.turn; setMoon(s.t); }
    if (v.stand) {                                   // (stood on the ground there — or set down on the sea — at rest, its nose where it is told: and left there until a control is touched)
      const up = norm(outof(planet, v.pos)); put(up.map(x => x * (groundR(planet, up) + REST)), [0, 0, 0], outof(planet, v.nose), up); s.stay = true;
    } else { put(outof(planet, v.pos), outof(planet, v.nose).map(x => x * v.speed)); setCruise(true, v.cruise); }
  }; go(); } }
// With ?at=sun in the page's address the ship begins in a low orbit round the sun, not over the Earth, and begins
// there again after it is destroyed: for trying what the sun's heat does (see /heat.js) without the flight out.
if (/[?&]at=sun\b/.test(location.search)) {
  const atSun = () => { const d = norm(sub(planet.pos, sun.pos)), t = norm(cross(d, POLE)), r = sun.R + 25; put(add(sun.pos, d, r), t.map(v => v * Math.sqrt(sun.mu / r)), t, d); }, was = onReset;
  onReset = () => { if (was) was(); if (linkLoops()) return; atSun(); linkPut(); };
  atSun();
}
// ?at=mercury, ?at=venus, ?at=mars: the same at one of the other planets, once /planets.js has brought them (see
// adoptPlanets) — in the orbit the autopilot would have left it in, over the planet's day side; and its real ground
// is sent for at once.
// …and ?at=jezero, ?at=gale: on Mars, standing beside the rover that is there (see /planets-rovers.js), in its
// daylight (the sun 32 degrees up), facing it — once Mars's heights have come.
const AT_ROVER = (/[?&]at=(jezero|gale)\b/.exec(location.search) || [])[1];
// …and ?at=olympus, ?at=rachmaninoff, ?at=messenger: standing at a named place of one of the other planets, what it is
// named for ahead, the sun as high and on the side that shows it best (see /planets-ground.js: PLACES, which says
// where) — once that planet's heights have come.
const AT_PLACE = (/[?&]at=(olympus|rachmaninoff|messenger)\b/.exec(location.search) || [])[1], PLACE_ON = { olympus: "mars", rachmaninoff: "mercury", messenger: "mercury" };   // (which world each is on: known here, before that world's files have come)
const AT_PLANET = AT_ROVER ? "mars" : AT_PLACE ? PLACE_ON[AT_PLACE] : (/[?&]at=(mercury|venus|mars|phobos|deimos)\b/.exec(location.search) || [])[1];
function atPlace(b, tries){
  const v = b.place(AT_PLACE);
  if (v === undefined) { if ((tries || 0) < 400) setTimeout(() => atPlace(b, (tries || 0) + 1), 50); else placeMore = false; return; }   // (its heights have not come yet)
  placeMore = false;
  if (!v) return;
  b.solid = true;                                      // (as atVent: its real ground from now)
  const turn = len(b.spin), step = 2 * Math.PI / turn / 170, days = turn / Math.max(Math.abs(turn - b.rate), 1e-9);   // (days: how many of its turns one day of its sun takes — three, on Mercury)
  let best = s.t, most = -9;                           // the sun as high over it as the place asks, climbing or sinking as it asks: the nearest such time ahead, within one day of its sun
  for (let k = 0, was = -2; k < 180 * (days > 1.2 ? Math.min(days, 4) : 1); k++) { const t = s.t + k * step; b.move(t); const up = dot(norm(outof(b, v.at)), norm(sub(sun.pos, b.pos))), good = -Math.abs(up - v.sun) - ((up - was) * v.rise < 0 ? 0.5 : 0); was = up; if (k && good > most) { most = good; best = t; } }
  s.t = best; setMoon(s.t);
  const from = norm(outof(b, v.at)), to = outof(b, v.to), rel = from.map(x => x * (groundR(b, from) + REST + 0.002)), way = norm(sub(to, from.map(x => x * dot(to, from))));
  put(add(b.pos, rel, 1), add(b.vel, cross(b.spin, rel), 1), way, from); s.stay = true;   // (standing, facing it: left there till a control is touched)
}
function atRover(b, tries){
  if (!b.rover || !b.terra) { if ((tries || 0) < 400) setTimeout(() => atRover(b, (tries || 0) + 1), 50); else placeMore = false; return; }   // (its file, or its heights, have not come yet)
  const v = b.rover(AT_ROVER);
  placeMore = false;
  if (!v) return;
  b.solid = true;                                      // (as atVent: its real ground from now)
  const want = Math.sin(32 * Math.PI / 180);
  let best = s.t, most = -9;                           // the sun that high over it, and climbing: the nearest such time ahead, within one of its days
  for (let k = 0, was = -2; k < 180; k++) { const t = s.t + k * 2; b.move(t); const up = dot(norm(outof(b, v.at)), norm(sub(sun.pos, b.pos))), good = -Math.abs(up - want) - (up < was ? 0.5 : 0); was = up; if (k && good > most) { most = good; best = t; } }
  s.t = best; setMoon(s.t);
  const up = norm(outof(b, v.at)), toS = norm(sub(sun.pos, b.pos)), sunward = norm(add(toS, up, -dot(toS, up))), side = cross(up, sunward), rr = groundR(b, up);
  // A little way off it, round from the side the sun is on (so that it is seen lit, its shadow falling across the
  // view). Of such places — as far off as that, a little nearer or further; every 15 degrees round, but not from
  // behind it against the sun — the one whose own ground is most nearly level under the ship (a ship stood on a slope
  // leans by that slope), that is most nearly level with the rover, from which no ground stands between the camera
  // and the rover's mast, and from which the camera does not look steeply down on it. Where the ground round a rover
  // is so broken that no place passes all of that, the most nearly level with the rover of six places a third of a
  // unit off, as it was before these tests: the rover seen comes before a level ship.
  let from = up, off = sunward, least = 9;
  const foot = up.map(x => x * rr), mast = up.map(x => x * (rr + 0.06));
  for (const D of [0.33, 0.40, 0.27, 0.48]) for (let k = -9; k <= 9; k++) {
    const a = k * 0.2618, d = add(sunward.map(x => x * Math.cos(a)), side, Math.sin(a)), f = norm(add(foot, d, D)), g = groundR(b, f), e = cross(f, d), h = 0.03 / b.R;
    const steep = Math.hypot(groundR(b, norm(add(f, d, h))) - g, groundR(b, norm(add(f, d, -h))) - g, groundR(b, norm(add(f, e, h))) - g, groundR(b, norm(add(f, e, -h))) - g) / 0.0424;
    const nose = norm(sub(foot, f.map(x => x * dot(foot, f))));
    let eye = add(add(f.map(x => x * (g + REST)), nose, -0.75), f, CAM_UP), hid = 9; { const ge = groundR(b, norm(eye)); if (len(eye) < ge + 0.02) eye = norm(eye).map(x => x * (ge + 0.02)); }
    for (let k = 1; k < 40; k++) { const q = add(eye.map(x => x * (1 - k / 40)), mast, k / 40); hid = Math.min(hid, len(q) - groundR(b, norm(q))); }
    const to = sub(mast, eye), down = -dot(to, norm(eye)) / len(to);   // (the sine of how far under the camera's own level the rover is)
    if (steep > 0.12 || hid < 0.012 || down > 0.34) continue;
    const fault = steep + 0.5 * Math.abs(g - rr) + 0.004 * Math.abs(a) + 0.1 * Math.abs(D - 0.33);
    if (fault < least) { least = fault; from = f; off = d; }
  }
  if (least === 9) for (const a of [0.96, -0.96, 0.44, -0.44, 1.57, -1.57]) { const d = add(sunward.map(x => x * Math.cos(a)), side, Math.sin(a)), f = norm(add(foot, d, 0.33)), tall = Math.abs(groundR(b, f) - rr) + 0.004 * Math.abs(a); if (tall < least) { least = tall; from = f; off = d; } }
  const rel = from.map(x => x * (groundR(b, from) + REST + 0.002)), there = add(up.map(x => x * rr), cross(up, off), 0.07), way = norm(sub(there, from.map(x => x * dot(there, from))));   // (its nose a little to one side of it: the ship is not between the camera and its tracks)
  put(add(b.pos, rel, 1), add(b.vel, cross(b.spin, rel), 1), way, from); s.stay = true;   // (standing, facing it: left there till a control is touched)
}
// …and with &volcano=maat (sif, idunn; or one that sleeps: ozza, sapas, gula, theia, rhea…) beside ?at=venus: low
// beside that volcano, in its daylight (the clock is put on to when the sun is well up there), standing beside it
// with its summit and its plume ahead — once the planet's heights have come to say where its summit is.
const VENT_ASK = /[?&]volcano=([a-z]+?)(-night)?(?![a-z-])/.exec(location.search) || [], AT_VENT = VENT_ASK[1], AT_VENT_SUN = VENT_ASK[2] ? -0.60 : 0.80;   // (volcano=maat-night: by night there — the sun well down, where the plain name opens with the sun well up)
function atVent(b, tries){
  const v = b.vent(AT_VENT);
  if (v === undefined) { if ((tries || 0) < 400) setTimeout(() => atVent(b, (tries || 0) + 1), 50); else placeMore = false; return; }   // (its heights have not come yet)
  placeMore = false;
  if (!v) return;
  b.solid = true;                                      // (its heights are there, and the ship is about to be put over them: its real ground from now — see tendPlanets, which would not make it so under a ship already this low)
  let best = s.t, most = -9;                           // the sun well up over it: the nearest such time ahead, within one of its days
  for (let k = 0; k < 140; k++) { const t = s.t + k * 20; b.move(t); const up = dot(norm(outof(b, v.at)), norm(sub(sun.pos, b.pos))), good = -Math.abs(up - AT_VENT_SUN); if (good > most) { most = good; best = t; } if (Math.abs(up - AT_VENT_SUN) < 0.06) break; }
  s.t = best; setMoon(s.t);
  const up = norm(outof(b, v.at)), wind = norm(outof(b, v.wind)), side = v.from ? norm(outof(b, v.from)) : cross(up, wind);   // (v.from: the side its lava runs down, where it has any; v.off: how far off to stand, where the ground file says)
  const from = norm(add(add(up.map(x => x * (b.R + v.h)), side, v.off || 2.6 + 1.1 * v.h), wind, v.from ? 0 : -0.5));   // (across the wind from its summit and a little upwind: far enough off, the taller it is, that the summit and the foot of its plume are in the picture)
  const rel = from.map(x => x * (groundR(b, from) + REST + 0.002)), top = up.map(x => x * (b.R + v.h)), way = norm(sub(top, from.map(x => x * dot(top, from))));
  put(add(b.pos, rel, 1), add(b.vel, cross(b.spin, rel), 1), way, from); s.stay = true;   // (standing, facing the summit: left there till a control is touched)
}
function atPlanet(again){
  const b = PLANETS.find(w => w.name === AT_PLANET);
  if (!b) { const m = PLANETS.find(w => w.name === "mars"); if (m && /phobos|deimos/.test(AT_PLANET)) m.wake(); return; }   // (one of Mars's moons: sent for with Mars's data — see tendPlanets)
  if (b.of) {                                        // (a moon: at rest at its station, when it is over its planet's noon — the ship beyond it, a little behind it on its track and north, looking back past it at the planet)
    for (let k = 0; k < 900; k++) { const t = s.t + k * 0.5; b.move(t); if (dot(norm(sub(b.pos, b.of.pos)), norm(sub(sun.pos, b.of.pos))) > 0.92) { s.t = t; break; } }
    setMoon(s.t);
    const out = norm(sub(b.pos, b.of.pos)), back = norm(sub(b.of.vel, b.vel)), n = norm(b.spin).map(v => -v), d = norm(add(add(out, back, 0.5), n, 0.3)), r = standoff(b), side = norm(cross(n, d));
    put(add(b.pos, d, r), b.vel.slice(), norm(add(add(d.map(v => -v), n, -0.24), side, 0.20)), n);
    if (!again) { const was = onReset; onReset = () => { if (was) was(); if (linkLoops()) return; atPlanet(true); linkPut(); }; }
    return;
  }
  // (over its afternoon, the sun a quarter of the way up, going round against the planet's turning — toward its noon
  // and on over its morning: so that the way ahead is in the light, and a cruise begun from here has the whole day
  // before it, for as long as may be)
  const n = norm(b.spin), toS = norm(sub(sun.pos, b.pos)), noon = norm(add(toS, n, -dot(toS, n))), e = cross(n, noon), A = b.dawn || 1.15, d = add(noon.map(v => v * Math.cos(A)), e, Math.sin(A)), r = standoff(b);
  const t = add(noon.map(v => v * Math.sin(A)), e, -Math.cos(A));
  put(add(b.pos, d, r), add(b.vel, t, Math.sqrt(b.mu / r)), t, d);
  if (b.wake) b.wake();
  if (placing && ((AT_VENT && b.vent) || (AT_ROVER && !again) || (AT_PLACE && b.place))) placeMore = true;   // (the page's picture waits for that — see `placing`)
  if (AT_VENT && b.vent) atVent(b);                   // (…and again whenever the page begins again: it was taken once only, and anything that put the ship elsewhere afterwards undid it)
  if (AT_ROVER) atRover(b);                           // (…and so with a rover: beside it again whenever the page begins again)
  if (AT_PLACE && b.place) atPlace(b);                // (as atVent: again whenever the page begins again)
  if (!again) { const was = onReset; onReset = () => { if (was) was(); if (linkLoops()) return; atPlanet(true); linkPut(); }; }
}
// ?at=apollo11 (12, 14, 15, 16, 17): on the Moon, standing beside the lander that is there (see /moon-apollo.js), the
// sun as high as it stood while its crew was out and climbing, facing the lander with
// its flag beside it — once the Moon's real ground, its craters and that file have come.
const AT_APOLLO = (/[?&]at=(apollo1[124567])\b/.exec(location.search) || [])[1];
function atApollo(tries){
  const again = () => { if ((tries || 0) < 600) setTimeout(() => atApollo((tries || 0) + 1), 50); };
  if (real !== 1 || loading) return again();
  if (!window.airless && (tries || 0) < 200) return again();   // (the file its craters are made by: a moment after the page)
  tendMoon(0, true);                                   // (its craters are ground: all of them now, as at a page that begins on the Moon)
  const v = moon.site ? moon.site(AT_APOLLO) : undefined;
  if (v === undefined) return again();                 // (the file has not come yet)
  if (!v) return;
  keepLink(atApollo, 0);
  const want = Math.sin(v.sun * Math.PI / 180), round = 2 * Math.PI / MOON_W;
  const high = t => { setMoon(t); return dot(norm(outof(moon, v.at)), norm(sub(sun.pos, moon.pos))); };
  let best = s.t, most = -9;                           // the sun that high over it, and climbing: the nearest such time ahead, within one round of the Moon — found coarsely, then finely
  for (let k = 1, was = high(s.t); k <= 360; k++) { const t = s.t + k * round / 360, up = high(t), good = -Math.abs(up - want) - (up < was ? 0.5 : 0); was = up; if (good > most) { most = good; best = t; } }
  for (let k = -20, t0 = best; k <= 20; k++) { const t = t0 + k * round / 7200, good = -Math.abs(high(t) - want); if (t > s.t && good > most) { most = good; best = t; } }
  s.t = best; setMoon(s.t);
  // Where it stands: 0.45 or so from the middle of the line between the lander and its flag, square off that line on the
  // side the sun is on, its nose to a point on that line a little past the flag. So in the picture the lander stands
  // whole to one side of the ship with its flag between them, both clear of the ship and above its wing; the sun is
  // over the camera's shoulder, and the shadows run away across the view.
  const up = norm(outof(moon, v.at)), toS = norm(sub(sun.pos, moon.pos)), sunward = norm(add(toS, up, -dot(toS, up)));
  const reach = outof(moon, sub(v.flag, v.at)), along = norm(add(reach, up, -dot(reach, up)));
  let off = cross(up, along); if (dot(off, sunward) < 0) off = off.map(x => -x);
  const foot = up.map(x => x * moon.R), past = norm(add(foot, reach, 1.6)), steep = u => { const g = groundR(moon, u); return Math.hypot(groundR(moon, norm(add(u, off, 0.1 / moon.R))) - g, groundR(moon, norm(add(u, along, 0.1 / moon.R))) - g) / 0.1; };
  // (…and from which the picture is a good one. The camera rides 0.75 behind the ship and a tenth of a unit over it,
  // looking a little down. A place will not do if ground rising between hides the ship, the lander or the flag from
  // it (clear(): how far over the ground the camera's line to a thing passes, at the least); if the lander or the
  // flag is out at the picture's edge, the lander behind the ship, or the flag before the lander; if the sun's disc
  // would be within twelve degrees of where the readout names the place, top middle, its glare over the words; or
  // if the ship would lean there. The usual places first; then ones a little further round on the sun's side; then
  // side-on to the sun, either hand, out to twice as far, the nose a little to one side of the camp or the other;
  // and only then the far side, the sun before the camera.)
  const there = past.map(x => x * groundR(moon, past)), M = add(foot, reach, 0.5), abeam = cross(up, sunward), noseTo = (u, aim) => norm(sub(aim, u.map(x => x * dot(aim, u))));
  const landerTop = up.map(x => x * (len(v.at) + 0.085)), landerMid = up.map(x => x * (len(v.at) + 0.04)), flagTop = norm(outof(moon, v.flag)).map(x => x * (len(v.flag) + 0.035));
  const faults = (u, aim) => { const g = groundR(moon, u), at = u.map(x => x * (g + REST)), nose = noseTo(u, aim), st = steep(u);
    let eye = add(add(at, nose, -0.75), u, CAM_UP); const ge = groundR(moon, norm(eye)); if (len(eye) < ge + 0.02) eye = norm(eye).map(x => x * (ge + 0.02));
    const clear = (to, n) => { let w = 9; for (let k = 1; k < n; k++) { const q = add(eye.map(x => x * (1 - k / n)), to, k / n); w = Math.min(w, len(q) - groundR(moon, norm(q))); } return w; };
    const lookF = add(nose.map(x => x * Math.cos(LOOK_DOWN)), u, -Math.sin(LOOK_DOWN)), lookU = add(u.map(x => x * Math.cos(LOOK_DOWN)), nose, Math.sin(LOOK_DOWN)), right = cross(lookF, lookU);
    const where = to => { const d = sub(to, eye), z = dot(d, lookF); return z > 0.05 ? dot(d, right) / z * 0.78 : 9; };   // across the picture: 0 its middle, 1 its edge (a picture 1.6 times as wide as high, through the lens the Moon is seen with)
    const xl = where(landerTop), xf = where(flagTop);
    return st + (st > 0.15 ? 1 : 0) + (clear(add(at, u, 0.02), 12) < 0.025 ? 1 : 0) + (clear(landerTop, 24) < 0.04 || clear(landerMid, 24) < 0.012 ? 1 : 0) + (clear(flagTop, 24) < 0.01 ? 1 : 0)
      + (Math.abs(xl) > 0.85 || Math.abs(xl) < 0.12 || Math.abs(xf) > 0.85 || Math.abs(xl - xf) < 0.08 ? 1 : 0) + (dot(toS, norm(add(lookF, lookU, 0.63))) > 0.955 ? 1 : 0); };
  const square = (sg, dds, es) => { const o = []; for (const dd of dds) for (const e of es) o.push([norm(add(add(M, off, sg * dd), along, e)), there]); return o; };   // places square off the line from lander to flag: dd from it, e along it; the nose to a point a little past the flag
  const sideOn = [];                                   // (round from the sun's side by 60 to 120 degrees, and the camera's line as far round from the sun)
  for (const D of [0.45, 0.55, 0.65, 0.78, 0.90]) for (const b of [1.571, -1.571, 1.309, -1.309, 1.833, -1.833, 1.047, -1.047, 2.094, -2.094]) for (const turn of [0.25, -0.25]) {
    const u = norm(add(add(M, sunward, D * Math.cos(b)), abeam, D * Math.sin(b))), aim = add(M, cross(u, noseTo(u, M)), turn * D);
    if (Math.abs(dot(noseTo(u, aim), sunward)) <= 0.5) sideOn.push([u, aim]);
  }
  let from = null, aimAt = there, least = 1e9;          // (…or a little nearer, further or to one side, where the ground there is steep: the first of these places that is nearly level, or else the most level of them — a ship stood on a slope leans, and the picture with it)
  for (const set of [square(1, [0.45, 0.40, 0.50, 0.55], [0, 0.08, -0.08]), square(1, [0.35, 0.62, 0.70, 0.45, 0.40, 0.50, 0.55], [0.16, -0.16, 0, 0.08, -0.08]), sideOn, square(-1, [0.45, 0.40, 0.50, 0.55, 0.35, 0.62], [0, 0.08, -0.08, 0.16, -0.16])]) {
    if (least < 1) break;                              // (a place with the picture is found: the rest are not asked)
    for (const [u, aim] of set) { const sl = faults(u, aim); if (sl < least - (least < 0.07 ? 1 : 0)) { least = sl; from = u; aimAt = aim; } }
  }
  const rel = from.map(x => x * (groundR(moon, from) + REST + 0.002)), way = noseTo(from, aimAt);
  put(add(moon.pos, rel, 1), add(moon.vel, cross(moon.spin, rel), 1), way, from); s.stay = true;   // (standing, moving as the ground there moves: left there till a control is touched)
}
if (AT_APOLLO) atApollo();
sky.pilot.exhaust = () => ({ vapour: trailAir[0], hot: trailHot[0], glow: 0.30 * s.lit * (s.mains === undefined ? 1 : s.mains) + 1.6 * s.boost, blows: 0.55 * s.lit + 0.75 * s.boost });   // (for tests: what the engines are laying behind the ship and showing in its nozzles this frame)
sky.pilot.eng = () => ({ hold: spaceHold, toggles: spaceToggles(), gentle, share: GENTLE, start: START_GENTLE, lit: engLit, avg: engAvg, low: spaceLow(), now: engShare(), chip: gentleChip.style.display === "none" ? "not shown" : gentleChip.look, says: gentleChip.textContent, at: { position: gentleChip.style.position, right: gentleChip.style.right, bottom: gentleChip.style.bottom, order: gentleChip.style.order, width: gentleChip.style.width, height: gentleChip.style.height }, others: { land: { right: landBtn.style.right, bottom: landBtn.style.bottom, position: landBtn.style.position }, lamps: { right: lampBtn.style.right, bottom: lampBtn.style.bottom }, row: { right: cruiseBar.style.right, bottom: cruiseBar.style.bottom, left: cruiseBar.style.left, maxWidth: cruiseBar.style.maxWidth }, help: { left: helpBtn.style.left, right: helpBtn.style.right, bottom: helpBtn.style.bottom } } }); sky.pilot.gentleKey = gentleKey; sky.pilot.rowEmpty = () => [["U HUD", hudChip], ["SPACE ENGINES", engChip], ["G GENTLE", gentleChip], ["F BOOST", warpChip], ["C CRUISE", cruiseBtn], ["the view", viewBtn], ["the lamps", lampBtn], ["H CONTROLS", helpChip], ["B LAND", landBtn]].filter(x => x[1].style.display !== "none" && (typeof x[1].textContent !== "string" || !x[1].textContent.trim())).map(x => x[0]);   // (for tests: the engines' key, and gentle; and any chip of the row shown with no words)
sky.pilot.hudHid = () => hudHid; sky.pilot.hudLooks = () => hudCues.map(q => (q.lit || "dim") + "@" + (typeof q.sv.style.opacity === "string" && q.sv.style.opacity !== "" ? q.sv.style.opacity : "1")); sky.pilot.hudChip = () => hudChip.look; sky.pilot.hud = () => hud.on ? hud.now : null;   // (for tests: what the head-up box is showing)
sky.pilot.titleSays = () => ({ named: barNamed, on: titleOn, words: titleWait, first: barNamed ? "" : "POCKET SOLAR SYSTEM", under: noteAt, foot: barFoot });   // (for tests: the corner title, and where what stands under it is put)
sky.pilot.land = landKey; sky.pilot.landOffer = few => landOffer(!!few);   // (for tests: B, and whether its chip, or by touch its button, would be shown)
sky.pilot.worlds = WORLDS; sky.pilot.planets = PLANETS; sky.pilot.planetAt = planetAt; sky.pilot.adoptPlanets = adoptPlanets;   // (for tests: every world, the other planets among them once they have come)
sky.pilot.shadeOf = b => { const r = shadeOf(b); return r ? { red: r.red, seen: sunPast(b.pos, planet) } : null; };   // (for tests: one of the other planets in the Earth's shadow — how much of the red is seen on it, and the share of the sun seen from its centre)
sky.pilot.lamp = { glsl: LAMP, tell: lampTell };   // (for the other files' shaders: the lamps' light as GLSL — u_lamp, u_lampTo, lamp(P, n) — and what sets its uniforms)
sky.pilot.hover = (height, gain) => { HOVER[0] = height; HOVER[1] = gain; HOVER_ZONE = 3 * height + 2; };   // (for filming: R alone carries the ship to another height, and no faster than another pace, from now on. Nothing in the page calls it, and no key, touch or address reaches it)
sky.pilot.lampWhy = () => ({ by: lampBy, out: lampOut, zone: lampZone, dark: lampDark, sun: lampSun() });   // (for tests: who lit the lamps, and why)
sky.pilot.lamps = (on, now) => { if (on !== undefined) s.lamps = !!on; if (now) { lampGlow = s.lamps ? 1 : 0; lampFor = -1; } return { on: s.lamps, glow: lampGlow }; };   // (for tests: the lamps put on or out — at once, with `now` — and how far up they have come)
sky.pilot.eclipse = () => ({ on: shade.on, seen: shade.seen, moonlit: shade.moonlit, by: shade.by === moon ? "moon" : shade.by.name });   // (for tests: the Moon's shadow on the Earth now — whether it is, the share of the sun seen from the camera — and the Moon's own light)
sky.pilot.sunLeft = p => shade.on ? sunPast(p, shade.by) : 1;   // (for whatever else is lit by the sun over the Earth: the share of its disc the Moon leaves showing at a place — in the system's axes, as the ship's place is — 1 at once when the Moon's shadow is nowhere near)
})();
