import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (see Dockerfile).
  output: "standalone",

  async headers() {
    return [
      {
        source: '/data/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=604800, immutable' },
        ],
      },
    ]
  },

  // Previously in vercel.json
  async rewrites() {
    return [
      {
        source: '/blog',
        destination: 'https://domains.lakyai.com/public/mycountrylist.com/blog',
      },
      {
        source: '/blog/:path*',
        destination: 'https://domains.lakyai.com/public/mycountrylist.com/blog/:path*',
      },
    ]
  },
};

export default nextConfig;
