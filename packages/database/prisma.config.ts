import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { defineConfig } from 'prisma/config';

// Prisma runs in the database package, whereas the documented developer dotenv
// lives at the workspace root. Never override a URL injected by a release job.
if (process.env.DATABASE_URL === undefined && process.env.NODE_ENV !== 'production') {
  for (const path of ['./.env', './prisma/.env', '../../.env']) {
    const file = new URL(path, import.meta.url);
    if (!existsSync(file)) continue;
    const url = parseEnv(readFileSync(file, 'utf8')).DATABASE_URL;
    if (url !== undefined) {
      process.env.DATABASE_URL = url;
      break;
    }
  }
}

export default defineConfig({ schema: './prisma/schema.prisma' });
