import { SocialPostDetailScreen } from "@/components/social/post-detail-screen";

// Static detail/composer view served for /social/posts/:id via rewrite in next.config.ts & proxy.ts.
export const instant = false;

export default function SocialPostViewPage() {
  return <SocialPostDetailScreen />;
}
