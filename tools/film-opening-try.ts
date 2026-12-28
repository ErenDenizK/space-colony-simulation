// film.ts <build> <out> <query> [megabits delay] [WxH] [click]
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { chromium } from 'playwright';
import { serveBuild } from '/tmp/claude-0/s/271196344001/scratchpad/build/smooth-opening/tools/flow/serve.ts';
const [build, out, query, megabits, delay, size = '1512x860', click = ''] = process.argv.slice(2) as string[];
rmSync(out!, { recursive: true, force: true }); mkdirSync(out!, { recursive: true });
const served = await serveBuild(build!, Number(megabits) ? { megabits: Number(megabits), delay: Number(delay) } : undefined);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const [width, height] = size!.split('x').map(Number) as [number, number];
const page = await browser.newPage({ viewport: { width, height } });
page.on('console', (m) => m.type() === 'error' && console.log('[error]', m.text().slice(0, 300)));
page.on('pageerror', (e) => console.log('[page error]', e.message));
await page.addInitScript(() => {
  const log: [number, string][] = []; (window as any).log = log;
  const note = (w: string) => { if (log.at(-1)?.[1] !== w) log.push([Math.round(performance.now()), w]); };
  const look = () => {
    const p = document.getElementById('first-words'); const i = document.getElementById('first-picture') as HTMLImageElement;
    const main = document.querySelector('footer button.main, .landing button.main') as HTMLButtonElement | null;
    if (p) note([p.textContent, i && !i.hidden && i.complete && i.naturalWidth ? 'STILL' : 'none', document.documentElement.className, main ? `${main.textContent}${main.disabled ? ' (off)' : ''}` : '-'].join(' | '));
  };
  setInterval(look, 50);
});
const cdp = await page.context().newCDPSession(page);
let n = 0; let start = 0; let lastMs = -999;
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  start ||= metadata.timestamp!;
  const ms = Math.round((metadata.timestamp! - start) * 1000);
  if (ms - lastMs < 100) return void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}); lastMs = ms; if (n < 900) writeFileSync(`${out}/${String(n++).padStart(3, '0')}-${ms}.jpg`, Buffer.from(data, 'base64'));
  void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 756, maxHeight: 756, everyNthFrame: 1 });
await page.goto(`${served.url}?${query}`, { waitUntil: 'commit' });
if (click) { await page.waitForSelector(click, { timeout: 60000 }); await page.waitForTimeout(500); await page.click(click, { timeout: 20000 }).catch((e) => console.log('click', e.message.slice(0, 200))); }
await page.waitForFunction(() => document.documentElement.classList.contains('arrived') && (window as any).page?.visit.worldReady, null, { timeout: 170000 }).catch((e) => console.log(e.message));
await page.waitForTimeout(click || query!.includes('settle') ? 9000 : 2500);
console.log(JSON.stringify(await page.evaluate(() => (window as any).log), null, 0).replaceAll('],[', '],\n['));
console.log('frames', n);
await browser.close(); served.close(); process.exit(0);
