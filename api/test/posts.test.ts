import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOST, PLAYER, app, call, clearTables, createPost, mockTelegram, sent, signIn, validPost } from "./helpers";

// The test plugin keeps D1 data across tests in a file, so start each test empty.
let host = "";
beforeEach(async () => {
  mockTelegram();
  await clearTables();
  host = await signIn(HOST); // HOST has a Telegram username, so players can reach them
});
afterEach(() => vi.restoreAllMocks());

const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  call(method, path, body, undefined, headers);
const create = (overrides: Record<string, unknown> = {}) => createPost(host, overrides);

async function insertRaw(id: string, start: string, status = "open") {
  await env.DB.prepare(
    "INSERT INTO posts (id, host_name, phone, area, district, division, start_datetime, status, edit_token) VALUES (?, 'X', '8801711111111', 'Mirpur', 'dhaka', 'div-dhaka', ?, ?, 'old-token')",
  )
    .bind(id, start, status)
    .run();
}

describe("POST /posts", () => {
  it("creates a post owned by the signed-in host and sends them a post card", async () => {
    const post = await create();
    expect(post).toMatchObject({
      listing_type: "gk_needed",
      host_name: "Rafi",
      area: "Mirpur",
      district: "dhaka",
      division: "div-dhaka",
      turf_name: "Kings Arena",
      start_datetime: "2026-10-01T14:00:00.000Z",
      cost_per_head: 150,
      slots_needed: 1,
      status: "open",
    });
    expect(post.id).toMatch(/^[0-9A-Za-z]{10}$/);
    for (const secret of ["edit_token", "phone", "owner_tg_id"]) expect(post).not.toHaveProperty(secret);
    const owner = await env.DB.prepare("SELECT owner_tg_id FROM posts WHERE id = ?").bind(post.id).first<{ owner_tg_id: string }>();
    expect(owner?.owner_tg_id).toBe(String(HOST.id));

    const card = sent.find((m) => m.method === "sendMessage" && m.body.chat_id === String(HOST.id));
    expect(card?.body.text).toMatch(/your post is up/i);
    expect(JSON.stringify(card?.body.reply_markup)).toContain(`fill:${post.id}`);
  });

  it("needs a signed-in host", async () => {
    expect((await send("POST", "/posts", validPost)).status).toBe(401);
    expect((await call("POST", "/posts", validPost, "x".repeat(43))).status).toBe(401);
  });

  it("asks a host nobody could reach to share their number first", async () => {
    const player = await signIn(PLAYER); // no username, no shared number
    const res = await call("POST", "/posts", validPost, player);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "needs_contact" });
  });

  it("returns field errors", async () => {
    const res = await call("POST", "/posts", { ...validPost, area: "" }, host);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "validation", fields: { area: "Required" } });
  });

  it("rejects bad JSON", async () => {
    const res = await app.request(
      "/posts",
      { method: "POST", body: "{", headers: { "Content-Type": "application/json", Authorization: `Bearer ${host}` } },
      env,
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_json" });
  });
});

describe("GET /posts (feed)", () => {
  it("lists only upcoming, non-archived posts, soonest first, without secrets", async () => {
    const later = await create({ start_datetime: "2026-10-02T14:00:00.000Z" });
    const sooner = await create({ start_datetime: "2026-10-01T12:00:00.000Z" });
    await insertRaw("past000001", "2026-10-01T09:59:59.000Z");
    await insertRaw("archived01", "2026-10-03T10:00:00.000Z", "archived");
    await insertRaw("filled0001", "2026-10-04T10:00:00.000Z", "filled");

    const res = await send("GET", "/posts");
    expect(res.status).toBe(200);
    const { posts } = (await res.json()) as { posts: Record<string, unknown>[] };
    expect(posts.map((p) => p.id)).toEqual([sooner.id, later.id, "filled0001"]);
    for (const p of posts) {
      expect(p).not.toHaveProperty("edit_token");
      expect(p).not.toHaveProperty("phone");
    }
  });

  it("keeps the two boards apart: keeper posts by default, opponents or both on request", async () => {
    const keeper = await create();
    const match = await create({ listing_type: "opponent_needed", team_name: "FC Mirpur", players_per_side: 6, start_datetime: "2026-10-01T15:00:00.000Z" });
    const ids = async (query: string) =>
      ((await (await send("GET", `/posts${query}`)).json()) as { posts: { id: string }[] }).posts.map((p) => p.id);

    expect(await ids("")).toEqual([keeper.id]);
    expect(await ids("?type=opponent_needed")).toEqual([match.id]);
    expect(await ids("?type=all")).toEqual([keeper.id, match.id]);
    expect((await send("GET", "/posts?type=nope")).status).toBe(400);
    expect(match).toMatchObject({ team_name: "FC Mirpur", players_per_side: 6, slots_needed: 1 });
  });

  it("filters by area, case-insensitively", async () => {
    await create({ area: "Mirpur" });
    await create({ area: "Agrabad" });
    const { posts } = (await (await send("GET", "/posts?area=agrabad")).json()) as { posts: { area: string }[] };
    expect(posts.map((p) => p.area)).toEqual(["Agrabad"]);
  });
});

