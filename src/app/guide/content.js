// Inhalte der Hilfe: was jeder Bereich macht, was er bringt, und die Schritte der Tour.
// Reine Daten, damit Tests prüfen können, dass jede Ansicht erklärt ist.

// Gruppen in der Reihenfolge der Seitenleiste. view = Ansichts-id aus core/router.js
export const AREAS = [
  {
    group: 'Grundlagen',
    items: [
      { view: 'home', title: 'Start', what: 'Dein Cockpit: Wertungen von chess.com, aktuelle Form, letzte Partien, Stärken und Schwächen und der Tagesplan auf einen Blick.', gain: 'Du siehst in zehn Sekunden, wo du stehst und was heute dran ist.' },
      { view: 'start', title: 'Analysieren', what: 'Partie per chess.com-Link, PGN oder aus deinen letzten Partien laden. Stockfish bewertet jeden Zug, die Analyse zeigt Fehler, Schlüsselmomente, Erklärungen und einen Partiebericht.', gain: 'Du verstehst, warum du eine Partie verloren oder gewonnen hast, und kannst kritische Momente direkt nachspielen.' },
      { view: 'sources', title: 'Konten & Analyse', what: 'chess.com- und Lichess-Konten verbinden und viele Partien auf einmal im Hintergrund analysieren lassen.', gain: 'Je mehr Partien analysiert sind, desto genauer werden Profil, Insights, Trainer und Tagesplan.' },
    ],
  },
  {
    group: 'Lernen und Üben',
    items: [
      { view: 'today', title: 'Heute', what: 'Ein persönlicher Tagesplan aus deinem Profil: eigene Fehler wiederholen, Taktik zu deiner größten Schwäche, eine Eröffnungslinie und eine Herausforderung.', gain: 'Du musst nicht überlegen, was du üben sollst. Der beste Einstieg für jeden Tag.' },
      { view: 'train', title: 'Training', what: 'Deine eigenen Fehler aus analysierten Partien als Aufgaben. Richtig gelöste kommen nach 3, 7, 21 und 60 Tagen wieder, falsche schon morgen.', gain: 'Du machst denselben Fehler nicht zweimal. Wiederholung mit Abstand ist die wirksamste Art zu lernen.' },
      { view: 'puzzles', title: 'Aufgaben', what: 'Taktikaufgaben mit eigener Wertung, Aufgaben für dich, Rush auf Zeit, Tagesrätsel, Themen, Mattbilder, Blind- und Visualisierungstraining, Koordinaten.', gain: 'Schnellere Mustererkennung und eine Taktik-Wertung, an der du deinen Fortschritt messen kannst.' },
      { view: 'trainers', title: 'Trainer', what: 'Sechs gezielte Trainer aus deinen eigenen Partien: Vorteil verwerten, Verteidiger, Patzer-Verhinderer, Intuition, Zeit-Trainer und 360, gespielt gegen einen menschlich ziehenden Bot.', gain: 'Du übst genau die Situationen, in denen du in echten Partien Punkte verlierst.' },
      { view: 'play', title: 'Spielen', what: 'Gegen Bots spielen, die wie Menschen einer bestimmten Spielstärke ziehen (1100 bis 1900). Partien lassen sich danach direkt analysieren.', gain: 'Realistische Übungspartien ohne Druck, mit passender Stärke statt einer übermächtigen Engine.' },
      { view: 'lessons', title: 'Lektionen', what: 'Kurze interaktive Lektionen in Kapiteln: Erklärung, Züge selbst finden, Quizfragen und Übungsstellungen gegen die Engine.', gain: 'Grundlagen und Endspieltechnik Schritt für Schritt, statt nur Aufgaben zu lösen.' },
      { view: 'path', title: 'Lernpfad', what: 'Themen mit kleinen Lektionen aus je fünf Taktikaufgaben, mit Herzen, XP und Serie. Das Thema deiner häufigsten Fehler ist der Fokus der Woche.', gain: 'Ein roter Faden durch die Taktikthemen, spielerisch und in kleinen Häppchen.' },
    ],
  },
  {
    group: 'Eröffnungen und Studien',
    items: [
      { view: 'openings', title: 'Eröffnungen', what: 'Eröffnungslinien ansehen und dann aus dem Kopf nachspielen, mit Wiederholung.', gain: 'Du kommst sicherer und mit weniger Zeitverbrauch aus der Eröffnung.' },
      { view: 'repertoire', title: 'Repertoire', what: 'Dein eigenes Repertoire für Weiß und Schwarz aufbauen und mit Karteikarten trainieren. Abweichungen aus deinen Partien werden erkannt.', gain: 'Du weißt, was du gegen die häufigsten Antworten spielst, und merkst, wo du davon abgewichen bist.' },
      { view: 'explorer', title: 'Explorer', what: 'Für jede Stellung: welche Züge Spieler deiner Stärke spielen und wie sie abschneiden, dazu deine eigenen Partien und Endspieltabellen.', gain: 'Du wählst Züge, die auf deinem Niveau wirklich funktionieren, nicht nur Großmeister-Theorie.' },
      { view: 'studies', title: 'Studien', what: 'Eigene Studien mit Kapiteln, Varianten, Kommentaren, Zeichen und Pfeilen (Rechtsklick aufs Brett). Kapitel aus leerem Brett, FEN, PGN oder der aktuellen Analyse.', gain: 'Deine eigenen Erkenntnisse, Eröffnungsideen und Lieblingspartien an einem Ort, sauber kommentiert.' },
    ],
  },
  {
    group: 'Du und dein Fortschritt',
    items: [
      { view: 'profile', title: 'Profil', what: 'Dein Spielerprofil aus chess.com und Lichess: woran du arbeiten solltest, Eröffnungsrepertoire, typische Fehler, wie deine Partien enden, Umgang mit der Uhr, gegen wen und wann du am besten spielst.', gain: 'Ein ehrliches Bild deines Spiels, das alle anderen Bereiche als Grundlage nutzen.' },
      { view: 'insights', title: 'Insights', what: 'Sechs Kategorien wie Eröffnung, Patzer, Endspiel und Vorteil verwerten, verglichen mit Spielern deiner Wertung, plus ein Wochenplan.', gain: 'Du siehst, wo du im Vergleich zu Gleichstarken am meisten Luft nach oben hast.' },
      { view: 'progress', title: 'Fortschritt', what: 'Spielstärke pro Partie, Fehlerquote je Motiv, Eröffnungsbericht und Wochenbericht.', gain: 'Du siehst, ob dein Training wirkt.' },
      { view: 'stats', title: 'Statistik', what: 'Zahlen über viele chess.com-Partien: Genauigkeit, Ergebnisse nach Farbe, Eröffnung und Zeitkontrolle.', gain: 'Muster erkennen, die in einzelnen Partien nicht auffallen.' },
      { view: 'rewards', title: 'Erfolge', what: 'XP für alles, was du übst, Stufen, Abzeichen, Serien, Jahresrückblick und teilbare Karten.', gain: 'Motivation, dranzubleiben, und ein Überblick, wie viel du schon geschafft hast.' },
    ],
  },
];

