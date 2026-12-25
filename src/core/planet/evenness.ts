/** How well heavy air evens out warmth between places, days, and seasons. */

const EARTH_BAR = 1.013;
const EARTH_GRAVITY = 9.80665;

/**
 * Air heavier than Earth's stores warmth for longer than a night or a winter, and carries it from
 * the equator to the poles. 1 up to the mass of air above Earth, and less for more (our form; it
 * leaves about 4 K between the equator and the poles of Titan and almost nothing on Venus).
 */
export function heavyAir(pressureBar: number, gravity: number): number {
  const mass = (pressureBar / EARTH_BAR) * (EARTH_GRAVITY / gravity);
  return 1 / (1 + 0.2 * Math.max(0, mass - 1));
}
