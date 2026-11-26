import { BellOff, Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { MAIN_BOT, SignIn } from "@/components/account/TelegramAccount";
import { RevealWords } from "@/components/motion/RevealWords";
import { Breadcrumbs } from "@/components/nav/Breadcrumbs";
import { RegionSelect } from "@/components/RegionSelect";
import { useAccount } from "@/hooks/useAccount";
import { usePageTitle } from "@/hooks/usePageTitle";
import { mirrorLocally, saveAccount } from "@/lib/account";
import { type MyAlerts, fetchMyAlerts, saveMyAlerts, turnOffMyAlerts } from "@/lib/api";
import { regionName } from "@/lib/bd";
import { MAX_REGIONS, dedupeRegions } from "@/lib/keeper";
import { LISTINGS, LISTING_TYPES, type ListingType } from "@/lib/listing";
import { toast } from "@/lib/toast";
import { btn } from "@/lib/ui";
import { cn } from "@/lib/utils";

const field =
  "mt-2 w-full rounded-[12px] border-2 border-line bg-card/80 px-4 py-3 text-base outline-none transition-[border-color,box-shadow] focus-visible:border-board focus-visible:shadow-[4px_4px_0_var(--board)]";

// "/alerts?board=opp" (from a board's "Get alerts" link) starts with that board.
function wantedBoard(): ListingType | null {
  const wanted = new URLSearchParams(window.location.search).get("board");
  return wanted === "opp" ? "opponent_needed" : wanted === "gk" ? "gk_needed" : null;
}

function Step({ n, title, children }: { n: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="border-t border-border pt-7">
      <h2 className="flex items-baseline gap-3 pb-4">
        <span className="font-display text-lg text-primary">{n}</span>
        <span className="eyebrow">{title}</span>
      </h2>
      {children}
    </section>
  );
}

/** Pick boards and places; our Telegram bot messages you when a matching post goes up. */
export function AlertsPage() {
  usePageTitle("Alerts");
  const account = useAccount();

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pt-8 pb-24 md:px-10 md:pt-10">
      <Breadcrumbs className="mb-6" items={[{ label: "Me", to: "/me" }, { label: "Alerts" }]} />
      <p className="eyebrow text-primary">Free · on Telegram · stop any time</p>
      <h1 aria-label="Alerts" className="on-pitch mt-3.5 font-display text-7xl leading-[0.86] uppercase md:text-8xl">
        <RevealWords text="Alerts" />
      </h1>
      <p className="mt-4 text-[17px] leading-relaxed text-muted-foreground">
        Our Telegram bot messages you the moment a post goes up near you, with an “I'm in” button right in the message.
      </p>

      <div className="mt-10">
        {account.status === "loading" ? (
          <div aria-busy="true" aria-label="Checking your sign-in" className="h-40 rounded-[20px] bg-muted motion-safe:animate-pulse" />
        ) : account.status !== "ready" ? (
          <SignIn title="Sign in to get alerts" why="Alerts come from our Telegram bot. Sign in once, then pick what you want to hear about." />
        ) : (
          <AlertsForm regions={account.account.regions} name={account.account.name} note={account.account.note} onSaved={account.refresh} />
        )}
      </div>
    </div>
  );
}

