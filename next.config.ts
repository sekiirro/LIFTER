import type { NextConfig } from 'next';
import packageJson from './package.json';

const nextConfig: NextConfig = {
  // The upload action accepts an 8 MiB banner plus multipart overhead; role limits stay server enforced.
  experimental: { serverActions: { bodySizeLimit: '9mb' } },
  env: {
    APP_VERSION: packageJson.version,
  },
  async headers() {
    const headers = [
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'Cache-Control', value: 'private, no-store' },
    ];
    // Global hardening headers (audit 2026-12, APP-01). frame-ancestors 'self'
    // (not 'none') keeps same-origin srcdoc frames such as the nutrition plan
    // preview working while blocking cross-site framing (clickjacking). No full
    // script CSP yet: that needs nonce support verified on the Workers build.
    // Route-specific entries come after this one so their values win.
    const security = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      {
        key: 'Content-Security-Policy',
        value:
          "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'",
      },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      {
        key: 'Strict-Transport-Security',
        value: 'max-age=31536000; includeSubDomains',
      },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=(), payment=()',
      },
    ];
    return [
      { source: '/:path*', headers: security },
      { source: '/auth/recovery', headers },
      { source: '/register/:token', headers },
      { source: '/register/:token/:path*', headers },
    ];
  },
};

export default nextConfig;
