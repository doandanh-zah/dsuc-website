// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/lib/i18n";
import { ApiError } from "@/lib/api/errors";
import type { Me } from "@/lib/api/types";
import type { MeetRoomActionResponse, MeetRoomDetail, MeetRoomSummary } from "@/lib/meet/api";

const mocks = vi.hoisted(() => ({
  me: null as Me | null,
  meLoading: false,
  push: vi.fn(),
  listRooms: vi.fn<() => Promise<MeetRoomSummary[]>>(),
  getRoom: vi.fn<(slug: string) => Promise<MeetRoomDetail>>(),
  putAvailability: vi.fn<(slug: string, slots: string[]) => Promise<MeetRoomDetail>>(),
  finalizeRoom: vi.fn<(slug: string, input?: { start_at?: string | null; end_at?: string | null }) => Promise<MeetRoomActionResponse>>(),
  deleteRoom: vi.fn<(slug: string) => Promise<void>>(),
  updateRoom: vi.fn(),
  addInvites: vi.fn(),
  createRoom: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, replace: vi.fn() }),
  usePathname: () => "/meet",
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/api/use-me", () => ({
  useMe: () => ({ me: mocks.me, isAdmin: false, loading: mocks.meLoading, error: null, refresh: vi.fn() }),
}));

vi.mock("@/lib/meet/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/meet/api")>("@/lib/meet/api");
  return {
    ...actual,
    meetApi: {
      listRooms: () => mocks.listRooms(),
      getRoom: (slug: string) => mocks.getRoom(slug),
      putAvailability: (slug: string, slots: string[]) => mocks.putAvailability(slug, slots),
      finalizeRoom: (slug: string, input?: { start_at?: string | null; end_at?: string | null }) =>
        mocks.finalizeRoom(slug, input),
      deleteRoom: (slug: string) => mocks.deleteRoom(slug),
      updateRoom: (...args: unknown[]) => mocks.updateRoom(...args),
      addInvites: (...args: unknown[]) => mocks.addInvites(...args),
      createRoom: (...args: unknown[]) => mocks.createRoom(...args),
    },
  };
});

import { MeetListView } from "@/components/meet/meet-list-view";
import { MeetRoomView } from "@/components/meet/meet-room-view";

const memberMe: Me = {
  id: "11111111-1111-4111-8111-111111111111",
  privy_did: "did:privy:member",
  email: "member@dsuc.website",
  handle: "member_one",
  display_name: "Nguyễn Văn A",
  avatar_url: null,
  socials: null,
  solana_address: null,
  role: "member",
  position: null,
  department: "tech",
  title: null,
  bio: null,
  skills: [],
  show_wallet: false,
  member_number: 1,
  created_at: "2026-01-01T00:00:00.000Z",
  status: "active",
};

const openSummary: MeetRoomSummary = {
  id: "aaaa1111-1111-4111-8111-111111111111",
  slug: "hop-ky-thuat",
  title: "Họp Ban Kỹ thuật",
  description: "Chốt sprint tuần này",
  location: "Google Meet",
  room_kind: "availability",
  auto_finalize: true,
  mode: "week",
  dates: ["2026-12-20"],
  start_minute: 540,
  end_minute: 660,
  slot_minutes: 30,
  duration_minutes: 60,
  timezone: "Asia/Ho_Chi_Minh",
  voting_deadline: "2027-01-01T12:00:00.000Z",
  is_club_visible: true,
  status: "open",
  finalized_start_at: null,
  finalized_end_at: null,
  finalized_by: null,
  created_by: memberMe.id,
  created_by_name: memberMe.display_name,
  created_by_handle: memberMe.handle,
  created_by_avatar_url: null,
  created_at: "2026-12-01T00:00:00.000Z",
  invite_count: 2,
  voter_count: 1,
  has_voted: false,
  is_creator: true,
  is_invited: true,
  google_calendar_url: null,
  ics_path: null,
};

const finalizedSummary: MeetRoomSummary = {
  ...openSummary,
  id: "bbbb2222-2222-4222-8222-222222222222",
  slug: "hop-da-chot",
  title: "Họp Đã Chốt",
  status: "finalized",
  has_voted: true,
  finalized_start_at: "2026-12-20T02:00:00.000Z",
  finalized_end_at: "2026-12-20T03:00:00.000Z",
  finalized_by: memberMe.id,
  google_calendar_url: "https://calendar.google.com/calendar/render?action=TEMPLATE",
  ics_path: "/meet/rooms/hop-da-chot/calendar.ics",
};

