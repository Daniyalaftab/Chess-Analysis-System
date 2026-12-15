import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Activity, ArrowDownRight, BarChart3, BookOpen, ChartNoAxesCombined, ChevronRight, CircleAlert, Cpu, Gauge, GitBranch, List, LoaderCircle, Play, Sparkles, Target, Zap } from 'lucide-react';
import type { Game } from './chess';
import { boardAt, numberedLine } from './chess';
import type { Evaluation, EngineLine } from './engine';
import { formatScore, whiteMate } from './engine';
import { usePrefs } from './data';
import { identifyOpening } from './openings';
import { average, critical, mentor, tacticalObservation } from './review';
import type { Review, Finding } from './review';
import { Empty } from './ui';

const EvaluationChart = lazy(() => import('./charts').then((module) => ({ default: module.EvaluationChart })));
export const tabs = [
  { name: 'Engine', icon: Cpu }, { name: 'Moves', icon: List }, { name: 'Insights', icon: Activity },
  { name: 'Mentor', icon: Sparkles }, { name: 'Opening', icon: BookOpen }, { name: 'Statistics', icon: BarChart3 },
] as const;
export type Tab = typeof tabs[number]['name'];
export type EngineStatus = 'idle' | 'loading' | 'searching' | 'ready' | 'error';

type Props = {
  tab: Tab; setTab: (tab: Tab) => void; game: Game; fen: string; cursor: number; moves: string[];
  review?: Review; evaluation?: Evaluation; state: EngineStatus; issue?: string; reviewState: string;
  running: boolean; isMain: boolean; interactive: boolean; onSelect: (cursor: number) => void;
  onMainSelect: (cursor: number) => void; onLine: (line: EngineLine) => void; onSearch: () => void;
  onReview: () => void; onPause: () => void; onCancel: () => void;
};
function Probabilities({ wdl }: { wdl?: [number, number, number] }) {
  if (!wdl) return <p className="muted small">Win, draw and loss estimates appear with the engine output.</p>;
  const values = wdl.map((value) => Math.round(value / 10));
  const largest = wdl.indexOf(Math.max(...wdl));
  values[largest] += 100 - values.reduce((sum, value) => sum + value, 0);
  return <div className="wdl">
    <div className="wdl-track" aria-hidden>{values.map((value, index) => <span key={index} style={{ width: value + '%' }} />)}</div>
    <div className="wdl-key">{['White win', 'Draw', 'Black win'].map((label, index) => <span key={label}><i /><b>{values[index]}%</b> {label}</span>)}</div>
    <p>Stockfish model estimates under engine play.</p>
  </div>;
}

function EngineView({ fen, evaluation, state, issue, interactive, onLine, onSearch }: Pick<Props, 'fen' | 'evaluation' | 'state' | 'issue' | 'interactive' | 'onLine' | 'onSearch'>) {
  const first = evaluation?.lines[0];
  const tactical = first && tacticalObservation(fen, first.pv);
  return <>
    <section className="evaluation-card">
      <div className="score-block"><span>CURRENT EVALUATION</span><strong>{formatScore(first?.score)}</strong>
        <small>{first ? 'cp' in first.score && Math.abs(first.score.cp) < 25 ? 'Balanced position' : ('cp' in first.score ? first.score.cp > 0 : whiteMate(first.score)) ? 'White advantage' : 'Black advantage' : 'White perspective'}</small></div>
      <div className="depth-block"><Gauge size={16} /><span>DEPTH</span><strong>{first?.depth || '—'}</strong></div>
    </section>
    <Probabilities wdl={first?.wdl} />
    <div className="panel-rule" />
    <div className="section-label"><h3><GitBranch size={16} /> Best engine line</h3>
      <button className="text-button" onClick={onSearch} disabled={!interactive || state === 'loading' || state === 'searching'}>{state === 'loading' || state === 'searching' ? <><LoaderCircle className="spin" size={13} /> Analyzing</> : <><Zap size={13} /> Analyze</>}</button>
    </div>
    {issue && <p className="error" role="alert">{issue}</p>}
    {first?.pv.length ? <div className="variations">
      <button className="variation" disabled={!interactive} onClick={() => onLine(first)} title={numberedLine(fen, first.pv)}>
        <span className="line-content"><strong>{first.san[0]}</strong><span>{numberedLine(fen, first.pv.slice(0, 7))}</span></span>
        <strong className="line-score">{formatScore(first.score)}</strong><ChevronRight size={14} className="variation-arrow" />
      </button>
    </div> : <p className="muted small engine-placeholder">{first ? 'This position is terminal.' : state === 'idle' ? 'Analyze this position to find the best move.' : 'Waiting for Stockfish’s best line.'}</p>}
    {first?.pv.length ? <div className="engine-note">
      <span><Zap size={14} /> {first.san[1] ? <>Strongest reply <b>{first.san[1]}</b></> : 'No reply in this continuation'}</span>
      {tactical && <small>{tactical}</small>}
      <small>{first.nodes.toLocaleString()} nodes · {(first.nps / 1000).toFixed(1)}k n/s · {first.time} ms</small>
    </div> : null}
  </>;
}

