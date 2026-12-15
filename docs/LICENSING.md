# Licensing

The original ChessVision application source, logo, opening catalog and software-generated move cue are distributed under the [MIT License](../LICENSE). Opening moves and ECO identifiers are standard chess facts. The explanations and small teaching catalog were authored for the application.

## Stockfish

ChessVision distributes the unmodified `stockfish-19-lite-single.js` and `stockfish-19-lite-single.wasm` from `stockfish@19.0.2`. The published engine is Stockfish 19 Lite compiled to single-threaded WebAssembly. The WASM contains the `nn-61e7af4bb97d.nnue` network by Chris Bao and contributors. Stockfish and its browser port are licensed under GPLv3. The static site's footer links to the full license, corresponding source, and embedded network. [Exact release](https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2)

- [Corresponding source archive with browser glue and build scripts](https://github.com/nmrugg/stockfish.js/archive/refs/tags/v19.0.2.tar.gz)
- [Matching NNUE network](https://tests.stockfishchess.org/api/nn/nn-61e7af4bb97d.nnue)
- [GPLv3 text in the source release](https://github.com/nmrugg/stockfish.js/blob/v19.0.2/Copying.txt)
- [Upstream Stockfish source](https://github.com/official-stockfish/Stockfish)

For an engine rebuild, use the corresponding release and its documented Emscripten version and run `npm run build-single-lite` in that upstream checkout. The application itself copies the prebuilt pair from the pinned npm package using [scripts/engine.mjs](../scripts/engine.mjs). That script verifies both binary hashes and copies the GPL notice into `/engine/COPYING`.

## Other software and artwork

The board and its bundled SVG piece set are from React Chessboard under its distribution's MIT terms. React, React Router, Vite, Tailwind, Recharts, Framer Motion, and Zustand are MIT. Chess.js uses BSD-2-Clause. Lucide's package includes its upstream icon licensing notices. Dexie and its React hooks are distributed under their upstream licenses. The generated `/licenses/THIRD-PARTY.txt` includes notices from installed runtime packages. Exact versions and package integrity hashes are pinned in [package-lock.json](../package-lock.json). [React Chessboard license](https://github.com/Clariity/react-chessboard/blob/main/LICENSE)

Chess.com is an external source for user-selected completed games. The application uses its documented public archive endpoints and original ChessVision artwork. [Chess.com User Agreement](https://www.chess.com/legal/user-agreement) · [Chess.com Published Data API](https://www.chess.com/news/view/published-data-api)
