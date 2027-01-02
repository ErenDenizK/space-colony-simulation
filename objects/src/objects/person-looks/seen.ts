import { Color, Vector3 } from 'three';
import { capsule, ellipsoid, type Field } from '../person/sculpt';
import { figureOf, type Sculpt } from './figure';
import { addForm, carriedBy, folded, spanOf } from './forms';

const WHITE = new Color(1, 1, 1);
const BONES = [
  ...(['pelvis', 'chest', 'armL', 'armR', 'foreL', 'foreR'] as const),
  ...(['thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'handL', 'handR'] as const),
];

function sculpt({ bin, rest }: Sculpt): void {
  const limbs = BONES.map((bone): Field => {
    const [a, b] = spanOf(rest, bone);
    const r = bone === 'pelvis' || bone === 'chest' ? 0.13 : bone.startsWith('th') ? 0.08 : 0.055;
    return capsule([a.x, a.y, a.z], [b.x, b.y, b.z], r);
  });
  const body: Field = (x, y, z) => Math.min(...limbs.map((limb) => limb(x, y, z)));
  addForm(bin, 'cloth', body, [new Vector3(-0.5, 0, -0.5), new Vector3(0.5, 1.5, 0.5)], {
    ...{ cell: 0.02, triangles: 3000, paint: folded(body, WHITE) },
    carried: carriedBy(rest, BONES),
  });
  const [neck] = spanOf(rest, 'head');
  const head = ellipsoid([neck.x, neck.y + 0.16, neck.z], [0.13, 0.15, 0.14]);
  addForm(bin, 'skin', head, [neck.clone().addScalar(-0.2), neck.clone().addScalar(0.4)], {
    ...{ cell: 0.02, triangles: 400, paint: WHITE, carried: 'head' },
  });
}

export const definition = figureOf('person-seen', 'Person behind clear glass', sculpt);
