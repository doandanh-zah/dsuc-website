import { ApiError } from "@/lib/api/errors";
import { SOCIAL_CHANNELS_META } from "./nav";
import type {
  SocialActor,
  SocialAgent,
  SocialAgentConfigPatch,
  SocialAgentId,
  SocialChannelKey,
  SocialChannelOAuthCallbackInput,
  SocialChannelOAuthStartResult,
  SocialDraftCaptionInput,
  SocialDraftCaptionResult,
  SocialMediaAsset,
  SocialPlan,
  SocialPlanInput,
  SocialPost,
  SocialPostInput,
  SocialPublisherRunItem,
  SocialPublisherRunOptions,
  SocialPublisherRunReport,
  SocialSubmission,
  SocialSubmissionInput,
  SocialSuggestScheduleInput,
  SocialSuggestScheduleResult,
  SocialWorkspace,
} from "./types";

export const MOCK_SOCIAL_STORAGE_KEY = "dsuc.mockSocialStore.v1";

const PEOPLE = {
  minhthu: { id: "u-mthu", name: "Võ Minh Thư", initials: "MT", role_label: "Trưởng ban Media" },
  thuha: { id: "u-tha", name: "Lê Thu Hà", initials: "LH", role_label: "Member · Media" },
  giabao: { id: "u-gbao", name: "Nguyễn Gia Bảo", initials: "GB", role_label: "Member · Media" },
  ngocanh: { id: "u-nanh", name: "Trần Ngọc Ánh", initials: "NA", role_label: "Member · Media" },
  quochuy: { id: "u-qhuy", name: "Phạm Quốc Huy", initials: "QH", role_label: "Member · Media" },
  minhkhoa: { id: "u-mkhoa", name: "Trần Minh Khoa", initials: "MK", role_label: "Chủ nhiệm" },
  quangvinh: { id: "u-qvinh", name: "Lê Quang Vinh", initials: "QV", role_label: "Phó Chủ nhiệm" },
};

