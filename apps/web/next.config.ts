import type { NextConfig } from 'next';
import path from 'node:path';

// pnpm puts the generated client beside @prisma/client in the workspace
// virtual store, not in apps/web/node_modules. The peer suffix varies by install.
const prismaAssets = '../../node_modules/.pnpm/@prisma+client@*/node_modules/.prisma/client';

const nextConfig: NextConfig = {
  serverExternalPackages: ['typescript'],
  transpilePackages: ['@code-doctor/contracts', '@code-doctor/database'],
  outputFileTracingRoot: path.resolve(__dirname, '../..'),
  outputFileTracingIncludes: {
    '/**': [`${prismaAssets}/schema.prisma`, `${prismaAssets}/*query_engine*.node`],
  },
};

export default nextConfig;
