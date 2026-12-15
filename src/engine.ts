import type { Chess } from 'chess.js';
import { boardAt, toSan } from './chess';
import { db } from './data';

export type Score = { cp: number } | { mate: number; winner?: 'w' | 'b' };
export type EngineLine = { rank: number; depth: number; score: Score; pv: string[]; san: string[]; wdl?: [number, number, number]; nodes: number; nps: number; time: number };
export type Evaluation = { lines: EngineLine[]; best: string | null };
export type Search = { initial: string; moves: string[]; depth: number; count: number; ms: number; hash: number; skill?: number };
const ENGINE = '/engine/stockfish-19-lite-single.js';
const MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const clamp = (value: number, min: number, max: number) => Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min;
export const whiteMate = (score: { mate: number; winner?: 'w' | 'b' }) => score.winner ? score.winner === 'w' : score.mate > 0;
export const scoreNumber = (score: Score) => 'cp' in score ? score.cp : (whiteMate(score) ? 1 : -1) * (32000 - Math.min(500, Math.abs(score.mate)));
export function formatScore(score?: Score) {
  if (!score) return '—';
  if ('mate' in score) return `${whiteMate(score) ? '' : '−'}M${Math.abs(score.mate)}`;
  const value = (Math.abs(score.cp) / 100).toFixed(2);
  return score.cp > 0 ? '+' + value : score.cp < 0 ? '−' + value : value;
}

export function parseInfo(text: string, fen: string): EngineLine | null {
  if (!text.startsWith('info depth ') || /\b(?:lowerbound|upperbound)\b/.test(text)) return null;
  const score = text.match(/\bscore (cp|mate) (-?\d+)/);
  const pv = text.split(' pv ')[1]?.trim().split(/\s+/);
  if (!score || !pv?.length || !pv.every((move) => MOVE.test(move))) return null;
  const san = toSan(fen, pv);
  if (!san) return null;
  const number = (name: string) => Number(text.match(new RegExp('\\b' + name + ' (\\d+)'))?.[1] ?? 0);
  const white = fen.split(' ')[1] === 'w';
  const value = Number(score[2]) * (white ? 1 : -1);
  const wdl = text.match(/\bwdl (\d+) (\d+) (\d+)/)?.slice(1).map(Number);
  return { rank: number('multipv') || 1, depth: number('depth'), score: score[1] === 'cp' ? { cp: value } : { mate: value },
    pv, san, wdl: wdl ? (white ? [wdl[0], wdl[1], wdl[2]] : [wdl[2], wdl[1], wdl[0]]) : undefined,
    nodes: number('nodes'), nps: number('nps'), time: number('time') };
}

function terminal(chess: Chess): Evaluation {
  const mate = chess.isCheckmate();
  const whiteWins = chess.turn() === 'b';
  const score: Score = mate ? { mate: 0, winner: whiteWins ? 'w' : 'b' } : { cp: 0 };
  const wdl: [number, number, number] = mate ? (whiteWins ? [1000, 0, 0] : [0, 0, 1000]) : [0, 1000, 0];
  return { best: null, lines: [{ rank: 1, depth: 0, score, pv: [], san: [], wdl, nodes: 0, nps: 0, time: 0 }] };
}

type Listener = (evaluation: Evaluation) => void;
type Job = { key: string; request: Search; chess: Chess; listeners: Set<Listener>; resolve: (evaluation: Evaluation) => void; reject: (reason: Error) => void; promise: Promise<Evaluation> };
const abortError = () => new DOMException('Search cancelled', 'AbortError');

export class Stockfish {
  private worker?: Worker;
  private active?: Job;
  private queue: Job[] = [];
  private receive?: (line: string) => void;
  private fail?: (error: Error) => void;
  private ready = false;
  private cache = new Map<string, Evaluation>();
  private idle?: ReturnType<typeof setTimeout>;

  async position(request: Search, signal: AbortSignal, update?: Listener, refresh = false) {
    const key = 'stockfish-19.0.2:' + JSON.stringify(request);
    const stored = refresh ? undefined : await db.positions.get(key).catch(() => undefined);
    signal.throwIfAborted();
    if (stored) return stored.evaluation;
    const evaluation = await this.analyze(request, signal, update, true);
    void db.transaction('rw', db.positions, async () => {
      await db.positions.put({ key, evaluation, date: Date.now() });
      const excess = await db.positions.count() - 300;
      if (excess > 0) await db.positions.bulkDelete(await db.positions.orderBy('date').limit(excess).primaryKeys());
    }).catch(() => undefined);
    return evaluation;
  }

