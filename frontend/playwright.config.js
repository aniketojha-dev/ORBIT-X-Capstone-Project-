import { defineConfig, devices } from '@playwright/test'

// End-to-end tests: a real browser against the real API (SQLite, demo enabled,
// no demo seeding so no satellite downloads are needed).
// Run: npm run e2e   (set E2E_PYTHON to the Python that has the backend deps)
const python = process.env.E2E_PYTHON || 'python'
const ci = !!process.env.CI

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: ci ? 1 : 0,
  reporter: ci ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:5175',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: `${python} -m uvicorn app.main:app --host 127.0.0.1 --port 8000`,
      cwd: '../backend',
      url: 'http://127.0.0.1:8000/api/v1/health/live',
      reuseExistingServer: !ci,
      timeout: 120_000,
      env: {
        APP_ENV: 'development',
        DATABASE_URL: 'sqlite:///./e2e.db',
        ANALYSIS_OUTPUT_DIR: './data/e2e-outputs',
        DEMO_ENABLED: 'true',
        DEMO_SEED: 'false',
        SECRET_KEY: 'e2e-only-secret-key-not-used-anywhere-else-0123456789',
        // Every run signs up several fresh accounts from one IP.
        RATE_LIMIT_REGISTER: '1000/3600',
      },
    },
    {
      command: 'npx vite --port 5175 --strictPort',
      url: 'http://localhost:5175',
      reuseExistingServer: !ci,
      timeout: 120_000,
    },
  ],
})
