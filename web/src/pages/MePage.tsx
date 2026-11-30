import { Bell, ChevronRight, HelpCircle, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { TelegramAccount } from "@/components/account/TelegramAccount";
import { GameOnCard } from "@/components/GameOnCard";
import { Breadcrumbs } from "@/components/nav/Breadcrumbs";
import { useAccount } from "@/hooks/useAccount";
import { usePageTitle } from "@/hooks/usePageTitle";
import type { OwnedPost } from "@/lib/account";
import { regionName } from "@/lib/bd";
import { LISTINGS, isOpponent, listingOf } from "@/lib/listing";
import { Link } from "@/lib/router";
import { formatDay, formatTime } from "@/lib/time";
import { btn } from "@/lib/ui";
import { cn } from "@/lib/utils";

/** Everything that's yours, in one place: sign-in, your posts, alerts, help. */
export function MePage() {
  usePageTitle("Me");
  const account = useAccount();
  const ready = account.status === "ready";
  const places = ready ? account.account.regions.map((r) => regionName(r) ?? r).join(", ") : "";

  return (
    <div className="mx-auto w-full max-w-2xl px-5 pt-8 pb-24 md:px-10 md:pt-10">
      <Breadcrumbs items={[{ label: "Me" }]} />
      <h1 className="on-pitch mt-6 font-display text-7xl leading-[0.86] uppercase">Me</h1>
      <p className="mt-3 text-[17px] text-muted-foreground">Your account, your posts and your alerts.</p>

      <div className="mt-8">
        <TelegramAccount account={account} />
      </div>

      {ready && (
        <section aria-labelledby="posts-heading" className="mt-10">
          <h2 id="posts-heading" className="eyebrow">
            Your posts
          </h2>
          {account.posts.length === 0 ? (
            <div className="mt-3 rounded-[16px] border-2 border-dashed border-line p-5">
              <p className="text-[15px] text-muted-foreground">Nothing posted yet. Need a player or a match?</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {(["gk_needed", "opponent_needed"] as const).map((t) => (
                  <Link key={t} to={LISTINGS[t].newPath} className={cn(btn.outline, LISTINGS[t].tone, "border-board text-board")}>
                    <Plus aria-hidden="true" className="size-4" /> {LISTINGS[t].postCta}
                  </Link>
                ))}
              </div>
            </div>
          ) : (
            <ul className="mt-3 flex flex-col gap-3">
              {account.posts.map((post) => (
                <PostLink key={post.id} post={post} />
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-label="More" className="mt-10">
        <ul className="flex flex-col gap-3">
          <Row
            to="/alerts"
            icon={<Bell className="size-6" />}
            title="Alerts"
            detail={ready ? (places ? `Your places: ${places}` : "Pick your places and get new posts in Telegram") : "Get new posts near you in Telegram"}
          />
          <Row to="/help" icon={<HelpCircle className="size-6" />} title="Help" detail="How it works, step by step" />
        </ul>
        <GameOnCard className="mt-6" />
      </section>
    </div>
  );
}

function PostLink({ post }: { post: OwnedPost }) {
  const copy = listingOf(post);
  const start = new Date(post.start_datetime);
  const title = isOpponent(post) ? (post.team_name ?? post.host_name) : post.area;
  const state =
    post.status === "archived" ? "Ended" : post.status === "filled" ? copy.filledBadge : post.pending > 0 ? `${post.pending} waiting` : "Live";
  return (
    <li className={copy.tone}>
      <Link
        to={`/p/${post.id}`}
        className="group flex items-center gap-4 rounded-[16px] border-2 border-line bg-card/80 p-4 transition-[border-color,box-shadow] hover:border-board hover:shadow-[4px_4px_0_var(--board)]"
      >
        <span className="min-w-0 flex-1">
          <span className="font-mono text-[11px] tracking-[0.08em] text-board uppercase">{copy.board}</span>
          <span className="mt-1 block font-display text-2xl leading-none uppercase">{title}</span>
          <span className="mt-1 block text-sm text-muted-foreground">
            {formatDay(start)} · {formatTime(start)}
          </span>
        </span>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 font-mono text-[11px] tracking-[0.06em] uppercase",
            post.pending > 0 && post.status === "open" ? "bg-board text-board-foreground" : "border-[1.5px] border-line text-muted-foreground",
          )}
        >
          {state}
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-subtle transition-transform group-hover:translate-x-1" />
      </Link>
    </li>
  );
}

function Row({ to, icon, title, detail }: { to: string; icon: ReactNode; title: string; detail: string }) {
  return (
    <li className="board-site">
      <Link
        to={to}
        className="group flex items-center gap-4 rounded-[16px] border-2 border-line bg-card/80 p-4 transition-[border-color,box-shadow] hover:border-board hover:shadow-[4px_4px_0_var(--board)] md:p-5"
      >
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-board/15 text-board" aria-hidden="true">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-2xl leading-none uppercase">{title}</span>
          <span className="mt-1.5 line-clamp-2 block text-[15px] text-muted-foreground">{detail}</span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-subtle transition-transform group-hover:translate-x-1 group-hover:text-board" />
      </Link>
    </li>
  );
}
