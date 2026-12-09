// Earth's life — the game's page only. What /ship.js's ground shaders are given to make the real Earth's surface
// more than a tint: five pictures, made or fetched while the page is loading (see /ship.js's stillLoading).
//
//   detail   The facets: a square of ground broken into flat-sided cells, as the ship and the trees are made of flat
//            faces. It tiles, 32 cells a side. Each texel: which way its cell tilts (red, green: 0.5 is level), how
//            far it is from its cell's edge (blue: 0 on the edge), and a number of the cell's own (alpha). The ground
//            shader reads it at more than one scale and makes of it tree crowns, fields, dunes, scree and floes; it
//            has mipmaps, so that far off it goes of itself to its mean, and nothing sparkles.
//   biome    What grows where, from /terrain.js's land cover, laid out as its other pictures are (a world's six faces
//            side by side): red — conifer forest; green — broadleaf forest and rain forest; blue — dry ground above
//            0.5 (desert 1, scrub 0.75), cold ground below it (tundra 0); alpha — tropical savanna.
//            Under it in the same picture, when it has come: the land's true colour from far off — /terrain/colour.png,
//            six faces of 193 points side by side (half as fine), NASA's Blue Marble for March.
//   lights   The lights of the towns by night, on the same layout; under them in the same picture, laid out the same,
//            the sea's ice — how much of the sea it covers, 0 where that is under 15 %; and under that the lakes —
//            how far it is to the nearest lake's shore, in cells: 0.5 on the shore, less inside, a cell and a half
//            to the whole range; and under those the coral reefs, as the lakes are — how far to a reef's edge:
//            and last the snow — for how much of March the ground lay under it:
//            /terrain/lights.png, a grey picture five layouts high (see below). Nothing of it is asked for until it
//            has come (lit), nor ever if it cannot be had.
//   waters   The rivers, cell by cell of the same layout (384 cells to a face's edge; the 385th row and column
//            empty), never read smoothly: /terrain/waters.png. A cell a river crosses holds the places where the
//            river meets the cell's edge, each as 1 + so many sixteenths of a cell round the edge (from 0: along
//            the bottom, up the right side, back along the top, down the left): red, the first; green, the second
//            (0: the river rises or ends in the cell); blue, a third where two rivers meet (or 0), plus 80 times
//            how wide the river is (0, 1, 2). Nothing until it has come, and the lakes with it. To the GPU each
//            cell goes with a fourth number, worked out here: the way the river is going at each of its first
//            two crossings, one of sixteen ways round (the first's, plus 16 times the second's): see wayIn.
//   clouds   (With, under it in the same picture, what the mountains do to the light: see horizons.) Where the cloud deck is, for the shadows it casts: how thick sky.js's clouds are (sky.density) over
//            each place, in the clouds' own frame — which the wind turns round the planet (sky.wind), the clouds
//            themselves never changing in it — on a cube: six faces side by side, 193 points to a face's edge, the
//            points on the faces' edges shared. Face 0 is +x, 1 -x, 2 +y, 3 -y, 4 +z, 5 -z; across a face go the
//            two other axes in turn (y and z; z and x; x and y), each from -1 to 1 where the face's own is 1.
//
// Data and credit — the night lights: NASA's "Black Marble" composite of the Earth at night, 2016 (night-time lights
// only), made at NASA's Goddard Space Flight Center from Suomi NPP VIIRS day/night band data (science: Miguel Román,
// NASA/GSFC; image processing: Joshua Stevens, SSAI), published by NASA's Earth Observatory and NASA's Scientific
// Visualization Studio (https://svs.gsfc.nasa.gov/30876), and fetched as NASA Global Imagery Browse Services (GIBS)
// layer VIIRS_Night_Lights, 2016; reduced here to one brightness for each point of terrain.js's grid. Public domain
// (SVS: its content is in the public domain unless otherwise noted; NASA Earthdata: data from a NASA-led mission is
// CC0 unless marked otherwise). Credit: NASA's Goddard Space Flight Center. We acknowledge the use of imagery
// provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and
// Information System (ESDIS).
//
// Data and credit — the sea ice: Fetterer, F., K. Knowles, W. N. Meier, M. Savoie, A. K. Windnagel and T. Stafford
// (2025). Sea Ice Index, Version 4 (G02135): monthly mean sea ice concentration, March 2022, north and south. Boulder,
// Colorado USA: National Snow and Ice Data Center. https://doi.org/10.7265/a98x-0f50 — which asks, as the condition of
// its use, to be cited; reduced here to one number for each point of terrain.js's grid, the ice run a little way in
// under the land so that it meets whatever shore is drawn.
//
// Data and credit — the true colour: NASA Earth Observatory, Blue Marble: Next Generation, March 2004 (Reto Stöckli,
// NASA Goddard Space Flight Center): the cloud-free base map, reduced to six faces of 193 points.
//
// Data and credit — the snow: Hall, D. K. and G. A. Riggs (2021). MODIS/Terra Snow Cover Monthly L3 Global 0.05Deg
// CMG, Version 61, March 2022. Boulder, Colorado USA: NASA National Snow and Ice Data Center Distributed Active
// Archive Center. https://doi.org/10.5067/MODIS/MOD10CM.061 — reduced here to one number for each point of terrain.js's grid.
//
// Data — the rivers, the lakes and the reefs: Natural Earth, 1:50m rivers and lake centerlines, 1:50m lakes and
// 1:10m reefs (naturalearthdata.com), which are in the public domain. Made with Natural Earth.
//
//   earthLife.snow(x, y, z)     for how much of March the ground there lay under snow (0..1), asked the same way; -1
//                               until the picture has come.
//   earthLife.river(x, y, z)    how far the place is from the bank of a river as the ground draws it, in cells of the
//                               grid (26 km): under 0, in the water; 9 where no river is near, and until the
//                               rivers' picture has come. Asked the same way. (For whatever is planted: nothing
//                               should root in a river. The ground's shader bends each river a little by a fine
//                               noise this does not have, by up to a tenth of a cell: keep that far off the bank.)
//   earthLife.lake(x, y, z)     whether the place is in a lake as the ground is drawn: 0 no, 1 open water, 2 frozen
//                               over; asked the same way; 0 until the pictures have come. (Rivers are not lakes.)
//   earthLife.seaIce(x, y, z)   how much of the sea is ice (0..1) in a direction from the Earth's centre, in the true
//                               Earth's axes, as terrain.earth.height takes them; 0 until the picture has come.
//   earthLife.make(gl, terrain, units, sky)   makes the four textures, binds them for good to the four texture
//                                        units given, and returns { ready(), shade() }: whether the facets and the
//                                        biomes are in, and whether the clouds are (some frames later: they are
//                                        made a slice at a time, between frames).
(() => {
const SCRIPT_DIR = typeof document !== "undefined" && document.currentScript && document.currentScript.src ? new URL(".", document.currentScript.src).href : "";   // this file's own folder: what it asks for is asked for beside it, wherever the game is served from
const S = 512, G = 32, C = S / G;                    // the facets' picture: texels a side, cells a side, texels a cell
function rnd(i, j, k){                               // a cell's own numbers, 0..1 (the picture tiles: cells are counted round)
  let n = Math.imul((i + G) % G, 374761393) + Math.imul((j + G) % G, 668265263) + Math.imul(k, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
// The facets, a few rows at a time: done(pixels) is called when the last is in. The picture tiles, and it is also the
// same turned a quarter turn about its corner (and so about its middle): its cells' seeds are laid in one quarter
// of it, and the other three quarters are that quarter turned — the numbers a cell carries turning with it
// unchanged. Those two things are what let ship.js lay it over the six faces of the world's maps, from the middle
// of each, with no break where one face meets the next (see realShade): from one face's map to its neighbour's is
// a move of a whole number of tiles and, for some pairs of faces, a quarter turn or two.
function facets(done){
  const px = new Uint8Array(S * S * 4), sx = new Float32Array(G * G), sy = new Float32Array(G * G), own = new Int32Array(G * G), H = G / 2;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    let ci = i, cj = j, turns = 0;
    while (ci >= H || cj >= H) { const t = ci; ci = cj; cj = G - 1 - t; turns++; }   // (turned back a quarter at a time to the cell of the first quarter it is a turn of)
    let fx = 0.5 + 0.74 * (rnd(ci, cj, 1) - 0.5), fy = 0.5 + 0.74 * (rnd(ci, cj, 2) - 0.5);
    for (; turns > 0; turns--) { const t = fx; fx = 1 - fy; fy = t; }
    sx[j * G + i] = i + fx; sy[j * G + i] = j + fy; own[j * G + i] = cj * G + ci;
  }
  let row = 0;
  const slice = () => {
    const t0 = performance.now();
    for (; row < S / 2 && performance.now() - t0 < 4; row++) for (let col = 0; col < S / 2; col++) {
      const x = (col + 0.5) / C, y = (row + 0.5) / C, ci = Math.floor(x), cj = Math.floor(y);
      let best = 1e9, bi = 0, bj = 0, bx = 0, by = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const i = ci + di, j = cj + dj, k = ((j + G) % G) * G + (i + G) % G, qx = sx[k] + i - (i + G) % G - x, qy = sy[k] + j - (j + G) % G - y, d = qx * qx + qy * qy;
        if (d < best) { best = d; bi = i; bj = j; bx = qx; by = qy; }
      }
      let edge = 1e9;                                // how far to the nearest wall between this cell and a neighbour
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
        const i = ci + di, j = cj + dj;
        if (i === bi && j === bj) continue;
        const k = ((j + G) % G) * G + (i + G) % G, qx = sx[k] + i - (i + G) % G - x, qy = sy[k] + j - (j + G) % G - y, ex = qx - bx, ey = qy - by, l = Math.hypot(ex, ey);
        const d = ((bx + qx) * ex + (by + qy) * ey) / (2 * l);
        if (d < edge) edge = d;
      }
      const k = own[((bj + G) % G) * G + (bi + G) % G], oi = k % G, oj = (k - oi) / G, a = 6.2832 * rnd(oi, oj, 3), t = 0.35 + 0.65 * rnd(oi, oj, 4);
      const v0 = Math.round(127.5 + 127 * t * Math.cos(a)), v1 = Math.round(127.5 + 127 * t * Math.sin(a)), v2 = Math.round(255 * Math.min(1, edge / 0.5)), v3 = Math.floor(256 * rnd(oi, oj, 5));
      for (let q = 0, c = col, r = row; q < 4; q++) {  // this texel, and the three it turns to
        const o = (r * S + c) * 4; px[o] = v0; px[o + 1] = v1; px[o + 2] = v2; px[o + 3] = v3;
        const t2 = c; c = S - 1 - r; r = t2;
      }
    }
    if (row < S / 2) setTimeout(slice, 0); else done(px);
  };
  setTimeout(slice, 0);
}
// The biomes, from the land cover's classes (terrain.CLASS), softened a little so that one kind of country runs
// into the next; the points on a face's edges are left as they are, so that neighbouring faces still agree there.
function biomes(cover, earth){
  const { data, w, h } = cover, M = h, raw = new Uint8Array(w * h * 4), out = new Uint8Array(w * h * 4);
  // (The islands' finer ground — earth.patches: see /terrain.js — lies where the grid has sea, and so no kind of
  // country: each patch's own kind is written over the sea points of its rectangle.)
  const kind = new Uint8Array(data), hp = earth && earth.patches && earth.grids && earth.grids.rgba ? earth.grids.rgba.data : null;
  if (hp) for (const p of earth.patches) for (let j = p.j0; j <= p.j0 + p.hj; j++) for (let i = p.i0; i <= p.i0 + p.wi; i++) {
    const k = j * w + p.f * M + i;
    if (hp[k * 4] * 256 + hp[k * 4 + 1] - 12000 <= 0) kind[k] = p.cls;
  }
  for (let k = 0; k < w * h; k++) {
    const c = kind[k], o = k * 4;
    raw[o] = c === 3 ? 255 : 0; raw[o + 1] = c === 4 || c === 5 ? 255 : 0; raw[o + 2] = c === 9 ? 255 : c === 8 ? 191 : c === 2 ? 0 : 128; raw[o + 3] = c === 6 ? 255 : 0;
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const fi = i % M, o = (j * w + i) * 4;
    if (fi === 0 || fi === M - 1 || j === 0 || j === h - 1) { for (let c = 0; c < 4; c++) out[o + c] = raw[o + c]; continue; }
    for (let c = 0; c < 4; c++) out[o + c] = (4 * raw[o + c] + 2 * (raw[o - 4 + c] + raw[o + 4 + c] + raw[o - 4 * w + c] + raw[o + 4 * w + c]) + raw[o - 4 * w - 4 + c] + raw[o - 4 * w + 4 + c] + raw[o + 4 * w - 4 + c] + raw[o + 4 * w + 4 + c] + 8) >> 4;
  }
  return out;
}
// The clouds over the whole planet, a few thousand places at a time: done(pixels) when the last is in.
const CN = 192;
function clouds(sky, done){
  const M = CN + 1, W6 = 6 * M, px = new Uint8Array(W6 * M), r = sky.radius - sky.sea + sky.layer.base + 0.65, still = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  let k = 0;
  const slice = () => {
    const t0 = performance.now(), W = sky.wind || still;                        // (the wind's turn now: a place in the clouds' frame is over a different place on the planet each time)
    for (; k < W6 * M && ((k & 127) || performance.now() - t0 < 3); k++) {
      const col = k % W6, j = (k - col) / W6, f = Math.floor(col / M), a = 2 * (col - f * M) / CN - 1, b = 2 * j / CN - 1, n = f & 1 ? -1 : 1;
      const ux = f < 2 ? n : f < 4 ? b : a, uy = f < 2 ? a : f < 4 ? n : b, uz = f < 2 ? b : f < 4 ? a : n, l = r / Math.hypot(ux, uy, uz);
      px[k] = Math.round(255 * sky.density((W[0] * ux + W[1] * uy + W[2] * uz) * l, (W[3] * ux + W[4] * uy + W[5] * uz) * l, (W[6] * ux + W[7] * uy + W[8] * uz) * l));
    }
    if (k < W6 * M) setTimeout(slice, 0); else done(px, W6, M);
  };
  setTimeout(slice, 0);
}
// The middle third of the lights' picture, kept for whoever asks where the sea ice is, once it has come.
let ice = null;
function seaIce(x, y, z, band){
  if (!ice) return band ? -1 : 0;
  const { data, w, n } = ice, ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  let f, u, v;                                          // which face, and where on it: as terrain.js finds a place
  if (ax >= ay && ax >= az) { if (x > 0) { f = 0; u = -z / x; v = y / x; } else { f = 1; u = -z / x; v = -y / x; } }
  else if (ay >= az) { if (y > 0) { f = 2; u = x / y; v = -z / y; } else { f = 3; u = -x / y; v = -z / y; } }
  else if (z > 0) { f = 4; u = x / z; v = y / z; } else { f = 5; u = x / z; v = -y / z; }
  const s = (Math.atan(u) / (Math.PI / 2) + 0.5) * n, t = (Math.atan(v) / (Math.PI / 2) + 0.5) * n, i = Math.min(s | 0, n - 1), j = Math.min(t | 0, n - 1), fx = s - i, fy = t - j;
  const o = (((band || 1) * (n + 1) + j) * w + f * (n + 1) + i) * 4, a = data[o], b = data[o + 4], c = data[o + 4 * w], d = data[o + 4 * w + 4];
  return (a + (b - a) * fx + (c - a + (a - b - c + d) * fx) * fy) / 255;
}
// The rivers' cells, ready for the GPU (red, green, blue: see above), each cell with no river told in its blue what is
// near it — 251, a river in one of the eight cells round it; 252, a lake's shore within three quarters of a cell of one
// of its corners; 253, both — so that the ground's shader need look no further than a place's own cell over most of
// the land. cells: the rivers' picture; lk: the lights' (its lowest third, the lakes). A face at a time.
let rivers = () => {};
function near(cells, lk, done){
  const { data, w, h } = cells, M = h, n = M - 1, px = new Uint8Array(w * h * 4), L = lk.data, lo = 2 * M * lk.w * 4;
  let f = 0;
  const face = () => {
    const cell = (ci, cj) => { if (ci < 0 || cj < 0 || ci > n - 1 || cj > n - 1) return null; const q = (cj * w + f * M + ci) * 4; return data[q] ? [data[q], data[q + 1], data[q + 2]] : null; };
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const c = j * w + f * M + i, o = c * 4;
      px[o] = data[o]; px[o + 1] = data[o + 1]; px[o + 2] = data[o + 2];
      if (px[o] && i < n && j < n) px[o + 3] = wayIn(cell, i, j, 0) + (px[o + 1] ? 16 * wayIn(cell, i, j, 1) : 0);   // (the ways the river is going at its crossings)
      if (px[o] || i >= n || j >= n) continue;
      let r = 0;
      for (let dj = -1; dj <= 1 && !r; dj++) for (let di = -1; di <= 1; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < n && b < n && data[(b * w + f * M + a) * 4]) { r = 1; break; } }
      const q = lo + c * 4, lake = Math.min(L[q], L[q + 4], L[q + 4 * w], L[q + 4 * w + 4]) < 252;
      px[o + 2] = lake ? (r ? 253 : 252) : r ? 251 : 0;
    }
    if (++f < 6) setTimeout(face, 0); else done(px);
  };
  setTimeout(face, 0);
}
// What the mountains do to the light, a few thousand places at a time: done(pixels) when the last is in. Three
// pictures one above another, each a grid half as fine as terrain.js's (193 points to a face's edge, laid out as its
// pictures are). The first two: how high the ground stands against the sky looking along the parallel one way, and
// the other — the sine of that angle, 255 for 0.5. The sun stands over the equator (ship.js: TILT is 0), so it rises
// and sets along the parallel everywhere, and a place is in a mountain's shadow while the sun is lower than that.
// The third: the lie of the land — how far a place stands above (over 128) or below the country a few cells round
// it. R: the planet's radius in units; up: units of drawn height to a metre of real height.
const HN = 192, HMAX = 0.5;
const FACES = [[[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]]];
function horizons(T, R, up, done){
  const M = HN + 1, W6 = 6 * M, px = new Uint8Array(W6 * M * 3).fill(128, W6 * M * 2), E = T.earth;
  // how far to look, in steps that lengthen: to 34 units off, beyond which this small world's curve hides any mountain
  const steps = []; for (let s = 0.45; s < 34; s *= 1.16) steps.push([Math.cos(s / R), Math.sin(s / R)]);
  const rc = Math.cos(0.9 / R), rs = Math.sin(0.9 / R);   // (the country round a place: a ring 0.9 units off)
  let k = 0;
  const slice = () => {
    const t0 = performance.now();
    for (; k < W6 * M && ((k & 31) || performance.now() - t0 < 3); k++) {
      const col = k % W6, j = (k - col) / W6, f = Math.floor(col / M), i = col - f * M, F = FACES[f], ta = Math.tan((i / HN - 0.5) * Math.PI / 2), tb = Math.tan((j / HN - 0.5) * Math.PI / 2);
      let x = F[0][0] * ta + F[1][0] * tb + F[2][0], y = F[0][1] * ta + F[1][1] * tb + F[2][1], z = F[0][2] * ta + F[1][2] * tb + F[2][2];
      const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;                     // the place, in the true Earth's axes
      const el = Math.hypot(x, z);
      if (el < 0.05) continue;                                                  // (at the poles there is no along-the-parallel)
      const ex = z / el, ez = -x / el;                                          // along the parallel: the pole crossed with the place
      const h0 = R + Math.max(E.height(x, y, z), 0) * up;
      for (let side = 0; side < 2; side++) {
        const sg = side ? -1 : 1; let best = 0;
        for (let s = 0; s < steps.length; s++) {
          const c = steps[s][0], sn = steps[s][1] * sg, hq = R + Math.max(E.height(x * c + ex * sn, y * c, z * c + ez * sn), 0) * up;
          const rise = hq * c - h0, run = hq * steps[s][1], sine = rise / Math.hypot(rise, run);
          if (sine > best) best = sine;
        }
        px[(side * M + j) * W6 + col] = Math.min(255, Math.round(255 * best / HMAX));
      }
      // the lie of the land: the place's height against the mean of eight places on a ring round it
      const nx = -y * x / el, ny = el, nz = -y * z / el; let mean = 0;       // (toward the pole, along the meridian)
      for (let q = 0; q < 8; q++) {
        const ca = Math.cos(q * Math.PI / 4), sa = Math.sin(q * Math.PI / 4), tx = ex * ca + nx * sa, ty = ny * sa, tz = ez * ca + nz * sa;
        mean += Math.max(E.height(x * rc + tx * rs, y * rc + ty * rs, z * rc + tz * rs), 0);
      }
      px[(2 * M + j) * W6 + col] = Math.max(0, Math.min(255, Math.round(128 + 127 * (h0 - R - mean / 8 * up) / 0.8)));
    }
    if (k < W6 * M) setTimeout(slice, 0); else done(px);
  };
  setTimeout(slice, 0);
}
// Whether a place is in a lake as the ground's shader draws one (realShade's fresh water: the real lakes of the
// lights' picture, and the lakes the land cover tells of, by the thresholds it draws with; not the rivers): 0, no;
// 1, open water; 2, a lake frozen over (where the shader's snow lies: here without its ragged edge).
// How far a place is from a river's bank: the ground's shader's own reading of the rivers' picture (riverAt, riverOf
// and onEdge in /ship.js's SURFACE: which see), without the small bend it gives each river.
let water = null;
const onEdge = p => { p *= 0.0625; return p < 1 ? [p, 0] : p < 2 ? [1, p - 1] : p < 3 ? [3 - p, 1] : [0, 4 - p]; };
const toLine = (qx, qy, a, b) => { const abx = b[0] - a[0], aby = b[1] - a[1], aqx = qx - a[0], aqy = qy - a[1], t = Math.min(1, Math.max(0, (aqx * abx + aqy * aby) / Math.max(abx * abx + aby * aby, 1e-6))); return Math.hypot(aqx - abx * t, aqy - aby * t); };
// (the course across a cell is a curve that runs at each edge the way the river is going there: as riverOf and toCurve in the shader)
// farOf: where, in its cell, the river that crosses at one of a cell's crossings leads (which: 0, 1 for its first two): its other
// crossing, the cell's middle where it rises or ends, or the meeting where rivers meet. k: what the cell holds.
const farOf = (k, which) => { const wide = Math.floor(k[2] / 80), third = k[2] - 80 * wide, a = onEdge(k[0] - 1), b = k[1] < 0.5 ? [0.5, 0.5] : onEdge(k[1] - 1); if (third > 0.5) { const c = onEdge(third - 1); return [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3]; } return which ? a : b; };
// wayIn: the way a river is going, into the cell (ci, cj), at its crossing `which` (0 or 1): one of sixteen ways round (0: toward
// +x; 4: toward +y). It is the line from the far end of the river in the cell beyond that edge to this cell's own far end, so that
// the two cells are told the same line and the course has no corner between them; where the cell beyond holds no river at that
// crossing, the river's own line across this cell; and where the crossing is the third of a meeting beyond (whose third river
// runs straight to its meeting), that river's line. cell(i, j): what a cell holds, or null.
function wayIn(cell, ci, cj, which){
  const k = cell(ci, cj), p = (which ? k[1] : k[0]) - 1, e = onEdge(p), s = p * 0.0625, n = s < 1 ? [0, 1] : s < 2 ? [-1, 0] : s < 3 ? [0, -1] : [1, 0], own = farOf(k, which);
  let vx = own[0] - e[0], vy = own[1] - e[1];
  const k2 = cell(ci - n[0], cj - n[1]);
  if (k2) {
    const x = [e[0] + n[0], e[1] + n[1]], t2 = k2[2] - 80 * Math.floor(k2[2] / 80), at = q => (q[0] - x[0]) * (q[0] - x[0]) + (q[1] - x[1]) * (q[1] - x[1]) < 0.001;
    if (t2 > 0.5 && at(onEdge(t2 - 1))) { const m = farOf(k2, 0); vx = x[0] - m[0]; vy = x[1] - m[1]; }
    else { const w2 = at(onEdge(k2[0] - 1)) ? 0 : k2[1] > 0.5 && at(onEdge(k2[1] - 1)) ? 1 : -1; if (w2 >= 0) { const f2 = farOf(k2, w2); vx -= f2[0] - x[0]; vy -= f2[1] - x[1]; } }
  }
  const flip = vx < 0 || (vx === 0 && vy < 0), q = Math.round(Math.atan2(flip ? -vy : vy, flip ? -vx : vx) / (Math.PI / 8));   // (rounded on one side of the line, so that the two cells get ways exactly opposite)
  return (q + (flip ? 8 : 0) + 16) % 16;
}
const NONE = [0, 0], way16 = n => [Math.cos(n * 0.3926991), Math.sin(n * 0.3926991)];
const toCurve = (qx, qy, a, ta, b, tb) => { const abx = b[0] - a[0], aby = b[1] - a[1], l = 0.36 * Math.hypot(abx, aby) + 0.04, c1x = a[0] + ta[0] * l, c1y = a[1] + ta[1] * l, c2x = b[0] + tb[0] * l, c2y = b[1] + tb[1] * l;
  const Ax = abx + 3 * (c1x - c2x), Ay = aby + 3 * (c1y - c2y), Bx = 3 * (a[0] - 2 * c1x + c2x), By = 3 * (a[1] - 2 * c1y + c2y), Cx = 3 * (c1x - a[0]), Cy = 3 * (c1y - a[1]);
  let t = 0.1, dn = 9;
  for (let i = 0; i < 5; i++) { const u = 0.1 + 0.2 * i, px = ((Ax * u + Bx) * u + Cx) * u + a[0] - qx, py = ((Ay * u + By) * u + Cy) * u + a[1] - qy, e = px * px + py * py; if (e < dn) { dn = e; t = u; } }
  for (let i = 0; i < 2; i++) { const px = ((Ax * t + Bx) * t + Cx) * t + a[0] - qx, py = ((Ay * t + By) * t + Cy) * t + a[1] - qy, vx = (3 * Ax * t + 2 * Bx) * t + Cx, vy = (3 * Ay * t + 2 * By) * t + Cy; t = Math.min(1, Math.max(0, t - (px * vx + py * vy) / Math.max(vx * vx + vy * vy, 1e-6))); }
  return Math.hypot(((Ax * t + Bx) * t + Cx) * t + a[0] - qx, ((Ay * t + By) * t + Cy) * t + a[1] - qy); };
