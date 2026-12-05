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

const isProduction = process.env.NODE_ENV === "production";

// Sent with every response. No full Content-Security-Policy yet (the globe tooltip and
// the /blog rewrite need care); `frame-ancestors` alone already stops clickjacking.
const securityHeaders = [
  // Nobody may show the app inside a frame (clickjacking); CSP for modern browsers,
  // X-Frame-Options for old ones
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  // Don't let browsers guess a different content type than the one sent
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other sites see only our origin, never the path (list ids, sign-in redirects)
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Browser features the app never uses
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  // HTTPS only from now on (2 years). Production only: it would pin http://localhost too.
  // No includeSubDomains: other subdomains of mycountrylist.com may not have HTTPS.
  ...(isProduction ? [{ key: "Strict-Transport-Security", value: "max-age=63072000" }] : []),
];

const nextConfig: NextConfig = {
  // Self-contained server bundle for the Docker image (see Dockerfile).
  output: "standalone",

  // Don't advertise the framework in an X-Powered-By header
  poweredByHeader: false,

  env: {
    NEXT_PUBLIC_GEO_DATA_VERSION: geoDataVersion,
  },

  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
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
