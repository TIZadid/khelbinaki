import { ArrowUpRight } from "lucide-react";
import { GAME_ON_URL } from "@/lib/gameOn";
import { cn } from "@/lib/utils";

/**
 * The sister app, Game On (it splits a group into two fair teams). Same idea as the
 * Khelbi Naki card on Game On: our background, its colours for its name and button.
 */
export function GameOnCard({ className }: { className?: string }) {
  return (
    <a
      href={GAME_ON_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "gameon group grid grid-cols-1 items-center gap-x-4 gap-y-1 rounded-[14px] border-[1.5px] border-dashed border-[color-mix(in_srgb,var(--gameon-paper)_50%,transparent)] px-4 py-3.5 text-foreground transition-[transform,border-color] duration-200 hover:-translate-y-0.5 hover:border-solid hover:border-[var(--gameon-paper)] active:scale-[0.98] sm:grid-cols-[1fr_auto]",
        className,
      )}
    >
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="text-lg leading-none">
          ⚽
        </span>
        <span className="font-logo text-[16px] tracking-[0.02em] text-[var(--gameon-paper)] uppercase [text-shadow:2px_2px_0_var(--gameon-rose)]">
          Game On<span className="text-[var(--gameon-wiggle)]">.</span>
        </span>
      </span>
      <span className="font-display text-[17px] leading-tight uppercase sm:col-start-1">Picking sides? Split your players into two fair teams.</span>
      <span className="text-[13px] text-muted-foreground sm:col-start-1">Our free team splitter. Add players and ratings, get balanced teams.</span>
      <span className="mt-2 inline-flex items-center gap-1.5 justify-self-start rounded-[10px] bg-[var(--gameon-paper)] px-3 py-2 font-display text-[15px] tracking-[0.03em] whitespace-nowrap text-[var(--gameon-ink)] uppercase shadow-[3px_3px_0_var(--gameon-rose)] sm:col-start-2 sm:row-span-3 sm:row-start-1 sm:mt-0 sm:self-center">
        Open Game On
        <ArrowUpRight aria-hidden="true" className="size-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
      </span>
    </a>
  );
}
