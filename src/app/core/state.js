// Gemeinsamer Zustand der Analyse-Ansicht (eine Partie, ihre Bewertungen, Varianten)
import { defaultEngine } from '../engine.js';
import { lsGet } from '../store.js';

export const DEPTHS = [
  { d: 14, name: 'Schnell', note: 'max. 0,4 s pro Stellung' },
  { d: 18, name: 'Standard', note: 'max. 1 s pro Stellung' },
  { d: 22, name: 'Gründlich', note: 'max. 2,5 s pro Stellung' },
  { d: 26, name: 'Maximum', note: 'max. 6 s pro Stellung' },
];

export const S = {
  engineKind: lsGet('engine', defaultEngine()),
  depth: lsGet('depth', 18),
  engine: null, openings: null,
  game: null, evals: [], rv: null, cur: 0,
  orient: 'white', arrow: lsGet('arrow', true),
  gen: 0, analyzing: false,
  vari: null, // { base, moves:[{uci,san,fen,from,to}], idx }
  live: { token: 0, lines: null, fen: null },
  varEval: new Map(),
};
if (S.engineKind === 'full' && !self.crossOriginIsolated) S.engineKind = 'lite';

export const cacheKey = g => `${g.id}|${S.engineKind}|${S.depth}`;
