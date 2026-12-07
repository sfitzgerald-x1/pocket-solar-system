// The sun — the game's page only. From where it is usually seen — the Earth's sky, the Moon, another planet, the way
// between them — it is the sun as everyone knows it: a plain white disc, too bright to see into, with its glare.
// It is also a star to fly to, and on the way in it turns into one: the disc yellows and reddens as the eye gets
// used to it, its surface comes into sight and is seen to boil, a red corona comes up round it, and then the arches
// of fire that rise off it and fall back, and the flares it throws outward. Going away, the same undone. One thing
// measures all of it — how natural it still is (see TURN) — and every part follows that smoothly, so nothing
// arrives at a distance of its own.
//
// This file only draws. /ship.js says where the sun is and how big, and calls window.sunFx.draw once a frame, in
// its own camera and projection (see project(), below, which is ship.js's). Everything here follows from the
// time it is handed: no clock is read and nothing is random from frame to frame.
//
//   sunFx.init(gl)       compiles, and makes one noise texture (kept on texture unit 3); false if it could not
//                        (then draw does nothing)
//   sunFx.draw(gl, p)    p: { center: [x, y, z]   the sun's centre from the camera, in the world's axes and units
//                             radius              its radius, in the same units
//                             cam                 the camera's axes in the world's — right, up, forward — nine numbers
//                             proj: [x, y, z]     as ship.js's u_proj: clip scale across and up, clip y offset per unit depth
//                             depth: [a, b]       as ship.js's u_depth: clip z = depth * a + b
//                             time                seconds
//                             size: [w, h]        the canvas, in pixels (else the drawing buffer's)
//                             fade                0..1: how much of it to draw at all (1)
//                             glare               how strong the glare is (1)
//                             visible             0..1: how much of the disc no world hides, which the glare follows (1)
//                             exposure            0..1: 1 as from far off, blinding; 0 as from close by, the eye
//                                                 used to it and the surface plain to see (else by how big it looks)
//                             natural             0..1: 1 the plain white sun; 0 the red star with all it throws off
//                                                 (else by how far off it is: see TURN)
//                             part                1: the body alone, which hides and is hidden; 2: its light alone — corona,
//                                                 glare, arches — which lies over whatever was drawn before it, and
//                                                 where it is strong hides it; else both, the body first }
//   sunFx.ring(gl, p)    the ring of light round a world with air, seen from inside its shadow (see RING_VS).
//                        p: { center: [x, y, z]   that world's centre from the camera, as the sun's above
//                             radius, top         its radius, and how high over its surface the lit air reaches
//                             sun: [x, y, z]      the sun's centre from the camera; sunRadius: its radius
//                             strength            0..1: how much of it to draw
//                             cam, proj, depth    as for draw }
//   sunFx.palette        its colours, for whoever lights the worlds by it
//   sunFx.loops(time)    the arches and flares standing at a time: where, how high — should anything want to know
(() => {
"use strict";
const NP = 11, NF = 3;              // arches standing at once, at most; and flares
const RIM = 160;                    // corners of the disc the body is drawn on
const SEGS = 40, RING = 10;         // an arch: pieces along it, and round it
const REACH = 4.0;                  // how far out the corona is drawn, in radii from the centre
const GLARE = 0.62;                 // how far the glare is drawn from the disc's edge, in units of depth (the screen is 1 / focal high)
const SPIN = 2 * Math.PI / 840;     // it turns once in fourteen minutes
const BOIL = 0.24;                  // how fast its surface boils: a cell lasts about a third of this many seconds
const AXIS = [0.2079, 0.9781, 0];   // …about this, leaning a little
// Where it turns from the plain sun into the red star, in radii from its centre: all star within the first, all
// plain sun beyond the second. (330 and 900 of the world's units, for a sun of 110: it begins just inside Mercury's
// orbit, where the sun's gravity takes the ship over and its heat is first felt, and is done by where the hull
// begins to hold that heat. On the autopilot's way in, some twenty-three seconds.)
const TURN = [3.0, 8.2];

const palette = {
  body: [1.00, 0.36, 0.09],         // the disc as a whole, seen from space with the eye used to it
  core: [1.00, 0.80, 0.52],         // the brightest of it: where gas wells up, flares, the disc from far off
  limb: [0.70, 0.10, 0.02],         // its edge
  spot: [0.26, 0.03, 0.00],         // its spots
  corona: [1.00, 0.30, 0.08],       // the halo round it
  glare: [1.00, 0.62, 0.34],        // the glare's bloom; its heart is white
  light: [1.72, 1.10, 0.70],        // suggested: its light on a hull or a world in space (where ship.js has a white sun at 1.65, 1.56, 1.44)
  through: [1.00, 0.46, 0.20],      // suggested: the disc seen through air, high in the sky
  plain: [1.00, 0.98, 0.94],        // the plain sun, from far off: its disc and the heart of its glare
  plainGlow: [1.00, 0.95, 0.86],    // …and the glow round it
};

const HEAD = `uniform vec4 u_proj; uniform vec2 u_depth;
vec4 project(vec3 p){ return vec4(p.x * u_proj.x, p.y * u_proj.y + p.z * u_proj.z, p.z * u_depth.x + u_depth.y, p.z); }
`;
// What the fragment shaders share. Noise is read from a texture of soft blobs, sixteen texels to a blob: a place
// in a flat sheet of them is one lookup, and so is a place in a stack of sheets — each sheet is the same one
// moved over, and the texture's green is its red moved over (and its alpha its blue), so the two sheets a place
// lies between come back together. One lookup, two unlike noises.
const COMMON = `precision highp float;
uniform sampler2D u_n;
uniform vec3 u_c;                   // the sun's centre from the eye, in the camera's axes, in radii
vec2 n3(vec3 x){
  float z = floor(x.z), f = x.z - z; f = f * f * (3.0 - 2.0 * f);
  vec4 t = texture2D(u_n, (x.xy * 16.0 + vec2(37.0, 17.0) * z) / 512.0);
  return mix(t.xz, t.yw, f);
}
// The colour of a thing by how hot it is: dull red, red, orange, yellow, white.
vec3 heat(float t){ t = max(t, 0.0); float t2 = t * t; return vec3(1.62 * t, 0.80 * t2, 0.52 * t2 * t2 * t); }
`;

// ── the body ──
// Drawn on a flat disc: the circle where lines from the eye touch the sphere. Nothing outside the sphere can be
// both behind that disc and in sight, so its depth hides and is hidden as the sphere would be.
const BODY_VS = `attribute vec2 a_p;
uniform vec3 u_o, u_e1, u_e2;
varying vec3 v_ray;
` + HEAD + `void main(){ vec3 p = u_o + u_e1 * a_p.x + u_e2 * a_p.y; v_ray = p; gl_Position = project(p); }`;
const BODY_FS = COMMON + `uniform mat3 u_rot;                 // from the camera's axes to the sun's own, which turn with it
uniform vec3 u_d;                   // how far the swells have run
uniform vec4 u_k;                   // the size of a pixel; exposure; the glare over the disc; how much of it to draw
uniform float u_t;                  // the clock the boiling runs by
uniform float u_nat;                // how much it is still the plain white sun (1 from far off; 0 close by, the star)
uniform vec4 u_hot[${NF}];              // where flares are going off, and how hard
varying vec3 v_ray;
vec2 ux, uy, uz; vec3 wt; float wn;
// One size of the boiling: gas welling up in cells, two noises' worth, laid on the faces of a cube round the sun
// (a flat pattern cannot be wrapped on a ball) and moved on through time, not across the surface — so cells
// swell, crowd, merge, split and die where they stand. Near the cube's edges the faces that meet are mixed.
vec2 boil(float f, float z, vec2 push){
  vec2 n = vec2(0.0);
  if (wt.x > 0.0) n += wt.x * n3(vec3(ux * f + push, z));
  if (wt.y > 0.0) n += wt.y * n3(vec3(uy * f + push, z + 31.0));
  if (wt.z > 0.0) n += wt.z * n3(vec3(uz * f + push, z + 67.0));
  return 0.5 + (n - 0.5) * wn;
}
vec2 flat2(vec2 t){ return t / (1.0 + 0.28 * t * t); }                 // near enough the angle, for a face's map
float top2(vec2 n){ return 0.5 * (n.x + n.y + sqrt((n.x - n.y) * (n.x - n.y) + 0.004)); }   // the greater of two, without the crease
void main(){
  vec3 r = normalize(v_ray);
  float b = dot(r, u_c);
  vec3 P = b * r - u_c;                                   // where the ray passes nearest the centre
  float mu = sqrt(1.0 - min(dot(P, P), 1.0));             // how squarely the surface faces the eye
  vec3 q = u_rot * (P - mu * r);                          // the place on the surface
  float fp = u_k.x * (b - mu) / max(mu, 0.12);            // how much of the surface a pixel covers there
  float t = 0.0, edge = 0.0;
  if (u_nat < 0.999) {                                    // (the plain sun has no surface to work out)

  // The country: where it is active — spots, bright ground, the feet of arches — which stays put on the sun;
  // and the swells, slow and wide, which roll across it and carry everything smaller along with them.
  vec2 act = n3(q * 2.1 + vec3(7.3, 1.9, 4.1));
  vec2 sw = n3(q * 4.6 + u_d + vec3(0.4 * (act.yx - 0.5), 0.0));
  // (pushed no harder than this: much more and the surface folds over on itself, and its cells are drawn out into combs)
  vec3 w = q + 0.042 * vec3(sw.x - 0.5, sw.y - 0.5, sw.y - sw.x) + 0.03 * vec3(act.y - 0.5, act.x - act.y, 0.5 - act.x);
  vec3 a = max(abs(w), 1e-3), sg = sign(w);
  ux = flat2(w.yz / a.x) + sg.x * vec2(0.31, 0.17);
  uy = flat2(w.zx / a.y) + sg.y * vec2(0.43, 0.29) + 0.5;
  uz = flat2(w.xy / a.z) + sg.z * vec2(0.11, 0.37) + 0.25;
  wt = max(a / max(a.x, max(a.y, a.z)) - 0.86, 0.0); wt /= wt.x + wt.y + wt.z;
  wn = inversesqrt(dot(wt, wt));
  // The boiling, at every size the eye can tell apart from here: the rungs of one ladder (cells 9, 27, 81… to
  // the radian) whatever the distance, each fading in as the ship nears and its cells grow big enough to see,
  // each pushed about by the one above it. So the surface is never smooth, never a shimmer, never still.
  float e = -log2(fp * 90.0) * 0.63093, k0 = floor(e), fr = e - k0, f = 9.0 * exp2(1.58496 * k0), odd = mod(k0, 2.0);
  float w0 = fr * step(0.0, k0), w1 = step(1.0, k0), w2 = (1.0 - fr) * step(2.0, k0);
  vec2 n2 = w2 > 0.0 ? boil(f / 9.0, u_t * (1.0 + 0.5 * odd) + 13.7 * k0 - 27.4, vec2(0.0)) : vec2(0.5);
  vec2 n1 = w1 > 0.0 ? boil(f / 3.0, u_t * (1.5 - 0.5 * odd) + 13.7 * k0 - 13.7, 0.6 * w2 * (n2 - 0.5)) : vec2(0.5);
  vec2 n0 = w0 > 0.0 ? boil(f, u_t * (1.0 + 0.5 * odd) + 13.7 * k0, 0.6 * (n1 - 0.5)) : vec2(0.5);
  float c2 = top2(n2), c1 = top2(n1), c0 = top2(n0);
  // where gas wells up it is hot, and where it sinks back between the cells, cool
  float lanes = (1.0 - 0.50 * w2 * smoothstep(0.64, 0.42, c2)) * (1.0 - mix(0.30, 0.50, fr) * w1 * smoothstep(0.64, 0.42, c1)) * (1.0 - 0.30 * w0 * smoothstep(0.64, 0.42, c0));
  float wells = 0.22 * w2 * smoothstep(0.60, 0.92, c2) + mix(0.10, 0.22, fr) * w1 * smoothstep(0.60, 0.92, c1) + 0.10 * w0 * smoothstep(0.60, 0.92, c0);

  // Spots: dark, in active country, in two belts either side of its equator; ragged, the cells eating at their edges.
  float belt = 1.0 - smoothstep(0.10, 0.34, abs(abs(q.y) - 0.36));
  float s = n3(w * 6.3 + vec3(5.9, 3.4, 8.8)).x + 0.55 * (act.x - 0.5) + 0.10 * (sw.y - 0.5) + 0.14 * (c1 - 0.6) * w1 + 0.09 * (c0 - 0.6) * w0 + 0.08 * (belt - 1.0);
  float ring = smoothstep(0.72, 0.80, s), dark = smoothstep(0.81, 0.90, s), bright = smoothstep(0.50, 0.70, act.x) * (1.0 - ring);
  t = (0.70 + 0.20 * (act.y - 0.5) + 0.40 * (sw.x - 0.5) + 0.10 * bright) * mix(lanes, 0.9, max(0.4 * dark, 0.5 * u_k.y)) + wells * (1.0 + 0.6 * bright) * (1.0 - 0.7 * dark);
  t *= 1.0 - (0.22 * ring + 0.40 * dark) * (1.0 - 0.6 * u_k.y);
  // Flares going off.
  for (int i = 0; i < ${NF}; i++) if (u_hot[i].w > 0.0) t += u_hot[i].w * exp(-90.0 * (1.0 - dot(q, u_hot[i].xyz)));
  // Toward its edge it is seen through more and cooler gas: darker and redder; at the very edge, the glow of the
  // gas above it, which flickers.
  t *= mix(0.58 + 0.42 * pow(mu, 0.6), 1.0, 0.7 * u_k.y);
  t *= 1.0 + 0.07 * u_k.y;                                // from far off it is too bright to see into
  edge = (0.34 + 0.34 * c1) * pow(1.0 - mu, 5.0);
  }
  // The plain sun: so bright that all of it is white, but for a little warmth toward its edge — more of it, to
  // gold at the very edge, as the disc grows large and its glare lets it be seen as a ball. Between the two it is
  // the same surface at a brightness between — white, then yellow, gold, orange — as the eye gets used to it.
  vec3 over = vec3(0.24, 0.07, 0.01) + vec3(0.36, 0.12, 0.02) * mu * mu;                        // the glare, which is in the eye, lies over it too
  if (u_nat > 0.0) { t = mix(t, 1.18 - (0.15 + 0.22 * (1.0 - u_k.y)) * (1.0 - sqrt(mu)), u_nat); over = mix(over, vec3(0.30, 0.28, 0.24), u_nat); }
  vec3 col = heat(t) + (1.0 - u_nat) * (1.0 - u_nat) * heat(edge);
  col += u_k.z * over;
  gl_FragColor = vec4(col, u_k.w);
}`;

// ── the corona and the glare ──
// One sheet over all it reaches, behind the body. The corona is thin: what a ray shows of it is, near enough,
// what there is where the ray passes nearest the sun — so each ray is given that one place, on the sun's own
// axes, and the streamers stand still on the sun as the camera goes round them.
const HALO_VS = `attribute vec2 a_p;
uniform vec4 u_box; uniform vec4 u_lens;
varying vec3 v_ray;
void main(){ vec2 n = u_box.xy + a_p * u_box.zw; v_ray = vec3(n.x * u_lens.x, (n.y - u_lens.z) * u_lens.y, 1.0); gl_Position = vec4(n, u_lens.w, 1.0); }`;
const HALO_FS = COMMON + `uniform mat3 u_rot;
uniform vec3 u_d[5];
uniform vec4 u_k;                   // corona strength; glare strength; the disc's radius on the screen; time, for the glare's shimmer
uniform vec3 u_s;                   // where the sun's centre is on the screen (x, y over depth), and whether it is in front at all
uniform float u_dim;                // how nearly all of the disc a world hides (0 till the last of it is going; 1 in a total eclipse)
uniform vec2 u_nat;                 // how much it is still the plain white sun; and how much of it to draw at all
varying vec3 v_ray;
void main(){
  vec3 r = normalize(v_ray);
  float b = dot(r, u_c), tb = max(b, 0.0);
  vec3 P = tb * r - u_c;
  float past = length(P), h = max(past, 1.0), x = h - 1.0;        // (past: how far from its centre the sight line passes, in its radii)
  vec3 col = vec3(0.0);
  float veil = 0.0, wash = 0.0;         // how bright the corona is here, and the glare: by these the light hides what it lies over (see the end)
  if (x < ${(REACH - 1).toFixed(1)} && u_k.x + u_dim > 0.0) {       // (the plain sun shows no corona, till a world hides its disc)
    vec3 u = u_rot * (P / h);
    // streamers: by direction alone, so they stand out from it like spokes — over its active country, where the
    // arches are, each narrowing to a point as it goes, and swelling and failing as the minutes pass
    float act = n3(u * 2.1 + vec3(7.3, 1.9, 4.1)).x;
    float ray = smoothstep(0.50 + 0.09 * x, 0.80 + 0.04 * x, act);
    float fine = 0.0, flow = 1.0;
    if (x < 1.3) { vec2 fi = n3(u * 12.0 + u_d[1]); fine = (fi.x * fi.y * 4.0 - 0.6) * exp(-x * 2.5); }    // finer rays, close in
    if (ray > 0.0) { ray *= 0.45 + 1.1 * n3(u * 3.3 + u_d[0]).x; flow = 0.75 + 0.5 * n3(u * (6.0 + 1.6 * x) + u_d[2]).x; }   // gas streaming out along them
    float glow = 0.46 * exp(-x * 15.0) + 0.16 * exp(-x * 5.5) * (1.0 + fine) + 0.62 * ray * (flow + 0.6 * fine) * exp(-x * mix(3.2, 1.25, min(ray, 1.0)));
    if (x < 0.22) {
      // the fringe: flames standing off the edge all the way round, taller over active country, and spicules among
      // them — each two noises sliding opposite ways over one another, so they flicker where they stand
      vec2 fa = n3(u * 19.0 + u_d[3]), fb = n3(u * 19.0 - u_d[3] + 9.0), sa = n3(u * 53.0 + u_d[4]), sb = n3(u * 53.0 - u_d[4] + 5.0);
      float flame = fa.x * fb.y, spic = sa.x * sb.y;
      float top = 0.010 + (0.22 + 0.30 * act) * flame * flame * 4.0 * (0.15 + flame) + 0.50 * spic * spic * spic;
      glow += 0.42 * smoothstep(top, 0.2 * top, x) * (0.65 + 1.4 * flame);
    }
    // In a total eclipse, with the disc and its glare gone, the faint outer corona is seen: a pale light all round, a radius and more out, brighter along the streamers.
    // (Round the plain sun that corona is what it is from the Earth's ground in an eclipse: pearl white, brightest against the dark disc.)
    float pale = 0.0;
    if (u_dim > 0.0) { float oc = 0.45 + 0.8 * n3(u * 4.3 + u_d[0]).x + 0.9 * ray; pale = u_nat.x * u_dim * (0.75 * exp(-x * 2.4) + 0.42 * exp(-x * 0.85) * oc); glow += (1.0 - u_nat.x) * u_dim * 0.34 * exp(-x * 0.85) * oc; }
    float edge = smoothstep(${(REACH - 1).toFixed(1)}, 1.2, x), side = smoothstep(-0.25, 0.40, b / h) * (0.55 + 0.45 * smoothstep(0.0, 1.5, b));   // looking away from it there is less of it to look through
    glow *= edge;
    glow *= side;
    col = heat(0.72 * glow * u_k.x);
    if (u_nat.x > 0.0) col += vec3(0.95, 0.93, 0.90) * (pale * edge * side * u_nat.y);
    veil = max(col.r, max(col.g, col.b));
  }
  if (u_s.z > 0.0 && u_k.y > 0.0) {
    vec2 o = r.xy / r.z - u_s.xy;                                     // across the screen from the middle of the disc
    float off = length(o), a = max(off - u_k.z, 0.0), win = max(1.0 - a / ${GLARE.toFixed(2)}, 0.0);
    if (win > 0.0) {
      vec2 d = o / max(off, 1e-5), d1 = vec2(0.9004 * d.x - 0.4350 * d.y, 0.4350 * d.x + 0.9004 * d.y);
      // spikes, as a lens throws them: one long and level, two shorter crossed, six short
      float lvl = exp(-110.0 * d.y * d.y - off * 3.2) * (off / (off + 0.004)), crs = exp(-180.0 * d1.x * d1.x * d1.y * d1.y - off * 9.0);
      float gn = exp(-a * 8.0), gw = exp(-a * 2.6), heart = exp(-a * 26.0);
      vec3 lit = vec3(0.0);
      if (u_nat.x < 1.0) {                                              // the star's
        float spikes = lvl
                     + 0.55 * crs
                     + 0.35 * exp(-160.0 * (1.0 - abs(d.y * (3.0 - 4.0 * d.y * d.y))) - off * 14.0);
        float rays = 0.5 + 0.5 * sin(9.0 * d.x * d.y + 5.0 * d.y + 2.0 * sin(4.0 * d.x + u_k.w * 0.7) + u_k.w * 0.31);
        float bloom = 0.50 * gn * (0.7 + 0.3 * rays) + 0.14 * gw;
        lit = vec3(1.0, 0.80, 0.56) * heart + vec3(1.0, 0.42, 0.16) * bloom + vec3(1.0, 0.62, 0.36) * 1.25 * spikes;
      }
      // The plain sun's glare is the same light with no red in it: white, steady, closer about the disc, its spikes
      // fewer, finer and shorter. It warms early in the turn, before the disc has much colour.
      if (u_nat.x > 0.0) lit = mix(lit, vec3(1.0, 0.98, 0.94) * 1.3 * heart * heart + vec3(1.0, 0.95, 0.86) * (0.36 * gn + 0.05 * gw) + vec3(1.0, 0.96, 0.90) * (0.9 * lvl * lvl + 0.45 * crs * crs), u_nat.x * u_nat.x);
      lit *= u_k.y * win * win;
      col += lit;
      wash = max(lit.r, max(lit.g, lit.b));
    }
  }
  // This light is laid over what stands beyond the sun, and where there is much of it, it hides that too: a planet
  // seen past the sun's edge is lost in the light there and comes out of it as the light thins, as it would to the
  // eye. The corona is a veil, and hides by its own brightness, from quite little of it; the glare hides only where
  // it is near to white, so that a bright planet in its skirts is washed and never dulled. Where there is little of
  // either the light only adds, and a faint streamer does not dim a world far out in it; and over the sun's own
  // disc it only adds, as light over light.
  gl_FragColor = vec4(col, max(smoothstep(0.05, 0.35, veil), smoothstep(0.25, 0.70, wash)) * step(1.0, past));
}`;

// ── arches and flares ──
// Each is a tube bent into an arch, standing on the surface: real shapes in space, so they pass in front of the
// disc and behind its edge as they should, and a ship can fly under one. A tube is lit most where it is seen
// square on and not at all at its edges, so it reads as a rope of glowing gas, and threads run along it. Each
// is drawn three times over: the rope; a wider, fainter sleeve of glow round it; and, under an arch that stands,
// a curtain of gas hanging from it and raining back to the surface.
const LOOP_VS = `attribute vec2 a_p;                // along it, 0..1; and round it (or, for the curtain, up it), 0..1
uniform mat3 u_fr;                  // its own axes in the camera's: along its feet, across them, and up
uniform vec3 u_c;
uniform vec4 u_sh;                  // half the angle between its feet; its height; its thickness; how far it leans
uniform vec2 u_sh2;                 // how much fatter its top is than its feet; which of the three this is
varying vec3 v_pos, v_n; varying vec2 v_sp;
` + HEAD + `vec3 arch(float s){
  float a = (2.0 * s - 1.0) * u_sh.x, up = u_sh.y * pow(max(1.0 - (2.0 * s - 1.0) * (2.0 * s - 1.0), 0.0), 0.62);
  return (u_fr[2] * cos(a) + u_fr[0] * sin(a)) * (0.985 + up) + u_fr[1] * (u_sh.w * up);
}
void main(){
  float s = a_p.x, ph = a_p.y * 6.2831853;
  vec3 at = arch(s), along = normalize(arch(min(s + 0.012, 1.0)) - arch(max(s - 0.012, 0.0)));
  vec3 b1 = normalize(u_fr[1] - along * dot(u_fr[1], along)), b2 = cross(along, b1);
  v_sp = a_p;
  if (u_sh2.y > 1.5) { v_n = b1; v_pos = u_c + mix(normalize(at) * 0.992, at, a_p.y); }
  else {
    float wide = u_sh.z * (1.0 + u_sh2.x * pow(sin(3.14159 * s), 3.0)) * (1.0 + 2.6 * u_sh2.y);
    // where the arch bends tighter than the tube is thick the tube is drawn in, or it would fold through itself
    float sc = clamp(s, 0.03, 0.97);
    vec3 q0 = arch(sc - 0.03), q2 = arch(sc + 0.03), bend = q0 + q2 - 2.0 * arch(sc);
    wide = min(wide, 0.6 * 0.25 * dot(q2 - q0, q2 - q0) / max(length(bend), 1e-6));
    v_n = b1 * cos(ph) + b2 * sin(ph) * 0.6;
    v_pos = u_c + at + (b1 * cos(ph) * 0.6 + b2 * sin(ph)) * wide;            // flattened: a ribbon more than a pipe
  }
  gl_Position = project(v_pos);
}`;
const LOOP_FS = COMMON + `uniform vec4 u_look;               // brightness; how far its gas has run along it; which arch it is; how much of its legs are left
uniform vec3 u_len;                 // its length and its height, in radii; which of the three this is
varying vec3 v_pos, v_n; varying vec2 v_sp;
void main(){
  float dist = length(v_pos), nv = abs(dot(normalize(v_n), v_pos / dist));
  float top = sin(3.14159 * v_sp.x), along = v_sp.x * u_len.x, i;
  if (u_len.z > 1.5) {
    float v = v_sp.y, tall = v * u_len.y * (0.3 + 0.7 * top);
    vec2 kn = n3(vec3(along * 7.0, tall * 4.0 + u_look.y * 0.25, u_look.z + 9.0));    // where it is thick and thin
    vec2 th = n3(vec3(along * 34.0 + 1.5 * kn.y, tall * 7.0 + u_look.y * 0.5, u_look.z + 2.0 * kn.x));   // threads of it, falling
    i = (0.10 + 1.5 * smoothstep(0.30, 0.85, th.x) * th.y) * smoothstep(0.10, 0.80, kn.x + 0.35 * v)
      * (0.20 + 0.80 * v * v) * smoothstep(0.0, 0.12, v) * smoothstep(0.03, 0.30, top) * (0.55 + 0.45 * nv);
  } else {
    float ph = v_sp.y * 6.2831853;
    vec2 th = n3(vec3(cos(ph) * 1.6, sin(ph) * 1.6, along * 9.0 - u_look.y) + u_look.z);
    vec2 kn = n3(vec3(cos(ph) * 0.7, sin(ph) * 0.7, along * 26.0 + u_look.y * 2.0) + u_look.z * 1.7);
    i = u_len.z > 0.5 ? 0.30 * nv * nv * nv * (0.5 + th.x)
                      : nv * nv * (0.22 + 2.6 * th.x * th.y + 0.9 * kn.x * th.y);
    i *= mix(1.0, 0.55, top);                                           // brightest at its feet
  }
  i *= smoothstep(1.0 - u_look.w - 0.25, 1.0 - u_look.w + 0.05, top);   // a flare's legs go as it leaves
  i *= smoothstep(-0.004, 0.012, length(v_pos - u_c) - 1.0);            // it sinks into the surface, not through it
  i *= smoothstep(0.0, 0.03, dist);                                     // …and is not a wall when flown through
  gl_FragColor = vec4(heat(0.86 * i * u_look.x), 1.0);
}`;

// A world with air that stands before the sun, seen from inside its shadow: its air bends the sunlight round its
// edge to the eye, and the dark disc wears a thin ring of red-orange light — every sunrise and sunset that world
// is having, seen at once — brightest where the sun is nearest behind the edge. (It is this light that reddens
// the Moon in an eclipse.) A band of triangles standing on the circle where lines from the eye touch the world.
const RING_VS = `attribute vec2 a_p;                // how far round the edge, 0..1; and 0 at the ring's foot, 1 at its top
uniform vec3 u_o0, u_o1, u_e1, u_e2;                // the circles where lines from the eye touch the world, and the top of its lit air: their middles; and two axes across them
uniform vec2 u_rim;                                 // …and their radii
uniform vec4 u_sun;                                 // toward the sun's centre, in the camera's axes; and how big it looks, radians
varying vec2 v_k;
` + HEAD + `void main(){
  float a = a_p.x * 6.2831853;
  vec3 p = mix(u_o0, u_o1, a_p.y) + (u_e1 * cos(a) + u_e2 * sin(a)) * mix(u_rim.x, u_rim.y, a_p.y);
  float behind = max(acos(clamp(dot(normalize(p), u_sun.xyz), -1.0, 1.0)) - u_sun.w, 0.0);   // how far behind the edge, here, the nearest of the sun is
  v_k = vec2(a_p.y, exp(-behind / 0.30));
  gl_Position = project(p);
}`;
const RING_FS = `precision mediump float;
varying vec2 v_k; uniform float u_gain;
void main(){
  float line = smoothstep(0.0, 0.10, v_k.x) * exp(-v_k.x * 5.0) * (1.0 - smoothstep(0.6, 1.0, v_k.x));   // a bright line low in the air, thinning upward
  gl_FragColor = vec4(mix(vec3(1.0, 0.30, 0.07), vec3(1.0, 0.62, 0.28), v_k.y) * (3.2 * line * v_k.y * u_gain), 1.0);
}`;

let ready = false, bodyP, haloP, bodyS, haloS, loopP, ringP, discBuf, quadBuf, ringBuf, loopBuf, loopIdx, loopCount, noiseTex;

function program(gl, vs, fs){
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error("sun shader:", gl.getShaderInfoLog(s)); return null; }
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, "a_p");
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error("sun link:", gl.getProgramInfoLog(p)); return null; }
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name.replace(/^u_/, "")] = gl.getUniformLocation(p, name); }
  return { p, u };
}

