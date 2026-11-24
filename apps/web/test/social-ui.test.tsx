import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SocialChannelChip, SocialStatusBadge } from "@/components/social/social-badges";
import { SocialForbiddenScreen } from "@/components/social/social-guard";
import {
  SocialApiUnavailableState,
  SocialErrorState,
  SocialOverviewSkeleton,
} from "@/components/social/social-page-parts";
import { SOCIAL_CHANNEL_ORDER } from "@/lib/social/nav";

describe("DSUC Social shared UI components", () => {
  it("renders Social 403 screen matching Figma 80:5504", () => {
    const html = renderToStaticMarkup(
      <SocialForbiddenScreen
        userName="Trần Phúc"
        userMeta="Member · Dev"
        onLogout={() => {}}
        publicHomeHref="https://dsuc.website/"
      />,
    );
    expect(html).toContain("403");
    expect(html).toContain("Không có quyền");
    expect(html).toContain("DSUC Social chỉ dành cho team Media và Ban chủ nhiệm");
    expect(html).toContain("Trần Phúc");
    expect(html).toContain("Về dsuc.website");
    expect(html).toContain("Đăng xuất");
  });

  it("renders all 6 channel chips and key status badges", () => {
    for (const ch of SOCIAL_CHANNEL_ORDER) {
      const html = renderToStaticMarkup(<SocialChannelChip channel={ch} />);
      expect(html).toContain("rounded-full");
    }
    expect(renderToStaticMarkup(<SocialStatusBadge status="pending_review" />)).toContain("Chờ duyệt");
    expect(renderToStaticMarkup(<SocialStatusBadge status="changes_requested" />)).toContain("Cần sửa");
    expect(renderToStaticMarkup(<SocialStatusBadge status="scheduled" />)).toContain("Đã lên lịch");
    expect(renderToStaticMarkup(<SocialStatusBadge status="processing" />)).toContain("Agent đang xử lí");
    expect(renderToStaticMarkup(<SocialStatusBadge status="expiring" />)).toContain("Sắp hết hạn");
  });

  it("renders loading skeleton (80:4905), error card (80:5265), and API unavailable state", () => {
    const skeleton = renderToStaticMarkup(<SocialOverviewSkeleton />);
    expect(skeleton).toContain('aria-busy="true"');

    const errorHtml = renderToStaticMarkup(
      <SocialErrorState
        title="Không tải được danh sách kênh"
        message="Máy chủ không phản hồi (mã 503)."
        onRetry={() => {}}
      />,
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain("Không tải được danh sách kênh");
    expect(errorHtml).toContain("Thử lại");

    const unavailableHtml = renderToStaticMarkup(<SocialApiUnavailableState onRetry={() => {}} />);
    expect(unavailableHtml).toContain("Chưa sẵn sàng");
    expect(unavailableHtml).toContain("API DSUC Social đang được xây dựng");
  });
});
