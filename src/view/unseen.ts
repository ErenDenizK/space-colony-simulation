/** Hands the field and the rays around a planet over to the shader that draws them. */

import { Vector2, Vector3, Vector4, type IUniform } from 'three';
import { clamp } from '../core/math.ts';
import type { Unseen } from '../core/planet/unseen.ts';
import type { Look } from './look.ts';

const DOSES = 16;

export function unseenUniforms(): Record<string, IUniform> {
  return {
    uImage: { value: null },
    uAxis: { value: new Vector3(0, 1, 0) },
    uField: { value: new Vector4() },
    uCurtain: { value: new Vector2() },
    uDoses: { value: new Array<number>(DOSES).fill(1) },
    uDoseStep: { value: 1000 },
  };
}

export function showUnseen(uniforms: Record<string, IUniform>, unseen: Unseen, look: Look): void {
  const { field, axis, windPressure, standoffRadii, doseAt, doseInSpace } = unseen;
  (uniforms.uAxis!.value as Vector3).set(...axis);
  const edge = standoffRadii ?? 0;
  // Auroras get their light from the wind. A stronger one feeds them more.
  const aurora =
    edge > 1 ? clamp(0.75 + 0.2 * Math.log10(Math.max(windPressure, 1e-3)), 0.4, 1) : 0;
  (uniforms.uField!.value as Vector4).set(field, edge, aurora, windPressure);
  // The picture's air is far shallower than real air, so heights are counted in its own measure.
  const airRadii = look.airTop / look.radius;
  (uniforms.uCurtain!.value as Vector2).set(airRadii * 0.35, airRadii * 0.9);
  const top = look.airTop * 1.3;
  uniforms.uDoseStep!.value = top / (DOSES - 1);
  uniforms.uDoses!.value = Array.from({ length: DOSES }, (_, i) => {
    const heights = ((i / (DOSES - 1)) * top) / look.gas.scaleHeight;
    return clamp(doseAt(heights * look.scaleHeightKilometers) / doseInSpace, 0, 1);
  });
}
