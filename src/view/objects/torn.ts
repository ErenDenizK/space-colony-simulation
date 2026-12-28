/** Meshes that no picture may show. */

/**
 * Walls of hulls are made of thin rows. In this mesh there are gaps between the rows, and up to 15
 * times as much of the lit rooms shows from behind as in the finest one. A finer one stands in for it.
 */
const TORN = { homes: /^home-hull-/, errorMeters: 0.5 };

export const isTorn = (id: string, { error }: { error: number }): boolean =>
  error === TORN.errorMeters && TORN.homes.test(id);
