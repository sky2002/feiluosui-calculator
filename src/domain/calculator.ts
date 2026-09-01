import { ACTORS, FIXED_MAIN_STATS, MAIN_STAT_LABELS, MAIN_STAT_VALUES, SUBSTAT_OPTIONS, TARGET_DESTRUCTION_TIERS, weaponRefinementValues } from '@/src/data/team';
import { ACTIONS, hiyukiLiberationHitMv } from '@/src/data/rotations';
import { actionEventOccurs, auditActionResources, emptyResources, hiyukiChainAdjustedStartupActions, rotationCycleFrames } from './timeline';
import type {
  ActiveEffect,
  ActorId,
  ActorPanel,
  BuildConfig,
  DamageAuditCategory,
  DamageAuditGroup,
  DamageAuditSourceGroup,
  DamageSegmentAudit,
  DamageTag,
  EffectModifier,
  EffectStackAudit,
  FormulaSourceItem,
  HitAudit,
  RotationComparison,
  RotationPreset,
  SimulationResult,
  SubstatId,
  TriggerAudit,
  ValidationIssue,
} from './types';

const FROST_BASE = 3674;
const FROST_MV: Record<number, number> = {
  0: 0, 1: 0.245, 2: 0.4442, 3: 0.6434, 4: 0.8426, 5: 1.0417,
  6: 1.2409, 7: 1.4401, 8: 1.6393, 9: 1.8385, 10: 2.0377,
  11: 2.7169, 12: 3.3961, 13: 4.0753,
};

export function defenseMultiplier(attackerLevel = 90, enemyDefense = 1592, defIgnore = 0, defReduction = 0) {
  const attackerTerm = 8 * attackerLevel + 800;
  return attackerTerm / (attackerTerm + enemyDefense * (1 - defIgnore) * (1 - defReduction));
}

export function resistanceMultiplier(resistance: number) {
  if (resistance < 0) return 1 - resistance / 2;
  if (resistance < 0.8) return 1 - resistance;
  return 1 / (1 + 5 * resistance);
}

export function critExpectedMultiplier(critRate: number, critDamage: number) {
  return 1 + Math.max(0, Math.min(1, critRate)) * (Math.max(1, critDamage) - 1);
}

export function calculateDirectDamage(input: {
  scaler: number; mv: number; damageBonus: number; amplify: number; critRate: number;
  critDamage: number; attackerLevel?: number; enemyDefense?: number; resistance?: number;
  defIgnore?: number; defReduction?: number; independent?: number;
}) {
  const baseDamage = input.scaler * input.mv;
  const damageBonusMultiplier = 1 + input.damageBonus;
  const amplifyMultiplier = 1 + input.amplify;
  const defense = defenseMultiplier(input.attackerLevel ?? 90, input.enemyDefense ?? 1592, input.defIgnore ?? 0, input.defReduction ?? 0);
  const resistance = resistanceMultiplier(input.resistance ?? 0.2);
  const independent = input.independent ?? 1;
  const normal = baseDamage * damageBonusMultiplier * amplifyMultiplier * independent * defense * resistance;
  const crit = normal * Math.max(1, input.critDamage);
  const expected = normal * critExpectedMultiplier(input.critRate, input.critDamage);
  return { baseDamage, damageBonusMultiplier, amplifyMultiplier, defenseMultiplier: defense, resistanceMultiplier: resistance, normal, crit, expected };
}

export function calculateFrostbiteDamage(input: {
  statusMv: number; amplify?: number; attackerLevel?: number; enemyDefense?: number;
  resistance?: number; defReduction?: number; independent?: number;
}) {
  const baseDamage = FROST_BASE * input.statusMv;
  // 霜冻/霜渐专项加深属于同一乘区：各来源先相加，再统一计算 1 + 加深合计。
  const amplifyMultiplier = Math.max(0, 1 + (input.amplify ?? 0));
  const defense = defenseMultiplier(input.attackerLevel ?? 90, input.enemyDefense ?? 1592, 0, input.defReduction ?? 0);
  const resistance = resistanceMultiplier(input.resistance ?? 0.2);
  const independentMultiplier = input.independent ?? 1;
  const unroundedDamage = baseDamage * amplifyMultiplier * independentMultiplier * defense * resistance;
  // 异常伤害表使用 CEILING(..., 1)，每一段效应伤害独立向上取整。
  const damage = Math.ceil(unroundedDamage);
  return { baseDamage, amplifyMultiplier, independentMultiplier, defenseMultiplier: defense,
    resistanceMultiplier: resistance, unroundedDamage, damage };
}

const HARMONY_LEVEL_BASE: Record<90, number> = { 90: 3_865_000 };

/**
 * 谐度破坏使用工作簿的独立系统公式，不读取攻击、普通增伤、技能倍率或暴击。
 * 首版角色等级锁定90级；基础值来自 base!AN145/AP145，目标档位来自 base!S56:V58。
 */
export function calculateHarmonyDestructionDamage(input: {
  actionCoefficient: number;
  targetCost: 1 | 3 | 4;
  targetWeaknessValue?: number;
  harmonyAmplify?: number;
  attackerLevel?: 90;
  enemyDefense?: number;
  resistance?: number;
  defReduction?: number;
}) {
  const attackerLevel = input.attackerLevel ?? 90;
  const levelBase = HARMONY_LEVEL_BASE[attackerLevel];
  const tier = TARGET_DESTRUCTION_TIERS[input.targetCost];
  // 对齐工作簿：先把“等级基值 × 档位U × 修正V”四舍五入到2位，再进入其余乘区。
  const tierAdjustedBase = Math.round(levelBase * tier.costScale * tier.correction * 100) / 100;
  const weaknessMultiplier = (input.targetWeaknessValue ?? 10000) * 0.0001;
  const baseDamage = tierAdjustedBase * weaknessMultiplier * input.actionCoefficient;
  const amplifyMultiplier = 1 + (input.harmonyAmplify ?? 0);
  const defense = defenseMultiplier(attackerLevel, input.enemyDefense ?? 1592, 0, input.defReduction ?? 0);
  const resistance = resistanceMultiplier(input.resistance ?? 0.2);
  const damage = Math.ceil(baseDamage * amplifyMultiplier * defense * resistance);
  return { levelBase, tier, tierAdjustedBase, weaknessMultiplier, baseDamage, amplifyMultiplier,
    defenseMultiplier: defense, resistanceMultiplier: resistance, damage };
}

const pctSubstats = new Set<SubstatId>([
  'hp_bonus', 'attack_bonus', 'defense_bonus', 'resonance_skill_damage_bonus',
  'normal_attack_damage_bonus', 'heavy_attack_damage_bonus', 'resonance_liberation_damage_bonus',
  'critical_rate', 'critical_damage', 'resonance_efficiency',
]);

export function buildPanel(build: BuildConfig, actorId: ActorId): ActorPanel {
  const actor = ACTORS[actorId];
  const weaponRefinement = weaponRefinementValues(actorId, build.actors[actorId].weaponRank);
  const breakdown: ActorPanel['breakdown'] = {
    baseAttack: [], attackPct: [], flatAttack: [], baseHp: [], hpPct: [], flatHp: [], critRate: [], critDamage: [],
    glacioDamage: [], normalDamage: [], heavyDamage: [], skillDamage: [], liberationDamage: [], echoDamage: [],
  };
  const item = (id: string, label: string, source: string, value: number, unit: FormulaSourceItem['unit']): FormulaSourceItem => ({ id, label, source, value, unit });
  breakdown.baseAttack.push(
    item(`${actorId}:character-attack`, '角色基础攻击力', `${actor.name} 90级角色白值`, actor.baseAttack, 'flat'),
    item(`${actorId}:weapon-attack`, '武器基础攻击力', `${actor.weapon.name} 90级武器白值`, actor.weapon.baseAttack, 'flat'),
  );
  breakdown.baseHp.push(item(`${actorId}:character-hp`, '角色基础生命值', `${actor.name} 90级角色白值`, actor.baseHp, 'flat'));
  breakdown.critRate.push(item(`${actorId}:base-crit`, '角色基础暴击率', '角色通用基础属性', actor.critRate, 'percent'));
  breakdown.critDamage.push(item(`${actorId}:base-crit-damage`, '角色基础暴击伤害', '角色通用基础属性', actor.critDamage, 'percent'));
  if (actor.inherentAttackPct) breakdown.attackPct.push(item(`${actorId}:inherent-attack`, '角色固有攻击力', `${actor.name} 固有属性`, actor.inherentAttackPct, 'percent'));
  if (actor.inherentHpPct) breakdown.hpPct.push(item(`${actorId}:inherent-hp`, '角色固有生命值', `${actor.name} 固有属性`, actor.inherentHpPct, 'percent'));
  if (actor.inherentCritRate) breakdown.critRate.push(item(`${actorId}:inherent-crit`, '角色固有暴击率', `${actor.name} 固有属性`, actor.inherentCritRate, 'percent'));
  if ('attackPct' in actor.weapon && actor.weapon.attackPct) breakdown.attackPct.push(item(`${actorId}:weapon-attack-pct`, `${actor.weapon.name}·攻击力`, `武器R${build.actors[actorId].weaponRank}静态属性`, weaponRefinement.staticPct, 'percent'));
  if ('hpPct' in actor.weapon && actor.weapon.hpPct) breakdown.hpPct.push(item(`${actorId}:weapon-hp-pct`, `${actor.weapon.name}·生命值`, `武器R${build.actors[actorId].weaponRank}静态属性`, weaponRefinement.staticPct, 'percent'));
  if ('critRate' in actor.weapon && actor.weapon.critRate) breakdown.critRate.push(item(`${actorId}:weapon-crit`, `${actor.weapon.name}·暴击率`, '武器副属性', actor.weapon.critRate, 'percent'));
  if (actorId !== 'suisui') breakdown.glacioDamage.push(item(`${actorId}:sonata-2`, '雪落无声之愿2件', '合鸣套装常驻冷凝伤害', 0.1, 'percent'));
  if (actorId === 'hiyuki') {
    breakdown.glacioDamage.push(item('hiyuki:main-echo-cold', '虚造神型·冷凝伤害', '主声骸首位装配效果', 0.12, 'percent'));
    breakdown.liberationDamage.push(item('hiyuki:main-echo-liberation', '虚造神型·共鸣解放伤害', '主声骸首位装配效果', 0.12, 'percent'));
  }

  const substatTotals = new Map<SubstatId, number>();
  let energyRegen = 1 + ('energyRegen' in actor.weapon ? (actor.weapon.energyRegen ?? 0) : 0);
  let healingBonus = actor.inherentHealing;
  for (const [echoIndex, echo] of build.actors[actorId].echoes.entries()) {
    for (const [rollIndex, roll] of echo.substats.entries()) {
      const value = pctSubstats.has(roll.id) ? roll.value / 100 : roll.value;
      substatTotals.set(roll.id, (substatTotals.get(roll.id) ?? 0) + value);
      const detail = item(`${echo.id}:sub-${rollIndex}`, `第${echoIndex + 1}件·${SUBSTAT_OPTIONS[roll.id].label}`, '声骸副词条', value,
        pctSubstats.has(roll.id) ? 'percent' : 'flat');
      if (roll.id === 'attack_bonus') breakdown.attackPct.push(detail);
      if (roll.id === 'hp_bonus') breakdown.hpPct.push(detail);
      if (roll.id === 'flat_attack') breakdown.flatAttack.push(detail);
      if (roll.id === 'flat_hp') breakdown.flatHp.push(detail);
      if (roll.id === 'critical_rate') breakdown.critRate.push(detail);
      if (roll.id === 'critical_damage') breakdown.critDamage.push(detail);
      if (roll.id === 'normal_attack_damage_bonus') breakdown.normalDamage.push(detail);
      if (roll.id === 'heavy_attack_damage_bonus') breakdown.heavyDamage.push(detail);
      if (roll.id === 'resonance_skill_damage_bonus') breakdown.skillDamage.push(detail);
      if (roll.id === 'resonance_liberation_damage_bonus') breakdown.liberationDamage.push(detail);
    }
    const value = MAIN_STAT_VALUES[echo.cost][echo.mainStat] ?? 0;
    const echoSource = `第${echoIndex + 1}件 ${echo.cost}C 声骸`;
    if (FIXED_MAIN_STATS[echo.cost].attack) breakdown.flatAttack.push(item(`${echo.id}:fixed-attack`, `${echo.cost}C固定攻击力`, `${echoSource}固定主属性`, FIXED_MAIN_STATS[echo.cost].attack, 'flat'));
    if (FIXED_MAIN_STATS[echo.cost].hp) breakdown.flatHp.push(item(`${echo.id}:fixed-hp`, `${echo.cost}C固定生命值`, `${echoSource}固定主属性`, FIXED_MAIN_STATS[echo.cost].hp, 'flat'));
    const mainDetail = item(`${echo.id}:main-${echo.mainStat}`, `${MAIN_STAT_LABELS[echo.mainStat]}主词条`, echoSource, value, 'percent');
    if (echo.mainStat === 'attackPct') breakdown.attackPct.push(mainDetail);
    if (echo.mainStat === 'hpPct') breakdown.hpPct.push(mainDetail);
    if (echo.mainStat === 'critRate') breakdown.critRate.push(mainDetail);
    if (echo.mainStat === 'critDamage') breakdown.critDamage.push(mainDetail);
    if (echo.mainStat === 'energyRegen') energyRegen += value;
    if (echo.mainStat === 'healingBonus') healingBonus += value;
    if (echo.mainStat === 'glacioDamage') breakdown.glacioDamage.push(mainDetail);
  }
  energyRegen += substatTotals.get('resonance_efficiency') ?? 0;
  if (actorId === 'suisui') { energyRegen += 0.1; healingBonus += 0.1; } // 羽落空尘2件 + 封庭械囿首位

  const sum = (key: keyof ActorPanel['breakdown']) => breakdown[key].reduce((total, detail) => total + detail.value, 0);
  const baseAttack = sum('baseAttack');
  const baseHp = sum('baseHp');
  const attackPct = sum('attackPct');
  const hpPct = sum('hpPct');
  const flatAttack = sum('flatAttack');
  const flatHp = sum('flatHp');

  return {
    baseAttack, baseHp, attackPct, hpPct, flatAttack, flatHp,
    attack: baseAttack * (1 + attackPct) + flatAttack,
    hp: baseHp * (1 + hpPct) + flatHp,
    critRate: sum('critRate'), critDamage: sum('critDamage'), energyRegen, glacioDamage: sum('glacioDamage'),
    normalDamage: sum('normalDamage'), heavyDamage: sum('heavyDamage'), skillDamage: sum('skillDamage'),
    liberationDamage: sum('liberationDamage'), echoDamage: sum('echoDamage'), healingBonus, breakdown,
  };
}

