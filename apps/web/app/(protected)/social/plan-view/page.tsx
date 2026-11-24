import { SocialPlanDetailScreen } from "@/components/social/plan-detail-screen";

// Static detail view served for /social/plans/:id via rewrite in next.config.ts & proxy.ts.
export const instant = false;

export default function SocialPlanViewPage() {
  return <SocialPlanDetailScreen />;
}
