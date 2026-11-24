import type { Locale } from "@/lib/i18n/types";

export type HomeCopy = {
  hero: {
    guestFallbackName: string;
    greeting: (name: string) => string;
    prompt: string;
    myProfile: string;
  };
  academy: {
    eyebrow: string;
    title: string;
    allCourses: string;
    continueLabel: string;
    lessonOf: (num: string | number, total: number) => string;
    video: string;
    reading: string;
    continueBtn: string;
    continueAria: (title: string) => string;
    loadingAria: string;
    emptyTitle: string;
    emptyBody: string;
    errorTitle: string;
    retry: string;
  };
  featured: {
    title: string;
    description: string;
    loadingAria: string;
    viewAll: string;
  };
  outbound: {
    sectionAria: string;
    eventsEyebrow: string;
    eventsTitle: string;
    eventsBody: string;
    hackathonEyebrow: string;
    hackathonTitle: string;
    hackathonBody: string;
  };
};

const VI: HomeCopy = {
  hero: {
    guestFallbackName: "bạn",
    greeting: (name) => `Chào ${name}.`,
    prompt: "Hôm nay build gì?",
    myProfile: "Hồ sơ của tôi",
  },
  academy: {
    eyebrow: "Academy",
    title: "Học tiếp, ship sớm",
    allCourses: "Tất cả khoá học",
    continueLabel: "Tiếp tục học",
    lessonOf: (num, total) => `Bài ${num} / ${total}`,
    video: "Video",
    reading: "Bài đọc",
    continueBtn: "Học tiếp",
    continueAria: (title) => `Học tiếp: ${title}`,
    loadingAria: "Đang tải khoá học",
    emptyTitle: "Chưa có khoá học nào",
    emptyBody: "Khoá học đã xuất bản sẽ xuất hiện ở đây.",
    errorTitle: "Không tải được dữ liệu Academy",
    retry: "Thử lại",
  },
  featured: {
    title: "Member nổi bật",
    description: "Những builder đang làm DSUC sáng lên. Thẻ trôi ngang, dừng khi rê chuột.",
    loadingAria: "Đang tải member",
    viewAll: "Xem tất cả member",
  },
  outbound: {
    sectionAria: "Event và Hackathon",
    eventsEyebrow: "Event",
    eventsTitle: "Sự kiện của DSUC",
    eventsBody: "Meetup, workshop, buildathon. Đăng ký trên Luma.",
    hackathonEyebrow: "Hackathon",
    hackathonTitle: "Bounty & hackathon",
    hackathonBody: "Nhận việc thật, có thưởng, qua Superteam Earn.",
  },
};

const EN: HomeCopy = {
  hero: {
    guestFallbackName: "builder",
    greeting: (name) => `Hi ${name}.`,
    prompt: "What are we building today?",
    myProfile: "My profile",
  },
  academy: {
    eyebrow: "Academy",
    title: "Keep learning, ship early",
    allCourses: "All courses",
    continueLabel: "Continue learning",
    lessonOf: (num, total) => `Lesson ${num} / ${total}`,
    video: "Video",
    reading: "Reading",
    continueBtn: "Continue",
    continueAria: (title) => `Continue: ${title}`,
    loadingAria: "Loading courses",
    emptyTitle: "No courses yet",
    emptyBody: "Published courses will appear here.",
    errorTitle: "Could not load Academy data",
    retry: "Retry",
  },
  featured: {
    title: "Featured Members",
    description: "Builders lighting up DSUC. Cards scroll horizontally and pause on hover.",
    loadingAria: "Loading members",
    viewAll: "View all members",
  },
  outbound: {
    sectionAria: "Events and Hackathons",
    eventsEyebrow: "Events",
    eventsTitle: "DSUC Events",
    eventsBody: "Meetups, workshops, and buildathons. RSVP on Luma.",
    hackathonEyebrow: "Hackathon",
    hackathonTitle: "Bounties & Hackathons",
    hackathonBody: "Take on real projects and earn rewards via Superteam Earn.",
  },
};

export function getHomeCopy(locale: Locale): HomeCopy {
  return locale === "en" ? EN : VI;
}
