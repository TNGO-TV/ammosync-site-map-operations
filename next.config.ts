import type { NextConfig } from "next";
import { TERVORY_MAX_MULTIPART_BYTES } from "./lib/tervory/contracts.ts";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: TERVORY_MAX_MULTIPART_BYTES,
    },
  },
  async redirects() {
    return [
      { source: "/dealer/group-buy", destination: "/dealer/bulk-batch", permanent: true },
      { source: "/dealer/group-buy/:path*", destination: "/dealer/bulk-batch", permanent: true },
      { source: "/dealer/requests", destination: "/dealer/signals", permanent: true },
      { source: "/dealer/requests/:path*", destination: "/dealer/signals", permanent: true },
      { source: "/market-lab", destination: "/news", permanent: true },
      // Guessed marketing aliases (not in nav/sitemap; soft land on live shelf / home)
      { source: "/live-shelf", destination: "/offers", permanent: true },
      { source: "/place-order", destination: "/offers", permanent: true },
      { source: "/about", destination: "/", permanent: true },
      { source: "/contact", destination: "/", permanent: true },
    ];
  },
};

export default nextConfig;
