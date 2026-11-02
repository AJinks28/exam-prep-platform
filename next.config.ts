import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Section 9: standard security headers on every response. A strict
  // Content-Security-Policy is a nice-to-have, not a blocker.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
  // The bulk upload (section 13) sends a file of up to 5 MB to a Server Action; the
  // default limit is 1 MB. 6 MB leaves room for the form data around the file.
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
