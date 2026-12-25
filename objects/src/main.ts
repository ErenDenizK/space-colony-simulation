import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Vector3 } from 'three';
import type { CameraShot, ObjectDefinition } from './contract';
import { loadDefinition, OBJECT_IDS } from './registry';
import { allShots, applyShot } from './stage/cameras';
import { findSetting, SETTING_IDS, SETTINGS } from './stage/settings';
import { type ObjectCost, Stage } from './stage/stage';

/**
 * URL: ?object=<id>&setting=day|night|starless|ice|clouds&view=far|near|close&still=1&time=4&p.length=9
 * `still` draws one frame, hides the controls, and reports through `window.stageReport`.
 */
declare global {
  interface Window {
    stageReport?: { cost: ObjectCost; frameMilliseconds: number; error?: string };
  }
}

const query = new URLSearchParams(window.location.search);
const still = query.get('still') === '1';

function readParameters(): Record<string, number> {
  const values: Record<string, number> = {};
  for (const [key, value] of query) if (key.startsWith('p.')) values[key.slice(2)] = Number(value);
  return values;
}

function addSelect(label: string, key: string, options: readonly string[], current: string): void {
  const select = document.createElement('select');
  select.setAttribute('aria-label', label);
  for (const option of options) select.add(new Option(option, option, false, option === current));
  select.addEventListener('change', () => {
    query.set(key, select.value);
    window.location.search = query.toString();
  });
  document.querySelector('#controls')?.append(select);
}

function raise(shot: CameraShot, y: number): CameraShot {
  const [px, py, pz] = shot.position;
  const [tx, ty, tz] = shot.target;
  return { ...shot, position: [px, py + y, pz], target: [tx, ty + y, tz] };
}

async function start(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#view');
  if (!canvas) throw new Error('The page has no canvas');
  const objectId = query.get('object') ?? OBJECT_IDS[0] ?? '';
  const settingId = query.get('setting') ?? 'day';
  const definition: ObjectDefinition = await loadDefinition(objectId);
  const shots = allShots(definition);
  const viewId = query.get('view') ?? 'near';
  const shot = shots[viewId];
  if (!shot) throw new Error(`Unknown view "${viewId}". Known: ${Object.keys(shots).join(', ')}`);

  const setting = findSetting(settingId);
  const stage = new Stage({
    canvas,
    setting,
    samples: 4,
    shadowMapSize: Number(query.get('shadow') ?? 4096),
  });
  const resize = () => {
    const ratio = still ? Number(query.get('ratio') ?? 1) : Math.min(window.devicePixelRatio, 2);
    stage.setSize(window.innerWidth, window.innerHeight, ratio);
  };
  resize();
  stage.focusShadow(
    new Vector3(0, definition.floatsAtMeters ?? 0, 0),
    Math.max(definition.radiusMeters * 1.8, definition.heightMeters * 2, 9),
  );
  const y = setting.land === 'cloud' ? 0 : (definition.floatsAtMeters ?? 0);
  if (setting.land === 'cloud' && !definition.floatsAtMeters)
    stage.addPlainDeck(definition.radiusMeters);
  await stage.place(definition, readParameters(), { y, seed: Number(query.get('seed') ?? 1) });
  const target = applyShot(stage.camera, raise(shot, y));

  if (still) {
    document.querySelector('#controls')?.setAttribute('hidden', '');
    const began = performance.now();
    stage.render(Number(query.get('time') ?? 4));
    stage.renderer.getContext().finish();
    window.stageReport = { cost: stage.measure(), frameMilliseconds: performance.now() - began };
    return;
  }

  addSelect('Object', 'object', OBJECT_IDS, objectId);
  addSelect('Setting', 'setting', SETTING_IDS, settingId in SETTINGS ? settingId : 'day');
  addSelect('View', 'view', Object.keys(shots), viewId);
  const controls = new OrbitControls(stage.camera, canvas);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.maxPolarAngle = 1.55;
  controls.minDistance = 0.4;
  controls.maxDistance = 400;
  window.addEventListener('resize', resize);
  stage.renderer.setAnimationLoop((milliseconds) => {
    controls.update();
    stage.render(milliseconds / 1000);
  });
}

start().catch((error: unknown) => {
  console.error(error);
  window.stageReport = {
    cost: { triangles: 0, meshes: 0, materials: 0, geometryBytes: 0 },
    frameMilliseconds: 0,
    error: error instanceof Error ? (error.stack ?? error.message) : String(error),
  };
});