const percentLabel = (value: number) => Number((value * 100).toFixed(2));

function effectRuleForBuild(rule: RotationPreset['effectRules'][number], build: BuildConfig) {
  if (rule.id.startsWith('hiyuki-weapon')) {
    const values = weaponRefinementValues('hiyuki', build.actors.hiyuki.weaponRank);
    if (rule.id === 'hiyuki-weapon') return { ...rule, label: `灼霜·冷凝加深${percentLabel(values.selfAmplify)}%`, modifier: { ...rule.modifier, amplify: values.selfAmplify }, source: `绯雪｜灼霜 R${build.actors.hiyuki.weaponRank}；仅自身，附加霜渐后刷新` };
    if (rule.id === 'hiyuki-weapon-def') return { ...rule, label: `灼霜·解放无视防御${percentLabel(values.defIgnore)}%`, modifier: { ...rule.modifier, defIgnore: values.defIgnore }, source: `绯雪｜灼霜 R${build.actors.hiyuki.weaponRank}；仅自身解放伤害` };
    if (rule.id === 'hiyuki-weapon-frost') return { ...rule, label: `灼霜·敌方霜渐承伤+${percentLabel(values.frostAmplify)}%`, modifier: { ...rule.modifier, frostAmplify: values.frostAmplify }, source: `绯雪｜灼霜 R${build.actors.hiyuki.weaponRank}；仅绯雪前台范围内` };
  }
  if (rule.id === 'lucilla-weapon' || rule.id === 'lucilla-self') {
    const values = weaponRefinementValues('lucilla', build.actors.lucilla.weaponRank);
    if (rule.id === 'lucilla-weapon') return { ...rule, label: `存帧·全队攻击${percentLabel(values.teamAttackPct)}%`, modifier: { ...rule.modifier, attackPct: values.teamAttackPct }, source: `洛瑟菈｜存帧 R${build.actors.lucilla.weaponRank}；附加霜渐后刷新30秒` };
    return { ...rule, label: `存帧·自身冷凝伤害+${percentLabel(values.selfDamageBonus)}%`, modifier: { ...rule.modifier, damageBonus: values.selfDamageBonus }, source: `洛瑟菈｜存帧 R${build.actors.lucilla.weaponRank}；仅自身，附加霜渐后刷新12秒` };
  }
  return rule;
}

function materializeEffects(rotation: RotationPreset, includePrevious: boolean, build: BuildConfig, invalidActionIds = new Set<string>()) {
  const effects: ActiveEffect[] = [];
  const occurrences = new Map<string, number>();
  const obsoleteStaticEffects = new Set([
    'hiyuki-rust-crit', 'hiyuki-rust-frost',
    // v5及更早存档中的这些规则已由事件状态机接管，不能再次静态物化。
    'suisui-weapon', 'mist', 'hiyuki-snow', 'lucilla-snow-transfer',
    'suisui-shadow-0', 'suisui-shadow-1', 'suisui-shadow-2', 'suisui-shadow-3',
  ]);
  for (const scheduled of rotation.actions) {
    if (invalidActionIds.has(scheduled.id)) continue;
    const occurrence = (occurrences.get(scheduled.actionKey) ?? 0) + 1;
    occurrences.set(scheduled.actionKey, occurrence);
    for (const rule of rotation.effectRules) {
      // 旧浏览器存档曾把雪锈写成“绯雪变奏时直接三层”；现在由事件状态机动态生成。
      if (obsoleteStaticEffects.has(rule.id)) continue;
      if (rule.triggerActionKey !== scheduled.actionKey || (rule.triggerOccurrence && rule.triggerOccurrence !== occurrence)) continue;
      const adjustedRule = effectRuleForBuild(rule, build);
      const actionTimeStop = ACTIONS[scheduled.actionKey]?.timeStopFrames ?? 0;
      const startFrame = scheduled.startFrame + Math.max(0, adjustedRule.startOffsetFrames - actionTimeStop);
      effects.push({ ...adjustedRule, startFrame, endFrame: startFrame + adjustedRule.durationFrames });
      if (includePrevious && startFrame + adjustedRule.durationFrames > rotation.cycleFrames) {
        effects.push({ ...adjustedRule, id: `${adjustedRule.id}-previous`, label: `${adjustedRule.label}（上轮）`, startFrame: startFrame - rotation.cycleFrames, endFrame: startFrame + adjustedRule.durationFrames - rotation.cycleFrames });
      }
    }
  }
  return effects;
}

function effectApplies(effect: ActiveEffect, actorId: ActorId, activeActorId: ActorId, frame: number, damageClass: import('./types').DamageClass, tag: DamageTag) {
  return frame >= effect.startFrame && frame < effect.endFrame
    && (effect.targetActors === 'team' || effect.targetActors.includes(actorId))
    && (!effect.requiredActiveActorId || effect.requiredActiveActorId === activeActorId)
    && (!effect.damageClasses || effect.damageClasses.includes(damageClass))
    && (!effect.tags || effect.tags.includes(tag));
}

function activeEffectsAt(effects: ActiveEffect[], actorId: ActorId, activeActorId: ActorId, frame: number, damageClass: import('./types').DamageClass, tag: DamageTag) {
  const newest = new Map<string, ActiveEffect>();
  for (const effect of effects) {
    if (!effectApplies(effect, actorId, activeActorId, frame, damageClass, tag)) continue;
    const key = effect.id.replace(/-previous$/, '');
    const current = newest.get(key);
    if (!current || effect.startFrame > current.startFrame) newest.set(key, effect);
  }
  return [...newest.values()];
}

function sumModifiers(effects: ActiveEffect[]): Required<EffectModifier> {
  return effects.reduce((sum, effect) => {
    if (effect.auditOnly) return sum;
    for (const key of Object.keys(sum) as (keyof EffectModifier)[]) sum[key] += effect.modifier[key] ?? 0;
    return sum;
  }, { multiplierBonus: 0, attackPct: 0, hpPct: 0, damageBonus: 0, amplify: 0, critRate: 0, critDamage: 0, resistanceShred: 0, defIgnore: 0, frostAmplify: 0, harmonyAmplify: 0, defReduction: 0, independent: 0 });
}

function effectAudit(effects: ActiveEffect[], frame: number) {
  return effects.map((effect) => {
    const impacts: Array<{ zone: import('./types').FormulaZone; stat: string; value: number }> = [];
    if (effect.modifier.multiplierBonus) impacts.push({ zone: '技能倍率', stat: '伤害倍率提升', value: effect.modifier.multiplierBonus });
    if (effect.modifier.attackPct) impacts.push({ zone: '缩放属性', stat: '攻击力%', value: effect.modifier.attackPct });
    if (effect.modifier.hpPct) impacts.push({ zone: '缩放属性', stat: '生命值%', value: effect.modifier.hpPct });
    if (effect.modifier.damageBonus) impacts.push({ zone: '增伤区', stat: '伤害加成', value: effect.modifier.damageBonus });
    if (effect.modifier.amplify) impacts.push({ zone: '加深区', stat: '伤害加深', value: effect.modifier.amplify });
    if (effect.modifier.frostAmplify) impacts.push({ zone: '加深区', stat: '霜冻/霜渐专项加深', value: effect.modifier.frostAmplify });
    if (effect.modifier.harmonyAmplify) impacts.push({ zone: '谐破增幅', stat: '谐度破坏增幅', value: effect.modifier.harmonyAmplify });
    if (effect.modifier.critRate) impacts.push({ zone: '暴击区', stat: '暴击率', value: effect.modifier.critRate });
    if (effect.modifier.critDamage) impacts.push({ zone: '暴击区', stat: '暴击伤害', value: effect.modifier.critDamage });
    if (effect.modifier.defIgnore) impacts.push({ zone: '防御区', stat: '无视防御', value: effect.modifier.defIgnore });
    if (effect.modifier.defReduction) impacts.push({ zone: '防御区', stat: '敌方防御降低', value: effect.modifier.defReduction });
    if (effect.modifier.resistanceShred) impacts.push({ zone: '抗性区', stat: '敌方冷凝抗性降低', value: effect.modifier.resistanceShred });
    if (effect.modifier.independent) impacts.push({ zone: '独立乘区', stat: '独立乘算', value: effect.modifier.independent });
    const remainingFrames = effect.permanent ? 0 : Math.max(0, effect.endFrame - frame);
    return { id: effect.id, label: effect.label, source: effect.source, sourceActorId: effect.sourceActorId,
      sourceActorName: ACTORS[effect.sourceActorId].name, kind: effect.kind, permanent: Boolean(effect.permanent || effect.auditOnly),
      remainingFrames, remainingSeconds: remainingFrames / 60, impacts };
  });
}

function tagBonus(panel: ActorPanel, tag: DamageTag) {
  if (tag === 'normal') return panel.normalDamage;
  if (tag === 'heavy') return panel.heavyDamage;
  if (tag === 'skill') return panel.skillDamage;
  if (tag === 'liberation') return panel.liberationDamage;
  if (tag === 'echo') return panel.echoDamage;
  return 0;
}

function tagBonusItems(panel: ActorPanel, tag: DamageTag) {
  if (tag === 'normal') return panel.breakdown.normalDamage;
  if (tag === 'heavy') return panel.breakdown.heavyDamage;
  if (tag === 'skill') return panel.breakdown.skillDamage;
  if (tag === 'liberation') return panel.breakdown.liberationDamage;
  if (tag === 'echo') return panel.breakdown.echoDamage;
  return [];
}

function effectFormulaItems(effects: ActiveEffect[], key: keyof EffectModifier, label: string): FormulaSourceItem[] {
  return effects.flatMap((effect) => {
    if (effect.auditOnly) return [];
    const value = effect.modifier[key] ?? 0;
    return value ? [{
      id: `${effect.id}:${key}`,
      label: `${ACTORS[effect.sourceActorId].name}·${effect.label}（${label}）`,
      source: effect.source,
      value,
      unit: 'percent' as const,
    }] : [];
  });
}

const sumFormulaItems = (items: FormulaSourceItem[]) => items.reduce((sum, item) => sum + item.value, 0);

