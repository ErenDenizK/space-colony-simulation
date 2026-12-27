/** What people have to wear outside. */

/** A suit that holds air, a mask over the face, or nothing but clothes. */
export type Suit = 'pressure' | 'mask' | 'none';

/**
 * Where the air outside presses about as hard as in a room, nobody swells up or gets crushed. A
 * mask is then enough, however cold it is. Below half a bar the oxygen has to come under pressure,
 * and above four bar any gas for breathing makes people numb (both limits are rounded).
 */
export function suitFor(pressureBar: number, breathable: boolean): Suit {
  if (breathable) return 'none';
  return pressureBar >= 0.5 && pressureBar <= 4 ? 'mask' : 'pressure';
}
