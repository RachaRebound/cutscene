#!/usr/bin/env node
// CUTSCENE web server: serves the static site in public/ and the JSON API described in docs/API.md.
// Zero npm dependencies (node: built-ins only).
//
//   node server.js        PORT defaults to 3000; settings come from the environment or a .env file
//   npm run dev           same, restarting on file changes
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from './server/env.js';
import { loadConfig } from './server/config.js';
import { startServer } from './server/app.js';
import { resolveProviders } from './server/ai/index.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

loadEnvFile(path.resolve(ROOT, process.env.ENV_FILE || '.env'));
const config = loadConfig(process.env, ROOT);

let server;
let app;
try {
  ({ server, app } = await startServer(config));
} catch (err) {
  if (err?.code === 'EADDRINUSE') {
    console.error(`Port ${config.port} is already in use. Stop the other process or set PORT to a free port.`);
  } else if (err?.code === 'EACCES') {
    console.error(`No permission to listen on port ${config.port}. Try a port above 1024.`);
  } else {
    console.error('Could not start the server:', err);
  }
  process.exit(1);
}

const { port } = server.address();
const { providers, active } = resolveProviders(config.ai);
const describeProvider = (key, label) =>
  providers[key] ? `${label} (${config.ai[key].model})${active === key ? ' [active]' : ''}` : `${label}: not configured`;

const LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '::1'];
const WILDCARD_HOSTS = ['0.0.0.0', '::'];

console.log('');
console.log(`  CUTSCENE is running at http://localhost:${port}/`);
if (WILDCARD_HOSTS.includes(config.host)) {
  console.log(`  HOST=${config.host}: also reachable from other devices on your network.`);
} else if (!LOOPBACK_HOSTS.includes(config.host)) {
  console.log(`  Listening on http://${config.host.includes(':') ? `[${config.host}]` : config.host}:${port}/`);
}
console.log(`  AI providers: ${describeProvider('gemini', 'Gemini')}, ${describeProvider('openai', 'OpenAI')}`);
if (!active) {
  console.log('  No AI key set: the AI endpoints answer 503 and the site uses its on-device engine.');
}
if (config.ai.requestedProvider && config.ai.requestedProvider !== active) {
  console.log(`  Note: AI_PROVIDER=${config.ai.requestedProvider} is not usable (unknown or no key); using ${active ?? 'none'}.`);
}
console.log('  Press Ctrl+C to stop.');
console.log('');

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) {
    console.log('  Forced exit.');
    process.exit(1);
  }
  shuttingDown = true;
  console.log(`\n  ${signal} received: finishing open requests and saving data...`);
  const forceExit = setTimeout(() => {
    console.error('  Open requests did not finish in time; exiting anyway.');
    process.exit(1);
  }, 10_000);
  forceExit.unref();
  server.close(() => {
    app.close().then(
      () => {
        console.log('  Bye!');
        process.exit(0);
      },
      (err) => {
        console.error('  Error while shutting down:', err);
        process.exit(1);
      },
    );
  });
  server.closeIdleConnections();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
if (process.platform === 'win32') process.on('SIGBREAK', () => shutdown('SIGBREAK'));
process.on('unhandledRejection', (reason) => console.error('[server] unhandled promise rejection:', reason));
