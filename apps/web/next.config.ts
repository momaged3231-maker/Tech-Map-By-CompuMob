import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@techmap/contracts', '@techmap/config'],
  devIndicators: false,
  // Local verification only: lets a dev build talk to the deployed API from the same
  // origin, which the API's CORS allow-list does not need to know about.
  async rewrites() {
    const api = process.env.API_BASE_URL?.replace(/\/$/, '');
    if (!api) return [];
    return [{ source: '/api-remote/:path*', destination: `${api}/:path*` }];
  },
};

export default nextConfig;
