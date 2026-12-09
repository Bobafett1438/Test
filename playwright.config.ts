import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

// Prefer the preinstalled Chromium when Playwright's own download is absent.
const PREINSTALLED = '/opt/pw-browsers/chromium';

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: process.env.PW_USE_DEFAULT_CHROMIUM || !existsSync(PREINSTALLED) ? {} : { executablePath: PREINSTALLED },
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
