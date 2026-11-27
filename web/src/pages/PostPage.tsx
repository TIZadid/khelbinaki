import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { Breadcrumbs } from "@/components/nav/Breadcrumbs";
import { HostPanel } from "@/components/post/HostPanel";
import { JoinPanel } from "@/components/post/JoinPanel";
import { usePostSection } from "@/lib/nav";
import { useAccount } from "@/hooks/useAccount";
import { useAsync } from "@/hooks/useAsync";
import { useNow } from "@/hooks/useNow";
import { type PublicPost, type Viewer, fetchPost, fetchViewer } from "@/lib/api";
import { districtName } from "@/lib/bd";
import { RevealWords } from "@/components/motion/RevealWords";
import { formatLabel, isOpponent, listingOf } from "@/lib/listing";
import { Link } from "@/lib/router";
import { formatCountdown, formatDay, formatTime, isStartingSoon } from "@/lib/time";
import { btn } from "@/lib/ui";
import { cn } from "@/lib/utils";

const postTitle = (post: PublicPost) =>
  `${isOpponent(post) ? (post.team_name ?? post.host_name) : post.area} · ${formatTime(new Date(post.start_datetime))}`;

export function PostPage({ id, now: fixedNow }: { id: string; now?: Date }) {
  const { state, retry } = useAsync((signal) => fetchPost(id, signal), [id]);
  const liveNow = useNow();
  const now = fixedNow ?? liveNow;
  const board = listingOf(state.status === "ready" && state.data ? state.data : { listing_type: "gk_needed" });
  // Menus light up this post's board while it's open.
  usePostSection(state.status === "ready" && state.data ? state.data.listing_type : null);

  return (
    <div className="mx-auto w-full max-w-4xl px-5 pt-6 pb-40 md:px-10 md:pt-10 md:pb-28">
      <Breadcrumbs
        items={[
          { label: board.board, to: board.path },
          { label: state.status === "ready" && state.data ? postTitle(state.data) : "Post" },
        ]}
      />

      {state.status === "loading" && (
        <div aria-busy="true" aria-label="Loading post" className="mt-8 space-y-4 motion-safe:animate-pulse">
          <div className="h-16 w-2/3 rounded-md bg-muted" />
          <div className="h-28 w-1/2 rounded-md bg-muted" />
        </div>
      )}

      {state.status === "error" && (
        <div role="alert" className="mt-10">
          <p className="text-muted-foreground">Couldn't load this post. Check your connection.</p>
          <button type="button" onClick={retry} className={cn(btn.outline, "mt-4")}>
            Try again
          </button>
        </div>
      )}

      {state.status === "ready" && state.data === null && (
        <div className="mt-10">
          <p className="text-muted-foreground">
            This post doesn't exist. Posts are cleared away two days after their match, so it may have ended a while ago.
          </p>
          <Link to="/" className="link-draw mt-4 inline-block font-semibold text-board">
            Back to GK Lagbe and Opponent Lagbe
          </Link>
        </div>
      )}

      {state.status === "ready" && state.data && <PostDetail post={state.data} now={now} onChange={retry} />}
    </div>
  );
}

/** Who's looking: the host (manage view), a player who already offered, or anyone. */
function useViewer(postId: string) {
  const account = useAccount();
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const signedIn = account.status === "ready";
  useEffect(() => {
    if (!signedIn) {
      setViewer({ host: false, request: null });
      return;
    }
    let live = true;
    fetchViewer(postId).then((result) => live && setViewer(result.ok ? result.data : { host: false, request: null }));
    return () => {
      live = false;
    };
  }, [postId, signedIn]);
  return { account, viewer, setViewer };
}

