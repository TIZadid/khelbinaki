import { BadgeCheck, Check, Pencil, RotateCcw, Share2, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ShareButton } from "@/components/ShareButton";
import { type HostRequest, type PublicPost, answerRequest, deletePost, fetchRequests, setPostStatus } from "@/lib/api";
import { GAME_ON_URL } from "@/lib/gameOn";
import { listingOf } from "@/lib/listing";
import { Link, navigate } from "@/lib/router";
import { toast } from "@/lib/toast";
import { btn } from "@/lib/ui";
import { cn } from "@/lib/utils";

/**
 * The host looking at their own post: everything to run it in one place. The
 * same buttons are on the post card the bot sent them in Telegram.
 */
export function HostPanel({ post, onChange }: { post: PublicPost; onChange: () => void }) {
  const copy = listingOf(post);
  const filled = post.status === "filled";
  const [requests, setRequests] = useState<HostRequest[] | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetchRequests(post.id).then((result) => setRequests(result.ok ? result.data.requests : []));
  }, [post.id]);
  useEffect(load, [load]);

  const toggleFilled = async () => {
    setBusy(true);
    const result = await setPostStatus(post.id, filled ? "open" : "filled");
    setBusy(false);
    if (!result.ok) return toast("Couldn't change that. Try again.", "error");
    toast(filled ? "Reopened — it's back on the board" : "Marked filled — anyone waiting has been told");
    onChange();
  };

  const remove = async () => {
    setBusy(true);
    const result = await deletePost(post.id);
    setBusy(false);
    if (!result.ok && result.failure.error !== "not_found") return toast("Couldn't delete. Try again.", "error");
    toast("Post deleted");
    navigate("/me");
  };

  const answer = async (request: HostRequest, accept: boolean) => {
    const result = await answerRequest(request.id, accept);
    if (!result.ok) return toast("Couldn't send that. Try again.", "error");
    toast(accept ? `Accepted — check Telegram for ${request.name}'s contact` : "Done — they've been told");
    load();
  };

  const pending = requests?.filter((r) => r.status === "pending").length ?? 0;

  return (
    <div className="mt-10 flex flex-col gap-6">
      <section aria-labelledby="host-heading" className="paper rounded-[20px] p-5 md:p-6">
        <p className="eyebrow text-board">Your post</p>
        <h2 id="host-heading" className="mt-2 font-display text-[30px] leading-none uppercase">
          {filled ? copy.filledBadge : pending > 0 ? `${pending} waiting for you` : "It's live"}
        </h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
          {filled
            ? "It shows as sorted on the board. Reopen it if plans change."
            : "You get a Telegram message each time someone offers. Accept them there or right here."}
        </p>
        {filled && (
          <p className="mt-2 text-[15px] text-muted-foreground">
            Got everyone?{" "}
            <a href={GAME_ON_URL} target="_blank" rel="noopener noreferrer" className="link-inline font-semibold text-board">
              Split them into two fair teams with Game On
            </a>
            .
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={toggleFilled} className={cn(btn.primary, "h-12 text-base disabled:opacity-60")}>
            {filled ? <RotateCcw aria-hidden="true" className="size-4" /> : <Check aria-hidden="true" className="size-4" />}
            {filled ? "Reopen" : "Mark filled"}
          </button>
          <Link to={`/p/${post.id}/edit`} className={cn(btn.outline, "h-12")}>
            <Pencil aria-hidden="true" className="size-4" /> Edit
          </Link>
          <ShareButton post={post} label="Share" className="h-12">
            <Share2 aria-hidden="true" className="size-4" /> Share
          </ShareButton>
        </div>
        <div className="mt-4 border-t pt-4">
          {confirmDelete ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="w-full text-sm font-semibold">Delete this post for good?</p>
              <button type="button" disabled={busy} onClick={remove} className={cn(btn.outline, "border-destructive text-destructive hover:border-destructive hover:text-destructive")}>
                Yes, delete
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className={btn.outline}>
                Keep it
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-destructive">
              <Trash2 aria-hidden="true" className="size-4" /> Delete post
            </button>
          )}
        </div>
      </section>

      <section aria-labelledby="requests-heading">
        <h2 id="requests-heading" className="eyebrow">
          {copy.interestedHeading}
          {requests && requests.length > 0 ? ` · ${requests.length}` : ""}
        </h2>
        {requests === null ? (
          <div aria-busy="true" aria-label="Loading requests" className="mt-3 h-20 rounded-[16px] bg-muted motion-safe:animate-pulse" />
        ) : requests.length === 0 ? (
          <p className="mt-3 rounded-[16px] border-2 border-dashed border-line p-5 text-[15px] text-muted-foreground">{copy.noRequests}</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {requests.map((r) => (
              <li key={r.id} className={cn("rounded-[16px] border-2 p-4", r.status === "pending" ? "border-board" : "border-line")}>
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {r.name}
                  {r.verified && (
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
                      <BadgeCheck aria-hidden="true" className="size-3.5" /> verified number
                    </span>
                  )}
                </p>
                {r.note && <p className="mt-1 text-[15px] text-muted-foreground">“{r.note}”</p>}
                {r.status === "pending" ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => answer(r, true)} className={cn(btn.primary, "h-11 px-5 text-base")}>
                      Accept
                    </button>
                    <button type="button" onClick={() => answer(r, false)} className={btn.outline}>
                      No thanks
                    </button>
                  </div>
                ) : r.status === "accepted" ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    Accepted — we sent you their contact in Telegram.
                    {r.username && (
                      <>
                        {" "}
                        <a href={`https://t.me/${r.username}`} target="_blank" rel="noopener noreferrer" className="link-inline font-semibold text-board">
                          Message @{r.username}
                        </a>
                      </>
                    )}
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-subtle">Said no thanks.</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