describe("GET /posts/:id", () => {
  it("returns a post, or 404", async () => {
    const post = await create();
    const res = await send("GET", `/posts/${post.id}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ post });
    expect((await send("GET", "/posts/nope")).status).toBe(404);
  });
});

describe("PUT /posts/:id (edit)", () => {
  it("lets the host change the details but not the board", async () => {
    const post = await create();
    const res = await call("PUT", `/posts/${post.id}`, { ...validPost, area: "Uttara", listing_type: "opponent_needed" }, host);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ post: { id: post.id, area: "Uttara", listing_type: "gk_needed" } });
  });

  it("refuses anyone else, and checks the fields", async () => {
    const post = await create();
    const player = await signIn(PLAYER);
    expect((await call("PUT", `/posts/${post.id}`, validPost, player)).status).toBe(403);
    expect((await send("PUT", `/posts/${post.id}`, validPost)).status).toBe(403);
    expect((await call("PUT", `/posts/${post.id}`, { ...validPost, area: "" }, host)).status).toBe(400);
    expect((await call("PUT", "/posts/nope", validPost, host)).status).toBe(404);
  });
});

describe("PATCH /posts/:id", () => {
  it("marks filled and reopens for the signed-in host", async () => {
    const post = await create();
    const filled = await call("PATCH", `/posts/${post.id}`, { status: "filled" }, host);
    expect(filled.status).toBe(200);
    expect(await filled.json()).toMatchObject({ post: { id: post.id, status: "filled" } });
    const reopened = await call("PATCH", `/posts/${post.id}`, { status: "open" }, host);
    expect(await reopened.json()).toMatchObject({ post: { status: "open" } });
  });

  it("still accepts the edit token on posts from before Telegram-only", async () => {
    await insertRaw("oldpost001", "2026-10-02T10:00:00.000Z");
    const res = await send("PATCH", "/posts/oldpost001", { edit_token: "old-token", status: "filled" });
    expect(await res.json()).toMatchObject({ post: { status: "filled" } });
  });

  it("refuses anyone else, an unknown id, or a bad status", async () => {
    const post = await create();
    const player = await signIn(PLAYER);
    expect((await call("PATCH", `/posts/${post.id}`, { status: "filled" }, player)).status).toBe(403);
    expect((await send("PATCH", `/posts/${post.id}`, { edit_token: "wrong", status: "filled" })).status).toBe(403);
    expect((await call("PATCH", "/posts/nope", { status: "filled" }, host)).status).toBe(404);
    expect((await call("PATCH", `/posts/${post.id}`, { status: "archived" }, host)).status).toBe(400);
    const { post: after } = (await (await send("GET", `/posts/${post.id}`)).json()) as { post: { status: string } };
    expect(after.status).toBe("open");
  });
});

describe("DELETE /posts/:id", () => {
  it("deletes the post and its requests for the host", async () => {
    const post = await create();
    await env.DB.prepare("INSERT INTO requests (id, post_id, tg_id) VALUES ('r1', ?, '222')").bind(post.id).run();

    const res = await call("DELETE", `/posts/${post.id}`, undefined, host);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect((await send("GET", `/posts/${post.id}`)).status).toBe(404);
    const { results } = await env.DB.prepare("SELECT id FROM requests").all();
    expect(results).toHaveLength(0);
  });

  it("refuses anyone else, and 404s an unknown post", async () => {
    const post = await create();
    expect((await send("DELETE", `/posts/${post.id}`, undefined, { Authorization: "Bearer wrong" })).status).toBe(403);
    expect((await send("DELETE", `/posts/${post.id}`)).status).toBe(403);
    expect((await call("DELETE", "/posts/nope", undefined, host)).status).toBe(404);
    expect((await send("GET", `/posts/${post.id}`)).status).toBe(200);
  });
});

describe("GET /stats", () => {
  it("counts alerts that follow GK Lagbe", async () => {
    await env.DB.prepare("DELETE FROM alerts").run();
    await env.DB.prepare(
      `INSERT INTO alerts (id, channel, address, regions, boards) VALUES
        ('a', 'push', 'https://p/1', '', 'gk_needed'),
        ('b', 'telegram', '1', '', 'gk_needed'),
        ('c', 'push', 'https://p/2', '', 'gk_needed,opponent_needed'),
        ('d', 'telegram_opp', '2', '', 'opponent_needed')`,
    ).run();
    expect(await (await send("GET", "/stats")).json()).toEqual({ keepers: 3 });
  });
});

describe("CORS", () => {
  it("allows the site and its previews, not other origins", async () => {
    const allowed = await send("GET", "/posts", undefined, { Origin: "https://khelbinaki.zlabz.workers.dev" });
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe("https://khelbinaki.zlabz.workers.dev");
    const preview = await send("GET", "/posts", undefined, { Origin: "https://ab12cd34-khelbinaki.zlabz.workers.dev" });
    expect(preview.headers.get("Access-Control-Allow-Origin")).toBe("https://ab12cd34-khelbinaki.zlabz.workers.dev");
    const other = await send("GET", "/posts", undefined, { Origin: "https://evil.example" });
    expect(other.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("answers preflight for PATCH", async () => {
    const res = await app.request(
      "/posts/x",
      { method: "OPTIONS", headers: { Origin: "http://localhost:5173", "Access-Control-Request-Method": "PATCH" } },
      env,
    );
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Methods")).toContain("PATCH");
    expect(res.headers.get("Access-Control-Allow-Methods")).toContain("DELETE");
  });
});