// The two fields of noise, 512 square, each wrapping: white noise with everything much finer and much coarser
// than a blob sixteen across taken out of it (blurred a little, less the same blurred a lot), so no grid shows.
let noise = null;
function fields(){
  if (noise) return noise;
  noise = [];
  let seed = 0x5eed5;
  const N = 512, a = new Float32Array(N * N), b = new Float32Array(N * N), t = new Float32Array(N * N);
  // a box blur, along rows then columns, three times over: near enough a round one
  const blur = (v, half) => {
    for (let pass = 0; pass < 3; pass++) for (let dir = 0; dir < 2; dir++) {
      const step = dir ? N : 1, line = dir ? 1 : N, k = 1 / (2 * half + 1);
      for (let l = 0; l < N; l++) {
        const o = l * line; let sum = 0;
        for (let i = -half; i <= half; i++) sum += v[o + ((i & 511) * step)];
        for (let i = 0; i < N; i++) { t[o + i * step] = sum * k; sum += v[o + (((i + half + 1) & 511) * step)] - v[o + (((i - half) & 511) * step)]; }
      }
      v.set(t);
    }
  };
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < N * N; i++) { seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0; a[i] = ((seed ^ (seed >>> 13)) >>> 0) / 4294967296; }
    b.set(a); blur(a, 2); blur(b, 5);
    let sq = 0;
    for (let i = 0; i < N * N; i++) { a[i] -= b[i]; sq += a[i] * a[i]; }
    const gain = 0.21 / Math.sqrt(sq / (N * N)), out = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) out[i] = Math.max(0, Math.min(255, Math.round(255 * (0.5 + a[i] * gain))));
    noise.push(out);
  }
  return noise;
}
// The first of them at a place in space, as the shaders' n3 gives it.
function noiseAt(x, y, z){
  const f = fields()[0], zi = Math.floor(z), zf = z - zi, s = zf * zf * (3 - 2 * zf);
  const sheet = k => {
    const u = x * 16 + 37 * k - 0.5, v = y * 16 + 17 * k - 0.5, ui = Math.floor(u), vi = Math.floor(v), uf = u - ui, vf = v - vi;
    const at = (i, j) => f[((vi + j) & 511) * 512 + ((ui + i) & 511)];
    return ((at(0, 0) * (1 - uf) + at(1, 0) * uf) * (1 - vf) + (at(0, 1) * (1 - uf) + at(1, 1) * uf) * vf) / 255;
  };
  return sheet(zi) * (1 - s) + sheet(zi + 1) * s;
}

