import assert from 'node:assert/strict';
import test from 'node:test';
import { hostLabel } from './host-label.ts';

const rows = [
  { machine: 'remote', name: 'Build · Linux' },
  { machine: 'local', name: 'This device' },
  { machine: 'other', name: 'This device' },
];

test('the composer uses the execution machine, never a translated label or the first row', () => {
  assert.equal(hostLabel('local', 'local', rows), 'Omarchy');
  assert.equal(hostLabel('remote', 'local', rows), 'Build · Linux');
  assert.equal(hostLabel('other', 'local', rows), 'This device');
});

test('unresolved and inaccessible destinations keep Pi’s own location display', () => {
  assert.equal(hostLabel(undefined, 'local', rows), undefined);
  assert.equal(hostLabel('missing', 'local', rows), undefined);
  assert.equal(hostLabel('local', 'local', []), undefined);
  assert.equal(hostLabel('local', undefined, rows), undefined);
});
