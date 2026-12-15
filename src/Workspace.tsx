import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { motion } from 'framer-motion';
import { ArrowDownUp, ArrowLeft, ArrowRight, BookOpen, Check, ChevronFirst, ChevronLast, ClipboardCopy, Download, Flag, FolderDown, GitBranch, List, Maximize, PanelRightClose, PanelRightOpen, Pause, Play, Plus, Redo2, RotateCcw, Share2, Undo2, Upload, X } from 'lucide-react';
import { boardAt, clean, completed, download, gamePgn, newGame, status, terminalResult } from './chess';
import type { Branch, Game } from './chess';
import { engine, formatScore } from './engine';
import type { EngineLine, Evaluation, Search } from './engine';
import { db, usePrefs } from './data';
import { analyzeGame, puzzlesFromReview, reviewSignature } from './review';
import type { Review } from './review';
import { identifyOpening } from './openings';
import { shareGame } from './imports';
import AnalysisPanel from './AnalysisPanel';
import type { EngineStatus, Tab } from './AnalysisPanel';
import { BoardSurface, EvalBar, IconButton, Modal, PageTitle, PlayerStrip } from './ui';

type Mode = 'analysis' | 'practice' | 'play' | 'insights';
const headings = {
  analysis: ['Workspace', 'Analysis Board', 'Explore positions, compare continuations, and understand every move.'],
  practice: ['Workspace', 'Live Practice', 'Play both sides and explore engine continuations as you move.'],
  play: ['Training', 'Play Against AI', 'Set your pace and play a training game against Stockfish.'],
  insights: ['Workspace', 'Match Insights', 'Find turning points and turn missed opportunities into practice.'],
};
const levels = [
  { name: 'Beginner', skill: 0, depth: 4, ms: 120 }, { name: 'Intermediate', skill: 5, depth: 7, ms: 250 },
  { name: 'Advanced', skill: 10, depth: 11, ms: 500 }, { name: 'Expert', skill: 16, depth: 15, ms: 850 },
  { name: 'Maximum strength', skill: 20, depth: 22, ms: 1500 },
];
const clockText = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

