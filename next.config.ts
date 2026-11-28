import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* Standard App Router rendering — avoids Next 16 cacheComponents prerender false-positives on Supabase SDK Date.now() calls */
};

export default nextConfig;
