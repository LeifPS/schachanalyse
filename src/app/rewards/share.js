// Teilen-Karten aus der Erfolge-Seite
import * as rw from './index.js';
import { levelCard, streakCard, badgesCard, previewCard } from './card.js';
import { profileUser } from '../profile/index.js';

export function shareCard(kind) {
  const s = rw.state(), sum = rw.summary();
  sum.badges = Object.values(s.badges).reduce((a, b) => a + (b.t || 0), 0) + Object.keys(s.specials).length;
  const c = kind === 'streak' ? streakCard(sum, s.days) : kind === 'badges' ? badgesCard(s, sum) : levelCard(sum, profileUser());
  previewCard(c, { name: `afterchess-${kind}.png`, title: 'Afterchess', onShared: () => rw.unlockSpecial('sharer') });
}
