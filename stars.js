// The stars — the game's sky only. The real night sky as it is seen from the Earth: every
// star the eye can find unaided, where it is, as bright as it is and of its own colour, and the Milky Way behind
// them as a soft band of light. They are at infinity: the same sky from the ground, from orbit, from the Moon.
//
// This file only draws. /ship.js says which way the camera looks and how the sky's axes lie in its world, and
// calls window.starsFx.draw once a frame, after its own sky and before the sun and the worlds, which then cover
// what they should. Everything follows from what it is handed: no clock is read, nothing is random.
//
//   starsFx.init(gl)       compiles; false if it could not (then draw does nothing). Needs no data.
//   starsFx.load(base)     fetches the stars and the Milky Way from base (by default stars/, beside this file); a Promise that never
//                          rejects, of true if anything came. Until something has, draw does nothing; nothing is
//                          decoded or handed to the GPU inside a frame.
//   starsFx.draw(gl, p)    p: { cam               the camera's axes in the world's — right, up, forward — nine numbers
//                               sky               where the sky's axes point in the world's — X, Y, Z — nine numbers:
//                                                 made once by starsFx.frame (below)
//                               proj: [x, y, z]   as ship.js's u_proj: clip scale across and up, clip y offset per unit depth
//                               size: [w, h]      the drawing buffer, in pixels (else gl's own)
//                               scale             buffer pixels to a CSS pixel (else asked of the canvas)
//                               time              seconds
//                               show              0..1: 1 by night or in space, 0 by day inside the air (nothing is
//                                                 drawn). As it falls the faint stars go first; the Milky Way before any
//                               air               0..1: how much air is overhead (1 at the sea, 0 in space): the stars
//                                                 twinkle through it, and dim and redden toward the horizon
//                               up: [x, y, z]     straight up at the camera, in the world's axes (needed if air or dip)
//                               dip               radians the sea's horizon lies below level, from this height (0)
//                               sun: [x, y, z]    toward the sun, in the world's axes
//                               glare: [a, b]     radians from the sun: nothing shows within a, everything beyond b
//                               sunSize           the sun's radius over its distance from here (its angular radius in
//                                                 radians, near enough). Given, the sun's glare in the eye washes
//                                                 the sky out round it (see WASH_STAR, below); not given, it does not
//                               sunSeen           0..1: how much of the sun's disc is in view from here (1); 0 behind a
//                                                 world, in an eclipse or inside the air, where nothing is washed out
//                               gain              how strong, over all (1)
//                               twinkle           how much they twinkle through the air (1; 0 for none)
//                               figures           how much the stars of the famous figures are lifted (1: by
//                                                 FIG_LIFT magnitudes; 0: not at all; 1.5: boldly) }
//   starsFx.frame(north, equinox)   the sky's axes for a world whose north celestial pole and March equinox (where
//                          the sun stands as it crosses the equator northward) are these two directions of its own.
//                          ship.js's camera has its right at its up crossed with its forward, so that what is seen
//                          is its world in a mirror: the axes made here are mirrored to suit (Y = equinox x north),
//                          and the sky is seen the right way round. frame(north, equinox, true) for a world that is not.
//   starsFx.toWorld(sky, v)   a direction given in the sky's axes, in the world's
//   starsFx.dir(raHours, decDegrees)   a direction in the sky's axes
//   starsFx.colour(bv)        the colour a star of that colour index (B - V) is drawn in: [r, g, b], the strongest 1
//   starsFx.pole, .eclipticPole, .sunAtEquinox, .galacticPole, .galacticCentre, .obliquity, .named   in the sky's axes
//
// The sky's axes are the equatorial ones of the epoch J2000 (ICRS, as near as matters): Z to the north celestial
// pole, X to right ascension 0h on the equator, Y to right ascension 6h.
//
// The data, /stars/, and what is owed for it. Both files are made from "Deep Star Maps 2020", NASA Scientific
// Visualization Studio (svs.gsfc.nasa.gov/4851), which is in the public domain and asks for this credit:
//   NASA/Goddard Space Flight Center Scientific Visualization Studio. Gaia DR2: ESA/Gaia/DPAC.
//   bright.bin      the stars to magnitude 6.5: each one's place, brightness and colour measured off that work's map
//                   of the bright stars. How much light makes which magnitude was settled against the V magnitudes
//                   Wikidata (CC0) gives for the same stars; the seven brightest have Wikidata's magnitudes outright,
//                   and so have the stars of the famous figures (Orion, the Plough, the Southern Cross and the
//                   rest: some hundred and twenty, marked in the file), with Wikidata's colour indices.
//   milkyway.webp   the Milky Way: that work's map of it without the bright stars, in galactic coordinates, made
//                   small and soft.
(() => {
"use strict";
const SCRIPT_DIR = typeof document !== "undefined" && document.currentScript && document.currentScript.src ? new URL(".", document.currentScript.src).href : "";   // this file's own folder: what it asks for is asked for beside it, wherever the game is served from
const RAD = Math.PI / 180, TAU = 2 * Math.PI;
const OBLIQUITY = 23.4392911 * RAD;                 // the tilt of the Earth's axis to its orbit, J2000
// From galactic axes to these (the IAU's definition, at J2000): its columns are the galactic x (toward the
// centre), y and z (the galactic north pole), one after another.
const GAL = [-0.0548755604, -0.8734370902, -0.4838350155, 0.4941094279, -0.4448296300, 0.7469822445, -0.8676661490, -0.1980763734, 0.4559837762];

// ── how they look ──
const M_FULL = 3.2;                 // the magnitude at which a star's heart is as bright as the screen goes
const CURVE = 0.85, CURVE_FAINT = 0.70;   // how much of the true range of brightness is kept (1: all of it, and nothing but Sirius): brighter than M_FULL, and fainter
const SIGMA = 0.58, SIGMA_DEV = 0.78;   // a faint star's size (the sigma of its bell): CSS pixels; and never under this many of the device's
// How a star brighter than M_FULL grows, as a power of how much brighter. This one number sets how large the bright
// stars are drawn, and their glow with them (HALO_R times as wide); a star's place, colour and order are not
// touched by it, and none is ever drawn smaller than a faint one. 0.55: as they were first, Sirius's heart about 10
// CSS pixels across; 0.47: Sirius three quarters as wide as that, Rigel 0.83, Orion's belt 0.88; 0.36: Sirius half
// as wide, Rigel 0.63, the belt 0.73.
const GROW = 0.47;
const HALO = 0.20, HALO_R = 4.2;    // the bright ones have a glow round them, in their own colour: how strong at most, and how many times wider than the star
const GLOW_DEEP = 1.5;              // …the colour deepened there by this power, where it is seen best
// The stars that draw the figures everyone knows (marked in the file) are lifted, so that the fainter ones that
// complete a shape — Megrez in the Plough, the Cross's fifth star, Orion's head and sword — are not lost in the
// field: drawn as if this many magnitudes brighter. Less for the brightest (none at all brighter than 0.5, the
// whole of it from 2.5 on), so a figure's stars keep their order and Sirius is not made a lamp.
const FIG_LIFT = 1.0;
const EXTINCT = 0.10;               // how much the air overhead dims a star (as an optical depth, at the sea)
// The sun's glare in the eye: a light that bright leaves nothing to be seen near it. Where the caller says how large
// the sun is from here (p.sunSize), the stars and the Milky Way fade toward it: nothing is left within about five
// sixths of a certain angle from the sun's middle, a third of the light at that angle, nearly all of it by one and
// two thirds of that angle (as exp(-(the angle / how far off)^6): there is no edge anywhere to see). The angle is so
// many of the sun's own radii as it is seen from here: it is the sun's light in the eye that does it, and that goes
// as the disc's area. So from the Earth (the sun's radius 2.6 degrees) the sky is empty within 13 degrees of the
// sun's middle and whole again by 30; it is less from Mars, more from Venus, and close to the sun nothing is left of
// the sky at all. It shrinks as the square root of how much of the disc is in view (p.sunSeen): to nothing behind a
// world or in an eclipse, where the sky is as full as ever. A bright star holds out a little nearer the sun.
const WASH_STAR = 6.0, WASH_MW = 6.5;   // that angle in the sun's radii: for a star no brighter than M_FULL, and for the Milky Way
const MW_GAIN = 0.42;               // how bright the Milky Way is
const MW_B = [48, -48], MW_N = [144, 40];   // the band of galactic latitude its picture covers, top row and bottom (as it was baked); and its mesh

// What both programs share: how much of a far light gets through to the eye, by the air and the sun.
const SEEN = `uniform mat3 u_m;          // from the sky's axes to the camera's: right, up, forward
uniform vec3 u_proj;
uniform vec4 u_see;         // the air overhead; the horizon's dip; the time (wrapped); how much shows
uniform vec3 u_up, u_sun;   // straight up at the camera, and toward the sun, in the sky's axes
uniform vec2 u_glare;
uniform vec2 u_wash;        // the sun's glare in the eye: the square of the angle at which 1/e of the light is left, for a faint star and for the Milky Way (0: none)
// how much the sun's glare leaves of a far light at d (w2: that square for it; the angle is taken as its chord, which
// is the same thing till it is large, and needs no arc cosine)
float washed(vec3 d, float w2){ vec3 q = d - u_sun; float x = w2 / max(dot(q, q), 0.125 * w2 + 1e-6); return exp(-x * x * x); }
// x: how much of it comes through; y: how hard the air shakes it
vec2 through(vec3 d){
  float e = asin(clamp(dot(d, u_up), -1.0, 1.0)) + u_see.y;      // how high it stands over the sea's horizon
  float h = max(sin(e), 0.0);
  float mass = 1.0 / (h + 0.025 * exp(-11.0 * h));               // the air on the way to it: 1 overhead, 40 along the horizon
  float t = exp(-${EXTINCT.toFixed(3)} * u_see.x * mass) * smoothstep(0.0, 0.035, e);
  t *= smoothstep(u_glare.x, u_glare.y, acos(clamp(dot(d, u_sun), -1.0, 1.0)));
  return vec2(t, u_see.x * min(0.03 + 0.02 * mass, 0.35));
}
`;
// A star is a small square that faces the camera, a bell of light on it: wide enough that it is the same star
// wherever it falls among the pixels, so that nothing flickers or crawls as the ship turns. A faint star is that
// bell, dimmer; a bright one is a wider bell, and the brightest have a halo.
const STAR_VS = `attribute vec3 a_p;         // where it is, in the sky's axes
attribute vec4 a_q;         // which corner of its square (x, y); its magnitude; where it is in its twinkling
attribute vec4 a_c;         // its colour; and whether it is one of a famous figure's
uniform vec4 u_px;          // a buffer pixel, in clip space (x, y); a faint star's sigma, in buffer pixels; gain
uniform vec3 u_lim;         // the faintest magnitude that shows; how much they twinkle; the figures' lift, in magnitudes
varying vec3 v_c, v_g, v_r;
` + SEEN + `void main(){
  vec3 d = u_m * a_p;
  vec2 th = through(a_p);
  float ph = a_q.w, t = u_see.z;
  float tw = 1.0 + u_lim.y * th.y * (sin(3.0 * t + ph) * sin(5.0 * t + 2.7 * ph) + 0.6 * sin(8.0 * t + 4.1 * ph));
  float m = a_q.z - u_lim.z * a_c.a * clamp((a_q.z - 0.5) * 0.5, 0.0, 1.0);
  float i = exp(-0.921034 * (m < ${M_FULL.toFixed(2)} ? ${CURVE.toFixed(3)} : ${CURVE_FAINT.toFixed(3)}) * (m - ${M_FULL.toFixed(2)})) * th.x * tw * u_px.w * smoothstep(u_lim.x, u_lim.x - 1.5, m);
  i *= washed(a_p, u_wash.x * inversesqrt(sqrt(max(i, 1.0))));   // (a bright one holds out a little nearer the sun: by the eighth root of how bright)
  if (d.z < 1e-4 || i < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); v_c = vec3(0.0); v_g = vec3(0.0); v_r = vec3(0.0); return; }
  float big = max(i, 1.0);
  float halo = ${HALO.toFixed(3)} * clamp((i - 1.5) * 0.2, 0.0, 1.0);
  float reach = halo > 0.0 ? ${(3.0 * HALO_R).toFixed(1)} : 3.2;                 // how far out the square goes, in sigmas
  float sig = u_px.z * pow(big, ${GROW.toFixed(2)});
  // toward the horizon a star reddens a little, as the sun does
  vec3 col = mix(a_c.rgb, a_c.rgb * vec3(1.0, 0.86, 0.68), u_see.x * (1.0 - exp(-0.02 * (1.0 / max(th.x, 0.02) - 1.0))));
  // its heart is its own colour at full strength, never driven past it to white (the glow lies over the heart too:
  // room is left for it); its glow the same colour, deeper
  vec3 deep = pow(col, vec3(${GLOW_DEEP.toFixed(2)}));
  v_c = col * min(i, 1.0) * (1.0 - halo);
  v_g = deep / max(deep.r, max(deep.g, deep.b)) * halo;
  v_r = vec3(a_q.xy * reach, halo);
  gl_Position = vec4(d.x * u_proj.x + a_q.x * reach * sig * u_px.x * d.z, d.y * u_proj.y + d.z * u_proj.z + a_q.y * reach * sig * u_px.y * d.z, 0.99999 * d.z, d.z);
}`;
const STAR_FS = `precision mediump float;
varying vec3 v_c, v_g, v_r;
void main(){
  float q = dot(v_r.xy, v_r.xy);
  float glow = exp(-${(0.5 / (HALO_R * HALO_R)).toFixed(5)} * q) * (1.0 - smoothstep(${(6.2 * HALO_R * HALO_R).toFixed(1)}, ${(9 * HALO_R * HALO_R).toFixed(1)}, q));
  gl_FragColor = vec4(v_c * max(exp(-0.5 * q) - 0.006, 0.0) + v_g * glow, 1.0);
}`;
// The Milky Way is a picture of the whole band, wrapped on the sky: one look into it for each pixel, and no more.
const MW_VS = `attribute vec3 a_p; attribute vec2 a_uv;
uniform float u_k;
varying vec2 v_uv; varying float v_f; varying vec4 v_q;
` + SEEN + `void main(){
  vec3 d = u_m * a_p;
  v_uv = a_uv; v_f = through(a_p).x * u_k;
  v_q = vec4(a_p - u_sun, u_wash.y);                        // for the sun's glare, which is found for each pixel (as washed(), above)
  gl_Position = vec4(d.x * u_proj.x, d.y * u_proj.y + d.z * u_proj.z, 0.99999 * d.z, d.z);
}`;
const MW_FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform sampler2D u_t;
varying vec2 v_uv; varying float v_f; varying vec4 v_q;
void main(){
  vec3 c = texture2D(u_t, v_uv).rgb;
  c *= c * v_f;                                             // (the picture holds square roots, to keep its faint end)
  float x = v_q.w / max(dot(v_q.xyz, v_q.xyz), 0.125 * v_q.w + 1e-4);      // (never more than 8, nor nothing over nothing, at any precision)
  c *= exp(-x * x * x);                                     // the sun's glare in the eye
  // a grain finer than the screen's steps of brightness, or so faint a glow would lie in bands
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  gl_FragColor = vec4(c + (n - 0.5) * 0.0039 * step(0.002, c.g), 1.0);
}`;

let ok = false, G = null, starP, mwP, starBuf, starIdx, mwBuf, mwIdx, mwTex, unit = 8, shared = false;
let starN = 0, mags = null, mwCount = 0, mwOn = false, loading = null, cssScale = 0, cssFor = "";
const m9 = new Float32Array(9), v3 = [0, 0, 0];

function program(gl, vs, fs, attribs){
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error("stars shader:", gl.getShaderInfoLog(s)); return null; }
    gl.attachShader(p, s);
  }
  attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error("stars link:", gl.getProgramInfoLog(p)); return null; }
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name.replace(/^u_/, "")] = gl.getUniformLocation(p, name); }
  return { p, u };
}

function init(gl){
  if (ok) return true;
  try {
    starP = program(gl, STAR_VS, STAR_FS, ["a_p", "a_q", "a_c"]); mwP = program(gl, MW_VS, MW_FS, ["a_p", "a_uv"]);
    if (!starP || !mwP) return false;
    // (a texture unit of its own if the machine has one to spare; else one of the pilot's, borrowed for the draw and given back)
    const units = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS);
    if (units > 8) unit = 8; else { unit = 4; shared = true; }
    // the Milky Way's mesh: a band round the galaxy's equator, in the sky's axes
    const [nu, nv] = MW_N, pts = new Float32Array((nu + 1) * (nv + 1) * 5), idx = new Uint16Array(nu * nv * 6);
    for (let j = 0, n = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const l = (0.5 - i / nu) * TAU, b = (MW_B[0] + (MW_B[1] - MW_B[0]) * j / nv) * RAD;      // (its picture has longitude 0 in the middle, growing to the left)
      const g = [Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)];
      for (let k = 0; k < 3; k++) pts[n++] = GAL[k] * g[0] + GAL[3 + k] * g[1] + GAL[6 + k] * g[2];
      pts[n++] = i / nu; pts[n++] = j / nv;
    }
    for (let j = 0, n = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + nu + 1;
      idx[n++] = a; idx[n++] = b; idx[n++] = a + 1; idx[n++] = a + 1; idx[n++] = b; idx[n++] = b + 1;
    }
    mwCount = idx.length;
    const wasArr = gl.getParameter(gl.ARRAY_BUFFER_BINDING), wasIdx = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
    mwBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, mwBuf); gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
    mwIdx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mwIdx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    starBuf = gl.createBuffer(); starIdx = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, wasArr); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wasIdx);
    G = gl; ok = true;
    take();
  } catch (e) { ok = false; }
  return ok;
}

// A star's colour by its colour index, B - V: blue-white (-0.3), white (0.3), yellow (0.65, the sun), orange (1.2),
// red (1.8 and over). The colour of a body that hot, as a screen shows it: pale, as stars are.
function tint(bv){
  const T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)) / 100;      // its temperature, in hundreds of kelvin
  let r = T <= 66 ? 1 : 1.292936 * Math.pow(T - 60, -0.1332047592);
  let g = T <= 66 ? 0.390082 * Math.log(T) - 0.631841 : 1.129891 * Math.pow(T - 60, -0.0755148492);
  let b = T >= 66 ? 1 : T <= 19 ? 0 : 0.543207 * Math.log(T - 10) - 1.196254;
  const deep = bv < 0.3 ? 0.85 : 1.25;                  // (the blue of the hot ones is strong enough on a screen as it is; the orange is not)
  const c = [r, g, b].map(v => Math.pow(Math.max(0, Math.min(1, v)), deep)), top = Math.max(c[0], c[1], c[2]);
  return c.map(v => v / top);
}

// The stars' file: "STR1", how many (two bytes), two bytes to spare; then for them all, brightest first, their
// right ascensions (two bytes each: 65536 to the circle), their declinations (two bytes: 65535 from pole to pole,
// south first), their magnitudes (a byte: twentieths, from -2) and their colour indices (a byte: twentieths, from
// -0.5, in its low six bits; its top bit set marks a star of one of the famous figures).
function takeStars(gl, buf){
  const b = new Uint8Array(buf);
  if (b.length < 8 || b[0] !== 83 || b[1] !== 84 || b[2] !== 82 || b[3] !== 49) return false;
  const n = b[4] | b[5] << 8;
  if (!n || n > 16000 || b.length < 8 + n * 6) return false;
  const STRIDE = 32, data = new ArrayBuffer(n * 4 * STRIDE), f = new Float32Array(data), c8 = new Uint8Array(data), idx = new Uint16Array(n * 6);
  const tints = []; for (let i = 0; i < 64; i++) tints.push(tint(i * 0.05 - 0.5));
  mags = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const ra = (b[8 + 2 * i] | b[9 + 2 * i] << 8) / 65536 * TAU, dec = ((b[8 + 2 * n + 2 * i] | b[9 + 2 * n + 2 * i] << 8) / 65535 - 0.5) * Math.PI;
    const mag = b[8 + 4 * n + i] * 0.05 - 2, cb = b[8 + 5 * n + i], col = tints[cb & 63];
    const x = Math.cos(dec) * Math.cos(ra), y = Math.cos(dec) * Math.sin(ra), z = Math.sin(dec);
    const ph = (i * 2.399963) % TAU;
    mags[i] = mag;
    for (let k = 0; k < 4; k++) {
      const at = (i * 4 + k) * (STRIDE / 4);
      f[at] = x; f[at + 1] = y; f[at + 2] = z; f[at + 3] = k & 1 ? 1 : -1; f[at + 4] = k & 2 ? 1 : -1; f[at + 5] = mag; f[at + 6] = ph;
      c8[at * 4 + 28] = Math.round(255 * col[0]); c8[at * 4 + 29] = Math.round(255 * col[1]); c8[at * 4 + 30] = Math.round(255 * col[2]); c8[at * 4 + 31] = cb & 128 ? 255 : 0;
    }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
  }
  const wasArr = gl.getParameter(gl.ARRAY_BUFFER_BINDING), wasIdx = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
  gl.bindBuffer(gl.ARRAY_BUFFER, starBuf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, starIdx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, wasArr); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wasIdx);
  starN = n;
  return true;
}
function takeMilkyWay(gl, img){
  const wasUnit = gl.getParameter(gl.ACTIVE_TEXTURE);
  gl.activeTexture(gl.TEXTURE0 + unit);
  const was = gl.getParameter(gl.TEXTURE_BINDING_2D);
  mwTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, mwTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const pot = v => (v & (v - 1)) === 0;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, pot(img.width) && pot(img.height) ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (shared) gl.bindTexture(gl.TEXTURE_2D, was);
  gl.activeTexture(wasUnit);
  if (img.close) img.close();
  mwOn = true;
}
// Fetched and decoded off the frame; handed to the GPU as each arrives, between frames (a millisecond or so each).
function load(base){
  if (loading) return loading;
  const at = base === undefined ? SCRIPT_DIR + "stars/" : base;
  const stars = fetch(at + "bright.bin").then(r => r.ok ? r.arrayBuffer() : null).then(buf => { held.stars = buf; return take(); }).catch(() => false);
  const picture = blob => self.createImageBitmap
    ? createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" }).catch(() => createImageBitmap(blob))
    : new Promise((done, fail) => { const im = new Image(), url = URL.createObjectURL(blob); im.onload = () => { URL.revokeObjectURL(url); done(im); }; im.onerror = fail; im.src = url; });
  const way = fetch(at + "milkyway.webp").then(r => r.ok ? r.blob() : null).then(b => b ? picture(b) : null).then(img => { held.way = img; return take(); }).catch(() => false);
  loading = Promise.all([stars, way]).then(() => starN > 0 || mwOn, () => false);
  return loading;
}
// What has been fetched goes to the GPU as soon as there is a compiled program to draw it (should load be called before init, then).
const held = { stars: null, way: null };
function take(){
  if (!ok) return false;
  if (held.stars) { const b = held.stars; held.stars = null; try { takeStars(G, b); } catch (e) {} }
  if (held.way) { const i = held.way; held.way = null; try { takeMilkyWay(G, i); } catch (e) {} }
  return starN > 0 || mwOn;
}

function frame(north, equinox, unmirrored){
  const nl = Math.hypot(north[0], north[1], north[2]), Z = [north[0] / nl, north[1] / nl, north[2] / nl];
  const k = equinox[0] * Z[0] + equinox[1] * Z[1] + equinox[2] * Z[2];
  let X = [equinox[0] - k * Z[0], equinox[1] - k * Z[1], equinox[2] - k * Z[2]];
  const xl = Math.hypot(X[0], X[1], X[2]); X = [X[0] / xl, X[1] / xl, X[2] / xl];
  let Y = [X[1] * Z[2] - X[2] * Z[1], X[2] * Z[0] - X[0] * Z[2], X[0] * Z[1] - X[1] * Z[0]];      // equinox x north: mirrored
  if (unmirrored) Y = [-Y[0], -Y[1], -Y[2]];
  return new Float32Array([X[0], X[1], X[2], Y[0], Y[1], Y[2], Z[0], Z[1], Z[2]]);
}
const toWorld = (S, v, out) => { out = out || [0, 0, 0]; const a = v[0], b = v[1], c = v[2]; for (let i = 0; i < 3; i++) out[i] = S[i] * a + S[3 + i] * b + S[6 + i] * c; return out; };
const toSky = (S, w, out) => { const a = w[0], b = w[1], c = w[2]; for (let j = 0; j < 3; j++) out[j] = S[j * 3] * a + S[j * 3 + 1] * b + S[j * 3 + 2] * c; return out; };
const dir = (raHours, decDegrees) => { const a = raHours * 15 * RAD, d = decDegrees * RAD; return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)]; };

function draw(gl, p){
  if (!ok || !p || !(starN || mwOn)) return;
  const show = p.show === undefined ? 1 : Math.min(1, p.show), gain = p.gain === undefined ? 1 : p.gain;
  if (!(show > 0.004) || !(gain > 0)) return;
  const V = p.cam, S = p.sky, proj = p.proj;
  const W = p.size ? p.size[0] : gl.drawingBufferWidth, H = p.size ? p.size[1] : gl.drawingBufferHeight;
  for (let j = 0; j < 3; j++) for (let a = 0; a < 3; a++) m9[j * 3 + a] = V[a * 3] * S[j * 3] + V[a * 3 + 1] * S[j * 3 + 1] + V[a * 3 + 2] * S[j * 3 + 2];
  // how big a star is: a size on the page, in the buffer's pixels — never so small that the device's pixels, or the buffer's, miss it
  let scale = p.scale;
  if (!scale) {
    const key = W + "x" + innerWidth + "x" + innerHeight;
    if (key !== cssFor) { cssFor = key; cssScale = W / Math.max(1, gl.canvas.clientWidth || W); }
    scale = cssScale;
  }
  const dpr = self.devicePixelRatio || 1, sigma = Math.max(Math.max(SIGMA, SIGMA_DEV / dpr) * scale, 0.62);
  const air = Math.max(0, Math.min(1, p.air || 0)), time = (p.time || 0) % TAU;
  const lim = -2.5 + 10.5 * Math.pow(show, 0.8);
  // the sun's glare in the eye: the square of the sun's radius as it is seen from here, less for what of it is hidden
  const sunSize = p.sun && p.sunSize > 0 ? Math.min(p.sunSize, 1) : 0, wash = sunSize * sunSize * (p.sunSeen === undefined ? 1 : Math.max(0, Math.min(1, p.sunSeen)));

  // (What is put back after: whether blending and the depth test are on, and the element buffer. The blend function
  // is left at ONE, ONE, as /sun.js leaves it: to ask the GPU what it was would stall the frame, and whoever blends sets its own.)
  const wasBlend = gl.isEnabled(gl.BLEND), wasDepth = gl.isEnabled(gl.DEPTH_TEST), wasIdx = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
  gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
  const common = P => {
    gl.useProgram(P.p);
    gl.uniformMatrix3fv(P.u.m, false, m9);
    gl.uniform3f(P.u.proj, proj[0], proj[1], proj[2]);
    gl.uniform4f(P.u.see, air, p.dip || 0, time, show);
    if (p.up) { toSky(S, p.up, v3); gl.uniform3f(P.u.up, v3[0], v3[1], v3[2]); gl.uniform4f(P.u.see, air, p.dip || 0, time, show); }
    else { gl.uniform3f(P.u.up, 0, 0, 0); gl.uniform4f(P.u.see, 0, 1.5, time, show); }      // no horizon given: none
    if (p.sun) { toSky(S, p.sun, v3); gl.uniform3f(P.u.sun, v3[0], v3[1], v3[2]); } else gl.uniform3f(P.u.sun, 0, 0, 1);      // (where the sun is: for the caller's two angles, and for its glare in the eye — either may be given without the other)
    if (p.sun && p.glare && p.glare[1] > 0) gl.uniform2f(P.u.glare, p.glare[0], Math.max(p.glare[1], p.glare[0] + 1e-4)); else gl.uniform2f(P.u.glare, -2, -1);
    gl.uniform2f(P.u.wash, wash * WASH_STAR * WASH_STAR, wash * WASH_MW * WASH_MW);
  };
  // the Milky Way, which is faint: the first thing lost to twilight
  const mw = MW_GAIN * gain * Math.max(0, Math.min(1, (show - 0.55) / 0.45));
  if (mwOn && mw > 0.003) {
    let was = null;
    gl.activeTexture(gl.TEXTURE0 + unit);
    if (shared) was = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindTexture(gl.TEXTURE_2D, mwTex);
    common(mwP);
    gl.uniform1i(mwP.u.t, unit); gl.uniform1f(mwP.u.k, mw);
    gl.bindBuffer(gl.ARRAY_BUFFER, mwBuf); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mwIdx);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    gl.drawElements(gl.TRIANGLES, mwCount, gl.UNSIGNED_SHORT, 0);
    if (shared) gl.bindTexture(gl.TEXTURE_2D, was);
    gl.activeTexture(gl.TEXTURE0);
  }
  if (starN) {
    // they are kept brightest first: only those that can show are sent
    let n = starN;
    const lift = FIG_LIFT * (p.figures === undefined ? 1 : Math.max(0, p.figures)), cut = lim + lift;      // (a lifted star shows a little sooner)
    if (cut < mags[starN - 1]) { let a = 0, b = starN; while (a < b) { const c = (a + b) >> 1; if (mags[c] < cut) a = c + 1; else b = c; } n = a; }
    if (n > 0) {
      common(starP);
      gl.uniform4f(starP.u.px, 2 / W, 2 / H, sigma, gain); gl.uniform3f(starP.u.lim, lim, p.twinkle === undefined ? 1 : p.twinkle, lift);
      gl.bindBuffer(gl.ARRAY_BUFFER, starBuf); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, starIdx);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 32, 28);
      gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_SHORT, 0);
      gl.disableVertexAttribArray(2);
    }
  }
  gl.disableVertexAttribArray(1);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wasIdx);
  if (!wasBlend) gl.disable(gl.BLEND);
  if (wasDepth) gl.enable(gl.DEPTH_TEST);
}

const named = {};
for (const [name, ra, dec] of [["Sirius", 6.7525, -16.716], ["Canopus", 6.3992, -52.696], ["Arcturus", 14.2610, 19.182], ["Vega", 18.6156, 38.784],
  ["Rigel", 5.2423, -8.202], ["Betelgeuse", 5.9195, 7.407], ["Alnilam", 5.6036, -1.202], ["Aldebaran", 4.5987, 16.509], ["Antares", 16.4901, -26.432],
  ["Polaris", 2.5303, 89.264], ["Dubhe", 11.0621, 61.751], ["Merak", 11.0307, 56.382], ["Acrux", 12.4433, -63.099], ["Gacrux", 12.5194, -57.113],
  ["Rigil Kentaurus", 14.6601, -60.834], ["Hadar", 14.0637, -60.373]]) named[name] = dir(ra, dec);

window.starsFx = {
  init, load, draw, frame, toWorld, dir, named, colour: tint,
  get ready(){ return ok && (starN > 0 || mwOn); }, get count(){ return starN; },
  pole: [0, 0, 1], eclipticPole: [0, -Math.sin(OBLIQUITY), Math.cos(OBLIQUITY)], sunAtEquinox: [1, 0, 0], obliquity: OBLIQUITY,
  galacticPole: [GAL[6], GAL[7], GAL[8]], galacticCentre: [GAL[0], GAL[1], GAL[2]],
};
})();