function makeDirectAudit(args: {
  actorId: ActorId; actionId: string; actionName: string; hitId: string; hitLabel: string;
  frame: number; mv: number; tag: DamageTag; panel: ActorPanel; effects: ActiveEffect[];
  build: BuildConfig; source: string; frostCap: number; stacksBefore: number; stacksAfter: number; defIgnore?: number;
  snowRustStacks: number; scaleStat?: 'attack' | 'hp';
  auditCategory?: DamageAuditCategory; sourceGroup?: string; parentHitId?: string;
}): HitAudit {
  const buffs = args.effects.filter((effect) => effect.kind === 'buff');
  const debuffs = args.effects.filter((effect) => effect.kind === 'debuff');
  const buffMod = sumModifiers(buffs);
  const debuffMod = sumModifiers(debuffs);
  const usesHp = args.scaleStat === 'hp';
  const baseStat = usesHp ? args.panel.baseHp : args.panel.baseAttack;
  const panelPct = usesHp ? args.panel.hpPct : args.panel.attackPct;
  const flatStat = usesHp ? args.panel.flatHp : args.panel.flatAttack;
  const dynamicPct = usesHp ? buffMod.hpPct : buffMod.attackPct;
  const scaler = baseStat * (1 + panelPct + dynamicPct) + flatStat;
  const statLabel = usesHp ? '生命值' : '攻击力';
  const baseItems = usesHp ? args.panel.breakdown.baseHp : args.panel.breakdown.baseAttack;
  const pctItems = [
    ...(usesHp ? args.panel.breakdown.hpPct : args.panel.breakdown.attackPct),
    ...effectFormulaItems(buffs, usesHp ? 'hpPct' : 'attackPct', `${statLabel}%`),
  ];
  const flatItems = usesHp ? args.panel.breakdown.flatHp : args.panel.breakdown.flatAttack;
  const multiplierItems = effectFormulaItems(buffs, 'multiplierBonus', '伤害倍率提升');
  const effectiveMv = args.mv * (1 + buffMod.multiplierBonus);
  const damageBonusItems = [
    ...args.panel.breakdown.glacioDamage,
    ...tagBonusItems(args.panel, args.tag),
    ...effectFormulaItems(buffs, 'damageBonus', '伤害加成'),
  ];
  const amplifyItems = [
    ...effectFormulaItems(buffs, 'amplify', '伤害加深'),
    ...effectFormulaItems(debuffs, 'amplify', '伤害加深'),
  ];
  const critRateItems = [...args.panel.breakdown.critRate, ...effectFormulaItems(buffs, 'critRate', '暴击率')];
  const critDamageItems = [...args.panel.breakdown.critDamage, ...effectFormulaItems(buffs, 'critDamage', '暴击伤害')];
  const independentItems = effectFormulaItems(buffs, 'independent', '独立乘算');
  const defIgnoreItems = [
    ...(args.defIgnore ? [{ id: `${args.hitId}:def-ignore`, label: `${args.hitLabel}自带无视防御`, source: args.source, value: args.defIgnore, unit: 'percent' as const }] : []),
    ...effectFormulaItems(buffs, 'defIgnore', '无视防御'),
  ];
  const defReductionItems = effectFormulaItems(debuffs, 'defReduction', '敌方防御降低');
  const resistanceShredItems = effectFormulaItems(debuffs, 'resistanceShred', '冷凝抗性降低');
  const result = calculateDirectDamage({
    scaler, mv: effectiveMv, damageBonus: args.panel.glacioDamage + tagBonus(args.panel, args.tag) + buffMod.damageBonus,
    amplify: buffMod.amplify + debuffMod.amplify, critRate: args.panel.critRate + buffMod.critRate, critDamage: args.panel.critDamage + buffMod.critDamage,
    enemyDefense: args.build.target.defense, resistance: args.build.target.resistance - debuffMod.resistanceShred,
    defIgnore: (args.defIgnore ?? 0) + buffMod.defIgnore, defReduction: debuffMod.defReduction, independent: 1 + buffMod.independent,
  });
  return {
    hitId: args.hitId, actionId: args.actionId, frame: args.frame, actorId: args.actorId,
    actorName: ACTORS[args.actorId].name, actionName: args.actionName, hitLabel: args.hitLabel,
    damageClass: 'direct', tag: args.tag, mv: effectiveMv, scaler, baseDamage: result.baseDamage,
    damageBonusMultiplier: result.damageBonusMultiplier, amplifyMultiplier: result.amplifyMultiplier,
    defenseMultiplier: result.defenseMultiplier, resistanceMultiplier: result.resistanceMultiplier,
    critRate: args.panel.critRate + buffMod.critRate, critDamage: args.panel.critDamage + buffMod.critDamage,
    normalDamage: result.normal, critDamageValue: result.crit, expectedDamage: result.expected,
    activeEffects: args.effects.map((effect) => effect.label),
    activeBuffs: buffs.map((effect) => effect.label), activeDebuffs: debuffs.map((effect) => effect.label),
    buffDetails: effectAudit(buffs, args.frame), debuffDetails: effectAudit(debuffs, args.frame),
    formulaParts: [
      { zone: '缩放属性', value: scaler, expression: `${statLabel} = ${baseStat.toFixed(2)} × (1 + ${(panelPct + dynamicPct).toFixed(4)}) + ${flatStat.toFixed(2)}`,
        breakdown: [
          { label: `基础${statLabel}`, subtotal: baseStat, expression: usesHp ? '角色基础生命值' : '角色白值 + 武器白值', items: baseItems },
          { label: `${statLabel}百分比`, subtotal: panelPct + dynamicPct, expression: '所有静态词条与当前命中Buff相加', items: pctItems },
          { label: `固定${statLabel}`, subtotal: flatStat, expression: '声骸固定主属性与固定副词条相加', items: flatItems },
        ] },
      { zone: '技能倍率', value: effectiveMv, expression: `${(args.mv * 100).toFixed(2)}% × (1 + ${buffMod.multiplierBonus.toFixed(4)})`, breakdown: [
        { label: '动作基础倍率', subtotal: args.mv, items: [{ id: `${args.hitId}:mv`, label: args.hitLabel, source: args.source, value: args.mv, unit: 'percent' }] },
        { label: '共鸣链倍率提升', subtotal: buffMod.multiplierBonus, items: multiplierItems },
      ] },
      { zone: '增伤区', value: result.damageBonusMultiplier, expression: `1 + ${sumFormulaItems(damageBonusItems).toFixed(4)}`,
        breakdown: [{ label: '伤害加成', subtotal: sumFormulaItems(damageBonusItems), items: damageBonusItems }] },
      { zone: '加深区', value: result.amplifyMultiplier, expression: `1 + ${sumFormulaItems(amplifyItems).toFixed(4)}`,
        breakdown: [{ label: '伤害加深', subtotal: sumFormulaItems(amplifyItems), items: amplifyItems }] },
      { zone: '暴击区', value: critExpectedMultiplier(args.panel.critRate + buffMod.critRate, args.panel.critDamage + buffMod.critDamage), expression: `1 + ${(args.panel.critRate + buffMod.critRate).toFixed(4)} × (${(args.panel.critDamage + buffMod.critDamage).toFixed(4)} - 1)`,
        breakdown: [
          { label: '暴击率', subtotal: sumFormulaItems(critRateItems), items: critRateItems },
          { label: '暴击伤害', subtotal: sumFormulaItems(critDamageItems), items: critDamageItems },
        ] },
      { zone: '独立乘区', value: 1 + buffMod.independent, expression: `1 + ${buffMod.independent.toFixed(4)}`,
        breakdown: [{ label: '独立乘算', subtotal: buffMod.independent, items: independentItems }] },
      { zone: '防御区', value: result.defenseMultiplier, expression: `1520 / [1520 + ${args.build.target.defense} × (1-${sumFormulaItems(defIgnoreItems).toFixed(4)}) × (1-${sumFormulaItems(defReductionItems).toFixed(4)})]`,
        breakdown: [
          { label: '敌方基础防御', subtotal: args.build.target.defense, items: [{ id: 'target:defense', label: '目标防御力', source: `${args.build.target.level}级目标配置`, value: args.build.target.defense, unit: 'flat' }] },
          { label: '无视防御', subtotal: sumFormulaItems(defIgnoreItems), items: defIgnoreItems },
          { label: '防御降低', subtotal: sumFormulaItems(defReductionItems), items: defReductionItems },
        ] },
      { zone: '抗性区', value: result.resistanceMultiplier, expression: `目标抗性 ${(args.build.target.resistance * 100).toFixed(1)}% - 减抗 ${(sumFormulaItems(resistanceShredItems) * 100).toFixed(1)}%`,
        breakdown: [
          { label: '目标基础抗性', subtotal: args.build.target.resistance, items: [{ id: 'target:resistance', label: '目标冷凝抗性', source: '目标配置', value: args.build.target.resistance, unit: 'percent' }] },
          { label: '抗性降低', subtotal: sumFormulaItems(resistanceShredItems), items: resistanceShredItems },
        ] },
    ], frostCap: args.frostCap,
    frostStacksBefore: args.stacksBefore, frostStacksAfter: args.stacksAfter, snowRustStacks: args.snowRustStacks, source: args.source,
    auditCategory: args.auditCategory ?? 'direct', sourceGroup: args.sourceGroup ?? '动作原生伤害',
    triggerSourceSegmentId: args.actionId, parentHitId: args.parentHitId,
  };
}

function makeFrostAudit(args: {
  actorId: ActorId; actionId: string; actionName: string; hitId: string; hitLabel: string;
  frame: number; statusMv: number; effects: ActiveEffect[]; build: BuildConfig; cap: number; before: number; after: number; snowRustStacks: number;
  auditCategory?: DamageAuditCategory; sourceGroup?: string; parentHitId?: string;
}): HitAudit {
  const buffs = args.effects.filter((effect) => effect.kind === 'buff');
  const debuffs = args.effects.filter((effect) => effect.kind === 'debuff');
  const buffMod = sumModifiers(buffs);
  const debuffMod = sumModifiers(debuffs);
  const frostAmplify = buffMod.frostAmplify + debuffMod.frostAmplify;
  const frostAmplifyItems = [
    ...effectFormulaItems(buffs, 'frostAmplify', '霜冻/霜渐专项加深'),
    ...effectFormulaItems(debuffs, 'frostAmplify', '霜冻/霜渐专项加深'),
  ];
  const independent = buffMod.independent + debuffMod.independent;
  const independentItems = [
    ...effectFormulaItems(buffs, 'independent', '最终伤害提升'),
    ...effectFormulaItems(debuffs, 'independent', '最终伤害提升'),
  ];
  const defReductionItems = effectFormulaItems(debuffs, 'defReduction', '敌方防御降低');
  const resistanceShredItems = effectFormulaItems(debuffs, 'resistanceShred', '冷凝抗性降低');
  const result = calculateFrostbiteDamage({ statusMv: args.statusMv, amplify: frostAmplify,
    independent: 1 + independent, enemyDefense: args.build.target.defense,
    resistance: args.build.target.resistance - debuffMod.resistanceShred, defReduction: debuffMod.defReduction });
  return {
    hitId: args.hitId, actionId: args.actionId, frame: args.frame, actorId: args.actorId,
    actorName: ACTORS[args.actorId].name, actionName: args.actionName, hitLabel: args.hitLabel,
    damageClass: 'frostbite', tag: 'frostbite', mv: args.statusMv, scaler: FROST_BASE,
    baseDamage: result.baseDamage, damageBonusMultiplier: 1, amplifyMultiplier: result.amplifyMultiplier,
    defenseMultiplier: result.defenseMultiplier, resistanceMultiplier: result.resistanceMultiplier,
    critRate: 0, critDamage: 1, normalDamage: result.damage, critDamageValue: result.damage, expectedDamage: result.damage,
    activeEffects: args.effects.map((effect) => effect.label),
    activeBuffs: buffs.map((effect) => effect.label), activeDebuffs: debuffs.map((effect) => effect.label),
    buffDetails: effectAudit(buffs, args.frame), debuffDetails: effectAudit(debuffs, args.frame),
    formulaParts: [
      { zone: '缩放属性', value: FROST_BASE, expression: '等级常量 3674', breakdown: [{ label: '异常等级常量', subtotal: FROST_BASE, items: [
        { id: 'frost:level-base', label: '90级异常基础值', source: '《鸣潮动作数据汇总》base!AN145:AO145', value: FROST_BASE, unit: 'flat' },
      ] }] },
      { zone: '技能倍率', value: args.statusMv, expression: `异常倍率 ${(args.statusMv * 100).toFixed(2)}%`, breakdown: [{ label: '霜冻异常倍率', subtotal: args.statusMv, items: [
        { id: `${args.hitId}:status-mv`, label: `${args.cap}层上限对应倍率`, source: '《鸣潮动作数据汇总》伤害计算!D1066、D1068、K1072', value: args.statusMv, unit: 'percent' },
      ] }] },
      { zone: '增伤区', value: 1, expression: '霜冻/霜渐不吃常规增伤', breakdown: [{ label: '常规增伤', subtotal: 0, expression: '此伤害类型固定不读取', items: [] }] },
      { zone: '加深区', value: result.amplifyMultiplier, expression: frostAmplify
        ? `1 + ${frostAmplify.toFixed(4)}（同一专项加深区相加）`
        : '无异常伤害专项加深', breakdown: [{ label: '异常伤害专项加深', subtotal: frostAmplify, items: frostAmplifyItems }] },
      { zone: '暴击区', value: 1, expression: '不可暴击', breakdown: [{ label: '暴击规则', subtotal: 1, expression: '霜冻/霜渐伤害固定不暴击', items: [] }] },
      { zone: '独立乘区', value: result.independentMultiplier, expression: `1 + ${independent.toFixed(4)}`, breakdown: [{ label: '最终伤害提升', subtotal: independent, expression: independent ? '最终伤害提升独立于异常专项加深' : '当前无额外独立乘算', items: independentItems }] },
      { zone: '防御区', value: result.defenseMultiplier, expression: `1520 / [1520 + ${args.build.target.defense} × (1-${sumFormulaItems(defReductionItems).toFixed(4)})]`, breakdown: [
        { label: '敌方基础防御', subtotal: args.build.target.defense, items: [{ id: 'target:defense', label: '目标防御力', source: `${args.build.target.level}级目标配置`, value: args.build.target.defense, unit: 'flat' }] },
        { label: '防御降低', subtotal: sumFormulaItems(defReductionItems), items: defReductionItems },
      ] },
      { zone: '抗性区', value: result.resistanceMultiplier, expression: `目标抗性 ${(args.build.target.resistance * 100).toFixed(1)}% - 减抗 ${(sumFormulaItems(resistanceShredItems) * 100).toFixed(1)}%`, breakdown: [
        { label: '目标基础抗性', subtotal: args.build.target.resistance, items: [{ id: 'target:resistance', label: '目标冷凝抗性', source: '目标配置', value: args.build.target.resistance, unit: 'percent' }] },
        { label: '抗性降低', subtotal: sumFormulaItems(resistanceShredItems), items: resistanceShredItems },
      ] },
    ], frostCap: args.cap,
    frostStacksBefore: args.before, frostStacksAfter: args.after, snowRustStacks: args.snowRustStacks,
    source: '《鸣潮动作数据汇总》伤害计算!D1066、D1068、K1072；base!AN145:AO145；dmg!AQ41/AT41',
    auditCategory: args.auditCategory ?? 'effect', sourceGroup: args.sourceGroup ?? '霜冻效应',
    triggerSourceSegmentId: args.actionId, parentHitId: args.parentHitId,
  };
}

function makeHarmonyAudit(args: {
  actorId: ActorId; actionId: string; actionName: string; hitId: string; hitLabel: string;
  frame: number; actionCoefficient: number; effects: ActiveEffect[]; build: BuildConfig;
  frostCap: number; frostStacks: number; snowRustStacks: number; source: string;
}): HitAudit {
  // 普通攻击/增伤/暴击类 Buff 不进入谐破公式；这里只保留公式明确读取的专项增幅、减防和抗性变化。
  const buffs = args.effects.filter((effect) => effect.kind === 'buff' && Boolean(effect.modifier.harmonyAmplify));
  const debuffs = args.effects.filter((effect) => effect.kind === 'debuff'
    && Boolean(effect.modifier.harmonyAmplify || effect.modifier.defReduction || effect.modifier.resistanceShred));
  const buffMod = sumModifiers(buffs);
  const debuffMod = sumModifiers(debuffs);
  const harmonyAmplifyItems = [
    ...effectFormulaItems(buffs, 'harmonyAmplify', '谐度破坏增幅'),
    ...effectFormulaItems(debuffs, 'harmonyAmplify', '谐度破坏增幅'),
  ];
  const defReductionItems = effectFormulaItems(debuffs, 'defReduction', '敌方防御降低');
  const resistanceShredItems = effectFormulaItems(debuffs, 'resistanceShred', '抗性降低');
  const result = calculateHarmonyDestructionDamage({
    actionCoefficient: args.actionCoefficient,
    targetCost: args.build.target.cost,
    targetWeaknessValue: args.build.target.weaknessValue,
    harmonyAmplify: buffMod.harmonyAmplify + debuffMod.harmonyAmplify,
    enemyDefense: args.build.target.defense,
    resistance: args.build.target.resistance - debuffMod.resistanceShred,
    defReduction: debuffMod.defReduction,
  });
  return {
    hitId: args.hitId, actionId: args.actionId, frame: args.frame, actorId: args.actorId,
    actorName: ACTORS[args.actorId].name, actionName: args.actionName, hitLabel: args.hitLabel,
    damageClass: 'harmony', tag: 'harmony', mv: args.actionCoefficient, scaler: result.levelBase,
    baseDamage: result.baseDamage, damageBonusMultiplier: 1, amplifyMultiplier: result.amplifyMultiplier,
    defenseMultiplier: result.defenseMultiplier, resistanceMultiplier: result.resistanceMultiplier,
    critRate: 0, critDamage: 1, normalDamage: result.damage, critDamageValue: result.damage, expectedDamage: result.damage,
    activeEffects: [...buffs, ...debuffs].map((effect) => effect.label),
    activeBuffs: buffs.map((effect) => effect.label), activeDebuffs: debuffs.map((effect) => effect.label),
    buffDetails: effectAudit(buffs, args.frame), debuffDetails: effectAudit(debuffs, args.frame),
    formulaParts: [
      { zone: '等级基值', value: result.levelBase, expression: '90级谐破基值 3,865,000', breakdown: [{ label: '等级基值', subtotal: result.levelBase, items: [
        { id: 'harmony:level-base', label: '90级谐破基础值', source: '《鸣潮动作数据汇总》base!AN145:AP145', value: result.levelBase, unit: 'flat' },
      ] }] },
      { zone: '目标COST档', value: result.tier.costScale * result.tier.correction, expression: `${result.tier.label}：U×V=${(result.tier.costScale * result.tier.correction).toFixed(8)}，相对1C约 ${result.tier.relativeTo1C.toFixed(4)}倍`, breakdown: [{ label: '目标档位', subtotal: result.tier.costScale * result.tier.correction, items: [
        { id: 'harmony:cost-scale', label: `${result.tier.label}档位系数`, source: '《鸣潮动作数据汇总》base!S58:V58', value: result.tier.costScale, unit: 'multiplier' },
        { id: 'harmony:cost-correction', label: '档位修正系数', source: '《鸣潮动作数据汇总》base!S58:V58', value: result.tier.correction, unit: 'multiplier' },
      ] }] },
      { zone: '目标Weakness', value: result.weaknessMultiplier, expression: `${args.build.target.weaknessValue} × 0.0001`, breakdown: [{ label: 'Weakness', subtotal: result.weaknessMultiplier, items: [
        { id: 'target:weakness', label: '目标Weakness配置', source: '目标配置', value: result.weaknessMultiplier, unit: 'multiplier' },
      ] }] },
      { zone: '破坏动作系数', value: args.actionCoefficient, expression: `${args.hitLabel}：${args.actionCoefficient.toFixed(4)}`, breakdown: [{ label: '动作系数', subtotal: args.actionCoefficient, items: [
        { id: `${args.hitId}:harmony-coefficient`, label: args.hitLabel, source: args.source, value: args.actionCoefficient, unit: 'multiplier' },
      ] }] },
      { zone: '谐破增幅', value: result.amplifyMultiplier, expression: `1 + ${(result.amplifyMultiplier - 1).toFixed(4)}`, breakdown: [{ label: '谐度破坏增幅', subtotal: sumFormulaItems(harmonyAmplifyItems), items: harmonyAmplifyItems }] },
      { zone: '防御区', value: result.defenseMultiplier, expression: `1520 / [1520 + ${args.build.target.defense} × (1-${sumFormulaItems(defReductionItems).toFixed(4)})]`, breakdown: [
        { label: '敌方基础防御', subtotal: args.build.target.defense, items: [{ id: 'target:defense', label: '目标防御力', source: `${args.build.target.level}级目标配置`, value: args.build.target.defense, unit: 'flat' }] },
        { label: '防御降低', subtotal: sumFormulaItems(defReductionItems), items: defReductionItems },
      ] },
      { zone: '抗性区', value: result.resistanceMultiplier, expression: `目标抗性 ${(args.build.target.resistance * 100).toFixed(1)}% - 减抗 ${(sumFormulaItems(resistanceShredItems) * 100).toFixed(1)}%`, breakdown: [
        { label: '目标基础抗性', subtotal: args.build.target.resistance, items: [{ id: 'target:resistance', label: '目标抗性', source: '目标配置', value: args.build.target.resistance, unit: 'percent' }] },
        { label: '抗性降低', subtotal: sumFormulaItems(resistanceShredItems), items: resistanceShredItems },
      ] },
    ],
    frostCap: args.frostCap, frostStacksBefore: args.frostStacks, frostStacksAfter: args.frostStacks,
    snowRustStacks: args.snowRustStacks,
    source: `${args.source}；目标档位 base!S58:V58；等级基值 base!AN145:AP145`,
    auditCategory: 'effect', sourceGroup: '谐度破坏', triggerSourceSegmentId: args.actionId,
  };
}

