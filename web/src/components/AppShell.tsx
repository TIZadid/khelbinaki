import { ArrowUp, ArrowUpRight, Bell, Hand, HelpCircle, House, Menu, Plus, Swords, UserRound, X } from "lucide-react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
} from "motion/react";
import { type ReactNode, useEffect, useState } from "react";
import { Brand } from "@/components/Brand";
import { ScrollProgress } from "@/components/motion/ScrollProgress";
import { Toaster } from "@/components/nav/Toaster";
import { Sheet } from "@/components/Sheet";
import { GAME_ON_URL } from "@/lib/gameOn";
import { LISTINGS } from "@/lib/listing";
import { type Section, useSection } from "@/lib/nav";
import { Link, navigate, usePath } from "@/lib/router";
import { lockScroll, scrollToTarget, startSmoothScroll } from "@/lib/smoothScroll";
import { cn } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;

const boards = [LISTINGS.gk_needed, LISTINGS.opponent_needed];

// The main places, in the order people reach for them. Each has a colour scope so
// "you are here" shows in that section's colour.
const PLACES: { section: Section; to: string; label: string; short: string; icon: typeof House; tone: string }[] = [
  { section: "home", to: "/", label: "Home", short: "Home", icon: House, tone: "board-site" },
  { section: "gk", to: LISTINGS.gk_needed.path, label: LISTINGS.gk_needed.board, short: LISTINGS.gk_needed.short, icon: Hand, tone: LISTINGS.gk_needed.tone },
  {
    section: "opp",
    to: LISTINGS.opponent_needed.path,
    label: LISTINGS.opponent_needed.board,
    short: LISTINGS.opponent_needed.short,
    icon: Swords,
    tone: LISTINGS.opponent_needed.tone,
  },
  { section: "alerts", to: "/alerts", label: "Alerts", short: "Alerts", icon: Bell, tone: "board-site" },
  { section: "me", to: "/me", label: "Me", short: "Me", icon: UserRound, tone: "board-site" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePath();
  const section = useSection(path);
  const reduce = useReducedMotion();
  const [menuOpen, setMenuOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [farDown, setFarDown] = useState(false);
  const [firstPath] = useState(path);
  const [seenPath, setSeenPath] = useState(path);
  const { scrollY } = useScroll();

  useEffect(() => startSmoothScroll(), []);
  useEffect(() => {
    lockScroll(menuOpen);
    return () => lockScroll(false);
  }, [menuOpen]);
  // A new page always starts with the menu shut and the header showing.
  if (seenPath !== path) {
    setSeenPath(path);
    setMenuOpen(false);
    setHidden(false);
  }

  // Tuck the header away while reading down; bring it back on the first scroll up.
  useMotionValueEvent(scrollY, "change", (y) => {
    const previous = scrollY.getPrevious() ?? 0;
    setScrolled(y > 12);
    setHidden(y > 160 && y > previous && !menuOpen);
    setFarDown(y > 1400);
  });

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-dvh flex-col">
        {/* Keyboard and screen-reader users can jump straight past the menus. */}
        <a
          href="#main"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById("main")?.focus();
          }}
          className="fixed top-3 left-3 z-[80] -translate-y-24 rounded-[12px] border-2 border-ink bg-primary px-5 py-3 font-semibold text-primary-foreground transition-transform focus-visible:translate-y-0"
        >
          Skip to content
        </a>
        <ScrollProgress />

        <motion.header
          animate={{ y: hidden ? "-100%" : "0%" }}
          transition={{ duration: 0.35, ease: EASE }}
          className={cn(
            "fixed inset-x-0 top-0 z-40 border-b transition-[background-color,border-color,backdrop-filter] duration-300",
            scrolled || menuOpen ? "border-border bg-background/80 backdrop-blur-xl" : "border-transparent",
          )}
        >
          <div className="page-x flex h-17 items-center justify-between gap-6 md:h-20">
            <Brand className="font-logo text-[22px] uppercase md:text-[26px]" />

            <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
              {HEADER_LINKS.map((place) => {
                const active = section === place.section;
                return (
                  <Link
                    key={place.to}
                    to={place.to}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      place.tone,
                      "relative rounded-full px-3.5 py-2 font-display text-[16px] tracking-[0.05em] uppercase transition-colors duration-150",
                      active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="nav-here"
                        className="absolute inset-x-3.5 -bottom-0.5 h-[3px] rounded-full bg-board"
                        transition={{ type: "spring", stiffness: 480, damping: 36 }}
                      />
                    )}
                    {place.label}
                  </Link>
                );
              })}
              <a
                href={GAME_ON_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="gameon inline-flex items-center gap-1 rounded-full px-3.5 py-2 font-display text-[16px] tracking-[0.05em] text-muted-foreground uppercase transition-colors hover:text-[var(--gameon-paper)]"
              >
                Game On <ArrowUpRight aria-hidden="true" className="size-4" />
              </a>
            </nav>

            <div className="flex items-center gap-2.5">
              {/* One Post button: like the phone's, it asks which board first. */}
              <button
                type="button"
                onClick={() => setChoosing(true)}
                aria-haspopup="dialog"
                className="press sticker [--sticker:var(--btn-shadow)] hidden h-11 items-center gap-1.5 rounded-[12px] bg-primary px-5 font-display text-[16px] tracking-[0.05em] text-primary-foreground uppercase md:inline-flex"
              >
                <Plus aria-hidden="true" className="size-4" strokeWidth={2.8} /> Post
              </button>
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-expanded={menuOpen}
                aria-controls="site-menu"
                aria-label={menuOpen ? "Close menu" : "Open menu"}
                className="inline-flex size-11 items-center justify-center rounded-[12px] border-2 border-line-strong transition-colors hover:border-primary hover:text-primary lg:hidden"
              >
                {menuOpen ? <X aria-hidden="true" className="size-5" /> : <Menu aria-hidden="true" className="size-5" />}
              </button>
            </div>
          </div>
        </motion.header>

        <AnimatePresence>
          {menuOpen && <MobileMenu section={section} onClose={() => setMenuOpen(false)} />}
        </AnimatePresence>
        <AnimatePresence>{choosing && <PostChooser onClose={() => setChoosing(false)} />}</AnimatePresence>

        <motion.main
          key={path}
          id="main"
          tabIndex={-1}
          className="flex-1 pt-17 outline-none md:pt-20"
          // Slide only: fading the whole page would empty it from the accessibility
          // tree (and hide everything if the animation ever stalled).
          initial={{ y: 18 }}
          animate={{ y: 0 }}
          transition={{ duration: 0.5, ease: EASE }}
        >
          {children}
        </motion.main>

        {/* Page wipe: a panel lifts off the new page. Skipped on first load and for reduced motion. */}
        {!reduce && path !== firstPath && (
          <motion.div
            key={`wipe-${path}`}
            aria-hidden="true"
            initial={{ y: "0%" }}
            animate={{ y: "-100%" }}
            transition={{ duration: 0.6, ease: [0.76, 0, 0.24, 1] }}
            className="pointer-events-none fixed inset-0 z-50 border-b-2 border-board bg-card"
          />
        )}

        <Footer />
        {/* Room for the phone tab bar, so it never covers the end of the page. */}
        <div aria-hidden="true" className="h-[var(--tabbar-h)] md:hidden" />

        <TabBar section={section} />
        <AnimatePresence>
          {farDown && (
            <motion.button
              type="button"
              aria-label="Back to top"
              onClick={() => scrollToTarget(0)}
              initial={{ opacity: 0, scale: 0.6, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.6, y: 20 }}
              whileHover={{ y: -3 }}
              whileTap={{ scale: 0.92 }}
              transition={{ type: "spring", stiffness: 420, damping: 26 }}
              className="sticker [--sticker:var(--primary)] fixed bottom-[calc(var(--tabbar-h)+1rem)] left-4 z-30 inline-flex size-12 items-center justify-center rounded-[14px] bg-paper text-ink md:right-8 md:bottom-8 md:left-auto"
            >
              <ArrowUp aria-hidden="true" className="size-5" />
            </motion.button>
          )}
        </AnimatePresence>
        <Toaster />
      </div>
    </MotionConfig>
  );
}

