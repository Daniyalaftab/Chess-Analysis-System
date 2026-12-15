import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const pgn = `[Event "Local test"]
[White "North"]
[Black "South"]
[Result "0-1"]

1. f3 e5 2. g4 Qh4# 0-1`;

async function openPgn(page: Page) {
  await page.goto('/import?tab=pgn');
  await page.getByLabel('Or paste PGN').fill(pgn);
  await page.getByRole('button', { name: 'Open PGN' }).click();
  await expect(page.getByRole('heading', { name: 'Analysis Board' })).toBeVisible();
}

test('production SPA serves Stockfish under CSP and shows only its best line and arrow', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const assets = await Promise.all([request.get('/engine/stockfish-19-lite-single.js'), request.get('/engine/stockfish-19-lite-single.wasm')]);
  expect(assets.every((asset) => asset.ok())).toBe(true);
  expect(assets[0].headers()['content-type']).toContain('javascript');
  expect(assets[1].headers()['content-type']).toContain('application/wasm');
  const wasm = await assets[1].body();
  expect(wasm.subarray(0, 4).toString('hex')).toBe('0061736d');
  expect(wasm.length).toBeGreaterThan(1000000);
  await page.goto('/analysis');
  await expect(page.getByText('Engine ready')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('.variation')).toHaveCount(1);
  await expect(page.locator('.board-surface svg marker')).toHaveCount(1);
  await expect(page.locator('.score-block strong')).toHaveText(/^[+−]?\d+\.\d{2}$/);
  if (process.env.CHESSVISION_SCREENSHOTS) await page.screenshot({ path: 'docs/screenshots/analysis-desktop.png', fullPage: true, animations: 'disabled' });
  await page.locator('.variation').first().click();
  await expect(page.getByText('Variation board')).toBeVisible();
  await page.getByRole('button', { name: 'Main line' }).click();
  await expect(page.getByText('Position analysis', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Flip board' }).click();
  await expect(page.locator('.eval-bar')).toHaveClass(/flipped/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Analysis Board' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('flips the board in every board workspace', async ({ page }) => {
  for (const path of ['/analysis', '/practice', '/insights', '/play', '/openings', '/puzzles', '/import?tab=fen']) {
    await page.goto(path);
    const firstSquare = page.locator('[data-square]').first();
    await expect(firstSquare).toHaveAttribute('data-square', 'a8');
    await page.getByRole('button', { name: 'Flip board', exact: true }).click();
    await expect(firstSquare).toHaveAttribute('data-square', 'h1');
    await page.getByRole('button', { name: 'Flip board', exact: true }).click();
    await expect(firstSquare).toHaveAttribute('data-square', 'a8');
  }
});

test('legal click and drag moves, navigation, branch preservation and undo/redo', async ({ page }) => {
  await page.goto('/practice');
  const square = (name: string) => page.locator(`[data-square="${name}"]`);
  await square('e2').click();
  await square('e5').click();
  await expect(page.locator('.board-footer')).toContainText('White to move');
  await square('e2').click();
  await square('e4').click();
  await expect(page.locator('.board-footer')).toContainText('Black to move');
  const from = await square('e7').boundingBox();
  const to = await square('e5').boundingBox();
  expect(from && to).toBeTruthy();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator('.board-footer')).toContainText('White to move');
  await page.getByRole('tab', { name: 'Moves' }).click();
  await expect(page.getByRole('button', { name: 'e5', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo move' }).click();
  await expect(page.getByRole('button', { name: 'e5', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Redo move' }).click();
  await expect(page.getByRole('button', { name: 'e5', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Previous move' }).click();
  await square('c7').click();
  await square('c5').click();
  await expect(page.getByText('Variation board')).toBeVisible();
  await page.getByRole('button', { name: 'Main line' }).click();
  await expect(page.getByRole('button', { name: 'e5', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'c5', exact: true })).toHaveCount(0);
});

test('PGN review, mate, evaluation chart and history survive navigation', async ({ page }) => {
  await openPgn(page);
  await expect(page.getByText('White is checkmated')).toBeVisible();
  await page.getByRole('button', { name: 'Review game', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Complete', exact: true })).toBeVisible({ timeout: 25000 });
  await expect(page.getByLabel('Evaluation by half-move')).toBeVisible();
  if (process.env.CHESSVISION_SCREENSHOTS) {
    await page.getByRole('link', { name: 'Match Insights', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Match Insights' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Complete', exact: true })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: 'docs/screenshots/match-insights.png', fullPage: true, animations: 'disabled' });
  }
  await page.getByRole('button', { name: 'Select ply 0', exact: true }).click();
  await expect(page.locator('.board-footer')).toContainText('White to move');
  await page.getByRole('tab', { name: 'Moves' }).click();
  await page.locator('.move-cell').first().click();
  await expect(page.locator('.move-cell').first()).toHaveAttribute('aria-current', 'step');
  await expect(page.locator('.board-footer')).toContainText('Black to move');
  await page.getByRole('link', { name: 'Game History', exact: true }).click();
  await expect(page.getByRole('button', { name: /^North vs South/ })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /^North vs South/ }).click();
  await expect(page.getByLabel('Evaluation by half-move')).toBeVisible();
});

test('imports only completed archived games via the public API path', async ({ page }) => {
  const paths: string[] = [];
  await page.route('https://api.chess.com/**', async (route) => {
    const url = route.request().url();
    paths.push(url);
    const body = url.endsWith('/archives') ? { archives: ['https://api.chess.com/pub/player/north/games/2025/01'] }
      : { games: [
        { url: 'https://www.chess.com/game/live/321', rules: 'chess', pgn: pgn.replaceAll('0-1', '*'), end_time: 0 },
        { url: 'https://www.chess.com/game/live/123', rules: 'chess', pgn, end_time: 1735689600, white: { username: 'North', rating: 1200 }, black: { username: 'South', rating: 1300 } },
      ] };
    await route.fulfill({ json: body, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.goto('/import');
  await page.getByLabel('Chess.com game URL').fill('https://www.chess.com/game/live/321');
  await page.getByLabel('Chess.com username').fill('North');
  await page.getByRole('button', { name: 'Import game', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('not found');
  await page.getByLabel('Chess.com game URL').fill('https://www.chess.com/game/live/123');
  await page.getByRole('button', { name: 'Import game', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Match Insights' })).toBeVisible();
  await expect(page.getByText('1200', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Complete', exact: true })).toBeVisible({ timeout: 25000 });
  expect(paths).toEqual(['https://api.chess.com/pub/player/north/games/archives', 'https://api.chess.com/pub/player/north/games/2025/01']);
});

test('plays an actual Stockfish move, saves resignation and supports mobile navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/play');
  await page.getByRole('button', { name: 'Start a training game' }).click();
  await page.getByLabel('Play as').selectOption('b');
  await page.getByLabel('Time control').selectOption('0');
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await expect(page.locator('.board-footer')).toContainText('Black to move', { timeout: 20000 });
  await page.getByRole('button', { name: 'Resign', exact: true }).click();
  await expect(page.getByText('Game saved to local history.')).toBeVisible();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Game History', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Stockfish vs You/ })).toBeVisible();
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fits).toBe(true);
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('FEN promotion, responsive board and engine failure recovery', async ({ page }) => {
  await page.route('**/stockfish-19-lite-single.js', (route) => route.abort());
  await page.goto('/analysis');
  await expect(page.getByRole('alert')).toContainText('Stockfish could not load', { timeout: 15000 });
  await page.unroute('**/stockfish-19-lite-single.js');
  await page.getByRole('button', { name: 'Analyze', exact: true }).click();
  await expect(page.getByText('Engine ready')).toBeVisible({ timeout: 20000 });
  await page.goto('/import?tab=fen');
  await page.getByLabel('FEN', { exact: true }).fill('6k1/P7/8/8/8/8/8/6K1 w - - 0 1');
  await page.getByRole('button', { name: 'Analyze position' }).click();
  await page.locator('[data-square="a7"]').click();
  await page.locator('[data-square="a8"]').click();
  await page.getByRole('button', { name: 'Knight', exact: true }).click();
  await expect(page.getByText('Draw by insufficient material')).toBeVisible();
});

test('rapid position changes, keyboard movement, prediction arrows and mobile workspace', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/analysis');
  await page.getByRole('button', { name: 'First move' }).click();
  await page.getByRole('button', { name: 'Last move' }).click();
  await page.getByRole('button', { name: 'First move' }).click();
  await expect(page.getByText('Engine ready')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('.line-content > span').first()).toHaveText(/^1\. /);
  const orientation = page.getByRole('group', { name: /Chessboard/ });
  await orientation.focus();
  for (let step = 0; step < 6; step++) await orientation.press('ArrowDown');
  await orientation.press('Enter');
  await orientation.press('ArrowUp');
  await orientation.press('ArrowUp');
  await orientation.press('Enter');
  await expect(page.getByText('Variation board')).toBeVisible();
  await page.getByRole('button', { name: 'Main line' }).click();
  await page.getByRole('button', { name: 'Last move' }).click();
  await expect(page.getByText('Engine ready')).toBeVisible({ timeout: 20000 });
  await expect(page.locator('.board-surface svg marker').first()).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.evaluate(() => window.scrollTo(0, 0));
  if (process.env.CHESSVISION_SCREENSHOTS) await page.screenshot({ path: 'docs/screenshots/analysis-mobile.png', fullPage: true, animations: 'disabled' });
});

test('reconstructs an exported completed-game link in a fresh context', async ({ page, browser, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openPgn(page);
  await page.getByRole('button', { name: 'Export or share game' }).click();
  await page.getByRole('button', { name: 'Copy completed-game link' }).click();
  await expect(page.getByRole('dialog').getByText('Share link copied.')).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toContain('/analysis#game=');
  const recipient = await browser.newContext();
  try {
    const fresh = await recipient.newPage();
    await fresh.goto(link);
    await expect(fresh.getByText('White is checkmated')).toBeVisible();
    await expect(fresh.getByText('North', { exact: true })).toBeVisible();
  } finally { await recipient.close(); }
});

test('pauses and resumes a real review from a stored checkpoint', async ({ page }) => {
  await page.goto('/analysis');
  await page.getByRole('button', { name: 'Review game', exact: true }).click();
  await expect(page.getByText(/Analyzed \d+ of 11 positions/)).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByText('Paused · progress saved on this device')).toBeVisible();
  await page.getByRole('link', { name: 'Game History', exact: true }).click();
  await page.getByRole('button', { name: /^White vs Black/ }).click();
  await page.getByRole('tab', { name: 'Insights', exact: true }).click();
  await page.getByRole('button', { name: 'Resume review' }).click();
  await expect(page.getByRole('button', { name: 'Complete', exact: true })).toBeVisible({ timeout: 25000 });
});

test('opens an opening for practice and records a puzzle solution', async ({ page }) => {
  await page.goto('/openings');
  await page.getByLabel('Find opening').fill('Scandinavian');
  await page.getByRole('button', { name: /B01 Scandinavian/ }).click();
  await page.getByRole('button', { name: 'Practice position' }).click();
  await expect(page.getByRole('heading', { name: 'Live Practice' })).toBeVisible();
  await expect(page.getByText('Scandinavian Defense', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Training Puzzles', exact: true }).click();
  await page.getByRole('button', { name: 'Hint', exact: true }).click();
  await expect(page.locator('.board-surface svg marker').first()).toBeAttached();
  await page.locator('[data-square="e1"]').click();
  await page.locator('[data-square="e8"]').click();
  await expect(page.getByText(/Correct\. Explore/)).toBeVisible();
  await expect(page.getByText('1 correct · 1 attempt', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 correct · 1 attempt', { exact: true })).toBeVisible();
});

test('exports a local backup and restores the game into a separate browser context', async ({ page, browser }) => {
  await openPgn(page);
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup' }).click();
  const file = await downloaded;
  const path = await file.path();
  expect(file.suggestedFilename()).toBe('chessvision-backup.json');
  const restored = await browser.newContext();
  try {
    const fresh = await restored.newPage();
    await fresh.goto('/settings');
    await fresh.getByLabel('Restore backup', { exact: true }).setInputFiles(path);
    await expect(fresh.getByText('Backup restored.')).toBeVisible();
    await fresh.getByRole('link', { name: 'Game History', exact: true }).click();
    await expect(fresh.getByRole('button', { name: /^North vs South/ })).toBeVisible();
  } finally { await restored.close(); }
});