const AUDIT_CATEGORY_LABELS: Record<DamageAuditCategory, string> = {
  direct: '直伤',
  effect: '效应伤害',
  additional: '附加伤害',
};

function summarizeHits(hits: HitAudit[]) {
  return {
    totalNormal: hits.reduce((sum, hit) => sum + hit.normalDamage, 0),
    totalCrit: hits.reduce((sum, hit) => sum + hit.critDamageValue, 0),
    totalExpected: hits.reduce((sum, hit) => sum + hit.expectedDamage, 0),
  };
}

/**
 * 分类/段落跨越多个倍率不同的 hit 时不存在唯一的“精确单乘区”。这里展示按期望伤害
 * 加权的综合乘区；伤害总数仍始终由子 hit 直接求和，不用综合值反算，避免舍入漂移。
 */
function aggregateFormulaParts(hits: HitAudit[]): HitAudit['formulaParts'] {
  const zones = [...new Set(hits.flatMap((hit) => hit.formulaParts.map((part) => part.zone)))];
  const totalWeight = hits.reduce((sum, hit) => sum + Math.max(0, hit.expectedDamage), 0);
  return zones.map((zone) => {
    const matching = hits.flatMap((hit) => {
      const part = hit.formulaParts.find((item) => item.zone === zone);
      return part ? [{ part, weight: Math.max(0, hit.expectedDamage) }] : [];
    });
    const denominator = matching.reduce((sum, item) => sum + item.weight, 0);
    const value = denominator > 0
      ? matching.reduce((sum, item) => sum + item.part.value * item.weight, 0) / denominator
      : matching.reduce((sum, item) => sum + item.part.value, 0) / Math.max(1, matching.length);
    const groupMap = new Map<string, NonNullable<HitAudit['formulaParts'][number]['breakdown']>[number]>();
    for (const { part } of matching) {
      for (const group of part.breakdown ?? []) {
        const existing = groupMap.get(group.label);
        if (!existing) {
          groupMap.set(group.label, { ...group, items: [...group.items] });
          continue;
        }
        const keys = new Set(existing.items.map((item) => `${item.id}|${item.value}`));
        existing.items.push(...group.items.filter((item) => !keys.has(`${item.id}|${item.value}`)));
        if (existing.subtotal !== group.subtotal) existing.subtotal = undefined;
        if (existing.expression !== group.expression) existing.expression = '本段不同子 hit 的覆盖来源合集；精确值请展开具体 hit';
      }
    }
    return {
      zone,
      value,
      expression: `${hits.length} 个子 hit 期望伤害加权综合${totalWeight ? '' : '（零伤害等权）'}`,
      breakdown: [...groupMap.values()],
      aggregated: true,
    };
  });
}

function buildDamageSegments(
  rotation: RotationPreset,
  hits: HitAudit[],
  triggers: TriggerAudit[],
  effectStackAudits: EffectStackAudit[],
  initialFrostStacks: number,
): DamageSegmentAudit[] {
  const categories = Object.keys(AUDIT_CATEGORY_LABELS) as DamageAuditCategory[];
  const chronologicalChanges = effectStackAudits.slice().sort((a, b) => a.frame - b.frame);
  const stacksAt = (frame: number, inclusive: boolean) => {
    let stacks = initialFrostStacks;
    for (const change of chronologicalChanges) {
      if (change.frame > frame || (!inclusive && change.frame === frame)) break;
      stacks = change.after;
    }
    return stacks;
  };
  return rotation.actions.map((scheduled, index) => {
    const action = ACTIONS[scheduled.actionKey];
    const segmentHits = hits.filter((hit) => hit.triggerSourceSegmentId === scheduled.id);
    const groups: DamageAuditGroup[] = categories.map((category) => {
      const categoryHits = segmentHits.filter((hit) => hit.auditCategory === category);
      const sourceMap = new Map<string, HitAudit[]>();
      for (const hit of categoryHits) sourceMap.set(hit.sourceGroup, [...(sourceMap.get(hit.sourceGroup) ?? []), hit]);
      const sources: DamageAuditSourceGroup[] = [...sourceMap.entries()].map(([label, sourceHits], sourceIndex) => ({
        id: `${scheduled.id}:${category}:source-${sourceIndex}`,
        label,
        actorId: sourceHits[0]?.actorId ?? action?.actorId ?? 'suisui',
        actorName: sourceHits[0]?.actorName ?? ACTORS[action?.actorId ?? 'suisui'].name,
        hits: sourceHits,
        ...summarizeHits(sourceHits),
        formulaParts: aggregateFormulaParts(sourceHits),
      }));
      return {
        category,
        label: AUDIT_CATEGORY_LABELS[category],
        hits: categoryHits,
        sources,
        ...summarizeHits(categoryHits),
        formulaParts: aggregateFormulaParts(categoryHits),
      };
    });
    const endFrame = rotation.actions[index + 1]?.startFrame ?? rotation.cycleFrames;
    const stackChanges = effectStackAudits.filter((change) => change.actionId === scheduled.id).sort((a, b) => a.frame - b.frame);
    return {
      actionId: scheduled.id,
      actionKey: scheduled.actionKey,
      actorId: action?.actorId ?? 'suisui',
      actorName: ACTORS[action?.actorId ?? 'suisui'].name,
      actionName: action?.label ?? scheduled.actionKey,
      startFrame: scheduled.startFrame,
      endFrame,
      hitCount: segmentHits.length,
      ...summarizeHits(segmentHits),
      formulaParts: aggregateFormulaParts(segmentHits),
      groups,
      triggers: triggers.filter((trigger) => trigger.actionId === scheduled.id).sort((a, b) => a.frame - b.frame),
      frostStacksAtStart: stacksAt(scheduled.startFrame, false),
      frostStacksAtEnd: stacksAt(endFrame, false),
      frostApplied: stackChanges.reduce((sum, change) => sum + Math.max(0, change.delta), 0),
      frostConsumed: stackChanges.reduce((sum, change) => sum + Math.max(0, -change.delta), 0),
      effectStackChanges: stackChanges,
    };
  });
}

