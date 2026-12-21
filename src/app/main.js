// Afterchess: Einstiegspunkt. Baut die Bereiche zusammen; die Logik liegt in
// core/ (Zustand, Engine, Navigation, Spieler), review/ (Analyse-Ansicht)
// und pages/ (Start, Partie laden, Einstellungen).
import { gameFromPgn, review } from './game.js';
import { migrate } from './store.js';
import { initStats } from './stats.js';
import { initTrain } from './train.js';
import { initOpenings } from './openings.js';
import { initPath } from './path.js';
import { initProgress } from './progress.js';
import { S } from './core/state.js';
import { getEngine, setChip, settings } from './core/engine-ctl.js';
import { applyPrefs } from './core/prefs.js';
import { initRouter, onShow, show, setReviewAvailable, currentView } from './core/router.js';
import { initBoard, cg } from './review/board.js';
import { initPanel, renderGraph, renderSummary, setPtab } from './review/panel.js';
import { initControls, refresh, goTo } from './review/control.js';
import { loadGame } from './review/analysis.js';
import { initImport, renderRecent } from './pages/import.js';
import { initSettings } from './pages/settings.js';
import { initHome } from './pages/home.js';
import { initAccount } from './sync.js';
import { initProfile } from './profile/view.js';
import { initToday } from './today.js';
import { initTrainers } from './trainers/view.js';
import { initInsights } from './insights/view.js';
import { setProfileSource } from './training/profile.js';
import { cachedProfile, toTrainingProfile, loadProfile, setExtraRecords } from './profile/index.js';
import { initSources, extraProfileRecords } from './sources/index.js';
import { initPlay, botReply } from './play/index.js';
import { setOpponent } from './trainers/opponent.js';
import { initLessons } from './lessons/view.js';
import { initPuzzles } from './puzzles/view.js';
import { loadProfile as loadTrainingProfile } from './training/profile.js';
import { rankThemes } from './training/plan.js';
import { initRepertoire } from './repertoire/view.js';
import { initExplorerPage, initReviewTab } from './explorer/view.js';
import * as explorer from './explorer/index.js';
import { setExplorer } from './repertoire/explorer-bridge.js';
import { onUserMove } from './review/control.js';
import { curFen } from './review/board.js';
import { initRewards } from './rewards/index.js';
import { initRewardsPage } from './rewards/view.js';
import { initChip } from './rewards/chip.js';
import { openYear } from './rewards/year.js';
import { shareCard } from './rewards/share.js';
import { pushPanel, initPushSync } from './rewards/push.js';
import { initExportButton } from './rewards/export-ui.js';
import { initStudies } from './studies/view.js';
import { initGuide } from './guide/index.js';

export { getEngine, settings };

applyPrefs();
initBoard();
initPanel();
initControls();
initImport();
initSettings();
initHome();

// Bereiche, die beim Öffnen etwas laden oder neu zeichnen
const statsApi = initStats({ getEngine, settings, loadPgn: (pgn, meta) => loadGame(gameFromPgn(pgn, meta)), openings: () => S.openings, isBusy: () => S.analyzing });
const openApi = initOpenings();
const trainApi = initTrain({
  openGame: async (pgn, meta, ply) => { await loadGame(gameFromPgn(pgn, meta)); goTo(ply); setPtab('moves'); },
});
const pathApi = initPath({});
initAccount();
const progressApi = initProgress();
const todayApi = initToday({
  mistakesDue: () => trainApi.dueCount(),
  openMistakes: () => { trainApi.autostart(); show('train'); },
  openDrill: (line, side) => { openApi.drill(line, side); show('openings'); },
});
// Der Tagesplan nutzt das chess.com-Spielerprofil, sobald es berechnet ist; sonst die lokal analysierten Partien
setProfileSource(async () => toTrainingProfile(await cachedProfile()));
const profileApi = initProfile({ openings: () => S.openings, train: () => show('train') });

onShow('review', () => requestAnimationFrame(() => { cg?.redrawAll(); renderGraph(); }));
onShow('stats', () => statsApi.open());
onShow('train', () => trainApi.open());
onShow('openings', () => openApi.show());
onShow('path', () => pathApi.open());
const lessonsApi = initLessons();
onShow('lessons', () => lessonsApi.open());
onShow('progress', () => progressApi.open());
onShow('profile', () => profileApi.open());
onShow('today', () => todayApi.open());
const repApi = initRepertoire({ openings: () => S.openings, getEngine, show, openGame: async (pgn, meta, ply) => { await loadGame(gameFromPgn(pgn, meta)); goTo(ply); setPtab('moves'); show('review'); } });
onShow('repertoire', () => repApi.show());
const trainersApi = initTrainers({
  openGame: async (pgn, meta, ply) => { await loadGame(gameFromPgn(pgn, meta)); goTo(ply); setPtab('moves'); },
});
onShow('trainers', () => trainersApi.open());
// Insights: sechs Kategorien im Vergleich zu Spielern gleicher Wertung, Wochenplan
const insightsApi = initInsights({
  openings: () => S.openings,
  openGame: async (pgn, meta, ply) => { await loadGame(gameFromPgn(pgn, meta)); goTo(ply); setPtab('moves'); },
});
onShow('insights', () => insightsApi.open());

