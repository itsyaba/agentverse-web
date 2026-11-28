import { spawn } from 'node:child_process';
import { e2eEnv } from './env';

/** The worker has no HTTP port, so it is started here and stopped on teardown. */
export default async function globalSetup() {
  const worker = spawn('pnpm', ['--dir', '../..', '--filter', '@agentverse/worker', 'start'], {
    env: { ...process.env, ...e2eEnv }, stdio: ['ignore', 'inherit', 'inherit'], detached: true,
  });
  await new Promise((resolve) => setTimeout(resolve, 3000));
  if (worker.exitCode !== null) throw new Error(`Worker exited early with code ${worker.exitCode}`);
  return () => { if (worker.pid) process.kill(-worker.pid, 'SIGTERM'); };
}