function runOnce(
  build: BuildConfig,
  rotation: RotationPreset,
  includePrevious: boolean,
  initialState?: ReturnType<typeof auditActionResources>['state'],
  initialIntroToken = includePrevious,
  initialSnowRustContributors: ActorId[] = [],
  initialWeaponConcertoCooldownFrames = 0,
  initialRunwuCooldownFrames = 0,
  initialRunwuRecipients: ActorId[] = [],
  initialSnowCritEffect?: ActiveEffect,
  initialSnowExtensionCount = 0,
  initialLastSnowExtension = -Infinity,
  initialSnowTokens: ActorId[] = [],
  initialSnowReadyFrames: Partial<Record<ActorId, number>> = {},
  initialPendingSnowTransferActorId?: ActorId,
  initialFrostStacks = 0,
  initialPendingResourceEvents: ReturnType<typeof auditActionResources>['pendingResourceEvents'] = [],
  initialSuisuiChain3CooldownFrames = 0,
  initialSuisuiChain3Token = false,
  initialHiyukiChain1A1Ready = false,
  initialHiyukiChain1A2Ready = false,
  initialHiyukiChain2SkillBonuses = 0,
) {
  const panels = Object.fromEntries((Object.keys(ACTORS) as ActorId[]).map((id) => [id, buildPanel(build, id)])) as Record<ActorId, ActorPanel>;
  const energyRegen = Object.fromEntries((Object.keys(ACTORS) as ActorId[]).map((id) => [id, panels[id].energyRegen])) as Record<ActorId, number>;
  const freshStartup = !includePrevious && initialState == null;
  const resourceInitialState = initialState ?? Object.fromEntries(
    (Object.keys(ACTORS) as ActorId[]).map((id) => [id, emptyResources(id)]),
  ) as Record<ActorId, ReturnType<typeof emptyResources>>;
  let hiyukiChain2SkillBonuses = initialHiyukiChain2SkillBonuses;
  if (freshStartup && build.actors.hiyuki.chain >= 2) {
    // 2链无常世：战前脱战满4秒，并按预求身预热计算武霜与后两次技能的寒意强化。
    resourceInitialState.hiyuki.forte4 = 3;
    resourceInitialState.hiyuki.forte2 = 3;
    hiyukiChain2SkillBonuses = 2;
  }
  const resourceAudit = auditActionResources(
    rotation.actions,
    energyRegen,
    resourceInitialState,
    initialIntroToken,
    initialWeaponConcertoCooldownFrames,
    rotation.cycleFrames,
    initialPendingResourceEvents,
    build,
    initialSuisuiChain3CooldownFrames,
    initialSuisuiChain3Token,
    hiyukiChain2SkillBonuses,
  );
  const invalidActionIds = new Set(resourceAudit.invalidActionIds);
  const suisuiErPercent = panels.suisui.energyRegen * 100;
  const mistAttack = Math.min(0.5, Math.max(0, (suisuiErPercent - 200) / 0.12 * 0.001));
  const featherAttack = Math.min(0.25, panels.suisui.energyRegen * 0.1);
  const shadowDamage = Math.min(0.12, Math.max(0, suisuiErPercent - 200) * 0.002);
  const effects = materializeEffects(rotation, includePrevious, build, invalidActionIds).map((effect) => {
    if (effect.id.startsWith('mist')) return { ...effect, label: `烟岚·攻击提升${(mistAttack * 100).toFixed(1)}%`, modifier: { ...effect.modifier, attackPct: mistAttack } };
    if (effect.id.startsWith('feather-')) return { ...effect, label: effect.label.replace('25%', `${(featherAttack * 100).toFixed(1)}%`), modifier: { ...effect.modifier, attackPct: featherAttack } };
    if (effect.id.startsWith('suisui-shadow-')) return { ...effect, label: `重明照影·伤害提升${(shadowDamage * 100).toFixed(1)}%`, modifier: { ...effect.modifier, damageBonus: shadowDamage } };
    return effect;
  });
  const pushBuildEffect = (effect: ActiveEffect) => {
    effects.push(effect);
    if (includePrevious && effect.endFrame > rotation.cycleFrames) {
      effects.push({ ...effect, id: `${effect.id}-previous`, label: `${effect.label}（上轮）`,
        startFrame: effect.startFrame - rotation.cycleFrames, endFrame: effect.endFrame - rotation.cycleFrames });
    }
  };
  if (build.actors.hiyuki.chain >= 4) {
    const triggerKeys = new Set(['hiyuki_skill_normal', 'hiyuki_skill_ground', 'hiyuki_skill_air']);
    for (const scheduled of rotation.actions.filter((item) => triggerKeys.has(item.actionKey) && !invalidActionIds.has(item.id))) {
      pushBuildEffect({ id: `hiyuki-chain4-${scheduled.id}`, label: '绯雪4链·全队伤害+20%', sourceActorId: 'hiyuki', kind: 'buff',
        startFrame: scheduled.startFrame, endFrame: scheduled.startFrame + 1800, targetActors: 'team', damageClasses: ['direct'],
        modifier: { damageBonus: 0.2 }, source: '绯雪｜4链·有如苇草浮沉；施放共鸣技能后持续30秒' });
    }
  }
  if (build.actors.lucilla.chain >= 1) {
    for (const scheduled of rotation.actions.filter((item) => item.actionKey === 'lucilla_skill' && !invalidActionIds.has(item.id))) {
      const startFrame = scheduled.startFrame + 70;
      pushBuildEffect({ id: `lucilla-chain1-${scheduled.id}`, label: '洛瑟菈1链·暴击+20%', sourceActorId: 'lucilla', kind: 'buff',
        startFrame, endFrame: startFrame + 600, targetActors: ['lucilla'], damageClasses: ['direct'],
        modifier: { critRate: 0.2 }, source: '洛瑟菈｜1链·遥远的晌午；施放追光后持续10秒' });
    }
  }
  if (build.actors.lucilla.chain >= 2) {
    for (const scheduled of rotation.actions.filter((item) => item.actionKey === 'lucilla_liberation' && !invalidActionIds.has(item.id))) {
      const finisher = rotation.actions.find((item) => item.startFrame >= scheduled.startFrame
        && item.actionKey === 'lucilla_enhanced_a4' && !invalidActionIds.has(item.id));
      const endFrame = (finisher?.startFrame ?? scheduled.startFrame + 600) + 1800;
      pushBuildEffect({ id: `lucilla-chain2-${scheduled.id}`, label: '洛瑟菈2链·霜渐效应加深80%', sourceActorId: 'lucilla', kind: 'debuff',
        startFrame: scheduled.startFrame, endFrame, targetActors: 'team', damageClasses: ['frostbite'],
        modifier: { frostAmplify: 0.8 }, source: '洛瑟菈｜2链·酣睡的月光；霜渐模态追忆期间及退出后30秒' });
    }
  }
  const hiyukiWeapon = weaponRefinementValues('hiyuki', build.actors.hiyuki.weaponRank);
  const lucillaWeapon = weaponRefinementValues('lucilla', build.actors.lucilla.weaponRank);
  const suisuiWeapon = weaponRefinementValues('suisui', build.actors.suisui.weaponRank);
  effects.push(
    { id: 'panel-hiyuki-weapon-attack', label: `灼霜·攻击+${percentLabel(hiyukiWeapon.staticPct)}%`, sourceActorId: 'hiyuki', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['hiyuki'], damageClasses: ['direct'], modifier: { attackPct: hiyukiWeapon.staticPct }, source: `绯雪｜灼霜 R${build.actors.hiyuki.weaponRank}；仅自身，已计入面板`, auditOnly: true },
    { id: 'panel-lucilla-weapon-attack', label: `存帧·攻击+${percentLabel(lucillaWeapon.staticPct)}%`, sourceActorId: 'lucilla', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['lucilla'], damageClasses: ['direct'], modifier: { attackPct: lucillaWeapon.staticPct }, source: `洛瑟菈｜存帧 R${build.actors.lucilla.weaponRank}；仅自身，已计入面板`, auditOnly: true },
    { id: 'panel-suisui-weapon-hp', label: `栖霞饮露·生命+${percentLabel(suisuiWeapon.staticPct)}%`, sourceActorId: 'suisui', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['suisui'], damageClasses: ['direct'], modifier: { hpPct: suisuiWeapon.staticPct }, source: `穗穗｜栖霞饮露 R${build.actors.suisui.weaponRank}；仅自身，已计入面板`, auditOnly: true },
    { id: 'panel-hiyuki-sonata-2', label: '雪落无声之愿2件·冷凝+10%', sourceActorId: 'hiyuki', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['hiyuki'], damageClasses: ['direct'], modifier: { damageBonus: 0.1 }, source: '绯雪｜雪落无声之愿2件；仅自身，已计入面板', auditOnly: true },
    { id: 'panel-lucilla-sonata-2', label: '雪落无声之愿2件·冷凝+10%', sourceActorId: 'lucilla', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['lucilla'], damageClasses: ['direct'], modifier: { damageBonus: 0.1 }, source: '洛瑟菈｜雪落无声之愿2件；仅自身，已计入面板', auditOnly: true },
    { id: 'panel-hiyuki-main-echo-cold', label: '虚造神型·冷凝+12%', sourceActorId: 'hiyuki', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['hiyuki'], damageClasses: ['direct'], modifier: { damageBonus: 0.12 }, source: '绯雪｜主声骸首位装配；仅自身，已计入面板', auditOnly: true },
    { id: 'panel-hiyuki-main-echo-liberation', label: '虚造神型·解放+12%', sourceActorId: 'hiyuki', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['hiyuki'], damageClasses: ['direct'], tags: ['liberation'], modifier: { damageBonus: 0.12 }, source: '绯雪｜主声骸首位装配；仅自身，已计入面板', auditOnly: true },
  );
  if (initialSnowCritEffect && initialSnowCritEffect.endFrame > 0) effects.push({ ...initialSnowCritEffect });
  const queue = rotation.actions.flatMap((scheduled) => {
    if (invalidActionIds.has(scheduled.id)) return [];
    const action = ACTIONS[scheduled.actionKey];
    if (!action) return [];
    return [
      ...action.hits.filter((hit) => actionEventOccurs(scheduled, hit.offsetFrames))
        .map((hit) => ({ kind: 'hit' as const, scheduled, action, hit, additional: false,
        frame: scheduled.startFrame + Math.max(0, hit.offsetFrames - (action.timeStopFrames ?? 0)) })),
      ...(action.triggeredHits ?? []).filter((hit) => actionEventOccurs(scheduled, hit.offsetFrames))
        .map((hit) => ({ kind: 'hit' as const, scheduled, action, hit, additional: true,
        frame: scheduled.startFrame + Math.max(0, hit.offsetFrames - (action.timeStopFrames ?? 0)) })),
    ];
  });
  const outro = rotation.actions.find((item) => item.actionKey === 'suisui_outro' && !invalidActionIds.has(item.id));
  const danceQueue = outro ? [273, 633, 993]
    .map((offset, index) => ({ kind: 'dance' as const, frame: outro.startFrame + offset, index, outro }))
    .filter((event) => event.frame <= rotation.cycleFrames) : [];
  const actionStateQueue = rotation.actions.flatMap((scheduled) => {
    if (invalidActionIds.has(scheduled.id)) return [];
    const action = ACTIONS[scheduled.actionKey];
    if (!action) return [];
    const stateEvents: Array<
      | { kind: 'entry'; frame: number; scheduled: typeof scheduled; action: typeof action }
      | { kind: 'outro'; frame: number; scheduled: typeof scheduled; action: typeof action }
      | { kind: 'runwu'; frame: number; scheduled: typeof scheduled; action: typeof action }
    > = [];
    if (action.category === 'intro') stateEvents.push({ kind: 'entry', frame: scheduled.startFrame, scheduled, action });
    if (action.category === 'outro') stateEvents.push({ kind: 'outro', frame: scheduled.startFrame, scheduled, action });
    if (action.key === 'suisui_intro' || action.key === 'suisui_awaken') stateEvents.push({ kind: 'runwu', frame: scheduled.startFrame, scheduled, action });
    return stateEvents;
  });
  const eventPriority = { entry: 0, outro: 1, runwu: 2, dance: 2, hit: 3 } as const;
  const events = [...queue, ...danceQueue, ...actionStateQueue]
    .sort((a, b) => a.frame - b.frame || eventPriority[a.kind] - eventPriority[b.kind]);
  const hits: HitAudit[] = [];
  const triggerAudits: TriggerAudit[] = [];
  const effectStackAudits: EffectStackAudit[] = [];
  let frostStacks = Math.max(0, Math.min(13, initialFrostStacks));
  let lucillaFilm = 0;
  let filmInitialized = false;
  let lastFilmTrigger = -Infinity;
  let lucillaMemories = 0;
  let lucillaMemoriesInitialized = false;
  let lucillaAttackStacks = 0;
  let hiyukiChain1A1Ready = initialHiyukiChain1A1Ready;
  let hiyukiChain1A2Ready = initialHiyukiChain1A2Ready;
  let lastSnowExtension = initialLastSnowExtension;
  let snowExtensionCount = initialSnowExtensionCount;
  const snowRustContributors = new Set<ActorId>(initialSnowRustContributors);
  if (build.actors.hiyuki.chain >= 3) snowRustContributors.add('hiyuki');
  const snowTokens = new Set<ActorId>(initialSnowTokens);
  const snowReadyAt: Record<ActorId, number> = {
    hiyuki: initialSnowReadyFrames.hiyuki ?? 0,
    lucilla: initialSnowReadyFrames.lucilla ?? 0,
    suisui: Infinity,
  };
  let pendingSnowTransfer: { actorId: ActorId; sourceActionId: string } | null = initialPendingSnowTransferActorId
    ? { actorId: initialPendingSnowTransferActorId, sourceActionId: 'previous-cycle' }
    : null;
  let dyeEnd = -Infinity;
  let rippleEnd = -Infinity;
  let weaponWindowCount = 0;
  let activeWeaponWindow: ActiveEffect | null = null;
  const weaponWindowActionIds = new Map<string, string>();
  let suisuiAppliedFrostOnField = false;
  let suisuiHealedOnField = false;
  let runwuReadyAt = Math.max(0, initialRunwuCooldownFrames);
  const runwuRecipients = new Set<ActorId>(initialRunwuRecipients);
  let triggerCounter = 0;
  let effectStackCounter = 0;
  const lucillaModeStart = (rotation.actions.find((item) => item.actionKey === 'lucilla_liberation' && !invalidActionIds.has(item.id))?.startFrame ?? Infinity) + Math.max(0, 36 - (ACTIONS.lucilla_liberation.timeStopFrames ?? 0));
  const fieldStart = rotation.actions.find((item) => item.actionKey === 'suisui_liberation' && !invalidActionIds.has(item.id))?.startFrame ?? Infinity;
  const fieldActivation = fieldStart + Math.max(0, 234 - (ACTIONS.suisui_liberation.timeStopFrames ?? 0));
  const actorTimeline = rotation.actions
    .filter((scheduled) => ACTIONS[scheduled.actionKey]?.category !== 'outro')
    .slice()
    .sort((a, b) => a.startFrame - b.startFrame);

  function activeActorAt(frame: number) {
    let active: ActorId = ACTIONS[actorTimeline[0]?.actionKey]?.actorId ?? 'suisui';
    for (const scheduled of actorTimeline) {
      if (scheduled.startFrame > frame) break;
      active = ACTIONS[scheduled.actionKey]?.actorId ?? active;
    }
    return active;
  }

  function recordTrigger(
    actionId: string,
    frame: number,
    actorId: ActorId,
    kind: TriggerAudit['kind'],
    label: string,
    detail: string,
  ) {
    triggerCounter += 1;
    triggerAudits.push({ id: `${actionId}:trigger-${triggerCounter}`, actionId, frame, actorId,
      actorName: ACTORS[actorId].name, kind, label, detail });
  }

  if (freshStartup && build.actors.hiyuki.chain >= 2) {
    const anchor = rotation.actions.find((scheduled) => ACTIONS[scheduled.actionKey]?.actorId === 'hiyuki');
    if (anchor) recordTrigger(anchor.id, 0, 'hiyuki', 'resource', '绯雪2链·非战斗资源回复', '锻雪·归刃+3 · 预求身下武霜·居合+3 · 后续2次白玉切/落华各额外回复50点寒意');
  }

  function recordEffectStack(
    actionId: string,
    frame: number,
    actorId: ActorId,
    label: string,
    before: number,
    after: number,
    cap: number,
    detail: string,
  ) {
    effectStackCounter += 1;
    effectStackAudits.push({
      id: `${actionId}:effect-stack-${effectStackCounter}`,
      actionId,
      frame,
      actorId,
      actorName: ACTORS[actorId].name,
      label,
      before,
      after,
      delta: after - before,
      cap,
      detail,
    });
  }

  for (const audit of resourceAudit.audits) {
    if (!audit.valid) continue;
    const action = ACTIONS[audit.actionKey];
    for (const change of audit.changes) {
      const frame = audit.startFrame + Math.max(0, change.frameOffset - (action?.timeStopFrames ?? 0));
      const deltas = (['resonanceEnergy', 'concerto', 'forte1', 'forte2', 'forte3', 'forte4'] as const)
        .flatMap((key) => change[key] ? [`${key}${change[key]! > 0 ? '+' : ''}${change[key]}`] : []);
      recordTrigger(audit.actionId, frame, audit.actorId, 'resource', change.label, deltas.join(' · ') || '状态变化');
    }
  }

  function upsertEffect(effect: ActiveEffect) {
    const existing = effects.find((item) => item.id === effect.id);
    if (existing) Object.assign(existing, effect);
    else effects.push(effect);
  }

  function refreshNonStackingEffect(effect: ActiveEffect, frame: number) {
    const existing = effects.find((item) => item.id === effect.id);
    if (existing && existing.endFrame > frame) {
      Object.assign(existing, effect, { startFrame: existing.startFrame });
      return existing;
    }
    upsertEffect(effect);
    return effects.find((item) => item.id === effect.id)!;
  }

  function syncSuisuiWeapon(frame: number, actionId: string) {
    if (dyeEnd <= frame || rippleEnd <= frame) return;
    const endFrame = Math.min(dyeEnd, rippleEnd);
    if (activeWeaponWindow && activeWeaponWindow.endFrame >= frame) {
      activeWeaponWindow.endFrame = endFrame;
      weaponWindowActionIds.set(activeWeaponWindow.id, actionId);
      recordTrigger(actionId, frame, 'suisui', 'status', `栖霞饮露·全队攻击${percentLabel(suisuiWeapon.teamAttackPct)}%刷新`, `【染雪色】与【生漪】交集延长至 ${endFrame}F`);
      return;
    }
    weaponWindowCount += 1;
    const effect: ActiveEffect = {
      id: weaponWindowCount === 1 ? 'suisui-weapon' : `suisui-weapon-${weaponWindowCount}`,
      label: `栖霞饮露·全队攻击${percentLabel(suisuiWeapon.teamAttackPct)}%`, sourceActorId: 'suisui', kind: 'buff', startFrame: frame, endFrame,
      targetActors: 'team', damageClasses: ['direct'], modifier: { attackPct: suisuiWeapon.teamAttackPct },
      source: `穗穗｜栖霞饮露 R${build.actors.suisui.weaponRank}；【染雪色】与【生漪】同时持有`,
    };
    effects.push(effect);
    activeWeaponWindow = effect;
    weaponWindowActionIds.set(effect.id, actionId);
    recordTrigger(actionId, frame, 'suisui', 'status', `${effect.label}生效`, `交集窗口 ${frame}F → ${endFrame}F`);
  }

  function refreshSuisuiWeaponStatus(status: 'dye' | 'ripple', frame: number, actionId: string, source: string) {
    const isDye = status === 'dye';
    if (isDye) dyeEnd = frame + 360;
    else rippleEnd = frame + 360;
    const endFrame = isDye ? dyeEnd : rippleEnd;
    const id = isDye ? 'suisui-weapon-dye' : 'suisui-weapon-ripple';
    const label = isDye ? '栖霞饮露·染雪色' : '栖霞饮露·生漪';
    upsertEffect({ id, label, sourceActorId: 'suisui', kind: 'buff', startFrame: frame, endFrame,
      targetActors: 'team', damageClasses: ['direct'], modifier: {}, source, auditOnly: true });
    recordTrigger(actionId, frame, 'suisui', 'status', `${label}刷新`, `持续至 ${endFrame}F；${source}`);
    if (activeActorAt(frame) === 'suisui') {
      if (isDye) suisuiAppliedFrostOnField = true;
      else suisuiHealedOnField = true;
    }
    syncSuisuiWeapon(frame, actionId);
  }

  function causeSuisuiHeal(frame: number, actionId: string, label: string) {
    const chainDetail = build.actors.suisui.chain >= 4 && /润物|春生/.test(label) ? '；4链治疗量+50%' : '';
    recordTrigger(actionId, frame, 'suisui', 'heal', label, `治疗视为成功执行；计算器不模拟实际生命值缺口${chainDetail}`);
    refreshSuisuiWeaponStatus('ripple', frame, actionId, label);
  }

  function refreshShadow(frame: number, actionId: string, source: string, durationFrames = 360) {
    refreshNonStackingEffect({ id: 'suisui-shadow', label: `重明照影·伤害提升${(shadowDamage * 100).toFixed(1)}%`,
      sourceActorId: 'suisui', kind: 'buff', startFrame: frame, endFrame: frame + durationFrames, targetActors: 'team',
      damageClasses: ['direct'], modifier: { damageBonus: shadowDamage }, source }, frame);
    recordTrigger(actionId, frame, 'suisui', 'status', '重明照影刷新', `同名效果不叠加，持续至 ${frame + durationFrames}F`);
  }

  function refreshMist(frame: number, actionId: string, consumed: number) {
    refreshNonStackingEffect({ id: 'mist', label: `烟岚·攻击提升${(mistAttack * 100).toFixed(1)}%`, sourceActorId: 'suisui',
      kind: 'buff', startFrame: frame, endFrame: frame + 360, targetActors: ['hiyuki'], damageClasses: ['direct'],
      modifier: { attackPct: mistAttack }, source: '穗穗｜烟岚；绯雪实际消耗异常层数后刷新6秒' }, frame);
    recordTrigger(actionId, frame, 'hiyuki', 'consume', '烟岚触发', `本次实际消耗 ${consumed} 层霜渐；攻击提升持续至 ${frame + 360}F`);
  }

  function refreshChainMist(frame: number, actionId: string) {
    if (build.actors.suisui.chain < 1) return;
    refreshNonStackingEffect({ id: 'mist', label: `烟岚·攻击提升${(mistAttack * 100).toFixed(1)}%`, sourceActorId: 'suisui',
      kind: 'buff', startFrame: frame, endFrame: frame + 360, targetActors: ['hiyuki'], damageClasses: ['direct'],
      modifier: { attackPct: mistAttack }, source: '穗穗｜1链·簌簌惊弦；烟岚持有者附加或触发异常效应伤害后刷新6秒' }, frame);
    recordTrigger(actionId, frame, 'hiyuki', 'status', '穗穗1链·烟岚触发', `附加或触发霜渐效应伤害；攻击提升持续至 ${frame + 360}F`);
  }

  function refreshChainFrostCrit(actorId: ActorId, frame: number, actionId: string) {
    if (build.actors.suisui.chain < 2 || frame < fieldActivation || frame >= fieldActivation + 1800) return;
    refreshNonStackingEffect({ id: `suisui-chain2-${actorId}`, label: '穗穗2链·暴击伤害+50%', sourceActorId: 'suisui',
      kind: 'buff', startFrame: frame, endFrame: fieldActivation + 1800, targetActors: [actorId], damageClasses: ['direct'],
      modifier: { critDamage: 0.5 }, source: '穗穗｜2链·梦中的桃源；领域内触发对应异常效应伤害' }, frame);
    recordTrigger(actionId, frame, actorId, 'status', '穗穗2链·暴击伤害+50%', `持续至领域结束 ${fieldActivation + 1800}F`);
  }

  function chainHitEffects(actionKey: string, hitId: string, actorId: ActorId, frame: number): ActiveEffect[] {
    const result: ActiveEffect[] = [];
    const add = (id: string, label: string, modifier: EffectModifier, source: string) => result.push({
      id: `${id}-${frame}-${hitId}`, label, sourceActorId: actorId, kind: 'buff', startFrame: frame, endFrame: frame + 1,
      targetActors: [actorId], damageClasses: ['direct'], modifier, source,
    });
    const hiyukiPrequestActions = new Set([
      'hiyuki_3a', 'hiyuki_prequest_a1', 'hiyuki_prequest_a2', 'hiyuki_prequest_a3', 'hiyuki_prequest_a4',
      'hiyuki_prequest_a5', 'hiyuki_prequest_dodge_counter', 'hiyuki_prequest_air_a1', 'hiyuki_prequest_air_a2',
      'hiyuki_prequest_air_plunge', 'hiyuki_prequest_heavy',
    ]);
    if (build.actors.hiyuki.chain >= 1 && hiyukiPrequestActions.has(actionKey))
      add('hiyuki-chain1', '绯雪1链·伤害倍率+120%', { multiplierBonus: 1.2 }, '绯雪｜1链·不见春；预求身普攻/重击/空中攻击/闪避反击');
    if (build.actors.hiyuki.chain >= 2 && actionKey === 'hiyuki_iai')
      add('hiyuki-chain2', '绯雪2链·居合伤害倍率+125%', { multiplierBonus: 1.25 }, '绯雪｜2链·于无声处冰冷燃烧');
    if (build.actors.hiyuki.chain >= 3 && ['hiyuki_cold_cluster', 'hiyuki_heavy_frost'].includes(actionKey))
      add('hiyuki-chain3', '绯雪3链·伤害倍率+160%', { multiplierBonus: 1.6 }, '绯雪｜3链·我身无我亦无穷；寒簇/枯霜');
    if (build.actors.hiyuki.chain >= 5 && ['hiyuki_skill_normal', 'hiyuki_skill_ground', 'hiyuki_skill_air'].includes(actionKey))
      add('hiyuki-chain5', '绯雪5链·技能伤害倍率+80%', { multiplierBonus: 0.8 }, '绯雪｜5链·千祈万愿尽求我身');
    if (build.actors.hiyuki.chain >= 6 && ['hiyuki_liberation_1', 'hiyuki_liberation_2'].includes(actionKey))
      add('hiyuki-chain6', '绯雪6链·见心/归刃暴击伤害+500%', { critDamage: 5 }, '绯雪｜6链·纵使前路永夜无终');

    const lucillaForget = ['lucilla_enhanced_a3', 'lucilla_memory_ba'].includes(actionKey) && /^forget-?\d/.test(hitId);
    const lucillaFinisher = (actionKey === 'lucilla_enhanced_a4' && /^(f\d|final)$/.test(hitId))
      || (actionKey === 'lucilla_memory_ba' && hitId.startsWith('finish-'));
    if (build.actors.lucilla.chain >= 3 && lucillaFinisher)
      add('lucilla-chain3', '洛瑟菈3链·断舍离伤害倍率+100%', { multiplierBonus: 1 }, '洛瑟菈｜3链·冻于取景框的烟火');
    if (build.actors.lucilla.chain >= 5 && lucillaForget)
      add('lucilla-chain5', '洛瑟菈5链·遗忘伤害倍率+50%', { multiplierBonus: 0.5 }, '洛瑟菈｜5链·未寄出的信');
    if (build.actors.lucilla.chain >= 6 && lucillaFinisher && lucillaMemories > 0)
      add('lucilla-chain6', `洛瑟菈6链·断舍离伤害倍率+${lucillaMemories * 200}%`, { multiplierBonus: lucillaMemories * 2 }, `洛瑟菈｜6链·在如烟的时间里张望；${lucillaMemories}层铭记`);

    const suisuiRainActions = new Set(['suisui_rain_a1', 'suisui_rain_a2', 'suisui_rain_a3', 'suisui_rain_ba3', 'suisui_rain_ba4', 'suisui_rain_heavy']);
    if (build.actors.suisui.chain >= 5 && suisuiRainActions.has(actionKey))
      add('suisui-chain5', '穗穗5链·濯雨时普攻/重击伤害倍率+100%', { multiplierBonus: 1 }, '穗穗｜5链·风荷凌水清香远');
    if (build.actors.suisui.chain >= 6 && ['suisui_intro', 'suisui_awaken'].includes(actionKey))
      add('suisui-chain6', '穗穗6链·泠泠漱玉声/醒春潮暴击伤害+500%', { critDamage: 5 }, '穗穗｜6链·天光云影共徘徊');
    return result;
  }

  function syncSnowRustEffects(frame: number) {
    const stacks = snowRustContributors.size;
    if (stacks < 1) return;
    const contributors = [...snowRustContributors].map((id) => ACTORS[id].name).join('、');
    const rustCritDamage = 0.4 + (build.actors.hiyuki.chain >= 6 && stacks >= 2 ? 0.4 : 0);
    upsertEffect({
      id: 'hiyuki-rust-crit', label: `雪锈${stacks}层·绯雪暴伤+${percentLabel(rustCritDamage)}%`, sourceActorId: 'hiyuki', kind: 'buff',
      startFrame: frame, endFrame: Number.POSITIVE_INFINITY, permanent: true,
      targetActors: ['hiyuki'], damageClasses: ['direct'], modifier: { critDamage: rustCritDamage },
      source: `绯雪｜固有技能·细雪${rustCritDamage > 0.4 ? ' + 6链2层雪锈额外暴伤' : ''}；当前贡献角色：${contributors}；按本次编队状态记录`,
    });
    const frostAmplify = stacks >= 3 ? 0.6 : 0.3;
    upsertEffect({
      id: 'hiyuki-rust-frost', label: `雪锈${stacks}层·敌方霜冻承伤+${percentLabel(frostAmplify)}%`, sourceActorId: 'hiyuki', kind: 'debuff',
      startFrame: frame, endFrame: Number.POSITIVE_INFINITY, permanent: true,
      targetActors: 'team', requiredActiveActorId: 'hiyuki', damageClasses: ['frostbite'], modifier: { frostAmplify },
      source: `绯雪｜固有技能·细雪；当前贡献角色：${contributors}；仅绯雪前台范围内`,
    });
    if (build.actors.hiyuki.chain >= 6 && stacks >= 3) {
      upsertEffect({
        id: 'hiyuki-chain6-frost-final', label: '绯雪6链·霜冻最终伤害+25%', sourceActorId: 'hiyuki', kind: 'debuff',
        startFrame: frame, endFrame: Number.POSITIVE_INFINITY, permanent: true,
        targetActors: 'team', requiredActiveActorId: 'hiyuki', damageClasses: ['frostbite'], modifier: { independent: 0.25 },
        source: `绯雪｜6链·纵使前路永夜无终；3层雪锈；当前贡献角色：${contributors}；仅绯雪前台范围内`,
      });
    }
  }

  if (snowRustContributors.size) syncSnowRustEffects(0);

  function refreshApplicationBuffs(actorId: ActorId, frame: number, actionId: string) {
    if (actorId !== 'suisui') {
      upsertEffect({ id: `snow-cold-${actorId}`, label: '雪落无声之愿·冷凝伤害+10%', sourceActorId: actorId, kind: 'buff',
        startFrame: frame, endFrame: frame + 900, targetActors: [actorId], damageClasses: ['direct'], modifier: { damageBonus: 0.1 },
        source: `${ACTORS[actorId].name}｜雪落无声之愿5件；仅自身` });
      if (frame >= snowReadyAt[actorId]) {
        snowTokens.add(actorId);
        snowReadyAt[actorId] = frame + 1500;
        recordTrigger(actionId, frame, actorId, 'status', '获得【落雪】', `持续等待被解放伤害或延奏清除；再次获得ICD至 ${frame + 1500}F`);
      }
    }
    if (actorId === 'suisui') {
      upsertEffect({ id: 'feather', label: `重明之羽·全队攻击+${(featherAttack * 100).toFixed(1)}%`, sourceActorId: 'suisui', kind: 'buff',
        startFrame: frame, endFrame: frame + 600, targetActors: 'team', modifier: { attackPct: featherAttack },
        source: '穗穗｜羽落空尘之歌5件；附加霜渐后刷新10秒' });
      refreshSuisuiWeaponStatus('dye', frame, actionId, '穗穗附加霜渐');
    }
    if (actorId === 'hiyuki') {
      upsertEffect({ id: 'hiyuki-weapon', label: `灼霜·冷凝加深${percentLabel(hiyukiWeapon.selfAmplify)}%`, sourceActorId: 'hiyuki', kind: 'buff', startFrame: frame, endFrame: frame + 360,
        targetActors: ['hiyuki'], damageClasses: ['direct'], modifier: { amplify: hiyukiWeapon.selfAmplify }, source: `绯雪｜灼霜 R${build.actors.hiyuki.weaponRank}；仅自身，附加霜渐后刷新6秒` });
      upsertEffect({ id: 'hiyuki-weapon-def', label: `灼霜·解放无视防御${percentLabel(hiyukiWeapon.defIgnore)}%`, sourceActorId: 'hiyuki', kind: 'buff', startFrame: frame, endFrame: frame + 360,
        targetActors: ['hiyuki'], damageClasses: ['direct'], tags: ['liberation'], modifier: { defIgnore: hiyukiWeapon.defIgnore }, source: `绯雪｜灼霜 R${build.actors.hiyuki.weaponRank}；仅自身解放伤害` });
      upsertEffect({ id: 'hiyuki-weapon-frost', label: `灼霜·敌方霜渐承伤+${percentLabel(hiyukiWeapon.frostAmplify)}%`, sourceActorId: 'hiyuki', kind: 'debuff', startFrame: frame, endFrame: frame + 360,
        targetActors: 'team', requiredActiveActorId: 'hiyuki', damageClasses: ['frostbite'], modifier: { frostAmplify: hiyukiWeapon.frostAmplify }, source: `绯雪｜灼霜 R${build.actors.hiyuki.weaponRank}；仅绯雪前台范围内` });
    }
    if (actorId === 'lucilla') {
      upsertEffect({ id: 'lucilla-weapon', label: `存帧·全队攻击${percentLabel(lucillaWeapon.teamAttackPct)}%`, sourceActorId: 'lucilla', kind: 'buff', startFrame: frame, endFrame: frame + 1800,
        targetActors: 'team', modifier: { attackPct: lucillaWeapon.teamAttackPct }, source: `洛瑟菈｜存帧 R${build.actors.lucilla.weaponRank}；附加霜渐后刷新30秒` });
      upsertEffect({ id: 'lucilla-self', label: `存帧·自身冷凝伤害+${percentLabel(lucillaWeapon.selfDamageBonus)}%`, sourceActorId: 'lucilla', kind: 'buff', startFrame: frame, endFrame: frame + 720,
        targetActors: ['lucilla'], modifier: { damageBonus: lucillaWeapon.selfDamageBonus }, source: `洛瑟菈｜存帧 R${build.actors.lucilla.weaponRank}；仅自身，附加霜渐后刷新12秒` });
    }
  }

  function addFrostApplication(
    actorId: ActorId,
    actionId: string,
    actionName: string,
    hitId: string,
    hitLabel: string,
    frame: number,
    cap: number,
    inherent = false,
    auditCategory: DamageAuditCategory = 'effect',
    sourceGroup = '霜冻效应',
    parentHitId?: string,
    creditActorId: ActorId = actorId,
  ) {
    refreshApplicationBuffs(actorId, frame, actionId);
    if (!snowRustContributors.has(actorId) && snowRustContributors.size < 3) {
      snowRustContributors.add(actorId);
      syncSnowRustEffects(frame);
    }
    const before = frostStacks;
    frostStacks = Math.min(cap, frostStacks + 1);
    recordEffectStack(actionId, frame, actorId, hitLabel, before, frostStacks, cap,
      frostStacks > before ? `附加1层霜渐：${before} → ${frostStacks}` : `已达到${cap}层上限，本次层数不再增加`);
    const frostEffects = activeEffectsAt(effects, actorId, activeActorAt(frame), frame, 'frostbite', 'frostbite');
    const frostHitLabel = hitLabel.replace(/^霜渐/, '霜冻（替换霜渐）');
    hits.push(makeFrostAudit({ actorId: creditActorId, actionId, actionName, hitId, hitLabel: frostHitLabel, frame,
      statusMv: FROST_MV[cap], effects: frostEffects, build, cap, before, after: frostStacks, snowRustStacks: snowRustContributors.size,
      auditCategory, sourceGroup, parentHitId }));
    if (!inherent) refreshChainFrostCrit(creditActorId, frame, actionId);
    if (creditActorId === 'hiyuki') refreshChainMist(frame, actionId);
    if (inherent && snowRustContributors.size >= 2 && activeActorAt(frame) === 'hiyuki'
      && (actorId === 'hiyuki' || build.actors.hiyuki.chain >= 6)) {
      const extraMv = 1.02 + (build.actors.hiyuki.chain >= 3 ? 4.88 : 0);
      hits.push(makeFrostAudit({ actorId: 'hiyuki', actionId, actionName, hitId: `${hitId}:inherent`, hitLabel: `霜冻·雪锈额外${percentLabel(extraMv)}%`, frame,
        statusMv: extraMv, effects: frostEffects, build, cap, before: frostStacks, after: frostStacks, snowRustStacks: snowRustContributors.size,
        sourceGroup: '雪锈·额外霜冻' }));
    }
  }

  function tryTriggerLucillaFilm(triggerActorId: ActorId, scheduledId: string, actionName: string, hitId: string, frame: number, cap: number) {
    // 技能文本要求“除洛瑟菈以外的登场角色”附加霜渐：
    // 洛瑟菈自身、后台召唤物或角色离场后才命中的脱手攻击都不能消耗胶卷。
    if (triggerActorId === 'lucilla' || activeActorAt(frame) !== triggerActorId) return;
    if (lucillaFilm <= 0 || frame - lastFilmTrigger < 30) return;
    lucillaFilm -= 1;
    lastFilmTrigger = frame;
    addFrostApplication('lucilla', scheduledId, `${actionName}·胶卷协同`, `${scheduledId}:${hitId}:film-1`, '胶卷·追加霜渐1', frame, cap,
      false, 'additional', '洛瑟菈·胶卷协同', `${scheduledId}:${hitId}`, triggerActorId);
    addFrostApplication('lucilla', scheduledId, `${actionName}·胶卷协同`, `${scheduledId}:${hitId}:film-2`, '胶卷·追加霜渐2', frame, cap,
      false, 'additional', '洛瑟菈·胶卷协同', `${scheduledId}:${hitId}`, triggerActorId);
  }

  for (const event of events) {
    if (!filmInitialized && event.frame >= lucillaModeStart) { lucillaFilm = 4; filmInitialized = true; }
    if (!lucillaMemoriesInitialized && build.actors.lucilla.chain >= 6 && event.frame >= lucillaModeStart) {
      lucillaMemories = 3;
      lucillaMemoriesInitialized = true;
      const memoryActionId = 'scheduled' in event ? event.scheduled.id : event.outro.id;
      recordTrigger(memoryActionId, event.frame, 'lucilla', 'status', '洛瑟菈6链·获得3层【铭记】', '共鸣解放消耗3张照片，每层使断舍离伤害倍率+200%');
    }
    if (event.kind === 'entry') {
      recordTrigger(event.scheduled.id, event.frame, event.action.actorId, 'entry', `${ACTORS[event.action.actorId].name}登场`, '处理润物消耗与落雪转场后再结算本段命中');
      if (runwuRecipients.delete(event.action.actorId)) {
        recordTrigger(event.scheduled.id, event.frame, event.action.actorId, 'consume', '消耗【润物】', '由穗穗为登场角色回复生命值');
        causeSuisuiHeal(event.frame, event.scheduled.id, `润物·治疗${ACTORS[event.action.actorId].name}`);
      }
      if (pendingSnowTransfer) {
        const sourceActorId = pendingSnowTransfer.actorId;
        upsertEffect({ id: `${sourceActorId}-snow-transfer`, label: '落雪转场·冷凝伤害+25%', sourceActorId, kind: 'buff',
          startFrame: event.frame, endFrame: event.frame + 900, targetActors: [event.action.actorId], damageClasses: ['direct'],
          modifier: { damageBonus: 0.25 }, source: `${ACTORS[sourceActorId].name}｜雪落无声之愿5件：延奏清除落雪` });
        recordTrigger(event.scheduled.id, event.frame, sourceActorId, 'status', '落雪转场生效',
          `${ACTORS[event.action.actorId].name}冷凝伤害+25%，持续至 ${event.frame + 900}F`);
        pendingSnowTransfer = null;
      }
      continue;
    }
    if (event.kind === 'runwu') {
      if (event.frame >= runwuReadyAt) {
        (Object.keys(ACTORS) as ActorId[]).forEach((actorId) => runwuRecipients.add(actorId));
        runwuReadyAt = event.frame + 1500;
        recordTrigger(event.scheduled.id, event.frame, 'suisui', 'status', '全队获得【润物】', `25秒ICD；下次可授予时间 ${runwuReadyAt}F`);
      } else {
        recordTrigger(event.scheduled.id, event.frame, 'suisui', 'status', '【润物】仍在ICD', `剩余 ${runwuReadyAt - event.frame}F`);
      }
      continue;
    }
    if (event.kind === 'outro') {
      if (event.action.actorId === 'suisui') {
        if (suisuiAppliedFrostOnField && suisuiHealedOnField) {
          refreshSuisuiWeaponStatus('dye', event.frame, event.scheduled.id, '栖霞饮露·前台条件满足后的延奏补发');
          refreshSuisuiWeaponStatus('ripple', event.frame, event.scheduled.id, '栖霞饮露·前台条件满足后的延奏补发');
        }
        recordTrigger(event.scheduled.id, event.frame, 'suisui', 'status', '栖霞饮露·延奏条件结算',
          `前台附加霜渐：${suisuiAppliedFrostOnField ? '是' : '否'}；前台造成治疗：${suisuiHealedOnField ? '是' : '否'}`);
        suisuiAppliedFrostOnField = false;
        suisuiHealedOnField = false;
        refreshShadow(event.frame, event.scheduled.id, '穗穗｜400芳菲信；延奏授予重明照影');
      } else if (snowTokens.delete(event.action.actorId)) {
        pendingSnowTransfer = { actorId: event.action.actorId, sourceActionId: event.scheduled.id };
        recordTrigger(event.scheduled.id, event.frame, event.action.actorId, 'consume', '延奏清除【落雪】', '下一个变奏登场角色获得15秒冷凝伤害+25%');
      }
      continue;
    }
    if (event.kind === 'dance') {
      const cap = event.frame >= fieldActivation && event.frame < fieldActivation + 1800 ? 13 : 10;
      addFrostApplication('suisui', event.outro.id, '延奏·翾舞', `${event.outro.id}:dance-${event.index + 1}`, `后台翾舞 ${event.index + 1}`, event.frame, cap,
        false, 'additional', '穗穗·后台翾舞');
      causeSuisuiHeal(event.frame, event.outro.id, `翾舞${event.index + 1}·治疗前台角色`);
      const shadowDuration = build.actors.suisui.chain >= 1 && event.index === 2 ? 720 : 360;
      refreshShadow(event.frame, event.outro.id, `穗穗｜翾舞${event.index + 1}刷新重明照影${shadowDuration === 720 ? '；1链第三次持续时间+100%' : ''}`, shadowDuration);
      continue;
    }
    const { scheduled, action, hit, frame } = event;
    const fieldActive = frame >= fieldActivation && frame < fieldActivation + 1800;
    const frostCap = fieldActive ? 13 : 10;
    if (hit.damageClass === 'harmony') {
      const harmonyEffects = activeEffectsAt(effects, action.actorId, activeActorAt(frame), frame, 'harmony', 'harmony');
      hits.push(makeHarmonyAudit({ actorId: action.actorId, actionId: scheduled.id, actionName: action.label,
        hitId: `${scheduled.id}:${hit.id}`, hitLabel: hit.label, frame, actionCoefficient: hit.mv,
        effects: harmonyEffects, build, frostCap, frostStacks, snowRustStacks: snowRustContributors.size,
        source: action.source ?? '' }));
      continue;
    }
    if (hit.frostApplications) refreshChainFrostCrit(action.actorId, frame, scheduled.id);
    const lucillaForget = ['lucilla_enhanced_a3', 'lucilla_memory_ba'].includes(action.key) && /^forget-?\d/.test(hit.id);
    if (build.actors.lucilla.chain >= 4 && lucillaForget) {
      lucillaAttackStacks = Math.min(3, lucillaAttackStacks + 1);
      upsertEffect({ id: 'lucilla-chain4', label: `洛瑟菈4链·攻击+${lucillaAttackStacks * 10}%`, sourceActorId: 'lucilla', kind: 'buff',
        startFrame: frame, endFrame: frame + 360, targetActors: ['lucilla'], damageClasses: ['direct'],
        modifier: { attackPct: lucillaAttackStacks * 0.1 }, source: `洛瑟菈｜4链·永恒的怀抱；遗忘命中，当前${lucillaAttackStacks}层` });
      recordTrigger(scheduled.id, frame, 'lucilla', 'status', `洛瑟菈4链·攻击提升至${lucillaAttackStacks * 10}%`, `持续至 ${frame + 360}F`);
    }
    const directEffects = [
      ...activeEffectsAt(effects, action.actorId, activeActorAt(frame), frame, 'direct', hit.tag),
      ...chainHitEffects(action.key, hit.id, action.actorId, frame),
    ];
    const directHitId = `${scheduled.id}:${hit.id}`;
    const hiyukiLiberationPoints = build.actors.hiyuki.hiyukiLiberationPoints ?? 1;
    const configuredLiberationMv = action.key === 'hiyuki_liberation_2'
      ? hiyukiLiberationHitMv(hit.id, hiyukiLiberationPoints)
      : null;
    const directHitLabel = action.key === 'hiyuki_liberation_2'
      ? hit.label.replace('1锻雪', `${hiyukiLiberationPoints}锻雪`)
      : hit.label;
    const directSource = action.key === 'hiyuki_liberation_2'
      ? `${action.source ?? ''}；本次选择消耗${hiyukiLiberationPoints}点锻雪，总倍率随每点+795.24%计算`
      : action.source ?? '';
    hits.push(makeDirectAudit({ actorId: action.actorId, actionId: scheduled.id, actionName: action.label,
      hitId: directHitId, hitLabel: directHitLabel, frame, mv: configuredLiberationMv ?? hit.mv, tag: hit.tag,
      panel: panels[action.actorId], effects: directEffects, build, source: directSource, frostCap,
      stacksBefore: frostStacks, stacksAfter: frostStacks, snowRustStacks: snowRustContributors.size,
      defIgnore: hit.defIgnore, scaleStat: hit.scaleStat,
      auditCategory: event.additional ? 'additional' : 'direct',
      sourceGroup: event.additional ? `${ACTORS[action.actorId].name}·自动追加` : '动作原生伤害' }));
    if (build.actors.hiyuki.chain >= 1 && action.key === 'hiyuki_liberation_1') {
      hiyukiChain1A1Ready = true;
      hiyukiChain1A2Ready = true;
      recordTrigger(scheduled.id, frame, 'hiyuki', 'status', '绯雪1链·预求身1/2段强化', '下一次预求身第1段与第2段命中各附加1次霜渐效应');
    }
    if (action.actorId === 'lucilla' && action.key === 'lucilla_enhanced_a3' && hit.id.startsWith('forget-')) {
      lucillaFilm = Math.min(10, lucillaFilm + 2);
    }
    if (build.actors.lucilla.chain >= 6
      && ((action.key === 'lucilla_enhanced_a4' && hit.id === 'final') || (action.key === 'lucilla_memory_ba' && hit.id === 'finish-final'))) {
      lucillaMemories = 0;
      recordTrigger(scheduled.id, frame, 'lucilla', 'consume', '洛瑟菈6链·清除【铭记】', '断舍离终击后清除全部铭记层数');
    }
    if (action.actorId === 'hiyuki' && hit.tag === 'liberation') {
      const snow = effects.find((effect) => effect.id === 'hiyuki-snow');
      if (snowTokens.delete('hiyuki')) {
        upsertEffect({ id: 'hiyuki-snow', label: '落雪·解放暴击+25%', sourceActorId: 'hiyuki', kind: 'buff',
          startFrame: frame, endFrame: frame + 360, targetActors: ['hiyuki'], damageClasses: ['direct'], tags: ['liberation'],
          modifier: { critRate: 0.25 }, source: '绯雪｜雪落无声之愿5件；本次解放伤害清除落雪后生效' });
        lastSnowExtension = frame;
        snowExtensionCount = 0;
        recordTrigger(scheduled.id, frame, 'hiyuki', 'consume', '解放伤害清除【落雪】', `暴击率+25%，初始持续至 ${frame + 360}F；本次触发伤害不回溯吃增益`);
      } else if (snow && frame >= snow.startFrame && frame < snow.endFrame && frame - lastSnowExtension >= 30 && snowExtensionCount < 6) {
        snow.endFrame += 240; lastSnowExtension = frame; snowExtensionCount += 1;
        recordTrigger(scheduled.id, frame, 'hiyuki', 'status', '落雪暴击效果延长4秒', `第${snowExtensionCount}/6次，延长至 ${snow.endFrame}F`);
      }
    }
    if (hit.frostApplications) {
      for (let i = 0; i < hit.frostApplications; i += 1) {
        addFrostApplication(action.actorId, scheduled.id, action.label, `${scheduled.id}:${hit.id}:frost-${i + 1}`, `霜渐·附加${i + 1}`, frame, frostCap, true,
          event.additional ? 'additional' : 'effect', event.additional ? `${ACTORS[action.actorId].name}·自动追加效应` : '霜冻效应', directHitId);
        tryTriggerLucillaFilm(action.actorId, scheduled.id, action.label, hit.id, frame, frostCap);
      }
    }
    const chain1Enhanced = build.actors.hiyuki.chain >= 1
      && ((action.key === 'hiyuki_prequest_a1' && hiyukiChain1A1Ready)
        || (action.key === 'hiyuki_prequest_a2' && hiyukiChain1A2Ready));
    if (chain1Enhanced) {
      if (action.key === 'hiyuki_prequest_a1') hiyukiChain1A1Ready = false;
      else hiyukiChain1A2Ready = false;
      addFrostApplication('hiyuki', scheduled.id, action.label, `${scheduled.id}:${hit.id}:chain1-frost`, '绯雪1链·强化霜渐', frame, frostCap,
        true, 'effect', '绯雪1链·预求身强化', directHitId);
      tryTriggerLucillaFilm('hiyuki', scheduled.id, action.label, `${hit.id}:chain1`, frame, frostCap);
    }
    if (hit.consumesFrostStacks) {
      const beforeConsume = frostStacks;
      const consumed = Math.min(frostStacks, hit.consumesFrostStacks);
      frostStacks = Math.max(0, frostStacks - hit.consumesFrostStacks);
      if (consumed > 0) {
        recordEffectStack(scheduled.id, frame, action.actorId, `${hit.label}·消耗霜渐`, beforeConsume, frostStacks, frostCap,
          `实际消耗${consumed}层：${beforeConsume} → ${frostStacks}`);
        recordTrigger(scheduled.id, frame, action.actorId, 'consume', '消耗霜渐层数', `${frostStacks + consumed} → ${frostStacks}，实际消耗 ${consumed} 层`);
        if (action.actorId === 'hiyuki') refreshMist(frame, scheduled.id, consumed);
      }
    }
  }
  const weaponEffects = effects.filter((effect) => effect.id === 'suisui-weapon' || /^suisui-weapon-\d+$/.test(effect.id));
  for (const effect of weaponEffects) {
    if (effect.endFrame <= rotation.cycleFrames) {
      const actionId = weaponWindowActionIds.get(effect.id) ?? outro?.id;
      if (actionId) recordTrigger(actionId, effect.endFrame, 'suisui', 'status', `${effect.label}结束`, `交集窗口于 ${effect.endFrame}F 结束`);
    }
  }
  return {
    panels,
    effects,
    hits,
    triggerAudits,
    effectStackAudits,
    segments: buildDamageSegments(rotation, hits, triggerAudits, effectStackAudits, initialFrostStacks),
    resourceAudit,
    snowRustContributors: [...snowRustContributors],
    weaponConcertoCooldownFrames: resourceAudit.weaponConcertoCooldownFrames,
    suisuiChain3CooldownFrames: resourceAudit.suisuiChain3CooldownFrames,
    suisuiChain3Token: resourceAudit.suisuiChain3Token,
    hiyukiChain2SkillBonuses: resourceAudit.hiyukiChain2SkillBonuses,
    hiyukiChain1A1Ready,
    hiyukiChain1A2Ready,
    runwuCooldownFrames: Math.max(0, runwuReadyAt - rotation.cycleFrames),
    runwuRecipients: [...runwuRecipients],
    snowCritEffect: (() => {
      const snow = effects.find((effect) => effect.id === 'hiyuki-snow');
      return snow && snow.endFrame > rotation.cycleFrames
        ? { ...snow, startFrame: snow.startFrame - rotation.cycleFrames, endFrame: snow.endFrame - rotation.cycleFrames }
        : undefined;
    })(),
    snowExtensionCount,
    lastSnowExtension: Number.isFinite(lastSnowExtension) ? lastSnowExtension - rotation.cycleFrames : -Infinity,
    snowTokens: [...snowTokens],
    snowReadyFrames: {
      hiyuki: Math.max(0, snowReadyAt.hiyuki - rotation.cycleFrames),
      lucilla: Math.max(0, snowReadyAt.lucilla - rotation.cycleFrames),
    },
    pendingSnowTransferActorId: pendingSnowTransfer?.actorId,
    frostStacks,
  };
}

