// Erklärungen zu einem Fehler: Haiku (über den Worker, mit Kostenbremse) oder,
// wenn das nicht klappt oder Haiku Unsinn schreibt, ein Standardtext aus den Engine-Fakten.
import { Chess } from 'chess.js';
import { esc } from './ui.js';
import { MOTIVES } from './tags.js';
import { idbGet, idbSet } from './store.js';

const PHASE = { open: 'Eröffnung', mid: 'Mittelspiel', end: 'Endspiel' };

function sanLine(fen, uciList, max = 6) {
  const c = new Chess(fen), out = [];
  for (const u of (uciList || []).slice(0, max)) {
    try { out.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
  }
  return out;
}
const sanOf = (fen, u) => sanLine(fen, [u], 1)[0] || u;
const after = (fen, u) => { try { const c = new Chess(fen); c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return c.fen(); } catch { return null; } };

// Alles, was Haiku nennen darf
function material(t) {
  const best = sanLine(t.fen, t.bestPv?.length ? t.bestPv : [t.best]);
  const played = sanOf(t.fen, t.uci);
  const fa = after(t.fen, t.uci);
  const refut = fa ? sanLine(fa, t.refut, 4) : [];
  return { best, played, refut, bestSan: best[0] || sanOf(t.fen, t.best) };
}
const pct = v => (v == null ? '?' : Math.round(v * 100) + ' %');

export function factsFor(t) {
  const m = material(t);
  const lines = [
    `Stellung (FEN): ${t.fen}`,
    `Am Zug: ${t.color === 'white' ? 'Weiß' : 'Schwarz'} (der Spieler). Phase: ${PHASE[t.phase] || t.phase}.`,
    `Gespielter Zug: ${m.played}`,
    `Bester Zug laut Engine: ${m.bestSan}`,
    `Gewinnchance des Spielers vor dem Zug: ${pct(t.wb)}, nach dem gespielten Zug: ${pct(t.wa)}.`,
    `Beste Fortsetzung: ${m.best.join(' ')}`,
  ];
  if (m.refut.length) lines.push(`Stärkste Antwort des Gegners auf den gespielten Zug: ${m.refut.join(' ')}`);
  if (t.mb > 0 && !(t.mp > 0)) lines.push(`Der beste Zug führte zu einem erzwungenen Matt in ${t.mb}.`);
  if (t.mp != null && t.mp <= 0) lines.push('Der gespielte Zug erlaubt dem Gegner ein Matt.');
  lines.push(`Erkanntes Muster: ${MOTIVES[t.motif].name}. ${MOTIVES[t.motif].hint}`);
  if (t.spent != null) lines.push(`Der Spieler hat ${Math.round(t.spent)} Sekunden überlegt.`);
  return lines.join('\n');
}

// Alle Züge, die in einer Antwort vorkommen dürfen (ohne Schach-/Mattzeichen)
const strip = s => s.replace(/[+#]/g, '');
// Erlaubt ist jeder legale Zug in einer Stellung, die in den Fakten vorkommt
// (Ausgangsstellung, nach dem gespielten Zug, entlang der beiden Linien).
// Erfundene oder unmögliche Züge fallen damit weiterhin durch.
export function allowedMoves(t) {
  const m = material(t);
  const set = new Set([...m.best, m.played, ...m.refut].map(strip));
  const add = fen => { try { for (const x of new Chess(fen).moves()) set.add(strip(x)); } catch {} };
  const walk = (fen, ucis) => {
    add(fen);
    const c = new Chess(fen);
    for (const u of (ucis || []).slice(0, 6)) { try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; } add(c.fen()); }
  };
  walk(t.fen, t.bestPv?.length ? t.bestPv : [t.best]);
  const fa = after(t.fen, t.uci);
  if (fa) walk(fa, t.refut);
  return set;
}
const SAN_RE = /(?<![A-Za-zÄÖÜäöüß])(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8]|O-O(?:-O)?)(?:=[QRBN])?[+#]?/g;
// Nennt der Text einen Zug, der nicht in den Fakten steht? Dann ist er unbrauchbar.
export function invalidMoves(text, allowed) {
  return (text.match(SAN_RE) || []).map(strip).filter(x => !allowed.has(x));
}

export function fallbackText(t) {
  const m = material(t);
  const loss = Math.round(t.loss * 100);
  const r = m.refut[0];
  const head = `Dein Zug ${m.played} kostet etwa ${loss} % Gewinnchance.`;
  const best = `Besser war ${m.bestSan}.`;
  const by = {
    matt_verpasst: `Hier gab es ein Matt, ${m.bestSan} hätte es eingeleitet.`,
    matt_erlaubt: `Nach ${m.played} droht dir ein Matt${r ? `, zum Beispiel mit ${r}` : ''}. Prüfe vor jedem Zug die Schachs des Gegners.`,
    grundreihe: 'Die Grundreihe war das Problem: Schaffe Luft für den König oder nutze die schwache Grundreihe des Gegners.',
    haengend: `Nach ${m.played} kann der Gegner mit ${r || 'einem Schlagzug'} Material gewinnen, weil dort etwas ungedeckt steht.`,
    figur_verpasst: `Du hättest mit ${m.bestSan} Material gewinnen können.`,
    gabel_erlaubt: `Nach ${m.played} kann der Gegner mit ${r || 'einem Zug'} zwei Ziele gleichzeitig angreifen.`,
    gabel_verpasst: `Mit ${m.bestSan} hättest du zwei Ziele gleichzeitig angegriffen.`,
    fesselung_verpasst: `Mit ${m.bestSan} hättest du eine Figur gefesselt oder einen Spieß erzeugt.`,
    gegnerfehler: 'Der Gegner hatte gerade gepatzt, und dieser Zug nutzt es nicht aus.',
    sonst: 'Es gibt kein klares Muster, die Stellung wurde mit diesem Zug einfach schlechter.',
  };
  return `${head} ${by[t.motif] || ''} ${best}`.replace(/\s+/g, ' ').trim();
}

export async function budget() {
  try { const r = await fetch('/api/explain/status'); return r.ok ? await r.json() : null; } catch { return null; }
}
const cents = usd => (usd * 100).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const ckey = (gid, t) => `explain|${gid}|${t.i}`;
export async function cachedExplanation(gid, t) { return idbGet(ckey(gid, t)); }

// Fragt Haiku; bei Fehlern oder ungültiger Antwort kommt der Standardtext
export async function explain(gid, t) {
  let out;
  try {
    const r = await fetch('/api/explain', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ facts: factsFor(t) }) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 402) return { text: fallbackText(t), source: 'standard', note: 'Das Haiku-Budget ist aufgebraucht.', budget: d };
    if (!r.ok) return { text: fallbackText(t), source: 'standard', note: d.message || 'Haiku ist gerade nicht erreichbar.' };
    const bad = invalidMoves(d.text || '', allowedMoves(t));
    if (!d.text || bad.length) out = { text: fallbackText(t), source: 'standard', note: `Haiku nannte nicht passende Züge (${bad.slice(0, 3).join(', ')}) und wurde verworfen.`, budget: d };
    else out = { text: d.text, source: 'haiku', cost: d.cost, budget: d };
  } catch {
    return { text: fallbackText(t), source: 'standard', note: 'Keine Verbindung zu Haiku.' };
  }
  await idbSet(ckey(gid, t), { text: out.text, source: out.source, ts: Date.now() });
  return out;
}

// Kleiner Kasten: zeigt gespeicherte Erklärung oder einen Button zum Erklären
export async function explainBox(el, gid, t) {
  if (!el) return;
  const paint = (html) => { el.innerHTML = html; };
  const show = (e, extra = '') => paint(`<div class="explain ${e.source}"><div class="etxt">${esc(e.text)}</div><div class="emeta muted small">${e.source === 'haiku' ? 'Erklärt von Haiku' : 'Standardtext'}${extra}</div></div>`);
  const c = await cachedExplanation(gid, t);
  if (c) { show(c); return; }
  paint('<button class="btn ghost sm explbtn">KI-Erklärung (Haiku)</button>');
  el.querySelector('.explbtn').onclick = async () => {
    paint('<div class="explain wait"><span class="spinner sm"></span> Haiku überlegt …</div>');
    const e = await explain(gid, t);
    const left = e.budget?.left != null ? ` · noch ${cents(e.budget.left)} von ${cents(e.budget.limit)} ct` : '';
    show(e, `${left}${e.note ? ' · ' + esc(e.note) : ''}`);
  };
}
