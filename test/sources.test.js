import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { normalizeLichess, pgnFromJson, splitNdjson, streamGames, gameIdFromUrl, gamesUrl, speedToTc, clockUse, accountSummary, validUser } from '../src/app/sources/lichess.js';
import { lichessToChesscom } from '../src/app/sources/rating.js';
import { selectGames, BulkRunner, newState, enqueueFront, eta, fmtDuration, MAX_GAMES } from '../src/app/sources/queue.js';
import { summarize, siteOfId } from '../src/app/sources/summary.js';
import { buildProfile } from '../src/app/profile/build.js';

// Partie im Format von /api/games/user (NDJSON, pgnInJson, clocks, opening, accuracy)
const LI = {
  id: 'AbCd1234', rated: true, variant: 'standard', speed: 'blitz', perf: 'blitz',
  createdAt: Date.UTC(2026, 11, 1, 18, 0), lastMoveAt: Date.UTC(2026, 11, 1, 18, 9), status: 'resign',
  players: {
    white: { user: { name: 'LeifTest', id: 'leiftest' }, rating: 1800, ratingDiff: 6, analysis: { inaccuracy: 2, mistake: 1, blunder: 0, acpl: 30, accuracy: 88 } },
    black: { user: { name: 'Gegner', id: 'gegner' }, rating: 1750, ratingDiff: -6, analysis: { accuracy: 71 } },
  },
  winner: 'white',
  opening: { eco: 'C50', name: 'Italian Game: Giuoco Piano', ply: 5 },
  moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 d5',
  clocks: [30003, 30003, 29800, 29700, 29500, 29600, 29000, 29100, 28000, 28800, 27500, 28500, 27000, 28000, 26000, 27000],
  clock: { initial: 300, increment: 3, totalTime: 420 },
};

test('Lichess-Partie wird zum Profil-Datensatz', () => {
  const r = normalizeLichess(LI, 'LeifTest');
  assert.equal(r.id, 'li-AbCd1234');
  assert.equal(r.site, 'lichess');
  assert.equal(r.color, 'white');
  assert.equal(r.res, 'win');
  assert.equal(r.how, 'aufgabe');
  assert.equal(r.tc, 'blitz');
  assert.equal(r.ratingLi, 1800);
  assert.ok(r.rating < 1800 && r.rating > 1300, 'auf chess.com-Skala umgerechnet');
  assert.equal(r.acc, 88); assert.equal(r.oppAcc, 71);
  assert.equal(r.opening.family, 'Italian Game'); assert.equal(r.opening.eco, 'C50');
  assert.equal(r.plies, 16);
  assert.deepEqual(r.line.slice(0, 3), ['e4', 'e5', 'Nf3']);
  assert.equal(r.end, Math.round(LI.lastMoveAt / 1000));
  assert.ok(r.clock && r.clock.avg > 0);
  // Aus Sicht von Schwarz
  const b = normalizeLichess(LI, 'gegner');
  assert.equal(b.color, 'black'); assert.equal(b.res, 'loss'); assert.match(b.url, /\/black$/);
});

test('Varianten, abgebrochene und fremde Partien werden ausgelassen', () => {
  assert.equal(normalizeLichess({ ...LI, variant: 'chess960' }, 'leiftest'), null);
  assert.equal(normalizeLichess({ ...LI, status: 'aborted' }, 'leiftest'), null);
  assert.equal(normalizeLichess(LI, 'jemand'), null);
  const draw = normalizeLichess({ ...LI, winner: undefined, status: 'draw' }, 'leiftest');
  assert.equal(draw.res, 'draw'); assert.equal(draw.how, 'einigung');
  const bot = normalizeLichess({ ...LI, players: { ...LI.players, black: { aiLevel: 5 } } }, 'leiftest');
  assert.equal(bot.bot, true); assert.equal(bot.oppName, 'Stockfish Stufe 5');
});

test('PGN aus JSON ist mit chess.js lesbar, inklusive Uhrzeiten', () => {
  const pgn = pgnFromJson(LI);
  const c = new Chess();
  c.loadPgn(pgn);
  assert.equal(c.history().length, 16);
  assert.equal(c.getHeaders().White, 'LeifTest');
  assert.equal(c.getHeaders().TimeControl, '300+3');
  assert.match(pgn, /\[%clk 0:05:00\]/);
  assert.match(pgn, /1-0\n$/);
});

test('Bedenkzeit aus Lichess-Uhren (Hundertstel)', () => {
  const c = clockUse(LI.clocks, LI.clock, 'white');
  assert.ok(c.avg > 3 && c.avg < 20);
  assert.equal(c.low, false);
  assert.equal(clockUse([], LI.clock, 'white'), null);
});

