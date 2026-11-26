import { X } from "lucide-react";
import { motion } from "motion/react";
import { type ReactNode, useEffect } from "react";
import { cn } from "@/lib/utils";

/**
 * A panel that slides up from the bottom on phones (centred on bigger screens).
 * Escape or a tap outside closes it. Wrap it in <AnimatePresence>.
 */
export function Sheet({ label, onClose, children, className }: { label: string; onClose: () => void; children: ReactNode; className?: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <motion.div
        aria-hidden="true"
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[54] bg-background/75"
      />
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-lenis-prevent
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", stiffness: 380, damping: 36 }}
        className={cn(
          "fixed inset-x-0 bottom-0 z-[55] max-h-[88dvh] overflow-y-auto rounded-t-[24px] border-t-2 border-ink bg-background px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]",
          "md:inset-x-0 md:bottom-8 md:mx-auto md:max-w-lg md:rounded-[24px] md:border-2 md:px-7 md:pt-6",
          className,
        )}
      >
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 className="font-display text-2xl uppercase">{label}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="inline-flex size-10 items-center justify-center rounded-full hover:bg-muted">
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        {children}
      </motion.section>
    </>
  );
}
