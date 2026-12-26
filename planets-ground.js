// The other planets' GROUND (window.planetsGround): what /planets.js needs only once a planet is near enough to
// have ground — the heights its chunks are built from and the ship lands on, the program that draws them, its small
// craters; and Venus's air as script has it. /planets.js fetches this file with the first planet's real data, so
// the game's opening and an Earth-only visit never load it; and hands it (A) what of its own it needs: a little
// arithmetic, the planets' shared picture shader (A.body) into which the ground's part below is set, and the
// GPU's tools ship.js gave it (A.tools).
(function(){
"use strict";
window.planetsGround = function(A){
const { len, dot, mix, clamp, sstep, UNIT, realTex } = A;
let tools = null;

// Venus's air, in numbers (the same curves as its shader's, below): h, the height over its ground, units.
const AIR = { k: 0.7, cream: [1.00, 0.93, 0.72], orange: [0.93, 0.58, 0.22], deep: [0.80, 0.42, 0.15] };
const air = { sun: 1, k: 0, amb: [0, 0, 0], key: [0, 0, 0] };   // (sun: what of the sun itself comes through; amb: the air's own light, from all round; key: …and the part of it that comes from above and the sun's side, by which a thing in it has a lit side; k: how much of this is told)
function airAt(b, p){
  const h = len(p) - b.R, B = b.cloud[0], T = b.cloud[1];
  if (h >= b.deck) { air.sun = 1; air.k = 0; air.ash = 0; return air; }
  const S0 = A.frame().sun.pos, sd = [S0[0] - b.pos[0], S0[1] - b.pos[1], S0[2] - b.pos[2]], l = len(p) || 1, day = sstep(-0.30, 0.35, (p[0] * sd[0] + p[1] * sd[1] + p[2] * sd[2]) / (l * len(sd)));
  const e0 = Math.exp(-(b.deck - T) / b.haze), depth = clamp((T - h) / (T - B), 0, 1), above = h > T ? (Math.exp(-(h - T) / b.haze) - e0) / (1 - e0) : 1;   // how far down through the cloud; and how much of the haze is still overhead (none at the top of the air)
  air.sun = h > T ? Math.exp(-AIR.k * above) : Math.exp(-AIR.k) * Math.exp(-depth * 9);         // the sun itself: a tenth at the cloud's top, gone a little way in
  const c = h > T ? AIR.cream : depth < 1 ? mix(AIR.cream, AIR.orange, 1 - depth, depth) : mix(AIR.orange, AIR.deep, sstep(0, B, h), 1 - sstep(0, B, h));
  const lum = (0.10 + 0.90 * day) * 0.72 * (h > T ? above : depth < 1 ? 1 - 0.22 * depth : 0.78 - 0.16 * (1 - sstep(0, B, h)));
  const ash = 1 - 0.5 * (air.ash = ashAt(b, [p[0], p[1], -p[2]]));  // (a volcano's ash about the ship: its light dimmer — and told, for whoever lights the air about it: 0 to 0.85)
  air.k = h > T ? above : 1; air.amb[0] = c[0] * lum * ash; air.amb[1] = c[1] * lum * ash; air.amb[2] = c[2] * lum * ash;
  if (HEAT > 1 && h < B) { const f = Math.min(0.5, 1.6 * Math.max(FIRE[3], 0)); air.amb[0] += f; air.amb[1] += 0.30 * f; air.amb[2] += 0.07 * f; }   // (an eruption near by: its light on the ship)
  const kk = h > T ? 0 : 1.25 * (1 - Math.exp(-depth * 9));   // (the cloud's light on the ship comes on as the sun's goes: it came on in one step at the cloud's top)
  air.key[0] = c[0] * lum * kk; air.key[1] = c[1] * lum * kk; air.key[2] = c[2] * lum * kk;   // (in the cloud and under it, where the sun itself is gone)
  return air;
}

// A place's height over the planet's datum, in units: the real height there, drawn S.tall times taller than life,
// and on it the roughness of ground no map this coarse can hold — a few hundredths of a unit, nothing that could be
// taken for a thing with a name. One function for the chunks, for what the ship lands on and for what the camera is
// kept out of: so that they agree.
const hsh = (x, y, z) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); n = Math.imul(n ^ n >>> 13, 1103515245); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
function vn3(x, y, z){
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = hsh(ix, iy, iz), b = hsh(ix + 1, iy, iz), c = hsh(ix, iy + 1, iz), d = hsh(ix + 1, iy + 1, iz), e = hsh(ix, iy, iz + 1), f = hsh(ix + 1, iy, iz + 1), g = hsh(ix, iy + 1, iz + 1), h = hsh(ix + 1, iy + 1, iz + 1);
  const p = a + (b - a) * fx, q = c + (d - c) * fx, r = e + (f - e) * fx, t = g + (h - g) * fx, u = p + (q - p) * fy, v = r + (t - r) * fy;
  return u + (v - u) * fz;
}
function landAt(b, S, p){
  const l = Math.hypot(p[0], p[1], p[2]), x = p[0] / l, y = p[1] / l, z = p[2] / l, k = b.R;   // (its pictures are laid as in a mirror, z for -z: see ship.js's realUv)
  let h = (b.terra.height(x, y, -z) - (S.zero || 0)) * b.relief * b.R;
  if (S.above) { const t = Math.min(Math.max((h - b.ease[0]) / (b.ease[1] - b.ease[0]), 0), 1); h *= 1 + (S.above - 1) * t * t * (3 - 2 * t); }   // (ground over its datum less tall than ground under it: the change spread over a little height either side)
  const w1 = S.rough[0], w2 = S.rough[1];              // (waves 0.9 and 0.33 of a unit long, whatever the planet's size)
  return h + w1 * (vn3(x * k * 1.15, y * k * 1.15 + 4, z * k * 1.15) - 0.5) + w2 * (vn3(x * k * 3.0 + 3, y * k * 3.0, z * k * 3.0) - 0.5);
}

// Where a world's small craters lie, and how thick (0..1), asked of its real heights and brightness (T) at a place
// (x, y, z: a direction in its pictures' axes).
const AGE = {
  // Mars: on its old southern highlands (the high ground), few on its northern plains and the floor of Hellas (the
  // low), none on the young lava of Tharsis and Elysium (the highest), on its ice, or on steep ground.
  mars(T, x, y, z){
      const h = T.height(x, y, z), e = 0.004, sl = Math.hypot(T.height(x + e, y, z) - T.height(x - e, y, z), T.height(x, y + e, z) - T.height(x, y - e, z), T.height(x, y, z + e) - T.height(x, y, z - e)) / (2 * e * 3389500);
      return (0.02 + 0.15 * sstep(-2600, 900, h)) * (1 - sstep(3800, 6500, h)) * (1 - sstep(0.62, 0.80, T.albedo(x, y, z))) * (1 - 0.8 * sstep(0.02, 0.07, sl));
  },
  // Mercury: everywhere, as thick as on the Moon's highlands; thinner on steep ground (where a round crater would
  // be drawn as a streak) and on its brightest ground, the fresh rays of its youngest real craters, which lie over
  // everything older.
  mercury(T, x, y, z){
    const e = 0.004, sl = Math.hypot(T.height(x + e, y, z) - T.height(x - e, y, z), T.height(x, y + e, z) - T.height(x, y - e, z), T.height(x, y, z + e) - T.height(x, y, z - e)) / (2 * e * 2439400);
    return 0.72 * (1 - 0.6 * sstep(0.03, 0.10, sl)) * (1 - 0.45 * sstep(0.72, 0.90, T.albedo(x, y, z)));
  },
};

// Its chunks are drawn by one program, made the first time ground is wanted (and without holding a frame up for it):
// ship.js's own ground vertices and maps (tools.glsl: where a place in a map is on the globe), and this file's
// picture of a planet — the same one, pixel for pixel, as the ball's from far off, so that nothing shows where
// the ball gives way to ground; and close to, the ground's own slopes and grain.
// Small craters, where a world has them (S.craters): /airless.js's, which the Moon has too (see there, and ship.js's
// tendMoon) — one field to a world, drawn as paint on its ground: each a facet's tilt, a shadow of its own rim, a
// tone. Where and how thick they lie is asked of the world's real heights (S.craters.age), a little at a time.
// Without /airless.js a world's ground is simply without them.
function groundProgram(b, S){
  tools = A.tools();
  if (b.ground !== undefined) return b.ground;
  if (!tools || !tools.later) return b.ground = null;
  const J = b.job || (b.job = { fx: null, P: null, made: false });
  if (!J.made) {
    J.made = true;
    if (S.craters && window.airless) { const p = [0, 0, 0], T = b.terra;
      J.fx = window.airless.field({ R: b.R, wide: 2 * b.half, seed: S.craters.seed, levels: S.craters.levels, solid: 0, deep: S.craters.deep,
        age(f, u, v){ tools.onGlobe(b, tools.faceX(f) + (u - 0.5) * 2 * b.half, (v - 0.5) * 2 * b.half, p); const l = len(p); return AGE[S.name](T, p[0] / l, p[1] / l, -p[2] / l); } }); J.fx.skip = S.craters.skip; J.fx.coarse = S.craters.coarse || 1; }   // (coarse: a size of made-up crater is drawn only once it covers this many times the pixels the field itself asks — Mercury fills twice as much of the frame from its orbit as the Moon does from the same height, and the smallest size drawn from there, five pixels across, read as noise and cost the most)
  }
  if (J.fx && !J.fx.fill(1.5)) return null;            // (still asking)
  if (!J.P) { J.P = tools.later(GROUND_VS(tools.glsl), groundFs(tools.gl, J.fx, HEAT > 1 && !!S.cloud, S.cloud ? null : tools.ship), ["a_p", "a_n", "a_d", "a_k"]); return null; }
  const G = J.P.done();
  if (G === undefined) return null;                    // (still being made)
  if (G && J.fx) { const gl = tools.gl; gl.activeTexture(gl.TEXTURE1); J.fx.textures(gl); gl.activeTexture(gl.TEXTURE0); b.fx = J.fx; }
  if (G) { const gl = tools.gl; gl.activeTexture(gl.TEXTURE0 + UNIT); realTex(gl, b); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); }   // (its picture, for the GPU: made now, a frame before the ground is first drawn — not all in that one)
  b.job = null; b.ground = G;
  return null;
}
function paintGround(gl, G, b, o, far){
  const X = b.ax[0], Y = b.ax[1], Z = b.ax[2], inB = v => [dot(v, X), dot(v, Y), -dot(v, Z)];
  const toS = [o.sun[0] - b.pos[0], o.sun[1] - b.pos[1], o.sun[2] - b.pos[2]], sd = len(toS), sB = inB(toS);
  const eB = inB([o.eye[0] - b.pos[0], o.eye[1] - b.pos[1], o.eye[2] - b.pos[2]]);
  gl.activeTexture(gl.TEXTURE0 + UNIT);
  gl.bindTexture(gl.TEXTURE_2D, realTex(gl, b));
  gl.uniform1i(G.u.gtex, UNIT);
  gl.uniform4f(G.u.gsun, sB[0] / sd, sB[1] / sd, sB[2] / sd, Math.asin(Math.min(1, o.sunR / sd)));
  A.tellShade(gl, G.u, b, o, inB);
  gl.uniform3f(G.u.geye, eB[0] / b.R, eB[1] / b.R, eB[2] / b.R);
  gl.uniform4f(G.u.gk, b.kind === 1 ? 3 : b.kind, 1, far > 0.002 || b.rise < 1 ? 1 : 0, 1);   // (z: whether the picture's own shading of its relief is wanted at all — close to, the ground's own slopes are all of it, and four readings of the picture a pixel are saved)
  gl.uniform4f(G.u.gm, b.texN[0], b.texN[1], b.texN[2], b.relief);
  if (G.u.above) gl.uniform3f(G.u.above, b.above[0], b.above[1], b.above[2]);
  gl.uniform4f(G.u.gv, 0, 1e4, o.time, 1);
  gl.uniform2f(G.u.gpx, 4, A.bare() ? 1 : 0);
  gl.uniform2f(G.u.near, 1 - far, b.rise);
  if (G.u.lamp) { if (tools && tools.lamp) tools.lamp.tell(gl, G.u, b.pos, inB, b.R + 3, b.kind === 0 ? 2 : 1); else gl.uniform4f(G.u.lamp, 0, 0, 0, 0); }   // (the ship's lamps: see ship.js)
  if (G.u.ash) gl.uniform1f(G.u.ash, b.cloud ? ashAt(b, eB) : 0);
  if (G.u["fire[0]"]) gl.uniform4fv(G.u["fire[0]"], fires(b, eB, o.time, sB, sd));
  if (G.u.lava0) tellLava(gl, G, b, eB, o.time);
  if (G.u.vair && b.cloud) gl.uniform4f(G.u.vair, b.cloud[1], b.cloud[0], 0, len(eB) - b.R);   // (Venus: its ground is seen through its air — see the picture shader's own murk)
  if (G.u.soft) gl.uniform2f(G.u.soft, b.soft[0], b.soft[1]);
  if (G.u.ship) tools.ship.tell(gl, G.u, b.pos, inB);      // (the ship's own shadow on this ground: see ship.js)
  if (G.u.axFace) b.fx.bind(gl, G, 1, 2, 1 - far);          // its craters (units 1 and 2 are the Earth's ground's, which takes them back each time it is drawn)
}

// The ground's part of the planets' picture shader (set into A.body at its mark): close to, the ground's own
// slopes take the picture's place, its grain shows, and its small craters.
const GROUND = `  // close to, the ground's own slopes take the picture's place (which is only as fine as the map), and its grain shows
  vec3 gn = normalize(v_n), q = v_P;
  float close = u_near.x / (1.0 + 0.02 * dot(v_P - u_eye * u_R, v_P - u_eye * u_R)), steep = 1.0 - dot(gn, d), grain = 1.0, pit = 1.0;   // (the grain is seen from a few units off, no further: and is not worked out where it is not seen)
  n = normalize(mix(n, normalize(d + (gn - d * dot(gn, d)) * 1.5), u_near.x * u_near.y));   // (told a little larger than life, as low light tells it)
#ifdef SURFACE_MAP
  if (close > 0.2) {
    float detail = smoothstep(0.2, 0.5, close);
    vec2 ar = stoneDetail(q * 1.6, n, detail * 1.15);
    grain = mix(1.0, 0.65 * ar.x + 0.35 * (1.0 + 0.22 * noise3(q * 9.0)), detail);
    // Rock and ice lose the specular lobe under Venus's opaque cloud.
    if (kind != 3.0) grain += glint(n, V, L, ar.y, vec3(0.032)).r * detail;
    grain *= contactShade(q);
  }
#else
  if (close > 0.2) {                                      // (within some fourteen units; all of it within seven)
    vec3 e1 = normalize(cross(d, vec3(0.31, 0.83, 0.46))), e2 = cross(d, e1); float w = smoothstep(0.2, 0.5, close);
    float a0 = noise3(q * 5.0), ax = noise3((q + e1 * 0.05) * 5.0), ay = noise3((q + e2 * 0.05) * 5.0);
    if (close > 0.5) { a0 += 0.5 * noise3(q * 19.0); ax += 0.5 * noise3((q + e1 * 0.014) * 19.0); ay += 0.5 * noise3((q + e2 * 0.014) * 19.0); }
    n = normalize(n - w * (e1 * (ax - a0) + e2 * (ay - a0)) * GRAIN);
    grain = 1.0 + w * (0.14 * (noise3(q * 13.0) - 0.5) + (close > 0.5 ? 0.10 * smoothstep(0.5, 0.7, close) * (noise3(q * 47.0) - 0.5) : 0.0));
  }
#endif
#ifdef CRATERS
  // its small craters (/airless.js works in the world's own axes: these pictures', with z for -z)
  vec3 M = vec3(1.0, 1.0, -1.0);
  axBegin(v_w.xz, PX, n * M, d * M, L * M);
  float lies = 1.0 - smoothstep(0.05, 0.16, steep);      // (none on steep ground: drawn on a scarp a round crater is a long streak)
  n = normalize(mix(n, AX_n * M, CRATERS.x * lies)); grain *= mix(1.0, AX_alb, CRATERS.y * lies); pit = mix(1.0, AX_lit, CRATERS.x * lies);
#endif
#ifdef SHIP
  pit *= shipShade(v_P);                                  // the ship's own shadow: the sun itself is hidden there, as in a crater's (the air's light, where a world has air, is not)
#endif
`;
// …and for ground: the same, its uniforms under names of their own (ship.js's vertex shader has a u_sun and a u_eye, in its own axes).
// (S.craters.soft: how much of a crater's tilt and shadow, and of its tone, is drawn — all of it on a world with no air; less where wind and dust have softened them.)
const groundFs = (gl, fx, hot, ship) => { const fine = fx && !!gl.getExtension("OES_standard_derivatives");
  return (ship ? ship.head : "") + (fine ? "#extension GL_OES_standard_derivatives : enable\n" : "") + "precision highp float;\n#define GROUND\n#define GRAIN 0.7\n" + (ship ? "#define SHIP\n" + ship.glsl + "\n" : "")
    + (tools.stone ? "#define SURFACE_MAP\n" + tools.stone : "")
    + (fx ? "#define CRATERS u_soft\n#define PX " + (fine ? "axPx(v_w.xz)" : "(length(v_P - u_geye * u_R) * 0.0016 / max(facing, 0.2))") + "\nuniform vec2 u_soft; uniform mat3 u_face;\n" : "")
    + (fx ? "uniform float u_R;\n" + (fx.skip ? fx.glsl.replace(/^ *axLevel\(64\.0,[^\n]*\n/m, "") : fx.glsl).replace("float fine = AX_px * cells / u_axWide.x,", "float fine = AX_px * cells / u_axWide.x * " + (fx.coarse || 1).toFixed(2) + ",") + (fine ? "float axPx(vec2 m){ vec2 mx = dFdx(m), my = dFdy(m); return sqrt(max(dot(mx, mx), dot(my, my))); }\n" : "") : "")
    + A.body().replace("//GROUND\n", GROUND).replace("void main(){", (hot ? LAVA_FN : "") + "void main(){").replace("//LAVA1\n", hot ? LAVA1 : "").replace("//LAVA2\n", hot ? LAVA2 : "").replace(/\bu_(sun|eye|tex|k|m|v|px)\b/g, "u_g$1").replace(fx ? "uniform float u_R;         // the ball's radius, units" : "\u0000", ""); };
// Venus's lava (see "Venus alight", below): a field of it at a place on the ground, from its map — what it gives of
// its own light (rgb) and what light it throws on the ground about it (a); and the rock under it fresh and dark.
const LAVA_FN = `uniform sampler2D u_lava0, u_lava1; uniform vec4 u_lm[2], u_le[2], u_lf[2]; uniform float u_lt;
float seams(vec2 p){                                   // a crust in plates: how far a place is from the seam between two of them (0: on it)
  vec2 i = floor(p), f = fract(p); float a = 8.0, b = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(float(x), float(y)); float e = length(g + vec2(hash(i + g), hash(i + g + 57.0)) - f); if (e < a) { b = a; a = e; } else if (e < b) b = e; }
  return b - a;
}
vec4 lava(sampler2D map, vec4 lm, vec4 le, vec4 lf, vec3 d, vec3 q, float t, float close, inout vec3 rock){
  float k = dot(d, lm.xyz);
  if (lf.w <= 0.0 || k < 0.97) return vec4(0.0);
  vec2 uv = 0.5 + vec2(dot(d, le.xyz), dot(d, lf.xyz)) * (lm.w / k);
  if (max(abs(uv.x - 0.5), abs(uv.y - 0.5)) > 0.492) return vec4(0.0);
  vec4 m0 = texture2D(map, uv);                          // (clear of every flow and its crust — most of the ground: only the lava's light, where that reaches. All that follows cost every pixel of the place 0.4 ms a frame)
  if (m0.b < 0.004) return vec4(0.0, 0.0, 0.0, m0.a * (0.55 + 0.45 * le.w)) * lf.w;
  float n1 = noise3(q * 6.0), n2 = noise3(q * 21.0 + 5.0);
  vec4 m = texture2D(map, uv + (vec2(n1, noise3(q * 6.0 + 9.0)) - 0.5) * 0.010);
  float s = m.g, edge = (noise3(q * 2.3) - 0.5) * 0.16 + (n2 - 0.5) * 0.04 * close;
  float body = smoothstep(0.45, 0.55, m.r + edge), crust = smoothstep(0.28, 0.72, m.b + edge);
  rock = mix(rock, vec3(0.058, 0.048, 0.044) * (0.7 + 0.6 * n2), max(0.9 * crust, body));
  // its heat: all of it at the vent, soon less down the flow; a dark skin closes over it as it cools, and by the toe
  // only the cracks in the skin are red; slow swells go down it, and all of it rises and falls with the eruption
  float skin = 0.55 * noise3(q * 13.0 + vec3(0.0, 0.03 * t, 0.0)) + 0.45 * n2;
  float T = pow(1.0 - s, 2.2) * (0.5 + 0.5 * le.w) * (0.80 + 0.20 * sin(26.0 * s - 0.22 * t + 5.0 * n1));
  float open = smoothstep(-0.05, 0.10, 1.3 * T - 0.9 * skin + 0.5 * (m.r - 0.8));
  float crack = 0.0, fine = smoothstep(0.04, 0.30, close);                         // (the seams, where they can be told apart; from further off, what they come to)
  if (body > 0.01) crack = mix(0.22, 1.0 - smoothstep(0.02, 0.10, seams(uv * 150.0 + 1.6 * vec2(n1, skin))), fine) * (1.0 - 0.6 * s) * mix(1.0, smoothstep(0.50, 0.74, noise3(q * 3.3 + 2.0)), smoothstep(0.08, 0.55, s));   // (away from the vent only some of the seams still glow, in patches: all of them alight read as a net of red cells)
  float heat = body * max(T * open, 0.30 * crack);
  vec3 glow = mix(mix(vec3(0.60, 0.04, 0.0), vec3(1.2, 0.36, 0.03), smoothstep(0.10, 0.40, heat)), vec3(1.45, 0.95, 0.30), smoothstep(0.50, 0.85, heat)) * smoothstep(0.0, 0.06, heat);
  return vec4(glow, m.a * (0.55 + 0.45 * le.w)) * lf.w;
}
`;
const LAVA1 = `    vec4 lv = lava(u_lava0, u_lm[0], u_le[0], u_lf[0], d, v_P, u_lt, close, rock);
    lv += lava(u_lava1, u_lm[1], u_le[1], u_lf[1], d, v_P, u_lt, close, rock);
`;
const LAVA2 = `      col += rock * vec3(1.0, 0.34, 0.08) * (2.4 * lv.a) * exp(-far / see) + (lv.rgb * (0.9 + 0.2 * lightHere) + vec3(0.12) * lightHere * smoothstep(1.2, 1.45, lv.r)) * exp(-far / (2.2 * see)) * (1.0 - smoothstep(30.0, 37.0, far));   // (by day its core whiter: it has the day's orange to show against)
`;
const GROUND_VS = glsl => `attribute vec3 a_p; attribute vec3 a_n; attribute float a_d; attribute vec4 a_k;
varying vec3 v_P; varying vec3 v_n; varying vec3 v_w;
uniform float u_tall;                                   // how much of its relief is drawn (from far off, little: see ship.js's planetGround)
` + glsl + `void main(){
  vec3 e, n;
  vec3 P = onGlobe(vec3(a_p.x, u_sea + (a_p.y - u_sea) * u_tall, a_p.z), e, n), N = (e * a_n.x + n * a_n.z) * u_tall + normalize(P) * a_n.y;
  v_P = vec3(P.x, P.y, -P.z); v_n = vec3(N.x, N.y, -N.z);   // (the pictures' axes: z for -z)
  v_w = vec3(a_p.x - u_faceX, a_p.y, a_p.z);              // (from the middle of its face: carried finely enough to find the smallest craters by)
  gl_Position = project((P - u_eye) * u_cam);
}`;

// ── Venus's volcanoes ─────────────────────────────────────────────────────────────────────────────────────────────
// The real mountains, each where the real one is: name, latitude, longitude east (0 to 360), as the Gazetteer of
// Planetary Nomenclature has them (International Astronomical Union Working Group for Planetary System
// Nomenclature; hosted by the USGS Astrogeology Science Center: https://planetarynames.wr.usgs.gov/ — "Everything in
// the Gazetteer of Planetary Nomenclature is in the public domain"; its list of Venus's montes as read on
// 5 December 2026). Their shapes are the real heights'. The last number: how much alight the game shows it, 0 to 1
// — the three that show evidence of recent or ongoing activity are shown alight: Maat Mons (a vent on its north
// side changed shape between two of Magellan's radar passes in 1991: Herrick and Hensley, Science, 2023), Sif Mons
// (new lava flows on its western flank between Magellan passes: Sulcanese et al., Nature Astronomy, 2024) and
// Idunn Mons (young, unweathered flows in Venus Express's infrared maps: Smrekar et al., 2010; D'Incecco et al.,
// 2021). The rest are shown asleep (Ozza Mons among them: long suspected, nothing seen at it). What is shown of one
// alight is an artist's impression, kept modest: a dull red glow at its summit, a slow plume of ash that rises to
// the cloud's base, bends onto the wind (which goes west round Venus, as the planet turns) and spreads there, and
// downwind of it the air dimmer, greyer and seen less far through. Something to fly to and through: none of it
// touches the ship.
const VENTS = { venus: [
  ["Maat Mons", 0.5, 194.6, 1.0], ["Sif Mons", 22.0, 352.4, 0.75], ["Idunn Mons", -46.5, 214.5, 0.8],
  ["Ozza Mons", 4.5, 201.0, 0], ["Sapas Mons", 8.5, 188.3, 0], ["Gula Mons", 21.9, 359.1, 0], ["Theia Mons", 22.7, 281.0, 0], ["Rhea Mons", 32.4, 282.2, 0],
  ["Tepev Mons", 29.0, 44.3, 0], ["Ushas Mons", -24.3, 324.6, 0], ["Hathor Mons", -38.7, 324.7, 0], ["Innini Mons", -34.6, 328.5, 0],
] };
const VENT_SEEN = 38;               // nothing of a volcano is drawn from further off than this (the murk has taken everything by then: see `sight`)
const EASY = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches ? 0.35 : 1;   // (the visitor has asked for less motion: the plume's own stirring, slower)
const cross3 = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]], unit3 = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// Each one's summit: the highest ground the game has within two degrees of the place the Gazetteer gives (which is
// the middle of the mountain, not its top). In the pictures' axes (terrain.js's own), as everything here is.
function findVents(b, S){
  if (b.vents) return b.vents;
  b.spec = S;
  const T = b.terra, F = window.terrain, out = [];
  (VENTS[S.name] || []).forEach(([name, lat, lon, act], i) => {
    let best = null, top = -1e9;
    for (let a = -2; a <= 2; a += 0.25) for (let c = -2; c <= 2; c += 0.25) { const d = F.fromLatLon(lat + a, lon + c / Math.max(Math.cos(lat * 0.0174533), 0.2)), h = T.height(d[0], d[1], d[2]); if (h > top) { top = h; best = d; } }
    const m = best, ll = F.toLatLon(m[0], m[1], m[2]), e1 = F.fromLatLon(ll[0], ll[1] + 0.05), w = unit3([m[0] - e1[0], m[1] - e1[1], m[2] - e1[2]]);   // (w: toward the west — downwind)
    out.push({ name, key: name.split(" ")[0].toLowerCase(), i, act, m, w, c: cross3(m, w), h: landAt(b, S, [m[0], m[1], -m[2]]), lat: ll[0], lon: ll[1] });
  });
  return b.vents = out;
}
// One of them by name (as in ?volcano=maat), for whoever wants to go there: its place, its height over the datum, and the way the wind goes — in the planet's own axes.
function ventOf(b, S, name){
  findVents(b, S); wake(b);
  const v = b.vents.find(q => q.key === name);
  let from;                                            // (the side to stand on to see its lava: where it has run, and a little round from there toward where the wind comes from; a rift keeps the stock place, beside it)
  if (v && v.tier && v.trend == null && HEAT > 1) { if (!v.lava) { v.lava = { n: 1, paths: drain(lavaPaths(b, v)) }; v.lava.ways = v.lava.paths.length; }
    if (v.runs && v.trend == null) { const c = 0.9063, sn = 0.4226, x1 = v.runs[0] * c - v.runs[1] * sn, y1 = v.runs[0] * sn + v.runs[1] * c, x2 = v.runs[0] * c + v.runs[1] * sn, y2 = v.runs[1] * c - v.runs[0] * sn, x = x1 < x2 ? x1 : x2, y = x1 < x2 ? y1 : y2; from = [v.w[0] * x + v.c[0] * y, v.w[1] * x + v.c[1] * y, -(v.w[2] * x + v.c[2] * y)]; } }
  return v ? { name: v.name, at: [v.m[0], v.m[1], -v.m[2]], wind: [v.w[0], v.w[1], -v.w[2]], h: v.h, alight: v.act, from, off: from ? 2.2 + 1.7 * v.h : 0 } : null;
}
// How much ash is in the air about a place (e: from the planet's centre, units, the pictures' axes), 0..1: downwind
// of a volcano that is alight, a lobe that widens and thins away; under the cloud only.
function ashAt(b, e){
  if (!b.vents || !b.cloud) return 0;
  const h = len(e) - b.R; if (h > b.cloud[0]) return 0;
  let most = 0;
  for (const v of b.vents) { if (!v.act) continue;
    const r = b.R + v.h, x = e[0] - v.m[0] * r, y = e[1] - v.m[1] * r, z = e[2] - v.m[2] * r, along = x * v.w[0] + y * v.w[1] + z * v.w[2];
    if (along < -3 || along > 70) continue;
    const across = x * v.c[0] + y * v.c[1] + z * v.c[2], wide = 1.5 + 0.22 * Math.max(along, 0);
    most = Math.max(most, v.act * sstep(-2.5, 1.2, along) * Math.exp(-Math.max(along, 0) / 18) * Math.exp(-across * across / (wide * wide)));
  }
  return 0.85 * most * (1 - sstep(b.cloud[0] - 1, b.cloud[0], h));
}
// Their plumes and glows are a few hundred flat faces, made afresh each frame one is near and drawn by a small
// program of their own: lit by the gloom and lost in the murk exactly as the ground is (the same curves), so that a
// plume fades into the air with no edge; the glow is added to the picture.
const VENT_VS = head => `attribute vec3 a_p; attribute vec4 a_c;
uniform mat3 u_ax, u_cam; uniform vec3 u_c;
varying vec3 v_P; varying vec4 v_c;
` + head + `void main(){ v_P = a_p; v_c = a_c; gl_Position = project((u_c + u_ax * vec3(a_p.x, a_p.y, -a_p.z)) * u_cam); }`;
const VENT_FS = body => `precision highp float;
varying vec3 v_P; varying vec4 v_c;
uniform vec4 u_sun; uniform vec3 u_eye; uniform vec4 u_v; uniform vec2 u_px; uniform float u_R; uniform vec4 u_vair; uniform float u_ash; uniform float u_add;
` + body.slice(body.indexOf("float hash(vec2 p)"), body.indexOf("// Where a direction is in the real picture")) + `void main(){
  vec3 spot = v_P / u_R, L = u_sun.xyz;
  float lightHere = 0.10 + 0.90 * smoothstep(-0.30, 0.35, dot(normalize(u_eye), L)), h = u_vair.w, low = 1.0 - smoothstep(0.0, u_vair.y, h);
  vec3 ray = normalize(spot - u_eye), murk = venusAir(h, u_vair.yx, dot(ray, normalize(u_eye)), lightHere) * venusDots(h, u_vair.yx, ray);
  float far = length(u_eye - spot) * u_R, see = mix(mix(15.0, 7.0, low), 0.9, smoothstep(u_vair.y - 0.8, u_vair.y + 0.5, h)) * (1.0 - 0.55 * u_ash);
  float fog = max(1.0 - exp(-far / see), smoothstep(28.0, 37.0, far));           // (as the ground's: see the planets' picture shader)
  if (u_add > 0.5) gl_FragColor = vec4(v_c.rgb * v_c.a * (1.0 - fog), 0.0);       // light: added
  else gl_FragColor = vec4(mix(v_c.rgb * vec3(1.30, 0.95, 0.62) * lightHere * (0.78 - 0.16 * low), murk, fog) * mix(vec3(1.0), ASHEN, u_ash) * v_c.a, v_c.a);   // ash: laid over
}`;
const PK = 16, PS = 8, VV = 7, VMOST = 9000;
const vbuf = new Float32Array(VMOST * VV), PC = new Float32Array((PK + 1) * 3), PR = new Float32Array((PK + 1) * PS * 3), PA = new Float32Array(PK + 1);
let ventJob = null, ventP, ventBuf = null, nV = 0;
const V_FLASH = [0.80, 0.76, 1.0], ASH_LOW = [0.24, 0.185, 0.15], ASH_HIGH = [0.66, 0.55, 0.44], V_RED = [1.0, 0.13, 0.03], V_HOT = [1.0, 0.55, 0.18];
const vput = (x, y, z, r, g, bl, a) => { if (nV >= VMOST) return; const q = nV++ * VV; vbuf[q] = x; vbuf[q + 1] = y; vbuf[q + 2] = z; vbuf[q + 3] = r; vbuf[q + 4] = g; vbuf[q + 5] = bl; vbuf[q + 6] = a; };
// One volcano's plume into the corners: a flat-faced column from its summit — rising fast and then slowly to the
// cloud's base, bending onto the wind, widening, and thinning away under the cloud; slow swellings go up it.
function plume(b, v, e, t, near, glow, sun){
  const m = v.m, w = v.w, c = v.c, r = b.R + v.h + 0.02, H = Math.max(b.cloud[0] - 0.3 - v.h, 1.2), ph = 1.9 * v.i, tt = t * EASY;
  for (let k = 0; k <= PK; k++) {
    const sk = k / PK, rise = H * (1 - Math.exp(-2.4 * sk)) / 0.9093, dr = (0.6 * H + 1.2) * Math.pow(sk, 1.5), sway = 0.10 * sk * Math.sin(2.6 * sk - 0.11 * tt + ph), q = k * 3;
    PC[q] = m[0] * (r + rise) + w[0] * dr + c[0] * sway; PC[q + 1] = m[1] * (r + rise) + w[1] * dr + c[1] * sway; PC[q + 2] = m[2] * (r + rise) + w[2] * dr + c[2] * sway;
  }
  for (let k = 0; k <= PK; k++) {
    const sk = k / PK, q = k * 3, q0 = Math.max(k - 1, 0) * 3, q1 = Math.min(k + 1, PK) * 3;
    let tx = PC[q1] - PC[q0], ty = PC[q1 + 1] - PC[q0 + 1], tz = PC[q1 + 2] - PC[q0 + 2]; const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
    let ax = ty * c[2] - tz * c[1], ay = tz * c[0] - tx * c[2], az = tx * c[1] - ty * c[0]; const aL = Math.hypot(ax, ay, az) + 1e-9; ax /= aL; ay /= aL; az /= aL;
    const bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax, r0 = (0.12 + 0.60 * Math.pow(sk, 0.8)) * (0.7 + 0.3 * v.act) * (1 + 1.0 * sstep(0.7, 1, sk)) * (1 + (0.13 + 0.07 * pLv) * Math.sin(1.9 * k - 0.22 * tt + ph)) * (1 + 0.40 * pLv);   // (it billows: ring by ring wider and narrower, the swellings going slowly up)
    for (let j = 0; j < PS; j++) {
      const th = j * 6.2831853 / PS + 0.9 * sk, rr = r0 * (1 + (0.15 + 0.05 * pLv) * Math.sin(7.0 * sk - 0.35 * tt + 1.7 * j + ph) + 0.08 * Math.sin(3.3 * j + 1.9 * k + ph)), cj = Math.cos(th) * rr, sj = Math.sin(th) * rr, o = (k * PS + j) * 3;
      PR[o] = PC[q] + ax * cj + bx * sj; PR[o + 1] = PC[q + 1] + ay * cj + by * sj; PR[o + 2] = PC[q + 2] + az * cj + bz * sj;
    }
    PA[k] = 0.92 * near * sstep(0, 0.04, sk) * (1 - sstep(0.55, 1, sk));
  }
  const sm = sun[0] * m[0] + sun[1] * m[1] + sun[2] * m[2], dome = unit3([m[0] + 0.9 * (sun[0] - m[0] * sm), m[1] + 0.9 * (sun[1] - m[1] * sm), m[2] + 0.9 * (sun[2] - m[2] * sm)]);   // (where its light comes from: the whole sky, brighter on the side the sun is on — as the ground's)
  for (let k = 0; k < PK; k++) for (let j = 0; j < PS; j++) {
    const j1 = (j + 1) % PS, a0 = (k * PS + j) * 3, a1 = (k * PS + j1) * 3, b0 = ((k + 1) * PS + j) * 3, b1 = ((k + 1) * PS + j1) * 3;
    face(a0, a1, b1, k, k, k + 1, dome, e, glow); face(a0, b1, b0, k, k + 1, k + 1, dome, e, glow);
  }
}
// One flat face of the column, if it is turned to the eye: lit from the sky's bright side (m: toward it), dark on the other, and near the summit red from the glow under it.
function face(A, B, C, ka, kb, kc, m, e, glow){
  const ax = PR[A], ay = PR[A + 1], az = PR[A + 2], bx = PR[B], by = PR[B + 1], bz = PR[B + 2], cx = PR[C], cy = PR[C + 1], cz = PR[C + 2];
  let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3, mz = (az + bz + cz) / 3, q = Math.min(ka, kb, kc) * 3;
  const nl = (nx * (mx - PC[q]) + ny * (my - PC[q + 1]) + nz * (mz - PC[q + 2]) < 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) + 1e-12); nx *= nl; ny *= nl; nz *= nl;   // (out of the column)
  if (nx * (e[0] - mx) + ny * (e[1] - my) + nz * (e[2] - mz) <= 0) return;
  const sk = (ka + kb + kc) / (3 * PK), lum = 0.50 + 0.50 * Math.pow(Math.max(0.5 + 0.5 * (nx * m[0] + ny * m[1] + nz * m[2]), 0), 1.3), hot = glow * Math.pow(1 - sk, 5) * 0.55;
  const R = (ASH_LOW[0] + (ASH_HIGH[0] - ASH_LOW[0]) * sk) * lum + V_RED[0] * hot, G = (ASH_LOW[1] + (ASH_HIGH[1] - ASH_LOW[1]) * sk) * lum + V_RED[1] * hot, Bl = (ASH_LOW[2] + (ASH_HIGH[2] - ASH_LOW[2]) * sk) * lum + V_RED[2] * hot;
  vput(ax, ay, az, R, G, Bl, PA[ka]); vput(bx, by, bz, R, G, Bl, PA[kb]); vput(cx, cy, cz, R, G, Bl, PA[kc]);
}
// A round of light turned to the eye, bright at its middle and gone at its rim.
function glowDisc(p, e, m, rad, col, a){
  const to = unit3([e[0] - p[0], e[1] - p[1], e[2] - p[2]]), u = unit3(cross3(to, Math.abs(to[0] * m[0] + to[1] * m[1] + to[2] * m[2]) > 0.98 ? [m[1], m[2], m[0]] : m)), w = cross3(to, u);
  for (let j = 0; j < 12; j++) {
    const a0 = j * 0.5235988, a1 = a0 + 0.5235988, c0 = Math.cos(a0) * rad, s0 = Math.sin(a0) * rad, c1 = Math.cos(a1) * rad, s1 = Math.sin(a1) * rad;
    vput(p[0], p[1], p[2], col[0], col[1], col[2], a);
    vput(p[0] + u[0] * c0 + w[0] * s0, p[1] + u[1] * c0 + w[1] * s0, p[2] + u[2] * c0 + w[2] * s0, col[0], col[1], col[2], 0);
    vput(p[0] + u[0] * c1 + w[0] * s1, p[1] + u[1] * c1 + w[1] * s1, p[2] + u[2] * c1 + w[2] * s1, col[0], col[1], col[2], 0);
  }
}
// Drawn after the planet's ground, from under its cloud. o: what /planets.js's draw has (the eye and the sun in the
// pictures' axes — the eye in units from the planet's centre —, the camera, the frame). Says whether anything was drawn.
const vg = [0, 0, 0];
function paintVents(gl, b, o){
  tools = A.tools();
  if (!b.vents || !tools || !tools.later || paintVents.off) return false;   // (off: for tests — what they cost is measured against a frame without them)
  const e = o.eye, t = o.time; let any = false;
  for (const v of b.vents) { if (!v.act && !(HEAT > 1 && v.tier)) continue; const r = b.R + v.h; if (Math.hypot(v.m[0] * r - e[0], v.m[1] * r - e[1], v.m[2] * r - e[2]) < VENT_SEEN + 8) { any = true; break; } }
  if (!any) return false;
  if (ventP === undefined) {                           // (its program: made the first time one is near, without holding a frame up for it)
    if (!ventJob) { ventJob = tools.later(VENT_VS(A.head), VENT_FS(A.body()), ["a_p", "a_c"]); return false; }
    const G = ventJob.done(); if (G === undefined) return false;
    ventP = G; ventJob = null; if (G) ventBuf = gl.createBuffer();
  }
  if (!ventP) return false;
  nV = 0;
  const lit = [];
  for (const v of b.vents) { if (!v.act) continue;
    const r = b.R + v.h + 0.02, d = Math.hypot(v.m[0] * r - e[0], v.m[1] * r - e[1], v.m[2] * r - e[2]); if (d > VENT_SEEN + 8) continue;
    const near = 1 - sstep(0.75 * VENT_SEEN, VENT_SEEN, d), night = sstep(0.14, -0.10, v.m[0] * o.sun[0] + v.m[1] * o.sun[1] + v.m[2] * o.sun[2]);
    const lv = HEAT > 1 && v.tier ? level(v, t) : -1, breath = lv < 0 ? 0.86 + 0.10 * Math.sin(0.43 * t * EASY + 2.1 * v.i) + 0.04 * Math.sin(1.1 * t * EASY + v.i) : 0.45 + 0.75 * lv, k = v.act * breath * (0.55 + 0.45 * night);
    const col = near > 0.01 && v.trend == null;                                    // (a rift has fountains along it and no ash column: from its low floor the column stood seven units tall, a black trunk)
    pLv = Math.max(lv, 0);
    if (col) (HEAT > 1 ? plume2 : plume)(b, v, e, t, near, k, o.sun);
    const fl = col ? flashOf(v, t) : 0, kf = Math.round((0.22 + 0.3 * hsh(v.i, Math.floor(t / (EASY < 1 ? 23 : 11)), 13)) * QK) * 3;
    lit.push([v, r, k, fl * near, QC[kf], QC[kf + 1], QC[kf + 2], HEAT > 1 && col ? [QC[3], QC[4], QC[5], QC[9], QC[10], QC[11]] : null]);
  }
  const nAsh = nV;
  for (const [v, r, k, fl, fx, fy, fz, low] of lit) {
    if (low) { vg[0] = low[0]; vg[1] = low[1]; vg[2] = low[2]; glowDisc(vg, e, v.m, 0.55, V_RED, 0.30 * k); vg[0] = low[3]; vg[1] = low[4]; vg[2] = low[5]; glowDisc(vg, e, v.m, 0.9, V_RED, 0.14 * k); }   // (the column, lit red from below)
    if (fl > 0) { vg[0] = fx; vg[1] = fy; vg[2] = fz; glowDisc(vg, e, v.m, 0.42, V_FLASH, 0.9 * fl); glowDisc(vg, e, v.m, 1.5, V_FLASH, 0.22 * fl); }
    vg[0] = v.m[0] * (r + 0.04); vg[1] = v.m[1] * (r + 0.04); vg[2] = v.m[2] * (r + 0.04);
    glowDisc(vg, e, v.m, 0.10, V_HOT, Math.min(1, 1.2 * k)); glowDisc(vg, e, v.m, 0.75, V_RED, 0.34 * k); glowDisc(vg, e, v.m, 1.9, V_RED, 0.08 * k);
  }
  if (HEAT > 1) for (const v of b.vents) if (v.tier && v.spouts) spout(b, v, e, t);
  if (!nV) return false;
  const u = ventP.u;
  gl.useProgram(ventP.p);
  gl.uniform4f(u.proj, o.proj[0], o.proj[1], o.proj[2], 1); gl.uniform2f(u.depth, o.depth[0], o.depth[1]);
  gl.uniformMatrix3fv(u.cam, false, o.cam); gl.uniformMatrix3fv(u.ax, false, o.ax); gl.uniform3f(u.c, o.c[0], o.c[1], o.c[2]);
  gl.uniform4f(u.sun, o.sun[0], o.sun[1], o.sun[2], 0); gl.uniform3f(u.eye, e[0] / b.R, e[1] / b.R, e[2] / b.R); gl.uniform1f(u.R, b.R);
  gl.uniform4f(u.v, 0, 1e4, t, 1); gl.uniform2f(u.px, o.cell, 0); gl.uniform4f(u.vair, b.cloud[1], b.cloud[0], 0, o.high); gl.uniform1f(u.ash, o.ash);
  gl.bindBuffer(gl.ARRAY_BUFFER, ventBuf); gl.bufferData(gl.ARRAY_BUFFER, vbuf.subarray(0, nV * VV), gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VV * 4, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, VV * 4, 12);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.disable(gl.CULL_FACE);
  if (nAsh) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1f(u.add, 0); gl.drawArrays(gl.TRIANGLES, 0, nAsh); }
  if (nV > nAsh) { gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1f(u.add, 1); gl.drawArrays(gl.TRIANGLES, nAsh, nV - nAsh); }
  gl.disableVertexAttribArray(1);
  paintVents.drawn = nV;
  return true;
}

