import assert from 'node:assert/strict';
import test from 'node:test';
import { rebaseSelection } from './tag-draft.ts';
import { validName } from './names.ts';

test('review preserves remote edits and only reapplies local changes', () => {
  assert.deepEqual(rebaseSelection(['a'], ['a', 'b'], ['c'], ['a', 'b', 'c']), ['c', 'b']);
  assert.deepEqual(rebaseSelection(['a'], [], ['a', 'b'], ['a', 'b']), ['b']);
});

test('review drops deleted tags, keeps local creations and never duplicates a remote addition', () => {
  assert.deepEqual(rebaseSelection([], ['gone', 'new', 'both'], ['both'], ['new', 'both']), ['both', 'new']);
  assert.deepEqual(rebaseSelection(['a'], ['a'], [], ['a']), []);
});

test('names need visible text without stripping joiners from words or emoji', () => {
  for (const name of ['', '  ', '\u200b', ' \u200e\u200d ', '\u00ad', 'A\nB'])
    assert.equal(validName(name), false);
  for (const name of ['Bản nháp', '👩‍💻', '放送', 'a\u200db']) assert.equal(validName(name), true);
});
