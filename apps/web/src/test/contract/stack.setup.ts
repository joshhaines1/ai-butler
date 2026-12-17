/**
 * Global setup for the remote contract suite: reads the local Supabase keys and starts the real
 * API on a spare port, the way it runs in production.
 */
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { TestProject } from 'vitest/node';

const root = fileURLToPath(new URL('../../../../..', import.meta.url));
const PORT = 8799;

declare module 'vitest' {
  export interface ProvidedContext {
    stack: { apiUrl: string; supabaseUrl: string; anonKey: string; serviceKey: string };
  }
}

export default async function setup(project: TestProject) {
  let status: Record<string, string>;
  try {
    status = JSON.parse(execFileSync('supabase', ['status', '-o', 'json'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  } catch {
    throw new Error('Local Supabase is not running. Start it with `supabase start` from the repo root.');
  }
  const publishableKey = status.PUBLISHABLE_KEY ?? status.ANON_KEY!;

  // API_COMMAND runs something else, such as the production bundle in CI.
  const [command, ...args] = (process.env.API_COMMAND ?? 'npx tsx apps/api/src/server.ts').split(' ');
  const api = spawn(command!, args, {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PORT: String(PORT),
      DATABASE_URL: status.DB_URL,
      SUPABASE_URL: status.API_URL,
      SUPABASE_PUBLISHABLE_KEY: publishableKey,
    },
  });
  let output = '';
  api.stdout.on('data', (chunk) => (output += chunk));
  api.stderr.on('data', (chunk) => (output += chunk));

  const apiUrl = `http://127.0.0.1:${PORT}`;
  for (let attempt = 0; ; attempt++) {
    try {
      if ((await fetch(`${apiUrl}/health`)).ok) break;
    } catch {
      // Not listening yet.
    }
    if (attempt > 100 || api.exitCode !== null) {
      api.kill();
      throw new Error(`The API didn't start:\n${output}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  project.provide('stack', { apiUrl, supabaseUrl: status.API_URL!, anonKey: status.ANON_KEY!, serviceKey: status.SERVICE_ROLE_KEY! });
  return () => {
    api.kill();
    if (process.env.SHOW_API_LOG) console.log(output);
  };
}
