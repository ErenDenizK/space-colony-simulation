/**
 * The hard parts that every object of the colony shares. Each function adds to a `PartBin`:
 *
 *   clampedWindow(parts, { at: { position: [0, 1.6, 2], facing: [0, 0, 1] }, width: 1, height: 1, radius: 0.5 });
 *
 * `at` is a placement on a wall or a function to space, `groups` renames the groups that pieces go
 * to. In its own space, a part has x to the right, y up, and z out of the wall.
 */
export * from './hard-fittings';
export * from './hard-openings';
export * from './hard-shell';
export {
  allIn,
  type At,
  type Groups,
  type PartOptions,
  type Placement,
  type Space,
} from './hard-space';
export { evenlyAround, within } from './hard-space';
