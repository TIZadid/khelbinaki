# Khelbi Naki — Project Context

This file gives an AI coding assistant (Claude Code, Copilot, etc.) working in this
folder the context it needs. Keep it updated as decisions change.

## What this is

A free-to-use marketplace for underground futsal in Bangladesh. Teams/hosts post
that they need a goalkeeper for a match (cost per head, turf/area, date/time).
Anyone browses the public boards. **Everything else happens through Telegram**
(owner decision 2026-11-26, spec `docs/superpowers/specs/2026-11-26-telegram-only-design.md`):
posting and "I'm in" need a Telegram sign-in; the host gets each "I'm in" as a bot
message with Accept / No thanks; on Accept the bot gives each side the other's
Telegram (t.me link, or a contact card from a shared number) and they talk there.
No WhatsApp contact, no payments, no in-app chat.

Two boards share the posts table (owner decision 2026-09-23): **GK Lagbe**
(`listing_type = 'gk_needed'`, a game needs a keeper) and **Opponent Lagbe**
(`'opponent_needed'`, a team needs a team to play). Every board-specific word —
board name, buttons, cost unit, empty/filled copy — lives in `web/src/lib/listing.ts`;
never hard-code either board's copy in a page, and never call a board "open games".

## Non-negotiable constraints

- **Zero hosting cost.** Everything must run on free tiers. Do not add a paid
  service, a paid API, or anything with a per-request/per-message cost (e.g. SMS
  OTP) without flagging it first — this project intentionally makes no money and
  the owner does not want to spend money on it either.
- **Browsing never needs an account.** Posting and "I'm in" need "Continue with
  Telegram". Posts belong to `posts.owner_tg_id`; old edit tokens still work on
  PATCH/DELETE for posts made before 2026-11-26.
- **No in-app messaging.** The bot only introduces host and player after Accept;
  it never relays their conversation. Do not build chat/inbox features.

## Stack

- **Frontend:** Vite + React, deployed as a Cloudflare Worker with static assets (free; `web/wrangler.jsonc`). Chosen over Pages on 2026-09-22 because the dashboard now defaults to Workers.
- **API:** Cloudflare Workers + Hono framework.
- **DB:** Cloudflare D1 (SQLite at the edge, free tier).
- **Spam protection:** Cloudflare Turnstile on the post-creation form.
- **CLI/tooling:** Wrangler (`npx wrangler ...`) for D1, deploy, secrets, cron.

Do not introduce a different backend platform (Supabase, Firebase, etc.) without
discussing it first — the whole point of this stack is staying inside one free
Cloudflare account.

## Data model

