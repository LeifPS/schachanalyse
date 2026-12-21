// Push-Erinnerungen in der App: Einstellung auf der Erfolge-Seite, Abo beim
// Server (/api/push/*) und Meldung, wenn das Tagesziel erreicht ist (dann kommt
// an diesem Tag keine Erinnerung mehr). Das Abo gilt je Gerät (localStorage „pushSub“).
import { esc } from '../ui.js';
import { lsGet, lsSet } from '../store.js';
import { profileUser } from '../profile/index.js';
import * as rw from './index.js';
import { dayKey } from './logic.js';

const KEY = 'pushSub';
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;

let serverKey; // undefined = noch nicht gefragt, null = Server ohne Push
async function key() {
  if (serverKey !== undefined) return serverKey;
  try { const r = await fetch('/api/push/key'); serverKey = r.ok ? (await r.json()).publicKey || null : null; } catch { serverKey = null; }
  return serverKey;
}
const post = (path, body) => fetch('/api/push/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(r => r.json().catch(() => ({}))).catch(() => ({}));
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin'; } catch { return 'Europe/Berlin'; } };
const fromB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

function status() {
  const sm = rw.summary();
  return { streak: sm.streak, goalDay: sm.done ? dayKey() : undefined };
}

async function subscribe(opts) {
  const k = await key();
  if (!k) throw new Error('Push ist auf dem Server nicht eingerichtet.');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Benachrichtigungen sind im Browser blockiert.');
  const reg = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64u(k) });
  const j = sub.toJSON();
  const r = await post('subscribe', { sub: j, tz: tz(), hour: opts.hour, games: opts.games, ccUser: profileUser() || null, ...status() });
  if (!r.ok) throw new Error('Der Server hat das Abo nicht angenommen.');
  const me = { endpoint: j.endpoint, auth: j.keys.auth, hour: opts.hour, games: opts.games };
  lsSet(KEY, me);
  return me;
}
async function unsubscribe() {
  const me = lsGet(KEY, null);
  lsSet(KEY, null);
  if (me) await post('unsubscribe', { endpoint: me.endpoint, auth: me.auth });
  try { const reg = await navigator.serviceWorker.getRegistration('/sw.js'); const s = await reg?.pushManager.getSubscription(); await s?.unsubscribe(); } catch {}
}
function update(fields) {
  const me = lsGet(KEY, null);
  if (!me) return;
  Object.assign(me, fields); lsSet(KEY, me);
  post('update', { endpoint: me.endpoint, auth: me.auth, tz: tz(), ccUser: profileUser() || null, ...fields, ...status() });
}

/** Tagesziel und Serie an den Server melden (damit keine Erinnerung mehr kommt) */
export function initPushSync() {
  let lastSent = '';
  const tell = () => {
    const me = lsGet(KEY, null);
    if (!me) return;
    const s = status(), sig = `${s.streak}|${s.goalDay || ''}`;
    if (sig === lastSent) return;
    lastSent = sig;
    post('update', { endpoint: me.endpoint, auth: me.auth, ...s });
  };
  rw.onRewards(tell);
  setTimeout(tell, 4000);
}

/** Einstellungs-Karte auf der Erfolge-Seite */
export async function pushPanel(el) {
  if (!el) return;
  const head = '<div class="chead"><h3>Erinnerungen</h3><span class="muted small">Push aufs Handy oder den Rechner</span></div>';
  if (!supported()) {
    el.innerHTML = `${head}<p class="muted">${isIos() && !standalone() ? 'Auf dem iPhone gehen Erinnerungen, wenn du Afterchess über „Teilen → Zum Home-Bildschirm“ hinzufügst und von dort öffnest.' : 'Dieser Browser kann keine Push-Nachrichten empfangen.'}</p>`;
    return;
  }
  el.innerHTML = `${head}<p class="muted small">Wird geladen …</p>`;
  const k = await key();
  if (!k) { el.innerHTML = `${head}<p class="muted small">Push-Erinnerungen sind auf dem Server noch nicht eingerichtet.</p>`; return; }
  const me = lsGet(KEY, null);
  const hour = me?.hour ?? 19, games = me?.games ?? true;
  el.innerHTML = `${head}
    <div class="rw-pushrow">
      <label class="rw-switch"><input type="checkbox" id="rwPushOn"${me ? ' checked' : ''}><span></span><b>Tägliche Erinnerung</b></label>
      <label>um <select id="rwPushHour">${Array.from({ length: 24 }, (_, h) => `<option value="${h}"${h === hour ? ' selected' : ''}>${String(h).padStart(2, '0')}:00</option>`).join('')}</select> Uhr, wenn dein Tagesziel noch offen ist</label>
      <label class="rw-chk"><input type="checkbox" id="rwPushGames"${games ? ' checked' : ''}> neue chess.com-Partien melden${profileUser() ? ` (${esc(profileUser())})` : ''}</label>
      <button class="btn ghost sm" id="rwPushTest"${me ? '' : ' hidden'}>Probe senden</button>
    </div><p class="muted small" id="rwPushMsg"></p>`;
  const msg = t => { el.querySelector('#rwPushMsg').textContent = t; };
  const on = el.querySelector('#rwPushOn'), hourSel = el.querySelector('#rwPushHour'), gamesChk = el.querySelector('#rwPushGames'), test = el.querySelector('#rwPushTest');
  on.addEventListener('change', async () => {
    on.disabled = true;
    try {
      if (on.checked) { await subscribe({ hour: +hourSel.value, games: gamesChk.checked }); msg('Erinnerungen sind an.'); test.hidden = false; }
      else { await unsubscribe(); msg('Erinnerungen sind aus.'); test.hidden = true; }
    } catch (e) { on.checked = false; msg(e.message || String(e)); }
    on.disabled = false;
  });
  hourSel.addEventListener('change', () => update({ hour: +hourSel.value }));
  gamesChk.addEventListener('change', () => update({ games: gamesChk.checked }));
  test.addEventListener('click', async () => {
    const m = lsGet(KEY, null);
    if (!m) return;
    const r = await post('test', { endpoint: m.endpoint, auth: m.auth });
    msg(r.ok ? 'Probe gesendet.' : 'Die Probe kam nicht an. Schalte die Erinnerung aus und wieder ein.');
  });
}

export const PUSH_CSS = `
.rw-pushrow { display: flex; flex-wrap: wrap; gap: 12px 22px; align-items: center; margin-top: 10px; }
.rw-pushrow select { background: var(--bg3); color: var(--ink); border: 1px solid var(--line2); border-radius: 8px; padding: 4px 6px; font: inherit; }
.rw-switch { display: inline-flex; gap: 10px; align-items: center; cursor: pointer; }
.rw-switch input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.rw-switch span { width: 40px; height: 22px; border-radius: 99px; background: #ffffff1c; position: relative; transition: .2s; flex: none; }
.rw-switch span::after { content: ''; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: .2s; }
.rw-switch input:checked + span { background: var(--accent); }
.rw-switch input:checked + span::after { left: 21px; }
.rw-switch input:focus-visible + span { outline: 2px solid var(--accent2); outline-offset: 2px; }
.rw-chk { display: inline-flex; gap: 6px; align-items: center; }
#rwPushMsg:empty { display: none; }
`;