test('Zeitklassen, Namen, Links', () => {
  assert.equal(speedToTc('classical'), 'rapid');
  assert.equal(speedToTc('correspondence'), 'daily');
  assert.equal(speedToTc('ultraBullet'), 'bullet');
  assert.ok(validUser('DrNykterstein')); assert.ok(!validUser('a b')); assert.ok(!validUser(''));
  assert.equal(gameIdFromUrl('https://lichess.org/AbCd1234'), 'AbCd1234');
  assert.equal(gameIdFromUrl('lichess.org/AbCd1234wxyz'), 'AbCd1234');
  assert.equal(gameIdFromUrl('https://lichess.org/AbCd1234/black#12'), 'AbCd1234');
  assert.equal(gameIdFromUrl('AbCd1234'), 'AbCd1234');
  assert.equal(gameIdFromUrl('https://chess.com/game/1'), null);
  const u = new URL(gamesUrl('leif', { max: 500, since: 123 }));
  assert.equal(u.searchParams.get('max'), '500'); assert.equal(u.searchParams.get('since'), '123');
  assert.equal(u.searchParams.get('pgnInJson'), 'true'); assert.equal(u.searchParams.get('clocks'), 'true');
});

test('Kontoübersicht', () => {
  const s = accountSummary({ id: 'x', username: 'X', perfs: { blitz: { games: 10, rating: 1900, prov: false }, bullet: { games: 0, rating: 1500 } }, count: { all: 12 } });
  assert.deepEqual(Object.keys(s.perfs), ['blitz']);
  assert.equal(s.games, 12);
});

test('Wertungsumrechnung ist monoton und plausibel', () => {
  let prev = -Infinity;
  for (let r = 400; r <= 3200; r += 50) { const v = lichessToChesscom(r, 'blitz'); assert.ok(v >= prev); prev = v; }
  assert.equal(lichessToChesscom(null), null);
  assert.ok(lichessToChesscom(1500, 'blitz') < 1500);
  assert.equal(lichessToChesscom(3000, 'blitz'), 3000);
});

test('NDJSON zerlegen, auch über Stückgrenzen', () => {
  const { items, rest } = splitNdjson('{"a":1}\n{"b":2}\n{"c":');
  assert.equal(items.length, 2); assert.equal(rest, '{"c":');
  assert.equal(splitNdjson(rest + '3}\n').items[0].c, 3);
});

test('Partien als Strom laden (mit gestücktem Body)', async () => {
  const text = [LI, { ...LI, id: 'Zz9yXw87' }].map(g => JSON.stringify(g)).join('\n') + '\n';
  const enc = new TextEncoder().encode(text);
  const chunks = [enc.slice(0, 50), enc.slice(50, 700), enc.slice(700)];
  let seenUrl = null, seenAccept = null;
  const fetchFn = async (url, o) => {
    seenUrl = url; seenAccept = o.headers.Accept;
    let k = 0;
    return { ok: true, status: 200, body: { getReader: () => ({ read: async () => k < chunks.length ? { value: chunks[k++], done: false } : { done: true } }) } };
  };
  const got = [];
  const n = await streamGames('LeifTest', { max: 10 }, g => got.push(g.id), { fetchFn });
  assert.equal(n, 2);
  assert.deepEqual(got, ['AbCd1234', 'Zz9yXw87']);
  assert.match(seenUrl, /api\/games\/user\/LeifTest/);
  assert.equal(seenAccept, 'application/x-ndjson');
});

test('Unbekannter Spieler meldet 404', async () => {
  await assert.rejects(streamGames('niemand', {}, () => {}, { fetchFn: async () => ({ ok: false, status: 404 }) }), e => e.status === 404);
});

// ---------- Warteschlange ----------
const rec = (id, end, extra = {}) => ({ id, end, pgn: '1. e4', plies: 40, tc: 'blitz', rated: true, site: 'lichess', owner: 'leif', ...extra });

test('Auswahl: neueste zuerst, Filter, Bereits-analysiert, Höchstzahl', () => {
  const R = [rec('a', 1), rec('b', 3), rec('c', 2, { tc: 'bullet' }), rec('d', 4, { rated: false }), rec('e', 5, { plies: 4 }), rec('f', 6, { site: 'chesscom', owner: 'Leif' }), rec('b', 3)];
  assert.deepEqual(selectGames(R, { max: 10 }).map(r => r.id), ['f', 'd', 'b', 'c', 'a']);
  assert.deepEqual(selectGames(R, { max: 10, ratedOnly: true, tcs: new Set(['blitz']) }).map(r => r.id), ['f', 'b', 'a']);
  assert.deepEqual(selectGames(R, { max: 10, accounts: new Set(['lichess:leif']) }).map(r => r.id), ['d', 'b', 'c', 'a']);
  assert.deepEqual(selectGames(R, { max: 2, done: new Set(['f']) }).map(r => r.id), ['d', 'b']);
  const many = Array.from({ length: 1500 }, (_, i) => rec('x' + i, i));
  assert.equal(selectGames(many, { max: 5000 }).length, MAX_GAMES);
});

test('Restzeit und Dauer', () => {
  const s = { ...newState(['a', 'b', 'c', 'd'], { depth: 12 }), pos: 2, analyzed: 2, spentMs: 20000 };
  assert.equal(eta(s), 20);
  assert.equal(fmtDuration(30), '30 s'); assert.equal(fmtDuration(600), '10 min'); assert.equal(fmtDuration(3900), '1 h 5 min');
});

