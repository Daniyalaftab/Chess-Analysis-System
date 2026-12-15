import { Chess, DEFAULT_POSITION, validateFen } from 'chess.js';
import type { Move, PieceSymbol, Square } from 'chess.js';

export type Game = {
  id: string; pgn: string; initial: string; moves: string[]; white: string; black: string;
  whiteRating?: number; blackRating?: number; result: string; date: string;
  source: 'local' | 'pgn' | 'chesscom' | 'stockfish'; url?: string; timeControl?: string;
  termination?: string; clocks?: (string | null)[]; playerColor?: 'w' | 'b';
};
export type Branch = { id: string; gameId: string; name: string; moves: string[]; parent?: string; fork: number };
export const MAX_FILE = 512 * 1024;
export const clean = (value: string, limit = 120) => value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, limit);
export const uci = (move: Move) => move.from + move.to + (move.promotion ?? '');
export const completed = (result: string) => ['1-0', '0-1', '1/2-1/2'].includes(result);

export function boardAt(initial: string, moves: string[], count = moves.length) {
  const chess = new Chess(initial);
  for (const move of moves.slice(0, count)) chess.move(move);
  return chess;
}

export function importFen(input: string) {
  const fen = input.trim();
  if (fen.length > 128) throw new Error('The FEN is too long.');
  const result = validateFen(fen);
  if (!result.ok) throw new Error(result.error);
  const chess = new Chess(fen);
  const tiles = chess.board().flat().filter((tile) => tile !== null);
  if (tiles.some((tile) => tile.type === 'p' && /[18]$/.test(tile.square))) throw new Error('Pawns cannot start on the first or eighth rank.');
  for (const color of ['w', 'b'] as const) {
    const pieces = tiles.filter((tile) => tile.color === color);
    if (pieces.length > 16 || pieces.filter((tile) => tile.type === 'p').length > 8) throw new Error('Too many pieces for one side.');
  }
  const opponent = chess.turn() === 'w' ? 'b' : 'w';
  const king = tiles.find((tile) => tile.type === 'k' && tile.color === opponent);
  if (king && chess.isAttacked(king.square, chess.turn())) throw new Error('The side that just moved cannot be in check.');
  const rights = fen.split(' ')[2];
  const required: Record<string, [Square, Square, 'w' | 'b']> = { K: ['e1','h1','w'], Q: ['e1','a1','w'], k: ['e8','h8','b'], q: ['e8','a8','b'] };
  for (const right of rights) {
    if (right === '-') continue;
    const [home, corner, color] = required[right];
    if (chess.get(home)?.type !== 'k' || chess.get(home)?.color !== color || chess.get(corner)?.type !== 'r' || chess.get(corner)?.color !== color) throw new Error('Castling rights require the king and rook on their original squares.');
  }
  return chess.fen();
}

