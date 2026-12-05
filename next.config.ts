import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Preserve upstream HTML and its vanilla-JS interactions without an iframe.
  outputFileTracingIncludes: {
    "/*": ["./*.html"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
