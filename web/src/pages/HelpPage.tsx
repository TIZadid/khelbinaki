import { ChevronDown, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useState } from "react";
import { Breadcrumbs } from "@/components/nav/Breadcrumbs";
import { usePageTitle } from "@/hooks/usePageTitle";
import { GAME_ON_URL } from "@/lib/gameOn";
import { LISTINGS } from "@/lib/listing";
import { Link } from "@/lib/router";
import { cn } from "@/lib/utils";


const link = "link-inline font-semibold";

/** The whole flow, step by step, for each side. Shown first on Help. */
const GUIDES = {
  hosting: {
    label: "I'm hosting",
    steps: [
      { title: "Tap Post", body: "The big Post button at the bottom (or Need a keeper / Need an opponent). Pick which one you need." },
      { title: "Fill it in", body: "District, area, day, time, how many a side and the cost. Thirty seconds." },
      { title: "Sign in with Telegram", body: "The first time only. Tap Open Telegram, press Start in our bot, come back. That's it." },
      { title: "Wait for offers", body: "Every “I'm in” arrives as a Telegram message with Accept and No thanks buttons." },
      { title: "Accept someone", body: "You both get each other's Telegram. Chat there and sort the details." },
      { title: "Mark it filled", body: "From the message in Telegram, or your post's page. Everyone still waiting is told." },
    ],
  },
  playing: {
    label: "I'm playing",
    steps: [
      { title: "Open a board", body: "GK Lagbe if you keep goal, Opponent Lagbe if your team wants a match. Tap your district." },
      { title: "Pick a game", body: "Tap a row to see the turf, time, cost and notes." },
      { title: "Tap I'm in", body: "Add a short note if you like. The first time, sign in with Telegram (one tap on Start)." },
      { title: "Wait for the host", body: "They get your name in Telegram. You hear back there, usually quickly." },
      { title: "Accepted? Chat", body: "You both get each other's Telegram. Sort the details and go play." },
      { title: "Never miss one", body: "Turn on Alerts: our bot messages you when a game near you goes up, with an I'm in button." },
    ],
  },
} as const;

