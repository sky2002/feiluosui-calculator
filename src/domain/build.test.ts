import { describe, expect, it } from 'vitest';
import { ACTOR_IDS, DEFAULT_BUILD } from '../data/team';
import { compatibleWeapons } from '../data/weapons';
import { ROTATIONS } from '../data/rotations';
import { equipWeapon, replaceTeamActor } from './build';
import { buildPanel, simulate } from './calculator';
import { makeSavedState, normalizeSavedState } from './persistence';
import { auditActionResources, emptyResources } from './timeline';
import { createWeaponRuntime } from './weapon-effects';
import type { ActiveEffect } from './types';

describe('角色与武器配置', () => {
  it('更换已在队中的角色交换槽位，保留各角色武器、共鸣链和声骸', () => {
    const build = structuredClone(DEFAULT_BUILD);
    build.actors.hiyuki.chain = 4;
    const swapped = replaceTeamActor(build, 0, 'suisui');
    expect(swapped.team).toEqual(['suisui', 'lucilla', 'hiyuki']);
    expect(swapped.actors).toBe(build.actors);
    expect(build.team).toEqual(['hiyuki', 'lucilla', 'suisui']);
    expect(replaceTeamActor(swapped, 0, 'suisui')).toEqual(swapped);
  });

  it('角色只能选择兼容武器，错误类型在配置入口被拒绝', () => {
    expect(compatibleWeapons('hiyuki')).toEqual(['blazing-frost', 'none']);
    expect(compatibleWeapons('suisui')).toEqual([
      'captured-frames',
      'rosy-dew',
      'none',
    ]);
    expect(() => equipWeapon(DEFAULT_BUILD, 'hiyuki', 'rosy-dew')).toThrow(
      '无法使用',
    );
  });

  it('互换音感仪后武器基础属性与精炼静态属性随佩戴者计算', () => {
    let build = equipWeapon(DEFAULT_BUILD, 'suisui', 'captured-frames');
    build = equipWeapon(build, 'lucilla', 'rosy-dew');
    const sui = buildPanel(build, 'suisui');
    const lucilla = buildPanel(build, 'lucilla');
    expect(sui.baseAttack).toBe(287.5 + 587.5);
    expect(sui.energyRegen).toBeCloseTo(3.0104 - 0.7704);
    expect(sui.critRate).toBeCloseTo(0.05 + 0.243);
    expect(lucilla.energyRegen).toBeCloseTo(
      buildPanel(DEFAULT_BUILD, 'lucilla').energyRegen + 0.7704,
    );
    expect(
      lucilla.breakdown.hpPct.some((item) => item.label.includes('栖霞饮露')),
    ).toBe(true);
    expect(
      sui.breakdown.attackPct.some((item) => item.label.includes('存帧')),
    ).toBe(true);
  });

  it('卸下武器后移除其面板加成、触发被动与协奏回复', () => {
    let build = structuredClone(DEFAULT_BUILD);
    for (const id of ACTOR_IDS) build = equipWeapon(build, id, 'none');
    const result = simulate(build, ROTATIONS[0]);
    expect(result.panels.hiyuki.baseAttack).toBe(462.5);
    expect(
      result.effects.some((effect) => /灼霜|存帧|栖霞饮露/.test(effect.label)),
    ).toBe(false);
    expect(
      result.actionAudits
        .flatMap((audit) => audit.changes)
        .some((change) => change.label.includes('栖霞饮露')),
    ).toBe(false);
    expect(Number.isFinite(result.totalExpected)).toBe(true);
  });

  it('存帧被动跟随穗穗，栖霞饮露不再由未装备它的角色触发', () => {
    let build = equipWeapon(DEFAULT_BUILD, 'suisui', 'captured-frames');
    build = equipWeapon(build, 'lucilla', 'rosy-dew');
    const result = simulate(build, ROTATIONS[0]);
    const captured = result.effects.filter((effect) =>
      effect.label.startsWith('存帧'),
    );
    expect(captured.length).toBeGreaterThan(0);
    expect(captured.every((effect) => effect.sourceActorId === 'suisui')).toBe(
      true,
    );
    expect(
      result.effects
        .filter((effect) => effect.label.startsWith('栖霞饮露'))
        .every((effect) => effect.sourceActorId === 'lucilla'),
    ).toBe(true);
    // 洛瑟菈的现有动作不造成治疗，只有染雪色不能获得团队攻击加成。
    expect(
      result.effects.some((effect) =>
        effect.label.startsWith('栖霞饮露·全队攻击'),
      ),
    ).toBe(false);
  });

  it('新的武器佩戴组合继承实际上一轮的未结束增益', () => {
    const build = equipWeapon(DEFAULT_BUILD, 'suisui', 'captured-frames');
    const result = simulate(build, ROTATIONS[0]);
    const previous = result.effects.filter(
      (effect) =>
        effect.sourceActorId === 'suisui' &&
        effect.carryAcrossCycle &&
        effect.id.endsWith('-previous'),
    );
    expect(
      previous.some(
        (effect) =>
          effect.startFrame < 0 &&
          effect.endFrame > 0 &&
          effect.label === '存帧·全队攻击24%',
      ),
    ).toBe(true);
  });

  it('两名角色装备存帧时团队攻击效果取高，不能叠加', () => {
    const build = equipWeapon(DEFAULT_BUILD, 'suisui', 'captured-frames');
    build.actors.suisui.weaponRank = 5;
    const result = simulate(build, ROTATIONS[0]);
    const matches = result.hits.flatMap((hit) =>
      hit.buffDetails.filter((effect) =>
        effect.label.startsWith('存帧·全队攻击'),
      ),
    );
    expect(matches.some((effect) => effect.label === '存帧·全队攻击48%')).toBe(
      true,
    );
    for (const hit of result.hits)
      expect(
        hit.buffDetails.filter((effect) =>
          effect.label.startsWith('存帧·全队攻击'),
        ).length,
      ).toBeLessThanOrEqual(1);
  });

  it('栖霞饮露的协奏回复由各佩戴者独立记录冷却并跨轮保留', () => {
    const build = equipWeapon(DEFAULT_BUILD, 'lucilla', 'rosy-dew');
    const actions = [
      { id: 'lucilla-r', actionKey: 'lucilla_liberation', startFrame: 0 },
      { id: 'suisui-r', actionKey: 'suisui_liberation', startFrame: 100 },
    ];
    const state = {
      hiyuki: emptyResources('hiyuki'),
      lucilla: { ...emptyResources('lucilla'), forte4: 3 },
      suisui: emptyResources('suisui'),
    };
    const first = auditActionResources(
      actions,
      undefined,
      state,
      false,
      0,
      600,
      [],
      build,
    );
    expect(
      first.audits.every((audit) =>
        audit.changes.some((change) => change.label.includes('回复8点协奏')),
      ),
    ).toBe(true);
    expect(first.weaponConcertoCooldownFrames).toEqual({
      hiyuki: 0,
      lucilla: 600,
      suisui: 700,
    });
    const next = auditActionResources(
      actions,
      undefined,
      state,
      false,
      first.weaponConcertoCooldownFrames,
      600,
      [],
      build,
    );
    expect(
      next.audits.every(
        (audit) =>
          !audit.changes.some((change) => change.label.includes('回复8点协奏')),
      ),
    ).toBe(true);
  });

  it('武器状态按佩戴者独立记录，队友治疗不满足自身治疗条件', () => {
    const build = equipWeapon(DEFAULT_BUILD, 'lucilla', 'rosy-dew');
    const effects: ActiveEffect[] = [];
    const upsert = (effect: ActiveEffect) => {
      const old = effects.find((item) => item.id === effect.id);
      if (old) Object.assign(old, effect);
      else effects.push(effect);
    };
    const runtime = createWeaponRuntime(
      build,
      effects,
      upsert,
      () => {},
      () => 'lucilla',
    );
    runtime.frost('lucilla', 0, 'frost');
    runtime.heal('suisui', 1, 'heal', '穗穗治疗');
    expect(
      effects.some(
        (effect) =>
          effect.sourceActorId === 'lucilla' &&
          effect.label.startsWith('栖霞饮露·全队攻击'),
      ),
    ).toBe(false);
    runtime.heal('lucilla', 2, 'self-heal', '自身治疗事件');
    expect(
      effects.some(
        (effect) =>
          effect.sourceActorId === 'lucilla' &&
          effect.label === '栖霞饮露·全队攻击20%',
      ),
    ).toBe(true);
  });
});

