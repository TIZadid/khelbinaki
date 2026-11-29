import { CheckCircle2, Clock, Send, Share2, XCircle } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { type FormEvent, useState } from "react";
import { NeedsContact, SignIn } from "@/components/account/TelegramAccount";
import { Sheet } from "@/components/Sheet";
import { ShareButton } from "@/components/ShareButton";
import type { AccountState } from "@/hooks/useAccount";
import { type PublicPost, type Viewer, sendRequest } from "@/lib/api";
import { GAME_ON_URL } from "@/lib/gameOn";
import { listingOf } from "@/lib/listing";
import { toast } from "@/lib/toast";
import { btn } from "@/lib/ui";
import { cn } from "@/lib/utils";

/** The three steps, shown under the button so nobody wonders what happens next. */
function HowItGoes({ host }: { host: string }) {
  const steps = [
    "Tap the button and add a short note if you like.",
    `${host} gets your name in Telegram and taps Accept or No thanks.`,
    "Accepted? You both get each other's Telegram. Sort the rest there.",
  ];
  return (
    <ol aria-label="What happens next" className="mt-6 grid gap-3 sm:grid-cols-3">
      {steps.map((step, i) => (
        <li key={step} className="flex gap-3 rounded-[14px] border-2 border-line p-3.5 text-sm leading-snug text-muted-foreground">
          <span className="font-display text-xl leading-none text-board">{i + 1}</span>
          {step}
        </li>
      ))}
    </ol>
  );
}

const STATUS = {
  pending: { icon: Clock, title: "Sent — waiting for the host", body: "You'll get a Telegram message when they answer." },
  accepted: { icon: CheckCircle2, title: "You're in!", body: "Check Telegram: we've sent you the host's contact. Sort the details there." },
  declined: { icon: XCircle, title: "Not this time", body: "The host said no thanks or found someone. Plenty more games on the board." },
} as const;

/** A player's view: one button ("I'm in" / "We'll play"), then where their offer stands. */
export function JoinPanel({
  post,
  account,
  viewer,
  onSent,
}: {
  post: PublicPost;
  account: AccountState & { refresh: () => void };
  viewer: Viewer;
  onSent: () => void;
}) {
  const copy = listingOf(post);
  const [open, setOpen] = useState(false);
  const host = post.listing_type === "opponent_needed" ? (post.team_name ?? post.host_name) : post.host_name;

  if (viewer.request) {
    const s = STATUS[viewer.request];
    return (
      <section aria-live="polite" className="paper mt-10 flex gap-4 rounded-[20px] p-5 md:p-6">
        <s.icon aria-hidden="true" className="mt-1 size-7 shrink-0 text-board" />
        <div>
          <h2 className="font-display text-[28px] leading-none uppercase">{s.title}</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{s.body}</p>
          {viewer.request === "accepted" && (
            <p className="mt-2 text-[15px] text-muted-foreground">
              Picking sides on the day?{" "}
              <a href={GAME_ON_URL} target="_blank" rel="noopener noreferrer" className="link-inline font-semibold text-board">
                Game On splits players into fair teams
              </a>
              .
            </p>
          )}
        </div>
      </section>
    );
  }

  return (
    <>
      <HowItGoes host={host} />
      {/* Thumb bar on phones (above the tab bar), an ordinary row from tablets up. */}
      <div className="fixed inset-x-0 bottom-[var(--tabbar-h)] z-20 border-t-2 border-ink bg-background/95 px-5 pt-3.5 pb-4 backdrop-blur md:static md:mt-6 md:border-0 md:bg-transparent md:p-0">
        <div className="mx-auto flex max-w-4xl gap-2.5">
          <button type="button" onClick={() => setOpen(true)} className={cn(btn.primary, "flex-1 md:flex-none")}>
            <Send aria-hidden="true" className="size-[18px]" /> {copy.joinAction}
          </button>
          <ShareButton post={post} label="Share to a group" className={cn(btn.icon, "size-14 px-0")}>
            <Share2 aria-hidden="true" className="size-5" />
          </ShareButton>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <Sheet label={copy.joinAction} onClose={() => setOpen(false)} className={copy.tone}>
            {account.status !== "ready" ? (
              <SignIn title="Sign in to send it" why={copy.joinHint} />
            ) : !account.account.reachable ? (
              <NeedsContact onDone={account.refresh} />
            ) : (
              <JoinForm
                post={post}
                onSent={() => {
                  setOpen(false);
                  toast("Sent — the host will answer in Telegram");
                  onSent();
                }}
              />
            )}
          </Sheet>
        )}
      </AnimatePresence>
    </>
  );
}

function JoinForm({ post, onSent }: { post: PublicPost; onSent: () => void }) {
  const copy = listingOf(post);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const result = await sendRequest(post.id, note);
    setBusy(false);
    if (result.ok) return onSent();
    setError(
      {
        closed: "This post just closed.",
        full: "This post has plenty of offers already.",
        own_post: "That's your own post.",
        offline: "You're offline. Check your connection.",
      }[result.failure.error] ?? "Couldn't send that. Try again.",
    );
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <p className="text-[15px] leading-relaxed text-muted-foreground">{copy.joinHint}</p>
      <label htmlFor="join-note" className="mt-4 block text-sm font-semibold">
        A note for the host <span className="font-normal text-subtle">(optional)</span>
      </label>
      <textarea
        id="join-note"
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, 200))}
        placeholder={post.listing_type === "opponent_needed" ? "e.g. Mid-level team, can bring a ball." : "e.g. Played in goal 3 years. Can stay for 90 min."}
        className="mt-2 min-h-22 w-full resize-none rounded-[12px] border-2 border-line bg-card px-4 py-3 text-base outline-none focus-visible:border-board focus-visible:shadow-[4px_4px_0_var(--board)]"
      />
      <button type="submit" disabled={busy} className={cn(btn.primary, "mt-4 w-full disabled:opacity-60")}>
        <Send aria-hidden="true" className="size-[18px]" /> {busy ? "Sending…" : `Send to ${post.listing_type === "opponent_needed" ? "the team" : "the host"}`}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
