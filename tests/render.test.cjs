const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const script = new vm.Script(readFileSync(join(__dirname, '../render.js'), 'utf8'));
function renderer({ search = '', saved, cores = 8, phone = false, storage = true } = {}) {
  const window = { devicePixelRatio: 2 };
  script.runInNewContext({
    window, URLSearchParams, location: { search }, document: { hidden: false },
    innerWidth: phone ? 390 : 1280, innerHeight: phone ? 844 : 800,
    navigator: { hardwareConcurrency: cores },
    matchMedia: q => ({ matches: phone && q === '(pointer: coarse)' }),
    localStorage: { getItem(k) {
      if (!storage) throw new Error('Storage disabled');
      return k.endsWith('.blur') ? null : saved;
    } }
  });
  return window.flightRenderer;
}
const size = (renderer, w, h) => Array.from(renderer.size(w, h, [3840, 2400]));
function runFrames(r, count, dt) {
  for (let i = 0; i < count; i++) r.adapt(dt);
}

test('each desktop preset locks its render resolution through window changes', () => {
  for (const [name, resolution] of Object.entries({
    cinematic: [3840, 2400], auto: [2560, 1600], balanced: [1920, 1200], performance: [1280, 800]
  })) {
    const r = renderer({ search: '?quality=' + name });
    for (const [w, h] of [[1280, 800], [320, 720], [2800, 600], [1920, 1080]]) {
      assert.deepEqual(size(r, w, h), resolution);
    }
  }
});

test('Auto lowers effects on persistent stalls without resizing the cloud lattice', () => {
  const r = renderer();
  const before = size(r, 1200, 700);
  runFrames(r, 90, 0.25); // returning from a suspended tab
  runFrames(r, 89, 0.03);
  assert.equal(r.quality.level, 'cinematic');
  runFrames(r, 1, 0.03);
  assert.equal(r.quality.level, 'balanced');
  runFrames(r, 90, 0.03);
  assert.equal(r.quality.level, 'performance');
  assert.deepEqual(size(r, 1200, 700), before);
  runFrames(r, 719, 0.016);
  assert.equal(r.quality.level, 'performance');
  runFrames(r, 1, 0.016);
  assert.equal(r.quality.level, 'balanced');
  runFrames(r, 720, 0.016);
  assert.equal(r.quality.level, 'cinematic');
  assert.deepEqual(size(r, 1200, 700), before);
});

test('phone locks its initial pixels, swapping axes only on rotation', () => {
  const r = renderer({ phone: true });
  assert.equal(r.quality.level, 'balanced');
  assert.deepEqual(size(r, 390, 844), [780, 1688, 1]);
  assert.deepEqual(size(r, 390, 730), [780, 1688, 1]);
  assert.deepEqual(size(r, 844, 390), [1688, 780, 390 / 600]);
});

test('explicit quality overrides storage and stays fixed, blur can be disabled', () => {
  const r = renderer({ saved: 'performance', search: '?quality=cinematic&blur=off' });
  runFrames(r, 900, 0.04);
  assert.equal(r.quality.level, 'cinematic');
  assert.equal(r.quality.blur, false);
  assert.equal(renderer({ saved: 'balanced', search: '?quality=unknown' }).quality.level, 'balanced');
});

test('limited devices and missing depth textures use the direct path', () => {
  const r = renderer({ cores: 4, storage: false });
  assert.equal(r.quality.level, 'performance');
  assert.equal(r.create({ gl: {} }), null);
  assert.equal(renderer().create({ gl: { getExtension: () => null } }), null);
});