describe('配置边界与迁移', () => {
  it('队伍顺序、武器选择、精炼和编辑轴可以往返保存', () => {
    const build = replaceTeamActor(
      equipWeapon(DEFAULT_BUILD, 'suisui', 'captured-frames'),
      0,
      'lucilla',
    );
    const rotations = structuredClone(ROTATIONS);
    rotations[0].actions[0].startFrame = 50;
    const state = makeSavedState(build, rotations, rotations[0].id, 'startup');
    expect(state.rotations).toBe(rotations);
    expect(normalizeSavedState(JSON.parse(JSON.stringify(state)))).toEqual(
      state,
    );
  });

  it('v7存档升级到v8时保留已编辑的启动轴和循环轴', () => {
    const rotations = structuredClone(ROTATIONS);
    rotations[0].actions[0].startFrame = 123;
    rotations[0].startupActions[0].startFrame = 456;
    const previous = {
      ...makeSavedState(DEFAULT_BUILD, rotations, rotations[0].id, 'startup'),
      schemaVersion: 7,
    };
    const restored = normalizeSavedState(previous)!;
    expect(restored.schemaVersion).toBe(8);
    expect(restored.rotations).toEqual(rotations);
  });

  it('旧版未保存武器与槽位时补入原专武和默认队伍', () => {
    const raw = JSON.parse(
      JSON.stringify(
        makeSavedState(DEFAULT_BUILD, ROTATIONS, ROTATIONS[0].id, 'stable'),
      ),
    );
    delete raw.build.team;
    for (const id of ACTOR_IDS) delete raw.build.actors[id].weaponId;
    expect(normalizeSavedState(raw)!.build).toEqual(DEFAULT_BUILD);
  });

  it('不可信导入仅允许合法类型、有限数值和不重复的副词条', () => {
    const raw = JSON.parse(
      JSON.stringify(
        makeSavedState(DEFAULT_BUILD, ROTATIONS, ROTATIONS[0].id, 'stable'),
      ),
    );
    raw.build.team = ['hiyuki', 'hiyuki', 'unknown'];
    raw.build.actors.hiyuki.weaponId = 'rosy-dew';
    raw.build.actors.hiyuki.echoes[0].substats = [
      { id: 'critical_rate', value: 8.1 },
      { id: 'critical_rate', value: 10.5 },
      { id: 'not-a-stat', value: 9 },
      { id: 'flat_hp', value: 9999 },
    ];
    raw.build.target.cost = 'invalid';
    raw.build.timing.swapLockFrames = 'invalid';
    const normalized = normalizeSavedState(raw)!.build;
    expect(normalized.team).toEqual(DEFAULT_BUILD.team);
    expect(normalized.actors.hiyuki.weaponId).toBe('blazing-frost');
    expect(normalized.actors.hiyuki.echoes[0].substats).toEqual([
      { id: 'critical_rate', value: 8.1 },
    ]);
    expect(normalized.target.cost).toBe(4);
    expect(
      Number.isFinite(simulate(normalized, ROTATIONS[0]).totalExpected),
    ).toBe(true);
  });

  it('空轴能保存并重新打开，不自动恢复预设动作', () => {
    const rotations = structuredClone(ROTATIONS);
    rotations[0].actions = [];
    rotations[0].startupActions = [];
    const restored = normalizeSavedState(
      makeSavedState(DEFAULT_BUILD, rotations, rotations[0].id, 'stable'),
    )!;
    expect(restored.rotations[0].actions).toEqual([]);
    const result = simulate(restored.build, restored.rotations[0]);
    expect(result.totalExpected).toBe(0);
    expect(Number.isFinite(result.dps)).toBe(true);
  });

  it('无关的 JSON 返回导入错误，不覆盖当前配置', () => {
    expect(normalizeSavedState({ name: 'unrelated file' })).toBeNull();
    expect(normalizeSavedState(null)).toBeNull();
  });
});
