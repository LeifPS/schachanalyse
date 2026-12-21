import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newPlayer, applyResult, ladder, ladderForMmr, rankAt, rankName, rpDelta, STEPS, TIERS, PLACEMENT_GAMES } from '../src/app/ranked/ranks.js';
import { rankEmblem } from '../src/app/ranked/art.js';

const play = (s, opp, score, extra) => applyResult(s, opp, score, extra);

test('Leiter: Bauer bis Dame mit Stufe I–III, König einzeln', () => {
  assert.equal(STEPS.length, 5 * 3 + 1);
  assert.deepEqual(rankAt(0), { tier: 'bauer', div: 1, rp: 0 });
  assert.deepEqual(rankAt(ladder({ tier: 'laeufer', div: 3, rp: 40 })), { tier: 'laeufer', div: 3, rp: 40 });
  assert.equal(rankName({ tier: 'turm', div: 2, rp: 0 }), 'Turm II');
  assert.equal(rankName({ tier: 'koenig', div: 0, rp: 0 }), 'König');
  // MMR an der Ranggrenze landet in Stufe I dieses Rangs
  for (const t of TIERS) assert.deepEqual([rankAt(ladderForMmr(t.mmr)).tier, rankAt(ladderForMmr(t.mmr)).div], [t.id, t.divs ? 1 : 0]);
});

test('Platzierung nach fünf Partien, höchstens Turm I', () => {
  let s = newPlayer(1450);
  for (let i = 0; i < PLACEMENT_GAMES - 1; i++) { const r = play(s, 1450, 1); assert.equal(r.event, null); s = r.state; }
  const r = play(s, 1450, 1);
  assert.equal(r.event, 'placed');
  assert.equal(r.state.rank.tier, 'laeufer');
  let strong = newPlayer(2600);
  for (let i = 0; i < PLACEMENT_GAMES; i++) strong = play(strong, 2600, 1).state;
  assert.deepEqual([strong.rank.tier, strong.rank.div], ['turm', 1]);
});

test('Rang unter der Stärke: Siege geben mehr, Niederlagen kosten weniger', () => {
  const low = { mmr: 1800, rank: { tier: 'springer', div: 1, rp: 0 }, streak: 0 };
  const fair = { mmr: 1000, rank: { tier: 'springer', div: 1, rp: 0 }, streak: 0 };
  assert.ok(rpDelta(low, 1800, 1).total > rpDelta(fair, 1000, 1).total);
  assert.ok(rpDelta(low, 1800, 0).total > rpDelta(fair, 1000, 0).total);
  assert.equal(rpDelta(fair, 1000, 1, { accuracy: 95, brilliant: 1 }).bonus.length, 2);
  assert.ok(rpDelta(fair, 1000, 1, { accuracy: 95, brilliant: 3 }).total - rpDelta(fair, 1000, 1).total <= 5);
});

test('Stufe hoch, Aufstiegspartie, Abstiegsschutz', () => {
  const base = { mmr: 1150, games: 20, placed: true, promo: null, shield: 0, streak: 0, peak: null };
  let r = play({ ...base, rank: { tier: 'springer', div: 2, rp: 95 } }, 1150, 1);
  assert.equal(r.event, 'divup'); assert.equal(r.state.rank.div, 3);
  r = play({ ...base, rank: { tier: 'springer', div: 3, rp: 95 } }, 1150, 1);
  assert.equal(r.event, 'promo'); assert.equal(r.state.promo, true);
  const lost = play(r.state, 1150, 0);
  assert.equal(lost.event, 'promo-failed'); assert.equal(lost.state.rank.rp, 80);
  const won = play(r.state, 1150, 1);
  assert.equal(won.event, 'promoted'); assert.deepEqual([won.state.rank.tier, won.state.rank.div], ['laeufer', 1]);
  const sh = play({ ...won.state, rank: { tier: 'laeufer', div: 1, rp: 2 } }, 1150, 0);
  assert.equal(sh.event, 'shielded'); assert.equal(sh.state.rank.tier, 'laeufer');
  const down = play({ ...base, rank: { tier: 'laeufer', div: 1, rp: 2 } }, 1150, 0);
  assert.equal(down.event, 'demoted'); assert.deepEqual([down.state.rank.tier, down.state.rank.div, down.state.rank.rp], ['springer', 3, 75]);
  assert.equal(play({ ...base, mmr: 400, rank: { tier: 'bauer', div: 1, rp: 3 } }, 400, 0).state.rank.rp, 0);
  // Dame III → König
  const k = play({ ...base, mmr: 2450, promo: true, rank: { tier: 'dame', div: 3, rp: 100 } }, 2450, 1);
  assert.deepEqual([k.event, k.state.rank.tier, k.state.rank.div], ['promoted', 'koenig', 0]);
});

test('Embleme: jede Stufe ergibt ein SVG mit eindeutigen ids', () => {
  for (const t of TIERS) {
    const a = rankEmblem(t.id, t.divs ? 1 : 0), b = rankEmblem(t.id, t.divs ? 3 : 0);
    assert.match(a, /^<svg[\s\S]*<\/svg>$/);
    assert.notEqual(a.match(/id="(rk\d+)m"/)[1], b.match(/id="(rk\d+)m"/)[1]);
  }
});
