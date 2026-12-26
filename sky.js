// Sky renderer: procedural sunset, halftone volumetric clouds, sun, stars.
// A page with no ship (a canvas without data-ship) gets the sky alone.
const FRAG = `
precision highp float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2  u_res;
uniform float u_tod;
uniform float u_horizon;    // horizon line height (uv, y-down; 0.62 = classic)
uniform float u_sun;
uniform float u_ellX;       // sun-path ellipse X semi-axis (uv, divided by aspect)
uniform float u_ellY;       // sun-path ellipse Y semi-axis (uv)
// ── volumetric cloud controls (live-tunable from the panel) ──
uniform float u_cldOn;      // PERF: skips the full cloud march when disabled
uniform float u_cldCover;   // coverage threshold (lower = more cloud)
uniform float u_cldDens;    // opacity per step
uniform float u_cldScale;   // feature size (bigger = smaller puffs)
uniform float u_cldSpeed;   // drift speed
uniform float u_cldAngle;   // drift angle (sideways fraction of the flow)
uniform float u_cldBase;    // layer base height (gap above the horizon)
uniform float u_cldPitch;   // sky-rise steepness (cloud-plane pitch)
uniform float u_cldGap;     // fade clouds out this far above the horizon
uniform float u_cldSteps;   // PERF: max march iterations (early-break budget)
uniform float u_cldStep;    // PERF: step-size multiplier (bigger = coarser/faster)
uniform float u_cldDot;     // halftone dot density (0 = smooth; >0 = dotted cloud)
uniform float u_cldDotMin;  // dotted cloud: minimum radius in cell units
uniform float u_cldDotMax;  // dotted cloud: maximum radius in cell units
uniform float u_cldDotCurve;// dotted cloud: radius contrast/response curve
uniform float u_cldDotSoft; // dotted cloud: edge softness in cell units
uniform float u_cldDotJitter;// dotted cloud: per-cell radius variation
uniform float u_cldDotThresh;// dotted cloud: alpha threshold before a dot appears
// ── flight camera (the page with the ship; see /ship.js) ──
uniform float u_fly;        // 1 = look through the flight camera; 0 = the classic fixed view
uniform mat3  u_cam;        // camera orientation: columns are its right, up and forward axes
uniform float u_camAlt;     // camera altitude (the cloud layer spans u_cldBase .. u_cldBase + 1.3)
uniform vec3  u_travel;     // distance flown, already in noise space: added to the cloud drift
uniform vec3  u_view;       // x: frame-v of the window's centre; y: 1 / visible fraction of frame height; z: focal length
uniform float u_pass;       // 0 = sky and clouds; 1 = sky only; 2 = clouds only, alpha = their cover (drawn over the world); 3 = fill the cloud buffer
uniform sampler2D u_cld;    // the cloud buffer: the clouds marched once per halftone cell (see cloudCell)
uniform vec3  u_cldSize;    // its width and height in texels, and the samples per cell along each axis
uniform float u_space;      // flying: 0 in the weather, 1 high above it where the sky goes dark and the stars come out
uniform float u_curve;      // flying: the world is a small globe, and falls away with the square of the distance (1 / twice its radius)
uniform float u_dip;        // …so the horizon sinks as the camera climbs: its slope below the level
uniform float u_seaY;       // sea level
uniform vec3  u_sunDir;     // flying: toward the sun, which is a place in space, in the world's axes here
uniform vec4  u_body;       // the other world of the system, hanging in the sky: toward it, and its angular radius
uniform float u_bodyKind;   // 0 none · 1 the moon · 2 the planet
uniform mat3  u_bodyRot;    // from the sky's axes here to axes fixed in space, so its face keeps still
uniform float u_airless;    // 1 on the moon: no air, so no sky

// Precision-robust hash (permutation polynomial, mod 289). Every intermediate
// stays an exact fp32 integer, so mobile GPUs compute the SAME noise as
// desktop — the old fract(p * bigconst) hashes lose their low bits on phone
// float paths and etch diagonal artifacts into the clouds. Lattice inputs are
// floored, so the noise field tiles every 289 cells (invisible at our scales).
float hash(vec2 p){
  p = mod(floor(p), 289.0);
  float n = mod((p.x * 34.0 + 1.0) * p.x + p.y, 289.0);
  n = mod((n * 34.0 + 1.0) * n, 289.0);
  return fract(n * (1.0 / 41.0) + n * n * (1.0 / 83521.0));
}
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 2; i++){ s += a * vnoise(p); p = p * 2.03 + vec2(11.3, 7.7); a *= 0.5; }
  return s;
}

// ── 3D value noise + fbm (overloaded) for the volumetric cloud march ──
float hash(vec3 p){
  p = mod(floor(p), 289.0);
  float n = mod((p.x * 34.0 + 1.0) * p.x + p.y, 289.0);
  n = mod((n * 34.0 + 1.0) * n + p.z, 289.0);
  n = mod((n * 34.0 + 1.0) * n, 289.0);
  return fract(n * (1.0 / 41.0) + n * n * (1.0 / 83521.0));
}
float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i + vec3(0.,0.,0.)), b = hash(i + vec3(1.,0.,0.));
  float c = hash(i + vec3(0.,1.,0.)), d = hash(i + vec3(1.,1.,0.));
  float e = hash(i + vec3(0.,0.,1.)), g = hash(i + vec3(1.,0.,1.));
  float h = hash(i + vec3(0.,1.,1.)), k = hash(i + vec3(1.,1.,1.));
  return mix(mix(mix(a,b,f.x), mix(c,d,f.x), f.y),
             mix(mix(e,g,f.x), mix(h,k,f.x), f.y), f.z);
}
const mat3 cldRot = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
float fbm(vec3 p){
  float s = 0.0, a = 0.5;
  s += a * vnoise(p); p = cldRot * p * 2.03; a *= 0.5;
  s += a * vnoise(p); p = cldRot * p * 2.01; a *= 0.5;
  s += a * vnoise(p); p = cldRot * p * 2.02; a *= 0.5;
  s += a * vnoise(p);
  return s;
}
// Cheap 2-octave fbm for the sun-shadow tap — the dappling only needs to be
// approximate, so this halves that cost vs the full 4-octave fbm.
float fbmSh(vec3 p){
  float s = vnoise(p) * 0.6;
  p = cldRot * p * 2.03;
  s += vnoise(p) * 0.3;
  return s;
}
// Where within its step each cloud sample falls. The samples of one halftone
// cell are spread evenly through the step (with one random shift per cell), so
// their average holds steady as the camera moves instead of shimmering.
float cellJitter(float salt){
  float S = max(u_cldSize.z, 1.0);
  vec2  g = floor(gl_FragCoord.xy);
  vec2  k = mod(g, S);
  return (k.x + k.y * S + hash(vec3(floor(g / S), salt))) / (S * S);
}
// Cloud density at a 3D point — fbm gated by a soft-edged vertical slab.
// lod (1 near, 0 far) fades the high-frequency detail and softens the coverage
// edge with distance, so the layer can recede all the way to the horizon as smooth
// soft clouds (no grazing-ray aliasing) instead of being clipped away.
float cldDensity(vec3 p, vec3 drift, float base, float top, float lod){
  float env = smoothstep(base, base + 0.25, p.y) * smoothstep(top, top - 0.5, p.y);
  if (env < 0.001) return 0.0;
  vec3 q = p * u_cldScale + drift;
  float n = fbm(q) - 0.14 * vnoise(q * 4.2) * lod;     // detail only up close
  float w = mix(1.50, 0.31, lod);                      // far edge VERY soft → no aliasing boundary
  return smoothstep(u_cldCover, u_cldCover + w, n) * env;
}
// Front-to-back volumetric raymarch with IQ's single-tap sun shadow.
// Flying, the world curves. A way t along a ray, its height above the level surface is
//   H(t) = ro.y + rd.y t + u_curve |rd.xz|² t²,
// which falls, bottoms out and rises for ever. crossing(): the t at which H meets a level, on the way down
// (rising = false) or on the way up; −1 if it never does.
float crossing(float y0, vec3 rd, float level, bool rising){
  float a = u_curve * dot(rd.xz, rd.xz), b = rd.y, c = y0 - level;
  if (a < 1e-7) { float t = abs(b) > 1e-5 ? -c / b : -1.0; return (t > 0.0 && (b > 0.0) == rising) ? t : -1.0; }
  float disc = b * b - 4.0 * a * c;
  if (disc < 0.0) return -1.0;
  float t = (rising ? -b + sqrt(disc) : -b - sqrt(disc)) / (2.0 * a);
  return t > 0.0 ? t : -1.0;
}
vec4 marchDeck(vec3 ro, vec3 rd, vec3 sunDir3, vec3 skyTint, float thin){
  float base = u_cldBase, top = u_cldBase + 1.3;
  vec3  drift = vec3(u_cldSpeed * u_cldAngle, 0.0, u_cldSpeed) * u_time + u_travel;
  vec3  sunC = vec3(1.00, 0.92, 0.78), amb = vec3(0.55, 0.65, 0.78);
  vec4  sum = vec4(0.0);
  float jit = cellJitter(7.0);                     // dither each sample within its step (full step → dots, not lines)
  float t = 0.4, tEnd = 60.0, k = 0.0;
  if (u_fly > 0.5) {                               // flying: march only where the ray is in the layer, which curves away
    k = u_curve * dot(rd.xz, rd.xz);
    float tIn = 0.0, tOut;
    if (ro.y > top) {
      tIn = crossing(ro.y, rd, top, false); tOut = crossing(ro.y, rd, base, false);
      if (tOut < 0.0) tOut = crossing(ro.y, rd, top, true);                 // it dips into the layer and comes out the top again
    } else if (ro.y < base) {
      tIn = crossing(ro.y, rd, base, true); tOut = crossing(ro.y, rd, top, true);
      float tSea = crossing(ro.y, rd, u_seaY, false);
      if (tSea > 0.0 && tSea < tIn) return sum;                              // the sea is in the way
    } else {
      tOut = crossing(ro.y, rd, base, false);
      if (tOut < 0.0) tOut = crossing(ro.y, rd, top, true);
    }
    if (tIn < 0.0) return sum;
    t = max(t, tIn); if (tOut > 0.0) tEnd = min(tEnd, tOut);
  }
  for (int i = 0; i < 90; i++){
    if (float(i) >= u_cldSteps) break;            // PERF: live step budget
    if (sum.a > 0.99 || t > tEnd) break;
    float dt = clamp(0.04 * t, 0.08, 0.9) * u_cldStep;     // step (scaled by stepX)
    // dither the SAMPLE within its own step so coarse steps scatter into stippled
    // dots instead of aligned vertical/horizontal banding lines
    float ts = t + (jit - 0.5) * dt, slope = rd.y + 2.0 * k * ts;
    vec3 p = ro + ts * rd; p.y += k * ts * ts;
    if (p.y < base){ if (slope <= 0.0) break; t += max(0.30, 0.08 * t) * u_cldStep; continue; }
    if (p.y > top ){ if (slope >= 0.0) break; t += max(0.30, 0.08 * t) * u_cldStep; continue; }
    float lod = 1.0 - smoothstep(4.0, 14.0, t);            // sharp near, fully soft well before the horizon
    float d = cldDensity(p, drift, base, top, lod);
    if (d > 0.01){
      float w  = (top - p.y) / max(sunDir3.y, 0.20);
      float ls = fbmSh((p + sunDir3 * w) * u_cldScale + drift);   // cheap 2-octave shadow
      float lit = smoothstep(0.30, 0.60, ls);
      if (u_fly > 0.5 && ro.y > base + 0.6) {      // seen from above: the tops catch the sun, the hollows fall into shade
        float hgt = smoothstep(base + 0.25, top - 0.12, p.y);
        lit = mix(lit * 0.45, 1.0, hgt * hgt);
      }
      vec3  col = amb * 0.45 + sunC * lit;
      col = mix(col, skyTint, 1.0 - exp(-0.0011 * thin * t * t));   // aerial haze → blends into the horizon
      float a = clamp(d * u_cldDens, 0.0, 1.0);
      sum.rgb += col * a * (1.0 - sum.a);
      sum.a   += a       * (1.0 - sum.a);
    }
    t += dt;
  }
  return clamp(sum, 0.0, 1.0);
}
// Far off, the deck is a sheet: one look at the cloud field where the ray
// crosses the middle of the layer, with each octave of the noise faded out
// once a halftone dot can no longer resolve it — so the far deck holds steady
// instead of shimmering. What the eye makes out at that range is the lie of
// the cloud over a long way, banks and clear lanes, so that is brought in
// with distance; and at last the deck is lost in the air, its dots dwindling
// away into the band of haze at the horizon.
vec4 deckSheet(vec3 ro, vec3 rd, float tm, vec3 skyTint, float thin){
  vec3  drift = vec3(u_cldSpeed * u_cldAngle, 0.0, u_cldSpeed) * u_time + u_travel;
  vec3  at = ro + rd * tm; at.y = u_cldBase + 0.65;
  vec3  p = at * u_cldScale + drift, wide = p;
  float slant = abs(rd.y + 2.0 * u_curve * dot(rd.xz, rd.xz) * tm);    // how steeply the ray meets the sheet, which curves away
  float foot = 0.0045 * tm / sqrt(max(slant, 0.02)) * u_cldScale;       // a dot's footprint on the sheet (between its long side and its short), in noise units
  float n = 0.0, amp = 0.5, wave = 1.0;
  for (int i = 0; i < 4; i++){
    n += amp * mix(0.5, vnoise(p), 1.0 - smoothstep(0.30, 0.75, foot / wave));
    p = cldRot * p * 2.02; amp *= 0.5; wave *= 0.5;
  }
  float broad = smoothstep(12.0, 38.0, tm);
  n += broad * (0.36 * (vnoise(wide * 0.23 + 7.0) - 0.5) * (1.0 - smoothstep(0.30, 0.75, foot / 4.3)) + 0.26 * (vnoise(wide * 0.071 + 3.0) - 0.5));
  float cover = smoothstep(u_cldCover, u_cldCover + 0.55, n);
  float a = 1.0 - exp(-cover * 1.9 / max(slant, 0.20));              // a slanting look passes through more cloud
  vec3  col = vec3(0.55, 0.65, 0.78) * 0.45 + vec3(1.00, 0.92, 0.78) * (0.35 + 0.65 * smoothstep(0.40, 0.70, n));
  // The air takes its colour, to a shade lighter than the sky at the horizon, so its banks still read against the
  // haze; and far beyond that it is lost altogether.
  vec3  farCol = skyTint * 1.16;
  col = mix(col, farCol, 1.0 - exp(-0.0011 * thin * tm * tm));
  col = mix(col, farCol, 0.55 * smoothstep(0.5, 2.5, foot));
  a *= (1.0 - smoothstep(0.80, 0.997, 1.0 - exp(-0.00022 * thin * tm * tm))) * smoothstep(0.0, 0.05, slant);   // …or over the curve of the world
  return vec4(col * a, a);
}
vec4 marchClouds(vec3 ro, vec3 rd, vec3 sunDir3, vec3 skyTint){
  if (u_fly < 0.5) return marchDeck(ro, rd, sunDir3, skyTint, 1.0);
  float base = u_cldBase, top = u_cldBase + 1.3;
  float thin = 1.0 / (1.0 + 0.55 * max(ro.y - top, 0.0));            // the air thins with height, so the eye carries further
  float tm = crossing(ro.y, rd, base + 0.65, ro.y < base);
  if (ro.y < base) { float tSea = crossing(ro.y, rd, u_seaY, false); if (tSea > 0.0 && tSea < tm) tm = -1.0; }
  float far = (ro.y > top || ro.y < base) ? smoothstep(11.0, 16.0, tm) : 0.0;
  vec4  near = far < 1.0 ? marchDeck(ro, rd, sunDir3, skyTint, thin) : vec4(0.0);
  return far > 0.0 ? mix(near, deckSheet(ro, rd, tm, skyTint, thin), far) : near;
}
// ── Flying: the occasional thunderhead ──────────────────────────────────────
// Here and there a cumulonimbus stands up out of the deck — the same cloud,
// piled high above it — for the flight camera to find and fly around.
const float TOWER_RISE = 3.4;        // how far the tallest stands above the deck
// Density of tower at p. gap: when there is none here, how far the march can
// safely stride before there might be. top: this tower's top.
float towerDensity(vec3 p, vec3 drift, float deck, float lod, out float gap, out float top){
  vec3  q = p * u_cldScale + drift;
  float f = vnoise(q.xz * 0.17 + 11.3);                    // towers stand only where this slow field runs high
  gap = 0.0; top = deck;
  if (f < 0.64) { gap = (0.64 - f) * 4.0; return 0.0; }
  float T = smoothstep(0.64, 0.80, f);
  top = deck - 0.35 + TOWER_RISE * pow(T, 0.8) * (0.82 + 0.18 * vnoise(q.xz * 1.3 + 2.0));
  if (p.y > top) { gap = (p.y - top) * 0.5; return 0.0; }
  float env = smoothstep(top, top - 0.55, p.y) * smoothstep(deck - 0.55, deck - 0.10, p.y) * smoothstep(0.0, 0.25, T);
  if (env < 0.001) return 0.0;
  float n = fbm(q) - 0.14 * vnoise(q * 4.2) * lod + 0.22 * T;
  return smoothstep(u_cldCover, u_cldCover + mix(1.50, 0.31, lod), n) * env;
}
vec4 marchTowers(vec3 ro, vec3 rd, vec3 sunDir3, vec3 skyTint){
  float deck = u_cldBase + 1.3, lo = deck - 0.55, hi = deck - 0.35 + TOWER_RISE;
  vec3  drift = vec3(u_cldSpeed * u_cldAngle, 0.0, u_cldSpeed) * u_time + u_travel;
  vec3  sunC = vec3(1.00, 0.92, 0.78), amb = vec3(0.55, 0.65, 0.78);
  vec4  sum = vec4(0.0);
  float jit = cellJitter(3.0);
  float t = 0.4, tEnd = 60.0;
  float k = u_curve * dot(rd.xz, rd.xz), tIn = 0.0;
  if (ro.y > hi) tIn = crossing(ro.y, rd, hi, false);
  else if (ro.y < lo) tIn = crossing(ro.y, rd, lo, true);
  if (tIn < 0.0) return sum;
  t = max(t, tIn);
  float tOut = ro.y > lo ? crossing(ro.y, rd, lo, false) : -1.0;    // where the ray leaves the towers' layer
  if (tOut < 0.0) tOut = crossing(ro.y, rd, hi, true);
  if (tOut > 0.0) tEnd = min(tEnd, tOut);
  for (int i = 0; i < 34; i++){
    if (sum.a > 0.99 || t > tEnd) break;
    float dt = clamp(0.04 * t, 0.08, 0.9) * u_cldStep;
    float ts = t + (jit - 0.5) * dt;
    vec3  p = ro + ts * rd; p.y += k * ts * ts;
    float lod = 1.0 - smoothstep(4.0, 14.0, t);
    float gap, top;
    float d = towerDensity(p, drift, deck, lod, gap, top);
    if (d > 0.01){
      float w  = (top - p.y) / max(sunDir3.y, 0.20);
      float ls = fbmSh((p + sunDir3 * w) * u_cldScale + drift);
      float hgt = smoothstep(deck - 0.3, top - 0.12, p.y);          // the head catches the sun, the flanks fall into shade
      float lit = mix(smoothstep(0.30, 0.60, ls) * 0.45, 1.0, hgt * hgt);
      vec3  col = amb * 0.45 + sunC * lit;
      col = mix(col, skyTint, 1.0 - exp(-0.0011 * t * t));
      float a = clamp(d * u_cldDens, 0.0, 1.0);
      sum.rgb += col * a * (1.0 - sum.a);
      sum.a   += a       * (1.0 - sum.a);
    }
    t += max(dt, gap);
  }
  return clamp(sum, 0.0, 1.0);
}
// ── Smooth Worley (cellular) noise ── instead of a hard min() to the nearest
// feature point (which leaves sharp creases at cell boundaries), use an
// EXPONENTIAL smooth-min over the neighbourhood, so cells blend with rounded
// valleys — no visible cell lines. INVERTING it (1 − dist) gives puffy lumps.
float worley(vec2 p){
  vec2 ip = floor(p), fp = fract(p);
  float res = 0.0;
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++){
    vec2 g = vec2(float(i), float(j));
    vec2 o = vec2(hash(ip + g), hash(ip + g + 19.7));
    vec2 r = g + o - fp;
    res += exp(-18.0 * length(r));        // smooth-min accumulation
  }
  return -log(res) / 18.0;                 // smooth F1 distance (no creases)
}
// Procedural CUMULUS density — a big rounded billowing body (low-freq inverted
// Worley) with lighter cauliflower bumps, billowed by a domain warp, and carved
// flat along the base (condensation level). Shaded by normals + Beer below for
// the scene's stylised look.
float cloudDensity(vec2 p){
  p += (fbm(p * 1.5 + 3.7) - 0.5) * 0.20;              // domain warp breaks the circular cells
  float d1 = worley(p);
  float d2 = worley(p * 2.6 + vec2(4.0, 1.0));
  // Gaussian of the cell distance → ROUND-TOPPED blobs (no conical cusp / "nipple"
  // peak at each feature point) that the normals can shade smoothly.
  float body = exp(-d1 * d1 * 2.4);
  float bump = exp(-d2 * d2 * 3.2);
  float d    = body * 0.80 + bump * 0.20;
  d += (fbm(p * 4.5 + 9.0) - 0.5) * 0.10;              // fine cauliflower detail
  return d;
}

// Flight camera: the view ray through frame position uv.
vec3 flyRay(vec2 uv, float asp){
  return u_cam * normalize(vec3((uv.x - 0.5) * asp * u_view.y, (u_view.x - uv.y) * u_view.y, u_view.z));
}

// The clouds for halftone cell C: one march along the ray through the cell's
// centre. Returns premultiplied colour (halved, to fit 8 bits) and cover.
// Every pixel of a dot shows the same cloud, so this runs once per cell into a
// small buffer (u_pass 3) rather than once per pixel.
vec4 cloudCell(vec2 C, float asp2, float sunX, float elev, float sunUp, float twi, vec3 skyTint){
  float cell = max(u_res.y / max(u_cldDot, 1.0), 2.0);
  vec2  cloudUv = (C + 0.5) * cell / u_res;
  // View ray: forward (+z), rising above the horizon; u_cldPitch = sky steepness.
  vec3 rd = normalize(vec3((cloudUv.x - 0.5) * asp2, (u_horizon - cloudUv.y) * u_cldPitch, 1.0));
  vec3 ro = vec3(0.0);
  bool fly = u_fly > 0.5;
  if (fly) { rd = flyRay(cloudUv, asp2); ro.y = u_camAlt; }
  if (!fly && rd.y <= 0.001) return vec4(0.0);           // classic view: sky only (above the horizon)
  // 3D sun direction tracks the sky sun (sweeps L→R over the day, lower at dusk)
  vec3 sunDir3 = normalize(vec3((sunX - 0.5) * 1.4, 0.35 + 0.7 * max(elev, 0.0), 0.55));
  if (fly) sunDir3 = normalize(vec3(u_sunDir.x, max(u_sunDir.y, 0.0) + 0.30, u_sunDir.z));
  // Flying, far cloud goes to the colour the sky itself has at the horizon, so the deck melts into it: the
  // tint is given here with the sunset's reddening (applied below) taken out.
  if (fly) skyTint /= mix(vec3(1.0), vec3(1.52, 0.60, 0.26), twi * 0.90) * (1.0 + 0.18 * twi);
  vec4 cl = marchClouds(ro, rd, sunDir3, skyTint);
  if (fly) {                                             // the towers go in front of the deck from above it, behind it from below
    vec4 tw = marchTowers(ro, rd, sunDir3, skyTint);
    cl = ro.y > u_cldBase + 1.3 ? tw + cl * (1.0 - tw.a) : cl + tw * (1.0 - cl.a);
  }
  // catch the sunset: strong warm/gold tint + a brightness lift at dusk
  cl.rgb = mix(cl.rgb, cl.rgb * vec3(1.52, 0.60, 0.26), twi * 0.90);
  cl.rgb *= (1.0 + 0.18 * twi);
  if (fly) cl.rgb *= mix(vec3(0.13, 0.16, 0.27), vec3(1.0), smoothstep(-0.22, 0.06, elev));   // by night the clouds are dark
  // visibility: more present at night (floor 0.35) and PEAKS at sunset (twi),
  // so the deck stays bold instead of fading out with the night effect.
  float vis  = clamp(0.35 + 0.65 * sunUp + 0.55 * twi, 0.0, 1.0);
  float fade = (fly ? 1.0 : smoothstep(0.0, u_cldGap, rd.y)) * vis;
  return vec4(cl.rgb * fade * 0.5, cl.a * fade);
}

void main(){
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);          // y down
  float asp2 = u_res.x / max(1.0, u_res.y);

  // ── Time of day → sky / sun / stars windows ──
  float aDay     = (u_tod * 24.0 - 6.0) / 12.0;
  float elev     = sin(aDay * 3.14159265);
  if (u_fly > 0.5) elev = u_sunDir.y + 0.074;    // flying, the sun is where it is: the light of the sky follows its real height (0.074: it is dusk with the sun a little under the level)
  float sunUp    = smoothstep(-0.10, 0.12, elev);
  float twR      = smoothstep(-0.21, 0.23, elev);
  // Sunset window peaks as the sun DISK touches the horizon (elev ≈ 0), so the
  // sky catches fire while the sun is still visible, then fades into night.
  // Wider shoulders + a plateau at the crossing: the glow builds while the disk
  // approaches the line, holds at full strength through the crossing, and hangs
  // on as afterglow before night takes over.
  float twi      = smoothstep(0.06, 0.36, twR) * (1.0 - smoothstep(0.60, 0.98, twR));
  float nightAmt = smoothstep(0.06, -0.45, elev);
  if (u_airless > 0.5) twi = 0.0;
  float sunTheta = 3.14159265 * (1.0 - aDay);
  float sunX = 0.5 + (u_ellX / max(asp2, 0.001)) * cos(sunTheta);
  float sunY = u_horizon - u_ellY * sin(sunTheta);

  // suv: this pixel's place on the sky dome. Everything painted on the dome
  // (gradient, sun, glow, stars, horizon) is laid out in suv. In the classic
  // fixed view that is simply uv. With the flight camera it is the view ray's
  // compass bearing from the sun and its height above the horizon, so the sky
  // wraps the whole way round.
  bool fly = u_fly > 0.5;
  vec3 ray = vec3(0.0, 0.0, 1.0);
  vec2 suv = uv;
  if (fly) {
    ray = flyRay(uv, asp2);
    sunX = 0.5;                                    // the dome is laid out round the sun's own bearing
    float az = atan(ray.x, ray.z) - atan(u_sunDir.x, u_sunDir.z);
    az = mod(az + 3.14159265, 6.2831853) - 3.14159265;
    suv = vec2(sunX + az / asp2, u_horizon - (ray.y / max(length(ray.xz), 1e-4) + u_dip));   // measured up from the horizon, which has sunk
  }

  vec3 SKY_TOP = mix(vec3(0.026,0.046,0.115), vec3(0.060,0.160,0.420), smoothstep(0.0,0.55,sunUp));
  vec3 SKY_HOR = mix(vec3(0.060,0.112,0.245), vec3(0.330,0.560,0.820), smoothstep(0.0,0.55,sunUp));
  SKY_HOR = mix(SKY_HOR, vec3(0.86,0.28,0.09), twi * 0.7);
  // Sunset colour starts high: warm the UPPER gradient endpoint too, so a dusk
  // rose reaches toward the zenith instead of the show hugging the horizon.
  SKY_TOP = mix(SKY_TOP, vec3(0.28,0.14,0.13), twi * 0.40);

  if (u_airless > 0.5) { SKY_TOP = vec3(0.003, 0.004, 0.010); SKY_HOR = SKY_TOP; }
  if (u_pass > 2.5) {                                    // filling the cloud buffer: each texel is one sample of a cell
    gl_FragColor = cloudCell(floor(gl_FragCoord.xy / u_cldSize.z), asp2, sunX, elev, sunUp, twi, SKY_HOR);
    return;
  }
  SKY_TOP = mix(SKY_TOP, vec3(0.006, 0.008, 0.030), u_space);          // climbing out of the air: the sky overhead goes dark

  float skyG = pow(clamp(suv.y / max(u_horizon - 0.02, 0.05), 0.0, 1.0), 1.6 + 5.0 * u_space);   // …and the glow sinks to the horizon
  vec3 sky = mix(SKY_TOP, SKY_HOR, skyG);

  // sun — ONE path for both modes: the disk traces an ellipse centred on the
  // horizon line at the pane centre, so it RISES FROM and SETS INTO the horizon
  // — on the line at dawn/dusk, u_ellY above it at noon, below (occluded) at
  // night. The X semi-axis is divided by aspect so equal semi-axes read round.
  // v1-style halftone dot disk with a hot bright core; reddens toward sunset.
  vec2 sunOff = (suv - vec2(sunX, sunY)) * vec2(asp2, 1.0);
  if (fly) {                                             // measured round the sun itself, wherever in the sky it stands
    vec3 sR = normalize(cross(vec3(0.0, 1.0, 0.0), u_sunDir) + vec3(1e-4, 0.0, 0.0)), sU = cross(u_sunDir, sR);
    float c = dot(ray, u_sunDir);
    sunOff = c > 0.02 ? vec2(dot(ray, sR), -dot(ray, sU)) / c : vec2(40.0);
  }
  float sd   = length(sunOff);
  // The sun is a small SPHERE of dots. Project the disk onto a hemisphere facing
  // the viewer, wind a dot lattice onto its longitude/latitude, and spin it about
  // a (slightly tilted) axis. Dots sweep fastest across the centre and compress
  // toward the limb — a 3D rotating-globe feel, not a flat grid the sun slides over.
  float R   = 0.052;                                        // sphere radius (uv units)
  vec2  sp2 = sunOff / R;                                   // disk → unit space
  float r2  = dot(sp2, sp2);
  float rr  = sqrt(r2);
  // Glowing ball of light with believable god-rays.
  float sCore  = exp(-rr * rr * 5.0);                      // hot bright centre
  float sBall  = smoothstep(0.62, 0.28, rr);               // soft-edged disk
  // Angular ray field: irregular noise sampled on a circle (no seam), two scales
  // for broad + fine streaks, drifting slowly. This MODULATES the radial bloom so
  // the glow is brighter along ray directions and dim between — reads as actual
  // radiating sunbeams, not a uniform blob.
  float ang    = atan(sp2.y, sp2.x) + u_time * 0.02;       // slow sweep
  vec2  acoord = vec2(cos(ang), sin(ang));
  // angular ray strength, ANIMATED so the streaks pulse over time
  float rayBroad = fbm(acoord * 4.0 + vec2(u_time * 0.22, 3.0));
  float rayFine  = fbm(acoord * 10.0 - vec2(u_time * 0.36, 9.0));
  float rayMod = pow(clamp(rayBroad * (0.5 + 0.6 * rayFine), 0.0, 1.0), 2.1);   // fewer, defined
  // brighter rays reach FURTHER, so each ray's LENGTH and INTENSITY vary over
  // time as rayMod animates. A soft base glow fills the gaps between rays.
  float falloff  = mix(2.6, 0.9, rayMod);                  // strong ray → long reach
  float baseGlow = exp(-rr * 1.7) * 0.35;                  // soft glow between rays
  float glowRays = baseGlow + exp(-rr * falloff) * rayMod * 0.85;
  vec3  sunCol = mix(vec3(1.0, 0.86, 0.56), vec3(1.0, 0.40, 0.22), twi);  // reddens at sunset
  float sunVis = smoothstep(-0.32, 0.05, elev);          // visible as it crosses the horizon
  sky += sunVis * u_sun * (0.7 + 0.2 * twi) * sunCol *
         (sCore * 0.7 + sBall + glowRays);

  // Flying, the camera can look down on the clouds, so what lies under the
  // horizon goes in before them: dusk haze near the line, darker straight down.
  if (fly) {
    vec3 below = mix(vec3(0.115, 0.070, 0.135), SKY_HOR * 0.70, exp(-4.0 * max(-ray.y, 0.0)));
    sky = mix(sky, below, smoothstep(u_horizon - 0.010, u_horizon + 0.010, suv.y));
  }

  // Out of the air nothing softens the sun: it glares, white, with spikes of light — unless the world is in the way.
  if (fly && u_space > 0.001 && u_pass < 1.5) {
    float shown = smoothstep(-0.04, 0.02, u_sunDir.y + u_dip / sqrt(1.0 + u_dip * u_dip));
    float turn = atan(sunOff.y, sunOff.x);
    float spikes = pow(abs(cos(turn * 2.0)), 40.0) * exp(-sd * 5.0) + 0.6 * pow(abs(cos(turn * 2.0 + 0.785)), 90.0) * exp(-sd * 9.0);
    sky += u_space * shown * vec3(1.0, 0.97, 0.90) * (4.0 * exp(-sd * sd * 500.0) + 1.1 * exp(-sd * 14.0) + 0.30 * exp(-sd * 3.5) + 0.8 * spikes);
  }

  // ◐ The other world of this small system — the moon from the planet, the planet from the moon — is a globe
  // hanging in the sky, lit by the same sun, and showing its phase.
  float bodyMask = 0.0;
  if (fly && u_bodyKind > 0.5 && u_pass < 1.5) {
    float cb = dot(ray, u_body.xyz);
    vec3  off = (ray - u_body.xyz * cb) / max(sin(u_body.w), 1e-4);
    float r2 = dot(off, off);
    if (cb > 0.0 && r2 < 1.0) {
      vec3  n = normalize(off - u_body.xyz * sqrt(1.0 - r2)), nb = u_bodyRot * n;      // its surface there: in the sky's axes, and in its own
      float sun = dot(n, u_sunDir), day = smoothstep(-0.04, 0.16, sun);
      vec3  face;
      if (u_bodyKind < 1.5) {                                                          // the moon: highlands, dark seas, craters
        float seas = smoothstep(0.44, 0.58, fbm(nb * 1.9 + 3.0)), pit = vnoise(nb * 11.0);
        face = vec3(0.80, 0.78, 0.74) * mix(0.62, 0.34, seas) * (0.86 + 0.28 * vnoise(nb * 5.0)) * (1.0 - 0.22 * smoothstep(0.70, 0.78, pit) + 0.10 * smoothstep(0.58, 0.66, pit));
      } else {                                                                         // the planet: sea, islands, cloud, and a rim of air
        float isl = smoothstep(0.60, 0.66, fbm(nb * 5.0 + 1.0)), cl = smoothstep(0.50, 0.70, fbm(nb * 3.2 + vec3(0.0, 7.0, 0.0) + 0.4 * vnoise(nb * 7.0)));
        face = mix(vec3(0.03, 0.22, 0.42), vec3(0.16, 0.36, 0.12), isl);
        face = mix(face, vec3(0.92, 0.93, 0.95), 0.85 * cl);
        face = mix(face, vec3(0.35, 0.55, 0.95), 0.55 * r2 * r2 * r2);
      }
      vec3 lit = face * (0.025 + 1.25 * day * (0.2 + 0.8 * max(sun, 0.0)));
      bodyMask = smoothstep(1.0, 0.97, sqrt(r2));
      sky = mix(sky, mix(mix(sky, lit + 0.35 * sky, day), lit, u_space), bodyMask);    // in a lit sky its dark side is the sky's own colour
    }
  }

  // ☁ Volumetric clouds — a real cloud layer, marched once per halftone cell
  // into the cloud buffer (see cloudCell) and drawn here as a field of dots:
  // each dot's size follows its cell's cloud cover, its colour the lit cloud.
  float cover = 0.0;                                     // cloud cover at this pixel
  if (u_cldOn > 0.5 && (u_pass < 0.5 || u_pass > 1.5)) {
    vec2  P    = uv * u_res;
    float cell = max(u_res.y / max(u_cldDot, 1.0), 2.0);
    vec2  C    = floor(P / cell);
    vec2  Cp   = (P - (C + 0.5) * cell) / cell;
    vec4  cl;                                            // the cell's samples, averaged by the texture filter
    if (u_cldSize.z < 2.5) cl = texture2D(u_cld, (C + 0.5) * u_cldSize.z / u_cldSize.xy);
    else {                                               // 3 × 3 samples: four taps, each a third of the way into the block
      vec2 o = C * 3.0 + 1.5, e = vec2(2.0 / 3.0, -2.0 / 3.0);
      cl = 0.25 * (texture2D(u_cld, (o + e.xx) / u_cldSize.xy) + texture2D(u_cld, (o + e.xy) / u_cldSize.xy)
                 + texture2D(u_cld, (o + e.yx) / u_cldSize.xy) + texture2D(u_cld, (o + e.yy) / u_cldSize.xy));
    }
    float cloudDotBase = clamp(cl.a, 0.0, 1.0);
    float jitterGate = smoothstep(u_cldDotThresh, u_cldDotThresh + 0.13, cloudDotBase);
    float jitR = (hash(C) - 0.5) * u_cldDotJitter * jitterGate;
    float cloudDotLevel = clamp(cloudDotBase + jitR, 0.0, 1.0);
    float dotDensity = pow(smoothstep(0.025, 0.50, cloudDotLevel), max(u_cldDotCurve, 0.001));
    float rad = mix(u_cldDotMin, u_cldDotMax, dotDensity);
    float aa = max(u_cldDotSoft, 0.001);
    float dotc = step(u_cldDotThresh, cloudDotBase) * smoothstep(rad + aa, rad - aa, length(Cp));
    vec3  cloudCol = cl.rgb * 2.0 / max(cl.a, 1e-3);     // un-premultiply → lit colour
    sky = mix(sky, cloudCol, u_pass > 1.5 ? 1.0 : dotc);
    cover = dotc;
  }
  if (u_pass > 1.5 && cover <= 0.0) discard;             // clouds-only pass: nothing here

  // ── Sunset radial glow — the essence of a sunset: light RADIATES from the
  // sun. A molten gold core around the disk bleeds through vivid orange into
  // the surrounding sky, fading with distance. Applied after the cloud
  // composite so the deck catches the same fire. Keyed to twi, so it builds
  // toward sunset and is gone by night.
  // Colour ramp runs gold at the core → orange → DEEP RED at distance, and the
  // weight falls off fast enough that sky/cloud structure stays visible.
  float sdG = sd * (1.0 + 1.6 * u_space);              // out of the air there is less of it to light: the glow draws in round the sun
  float ember = twi * clamp(0.85 * exp(-sdG * 2.3) + 0.34 * exp(-sdG * 1.0), 0.0, 1.0) * (1.0 - 0.35 * u_space);
  vec3 emberCol = mix(vec3(0.62, 0.13, 0.05), vec3(1.08, 0.70, 0.22), exp(-sd * 2.0));
  // Flying, the glow belongs to the sky and the clouds, not to the land under the horizon.
  float glowOn = fly ? mix(smoothstep(u_horizon + 0.03, u_horizon + 0.004, suv.y), 1.0, cover) : 1.0;
  sky = mix(sky, emberCol, ember * 0.62 * glowOn);
  sky += glowOn * twi * exp(-sd * sd * 26.0) * vec3(0.38, 0.20, 0.05);  // molten core

  // ✦ Stars — rotate around a celestial pole and twinkle
  if (nightAmt > 0.001 && !fly) {                        // (flying, the stars are the ones below, fixed in space)
    vec2 pole = vec2(0.64, -0.22);
    float sang = mod(u_time * 0.015, 6.2831853);
    vec2 rel = (suv - pole) * vec2(asp2, 1.0);
    float ca = cos(sang), sa = sin(sang);
    vec2 srot = vec2(rel.x * ca - rel.y * sa, rel.x * sa + rel.y * ca);
    vec2 g  = srot * 92.0;
    vec2 gi = floor(g);
    vec2 gf = fract(g) - 0.5;
    float sh = hash(gi);
    float present = step(0.84, sh);
    vec2 off = (vec2(hash(gi + 1.7), hash(gi + 4.3)) - 0.5) * 0.7;
    float sz  = 0.05 + 0.16 * hash(gi + 2.1);
    float mag = 0.30 + 0.70 * hash(gi + 5.5);
    float tw  = 0.55 + 0.45 * sin(u_time * 2.5 + sh * 50.0);
    float star = present * smoothstep(sz, sz * 0.25, length(gf - off)) * mag * tw;
    star *= smoothstep(u_horizon, 0.0, suv.y);
    sky += star * nightAmt * (1.0 - bodyMask) * vec3(0.92, 0.95, 1.0) * 1.3;
  }

  // ✦ Space — flying high above the weather, the stars come out overhead.
  // Laid out on the faces of a cube around the camera, so they hold still on the sky whichever way it turns.
  float starry = max(u_space, nightAmt);                 // out of the air, or by night
  if (fly && starry > 0.001 && u_pass < 1.5 && ray.y + u_dip > 0.0) {
    vec3 sr = u_bodyKind > 0.5 ? u_bodyRot * ray : ray;  // the ray in axes fixed in space: the stars do not move as the ship does
    vec3 ar = abs(sr);
    float big = max(ar.x, max(ar.y, ar.z));
    vec2 f; float face;
    if (ar.y >= big)      { f = sr.xz / ar.y; face = sr.y > 0.0 ? 0.0 : 265.0; }
    else if (ar.x >= big) { f = sr.zy / ar.x;  face = sr.x > 0.0 ? 53.0 : 106.0; }
    else                  { f = sr.xy / ar.z;  face = sr.z > 0.0 ? 159.0 : 212.0; }
    vec2 g  = f * 46.0;
    vec2 gi = floor(g) + face;
    vec2 gf = fract(g) - 0.5;
    float sh = hash(gi);
    vec2 off = (vec2(hash(gi + 1.0), hash(gi + 4.0)) - 0.5) * 0.7;
    float sz  = 0.05 + 0.13 * hash(gi + 2.0);
    float tw  = mix(0.60 + 0.40 * sin(u_time * 2.5 + sh * 50.0), 1.0, u_space);   // they twinkle only through air
    float star = step(0.80, sh) * smoothstep(sz, sz * 0.25, length(gf - off)) * (0.30 + 0.70 * hash(gi + 5.0)) * tw;
    star *= starry * smoothstep(0.0, mix(0.30, 0.03, u_space), ray.y + u_dip) * smoothstep(mix(0.10, 0.045, u_space), mix(0.55, 0.085, u_space), sd) * (1.0 - cover) * (1.0 - bodyMask);   // in space there are stars right up to the sun's disc
    sky += star * vec3(0.92, 0.95, 1.0) * 1.3;
  }

  // flat blank horizon
  float gline = u_horizon;
  float gmask = fly ? 0.0 : smoothstep(gline - 0.010, gline + 0.010, uv.y);
  vec3 col = mix(sky, vec3(0.012, 0.020, 0.045), gmask);

  // faint grain to kill banding
  col += (hash(uv * u_res + u_time * 61.0) - 0.5) * 0.015;   // *61: integer-hash grain still animates per frame
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), u_pass > 1.5 ? cover : 1.0);
}`;

