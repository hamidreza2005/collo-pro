import type { Transition, Variants } from 'motion/react';

// Shared timing so every screen moves the same way.
// Note: never use AnimatePresence mode="popLayout"; it injects a <style> tag that the CSP blocks.

/** Fast start, soft landing. */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const SPRING: Transition = { type: 'spring', stiffness: 380, damping: 32, mass: 0.8 };
export const SPRING_SOFT: Transition = { type: 'spring', stiffness: 220, damping: 26 };
export const SPRING_POP: Transition = { type: 'spring', stiffness: 520, damping: 22 };

export const page: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.32, ease: EASE_OUT } },
  exit: { opacity: 0, y: -6, transition: { duration: 0.14, ease: 'easeIn' } },
};

/** A study card slides in from the right and leaves to the left, like flipping through a deck. */
export const deckCard: Variants = {
  initial: { opacity: 0, x: 56, scale: 0.98 },
  animate: { opacity: 1, x: 0, scale: 1, transition: SPRING },
  exit: { opacity: 0, x: -56, scale: 0.98, transition: { duration: 0.18, ease: 'easeIn' } },
};

export const fadeSwap: Variants = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.22, ease: EASE_OUT } },
  exit: { opacity: 0, y: -4, transition: { duration: 0.12 } },
};

/** Parent of a staggered list. Children use `riseItem`. */
export const staggerList = (step = 0.04, delay = 0.02): Variants => ({
  initial: {},
  animate: { transition: { staggerChildren: step, delayChildren: delay } },
});

export const riseItem: Variants = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0, transition: SPRING_SOFT },
};

export const expand: Variants = {
  initial: { opacity: 0, height: 0 },
  animate: {
    opacity: 1,
    height: 'auto',
    transition: { height: { duration: 0.32, ease: EASE_OUT }, opacity: { duration: 0.25, delay: 0.08 } },
  },
  exit: { opacity: 0, height: 0, transition: { duration: 0.18 } },
};

/** Small head-shake for a wrong answer or a rejected secret. */
export const shake = { x: [0, -6, 6, -4, 4, -2, 0], transition: { duration: 0.42 } };
