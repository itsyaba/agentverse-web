import { defineConfig } from '@playwright/test';
import { e2eEnv as env } from './e2e/env';

// Golden path in fixture mode against real local processes: Supabase (pnpm db:start),
// API, worker, SCOUT, ECHO and the built web app. Run with `pnpm test:e2e` from the root.
const reuseExistingServer = !process.env.CI;
const service = (filter: string, url: string) => ({
  command: `pnpm --dir ../.. --filter ${filter} start`, url, env, reuseExistingServer, timeout: 60_000,
});

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: { baseURL: 'http://localhost:3000', trace: 'retain-on-failure' },
  webServer: [
    service('@agentverse/provider-scout', 'http://localhost:4021/health'),
    service('@agentverse/provider-echo', 'http://localhost:4022/health'),
    service('@agentverse/api', 'http://localhost:4000/ready'),
    { command: 'pnpm exec next start -p 3000', url: 'http://localhost:3000', env, reuseExistingServer, timeout: 60_000 },
  ],
});