const VERT = `attribute vec2 a_pos; varying vec2 v_uv; uniform float u_z;   // (u_z: the depth it is drawn at, where a pass is tested against the worlds': see frame)
void main(){ v_uv = a_pos * 0.5 + 0.5; gl_Position = vec4(a_pos, u_z, 1.0); }`;

// ── Page config ─────────────────────────────────────────────────────────────
// A page configures its canvas (the two pages named are those this sky was first drawn for):
//   data-horizon  horizon height in uv (y-down). Homepage 1.0: horizon on the
//                 bottom edge, sky fills the frame. Blog ~0.30: the horizon is
//                 raised, so the sky is a band across the top and the dark
//                 ground below it is where the page content sits.
//   data-anchor   which canvas edge stays put when cover-cropping. "bottom"
//                 (homepage) crops the top of the sky so the sun on the bottom
//                 edge never crops out; "top" (blog) crops the featureless
//                 ground instead of the sky.
//   data-ship     present: /ship.js flies a ship through this sky (the game's page).
const cv = document.getElementById("c");
const HORIZON = parseFloat(cv.dataset.horizon || "1.0");
const ANCHOR  = cv.dataset.anchor === "top" ? "top" : "bottom";

// The sky's look: the values the sandbox panel shipped with before it was
// removed. Every page renders from this one table.
const SKY = {
  res: [3840, 2400],          // locked render buffer, cover-scaled to the window
  tod: 0.7465, ellX: 0.35, ellY: 0.25, spd: 1.3,
  cldOn: true, cldCover: 0.40, cldDens: 1.60, cldScale: 0.60, cldSpeed: 0.100,
  cldAngle: 0.20, cldBase: 1.30, cldPitch: 1.70, cldGap: 0.015, cldSteps: 40,
  cldStep: 1.45, cldDot: 208, cldDotMin: 0.000, cldDotMax: 0.360,
  cldDotCurve: 0.70, cldDotSoft: 0.160, cldDotJitter: 0.065, cldDotThresh: 0.025,
};

