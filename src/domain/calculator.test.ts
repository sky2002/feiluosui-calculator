import { describe, expect, it } from 'vitest';
import { DEFAULT_BUILD } from '@/src/data/team';
import { ACTIONS, ROTATIONS, SKILL_LIBRARY, hiyukiLiberationTotalMv } from '@/src/data/rotations';
import { actionTimelineAdvance, auditActionResources, emptyResources, rotationCycleFrames } from './timeline';
import {
  calculateDirectDamage,
  calculateFrostbiteDamage,
  calculateHarmonyDestructionDamage,
  buildPanel,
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
  it('10层和13层倍率按工作簿逐段向上取整', () => {
    expect(calculateFrostbiteDamage({ statusMv: 2.0377 }).damage).toBe(2926);
    expect(calculateFrostbiteDamage({ statusMv: 4.0753 }).damage).toBe(5851);
  });

  it('吃减抗和状态加深，但不接收暴击/攻击/无视防御参数', () => {
    expect(calculateFrostbiteDamage({ statusMv: 2.0377, resistance: 0.12 }).damage).toBe(3218);
    expect(calculateFrostbiteDamage({ statusMv: 2.0377, amplify: 0.3 }).damage).toBe(3803);
    expect(calculateFrostbiteDamage({ statusMv: 1.02, amplify: 0.3 }).damage).toBe(1904);
  });

  it('不同来源的异常伤害专项加深在同一乘区内相加', () => {
    const result = calculateFrostbiteDamage({ statusMv: 2.0377, amplify: 0.6 + 0.2 + 0.6 });
    expect(result.amplifyMultiplier).toBeCloseTo(2.4, 12);
    expect(result.damage).toBe(Math.ceil(2925.3200246786637 * 2.4));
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

  it('默认社区输出配装遵循截图的双暴、两条攻击、两条增伤和两条充能', () => {
    for (const actorId of ['hiyuki', 'lucilla'] as const) {
      const rolls = DEFAULT_BUILD.actors[actorId].echoes.flatMap((echo) => echo.substats);
      const damageId = actorId === 'hiyuki' ? 'resonance_liberation_damage_bonus' : 'normal_attack_damage_bonus';
      expect(rolls.filter((item) => item.id === 'critical_rate' && item.value === 8.1)).toHaveLength(5);
      expect(rolls.filter((item) => item.id === 'critical_damage' && item.value === 16.2)).toHaveLength(5);
      expect(rolls.filter((item) => item.id === 'attack_bonus' && item.value === 8.6)).toHaveLength(2);
      expect(rolls.filter((item) => item.id === damageId && item.value === 8.6)).toHaveLength(2);
      expect(rolls.filter((item) => item.id === 'resonance_efficiency')).toHaveLength(2);
    }
  });

  it('面板明确计入43311固定攻击350，并完整拆解攻击与双暴来源', () => {
    const panel = buildPanel(DEFAULT_BUILD, 'hiyuki');
    expect(panel.baseAttack).toBe(1050);
    expect(panel.flatAttack).toBe(350);
    expect(panel.breakdown.flatAttack.map((item) => item.value)).toEqual([150, 100, 100]);
    expect(panel.attack).toBeCloseTo(panel.baseAttack * (1 + panel.attackPct) + panel.flatAttack, 10);
    expect(panel.breakdown.attackPct.reduce((sum, item) => sum + item.value, 0)).toBeCloseTo(panel.attackPct, 12);
    expect(panel.breakdown.critRate.reduce((sum, item) => sum + item.value, 0)).toBeCloseTo(panel.critRate, 12);
    expect(panel.breakdown.critDamage.reduce((sum, item) => sum + item.value, 0)).toBeCloseTo(panel.critDamage, 12);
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
    expect(ACTIONS.hiyuki_prequest_a4.hits.reduce((sum, item) => sum + (item.frostApplications ?? 0), 0)).toBe(1);
    expect(ACTIONS.hiyuki_prequest_a5.hits.reduce((sum, item) => sum + (item.frostApplications ?? 0), 0)).toBe(1);
    expect(ACTIONS.lucilla_normal_a3_bad.hits[0].mv).toBe(1.5955);
    expect(ACTIONS.lucilla_normal_a3_good.hits[0].mv).toBe(2.3527);
    expect(ACTIONS.suisui_normal_a4.hits).toHaveLength(6);
    expect(ACTIONS.suisui_rain_heavy.hits).toHaveLength(11);
  });

  it('启动轴和稳定轴分开，稳定轮从穗穗变奏接濯雨时开始', () => {
    const rotation = ROTATIONS[0];
    expect(rotation.startupActions.slice(0, 9).map((item) => item.actionKey)).toEqual([
      'suisui_normal_a1', 'suisui_normal_a2', 'suisui_normal_a3', 'suisui_awaken',
      'suisui_rain_skill', 'suisui_rain_a1', 'suisui_rain_a2', 'suisui_rain_a3', 'suisui_rain_ba4',
    ]);
    expect(rotation.actions.slice(0, 8).map((item) => item.actionKey)).toEqual([
      'suisui_intro', 'suisui_rain_skill', 'suisui_rain_a1', 'suisui_rain_a2', 'suisui_rain_a3',
      'hiyuki_normal_a2', 'hiyuki_normal_a3', 'suisui_rain_ba4',
    ]);
    expect(rotation.actions.slice(4, 8).map((item) => item.startFrame)).toEqual([252, 271, 307, 318]);
    expect(rotation.actions[4].swapOutAfterFrames).toBe(0);
    expect(rotation.actions[6].swapOutAfterFrames).toBe(0);
    expect(rotation.actions.some((item) => item.actionKey === 'hiyuki_normal_a1')).toBe(false);
  });

  it('见心命中后插入迅刀谐破，并按派生规则直接衔接预求身第3段', () => {
    const actions = ROTATIONS[0].actions;
    const liberationIndex = actions.findIndex((item) => item.actionKey === 'hiyuki_liberation_1');
    expect(actions.slice(liberationIndex, liberationIndex + 3).map((item) => item.actionKey)).toEqual([
      'hiyuki_liberation_1', 'hiyuki_harmony_destruction', 'hiyuki_prequest_a3',
    ]);
    const liberation = actions[liberationIndex];
    const harmony = actions[liberationIndex + 1];
    expect(harmony.startFrame).toBe(liberation.startFrame + 1);
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const liberationHit = result.hits.find((hit) => hit.actionId === liberation.id && hit.damageClass === 'direct')!;
    const harmonyHit = result.hits.find((hit) => hit.actionId === harmony.id && hit.damageClass === 'harmony')!;
    expect(liberationHit.frame).toBeLessThan(harmonyHit.frame);
  });

  it('默认轴按A3→双E→双居合→A123→A12居合→枯霜→归刃，并保留轴尾常世身E', () => {
    const rotation = ROTATIONS[0];
    const harmonyIndex = rotation.actions.findIndex((item) => item.actionKey === 'hiyuki_harmony_destruction');
    expect(rotation.actions.slice(harmonyIndex + 1, harmonyIndex + 13).map((item) => item.actionKey)).toEqual([
      'hiyuki_prequest_a3', 'hiyuki_skill_ground', 'hiyuki_skill_air',
      'hiyuki_iai', 'hiyuki_iai',
      'hiyuki_prequest_a1', 'hiyuki_prequest_a2', 'hiyuki_prequest_a3',
      'hiyuki_prequest_a1', 'hiyuki_prequest_a2', 'hiyuki_iai', 'hiyuki_heavy_frost',
    ]);
    expect(rotation.actions.some((item) => item.actionKey === 'hiyuki_prequest_a4' || item.actionKey === 'hiyuki_prequest_a5')).toBe(false);
    expect(rotation.actions.slice(-3).map((item) => item.actionKey)).toEqual([
      'hiyuki_liberation_2', 'hiyuki_skill_normal', 'hiyuki_outro',
    ]);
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

  it('归刃可选择按0至3点锻雪结算，并按每点795.24%同步倍率与资源', () => {
    expect(([0, 1, 2, 3] as const).map((points) => hiyukiLiberationTotalMv(points))).toEqual([9.9405, 17.8929, 25.8453, 33.7977]);
    for (const points of [0, 1, 2, 3] as const) {
      const build = structuredClone(DEFAULT_BUILD);
      build.actors.hiyuki.chain = 2;
      build.actors.hiyuki.hiyukiLiberationPoints = points;
      const result = simulate(build, ROTATIONS[0]);
      const audit = result.startupActionAudits.find((action) => action.actionKey === 'hiyuki_liberation_2')!;
      const hits = result.startupHits.filter((hit) => hit.actionName === '预求我身·归刃' && hit.damageClass === 'direct');
      expect(audit.valid).toBe(true);
      expect(audit.before.forte4).toBe(3);
      expect(audit.changes).toContainEqual(expect.objectContaining({ forte4: points === 0 ? 0 : -points }));
      expect(hits).toHaveLength(2);
      expect(hits.reduce((sum, hit) => sum + hit.mv, 0)).toBeCloseTo(hiyukiLiberationTotalMv(points), 4);
      expect(hits.every((hit) => hit.hitLabel.includes(`${points}锻雪`))).toBe(true);
    }
  });

  it('所选归刃点数超过轴内锻雪时仍保留该档位伤害预览', () => {
    const build = structuredClone(DEFAULT_BUILD);
    build.actors.hiyuki.hiyukiLiberationPoints = 2;
    const result = simulate(build, ROTATIONS[0]);
    const audit = result.startupActionAudits.find((action) => action.actionKey === 'hiyuki_liberation_2')!;
    const hits = result.startupHits.filter((hit) => hit.actionName === '预求我身·归刃' && hit.damageClass === 'direct');
    expect(audit.valid).toBe(true);
    expect(audit.before.forte4).toBe(1);
    expect(audit.changes).toContainEqual(expect.objectContaining({
      label: '归刃按2点锻雪预览（轴内仅1点，资源不足不拦截伤害）',
      forte4: -2,
    }));
    expect(hits.reduce((sum, hit) => sum + hit.mv, 0)).toBeCloseTo(hiyukiLiberationTotalMv(2), 4);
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
    const frost = result.startupHits.find((item) => item.actionId === startupHiyukiIntro.id && item.damageClass === 'frostbite'
      && item.hitLabel.includes('霜冻（替换霜渐）'))!;
    const stableFirstHit = result.hits.find((item) => item.actionId === ROTATIONS[0].actions[0].id)!;

    expect(direct.snowRustStacks).toBe(2);
    expect(frost.snowRustStacks).toBe(3);
    expect(stableFirstHit.snowRustStacks).toBe(3);
    expect(result.startupSnowRustStacks).toBe(3);
    expect(result.snowRustStacks).toBe(3);
    expect(frost.debuffDetails.find((item) => item.id === 'hiyuki-rust-frost')?.label).toContain('雪锈3层');
  });

  it('霜渐在绯雪编队时替换为按当前上限倍率结算的霜冻，且只有至少两层雪锈并前台时追加102%', () => {
    const rotation = structuredClone(ROTATIONS[0]);
    rotation.startupActions = [{ id: 'rust-one', actionKey: 'hiyuki_normal_a3', startFrame: 0 }];
    rotation.startupCycleFrames = 120;
    const result = simulate(DEFAULT_BUILD, rotation);

    expect(result.startupSnowRustStacks).toBe(1);
    const frost = result.startupHits.find((item) => item.damageClass === 'frostbite')!;
    expect(frost.mv).toBe(2.0377);
    expect(frost.hitLabel).toContain('霜冻（替换霜渐）');
    expect(result.startupHits.some((item) => item.hitLabel === '霜冻·雪锈额外102%')).toBe(false);
  });

  it('稳定轮霜冻按10/13层当前上限结算，霜渐与霜冻专项加深在同区相加', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const baseFrostHits = result.hits.filter((item) => item.damageClass === 'frostbite'
      && item.hitLabel !== '霜冻·雪锈额外102%');
    expect(baseFrostHits.every((item) => item.mv === 2.0377 || item.mv === 4.0753)).toBe(true);
    expect(baseFrostHits.some((item) => item.mv === 2.0377)).toBe(true);
    expect(baseFrostHits.some((item) => item.mv === 4.0753)).toBe(true);

    const fullyAmplified = baseFrostHits.find((item) => ['lucilla-outro', 'hiyuki-weapon-frost', 'hiyuki-rust-frost']
      .every((id) => item.debuffDetails.some((effect) => effect.id === id)))!;
    expect(fullyAmplified.amplifyMultiplier).toBeCloseTo(2.4, 12);
    expect(fullyAmplified.formulaParts.find((part) => part.zone === '加深区')?.expression)
      .toBe('1 + 1.4000（同一专项加深区相加）');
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
      return trigger && ACTIONS[trigger.actionKey].actorId !== 'lucilla'
        && item.actorId === ACTIONS[trigger.actionKey].actorId;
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

  it('重击·枯霜按动作表150F整段停表并只推进1个战斗计时帧', () => {
    const action = ACTIONS.hiyuki_heavy_frost;
    expect(action.deriveFrame).toBe(150);
    expect(action.timeStopFrames).toBe(150);
    expect(actionTimelineAdvance(action.key)).toBe(1);
    const heavyIndex = ROTATIONS[0].actions.findIndex((item) => item.actionKey === 'hiyuki_heavy_frost');
    expect(ROTATIONS[0].actions[heavyIndex + 1].startFrame - ROTATIONS[0].actions[heavyIndex].startFrame).toBe(1);
  });
  it.each(ROTATIONS)('$name 的总伤等于逐事件之和，DPS=总伤/墙钟', (rotation) => {
    const result = simulate(DEFAULT_BUILD, rotation);
    const sum = result.hits.reduce((total, hit) => total + hit.expectedDamage, 0);
    expect(result.totalExpected).toBeCloseTo(sum, 8);
    expect(result.dps).toBeCloseTo(result.totalExpected / result.cycleSeconds, 8);
    expect(result.valid).toBe(true);
  });

  it('循环时长从用户编辑后的动作位置实时派生，不读取旧cycleFrames锚点', () => {
    const edited = structuredClone(ROTATIONS[0]);
    const staleCycleFrames = edited.cycleFrames;
    edited.actions.at(-1)!.startFrame += 300;
    const result = simulate(DEFAULT_BUILD, edited);
    expect(result.cycleFrames).toBe(rotationCycleFrames(edited.actions));
    expect(result.cycleFrames).toBe(staleCycleFrames + 300);
    expect(result.cycleSeconds).toBeCloseTo(result.cycleFrames / DEFAULT_BUILD.timing.fps, 12);
  });

  it('新默认循环轴在轴尾常世身E发出后立刻接延奏，不计其后台持续时间', () => {
    const rotation = ROTATIONS[0];
    const result = simulate(DEFAULT_BUILD, rotation);
    expect(rotation.actions.at(-2)).toMatchObject({ actionKey: 'hiyuki_skill_normal', startFrame: 1521, swapOutAfterFrames: 0 });
    expect(rotation.actions.at(-1)).toMatchObject({ actionKey: 'hiyuki_outro', startFrame: 1521 });
    expect(rotationCycleFrames(rotation.actions)).toBe(1522);
    expect(result.cycleFrames).toBe(1522);
    expect(result.cycleSeconds).toBeCloseTo(25.3666666667, 8);
  });

  it('循环轴必须以变奏开头并以延奏结尾', () => {
    const badStart = structuredClone(ROTATIONS[0]);
    badStart.actions = badStart.actions.slice(1);
    expect(simulate(DEFAULT_BUILD, badStart).issues.map((issue) => issue.code)).toContain('CYCLE_MUST_START_WITH_INTRO');

    const badEnd = structuredClone(ROTATIONS[0]);
    badEnd.actions = badEnd.actions.slice(0, -1);
    expect(simulate(DEFAULT_BUILD, badEnd).issues.map((issue) => issue.code)).toContain('CYCLE_MUST_END_WITH_OUTRO');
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
    const insideLiberation = inside.actions.find((action) => action.actionKey === 'lucilla_liberation')!;
    const outsideLiberation = outside.actions.find((action) => action.actionKey === 'lucilla_liberation')!;
    const insideAction = inside.actions.find((action) => action.actionKey === 'lucilla_enhanced_a1')!;
    const outsideAction = outside.actions.find((action) => action.actionKey === 'lucilla_enhanced_a1')!;
    insideAction.startFrame = insideLiberation.startFrame + 50;
    outsideAction.startFrame = outsideLiberation.startFrame + 700;
    const insideHit = simulate(DEFAULT_BUILD, inside).hits.find((hit) => hit.hitId === `${insideAction.id}:a1-1`)!;
    const outsideHit = simulate(DEFAULT_BUILD, outside).hits.find((hit) => hit.hitId === `${outsideAction.id}:a1-1`)!;
    expect(insideHit.expectedDamage).not.toBeCloseTo(outsideHit.expectedDamage, 6);
  });

  it('社区默认穗穗301.04%共效会把烟岚动态算到50%上限', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const mist = result.effects.find((effect) => effect.id === 'mist')!;
    expect(result.panels.suisui.energyRegen).toBeCloseTo(3.0104, 8);
    expect(mist.modifier.attackPct).toBeCloseTo(0.5, 8);
  });

  it('栖霞饮露由润物、延奏补发与三次翾舞真实刷新，并覆盖绯雪直伤', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    expect(ROTATIONS[0].effectRules.some((effect) => effect.id === 'suisui-weapon')).toBe(false);
    const windows = result.effects.filter((effect) => effect.label === '栖霞饮露·全队攻击20%');
    expect(windows.map((effect) => [effect.startFrame, effect.endFrame])).toEqual([[60, 360], [367, 1720]]);
    const hiyukiHits = result.hits.filter((hit) => hit.actorId === 'hiyuki'
      && hit.damageClass === 'direct' && hit.activeEffects.includes('栖霞饮露·全队攻击20%'));
    expect(hiyukiHits.length).toBeGreaterThan(60);
    expect(result.triggerAudits.filter((trigger) => trigger.label.match(/^翾舞\d·治疗/))).toHaveLength(3);
    expect(windows.at(-1)?.endFrame).toBe(1720);
    expect(result.triggerAudits.some((trigger) => trigger.label === '栖霞饮露·全队攻击20%结束' && trigger.frame === 1720)).toBe(false);
    for (const hit of result.hits) {
      expect(hit.buffDetails.filter((effect) => effect.label === '栖霞饮露·全队攻击20%').length).toBeLessThanOrEqual(1);
    }
  });

  it('栖霞饮露回复8协奏服从20秒ICD', () => {
    const actions = [{ id: 'suisui-lib', actionKey: 'suisui_liberation', startFrame: 0 }];
    const initial = {
      hiyuki: emptyResources('hiyuki'),
      lucilla: emptyResources('lucilla'),
      suisui: emptyResources('suisui'),
    };
    const ready = auditActionResources(actions, undefined, initial, false, 0, 600);
    const cooldown = auditActionResources(actions, undefined, initial, false, 300, 600);
    expect(ready.audits[0].changes.some((change) => change.label.includes('回复8点协奏'))).toBe(true);
    expect(ready.audits[0].after.concerto - cooldown.audits[0].after.concerto).toBe(8);
    expect(cooldown.audits[0].changes.some((change) => change.label.includes('回复8点协奏'))).toBe(false);
  });

  it('合轴时资源按实际发生帧结算，而不是在动作起始帧提前到账', () => {
    const initial = {
      hiyuki: { ...emptyResources('hiyuki'), forte1: 200 },
      lucilla: emptyResources('lucilla'),
      suisui: emptyResources('suisui'),
    };
    const at20 = auditActionResources([
      { id: 'a3', actionKey: 'hiyuki_normal_a3', startFrame: 0 },
      { id: 'heavy', actionKey: 'hiyuki_cold_cluster', startFrame: 20 },
    ], undefined, initial, false, 0, 200);
    const at38 = auditActionResources([
      { id: 'a3', actionKey: 'hiyuki_normal_a3', startFrame: 0 },
      { id: 'heavy', actionKey: 'hiyuki_cold_cluster', startFrame: 38 },
    ], undefined, initial, false, 0, 200);

    expect(at20.audits[1].valid).toBe(false);
    expect(at38.audits[1].valid).toBe(true);
  });

  it('合轴切走后继续结算后台命中的共鸣能量与协奏能量', () => {
    const initial = {
      hiyuki: { ...emptyResources('hiyuki'), resonanceEnergy: 0, concerto: 0 },
      lucilla: emptyResources('lucilla'),
      suisui: emptyResources('suisui'),
    };
    const audit = auditActionResources([
      { id: 'a3', actionKey: 'hiyuki_normal_a3', startFrame: 0, swapOutAfterFrames: 0 },
    ], undefined, initial, false, 0, 100);

    expect(audit.state.hiyuki.resonanceEnergy).toBeCloseTo(2.12, 8);
    expect(audit.state.hiyuki.concerto).toBeCloseTo(3.99, 8);
  });

  it('协奏未满时切人不会触发延奏，也不会扣除协奏能量', () => {
    const initial = {
      hiyuki: { ...emptyResources('hiyuki'), concerto: 99 },
      lucilla: emptyResources('lucilla'),
      suisui: emptyResources('suisui'),
    };
    const audit = auditActionResources([
      { id: 'outro', actionKey: 'hiyuki_outro', startFrame: 0 },
    ], undefined, initial, false, 0, 10);

    expect(audit.audits[0].valid).toBe(false);
    expect(audit.audits[0].issues).toContain('协奏能量不足：99.0 / 100');
    expect(audit.audits[0].changes).toHaveLength(0);
    expect(audit.state.hiyuki.concerto).toBe(99);
    expect(audit.introToken).toBe(false);
  });

  it('轴尾合轴动作跨到下一轮的后台回能不会被循环边界丢弃', () => {
    const initial = {
      hiyuki: { ...emptyResources('hiyuki'), resonanceEnergy: 0, concerto: 100 },
      lucilla: emptyResources('lucilla'),
      suisui: emptyResources('suisui'),
    };
    const firstCycle = auditActionResources([
      { id: 'skill', actionKey: 'hiyuki_skill_normal', startFrame: 60, swapOutAfterFrames: 0 },
      { id: 'outro', actionKey: 'hiyuki_outro', startFrame: 60 },
    ], undefined, initial, false, 0, 61);

    expect(firstCycle.state.hiyuki.concerto).toBe(0);
    expect(firstCycle.pendingResourceEvents).toMatchObject([
      { frame: 55, actorId: 'hiyuki', change: { resonanceEnergy: 3.34, concerto: 6.37 } },
    ]);

    const nextCycle = auditActionResources(
      [], undefined, firstCycle.state, firstCycle.introToken, 0, 61, firstCycle.pendingResourceEvents,
    );
    expect(nextCycle.state.hiyuki.resonanceEnergy).toBeCloseTo(3.34, 8);
    expect(nextCycle.state.hiyuki.concerto).toBeCloseTo(6.37, 8);
  });

  it('烟岚只在实际消耗霜渐时刷新，重明照影同名不叠加', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const mistTriggers = result.triggerAudits.filter((trigger) => trigger.label === '烟岚触发');
    expect(mistTriggers).toHaveLength(4);
    expect(mistTriggers.every((trigger) => trigger.detail.includes('实际消耗'))).toBe(true);
    expect(result.effects.find((effect) => effect.id === 'mist')?.endFrame).toBe(mistTriggers.at(-1)!.frame + 360);
    for (const hit of result.hits) {
      expect(hit.buffDetails.filter((effect) => effect.label.startsWith('重明照影·')).length).toBeLessThanOrEqual(1);
    }
  });

  it('1600F循环会继承上一轮剩余落雪，并在本轮解放命中时准确清除', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const intro = result.hits.find((hit) => hit.actionName === '变奏·霜锋' && hit.damageClass === 'direct')!;
    expect(intro.buffDetails.some((effect) => effect.id === 'hiyuki-snow')).toBe(true);
    const clears = result.triggerAudits.filter((trigger) => trigger.label === '解放伤害清除【落雪】');
    expect(clears).toHaveLength(1);
    expect(clears[0].frame).toBeGreaterThan(intro.frame);
    const snowHits = result.hits.filter((hit) => hit.actorId === 'hiyuki'
      && hit.buffDetails.some((effect) => effect.id === 'hiyuki-snow'));
    expect(snowHits.length).toBeGreaterThan(0);
    expect(snowHits[0].frame).toBe(intro.frame);
    expect(clears[0].frame).toBeGreaterThan(snowHits[0].frame);
  });

  it('通用直伤加深不进入霜渐公式，穗穗技能使用攻击缩放', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const frost = result.hits.find((hit) => hit.damageClass === 'frostbite' && hit.frame > 367)!;
    expect(frost.buffDetails.some((effect) => effect.label.includes('渌水盈盈'))).toBe(false);
    const skill = result.hits.find((hit) => hit.actionName === '共鸣技能·濯雨时' && hit.damageClass === 'direct')!;
    expect(skill.scaler).toBeLessThan(result.panels.suisui.hp);
    expect(skill.scaler).toBeGreaterThan(result.panels.suisui.attack);
    expect(ACTIONS.suisui_rain_skill.hits.every((hit) => hit.scaleStat !== 'hp')).toBe(true);
  });

  it('穗穗醒春潮与变奏按28.63%生命缩放，其余角色直伤按攻击缩放', () => {
    const hpScaledHits = Object.values(ACTIONS).flatMap((action) => action.hits
      .filter((hit) => hit.damageClass === 'direct' && hit.scaleStat === 'hp')
      .map((hit) => `${action.key}/${hit.id}`));
    expect(hpScaledHits).toEqual([
      'suisui_awaken/awaken',
      'suisui_intro/intro',
    ]);

    for (const action of Object.values(ACTIONS)) {
      for (const hit of action.hits.filter((item) => item.damageClass === 'direct')) {
        const expectedStat = action.key === 'suisui_awaken' || action.key === 'suisui_intro' ? 'hp' : 'attack';
        expect(hit.scaleStat ?? 'attack', `${action.key}/${hit.id} 缩放属性错误`).toBe(expectedStat);
      }
    }

    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const stableIntro = result.hits.find((hit) => hit.actionId === ROTATIONS[0].actions[0].id
      && hit.damageClass === 'direct')!;
    const startupAwaken = result.startupHits.find((hit) => hit.actionName === '共鸣技能·醒春潮'
      && hit.damageClass === 'direct')!;
    for (const hit of [stableIntro, startupAwaken]) {
      expect(hit.mv).toBe(0.2863);
      expect(hit.scaler).toBeCloseTo(result.panels.suisui.hp, 8);
      expect(hit.formulaParts.find((part) => part.zone === '缩放属性')?.expression).toContain('生命值 =');
    }
  });

  it('三人全部直伤倍率选用正确的普攻/重击/技能/解放/变奏/声骸增伤类型', () => {
    const expectedTag = (actionKey: string) => {
      if (actionKey.endsWith('_echo')) return 'echo';
      if (actionKey.startsWith('suisui_')) {
        if (actionKey === 'suisui_intro') return 'intro';
        if (['suisui_awaken', 'suisui_skill_water', 'suisui_rain_skill'].includes(actionKey)) return 'skill';
        if (actionKey === 'suisui_rain_heavy') return 'heavy';
        return 'normal';
      }
      if (actionKey.startsWith('lucilla_')) {
        if (['lucilla_intro', 'lucilla_intro_enhanced'].includes(actionKey)) return 'intro';
        if (['lucilla_skill', 'lucilla_skill_bad'].includes(actionKey)) return 'skill';
        return 'normal';
      }
      if (['hiyuki_skill_normal', 'hiyuki_skill_ground', 'hiyuki_skill_air'].includes(actionKey)) return 'skill';
      if (['hiyuki_normal_a1', 'hiyuki_normal_a2', 'hiyuki_normal_a3', 'hiyuki_normal_dodge_counter', 'hiyuki_normal_plunge'].includes(actionKey)) return 'normal';
      return 'liberation';
    };

    for (const action of Object.values(ACTIONS)) {
      for (const hit of [...action.hits, ...(action.triggeredHits ?? [])].filter((item) => item.damageClass === 'direct')) {
        expect(hit.tag, `${action.key}/${hit.id} 伤害类型乘区错误`).toBe(expectedTag(action.key));
      }
    }
  });

  it('分段审计在来源、分类和整轮三层均保持普通/全暴击/期望伤害守恒', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    for (const segment of result.segments) {
      for (const metric of ['totalNormal', 'totalCrit', 'totalExpected'] as const) {
        expect(segment[metric]).toBeCloseTo(segment.groups.reduce((sum, group) => sum + group[metric], 0), 8);
        for (const group of segment.groups) {
          expect(group[metric]).toBeCloseTo(group.sources.reduce((sum, source) => sum + source[metric], 0), 8);
          expect(group[metric]).toBeCloseTo(group.hits.reduce((sum, hit) => sum + (metric === 'totalNormal' ? hit.normalDamage : metric === 'totalCrit' ? hit.critDamageValue : hit.expectedDamage), 0), 8);
        }
      }
    }
    expect(result.segments.reduce((sum, segment) => sum + segment.totalNormal, 0)).toBeCloseTo(result.totalNormal, 8);
    expect(result.segments.reduce((sum, segment) => sum + segment.totalCrit, 0)).toBeCloseTo(result.totalCrit, 8);
    expect(result.segments.reduce((sum, segment) => sum + segment.totalExpected, 0)).toBeCloseTo(result.totalExpected, 8);
    const suisuiOutro = result.segments.find((segment) => segment.actionKey === 'suisui_outro')!;
    expect(suisuiOutro.groups.find((group) => group.category === 'additional')?.sources[0].label).toBe('穗穗·后台翾舞');
    expect(suisuiOutro.triggers.some((trigger) => trigger.label.includes('生漪'))).toBe(true);
  });

  it('直伤乘法表可回算期望伤害，并拆出动态攻击、双暴及Buff来源', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const hit = result.hits.find((item) => item.damageClass === 'direct' && item.actorId === 'hiyuki'
      && item.buffDetails.some((effect) => effect.impacts.length))!;
    const product = hit.formulaParts.reduce((value, part) => value * part.value, 1);
    expect(product).toBeCloseTo(hit.expectedDamage, 7);
    const scaler = hit.formulaParts.find((part) => part.zone === '缩放属性')!;
    expect(scaler.breakdown?.map((group) => group.label)).toEqual(['基础攻击力', '攻击力百分比', '固定攻击力']);
    expect(scaler.breakdown?.find((group) => group.label === '固定攻击力')?.items.some((item) => item.value === 150)).toBe(true);
    const crit = hit.formulaParts.find((part) => part.zone === '暴击区')!;
    expect(crit.breakdown?.map((group) => group.label)).toEqual(['暴击率', '暴击伤害']);
    expect(hit.formulaParts.some((part) => part.breakdown?.some((group) => group.items.some((item) => item.source)))).toBe(true);
  });

  it('每个伤害段显示段起段尾效应层数，并逐条记录增加、满层和消耗', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    expect(result.segments.every((segment) => Number.isInteger(segment.frostStacksAtStart)
      && Number.isInteger(segment.frostStacksAtEnd))).toBe(true);
    const changes = result.segments.flatMap((segment) => segment.effectStackChanges);
    expect(changes.some((change) => change.delta > 0)).toBe(true);
    expect(changes.some((change) => change.delta < 0)).toBe(true);
    for (const segment of result.segments) {
      expect(segment.frostApplied).toBe(segment.effectStackChanges.reduce((sum, change) => sum + Math.max(0, change.delta), 0));
      expect(segment.frostConsumed).toBe(segment.effectStackChanges.reduce((sum, change) => sum + Math.max(0, -change.delta), 0));
    }
  });

  it('角色贡献的直伤、效应与谐破三类分别和整轮事件守恒', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const classes = {
      directDamage: result.hits.filter((hit) => hit.damageClass === 'direct').reduce((sum, hit) => sum + hit.expectedDamage, 0),
      frostbiteDamage: result.hits.filter((hit) => hit.damageClass === 'frostbite').reduce((sum, hit) => sum + hit.expectedDamage, 0),
      harmonyDamage: result.hits.filter((hit) => hit.damageClass === 'harmony').reduce((sum, hit) => sum + hit.expectedDamage, 0),
    };
    for (const key of Object.keys(classes) as Array<keyof typeof classes>) {
      expect(result.contributions.reduce((sum, item) => sum + item[key], 0)).toBeCloseTo(classes[key], 8);
    }
    expect(Object.values(classes).reduce((sum, value) => sum + value, 0)).toBeCloseTo(result.totalExpected, 8);
  });

  it('默认轮切轴先满300心念打寒簇，再合法释放见心', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const cold = result.actionAudits.find((action) => action.actionKey === 'hiyuki_cold_cluster')!;
    const firstLiberation = result.actionAudits.find((action) => action.actionKey === 'hiyuki_liberation_1')!;
    expect(cold.before.forte1).toBe(300);
    expect(cold.valid).toBe(true);
    expect(firstLiberation.valid).toBe(true);
  });

  it('新绯雪段的三次居合、枯霜、归刃和延奏资源全部闭环', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    const iais = result.actionAudits.filter((action) => action.actionKey === 'hiyuki_iai');
    expect(iais).toHaveLength(3);
    expect(iais.every((action) => action.valid && action.before.forte1 >= 100 && action.before.forte2 >= 1)).toBe(true);
    const heavy = result.actionAudits.find((action) => action.actionKey === 'hiyuki_heavy_frost')!;
    const liberation = result.actionAudits.find((action) => action.actionKey === 'hiyuki_liberation_2')!;
    const outro = result.actionAudits.find((action) => action.actionKey === 'hiyuki_outro')!;
    expect(heavy.before.forte3).toBe(3);
    expect(heavy.after.forte4).toBe(1);
    expect(liberation.before.resonanceEnergy).toBeGreaterThanOrEqual(125);
    expect(liberation.before.forte4).toBe(1);
    expect(outro.before.concerto).toBe(100);
    expect([heavy, liberation, outro].every((action) => action.valid)).toBe(true);
  });

  it('绯雪2链把非战斗资源带入首次启动轴，并资源合法地派生第4次居合', () => {
    const build = structuredClone(DEFAULT_BUILD);
    build.actors.hiyuki.chain = 2;
    const result = simulate(build, ROTATIONS[0]);

    expect(result.startupResourceStartState.hiyuki).toMatchObject({ forte2: 3, forte4: 3 });
    expect(result.startupActions.filter((action) => action.actionKey === 'hiyuki_iai')).toHaveLength(4);
    expect(result.actionAudits.filter((action) => action.actionKey === 'hiyuki_iai')).toHaveLength(3);

    const startupSkills = result.startupActionAudits
      .filter((action) => action.actionKey === 'hiyuki_skill_ground' || action.actionKey === 'hiyuki_skill_air');
    expect(startupSkills).toHaveLength(2);
    expect(startupSkills.every((action) => action.changes.some((change) => change.label === '绯雪2链·非战斗强化额外回复50点寒意'))).toBe(true);
    expect(result.actionAudits.flatMap((action) => action.changes)
      .some((change) => change.label === '绯雪2链·非战斗强化额外回复50点寒意')).toBe(false);

    const startupIais = result.startupActionAudits.filter((action) => action.actionKey === 'hiyuki_iai');
    expect(startupIais).toHaveLength(4);
    expect(startupIais.map((action) => action.before.forte2)).toEqual([4, 3, 2, 1]);
    expect(startupIais.every((action) => action.valid && action.before.forte1 >= 100)).toBe(true);
    expect(result.startupInvalidActionIds).toEqual([]);
    expect(result.startupTriggerAudits.some((trigger) => trigger.label === '绯雪2链·非战斗资源回复')).toBe(true);
  });

  it('截图标准副词条口径下锁定单轮与角色/效应拆分', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    expect(result.totalExpected).toBeGreaterThan(2_000_000);
    expect(result.totalExpected).toBeLessThan(3_200_000);
    expect(result.totalExpected).toBeCloseTo(2_457_525, -3);
    expect(result.contributions.find((item) => item.actorId === 'hiyuki')?.directDamage).toBeCloseTo(1_232_749, -3);
    expect(result.contributions.reduce((sum, item) => sum + item.frostbiteDamage, 0)).toBeCloseTo(753_077, -3);
    expect(result.contributions.reduce((sum, item) => sum + item.harmonyDamage, 0)).toBeCloseTo(68_958, -3);
  });

  it('穗穗解放只展开领域而不虚构直接伤害', () => {
    const result = simulate(DEFAULT_BUILD, ROTATIONS[0]);
    expect(result.hits.some((hit) => hit.actionId === 'su-q' && hit.damageClass === 'direct')).toBe(false);
  });

  it('武器精炼R5同时更新静态面板、动态效果和解放协奏回复', () => {
    const build = structuredClone(DEFAULT_BUILD);
    build.actors.hiyuki.weaponRank = 5;
    build.actors.lucilla.weaponRank = 5;
    build.actors.suisui.weaponRank = 5;
    expect(buildPanel(build, 'hiyuki').attackPct - buildPanel(DEFAULT_BUILD, 'hiyuki').attackPct).toBeCloseTo(0.12, 12);
    expect(buildPanel(build, 'suisui').hpPct - buildPanel(DEFAULT_BUILD, 'suisui').hpPct).toBeCloseTo(0.12, 12);

    const result = simulate(build, ROTATIONS[0]);
    expect(result.effects.some((effect) => effect.label === '灼霜·冷凝加深56%' && effect.modifier.amplify === 0.56)).toBe(true);
    expect(result.effects.some((effect) => effect.label === '灼霜·解放无视防御20%' && effect.modifier.defIgnore === 0.2)).toBe(true);
    expect(result.effects.some((effect) => effect.label === '存帧·全队攻击48%' && effect.modifier.attackPct === 0.48)).toBe(true);
    expect(result.effects.some((effect) => effect.label === '存帧·自身冷凝伤害+60%' && effect.modifier.damageBonus === 0.6)).toBe(true);
    expect(result.effects.some((effect) => effect.label === '栖霞饮露·全队攻击40%' && effect.modifier.attackPct === 0.4)).toBe(true);
    expect(result.actionAudits.find((audit) => audit.actionKey === 'suisui_liberation')?.changes)
      .toContainEqual(expect.objectContaining({ label: '栖霞饮露R5·回复16点协奏（20秒ICD）', concerto: 16 }));
  });

  it('绯雪6链包含前置链倍率、初始雪锈、额外霜冻与归刃暴伤', () => {
    const build = structuredClone(DEFAULT_BUILD);
    build.actors.hiyuki.chain = 6;
    const result = simulate(build, ROTATIONS[0]);
    const prequest = result.hits.find((hit) => hit.actionName === '普攻·预求身第1段' && hit.damageClass === 'direct')!;
    const iai = result.hits.find((hit) => hit.actionName === '普攻·居合' && hit.hitLabel === '居合·初斩')!;
    const cold = result.hits.find((hit) => hit.actionName === '重击·寒簇·常世身' && hit.damageClass === 'direct')!;
    const skill = result.hits.find((hit) => hit.actionName === '霜罚·白玉切' && hit.damageClass === 'direct')!;
    const liberation = result.hits.find((hit) => hit.actionName === '预求我身·归刃' && hit.damageClass === 'direct')!;
    expect(prequest.mv).toBeCloseTo(0.4927 * 2.2, 12);
    expect(iai.mv).toBeCloseTo(2.8382 * 2.25, 12);
    expect(cold.mv).toBeCloseTo(0.7931 * 2.6, 12);
    expect(skill.mv).toBeCloseTo(0.6601 * 1.8, 12);
    expect(liberation.buffDetails.find((effect) => effect.label.includes('暴击伤害+500%'))?.impacts)
      .toContainEqual(expect.objectContaining({ stat: '暴击伤害', value: 5 }));
    expect(result.effects.find((effect) => effect.id === 'hiyuki-rust-crit')?.modifier.critDamage).toBeCloseTo(0.8, 12);
    expect(result.hits.some((hit) => hit.damageClass === 'frostbite' && hit.mv === 5.9 && hit.hitLabel === '霜冻·雪锈额外590%')).toBe(true);
    expect(result.effects.find((effect) => effect.id === 'hiyuki-rust-frost')?.modifier.frostAmplify).toBeCloseTo(0.6, 12);
    expect(result.effects.find((effect) => effect.id === 'hiyuki-chain6-frost-final')?.modifier.independent).toBeCloseTo(0.25, 12);
    expect(result.hits.some((hit) => hit.hitLabel === '绯雪1链·强化霜渐')).toBe(true);
  });

  it('洛瑟菈6链逐次叠加攻击，并把遗忘与三层记忆计入倍率区', () => {
    const build = structuredClone(DEFAULT_BUILD);
    build.actors.lucilla.chain = 6;
    const result = simulate(build, ROTATIONS[0]);
    const forgets = result.hits.filter((hit) => hit.actionName === '溯念留形·长按普攻' && hit.hitLabel.startsWith('共鸣回路·遗忘'));
    expect(forgets).toHaveLength(3);
    expect(forgets.map((hit) => hit.mv)).toEqual(Array(3).fill(2.8548 * 1.5));
    expect(forgets.map((hit) => hit.buffDetails.find((effect) => effect.id === 'lucilla-chain4')?.impacts.find((impact) => impact.stat === '攻击力%')?.value))
      .toEqual([0.1, 0.2, 0.30000000000000004]);
    const finisher = result.hits.find((hit) => hit.actionName === '断舍离' && hit.hitLabel === '断舍离·第1 hit')!;
    expect(finisher.mv).toBeCloseTo(0.8481 * 8, 12);
    expect(finisher.formulaParts.find((part) => part.zone === '技能倍率')?.breakdown?.at(1)?.items.some((item) => item.label.includes('洛瑟菈6链'))).toBe(true);
    expect(result.triggerAudits.some((trigger) => trigger.label === '洛瑟菈6链·清除【铭记】')).toBe(true);
  });

  it('穗穗6链覆盖领域暴伤、濯雨时倍率和第三次翾舞延长', () => {
    const build = structuredClone(DEFAULT_BUILD);
    build.actors.suisui.chain = 6;
    const result = simulate(build, ROTATIONS[0]);
    const intro = result.hits.find((hit) => hit.actionId === ROTATIONS[0].actions[0].id && hit.damageClass === 'direct')!;
    const rain = result.hits.find((hit) => hit.actionName === '普攻·濯雨时第1段' && hit.damageClass === 'direct')!;
    expect(intro.buffDetails.some((effect) => effect.label === '穗穗6链·泠泠漱玉声/醒春潮暴击伤害+500%')).toBe(true);
    expect(result.hits.some((hit) => hit.damageClass === 'direct'
      && hit.buffDetails.some((effect) => effect.label === '穗穗2链·暴击伤害+50%'))).toBe(true);
    expect(rain.mv).toBeCloseTo(ACTIONS.suisui_rain_a1.hits[0].mv * 2, 12);
    expect(result.effects.find((effect) => effect.id === 'suisui-shadow')?.source).toContain('1链第三次持续时间+100%');
  });

  it('穗穗3链点翠回复20协奏与350芳菲信，切人后移除', () => {
    const build = structuredClone(DEFAULT_BUILD);
    build.actors.suisui.chain = 3;
    const initial = {
      hiyuki: emptyResources('hiyuki'),
      lucilla: emptyResources('lucilla'),
      suisui: { ...emptyResources('suisui'), concerto: 0, forte2: 0 },
    };
    const direct = auditActionResources([
      { id: 'skill', actionKey: 'suisui_rain_skill', startFrame: 0 },
      { id: 'a4', actionKey: 'suisui_rain_ba4', startFrame: 100 },
    ], undefined, initial, false, 0, 300, [], build);
    expect(direct.audits[1].changes).toContainEqual(expect.objectContaining({ label: '穗穗3链·消耗【点翠】', concerto: 20, forte2: 350 }));

    const switched = auditActionResources([
      { id: 'skill', actionKey: 'suisui_rain_skill', startFrame: 0 },
      { id: 'switch', actionKey: 'hiyuki_normal_a1', startFrame: 60 },
      { id: 'a4', actionKey: 'suisui_rain_ba4', startFrame: 100 },
    ], undefined, initial, false, 0, 300, [], build);
    expect(switched.audits[2].changes.some((change) => change.label === '穗穗3链·消耗【点翠】')).toBe(false);
  });
});
