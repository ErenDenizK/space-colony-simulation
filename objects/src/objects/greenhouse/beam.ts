import { BoxGeometry, type BufferGeometry, Vector3 } from 'three';
import { chamferedOutline, sweepInPlane } from '../../kit/shapes';

type Triple = [number, number, number];

/** A plain box, for what is thin or stands behind film. */
export const beam = (size: Triple, center: Triple): BufferGeometry =>
  new BoxGeometry(...size).translate(...center);

/** A box along x with four broken edges. It catches light as a rounded one does, for a quarter. */
export const chest = ([length, height, depth]: Triple, [x, y, z]: Triple, edge: number) =>
  sweepInPlane(
    [new Vector3(x - length / 2, y, z), new Vector3(x + length / 2, y, z)],
    new Vector3(0, 0, 1),
    chamferedOutline(height, depth, edge),
  );