const renderer = cv.hasAttribute("data-ship") && window.flightRenderer;
const quality = renderer ? renderer.quality : null;
// A multisampled default framebuffer would also multisample the final full-screen copy.
const gl = cv.getContext("webgl", { antialias: !quality || quality.level === "performance", alpha: false });
if (!gl) {
  // Homepage: the sky IS the page. Elsewhere: drop the canvas, keep the page.
  if (ANCHOR === "bottom") document.body.innerHTML = "<p style='color:#fff;padding:20px'>WebGL not available</p>";
  else cv.remove();
  throw new Error("WebGL not available");
}

function compile(type, src){
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
    console.error("shader compile:", gl.getShaderInfoLog(s));
  return s;
}
// A page's sky is one of two programs: the classic sky above, or — where a pilot flies, on the game's page — the
// flight sky that /sky-flight.js supplies as sky.flight: the same sky, seen through a camera in a small solar
// system. Which it is to be is asked at every frame (see frame): the pilot's script may arrive after this one has
// begun to draw, and the sky must be the flight sky from the moment there is a pilot — never the classic one with a
// pilot's camera, which was the cause of a false horizon.
function build(frag){
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, frag));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error("link:", gl.getProgramInfoLog(p));
  return p;
}
const buf = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, buf);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
let prog = null, progOf = null, aPos = 0;
// How far under the level the horizon lies that the sun sets behind, from the flight camera (radians): the skyline
// toward the sun's bearing. Over open water that is the sea's edge, sunk by the dip of the camera's height; over a
// plateau it is the land's own skyline, which is nearly level from just over it, though the sea's edge lies far
// under; flying out off a coast toward the sun it is the sea's from before the coast is crossed. It is never above
// the level (the sky does not go to dusk for a mountain). The skyline is the highest of 24 looks at the ground along
// the sun's bearing, each a sixth nearer than the last, from where the sea's edge would be inward; a third of them
// are taken afresh each frame (a look is at most two frames old), so that a ridge does not pass between two looks
// and jog the sky's colour, at eight looks' cost a frame. And it is followed over a second, or 8 units flown if
// that is sooner.
const dipLooks = new Float32Array(24);
let dipSeen = -1, dipAt = null, dipTick = 0;
function sunwardDip(cam, dt){
  const R = sky.radius, H = Math.max(cam.alt - sky.sea, 0), sea = Math.acos(Math.min(1, R / (R + H)));
  let dip = sea;
  try {
    const P = sky.pilot, b = P.planet, p = cam.pos, L = cam.local, s = sky.sunDir, r = Math.hypot(p[0], p[1], p[2]);
    const up = [p[0] / r, p[1] / r, p[2] / r], t = [L[0] * s[0] + L[6] * s[2], L[1] * s[0] + L[7] * s[2], L[2] * s[0] + L[8] * s[2]], tl = Math.hypot(t[0], t[1], t[2]);
    const q = cam.posB || p, moved = dipAt ? Math.hypot(q[0] - dipAt[0], q[1] - dipAt[1], q[2] - dipAt[2]) : 1e9; dipAt = [q[0], q[1], q[2]];
    const fresh = dipSeen < 0 || moved > 40;                               // (the first frame, or the camera put somewhere else: every look afresh, and no following)
    if (P.groundR && b && tl > 1e-3 && H > 0) {
      const far = Math.sqrt(H * (2 * R + H)); let top = -sea;             // (the sea's edge is the least a skyline can be)
      for (let i = 0; i < 24; i++) {
        if (fresh || i % 3 === dipTick % 3) {
          const d = far * Math.pow(0.833, i), a = d / (R + H), c = Math.cos(a), n = Math.sin(a) / tl;
          const g = Math.max(P.groundR(b, [up[0] * c + t[0] * n, up[1] * c + t[1] * n, up[2] * c + t[2] * n]) / b.R * R, R);   // the ground there, from the world's centre
          dipLooks[i] = Math.atan2(g * c - (R + H), g * n * tl);          // …and how high it stands, seen from the camera
        }
        top = Math.max(top, dipLooks[i]);
      }
      dipTick++; dip = Math.max(0, Math.min(sea, -top));
    }
    dipSeen = fresh ? dip : dipSeen + (dip - dipSeen) * (1 - Math.exp(-dt / 1.0 - moved / 8));
  } catch (e) { dipSeen = dip; }
  return dipSeen;
}
const U = {};                                       // the program's uniforms, by name (without the u_)
const awaitsPilot = cv.hasAttribute("data-ship");   // a page whose sky is to be flown in (whatever the motion setting: flying is what that page is for)
let began = null;
function useSky(frag){
  if (prog) gl.deleteProgram(prog);
  for (const k in U) delete U[k];
  prog = build(frag); progOf = frag;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  aPos = gl.getAttribLocation(prog, "a_pos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  for (let i = 0, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const name = gl.getActiveUniform(prog, i).name;
    U[name.replace(/^u_/, "")] = gl.getUniformLocation(prog, name);
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(U.cld, 0);
  if (U.wx) makeWeather();
}
// The flight sky's weather (see weatherMap in /sky-flight.js): drawn by the sky's own shader into the six faces of a
// cube map 256 across, which the cloud march then looks up. All of it once, as the shader is built; and from when
// the Earth's cloud climate has come, a little of it every frame for good (see tendWeather), since the weather is then
// carried by the wind over a climate that is fixed to the ground and is never the same twice. It is bound on texture unit 1, which every
// machine has, and bound afresh for each filling of the cloud buffer (the one pass that looks at it): as a cube
// map, which no other program here binds, so it shares the unit with the ship's flat textures and neither disturbs
// the other. The climate's own picture is bound on unit 0, the cloud buffer's, for the drawing of a face only.
const WX_UNIT = 1, WX_N = 256;
const WX_FACES = [[0, 0, -1, 0, -1, 0, 1, 0, 0], [0, 0, 1, 0, -1, 0, -1, 0, 0], [1, 0, 0, 0, 0, 1, 0, 1, 0], [1, 0, 0, 0, 0, -1, 0, -1, 0], [1, 0, 0, 0, -1, 0, 0, 0, 1], [-1, 0, 0, 0, -1, 0, 0, 0, -1]].map(m => new Float32Array(m));   // (each face: which way its across, its up and its middle point, as GL lays a cube map out)
let wxTex = null, wxFbo = null, wxFace = 0, wxStrip = 0, wxWind = [1, 0, 0, 0, 1, 0, 0, 0, 1];
// The Earth's cloud climate: /terrain/clouds.png, 128 x 64, the whole globe (north up, 180 W at its left edge): red
// how cloudy each place is on the whole, green the share of that cloud that is high. It is asked for as the page
// opens (it is 6 kB); clim: its pixels, once it has come; climK: how far the weather is steered by it. Where it has
// come by the time the weather is first made, as it nearly always has, the weather begins as the Earth's. Where it
// comes later, it is eased in over CLIM_EASE seconds, slowly enough that cloud thins and gathers as weather does. If
// it never comes the weather stays as it was.
const CLIM_EASE = 30;
let clim = null, climTex = null, climK = 0, climT = 0;
const SKY_DIR = typeof document !== "undefined" && document.currentScript && document.currentScript.src ? new URL(".", document.currentScript.src).href : "";   // this file's own folder: what it asks for is asked for beside it, wherever the game is served from
function askClimate(){
  const im = new Image();
  im.onload = () => { try {
    const c = document.createElement("canvas"); c.width = 128; c.height = 64;
    const x = c.getContext("2d"); x.drawImage(im, 0, 0, 128, 64); clim = new Uint8Array(x.getImageData(0, 0, 128, 64).data.buffer);
  } catch (e) { clim = null; } };
  im.src = SKY_DIR + "terrain/clouds.png";
}
if (awaitsPilot) askClimate();
function takeClimate(){                              // the climate's pixels into a texture for the weather's shader
  gl.activeTexture(gl.TEXTURE0); climTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, climTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 128, 64, 0, gl.RGBA, gl.UNSIGNED_BYTE, clim);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, cldTex);
}
function weatherFaces(from, to, strip){               // (strip: only that quarter of the face, 0 to 3)
  const t = new Float32Array(9); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) t[c * 3 + r] = wind[r * 3 + c];   // the wind's turn, undone
  gl.activeTexture(gl.TEXTURE0 + WX_UNIT); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null); gl.activeTexture(gl.TEXTURE0);   // (never sample the texture being drawn into)
  if (climTex) gl.bindTexture(gl.TEXTURE_2D, climTex);
  gl.uniform1i(U.wx, WX_UNIT); gl.uniform1i(U.clim, 0); gl.uniform1f(U.climK, climK); gl.uniformMatrix3fv(U.wxRot, false, t);
  gl.uniform1f(U.pass, 4.0); gl.uniform1f(U.R, sky.radius); gl.uniform1f(U.cldScale, FLY.cldScale);
  gl.bindFramebuffer(gl.FRAMEBUFFER, wxFbo); gl.viewport(0, 0, WX_N, WX_N);
  if (strip !== undefined) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, strip * WX_N / 4, WX_N, WX_N / 4); }
  for (let i = from; i < to; i++) {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, wxTex, 0);
    gl.uniformMatrix3fv(U.cam, false, WX_FACES[i]); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  if (strip !== undefined) gl.disable(gl.SCISSOR_TEST);
  gl.bindTexture(gl.TEXTURE_2D, cldTex);
}
// The deck's thickness over the whole planet (sky.density at the middle of the deck, in the clouds' own frame, to be
// turned by sky.wind), for the shadows /ship.js lays on the ground under it: sky.cloudPicture, a texture in the
// layout /earth-life.js reads (six faces side by side, 193 points to a face's edge), kept nearly as fresh as the weather.
// Only its first 193 rows are the sky's, and only they are ever drawn: the 579 under them are /earth-life.js's own.
const PIC_M = 193, PIC_ROWS = 772;
let picTex = null, picFbo = null;
function pictureFaces(from, to){
  gl.activeTexture(gl.TEXTURE0 + WX_UNIT); gl.bindTexture(gl.TEXTURE_CUBE_MAP, wxTex); gl.activeTexture(gl.TEXTURE0);
  gl.uniform1f(U.pass, 5.0); gl.uniform1f(U.R, sky.radius); gl.uniform1f(U.seaY, sky.sea);
  for (const id of ["cldScale", "cldBase", "cldCover"]) gl.uniform1f(U[id], flyKnob(id));
  gl.bindFramebuffer(gl.FRAMEBUFFER, picFbo);
  for (let i = from; i < to; i++) { gl.viewport(i * PIC_M, 0, PIC_M, PIC_M); gl.drawArrays(gl.TRIANGLES, 0, 3); }
}
function weatherDone(){ gl.bindFramebuffer(gl.FRAMEBUFFER, sky.framebuffer); gl.viewport(0, 0, cv.width, cv.height); gl.uniform1f(U.pass, 0.0); }
function makeWeather(){
  if (!wxTex) {
    wxTex = gl.createTexture(); wxFbo = gl.createFramebuffer(); picTex = gl.createTexture(); picFbo = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE0 + WX_UNIT); gl.bindTexture(gl.TEXTURE_CUBE_MAP, wxTex);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_CUBE_MAP, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_CUBE_MAP, k, gl.CLAMP_TO_EDGE);
    for (let i = 0; i < 6; i++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA, WX_N, WX_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, picTex);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 6 * PIC_M, PIC_ROWS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, picFbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picTex, 0);
    sky.cloudPicture = picTex; sky.cloudPictureRows = PIC_ROWS;
  }
  wxWind = Array.from(wind);
  if (clim && !climTex) { takeClimate(); climT = CLIM_EASE; climK = 1; }   // (the climate is here already: the weather begins as the Earth's)
  weatherFaces(0, 6); pictureFaces(0, 6); weatherDone();
}
// Each frame of a flight: the climate taken in, where it has come since the weather was made; and once it is in, some of the weather and of the deck's
// picture drawn again. While the climate is coming in, a face of each a frame (all of it every tenth of a second). After
// that the weather only drifts, a tenth of a unit in 0.4 s: a quarter of a face of the weather a frame, and a face of
// the picture every fourth frame, so that each is whole again every 24 frames.
function tendWeather(dt){
  if (!U.wx) return;
  if (clim && !climTex) takeClimate();
  if (!climTex) return;
  climT += dt; climK = sstep(0, CLIM_EASE, climT);
  const pic = (wxFace + 3) % 6;
  if (climK < 1) { weatherFaces(wxFace, wxFace + 1); pictureFaces(pic, pic + 1); wxFace = (wxFace + 1) % 6; wxStrip = 0; }
  else {
    weatherFaces(wxFace, wxFace + 1, wxStrip);
    if (wxStrip === 0) pictureFaces(pic, pic + 1);
    if (++wxStrip > 3) { wxStrip = 0; wxFace = (wxFace + 1) % 6; }
  }
  weatherDone();
}
const cldKnobs = [
  "cldCover", "cldDens", "cldScale", "cldSpeed", "cldAngle", "cldBase", "cldPitch",
  "cldGap", "cldSteps", "cldStep", "cldDot", "cldDotMin", "cldDotMax", "cldDotCurve",
  "cldDotSoft", "cldDotJitter", "cldDotThresh",
];

