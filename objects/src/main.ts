import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Vector3 } from 'three';
import type { CameraShot, ObjectDefinition } from './contract';
import { makingOf } from './kit/making';
import { RAFT } from './kit/sea';
import { planFor } from './making';
import { loadDefinition, OBJECT_IDS } from './registry';
import { findSettlement, SETTLEMENT_IDS } from './settlements';
import { allShots, applyShot, roundShots } from './stage/cameras';
import { showMaking } from './stage/making-view';
import { findSetting, type Setting, SETTING_IDS } from './stage/settings';
import { type ObjectCost, Stage } from './stage/stage';

/**
 * URL: ?object=<id>&setting=day|night|starless|ice|clouds|sea|sea-night&view=far|near|close&still=1&time=4&p.length=9
 * `sun=30` moves the star around, for example behind the eye.
 * `&work=0.4` shows an object while it is being built, from 0 (bare ground) to 1 (finished).
 * or ?settlement=soil&view=wide for many objects together.
 * or ?object=<id>&round=1 for one sheet with views from everywhere, see `roundShots`.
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
  for (const option of options)
    select.add(new Option(option || label, option, false, option === current));
  select.addEventListener('change', () => {
    // Another scene has other views, and a settlement brings its own light.
    if (key === 'settlement' || key === 'object') query.delete('view');
    if (key === 'settlement') query.delete('setting');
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

/** What the page shows: one object on the stage, or a settlement made of many. */
interface Scene {
  settingId: string;
  radiusMeters: number;
  centerMeters: number;
  shots: Record<string, CameraShot>;
  firstShot: string;
  build: (stage: Stage) => Promise<void>;
}

/** Height of an object's origin above the water. */
const heightAtSea = ({ atSea }: ObjectDefinition): number =>
  atSea?.origin === 'deck' || atSea?.origin === 'edge' ? RAFT.deck : 0;

/** The light of a setting, from another side if the page asks for `sun=<degrees from +z toward +x>`. */
function settingOf(id: string): Setting {
  const setting = findSetting(id);
  const azimuthDegrees = Number(query.get('sun') ?? setting.sun.azimuthDegrees);
  return { ...setting, sun: { ...setting.sun, azimuthDegrees } };
}

async function objectScene(id: string, settingId: string): Promise<Scene> {
  const definition = await loadDefinition(id);
  const isCloud = findSetting(settingId).land === 'cloud';
  const isSea = findSetting(settingId).land === 'sea';
  const y = isCloud ? 0 : isSea ? heightAtSea(definition) : (definition.floatsAtMeters ?? 0);
  const shots = Object.entries(allShots(definition)).map(([key, shot]) => [key, raise(shot, y)]);
  return {
    settingId,
    radiusMeters: Math.max(definition.radiusMeters * 1.8, definition.heightMeters * 2, 9),
    centerMeters: y,
    shots: Object.fromEntries(shots) as Record<string, CameraShot>,
    firstShot: 'near',
    build: async (stage) => {
      if (isCloud && !definition.floatsAtMeters) stage.addPlainDeck(definition.radiusMeters);
      if (isSea && definition.atSea) stage.addRaft(definition.atSea, readParameters());
      const seed = Number(query.get('seed') ?? 1);
      const built = await stage.place(definition, readParameters(), { y, seed });
      const work = query.get('work');
      if (work !== null) showMaking(built.root, makingOf(built, planFor(id, built)))(Number(work));
    },
  };
}

function settlementScene(id: string): Scene {
  const settlement = findSettlement(id);
  return {
    settingId: query.get('setting') ?? settlement.setting,
    radiusMeters: settlement.radiusMeters,
    centerMeters: 0,
    shots: settlement.shots,
    firstShot: Object.keys(settlement.shots)[0] ?? '',
    build: async (stage) => {
      const definitions = await Promise.all(
        settlement.placements.map(({ object }) => loadDefinition(object)),
      );
      for (const [index, placement] of settlement.placements.entries()) {
        const { x, z, y = 0, turnDegrees = 0, seed = index + 1, values } = placement;
        const turnRadians = (turnDegrees * Math.PI) / 180;
        await stage.place(definitions[index]!, values, { x, y, z, turnRadians, seed });
      }
    },
  };
}

