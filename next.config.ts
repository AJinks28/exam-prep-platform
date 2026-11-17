import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Do not announce the framework in every response.
  poweredByHeader: false,
  // Section 9: standard security headers on every response. A strict
  // Content-Security-Policy is a nice-to-have, not a blocker (W5-04, DEC-71: not added;
  // it would have to allow Razorpay's Checkout script, frames and API hosts and cannot be
  // proved safe without a real payment).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          // 30 days of HTTPS only for now (a certificate mistake is remembered for as long
          // as this says): raise it to a year after a month of stable HTTPS. Browsers honour
          // it on HTTPS and ignore it on http, so it does nothing on localhost. No
          // includeSubDomains: other subdomains of the client's domain are not ours to
          // commit to HTTPS.
          { key: "Strict-Transport-Security", value: "max-age=2592000" },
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
