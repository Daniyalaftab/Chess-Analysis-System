import { Chess, DEFAULT_POSITION } from 'chess.js';
import { uci } from './chess';

const entries = [
  ['C50', 'Italian Game', 'e4 e5 Nf3 Nc6 Bc4', 'Bc5 c3 Nf6 d4', 'Nf6 d3 Bc5', 'Develop quickly and use the bishop to pressure f7.'],
  ['C60', 'Ruy Lopez', 'e4 e5 Nf3 Nc6 Bb5', 'a6 Ba4 Nf6 O-O', 'Nf6 O-O Nxe4', 'Pressure the knight that defends e5 and prepare to castle.'],
  ['B20', 'Sicilian Defense', 'e4 c5', 'Nf3 d6 d4 cxd4 Nxd4', 'Nc3 Nc6 f4', 'Challenge d4 with the c-pawn and build an asymmetric position.'],
  ['C00', 'French Defense', 'e4 e6', 'd4 d5 Nc3 Nf6', 'd4 d5 e5 c5', 'Attack the white center with ...d5 and find a role for the c8 bishop.'],
  ['B10', 'Caro-Kann Defense', 'e4 c6', 'd4 d5 Nc3 dxe4 Nxe4 Bf5', 'd4 d5 e5 Bf5', 'Support ...d5 while leaving the c8 bishop a route outside the pawn chain.'],
  ['D06', 'Queen’s Gambit', 'd4 d5 c4', 'e6 Nc3 Nf6 Bg5', 'dxc4 Nf3 Nf6', 'Use the c-pawn to challenge Black’s central space.'],
  ['E60', 'King’s Indian Defense', 'd4 Nf6 c4 g6', 'Nc3 Bg7 e4 d6', 'Nf3 Bg7 g3 O-O', 'Fianchetto, castle and prepare a central counterbreak.'],
  ['D02', 'London System', 'd4 d5 Bf4', 'Nf6 e3 e6 Nf3', 'c5 e3 Nc6', 'Develop the bishop before e3 and maintain a sturdy center.'],
  ['B01', 'Scandinavian Defense', 'e4 d5', 'exd5 Qxd5 Nc3 Qa5', 'exd5 Nf6 d4', 'Challenge e4 immediately and account for White’s gain of tempo.'],
  ['A10', 'English Opening', 'c4', 'e5 Nc3 Nf6 g3', 'c5 Nc3 Nc6 g3', 'Control d5 from the flank and stay flexible in the center.'],
  ['C30', 'King’s Gambit', 'e4 e5 f4', 'exf4 Nf3 g5 Bc4', 'Bc5 Nf3 d6', 'Offer a pawn to open lines and speed up development.'],
  ['B07', 'Pirc Defense', 'e4 d6 d4 Nf6 Nc3 g6', 'Nf3 Bg7 Be2 O-O', 'f4 Bg7 Nf3 O-O', 'Allow White to build a center, then attack it after development.'],
];

export const openings = entries.map(([eco, name, entry, main, alternate, objective]) => ({
  eco, name, entry, main, alternate, objective, moves: openingMoves(entry),
}));

export function openingMoves(sequence: string) {
  const chess = new Chess();
  return sequence.split(/\s+/).filter(Boolean).map((san) => uci(chess.move(san)));
}

export function identifyOpening(initial: string, moves: string[]) {
  if (initial !== DEFAULT_POSITION) return undefined;
  return openings.filter((opening) => opening.moves.every((move, index) => moves[index] === move))
    .sort((a, b) => b.moves.length - a.moves.length)[0];
}