// Vorschlag für den Alltag
export const ROUTINE = {
  short: {
    title: 'Kurz: 15 Minuten',
    steps: [
      ['today', 'Heute öffnen und den Tagesplan abarbeiten (etwa 10 Minuten).'],
      ['puzzles', 'Tagesrätsel oder ein paar Aufgaben (5 Minuten).'],
    ],
  },
  long: {
    title: 'Gründlich: 45 Minuten',
    steps: [
      ['today', 'Tagesplan aus Heute (10 Minuten).'],
      ['start', 'Die letzte eigene Partie analysieren und die Schlüsselmomente nachspielen (10 Minuten).'],
      ['trainers', 'Einen Trainer zu deiner schwächsten Insights-Kategorie (10 Minuten).'],
      ['lessons', 'Eine Lektion oder ein Kapitel im Lernpfad (10 Minuten).'],
      ['repertoire', 'Fällige Repertoire-Karten wiederholen (5 Minuten).'],
    ],
  },
  weekly: [
    ['sources', 'Neue Partien analysieren lassen, damit alles aktuell bleibt.'],
    ['insights', 'Insights ansehen und den Wochenplan übernehmen.'],
    ['progress', 'Im Fortschritt prüfen, welche Motive besser geworden sind.'],
  ],
};

// Tour: target = Ansichts-id des Navigationslinks (oder 'help'), ohne target mittig
export const TOUR = [
  { title: 'Willkommen bei Afterchess', text: 'In einer Minute zeige ich dir, was die App alles kann. Du kannst die Tour jederzeit beenden und später unter Hilfe neu starten.' },
  { target: 'home', title: 'Start', text: 'Dein Cockpit mit Wertungen, Form, letzten Partien und Tagesplan.' },
  { target: 'start', title: 'Analysieren', text: 'Partie laden und von Stockfish auswerten lassen: Fehler, Schlüsselmomente, Erklärungen in Worten.' },
  { target: 'today', title: 'Heute', text: 'Der beste tägliche Einstieg: ein persönlicher Plan aus deinen eigenen Schwächen, in 10 bis 15 Minuten erledigt.' },
  { target: 'train', title: 'Training', text: 'Deine eigenen Fehler kommen als Aufgaben zurück, bis sie sitzen.' },
  { target: 'puzzles', title: 'Aufgaben', text: 'Taktik mit eigener Wertung, Rush, Tagesrätsel, Themen und Visualisierung.' },
  { target: 'trainers', title: 'Trainer', text: 'Gezielte Übungen aus deinen Partien: Vorteil verwerten, verteidigen, Patzer vermeiden, Intuition, Zeit.' },
  { target: 'play', title: 'Spielen', text: 'Bots, die wie Menschen deiner Stärke spielen. Danach direkt analysieren.' },
  { target: 'lessons', title: 'Lektionen und Lernpfad', text: 'Interaktive Lektionen und ein Taktik-Lernpfad in kleinen Schritten.' },
  { target: 'repertoire', title: 'Eröffnungen', text: 'Eröffnungen, dein Repertoire mit Karteikarten, der Explorer mit Zügen von Spielern deiner Stärke und eigene Studien.' },
  { target: 'insights', title: 'Du und dein Fortschritt', text: 'Profil, Insights im Vergleich mit Gleichstarken, Fortschritt und Statistik zeigen, wo du stehst.' },
  { target: 'rewards', title: 'Erfolge', text: 'Für alles, was du übst, gibt es XP, Abzeichen und Serien.' },
  { target: 'sources', title: 'Konten & Analyse', text: 'Verbinde chess.com und Lichess und lass viele Partien analysieren. Je mehr analysiert ist, desto persönlicher wird alles.' },
  { target: 'help', title: 'Hilfe', text: 'Hier findest du jederzeit eine Erklärung aller Bereiche, einen Vorschlag für deine tägliche Routine und diese Tour.' },
];

export const allViews = () => AREAS.flatMap(g => g.items.map(i => i.view));
