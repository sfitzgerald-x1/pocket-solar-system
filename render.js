// The flight page's renderer. The sky also runs alone, with no frame targets or quality settings.
(function () {
"use strict";
const levels = ["auto", "cinematic", "balanced", "performance"];
const key = "pocket-solar-system.graphics";
const query = new URLSearchParams(location.search);
let saved, savedBlur;
try { saved = localStorage.getItem(key); savedBlur = localStorage.getItem(key + ".blur"); } catch (_) { /* storage can be disabled */ }
const preference = [query.get("quality"), saved, "auto"].find(x => levels.includes(x));
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const mobile = matchMedia("(pointer: coarse)").matches;
const small = navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 2;
const initial = preference === "auto" ? (small ? 3 : mobile ? 2 : 1) : levels.indexOf(preference);
const quality = { preference, level: levels[initial], post: false, blur: (query.get("blur") || savedBlur) !== "off" };

// Hysteresis over whole frames. Ignore start-up, returning to the page and single stalls.
// Only adjust the cost per pixel. Resizing would disturb the halftone screen.
let frames = 0, late = 0, steady = 0, step = 0;
function adapt(dt) {
  if (preference !== "auto" || document.hidden || dt > 0.2) return false;
  if (dt > 0.022) late++;
  if (++frames < 90) return false;
  const prev = step;
  if (late > 22) { step = Math.min(step + 1, 3 - initial); steady = 0; }
  else if (late < 3 && step) {
    if (++steady === 8) { step--; steady = 0; }
  } else steady = 0;
  late = frames = 0;
  if (step === prev) return false;
  quality.level = levels[initial + step];
  return true;
}
// Pick a buffer once per flight, independently of later resizes, DPR
// changes or frame times. Phones start at native pixels (up to 2x) to keep
// the dots free of moiré. Turning a phone only swaps the two fixed axes.
const phone = mobile && Math.min(innerWidth, innerHeight) <= 640;
const dpr = Math.min(window.devicePixelRatio || 1, 2);
const short = Math.max(1, Math.min(innerWidth, innerHeight));
const long = Math.max(1, Math.max(innerWidth, innerHeight));
const desktop = preference === "cinematic" ? null :
  initial === 1 ? [2560, 1600] : initial === 2 ? [1920, 1200] : [1280, 800];
function size(w, h, original) {
  if (!phone) return desktop || original;
  const x = w > h ? long : short, y = w > h ? short : long;
  return [Math.floor(x * dpr), Math.floor(y * dpr), Math.min(1, y / 600)];
}

const vertex = `
attribute vec2 corner;
varying vec2 uv;
void main(){
  uv = corner * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;
const common = `
precision highp float;
varying vec2 uv;
uniform sampler2D scene;
uniform highp sampler2D depths;
uniform vec2 px, lens, planes, center;
uniform vec3 shipCenter;
bool isHull(vec3 p, float mask) {
  // Other bodies may have fractional alpha during a transit.
  return mask > 0.53 && mask < 0.97 && distance(p, shipCenter) < 0.25;
}
float viewZ(vec2 q) {
  float d = texture2D(depths, q).r;
  return planes.x / (1.0 - d + planes.y * d);
}
vec3 ray(vec2 q) { return vec3((q - center) * 2.0 / lens, 1.0); }
vec2 screen(vec3 p) { return center + 0.5 * lens * p.xy / max(p.z, 0.0001); }
bool outside(vec2 q) { return any(greaterThan(abs(q - 0.5), vec2(0.5))); }
vec3 point(vec2 q) { return ray(q) * viewZ(q); }
// Use the nearer neighbour on each axis at silhouettes.
vec3 normalAt(vec2 coord, vec3 p) {
  vec3 a = point(coord + vec2(px.x, 0.0)) - p, b = p - point(coord - vec2(px.x, 0.0));
  vec3 c = point(coord + vec2(0.0, px.y)) - p, d = p - point(coord - vec2(0.0, px.y));
  return normalize(cross(abs(c.z) < abs(d.z) ? c : d, abs(a.z) < abs(b.z) ? a : b));
}
`;

// Half resolution. Integrate in-scattered sunlight through a curved, exponentially
// thinning atmosphere. The depth buffer and the marched cloud deck shadow the beam.
const light = common + `
uniform vec3 sun, up;
uniform vec4 air; // camera height, radius, density, share of sunlight
uniform sampler2D clouds;
uniform vec2 cloudScale;

float noise(vec2 p) { return fract(52.982 * fract(dot(p, vec2(0.06711, 0.00584)))); }
void main() {
  // Half-resolution centres fall exactly on the boundary of four full-size
  // depth texels. Snap the ray as well as the sample to the same texel.
  vec2 coord = (floor(uv / px) + 0.5) * px;
  vec3 p = point(coord);
  float jitter = noise(gl_FragCoord.xy);
  float occ = 0.0, shade = 0.0;
  if (p.z < 32.0) {
    vec3 n = normalAt(coord,p);
    float a = jitter * 6.283185;
    vec2 v = vec2(cos(a), sin(a));
    float radius = min(0.28, 0.036 * p.z);
    for (int i = 0; i < 8; i++) {
      vec2 q = coord + v * lens * (radius * (float(i) + 1.0) / (16.0 * p.z));
      vec3 delta = point((floor(q / px) + 0.5) * px) - p;
      float d2 = dot(delta, delta);
      occ += max(dot(n, delta) * inversesqrt(max(d2, 1.e-9)) - 0.12, 0.0)
           * max(1.0 - d2 / (radius * radius), 0.0);
      v = mat2(-0.73737, 0.67549, -0.67549, -0.73737) * v;
    }
    if (dot(n, sun) > 0.06 && air.w > 0.05) {
      for (int i = 1; i <= 5; i++) {
        vec3 s = p + sun * ((float(i) + jitter) * radius * 0.28);
        vec2 q = screen(s);
        float gap = s.z - viewZ(q);
        if (!outside(q) && gap > 0.003 * p.z && gap < radius) shade = 0.18;
      }
    }
  }
  float ao = clamp(1.0 - occ * 0.148 - shade * air.w, 0.56, 1.0);
  float trans = 1.0, shafts = 0.0;
  if (air.z > 0.001) {
    vec3 dir = normalize(p);
    float stride = min(length(p), 24.0) / 10.0;
    float mu = dot(dir, sun), h = dot(dir, up);
    vec2 toLight = screen(sun) - uv;
    for (int i = 0; i < 10; i++) {
      float t = (float(i) + jitter) * stride;
      float height = max(0.0, air.x + t * (h + 0.5 * t * (1.0 - h * h) / air.y));
      float extinction = air.z * exp2(-0.8 * height) * stride;
      if (mu > 0.42 && sun.z > 0.08 && air.w > 0.0) {
        vec2 q = uv + toLight * (0.085 * (float(i) + jitter));
        float clear = smoothstep(20.0, 60.0, viewZ(q));
        float cloud = texture2D(clouds, vec2(q.x, 1.0 - q.y) * cloudScale).a;
        shafts += trans * extinction * clear * (1.0 - cloud) * (outside(q) ? 0.0 : 1.0);
      }
      trans *= 1.0 - extinction;
    }
    shafts *= smoothstep(0.42, 1.0, mu) * air.w;
  }
  gl_FragColor = vec4(ao, (1.0 - trans) * 3.0, shafts * 3.0, min(1.0, log2(1.0 + p.z) / 6.0));
}`;

// Quarter-size soft-knee bright pass. Average before thresholding to keep
// subpixel glints and the engine lights stable.
const bright = common + `
void main() {
  vec2 d = px;
  vec3 c = 0.25 * (texture2D(scene,uv+d).rgb + texture2D(scene,uv-d).rgb +
                    texture2D(scene,uv+vec2(d.x,-d.y)).rgb + texture2D(scene,uv+vec2(-d.x,d.y)).rgb);
  float y = dot(c, vec3(0.28, 0.57, 0.15));
  gl_FragColor = vec4(c * smoothstep(0.69, 1.04, y), 1.0);
}`;

// Spread highlights at their native quarter resolution before upsampling. The
// offsets stay in full-frame pixels so the radius is unchanged at every preset.
const blur = common + `
uniform sampler2D bloom;
void main() {
  vec3 glow = texture2D(bloom, uv).rgb * 0.20;
  vec2 d = px * 6.0;
  for(int i = 0; i < 4; i++) {
    glow += texture2D(bloom, uv + d).rgb * 0.13;
    glow += texture2D(bloom, uv + (d + vec2(-d.y,d.x)) * 1.65).rgb * 0.07;
    d = vec2(-d.y,d.x);
  }
  gl_FragColor = vec4(glow, 1.0);
}`;

const resolve = common + `
uniform sampler2D history, clouds;
uniform vec4 grid;
uniform bool above;
uniform mat3 worldRot, skyRot, shipRot;
uniform vec3 worldMove, shipMove;
uniform vec2 prevLens;
uniform float valid, shutter;

void main(){
  vec4 sample0 = texture2D(scene, uv);
  vec3 color = sample0.rgb, p = point(uv);
  bool background = texture2D(depths, uv).r >= 1.0;
  bool ship = isHull(p, sample0.a);
  float zKey = background ? 1.0 : min(0.99, log2(1.0 + p.z) / 14.0);
  // Dots are registered to the screen. Reprojecting them with the camera
  // or the ground smears them as the ship turns. Leave these cells sharp.
  bool dotted = false;
  if (grid.x > 0.0 && (background || (above && !ship))) {
    vec2 cell = floor(vec2(uv.x, 1.0 - uv.y) * grid.xy);
    dotted = texture2D(clouds, (cell + 0.5) * grid.zw).a > 0.012;
  }
  if (dotted || valid == 0.0) {
    gl_FragColor = vec4(color, zKey);
    return;
  }
  vec3 old = background ? skyRot * p : (ship ? shipRot * p + shipMove : worldRot * p + worldMove);
  vec2 q = center + 0.5 * prevLens * old.xy / max(old.z, 0.00001);
  vec2 velocity = uv - q;
  float speed = length(velocity / px);
  if (old.z > 0.0 && !outside(q)) {
    vec4 prior = texture2D(history, q);
    float expected = background ? 1.0 : min(0.99, log2(1.0 + old.z) / 14.0);
    // Clip history to the local neighbourhood. Reject disocclusions, and favour
    // the new sample on thin, fast-moving edges and particle flashes.
    vec3 a = texture2D(scene, uv + vec2(px.x, 0.0)).rgb;
    vec3 b = texture2D(scene, uv - vec2(px.x, 0.0)).rgb;
    vec3 c = texture2D(scene, uv + vec2(0.0, px.y)).rgb;
    vec3 d = texture2D(scene, uv - vec2(0.0, px.y)).rgb;
    vec3 low = min(color, min(min(a,b),min(c,d))), high = max(color, max(max(a,b),max(c,d)));
    vec3 delta = prior.rgb - color;
    float trust = (1.0 - smoothstep(0.003, 0.014, abs(prior.a - expected)))
                * (1.0 - 0.60 * smoothstep(0.05, 0.32, dot(delta,delta)));
    color = mix(color, clamp(prior.rgb, low - 0.008, high + 0.008),
                trust * mix(0.81, 0.44, smoothstep(0.7, 14.0, speed)));
    if (shutter > 0.0 && speed > 1.6) {
      vec2 span = velocity * min(shutter, 10.0 / speed);
      vec3 sum = color * 2.0;
      float weight = 2.0;
      // For a short shutter trace the inner pair just resamples the centre.
      // Fade the pair in over a pixel to avoid a pop as the ship accelerates.
      float inner = smoothstep(2.0, 3.0, length(span / px));
      for (int i = -2; i <= 2; i++) {
        if (i == 0 || (inner == 0.0 && (i == -1 || i == 1))) continue;
        vec2 sampleUv = uv + span * (float(i) * 0.25);
        float z = viewZ(sampleUv);
        float w = 1.0 - smoothstep(0.03, 0.10, abs(z - p.z) / p.z);
        if (i == -1 || i == 1) w *= inner;
        sum += texture2D(scene, sampleUv).rgb * w;
        weight += w;
      }
      color = mix(color, sum / weight, smoothstep(1.6, 5.0, speed));
    }
  }
  gl_FragColor = vec4(color, zKey);
}`;

const present = common + `
uniform sampler2D bloom, grade, lighting, material;
uniform vec3 haze, sunlight;
uniform bool cinematic;
// Short view-space ray march, including an intersection thickness test.
// The environment probe already in the material is the off-screen fallback.
vec3 reflectScene(vec3 base, vec3 p, float polish) {
  vec3 n = normalAt(uv,p), v = normalize(p), r = reflect(v, n);
  float fresnel = pow(1.0 - clamp(-dot(n,v),0.0,1.0), 4.0);
  float stride = 0.012 * p.z;
  vec3 s = p + n * (0.003 * p.z);
  for (int i = 0; i < 14; i++) {
    s += r * stride;
    if (s.z < planes.x) break;
    vec2 q = screen(s);
    if (outside(q)) break;
    float gap = s.z - viewZ(q);
    if (gap > 0.0 && gap < stride * 1.8 && distance(q, uv) > 0.006) {
      float edge = max(abs(q.x-0.5),abs(q.y-0.5));
      float weight = polish * (0.19 + 0.47 * fresnel) * (1.0 - smoothstep(0.36, 0.5, edge));
      return mix(base, texture2D(scene, q).rgb, weight * (1.0 - float(i) / 15.0));
    }
    stride *= 1.34;
  }
  return base;
}

void main() {
  vec3 color = texture2D(scene, uv).rgb;
  if (cinematic) {
    // Restore fine texture lost to bilinear history sampling, limiting overshoot
    // at bright silhouettes and the rims of stars.
    vec3 around = 0.25 * (texture2D(scene, uv+vec2(px.x,0.0)).rgb + texture2D(scene, uv-vec2(px.x,0.0)).rgb
                        + texture2D(scene, uv+vec2(0.0,px.y)).rgb + texture2D(scene, uv-vec2(0.0,px.y)).rgb);
    color += clamp((color - around) * 0.35, -0.025, 0.025);
    float mask = texture2D(material, uv).a;
    vec3 p = point(uv);
    bool background = texture2D(depths, uv).r >= 1.0;
    bool ship = isHull(p, mask);
    float polish = ship ? (mask - 0.55) * 2.5 : (mask < 0.47 ? mask / 0.45 : 0.0);
    if (!background && polish > 0.14 && p.z < 50.0) color = reflectScene(color, p, polish);
    vec4 light = texture2D(lighting, uv);
    float confidence = 1.0 - smoothstep(0.02, 0.20, abs(light.a - min(log2(1.0+p.z)/6.0,1.0)));
    color *= mix(1.0, light.r, confidence);
    color = mix(color, haze, light.g * 0.15 * confidence);
    color += sunlight * light.b * 0.22 * confidence;
  }
  vec3 glow = texture2D(bloom, uv).rgb;
  color += 0.125 * glow * (1.0 - color);
  // Trilinear lookup in the blue slices of a 32-cube.
  vec3 k = clamp(color, 0.0, 1.0) * 31.0;
  vec2 at = (k.rg + 0.5 + vec2(32.0 * floor(k.b), 0.0)) / vec2(1024.0, 32.0);
  vec3 outColor = mix(texture2D(grade,at).rgb, texture2D(grade,at+vec2(1.0/32.0,0.0)).rgb,fract(k.b));
  float dither = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(0.06711,0.00584)))) - 0.5;
  gl_FragColor = vec4(outColor + dither / 255.0, 1.0);
}`;

// Film response for the game's display-referred colours. Preserve black space,
// cool the toe, warm the shoulder and roll saturated light gently toward white.
function makeLut() {
  const data = new Uint8Array(32*32*32*4);
  const curve = x => (x * (2.51*x + 0.03)) / (x * (2.43*x + 0.59) + 0.14);
  const white = curve(0.84);
  for (let g=0; g<32; g++) for (let b=0; b<32; b++) for (let r=0; r<32; r++) {
    const i = 4 * (g*1024 + b*32 + r), y = (r*0.22 + g*0.69 + b*0.09) / 31;
    const film = Math.sqrt(curve(y*y*0.84) / white);
    const tone = (y + (film-y)*0.25 - 0.19*y*(1-y)) / Math.max(y, 0.0001);
    const split = y * (1-y) * (y - 0.45);
    const channel = (x,k) => Math.round(255 * Math.min(1, Math.max(0, (y + (x/31-y)*1.06)*tone + k*split)));
    data[i] = channel(r,0.31); data[i+1] = channel(g,0.015); data[i+2] = channel(b,-0.42); data[i+3] = 255;
  }
  return data;
}

const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
function cameraFrame(sky, cam) {
  const p = sky.pilot, c = p.cam(), s = p.state;
  const body = p.sphereOf(c.pos);
  const local = v => body ? p.into(body, v) : v;
  // Each frame records the same eye in three coordinate systems. Reproject
  // terrain in rotating planet space and the hull in its own moving axes.
  const relative = sub(c.pos, s.pos);
  const hull = v => [dot(v,s.shipAx[0]), dot(v,s.shipAx[1]), dot(v,s.shipAx[2])];
  const fy = 2 * cam.focal * sky.view.visH;
  return { body, c, cy: sky.view.cy, shipCenter: c.view.map(v => -dot(v,relative)), lens: [fy * sky.cv.height / sky.cv.width, fy],
    world: { pos: body ? local(sub(c.pos, body.pos)) : c.pos, view: c.view.map(local) },
    ship: { pos: hull(relative), view: c.view.map(hull) } };
}

function create(sky, triangle) {
  const gl = sky.gl;
  if (initial === 3 || !gl.getExtension("WEBGL_depth_texture") ||
      !gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision) return null;
  const programs = [], textures = [], targets = [];
  const gradeData = makeLut();
  const jitter = [[0,-1/6],[-1/4,1/6],[1/4,-7/18],[-3/8,-1/18],[1/8,5/18],[-1/8,-5/18],[3/8,1/18],[-7/16,7/18]];
  let frame = 0, last = null, failed = false, scene, history, next, lights, highlights, blurred, lut;
  let illumination, glow, spread, temporal, film;
  function program(source) {
    const p = gl.createProgram();
    programs.push(p);
    for (const [kind, code] of [[gl.VERTEX_SHADER,vertex], [gl.FRAGMENT_SHADER,source]]) {
      const sh = gl.createShader(kind);
      gl.shaderSource(sh, code); gl.compileShader(sh); gl.attachShader(p, sh);
    }
    gl.bindAttribLocation(p, 0, "corner");
    gl.linkProgram(p);
    const shaders = gl.getAttachedShaders(p);
    const ok = gl.getProgramParameter(p, gl.LINK_STATUS);
    const error = !ok && [gl.getProgramInfoLog(p), ...shaders.map(s => gl.getShaderInfoLog(s))].join(" ");
    for (const sh of shaders) gl.deleteShader(sh);
    if (!ok) throw new Error(error);
    const u = {};
    for (let i=0, n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS); i<n; i++) {
      const name = gl.getActiveUniform(p,i).name;
      u[name] = gl.getUniformLocation(p,name);
    }
    return { p, u };
  }
  function texture(w,h,depth=false,data=null) {
    const t = gl.createTexture(), fmt = depth ? gl.DEPTH_COMPONENT : gl.RGBA;
    textures.push(t);
    gl.bindTexture(gl.TEXTURE_2D,t);
    for (const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,k,depth?gl.NEAREST:gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,fmt,w,h,0,fmt,depth?gl.UNSIGNED_INT:gl.UNSIGNED_BYTE,data);
    return t;
  }
  function target(w,h,z=false) {
    const fbo = gl.createFramebuffer(), tex = texture(w,h), depth = z ? texture(w,h,true) : null;
    targets.push(fbo);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
    if (z) gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("Incomplete flight framebuffer");
    return { fbo, tex, depth, w, h };
  }
  function release() {
    for (const t of textures) gl.deleteTexture(t);
    for (const f of targets) gl.deleteFramebuffer(f);
    textures.length = targets.length = 0;
    last = scene = lights = null;
  }
  function fallback(e) {
    console.warn("Flight effects disabled", e.message);
    failed = true;
    quality.post = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    release();
    for (const p of programs) gl.deleteProgram(p);
  }
  try {
    if (initial === 1) illumination = program(light);
    glow = program(bright); spread = program(blur); temporal = program(resolve); film = program(present);
  } catch (e) { fallback(e); return null; }
  function begin() {
    const w = sky.cv.width, h = sky.cv.height;
    if (failed || quality.level === "performance") {
      if (scene) release();
      quality.post = false;
      return;
    }
    // Allocate and validate under the loading screen. Auto can switch the
    // half-resolution light pass on/off without rebuilding scene and history.
    if (!scene || scene.w !== w || scene.h !== h) {
      release();
      try {
        gl.activeTexture(gl.TEXTURE0);
        scene = target(w,h,true);
        history = target(w,h); next = target(w,h);
        highlights = target(Math.ceil(w/4),Math.ceil(h/4));
        blurred = target(highlights.w,highlights.h);
        if (illumination) lights = target(Math.ceil(w/2),Math.ceil(h/2));
        lut = texture(1024,32,false,gradeData);
      } catch (e) { fallback(e); return; }
      gl.bindTexture(gl.TEXTURE_2D,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    if (sky.pilot.loading()) {
      last = null;
      quality.post = false;
      return;
    }
    quality.post = true;
    sky.jitter = jitter[frame++ % jitter.length];
    sky.framebuffer = scene.fbo;
    gl.bindFramebuffer(gl.FRAMEBUFFER,scene.fbo);
  }
  const matrix = new Float32Array(9);
  function transform(now, prev, rot, move) {
    for (let i=0;i<3;i++) for (let j=0;j<3;j++) matrix[3*i+j] = dot(now.view[i],prev.view[j]);
    gl.uniformMatrix3fv(rot,false,matrix);
    if (move) {
      const d = sub(now.pos,prev.pos);
      gl.uniform3f(move,dot(d,prev.view[0]),dot(d,prev.view[1]),dot(d,prev.view[2]));
    }
  }
  function finish(cam,dt) {
    if (!sky.framebuffer) return;
    sky.framebuffer = sky.jitter = null;
    const now = cameraFrame(sky,cam), c = now.c, w = scene.w, h = scene.h;
    const valid = last && last.cy === now.cy && dt < 0.12 && last.body === now.body && dot(c.view[2],last.c.view[2]) > 0.89 && !sky.pilot.placing();
    const prev = valid ? last : now;
    last = now;
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER,triangle);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
    function use(pass,dest) {
      gl.bindFramebuffer(gl.FRAMEBUFFER,dest ? dest.fbo : null);
      gl.viewport(0,0,dest ? dest.w : w,dest ? dest.h : h);
      gl.useProgram(pass.p);
      const u = pass.u;
      gl.uniform2f(u.px,1/w,1/h);
      if (u.center) gl.uniform2f(u.center,0.5,1-now.cy);
      if (u.lens) gl.uniform2fv(u.lens,now.lens);
      if (u.shipCenter) gl.uniform3fv(u.shipCenter,now.shipCenter);
      if (u.planes) gl.uniform2f(u.planes,c.near,c.near/c.far);
      return u;
    }
    // Units 5 and 6 are reserved permanently for the Earth and Moon.
    function bind(location,unit,tex) {
      gl.activeTexture(gl.TEXTURE0+unit); gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.uniform1i(location,unit);
    }
    const draw = () => gl.drawArrays(gl.TRIANGLES,0,3);
    const full = quality.level === "cinematic";
    // Only shade the visible crop of the two most expensive independent
    // passes. Keep the full scene and reprojection history for rays that
    // sample outside the window. Allow one texel for bilinear filtering.
    const view = sky.view, cropped = view.visW < 1 || view.visH < 1;
    function crop(w,h) {
      const x = Math.max(0, Math.floor((1 - view.visW) * 0.5 * w) - 1);
      const y = Math.max(0, Math.floor((1 - view.cy - view.visH * 0.5) * h) - 1);
      const top = Math.min(h, Math.ceil((1 - view.cy + view.visH * 0.5) * h) + 1);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(x, y, w - 2 * x, top - y);
    }
    let u;
    if (full) {
      u = use(illumination,lights);
      bind(u.depths,1,scene.depth);
      const cloud = sky.cld;
      bind(u.clouds,2,cloud ? cloud.tex : scene.tex);
      if (cloud) gl.uniform2f(u.cloudScale,w*cloud.per/(cloud.cell*cloud.size[0]),h*cloud.per/(cloud.cell*cloud.size[1]));
      const m = cam.m, s = sky.sunDir;
      const dir = i => m[i]*s[0]+m[i+1]*s[1]+m[i+2]*s[2];
      gl.uniform3f(u.sun,dir(0),dir(3),dir(6));
      gl.uniform3f(u.up,m[1],m[4],m[7]);
      const altitude = Math.max(0,cam.alt-sky.sea);
      const density = 0.011 * Math.max(0,1-altitude/12);
      const sun = sky.pilot.eclipse().seen * (altitude > 12 ? 1 : sky.sunUp);
      gl.uniform4f(u.air,altitude,sky.radius,density,sun);
      if (cropped) crop(lights.w,lights.h);
      draw();
      if (cropped) gl.disable(gl.SCISSOR_TEST);
    }
    u = use(glow,highlights);
    bind(u.scene,0,scene.tex);
    draw();
    u = use(spread,blurred);
    bind(u.bloom,0,highlights.tex);
    draw();
    u = use(temporal,next);
    bind(u.scene,0,scene.tex); bind(u.depths,1,scene.depth); bind(u.history,2,history.tex);
    const deck = sky.cld;
    bind(u.clouds,3,deck ? deck.tex : scene.tex);
    if (deck) gl.uniform4f(u.grid,w/deck.cell,h/deck.cell,deck.per/deck.size[0],deck.per/deck.size[1]);
    else gl.uniform4f(u.grid,0,0,0,0);
    gl.uniform1i(u.above,cam.alt >= sky.layer.base ? 1 : 0);
    gl.uniform1f(u.valid,valid?1:0);
    gl.uniform1f(u.shutter,full && quality.blur && !reduced.matches ? Math.min(0.48,0.006/Math.max(dt,0.001)) : 0);
    gl.uniform2fv(u.prevLens,prev.lens);
    transform(now.world,prev.world,u.worldRot,u.worldMove);
    transform(now.ship,prev.ship,u.shipRot,u.shipMove);
    transform(now.c,prev.c,u.skyRot);
    draw();
    const old = history; history = next; next = old;
    u = use(film,null);
    bind(u.scene,0,history.tex); bind(u.depths,1,scene.depth); bind(u.bloom,2,blurred.tex);
    bind(u.grade,3,lut); bind(u.material,4,scene.tex); bind(u.lighting,7,full ? lights.tex : highlights.tex);
    gl.uniform1i(u.cinematic,full?1:0);
    gl.uniform3fv(u.haze,sky.haze);
    gl.uniform3f(u.sunlight,1,0.90-0.23*sky.gold,0.75-0.35*sky.gold);
    if (cropped) crop(w,h);
    draw();
    if (cropped) gl.disable(gl.SCISSOR_TEST);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,sky.cld ? sky.cld.tex : null);
  }
  return { begin, finish };
}
window.flightRenderer = { create, size, quality, adapt, key };
})();