// Konten & Massenanalyse: Lichess als zweite Quelle, bis 1000 Partien im Hintergrund
const sourcesApi = initSources({
  getEngine, settings, openings: () => S.openings, show,
  // Die Massenanalyse wartet, solange eine einzelne Partie analysiert oder angesehen wird
  isBusy: () => S.analyzing || currentView() === 'review',
  openGame: (pgn, meta) => loadGame(gameFromPgn(pgn, meta)),
  openTraining: () => show('train'),
  rebuildProfile: () => { show('profile'); loadProfile(undefined, { openings: S.openings }).catch(() => {}); },
});
onShow('sources', () => sourcesApi.open());

// Spielen gegen menschenähnliche Bots (playFrom für andere Bereiche in play/index.js)
const playApi = initPlay({ openGame: (pgn, meta) => loadGame(gameFromPgn(pgn, meta)) });
onShow('play', () => playApi.open());
// Trainer: menschenähnlicher, aber zäher Gegner (Maia etwas über deiner Wertung, Stockfish verhindert grobe Fehler)
let myRating = null;
setOpponent(async fen => botReply(fen, { elo: (await (myRating ||= loadTrainingProfile().then(p => p?.rating || 1500, () => 1500))) + 200 }));
setExtraRecords(extraProfileRecords);
const puzzlesApi = initPuzzles({ profile: () => loadTrainingProfile(), ranking: async () => rankThemes(await loadTrainingProfile()) });
onShow('puzzles', () => puzzlesApi.open());
// Explorer: eigene Seite und Reiter im Analysebrett; die Repertoire-Werkstatt nutzt sein Buch
setExplorer(explorer);
const explorerApi = initExplorerPage({ openings: () => S.openings, show });
onShow('explorer', () => explorerApi.open());
initReviewTab({
  curFen, setPtab, game: () => S.game,
  play: uci => onUserMove(uci.slice(0, 2), uci.slice(2, 4)),
  playedNext: () => (!S.vari && S.game?.plies[S.cur]?.uci) || null,
  onPosition: fn => document.addEventListener('afterchess:position', () => fn()),
});
setReviewAvailable(() => !!S.game);

// Erfolge: XP, Level, Tagesziel, Serie, Abzeichen (beobachtet den Speicher, vergibt XP für alles)
const rewardsApi = initRewardsPage({ show, openYear, shareCard, pushPanel });
onShow('rewards', () => rewardsApi.open());
initRewards().then(() => { initChip(show); initPushSync(); });
// Eigene Studien (Kapitel, Varianten, Kommentare, Pfeile)
const studiesApi = initStudies({
  currentGame: () => (S.game ? { pgn: S.game.pgn, name: `${S.game.white.name} – ${S.game.black.name}` } : null),
  openGame: async pgn => { await loadGame(gameFromPgn(pgn)); show('review'); },
});
onShow('studies', () => studiesApi.open());
initExportButton({ game: () => S.game, evals: () => S.evals, rv: () => S.rv, fen: curFen, flipped: () => S.orient === 'black' });

// Tabellen auf dem Handy: Spaltennamen an die Zellen schreiben
new MutationObserver(() => {
  for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
    let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan;
    c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || '';
  }
}).observe(document.body, { childList: true, subtree: true });

// ---------- Start ----------
fetch('/openings.json').then(r => r.json()).then(o => { S.openings = o; if (S.game) { S.rv = review(S.game, S.evals, o); refresh(); renderSummary(); } }).catch(() => {});
setChip('idle');
migrate().then(renderRecent);
const guideApi = initGuide({ show });
onShow('guide', () => guideApi.open());
initRouter();
// Engine schon im Hintergrund starten, damit sie bereit ist, wenn eine Partie geladen wird
(window.requestIdleCallback || setTimeout)(() => getEngine().catch(() => {}), { timeout: 1500 });

// Einrichtung: Name eingeben → Partien laden und automatisch analysieren → danach Training
document.addEventListener('afterchess:auto', async e => {
  show('stats');
  const ok = await statsApi.auto(e.detail);
  if (ok) show('today');
});
