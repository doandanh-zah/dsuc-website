import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Repo-wide rules live in the root AGENTS.md; do not let `next dev` write its own copy here.
  agentRules: false,
  // /members/<handle> is one static page that reads the handle in the browser (see app/(protected)/member-view).
  async rewrites() {
    return [{ source: "/members/:handle", destination: "/member-view" }];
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
