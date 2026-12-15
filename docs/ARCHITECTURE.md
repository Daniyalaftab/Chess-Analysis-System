# Architecture

```mermaid
flowchart LR
  R[Render static site] --> UI[React + React Router]
  UI --> C[Chess.js and React Chessboard]
  UI --> I[Chess.com published archives]
  UI --> Q[UCI search queue]
  Q --> W[Stockfish WASM worker with embedded NNUE]
  W --> Q
  Q --> V[Position analysis, mentor, and Recharts]
  UI --> D[Dexie / IndexedDB]
  V --> D
  UI --> P[Zustand preferences in LocalStorage]
```

## Chess and engine

Chess.js reconstructs the current position from the initial FEN and the UCI move prefix. This preserves repetition and lets Stockfish receive the same history. FEN validation checks standard-chess syntax, both kings, piece limits, castling rights, and whether the side that just moved is in check. The editor can build standard positions visually or accept typed FEN. PGN import checks size, variant, game count and legal move sequences. React renders player names and PGN data as text.

The app serves Stockfish's classic worker script and its matching WASM from the same origin. It issues a UCI handshake and readiness check before analysis. Only validated positions and bounded settings reach the worker. One worker processes serialized jobs. Identical requests share the same search, ongoing board analysis is debounced, and cancelled jobs terminate the worker when they have no subscribers. Position and review identities prevent stale outputs from updating a different board. A subsequent command can create a fresh worker after failure. The worker is closed after one minute of inactivity.

Live position analysis requests one principal variation. The engine panel shows the best continuation and the optional prediction arrow points to its first move, including when reading older game-review caches. Scores and WDL are normalized to White's perspective. Stockfish WDL is used when available, and represents expected outcomes under its model assumptions. The evaluation graph caps the plotted height at ten pawns in either direction while the tooltip retains the score, including mates.

## Match Insights estimates

The review pipeline evaluates every position once and uses adjacent positions as each move's before and after scores. Reviews use skill 20, three candidates and bounded search time. Desktop review requests depth 12 with up to 250 ms per position. Mobile review requests depth 9 with up to 140 ms. The engine can finish below its requested depth. The final depth is recorded with each line.

1. Convert WDL to expected score using `(win + draw / 2) / 1000` and invert for Black. If WDL is absent, map centipawns with `1 / (1 + exp(-cp / 360))`, or map a forced mate to its winner.
2. Expected-score loss is `max(0, expectedBefore - expectedAfter) × 100`. A legal forced move or Stockfish's selected best move gets zero loss. Moves that match the catalog's recognized opening prefix are tagged **Book**.
3. A missed forced mate is a **Missed opportunity**. The same classification applies to a drop of at least 18 points when the starting expected score exceeds 75% and the ending expected score is at most 55%. Otherwise, thresholds at 25, 13, 6 and 2 points produce **Blunder**, **Mistake**, **Inaccuracy**, and **Good**. Moves below 2 points that were neither book nor best are **Excellent**.
4. Estimated accuracy averages `100 × exp(-expectedScoreLoss / 30)` across each player's non-book moves. Average centipawn loss averages positive mover-perspective CP differences where both evaluations are CP. Mate transitions are excluded. These are ChessVision estimates.
5. The first 20 plies count as opening unless the non-pawn material across both sides is at most 19 points. Positions at or below that threshold count as endgame. Other later moves count as middlegame.

Match reviews store both perspectives, SAN, UCI, FEN, best moves, alternatives, loss, classifications, and tactical observations. A checkpoint is saved after each position using a versioned profile and the exact game move list. Closing or suspending the tab may interrupt work. Reopen the game and select **Resume review** to continue a compatible checkpoint. Use **Cancel review** to discard the current checkpoint. Local puzzle candidates use the engine variation from before a critical move.

## Storage and distribution

IndexedDB holds games, branches, review checkpoints, position evaluations, saved puzzles, and attempts. Branches preserve their origin and parent identifiers. The position cache is capped at 300 recent insertions. Preferences are small and stay in LocalStorage. A backup contains games, variations, puzzles, and attempts. Restoring validates chess histories and merges records by ID. Completed-game fragment links contain bounded gzip-compressed PGN and are decoded locally. Larger games can be shared as downloadable PGN.

The only application data endpoint is Chess.com's documented monthly archive API. Requests use a fixed HTTPS origin, validated usernames and months, a serial queue, client caching, timeouts, omitted credentials, rejection of redirects, and a pause after HTTP 429. An archive entry must have ended, contain standard chess, and carry a completed PGN result. No moves are sent upstream. Training and analysis run locally. [Published Data API](https://www.chess.com/news/view/published-data-api) · [User Agreement](https://www.chess.com/legal/user-agreement) · [Fair Play Policy](https://www.chess.com/legal/fair-play)

The static host serves a Content Security Policy allowing same-origin scripts, workers and WASM compilation, as well as inline styles used by the board and chart. `connect-src` permits the same origin and the published archive API. The preview server mirrors the production security headers for browser testing. Rendering uses React's normal text escaping. [Render static site documentation](https://render.com/docs/static-sites)
