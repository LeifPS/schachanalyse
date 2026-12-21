import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPlayer, applyResult, ladder, ladderForMmr, rankAt, rankName, rpDelta, STEPS, TIERS, PLACEMENT_GAMES } from '../src/app/ranked/ranks.js';
import { rankEmblem } from '../src/app/ranked/art.js';

const play = (s, opp, score, extra) => applyResult(s, opp, score, extra);

test('Leiter: 6 Stufen mit drei Divisionen, Elite mit einer, Champion und Legende offen', () => {
  assert.equal(STEPS.length, 6 * 3 + 1 + 2);
  assert.deepEqual(rankAt(0), { tier: 'holz', div: 3, rp: 0 });
  assert.deepEqual(rankAt(ladder({ tier: 'gold', div: 1, rp: 40 })), { tier: 'gold', div: 1, rp: 40 });
  assert.equal(rankName({ tier: 'gold', div: 2, rp: 0 }), 'Gold II');
  assert.equal(rankName({ tier: 'elite', div: 1, rp: 0 }), 'Elite');
  // MMR an der Stufengrenze landet in Division III dieser Stufe
  for (const t of TIERS.slice(0, 6)) assert.equal(rankAt(ladderForMmr(t.mmr)).tier, t.id);
});

test('Platzierung nach fünf Partien, höchstens Platin I', () => {
  let s = newPlayer(1250);
  for (let i = 0; i < PLACEMENT_GAMES - 1; i++) { const r = play(s, 1250, 1); assert.equal(r.event, null); s = r.state; }
  const r = play(s, 1250, 1);
  assert.equal(r.event, 'placed');
  assert.equal(r.state.rank.tier, 'gold');
  let strong = newPlayer(2600);
  for (let i = 0; i < PLACEMENT_GAMES; i++) strong = play(strong, 2600, 1).state;
  assert.deepEqual([strong.rank.tier, strong.rank.div], ['platin', 1]);
});

test('Rang unter der Stärke: Siege geben mehr, Niederlagen kosten weniger', () => {
  const low = { mmr: 1800, rank: { tier: 'silber', div: 3, rp: 0 }, streak: 0 };
  const fair = { mmr: 1000, rank: { tier: 'silber', div: 3, rp: 0 }, streak: 0 };
  assert.ok(rpDelta(low, 1800, 1).total > rpDelta(fair, 1000, 1).total);
  assert.ok(rpDelta(low, 1800, 0).total > rpDelta(fair, 1000, 0).total);
  assert.equal(rpDelta(fair, 1000, 1, { accuracy: 95, brilliant: 1 }).bonus.length, 2);
  assert.ok(rpDelta(fair, 1000, 1, { accuracy: 95, brilliant: 3 }).total - rpDelta(fair, 1000, 1).total <= 5);
});

test('Division hoch, Aufstiegspartie, Abstiegsschutz', () => {
  const base = { mmr: 1150, games: 20, placed: true, promo: null, shield: 0, streak: 0, peak: null };
  let r = play({ ...base, rank: { tier: 'silber', div: 2, rp: 95 } }, 1150, 1);
  assert.equal(r.event, 'divup'); assert.equal(r.state.rank.div, 1);
  r = play({ ...base, rank: { tier: 'silber', div: 1, rp: 95 } }, 1150, 1);
  assert.equal(r.event, 'promo'); assert.equal(r.state.promo, true);
  const lost = play(r.state, 1150, 0);
  assert.equal(lost.event, 'promo-failed'); assert.equal(lost.state.rank.rp, 80);
  const won = play(r.state, 1150, 1);
  assert.equal(won.event, 'promoted'); assert.deepEqual([won.state.rank.tier, won.state.rank.div], ['gold', 3]);
  // frisch aufgestiegen: Schutz statt Abstieg
  const sh = play({ ...won.state, rank: { tier: 'gold', div: 3, rp: 2 } }, 1150, 0);
  assert.equal(sh.event, 'shielded'); assert.equal(sh.state.rank.tier, 'gold');
  const down = play({ ...base, rank: { tier: 'gold', div: 3, rp: 2 } }, 1150, 0);
  assert.equal(down.event, 'demoted'); assert.deepEqual([down.state.rank.tier, down.state.rank.div, down.state.rank.rp], ['silber', 1, 75]);
  // Holz III fällt nicht tiefer
  assert.equal(play({ ...base, mmr: 400, rank: { tier: 'holz', div: 3, rp: 3 } }, 400, 0).state.rank.rp, 0);
});

test('Champion wird ab 500 RP zur Legende', () => {
  const s = { mmr: 2800, games: 50, placed: true, promo: null, shield: 0, streak: 0, peak: null, rank: { tier: 'champion', div: 0, rp: 495 } };
  const r = play(s, 2800, 1);
  assert.equal(r.event, 'legend'); assert.equal(r.state.rank.tier, 'legende');
});

test('Embleme: jede Stufe ergibt ein SVG mit eindeutigen ids', () => {
  for (const t of TIERS) {
    const a = rankEmblem(t.id, t.divs ? 1 : 0), b = rankEmblem(t.id, 1);
    assert.match(a, /^<svg[\s\S]*<\/svg>$/);
    assert.notEqual(a.match(/id="(rk\d+)m"/)[1], b.match(/id="(rk\d+)m"/)[1]);
  }
});
