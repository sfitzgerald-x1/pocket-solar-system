const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

test('lunar chart yields after a costly row and resumes without changing the field', () => {
  let samples = 0;
  const context = { performance: { now: () => samples } };
  vm.runInNewContext(readFileSync(join(__dirname, '../airless.js'), 'utf8'), context);
  const chart = 16;
  const options = {
    R: 128 / Math.PI, wide: 64, seed: 1969, chart,
    age(f, u, v) { samples++; return (f + u + v) / 7; },
    rocky(f, u, v) { return (f + u * v) / 6; }
  };
  const sliced = context.airless.field(options);
  // The clock charges one unit per height sample. Even a single row exceeds this budget.
  for (let row = 1; row <= 6 * chart; row++) {
    assert.equal(sliced.fill(1), row === 6 * chart);
    assert.equal(samples, chart * row);
  }
  assert.equal(sliced.fill(1), true);
  assert.equal(samples, 6 * chart * chart);
  const whole = context.airless.field(options);
  assert.equal(whole.fill(), true);
  assert.deepEqual(sliced.chart, whole.chart);
  assert.deepEqual(sliced.strewn, whole.strewn);
});
