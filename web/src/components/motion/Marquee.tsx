import {
  motion,
  useAnimationFrame,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
} from "motion/react";
import { Fragment, useRef } from "react";

const wrap = (min: number, max: number, v: number) => {
  const range = max - min;
  return ((((v - min) % range) + range) % range) + min;
};

/**
 * A ticker band that drifts on its own and speeds up (or reverses) with the
 * reader's scroll, so the page feels like it's reacting to them.
 */
export function Marquee({ items, speed = 3 }: { items: string[]; speed?: number }) {
  const reduce = useReducedMotion();
  const offset = useMotionValue(0);
  const { scrollY } = useScroll();
  const velocity = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 400 });
  const boost = useTransform(velocity, [-1000, 0, 1000], [-4, 0, 4], { clamp: false });
  const direction = useRef(1);
  const x = useTransform(offset, (v) => `${wrap(-50, 0, v)}%`);

  useAnimationFrame((_, delta) => {
    if (reduce) return;
    const kick = boost.get();
    if (kick < 0) direction.current = -1;
    else if (kick > 0) direction.current = 1;
    offset.set(offset.get() - direction.current * speed * (delta / 1000) * (1 + Math.abs(kick)));
  });

  // Two copies back to back: when the first has scrolled fully out, wrap() snaps to the start.
  const run = (copy: number) => (
    <div className="flex shrink-0 items-center" aria-hidden={copy === 1 || undefined}>
      {items.map((item) => (
        <Fragment key={`${copy}-${item}`}>
          <span>{item}</span>
          <span aria-hidden="true" className="mx-5 text-[0.6em] md:mx-8">
            ✦
          </span>
        </Fragment>
      ))}
    </div>
  );

  return (
    // A sticker band laid across the page at a slight tilt; the wrapper is wider than the screen so the ends never show.
    <div className="relative z-10 -mx-[4vw] -rotate-2 overflow-hidden border-y-2 border-ink bg-primary py-3 text-primary-foreground shadow-[0_6px_0_var(--brand-shadow)] md:py-4">
      <motion.div
        style={reduce ? undefined : { x }}
        className="flex w-max font-logo text-[30px] leading-none whitespace-nowrap uppercase md:text-[52px]"
      >
        {run(0)}
        {run(1)}
      </motion.div>
    </div>
  );
}
