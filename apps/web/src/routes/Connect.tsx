import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
import { Button, ErrorNotice, Loading } from '../components/ui.tsx';
import { fadeSwap, riseItem, SPRING, staggerList } from '../lib/motion.ts';
import { useAsync } from '../lib/useAsync.ts';

const INSTRUCTION =
  'When I ask about an English word, idiom or collocation for IELTS, explain its nuance and usage, then save it ' +
  'with save_ielts_card (or save_ielts_cards for several phrases) with all fields filled in.';

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard API missing or blocked: fall back to a hidden textarea.
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.className = 'fixed -left-[9999px]';
    document.body.append(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  }
}

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <Button
      variant="secondary"
      className="!px-3 !py-1.5 shrink-0"
      onClick={async () => {
        if (!(await copyText(text))) return;
        setCopied(true);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(false), 1800);
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={copied ? 'done' : 'copy'}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.12 }}
          className={copied ? 'text-emerald-600 dark:text-emerald-400' : ''}
        >
          {copied ? '✓ Copied' : label}
        </motion.span>
      </AnimatePresence>
    </Button>
  );
}

/** Hides the key part of the URL until asked, since anyone with the URL can save cards. */
function maskUrl(url: string) {
  const i = url.lastIndexOf('/') + 1;
  const key = url.slice(i);
  return `${url.slice(0, i)}${'•'.repeat(12)}${key.slice(-4)}`;
}

function isLocal(url: string) {
  const host = new URL(url).hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host.endsWith('.localhost');
}

type TestState =
  | { status: 'idle' }
  | { status: 'running' }
  | { status: 'ok'; tools: string[] }
  | { status: 'error'; message: string };

/** Calls the connector the way a chat app would and lists the tools it offers. */
async function testConnector(url: string): Promise<string[]> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  if (!res.ok) throw new Error(`The connector answered HTTP ${res.status}`);
  const body = (await res.json()) as { result?: { tools?: { name: string }[] }; error?: { message: string } };
  if (body.error) throw new Error(body.error.message);
  return body.result?.tools?.map((t) => t.name) ?? [];
}

