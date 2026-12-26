// The aurora — the game's page only. Two ovals of light round the Earth's magnetic poles, on its night side: curtains
// hanging in a thin layer over the top of the weather, rayed, folded, drifting, surging and fading. Rays follow
// the magnetic field from a violet hem through green into red. From the ground they stand overhead and toward
// the pole. From orbit they are rings round the ends of the world.
//
// This file only draws. /ship.js says where the Earth is, how it is turned and where the sun is, and calls
// window.auroraFx.draw in its own camera and projection (see project(), below, which is ship.js's). Everything
// here follows from the time it is handed: no clock is read and nothing is random from frame to frame.
//
//   auroraFx.init(gl)       starts compilation and makes one noise texture (shared unit 7). With parallel
//                           compilation draw waits for the first completed frame without blocking the game.
//   auroraFx.visible(p)     whether any of it could be seen with these params (the same as draw's): arithmetic alone, no
//                           GL, a few millionths of a second. False where the camera is in daylit air, and when
//                           no part of either oval is at once in the dark, in the frame and clear of the globe;
//                           draw asks it too, and then draws nothing.
//   auroraFx.draw(gl, p)    p: { center: [x, y, z]   the Earth's centre from the camera, in the world's axes and units
//                                radius              its radius at sea level
//                                earth               the Earth's own axes in the world's — its X, its Y (north), its Z —
//                                                    nine numbers (else it is not turned). A place at latitude a,
//                                                    east longitude o is at [cos a cos o, sin a, cos a sin o] on them.
//                                sun: [x, y, z]      toward the sun from the Earth, in the world's axes
//                                cam                 the camera's axes in the world's — right, up, forward — nine numbers
//                                proj: [x, y, z]     as ship.js's u_proj: clip scale across and up, clip y offset per unit depth
//                                depth: [a, b]       as ship.js's u_depth: clip z = depth * a + b
//                                time                seconds
//                                size: [w, h]        the canvas, in pixels (else the drawing buffer's)
//                                base, top           the heights its curtains hang between, over the sea (7.0, 11.5): its
//                                                    foot just over the cloud deck, and no taller than the real ones are
//                                                    for their height
//                                deckTop             the height of the top of the cloud deck (6.3): see part. (cloudTop,
//                                                    the height of the tallest towers, is no longer needed: a tower may
//                                                    stand up into the light, and hides what is behind it)
//                                part                1: only what the clouds may be in front of, to be drawn before the
//                                                    clouds are laid over the scene; 2: only what is surely this side of
//                                                    them — what is looked down on from above, with the deck beyond it —
//                                                    to be drawn after; else all of it
//                                noDepth             true: drawn without regard to the depth already there — for when it goes in
//                                                    before the world, which is then drawn over it (from under the clouds)
//                                strength            how bright (1)
//                                dance               how much it moves: 0 the calmest (about a third the pace, and no sway,
//                                                    waves or ripple), 0.5 calm, which is the default, 1 lively, 2 wild.
//                                                    It sets the pace of the clock its motion runs by, so it is to be
//                                                    left alone from frame to frame, not turned up and down
//                                air: [a, b]         the heights between which the camera leaves the air (9, 23): in
//                                                    the air by day the sky is too bright to see it through
//                                dots                0..1: how much of the clouds' halftone it wears: 0 a smooth glow,
//                                                    1 all of it in dots, and between them dots in a glow (0.5)
//                                dotCell             the size of a cell of the clouds' lattice of dots, in pixels: else
//                                                    it is worked out by the clouds' own rule, from the camera's height
//                                airglow             0..1: the faint line of light round the night limb that the real
//                                                    aurora stands on, seen from above it (none) }
//                           It reads the depth already drawn and writes none; it only adds light. It puts back the
//                           GL state it changes, but for two things it leaves as sun.js does: the blend function
//                           (ONE, ONE) and the depth mask (on).
//   auroraFx.poles          where the ovals are centred: [latitude, east longitude] north and south, in degrees
//   auroraFx.state(time, dance)   how lively each oval is at a time, 0.2..1, north then south — should anything want to know
//   auroraFx.palette        its colours, for whoever might light the snow or the sea by it
(() => {
"use strict";
const POLE = [80.7, -72.7];         // the north geomagnetic pole: latitude, east longitude. The southern one is opposite it
const OVAL = 20.5, LEAN = 4.0;      // an oval's radius, in degrees from its pole; and how far its centre stands off the pole, away from the sun
const ARCS = 3, APART = 2.1;        // curtains to an oval, one inside another (the middle one the long arc, the others its sometime doubles); and how far apart, in degrees
const SEG = 1440, VSEG = 180;       // pieces along a curtain, right round the oval (many, so that a small curl travelling along a foot seen from close under it is a curve, not corners that crawl); and along the veil
const VEIL = 5.5;                   // half the width of the veil, the faint glow the curtains hang in, in degrees
const BASE = 7.0, TOP = 11.5;       // the heights it hangs between, over the sea, where none are given: its foot just over the cloud deck, its green in the lowest two or three, its red thinning out above
const DECK = 6.3;                   // …and the top of that deck
const DOTS = 0.5;                   // how much of the clouds' halftone it wears, where it is not said
const RIM = 96;                     // pieces round the airglow's line
const HEM = 0.40;                   // half the width of a curtain's foot, seen from under or over it, in degrees
const RAD = Math.PI / 180;
// Each pass uses the same spectrum. The upper oxygen line reddens in
// shadow, with the last sunlit rays remaining blue-violet.
const palette = { green: [0.22, 1, 0.38], teal: [0.10, 0.74, 0.84], red: [0.98, 0.12, 0.36], violet: [0.46, 0.23, 1], hem: [0.85, 0.15, 0.75], airglow: [0.32, 0.84, 0.65] };
const rgb = key => "vec3(" + palette[key].map(v => v.toFixed(2)).join(",") + ")";

const HEAD = `uniform vec4 u_proj; uniform vec2 u_depth;
vec4 project(vec3 p){ return vec4(p.x * u_proj.x, p.y * u_proj.y + p.z * u_proj.z, p.z * u_depth.x + u_depth.y, p.z); }
`;
// Where a curtain stands, and how bright it is there. An oval is measured round its own pole: s, 0..1, is how far
// round, and the curtain's foot is a line that wanders either side of a circle — a slow meander, folds, and small
// curls — each a wave that travels along it. (A fold pushes the line along as well as across, so it leans over
// like a breaking wave: the S the real ones are drawn in.)
const FOOT = `attribute vec3 a_p;                // how far round, 0..1; up or across, 0..1; and which strip
uniform mat3 u_fr;                  // the oval's axes in the camera's: two across it, and its pole
uniform vec3 u_c;                   // the Earth's centre from the eye, in the camera's axes
uniform vec4 u_o;                   // the oval's radius; how far it leans; the cosine and sine of where midnight is on it
uniform vec4 u_h;                   // the radius its foot hangs at; how tall it is; how lively it is; where its first burst is
uniform vec3 u_sun;                 // toward the sun, on the oval's axes
uniform vec4 u_w[4];                // how far each of its waves has run
uniform vec4 u_f;                   // how big the meander, the folds and the curls are; how strong the first burst
uniform vec4 u_m;                   // how far its sway, its two waves of brightness and its ripple have run
uniform vec4 u_g;                   // how big the sway, the waves of brightness and the ripple are; how strong the second burst
uniform float u_b;                  // where the second burst is
` + HEAD + `const float TAU = 6.2831853;
// A burst: a knot of light that runs along the oval, the curtain under it brighter, taller and thrown into folds.
float burst(float ph){ return u_f.w * exp(-40.0 * (1.0 - cos(ph - u_h.w))) + u_g.w * exp(-40.0 * (1.0 - cos(ph - u_b))); }
float lat(float ph, float k){
  float cm = cos(ph) * u_o.z + sin(ph) * u_o.w;
  return u_o.x + u_o.y * cm + (k - 1.0) * ${(APART * RAD).toFixed(5)}
       + u_f.x * (sin(3.0 * ph + u_w[0].x + 0.3 * k) + 0.6 * sin(5.0 * ph - u_w[0].y + 0.5 * k) + 0.4 * sin(8.0 * ph + u_w[0].z - 0.4 * k));
}
vec3 foot(float s, float k, float flash){
  float ph = TAU * s, th = lat(ph, k), bu = 1.0 + 0.3 * flash;
  float e2 = 0.5 + 0.5 * sin(2.0 * ph + u_w[1].x + 2.1 * k), a2 = 23.0 * ph + u_w[1].y + 3.0 * k + 2.2 * sin(4.0 * ph + u_w[1].z + k);
  float e3 = 0.5 + 0.5 * sin(3.0 * ph - u_w[2].x + 1.3 * k), a3 = 53.0 * ph + u_w[2].y + 5.0 * k + 2.6 * sin(7.0 * ph - u_w[2].z + 2.0 * k);
  e2 *= e2 * u_f.y * bu; e3 *= e3 * u_f.z * bu;
  // the sway: the whole curtain swinging to and fro where it hangs, here one way and a little along the other
  th += e2 * sin(a2) + e3 * sin(a3) + u_g.x * sin(9.0 * ph + 1.7 * k) * sin(u_m.x + 1.3 * k + 2.0 * sin(2.0 * ph + k));
  float st = sin(th);
  // Let small curls turn further than the broad swells. A wide fold
  // doubled right back on itself projects as a solid stripe of light.
  ph += (0.56 * e2 * cos(a2) + 0.80 * e3 * cos(a3)) / st;
  return vec3(st * cos(ph), st * sin(ph), cos(th));
}
// In coordinates around a magnetic pole, the field is proportional to
// 3 dot(pole, d) d - pole. Keep its radial component at one so h is
// altitude. Opposite poles both trace outward into the magnetosphere.
vec3 field(vec3 d){ return 1.5 * d - vec3(0.0, 0.0, 0.5 / d.z); }
// Measure the tangent over a short chord. Hold burst strength constant
// over this tiny distance, so we can reuse the foot and flash.
vec3 direction(float s, float k, float flash, vec3 d){
  return foot(s + ${(0.28 / SEG).toFixed(7)}, k, flash) - d;
}
// (this world is small and its air tall: the sky toward the sun is bright long after sunset, so its night begins late)
float night(vec3 d){ return 1.0 - smoothstep(-0.34, -0.10, dot(d, u_sun)); }
// How bright curtain k is at a place along it; how lively; and how far its hem is lifted there. Each curtain is a
// run of arcs that come and go along the oval, more of them and longer the livelier the night; brightest toward
// midnight; waves of brightness pass along it, a long one and a longer going the other way; a ripple runs along
// its hem, lifting it and brightening it by turns; and the bursts.
vec3 glow(float s, float k, vec3 d, float bu){
  float ph = TAU * s, cm = cos(ph) * u_o.z + sin(ph) * u_o.w;
  float g = 0.5 + 0.30 * sin(ph + u_w[3].x + 2.1 * k) + 0.24 * sin(2.0 * ph - u_w[3].y + 4.2 * k) + 0.16 * sin(5.0 * ph + u_w[3].z + 1.1 * k);
  float lo = mix(0.62, 0.10, u_h.z) + 0.24 * abs(k - 1.0), arc = smoothstep(lo, lo + 0.30, g);
  float wave = 1.0 + u_g.y * (sin(5.0 * ph - u_m.y + 1.3 * k) + 0.6 * sin(3.0 * ph + u_m.z - 0.7 * k));
  float rip = 0.5 + 0.5 * sin(37.0 * ph - u_m.w + 2.0 * k + 2.0 * sin(5.0 * ph + k));
  float e = (arc * (0.42 + 0.58 * u_h.z) * wave * (1.0 + 0.35 * u_g.z * (rip - 0.5)) + bu) * (0.55 + 0.45 * cm) * night(d);
  return vec3(e * (1.0 - 0.32 * abs(k - 1.0)), clamp(u_h.z * arc * 1.2 + bu, 0.0, 1.0), 0.045 * u_g.z * rip);
}
`;
// A curtain extends along the magnetic field. Billows appear brighter
// seen edge-on. Looking down a field line, its footprint takes over.
const CURT_VS = FOOT + `varying vec3 v_pos; varying vec4 v_a; varying vec4 v_s;
void main(){
  float s = a_p.x, k = a_p.z, flash = burst(TAU * s);
  vec3 d = foot(s, k, flash), axis = field(d), g = glow(s, k, d, flash);
  // no taller than its light reaches: where it is dark there is no sheet at all, and a quiet arc is a low one
  float u = a_p.y * step(0.0005, g.x) * mix(0.55, 1.0, smoothstep(0.0, 0.4, g.y));
  v_pos = u_c + u_fr * (d * u_h.x + axis * (u * u_h.y));
  vec3 r = normalize(v_pos);
  // seen aslant there is more of it to look through, as at a fold (dead edge on it is a sliver, and let go); and
  // seen from straight below or above it is a line, and there its foot is drawn in its place (see FLAT)
  float face = abs(dot(u_fr * normalize(cross(axis, direction(s, k, flash, d))), r));
  float thick = inversesqrt(face * face + 0.49) * smoothstep(0.0, 0.42, face)
              * (1.0 - smoothstep(0.95, 0.998, abs(dot(u_fr * normalize(axis), r))));
  v_a = vec4(s, u, g.x * thick, g.y);
  // Curtain, twilight, hem lift, and height relative to this section's crown.
  v_s = vec4(0.37 * k, smoothstep(-0.34, -0.12, dot(d, u_sun)), g.z, a_p.y);
  gl_Position = project(v_pos);
}`;
const TAIL = `
uniform sampler2D u_n;
uniform vec3 u_c;
uniform vec4 u_t;                   // how far the rays' grain has run, along and through
uniform vec4 u_k;                   // how bright; how tall the layer is; the cloud deck's top, its radius squared; which part
uniform vec4 u_dot;                 // the halftone: a cell's size in pixels; the canvas's height; how much of it is worn; the size of a pixel at one unit's distance
uniform vec4 u_sc;                  // toward the sun, in the camera's axes; and how much twilight there is where the camera is
// What the twilight leaves of it. This world is small: from high up the eye sees right over the pole to where it
// is day, and long after sunset there is a bright band along the horizon toward the sun. A line of sight that
// grazes the air, looking that way, has that band or the lit ground behind it, and against those it cannot be seen.
// (The band is gone where the sun is some 37 degrees under the camera's horizon, and at its full from 24.)
float dusk(vec3 r){
  float ca = dot(u_c, r), b2 = dot(u_c, u_c) - (ca > 0.0 ? ca * ca : 0.0);
  return 1.0 - u_sc.w * smoothstep(0.757, 0.857, b2 / u_k.z) * smoothstep(0.643, 0.883, dot(r, u_sc.xyz));
}
// So that it never burns out to white: the brighter, the less is added, and its colour is kept.
vec3 tone(vec3 col){ return col / (1.0 + mix(col, vec3(max(col.r, max(col.g, col.b))), 0.65)) * 1.20; }
// What the clouds leave of a place, for the part being drawn. A place is this side of the cloud only where the
// line of sight, carried on past it, comes down to the deck: looking down on it from above. Looking level or
// up — and from under the deck, always — whatever cloud is on that line may be in front of it, and is let hide it.
float part(vec3 r, float far){
  if (u_k.w < 0.5) return 1.0;
  float b = dot(u_c, r), c = dot(u_c, u_c) - u_k.z, disc = b * b - c;
  float front = c > 0.0 && disc > 0.0 && b > 0.0 && b - sqrt(disc) >= far ? 1.0 : 0.0;
  return u_k.w < 1.5 ? 1.0 - front : front;
}
// The halftone, where it is asked for: the light gathered into the clouds' own lattice of dots — the same cells,
// counted from the same corner of the screen, each dot as big as the light there is strong, by the rule the
// clouds' dots follow their cover by, and soft-edged as theirs are. A dot is its place's colour at nearly full
// strength — how bright the place is, is told by the size of its dot — and the dots lie in a faint glow of the
// same light, as the clouds' lie on the sky: so that over all it is as bright as it was, and its faintest parts,
// too faint for a dot, are not lost.
vec3 dots(vec3 col){
  if (u_dot.z <= 0.0) return col;
  float lum = max(col.r, max(col.g, col.b)), level = min(1.2 * lum, 1.0);
  vec2 c = fract(vec2(gl_FragCoord.x, u_dot.y - gl_FragCoord.y) / u_dot.x) - 0.5;
  float t = smoothstep(0.025, 0.50, level), rad = 0.36 * mix(t, sqrt(t), 0.6);          // (near enough the clouds' pow(t, 0.7), and cheaper)
  float m = (1.0 - smoothstep(rad - 0.16, rad + 0.16, length(c))) * step(0.025, level);
  vec3 hue = col / max(lum, 0.02); hue = mix(hue, hue * hue, 0.7);       // (a dot keeps its colour where the smooth light has paled toward white)
  return mix(col, hue * (m * min(0.90, 0.12 + 1.35 * lum)) + col * 0.42, u_dot.z);
}
`;
const CURT_FS = `precision highp float;
varying vec3 v_pos; varying vec4 v_a; varying vec4 v_s;` + TAIL + `
void main(){
  float far = length(v_pos);
  vec3 r = v_pos / far;
  float s = v_a.x, u = v_a.y, e = v_a.z, live = v_a.w;
  // Broad folds carry packets of fine rays. Offset the ray by the local
  // drift as it climbs. Integer repeats close the oval without a seam.
  vec4 a = texture2D(u_n, vec2(s * 6.0 + v_s.x + u_t.x, u * 0.03 + u_t.y));
  vec4 b = texture2D(u_n, vec2(s * 38.0 + 3.0 * v_s.x - u_t.z + (a.g - 0.5) * u * 0.04, u * 0.026 + u_t.w));
  float bundle = smoothstep(0.16, 0.86, a.r), strands = smoothstep(0.19, 0.88, b.g);
  float ray = (0.20 + 0.80 * bundle) * (0.31 + 1.28 * strands);
  // Take both mipmapped samples before discarding. Neighbouring pixels
  // need valid texture gradients even on opposite sides of the horizon.
  if (part(r, far) == 0.0) discard;
  // A fine violet leading edge, a brilliant oxygen band, tall aqua rays
  // and a much more diffuse upper red emission. They share an envelope
  // so the filaments remain attached to the folding curtain.
  float y = u - 0.092 - 0.044 * a.g - v_s.z;
  float width = min(0.15, u_dot.z * u_dot.x * u_dot.w * far / u_k.y);
  float edge = smoothstep(-0.052 - width, 0.025 + width, y);
  float tall = 0.18 + live * (0.08 + 0.44 * bundle + 0.18 * a.b);
  float fade = 1.0 - smoothstep(0.70 * tall, min(1.0, tall + 0.26), u);
  float band = exp2(-abs(y) * 12.0) * (0.41 + 0.54 * a.b + 0.22 * bundle);
  float rays = mix(0.31, 0.12 + 0.85 * ray, live) * fade * exp2(-1.9 * u);
  float hem = live * exp2(-570.0 * (y + 0.024) * (y + 0.024));
  float red = smoothstep(0.18, 0.55, u) * (1.0 - smoothstep(0.56, 1.0, u))
            * (0.26 + 0.70 * a.b + 0.22 * strands) * (0.095 + 0.27 * live);
  float i = e * u_k.x * dusk(r) * smoothstep(0.0, 1.4, far);
  vec3 body = mix(${rgb("green")}, ${rgb("teal")}, smoothstep(0.13, 0.76, u + 0.12 * a.a));
  vec3 col = body * (edge * (band + rays) + 0.17 * band)
           + mix(${rgb("red")}, ${rgb("violet")}, 0.23 + 0.70 * v_s.y) * red
           + ${rgb("hem")} * (0.18 * hem);
  col *= i * smoothstep(0.0, 0.078, u) * (1.0 - smoothstep(0.76, 1.0, v_s.w));
  gl_FragColor = vec4(dots(tone(col)), 1.0);
}`;
// What lies flat: under each curtain its foot, a narrow band of light — what is seen of it from straight below
// or above, where the sheet is edge on — and, under them all, the veil: a wide faint glow right round the night
// side of the oval, which from far off is the ring.
const FLAT_VS = FOOT + `varying vec3 v_pos; varying vec4 v_a; varying vec3 v_s;
void main(){
  float s = a_p.x, x = a_p.y * 2.0 - 1.0, k = a_p.z - 3.0;
  vec3 d; float e, rad;
  if (k < 2.5) {
    float flash = burst(TAU * s);
    d = foot(s, k, flash);
    vec3 axis = field(d), g = glow(s, k, d, flash);
    rad = u_h.x + 0.16 * u_h.y;
    // (it shows only from near straight below or above: seen from the side it is the curtain that shows, and there is no foot at all)
    vec3 mid = d * u_h.x + axis * (0.16 * u_h.y);
    float sq = abs(dot(u_fr * normalize(axis), normalize(u_c + u_fr * mid)));
    vec3 edge = mid / rad;
    if (sq > 0.84 && g.x > 0.0005) {
      vec3 across = normalize(cross(d, direction(s, k, flash, d)));
      edge += across * (x * ${(HEM * RAD).toFixed(5)});
    }
    d = normalize(edge);
    e = g.x * (0.35 + 0.65 * g.y); v_s = vec3(0.37 * k, 0.0, smoothstep(0.88, 0.99, sq));
  } else {
    float ph = TAU * s, th = lat(ph, 1.0) + x * ${(VEIL * RAD).toFixed(5)}, st = sin(th);
    d = vec3(st * cos(ph), st * sin(ph), cos(th));
    e = night(d) * (0.55 + 0.45 * (cos(ph) * u_o.z + sin(ph) * u_o.w)) * (0.40 + 0.60 * u_h.z);
    rad = u_h.x + 0.22 * u_h.y; v_s = vec3(0.0, 1.0, 1.0);
  }
  v_pos = u_c + u_fr * (d * rad);
  v_a = vec4(s, x, e, 0.0);
  gl_Position = project(v_pos);
}`;
const FLAT_FS = `precision highp float;
varying vec3 v_pos; varying vec4 v_a; varying vec3 v_s;` + TAIL + `
void main(){
  float far = length(v_pos);
  vec3 r = v_pos / far;
  float s = v_a.x, x = v_a.y, soft = 1.0 - x * x, i; soft *= soft;
  vec3 spectrum;
  if (v_s.y < 0.5) {
    vec4 ray = texture2D(u_n, vec2(s * 6.0 + v_s.x + u_t.x, u_t.y));
    i = (0.56 + 0.67 * smoothstep(0.16, 0.86, ray.r)) * v_s.z;
    spectrum = mix(${rgb("green")}, ${rgb("teal")}, 0.26 + 0.55 * x * x);
  }
  else {
    // the veil: thin, so there is more of it to look through the more it is seen aslant
    float sq = abs(dot(normalize(v_pos - u_c), v_pos)) / far;
    // (and from far off, where the curtains are too fine to see, it is the veil that is the ring: brighter there)
    vec4 haze = texture2D(u_n, vec2(s * 2.0 + u_t.z, x * 0.04 - u_t.y));
    i = (0.48 + 1.05 * haze.r) * 0.118 * min(1.0 / max(sq, 0.45), 2.2) * (1.0 + 1.6 * smoothstep(60.0, 300.0, far)); soft *= soft;
    spectrum = mix(${rgb("teal")}, ${rgb("violet")}, smoothstep(0.06, 0.74, abs(x) + 0.14 * haze.g));
  }
  if (part(r, far) == 0.0) discard;
  vec3 col = spectrum * (v_a.z * i * soft * u_k.x * dusk(r) * smoothstep(0.0, 1.4, far));
  col = tone(col);
  // (the veil stays a smooth glow, a little fainter: it is the glow the dots lie in)
  if (v_s.y < 0.5) col = dots(col); else col *= 1.0 - 0.35 * u_dot.z;
  gl_FragColor = vec4(col, 1.0);
}`;

// The airglow: the thin shell of faint light the whole night side of the Earth wears at the height of the
// aurora's foot, which from orbit is a line drawn round the limb for the aurora to stand on. Seen only from
// above it, and only where asked for. It is drawn on a flat ring round the limb, through the Earth's middle:
// each line of sight is given what it passes through of the shell, and the globe's own depth hides the rest.
const RIM_VS = `attribute vec3 a_p;
uniform vec3 u_c, u_e1, u_e2; uniform vec2 u_w;
varying vec3 v_pos;
` + HEAD + `void main(){ float a = 6.2831853 * a_p.x; v_pos = u_c + (u_e1 * cos(a) + u_e2 * sin(a)) * mix(u_w.x, u_w.y, a_p.y); gl_Position = project(v_pos); }`;
const RIM_FS = `precision highp float;
uniform vec3 u_c, u_sun; uniform vec4 u_g;          // the shell's inner and outer radius, squared; how bright; which part
varying vec3 v_pos;
void main(){
  vec3 r = normalize(v_pos), p = dot(u_c, r) * r - u_c;                 // where the line of sight passes nearest the Earth's middle, from there
  float b2 = dot(p, p), through = (sqrt(max(u_g.y - b2, 0.0)) - sqrt(max(u_g.x - b2, 0.0))) / sqrt(u_g.y - u_g.x);
  float i = u_g.z * through * (1.0 - smoothstep(-0.18, 0.02, dot(p, u_sun) * inversesqrt(max(b2, 0.001))));
  float height = (b2 - u_g.x) / (u_g.y - u_g.x);
  vec3 tint = mix(vec3(0.87, 0.38, 0.18), ${rgb("airglow")}, smoothstep(-1.8, -0.08, height));
  gl_FragColor = vec4(tint * i, 1.0);
}`;

let ready = false, curtP, flatP, rimP, buf, idx, nCurt, nFlat, nRim, noiseTex;
let parallel, pending;

function program(gl, vs, fs){
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.bindAttribLocation(p, 0, "a_p");
  gl.linkProgram(p);
  return { p, u: {} };
}
// Link all three programs before asking the driver about any one of
// them. When possible only poll completion on frames with aurora in view.
function compiled(gl){
  if (parallel && pending.some(P => !gl.getProgramParameter(P.p, parallel.COMPLETION_STATUS_KHR))) return false;
  for (const { p, u } of pending) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error("aurora link:", gl.getProgramInfoLog(p));
      for (const P of pending) gl.deleteProgram(P.p);
      if (buf) { gl.deleteBuffer(buf); gl.deleteBuffer(idx); gl.deleteTexture(noiseTex); }
      pending = null; ready = false;
      return false;
    }
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const name = gl.getActiveUniform(p, i).name;
      u[name.replace(/^u_/, "")] = gl.getUniformLocation(p, name);
    }
  }
  pending = null;
  return true;
}

