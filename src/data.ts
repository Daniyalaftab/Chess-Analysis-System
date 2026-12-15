import Dexie from 'dexie';
import type { Table } from 'dexie';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { boardAt, clean, importFen, parseGames, newGame } from './chess';
import type { Branch, Game } from './chess';
import type { Review, Puzzle } from './review';
import type { Evaluation } from './engine';

export type Attempt = { id?: number; puzzleId: string; success: boolean; date: number };
type PositionRecord = { key: string; evaluation: Evaluation; date: number };
export class ChessDatabase extends Dexie {
  declare games: Table<Game, string>;
  declare reviews: Table<Review, string>;
  declare branches: Table<Branch, string>;
  declare puzzles: Table<Puzzle, string>;
  declare attempts: Table<Attempt, number>;
  declare positions: Table<PositionRecord, string>;
  constructor() {
    super('chessvision-local');
    this.version(1).stores({ games: 'id, date, result, source', reviews: 'gameId', branches: 'id, gameId', puzzles: 'id, gameId', attempts: '++id, puzzleId, date' });
    this.version(2).stores({ positions: 'key, date' });
  }
}
export const db = new ChessDatabase();

export const defaults = {
  theme: 'dark', board: 'emerald', coordinates: true, animate: 180, reduced: false, sound: false,
  depth: 15, ms: 1250, hash: 16, skill: 20, auto: true, arrows: true,
  evalBar: true, tactical: true, mobile: false, collapsed: false, mentorLanguage: 'English', mentorLevel: 'Intermediate',
};
export type Preferences = typeof defaults;
export const usePrefs = create<Preferences & { set: (changes: Partial<Preferences>) => void; reset: () => void }>()(
  persist((set) => ({ ...defaults, set: (changes) => set(changes), reset: () => set(defaults) }), {
    name: 'chessvision-preferences',
    partialize: ({ set, reset, ...prefs }) => { void set; void reset; return prefs; },
  }),
);

export async function removeGame(id: string) {
  await db.transaction('rw', db.games, db.reviews, db.branches, db.puzzles, db.attempts, async () => {
    const puzzles = await db.puzzles.where('gameId').equals(id).primaryKeys();
    await db.attempts.where('puzzleId').anyOf(puzzles).delete();
    await db.puzzles.bulkDelete(puzzles);
    await db.branches.where('gameId').equals(id).delete();
    await db.reviews.delete(id);
    await db.games.delete(id);
  });
}

export async function backup() {
  return db.transaction('r', db.games, db.branches, db.puzzles, db.attempts, async () => ({
    version: 1, games: await db.games.toArray(), branches: await db.branches.toArray(), puzzles: await db.puzzles.toArray(), attempts: await db.attempts.toArray(),
  }));
}

const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const validId = (id: unknown): id is string => typeof id === 'string' && /^[\w:-]{1,100}$/.test(id);
function moves(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 1000 || value.some((move) => typeof move !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move))) throw new Error('Backup contains invalid moves.');
  return value as string[];
}

