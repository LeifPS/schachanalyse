// Einmal-Einrichtung: chess.com-Name eingeben, Partien werden automatisch analysiert.
import { esc, $ } from './ui.js';
import { lsGet } from './store.js';

export function onboardCard(title, text) {
  const u = lsGet('statsUser', lsGet('ccUser', ''));
  return `<div class="card tempty onboard"><h3>${esc(title)}</h3><p class="muted">${text}</p>
    <form class="obform" id="obForm"><input id="obUser" placeholder="chess.com-Benutzername" value="${esc(u)}" autocomplete="off" autocapitalize="off" spellcheck="false" required>
    <button class="btn primary" type="submit">Meine letzten 25 Partien analysieren</button></form>
    <p class="muted small">Dauert je nach Gerät einige Minuten. Läuft in deinem Browser, nichts wird hochgeladen. Du kannst den Fortschritt unter Statistik sehen.</p></div>`;
}

export function wireOnboard(root) {
  const f = root.querySelector('#obForm');
  if (f) f.onsubmit = e => { e.preventDefault(); const user = root.querySelector('#obUser').value.trim(); if (user) document.dispatchEvent(new CustomEvent('afterchess:auto', { detail: user })); };
}
