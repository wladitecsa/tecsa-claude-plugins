import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';

const out = resolve(process.cwd(), process.env.PROOF_OUT ?? 'proof/latest');
const video = process.env.PROOF_VIDEO !== 'off';
const size = { width: 1280, height: 720 };

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.spec.ts',
  outputDir: `${out}/raw`,
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list'], ['json', { outputFile: `${out}/results.json` }]],
  use: {
    baseURL: process.env.PROOF_BASE_URL,
    browserName: 'chromium',
    headless: true,
    viewport: size,
    video: video ? { mode: 'on', size } : 'off',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions: { slowMo: video ? 300 : 0, executablePath: process.env.PROOF_BROWSER_PATH || undefined },
  },
});
