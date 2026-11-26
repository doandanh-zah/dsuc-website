import { SocialChannelCallbackScreen } from "@/components/social/channel-callback-screen";

// Static callback view served for /social/channels/:key/callback via rewrite in next.config.ts & proxy.ts.
export const instant = false;

export default function SocialChannelCallbackPage() {
  return <SocialChannelCallbackScreen />;
}
