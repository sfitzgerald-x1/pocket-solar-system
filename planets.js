// planets.js — Mercury, Venus and Mars, for the Pocket Solar System. Plain JavaScript, WebGL 1, no dependencies.
//
// This file says what the three are — their sizes, their pulls, their tracks round the sun, how they turn — and
// draws them. /ship.js fetches it a moment after the page has begun (as it does /sun.js), takes its worlds into
// its own lists, and from then on they are locked on to, flown to, gone round and stood on as the Moon is. If
// this file never comes, or cannot draw, there are no other planets and nothing else is any different.
//
// Nothing here is fetched with it. A planet seen from far off is drawn from a picture of 64 by 32 points that is
// part of this file; its real ground (/terrain/mars.bin and the like, through /terrain.js's loadWorld) is sent
// for only when it is locked on to or come to (world.wake()).
//
// ── Data and credit ──────────────────────────────────────────────────────────
// The built-in pictures are the brightness planes of /terrain/mars.bin and /terrain/mercury.bin, made smaller:
//   Mars: Viking Orbiter global colour mosaic (925 m), NASA/JPL/USGS Astrogeology Science Center. Public domain.
//     https://astrogeology.usgs.gov/search/map/mars_viking_global_color_mosaic_925m
//   Mercury: MESSENGER MDIS global colour mosaic MD3 (665 m), its 750 nm band; NASA/Johns Hopkins University Applied
//     Physics Laboratory/Carnegie Institution of Washington, via USGS Astrogeology Science Center.
//     https://astrogeology.usgs.gov/search/map/mercury_messenger_mdis_basemap_md3_color_global_mosaic_665m
// (/terrain.js gives the credits of the heights.) Venus has no picture: from outside it is all cloud.
//
// ── The layout ───────────────────────────────────────────────────────────────
// The Earth does not move and the sun stands 2,400 units from it; one Earth-to-sun distance is 2,400 units. Each
// planet goes round the sun on a circle, a formula of the clock:
//   Mercury 930 units out (0.39 of the Earth's distance, as the real one), Venus 1,560 (0.65: the real one is 0.72,
//   and is drawn in so that its sphere of influence never meets the Moon's), Mars 3,658 (1.52, as the real one).
// They move as they are seen to from an Earth that is held still: each at the speed the sun's own pull gives a
// circle of its size, less the speed the Earth would have at 2,400. So Mercury and Venus go round forward,
// overtaking the Earth on the inside, and Mars goes round backward, falling behind on the outside — and in the
// Earth's sky each does what the real one does: Venus an evening star, then a great thin crescent as it passes
// between, then a morning star; Mars full and at its largest when it is opposite the sun.
// Their tracks are tilted to the plane of the Earth and sun (Mercury 9.5°, Venus 20°, Mars 4.2°: the real ones
// 7.0°, 3.4°, 1.9°), and each crosses that plane just where it is in line with the two — so once a round of its
// track Mercury crosses the sun's face as seen from the Earth, Venus (twice the sun's width, here) hides the sun,
// and Mars goes through the Earth's shadow: see /ship.js's moonShadow and shadeOf.
// Radii are in true proportion to the Earth's (0.383, 0.950, 0.532) and so are the pulls at their surfaces (0.378,
// 0.904, 0.379). Mars turns once in 1.026 Earth days, as it does, on a pole that points where the real one does;
// Mercury turns three times for each two rounds of its track, as it does; Venus turns backward, as it does, once
// in 44 minutes (the real one, at this scale, would take 22 hours).
//
// ── What /ship.js is given ───────────────────────────────────────────────────
//   planetsFx.worlds(frame)   the three worlds, in the order Mercury, Venus, Mars. frame: { sun (the sun as ship.js
//                             has it: pos, mu, far), toSun, ecliptic, pole (unit vectors: toward the sun from the
//                             Earth, the north of the Earth's and sun's plane, the Earth's north pole), earthR,
//                             earthG }. Each world has what ship.js's own have — name, label, the, R, g, mu, pos,
//                             vel, ax, spin, half, top, air — and: acc (how its track is bending: its
//                             acceleration), reach, fade, hold (its sphere of influence: where the ship is its
//                             alone, where its pull begins to fade, where the ship is said to be in its gravity),
//                             up, clear (the height of the autopilot's orbit, and what it keeps clear of),
//                             cruise ([height, speed]), ball (true: smooth, till its ground is built),
//                             move(t) (puts it where it is at a time), wake() (sends for its real ground).
//   planetsFx.init(gl)        compiles; false if it could not (then there are no planets).
//   planetsFx.draw(gl, p)     p: { list (the worlds to draw now), eye (the camera, in the system's axes), cam (its
//                             axes: right, up, forward, nine numbers), proj, depth (as ship.js's u_proj, u_depth),
//                             size ([w, h], pixels), sun (the sun's place), sunR, time, veil (0..1: how much of
//                             what is already drawn behind a planet is light of the Earth's sky in front of it),
//                             glare (0..1: how much of the sun's glare is drawn) }
// Its textures are bound on unit 4, each time it draws; it leaves unit 0 active.
(() => {
"use strict";
const SCRIPT_DIR = typeof document !== "undefined" && document.currentScript && document.currentScript.src ? new URL(".", document.currentScript.src).href : "";   // this file's own folder: what it asks for is asked for beside it, wherever the game is served from
const RAD = Math.PI / 180, UNIT = 4;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a, b, ka, kb) => [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// R, g: of the Earth's. a: the radius of its track. tilt: of its track, degrees, about the line from the sun to the
// Earth (+: north of the Earth's and sun's plane a quarter of its round after it passes the Earth, −: south) — so
// each crosses that plane just where it is in line with the sun and the Earth, once a round: Mercury then crosses
// the sun's face, Venus hides the sun, Mars goes through the Earth's shadow (see /ship.js: moonShadow, shadeOf).
// node: that line turned a little, degrees (Venus: so that it stands clear of the frame's edge as the opening's evening star, and still hides the sun). at: where on its track it is at time 0, degrees round from the place
// nearest the Earth, the way the planets go. pole: where its north pole points in the sky (right ascension and
// declination, degrees: the real ones). day: seconds to a turn (−: backward); turns: or turns to a round of its track.
// fly: flown low as the Earth is (ship.js's low flight: wings, the height hold, its take-offs), whatever air it truly has.
// sight: for a world whose ground is seen only from near, through its air (Venus): how far from the eye, units, its ground
// is built at all, and under what height over its datum (ship.js's tendPlanets, tendLand) — further off it is let go.
// tall: how much taller than life its relief is drawn. KIND: 0 bare rock, 1 cloud, 2 Mars.
// Venus's air — deck: where it ends, units over its ground; cloud: the base and the top of its cloud; haze: the
// height over which the haze above the cloud thins to a third.
// (cruise: [height, speed]. The height is one from which the ship, let go, comes down no faster than can be landed:
// height × pull is under a half, as the Moon's is. Venus's will want another look when it has its air.)
// above: how much of `tall` ground over its datum is given (Mars: its volcanoes at two thirds of the relief its canyons
// and basins have: at all of it Olympus Mons is a tower); EASE: between which heights, units over the datum, that change is made.
const EASE = [-0.15, 0.25];
const SPEC = [
  { name: "mercury", fly: true, R: 0.383, g: 0.378, a: 930, tilt: 9.5, at: 50, pole: [281.01, 61.41], turns: 1.5, up: 14, clear: 5, reach: [85, 140], fade: 120, hold: 125, cruise: [0.7, 1.3], top: 1.9, kind: 0, metres: 2439400, tall: 12, ground: true, rough: [0.040, 0.018],
    // Mercury's small craters: as the Moon's, sharp and everywhere (no air has ever softened one). Where and how
    // thick they lie is /planets-ground.js's (AGE).
    craters: { seed: 2011, levels: 8, skip: 1, deep: 0.2, soft: [1, 1], coarse: 2 } },   // (skip: the largest size of made-up crater is left out — it would be as wide as three or four cells of the real map, and could be taken for a real one)
  { name: "venus", fly: true, R: 0.950, g: 0.904, a: 1560, tilt: -20, node: 4, at: 199, pole: [272.76, 67.16], day: -2640, up: 34, clear: 18, reach: [190, 250], fade: 228, hold: 225, cruise: [0.44, 1.9], top: 5.2, kind: 1, metres: 6051000, tall: 30, deck: 15.0, cloud: [7.0, 11.0], haze: 1.25, zero: 800, ground: true, sight: [48, 17], rough: [0.030, 0.012] },
  { name: "mars", fly: true, R: 0.532, g: 0.379, a: 3658, tilt: 4.2, at: 30, pole: [317.68, 52.89], day: 338.6, up: 13, clear: 6, reach: [110, 170], fade: 148, hold: 150, cruise: [0.7, 1.5], top: 4.0, kind: 2, metres: 3389500, tall: 12, above: 8 / 12, ground: true, rough: [0.032, 0.014],
    // (up 13: the autopilot's orbit round Mars, which it leaves between 11 and 15.6 up — clear, by 2.6, of Phobos, whose underside goes round 18.2 up: see /planets-moons.js)
    // Mars's small craters: thin, shallow and soft — wind and dust have been at them. Where they lie is
    // /planets-ground.js's (AGE).
    craters: { seed: 1877, levels: 6, skip: 1, deep: 0.09, soft: [0.6, 0.3] } },   // (skip: the largest size of made-up crater is left out — at Mars's size it would be as wide as three cells of the real map, and could be taken for a real one)
];
const NO_AIR = { sun: 1, k: 0, amb: [0, 0, 0] };
let F0 = null;
const made = [];
function worlds(F){
  F0 = F;
  made.length = 0;
  const east = norm(cross(F.toSun, F.pole));          // the sky's third axis: a quarter turn east of the sun along the Earth's equator (this world is drawn as in a mirror: see ship.js)
  const yearE = Math.sqrt(F.sun.mu / (F.sun.far * F.sun.far * F.sun.far));   // how fast the Earth would go round, were it not held still
  for (const S of SPEC) {
    const R = S.R * F.earthR, g = S.g * F.earthG, ti = S.tilt * RAD;
    const side = norm(cross(F.ecliptic, F.toSun)), nd = (S.node || 0) * RAD, line = mix(F.toSun, side, Math.cos(nd), Math.sin(nd));   // the line its track crosses the Earth's and sun's plane on: the line to the sun, turned `node` degrees
    const N = norm(mix(F.ecliptic, norm(cross(line, F.ecliptic)), Math.cos(ti), Math.sin(ti)));    // the north of its track
    const E1 = norm(mix(F.toSun, N, -1, dot(F.toSun, N))), E2 = cross(E1, N);   // along its track: the place nearest the Earth, and a quarter round from it, the way the planets go
    const w = Math.sqrt(F.sun.mu / (S.a * S.a * S.a)) - yearE;               // how fast it goes round as seen from the Earth held still, rad/s (Mars: backward)
    const ra = S.pole[0] * RAD, de = S.pole[1] * RAD;
    const pole = norm([0, 1, 2].map(i => Math.cos(de) * (Math.cos(ra) * F.toSun[i] + Math.sin(ra) * east[i]) + Math.sin(de) * F.pole[i]));
    const P1 = norm(mix(F.toSun, pole, 1, -dot(F.toSun, pole))), P2 = cross(P1, pole);
    const turn = S.day ? 2 * Math.PI / S.day : S.turns * Math.abs(w);         // how fast it turns, rad/s
    const b = {
      name: S.name, label: S.name.toUpperCase(), the: S.name.toUpperCase(), R, g, mu: g * R * R,
      pos: [0, 0, 0], vel: [0, 0, 0], acc: [0, 0, 0], ax: [[1, 0, 0], pole, [0, 0, 1]], spin: pole.map(v => v * -turn),
      half: R * Math.PI / 4, top: S.top, sight: S.sight || null, air: 0, fly: !!S.fly, ball: true, far: S.a, rate: w, north: N,
      reach: S.reach, fade: S.fade, hold: S.hold, up: S.up, clear: S.clear, cruise: S.cruise,
      ease: EASE, above: S.above ? [S.above, (S.zero || 0) + EASE[0] * S.metres / (S.tall * R), (S.zero || 0) + EASE[1] * S.metres / (S.tall * R)] : [1, 0, 1], kind: S.kind, deck: S.deck || 0, cloud: S.cloud || null, haze: S.haze || 1, veiled: S.cloud ? p => Math.hypot(p[0], p[1], p[2]) < R + S.cloud[1] : null, relief: S.tall / S.metres, terra: null, tex: null, asked: false, since: -1,
      // its ground (see Ground, below): ch, the width of one chunk of its maps — a whole number of them to a face;
      // solid, once its real ground has taken the smooth ball's place; pieces, todo, rise, eye: ship.js's (see tendPlanets there)
      ch: 2 * R * Math.PI / 4 / Math.round(2 * R * Math.PI / 4 / 8), soft: S.craters ? S.craters.soft : [0, 0], solid: false, pieces: null, todo: 0, rise: 0, eye: [0, 0, 0],
      // In its air (Venus): how much of the sun itself comes through to a place, and the light of the air there —
      // for the ship's own light and the sun's glare (see shipLight and drawSun in /ship.js). p: from its centre.
      hid: S.cloud ? far => far - R > S.cloud[0] + 0.6 : null,   // (whether none of its ground can be seen from an eye that far from its centre: Venus, from in its cloud or over it — its ground is then not drawn at all)
      vent: S.cloud ? name => ground && b.terra ? ground.ventOf(b, S, name) : undefined : null,   // (one of its volcanoes, by name: where it is — undefined till that is known, null if there is none of that name)
      airAt: S.cloud ? p => ground ? ground.airAt(b, p) : NO_AIR : null,
      place: key => ground && b.terra ? ground.placeOf(b, S, key) : undefined, nameAt: p => ground && b.terra ? ground.placeAt(b, S, p) : null,   // (its named places: one a visit can begin at; the one a place is over — /planets-ground.js, PLACES)
      land: S.ground ? p => b.solid ? ground.landAt(b, S, p) : 0 : null,   // (null: a world whose ground is not built yet — a smooth ball)
      program(){ return ground ? ground.groundProgram(b, S) : null; },
      paint(gl, G, o, far){ ground.paintGround(gl, G, b, o, far); },
      lineUp(t){ const T = 2 * Math.PI / Math.abs(w), x = -S.at * RAD / w; return x + Math.ceil((t - x) / T) * T; },   // the next time, from t on, that it is in line with the sun and the Earth (between them; or, Mars, beyond the Earth)
      move(t){
        const th = S.at * RAD + w * t, c = Math.cos(th), sn = Math.sin(th), v = S.a * w, k = -w * w * S.a;
        for (let i = 0; i < 3; i++) {
          const along = c * E1[i] + sn * E2[i];
          b.pos[i] = F.sun.pos[i] + S.a * along; b.vel[i] = v * (c * E2[i] - sn * E1[i]); b.acc[i] = k * along;
        }
        const ph = turn * t, X = b.ax[0], Z = b.ax[2], cp = Math.cos(ph), sp = Math.sin(ph);
        for (let i = 0; i < 3; i++) X[i] = cp * P1[i] + sp * P2[i];
        Z[0] = X[1] * pole[2] - X[2] * pole[1]; Z[1] = X[2] * pole[0] - X[0] * pole[2]; Z[2] = X[0] * pole[1] - X[1] * pole[0];
      },
      // Its real ground, sent for: once, and again only if it could not be had.
      wake(){
        const T = window.terrain;
        if (b.asked || !T || !T.loadWorld) return;
        b.asked = true;
        if (S.name === "mars") { needMoons(b); needRovers(b); }
        Promise.all([T.loadWorld(b.name), needGround()]).then(() => { b.terra = T[b.name]; }, () => { b.asked = false; });   // (…and, with the first of them, the file that makes ground of it)
      },
    };
    b.move(0);
    made.push(b);
  }
  return made;
}

// ── Ground ───────────────────────────────────────────────────────────────────
// (/planets-ground.js: fetched once, with the first planet's data — nothing of it is in the game's
// opening, or in a visit that never goes near one. It is handed what of this file it needs.)
let ground = null, groundAsked = null;
const needGround = () => groundAsked || (groundAsked = fetch(SCRIPT_DIR + "planets-ground.js").then(r => { if (!r.ok) throw new Error("planets-ground.js: " + r.status); return r.arrayBuffer(); })
  .then(buf => { new Function(new TextDecoder().decode(buf))(); ground = window.planetsGround({ len, dot, mix, clamp, sstep, UNIT, realTex, head: HEAD, frame: () => F0, tools: () => tools, body: () => FS_BODY.replace("//ECLIPSE\n", eclipseGlsl()).replace("//LAMP\n", lampGlsl()), tellShade, bare: () => BARE }); })
  .catch(e => { groundAsked = null; throw e; }));
// A planet's own ground, once its real heights have come (b.terra, b.solid): what ship.js builds its chunks from,
// what the ship lands on, and what the camera is kept out of — one function, so that they agree. A place's height
// over the planet's datum, in units: the real height there, drawn S.tall times taller than life, and on it the
// roughness of ground no map this coarse can hold — a few hundredths of a unit, nothing that could be taken for a
// thing with a name.
// Its chunks are drawn by one program: /planets-ground.js's (which see), as are the heights they are built from.
let tools = null;
// Mars's moons (/planets-moons.js): fetched with Mars's data; the worlds it makes wait in `late` till ship.js takes them.
let moonsAsked = null; const late = [];
const needMoons = m => moonsAsked || (moonsAsked = fetch(SCRIPT_DIR + "planets-moons.js").then(r => { if (!r.ok) throw new Error("planets-moons.js: " + r.status); return r.arrayBuffer(); })
  .then(buf => { new Function(new TextDecoder().decode(buf))(); for (const b of window.planetsMoons({ len, dot, clamp, sstep, head: HEAD, frame: F0, mars: m, compile, lamp: tools && tools.lamp })) late.push(b); })
  .catch(() => { moonsAsked = null; }));
// The space station (/earth-iss.js): ship.js sends for it once the game has begun, with the Earth as it has it; the world it makes waits in `late` too.
let issAsked = null;
const station = earth => issAsked || (issAsked = fetch(SCRIPT_DIR + "earth-iss.js").then(r => { if (!r.ok) throw new Error("earth-iss.js: " + r.status); return r.arrayBuffer(); })
  .then(buf => { new Function(new TextDecoder().decode(buf))(); late.push(window.earthIss({ len, dot, clamp, sstep, head: HEAD, frame: F0, earth, compile, lamp: tools && tools.lamp })); })
  .catch(() => {}));
// Mars's rovers (/planets-rovers.js): fetched with Mars's data too. It puts on the Mars world what draws them (after) and says where they are (rover, placeAt).
let roversAsked = null;
const needRovers = m => roversAsked || (roversAsked = fetch(SCRIPT_DIR + "planets-rovers.js").then(r => { if (!r.ok) throw new Error("planets-rovers.js: " + r.status); return r.arrayBuffer(); })
  .then(buf => { new Function(new TextDecoder().decode(buf))(); window.planetsRovers({ mars: m, head: HEAD, tools: () => tools }); })
  .catch(() => { roversAsked = null; }));

// ── Drawing ──────────────────────────────────────────────────────────────────
// A planet is a ball: every point of the picture on it is lit by where the sun is from it, coloured from its
// picture — the small one built in here from far off, its real one once that has come and the planet is large
// enough in the view to want it, when the lie of its land shades it too — and laid over what is behind it. Its
// unlit side hides the stars, and does not hide light that is in front of it: the Earth's day sky, or the sun's
// glare close beside the sun (u_veil).
const HEAD = `uniform vec4 u_proj; uniform vec2 u_depth;
vec4 project(vec3 p){ vec4 q = vec4(p.x * u_proj.x, p.y * u_proj.y + p.z * u_proj.z, p.z * u_depth.x + u_depth.y, p.z); q.z = min(q.z, q.w * 0.9999995); return q; }   // (a planet beyond the furthest thing the frame was set for is drawn at that depth: behind everything, and not cut off)
`;
const VS = `attribute vec3 a_p;
uniform mat3 u_ax, u_cam; uniform vec3 u_c; uniform float u_R;
varying vec3 v_d;
` + HEAD + `void main(){
  v_d = a_p;                                              // the place, from the planet's centre, in the axes its pictures are in
  gl_Position = project((u_c + u_ax * vec3(a_p.x, a_p.y, -a_p.z) * u_R) * u_cam);   // (this world is drawn as in a mirror, z for -z: see ship.js's realUv)
}`;
const FS_BODY = `
#ifdef GROUND
varying vec3 v_P; varying vec3 v_n; varying vec3 v_w;  // the place, from the planet's centre, and the ground's own slope there: both in the pictures' axes; and the place in its face's map, from the middle of the face
uniform vec2 u_near;                                    // how near the ground is seen from (1: close to; 0: from as far as the ball takes over); and how far its relief has risen
#else
varying vec3 v_d;
#endif
uniform sampler2D u_tex;
uniform vec4 u_sun;        // toward the sun, in the pictures' axes; and (w) half the sun's width as seen from here, radians
uniform vec3 u_eye;        // the eye, from the planet's centre in those axes, in radii
uniform vec4 u_k;          // the planet's kind; whether u_tex is its real picture (1) or the small one (0); how much of its relief shades it; how much of this pass is drawn (a cross-fade)
uniform vec4 u_m;          // its real picture's cells to a face, width, height; and its relief: how steep a metre's rise over a radian is drawn
uniform vec3 u_above;      // …and how much of that for ground over its datum; between which heights, metres, the change is made (see landAt)
uniform vec4 u_v;          // veil; the planet's radius in pixels; time; the side wanted (1 the near, -1 the far: from inside its cloud)
uniform vec2 u_px;         // the size of a halftone cell, pixels; and 1 where Venus's ground is to be shown bare, in the sun, with no cloud (a test)
uniform float u_R;         // the ball's radius, units
uniform float u_fine;      // Venus: how much of its cloud's halftone is drawn (see DOTS)
uniform float u_ash;       // Venus: how much of a volcano's ash is in the air about the eye, 0..1 (see /planets-ground.js)
uniform vec4 u_vair;        // Venus: the top of its cloud, and its base, in radii of the ball drawn (the top of its air); the haze's scale height, the same; and the eye's height over its ground, units
float hash(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float hash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 show(vec3 c){ return pow(max(c, 0.0), vec3(0.4545)); }
uniform vec4 u_sunFrom;    // toward the sun from the EYE, in the pictures' axes; and (w) the cosine of half its width from there: where the planet stands before the sun's face it is dark, whatever light is before it
//ECLIPSE
//LAMP
const vec3 ASHEN = vec3(0.50, 0.48, 0.48);
uniform vec4 u_fire[3];    // Venus's eruptions: see /planets-ground.js
vec3 fireGlow(vec3 e, vec3 rd, float t, float k, float day){
  float g = 0.0;
  if (u_fire[0].w <= 0.0) return vec3(0.0);
  for (int i = 0; i < 3; i++) { vec3 q = e - u_fire[i].xyz; float b = dot(q, rd), c = sqrt(dot(q, q) - b * b + 3.0); g += max(u_fire[i].w, 0.0) * (atan((t + b) / c) - atan(b / c)) / c; }
  g = 1.0 - exp(-0.8 * g);
  return mix(vec3(1.1, 0.24, 0.04), vec3(1.0, 0.6, 0.15), day * smoothstep(0.35, 0.8, g)) * (g * k);
}
// Venus's air about an eye that is in its cloud or under it: its light along a ray. h: the eye's height over the
// ground, units; cl: the cloud's base and its top; up: how far up the ray looks (-1 to 1); light: how much day there is.
// Cream at the cloud's top, yellow and then orange going down through it, deeper orange under it, dimmer all the way; paler overhead.
vec3 venusAir(float h, vec2 cl, float up, float light){
  float depth = clamp((cl.y - h) / (cl.y - cl.x), 0.0, 1.0), low = 1.0 - smoothstep(0.0, cl.x, h);
  vec3 tone = depth < 1.0 ? mix(vec3(1.00, 0.93, 0.72), mix(vec3(0.97, 0.76, 0.38), vec3(0.93, 0.58, 0.22), smoothstep(0.45, 1.0, depth)), smoothstep(0.0, 0.45, depth))
                          : mix(vec3(0.93, 0.58, 0.22), vec3(0.80, 0.42, 0.15), low);
  return tone * (depth < 1.0 ? 1.0 - 0.22 * depth : 0.78 - 0.16 * low) * mix(0.74, 1.16, smoothstep(-0.5, 0.9, up)) * light;
}
// …and its wisps in halftone dots, along a ray rd; fewer under the cloud. (What the light is multiplied by.)
float venusDots(float h, vec2 cl, vec3 rd){
  float depth = clamp((cl.y - h) / (cl.y - cl.x), 0.0, 1.0), low = depth < 1.0 ? 0.0 : 1.0 - smoothstep(0.0, cl.x, h);
  vec2 cell = gl_FragCoord.xy / u_px.x, cp = fract(cell) - 0.5;
  vec3 up = normalize(u_eye), q = rd + up * dot(rd, up) * 1.4, at = u_eye * u_R * 0.035 + vec3(u_v.z * 0.02, 0.0, 0.0);   // (lying along the level; and where the eye is: they go by as it travels, slowly)
  float wisp = 0.64 * noise3(q * 2.6 + at) + 0.36 * noise3(q * 6.0 + at * 1.3 + 1.7) + 0.03 * sin(h * 0.9);
  float dense = smoothstep(0.55 + 0.10 * low, 0.80, wisp), rad = 0.66 * dense;   // (dots only in what is denser than the air round it: an even screen over all of it read as a grid)
  float spot = smoothstep(rad + 0.10, rad - 0.10, length(cp)) * smoothstep(0.0, 0.10, dense);
  spot = mix(spot, min(3.14 * rad * rad, 1.0), smoothstep(5.0, 2.2, u_px.x));   // (cells too small: their average)
  return mix(0.88, 1.03 - 0.07 * low, spot);
}
// Where a direction is in the real picture: six faces of a cube side by side, as /terrain.js lays them.
vec2 atlas(vec3 d){
  vec3 a = abs(d); float f; vec2 uv;
  if (a.x >= a.y && a.x >= a.z) { if (d.x > 0.0) { f = 0.0; uv = vec2(-d.z, d.y) / d.x; } else { f = 1.0; uv = vec2(-d.z, -d.y) / d.x; } }
  else if (a.y >= a.z) { if (d.y > 0.0) { f = 2.0; uv = vec2(d.x, -d.z) / d.y; } else { f = 3.0; uv = vec2(-d.x, -d.z) / d.y; } }
  else if (d.z > 0.0) { f = 4.0; uv = vec2(d.x, d.y) / d.z; } else { f = 5.0; uv = vec2(d.x, -d.y) / d.z; }
  vec2 st = atan(uv) * 0.6366198 + 0.5;
  return vec2((f * (u_m.x + 1.0) + 0.5 + st.x * u_m.x) / u_m.y, (0.5 + st.y * u_m.x) / u_m.z);
}
float metres(vec4 t){ return t.r * 65280.0 + t.g * 255.0 - 12000.0; }
void main(){
#ifdef GROUND
  vec3 d = normalize(v_P), L = u_sun.xyz, V = normalize(u_eye - v_P / u_R), Pw = v_P;
  float facing = max(dot(d, V), 0.0);
  vec3 spot = v_P / u_R;
#else
  vec3 d = normalize(v_d), L = u_sun.xyz, V = normalize(u_eye - d), Pw = d * u_R;
  float facing = dot(d, V) * u_v.w;
  if (facing <= 0.0) discard;                              // the side that is turned away
  vec3 spot = d;
#endif
  float kind = u_k.x, lat = asin(clamp(d.y, -1.0, 1.0));
  // its brightness there, from its picture; and, from its real one, the lie of the land
  float a = 0.5, hm = 0.0; vec3 n = d;
  if (kind != 1.0 && kind != 4.0) {
    if (u_k.y > 0.5) {
      vec4 t0 = texture2D(u_tex, atlas(d));
      a = t0.b; hm = metres(t0);
      if (u_k.z > 0.0) {
        vec3 e1 = normalize(cross(vec3(0.0, 1.0, 0.0), d) + vec3(1e-4, 0.0, 0.0)), e2 = cross(d, e1); float e = 1.6 / u_m.x;
        float h1 = metres(texture2D(u_tex, atlas(d + e1 * e))) - metres(texture2D(u_tex, atlas(d - e1 * e)));
        float h2 = metres(texture2D(u_tex, atlas(d + e2 * e))) - metres(texture2D(u_tex, atlas(d - e2 * e)));
        n = normalize(d - (e1 * h1 + e2 * h2) * (1.7 * u_m.w * mix(1.0, u_above.x, smoothstep(u_above.y, u_above.z, hm)) * u_k.z / (2.0 * e)));   // (1.7: from above, the lie of the land is told a little larger still, as low light tells it)
      }
    } else if (kind != 3.0) a = texture2D(u_tex, vec2(atan(-d.z, d.x) * 0.1591549 + 0.5, 0.5 - lat * 0.3183099)).r;
  }
#ifdef GROUND
//GROUND
#else
  float close = 0.0, steep = 0.0, grain = 1.0, pit = 1.0;
#endif
  float soft = max(u_sun.w, 0.02), day = smoothstep(-soft, soft, dot(d, L)), ndl = max(dot(n, L), 0.0);
  vec3 col;
  if (kind == 0.0) {
    // Mercury: bare grey-brown rock, darker than the Moon's highlands, its young craters' rays bright. No air: black to the edge of night.
    float fine = 0.92 + 0.16 * (noise3(d * 37.0) - 0.5) + 0.10 * (noise3(d * 113.0) - 0.5);
    vec3 alb = mix(vec3(0.050, 0.046, 0.041), vec3(0.50, 0.46, 0.41), pow(a, 1.5)) * fine * grain;
    col = show(alb * (vec3(1.62, 1.54, 1.42) * pow(ndl, 0.70) * day * pit + 0.004 + LAMPL));
  } else if (kind == 2.0) {
    // Mars: rust-red dust, darker and greyer where the real planet is dark, ice white at its poles; and a little air, pale along its edge
    float fine = 0.94 + 0.12 * (noise3(d * 29.0) - 0.5) + 0.08 * (noise3(d * 97.0) - 0.5);
    vec3 alb = mix(vec3(0.088, 0.052, 0.041), vec3(0.67, 0.25, 0.095), smoothstep(0.16, 0.50, a)) * (0.62 + 0.90 * a) * fine;
    float ice = smoothstep(0.60, 0.80, a) * smoothstep(0.90, 1.12, abs(lat));
    alb = mix(alb, vec3(0.86, 0.85, 0.84), ice);
    alb = mix(alb, vec3(0.215, 0.100, 0.062), 0.55 * smoothstep(0.16, 0.50, steep) * (1.0 - ice)) * grain;   // (bare rock where it is steep: darker than the dust that lies on the level)
    float rim = pow(1.0 - facing, 5.0);
    // (its air lights what the sun does not reach by day: a slope turned from the sun is dim, not black)
    float lit = pow(mix(max(dot(d, L), 0.0), ndl, 0.75), 0.80) * day * pit;
    vec3 sunHere = sunlight(vec3(1.55, 1.46, 1.32), Pw);                        // (all of it — but in the Earth's shadow, where it goes, and comes back red)
    float airLit = clamp(max(sunHere.r, sunHere.g) / 1.46, 0.05, 1.0);
    col = show(alb * (sunHere * lit + vec3(0.118, 0.078, 0.054) * airLit * smoothstep(-0.15, 0.25, dot(d, L)) + 0.004 + LAMPL) + vec3(0.44, 0.235, 0.135) * airLit * rim * smoothstep(-0.25, 0.35, dot(d, L)) * 0.55);
  } else if (kind == 1.0 || kind == 4.0) {
    // Venus's air, from outside it or from within: a thick cloud all round the planet — cream and pale yellow, in the
    // game's halftone dots, banded along its latitudes, the bands bent back toward its poles in a sideways V, and all
    // of it going round — under a deep haze that thins upward. What is seen along a ray from the eye: the haze it
    // passes through, lit by the sun and bright toward the sun; then the cloud's top, if it comes to it. No ground,
    // ever. From within the cloud, and under it, there is only the air's own light: cream at the top, yellow and
    // then orange going down, dimmer all the way, paler overhead; the sun a bright patch that is soon lost.
    float re = length(u_eye), rt = u_vair.x, into = smoothstep(0.0, 0.9 / u_R, rt - re);   // into: 0 over the cloud's top, 1 from 0.9 units down in it: between, the view from over it fades into the one from within
    vec3 rd = normalize(d - u_eye), ro = u_eye * (max(re, rt * 1.0001) / re);          // (the view from over it: from the eye, or from the cloud's top straight over an eye that is under it)
    float rc = length(ro), bq = dot(ro, rd), sq = sqrt(max(bq * bq - rc * rc + 1.0, 0.0));
    float dc = bq * bq - rc * rc + rt * rt, sunAt = max(dot(rd, L), 0.0), a1 = 1.0;
    col = vec3(0.0);
    if (into < 1.0) {
      float t0 = max(-bq - sq, 0.0), t1 = -bq + sq, hit = 0.0;
      if (dc > 0.0 && bq < 0.0) { t1 = -bq - sqrt(dc); hit = 1.0; }
      float tau = 0.0, lit = 0.0, dt = (t1 - t0) / 6.0;
      for (int i = 0; i < 6; i++) {
        vec3 q = ro + rd * (t0 + (float(i) + 0.5) * dt); float lq = length(q), w = exp(-(lq - rt) / u_vair.z);
        tau += w; lit += w * smoothstep(-0.34, 0.24, dot(q, L) / lq);       // (the haze carries the light a long way past the edge of day)
      }
      lit /= max(tau, 1e-4); tau *= dt * 0.7 / u_vair.z;                     // (straight down through all of it: 0.7 — more, the longer the way through it: toward the planet's edge it hides the cloud)
      vec3 haze = (vec3(1.00, 0.91, 0.68) * (0.30 + 0.70 * lit) + vec3(1.00, 0.86, 0.60) * 1.6 * pow(sunAt, 10.0) * lit) * lit;
      vec3 cloud = vec3(0.0);
      if (hit > 0.5) {
        vec3 pc = normalize(ro + rd * t1);
        float la = asin(clamp(pc.y, -1.0, 1.0)), lon = atan(-pc.z, pc.x) + u_v.z * 0.0175, bend = lon + 2.2 * abs(la);
        float band = 0.5 + 0.5 * sin(la * 9.0 + 1.3 * sin(bend * 2.0) + 2.5 * noise3(vec3(cos(bend), sin(bend), la * 2.2) * 1.7));
        float streak = noise3(vec3(cos(bend) * 3.1, sin(bend) * 3.1, la * 13.0));
        float cover = clamp(0.70 + 0.30 * band + 0.28 * (streak - 0.5), 0.0, 1.0) * (0.84 + 0.16 * cos(la));
        if (t1 < 0.25) cover = clamp(cover + (1.0 - smoothstep(0.02, 0.25, t1)) * 0.30 * (noise3(pc * 70.0) - 0.5) + (1.0 - smoothstep(0.005, 0.06, t1)) * 0.22 * (noise3(pc * 230.0) - 0.5), 0.0, 1.0);   // (close over it, its billows)
        float glow = smoothstep(-0.26, 0.22, dot(pc, L)) * (0.20 + 0.80 * pow(max(dot(pc, L), 0.0), 0.75));
        vec2 cell = gl_FragCoord.xy / u_px.x, cp = fract(cell) - 0.5;
        float rad = mix(0.28, mix(0.84, 0.66, smoothstep(0.01, 0.10, t1)), cover * cover) + 0.06 * (hash(floor(cell)) - 0.5), dots = smoothstep(rad + 0.10, rad - 0.10, length(cp));   // (thick cloud: the dots run together; thinner: they stand apart)
        dots = mix(cover * 0.85 + 0.10, dots, u_fine * smoothstep(2.2, 5.0, u_px.x));   // (from afar, or with cells too small for dots: their average)
        cloud = mix(vec3(0.88, 0.71, 0.40), vec3(1.00, 0.95, 0.78), dots) * min(glow * 1.12, 1.0);
        for (int i = 0; i < 3; i++) if (u_fire[i].w < 0.0) cloud -= vec3(0.40, 0.06, 0.015) * u_fire[i].w * exp((dot(pc, normalize(u_fire[i].xyz)) - 1.0) * 700.0) * (1.0 - smoothstep(-0.2, 0.1, dot(pc, L)));
      }
      float through = exp(-tau);
      col = cloud * through * hit + haze * (1.0 - through); a1 = hit > 0.5 ? 1.0 : 1.0 - through;
    }
    if (into > 0.0) {
      float h = u_vair.w, top = h + (rt - re) * u_R, base = h + (u_vair.y - re) * u_R, depth = clamp((top - h) / (top - base), 0.0, 1.0), up = dot(rd, ro) / rc;
      float lightHere = 0.10 + 0.90 * smoothstep(-0.30, 0.35, dot(ro, L) / rc);
      vec3 within = venusAir(h, vec2(base, top), up, lightHere) * venusDots(h, vec2(base, top), rd) + fireGlow(u_eye * u_R, rd, 70.0, exp(5.0 * depth - 5.0), lightHere);
      within += vec3(1.00, 0.88, 0.62) * pow(sunAt, 5.0) * exp(-depth * 7.0) * 0.9 * lightHere;   // (the sun: a bright patch, lost a little way into the cloud)
      within *= mix(vec3(1.0), ASHEN, u_ash);                                        // (a volcano's ash in the air about the eye: dimmer, greyer)
      col = mix(col, within, into); a1 = mix(a1, 1.0, into);
    }
    float keepV = u_v.x * (1.0 - clamp(dot(col, vec3(0.30, 0.50, 0.20)) * 1.6, 0.0, 1.0));
    if (a1 > 0.999 && dot(rd, u_sunFrom.xyz) > u_sunFrom.w) keepV = 0.0;        // (its cloud before the sun's face: dark)
    gl_FragColor = vec4(col * a1 * u_k.w, a1 * u_k.w * (1.0 - keepV));
    return;
  } else if (kind == 3.0) {
    // Venus's ground (the ball, till its real ground is built; then that): dark rock under the cloud — paler on its high land, as its real heights have it —
    // in a dim orange light that comes from the whole sky, and lost in the murk a little way off
    float fine = 0.85 + 0.30 * (noise3(d * 41.0) - 0.5) + 0.20 * (noise3(d * 150.0) - 0.5);
    vec3 rock = mix(vec3(0.36, 0.21, 0.11), vec3(0.60, 0.40, 0.23), smoothstep(-500.0, 5500.0, hm)) * fine * grain;
    rock = mix(rock, vec3(0.82, 0.68, 0.52) * (0.5 + 0.5 * fine), 0.7 * smoothstep(3000.0, 5200.0, hm));   // (its high ground is far brighter to radar than its plains — a paler, cooler cast above some three kilometres: Maxwell, Maat's top, Ovda)
//LAVA1
    if (u_px.y > 0.5) col = show(rock * 1.6 * (vec3(1.5, 1.4, 1.25) * pow(ndl, 0.8) * day + 0.004 + LAMPL));
    else {
      float lightHere = 0.10 + 0.90 * smoothstep(-0.30, 0.35, dot(normalize(u_eye), L)), slope = dot(n, d);
      float h = u_vair.w, low = 1.0 - smoothstep(0.0, u_vair.y, h);                     // (u_vair here: x, the height of the cloud's top, units; y, of its base; w, the eye's)
      vec3 ray = normalize(spot - u_eye), murk = venusAir(h, u_vair.yx, dot(ray, normalize(u_eye)), lightHere) * venusDots(h, u_vair.yx, ray);   // (what the air shows along the same ray where there is no ground: so the ground is lost in it with no edge)
      float far = length(u_eye - spot) * u_R;                                           // how far off, in units
      float see = mix(mix(15.0, 7.0, low), 0.9, smoothstep(u_vair.y - 0.8, u_vair.y + 0.5, h)) * (1.0 - 0.55 * u_ash);   // how far the eye sees: nothing in the cloud; the horizon closes in toward the ground; and less far through ash
      vec3 dome = normalize(d + 0.8 * (L - d * dot(L, d)));                          // (its light is the whole sky's, a little brighter from the side the sun is on: so its slopes have a lit side and a dull one)
      col = mix(rock * 1.2 * vec3(1.30, 0.95, 0.62) * lightHere * (0.78 - 0.16 * low) * (0.20 + 0.95 * slope * slope * pow(max(dot(n, dome), 0.0), 2.2)) + show(rock * LAMPL), murk, max(1.0 - exp(-far / see), smoothstep(28.0, 37.0, far))) * mix(vec3(1.0), ASHEN, u_ash);   // (…and wholly lost before where its ground is no longer built: its sight)
      col += fireGlow(u_eye * u_R, ray, far, exp(5.0 * clamp((u_vair.x - h) / (u_vair.x - u_vair.y), 0.0, 1.0) - 5.0), lightHere);
//LAVA2
    }
  }
#ifdef GROUND
  gl_FragColor = vec4(col, 1.0);
#else
  // its edge, softened over a pixel; and what of the picture behind it shows through its dark
  float edge = clamp(u_v.y * facing * facing * 0.5, 0.0, 1.0) * u_k.w;
  float keep = u_v.x * (1.0 - clamp(dot(col, vec3(0.30, 0.50, 0.20)) * 1.6, 0.0, 1.0));
  if (dot(normalize(d - u_eye), u_sunFrom.xyz) > u_sunFrom.w) keep = 0.0;       // (before the sun's face: dark)
  gl_FragColor = vec4(col * edge, edge * (1.0 - keep));
#endif
}`;
// (ship.js's own arithmetic of an eclipse — sunlight(white, place), u_shSun, u_shBy, u_shRed — where it hands it over; else, no eclipses)
const eclipseGlsl = () => tools && tools.eclipse ? tools.eclipse : "vec3 sunlight(vec3 white, vec3 P){ return white; }\n";
// (and the ship's lamps — u_lamp, u_lampTo, lamp(place, normal) — on a world's real ground, close to: LAMPL in the light of each; on the far balls, nothing)
const lampGlsl = () => "#ifdef GROUND\n" + (tools && tools.lamp ? tools.lamp.glsl : "vec3 lamp(vec3 P, vec3 n){ return vec3(0.0); }\n") + "#define LAMPL lamp(v_P, n)\n#else\n#define LAMPL vec3(0.0)\n#endif\n";
const FS = () => "precision highp float;\n" + FS_BODY.replace("//ECLIPSE\n", eclipseGlsl()).replace("//LAMP\n", lampGlsl());
const THUMBS = {   // (made from the brightness planes of terrain/mars.bin and terrain/mercury.bin: 64 x 32 points, a byte each, west to east from longitude -180, north first)
  mars: "p8W5rsa/0endua/NzujczN/h3tWzodHm4cumprPExLnE5e/07/L2+fn38/Dv8PDy7OPe1sbGwr7CxsfF3N7JrltmXVZWX2JfWXJ6goyTjIaDbZd/Z31rZ3B8kbbAzt/izczl5t3h18bFyNDVwbaolIaEdGl0YWVqY1VTbVFHVVZ1Z2xmXWJ6d2qGdGh9fW9xaFtOTkdGSUlLTVFUVVNYX2Z1d2hhYF1bWFlaWlRVU2FmcmNnZ3BzeXaAeZCKk5uPWlteYWNkYmVobnJzdXJucHV1blhKSUlLT05RT1ldXWNjYWBiX1tWVldZWVlaWlRTVVhZWVtcX2RkZGNfaHFnYlRSU1xma2ZpcnVwamdnZ2ltbWpgW1RRT09QT1FUWl9jYWFhYF5aV1JOTk5OTlBOS0tNUFNWVlNWU1ZaWVhYW1hETFBTXV5bXl9jY2VmZ2RjYmBdVk1IRkdEQkBDSE1aXmBbWFZXW11YT01QTkpGQ0JFS0lJTElGR0tMUUxGRUZDTVtiam5ra2ZdZGZqaGVnZ2ZmZGJeXE1FQT48PEBGVF1nZmNjY2NpZ1tRVV1YTkNDQ0ZHSUdGTU5WWVBJSUlPSF9qamppa29zcGltcHV4d3l4dnZvbWpjTUU/P0A9Qk1NWGRpam5nampjW1thZmVdUE9aYmVlX19iZmdmYlxeXFleZWVnZGZreHtzcn2FgXyAgHyAhX52a1NIPT9BQEZSVmFjYltSWVhhZF5UUVFYV19nZWZqa2dmaGlrb2tnY11bVWRmY2ZtdHl8e3uCgoOCg4KBgoN/cWJgTUtKSkpZY1xYU1dfX2VpbW5qWmBdV1xgX2NpaWhmY2Frbm9rZF9UT2FjaGxwc3Z4gIB9goaFhIeGiIeAc2JgXlRTU1NXYV9dV2Bma25tbW5pZWFeX1xhY1hcZ2hnZV1pamxtZ2RkY2FfYmlvbHN1fH9+foaGjI2Ni4mHe3BqVnFoV1VVXWVkZWBrcXJzc3N1cWVrXVxfYGdhW2BlZFxjaWprcWZmZGdlZGdqbHJ3eYGAgIaIiYuKjIyJgnNrcm92dW1rb25qaGVjcHZ4dnV2d3ZqZT88QmBmY19dYl9dZ2poamxmZWRjY2hqbnJ7en2HgoWJioiJjo2Mi4JxanJ6c3N1dHRyZGZgX2t2eXZ8eHl4bVYwKz9dYWFiYF5ZZ2ZnZ2VnVU9gY2doa3B0gXyBgISIh4mNjZCQjI2KfnR1eHZ2end1XFxjYFxlcnV0eXl6eG1VLzM4TWJjZGJjZmhnZWNgXGBjZmhoa2xycHV6fH+Bh4iKkZGQjo2JjIZ5cXN4fHdsa1tiYFVTYHFxdHh7dHVmQy8xP1BbYmNWXmhmZmVlaGpoZmZlaGprcG9wd3l5f4OGiJKTj42DiHqGdW5baXJnZ11NZVdDRUZpanBzd2xtVUI5Nj9OWl9bXVNhZmJXY2dpa2tqamtubnZzcHd2eX2AgIeGjYx+eH5veXtkU09WV1laR1ZOQDo7SVBKWGVwalRLQTg3Nj1DSFxXT1lVUldgaW1tbnBvbGtseHV6eXl1eICCgIOAeXB4dHJpU0c/TV9hX1FRVVJWWlxhYl1aXmFXSUI3OTkxMUVVU1FCP0lRXGBlZ2JlaGdpZXJrbG1rZmVucHV1fXZnZGdrYV1EREhSVl5bTkxWXF5fZmlmYVxaV1ZNREU/ODRBSk9IQUVDPkNMUlJcYmVfZWNjXl9hUklNUE9YX21dTUxNUEtPOT1EQUpUWVRVVVpcW19gXVhLSVJMUktPTEM/SU1NTUxOTUZKQ0JUZGZgZWZfRUVHTkRERkI8Q1plYlhOSkxLUUZCQkRIS09QU1RWWVdXVE9IT1ZhcHNuY19XUlhZWFpVWFlVVlJNVWNnZWRiXktNRz9APT8/SUxbX1tYVVZOVldQTUhHSEtOT1JXW15hYGFkY2VpgYaEg39uZV9kaW1tamloaWtnXFhbX2JoZ2hgX2ZfVlNTU1tbXWRiXVpYXlpbUlBdVFRYW11hZ2dkYmdqbWhpdYGEhYSCfXNpb3FydnZ1dHNzcW5oaWhpbnBwb2lnZmVlZ2BdYmNoZllTW19eYl5kb2phY2doamljYmNma2lsbnV8foGCgH50cnR1dnZ3dXV3dHNzb2tvb25sbmxrYl9gYl5fXldeZ2ZjVVReYWNpa25raGVmZ2ZnZF9eX2JobnF0dHh4dXl1b3JzcnFycm9xdHF0cXJxcnJua2dkZGVlWlhbXllgZWVhaGRdXmJiZWVeXFxbXF9iX19fYV9kaWptb2hmaG9vb25sa2hpb3J3cm9wcm5rZ2xsa2xva2VsamRXU15pZ2ltbmpkYWRnaGlgZGJkZGdmaGloaGdmaW1iaW5vbGxqYGFiY2JhZ3B1dnp1c3JvbmxsbXd0dHBraGJqamxkaXJ3dnJyb3N2c3Z0dXVvb3BtZ2xubWtqam53c29ubW5raWFbXFxgY2xyc3ZwcHV0dHh0c29sb21tcHF6eXp5eH6Dg4N/gYCBfXp3dHNydXRzdXVzc3JwcHB3cnFxcG5ubmxmZGFfXF9jYmFnaWViaW1qcnBqaGZnaGhrbnFycnR2dHZ3eHh+fXl+eHJwc3RzdXd5dnV3dnBycXN1dnRzdXFvaWZlZWRhYF9bXV1eYGNmZmdqaWFhY2VlaGlqamprcYOOlqOpsrfEw7fKz8K/v8axqaqrsKyXiHhycG1ra2toaWtra2tpaGZlZWZlY2JiY2NjYmE=",
  mercury: "UU5RWVZLTVBVTUtUR0RGS05VWFlhY2hjamtoZ2xqXmdybWhgWGB1aksuLkRVfn1qZHKBfHV1c2RaPzkyP15oWWBeYGRyemdcV0VPW1NST1NaX2SCk5qZm4+JgnJubnF5hYeIf4BoWWBiYWlobXh2cnJ1dXt6f3doWV5scnNrZmVZZG1wV09QRT9KUlNabXp7iX13cW12hI+SkJabj5ybnKCajI2QiIKHhX5sXV5zf3qDfH15hoeRhGVVUFRTXVFSTWxxUUZGUGhta3FxaHmUj42SjpSDd4d/iYmEi5CIkZufpqSkk4uRk5uKf4CQi4+MgI6MiIWAbHlpX09aW11VS1thbEpGVV53e3KHe4KUioKGiXVuX0tWUllVZH2JiIiOkI+Yoq+jppqglZmjnqeWkox/g4JmYGpkb2hpXk5cWl9VVVJmT1BgZmh2bWeCgXttYVhhUkpNU115YWxzZXKFi4WGk5yemqSqnY6Rmo6Oj5GUiYteWFVEU2ZzZFleW09PSkdBVUNIQ1xkWFJZgGRZRkhKWlUrMD5oa1h3gFxaZl9/goqRjYJ5iouNl5SGfHaImpF9Z1RJPjlCUkY+RUFCUU5MRE5UU0JcXmZPdm9iXEpBTk1EPTE3QVRUUlVUVV1UYnVwa2RcbrKum6KqlH9qb5aHd1NKTD9GO0JDWl9iX3FjR0ZITFBOTWpqcYpbT1RGTk1HSkZFOkFOTlFRU05MTGhpZG1XYISSmH2bpqOzdniKd3JORkk5REBObHFsgJCSgWBaRU1eUXORk4ZwVFhZVmNwXFNXZGZSYXZtT1pWZWx1klxWS1CCaFlck9imqYmRq6KLZVpVQFJIYHmKjZCWtndlVkBIVEhniXFqbGFNVE9dX11jc2ZUXWVbcIxvWltUYXRLYlZUU1hkTkuApZCEsbm+lId8Yk4/Qm6dqauFf35fSkFKYFZGWU6GaHBadIZ7X2BZXnR4Vlpna2yIf2loUmRWWHlnbEdVWDdBXZN+dm6PrKWVjoZXREJriHmEXoOEW1NXSmRXTXxreWJoYHtxgmtcWWhpYl5XWmZlemxvXWZ1WXlkZHRMRU1jVHljdIqEq6yUh5eOb1ZMS19ja4WKdG1+XU9rbHR4dmhleW19coiFbVdXWFVQaF5md2dtZVt+YGZtjXKIZmNJVHOQZHl7fbusiKOssYFoR0BIWVBfY218e2lmZoKGZ2N3a4ppeXiDf3ByYllVUlRudnRyaFdLV1loZnl2moZ4VUVdmI+IdYGLjYuovr2wcmVSXFFWXGRfW11cXFJwZFpYbIV7eHyJkXt2cHxrUlNdX4psd2lTU2BZWWFtcoBpWVw8ToyyqnxoZnVthY6egWlhUV1ee2xmYWNURUdKZGhjTl5xgJ+XlXhmcnNyZmRXUUlzZmRjZHN/W1hjgYl6YWJdY2Vjko5qVWGEcWJ0kmJxV1VpUmWJZl9jTzUxRF1qV0Nban6ktZR5coFrXGxfVVRleKRXSVhxZ29kWWS8pXVnVlJWZmZrYU9dTWp3lKZ9XmxTU1FjhHxrZDRJQUtPXFpUXV97psKCdImQbm5nXFdseXC5bVlNYVlWT1t3qqh8ZFVGZWNkYFpqW0dfcHyCcFhPZ11NU2VmX3hGOTxKSE9UV2pyXn+cenaKeF97X1tbWUxxbWZcUU5UXlZOanGGdnRiWWppeFtdUFRGUXmHnHFbUldOQkpVZ2JWTC44UklXbVpeWklbYXh2bnJWYmNZUVNUbFteW1BNZWBzcWxRZldmYW9qemNdTTxEO0x+qK56XFpiQDY/REJSU2BYRFBKWYx5VlJRZFVicXaGbX13WmxsWGhYX1tnWV9pkJhxVltqZl9qYllMQk1yYSpWbIN/XE4/MywrNzY7QlZZXU9QS0hfU1tTZnJlYI2mdHGCfVlVWmFaX1JVVEpOYpGYdVhfYnBhQVFHTUNfcUkxRV5VUU5CMCEqLTIzQE5GR1hWZW5SUVV+fH2BcXKBhWBea2JXZlxfWVJZR1BXQzxCSkFHTVNRTlBOSU9VP0E5MyskOzhFOSEoLi47LCw1RkRlQ0FyYU1XWXGBjnZwhnJuc1ZKXF95UkBGQEtUUkE4Rks4TUBCPzpNVU1JUzxBNzUxLScsQDErKDY4QS89XkpCPy84YFJISlFjcnd3XlpWXGNMRUNpkVBCVz9NTEZHR0pZSEI4T0tPWUhAR0tJPDoyTk88JiAmJToqLS04SlA5PD4yN0hKV0tcWV14gHplVl1SRj9BUlNBVWVFQU1UcGFhRDI+PUI+Q0pKVF9mWlFFOkxAPDs4LSYtMDo8Qjg6MjpCMkpWVWVmZmtsfpV8bl5KSEVMYU9EOjlJOEdJTGVtemM/O0tEP0JSS0tgXmBaTU9LYlJNPDg0QjEuP0YtJzdEQVFrbHNwbVlXZ1thbU9PTU1gWX5hVEg6NzBCNkVhZFNNODg2QkJOUVNHUlZeX15UV1xbQzs8ODM8OTdENjVNVWBebGZveGBPYV9aWFFiUUNHRl1QSkE9RTxGSkpLU1BWSjZCRzdCOj9WTk5SUFFYVFpiU0o6SUdGTkRDRkJNYFxWaFdTWGZ1VmFcZlVgZVdRSFhUXVZmZ1tpYFpbcWhoWFhaWllfTmB5cmVUbk9UVFlYUGlTWFBORlpLTlVTSWleW1VWVlprcnN2gm1IPVdNPV1qaHl1c29nbW5uamt/hoyAeH15a3WJnp9SKj49QF9yb2ZZaYCEenJ6fHBdYnU="
};

let P = null, meshBuf = null, idxBuf = null, idxN = 0, thumbs = {};
const m3 = new Float32Array(9);
function compile(gl, type, src){
  const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { console.warn("planets.js: " + gl.getShaderInfoLog(sh)); return null; }
  return sh;
}
function init(gl, t){
  tools = t || null;
  const vs = compile(gl, gl.VERTEX_SHADER, VS), fs = compile(gl, gl.FRAGMENT_SHADER, FS());
  if (!vs || !fs) return false;
  const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, "a_p"); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn("planets.js: " + gl.getProgramInfoLog(p)); return false; }
  P = { p, u: {} };
  for (const n of ["above", "proj", "depth", "ax", "cam", "c", "R", "tex", "sun", "eye", "sunFrom", "shSun", "shBy", "shRed", "k", "m", "v", "px", "vair", "ash", "fire", "fine"]) P.u[n] = gl.getUniformLocation(p, "u_" + n);
  // the ball: a cube blown out to a sphere, each face an even grid of angles — the cube the pictures are laid on
  const n = 48, M = n + 1, v = new Float32Array(6 * M * M * 3), idx = new Uint16Array(6 * n * n * 6);
  const FACES = [[[0, 0, -1], [0, 1, 0], [1, 0, 0]], [[0, 0, 1], [0, 1, 0], [-1, 0, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1], [0, -1, 0]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]]];
  let q = 0, k = 0;
  for (let f = 0; f < 6; f++) {
    const [U, V, N] = FACES[f];
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const ta = Math.tan((i / n - 0.5) * Math.PI / 2), tb = Math.tan((j / n - 0.5) * Math.PI / 2), l = Math.hypot(ta, tb, 1);
      for (let c = 0; c < 3; c++) v[q++] = (U[c] * ta + V[c] * tb + N[c]) / l;
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = f * M * M + j * M + i, b = a + 1, c = a + M, d = c + 1;
      idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
    }
  }
  meshBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
  const was = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
  idxBuf = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); idxN = idx.length;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, was);
  // the small pictures
  gl.activeTexture(gl.TEXTURE0 + UNIT);
  for (const name in THUMBS) {
    const s = atob(THUMBS[name]), px = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) px[i] = s.charCodeAt(i);
    const t = thumbs[name] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 64, 32, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, px);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
  return true;
}
// A planet's real picture, made for the GPU the frame after its data has come (heights and brightness together, as
// /terrain.js packs them: see its grids.rgba).
function realTex(gl, b){
  if (b.tex || !b.terra || !b.terra.grids) return b.tex;
  const g = b.terra.grids.rgba, t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, g.w, g.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, g.data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  b.tex = t; b.texN = [g.n, g.w, g.h];
  return t;
}
// Venus's cloud is in halftone dots whose cells are a set size on the screen: on a small disc only a few cross it,
// and they read as a grid. So from afar it is a smooth banded globe, and the dots come in as it is approached: none
// while its radius is under the first of these shares of the picture's height, all from the second (by its size in
// the picture, not its distance: so at any lens).
const DOTS = [0.22, 0.46];
const order = [], BARE = false;   // (true: Venus without its cloud, its real ground in the sun — to see that its map lies the right way round)
// What a planet's program is told for an eclipse of the planet (ship.js says whether there is one: o.shadeOf), and
// of where the sun is from the eye: all in the axes its pictures are in.
function tellShade(gl, U, b, o, inB){
  const sh = o.shadeOf ? o.shadeOf(b) : null, toS = [o.sun[0] - b.pos[0], o.sun[1] - b.pos[1], o.sun[2] - b.pos[2]], sB = inB(toS);
  if (U.shSun) gl.uniform4f(U.shSun, sB[0], sB[1], sB[2], o.sunR);
  if (U.shBy) { if (sh) { const eB = inB([sh.by.pos[0] - b.pos[0], sh.by.pos[1] - b.pos[1], sh.by.pos[2] - b.pos[2]]); gl.uniform4f(U.shBy, eB[0], eB[1], eB[2], sh.by.R); } else gl.uniform4f(U.shBy, 0, 0, 0, 0); }
  if (U.shRed) gl.uniform1f(U.shRed, sh ? sh.red : 0);
  if (U.sunFrom) { const f = inB([o.sun[0] - o.eye[0], o.sun[1] - o.eye[1], o.sun[2] - o.eye[2]]), l = len(f); gl.uniform4f(U.sunFrom, f[0] / l, f[1] / l, f[2] / l, Math.cos(Math.asin(Math.min(1, o.sunR / l)))); }
}
function draw(gl, o){
  if (!P || !o.list.length) return;
  const cam = o.cam, eye = o.eye, tanX = 1 / o.proj[0], tanY = (1 + Math.abs(o.proj[2])) / o.proj[1], cone = Math.atan(Math.hypot(tanX, tanY));
  order.length = 0;
  for (const b of o.list) {
    const c = [b.pos[0] - eye[0], b.pos[1] - eye[1], b.pos[2] - eye[2]], far = len(c), R = b.R + b.deck;
    const off = Math.acos(clamp((c[0] * cam[6] + c[1] * cam[7] + c[2] * cam[8]) / far, -1, 1));
    if (far > R && off > cone + Math.asin(R / far) + 0.02) continue;          // out of the frame
    order.push({ b, c, far });
  }
  if (!order.length) return;
  order.sort((p, q) => q.far - p.far);
  gl.useProgram(P.p);
  gl.uniform4f(P.u.proj, o.proj[0], o.proj[1], o.proj[2], 1); gl.uniform2f(P.u.depth, o.depth[0], o.depth[1]);
  gl.uniformMatrix3fv(P.u.cam, false, cam);
  gl.uniform1i(P.u.tex, UNIT);
  gl.activeTexture(gl.TEXTURE0 + UNIT);
  gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const wasIdx = gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE);
  const pxPerRad = 0.5 * o.size[1] * o.proj[1], cell = Math.max(o.size[1] / 208, 2);   // (208 cells to the height of the picture: the clouds' own halftone)
  for (const { b, c, far } of order) {
    if (b.self) { b.self(gl, o, c, far, pxPerRad); gl.useProgram(P.p); gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); continue; }   // (one of Mars's moons: it draws itself)
    const X = b.ax[0], Y = b.ax[1], Z = b.ax[2];
    m3[0] = X[0]; m3[1] = X[1]; m3[2] = X[2]; m3[3] = Y[0]; m3[4] = Y[1]; m3[5] = Y[2]; m3[6] = Z[0]; m3[7] = Z[1]; m3[8] = Z[2];
    gl.uniformMatrix3fv(P.u.ax, false, m3);
    gl.uniform3f(P.u.c, c[0], c[1], c[2]);
    // in the axes its pictures are in (its own, with z turned about): the sun, and the eye
    const toS = [o.sun[0] - b.pos[0], o.sun[1] - b.pos[1], o.sun[2] - b.pos[2]], sd = len(toS);
    const inB = v => [dot(v, X), dot(v, Y), -dot(v, Z)], sB = inB(toS), eB = inB(c);
    gl.uniform4f(P.u.sun, sB[0] / sd, sB[1] / sd, sB[2] / sd, Math.asin(Math.min(1, o.sunR / sd)));
    tellShade(gl, P.u, b, o, inB);
    // how much of what is behind it is light in front of it: the Earth's sky by day; and, out of the air, the sun's glare close by the sun
    const toSunEye = [o.sun[0] - eye[0], o.sun[1] - eye[1], o.sun[2] - eye[2]], se = len(toSunEye);
    const apart = Math.acos(clamp(dot(toSunEye, c) / (se * far), -1, 1)), sunWide = Math.asin(Math.min(1, o.sunR / se));
    const near = far < 8 * b.R, glare = (o.glare || 0) * Math.exp(-Math.max(apart - sunWide, 0) / 0.09);
    const veil = near ? 0 : clamp(Math.max(o.veil || 0, glare), 0, 1);
    gl.depthMask(near || (far < se && apart < sunWide + Math.asin(Math.min(1, (b.R + b.deck) / far))));   // (…and one that stands before the sun's face is solid there)
    const Rpx = pxPerRad * Math.asin(Math.min(1, b.R / Math.max(far, b.R))) , inside = b.deck && far < b.R + b.deck;
    const real = realTex(gl, b), want = real ? sstep(70, 130, Rpx) : 0;                 // how much of its real picture is wanted: none while it is small in the view
    if (b.kind === 1) {
      const Ro = b.R + b.deck, high = far - b.R;         // the top of its air; and the eye's height over its ground
      if (inside && ground && b.terra && !b.vents) ground.findVents(b, SPEC.find(q => q.name === b.name));   // (its volcanoes: found once, when its heights are there and the eye is in its air)
      const ash = inside && ground && ground.ashAt ? ground.ashAt(b, [-eB[0], -eB[1], -eB[2]]) : 0;
      gl.uniform1f(P.u.ash, ash);
      gl.uniform1f(P.u.fine, sstep(DOTS[0], DOTS[1], Rpx / o.size[1]));
      if (ground && ground.fires) gl.uniform4fv(P.u.fire, ground.fires(b, [-eB[0], -eB[1], -eB[2]], o.time, sB, sd));
      const floor = bare => {
        gl.uniform4f(P.u.vair, b.cloud[1], b.cloud[0], 0, high);
        gl.bindTexture(gl.TEXTURE_2D, real || null);
        if (real) { gl.uniform4f(P.u.m, b.texN[0], b.texN[1], b.texN[2], b.relief); gl.uniform3f(P.u.above, b.above[0], b.above[1], b.above[2]); }
        one(gl, b, eB, b.R, 3, real ? 1 : 0, 1, bare ? veil : 0, Rpx, 1, cell, o.time, bare);
      };
      if (BARE) { floor(1); continue; }
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.uniform4f(P.u.vair, (b.R + b.cloud[1]) / Ro, (b.R + b.cloud[0]) / Ro, b.haze / Ro, high);
      if (!inside && far < Ro + 3) one(gl, b, eB, Ro, 4, 0, 1, veil, Rpx, -1, cell, o.time, 0);   // (just over the top of its air: the far side of the ball — the near side is by now within reach of the camera's near plane, which cut a dark hole in it, and it hid the ship, which is under it before the camera is)
      else if (!inside) one(gl, b, eB, Ro, 1, 0, 1, veil, Rpx, 1, cell, o.time, 0);
      else {                                           // in its air: the haze, the cloud or the murk all round; and, from under its cloud's top, its ground
        gl.depthMask(false); one(gl, b, eB, Ro, 4, 0, 1, 0, Rpx, -1, cell, o.time, 0);
        gl.depthMask(true); if (high < b.cloud[0] + 0.6 && o.grounded !== b) floor(0);          // (in the cloud itself nothing is seen of it)
        if (high < b.cloud[0] + 0.6 && ground && ground.paintVents && ground.paintVents(gl, b, { proj: o.proj, depth: o.depth, cam, ax: m3, c, sun: [sB[0] / sd, sB[1] / sd, sB[2] / sd], eye: [-eB[0], -eB[1], -eB[2]], fwd: inB([cam[6], cam[7], cam[8]]), high, cell, time: o.time, ash })) {
          // (its volcanoes: plumes of ash and their glow, in a program of their own — then back to this one)
          gl.useProgram(P.p); gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true);
        }
      }
      continue;
    }
    if (want < 1) { gl.bindTexture(gl.TEXTURE_2D, thumbs[b.name]); one(gl, b, eB, b.R, b.kind, 0, 1, veil, Rpx, 1, cell, o.time, 0); }
    if (want > 0) {
      gl.bindTexture(gl.TEXTURE_2D, real);
      gl.uniform4f(P.u.m, b.texN[0], b.texN[1], b.texN[2], b.relief); gl.uniform3f(P.u.above, b.above[0], b.above[1], b.above[2]);
      one(gl, b, eB, b.R, b.kind, 1, want, veil, Rpx, 1, cell, o.time, 0);
    }
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wasIdx);
  gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0);
}
function one(gl, b, eB, R, kind, real, share, veil, Rpx, side, cell, time, bare){
  gl.uniform1f(P.u.R, R);
  gl.uniform3f(P.u.eye, eB[0] / -R, eB[1] / -R, eB[2] / -R);            // (eB: the planet from the eye; so the eye from the planet, in radii)
  gl.uniform4f(P.u.k, kind, real, real ? 1 : 0, share);
  gl.uniform4f(P.u.v, veil, Math.max(Rpx, 1), time, side);
  gl.uniform2f(P.u.px, cell, bare);
  gl.drawElements(gl.TRIANGLES, idxN, gl.UNSIGNED_SHORT, 0);
}

window.planetsFx = { worlds, init, draw, spec: SPEC, made, late, station, ground: () => ground };   // (ground: for tests)
})();