// The render buffer is pinned to a fixed resolution (so u_res — and
// therefore the halftone dot cell, aspect, and every size-dependent term —
// stays identical no matter the window). The canvas is then scaled to COVER
// the window (overflow cropped, never letterboxed).
// The homepage's canvas is the fixed full-window backdrop; elsewhere it is
// absolute, so it scrolls away with the page.
let dotStep = -1, dotMelt = 0, dotWas = 0, dotRate = 0;   // the clouds' dots from high up: how many steps finer than on the ground they are drawn (-1: not yet settled), how far through a melt they are (0 to 1; melted at a half), and the height's passage through the steps (where it was, and how fast): see dots
let dotScale = 1;                                   // the clouds' dots in a short window (a phone held sideways): see resize() and dots
let horizonPx = 0;                                  // horizon's distance from the page top, CSS px
const view = { cy: 0.5, visW: 1, visH: 1 };         // the window's centre and extent within the frame
function resize(){
  const W = Math.max(1, innerWidth), H = Math.max(1, innerHeight);
  const pos = ANCHOR === "top" ? "absolute" : "fixed";
  const pinEdge = () => {
    if (ANCHOR === "top") { cv.style.top = "0"; cv.style.bottom = ""; }
    else { cv.style.top = ""; cv.style.bottom = "0"; }
  };
  let cssW = W, cssH = H;
  if (!renderer && (W <= 640 || (Math.min(W, H) <= 640 && window.matchMedia && matchMedia("(pointer: coarse)").matches))) {   // (a narrow window, or a phone held sideways)
    // MOBILE: render 1:1 at device pixels. Cover-cropping the locked 4K buffer
    // makes the compositor rescale the halftone lattice at a fractional ratio,
    // which moirés into diagonal line artifacts on phone screens. Native-res
    // rendering removes the resample entirely (and cuts fill-rate ~7x).
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(W * dpr), h = Math.floor(H * dpr);
    if (w !== cv.width) cv.width = w;
    if (h !== cv.height) cv.height = h;
    cv.style.position = pos;
    cv.style.left = "0"; pinEdge();
    cv.style.transform = "";
    cv.style.width  = W + "px";
    cv.style.height = H + "px";
    // The clouds' dots are counted 208 to the canvas's height, and the clouds are marched once a dot. In a short, wide
    // window that would make them half the size they are on a phone held upright (1.8 CSS pixels a cell at 812 x 375,
    // for 3.9) and four times as many: so there they are counted fewer, to keep a cell at about 2.9 CSS pixels.
    dotScale = Math.min(1, H / 600);
  } else {
    const [lw, lh, scale = 1] = renderer ? renderer.size(W, H, SKY.res) : SKY.res;
    dotScale = scale;
    if (lw !== cv.width) cv.width = lw;
    if (lh !== cv.height) cv.height = lh;
    const s = Math.max(W / lw, H / lh);   // cover, preserve AR (crop overflow)
    // Horizontal overflow is center-cropped. Vertical overflow comes off the
    // edge opposite the anchor: never the sun on the homepage (horizon on the
    // bottom edge), never the sky on the blog (horizon raised).
    cv.style.position = pos;
    cv.style.left = "50%"; pinEdge();
    cv.style.transform = "translateX(-50%)";
    cssW = Math.round(lw * s);
    cv.style.width = cssW + "px";
    cssH = Math.round(lh * s);
    cv.style.height = cssH + "px";
  }
  gl.viewport(0, 0, cv.width, cv.height);
  view.visW = Math.min(1, W / cssW);
  view.visH = Math.min(1, H / cssH);
  view.cy = ANCHOR === "top" ? view.visH / 2 : 1 - view.visH / 2;
  // Publish where the horizon lands so pages can lay content out beneath it.
  horizonPx = (ANCHOR === "top" ? 0 : H - cssH) + HORIZON * cssH;
  document.documentElement.style.setProperty("--horizon-y", Math.round(horizonPx) + "px");
}
addEventListener("resize", resize);
resize();

