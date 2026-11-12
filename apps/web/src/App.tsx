import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router';
import { setSecret, useSecret } from './auth.ts';
import { Notice } from './components/ui.tsx';
import { page, SPRING } from './lib/motion.ts';
import { EditCardPage, NewCardPage } from './routes/CardEditor.tsx';
import { Connect } from './routes/Connect.tsx';
import { Library } from './routes/Library.tsx';
import { Review } from './routes/Review.tsx';
import { Speak } from './routes/Speak.tsx';
import { Unlock } from './routes/Unlock.tsx';
import { WarmupSession, WarmupTopics } from './routes/Warmup.tsx';

export function App() {
  const secret = useSecret();
  return (
    // "user" turns movement off (fades stay) when the OS asks for reduced motion.
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait" initial={false}>
        {secret ? (
          <motion.div key="app" variants={page} initial="initial" animate="animate" exit="exit">
            <Shell />
          </motion.div>
        ) : (
          <motion.div key="unlock" variants={page} initial="initial" animate="animate" exit="exit">
            <Unlock />
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}

function NavItem({ to, end, children }: { to: string; end?: boolean; children: ReactNode }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `relative rounded-md px-2 py-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-200 sm:px-3 ${
          isActive
            ? 'text-stone-900 dark:text-stone-100'
            : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
        }`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            // Shared layoutId: the pill slides from the old tab to the new one.
            <motion.span
              layoutId="nav-pill"
              className="absolute inset-0 rounded-md bg-stone-200/80 dark:bg-stone-800"
              transition={SPRING}
            />
          )}
          <span className="relative">{children}</span>
        </>
      )}
    </NavLink>
  );
}

function Shell() {
  const location = useLocation();
  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-4 sm:px-6">
      <header className="flex items-center justify-between gap-2 py-4">
        <NavLink to="/" aria-label="collo-pro home" className="group flex shrink-0 items-center gap-2">
          {/* Phones show only the icon so all the tabs fit. */}
          <img src="/favicon.svg" alt="" className="size-7 rounded-md sm:hidden" />
          <span className="hidden font-semibold tracking-tight whitespace-nowrap sm:inline">
            collo
            <span className="text-indigo-600 transition-colors duration-300 group-hover:text-indigo-500 dark:text-indigo-400">
              -pro
            </span>
          </span>
        </NavLink>
        <nav className="flex min-w-0 items-center gap-0.5">
          <NavItem to="/" end>
            Review
          </NavItem>
          <NavItem to="/warmup">Warm-up</NavItem>
          <NavItem to="/cards">Library</NavItem>
          <NavItem to="/connect">Connect</NavItem>
          <button
            type="button"
            onClick={() => setSecret(null)}
            className="ml-0.5 rounded-md px-1.5 py-1.5 text-sm text-stone-500 transition-colors hover:text-stone-900 sm:ml-1 sm:px-2 dark:hover:text-stone-100"
            title="Forget the secret on this device"
            aria-label="Lock"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="size-4 sm:hidden">
              <path
                fillRule="evenodd"
                d="M10 1a4.5 4.5 0 0 0-4.5 4.5V9H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-.5V5.5A4.5 4.5 0 0 0 10 1Zm3 8V5.5a3 3 0 1 0-6 0V9h6Z"
                clipRule="evenodd"
              />
            </svg>
            <span className="hidden sm:inline">Lock</span>
          </button>
        </nav>
      </header>
      <main className="min-w-0 flex-1 pt-4 pb-16">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={location.pathname} variants={page} initial="initial" animate="animate" exit="exit">
            {/* Pinning the location keeps the old page rendered while it animates out. */}
            <Routes location={location}>
              <Route path="/" element={<Review />} />
              <Route path="/warmup" element={<WarmupTopics />} />
              <Route path="/warmup/:slug" element={<WarmupSession />} />
              <Route path="/cards" element={<Library />} />
              <Route path="/cards/new" element={<NewCardPage />} />
              <Route path="/cards/:id/edit" element={<EditCardPage />} />
              <Route path="/speak/:id" element={<Speak />} />
              <Route path="/connect" element={<Connect />} />
              <Route path="*" element={<Notice title="Page not found" />} />
            </Routes>
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