function createInitialWorkspace(): SocialWorkspace {
  const media: SocialMediaAsset[] = [
    { id: "m-1", name: "recap-p2-01.jpg", kind: "image", dimensions: "1920×1080", size_label: "2,4 MB", uploaded_by: "Lê Thu Hà", uploaded_at: "17/11 · 14:20", usage_count: 0, usage_status: "unused" },
    { id: "m-2", name: "recap-p2-video.mp4", kind: "video", duration: "0:45", size_label: "68 MB", uploaded_by: "Lê Thu Hà", uploaded_at: "17/11 · 14:20", usage_count: 0, usage_status: "processing" },
    { id: "m-3", name: "teaser-01.png", kind: "image", dimensions: "1080×1350", size_label: "1,8 MB", uploaded_by: "Lê Thu Hà", uploaded_at: "17/11 · 20:40", usage_count: 1, usage_status: "used" },
    { id: "m-4", name: "teaser-02.png", kind: "image", dimensions: "1080×1350", size_label: "1,6 MB", uploaded_by: "Lê Thu Hà", uploaded_at: "17/11 · 20:40", usage_count: 1, usage_status: "used" },
    { id: "m-5", name: "teaser-loop.mp4", kind: "video", duration: "0:12", size_label: "14 MB", uploaded_by: "Lê Thu Hà", uploaded_at: "17/11 · 20:40", usage_count: 1, usage_status: "used" },
    { id: "m-6", name: "chan-dung-ngo-ma...", kind: "image", dimensions: "1080×1350", size_label: "1,9 MB", uploaded_by: "Trần Ngọc Ánh", uploaded_at: "14/11 · 16:00", usage_count: 2, usage_status: "used" },
    { id: "m-7", name: "hackathon-stage.jpg", kind: "image", dimensions: "2400×1600", size_label: "3,1 MB", uploaded_by: "Lê Thu Hà", uploaded_at: "12/11 · 10:15", usage_count: 3, usage_status: "used" },
    { id: "m-8", name: "logo-superteam-vn.png", kind: "image", dimensions: "1024×1024", size_label: "420 KB", uploaded_by: "Võ Minh Thư", uploaded_at: "10/11 · 09:00", usage_count: 4, usage_status: "used" },
    { id: "m-9", name: "rust-carousel-01.png", kind: "image", dimensions: "1080×1350", size_label: "1,4 MB", uploaded_by: "Nguyễn Gia Bảo", uploaded_at: "14/11 · 21:15", usage_count: 0, usage_status: "unused" },
  ];

  const plans: SocialPlan[] = [
    {
      id: "plan-hackathon",
      title: "Recap Hackathon Đà Nẵng 11/2026",
      goal: "Lan toả kết quả hackathon, giới thiệu 6 đội",
      start_date: "2026-11-12",
      end_date: "2026-11-30",
      channels: ["facebook", "instagram"],
      owner: PEOPLE.thuha,
      members: [PEOPLE.thuha, PEOPLE.quochuy, PEOPLE.ngocanh],
      event_url: "https://lu.ma/dsuc-hackathon-dn",
      status: "approved",
      created_at: "10/11/2026",
      approved_by: { name: "Trần Minh Khoa", role: "Chủ nhiệm", at: "11/11 · 15:20" },
      events: [
        { id: "ev-h1", kind: "approved", actor_name: "Trần Minh Khoa", actor_role: "Chủ nhiệm", summary: "Trần Minh Khoa đã duyệt kế hoạch", at: "11/11 · 15:20" },
        { id: "ev-h2", kind: "submitted", actor_name: "Lê Thu Hà", summary: "Lê Thu Hà gửi duyệt", at: "11/11 · 09:10" },
        { id: "ev-h3", kind: "created", actor_name: "Lê Thu Hà", summary: "Lê Thu Hà tạo kế hoạch (Nháp)", at: "10/11 · 20:00" },
      ],
    },
    {
      id: "plan-solana101",
      title: "Chuỗi Solana 101 trên Academy",
      goal: "Kéo người mới vào khoá Solana 101",
      start_date: "2026-12-01",
      end_date: "2026-12-31",
      channels: ["x", "linkedin", "threads", "facebook"],
      owner: PEOPLE.giabao,
      members: [PEOPLE.giabao, PEOPLE.thuha],
      event_url: "https://dsuc.website/academy",
      status: "pending_review",
      created_at: "16/11/2026",
      submitted_at: "Gửi 17/11 · 20:15",
      events: [
        { id: "ev-s1", kind: "submitted", actor_name: "Nguyễn Gia Bảo", summary: "Nguyễn Gia Bảo gửi duyệt", at: "17/11 · 20:15" },
        { id: "ev-s2", kind: "created", actor_name: "Nguyễn Gia Bảo", summary: "Nguyễn Gia Bảo tạo kế hoạch (Nháp)", at: "16/11 · 18:30" },
      ],
    },
    {
      id: "plan-superteam-12",
      title: "Gặp gỡ Superteam VN tháng 12",
      goal: "300 người quan tâm, 80 lượt đăng ký Luma cho buổi gặp gỡ 06/12",
      start_date: "2026-11-20",
      end_date: "2026-12-10",
      channels: ["facebook", "instagram"],
      owner: PEOPLE.ngocanh,
      members: [PEOPLE.thuha, PEOPLE.quochuy, PEOPLE.giabao],
      event_url: "https://lu.ma/dsuc-superteam-12",
      status: "changes_requested",
      created_at: "15/11/2026",
      review_feedback: {
        by_name: "Võ Minh Thư",
        by_initials: "MT",
        by_role: "Trưởng ban Media",
        at: "18/11/2026 · 10:24",
        note: "Lịch đăng dồn vào cuối tuần 28–29/11, dời poster sang thứ Tư 25/11. Bổ sung caption tiếng Anh cho bài LinkedIn. Cần thêm người phụ trách quay video recap.",
      },
      events: [
        { id: "ev-st1", kind: "changes_requested", actor_name: "Võ Minh Thư", actor_role: "Trưởng ban Media", summary: "Võ Minh Thư yêu cầu sửa", at: "18/11 · 10:24", note: "Lịch đăng dồn vào cuối tuần 28–29/11, dời poster sang thứ Tư 25/11." },
        { id: "ev-st2", kind: "submitted", actor_name: "Trần Ngọc Ánh", summary: "Trần Ngọc Ánh gửi duyệt", at: "17/11 · 21:10" },
        { id: "ev-st3", kind: "created", actor_name: "Trần Ngọc Ánh", summary: "Trần Ngọc Ánh tạo kế hoạch (Nháp)", at: "15/11 · 14:02" },
      ],
    },
    {
      id: "plan-spotlight",
      title: "Chân dung thành viên",
      goal: "Mỗi tuần một thành viên, 2 bài/tuần",
      start_date: "2026-11-01",
      end_date: "2026-12-31",
      channels: ["instagram", "threads"],
      owner: PEOPLE.thuha,
      members: [PEOPLE.thuha, PEOPLE.ngocanh],
      event_url: null,
      status: "approved",
      created_at: "28/10/2026",
      approved_by: { name: "Lê Quang Vinh", role: "Phó Chủ nhiệm", at: "31/10 · 21:45" },
      events: [
        { id: "ev-sp1", kind: "approved", actor_name: "Lê Quang Vinh", actor_role: "Phó Chủ nhiệm", summary: "Lê Quang Vinh đã duyệt kế hoạch", at: "31/10 · 21:45" },
      ],
    },
    {
      id: "plan-year-end",
      title: "Tổng kết năm 2026",
      goal: "Nhìn lại 12 tháng hoạt động của CLB",
      start_date: "2026-12-15",
      end_date: "2026-12-31",
      channels: ["facebook", "x", "instagram"],
      owner: PEOPLE.minhthu,
      members: [PEOPLE.minhthu, PEOPLE.thuha, PEOPLE.giabao],
      event_url: null,
      status: "approved",
      created_at: "12/11/2026",
      approved_by: { name: "Trần Minh Khoa", role: "Chủ nhiệm", at: "14/11 · 11:00" },
      events: [
        { id: "ev-ye1", kind: "approved", actor_name: "Trần Minh Khoa", actor_role: "Chủ nhiệm", summary: "Trần Minh Khoa đã duyệt kế hoạch", at: "14/11 · 11:00" },
      ],
    },
    {
      id: "plan-recruit-2",
      title: "Tuyển thành viên đợt 2",
      goal: "Nhắc mốc mở đơn ứng tuyển",
      start_date: "2027-01-06",
      end_date: "2027-01-20",
      channels: ["facebook", "instagram"],
      owner: PEOPLE.quochuy,
      members: [PEOPLE.quochuy],
      event_url: "https://hire.dsuc.fun",
      status: "draft",
      created_at: "16/11/2026",
      events: [
        { id: "ev-rc1", kind: "created", actor_name: "Phạm Quốc Huy", summary: "Phạm Quốc Huy tạo kế hoạch (Nháp)", at: "16/11 · 16:40" },
      ],
    },
  ];

  const posts: SocialPost[] = [
    // Past published posts in November 2026 (visible on Month calendar 74:2821)
    {
      id: "post-02-spotlight",
      title: "Chân dung: Lê Văn Minh",
      plan_id: "plan-spotlight",
      plan_title: "Chân dung thành viên",
      channels: ["instagram"],
      primary_channel: "instagram",
      status: "published",
      scheduled_date: "2026-11-02",
      scheduled_time: "19:00",
      auto_schedule: false,
      caption_shared: "Gặp gỡ Lê Văn Minh — thành viên ban Kỹ thuật DSUC, người góp mặt trong dự án ví Solana sinh viên.",
      caption_overrides: {},
      media: [media[5]],
      author: PEOPLE.thuha,
      agent_checks: [{ id: "c1", status: "pass", text: "Ảnh 4:5 đạt chuẩn Instagram" }],
      history: [{ id: "h1", kind: "schedule", text: "Agent Đăng bài đã đăng thành công lên Instagram", at: "02/11 · 19:00" }],
    },
    {
      id: "post-05-hack-open",
      title: "Mở đăng ký Hackathon Đà Nẵng",
      plan_id: "plan-hackathon",
      plan_title: "Recap Hackathon Đà Nẵng 11/2026",
      channels: ["facebook"],
      primary_channel: "facebook",
      status: "published",
      scheduled_date: "2026-11-05",
      scheduled_time: "12:00",
      auto_schedule: false,
      caption_shared: "Chính thức mở đơn đăng ký Hackathon Đà Nẵng cùng DSUC và Superteam Vietnam!",
      caption_overrides: {},
      media: [media[6]],
      author: PEOPLE.thuha,
      agent_checks: [{ id: "c1", status: "pass", text: "Đã kèm link Luma" }],
      history: [{ id: "h1", kind: "schedule", text: "Agent Đăng bài đã đăng lên Facebook", at: "05/11 · 12:00" }],
    },
    {
      id: "post-05-hack-thread",
      title: "Thread hackathon: 3 lưu ý cho đội mới",
      plan_id: "plan-hackathon",
      plan_title: "Recap Hackathon Đà Nẵng 11/2026",
      channels: ["x"],
      primary_channel: "x",
      status: "published",
      scheduled_date: "2026-11-05",
      scheduled_time: "20:00",
      auto_schedule: false,
      caption_shared: "Lần đầu đi hackathon Solana? Đây là 3 lưu ý từ mentor DSUC giúp đội bạn hoàn thành bản demo đúng giờ.",
      caption_overrides: {},
      media: [],
      author: PEOPLE.giabao,
      agent_checks: [{ id: "c1", status: "pass", text: "Độ dài 112/280 ký tự X" }],
      history: [{ id: "h1", kind: "schedule", text: "Agent Đăng bài đã đăng lên X", at: "05/11 · 20:00" }],
    },
    {
      id: "post-09-spotlight",
      title: "Chân dung: Ngô Mạnh Hùng",
      plan_id: "plan-spotlight",
      plan_title: "Chân dung thành viên",
      channels: ["instagram"],
      primary_channel: "instagram",
      status: "published",
      scheduled_date: "2026-11-09",
      scheduled_time: "19:00",
      auto_schedule: false,
      caption_shared: "Chân dung tuần này: Ngô Mạnh Hùng — từ lớp Rust đầu tiên tại DUT đến sản phẩm đầu tay trên devnet.",
      caption_overrides: {},
      media: [media[5]],
      author: PEOPLE.thuha,
      agent_checks: [{ id: "c1", status: "pass", text: "Ảnh đạt chuẩn" }],
      history: [{ id: "h1", kind: "schedule", text: "Agent Đăng bài đã đăng lên Instagram", at: "09/11 · 19:00" }],
    },
    {
      id: "post-12-recap1-fb",
      title: "Recap hackathon P1",
      plan_id: "plan-hackathon",
      plan_title: "Recap Hackathon Đà Nẵng 11/2026",
      channels: ["facebook"],
      primary_channel: "facebook",
      status: "published",
      scheduled_date: "2026-11-12",
      scheduled_time: "09:00",
      auto_schedule: false,
      caption_shared: "Nhìn lại 48 giờ code hết mình của 6 đội DSUC tại Hackathon Đà Nẵng!",
      caption_overrides: {},
      media: [media[6]],
      author: PEOPLE.thuha,
      agent_checks: [{ id: "c1", status: "pass", text: "Media đạt chuẩn" }],
      history: [{ id: "h1", kind: "schedule", text: "Agent Đăng bài đã đăng lên Facebook", at: "12/11 · 09:00" }],
    },
    {
      id: "post-12-recap1-x",
      title: "Recap hackathon P1 (X)",
      plan_id: "plan-hackathon",
      plan_title: "Recap Hackathon Đà Nẵng 11/2026",
      channels: ["x"],
      primary_channel: "x",
      status: "published",
      scheduled_date: "2026-11-12",
      scheduled_time: "09:05",
      auto_schedule: false,
      caption_shared: "6 DSUC teams shipped live Solana demos in 48h at Da Nang Hackathon. Thread below!",
      caption_overrides: {},
      media: [media[6]],
      author: PEOPLE.thuha,
      agent_checks: [{ id: "c1", status: "pass", text: "Độ dài hợp lệ" }],
      history: [{ id: "h1", kind: "schedule", text: "Agent Đăng bài đã đăng lên X", at: "12/11 · 09:05" }],
    },
    {
      id: "post-14-carousel",
      title: "Carousel Hackathon Đà Nẵng",
      plan_id: "plan-hackathon",
      plan_title: "Recap Hackathon Đà Nẵng 11/2026",
      channels: ["instagram"],
      primary_channel: "instagram",
      status: "published",
      scheduled_date: "2026-11-14",
      scheduled_time: "19:00",
      auto_schedule: false,
      caption_shared: "Khoảnh khắc đáng nhớ trên sân khấu demo Hackathon Đà Nẵng 11/2026.",
      caption_overrides: {},
      media: [media[6]],
      author: PEOPLE.thuha,
      recovered_message: "14/11 19:00 · Ảnh vượt 8 MB. Agent đã nén ảnh và đăng lại thành công lúc 19:04.",
      agent_checks: [{ id: "c1", status: "pass", text: "Agent nén ảnh 9,6 MB → 6,1 MB" }],
      history: [{ id: "h1", kind: "agent", text: "Nén ảnh 9,6 MB → 6,1 MB, đăng lại Instagram thành công", at: "14/11 · 19:04" }],
    },
    // Failed post (Mon 16/11 09:00)
    {
      id: "post-16-solana101-li",
      title: "Ra mắt chuỗi Solana 101",
      plan_id: "plan-solana101",
      plan_title: "Chuỗi Solana 101 trên Academy",
      channels: ["linkedin"],
      primary_channel: "linkedin",
      status: "failed",
      scheduled_date: "2026-11-16",
      scheduled_time: "09:00",
      auto_schedule: false,
      caption_shared: "DSUC Academy chính thức mở khoá Solana 101 miễn phí cho sinh viên Đà Nẵng.",
      caption_overrides: {},
      media: [media[7]],
      author: PEOPLE.giabao,
      error_message: "16/11 09:00 · Token LinkedIn bị thu hồi. Agent Đăng bài đã thử lại 3 lần rồi dừng, bài chưa đăng.",
      agent_checks: [{ id: "c1", status: "warn", text: "LinkedIn trả 401 — cần kết nối lại" }],
      history: [{ id: "h1", kind: "error", text: "Thử lại lần 3 “Ra mắt Solana 101” · LinkedIn trả 401", at: "16/11 · 09:10" }],
    },
    // Today Tue 17/11 18:00 (2 channels / primary FB + IG)
    {
      id: "post-recap-p2",
      title: "Ảnh recap Hackathon Đà Nẵng · phần 2",
      plan_id: "plan-hackathon",
      plan_title: "Recap Hackathon Đà Nẵng 11/2026",
      channels: ["facebook", "instagram"],
      primary_channel: "facebook",
      status: "scheduled",
      scheduled_date: "2026-11-17",
      scheduled_time: "18:00",
      auto_schedule: false,
      caption_shared: "Phần 2 bộ ảnh recap Hackathon Đà Nẵng! Chúc mừng 3 đội top đã mang sản phẩm lên devnet trong 48 giờ. #DSUC #Solana #SuperteamVN",
      caption_overrides: {},
      media: [media[0], media[6]],
      author: PEOPLE.thuha,
      approved_by: { name: "Trần Minh Khoa", role: "Chủ nhiệm", at: "17/11 15:02" },
      agent_checks: [
        { id: "c1", status: "pass", text: "Ảnh 1920×1080 đạt chuẩn Facebook & Instagram" },
        { id: "c2", status: "pass", text: "Không trùng giờ với bài khác" },
      ],
      history: [
        { id: "h1", kind: "schedule", text: "Agent Lên lịch xếp vào T3 17/11 · 18:00", at: "17/11 · 15:05" },
        { id: "h2", kind: "approve", text: "Đã duyệt bởi Trần Minh Khoa · Chủ nhiệm", at: "17/11 · 15:02" },
      ],
    },
    // Wed 18/11 09:00
    {
      id: "post-5-lessons",
      title: "Thread: 5 điều học được từ Solana 101",
      plan_id: "plan-solana101",
      plan_title: "Chuỗi Solana 101 trên Academy",
      channels: ["x", "threads"],
      primary_channel: "x",
      status: "scheduled",
      scheduled_date: "2026-11-18",
      scheduled_time: "09:00",
      auto_schedule: false,
      caption_shared: "5 điều sinh viên DUT học được sau tuần đầu tiên làm bài tập trên DSUC Academy Solana 101: từ PDA đến gửi giao dịch devnet.",
      caption_overrides: {},
      media: [],
      author: PEOPLE.giabao,
      approved_by: { name: "Võ Minh Thư", role: "Trưởng ban Media", at: "17/11 · 11:20" },
      agent_checks: [{ id: "c1", status: "pass", text: "Độ dài hợp lệ cho X & Threads" }],
      history: [{ id: "h1", kind: "approve", text: "Đã duyệt bởi Võ Minh Thư · Trưởng ban Media", at: "17/11 · 11:20" }],
    },
    // Wed 18/11 20:00 (Pending review - TikTok - Featured in Approvals 79:1710 & Mobile 82:2378)
    {
      id: "post-day-at-dsuc",
      title: "Video 30s: Một ngày ở DSUC",
      plan_id: "plan-hackathon",
      plan_title: "Recap Hackathon Đà Nẵng 11/2026",
      channels: ["tiktok"],
      primary_channel: "tiktok",
      status: "pending_review",
      scheduled_date: "2026-11-18",
      scheduled_time: "20:00",
      auto_schedule: false,
      caption_shared: "Một ngày ở DSUC trông như thế nào? 8 giờ sáng code Rust, 2 giờ chiều họp ban, 7 giờ tối bàn hackathon. Theo dõi để biết đợt tuyển tiếp theo.",
      caption_overrides: {},
      media: [media[1]],
      author: PEOPLE.quochuy,
      media_by: "Lê Thu Hà",
      submitted_at: "Gửi 17/11 · 16:02",
      agent_checks: [
        { id: "c1", status: "pass", text: "Video 9:16, 30 giây, 42 MB: đạt" },
        { id: "c2", status: "pass", text: "Không trùng giờ với bài khác trên TikTok" },
        { id: "c3", status: "warn", text: "TikTok chưa kết nối: duyệt xong, bài chờ tới khi có kết nối" },
      ],
      history: [
        { id: "h1", kind: "edit", text: "Phạm Quốc Huy soạn bài, gửi duyệt", at: "17/11 · 16:02" },
        { id: "h2", kind: "upload", text: "Lê Thu Hà nộp mot-ngay-o-dsuc.mp4", at: "12/11 · 18:40" },
      ],
    },
    // Thu 19/11 12:00
    {
      id: "post-rust-vs-ts",
      title: "Câu hỏi tuần: Rust hay TypeScript?",
      plan_id: "plan-spotlight",
      plan_title: "Chân dung thành viên",
      channels: ["threads"],
      primary_channel: "threads",
      status: "scheduled",
      scheduled_date: "2026-11-19",
      scheduled_time: "12:00",
      auto_schedule: false,
      caption_shared: "Nếu chỉ được chọn một ngôn ngữ cho dự án Solana tiếp theo, team bạn chọn Rust viết program hay TypeScript dựng client?",
      caption_overrides: {},
      media: [],
      author: PEOPLE.thuha,
      approved_by: { name: "Võ Minh Thư", role: "Trưởng ban Media", at: "16/11 · 17:00" },
      agent_checks: [{ id: "c1", status: "pass", text: "Độ dài 127/500 ký tự Threads" }],
      history: [{ id: "h1", kind: "approve", text: "Đã duyệt bởi Võ Minh Thư · Trưởng ban Media", at: "16/11 · 17:00" }],
    },
    // Fri 20/11 12:00 (Featured in Week drag-drop 74:3205)
    {
      id: "post-congrats-hack",
      title: "Chúc mừng đội DSUC đạt giải hackathon",
      plan_id: "plan-hackathon",
      plan_title: "Recap Hackathon Đà Nẵng 11/2026",
      channels: ["linkedin", "facebook"],
      primary_channel: "linkedin",
      status: "scheduled",
      scheduled_date: "2026-11-20",
      scheduled_time: "12:00",
      auto_schedule: false,
      caption_shared: "Chúc mừng đội DSUC Builder giành giải thưởng tại Hackathon Đà Nẵng 11/2026 với ứng dụng thanh toán vi mô trên Solana!",
      caption_overrides: {
        linkedin: "Congrats to DSUC Builder team for winning at Da Nang Hackathon 11/2026 with a Solana micro-payment app built in 48 hours!",
      },
      media: [media[6]],
      author: PEOPLE.thuha,
      approved_by: { name: "Trần Minh Khoa", role: "Chủ nhiệm", at: "17/11 · 14:15" },
      agent_checks: [{ id: "c1", status: "pass", text: "Đã có bản tiếng Anh riêng cho LinkedIn" }],
      history: [
        { id: "h1", kind: "schedule", text: "Agent Lên lịch xếp vào T6 20/11 · 12:00", at: "17/11 · 14:20" },
        { id: "h2", kind: "approve", text: "Đã duyệt bởi Trần Minh Khoa · Chủ nhiệm", at: "17/11 · 14:15" },
      ],
    },
    // Sat 21/11 19:30 (Draft)
    {
      id: "post-rust-roadmap",
      title: "Carousel: Lộ trình học Rust cho người mới",
      plan_id: "plan-solana101",
      plan_title: "Chuỗi Solana 101 trên Academy",
      channels: ["instagram"],
      primary_channel: "instagram",
      status: "draft",
      scheduled_date: "2026-11-21",
      scheduled_time: "19:30",
      auto_schedule: true,
      caption_shared: "Bắt đầu học Rust từ con số 0 trong 4 tuần: ownership, borrowing, Anchor và bài thực hành trên DSUC Academy.",
      caption_overrides: {},
      media: [media[8]],
      author: PEOPLE.giabao,
      agent_checks: [{ id: "c1", status: "pass", text: "8 ảnh carousel 1080×1350 hợp lệ" }],
      history: [{ id: "h1", kind: "edit", text: "Nguyễn Gia Bảo tạo bản nháp", at: "17/11 · 10:00" }],
    },
    // Sun 22/11 19:00 (Featured in Post Detail 77:960 & Mobile 82:2283 & Plan Detail 72:1168)
    {
      id: "post-teaser-superteam",
      title: "Teaser: Superteam VN sắp đến DUT",
      plan_id: "plan-superteam-12",
      plan_title: "Gặp gỡ Superteam VN tháng 12",
      channels: ["facebook", "instagram"],
      primary_channel: "facebook",
      status: "scheduled",
      scheduled_date: "2026-11-22",
      scheduled_time: "19:00",
      auto_schedule: false,
      caption_shared: "Superteam Vietnam sắp ghé DUT! Một buổi chiều nói chuyện về Solana, cơ hội việc làm Web3 và các bounty đang mở cho sinh viên. Đăng ký trên Luma, số chỗ có hạn.",
      caption_overrides: {
        instagram: "Superteam Vietnam sắp ghé DUT! Một buổi chiều nói chuyện về Solana, cơ hội Web3 & bounty sinh viên. Link đăng ký Luma ở bio nhé!",
      },
      media: [media[2], media[3], media[4]],
      author: PEOPLE.ngocanh,
      media_by: "Lê Thu Hà",
      approved_by: { name: "Võ Minh Thư", role: "Trưởng ban Media", at: "18/11 · 10:30" },
      agent_checks: [
        { id: "c1", status: "pass", text: "Agent Đăng bài kiểm tra media: đạt (4:5, dưới 8 MB)" },
        { id: "c2", status: "pass", text: "Đã kèm thông tin sự kiện Luma" },
      ],
      history: [
        { id: "h1", kind: "schedule", text: "Agent Lên lịch xếp vào CN 22/11 · 19:00", at: "18/11 · 10:31" },
        { id: "h2", kind: "approve", text: "Đã duyệt bởi Võ Minh Thư · Trưởng ban Media", at: "18/11 · 10:30" },
        { id: "h3", kind: "agent", text: "Agent Đăng bài kiểm tra media: đạt (4:5, dưới 8 MB)", at: "18/11 · 09:12" },
        { id: "h4", kind: "edit", text: "Trần Ngọc Ánh soạn bài, gửi duyệt", at: "17/11 · 22:05" },
        { id: "h5", kind: "upload", text: "Lê Thu Hà nộp 3 tệp media", at: "17/11 · 20:40" },
      ],
    },
    // Mon 23/11 19:00
    {
      id: "post-23-spotlight",
      title: "Chân dung: Hồ Ngọc Linh",
      plan_id: "plan-spotlight",
      plan_title: "Chân dung thành viên",
      channels: ["instagram"],
      primary_channel: "instagram",
      status: "scheduled",
      scheduled_date: "2026-11-23",
      scheduled_time: "19:00",
      auto_schedule: false,
      caption_shared: "Chân dung tuần này: Hồ Ngọc Linh — thiết kế giao diện cho sản phẩm cộng đồng DSUC.",
      caption_overrides: {},
      media: [media[5]],
      author: PEOPLE.thuha,
      approved_by: { name: "Võ Minh Thư", role: "Trưởng ban Media", at: "16/11 · 18:10" },
      agent_checks: [{ id: "c1", status: "pass", text: "Media đạt chuẩn" }],
      history: [{ id: "h1", kind: "approve", text: "Đã duyệt bởi Võ Minh Thư", at: "16/11 · 18:10" }],
    },
    // Wed 25/11 12:00 (Pending review - Poster Gặp gỡ Superteam VN)
    {
      id: "post-poster-superteam",
      title: "Poster Gặp gỡ Superteam VN",
      plan_id: "plan-superteam-12",
      plan_title: "Gặp gỡ Superteam VN tháng 12",
      channels: ["facebook", "instagram"],
      primary_channel: "facebook",
      status: "pending_review",
      scheduled_date: "2026-11-25",
      scheduled_time: "12:00",
      auto_schedule: false,
      caption_shared: "Hẹn gặp bạn tại buổi Gặp gỡ Superteam VN tại ĐH Bách khoa Đà Nẵng ngày 06/12! Đăng ký ngay qua lu.ma/dsuc-superteam-12.",
      caption_overrides: {},
      media: [media[7]],
      author: PEOPLE.ngocanh,
      submitted_at: "Gửi 17/11 · 22:40",
      agent_checks: [
        { id: "c1", status: "pass", text: "Link Luma hợp lệ" },
        { id: "c2", status: "warn", text: "Poster hiện tỉ lệ 1:1, Instagram khuyến nghị 4:5" },
      ],
      history: [{ id: "h1", kind: "edit", text: "Trần Ngọc Ánh soạn bài, gửi duyệt", at: "17/11 · 22:40" }],
    },
    // Wed 25/11 20:00 (Pending review - Solana 101 Bài 1)
    {
      id: "post-solana101-b1",
      title: "Solana 101 · Bài 1",
      plan_id: "plan-solana101",
      plan_title: "Chuỗi Solana 101 trên Academy",
      channels: ["x"],
      primary_channel: "x",
      status: "pending_review",
      scheduled_date: "2026-11-25",
      scheduled_time: "20:00",
      auto_schedule: false,
      caption_shared: "Bài 1 chuỗi Solana 101: Account Model trên Solana khác gì với EVM? Học tương tác trực tiếp tại dsuc.website/academy.",
      caption_overrides: {},
      media: [],
      author: PEOPLE.giabao,
      submitted_at: "Gửi 18/11 · 08:15",
      agent_checks: [
        { id: "c1", status: "pass", text: "Độ dài 121/280 ký tự X" },
        { id: "c2", status: "pass", text: "Không trùng giờ trên X" },
      ],
      history: [{ id: "h1", kind: "edit", text: "Nguyễn Gia Bảo gửi duyệt", at: "18/11 · 08:15" }],
    },
    // Fri 27/11 19:00
    {
      id: "post-solana101-b2",
      title: "Solana 101 · Bài 2",
      plan_id: "plan-solana101",
      plan_title: "Chuỗi Solana 101 trên Academy",
      channels: ["threads"],
      primary_channel: "threads",
      status: "scheduled",
      scheduled_date: "2026-11-27",
      scheduled_time: "19:00",
      auto_schedule: false,
      caption_shared: "Bài 2 chuỗi Solana 101: Hiểu nhanh PDA và ví nhúng trong 5 phút.",
      caption_overrides: {},
      media: [],
      author: PEOPLE.giabao,
      approved_by: { name: "Võ Minh Thư", role: "Trưởng ban Media", at: "17/11 · 19:00" },
      agent_checks: [{ id: "c1", status: "pass", text: "Hợp lệ" }],
      history: [{ id: "h1", kind: "approve", text: "Đã duyệt bởi Võ Minh Thư", at: "17/11 · 19:00" }],
    },
    // Sun 29/11 20:00 (Draft in plan-superteam-12)
    {
      id: "post-speaker-intro",
      title: "Giới thiệu diễn giả",
      plan_id: "plan-superteam-12",
      plan_title: "Gặp gỡ Superteam VN tháng 12",
      channels: ["instagram"],
      primary_channel: "instagram",
      status: "draft",
      scheduled_date: "2026-11-29",
      scheduled_time: "20:00",
      auto_schedule: true,
      caption_shared: "Bật mí dàn diễn giả sẽ chia sẻ câu chuyện xây dựng sản phẩm Web3 cùng sinh viên DUT vào 06/12.",
      caption_overrides: {},
      media: [],
      author: PEOPLE.ngocanh,
      agent_checks: [],
      history: [{ id: "h1", kind: "edit", text: "Trần Ngọc Ánh tạo bản nháp", at: "15/11 · 14:20" }],
    },
    // Mon 30/11 19:00
    {
      id: "post-30-spotlight",
      title: "Chân dung: Đỗ Khánh Vy",
      plan_id: "plan-spotlight",
      plan_title: "Chân dung thành viên",
      channels: ["instagram"],
      primary_channel: "instagram",
      status: "scheduled",
      scheduled_date: "2026-11-30",
      scheduled_time: "19:00",
      auto_schedule: false,
      caption_shared: "Chân dung thành viên cuối tháng 11: Đỗ Khánh Vy — ban Media DSUC.",
      caption_overrides: {},
      media: [],
      author: PEOPLE.thuha,
      approved_by: { name: "Lê Quang Vinh", role: "Phó Chủ nhiệm", at: "16/11 · 15:00" },
      agent_checks: [{ id: "c1", status: "pass", text: "Hợp lệ" }],
      history: [{ id: "h1", kind: "approve", text: "Đã duyệt bởi Lê Quang Vinh", at: "16/11 · 15:00" }],
    },
    // Additional posts for plan-superteam-12 (visible on 72:1168)
    {
      id: "post-last-call",
      title: "Nhắc đăng ký lần cuối",
      plan_id: "plan-superteam-12",
      plan_title: "Gặp gỡ Superteam VN tháng 12",
      channels: ["facebook"],
      primary_channel: "facebook",
      status: "draft",
      scheduled_date: "2026-12-04",
      scheduled_time: "19:00",
      auto_schedule: true,
      caption_shared: "Chỉ còn 48 giờ trước buổi Gặp gỡ Superteam VN tại DUT! Giữ chỗ ngay trên Luma.",
      caption_overrides: {},
      media: [],
      author: PEOPLE.ngocanh,
      agent_checks: [],
      history: [{ id: "h1", kind: "edit", text: "Trần Ngọc Ánh tạo bản nháp", at: "15/11 · 14:25" }],
    },
    {
      id: "post-meetup-recap",
      title: "Video recap buổi gặp gỡ",
      plan_id: "plan-superteam-12",
      plan_title: "Gặp gỡ Superteam VN tháng 12",
      channels: ["facebook", "instagram"],
      primary_channel: "facebook",
      status: "draft",
      scheduled_date: "2026-12-08",
      scheduled_time: "18:00",
      auto_schedule: true,
      caption_shared: "Cảm ơn hơn 80 bạn sinh viên đã tham gia buổi Gặp gỡ Superteam VN cùng DSUC!",
      caption_overrides: {},
      media: [],
      author: PEOPLE.ngocanh,
      agent_checks: [],
      history: [{ id: "h1", kind: "edit", text: "Trần Ngọc Ánh tạo bản nháp", at: "15/11 · 14:30" }],
    },
  ];

  const submissions: SocialSubmission[] = [
    {
      id: "sub-1",
      title: "recap-p2 · 6 ảnh, 1 video",
      summary: "6 ảnh, 1 video",
      plan_id: "plan-hackathon",
      plan_title: "Recap Hackathon Đà Nẵng 11/2026",
      post_id: "post-recap-p2",
      post_title: "Ảnh recap Hackathon · phần 2",
      media_kind: "image",
      brief: "Ảnh đội giải nhất và lúc trao giải. Giọng vui, ngắn, nhắc tên 3 đội top. Không gắn thẻ cá nhân khi chưa xin phép.",
      needed_before: "17/11 · 17:00",
      submitted_by: PEOPLE.thuha,
      submitted_at: "17/11 · 14:20",
      status: "processing",
    },
    {
      id: "sub-2",
      title: "poster-superteam-v2.png",
      summary: "1 ảnh PNG",
      plan_id: "plan-superteam-12",
      plan_title: "Gặp gỡ Superteam VN tháng 12",
      post_id: "post-poster-superteam",
      post_title: "Poster Gặp gỡ Superteam VN",
      media_kind: "image",
      brief: "Poster chính thức buổi gặp gỡ Superteam VN tháng 12.",
      needed_before: "24/11 · 18:00",
      submitted_by: PEOPLE.thuha,
      submitted_at: "15/11 · 09:02",
      status: "changes_requested",
      feedback: "Agent: ảnh 1:1, Instagram cần 4:5. Người duyệt: thêm logo Superteam VN.",
    },
    {
      id: "sub-3",
      title: "rust-carousel · 8 ảnh",
      summary: "8 ảnh PNG",
      plan_id: "plan-spotlight",
      plan_title: "Chân dung thành viên",
      post_id: "post-rust-roadmap",
      post_title: "Carousel: Lộ trình học Rust cho người mới",
      media_kind: "image",
      brief: "Bộ slide lộ trình học Rust cơ bản cho thành viên mới.",
      needed_before: "20/11 · 18:00",
      submitted_by: PEOPLE.thuha,
      submitted_at: "14/11 · 21:15",
      status: "received",
    },
    {
      id: "sub-4",
      title: "mot-ngay-o-dsuc.mp4",
      summary: "1 video MP4",
      plan_id: "plan-hackathon",
      plan_title: "Recap Hackathon Đà Nẵng 11/2026",
      post_id: "post-day-at-dsuc",
      post_title: "Video 30s: Một ngày ở DSUC",
      media_kind: "video",
      brief: "Video 30 giây quay sinh hoạt ban Kỹ thuật và Media trước hackathon.",
      needed_before: "17/11 · 18:00",
      submitted_by: PEOPLE.thuha,
      submitted_at: "12/11 · 18:40",
      status: "used",
      used_in_note: 'Dùng trong bài “Một ngày ở DSUC” · TikTok 18/11',
    },
  ];

  const agents: SocialAgent[] = [
    {
      id: "scheduler",
      name: "Agent Lên lịch",
      description: "Xếp bài đã duyệt vào khung giờ, tránh trùng lịch",
      summary_line: "Xếp 3 bài vào lịch · 10 phút trước",
      status: "running",
      enabled: true,
      updated_by: "Võ Minh Thư",
      updated_at: "12/11/2026",
      channels: ["facebook", "instagram", "x", "threads", "linkedin"],
      llm_model: "gpt-4.1",
      tone: "Chuyên nghiệp, súc tích",
      language: "Tiếng Việt",
      rules: "Không xếp 2 bài cùng kênh cách nhau dưới 4 giờ. Ưu tiên khung 12:00 và 19:00–20:00 cho sinh viên.",
      window_start: "07:00",
      window_end: "22:30",
      active_days: ["T2", "T3", "T4", "T5", "T6", "T7", "CN"],
      require_approval: true,
      auto_retry: true,
      notify_on_error: true,
      auto_shorten_caption: false,
      logs: [
        { id: "al-s1", at: "18/11 10:31", text: 'Xếp “Teaser: Superteam VN sắp đến DUT” vào CN 22/11 · 19:00', status: "approved" },
        { id: "al-s2", at: "17/11 15:05", text: 'Xếp “Ảnh recap Hackathon · phần 2” vào T3 17/11 · 18:00', status: "approved" },
        { id: "al-s3", at: "17/11 14:20", text: 'Xếp “Chúc mừng đội DSUC đạt giải hackathon” vào T6 20/11 · 12:00', status: "approved" },
      ],
    },
    {
      id: "publisher",
      name: "Agent Đăng bài",
      description: "Đăng đúng giờ, đúng nội dung lên từng kênh",
      summary_line: "Đăng 2 bài hôm nay · 1 lỗi hôm qua",
      status: "running",
      enabled: true,
      updated_by: "Võ Minh Thư",
      updated_at: "12/11/2026",
      channels: ["facebook", "instagram", "x", "threads", "linkedin"],
      llm_model: "gpt-4.1",
      tone: 'Thân thiện, trẻ, xưng "DSUC"',
      language: "Tiếng Việt · LinkedIn thêm tiếng Anh",
      rules: 'Tối đa 2 bài/kênh/ngày. Bài sự kiện luôn kèm link Luma, bài hackathon kèm link superteam.fun/earn. Không gắn thẻ cá nhân khi chưa được đồng ý. Hashtag: #DSUC #Solana #SuperteamVN.',
      window_start: "07:00",
      window_end: "22:30",
      active_days: ["T2", "T3", "T4", "T5", "T6", "T7", "CN"],
      require_approval: true,
      auto_retry: true,
      notify_on_error: true,
      auto_shorten_caption: false,
      logs: [
        { id: "al-p1", at: "17/11 09:05", text: 'Đăng “Recap hackathon P1” lên X', status: "published" },
        { id: "al-p2", at: "17/11 09:00", text: 'Đăng “Recap hackathon P1” lên Facebook', status: "published" },
        { id: "al-p3", at: "16/11 09:10", text: 'Thử lại lần 3 “Ra mắt Solana 101” · LinkedIn trả 401', status: "failed" },
        { id: "al-p4", at: "16/11 09:00", text: "Kiểm tra media 4 bài tuần này: đạt", status: "approved" },
        { id: "al-p5", at: "14/11 19:04", text: "Nén ảnh 9,6 MB → 6,1 MB, đăng lại Instagram", status: "published" },
      ],
    },
    {
      id: "reporter",
      name: "Agent Báo cáo",
      description: "Tổng hợp lượt xem, tương tác mỗi tuần",
      summary_line: "Báo cáo tuần · CN 21:00",
      status: "running",
      enabled: true,
      updated_by: "Võ Minh Thư",
      updated_at: "12/11/2026",
      channels: ["facebook", "instagram", "x", "threads", "linkedin"],
      llm_model: "gemini-2.5-pro",
      tone: "Chuyên nghiệp, súc tích",
      language: "Tiếng Việt",
      rules: "Tổng hợp lượt tiếp cận, tương tác và tỉ lệ bấm link Luma/Academy lúc 21:00 Chủ nhật hàng tuần.",
      window_start: "08:00",
      window_end: "22:00",
      active_days: ["CN"],
      require_approval: false,
      auto_retry: true,
      notify_on_error: true,
      auto_shorten_caption: false,
      logs: [
        { id: "al-r1", at: "15/11 21:00", text: "Xuất báo cáo tuần 46 · 5 kênh · 23 bài đã đăng", status: "published" },
        { id: "al-r2", at: "08/11 21:00", text: "Xuất báo cáo tuần 45 · 5 kênh · 19 bài đã đăng", status: "published" },
      ],
    },
  ];

  const channels: SocialWorkspace["channels"] = [
    {
      key: "facebook",
      name: "Facebook",
      account_name: "DSUC – DUT Superteam University Club",
      account_subtitle: "Fanpage · kết nối bởi Võ Minh Thư",
      status: "connected",
      token_label: "Còn 41 ngày · hết hạn 28/12",
      token_tone: "normal",
      last_posted_at: "17/11 · 09:00",
    },
    {
      key: "x",
      name: "X",
      account_name: "@dsuc_dut",
      account_subtitle: "Tài khoản · Lê Thu Hà",
      status: "connected",
      token_label: "Không hết hạn",
      token_tone: "normal",
      last_posted_at: "17/11 · 09:05",
    },
    {
      key: "instagram",
      name: "Instagram",
      account_name: "@dsuc.dut",
      account_subtitle: "Business · qua Facebook",
      status: "expiring",
      token_label: "Còn 3 ngày · hết hạn 20/11",
      token_tone: "warning",
      last_posted_at: "14/11 · 19:04",
    },
    {
      key: "tiktok",
      name: "TikTok",
      account_name: null,
      account_subtitle: "Chưa có tài khoản nào",
      status: "not_connected",
      token_label: "—",
      token_tone: "normal",
      last_posted_at: null,
    },
    {
      key: "linkedin",
      name: "LinkedIn",
      account_name: "DSUC",
      account_subtitle: "Trang công ty · Nguyễn Gia Bảo",
      status: "disconnected",
      token_label: "Bị thu hồi 16/11",
      token_tone: "danger",
      last_posted_at: "10/11 · 12:00",
      pending_error_post_title: "Ra mắt Solana 101",
      revoked_date: "16/11",
    },
    {
      key: "threads",
      name: "Threads",
      account_name: "@dsuc.dut",
      account_subtitle: "Dùng chung với Instagram",
      status: "connected",
      token_label: "Còn 41 ngày · hết hạn 28/12",
      token_tone: "normal",
      last_posted_at: "15/11 · 20:00",
    },
  ];

  const approval_history: SocialWorkspace["approval_history"] = [
    { id: "ah-1", kind: "post", target_id: "post-recap-p2", title: "Recap Hackathon Đà Nẵng · phần 2", approved_by_name: "Trần Minh Khoa", approved_by_role: "Chủ nhiệm", approved_at: "17/11 15:02" },
    { id: "ah-2", kind: "post", target_id: "post-teaser-superteam", title: "Teaser: Superteam VN sắp đến DUT", approved_by_name: "Võ Minh Thư", approved_by_role: "Trưởng ban Media", approved_at: "18/11 10:30" },
    { id: "ah-3", kind: "plan", target_id: "plan-spotlight", title: "Kế hoạch: Chân dung thành viên", approved_by_name: "Lê Quang Vinh", approved_by_role: "Phó Chủ nhiệm", approved_at: "31/10 21:45" },
  ];

  return {
    reference_date: "2026-11-17",
    reference_label: "Thứ Ba, 17/11/2026",
    next_publish_label: "18:00 hôm nay",
    emergency_paused: false,
    emergency_pause_reason: null,
    published_month_count: 23,
    plans,
    posts,
    submissions,
    media,
    agents,
    channels,
    approval_history,
  };
}

