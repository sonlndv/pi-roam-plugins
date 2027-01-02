import assert from 'node:assert/strict';
import test from 'node:test';
import { deviceLabels, noComputer } from './device-labels.ts';

test('a failed computer list is not reported as an empty one', () => {
  assert.match(noComputer('failed', 'loading'), /Couldn’t load/);
  assert.match(noComputer('ready', 'unavailable'), /can’t see/);
  assert.match(noComputer('ready', 'loading'), /Finding/);
  assert.match(noComputer('ready', 'ready'), /No computer/);
});

test('machine tabs remain unique after aliasing and reserve This Pi for the host', () => {
  const rows = ['Host', 'Mac', 'MacBookPro', 'Mac · 1', 'This Pi', 'Mac'].map((name, i) => ({
    name,
    machine: String(i),
  }));
  const labels = deviceLabels(rows, '0');
  assert.equal(labels[0]?.tab, 'This Pi');
  for (const key of ['tab', 'label'] as const) {
    assert.equal(new Set(labels.map((row) => row[key])).size, rows.length);
  }
  assert.deepEqual(labels, deviceLabels(rows.toReversed(), '0'));
  assert.notEqual(deviceLabels([rows[4]!], undefined)[0]?.tab, 'This Pi');
  assert.equal(deviceLabels([rows[2]!], '0')[0]?.tab, 'Mac');
});