function Guide() {
  const [side, setSide] = useState<keyof typeof GUIDES>("hosting");
  return (
    <section aria-labelledby="guide-heading" className="mt-8">
      <h2 id="guide-heading" className="eyebrow text-primary">
        How it works
      </h2>
      <div role="tablist" aria-label="Who are you?" className="mt-3 inline-flex rounded-full border-2 border-line p-1">
        {(Object.keys(GUIDES) as (keyof typeof GUIDES)[]).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={side === key}
            onClick={() => setSide(key)}
            className={cn(
              "rounded-full px-4 py-2 font-mono text-[13px] tracking-[0.04em] uppercase transition-colors",
              side === key ? "bg-paper text-ink" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {GUIDES[key].label}
          </button>
        ))}
      </div>
      <ol role="tabpanel" aria-label={GUIDES[side].label} className="mt-4 grid gap-3 sm:grid-cols-2">
        {GUIDES[side].steps.map((step, i) => (
          <li key={step.title} className="flex gap-3.5 rounded-[16px] border-2 border-line bg-card/80 p-4">
            <span className="font-display text-[28px] leading-none text-primary">{i + 1}</span>
            <span>
              <span className="block font-display text-xl leading-none uppercase">{step.title}</span>
              <span className="mt-1.5 block text-[15px] leading-snug text-muted-foreground">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

type Answer = { q: string; a: ReactNode; words: string };

// Plain words, short sentences, the answer first (GOV.UK / Readability Guidelines).
const GROUPS: { title: string; items: Answer[] }[] = [
  {
    title: "Getting started",
    items: [
      {
        q: "What is Khelbi Naki?",
        a: (
          <>
            A free board for futsal in Bangladesh. Teams post when they need a goalkeeper (<b>GK Lagbe</b>) or a team to
            play (<b>Opponent Lagbe</b>). Players tap <b>I'm in</b>, the host accepts, and they talk on Telegram.
          </>
        ),
        words: "about what is free board",
      },
      {
        q: "Does it cost anything?",
        a: "No. It is free. There are no fees and no ads.",
        words: "free cost money price pay",
      },
      {
        q: "Why Telegram?",
        a: "It lets us message you the moment someone wants your game, with buttons to answer — for free. Everyone gets the same simple flow, and nobody's number is listed anywhere.",
        words: "why telegram whatsapp app",
      },
      {
        q: "Do I need an account?",
        a: (
          <>
            Only to post or to say <b>I'm in</b>. Looking at the boards needs nothing. Signing in is one tap: press{" "}
            <b>Start</b> in our Telegram bot. Do it from{" "}
            <Link to="/me" className={cn(link, "text-primary")}>
              Me
            </Link>{" "}
            or when you first post.
          </>
        ),
        words: "account sign up login telegram register",
      },
      {
        q: "Telegram is on a different phone. Can I still sign in?",
        a: "Yes. On the phone with Telegram, send /login to @gklagbebot. Type the 6-digit code it sends you on the site.",
        words: "login code other phone computer laptop otp",
      },
      {
        q: "Can I put the site on my home screen like an app?",
        a: "Yes. On Android, open the browser menu and tap Install app (or Add to Home screen). On iPhone, tap Share, then Add to Home Screen. It opens full screen, like an app.",
        words: "app install home screen download android iphone",
      },
    ],
  },
  {
    title: "Finding a game",
    items: [
      {
        q: "I am a keeper. How do I find a game?",
        a: (
          <>
            Open{" "}
            <Link to={LISTINGS.gk_needed.path} className={cn(link, "text-gk")}>
              GK Lagbe
            </Link>
            . Pick your district, or search your area. Tap a game, then tap <b>I'm in</b>.
          </>
        ),
        words: "keeper goalkeeper find game gk lagbe join play",
      },
      {
        q: "My team wants a match. How do I find one?",
        a: (
          <>
            Open{" "}
            <Link to={LISTINGS.opponent_needed.path} className={cn(link, "text-opp")}>
              Opponent Lagbe
            </Link>
            . Pick a team near you, then tap <b>We'll play</b>.
          </>
        ),
        words: "team opponent match find play against",
      },
      {
        q: "What happens after I tap I'm in?",
        a: "The host gets your name (and your note) in Telegram. If they accept, you both get each other's Telegram and sort the rest there. If they say no thanks, or fill the game, our bot tells you.",
        words: "after im in interested request accept wait",
      },
      {
        q: "How do I hear about new games?",
        a: (
          <>
            Turn on{" "}
            <Link to="/alerts" className={cn(link, "text-primary")}>
              Alerts
            </Link>
            . Pick the board and your places. Our bot messages you on Telegram, with an <b>I'm in</b> button right in the
            message.
          </>
        ),
        words: "alerts notification telegram new games notify",
      },
    ],
  },
  {
    title: "Posting",
    items: [
      {
        q: "How do I post?",
        a: (
          <>
            Tap the big <b>Post</b> button at the bottom (or{" "}
            <Link to={LISTINGS.gk_needed.newPath} className={cn(link, "text-gk")}>
              Need a keeper
            </Link>{" "}
            /{" "}
            <Link to={LISTINGS.opponent_needed.newPath} className={cn(link, "text-opp")}>
              Need an opponent
            </Link>
            ). Fill in the place, time and cost, sign in with Telegram if you haven't, and tap <b>Post</b>.
          </>
        ),
        words: "post need keeper opponent create add",
      },
      {
        q: "Where do I see who wants my game?",
        a: "Each one arrives as a Telegram message with Accept and No thanks. They are also listed on your post's page — open it from Me.",
        words: "requests offers interested who see manage",
      },
      {
        q: "How do I change, fill or delete my post?",
        a: "Open your post from Me (or tap View post in Telegram). Tap Edit, Mark filled or Delete post. Mark filled and Delete also work from the buttons on the post's Telegram message.",
        words: "edit change filled done delete remove close post manage",
      },
      {
        q: "How do I split my players into two fair teams?",
        a: (
          <>
            Use{" "}
            <a href={GAME_ON_URL} target="_blank" rel="noopener noreferrer" className={cn(link, "text-primary")}>
              Game On
            </a>
            , our free team splitter. Add your players and their ratings, and it makes two balanced teams.
          </>
        ),
        words: "split teams balance fair game on players sides",
      },
      {
        q: "When does my post go away?",
        a: "It leaves the board at kick-off. It is deleted, with everyone's offers, two days after the match.",
        words: "expire disappear delete old post when",
      },
    ],
  },
  {
    title: "Your number and privacy",
    items: [
      {
        q: "Who can see my phone number?",
        a: "Nobody, unless you accept them (or they accept you). Numbers are never on the board. If you shared your number with our bot, only the people you say yes to get it, so they can message you on Telegram.",
        words: "phone number privacy private see",
      },
      {
        q: "Why does it ask me to share my number?",
        a: "Only if you have no Telegram username. Without one, the person you accept would have no way to message you. Have a username? Send our bot any message instead.",
        words: "share number username why contact",
      },
      {
        q: "How do I delete my data?",
        a: (
          <>
            Go to{" "}
            <Link to="/me" className={cn(link, "text-primary")}>
              Me
            </Link>{" "}
            and tap <b>Delete my data</b>. Your account, number, offers and alerts go at once.
          </>
        ),
        words: "delete data privacy remove account",
      },
    ],
  },
];

export function HelpPage() {
  usePageTitle("Help");
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();
  const groups = GROUPS.map((group) => ({
    ...group,
    items: words ? group.items.filter((item) => `${item.q} ${item.words}`.toLowerCase().includes(words)) : group.items,
  })).filter((group) => group.items.length > 0);
  // One match left? Open it straight away.
  const single = Boolean(words) && groups.flatMap((g) => g.items).length === 1;

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pt-8 pb-24 md:px-10 md:pt-10">
      <Breadcrumbs items={[{ label: "Help" }]} />
      <h1 className="on-pitch mt-6 font-display text-7xl leading-[0.86] uppercase">Help</h1>
      <p className="mt-3 text-[17px] text-muted-foreground">How it works, step by step, then short answers to common questions.</p>

      <Guide />

      <h2 className="eyebrow mt-12 text-primary">Questions</h2>

      <label htmlFor="help-search" className="sr-only">
        Search help
      </label>
      <div className="relative mt-3">
        <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-subtle" />
        <input
          id="help-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Type a question, e.g. “delete post”"
          className="h-14 w-full rounded-full border-2 border-line bg-card/80 pr-12 pl-12 text-[17px] outline-none transition-[border-color,box-shadow] placeholder:text-subtle focus-visible:border-primary focus-visible:shadow-[4px_4px_0_var(--primary)]"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear the search box"
            className="absolute top-1/2 right-3 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        )}
      </div>

      <div className="mt-8 flex flex-col gap-9">
        {groups.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h2 className="eyebrow text-primary">{group.title}</h2>
            <ul className="mt-3 border-b">
              {group.items.map((item) => (
                <Question key={`${item.q}-${single}`} item={item} startOpen={single} />
              ))}
            </ul>
          </section>
        ))}
        {groups.length === 0 && (
          <div className="rounded-[20px] border-2 border-dashed border-line p-8 text-center">
            <p className="text-muted-foreground">No answer matches "{query.trim()}".</p>
            <a
              href="https://github.com/TIZadid/khelbinaki/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="link-inline mt-3 inline-block font-semibold text-primary"
            >
              Ask us instead
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

function Question({ item, startOpen }: { item: Answer; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const id = `answer-${item.q.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <li className="border-t">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-16 w-full items-center justify-between gap-4 py-4 text-left text-[17px] font-semibold transition-colors hover:text-primary"
        >
          {item.q}
          <motion.span animate={{ rotate: open ? 180 : 0 }} transition={{ type: "spring", stiffness: 400, damping: 28 }}>
            <ChevronDown aria-hidden="true" className={cn("size-5 shrink-0", open ? "text-primary" : "text-subtle")} />
          </motion.span>
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            initial={{ height: 0, opacity: 0, overflow: "hidden" }}
            animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
            exit={{ height: 0, opacity: 0, overflow: "hidden" }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          >
            <p className="pb-5 text-[16px] leading-relaxed text-muted-foreground [&_b]:text-foreground">{item.a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}
