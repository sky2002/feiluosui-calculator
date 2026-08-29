import { describe, expect, it } from 'vitest';
import { DEFAULT_BUILD } from '@/src/data/team';
import { ACTIONS, ROTATIONS, SKILL_LIBRARY } from '@/src/data/rotations';
import { actionTimelineAdvance } from './timeline';
import {
  calculateDirectDamage,
  calculateFrostbiteDamage,
  calculateHarmonyDestructionDamage,
  compareRotations,
  critExpectedMultiplier,
  defenseMultiplier,
  resistanceMultiplier,
  simulate,
} from './calculator';

describe('基础伤害乘区', () => {
  it('使用90级对100级1592防御的口径', () => {
    expect(defenseMultiplier(90, 1592)).toBeCloseTo(0.4884318766066838, 12);
    expect(defenseMultiplier(90, 1592, 0.1)).toBeCloseTo(0.5147656461663506, 12);
  });

  it('正确处理20%抗性和洛瑟菈8%减抗', () => {
    expect(resistanceMultiplier(0.2)).toBe(0.8);
    expect(resistanceMultiplier(0.2 - 0.08)).toBe(0.88);
  });

  it('逐段暴击期望倍率正确', () => {
    expect(critExpectedMultiplier(0.7, 2.5)).toBeCloseTo(2.05, 12);
  });

  it('标准直伤拆分与参考值一致', () => {
    const value = calculateDirectDamage({ scaler: 2000, mv: 3, damageBonus: 0.5, amplify: 0.25, critRate: 0.7, critDamage: 2.5 });
    expect(value.normal).toBeCloseTo(4395.886889460154, 8);
    expect(value.crit).toBeCloseTo(10989.717223650387, 8);
    expect(value.expected).toBeCloseTo(9011.568123393316, 8);
  });
});

describe('霜渐独立公式', () => {
  it('10层和13层倍率与社区实测参考值一致', () => {
    expect(calculateFrostbiteDamage({ statusMv: 2.0377 }).damage).toBeCloseTo(2925.3200246786637, 8);
    expect(calculateFrostbiteDamage({ statusMv: 4.0753 }).damage).toBeCloseTo(5850.496489460154, 8);
  });

  it('吃减抗和状态加深，但不接收暴击/攻击/无视防御参数', () => {
    expect(calculateFrostbiteDamage({ statusMv: 2.0377, resistance: 0.12 }).damage).toBeCloseTo(3217.8520271465295, 8);
    expect(calculateFrostbiteDamage({ statusMv: 2.0377, amplify: 0.3 }).damage).toBeCloseTo(3802.9160320822625, 8);
    expect(calculateFrostbiteDamage({ statusMv: 1.02, amplify: 0.3 }).damage).toBeCloseTo(1903.604236503856, 8);
  });
});

describe('谐度破坏独立公式', () => {
  it('默认目标锁定100级4C Boss，并使用工作簿4C档位', () => {
    expect(DEFAULT_BUILD.target).toEqual({ level: 100, defense: 1592, resistance: 0.2, cost: 4, weaknessValue: 10000 });
    const result = calculateHarmonyDestructionDamage({ actionCoefficient: 16, targetCost: 4 });
    expect(result.tier.typeRate).toBe(140000);
    expect(result.tier.relativeTo1C).toBeCloseTo(14.0005584220104, 12);
    expect(result.damage).toBe(62689);
  });

  it('1C/3C/4C档位保持约1:3:14，且不读取攻击与暴击', () => {
    const c1 = calculateHarmonyDestructionDamage({ actionCoefficient: 16, targetCost: 1 }).damage;
    const c3 = calculateHarmonyDestructionDamage({ actionCoefficient: 16, targetCost: 3 }).damage;
    const c4 = calculateHarmonyDestructionDamage({ actionCoefficient: 16, targetCost: 4 }).damage;
    expect(c3 / c1).toBeCloseTo(3, 3);
    expect(c4 / c1).toBeCloseTo(14, 2);
  });
});

