// Eröffnungsbuch aus einem Repertoire-Baum ({ san, games, children }), wie ihn
// das Spielerprofil liefert. Damit spielt „Dein Zwilling“ deine eigenen
// Eröffnungen und „Dein typischer Gegner“ das, was deine Gegner gegen dich spielen.

/** Knoten nach den bisher gespielten Zügen (SAN, ab Grundstellung) oder null. */
export function bookNode(tree, sans) {
  let node = tree;
  for (const s of sans) {
    node = node?.children?.find(c => c.san === s);
    if (!node) return null;
  }
  return node;
}

/**
 * Buchzug nach Häufigkeit gewichtet oder null, wenn das Buch zu Ende ist.
 * minGames: so oft muss die Fortsetzung vorgekommen sein.
 */
export function bookMove(tree, sans, { random = Math.random, minGames = 2 } = {}) {
  const node = bookNode(tree, sans);
  const kids = (node?.children || []).filter(c => c.games >= minGames);
  if (!kids.length) return null;
  const tot = kids.reduce((a, c) => a + c.games, 0);
  let r = random() * tot;
  for (const c of kids) { r -= c.games; if (r <= 0) return c.san; }
  return kids[0].san;
}
