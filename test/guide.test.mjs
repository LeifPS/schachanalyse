import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AREAS, ROUTINE, TOUR, allViews } from '../src/app/guide/content.js';

const routes = [...readFileSync(new URL('../src/app/core/router.js', import.meta.url), 'utf8').matchAll(/id: '(\w+)'/g)].map(m => m[1]);
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('jede Navigations-Ansicht ist in der Hilfe erklärt', () => {
  const skip = new Set(['review', 'guide']);
  for (const id of routes) if (!skip.has(id)) assert.ok(allViews().includes(id), `fehlt: ${id}`);
});

test('Hilfe, Routine und Tour verweisen nur auf echte Ansichten', () => {
  for (const v of allViews()) assert.ok(routes.includes(v), v);
  for (const [v] of [...ROUTINE.short.steps, ...ROUTINE.long.steps, ...ROUTINE.weekly]) assert.ok(routes.includes(v), v);
  for (const s of TOUR) if (s.target && s.target !== 'help') assert.ok(html.includes(`data-view="${s.target}"`), s.target);
  for (const g of AREAS) for (const i of g.items) assert.ok(i.what && i.gain && i.title);
});

test('keine Emojis in den Texten', () => {
  const txt = JSON.stringify({ AREAS, ROUTINE, TOUR });
  assert.ok(!/\p{Extended_Pictographic}/u.test(txt));
});
