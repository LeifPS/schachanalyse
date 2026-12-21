// Künstliche chess.com-Partien im Format der Published-Data API (Monatsarchiv)
export const PGN_SICILIAN = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.01"]
[White "tester"]
[Black "rival"]
[Result "1-0"]
[ECO "B90"]
[ECOUrl "https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation-6.Be3"]
[TimeControl "180+2"]
[Termination "tester won by resignation"]

1. e4 {[%clk 0:03:01.5]} 1... c5 {[%clk 0:03:01]} 2. Nf3 {[%clk 0:02:59]} 2... d6 {[%clk 0:02:58]} 3. d4 {[%clk 0:02:55]} 3... cxd4 {[%clk 0:02:57]} 4. Nxd4 {[%clk 0:02:54]} 4... Nf6 {[%clk 0:02:50]} 5. Nc3 {[%clk 0:02:50]} 5... a6 {[%clk 0:02:40]} 6. Be3 {[%clk 0:00:09]} 6... e5 {[%clk 0:02:30]} 1-0`;

export const PGN_LONDON = `[Event "Live Chess"]
[White "tester"]
[Black "rival"]
[Result "0-1"]
[ECOUrl "https://www.chess.com/openings/Queens-Pawn-Opening-Accelerated-London-System-2...e6"]
[TimeControl "600"]

1. d4 {[%clk 0:09:58]} 1... d5 {[%clk 0:09:57]} 2. Bf4 {[%clk 0:09:50]} 2... Nf6 (2... c5 3. e3) 3. e3 $1 {[%clk 0:09:40]} 3... e6 0-1`;

let n = 0;
export function game({ me = 'tester', color = 'white', res = 'win', how, tc = 'blitz', rating = 1500, opp = 1500, end, pgn = PGN_SICILIAN, eco, acc } = {}) {
  n++;
  const myRes = res === 'win' ? 'win' : res === 'draw' ? (how || 'agreed') : (how || 'resigned');
  const oppRes = res === 'win' ? (how || 'resigned') : res === 'draw' ? (how || 'agreed') : 'win';
  const mine = { username: me, rating, result: myRes }, theirs = { username: 'opp' + (n % 7), rating: opp, result: oppRes };
  return {
    url: `https://www.chess.com/game/live/${1000 + n}`, pgn, time_control: tc === 'rapid' ? '600' : tc === 'bullet' ? '60' : '180+2',
    end_time: end ?? 1765000000 + n * 600, rated: true, rules: 'chess', time_class: tc, eco,
    accuracies: acc ? { white: color === 'white' ? acc : 70, black: color === 'black' ? acc : 70 } : undefined,
    white: color === 'white' ? mine : theirs, black: color === 'black' ? mine : theirs,
  };
}