// ── Venus alight ──────────────────────────────────────────────────────────────────────────────────────────────────
// Three kinds of place, kept apart:
//   3  ERUPTING — a change, or fresh lava, has been reported AT the place: Maat Mons (Herrick and Hensley, Science,
//      2023: the vent is on its north side, the new flows downhill of it), Sif Mons (Sulcanese, Mitri and
//      Mastrogiuseppe, Nature Astronomy, 2024: its western flank), Idunn Mons (Smrekar et al., Science, 2010;
//      D'Incecco et al., Planetary Science Journal, 2021: its top and eastern flank) and Ganis Chasma, the rift north
//      of Ozza Mons ("Ganiki" in Shalygin et al., Geophysical Research Letters, 2015: transient hot spots along it,
//      close to Ozza and Maat Montes; and Brossier, Gilmore and Head, 2022). The rift's place here is its floor in
//      the game's own heights; the paper's own coordinates were not to be had.
//   2  SIMMERING — its REGION has been reported young (Smrekar et al., 2010: Dione and Themis Regiones; Stofan et
//      al., Icarus, 2016: Themis); which mountain within it, is the game's choice: Hathor and Innini Montes in
//      Dione, Mielikki and Mertseger Montes in and beside Themis.
//   1  CRACKS ALIGHT — THE GAME'S LICENCE: real and named, called young or possibly active on indirect grounds, and
//      nothing has been seen at them.
// What is drawn is an artist's impression throughout: nobody has seen lava run, a fountain, or a plume on Venus.
// Lava goes where the real slope sends it from the real vent: its ways down are found from the planet's heights
// when a place comes near, and drawn into a small map of the place that the ground's shader reads (so the lava
// lies on the ground itself). None of it touches the ship.
const HEAT = typeof location !== "undefined" ? 3 : 1;   // (in a page: the strongest of three)
const SPAN = 12, LN = 256, GLOW_FAR = [0, 0, 50, 66][HEAT], GLOW_SEE = [0, 0, 40, 55][HEAT], SMUDGE = HEAT > 2;   // (SMUDGE: the red through the night side's cloud over each erupting place, seen from orbit: faint. With the strongest setting)
// (of the twelve mountains: its kind; the flank its lava leaves by, degrees east of north; and, if it was asleep, how much ash it now gives)
const TIER = { maat: [3, 0], sif: [3, 270], idunn: [3, 90], hathor: [2, null, 0.3], innini: [2, null, 0.3] };
// (…and the places that are not among them: name, latitude, longitude east, kind, ash, and for a rift the way it runs, degrees east of north — a rift's place is its floor, a mountain's its top)
const MORE = [["Ganis Chasma", 12.5, 198.3, 3, 0.4, 170], ["Mielikki Mons", -27.8, 280.5, 2, 0.3, null], ["Mertseger Mons", -38.1, 270.3, 2, 0.3, null],
  ["Devana Chasma", 30.5, 283.0, 1, 0, 0], ["Parga Chasmata", -22.0, 256.0, 1, 0, 115], ["Aramaiti Corona", -25.2, 81.8, 1, 0, 90], ["Artemis Chasma", -35.5, 144.0, 1, 0, 0]];
