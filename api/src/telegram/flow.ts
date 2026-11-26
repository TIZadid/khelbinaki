// The whole host ↔ player flow on Telegram. The site and the bots' buttons both
// come through here, so "I'm in", Accept, No thanks, Mark filled and Delete behave
// the same wherever they're tapped. The bot only introduces two people; it never
// carries their conversation.

import { type BotEnv, botsFor } from "../alerts/bots";
import { describePost } from "../alerts/notify";
import type { BotKey } from "../alerts/repo";
import { type Contact, contactOf } from "../auth/accounts";
import { randomId } from "../lib/random";
import { type PublicPost, deletePost, getPost, isOwner, ownership, setStatus } from "../posts/repo";
import { addRequest, answerRequest, declinePending, getRequest } from "../posts/requests";

export type FlowEnv = BotEnv & { DB: D1Database; SITE_URL: string };

export type Failure = { error: string; status: 400 | 403 | 404 | 409 | 410 | 429 };

const postUrl = (env: FlowEnv, id: string) => `${env.SITE_URL}/p/${id}`;
const shortTitle = (post: PublicPost) =>
  post.listing_type === "opponent_needed" ? (post.team_name ?? post.host_name) : post.area;

/** Calls one Bot API method with the bot this person uses. Never throws. */
export async function callBot(env: FlowEnv, bot: BotKey, method: string, body: Record<string, unknown>) {
  const token = botsFor(env)[bot].token;
  if (!token) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return (await res.json().catch(() => null)) as { ok?: boolean; result?: { message_id?: number } } | null;
  } catch {
    return null;
  }
}

const say = (env: FlowEnv, to: Contact, text: string, reply_markup?: unknown) =>
  callBot(env, to.bot, "sendMessage", { chat_id: to.tgId, text, ...(reply_markup ? { reply_markup } : {}) });

/** Gives `to` a one-tap way to open a Telegram chat with `about`. */
async function introduce(env: FlowEnv, to: Contact, about: Contact, lead: string) {
  if (about.username) {
    await say(env, to, `${lead}\n\nMessage ${about.name}: https://t.me/${about.username}`, {
      inline_keyboard: [[{ text: `💬 Message ${about.name}`, url: `https://t.me/${about.username}` }]],
    });
    return;
  }
  await say(env, to, `${lead}\n\nTap ${about.name}'s contact below to message them on Telegram.`);
  if (about.phone) {
    await callBot(env, to.bot, "sendContact", { chat_id: to.tgId, phone_number: `+${about.phone}`, first_name: about.name });
  }
}

/** Buttons on the host's own post card in the bot. */
export function postCardButtons(env: FlowEnv, post: PublicPost) {
  const toggle =
    post.status === "filled"
      ? { text: "↩️ Reopen", callback_data: `open:${post.id}` }
      : { text: "✅ Mark filled", callback_data: `fill:${post.id}` };
  return {
    inline_keyboard: [
      [{ text: "View post", url: postUrl(env, post.id) }],
      [toggle, { text: "🗑 Delete", callback_data: `del:${post.id}` }],
    ],
  };
}

export function postCardText(post: PublicPost): string {
  const state = post.status === "filled" ? "\n\n✅ Marked filled — it shows as sorted on the board." : "";
  return `Your post is up ✅\n${describePost(post)}\n\nWhen someone taps "I'm in" I'll message you here, so you can accept them.${state}`;
}

/** Right after posting: the host's card, with buttons to manage the post from Telegram. */
export async function sendPostCard(env: FlowEnv, post: PublicPost, ownerTgId: string) {
  const host = await contactOf(env.DB, ownerTgId);
  if (host) await say(env, host, postCardText(post), postCardButtons(env, post));
}

// ---- I'm in ----------------------------------------------------------------------

