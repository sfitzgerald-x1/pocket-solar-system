// terrain.js — the real Earth and the real Moon, small: heights, land cover and brightness on a cube, for the
// game. Plain JavaScript, no dependencies. Nothing is fetched until terrain.load() is called.
// (And, each only when it is asked for by name — terrain.loadWorld("mars") — the real Mercury, Venus and Mars.)
//
// ── Data and credit ──────────────────────────────────────────────────────────
// Every input is open data whose terms allow redistribution; none of it comes from Google.
//   Earth heights and sea depths: NOAA National Centers for Environmental Information, ETOPO 2022 Global Relief
//     Model, v1, 60 arc-second ice-surface grid. doi:10.25921/fd45-gt74 ·
//     https://www.ncei.noaa.gov/products/etopo-global-relief-model · CC0 1.0 (public domain dedication).
//     ETOPO gives the beds of the largest lakes, not their water: inside the outlines of Lakes Superior, Michigan,
//     Huron, Erie, Ontario, Baikal and Okeechobee, Baker Lake and Lagoa Mirim (Natural Earth 1:50m lakes, public
//     domain), and at one point of Lagoa Mirim's bed just outside its outline, every height under the lake's
//     surface is raised to it, the surfaces' heights being Wikidata's (elevation above sea level, CC0) and
//     Okeechobee's the height of ETOPO's own shore.
//   Earth land cover: NASA MODIS/Terra+Aqua Land Cover Type Yearly L3 Global 500 m, MCD12Q1 v061 (IGBP classes, year
//     2022), doi:10.5067/MODIS/MCD12Q1.061; and greenness: NASA MODIS/Terra Vegetation Indices Monthly L3 Global 1 km,
//     MOD13A3 (NDVI, the twelve months of 2022), doi:10.5067/MODIS/MOD13A3.061; both as served by NASA Global Imagery
//     Browse Services (GIBS), https://gibs.earthdata.nasa.gov, part of NASA's Earth Science Data and Information System.
//     https://www.earthdata.nasa.gov/engage/open-data-services-software-policies/data-use-guidance · CC0 1.0.
//     We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of
//     NASA's Earth Science Data and Information System (ESDIS).
//   Moon heights and brightness: NASA's Scientific Visualization Studio, CGI Moon Kit (SVS 4720, 2019): displacement
//     map ldem_16 from the Lunar Orbiter Laser Altimeter and colour map lroc_color_poles from the Lunar Reconnaissance
//     Orbiter Camera wide-angle mosaic. https://svs.gsfc.nasa.gov/4720 · public domain; credit NASA's Scientific
//     Visualization Studio.
//   Mars heights: Mars Orbiter Laser Altimeter (MOLA) Mission Experiment Gridded Data Record, topography at 16
//     pixels a degree (megt90n000eb, v2.0, 2003), NASA Mars Global Surveyor, MOLA Science Team (D. E. Smith et
//     al.), from the NASA Planetary Data System Geosciences Node.
//     https://pds-geosciences.wustl.edu/missions/mgs/megdr.html · public domain (the USGS's copy of the same data
//     is marked CC0). Mars brightness: Viking Orbiter global colour mosaic (925 m), NASA/JPL/USGS Astrogeology
//     Science Center. https://astrogeology.usgs.gov/search/map/mars_viking_global_color_mosaic_925m · public domain.
//   Venus heights: Magellan Global Topography Data Record (GTDR), 4641 m, version 2 (1997), NASA/JPL Magellan Team
//     (P. G. Ford, G. H. Pettengill), from USGS Astrogeology Science Center.
//     https://astrogeology.usgs.gov/search/map/venus_magellan_global_topography_4641m · public domain; cite the
//     authors. Magellan left 2.6 % of the planet unmeasured (most of it near the poles): there the ground is the
//     smoothest surface that meets the measured ground round each gap, and is not data.
//   Mercury heights: MESSENGER global digital elevation model, 665 m, v2 (K. J. Becker et al., 2016), USGS
//     Astrogeology Science Center, NASA, Johns Hopkins University Applied Physics Laboratory, Carnegie Institution
//     for Science, Arizona State University.
//     https://astrogeology.usgs.gov/search/map/mercury_messenger_global_dem_665m · no constraint; cite the authors.
//     Mercury brightness: MESSENGER MDIS global colour mosaic MD3 (665 m), its 750 nm band; NASA/Johns Hopkins
//     University Applied Physics Laboratory/Carnegie Institution of Washington, from USGS Astrogeology Science Center.
//     https://astrogeology.usgs.gov/search/map/mercury_messenger_mdis_basemap_md3_color_global_mosaic_665m · no
//     constraint; cite the authors.
//
// ── The frame ────────────────────────────────────────────────────────────────
// Each world is sampled by a direction from its centre, in axes fixed in the body: +Y is the north pole; latitude 0,
// longitude 0 is +X; x = cos(lat) cos(lon), y = sin(lat), z = -cos(lat) sin(lon), east longitude positive. (Looking at
// the globe from outside with north up, east is on the right.) On the Moon latitude 0, longitude 0 (+X) is the middle
// of the near side, the point that faces Earth; +Y is its north pole; the far side is -X. The direction need not be
// of length 1.
//
// ── The API ──────────────────────────────────────────────────────────────────
//   terrain.load()                 starts fetching terrain/earth.bin and terrain/moon.bin; returns a Promise that settles
//                                  when both are decoded (it resolves to terrain). Calling it again returns the same
//                                  Promise. The files are decoded in a Worker, off the main thread.
//   terrain.ready                  true once both worlds are decoded. Until then every sampler returns 0.
//   terrain.earth.height(x, y, z)  metres above sea level, negative under the sea; bilinear between grid points.
//   terrain.earth.cover(x, y, z)   the land-cover class (a number, below) that weighs most there; it also leaves the
//                                  blend in terrain.earth.weights, a Float32Array indexed by class that sums to 1.
//   terrain.earth.green(x, y, z)   0..1, how green the land is in its growing season (0 bare, 1 dense forest).
//   terrain.earth.heights(xyz, out, count)   the same for many places at once: xyz holds count directions (x, y, z
//                                  each, packed), out takes the metres. terrain.moon.heights is its twin. Use typed
//                                  arrays; a loop over these allocates nothing at all.
//   terrain.moon.height(x, y, z)   metres above the Moon's mean sphere, radius 1 737 400 m.
//   terrain.moon.albedo(x, y, z)   0..1 brightness as it should look on screen: the dark seas about 0.3 to 0.45, the
//                                  highlands about 0.6 to 0.75, fresh craters and their rays up to 1.
//   terrain.loadWorld(name)        "mercury", "venus" or "mars": fetches terrain/<name>.bin, once, and returns a Promise
//                                  of that world when it is decoded. Nothing of theirs is fetched otherwise.
//   terrain.mars.height(x, y, z)   metres above Mars's areoid (its "sea level": about a 3 389.5 km sphere);
//   terrain.mercury.height         metres above a 2 439.4 km sphere; terrain.venus.height: above a 6 051 km sphere
//                                  (its mean radius is 6 051.8 km, so its plains read about +800).
//   terrain.mars.albedo(x, y, z), terrain.mercury.albedo: 0..1 brightness as it should look on screen (Mars: dark
//                                  ground about 0.2 to 0.3, bright dust 0.4 to 0.55, polar ice 0.8 to 1). Venus has
//                                  none. Their grids are as the Moon's: grids.height, grids.albedo, grids.rgba.
//   terrain.fromLatLon(lat, lon, out)   degrees to a unit direction [x, y, z]; terrain.toLatLon(x, y, z, out) back.
// The samplers create no objects and may be called hundreds of thousands of times a frame. (A JavaScript engine may
// still box a returned fraction for a moment when it does not inline the call; the many-at-once form avoids even that.)
//
// Classes (terrain.CLASS): 0 WATER (a lake or inland sea, where the ground stands above sea level), 1 ICE (permanent
// snow and ice), 2 TUNDRA (cold ground: arctic and alpine, bare or low growth), 3 BOREAL (needleleaf forest, taiga),
// 4 FOREST (temperate broadleaf and mixed forest), 5 TROPICAL (evergreen rainforest), 6 SAVANNA (tropical grass with
// trees), 7 GRASS (grassland, steppe, farmland), 8 SCRUB (dry open shrubland), 9 DESERT (bare warm ground). Every grid
// point has a land class, also under the sea (the nearest land's), so a blend near a coast never mixes in "sea": the
// sea is wherever height <= 0.
//
// ── The grids, for the GPU ───────────────────────────────────────────────────
// Each grid is one image of six cube faces side by side: with n cells along a face's edge a face has n + 1 points each
// way, the image is w = 6 (n + 1) wide and h = n + 1 high, and point (i, j) of face f is at index j * w + f * (n + 1) + i.
// Its direction is normalize(U tan(a) + V tan(b) + N), a = (i / n - 0.5) pi / 2, b = (j / n - 0.5) pi / 2, with face
// axes [U, V, N] = terrain.FACES[f] (the same six faces, in the same order, as ship.js). Points lie ON the faces' edges
// and corners, where neighbouring faces hold equal values, so a face needs nothing from its neighbours: on the GPU use
// CLAMP_TO_EDGE and, within face f, texture coordinate u = (f * (n + 1) + 0.5 + s * n) / w, v = (0.5 + t * n) / h for
// s = a / (pi / 2) + 0.5 and t = b / (pi / 2) + 0.5 in 0..1 — LINEAR filtering then never reads another face.
//   terrain.earth.grids.height  { data: Float32Array, n, w, h }   metres
//   terrain.earth.grids.cover   { data: Uint8Array,   n, w, h }   class numbers (one byte each: sample with NEAREST)
//   terrain.earth.grids.green   { data: Uint8Array,   n, w, h }   0..255
//   terrain.earth.grids.rgba    { data: Uint8Array,   n, w, h }   4 bytes a point, every channel safe to filter LINEAR:
//                               R, G = height: metres = R * 256 + G - 12000 (bytes 0..255; in a shader, texel * 255.0,
//                               at highp); B = green; A = 255 on permanent ice, else 0.
//   terrain.moon.grids.height   { data: Float32Array, n, w, h }   metres
//   terrain.moon.grids.albedo   { data: Uint8Array,   n, w, h }   0..255 (on the heights' own grid: each has 384 cells to a face's edge, a point every 7.1 km)
//   terrain.moon.grids.rgba     { data: Uint8Array,   n, w, h }   R, G = height as above; B = albedo; A = 255. On the
//                               albedo's grid, the heights interpolated up to it.
// terrain.stats, after loading: for each world the bytes fetched, the milliseconds spent, and whether a Worker decoded it.
(function () {
  "use strict";

  // ── The decoder ────────────────────────────────────────────────────────────
  // A file is "TRN1", the length of a JSON header, the header, then one stream of bytes for each plane it lists. A
  // plane is whole numbers on the six-face grid, each coded as its difference from a guess made from the points
  // already decoded to its west and north, with an adaptive binary range coder. This function is also handed to a
  // Worker as text, so it uses nothing outside itself.
  function decodeWorld(buf) {
    const t0 = Date.now();
    const u8 = new Uint8Array(buf), dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x314e5254) throw new Error("terrain: not a TRN1 file");
    const hl = dv.getUint32(4, true);
    let txt = "";
    for (let i = 0; i < hl; i++) txt += String.fromCharCode(u8[8 + i]);
    const head = JSON.parse(txt);

    let ip = 0, code = 0, range = 0, PA = null, PB = null;
    function start(at, models) {
      ip = at + 1; code = 0;
      for (let i = 0; i < 4; i++) code = code * 256 + u8[ip++];
      range = 4294967295;
      PA = new Uint16Array(models).fill(32768); PB = new Uint16Array(models).fill(32768);
    }
    function bit(c) {                                  // one binary choice, its odds learnt at two speeds
      const pa = PA[c], pb = PB[c], bound = (range >>> 16) * ((pa + pb) >>> 1);
      let b;
      if (code < bound) { range = bound; PA[c] = pa + ((65536 - pa) >> 4); PB[c] = pb + ((65536 - pb) >> 7); b = 0; }
      else { code -= bound; range -= bound; PA[c] = pa - (pa >> 4); PB[c] = pb - (pb >> 7); b = 1; }
      while (range < 16777216) { range *= 256; code = code * 256 + u8[ip++]; }
      return b;
    }
    function raw() {                                   // one bit at even odds
      range = range >>> 1;
      let b = 0;
      if (code >= range) { code -= range; b = 1; }
      while (range < 16777216) { range *= 256; code = code * 256 + u8[ip++]; }
      return b;
    }
    // Numbers that vary smoothly: heights, greenness, brightness.
    function smooth(at, n) {
      const M = n + 1, W = 6 * M, out = new Int16Array(W * M);
      start(at, 224);
      let ps = 0;
      for (let f = 0; f < 6; f++) for (let j = 0; j < M; j++) {
        let o = j * W + f * M;
        for (let i = 0; i < M; i++, o++) {
          let w, nn, nw, ne;
          if (j === 0) { w = i ? out[o - 1] : 0; nn = nw = ne = w; }
          else { nn = out[o - W]; w = i ? out[o - 1] : nn; nw = i ? out[o - W - 1] : nn; ne = i < n ? out[o - W + 1] : nn; }
          const lo = w < nn ? w : nn, hi = w < nn ? nn : w;
          const guess = nw >= hi ? lo : nw <= lo ? hi : w + nn - nw;
          const act = Math.abs(w - nw) + Math.abs(nn - nw) + Math.abs(ne - nn);
          let c = act ? 32 - Math.clz32(act) : 0;
          if (c > 11) c = 11;
          let r = 0;
          if (bit(c)) {
            const neg = bit(12 + ps);
            let k = 0;
            while (k < 15 && bit(16 + c * 16 + k)) k++;
            let v = 1;
            if (k) { v = 2 | bit(208 + k); for (let q = 2; q <= k; q++) v = v * 2 + raw(); }
            r = neg ? -v : v; ps = neg ? 1 : 2;
          } else ps = 0;
          out[o] = guess + r;
        }
      }
      return out;
    }
    // Class numbers: usually the same as a neighbour's.
    function classes(at, n) {
      const M = n + 1, W = 6 * M, out = new Uint8Array(W * M);
      start(at, 416);
      for (let f = 0; f < 6; f++) for (let j = 0; j < M; j++) {
        let o = j * W + f * M;
        for (let i = 0; i < M; i++, o++) {
          let w, nn, nw, ne;
          if (j === 0) { w = i ? out[o - 1] : 0; nn = nw = ne = w; }
          else { nn = out[o - W]; w = i ? out[o - 1] : nn; nw = i ? out[o - W - 1] : nn; ne = i < n ? out[o - W + 1] : nn; }
          const fl = (w === nn ? 1 : 0) | (nn === nw ? 2 : 0) | (nn === ne ? 4 : 0);
          let v;
          if (!bit(w * 8 + fl)) v = w;
          else if (nn !== w && !bit(128 + fl)) v = nn;
          else if (ne !== w && ne !== nn && !bit(136 + fl)) v = ne;
          else if (nw !== w && nw !== nn && nw !== ne && !bit(144 + fl)) v = nw;
          else { let node = 1; for (let q = 0; q < 4; q++) node = node * 2 + bit(160 + w * 16 + node); v = node - 16; }
          out[o] = v;
        }
      }
      return out;
    }
    // A grid of n cells a face, made finer (N cells a face) by interpolating between its points.
    function finer(src, n, N, out) {
      const m = n + 1, w = 6 * m, M = N + 1, W = 6 * M;
      for (let f = 0; f < 6; f++) for (let j = 0; j < M; j++) {
        let t = j * n / N, j0 = Math.floor(t); if (j0 >= n) j0 = n - 1; t -= j0;
        for (let i = 0; i < M; i++) {
          let s = i * n / N, i0 = Math.floor(s); if (i0 >= n) i0 = n - 1; s -= i0;
          const o = j0 * w + f * m + i0, a = src[o], b = src[o + 1], c = src[o + w], d = src[o + w + 1];
          out[j * W + f * M + i] = a + (b - a) * s + (c - a + (a - b - c + d) * s) * t;
        }
      }
      return out;
    }

    const planes = {};
    let pos = 8 + hl, N = 0;
    for (const p of head.planes) {
      const data = p.kind === "class" ? classes(pos, p.n) : smooth(pos, p.n);
      if (ip > pos + p.bytes + 4) throw new Error("terrain: " + head.world + "." + p.name + " is cut short");
      planes[p.name] = { p, data }; pos += p.bytes;
      if (p.n > N) N = p.n;
    }
    const M = N + 1, W = 6 * M, out = { world: head.world, grids: {} }, keep = [];
    // heights: metres = c (a + b |c|), finest near sea level
    const hp = planes.height, hn = hp.p.n, hc = hp.data, qa = hp.p.q[0], qb = hp.p.q[1];
    const H = new Float32Array(hc.length);
    for (let i = 0; i < hc.length; i++) { const c = hc[i]; H[i] = c * (qa + qb * (c < 0 ? -c : c)); }
    out.grids.height = { data: H, n: hn, w: 6 * (hn + 1), h: hn + 1 };
    const HN = hn === N ? H : finer(H, hn, N, new Float32Array(W * M));
    // one byte a point: greenness or brightness, on the finest grid (a world may have neither: Venus, whose ground is not seen from outside)
    const bp = planes.green || planes.albedo, B = new Uint8Array(W * M);
    if (bp) {
      const bn = bp.p.n, bs = 255 / bp.p.max, b0 = new Float32Array(bp.data.length);
      for (let i = 0; i < b0.length; i++) b0[i] = bp.data[i] * bs;
      const bf = bn === N ? b0 : finer(b0, bn, N, new Float32Array(W * M));
      for (let i = 0; i < B.length; i++) B[i] = bf[i] + 0.5;
      out.grids[bp.p.name] = { data: B, n: N, w: W, h: M };
    }
    const C = planes.cover ? planes.cover.data : null;
    if (C) {
      if (planes.cover.p.n !== N) throw new Error("terrain: cover must be on the finest grid");
      out.grids.cover = { data: C, n: N, w: W, h: M };
    }
    const rgba = new Uint8Array(W * M * 4);
    for (let i = 0, o = 0; i < W * M; i++, o += 4) {
      let v = Math.round(HN[i]) + 12000;
      v = v < 0 ? 0 : v > 65535 ? 65535 : v;
      rgba[o] = v >> 8; rgba[o + 1] = v & 255; rgba[o + 2] = B[i]; rgba[o + 3] = C ? (C[i] === 1 ? 255 : 0) : 255;
    }
    out.grids.rgba = { data: rgba, n: N, w: W, h: M };
    out.ms = Date.now() - t0;
    for (const k in out.grids) keep.push(out.grids[k].data.buffer);
    out.keep = keep;
    return out;
  }

  // ── The worlds ─────────────────────────────────────────────────────────────
  const FACES = [                     // each face's axes: the way its map's x runs, its z, and straight out of it — as in ship.js
    [[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
  ];
  const CLASS = { WATER: 0, ICE: 1, TUNDRA: 2, BOREAL: 3, FOREST: 4, TROPICAL: 5, SAVANNA: 6, GRASS: 7, SCRUB: 8, DESERT: 9 };
  const TWO_OVER_PI = 2 / Math.PI;

  // ── The small real islands ─────────────────────────────────────────────────
  // terrain/isles.bin ("ISL1"): finer heights for chosen rectangles ("patches") of the Earth's own grid, k times finer
  // (4: a point every 6.5 km), for island groups the 26 km grid cannot hold: Hawaii, the Canaries, Galápagos and their
  // like. Real shapes only (ETOPO 2022, as earth.bin, from its finer grid; these three functions are the file's
  // reader). A patch's rim is not in the file: it is the
  // coarse grid's own value there, so the ground has no step where a patch begins. Inside a patch the Earth's
  // height(), cover() and green() answer from the patch; everywhere else they answer exactly as before.
  function decodeIsles(buf) {
    const t0 = Date.now();
    const u8 = new Uint8Array(buf), dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x314c5349) throw new Error("isles: not an ISL1 file");
    const hl = dv.getUint32(4, true);
    let txt = "";
    for (let i = 0; i < hl; i++) txt += String.fromCharCode(u8[8 + i]);
    const head = JSON.parse(txt), at = 8 + hl;
    // the range decoder of terrain.js's decodeWorld, as it stands there
    let ip = at + 1, code = 0, range = 4294967295;
    for (let i = 0; i < 4; i++) code = code * 256 + u8[ip++];
    const PA = new Uint16Array(224).fill(32768), PB = new Uint16Array(224).fill(32768);
    function bit(c) {
      const pa = PA[c], pb = PB[c], bound = (range >>> 16) * ((pa + pb) >>> 1);
      let b;
      if (code < bound) { range = bound; PA[c] = pa + ((65536 - pa) >> 4); PB[c] = pb + ((65536 - pb) >> 7); b = 0; }
      else { code -= bound; range -= bound; PA[c] = pa - (pa >> 4); PB[c] = pb - (pb >> 7); b = 1; }
      while (range < 16777216) { range *= 256; code = code * 256 + u8[ip++]; }
      return b;
    }
    function raw() {
      range = range >>> 1;
      let b = 0;
      if (code >= range) { code -= range; b = 1; }
      while (range < 16777216) { range *= 256; code = code * 256 + u8[ip++]; }
      return b;
    }
    // terrain.js's `smooth`, for one picture w wide and h high instead of six faces side by side
    function smooth(w, h) {
      const out = new Int16Array(w * h);
      let ps = 0, o = 0;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++, o++) {
        let W, nn, nw, ne;
        if (j === 0) { W = i ? out[o - 1] : 0; nn = nw = ne = W; }
        else { nn = out[o - w]; W = i ? out[o - 1] : nn; nw = i ? out[o - w - 1] : nn; ne = i < w - 1 ? out[o - w + 1] : nn; }
        const lo = W < nn ? W : nn, hi = W < nn ? nn : W;
        const guess = nw >= hi ? lo : nw <= lo ? hi : W + nn - nw;
        const act = Math.abs(W - nw) + Math.abs(nn - nw) + Math.abs(ne - nn);
        let c = act ? 32 - Math.clz32(act) : 0;
        if (c > 11) c = 11;
        let r = 0;
        if (bit(c)) {
          const neg = bit(12 + ps);
          let k = 0;
          while (k < 15 && bit(16 + c * 16 + k)) k++;
          let v = 1;
          if (k) { v = 2 | bit(208 + k); for (let q = 2; q <= k; q++) v = v * 2 + raw(); }
          r = neg ? -v : v; ps = neg ? 1 : 2;
        } else ps = 0;
        out[o] = guess + r;
      }
      return out;
    }
    const k = head.k, qa = head.q[0], qb = head.q[1], patches = [], keep = [];
    for (const p of head.patches) {
      const W = k * p.wi + 1, H = k * p.hj + 1, w = W - 2, h = H - 2, c = smooth(w, h), data = new Float32Array(W * H);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = c[j * w + i]; data[(j + 1) * W + i + 1] = v * (qa + qb * (v < 0 ? -v : v)); }
      const q = { W, H, data };
      for (const key in p) q[key] = p[key];
      patches.push(q); keep.push(data.buffer);
    }
    if (ip > at + head.bytes + 4) throw new Error("isles: the file is cut short");
    return { k, n: head.n, patches, keep, ms: Date.now() - t0 };
  }

  function attachIsles(isles, grids) {
    const g = grids.height, Hc = g.data, n = g.n, w = g.w, k = isles.k;
    if (n !== isles.n) throw new Error("isles: made for another grid");
    const cell = new Uint8Array(6 * n * n);
    isles.patches.forEach((p, num) => {
      const W = p.W, H = p.H, d = p.data;
      const coarse = (I, J) => {                           // the coarse grid's value at fine point (I, J): terrain.js's bilinear read
        let i = Math.floor(I / k), j = Math.floor(J / k);
        if (i >= p.wi) i = p.wi - 1;
        if (j >= p.hj) j = p.hj - 1;
        const fx = I / k - i, fy = J / k - j, o = (p.j0 + j) * w + p.f * (n + 1) + p.i0 + i;
        const a = Hc[o], b = Hc[o + 1], c = Hc[o + w], e = Hc[o + w + 1];
        return a + (b - a) * fx + (c - a + (a - b - c + e) * fx) * fy;
      };
      for (let I = 0; I < W; I++) { d[I] = coarse(I, 0); d[(H - 1) * W + I] = coarse(I, H - 1); }
      for (let J = 0; J < H; J++) { d[J * W] = coarse(0, J); d[J * W + W - 1] = coarse(W - 1, J); }
      for (let j = 0; j < p.hj; j++) for (let i = 0; i < p.wi; i++) cell[(p.f * n + p.j0 + j) * n + p.i0 + i] = num + 1;
    });
    isles.cell = cell; isles.hit = null;
    return isles;
  }

  // Each island of a patch: the land among its own points that hangs together (corner to corner counts, so the four
  // points round any place are one island's at most). For each, its top in metres and how far its innermost land is
  // from its coast, in km (`reach`): what the game needs to keep a small steep island from being drawn as a spike,
  // island by island. And for each square of the patch's points, the island whose land is at its corners (p.who; 0: none).
  function markIsles(isles) {
    const km = 0.5 * Math.PI * 6371.0088 / (isles.n * isles.k);   // a step of a patch's points (to within a fifth: the cube's cells are not all one size)
    for (const p of isles.patches) {
      const W = p.W, H = p.H, d = p.data, lab = new Uint8Array(W * H), list = p.isles = [], stack = [], sea = [];
      for (let o = 0; o < W * H; o++) if (!(d[o] > 0)) sea.push(o);
      for (let o = 0; o < W * H; o++) if (d[o] > 0 && lab[o] === 0 && list.length < 255) {
        const num = list.length + 1, it = { top: 0, reach: 0 };
        let far = 0;
        lab[o] = num; stack.push(o);
        while (stack.length) {
          const q = stack.pop(), x = q % W, y = (q - x) / W;
          if (d[q] > it.top) it.top = d[q];
          let m = 1e9;
          for (let k = 0; k < sea.length; k++) { const r = sea[k], dx = r % W - x, dy = (r - r % W) / W - y, e = dx * dx + dy * dy; if (e < m) m = e; }
          if (m > far) far = m;
          for (let Y = y > 0 ? y - 1 : 0; Y <= y + 1 && Y < H; Y++) for (let X = x > 0 ? x - 1 : 0; X <= x + 1 && X < W; X++) { const r = Y * W + X; if (d[r] > 0 && lab[r] === 0) { lab[r] = num; stack.push(r); } }
        }
        it.reach = (Math.sqrt(far) - 0.5) * km;           // (the coast lies between the last land point and the first of the sea)
        list.push(it);
      }
      const who = p.who = new Uint8Array((W - 1) * (H - 1));
      for (let Y = 0; Y < H - 1; Y++) for (let X = 0; X < W - 1; X++) { const o = Y * W + X; who[Y * (W - 1) + X] = lab[o] || lab[o + 1] || lab[o + W] || lab[o + W + 1]; }
    }
  }

  function foldGreen(isles, grids) {
    const g = grids.rgba, Hc = grids.height.data, n = grids.height.n, w = grids.height.w;
    if (g.n !== n) throw new Error("isles: rgba is on another grid");
    for (const p of isles.patches) for (let j = p.j0; j <= p.j0 + p.hj; j++) for (let i = p.i0; i <= p.i0 + p.wi; i++) {
      const o = j * w + p.f * (n + 1) + i;
      if (Hc[o] <= 0) { g.data[o * 4 + 2] = p.green; if (p.cls === 1) g.data[o * 4 + 3] = 255; }
    }
  }

  // The samplers of one world. A place is found on a grid of n cells a face (w: the width of its image): which face,
  // which cell, and how far across it; `at` returns the index of the cell's first point and leaves the fractions in
  // fr (a typed array, so that nothing is allocated).
  function world(radius, byteName) {
    let H = null, hn = 0, hw = 0, B = null, C = null, bn = 0, bw = 0;
    const NB = 48;                                      // blocks a face's edge, for the islands' quick look (384 cells in eights)
    let I = null, In = 0, Ik = 0, Inear = null, Icell = null, Ipatch = null, af = 0, ai = 0, aj = 0;                               // the islands' patches, if this world has them; and the face `at` last found
    const fr = new Float64Array(4), weights = new Float32Array(10);   // (fr[2], fr[3]: the place on the face, in cells of the grid asked for)
    function at(x, y, z, n, w) {
      const ax = x < 0 ? -x : x, ay = y < 0 ? -y : y, az = z < 0 ? -z : z;
      let f, u, v;
      if (ax >= ay && ax >= az) { if (x > 0) { f = 0; u = -z / x; v = y / x; } else { f = 1; u = -z / x; v = -y / x; } }
      else if (ay >= az) { if (y > 0) { f = 2; u = x / y; v = -z / y; } else { f = 3; u = -x / y; v = -z / y; } }
      else if (z > 0) { f = 4; u = x / z; v = y / z; } else { f = 5; u = x / z; v = -y / z; }
      const s = (Math.atan(u) * TWO_OVER_PI + 0.5) * n, t = (Math.atan(v) * TWO_OVER_PI + 0.5) * n;
      let i = s | 0, j = t | 0;
      if (i >= n) i = n - 1;
      if (j >= n) j = n - 1;
      fr[0] = s - i; fr[1] = t - j; fr[2] = s; fr[3] = t; af = f; ai = i; aj = j;
      return j * w + f * (n + 1) + i;
    }
    // The place `at` has just found, read from the islands' patches: its height in metres, or NaN where no patch is.
    // n: the grid `at` was asked about (a patch is counted in cells of the height grid). It leaves the patch in b.hit
    // (or null) and, in b.deep, how many coarse cells inside the patch's rim the place is.
    function isle(n) {
      const g = In, s = n === g ? fr[2] : fr[2] * g / n, t = n === g ? fr[3] : fr[3] * g / n;
      let i = s | 0, j = t | 0;
      if (i >= g) i = g - 1;
      if (j >= g) j = g - 1;
      if (Inear[(af * NB + (j >> 3)) * NB + (i >> 3)] === 0) { if (b.hit !== null) b.hit = null; return NaN; }   // (no patch in this block of eight by eight cells: most of the Earth)
      const num = Icell[(af * g + j) * g + i];
      if (num === 0) { if (b.hit !== null) b.hit = null; return NaN; }
      const p = b.hit = Ipatch[num - 1], k = Ik, u = (s - p.i0) * k, v = (t - p.j0) * k, W = p.W;
      let m = s - p.i0, e = p.i0 + p.wi - s;
      if (e < m) m = e;
      e = t - p.j0; if (e < m) m = e;
      e = p.j0 + p.hj - t; if (e < m) m = e;
      b.deep = m < 0 ? 0 : m;
      let X = u | 0, Y = v | 0;
      if (X > W - 2) X = W - 2;
      if (Y > p.H - 2) Y = p.H - 2;
      const wh = p.who[Y * (W - 1) + X];
      b.isle = wh === 0 ? null : p.isles[wh - 1];
      const fx = u - X, fy = v - Y, o = Y * W + X, d = p.data, a = d[o], c = d[o + 1], l = d[o + W], r = d[o + W + 1];
      return a + (c - a) * fx + (l - a + (a - c - l + r) * fx) * fy;
    }
    const b = {
      radius, ready: false, grids: null, weights,
      patches: null, hit: null, deep: 0,               // the islands' patches (see above); the patch the last height() fell in, or null; how far inside its rim, in coarse cells
      isle: null,                                      // and, while hit is set, the island of that patch whose land is at the place (its top, m, and reach, km: see markIsles), or null over open sea
      height(x, y, z) {
        if (H === null) return 0;
        const o = at(x, y, z, hn, hw), fx = fr[0], fy = fr[1];
        if (Inear !== null) {                            // (the islands: most places are in a block with none, and are done with here)
          if (Inear[(af * NB + (aj >> 3)) * NB + (ai >> 3)] !== 0) { const m = isle(hn); if (m === m) return m; }
          else if (b.hit !== null) b.hit = null;
        }
        const a = H[o], p = H[o + 1], c = H[o + hw], d = H[o + hw + 1];
        return a + (p - a) * fx + (c - a + (a - p - c + d) * fx) * fy;
      },
      heights(xyz, out, count) {                       // many at once: xyz holds count directions, x y z each; out takes the metres
        for (let k = 0, q = 0; k < count; k++, q += 3) {
          if (H === null) { out[k] = 0; continue; }
          const o = at(xyz[q], xyz[q + 1], xyz[q + 2], hn, hw), fx = fr[0], fy = fr[1];
          if (Inear !== null) {
            if (Inear[(af * NB + (aj >> 3)) * NB + (ai >> 3)] !== 0) { const m = isle(hn); if (m === m) { out[k] = m; continue; } }
            else if (b.hit !== null) b.hit = null;
          }
          const a = H[o], p = H[o + 1], c = H[o + hw], d = H[o + hw + 1];
          out[k] = a + (p - a) * fx + (c - a + (a - p - c + d) * fx) * fy;
        }
        return out;
      },
      cover(x, y, z) {
        if (C === null) return 0;
        const o = at(x, y, z, bn, bw), fx = fr[0], fy = fr[1];
        for (let k = 0; k < 10; k++) weights[k] = 0;
        if (I !== null && isle(bn) > 0) { weights[b.hit.cls] = 1; return b.hit.cls; }   // (an island's land: its patch's own class)
        const a = C[o], p = C[o + 1], c = C[o + bw], d = C[o + bw + 1];
        weights[a] += (1 - fx) * (1 - fy); weights[p] += fx * (1 - fy); weights[c] += (1 - fx) * fy; weights[d] += fx * fy;
        let best = a;
        if (weights[p] > weights[best]) best = p;
        if (weights[c] > weights[best]) best = c;
        if (weights[d] > weights[best]) best = d;
        return best;
      },
      _isles(r) {                                      // the islands, once this world's own grid is in: rims, the cell table, and their green in the picture
        attachIsles(r, b.grids); foldGreen(r, b.grids); markIsles(r);
        const g = r.n, near = r.near = new Uint8Array(6 * NB * NB);   // (which blocks of eight by eight cells hold any patch: a table small enough to stay at hand)
        for (let f = 0; f < 6; f++) for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) if (r.cell[(f * g + j) * g + i]) near[(f * NB + (j >> 3)) * NB + (i >> 3)] = 1;
        In = r.n; Ik = r.k; Inear = r.near; Icell = r.cell; Ipatch = r.patches; I = r; b.patches = r.patches;
      },
      _set(r) {
        const g = r.grids;
        H = g.height.data; hn = g.height.n; hw = g.height.w;
        if (g[byteName]) { B = g[byteName].data; bn = g[byteName].n; bw = g[byteName].w; }
        C = g.cover ? g.cover.data : null;
        b.grids = g; b.ready = true;
      },
    };
    b[byteName] = function (x, y, z) {
      if (B === null) return 0;
      const o = at(x, y, z, bn, bw), fx = fr[0], fy = fr[1];
      if (I !== null && isle(bn) > 0) return b.hit.green * (1 / 255);   // (an island's land: its patch's own greenness)
      const a = B[o], p = B[o + 1], c = B[o + bw], d = B[o + bw + 1];
      return (a + (p - a) * fx + (c - a + (a - p - c + d) * fx) * fy) * (1 / 255);
    };
    return b;
  }

  // ── Loading ────────────────────────────────────────────────────────────────
  const here = typeof document !== "undefined" && document.currentScript && document.currentScript.src;
  const BASE = here ? new URL("terrain/", here).href : "terrain/";
  const T = {
    ready: false, FACES, CLASS, base: BASE, stats: {},
    earth: world(6371008.8, "green"), moon: world(1737400, "albedo"),
    mercury: world(2439400, "albedo"), venus: world(6051000, "albedo"), mars: world(3389500, "albedo"),
    load, loadWorld, fromLatLon, toLatLon, _decode: decodeWorld,
  };
  for (const w of [T.moon, T.mercury, T.venus, T.mars]) { delete w.cover; delete w.weights; }
  delete T.venus.albedo;
  const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
  T._isles = decodeIsles;                             // (for tests, as _decode is. Only the Earth is given islands: on the other worlds patches stays null)

  function decodeOff(buf) {                            // in a Worker if there can be one, else here
    return new Promise((resolve, reject) => {
      let w = null, url = null;
      const here = () => { try { resolve(decodeWorld(buf)); } catch (e) { reject(e); } };
      const done = () => { if (w) w.terminate(); if (url) URL.revokeObjectURL(url); };
      try {
        url = URL.createObjectURL(new Blob([decodeWorld.toString(),
          "\nonmessage = function (e) { var r; try { r = decodeWorld(e.data); } catch (x) { postMessage({ error: String(x) }); return; } postMessage(r, r.keep); };"],
          { type: "text/javascript" }));
        w = new Worker(url);
      } catch (e) { done(); here(); return; }
      w.onmessage = e => { done(); if (e.data.error) reject(new Error(e.data.error)); else { e.data.worker = true; resolve(e.data); } };
      w.onerror = e => { if (e && e.preventDefault) e.preventDefault(); done(); here(); };
      w.postMessage(buf);
    });
  }
  function get(name) {
    const t0 = now(), st = T.stats[name] = { bytes: 0, fetchMs: 0, decodeMs: 0, totalMs: 0, worker: false };
    return fetch(T.base + name + ".bin").then(r => {
      if (!r.ok) throw new Error("terrain: " + name + ".bin: HTTP " + r.status);
      return r.arrayBuffer();
    }).then(buf => {
      st.bytes = buf.byteLength; st.fetchMs = now() - t0;
      return decodeOff(buf);
    }).then(r => {
      st.decodeMs = r.ms; st.worker = !!r.worker; st.totalMs = now() - t0; delete r.keep;
      T[name]._set(r);
    });
  }
  // The islands' file is asked for beside earth.bin and joined to the Earth once both are in — before load()
  // resolves, so nothing is ever built from an Earth without them. It is small (37 KB, 45,000 points: a millisecond
  // or two to decode, done here). If it cannot be had the Earth is as it was, and the console says so.
  function isles() {
    const t0 = now(), st = T.stats.isles = { bytes: 0, fetchMs: 0, decodeMs: 0, totalMs: 0, worker: false };
    return fetch(T.base + "isles.bin").then(r => {
      if (!r.ok) throw new Error("terrain: isles.bin: HTTP " + r.status);
      return r.arrayBuffer();
    }).then(buf => {
      st.bytes = buf.byteLength; st.fetchMs = now() - t0;
      const r = decodeIsles(buf);
      st.decodeMs = r.ms; st.totalMs = now() - t0; delete r.keep;
      return r;
    }).catch(e => { if (typeof console !== "undefined") console.warn("terrain: the small islands could not be had; the Earth goes on without them (" + e.message + ")"); return null; });
  }
  let loading = null;
  function load() {
    if (!loading) loading = Promise.all([get("earth"), get("moon"), isles()]).then(r => { if (r[2]) T.earth._isles(r[2]); T.ready = true; return T; }, e => { loading = null; throw e; });
    return loading;
  }
  // One of the other planets, when it is wanted: nothing of theirs is fetched until it is asked for by name.
  const others = {};
  function loadWorld(name) {
    if (name !== "mercury" && name !== "venus" && name !== "mars") return Promise.reject(new Error("terrain: no such world: " + name));
    if (!others[name]) others[name] = get(name).then(() => T[name], e => { delete others[name]; throw e; });
    return others[name];
  }

  // ── Places ─────────────────────────────────────────────────────────────────
  const RAD = Math.PI / 180;
  function fromLatLon(lat, lon, out) {
    const c = Math.cos(lat * RAD);
    out = out || [0, 0, 0];
    out[0] = c * Math.cos(lon * RAD); out[1] = Math.sin(lat * RAD); out[2] = -c * Math.sin(lon * RAD);
    return out;
  }
  function toLatLon(x, y, z, out) {
    out = out || [0, 0];
    out[0] = Math.atan2(y, Math.hypot(x, z)) / RAD; out[1] = Math.atan2(-z, x) / RAD;
    return out;
  }

  (typeof window !== "undefined" ? window : globalThis).terrain = T;
})();