export function MoveList({ game, moves, cursor, review, select, interactive }: { game: Game; moves: string[]; cursor: number; review?: Review; select: (ply: number) => void; interactive: boolean }) {
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const button = selected.current;
    const list = button?.closest('.move-scroll');
    if (button && list) {
      const relativeY = button.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
      if (relativeY < list.scrollTop || relativeY + button.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = Math.max(0, relativeY - list.clientHeight / 2);
    }
  }, [cursor]);
  const history = boardAt(game.initial, moves).history({ verbose: true });
  const start = Number(game.initial.split(' ')[5]);
  const blackFirst = game.initial.split(' ')[1] === 'b';
  const renderMove = (index: number) => {
    const move = history[index];
    const finding = review?.findings[index];
    const score = review?.positions[index + 1]?.lines[0]?.score;
    return move ? <button ref={cursor === index + 1 ? selected : undefined} aria-current={cursor === index + 1 ? 'step' : undefined}
      onClick={() => select(index + 1)} disabled={!interactive} className={'move-cell ' + (cursor === index + 1 ? 'selected' : '')} title={finding?.detail ?? move.san}>
      {move.san}{finding && <span className={critical(finding.label) ? 'bad' : 'muted'}>{finding.label === 'Blunder' ? '??' : finding.chanceLoss >= 6 ? '?!' : finding.label === 'Best' ? '✓' : '·'} {formatScore(score)}</span>}
    </button> : <span />;
  };
  return history.length ? <div className="move-scroll"><div className="move-head"><span>#</span><span>White</span><span>Black</span></div>
    {Array.from({ length: Math.ceil((history.length + Number(blackFirst)) / 2) }, (_, row) => {
      const offset = row * 2 - Number(blackFirst);
      return <div className="move-row" key={row}><span>{start + row}.</span>{renderMove(offset)}{renderMove(offset + 1)}</div>;
    })}
  </div> : <p className="muted small">Play a move to start the notation.</p>;
}

export function ReviewMetrics({ findings }: { findings: Finding[] }) {
  const number = (value: number | null, suffix = '') => value === null ? '—' : value.toFixed(1) + suffix;
  return <div className="review-metrics">{(['w', 'b'] as const).map((side) => {
    const moves = findings.filter((finding) => finding.side === side && finding.label !== 'Book');
    const acpl = moves.flatMap((move) => move.loss === null ? [] : [move.loss]);
    return <div key={side}><small>{side === 'w' ? 'WHITE' : 'BLACK'}</small>
      <strong>{number(average(moves.map((move) => move.accuracy)), '%')}</strong><span>Estimated accuracy</span>
      <small>{number(average(acpl))} avg. centipawn loss</small></div>;
  })}</div>;
}

