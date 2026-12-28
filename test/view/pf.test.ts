import { it } from 'vitest';
import { World } from './doubt-probe.ts';
it('prof', { timeout: 6000000 }, () => { const w = new World(0, 33.6); w.living.watch(20); const t = performance.now(); w.living.watch(100); console.log('ms per picture', (performance.now() - t) / 1200); });
