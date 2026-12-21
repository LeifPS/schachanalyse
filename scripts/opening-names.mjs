// Übersetzt englische Eröffnungsnamen (lichess-org/chess-openings) teilweise ins Deutsche.
// Wird von build.mjs (openings.json) und gen-lines.mjs (lines.json) benutzt.
const DE = [
  [/\bDefense\b/g, 'Verteidigung'], [/\bOpening\b/g, 'Eröffnung'], [/\bVariation\b/g, 'Variante'],
  [/\bAttack\b/g, 'Angriff'], [/\bGame\b/g, 'Partie'], [/\bDeclined\b/g, 'abgelehnt'],
  [/\bAccepted\b/g, 'angenommen'], [/\bSicilian\b/g, 'Sizilianische'], [/\bFrench\b/g, 'Französische'],
  [/\bItalian\b/g, 'Italienische'], [/\bSpanish\b/g, 'Spanische'], [/\bRuy Lopez\b/g, 'Spanische Partie'],
  [/\bQueen's Gambit\b/g, 'Damengambit'], [/\bKing's Gambit\b/g, 'Königsgambit'], [/\bKing's Indian\b/g, 'Königsindische'],
  [/\bQueen's Indian\b/g, 'Damenindische'], [/\bQueen's Pawn\b/g, 'Damenbauern'], [/\bKing's Pawn\b/g, 'Königsbauern'],
  [/\bScotch\b/g, 'Schottische'], [/\bEnglish\b/g, 'Englische'], [/\bDutch\b/g, 'Holländische'],
  [/\bScandinavian\b/g, 'Skandinavische'], [/\bRussian\b/g, 'Russische'], [/\bVienna\b/g, 'Wiener'],
  [/\bFour Knights\b/g, 'Vierspringer'], [/\bThree Knights\b/g, 'Dreispringer'], [/\bTwo Knights\b/g, 'Zweispringer'],
  [/\bExchange\b/g, 'Abtausch'], [/\bMain Line\b/g, 'Hauptvariante'], [/\bSystem\b/g, 'System'],
];
export const translateOpening = s => DE.reduce((a, [r, t]) => a.replace(r, t), s);

// Liest alle Zeilen a.tsv … e.tsv als { eco, name, pgn } (Name schon übersetzt).
import fs from 'node:fs';
import path from 'node:path';
export function readOpenings(dir) {
  const out = [];
  for (const f of 'abcde') {
    const rows = fs.readFileSync(path.join(dir, `${f}.tsv`), 'utf8').trim().split('\n').slice(1);
    for (const row of rows) {
      const [eco, name, pgn] = row.split('\t');
      out.push({ eco, name: translateOpening(name), pgn });
    }
  }
  return out;
}
