import { Color, type Mesh, Vector3 } from 'three';
import { createLitCloth } from '../house/glow';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, type PartBin, profileRing, rope, smoothstep, softBox } from '../../kit/shapes';
import { clampRing, type Spot } from '../../kit/soft-parts';
import type { SurfaceKit } from '../../kit/surfaces';
import { Skin, tape } from '../../kit/hall/skin';
import { TrimmingBin } from '../../kit/hall/trim';
import {
  COLLAR_METERS,
  DOOR,
  EAVE,
  EAVE_METERS,
  frontAt,
  heightAt,
  LANTERN,
  LIT_FROM,
  pointAt,
  rightAt,
  SHOW,
  SOLIDS,
  taut,
} from './form';

const warm = new Color(1, 0.8, 0.5);
const deep = new Color(0.9, 0.36, 0.1);

const PIECES = [
  blend(PALETTE.shell, PALETTE.ballast, 0.6),
  blend(PALETTE.accent, PALETTE.ballast, 0.55),
] as const;

export class Tent {
  readonly straps: readonly number[];
  readonly skin: Skin;

  constructor(readonly count: number) {
    this.straps = Array.from({ length: count + 1 }, (_, i) => i / count);
    this.skin = new Skin({
      taut,
      straps: this.straps,
      seams: [0, EAVE, 0.6, LIT_FROM],
      swellMeters: 0.17,
      against: SOLIDS,
    });
  }

  addTo(parts: PartBin, wear: number): void {
    const outside = new TrimmingBin(parts, SOLIDS);
    // Few people walk around to the back, so its cushions have fewer folds.
    const half = Math.round(this.count / 2);
    const { options } = this.skin;
    new Skin({ ...options, straps: this.straps.slice(0, half + 1) }).addTo(outside);
    new Skin({
      ...options,
      straps: this.straps.slice(half),
      detail: 0.62,
      dyed: (t, s) => this.rearCloth(t, s),
    }).addTo(outside);
    this.straps.slice(0, -1).forEach((t, i) => {
      const path = this.skin.strapPath(t, 0.012, 0.995, 22);
      const isNear = t > 0.1 && t < 0.46;
      const low = path.filter(({ point }) => point.y < 1.8);
      tape(outside, path);
      if (isNear) tape(outside, low, { width: 0.074, thread: true });
      this.addBuckle(outside, t, 0.62 + 0.05 * Math.sin(i * 2.7));
    });
    // The hoop at the eave takes the pull of the roof, so the wall below it can hang.
    const around = Array.from({ length: 217 }, (_, i): Spot => {
      const { point, normal } = this.skin.at(i / 216, EAVE);
      return { point: point.clone().addScaledVector(normal, 0.004), normal };
    });
    tape(outside, around, { width: 0.09, color: shade(PALETTE.webbing, 0.9) });
    outside.add(
      'hard',
      rope(
        Array.from({ length: 160 }, (_, i) => {
          const point = pointAt(i / 160, 0);
          return point.setY(0.07);
        }),
        0.055,
        8,
        true,
      ),
      PALETTE.shellDark,
    );
    this.addClamps(parts);
    this.addCollar(parts);
    if (wear > 0.2) this.addPatch(outside, 0.4, 0.17);
  }

  /** Two bays of the wall are children's work, and grit lies on the roof where it is nearly flat. */
  private rearCloth(t: number, s: number): Color {
    const bay = this.straps.findIndex((strap) => strap > t + 1e-6) - 1;
    const dust = 0.34 * smoothstep(EAVE, EAVE + 0.06, s) * smoothstep(0.62, 0.46, s);
    const middle = Math.round(this.count * 0.66);
    const isPieced = s <= EAVE && (bay === middle || bay === middle + 1);
    const cloth = isPieced ? PIECES[bay - middle]! : PALETTE.canvas;
    return blend(cloth, PALETTE.canvasSoil, dust);
  }