export async function restore(value: unknown) {
  if (!object(value) || value.version !== 1 || !Array.isArray(value.games) || value.games.length > 5000) throw new Error('Unsupported ChessVision backup.');
  const games = new Map<string, Game>();
  for (const item of value.games) {
    if (!object(item) || !validId(item.id) || typeof item.initial !== 'string' || typeof item.pgn !== 'string') throw new Error('Backup contains an invalid game.');
    const initial = importFen(item.initial);
    const sequence = moves(item.moves);
    boardAt(initial, sequence);
    const parsed = item.pgn ? parseGames(item.pgn)[0] : newGame(initial);
    if (item.pgn && (parsed.initial !== initial || parsed.moves.join() !== sequence.join())) throw new Error('PGN and game moves in the backup disagree.');
    const result = typeof item.result === 'string' && /^(\*|1-0|0-1|1\/2-1\/2)$/.test(item.result) ? item.result : parsed.result;
    const publishedUrl = typeof item.url === 'string' && /^https:\/\/www\.chess\.com\/game\/(live|daily)\/\d{1,20}$/.test(item.url) ? item.url : undefined;
    const source = item.source === 'stockfish' || item.source === 'local' ? item.source : publishedUrl && item.source === 'chesscom' ? 'chesscom' : 'pgn';
    const rating = (value: unknown, fallback?: number) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 9999 ? value : fallback;
    const clocks = Array.isArray(item.clocks) && item.clocks.length <= sequence.length && item.clocks.every((clock) =>
      clock === null || (typeof clock === 'string' && /^\d{1,4}(?::\d{1,2}){1,2}(?:\.\d{1,3})?$/.test(clock))) ? item.clocks as (string | null)[] : parsed.clocks;
    games.set(item.id, { ...parsed, id: item.id, initial, moves: sequence, result,
      white: typeof item.white === 'string' ? clean(item.white) : parsed.white,
      black: typeof item.black === 'string' ? clean(item.black) : parsed.black,
      whiteRating: rating(item.whiteRating, parsed.whiteRating), blackRating: rating(item.blackRating, parsed.blackRating), clocks,
      timeControl: typeof item.timeControl === 'string' ? clean(item.timeControl) : parsed.timeControl,
      termination: typeof item.termination === 'string' ? clean(item.termination) : parsed.termination,
      date: typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : parsed.date,
      pgn: item.pgn, source, url: publishedUrl,
      playerColor: item.playerColor === 'w' || item.playerColor === 'b' ? item.playerColor : undefined,
    });
  }
  const branches: Branch[] = [];
  const puzzles: Puzzle[] = [];
  const attempts: Attempt[] = [];
  for (const item of Array.isArray(value.branches) ? value.branches : []) {
    if (!object(item) || !validId(item.id) || !validId(item.gameId) || !games.has(item.gameId) || typeof item.name !== 'string' || typeof item.fork !== 'number') throw new Error('Backup contains an invalid variation.');
    const sequence = moves(item.moves);
    boardAt(games.get(item.gameId)!.initial, sequence);
    branches.push({ id: item.id, gameId: item.gameId, name: clean(item.name), moves: sequence, fork: Math.min(sequence.length, Math.max(0, Math.round(item.fork))), parent: validId(item.parent) ? item.parent : undefined });
  }
  for (const item of Array.isArray(value.puzzles) ? value.puzzles : []) {
    if (!object(item) || !validId(item.id) || !validId(item.gameId) || typeof item.fen !== 'string' || typeof item.label !== 'string') throw new Error('Backup contains an invalid puzzle.');
    const fen = importFen(item.fen);
    const line = moves(item.line);
    if (!line.length) throw new Error('Backup contains a puzzle without a solution.');
    boardAt(fen, line);
    const initial = typeof item.initial === 'string' ? importFen(item.initial) : fen;
    const history = item.history === undefined ? [] : moves(item.history);
    if (boardAt(initial, history).fen() !== fen) throw new Error('Puzzle history does not match its position.');
    puzzles.push({ id: item.id, gameId: item.gameId, fen, initial, history, line, label: clean(item.label), saved: item.saved === true });
  }
  const puzzleIds = new Set(puzzles.map((puzzle) => puzzle.id));
  for (const item of Array.isArray(value.attempts) ? value.attempts : []) {
    if (!object(item) || !validId(item.puzzleId) || !puzzleIds.has(item.puzzleId) || typeof item.date !== 'number' || !Number.isFinite(item.date) || typeof item.success !== 'boolean') throw new Error('Backup contains an invalid puzzle attempt.');
    attempts.push({ id: typeof item.id === 'number' && Number.isSafeInteger(item.id) && item.id > 0 ? item.id : undefined, puzzleId: item.puzzleId, date: item.date, success: item.success });
  }
  await db.transaction('rw', db.games, db.branches, db.puzzles, db.attempts, async () => {
    await db.games.bulkPut([...games.values()]);
    await db.branches.bulkPut(branches);
    await db.puzzles.bulkPut(puzzles);
    await db.attempts.bulkPut(attempts);
  });
}
