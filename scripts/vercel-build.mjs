// Builds the whole game for Vercel (Build Output API v3):
//   .vercel/output/static          the web client (online mode, same-origin API)
//   .vercel/output/functions/api   the game server as one Node function
import { execSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

const out = '.vercel/output';
rmSync(out, { recursive: true, force: true });

// 1. Web client. VITE_API_URL=/ means "the API is on this same site".
execSync('npm run build -w @basketbam/web', {
  stdio: 'inherit',
  env: { ...process.env, VITE_API_URL: '/', VITE_AUTH: process.env.VITE_AUTH ?? 'accounts' },
});
mkdirSync(`${out}/static`, { recursive: true });
cpSync('packages/web/dist', `${out}/static`, { recursive: true });

// 2. Server function, bundled into one file.
const fn = `${out}/functions/api.func`;
mkdirSync(fn, { recursive: true });
await build({
  entryPoints: ['packages/server/src/vercel.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outfile: `${fn}/index.mjs`,
  external: ['pg-native'],
  // Some dependencies still use require(); give the ESM bundle one.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});
writeFileSync(`${fn}/package.json`, JSON.stringify({ type: 'module' }));
writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', maxDuration: 60, memory: 1024 }, null, 2),
);

// 3. Routes: API to the function, everything else to the static app.
writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/api/(.*)$', dest: '/api?__path=$1' },
        { handle: 'filesystem' },
        { src: '^/(.*)$', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);
console.log('Vercel output ready');