  /** A steel plate and the ochre lever that bites the strap, at the height of a hand. */
  private addBuckle(parts: PartBin, t: number, height: number): void {
    const s = (height / EAVE_METERS) * EAVE;
    const { point, normal } = taut(t, s);
    const turn = Math.atan2(normal.x, normal.z);
    const at = (out: number): [number, number, number] => [
      point.x + Math.sin(turn) * out,
      point.y,
      point.z + Math.cos(turn) * out,
    ];
    parts.add(
      'fittings',
      softBox([0.115, 0.11, 0.03], at(0.03), 0.004, [0, turn, 0]),
      PALETTE.steel,
    );
    parts.add(
      'hard',
      softBox([0.08, 0.075, 0.035], at(0.055), 0.004, [0, turn, 0]),
      PALETTE.accent,
    );
  }

  /** One sewn repair: a square of older cloth on the wall. */
  private addPatch(parts: PartBin, t: number, s: number): void {
    const [columns, rows] = [5, 5];
    const [wide, high] = [0.3 / 41, 0.03];
    const at = (u: number, v: number, lift: number): Spot =>
      this.skin.at(t + (u - 0.5) * wide, s + (v - 0.5) * high, lift);
    for (let r = 0; r < rows; r += 1)
      tape(
        parts,
        Array.from({ length: columns }, (_, c) => at(c / (columns - 1), (r + 0.5) / rows, 0.003)),
        { width: 0.056, color: shade(PALETTE.ballast, 0.82) },
      );
  }

  /** Where the skin ends at a crate, one bolted bar grips its hem. */
  private addClamps(parts: PartBin): void {
    const gap = 0.055;
    const onSkin = (point: Vector3, normal: Vector3): Vector3 =>
      point.addScaledVector(normal, 0.075);
    const show: { point: Vector3; toHard: Vector3 }[] = [];
    const put = (x: number, outlineY: number, wayIn: Vector3): void => {
      let [y, inward] = [outlineY, wayIn];
      let { t, s } = frontAt(x, Math.max(0.01, y));
      if (pointAt(t, s).z < SHOW.back - 0.02) {
        // The roof is lower than the crate here, so the skin ends at the back of the crate.
        y = heightAt(x, SHOW.back);
        ({ t, s } = frontAt(x, y));
        inward = new Vector3(0, 0, 1);
        const last = show[show.length - 1];
        if (last && Math.hypot(last.point.x - x, last.point.y - y) < 0.09) return;
      }
      const { point, normal } = taut(t, s);
      const toHard = inward.clone().addScaledVector(normal, -inward.dot(normal)).normalize();
      show.push({ point: onSkin(point.setY(y), normal), toHard });
    };
    const [halfWide, r] = [SHOW.width / 2 + gap, SHOW.radius + gap];
    const top = SHOW.top + gap;
    for (const side of [-1, 1]) {
      const half: [number, number, Vector3][] = [];
      for (let i = 0; i <= 14; i += 1)
        half.push([halfWide, lerp(-0.08, top - r, i / 14), new Vector3(-1, 0, 0)]);
      for (let i = 1; i <= 8; i += 1) {
        const a = (i / 8) * (Math.PI / 2);
        half.push([
          halfWide - r + Math.cos(a) * r,
          top - r + Math.sin(a) * r,
          new Vector3(-Math.cos(a), -Math.sin(a), 0),
        ]);
      }
      for (let i = 1; i <= 12; i += 1)
        half.push([lerp(halfWide - r, 0, i / 12), top, new Vector3(0, -1, 0)]);
      const run = side < 0 ? half : half.slice(0, -1).reverse();
      for (const [x, y, inward] of run)
        put(SHOW.x + side * x, y, inward.clone().setX(inward.x * side));
    }
    const ring = (path: { point: Vector3; toHard: Vector3 }[], inside: Vector3): void =>
      clampRing(
        parts,
        path.map(({ point }) => point),
        {
          toHard: (index) => path[index]!.toHard,
          inside,
          barWidthMeters: 0.075,
          barHeightMeters: 0.05,
          barDepthMeters: 0.1,
          stitched: false,
          boltSpacingMeters: 1.25,
          boltsAboveMeters: 0.5,
        },
      );
    ring(show, new Vector3(SHOW.x, 1.5, 0));

    // The crate of the door stands in the corner: up its side, over its roof, and down its back.
    const door: typeof show = [];
    const left = DOOR.x - DOOR.width / 2 - gap;
    const roof = DOOR.top + gap;
    const back = DOOR.front - DOOR.depth - gap;
    const add = ({ point, normal }: Spot, y: number, inward: Vector3): void => {
      const toHard = inward.clone().addScaledVector(normal, -inward.dot(normal)).normalize();
      door.push({ point: onSkin(point.setY(y), normal), toHard });
    };
    const inFront = (x: number, y: number, inward: Vector3): void => {
      const { t, s } = frontAt(x, Math.max(0.01, y));
      add(taut(t, s), y, inward);
    };
    for (let i = 0; i <= 12; i += 1)
      inFront(left, lerp(-0.08, roof - 0.34, i / 12), new Vector3(1, 0, 0));
    for (let i = 1; i <= 6; i += 1) {
      const a = (i / 6) * (Math.PI / 2);
      inFront(
        left + 0.34 * (1 - Math.cos(a)),
        roof - 0.34 + 0.34 * Math.sin(a),
        new Vector3(Math.cos(a), -Math.sin(a), 0),
      );
    }
    const edge = rightAt(back, roof);
    const end = taut(edge.t, edge.s).point.x;
    for (let i = 1; i < 8; i += 1)
      inFront(lerp(left + 0.34, end, i / 8), roof, new Vector3(0, -1, 0));
    for (let i = 0; i <= 12; i += 1) {
      const y = lerp(roof, -0.08, i / 12);
      const { t, s } = rightAt(back, Math.max(0.01, y));
      add(taut(t, s), y, new Vector3(0, 0, 1));
    }
    ring(door, new Vector3(4, 1.5, 0));
  }

