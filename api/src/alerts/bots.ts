import { regionName } from "../lib/bd";
import { randomId } from "../lib/random";
import { claimLinkCode, createOtp, ensureAccount, saveVerifiedPhone } from "../auth/accounts";
import { type AlertChannel, type Board, type BotKey, claimTelegramCode, deleteAlert, saveAlert } from "./repo";

/** One Telegram bot per board: @gklagbebot for GK Lagbe, @opponentlagbebot for Opponent Lagbe. */
export type Bot = {
  key: BotKey;
  board: Board;
  channel: AlertChannel;
  token?: string;
  username?: string;
  /** Words for this bot's replies. */
  what: string; // "a game near you needs a keeper"
  name: string; // "GK Lagbe"
};

export type BotEnv = {
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_BOT_USERNAME?: string;
  TELEGRAM_OPP_BOT_TOKEN?: string;
  TELEGRAM_OPP_BOT_USERNAME?: string;
};

export function botsFor(env: BotEnv): Record<BotKey, Bot> {
  return {
    gk: {
      key: "gk",
      board: "gk_needed",
      channel: "telegram",
      token: env.TELEGRAM_BOT_TOKEN,
      username: env.TELEGRAM_BOT_USERNAME,
      what: "a game near you needs a keeper",
      name: "GK Lagbe",
    },
    opp: {
      key: "opp",
      board: "opponent_needed",
      channel: "telegram_opp",
      token: env.TELEGRAM_OPP_BOT_TOKEN,
      username: env.TELEGRAM_OPP_BOT_USERNAME,
      what: "a team near you is looking for a match",
      name: "Opponent Lagbe",
    },
  };
}

export const botForBoard = (bots: Record<BotKey, Bot>, board: unknown): Bot =>
  board === "opponent_needed" ? bots.opp : bots.gk;

const placesText = (regions: string) =>
  regions ? regions.split(",").map((slug) => regionName(slug) ?? slug).join(", ") : "anywhere in Bangladesh";

/** Works out the bot's reply to one message; saves or removes the chat's alert as needed. */
export async function replyTo(db: D1Database, bot: Bot, chat: string, text: string, siteUrl: string): Promise<string> {
  const page = `${siteUrl}/alerts`;
  const start = /^\/start\s+([0-9A-Za-z]{1,32})/.exec(text);

  if (start) {
    const regions = await claimTelegramCode(db, start[1], chat, bot.key);
    if (regions === null) {
      return `That link doesn't work here — it's for another bot, or was already used on another Telegram account. Get a fresh one from ${page}`;
    }
    await saveAlert(db, randomId(12), bot.channel, chat, regions, bot.board);
    return (
      `Done. I'll message you when ${bot.what} in ${placesText(regions)}.\n\n` +
      `Change your places on the Alerts page and I'll follow along: ${page}\nSend /stop to turn alerts off.`
    );
  }
  // A person has one alert, on whichever of our bots they use; these commands work from either.
  const mine = await db
    .prepare("SELECT channel, regions, boards FROM alerts WHERE channel IN ('telegram', 'telegram_opp') AND address = ? LIMIT 1")
    .bind(chat)
    .first<{ channel: AlertChannel; regions: string; boards: string }>();
  if (/^\/status/.test(text)) {
    if (!mine) return `Your alerts are off. Turn them on here: ${page}`;
    const boards = mine.boards.split(",").map((b) => (b === "opponent_needed" ? "Opponent Lagbe" : "GK Lagbe")).join(" and ");
    return `Alerts are on for ${boards}, in ${placesText(mine.regions)}. Change them: ${page}\nSend /stop to turn them off.`;
  }
  if (/^\/places/.test(text)) {
    return `Change your boards and places on the Alerts page: ${page}`;
  }
  if (/^\/stop/.test(text)) {
    if (mine) await deleteAlert(db, mine.channel, chat);
    return `Alerts off. You won't get new-post messages any more. Turn them back on any time: ${page}`;
  }
  return (
    "Hi! I'm the Khelbi Naki bot. Here's what I do:\n\n" +
    "• When someone taps I'm in on your post, I message you here with Accept and No thanks.\n" +
    "• When you're accepted (or you accept someone), I give you each other's Telegram.\n" +
    "• With alerts on, I tell you when a new post goes up near you.\n\n" +
    `Start on the site: ${siteUrl}\n\n` +
    "/status — your alerts\n/stop — turn alerts off\n/login — a code to sign in on another device\n/number — share your number so people you accept can message you"
  );
}

