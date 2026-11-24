import type { Locale } from "@/lib/i18n/types";
import type { FaqItem } from "@/lib/landing/faq";

export type LandingCopy = {
  heroNavAria: string;
  resourcesNavAria: string;
  resourcesHeading: string;
  hero: {
    line1: string;
    line2: string;
    subtitleLead: string;
    subtitleTail: string;
    cityLabel: string;
  };
  seaAria: string;
  mission: {
    aria: string;
    statement: string;
  };
  chapters: {
    aria: string;
    items: readonly { word: string; image: string; alt: string; caption: string }[];
  };
  stats: {
    title: string;
    description: string;
    cityLabel: string;
  };
  activities: {
    title: string;
    description: string;
    ctaDesktop: string;
    ctaMobile: string;
  };
  partners: {
    title: string;
    description: string;
  };
  faq: {
    titleLine1: string;
    titleLine2: string;
    items: FaqItem[];
  };
  sections: {
    about: string;
    mission: string;
    impact: string;
    activities: string;
    partners: string;
    faq: string;
  };
};

const VI: LandingCopy = {
  heroNavAria: "Mục lục",
  resourcesNavAria: "Tài nguyên",
  resourcesHeading: "Tài nguyên",
  hero: {
    line1: "Cộng đồng builder ",
    line2: "Solana tại Đà Nẵng",
    subtitleLead: "Sinh viên Đà Nẵng cùng nhau học, build và ship sản phẩm trên Solana.",
    subtitleTail: " Không cần kinh nghiệm.",
    cityLabel: "Đà Nẵng",
  },
  seaAria: "Biển điểm sáng: mỗi người là một đốm sáng",
  mission: {
    aria: "Sứ mệnh",
    statement:
      "CLB sinh viên Solana của Đại học Bách khoa – Đại học Đà Nẵng, nơi sinh viên học, build và ship sản phẩm thật, rồi cùng nhau đi xa hơn.",
  },
  chapters: {
    aria: "DSUC làm gì",
    items: [
      {
        word: "Học",
        image: "/images/act-03.jpg",
        alt: "Thành viên DSUC chụp ảnh sau một buổi workshop",
        caption: "Workshop, mentor và lộ trình Academy từ con số 0.",
      },
      {
        word: "Build",
        image: "/images/act-07.jpg",
        alt: "Ba thành viên cùng làm việc trên laptop",
        caption: "Làm dự án thật cùng team Technical, Business, Media.",
      },
      {
        word: "Ship",
        image: "/images/act-09.jpg",
        alt: "Các đội nhận giải trên sân khấu một cuộc thi hackathon",
        caption: "Demo ở hackathon, buildathon trong và ngoài nước.",
      },
      {
        word: "Kết nối",
        image: "/images/act-05.jpg",
        alt: "Ảnh tập thể tại Solana Summit",
        caption: "Mạng lưới Superteam Vietnam: bounty, grant, thực tập.",
      },
    ],
  },
  stats: {
    title: "Dựng bởi builder",
    description:
      "Từ buổi meetup đầu tiên ở giảng đường đến các giải hackathon khu vực, CLB lớn lên nhờ những sản phẩm đã ship và những người chịu chia sẻ.",
    cityLabel: "Đà Nẵng",
  },
  activities: {
    title: "Hoạt động",
    description: "Meetup, workshop, hackathon và những buổi build xuyên đêm của DSUC.",
    ctaDesktop: "Xem tất cả sự kiện trên Luma",
    ctaMobile: "Tất cả sự kiện trên Luma",
  },
  partners: {
    title: "Đối tác hệ sinh thái",
    description: "Những tổ chức đồng hành cùng builder Đà Nẵng bằng công cụ, mentor và cơ hội.",
  },
  faq: {
    titleLine1: "Còn câu hỏi ",
    titleLine2: "cần lời đáp?",
    items: [
      {
        id: "dsuc-la-gi",
        question: "DSUC là gì?",
        answer:
          "DUT Superteam University Club là CLB sinh viên về Solana tại Đại học Bách khoa – Đại học Đà Nẵng, một phần của mạng lưới Superteam Vietnam. CLB tổ chức workshop, hackathon, lộ trình học và kết nối sinh viên với cơ hội trong hệ sinh thái.",
      },
      {
        id: "chua-biet-blockchain",
        question: "Mình chưa biết gì về blockchain, có vào được không?",
        answer: "Được. DSUC không yêu cầu kinh nghiệm. Có workshop và training từ những bước đầu tiên.",
      },
      {
        id: "khong-hoc-bach-khoa",
        question: "Mình không học Bách khoa / không học IT thì sao?",
        answer:
          "Không sao. DSUC đón sinh viên từ mọi trường ở Đà Nẵng. Team Business và Media rất cần bạn: một sản phẩm Web3 cần người làm sản phẩm, sự kiện, thiết kế và nội dung, không chỉ người viết code.",
      },
      {
        id: "dau-tu-coin",
        question: "DSUC có phải về đầu tư coin không?",
        answer:
          "Không. DSUC học công nghệ blockchain và build sản phẩm trên Solana. CLB không kêu gọi đầu tư hay nạp tiền dưới bất kỳ hình thức nào.",
      },
      {
        id: "ung-tuyen",
        question: "Làm sao để ứng tuyển?",
        answer:
          "Bấm nút Ứng tuyển để mở trang tuyển thành viên của DSUC, chọn team phù hợp và điền form. Ban điều hành sẽ liên hệ lại với bạn.",
      },
    ],
  },
  sections: {
    about: "Về DSUC",
    mission: "Sứ mệnh",
    impact: "Tác động",
    activities: "Hoạt động",
    partners: "Đối tác",
    faq: "Hỏi đáp",
  },
};

