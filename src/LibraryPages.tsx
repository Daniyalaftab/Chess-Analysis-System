import { lazy, Suspense, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Activity, ArrowRight, BarChart3, BookOpen, Check, ChevronRight, Database, Download, FolderClock, Lightbulb, Play, Puzzle as PuzzleIcon, RotateCcw, Save, Search, Settings, Trash2, Upload } from 'lucide-react';
import { boardAt, completed, download, gamePgn, newGame, numberedLine } from './chess';
import type { Game } from './chess';
import { backup, db, removeGame, restore, usePrefs } from './data';
import type { Preferences } from './data';
import { engine } from './engine';
import { identifyOpening, openingMoves, openings } from './openings';
import { average, critical, reviewSignature } from './review';
import type { Puzzle } from './review';
import { BoardSurface, Empty, FlipBoardButton, IconButton, Modal, PageTitle } from './ui';

const AccuracyChart = lazy(() => import('./charts').then((module) => ({ default: module.AccuracyChart })));
type Open = (game: Game) => void;

export function HomePage({ open, example }: { open: Open; example: () => Game }) {
  const games = useLiveQuery(() => db.games.orderBy('date').reverse().limit(4).toArray(), [], []);
  return <>
    <PageTitle section="Workspace" title="Home" subtitle="Practice, analyze, and review chess on your device." />
    <section className="panel home-feature"><div>
      <div className="accent micro">CHESSVISION AI</div><h2>Your chess analysis studio</h2>
      <p>Explore a position with Stockfish, review a game move by move, or practice an opening.</p>
      <div className="form-actions"><button className="button primary" onClick={() => open(newGame())}>Start analyzing <ArrowRight size={16} /></button>
        <button className="button secondary" onClick={() => open(example())}>Explore the Italian Game</button></div>
    </div><img src="/favicon.svg" alt="" width={108} height={108} /></section>
    <div className="feature-grid">{[
      { to: '/import', name: 'Import Game', icon: Upload, copy: 'Browse completed Chess.com games or load a PGN.' },
      { to: '/play', name: 'Play Against AI', icon: Play, copy: 'Play Stockfish with adjustable strength and clocks.' },
      { to: '/openings', name: 'Opening Explorer', icon: BookOpen, copy: 'Learn and practice 12 opening families.' },
      { to: '/puzzles', name: 'Training Puzzles', icon: PuzzleIcon, copy: 'Solve positions drawn from your reviews.' },
    ].map(({ to, name, icon: Icon, copy }) => <Link to={to} key={to} className="panel feature"><Icon size={22} /><h3>{name}</h3><p>{copy}</p><ChevronRight size={16} /></Link>)}</div>
    <section className="panel listing"><div className="section-label"><h3><FolderClock size={18} /> Recent local games</h3><Link className="text-button" to="/history">Game history <ArrowRight size={14} /></Link></div>
      {games.length ? games.map((game) => <GameRow key={game.id} game={game} open={open} />) : <Empty icon={FolderClock} title="No saved games yet"><p>Imported and saved games will appear here.</p></Empty>}
    </section>
  </>;
}

function GameRow({ game, open, actions }: { game: Game; open: Open; actions?: ReactNode }) {
  return <div className="game-row">
    <button className="game-entry" type="button" onClick={() => open(game)}>
      <span><b>{game.white} <span className="muted">vs</span> {game.black}</b><small>{identifyOpening(game.initial, game.moves)?.name ?? 'Standard chess'} · {game.date || 'Undated'}</small></span><span className="pill">{game.result}</span>
    </button>{actions}
  </div>;
}