export function Connect() {
  const [state, reload] = useAsync(() => api.connector(), []);
  const [revealed, setRevealed] = useState(false);
  const [test, setTest] = useState<TestState>({ status: 'idle' });

  if (state.status === 'loading') return <Loading />;
  if (state.status === 'error') return <ErrorNotice error={state.error} onRetry={reload} />;
  const info = state.data;

  async function runTest(url: string) {
    setTest({ status: 'running' });
    try {
      setTest({ status: 'ok', tools: await testConnector(url) });
    } catch (err) {
      setTest({ status: 'error', message: err instanceof Error ? err.message : String(err) });
    }
  }

  return (
    <motion.div variants={staggerList(0.06)} initial="initial" animate="animate" className="space-y-6">
      <motion.div variants={riseItem}>
        <h1 className="text-xl font-semibold">Connect a chat app</h1>
        <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
          Add collo-pro to Claude, ChatGPT or another MCP app, and it can save the phrases you talk about straight into
          your library.
        </p>
      </motion.div>

      {info.enabled ? (
        <motion.section
          variants={riseItem}
          className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6 dark:border-stone-800 dark:bg-stone-900"
        >
          <div>
            <h2 className="text-sm font-medium">Your connector URL</h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              Treat it like a password: anyone with it can add cards (but not read or delete them).
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <code className="min-w-0 flex-1 rounded-lg bg-stone-100 px-3 py-2 font-mono text-sm break-all dark:bg-stone-950">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={revealed ? 'full' : 'masked'}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.12 }}
                >
                  {revealed ? info.url : maskUrl(info.url)}
                </motion.span>
              </AnimatePresence>
            </code>
            <div className="flex gap-2">
              <Button variant="ghost" className="!px-3 !py-1.5" onClick={() => setRevealed((r) => !r)}>
                {revealed ? 'Hide' : 'Show'}
              </Button>
              <CopyButton text={info.url} />
            </div>
          </div>

          {isLocal(info.url) && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
              This is a local address. Claude.ai and ChatGPT connect from their own servers, so they can't reach it.
              Deploy first, then open this page on your deployed site.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-stone-200 pt-4 dark:border-stone-800">
            <Button variant="secondary" onClick={() => runTest(info.url)} disabled={test.status === 'running'}>
              {test.status === 'running' ? 'Testing…' : 'Test connection'}
            </Button>
            <AnimatePresence mode="wait">
              {(test.status === 'ok' || test.status === 'error') && (
                <motion.p
                  key={test.status}
                  variants={fadeSwap}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  className={`text-sm ${
                    test.status === 'ok' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {test.status === 'ok' ? `✓ Working. Tools: ${test.tools.join(', ') || 'none'}` : `✗ ${test.message}`}
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </motion.section>
      ) : (
        <motion.section
          variants={riseItem}
          className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950 sm:p-6 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-100"
        >
          <h2 className="font-semibold">The connector is turned off</h2>
          <p>
            {info.reason === 'too_short'
              ? `MCP_URL_KEY is set but shorter than ${info.minLength} characters, so it's ignored.`
              : 'MCP_URL_KEY is not set on this deployment.'}{' '}
            Set a random key, then reload this page:
          </p>
          <Command text="openssl rand -hex 32" />
          <Command text="npx wrangler secret put MCP_URL_KEY" />
          <p className="text-xs opacity-80">
            Running locally? Add <code className="font-mono">MCP_URL_KEY=…</code> to{' '}
            <code className="font-mono">apps/api/.dev.vars</code> and restart{' '}
            <code className="font-mono">pnpm dev</code>.
          </p>
        </motion.section>
      )}

      {info.enabled && (
        <motion.section variants={riseItem}>
          <SetupTabs url={info.url} />
        </motion.section>
      )}

      <motion.section
        variants={riseItem}
        className="space-y-3 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 dark:border-stone-800 dark:bg-stone-900"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium">Optional: custom instruction</h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              The connector already tells the model when to save. Adding this to your chat app's custom instructions
              makes it more reliable.
            </p>
          </div>
          <CopyButton text={INSTRUCTION} />
        </div>
        <blockquote className="border-l-2 border-indigo-400 pl-3 text-sm text-stone-700 dark:text-stone-300">
          {INSTRUCTION}
        </blockquote>
      </motion.section>
    </motion.div>
  );
}

function Command({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 rounded-md bg-white/70 px-3 py-1.5 font-mono text-xs break-all dark:bg-black/30">
        {text}
      </code>
      <CopyButton text={text} />
    </div>
  );
}

const TABS = ['Claude.ai', 'ChatGPT', 'Claude Code', 'Desktop apps'] as const;
type Tab = (typeof TABS)[number];

function SetupTabs({ url }: { url: string }) {
  const [tab, setTab] = useState<Tab>('Claude.ai');
  const origin = new URL(url).origin;

  const steps: Record<Tab, ReactNode> = {
    'Claude.ai': (
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          In Claude, open <b>Settings → Connectors</b> and choose <b>Add custom connector</b>.
        </li>
        <li>
          Name it <b>collo-pro</b> and paste your connector URL. Leave the OAuth fields empty.
        </li>
        <li>
          In a chat, open the tools menu under the message box and turn <b>collo-pro</b> on.
        </li>
        <li>
          Ask about a phrase, e.g. “What does <i>take the plunge</i> mean?”, and Claude will save it.
        </li>
      </ol>
    ),
    ChatGPT: (
      <ol className="list-decimal space-y-2 pl-5">
        <li>Add a custom MCP connector (in ChatGPT's settings, with developer mode on where your plan requires it).</li>
        <li>Paste your connector URL and choose no authentication.</li>
        <li>Turn the connector on in a chat and ask about a phrase.</li>
      </ol>
    ),
    'Claude Code': (
      <div className="space-y-2">
        <p>Run this once in a terminal:</p>
        <Command text={`claude mcp add --transport http collo-pro ${url}`} />
      </div>
    ),
    'Desktop apps': (
      <div className="space-y-2">
        <p>
          Apps that run MCP servers locally (Claude Desktop, Cursor) can use the npm package instead. Add this to the
          app's MCP config and put in your <code className="font-mono">APP_SYNC_SECRET</code>:
        </p>
        <pre className="overflow-x-auto rounded-lg bg-stone-100 p-3 font-mono text-xs dark:bg-stone-950">
          {JSON.stringify(
            {
              mcpServers: {
                'collo-pro': {
                  command: 'npx',
                  args: ['-y', 'collo-pro-mcp'],
                  env: { COLLO_API_URL: origin, COLLO_SYNC_SECRET: '<your APP_SYNC_SECRET>' },
                },
              },
            },
            null,
            2,
          )}
        </pre>
      </div>
    ),
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-stone-900">
      <div
        role="tablist"
        className="flex overflow-x-auto [scrollbar-width:none] border-b border-stone-200 px-2 dark:border-stone-800"
      >
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`relative shrink-0 px-3 py-3 text-sm font-medium transition-colors ${
              tab === t
                ? 'text-stone-900 dark:text-stone-100'
                : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
            }`}
          >
            {t}
            {tab === t && (
              <motion.span
                layoutId="connect-tab"
                transition={SPRING}
                className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-indigo-500"
              />
            )}
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={tab}
          role="tabpanel"
          variants={fadeSwap}
          initial="initial"
          animate="animate"
          exit="exit"
          className="p-5 text-sm text-stone-700 sm:p-6 dark:text-stone-300"
        >
          {steps[tab]}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