function init(gl){
  if (ready) return true;
  bodyP = program(gl, BODY_VS, BODY_FS); haloP = program(gl, HALO_VS, HALO_FS); loopP = program(gl, LOOP_VS, LOOP_FS);
  if (!bodyP || !haloP || !loopP) return false;
  // Close by it is the star alone, and is drawn by the same two shaders with the plain sun taken out of them as they
  // are compiled (how natural it is, there, is a constant nought, and all that hangs on it falls away): so that
  // close in, where it fills the view, it costs what it did before there was a plain sun.
  bodyS = program(gl, BODY_VS, BODY_FS.replace("uniform float u_nat;", "const float u_nat = 0.0;")) || bodyP;
  haloS = program(gl, HALO_VS, HALO_FS.replace("uniform vec2 u_nat;", "const vec2 u_nat = vec2(0.0, 1.0);")) || haloP;
  ringP = program(gl, RING_VS, RING_FS);               // (the sun does not wait on the ring: without it, no ring is drawn)
  const band = new Float32Array((RIM + 1) * 4);
  for (let i = 0; i <= RIM; i++) { band[i * 4] = band[i * 4 + 2] = i / RIM; band[i * 4 + 3] = 1; }
  ringBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ringBuf); gl.bufferData(gl.ARRAY_BUFFER, band, gl.STATIC_DRAW);
  // the disc: a fan, its rim just outside the circle so the corners do not cut it
  const disc = new Float32Array((RIM + 2) * 2), out = 1 / Math.cos(Math.PI / RIM);
  for (let i = 0; i <= RIM; i++) { const a = i / RIM * 2 * Math.PI; disc[i * 2 + 2] = Math.cos(a) * out; disc[i * 2 + 3] = Math.sin(a) * out; }
  discBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, discBuf); gl.bufferData(gl.ARRAY_BUFFER, disc, gl.STATIC_DRAW);
  quadBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  // an arch: a sheet of points, along and round, that the vertex shader bends into the tube
  const pts = new Float32Array((SEGS + 1) * (RING + 1) * 2), idx = new Uint16Array(SEGS * RING * 6);
  for (let i = 0, n = 0; i <= SEGS; i++) for (let j = 0; j <= RING; j++) { pts[n++] = i / SEGS; pts[n++] = j / RING; }
  for (let i = 0, n = 0; i < SEGS; i++) for (let j = 0; j < RING; j++) {
    const a = i * (RING + 1) + j, b = a + RING + 1;
    idx[n++] = a; idx[n++] = b; idx[n++] = a + 1; idx[n++] = a + 1; idx[n++] = b; idx[n++] = b + 1;
  }
  loopCount = idx.length;
  const boundIdx = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
  loopBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, loopBuf); gl.bufferData(gl.ARRAY_BUFFER, pts, gl.STATIC_DRAW);
  loopIdx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, loopIdx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, boundIdx);
  // the noise: two fields, each stored twice, the second copy moved over by (37, 17)
  const fld = fields(), px = new Uint8Array(512 * 512 * 4);
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    const at = (y * 512 + x) * 4, here = y * 512 + x, over = ((y + 17) & 511) * 512 + ((x + 37) & 511);
    px[at] = fld[0][here]; px[at + 1] = fld[0][over]; px[at + 2] = fld[1][here]; px[at + 3] = fld[1][over];
  }
  noiseTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, noiseTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.activeTexture(gl.TEXTURE0);
  return ready = true;
}

