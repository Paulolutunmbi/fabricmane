import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false, // hides the Next logo badge in dev (it never shows in production)
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // Cloudinary resizes and compresses images itself (see src/lib/cloudinary-loader.ts),
    // so Next does not re-process them.
    loader: "custom",
    loaderFile: "./src/lib/cloudinary-loader.ts",
    remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }],
  },
  async redirects() {
    return [{ source: "/fabrics", destination: "/fabrics/all", permanent: true }];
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
