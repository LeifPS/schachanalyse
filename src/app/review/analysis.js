// Partie laden, mit Stockfish analysieren, Ergebnis speichern
import { ENGINES } from '../engine.js';
import { analyzeGame, review, fens } from '../game.js';
import { $, isCCGame } from '../ui.js';
import * as cc from '../chesscom.js';
import { lsGet, lsSet, idbGet, idbSet, findAnalysis } from '../store.js';
import { tagGame, mySide, saveGameTags } from '../tags.js';
import { S, cacheKey } from '../core/state.js';
import { getEngine } from '../core/engine-ctl.js';
import { show } from '../core/router.js';
import { renderPlayers, renderEval } from './board.js';
import { renderSummary, renderGraph, renderLines, renderCoach, setPtab } from './panel.js';
import { refresh, live } from './control.js';
import { resetReview2, computeReview2 } from './review2.js';

// ---------- Partie laden & analysieren ----------
export async function loadGame(game) {
  S.gen++;
  S.game = game; S.cur = 0; S.vari = null; S.varEval.clear();
  S.evals = []; S.rv = null; S.tags = new Map();
  resetReview2();
  // Ansicht so drehen, dass der gesuchte Spieler unten ist
  const me = (game.meta.user || '').toLowerCase();
  S.orient = me && game.black.name.toLowerCase() === me ? 'black' : 'white';
  show('review');
  setPtab(game.free ? 'moves' : 'sum');
  // Vorhandene Analyse nutzen (auch flachere aus der Statistik, wird dann vertieft)
  if (!game.free) {
    const c = (await idbGet(cacheKey(game))) || (await findAnalysis(game.id));
    if (c?.evals?.length) { S.evals = c.evals; S.evals.forEach(e => { if (e && !e.terminal) e.want = S.depth; }); }
  }
  S.rv = review(game, S.evals, S.openings);
  refresh(); renderSummary();
  saveRecent(game);
  runAnalysis();
  loadFlags(game);
}

// Länder der beiden Spieler aus ihren chess.com-Profilen
function loadFlags(game) {
  S.flags = {};
  if (!isCCGame(game)) return;
  for (const color of ['white', 'black']) {
    cc.profileCached(game[color].name).then(prof => {
      if (S.game !== game) return;
      S.flags[color] = cc.countryOf(prof);
      renderPlayers(); renderSummary();
    });
  }
}
// Fehler-Tags (Motiv, Phase, Bedenkzeit) für die fertige Analyse berechnen und speichern
function updateTags() {
  const g = S.game;
  S.tags = new Map();
  if (!g || g.free || !S.rv?.classes) return;
  try { _updateTags(g); } finally { computeReview2(); }
}
function _updateTags(g) {
  try {
    const side = mySide(g);
    const tags = tagGame(g, S.evals, S.rv, side);
    for (const t of tags || []) S.tags.set(t.i, t);
    S.topIds = new Set((tags || []).slice().sort((a, b) => b.loss - a.loss).slice(0, 5).map(t => t.i));
    saveGameTags(g, S.rv, tags, side);
  } catch (e) { console.warn('Tagging fehlgeschlagen', e); }
}

export async function runAnalysis() {
  const gen = S.gen, game = S.game;
  const total = fens(game).length;
  const missing = fens(game).some((_, i) => !S.evals[i]);
  if (!missing) { S.rv = review(game, S.evals, S.openings); updateTags(); refresh(); renderSummary(); if (game.free) live(); return; }
  if (S.analyzing) { S.pending = true; return; }
  S.analyzing = true;
  // Laufende Live-Analyse sofort abbrechen, statt auf sie zu warten
  S.live.token++;
  if (S.engine?.started) S.engine.stop();
  const ready = !!S.engine?.started;
  const prog = $('#progress');
  // Beim freien Brett keinen Balken für einzelne Züge – der Coach zeigt „wird bewertet …“
  prog.hidden = game.free && ready;
  try {
    if (!ready) $('#ptext').textContent = 'Engine wird gestartet …';
    $('#pfill').style.width = '0%';
    const eng = await getEngine((p, phase) => {
      $('#pfill').style.width = Math.round(p * 100) + '%';
      $('#ptext').textContent = phase === 'download'
        ? `${ENGINES[S.engineKind].name} wird einmalig heruntergeladen … ${Math.round(p * 100)} %`
        : `${ENGINES[S.engineKind].name} wird gestartet …`;
    });
    if (gen !== S.gen) return;
    if (!game.free) eng.newGame();
    const t0 = performance.now();
    await analyzeGame(eng, game, S.evals, {
      depth: game.free ? Math.max(S.depth, 18) : S.depth,
      cancelled: () => gen !== S.gen,
      onStep: (i, done, all) => {
        $('#pfill').style.width = Math.round(done / all * 100) + '%';
        const left = (performance.now() - t0) / Math.max(1, done - (all - total)) * (all - done) / 1000;
        $('#ptext').textContent = `Analysiere Stellung ${done} von ${all} · ${eng.count} Engine${eng.count > 1 ? 's' : ''} parallel` + (all - done > 3 && left > 3 ? ` · noch ca. ${left < 60 ? Math.round(left) + ' s' : Math.round(left / 60) + ' min'}` : '');
        S.rv = review(game, S.evals, S.openings);
        renderGraph(); if (i === S.cur || i === S.cur + 1) { renderLines(); renderEval(); renderCoach(); }
      },
    });
    if (gen !== S.gen) return;
    S.rv = review(game, S.evals, S.openings);
    updateTags();
    if (!game.free) {
      idbSet(cacheKey(game), { evals: S.evals, ts: Date.now() });
      saveRecent(game, S.rv.summary);
    }
    refresh(); renderSummary();
  } catch (e) {
    console.error(e);
    $('#ptext').textContent = 'Fehler bei der Analyse: ' + (e.message || e);
    S.analyzing = false;
    return;
  } finally {
    S.analyzing = false;
  }
  if (gen === S.gen) prog.hidden = true;
  if (S.pending) { S.pending = false; runAnalysis(); return; }
  if (S.vari || S.game.free) live();
}

// ---------- Zuletzt analysiert ----------
export function saveRecent(game, summary) {
  if (game.free) return;
  const list = lsGet('recent', []).filter(r => r.id !== game.id);
  const prev = lsGet('recent', []).find(r => r.id === game.id);
  list.unshift({
    id: game.id, pgn: game.pgn, white: game.white, black: game.black, result: game.result, date: game.date,
    user: game.meta.user || '', ts: Date.now(),
    acc: summary ? [summary.w.acc, summary.b.acc] : prev?.acc || null,
  });
  lsSet('recent', list.slice(0, 20));
  document.dispatchEvent(new CustomEvent('afterchess:recent'));
}
