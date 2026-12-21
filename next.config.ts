import type { NextConfig } from 'next';
import packageJson from './package.json';

const nextConfig: NextConfig = {
  // The upload action accepts an 8 MiB banner plus multipart overhead; role limits stay server enforced.
  devIndicators: false,
  experimental: {
    serverActions: { bodySizeLimit: '9mb' },
    authInterrupts: true,
  },
  env: {
    APP_VERSION: packageJson.version,
  },
  async headers() {
    const headers = [
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Cache-Control', value: 'private, no-store' },
    ];
    return [
      { source: '/auth/recovery', headers },
      { source: '/auth/confirm', headers },
      { source: '/auth/callback', headers },
      { source: '/register/:token', headers },
      { source: '/register/:token/:path*', headers },
    ];
  },
};

export default nextConfig;
