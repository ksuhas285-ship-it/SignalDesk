import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Read Aloud client uses Node WebSockets and must stay server-only.
  serverExternalPackages: ['msedge-tts'],
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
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
