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
      // The two local font URLs are stable, not content-hashed. Revalidate after a week.
      ...['SF-Pro', 'SF-Arabic'].map((font) => ({
        source: `/fonts/apple/${font}.woff2`,
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }],
      })),
      { source: '/auth/recovery', headers },
      { source: '/auth/confirm', headers },
      { source: '/auth/callback', headers },
      { source: '/register/:token', headers },
      { source: '/register/:token/:path*', headers },
    ];
  },
};

export default nextConfig;