// One seamless band of noise supplies four samples far enough apart to
// be independent. Make it once with a separable five-tap binomial filter.
// Subtract a wider local average so no broad regions of dim rays appear.
// The short axis only varies along the length of a ray and as time passes.
const WIDTH = 256, HEIGHT = 128;
function fields(){
  const count = WIDTH * HEIGHT, mask = count - 1, px = new Uint8ClampedArray(count * 4);
  const data = new Float32Array(count), tmp = new Float32Array(count);
  let seed = 0xa0707a;
  for (let i = 0; i < count; i++) {
    seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0;
    data[i] = ((seed ^ (seed >>> 13)) >>> 0) / 4294967296;
  }
  for (let i = 0; i < count; i++) {
    const row = i & -WIDTH, x = WIDTH - 1;
    tmp[i] = (data[row | ((i - 2) & x)] + data[row | ((i + 2) & x)]
            + 4 * (data[row | ((i - 1) & x)] + data[row | ((i + 1) & x)]) + 6 * data[i]) / 16;
  }
  for (let i = 0; i < count; i++) {
    data[i] = (tmp[(i - 2 * WIDTH) & mask] + tmp[(i + 2 * WIDTH) & mask]
             + 4 * (tmp[(i - WIDTH) & mask] + tmp[(i + WIDTH) & mask]) + 6 * tmp[i]) / 16;
  }
  for (let i = 0; i < count; i++) {
    const row = i & -WIDTH, x = WIDTH - 1;
    const avg = 0.25 * (data[row | ((i - 4) & x)] + data[row | ((i + 4) & x)]
                      + data[(i - 4 * WIDTH) & mask] + data[(i + 4 * WIDTH) & mask]);
    const value = 127.5 + 620 * (data[i] - avg);
    px[i * 4] = value;
    px[((i + WIDTH * 31) & mask) * 4 + 1] = value;
    px[((i + WIDTH * 65) & mask) * 4 + 2] = value;
    px[((i + WIDTH * 96) & mask) * 4 + 3] = value;
  }
  return new Uint8Array(px.buffer);
}

