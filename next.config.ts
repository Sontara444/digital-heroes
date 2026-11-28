import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";

const supabaseOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "";
  }
})();

/**
 * Content-Security-Policy.
 * The browser only loads same-origin assets: no third-party scripts, fonts or
 * images, and Stripe Checkout is a top-level redirect (navigation is not
 * governed by CSP). 'unsafe-inline' on script-src is required for Next's
 * inline hydration payloads without per-request nonces; 'unsafe-eval' and
 * ws: are only needed by the dev server (React dev build + HMR).
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProduction ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${supabaseOrigin ? ` ${supabaseOrigin} ${supabaseOrigin.replace(/^http/, "ws")}` : ""}${isProduction ? "" : " ws: wss:"}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isProduction ? ["upgrade-insecure-requests"] : []),
].join("; ");

/** Baseline security headers applied to every response. */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
  ...(isProduction
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  /* Standard App Router rendering — avoids Next 16 cacheComponents prerender false-positives on Supabase SDK Date.now() calls */
  poweredByHeader: false,
  experimental: {
    // proxy.ts runs on /api routes and buffers bodies (default cap 10MB, larger
    // bodies are silently truncated). Raise it to fit the 25MB artwork upload limit.
    proxyClientMaxBodySize: "26mb",
    // Reuse client-side RSC payloads for 30s so back/forward and repeat
    // navigations between dynamic pages don't refetch from the server.
    staleTimes: { dynamic: 30 },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
