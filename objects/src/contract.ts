import type { Color, Object3D, Vector3 } from 'three';
import type { SurfaceKit } from './kit/surfaces';

/** Which light the object stands in. A setting is data; see `stage/settings.ts`. */
export type SettingId = string;

/** A real lamp behind an opening. The stage gives the nearest ones a shadow-casting light. */
export interface Lamp {
  /** Lamp position in the object's own space, in meters. Usually 1 to 2 m behind the glass. */
  position: Vector3;
  /** The point the lamp shines at, usually the middle of the opening or the ground outside. */
  target: Vector3;
  /** Half of the opening angle, in radians. Keep it below 1.2. */
  halfAngle: number;
  color: Color;
  /** Relative brightness; 1 is an ordinary room. */
  intensity: number;
  /** Diameter of the light source in meters. Larger means softer shadows. */
  sizeMeters?: number;
}

/** A camera the object proposes for its own details, in the object's space. */
export interface CameraShot {
  position: [number, number, number];
  target: [number, number, number];
  fovDegrees: number;
}

/** What `build` returns. The root's origin is on the ground, y is up, and the front faces +z. */
export interface ColonyObject {
  root: Object3D;
  lamps?: Lamp[];
  /** Moves living parts. Must depend only on the time, so that a frame can be repeated. */
  update?: (timeSeconds: number) => void;
}

/** One adjustable number of an object. */
export interface Parameter {
  label: string;
  min: number;
  max: number;
  step: number;
  initial: number;
}

export type ParameterValues = Record<string, number>;

/** What an object may know about the place it stands in. */
export interface BuildContext {
  /** Every material comes from here, so that dust, night, and air treat all objects alike. */
  surfaces: SurfaceKit;
  /** Seeded, so the same inputs build the same object. Returns values in [0, 1). */
  random: () => number;
  /** 0 when the sun carries the picture, 1 when lamps do. */
  nightness: number;
  /**
   * What the object stands on: loose soil, hard ice, or the deck of a floating platform. Banks of
   * soil belong only on `soil`, anchors and warm feet on `ice`, and a deck needs neither.
   */
  footing: Footing;
}

export type Footing = 'soil' | 'ice' | 'deck';

export interface ObjectDefinition {
  id: string;
  title: string;
  /** Radius in meters of a circle around the origin that holds the object; frames the cameras. */
  radiusMeters: number;
  /** Overall height in meters. */
  heightMeters: number;
  /**
   * Height at which the stage hangs an object that floats. Its origin is then the middle of its
   * deck, so that others can stand on it at y = 0.
   */
  floatsAtMeters?: number;
  parameters?: Record<string, Parameter>;
  /** Named close cameras. `close` is required; add others for details worth judging. */
  shots: { close: CameraShot } & Record<string, CameraShot>;
  build: (context: BuildContext, values: ParameterValues) => ColonyObject | Promise<ColonyObject>;
}
