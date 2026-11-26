import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HOST,
  PLAYER,
  type TgUser,
  botButton,
  call,
  clearTables,
  createPost,
  mockTelegram,
  sent,
  shareNumber,
  signIn,
} from "./helpers";

let host = "";
let player = "";
beforeEach(async () => {
  mockTelegram();
  await clearTables();
  host = await signIn(HOST);
  player = await signIn(PLAYER);
});
afterEach(() => vi.restoreAllMocks());

const to = (user: TgUser) => sent.filter((m) => String(m.body.chat_id) === String(user.id));
const lastTo = (user: TgUser) => to(user).at(-1);
const buttons = (m: { body: Record<string, unknown> } | undefined) => JSON.stringify(m?.body.reply_markup ?? "");

/** The request id from the Accept button in the host's latest message. */
const requestIdFrom = (m: { body: Record<string, unknown> } | undefined) => /"ok:([^"]+)"/.exec(buttons(m))?.[1] as string;

describe("I'm in (from the site)", () => {
  it("needs a sign-in, and a way for the host to reach the player", async () => {
    const post = await createPost(host);
    expect((await call("POST", `/posts/${post.id}/requests`, {})).status).toBe(401);
    const res = await call("POST", `/posts/${post.id}/requests`, {}, player);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "needs_contact" });
  });

  it("messages the host with Accept / No thanks, once per player", async () => {
    const post = await createPost(host);
    await shareNumber(PLAYER);
    const res = await call("POST", `/posts/${post.id}/requests`, { note: "Can do 90 min" }, player);
    expect(res.status).toBe(201);
    const message = lastTo(HOST);
    expect(message?.body.text).toMatch(/Mehedi Hasan \(verified number\) wants in/);
    expect(message?.body.text).toMatch(/Can do 90 min/);
    expect(buttons(message)).toMatch(/"no:/);

    const again = await call("POST", `/posts/${post.id}/requests`, {}, player);
    expect(again.status).toBe(200);
    expect(to(HOST).filter((m) => /wants in/.test(String(m.body.text)))).toHaveLength(1);
    expect(await (await call("GET", `/posts/${post.id}/me`, undefined, player)).json()).toEqual({ host: false, request: "pending" });
    expect(await (await call("GET", `/posts/${post.id}/me`, undefined, host)).json()).toEqual({ host: true, request: null });
  });

  it("refuses the host's own post, closed posts and unknown posts", async () => {
    const post = await createPost(host);
    expect(await (await call("POST", `/posts/${post.id}/requests`, {}, host)).json()).toEqual({ error: "own_post" });
    await shareNumber(PLAYER);
    await call("PATCH", `/posts/${post.id}`, { status: "filled" }, host);
    expect((await call("POST", `/posts/${post.id}/requests`, {}, player)).status).toBe(410);
    expect((await call("POST", "/posts/nope/requests", {}, player)).status).toBe(404);
    expect((await call("POST", `/posts/${post.id}/requests`, { note: "x".repeat(201) }, player)).status).toBe(400);
  });
});