// Computer header: the two boards, Help and Me (Alerts live under Me), then Game On.
const HELP = { section: "help" as Section, to: "/help", label: "Help", short: "Help", icon: HelpCircle, tone: "board-site" };
const HEADER_LINKS = [PLACES[1], PLACES[2], HELP, PLACES[4]];

// Phones: Home and the two boards on the left and right, Me at the end, and the one
// thing everybody comes to do — post — as the big button in the middle.
const TABS = [PLACES[0], PLACES[1], null, PLACES[2], PLACES[4]] as const;

/**
 * Phones: the main places, always at the bottom within thumb reach, each an icon
 * *and* a word. The current one is lit in its colour; the light slides over.
 */
function TabBar({ section }: { section: Section | null }) {
  const [choosing, setChoosing] = useState(false);
  // Alerts and Help live under Me on phones.
  const lit = section === "alerts" || section === "help" ? "me" : section;
  return (
    <>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-ink bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
      >
        <ul className="mx-auto grid h-17 max-w-lg grid-cols-5">
          {TABS.map((place) => {
            if (!place) {
              const active = lit === "post";
              return (
                <li key="post" className="board-site flex items-start justify-center">
                  <button
                    type="button"
                    onClick={() => setChoosing(true)}
                    aria-current={active ? "page" : undefined}
                    aria-haspopup="dialog"
                    className="press sticker [--sticker:var(--btn-shadow)] -mt-5 flex size-16 flex-col items-center justify-center gap-0.5 rounded-[18px] bg-primary text-primary-foreground"
                  >
                    <Plus aria-hidden="true" className="size-6" strokeWidth={2.8} />
                    <span className="font-display text-[12px] tracking-[0.06em] uppercase">Post</span>
                  </button>
                </li>
              );
            }
            const active = lit === place.section;
            const Icon = place.icon;
            return (
              <li key={place.to} className={place.tone}>
                <Link
                  to={place.to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex h-full flex-col items-center justify-center gap-1 font-display text-[12px] tracking-[0.06em] uppercase transition-colors duration-150",
                    active ? "text-board" : "text-muted-foreground active:text-foreground",
                  )}
                >
                  <motion.span
                    className={cn("relative flex h-8 w-14 items-center justify-center rounded-[10px]", active && "bg-board text-board-foreground shadow-[2px_2px_0_var(--paper)]")}
                    animate={active ? { scale: 1 } : { scale: 0.94 }}
                    whileTap={{ scale: 0.86 }}
                    transition={{ type: "spring", stiffness: 500, damping: 28 }}
                  >
                    <Icon aria-hidden="true" className="size-[22px]" strokeWidth={active ? 2.4 : 1.9} />
                  </motion.span>
                  {place.short}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <AnimatePresence>{choosing && <PostChooser onClose={() => setChoosing(false)} />}</AnimatePresence>
    </>
  );
}

/** "What do you need?" — the two boards stay separate, so the Post button asks first. */
export function PostChooser({ onClose }: { onClose: () => void }) {
  return (
    <Sheet label="What do you need?" onClose={onClose}>
      <ul className="flex flex-col gap-3">
        {boards.map((b) => (
          <li key={b.newPath} className={b.tone}>
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate(b.newPath);
              }}
              className="press sticker [--sticker:var(--btn-shadow)] flex w-full items-center gap-4 rounded-[16px] bg-board p-4 text-left text-board-foreground"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-ink/15">
                {b.tone === "board-gk" ? <Hand aria-hidden="true" className="size-6" /> : <Swords aria-hidden="true" className="size-6" />}
              </span>
              <span>
                <span className="block font-display text-2xl leading-none uppercase">{b.postCta}</span>
                <span className="mt-1 block text-sm opacity-80">
                  {b.tone === "board-gk" ? "Your game is short a goalkeeper" : "Your team wants a team to play"}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-[13px] leading-relaxed text-subtle">Free. You'll get each offer as a Telegram message.</p>
    </Sheet>
  );
}

/** The menu behind the ☰ button: every place in one list, Game On last. */
function MobileMenu({ section, onClose }: { section: Section | null; onClose: () => void }) {
  const items: { to: string; label: string; hint: string; section?: Section; tone?: string; external?: boolean }[] = [
    { to: "/", label: "Home", hint: "Both boards at a glance", section: "home" },
    ...boards.map((b) => ({ to: b.path, label: b.board, hint: b.tagline, section: (b.tone === "board-gk" ? "gk" : "opp") as Section, tone: b.tone })),
    { to: "/me", label: "Me", hint: "Your sign-in and your posts", section: "me" },
    { to: "/alerts", label: "Alerts", hint: "Get new posts near you in Telegram", section: "alerts" },
    { to: "/help", label: "Help", hint: "How it works, step by step", section: "help" },
    { to: GAME_ON_URL, label: "Game On", hint: "Split your players into two fair teams", tone: "gameon", external: true },
  ];
  return (
    <motion.div
      id="site-menu"
      role="dialog"
      aria-modal="true"
      aria-label="Menu"
      data-lenis-prevent
      initial={{ clipPath: "circle(0% at calc(100% - 42px) 34px)" }}
      animate={{ clipPath: "circle(150% at calc(100% - 42px) 34px)" }}
      exit={{ clipPath: "circle(0% at calc(100% - 42px) 34px)" }}
      transition={{ duration: 0.55, ease: EASE }}
      className="fixed inset-0 z-30 overflow-y-auto bg-background pt-17 lg:hidden"
    >
      <nav aria-label="Menu" className="page-x pt-4 pb-[calc(var(--tabbar-h)+2rem)]">
        <ul className="flex flex-col">
          {items.map((item, i) => {
            const active = item.section !== undefined && item.section === section;
            const body = (
              <>
                <span>
                  <span
                    className={cn(
                      "flex items-center gap-3 font-display text-[34px] leading-none uppercase transition-colors",
                      item.external ? "group-hover:text-[var(--gameon-paper)]" : "group-hover:text-board",
                      active && "text-board",
                    )}
                  >
                    {item.label}
                    {active && (
                      <span className="-rotate-3 rounded-full bg-board px-2.5 py-0.5 font-mono text-[11px] tracking-[0.1em] text-board-foreground">
                        YOU'RE HERE
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-sm text-muted-foreground">{item.hint}</span>
                </span>
                <ArrowUpRight aria-hidden="true" className="size-5 shrink-0 text-subtle transition-transform group-hover:-translate-y-1 group-hover:translate-x-1" />
              </>
            );
            return (
              <motion.li
                key={item.to}
                initial={{ y: 30, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.45, delay: 0.08 + i * 0.04, ease: EASE }}
                className={cn("border-b", item.tone ?? "board-site")}
              >
                {item.external ? (
                  <a href={item.to} target="_blank" rel="noopener noreferrer" onClick={onClose} className="group flex items-end justify-between gap-4 py-3.5">
                    {body}
                  </a>
                ) : (
                  <Link to={item.to} onClick={onClose} aria-current={active ? "page" : undefined} className="group flex items-end justify-between gap-4 py-3.5">
                    {body}
                  </Link>
                )}
              </motion.li>
            );
          })}
        </ul>
      </nav>
    </motion.div>
  );
}

/** Short on purpose: who we are, every place in one list, one closing line. */
function Footer() {
  const links: { to: string; label: string; external?: boolean }[] = [
    ...boards.map((b) => ({ to: b.path, label: b.board })),
    { to: "/alerts", label: "Alerts" },
    { to: "/help", label: "Help" },
    { to: GAME_ON_URL, label: "Game On ↗", external: true },
    { to: "/cha", label: "Buy me a cha" },
    { to: "https://github.com/TIZadid/khelbinaki/issues", label: "Suggest a feature ↗", external: true },
  ];
  const linkClass = "link-draw inline-flex min-h-10 items-center text-[15px] text-foreground/90 hover:text-primary";

  return (
    <footer className="border-t">
      <div className="page-x flex flex-col gap-6 pt-12 pb-8 md:flex-row md:items-start md:justify-between md:pt-16">
        <div>
          <Brand className="font-logo text-[24px] uppercase" />
          <p className="mt-2 max-w-72 text-[15px] leading-relaxed text-muted-foreground">
            The free futsal board for Bangladesh. No fees, no ads.
          </p>
        </div>
        <nav aria-label="Footer">
          <ul className="grid grid-cols-2 gap-x-8 sm:grid-cols-3 md:max-w-md">
            {links.map((link) => (
              <li key={link.label}>
                {link.external ? (
                  <a href={link.to} target="_blank" rel="noopener noreferrer" className={linkClass}>
                    {link.label}
                  </a>
                ) : (
                  <Link to={link.to} className={linkClass}>
                    {link.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <p className="page-x border-t py-5 text-[13px] text-muted-foreground">Free forever. Made for futsal across Bangladesh.</p>
    </footer>
  );
}
