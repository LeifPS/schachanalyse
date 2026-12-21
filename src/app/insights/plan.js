// Wochen-Lernplan aus dem Insights-Bericht (ohne DOM). Die schwächste Kategorie bekommt
// drei Tage, die zweite zwei, die dritte einen; der siebte Tag ist Wiederholung.
// Aufgaben verweisen auf Bereiche der App; gibt es einen spezialisierten Bereich
// (Trainer, Puzzles, Lektionen), wird er genommen, sonst ein vorhandener Ersatz.
import { CATS } from './metrics.js';

// Montag der Woche als JJJJ-MM-TT (Ortszeit)
export function weekStart(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export const DAY_NAMES = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

// Aufgaben je Kategorie: [Bereich, Ersatzbereiche…], Titel, Text, Minuten
const TASKS = {
  tac: [
    { routes: ['puzzles', 'path'], title: 'Taktik-Aufgaben', text: 'Vor jedem Zug Schachs, Schlagzüge und Drohungen prüfen.', min: 15 },
    { routes: ['trainers', 'train'], title: 'Patzer aus deinen Partien', text: 'Die Stellungen, in denen du gepatzt hast: finde den sicheren Zug.', min: 10 },
  ],
  open: [
    { routes: ['repertoire', 'openings'], title: 'Eröffnungslinien wiederholen', text: 'Die Linien, die du am häufigsten spielst, aus dem Kopf.', min: 15 },
    { routes: ['openings'], title: 'Eine neue Linie lernen', text: 'Eine Antwort auf den Zug, nach dem du am öftesten schlecht stehst.', min: 10 },
  ],
  end: [
    { routes: ['lessons', 'path'], title: 'Endspiel-Grundlagen', text: 'Ein Endspiel-Thema durcharbeiten und nachspielen.', min: 15 },
    { routes: ['trainers', 'train'], title: 'Endspielfehler aus deinen Partien', text: 'Spiel deine Endspielstellungen nochmal, diesmal genau.', min: 10 },
  ],
  conv: [
    { routes: ['trainers', 'insights'], title: 'Vorteil verwerten', text: 'Gewonnene Stellungen aus deinen Partien zu Ende spielen.', min: 15, detail: 'conv' },
    { routes: ['train'], title: 'Einfach gewinnen', text: 'Im Vorteil: tauschen, Gegenspiel verhindern, keine Hektik.', min: 10 },
  ],
  def: [
    { routes: ['trainers', 'insights'], title: 'Verteidigen üben', text: 'Schlechte Stellungen aus deinen Partien halten.', min: 15, detail: 'def' },
    { routes: ['puzzles', 'path'], title: 'Gegenchancen finden', text: 'Aufgaben, in denen die beste Verteidigung gesucht ist.', min: 10 },
  ],
  time: [
    { routes: ['play', 'insights'], title: 'Partie mit Zeitziel', text: 'Spiele 2 Partien: nie unter 10 % deiner Zeit, Eröffnung zügig.', min: 20, detail: 'time' },
    { routes: ['puzzles', 'path'], title: 'Schnell und sicher', text: 'Leichte Aufgaben auf Tempo, damit Muster schneller sitzen.', min: 10 },
  ],
};
const REVIEW = { routes: ['train'], title: 'Eigene Fehler wiederholen', text: 'Die fälligen Stellungen aus deinen Partien.', min: 10 };
const GAME = { routes: ['stats', 'start'], title: 'Neue Partien analysieren', text: 'Damit der nächste Bericht deine Fortschritte zeigt.', min: 5 };

function pickRoute(routes, has) {
  return routes.find(r => has(r)) || routes[routes.length - 1];
}

/**
 * @param report  Ergebnis von insightReport
 * @param has     (routeId) => boolean, ob es den Bereich in dieser App-Version gibt
 * @returns {{ week, focus: string[], days: { name, cat, tasks: {id, cat, title, text, min, route, detail}[] }[] }}
 */
export function weekPlan(report, has = () => true, date = new Date()) {
  const week = weekStart(date);
  const ranked = report?.ranked?.length ? report.ranked : ['tac', 'open', 'end'];
  const focus = ranked.slice(0, 3);
  while (focus.length < 3) focus.push(['tac', 'end', 'open'].find(c => !focus.includes(c)));
  const order = [focus[0], focus[1], focus[0], focus[2], focus[1], focus[0], null];
  const days = order.map((cat, d) => {
    const tasks = [];
    if (cat) {
      const list = TASKS[cat];
      const t = list[d % list.length === 0 ? 0 : (d % 2)];
      tasks.push(task(t, cat, d, 0, has));
      tasks.push(task(REVIEW, cat, d, 1, has));
    } else {
      // Sonntag: Mischung und neue Partien
      tasks.push(task(TASKS[focus[0]][1], focus[0], d, 0, has));
      tasks.push(task(GAME, null, d, 1, has));
    }
    return { name: DAY_NAMES[d], cat, tasks };
  });
  return { week, focus, days };
}

function task(t, cat, d, n, has) {
  return { id: `${d}-${n}`, cat, title: t.title, text: t.text, min: t.min, route: pickRoute(t.routes, has), detail: t.detail || null };
}

export const catName = id => CATS[id]?.name || 'Wiederholung';
