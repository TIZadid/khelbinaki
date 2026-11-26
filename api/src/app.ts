import { type Context, Hono } from "hono";
import { cors } from "hono/cors";
import { notifyNewPost } from "./alerts/notify";
import {
  createLinkCode,
  createSession,
  deleteAccount,
  ensureAccount,
  endSession,
  getAccount,
  ownedPosts,
  pollLinkCode,
  redeemOtp,
  sessionAccount,
  updateProfile,
  validateProfile,
} from "./auth/accounts";
import { type TelegramMessage, authReply, botForBoard, botsFor, replyTo, sendTelegram } from "./alerts/bots";
import {
  type BotKey,
  channelOf,
  deleteAlert,
  normalizeBoards,
  normalizeRegions,
  saveAlert,
  saveTelegramCode,
  telegramChatFor,
  telegramStatus,
  updateAlertRegions,
} from "./alerts/repo";
import { isAllowedOrigin } from "./lib/origins";
import { randomId } from "./lib/random";
import type { VerifyHuman } from "./lib/turnstile";
import { deletePost, getPost, insertPost, listFeed, ownership, updatePost } from "./posts/repo";
import { listRequests, myRequestStatus } from "./posts/requests";
import { LISTING_TYPES, type ListingType, validateNewPost, validateRequestNote } from "./posts/validate";
import { type CallbackQuery, authorize, changeStatus, decide, handleCallback, requestToJoin, sendPostCard } from "./telegram/flow";

export type Deps = {
  verifyHuman: (env: Env) => VerifyHuman;
  now: () => Date;
};

type Ctx = Context<{ Bindings: Env }>;

const bearer = (c: Ctx) => c.req.header("Authorization")?.replace(/^Bearer\s+/i, "") || undefined;

/** Runs after the response when deployed; tests have no ExecutionContext, so they wait. */
async function later(c: Ctx, work: Promise<unknown>) {
  const safe = work.catch(() => undefined);
  try {
    c.executionCtx.waitUntil(safe);
  } catch {
    await safe;
  }
}

const readRegions = (body: Record<string, unknown>) =>
  normalizeRegions(Array.isArray(body.regions) ? body.regions.filter((r): r is string => typeof r === "string") : []);


async function readObject(c: Ctx): Promise<Record<string, unknown> | null> {
  const body = await c.req.json<unknown>().catch(() => null);
  return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : null;
}

