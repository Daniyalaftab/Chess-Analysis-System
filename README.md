# ChessVision AI

**[Open the live Analysis Board](https://chess-analysis-5jr.pages.dev/analysis)** — hosted on Cloudflare Pages.

ChessVision AI is a browser-based chess analysis studio. Stockfish 19 Lite runs in a Web Worker with an embedded NNUE network. Practice, game review, puzzles, and local storage work without an application server, account, database subscription, or AI API key.

## Run on Windows

1. Install [Node.js 24 LTS](https://nodejs.org/en/download), version 24.11.0 or later in the Node 24 series. Install [Git for Windows](https://git-scm.com/download/win) if you plan to deploy from a Git repository.
2. Extract the project ZIP, open the extracted folder in VS Code, and open its terminal. The current folder should contain `package.json`.
3. Run the following in PowerShell.

```powershell
node --version
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The initial board is an Italian Game example. Use **New Position** to start from the standard position or open the position editor. The install step extracts the pinned engine files, verifies their SHA-256 checksums, and generates third-party notices. The Static Site build needs no environment variables. See [.env.example](.env.example).

To verify the production build, stop the development process with Ctrl+C and run:

```powershell
npm run build
npm run preview
```

Open [http://localhost:4173/analysis](http://localhost:4173/analysis). Wait for **Engine ready**, select a continuation, and verify that the board follows the variation.

### Workflows

- **Independent practice.** Move either side, analyze the position, and explore Stockfish's best continuation. The engine panel shows one line and the board marks its first move when the best-move arrow is enabled. Use **Flip board** to switch perspectives on any board. Right-click a square to mark it and right-drag to draw an arrow. Focus the board and use the arrow keys and Enter to select and move pieces. Outside the board, Left and Right navigate the move history.
- **Completed games.** Enter a Chess.com game link and either player's username. Browse recent games or select the relevant archive month for an older game. To review a downloaded PGN, use **PGN file or text** and select **Review game** after opening it. A Chess.com import automatically starts Match Insights.
- **Analysis and variations.** Clicking the best engine line enters a variation. Navigate the line with the board controls, try another move, compare evaluations, save the variation, or return to the main line. Imported game moves are preserved.
- **Play and train.** Choose a color, clock, and Stockfish difficulty. The local opening catalog and generated puzzles include continuation replay. Match Insights generates puzzles at critical moments of reviewed games.
- **Local data.** Use **Game History** to reopen games. Use **Settings → Export backup** to preserve games, variations, puzzles, and attempts. Review results can be recalculated after restoring a backup. Use the board's export dialog for original PGN, annotated PGN, or a completed-game share link.

## Deploy to Vercel

Extract the ZIP and open PowerShell in the folder containing `package.json` and `vercel.json`. Run the following commands and choose your Vercel account and project when prompted.

```powershell
npx vercel login
npx vercel --prod
```

Vercel prints the live URL after deployment. If you prefer to deploy from GitHub, push the extracted source and import the repository through **Add New → Project** in the Vercel dashboard. Use the Vite preset and Node.js 24.x. The included configuration sets `npm ci`, `npm run build`, the `dist` output folder, security headers, and a route fallback. The build regenerates the Stockfish assets. [Vercel CLI deployment](https://vercel.com/docs/cli/deploying-from-cli) · [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite)

After deploying, open `/analysis` and `/settings` directly. On Analysis Board, wait for **Engine ready** and verify that one best line appears. Local history on `localhost` belongs to a different browser origin. Use **Settings → Export backup** and **Restore backup** to transfer it to the Vercel site.

## Deploy to GitHub and Render

### Upload through the GitHub website

1. Create an empty repository on GitHub.
2. In the repository, select **uploading an existing file** or **Add file → Upload files**.
3. Open the prepared `GitHub-Upload` folder in File Explorer, or extract the latest project ZIP. Drag the **contents** into GitHub's upload box and commit them to `main`. On GitHub, check that `render.yaml`, `package.json`, and `package-lock.json` appear at the top level alongside the `src` and `scripts` folders.
4. In the [Render Dashboard](https://dashboard.render.com/), select **New → Blueprint**, connect GitHub, and select that repository. Review the single static site and select **Deploy Blueprint**. Render reads the Node version, install and build commands, publish directory, and routing from `render.yaml`. [Render Blueprint setup](https://render.com/docs/infrastructure-as-code)

### Push with Git instead

1. Extract the ZIP, open the project in VS Code, and verify `npm ci`, `npm run dev`, `npm run build`, and `npm run preview` as above.
2. Sign in to GitHub and create an empty repository. Leave the README and license options unchecked because the project already includes them.
3. Install Git for Windows if needed. From the project directory, initialize Git and push to the repository you created. Replace `YOUR-NAME` and the repository name below.

```powershell
git init -b main
git add .
git commit -m "Add ChessVision AI"
git remote add origin https://github.com/YOUR-NAME/chessvision-ai.git
git push -u origin main
```

4. Sign in to the [Render Dashboard](https://dashboard.render.com/) and connect your GitHub account. For configuration from the repository, select **New → Blueprint**, then select the repository. Review the single Static Site in [render.yaml](render.yaml), and deploy it. It specifies `main`, auto deploy on commits, Node 24.11.0, `npm ci && npm run build`, the `dist` publish directory, a SPA rewrite, and security headers.
5. For manual setup, select **New → Static Site**, connect the repository and set the branch to `main`, build command to `npm ci && npm run build`, and publish directory to `dist`. Set `NODE_VERSION` to `24.11.0` and `SKIP_INSTALL_DEPS` to `true` so the build performs a single lockfile install. Keep auto deploy enabled. Under **Redirects/Rewrites**, add a **Rewrite** from `/*` to `/index.html`. Copy the `headers` entries from [render.yaml](render.yaml) into the dashboard's **Headers** page. Render gives existing static assets precedence over the fallback. [Render Blueprints](https://render.com/docs/blueprint-spec) · [Redirects and rewrites](https://render.com/docs/redirects-rewrites)
6. Open the HTTPS `.onrender.com` URL. Refresh `/analysis` and `/settings` directly. In the browser's Network panel, confirm the engine script and WASM both return HTTP 200, and the WASM response uses `application/wasm`. Check that **Engine ready** appears and returns legal candidate lines. Import a completed game that is already in a published monthly archive. Check that the graph appears after review. Core setup ends here.

Render currently lists 5 GB of monthly outbound bandwidth and 500 Starter build-pipeline minutes for Hobby workspaces. These limits are shared by the workspace. Provider policies and allowances can change. To stay within free usage, leave billing unset or use the available spending controls. [Outbound bandwidth](https://render.com/docs/outbound-bandwidth) · [Build pipeline](https://render.com/docs/build-pipeline)

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Engine fails to start | Re-run `npm ci`. Confirm JavaScript and WASM share the `/engine/` directory and that the WASM has the correct MIME type. In Settings, select **Restart engine**. |
| Archive search fails | Confirm either player's username and the game month, then retry later or import a completed PGN. The API may delay publishing recently completed games. |
| Development port already in use | Run `npm run dev -- --port 5174` and use the displayed URL. Local data belongs to an origin, including its port. |
| PowerShell blocks npm.ps1 | Use `npm.cmd ci` and `npm.cmd run dev`, or use the Command Prompt terminal profile. |
| Device runs slowly | Enable **Reduced engine workload**, lower target depth and time limit, or pause game review. |
| Share link is too large | Download the PGN and send that file. Shared links contain a compressed copy of the PGN. |

## Verification and documentation

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

Playwright uses installed Chrome on standard Windows installations. On other setups use `npx playwright install chromium` or point `CHESSVISION_CHROMIUM` at a compatible Chromium binary.

- [Architecture, review formulas, and data flow](docs/ARCHITECTURE.md)
- [Licensing and corresponding Stockfish source](docs/LICENSING.md)
- [Validation results](docs/TEST-REPORT.md)
- [Known limitations](docs/LIMITATIONS.md)
- [Desktop screenshot](docs/screenshots/analysis-desktop.png) · [Match Insights screenshot](docs/screenshots/match-insights.png) · [Mobile screenshot](docs/screenshots/analysis-mobile.png)