let clock = 0;                                      // sky time, seconds (scaled by SKY.spd)

// ── Where the clouds are ────────────────────────────────────────────────────
// A pilot (see below) has to know where cloud is. Reading that back from the
// GPU stalls the page whenever the GPU is busy, so this mirrors the shader's
// cloud field in JS instead (hash → vnoise → fbm → cldDensity). Keep the two
// in step.
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const m289 = x => x - 289 * Math.floor(x / 289);
function hash3(x, y, z){
  x = m289(x); y = m289(y); z = m289(z);
  let n = m289((x * 34 + 1) * x + y);
  n = m289((n * 34 + 1) * n + z);
  n = m289((n * 34 + 1) * n);
  n = n / 41 + n * n / 83521;
  return n - Math.floor(n);
}
function vnoise3(x, y, z){
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = hash3(ix, iy, iz),     b = hash3(ix + 1, iy, iz),     c = hash3(ix, iy + 1, iz),     d = hash3(ix + 1, iy + 1, iz);
  const e = hash3(ix, iy, iz + 1), g = hash3(ix + 1, iy, iz + 1), h = hash3(ix, iy + 1, iz + 1), k = hash3(ix + 1, iy + 1, iz + 1);
  const ab = a + (b - a) * fx, cd = c + (d - c) * fx, eg = e + (g - e) * fx, hk = h + (k - h) * fx;
  const lo = ab + (cd - ab) * fy, hi = eg + (hk - eg) * fy;
  return lo + (hi - lo) * fz;
}
// Flying, the clouds are a shell round a small planet, and the wind carries them slowly round it: the clouds' own
// frame is the planet's, turned about a tilted axis. wind: that turn now (a mat3, by columns).
const PEAK = 4.7, HIGH = 5.6;                        // flying: how far over the cloud base the tallest cloud stands, and the thin high layer lies (PEAK and HIGH in /sky-flight.js)
const FLY = { cldBase: 4.40, cldScale: 0.42 };       // flying: the cloud base (5.0 over the sea, which is at -0.6), and the clouds' grain
const flyKnob = id => sky.pilot && id in FLY ? FLY[id] : SKY[id];
const wind = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
function setWind(){
  const ax = 0.35, ay = 0.90, az = 0.26, th = SKY.cldSpeed * clock / ((sky.radius + 2.5) * flyKnob("cldScale"));   // (the axis is a unit vector)
  const c = Math.cos(th), s = Math.sin(th), k = 1 - c;
  wind[0] = c + ax * ax * k; wind[1] = ay * ax * k + az * s; wind[2] = az * ax * k - ay * s;
  wind[3] = ax * ay * k - az * s; wind[4] = c + ay * ay * k; wind[5] = az * ay * k + ax * s;
  wind[6] = ax * az * k + ay * s; wind[7] = ay * az * k - ax * s; wind[8] = c + az * az * k;
}
// The weather over a column (u: the way out from the planet's centre, in the clouds' frame), as it is now: weatherMap
// in /sky-flight.js, with the climate where that has come.
function climAt(e, ch){                             // the climate's picture at a place on the ground, as the GPU reads it
  const x = (Math.atan2(e[2], e[0]) / (2 * Math.PI) + 0.5) * 128 - 0.5, y = Math.max(0, Math.min(63, (0.5 - Math.asin(Math.max(-1, Math.min(1, e[1]))) / Math.PI) * 64 - 0.5));
  const i = Math.floor(x), j = Math.min(62, Math.floor(y)), fx = x - i, fy = y - j, a = ((i % 128) + 128) % 128, b = (a + 1) % 128, o = j * 512 + ch;
  return ((clim[o + a * 4] * (1 - fx) + clim[o + b * 4] * fx) * (1 - fy) + (clim[o + 512 + a * 4] * (1 - fx) + clim[o + 512 + b * 4] * fx) * fy) / 255;
}
function weatherAt(u, W0, K0){                      // (W0, K0: the wind's turn and the climate's share to work with, for a search that holds them: left out, they are the present ones)
  const ax = [0.35, 0.90, 0.26], m = (sky.radius + 2.5) * FLY.cldScale, P = u.map(v => v * m), vn = (p, f, o) => vnoise3(p[0] * f + o, p[1] * f + o, p[2] * f + o);
  const w = [vn(P, 0.045, 31.0) - 0.5, vn(P, 0.045, 47.0) - 0.5, vn(P, 0.045, 59.0) - 0.5];
  for (let i = 0; i < 3; i++) P[i] += 5.0 * w[i];
  const dz = (P[0] * ax[0] + P[1] * ax[1] + P[2] * ax[2]) * 0.8, Z = P.map((v, i) => v + ax[i] * dz), lat = u[0] * ax[0] + u[1] * ax[1] + u[2] * ax[2];
  const K = K0 === undefined ? climK : K0, W = W0 || (K > 0 ? wind : wxWind);   // (the wind's turn the weather's map was drawn with: the present one while the climate steers it, the first one till then)
  const e = [W[0] * u[0] + W[1] * u[1] + W[2] * u[2], W[3] * u[0] + W[4] * u[1] + W[5] * u[2], W[6] * u[0] + W[7] * u[1] + W[8] * u[2]];   // the same place, on the ground
  const n = 1.25 * (0.50 * vn(P, 0.17, 55.6) + 0.32 * vn(Z, 0.07, 12.5) + 0.18 * vn(P, 0.37, 3.3) - 0.5);
  const b0 = (lat - 0.06) / 0.10, b1 = (Math.abs(lat) - 0.42) / 0.16, b2 = (Math.abs(lat) - 0.78) / 0.14;
  let wx = 0.5 + n + 0.07 * Math.exp(-b0 * b0) - 0.05 * Math.exp(-b1 * b1) + 0.05 * Math.exp(-b2 * b2);
  if (K > 0) {
    const ice = sstep(0.899, 0.951, Math.abs(e[1])), f = Math.max(climAt(e, 0), 0.5 * ice), low = Math.max(1 - sstep(0.15, 0.40, climAt(e, 1)), ice);
    const wet = sstep(0.75, 0.95, f);
    let s = 0.5 + n * (1 - 0.62 * sstep(0.60, 0.95, f) - 0.25 * (1 - sstep(0.2, 0.6, f))) - 0.44 + 0.56 * Math.pow(f, 0.75) + 0.04 * wet;
    s += 0.08 * (1 - 0.6 * wet) * (1 - low) * sstep(0.52, 0.64, s) - 0.85 * low * Math.max(s - 0.56, 0);
    wx += (s - wx) * K;
  }
  const lon = Math.atan2(e[2], e[0]), way = 0.85 * (1 - sstep(0.09, 0.17, Math.abs(e[1] - 0.3746))) * sstep(1.17, 1.31, lon) * (1 - sstep(2.09, 2.23, lon));   // (the opening flight's way)
  return wx + (0.57 + 0.35 * (wx - 0.5) - wx) * way;
}
// What the weather wx makes of a column (weatherOf in /sky-flight.js): how high it is heaped, how far it is a bank, a storm, and what is added to the cloud noise there.
const weatherOf = wx => { const bank = sstep(0.42, 0.66, wx), storm = sstep(0.60, 0.76, wx); return [0.55 + 0.90 * bank + (PEAK - 2.2 - 0.55) * Math.pow(storm, 1.3), bank, storm, -0.45 + 0.45 * sstep(0.34, 0.34 + 0.18, wx) + 0.08 * bank]; };
const headAt = (c, u, lean) => vnoise3(c[0] * 0.55 + 7.0 + u[0] * lean, c[1] * 0.55 + 7.0 + u[1] * lean, c[2] * 0.55 + 7.0 + u[2] * lean);
// Cloud density (0..1) at a place in the flight world — the deck, its heaps and its thunderheads (not the thin
// high layer): weather, heads, coverOf and cloudAt in /sky-flight.js. (px, py, pz): the place, from the planet's centre.
function cloudDensity(px, py, pz){
  const base = FLY.cldBase, sc = FLY.cldScale, r = Math.hypot(px, py, pz), h = r - sky.radius + sky.sea;
  if (h < base || h > base + PEAK) return 0;
  const qx = (wind[0] * px + wind[3] * py + wind[6] * pz) * sc, qy = (wind[1] * px + wind[4] * py + wind[7] * pz) * sc, qz = (wind[2] * px + wind[5] * py + wind[8] * pz) * sc;
  const ux = px / r, uy0 = py / r, uz0 = pz / r;
  const u = [wind[0] * ux + wind[3] * uy0 + wind[6] * uz0, wind[1] * ux + wind[4] * uy0 + wind[7] * uz0, wind[2] * ux + wind[5] * uy0 + wind[8] * uz0];
  const c = u.map(v => v * (sky.radius + 2.5) * sc);
  const [heap, bank, , w] = weatherOf(weatherAt(u));
  let cov = w, top = base + 0.55 + 0.25 * bank;
  if (cov <= -0.40) return 0;
  const hx = Math.max(0, Math.min(1, (h - base) / PEAK)), big = Math.abs(2 * (headAt(c, u, 0.44) * (1 - hx) + headAt(c, u, 0.91) * hx) - 1), sw = 2.5 + 0.4 * heap;
  top += heap * (0.40 + 0.60 * sstep(0, 0.70, big));
  if (h > top + 0.26 * sw) return 0;
  let n = 0, nb = 0, x = qx, y = qy, z = qz;
  for (const [m, a, b] of [[2.03, 0.5, 0.34], [2.01, 0.25, 0.33], [2.02, 0.125, 0.22], [0, 0.0625, 0.11]]) {
    const o = vnoise3(x, y, z); n += a * o; nb += b * Math.abs(2 * o - 1);
    const rx = (-0.80 * y - 0.60 * z) * m, ry = (0.80 * x + 0.36 * y - 0.48 * z) * m, rz = (0.60 * x - 0.48 * y + 0.64 * z) * m; x = rx; y = ry; z = rz;
  }
  cov += 0.25 * sstep(1.2, 2.6, top - base) - 0.15 * sstep(base + 0.5, top + 0.5, h);
  const e = top - h + sw * Math.max(-0.30, Math.min(0.26, nb - 0.30));
  if (e <= 0) return 0;
  return sstep(SKY.cldCover, SKY.cldCover + 0.31, n - 0.14 * vnoise3(qx * 4.2, qy * 4.2, qz * 4.2) + cov) * sstep(0, 0.45, e) * sstep(base, base + 0.25, h) * (1 - sstep(base + PEAK - 0.3, base + PEAK, h));
}
// Where the thunderheads are, for whatever happens under them. The weather is fixed in the clouds' own frame, which the
// wind turns round the planet about a tilted axis (sky.wind: from the planet's axes to the clouds', a mat3 by columns,
// so its transpose leads back; a whole turn takes 2π (sky.radius + 2.5) × 0.42 / SKY.cldSpeed seconds of the sky's clock).
// sky.storm(px, py, pz): over the column through a place (from the planet's centre, in the planet's own axes, as
// sky.density takes it), how much of a thunderhead stands: 0 none (clear air, the deck, a bank) … 1 the tallest. It
// leaves in sky.storm.top how high the cloud of that column tops out and in sky.storm.base the cloud base (the same
// where there is no cloud), both in the sky's units (less sky.sea: over the sea). A few noise look-ups: cheap.
// sky.storms(): every thunderhead on the globe, the biggest first: [{ at, size, top }], at the way out from the
// planet's centre to its middle IN THE CLOUDS' OWN FRAME, size and top as sky.storm gives them. Found once and kept
// while the weather is its own; once the Earth's climate steers it, storms grow and fail as the wind carries them
// from wet places to dry, and the list is made afresh once it is 5 seconds old, or when the climate has come
// further in since it was made.
// The search is 6000 workings-out of the weather, which in one frame is a frame lost on a slow processor. So the
// list is not made when it is asked for: it is kept. A search is begun when the list has grown old, a few places
// of it are done each frame of a flight and then its sorting out a little a frame (tendStorms), and sky.storms()
// hands back the last list finished. Each search holds the wind and the climate's share as they were when it
// began, so a finished list is exactly the one a single search at that moment gives. It is kept only while
// something asks for it (within STORMS_KEEP). The first search is begun at the first frame of a flight; if the
// list is asked for before one is finished, the rest of that search is done there and then.
function stormIn(u, W0, K0){
  const [heap, bank, s, w] = weatherOf(weatherAt(u, W0, K0));
  storm.base = FLY.cldBase; storm.top = w <= -0.40 ? FLY.cldBase : FLY.cldBase + 0.55 + 0.25 * bank + heap;
  return s;
}
function storm(px, py, pz){
  const r = Math.hypot(px, py, pz), x = px / r, y = py / r, z = pz / r;
  return stormIn([wind[0] * x + wind[3] * y + wind[6] * z, wind[1] * x + wind[4] * y + wind[7] * z, wind[2] * x + wind[5] * y + wind[8] * z]);
}
const STORMS_N = 6000, STORMS_STEP = 50, STORMS_OLD = 5000, STORMS_KEEP = 30000;   // the places a search looks at (spread evenly over the globe, 4 units apart); how many of them a frame; how long after one search began the next may, and how long after the list was last asked for it is still kept, ms
let stormList = null, stormsAt = 0, stormsK = -1, stormsAsked = -1e9, stormsNow = null;
function stormsSome(n){                              // the next n places of the search in hand, or of its sorting out (n = STORMS_N: all that is left of both)
  const sc = stormsNow, N = STORMS_N, all = n >= N;
  if (sc.i < N) {
    for (const end = Math.min(N, sc.i + n); sc.i < end; sc.i++) {
      const i = sc.i, y = 1 - (2 * i + 1) / N, rr = Math.sqrt(1 - y * y), a = i * 2.399963229728653, at = [rr * Math.cos(a), y, rr * Math.sin(a)], size = stormIn(at, sc.W, sc.K);
      if (size > 0.25) sc.found.push({ at, size, top: storm.top });
    }
    if (!all) return;
  }
  if (!sc.list) { sc.found.sort((p, q) => q.size - p.size); sc.list = []; sc.j = 0; if (!all) return; }
  for (const end = all ? sc.found.length : Math.min(sc.found.length, sc.j + n); sc.j < end; sc.j++) {   // (one to a system: the strongest point within 8 degrees, 13 units)
    const f = sc.found[sc.j]; if (!sc.list.some(g => g.at[0] * f.at[0] + g.at[1] * f.at[1] + g.at[2] * f.at[2] > 0.9903)) sc.list.push(f);
  }
  if (sc.j < sc.found.length) return;
  stormList = sc.list; stormsAt = sc.at; stormsK = sc.K; stormsNow = null;
}
function stormsBegin(){ stormsNow = { i: 0, j: 0, found: [], list: null, W: Array.from(climK > 0 ? wind : wxWind), K: climK, at: performance.now() }; }
function tendStorms(){                               // each frame of a flight
  if (!stormsNow) {
    const now = performance.now();
    if (stormList && (now - stormsAsked > STORMS_KEEP || now - stormsAt < STORMS_OLD || (stormsK === climK && climK <= 0))) return;
    stormsBegin();
  }
  stormsSome(STORMS_STEP);
}
function storms(){
  stormsAsked = performance.now();
  if (!stormList) { if (!stormsNow) stormsBegin(); stormsSome(STORMS_N); }
  return stormList;
}

