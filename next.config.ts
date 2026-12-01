import type { NextConfig } from "next";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";

// Fingerprint of the map data. The globe requests /data/<file>.geojson?v=<this>,
// so browsers can cache the files for a long time yet fetch them again as soon as one changes.
const geoDataHash = createHash("sha256");
for (const file of readdirSync("public/data").sort()) {
  geoDataHash.update(file).update(readFileSync(`public/data/${file}`));
}
const geoDataVersion = geoDataHash.digest("hex").slice(0, 12);

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (see Dockerfile).
  output: "standalone",

  env: {
    NEXT_PUBLIC_GEO_DATA_VERSION: geoDataVersion,
  },

  async headers() {
    return [
      {
        source: '/data/:path*',
        headers: [
          {
            key: 'Cache-Control',
            // Long-lived in production (the URL is versioned); never cached while developing.
            value: process.env.NODE_ENV === 'production'
              ? 'public, max-age=31536000, immutable'
              : 'no-store',
          },
        ],
      },
    ]
  },

  // The list directory used to live at /public; shared links still use it.
  async redirects() {
    return [
      { source: '/public', destination: '/directory', permanent: true },
      { source: '/public/:id', destination: '/directory/:id', permanent: true },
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
