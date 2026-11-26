import { env } from "cloudflare:workers";
import { vi } from "vitest";
import { createApp } from "../src/app";

export const NOW = new Date("2026-10-01T10:00:00.000Z");
export const app = createApp({ verifyHuman: () => async () => true, now: () => NOW });
export const withBots = {
  ...env,
  TELEGRAM_BOT_USERNAME: "gklagbebot",
  TELEGRAM_BOT_TOKEN: "gk-tok",
  TELEGRAM_OPP_BOT_USERNAME: "opponentlagbebot",
  TELEGRAM_OPP_BOT_TOKEN: "opp-tok",
  TELEGRAM_WEBHOOK_SECRET: "hook-secret",
};

/** Every Bot API call the app makes: which bot, which method, and the body. */
export type Sent = { bot: string; method: string; body: Record<string, unknown> };
export const sent: Sent[] = [];

/** Swallows Telegram calls (recording them) and lets everything else through. */
export function mockTelegram() {
  sent.length = 0;
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const match = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)/.exec(String(input));
    if (match) {
      sent.push({ bot: match[1], method: match[2], body: JSON.parse(String(init?.body ?? "{}")) });
      return Response.json({ ok: true, result: { message_id: 1 } });
    }
    return realFetch(input, init);
  });
}

export async function clearTables() {
  for (const table of ["requests", "sessions", "login_codes", "accounts", "alerts", "telegram_links", "interests", "posts"]) {
    await env.DB.prepare(`DELETE FROM ${table}`).run();
  }
}

export function call(method: string, path: string, body?: unknown, session?: string, headers: Record<string, string> = {}) {
  return app.request(
    path,
    {
      method,
      headers: { "Content-Type": "application/json", ...(session ? { Authorization: `Bearer ${session}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    withBots,
  );
}

export type TgUser = { id: number; first_name: string; last_name?: string; username?: string };
export const HOST: TgUser = { id: 111, first_name: "Rafi", username: "rafi_fc" };
export const PLAYER: TgUser = { id: 222, first_name: "Mehedi", last_name: "Hasan" };

export const botMessage = (from: TgUser, text: string, extra: Record<string, unknown> = {}, path = "/telegram/hook-secret") =>
  call("POST", path, { message: { chat: { id: from.id }, from, text, ...extra } });

export const botButton = (from: TgUser, data: string, path = "/telegram/hook-secret") =>
  call("POST", path, {
    callback_query: { id: "cb", from, data, message: { chat: { id: from.id }, message_id: 9, text: "card" } },
  });

/** Presses Start with a sign-in link in the bot, like a real person, and returns the session. */
export async function signIn(user: TgUser): Promise<string> {
  const { code } = (await (await call("POST", "/auth/start", { turnstile_token: "t" })).json()) as { code: string };
  await botMessage(user, `/start login_${code}`);
  const { session } = (await (await call("GET", `/auth/poll/${code}`)).json()) as { session: string };
  return session;
}

/** Shares the person's own number with the bot (makes them reachable without a username). */
export const shareNumber = (user: TgUser, phone = "+8801912345678") =>
  botMessage(user, "", { contact: { phone_number: phone, user_id: user.id } });

export const validPost = {
  host_name: "Rafi",
  area: "Mirpur",
  district: "dhaka",
  turf_name: "Kings Arena",
  start_datetime: "2026-10-01T14:00:00.000Z",
  duration_minutes: 60,
  cost_per_head: 150,
};

export async function createPost(session: string, overrides: Record<string, unknown> = {}) {
  const res = await call("POST", "/posts", { ...validPost, ...overrides }, session);
  if (res.status !== 201) throw new Error(`createPost ${res.status} ${await res.text()}`);
  return ((await res.json()) as { post: Record<string, unknown> & { id: string } }).post;
}
