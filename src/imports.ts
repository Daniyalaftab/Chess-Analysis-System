import { completed, MAX_FILE, parseGames, clean } from './chess';
import type { Game } from './chess';

const ORIGIN = 'https://api.chess.com';
type Player = { username?: string; rating?: number };
export type ArchiveGame = { url: string; pgn: string; rules: string; end_time: number; time_control?: string; white?: Player; black?: Player };
let serial: Promise<unknown> = Promise.resolve();
const cache = new Map<string, { expiry: number; value: unknown }>();
let retryAt = 0;

export function gameLink(input: string) {
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw new Error('Enter a valid HTTPS Chess.com game URL.'); }
  if (url.protocol !== 'https:' || !['chess.com', 'www.chess.com'].includes(url.hostname) || url.port || url.username || url.password) throw new Error('Enter a valid HTTPS Chess.com game URL.');
  const parts = url.pathname.match(/^\/game\/(live|daily)\/(\d{1,20})\/?$/);
  if (!parts) throw new Error('Use a Chess.com /game/live/ or /game/daily/ link.');
  return `${parts[1]}/${parts[2]}`;
}

function username(input: string) {
  const user = input.trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,32}$/.test(user)) throw new Error('Enter a Chess.com username made of letters, numbers, dashes or underscores.');
  return user;
}

function request(path: string, signal: AbortSignal) {
  const task = serial.then(async () => {
    signal.throwIfAborted();
    const hit = cache.get(path);
    if (hit && hit.expiry > Date.now()) return hit.value;
    if (Date.now() < retryAt) throw new Error('Chess.com asked us to slow down. Try again later or paste the completed PGN.');
    let response: Response;
    try {
      response = await fetch(ORIGIN + path, { signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]), credentials: 'omit', redirect: 'error', headers: { Accept: 'application/json' } });
    } catch (error) {
      if (signal.aborted) throw error;
      throw new Error('The Chess.com archive could not be reached. Try again later or import the completed PGN.', { cause: error });
    }
    if (response.status === 404) throw new Error('Chess.com could not find that player or archive month.');
    if (response.status === 429) {
      const retry = response.headers.get('Retry-After');
      retryAt = Date.now() + (retry && /^\d+$/.test(retry) ? Math.max(1, Number(retry)) * 1000 : 60000);
      throw new Error('Chess.com asked us to slow down. Try again later or paste the completed PGN.');
    }
    if (!response.ok) throw new Error(`Chess.com returned HTTP ${response.status}. Try again later or paste the completed PGN.`);
    const value: unknown = await response.json();
    cache.set(path, { expiry: Date.now() + 300000, value });
    if (cache.size > 24) cache.delete(cache.keys().next().value!);
    return value;
  });
  serial = task.catch(() => undefined);
  return task;
}

const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object';
const monthPattern = /^\d{4}\/(0[1-9]|1[0-2])$/;
export async function listMonths(input: string, signal: AbortSignal) {
  const user = username(input);
  const response = await request(`/pub/player/${user}/games/archives`, signal);
  if (!record(response) || !Array.isArray(response.archives)) throw new Error('Unexpected Chess.com archive format.');
  const prefix = `${ORIGIN}/pub/player/${user}/games/`;
  return response.archives.filter((item): item is string => typeof item === 'string' && item.startsWith(prefix))
    .map((item) => item.slice(prefix.length)).filter((month) => monthPattern.test(month)).sort().reverse();
}

function validGame(value: unknown): value is ArchiveGame {
  return record(value) && typeof value.url === 'string' && typeof value.pgn === 'string' && value.rules === 'chess'
    && typeof value.end_time === 'number' && Number.isFinite(value.end_time) && value.end_time > 0 && value.end_time * 1000 <= Date.now()
    && /^\[(?:Result)\s+"(?:1-0|0-1|1\/2-1\/2)"\]/m.test(value.pgn);
}

export async function listGames(input: string, month: string, signal: AbortSignal) {
  const user = username(input);
  if (!monthPattern.test(month)) throw new Error('Choose an archive month.');
  const response = await request(`/pub/player/${user}/games/${month}`, signal);
  if (!record(response) || !Array.isArray(response.games)) throw new Error('Unexpected Chess.com game archive format.');
  return response.games.filter(validGame).sort((a, b) => b.end_time - a.end_time);
}

export function toArchivedGame(value: ArchiveGame): Game {
  if (!validGame(value)) throw new Error('Only completed standard games from published archives can be imported.');
  const identifier = gameLink(value.url);
  const games = parseGames(value.pgn, 'chesscom');
  const game = games[0];
  if (games.length !== 1 || !completed(game.result)) throw new Error('Chess.com did not provide a completed game PGN.');
  const name = (player: Player | undefined, fallback: string) => typeof player?.username === 'string' ? clean(player.username) : fallback;
  const rating = (player: Player | undefined, fallback?: number) => typeof player?.rating === 'number' && Number.isFinite(player.rating) && player.rating >= 0 ? player.rating : fallback;
  return { ...game, id: 'cc-' + identifier.replace('/', '-'), white: name(value.white, game.white), black: name(value.black, game.black),
    whiteRating: rating(value.white, game.whiteRating), blackRating: rating(value.black, game.blackRating),
    url: 'https://www.chess.com/game/' + identifier, date: new Date(value.end_time * 1000).toISOString().slice(0, 10),
    timeControl: typeof value.time_control === 'string' ? clean(value.time_control) : game.timeControl };
}

export async function findGame(url: string, user: string, signal: AbortSignal, progress: (message: string) => void, from = '') {
  const id = gameLink(url);
  const months = await listMonths(user, signal);
  const offset = from ? months.indexOf(from) : 0;
  if (offset < 0) throw new Error('Choose an archive month belonging to that player.');
  for (const month of months.slice(offset, offset + 12)) {
    progress(`Searching the ${month} completed-game archive…`);
    const games = await listGames(user, month, signal);
    const game = games.find((candidate) => {
      try { return gameLink(candidate.url) === id; } catch { return false; }
    });
    if (game) return toArchivedGame(game);
  }
  throw new Error('This completed game was not found in the selected 12-month window. Try an earlier month, the other player, or the completed PGN. New results may take time to appear.');
}

async function transform(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream, limit: number) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new Error('The shared game exceeds the size limit.'); }
      chunks.push(new Uint8Array(value));
    }
  } finally { reader.releaseLock(); }
  const joined = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.length; }
  return joined;
}

export async function shareGame(pgn: string) {
  const bytes = await transform(new TextEncoder().encode(pgn), new CompressionStream('gzip'), 4400);
  const data = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return new URL('/analysis#game=' + data, location.origin).toString();
}

export async function readShared(hash: string) {
  const data = hash.match(/^#game=([A-Za-z0-9_-]{1,5900})$/)?.[1];
  if (!data) throw new Error('Invalid or oversized share link.');
  const bytes = Uint8Array.from(atob(data.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0));
  const pgn = new TextDecoder('utf-8', { fatal: true }).decode(await transform(bytes, new DecompressionStream('gzip'), MAX_FILE));
  const game = parseGames(pgn)[0];
  if (!completed(game.result)) throw new Error('The share link must contain a completed game.');
  return game;
}
