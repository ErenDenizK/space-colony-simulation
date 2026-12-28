/* eslint-disable */
import { MeshoptSimplifier as M } from 'meshoptimizer/simplifier';
import { landListsOf } from './land-lists.ts';
import { GROUND_PATCHES, type TerrainMeshData } from './terrain-mesh.ts';
await M.ready;
export function trialList(mesh: TerrainMeshData, wants: string): { indices: Uint32Array<ArrayBuffer>; patches: TerrainMeshData['patches'] } {
  const start = performance.now();
  try {
    if (wants === 'halves') return withBlocks(mesh, landListsOf(mesh, mesh.rings, GROUND_PATCHES, [{ fine: 260, within: 250, above: 5 }])[0]!);
    if (wants !== '') {
      const all = wants !== 'joined', error = wants === 'coarse' ? 0.003 : 0.0004;
      const p = mesh.positions, N = p.length / 3, out: number[] = [], patches: any[] = [];
      const none = new Float32Array(N), lock = new Uint8Array(N);
      if (mesh.kinds && !all) for (let v = 0; v < N; v++) if (mesh.kinds[v] !== 0) lock[v] = 1;
      for (let i = 0; i < GROUND_PATCHES; i++) {
        const { start, count, kinds, center, radius } = mesh.patches[i]!; const from = out.length;
        let r0 = Infinity; for (let k = start; k < start + count; k++) { const v = mesh.indices[k]! * 3; r0 = Math.min(r0, Math.hypot(p[v]!, p[v + 2]!)); }
        const sizes: number[] = []; let at = start;
        for (const [n, size] of (kinds ?? [count]).entries()) {
          const part = mesh.indices.slice(at, at + size); at += size;
          const res = size === 0 || r0 > 20000 || (n > 0 && !all) ? part : M.simplifyWithAttributes(part, p, 3, none, 1, [0], lock, 0, error * Math.max(r0, 40), ['LockBorder', 'ErrorAbsolute', 'Sparse'])[0];
          for (const v of res) out.push(v); sizes.push(res.length);
        }
        patches.push({ start: from, count: out.length - from, center, radius, ...(kinds && { kinds: sizes }) });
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
