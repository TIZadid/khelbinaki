// Shared button looks: stickers with an ink outline and a hard shadow that they
// press into. The board colour (primary) is for the one main action on a screen.
export const btn = {
  primary:
    "press sticker [--sticker:var(--btn-shadow)] inline-flex h-14 items-center justify-center gap-2.5 rounded-[14px] bg-board px-7 font-display text-[19px] tracking-[0.04em] text-board-foreground uppercase",
  outline:
    "press inline-flex h-11 items-center justify-center gap-2 rounded-[12px] border-2 border-line-strong px-[18px] font-display text-[15px] tracking-[0.05em] uppercase hover:border-board hover:text-board hover:shadow-[3px_3px_0_var(--board)] active:shadow-none",
  icon: "press inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] border-2 border-line-strong hover:border-board hover:text-board hover:shadow-[3px_3px_0_var(--board)] active:shadow-none",
};
