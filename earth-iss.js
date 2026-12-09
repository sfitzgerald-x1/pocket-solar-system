// The International Space Station, going round the Earth: fetched a second after the game has begun and not
// with the page (see /planets.js: station), so the opening waits for none of it.
//
// ── What is real, and what is not ───────────────────────────────────────────────────────────────────────────
// ITS SHAPE is made by hand here, in boxes, eight-sided tubes and flat sheets (some 1,200 flat faces, no picture and
// nobody's model), from its published sizes (NASA, "International Space Station Facts and Figures"): 109 m from wing
// tip to wing tip along the truss, the truss itself 94 m, 73 m across a pair of solar wings, each of the eight wings
// 34 m by 12 m, the pressurised modules some 67 m from end to end and under the truss. The wings are blue where the
// cells are and gold behind, and all eight are turned about the truss to face the sun, as the real ones are; the
// big radiators hang aft, white. It flies as the real one does: the truss across the way it goes, the modules along
// it, the same side always down.
// ITS ORBIT is tilted 51.6 degrees to the equator, as the real one is, and it goes round the way the Earth turns.
// ITS HEIGHT is not real, and cannot be: 400 km is a sixteenth of the Earth's radius, which on this pocket Earth
// would be inside the air. It is UP units over the sea, clear of the air and above the orbit the autopilot parks
// ships in, and goes round at the speed honest gravity gives there: once in about a minute and a half, three and a
// half times in one of this Earth's days (the real one: about sixteen).
// ITS SIZE is not real either: to scale it would be a thousandth of a unit. It is SIZE units from wing tip to wing
// tip — the ship, 0.2 wide, beside it as a Space Shuttle orbiter was beside the real one.
// It passes through the Earth's shadow on every round. There it is dark but for a little of the night Earth's glow,
// its lit windows and three steady lamps (red to port, green to starboard, white astern); none of those shows in
// sunlight. Nothing here is solid: the ship passes through.
//
// To the flight model it is a world like Mars's moons (/planets-moons.js): no pull of its own, and a small sphere
// (reach) inside which a ship is carried along with it, so that a ship brought to rest beside it stays beside it.
// The autopilot is sent to it as to one of those moons: it waits ahead of the station under its track, sets off as
// the station comes up behind, and hands the ship back at rest beside it.
window.earthIss = function (K) {
  "use strict";
  const { len, dot, clamp, sstep, head, frame, earth, compile, lamp } = K;
  const RAD = Math.PI / 180;
  const SIZE = 0.9;                 // from wing tip to wing tip, units
  const UP = 40;                    // how high over the sea it goes round, units
  const TILT = 51.6 * RAD;          // its orbit's, to the equator
  const NODE = 228 * RAD;           // where its orbit crosses the equator going north: this far round from under the sun, the way the Earth turns
  const AT0 = 51 * RAD;             // where on its orbit it is at time 0: this far on from that crossing. (The two are chosen against the game's
                                    // untouched opening: under the horizon for its first half minute, then a pass high overhead in sunlight; and so
                                    // that it has night on every round.)
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  // ── The model: metres; x along the truss, y up (away from the Earth), z the way it flies ──
  // Each corner: its place, and what kind of face it is on — 0 a plain one; 1 one that turns with the wings; 2 a
  // solar sheet that does not turn (blue above, gold below); 3 a wing's own sheet (blue toward the sun).
  const P = [], C = [];
  const WHITE = [0.72, 0.73, 0.74], TRUSS = [0.36, 0.37, 0.40], TRUSS2 = [0.46, 0.47, 0.49], DARK = [0.08, 0.09, 0.11], GOLD = [0.55, 0.34, 0.10], BLUE = [0.035, 0.06, 0.20], PALE = [0.80, 0.80, 0.76], OLIVE = [0.50, 0.52, 0.47];
  let kind = 0;
  const tri = (a, b, c, col) => { for (const p of [a, b, c]) { P.push(p[0], p[1], p[2], kind); C.push(col[0] * 255, col[1] * 255, col[2] * 255, 255); } };
  const quad = (a, b, c, d, col) => { tri(a, b, c, col); tri(a, c, d, col); };
  const box = (c, s, col) => {
    const v = []; for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) v.push([c[0] + i * s[0] / 2, c[1] + j * s[1] / 2, c[2] + k * s[2] / 2]);
    for (const f of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) quad(v[f[0]], v[f[1]], v[f[2]], v[f[3]], col);
  };
  // a tube of n sides from a to b, which differ along one axis; its ends closed (cap: their colour, if another)
  const tube = (a, b, r, col, cap) => {
    const n = 8, ax = [0, 1, 2].reduce((m, i) => Math.abs(b[i] - a[i]) > Math.abs(b[m] - a[m]) ? i : m, 0), u = (ax + 1) % 3, w = (ax + 2) % 3;
    const ring = p => { const o = []; for (let k = 0; k < n; k++) { const q = p.slice(), t = 2 * Math.PI * (k + 0.5) / n; q[u] += r * Math.cos(t); q[w] += r * Math.sin(t); o.push(q); } return o; };
    const A = ring(a), B = ring(b);
    for (let k = 0; k < n; k++) { const j = (k + 1) % n; quad(A[k], B[k], B[j], A[j], col); tri(a, A[k], A[j], cap || col); tri(b, B[k], B[j], cap || col); }
  };
  // a thin sheet about c: two of sx, sy, sz are its sides and the third is 0
  const sheet = (c, sx, sy, sz, col) => {
    const e = [[-1, -1], [1, -1], [1, 1], [-1, 1]], v = e.map(([i, j]) => sy === 0 ? [c[0] + i * sx / 2, c[1], c[2] + j * sz / 2] : sx === 0 ? [c[0], c[1] + i * sy / 2, c[2] + j * sz / 2] : [c[0] + i * sx / 2, c[1] + j * sy / 2, c[2]]);
    quad(v[0], v[1], v[2], v[3], col);
  };
  // the truss: eleven lengths in a row, 94 m, two greys by turns so that its length is read
  { const xs = [-47, -40, -33, -24, -14, -5, 5, 14, 24, 33, 40, 47]; for (let i = 0; i < 11; i++) box([(xs[i] + xs[i + 1]) / 2, 0, 0], [xs[i + 1] - xs[i] - 0.5, 3.6, 4.2], i % 2 ? TRUSS : TRUSS2); }
  for (const side of [-1, 1]) {
    tube([side * 23.2, 0, 0], [side * 24.8, 0, 0], 3.4, DARK);                               // the joint the outer truss turns on
    for (const x of [33.5, 47.5]) {                                                          // outboard of it: two pairs of wings
      kind = 1; tube([side * x, 0, 0], [side * (x + 1.5), 0, 0], 1.6, GOLD);
      for (const d of [-1, 1]) {
        kind = 1; box([side * (x + 0.75), d * 19.5, 0], [0.5, 35, 0.5], TRUSS);               // a wing's mast
        kind = 3; for (const h of [-1, 1]) sheet([side * (x + 0.75) + h * 3.2, d * 20, 0], 5.4, 34, 0, BLUE);   // …and its two blankets
      }
    }
    kind = 1; sheet([side * 37.5, -8.5, -2.4], 3.4, 13, 0, PALE);                             // the wings' own radiator
    kind = 0; for (const x of [11.5, 15, 18.5]) sheet([side * x, 0, -14.5], 3.2, 0, 23, PALE);   // the main radiators: three sheets a side, aft of the truss
  }
  // the pressurised modules, under the truss, in a line fore and aft; then those berthed to their sides
  { const y = -4.4;
    tube([0, y, 25.0], [0, y, 32.0], 2.2, WHITE);                                             // Harmony, at the front
    tube([0, y, 16.0], [0, y, 24.5], 2.15, WHITE, TRUSS);                                     // Destiny, the laboratory
    tube([0, y, 9.5], [0, y, 15.5], 2.2, WHITE);                                              // Unity
    tube([0, y, 7.0], [0, y, 9.5], 1.1, DARK);                                                // the adapter between the two halves
    tube([0, y, -5.5], [0, y, 7.0], 2.05, OLIVE, TRUSS);                                      // Zarya
    tube([0, y, -19.5], [0, y, -6.0], 2.05, OLIVE, TRUSS);                                    // Zvezda
    tube([0, y, -26.5], [0, y, -19.5], 1.3, TRUSS);                                           // a ship docked at the stern
    kind = 2; sheet([0, y, -23.0], 10.5, 0, 1.8, BLUE); sheet([0, y, -13.0], 29.0, 0, 2.6, BLUE); kind = 0;   // its small panels; and Zvezda's own
    tube([0, y - 2.2, 12.5], [0, y + 4.4, 12.5], 1.2, TRUSS);                                 // what carries the truss
    tube([2.2, y, 28.5], [9.2, y, 28.5], 2.2, WHITE, TRUSS);                                  // Columbus, to starboard of Harmony
    tube([-13.4, y, 28.5], [-2.2, y, 28.5], 2.2, WHITE, TRUSS);                               // Kibo, to port
    box([-12.0, y + 0.2, 33.2], [5.0, 2.6, 5.0], GOLD);                                       // …its outside platform
    tube([-11.0, y + 2.2, 28.5], [-11.0, y + 6.4, 28.5], 1.6, WHITE);                         // …and its store room
    tube([-9.0, y, 12.5], [-2.2, y, 12.5], 2.2, WHITE, TRUSS);                                // Tranquility, to port of Unity
    tube([-6.5, y - 3.6, 12.5], [-6.5, y - 2.2, 12.5], 1.4, DARK);                            // the cupola, looking down
    tube([2.2, y, 12.5], [7.8, y, 12.5], 1.9, WHITE, TRUSS);                                  // the airlock, to starboard
    tube([0, y - 8.6, 27.5], [0, y - 2.2, 27.5], 1.9, WHITE, TRUSS);                          // a store module, under the front
    tube([0, y + 2.2, 29.5], [0, y + 9.0, 29.5], 1.85, TRUSS, DARK);                          // a ship docked on top of Harmony
    tube([0, y - 15.0, -15.5], [0, y - 2.0, -15.5], 2.0, OLIVE, TRUSS);                       // Nauka, under Zvezda
    kind = 2; sheet([0, y - 9.5, -15.5], 22.0, 0, 2.4, BLUE); kind = 0;                       // …its panels
    tube([0, y + 2.0, -15.5], [0, y + 6.0, -15.5], 1.3, OLIVE);                               // a small docking module on top
    tube([0, y - 8.5, 1.0], [0, y - 2.0, 1.0], 1.2, OLIVE);                                   // …and one under Zarya
    tube([0, y - 15.5, 1.0], [0, y - 8.5, 1.0], 1.3, TRUSS);                                  // with a ship on it
    tube([-3.0, 2.0, 2.0], [-3.0, 9.5, 2.0], 0.35, TRUSS); tube([-3.0, 9.5, 2.0], [-9.5, 9.5, 2.0], 0.35, TRUSS);   // the arm
    // Its windows (kind 5): small panes lying on the modules' flat sides, the hull's own colour — so that by day they
    // are not seen at all — and lit from within while the station is in the Earth's shadow. Larger than true ones,
    // which at this size would be under a pixel.
    kind = 5;
    const W = 1.4, H = 0.9, flat = r => 0.924 * r + 0.04;                                    // (flat: how far out the side of an eight-sided tube lies, and a hair more)
    const sides = (r, zs, col) => { for (const z of zs) for (const sx of [-1, 1]) sheet([sx * flat(r), y, z], 0, H, W, col); };
    sides(2.15, [18, 20.5, 23], WHITE); sides(2.05, [-3, 0.5, 4], OLIVE); sides(2.05, [-18, -10.5, -8], OLIVE);   // Destiny, Zarya, Zvezda
    for (const x of [4.2, 7.2, -5, -8, -11]) sheet([x, y, 28.5 + flat(2.2)], W, H, 0, WHITE);  // Columbus and Kibo, looking forward
    for (const x of [-4.2, -7]) sheet([x, y, 12.5 - flat(2.2)], W, H, 0, WHITE);               // Tranquility, looking aft
    for (const yy of [y - 6, y - 11]) for (const sx of [-1, 1]) sheet([sx * flat(2.0), yy, -15.5], 0, W, H, OLIVE);   // Nauka
    sheet([-6.5, y - 3.64, 12.5], 1.9, 0, 1.9, DARK);                                         // the cupola's panes, as one, looking down
    kind = 0;
  }
  const FACES = P.length / 4, SPAN = 108.3;            // (SPAN: how long the model is, wing tip to wing tip, metres)
  P.push(0, 0, 0, 4); C.push(255, 255, 255, 255);      // one more corner, drawn as a point: its light, from far off
  // …and three more, its lamps (kind 6), lit only in the Earth's shadow and steady: red at the port end of the truss,
  // green at the starboard end, white at the stern, as a ship carries them.
  for (const [x, y, z, col] of [[-49.6, 0, 0, [255, 44, 30]], [49.6, 0, 0, [44, 255, 84]], [0, -4.4, -27.3, [255, 244, 220]]]) { P.push(x / SPAN, y / SPAN, z / SPAN, 6); C.push(col[0], col[1], col[2], 255); }
  for (let i = 0; i < FACES; i++) { P[4 * i] /= SPAN; P[4 * i + 1] /= SPAN; P[4 * i + 2] /= SPAN; }   // (the model: 1 from wing tip to wing tip)

  const VS = "attribute vec4 a_p; attribute vec3 a_c;\nuniform mat3 u_ax, u_cam; uniform vec3 u_c; uniform vec4 u_w, u_n;\nvarying vec3 v_p, v_c; varying float v_k;\n" + head
    + "void main(){\n"
    + "  vec3 p = a_p.xyz; float turns = step(0.5, mod(a_p.w, 2.0)) * step(a_p.w, 3.5);\n"                 // (kinds 1 and 3: with the wings, about the truss)
    + "  p.yz = mix(p.yz, vec2(p.y * u_w.x - p.z * u_w.y, p.y * u_w.y + p.z * u_w.x), turns);\n"
    + "  v_p = p * u_w.z; v_c = a_c; v_k = a_p.w;\n"
    + "  gl_Position = project((u_c + u_ax * p * u_w.z) * u_cam); gl_PointSize = a_p.w > 5.5 ? u_n.z : u_w.w;\n"
    + "}";
  // Its faces, each flat: lit by the sun (u_l.x: how much of the sun the Earth leaves it), from below by the
  // Earth's day (u_l.y), and a very little everywhere (u_l.w). u_m.xy: the way the wings' cells face; u_m.z: how bright it is shown; u_m.w: 1 where it is
  // drawn as a thing in front of what is behind it — and 0 from inside the Earth's air, where only its light is
  // laid on the sky, as a star's is, so that its unlit side darkens nothing. u_l.z: its light as a point, from far.
  // In the Earth's shadow (u_n: x, how much of it a thing seen from space is in; y, the same for its windows and its
  // lamps wherever it is seen from; z, a lamp's size; w, a lamp's strength) it would be black on black. There it has
  // a little of the night Earth's glow on it, most from below; its windows are lit; and its three lamps burn. None of
  // that is there in sunlight.
  const FS = "#extension GL_OES_standard_derivatives : enable\nprecision highp float;\nuniform vec3 u_sun, u_down, u_eye; uniform vec4 u_l, u_m, u_n;\nvarying vec3 v_p, v_c; varying float v_k;\n" + (lamp ? lamp.glsl : "vec3 lamp(vec3 P, vec3 n){ return vec3(0.0); }\n")
    + "void main(){\n"
    + "  if (v_k > 5.5) { vec2 d = gl_PointCoord * 2.0 - 1.0; float r2 = dot(d, d); gl_FragColor = vec4(v_c * (exp(-r2 * 8.0) + 0.30 * exp(-r2 * 2.2)) * (1.0 - smoothstep(0.7, 1.0, r2)) * u_n.w, 0.0); return; }\n"
    + "  if (v_k > 3.5 && v_k < 4.5) { vec2 d = gl_PointCoord * 2.0 - 1.0; float r2 = dot(d, d); gl_FragColor = vec4(vec3(1.0, 0.95, 0.86) * (exp(-r2 * 9.0) + 0.22 * exp(-r2 * 2.5)) * (1.0 - smoothstep(0.7, 1.0, r2)) * u_l.z, 0.0); return; }\n"
    + "  vec3 n = normalize(cross(dFdx(v_p), dFdy(v_p)));\n"
    + "  if (dot(n, u_eye - v_p) < 0.0) n = -n;\n"                                                             // (the side of the face that is seen)
    + "  vec3 c = v_c;\n"
    + "  if (v_k > 1.5 && dot(n, v_k > 2.5 ? vec3(0.0, u_m.x, u_m.y) : vec3(0.0, 1.0, 0.0)) < 0.0) c = vec3(0.42, 0.24, 0.07);\n"   // (a solar sheet from behind: gold)
    + "  vec3 light = vec3(1.62, 1.54, 1.42) * pow(max(dot(n, u_sun), 0.0), 0.70) * u_l.x + vec3(0.16, 0.22, 0.32) * u_l.y * max(dot(n, u_down), 0.0) + u_l.w + lamp(v_p, n)\n"
    + "    + u_n.x * (vec3(0.034, 0.038, 0.048) + vec3(0.030, 0.040, 0.060) * max(dot(n, u_down), 0.0));\n"
    + "  gl_FragColor = vec4(pow(c * light, vec3(0.4545)) * u_m.z + step(4.5, v_k) * u_n.y * vec3(1.0, 0.80, 0.50), u_m.w);\n"
    + "}";
  let prog = null, buf = null, cbuf = null;
  function ready(gl){
    if (prog !== null) return prog;
    prog = false;
    if (!gl.getExtension("OES_standard_derivatives")) return prog;
    const vs = compile(gl, gl.VERTEX_SHADER, VS), fs = compile(gl, gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return prog;
    const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.bindAttribLocation(p, 0, "a_p"); gl.bindAttribLocation(p, 1, "a_c"); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn("earth-iss.js: " + gl.getProgramInfoLog(p)); return prog; }
    prog = { p, u: {} };
    for (const n of ["proj", "depth", "ax", "cam", "c", "w", "n", "sun", "down", "eye", "l", "m", "lamp", "lampTo", "lampUp"]) prog.u[n] = gl.getUniformLocation(p, "u_" + n);
    buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(P), gl.STATIC_DRAW);
    cbuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, cbuf); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(C), gl.STATIC_DRAW);
    return prog;
  }
  // Its orbit: a circle round the Earth's middle. w: the axis the Earth turns about; e1: toward the sun, in the
  // equator; N: where the orbit crosses the equator going north; Q: a quarter of a round on from there.
  const w = norm(earth.spin), e1 = norm([0, 1, 2].map(i => frame.toSun[i] - w[i] * dot(frame.toSun, w))), e2 = cross(w, e1);
  const N = [0, 1, 2].map(i => Math.cos(NODE) * e1[i] + Math.sin(NODE) * e2[i]), wN = cross(w, N), Q = [0, 1, 2].map(i => Math.cos(TILT) * wN[i] + Math.sin(TILT) * w[i]), across = cross(N, Q);
  const a = earth.R + UP, n = Math.sqrt(earth.mu / (a * a * a)), R = 0.5 * SIZE, m3 = new Float32Array(9);
  const b = {
    name: "iss", label: "SPACE STATION", the: "THE SPACE STATION", R, g: 0, mu: 0, of: earth,   // (mu 0: it has no pull to speak of)
    track: a, round: 2 * Math.PI / n,
    seen: 300,                                            // how near the Earth's middle the ship must be for it to be offered at all (to T, to a click, as a mark): further off it is under three pixels wide
    circle: true,                                         // it goes round its world close in, on a tight circle: X held on it from outside its hold gives the ship a round orbit like its own, at the ship's height (ship.js, roundWith)
    rounds: 2,                                            // the autopilot meets it on its track as it meets a planet's moon (ship.js, meet): the place it waits at may be looked for a second time round
    ghost: true,                                          // nothing strikes it, steers round it or is warned of it
    pos: [0, 0, 0], vel: [0, 0, 0], acc: [0, 0, 0], ax: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], spin: across.map(v => v * n),
    top: 0, sight: null, air: 0, fly: false, ball: true, deck: 0, kind: 0, solid: false, pieces: null, todo: 0, rise: 0, eye: [0, 0, 0],
    reach: [3.5, 4.5], fade: 4, hold: 3.5, up: 2.5 - R, clear: 0, cruise: null,   // (its small sphere: inside its hold the ship is carried along with it, wholly; from there to 4.5 off, less and less. A ship in the autopilot's orbit round the Earth, 6 lower, never comes into it)
    veiled: null, hid: null, vent: null, airAt: null,
    land: () => -R,                                       // (not solid: there is no ground of its to meet)
    program(){ return null; }, paint(){},
    move(t){
      const u = AT0 + n * t, c = Math.cos(u), s = Math.sin(u), X = b.ax[0], Y = b.ax[1], Z = b.ax[2];
      for (let i = 0; i < 3; i++) {
        const out = c * N[i] + s * Q[i], on = c * Q[i] - s * N[i];        // from the Earth to it; and the way it goes
        b.pos[i] = earth.pos[i] + a * out; b.vel[i] = earth.vel[i] + a * n * on; b.acc[i] = -n * n * a * out;
        Y[i] = out; Z[i] = on; X[i] = across[i];                            // up; the way it flies; and along the truss, to starboard
      }
    },
    wake(){},
    // Drawn by itself (see /planets.js: draw): c, it from the eye; far, how far; pxPerRad, pixels to a radian there.
    self(gl, o, c, far, pxPerRad){
      if (far > 2.4 * b.seen) return;                     // (a point too faint to be worth drawing)
      const G = ready(gl);
      if (!G) return;
      const X = b.ax[0], Y = b.ax[1], Z = b.ax[2], inB = v => [dot(v, X), dot(v, Y), dot(v, Z)];
      const toS = [o.sun[0] - b.pos[0], o.sun[1] - b.pos[1], o.sun[2] - b.pos[2]], sd = len(toS), sB = inB(toS).map(v => v / sd);
      const q = [b.pos[0] - earth.pos[0], b.pos[1] - earth.pos[1], b.pos[2] - earth.pos[2]], qd = len(q);
      const es = [o.sun[0] - earth.pos[0], o.sun[1] - earth.pos[1], o.sun[2] - earth.pos[2]], ed = len(es), z = -dot(q, es) / ed, off = Math.sqrt(Math.max(qd * qd - z * z, 0)), pen = Math.max(z, 0) * o.sunR / ed + 0.2;
      const lit = z > 0 ? sstep(earth.R - pen, earth.R + pen, off) : 1;                       // the Earth's shadow: all of the sun, or what the Earth's edge leaves of it
      const shine = 0.9 * (earth.R / qd) * (earth.R / qd) * (0.5 + 0.5 * dot(q, es) / (qd * ed));   // the Earth's light on it from below: by how wide the Earth is from it, and how much of the Earth's day is under it
      const ev = [o.eye[0] - earth.pos[0], o.eye[1] - earth.pos[1], o.eye[2] - earth.pos[2]], el = len(ev), out = sstep(10, 26, el - earth.R);   // (out: 0 with the eye inside the Earth's air, 1 above it)
      if (out < 1) { const t = -(ev[0] * c[0] + ev[1] * c[1] + ev[2] * c[2]) / (far * far); if (t > 0 && t < 1 && Math.hypot(ev[0] + c[0] * t, ev[1] + c[1] * t, ev[2] + c[2] * t) < earth.R) return; }   // (from inside the air, and under the horizon: the Earth is in the way, and nothing of it is laid on the sky)
      const gain = out + (1 - out) * (1 - 0.5 * (o.veil || 0) * sstep(0.05, 0.5, dot(ev, es) / (el * ed)));   // (from the ground with the sun well up, paler: as the Moon is by day)
      const k = o.size[1] / 800, Rpx = pxPerRad * Math.asin(Math.min(1, R / Math.max(far, R))) / k;   // (Rpx: half its width in the picture, as pixels of a picture 800 high)
      const toEye = [-c[0] / far, -c[1] / far, -c[2] / far], face = 0.5 + 0.5 * dot(toEye, toS) / sd;   // (face: how much of its lit side is turned to the eye)
      const night = 1 - lit;                              // how far into the Earth's shadow it is
      const point = (lit * Math.min(0.03 + 2.2 * Math.pow(face, 1.5), 1.3) * gain + night * 0.2) * (1 - sstep(7, 24, Rpx));   // (in the Earth's shadow, from far off or from the ground at night: a faint steady light, its lamps')       // its light as a point: from far off, and gone as it grows into a thing. (Seen toward the sun it shows its unlit side, and next to none)
      const fy = sB[1], fz = sB[2], fl = Math.hypot(fy, fz) || 1;                               // the wings' cells: turned about the truss to the sun
      gl.useProgram(G.p);
      gl.uniform4f(G.u.proj, o.proj[0], o.proj[1], o.proj[2], 1); gl.uniform2f(G.u.depth, o.depth[0], o.depth[1]); gl.uniformMatrix3fv(G.u.cam, false, o.cam);
      m3[0] = X[0]; m3[1] = X[1]; m3[2] = X[2]; m3[3] = Y[0]; m3[4] = Y[1]; m3[5] = Y[2]; m3[6] = Z[0]; m3[7] = Z[1]; m3[8] = Z[2];
      gl.uniformMatrix3fv(G.u.ax, false, m3); gl.uniform3f(G.u.c, c[0], c[1], c[2]);
      gl.uniform4f(G.u.w, fz / fl, -fy / fl, SIZE, Math.max(5, 2.6 * Rpx) * k);
      gl.uniform3f(G.u.sun, sB[0], sB[1], sB[2]); gl.uniform3f(G.u.down, 0, -1, 0);
      const eB = inB(toEye); gl.uniform3f(G.u.eye, eB[0] * far, eB[1] * far, eB[2] * far);
      gl.uniform4f(G.u.n, night * out, night, clamp(3 + 0.07 * Rpx, 3, 13) * k, night * (1 - sstep(60, 140, far)));
      gl.uniform4f(G.u.l, lit, shine * out, point, 0.004 * out); gl.uniform4f(G.u.m, fy / fl, fz / fl, gain, out);   // (from inside the air only the sun's own light on it is laid on the sky: what the Earth lights of it, and its dark side, are not)
      if (G.u.lamp) { if (lamp) lamp.tell(gl, G.u, b.pos, inB, R, 2); else gl.uniform4f(G.u.lamp, 0, 0, 0, 0); }   // (the ship's lamps, to a ship beside it in the Earth's shadow: see ship.js)
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, cbuf); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.UNSIGNED_BYTE, true, 4, 0);
      gl.depthMask(far < 80); if (out >= 1) gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLES, 0, FACES);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      if (point > 0.004) gl.drawArrays(gl.POINTS, FACES, 1);
      if (night > 0.02 && far < 140) gl.drawArrays(gl.POINTS, FACES + 1, 3);   // its lamps
      gl.disableVertexAttribArray(1);
    },
  };
  return b;                                             // (not put on its orbit here: the game's clock is not this file's to know — ship.js does that as it takes it in)
};
