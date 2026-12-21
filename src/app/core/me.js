// Wer spielt hier? Der eigene chess.com-Name, um den sich die App dreht.
// Bisher lag er unter „statsUser“ bzw. „ccUser“; beide bleiben gültig.
import { lsGet, lsSet } from '../store.js';

const clean = s => String(s || '').trim();

export function getMe() {
  return clean(lsGet('me', '') || lsGet('statsUser', '') || lsGet('ccUser', ''));
}

export function setMe(name) {
  const n = clean(name);
  lsSet('me', n);
  if (n) { lsSet('statsUser', n); lsSet('ccUser', n); }
  document.dispatchEvent(new CustomEvent('afterchess:me', { detail: n }));
}

export const onMe = fn => document.addEventListener('afterchess:me', e => fn(e.detail));
