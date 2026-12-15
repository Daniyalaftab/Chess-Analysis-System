import { describe, expect, it } from 'vitest';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { boardAt, gamePgn, importFen, newGame, numberedLine, parseGames, terminalResult } from '../../src/chess';
import { openingMoves, openings } from '../../src/openings';

describe('game reconstruction', () => {
  it('replays legal UCI moves and rejects illegal ones', () => {
    expect(boardAt(DEFAULT_POSITION, ['e2e4', 'e7e5']).history()).toEqual(['e4','e5']);
    expect(() => boardAt(DEFAULT_POSITION, ['e2e5'])).toThrow();
  });
  it('handles castling, en passant and underpromotion', () => {
    const castling = boardAt(DEFAULT_POSITION, openingMoves('e4 e5 Nf3 Nc6 Bc4 Nf6 O-O'));
    expect(castling.get('f1')?.type).toBe('r');
    const capture = boardAt(DEFAULT_POSITION, openingMoves('e4 a6 e5 d5 exd6'));
    expect(capture.get('d5')).toBeUndefined();
    expect(capture.get('d6')?.color).toBe('w');
    const promoted = new Chess('6k1/P7/8/8/8/8/8/6K1 w - - 0 1');
    promoted.move('a7a8n');
    expect(promoted.get('a8')?.type).toBe('n');
  });
  it('detects mate, stalemate, inadequate material, repetition and the fifty-move rule', () => {
    expect(terminalResult(boardAt(DEFAULT_POSITION, openingMoves('f3 e5 g4 Qh4#')))).toBe('0-1');
    expect(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').isStalemate()).toBe(true);
    expect(new Chess('7k/8/8/8/8/8/8/7K w - - 0 1').isInsufficientMaterial()).toBe(true);
    expect(new Chess('7k/8/8/8/8/8/8/R6K w - - 100 51').isDrawByFiftyMoves()).toBe(true);
    const repeat = openingMoves('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8');
    expect(boardAt(DEFAULT_POSITION, repeat).isThreefoldRepetition()).toBe(true);
    expect(boardAt(DEFAULT_POSITION, repeat, 7).isThreefoldRepetition()).toBe(false);
  });
  it('preserves original history when navigating and branching', () => {
    const original = openingMoves('e4 e5 Nf3 Nc6');
    const fen = boardAt(DEFAULT_POSITION, original, 2).fen();
    const changed = [...original.slice(0, 2), 'f1c4'];
    expect(boardAt(DEFAULT_POSITION, changed).history().at(-1)).toBe('Bc4');
    expect(boardAt(DEFAULT_POSITION, original).history().at(-1)).toBe('Nc6');
    expect(numberedLine(fen, original.slice(2))).toBe('2. Nf3 Nc6');
  });
  it('validates custom setups and all opening lines', () => {
    expect(importFen(DEFAULT_POSITION)).toBe(DEFAULT_POSITION);
    expect(() => importFen('8/8/8/8/8/8/8/8 w - - 0 1')).toThrow();
    expect(() => importFen('4k3/8/8/8/8/8/8/4K3 w K - 0 1')).toThrow(/Castling/);
    expect(() => importFen('P3k3/8/8/8/8/8/8/4K3 w - - 0 1')).toThrow(/pawns/i);
    openings.forEach((opening) => {
      expect(() => openingMoves(opening.entry + ' ' + opening.main)).not.toThrow();
      expect(() => openingMoves(opening.entry + ' ' + opening.alternate)).not.toThrow();
    });
  });
  it('round-trips original and annotated PGNs and batch imports', () => {
    const game = { ...newGame(), moves: openingMoves('e4 e5 Nf3') };
    const raw = gamePgn(game, game.moves, new Map([[1, 'A comment']]));
    expect(raw).toContain('{A comment}');
    expect(parseGames(raw + '\n\n' + raw).map((item) => item.moves)).toEqual([game.moves, game.moves]);
    expect(() => parseGames('[Variant "Chess960"]\n\n1. e4 *')).toThrow(/standard/);
    expect(() => parseGames('[Site "Chess.com"]\n[Result "*"]\n\n1. e4 *')).toThrow(/completed Chess.com/);
    expect(() => parseGames('1. e5 *')).toThrow();
    expect(() => parseGames('bad'.repeat(200000))).toThrow();
  });
});
