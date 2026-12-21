// Engine starten und ihren Zustand in der Kopfzeile anzeigen
import { EnginePool, ENGINES } from '../engine.js';
import { $ } from '../ui.js';
import { S } from './state.js';

export function getEngine(onProgress) {
  if (!S.engine) {
    S.engine = new EnginePool(S.engineKind);
    setChip('loading');
  }
  return S.engine.start(onProgress).then(() => { setChip('ready'); return S.engine; })
    .catch(e => { setChip('error'); throw e; });
}

export function setChip(state) {
  const chip = $('#engineChip');
  if (!chip) return;
  chip.dataset.state = state;
  $('#engineName').textContent = ENGINES[S.engineKind].name + (state === 'loading' ? ' lädt …' : '');
  chip.title = state === 'ready' ? `${ENGINES[S.engineKind].name} · ${S.engine.count} Engine(s), ${S.engine.threads} Threads · Tiefe ${S.depth}` : 'Engine-Einstellungen';
}

export const settings = () => ({ depth: S.depth, kind: S.engineKind });
