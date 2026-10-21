import { NavLink, Route, Routes } from 'react-router';
import { setSecret, useSecret } from './auth.ts';
import { Notice } from './components/ui.tsx';
import { Library } from './routes/Library.tsx';
import { Review } from './routes/Review.tsx';
import { Speak } from './routes/Speak.tsx';
import { Unlock } from './routes/Unlock.tsx';
import { WarmupSession, WarmupTopics } from './routes/Warmup.tsx';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
    isActive
      ? 'bg-stone-200/70 text-stone-900 dark:bg-stone-800 dark:text-stone-100'
      : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
  }`;

export function App() {
  const secret = useSecret();
  if (!secret) return <Unlock />;

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-4 sm:px-6">
      <header className="flex items-center justify-between gap-2 py-4">
        <NavLink to="/" className="font-semibold tracking-tight">
          collo<span className="text-indigo-600 dark:text-indigo-400">-pro</span>
        </NavLink>
        <nav className="flex items-center gap-0.5">
          <NavLink to="/" end className={navClass}>
            Review
          </NavLink>
          <NavLink to="/warmup" className={navClass}>
            Warm-up
          </NavLink>
          <NavLink to="/cards" className={navClass}>
            Library
          </NavLink>
          <button
            type="button"
            onClick={() => setSecret(null)}
            className="ml-1 rounded-md px-2 py-1.5 text-sm text-stone-500 hover:text-stone-900 dark:hover:text-stone-100"
            title="Forget the secret on this device"
          >
            Lock
          </button>
        </nav>
      </header>
      <main className="flex-1 pt-4 pb-16">
        <Routes>
          <Route path="/" element={<Review />} />
          <Route path="/warmup" element={<WarmupTopics />} />
          <Route path="/warmup/:slug" element={<WarmupSession />} />
          <Route path="/cards" element={<Library />} />
          <Route path="/speak/:id" element={<Speak />} />
          <Route path="*" element={<Notice title="Page not found" />} />
        </Routes>
      </main>
    </div>
  );
}