function init(gl){
  if (ready) return true;
  parallel = gl.getExtension("KHR_parallel_shader_compile");
  curtP = program(gl, CURT_VS, CURT_FS); flatP = program(gl, FLAT_VS, FLAT_FS); rimP = program(gl, RIM_VS, RIM_FS);
  pending = [curtP, flatP, rimP];
  if (!parallel && !compiled(gl)) return false;
  // the strips: each a ladder of points, along and across, that the vertex shaders stand up or lay flat
  const strips = [];
  // The centre of the hem is evaluated by the fragment shader. Its
  // narrow strip needs only its two edges, even at the highest quality.
  const segments = window.sky && window.sky.quality && window.sky.quality.level === "performance" ? 960 : SEG;
  for (let k = 0; k < ARCS; k++) strips.push([k, segments, 1]);
  for (let k = 0; k < ARCS; k++) strips.push([3 + k, segments, 1]);
  strips.push([6, VSEG, 4]);
  strips.push([7, RIM, 1]);
  let nv = 0, ni = 0;
  for (const [, n, m] of strips) { nv += (n + 1) * (m + 1); ni += n * m * 6; }
  const pts = new Float32Array(nv * 3), ind = new Uint16Array(ni);
  let v = 0, i = 0;
  for (const [id, n, m] of strips) {
    const v0 = v;
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) { pts[v * 3] = a / n; pts[v * 3 + 1] = b / m; pts[v * 3 + 2] = id; v++; }
    for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) {
      const p = v0 + a * (m + 1) + b, q = p + m + 1;
      ind[i++] = p; ind[i++] = q; ind[i++] = p + 1; ind[i++] = p + 1; ind[i++] = q; ind[i++] = q + 1;
    }
    if (id === ARCS - 1) nCurt = i;
    if (id === 6) nFlat = i - nCurt;
  }
  nRim = i - nCurt - nFlat;
  const wasBuf = gl.getParameter(gl.ARRAY_BUFFER_BINDING), wasIdx = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING), wasUnit = gl.getParameter(gl.ACTIVE_TEXTURE);
  buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
  idx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ind, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, wasBuf); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wasIdx);
  noiseTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, noiseTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, WIDTH, HEIGHT, 0, gl.RGBA, gl.UNSIGNED_BYTE, fields());
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.activeTexture(wasUnit);
  return ready = true;
}

