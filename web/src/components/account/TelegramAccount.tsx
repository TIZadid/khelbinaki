import { AtSign, BadgeCheck, RefreshCw, Send } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { Turnstile } from "@/components/Turnstile";
import type { AccountState } from "@/hooks/useAccount";
import { type Account, type SignInLinks, deleteAccount, pollSignIn, signInWithCode, signOut, startSignIn } from "@/lib/account";
import { formatPhone } from "@/lib/contact";
import { clearKeeperProfile } from "@/lib/keeper";
import { btn } from "@/lib/ui";
import { cn } from "@/lib/utils";

/** The bot people sign in with and share their number in. */
export const MAIN_BOT = "gklagbebot";
export const SHARE_NUMBER_LINK = `https://t.me/${MAIN_BOT}?start=number`;

type Step = "idle" | "check" | "open" | "expired";

/**
 * Signed out: one button. Press Start in our Telegram bot and this page signs in by
 * itself; with no Telegram on this device, type the code /login sends.
 */
export function SignIn({ title = "Continue with Telegram", why, className }: { title?: string; why: ReactNode; className?: string }) {
  const [step, setStep] = useState<Step>("idle");
  const [links, setLinks] = useState<SignInLinks | null>(null);
  const [error, setError] = useState("");
  const [withCode, setWithCode] = useState(false);

  // While the link is out, check every few seconds (and on coming back) until Start is pressed.
  useEffect(() => {
    if (step !== "open" || !links) return;
    let stopped = false;
    const check = async () => {
      const result = await pollSignIn(links.code);
      if (!stopped && result === "expired") setStep("expired");
    };
    const id = window.setInterval(check, 2500);
    window.addEventListener("focus", check);
    return () => {
      stopped = true;
      window.clearInterval(id);
      window.removeEventListener("focus", check);
    };
  }, [step, links]);

  return (
    <section aria-label={title} className={cn("paper board-site rounded-[20px] p-5 md:p-6", className)}>
      <h2 className="font-display text-[30px] leading-none uppercase">{title}</h2>
      <div className="mt-2.5 text-[15px] leading-relaxed text-muted-foreground">{why}</div>

      {step === "idle" || step === "expired" ? (
        <div className="mt-4">
          {step === "expired" && <p className="mb-3 text-sm text-destructive">That sign-in link expired. Start again.</p>}
          <button type="button" onClick={() => setStep("check")} className={cn(btn.primary, "h-12 w-full text-base sm:w-auto")}>
            <Send aria-hidden="true" className="size-[18px]" /> Continue with Telegram
          </button>
        </div>
      ) : step === "check" ? (
        <div className="mt-4">
          <p className="mb-2 text-sm text-muted-foreground">One quick check that you're human…</p>
          <Turnstile
            onToken={async (token) => {
              const result = await startSignIn(token);
              if (!result) {
                setError("Couldn't start signing in. Try again.");
                setStep("idle");
                return;
              }
              setLinks(result);
              setStep("open");
            }}
            onError={() => {
              setError("The spam check couldn't load. Check your connection.");
              setStep("idle");
            }}
          />
        </div>
      ) : (
        links?.links.gk && (
          <div className="mt-4">
            <ol className="mb-3 flex flex-col gap-1 text-sm text-muted-foreground">
              <li>
                <span className="font-mono text-xs">1</span> Tap <span className="font-semibold text-foreground">Open Telegram</span>.
              </li>
              <li>
                <span className="font-mono text-xs">2</span> Press <span className="font-semibold text-foreground">Start</span> in the bot.
              </li>
              <li>
                <span className="font-mono text-xs">3</span> Come back here — you'll be signed in by yourself.
              </li>
            </ol>
            <a href={links.links.gk} target="_blank" rel="noopener noreferrer" className={cn(btn.primary, "h-12 w-full text-base sm:w-auto")}>
              <Send aria-hidden="true" className="size-[18px]" /> Open Telegram
            </a>
            <p aria-live="polite" className="mt-2 text-xs text-subtle">
              Waiting for you to press Start…
            </p>
          </div>
        )
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="mt-5 border-t pt-4">
        {withCode ? (
          <CodeSignIn />
        ) : (
          <button type="button" onClick={() => setWithCode(true)} className="link-inline text-sm font-semibold text-muted-foreground hover:text-foreground">
            Telegram is on another phone? Sign in with a code
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * Signed in, but nobody could message them yet (no Telegram username, no shared
 * number). One tap opens the bot's Share my number button.
 */
export function NeedsContact({ onDone, className }: { onDone: () => void; className?: string }) {
  return (
    <section aria-label="One more step" className={cn("paper board-site rounded-[20px] p-5 md:p-6", className)}>
      <h2 className="font-display text-[28px] leading-none uppercase">One more step</h2>
      <p className="mt-2.5 text-[15px] leading-relaxed text-muted-foreground">
        So the people you say yes to can message you, share your number with our bot once. Only people you accept see
        it. (Have a Telegram username? Send the bot any message instead.)
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <a href={SHARE_NUMBER_LINK} target="_blank" rel="noopener noreferrer" className={cn(btn.primary, "h-12 text-base")}>
          <Send aria-hidden="true" className="size-[18px]" /> Share my number
        </a>
        <button type="button" onClick={onDone} className={cn(btn.outline, "h-12")}>
          <RefreshCw aria-hidden="true" className="size-4" /> I've done it
        </button>
      </div>
    </section>
  );
}

/** Me page: who you're signed in as, how people reach you, sign out, delete. */
export function TelegramAccount({ account }: { account: AccountState & { refresh: () => void } }) {
  if (account.status === "loading") {
    return <div aria-busy="true" aria-label="Checking your sign-in" className="h-28 rounded-[20px] bg-muted motion-safe:animate-pulse" />;
  }
  if (account.status !== "ready") {
    return (
      <SignIn
        why="Posting and saying “I'm in” happen through Telegram. Sign in once and your posts, places and alerts follow you to any phone. We only get your Telegram name."
      />
    );
  }
  return (
    <>
      <SignedIn account={account.account} />
      {!account.account.reachable && <NeedsContact onDone={account.refresh} className="mt-4" />}
    </>
  );
}

function SignedIn({ account }: { account: Account }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <section aria-labelledby="account-heading" className="paper board-site rounded-[20px] p-5 md:p-6">
      <p className="eyebrow text-primary">Signed in with Telegram</p>
      <h2 id="account-heading" className="mt-2 font-display text-[34px] leading-none uppercase">
        {account.name || "Your account"}
      </h2>
      <ul className="mt-2 flex flex-col gap-1 text-[15px] text-muted-foreground">
        {account.username && (
          <li className="flex items-center gap-2">
            <AtSign aria-hidden="true" className="size-4" /> {account.username}
          </li>
        )}
        {account.phone && (
          <li className="flex items-center gap-2">
            <BadgeCheck aria-hidden="true" className="size-4" /> {formatPhone(account.phone)} · verified
          </li>
        )}
      </ul>
      <p className="mt-2 text-[13px] leading-relaxed text-subtle">
        People you accept (and hosts who accept you) get these, so you can talk on Telegram.
      </p>

      {confirm ? (
        <div className="mt-4 rounded-[14px] border-2 border-destructive/60 p-4">
          <p className="font-semibold">Delete your account and everything in it?</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Your profile, number, requests and alerts go. Your posts stay up until they end, but you can't manage them any
            more.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                if (await deleteAccount()) clearKeeperProfile();
                else setFailed(true);
                setBusy(false);
              }}
              className={cn(btn.outline, "border-destructive text-destructive hover:border-destructive hover:text-destructive disabled:opacity-60")}
            >
              Yes, delete my data
            </button>
            <button type="button" onClick={() => setConfirm(false)} className={btn.outline}>
              Keep it
            </button>
          </div>
          {failed && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              Couldn't delete. Check your connection and try again.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => signOut()} className={btn.outline}>
            Sign out
          </button>
          <button type="button" onClick={() => setConfirm(true)} className={cn(btn.outline, "hover:border-destructive hover:text-destructive")}>
            Delete my data
          </button>
        </div>
      )}
    </section>
  );
}

function CodeSignIn() {
  const [code, setCode] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token || !/^\d{6}$/.test(code)) return;
    setBusy(true);
    const result = await signInWithCode(code, token);
    setBusy(false);
    setToken(null); // a spam-check token works once
    if (result === "bad_code") setError("That code is wrong or expired. Send /login again for a new one.");
    else if (result === "failed") setError("Couldn't sign in. Check your connection and try again.");
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <p className="text-sm text-muted-foreground">
        On the phone with Telegram, send <span className="font-semibold text-foreground">/login</span> to @{MAIN_BOT}. Type
        the 6-digit code it sends you:
      </p>
      <label htmlFor="signin-code" className="sr-only">
        Sign-in code
      </label>
      <input
        id="signin-code"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="123456"
        className="mt-3 w-40 rounded-[12px] border-2 border-line bg-card px-4 py-3 text-center font-display text-2xl tracking-[0.3em] outline-none focus-visible:border-ink"
      />
      {!token && (
        <div className="mt-3">
          <Turnstile onToken={setToken} onError={() => setError("The spam check couldn't load. Check your connection.")} />
        </div>
      )}
      <button type="submit" disabled={!token || code.length !== 6 || busy} className={cn(btn.outline, "mt-3 disabled:opacity-60")}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
