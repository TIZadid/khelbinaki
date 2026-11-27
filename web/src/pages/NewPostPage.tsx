import { motion } from "motion/react";
import { type FormEvent, type ReactNode, useState } from "react";
import { NeedsContact, SignIn } from "@/components/account/TelegramAccount";
import { RegionSelect } from "@/components/RegionSelect";
import { RevealWords } from "@/components/motion/RevealWords";
import { Breadcrumbs } from "@/components/nav/Breadcrumbs";
import { useAccount } from "@/hooks/useAccount";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useKeeperProfile } from "@/hooks/useKeeperProfile";
import { type PublicPost, createPost, updatePost } from "@/lib/api";
import { districtName } from "@/lib/bd";
import { FORMATS, LISTINGS, type ListingType, formatLabel } from "@/lib/listing";
import { Link, navigate } from "@/lib/router";
import { toast } from "@/lib/toast";
import { formatDay, formatTime } from "@/lib/time";
import { btn } from "@/lib/ui";
import { cn } from "@/lib/utils";

const field =
  "mt-2 w-full rounded-[12px] border-2 border-line bg-card/80 px-4 py-3 text-base outline-none transition-[border-color,box-shadow] duration-150 hover:border-line-strong focus-visible:border-board focus-visible:shadow-[4px_4px_0_var(--board)] aria-[invalid=true]:border-destructive";
const choice = (active: boolean) =>
  cn(
    "h-11 flex-1 rounded-full border-[1.5px] font-mono text-[13px] tracking-[0.04em] uppercase transition-[border-color,color,background-color,transform] duration-150 active:scale-[0.97]",
    active ? "border-ink bg-paper text-ink" : "border-line text-muted-foreground hover:border-line-strong hover:text-foreground",
  );

// Bangladesh is UTC+6 all year, so a local date + time maps straight onto an ISO string.
const DHAKA_OFFSET = "+06:00";

function dhakaToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** A stored post's start, as the form's Dhaka date and time fields. */
function dhakaParts(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return { date, time };
}

function Section({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4 border-0 border-t border-border p-0 pt-7 first:border-t-0 first:pt-0">
      <legend className="float-left flex items-baseline gap-3 pb-3">
        <span className="font-display text-lg font-bold text-board">{n}</span>
        <span className="eyebrow">{title}</span>
      </legend>
      <div className="clear-both flex flex-col gap-4">{children}</div>
    </fieldset>
  );
}

/**
 * Post to a board, or (with `editing`) change a post you made. Posting needs a
 * Telegram sign-in: that's how "I'm in" messages reach you.
 */