const openDetail: MeetRoomDetail = {
  ...openSummary,
  invites: [
    {
      user_id: memberMe.id,
      display_name: "Nguyễn Văn A",
      handle: "member_one",
      avatar_url: null,
      role: "member",
      department: "tech",
      notified_at: "2026-12-01T00:00:00.000Z",
      created_at: "2026-12-01T00:00:00.000Z",
    },
  ],
  votes: [
    {
      user_id: "33333333-3333-4333-8333-333333333333",
      display_name: "Trần Thị B",
      handle: "tran_b",
      avatar_url: null,
      department: "media",
      slots: ["2026-12-20T09:00", "2026-12-20T09:30"],
      updated_at: "2026-12-02T00:00:00.000Z",
    },
  ],
  my_slots: [],
  top_windows: [
    {
      start_at: "2026-12-20T02:00:00.000Z",
      end_at: "2026-12-20T03:00:00.000Z",
      start_slot: "2026-12-20T09:00",
      end_slot: "2026-12-20T10:00",
      date: "2026-12-20",
      available_count: 1,
      available_user_ids: ["33333333-3333-4333-8333-333333333333"],
    },
  ],
};

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
  };
  mocks.me = memberMe;
  mocks.meLoading = false;
  mocks.push.mockReset();
  mocks.listRooms.mockReset();
  mocks.getRoom.mockReset();
  mocks.putAvailability.mockReset();
  mocks.finalizeRoom.mockReset();
  mocks.deleteRoom.mockReset();
  sessionStorage.clear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function render(node: ReactNode) {
  await act(async () => {
    root.render(<LocaleProvider initialLocale="vi">{node}</LocaleProvider>);
  });
}

