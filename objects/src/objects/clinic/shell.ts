import { CatmullRomCurve3, Color, type Mesh, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { createLitCloth } from '../house/glow';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, type PartBin, rod, rope, smoothstep, softBox } from '../../kit/shapes';
import type { SurfaceKit } from '../../kit/surfaces';
import { windowBay } from '../../kit/hall/bay';
import { plainAnchor, plainStay } from '../../kit/hall/plain';
import { seat } from '../../kit/hall/seat';
import { Skin, tape } from '../../kit/hall/skin';
import { TrimmingBin } from '../../kit/hall/trim';
import {
  BACK,
  BAY,
  BAYS,
  BEACON,
  DOOR,
  FRONT,
  frontAt,
  LIT_FROM,
  placeOf,
  RAIL,
  SOLIDS,
  sizeAt,
  taut,
  WARD,
} from './form';

const warm = new Color(1, 0.84, 0.6);
const deep = new Color(0.95, 0.5, 0.2);
/** Distance of the straps. Those that meet a window end at the bar around it. */
const PITCH_METERS = 1.6;
const SKIRT = blend(PALETTE.ballast, PALETTE.canvasSoil, 0.35);
const COAT = blend(PALETTE.shell, PALETTE.canvas, 0.34);
const RENEWED = blend(PALETTE.ballast, PALETTE.webbing, 0.2);
const RAIL_RADIUS = 0.105;
const RIGHT_END = WARD.x + WARD.straight + WARD.cap + 0.55;
const LEFT_END = WARD.x - WARD.straight - WARD.cap - 0.55;

/** Skin, straps, and the two rails that they pull down. */
export class Shell {
  readonly straps: readonly number[];
  private readonly wall: Skin;
  private readonly lit: Skin;

  constructor() {
    const count = Math.round((WARD.straight * 2) / PITCH_METERS);
    const middle = Array.from(
      { length: count + 1 },
      (_, i) => WARD.x - WARD.straight + (i / count) * WARD.straight * 2,
    );
    const first = placeOf(middle[0]!);
    const beyond = [0, 0.36, 0.7].map((share) => share * first);
    this.straps = [...beyond, ...middle.map(placeOf), ...beyond.reverse().map((t) => 1 - t)];
    const swellMeters = 0.16;
    this.wall = new Skin({
      taut,
      straps: this.straps,
      seams: [0, LIT_FROM],
      swellMeters,
      against: SOLIDS,
    });
    this.lit = new Skin({ taut, straps: this.straps, seams: [LIT_FROM, FRONT], swellMeters });
  }

  addTo(parts: PartBin, footing: Footing): void {
    const outside = new TrimmingBin(parts, SOLIDS);
    this.wall.addTo(outside);
    const over = { taut, straps: this.straps, swellMeters: 0.16 };
    const dyed = (t: number, s: number): Color => this.roofCloth(t, s);
    new Skin({ ...over, seams: [FRONT, 0.5], dyed }).addTo(parts);
    new Skin({ ...over, seams: [0.5, BACK], detail: 0.62, dyed }).addTo(parts);
    // The rear rail takes the pull of the roof, so the wall below it hangs between fewer straps.
    const rear = this.rearStraps();
    new Skin({
      ...over,
      straps: rear,
      seams: [BACK, 0.935, 1],
      swellMeters: 0.2,
      detail: 0.6,
      dyed: (t, s) => this.rearCloth(t, s),
    }).addTo(parts);
    this.straps.slice(1, -1).forEach((t, i) => {
      const end = rear.includes(t) ? 0.994 : BACK + 0.012;
      const path = this.wall.strapPath(t, 0.006, end, end > 0.9 ? 40 : 32);
      tape(outside, path);
      tape(outside, path.slice(0, 6), { width: 0.074, thread: true });
      // A lever of ochre pulls it tight, at the height of a hand.
      const { point, normal } = taut(t, 0.05);
      const turn = Math.atan2(normal.x, normal.z);
      const lift = 0.03 + 0.006 * Math.sin(i * 3);
      const at = point.clone().addScaledVector(normal, lift);
      outside.add(
        'fittings',
        softBox([0.115, 0.11, 0.03], at.toArray(), 0.004, [0, turn, 0]),
        PALETTE.steel,
      );
      at.addScaledVector(normal, 0.022);
      outside.add(
        'hard',
        softBox([0.08, 0.075, 0.035], at.toArray(), 0.004, [0, turn, 0]),
        PALETTE.accent,
      );
    });
    // The seam below the lit cloth.
    tape(
      parts,
      Array.from({ length: 121 }, (_, i) =>
        this.wall.at(lerp(0.02, 0.98, i / 120), LIT_FROM, 0.004),
      ),
      { width: 0.05, color: shade(PALETTE.webbing, 0.92) },
    );
    for (const { x, width } of BAYS) {
      const third = width / 6;
      windowBay(parts, {
        center: [x, BAY.y],
        size: [width, BAY.height],
        front: BAY.front,
        back: BAY.back,
        radius: BAY.radius,
        bars: [-third, third],
        room: 'room',
      });
      seat(parts, {
        center: [x, BAY.y],
        size: [width, BAY.height],
        radius: BAY.radius,
        spotAt: frontAt,
        inside: new Vector3(x, 1.7, 0),
      });
    }
    seat(parts, {
      center: [DOOR.x, (DOOR.bottom + DOOR.top) / 2],
      size: [DOOR.width, DOOR.top - DOOR.bottom],
      radius: 0.34,
      toGround: true,
      spotAt: frontAt,
      inside: new Vector3(DOOR.x, 1.5, 0),
    });
    this.addRails(parts, footing);
  }