  analyze(request: Search, signal?: AbortSignal, update?: Listener, priority = false): Promise<Evaluation> {
    if (signal?.aborted) return Promise.reject(abortError());
    const chess = boardAt(request.initial, request.moves);
    if (chess.isGameOver()) return Promise.resolve(terminal(chess));
    const key = JSON.stringify(request);
    const cached = this.cache.get(key);
    if (cached) return Promise.resolve(cached);
    let job = [this.active, ...this.queue].find((candidate) => candidate?.key === key);
    if (!job) {
      let resolve!: Job['resolve'];
      let reject!: Job['reject'];
      const promise = new Promise<Evaluation>((yes, no) => { resolve = yes; reject = no; });
      job = { key, request, chess, listeners: new Set(), resolve, reject, promise };
      if (priority) this.queue.unshift(job);
      else this.queue.push(job);
    }
    const attached = job;
    return new Promise((resolve, reject) => {
      const listener: Listener = (result) => update?.(result);
      attached.listeners.add(listener);
      const detach = () => {
        attached.listeners.delete(listener);
        signal?.removeEventListener('abort', cancel);
      };
      const cancel = () => {
        detach();
        reject(abortError());
        if (attached.listeners.size) return;
        if (this.active === attached) this.reset(abortError());
        else {
          this.queue = this.queue.filter((candidate) => candidate !== attached);
          attached.reject(abortError());
        }
      };
      signal?.addEventListener('abort', cancel, { once: true });
      attached.promise.then((value) => { detach(); resolve(value); }, (error: Error) => { detach(); reject(error); });
      void this.drain();
    });
  }

  restart() {
    this.cache.clear();
    this.reset(new Error('Engine restarted.'));
  }

  private reset(error?: Error) {
    this.worker?.terminate();
    this.worker = undefined;
    this.ready = false;
    if (error) this.fail?.(error);
  }

  private command(commands: string[], consume: (line: string) => boolean, timeout: number) {
    return new Promise<void>((resolve, reject) => {
      const clear = () => { clearTimeout(timer); this.receive = undefined; this.fail = undefined; };
      const timer = setTimeout(() => { clear(); reject(new Error('Stockfish timed out. Retry the search.')); }, timeout);
      this.receive = (line) => { if (consume(line)) { clear(); resolve(); } };
      this.fail = (error) => { clear(); reject(error); };
      if (!this.worker) { this.fail(new Error('Stockfish worker is unavailable.')); return; }
      commands.forEach((command) => this.worker?.postMessage(command));
    });
  }

  private async initialize() {
    if (this.ready) return;
    this.worker = new Worker(ENGINE);
    this.worker.onmessage = ({ data }) => {
      if (typeof data === 'string') for (const line of data.split(/\r?\n/)) this.receive?.(line.trim());
    };
    this.worker.onerror = () => this.reset(new Error('Stockfish could not load. Check the worker and WASM files, then retry.'));
    this.worker.onmessageerror = () => this.reset(new Error('Stockfish sent an unreadable response.'));
    await this.command(['uci'], (line) => line === 'uciok', 30000);
    await this.command(['ucinewgame', 'setoption name UCI_ShowWDL value true', 'isready'], (line) => line === 'readyok', 8000);
    this.ready = true;
  }

  private async drain() {
    if (this.active) return;
    const job = this.queue.shift();
    if (!job) {
      clearTimeout(this.idle);
      this.idle = setTimeout(() => this.reset(), 60000);
      return;
    }
    clearTimeout(this.idle);
    this.active = job;
    try {
      await this.initialize();
      if (!job.listeners.size) throw abortError();
      const { request, chess } = job;
      const fen = chess.fen();
      const initial = boardAt(request.initial, []).fen();
      if (!request.moves.every((move) => MOVE.test(move))) throw new Error('Engine moves must use UCI notation.');
      const depth = clamp(request.depth, 1, 26);
      const count = clamp(request.count, 1, 5);
      const ms = clamp(request.ms, 50, 15000);
      const lines = new Map<number, EngineLine>();
      let best: string | null = null;
      let publishedDepth = 0;
      const evaluation = () => ({ best, lines: [...lines.values()].sort((a, b) => a.rank - b.rank) });
      await this.command([
        `setoption name Hash value ${clamp(request.hash, 8, 64)}`,
        `setoption name MultiPV value ${count}`,
        `setoption name Skill Level value ${clamp(request.skill ?? 20, 0, 20)}`,
        `position fen ${initial}${request.moves.length ? ' moves ' + request.moves.join(' ') : ''}`,
        `go depth ${depth} movetime ${ms}`,
      ], (line) => {
        const result = parseInfo(line, fen);
        if (result) {
          lines.set(result.rank, result);
          if (result.rank === Math.min(count, chess.moves().length) && result.depth > publishedDepth) {
            publishedDepth = result.depth;
            job.listeners.forEach((listener) => listener(evaluation()));
          }
        }
        if (!line.startsWith('bestmove ')) return false;
        const move = line.split(/\s+/)[1];
        best = MOVE.test(move) && toSan(fen, [move]) ? move : null;
        return true;
      }, ms + 12000);
      if (!best || !lines.has(1)) throw new Error('Stockfish returned no usable search results.');
      const result = evaluation();
      this.cache.set(job.key, result);
      if (this.cache.size > 120) this.cache.delete(this.cache.keys().next().value!);
      job.resolve(result);
    } catch (error) {
      this.reset();
      job.reject(error instanceof Error ? error : new Error('Stockfish search failed.'));
    } finally {
      this.active = undefined;
      void this.drain();
    }
  }
}

export const engine = new Stockfish();
