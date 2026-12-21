import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@techmap/contracts', '@techmap/config'],
};

export default nextConfig;