function AlertsForm({ regions: accountRegions, name, note, onSaved }: { regions: string[]; name: string; note: string; onSaved: () => void }) {
  const [current, setCurrent] = useState<MyAlerts | null>(null);
  const [boards, setBoards] = useState<ListingType[]>([]);
  const [regions, setRegions] = useState<string[]>(accountRegions);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchMyAlerts().then((result) => {
      const saved = result.ok ? result.data : { on: false, regions: [], boards: [] };
      setCurrent(saved);
      const wanted = wantedBoard();
      const start = saved.on ? saved.boards : ["gk_needed" as ListingType];
      setBoards(wanted && !start.includes(wanted) ? LISTING_TYPES.filter((b) => b === wanted || start.includes(b)) : start);
      if (saved.on) setRegions(saved.regions);
    });
  }, []);

  if (!current) return <div aria-busy="true" aria-label="Loading your alerts" className="h-40 rounded-[20px] bg-muted motion-safe:animate-pulse" />;

  const toggle = (board: ListingType) =>
    setBoards((on) => (on.includes(board) ? on.filter((b) => b !== board) : LISTING_TYPES.filter((b) => b === board || on.includes(b))));

  const save = async () => {
    setBusy(true);
    const result = await saveMyAlerts(boards, regions);
    // Your places are also "My places" on the boards.
    const account = await saveAccount({ name: name || "Player", note, regions });
    if (account) mirrorLocally(account);
    setBusy(false);
    if (!result.ok) return toast("Couldn't save. Try again.", "error");
    setCurrent(result.data);
    toast("Alerts on — watch for messages from our bot");
    onSaved();
  };

  const off = async () => {
    setBusy(true);
    const result = await turnOffMyAlerts();
    setBusy(false);
    if (!result.ok) return toast("Couldn't turn them off. Try again.", "error");
    setCurrent(result.data);
    toast("Alerts off");
  };

  const summary = current.on
    ? `On for ${current.boards.map((b) => LISTINGS[b].board).join(" and ")}, ${
        current.regions.length ? `in ${current.regions.map((r) => regionName(r) ?? r).join(", ")}` : "anywhere in Bangladesh"
      }.`
    : "Off. Pick below and save to turn them on.";

  return (
    <div className="flex flex-col gap-9">
      <p role="status" className={cn("rounded-[14px] border-2 p-4 text-[15px]", current.on ? "border-primary" : "border-line text-muted-foreground")}>
        <span className="font-semibold">Alerts: </span>
        {summary}
      </p>

      <Step n="01" title="What for?">
        <div className="grid gap-3 sm:grid-cols-2">
          {LISTING_TYPES.map((board) => {
            const copy = LISTINGS[board];
            const on = boards.includes(board);
            return (
              <button
                key={board}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(board)}
                className={cn(
                  copy.tone,
                  "flex items-start gap-3.5 rounded-[16px] border-2 bg-card/80 p-4.5 text-left transition-[border-color,box-shadow] duration-150",
                  on ? "border-board shadow-[4px_4px_0_var(--board)]" : "border-line hover:border-line-strong",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn("mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-md border-2", on ? "border-board bg-board text-board-foreground" : "border-line")}
                >
                  {on && <Check className="size-3.5" />}
                </span>
                <span>
                  <span className={cn("block font-display text-2xl leading-none uppercase", on && "text-board")}>{copy.board}</span>
                  <span className="mt-1.5 block text-sm text-muted-foreground">{copy.tagline}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Step>

      <Step n="02" title="Where?">
        <label htmlFor="alert-region" className="text-sm font-semibold">
          Your places
        </label>
        <p className="mt-1 text-sm text-muted-foreground">
          Districts or whole divisions, up to {MAX_REGIONS}. Leave empty for anywhere in Bangladesh. They also show as “My
          places” on the boards.
        </p>
        <RegionSelect
          id="alert-region"
          value={draft}
          onChange={(slug) => {
            if (slug) setRegions((r) => dedupeRegions([...r, slug]).slice(0, MAX_REGIONS));
            setDraft("");
          }}
          includeDivisions
          placeholder="Add a district or division"
          className={field}
        />
        {regions.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2">
            {regions.map((slug) => (
              <li key={slug}>
                <span className="inline-flex items-center gap-1 rounded-full border-[1.5px] border-primary py-1 pr-1 pl-3 font-mono text-[13px] text-primary uppercase">
                  {regionName(slug) ?? slug}
                  <button
                    type="button"
                    onClick={() => setRegions((r) => r.filter((x) => x !== slug))}
                    aria-label={`Remove ${regionName(slug) ?? slug}`}
                    className="rounded-full p-1 hover:text-foreground"
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Step>

      <div className="flex flex-col gap-3 border-t border-border pt-7">
        <button type="button" disabled={busy || boards.length === 0} onClick={save} className={cn(btn.primary, "disabled:opacity-60")}>
          {busy ? "Saving…" : current.on ? "Save changes" : "Turn on alerts"}
        </button>
        {boards.length === 0 && <p className="text-sm text-subtle">Pick at least one board.</p>}
        {current.on && (
          <button type="button" disabled={busy} onClick={off} className={cn(btn.outline, "self-start")}>
            <BellOff aria-hidden="true" className="size-4" /> Turn off
          </button>
        )}
        <p className="text-[13px] leading-relaxed text-subtle">
          Messages come from @{MAIN_BOT} (the bot you signed in with). Send it /stop any time.
        </p>
      </div>
    </div>
  );
}
