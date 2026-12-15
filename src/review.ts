import { boardAt, material, pieceValues, uci } from './chess';
import type { Game } from './chess';
import type { Square } from 'chess.js';
import { engine, formatScore, scoreNumber, whiteMate } from './engine';
import type { Evaluation, Score } from './engine';
import { identifyOpening } from './openings';

export type Classification = 'Book' | 'Best' | 'Excellent' | 'Good' | 'Inaccuracy' | 'Mistake' | 'Blunder' | 'Missed opportunity';
export type Phase = 'Opening' | 'Middlegame' | 'Endgame';
export type Finding = { ply: number; san: string; uci: string; fen: string; side: 'w' | 'b'; loss: number | null; chanceLoss: number; accuracy: number; label: Classification; phase: Phase; detail: string; tactic?: string };
export type Review = { gameId: string; signature: string; positions: Evaluation[]; findings: Finding[]; finished: boolean };
export type Puzzle = { id: string; gameId: string; fen: string; initial?: string; history?: string[]; line: string[]; label: string; saved: boolean };
export const critical = (label: Classification) => ['Mistake', 'Blunder', 'Missed opportunity'].includes(label);
const expected = (evaluation: Evaluation, side: string) => {
  const line = evaluation.lines[0];
  const white = line.wdl ? (line.wdl[0] + line.wdl[1] / 2) / 1000 : 'mate' in line.score ? Number(whiteMate(line.score)) : 1 / (1 + Math.exp(-line.score.cp / 360));
  return side === 'w' ? white : 1 - white;
};
export const reviewSignature = (game: Game, mobile: boolean) => ['review-v3', mobile ? 'mobile' : 'desktop', game.initial, game.moves.join(' ')].join('|');

export function tacticalObservation(fen: string, line: string[], history?: { initial: string; moves: string[] }) {
  if (!line[0]) return undefined;
  const chess = history ? boardAt(history.initial, history.moves) : boardAt(fen, []);
  const first = chess.move(line[0]);
  const enemy = first.color === 'w' ? 'b' : 'w';
  const king = chess.board().flat().find((piece) => piece?.type === 'k' && piece.color === enemy)!;
  const checks = chess.attackers(king.square, first.color);
  if (chess.isCheckmate()) return first.to[1] === king.square[1] && first.to.endsWith(enemy === 'b' ? '8' : '1') &&
    (first.piece === 'r' || first.piece === 'q') && checks.includes(first.to) ? 'Back-rank mate' : 'Mate in one';
  const attacks = chess.board().flat().filter((piece) => piece && piece.color !== first.color && piece.type !== 'p' && chess.attackers(piece.square, first.color).includes(first.to));
  if (attacks.some((piece) => piece?.type === 'k') && attacks.length >= 2) return 'Checking fork';
  if (chess.isCheck() && checks.some((square) => square !== first.to)) return 'Discovered check';
  const slider = first.promotion ?? first.piece;
  if (slider === 'q' || slider === 'r' || slider === 'b') {
    const directions = [
      ...(slider !== 'b' ? [[-1, 0], [1, 0], [0, -1], [0, 1]] : []),
      ...(slider !== 'r' ? [[-1, -1], [1, -1], [-1, 1], [1, 1]] : []),
    ];
    const files = 'abcdefgh';
    for (const [dx, dy] of directions) {
      const targets = [];
      let file = files.indexOf(first.to[0]) + dx;
      let rank = Number(first.to[1]) + dy;
      while (file >= 0 && file < 8 && rank >= 1 && rank <= 8 && targets.length < 2) {
        const hit = chess.get((files[file] + rank) as Square);
        if (hit) targets.push(hit);
        file += dx; rank += dy;
      }
      const [front, rear] = targets;
      if (front?.color !== enemy || rear?.color !== enemy) continue;
      if (rear.type === 'k') return 'Absolute pin';
      if (front.type === 'k' && rear.type !== 'p') return 'Checking skewer';
    }
  }
  if (first.captured && !chess.isAttacked(first.to, enemy)) return 'Undefended capture';
  if (first.captured && (!line[1] || line[1].slice(2, 4) !== first.to)) return 'Capture without immediate recapture';
  if (first.captured && pieceValues[first.captured] > pieceValues[first.piece]) return 'Favorable capture';
  return undefined;
}

export function classify(game: Game, positions: Evaluation[], prior: Finding[] = []): Finding[] {
  if (positions.length <= prior.length + 1) return prior;
  const history = boardAt(game.initial, game.moves).history({ verbose: true });
  const opening = identifyOpening(game.initial, game.moves);
  const current = boardAt(game.initial, game.moves, prior.length);
  return [...prior, ...history.slice(prior.length, positions.length - 1).map((move, offset): Finding => {
    const index = prior.length + offset;
    const before = positions[index], after = positions[index + 1];
    const best = before.lines[0], played = after.lines[0];
    const side = move.color === 'w' ? 1 : -1;
    const beforeWin = expected(before, move.color), afterWin = expected(after, move.color);
    const actualBest = before.best === uci(move) || current.moves().length === 1;
    const chanceLoss = actualBest ? 0 : Math.max(0, (beforeWin - afterWin) * 100);
    const loss = 'cp' in best.score && 'cp' in played.score ? actualBest ? 0 : Math.max(0, (best.score.cp - played.score.cp) * side) : null;
    const missedMate = 'mate' in best.score && whiteMate(best.score) === (side > 0) && !('mate' in played.score && whiteMate(played.score) === (side > 0));
    const label: Classification = index < (opening?.moves.length ?? 0) ? 'Book' : actualBest ? 'Best' :
      missedMate || (beforeWin > .75 && afterWin <= .55 && chanceLoss >= 18) ? 'Missed opportunity' :
      chanceLoss >= 25 ? 'Blunder' : chanceLoss >= 13 ? 'Mistake' : chanceLoss >= 6 ? 'Inaccuracy' :
      chanceLoss >= 2 ? 'Good' : 'Excellent';
    const points = current.board().flat().reduce((total, piece) => total + (piece && piece.type !== 'p' ? pieceValues[piece.type] : 0), 0);
    const phase = points <= 19 ? 'Endgame' : index < 20 ? 'Opening' : 'Middlegame';
    const tactic = tacticalObservation(move.before, best.pv, { initial: game.initial, moves: game.moves.slice(0, index) });
    const detail = `${move.san} moved the evaluation from ${formatScore(best.score)} to ${formatScore(played.score)}. ${best.san[0] ? `Stockfish preferred ${best.san[0]}.` : ''}${tactic ? ` ${tactic} in the recommended line.` : ''}`;
    current.move(uci(move));
    return { ply: index + 1, san: move.san, uci: uci(move), fen: move.after, side: move.color, loss, chanceLoss, accuracy: 100 * Math.exp(-chanceLoss / 30), label, phase, detail, tactic };
  })];
}

