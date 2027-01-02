/** One picture that `people.ts` asks of its page. */
export interface Wish {
  distance: number;
  night: boolean;
  /** Middle of the picture in meters, and how high it is. */
  x: number;
  y: number;
  fov: number;
}
