/** Fixture-mode settings shared by every process the E2E run starts. */
export const e2eEnv = {
  APP_MODE: 'fixture',
  PAYMENT_MODE: 'fixture',
  ATLAS_MODE: 'fixture',
  SCOUT_MODE: 'fixture',
  ECHO_MODE: 'fixture',
  INTERNAL_SERVICE_TOKEN: process.env.INTERNAL_SERVICE_TOKEN ?? 'e2e-only-internal-token-0123456789abcdef',
  WEB_ORIGIN: 'http://localhost:3000',
  WORKER_POLL_MS: '300',
};
