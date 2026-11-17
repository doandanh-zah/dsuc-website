export type FaqItem = { id: string; question: string; answer: string };

export const FAQ_ITEMS: FaqItem[] = [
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
];

/** One panel open at a time; activating the open one closes it. */
export function toggleFaq(openId: string | null, id: string): string | null {
  return openId === id ? null : id;
}

/** Index to focus for Arrow / Home / End on a question button; null for other keys. */
export function faqFocusTarget(key: string, index: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case "ArrowDown":
      return (index + 1) % count;
    case "ArrowUp":
      return (index - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
