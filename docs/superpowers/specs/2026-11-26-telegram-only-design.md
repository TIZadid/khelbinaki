# Everything on Telegram, fewer pages — design

Owner request (2026-11-26): WhatsApp *and* Telegram is confusing — move the whole flow to
Telegram. People must still be able to post from our own site (installable on a phone as
an app). Pages have too much on them: simplify, add instructions, and always show people
where they are. Owner handed the "how" over ("do whatever you think is best and user
friendly"), so the calls below are the assistant's.

## Why

One channel is easier to explain and to trust. Telegram gives us, for free, what
WhatsApp can't: a verified identity (the bot sees the user id), free messages to the
host the moment someone responds, and buttons inside those messages.

## Goals / non-goals / anti-goals

- Goals: one way to post, one way to respond, one place to manage; the host hears about
  responses instantly; both sides get each other's Telegram only when the host says yes.
- Non-goals: a Play Store/App Store app (store fees break the zero-cost rule — the site is
  already installable), a Telegram Mini App (later, optional), public Telegram channels
  (later, needs the owner to create them).
- Anti-goals: in-app chat or a message relay (the bot introduces two people, it never
  carries their conversation); anything paid; browsing behind a sign-in.

## Approaches considered

1. **Site for posting, Telegram for identity and messages (chosen).** Keeps the form we
   have (date/time pickers, live preview), works in any browser and as an installed app.
2. Post entirely inside the bot (a question-by-question chat). Slow to fill in, hard to
   correct a mistake, lots of conversation state. Rejected.
3. Telegram Mini App only. Nice inside Telegram, but shuts out the site. Can be added on
   top of (1) later because it is the same form.

## The flow

1. **Sign in once** with "Continue with Telegram" (exists). Browsing never needs it;
   posting and "I'm in" do.
2. **Post** on the site form. No phone field, no contact-mode choice. The post belongs to
   the account (`owner_tg_id`). The host must be reachable on Telegram — a username, or a
   number shared with the bot's "Share my number" — otherwise the form asks them to share
   it first. The bot then sends the host a post card: View / Mark filled / Delete.
3. **Reach people:** Telegram alerts (exists) now carry buttons: "I'm in" and "View post".
   Browser push is no longer offered (old subscriptions keep working until they lapse).
4. **Sign up for alerts:** signed in, the Alerts page saves boards + places straight onto
   the account; the bot the person uses delivers them. `/status` and `/stop` still work.
5. **Respond:** "I'm in" (site or alert button) plus an optional short note → the bot
   messages the host: name, note, "Accept / No thanks". Accept → each side receives the
   other's Telegram (t.me/username link, or a contact card from the verified number) and
   they talk in Telegram. No thanks → the player gets a polite no. One request per player
   per post, at most 30 per post.
6. **Manage:** the host's post page on the site turns into a host view (requests with
   Accept / No thanks, Mark filled / Reopen, Edit, Delete). The same buttons are on the
   bot's post card. Marking filled tells everyone still waiting.

## Bots

Both bots stay (no new setup for the owner, existing subscribers keep working) and both
can do everything. Each account remembers the bot it last pressed Start in
(`accounts.bot`); messages to that person go through that bot. The site sends people to
@gklagbebot, or @opponentlagbebot on Opponent Lagbe pages.

## Pages (stage B)

- Tab bar: Home · GK Lagbe · **Post** (centre, opens "Need a keeper / Need an opponent") ·
  Opponent · Me. Alerts live under Me and are linked from each board.
- **Me** holds everything personal, in order: sign-in, my posts, alerts, profile.
  `/keeper` and `/my-posts` go to Me; `/manage/:id` goes to the post page.
- **Post page**: player view (details + I'm in) or host view (as above).
- **Help** opens with a step-by-step guide, "I'm hosting" / "I'm playing", then the FAQ.
- **Home**: hero, the two boards, how it works. The repeated closing section goes.
- Every page keeps breadcrumbs and a title, plus one line saying what the page is for.

## Data

- `accounts`: add `username`, `bot`.
- `requests` (new): id, post_id → posts ON DELETE CASCADE, tg_id, note, status
  (`pending|accepted|declined`), created_at, UNIQUE (post_id, tg_id). Cleanup deletes them
  with the post.
- `posts.phone` / `contact_mode` / `edit_token` stay in the table (old rows) but new posts
  store `''` / `'requests'` / a random token nobody sees.

## Left to the builder

Message wording, button labels, empty states, and how the host view lays out on a phone —
follow the CLAUDE.md wayfinding and plain-language rules.
