// The ground of a world with no air, close to (window.airless): what lies below the grain of its real map. Craters
// of every size down to a pit a few thousandths of a unit across, each a round dish with crisp edges — a level
// floor, a wall of two slopes, a raised rim, an apron of thrown-out dust on the young ones — in the numbers the real
// Moon has them: for each halving of size, four times as many. Nothing here is data, and nothing is large: the biggest is
// three-tenths of a unit across, smaller than the smallest thing the real maps can hold.
//
// The same crater has to be in the same place for three things that never meet: the ground's mesh, what the ship
// lands on, and each pixel of the picture. So nothing is worked out twice in two arithmetics. Craters live one to a
// cell of grids laid on each face of the world's cube (64 cells across a face at the largest size, then 128, 256 …),
// and everything about a cell's crater — whether there is one, where in the cell, how big, which way turned, how
// old — is four bytes read from one table, by the script (height, below) and by the shader (glsl, below: a
// nearest-texel fetch gives the very bytes the script reads). A crater never reaches out of its cell, so a place
// looks at one cell for each size and no further, and no crater lies across an edge of the cube.
//
//   airless.field({ R, wide, seed, levels, solid, deep, age, rocky, first, rocks })   one world's craters:
//       R       the world's radius;  wide: the width of one face's map (a quarter of the way round it)
//       seed    any whole number: which craters it has
//       levels  how many sizes are drawn (7);  solid: how many of the largest of those are ground, not only paint (4)
//       deep    a fresh crater's depth as a part of its width (0.2)
//       age     (face, u, v) → 0..1: how much of the ground there is cratered — u, v across the face, 0..1; asked
//               once for each of 64 × 64 squares a face
//       rocky   (face, u, v) → 0..1: how strewn with fallen rock the ground there is (the foot of a steep place); asked likewise
//       first   the largest size it has: 0 (64 cells across a face) unless said — 1 leaves the largest out, on a world
//               so small that a crater of that size could be taken for one of its real ones
//       rocks   { many, big }: how thickly its boulders lie, and how large they are, against the Moon's (1, 1)
//     .fill(ms)             asks age() its questions, ms milliseconds' worth at a call (all of them, given none); true once done
//     .height(face, x, z, sizes)   what the craters add to the ground at a place in a face's map (x, z from its middle): all the solid sizes, or the largest few
//     .rock(face, size, i, j)   the boulder of a cell, if it has one (size 0: large ones, 128 cells across a face; 1: small, 512): { x, z, s, n }
//     .glsl                 the shader's half: see AX below
//     .textures(gl)         makes its two pictures;  .bind(gl, P, unitA, unitB, near) hands them to a program, once a frame;
//     .face(gl, P, f)       and says which face is being drawn
// A world with other numbers (Mercury) is another field; the table is shared.
(function(){
"use strict";
const TAB = 256;
const RMIN = 0.16, RSPAN = 0.14;      // a crater's size, in cells: RMIN to RMIN + RSPAN
const RIM_AT = 1.027;                 // its rim is a circle this many of those from its middle; what follows is measured out from the middle with the rim at 1
const REACH = 1.45;                   // how far out its rim's flank runs: its cell holds it
const F0 = 0.30, F1 = 0.65;           // its floor's edge, and where its wall steepens
const S1 = 0.40, S2 = 0.75, RIM = 0.07;   // the two slopes of a fresh one's wall, and how high its rim stands, in its size (so it is 0.4 of that deep: a fifth of its width)
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// The table: 256 × 256 cells of four bytes — where in its cell (two), its size and turn (a nibble each), its rank.
const table = (() => {
  const t = new Uint8Array(TAB * TAB * 4); let a = 0x2F6E2B1;
  for (let i = 0; i < t.length; i++) { a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; t[i] = (x ^ x >>> 14) >>> 24; }
  return t;
})();
const offX = L => 37 * L + 11 & 255, offY = L => 91 * L + 53 & 255;      // each size reads the table from a place of its own

function field(o){
  const BASE = o.cells || 64, CHART = o.chart || 64;     // how many cells of the largest size there are across a face, and squares of its chart
  const R = o.R, WIDE = o.wide, LEVELS = o.levels || 7, SOLID = o.solid === undefined ? 4 : o.solid, DEEP = (o.deep || 0.2) / 0.2, FIRST = o.first | 0;
  // (each face reads the table from a place of its own too, by the world's seed)
  const fo = []; { let a = (o.seed | 0) * 2654435761 >>> 0; for (let f = 0; f < 6; f++) { a = Math.imul(a ^ a >>> 13, 0x5bd1e995) + 0x1234567 >>> 0; fo.push([a >>> 8 & 255, a >>> 16 & 255]); } }
  // how cratered each square of each face is: a byte, 0 none … 255 a crater in every cell
  // (It is some thousands of questions of the world's real maps, so it is filled a little at a time: fill(ms) does
  // ms milliseconds' worth — all that is left, given none — and says whether it is full. Until it is there are no craters.)
  const chart = new Uint8Array(6 * CHART * CHART), strewn = new Uint8Array(6 * CHART * CHART); let rows = 0;
  function fill(ms){
    for (const t0 = performance.now(); rows < 6 * CHART; rows++) {
      // On the Moon a single row samples over 4,600 heights. Yield at row boundaries.
      if (ms !== undefined && performance.now() - t0 > ms) return false;
      const f = rows / CHART | 0, j = rows % CHART;
      for (let i = 0; i < CHART; i++) {
        chart[(j * 6 + f) * CHART + i] = Math.max(0, Math.min(255, Math.round(255 * o.age(f, (i + 0.5) / CHART, (j + 0.5) / CHART))));
        if (o.rocky) strewn[(j * 6 + f) * CHART + i] = Math.max(0, Math.min(255, Math.round(255 * o.rocky(f, (i + 0.5) / CHART, (j + 0.5) / CHART))));
      }
    }
    return true;
  }

  // What the craters add to the ground's height at a place (x, z: in a face's map, from its middle): the solid
  // sizes — or only the largest `sizes` of them, for ground too coarse to hold the rest. The shader's axLevel() is
  // this, line for line.
  function height(f, x, z, sizes){
    const tx = x / WIDE + 0.5, tz = z / WIDE + 0.5;
    if (!(tx >= 0 && tx < 1 && tz >= 0 && tz < 1) || rows < 6 * CHART) return 0;
    const dens = chart[((tz * CHART | 0) * 6 + f) * CHART + (tx * CHART | 0)];
    if (!dens) return 0;
    // the lie of the map here: a step across it, as a step over the ground (the map is sheared toward a face's corners; craters are round on the ground)
    const ta = Math.tan(x / R), tb = Math.tan(z / R), l = Math.sqrt(ta * ta + tb * tb + 1), dx = ta / l, dy = tb / l, sx = Math.sqrt(1 - dx * dx);
    const m11 = (1 + ta * ta) / l * sx, m12 = -(1 + tb * tb) / l * dx * dy / sx, m22 = (1 + tb * tb) / (l * l) / sx;
    let h = 0;
    for (let L = FIRST, N = sizes === undefined ? SOLID : sizes; L < N; L++) {
      const cells = BASE << L, gx = tx * cells, gz = tz * cells, i = Math.floor(gx), j = Math.floor(gz);
      const q4 = ((j + offY(L) + fo[f][1] & 255) * TAB + (i + offX(L) + fo[f][0] & 255)) * 4, u = table[q4 + 3];
      if (u >= dens) continue;
      const b = table[q4 + 2], r = RMIN + RSPAN * (b >> 4) / 15, room = 2 * (0.5 - REACH * r);
      const ux = (gx - i - 0.5 - (table[q4] / 255 - 0.5) * room) / r, uz = (gz - j - 0.5 - (table[q4 + 1] / 255 - 0.5) * room) / r;
      const px = m11 * ux + m12 * uz, py = m22 * uz;
      if (px * px + py * py > 2.6) continue;
      const th = (b & 15) * 0.19634954, cs = Math.cos(th), sn = Math.sin(th), v = table[q4 + 1] / 255 * 13;
      const q = Math.hypot((cs * px + sn * py) * (1 + 0.28 * (v - Math.floor(v))), cs * py - sn * px) / RIM_AT;   // how far out, its rim at 1: a circle, drawn in a little one way (none is quite round)
      if (q >= REACH) continue;
      const dk = DEEP * (1 - 0.8 * Math.pow(u / dens, 0.6)), rim = RIM * dk, fl = (REACH - q) / (REACH - 1);
      h += (q < F0 ? rim - 0.35 * (S1 + S2) * dk : q < F1 ? rim - 0.35 * S2 * dk - (F1 - q) * S1 * dk : q < 1 ? rim - (1 - q) * S2 * dk : rim * fl * fl) * r * WIDE / cells;
    }
    return h;
  }

  // The shader's half. A fragment shader that includes it (after the world's own uniforms, u_R and u_face) calls
  // axBegin() once, with where the pixel is in its face's map, how much of the map a pixel covers there, the
  // ground's own normal and the way to the sun (or axNone(), for what is not ground); then reads
  //   AX_n     the ground's normal with every crater's slopes in it
  //   AX_lit   how much of the sun gets there past the craters' own rims (0: in a rim's shadow)
  //   AX_alb   what the craters do to the ground's brightness (aprons, pale young walls, dark old floors)
  // Each size fades out before it is too fine to draw steadily.
  const STONES = [0, 0, 0, 0, 0.04, 0.09, 0.13, 0.13];                  // how many of the cells with no crater have a stone, size by size: none at the larger sizes (a stone that big is a boulder, and solid)
  const lv = []; for (let L = FIRST; L < LEVELS; L++) lv.push(`  axLevel(${(BASE << L).toFixed(1)}, vec2(${offX(L).toFixed(1)}, ${offY(L).toFixed(1)}), ${(STONES[L] || 0).toFixed(2)});`);
  const glsl = `uniform sampler2D u_axTable, u_axAge;   // the table of craters; and how cratered each part of each face is
uniform vec3 u_axFace;                  // the face being drawn: where it reads the table from, and which face it is
uniform vec2 u_axWide;                  // the width of a face's map; and how close the eye is (1) or far (0: nothing of this is drawn)
vec2 AX_t, AX_s, AX_g, AX_clear; mat2 AX_M; float AX_px, AX_dens, AX_tan, AX_alb, AX_lit; vec3 AX_n;
#define AX_RAMP(a, b, x) clamp(((x) - (a)) / ((b) - (a)), 0.0, 1.0)
void axLevel(float cells, vec2 off, float stones){
  float fine = AX_px * cells / u_axWide.x, w = 1.0 - smoothstep(0.03, 0.085, fine);   // (how much of this size is drawn: all of it while a cell is 33 pixels across or more, none once it is 12 — a crater then is some five — since what is finer than that cannot be drawn steadily)
  if (w <= 0.0) return;
  vec2 g = AX_t * cells, ij = floor(g);
  vec4 k = texture2D(u_axTable, (ij + off + u_axFace.xy + 0.5) / ${TAB}.0);
  bool stone = k.a >= AX_dens;                                               // no crater in this cell: a stone, in some
  if (stone) { w *= 1.0 - smoothstep(0.02, 0.05, fine); if (k.a < 1.0 - stones || w <= 0.0) return; }   // (a stone is smaller than a crater, and goes sooner)
  float b = floor(k.b * 255.0 + 0.5), hi = floor(b / 16.0), r = stone ? 0.07 + 0.09 * hi / 15.0 : ${RMIN} + ${RSPAN} * hi / 15.0;
  vec2 shift = (k.rg - 0.5) * (1.0 - 2.0 * (stone ? 2.6 : ${REACH}) * r);
  vec2 p = AX_M * (g - ij - 0.5 - shift) / r;   // where the pixel is from its middle, over the ground, in radii
  float pp = dot(p, p);
  if (pp > 7.0) return;
  float th = (b - 16.0 * hi) * 0.19634954, cs = cos(th), sn = sin(th), st = stone ? 1.0 : 1.0 + 0.28 * fract(k.g * 13.0);   // which way it is turned; and how much narrower it is one way than the other (none is quite round)
  // How far out it is from the crater's middle, the rim at 1, and the way straight out: a circle, narrowed one way.
  // (Every edge in it — its floor's, its wall's where it steepens, its rim — is drawn a pixel wide, e, the one
  // slope shading into the next across it: an edge drawn hard would crawl as the ship moves.)
  float e = max(fine / r, 1e-4);
  vec2 pr = vec2((cs * p.x + sn * p.y) * st, cs * p.y - sn * p.x); float pq = dot(pr, pr), rho = sqrt(pq), q = rho / ${RIM_AT};
  vec2 n2 = pr / max(rho, 1e-4) * vec2(st, 1.0); n2 = vec2(cs * n2.x - sn * n2.y, sn * n2.x + cs * n2.y);   // the way straight out from its middle
  vec2 sr = vec2((cs * AX_s.x + sn * AX_s.y) * st, cs * AX_s.y - sn * AX_s.x); float ln = max(length(sr), 1e-4), tn = AX_tan / ln;   // (the sun, turned and narrowed with it)
  // The grid chooses the crater only. Fit a radial falloff inside its
  // nearest boundary, accounting for the skew of the map. A fade based on
  // the pixel's distance to that boundary printed a square around fresh pits.
  vec2 clearance = (0.5 - abs(shift)) * AX_clear;
  float reach = min(stone ? 2.56 : 2.28, min(clearance.x, clearance.y) / (r * ${RIM_AT}));
  if (q >= reach) return;
  float envelope = 1.0 - smoothstep(min(1.02, 0.84 * reach), reach, q);
  w *= envelope;
  float bq = dot(pr, sr) / ln, blur = 2.0 * e * max(AX_tan, 0.15), out1 = smoothstep(1.0 - e, 1.0 + e, q);
  if (stone) {                                                               // a stone: a round, flat-topped lump, a little paler or darker than the dust, and its shadow
    float tall = 0.5 + 0.5 * k.r;
    AX_g -= w * tall * 1.8 * smoothstep(0.45 - e, 0.45 + e, q) * (1.0 - out1) * n2; AX_alb *= 1.0 + w * 0.5 * (k.g - 0.55) * (1.0 - out1);
    float disc = bq * bq - pp + 0.6;
    if (q > 1.0 && disc > 0.0 && bq < 0.0) { float t = -sqrt(disc) - bq, soft = 0.03 + 0.05 * t + blur; AX_lit *= 1.0 - w * (1.0 - AX_RAMP(1.5, 6.5, pp)) * (1.0 - smoothstep(-2.0 * soft, 0.0, t * AX_tan - tall)); }
    return;
  }
  float age = k.a / AX_dens, fresh = 1.0 - smoothstep(0.08, 0.25, age), dk = ${DEEP.toFixed(4)} * (1.0 - 0.8 * pow(age, 0.6)), rim = ${RIM} * dk;
  float in0 = smoothstep(${F0} - e, ${F0} + e, q), in1 = smoothstep(${F1} - e, ${F1} + e, q), fl = max(${REACH} - q, 0.0) / ${(REACH - 1).toFixed(2)};
  // how steeply it rises outward: level on its floor, then its wall, steeper toward the rim; beyond the rim its flank falls away in a curve, to nothing
  AX_g += w * mix(mix(${S1} * in0, ${S2}, in1) * dk, -2.0 * rim * fl / ${(REACH - 1).toFixed(2)}, out1) * ${(1 / RIM_AT).toFixed(4)} * n2;
  float h = q < ${F0} ? rim - ${(0.35 * (S1 + S2)).toFixed(4)} * dk : q < ${F1} ? rim - ${(0.35 * S2).toFixed(4)} * dk - (${F1} - q) * ${S1} * dk : q < 1.0 ? rim - (1.0 - q) * ${S2} * dk : rim * fl * fl;   // how high the ground is here, from the ground about it
  // its shadow: the sun's ray from here either clears the rim or does not. Inside the dish it is the rim on the
  // sun's side; outside, the rim between here and the sun.
  float disc = bq * bq - pq + ${(RIM_AT * RIM_AT).toFixed(4)};
  if (disc > 0.0 && (q < 1.0 || bq < 0.0)) {
    float t = max((q < 1.0 ? sqrt(disc) : -sqrt(disc)) - bq, 0.0), soft = 0.012 + 0.05 * t + blur;
    AX_lit *= 1.0 - w * (1.0 - smoothstep(-2.0 * soft, 0.0, h + t * tn - rim));   // (at the rim itself, where the ray has no way to go, it is lit: the shadow begins beyond it, with no line drawn where it begins)
  }
  // its tone: a young one's wall is pale, fresh-broken, and its apron bright; an old one's floor has filled with dark dust
  AX_alb *= 1.0 + w * mix(mix(0.08 * fresh - 0.10 * (1.0 - fresh), 0.30 * fresh, in0), 0.42 * fresh * (1.0 - smoothstep(1.0, 1.82, q)), out1);
}
// m: the place in its face's map, from the face's middle. px: how much of the map one pixel covers there. nb: the
// ground's normal as its mesh has it; up: straight up; sun: the way to the sun. (u_R and u_face are the world's: its
// radius, and the axes of the face being drawn.)
void axNone(vec3 nb){ AX_g = vec2(0.0); AX_alb = 1.0; AX_lit = 1.0; AX_n = nb; }
void axBegin(vec2 m, float px, vec3 nb, vec3 up, vec3 sun){
  axNone(nb);
  if (u_axWide.y <= 0.0) return;
  float ta = tan(m.x / u_R), tb = tan(m.y / u_R), l = sqrt(ta * ta + tb * tb + 1.0), dx = ta / l, dy = tb / l, sx = sqrt(1.0 - dx * dx);
  AX_M = mat2((1.0 + ta * ta) / l * sx, 0.0, -(1.0 + tb * tb) / l * dx * dy / sx, (1.0 + tb * tb) / (l * l) / sx);
  // Perpendicular spacing between grid lines in ground units, found
  // from the determinant divided by the length of the other basis vector.
  AX_clear = vec2(AX_M[0].x * AX_M[1].y / length(AX_M[1]), AX_M[1].y);
  AX_t = m / u_axWide.x + 0.5; AX_px = px;
  AX_dens = texture2D(u_axAge, vec2((floor(AX_t.x * ${CHART}.0) + 0.5 + ${CHART}.0 * u_axFace.z) / ${6 * CHART}.0, (floor(AX_t.y * ${CHART}.0) + 0.5) / ${CHART}.0)).r;
  if (AX_dens <= 0.0) return;
  vec3 e = u_face * (vec3(1.0 - dx * dx, -dx * dy, -dx / l) / sx), e2 = cross(up, e);   // the way the map's x runs over the ground here, and square to it
  // the sun, as the ground has it: which way over the ground, and how steeply its rays come down to ground that lies as this does
  vec2 s = vec2(dot(sun, e), dot(sun, e2)); float sl = max(length(s), 1e-4);
  AX_s = s / sl;
  AX_tan = dot(sun, up) / sl + dot(vec2(dot(nb, e), dot(nb, e2)), AX_s) / max(dot(nb, up), 0.2);
${lv.join("\n")}
  AX_g *= u_axWide.y; AX_lit = mix(1.0, AX_lit, u_axWide.y); AX_alb = mix(1.0, AX_alb, u_axWide.y);
  AX_n = normalize(nb - (e * AX_g.x + e2 * AX_g.y) * max(dot(nb, up), 0.2));
}
`;
  // The crater of a cell, if it has one: its middle in the face's map, its radius, its age 0..1 (L: its size, 0 the largest).
  function crater(f, L, i, j){
    const cells = BASE << L;
    if (!(i >= 0 && i < cells && j >= 0 && j < cells)) return null;
    const q4 = ((j + offY(L) + fo[f][1] & 255) * TAB + (i + offX(L) + fo[f][0] & 255)) * 4, dens = chart[((j * CHART / cells | 0) * 6 + f) * CHART + (i * CHART / cells | 0)], u = table[q4 + 3];
    if (u >= dens) return null;
    const b = table[q4 + 2], r = RMIN + RSPAN * (b >> 4) / 15, room = 2 * (0.5 - REACH * r);
    return { x: ((i + 0.5 + (table[q4] / 255 - 0.5) * room) / cells - 0.5) * WIDE, z: ((j + 0.5 + (table[q4 + 1] / 255 - 0.5) * room) / cells - 0.5) * WIDE, r: r * WIDE / cells, age: u / dens };
  }
  // Boulders. They lie where rock has been broken and thrown or has fallen: round a young crater — on its rim and
  // out over its apron, thinning — and at the foot of steep ground; elsewhere, one here and there. Two sizes, each
  // one to a cell of a grid of its own on the face (128 cells across for the large, 512 for the small), read from
  // the same table as the craters. The boulder of a cell, if it has one: its middle (x, z, in the face's map), its
  // size s (about its half-width), and n, a number of its own (for its shape).
  const ROCKS = [{ cells: 128, s0: 0.022, s1: 0.058, pow: 3, any: 0.006, fall: 0.16, ring: 0.50 }, { cells: 512, s0: 0.004, s1: 0.016, pow: 2, any: 0.005, fall: 0.10, ring: 0.80 }];
  if (o.rocks) for (const K of ROCKS) { K.cells *= o.rocks.cells || 1; const m = o.rocks.many === undefined ? 1 : o.rocks.many, b = o.rocks.big === undefined ? 1 : o.rocks.big; K.any *= m; K.fall *= m; K.ring *= m; K.s0 *= b; K.s1 *= b; }
  function rock(f, size, i, j){
    const K = ROCKS[size], cells = K.cells;
    if (!(i >= 0 && i < cells && j >= 0 && j < cells) || rows < 6 * CHART) return null;
    const q4 = ((j + offY(9 + size) + fo[f][1] & 255) * TAB + (i + offX(9 + size) + fo[f][0] & 255)) * 4, u = table[q4 + 3] / 255;
    const tx = (i + 0.15 + 0.7 * table[q4] / 255) / cells, tz = (j + 0.15 + 0.7 * table[q4 + 1] / 255) / cells, x = (tx - 0.5) * WIDE, z = (tz - 0.5) * WIDE;
    let likely = K.any + K.fall * strewn[((tz * CHART | 0) * 6 + f) * CHART + (tx * CHART | 0)] / 255;
    if (u < likely + K.ring) for (let L = FIRST; L < FIRST + 2; L++) {       // (a young crater here? of the two largest sizes)
      const c = crater(f, L, Math.floor(tx * (BASE << L)), Math.floor(tz * (BASE << L)));
      if (!c || c.age > 0.3) continue;
      const q = Math.hypot(x - c.x, z - c.z) / c.r;
      likely += K.ring * (1 - c.age / 0.3) * sstep(0.7, 0.95, q) * (1 - sstep(1.2, 2.5, q));
    }
    if (u >= likely) return null;
    return { x, z, s: K.s0 + K.s1 * Math.pow(table[q4 + 2] / 255, K.pow), n: table[q4 + 2] * 256 + table[q4 + 3] };
  }
  let texT = null, texA = null;
  function textures(gl){
    const make = (w, h, fmt, data) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, fmt, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      const wrap = fmt === gl.RGBA ? gl.REPEAT : gl.CLAMP_TO_EDGE; gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); return t; };
    texT = make(TAB, TAB, gl.RGBA, table); texA = make(6 * CHART, CHART, gl.LUMINANCE, chart);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }
  // (near: 1 close to the world, 0 far from it, where none of this is drawn)
  function bind(gl, P, unitA, unitB, near){
    gl.activeTexture(gl.TEXTURE0 + unitA); gl.bindTexture(gl.TEXTURE_2D, texT); gl.activeTexture(gl.TEXTURE0 + unitB); gl.bindTexture(gl.TEXTURE_2D, texA); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(P.u.axTable, unitA); gl.uniform1i(P.u.axAge, unitB); gl.uniform2f(P.u.axWide, WIDE, near);
  }
  const face = (gl, P, f) => gl.uniform3f(P.u.axFace, fo[f][0], fo[f][1], f);
  return { height, glsl, fill, textures, bind, face, chart, strewn, crater, rock, rocks: ROCKS, levels: LEVELS, solid: SOLID, wide: WIDE };
}
(typeof window !== "undefined" ? window : globalThis).airless = { field };
})();