test('Neue Partien werden vorn eingereiht', () => {
  const s = { ...newState(['a', 'b', 'c']), pos: 1 };
  const t = enqueueFront(s, ['x', 'b', 'y']);
  assert.deepEqual(t.ids, ['a', 'x', 'y', 'b', 'c']);
  assert.equal(t.total, 5);
});

const noSleep = () => new Promise(r => setImmediate(r));

test('Runner arbeitet alles ab, zählt Fehler, speichert nach jeder Partie', async () => {
  const saves = [];
  const r = new BulkRunner(newState(['a', 'b', 'c']), {
    analyze: async id => id === 'b' ? { ok: false, error: 'kaputt' } : { ok: true, result: { acc: 80 } },
    save: s => saves.push(s.pos), sleep: noSleep,
  });
  const end = await r.start();
  assert.equal(end.status, 'done');
  assert.deepEqual(end.done, ['a', 'c']);
  assert.equal(end.failed[0].id, 'b');
  assert.ok(saves.includes(3));
});

test('Runner wartet, solange die Engine belegt ist, und setzt die Partie fort', async () => {
  let busy = false, calls = 0;
  const events = [];
  const r = new BulkRunner(newState(['a', 'b']), {
    analyze: async (id, { cancelled }) => {
      calls++;
      if (id === 'a' && calls === 1) { busy = true; return cancelled() ? null : { ok: true }; }
      return { ok: true };
    },
    isBusy: () => busy,
    onChange: (s, ev) => { events.push(ev); if (ev === 'wait') setTimeout(() => { busy = false; }, 5); },
    sleep: () => new Promise(r => setTimeout(r, 2)),
  });
  const end = await r.start();
  assert.equal(end.status, 'done');
  assert.deepEqual(end.done, ['a', 'b']);
  assert.equal(calls, 3, 'Partie a wurde nach dem Warten erneut angestoßen');
  assert.ok(events.includes('wait'));
});

test('Anhalten und Fortsetzen', async () => {
  let release;
  const gate = new Promise(r => { release = r; });
  const r = new BulkRunner(newState(['a', 'b', 'c']), {
    analyze: async id => { if (id === 'b') await gate; return { ok: true }; },
    sleep: () => new Promise(r => setTimeout(r, 1)),
  });
  const p = r.start();
  await new Promise(r => setTimeout(r, 5));
  r.pause();
  assert.equal(r.state.status, 'paused');
  release();
  await new Promise(r => setTimeout(r, 10));
  assert.ok(r.state.pos <= 2, 'pausiert: keine neue Partie');
  r.resume();
  const end = await p;
  assert.equal(end.status, 'done');
  assert.equal(end.done.length, 3);
});

test('Abbrechen beendet die Schleife', async () => {
  const r = new BulkRunner(newState(['a', 'b', 'c']), {
    analyze: async () => { r.stop(); return { ok: true }; }, sleep: noSleep,
  });
  const end = await r.start();
  assert.equal(end.status, 'idle');
  assert.equal(end.pos, 1);
});

// ---------- Auswertung und Profil ----------
test('Auswertung je Quelle, Motive, Monate', () => {
  const entries = [
    { id: 'li-1', side: 'white', date: '2026.11.03', sum: { acc: 80, errs: 2, score: 1 }, tags: [{ cls: 'F', motif: 'haengend', phase: 'mid', flags: ['zeitnot'] }, { cls: 'D', motif: 'gabel_erlaubt', phase: 'open', flags: [] }] },
    { id: 'cc-2', side: 'black', date: '2026.12.01', sum: { acc: 70, errs: 1, score: 0 }, tags: [{ cls: 'F', motif: 'haengend', phase: 'end', flags: ['hastig'] }] },
    { id: 'x', side: null, sum: null },
  ];
  const s = summarize(entries, new Map([['li-1', { tc: 'blitz', end: Date.UTC(2026, 10, 3) / 1000 }]]));
  assert.equal(s.all.games, 2); assert.equal(s.all.acc, 75); assert.equal(s.all.score, 50);
  assert.equal(s.bySite.lichess.acc, 80); assert.equal(s.bySite.chesscom.acc, 70);
  assert.equal(s.motifs[0].key, 'haengend'); assert.equal(s.motifs[0].n, 2);
  assert.deepEqual(s.months.map(m => m.month), ['2026-11', '2026-12']);
  assert.equal(s.byTc.blitz.games, 1);
  assert.equal(siteOfId('li-x'), 'lichess'); assert.equal(siteOfId('frei-1'), 'other');
});

test('Profil lässt sich aus gemischten Quellen bauen', () => {
  const li = normalizeLichess(LI, 'leiftest');
  const cc = { ...li, id: 'cc-1', site: undefined, rating: 1500, oppRating: 1450, end: li.end - 86400 };
  const p = buildProfile([li, cc], { user: 'leiftest', now: li.end * 1000 + 1000 });
  assert.equal(p.overall.games, 2);
  assert.equal(p.byTc.blitz.games, 2);
  assert.ok(p.openings);
});
