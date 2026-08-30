import { describe, expect, it } from 'vitest';
import { ACTIONS, ROTATIONS } from '@/src/data/rotations';
import { DEFAULT_BUILD } from '@/src/data/team';
import { normalizeSavedState, SAVE_SCHEMA_VERSION } from './persistence';

describe('浏览器存档迁移', () => {
  it('当前版本会移除已删除动作，并始终采用当前效果规则', () => {
    const stale = structuredClone(ROTATIONS);
    stale[0].actions.splice(1, 0, { id: 'removed-action', actionKey: 'suisui_rain_a4_enhanced', startFrame: 12 });
    stale[0].effectRules = [];
    const saved = normalizeSavedState({
      schemaVersion: SAVE_SCHEMA_VERSION,
      build: DEFAULT_BUILD,
      rotations: stale,
      selectedRotationId: 'stable-3-iai',
      selectedPhase: 'stable',
    })!;

    expect(saved.rotations[0].actions.every((item) => ACTIONS[item.actionKey])).toBe(true);
    expect(saved.rotations[0].actions.some((item) => item.id === 'removed-action')).toBe(false);
    expect(saved.rotations[0].effectRules).toEqual(ROTATIONS[0].effectRules);
  });

  it('旧v2存档保留配装，但把轴迁回当前数据版本', () => {
    const saved = normalizeSavedState({
      schemaVersion: 2,
      build: DEFAULT_BUILD,
      rotations: [{ id: 'stable-3-iai', actions: [{ id: 'bad', actionKey: 'removed', startFrame: 0 }] }],
      selectedRotationId: 'stable-3-iai',
    })!;

    expect(saved.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(saved.build).toEqual(DEFAULT_BUILD);
    expect(saved.rotations).toEqual(ROTATIONS);
  });

  it('旧目标配置会补入4C谐破档位和Weakness参数', () => {
    const oldBuild = structuredClone(DEFAULT_BUILD) as unknown as Record<string, unknown>;
    oldBuild.target = { level: 100, defense: 1592, resistance: 0.2 };
    const saved = normalizeSavedState({
      schemaVersion: SAVE_SCHEMA_VERSION,
      build: oldBuild,
      rotations: ROTATIONS,
      selectedRotationId: 'stable-3-iai',
      selectedPhase: 'stable',
    })!;
    expect(saved.build.target.cost).toBe(4);
    expect(saved.build.target.weaknessValue).toBe(10000);
  });

  it('只把旧版内置配装迁到截图标准，用户自定义配装保持不变', () => {
    const legacyDefault = structuredClone(DEFAULT_BUILD);
    for (const actorId of ['hiyuki', 'lucilla'] as const) {
      const damageId = actorId === 'hiyuki' ? 'resonance_liberation_damage_bonus' : 'normal_attack_damage_bonus';
      for (const [index, echo] of legacyDefault.actors[actorId].echoes.entries()) {
        echo.substats = [
          { id: 'critical_rate', value: 8.1 },
          { id: 'critical_damage', value: 16.2 },
          ...(index < 2 ? [{ id: 'attack_bonus' as const, value: 9.4 }] : []),
          ...(index >= 2 && index < 4 ? [{ id: damageId as typeof damageId, value: 9.4 }] : []),
          ...(index < 3 ? [{ id: 'resonance_efficiency' as const, value: 10 }] : []),
        ];
      }
    }
    const migrated = normalizeSavedState({
      schemaVersion: SAVE_SCHEMA_VERSION,
      build: legacyDefault,
      rotations: ROTATIONS,
      selectedRotationId: 'stable-3-iai',
      selectedPhase: 'stable',
    })!;
    expect(migrated.build).toEqual(DEFAULT_BUILD);

    const custom = structuredClone(legacyDefault);
    custom.actors.hiyuki.echoes[0].substats[0].value = 8.7;
    const preserved = normalizeSavedState({
      schemaVersion: SAVE_SCHEMA_VERSION,
      build: custom,
      rotations: ROTATIONS,
      selectedRotationId: 'stable-3-iai',
      selectedPhase: 'stable',
    })!;
    expect(preserved.build).toEqual(custom);
  });

  it('旧存档中的四居进阶轴会被删除并回退到轮切轴', () => {
    const removedPreset = { ...structuredClone(ROTATIONS[0]), id: 'advanced-4-iai', name: '四居合进阶轴' };
    const saved = normalizeSavedState({
      schemaVersion: SAVE_SCHEMA_VERSION,
      build: DEFAULT_BUILD,
      rotations: [...ROTATIONS, removedPreset],
      selectedRotationId: 'advanced-4-iai',
      selectedPhase: 'stable',
    })!;
    expect(saved.rotations).toHaveLength(1);
    expect(saved.rotations[0].name).toBe('轮切轴');
    expect(saved.selectedRotationId).toBe('stable-3-iai');
  });
});