// ── what is standing on it, and when ──
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function hash(a, b, c){
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b) ^ Math.imul(c + 13, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
// Each of a fixed number of places holds one arch after another: it rises somewhere on the sun, stands a while
// with its gas running along it, sinks back, and after a rest the next rises somewhere else. A flare is the same
// thing let go: it leaves fast, swells, and fades as it goes. All of it is a matter of the time alone.
// Each: the direction of its middle, and of its feet, on the sun's own axes; and its shape, in radii.
function loops(time){
  const live = [];
  for (let i = 0; i < NP + NF; i++) {
    const flare = i >= NP, T = flare ? 23 + 24 * hash(i, 0, 1) : 30 + 26 * hash(i, 0, 1);
    const x = time / T + hash(i, 0, 2), k = Math.floor(x), f = x - k, R = j => hash(i, k, j);
    // it stands where the sun is most active, of a handful of places it might have: the same country the body's
    // shader paints bright and spotted, and the corona's hangs its streamers over
    let lon = 0, lat = 0, most = -1;
    for (let n = 0; n < 6; n++) {
      const lo = 2 * Math.PI * R(20 + n * 3), la = (R(21 + n * 3) < 0.5 ? -1 : 1) * (0.10 + 0.72 * R(22 + n * 3)), c = Math.cos(la);
      const act = noiseAt(c * Math.cos(lo) * 2.1 + 7.3, Math.sin(la) * 2.1 + 1.9, c * Math.sin(lo) * 2.1 + 4.1);
      if (act > most) { most = act; lon = lo; lat = la; }
    }
    const cl = Math.cos(lat);
    const up = [cl * Math.cos(lon), Math.sin(lat), cl * Math.sin(lon)], east = [-Math.sin(lon), 0, Math.cos(lon)];
    const north = [-Math.sin(lat) * Math.cos(lon), cl, -Math.sin(lat) * Math.sin(lon)];
    const tw = (R(4) - 0.5) * 1.9, ct = Math.cos(tw), stw = Math.sin(tw);
    const feet = [0, 1, 2].map(n => east[n] * ct + north[n] * stw), across = [0, 1, 2].map(n => north[n] * ct - east[n] * stw);
    let o;
    if (flare) {
      const p = f * T / (5.5 + 3 * R(5));                                     // it is over in a few seconds
      if (p >= 1) continue;
      const out = 1 - (1 - p) * (1 - p);
      o = { flare, half: (0.04 + 0.04 * R(6)) * (1 + 0.9 * out), height: (0.45 + 0.75 * R(7)) * out + 0.02, thick: (0.016 + 0.012 * R(8)) * (1 + 2.2 * out), lean: (R(9) - 0.5) * 0.5,
            top: 1.8, bright: 1.9 * Math.pow(1 - p, 1.5) * sstep(0, 0.04, p), legs: 1 - 0.6 * sstep(0.25, 0.95, p), flash: Math.exp(-p * 7) * sstep(0, 0.03, p), run: time * 1.9 };
    } else {
      const p = f / 0.84;                                                     // then it rests
      if (p >= 1) continue;
      const stand = sstep(0, 0.24, p) * (1 - sstep(0.72, 1, p));
      o = { flare, half: 0.05 + 0.14 * R(6), height: (0.06 + 0.34 * R(7) * R(7)) * (0.04 + 0.96 * stand) * (1 + 0.05 * Math.sin(time * 0.7 + i)), thick: (0.014 + 0.020 * R(8)) * (0.5 + 0.5 * stand),
            lean: (R(9) - 0.5) * 0.9, top: 0.5, bright: sstep(0, 0.07, p) * (1 - sstep(0.88, 1, p)), legs: 1, flash: 0, run: time * (0.45 + 0.5 * R(10)) * (R(11) < 0.5 ? -1 : 1) };
    }
    o.up = up; o.feet = feet; o.across = across; o.id = i + 3.7 * (k % 64);
    live.push(o);
  }
  return live;
}

// Times are wrapped where the patterns they move come round, so nothing loses its footing as the hours add up.
const wrap = x => x - 512 * Math.floor(x / 512);
const drift = (t, a, b, c) => [wrap(t * a), wrap(t * b), wrap(t * c)];
const m3 = new Float32Array(9), fr3 = new Float32Array(9), d9 = new Float32Array(9), d15 = new Float32Array(15), hot = new Float32Array(NF * 4);

let liveAt = NaN, liveKept = [];
function draw(gl, o){
  if (!ready) return;
  const fade = o.fade === undefined ? 1 : Math.max(0, Math.min(1, o.fade));
  if (fade <= 0.002) return;
  const R = o.radius, V = o.cam, C = o.center, time = o.time || 0, proj = o.proj, depth = o.depth;
  // the centre in the camera's axes, in radii; never nearer than the surface
  let c = [(V[0] * C[0] + V[1] * C[1] + V[2] * C[2]) / R, (V[3] * C[0] + V[4] * C[1] + V[5] * C[2]) / R, (V[6] * C[0] + V[7] * C[1] + V[8] * C[2]) / R];
  let far = Math.hypot(c[0], c[1], c[2]);
  if (far < 1.002) { const k = 1.002 / Math.max(far, 1e-6); c = far > 1e-6 ? [c[0] * k, c[1] * k, c[2] * k] : [0, 0, 1.002]; far = 1.002; }
  const H = o.size ? o.size[1] : gl.drawingBufferHeight, px = 2 / (proj[1] * H);     // the size of a pixel, per unit of depth
  const big = proj[1] / Math.sqrt(far * far - 1);                                    // how big it looks: its radius, in half-screens
  const expo = o.exposure === undefined ? 1 - sstep(0.07, 0.90, big) : Math.max(0, Math.min(1, o.exposure));
  // how much it is still the plain sun; and, of the star, how much of its corona and of its arches is there yet (the arches come last)
  const nat = o.natural !== undefined ? Math.max(0, Math.min(1, o.natural)) : sstep(TURN[0], TURN[1], far);
  const star = (1 - nat) * (1 - nat), arch = 1 - sstep(0.10, 0.60, nat);
  // which way is out of sight: all of it, when even the glare's edge is off the screen
  const reach = Math.max(REACH, far * Math.sin(Math.min(1.5, Math.asin(1 / far) + Math.atan(GLARE))));
  let box = [0, 0, 1, 1];
  if (c[2] > reach * 1.02) {
    const zz = c[2] * c[2] - reach * reach, ex = reach * Math.sqrt(c[0] * c[0] + zz) / zz, ey = reach * Math.sqrt(c[1] * c[1] + zz) / zz;
    const x0 = Math.max(-1, (c[0] * c[2] / zz - ex) * proj[0]), x1 = Math.min(1, (c[0] * c[2] / zz + ex) * proj[0]);
    const y0 = Math.max(-1, (c[1] * c[2] / zz - ey) * proj[1] + proj[2]), y1 = Math.min(1, (c[1] * c[2] / zz + ey) * proj[1] + proj[2]);
    if (x0 >= x1 || y0 >= y1) return;
    box = [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2];
  } else if (c[2] < -reach) return;

  // the sun's own axes, turning; and the way from the camera's to them
  const a = time * SPIN, ca = Math.cos(a), sa = Math.sin(a), X0 = [AXIS[1], -AXIS[0], 0], Z0 = [0, 0, 1];
  const S = [[X0[0] * ca + Z0[0] * sa, X0[1] * ca + Z0[1] * sa, X0[2] * ca + Z0[2] * sa], AXIS, [Z0[0] * ca - X0[0] * sa, Z0[1] * ca - X0[1] * sa, Z0[2] * ca - X0[2] * sa]];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) m3[j * 3 + i] = S[i][0] * V[j * 3] + S[i][1] * V[j * 3 + 1] + S[i][2] * V[j * 3 + 2];
  const toCam = v => [m3[0] * v[0] + m3[1] * v[1] + m3[2] * v[2], m3[3] * v[0] + m3[4] * v[1] + m3[5] * v[2], m3[6] * v[0] + m3[7] * v[1] + m3[8] * v[2]];

  const live = arch <= 0.003 ? [] : time === liveAt ? liveKept : (liveAt = time, liveKept = loops(time));   // (worked out once for a time: the body and the light are drawn by two calls in a frame)
  let flash = 0, n = 0;
  hot.fill(0);
  for (const l of live) if (l.flare && n < NF) {
    hot.set([l.up[0], l.up[1], l.up[2], 1.1 * l.flash * arch], n++ * 4);
    const u = toCam(l.up); flash += l.flash * sstep(-0.2, 0.3, -(u[0] * c[0] + u[1] * c[1] + u[2] * c[2]) / far);      // those on the side it shows the camera
  }
  const glare = (o.glare === undefined ? 1 : o.glare) * (o.visible === undefined ? 1 : o.visible) * fade * (0.10 + 0.90 * expo + nat * (0.05 + 0.85 * (1 - sstep(0.10, 0.45, big)) - 0.90 * expo)) * (1 + 0.22 * Math.min(flash, 1.5) * arch)
              * (1 + (1 - nat) * (0.08 * Math.sin(time * 0.83) + 0.04 * Math.sin(time * 2.1 + 1.3)));     // the star's is never quite steady; the plain sun's is

  const wasBlend = gl.isEnabled(gl.BLEND), wasDepth = gl.isEnabled(gl.DEPTH_TEST);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, noiseTex); gl.activeTexture(gl.TEXTURE0);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  gl.enableVertexAttribArray(0);

  // the body
  let P = nat > 0 ? bodyP : bodyS;
  gl.useProgram(P.p);
  gl.uniform4f(P.u.proj, proj[0], proj[1], proj[2], 1); gl.uniform2f(P.u.depth, depth[0], depth[1]);
  gl.uniform1i(P.u.n, 3);
  gl.uniform3f(P.u.c, c[0], c[1], c[2]);
  gl.uniformMatrix3fv(P.u.rot, false, m3);
  d9.set(drift(time, 0.034, 0.013, -0.021), 0);
  gl.uniform3f(P.u.d, d9[0], d9[1], d9[2]);
  gl.uniform1f(P.u.t, time * BOIL - 512 * Math.floor(time * BOIL / 512));
  gl.uniform4f(P.u.k, px, expo, glare, fade);
  if (P.u.nat) gl.uniform1f(P.u.nat, nat);
  gl.uniform4fv(P.u["hot[0]"], hot);
  {
    // the circle where lines from the eye touch it: its middle, and two axes across it
    const k = 1 / (far * far), rim = Math.sqrt(1 - k) * R, ax = Math.abs(c[1]) < 0.9 * far ? [0, 1, 0] : [1, 0, 0];
    let e1 = [ax[1] * c[2] - ax[2] * c[1], ax[2] * c[0] - ax[0] * c[2], ax[0] * c[1] - ax[1] * c[0]];
    const l1 = Math.hypot(e1[0], e1[1], e1[2]); e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
    const e2 = [(c[1] * e1[2] - c[2] * e1[1]) / far, (c[2] * e1[0] - c[0] * e1[2]) / far, (c[0] * e1[1] - c[1] * e1[0]) / far];
    gl.uniform3f(P.u.o, c[0] * (1 - k) * R, c[1] * (1 - k) * R, c[2] * (1 - k) * R);
    gl.uniform3f(P.u.e1, e1[0] * rim, e1[1] * rim, e1[2] * rim); gl.uniform3f(P.u.e2, e2[0] * rim, e2[1] * rim, e2[2] * rim);
  }
  // (Coming in over the sky's own sun on the way out of a world's air, the plain sun is light added to it, as its
  // glare is: laid over it instead, its disc would be the darker of the two half way, inside a ring of its own glare.)
  if (fade < 0.999) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, nat > 0.999 ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
  gl.bindBuffer(gl.ARRAY_BUFFER, discBuf); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  if (o.part !== 2) gl.drawArrays(gl.TRIANGLE_FAN, 0, RIM + 2);
  if (o.part === 1) { if (wasBlend) gl.enable(gl.BLEND); else gl.disable(gl.BLEND); if (!wasDepth) gl.disable(gl.DEPTH_TEST); return; }

  // the corona and the glare, behind it: over what is there already, which they hide where they are strong (see HALO_FS)
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  P = nat > 0 ? haloP : haloS;
  gl.useProgram(P.p);
  gl.uniform1i(P.u.n, 3);
  gl.uniform3f(P.u.c, c[0], c[1], c[2]);
  gl.uniformMatrix3fv(P.u.rot, false, m3);
  d15.set(drift(time, 0.012, -0.008, 0.018), 0); d15.set(drift(time, -0.017, 0.022, 0.013), 3); d15.set(drift(time, -0.050, -0.062, -0.041), 6);
  d15.set(drift(time, 0.21, -0.16, 0.12), 9); d15.set(drift(time, -0.47, 0.38, 0.55), 12);
  gl.uniform3fv(P.u["d[0]"], d15);
  gl.uniform4f(P.u.box, box[0], box[1], box[2], box[3]);
  gl.uniform4f(P.u.lens, 1 / proj[0], 1 / proj[1], proj[2], Math.max(-1, Math.min(0.9999995, depth[0] + depth[1] / (far * R))));
  if (P.u.nat) gl.uniform2f(P.u.nat, nat, fade);
  gl.uniform4f(P.u.k, star * fade * (0.75 + 0.25 * expo) * (1 + 0.07 * Math.sin(time * 0.41 + 0.5)), glare * sstep(0, 0.3, c[2] / far), 1 / Math.sqrt(far * far - 1), time % (200 * Math.PI));     // (the shimmer's rates, 0.7 and 0.31, both come round in 200 pi)
  gl.uniform3f(P.u.s, c[2] > 0 ? c[0] / c[2] : 0, c[2] > 0 ? c[1] / c[2] : 0, c[2] > 0 ? 1 : 0);
  gl.uniform1f(P.u.dim, Math.pow(1 - Math.max(0, Math.min(1, o.visible === undefined ? 1 : o.visible)), 8));
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  // the arches and flares, which only add
  gl.blendFunc(gl.ONE, gl.ONE);
  if (live.length) {
    P = loopP;
    gl.useProgram(P.p);
    gl.uniform4f(P.u.proj, proj[0], proj[1], proj[2], 1); gl.uniform2f(P.u.depth, depth[0], depth[1] / R);     // (it works in radii: depth is scaled to suit, and nothing else minds)
    gl.uniform1i(P.u.n, 3);
    gl.uniform3f(P.u.c, c[0], c[1], c[2]);
    const boundIdx = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
    gl.bindBuffer(gl.ARRAY_BUFFER, loopBuf); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, loopIdx);
    for (const l of live) {
      if (l.bright * arch <= 0.003) continue;
      fr3.set(toCam(l.feet), 0); fr3.set(toCam(l.across), 3); fr3.set(toCam(l.up), 6);
      gl.uniformMatrix3fv(P.u.fr, false, fr3);
      gl.uniform4f(P.u.sh, l.half, l.height, l.thick, l.lean);
      gl.uniform4f(P.u.look, l.bright * arch * fade * (0.8 + 0.5 * expo), l.run - 1024 * Math.floor(l.run / 1024), l.id, l.legs);
      for (let part = 0; part < (l.flare ? 2 : 3); part++) {
        gl.uniform2f(P.u.sh2, l.top, part);
        gl.uniform3f(P.u.len, 2 * l.half + 2 * l.height, l.height, part);
        gl.drawElements(gl.TRIANGLES, loopCount, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, boundIdx);
  }
  gl.depthMask(true);
  if (!wasBlend) gl.disable(gl.BLEND);
  if (!wasDepth) gl.disable(gl.DEPTH_TEST);
}

