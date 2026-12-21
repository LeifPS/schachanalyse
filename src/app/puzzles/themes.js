// Themen der Lichess-Aufgaben auf Deutsch, in Gruppen für die freie Themenwahl.
// Mattbilder haben zusätzlich eine Erklärung für die Mattbilder-Karten.

export const GROUPS = [
  { id: 'motive', name: 'Taktische Motive' },
  { id: 'mates', name: 'Mattbilder' },
  { id: 'mateIn', name: 'Matt in …' },
  { id: 'phase', name: 'Partiephase' },
  { id: 'endgames', name: 'Endspiele' },
  { id: 'goal', name: 'Ziel und Länge' },
];

// id: Lichess-Thema, g: Gruppe, n: Name, d: kurze Erklärung
export const THEME_INFO = {
  fork: { g: 'motive', n: 'Gabel', d: 'Ein Zug greift zwei Ziele an, der Gegner kann nur eins retten.' },
  pin: { g: 'motive', n: 'Fesselung', d: 'Die Figur darf nicht ziehen, sonst fällt etwas Wertvolleres dahinter.' },
  skewer: { g: 'motive', n: 'Spieß', d: 'Die wertvolle Figur steht vorn, muss weichen, und dahinter fällt die Beute.' },
  discoveredAttack: { g: 'motive', n: 'Abzugsangriff', d: 'Eine Figur zieht weg und gibt einer Langschrittlerin dahinter die Bahn frei.' },
  discoveredCheck: { g: 'motive', n: 'Abzugsschach', d: 'Der Abzug gibt Schach, die wegziehende Figur darf alles nehmen.' },
  doubleCheck: { g: 'motive', n: 'Doppelschach', d: 'Zwei Figuren geben gleichzeitig Schach, nur der König kann ziehen.' },
  hangingPiece: { g: 'motive', n: 'Hängende Figur', d: 'Eine ungedeckte Figur einfach nehmen.' },
  trappedPiece: { g: 'motive', n: 'Gefangene Figur', d: 'Eine Figur hat kein sicheres Feld mehr und geht verloren.' },
  deflection: { g: 'motive', n: 'Ablenkung', d: 'Einen Verteidiger von seiner Aufgabe weglocken.' },
  attraction: { g: 'motive', n: 'Hinlenkung', d: 'Eine Figur, meist den König, auf ein ungünstiges Feld zwingen.' },
  clearance: { g: 'motive', n: 'Räumung', d: 'Ein Feld oder eine Linie mit Tempo freimachen.' },
  interference: { g: 'motive', n: 'Verstellung', d: 'Eine Figur zwischen Verteidiger und Ziel stellen.' },
  intermezzo: { g: 'motive', n: 'Zwischenzug', d: 'Vor dem erwarteten Zug erst einen stärkeren Zwischenzug.' },
  sacrifice: { g: 'motive', n: 'Opfer', d: 'Material geben, um mehr zu gewinnen oder mattzusetzen.' },
  capturingDefender: { g: 'motive', n: 'Verteidiger schlagen', d: 'Die Figur schlagen, die ein wichtiges Feld oder eine Figur deckt.' },
  xRayAttack: { g: 'motive', n: 'Röntgenangriff', d: 'Eine Figur wirkt durch eine andere hindurch.' },
  quietMove: { g: 'motive', n: 'Stiller Zug', d: 'Kein Schach, kein Schlagen, aber eine unparierbare Drohung.' },
  defensiveMove: { g: 'motive', n: 'Verteidigung', d: 'Der einzige Zug, der die Stellung hält.' },
  zugzwang: { g: 'motive', n: 'Zugzwang', d: 'Jeder Zug des Gegners verschlechtert seine Stellung.' },
  exposedKing: { g: 'motive', n: 'Offener König', d: 'Den schlecht geschützten König angreifen.' },
  kingsideAttack: { g: 'motive', n: 'Königsangriff', d: 'Angriff auf den kurz rochierten König.' },
  queensideAttack: { g: 'motive', n: 'Damenflügel-Angriff', d: 'Angriff auf den lang rochierten König.' },
  attackingF2F7: { g: 'motive', n: 'Angriff auf f2/f7', d: 'Der schwache Punkt neben dem König zu Beginn der Partie.' },
  advancedPawn: { g: 'motive', n: 'Weit vorgerückter Bauer', d: 'Ein Bauer kurz vor der Umwandlung entscheidet.' },
  promotion: { g: 'motive', n: 'Umwandlung', d: 'Einen Bauern in eine neue Figur verwandeln.' },
  underPromotion: { g: 'motive', n: 'Unterverwandlung', d: 'Springer, Läufer oder Turm statt Dame.' },
  enPassant: { g: 'motive', n: 'En passant', d: 'Der Bauer schlägt im Vorbeigehen.' },
  castling: { g: 'motive', n: 'Rochade', d: 'Die Rochade als Lösungszug.' },

  backRankMate: { g: 'mates', n: 'Grundreihenmatt', d: 'Der König sitzt hinter den eigenen Bauern fest, Turm oder Dame setzen auf der Grundreihe matt.' },
  smotheredMate: { g: 'mates', n: 'Ersticktes Matt', d: 'Ein Springer setzt matt, der König ist von eigenen Figuren eingesperrt.' },
  arabianMate: { g: 'mates', n: 'Arabisches Matt', d: 'Turm und Springer: der Springer deckt den Turm und das Fluchtfeld, der König steht in der Ecke.' },
  anastasiaMate: { g: 'mates', n: 'Anastasias Matt', d: 'Springer und Turm (oder Dame): der König am Rand, eine eigene Figur nimmt ihm das Fluchtfeld.' },
  bodenMate: { g: 'mates', n: 'Bodens Matt', d: 'Zwei Läufer auf sich kreuzenden Diagonalen setzen den König matt, oft nach langer Rochade.' },
  doubleBishopMate: { g: 'mates', n: 'Läuferpaar-Matt', d: 'Zwei Läufer auf benachbarten Diagonalen setzen matt.' },
  dovetailMate: { g: 'mates', n: 'Schwalbenschwanz-Matt', d: 'Die Dame setzt diagonal angelehnt matt, die eigenen Figuren nehmen dem König die Felder.' },
  hookMate: { g: 'mates', n: 'Hakenmatt', d: 'Turm, Springer und Bauer: der Springer deckt den Turm, der Bauer den Springer.' },
  killBoxMate: { g: 'mates', n: 'Kill-Box-Matt', d: 'Turm und Dame bilden zusammen einen Kasten um den König.' },
  vukovicMate: { g: 'mates', n: 'Vukovićs Matt', d: 'Turm und Springer: der Turm setzt direkt neben dem König matt, der Springer deckt ihn.' },
  cornerMate: { g: 'mates', n: 'Eckmatt', d: 'Der König in der Ecke, Turm und Springer oder Läufer schließen ihn ein.' },
  triangleMate: { g: 'mates', n: 'Dreiecksmatt', d: 'Dame und Turm bilden ein Dreieck um den König.' },
  balestraMate: { g: 'mates', n: 'Balestra-Matt', d: 'Läufer setzt matt, die Dame nimmt aus der Distanz die Fluchtfelder.' },
  blindSwineMate: { g: 'mates', n: 'Blinde-Schweine-Matt', d: 'Zwei Türme auf der siebten Reihe setzen matt.' },
  morphysMate: { g: 'mates', n: 'Morphys Matt', d: 'Läufer setzt matt, ein Turm schneidet den König ab.' },
  operaMate: { g: 'mates', n: 'Opernmatt', d: 'Turm setzt auf der Grundreihe matt, ein Läufer deckt ihn (Morphy in der Oper 1858).' },
  pillsburysMate: { g: 'mates', n: 'Pillsburys Matt', d: 'Turm und Läufer setzen den König in der Ecke matt.' },
  swallowstailMate: { g: 'mates', n: 'Schwalbenschwanz-Matt (Guéridon)', d: 'Dame setzt von vorn matt, die eigenen Figuren besetzen die Fluchtfelder schräg hinter dem König.' },
  epauletteMate: { g: 'mates', n: 'Epaulettenmatt', d: 'Die eigenen Figuren links und rechts vom König stehen ihm im Weg.' },

  mateIn1: { g: 'mateIn', n: 'Matt in 1', d: 'Ein Zug, und es ist matt.' },
  mateIn2: { g: 'mateIn', n: 'Matt in 2', d: 'Matt in zwei Zügen.' },
  mateIn3: { g: 'mateIn', n: 'Matt in 3', d: 'Matt in drei Zügen.' },
  mateIn4: { g: 'mateIn', n: 'Matt in 4', d: 'Matt in vier Zügen.' },
  mateIn5: { g: 'mateIn', n: 'Matt in 5 oder mehr', d: 'Lange Mattführung.' },
  mate: { g: 'mateIn', n: 'Matt (alle)', d: 'Alle Aufgaben, die mit Matt enden.' },

  opening: { g: 'phase', n: 'Eröffnung', d: 'Taktik in den ersten Zügen.' },
  middlegame: { g: 'phase', n: 'Mittelspiel', d: 'Taktik im Mittelspiel.' },
  endgame: { g: 'phase', n: 'Endspiel', d: 'Taktik im Endspiel.' },
  rookEndgame: { g: 'endgames', n: 'Turmendspiel', d: 'Nur Türme und Bauern.' },
  pawnEndgame: { g: 'endgames', n: 'Bauernendspiel', d: 'Nur Könige und Bauern.' },
  bishopEndgame: { g: 'endgames', n: 'Läuferendspiel', d: 'Läufer und Bauern.' },
  knightEndgame: { g: 'endgames', n: 'Springerendspiel', d: 'Springer und Bauern.' },
  queenEndgame: { g: 'endgames', n: 'Damenendspiel', d: 'Damen und Bauern.' },
  queenRookEndgame: { g: 'endgames', n: 'Dame-und-Turm-Endspiel', d: 'Damen, Türme und Bauern.' },

  crushing: { g: 'goal', n: 'Entscheidender Vorteil', d: 'Ein Zug, der die Partie entscheidet.' },
  advantage: { g: 'goal', n: 'Vorteil', d: 'Einen klaren Vorteil herausspielen.' },
  equality: { g: 'goal', n: 'Ausgleich', d: 'Aus einer schlechten Stellung retten.' },
  oneMove: { g: 'goal', n: 'Ein Zug', d: 'Die Lösung ist ein einziger Zug.' },
  short: { g: 'goal', n: 'Kurz', d: 'Zwei Züge.' },
  long: { g: 'goal', n: 'Lang', d: 'Drei Züge.' },
  veryLong: { g: 'goal', n: 'Sehr lang', d: 'Vier oder mehr Züge.' },
};

export const themeName = id => THEME_INFO[id]?.n || id;
export const themeDesc = id => THEME_INFO[id]?.d || '';

/** Themen aus dem Pool-Index nach Gruppen ordnen: [{ id, name, themes: [id…] }] */
export function groupThemes(available) {
  const set = new Set(available);
  const out = GROUPS.map(g => ({ ...g, themes: [] }));
  for (const [id, t] of Object.entries(THEME_INFO)) if (set.has(id)) out.find(g => g.id === t.g).themes.push(id);
  // Unbekannte neue Lichess-Themen nicht verlieren
  const known = new Set(Object.keys(THEME_INFO));
  const extra = available.filter(t => !known.has(t));
  if (extra.length) out.push({ id: 'other', name: 'Weitere', themes: extra });
  return out.filter(g => g.themes.length);
}

/** Mattbilder für die Karten (nur solche, die im Pool vorkommen) */
export const matePatterns = available => Object.keys(THEME_INFO).filter(id => THEME_INFO[id].g === 'mates' && available.includes(id));