const ROUND = { columns: 8, width: 360, height: 240 };

/** Draws all views of the walk around an object onto one sheet, from one built scene. */
function drawRound(stage: Stage, canvas: HTMLCanvasElement, shots: CameraShot[]): void {
  const { columns, width, height } = ROUND;
  const sheet = document.createElement('canvas');
  sheet.width = columns * width;
  sheet.height = Math.ceil(shots.length / columns) * height;
  const paper = sheet.getContext('2d');
  stage.setSize(width, height, 1);
  shots.forEach((shot, index) => {
    applyShot(stage.camera, shot);
    stage.render(4);
    // The browser clears the canvas after this task, so the copy has to follow at once.
    const row = Math.floor(index / columns);
    paper?.drawImage(canvas, (index % columns) * width, row * height, width, height);
  });
  sheet.style.cssText = 'position:fixed;inset:0;z-index:9';
  document.body.append(sheet);
}

async function start(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#view');
  if (!canvas) throw new Error('The page has no canvas');
  const settlementId = query.get('settlement');
  const objectId = query.get('object') ?? OBJECT_IDS[0] ?? '';
  const scene = settlementId
    ? settlementScene(settlementId)
    : await objectScene(objectId, query.get('setting') ?? 'day');
  const viewId = query.get('view') ?? scene.firstShot;
  const shot = scene.shots[viewId];
  if (!shot)
    throw new Error(`Unknown view "${viewId}". Known: ${Object.keys(scene.shots).join(', ')}`);

  const stage = new Stage({
    canvas,
    setting: settingOf(scene.settingId),
    samples: 4,
    shadowMapSize: Number(query.get('shadow') ?? 4096),
  });
  const resize = () => {
    const ratio = still ? Number(query.get('ratio') ?? 1) : Math.min(window.devicePixelRatio, 2);
    stage.setSize(window.innerWidth, window.innerHeight, ratio);
  };
  resize();
  stage.focusShadow(new Vector3(0, scene.centerMeters, 0), scene.radiusMeters);
  await scene.build(stage);
  const target = applyShot(stage.camera, shot);
  // In a settlement the nearest lamps to the camera may be behind somebody's back.
  if (settlementId) stage.lampFocus = target;

  if (query.get('round') === '1') {
    const definition = await loadDefinition(objectId);
    const began = performance.now();
    document.querySelector('#controls')?.setAttribute('hidden', '');
    drawRound(stage, canvas, Object.values(roundShots(definition, ROUND.height)));
    window.stageReport = { cost: stage.measure(), frameMilliseconds: performance.now() - began };
    return;
  }
  if (still) {
    document.querySelector('#controls')?.setAttribute('hidden', '');
    const began = performance.now();
    stage.render(Number(query.get('time') ?? 4));
    stage.renderer.getContext().finish();
    window.stageReport = { cost: stage.measure(), frameMilliseconds: performance.now() - began };
    return;
  }

  addSelect('Settlement', 'settlement', ['', ...SETTLEMENT_IDS], settlementId ?? '');
  if (!settlementId) addSelect('Object', 'object', OBJECT_IDS, objectId);
  addSelect('Setting', 'setting', SETTING_IDS, scene.settingId);
  addSelect('View', 'view', Object.keys(scene.shots), viewId);
  const controls = new OrbitControls(stage.camera, canvas);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.maxPolarAngle = scene.centerMeters > 0 || settlementId ? Math.PI : 1.55;
  controls.minDistance = 0.4;
  controls.maxDistance = 400;
  if (settlementId) stage.lampFocus = controls.target;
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
