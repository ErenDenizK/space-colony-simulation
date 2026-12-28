import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';

it('walks', () => {
  const out = mkdtempSync(join(tmpdir(), 'walk-'));
  const { NODE_ENV: _a, VITEST: _b, ...env } = process.env;
  let said = '';
  try {
    said = execFileSync('node', ['tools/flow.ts', out,], {
      env,
      encoding: 'utf8',
      maxBuffer: 1e8,
    });
  } catch (error) {
    const { stdout, stderr } = error as { stdout: string; stderr: string };
    said = `${stdout}\n${stderr}`;
  }
  process.stdout.write(`${said}\n`);
  process.stdout.write(
    `FLOWJSON ${JSON.stringify(JSON.parse(readFileSync(join(out, 'flow.json'), 'utf8')))}\n`,
  );
}, 1_100_000);