export function HistoryPage({ open }: { open: Open }) {
  const games = useLiveQuery(() => db.games.orderBy('date').reverse().toArray(), [], []);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState('all');
  const [date, setDate] = useState('');
  const [deleting, setDeleting] = useState<Game>();
  const [error, setError] = useState('');
  const filtered = games.filter((game) => (result === 'all' || game.result === result) && (!date || game.date.startsWith(date.toString())) &&
    [game.white, game.black, identifyOpening(game.initial, game.moves)?.name ?? '', game.date].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <PageTitle section="Library" title="Game History" subtitle="Search and reopen games saved in this browser." actions={<Link className="button primary" to="/import"><Upload size={16} /> Import Game</Link>} />
    <section className="panel listing">
      <div className="filter-row"><label className="search-field"><Search size={17} /><input aria-label="Search players or openings" placeholder="Search players or openings" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <select aria-label="Filter result" value={result} onChange={(event) => setResult(event.target.value)}>{['all','1-0','0-1','1/2-1/2','*'].map((item) => <option value={item} key={item}>{item === 'all' ? 'All results' : item === '*' ? 'Unfinished' : item}</option>)}</select>
        <input type="month" aria-label="Filter game month" value={date} onChange={(event) => setDate(event.target.value)} />
        <button className="button secondary" disabled={!filtered.length} onClick={() => download('chessvision-history.pgn', filtered.map((game) => game.pgn || gamePgn(game)).join('\n\n'))}><Download size={16} /> Export results</button>
      </div>
      {filtered.length ? filtered.map((game) => <GameRow key={game.id} game={game} open={open} actions={<>
        <IconButton icon={Download} label={'Export game ' + game.white + ' vs ' + game.black} onClick={() => download('chessvision.pgn', game.pgn || gamePgn(game))} />
        <IconButton icon={Trash2} label={'Delete game ' + game.white + ' vs ' + game.black} onClick={() => setDeleting(game)} />
      </>} />) : <Empty icon={FolderClock} title={games.length ? 'No matching games' : 'No games saved'}><p>{games.length ? 'Try a different player, month or result.' : 'Import a PGN or save a position from the analysis board.'}</p></Empty>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
    {deleting && <Modal title="Delete local game?" close={() => setDeleting(undefined)}><p className="muted">This removes the game, review, variations, and puzzles linked to it on this device.</p><div className="modal-actions"><button className="button secondary" onClick={() => setDeleting(undefined)}>Cancel</button><button className="button danger" onClick={() => void removeGame(deleting.id).then(() => setDeleting(undefined)).catch(() => { setError('The game could not be deleted.'); setDeleting(undefined); })}>Delete game</button></div></Modal>}
  </>;
}

export function OpeningsPage({ open }: { open: Open }) {
  const [flipped, setFlipped] = useState(false);
  const [query, setQuery] = useState('');
  const [choice, setChoice] = useState(openings[0]);
  const [alternate, setAlternate] = useState(false);
  const [cursor, setCursor] = useState(choice.moves.length);
  const sequence = useMemo(() => openingMoves(choice.entry + ' ' + (alternate ? choice.alternate : choice.main)), [choice, alternate]);
  const game = newGame();
  const chess = boardAt(game.initial, sequence, cursor);
  const filtered = openings.filter((opening) => (opening.name + ' ' + opening.eco).toLowerCase().includes(query.toLowerCase().trim()));
  return <>
    <PageTitle section="Training" title="Opening Explorer" subtitle="Learn the ideas and first moves behind 12 opening families." />
    <div className="study-layout">
      <section className="panel study-board"><BoardSurface chess={chess} orientation={flipped ? 'black' : 'white'} onMove={() => false} canMove={false} />
        <div className="board-actions"><button className="button compact" disabled={cursor === 0} onClick={() => setCursor(cursor - 1)}>Previous</button><button className="button compact" disabled={cursor === sequence.length} onClick={() => setCursor(cursor + 1)}>Next move</button>
          <button className="button primary compact" onClick={() => open({ ...game, moves: sequence.slice(0, cursor) })}><Play size={14} /> Practice position</button><FlipBoardButton onClick={() => setFlipped(!flipped)} /></div>
      </section>
      <section className="panel listing opening-list">
        <label className="search-field"><Search size={17} /><input aria-label="Find opening" placeholder="Find an opening or ECO code" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <div className="opening-detail"><span className="pill active">{choice.eco}</span><h2>{choice.name}</h2><p>{choice.objective}</p>
          <div className="topic-list"><button className={'pill ' + (!alternate ? 'active' : '')} onClick={() => { setAlternate(false); setCursor(choice.moves.length); }}>Main line</button>
            <button className={'pill ' + (alternate ? 'active' : '')} onClick={() => { setAlternate(true); setCursor(choice.moves.length); }}>Alternative</button></div>
          <p className="mono">{numberedLine(game.initial, sequence)}</p>
        </div>
        {filtered.map((opening) => <button key={opening.eco} className={'opening-choice ' + (choice.eco === opening.eco ? 'active' : '')} onClick={() => { setChoice(opening); setAlternate(false); setCursor(opening.moves.length); }}>
          <span>{opening.eco}</span><b>{opening.name}</b><ChevronRight size={15} /></button>)}
        {!filtered.length && <p className="muted small">No matching opening.</p>}
      </section>
    </div>
  </>;
}

const starter: Puzzle = { id: 'starter:1', gameId: 'starter', label: 'Mate in one', fen: '6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1', line: ['e1e8'], saved: false };
export function PuzzlesPage({ open }: { open: Open }) {
  const [flipped, setFlipped] = useState(false);
  const stored = useLiveQuery(() => db.puzzles.toArray(), [], []);
  const attempts = useLiveQuery(() => db.attempts.toArray(), [], []);
  const [selected, setSelected] = useState(starter.id);
  const [savedOnly, setSavedOnly] = useState(false);
  const [answer, setAnswer] = useState('');
  const [cursor, setCursor] = useState(0);
  const [hint, setHint] = useState(false);
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState('');
  const puzzles = stored.some((item) => item.id === starter.id) ? stored : [starter, ...stored];
  const puzzle = puzzles.find((item) => item.id === selected) ?? starter;
  const initial = puzzle.initial ?? puzzle.fen;
  const history = puzzle.history ?? [];
  const trial = answer && !show ? [answer] : puzzle.line.slice(0, cursor);
  const chess = boardAt(initial, [...history, ...trial]);
  const turn = boardAt(initial, history).turn();
  const reset = () => { setAnswer(''); setCursor(0); setHint(false); setShow(false); setMessage(''); };
  const saveAttempt = async (success: boolean) => {
    await db.transaction('rw', db.puzzles, db.attempts, async () => {
      if (!await db.puzzles.get(puzzle.id)) await db.puzzles.put(puzzle);
      await db.attempts.add({ puzzleId: puzzle.id, success, date: Date.now() });
    });
  };
  return <>
    <PageTitle section="Training" title="Training Puzzles" subtitle="Challenge yourself with positions from your reviewed games." />
    <div className="study-layout">
      <section className="panel study-board">
        <div className="section-label"><h3><PuzzleIcon size={18} /> {puzzle.label}</h3><span className="muted small">{turn === 'w' ? 'White' : 'Black'} to move</span></div>
        <BoardSurface chess={chess} orientation={(turn === 'b') !== flipped ? 'black' : 'white'} canMove={!show && !answer} arrows={hint && !answer && !show ? [{ startSquare: puzzle.line[0].slice(0, 2), endSquare: puzzle.line[0].slice(2, 4), color: '#50d7a6' }] : []} onMove={(move) => {
          const position = boardAt(initial, history);
          position.move(move);
          const success = move === puzzle.line[0] || position.isCheckmate();
          void saveAttempt(success).catch(() => undefined);
          setMessage(success ? 'Correct. Explore the continuation or try another puzzle.' : 'That was not the selected engine move. Try again or ask for a hint.');
          if (success) setAnswer(move);
          return success;
        }} />
        <div className="board-actions"><button className="button compact" onClick={() => setHint(true)} disabled={hint || show || Boolean(answer)}><Lightbulb size={15} /> Hint</button>
          <button className="button compact" disabled={show} onClick={() => { setShow(true); setCursor(1); setMessage(numberedLine(puzzle.fen, puzzle.line)); }}>Show solution</button>
          <button className="button compact" onClick={reset}><RotateCcw size={15} /> Retry</button>
          <button className="button compact" onClick={() => void db.puzzles.put({ ...puzzle, saved: !puzzle.saved }).catch(() => setMessage('Could not update saved puzzles.'))}><Save size={15} /> {puzzle.saved ? 'Unsave' : 'Save puzzle'}</button><FlipBoardButton onClick={() => setFlipped(!flipped)} /></div>
        {show && <div className="board-actions"><button className="button compact" disabled={cursor <= 0} onClick={() => setCursor(cursor - 1)}>Previous</button><button className="button compact" disabled={cursor >= puzzle.line.length} onClick={() => setCursor(cursor + 1)}>Next move</button>
          <button className="button compact" onClick={() => open({ ...newGame(initial), moves: [...history, ...puzzle.line] })}>Analyze line</button></div>}
        {message && <p role="status" className="workspace-notice">{message}</p>}
      </section>
      <section className="panel listing"><div className="section-label"><h3><TargetIcon /> Puzzle library</h3><button className={'pill ' + (savedOnly ? 'active' : '')} aria-pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)}>Saved only</button></div>
        <p className="muted small">{attempts.filter((attempt) => attempt.success).length} correct · {attempts.length} {attempts.length === 1 ? 'attempt' : 'attempts'}</p>
        {puzzles.filter((item) => !savedOnly || item.saved).map((item) => <button className={'opening-choice ' + (item.id === puzzle.id ? 'active' : '')} key={item.id} onClick={() => { setSelected(item.id); reset(); }}>
          <PuzzleIcon size={15} /><b>{item.label}</b>{attempts.some((attempt) => attempt.puzzleId === item.id && attempt.success) ? <Check size={15} /> : <ChevronRight size={15} />}</button>)}
        <p className="muted small">Game reviews add puzzles at critical moments. The stored continuation is the solution for engine-generated puzzles.</p>
      </section>
    </div>
  </>;
}
const TargetIcon = () => <Activity size={17} />;