function wake(b){
  if (b.woke || HEAT < 2 || !b.vents || !b.spec) return; b.woke = true;
  const F = window.terrain, T = b.terra, S = b.spec;
  for (const [name, lat, lon, tier, act, trend] of MORE) { if (tier === 1 && HEAT < 3) continue;
    let best = null, top = 0;
    for (let a = -1; a <= 1; a += 0.25) for (let c = -1; c <= 1; c += 0.25) { const d = F.fromLatLon(lat + a, lon + c / Math.max(Math.cos(lat * 0.0174533), 0.2)), h = T.height(d[0], d[1], d[2]) * (trend == null ? 1 : -1); if (!best || h > top) { top = h; best = d; } }
    const m = best, ll = F.toLatLon(m[0], m[1], m[2]), e1 = F.fromLatLon(ll[0], ll[1] + 0.05), w = unit3([m[0] - e1[0], m[1] - e1[1], m[2] - e1[2]]);
    b.vents.push({ name, key: name.split(" ")[0].toLowerCase(), i: b.vents.length, act, m, w, c: cross3(m, w), h: landAt(b, S, [m[0], m[1], -m[2]]), lat: ll[0], lon: ll[1], tier, trend });
  }
  for (const v of b.vents) { const q = TIER[v.key]; if (q) { v.tier = q[0]; v.flank = q[1]; if (q[2]) v.act = q[2]; }
    if (!v.tier) continue;
    const n3 = F.fromLatLon(v.lat + 0.05, v.lon), nx = (n3[0] - v.m[0]) * v.w[0] + (n3[1] - v.m[1]) * v.w[1] + (n3[2] - v.m[2]) * v.w[2], ny = (n3[0] - v.m[0]) * v.c[0] + (n3[1] - v.m[1]) * v.c[1] + (n3[2] - v.m[2]) * v.c[2], nl = Math.hypot(nx, ny);
    v.north = [nx / nl, ny / nl];                      // (north, in the place's own map: x toward the west, downwind; y across)
  }
}
// How high a place's eruption stands at a moment, 0..1: spells of a minute or so, rising and sinking smoothly (two
// slow waves that never keep step); a simmering place and a crack hardly change.
function level(v, t){
  const a = t * EASY * 6.2831853, x = 0.5 + 0.30 * Math.sin(a / 67 + 2.3 * v.i) + 0.20 * Math.sin(a / 41 + 1.1 * v.i + 2);
  return v.tier === 3 ? 0.35 + 0.65 * sstep(0.25, 0.80, x) : v.tier === 2 ? 0.36 + 0.12 * x : 0.20 + 0.06 * x;
}
// Their light in the murk, for the shaders (u_fire): the three that show most from where the eye is (e: from the
// planet's centre, units, the pictures' axes; sun, sd: toward the sun, and how long that is) — each where it is, and how bright: fading with distance, and gone
// altogether beyond GLOW_FAR, so that none is ever dropped or taken up while it shows. From outside the air, at the
// strongest setting: Maat alone, told (with a minus) to the cloud's own shader, for the night side.
const FIRE = new Float32Array(12), fireOf = [null, null, null];
function fires(b, e, t, sun, sd){
  FIRE.fill(0);
  if (HEAT < 2 || !b.vents) return FIRE;
  wake(b);
  const day = sun ? 1 + 0.5 * sstep(-0.30, 0.35, (e[0] * sun[0] + e[1] * sun[1] + e[2] * sun[2]) / (len(e) * sd)) : 1;   // (by day it is told brighter: it has the day's murk to show against)
  if (len(e) - b.R > b.deck) {                         // (from outside its air: the faint red through the night side's cloud over each erupting place — the three most toward the eye; told as less than nothing, which is how the shader knows it)
    if (SMUDGE) { const el = len(e), most = b.vents.filter(v => v.tier === 3).sort((p, q) => (q.m[0] * e[0] + q.m[1] * e[1] + q.m[2] * e[2]) - (p.m[0] * e[0] + p.m[1] * e[1] + p.m[2] * e[2])); for (let k = 0; k < 3 && k < most.length; k++) { const v = most[k]; FIRE[k * 4] = v.m[0] * b.R; FIRE[k * 4 + 1] = v.m[1] * b.R; FIRE[k * 4 + 2] = v.m[2] * b.R; FIRE[k * 4 + 3] = -0.8 * level(v, t); } }
    return FIRE; }
  fireOf[0] = fireOf[1] = fireOf[2] = null;
  const far = GLOW_FAR + 3 * Math.min(Math.max(len(e) - b.R, 0), 7);   // (seen from further the higher the eye is, as the horizon is: from the cloud's base, half as far again — a ship falling out of the cloud has a fire in sight two times in three)
  for (const v of b.vents) { if (!v.tier) continue;
    const r = b.R + v.h + 0.25, x = v.m[0] * r, y = v.m[1] * r, z = v.m[2] * r, D = Math.hypot(x - e[0], y - e[1], z - e[2]); if (D > far) continue;
    const g = (v.tier === 3 ? (HEAT > 2 ? 1.4 : 1.0) : v.tier === 2 ? 0.6 : 0.4) * level(v, t) * (1 - sstep(0.7 * far, far, D)) * Math.exp(-D * GLOW_FAR / (GLOW_SEE * far)) * Math.min(1, 0.3 + D / 10) * day;   // (…and less from right beside it, where it would be all there is to see)
    let k = 3; while (k > 0 && g > FIRE[(k - 1) * 4 + 3]) k--;
    if (k > 2) continue;
    FIRE.copyWithin(k * 4 + 4, k * 4, 8); FIRE[k * 4] = x; FIRE[k * 4 + 1] = y; FIRE[k * 4 + 2] = z; FIRE[k * 4 + 3] = g;
  }
  return FIRE;
}
// The ways its lava goes down from a place (v), in the place's own map (x toward the west, y across; units from
// its middle): each a run of points — where; how far down the flow it is (0 at the vent, 1 at its toe; more: the
// cold crust beyond); how wide. Down the real slope, with a little of its own way kept, branching, and stopping
// where the ground rises before it.
const DS = 0.06;
function* lavaPaths(b, v){                            // (a generator: a step of a way at a time, so that a place's ways can be made over several frames — see tendLava)
  const R = b.R, S = b.spec, m = v.m, w = v.w, c = v.c, P = [0, 0, 0], out = [];
  const hAt = (x, y) => { P[0] = m[0] * R + w[0] * x + c[0] * y; P[1] = m[1] * R + w[1] * x + c[1] * y; P[2] = -(m[2] * R + w[2] * x + c[2] * y); return landAt(b, S, P); };
  const rnd = k => hsh(v.i * 7 + 3, Math.round(k * 16), 11), spouts = [];
  const pin = (x, y, size) => { const h = hAt(x, y), dx = m[0] * R + w[0] * x + c[0] * y, dy = m[1] * R + w[1] * x + c[1] * y, dz = m[2] * R + w[2] * x + c[2] * y, k = (R + h + 0.01) / Math.hypot(dx, dy, dz); spouts.push([dx * k, dy * k, dz * k, size, x, y]); };   // (where a fountain stands, in the pictures' axes; and how great)
  let seed = 0;
  const run = function* (x, y, dx, dy, L, s0, s1, wide, deep) {
    const pts = [], id = ++seed, E = 0.09; let h0 = hAt(x, y), rises = 0, forked = 0;
    for (let l = 0; l < 1.3 * L; l += DS) { yield;
      const gx = (hAt(x + E, y) - hAt(x - E, y)) / (2 * E), gy = (hAt(x, y + E) - hAt(x, y - E)) / (2 * E), g = Math.hypot(gx, gy);
      if (g > 1e-4) { const k = (0.25 + 0.45 * Math.min(1, g / 0.06)) * Math.min(1, 0.15 + l / 0.6); dx = dx * (1 - k) - gx / g * k; dy = dy * (1 - k) - gy / g * k; }
      const a = 0.16 * Math.sin(1.7 * l + 6.2831853 * rnd(id)) + 0.09 * Math.sin(4.3 * l + 9 * rnd(id + 3)), ca = Math.cos(a), sa = Math.sin(a), n = Math.hypot(dx, dy) || 1, ux = dx / n, uy = dy / n;
      dx = ux * ca - uy * sa; dy = ux * sa + uy * ca; x += dx * DS; y += dy * DS;
      const h1 = hAt(x, y); if (h1 > h0 + 0.002) { if (++rises > 5) break; } else rises = 0; h0 = Math.min(h0, h1);
      if (Math.hypot(x, y) > 0.47 * SPAN) break;
      const f = l / L; pts.push(x, y, s0 + (s1 - s0) * f, wide * (0.75 + 0.75 * Math.min(f, 1)));
      if (deep < 2 && f < 0.8 && l > (0.25 + 0.3 * forked) * L && rnd(id * 31 + forked) < 0.9 && forked < 2) { forked++; const turn = (rnd(id * 17 + forked) < 0.5 ? -1 : 1) * (0.45 + 0.4 * rnd(id * 5 + forked)), ct = Math.cos(turn), st = Math.sin(turn);
        yield* run(x, y, dx * ct - dy * st, dx * st + dy * ct, (1 - f) * L * (0.55 + 0.3 * rnd(id + 9)), s0 + (s1 - s0) * f, s1, wide * 0.8, deep + 1); }
    }
    if (pts.length > 8) out.push(pts);
  };
  const N = v.north, far = HEAT > 2 ? 1.45 : 1, at = az => { const a = az * 0.0174533, cs = Math.cos(a), sn = Math.sin(a); return [N[0] * cs - sn, N[1] * cs]; };   // (a bearing, in the place's map: north as found; east is straight against x, which is toward the west)
  if (v.trend != null) {                               // a rift: fissures along its floor, and what wells out of them to either side
    const along = at(v.trend), across = [-along[1], along[0]];
    for (let k = -1; k <= 1; k++) {
      let cx = along[0] * k * 1.7, cy = along[1] * k * 1.7, lowest = 1e9, bx = cx, by = cy;
      for (let q = -0.7; q <= 0.7; q += 0.1) { const h = hAt(cx + across[0] * q, cy + across[1] * q); if (h < lowest) { lowest = h; bx = cx + across[0] * q; by = cy + across[1] * q; } }
      const half = 0.45 + 0.25 * rnd(40 + k), s0 = v.tier === 3 ? 0.02 : 0.45, pts = [];
      for (let q = -half; q <= half; q += DS) pts.push(bx + along[0] * q + across[0] * 0.05 * Math.sin(7 * q + k), by + along[1] * q + across[1] * 0.05 * Math.sin(7 * q + k), s0 + 0.1 * Math.abs(q) / half, 0.075);
      out.push(pts);
      for (const q of [-0.7, 0, 0.7]) pin(bx + along[0] * q * half, by + along[1] * q * half, v.tier === 3 ? 0.24 : 0.10);
      for (const q of [-0.6, 0.1, 0.7]) { const sgn = rnd(50 + k * 7 + q * 10) < 0.5 ? -1 : 1; yield* run(bx + along[0] * q * half, by + along[1] * q * half, across[0] * sgn, across[1] * sgn, (v.tier === 3 ? 1.5 : 0.7) * far * (0.6 + 0.6 * rnd(60 + k + q)), s0 + 0.1, 1, 0.085, 1); }
    }
  } else if (v.tier === 3) {                           // a mountain erupting: several flows down the flank its vent is on, and one or two elsewhere
    let tx = 0, ty = 0;                                // (its very top, as the ground has it: a little way from where the coarse search put it)
    for (let n = 0; n < 40; n++) { const gx = hAt(tx + 0.05, ty) - hAt(tx - 0.05, ty), gy = hAt(tx, ty + 0.05) - hAt(tx, ty - 0.05), g = Math.hypot(gx, gy); if (g < 1e-5) break; tx += 0.02 * gx / g; ty += 0.02 * gy / g; }
    pin(tx, ty, 1);
    for (const [off, L, wide] of [[-22, 5.4, 0.135], [24, 3.9, 0.115], [-74, 2.1, 0.08], [68, 1.5, 0.07], [172, 1.8, 0.075], [236, 2.7, 0.09]].slice(0, HEAT > 2 ? 6 : 5)) { const d = at(v.flank + off + 16 * (rnd(off) - 0.5)); yield* run(tx + d[0] * 0.16, ty + d[1] * 0.16, d[0], d[1], L * far * (0.85 + 0.3 * rnd(off + 1)), 0, 1, wide, 0); }   // (one great flow down the flank its vent is on, a lesser beside it, and short ones)
  } else { pin(0, 0, 0.3); for (let k = 0; k < (HEAT > 2 ? 3 : 2); k++) { const d = at(360 * rnd(70) + 70 * k); yield* run(d[0] * 0.08, d[1] * 0.08, d[0], d[1], (2.4 - 0.6 * k) * far, 0.12, 1, 0.115, 1); } }   // simmering: a short flow from its top
  if (v.trend == null) { let sx = 0, sy = 0; for (const pts of out) for (let q = 0; q < pts.length; q += 4) if (pts[q + 2] < 0.7) { sx += (pts[q] - spouts[0][4]) * pts[q + 3]; sy += (pts[q + 1] - spouts[0][5]) * pts[q + 3]; } const l = Math.hypot(sx, sy) || 1; v.runs = [sx / l, sy / l]; }   // (which way its lava has run, on the whole: where to stand to see it — see ventOf)
  v.spouts = spouts;
  return out;
}
// …and drawn into the place's map (LN cells a side over SPAN units): red, how deep in a flow a cell is (half: its
// edge); green, how far down the flow; blue, the same for its fresh dark crust, which is wider and goes on beyond
// the toe; alpha, the lava's light on the ground about it.
function* lavaMap(paths){
  const px = new Uint8Array(LN * LN * 4), K = LN / SPAN;
  const dab = (x, y, rad, fn) => { const cx = (x / SPAN + 0.5) * LN, cy = (y / SPAN + 0.5) * LN, r = rad * K, x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(LN - 1, Math.ceil(cx + r)), y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(LN - 1, Math.ceil(cy + r));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cy) / r; if (d < 1) fn((j * LN + i) * 4, d); } };
  for (const pts of paths) for (let q = 0; q < pts.length; q += 4) { yield; const x = pts[q], y = pts[q + 1], s = pts[q + 2], wide = pts[q + 3], sv = Math.round(255 * Math.min(s, 1));
    if (s <= 1) dab(x, y, 2 * wide, (o, d) => { const val = 255 * (1 - d); if (val > px[o]) { px[o] = val; px[o + 1] = sv; } });
    dab(x, y, 3.4 * wide + 0.12, (o, d) => { const val = 255 * (1 - d); if (val > px[o + 2]) px[o + 2] = val; });
    if (s <= 1 && q % 12 === 0) { const k = 46 * Math.pow(1 - s, 1.5); dab(x, y, 5 * wide + 0.45, (o, d) => { const f = 1 - d * d; px[o + 3] = Math.min(255, px[o + 3] + k * f * f); }); }
  }
  return px;
}
// A place's map made, a little a frame (its ways down; the map; the GPU's copy): true once it is there.
const clock = () => typeof performance !== "undefined" ? performance.now() : 0, drain = g => { let r; do r = g.next(); while (!r.done); return r.value; };
function tendLava(gl, b, v){
  const M = v.lava || (v.lava = { n: 0 });
  if (M.n < 2) {                                       // (its ways, then its map: two milliseconds' work a frame — made in one go they held a frame for 13 to 19 ms)
    const g = M.gen || (M.gen = M.n === 0 ? lavaPaths(b, v) : lavaMap(M.paths)), t0 = clock(); let r;
    do r = g.next(); while (!r.done && clock() - t0 < 2);
    if (r.done) { M.gen = null; if (M.n === 0) { M.paths = r.value; M.ways = M.paths.length; M.n = 1; } else { M.px = r.value; M.n = 2; } }
  }
  else if (M.n === 2) { gl.activeTexture(gl.TEXTURE1); M.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, M.tex);   // (unit 1: not the planet's own picture's, which the ground is about to be drawn with)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, LN, LN, 0, gl.RGBA, gl.UNSIGNED_BYTE, M.px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (!tendLava.keep) M.px = M.paths = null; M.n = 3; }
  return M.n === 3;
}
// The ash column as it is drawn when Venus is more alight: the same column, round and smooth-lit, its edge against
// the air fading to nothing (each corner is the fainter the more it is turned from the eye), its swellings going up
// it and the whole slowly turning; wider as the eruption stands higher.
const QK = 20, QS = 10, QC = new Float32Array((QK + 1) * 3), QR = new Float32Array((QK + 1) * QS * 3), QA = new Float32Array((QK + 1) * QS), QL = new Float32Array((QK + 1) * QS);
function plume2(b, v, e, t, near, glow, sun){
  const m = v.m, w = v.w, c = v.c, r = b.R + v.h + 0.02, H = Math.max(b.cloud[0] - 0.3 - v.h, 1.2), ph = 1.9 * v.i, tt = t * EASY;
  const sm = sun[0] * m[0] + sun[1] * m[1] + sun[2] * m[2], dome = unit3([m[0] + 0.9 * (sun[0] - m[0] * sm), m[1] + 0.9 * (sun[1] - m[1] * sm), m[2] + 0.9 * (sun[2] - m[2] * sm)]);
  for (let k = 0; k <= QK; k++) {
    const sk = k / QK, rise = H * (1 - Math.exp(-2.4 * sk)) / 0.9093, dr = (0.6 * H + 1.2) * Math.pow(sk, 1.5), sway = 0.10 * sk * Math.sin(2.6 * sk - 0.11 * tt + ph), q = k * 3;
    QC[q] = m[0] * (r + rise) + w[0] * dr + c[0] * sway; QC[q + 1] = m[1] * (r + rise) + w[1] * dr + c[1] * sway; QC[q + 2] = m[2] * (r + rise) + w[2] * dr + c[2] * sway;
  }
  for (let k = 0; k <= QK; k++) {
    const sk = k / QK, q = k * 3, q0 = Math.max(k - 1, 0) * 3, q1 = Math.min(k + 1, QK) * 3;
    let tx = QC[q1] - QC[q0], ty = QC[q1 + 1] - QC[q0 + 1], tz = QC[q1 + 2] - QC[q0 + 2]; const tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
    let ax = ty * c[2] - tz * c[1], ay = tz * c[0] - tx * c[2], az = tx * c[1] - ty * c[0]; const aL = Math.hypot(ax, ay, az) + 1e-9; ax /= aL; ay /= aL; az /= aL;
    const bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax;
    const r0 = 1.15 * (0.12 + 0.60 * Math.pow(sk, 0.8)) * (0.7 + 0.3 * v.act) * (1 + 1.0 * sstep(0.7, 1, sk)) * (1 + 0.15 * Math.sin(1.5 * k - 0.22 * tt + ph)) * (1 + 0.40 * pLv), pa = 0.95 * near * sstep(0, 0.04, sk) * (1 - sstep(0.50, 1, sk));
    for (let j = 0; j < QS; j++) {
      const th = j * 6.2831853 / QS + 0.9 * sk + 0.06 * tt, rr = r0 * (1 + 0.12 * Math.sin(7.0 * sk - 0.35 * tt + 1.7 * j + ph)), cj = Math.cos(th), sj = Math.sin(th), o = (k * QS + j) * 3;
      const nx = ax * cj + bx * sj, ny = ay * cj + by * sj, nz = az * cj + bz * sj, x = QC[q] + nx * rr, y = QC[q + 1] + ny * rr, z = QC[q + 2] + nz * rr;
      QR[o] = x; QR[o + 1] = y; QR[o + 2] = z;
      const vx = e[0] - x, vy = e[1] - y, vz = e[2] - z, facing = (nx * vx + ny * vy + nz * vz) / (Math.hypot(vx, vy, vz) + 1e-9);
      QA[k * QS + j] = pa * sstep(0.02, 0.62, facing) * sstep(0.2, 1.4, Math.hypot(vx, vy, vz));
      QL[k * QS + j] = (0.50 + 0.50 * Math.pow(Math.max(0.5 + 0.5 * (nx * dome[0] + ny * dome[1] + nz * dome[2]), 0), 1.3)) * (0.93 + 0.14 * hsh(k, j, v.i));
    }
  }
  const put = (k, j) => { const i = k * QS + j, o = i * 3, sk = k / QK, l = QL[i]; vput(QR[o], QR[o + 1], QR[o + 2], (ASH_LOW[0] + (ASH_HIGH[0] - ASH_LOW[0]) * sk) * l, (ASH_LOW[1] + (ASH_HIGH[1] - ASH_LOW[1]) * sk) * l, (ASH_LOW[2] + (ASH_HIGH[2] - ASH_LOW[2]) * sk) * l, QA[i]); };
  for (let k = 0; k < QK; k++) for (let j = 0; j < QS; j++) { const j1 = (j + 1) % QS;
    if (QA[k * QS + j] + QA[k * QS + j1] + QA[(k + 1) * QS + j] + QA[(k + 1) * QS + j1] < 0.004) continue;
    put(k, j); put(k, j1); put(k + 1, j1); put(k, j); put(k + 1, j1); put(k + 1, j);
  }
}
// A place's fountains and what they throw, into the corners (light: added to the picture): at each of its spouts a
// sheaf of bright blades that stand and lean and change slowly, as tall as the eruption stands at the moment; and
// from a great one, embers that go up and over and fall, each coming and going by degrees.
const V_WHITE = [1.0, 0.80, 0.42];
function spout(b, v, e, t){
  const lv = level(v, t), tt = t * EASY, w = v.w;
  for (let n = 0; n < v.spouts.length; n++) { const q = v.spouts[n], px = q[0], py = q[1], pz = q[2], size = q[3], D = Math.hypot(px - e[0], py - e[1], pz - e[2]); if (D > 22) continue;
    const pl = Math.hypot(px, py, pz), ux = px / pl, uy = py / pl, uz = pz / pl, cx = uy * w[2] - uz * w[1], cy = uz * w[0] - ux * w[2], cz = ux * w[1] - uy * w[0];
    const H = size * (HEAT > 2 ? 0.95 : 0.6) * (0.25 + 0.75 * lv), fade = 1 - sstep(16, 22, D), NB = 7;
    for (let j = 0; j <= NB; j++) { const core = j === NB, a = j * 0.8976 + 0.13 * Math.sin(0.31 * tt + j + n), ca = Math.cos(a), sa = Math.sin(a);
      const lean = core ? 0.03 : 0.20 + 0.10 * Math.sin(0.53 * tt + 2.4 * j + n), h = H * (core ? 1 : 0.55 + 0.30 * Math.sin(0.71 * tt + 1.7 * j + 2 * n)), wd = 0.05 * size * (core ? 0.7 : 1);
      const dx = w[0] * ca + cx * sa, dy = w[1] * ca + cy * sa, dz = w[2] * ca + cz * sa, sx = cx * ca - w[0] * sa, sy = cy * ca - w[1] * sa, sz = cz * ca - w[2] * sa;
      vput(px - sx * wd, py - sy * wd, pz - sz * wd, V_WHITE[0], V_WHITE[1], V_WHITE[2], 0.85 * fade); vput(px + sx * wd, py + sy * wd, pz + sz * wd, V_WHITE[0], V_WHITE[1], V_WHITE[2], 0.85 * fade);
      vput(px + ux * h + dx * lean * h, py + uy * h + dy * lean * h, pz + uz * h + dz * lean * h, V_RED[0], V_RED[1], V_RED[2], 0);
    }
    if (size < 0.9) continue;
    for (let k = 0, NE = HEAT > 2 ? 26 : 12; k < NE; k++) { const T = 3.2 + 2.6 * hsh(k, v.i, 1), x = tt / T + hsh(k, v.i, 2), life = Math.floor(x), tau = x - life, a = 6.2831853 * hsh(k, life, 3), r2 = hsh(k, life, 4), r3 = hsh(k, life, 5);
      const up = H * (4.4 * tau - 4.9 * tau * tau) * (0.6 + 0.6 * r2), out = 0.55 * H * tau * (0.4 + r3), ca = Math.cos(a), sa = Math.sin(a), ex = px + ux * up + (w[0] * ca + cx * sa) * out, ey = py + uy * up + (w[1] * ca + cy * sa) * out, ez = pz + uz * up + (w[2] * ca + cz * sa) * out;
      const al = Math.pow(Math.sin(3.14159 * tau), 0.8) * fade, sz = 0.016, g = 0.62 - 0.45 * tau, s1 = k & 1 ? w : [cx, cy, cz];
      vput(ex + ux * sz, ey + uy * sz, ez + uz * sz, 1, g, 0.12, al); vput(ex + s1[0] * sz, ey + s1[1] * sz, ez + s1[2] * sz, 1, g, 0.12, al); vput(ex - s1[0] * sz, ey - s1[1] * sz, ez - s1[2] * sz, 1, g, 0.12, al);
    }
  }
}
// The light in a great eruption's ash, at the strongest setting (the game's licence: whether Venus has lightning at
// all is disputed): how bright at a moment, 0..1 — one slow rise and a slower fall, at most one in a stretch of
// eleven seconds and never two starts within six; rarer, slower and a quarter as bright where less motion is asked.
function flashOf(v, t){
  if (HEAT < 3 || v.tier !== 3 || v.trend != null) return 0;
  const SL = EASY < 1 ? 23 : 11, n = Math.floor(t / SL); if (hsh(v.i + 5, n, 3) > (EASY < 1 ? 0.5 : 0.7)) return 0;
  const x = t - n * SL - 5 * hsh(v.i + 9, n, 7), up = EASY < 1 ? 0.6 : 0.3; if (x < 0 || x > 4) return 0;
  return (x < up ? x / up : Math.exp(-(x - up) / 0.8)) * (EASY < 1 ? 0.25 : 1) * (1 - sstep(3, 4, x));
}
let pLv = 0;                        // (how high the eruption whose plume is being made stands: its column wider and its billows greater)
// The two places nearest the eye, told to the ground's program (units 1 and 2: the Earth's ground's and the Moon's,
// which take them back each time they are drawn). A place's lava comes in between 21 and 15 units off — by when its
// map has long been made — so that neither of the two is ever changed for another while it shows.
const LM = new Float32Array(8), LE = new Float32Array(8), LF = new Float32Array(8), two = [null, null], twoD = [0, 0];
let noLava = null;
function tellLava(gl, G, b, e, t){
  two[0] = two[1] = null; twoD[0] = twoD[1] = 1e9;
  if (b.vents) for (const v of b.vents) { if (!v.tier) continue; const r = b.R + v.h, D = Math.hypot(v.m[0] * r - e[0], v.m[1] * r - e[1], v.m[2] * r - e[2]);
    if (D < twoD[0]) { two[1] = two[0]; twoD[1] = twoD[0]; two[0] = v; twoD[0] = D; } else if (D < twoD[1]) { two[1] = v; twoD[1] = D; } }
  let tended = false;
  for (let k = 0; k < 2; k++) { const v = twoD[k] < 24 ? two[k] : null; let ready = false;
    if (v) { ready = !!(v.lava && v.lava.n === 3); if (!ready && !tended) { tended = true; ready = tendLava(gl, b, v); } }
    gl.activeTexture(gl.TEXTURE1 + k);
    if (ready) gl.bindTexture(gl.TEXTURE_2D, v.lava.tex);
    else { if (!noLava) { noLava = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, noLava); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); } else gl.bindTexture(gl.TEXTURE_2D, noLava); }
    gl.uniform1i(G.u["lava" + k], 1 + k);
    const o = k * 4, on = ready ? 1 - sstep(15, 21, twoD[k]) : 0;
    if (v) { LM[o] = v.m[0]; LM[o + 1] = v.m[1]; LM[o + 2] = v.m[2]; LE[o] = v.w[0]; LE[o + 1] = v.w[1]; LE[o + 2] = v.w[2]; LE[o + 3] = level(v, t); LF[o] = v.c[0]; LF[o + 1] = v.c[1]; LF[o + 2] = v.c[2]; }
    LM[o + 3] = b.R / SPAN; LF[o + 3] = on;
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform4fv(G.u["lm[0]"], LM); gl.uniform4fv(G.u["le[0]"], LE); gl.uniform4fv(G.u["lf[0]"], LF); gl.uniform1f(G.u.lt, t * EASY);
}

