import { authHeaders } from "./account";
import type { ListingType } from "./listing";

export type PostStatus = "open" | "filled" | "archived";

export type PublicPost = {
  id: string;
  listing_type: ListingType;
  team_name: string | null;
  players_per_side: number | null;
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

export const API_URL: string = import.meta.env.VITE_API_URL ?? "https://khelbinaki-api.zlabz.workers.dev";

/** Both boards in one request; pages split them by listing_type. */
export async function fetchFeed(signal?: AbortSignal): Promise<PublicPost[]> {
  const res = await fetch(`${API_URL}/posts?type=all`, { signal });
  if (!res.ok) throw new Error(`Feed request failed (${res.status})`);
  const data = (await res.json()) as { posts: PublicPost[] };
  return data.posts;
}

export async function fetchPost(id: string, signal?: AbortSignal): Promise<PublicPost | null> {
  const res = await fetch(`${API_URL}/posts/${encodeURIComponent(id)}`, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Post request failed (${res.status})`);
  const data = (await res.json()) as { post?: PublicPost };
  return data.post ?? null;
}

export type ApiFailure = { error: string; fields?: Record<string, string> };
export type ApiResult<T> = { ok: true; data: T } | { ok: false; failure: ApiFailure };

/** Every call that needs to know who you are sends the Telegram session. */
async function send<T>(method: string, path: string, body?: unknown): Promise<ApiResult<T>> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...authHeaders() },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  if (!res) return { ok: false, failure: { error: "offline" } };
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.ok) return { ok: true, data: data as T };
  return { ok: false, failure: { error: String(data.error ?? "failed"), fields: data.fields as Record<string, string> | undefined } };
}

export type PostInput = {
  listing_type: ListingType;
  team_name?: string;
  players_per_side: number;
  host_name: string;
  area: string;
  district: string;
  turf_name?: string;
  start_datetime: string;
  duration_minutes?: number;
  cost_per_head?: number;
  slots_needed: number;
  notes?: string;
};

/** Needs a signed-in host the bot can reach ("needs_contact" otherwise). */
export const createPost = (input: PostInput) => send<{ post: PublicPost }>("POST", "/posts", input);
export const updatePost = (id: string, input: PostInput) => send<{ post: PublicPost }>("PUT", `/posts/${encodeURIComponent(id)}`, input);
export const setPostStatus = (id: string, status: "open" | "filled") =>
  send<{ post: PublicPost }>("PATCH", `/posts/${encodeURIComponent(id)}`, { status });
export const deletePost = (id: string) => send<{ ok: true }>("DELETE", `/posts/${encodeURIComponent(id)}`);

export type RequestStatus = "pending" | "accepted" | "declined";
export type Viewer = { host: boolean; request: RequestStatus | null };

/** Is the signed-in person this post's host, and have they already offered? */
export const fetchViewer = (id: string) => send<Viewer>("GET", `/posts/${encodeURIComponent(id)}/me`);

/** "I'm in": the host gets a Telegram message with Accept / No thanks. */
export const sendRequest = (id: string, note: string) =>
  send<{ ok: true }>("POST", `/posts/${encodeURIComponent(id)}/requests`, note.trim() ? { note: note.trim() } : {});

export type HostRequest = {
  id: string;
  name: string;
  note: string | null;
  status: RequestStatus;
  created_at: string;
  verified: boolean;
  username: string | null;
};

export const fetchRequests = (id: string) => send<{ requests: HostRequest[] }>("GET", `/posts/${encodeURIComponent(id)}/requests`);
export const answerRequest = (requestId: string, accept: boolean) =>
  send<{ ok: true; changed: boolean }>("POST", `/requests/${encodeURIComponent(requestId)}/${accept ? "accept" : "decline"}`, {});

export type MyAlerts = { on: boolean; regions: string[]; boards: ListingType[] };
export const fetchMyAlerts = () => send<MyAlerts>("GET", "/me/alerts");
export const saveMyAlerts = (boards: ListingType[], regions: string[]) => send<MyAlerts>("PUT", "/me/alerts", { boards, regions });
export const turnOffMyAlerts = () => send<MyAlerts>("DELETE", "/me/alerts");

/** How many keepers get GK Lagbe alerts. */
export async function fetchStats(signal?: AbortSignal): Promise<{ keepers: number }> {
  const res = await fetch(`${API_URL}/stats`, { signal });
  if (!res.ok) throw new Error(`Stats request failed (${res.status})`);
  return (await res.json()) as { keepers: number };
}