export function parseGames(raw: string, source: Game['source'] = 'pgn'): Game[] {
  if (!raw.trim() || new TextEncoder().encode(raw).length > MAX_FILE) throw new Error('Enter a PGN under 512 KB.');
  const blocks = raw.replace(/^\uFEFF/, '').trim().split(/\r?\n\s*\r?\n(?=\s*\[[A-Za-z0-9_]+\s+"[^\r\n]*"\])/);
  if (blocks.length > 100) throw new Error('Import up to 100 games at a time.');
  return blocks.map((block, index) => {
    try {
      const chess = new Chess();
      chess.loadPgn(block);
      const tags = chess.getHeaders();
      if (tags.Variant && !/^(standard|chess|normal)$/i.test(tags.Variant)) throw new Error('Only standard chess is supported.');
      const history = chess.history({ verbose: true });
      const initial = importFen(history[0]?.before ?? tags.FEN ?? DEFAULT_POSITION);
      if (!history.length) throw new Error('No moves were found. Use the FEN editor to load a position.');
      if (history.length > 1000) throw new Error('Games may contain up to 1,000 plies.');
      const white = clean(tags.White ?? 'White') || 'White';
      const black = clean(tags.Black ?? 'Black') || 'Black';
      const date = /^\d{4}\.\d{2}\.\d{2}$/.test(tags.Date ?? '') ? tags.Date.replaceAll('.', '-') : '';
      const comments = new Map(chess.getComments().map(({ fen, comment }) => [fen, comment]));
      const clocks = history.map((move) => comments.get(move.after)?.match(/\[%clk\s+([\d:.]+)\]/)?.[1] ?? null);
      const result = completed(tags.Result) ? tags.Result : '*';
      const external = [tags.Site, tags.Link, tags.GameURL, tags.Source].some((tag) => /(?:^|[./\s])chess\.com(?:[/:\s]|$)/i.test(tag ?? ''));
      if (external && !completed(result)) throw new Error('Only completed Chess.com game records can be opened.');
      const rating = (value?: string) => /^\d{1,4}$/.test(value ?? '') ? Number(value) : undefined;
      return { id: crypto.randomUUID(), pgn: block.trim(), initial, moves: history.map(uci), white, black,
        whiteRating: rating(tags.WhiteElo), blackRating: rating(tags.BlackElo), result, date, source, clocks,
        timeControl: clean(tags.TimeControl ?? ''), termination: clean(tags.Termination ?? '') };
    } catch (error) {
      throw new Error(`Game ${index + 1}: ${error instanceof Error ? error.message : 'Invalid PGN'}`, { cause: error });
    }
  });
}

export function newGame(initial = DEFAULT_POSITION): Game {
  return { id: crypto.randomUUID(), initial, moves: [], white: 'White', black: 'Black', result: '*', date: new Date().toISOString().slice(0, 10), source: 'local', pgn: '' };
}

export function gamePgn(game: Game, moves = game.moves, notes: Map<number, string> = new Map()) {
  const chess = new Chess(game.initial);
  const tag = (value: string) => clean(value).replace(/["\\]/g, '');
  chess.setHeader('White', tag(game.white));
  chess.setHeader('Black', tag(game.black));
  chess.setHeader('Date', game.date.replaceAll('-', '.'));
  chess.setHeader('Result', moves.length === game.moves.length && moves.every((move, i) => move === game.moves[i]) ? game.result : '*');
  moves.forEach((move, index) => {
    chess.move(move);
    const note = notes.get(index + 1);
    if (note) chess.setComment(note);
  });
  return chess.pgn({ maxWidth: 76 });
}

export function toSan(fen: string, moves: string[]) {
  try {
    const chess = new Chess(fen);
    return moves.map((move) => chess.move(move).san);
  } catch {
    return null;
  }
}

export function numberedLine(fen: string, moves: string[]) {
  const san = toSan(fen, moves);
  if (!san) return '';
  const [, side, , , , fullMove] = fen.split(' ');
  const first = side === 'b' ? 1 : 0;
  return san.map((move, index) => {
    const offset = first + index;
    const number = Number(fullMove) + Math.floor(offset / 2);
    return offset % 2 === 0 ? `${number}. ${move}` : index === 0 ? `${number}… ${move}` : move;
  }).join(' ');
}

export const pieceValues: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export function material(chess: Chess) {
  return chess.board().flat().reduce((total, piece) => total + (piece ? pieceValues[piece.type] * (piece.color === 'w' ? 1 : -1) : 0), 0);
}

export function status(chess: Chess) {
  const side = chess.turn() === 'w' ? 'White' : 'Black';
  if (chess.isCheckmate()) return `${side} is checkmated`;
  if (chess.isStalemate()) return 'Draw by stalemate';
  if (chess.isInsufficientMaterial()) return 'Draw by insufficient material';
  if (chess.isThreefoldRepetition()) return 'Draw by threefold repetition';
  if (chess.isDrawByFiftyMoves()) return 'Draw by the fifty-move rule';
  return chess.isCheck() ? `${side} in check` : `${side} to move`;
}

export function terminalResult(chess: Chess) {
  if (chess.isCheckmate()) return chess.turn() === 'w' ? '0-1' : '1-0';
  return chess.isDraw() ? '1/2-1/2' : '*';
}

export function download(name: string, value: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
