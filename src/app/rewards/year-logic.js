// Jahresrückblick: reine Auswertung (testbar). Eingabe sind die Partie-Datensätze
// des Spielerprofils (profile/parse.js normalizeGame) und der eigene Trainings-Stand.
import { TC_NAMES } from '../profile/build.js';

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
export { MONTHS, WEEKDAYS };

const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const pts = r => (r.res === 'win' ? 1 : r.res === 'draw' ? 0.5 : 0);

// Grobe Spieldauer einer Partie in Minuten (beide Uhren)
export function gameMinutes(r) {
  const moves = (r.plies || 0) / 2;
  if (r.clock?.avg) return (moves * r.clock.avg * 2) / 60;
  const m = /^(\d+)(?:\+(\d+))?$/.exec(r.timeControl || '');
  if (m) return Math.min((+m[1] * 2 + moves * 2 * (+m[2] || 0)) / 60, (+m[1] * 2) / 60 + 30) * 0.7;
  return r.tc === 'daily' ? 0 : moves * 0.25;
}

/**
 * records: Partie-Datensätze, year: Jahr, train: { days: {tag:{xp}}, goal, puzDays: {tag:n}, playGames }
 */
export function yearSummary(records, { year = new Date().getFullYear(), train = {} } = {}) {
  const from = Date.UTC(year, 0, 1) / 1000 - 14 * 3600, to = Date.UTC(year + 1, 0, 1) / 1000 + 14 * 3600;
  const list = (records || []).filter(r => r && r.end >= from && r.end < to && new Date(r.end * 1000).getFullYear() === year).sort((a, b) => a.end - b.end);
  const out = { year, games: list.length };

  // Ergebnisse
  out.w = list.filter(r => r.res === 'win').length;
  out.d = list.filter(r => r.res === 'draw').length;
  out.l = list.length - out.w - out.d;
  out.score = list.length ? (out.w + out.d / 2) / list.length : null;

  // Zeitkontrollen
  const tcs = {};
  for (const r of list) tcs[r.tc] = (tcs[r.tc] || 0) + 1;
  out.tcs = Object.entries(tcs).sort((a, b) => b[1] - a[1]).map(([tc, n]) => ({ tc, name: TC_NAMES[tc] || tc, n }));
  out.mainTc = out.tcs[0]?.tc || null;

  // Wann gespielt
  const months = Array(12).fill(0), wd = Array(7).fill(0), hours = Array(24).fill(0);
  const days = new Set();
  for (const r of list) {
    const d = new Date(r.end * 1000);
    months[d.getMonth()]++; wd[d.getDay()]++; hours[d.getHours()]++;
    days.add(d.toDateString());
  }
  out.months = months;
  out.busiestMonth = list.length ? months.indexOf(Math.max(...months)) : null;
  out.weekday = list.length ? wd.indexOf(Math.max(...wd)) : null;
  out.hours = hours;
  out.night = list.filter(r => { const h = new Date(r.end * 1000).getHours(); return h >= 23 || h < 5; }).length;
  out.morning = list.filter(r => { const h = new Date(r.end * 1000).getHours(); return h >= 5 && h < 9; }).length;
  out.playDays = days.size;
  out.minutes = Math.round(list.reduce((a, r) => a + gameMinutes(r), 0));
  out.moves = Math.round(list.reduce((a, r) => a + (r.plies || 0), 0) / 2);
  // Meiste Partien an einem Tag
  const perDay = {};
  for (const r of list) { const k = new Date(r.end * 1000).toDateString(); perDay[k] = (perDay[k] || 0) + 1; }
  const top = Object.entries(perDay).sort((a, b) => b[1] - a[1])[0];
  out.maxDay = top ? { date: new Date(top[0]).getTime(), n: top[1] } : null;

  // Wertung in der Haupt-Zeitkontrolle
  const main = list.filter(r => r.tc === out.mainTc && r.rating != null && r.rated !== false);
  if (main.length) {
    const peak = main.reduce((a, r) => (r.rating > a.rating ? r : a), main[0]);
    out.rating = { tc: out.mainTc, start: main[0].rating, end: main.at(-1).rating, peak: peak.rating, peakAt: peak.end * 1000, low: Math.min(...main.map(r => r.rating)) };
    out.rating.delta = out.rating.end - out.rating.start;
    out.ratingSeries = main.map(r => [r.end, r.rating]);
  } else out.rating = null;

  // Bester Sieg, Siegesserie, Lieblingsgegner
  const wins = list.filter(r => r.res === 'win' && r.oppRating != null);
  const best = wins.reduce((a, r) => (!a || r.oppRating > a.oppRating ? r : a), null);
  out.bestWin = best ? { opp: best.oppName, rating: best.oppRating, my: best.rating, at: best.end * 1000, url: best.url, tc: best.tc } : null;
  let run = 0, maxRun = 0;
  for (const r of list) { run = r.res === 'win' ? run + 1 : 0; maxRun = Math.max(maxRun, run); }
  out.winStreak = maxRun;
  const opp = {};
  for (const r of list) { const k = r.oppName; if (!k) continue; const o = (opp[k] ||= { name: k, n: 0, pts: 0 }); o.n++; o.pts += pts(r); }
  const rival = Object.values(opp).sort((a, b) => b.n - a.n)[0];
  out.rival = rival && rival.n >= 3 ? rival : null;
  out.opponents = Object.keys(opp).length;

  // Eröffnungen je Farbe
  const fams = color => {
    const m = {};
    for (const r of list) if (r.color === color && r.opening?.family && r.opening.family !== 'Unbekannt') { const o = (m[r.opening.family] ||= { name: r.opening.family, n: 0, pts: 0 }); o.n++; o.pts += pts(r); }
    return Object.values(m).map(o => ({ ...o, score: o.pts / o.n })).sort((a, b) => b.n - a.n).slice(0, 3);
  };
  out.openings = { white: fams('white'), black: fams('black') };
  const allF = [...out.openings.white, ...out.openings.black].filter(o => o.n >= 5);
  out.bestOpening = allF.sort((a, b) => b.score - a.score)[0] || null;

  // Genauigkeit
  const accs = list.filter(r => Number.isFinite(r.acc));
  out.acc = avg(accs.map(r => r.acc));
  const bAcc = accs.reduce((a, r) => (!a || r.acc > a.acc ? r : a), null);
  out.bestAcc = bAcc ? { acc: bAcc.acc, opp: bAcc.oppName, at: bAcc.end * 1000, url: bAcc.url, res: bAcc.res } : null;
  out.accGames = accs.length;

  // Wie gewonnen
  out.winsByMate = list.filter(r => r.res === 'win' && r.how === 'matt').length;
  out.winsOnTime = list.filter(r => r.res === 'win' && r.how === 'zeit').length;
  out.lossesOnTime = list.filter(r => r.res === 'loss' && r.how === 'zeit').length;
  out.longest = list.reduce((a, r) => Math.max(a, Math.ceil((r.plies || 0) / 2)), 0);
  out.quickest = list.filter(r => r.res === 'win' && r.plies).reduce((a, r) => (!a || r.plies < a.plies ? r : a), null);
  out.quickest = out.quickest ? { moves: Math.ceil(out.quickest.plies / 2), opp: out.quickest.oppName, url: out.quickest.url } : null;

  // Training in Afterchess
  const td = Object.entries(train.days || {}).filter(([k]) => k.startsWith(String(year)));
  out.train = {
    xp: td.reduce((a, [, d]) => a + (d?.xp || 0), 0),
    days: td.filter(([, d]) => d?.xp > 0).length,
    goalDays: td.filter(([, d]) => d?.xp >= (train.goal || 60)).length,
    streak: longestRun(td.filter(([, d]) => d?.xp >= (train.goal || 60)).map(([k]) => k)),
    puzzles: Object.entries(train.puzDays || {}).filter(([k]) => k.startsWith(String(year))).reduce((a, [, n]) => a + (n || 0), 0),
  };

  out.persona = persona(out);
  return out;
}