export async function requestToJoin(
  env: FlowEnv,
  postId: string,
  tgId: string,
  note: string | null,
  now: Date,
): Promise<{ ok: true; created: boolean } | Failure> {
  const row = await ownership(env.DB, postId);
  if (!row) return { error: "not_found", status: 404 };
  if (row.status !== "open" || new Date(row.start_datetime) <= now) return { error: "closed", status: 410 };
  if (row.owner_tg_id === tgId) return { error: "own_post", status: 409 };
  const player = await contactOf(env.DB, tgId);
  if (!player || !(player.username || player.phone)) return { error: "needs_contact", status: 409 };

  const requestId = randomId(12);
  const outcome = await addRequest(env.DB, requestId, postId, tgId, note);
  if (outcome === "full") return { error: "full", status: 429 };
  if (outcome === "created" && row.owner_tg_id) {
    const [host, post] = await Promise.all([contactOf(env.DB, row.owner_tg_id), getPost(env.DB, postId)]);
    if (host && post) await tellHost(env, host, player, post, requestId, note);
  }
  return { ok: true, created: outcome === "created" };
}

async function tellHost(env: FlowEnv, host: Contact, player: Contact, post: PublicPost, requestId: string, note: string | null) {
  const verified = player.phone ? " (verified number)" : "";
  const lines = [`🙋 ${player.name}${verified} wants in on your post:`, describePost(post)];
  if (note) lines.push(`\nNote: "${note}"`);
  lines.push("\nAccept and you'll both get each other's Telegram.");
  await say(env, host, lines.join("\n"), {
    inline_keyboard: [
      [
        { text: "✅ Accept", callback_data: `ok:${requestId}` },
        { text: "No thanks", callback_data: `no:${requestId}` },
      ],
      [{ text: "See all requests", url: postUrl(env, post.id) }],
    ],
  });
}

// ---- Accept / No thanks ------------------------------------------------------------

export async function decide(
  env: FlowEnv,
  requestId: string,
  hostTgId: string,
  decision: "accepted" | "declined",
): Promise<{ ok: true; changed: boolean } | Failure> {
  const request = await getRequest(env.DB, requestId);
  if (!request) return { error: "not_found", status: 404 };
  const row = await ownership(env.DB, request.post_id);
  if (!row) return { error: "not_found", status: 404 };
  if (row.owner_tg_id !== hostTgId) return { error: "forbidden", status: 403 };
  if (!(await answerRequest(env.DB, requestId, decision))) return { ok: true, changed: false };

  const [host, player, post] = await Promise.all([
    contactOf(env.DB, hostTgId),
    contactOf(env.DB, request.tg_id),
    getPost(env.DB, request.post_id),
  ]);
  if (!host || !player || !post) return { ok: true, changed: true };
  const title = shortTitle(post);
  if (decision === "accepted") {
    await introduce(env, host, player, `✅ You accepted ${player.name} for ${title}.`);
    await introduce(env, player, host, `🎉 You're in! The host of ${title} accepted you.\n${describePost(post)}`);
  } else {
    await say(env, player, `The host of ${title} said no thanks this time. Plenty more games on the board: ${env.SITE_URL}`);
  }
  return { ok: true, changed: true };
}

// ---- Host actions on the post ------------------------------------------------------

/** Signed-in owner (or the old edit token) only. */
export async function authorize(env: FlowEnv, postId: string, tgId: string | null, token?: string): Promise<Failure | null> {
  const row = await ownership(env.DB, postId);
  if (!row) return { error: "not_found", status: 404 };
  if (!isOwner(row, tgId, token)) return { error: "forbidden", status: 403 };
  return null;
}

/** Filled tells everyone still waiting that it's sorted. */
export async function changeStatus(env: FlowEnv, postId: string, status: "open" | "filled") {
  await setStatus(env.DB, postId, status);
  if (status !== "filled") return;
  const post = await getPost(env.DB, postId);
  for (const tgId of await declinePending(env.DB, postId)) {
    const player = await contactOf(env.DB, tgId);
    if (player && post) await say(env, player, `${shortTitle(post)} is sorted — the host found someone. Thanks for offering! More games: ${env.SITE_URL}`);
  }
}

