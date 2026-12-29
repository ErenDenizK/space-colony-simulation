import { describe, expect, it } from 'vitest';
import { loadDefinition, OBJECT_IDS } from '../src/registry';
import { SETTLEMENTS } from '../src/settlements';
import { findSetting, SETTING_IDS, SETTINGS } from '../src/stage/settings';
import { sunDirectionOf } from '../src/stage/sky';

describe('settings', () => {
  it.each(SETTING_IDS)('%s has a sun above the horizon and usable light', (id) => {
    const setting = findSetting(id);
    expect(sunDirectionOf(setting).length()).toBeCloseTo(1);
    expect(sunDirectionOf(setting).y).toBeGreaterThan(0);
    expect(setting.exposure).toBeGreaterThan(0);
    expect(setting.nightness).toBeGreaterThanOrEqual(0);
    expect(setting.nightness).toBeLessThanOrEqual(1);
  });

  it('rejects an unknown setting by name', () => {
    expect(() => findSetting('nowhere')).toThrow(/nowhere/);
  });
});

describe.each(Object.entries(SETTLEMENTS))('settlement %s', (_id, settlement) => {
  it('uses a known setting, known objects, and known parameters', async () => {
    expect(Object.keys(SETTINGS)).toContain(settlement.setting);
    for (const { object, values = {} } of settlement.placements) {
      expect(OBJECT_IDS).toContain(object);
      const { parameters = {} } = await loadDefinition(object);
      for (const [key, value] of Object.entries(values)) {
        expect(parameters[key], `${object}.${key}`).toBeDefined();
        expect(value).toBeGreaterThanOrEqual(parameters[key]!.min);
        expect(value).toBeLessThanOrEqual(parameters[key]!.max);
      }
    }
  });

  it('has at least one view', () => {
    expect(Object.keys(settlement.shots).length).toBeGreaterThan(0);
  });
});