function ReviewView({ game, review, reviewState, running, interactive, onReview, onPause, onCancel, onMainSelect }: Pick<Props, 'game' | 'review' | 'reviewState' | 'running' | 'interactive' | 'onReview' | 'onPause' | 'onCancel' | 'onMainSelect'>) {
  const findings = review?.findings ?? [];
  const turningPoints = [...findings].filter((finding) => critical(finding.label)).sort((a, b) => b.chanceLoss - a.chanceLoss).slice(0, 6);
  return <div className="review-view">
    <div className="section-label"><h3><Target size={16} /> Game review</h3>
      <div className="form-actions">
        {running && <button className="button compact" onClick={onCancel}>Cancel review</button>}
        <button className="button compact" onClick={running ? onPause : onReview} disabled={!interactive || !game.moves.length || review?.finished}>{running ? 'Pause' : review?.finished ? 'Complete' : review?.positions.length ? 'Resume review' : 'Run review'}</button>
      </div></div>
    {(running || reviewState) && <div className="review-progress"><p role="status">{reviewState}</p><progress max={game.moves.length + 1} value={review?.positions.length ?? 0} /><small>Analysis runs while this page is active.</small></div>}
    {findings.length ? <>
      <ReviewMetrics findings={findings} />
      <div className="classification-grid">{(['Book', 'Best', 'Excellent', 'Good', 'Inaccuracy', 'Mistake', 'Blunder', 'Missed opportunity'] as const).map((label) => <div key={label}><span>{label}</span><b>{findings.filter((finding) => finding.label === label).length}</b></div>)}</div>
      <h3 className="minor-title">Critical turning points</h3>
      {turningPoints.length ? turningPoints.map((finding) => <button className="turning-point" key={finding.ply} onClick={() => onMainSelect(finding.ply)}>
        <CircleAlert size={15} /><b>{finding.san}</b><span>{finding.label}</span><ArrowDownRight size={13} /><small>{finding.chanceLoss.toFixed(1)} pts</small>
      </button>) : <p className="muted small">No critical swings in the positions reviewed.</p>}
    </> : <Empty icon={Activity} title="Review the full game"><p>Stockfish evaluates each position to uncover critical moments and create training opportunities.</p></Empty>}
  </div>;
}

function MentorView({ game, cursor, fen, evaluation, review, isMain }: Pick<Props, 'game' | 'cursor' | 'fen' | 'evaluation' | 'review' | 'isMain'>) {
  const prefs = usePrefs();
  const [topic, setTopic] = useState('Position');
  const [current] = useState(['Position', 'Last move', 'Biggest mistake', 'King safety', 'Opening plan', 'Endgame']);
  const finding = isMain ? review?.findings[cursor - 1] : undefined;
  const opening = identifyOpening(game.initial, game.moves.slice(0, cursor));
  const explanation = mentor(fen, evaluation, finding, prefs.mentorLanguage, prefs.mentorLevel, topic, review?.findings);
  const extra = topic === 'Opening plan' && opening && prefs.mentorLanguage === 'English' ? ' ' + opening.objective :
    topic === 'Endgame' ? prefs.mentorLanguage === 'English' ? ' Compare king activity and passed pawns along the continuation.' : ' Engine line mein king activity aur passed pawns compare karein.' : '';
  return <div className="mentor-view">
    <div className="section-label"><h3><Sparkles size={16} /> Chess Mentor</h3><span className="micro muted">ON DEVICE</span></div>
    <div className="select-row"><select aria-label="Mentor language" value={prefs.mentorLanguage} onChange={(event) => prefs.set({ mentorLanguage: event.target.value })}><option>English</option><option>Hinglish</option></select>
      <select aria-label="Explanation level" value={prefs.mentorLevel} onChange={(event) => prefs.set({ mentorLevel: event.target.value })}><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></div>
    <div className="topic-list">{current.map((name) => <button key={name} className={'pill ' + (name === topic ? 'active' : '')} onClick={() => setTopic(name)}>{name}</button>)}</div>
    <p className="mentor-explanation">{explanation + extra}</p>
  </div>;
}

