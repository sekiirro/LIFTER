import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 's88-lane2.evidence.spec.ts',
  timeout: 900_000,
  workers: 1,
  reporter: 'line',
  outputDir:
    'C:/Users/NEW LAP/.lifter/p9/s88/evidence/s88-pi-sol-lane2/.playwright',
  use: {
    baseURL: 'http://localhost:3132',
    browserName: 'chromium',
    launchOptions: { args: ['--enable-webgl', '--use-angle=swiftshader'] },
  },
  webServer: {
    command: 'npm start -- --port 3132',
    url: 'http://localhost:3132/api/health',
    timeout: 60_000,
    env: { APP_ORIGIN: 'http://localhost:3132' },
    reuseExistingServer: false,
  },
});
