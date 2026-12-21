// Prüft die mitgelieferten Daten in public/: alle Züge müssen legal sein.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Chess } from 'chess.js';
import { THEMES } from '../scripts/gen-puzzles.mjs';

const json = f => JSON.parse(fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8'));

test('lines.json: ECO, Name und legale Zugfolge', () => {
  const lines = json('lines.json');
  assert.ok(lines.length > 3000);
  for (const [eco, name, san] of lines) {
    assert.match(eco, /^[A-E]\d\d$/);
    assert.ok(name.length > 0);
    const c = new Chess();
    for (const m of san.split(' ')) assert.doesNotThrow(() => c.move(m), `${name}: ${san}`);
  }
});

test('openings.json: Schlüssel sind Stellungen mit [ECO, Name]', () => {
  const map = json('openings.json');
  const entries = Object.entries(map);
  assert.ok(entries.length > 3000);
  for (const [key, [eco, name]] of entries.slice(0, 500)) {
    assert.equal(key.split(' ').length, 3);
    assert.match(eco, /^[A-E]\d\d$/);
    assert.ok(name);
  }
});

test('puzzles.json: alle Themen des Lernpfads, Lösungen legal', () => {
  const p = json('puzzles.json');
  assert.deepEqual(Object.keys(p.themes).sort(), [...THEMES].sort());
  for (const t of THEMES) {
    assert.ok(p.themes[t].length >= 20, t);
    for (const [id, fen, moves, rating] of p.themes[t]) {
      assert.ok(id && rating > 0);
      const c = new Chess(fen);
      for (const u of moves.split(' ')) {
        assert.doesNotThrow(() => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }), `${t} ${id}`);
      }
      if (t === 'mateIn2' || t === 'backRankMate') assert.ok(c.isCheckmate(), `${t} ${id} endet nicht matt`);
    }
  }
});

test('engine/full/manifest.json passt zu den Teilen', () => {
  const m = json('engine/full/manifest.json');
  let total = 0;
  for (const { name, size } of m.parts) {
    assert.equal(fs.statSync(new URL(`../public/engine/full/${name}`, import.meta.url)).size, size);
    total += size;
  }
  assert.equal(total, m.total);
});
