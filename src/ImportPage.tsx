import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Chess, DEFAULT_POSITION, SQUARES } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import { CalendarDays, FileText, Globe2, Link2, LoaderCircle, Search, ShieldCheck, Upload } from 'lucide-react';
import { boardAt, completed, importFen, MAX_FILE, newGame, parseGames } from './chess';
import type { Game } from './chess';
import { findGame, listGames, listMonths, toArchivedGame } from './imports';
import type { ArchiveGame } from './imports';
import { db, usePrefs } from './data';
import { FlipBoardButton, PageTitle, themes } from './ui';

type Open = (game: Game, review?: boolean) => void;
const pieces = ['K','Q','R','B','N','P','k','q','r','b','n','p',''];
const symbols = ['♔','♕','♖','♗','♘','♙','♚','♛','♜','♝','♞','♟','×'];
const toPosition = (fen: string) => Object.fromEntries(new Chess(fen).board().flat().filter((piece) => piece !== null).map((piece) => [piece.square, { pieceType: piece.color + piece.type.toUpperCase() }]));

export default function ImportPage({ open }: { open: Open }) {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'chesscom';
  const [url, setUrl] = useState('');
  const [user, setUser] = useState('');
  const [months, setMonths] = useState<string[]>([]);
  const [month, setMonth] = useState('');
  const [recent, setRecent] = useState<ArchiveGame[]>([]);
  const [pgn, setPgn] = useState('');
  const [fen, setFen] = useState(DEFAULT_POSITION);
  const [draft, setDraft] = useState(() => toPosition(DEFAULT_POSITION));
  const [side, setSide] = useState('w');
  const [flipped, setFlipped] = useState(false);
  const [brush, setBrush] = useState('K');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [archiveOwner, setArchiveOwner] = useState('');
  const controller = useRef<AbortController | null>(null);
  const board = usePrefs((prefs) => prefs.board);
  const [light, dark] = themes[board] ?? themes.emerald;
  useEffect(() => () => controller.current?.abort(), []);
  const run = async (action: (signal: AbortSignal) => Promise<void>) => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setBusy(true); setError(''); setMessage('');
    try { await action(current.signal); }
    catch (failure) { if (!current.signal.aborted) setError(failure instanceof Error ? failure.message : 'Import failed.'); }
    finally { if (controller.current === current) setBusy(false); }
  };
  const store = async (games: Game[], analyze = false) => {
    await db.games.bulkPut(games);
    open(games[0], analyze && completed(games[0].result));
  };
  const searchRecent = (selected?: string) => void run(async (signal) => {
    setMessage('Loading published archives…');
    const available = selected && archiveOwner === user.trim().toLowerCase() ? months : await listMonths(user, signal);
    setMonths(available); setArchiveOwner(user.trim().toLowerCase());
    const choice = selected ?? available[0];
    if (!choice) { setRecent([]); setMessage('This player has no monthly archives.'); return; }
    setMonth(choice); setMessage('Loading completed games…');
    const games = await listGames(user, choice, signal);
    setRecent(games); setMessage(games.length ? `${games.length} completed standard games` : 'No completed standard games in this month.');
  });

  function paint(square: string) {
    const next = { ...draft };
    if (brush) next[square] = { pieceType: (brush === brush.toUpperCase() ? 'w' : 'b') + brush.toUpperCase() };
    else delete next[square];
    setDraft(next);
    setFen(serialize(next, side));
  }
  function serialize(position: typeof draft, turn: string) {
    const ranks = Array.from({ length: 8 }, (_, rank) => SQUARES.slice(rank * 8, (rank + 1) * 8).map((square) => {
      const piece = position[square]?.pieceType;
      return !piece ? '1' : piece[0] === 'w' ? piece[1] : piece[1].toLowerCase();
    }).join('').replace(/1+/g, (group) => String(group.length)));
    return ranks.join('/') + ' ' + turn + ' - - 0 1';
  }

  return <>
    <PageTitle section="Workspace" title="Import Game" subtitle="Open a completed online game, load a PGN, or set up a position." />
    <div className="import-layout">
      <section className="panel form-panel">
        <div className="section-tabs" aria-label="Import format">{[
          ['chesscom', 'Chess.com', Globe2], ['pgn', 'PGN file or text', FileText], ['fen', 'Position editor', CalendarDays],
        ].map(([value, label, Icon]) => typeof Icon !== 'string' && <button key={String(value)} aria-pressed={tab === value} onClick={() => { controller.current?.abort(); setBusy(false); setMessage(''); setError(''); setParams({ tab: String(value) }); }}><Icon size={17} />{String(label)}</button>)}</div>
        {tab === 'chesscom' && <form className="form-stack content" onSubmit={(event) => {
          event.preventDefault(); void run(async (signal) => {
            setMessage('Loading published archives…');
            const game = await findGame(url, user, signal, setMessage, archiveOwner === user.trim().toLowerCase() ? month : '');
            setMessage('Validating game and preparing review…'); await store([game], true);
          });
        }}>
          <h2><Link2 size={20} /> Import a completed game</h2>
          <label>Chess.com game URL<input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://www.chess.com/game/live/…" maxLength={240} required /></label>
          <label>Chess.com username<input value={user} onChange={(event) => { setUser(event.target.value); setRecent([]); setMonth(''); setMonths([]); }} placeholder="Either player’s username" maxLength={32} required /></label>
          <div className="form-actions"><button className="button primary" disabled={busy}><Upload size={16} /> Import game</button>
            <button className="button secondary" type="button" disabled={busy || !user.trim()} onClick={() => searchRecent()}><Search size={16} /> Browse recent games</button></div>
          {months.length > 0 && <label>Archive month<select value={month} onChange={(event) => searchRecent(event.target.value)} disabled={busy}>{months.map((value) => <option key={value}>{value}</option>)}</select></label>}
          {recent.length > 0 && <div className="archive-list">{recent.map((item) => <button type="button" className="archive-row" key={item.url} disabled={busy}
            onClick={() => void run(async () => store([toArchivedGame(item)], true))}><b>{item.white?.username ?? 'White'} vs {item.black?.username ?? 'Black'}</b><span>{new Date(item.end_time * 1000).toISOString().slice(0, 10)}</span><Upload size={15} /></button>)}</div>}
        </form>}
        {tab === 'pgn' && <form className="form-stack content" onSubmit={(event) => {
          event.preventDefault(); void run(async () => store(parseGames(pgn)));
        }}>
          <h2><FileText size={20} /> Read a PGN</h2>
          <label>Upload PGN<input aria-label="Upload PGN" type="file" accept=".pgn,.txt,text/plain,application/x-chess-pgn" onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            void run(async () => { if (file.size > MAX_FILE) throw new Error('PGN files must be under 512 KB.'); setPgn(await file.text()); setMessage('File loaded. Review the PGN below, then open it.'); });
          }} /></label>
          <label>Or paste PGN<textarea rows={10} value={pgn} maxLength={MAX_FILE} placeholder={'[White "White"]\n[Black "Black"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *'} onChange={(event) => setPgn(event.target.value)} required /></label>
          <p className="small muted">Use a completed PGN for external game review. Up to 100 standard games per import.</p>
          <div className="form-actions"><button className="button primary" disabled={busy}><Upload size={16} /> Open PGN</button></div>
        </form>}
        {tab === 'fen' && <form className="form-stack content" onSubmit={(event) => { event.preventDefault(); void run(async () => open(newGame(importFen(fen)))); }}>
          <h2><CalendarDays size={20} /> Set up the board</h2>
          <div className="fen-editor">
            <div><div className="fen-board"><Chessboard options={{ id: 'fen-editor', position: draft, boardOrientation: flipped ? 'black' : 'white', allowDragging: false, onSquareClick: ({ square }) => paint(square), lightSquareStyle: { background: light }, darkSquareStyle: { background: dark } }} /></div>
              <div className="board-actions"><FlipBoardButton onClick={() => setFlipped(!flipped)} /></div></div>
            <div className="form-stack"><div className="piece-brush" aria-label="Piece palette">{pieces.map((piece, index) => <button type="button" title={piece || 'Erase piece'} aria-pressed={brush === piece} className={brush === piece ? 'active' : ''} key={piece || 'erase'} onClick={() => setBrush(piece)}>{symbols[index]}</button>)}</div>
              <label>Side to move<select value={side} onChange={(event) => { setSide(event.target.value); setFen(serialize(draft, event.target.value)); }}><option value="w">White</option><option value="b">Black</option></select></label>
              <button className="button secondary" type="button" onClick={() => { setDraft({}); setFen(serialize({}, side)); }}>Clear board</button>
              <button className="button secondary" type="button" onClick={() => { setDraft(toPosition(DEFAULT_POSITION)); setFen(DEFAULT_POSITION); setSide('w'); }}>Reset to starting position</button>
            </div>
          </div>
          <label>FEN<input value={fen} onChange={(event) => setFen(event.target.value)} maxLength={128} required /></label>
          <div className="form-actions"><button className="button primary" type="submit">Analyze position</button><button className="button secondary" type="button" onClick={() => void run(async () => {
            const value = importFen(fen);
            setDraft(toPosition(value)); setSide(boardAt(value, []).turn()); setMessage('Position loaded in the editor.');
          })}>Apply FEN to editor</button></div>
        </form>}
        {message && <p className="form-message" role="status">{busy && <LoaderCircle className="spin" size={16} />}{message}</p>}
        {error && <p className="form-message error" role="alert">{error}</p>}
      </section>
      <aside className="panel import-aside"><div className="empty-icon"><ShieldCheck size={22} /></div><h2>Completed-game review</h2><p>Published archives contain games that have ended. A recent result may take time to appear. You can export its PGN from Chess.com once it is available.</p><p>Stockfish analysis runs locally in this browser.</p><a href="https://www.chess.com/legal/fair-play" target="_blank" rel="noreferrer">Chess.com Fair Play Policy</a></aside>
    </div>
  </>;
}
