import { describe, expect, it } from 'vitest';
import { DEFAULT_POSITION } from 'chess.js';
import { boardAt, newGame } from '../../src/chess';
import { formatScore, parseInfo } from '../../src/engine';
import type { Evaluation } from '../../src/engine';
import { classify } from '../../src/review';

describe('engine output and estimates', () => {
  it('parses verified principal variations and standard engine counters', () => {
    const line = parseInfo('info depth 12 multipv 2 score cp 24 wdl 40 945 15 nodes 805 nps 40000 time 21 pv e2e4 e7e5', DEFAULT_POSITION);
    expect(line).toMatchObject({ rank: 2, depth: 12, score: { cp: 24 }, san: ['e4', 'e5'], wdl: [40, 945, 15], nodes: 805, nps: 40000, time: 21 });
    expect(parseInfo('info depth 5 multipv 1 score cp 200 upperbound pv e2e4', DEFAULT_POSITION)).toBeNull();
    expect(parseInfo('info depth 5 multipv 1 score cp 200 pv e2e5', DEFAULT_POSITION)).toBeNull();
  });
  it('normalizes Black scores, WDL and mate to the White perspective', () => {
    const fen = boardAt(DEFAULT_POSITION, ['e2e4']).fen();
    expect(parseInfo('info depth 6 multipv 1 score cp 90 wdl 444 555 1 pv e7e5', fen)).toMatchObject({ score: { cp: -90 }, wdl: [1, 555, 444] });
    expect(formatScore(parseInfo('info depth 6 multipv 1 score mate 3 pv e7e5', fen)?.score)).toBe('−M3');
  });
  it('classifies a loss of a verified mating score and omits mate from ACPL', () => {
    const game = { ...newGame('6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1'), moves: ['h2h3'] };
    const first = parseInfo('info depth 10 multipv 1 score mate 1 wdl 1000 0 0 pv e1e8', game.initial)!;
    const replyFen = boardAt(game.initial, game.moves).fen();
    const second = parseInfo('info depth 10 multipv 1 score cp -140 wdl 0 990 10 pv h7h6', replyFen)!;
    const positions: Evaluation[] = [{ lines: [first], best: 'e1e8' }, { lines: [second], best: 'h7h6' }];
    expect(classify(game, positions)[0]).toMatchObject({ label: 'Missed opportunity', loss: null, tactic: 'Back-rank mate' });
  });
});