export async function analyzeGame(game: Game, mobile: boolean, prior: Review | undefined, signal: AbortSignal, update: (review: Review) => Promise<void>) {
  const signature = reviewSignature(game, mobile);
  const positions = prior?.signature === signature ? [...prior.positions] : [];
  let findings = prior?.signature === signature ? prior.findings : [];
  for (let ply = positions.length; ply <= game.moves.length; ply++) {
    signal.throwIfAborted();
    const evaluation = await engine.analyze({
      initial: game.initial, moves: game.moves.slice(0, ply), depth: mobile ? 9 : 12,
      count: 3, ms: mobile ? 140 : 250, hash: 16,
    }, signal);
    positions.push(evaluation);
    findings = classify(game, positions, findings);
    await update({ gameId: game.id, signature, positions: [...positions], findings, finished: ply === game.moves.length });
  }
}

export function puzzlesFromReview(game: Game, review: Review): Puzzle[] {
  return review.findings.filter((finding) => critical(finding.label) && review.positions[finding.ply - 1].lines[0].pv.length).map((finding) => ({
    id: `${game.id}:${finding.ply}`, gameId: game.id, fen: review.positions[finding.ply - 1] ? boardAt(game.initial, game.moves, finding.ply - 1).fen() : game.initial,
    initial: game.initial, history: game.moves.slice(0, finding.ply - 1),
    line: review.positions[finding.ply - 1].lines[0].pv, label: finding.tactic ?? (finding.label === 'Missed opportunity' ? 'Missed opportunity' : 'Find a stronger move'), saved: false,
  }));
}

export function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}
export const graphValue = (score: Score) => Math.max(-10, Math.min(10, scoreNumber(score) / 100));

export function mentor(fen: string, evaluation: Evaluation | undefined, finding: Finding | undefined, language: string, level: string, topic: string, findings: Finding[] = []) {
  const chess = boardAt(fen, []);
  const line = evaluation?.lines[0];
  const hinglish = language === 'Hinglish';
  const side = chess.turn() === 'w' ? 'White' : 'Black';
  const balance = material(chess);
  const lead = balance > 0 ? 'White' : 'Black';
  const reply = line?.san[1];
  const tactics = line && tacticalObservation(fen, line.pv);
  const selected = topic === 'Biggest mistake' ? [...findings].sort((a, b) => b.chanceLoss - a.chanceLoss)[0] : finding;
  if (topic === 'Biggest mistake' || topic === 'Last move') {
    if (!selected) return hinglish ? 'Pehle Match Insights mein game review run karein.' : 'Run Match Insights and select a reviewed move.';
    return hinglish ? `${selected.san} ke baad expected score ${selected.chanceLoss.toFixed(1)} points gira. ${selected.tactic ?? 'Engine line se behtar move dekhein.'}` : selected.detail;
  }
  const castles = chess.moves().filter((move) => move === 'O-O' || move === 'O-O-O');
  const subject = topic === 'King safety'
    ? (hinglish ? `${side} ke liye ${castles.length ? castles.join(' aur ') + ' legal hai.' : 'abhi castling legal nahin hai.'}` : castles.length ? `${side} can castle with ${castles.join(' or ')}. Castling can shelter the king and activate a rook.` : `${side} has no legal castling move here. Check pawn cover and open files near the king.`)
    : hinglish ? `${side} ki chaal hai. ${balance ? `${lead} material mein ${Math.abs(balance)} points aage hai.` : 'Material barabar hai.'}`
      : `${side} to move. ${balance ? `${lead} leads by ${Math.abs(balance)} material point${Math.abs(balance) === 1 ? '' : 's'}.` : 'Material is even.'}`;
  const recommendation = line?.san[0] ? (hinglish ? ` Stockfish ${line.san[0]} suggest karta hai${reply ? `, aur uske baad ${reply}` : ''}.`
    : ` Stockfish recommends ${line.san[0]}${reply ? `, with ${reply} as the strongest reply found` : ''}.`) : (hinglish ? ' Move recommendation ke liye engine search run karein.' : 'Run the engine to get a move recommendation.');
  const detail = level === 'Beginner' || !line ? '' : ` ${tactics ? tactics + '. ' : ''}${hinglish ? 'Evaluation' : 'White-perspective evaluation'} ${formatScore(line.score)}.${level === 'Advanced' && line.san.length ? ' PV: ' + line.san.slice(0, 10).join(' ') + '.' : ''}`;
  return subject + recommendation + detail;
}
