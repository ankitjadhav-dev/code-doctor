import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['typescript'],
  transpilePackages: ['@code-doctor/contracts', '@code-doctor/database'],
};

export default nextConfig;
