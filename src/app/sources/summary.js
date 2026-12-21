// Auswertung über alle analysierten Partien (aus den Fehler-Tags), getrennt nach Quelle.
// Reine Logik: summarize(tagEntries, records) → Kennzahlen für die Anzeige.
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const r1 = v => (v == null ? null : Math.round(v * 10) / 10);

export const MOTIF_NAMES = {
  matt_verpasst: 'Matt verpasst', matt_erlaubt: 'Mattdrohung übersehen', grundreihe: 'Grundreihenmatt',
  haengend: 'Hängende Figur', figur_verpasst: 'Figurengewinn verpasst', gabel_erlaubt: 'Gabel erlaubt',
  gabel_verpasst: 'Gabel verpasst', fesselung_verpasst: 'Fesselung verpasst', gegnerfehler: 'Gegnerfehler nicht genutzt',
  sonst: 'Stellungsfehler',
};

export function siteOfId(id) { return String(id).startsWith('li-') ? 'lichess' : String(id).startsWith('cc-') ? 'chesscom' : 'other'; }

export function summarize(entries, records = new Map()) {
  const E = entries.filter(e => e?.sum && e.side);
  const by = key => {
    const m = new Map();
    for (const e of E) { const k = key(e); if (k == null) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(e); }
    return m;
  };
  const stat = L => ({
    games: L.length,
    acc: r1(avg(L.map(e => e.sum.acc).filter(v => v != null))),
    errs: r1(avg(L.map(e => e.sum.errs).filter(v => v != null))),
    blunders: r1(avg(L.map(e => (e.tags || []).filter(t => t.cls === 'F').length))),
    score: L.filter(e => e.sum.score != null).length ? r1(avg(L.filter(e => e.sum.score != null).map(e => e.sum.score)) * 100) : null,
  });
  const motifs = new Map();
  const phases = { open: 0, mid: 0, end: 0 };
  const flags = { hastig: 0, zeitnot: 0, lang: 0 };
  let nTags = 0;
  for (const e of E) for (const t of e.tags || []) {
    if (!['F', 'V', 'D'].includes(t.cls)) continue;
    nTags++;
    motifs.set(t.motif, (motifs.get(t.motif) || 0) + 1);
    if (phases[t.phase] != null) phases[t.phase]++;
    for (const f of t.flags || []) if (flags[f] != null) flags[f]++;
  }
  // Monatlicher Verlauf (Datum aus den Datensätzen, sonst aus dem PGN-Datum)
  const monthOf = e => {
    const r = records.get(e.id);
    if (r?.end) return new Date(r.end * 1000).toISOString().slice(0, 7);
    const m = /^(\d{4})\.(\d{2})/.exec(e.date || '');
    return m ? `${m[1]}-${m[2]}` : null;
  };
  const months = [...by(monthOf)].sort((a, b) => a[0].localeCompare(b[0])).slice(-12).map(([m, L]) => ({ month: m, ...stat(L) }));
  const tcOf = e => records.get(e.id)?.tc || null;
  return {
    all: stat(E),
    bySite: Object.fromEntries([...by(e => siteOfId(e.id))].map(([k, L]) => [k, stat(L)])),
    byTc: Object.fromEntries([...by(tcOf)].map(([k, L]) => [k, stat(L)])),
    motifs: [...motifs].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => ({ key: k, name: MOTIF_NAMES[k] || k, n, share: nTags ? n / nTags : 0 })),
    phases: Object.fromEntries(Object.entries(phases).map(([k, n]) => [k, nTags ? n / nTags : 0])),
    flags: Object.fromEntries(Object.entries(flags).map(([k, n]) => [k, nTags ? n / nTags : 0])),
    months,
    nTags,
  };
}
