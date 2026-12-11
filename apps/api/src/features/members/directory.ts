import { createHash } from "node:crypto";
import type { QueryResultRow } from "pg";
import type { RouteDatabase } from "../../routes/types.ts";

type SocialLinks = { x: string | null; github: string | null; telegram: string | null; website: string | null };
interface MemberRow extends QueryResultRow {
  id: string; handle: string; display_name: string | null; avatar_url: string | null;
  nft_avatar_url: string | null; nft_mint: string | null;
  role: "member" | "mentor"; position: string | null; department: string | null;
  member_number: number; socials: SocialLinks | null; skills: string[];
}
interface DetailRow extends MemberRow {
  title: string | null; bio: string | null; show_wallet: boolean; solana_address: string | null;
}
interface ProjectRow extends QueryResultRow {
  id: string; title: string; result: string | null; description: string | null; image_url: string | null;
  tags: string[]; repo_url: string | null; demo_url: string | null; sort_order: number;
}
interface BadgeRow extends QueryResultRow {
  id: string; name: string; description: string | null; icon_url: string | null;
  icon: string; earned_at: Date;
}

export class MemberQueryError extends Error {
  readonly field: string;
  constructor(field: string, message: string) { super(message); this.field = field; }
}

// A profile can be published only when its contract-required identifiers exist.
// Never manufacture a membership number for a partially approved account.
const published = `u.status = 'active' AND u.role IN ('member','mentor')
  AND u.handle ~ '^[a-z0-9_]{3,20}$' AND u.member_number IS NOT NULL`;
const columns = `u.id, u.handle, u.display_name, u.avatar_url, u.nft_avatar_url, u.nft_mint, u.role, u.position,
  u.department, u.member_number, u.socials, u.skills`;
const vietnamese = "àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ";
const latin = "aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd";
function foldSql(expression: string) {
  return `translate(lower(normalize(${expression}, NFC)), '${vietnamese}', '${latin}')`;
}
function foldQuery(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d").trim().replace(/\s+/gu, " ");
}
function socialProjection(value: SocialLinks | null): SocialLinks | null {
  if (value === null) return null;
  return { x: value.x ?? null, github: value.github ?? null, telegram: value.telegram ?? null, website: value.website ?? null };
}
function summary(row: MemberRow) {
  return {
    id: row.id, handle: row.handle, display_name: row.display_name, avatar_url: row.avatar_url,
    nft_avatar_url: row.nft_avatar_url ?? null, nft_mint: row.nft_mint ?? null,
    role: row.role, position: row.position, department: row.department, member_number: row.member_number,
    socials: socialProjection(row.socials), skills: row.skills
  };
}
type Cursor = { v: 1; filter: string; number: number; id: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function decodeCursor(value: string, filter: string): Cursor {
  if (value.length > 512 || !/^[A-Za-z0-9_-]+$/.test(value)) throw new MemberQueryError("cursor", "Invalid member cursor");
  let cursor: unknown;
  try {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.toString("base64url") !== value) throw new Error("Noncanonical cursor");
    cursor = JSON.parse(bytes.toString("utf8"));
  } catch { throw new MemberQueryError("cursor", "Invalid member cursor"); }
  const c = cursor as Partial<Cursor> | null;
  if (!c || typeof c !== "object" || Array.isArray(c) || Object.keys(c).sort().join(",") !== "filter,id,number,v" ||
      c.v !== 1 || c.filter !== filter || !Number.isSafeInteger(c.number) || (c.number ?? 0) <= 0 || (c.number ?? 0) > 2_147_483_647 ||
      typeof c.id !== "string" || !uuid.test(c.id)) throw new MemberQueryError("cursor", "Invalid member cursor");
  return c as Cursor;
}

