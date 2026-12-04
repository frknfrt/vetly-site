import { defineConfig, devices } from '@playwright/test';

const api = 'http://127.0.0.1:4174';
const browserPath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
const commonEnv = { VITE_API_BASE_URL: api, VITE_SIGNUP_CHECKOUT_ENABLED: 'false' };

export default defineConfig({
  testDir: './tests',
  workers: 1,
  retries: 0,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: 'http://127.0.0.1:4173',
    launchOptions: {
      executablePath: browserPath,
      args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'],
    },
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --host 127.0.0.1 --port 4173 --strictPort',
      env: { ...commonEnv, VITE_TRIAL_SIGNUP_ENABLED: 'true' },
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: false,
    },
    {
      command: 'npx vite build --outDir dist-e2e-closed && npx vite preview --outDir dist-e2e-closed --host 127.0.0.1 --port 4175 --strictPort',
      env: { VITE_API_BASE_URL: api },
      url: 'http://127.0.0.1:4175',
      reuseExistingServer: false,
    },
    {
      // Odemenin acik oldugu derleme: belge onayi olmadan odeme baslatilamadigini sinar.
      command: 'npx vite build --outDir dist-e2e-paid && npx vite preview --outDir dist-e2e-paid --host 127.0.0.1 --port 4176 --strictPort',
      env: { VITE_API_BASE_URL: api, VITE_SIGNUP_CHECKOUT_ENABLED: 'true' },
      url: 'http://127.0.0.1:4176',
      reuseExistingServer: false,
    },
  ],
});