describe('预设轴', () => {
  it('技能库覆盖三人 Wiki 的全部玩家可操作段，且不混入旧聚合动作', () => {
    expect(SKILL_LIBRARY.suisui).toHaveLength(23);
    expect(SKILL_LIBRARY.lucilla).toHaveLength(20);
    expect(SKILL_LIBRARY.hiyuki).toHaveLength(30);

    for (const [actorId, keys] of Object.entries(SKILL_LIBRARY)) {
      expect(new Set(keys).size).toBe(keys.length);
      for (const key of keys) {
        expect(ACTIONS[key], `${actorId}/${key} 未定义`).toBeDefined();
        expect(ACTIONS[key].actorId).toBe(actorId);
        expect(ACTIONS[key].source).toBeTruthy();
      }
    }

    expect(SKILL_LIBRARY.suisui).not.toContain('suisui_ba3');
    expect(SKILL_LIBRARY.suisui).not.toContain('suisui_rain_ba3');
    expect(SKILL_LIBRARY.lucilla).not.toContain('lucilla_memory_ba');
    expect(SKILL_LIBRARY.hiyuki).not.toContain('hiyuki_3a');
  });

  it('谐度破坏按角色武器类型列入技能库，并按全局时停只占1帧', () => {
    const keys = ['hiyuki_harmony_destruction', 'lucilla_harmony_destruction', 'suisui_harmony_destruction'] as const;
    expect(ACTIONS[keys[0]].label).toBe('谐度破坏·迅刀');
    expect(ACTIONS[keys[1]].label).toBe('谐度破坏·音感仪');
    expect(ACTIONS[keys[2]].label).toBe('谐度破坏·音感仪');
    for (const key of keys) {
      expect(actionTimelineAdvance(key)).toBe(1);
      expect(ACTIONS[key].resourceNotes).toContain('谐度干涉');
      expect(ACTIONS[key].hits.every((hit) => hit.damageClass === 'harmony' && !hit.canCrit)).toBe(true);
    }
    expect(ACTIONS[keys[0]].hits.map((hit) => hit.mv)).toEqual([1, 1, 1, 1, 12]);
    expect(ACTIONS[keys[1]].hits.map((hit) => hit.mv)).toEqual([16]);
    expect(ACTIONS[keys[2]].hits.map((hit) => hit.mv)).toEqual([16]);
  });

  it('技能库中的音感仪谐破对默认4C Boss结算62689且不暴击', () => {
    const rotation = structuredClone(ROTATIONS[0]);
    rotation.startupActions = [{ id: 'harmony-startup', actionKey: 'lucilla_harmony_destruction', startFrame: 0 }];
    rotation.actions = [{ id: 'harmony-stable', actionKey: 'lucilla_harmony_destruction', startFrame: 0 }];
    rotation.startupCycleFrames = 60;
    rotation.cycleFrames = 60;
    const hit = simulate(DEFAULT_BUILD, rotation).hits[0];
    expect(hit.damageClass).toBe('harmony');
    expect(hit.normalDamage).toBe(62689);
    expect(hit.critDamageValue).toBe(62689);
    expect(hit.expectedDamage).toBe(62689);
    expect(hit.formulaParts.find((part) => part.zone === '目标COST档')?.expression).toContain('4C Boss');
  });

  it('补齐的关键分支保留 Wiki 倍率与玩家操作 hit 数', () => {
    expect(ACTIONS.hiyuki_prequest_a4.hits.map((item) => item.mv)).toEqual(Array(5).fill(0.2993));
    expect(ACTIONS.hiyuki_prequest_a5.hits.map((item) => item.mv)).toEqual([0.1217, 1.0947]);
    expect(ACTIONS.lucilla_normal_a3_bad.hits[0].mv).toBe(1.5955);
    expect(ACTIONS.lucilla_normal_a3_good.hits[0].mv).toBe(2.3527);
    expect(ACTIONS.suisui_normal_a4.hits).toHaveLength(6);
    expect(ACTIONS.suisui_rain_heavy.hits).toHaveLength(11);
  });

  it('启动轴和稳定轴分开，稳定轮从穗穗变奏接濯雨时开始', () => {
    const rotation = ROTATIONS[0];
    expect(rotation.startupActions[0].actionKey).toBe('suisui_normal_a1');
    expect(rotation.actions.slice(0, 3).map((item) => item.actionKey)).toEqual(['suisui_intro', 'suisui_rain_a1', 'suisui_rain_a2']);
    expect(rotation.actions.some((item) => item.actionKey === 'hiyuki_normal_a1')).toBe(false);
  });

  it('三人的召唤声骸均为0帧占轴，但仍保留召唤物命中', () => {
    for (const key of ['suisui_echo', 'lucilla_echo', 'hiyuki_echo']) {
      expect(actionTimelineAdvance(key)).toBe(0);
      expect(ACTIONS[key].hits.length).toBeGreaterThan(0);
    }
  });

  it('归刃按1点锻雪，枯霜也只生成1点锻雪', () => {
    expect(ACTIONS.hiyuki_liberation_2.requirements?.forte4).toBe(1);
    expect(ACTIONS.hiyuki_liberation_2.hits.map((hit) => hit.mv)).toEqual([3.5786, 14.3143]);
    expect(ACTIONS.hiyuki_heavy_frost.resourceChanges?.at(-1)?.forte4).toBe(1);
  });

  it('洛瑟菈溯念留形第三段是8 hit，遗忘作为自动回路事件单列', () => {
    expect(ACTIONS.lucilla_enhanced_a3.hits).toHaveLength(8);
    expect(ACTIONS.lucilla_enhanced_a3.triggeredHits).toHaveLength(3);
  });

  it('穗穗普攻名称统一使用技能文本格式', () => {
    for (const key of ['suisui_rain_a1', 'suisui_rain_a2', 'suisui_rain_a3', 'suisui_rain_ba4']) {
      expect(ACTIONS[key].label).toMatch(/^普攻·濯雨时第/);
    }
  });

  it('逐命中审计把角色Buff与敌方Debuff分开并保留来源角色', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const hit = result.hits.find((item) => item.actorId === 'hiyuki' && item.buffDetails.length && item.debuffDetails.length)!;
    expect(hit).toBeDefined();
    expect(hit.buffDetails.every((item) => item.kind === 'buff' && item.sourceActorName)).toBe(true);
    expect(hit.debuffDetails.every((item) => item.kind === 'debuff' && item.sourceActorName)).toBe(true);
  });

  it('稳定轮开头会继承上轮绯雪延奏，而启动轮独立计算', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const intro = result.hits.find((item) => item.actionId === ROTATIONS[0].actions[0].id && item.damageClass === 'direct')!;
    expect(intro.buffDetails.some((item) => item.id.endsWith('-previous') && item.label.includes('挽雪照身'))).toBe(true);
    expect(result.startupCycleFrames).toBe(ROTATIONS[0].startupCycleFrames);
    expect(result.startupHits.some((item) => item.actionId === ROTATIONS[0].startupActions[0].id)).toBe(true);
    expect(result.startupActionAudits[0].actionId).toBe(ROTATIONS[0].startupActions[0].id);
  });

  it('雪锈按每名角色首次附加逐层获得，并在稳定轮继承三层', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const startupHiyukiIntro = ROTATIONS[0].startupActions.find((item) => item.actionKey === 'hiyuki_intro')!;
    const direct = result.startupHits.find((item) => item.actionId === startupHiyukiIntro.id && item.damageClass === 'direct')!;
    const frost = result.startupHits.find((item) => item.actionId === startupHiyukiIntro.id && item.damageClass === 'frostbite' && item.hitLabel === '霜渐·附加1')!;
    const stableFirstHit = result.hits.find((item) => item.actionId === ROTATIONS[0].actions[0].id)!;

    expect(direct.snowRustStacks).toBe(2);
    expect(frost.snowRustStacks).toBe(3);
    expect(stableFirstHit.snowRustStacks).toBe(3);
    expect(result.startupSnowRustStacks).toBe(3);
    expect(result.snowRustStacks).toBe(3);
    expect(frost.debuffDetails.find((item) => item.id === 'hiyuki-rust-frost')?.label).toContain('雪锈3层');
  });

  it('只有至少两层雪锈且绯雪在前台时才追加102%霜冻', () => {
    const rotation = structuredClone(ROTATIONS[0]);
    rotation.startupActions = [{ id: 'rust-one', actionKey: 'hiyuki_normal_a3', startFrame: 0 }];
    rotation.startupCycleFrames = 120;
    const result = simulate(DEFAULT_BUILD, rotation);

    expect(result.startupSnowRustStacks).toBe(1);
    expect(result.startupHits.some((item) => item.hitLabel === '霜结·额外102%')).toBe(false);
  });

  it('胶卷只由洛瑟菈以外的当前登场角色附加霜渐时触发', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const lucillaActionIds = new Set(ROTATIONS[0].actions
      .filter((item) => ACTIONS[item.actionKey]?.actorId === 'lucilla')
      .map((item) => item.id));
    const filmHits = result.hits.filter((item) => item.actionName.includes('胶卷协同'));

    expect(filmHits.length).toBeGreaterThan(0);
    expect(filmHits.every((item) => !lucillaActionIds.has(item.actionId))).toBe(true);
    expect(filmHits.every((item) => {
      const trigger = ROTATIONS[0].actions.find((action) => action.id === item.actionId);
      return trigger && ACTIONS[trigger.actionKey].actorId !== 'lucilla';
    })).toBe(true);
  });

  it('穗穗变奏从上轮终态接入，命中回能后再满足本轮大招', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const intro = result.actionAudits.find((item) => item.actionKey === 'suisui_intro')!;
    const liberation = result.actionAudits.find((item) => item.actionKey === 'suisui_liberation')!;
    expect(intro.valid).toBe(true);
    expect(intro.before.resonanceEnergy).toBeCloseTo(result.resourceStartState.suisui.resonanceEnergy, 8);
    expect(intro.before.resonanceEnergy).toBeLessThan(175);
    expect(intro.after.resonanceEnergy).toBe(175);
    expect(intro.after.concerto).toBeCloseTo(37.6, 8);
    expect(liberation.before.resonanceEnergy).toBe(175);
    expect(liberation.after.resonanceEnergy).toBe(0);
    expect(liberation.after.concerto).toBe(100);
    expect(result.resourceEndState.suisui.resonanceEnergy).toBeCloseTo(result.resourceStartState.suisui.resonanceEnergy, 8);
  });

  it('重击·枯霜按整段停表处理，但默认轴位置本轮保持不重排', () => {
    const action = ACTIONS.hiyuki_heavy_frost;
    expect(action.deriveFrame).toBe(150);
    expect(action.timeStopFrames).toBe(149);
    expect(action.deriveFrame - action.timeStopFrames!).toBe(1);
    const heavyIndex = ROTATIONS[0].actions.findIndex((item) => item.actionKey === 'hiyuki_heavy_frost');
    expect(ROTATIONS[0].actions[heavyIndex + 1].startFrame - ROTATIONS[0].actions[heavyIndex].startFrame).toBe(150);
  });
  it.each(ROTATIONS)('$name 的总伤等于逐事件之和，DPS=总伤/墙钟', (rotation) => {
    const result = simulate(DEFAULT_BUILD, rotation);
    const sum = result.hits.reduce((total, hit) => total + hit.expectedDamage, 0);
    expect(result.totalExpected).toBeCloseTo(sum, 8);
    expect(result.dps).toBeCloseTo(result.totalExpected / result.cycleSeconds, 8);
    expect(result.valid).toBe(true);
  });

  it('只在有效轴中选更高DPS', () => {
    const comparison = compareRotations(DEFAULT_BUILD, ROTATIONS);
    expect(comparison.bestRotationId).not.toBeNull();
    expect(comparison.results).toHaveLength(1);
    expect(comparison.results[0].rotationName).toBe('轮切轴');
  });

  it('所有霜渐事件都不暴击，所有结果均为有限数', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    for (const hit of result.hits) {
      expect(Number.isFinite(hit.expectedDamage)).toBe(true);
      if (hit.damageClass === 'frostbite') {
        expect(hit.critRate).toBe(0);
        expect(hit.critDamageValue).toBeCloseTo(hit.normalDamage, 12);
      }
    }
  });

  it('把伤害段拖过Buff结束帧后会动态重算', () => {
    const inside = structuredClone(ROTATIONS[0]);
    const outside = structuredClone(ROTATIONS[0]);
    const insideAction = inside.actions.find((action) => action.actionKey === 'hiyuki_liberation_2')!;
    const outsideAction = outside.actions.find((action) => action.actionKey === 'hiyuki_liberation_2')!;
    insideAction.startFrame = 1060;
    outsideAction.startFrame = 1682;
    const insideHit = simulate(DEFAULT_BUILD, inside).hits.find((hit) => hit.hitId === `${insideAction.id}:lib2a`)!;
    const outsideHit = simulate(DEFAULT_BUILD, outside).hits.find((hit) => hit.hitId === `${outsideAction.id}:lib2a`)!;
    expect(insideHit.expectedDamage).not.toBeCloseTo(outsideHit.expectedDamage, 6);
  });

  it('社区默认穗穗301.04%共效会把烟岚动态算到50%上限', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const mist = result.effects.find((effect) => effect.id === 'mist')!;
    expect(result.panels.suisui.energyRegen).toBeCloseTo(3.0104, 8);
    expect(mist.modifier.attackPct).toBeCloseTo(0.5, 8);
  });

  it('默认轮切轴先满300心念打寒簇，再合法释放见心', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const cold = result.actionAudits.find((action) => action.actionKey === 'hiyuki_cold_cluster')!;
    const firstLiberation = result.actionAudits.find((action) => action.actionKey === 'hiyuki_liberation_1')!;
    expect(cold.before.forte1).toBe(300);
    expect(cold.valid).toBe(true);
    expect(firstLiberation.valid).toBe(true);
  });

  it('默认社区配装单轮期望伤害落在可调试的250万附近', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    expect(result.totalExpected).toBeGreaterThan(2_000_000);
    expect(result.totalExpected).toBeLessThan(3_200_000);
    expect(result.totalExpected).toBeCloseTo(2_341_243, -3);
  });

  it('穗穗解放只展开领域而不虚构直接伤害', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    expect(result.hits.some((hit) => hit.actionId === 'su-q' && hit.damageClass === 'direct')).toBe(false);
  });
});