export function simulate(build: BuildConfig, rotation: RotationPreset): SimulationResult {
  // cycleFrames属于派生数据：用户手动改帧、拖动或导入旧轴后，都以当前动作位置重算。
  const startupActions = hiyukiChainAdjustedStartupActions(rotation.startupActions, build);
  rotation = {
    ...rotation,
    cycleFrames: rotationCycleFrames(rotation.actions),
    startupActions,
    startupCycleFrames: rotationCycleFrames(startupActions),
  };
  const startupRotation = {
    ...rotation,
    actions: rotation.startupActions,
    cycleFrames: rotation.startupCycleFrames,
  };
  const startup = runOnce(build, startupRotation, false);
  // 稳定轮从启动轮真实终态继续，并迭代资源、武器ICD、润物持有者与雪锈贡献者，
  // 直到固定点。这样跨轮机制不会靠“默认全满”或固定上一轮Buff伪造。
  let stable = runOnce(
    build, rotation, true, startup.resourceAudit.state, startup.resourceAudit.introToken, startup.snowRustContributors,
    startup.weaponConcertoCooldownFrames, startup.runwuCooldownFrames, startup.runwuRecipients,
    startup.snowCritEffect, startup.snowExtensionCount, startup.lastSnowExtension,
    startup.snowTokens, startup.snowReadyFrames, startup.pendingSnowTransferActorId,
    startup.frostStacks, startup.resourceAudit.pendingResourceEvents,
    startup.suisuiChain3CooldownFrames, startup.suisuiChain3Token,
    startup.hiyukiChain1A1Ready, startup.hiyukiChain1A2Ready,
    startup.hiyukiChain2SkillBonuses,
  );
  const stateKey = (value: typeof stable) => JSON.stringify({
    resource: Object.fromEntries((Object.keys(ACTORS) as ActorId[]).map((actorId) => [actorId,
      Object.fromEntries(Object.entries(value.resourceAudit.state[actorId]).map(([key, amount]) => [key, Number(amount.toFixed(6))]))])),
    intro: value.resourceAudit.introToken,
    rust: value.snowRustContributors.slice().sort(),
    weaponCd: value.weaponConcertoCooldownFrames,
    suisuiChain3Cd: value.suisuiChain3CooldownFrames,
    suisuiChain3Token: value.suisuiChain3Token,
    hiyukiChain1A1Ready: value.hiyukiChain1A1Ready,
    hiyukiChain1A2Ready: value.hiyukiChain1A2Ready,
    hiyukiChain2SkillBonuses: value.hiyukiChain2SkillBonuses,
    runwuCd: value.runwuCooldownFrames,
    runwu: value.runwuRecipients.slice().sort(),
    snowCrit: value.snowCritEffect ? [value.snowCritEffect.startFrame, value.snowCritEffect.endFrame] : null,
    snowExtensionCount: value.snowExtensionCount,
    lastSnowExtension: value.lastSnowExtension,
    snowTokens: value.snowTokens.slice().sort(),
    snowReadyFrames: value.snowReadyFrames,
    pendingSnowTransferActorId: value.pendingSnowTransferActorId ?? null,
    frostStacks: value.frostStacks,
    pendingResourceEvents: value.resourceAudit.pendingResourceEvents,
  });
  for (let iteration = 0; iteration < 7 && !stable.resourceAudit.invalidActionIds.length; iteration += 1) {
    const previousKey = stateKey(stable);
    const next = runOnce(
      build, rotation, true, stable.resourceAudit.state, stable.resourceAudit.introToken, stable.snowRustContributors,
      stable.weaponConcertoCooldownFrames, stable.runwuCooldownFrames, stable.runwuRecipients,
      stable.snowCritEffect, stable.snowExtensionCount, stable.lastSnowExtension,
      stable.snowTokens, stable.snowReadyFrames, stable.pendingSnowTransferActorId,
      stable.frostStacks, stable.resourceAudit.pendingResourceEvents,
      stable.suisuiChain3CooldownFrames, stable.suisuiChain3Token,
      stable.hiyukiChain1A1Ready, stable.hiyukiChain1A2Ready,
      stable.hiyukiChain2SkillBonuses,
    );
    stable = next;
    if (stateKey(next) === previousKey) break;
  }
  const hits = stable.hits;
  const totalNormal = hits.reduce((sum, hit) => sum + hit.normalDamage, 0);
  const totalCrit = hits.reduce((sum, hit) => sum + hit.critDamageValue, 0);
  const totalExpected = hits.reduce((sum, hit) => sum + hit.expectedDamage, 0);
  const startupTotalExpected = startup.hits.reduce((sum, hit) => sum + hit.expectedDamage, 0);
  const cycleSeconds = rotation.cycleFrames / build.timing.fps;
  const issues: ValidationIssue[] = [];
  const firstCycleAction = rotation.actions[0] && ACTIONS[rotation.actions[0].actionKey];
  const lastCycleAction = rotation.actions.at(-1) && ACTIONS[rotation.actions.at(-1)!.actionKey];
  if (firstCycleAction?.category !== 'intro') {
    issues.push({ level: 'error', code: 'CYCLE_MUST_START_WITH_INTRO', message: '循环轴的第一个动作必须是变奏技能。' });
  }
  if (lastCycleAction?.category !== 'outro') {
    issues.push({ level: 'error', code: 'CYCLE_MUST_END_WITH_OUTRO', message: '循环轴的最后一个动作必须是延奏技能。' });
  }
  if (stable.panels.suisui.energyRegen < 2.6) issues.push({ level: 'warning', code: 'SUISUI_ER', message: `穗穗共鸣效率 ${Math.round(stable.panels.suisui.energyRegen * 100)}%，低于推荐闭环线260%。` });
  if (stable.resourceAudit.invalidActionIds.length) {
    const firstInvalid = stable.resourceAudit.audits.find((item) => !item.valid)!;
    issues.push({ level: 'error', code: 'RESOURCE_INVALID', message: `${firstInvalid.actionName}无法执行：${firstInvalid.issues.join('；')}` });
  }
  issues.push({ level: 'warning', code: 'SNAPSHOT_VERSION', message: 'encore快照未声明游戏版本；已与3.6.4动作表分开标注来源。' });
  const actorTotals = (Object.keys(ACTORS) as ActorId[]).map((actorId) => {
    const actorHits = hits.filter((hit) => hit.actorId === actorId);
    const directDamage = actorHits.filter((hit) => hit.damageClass === 'direct').reduce((s, hit) => s + hit.expectedDamage, 0);
    const frostbiteDamage = actorHits.filter((hit) => hit.damageClass === 'frostbite').reduce((s, hit) => s + hit.expectedDamage, 0);
    const harmonyDamage = actorHits.filter((hit) => hit.damageClass === 'harmony').reduce((s, hit) => s + hit.expectedDamage, 0);
    const expectedDamage = directDamage + frostbiteDamage + harmonyDamage;
    return { actorId, directDamage, frostbiteDamage, harmonyDamage, expectedDamage, share: totalExpected ? expectedDamage / totalExpected : 0 };
  });
  const frostbiteDamage = hits.filter((hit) => hit.damageClass === 'frostbite').reduce((s, hit) => s + hit.expectedDamage, 0);
  const hiyukiDirect = hits.filter((hit) => hit.actorId === 'hiyuki' && hit.damageClass === 'direct');
  const covered = hiyukiDirect.filter((hit) => hit.activeEffects.some((effect) => effect.includes('冷凝抗性') || effect.includes('渌水盈盈'))).reduce((s, hit) => s + hit.expectedDamage, 0);
  const hiyukiTotal = hiyukiDirect.reduce((s, hit) => s + hit.expectedDamage, 0);
  return {
    rotationId: rotation.id, rotationName: rotation.name, cycleFrames: rotation.cycleFrames, cycleSeconds,
    totalNormal, totalCrit, totalExpected, startupTotalExpected, startupCycleFrames: rotation.startupCycleFrames,
    startupCycleSeconds: rotation.startupCycleFrames / build.timing.fps, stableTotalExpected: totalExpected, dpr: totalExpected,
    dps: totalExpected / cycleSeconds, frostbiteShare: totalExpected ? frostbiteDamage / totalExpected : 0,
    buffCoverage: hiyukiTotal ? covered / hiyukiTotal : 0, hits, segments: stable.segments,
    triggerAudits: stable.triggerAudits, effects: stable.effects,
    startupActions: rotation.startupActions,
    startupHits: startup.hits, startupSegments: startup.segments, startupTriggerAudits: startup.triggerAudits,
    startupEffects: startup.effects,
    contributions: actorTotals, panels: stable.panels, issues, valid: !issues.some((issue) => issue.level === 'error'),
    resourceEnd: Object.fromEntries((Object.keys(ACTORS) as ActorId[]).map((actorId) => {
      const value = stable.resourceAudit.state[actorId];
      return [actorId, { resonanceEnergy: value.resonanceEnergy, concerto: value.concerto,
        forte: ACTORS[actorId].resources.forteNames.map((name, index) => `${name}${value[`forte${index + 1}` as keyof typeof value].toFixed(0)}`).join(' / ') }];
    })) as SimulationResult['resourceEnd'],
    resourceStartState: stable.resourceAudit.startState,
    resourceEndState: stable.resourceAudit.state,
    startupResourceStartState: startup.resourceAudit.startState,
    startupResourceEndState: startup.resourceAudit.state,
    actionAudits: stable.resourceAudit.audits,
    invalidActionIds: stable.resourceAudit.invalidActionIds,
    startupActionAudits: startup.resourceAudit.audits,
    startupInvalidActionIds: startup.resourceAudit.invalidActionIds,
    snowRustStacks: stable.snowRustContributors.length,
    startupSnowRustStacks: startup.snowRustContributors.length,
  };
}

export function compareRotations(build: BuildConfig, rotations: RotationPreset[]): RotationComparison {
  const results = rotations.map((rotation) => simulate(build, rotation));
  const valid = results.filter((result) => result.valid);
  const best = valid.sort((a, b) => b.dps - a.dps)[0];
  return { results, bestRotationId: best?.rotationId ?? null };
}