// ── Pilot hook ───────────────────────────────────────────────────────────────
// A page can install a pilot (/ship.js does, on the game's page). Each frame pilot.step(dt) returns the flight
// camera, or null for the classic view:
//   { m: its axes in the local frame (a mat3 by columns: right, up, forward — the local frame's y is straight up
//        from the planet at the camera), alt: its altitude in the sky's units, focal,
//     pos: where it is from the planet's centre, local: the local frame's axes in the planet's (a mat3 by columns),
//     moon: the moon's centre from the camera in the local frame, and its radius,
//     sun: how large the sun looks from there (0.052 from the planet) }
// and sets sky.sunDir (toward the sun, in the local frame). pilot.drawWorld(0) paints whatever lies under the
// clouds, pilot.drawWorld(1) whatever stands in front of them, and pilot.draw() the ship; the renderer puts its
// own GL state back after each.
// The shader's sky for a sun this high (elev: the sine of its height): the colour of the air at the horizon (its
// SKY_HOR) and overhead (SKY_TOP), how much of a sunset it is (twi), how much day (sunUp) and how much night.
function skyTones(elev){
  const sunUp = sstep(-0.10, 0.12, elev), twR = sstep(-0.21, 0.23, elev), twi = sstep(0.06, 0.36, twR) * (1 - sstep(0.60, 0.98, twR)), d = sstep(0, 0.55, sunUp);
  const tone = (rows, k) => rows.map(([n, dy, tw]) => { const h = n + (dy - n) * d; return h + (tw - h) * twi * k; });
  return { twi, sunUp, night: sstep(0.06, -0.45, elev),
    haze: tone([[0.060, 0.330, 0.86], [0.112, 0.560, 0.28], [0.245, 0.820, 0.09]], 0.7), zenith: tone([[0.026, 0.060, 0.28], [0.046, 0.160, 0.14], [0.115, 0.420, 0.13]], 0.40) };
}
const sky = window.sky = {
  gl, cv, view, pilot: null, quality, framebuffer: null, jitter: null,
  materials: !!quality && quality.level !== "performance",
  horizonDip: 0,                                     // flying: how far under the level the horizon the sun sets behind lies, from the camera (radians; see sunwardDip). 0 until the first flying frame, and out of the air
  layer: { base: FLY.cldBase, top: FLY.cldBase + 1.3, peak: FLY.cldBase + PEAK, high: FLY.cldBase + HIGH },   // flying: the cloud base, the middle of the deck's tops, how high the tallest cloud stands, and where the thin high layer lies
  density: cloudDensity,
  storm, storms,                                    // flying: where the thunderheads are (see storm)
  // flying: lightning. Two flashes, each [x, y, z, strength]: a place inside a cloud, from the planet's centre in the
  // planet's own axes (as density takes it), and how bright, 0 (none) to 1. Whoever makes lightning writes it each frame
  // (/earth-fx.js); the cloud about the place, to some 4 units from it, is lit from within. Costs nothing while both are 0.
  flash: new Float32Array(8),
  cloudPicture: null, cloudPictureRows: 0,          // flying: the deck's thickness over the whole planet, as a texture (see pictureFaces)
  wind,                                             // flying: how far the wind has turned the clouds round the planet (see setWind), for the shadows /ship.js lays under them
  radius: 192 / Math.PI,                            // flying: the planet's radius at sea level, which a pilot may set
  sea: -0.6,                                        // sea level, which a pilot may set
  sunAz: 0,                                         // compass bearing of the sun (rad from +z toward +x)
  sunDir: null,                                     // flying: toward the sun, set by the pilot each frame
  flight: null,                                     // the flight sky's shader, which /sky-flight.js supplies
  usingFlight: () => !!sky.flight && progOf === sky.flight,   // whether that is the sky being drawn
  ...skyTones(Math.sin((SKY.tod * 24 - 6) / 12 * Math.PI)),   // haze, zenith, twi, sunUp, night: the sky's colours now
};