export function createApp(deps: Deps) {
  const app = new Hono<{ Bindings: Env }>();

  const isHuman = async (c: Ctx, body: Record<string, unknown>) => {
    const token = body.turnstile_token;
    return typeof token === "string" && (await deps.verifyHuman(c.env)(token, c.req.header("CF-Connecting-IP") ?? null));
  };

  app.use(
    "*",
    cors({
      origin: (origin, c) => (isAllowedOrigin(origin, c.env.ALLOWED_ORIGINS) ? origin : null),
      allowMethods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
      maxAge: 86400,
    }),
  );

  app.get("/health", (c) => c.json({ ok: true }));

  app.get("/posts", async (c) => {
    const area = c.req.query("area")?.trim() || undefined;
    const district = c.req.query("district")?.trim() || undefined;
    // Old clients (and the push service worker) omit type and get the keeper board.
    const rawType = c.req.query("type")?.trim();
    if (rawType && rawType !== "all" && !(LISTING_TYPES as readonly string[]).includes(rawType)) {
      return c.json({ error: "validation", fields: { type: "Use gk_needed, opponent_needed or all" } }, 400);
    }
    const listingType = (rawType || "gk_needed") as ListingType | "all";
    return c.json({ posts: await listFeed(c.env.DB, deps.now(), { area, district, listingType }) });
  });

  app.get("/posts/:id", async (c) => {
    const post = await getPost(c.env.DB, c.req.param("id"));
    return post ? c.json({ post }) : c.json({ error: "not_found" }, 404);
  });

  // Posting needs a Telegram account the host can be reached on.
  app.post("/posts", async (c) => {
    const owner = await sessionAccount(c.env.DB, c.req.header("Authorization"));
    if (!owner) return c.json({ error: "signed_out" }, 401);
    const body = await readObject(c);
    if (!body) return c.json({ error: "invalid_json" }, 400);
    const result = validateNewPost(body, deps.now());
    if (!result.ok) return c.json({ error: "validation", fields: result.errors }, 400);
    if (!(await getAccount(c.env.DB, owner))?.reachable) return c.json({ error: "needs_contact" }, 409);

    const post = await insertPost(c.env.DB, randomId(), owner, result.value);
    // The host's card and the alerts go out after the response.
    await later(c, Promise.all([sendPostCard(c.env, post, owner), notifyNewPost(c.env, post)]));
    return c.json({ post }, 201);
  });

  // The host changes the details (same rules as posting).
  app.put("/posts/:id", async (c) => {
    const id = c.req.param("id");
    const denied = await authorize(c.env, id, await sessionAccount(c.env.DB, c.req.header("Authorization")));
    if (denied) return c.json({ error: denied.error }, denied.status);
    const before = await getPost(c.env.DB, id);
    const result = validateNewPost({ ...((await readObject(c)) ?? {}), listing_type: before?.listing_type }, deps.now());
    if (!result.ok) return c.json({ error: "validation", fields: result.errors }, 400);
    const post = await updatePost(c.env.DB, id, result.value);
    return post ? c.json({ post }) : c.json({ error: "closed" }, 410);
  });

  // Mark filled / reopen. Filled tells everyone still waiting.
  app.patch("/posts/:id", async (c) => {
    const id = c.req.param("id");
    const { edit_token, status } = (await readObject(c)) ?? {};
    if (status !== "open" && status !== "filled") return c.json({ error: "validation" }, 400);
    const tgId = await sessionAccount(c.env.DB, c.req.header("Authorization"));
    const denied = await authorize(c.env, id, tgId, typeof edit_token === "string" ? edit_token : undefined);
    if (denied) return c.json({ error: denied.error }, denied.status);
    await changeStatus(c.env, id, status);
    return c.json({ post: await getPost(c.env.DB, id) });
  });

  // Host only: gone for good, with any requests.
  app.delete("/posts/:id", async (c) => {
    const id = c.req.param("id");
    const tgId = await sessionAccount(c.env.DB, c.req.header("Authorization"));
    const denied = await authorize(c.env, id, tgId, tgId ? undefined : bearer(c));
    if (denied) return c.json({ error: denied.error }, denied.status);
    await deletePost(c.env.DB, id);
    return c.json({ ok: true });
  });

  // Who's looking at this post: its host, a player who already offered, or neither.
  app.get("/posts/:id/me", async (c) => {
    const id = c.req.param("id");
    const row = await ownership(c.env.DB, id);
    if (!row) return c.json({ error: "not_found" }, 404);
    const tgId = await sessionAccount(c.env.DB, c.req.header("Authorization"));
    if (!tgId) return c.json({ host: false, request: null });
    return c.json({ host: row.owner_tg_id === tgId, request: await myRequestStatus(c.env.DB, id, tgId) });
  });

  // "I'm in": the host gets a Telegram message with Accept / No thanks.
  app.post("/posts/:id/requests", async (c) => {
    const tgId = await sessionAccount(c.env.DB, c.req.header("Authorization"));
    if (!tgId) return c.json({ error: "signed_out" }, 401);
    const note = validateRequestNote((await readObject(c)) ?? {});
    if (!note.ok) return c.json({ error: "validation", fields: note.errors }, 400);
    const result = await requestToJoin(c.env, c.req.param("id"), tgId, note.value, deps.now());
    if ("error" in result) return c.json({ error: result.error }, result.status);
    return c.json({ ok: true }, result.created ? 201 : 200);
  });

  // Host only.
  app.get("/posts/:id/requests", async (c) => {
    const id = c.req.param("id");
    const denied = await authorize(c.env, id, await sessionAccount(c.env.DB, c.req.header("Authorization")));
    if (denied) return c.json({ error: denied.error }, denied.status);
    return c.json({ requests: await listRequests(c.env.DB, id) });
  });

  // Accept: both get each other's Telegram. No thanks: the player gets a polite no.
  for (const [path, decision] of [["accept", "accepted"], ["decline", "declined"]] as const) {
    app.post(`/requests/:id/${path}`, async (c) => {
      const tgId = await sessionAccount(c.env.DB, c.req.header("Authorization"));
      if (!tgId) return c.json({ error: "signed_out" }, 401);
      const result = await decide(c.env, c.req.param("id"), tgId, decision);
      if ("error" in result) return c.json({ error: result.error }, result.status);
      return c.json({ ok: true, changed: result.changed });
    });
  }

  // How many keepers hear about new GK Lagbe games (every channel counts once).
  app.get("/stats", async (c) => {
    const row = await c.env.DB.prepare(
      "SELECT COUNT(*) AS n FROM alerts WHERE instr(',' || boards || ',', ',gk_needed,') > 0",
    ).first<{ n: number }>();
    c.header("Cache-Control", "public, max-age=300");
    return c.json({ keepers: row?.n ?? 0 });
  });

  // Someone asks to hear about new posts on one or both boards, near them.
  app.post("/alerts", async (c) => {
    const body = await readObject(c);
    if (!body) return c.json({ error: "invalid_json" }, 400);
    if (!(await isHuman(c, body))) return c.json({ error: "captcha_failed" }, 403);

    const regions = readRegions(body);
    const boards = body.boards === undefined ? "gk_needed" : normalizeBoards(body.boards);
    if (!boards) return c.json({ error: "validation", fields: { boards: "Pick at least one board" } }, 400);
    const subscription = body.subscription as { endpoint?: unknown } | undefined;
    if (typeof subscription?.endpoint !== "string" || !/^https:\/\//.test(subscription.endpoint)) {
      return c.json({ error: "validation", fields: { subscription: "A push subscription is required" } }, 400);
    }

    await saveAlert(c.env.DB, randomId(12), "push", subscription.endpoint, regions, boards);
    return c.json({ ok: true, regions, boards }, 201);
  });

  app.post("/alerts/off", async (c) => {
    const body = (await readObject(c)) ?? {};
    const endpoint = body.endpoint;
    if (typeof endpoint !== "string") return c.json({ error: "validation" }, 400);
    return c.json({ ok: await deleteAlert(c.env.DB, "push", endpoint) });
  });

  // New places (and boards) chosen on the Alerts page: move this browser's alert.
  // Knowing the (unguessable) push endpoint is what proves it's their browser.
  app.post("/alerts/regions", async (c) => {
    const body = (await readObject(c)) ?? {};
    if (typeof body.endpoint !== "string") return c.json({ error: "validation" }, 400);
    const regions = readRegions(body);
    const boards = body.boards === undefined ? undefined : normalizeBoards(body.boards);
    if (boards === "") return c.json({ error: "validation", fields: { boards: "Pick at least one board" } }, 400);
    if (!(await updateAlertRegions(c.env.DB, "push", body.endpoint, regions, boards))) return c.json({ error: "not_found" }, 404);
    return c.json({ ok: true, regions });
  });

  // The link code, kept in the browser, is its key to that chat's alerts.
  app.get("/alerts/telegram/:code", async (c) => c.json(await telegramStatus(c.env.DB, c.req.param("code"))));

  app.post("/alerts/telegram/:code/regions", async (c) => {
    const target = await telegramChatFor(c.env.DB, c.req.param("code"));
    const regions = readRegions((await readObject(c)) ?? {});
    if (!target || !(await updateAlertRegions(c.env.DB, target.channel, target.chatId, regions))) {
      return c.json({ error: "not_found" }, 404);
    }
    await c.env.DB.prepare("UPDATE telegram_links SET regions = ? WHERE code = ?").bind(regions, c.req.param("code")).run();
    return c.json({ ok: true, regions });
  });

  app.post("/alerts/telegram/:code/off", async (c) => {
    const target = await telegramChatFor(c.env.DB, c.req.param("code"));
    if (!target) return c.json({ error: "not_found" }, 404);
    return c.json({ ok: await deleteAlert(c.env.DB, target.channel, target.chatId) });
  });

  // Telegram: hand out a code for the chosen board's bot; opening it links the chat.
  app.post("/alerts/telegram", async (c) => {
    const body = await readObject(c);
    if (!body) return c.json({ error: "invalid_json" }, 400);
    if (!(await isHuman(c, body))) return c.json({ error: "captcha_failed" }, 403);
    const bot = botForBoard(botsFor(c.env), body.board);
    // Both are needed: without the token the bot could never answer the link.
    if (!bot.username || !bot.token) return c.json({ error: "telegram_unavailable" }, 503);

    const regions = readRegions(body);
    const code = randomId(16);
    await saveTelegramCode(c.env.DB, code, regions, bot.key);
    return c.json({ code, link: `https://t.me/${bot.username}?start=${code}`, board: bot.board }, 201);
  });

  const webhookSecretOk = (c: Ctx) =>
    Boolean(c.env.TELEGRAM_WEBHOOK_SECRET) && c.req.param("secret") === c.env.TELEGRAM_WEBHOOK_SECRET;

  // One-off: points both bots at their webhooks using the tokens already stored as
  // secrets, so a token never has to be handled anywhere else.
  app.post("/telegram/setup/:secret", async (c) => {
    if (!webhookSecretOk(c)) return c.json({ error: "forbidden" }, 403);
    const origin = new URL(c.req.url).origin;
    const results: Record<string, { ok: boolean; description: string | null } | null> = {};
    for (const bot of Object.values(botsFor(c.env))) {
      if (!bot.token) {
        results[bot.key] = null;
        continue;
      }
      const path = bot.key === "opp" ? `/telegram/opp/${c.env.TELEGRAM_WEBHOOK_SECRET}` : `/telegram/${c.env.TELEGRAM_WEBHOOK_SECRET}`;
      const response = await fetch(`https://api.telegram.org/bot${bot.token}/setWebhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: origin + path, allowed_updates: ["message", "callback_query"] }),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; description?: string };
      results[bot.key] = { ok: body.ok === true, description: body.description ?? null };
    }
    if (!results.gk && !results.opp) return c.json({ error: "no_bot_token" }, 503);
    return c.json(results);
  });

  // Telegram calls these. The secret path segment is what proves it's really them.
  const webhook = (key: BotKey) => async (c: Ctx) => {
    if (!webhookSecretOk(c)) return c.json({ error: "forbidden" }, 403);
    const bot = botsFor(c.env)[key];
    const update = (await readObject(c)) ?? {};
    const message = update.message as TelegramMessage | undefined;
    const query = update.callback_query as (CallbackQuery & { from?: TelegramMessage["from"] }) | undefined;
    // Everyone who talks to a bot gets an account, kept current (name, username, which bot).
    const from = message?.from ?? query?.from;
    if (typeof from?.id === "number") {
      const name = [from.first_name, from.last_name].filter(Boolean).join(" ");
      await ensureAccount(c.env.DB, String(from.id), name, { username: from.username ?? null, bot: key });
    }
    if (query) {
      await handleCallback(c.env, key, query, deps.now());
      return c.json({ ok: true });
    }
    const chatId = message?.chat?.id;
    if (!message || typeof chatId !== "number") return c.json({ ok: true });

    // Sign-in messages first, then the alert commands.
    const auth = await authReply(c.env.DB, message, c.env.SITE_URL);
    const reply = auth ?? { text: await replyTo(c.env.DB, bot, String(chatId), message.text ?? "", c.env.SITE_URL) };
    if (bot.token) await sendTelegram(bot.token, chatId, reply.text, fetch, "markup" in reply ? reply.markup : undefined).catch(() => undefined);
    return c.json({ ok: true });
  };
  app.post("/telegram/opp/:secret", webhook("opp"));
  app.post("/telegram/:secret", webhook("gk"));

  // ---- Continue with Telegram (optional accounts) ----

  const signedIn = async (c: Ctx, tgId: string) => {
    const session = await createSession(c.env.DB, tgId);
    return c.json({ session, account: await getAccount(c.env.DB, tgId) });
  };

  // The site asks for a sign-in link; pressing Start in either bot with it signs in.
  app.post("/auth/start", async (c) => {
    const body = (await readObject(c)) ?? {};
    if (!(await isHuman(c, body))) return c.json({ error: "captcha_failed" }, 403);
    const code = await createLinkCode(c.env.DB);
    const bots = botsFor(c.env);
    const link = (username?: string) => (username ? `https://t.me/${username}?start=login_${code}` : null);
    return c.json({ code, links: { gk: link(bots.gk.username), opp: link(bots.opp.username) } }, 201);
  });

  app.get("/auth/poll/:code", async (c) => {
    const result = await pollLinkCode(c.env.DB, c.req.param("code"));
    if (!result) return c.json({ error: "not_found" }, 404);
    if (result.status === "waiting") return c.json({ status: "waiting" });
    return signedIn(c, result.tgId);
  });

  // No Telegram on this device: the 6-digit code a bot sent after /login.
  app.post("/auth/otp", async (c) => {
    const body = (await readObject(c)) ?? {};
    if (!(await isHuman(c, body))) return c.json({ error: "captcha_failed" }, 403);
    const tgId = await redeemOtp(c.env.DB, typeof body.code === "string" ? body.code.trim() : "");
    if (!tgId) return c.json({ error: "bad_code" }, 400);
    return signedIn(c, tgId);
  });

  app.post("/auth/logout", async (c) => {
    await endSession(c.env.DB, c.req.header("Authorization"));
    return c.json({ ok: true });
  });

  app.get("/me", async (c) => {
    const tgId = await sessionAccount(c.env.DB, c.req.header("Authorization"));
    const account = tgId ? await getAccount(c.env.DB, tgId) : null;
    if (!tgId || !account) return c.json({ error: "signed_out" }, 401);
    return c.json({ account, posts: await ownedPosts(c.env.DB, tgId) });
  });

  app.put("/me", async (c) => {
    const tgId = await sessionAccount(c.env.DB, c.req.header("Authorization"));
    if (!tgId) return c.json({ error: "signed_out" }, 401);
    const result = validateProfile(await readObject(c));
    if (!result.ok) return c.json({ error: "validation", fields: result.errors }, 400);
    await updateProfile(c.env.DB, tgId, result.value);
    return c.json({ account: await getAccount(c.env.DB, tgId) });
  });

  // Alerts for a signed-in person: delivered by the bot they use, to their own chat.
  const myAlert = async (db: D1Database, tgId: string) =>
    db
      .prepare("SELECT channel, regions, boards FROM alerts WHERE channel IN ('telegram', 'telegram_opp') AND address = ? LIMIT 1")
      .bind(tgId)
      .first<{ channel: string; regions: string; boards: string }>();

  app.get("/me/alerts", async (c) => {
    const tgId = await sessionAccount(c.env.DB, c.req.header("Authorization"));
    if (!tgId) return c.json({ error: "signed_out" }, 401);
    const row = await myAlert(c.env.DB, tgId);
    return c.json(
      row
        ? { on: true, regions: row.regions ? row.regions.split(",") : [], boards: row.boards.split(",") }
        : { on: false, regions: [], boards: [] },
    );
  });

  app.put("/me/alerts", async (c) => {
    const tgId = await sessionAccount(c.env.DB, c.req.header("Authorization"));
    if (!tgId) return c.json({ error: "signed_out" }, 401);
    const body = (await readObject(c)) ?? {};
    const boards = normalizeBoards(body.boards);
    if (!boards) return c.json({ error: "validation", fields: { boards: "Pick at least one board" } }, 400);
    const regions = readRegions(body);
    const bot = (await c.env.DB.prepare("SELECT bot FROM accounts WHERE tg_id = ?").bind(tgId).first<{ bot: BotKey }>())?.bot ?? "gk";
    // One alert per person: drop any copy on the other bot, then save on theirs.
    await c.env.DB.prepare("DELETE FROM alerts WHERE channel IN ('telegram', 'telegram_opp') AND channel != ? AND address = ?")
      .bind(channelOf(bot), tgId)
      .run();
    await saveAlert(c.env.DB, randomId(12), channelOf(bot), tgId, regions, boards);
    return c.json({ on: true, regions: regions ? regions.split(",") : [], boards: boards.split(",") });
  });

  app.delete("/me/alerts", async (c) => {
    const tgId = await sessionAccount(c.env.DB, c.req.header("Authorization"));
    if (!tgId) return c.json({ error: "signed_out" }, 401);
    await c.env.DB.prepare("DELETE FROM alerts WHERE channel IN ('telegram', 'telegram_opp') AND address = ?").bind(tgId).run();
    return c.json({ on: false, regions: [], boards: [] });
  });

  // Delete my data.
  app.delete("/me", async (c) => {
    const tgId = await sessionAccount(c.env.DB, c.req.header("Authorization"));
    if (!tgId) return c.json({ error: "signed_out" }, 401);
    await deleteAccount(c.env.DB, tgId);
    return c.json({ ok: true });
  });

  return app;
}