type AI = { color: 'w' | 'b'; level: number; minutes: number; clocks: { w: number; b: number }; started: number; ended?: string };
export default function Workspace({ game, setGame, mode, autoReview, dismissAutoReview }: {
  game: Game; setGame: (game: Game) => void; mode: Mode; autoReview: boolean; dismissAutoReview: () => void;
}) {
  const prefs = usePrefs();
  const [cursor, setCursor] = useState(game.moves.length);
  const [branch, setBranch] = useState<Branch>();
  const [redo, setRedo] = useState<string[]>([]);
  const [flipped, setFlipped] = useState(false);
  const [replaying, setReplaying] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [tab, setTab] = useState<Tab>(mode === 'insights' ? 'Insights' : 'Engine');
  const [notice, setNotice] = useState('');
  const [latest, setLatest] = useState<{ key: string; result: Evaluation }>();
  const [searchState, setSearchState] = useState<{ key: string; state: EngineStatus; issue?: string }>();
  const [search, setSearch] = useState<{ key: string; id: number }>();
  const [review, setReview] = useState<Review>();
  const [reviewState, setReviewState] = useState('');
  const [running, setRunning] = useState(false);
  const [menu, setMenu] = useState<'new' | 'export' | 'variation' | 'compare'>();
  const [comparison, setComparison] = useState<{ ply: number; main: Evaluation; alternative: Evaluation }>();
  const [comparisonError, setComparisonError] = useState('');
  const [name, setName] = useState('');
  const [setupColor, setSetupColor] = useState('w');
  const [setupTime, setSetupTime] = useState(5);
  const [setupLevel, setSetupLevel] = useState(1);
  const [ai, setAI] = useState<AI>();
  const [hint, setHint] = useState(false);
  const [tick, setTick] = useState(() => Date.now());
  const [aiError, setAiError] = useState('');
  const [aiRetry, setAiRetry] = useState(0);
  const boardRef = useRef<HTMLDivElement>(null);
  const reviewAbort = useRef<AbortController | null>(null);
  const discardReview = useRef(false);
  const saved = useLiveQuery(() => db.branches.where('gameId').equals(game.id).toArray(), [game.id], []);
  const storedReview = useLiveQuery(() => db.reviews.get(game.id), [game.id]);
  const candidateReview = review ?? storedReview;
  const result = candidateReview && candidateReview.signature === reviewSignature(game, candidateReview.signature.includes('|mobile|')) ? candidateReview : undefined;
  const moves = branch?.moves ?? game.moves;
  const chess = useMemo(() => boardAt(game.initial, moves, cursor), [game.initial, moves, cursor]);
  const fen = chess.fen();
  const mobile = prefs.mobile || window.matchMedia('(max-width: 640px)').matches;
  const opening = identifyOpening(game.initial, moves.slice(0, cursor));
  const activeAI = mode === 'play' && Boolean(ai) && !ai?.ended && !chess.isGameOver();
  const computerTurn = activeAI && ai?.color !== chess.turn() && cursor === moves.length;
  const request = useMemo(() => ({
    initial: game.initial, moves: moves.slice(0, cursor), depth: mobile ? Math.min(15, prefs.depth) : prefs.depth,
    count: 1, ms: mobile ? Math.min(800, prefs.ms) : prefs.ms,
    hash: mobile ? Math.min(16, prefs.hash) : prefs.hash, skill: prefs.skill,
  }), [game.initial, moves, cursor, mobile, prefs.depth, prefs.ms, prefs.hash, prefs.skill]);
  const searchKey = JSON.stringify(request);
  const allowedSearch = !activeAI || (hint && !computerTurn);
  const manualSearch = search?.key === searchKey ? search.id : 0;
  const live = allowedSearch && latest?.key === searchKey ? latest.result : undefined;
  const evaluation = live ?? (allowedSearch && !branch ? result?.positions[cursor] : undefined);
  const state = allowedSearch && searchState?.key === searchKey ? searchState.state : 'idle';
  const line = evaluation?.lines[0];
  const choose = (position: number) => { setCursor(Math.max(0, Math.min(moves.length, position))); setReplaying(false); setHint(false); };
  const chooseMain = (position: number) => { setBranch(undefined); setCursor(Math.max(0, Math.min(game.moves.length, position))); setReplaying(false); setHint(false); };
  const clock = (side: 'w' | 'b') => {
    if (!ai) return mode === 'play' ? undefined : game.clocks?.slice(0, cursor).filter((value, index) => (index % 2 === 0) === (side === game.initial.split(' ')[1]) && value).at(-1) ?? undefined;
    if (!ai.minutes) return undefined;
    return clockText(ai.clocks[side] - (activeAI && chess.turn() === side ? Math.max(0, tick - ai.started) : 0));
  };

  useEffect(() => {
    if (!allowedSearch || (!prefs.auto && !manualSearch && !hint) || (running && !manualSearch)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearchState({ key: searchKey, state: 'loading' });
      engine.position(request, controller.signal, (value) => {
        setLatest({ key: searchKey, result: value });
        setSearchState({ key: searchKey, state: 'searching' });
      }, Boolean(manualSearch)).then((value) => {
        setLatest({ key: searchKey, result: value });
        setSearchState({ key: searchKey, state: 'ready' });
      }).catch((error: Error) => {
        if (!controller.signal.aborted) setSearchState({ key: searchKey, state: 'error', issue: error.message });
      });
    }, 150);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [allowedSearch, hint, manualSearch, prefs.auto, request, searchKey, running]);

  useEffect(() => {
    if (!replaying || cursor >= moves.length) return;
    const timer = setTimeout(() => {
      setCursor(cursor + 1);
      if (cursor + 1 >= moves.length) setReplaying(false);
    }, 700);
    return () => clearTimeout(timer);
  }, [cursor, moves.length, replaying]);

  useEffect(() => {
    if (menu !== 'compare' || !branch) return;
    const controller = new AbortController();
    const ply = Math.min(cursor, game.moves.length);
    const [main, alternative] = [game.moves.slice(0, ply), request.moves];
    void Promise.all([
      engine.position({ ...request, moves: main }, controller.signal),
      engine.position({ ...request, moves: alternative }, controller.signal),
    ]).then(([main, alternative]) => {
      if (!controller.signal.aborted) setComparison({ ply, main, alternative });
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setComparisonError(error.message);
    });
    return () => controller.abort();
  }, [menu, branch, cursor, game.moves, request]);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (event.target instanceof HTMLElement && /INPUT|SELECT|TEXTAREA|BUTTON/.test(event.target.tagName)) || document.querySelector('dialog[open]')) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        if (activeAI) return;
        event.preventDefault(); setReplaying(false);
        setCursor((index) => Math.min(moves.length, Math.max(0, index + (event.key === 'ArrowRight' ? 1 : -1))));
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [moves.length, activeAI]);

  useEffect(() => {
    if (!activeAI || !ai?.minutes) return;
    const timer = setInterval(() => setTick(Date.now()), 150);
    return () => clearInterval(timer);
  }, [activeAI, ai?.minutes]);

  function finishAI(winner: 'w' | 'b' | null, reason: string) {
    if (!ai) return;
    const result = winner === 'w' ? '1-0' : winner === 'b' ? '0-1' : '1/2-1/2';
    const spent = Math.max(0, Date.now() - ai.started);
    setAI({ ...ai, ended: reason, clocks: { ...ai.clocks, [chess.turn()]: Math.max(0, ai.clocks[chess.turn()] - spent) } });
    const next = { ...game, result, termination: reason };
    const record = { ...next, pgn: gamePgn(next) };
    setGame(record);
    void db.games.put(record).then(() => setNotice('Game saved to local history.')).catch(() => setNotice('The game could not be saved.'));
  }

  useEffect(() => {
    if (!activeAI || !ai?.minutes || tick - ai.started < ai.clocks[chess.turn()]) return;
    const opponent = chess.turn() === 'w' ? 'b' : 'w';
    const canMate = chess.board().flat().some((piece) => piece && piece.color === opponent && piece.type !== 'k');
    finishAI(canMate ? opponent : null, canMate ? 'Time expired' : 'Draw on time against a bare king');
    // Clock expiration is evaluated against the current render's game and position.
  }, [activeAI, ai, chess, tick]);

  function playSound() {
    if (!prefs.sound || !window.AudioContext) return;
    const audio = new AudioContext();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.setValueAtTime(420, audio.currentTime);
    gain.gain.setValueAtTime(.07, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .065);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(); oscillator.stop(audio.currentTime + .07);
    oscillator.onended = () => { void audio.close(); };
  }

  function apply(move: string, computer = false) {
    if (chess.isGameOver() || (mode === 'play' && (!activeAI || computerTurn !== computer))) return false;
    if (ai?.minutes && activeAI && Date.now() - ai.started >= ai.clocks[chess.turn()]) return false;
    const trial = boardAt(game.initial, moves, cursor);
    try { trial.move(move); } catch { return false; }
    const next = [...moves.slice(0, cursor), move];
    const local = (game.source === 'local' && !completed(game.result)) || activeAI;
    if (branch || !local || cursor < moves.length) {
      setBranch({ id: crypto.randomUUID(), gameId: game.id, name: `Variation from ply ${cursor}`, moves: next, fork: cursor, parent: branch?.id });
    } else {
      reviewAbort.current?.abort();
      const nextGame = { ...game, pgn: '', moves: next, result: terminalResult(trial), clocks: ai?.minutes ? [...(game.clocks ?? []), clock(chess.turn()) ?? null] : game.clocks };
      if (activeAI && completed(nextGame.result)) {
        nextGame.termination = status(trial);
        nextGame.pgn = gamePgn(nextGame);
        void db.games.put(nextGame).then(() => setNotice('Game saved to local history.')).catch(() => setNotice('The game could not be saved.'));
      }
      setGame(nextGame);
      setReview(undefined);
    }
    if (activeAI && ai) {
      const now = Date.now();
      setAI({ ...ai, started: now, clocks: { ...ai.clocks, [chess.turn()]: Math.max(0, ai.clocks[chess.turn()] - (now - ai.started)) } });
      setTick(now);
    }
    setRedo([]); setCursor(next.length); setHint(false); setReplaying(false); playSound();
    return true;
  }

  useEffect(() => {
    if (!computerTurn || !ai) return;
    const controller = new AbortController();
    const level = levels[ai.level];
    const settings: Search = { ...request, count: 1, depth: level.depth, ms: level.ms, skill: level.skill };
    engine.analyze(settings, controller.signal, undefined, true).then((value) => {
      if (!controller.signal.aborted && value.best) apply(value.best, true);
    }).catch((error: Error) => { if (!controller.signal.aborted) setAiError(error.message); });
    return () => controller.abort();
    // apply closes over the current board and clock at the start of this turn.
  }, [computerTurn, ai, request, aiRetry]);

  function beginReview() {
    if (!game.moves.length || reviewAbort.current || (result?.finished && result.signature === reviewSignature(game, mobile))) return;
    const controller = new AbortController();
    discardReview.current = false;
    reviewAbort.current = controller;
    setRunning(true);
    setReviewState('Validating moves and initializing Stockfish…');
    void (async () => {
      try {
        await db.games.put({ ...game, pgn: game.pgn || gamePgn(game) });
        const prior = result ?? await db.reviews.get(game.id);
        await analyzeGame(game, mobile, prior, controller.signal, async (next) => {
          setReview(next);
          setReviewState(next.finished ? 'Review complete' : `Analyzed ${next.positions.length} of ${game.moves.length + 1} positions`);
          await db.reviews.put(next);
          if (next.finished) {
            const puzzles = puzzlesFromReview(game, next);
            const existing = await db.puzzles.bulkGet(puzzles.map((puzzle) => puzzle.id));
            await db.puzzles.bulkPut(puzzles.map((puzzle, index) => ({ ...puzzle, saved: existing[index]?.saved ?? false })));
          }
        });
      } catch (error) { setReviewState(controller.signal.aborted ? 'Paused · progress saved on this device' : error instanceof Error ? error.message : 'Review failed.'); }
      finally {
        if (discardReview.current) {
          try { await db.reviews.delete(game.id); setReview(undefined); setReviewState('Review cancelled'); }
          catch { setReviewState('Review stopped. The saved checkpoint could not be removed.'); }
        }
        reviewAbort.current = null; setRunning(false);
      }
    })();
  }
  useEffect(() => () => reviewAbort.current?.abort(), []);
  useEffect(() => {
    if (autoReview) { setTab('Insights'); beginReview(); dismissAutoReview(); }
    // A one-time request is set exclusively by a completed-game import.
  }, [autoReview]);

  const copy = async (value: string, message: string) => {
    try { await navigator.clipboard.writeText(value); setNotice(message); } catch { setNotice('Clipboard access is unavailable. Use an export instead.'); }
  };
  const save = async () => {
    try { await db.games.put({ ...game, pgn: game.pgn || gamePgn(game) }); setNotice('Game saved to local history.'); }
    catch { setNotice('Could not save the game in this browser.'); }
  };

  function openLine(line: EngineLine) {
    if (activeAI || !line.pv.length) return;
    setBranch({ id: crypto.randomUUID(), gameId: game.id, name: `Engine line ${line.rank} · ${line.san[0]}`, moves: [...moves.slice(0, cursor), ...line.pv], fork: cursor, parent: branch?.id });
    setCursor(cursor + 1);
    setReplaying(false);
  }

  function undo() {
    if (branch || !game.moves.length || (game.source !== 'local' && !activeAI) || (completed(game.result) && !activeAI)) { choose(cursor - 1); return; }
    const amount = activeAI && !computerTurn ? Math.min(2, game.moves.length) : 1;
    const next = game.moves.slice(0, -amount);
    setRedo([...game.moves.slice(-amount), ...redo]);
    setGame({ ...game, moves: next, clocks: game.clocks?.slice(0, next.length), result: '*', pgn: '' }); setCursor(next.length); setReview(undefined);
  }

  function start() {
    if (mode !== 'play') { setGame(newGame()); return; }
    const color = setupColor === 'random' ? (crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? 'w' : 'b') : setupColor as 'w' | 'b';
    const now = Date.now();
    const ms = setupTime * 60000;
    const next: Game = { ...newGame(),
      white: color === 'w' ? 'You' : 'Stockfish', black: color === 'b' ? 'You' : 'Stockfish', source: 'stockfish', playerColor: color, timeControl: setupTime ? String(setupTime * 60) : '-' };
    reviewAbort.current?.abort();
    setGame(next);
    setAI({ color, level: setupLevel, minutes: setupTime, clocks: { w: ms, b: ms }, started: now });
    setTick(now); setCursor(0); setFlipped(color === 'b'); setMenu(undefined); setAiError(''); setNotice(''); setReview(undefined); setBranch(undefined); setRedo([]);
  }

  const showArrows = allowedSearch && prefs.arrows && !replaying;
  const bestMove = line?.pv[0];
  const arrows = showArrows && line && bestMove ? [{
    startSquare: bestMove.slice(0, 2), endSquare: bestMove.slice(2, 4),
    color: prefs.tactical && 'mate' in line.score ? '#ef6960b8' : '#25bb87bb',
  }] : [];
  const [section, title, subtitle] = headings[mode];
  const fullScreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    if (boardRef.current?.requestFullscreen) void boardRef.current.requestFullscreen().catch(() => setNotice('Full screen is unavailable in this browser.'));
    else setNotice('Full screen is unavailable in this browser.');
  };
  const top = flipped ? 'w' : 'b';
  const bottom = flipped ? 'b' : 'w';

  return <>
    <PageTitle section={section} title={title} subtitle={subtitle} actions={<>
      <Link className="button secondary" to="/import"><Upload size={16} /> Import Game</Link>
      <button className="button primary" onClick={() => setMenu('new')}><Plus size={17} /> {mode === 'play' ? 'New Game' : 'New Position'}</button>
    </>} />
    <div className={'workspace-grid' + (hidden ? ' panel-hidden' : '')}>
      <div className="board-column">
        <motion.section className="board-shell" ref={boardRef} initial={prefs.reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }}>
          <div className="board-topline"><div><span className="live-dot" />{branch ? 'Variation board' : mode === 'practice' ? 'Practice board' : mode === 'play' ? 'Training board' : 'Position analysis'}</div>
            <div><IconButton icon={hidden ? PanelRightOpen : PanelRightClose} label={hidden ? 'Show analysis panel' : 'Hide analysis panel'} onClick={() => setHidden(!hidden)} /><IconButton icon={Maximize} label="Toggle full screen" onClick={fullScreen} /></div></div>
          <PlayerStrip side={top} game={game} chess={chess} clock={clock(top)} />
          <div className="board-with-eval">
            {prefs.evalBar && <EvalBar line={line} flipped={flipped} />}
            <BoardSurface chess={chess} orientation={flipped ? 'black' : 'white'} arrows={arrows} canMove={!computerTurn && (mode !== 'play' || activeAI) && !chess.isGameOver()} onMove={apply} />
          </div>
          <PlayerStrip side={bottom} game={game} chess={chess} clock={clock(bottom)} />
          <div className="board-controls">
            <div className="control-group">
              <IconButton icon={ChevronFirst} label="First move" disabled={cursor === 0 || activeAI} onClick={() => choose(0)} />
              <IconButton icon={ArrowLeft} label="Previous move" disabled={cursor === 0 || activeAI} onClick={() => choose(cursor - 1)} />
              <IconButton icon={replaying ? Pause : Play} label={replaying ? 'Pause replay' : 'Replay moves'} disabled={!moves.length || activeAI} onClick={() => { if (!replaying && cursor === moves.length) setCursor(0); setReplaying(!replaying); }} />
              <IconButton icon={ArrowRight} label="Next move" disabled={cursor === moves.length || activeAI} onClick={() => choose(cursor + 1)} />
              <IconButton icon={ChevronLast} label="Last move" disabled={cursor === moves.length || activeAI} onClick={() => choose(moves.length)} />
            </div>
            <div className="control-group">
              <IconButton icon={Undo2} label="Undo move" onClick={undo} disabled={!cursor} />
              <IconButton icon={Redo2} label="Redo move" disabled={(!redo.length && cursor === moves.length) || activeAI} onClick={() => {
                if (!redo.length) choose(cursor + 1);
                else { const next = [...game.moves, redo[0]]; setGame({ ...game, moves: next }); setRedo(redo.slice(1)); setCursor(next.length); }
              }} />
              <IconButton icon={ArrowDownUp} label="Flip board" onClick={() => setFlipped(!flipped)} />
              <IconButton icon={ClipboardCopy} label="Copy FEN" onClick={() => void copy(fen, 'FEN copied.')} />
              <IconButton icon={Download} label="Export or share game" onClick={() => setMenu('export')} />
            </div>
          </div>
          <footer className="board-footer"><span><i />{ai?.ended ?? (computerTurn ? 'Stockfish thinking' : status(chess))}</span><span><BookOpen size={13} />{opening?.name ?? (branch ? branch.name : 'Standard chess')}</span></footer>
        </motion.section>
        {mode === 'play' && <div className="board-actions">
          {!ai && <button className="button primary" onClick={() => setMenu('new')}><Play size={16} /> Start a training game</button>}
          {activeAI && <><button className="button secondary" disabled={computerTurn} onClick={() => setHint(true)}>Show hint</button><button className="button secondary" onClick={() => finishAI(ai?.color === 'w' ? 'b' : 'w', 'Resignation')}><Flag size={15} /> Resign</button></>}
          {aiError && <button className="button secondary" onClick={() => { setAiError(''); setAiRetry(aiRetry + 1); }}>Retry Stockfish</button>}
        </div>}
        {aiError && <p className="error">{aiError}</p>}
        <div className="board-actions">
          {branch && <><button className="button compact" onClick={() => chooseMain(Math.min(branch.fork, game.moves.length))}><ArrowLeft size={15} /> Main line</button><button className="button compact" onClick={() => { setName(branch.name); setMenu('variation'); }}><GitBranch size={15} /> Save variation</button>
            <button className="button compact" onClick={() => { setComparison(undefined); setComparisonError(''); setMenu('compare'); }}>Compare lines</button></>}
          {!branch && mode !== 'play' && <button className="button compact" disabled={!game.moves.length || running} onClick={() => { setTab('Insights'); beginReview(); }}><List size={15} /> Review game</button>}
          {!branch && game.moves.length > 0 && !activeAI && <button className="button compact" onClick={() => void save()}><FolderDown size={15} /> Save game</button>}
          <button className="button compact" disabled={!moves.length || activeAI} onClick={() => choose(0)}><RotateCcw size={14} /> Restart replay</button>
        </div>
        {saved.length > 0 && <div className="saved-variations">{saved.map((item) => <div key={item.id}>
          <button className="text-button" onClick={() => { setBranch(item); setCursor(Math.min(item.fork + 1, item.moves.length)); }}><GitBranch size={14} /> {item.name}</button>
          <IconButton icon={X} label={'Delete variation ' + item.name} onClick={() => { if (branch?.id === item.id) chooseMain(item.fork); void db.branches.delete(item.id); }} />
        </div>)}</div>}
        {notice && <p className="workspace-notice" role="status"><Check size={15} />{notice}</p>}
      </div>
      {!hidden && <AnalysisPanel tab={tab} setTab={setTab} game={game} moves={moves} fen={fen} cursor={cursor} review={result} evaluation={evaluation}
        state={state} issue={searchState?.key === searchKey ? searchState.issue : undefined} running={running} reviewState={reviewState} isMain={!branch} interactive={!activeAI}
        onSelect={(ply) => { if (!activeAI) choose(ply); }} onMainSelect={(ply) => { if (!activeAI) chooseMain(ply); }} onLine={openLine}
        onSearch={() => { if (activeAI) return; setSearch({ key: searchKey, id: Date.now() }); }}
        onReview={beginReview} onPause={() => reviewAbort.current?.abort()}
        onCancel={() => { discardReview.current = true; reviewAbort.current?.abort(); }} />}
    </div>
    {menu === 'new' && <Modal title={mode === 'play' ? 'New training game' : 'Start a new position'} close={() => setMenu(undefined)}>
      {mode === 'play' ? <p className="muted small">An unfinished training game will be replaced when you start.</p> : <p className="muted">Start from the standard position or load a custom setup.</p>}
      {mode === 'play' && <div className="form-stack">
        <label>Play as<select value={setupColor} onChange={(event) => setSetupColor(event.target.value)}><option value="w">White</option><option value="b">Black</option><option value="random">Random color</option></select></label>
        <label>Difficulty<select value={setupLevel} onChange={(event) => setSetupLevel(Number(event.target.value))}>{levels.map((level, index) => <option key={level.name} value={index}>{level.name}</option>)}</select></label>
        <label>Time control<select value={setupTime} onChange={(event) => setSetupTime(Number(event.target.value))}>{[0, 3, 5, 10, 15, 30].map((time) => <option key={time} value={time}>{time ? time + ' min + 0 s' : 'Untimed'}</option>)}</select></label>
      </div>}
      <div className="modal-actions">{mode !== 'play' && <Link className="button secondary" to="/import?tab=fen">Position editor</Link>}<button className="button primary" onClick={start}>{mode === 'play' ? 'Start game' : 'Standard position'}</button></div>
    </Modal>}
    {menu === 'export' && <Modal title="Export position or game" close={() => setMenu(undefined)}>
      <div className="form-stack">
        <button className="button secondary" onClick={() => void copy(fen, 'FEN copied.')}><ClipboardCopy size={16} /> Copy current FEN</button>
        <button className="button secondary" disabled={!moves.length} onClick={() => download('chessvision.pgn', !branch && game.pgn ? game.pgn : gamePgn(game, moves))}><Download size={16} /> {branch ? 'Download variation PGN' : 'Download original PGN'}</button>
        <button className="button secondary" disabled={!result?.findings.length || Boolean(branch)} onClick={() => download('chessvision-annotated.pgn', gamePgn(game, moves, new Map(result?.findings.map((finding) => [finding.ply, finding.detail]))))}><Download size={16} /> Download annotated PGN</button>
        <button className="button secondary" disabled={!completed(game.result) || Boolean(branch)} onClick={() => void shareGame(gamePgn(game)).then((url) => copy(url, 'Share link copied.')).catch((error: Error) => { setNotice(error.message + ' Download the PGN instead.'); setMenu(undefined); })}><Share2 size={16} /> Copy completed-game link</button>
        <p className="muted small">The link contains the game PGN. The recipient runs analysis in their browser.</p>
        {notice && <p className="small accent" role="status">{notice}</p>}
      </div>
    </Modal>}
    {menu === 'variation' && branch && <Modal title="Save variation" close={() => setMenu(undefined)}>
      <form className="form-stack" onSubmit={(event) => {
        event.preventDefault(); const updated = { ...branch, name: clean(name) || branch.name };
        void db.transaction('rw', db.games, db.branches, async () => {
          await db.games.put({ ...game, pgn: game.pgn || (game.moves.length ? gamePgn(game) : '') }); await db.branches.put(updated);
        }).then(() => { setBranch(updated); setMenu(undefined); setNotice('Variation saved.'); }).catch(() => setNotice('The variation could not be saved.'));
      }}><label>Variation name<input value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required /></label><button className="button primary" type="submit">Save variation</button></form>
    </Modal>}
    {menu === 'compare' && <Modal title="Compare main line and variation" close={() => setMenu(undefined)}>
      {comparison ? <div className="review-metrics">
        <div><small>Main line · ply {comparison.ply}</small><strong>{formatScore(comparison.main.lines[0].score)}</strong><span>{comparison.main.lines[0].san.slice(0, 5).join(' ') || 'Terminal position'}</span></div>
        <div><small>Variation · ply {cursor}</small><strong>{formatScore(comparison.alternative.lines[0].score)}</strong><span>{comparison.alternative.lines[0].san.slice(0, 5).join(' ') || 'Terminal position'}</span></div>
      </div> : <p className={comparisonError ? 'error' : 'muted'} role="status">{comparisonError || 'Stockfish is analyzing both positions…'}</p>}
      <p className="muted small">Both scores use the White perspective.</p>
    </Modal>}
  </>;
}
