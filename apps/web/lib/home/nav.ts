/** A navigation entry; `external` ones open in a new tab (Event and Hackathon go through redirects). */
export type NavLink = { href: string; label: string; external?: boolean };

/** Navigation of the signed-in area (hero nav, menu, footer). */
export const MEMBER_NAV: NavLink[] = [
  { href: "/", label: "Trang chủ" },
  { href: "/academy", label: "Academy" },
  { href: "/members", label: "Members" },
  { href: "/profile", label: "Hồ sơ của tôi" },
  { href: "/events", label: "Event", external: true },
  { href: "/hackathon", label: "Hackathon", external: true },
];