function riverOf(qx, qy, kr, kg, kb, ci, cj, cell){
  const wide = Math.floor(kb / 80), third = kb - 80 * wide, a = onEdge(kr - 1), ta = way16(wayIn(cell, ci, cj, 0));
  let r;
  if (kg < 0.5) r = toCurve(qx, qy, a, ta, [0.5, 0.5], NONE);
  else {
    const b = onEdge(kg - 1), tb = way16(wayIn(cell, ci, cj, 1));
    if (third < 0.5) r = toCurve(qx, qy, a, ta, b, tb);
    else { const c = onEdge(third - 1), m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3], l = Math.max(Math.hypot(m[0] - c[0], m[1] - c[1]), 1e-4); r = Math.min(toCurve(qx, qy, a, ta, m, NONE), toCurve(qx, qy, b, tb, m, NONE), toCurve(qx, qy, c, [(m[0] - c[0]) / l, (m[1] - c[1]) / l], m, NONE)); }
  }
  return r - (0.060 + 0.035 * wide);
}
function river(x, y, z){
  if (!water) return 9;
  const { data, w } = water, n = 384, ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  let f, u, v;                                          // which face, and where on it: as seaIce finds a place
  if (ax >= ay && ax >= az) { if (x > 0) { f = 0; u = -z / x; v = y / x; } else { f = 1; u = -z / x; v = -y / x; } }
  else if (ay >= az) { if (y > 0) { f = 2; u = x / y; v = -z / y; } else { f = 3; u = -x / y; v = -z / y; } }
  else if (z > 0) { f = 4; u = x / z; v = y / z; } else { f = 5; u = x / z; v = -y / z; }
  const s = (Math.atan(u) / (Math.PI / 2) + 0.5) * n, t = (Math.atan(v) / (Math.PI / 2) + 0.5) * n, i = Math.min(s | 0, n - 1), j = Math.min(t | 0, n - 1);
  const cell = (ci, cj) => { if (ci < 0 || cj < 0 || ci > n - 1 || cj > n - 1) return null; const o = (cj * w + f * (n + 1) + ci) * 4; return data[o] ? [data[o], data[o + 1], data[o + 2]] : null; };
  const at = (ci, cj) => { const k = cell(ci, cj); return k ? riverOf(s - ci, t - cj, k[0], k[1], k[2], ci, cj, cell) : 9; };
  const qx = s - i, qy = t - j, sx = qx >= 0.5 ? 1 : -1, sy = qy >= 0.5 ? 1 : -1, nx = Math.min(qx, 1 - qx), ny = Math.min(qy, 1 - qy);
  let r = at(i, j);
  if (nx < 0.17) r = Math.min(r, at(i + sx, j));       // the cells beside, where it is near enough to them for their river to reach it
  if (ny < 0.17) r = Math.min(r, at(i, j + sy));
  if (Math.max(nx, ny) < 0.17) r = Math.min(r, at(i + sx, j + sy));
  return r;
}
let land = null;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function snowAt(x, y, z, m){                          // (as realShade has the snow, once the real snow's picture has come: see there)
  const lat = Math.abs(y) / Math.hypot(x, y, z), days = seaIce(x, y, z, 4), line = 5200 - 4200 * ss(0.30, 0.90, lat) + 2400 * (1 - ss(0.25, 0.75, days)) * ss(0.15, 0.45, lat);
  return Math.max(ss(line - 400, line + 500, m), ss(0.30, 0.60, days));
}
function lake(x, y, z){
  if (!ice || !land) return 0;
  const m = land.earth.height(x, y, z);
  if (m <= 0) return 0;                                 // (the sea, or a lake that lies at or under the sea's own level, such as the Dead Sea or the IJsselmeer, which is drawn as sea)
  land.earth.cover(x, y, z);
  if (!(seaIce(x, y, z, 2) < 0.5 || land.earth.weights[0] > 0.6)) return 0;
  return snowAt(x, y, z, m) > 0.62 ? 2 : 1;
}
function make(gl, T, units, sky, opt){
  land = T;
  let got = 0, shaded = false, lit = false, tinted = false, since = 0;
  let noHue = false, noLights = false, noWaters = false;   // a picture that cannot be had (its file is not there, or it came and cannot be read): nothing waits for it, see whole
  const tex = (unit, fmt, w, h, data, mips) => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt, w, h, 0, fmt, gl.UNSIGNED_BYTE, data);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (!mips) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    gl.activeTexture(gl.TEXTURE0);
    return t;
  };
  const detail = tex(units[0], gl.RGBA, 1, 1, new Uint8Array([128, 128, 128, 128]), false);
  let biome = tex(units[1], gl.RGBA, 1, 1, new Uint8Array([0, 0, 128, 0]), false), bpx = null, cpx = null;
  let riversIn = units[4] === undefined;                 // the rivers' picture has gone to the GPU (or there is none to wait for)
  const lights = tex(units[2], gl.LUMINANCE, 1, 1, new Uint8Array([0]), false);
  facets(px => {
    gl.deleteTexture(detail);
    tex(units[0], gl.RGBA, S, S, px, true);
    const an = gl.getExtension("EXT_texture_filter_anisotropic");
    if (an) { gl.activeTexture(gl.TEXTURE0 + units[0]); gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT))); gl.activeTexture(gl.TEXTURE0); }
    got++;
  });
  // The land's true colour, when it has come, goes under the biomes in the same picture (its 1158 by 193 at the left
  // of 193 more rows), so that the ground's shader has it without another picture to read.
  const both = () => {
    if (!bpx || !cpx || tinted) return;
    const w = 2310, h = 385, ch = 193, cw = 1158, all = new Uint8Array(w * (h + ch) * 4);
    all.set(bpx, 0);
    for (let j = 0; j < ch; j++) all.set(cpx.subarray(j * cw * 4, (j + 1) * cw * 4), ((h + j) * w) * 4);
    gl.deleteTexture(biome); biome = tex(units[1], gl.RGBA, w, h + ch, all, false); tinted = true; since = performance.now();
  };
  setTimeout(() => { const c = T.earth.grids.cover, px = biomes(c, T.earth); gl.deleteTexture(biome); biome = tex(units[1], gl.RGBA, c.w, c.h, px, false); bpx = px; got++; both(); }, 0);
  // The sea in that picture is near black. Read smoothly, land by a coast would take half its colour from it: so the
  // land's colour is first spread three points out over the sea's, each from the land points round it (never across
  // from one face of the world to the next). The sea itself is not coloured from this picture.
  const ashore = (px, w, h, fw, then) => {
    const wet = new Uint8Array(w * h); let edge = [], pass = 0;
    const round = (k, f) => { const x = k % w, y = (k - x) / w, x0 = x - x % fw; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const u = x + dx, v = y + dy; if ((dx || dy) && u >= x0 && u < x0 + fw && v >= 0 && v < h) f(v * w + u); } };
    const step = () => {                                   // (a slice at a time, so that no frame waits long for it)
      if (pass === 0) {
        for (let k = 0, i = 0; k < w * h; k++, i += 4) wet[k] = px[i + 2] >= px[i] && px[i + 2] >= px[i + 1] && px[i] < 60 ? 1 : 0;
        for (let k = 0; k < w * h; k++) if (wet[k]) { const x = k % w, x0 = x - x % fw, l = x > x0, r = x < x0 + fw - 1, u = k >= w, dn = k < w * (h - 1);   // (the sea's points that touch land)
          if ((l && !wet[k - 1]) || (r && !wet[k + 1]) || (u && (!wet[k - w] || (l && !wet[k - w - 1]) || (r && !wet[k - w + 1]))) || (dn && (!wet[k + w] || (l && !wet[k + w - 1]) || (r && !wet[k + w + 1])))) edge.push(k); }
        for (const k of edge) wet[k] = 2;
      } else {
        const next = [], got = new Float32Array(edge.length * 3);
        edge.forEach((k, j) => { let r = 0, g = 0, b = 0, c = 0; round(k, n => { if (!wet[n]) { r += px[n * 4]; g += px[n * 4 + 1]; b += px[n * 4 + 2]; c++; } }); got[j * 3] = r / c; got[j * 3 + 1] = g / c; got[j * 3 + 2] = b / c; });
        edge.forEach((k, j) => { px[k * 4] = got[j * 3]; px[k * 4 + 1] = got[j * 3 + 1]; px[k * 4 + 2] = got[j * 3 + 2]; });
        for (const k of edge) wet[k] = 0;
        for (const k of edge) round(k, n => { if (wet[n] === 1) { wet[n] = 2; next.push(n); } });
        edge = next;
      }
      if (++pass > 3) then(); else setTimeout(step, 0);
    };
    step();
  };
  const cm = new Image();
  cm.onload = () => { try { if (cm.width !== 1158 || cm.height !== 193) { noHue = true; return; } const cv = document.createElement("canvas"); cv.width = cm.width; cv.height = cm.height; const c2 = cv.getContext("2d"); c2.drawImage(cm, 0, 0); const px = c2.getImageData(0, 0, cm.width, cm.height).data; setTimeout(() => ashore(px, cm.width, cm.height, 193, () => { cpx = px; both(); }), 0); } catch (e) { noHue = true; } };
  cm.onerror = () => { noHue = true; };
  cm.src = SCRIPT_DIR + "terrain/colour.png";
  // the night lights: a grey picture, a point of the grid to a pixel
  const im = new Image();
  im.onload = () => {
    gl.deleteTexture(lights);
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + units[2]); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, im);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    lit = true;
    try { const cv = document.createElement("canvas"); cv.width = im.width; cv.height = im.height; const c2 = cv.getContext("2d"); c2.drawImage(im, 0, 0); ice = { data: c2.getImageData(0, 0, im.width, im.height).data, w: im.width, n: 384 }; rivers(); } catch (e) { noWaters = true; }   // (the lights are in; the lakes in them cannot be read, so there will be no rivers)
  };
  im.onerror = () => { noLights = true; };                 // (and with it the rivers, which are made ready with the lakes this picture holds)
  im.src = SCRIPT_DIR + "terrain/lights.png";
  // the rivers: a picture in colours, a cell of the grid to a pixel, read as it is (never smoothed). Before it goes
  // to the GPU every cell with no river is told what is near it (see near), for which the lakes must have come too.
  if (units[4] !== undefined) {
    const none = tex(units[4], gl.RGBA, 1, 1, new Uint8Array([0, 0, 0, 0]), false), wm = new Image();
    let cells = null, sent = false;
    rivers = () => {
      if (sent || !cells || !ice) return;
      sent = true;
      near(cells, ice, px => {
        gl.deleteTexture(none); tex(units[4], gl.RGBA, cells.w, cells.h, px, false); riversIn = true;
        gl.activeTexture(gl.TEXTURE0 + units[4]); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.activeTexture(gl.TEXTURE0);
      });
    };
    wm.onload = () => { try { const cv = document.createElement("canvas"); cv.width = wm.width; cv.height = wm.height; const c2 = cv.getContext("2d"); c2.drawImage(wm, 0, 0); cells = { data: c2.getImageData(0, 0, wm.width, wm.height).data, w: wm.width, h: wm.height }; water = cells; rivers(); } catch (e) { noWaters = true; } };
    wm.onerror = () => { noWaters = true; };
    wm.src = SCRIPT_DIR + "terrain/waters.png";
  }
  // The clouds' picture and, under it, the three of the mountains: one picture four layouts high. Where the sky keeps
  // the clouds' part itself, fresh, on the GPU (sky.cloudPicture, of that height: see /sky-flight.js), that texture is
  // used, and only the mountains' rows are written into it; else the whole is made here, grey, the clouds' part by
  // asking the sky place by place, and sent again as each part is done.
  const band = 6 * (CN + 1) * (CN + 1), all = new Uint8Array(4 * band), sees = () => sky && sky.cloudPicture && sky.cloudPictureRows === 4 * (CN + 1) ? sky.cloudPicture : null;
  let theirs = sees(), cloud = theirs ? null : tex(units[3], gl.LUMINANCE, 1, 1, new Uint8Array([0]), false);
  const put = () => {
    if (!theirs) { gl.deleteTexture(cloud); cloud = tex(units[3], gl.LUMINANCE, 6 * (CN + 1), 4 * (CN + 1), all, false); return; }
    const px = new Uint8Array(3 * band * 4); for (let k = 0; k < 3 * band; k++) { const v = all[band + k]; px[4 * k] = px[4 * k + 1] = px[4 * k + 2] = v; px[4 * k + 3] = 255; }
    gl.activeTexture(gl.TEXTURE0 + units[3]); gl.bindTexture(gl.TEXTURE_2D, theirs);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, CN + 1, 6 * (CN + 1), 3 * (CN + 1), gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.activeTexture(gl.TEXTURE0);
  };
  all.fill(128, 3 * band);                             // (the lie of the land: level, until it is known)
  if (theirs) { put(); shaded = true; }
  else if (sky && sky.density) clouds(sky, px => { all.set(px, 0); put(); shaded = true; });
  const adopt = () => { if (!theirs && (theirs = sees())) { gl.deleteTexture(cloud); cloud = null; put(); shaded = true; } };   // (the sky's own picture, if it comes later than this was made)
  if (opt && opt.R && T.earth && T.earth.height) horizons(T, opt.R, opt.up, px => { all.set(px, band); put(); });
  return { ready: () => got === 2, whole: () => got === 2 && (lit || noLights) && (tinted || noHue) && (riversIn || noWaters || noLights), shade: () => (adopt(), shaded), lit: () => lit, tint: () => tinted, hue: () => { if (!tinted) return 0; const t = Math.min((performance.now() - since) / 2500, 1); return Math.max(t * t * (3 - 2 * t), 1e-3); } };   // (hue: how far the land close to has turned to its true colour, 0 to 1 over 2.5 s)
}
window.earthLife = { make, seaIce: (x, y, z) => seaIce(x, y, z, 0), lake, river, snow: (x, y, z) => seaIce(x, y, z, 4) };
})();