const post = renderer && renderer.create(sky, buf);

// ── Cloud buffer ────────────────────────────────────────────────────────────
// Every pixel of a halftone dot shows the same cloud, so the clouds are marched
// once per dot cell (2 × 2 jittered samples each; 3 × 3 when flying, where the
// camera moves and steadiness matters) into a small texture,
// and the full-size pass only reads it. That is ~280 thousand marches a frame
// on a desktop instead of 9 million.
const cldTex = gl.createTexture(), cldFbo = gl.createFramebuffer();
let cldW = 0, cldH = 0;
gl.bindTexture(gl.TEXTURE_2D, cldTex);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
function fillCloudBuffer(CLD_S, dots, part){         // (part: flying, which of the cloud along each look: see u_part in the flight sky)
  const cell = Math.max(cv.height / Math.max(dots, 1), 2);
  const w = Math.ceil(cv.width / cell) * CLD_S, h = Math.ceil(cv.height / cell) * CLD_S;
  gl.bindFramebuffer(gl.FRAMEBUFFER, cldFbo);
  if (w !== cldW || h !== cldH) {
    cldW = w; cldH = h;
    gl.bindTexture(gl.TEXTURE_2D, cldTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cldTex, 0);
  }
  gl.bindTexture(gl.TEXTURE_2D, null);              // never sample the texture being drawn into
  if (U.wx) { gl.activeTexture(gl.TEXTURE0 + WX_UNIT); gl.bindTexture(gl.TEXTURE_CUBE_MAP, wxTex); gl.activeTexture(gl.TEXTURE0); }   // the weather, for the march
  gl.viewport(0, 0, w, h);
  gl.uniform3f(U.cldSize, w, h, CLD_S);
  sky.cld = { tex: cldTex, size: [w, h], per: CLD_S, cell };   // the clouds as last marched, for whoever draws a light beyond them after the sky (a planet's disc): a cell is `cell` canvas pixels, counted from the top left, `per` texels to a cell; alpha is how opaque the cloud is drawn there
  gl.uniform1f(U.part, part || 1);
  gl.uniform1f(U.pass, 3.0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.uniform1f(U.pass, 0.0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, sky.framebuffer);
  gl.viewport(0, 0, cv.width, cv.height);
  gl.bindTexture(gl.TEXTURE_2D, cldTex);
}

function drawClouds(cam, samples, dots){
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  fillCloudBuffer(samples, dots, 2);
  gl.uniform1f(U.pass, 2.0);
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);   // (premultiplied: so that a light in the sky beyond the cloud can be let through it evenly: see the end of the flight sky's main)
  // The clouds go over the world untested: every world that can stand before them is drawn after them. All but the
  // sun, which goes in with the worlds beyond: seen from the far side of it, its body is before the planet and hides
  // it, and must hide its clouds too. So where the whole of the planet's air stands before the eye (seen from out in
  // space), the clouds are tested against the depths the worlds have drawn, at the depth of the nearest of that air,
  // and write none: what is nearer than all of the cloud hides it, and nothing else is any different. They pass at
  // an equal depth too: from far off a depth buffer of 16 bits cannot tell the nearest of the air from the planet's
  // own surface behind it, and the planet must not hide its own clouds (so LEQUAL, and a hair nearer than reckoned,
  // for the last digit of the arithmetic). The sun, where it hides them, is whole steps of the buffer nearer.
  let hid = false;
  if (sky.pilot.cam) {                             // (the pilot's depth planes: without them, the pass as it was)
    const c = sky.pilot.cam(), n = c.near, f = c.far;
    const near = -(sky.radius + cam.alt - sky.sea) * cam.m[7] - (sky.radius - sky.sea + sky.layer.peak + 13), z = (f + n) / (f - n) - 2 * f * n / ((f - n) * near) - 1e-6;
    if (near > 1 && z > -1 && z < 1) { hid = true; gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.uniform1f(U.z, z); }
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (hid) { gl.uniform1f(U.z, 0); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.disable(gl.DEPTH_TEST); }   // (LESS: the depth test the worlds are drawn with)
  gl.disable(gl.BLEND);
  gl.uniform1f(U.pass, 0.0);
}

let last = null;
// A steady pace on a fast screen under a finger, once it is wanted. A phone's screen may refresh 120 times a second,
// and its browser then asks for a frame every 8.3 ms. A phone that keeps that up is left to: every refresh is drawn.
// One that cannot does not look slow: a frame that takes longer than a refresh and less than two is late every other
// time, or every third, which is felt as a stutter. So, where the main pointer is a finger and the screen has been seen
// to refresh 105 times a second or more, the frames that come a refresh or more late are counted; and once a quarter
// of the last 600 frames have (a chip that is short, some three seconds of it: not a hitch, of which a visit has a
// few, nor a slow start: the loading and the first three seconds of flight are not counted), a frame is drawn at
// every other refresh from then on: half as many, all of them on time. For the rest of the visit: it does not go back.
// Two things are not mistaken for that. A screen is seen to be fast by thirty refreshes that come under 9.6 ms after
// the one before, and they must come thick: each refresh that does not takes a twentieth of one back, so that a slower
// screen whose clock slips now and then is never counted up to thirty over a long visit. And late frames that follow
// one another for three quarters of a second, with none on time among them, are not a stutter but a steady slower
// pace, which is even already and which drawing every other refresh would not change: a screen that slows itself to
// save its battery while nothing touches it, or a chip that is late at every frame alike. Every late frame is
// counted as it comes, so a burst of them counts whole; but when a run has lasted that long its marks are taken back
// out of the count, and no more of it is counted until a frame comes on time.
// The flight is stepped by the time between the frames that are drawn, before and after, as on any screen: it flies
// no slower and no more coarsely at every other refresh than on a screen that refreshes 60 times a second, and
// nothing jumps in the frame the pace changes. A mouse's screen, however fast, is left as it is; so is a phone's at
// 60 or at 90, where no refresh is ever seen to come under 9.6 ms after the one before.
const FINGER = !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
const lateWas = new Uint8Array(600);                // the last 600 frames counted: 1 where the frame came a refresh or more late
let seenAt = null, quick = 0, quickN = 0, quickSum = 0, fast = 0, lateAt = 0, lateN = 0, lateRun = 0, onTimeAt = 0, flownAt = null, every = 0;   // fast: the screen's refresh in ms, once thirty have come under 9.6 ms apart; lateRun: how many late frames have come one after another and are in the count (-1: the run is a steady pace, and out of it), since the frame on time at onTimeAt; every: the screen's refresh, once the pace is every other one (0: every refresh is drawn)
function frame(ts){
  if (FINGER && !every && seenAt !== null) {
    const gap = ts - seenAt;
    if (!fast) {
      if (gap > 1 && gap < 9.6) { quickSum += gap; quickN++; if (++quick >= 30) fast = quickSum / quickN; }
      else if ((quick -= 0.05) <= 0) quick = quickN = quickSum = 0;
    }
    else {
      const flying = !!sky.pilot && !(sky.pilot.loading && sky.pilot.loading()) && !(sky.pilot.placing && sky.pilot.placing());   // (…nor while a link's picture is held: its ground is built whole chunks a frame under the veil)
      if (!flying) flownAt = null; else if (flownAt === null) flownAt = ts;
      if (flownAt !== null && ts - flownAt > 3000 && gap < 400) {   // (a gap of 400 ms and more is the page having been away, not a late frame)
        let late = 0;
        if (gap <= 1.5 * fast) { lateRun = 0; onTimeAt = ts; }
        else if (lateRun >= 0) {
          if (ts - onTimeAt < 750) { late = 1; lateRun++; }
          else { for (let k = 1; k <= lateRun; k++) lateWas[(lateAt + 600 - k) % 600] = 0; lateN -= lateRun; lateRun = -1; }   // (the run's own marks are the last it put in)
        }
        lateN += late - lateWas[lateAt]; lateWas[lateAt] = late; lateAt = (lateAt + 1) % 600;
        if (lateN >= 150) every = fast;
      }
      else { lateRun = 0; onTimeAt = ts; }
    }
  }
  seenAt = ts;
  if (every && last !== null && ts - last < 1.5 * every) { requestAnimationFrame(frame); return; }   // (the refresh between two drawn frames: nothing is done in it, and the frame's clock does not move)
  if (last === null) last = ts;
  const dt = Math.max(0.001, ts - last) / 1000; last = ts;
  // A raised-horizon sky scrolls away with the page: stop drawing once it is
  // out of view (time pauses too, so it resumes where it left off).
  if (ANCHOR === "top" && scrollY > horizonPx) { requestAnimationFrame(frame); return; }
  // Which sky: the flight sky as soon as there is a pilot, the classic one where there is none. Where a pilot is
  // expected and has not come yet, nothing is drawn for the moment (two and a half seconds at most: then the classic sky).
  if (began === null) began = ts;
  const want = sky.pilot && sky.flight ? sky.flight : FRAG;
  if (want !== progOf) {
    if (want === FRAG && awaitsPilot && !prog && ts - began < 2500) { requestAnimationFrame(frame); return; }
    useSky(want);
  }
  if (renderer && sky.pilot) {
    if (!sky.pilot.loading() && !sky.pilot.placing()) renderer.adapt(dt);
    if (post) post.begin();
  }
  // The sky's own program and its one triangle, whatever was left in use since the last frame. Every draw of the
  // pilot's inside a frame is followed by this (see mine, below); a program that is made or used between two frames
  // is not, and without this the settings below would all be refused and the sky drawn with another's program.
  gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  clock += dt * SKY.spd;
  gl.uniform1f(U.time, clock);
  gl.uniform2f(U.res, cv.width, cv.height);
  if (U.tod) gl.uniform1f(U.tod, SKY.tod);
  gl.uniform1f(U.horizon, HORIZON);
  gl.uniform1f(U.sun, 1.0);
  const renderAsp = cv.width / Math.max(1, cv.height);
  if (!sky.pilot) {
    const winAsp = innerWidth / Math.max(1, innerHeight);
    const ellX = Math.min(SKY.ellX, 0.425 * Math.min(renderAsp, winAsp));
    gl.uniform1f(U.ellX, ellX);
    gl.uniform1f(U.ellY, SKY.ellY);
    sky.sunAz = ellX * Math.cos(Math.PI * (1 - (SKY.tod * 24 - 6) / 12));
  }
  gl.uniform1f(U.cldOn, SKY.cldOn ? 1.0 : 0.0);
  for (const id of cldKnobs) if (U[id]) gl.uniform1f(U[id], flyKnob(id));
  const cam = sky.pilot ? sky.pilot.step(Math.min(dt, 0.05)) : null;
  if (U.fly) gl.uniform1f(U.fly, cam ? 1.0 : 0.0);
  if (!cam) gl.uniform1f(U.wisp, 1);
  let dots = SKY.cldDot * dotScale;
  if (cam) {
    setWind();
    tendWeather(dt); tendStorms();
    const p = cam.posB || cam.pos, l = cam.local, lb = cam.localB || l, rot = new Float32Array(9);   // (posB, localB: in the planet's own axes, which turn with it — and its clouds with them)
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) rot[c * 3 + r] = wind[r] * lb[c * 3] + wind[3 + r] * lb[c * 3 + 1] + wind[6 + r] * lb[c * 3 + 2];
    gl.uniformMatrix3fv(U.cam, false, cam.m);
    gl.uniform1f(U.camAlt, cam.alt);
    // The camera in the lowest 0.6 of a bank (cloud over its own column, a little way up): the bank's cloud under it,
    // near by, is its last wisps, and may hide no more than this (u_wisp, see marchSky in /sky-flight.js). In clear
    // air, under the base and higher in the deck there is no such limit, and nothing is any different.
    let wisp = 1;
    { const r = Math.hypot(p[0], p[1], p[2]), c = r - sky.radius + sky.sea - FLY.cldBase;
      if (c > 0 && c < 0.6) { const k = (r + 0.45 - c) / r; wisp = 1 - sstep(0, 0.3, cloudDensity(p[0] * k, p[1] * k, p[2] * k)) * (1 - sstep(0, 0.6, c)); } }
    gl.uniform1f(U.wisp, wisp);
    gl.uniform3f(U.view, view.cy, 1 / view.visH, cam.focal);
    gl.uniform1f(U.R, sky.radius);
    gl.uniform3f(U.cldCam, wind[0] * p[0] + wind[3] * p[1] + wind[6] * p[2], wind[1] * p[0] + wind[4] * p[1] + wind[7] * p[2], wind[2] * p[0] + wind[5] * p[1] + wind[8] * p[2]);
    gl.uniformMatrix3fv(U.cldRot, false, rot);
    gl.uniformMatrix3fv(U.stars, false, l);
    gl.uniform4f(U.moon, cam.moon[0], cam.moon[1], cam.moon[2], cam.moon[3]);
    const ec = cam.ecl;                              // the moon's shadow on the planet, where the pilot gives it (see sunLeft, in the flight sky): else, none
    gl.uniform4f(U.ecl, ec ? ec.ax[0] : 0, ec ? ec.ax[1] : 0, ec ? ec.ax[2] : 1, ec ? ec.ax[3] : 0);
    gl.uniform4f(U.eclK, ec ? ec.k[0] : 0, ec ? ec.k[1] : 1, ec ? ec.k[2] : 1, ec ? ec.k[3] : 0); gl.uniform3f(U.eclL, ec ? ec.seen : 1, ec ? ec.moonlit : 1, ec ? ec.r : 1);
    gl.uniform3f(U.sunDir, sky.sunDir[0], sky.sunDir[1], sky.sunDir[2]);
    gl.uniform1f(U.sunSize, cam.sun || 0.052);
    gl.uniform1f(U.sunFx, cam.sunFx || 0);
    gl.uniform1f(U.starFx, cam.starFx || 0);
    for (let i = 0; i < 2; i++) {                    // lightning (see sky.flash): the places into the clouds' frame, at the clouds' grain
      const F = sky.flash, o = i * 4, k = Math.max(0, Math.min(1, F[o + 3] || 0)), sc = FLY.cldScale;
      gl.uniform4f(i ? U.flashB : U.flashA, (wind[0] * F[o] + wind[3] * F[o + 1] + wind[6] * F[o + 2]) * sc, (wind[1] * F[o] + wind[4] * F[o + 1] + wind[7] * F[o + 2]) * sc, (wind[2] * F[o] + wind[5] * F[o + 1] + wind[8] * F[o + 2]) * sc, k);
    }
    sky.sunAz = Math.atan2(sky.sunDir[0], sky.sunDir[2]);
    { // The flight sky's light is the sun's height over the horizon it sets behind (u_dipL: see elev in /sky-flight.js),
      // and the sky's tones here are the same.
      const out = sstep(sky.layer.peak + 1.5, sky.layer.peak + 13, cam.alt), sy = Math.max(-1, Math.min(1, sky.sunDir[1]));
      const dipL = out < 1 ? sunwardDip(cam, Math.min(dt, 0.1)) : 0;
      const eH = Math.sin(Math.min(Math.asin(sy) + dipL, Math.PI / 2)) + 0.074, tH = sstep(-0.21, 0.23, eH);   // the sky's light in the air (u_lightH in /sky-flight.js: its main's own arithmetic)
      gl.uniform4f(U.lightH, eH, sstep(-0.10, 0.12, eH), sstep(0.06, 0.36, tH) * (1 - sstep(0.60, 0.98, tH)), sstep(0.06, -0.45, eH));
      gl.uniform1f(U.dipL, dipL); sky.horizonDip = dipL;      // (sky.horizonDip: for whoever times a sunset — the sun sets, and the sky reddens, at this far under the level)
      Object.assign(sky, skyTones((1 - out) * Math.sin(Math.min(Math.asin(sy) + dipL, Math.PI / 2)) + out * sy + 0.074));
      const g = sstep(0.42, 0.20, eH) * sstep(0.03, 0.12, eH) * (1 - sstep(0.45, 0.86, sky.twi)) * (1 - out); sky.gold = g; gl.uniform1f(U.gold, g);   // the low gold before the red (gold in /sky-flight.js): the horizon's colour, for whoever hazes the far ground to it
      sky.haze = sky.haze.map((v, i) => v + ([0.98, 0.84, 0.60][i] - v) * 0.55 * g);
      // The sun's disc in the air (see the flight sky): white at its heart and warm toward the limb, redder as it sets,
      // and gold in the low gold: its two colours, the same over the whole frame.
      const tw = sstep(0.06, 0.36, tH) * (1 - sstep(0.60, 0.98, tH)), m3 = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), au = [1.0, 0.88, 0.58];
      gl.uniform3fv(U.discH, m3(m3([1.0, 0.99, 0.95], [1.0, 0.82, 0.52], 0.8 * tw), au, 0.5 * g));
      gl.uniform3fv(U.discL, m3(m3([1.0, 0.90, 0.62], [1.0, 0.50, 0.25], tw), au, 0.5 * g)); }
    // From high up the world is small in the frame: the clouds' dots are made finer to match, up to 2.7 times. They are
    // made finer in three steps, each about two fifths finer than the last, and a step once taken is held until the height
    // has moved a good way back past it (a tenth of a step either side of half way, so a ship that hovers at a step
    // does not flick between two sizes). The dots stand on a lattice counted from the frame's corner: were they made
    // finer little by little, every dot would slide toward that corner for as long as the ship climbed.
    // A step is not shown: over a quarter of a second the dots melt into even cloud (u_cldMelt in /sky-flight.js), the
    // size is changed while none of them shows, and they form again. While more steps are coming (the height will be
    // past the next within a second, at the rate it is going) the cloud stays melted, and forms once when they are not:
    // a fast climb is one soft passage, not a flicker.
    const finer = Math.log(1 + 1.7 * sstep(12, 200, cam.alt - sky.sea)) / Math.log(2.7) * 3, due = () => Math.abs(finer - dotStep) > 0.6;
    if (dotStep < 0) { dotStep = Math.round(finer); dotWas = finer; }        // (the first frame: the size for where the ship is, at once)
    dotRate += ((finer - dotWas) / dt - dotRate) * Math.min(1, dt / 0.3); dotWas = finer;
    if (dotMelt === 0 && due()) dotMelt = 1e-6;
    else if (dotMelt > 0.5 && due()) dotMelt = 1 - dotMelt;                 // (forming, and another step falls due: it melts again from where it is)
    if (dotMelt > 0 && dotMelt < 0.5) dotMelt = Math.min(0.5, dotMelt + dt / 0.5);
    else if (dotMelt === 0.5) { if (due()) dotStep = Math.round(finer); if (Math.abs(finer + dotRate * 1.0 - dotStep) <= 0.6) dotMelt += dt / 0.5; }
    else if (dotMelt > 0.5) { dotMelt += dt / 0.5; if (dotMelt >= 1) dotMelt = 0; }
    dots = SKY.cldDot * dotScale * Math.pow(2.7, dotStep / 3);
  }
  const space = cam ? sstep(sky.layer.peak + 1.5, sky.layer.peak + 13, cam.alt) : 0;
  gl.uniform1f(U.space, space);
  gl.uniform1f(U.seaY, sky.sea);
  gl.uniform1f(U.fine, dots / SKY.cldDot);
  gl.uniform1f(U.cldDot, dots); if (U.cldMelt) { const m = cam && dotMelt > 0 ? 1 - Math.abs(2 * dotMelt - 1) : 0; gl.uniform1f(U.cldMelt, m * m * (3 - 2 * m)); } sky.dotCell = Math.max(cv.height / Math.max(dots, 1), 2);   // (sky.dotCell: a cell of the clouds' lattice of dots, in canvas pixels, for whoever draws on the same lattice: the aurora)
  // From under the cloud base all the cloud is behind the world: one fill of the buffer. From in or above the clouds
  // there are two: what each look meets beyond its passing under the cloud base (the far deck under the horizon, seen
  // from below: drawn with the sky, behind the world, as from under the base, until the air is left behind, where the
  // flight sky has let it go), and then what it meets before, laid over the world.
  // Only a forced Cinematic preset takes nine rays per cell. Automatic
  // changes can reduce the number of rays without moving any dots.
  const full = !quality || quality.preference === "cinematic";
  const CLD_S = !cam ? 2 : quality && quality.level === "performance" ? 1 : full && dots <= SKY.cldDot * dotScale * 1.4 ? 3 : 2;
  const over = !!cam && cam.alt >= FLY.cldBase, beyond = over && space < 1;
  // Reject the whole atmospheric sphere against the four planes of the
  // camera frustum before paying for either of the two front-cloud passes.
  let visible = true;
  if (over && space === 1) {
    const d = sky.radius + cam.alt - sky.sea, r = sky.radius + sky.layer.peak - sky.sea + 14;
    const z = -cam.m[7] * d, y = 2 * cam.focal * view.visH, x = y / renderAsp;
    visible = z + r > 0 && Math.abs(cam.m[1] * d * x) <= z + r * Math.hypot(1, x)
      && Math.abs(cam.m[4] * d * y) <= z + r * Math.hypot(1, y) + 2 * Math.abs(0.5-view.cy) * (Math.abs(z)+r);
  }
  if (!visible || !SKY.cldOn) sky.cld = null;
  if (SKY.cldOn && (!over || beyond)) fillCloudBuffer(CLD_S, dots, 1);
  const mine = () => {                             // put the sky's GL state back after a pilot draw
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
  };
  if (over) {
    // In or above the clouds, the world below is seen through them: sky first (with the far cloud beyond the
    // horizon, while there is any), then the world, then the clouds blended over both.
    if (SKY.cldOn && beyond && sky.pilot.behind) {
      // (The pilot's stars are behind that far cloud too: so they go first, on black, and the sky with its far cloud is
      // laid over them — pass 0.25: its alpha is how far the cloud there hides a light behind it, evenly, not by its
      // dots — as from under the base. Where there is no far cloud the alpha is nothing, and this is the sky with the
      // stars added to it, as ever.)
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      sky.pilot.behind(false); mine();
      gl.uniform1f(U.pass, 0.25);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
    } else {
      gl.uniform1f(U.pass, SKY.cldOn && beyond ? 0.25 : 1.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (sky.pilot.behind) { sky.pilot.behind(false); mine(); }   // (the pilot's stars: behind everything else)
    }
    sky.pilot.drawWorld(0); mine();
    if (SKY.cldOn && visible) drawClouds(cam, CLD_S, dots);
    sky.pilot.drawWorld(1); sky.pilot.draw(); mine();
  } else if (cam && cam.behind && sky.pilot.behind) {
    // Under the clouds, with lights of the pilot's behind them (its stars, an aurora): those first, on black; then
    // the sky and its clouds as ever, in one, added to them (pass 0.25: its alpha is how far the cloud there hides a
    // light behind it: evenly, not by its dots) — so the sky is exactly the one drawn without them; and then the world
    // in front of it all.
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    sky.pilot.behind(true); mine();
    gl.uniform1f(U.pass, 0.25);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    gl.uniform1f(U.pass, 0.0);
    sky.pilot.drawWorld(0); sky.pilot.drawWorld(1); sky.pilot.draw(); mine();
  } else {
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (cam) { sky.pilot.drawWorld(0); sky.pilot.drawWorld(1); sky.pilot.draw(); mine(); }   // under the clouds, the world is in front of them
  }
  if (post && cam) post.finish(cam, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
