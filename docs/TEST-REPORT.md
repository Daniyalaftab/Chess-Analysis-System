# Test execution report

Validation date is 15 December 2026. Tests ran on Windows with Node.js 24.11.0, npm 11.6.1, Vite 8.4.3, and installed Chromium-based Google Chrome in headless mode.

| Check | Coverage |
| --- | --- |
| Clean `npm ci --no-fund` | Installed from the lockfile, verified the pinned Stockfish JS and WASM hashes, and generated GPL and third-party notices. npm audited 252 packages and reported zero known vulnerabilities. |
| `npm run dev` | Vite started on loopback port 5173. |
| `npm run typecheck` and `npm run lint` | TypeScript and ESLint passed. The build repeats TypeScript validation. |
| `npm test` | 13 tests passed. Cases cover basic legality, castling, en passant, underpromotion, mate, stalemate, draw rules, history reconstruction, opening lines, PGN/FEN validation, UCI parsing, score normalization, and archive completion checks. |
| `npm run build` and `npm run preview` | Production assets built and served locally. Direct requests to `/analysis` and `/settings` returned HTML. Stockfish WASM returned HTTP 200 with `application/wasm`. The license notice was available as text. CSP and `nosniff` were present in preview. |
| Published Chess.com API | A direct HTTPS request to the documented public archive endpoint for an existing month returned HTTP 200 and `Access-Control-Allow-Origin: *`. The returned archive contained completed standard chess records. [Published Data API](https://www.chess.com/news/view/published-data-api) |

## Production browser suite

All 12 browser tests passed against the updated production build. Chess.com import fixtures mock the upstream responses to test missing, ongoing, and completed records deterministically. All chess evaluations and AI moves in the browser suite use actual Stockfish WASM.

1. Stockfish worker startup, WASM magic bytes and MIME, evaluation, one best continuation and one recommendation arrow, and direct navigation.
2. Click-to-move, drag-and-drop, illegal move rejection, history, undo/redo, and variation preservation.
3. PGN review, checkmate, selecting an evaluation-graph point, matching move history, IndexedDB persistence, and reload.
4. Completed-game archive import, username path validation, player metadata, and rejection of an ongoing fixture.
5. A Stockfish opponent move, resignation, history persistence, narrow navigation, and theme persistence.
6. Worker-load failure and recovery, FEN loading, and underpromotion.
7. Rapid position changes, keyboard board moves, prediction arrows, and horizontal fit at 390 CSS pixels.
8. Completed-game link export and reconstruction in a fresh browser context.
9. Pausing, storing, reopening, and resuming a game review.
10. Opening practice, puzzle hint, successful solution, and persistent practice count.
11. Downloading a local backup and restoring it into a fresh browser context.
12. Flipping and restoring orientation in Analysis Board, Live Practice, Match Insights, Play Against AI, Opening Explorer, Training Puzzles, and the FEN editor.

Screenshots use the production build and real engine outputs. [Analysis desktop](screenshots/analysis-desktop.png) · [Match Insights](screenshots/match-insights.png) · [Analysis mobile viewport](screenshots/analysis-mobile.png)

## Outside this verification

Public Vercel and Render deployments, public edge response headers, physical phone testing, and browser-specific behavior outside headless Chrome remain unverified. The deployment configurations were checked against the host documentation. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite) · [Render Blueprint reference](https://render.com/docs/blueprint-spec)