// ── Named places ────────────────────────────────────────────────────────────────────────────────────────
// The great formations of each world, each where the real one is: its name, latitude, longitude east (0 to 360) and
// size in kilometres as the Gazetteer of Planetary Nomenclature gives them (International Astronomical Union
// Working Group for Planetary System Nomenclature; hosted by the USGS Astrogeology Science Center,
// https://planetarynames.wr.usgs.gov/, read 8 December 2026: its longitudes for Mercury, which it counts westward,
// are turned to east here); then what to say of it: a line of its own, or a letter for the kind of thing it is
// (KINDS), said with its size; then, where the Gazetteer's size is no guide to it (a long canyon, a province),
// how near its middle a ship must be to be told of it, kilometres. (One is not the Gazetteer's: where the MESSENGER
// orbiter was flown into Mercury — NASA, "Best Determination of MESSENGER's Impact Location", 2015.)
// A ship over one is told its name, once (ship.js says it, where it names a lander it has come to): low over it, or
// from an orbit no higher than NAME_UNDER says; from high up only one big enough to be seen as something from there
// (NAME_SEEN), and from a little to one side of it too (NAME_WIDE); of those it is over, the one whose middle is nearest, so that a mountain is named and not the province
// it stands in; and where a visit to one began, that one.
// A few are places a visit can BEGIN at (?at=olympus in the page's address — see ship.js's atPlace). For those, after
// the reach (0: none of its own): the name in the address; where the ship stands (latitude, longitude, and how far
// from there a more level place may be taken, units) and what it faces (latitude and longitude); how high the sun is
// to be, degrees; and 1 for a climbing sun (morning), -1 for a sinking one.
const KINDS = { W: "VOLCANO", X: "CANYON OF VALLES MARINERIS", L: "MAZE OF CANYONS", B: "IMPACT BASIN", K: "CRATER", P: "LOW PLAIN", H: "HIGH PLAIN", T: "HIGHLANDS", R: "HIGHLAND REGION", C: "RIFT VALLEY", S: "SCARP", F: "TROUGHS" }, LONG = "XCS";
const PLACES = { mars: [
  ["OLYMPUS MONS", 18.65, 226.2, 610, "THE TALLEST VOLCANO KNOWN   \u00b7   21 KM HIGH", 0, "olympus", [26.03, 221.26, 0.5], [17.3, 227.0], 26, -1],
  ["ASCRAEUS MONS", 11.92, 255.92, 456, "W"],
  ["PAVONIS MONS", 1.48, 247.04, 367, "W"],
  ["ARSIA MONS", -8.26, 239.91, 470, "W"],
  ["ALBA MONS", 41.08, 249.29, 548, "W"],
  ["ELYSIUM MONS", 25.02, 147.21, 401, "W"],
  ["MELAS CHASMA", -10.52, 287.46, 564, "X", 220],
  ["COPRATES CHASMA", -13.37, 299.26, 958, "X", 200],
  ["CANDOR CHASMA", -6.53, 289.22, 811, "X", 220],
  ["IUS CHASMA", -7.29, 275.61, 840, "X", 200],
  ["NOCTIS LABYRINTHUS", -6.36, 258.81, 1190, "L", 450],
  ["HELLAS PLANITIA", -42.43, 70.5, 2299, "THE DEEPEST BASIN ON MARS   \u00b7   2,300 KM ACROSS"],
  ["ARGYRE PLANITIA", -49.84, 316.69, 893, "B"],
  ["ISIDIS PLANITIA", 13.94, 88.38, 1225, "B"],
  ["UTOPIA PLANITIA", 46.74, 117.52, 3560, "P", 1000],
  ["CHRYSE PLANITIA", 28.43, 319.69, 1542, "P"],
  ["SYRTIS MAJOR PLANUM", 9.2, 67.1, 1215, "DARK VOLCANIC PLAIN   \u00b7   1,215 KM ACROSS"],
  ["KOROLEV", 72.77, 164.58, 81, "CRATER FILLED WITH ICE   \u00b7   81 KM ACROSS", 90],
  ["PLANUM BOREUM", 87.32, 54.96, 355, "THE NORTH POLAR ICE CAP", 550],
  ["PLANUM AUSTRALE", -83.35, 157.7, 1430, "THE SOUTH POLAR ICE CAP", 500],
], mercury: [
  ["CALORIS PLANITIA", 31.65, 161.98, 1500, "THE GREAT IMPACT BASIN   \u00b7   1,500 KM ACROSS"],
  ["PANTHEON FOSSAE", 30.19, 162.83, 311, "F"],
  ["RACHMANINOFF", 27.66, 57.37, 305, "LOWEST GROUND ON MERCURY   \u00b7   A DOUBLE-RING BASIN", 0, "rachmaninoff", [27.5, 56.9, 0.3], [20.45, 56.9], 32, 1],
  ["REMBRANDT", -32.89, 87.87, 716, "B"],
  ["BEETHOVEN", -20.86, 235.79, 630, "B"],
  ["TOLSTOJ", -16.23, 195.36, 355, "B"],
  ["RADITLADI", 27.15, 119.06, 258, "B"],
  ["MOZART", 7.75, 169.41, 241, "K"],
  ["KUIPER", -11.34, 328.68, 62, "K", 80],
  ["HOKUSAI", 57.84, 16.65, 114, "RAYED CRATER   \u00b7   114 KM ACROSS", 90],
  ["DEBUSSY", -33.95, 12.54, 81, "RAYED CRATER   \u00b7   81 KM ACROSS", 90],
  ["PROKOFIEV", 85.77, 62.92, 112, "ICE IN ITS PERMANENT SHADOW   \u00b7   112 KM ACROSS", 90],
  ["CHAO MENG-FU", -88.42, 203.64, 141, "ICE IN ITS PERMANENT SHADOW   \u00b7   141 KM ACROSS", 100],
  ["CARNEGIE RUPES", 58.52, 306.75, 267, "S", 130],
  ["ENTERPRISE RUPES", -36.54, 76.54, 822, "S", 200],
  ["DISCOVERY RUPES", -54.7, 322.76, 412, "S", 200],
  ["BOREALIS PLANITIA", 67.3, 32.6, 3450, "NORTHERN LAVA PLAINS   \u00b7   3,450 KM ACROSS", 900],
  ["SUISEI PLANITIA", 60.88, 212.19, 569, "P"],
  ["TIR PLANITIA", -1.04, 183.31, 754, "P"],
  ["HOMER", -1.3, 323.38, 319, "B"],
  ["BEAGLE RUPES", -3.22, 100.76, 630, "S", 200],
  ["MESSENGER", 54.44, 210.12, 0, "IMPACT SITE   \u00b7   30 APRIL 2015", 110, "messenger", [54.4398, 210.1205, 0.1], [50.31, 206.44], 14, 1],
], venus: [
  ["MAXWELL MONTES", 65.2, 3.3, 797, "THE HIGHEST MOUNTAINS ON VENUS   \u00b7   11 KM"],
  ["LAKSHMI PLANUM", 68.6, 339.3, 2345, "H", 700],
  ["ISHTAR TERRA", 70.4, 27.5, 5610, "T", 1400],
  ["OVDA REGIO", -2.8, 85.6, 5280, "R", 1300],
  ["THETIS REGIO", -11.4, 129.9, 2801, "R", 900],
  ["ATLA REGIO", 9.2, 200.1, 3200, "R", 1000],
  ["BETA REGIO", 25.3, 282.8, 2869, "R", 1000],
  ["ALPHA REGIO", -25.5, 0.3, 1897, "R", 800],
  ["MAAT MONS", 0.5, 194.6, 395, "THE TALLEST VOLCANO ON VENUS   \u00b7   395 KM ACROSS"],
  ["SAPAS MONS", 8.5, 188.3, 217, "W"],
  ["OZZA MONS", 4.5, 201.0, 507, "W"],
  ["SIF MONS", 22.0, 352.4, 200, "W"],
  ["GULA MONS", 21.9, 359.1, 276, "W"],
  ["THEIA MONS", 22.7, 281.0, 226, "W"],
  ["RHEA MONS", 32.4, 282.2, 217, "W"],
  ["DIANA CHASMA", -14.8, 154.8, 938, "C", 300],
  ["DEVANA CHASMA", 22.0, 283.5, 2000, "C", 300],
  ["ARTEMIS CORONA", -35.0, 135.0, 2600, "THE LARGEST CORONA ON VENUS   \u00b7   2,600 KM ACROSS", 1100],
  ["MEAD", 12.5, 57.2, 270, "THE LARGEST CRATER ON VENUS   \u00b7   270 KM ACROSS"],
  ["ATALANTA PLANITIA", 45.6, 165.8, 2050, "P", 800],
  ["LAVINIA PLANITIA", -47.3, 347.5, 2820, "P", 900],
] };
const NAME_UNDER = 1.5;             // a formation is named to a ship no higher than this many times the height the autopilot parks at (on Venus: only under its cloud's top, for over the cloud nothing of its ground is seen)
const NAME_SEEN = 0.25;             // …and only if it is at least this many times as wide as the ship is high: from an orbit, the great ones
const NAME_WIDE = 0.35;             // …and from as far to one side of it as this share of the ship's height: from high up it is seen from there
function placesOf(b, S){
  if (b.places) return b.places;
  const F = window.terrain, own = (lat, lon) => { const d = F.fromLatLon(lat, lon); return [d[0], d[1], -d[2]]; }, km = S.metres / 1000;
  return b.places = (PLACES[S.name] || []).map(([name, lat, lon, wide, say, near, key, stand, face, high, rise]) => {
    const d = own(lat, lon), reach = near || wide / 2;
    return { name, far: reach / km * b.R, line: KINDS[say] ? KINDS[say] + "   \u00b7   " + String(wide).replace(/(\d)(\d{3})$/, "$1,$2") + (LONG.indexOf(say) < 0 ? " KM ACROSS" : " KM LONG") : say, d, at: d.map(v => v * b.R), reach, key,
      stand: stand && own(stand[0], stand[1]), span: stand && stand[2], face: face && own(face[0], face[1]), sun: Math.sin((high || 0) * 0.0174533), rise };
  });
}
// The formation a place is over, if it is low enough (p: from the world's centre, its own axes).
function placeAt(b, S, p){
  const l = Math.hypot(p[0], p[1], p[2]), high = l - b.R;
  if (b.veiled ? !b.veiled(p) : high > NAME_UNDER * S.up) return null;
  let best = null, most = -2;
  for (const q of placesOf(b, S)) {
    if (q.from && (p[0] * q.from[0] + p[1] * q.from[1] + p[2] * q.from[2]) / l > Math.cos(1.5 / b.R)) return q;   // (where a visit to it began: it is named there, though that is a way off it)
    const c = (p[0] * q.d[0] + p[1] * q.d[1] + p[2] * q.d[2]) / l;
    if (c > most && 2 * q.far >= NAME_SEEN * high && Math.acos(Math.min(c, 1)) * b.R < q.far + NAME_WIDE * Math.max(high, 0)) { most = c; best = q; }
  }
  return best;
}
// One a visit can begin at, by its name in the address: where to stand (of the ground as near the place the table
// gives as the table allows, the most nearly level: a ship stood on a slope leans), what to face, and its sun.
function placeOf(b, S, key){
  const q = placesOf(b, S).find(r => r.key === key);
  if (!q) return null;
  if (!q.from) {
    const was = b.solid; b.solid = true;               // (its heights are asked whether or not its ground has yet taken the smooth ball's place)
    const u = q.stand, e = unit3(cross3(u, Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), n = cross3(u, e), R = b.R, at = (x, y) => unit3([u[0] + (e[0] * x + n[0] * y) / R, u[1] + (e[1] * x + n[1] * y) / R, u[2] + (e[2] * x + n[2] * y) / R]), h = d => landAt(b, S, [d[0] * R, d[1] * R, d[2] * R]);
    let least = 1e9; const w = q.span;
    for (let x = -w; x <= w; x += w / 4) for (let y = -w; y <= w; y += w / 4) { const d = at(x, y), h0 = h(d), tilt = Math.hypot(h(at(x + 0.12, y)) - h0, h(at(x, y + 0.12)) - h0, h(at(x - 0.12, y)) - h0, h(at(x, y - 0.12)) - h0) + 0.02 * Math.hypot(x, y); if (tilt < least) { least = tilt; q.from = d; } }
    b.solid = was;
  }
  return { name: q.name, at: q.from, to: q.face, sun: q.sun, rise: q.rise };
}
return { landAt, groundProgram, paintGround, airAt, ventOf, ashAt, paintVents, findVents, fires, flashOf, heat: HEAT, placeAt, placeOf };
};
})();