export async function sendTelegram(
  token: string,
  chatId: string | number,
  text: string,
  fetcher: typeof fetch = fetch,
  replyMarkup?: unknown,
) {
  return fetcher(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, ...(replyMarkup ? { reply_markup: replyMarkup } : {}) }),
  });
}

// ---- Sign-in (Part 3): both bots can sign someone in ------------------------------

export type TelegramMessage = {
  chat?: { id?: number };
  from?: { id?: number; first_name?: string; last_name?: string; username?: string };
  text?: string;
  contact?: { phone_number?: string; user_id?: number };
};

const SHARE_NUMBER = {
  keyboard: [[{ text: "📱 Share my number", request_contact: true }]],
  one_time_keyboard: true,
  resize_keyboard: true,
};

/**
 * Sign-in messages: /start login_<code>, /login, and a shared contact. Returns the
 * reply (and keyboard), or null when the message isn't about signing in.
 */
export async function authReply(
  db: D1Database,
  message: TelegramMessage,
  siteUrl: string,
): Promise<{ text: string; markup?: unknown } | null> {
  const fromId = message.from?.id;
  if (typeof fromId !== "number") return null;
  const tgId = String(fromId);
  const telegramName = [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ");
  const text = message.text ?? "";

  const login = /^\/start\s+login_([0-9A-Za-z]{10,40})/.exec(text);
  if (login) {
    // The account exists before the code counts as claimed, so the site's next poll finds it.
    await ensureAccount(db, tgId, telegramName);
    if (!(await claimLinkCode(db, login[1], tgId))) {
      return { text: `That sign-in link has expired or was already used. Tap Continue with Telegram again on ${siteUrl}/me` };
    }
    // With a Telegram username people can already reach them; without one, the number is how.
    if (message.from?.username) {
      return { text: "Signed in on Khelbi Naki ✅ Go back to the site — it's already updated." };
    }
    return {
      text:
        "Signed in on Khelbi Naki ✅ Go back to the site — it's already updated.\n\n" +
        "One more step: you have no Telegram username, so tap Share my number below. Only people you accept (or who accept you) get it, so they can message you.",
      markup: SHARE_NUMBER,
    };
  }

  // The site's "Share my number" link (t.me/<bot>?start=number) and /number both bring up the button.
  if (/^\/start\s+number\b/.test(text) || /^\/number\b/.test(text)) {
    await ensureAccount(db, tgId, telegramName);
    return {
      text:
        "Tap Share my number below. Hosts and players you accept get it, so they can message you on Telegram. Nobody else sees it.",
      markup: SHARE_NUMBER,
    };
  }

  if (/^\/login\b/.test(text)) {
    await ensureAccount(db, tgId, telegramName);
    const code = await createOtp(db, tgId);
    return {
      text: `Your Khelbi Naki sign-in code: ${code}\n\nType it on the site within 10 minutes. It works once. Never share it with anyone.`,
    };
  }

  if (message.contact) {
    await ensureAccount(db, tgId, telegramName);
    const outcome = await saveVerifiedPhone(db, tgId, message.contact);
    const done = { remove_keyboard: true };
    if (outcome === "saved") {
      return { text: "Saved ✅ Your number is verified. You can post and tap I'm in now — go back to the site.", markup: done };
    }
    if (outcome === "not_bd") return { text: "Only Bangladeshi mobile numbers work on Khelbi Naki.", markup: done };
    return { text: "Please share your own number, with the button below.", markup: SHARE_NUMBER };
  }
  return null;
}