```sql
CREATE TABLE posts (
  id TEXT PRIMARY KEY,
  listing_type TEXT NOT NULL DEFAULT 'gk_needed', -- 'gk_needed' | 'opponent_needed' (future)
  host_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  area TEXT NOT NULL,
  turf_name TEXT,
  lat REAL,
  lng REAL,
  start_datetime TEXT NOT NULL, -- ISO 8601
  duration_minutes INTEGER,
  cost_per_head INTEGER, -- per head on gk_needed, PER TEAM on opponent_needed
  slots_needed INTEGER NOT NULL DEFAULT 1,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'open', -- 'open' | 'filled' | 'archived'
  contact_mode TEXT NOT NULL DEFAULT 'direct', -- 'direct' | 'requests' (migration 0002)
  district TEXT NOT NULL DEFAULT '', -- slug from src/lib/bd.ts, e.g. 'coxs-bazar' (migration 0004)
  division TEXT NOT NULL DEFAULT '', -- 'div-<division>', e.g. 'div-chattogram' (migration 0004)
  players_per_side INTEGER, -- 3..11, "5-a-side"; required for opponent posts (migration 0005)
  team_name TEXT, -- opponent posts only, required there (migration 0005)
  edit_token TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

`interests` (migration 0002): id, post_id → posts(id) ON DELETE CASCADE, name, phone,
note, created_at; UNIQUE (post_id, phone). Only the post's host (edit token) can read them.

## Key behaviors to implement

1. **Feed query** only ever returns posts where `start_datetime > now()` and
   `status != 'archived'`. A post silently disappears from the live feed once its
   match time passes — this must happen automatically, not manually.
2. **Closing a post**: `PATCH /posts/:id` requires the matching `edit_token`,
   sets `status = 'filled'`.
3. **Cleanup** (owner request 2026-09-23, free-tier housekeeping): an hourly Cron
   Trigger (`api/src/cleanup.ts`, `triggers` in `api/wrangler.jsonc`) archives a post
   once its slot ends (kick-off + length, or +2h), and deletes it — with its
   interests (names + numbers) — 48h after that. It also clears Telegram link codes
   that were never used or whose alerts are off. Retention numbers live in `RETENTION`.
4. **Contact** (owner decision 2026-11-26, replaces direct/requests modes): a player
   taps "I'm in" (site, or the button on a Telegram alert) → `requests` row → the bot
   messages the host with Accept / No thanks → Accept introduces both sides
   (`api/src/telegram/flow.ts`). Hosts and players must be *reachable* (Telegram
   username or a number shared via the bot's Share my number) before posting / "I'm
   in". Mark filled tells everyone still waiting. Never build chat, inboxes, or paid
   relays/SMS. `contact_mode`, `phone` and `interests` are legacy columns/tables.

5. **Your places** live on the account (`accounts.regions`, mirrored to localStorage
   `khelbinaki.keeper.v2` for "My places" chips on the boards). They are edited on
   the Alerts page.

7. **Places** (owner decision 2026-09-23): hosts pick a **district** from the fixed
   list in `src/lib/bd.ts` (8 divisions, 64 districts — the same file is copied into
   `api/` and `web/`, keep them identical) plus a free-text local `area` ("Mirpur 10").
   Keepers never type a place: they follow districts or whole divisions. A division's
   region slug is prefixed `div-` because every division shares its name with one of
   its districts.

6. **Alerts** (`alerts` table; page `/alerts`, signed in): boards + places saved with
   `PUT /me/alerts`, delivered to the person's own chat by the bot they use
   (`accounts.bot`: channel `telegram` = @gklagbebot, `telegram_opp` =
   @opponentlagbebot). Alert messages carry "I'm in" / "View post" buttons. Both bots
   run the same code and can do everything; the site signs people in with
   @gklagbebot. Browser push and link-code Telegram alerts are no longer offered (old
   rows keep working).
   Regions (districts or `div-` divisions) are a lowercase comma-separated list;
   empty means anywhere in Bangladesh. New posts fan
   out in `waitUntil`; a failed alert must never fail the post. Secrets in the API
   Worker: `VAPID_PRIVATE_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_OPP_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`
   (the local copy lives in gitignored `api/.dev.vars`).

## Build order (do in this sequence)

1. D1 schema as migrations (`api/migrations/0001_init.sql`), apply with `wrangler d1 migrations apply`.
2. Worker API: `POST /posts`, `GET /posts` (feed-filtered per above), `PATCH /posts/:id`.
3. Frontend: feed page, post-detail page (WhatsApp/tel links), post-creation form
   with Turnstile.
4. Deploy: `wrangler deploy` (API); frontend auto-deploys via Workers Builds on push to `main`.
5. Optional/later: Telegram bot announcement on new post, Web Push subscriptions
   by area, Cron Trigger for real archiving, opponent-team invite listing type,
   boosted/featured posts.

All of build order 1-4 plus the MVP feature roadmap shipped on 2026-09-22/23
(see docs/superpowers/specs/…-design.md §8). Turnstile is live: site key
`0x4AAAAAAFAQISNULqQDLara` (public, in web/src/components/Turnstile.tsx), secret in
the API Worker. `web/` deploys itself on push to `main`; its Worker (`web/src/worker/`)
adds per-game link previews.

## Commands

```
nvm use                        # always first: selects Node 22 from .nvmrc
npx npm@11 install <pkg>       # in api/: npm 10.9 crashes ("edgesOut") resolving vitest 4 peers
cd api && npm test             # API tests (Workers runtime, local D1)
cd web && npm test             # frontend tests
npx wrangler login
npx wrangler d1 create khelbinaki-db
cd api && npx wrangler d1 migrations create khelbinaki-db <name>   # new schema change
cd api && npx wrangler d1 migrations apply khelbinaki-db --local    # also after cloning or changing database_id
cd api && npx wrangler d1 migrations apply khelbinaki-db --remote
npx wrangler dev              # local API dev
npm run dev                   # local frontend dev
npx wrangler deploy           # deploy API
cd web && npm run build && npx wrangler deploy     # deploy frontend by hand (normally Git auto-deploy)
npx wrangler secret put <NAME>
```

## Style/scope guardrails for the assistant

- Prefer the simplest implementation that stays on the free tier over a more
  "correct" one that costs money or adds infrastructure (e.g. don't suggest
  Twilio for SMS, don't suggest a paid map API — use a plain area-name text
  field instead of geocoding unless asked).
- Keep the two boards separate: separate sections, separate "Need a keeper" /
  "Need an opponent" buttons and forms (`/new`, `/new/opponent`). No generic
  "Post a game" — the phone tab bar's centre **Post** button asks "What do you
  need?" first.
- Ask before adding any dependency that requires an account/API key on a
  non-Cloudflare, non-free service.

## Optional accounts (Part 3, 2026-09-25)

"Continue with Telegram" is needed to post and to say "I'm in" (2026-11-26); browsing
stays open to everyone. Sign-in: the site gets a link code (`/auth/start`), the person
presses Start in either bot (`/start login_<code>`; Telegram vouches for `from.id`),
the site polls `/auth/poll/:code` for a session; or `/login` in a bot sends a 6-digit
code for `/auth/otp`. Sharing contact in a bot stores a **verified** Bangladeshi
number (own number only). Tables `accounts`, `sessions` (token SHA-256 only),
`login_codes`; `posts.owner_tg_id`. The browser keeps `khelbinaki.session.v1`.
Retention: accounts unused 180 days, sessions 60 days, codes 1 day. Never add
another sign-in method or ask for more personal data without the owner.

## API (Feature 1, `api/src/app.ts`)

| Method & path | Body | Success | Errors |
|---|---|---|---|
| `GET /posts?type=&area=&district=` | – | `200 {posts}` upcoming, non-archived, soonest first, max 100. `type` = `gk_needed` (default, for old clients and the push worker), `opponent_needed` or `all` (the home page) | `400` bad type |
| `GET /posts/:id` | – | `200 {post}` (past/filled too) | `404` |
| `POST /posts` | session; post fields + `listing_type` + `players_per_side` + `team_name` (opponent) + `district` | `201 {post}` — bot sends the host a post card, alerts fan out | `401 signed_out`, `409 needs_contact`, `400 invalid_json`, `400 validation {fields}` |
| `PUT /posts/:id` | session (owner); post fields (board can't change) | `200 {post}` | `400`, `403`, `404`, `410` |
| `PATCH /posts/:id` | session (owner) or legacy `edit_token`; `{status: "open"\|"filled"}` | `200 {post}` — filled tells waiting players | `400`, `403 forbidden`, `404` |
| `DELETE /posts/:id` | session (owner) or legacy `Bearer <edit_token>` | `200 {ok}` — post and its requests gone | `403`, `404` |
| `GET /posts/:id/me` | session (optional) | `200 {host, request: pending\|accepted\|declined\|null}` | `404` |
| `POST /posts/:id/requests` | session; `{note?}` | `201/200 {ok}` — host gets Accept / No thanks in Telegram | `401`, `404`, `409 needs_contact\|own_post`, `410 closed`, `429 full` (30/post) |
| `GET /posts/:id/requests` | session (owner) | `200 {requests:[{id,name,note,status,verified,username}]}` | `403`, `404` |
| `POST /requests/:id/accept\|decline` | session (owner) | `200 {ok, changed}` — accept introduces both on Telegram | `401`, `403`, `404` |
| `GET/PUT/DELETE /me/alerts` | session; PUT `{boards[], regions[]}` | `{on, boards, regions}` | `400`, `401` |
| `GET /stats` | – | `200 {keepers}` — alerts following GK Lagbe (cached 5 min; the site shows it from 20 up) | – |
| `POST /auth/start` | `{turnstile_token}` | `201 {code, links:{gk, opp}}` | `403` |
| `GET /auth/poll/:code` | – | `200 {status:"waiting"}` or `200 {session, account}` once | `404` |
| `POST /auth/otp` | `{code, turnstile_token}` | `200 {session, account}` | `400 bad_code`, `403` |
| `POST /auth/logout` | session | `200 {ok}` | – |
| `GET/PUT/DELETE /me` | session; PUT `{name, note, regions[]}` | `{account, posts}` / `{account}` / `{ok}` | `400`, `401` |
| `POST /alerts` | `{subscription, regions[], boards[], turnstile_token}` | `201 {ok, regions, boards}` — browser push | `400`, `403 captcha_failed` |
| `POST /alerts/off` | `{endpoint}` | `200 {ok}` | `400` |
| `POST /alerts/regions` | `{endpoint, regions[], boards?[]}` | `200 {ok, regions}` — moves this browser's alert | `400`, `404` |
| `GET /alerts/telegram/:code` | – | `200 {status: unknown\|waiting\|linked\|stopped, regions?, board?}` | – |
| `POST /alerts/telegram/:code/regions` | `{regions[]}` | `200 {ok, regions}` | `404` (not linked) |
| `POST /alerts/telegram/:code/off` | – | `200 {ok}` | `404` |
| `POST /alerts/telegram` | `{regions[], board?, turnstile_token}` | `201 {code, link, board}` — link to that board's bot | `403`, `503 telegram_unavailable` |
| `POST /telegram/:secret` | Telegram update (@gklagbebot) | `200 {ok}` — `/start <code>` links a chat, `/status`, `/places`, `/stop`, `/login`, `/number`; button presses (`in:`, `ok:`, `no:`, `fill:`, `open:`, `del:`, `delok:`, `keep:`) | `403` |
| `POST /telegram/opp/:secret` | Telegram update (@opponentlagbebot) | same, for Opponent Lagbe | `403` |
| `POST /telegram/setup/:secret` | – | `200 {gk, opp}` — points each bot with a token at its webhook | `403`, `503 no_bot_token` |

- Phones are stored as `8801XXXXXXXXX` (wa.me format) and are **never** returned in public responses; `start_datetime` must include a timezone and is stored as UTC ISO.
- New posts never return an edit token (ownership is the Telegram account); old posts keep theirs for PATCH/DELETE.
- CORS allow-list: `ALLOWED_ORIGINS` var in `api/wrangler.jsonc` (`*` = preview-URL wildcard).
- `TURNSTILE_SECRET`: local `api/.dev.vars` holds Cloudflare's always-pass test key; production has none yet, so
  creation returns `captcha_failed` until Feature 4 creates the real widget (`wrangler secret put TURNSTILE_SECRET`).

## Wayfinding (refurbish 2026-09-25)

People must always know where they are and how to get anywhere (NN/g "you are
here"; GOV.UK plain language). Pages (simplified 2026-11-26): `/` (home, board previews), `/gk-lagbe`,
`/opponent-lagbe` (full boards with search + district chips), `/me` (account, your
posts, links to Alerts and Help), `/alerts` (under Me), `/help` (step-by-step guide
for hosting / playing, then searchable answers), `/p/:id` (player view with "I'm in",
or host view with requests, Mark filled, Edit, Delete), `/p/:id/edit`, `/new`,
`/new/opponent`, `/cha`. `/keeper` and `/my-posts` redirect to `/me`; old
`/p/:id/manage` links open the post. Every inner page has
`<Breadcrumbs>` and `usePageTitle`. Navigation marks the current section with
`aria-current="page"` via `useSection` (post/edit pages report their board with
`usePostSection`): desktop header (GK Lagbe, Opponent Lagbe, Help, Me, Game On ↗ + one Post button that asks which board) with an underline, phone bottom tab bar (Home, GK Lagbe,
**Post** (centre, asks which board), Opponent, Me — icon + word; Alerts and Help light
up Me; `--tabbar-h` keeps fixed things above it).
The ☰ menu is one list (Home, boards, Me, Alerts, Help, Game On); the footer is one short link list. Game On (`web/src/lib/gameOn.ts`, the owner's team splitter) is linked from the header, menu, footer, Help, Home/Me (`GameOnCard`, in Game On's own colours) and sorted posts. Confirm actions with `toast()`. **Phone first**: most visitors are on phones —
check every change at 390px wide; the key action must be on the first screen;
chips scroll sideways; the tab bar's Post button is how phones post; nothing fixed may
cover the tab bar (use `--tabbar-h`). **Never crop effects**: masks and
`overflow-hidden` only while animating (see `RevealWords`), so glows, shadows and
focus rings always show; prefer wrapping (`line-clamp-2`) over truncating on phones. Links in running text use `.link-inline`
(underlined). Write short, plain sentences with the answer first.

## Frontend design (redesign 2026-09-23)

Dark pitch + lime stays the theme. **Look and type (owner, 2026-11-25), taken from the
owner's ef_football project:** a sticker/zine feel — ink outlines, hard offset shadows with
no blur, buttons that press into their shadow (`press`, `sticker` utilities), cream `paper`
cards (the `paper` utility flips every colour token to ink-on-cream, so ordinary classes
keep working inside it; `tape` adds the strip of tape). Fonts: **Bagel Fat One**
(`font-logo`: logo and the hero/footer wordmark only), **Anton** (`font-display`: headings,
numbers, buttons; one weight, never faux-bold), **Bricolage Grotesque** (body), **Space
Mono** (`font-mono`: eyebrows, chips, small tags). Big headings use `on-pitch`, a hard
shadow in the board colour. Keep the site's own colours; never bring in ef_football's
coffee/rosewood. Motion stack: `motion` (Framer Motion)
for reveals/layout/scroll-linked effects, `lenis` smooth scroll (mouse/trackpad only,
off for touch and reduced motion; go through `web/src/lib/smoothScroll.ts`, never
call `window.scrollTo` directly), and a three.js football in the hero
(`components/hero/Football3D.tsx`), lazy-loaded and skipped on Data Saver / no WebGL.
Everything must respect `prefers-reduced-motion`.

Colours (owner, 2026-09-25): the **brand** is a glowing green `#a8e23a` (logo,
headline, site-wide accents only); each board has its own darker colour —
**GK Lagbe = dark amber `#d4861f`**, **Opponent Lagbe = dark green `#2e9e5b`**. Board-specific
UI uses the `board` colour (`text-board`, `bg-board`, `border-board`,
`text-board-foreground`); put the board's `tone` class from `listing.ts`
(`board-gk` / `board-opp`) on its surface. Never hard-code either hex in a component.

## Deployments

- GitHub: https://github.com/TIZadid/khelbinaki (push over SSH)
- API: https://khelbinaki-api.zlabz.workers.dev (deploy: `cd api && npm run deploy`)
- D1: `khelbinaki-db` (APAC), id `948b478a-834e-42ef-9be5-d7b62a4acbaf`
- Web: https://khelbinaki.zlabz.workers.dev (Worker `khelbinaki`, static assets, SPA fallback) via Workers Builds: push to `main` deploys, other branches upload preview versions
- workers.dev account subdomain: `zlabz` (shared by every Worker on this account)
- Cloudflare login: run `npx wrangler login` in your own terminal (the OAuth callback can't reach the assistant's sandbox)
