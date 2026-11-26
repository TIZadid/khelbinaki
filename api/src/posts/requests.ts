// "I'm in": a player asks to join a post. Only the post's host sees requests, and
// the two only get each other's Telegram once the host accepts.

export type RequestStatus = "pending" | "accepted" | "declined";

export const MAX_REQUESTS = 30;

export type RequestRow = { id: string; post_id: string; tg_id: string; note: string | null; status: RequestStatus };

/** What the host sees for each request on the site. */
export type HostRequest = {
  id: string;
  name: string;
  note: string | null;
  status: RequestStatus;
  created_at: string;
  verified: boolean;
  username: string | null;
};

/** Asking twice is harmless (one request per player per post). */
export async function addRequest(
  db: D1Database,
  id: string,
  postId: string,
  tgId: string,
  note: string | null,
): Promise<"created" | "duplicate" | "full"> {
  const count = await db.prepare("SELECT COUNT(*) AS n FROM requests WHERE post_id = ?").bind(postId).first<{ n: number }>();
  if ((count?.n ?? 0) >= MAX_REQUESTS) return "full";
  const res = await db
    .prepare("INSERT OR IGNORE INTO requests (id, post_id, tg_id, note) VALUES (?, ?, ?, ?)")
    .bind(id, postId, tgId, note)
    .run();
  return res.meta.changes > 0 ? "created" : "duplicate";
}

export async function listRequests(db: D1Database, postId: string): Promise<HostRequest[]> {
  const { results } = await db
    .prepare(
      `SELECT r.id, COALESCE(NULLIF(a.name, ''), 'A player') AS name, r.note, r.status, r.created_at,
         a.phone IS NOT NULL AS verified, a.username
       FROM requests r LEFT JOIN accounts a ON a.tg_id = r.tg_id
       WHERE r.post_id = ? ORDER BY r.created_at ASC, r.rowid ASC`,
    )
    .bind(postId)
    .all<HostRequest & { verified: number | boolean }>();
  return results.map((r) => ({ ...r, verified: Boolean(r.verified) }));
}

export async function getRequest(db: D1Database, id: string): Promise<RequestRow | null> {
  return db.prepare("SELECT id, post_id, tg_id, note, status FROM requests WHERE id = ?").bind(id).first<RequestRow>();
}

/** Only an unanswered request can be answered; false when it already was. */
export async function answerRequest(db: D1Database, id: string, status: "accepted" | "declined"): Promise<boolean> {
  const res = await db.prepare("UPDATE requests SET status = ? WHERE id = ? AND status = 'pending'").bind(status, id).run();
  return res.meta.changes > 0;
}

export async function myRequestStatus(db: D1Database, postId: string, tgId: string): Promise<RequestStatus | null> {
  const row = await db
    .prepare("SELECT status FROM requests WHERE post_id = ? AND tg_id = ?")
    .bind(postId, tgId)
    .first<{ status: RequestStatus }>();
  return row?.status ?? null;
}

/** The post is sorted: every unanswered request becomes a no. Returns who to tell. */
export async function declinePending(db: D1Database, postId: string): Promise<string[]> {
  const { results } = await db
    .prepare("UPDATE requests SET status = 'declined' WHERE post_id = ? AND status = 'pending' RETURNING tg_id")
    .bind(postId)
    .all<{ tg_id: string }>();
  return results.map((r) => r.tg_id);
}
