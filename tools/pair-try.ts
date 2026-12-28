// pair.ts <build> <out> <query> <sizes...>
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { serveBuild } from '/tmp/claude-0/s/271196344001/scratchpad/build/smooth-opening/tools/flow/serve.ts';
const [build, out, name, query, ...sizes] = process.argv.slice(2) as string[];
mkdirSync(out!, { recursive: true });
const served = await serveBuild(build!);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const first = sizes[0]!.split('x').map(Number) as [number, number];
const page = await browser.newPage({ viewport: { width: first[0], height: first[1] } });
page.on('console', (m) => m.type() === 'error' && console.log('[error]', m.text().slice(0, 300)));
await page.goto(`${served.url}?${query}`);
await page.waitForFunction(() => (window as any).page?.visit.worldReady && !(window as any).arrival.isUp, null, { timeout: 600000 });
for (const size of sizes) {
  const [width, height] = size.split('x').map(Number) as [number, number];
  await page.setViewportSize({ width, height });
  const got = await page.evaluate(async () => {
    const { visit, view } = (window as any).page; const a = (window as any).arrival;
    await new Promise((d) => setTimeout(d, 1500));
    Object.assign(view.covered, { left: 0, right: 0, top: 0, bottom: 0 }, visit.face.covered());
    a.isUp = false; a.fit({ left: 0, right: 0, top: 0, bottom: 0, ...visit.face.covered() }); a.isUp = false;
    const w = innerWidth, h = innerHeight;
    const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
    view.render(w / h);
    const one = document.createElement('canvas'); one.width = w; one.height = h; one.getContext('2d')!.drawImage(canvas, 0, 0, w, h);
    const two = document.createElement('canvas'); two.width = w; two.height = h;
    const p = document.getElementById('first-picture') as HTMLImageElement;
    two.getContext('2d')!.drawImage(p, parseFloat(p.style.left), parseFloat(p.style.top), parseFloat(p.style.width), parseFloat(p.style.height));
    return [one.toDataURL(), two.toDataURL(), p.style.cssText];
  });
  writeFileSync(`${out}/${name}-${size}-live.png`, Buffer.from(got[0]!.split(',')[1]!, 'base64'));
  writeFileSync(`${out}/${name}-${size}-still.png`, Buffer.from(got[1]!.split(',')[1]!, 'base64'));
  console.log(name, size, got[2]);
}
await browser.close(); served.close(); process.exit(0);
