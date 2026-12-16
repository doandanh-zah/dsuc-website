import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    formats: ["image/avif", "image/webp"],
    qualities: [75, 85],
  },
  experimental: { turbopackFileSystemCacheForDev: process.env.DSUC_TEST_NO_CACHE !== "1" },
  // Repo-wide rules live in the root AGENTS.md; do not let `next dev` write its own copy here.
  agentRules: false,
  // Pages with a slug in the URL are static pages that read it in the browser
  // (see app/(protected)/member-view and docs/DECISIONS.md).
  async rewrites() {
    return [
      { source: "/members/:handle", destination: "/member-view" },
      { source: "/admin/courses/:course/lessons/:lesson/exercises/:exercise", destination: "/admin/exercise-edit" },
      { source: "/admin/courses/:course/lessons/:lesson", destination: "/admin/lesson-edit" },
      { source: "/admin/courses/:course", destination: "/admin/course-edit" },
      { source: "/admin/videos/:id", destination: "/admin/video-edit" },
      { source: "/social/plans/:id", destination: "/social/plan-view" },
      { source: "/social/posts/:id", destination: "/social/post-view" },
      { source: "/social/channels/:key/callback", destination: "/social/channel-callback" },
      { source: "/academy/tracks/:key", destination: "/track-view" },
      { source: "/academy/:course/test/:test", destination: "/lesson-view" },
      { source: "/academy/:course/:lesson", destination: "/lesson-view" },
      { source: "/academy/:course", destination: "/course-view" },
    ];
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
