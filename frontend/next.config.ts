import type { NextConfig } from "next";
import path from "path";

const BACKEND_ORIGIN = process.env.BACKEND_PROXY_TARGET || 'http://127.0.0.1:5000';

// Optional CDN for the built JS/CSS (/_next/static), e.g. https://cdn.finalattemptias.com.
// Read at build time; left empty, files are served from this server as before.
const CDN_URL = (process.env.CDN_URL || '').replace(/\/+$/, '');

const SECURITY_HEADERS = [
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
];

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.resolve(__dirname, '../'),
  assetPrefix: CDN_URL || undefined,
  poweredByHeader: false,
  allowedDevOrigins: [
    '38.242.244.225',
    '38.242.244.225:3000',
    'finalattemptias.com',
    'www.finalattemptias.com',
    'localhost',
    'localhost:3000'
  ],
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'media.finalattemptias.com',
      },
      {
        protocol: 'https',
        hostname: 'finalattemptias.com',
      },
      {
        protocol: 'http',
        hostname: 'localhost',
      },
    ],
  },
  async headers() {
    return [
      { source: '/:path*', headers: SECURITY_HEADERS },
      // Images and fonts in /public: a day in the browser, longer on a CDN, refreshed in the background
      {
        // _next/static is left out: Next marks those files immutable for a year, and this rule would cut that to a day
        source: '/:all((?!_next/).*\\.(?:svg|png|jpg|jpeg|webp|avif|gif|ico|woff|woff2))',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800' }],
      },
    ];
  },
  async redirects() {
    return [
      // 301 permanent redirect: www → non-www (canonical domain consolidation)
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www.finalattemptias.com' }],
        destination: 'https://finalattemptias.com/:path*',
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      // Proxy all API routes through Next.js → backend
      {
        source: '/api/:path*',
        destination: `${BACKEND_ORIGIN}/api/:path*`,
      },
      // Proxy all uploaded file requests through Next.js → backend
      {
        source: '/uploads/:path*',
        destination: `${BACKEND_ORIGIN}/uploads/:path*`,
      },
      // Also proxy the /api/files/:filename route used by the uploads module
      {
        source: '/api/files/:filename*',
        destination: `${BACKEND_ORIGIN}/api/files/:filename*`,
      },
      // Route legacy /page/:slug URLs to the /p/:slug dynamic page handler
      {
        source: '/page/:slug*',
        destination: '/p/:slug*',
      },
    ];
  },
};

export default nextConfig;
