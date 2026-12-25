import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { deriveUnseen } from '../../src/core/planet/unseen.ts';
import {
  fieldLines,
  raysOverGlobe,
  raysOverTown,
  starWind,
  type Globe,
} from '../../src/view/strands.ts';

const STAR = new Vector3(0, 0, 1);

function unseenOf(id: string) {
  const { parameters } = findPreset(id);
  return deriveUnseen(parameters, derivePlanet(parameters));
}

function globeWith(shareAt: Globe['shareAt']): Globe {
  return { radius: 40_000, distance: 40_000, airTop: 8_000, shareAt, groundIn: () => 0 };
}

/** Rays that die in air end in a ball of light, which is marked by a negative width. */
function endedInAir(geometry: ReturnType<typeof raysOverGlobe>): number {
  const form = geometry.getAttribute('form');
  let corners = 0;
  for (let i = 0; i < form.count; i += 1) if (form.getZ(i) < 0) corners += 1;
  return corners / 4;
}

describe('strands of light', () => {
  const unseen = unseenOf('mars');
  const all = Math.round((2_600 * unseen.doseInSpace) / 336);

  it('lets as many rays land as the dose on the ground says', () => {
    expect(
      endedInAir(
        raysOverGlobe(
          unseen,
          globeWith(() => 1),
        ),
      ),
    ).toBe(0);
    const third = globeWith((height) => Math.min(1, 1 / 3 + height / 8_000));
    expect(endedInAir(raysOverGlobe(unseen, third)) / all).toBeCloseTo(2 / 3, 1);
  });

  it('stops every ray above the town where no dose is left there', () => {
    const thick = globeWith((height) => Math.min(1, Math.max(0, (height - 2_000) / 4_000)));
    const places = raysOverTown(unseen, thick).getAttribute('position');
    let lowest = Infinity;
    for (let i = 0; i < places.count; i += 1)
      lowest = Math.min(
        lowest,
        Math.hypot(places.getX(i), places.getY(i) + 40_000, places.getZ(i)) - 40_000,
      );
    expect(lowest).toBeGreaterThan(0);
  });

  it('draws field and wind only where a field holds the wind off', () => {
    const globe = globeWith(() => 1);
    for (const from of ['space', 'town'] as const) {
      expect(fieldLines(unseen, globe, STAR, from).getAttribute('position').count).toBe(0);
      expect(starWind(unseen, globe, STAR, from).getAttribute('position').count).toBe(0);
    }
    const guarded = unseenOf('trappist-1e');
    const places = starWind(guarded, globe, STAR, 'space').getAttribute('position');
    let nearest = Infinity;
    for (let i = 0; i < places.count; i += 1)
      nearest = Math.min(
        nearest,
        Math.hypot(places.getX(i), places.getY(i) + 40_000, places.getZ(i)) / 40_000,
      );
    expect(nearest).toBeGreaterThan(guarded.standoffRadii! * 0.8);
    for (const value of fieldLines(guarded, globe, STAR, 'space').getAttribute('position').array)
      if (!Number.isFinite(value)) throw new Error('A field line leads nowhere.');
  });
});