  /** The dark ring that the lantern stands in and all straps are tied to. */
  private addCollar(parts: PartBin): void {
    const width = (LANTERN.half + 0.12) * 2;
    parts.add(
      'hard',
      profileRing(
        { width, height: width, radius: 0.42, cornerSteps: 8 },
        [
          [-0.2, -0.12],
          [0.05, -0.1],
          [0.075, -0.07],
          [0.075, 0.05],
          [0.05, 0.08],
          [-0.16, 0.1],
        ],
        (x, y, z) => new Vector3(LANTERN.x + x, COLLAR_METERS + z, LANTERN.z + y),
        { orient: true },
      ),
      PALETTE.fitting,
    );
    for (const t of this.straps.slice(0, -1)) {
      const { point, normal } = taut(t, 0.985);
      const turn = Math.atan2(normal.x, normal.z);
      parts.add(
        'fittings',
        softBox(
          [0.09, 0.09, 0.05],
          [point.x + normal.x * 0.05, point.y - 0.02, point.z + normal.z * 0.05],
          0.004,
          [0, turn, 0],
        ),
        PALETTE.steel,
      );
    }
  }

  /** The upper end of the skin. Light from the lantern passes through it in one row of scallops. */
  createSkylight(surfaces: SurfaceKit, light: number): Mesh {
    const top = new Skin({ taut, straps: this.straps, seams: [LIT_FROM, 1], swellMeters: 0.17 });
    const perBay = 6;
    const rows = Array.from({ length: 8 }, (_, r) =>
      Array.from(
        { length: this.count * perBay + 1 },
        (_, c) => top.at(c / (this.count * perBay), lerp(LIT_FROM, 1, r / 7)).point,
      ),
    );
    return createLitCloth(surfaces, rows, {
      name: 'skylight',
      color: PALETTE.canvas,
      strength: 2.6 * light,
      flip: true,
      texels: [this.count * 12, 48],
      glowAt: (u, v) => {
        const bay = (u * this.count) % 1;
        const aside = Math.abs(bay * 2 - 1);
        const edge = 0.1 + 0.62 * aside ** 2.2;
        const glow = smoothstep(edge, edge + 0.42, v) * (1 - 0.75 * smoothstep(0.8, 0.98, aside));
        return deep
          .clone()
          .lerp(warm, glow)
          .multiplyScalar(glow * (0.55 + 0.45 * v));
      },
    });
  }
}

/** Cloth of the lining: a little warmer and darker than the skin outside. */
export const LINING = blend(PALETTE.lining, PALETTE.linen, 0.25);
