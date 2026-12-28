/* eslint-disable */
import { MeshoptSimplifier as M } from 'meshoptimizer/simplifier';
import { landListsOf } from './land-lists.ts';
import { GROUND_PATCHES, type TerrainMeshData } from './terrain-mesh.ts';
const wants = new URLSearchParams(globalThis.location?.search ?? '').get('lists') ?? '';
if (wants === 'joined') await M.ready;
export function trialList(mesh: TerrainMeshData): { indices: Uint32Array<ArrayBuffer>; patches: TerrainMeshData['patches'] } {
  const start = performance.now();
  try {
    if (wants === 'halves') return withBlocks(mesh, landListsOf(mesh, mesh.rings, GROUND_PATCHES, [{ fine: 260, within: 250, above: 5 }])[0]!);
    if (wants === 'joined') {
      const p = mesh.positions, N = p.length / 3, out: number[] = [], patches: any[] = [];
      const lock = new Uint8Array(N); if (mesh.kinds) for (let v = 0; v < N; v++) if (mesh.kinds[v] !== 0) lock[v] = 1;
      const none = new Float32Array(N);
      for (let i = 0; i < GROUND_PATCHES; i++) {
        const { start, count, kinds, center, radius } = mesh.patches[i]!; const land = kinds?.[0] ?? count; const from = out.length;
        let r0 = Infinity; for (let k = start; k < start + count; k++) { const v = mesh.indices[k]! * 3; r0 = Math.min(r0, Math.hypot(p[v]!, p[v + 2]!)); }
        const part = mesh.indices.slice(start, start + land);
        const [res] = land === 0 || r0 > 20000 ? [part] : M.simplifyWithAttributes(part, p, 3, none, 1, [0], lock, 0, 0.0004 * Math.max(r0, 40), ['LockBorder', 'ErrorAbsolute', 'Sparse']);
        for (const v of res) out.push(v); const own = out.length - from;
        for (let k = start + land; k < start + count; k++) out.push(mesh.indices[k]!);
        patches.push({ start: from, count: out.length - from, center, radius, ...(kinds && { kinds: [own, kinds[1], kinds[2], kinds[3]] }) });
      }
      return withBlocks(mesh, { indices: Uint32Array.from(out), patches });
    }
    return mesh;
  } finally { console.info('lists', wants, Math.round(performance.now() - start)); }
}
function withBlocks(mesh: TerrainMeshData, one: { indices: Uint32Array; patches: any[] }) {
  // Exactly GROUND_PATCHES of ground first, so that blocks are told apart.
  const blocks = mesh.patches.slice(GROUND_PATCHES); const out = [...one.patches];
  let size = one.indices.length; for (const b of blocks) { out.push({ ...b, start: size, isBlocks: true }); size += b.count; }
  const indices = new Uint32Array(size); indices.set(one.indices); size = one.indices.length;
  for (const b of blocks) { indices.set(mesh.indices.subarray(b.start, b.start + b.count), size); size += b.count; }
  return { indices, patches: out };
}
