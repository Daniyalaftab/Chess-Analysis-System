import { useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import { Chessboard } from 'react-chessboard';
import type { Arrow, ChessboardOptions } from 'react-chessboard';
import type { Chess, PieceSymbol, Square } from 'chess.js';
import { ArrowDownUp, X, UserRound, Bot, ChevronRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { formatScore, whiteMate } from './engine';
import type { EngineLine } from './engine';
import { usePrefs } from './data';
import { material } from './chess';
import type { Game } from './chess';

export function IconButton({ icon: Icon, label, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return <button type="button" className={'icon-button ' + className} title={label} aria-label={label} {...props}><Icon size={17} strokeWidth={1.8} /></button>;
}

export function FlipBoardButton({ onClick }: { onClick: () => void }) {
  return <button type="button" className="button compact" onClick={onClick}><ArrowDownUp size={15} /> Flip board</button>;
}

export function PageTitle({ section, title, subtitle, actions }: { section: string; title: string; subtitle: string; actions?: ReactNode }) {
  return <header className="page-title">
    <div><div className="breadcrumb"><span>{section}</span><ChevronRight size={13} /><span>{title}</span></div>
      <h1>{title}</h1><p>{subtitle}</p></div>
    {actions && <div className="page-actions">{actions}</div>}
  </header>;
}

export function Empty({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return <div className="empty"><div className="empty-icon"><Icon size={23} /></div><h3>{title}</h3>{children && <div>{children}</div>}</div>;
}

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} className="dialog" onCancel={(event) => { event.preventDefault(); close(); }}>
    <div className="dialog-title"><h2>{title}</h2><IconButton icon={X} label="Close dialog" onClick={close} /></div>
    {children}
  </dialog>;
}

export const themes: Record<string, [string, string]> = {
  emerald: ['#dbe6d8', '#578274'],
  dusk: ['#e0d7df', '#786789'],
  walnut: ['#ead8bd', '#967357'],
};

type Promotion = { from: Square; to: Square };
export function BoardSurface({ chess, orientation, onMove, arrows = [], canMove = true }: {
  chess: Chess; orientation: 'white' | 'black'; onMove: (move: string) => boolean; arrows?: Arrow[]; canMove?: boolean;
}) {
  const prefs = usePrefs();
  const [selected, setSelected] = useState<Square>();
  const [promotion, setPromotion] = useState<Promotion>();
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const [keyboard, setKeyboard] = useState(0);
  const [hasFocus, setFocus] = useState(false);
  const [light, dark] = themes[prefs.board] ?? themes.emerald;
  const previous = chess.history({ verbose: true }).at(-1);
  const squareStyles: Record<string, CSSProperties> = {};
  const order = orientation === 'white' ? 'abcdefgh' : 'hgfedcba';
  const keyboardSquare = (order[keyboard % 8] + (orientation === 'white' ? 8 - Math.floor(keyboard / 8) : 1 + Math.floor(keyboard / 8))) as Square;
  if (previous) for (const square of [previous.from, previous.to]) squareStyles[square] = { backgroundColor: '#a8c9769c' };
  for (const square of Object.keys(marks).filter((key) => marks[key])) squareStyles[square] = { backgroundColor: '#ed776f91' };
  if (chess.isCheck()) {
    const king = chess.board().flat().find((piece) => piece?.color === chess.turn() && piece.type === 'k');
    if (king) squareStyles[king.square] = { backgroundImage: 'radial-gradient(circle, #f0584a 20%, transparent 80%)' };
  }
  if (selected && canMove) {
    squareStyles[selected] = { backgroundColor: '#33d39880' };
    for (const move of chess.moves({ square: selected, verbose: true })) squareStyles[move.to] = {
      ...squareStyles[move.to], backgroundImage: move.captured ? 'radial-gradient(transparent 56%, #16382f66 60%)' : 'radial-gradient(circle, #16382f77 17%, transparent 19%)',
    };
  }
  if (hasFocus) squareStyles[keyboardSquare] = { ...squareStyles[keyboardSquare], boxShadow: 'inset 0 0 0 3px #12b393' };
  const attempt = (from: Square, to: Square) => {
    if (!canMove) return false;
    const options = chess.moves({ square: from, verbose: true }).filter((move) => move.to === to);
    if (!options.length) return false;
    if (options[0].promotion) {
      setPromotion({ from, to });
      return false;
    }
    setSelected(undefined);
    setMarks({});
    return onMove(from + to);
  };
  const choose = (square: Square) => {
    if (!canMove) return;
    if (selected && attempt(selected, square)) return;
    setSelected(chess.get(square)?.color === chess.turn() && square !== selected ? square : undefined);
  };
  const options: ChessboardOptions = {
    id: 'chessvision-board', position: chess.fen(), boardOrientation: orientation, showNotation: prefs.coordinates,
    showAnimations: !prefs.reduced && prefs.animate > 0, animationDurationInMs: prefs.animate,
    allowDragging: canMove, canDragPiece: ({ piece }) => piece.pieceType[0] === chess.turn(),
    allowDrawingArrows: true, clearArrowsOnClick: false, arrows, squareStyles,
    lightSquareStyle: { background: light }, darkSquareStyle: { background: dark },
    lightSquareNotationStyle: { color: dark, fontWeight: 750 }, darkSquareNotationStyle: { color: light, fontWeight: 750 },
    onSquareClick: ({ square }) => choose(square as Square),
    onSquareRightClick: ({ square }) => setMarks((existing) => ({ ...existing, [square]: !existing[square] })),
    onPieceDrop: ({ sourceSquare, targetSquare }) => Boolean(targetSquare && attempt(sourceSquare as Square, targetSquare as Square)),
  };
  return <>
    <div className="board-surface" tabIndex={0} role="group" aria-label="Chessboard. Use arrow keys to select squares, and Enter to move."
      onFocus={(event) => { if (event.target === event.currentTarget) setFocus(true); }} onBlur={() => setFocus(false)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 };
        if (event.key in offsets) { event.preventDefault(); event.stopPropagation(); setKeyboard(Math.min(63, Math.max(0, keyboard + offsets[event.key]))); }
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(keyboardSquare); }
      }}>
      <Chessboard options={options} />
      {hasFocus && <span className="sr-only" aria-live="polite">{keyboardSquare} {chess.get(keyboardSquare)?.type ?? 'empty'}</span>}
    </div>
    {promotion && <Modal title="Promote pawn" close={() => setPromotion(undefined)}>
      <div className="promotion-list">{(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((piece, index) => <button className="button" key={piece} onClick={() => { onMove(promotion.from + promotion.to + piece); setPromotion(undefined); setSelected(undefined); }}>{['Queen', 'Rook', 'Bishop', 'Knight'][index]}</button>)}</div>
    </Modal>}
  </>;
}