export async function listMembers(db: RouteDatabase, params: URLSearchParams) {
  const allowed = new Set(["q", "role", "dept", "cursor", "limit"]);
  for (const key of params.keys()) {
    if (!allowed.has(key) || params.getAll(key).length !== 1) throw new MemberQueryError(key, "Invalid member query");
  }
  const query = params.get("q") ?? "", role = params.get("role"), department = params.get("dept");
  if (query.length > 200 || query.includes("\0")) throw new MemberQueryError("q", "Invalid member search");
  if (role !== null && role !== "member" && role !== "mentor") throw new MemberQueryError("role", "Invalid member role");
  if (department !== null && (department.length > 1000 || department.includes("\0"))) throw new MemberQueryError("dept", "Invalid department key");
  const rawLimit = params.get("limit") ?? "8";
  if (!/^[1-9]\d{0,2}$/.test(rawLimit) || Number(rawLimit) > 100) throw new MemberQueryError("limit", "Limit must be between 1 and 100");
  const limit = Number(rawLimit), needle = foldQuery(query);
  const filter = createHash("sha256").update(JSON.stringify([needle, role, department])).digest("base64url");
  const cursorValue = params.get("cursor");
  const cursor = cursorValue === null ? null : decodeCursor(cursorValue, filter);
  const where = `${published}
    AND ($1::text = '' OR strpos(${foldSql("coalesce(u.display_name,'')")}, $1) > 0
      OR strpos(${foldSql("u.handle")}, $1) > 0
      OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(u.skills) skill WHERE strpos(${foldSql("skill")}, $1) > 0))
    AND ($2::text IS NULL OR u.role = $2) AND ($3::text IS NULL OR u.department = $3)`;
  const client = await db.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const total = await client.query<{ total: number }>(`SELECT count(*)::int AS total FROM users u WHERE ${where}`, [needle, role, department]);
    const page = await client.query<MemberRow>(`SELECT ${columns} FROM users u WHERE ${where}
      AND ($4::integer IS NULL OR (u.member_number,u.id) > ($4,$5::uuid))
      ORDER BY u.member_number,u.id LIMIT $6`, [needle, role, department, cursor?.number ?? null, cursor?.id ?? null, limit + 1]);
    await client.query("COMMIT");
    const rows = page.rows.slice(0, limit), last = rows.at(-1);
    const next = page.rows.length > limit && last ? Buffer.from(JSON.stringify({ v: 1, filter, number: last.member_number, id: last.id })).toString("base64url") : null;
    return { items: rows.map(summary), next_cursor: next, total: total.rows[0]!.total };
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}

export async function listFeaturedMembers(db: RouteDatabase) {
  const { rows } = await db.query<MemberRow>(`SELECT ${columns} FROM featured_members f JOIN users u ON u.id = f.user_id
    WHERE ${published} ORDER BY f.sort_order,u.id`);
  return rows.map(row => {
    const { skills: _skills, ...featured } = summary(row);
    return featured;
  });
}

export async function getMember(db: RouteDatabase, handle: string) {
  if (!/^[a-z0-9_]{3,20}$/.test(handle)) return null;
  const client = await db.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const { rows } = await client.query<DetailRow>(`SELECT ${columns},u.title,u.bio,u.show_wallet,
      CASE WHEN u.show_wallet THEN u.solana_address ELSE NULL END AS solana_address
      FROM users u WHERE ${published} AND u.handle = $1`, [handle]);
    const member = rows[0];
    if (!member) { await client.query("COMMIT"); return null; }
    const projects = await client.query<ProjectRow>(`SELECT id,title,result,description,image_url,tags,repo_url,demo_url,sort_order
      FROM projects WHERE user_id = $1 ORDER BY sort_order,id`, [member.id]);
    const badges = await client.query<BadgeRow>(`SELECT b.id,b.name,b.description,b.icon_url,b.icon,ub.awarded_at AS earned_at
      FROM user_badges ub JOIN badges b ON b.id = ub.badge_id
      WHERE ub.user_id = $1 AND ub.revoked_at IS NULL AND b.public
      ORDER BY ub.awarded_at,b.id`, [member.id]);
    await client.query("COMMIT");
    return { ...summary(member), title: member.title, bio: member.bio, show_wallet: member.show_wallet,
      solana_address: member.solana_address, projects: projects.rows,
      badges: badges.rows.map(badge => ({ ...badge, earned_at: badge.earned_at.toISOString() })) };
  } catch (error) { await client.query("ROLLBACK"); throw error; }
  finally { client.release(); }
}