// ── where the ovals are, and what of them is in sight ──
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const TAU = 2 * Math.PI, wrap = x => x - TAU * Math.floor(x / TAU), frac = x => x - Math.floor(x);
// Each oval's own axes, on the Earth's: two across it, and its pole.
const AXES = [1, -1].map(h => {
  const cl = Math.cos(POLE[0] * RAD), m = [h * cl * Math.cos(POLE[1] * RAD), h * Math.sin(POLE[0] * RAD), h * cl * Math.sin(POLE[1] * RAD)];
  const l = Math.hypot(m[2], m[0]), e1 = [m[2] / l, 0, -m[0] / l];                     // (level, on the Earth: across its pole)
  return [e1, [m[1] * e1[2] - m[2] * e1[1], m[2] * e1[0] - m[0] * e1[2], m[0] * e1[1] - m[1] * e1[0]], m];
});
const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
// How lively an oval is: slow swells with quicker ones on them, never twice the same, and never quite dark.
// (dance: 0 calm, 1 as it is meant, 2 wild — how fast and how far everything moves. See draw.)
function lively(time, h, dance){
  const t = time * (1 + 1.2 * dance), q = time * (0.35 + 0.65 * dance);
  const a = 0.5 + 0.30 * Math.sin(t * 0.071 + 1.3 + 2.4 * h) + 0.22 * Math.sin(t * 0.113 + 4.1 + 1.1 * h) + 0.17 * Math.sin(t * 0.0313 + 0.4 + 3.9 * h) + 0.09 * Math.sin(t * 0.29 + 2.2 * h)
          + Math.min(dance, 1.5) * (0.07 * Math.sin(q * 0.70 + 1.9 * h) + 0.05 * Math.sin(q * 1.19 + 0.6 + 2.7 * h));
  return 0.22 + 0.78 * sstep(0.10, 0.92, a);
}
const dancing = o => o.dance === undefined ? 0.5 : Math.max(0, Math.min(2, +o.dance || 0));
// What a frame is told of each oval, worked out once: kept here between visible() and draw().
const ovals = [0, 1].map(() => ({ seen: false, fr: new Float32Array(9), sun: [0, 0, 0], mid: [1, 0] }));
const g = { on: 0, c: [0, 0, 0], rb: 0, tall: 0, shell: 0, rim: 0, r0: 0, r1: 0, far: 0 };
// What is in sight is judged by places spread over each oval: so many round it, each at so many distances either
// side of its middle line; a piece of the oval lies within `reach` of one of them. First by few places with a
// long reach, which is quick and says no to most frames; then, where those say yes, by many with a short one,
// so that it is not said to be in sight when it only nearly is.
const grid = (along, across) => ({ n: along, cs: Array.from({ length: along }, (_, i) => [Math.cos(i / along * TAU), Math.sin(i / along * TAU)]), off: across.map(a => [Math.cos(a * RAD), Math.sin(a * RAD)]), half: (across[1] - across[0]) / 2 });
const GRIDS = [grid(40, [-6, -2, 2, 6]), grid(96, [-6.4, -3.2, 0, 3.2, 6.4])];
function gauge(o){
  g.on = 0;
  const strength = o.strength === undefined ? 1 : o.strength;
  if (!(strength > 0.003) || !o.center || !o.cam || !o.proj) return 0;
  const R = o.radius, C = o.center, V = o.cam, E = o.earth || IDENT, S = o.sun || [0, 0, 1], proj = o.proj;
  const base = o.base === undefined ? BASE : o.base, top = Math.max(o.top === undefined ? TOP : o.top, base + 0.1);
  // by day, in the air, the sky is too bright to see it through
  const far = Math.hypot(C[0], C[1], C[2]), air = o.air || [9, 23];
  const day = far > 1e-6 ? sstep(-0.12, 0.10, -(C[0] * S[0] + C[1] * S[1] + C[2] * S[2]) / far) * (1 - sstep(air[0], air[1], far - R)) : 0;
  const on = strength * (1 - day);
  if (on <= 0.003) return 0;
  const c = g.c;
  for (let j = 0; j < 3; j++) c[j] = V[j * 3] * C[0] + V[j * 3 + 1] * C[1] + V[j * 3 + 2] * C[2];
  const sunE = [S[0] * E[0] + S[1] * E[1] + S[2] * E[2], S[0] * E[3] + S[1] * E[4] + S[2] * E[5], S[0] * E[6] + S[1] * E[7] + S[2] * E[8]];
  const rb = R + base, rt = R + top, rm = 0.5 * (rb + rt), th0 = OVAL * RAD, lean = LEAN * RAD;
  const px = proj[0], py = proj[1], oy = proj[2], nx = 1 / Math.hypot(px, 1), nyU = 1 / Math.hypot(py, 1 - oy), nyD = 1 / Math.hypot(py, 1 + oy);
  // the airglow: from above it only, coming in as the camera climbs clear of it; its line is in sight when the
  // limb is in the frame and some of the limb is in the dark
  let any = 0;
  g.rim = 0;
  if (o.airglow > 0 && far > rt + 2) {
    const r0 = rb - 0.40, r1 = rb + 0.15, sa = r1 / far, ca = Math.sqrt(1 - sa * sa), ahead = c[2] / far;
    const off = Math.acos(Math.max(-1, Math.min(1, ahead))), wide = Math.atan(Math.hypot(1 / px, (1 + Math.abs(oy)) / py)), limb = Math.asin(sa);
    const sd = -(C[0] * S[0] + C[1] * S[1] + C[2] * S[2]) / far;                 // the sun's height over the place under the camera
    if (off < limb + wide && sa * sd - ca * Math.sqrt(Math.max(0, 1 - sd * sd)) < 0.02) { g.rim = Math.min(1, o.airglow) * sstep(rt + 2, rt + 10, far) * on; g.r0 = r0; g.r1 = r1; if (g.rim > 0.003) any++; else g.rim = 0; }
  }
  for (let h = 0; h < 2; h++) {
    const A = AXES[h], ov = ovals[h], fr = ov.fr, sn = ov.sun;
    // its axes in the camera's, by way of the world's
    for (let a = 0; a < 3; a++) {
      const w0 = E[0] * A[a][0] + E[3] * A[a][1] + E[6] * A[a][2], w1 = E[1] * A[a][0] + E[4] * A[a][1] + E[7] * A[a][2], w2 = E[2] * A[a][0] + E[5] * A[a][1] + E[8] * A[a][2];
      for (let j = 0; j < 3; j++) fr[a * 3 + j] = V[j * 3] * w0 + V[j * 3 + 1] * w1 + V[j * 3 + 2] * w2;
      sn[a] = sunE[0] * A[a][0] + sunE[1] * A[a][1] + sunE[2] * A[a][2];
    }
    const sl = Math.hypot(sn[0], sn[1]);
    ov.mid[0] = sl > 1e-6 ? -sn[0] / sl : 1; ov.mid[1] = sl > 1e-6 ? -sn[1] / sl : 0;
    for (let pass = 0; pass < 2; pass++) {
      const G = GRIDS[pass], nk = G.off.length;
      // how far a piece reaches from its place: level, and in all
      const flat = Math.hypot(rt * G.half * RAD, Math.PI * rt * Math.sin(th0 + lean + 6.4 * RAD) / G.n) * 1.12, reach = Math.hypot(flat, 0.5 * (top - base));
      const hid = Math.max(R - flat, 0), hid2 = hid * hid, dusk = -0.10 + flat / rm;
      ov.seen = false;
      for (let i = 0; i < G.n && !ov.seen; i++) {
        const cp = G.cs[i][0], sp = G.cs[i][1], th = th0 + lean * (cp * ov.mid[0] + sp * ov.mid[1]), st0 = Math.sin(th), ct0 = Math.cos(th);
        for (let k = 0; k < nk; k++) {
          const st = st0 * G.off[k][0] + ct0 * G.off[k][1], ct = ct0 * G.off[k][0] - st0 * G.off[k][1], d0 = st * cp, d1 = st * sp;
          if (d0 * sn[0] + d1 * sn[1] + ct * sn[2] > dusk) continue;                                            // in daylight
          const ux = fr[0] * d0 + fr[3] * d1 + fr[6] * ct, uy = fr[1] * d0 + fr[4] * d1 + fr[7] * ct, uz = fr[2] * d0 + fr[5] * d1 + fr[8] * ct;
          let x = c[0] + ux * rm, y = c[1] + uy * rm, z = c[2] + uz * rm;
          if (z < -reach || (z - x * px) * nx < -reach || (z + x * px) * nx < -reach || (z * (1 - oy) - y * py) * nyU < -reach || (z * (1 + oy) + y * py) * nyD < -reach) continue;   // out of the frame
          // behind the Earth: the line to its top passes through the globe (drawn in by the piece's reach, to be sure)
          x = c[0] + ux * rt; y = c[1] + uy * rt; z = c[2] + uz * rt;
          const l = Math.hypot(x, y, z), along = (x * c[0] + y * c[1] + z * c[2]) / Math.max(l, 1e-6);
          if (along > 0 && along < l && far * far - along * along < hid2) continue;
          ov.seen = true; break;
        }
      }
      if (!ov.seen) break;
    }
    if (ov.seen) any++;
  }
  if (!any) return 0;
  g.rb = rb; g.tall = top - base; g.shell = (R + (o.deckTop === undefined ? DECK : o.deckTop)) ** 2; g.far = far;
  return g.on = on;
}
const visible = o => gauge(o) > 0;
const state = (time, dance) => { const d = dancing({ dance }); return [lively(time, 0, d), lively(time, 1, d)]; };

