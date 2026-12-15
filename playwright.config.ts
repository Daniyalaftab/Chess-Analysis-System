import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const systemChromium = process.env.CHESSVISION_CHROMIUM || (process.platform === 'win32' && existsSync(chrome) ? chrome : undefined);
export default defineConfig({
  testDir: './tests/browser',
  fullyParallel: false,
  timeout: 45000,
  workers: 1,
  retries: 0,
  use: {
    ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 },
    baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure',
    launchOptions: { executablePath: systemChromium },
  },
});