let memoryStore: SocialWorkspace | null = null;

function hasLocalStorage(): boolean {
  try {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
  } catch {
    return false;
  }
}

export function loadMockSocialWorkspace(): SocialWorkspace {
  if (hasLocalStorage()) {
    try {
      const raw = window.localStorage.getItem(MOCK_SOCIAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SocialWorkspace;
        if (parsed && Array.isArray(parsed.plans) && Array.isArray(parsed.posts) && Array.isArray(parsed.agents)) {
          memoryStore = parsed;
          return parsed;
        }
      }
    } catch {
      // Fallback to seed below.
    }
  }
  if (!memoryStore) {
    memoryStore = createInitialWorkspace();
  }
  saveMockSocialWorkspace(memoryStore);
  return memoryStore;
}

function saveMockSocialWorkspace(ws: SocialWorkspace): SocialWorkspace {
  memoryStore = ws;
  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(MOCK_SOCIAL_STORAGE_KEY, JSON.stringify(ws));
    } catch {
      // Ignore storage quota issues in private mode.
    }
  }
  return ws;
}

export function resetMockSocialStore() {
  memoryStore = null;
  if (hasLocalStorage()) {
    try {
      window.localStorage.removeItem(MOCK_SOCIAL_STORAGE_KEY);
    } catch {
      // Ignore.
    }
  }
}

