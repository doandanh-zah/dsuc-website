import type { RouteHandler } from "./types.ts";

interface SiteStat {
  id: string;
  value: string;
  label_vi: string;
  label_en: string;
  sort_order: number;
  visible: boolean;
}
interface Partner {
  id: string;
  name: string;
  logo_url: string;
  url: string;
  sort_order: number;
  visible: boolean;
}
interface DepartmentRow {
  key: string;
  name: string;
  lead_id: string | null;
  lead_display_name: string | null;
  lead_handle: string | null;
  lead_avatar_url: string | null;
  member_count: number;
}

function safePartnerUrl(value: string): boolean {
  try {
    if (!/^https?:\/\//.test(value) || /\.svg(?:[?#]|$)/i.test(value)) return false;
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) &&
      !url.username && !url.password &&
      !/\.svg$/i.test(decodeURIComponent(url.pathname));
  } catch {
    return false;
  }
}

export const handlePublicContent: RouteHandler = async ctx => {
  if (ctx.method !== "GET") return false;

  if (ctx.path === "/public/stats") {
    const { rows } = await ctx.db.query<SiteStat>(
      "SELECT id, value, label_vi, label_en, sort_order, visible FROM site_stats WHERE visible = true ORDER BY sort_order, id LIMIT $1",
      [6]
    );
    ctx.send(200, rows);
    return true;
  }

  if (ctx.path === "/public/partners") {
    const { rows } = await ctx.db.query<Partner>(
      "SELECT id, name, logo_url, url, sort_order, visible FROM partners WHERE visible = true ORDER BY sort_order, id"
    );
    // Malformed legacy/operator data must not become an unsafe public link.
    ctx.send(200, rows.filter(row => row.name.trim().length > 0 &&
      safePartnerUrl(row.logo_url) && safePartnerUrl(row.url)));
    return true;
  }

  if (ctx.path === "/departments") {
    const { rows } = await ctx.db.query<DepartmentRow>(
      `SELECT d.key, d.name, lead.id AS lead_id,
              lead.display_name AS lead_display_name, lead.handle AS lead_handle,
              lead.avatar_url AS lead_avatar_url,
              (SELECT count(*)::int FROM users AS member
               WHERE member.department = d.key AND member.status = 'active'
                 AND member.role IN ('member', 'mentor')) AS member_count
       FROM departments AS d
       LEFT JOIN users AS lead ON lead.id = d.lead_user_id
         AND lead.department = d.key AND lead.role = 'member' AND lead.status = 'active'
       ORDER BY d.sort_order, d.key`
    );
    ctx.send(200, rows.map(row => ({
      key: row.key,
      name: row.name,
      lead_user_id: row.lead_id,
      lead: row.lead_id === null ? null : {
        id: row.lead_id,
        display_name: row.lead_display_name,
        handle: row.lead_handle,
        email: null,
        avatar_url: row.lead_avatar_url
      },
      member_count: row.member_count
    })));
    return true;
  }

  return false;
};