const figures = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
export function PlayerStrip({ side, game, chess, clock }: { side: 'w' | 'b'; game: Game; chess: Chess; clock?: string }) {
  const name = side === 'w' ? game.white : game.black;
  const rating = side === 'w' ? game.whiteRating : game.blackRating;
  const captured = chess.history({ verbose: true }).filter((move) => move.color === side && move.captured).map((move) => figures[move.captured!]).join('');
  const advantage = material(chess) * (side === 'w' ? 1 : -1);
  return <div className="player-strip">
    <div className={'avatar ' + (side === 'w' ? 'avatar-white' : 'avatar-black')}>{name === 'Stockfish' ? <Bot size={19} /> : <UserRound size={19} />}</div>
    <div className="player-text"><strong>{name}</strong>{rating !== undefined && <span className="rating">{rating}</span>}<small>{side === 'w' ? 'White' : 'Black'}{chess.turn() === side && <i title="To move" />}</small></div>
    <div className="capture-list" aria-label={captured ? 'Captured pieces ' + captured : undefined}>{captured} {advantage > 0 && <b>+{advantage}</b>}</div>
    {clock && <span className="clock">{clock}</span>}
  </div>;
}

export function EvalBar({ line, flipped }: { line?: EngineLine; flipped: boolean }) {
  const value = line?.score;
  const white = !value ? 50 : 'cp' in value ? 100 / (1 + Math.exp(-value.cp / 240)) : whiteMate(value) ? 99 : 1;
  return <div className={'eval-bar' + (flipped ? ' flipped' : '')} aria-label={'White-perspective evaluation ' + formatScore(value)}>
    <div className="eval-fill" style={{ height: Math.min(95, Math.max(5, white)) + '%' }} />
    <span className={white < 32 ? 'eval-value on-dark' : 'eval-value'}>{formatScore(value)}</span>
  </div>;
}