function PostDetail({ post, now, onChange }: { post: PublicPost; now: Date; onChange: () => void }) {
  const { account, viewer, setViewer } = useViewer(post.id);
  const copy = listingOf(post);
  const opponent = isOpponent(post);
  const start = new Date(post.start_datetime);
  const filled = post.status === "filled";
  const started = start.getTime() <= now.getTime();
  const soon = !filled && isStartingSoon(start, now);
  const contactable = !filled && !started;
  const [clock, meridiem] = formatTime(start).split(" ");
  const title = opponent ? (post.team_name ?? post.host_name) : post.area;
  const format = formatLabel(post.players_per_side);

  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · ${formatTime(start)} — Khelbi Naki`;
    return () => {
      document.title = previous;
    };
  }, [title, post.start_datetime]); // eslint-disable-line react-hooks/exhaustive-deps -- start derives from start_datetime

  const big = (value: ReactNode, lime = false) => (
    <span className={cn("font-display text-[34px] leading-none font-bold", lime && "text-board")}>{value}</span>
  );
  const facts: [string, ReactNode][] = [
    [copy.costLabel, post.cost_per_head != null ? big(`৳${post.cost_per_head}`, true) : opponent ? "Ask the team" : "Ask the host"],
    ["Format", format ? big(format) : "Ask"],
    opponent
      ? ["Length", post.duration_minutes ? big(`${post.duration_minutes} min`) : "Ask"]
      : ["Keepers needed", big(post.slots_needed)],
    [opponent ? "Captain" : "Host", post.host_name],
  ];

  const status = filled
    ? ` · ${copy.filledBadge.toLowerCase()}`
    : started
      ? " · already started"
      : soon
        ? ` · starts ${formatCountdown(start, now)}`
        : "";
  const place = (opponent ? [post.area, post.turf_name, districtName(post.district)] : [post.turf_name, districtName(post.district)])
    .filter(Boolean)
    .join(" · ");

  return (
    <article className={cn("mt-8 md:mt-12", copy.tone)}>
      <p className={cn("eyebrow", soon && "text-board")}>
        {copy.board} · {formatDay(start)}
        {status}
      </p>
      <h1
        aria-label={title}
        className="on-pitch mt-4 font-display text-[clamp(4rem,14vw,8.5rem)] leading-[0.84] font-extrabold break-words uppercase"
      >
        <RevealWords text={title} />
      </h1>
      {opponent && (
        <p aria-hidden="true" className="on-pitch mt-1 flex items-baseline gap-4 font-display text-[clamp(3rem,10vw,6rem)] leading-[0.9] font-extrabold uppercase">
          <span className="text-outline" style={{ "--outline": "var(--line-strong)" } as CSSProperties}>
            vs
          </span>
          <RevealWords text="you?" delay={0.2} wordClassName="text-board" />
        </p>
      )}
      <p className="mt-3 text-[17px] text-muted-foreground">{place}</p>

      <div className="mt-10 flex flex-wrap items-end justify-between gap-6 border-t pt-8">
        <p className="on-pitch flex items-baseline gap-3.5 font-display font-bold">
          <span className="text-[120px] leading-[0.85] md:text-[150px]">{clock}</span>
          <span className="text-[40px] font-semibold text-muted-foreground">{meridiem}</span>
        </p>
        {post.duration_minutes && !opponent ? <p className="pb-3 text-[15px] text-subtle">{post.duration_minutes} minutes</p> : null}
      </div>

      <dl className="mt-8 grid grid-cols-2 border-t md:grid-cols-4">
        {facts.map(([label, value], i) => (
          <div
            key={label}
            className={cn(
              "border-b py-[18px]",
              i % 2 === 0 ? "border-r pr-4" : "pl-4",
              "md:border-r md:px-5 md:first:pl-0 md:last:border-r-0",
            )}
          >
            <dt className="text-[11px] tracking-[0.18em] text-subtle uppercase">{label}</dt>
            <dd className="mt-2 text-lg font-semibold break-words">{value}</dd>
          </div>
        ))}
      </dl>

      {post.notes && (
        <section aria-labelledby="notes-heading" className="mt-8">
          <h2 id="notes-heading" className="eyebrow text-subtle">
            {opponent ? "Notes from the team" : "Notes from the host"}
          </h2>
          <p className="mt-2.5 max-w-2xl text-[17px] leading-relaxed whitespace-pre-line">{post.notes}</p>
        </section>
      )}

      {viewer?.host ? (
        <HostPanel post={post} onChange={onChange} />
      ) : contactable ? (
        viewer && <JoinPanel post={post} account={account} viewer={viewer} onSent={() => setViewer({ host: false, request: "pending" })} />
      ) : (
        <p role="status" className="mt-10 text-muted-foreground">
          {filled ? copy.filled : "This match has already started."}
        </p>
      )}
    </article>
  );
}
