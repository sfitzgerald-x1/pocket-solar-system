// The flight sky — the game's page only. /sky.js draws the classic sky; where a pilot flies (/ship.js) it draws this one
// instead: the same sunset, sun, stars and halftone clouds, seen through a camera that can be anywhere in a small
// solar system. The planet is a globe, its clouds a shell round it, marched once per halftone dot; the light of
// the sky and of the clouds is the light of the place looked at, so from space the day side, the night side and
// the sunset between them are all there at once.
if (window.sky) window.sky.flight = `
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
uniform float u_cldMelt;   // while the dots are being made a step finer or coarser: how far they have melted into even cloud (0: dots; 1: even cloud, and there the lattice is changed, unseen)
uniform float u_cldDotMin;  // dotted cloud: minimum radius in cell units
uniform float u_cldDotMax;  // dotted cloud: maximum radius in cell units
uniform float u_cldDotCurve;// dotted cloud: radius contrast/response curve
uniform float u_cldDotSoft; // dotted cloud: edge softness in cell units
uniform float u_cldDotJitter;// dotted cloud: per-cell radius variation
uniform float u_cldDotThresh;// dotted cloud: alpha threshold before a dot appears
// ── flight camera (the page with the ship; see /ship.js) ──
uniform float u_fly;        // 1 = look through the flight camera; 0 = the classic fixed view
uniform mat3  u_cam;        // camera orientation in the local frame (y: straight up from the planet, at the camera): columns are its right, up and forward axes
uniform float u_dipL;      // how far under the level the horizon the sun sets behind lies, from the camera, radians: the sea's edge, or the land's own skyline toward the sun where that stands higher (sunwardDip in /sky.js)
uniform vec4  u_lightH;    // the sky's light in the air, which is one light whichever way it is looked at: the sun's height over that horizon (+0.074), and what follows from it: how much day, how much of a sunset, how much night (worked out once a frame in /sky.js: skyLight)
uniform float u_gold;      // the low gold before the red: how much of it there is, for the whole frame (0: none, which is nearly always; see gold, and sky.gold in /sky.js)
uniform vec3  u_discH;     // flying, the sun's disc: the colour of its heart…
uniform vec3  u_discL;     // …and of its limb (the same over the whole frame: worked out in /sky.js)
uniform float u_camAlt;     // camera altitude (sea level is u_seaY; the cloud layer spans u_cldBase .. u_cldBase + 1.3)
uniform vec3  u_view;       // x: frame-v of the window's centre; y: 1 / visible fraction of frame height; z: focal length
uniform float u_pass;       // 0 = sky and clouds (0.25: the same, alpha = how far the cloud hides a light behind it); 1 = sky only; 2 = clouds only, to be laid over the world and the sky already drawn (premultiplied: see the end of main); 3 = fill the cloud buffer; 4 = a face of the weather's map; 5 = the deck's thickness over the whole planet
uniform sampler2D u_cld;    // the cloud buffer: the clouds marched once per halftone cell (see cloudCell)
uniform vec3  u_cldSize;    // its width and height in texels, and the samples per cell along each axis
uniform float u_part;       // which of the cloud along a look a fill of the cloud buffer holds: 1 what the look meets after it has passed under the cloud base (from under the base, all of it); 2 what it meets before
uniform float u_space;      // flying: 0 in the weather, 1 high above it where the sky goes dark and the stars come out
uniform float u_R;          // flying: the planet is a globe of this radius, at sea level
uniform float u_seaY;       // sea level
uniform vec3  u_sunDir;     // flying: toward the sun, which is a place in space, in the local frame
uniform vec3  u_cldCam;     // flying: the camera, from the planet's centre, in the clouds' own frame — which the wind turns slowly round the planet
uniform mat3  u_cldRot;     // from the local frame to the clouds' frame
uniform mat3  u_stars;      // from the local frame to axes fixed in space, where the stars are
uniform vec4  u_moon;       // the moon: its centre from the camera, in the local frame, and its radius
uniform float u_fine;       // how many times finer than usual the clouds' dots are (from high up)
uniform float u_starFx;     // 1 where the pilot is drawing the stars itself
uniform float u_sunFx;      // how much of the sun the pilot is drawing itself (0 none … 1 all of it)
uniform float u_sunSize;    // how large the sun looks from here (0.052 from the planet)
uniform vec4  u_ecl;        // an eclipse of the sun: the way the moon's shadow points, in the local frame; w: 1 while that shadow is on the planet or its air (0: nothing is worked out)
uniform vec4  u_eclK;       // …how fast its full shadow narrows along that, and its band of partial shadow widens; and (z + w / how far along) how much bigger than the sun the moon looks
uniform vec3  u_eclL;       // the share of the sun's disc seen from the camera; the moon's own light (1, but in an eclipse of the moon); the moon's true radius
uniform samplerCube u_wx;   // the weather over the whole planet, in the clouds' frame (u_pass 4: see weatherMap): r the weather, g where the high cloud lies, b and a the heads of the heaps, low and high
uniform sampler2D u_clim;   // the Earth's own cloud climate, a picture of the whole globe (north up, 180 W at its left edge): r how cloudy each place is on the whole, g the share of that cloud that is high
uniform vec4  u_flashA;     // lightning: a flash inside the cloud (see sky.flash in /sky.js): where, in the clouds' frame at the clouds' grain; w how bright, 0 none
uniform vec4  u_flashB;     // and a second
uniform float u_wisp;       // leaving a bank by its base, or coming up into one: the most that the cloud under the camera, near by, may hide (1: no limit; see marchSky and /sky.js)
uniform float u_climK;      // how far the weather is steered by it: 0 not at all (it has not come, or will not), 1 wholly
uniform mat3  u_wxRot;      // from the clouds' frame to the planet's own, where the climate and the opening flight's way are (the wind's turn, undone)

// Precision-robust hash (permutation polynomial, mod 289). Every intermediate
// stays an exact fp32 integer, so mobile GPUs compute the SAME noise as
// desktop — the old fract(p * bigconst) hashes lose their low bits on phone
// float paths and etch diagonal artifacts into the clouds. Lattice inputs are
// floored, so the noise field tiles every 289 cells (invisible at our scales).
float hash(vec2 p){
  p = floor(p); p -= 289.0 * floor(p / 289.0);   // (mod(), spelt out: what it makes of a negative number is not the same on every GPU)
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
  p = floor(p); p -= 289.0 * floor(p / 289.0);   // (mod(), spelt out: what it makes of a negative number is not the same on every GPU)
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
float cldDensity(vec3 p, vec3 q, float base, float top, float lod){   // p: the place (y its height); q: the same place in the noise
  float env = smoothstep(base, base + 0.25, p.y) * smoothstep(top, top - 0.5, p.y);
  if (env < 0.001) return 0.0;
  float n = fbm(q) - 0.14 * vnoise(q * 4.2) * lod;     // detail only up close
  float w = mix(1.50, 0.31, lod);                      // far edge VERY soft → no aliasing boundary
  return smoothstep(u_cldCover, u_cldCover + w, n) * env;
}
// Flying, the world is a small globe: the camera stands u_R + its height over the sea from the planet's centre,
// straight up the local y axis, and the cloud layer is a shell round the planet. crossing(): how far along a ray
// its height meets a level, on the way down (rising = false) or on the way up; −1 if it never does.
float crossing(float y0, vec3 rd, float level, bool rising){
  float c0 = u_R + y0 - u_seaY, lv = u_R + level - u_seaY, b = c0 * rd.y, disc = b * b - (c0 - lv) * (c0 + lv);
  if (disc < 0.0) return -1.0;
  float t = rising ? -b + sqrt(disc) : -b - sqrt(disc);
  return t > 0.0 ? t : -1.0;
}
// The place t along a flying ray: its height (returned), whether the ray is climbing there (slope), and where
// it is in the clouds' noise (q).
float globe(float y0, vec3 rd, float t, out float slope, out vec3 q){
  vec3  c = vec3(0.0, u_R + y0 - u_seaY, 0.0) + t * rd;
  float l = length(c);
  slope = dot(c, rd) / l;
  q = (u_cldCam + u_cldRot * (t * rd)) * u_cldScale;
  return l - u_R + u_seaY;
}
float g_sunY = 1.0;                                // how high the sun stands over the clouds being marched
// The fixed view's deck (before the pilot's camera is flying): a front-to-back volumetric raymarch with IQ's
// single-tap sun shadow.
vec4 marchDeck(vec3 ro, vec3 rd, vec3 sunDir3, vec3 skyTint){
  float base = u_cldBase, top = u_cldBase + 1.3;
  vec3  drift = vec3(u_cldSpeed * u_cldAngle, 0.0, u_cldSpeed) * u_time;
  vec3  sunC = vec3(1.00, 0.92, 0.78), amb = vec3(0.55, 0.65, 0.78);
  vec4  sum = vec4(0.0);
  float jit = cellJitter(7.0);                     // dither each sample within its step (full step → dots, not lines)
  float t = 0.4, tEnd = 60.0;
  for (int i = 0; i < 90; i++){
    if (float(i) >= u_cldSteps) break;            // PERF: live step budget
    if (sum.a > 0.99 || t > tEnd) break;
    float dt = clamp(0.04 * t, 0.08, 0.9) * u_cldStep;     // step (scaled by stepX)
    // dither the SAMPLE within its own step so coarse steps scatter into stippled
    // dots instead of aligned vertical/horizontal banding lines
    float ts = t + (jit - 0.5) * dt, slope = rd.y;
    vec3 p = ro + ts * rd, q = p * u_cldScale + drift;
    if (p.y < base){ if (slope <= 0.0) break; t += max(0.30, 0.08 * t) * u_cldStep; continue; }
    if (p.y > top ){ if (slope >= 0.0) break; t += max(0.30, 0.08 * t) * u_cldStep; continue; }
    float lod = 1.0 - smoothstep(4.0, 14.0, t);            // sharp near, fully soft well before the horizon
    float d = cldDensity(p, q, base, top, lod);
    if (d > 0.01){
      float w  = (top - p.y) / max(g_sunY, 0.20);
      float ls = fbmSh((p + sunDir3 * w) * u_cldScale + drift);   // cheap 2-octave shadow
      float lit = smoothstep(0.30, 0.60, ls);
      vec3  col = amb * 0.45 + sunC * lit;
      col = mix(col, skyTint, 1.0 - exp(-0.0011 * t * t));   // aerial haze → blends into the horizon
      float a = clamp(d * u_cldDens, 0.0, 1.0);
      sum.rgb += col * a * (1.0 - sum.a);
      sum.a   += a       * (1.0 - sum.a);
    }
    t += dt;
  }
  return clamp(sum, 0.0, 1.0);
}
// ── Flying: one cloudscape ──────────────────────────────────────────────────
// The deck, its banks and clear lanes, the heaped cloud and the thunderheads are one field. Over every column of
// air the weather (a slow field, wx) says how much cloud there is and how deep it may stand: none in the clear
// lanes, a shallow broken deck, banks heaped higher, and where the weather runs highest the heaps are piled into
// towers — so the tall cloud grows out of the thick, and nothing stands on the deck from nowhere. The cloud
// itself is the soft noise it always was; what is new is that its top is not a lid: the same noise that makes
// the puffs seen from under swells and hollows the top, so from the side a cloud has a rounded body.
const float PEAK = 4.7;              // no cloud stands higher than this over the base (sky.layer.peak)
// The weather's numbers. W_CLEAR: under this the weather leaves clear air; HEAP0, HEAP1: how high the cloud is heaped
// over its sheet, everywhere and in the banks.
const float W_CLEAR = 0.34, HEAP0 = 0.55, HEAP1 = 0.90;
float g_heap = 0.0, g_top = 0.0, g_in = 0.0;       // the column last looked at: how high it is heaped, and its top; and how far inside the top the place was
vec3  g_up;                                        // …and straight up there
vec4  g_w, g_map;                                  // …and its weather (see weatherOf), and what the weather's map holds there
bool  g_flashOn = false;                           // lightning: is there a flash anywhere (else nothing is worked out for it)
float g_flash = 0.0;                               // and how much of its light the cloud this cell sees has caught
float g_fall = 0.0;                                // how steeply the ray being marched is coming down (0 level or climbing … 1 straight down)
float g_lift = 0.0;                               // what is added to the cloud noise in a bank, for each unit of bank, seen from out of the air (marchSky sets it; as deckSheet has it)
float g_far = 0.0;                                 // how far off the place being marched is: 0 within 16, 1 beyond 34 (where the steps are too long for the second octave, which is let go)
// How far the cloud's own noise swells a top (or hollows it), for each unit of noise.
float swellOf(float heap){ return 2.5 + 0.4 * heap; }
// What the weather wx makes of a column: x how high it is heaped, y how far it is a bank, z a storm, w what is added to the cloud noise there
// (under -0.4 there is no cloud at all).
vec4 weatherOf(float wx){
  float bank = smoothstep(0.42, 0.66, wx), storm = smoothstep(0.60, 0.76, wx);
  return vec4(HEAP0 + HEAP1 * bank + (PEAK - 2.2 - HEAP0) * pow(storm, 1.3), bank, storm, -0.45 + 0.45 * smoothstep(W_CLEAR, W_CLEAR + 0.18, wx) + 0.08 * bank);
}
// The weather: a field over the whole planet, drawn into a map (a cube, one face a draw) and looked up from then
// on, which is both cheaper than working it out at every step of every march and lets it be richer. Its systems
// are noise of several sizes, swirled and drawn out along the wind, and the wind carries them round the planet.
// Where they are let grow is the Earth's own doing: the climate (u_clim) says how cloudy each place on the
// ground is on the whole, and the weather passing over it is lifted or let down by that — so there is cloud along
// the equator and down the storm tracks, and clear sky over the Sahara, Arabia and Australia, and a bank that
// drifts out over a desert thins away. The share of the cloud that is high says what kind it is: where it is small
// the cloud is a flat deck with no towers (the stratus off Peru and Namibia, the Southern Ocean), elsewhere the
// thickest of it stands up as thunderheads (most over the equator's lands); and it brings the thin high streaks.
// Until the climate has come, and if it never does, the weather lies in belts round the wind's own axis instead
// (more cloud along its equator and in two belts toward its poles); u_climK eases from the one to the other.
// d: the way out from the planet's centre, in the clouds' frame.
// (The noise is shifted, by 55.6 and 12.5, to where the page's opening flight has a thunderhead off to one side
// of the setting sun; and along the first of that flight's way — west from 22 N 113 E, as the page opens — the
// weather is evened out toward an ordinary deck, so that the sunset there has cloud overhead to light and neither a
// clear sky nor a storm in front of the sun: a thin one where the climate makes that country dry, as it is in March
// west of Burma.)
vec4 weatherMap(vec3 d){
  vec3  ax = vec3(0.35, 0.90, 0.26), P = d * ((u_R + 2.5) * u_cldScale);   // (ax: the axis the wind turns the clouds about)
  P += 5.0 * (vec3(vnoise(P * 0.045 + 31.0), vnoise(P * 0.045 + 47.0), vnoise(P * 0.045 + 59.0)) - 0.5);
  vec3  Z = P + ax * (dot(P, ax) * 0.8), e = u_wxRot * d;                 // (e: the same place, on the ground)
  float n = 1.25 * (0.50 * vnoise(P * 0.17 + 55.6) + 0.32 * vnoise(Z * 0.07 + 12.5) + 0.18 * vnoise(P * 0.37 + 3.3) - 0.5);
  float lat = dot(d, ax), b0 = (lat - 0.06) / 0.10, b1 = (abs(lat) - 0.42) / 0.16, b2 = (abs(lat) - 0.78) / 0.14;
  float wx = 0.5 + n + 0.07 * exp(-b0 * b0) - 0.05 * exp(-b1 * b1) + 0.05 * exp(-b2 * b2);
  float high = 0.6 * vnoise(Z * 0.09 + 23.0) + 0.4 * vnoise(Z * 0.23 + 41.0), lon = atan(e.z, e.x);
  if (u_climK > 0.0) {
    vec2  c = texture2D(u_clim, vec2(lon / 6.2831853 + 0.5, 0.5 - asin(clamp(e.y, -1.0, 1.0)) / 3.14159265)).rg;
    float ice = smoothstep(0.899, 0.951, abs(e.y)), f = max(c.r, 0.5 * ice);   // (over the ice of the far north and south the map cannot tell cloud from snow: there it is taken as half)
    float low = max(1.0 - smoothstep(0.15, 0.40, c.g), ice);              // how far the cloud of the place is the low, flat kind
    // (the passing weather counts for less where the climate is surest: the wettest places are never clear, the driest never cloudy)
    float wet = smoothstep(0.75, 0.95, f);
    float w = 0.5 + n * (1.0 - 0.62 * smoothstep(0.60, 0.95, f) - 0.25 * (1.0 - smoothstep(0.2, 0.6, f))) - 0.44 + 0.56 * pow(f, 0.75) + 0.04 * wet;
    w += 0.08 * (1.0 - 0.6 * wet) * (1.0 - low) * smoothstep(0.52, 0.64, w) - 0.85 * low * max(w - 0.56, 0.0);
    wx = mix(wx, w, u_climK); high += u_climK * 0.30 * (c.g - 0.35);
  }
  wx = mix(wx, 0.57 + 0.35 * (wx - 0.5), 0.85 * (1.0 - smoothstep(0.09, 0.17, abs(e.y - 0.3746))) * smoothstep(1.17, 1.31, lon) * (1.0 - smoothstep(2.09, 2.23, lon)));
  // (and with it the field that heaps the cloud into heads, at the cloud base and at the height of the tallest: see heads)
  vec3  H = d * ((u_R + 2.5) * u_cldScale * 0.55) + 7.0;
  return vec4(wx, high, vnoise(H + d * 0.44), vnoise(H + d * 0.91));
}
// The column over q, in two steps. First its weather: returns 0 where there may be cloud at height h; and where
// there cannot be (clear air, or h above anything this weather could raise), how far a march may stride before
// that could change.
float weather(vec3 q, float h){
  g_up = normalize(q); g_map = textureCube(u_wx, g_up);
  float wx = g_map.r;
  g_w = weatherOf(wx); g_heap = g_w.x; g_top = u_cldBase + 0.55 + 0.25 * g_w.y;
  if (g_w.w < -0.40) return 0.3 + (W_CLEAR + 0.01 - wx) * 6.0;
  float over = h - (g_top + g_w.x + 0.26 * swellOf(g_w.x));
  if (over <= 0.0) return 0.0;
  float s = (0.3 + 0.9 * over) / (1.0 + 1.5 * g_fall);   // (the weather changes by 0.13 a unit at the very most, 0.16 with the Earth's climate steering it; and the ray may be coming down on it)
  vec4  w2 = weatherOf(wx + mix(0.13, 0.16, u_climK) * s);
  return h - s * g_fall > u_cldBase + 0.55 + 0.25 * w2.y + w2.x + 0.26 * swellOf(w2.x) ? s : 0.3 * over;
}
// Then its heads: rounded, with creases between them, shifting a little with height (so a tower swells and narrows
// as it rises: the map holds the field at the cloud base and at the height of the tallest). Sets g_top, the column's
// top at height h. keep: how much of the heaping a look from far off can still resolve.
void heads(float h, float keep){
  float big = abs(2.0 * mix(g_map.b, g_map.a, clamp((h - u_cldBase) / PEAK, 0.0, 1.0)) - 1.0);   // how far from a crease the place is
  g_top += g_w.x * mix(0.6, 0.40 + 0.60 * smoothstep(0.0, 0.70, big), keep);
}
// And what is added to the cloud noise there: the weather's share, and the body's (a deep column is solid).
float coverOf(){ return g_w.w + 0.25 * smoothstep(1.2, 2.6, g_top - u_cldBase); }
// The first two octaves of the billows at a place (the rest at their mean): enough to tell lit from shaded.
float billowSh(vec3 p){
  float b = 0.34 * abs(2.0 * vnoise(p) - 1.0);
  return b + 0.33 * abs(2.0 * vnoise(cldRot * p * 2.03) - 1.0) + 0.099;
}
// Density of cloud at p. gap: where there is none, how far the march may stride before there might be.
// (Leaves g_top and g_heap the column's, and g_in how far inside the cloud's top the place is.)
float cloudAt(vec3 p, vec3 q, float lod, out float gap){
  gap = weather(q, p.y);
  if (gap > 0.0) return 0.0;
  heads(p.y, 1.0);
  float top = g_top, sw = swellOf(g_heap), over = p.y - top - 0.26 * sw, soft = mix(1.50, 0.31, lod);
  if (over > 0.0) { gap = over * 0.4 / (1.0 + g_fall); return 0.0; }
  // The cloud's noise, as fbm() has it; and the same octaves as billows (rounded, creased between), which shape the top.
  vec3  r = cldRot * q * 2.03;
  float o = vnoise(q), n = 0.5 * o, nb = 0.34 * abs(2.0 * o - 1.0);
  o = vnoise(r); n += 0.25 * mix(o, 0.5, g_far); nb += 0.33 * mix(abs(2.0 * o - 1.0), 0.30, g_far);
  float cov = coverOf() + g_lift * g_w.y - 0.15 * smoothstep(u_cldBase + 0.5, top + 0.5, p.y);   // (a heap is widest at its base: nothing hangs in the air over a gap)
  // (where what the finer octaves could still add would not bring cloud here, they are not asked: and far off, where
  // they are let go, that is known exactly)
  if (top - p.y + sw * (nb + mix(0.099, 0.33, lod) - 0.30) <= 0.0 || n + mix(0.09375, 0.1875, lod) + cov <= u_cldCover) return 0.0;
  if (lod > 0.004) {                                     // the fine octaves, up close: far off a dot cannot resolve them
    r = cldRot * r * 2.01; o = vnoise(r); n += 0.125 * mix(0.5, o, lod); nb += 0.22 * mix(0.30, abs(2.0 * o - 1.0), lod);
    r = cldRot * r * 2.02; o = vnoise(r); n += 0.0625 * mix(0.5, o, lod); nb += 0.11 * mix(0.30, abs(2.0 * o - 1.0), lod);
  } else { n += 0.09375; nb += 0.099; }
  g_in = top - p.y + sw * clamp(nb - 0.30, -0.30, 0.26);
  if (g_in <= 0.0) return 0.0;
  if (lod > 0.004) n -= 0.14 * vnoise(q * 4.2) * lod;
  return smoothstep(u_cldCover, u_cldCover + soft, n + cov) * smoothstep(0.0, 0.45, g_in)
       * smoothstep(u_cldBase, u_cldBase + 0.25, p.y) * smoothstep(u_cldBase + PEAK, u_cldBase + PEAK - 0.3, p.y);
}
// The cloudscape between two levels, marched front to back as the deck is.
// (re: the stretch of the layer the look comes UP into from under it, wherever the camera is. fade: how far the far
// part of what is marched is left to the deck's sheet instead. near: under 1, the look comes steeply down on the
// layer from above, and is marched as if the cloud were that much nearer: finer steps and more detail, further off.)
vec4 marchSky(vec3 ro, vec3 rd, float lo, float hi, float salt, float steps, vec3 sunQ, vec3 skyTint, float thin, bool re, float fade, float near){
  float base = u_cldBase, deck = base + 1.3;
  vec3  sunC = vec3(1.00, 0.92, 0.78), amb = vec3(0.55, 0.65, 0.78);
  vec4  sum = vec4(0.0);
  float jit = cellJitter(salt), t = 0.4, tEnd = 60.0, tIn = 0.0, tOut, seen = 0.0;
  if (re || ro.y < lo) {
    tIn = crossing(ro.y, rd, lo, true); tOut = crossing(ro.y, rd, hi, true);
  } else if (ro.y > hi) {
    tIn = crossing(ro.y, rd, hi, false); tOut = crossing(ro.y, rd, lo, false);
    if (tOut < 0.0) tOut = crossing(ro.y, rd, hi, true);                    // it dips into the layer and comes out the top again
  } else {
    tOut = crossing(ro.y, rd, lo, false);
    if (tOut < 0.0) tOut = crossing(ro.y, rd, hi, true);
  }
  if (tIn < 0.0) return sum;
  g_lift = 0.30 * u_space * u_climK * (1.0 - smoothstep(40.0, 60.0, ro.y - u_seaY));   // (where the march and the sheet meet: by 60 over the sea all the deck is sheet, and what stands on it is as it was)
  t = max(t, tIn); tEnd = max(tEnd, tIn + 45.0);
  if (tOut > 0.0) tEnd = min(tEnd, tOut);
  // the deck seen from under it is lit as it always was; from above, as what stands on it is; and with the camera inside it, the one gives way to the other
  float under = hi < deck + 0.01 ? (re ? 1.0 : 1.0 - smoothstep(base + 0.3, base + 0.9, ro.y)) : 0.0;
  // With the camera in the lowest of a bank, what of the bank lies under it, near by, is its last wisps: a veil no
  // thicker than u_wisp, which grows from nothing at the base to everything 0.6 over it. (Each step of the march hides
  // by its cloud alone, however short the step, and near the camera the steps are short: without this the ground went
  // from clear to hidden over the first sixth of a unit of the camera's climb into a bank, and came back as suddenly.)
  float wisp = !re && lo < base + 0.01 && ro.y > lo ? u_wisp : 1.0;
  float least = near < 1.0 ? (tEnd - t) / 5.0 : 1e3;     // (come down on steeply, the layer is a short way through: never fewer steps through it than this)
  for (int i = 0; i < 56; i++){
    if (float(i) >= steps || sum.a > 0.99 || t > tEnd) break;
    float te = t * near;
    float dt = min(min(te < 5.0 ? max(0.04 * te, 0.08) : 0.075 * te - 0.175, 0.9) * u_cldStep, least);   // (fine near; and from 5 off it lengthens faster, to reach the far cloud)
    if (steps - float(i) < 12.5) dt = max(dt, (tEnd - t) / (steps - float(i)));           // (…and the last few steps share out whatever is left of the way, so the cloud never just stops)
    float ts = t + (jit - 0.5) * dt, slope, gap = 0.0, d = 0.0;
    vec3  p = ro + ts * rd, q;
    p.y = globe(ro.y, rd, ts, slope, q);
    g_fall = max(-slope, 0.0); g_far = smoothstep(16.0, 34.0, te);
    if (p.y >= lo && p.y <= hi) d = cloudAt(p, q, 1.0 - smoothstep(4.0, 14.0, te), gap);
    if (d > 0.01){
      float lit = 0.0, litU = 0.0;
      if (under > 0.0) {
        litU = smoothstep(0.30, 0.60, fbmSh(q + sunQ * ((deck - p.y) / max(g_sunY, 0.20) * u_cldScale)));
        litU *= 1.0 - 0.35 * smoothstep(1.6, 4.0, g_top - base);             // deep cloud has a dark belly
      }
      if (under < 1.0) {
        // A little way toward the sun, is that inside the cloud too? Then this place is on a shaded side, or in a
        // hollow, or under a taller neighbour; and the lower in a heap, the less of the sky's light reaches it.
        float e2 = g_top - (p.y + 0.9 * g_sunY) + swellOf(g_heap) * clamp(billowSh(q + sunQ * (0.9 * u_cldScale)) - 0.30, -0.30, 0.26);
        float hgt = smoothstep(base + 0.2, base + 0.7 + max(g_heap, 0.5), p.y);
        lit = (1.0 - 0.58 * smoothstep(-0.3, 1.1, e2)) * mix(0.62, 1.0, hgt);
      }
      lit = mix(lit, litU, under);
      vec3  col = amb * 0.45 + sunC * lit;
      col = mix(col, skyTint, 1.0 - exp(-0.0011 * thin * t * t));           // aerial haze → blends into the horizon
      float a = clamp(d * u_cldDens, 0.0, 1.0) * (1.0 - fade * smoothstep(8.0, 11.0, te));
      bool veiled = wisp < 1.0 && p.y < ro.y;
      if (veiled) a = min(a, max(mix(wisp, 1.0, smoothstep(3.0, 5.0, ts)) - sum.a, 0.0) / max(1.0 - sum.a, 0.001));
      seen += ts * a * (1.0 - sum.a);                                       // (how far off the cloud that is seen lies, for the lightning)
      sum.rgb += col * a * (1.0 - sum.a);
      sum.a   += a       * (1.0 - sum.a);
      if (veiled && t < 3.0 && sum.a > wisp - 0.004) t = max(t, min(3.0, tEnd) - dt);   // (the veil is as thick as it may be: nothing more is to be had until 3 off, or the layer's floor)
    }
    t += d > 0.01 ? dt : max(t < 12.0 ? 1.6 * dt : dt, gap);              // (through clear air near by, where the steps are finest, it steps out)
  }
  if (g_flashOn && sum.a > 0.004) {                      // lightning: the cloud seen here is lit by a flash according to how far from it its skin is (the light falls off over about 3 units: a flash at a thunderhead's heart is 2 or 3 from the skin)
    vec3  at = (u_cldCam + u_cldRot * (seen / sum.a * rd)) * u_cldScale, fa = at - u_flashA.xyz, fb = at - u_flashB.xyz;
    float r2 = 10.24 * u_cldScale * u_cldScale;
    g_flash += 1.5 * min(sum.a, 1.0) * (u_flashA.w * exp(-dot(fa, fa) / r2) + u_flashB.w * exp(-dot(fb, fb) / r2));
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
  float slant; vec3 p;
  globe(ro.y, rd, tm, slant, p);
  vec3  wide = p;
  slant = abs(slant);                                                   // how steeply the ray meets the sheet, which curves away
  float foot = 0.0045 * tm / sqrt(max(slant, 0.02)) * u_cldScale / u_fine;   // a dot's footprint on the sheet (between its long side and its short), in noise units
  float n = 0.0, amp = 0.5, wave = 1.0;
  for (int i = 0; i < 4; i++){
    n += amp * mix(0.5, vnoise(p), 1.0 - smoothstep(0.30, 0.75, foot / wave));
    p = cldRot * p * 2.02; amp *= 0.5; wave *= 0.5;
  }
  // (its banks and clear lanes are the weather's own, the same from far off as from near)
  float cover = 0.0;
  if (weather(wide, u_cldBase + 0.65) <= 0.0) {
    heads(u_cldBase + 0.65, 1.0 - smoothstep(0.30, 0.75, foot / 0.9));
    // (seen from out of the air, with the Earth's climate steering it, the weather's banks are whiter than its thin
    // deck: so the wet belts and the storm tracks stand out from space as they do on the Earth)
    cover = smoothstep(u_cldCover, u_cldCover + 0.55, n + coverOf() - 0.25 * smoothstep(1.2, 2.6, g_top - u_cldBase) + 0.30 * u_space * u_climK * g_w.y) * clamp((g_top - u_cldBase) / 1.3, 0.0, 1.0);
  }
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
// And over it all a thin high layer: cirrus, in patches, drawn out into streaks along the wind. One look at it
// where the ray meets its level, each octave faded once a dot can no longer resolve it, as the far deck is.
const float HIGH = 5.6;              // its height over the cloud base
vec4 cirrus(vec3 ro, vec3 rd, vec3 skyTint, float thin){
  float lev = u_cldBase + HIGH, t = crossing(ro.y, rd, lev, ro.y < lev);
  if (t < 0.0) return vec4(0.0);
  float slant; vec3 p;
  globe(ro.y, rd, t, slant, p);
  slant = abs(slant);
  vec3  up = normalize(p), col = up * ((u_R + 2.5) * u_cldScale), ax = vec3(0.35, 0.90, 0.26);   // (ax: the axis the wind turns the clouds about)
  float patch = smoothstep(0.56, 0.74, textureCube(u_wx, up).g) * (1.0 - smoothstep(0.70, 0.88, abs(dot(up, ax)))) * (1.0 - 0.65 * u_space);
  if (patch <= 0.0) return vec4(0.0);
  vec3  s = (col + ax * (dot(col, ax) * 5.0)) * 0.9;        // six times finer across the wind than along it
  float foot = 0.0045 * t / sqrt(max(slant, 0.02)) * u_cldScale / u_fine * 5.4;
  float n = 0.0, amp = 0.5, wave = 1.0;
  for (int i = 0; i < 3; i++){
    n += amp * mix(0.5, vnoise(s), 1.0 - smoothstep(0.30, 0.75, foot / wave));
    s = s * 2.03 + 9.1; amp *= 0.5; wave *= 0.5;
  }
  float a = 0.42 * (1.0 - exp(-smoothstep(0.45, 0.70, n / 0.875) * patch * 1.1 / max(slant, 0.30)));
  // (it is seen through thin air: it keeps its own light far longer than the deck does, and is lost only at the very horizon)
  vec3  c = mix(vec3(0.55, 0.65, 0.78) * 0.45 + vec3(1.00, 0.92, 0.78), skyTint * 1.16, 1.0 - exp(-0.00022 * thin * t * t));
  a *= (1.0 - smoothstep(0.80, 0.997, 1.0 - exp(-0.00012 * thin * t * t))) * smoothstep(0.0, 0.05, slant);
  a *= smoothstep(0.15, 0.80, abs(ro.y - lev));           // (flown through, it is thin air: it is lost as the camera comes up to it and found again beyond, not a sheet that jumps from overhead to underfoot)
  return vec4(c * a, a);
}
// How steeply a ray meets a level (0 grazing … 1 straight down or up), where crossing() finds that it does.
float steepAt(float y0, vec3 rd, float level){
  float c0 = u_R + y0 - u_seaY, lv = u_R + level - u_seaY, b = c0 * rd.y;
  return sqrt(max(b * b - (c0 - lv) * (c0 + lv), 0.0)) / lv;
}
// The far deck where a look crosses the middle of the slab at tm: its sheet, each of the cell's samples through its own part of the cell.
vec4 sheetAt(vec3 ro, vec3 rd, vec3 rdS, float tm, bool rising, vec3 skyTint, float thin){
  float tmS = crossing(ro.y, rdS, u_cldBase + 0.65, rising);
  return tmS > 0.0 ? deckSheet(ro, rdS, tmS, skyTint, thin) : deckSheet(ro, rd, tm, skyTint, thin);
}
// The whole of it along a ray: the deck's own slab (marched near, a sheet far off), and all that stands above it.
// A look meets cloud either before it passes under the cloud base, or after: beyond the horizon, where it comes up
// into the layer again from below. The second kind is all there is from under the base; it is drawn with the sky,
// behind the world. From in or above the clouds the first kind is laid over the world, and the second is drawn with
// the sky still (u_part says which a fill of the buffer holds), so that the far deck under the horizon is the same
// from just over the base as from just under it, and stays so on the way up until the air is left behind.
// (sea: the look ends on the sea.)
vec4 cloudscape(vec3 ro, vec3 rd, vec3 rdS, vec3 sunDir3, vec3 skyTint, float thin, bool sea){
  float base = u_cldBase, deck = base + 1.3, mid = base + 0.65;
  vec3  sunQ = u_cldRot * sunDir3;
  vec4  low = vec4(0.0), high = vec4(0.0), cl;
  bool  under = ro.y < base;
  float tU = under ? 0.0 : crossing(ro.y, rd, base, false);     // where the look passes under the cloud base (from under it, it starts there)
  if (under || u_part < 1.5) {
    // What it meets after that: the slab, then what stands on it, then the high streaks, all from below.
    // (From over the deck's top what stands on the far deck is behind it, and is let go; and all of it goes as the camera leaves the air, where the clouds keep to the planet's face: see cloudCell.)
    float keep = under ? 1.0 : 1.0 - smoothstep(0.6, 1.0, u_space), tall = under ? 1.0 : 1.0 - smoothstep(deck, deck + 2.0, ro.y);
    if (tU < 0.0 || sea || keep <= 0.0) return vec4(0.0);
    float tm = crossing(ro.y, rd, mid, true), far = smoothstep(11.0, 16.0, tm);
    if (far < 1.0) low = marchSky(ro, rd, base, deck, 7.0, u_cldSteps, sunQ, skyTint, thin, !under, 0.0, 1.0);
    if (far > 0.0) low = mix(low, sheetAt(ro, rd, rdS, tm, true, skyTint, thin), far);
    float fl = g_flash;
    if (low.a < 0.985 && tall > 0.0) { high = marchSky(ro, rd, deck, base + PEAK, 3.0, 52.0, sunQ, skyTint, thin, !under, 0.0, 1.0) * tall; g_flash = fl + (g_flash - fl) * (1.0 - low.a) * tall; }
    cl = low + high * (1.0 - low.a);
    if (ro.y < base + HIGH && cl.a < 0.985) cl += cirrus(ro, rdS, skyTint, thin) * (1.0 - cl.a);
    g_flash *= keep;
    return cl * keep;
  }
  // What it meets before: from in or above the clouds.
  bool  above = ro.y > deck, up = tU < 0.0;                // (up: it never passes under the base: it leaves the slab by its top, if it is in it at all)
  // Come down on steeply from above, the deck is marched from further off than a grazing look can be (near: by how
  // much nearer it is taken to be), before its sheet takes over.
  float tF = ro.y > mid ? crossing(ro.y, rd, mid, false) : -1.0;                             // where it comes down through the middle of the slab
  float tR = up && (ro.y < mid || tF > 0.0) ? crossing(ro.y, rd, mid, true) : -1.0;          // and where, never having left the slab by its base, it comes up through it again
  // (That is for the heights where the look of the clouds from the ground is to be kept: by 60 over the sea the camera is
  // in orbit, its dots take in too much ground for the march's detail to hold still, and the deck is its sheet, as before.)
  // (And it comes in by degrees between 8 and 14 over the sea: had at once just over the deck, where the dots are at their
  // largest, it doubled the share of the picture that changes sharply from one frame to the next at 10 up.)
  float near = true && tF > 0.0 ? mix(1.0, min(1.0, sqrt(0.15 / max(steepAt(ro.y, rd, mid), 0.001))), smoothstep(8.0, 14.0, ro.y - u_seaY) * (1.0 - smoothstep(40.0, 60.0, ro.y - u_seaY))) : 1.0;
  if (above) high = marchSky(ro, rd, deck, base + PEAK, 3.0, 52.0, sunQ, skyTint, thin, false, 0.0, near);
  float fl = g_flash;                                      // (lightning: what the nearer of the two has caught; the farther's is seen through it)
  if (!above || high.a < 0.985) {
    float farF = tF > 0.0 ? smoothstep(11.0, 16.0, tF * near) : 0.0, farR = tR > 0.0 ? smoothstep(11.0, 16.0, tR) : 0.0;
    float fade = tR > 0.0 ? farR : farF, tIn = above ? crossing(ro.y, rd, deck, false) : 0.0;
    if (tIn >= 0.0 && (fade < 1.0 || tIn * near < 11.0)) low = marchSky(ro, rd, base, deck, 7.0, u_cldSteps, sunQ, skyTint, thin, false, fade, near);
    if (farF > 0.0) low += sheetAt(ro, rd, rdS, tF, false, skyTint, thin) * (farF * (1.0 - low.a));
    if (farR > 0.0) low += sheetAt(ro, rd, rdS, tR, true, skyTint, thin) * (farR * (1.0 - low.a));
  }
  if (above) g_flash = fl + (g_flash - fl) * (1.0 - high.a); else fl = g_flash;
  if (!above && up && low.a < 0.985) { high = marchSky(ro, rd, deck, base + PEAK, 3.0, 52.0, sunQ, skyTint, thin, false, 0.0, 1.0); g_flash = fl + (g_flash - fl) * (1.0 - low.a); }
  cl = above ? high + low * (1.0 - high.a) : low + high * (1.0 - low.a);
  // (From over the deck, a look that dips into the slab and comes up out of it again without passing under the base
  // meets what stands on the deck a second time, beyond: the tall cloud on the horizon, seen from just over the deck.)
  if (above && up && cl.a < 0.985 && crossing(ro.y, rd, deck, false) > 0.0) {
    float f2 = g_flash;
    vec4  again = marchSky(ro, rd, deck, base + PEAK, 3.0, 52.0, sunQ, skyTint, thin, true, 0.0, 1.0);
    g_flash = f2 + (g_flash - f2) * (1.0 - cl.a); cl += again * (1.0 - cl.a);
  }
  if (ro.y > base + HIGH) { vec4 ci = cirrus(ro, rdS, skyTint, thin); cl = ci + cl * (1.0 - ci.a); }
  else if (up && cl.a < 0.985) cl += cirrus(ro, rdS, skyTint, thin) * (1.0 - cl.a);
  return cl;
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

// An eclipse of the sun: the share of its disc the moon leaves showing at p (a place, from the camera, in the local
// frame) — 1 all of it, 0 in the moon's full shadow. As /ship.js lights the ground and the sea by (sunLeft, there):
// where p lies between the cone of full shadow and the cone of partial shadow is exact, and the share that goes
// with it is a curve fitted to the true one.
float sunLeft(vec3 p){
  if (u_ecl.w <= 0.0) return 1.0;
  vec3 q = p - u_moon.xyz;
  float z = dot(q, u_ecl.xyz);
  if (z <= 0.0) return 1.0;
  if (u_ecl.w > 1.5) {                                   // (2: not the moon's shadow but an inner planet's, which may look twice the sun's width or half — the curve below is fitted for the moon: so the share is worked out exactly, the area by which two discs overlap)
    float far = u_eclK.w / u_eclK.z, rs = (u_eclL.z / u_eclK.z) / (far + z), rb = u_eclL.z / z, d = sqrt(max(dot(q, q) - z * z, 0.0)) * far / (z * (far + z));
    if (d >= rs + rb) return 1.0;
    if (d <= abs(rb - rs)) return rb >= rs ? 0.0 : 1.0 - rb * rb / (rs * rs);
    float over = rs * rs * acos(clamp((d * d + rs * rs - rb * rb) / (2.0 * d * rs), -1.0, 1.0)) + rb * rb * acos(clamp((d * d + rb * rb - rs * rs) / (2.0 * d * rb), -1.0, 1.0))
               - 0.5 * sqrt(max((rs + rb - d) * (d + rs - rb) * (d - rs + rb) * (d + rs + rb), 0.0));
    return clamp(1.0 - over / (3.14159265 * rs * rs), 0.0, 1.0);
  }
  float x = clamp((sqrt(max(dot(q, q) - z * z, 0.0)) - u_eclL.z + z * u_eclK.x) / (z * u_eclK.y), 0.0, 1.0);
  float k = u_eclK.z + u_eclK.w / z - 1.18, w = x * (1.0 - x);
  return x + w * (-0.2011 + x * (2.2174 + x * (-3.1159 + x * 1.9435)) + k * (-1.2954 + x * (2.8124 - x * 1.7207)));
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
  vec3 rdS = rd;                                         // the look of this one of the cell's samples, through its own part of the cell (the sheets are looked at once a sample: so a cell holds their mean over itself, not one point of them)
  if (fly) {
    rd = flyRay(cloudUv, asp2); ro.y = u_camAlt;
    float S = max(u_cldSize.z, 1.0);
    rdS = flyRay((C + (mod(floor(gl_FragCoord.xy), S) + 0.5) / S) * cell / u_res, asp2);
  }
  if (!fly && rd.y <= 0.001) return vec4(0.0);           // classic view: sky only (above the horizon)
  // 3D sun direction tracks the sky sun (sweeps L→R over the day, lower at dusk)
  vec3 sunDir3 = normalize(vec3((sunX - 0.5) * 1.4, 0.35 + 0.7 * max(elev, 0.0), 0.55));
  g_sunY = sunDir3.y;
  float thin = 1.0, ecl = 1.0, litC = -1.0;
  bool  sea = false, beyond = false;
  g_flashOn = fly && u_flashA.w + u_flashB.w > 0.0;
  if (fly) {
    float deck = u_cldBase + 1.3, hi = u_cldBase + HIGH;
    float tC = ro.y > hi ? crossing(ro.y, rd, hi, false) : 0.0;             // where the ray first comes to where cloud can be
    if (tC < 0.0) return vec4(0.0);
    sea = crossing(ro.y, rd, u_seaY, false) > 0.0;
    beyond = ro.y < u_cldBase || u_part < 1.5;                              // this fill holds what the look meets after passing under the cloud base (see cloudscape)
    if (beyond && sea) return vec4(0.0);                                    // and there the sea is in the way
    float bm = dot(u_moon.xyz, rd), dm = bm * bm - dot(u_moon.xyz, u_moon.xyz) + u_moon.w * u_moon.w;
    if (bm > 0.0 && dm > 0.0 && bm - sqrt(dm) < tC) return vec4(0.0);       // or the moon is
    // The light is the light there, not here: the sun's height over the clouds this ray meets, which from high up
    // may be half a world away — in full day, in the dusk along the edge of night, or in the dark.
    float tm = crossing(ro.y, rd, u_cldBase + 0.65, beyond);
    vec3  nrm = normalize(vec3(0.0, u_R + ro.y - u_seaY, 0.0) + rd * max(tm, tC));
    ecl = sunLeft(rd * max(tm, tC));                                        // (the moon's shadow, there)
    float sv = dot(u_sunDir, nrm);
    elev = sv + 0.074;
    sunUp = smoothstep(-0.10 - 0.24 * u_space, 0.12 + 0.22 * u_space, elev);   // (from outside the air, day gives way to night over a broad band)
    float twR = smoothstep(-0.21, 0.23, elev);
    twi = smoothstep(0.06, 0.36, twR) * (1.0 - smoothstep(0.60, 0.98, twR));
    // …and, seen from in the air, as high again as the camera's own horizon is sunk (u_dipL): the clouds about a ship
    // that is up in the air are in their sunset when its sky is, with the sun on the edge of the world as it sees it,
    // and not already in the dark under a red sky. From the ground that is nothing; and it is handed over to the light
    // of the cloud's own place as the camera leaves the air (the tones, as the sky's are: see main).
    float elevC = sin(min(asin(clamp(sv, -1.0, 1.0)) + u_dipL, 1.5708)) + 0.074, twC = smoothstep(-0.21, 0.23, elevC);
    sunUp = mix(smoothstep(-0.10, 0.12, elevC), sunUp, u_space);
    twi = mix(smoothstep(0.06, 0.36, twC) * (1.0 - smoothstep(0.60, 0.98, twC)), twi, u_space);
    litC = mix(smoothstep(-0.22, 0.06, elevC), smoothstep(-0.22, 0.06, elev), u_space);
    twi *= mix(1.0, 0.30, u_space);                                         // (a sunset's red is seen from inside the air, looking along it: from outside, the clouds along the edge of night are only faintly warm)
    vec3 skyHere = skyTint;                                                 // the colour the sky has at its horizon as it is drawn (main's SKY_HOR)
    skyTint = mix(mix(vec3(0.060,0.112,0.245), vec3(0.330,0.560,0.820), smoothstep(0.0,0.55,sunUp)), vec3(0.86,0.28,0.09), twi * 0.7);
    // (Far cloud is to melt into the sky it is seen against, and in the air that is the sky as it is drawn, not the
    // colour the light at the far cloud's own place would give: toward a low sun that place is still in full day, and
    // the far deck stood day-blue along a dusk horizon. The cloud is still LIT as its own place is.)
    skyTint = mix(skyHere, skyTint, u_space);
    sunDir3 = normalize(u_sunDir + nrm * (max(sv, 0.0) + 0.30 - sv));
    g_sunY = dot(sunDir3, nrm);
    // Far cloud goes to the colour the sky itself has at the horizon, so the deck melts into it: the tint is
    // given here with the sunset's reddening (applied below) taken out.
    skyTint /= mix(vec3(1.0), vec3(1.52, 0.60, 0.26), twi * 0.90) * (1.0 + 0.18 * twi);
    float dh = max(ro.y - deck, 0.0) / 4.4;                                 // looking down from high up, little of the way is through air
    thin = dh < 0.01 ? 1.0 : (1.0 - exp(-dh)) / dh;
    thin *= thin;
  }
  vec4 cl = fly ? cloudscape(ro, rd, rdS, sunDir3, skyTint, thin, sea) : marchDeck(ro, rd, sunDir3, skyTint);
  if (fly) {
    // From space the clouds keep to the planet's face: a ray that passes over the edge of the sea meets the shell
    // of cloud side-on, and what it finds there — the deck, a tower standing on the limb — would hang in black
    // space beyond the world's edge. So past the edge the clouds are let go.
    float c0 = u_R + ro.y - u_seaY, bb = c0 * rd.y;
    if (u_space > 0.0 && bb < 0.0) cl *= 1.0 - u_space * smoothstep(-0.15, 0.55, sqrt(max(c0 * c0 - bb * bb, 0.0)) - u_R);
  }
  // catch the sunset: strong warm/gold tint + a brightness lift at dusk
  cl.rgb = mix(cl.rgb, cl.rgb * vec3(1.52, 0.60, 0.26), twi * 0.90);
  cl.rgb *= (1.0 + 0.18 * twi);
  cl.rgb *= mix(vec3(1.0), vec3(1.08, 0.98, 0.82), u_gold);             // in the low gold the cloud is cream (the frame's gold: see main)
  if (ecl < 1.0) cl.rgb *= mix(vec3(1.0), vec3(0.16, 0.18, 0.26), (1.0 - sqrt(ecl)) * (litC < 0.0 ? smoothstep(-0.22, 0.06, elev) : litC));   // in the moon's shadow they are dark by day
  if (fly) cl.rgb *= mix(vec3(0.13, 0.16, 0.27) * mix(0.25, 1.0, u_eclL.y), vec3(1.0), (litC < 0.0 ? smoothstep(-0.22, 0.06, elev) : litC));   // by night the clouds are dark (and darker with the moon in the planet's shadow)
  // visibility: more present at night (floor 0.35) and PEAKS at sunset (twi),
  // so the deck stays bold instead of fading out with the night effect.
  float vis  = clamp(0.35 + 0.65 * sunUp + 0.55 * twi, 0.0, 1.0);
  float fade = (fly ? 1.0 : smoothstep(0.0, u_cldGap, rd.y)) * vis;
  if (g_flash > 0.0) {                                   // lightning: its light is added after the night's darkening, and the lit cloud stands out as it does by day
    cl.rgb += vec3(0.75, 0.82, 1.0) * min(g_flash, cl.a);
    fade = mix(fade, 1.0, clamp(g_flash / max(cl.a, 1e-3), 0.0, 1.0));
  }
  return vec4(cl.rgb * fade * 0.5, cl.a * fade);
}

void main(){
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);          // y down
  float asp2 = u_res.x / max(1.0, u_res.y);

  // ── Time of day → sky / sun / stars windows ──
  float aDay     = (u_tod * 24.0 - 6.0) / 12.0;
  float elev     = sin(aDay * 3.14159265);
  // Flying: the view ray, in the local frame, and the light of the sky along it — which is the sun's height where
  // the ray runs deepest into the air: here, looking up; out at the limb, looking down past it. So from space the
  // rim of the day side is blue, the night side's dark, and between them it is a sunset.
  bool fly = u_fly > 0.5;
  vec3 ray = vec3(0.0, 0.0, 1.0);
  float dipA = 0.0, limb = 1.0, limbG = 1.0, hRay = 0.0;   // how far the sea's horizon has sunk; the ray's angle above it, and above the horizon of the thick air; how high over the sea the ray stays
  float ecl = 1.0, seenHere = 1.0, moonLit = 1.0;         // an eclipse: the share of the sun left showing where the ray looks into the air, and at the camera; and the moon's own light
  if (fly) {
    ray = flyRay(uv, asp2);
    float c0 = u_R + max(u_camAlt - u_seaY, 0.0);
    dipA = acos(clamp(u_R / c0, 0.0, 1.0));
    limb = asin(clamp(ray.y, -1.0, 1.0)) + dipA;
    // In the air the sky's horizon is the world's own: the sea's edge, sunk by the dip. (It was the eye's level up to
    // 3 units and the edge of a shell 3 units over the sea above that, while the sea's edge on a world this small is 5
    // degrees under the level at 0.4 up and 14 at 3: and the strip between the two, which is sky, was a band of another
    // blue under the horizon's glow.) From outside the air the glow lies along the top of the weather, as it did.
    limbG = limb - (dipA - acos(clamp((u_R + 3.0) / max(c0, u_R + 3.0), 0.0, 1.0))) * u_space;
    vec3 nrm = vec3(0.0, 1.0, 0.0);
    hRay = c0 - u_R;
    if (ray.y < 0.0) { nrm = normalize(vec3(0.0, c0, 0.0) - ray * (c0 * ray.y)); hRay = max(c0 * sqrt(max(1.0 - ray.y * ray.y, 0.0)) - u_R, 0.0); }
    elev = dot(nrm, u_sunDir) + 0.074;             // (0.074: it is dusk with the sun a little under the level)
    // …from outside the air. In it the sky has one light whichever way it is looked at, and that is the sun's height over
    // the horizon it is seen to set behind: the dipped one. So the sky reddens as the sun's disc nears the edge of the
    // world, from any height, and a look under the level is not lit as some far place is. (On the ground the dip is
    // nothing, and this is the light it always had.) That light is u_lightH. The two are handed over as the camera
    // leaves the air, below; and it is the sky's tones that are handed over, not the sun's height: a height part way
    // between a dusk and a deep night is already night, and the sky away from a setting sun went dark in the first
    // unit or two of the way out.
    // (the air a ray is seen by lies a few units up it, looking up; a long way along it, looking level — so in the
    // moon's shadow the sky overhead is dark and the horizon, which is air beyond the shadow, still glows)
    ecl = sunLeft(ray * (ray.y < 0.0 ? max(-c0 * ray.y, 15.0) : min(4.4 / max(ray.y, 1e-3), 15.0)));
    seenHere = u_eclL.x; moonLit = u_eclL.y;
  }
  float sunUp    = smoothstep(-0.10, 0.12, elev);
  if (fly) sunUp = mix(u_lightH.y, sunUp, u_space);
  float twR      = smoothstep(-0.21, 0.23, elev);
  // Sunset window peaks as the sun DISK touches the horizon (elev ≈ 0), so the
  // sky catches fire while the sun is still visible, then fades into night.
  // Wider shoulders + a plateau at the crossing: the glow builds while the disk
  // approaches the line, holds at full strength through the crossing, and hangs
  // on as afterglow before night takes over.
  float twi      = smoothstep(0.06, 0.36, twR) * (1.0 - smoothstep(0.60, 0.98, twR));
  if (fly) twi = mix(u_lightH.z, twi, u_space);
  if (fly) twi *= mix(1.0, smoothstep(0.10, 0.85, dot(ray, u_sunDir)), u_space);   // (from outside the air the edge of night is not red: only the rim of air the sun is seen through, at the world's edge, is)
  float nightAmt = smoothstep(0.06, -0.45, elev);
  if (fly) { nightAmt = mix(u_lightH.w, nightAmt, u_space); elev = mix(u_lightH.x, elev, u_space); }
  // The low gold before the red: the sun under about 20 degrees and not yet setting; gone by the time the sunset's
  // own colours are most of the way in, so that those are as they were. It is the air's, and the eye's in it: one
  // number for the whole frame, worked out in /sky.js (u_gold; sky.gold), and nothing of it is worked here unless
  // there is some.
  float gold = fly ? u_gold : 0.0;
  float sunTheta = 3.14159265 * (1.0 - aDay);
  float sunX = 0.5 + (u_ellX / max(asp2, 0.001)) * cos(sunTheta);
  float sunY = u_horizon - u_ellY * sin(sunTheta);

  // suv: this pixel's place on the sky dome. Everything painted on the dome
  // (gradient, sun, glow, stars, horizon) is laid out in suv. In the classic
  // fixed view that is simply uv. With the flight camera it is the view ray's
  // compass bearing from the sun and its height above the horizon, so the sky
  // wraps the whole way round.
  vec2 suv = uv;
  if (fly) {
    ray = flyRay(uv, asp2);
    sunX = 0.5;                                    // the dome is laid out round the sun's own bearing
    float az = atan(ray.x, ray.z) - atan(u_sunDir.x, u_sunDir.z);
    az = mod(az + 3.14159265, 6.2831853) - 3.14159265;
    suv = vec2(sunX + az / asp2, u_horizon - tan(clamp(limbG, -1.45, 1.45)));   // measured up from the horizon, which has sunk
  }

  vec3 SKY_TOP = mix(vec3(0.026,0.046,0.115), vec3(0.060,0.160,0.420), smoothstep(0.0,0.55,sunUp));
  vec3 SKY_HOR = mix(vec3(0.060,0.112,0.245), vec3(0.330,0.560,0.820), smoothstep(0.0,0.55,sunUp));
  SKY_HOR = mix(SKY_HOR, vec3(0.86,0.28,0.09), twi * 0.7);
  // Sunset colour starts high: warm the UPPER gradient endpoint too, so a dusk
  // rose reaches toward the zenith instead of the show hugging the horizon.
  SKY_TOP = mix(SKY_TOP, vec3(0.28,0.14,0.13), twi * 0.40);
  // The moon before the sun: the sky goes to a deep twilight. The air is dark where it is in the moon's full shadow;
  // where it is only part in it, it is lit low and warm — the glow that stands all round the horizon of a place in
  // the full shadow. And the planet before the sun, as the moon has it: the night sky's light is the moon's, and
  // goes with it. (As the ground's does: /ship.js, daylight.)
  if (ecl < 1.0) {
    float left = 1.0 - (1.0 - sqrt(ecl)) * sunUp;
    SKY_TOP = mix(vec3(0.022, 0.034, 0.085), SKY_TOP, left);
    float dusk = 1.0 - sqrt(seenHere);              // (how dark it is at the camera: the glow is seen from the dark, not from the light)
    SKY_HOR = mix(vec3(0.060, 0.085, 0.16), mix(SKY_HOR, vec3(1.0, 0.58, 0.32), 3.0 * left * (1.0 - left) * dusk * dusk * (1.0 - u_space)), left);
  }
  if (moonLit < 1.0) { float dimN = 1.0 - 0.75 * smoothstep(0.03, -0.20, elev) * (1.0 - moonLit); SKY_TOP *= dimN; SKY_HOR *= dimN; }

  if (u_pass > 4.5) {                                    // drawing the deck's thickness over the whole planet, for the shadows /ship.js lays under it (see cloudPicture in /sky.js)
    vec2  g = floor(gl_FragCoord.xy);                    // six faces side by side, 193 points to a face's edge: the face, and where on it
    float f = floor(g.x / 193.0), a = (g.x - f * 193.0) / 96.0 - 1.0, b = g.y / 96.0 - 1.0, n = mod(f, 2.0) > 0.5 ? -1.0 : 1.0, h = u_cldBase + 0.65, gap;
    vec3  u = normalize(f < 1.5 ? vec3(n, a, b) : f < 3.5 ? vec3(b, n, a) : vec3(a, b, n));
    g_fall = 0.0; g_far = 0.0;
    gl_FragColor = vec4(cloudAt(vec3(0.0, h, 0.0), u * ((u_R + h - u_seaY) * u_cldScale), 1.0, gap));
    return;
  }
  if (u_pass > 3.5) { gl_FragColor = weatherMap(normalize(u_cam * vec3(2.0 * v_uv - 1.0, 1.0))); return; }   // drawing a face of the weather's map
  if (u_pass > 2.5) {                                    // filling the cloud buffer: each texel is one sample of a cell
    gl_FragColor = cloudCell(floor(gl_FragCoord.xy / u_cldSize.z), asp2, sunX, elev, sunUp, twi, mix(SKY_HOR, vec3(0.98, 0.84, 0.60), 0.55 * gold));   // (far cloud melts into the horizon as it is drawn: in the low gold, gold)
    return;
  }
  SKY_TOP = mix(SKY_TOP, vec3(0.006, 0.008, 0.030), u_space);          // climbing out of the air: the sky overhead goes dark

  float skyG = pow(clamp(suv.y / max(u_horizon - 0.02, 0.05), 0.0, 1.0), 1.6 + 5.0 * u_space);   // …and the glow sinks to the horizon
  vec3 sky = mix(SKY_TOP, SKY_HOR, skyG);
  // The low gold: a warm haze low round the whole horizon, thinning upward over a few degrees. (Laid over the sky, not
  // mixed into its horizon colour: that colour fills most of a low view, and blue mixed with gold is grey.)
  vec3 goldHor = vec3(0.98, 0.84, 0.60);
  if (gold > 0.0) { float gx = max(u_horizon - suv.y, 0.0) / 0.12; sky = mix(sky, goldHor, 0.55 * gold / (1.0 + gx * (1.0 + gx * (0.5 + 0.1667 * gx)))); }   // (falling off as exp(-gx) does, without the exponential)
  if (fly) sky *= mix(1.0, exp(-hRay / 3.2), u_space);                 // from above the air, it is a thin shell of light round the world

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
    sunOff *= 0.052 / max(u_sunSize, 0.01);                 // the sun is a place: nearer to it, it is larger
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
  if (gold > 0.0) sunCol = mix(sunCol, vec3(1.0, 0.78, 0.40), 0.6 * gold);   // (and is gold before that)
  float sunVis = smoothstep(-0.32, 0.05, fly ? u_sunDir.y + 0.074 + 0.8 * sin(dipA) : elev);          // visible as it crosses the horizon
  // (The sun is behind the moon: its own disc is not drawn where the moon's ball is — the pilot draws the moon over
  // the sky, and by day leaves the sky showing through the part of it the sun is not on, which this must not be.)
  float mAlong = dot(u_moon.xyz, ray), mOff2 = dot(u_moon.xyz, u_moon.xyz) - mAlong * mAlong, mR2 = u_moon.w * u_moon.w;
  float pastMoon = mAlong > 0.0 ? smoothstep(mR2, mR2 * 1.04, mOff2) : 1.0;
  vec3 discC = vec3(0.0), discB = vec3(0.0); float discS = 0.0, discW = 0.0, discT = 0.0;   // the sun's disc here: its colour, and that over the sky's; how strong it is; how much of it there is at this place; and how much is left of it by the cloud before it
  if (fly) {
    // Flying, the sun is its true disc (rr = 1: u_sunSize), as /sun.js draws it out of the air and as the moon and the
    // planets cross it: crisp at its edge, so that what a world's ball leaves showing is the crescent it should be, and
    // what the sea's edge leaves showing at sunset is the part of it that has not set; white at its heart and warm
    // toward the limb, gold in the low gold before the red, and redder as it sets. It stands before the sky (it is not
    // added to it); its rays and its glow, which are the air's, are added round it, and go with the share of its disc
    // that is left.
    float sw = (1.0 - u_sunFx) * sunVis * u_sun;
    if (rr < 2.4) {
      discS = min(sw, 1.0) * pastMoon;
      discC = mix(u_discH, u_discL, 0.6 * smoothstep(0.35, 1.0, rr)); discB = discC - sky;
      discW = discT = discS * smoothstep(1.03, 0.95, rr);
      sky += discB * discW;                              // (laid on whole here; what dense cloud makes of it is put right where the cloud is known: see the clouds below)
    }
    sky += sw * (0.7 + 0.2 * twi) * sunCol * (sCore * 0.25 * pastMoon + glowRays) * seenHere;
  } else
  sky += (1.0 - u_sunFx) * sunVis * u_sun * (0.7 + 0.2 * twi) * sunCol *
         ((sCore * 0.7 * seenHere + sBall) * pastMoon + glowRays * seenHere);
  // …and with the last of its disc gone behind the moon, its corona: a pale light close round the black disc, in streamers
  sky += (1.0 - u_sunFx) * sunVis * pow(1.0 - seenHere, 24.0) * vec3(0.95, 0.93, 0.90) * (0.9 * exp(-max(rr - 1.2, 0.0) * 2.4) + exp(-max(rr - 1.2, 0.0) * 0.75) * (0.10 + 0.9 * rayMod)) * smoothstep(0.9, 1.3, rr) * (mAlong > 0.0 ? smoothstep(mR2 * 0.96, mR2, mOff2) : 1.0);

  // Flying, the camera can look down on the clouds, so what lies under the
  // horizon goes in before them: dusk haze near the line, darker straight down.
  if (fly) {
    // (In the air there is no such strip: the sky's horizon is the sea's edge. It opens as the camera leaves the air, and
    // darkens as it opens, to what it is from outside.)
    vec3 below = limb > 0.0 ? SKY_HOR * (1.0 - 0.15 * u_space) : mix(vec3(0.115, 0.070, 0.135), SKY_HOR * 0.70, exp(-4.0 * max(-ray.y, 0.0)));   // over the edge of the sea it is thick air, edge on
    sky = mix(sky, below, smoothstep(u_horizon - 0.010, u_horizon + 0.010, suv.y));
  }

  // Out of the air nothing softens the sun: it glares, white, with spikes of light — unless the world is in the way.
  if (fly && u_space > 0.001 && u_pass < 1.5) {
    float shown = smoothstep(-0.04, 0.02, asin(clamp(u_sunDir.y, -1.0, 1.0)) + dipA);
    float turn = atan(sunOff.y, sunOff.x);
    float spikes = pow(abs(cos(turn * 2.0)), 40.0) * exp(-sd * 5.0) + 0.6 * pow(abs(cos(turn * 2.0 + 0.785)), 90.0) * exp(-sd * 9.0);
    sky += (1.0 - u_sunFx) * u_space * shown * seenHere * vec3(1.0, 0.97, 0.90) * (4.0 * exp(-sd * sd * 500.0) + 1.1 * exp(-sd * 14.0) + 0.30 * exp(-sd * 3.5) + 0.8 * spikes);
  }

  float bodyMask = 0.0;

  // ☁ Volumetric clouds — a real cloud layer, marched once per halftone cell
  // into the cloud buffer (see cloudCell) and drawn here as a field of dots:
  // each dot's size follows its cell's cloud cover, its colour the lit cloud.
  float cover = 0.0;                                     // cloud cover at this pixel: its dots
  float veil = 0.0;                                      // how far the cloud at this pixel hides a light that is beyond it (a star, the aurora, the far moon): evenly, by how opaque the cloud is drawn there, not by its dots
  vec3  bare = sky;                                      // the sky here with no cloud, as the sky-only pass draws it
  float open = 0.0;                                      // (the clouds-only pass) how far the look here passes clear of the world: never lower than 6 over the sea (the highest ground is 5.6)
  if (u_pass > 1.5) {
    float c0 = u_R + u_camAlt - u_seaY, along = c0 * ray.y;
    open = smoothstep(5.7, 6.0, (along < 0.0 ? sqrt(max(c0 * c0 - along * along, 0.0)) : c0) - u_R);
  }
  // (From in or above the clouds the sky's own pass draws only the cloud beyond the horizon — see cloudscape — which lies
  // where a look passes under the cloud base and over the sea: nowhere else is there anything to look up.)
  bool some = true;
  if (fly && u_pass < 0.5 && u_camAlt >= u_cldBase) {
    float c1 = u_R + u_camAlt - u_seaY, al = c1 * ray.y, peri = sqrt(max(c1 * c1 - al * al, 0.0)) - u_R;
    some = al < 0.0 && peri > -0.5 && peri < u_cldBase - u_seaY + 0.5;
  }
  if (some && u_cldOn > 0.5 && (u_pass < 0.5 || u_pass > 1.5)) {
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
    if (u_cldMelt > 0.0) {                               // a step of the dots' size is under way: the dots melt into even cloud that covers as much as they did (a dot of radius r covers pi r r of its cell)
      vec4  clP = texture2D(u_cld, P / cell * u_cldSize.z / u_cldSize.xy);
      float bP = clamp(clP.a, 0.0, 1.0);
      float radP = mix(u_cldDotMin, u_cldDotMax, pow(smoothstep(0.025, 0.50, bP), max(u_cldDotCurve, 0.001)));
      dotc = mix(dotc, step(u_cldDotThresh, bP) * 3.1416 * radP * radP, u_cldMelt);
      cloudCol = mix(cloudCol, clP.rgb * 2.0 / max(clP.a, 1e-3), u_cldMelt);
    }
    float vS = 0.0;                                      // how opaque the cloud is drawn here, smoothly from cell to cell (not its dots)
    bool  even = u_pass > 1.5 ? open > 0.0 : u_pass > 0.1;   // (the passes that hide a light beyond the cloud evenly; the plain pass does it for the sun's disc alone)
    if (even || discS > 0.0) vS = clamp(texture2D(u_cld, P / cell * u_cldSize.z / u_cldSize.xy).a, 0.0, 1.0);
    // The sun's disc is beyond the cloud. Thin and middling cloud leaves it whole and blazing: the cloud before it is
    // lit through, its dots taking most of the sun's colour. Dense cloud takes it, and its edge goes before its light:
    // the disc spreads into a soft bright patch, melting into its own glow, and only then fades; it is never a sharp
    // disc at part strength. Its glow and its rays are light in the air on this side of the cloud too, and stay. Not
    // while the moon is on the sun (what the moon leaves of it shows through cloud, as it always has), and not a low
    // sun: a setting sun is seen under the cloud and through its skirts, which stand edge-on to the eye and are opaque
    // every one.
    if (discS > 0.0) {
      float m = smoothstep(0.70, 1.0, vS) * smoothstep(0.80, 1.0, seenHere) * smoothstep(0.17, 0.35, elev), e = 1.3 * m;
      discT = discS * smoothstep(1.03 + e, 0.95 - 0.75 * e, rr) * (1.0 - smoothstep(0.55, 1.0, m));
      if (u_pass < 0.5) sky += discB * (discT - discW);
      cloudCol = mix(cloudCol, discC, 0.7 * (1.0 - smoothstep(0.0, 0.7, m)) * discT);
    }
    sky = mix(sky, cloudCol, u_pass > 1.5 ? 1.0 : dotc);
    cover = dotc;
    veil = dotc;                                         // (where the dots themselves are what hides: over the world, and in the plain pass)
    if (even) veil = vS;
  }
  if (u_pass > 1.5 && cover <= 0.0 && veil <= 0.0) discard;   // clouds-only pass: nothing here

  // ── Sunset radial glow — the essence of a sunset: light RADIATES from the
  // sun. A molten gold core around the disk bleeds through vivid orange into
  // the surrounding sky, fading with distance. Applied after the cloud
  // composite so the deck catches the same fire. Keyed to twi, so it builds
  // toward sunset and is gone by night.
  // Colour ramp runs gold at the core → orange → DEEP RED at distance, and the
  // weight falls off fast enough that sky/cloud structure stays visible.
  float sdG = sd * (1.0 + 1.6 * u_space);              // out of the air there is less of it to light: the glow draws in round the sun
  // (It is light scattered in the air between the eye and a low sun: seen from inside the air. As the eye leaves the
  // air it goes, wholly: from outside, the only warmth by the sun is the thin line of the air itself along the world's
  // edge (SKY_HOR, above), and the sun stands white on black.)
  float inAir = 1.0 - u_space;
  float e23 = exp(-sdG * 2.3), e10 = exp(-sdG);            // (the ember's two falls from the sun: worked once, and the low gold about the sun is shaped from them too)
  float ember = twi * clamp(0.85 * e23 + 0.34 * e10, 0.0, 1.0) * inAir;
  vec3 emberCol = mix(vec3(0.62, 0.13, 0.05), vec3(1.08, 0.70, 0.22), exp(-sd * 2.0));
  // Flying, the glow belongs to the sky and the clouds, not to the land under the horizon.
  float glowOn = fly ? mix(smoothstep(u_horizon + 0.03, u_horizon + 0.004, suv.y), 1.0, cover) : 1.0;
  float goldG = gold > 0.0 ? gold * clamp(0.80 * e23 * e10 + 0.22 * e10 * sqrt(e10), 0.0, 1.0) : 0.0;   // a gold about the low sun, tighter and paler than the ember that follows it (shaped from the ember's own two falls)
  if (gold > 0.0) sky = mix(sky, vec3(1.0, 0.82, 0.46), goldG * 0.60 * glowOn);
  sky = mix(sky, emberCol, ember * 0.62 * glowOn);
  sky += glowOn * inAir * twi * exp(-sd * sd * 26.0) * vec3(0.38, 0.20, 0.05);  // molten core
  if (u_pass > 1.5) {                                    // (and the same on the sky with no cloud, for the clouds-only pass)
    float glow0 = smoothstep(u_horizon + 0.03, u_horizon + 0.004, suv.y);
    bare = mix(mix(bare, vec3(1.0, 0.82, 0.46), goldG * 0.60 * glow0), emberCol, ember * 0.62 * glow0) + glow0 * inAir * twi * exp(-sd * sd * 26.0) * vec3(0.38, 0.20, 0.05);
  }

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
  if (fly && starry > 0.001 && u_pass < 1.5 && limb > 0.0) {
    vec3 sr = u_stars * ray;                             // the ray in axes fixed in space: the stars do not move as the ship does
    vec3 ar = abs(sr);
    float big = max(ar.x, max(ar.y, ar.z));
    vec2 f; float face;
    if (ar.y >= big)      { f = sr.xz / ar.y; face = sr.y > 0.0 ? 0.0 : 265.0; }
    else if (ar.x >= big) { f = sr.zy / ar.x;  face = sr.x > 0.0 ? 53.0 : 106.0; }
    else                  { f = sr.xy / ar.z;  face = sr.z > 0.0 ? 159.0 : 212.0; }
    vec2 g  = f * 46.0 + 46.0;                           // (cells counted from the face's corner, so none has a negative number)
    vec2 gi = floor(g) + face;
    vec2 gf = fract(g) - 0.5;
    float sh = hash(gi);
    vec2 off = (vec2(hash(gi + 1.0), hash(gi + 4.0)) - 0.5) * 0.7;
    float sz  = 0.05 + 0.13 * hash(gi + 2.0);
    float tw  = mix(0.60 + 0.40 * sin(u_time * 2.5 + sh * 50.0), 1.0, u_space);   // they twinkle only through air
    float star = step(0.80, sh) * smoothstep(sz, sz * 0.25, length(gf - off)) * (0.30 + 0.70 * hash(gi + 5.0)) * tw;
    star *= (1.0 - u_starFx) * starry * smoothstep(0.0, mix(0.30, 0.03, u_space), limb) * smoothstep(mix(0.10, 0.045, u_space), mix(0.55, 0.085, u_space), sd) * (1.0 - veil) * (1.0 - bodyMask);   // in space there are stars right up to the sun's disc
    sky += star * vec3(0.92, 0.95, 1.0) * 1.3;
  }

  // flat blank horizon
  float gline = u_horizon;
  float gmask = fly ? 0.0 : smoothstep(gline - 0.010, gline + 0.010, uv.y);
  vec3 col = mix(sky, vec3(0.012, 0.020, 0.045), gmask);

  // faint grain to kill banding
  float grain = (hash(uv * u_res + u_time * 61.0) - 0.5) * 0.015;   // *61: integer-hash grain still animates per frame
  col = clamp(col + grain, 0.0, 1.0);
  if (u_pass > 1.5) {
    // The clouds, laid over the world and over the sky that is already drawn. Over the world a cloud's dots hide what
    // is under them, as ever. But a light beyond the cloud — a star, the far moon, the aurora where it stands in the
    // sky — is not hidden by the dots as such, which would put a dark dot in a star's heart and make the stars blink
    // as the lattice passes over them: it is dimmed evenly, by how opaque the cloud is drawn there (veil), dot or no
    // dot. The sky is drawn before this pass, with the lights in it, so that is done here by what is laid over it:
    // (the cloud's dots over the bare sky) less the share of the bare sky that is let through, with that share of
    // whatever is there let through. Where there is only sky this is the cloud's dots over the sky exactly, as it
    // always was. (t: the share let through; never more than leaves the cloud's own colour whole.)
    // "Sky" is where the look passes clear of the world (open).
    bare = clamp(bare + grain, 0.0, 1.0);
    vec3  room = 1.0 - cover + cover * col / max(bare, vec3(0.004));
    float t = clamp(min(1.0 - veil, min(room.r, min(room.g, room.b))), 0.0, 1.0);
    // (The sun's disc is laid on whole in the sky already drawn. Through this cloud it is to be what it is from under
    // cloud — the cloud's dots over the disc, and the disc as dense cloud leaves it (discT) — so the bare sky that is
    // laid over it carries the difference.)
    if (discS > 0.0) { float den = 1.0 - t - cover; bare = max(bare + discB * ((abs(den) > 0.002 ? ((1.0 - cover) * discT - t * discW) / den : discW) - discW), 0.0); }
    gl_FragColor = mix(vec4(col * cover, cover), vec4(cover * col + (1.0 - t - cover) * bare, 1.0 - t), open);
    return;
  }
  gl_FragColor = vec4(col, u_pass > 0.1 && u_pass < 0.5 ? veil : 1.0);   // (pass 0.25: the whole sky, its alpha how far the cloud hides what is behind it, to be laid over the lights that are)
}`;
