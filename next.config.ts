import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The contract deploy page is a static file in public/deploy; /deploy opens it.
  async redirects() {
    return [{ source: "/deploy", destination: "/deploy/index.html", permanent: false }];
  },
};

export default nextConfig;