function nowShortStamp(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${dd}/${mm} · ${hh}:${mi}`;
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function mockCreatePlan(input: SocialPlanInput, actor: SocialActor): SocialPlan {
  const ws = loadMockSocialWorkspace();
  if (!input.title.trim()) throw new ApiError(422, "invalid_title", "Tên kế hoạch không được để trống.", "title");
  if (!input.channels.length) throw new ApiError(422, "invalid_channels", "Chọn ít nhất một kênh.", "channels");
  const plan: SocialPlan = {
    id: `plan-${Date.now()}`,
    title: input.title.trim(),
    goal: input.goal.trim() || "Mục tiêu truyền thông CLB",
    start_date: input.start_date || "2026-11-25",
    end_date: input.end_date || "2026-12-10",
    channels: input.channels,
    owner: { id: "u-self", name: actor.name, initials: actor.initials, role_label: actor.role_label },
    members: [{ id: "u-self", name: actor.name, initials: actor.initials, role_label: actor.role_label }],
    event_url: input.event_url?.trim() || null,
    status: "draft",
    created_at: nowShortStamp(),
    events: [
      { id: `ev-${Date.now()}`, kind: "created", actor_name: actor.name, summary: `${actor.name} tạo kế hoạch (Nháp)`, at: nowShortStamp() },
    ],
  };
  saveMockSocialWorkspace({ ...ws, plans: [plan, ...ws.plans] });
  return plan;
}

export function mockUpdatePlan(id: string, patch: Partial<SocialPlanInput>, actor: SocialActor): SocialPlan {
  const ws = loadMockSocialWorkspace();
  const idx = ws.plans.findIndex((p) => p.id === id);
  if (idx < 0) throw new ApiError(404, "not_found", "Không tìm thấy kế hoạch.");
  const current = ws.plans[idx];
  const updated: SocialPlan = {
    ...current,
    title: patch.title !== undefined ? patch.title.trim() || current.title : current.title,
    goal: patch.goal !== undefined ? patch.goal.trim() : current.goal,
    start_date: patch.start_date ?? current.start_date,
    end_date: patch.end_date ?? current.end_date,
    channels: patch.channels && patch.channels.length > 0 ? patch.channels : current.channels,
    event_url: patch.event_url !== undefined ? (patch.event_url?.trim() || null) : current.event_url,
    events: [
      { id: `ev-${Date.now()}`, kind: "updated", actor_name: actor.name, summary: `${actor.name} cập nhật kế hoạch`, at: nowShortStamp() },
      ...current.events,
    ],
  };
  const nextPlans = [...ws.plans];
  nextPlans[idx] = updated;
  saveMockSocialWorkspace({ ...ws, plans: nextPlans });
  return updated;
}

export function mockSubmitPlan(id: string, actor: SocialActor): SocialPlan {
  const ws = loadMockSocialWorkspace();
  const idx = ws.plans.findIndex((p) => p.id === id);
  if (idx < 0) throw new ApiError(404, "not_found", "Không tìm thấy kế hoạch.");
  const current = ws.plans[idx];
  const stamp = nowShortStamp();
  const updated: SocialPlan = {
    ...current,
    status: "pending_review",
    submitted_at: `Gửi ${stamp}`,
    events: [
      { id: `ev-${Date.now()}`, kind: "submitted", actor_name: actor.name, summary: `${actor.name} gửi duyệt`, at: stamp },
      ...current.events,
    ],
  };
  const nextPlans = [...ws.plans];
  nextPlans[idx] = updated;
  saveMockSocialWorkspace({ ...ws, plans: nextPlans });
  return updated;
}

export function mockReviewPlan(id: string, decision: "approve" | "changes_requested", note: string, actor: SocialActor): SocialPlan {
  const ws = loadMockSocialWorkspace();
  const idx = ws.plans.findIndex((p) => p.id === id);
  if (idx < 0) throw new ApiError(404, "not_found", "Không tìm thấy kế hoạch.");
  if (decision === "changes_requested" && !note.trim()) {
    throw new ApiError(422, "note_required", "Vui lòng nhập ghi chú khi yêu cầu sửa.", "note");
  }
  const current = ws.plans[idx];
  const stamp = nowShortStamp();
  const updated: SocialPlan = {
    ...current,
    status: decision === "approve" ? "approved" : "changes_requested",
    review_feedback: decision === "changes_requested"
      ? { by_name: actor.name, by_initials: actor.initials, by_role: actor.role_label, at: stamp, note: note.trim() }
      : null,
    approved_by: decision === "approve" ? { name: actor.name, role: actor.role_label, at: stamp } : current.approved_by,
    events: [
      {
        id: `ev-${Date.now()}`,
        kind: decision === "approve" ? "approved" : "changes_requested",
        actor_name: actor.name,
        actor_role: actor.role_label,
        summary: decision === "approve" ? `${actor.name} đã duyệt kế hoạch` : `${actor.name} yêu cầu sửa`,
        at: stamp,
        note: note.trim() || null,
      },
      ...current.events,
    ],
  };
  const nextPlans = [...ws.plans];
  nextPlans[idx] = updated;
  const nextHistory = decision === "approve"
    ? [{ id: `ah-${Date.now()}`, kind: "plan" as const, target_id: id, title: `Kế hoạch: ${current.title}`, approved_by_name: actor.name, approved_by_role: actor.role_label, approved_at: stamp }, ...ws.approval_history]
    : ws.approval_history;
  saveMockSocialWorkspace({ ...ws, plans: nextPlans, approval_history: nextHistory });
  return updated;
}

export function mockSavePost(id: string | null, input: SocialPostInput, actor: SocialActor, submitForReview = false): SocialPost {
  const ws = loadMockSocialWorkspace();
  if (!input.title.trim()) throw new ApiError(422, "invalid_title", "Tiêu đề bài đăng không được để trống.", "title");
  if (!input.channels.length) throw new ApiError(422, "invalid_channels", "Chọn ít nhất một kênh đăng.", "channels");
  const plan = input.plan_id ? ws.plans.find((p) => p.id === input.plan_id) ?? null : null;
  const selectedMedia = ws.media.filter((m) => input.media_ids.includes(m.id));
  const stamp = nowShortStamp();

  if (!id || id === "new") {
    const created: SocialPost = {
      id: `post-${Date.now()}`,
      title: input.title.trim(),
      plan_id: plan?.id ?? null,
      plan_title: plan?.title ?? null,
      channels: input.channels,
      primary_channel: input.channels[0],
      status: submitForReview ? "pending_review" : "draft",
      scheduled_date: input.scheduled_date || "2026-11-24",
      scheduled_time: input.scheduled_time || "19:00",
      auto_schedule: input.auto_schedule,
      caption_shared: input.caption_shared,
      caption_overrides: input.caption_overrides,
      media: selectedMedia,
      author: { id: "u-self", name: actor.name, initials: actor.initials, role_label: actor.role_label },
      submitted_at: submitForReview ? `Gửi ${stamp}` : null,
      agent_checks: [
        { id: `chk-${Date.now()}-1`, status: "pass", text: "Độ dài caption phù hợp các kênh đã chọn" },
        { id: `chk-${Date.now()}-2`, status: "pass", text: "Không trùng giờ với bài khác" },
      ],
      history: [
        { id: `h-${Date.now()}`, kind: "edit", text: submitForReview ? `${actor.name} soạn bài, gửi duyệt` : `${actor.name} tạo bản nháp`, at: stamp },
      ],
    };
    saveMockSocialWorkspace({ ...ws, posts: [created, ...ws.posts] });
    return created;
  }

  const idx = ws.posts.findIndex((p) => p.id === id);
  if (idx < 0) throw new ApiError(404, "not_found", "Không tìm thấy bài đăng.");
  const current = ws.posts[idx];
  const updated: SocialPost = {
    ...current,
    title: input.title.trim(),
    plan_id: plan?.id ?? null,
    plan_title: plan?.title ?? null,
    channels: input.channels,
    primary_channel: input.channels[0],
    scheduled_date: input.scheduled_date,
    scheduled_time: input.scheduled_time,
    auto_schedule: input.auto_schedule,
    caption_shared: input.caption_shared,
    caption_overrides: input.caption_overrides,
    media: selectedMedia,
    status: submitForReview ? "pending_review" : current.status,
    submitted_at: submitForReview ? `Gửi ${stamp}` : current.submitted_at,
    history: [
      { id: `h-${Date.now()}`, kind: "edit", text: submitForReview ? `${actor.name} cập nhật và gửi duyệt` : `${actor.name} lưu thay đổi`, at: stamp },
      ...current.history,
    ],
  };
  const nextPosts = [...ws.posts];
  nextPosts[idx] = updated;
  saveMockSocialWorkspace({ ...ws, posts: nextPosts });
  return updated;
}

export function mockUnschedulePost(id: string, actor: SocialActor): SocialPost {
  const ws = loadMockSocialWorkspace();
  const idx = ws.posts.findIndex((p) => p.id === id);
  if (idx < 0) throw new ApiError(404, "not_found", "Không tìm thấy bài đăng.");
  const current = ws.posts[idx];
  const updated: SocialPost = {
    ...current,
    status: "draft",
    history: [
      { id: `h-${Date.now()}`, kind: "edit", text: `${actor.name} huỷ lên lịch · chuyển về Nháp`, at: nowShortStamp() },
      ...current.history,
    ],
  };
  const nextPosts = [...ws.posts];
  nextPosts[idx] = updated;
  saveMockSocialWorkspace({ ...ws, posts: nextPosts });
  return updated;
}

export function mockReschedulePost(
  id: string,
  newDate: string,
  newTime: string,
  actor: SocialActor,
  isApprover: boolean,
): { post: SocialPost; movedToPending: boolean } {
  const ws = loadMockSocialWorkspace();
  const idx = ws.posts.findIndex((p) => p.id === id);
  if (idx < 0) throw new ApiError(404, "not_found", "Không tìm thấy bài đăng.");
  const current = ws.posts[idx];

  if (current.status === "published" || current.status === "publishing" || current.status === "failed") {
    throw new ApiError(409, "post_locked", "Bài đã đăng, đang đăng hoặc đang lỗi không thể kéo đổi giờ.");
  }
  if (current.status === "scheduled" && !isApprover) {
    throw new ApiError(403, "approver_only", "Chỉ Chủ nhiệm, Phó Chủ nhiệm hoặc Trưởng ban Media mới được đổi giờ bài đã lên lịch.");
  }

  // Validate against reference "now" (2026-11-17 15:00 in mock) and publisher active window.
  if (newDate < ws.reference_date || (newDate === ws.reference_date && parseMinutes(newTime) < parseMinutes("15:00"))) {
    throw new ApiError(422, "past_time", "Không thể thả bài vào thời điểm trong quá khứ.");
  }
  const publisher = ws.agents.find((a) => a.id === "publisher");
  const startMin = parseMinutes(publisher?.window_start ?? "07:00");
  const endMin = parseMinutes(publisher?.window_end ?? "22:30");
  const targetMin = parseMinutes(newTime);
  if (targetMin < startMin || targetMin > endMin) {
    throw new ApiError(
      422,
      "outside_window",
      `Ngoài khung giờ đăng của agent (${publisher?.window_start ?? "07:00"}–${publisher?.window_end ?? "22:30"}).`,
    );
  }

  const movedToPending = current.status === "scheduled" && Boolean(publisher?.require_approval);
  const oldLabel = `${current.scheduled_date.slice(8, 10)}/${current.scheduled_date.slice(5, 7)} ${current.scheduled_time}`;
  const newLabel = `${newDate.slice(8, 10)}/${newDate.slice(5, 7)} ${newTime}`;
  const stamp = nowShortStamp();
  const updated: SocialPost = {
    ...current,
    scheduled_date: newDate,
    scheduled_time: newTime,
    status: movedToPending ? "pending_review" : current.status,
    submitted_at: movedToPending ? `Đổi giờ ${stamp}` : current.submitted_at,
    history: [
      {
        id: `h-${Date.now()}`,
        kind: "schedule",
        text: `${actor.name} đổi giờ đăng: ${oldLabel} → ${newLabel}${movedToPending ? " (chuyển về Chờ duyệt)" : ""}`,
        at: stamp,
      },
      ...current.history,
    ],
  };
  const nextPosts = [...ws.posts];
  nextPosts[idx] = updated;
  saveMockSocialWorkspace({ ...ws, posts: nextPosts });
  return { post: updated, movedToPending };
}

export function mockReviewPost(id: string, decision: "approve" | "changes_requested", note: string, actor: SocialActor): SocialPost {
  const ws = loadMockSocialWorkspace();
  const idx = ws.posts.findIndex((p) => p.id === id);
  if (idx < 0) throw new ApiError(404, "not_found", "Không tìm thấy bài đăng.");
  if (decision === "changes_requested" && !note.trim()) {
    throw new ApiError(422, "note_required", "Vui lòng nhập ghi chú khi yêu cầu sửa.", "note");
  }
  const current = ws.posts[idx];
  const stamp = nowShortStamp();
  const updated: SocialPost = {
    ...current,
    status: decision === "approve" ? "scheduled" : "changes_requested",
    review_note: decision === "changes_requested" ? note.trim() : null,
    approved_by: decision === "approve" ? { name: actor.name, role: actor.role_label, at: stamp } : current.approved_by,
    history: [
      {
        id: `h-${Date.now()}`,
        kind: decision === "approve" ? "approve" : "changes",
        text: decision === "approve"
          ? `Đã duyệt bởi ${actor.name} · ${actor.role_label}`
          : `${actor.name} yêu cầu sửa: ${note.trim()}`,
        at: stamp,
      },
      ...current.history,
    ],
  };
  const nextPosts = [...ws.posts];
  nextPosts[idx] = updated;
  const nextHistory = decision === "approve"
    ? [{ id: `ah-${Date.now()}`, kind: "post" as const, target_id: id, title: current.title, approved_by_name: actor.name, approved_by_role: actor.role_label, approved_at: stamp }, ...ws.approval_history]
    : ws.approval_history;
  saveMockSocialWorkspace({ ...ws, posts: nextPosts, approval_history: nextHistory });
  return updated;
}

export function mockBatchApprove(items: Array<{ kind: "plan" | "post"; id: string }>, actor: SocialActor): number {
  let count = 0;
  for (const item of items) {
    if (item.kind === "plan") {
      mockReviewPlan(item.id, "approve", "", actor);
      count += 1;
    } else {
      mockReviewPost(item.id, "approve", "", actor);
      count += 1;
    }
  }
  return count;
}

export function mockCreateSubmission(input: SocialSubmissionInput, actor: SocialActor): SocialSubmission {
  const ws = loadMockSocialWorkspace();
  if (!input.files.length) throw new ApiError(422, "files_required", "Vui lòng chọn ít nhất một tệp ảnh hoặc video.");
  if (!input.brief.trim()) throw new ApiError(422, "brief_required", "Vui lòng viết brief ngắn cho agent.", "brief");
  const plan = ws.plans.find((p) => p.id === input.plan_id);
  if (!plan) throw new ApiError(422, "plan_required", "Vui lòng chọn kế hoạch.", "plan_id");
  const post = input.post_id ? ws.posts.find((p) => p.id === input.post_id) ?? null : null;
  const stamp = nowShortStamp();

  const imgCount = input.files.filter((f) => f.kind === "image").length;
  const vidCount = input.files.filter((f) => f.kind === "video").length;
  const summaryParts: string[] = [];
  if (imgCount > 0) summaryParts.push(`${imgCount} ảnh`);
  if (vidCount > 0) summaryParts.push(`${vidCount} video`);

  const createdAssets: SocialMediaAsset[] = input.files.map((file, i) => ({
    id: `m-${Date.now()}-${i}`,
    name: file.name,
    kind: file.kind,
    dimensions: file.kind === "image" ? "1080×1350" : undefined,
    duration: file.kind === "video" ? "0:30" : undefined,
    size_label: file.size_label,
    url: file.url ?? null,
    uploaded_by: actor.name,
    uploaded_at: stamp,
    usage_count: 0,
    usage_status: "processing",
  }));

  const submission: SocialSubmission = {
    id: `sub-${Date.now()}`,
    title: input.files.length === 1 ? input.files[0].name : `${input.files[0].name.replace(/\.[^.]+$/, "")} · ${summaryParts.join(", ")}`,
    summary: summaryParts.join(", "),
    plan_id: plan.id,
    plan_title: plan.title,
    post_id: post?.id ?? null,
    post_title: post?.title ?? null,
    media_kind: imgCount > 0 && vidCount > 0 ? "mixed" : vidCount > 0 ? "video" : "image",
    brief: input.brief.trim(),
    needed_before: input.needed_before.trim() || "Trong tuần này",
    submitted_by: { id: "u-self", name: actor.name, initials: actor.initials, role_label: actor.role_label },
    submitted_at: stamp,
    status: "processing",
  };

  saveMockSocialWorkspace({
    ...ws,
    submissions: [submission, ...ws.submissions],
    media: [...createdAssets, ...ws.media],
  });
  return submission;
}

export function mockUpdateAgent(id: SocialAgentId, patch: SocialAgentConfigPatch, actor: SocialActor): SocialAgent {
  const ws = loadMockSocialWorkspace();
  const idx = ws.agents.findIndex((a) => a.id === id);
  if (idx < 0) throw new ApiError(404, "not_found", "Không tìm thấy agent.");
  const current = ws.agents[idx];
  const enabled = patch.enabled !== undefined ? patch.enabled : current.enabled;
  const stamp = nowShortStamp();
  const updated: SocialAgent = {
    ...current,
    ...patch,
    enabled,
    status: enabled ? "running" : "paused",
    updated_by: actor.name,
    updated_at: stamp,
    logs: [
      { id: `al-${Date.now()}`, at: stamp, text: `${actor.name} cập nhật cấu hình ${current.name}`, status: enabled ? "running" : "paused" },
      ...current.logs,
    ],
  };
  const nextAgents = [...ws.agents];
  nextAgents[idx] = updated;
  const anyRunning = nextAgents.some((a) => a.status === "running");
  saveMockSocialWorkspace({ ...ws, agents: nextAgents, emergency_paused: anyRunning ? false : ws.emergency_paused });
  return updated;
}

export function mockEmergencyPauseAll(reason: string, actor: SocialActor): SocialWorkspace {
  if (!reason.trim()) throw new ApiError(422, "reason_required", "Vui lòng nhập lý do tạm dừng khẩn cấp.", "reason");
  const ws = loadMockSocialWorkspace();
  const stamp = nowShortStamp();
  const nextAgents = ws.agents.map((a) => ({
    ...a,
    enabled: false,
    status: "paused" as const,
    updated_by: actor.name,
    updated_at: stamp,
    logs: [
      { id: `al-${Date.now()}-${a.id}`, at: stamp, text: `Tạm dừng khẩn cấp bởi ${actor.name}: ${reason.trim()}`, status: "paused" as const },
      ...a.logs,
    ],
  }));
  return saveMockSocialWorkspace({
    ...ws,
    emergency_paused: true,
    emergency_pause_reason: reason.trim(),
    agents: nextAgents,
  });
}

export function mockResumeAllAgents(catchUpMissed: boolean, actor: SocialActor): SocialWorkspace {
  const ws = loadMockSocialWorkspace();
  const stamp = nowShortStamp();
  const nextAgents = ws.agents.map((a) => ({
    ...a,
    enabled: true,
    status: "running" as const,
    updated_by: actor.name,
    updated_at: stamp,
    logs: [
      {
        id: `al-${Date.now()}-${a.id}`,
        at: stamp,
        text: `${actor.name} bật lại agent${catchUpMissed ? " (đăng bù bài lỡ giờ)" : " (giữ nguyên lịch tiếp theo)"}`,
        status: "running" as const,
      },
      ...a.logs,
    ],
  }));
  return saveMockSocialWorkspace({
    ...ws,
    emergency_paused: false,
    emergency_pause_reason: null,
    agents: nextAgents,
  });
}

export function mockConnectOrRenewChannel(key: SocialChannelKey, accountName: string | undefined, actor: SocialActor): SocialWorkspace {
  const ws = loadMockSocialWorkspace();
  const idx = ws.channels.findIndex((c) => c.key === key);
  if (idx < 0) throw new ApiError(404, "not_found", "Không tìm thấy kênh.");
  const current = ws.channels[idx];
  const meta = SOCIAL_CHANNELS_META[key];
  const nextChannels = [...ws.channels];
  nextChannels[idx] = {
    ...current,
    account_name: accountName?.trim() || current.account_name || `@dsuc_${key}`,
    account_subtitle: `Kết nối bởi ${actor.name}`,
    status: "connected",
    token_label: key === "x" ? "Không hết hạn" : "Còn 60 ngày · gia hạn mới",
    token_tone: "normal",
    pending_error_post_title: null,
    revoked_date: null,
  };
  // Also auto-add channel to publisher if reconnecting
  const nextAgents = ws.agents.map((a) =>
    a.id === "publisher" && !a.channels.includes(key) ? { ...a, channels: [...a.channels, key] } : a,
  );
  // Clear error state on failed posts for this channel if desired? Keep history clean; move failed post back to scheduled.
  const stamp = nowShortStamp();
  const nextPosts = ws.posts.map((p) =>
    p.status === "failed" && p.channels.includes(key)
      ? {
          ...p,
          status: "scheduled" as const,
          error_message: null,
          history: [
            { id: `h-${Date.now()}`, kind: "agent" as const, text: `${meta.label} đã kết nối lại · xếp hàng đăng lại`, at: stamp },
            ...p.history,
          ],
        }
      : p,
  );
  return saveMockSocialWorkspace({ ...ws, channels: nextChannels, agents: nextAgents, posts: nextPosts });
}

export function mockDisconnectChannel(key: SocialChannelKey, actor: SocialActor): SocialWorkspace {
  const ws = loadMockSocialWorkspace();
  const idx = ws.channels.findIndex((c) => c.key === key);
  if (idx < 0) throw new ApiError(404, "not_found", "Không tìm thấy kênh.");
  const current = ws.channels[idx];
  const meta = SOCIAL_CHANNELS_META[key];
  const stamp = nowShortStamp();
  const nextChannels = [...ws.channels];
  nextChannels[idx] = {
    ...current,
    status: "disconnected",
    token_label: `Ngắt bởi ${actor.name}`,
    token_tone: "danger",
    revoked_date: stamp.slice(0, 5),
  };
  // Per Figma 79:1444 footer note: scheduled posts on that channel revert to Draft.
  const nextPosts = ws.posts.map((p) =>
    p.status === "scheduled" && p.channels.includes(key)
      ? {
          ...p,
          status: "draft" as const,
          history: [
            { id: `h-${Date.now()}-${p.id}`, kind: "edit" as const, text: `Chuyển về Nháp do ngắt kết nối ${meta.label}`, at: stamp },
            ...p.history,
          ],
        }
      : p,
  );
  return saveMockSocialWorkspace({ ...ws, channels: nextChannels, posts: nextPosts });
}

const VN_DAY_LABELS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;

function addDaysIso(isoDate: string, days: number): string {
  const parts = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(parts[0] ?? 2026, (parts[1] ?? 1) - 1, (parts[2] ?? 1) + days));
  return dt.toISOString().slice(0, 10);
}

function dayLabelForIso(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(parts[0] ?? 2026, (parts[1] ?? 1) - 1, parts[2] ?? 1));
  return VN_DAY_LABELS[dt.getUTCDay()] ?? "T2";
}

function maybeMockLlmError() {
  if (!hasLocalStorage()) return;
  try {
    const mode = window.localStorage.getItem("dsuc.mockSocialLlmError");
    if (mode === "503" || mode === "llm_not_configured") {
      throw new ApiError(503, "llm_not_configured", "Chưa cấu hình khóa API cho Social LLM trên máy chủ (SOCIAL_LLM_API_KEY).");
    }
    if (mode === "502" || mode === "llm_upstream_error") {
      throw new ApiError(502, "llm_upstream_error", "Không kết nối được dịch vụ LLM. Thử lại sau ít phút.");
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
  }
}

export function mockDraftCaption(input: SocialDraftCaptionInput, actor: SocialActor): SocialDraftCaptionResult {
  const ws = loadMockSocialWorkspace();
  const publisher = ws.agents.find((a) => a.id === "publisher");
  if (!publisher) throw new ApiError(404, "not_found", "Không tìm thấy cấu hình agent.");
  if (ws.emergency_paused || !publisher.enabled) {
    throw new ApiError(409, "agent_paused", `${publisher.name} đang tạm dừng. Bật lại agent trước khi tạo gợi ý.`);
  }
  const brief = input.brief.trim();
  if (!brief) {
    throw new ApiError(422, "invalid_field", "Vui lòng nhập brief ngắn để AI soạn caption.", "brief");
  }
  if (!input.channels.length) {
    throw new ApiError(422, "invalid_channels", "Chọn ít nhất một kênh.", "channels");
  }
  maybeMockLlmError();

  const plan = input.plan_id ? ws.plans.find((p) => p.id === input.plan_id) ?? null : null;
  const heading = input.title?.trim() ? `${input.title.trim()} — ` : "";
  const linkLine = plan?.event_url ? `\n\nĐăng ký / xem chi tiết: ${plan.event_url.replace(/^https?:\/\//, "")}` : "";
  const improvedPrefix = input.existing_caption?.trim() ? "Bản hoàn thiện từ nháp: " : "";
  const captionShared = `${improvedPrefix}${heading}${brief}${linkLine}\n\n#DSUC #Solana #SuperteamVN`;

  const captionOverrides: Partial<Record<SocialChannelKey, string>> = {};
  if (input.channels.includes("x")) {
    const rawX = `${heading}${brief} #DSUC #Solana`;
    captionOverrides.x = rawX.length > 260 ? `${rawX.slice(0, 257).trimEnd()}...` : rawX;
  }
  if (input.channels.includes("instagram")) {
    captionOverrides.instagram = `${heading}${brief}${plan?.event_url ? " Link đăng ký ở bio nhé!" : ""} #DSUC #Solana #SuperteamVN`;
  }
  if (input.channels.includes("linkedin")) {
    captionOverrides.linkedin = `[DSUC · DUT Superteam University Club]\n${heading}${brief}${linkLine}\n\n#DSUC #Solana #Web3Vietnam #SuperteamVN`;
  }

  const checks: SocialDraftCaptionResult["checks"] = [
    { id: "llm-chk-1", status: "pass", text: `Đã soạn theo giọng văn ${publisher.tone}` },
    ...(input.channels.includes("x")
      ? [{ id: "llm-chk-2", status: "pass" as const, text: `Đã tách bản rút gọn cho X (${(captionOverrides.x ?? "").length}/280 ký tự)` }]
      : []),
    ...(plan?.event_url
      ? [{ id: "llm-chk-3", status: "pass" as const, text: `Đã kèm link từ kế hoạch: ${plan.event_url.replace(/^https?:\/\//, "")}` }]
      : []),
  ];

  const stamp = nowShortStamp();
  const nextAgents = ws.agents.map((a) =>
    a.id === "publisher"
      ? {
          ...a,
          logs: [
            {
              id: `al-draft-${Date.now()}`,
              at: stamp,
              text: `${actor.name} dùng ${publisher.llm_model} soạn caption cho ${input.channels.map((c) => SOCIAL_CHANNELS_META[c].label).join(", ")}`,
              status: "running" as const,
            },
            ...a.logs,
          ],
        }
      : a,
  );
  saveMockSocialWorkspace({ ...ws, agents: nextAgents });

  return {
    caption_shared: captionShared,
    caption_overrides: captionOverrides,
    checks,
    model: publisher.llm_model,
  };
}

export function mockSuggestSchedule(input: SocialSuggestScheduleInput, actor: SocialActor): SocialSuggestScheduleResult {
  const ws = loadMockSocialWorkspace();
  const scheduler = ws.agents.find((a) => a.id === "scheduler");
  if (!scheduler) throw new ApiError(404, "not_found", "Không tìm thấy cấu hình agent.");
  if (ws.emergency_paused || !scheduler.enabled) {
    throw new ApiError(409, "agent_paused", `${scheduler.name} đang tạm dừng. Bật lại agent trước khi tạo gợi ý.`);
  }
  if (!input.channels.length) {
    throw new ApiError(422, "invalid_channels", "Chọn ít nhất một kênh.", "channels");
  }

  const startMin = parseMinutes(scheduler.window_start);
  const endMin = parseMinutes(scheduler.window_end);
  const preferredTimes = ["19:00", "12:00", "20:00", "09:00", "17:30", "15:00"].filter((t) => {
    const m = parseMinutes(t);
    return m >= startMin && m <= endMin;
  });
  const times = preferredTimes.length > 0 ? preferredTimes : [scheduler.window_start];
  const baseDate = input.preferred_date && input.preferred_date >= ws.reference_date ? input.preferred_date : ws.reference_date;
  const activeSet = new Set(scheduler.active_days.length > 0 ? scheduler.active_days : VN_DAY_LABELS);
  const blockingPosts = ws.posts.filter((p) => p.status === "scheduled" || p.status === "pending_review" || p.status === "publishing");

  let chosen: { scheduled_date: string; scheduled_time: string } | null = null;
  for (let offset = 0; offset < 14 && !chosen; offset++) {
    const date = addDaysIso(baseDate, offset);
    if (!activeSet.has(dayLabelForIso(date))) continue;
    for (const time of times) {
      if (date === ws.reference_date && parseMinutes(time) <= parseMinutes("15:30")) continue;
      const slotMin = parseMinutes(time);
      const conflict = blockingPosts.some((p) => {
        if (p.scheduled_date !== date) return false;
        const overlaps = p.channels.some((ch) => input.channels.includes(ch));
        if (!overlaps) return false;
        return Math.abs(parseMinutes(p.scheduled_time) - slotMin) < 240;
      });
      if (!conflict) {
        chosen = { scheduled_date: date, scheduled_time: time };
        break;
      }
    }
  }
  if (!chosen) {
    chosen = { scheduled_date: addDaysIso(baseDate, 1), scheduled_time: times[0] ?? "19:00" };
  }

  const rationale = `Khung ${chosen.scheduled_time} ngày ${chosen.scheduled_date.slice(8, 10)}/${chosen.scheduled_date.slice(5, 7)} nằm trong cửa sổ ${scheduler.window_start}–${scheduler.window_end}, tối ưu tương tác sinh viên và cách các bài cùng kênh tối thiểu 4 giờ.`;
  const stamp = nowShortStamp();
  const nextAgents = ws.agents.map((a) =>
    a.id === "scheduler"
      ? {
          ...a,
          logs: [
            {
              id: `al-sched-${Date.now()}`,
              at: stamp,
              text: `Gợi ý lịch ${chosen.scheduled_date} · ${chosen.scheduled_time} cho ${actor.name} (llm)`,
              status: "approved" as const,
            },
            ...a.logs,
          ],
        }
      : a,
  );
  saveMockSocialWorkspace({ ...ws, agents: nextAgents });

  return {
    scheduled_date: chosen.scheduled_date,
    scheduled_time: chosen.scheduled_time,
    rationale,
    source: "llm",
    model: scheduler.llm_model,
  };
}

function maybeMockOAuthError() {
  if (!hasLocalStorage()) return;
  try {
    const mode = window.localStorage.getItem("dsuc.mockSocialOAuthError");
    if (mode === "503" || mode === "oauth_not_configured") {
      throw new ApiError(
        503,
        "oauth_not_configured",
        "Máy chủ chưa cấu hình OAuth cho kênh này. Bạn vẫn có thể dùng chế độ kết nối nhanh hoặc liên hệ Ban kỹ thuật.",
      );
    }
    if (mode === "502" || mode === "oauth_exchange_failed") {
      throw new ApiError(502, "oauth_exchange_failed", "Không thể đổi mã xác thực OAuth với nền tảng. Vui lòng thử kết nối lại.");
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
  }
}

export function mockStartChannelOAuth(
  key: SocialChannelKey,
  redirectUri?: string,
): SocialChannelOAuthStartResult {
  const ws = loadMockSocialWorkspace();
  if (!ws.channels.some((c) => c.key === key)) {
    throw new ApiError(404, "not_found", "Không tìm thấy kênh.");
  }
  maybeMockOAuthError();
  const state = `mock-oauth-${key}-${Date.now()}`;
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const code = `mock-code-${key}`;

  let authorizeUrl: string;
  if (redirectUri?.trim()) {
    try {
      const target = new URL(redirectUri.trim());
      target.searchParams.set("code", code);
      target.searchParams.set("state", state);
      authorizeUrl = target.toString();
    } catch {
      throw new ApiError(422, "invalid_field", "redirect_uri không hợp lệ.", "redirect_uri");
    }
  } else {
    authorizeUrl = `https://social.dsuc.website/channels/${encodeURIComponent(key)}/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`;
  }

  return {
    channel: key,
    authorize_url: authorizeUrl,
    state,
    expires_at: expiresAt,
  };
}

export function mockCompleteChannelOAuth(
  key: SocialChannelKey,
  payload: SocialChannelOAuthCallbackInput,
  actor: SocialActor,
): SocialWorkspace {
  const ws = loadMockSocialWorkspace();
  const idx = ws.channels.findIndex((c) => c.key === key);
  if (idx < 0) throw new ApiError(404, "not_found", "Không tìm thấy kênh.");
  if (!payload.code?.trim()) {
    throw new ApiError(422, "invalid_field", "Thiếu mã xác thực OAuth (code).", "code");
  }
  if (!payload.state?.trim()) {
    throw new ApiError(422, "invalid_oauth_state", "Thiếu trạng thái xác thực OAuth (state).", "state");
  }
  if (payload.state === "expired") {
    throw new ApiError(422, "oauth_state_expired", "Phiên xác thực OAuth đã hết hạn. Vui lòng bắt đầu kết nối lại từ trang Kết nối kênh.", "state");
  }
  if (payload.state === "invalid") {
    throw new ApiError(422, "invalid_oauth_state", "Phiên xác thực OAuth không hợp lệ hoặc không khớp tài khoản. Vui lòng bắt đầu kết nối lại.", "state");
  }
  maybeMockOAuthError();

  const current = ws.channels[idx];
  const meta = SOCIAL_CHANNELS_META[key];
  const nextChannels = [...ws.channels];
  nextChannels[idx] = {
    ...current,
    account_name: payload.account_name?.trim() || current.account_name || `@dsuc_${key}`,
    account_subtitle: `OAuth bởi ${actor.name}`,
    status: "connected",
    token_label: key === "x" ? "OAuth mã hóa · Không hết hạn" : "Còn 60 ngày · OAuth mã hóa",
    token_tone: "normal",
    pending_error_post_title: null,
    revoked_date: null,
  };

  const nextAgents = ws.agents.map((a) =>
    a.id === "publisher" && !a.channels.includes(key) ? { ...a, channels: [...a.channels, key] } : a,
  );

  const stamp = nowShortStamp();
  const nextPosts = ws.posts.map((p) =>
    p.status === "failed" && p.channels.includes(key)
      ? {
          ...p,
          status: "scheduled" as const,
          error_message: null,
          history: [
            { id: `h-oauth-${Date.now()}-${p.id}`, kind: "agent" as const, text: `${meta.label} đã xác thực OAuth · xếp hàng đăng lại`, at: stamp },
            ...p.history,
          ],
        }
      : p,
  );

  return saveMockSocialWorkspace({ ...ws, channels: nextChannels, agents: nextAgents, posts: nextPosts });
}

export function mockRunPublisher(
  options: SocialPublisherRunOptions = {},
  _actor?: SocialActor,
): SocialPublisherRunReport {
  void _actor;
  const forceOutsideWindow = options.force_outside_window ?? true;
  const limit = options.limit ?? 10;
  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > 25) {
    throw new ApiError(422, "invalid_limit", "Giới hạn số bài mỗi lượt đăng phải là số nguyên từ 1 đến 25.", "limit");
  }

  const ws = loadMockSocialWorkspace();
  const checkedAt = new Date().toISOString();

  if (ws.emergency_paused) {
    return {
      skipped_reason: "emergency_paused",
      checked_at: checkedAt,
      processed: 0,
      published: 0,
      failed: 0,
      results: [],
    };
  }

  const publisher = ws.agents.find((a) => a.id === "publisher");
  if (publisher && !publisher.enabled && !forceOutsideWindow) {
    return {
      skipped_reason: "agent_disabled",
      checked_at: checkedAt,
      processed: 0,
      published: 0,
      failed: 0,
      results: [],
    };
  }

  const duePosts = ws.posts
    .filter((p) => p.status === "scheduled" && p.scheduled_date <= ws.reference_date)
    .sort((a, b) => `${a.scheduled_date} ${a.scheduled_time}`.localeCompare(`${b.scheduled_date} ${b.scheduled_time}`))
    .slice(0, limit);

  if (duePosts.length === 0) {
    return {
      skipped_reason: null,
      checked_at: checkedAt,
      processed: 0,
      published: 0,
      failed: 0,
      results: [],
    };
  }

  const channelMap = new Map(ws.channels.map((c) => [c.key, c]));
  const dueIds = new Set(duePosts.map((p) => p.id));
  const results: SocialPublisherRunItem[] = [];
  const publishedChannels = new Set<SocialChannelKey>();
  const newLogs: SocialAgent["logs"] = [];
  const stamp = nowShortStamp();
  let publishedCount = 0;
  let failedCount = 0;

  const postUpdates = new Map<string, Partial<SocialPost>>();

  for (const post of duePosts) {
    const externalIds: Partial<Record<SocialChannelKey, string | null>> = {};
    const channelErrors: string[] = [];

    for (const ch of post.channels) {
      const chRow = channelMap.get(ch);
      if (!chRow || (chRow.status !== "connected" && chRow.status !== "expiring")) {
        channelErrors.push(`${SOCIAL_CHANNELS_META[ch].label} chưa kết nối hoặc đang bị ngắt.`);
        continue;
      }
      externalIds[ch] = `mock_${ch}_${post.id.slice(0, 8)}`;
      publishedChannels.add(ch);
    }

    if (channelErrors.length === 0) {
      publishedCount += 1;
      const channelList = post.channels.map((c) => SOCIAL_CHANNELS_META[c].label).join(", ");
      postUpdates.set(post.id, {
        status: "published",
        error_message: null,
        recovered_message: null,
        history: [
          { id: `h-pub-${Date.now()}-${post.id}`, kind: "agent", text: `Agent Đăng bài đã xuất bản lên ${channelList}`, at: stamp },
          ...post.history,
        ],
      });
      newLogs.push({
        id: `al-pub-${Date.now()}-${post.id}`,
        at: stamp,
        text: `Đã đăng "${post.title}" lên ${channelList}`,
        status: "published",
      });
      results.push({
        post_id: post.id,
        title: post.title,
        status: "published",
        channels: post.channels,
        external_ids: externalIds,
        error_message: null,
      });
    } else {
      failedCount += 1;
      const summary = channelErrors.join(" · ");
      postUpdates.set(post.id, {
        status: "failed",
        error_message: summary,
        history: [
          { id: `h-fail-${Date.now()}-${post.id}`, kind: "error", text: `Đăng bài thất bại: ${summary}`, at: stamp },
          ...post.history,
        ],
      });
      newLogs.push({
        id: `al-fail-${Date.now()}-${post.id}`,
        at: stamp,
        text: `Lỗi đăng "${post.title}": ${summary}`,
        status: "failed",
      });
      results.push({
        post_id: post.id,
        title: post.title,
        status: "failed",
        channels: post.channels,
        external_ids: externalIds,
        error_message: summary,
      });
    }
  }

  const nextPosts = ws.posts.map((p) => (dueIds.has(p.id) ? { ...p, ...postUpdates.get(p.id) } : p));
  const nextChannels = ws.channels.map((c) =>
    publishedChannels.has(c.key) ? { ...c, last_posted_at: stamp } : c,
  );
  const nextAgents = ws.agents.map((a) =>
    a.id === "publisher" ? { ...a, logs: [...newLogs, ...a.logs] } : a,
  );

  saveMockSocialWorkspace({
    ...ws,
    published_month_count: ws.published_month_count + publishedCount,
    posts: nextPosts,
    channels: nextChannels,
    agents: nextAgents,
  });

  return {
    skipped_reason: null,
    checked_at: checkedAt,
    processed: duePosts.length,
    published: publishedCount,
    failed: failedCount,
    results,
  };
}
