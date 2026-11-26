import { randomToken } from "../lib/random";
import type { ContactMode, ListingType, NewPost } from "./validate";

export type PostStatus = "open" | "filled" | "archived";

export type PublicPost = {
  id: string;
  listing_type: ListingType;
  team_name: string | null;
  players_per_side: number | null;
  contact_mode: ContactMode;
  host_name: string;
  area: string;
  district: string;
  division: string;
  turf_name: string | null;
  start_datetime: string;
  duration_minutes: number | null;
  cost_per_head: number | null;
  slots_needed: number;
  notes: string | null;
  status: PostStatus;
  created_at: string;
};

// Everything except edit_token, phone and owner_tg_id (all private) and lat/lng (unused for now).
export const PUBLIC_COLUMNS =
  "id, listing_type, team_name, players_per_side, contact_mode, host_name, area, district, division, turf_name, start_datetime, duration_minutes, cost_per_head, slots_needed, notes, status, created_at";

const FEED_LIMIT = 100;

/**
 * A new post always belongs to a Telegram account. The old phone / contact-mode /
 * edit-token columns are filled with placeholders nobody ever sees.
 */
export async function insertPost(db: D1Database, id: string, ownerTgId: string, post: NewPost): Promise<PublicPost> {
  const row = await db
    .prepare(
      `INSERT INTO posts (id, listing_type, team_name, players_per_side, host_name, phone, area, district, division, turf_name, start_datetime, duration_minutes, cost_per_head, slots_needed, notes, contact_mode, edit_token, owner_tg_id)
       VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'requests', ?, ?)
       RETURNING ${PUBLIC_COLUMNS}`,
    )
    .bind(
      id,
      post.listing_type,
      post.team_name,
      post.players_per_side,
      post.host_name,
      post.area,
      post.district,
      post.division,
      post.turf_name,
      post.start_datetime,
      post.duration_minutes,
      post.cost_per_head,
      post.slots_needed,
      post.notes,
      randomToken(),
      ownerTgId,
    )
    .first<PublicPost>();
  if (!row) throw new Error("insert returned no row");
  return row;
}

/** The host changes the details. The board (listing_type) can't change. */
export async function updatePost(db: D1Database, id: string, post: NewPost): Promise<PublicPost | null> {
  return db
    .prepare(
      `UPDATE posts SET team_name = ?, players_per_side = ?, host_name = ?, area = ?, district = ?, division = ?, turf_name = ?,
         start_datetime = ?, duration_minutes = ?, cost_per_head = ?, slots_needed = ?, notes = ?
       WHERE id = ? AND status != 'archived'
       RETURNING ${PUBLIC_COLUMNS}`,
    )
    .bind(
      post.listing_type === "opponent_needed" ? post.team_name : null,
      post.players_per_side,
      post.host_name,
      post.area,
      post.district,
      post.division,
      post.turf_name,
      post.start_datetime,
      post.duration_minutes,
      post.cost_per_head,
      post.slots_needed,
      post.notes,
      id,
    )
    .first<PublicPost>();
}

export async function listFeed(
  db: D1Database,
  now: Date,
  // "all" returns both boards mixed; callers split them by listing_type.
  opts: { area?: string; district?: string; listingType?: ListingType | "all" } = {},
): Promise<PublicPost[]> {
  const where = ["status != 'archived'", "start_datetime > ?"];
  const params: unknown[] = [now.toISOString()];
  const type = opts.listingType ?? "gk_needed";
  if (type !== "all") {
    where.push("listing_type = ?");
    params.push(type);
  }
  if (opts.area) {
    where.push("area = ? COLLATE NOCASE");
    params.push(opts.area);
  }
  if (opts.district) {
    where.push("district = ?");
    params.push(opts.district.toLowerCase());
  }
  const { results } = await db
    .prepare(`SELECT ${PUBLIC_COLUMNS} FROM posts WHERE ${where.join(" AND ")} ORDER BY start_datetime ASC LIMIT ${FEED_LIMIT}`)
    .bind(...params)
    .all<PublicPost>();
  return results;
}

export async function getPost(db: D1Database, id: string): Promise<PublicPost | null> {
  return db.prepare(`SELECT ${PUBLIC_COLUMNS} FROM posts WHERE id = ?`).bind(id).first<PublicPost>();
}

export type Ownership = { owner_tg_id: string | null; edit_token: string; status: PostStatus; start_datetime: string };

export async function ownership(db: D1Database, id: string): Promise<Ownership | null> {
  return db.prepare("SELECT owner_tg_id, edit_token, status, start_datetime FROM posts WHERE id = ?").bind(id).first<Ownership>();
}

/** Signed-in owner, or (posts from before 2026-11-26) the old edit token. */
export function isOwner(row: Ownership, tgId: string | null, token: string | undefined): boolean {
  return Boolean((tgId && row.owner_tg_id === tgId) || (token && row.edit_token === token));
}

export async function setStatus(db: D1Database, id: string, status: "open" | "filled"): Promise<boolean> {
  const res = await db.prepare("UPDATE posts SET status = ? WHERE id = ? AND status != 'archived'").bind(status, id).run();
  return res.meta.changes > 0;
}

/** Removes a post and every request sent to it. */
export async function deletePost(db: D1Database, id: string): Promise<void> {
  // Requests first, so this never depends on foreign-key cascades being on.
  await db.batch([
    db.prepare("DELETE FROM requests WHERE post_id = ?").bind(id),
    db.prepare("DELETE FROM interests WHERE post_id = ?").bind(id),
    db.prepare("DELETE FROM posts WHERE id = ?").bind(id),
  ]);
}
