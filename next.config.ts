import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import type { NextConfig } from "next";

// The desk's model and its light only work as a matching set, so they share a
// version in their address. A browser can then never mix an old one with a new one.
const set = createHash("sha256").update(readFileSync("public/desk.wasm"));
for (const f of readdirSync("public/desk").sort()) set.update(readFileSync(`public/desk/${f}`));

// While developing, the Go and Python services run on their own ports.
// On Vercel they are deployed from /api and need no rewrites.
const local = process.env.LOCAL_SERVICES === "1";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  env: { NEXT_PUBLIC_DESK: set.digest("hex").slice(0, 8), NEXT_PUBLIC_LOCAL: local ? "1" : "" },
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  experimental: { agentUpgrade: false, serverActions: { bodySizeLimit: "4mb" } },
  outputFileTracingIncludes: { "/x/card": ["./app/x/card/*"] },
  async headers() {
    const forever = [{ key: "Cache-Control", value: "public, max-age=31536000, stale-while-revalidate=86400" }];
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      { source: "/desk/:file*", headers: forever.map((h) => ({ ...h, value: "public, max-age=604800, stale-while-revalidate=2592000" })) },
      { source: "/desk.wasm", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] },
    ];
  },
  async rewrites() {
    return local
      ? [
          { source: "/api/github", destination: "http://127.0.0.1:4101/api/github" },
          { source: "/api/link", destination: "http://127.0.0.1:4102/api/link" },
        ]
      : [];
  },
};
export default config;
