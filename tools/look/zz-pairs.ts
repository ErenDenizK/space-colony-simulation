import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { compareFrames, drawSheet } from '/tmp/claude-0/s/271196344001/scratchpad/build/flow/tools/look/compare.ts';
const [a,b,out]=process.argv.slice(2);
import { readdirSync } from 'node:fs';
const u=(f:string)=>'data:image/jpeg;base64,'+readFileSync(f).toString('base64');
const names=readdirSync(b!).filter(f=>f.endsWith('.jpg')&&f!=='sheet.jpg'&&readdirSync(a!).includes(f));
const w=await chromium.launch(); const p=await w.newPage(); const pairs=names.map(n=>({name:n,before:u(a+'/'+n),now:u(b+'/'+n)}));
for(const q of pairs){const d=await compareFrames(p,q);console.log(q.name.padEnd(28),d.likeness.toFixed(3),(d.light*100).toFixed(1),(d.detail*100).toFixed(1));}
await w.close();
