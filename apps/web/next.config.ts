import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@techmap/contracts', '@techmap/config'],
  devIndicators: false,
  // Local verification only: lets a dev build talk to the deployed API from the same
  // origin, which the API's CORS allow-list does not need to know about.
  // Device control is no longer a screen: the site's Router tab does the same job with the
  // router already known. The old address stays and forwards, so a bookmark or a link in an
  // old email lands somewhere useful instead of on a page that does nothing.
  async redirects() {
    return [{ source: '/device-control', destination: '/sites', permanent: false }];
  },
  async rewrites() {
    const api = process.env.API_BASE_URL?.replace(/\/$/, '');
    if (!api) return [];
    return [{ source: '/api-remote/:path*', destination: `${api}/:path*` }];
  },
};

export default nextConfig;
