import type { NextConfig } from 'next';
import path from 'node:path';
import packageJson from './package.json';

const upstreamAliases = {
  '@upstream/typing-demo': path.resolve(
    process.cwd(),
    'components/vendor/animate-ui__typing-text/upstream/Demo.tsx',
  ),
  '@upstream/area-demo': path.resolve(
    process.cwd(),
    'components/vendor/sean0205__area-charts-1/upstream/Demo.tsx',
  ),
  '@upstream/activity-demo': path.resolve(
    process.cwd(),
    'components/vendor/lavikatiyar__activity-stats-card/upstream/Demo.tsx',
  ),
  '@upstream/publish-demo': path.resolve(
    process.cwd(),
    'components/vendor/rafa-porto__publish-button/upstream/Demo.tsx',
  ),
  '@/components/ui/button': path.resolve(
    process.cwd(),
    'components/vendor/rafa-porto__publish-button/upstream/button.tsx',
  ),
};

const turbopackAliases = Object.fromEntries(
  Object.entries(upstreamAliases).map(([alias, destination]) => [
    alias,
    `./${path.relative(process.cwd(), destination).replaceAll('\\', '/')}`,
  ]),
);

const nextConfig: NextConfig = {
  // The upload action accepts an 8 MiB banner plus multipart overhead; role limits stay server enforced.
  // Dev-only: the vendored 21st demos reference their own CDN images; never in production builds.
  images:
    process.env.NODE_ENV === 'production'
      ? undefined
      : { remotePatterns: [{ protocol: 'https', hostname: 'cdn.21st.dev' }] },
  devIndicators: false,
  experimental: {
    serverActions: { bodySizeLimit: '9mb' },
    authInterrupts: true,
  },
  env: {
    APP_VERSION: packageJson.version,
  },
  turbopack: {
    resolveAlias: turbopackAliases,
  },
  webpack(config) {
    config.resolve.alias = {
      ...config.resolve.alias,
      ...upstreamAliases,
    };
    return config;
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