const w16 = new Float32Array(16);
// One of the two programs, over each oval in sight.
function pass(gl, P, first, count, o, time, cell, dotty, high){
  gl.useProgram(P.p);
  gl.uniform4f(P.u.proj, o.proj[0], o.proj[1], o.proj[2], 1); gl.uniform2f(P.u.depth, o.depth[0], o.depth[1]);
  gl.uniform1i(P.u.n, 7);
  gl.uniform3f(P.u.c, g.c[0], g.c[1], g.c[2]);
  // Below the deck, pass 1 owns every pixel and can skip the ray/sphere test.
  const split = g.far * g.far > g.shell && (o.part === 1 || o.part === 2);
  gl.uniform4f(P.u.k, g.on, g.tall, g.shell, split ? o.part : 0);
  gl.uniform4f(P.u.dot, cell, high, dotty, 2 / (o.proj[1] * high));
  { const V = o.cam, S = o.sun || [0, 0, 1], C = o.center, up = -(C[0] * S[0] + C[1] * S[1] + C[2] * S[2]) / Math.max(g.far, 1e-6);    // (up: the sine of the sun's height where the camera is)
    gl.uniform4f(P.u.sc, V[0] * S[0] + V[1] * S[1] + V[2] * S[2], V[3] * S[0] + V[4] * S[1] + V[5] * S[2], V[6] * S[0] + V[7] * S[1] + V[8] * S[2], 0.92 * sstep(-0.60, -0.40, up)); }
  // the dance: its own clock, which runs the faster the more it dances, and how far each thing moves
  const D = dancing(o), t = time * (0.35 + 0.65 * D), far = Math.min(D, 1.5);
  for (let h = 0; h < 2; h++) {
    const ov = ovals[h];
    if (!ov.seen) continue;
    const live = lively(time, h, D), q = 1.7 * h, mid = Math.atan2(ov.mid[1], ov.mid[0]);
    // its waves: each runs along the oval at its own pace, and none of the paces keep step
    w16[0] = wrap(t * 0.050 + q); w16[1] = wrap(t * 0.031 + 2 * q); w16[2] = wrap(t * 0.080 + 3 * q);         // the meander
    w16[4] = wrap(t * 0.050 + q); w16[5] = wrap(t * 0.90 + 2 * q); w16[6] = wrap(t * 0.13 + 3 * q);           // the folds: where they are; how far they have run (1.5 units a second); how they bunch
    w16[8] = wrap(t * 0.070 + q); w16[9] = wrap(t * 3.2 + 2 * q); w16[10] = wrap(t * 0.24 + 3 * q);           // the curls, likewise (2.3 units a second)
    w16[12] = wrap(t * 0.028 + q); w16[13] = wrap(t * 0.047 + 2 * q); w16[14] = wrap(t * 0.080 + 3 * q);      // the arcs
    gl.uniform4fv(P.u["w[0]"], w16);
    gl.uniformMatrix3fv(P.u.fr, false, ov.fr);
    gl.uniform3f(P.u.sun, ov.sun[0], ov.sun[1], ov.sun[2]);
    gl.uniform4f(P.u.o, OVAL * RAD, LEAN * RAD, ov.mid[0], ov.mid[1]);
    // the bursts: one gathers near midnight every 17 seconds of the dance's clock and runs off one way along the
    // oval as it swells and fades; another, every 29, the other way
    const s1 = frac(t / 17 + 0.37 * h), s2 = frac(t / 29 + 0.61 + 0.23 * h), up = (0.45 + 0.55 * live) * (0.5 + 0.5 * far);
    gl.uniform4f(P.u.h, g.rb, g.tall, live, wrap(mid + 0.9 - 3.0 * s1 + 0.5 * Math.sin(time * 0.019 + h)));
    gl.uniform1f(P.u.b, wrap(mid - 1.3 + 2.6 * s2));
    gl.uniform4f(P.u.f, 0.022 * (0.6 + 0.4 * live), 0.012 * (0.35 + 0.65 * live) * (0.8 + 0.2 * Math.min(far, 1)), 0.0042 * (0.2 + 0.8 * live) * (0.6 + 0.4 * Math.min(far, 1)), 1.1 * up * Math.sin(Math.PI * s1) ** 4);
    gl.uniform4f(P.u.g, 0.008 * far * (0.4 + 0.6 * live), 0.22 * far, far, 0.8 * up * Math.sin(Math.PI * s2) ** 4);
    // the sway (once to and fro in 5 seconds); the waves of brightness (one passes a place every 4 seconds, the other every 8); the ripple along the hem (4 units a second)
    gl.uniform4f(P.u.m, wrap(t * 1.25 + q), wrap(t * 1.6 + q), wrap(t * 0.75 + 2 * q), wrap(t * 3.9 + q));
    // the rays' grain, which slides along the curtain and changes as it goes: it wraps where the noise does, so these may come round
    gl.uniform4f(P.u.t, frac(t * 0.038 + 0.5 * h), frac(t * 0.024), frac(t * 0.097), frac(t * 0.040 + 0.5 * h));
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, first * 2);
  }
}
function draw(gl, o){
  if (!ready || !o.depth || !(gauge(o) > 0)) return;
  // In or below the deck, part() in the shader can never choose pass 2.
  // Nor can it contribute when the only visible light is the limb.
  if (o.part === 2 && (g.far * g.far <= g.shell || !(ovals[0].seen || ovals[1].seen))) return;
  if (pending && !compiled(gl)) return;
  const time = o.time || 0, high = o.size ? o.size[1] : gl.drawingBufferHeight, dotty = o.dots === undefined ? DOTS : o.dots > 0 ? Math.min(o.dots, 1) : 0;
  // the clouds' own lattice: its cell as it is given, or else by the clouds' rule — 208 to the height of the screen near the ground, finer from high up
  const cell = dotty > 0 ? (o.dotCell > 0 ? o.dotCell : Math.max(high / (208 * (1 + 1.7 * sstep(12, 200, g.far - o.radius))), 2)) : 1;
  // (what is asked of GL here is answered without waiting on the GPU; the blend function and the depth mask are not, so they are not asked)
  const wasBlend = gl.isEnabled(gl.BLEND), wasDepth = gl.isEnabled(gl.DEPTH_TEST), wasCull = gl.isEnabled(gl.CULL_FACE), wasBuf = gl.getParameter(gl.ARRAY_BUFFER_BINDING), wasIdx = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING),
        wasUnit = gl.getParameter(gl.ACTIVE_TEXTURE), wasProg = gl.getParameter(gl.CURRENT_PROGRAM), wasA0 = gl.getVertexAttrib(0, gl.VERTEX_ATTRIB_ARRAY_ENABLED);
  gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, noiseTex);
  if (o.noDepth) gl.disable(gl.DEPTH_TEST); else gl.enable(gl.DEPTH_TEST);
  gl.depthMask(false); gl.disable(gl.CULL_FACE);
  // Saturate each colour independently as curtains overlap. Alpha already
  // describes the opaque surface for reflections and motion reprojection.
  gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, gl.ZERO, gl.ONE);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  if (g.rim > 0 && o.part !== 2) {
    // the airglow's line, behind the rest: a ring in the plane through the Earth's middle that faces the camera,
    // from inside the limb to just outside the shell
    const P = rimP, c = g.c, far = g.far, ax = Math.abs(c[1]) < 0.9 * far ? [0, 1, 0] : [1, 0, 0];
    let e1 = [ax[1] * c[2] - ax[2] * c[1], ax[2] * c[0] - ax[0] * c[2], ax[0] * c[1] - ax[1] * c[0]];
    const l1 = Math.hypot(e1[0], e1[1], e1[2]); e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
    const e2 = [(c[1] * e1[2] - c[2] * e1[1]) / far, (c[2] * e1[0] - c[0] * e1[2]) / far, (c[0] * e1[1] - c[1] * e1[0]) / far];
    const out = b => b / Math.sqrt(1 - Math.min(0.98, b * b / (far * far)));          // how far out in that plane a line of sight passing this near the middle crosses it
    gl.useProgram(P.p);
    gl.uniform4f(P.u.proj, o.proj[0], o.proj[1], o.proj[2], 1); gl.uniform2f(P.u.depth, o.depth[0], o.depth[1]);
    gl.uniform3f(P.u.c, c[0], c[1], c[2]); gl.uniform3f(P.u.e1, e1[0], e1[1], e1[2]); gl.uniform3f(P.u.e2, e2[0], e2[1], e2[2]);
    gl.uniform2f(P.u.w, out(o.radius * 0.985), out(g.r1 * 1.002));
    const V = o.cam, S = o.sun || [0, 0, 1];
    gl.uniform3f(P.u.sun, V[0] * S[0] + V[1] * S[1] + V[2] * S[2], V[3] * S[0] + V[4] * S[1] + V[5] * S[2], V[6] * S[0] + V[7] * S[1] + V[8] * S[2]);
    gl.uniform4f(P.u.g, g.r0 * g.r0, g.r1 * g.r1, 0.22 * g.rim, 0);
    gl.drawElements(gl.TRIANGLES, nRim, gl.UNSIGNED_SHORT, (nCurt + nFlat) * 2);
  }
  if (ovals[0].seen || ovals[1].seen) {
    pass(gl, flatP, nCurt, nFlat, o, time, cell, dotty, high);
    pass(gl, curtP, 0, nCurt, o, time, cell, dotty, high);
  }
  gl.useProgram(wasProg);
  gl.bindBuffer(gl.ARRAY_BUFFER, wasBuf); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wasIdx);
  if (!wasA0) gl.disableVertexAttribArray(0);
  gl.blendFunc(gl.ONE, gl.ONE);
  if (!wasBlend) gl.disable(gl.BLEND);
  if (wasDepth) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
  if (wasCull) gl.enable(gl.CULL_FACE);
  gl.depthMask(true);
  gl.activeTexture(wasUnit);
}

window.auroraFx = { init, draw, visible, state, palette, poles: [[POLE[0], POLE[1]], [-POLE[0], POLE[1] + 180]] };
})();
