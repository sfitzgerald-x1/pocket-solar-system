const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

// Exercise the model makers and the actual sorted GPU uploads without starting the game.
const source = readFileSync(join(__dirname, '../ship.js'), 'utf8');
const plants = new vm.Script(
  source.slice(source.indexOf('const sub = '), source.indexOf('const sstep = ')) +
  source.slice(source.indexOf('const mixc = '), source.indexOf('const PLANTS = ')) +
  'this.plants = { prepareSprays, libShape, LIB, VEG, MAKERS, MORPH, NEAREST };'
);

test('every mipmapped leaf tile contains a silhouette and preserves the previous binding', () => {
  let pixels, mips = 0;
  const previous = {}, gl = {
    getParameter: () => previous, createTexture: () => ({}),
    bindTexture(_, tex) { this.bound = tex; },
    texImage2D(...args) { pixels = args.at(-1); },
    texParameteri() {}, generateMipmap() { mips++; }
  };
  const { prepareSprays } = plants.runInNewContext({ gl });
  prepareSprays();
  prepareSprays();
  assert.equal(mips, 1);
  assert.equal(gl.bound, previous);
  assert.equal(pixels.length, 512 * 512 * 4);
  for (let tile = 0; tile < 16; tile++) {
    const offset = (tile % 4 + (tile >> 2) * 512) * 128;
    let opaque = 0;
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      opaque += pixels[(offset + 512 * y + x) * 4 + 3] / 255;
    }
    const coverage = opaque / (128 * 128);
    assert.ok(coverage > 0.25 && coverage < 0.8, 'tile ' + tile + ' coverage ' + coverage);
  }
});

for (const MATERIALS of [false, true]) {
  test('plant buffers, leaf addresses and LOD ranges with materials ' + MATERIALS, () => {
    const gl = {
      createBuffer: () => ({}), bindBuffer(_, buf) { this.buf = buf; },
      bufferData(_, bytes) { this.buf.data = new Uint8Array(bytes); },
      bufferSubData(_, offset, data) {
        this.buf.data.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), offset);
      }
    };
    const { libShape, MAKERS, LIB, VEG, MORPH, NEAREST } = plants.runInNewContext({ gl, MATERIALS });
    for (const [kind, [variants]] of Object.entries(MAKERS)) {
      for (let i = 0; i < variants; i++) {
        const id = libShape(kind, i);
        assert.equal(libShape(kind, i), id);
        const [first, base, middle, all] = LIB.models.slice(id * 4, id * 4 + 4);
        assert.ok(base > 0 && base <= middle && middle <= all && all % 3 === 0, kind);
        assert.ok(VEG.n < VEG.a.length && VEG.n === all * 16, kind + ' truncated');
        const mesh = new Float32Array(LIB.buf.data.buffer, first * 64, all * 16);
        assert.ok(mesh.every(Number.isFinite), kind);
        for (let j = 0; j < all; j++) {
          const k = j * 16, uv = (first + j) * 4, type = mesh[k + 15];
          assert.equal(mesh[k + 11], j < base ? 0 : j < middle ? MORPH : Math.fround(NEAREST));
          if (type !== 4 && type !== 5) continue;
          const [u, v, tile] = LIB.buf2.data.subarray(uv, uv + 3);
          assert.ok(u <= 252 && v <= 252 && tile < 16, kind);
          assert.equal(tile >= 10, type === 4);
          assert.ok(Math.abs(Math.hypot(mesh[k + 4], mesh[k + 5], mesh[k + 6]) - 1) < 1e-5);
        }
      }
    }
    assert.ok(LIB.at <= LIB.room && LIB.forms.every(Number.isFinite));
  });
}
