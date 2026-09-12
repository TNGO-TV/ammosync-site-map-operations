import type { NextConfig } from "next";
import { TERVORY_MAX_MULTIPART_BYTES } from "./lib/tervory/contracts.ts";

const nextConfig: NextConfig = {
  experimental: {
    // Vinext currently inspects multipart POSTs as possible progressive Server
    // Actions before matching API routes. Keep that framework pre-check aligned
    // with Tervory's bounded multipart allowance so the route can authenticate
    // the owner and enforce the actual 32 MiB source-file limit itself.
    serverActions: {
      bodySizeLimit: TERVORY_MAX_MULTIPART_BYTES,
    },
  },
};

export default nextConfig;
