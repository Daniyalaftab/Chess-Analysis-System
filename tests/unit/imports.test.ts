import { afterEach, describe, expect, it, vi } from 'vitest';
import { findGame, gameLink, toArchivedGame } from '../../src/imports';

const today = Math.floor(Date.now() / 1000) - 60;
const sample = { url: 'https://www.chess.com/game/live/1234', pgn: '[White "Alpha"]\n[Black "Beta"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1',
  rules: 'chess', end_time: today, white: { username: 'Alpha', rating: 900 }, black: { username: 'Beta', rating: 1050 } };
afterEach(() => vi.unstubAllGlobals());

describe('completed-game PubAPI import', () => {
  it('checks host, HTTPS, credentials, port and known paths', () => {
    expect(gameLink(sample.url + '?ref=profile')).toBe('live/1234');
    expect(gameLink('https://chess.com/game/daily/4')).toBe('daily/4');
    for (const bad of ['http://www.chess.com/game/live/1234','https://www.chess.com.example/game/live/1234','https://a@chess.com/game/live/1234','https://chess.com:1234/game/live/1234','https://chess.com/analysis/1234']) expect(() => gameLink(bad)).toThrow();
  });
  it('extracts ratings and rejects ongoing or nonstandard archive entries', () => {
    expect(toArchivedGame(sample)).toMatchObject({ id: 'cc-live-1234', white: 'Alpha', whiteRating: 900, result: '0-1', source: 'chesscom' });
    expect(() => toArchivedGame({ ...sample, pgn: sample.pgn.replaceAll('0-1', '*') })).toThrow(/completed/);
    expect(() => toArchivedGame({ ...sample, end_time: 0 })).toThrow(/completed/);
    expect(() => toArchivedGame({ ...sample, rules: 'chess960' })).toThrow(/standard/);
  });
  it('only fetches documented, validated archive paths', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ archives: [
      'https://evil.example/pub/player/alpha/games/2020/02',
      'https://api.chess.com/pub/player/alpha/games/2020/01',
    ] })).mockResolvedValueOnce(Response.json({ games: [sample] }));
    vi.stubGlobal('fetch', fetch);
    const game = await findGame(sample.url, 'Alpha', new AbortController().signal, vi.fn());
    expect(game.result).toBe('0-1');
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'https://api.chess.com/pub/player/alpha/games/archives',
      'https://api.chess.com/pub/player/alpha/games/2020/01',
    ]);
  });
  it('reports missing and unavailable archives', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ archives: [] })).mockRejectedValueOnce(new TypeError('network'));
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;
    await expect(findGame(sample.url, 'missing-player', signal, vi.fn())).rejects.toThrow(/not found/);
    await expect(findGame(sample.url, 'offline-player', signal, vi.fn())).rejects.toThrow(/could not be reached/);
  });
});
