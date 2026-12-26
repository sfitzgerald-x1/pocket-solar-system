const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const script = new vm.Script(readFileSync(join(__dirname, '../aurora.js'), 'utf8'));
function aurora() {
  const window = {};
  script.runInNewContext({ window });
  return window.auroraFx;
}

// Look toward the pole from the night side, just outside the auroral oval.
function view([latitude, longitude], height = 5.9, tilt = 9) {
  const rad = Math.PI / 180, a = latitude * rad, b = longitude * rad;
  const pole = [Math.cos(a) * Math.cos(b), Math.sin(a), Math.cos(a) * Math.sin(b)];
  const sun = [-Math.sin(b), 0, Math.cos(b)];
  const axis = angle => pole.map((v, i) => v * Math.cos(angle * rad) - sun[i] * Math.sin(angle * rad));
  const up = axis(34 + tilt), forward = axis(34 + tilt - 90);
  const right = up.map((_, i) => up[(i+1)%3] * forward[(i+2)%3] - up[(i+2)%3] * forward[(i+1)%3]);
  const radius = 288 / Math.PI;
  return {
    radius, center: axis(34).map(v => -v * (radius + height)), sun,
    cam: [...right, ...up, ...forward], proj: [1.2, 1.92, 0], depth: [1.0000002, -0.0001],
    size: [1280, 800], dotCell: 3.25, time: 5
  };
}

test('both magnetic ovals are visible at night and culled in daylight', () => {
  const fx = aurora();
  for (const pole of fx.poles) {
    const night = view(pole);
    assert.ok(fx.visible(night));
    assert.equal(fx.visible({ ...night, sun: night.sun.map(v => -v) }), false);
    assert.equal(fx.visible({ ...night, strength: 0 }), false);
  }
});

// Record only the WebGL calls involved in readiness, cloud masking and drawing.
function recorder() {
  const noop = () => {};
  const gl = {
    ready: false, draws: [], checks: 0,
    getExtension: name => name === 'KHR_parallel_shader_compile' && { COMPLETION_STATUS_KHR: 1 },
    LINK_STATUS: 2, ACTIVE_UNIFORMS: 3,
    createProgram: () => ({}),
    getProgramParameter(p, what) {
      if (what === 1) return gl.ready;
      if (what === gl.LINK_STATUS) { gl.checks++; return true; }
      if (what === gl.ACTIVE_UNIFORMS) return 2;
    },
    getActiveUniform: (p, i) => ({ name: i ? 'u_dot' : 'u_k' }),
    getUniformLocation: (p, name) => name,
    uniform4f(key, ...values) { gl[key] = values; },
    drawElements() { gl.draws.push({ cell: gl.u_dot[0], part: gl.u_k[3] }); }
  };
  return new Proxy(gl, { get: (obj, key) => obj[key] ?? noop });
}

test('aurora waits for shader completion and follows the cloud passes and dot lattice', () => {
  const fx = aurora(), gl = recorder(), low = view(fx.poles[0]);
  assert.ok(fx.init(gl));
  fx.draw(gl, low);
  assert.equal(gl.checks, 0);
  assert.equal(gl.draws.length, 0);

  gl.ready = true;
  fx.draw(gl, { ...low, part: 1 });
  assert.ok(gl.checks > 0);
  assert.ok(gl.draws.length > 0);
  assert.ok(gl.draws.every(draw => draw.cell === low.dotCell));
  gl.draws.length = 0;
  fx.draw(gl, { ...low, part: 2 });
  assert.equal(gl.draws.length, 0, 'no foreground aurora below the cloud deck');

  const high = view(fx.poles[0], 34, -65);
  for (const part of [1, 2]) {
    gl.draws.length = 0;
    fx.draw(gl, { ...high, part, dotCell: 2.5 });
    assert.ok(gl.draws.length > 0);
    assert.ok(gl.draws.every(draw => draw.cell === 2.5 && draw.part === part));
  }
});