const EN: LandingCopy = {
  heroNavAria: "Contents",
  resourcesNavAria: "Resources",
  resourcesHeading: "Resources",
  hero: {
    line1: "Solana Builder Community ",
    line2: "in Da Nang",
    subtitleLead: "Students in Da Nang learning, building, and shipping real products on Solana.",
    subtitleTail: " No experience required.",
    cityLabel: "Da Nang",
  },
  seaAria: "Sea of light points: every builder is a spark",
  mission: {
    aria: "Mission",
    statement:
      "The Solana university club at Da Nang University of Science and Technology, where students learn, build, and ship real products—and go further together.",
  },
  chapters: {
    aria: "What DSUC does",
    items: [
      {
        word: "Learn",
        image: "/images/act-03.jpg",
        alt: "DSUC members taking a group photo after a workshop",
        caption: "Workshops, mentors, and Academy tracks starting from zero.",
      },
      {
        word: "Build",
        image: "/images/act-07.jpg",
        alt: "Three members collaborating on laptops",
        caption: "Build real products across Technical, Business, and Media teams.",
      },
      {
        word: "Ship",
        image: "/images/act-09.jpg",
        alt: "Winning teams on stage at a hackathon",
        caption: "Demo at regional and global hackathons and buildathons.",
      },
      {
        word: "Connect",
        image: "/images/act-05.jpg",
        alt: "Group photo at Solana Summit",
        caption: "Superteam Vietnam network: bounties, grants, and internships.",
      },
    ],
  },
  stats: {
    title: "Built by builders",
    description:
      "From our first campus meetup to regional hackathons, the club grows through shipped products and people who share what they learn.",
    cityLabel: "Da Nang",
  },
  activities: {
    title: "Activities",
    description: "DSUC meetups, workshops, hackathons, and late-night build sessions.",
    ctaDesktop: "See all events on Luma",
    ctaMobile: "All events on Luma",
  },
  partners: {
    title: "Ecosystem Partners",
    description: "Organizations supporting Da Nang builders with tools, mentorship, and opportunities.",
  },
  faq: {
    titleLine1: "Still have ",
    titleLine2: "questions?",
    items: [
      {
        id: "dsuc-la-gi",
        question: "What is DSUC?",
        answer:
          "DUT Superteam University Club is the Solana student club at Da Nang University of Science and Technology, part of the Superteam Vietnam network. We run workshops, hackathons, learning tracks, and connect students to ecosystem opportunities.",
      },
      {
        id: "chua-biet-blockchain",
        question: "I'm completely new to blockchain. Can I still join?",
        answer: "Yes. DSUC does not require prior experience. We run workshops and training starting from the fundamentals.",
      },
      {
        id: "khong-hoc-bach-khoa",
        question: "What if I'm not from DUT or not studying IT?",
        answer:
          "No problem. DSUC welcomes students from all universities in Da Nang. Our Business and Media teams need you: Web3 products need product builders, event organizers, designers, and storytellers—not just engineers.",
      },
      {
        id: "dau-tu-coin",
        question: "Is DSUC about crypto investing or trading?",
        answer:
          "No. DSUC focuses on learning blockchain engineering and shipping real products on Solana. The club never solicits investments or deposits of any kind.",
      },
      {
        id: "ung-tuyen",
        question: "How do I apply?",
        answer:
          "Click Apply to open DSUC's recruitment site, pick the team that fits you best, and fill out the form. The Executive Board will reach out to you.",
      },
    ],
  },
  sections: {
    about: "About DSUC",
    mission: "Mission",
    impact: "Impact",
    activities: "Activities",
    partners: "Partners",
    faq: "FAQ",
  },
};

export function getLandingCopy(locale: Locale): LandingCopy {
  return locale === "en" ? EN : VI;
}
