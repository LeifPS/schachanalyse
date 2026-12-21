// Lektionen: reine Logik ohne Browser (in Node testbar).
// Eine Lektion besteht aus Schritten:
//   info  – Erklärung zu einer Stellung, optional mit Pfeilen, Markierungen und vorgeführten Zügen
//   move  – Zug (oder Zugfolge) finden; der Gegner antwortet wie vorgegeben
//   quiz  – Frage mit Antwortmöglichkeiten zur Stellung
//   drill – Stellung gegen Tablebase oder Stockfish ausspielen, bis das Ziel erreicht ist
import { Chess } from 'chess.js';

export const GOALS = {
  mate: 'Setze matt',
  promote: 'Bringe einen Bauern zur Dame',
  win: 'Gewinne die Stellung',
  draw: 'Halte das Remis',
};

// Stellung eines Schritts: FEN oder Züge ab der Grundstellung (SAN, durch Leerzeichen getrennt)
export function stepFen(step) {
  if (step.fen) return step.fen;
  const c = new Chess();
  for (const san of splitMoves(step.setup)) c.move(san);
  return c.fen();
}

export const splitMoves = s => Array.isArray(s) ? s : String(s || '').trim().split(/\s+/).filter(Boolean);
export const cleanSan = s => String(s).replace(/[+#!?]/g, '');

// Passt der gespielte Zug zu einer Vorgabe? '#' = jedes Matt, sonst SAN (Schach-Zeichen egal)
export function moveMatches(chess, move, want) {
  const list = Array.isArray(want) ? want : [want];
  return list.some(w => {
    if (w === '#') { const t = new Chess(chess.fen()); t.move(move.san); return t.isCheckmate(); }
    return cleanSan(w) === cleanSan(move.san);
  });
}

// Wer ist in der Stellung am Zug, als Brettfarbe
export const sideOf = fen => (fen.split(' ')[1] === 'b' ? 'black' : 'white');

// Steine auf dem Brett (für die Tablebase: höchstens 7)
export const pieceCount = fen => (fen.split(' ')[0].match(/[a-z]/gi) || []).length;

// Material einer Farbe als Zeichenkette, z. B. "KQ"
export function material(fen, color) {
  const board = fen.split(' ')[0];
  const want = color === 'w' ? /[KQRBNP]/g : /[kqrbnp]/g;
  return (board.match(want) || []).map(x => x.toUpperCase()).sort((a, b) => 'KQRBNP'.indexOf(a) - 'KQRBNP'.indexOf(b)).join('');
}

// Reicht das Material sicher zum Matt, wenn der Gegner nur noch den König hat?
export function trivialWin(fen, color) {
  const opp = color === 'w' ? 'b' : 'w';
  if (material(fen, opp) !== 'K') return false;
  const m = material(fen, color);
  if (/[QR]/.test(m)) return true;
  const b = (m.match(/B/g) || []).length, n = (m.match(/N/g) || []).length;
  return b >= 2 || (b >= 1 && n >= 1);
}

// ---------- Drill-Bewertung ----------
// Ein Orakel (Tablebase oder Engine) liefert für die Stellung nach dem Zug des Spielers
// ein Urteil aus Sicht des Spielers: 'win' | 'draw' | 'loss' (oder null = unbekannt).
// Vor dem Zug kennen wir das Urteil der Ausgangsstellung (soll). Wird es schlechter,
// war der Zug ein Fehler.
const RANK = { loss: 0, draw: 1, win: 2 };
export function worsened(before, after) {
  if (!before || !after) return false;
  return RANK[after] < RANK[before];
}

// Tablebase-Kategorie (Sicht der Seite am Zug) → Urteil aus Sicht des Spielers.
// Nach dem Zug des Spielers ist der Gegner am Zug, also umdrehen.
export function verdictFromTb(category, playerToMove) {
  if (!category || category === 'unknown') return null;
  const base = { win: 'win', 'maybe-win': 'win', 'cursed-win': 'draw', draw: 'draw', 'blessed-loss': 'draw', 'maybe-loss': 'loss', loss: 'loss' }[category] || null;
  if (playerToMove || !base) return base;
  return base === 'win' ? 'loss' : base === 'loss' ? 'win' : 'draw';
}

// Engine-Bewertung (Sicht der Seite am Zug, cp oder mate) → Urteil aus Sicht des Spielers.
// Ab 2,5 Bauern gilt eine Stellung als gewonnen, unter 0,8 als Remis-nah.
export function verdictFromEngine({ cp, mate } = {}, playerToMove) {
  let v;
  if (mate != null) v = mate > 0 ? 'win' : 'loss';
  else if (cp == null) return null;
  else v = cp >= 250 ? 'win' : cp <= -250 ? 'loss' : 'draw';
  if (playerToMove) return v;
  return v === 'win' ? 'loss' : v === 'loss' ? 'win' : 'draw';
}

// Ist das Ziel nach dem Zug des Spielers erreicht? chess = Stellung nach dem Zug,
// move = der Zug (chess.js verbose), color = Farbe des Spielers ('w'/'b'), ply = eigene Züge bisher
export function goalReached(drill, chess, move, color, ownMoves, verdict) {
  const g = drill.goal;
  if (g === 'mate') return chess.isCheckmate();
  if (g === 'promote') return !!move?.promotion && verdict !== 'loss' && verdict !== 'draw';
  if (g === 'win') return chess.isCheckmate() || (trivialWin(chess.fen(), color) && verdict !== 'draw' && verdict !== 'loss');
  if (g === 'draw') {
    if (chess.isDraw() || chess.isStalemate() || chess.isInsufficientMaterial()) return true;
    return ownMoves >= (drill.moves || 15) && verdict !== 'loss';
  }
  return false;
}

// Ist der Drill gescheitert, ohne dass ein Fehler zurückgenommen werden kann?
// (Remis bei Gewinnziel, Matt gegen dich, Zuglimit überschritten)
export function goalFailed(drill, chess, color, ownMoves) {
  if (chess.isCheckmate()) return chess.turn() === color ? 'Du bist matt.' : null;
  if (drill.goal !== 'draw') {
    if (chess.isStalemate()) return 'Patt! Der Gegner hat keinen Zug mehr und steht nicht im Schach. Das ist Remis.';
    if (chess.isInsufficientMaterial()) return 'Zu wenig Material zum Mattsetzen. Remis.';
    if (chess.isThreefoldRepetition()) return 'Dreifache Stellungswiederholung. Remis.';
    if (chess.isDraw()) return 'Remis durch die 50-Züge-Regel.';
    const max = drill.max || 50;
    if (ownMoves >= max) return `Nach ${max} Zügen ist das Ziel noch nicht erreicht.`;
  }
  return null;
}

// Sterne: 3 = fehlerfrei und schnell, 2 = mit Hilfe oder etwas langsamer, 1 = geschafft
export function stars({ mistakes = 0, hints = 0, moves = 0, par = 0 } = {}) {
  let s = 3;
  if (mistakes + hints > 0) s--;
  if (mistakes + hints > 2) s--;
  if (par && moves > Math.ceil(par * 1.5) + 2) s--;
  return Math.max(1, s);
}

// ---------- Fortschritt ----------
export const emptyProgress = () => ({ done: {}, steps: {}, xp: 0, last: '' });

// Lektion abgeschlossen: beste Sternzahl merken, XP nur für Verbesserungen
export function completeLesson(P, id, st, xpPerStar = 10) {
  const prev = P.done[id]?.stars || 0;
  const gain = Math.max(0, st - prev) * xpPerStar + (prev ? 0 : 20);
  P.done[id] = { stars: Math.max(prev, st), at: Date.now() };
  P.xp = (P.xp || 0) + gain;
  delete P.steps[id];
  return gain;
}

// Kapitel sind frei wählbar; innerhalb eines Kapitels öffnet die vorige Lektion die nächste
export function unlocked(course, P, id) {
  for (const ch of course.chapters) {
    const k = ch.lessons.indexOf(id);
    if (k < 0) continue;
    return k === 0 || !!P.done[ch.lessons[k - 1]];
  }
  return false;
}

// Was als Nächstes? Eine angefangene Lektion zuerst, sonst die erste offene im
// empfohlenen Kapitel. Endspiel-Schwäche (Anteil der Fehler im Endspiel) rückt die
// Endspiel-Kapitel nach vorn.
export function recommend(course, P, profile) {
  const started = Object.keys(P.steps || {}).find(id => !P.done[id] && unlocked(course, P, id));
  if (started) return { id: started, why: 'Hier hast du aufgehört.' };
  const endShare = profile?.phases?.end || 0;
  const chapters = course.chapters.slice();
  if (endShare >= 0.25) chapters.sort((a, b) => (b.kind === 'endgame') - (a.kind === 'endgame'));
  else if (profile && endShare < 0.12) chapters.sort((a, b) => (b.kind === 'strategy') - (a.kind === 'strategy'));
  for (const ch of chapters) {
    const id = ch.lessons.find(l => !P.done[l]);
    if (id) {
      const why = endShare >= 0.25 && ch.kind === 'endgame'
        ? `${Math.round(endShare * 100)} % deiner Fehler passieren im Endspiel.`
        : 'Die nächste offene Lektion.';
      return { id, why };
    }
  }
  return null;
}

export function courseStats(course, P) {
  const all = course.chapters.flatMap(c => c.lessons);
  const done = all.filter(id => P.done[id]).length;
  const starsSum = all.reduce((a, id) => a + (P.done[id]?.stars || 0), 0);
  return { total: all.length, done, stars: starsSum, maxStars: all.length * 3 };
}

// ---------- Prüfung des Inhalts (für Tests und beim Schreiben neuer Lektionen) ----------
export function validateLesson(L) {
  const err = [];
  const where = i => `${L.id} Schritt ${i + 1}`;
  if (!L.id || !L.title || !Array.isArray(L.steps) || !L.steps.length) err.push(`${L.id || '?'}: id, title oder steps fehlen`);
  (L.steps || []).forEach((s, i) => {
    let fen;
    try { fen = stepFen(s); new Chess(fen); } catch (e) { err.push(`${where(i)}: Stellung ungültig (${e.message})`); return; }
    if (!s.text) err.push(`${where(i)}: text fehlt`);
    const c = new Chess(fen);
    if (s.type === 'info') {
      try { for (const m of splitMoves(s.play)) c.move(m); } catch { err.push(`${where(i)}: play-Zug ungültig`); }
    } else if (s.type === 'move') {
      if (!Array.isArray(s.line) || !s.line.length) err.push(`${where(i)}: line fehlt`);
      // Jede erlaubte Alternative muss legal sein; weiter geht es mit der ersten
      const walk = (chess, k) => {
        if (k >= s.line.length) return;
        const opts = Array.isArray(s.line[k]) ? s.line[k] : [s.line[k]];
        let next = null;
        for (const o of opts) {
          if (o === '#') { if (!chess.moves({ verbose: true }).some(m => { const t = new Chess(chess.fen()); t.move(m); return t.isCheckmate(); })) err.push(`${where(i)}: kein Matt möglich`); continue; }
          const t = new Chess(chess.fen());
          try { t.move(o); } catch { err.push(`${where(i)}: Zug ${o} ist nicht legal`); continue; }
          // Folgt ein Gegenzug, muss er auch nach jeder Alternative legal sein
          if (k % 2 === 0 && k + 1 < s.line.length) {
            const t2 = new Chess(t.fen());
            try { t2.move(s.line[k + 1]); } catch { err.push(`${where(i)}: Antwort ${s.line[k + 1]} nach ${o} nicht legal`); }
          }
          next ||= t;
        }
        if (next) walk(next, k + 1);
      };
      walk(c, 0);
    } else if (s.type === 'quiz') {
      if (!Array.isArray(s.options) || s.options.length < 2) err.push(`${where(i)}: zu wenige Antworten`);
      else if (!s.options.some(o => o.ok)) err.push(`${where(i)}: keine richtige Antwort`);
    } else if (s.type === 'drill') {
      if (!GOALS[s.goal]) err.push(`${where(i)}: Ziel ${s.goal} unbekannt`);
      if (c.isGameOver()) err.push(`${where(i)}: Drill beginnt in beendeter Stellung`);
    } else err.push(`${where(i)}: Schritt-Typ ${s.type} unbekannt`);
    for (const a of s.arrows || []) if (!/^[a-h][1-8][a-h][1-8]$/.test(a)) err.push(`${where(i)}: Pfeil ${a} ungültig`);
    for (const m of s.marks || []) if (!/^[a-h][1-8]$/.test(m)) err.push(`${where(i)}: Markierung ${m} ungültig`);
  });
  return err;
}