export function NewPostPage({ type = "gk_needed", editing }: { type?: ListingType; editing?: PublicPost }) {
  const copy = LISTINGS[type];
  const opponent = type === "opponent_needed";
  const title = editing ? "Edit your post" : copy.postCta;
  usePageTitle(title);
  const account = useAccount();
  // The name comes from the Telegram account (or the profile saved on this phone).
  const profile = useKeeperProfile();
  const accountName = account.status === "ready" ? account.account.name : "";
  const [values, setValues] = useState(() => ({
    team_name: editing?.team_name ?? "",
    district: editing?.district ?? "",
    area: editing?.area ?? "",
    turf_name: editing?.turf_name ?? "",
    ...(editing ? dhakaParts(editing.start_datetime) : { date: dhakaToday(), time: "20:00" }),
    format: editing?.players_per_side ?? 5,
    duration: editing?.duration_minutes ?? (opponent ? 90 : 60),
    cost: editing?.cost_per_head != null ? String(editing.cost_per_head) : "",
    slots: editing?.slots_needed ?? 1,
    notes: editing?.notes ?? "",
    host_name: editing?.host_name ?? profile?.name ?? "",
  }));
  // Signing in mid-form fills in the name once, if it's still empty.
  const [nameFilled, setNameFilled] = useState(false);
  if (accountName && !nameFilled) {
    setNameFilled(true);
    if (!values.host_name) setValues((v) => ({ ...v, host_name: accountName }));
  }
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "error">("idle");
  const [message, setMessage] = useState("");

  const set = (patch: Partial<typeof values>) => setValues((v) => ({ ...v, ...patch }));
  const start = new Date(`${values.date}T${values.time}:00${DHAKA_OFFSET}`);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (opponent && !values.team_name.trim()) next.team_name = "What's your team called?";
    if (!values.host_name.trim()) next.host_name = opponent ? "Who should teams ask for?" : "Tell keepers your name";
    if (!values.district) next.district = "Choose a district";
    if (!values.area.trim()) next.area = "Which part of town?";
    if (Number.isNaN(start.getTime())) next.date = "Pick a date and time";
    else if (start.getTime() <= Date.now()) next.date = "Pick a time in the future";
    const cost = values.cost.trim() === "" ? undefined : Number(values.cost);
    if (cost !== undefined && (!Number.isInteger(cost) || cost < 0 || cost > 10000)) next.cost = "Whole taka, 0 to 10000";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      document.getElementById(`f-${Object.keys(next)[0].replace("_", "-")}`)?.focus();
      return;
    }
    if (account.status !== "ready" || !account.account.reachable) return;

    setStatus("sending");
    const input = {
      listing_type: type,
      team_name: opponent ? values.team_name.trim() : undefined,
      players_per_side: values.format,
      host_name: values.host_name.trim(),
      area: values.area.trim(),
      district: values.district,
      turf_name: values.turf_name.trim() || undefined,
      start_datetime: start.toISOString(),
      duration_minutes: values.duration,
      cost_per_head: cost,
      slots_needed: opponent ? 1 : values.slots,
      notes: values.notes.trim() || undefined,
    };
    const result = editing ? await updatePost(editing.id, input) : await createPost(input);

    if (result.ok) {
      toast(editing ? "Saved" : "Posted — we've sent it to your Telegram too");
      navigate(`/p/${result.data.post.id}`);
      return;
    }
    setStatus("error");
    if (result.failure.fields) setErrors(result.failure.fields);
    if (result.failure.error === "needs_contact" || result.failure.error === "signed_out") account.refresh();
    setMessage(
      result.failure.error === "offline"
        ? "You're offline. Check your connection."
        : result.failure.error === "validation"
          ? "Check the fields marked in red."
          : "Couldn't save that. Try again.",
    );
  };

  const err = (key: string) =>
    errors[key] && (
      <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="mt-1.5 text-sm text-destructive">
        {errors[key]}
      </motion.p>
    );

  return (
    <div className={cn("page-x pt-10 pb-24 md:pt-16", copy.tone)}>
      <div className="grid gap-12 lg:grid-cols-[minmax(0,36rem)_minmax(0,1fr)] lg:gap-20">
        <div>
          <Breadcrumbs
            className="mb-6"
            items={
              editing
                ? [{ label: copy.board, to: copy.path }, { label: "Your post", to: `/p/${editing.id}` }, { label: "Edit" }]
                : [{ label: copy.board, to: copy.path }, { label: copy.postCta }]
            }
          />
          {/* Two separate boards, two separate forms: this just hops between them. */}
          {!editing && (
          <nav aria-label="What do you need?" className="inline-flex rounded-full border-2 border-line p-1">
            {(["gk_needed", "opponent_needed"] as const).map((t) => (
              <Link
                key={t}
                to={LISTINGS[t].newPath}
                aria-current={t === type ? "page" : undefined}
                className={cn(
                  "relative isolate rounded-full px-4 py-2 text-sm font-semibold transition-colors",
                  t === type ? "text-board-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t === type && (
                  <motion.span layoutId="post-type" className="absolute inset-0 -z-10 rounded-full bg-board" transition={{ type: "spring", stiffness: 420, damping: 34 }} />
                )}
                {LISTINGS[t].board}
              </Link>
            ))}
          </nav>
          )}

          <p className="eyebrow mt-8 text-board">{copy.board} · free</p>
          <h1 aria-label={title} className="on-pitch mt-3.5 font-display text-[64px] leading-[0.86] font-extrabold uppercase md:text-[88px]">
            <RevealWords text={title} />
          </h1>
          <p className="mt-4 text-[17px] leading-relaxed text-muted-foreground">
            {editing
              ? "Change anything below. The post keeps its link, and anyone who offered keeps their place."
              : opponent
                ? "Got the turf, need a team to play? Post your match. Teams near you see it, and you get each offer in Telegram."
                : "No goalkeeper for your match? Post it. Keepers near you see it, and you get each offer in Telegram."}
          </p>

          <form noValidate onSubmit={onSubmit} className="mt-10 flex flex-col gap-8">
            {opponent && (
              <Section n="01" title="Your team">
                <div>
                  <label htmlFor="f-team-name" className="text-sm font-semibold">
                    Team name
                  </label>
                  <input
                    id="f-team-name"
                    value={values.team_name}
                    onChange={(e) => set({ team_name: e.target.value })}
                    placeholder="e.g. FC Mirpur 10"
                    maxLength={60}
                    className={field}
                    aria-invalid={errors.team_name ? true : undefined}
                  />
                  {err("team_name")}
                </div>
              </Section>
            )}

            <Section n={opponent ? "02" : "01"} title="The match">
              <div>
                <span id="f-format-label" className="text-sm font-semibold">
                  How many a side?
                </span>
                <div role="group" aria-labelledby="f-format-label" className="mt-2 flex gap-2">
                  {FORMATS.map((n) => (
                    <button key={n} type="button" aria-pressed={values.format === n} onClick={() => set({ format: n })} className={choice(values.format === n)}>
                      {n}
                      <span className="sr-only">-a-side</span>
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-[13px] text-subtle">Players per team, including the keeper.</p>
                {err("players_per_side")}
              </div>
              <div>
                <label htmlFor="f-district" className="text-sm font-semibold">
                  District
                </label>
                <RegionSelect
                  id="f-district"
                  value={values.district}
                  onChange={(district) => set({ district })}
                  className={field}
                  invalid={Boolean(errors.district)}
                />
                {err("district")}
              </div>
              <div className="grid gap-4 sm:grid-cols-2 sm:gap-3">
                <div>
                  <label htmlFor="f-area" className="text-sm font-semibold">
                    Area
                  </label>
                  <input
                    id="f-area"
                    value={values.area}
                    onChange={(e) => set({ area: e.target.value })}
                    placeholder="e.g. Mirpur 10"
                    className={field}
                    aria-invalid={errors.area ? true : undefined}
                  />
                  {err("area")}
                </div>
                <div>
                  <label htmlFor="f-turf" className="text-sm font-semibold">
                    Turf <span className="font-normal text-subtle">(optional)</span>
                  </label>
                  <input id="f-turf" value={values.turf_name} onChange={(e) => set({ turf_name: e.target.value })} placeholder="e.g. Kings Arena" className={field} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="f-date" className="text-sm font-semibold">
                    Date
                  </label>
                  <input
                    id="f-date"
                    type="date"
                    value={values.date}
                    onChange={(e) => set({ date: e.target.value })}
                    className={field}
                    aria-invalid={errors.date ? true : undefined}
                  />
                </div>
                <div>
                  <label htmlFor="f-time" className="text-sm font-semibold">
                    Kick-off
                  </label>
                  <input id="f-time" type="time" value={values.time} onChange={(e) => set({ time: e.target.value })} className={field} />
                </div>
              </div>
              {err("date")}
              {err("start_datetime")}
              <div>
                <span id="f-duration" className="text-sm font-semibold">
                  Length
                </span>
                <div role="group" aria-labelledby="f-duration" className="mt-2 flex gap-2">
                  {[60, 90, 120].map((minutes) => (
                    <button
                      key={minutes}
                      type="button"
                      aria-pressed={values.duration === minutes}
                      onClick={() => set({ duration: minutes })}
                      className={choice(values.duration === minutes)}
                    >
                      {minutes} min
                    </button>
                  ))}
                </div>
              </div>
              <div className={cn("grid items-end gap-3", !opponent && "grid-cols-2")}>
                <div>
                  <label htmlFor="f-cost" className="text-sm font-semibold">
                    {copy.costLabel} <span className="font-normal text-subtle">(৳)</span>
                  </label>
                  <input
                    id="f-cost"
                    inputMode="numeric"
                    value={values.cost}
                    onChange={(e) => set({ cost: e.target.value })}
                    placeholder="Not sure? Leave it empty"
                    className={field}
                    aria-invalid={errors.cost ? true : undefined}
                  />
                </div>
                {!opponent && (
                  <div>
                    <span id="f-slots" className="text-sm font-semibold">
                      Keepers needed
                    </span>
                    <div role="group" aria-labelledby="f-slots" className="mt-2 flex items-center justify-between gap-2">
                      <button type="button" aria-label="Fewer keepers" onClick={() => set({ slots: Math.max(1, values.slots - 1) })} className={btn.icon}>
                        −
                      </button>
                      <span className="font-display text-[32px] leading-none font-bold">{values.slots}</span>
                      <button type="button" aria-label="More keepers" onClick={() => set({ slots: Math.min(5, values.slots + 1) })} className={btn.icon}>
                        +
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <p className="-mt-2 text-[13px] text-subtle">{copy.costHint}.</p>
              {err("cost")}
              {err("cost_per_head")}
              <div>
                <label htmlFor="f-notes" className="text-sm font-semibold">
                  Notes <span className="font-normal text-subtle">(optional)</span>
                </label>
                <textarea
                  id="f-notes"
                  value={values.notes}
                  onChange={(e) => set({ notes: e.target.value })}
                  placeholder={opponent ? "e.g. Mid-level, friendly. We split the turf half and half." : "e.g. Friendly, mixed level. Pitch 3."}
                  className={cn(field, "min-h-22 resize-none")}
                />
              </div>
            </Section>

            <Section n={opponent ? "03" : "02"} title="You">
              <div>
                <label htmlFor="f-host-name" className="text-sm font-semibold">
                  {opponent ? "Your name (captain or organiser)" : "Your name"}
                </label>
                <input
                  id="f-host-name"
                  value={values.host_name}
                  onChange={(e) => set({ host_name: e.target.value })}
                  autoComplete="name"
                  className={field}
                  aria-invalid={errors.host_name ? true : undefined}
                />
                {err("host_name")}
              </div>
              <p className="-mt-1 text-[13px] text-subtle">
                Shown on the post. Nobody sees your number: offers come to you in Telegram.
              </p>
            </Section>

            {account.status === "loading" ? (
              <div aria-busy="true" aria-label="Checking your sign-in" className="h-14 rounded-[14px] bg-muted motion-safe:animate-pulse" />
            ) : account.status !== "ready" ? (
              <SignIn
                title="Last step: sign in"
                why="You'll get each “I'm in” as a Telegram message, with Accept and No thanks buttons. Your details above stay filled in."
              />
            ) : !account.account.reachable ? (
              <NeedsContact onDone={account.refresh} />
            ) : (
              <button type="submit" disabled={status === "sending"} className={cn(btn.primary, "disabled:opacity-60")}>
                {status === "sending" ? "Saving…" : editing ? "Save changes" : `Post to ${copy.board}`}
              </button>
            )}

            {status === "error" && (
              <p role="alert" className="text-sm text-destructive">
                {message}
              </p>
            )}
          </form>
        </div>

        <aside aria-label="Preview" className="hidden lg:block">
          <div className="sticky top-28">
            <p className="eyebrow">How it'll look on {copy.board}</p>
            <Preview type={type} values={values} start={start} />
            <p className="mt-4 text-[13px] leading-relaxed text-subtle">
              {opponent ? "Teams" : "Keepers"} tap {copy.joinAction}. You get each one in Telegram and choose who to accept.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** A live card that redraws as the host types, so they see what players will see. */
function Preview({
  type,
  values,
  start,
}: {
  type: ListingType;
  values: { team_name: string; area: string; turf_name: string; district: string; format: number; duration: number; cost: string; slots: number; host_name: string };
  start: Date;
}) {
  const copy = LISTINGS[type];
  const opponent = type === "opponent_needed";
  usePageTitle(copy.postCta);
  const valid = !Number.isNaN(start.getTime());
  const title = opponent ? values.team_name.trim() || "Your team" : values.area.trim() || "Your area";
  const place = [opponent ? values.area.trim() : null, values.turf_name.trim(), districtName(values.district)].filter(Boolean).join(" · ");
  const bits = [formatLabel(values.format), `${values.duration} min`, !opponent && values.slots > 1 ? `${values.slots} keepers` : null].filter(Boolean);

  return (
    <motion.div layout className="paper mt-4 overflow-hidden rounded-[20px]">
      <div className="flex items-end justify-between gap-4 p-6">
        <div className="min-w-0">
          <p className="eyebrow text-subtle">{valid ? formatDay(start) : "Pick a date"}</p>
          <p className="mt-2 font-display text-[64px] leading-none font-bold text-board">{valid ? formatTime(start) : "--:--"}</p>
        </div>
        <div className="text-right">
          <p className="font-display text-4xl leading-none font-bold">{values.cost.trim() ? `৳${values.cost.trim()}` : "Ask"}</p>
          {values.cost.trim() && <p className="mt-1 text-sm text-subtle">{copy.costUnit}</p>}
        </div>
      </div>
      <div className="border-t border-dashed border-line p-6">
        <p className="flex items-center gap-3 text-xl font-semibold break-words">
          {title}
          {opponent && <span className="font-display text-lg font-bold text-subtle uppercase">vs ?</span>}
        </p>
        <p className="mt-1 text-[15px] text-subtle">{place || "District and turf"}</p>
        <p className="mt-4 flex flex-wrap gap-2">
          {bits.map((bit) => (
            <span key={bit} className="rounded-full border border-line px-3 py-1 text-xs font-semibold tracking-[0.08em] uppercase">
              {bit}
            </span>
          ))}
        </p>
        <span className={cn(btn.outline, "pointer-events-none mt-6 w-full")}>
          {copy.joinAction}
        </span>
      </div>
    </motion.div>
  );
}