export default function AnalysisPanel(props: Props) {
  const [onlyCritical, setCritical] = useState(false);
  const { tab, setTab, game, moves, cursor, review, isMain, onSelect, onMainSelect } = props;
  const opening = identifyOpening(game.initial, moves.slice(0, cursor));
  const findings = review?.findings ?? [];
  return <aside className="analysis-column" aria-label="Position analysis">
    <section className="panel analysis-panel">
      <div className="panel-heading"><div className="panel-heading-icon"><Cpu size={18} /></div><div><h2>Analysis Panel</h2><span>Stockfish 19 · NNUE</span></div>
        <div className={'engine-chip ' + (props.state === 'ready' || props.state === 'searching' ? 'online' : '')}><i />{props.state === 'ready' ? 'Engine ready' : props.state === 'searching' ? 'Engine live' : props.state === 'loading' ? 'Starting engine' : props.state === 'error' ? 'Engine error' : 'Engine idle'}</div></div>
      <div className="panel-tabs" role="tablist" aria-label="Analysis tabs">{tabs.map(({ name, icon: Icon }) => <button key={name} role="tab" id={'tab-' + name} aria-controls="analysis-tab-content" aria-selected={tab === name} onClick={() => setTab(name)}><Icon size={14} />{name}</button>)}</div>
      <div className="panel-body" role="tabpanel" id="analysis-tab-content" aria-labelledby={'tab-' + tab}>
        {tab === 'Engine' && <EngineView {...props} />}
        {tab === 'Moves' && <><div className="section-label"><h3><List size={16} /> Move history</h3><span className="muted small">{opening?.name ?? 'Standard chess'}</span></div><MoveList game={game} moves={moves} cursor={cursor} review={isMain ? review : undefined} select={onSelect} interactive={props.interactive} /></>}
        {tab === 'Insights' && <ReviewView {...props} />}
        {tab === 'Mentor' && <MentorView {...props} />}
        {tab === 'Opening' && <><div className="section-label"><h3><BookOpen size={16} /> Opening</h3></div>{opening ? <div className="opening-detail"><span className="pill active">{opening.eco}</span><h3>{opening.name}</h3><p>{opening.objective}</p><p><b>Main line</b> {opening.entry} {opening.main}</p><p><b>Alternative</b> {opening.entry} {opening.alternate}</p></div> : <Empty icon={BookOpen} title="No catalogue match"><p>The local explorer recognizes 12 opening families.</p></Empty>}</>}
        {tab === 'Statistics' && <><div className="section-label"><h3><ChartNoAxesCombined size={16} /> Game statistics</h3></div>{findings.length ? <><ReviewMetrics findings={findings} />
          <div className="classification-grid">{(['Opening', 'Middlegame', 'Endgame'] as const).map((phase) => <div key={phase}><span>{phase}</span><b>{(['w', 'b'] as const).map((side) => {
            const value = average(findings.filter((finding) => finding.phase === phase && finding.side === side && finding.label !== 'Book').map((finding) => finding.accuracy));
            return value === null ? '—' : value.toFixed(0) + '%';
          }).join(' / ')}</b></div>)}</div><p className="muted small">ChessVision estimates for White / Black.</p></> : <Empty icon={BarChart3} title="Review data needed"><button className="button compact" disabled={!game.moves.length} onClick={() => setTab('Insights')}>Open Match Insights</button></Empty>}</>}
      </div>
    </section>
    <section className="panel graph-panel">
      <div className="section-label"><h3><ChartNoAxesCombined size={17} /> Evaluation graph</h3>
        {review?.positions.length ? <button className={'pill ' + (onlyCritical ? 'active' : '')} aria-pressed={onlyCritical} onClick={() => setCritical(!onlyCritical)}>Critical moves</button> : <span className="micro muted">GAME REVIEW</span>}</div>
      {review?.positions.length ? <Suspense fallback={<p className="muted small">Loading graph…</p>}><EvaluationChart positions={review.positions} findings={findings} select={onMainSelect} cursor={isMain ? cursor : -1} onlyCritical={onlyCritical} /></Suspense>
        : <div className="graph-empty"><ChartNoAxesCombined size={23} /><p>Review a game to see the evaluation swing.</p><button className="text-button" onClick={() => setTab('Insights')}><Play size={13} /> Open Match Insights</button></div>}
    </section>
  </aside>;
}
