// Run from the repository root. Never log values or edit credentials already on disk.
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const file = 'apps/web/.env.local';
execFileSync('git', ['check-ignore', '-q', file]);
if (existsSync(file)) {
  console.log('Existing apps/web/.env.local preserved. Check missing keys manually.');
} else {
  const root = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')) : {};
  const take = name => process.env[name] || root[name];
  const values = {
    DATABASE_URL: take('DATABASE_URL'),
    AUTH_SECRET: take('AUTH_SECRET') || randomBytes(48).toString('hex'),
    AUTH_URL: take('AUTH_URL') || 'http://localhost:3000',
    NEXT_PUBLIC_APP_URL: take('NEXT_PUBLIC_APP_URL') || 'http://localhost:3000',
  };
  for (const key of ['AUTH_GITHUB_ID', 'AUTH_GITHUB_SECRET', 'GITHUB_APP_ID', 'GITHUB_APP_PRIVATE_KEY', 'GITHUB_APP_SLUG', 'GEMINI_API_KEY', 'GEMINI_MODEL']) {
    if (take(key)) values[key] = take(key);
  }
  // Use dotenv-compatible quoting; refuse ambiguous input rather than corrupt a secret.
  const lines = Object.entries(values).filter(([, value]) => value).map(([key, value]) => {
    if (value.includes("'") || value.includes('\0')) throw new Error('Configure ' + key + ' manually.');
    return key + "='" + value.replaceAll('$', () => '\\$') + "'";
  });
  writeFileSync(file, lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
  console.log('Created ignored apps/web/.env.local. No credentials printed.');
}