function longestRun(keys) {
  const s = [...keys].sort();
  let best = 0, run = 0, prev = null;
  for (const k of s) {
    const t = Date.parse(k + 'T12:00:00Z');
    run = prev != null && Math.round((t - prev) / 864e5) === 1 ? run + 1 : 1;
    best = Math.max(best, run); prev = t;
  }
  return best;
}

// Schach-Typ aus dem Jahr (für die letzte Karte)
export const PERSONAS = {
  marathon: { name: 'Der Marathonläufer', icon: 'infinity', text: 'Du spielst unermüdlich. Kaum jemand hat so viele Partien auf dem Konto.' },
  blitz: { name: 'Der Blitzkrieger', icon: 'bolt', text: 'Schnell, schneller, du. Bullet und Blitz sind dein Zuhause.' },
  thinker: { name: 'Der Denker', icon: 'bulb', text: 'Du nimmst dir Zeit, und das sieht man an deiner Genauigkeit.' },
  attacker: { name: 'Der Angreifer', icon: 'swords', text: 'Viele deiner Siege enden mit Matt. Du gehst auf den König.' },
  climber: { name: 'Der Aufsteiger', icon: 'chart', text: 'Deine Wertung kennt dieses Jahr nur eine Richtung.' },
  nightowl: { name: 'Die Nachteule', icon: 'moon', text: 'Wenn andere schlafen, spielst du deine besten Züge.' },
  student: { name: 'Der Lernende', icon: 'books', text: 'Du trainierst fast jeden Tag. Das zahlt sich aus.' },
  fighter: { name: 'Der Kämpfer', icon: 'shield', text: 'Lange Partien, zähe Verteidigung. Du gibst nie auf.' },
  allround: { name: 'Der Allrounder', icon: 'spark', text: 'Ausgewogen in allem: Eröffnung, Mittelspiel, Endspiel.' },
};
export function persona(y) {
  if (!y.games && !y.train?.days) return PERSONAS.allround;
  const scores = {
    climber: y.rating && y.rating.delta >= 100 ? y.rating.delta / 100 : 0,
    marathon: y.games >= 1500 ? 2 + y.games / 2000 : y.games >= 700 ? 1.5 : 0,
    blitz: y.tcs?.[0]?.tc === 'bullet' && y.tcs[0].n / y.games > 0.6 ? 1.8 : 0,
    thinker: y.acc != null && y.acc >= 80 && ['rapid', 'daily'].includes(y.mainTc) ? 1.6 : 0,
    attacker: y.w ? (y.winsByMate / y.w) * 4 : 0,
    nightowl: y.games ? (y.night / y.games) * 5 : 0,
    student: (y.train?.days || 0) >= 100 ? 2.2 : (y.train?.days || 0) >= 40 ? 1.4 : 0,
    fighter: y.longest >= 90 ? 1.2 : 0,
  };
  const top = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return top[1] >= 1 ? PERSONAS[top[0]] : PERSONAS.allround;
}