describe("DSUC Meet UI", () => {
  it("renders Member & Mentor locked screen for community users without calling API", async () => {
    mocks.me = { ...memberMe, role: "community" };
    await render(<MeetListView />);
    expect(host.textContent).toContain("Chỉ dành cho Member & Mentor DSUC");
    expect(host.querySelector('a[href="/apply"]')).not.toBeNull();
    expect(host.querySelector('a[href="/"]')).not.toBeNull();
    expect(mocks.listRooms).not.toHaveBeenCalled();
  });

  it("filters open and finalized rooms and shows calendar links on finalized cards", async () => {
    mocks.listRooms.mockResolvedValue([openSummary, finalizedSummary]);
    await render(<MeetListView />);

    expect(host.textContent).toContain("Họp Ban Kỹ thuật");
    expect(host.textContent).toContain("Họp Đã Chốt");
    expect(host.querySelector('a[href*="calendar.google.com"]')).not.toBeNull();
    expect(host.querySelector('a[href$="/meet/rooms/hop-da-chot/calendar.ics"]')).not.toBeNull();

    const tabs = [...host.querySelectorAll<HTMLButtonElement>('button[role="tab"]')];
    const openTab = tabs.find((b) => b.textContent?.includes("Đang mở"));
    await act(async () => {
      openTab?.click();
    });
    expect(host.textContent).toContain("Họp Ban Kỹ thuật");
    expect(host.textContent).not.toContain("Họp Đã Chốt");
  });

  it("shows expired-deadline badge on open rooms past voting_deadline and deletes creator rooms from card", async () => {
    const expiredRoom: MeetRoomSummary = {
      ...openSummary,
      id: "cccc3333-3333-4333-8333-333333333333",
      slug: "hop-het-han",
      title: "Họp Hết Hạn",
      voting_deadline: "2020-01-01T12:00:00.000Z",
      invite_count: 0,
      is_club_visible: true,
      is_creator: false,
    };
    mocks.listRooms.mockResolvedValue([openSummary, expiredRoom]);
    mocks.deleteRoom.mockResolvedValue(undefined);

    await render(<MeetListView />);

    expect(host.querySelectorAll("main")).toHaveLength(0);
    expect(host.textContent).toContain("Hết hạn chọn");
    expect(host.textContent).not.toContain("0 được mời");
    expect(host.textContent).toContain("Mở cho CLB");
    const expiredLink = [...host.querySelectorAll<HTMLAnchorElement>('a[href="/meet/hop-het-han"]')].find((a) =>
      a.textContent?.includes("Xem chi tiết"),
    );
    expect(expiredLink).not.toBeNull();
    expect(host.querySelector('button[aria-label="Xoá phòng Họp Hết Hạn"]')).toBeNull();

    const deleteCardBtn = host.querySelector<HTMLButtonElement>('button[aria-label="Xoá phòng Họp Ban Kỹ thuật"]');
    expect(deleteCardBtn).not.toBeNull();
    await act(async () => {
      deleteCardBtn?.click();
    });

    const dialogButtons = [...host.querySelectorAll<HTMLButtonElement>("dialog[open] button")];
    const confirmDelete = dialogButtons.find((b) => b.textContent?.trim() === "Xoá phòng");
    expect(confirmDelete).not.toBeNull();
    await act(async () => {
      confirmDelete?.click();
    });

    expect(mocks.deleteRoom).toHaveBeenCalledWith("hop-ky-thuat");
    expect(host.textContent).not.toContain("Họp Ban Kỹ thuật");
    expect(host.textContent).toContain("Đã xoá phòng hẹn lịch.");
  });

  it("allows selecting slots and saving availability on MeetRoomView", async () => {
    mocks.getRoom.mockResolvedValue(openDetail);
    mocks.putAvailability.mockResolvedValue({
      ...openDetail,
      has_voted: true,
      voter_count: 2,
      my_slots: ["2026-12-20T09:00"],
    });

    await render(<MeetRoomView slug="hop-ky-thuat" />);
    expect(host.textContent).toContain("Họp Ban Kỹ thuật");

    const slotBtn = host.querySelector<HTMLButtonElement>('button[aria-label*="09:00 – 09:30"]');
    expect(slotBtn).not.toBeNull();
    expect(slotBtn?.getAttribute("aria-label")).toContain("09:00 – 09:30");
    expect(host.querySelector('button[aria-label^="Heatmap"][aria-label*="09:00 – 09:30"]')).not.toBeNull();
    expect(host.querySelectorAll("main")).toHaveLength(0);
    await act(async () => {
      slotBtn?.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      window.dispatchEvent(new MouseEvent("pointerup"));
    });

    const saveBtn = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      b.textContent?.includes("Lưu lịch rảnh"),
    );
    expect(saveBtn).not.toBeNull();
    await act(async () => {
      saveBtn?.click();
    });

    expect(mocks.putAvailability).toHaveBeenCalledWith("hop-ky-thuat", ["2026-12-20T09:00"]);
    expect(host.textContent).toContain("Đã lưu lịch rảnh của bạn.");
  });

  it("handles creator finalize, 409 no_votes_available error, and delete navigation", async () => {
    mocks.getRoom.mockResolvedValue(openDetail);
    mocks.finalizeRoom.mockRejectedValueOnce(
      new ApiError(409, "no_votes_available", "Chưa có ai chọn khung giờ rảnh nên chưa thể chốt lịch."),
    );
    mocks.deleteRoom.mockResolvedValue(undefined);

    await render(<MeetRoomView slug="hop-ky-thuat" />);

    const finalizeTrigger = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      b.textContent?.includes("Chốt lịch sớm"),
    );
    await act(async () => {
      finalizeTrigger?.click();
    });

    const confirmFinalize = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      b.textContent?.includes("Xác nhận chốt lịch"),
    );
    await act(async () => {
      confirmFinalize?.click();
    });

    expect(host.textContent).toContain("Chưa có ai chọn khung giờ rảnh nên chưa thể chốt lịch.");

    // Now test delete flow
    const deleteTrigger = host.querySelector<HTMLButtonElement>('button[aria-label="Xoá phòng"]');
    expect(deleteTrigger).not.toBeNull();
    await act(async () => {
      deleteTrigger?.click();
    });

    const dialogButtons = [...host.querySelectorAll<HTMLButtonElement>("dialog[open] button")];
    const confirmDelete = dialogButtons.find((b) => b.textContent?.trim() === "Xoá phòng");
    await act(async () => {
      confirmDelete?.click();
    });

    expect(mocks.deleteRoom).toHaveBeenCalledWith("hop-ky-thuat");
    expect(mocks.push).toHaveBeenCalledWith("/meet");
  });

  it("renders finalized banner, collapses voting results behind toggle, hides save bar and empty invite section", async () => {
    mocks.getRoom.mockResolvedValue({
      ...openDetail,
      ...finalizedSummary,
      invites: [],
      invite_count: 0,
    });

    await render(<MeetRoomView slug="hop-da-chot" />);
    expect(host.querySelectorAll("main")).toHaveLength(0);
    expect(host.textContent).toContain("Lịch họp chính thức đã được chốt");
    expect(host.querySelector('a[href*="calendar.google.com"]')).not.toBeNull();
    expect(host.querySelector('a[href$="/meet/rooms/hop-da-chot/calendar.ics"]')).not.toBeNull();

    // Collapsed by default: proposals, grid, save bar, and empty invites are hidden
    expect(host.textContent).not.toContain("Khung giờ gợi ý đẹp nhất");
    expect(host.textContent).not.toContain("Lưu lịch rảnh");
    expect(host.textContent).not.toContain("Thành viên được mời");
    expect(host.textContent).not.toContain("0 được mời");

    // Toggle reveals voting results while keeping the save bar hidden
    const toggleBtn = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      b.textContent?.includes("Xem lại kết quả bình chọn"),
    );
    expect(toggleBtn).not.toBeNull();
    await act(async () => {
      toggleBtn?.click();
    });

    expect(host.textContent).toContain("Khung giờ gợi ý đẹp nhất");
    expect(host.textContent).not.toContain("Lưu lịch rảnh");
  });

  it("caps top windows to 3 with expand, collapses voter/unavailable/invite lists by default, and formats slot aria-labels", async () => {
    const fiveWindows = [0, 1, 2, 3, 4].map((offset) => ({
      start_at: `2026-12-20T0${2 + offset}:00:00.000Z`,
      end_at: `2026-12-20T0${3 + offset}:00:00.000Z`,
      start_slot: `2026-12-20T${String(9 + offset).padStart(2, "0")}:00`,
      end_slot: `2026-12-20T${String(10 + offset).padStart(2, "0")}:00`,
      date: "2026-12-20",
      available_count: 1,
      available_user_ids: ["33333333-3333-4333-8333-333333333333"],
    }));

    mocks.getRoom.mockResolvedValue({
      ...openDetail,
      top_windows: fiveWindows,
    });

    await render(<MeetRoomView slug="hop-ky-thuat" />);

    // Exact aria-labels for :00 and :30 slots
    const heatmap0900 = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Heatmap CN 20/12, 09:00 – 09:30: 1 người rảnh"]',
    );
    const heatmap0930 = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Heatmap CN 20/12, 09:30 – 10:00: 1 người rảnh"]',
    );
    expect(heatmap0900).not.toBeNull();
    expect(heatmap0930).not.toBeNull();

    // Top windows: only top 3 visible by default, voter names collapsed
    const topSection = host.querySelector('section[aria-label="Khung giờ gợi ý tốt nhất"]');
    expect(topSection).not.toBeNull();
    expect(topSection?.querySelectorAll("li")).toHaveLength(3);
    expect(topSection?.textContent).not.toContain("Trần Thị B");
    expect(topSection?.textContent).toContain("Xem thêm (+2)");

    // Clicking first top window row reveals voter names
    const firstRowToggle = topSection?.querySelector<HTMLButtonElement>('li button[aria-expanded="false"]');
    expect(firstRowToggle).not.toBeNull();
    await act(async () => {
      firstRowToggle?.click();
    });
    expect(topSection?.textContent).toContain("Trần Thị B");

    // Clicking "Xem thêm (+2)" reveals all 5 windows
    const expandWindowsBtn = [...(topSection?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((b) =>
      b.textContent?.includes("Xem thêm (+2)"),
    );
    await act(async () => {
      expandWindowsBtn?.click();
    });
    expect(topSection?.querySelectorAll("li")).toHaveLength(5);

    // Heatmap voter detail: Ai rảnh shown, unavailable collapsed behind toggle
    await act(async () => {
      heatmap0900?.click();
    });
    const gridSection = host.querySelector('section[aria-label="Bảng chọn lịch rảnh"]');
    expect(gridSection?.textContent).toContain("Ai rảnh (1)");
    expect(gridSection?.textContent).toContain("Trần Thị B");
    expect(gridSection?.textContent).toContain("Xem 1 người chưa rảnh");
    expect(gridSection?.textContent).not.toContain("Nguyễn Văn A");

    const toggleUnavailableBtn = [...(gridSection?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find((b) =>
      b.textContent?.includes("Xem 1 người chưa rảnh"),
    );
    await act(async () => {
      toggleUnavailableBtn?.click();
    });
    expect(gridSection?.textContent).toContain("Nguyễn Văn A");

    // Invites section: collapsed by default, expands on click
    const invitesSection = host.querySelector('section[aria-label="Danh sách tham gia"]');
    expect(invitesSection).not.toBeNull();
    expect(invitesSection?.textContent).toContain("Thành viên được mời (1)");
    expect(invitesSection?.textContent).toContain("0 đã chọn");
    expect(invitesSection?.querySelector("ul")).toBeNull();

    const invitesToggle = invitesSection?.querySelector<HTMLButtonElement>('button[aria-expanded="false"]');
    await act(async () => {
      invitesToggle?.click();
    });
    expect(invitesSection?.querySelector("ul")).not.toBeNull();
    expect(invitesSection?.textContent).toContain("Nguyễn Văn A");
    expect(invitesSection?.textContent).toContain("Chưa chọn");
  });

  it("pins sticky time column, paginates >7-day rooms, and supports exam room + creator room_kind switch", async () => {
    mocks.me = memberMe;
    const tenDates = Array.from({ length: 10 }, (_, i) => `2026-12-${String(16 + i).padStart(2, "0")}`);
    const examRoom: MeetRoomDetail = {
      ...openDetail,
      slug: "lich-thi-cuoi-ky",
      title: "Lịch thi cuối kỳ",
      room_kind: "exam",
      auto_finalize: false,
      mode: "month",
      dates: tenDates,
      votes: [
        {
          user_id: "33333333-3333-4333-8333-333333333333",
          display_name: "Trần Thị B",
          handle: "tran_b",
          avatar_url: null,
          department: "media",
          slots: ["2026-12-16T09:00"],
          updated_at: "2026-12-02T00:00:00.000Z",
        },
        {
          user_id: memberMe.id,
          display_name: "Nguyễn Văn A",
          handle: "member_one",
          avatar_url: null,
          department: "tech",
          slots: [],
          updated_at: "2026-12-02T01:00:00.000Z",
        },
      ],
    };
    mocks.getRoom.mockResolvedValue(examRoom);
    mocks.updateRoom.mockResolvedValue({ ...examRoom, room_kind: "busy" });

    await render(<MeetRoomView slug="lich-thi-cuoi-ky" />);

    // Sticky time header exists on both tables
    const stickyHeaders = [...host.querySelectorAll("th")].filter(
      (th) => th.textContent?.trim() === "Giờ" && th.className.includes("sticky") && th.className.includes("left-0"),
    );
    expect(stickyHeaders).toHaveLength(2);

    // Default week pagination shows 7 days on page 1 (16/12..22/12) and hides 25/12 in the grid until Tuần 2 is clicked
    expect(host.textContent).toContain("Tuần 1");
    expect(host.textContent).toContain("Tuần 2");
    const firstTable = host.querySelector("table");
    expect(firstTable?.textContent).toContain("16/12");
    expect(firstTable?.textContent).not.toContain("25/12");

    // Exam copy & top windows title
    expect(host.textContent).toContain("Lưu lịch thi");
    expect(host.textContent).toContain("Khung giờ ít người thi nhất");
    expect(host.textContent).toContain("(2 đã chọn)");

    // Switch to Tuần 2 updates visible dates in both tables
    const week2Btn = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      b.textContent?.includes("Tuần 2"),
    );
    await act(async () => {
      week2Btn?.click();
    });
    expect(host.querySelector("table")?.textContent).toContain("25/12");

    // Department filter updates heatmap voter count
    const deptSelect = host.querySelector<HTMLSelectElement>('select[aria-label="Lọc theo ban"]');
    expect(deptSelect).not.toBeNull();
    await act(async () => {
      if (deptSelect) {
        deptSelect.value = "media";
        deptSelect.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    expect(host.textContent).toContain("(1 đã chọn)");

    // Creator can open "Đổi loại lịch" sheet and switch room_kind to busy
    const editKindBtn = [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      b.textContent?.includes("Đổi loại lịch"),
    );
    expect(editKindBtn).not.toBeNull();
    await act(async () => {
      editKindBtn?.click();
    });
    const busyOption = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      b.textContent?.includes("Lịch bận cố định"),
    );
    await act(async () => {
      busyOption?.click();
    });
    const saveKindBtn = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      b.textContent?.includes("Lưu thay đổi"),
    );
    await act(async () => {
      saveKindBtn?.click();
    });
    expect(mocks.updateRoom).toHaveBeenCalledWith("lich-thi-cuoi-ky", {
      room_kind: "busy",
      auto_finalize: false,
    });
    expect(host.textContent).toContain("Lưu lịch bận");
  });
});
