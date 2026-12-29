/**
 * Runs the same colonies in Node and in real browsers, and compares every detail.
 *
 *   node tools/engines.ts chromium firefox webkit
 *
 * The browsers must be installed (`npx playwright install`). CI does that.
 */

import { chromium, firefox, webkit } from 'playwright';
import { createServer } from 'vite';
import { fingerprints } from './fingerprint.ts';

const ENGINES = { chromium, firefox, webkit };
const names = process.argv.slice(2);
const chosen = names.length > 0 ? names : Object.keys(ENGINES);

const expected = fingerprints();
const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const address = server.httpServer!.address();
if (address === null || typeof address === 'string') throw new Error('No port.');

let failed = false;
for (const name of chosen) {
  const engine = ENGINES[name as keyof typeof ENGINES] as typeof chromium | undefined;
  if (!engine) throw new Error(`Unknown browser: ${name}`);
  const browser = await engine.launch();
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${address.port}/tools/blank.html`);
  const found = await page.evaluate(async () => {
    const path = '/tools/fingerprint.ts';
    const module = (await import(/* @vite-ignore */ path)) as { fingerprints: () => string[] };
    return module.fingerprints();
  });
  const wrong = expected.filter((line, index) => line !== found[index]);
  failed ||= wrong.length > 0;
  console.log(
    `${name} ${browser.version()}: ${expected.length - wrong.length} of ${expected.length} runs are the same as in Node`,
  );
  for (const line of wrong) console.log(`  differs: ${line}`);
  await browser.close();
}
await server.close();
process.exitCode = failed ? 1 : 0;
