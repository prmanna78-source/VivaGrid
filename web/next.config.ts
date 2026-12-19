import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // On Vercel, vercel.json sends /api to the backend before Next.js sees it.
  rewrites: async () =>
    process.env.NODE_ENV === 'development'
      ? [{ source: '/api/:path*', destination: 'http://127.0.0.1:8000/api/:path*' }]
      : [],
};

export default nextConfig;
