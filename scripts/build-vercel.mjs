// Builds a Vercel deployment with the Build Output API (v3):
//   .vercel/output/static            the web app
//   .vercel/output/functions/api.func the Hono API as an Edge Function (Turso over HTTP)
//   .vercel/output/config.json        routing + the same headers as apps/web/public/_headers
// Docs: https://vercel.com/docs/build-output-api/v3
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const out = '.vercel/output';
rmSync(out, { recursive: true, force: true });

execSync('pnpm --filter @collo-pro/web build', { stdio: 'inherit' });
cpSync('apps/web/dist', `${out}/static`, { recursive: true });
rmSync(`${out}/static/_headers`, { force: true });

const fn = `${out}/functions/api.func`;
await build({
  entryPoints: ['apps/api/src/entry.vercel.ts'],
  outfile: `${fn}/index.js`,
  bundle: true,
  format: 'esm',
  platform: 'browser',
  conditions: ['worker', 'browser'],
  target: 'es2022',
  minify: true,
  sourcemap: true,
});
writeFileSync(`${fn}/.vc-config.json`, JSON.stringify({ runtime: 'edge', entrypoint: 'index.js' }, null, 2));

/** Turns the Cloudflare-style _headers file into Vercel routes, so both hosts send the same headers. */
function headerRoutes(file) {
  const routes = [];
  let current;
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      const src = `^${line.trim().replace(/\*/g, '(.*)')}$`;
      current = { src, headers: {}, continue: true };
      routes.push(current);
    } else if (current) {
      const i = line.indexOf(':');
      current.headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  return routes;
}

const config = {
  version: 3,
  routes: [
    ...headerRoutes('apps/web/public/_headers'),
    { handle: 'filesystem' },
    // The function reads __path to rebuild the original /api/... URL.
    { src: '^/api(?:/(.*))?$', dest: '/api?__path=$1' },
    { src: '^/(.*)$', dest: '/index.html' },
  ],
};
mkdirSync(out, { recursive: true });
writeFileSync(`${out}/config.json`, JSON.stringify(config, null, 2));
console.log(`Vercel output written to ${out}`);
