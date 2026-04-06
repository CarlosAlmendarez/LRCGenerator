import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Three.js uses browser globals; exclude from server-side bundling
  serverExternalPackages: ["three"],
};

export default nextConfig;