export function StatisticsPage() {
  const games = useLiveQuery(() => db.games.toArray(), [], []);
  const reviews = useLiveQuery(() => db.reviews.filter((review) => review.finished).toArray(), [], []);
  const attempts = useLiveQuery(() => db.attempts.toArray(), [], []);
  const [player, setPlayer] = useState('');
  const [color, setColor] = useState('all');
  const [month, setMonth] = useState('');
  const players = [...new Set(games.flatMap((game) => [game.white, game.black]))].sort();
  const gamesForPlayer = games.filter((game) => (!player || game.white === player || game.black === player) && (!month || game.date.startsWith(month)))
    .map((game) => ({ game, side: player ? game.white === player ? 'w' : 'b' : game.playerColor }))
    .filter((entry) => color === 'all' || entry.side === color);
  const known = gamesForPlayer.filter(({ game, side }) => side && completed(game.result));
  const wins = known.filter(({ game, side }) => game.result === (side === 'w' ? '1-0' : '0-1')).length;
  const draws = known.filter(({ game }) => game.result === '1/2-1/2').length;
  const losses = known.length - wins - draws;
  const records = gamesForPlayer.map(({ game, side }) => {
    const stored = reviews.find((review) => review.gameId === game.id && review.signature === reviewSignature(game, review.signature.includes('|mobile|')));
    return { game, findings: (stored?.findings ?? []).filter((finding) => (!side || finding.side === side) && finding.label !== 'Book') };
  });
  const findings = records.flatMap((record) => record.findings);
  const trend = records.sort((a, b) => a.game.date.localeCompare(b.game.date)).flatMap(({ game, findings: items }) => {
    const accuracy = average(items.map((item) => item.accuracy));
    return accuracy === null ? [] : [{ date: game.date || 'Undated', accuracy }];
  });
  const openingCounts = new Map<string, number>();
  for (const { game } of gamesForPlayer) {
    const name = identifyOpening(game.initial, game.moves)?.name;
    if (name) openingCounts.set(name, (openingCounts.get(name) ?? 0) + 1);
  }
  const centipawn = average(findings.flatMap((finding) => finding.loss === null ? [] : [finding.loss]));
  return <>
    <PageTitle section="Library" title="Player Statistics" subtitle="Track results, accuracy, and training progress from locally saved games." />
    {!games.length && !attempts.length ? <section className="panel"><Empty icon={BarChart3} title="Your statistics start with a game"><p>Import or save a game, then run Match Insights to build an accuracy history.</p><Link className="button primary" to="/import">Import a game <ArrowRight size={16} /></Link></Empty></section> : <>
      <div className="filter-row stats-filters"><select aria-label="Statistics player" value={player} onChange={(event) => setPlayer(event.target.value)}><option value="">All games</option>{players.map((name) => <option key={name}>{name}</option>)}</select>
        <select aria-label="Statistics color" value={color} onChange={(event) => setColor(event.target.value)}><option value="all">All colors</option><option value="w">White</option><option value="b">Black</option></select><input type="month" value={month} aria-label="Statistics month" onChange={(event) => setMonth(event.target.value)} /></div>
      <div className="stats-grid">{[
        ['Games', gamesForPlayer.length], ['Wins / losses / draws', known.length ? `${wins} / ${losses} / ${draws}` : '—'],
        ['Win rate', known.length ? `${(100 * wins / known.length).toFixed(1)}%` : '—'], ['Avg. centipawn loss', centipawn?.toFixed(1) ?? '—'],
      ].map(([label, value]) => <div className="panel stat" key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
      <div className="stats-body"><section className="panel listing"><div className="section-label"><h3><Activity size={17} /> Estimated accuracy over time</h3></div>
        {trend.length ? <Suspense fallback={<p className="muted small">Loading chart…</p>}><AccuracyChart data={trend} /></Suspense> : <Empty icon={Activity} title="No completed reviews in this view"><p>Run Match Insights on a matching saved game.</p></Empty>}
        <div className="classification-grid">{['Opening', 'Middlegame', 'Endgame', 'White', 'Black'].map((topic) => {
          const items = findings.filter((finding) => topic === 'White' ? finding.side === 'w' : topic === 'Black' ? finding.side === 'b' : finding.phase === topic);
          const accuracy = average(items.map((item) => item.accuracy));
          return <div key={topic}><span>{topic}</span><b>{accuracy === null ? '—' : accuracy.toFixed(1) + '%'}</b></div>;
        })}</div></section>
        <section className="panel listing"><div className="section-label"><h3><BookOpen size={17} /> Training patterns</h3></div>
          <div className="classification-grid">{[...openingCounts].sort((a,b) => b[1]-a[1]).slice(0, 5).map(([name, count]) => <div key={name}><span>{name}</span><b>{count}</b></div>)}
            <div><span>Inaccuracies</span><b>{findings.filter((finding) => finding.label === 'Inaccuracy').length}</b></div>
            <div><span>Mistakes</span><b>{findings.filter((finding) => finding.label === 'Mistake').length}</b></div>
            <div><span>Blunders</span><b>{findings.filter((finding) => finding.label === 'Blunder').length}</b></div>
            <div><span>Missed opportunities</span><b>{findings.filter((finding) => finding.label === 'Missed opportunity').length}</b></div>
            {[...new Set(findings.filter((finding) => critical(finding.label)).flatMap((finding) => finding.tactic ? [finding.tactic] : []))].map((tactic) => <div key={tactic}><span>{tactic}</span><b>{findings.filter((finding) => critical(finding.label) && finding.tactic === tactic).length}</b></div>)}
            <div><span>Puzzles solved · all games</span><b>{new Set(attempts.filter((attempt) => attempt.success).map((attempt) => attempt.puzzleId)).size}</b></div>
          </div></section></div>
      {!player && <p className="muted small">Choose a player for their imported-game win rate. Training games use your selected color.</p>}
    </>}
  </>;
}

export function SettingsPage() {
  const prefs = usePrefs();
  const [status, setStatus] = useState('');
  const [confirm, setConfirm] = useState<'analysis' | 'history' | 'settings'>();
  const change = <K extends keyof Preferences,>(key: K, value: Preferences[K]) => prefs.set({ [key]: value });
  const toggle = (key: keyof Preferences, label: string) => <label className="setting-row" key={key}><span>{label}</span><input className="switch" type="checkbox" checked={Boolean(prefs[key])} onChange={(event) => change(key, event.target.checked)} /></label>;
  const select = (key: keyof Preferences, label: string, options: [string | number, string][]) => <label className="setting-row"><span>{label}</span><select value={String(prefs[key])} onChange={(event) => change(key, typeof prefs[key] === 'number' ? Number(event.target.value) : event.target.value)}>{options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label>;
  const action = (promise: Promise<unknown>, success: string) => void promise.then(() => setStatus(success)).catch((error: Error) => setStatus(error.message));
  return <>
    <PageTitle section="Library" title="Settings" subtitle="Customize your board, engine, and local data." />
    <div className="settings-grid">
      <section className="panel listing"><div className="section-label"><h3><Settings size={17} /> Appearance</h3></div>
        {select('theme', 'Color mode', [['dark', 'Dark'], ['light', 'Light']])}
        {select('board', 'Board theme', [['emerald','Emerald'],['dusk','Dusk'],['walnut','Walnut']])}
        {select('animate', 'Move animation', [[0, 'Off'],[100,'Fast'],[180,'Standard'],[300,'Slow']])}
        {toggle('coordinates', 'Board coordinates')}{toggle('reduced', 'Reduce motion')}{toggle('sound', 'Move sound')}
        {toggle('collapsed', 'Collapse sidebar')}
      </section>
      <section className="panel listing"><div className="section-label"><h3><Activity size={17} /> Stockfish engine</h3><button className="text-button" onClick={() => { engine.restart(); setStatus('Stockfish will restart on the next search.'); }}>Restart engine</button></div>
        {select('depth', 'Target depth', [[10,'10 · Quick'],[15,'15 · Standard'],[18,'18 · Detailed'],[22,'22 · Deep'],[26,'26 · Advanced']])}
        {select('ms', 'Time limit', [[500,'0.5 seconds'],[1250,'1.25 seconds'],[3000,'3 seconds'],[6000,'6 seconds'],[15000,'15 seconds']])}
        {select('hash', 'Hash memory', [[8,'8 MB'],[16,'16 MB'],[32,'32 MB'],[64,'64 MB']])}
        {select('skill', 'Analysis skill', [[0,'0 · Easiest'],[5,'5'],[10,'10'],[16,'16'],[20,'20 · Maximum']])}
        {toggle('auto', 'Automatic analysis')}{toggle('arrows', 'Best-move arrow')}{toggle('tactical', 'Mate threat indicator')}
        {toggle('evalBar', 'Evaluation bar')}{toggle('mobile', 'Reduced engine workload')}
      </section>
      <section className="panel listing data-panel"><div className="section-label"><h3><Database size={17} /> Local data</h3></div>
        <p className="muted">Games, saved variations and training progress live in this browser. Export a backup to keep a copy.</p>
        <div className="form-actions">
          <button className="button secondary" onClick={() => action(backup().then((data) => download('chessvision-backup.json', JSON.stringify(data, null, 2), 'application/json')), 'Backup exported.')}><Download size={16} /> Export backup</button>
          <label className="button secondary file-button"><Upload size={16} /> Restore backup<input type="file" aria-label="Restore backup" accept=".json,application/json" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            if (file.size > 8 * 1024 * 1024) { setStatus('Backup files must be under 8 MB.'); return; }
            action(file.text().then((text) => restore(JSON.parse(text))), 'Backup restored.');
          }} /></label>
          <button className="button secondary" onClick={() => setConfirm('analysis')}>Clear analysis cache</button>
          <button className="button secondary" onClick={() => setConfirm('history')}>Clear game history</button>
          <button className="button secondary" onClick={() => setConfirm('settings')}>Reset settings</button>
        </div>
        {status && <p className="workspace-notice" role="status">{status}</p>}
      </section>
    </div>
    {confirm && <Modal title={confirm === 'history' ? 'Clear local game history?' : confirm === 'analysis' ? 'Clear cached reviews?' : 'Reset preferences?'} close={() => setConfirm(undefined)}>
      <p className="muted">{confirm === 'history' ? 'This also removes saved variations, cached reviews, puzzles and attempts.' : confirm === 'analysis' ? 'Reviews will need to be calculated again.' : 'Appearance and engine settings return to their defaults.'}</p>
      <div className="modal-actions"><button className="button secondary" onClick={() => setConfirm(undefined)}>Cancel</button><button className="button danger" onClick={() => {
        if (confirm === 'analysis') { engine.restart(); action(db.transaction('rw', db.reviews, db.positions, async () => {
          await db.reviews.clear(); await db.positions.clear();
        }), 'Analysis cache cleared.'); }
        if (confirm === 'history') action(db.transaction('rw', [db.games, db.reviews, db.branches, db.puzzles, db.attempts, db.positions], async () => {
          await db.games.clear(); await db.reviews.clear(); await db.branches.clear(); await db.puzzles.clear(); await db.attempts.clear(); await db.positions.clear();
        }), 'Local game history cleared.');
        if (confirm === 'settings') { prefs.reset(); setStatus('Settings reset.'); }
        setConfirm(undefined);
      }}>Confirm</button></div>
    </Modal>}
  </>;
}

