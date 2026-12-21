import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeValue, isSyncKey } from '../src/sync-merge.js';

test('Schlüssel-Auswahl', () => {
  assert.ok(isSyncKey('ls:train'));
  assert.ok(isSyncKey('idb:tags|abc'));
  assert.ok(isSyncKey('idb:explain|abc|3'));
  assert.ok(!isSyncKey('ls:dataVersion'));
  assert.ok(!isSyncKey('idb:abc|full|20'));
  assert.ok(!isSyncKey(42));
});

test('Eröffnungs-Karten: öfter geübt gewinnt', () => {
  const a = { 'C50|x|w': { box: 3, due: 5, hits: 4 } };
  const b = { 'C50|x|w': { box: 0, due: 9, hits: 0, seen: 1 }, 'B20|y|b': { box: 1, due: 1, hits: 1 } };
  assert.deepEqual(mergeValue('ls:oplearn', a, b), { 'C50|x|w': { box: 3, due: 5, hits: 4 }, 'B20|y|b': { box: 1, due: 1, hits: 1 } });
});

test('Zuletzt analysiert: Vereinigung nach Zeit, höchstens 20', () => {
  const a = Array.from({ length: 15 }, (_, i) => ({ id: 'a' + i, ts: i * 2 }));
  const b = [...Array.from({ length: 15 }, (_, i) => ({ id: 'b' + i, ts: i * 2 + 1 })), { id: 'a0', ts: 100 }];
  const m = mergeValue('ls:recent', a, b);
  assert.equal(m.length, 20);
  assert.equal(m[0].id, 'a0');
  assert.equal(new Set(m.map(r => r.id)).size, 20);
});

test('Sonst gewinnt der neue Wert', () => {
  assert.equal(mergeValue('ls:pieces', 'a', 'b'), 'b');
  assert.equal(mergeValue('ls:train', null, { x: 1 }).x, 1);
});
