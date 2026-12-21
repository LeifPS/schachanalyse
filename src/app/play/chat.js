// Kurze Sprüche der Bots, damit sie sich wie Gegner anfühlen.
const LINES = {
  hello: ['Viel Glück!', 'Auf eine schöne Partie.', 'Na dann, los geht’s!', 'Ich hoffe, du hast gut trainiert.'],
  check: ['Schach!', 'Pass auf deinen König auf.', 'Schach. Was jetzt?'],
  oops: ['Hoppla …', 'Das war nicht mein bester Zug.', 'Ups, das hätte ich nicht machen sollen.'],
  userBlunder: ['Danke!', 'Bist du sicher?', 'Oh, das nehme ich gern.'],
  resign: ['Ich gebe auf. Gut gespielt!', 'Das ist nicht mehr zu halten. Glückwunsch!'],
  win: ['Gute Partie! Revanche?', 'Diesmal hatte ich Glück.', 'Gut gekämpft.'],
  lose: ['Glückwunsch, verdient gewonnen!', 'Stark gespielt!', 'Nächstes Mal kriege ich dich.'],
  draw: ['Remis, fair.', 'Unentschieden, gute Partie.'],
  drawEarly: ['Schon Remis? Lass uns erst mal spielen.'],
  drawYes: ['Einverstanden, Remis.'],
  drawNo: ['Nein danke, ich spiele weiter.', 'Ich glaube, ich stehe besser.'],
};

export function say(kind, bot) {
  const l = LINES[kind];
  if (!l) return null;
  return { text: l[Math.floor(Math.random() * l.length)], who: bot?.name };
}
