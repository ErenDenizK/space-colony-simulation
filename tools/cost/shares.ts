/** Adds up what pictures cost. Knows nothing of the scene, so every tool can read it. */

export interface Cost {
  triangles: number;
  calls: number;
}

/** What one kind of thing costs in one pass. */
export interface Share extends Cost {
  pass: string;
  thing: string;
  /** How many of them there are. */
  copies: number;
}

export function totalOf(shares: readonly Cost[]): Cost {
  return shares.reduce<Cost>(
    (sum, { triangles, calls }) => ({
      triangles: sum.triangles + triangles,
      calls: sum.calls + calls,
    }),
    { triangles: 0, calls: 0 },
  );
}

/** Adds up what shares a name, the largest first. */
export function groupedBy(
  shares: readonly Share[],
  name: (share: Share) => string,
): [string, Cost][] {
  const groups = new Map<string, Share[]>();
  for (const share of shares) {
    const key = name(share);
    const group = groups.get(key);
    if (group) group.push(share);
    else groups.set(key, [share]);
  }
  return [...groups]
    .map(([key, group]): [string, Cost] => [key, totalOf(group)])
    .sort((a, b) => b[1].triangles - a[1].triangles);
}