describe("Accept / No thanks", () => {
  it("accepting gives each side the other's Telegram", async () => {
    const post = await createPost(host);
    await shareNumber(PLAYER);
    await call("POST", `/posts/${post.id}/requests`, {}, player);
    const id = requestIdFrom(lastTo(HOST));

    const list = (await (await call("GET", `/posts/${post.id}/requests`, undefined, host)).json()) as { requests: unknown[] };
    expect(list.requests).toEqual([
      expect.objectContaining({ id, name: "Mehedi Hasan", status: "pending", verified: true, username: null }),
    ]);
    expect((await call("GET", `/posts/${post.id}/requests`, undefined, player)).status).toBe(403);
    expect((await call("POST", `/requests/${id}/accept`, {}, player)).status).toBe(403);

    sent.length = 0;
    expect(await (await call("POST", `/requests/${id}/accept`, {}, host)).json()).toEqual({ ok: true, changed: true });
    // The host gets the player's contact card (no username), the player gets the host's t.me link.
    expect(to(HOST).some((m) => m.method === "sendContact" && m.body.phone_number === "+8801912345678")).toBe(true);
    expect(lastTo(PLAYER)?.body.text).toMatch(/you're in/i);
    expect(lastTo(PLAYER)?.body.text).toContain("https://t.me/rafi_fc");

    expect(await (await call("POST", `/requests/${id}/decline`, {}, host)).json()).toEqual({ ok: true, changed: false });
  });

  it("no thanks sends the player a polite no", async () => {
    const post = await createPost(host);
    await shareNumber(PLAYER);
    await call("POST", `/posts/${post.id}/requests`, {}, player);
    await call("POST", `/requests/${requestIdFrom(lastTo(HOST))}/decline`, {}, host);
    expect(lastTo(PLAYER)?.body.text).toMatch(/no thanks this time/i);
  });

  it("marking filled tells everyone still waiting", async () => {
    const post = await createPost(host);
    await shareNumber(PLAYER);
    await call("POST", `/posts/${post.id}/requests`, {}, player);
    await call("PATCH", `/posts/${post.id}`, { status: "filled" }, host);
    expect(lastTo(PLAYER)?.body.text).toMatch(/is sorted/i);
    const row = await env.DB.prepare("SELECT status FROM requests").first<{ status: string }>();
    expect(row?.status).toBe("declined");
  });
});

describe("buttons inside Telegram", () => {
  it("I'm in from an alert, then Accept from the host's message", async () => {
    const post = await createPost(host);
    await botButton(PLAYER, `in:${post.id}`);
    // No username or number yet: the bot asks for the number.
    expect(lastTo(PLAYER)?.body.reply_markup).toMatchObject({ keyboard: [[{ request_contact: true }]] });

    await shareNumber(PLAYER);
    await botButton(PLAYER, `in:${post.id}`);
    expect(sent.at(-1)).toMatchObject({ method: "answerCallbackQuery", body: { text: expect.stringMatching(/sent/i) } });
    const id = requestIdFrom(lastTo(HOST));

    await botButton(PLAYER, `ok:${id}`); // not the host
    expect(sent.at(-1)?.body.text).toMatch(/only the host/i);
    await botButton(HOST, `ok:${id}`);
    expect(sent.some((m) => m.method === "editMessageText" && /Accepted/.test(String(m.body.text)))).toBe(true);
    expect(lastTo(PLAYER)?.body.text).toMatch(/you're in/i);
  });

  it("the host's post card marks filled, reopens, and deletes after a confirm", async () => {
    const post = await createPost(host);
    const status = async () =>
      (await env.DB.prepare("SELECT status FROM posts WHERE id = ?").bind(post.id).first<{ status: string }>())?.status;

    await botButton(PLAYER, `fill:${post.id}`);
    expect(await status()).toBe("open");
    await botButton(HOST, `fill:${post.id}`);
    expect(await status()).toBe("filled");
    await botButton(HOST, `open:${post.id}`);
    expect(await status()).toBe("open");

    await botButton(HOST, `del:${post.id}`);
    expect(await status()).toBe("open");
    expect(buttons(sent.find((m) => m.method === "editMessageText" && /for good/.test(String(m.body.text))))).toContain(`delok:${post.id}`);
    await botButton(HOST, `delok:${post.id}`);
    expect(await status()).toBeUndefined();
  });
});

describe("alerts for a signed-in person", () => {
  it("saves boards and places on the bot they use, and turns off", async () => {
    expect(await (await call("GET", "/me/alerts", undefined, player)).json()).toEqual({ on: false, regions: [], boards: [] });
    const saved = await call("PUT", "/me/alerts", { boards: ["gk_needed"], regions: ["dhaka", "atlantis"] }, player);
    expect(await saved.json()).toEqual({ on: true, regions: ["dhaka"], boards: ["gk_needed"] });
    const row = await env.DB.prepare("SELECT channel, address FROM alerts").first<{ channel: string; address: string }>();
    expect(row).toEqual({ channel: "telegram", address: String(PLAYER.id) });
    expect((await call("PUT", "/me/alerts", { boards: [] }, player)).status).toBe(400);
    expect(await (await call("DELETE", "/me/alerts", undefined, player)).json()).toMatchObject({ on: false });
    expect((await call("GET", "/me/alerts")).status).toBe(401);
  });
});