// ---- Buttons pressed inside Telegram -------------------------------------------------

export type CallbackQuery = {
  id?: string;
  from?: { id?: number };
  data?: string;
  message?: { chat?: { id?: number }; message_id?: number; text?: string };
};

const SHARE_NUMBER = {
  keyboard: [[{ text: "📱 Share my number", request_contact: true }]],
  one_time_keyboard: true,
  resize_keyboard: true,
};

/** Handles one button press; always answers it so Telegram stops the spinner. */
export async function handleCallback(env: FlowEnv, bot: BotKey, query: CallbackQuery, now: Date) {
  const tgId = query.from?.id ? String(query.from.id) : null;
  const chatId = query.message?.chat?.id;
  const messageId = query.message?.message_id;
  const [action, id] = (query.data ?? "").split(":");
  let toast = "";
  const answer = () => callBot(env, bot, "answerCallbackQuery", { callback_query_id: query.id, text: toast });
  if (!tgId || !id) return answer();

  // Rewrites the message the button was on (and its buttons).
  const edit = (text: string, reply_markup?: unknown) =>
    chatId && messageId
      ? callBot(env, bot, "editMessageText", { chat_id: chatId, message_id: messageId, text, ...(reply_markup ? { reply_markup } : {}) })
      : null;

  if (action === "in") {
    const result = await requestToJoin(env, id, tgId, null, now);
    if ("error" in result) {
      if (result.error === "needs_contact") {
        toast = "One step first: share your number";
        await callBot(env, bot, "sendMessage", {
          chat_id: tgId,
          text: "So the host can reach you if they accept, share your number once with the button below (or set a Telegram username). Then tap I'm in again.",
          reply_markup: SHARE_NUMBER,
        });
      } else {
        toast = {
          not_found: "That post is gone.",
          closed: "That post is closed now.",
          own_post: "That's your own post.",
          full: "That post has plenty of offers already.",
        }[result.error] ?? "Couldn't send that. Try on the site.";
      }
    } else {
      toast = result.created ? "Sent ✅ The host will reply here." : "You've already offered — the host will reply here.";
    }
    return answer();
  }

  if (action === "ok" || action === "no") {
    const result = await decide(env, id, tgId, action === "ok" ? "accepted" : "declined");
    if ("error" in result) toast = "Only the host can answer this.";
    else {
      toast = result.changed ? (action === "ok" ? "Accepted ✅" : "Done") : "Already answered.";
      const verdict = action === "ok" ? "✅ Accepted — you've both got each other's Telegram." : "Declined.";
      if (result.changed) await edit(`${query.message?.text ?? ""}\n\n${verdict}`);
    }
    return answer();
  }

  if (["fill", "open", "del", "delok", "keep"].includes(action)) {
    const denied = await authorize(env, id, tgId);
    if (denied) {
      toast = denied.error === "not_found" ? "That post is gone." : "Only the host can do that.";
      return answer();
    }
    if (action === "fill" || action === "open") {
      await changeStatus(env, id, action === "fill" ? "filled" : "open");
      toast = action === "fill" ? "Marked filled ✅" : "Reopened";
    }
    if (action === "del") {
      await edit(`${query.message?.text ?? ""}\n\nDelete this post for good? Anyone waiting won't be able to see it.`, {
        inline_keyboard: [
          [
            { text: "Yes, delete", callback_data: `delok:${id}` },
            { text: "Keep it", callback_data: `keep:${id}` },
          ],
        ],
      });
      return answer();
    }
    if (action === "delok") {
      await deletePost(env.DB, id);
      toast = "Deleted";
      await edit("🗑 Post deleted.");
      return answer();
    }
    const post = await getPost(env.DB, id);
    if (post) await edit(postCardText(post), postCardButtons(env, post));
    return answer();
  }

  return answer();
}
