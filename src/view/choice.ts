/** One of several things that somebody keeps to, even when others are added. */
export function choiceOf(person: number, from: readonly number[]): number {
  let best = from[0]!;
  let most = -1;
  for (const id of from) {
    const luck = (Math.imul(person + 1, 40_503) ^ Math.imul(id + 1, 2_654_435)) >>> 0;
    const value = (Math.imul(luck, 0x9e3779b1) >>> 0) / 2 ** 32;
    if (value > most) {
      most = value;
      best = id;
    }
  }
  return best;
}