// The ring round a world that hides the sun (see RING_VS). It only adds light, and writes no depth: whatever is
// drawn after it, nearer, covers it.
function ring(gl, o){
  if (!ready || !ringP || !(o.strength > 0.002)) return;
  const V = o.cam, toCam = v => [V[0] * v[0] + V[1] * v[1] + V[2] * v[2], V[3] * v[0] + V[4] * v[1] + V[5] * v[2], V[6] * v[0] + V[7] * v[1] + V[8] * v[2]];
  const c = toCam(o.center), far = Math.hypot(c[0], c[1], c[2]), sv = toCam(o.sun), sl = Math.hypot(sv[0], sv[1], sv[2]), R1 = o.radius + o.top;
  if (far < 1.05 * R1) return;
  const ax = Math.abs(c[1]) < 0.9 * far ? [0, 1, 0] : [1, 0, 0];
  let e1 = [ax[1] * c[2] - ax[2] * c[1], ax[2] * c[0] - ax[0] * c[2], ax[0] * c[1] - ax[1] * c[0]];
  const l1 = Math.hypot(e1[0], e1[1], e1[2]); e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
  const e2 = [(c[1] * e1[2] - c[2] * e1[1]) / far, (c[2] * e1[0] - c[0] * e1[2]) / far, (c[0] * e1[1] - c[1] * e1[0]) / far];
  const k0 = o.radius * o.radius / (far * far), k1 = R1 * R1 / (far * far), P = ringP;
  const wasBlend = gl.isEnabled(gl.BLEND), wasDepth = gl.isEnabled(gl.DEPTH_TEST);
  gl.useProgram(P.p);
  gl.uniform4f(P.u.proj, o.proj[0], o.proj[1], o.proj[2], 1); gl.uniform2f(P.u.depth, o.depth[0], o.depth[1]);
  gl.uniform3f(P.u.o0, c[0] * (1 - k0), c[1] * (1 - k0), c[2] * (1 - k0)); gl.uniform3f(P.u.o1, c[0] * (1 - k1), c[1] * (1 - k1), c[2] * (1 - k1));
  gl.uniform3f(P.u.e1, e1[0], e1[1], e1[2]); gl.uniform3f(P.u.e2, e2[0], e2[1], e2[2]);
  gl.uniform2f(P.u.rim, o.radius * Math.sqrt(1 - k0), R1 * Math.sqrt(1 - k1));
  gl.uniform4f(P.u.sun, sv[0] / sl, sv[1] / sl, sv[2] / sl, Math.asin(Math.min(1, o.sunRadius / sl)));
  gl.uniform1f(P.u.gain, o.strength);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  gl.enableVertexAttribArray(0);
  gl.bindBuffer(gl.ARRAY_BUFFER, ringBuf); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, (RIM + 1) * 2);
  gl.depthMask(true);
  if (!wasBlend) gl.disable(gl.BLEND);
  if (!wasDepth) gl.disable(gl.DEPTH_TEST);
}

window.sunFx = { init, draw, ring, loops, palette, reach: REACH, spin: SPIN, axis: AXIS, turn: TURN };
})();