  /** At the ends every strap goes down to the ground, and between them every third. */
  private rearStraps(): number[] {
    const last = this.straps.length - 1;
    return this.straps.filter((_, i) => i < 4 || i > last - 4 || i % 3 === 0);
  }

  /** On the weather side hangs a second, heavier cloth from the rail. The ends are bare skin. */
  private rearCloth(t: number, s: number): Color {
    const isCoat = t >= this.straps[3]! - 1e-6 && t <= this.straps[this.straps.length - 4]! + 1e-6;
    if (!isCoat) return s > 0.935 ? SKIRT : PALETTE.canvas;
    return s > 0.935 ? blend(COAT, PALETTE.canvasSoil, 0.45) : COAT;
  }

  /** Grit lies where the wind lets go of it, behind the ridge. One bay had to be renewed. */
  private roofCloth(t: number, s: number): Color {
    const bay = this.straps.findIndex((strap) => strap > t);
    const cloth = bay === 9 && s > 0.5 ? RENEWED : PALETTE.canvas;
    const dust = smoothstep(0.47, 0.56, s) * (1 - 0.6 * smoothstep(0.6, 0.72, s));
    return blend(cloth, PALETTE.canvasSoil, 0.42 * dust);
  }

  /** The front rail ends in the lamp, and the rear one in a handle at each side. */
  private addRails(parts: PartBin, footing: Footing): void {
    const y = RAIL.y + 0.13;
    const front = new CatmullRomCurve3(
      [
        new Vector3(RIGHT_END, y, RAIL.z),
        new Vector3(6, y, RAIL.z),
        new Vector3(1, y, RAIL.z),
        new Vector3(-2.4, y, RAIL.z),
        new Vector3(-4.2, y + 0.16, RAIL.z + 0.16),
        new Vector3(-5.5, y + 0.85, RAIL.z + 0.95),
        new Vector3(BEACON.x + 0.06, y + 1.55, BEACON.z - 0.9),
        new Vector3(BEACON.x, y + 1.62, BEACON.z + 0.12),
      ],
      false,
      'centripetal',
    ).getSpacedPoints(64);
    parts.add('hard', rope(front, RAIL_RADIUS, 12), PALETTE.fitting);
    parts.add(
      'hard',
      rod(new Vector3(LEFT_END, y, -RAIL.z), new Vector3(RIGHT_END, y, -RAIL.z), RAIL_RADIUS, 12),
      PALETTE.fitting,
    );
    // Handles, wrapped where hands would lift.
    for (const [x, z, way] of [
      [RIGHT_END, RAIL.z, -1],
      [RIGHT_END, -RAIL.z, -1],
      [LEFT_END, -RAIL.z, 1],
    ] as const) {
      parts.add(
        'hard',
        rod(
          new Vector3(x + way * 0.06, y, z),
          new Vector3(x + way * 0.62, y, z),
          RAIL_RADIUS + 0.028,
          12,
        ),
        PALETTE.accent,
      );
      const top = new Vector3(x + way * 0.8, y, z);
      const foot = new Vector3(x - way * 0.35, 0, z * 1.08);
      plainStay(parts, top, plainAnchor(parts, footing, foot), 0.022);
    }
    // Shoes that sit on the rail wherever a strap crosses it.
    for (const t of this.straps)
      for (const [s, z] of [
        [FRONT, RAIL.z],
        [BACK, -RAIL.z],
      ] as const) {
        const { point } = taut(t, s);
        if (sizeAt(point.x) < 0.995 || (z > 0 && point.x < -3)) continue;
        parts.add(
          'hard',
          softBox([0.13, 0.26, 0.29], [point.x, y - 0.03, z], 0.02, [0, 0, 0], 1),
          PALETTE.shellDark,
        );
      }
    // A brace on the roof of the crate carries the arm of the lamp.
    const knee = front[47]!;
    parts.add(
      'hard',
      rod(new Vector3(knee.x + 0.1, DOOR.top - 0.05, knee.z - 0.2), knee, 0.05, 9),
      PALETTE.fitting,
    );
    parts.add(
      'hard',
      softBox([0.34, 0.06, 0.3], [knee.x + 0.1, DOOR.top + 0.02, knee.z - 0.2], 0.012),
      PALETTE.shellDark,
    );
  }

  /** One long row of light below the front rail. */
  createSkylight(surfaces: SurfaceKit, light: number): Mesh {
    const { straps } = this;
    const perBay = 8;
    const bays = straps.length - 1;
    const rows = Array.from({ length: 6 }, (_, r) =>
      Array.from({ length: bays * perBay + 1 }, (_, c) => {
        const bay = Math.min(bays - 1, Math.floor(c / perBay));
        const t = lerp(straps[bay]!, straps[bay + 1]!, c / perBay - bay);
        return this.lit.at(t, lerp(LIT_FROM, FRONT, r / 5)).point;
      }),
    );
    return createLitCloth(surfaces, rows, {
      name: 'skylight',
      color: PALETTE.canvas,
      strength: 2.2 * light,
      flip: false,
      texels: [bays * 14, 24],
      glowAt: (u, v) => {
        const at = u * bays;
        const aside = Math.abs((at % 1) * 2 - 1);
        // No light where the ends of the house are too low for lamps.
        const ends = smoothstep(2.4, 4.4, at) * smoothstep(2.4, 4.4, bays - at);
        const glow =
          ends *
          smoothstep(0.02 + 0.5 * aside ** 2.4, 0.75 + 0.2 * aside, v) *
          (1 - 0.8 * smoothstep(0.84, 0.98, aside));
        return deep.clone().lerp(warm, glow).multiplyScalar(glow);
      },
    });
  }
}
