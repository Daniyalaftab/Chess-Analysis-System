import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Activity, BarChart3, BookOpen, Bot, Crosshair, FolderClock, House, Menu, Moon, PanelLeftClose, PanelLeftOpen, Puzzle, Settings, ShieldCheck, Sun, Upload, Workflow, X } from 'lucide-react';
import { newGame } from './chess';
import type { Game } from './chess';
import { db, usePrefs } from './data';
import { readShared } from './imports';
import { openingMoves } from './openings';
import { IconButton } from './ui';
import Workspace from './Workspace';
import './styles.css';

const ImportPage = lazy(() => import('./ImportPage'));
const HomePage = lazy(() => import('./LibraryPages').then((page) => ({ default: page.HomePage })));
const HistoryPage = lazy(() => import('./LibraryPages').then((page) => ({ default: page.HistoryPage })));
const OpeningsPage = lazy(() => import('./LibraryPages').then((page) => ({ default: page.OpeningsPage })));
const PuzzlesPage = lazy(() => import('./LibraryPages').then((page) => ({ default: page.PuzzlesPage })));
const StatisticsPage = lazy(() => import('./LibraryPages').then((page) => ({ default: page.StatisticsPage })));
const SettingsPage = lazy(() => import('./LibraryPages').then((page) => ({ default: page.SettingsPage })));

const sections = [
  { heading: 'Workspace', items: [['/home','Home',House],['/practice','Live Practice',Crosshair],['/import','Import Game',Upload],['/analysis','Analysis Board',Workflow],['/insights','Match Insights',Activity]] },
  { heading: 'Training', items: [['/play','Play Against AI',Bot],['/openings','Opening Explorer',BookOpen],['/puzzles','Training Puzzles',Puzzle]] },
  { heading: 'Library', items: [['/history','Game History',FolderClock],['/statistics','Player Statistics',BarChart3],['/settings','Settings',Settings]] },
] as const;

function exampleGame(): Game {
  return { ...newGame(), moves: openingMoves('e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 O-O d6') };
}
function App() {
  const prefs = usePrefs();
  const [game, setGame] = useState(exampleGame);
  const [practice, setPractice] = useState(newGame);
  const [play, setPlay] = useState(newGame);
  const [review, setReview] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [shareError, setShareError] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const open = (loaded: Game, runReview = false) => {
    setGame(loaded); setReview(runReview); navigate(runReview ? '/insights' : '/analysis');
  };
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    document.documentElement.dataset.motion = prefs.reduced ? 'off' : 'on';
  }, [prefs.theme, prefs.reduced]);
  useEffect(() => {
    if (!location.hash.startsWith('#game=')) return;
    let active = true;
    void readShared(location.hash).then(async (loaded) => {
      if (!active) return;
      await db.games.put(loaded);
      if (active) { setGame(loaded); setShareError(''); }
    }).catch((error: Error) => { if (active) setShareError(error.message); });
    return () => { active = false; };
  }, [location.hash]);
  const workspace = (mode: 'analysis' | 'insights' | 'practice' | 'play', current: Game, update: (next: Game) => void) =>
    <Workspace key={mode === 'play' ? mode : mode + current.id} game={current} setGame={update} mode={mode} autoReview={mode === 'insights' && review} dismissAutoReview={() => setReview(false)} />;
  const playLink = () => {
    if (location.pathname !== '/play') setPlay(newGame());
  };
  return <div className={'app ' + (prefs.collapsed ? 'sidebar-collapsed' : '')}>
    <a className="skip-link" href="#main-content">Skip to workspace</a>
    <header className="topbar">
      <IconButton icon={mobileNav ? X : Menu} label={mobileNav ? 'Close navigation' : 'Open navigation'} className="mobile-toggle" aria-expanded={mobileNav} onClick={() => setMobileNav(!mobileNav)} />
      <Link className="brand" to="/home" onClick={() => setMobileNav(false)}><img src="/favicon.svg" width={35} height={35} alt="" /><span>ChessVision <b>AI</b><small>CHESS ANALYSIS STUDIO</small></span></Link>
      <div className="topbar-right"><div className="local-indicator"><ShieldCheck size={16} /> On-device analysis</div><span className="topbar-divider" />
        <IconButton icon={prefs.theme === 'dark' ? Sun : Moon} label={prefs.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => prefs.set({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })} />
        <Link to="/settings" className="icon-button top-settings" aria-label="Settings shortcut" title="Settings"><Settings size={17} /></Link></div>
    </header>
    {mobileNav && <button className="nav-backdrop" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
    <aside className={'sidebar' + (mobileNav ? ' mobile-open' : '')}>
      <nav aria-label="Main navigation">
        {sections.map(({ heading, items }) => <div className="nav-section" key={heading}><h2>{heading}</h2>
          {items.map(([href, label, Icon]) => <NavLink to={href} key={href} onClick={() => { if (href === '/play') playLink(); setMobileNav(false); }} title={label}>
            <Icon size={17} strokeWidth={1.8} /><span>{label}</span></NavLink>)}
        </div>)}
      </nav>
      <div className="sidebar-end"><button className="collapse-button" onClick={() => prefs.set({ collapsed: !prefs.collapsed })} title={prefs.collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-label={prefs.collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
        {prefs.collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}<span>Collapse sidebar</span>
      </button></div>
    </aside>
    <main id="main-content" className="main">
      <div className="content-frame">
        {shareError && <p role="alert" className="error">{shareError}</p>}
        <Suspense fallback={<p className="muted">Loading workspace…</p>}>
          <Routes>
            <Route path="/" element={<Navigate to={'/analysis' + location.hash} replace />} />
            <Route path="/analysis" element={workspace('analysis', game, setGame)} />
            <Route path="/insights" element={workspace('insights', game, setGame)} />
            <Route path="/practice" element={workspace('practice', practice, setPractice)} />
            <Route path="/play" element={workspace('play', play, setPlay)} />
            <Route path="/home" element={<HomePage open={open} example={exampleGame} />} />
            <Route path="/import" element={<ImportPage open={open} />} />
            <Route path="/openings" element={<OpeningsPage open={(current) => { setPractice(current); navigate('/practice'); }} />} />
            <Route path="/puzzles" element={<PuzzlesPage open={open} />} />
            <Route path="/history" element={<HistoryPage open={open} />} />
            <Route path="/statistics" element={<StatisticsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/analysis" replace />} />
          </Routes>
        </Suspense>
        <footer className="site-footer">
          <p>ChessVision AI is an independent chess training and analysis platform. It is not affiliated with, endorsed by, or sponsored by Chess.com. Engine analysis is intended for independent practice and completed-game review.</p>
          <span><a href="/licenses/THIRD-PARTY.txt">Licenses</a> · <a href="/engine/COPYING">GPLv3</a> · <a href="https://github.com/nmrugg/stockfish.js/archive/refs/tags/v19.0.2.tar.gz">Engine source</a> · <a href="https://tests.stockfishchess.org/api/nn/nn-61e7af4bb97d.nnue">NNUE</a></span>
        </footer>
      </div>
    </main>
  </div>;
}

createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>);
