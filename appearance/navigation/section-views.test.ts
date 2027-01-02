import assert from 'node:assert/strict';
import test from 'node:test';
import { defaults, viewFor } from './section-plan.ts';
import { parseViews, updateView } from './section-views.ts';

test('stored chat choices follow the section ID, not its title, and reset independently', () => {
  const recent = { ...defaults, sort: 'name' as const };
  const unread = { ...defaults, filter: 'unread' as const };
  const saved = { '': recent, old: recent, research: unread };
  const renamed = [{ id: 'research', name: 'Reading' }];
  const next = updateView(saved, renamed, '', defaults);
  assert.deepEqual(parseViews(JSON.parse(JSON.stringify(next))), { research: unread });
  assert.deepEqual(viewFor(saved, ''), recent);
  assert.deepEqual(viewFor(next, ''), defaults);
  assert.deepEqual(viewFor(next, 'constructor'), defaults);
});

test('invalid stored chat choices never activate a filter or an obsolete view', () => {
  for (const value of [
    null,
    [],
    { bad: null },
    { a: { ...defaults, sort: 'tag' } },
    { a: { ...defaults, filter: 'loose' } },
    { 'a:b': defaults },
  ])
    assert.equal(parseViews(value), undefined);
});
