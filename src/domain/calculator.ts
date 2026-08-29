import { ACTORS, FIXED_MAIN_STATS, MAIN_STAT_VALUES, TARGET_DESTRUCTION_TIERS } from '@/src/data/team';
import { ACTIONS } from '@/src/data/rotations';
import { auditActionResources } from './timeline';
import type {
  ActiveEffect,
  ActorId,
  ActorPanel,
  BuildConfig,
  DamageTag,
  EffectModifier,
  HitAudit,
  RotationComparison,
  RotationPreset,
  SimulationResult,
  SubstatId,
  ValidationIssue,
} from './types';

const FROST_BASE = 3674;
const FROST_MV: Record<number, number> = {
  0: 0, 1: 0.1019, 2: 0.2038, 3: 0.3057, 4: 0.4075, 5: 0.5094,
  6: 0.6113, 7: 0.7132, 8: 0.8151, 9: 1.4264, 10: 2.0377,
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
  resistance?: number; defReduction?: number;
}) {
  const baseDamage = FROST_BASE * input.statusMv;
  const amplifyMultiplier = 1 + (input.amplify ?? 0);
  const defense = defenseMultiplier(input.attackerLevel ?? 90, input.enemyDefense ?? 1592, 0, input.defReduction ?? 0);
  const resistance = resistanceMultiplier(input.resistance ?? 0.2);
  const damage = baseDamage * amplifyMultiplier * defense * resistance;
  return { baseDamage, amplifyMultiplier, defenseMultiplier: defense, resistanceMultiplier: resistance, damage };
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

function substatTotals(build: BuildConfig, actorId: ActorId) {
  const totals = new Map<SubstatId, number>();
  for (const echo of build.actors[actorId].echoes) {
    for (const roll of echo.substats) {
      const value = pctSubstats.has(roll.id) ? roll.value / 100 : roll.value;
      totals.set(roll.id, (totals.get(roll.id) ?? 0) + value);
    }
  }
  return (id: SubstatId) => totals.get(id) ?? 0;
}

export function buildPanel(build: BuildConfig, actorId: ActorId): ActorPanel {
  const actor = ACTORS[actorId];
  const sub = substatTotals(build, actorId);
  const baseAttack = actor.baseAttack + actor.weapon.baseAttack;
  let attackPct = actor.inherentAttackPct + ('attackPct' in actor.weapon ? (actor.weapon.attackPct ?? 0) : 0) + sub('attack_bonus');
  let hpPct = actor.inherentHpPct + ('hpPct' in actor.weapon ? (actor.weapon.hpPct ?? 0) : 0) + sub('hp_bonus');
  let flatAttack = sub('flat_attack');
  let flatHp = sub('flat_hp');
  let critRate = actor.critRate + actor.inherentCritRate + ('critRate' in actor.weapon ? (actor.weapon.critRate ?? 0) : 0) + sub('critical_rate');
  let critDamage = actor.critDamage + sub('critical_damage');
  let energyRegen = 1 + ('energyRegen' in actor.weapon ? (actor.weapon.energyRegen ?? 0) : 0) + sub('resonance_efficiency');
  let healingBonus = actor.inherentHealing;
  let glacioDamage = actorId === 'suisui' ? 0 : 0.1; // 雪落无声2件；5件的10%由异常附加事件刷新

  for (const echo of build.actors[actorId].echoes) {
    const value = MAIN_STAT_VALUES[echo.cost][echo.mainStat] ?? 0;
    flatAttack += FIXED_MAIN_STATS[echo.cost].attack;
    flatHp += FIXED_MAIN_STATS[echo.cost].hp;
    if (echo.mainStat === 'attackPct') attackPct += value;
    if (echo.mainStat === 'hpPct') hpPct += value;
    if (echo.mainStat === 'critRate') critRate += value;
    if (echo.mainStat === 'critDamage') critDamage += value;
    if (echo.mainStat === 'energyRegen') energyRegen += value;
    if (echo.mainStat === 'healingBonus') healingBonus += value;
    if (echo.mainStat === 'glacioDamage') glacioDamage += value;
  }
  if (actorId === 'suisui') { energyRegen += 0.1; healingBonus += 0.1; } // 羽落空尘2件 + 封庭械囿首位
  if (actorId === 'hiyuki') glacioDamage += 0.12; // 主声骸首位效果

  return {
    baseAttack,
    attack: baseAttack * (1 + attackPct) + flatAttack,
    hp: actor.baseHp * (1 + hpPct) + flatHp,
    critRate, critDamage, energyRegen, glacioDamage,
    normalDamage: sub('normal_attack_damage_bonus'),
    heavyDamage: sub('heavy_attack_damage_bonus'),
    skillDamage: sub('resonance_skill_damage_bonus'),
    liberationDamage: sub('resonance_liberation_damage_bonus') + (actorId === 'hiyuki' ? 0.12 : 0),
    echoDamage: 0,
    healingBonus,
  };
}

function materializeEffects(rotation: RotationPreset, includePrevious: boolean, invalidActionIds = new Set<string>()) {
  const effects: ActiveEffect[] = [];
  const occurrences = new Map<string, number>();
  const obsoleteStaticEffects = new Set(['hiyuki-rust-crit', 'hiyuki-rust-frost']);
  for (const scheduled of rotation.actions) {
    if (invalidActionIds.has(scheduled.id)) continue;
    const occurrence = (occurrences.get(scheduled.actionKey) ?? 0) + 1;
    occurrences.set(scheduled.actionKey, occurrence);
    for (const rule of rotation.effectRules) {
      // 旧浏览器存档曾把雪锈写成“绯雪变奏时直接三层”；现在由事件状态机动态生成。
      if (obsoleteStaticEffects.has(rule.id)) continue;
      if (rule.triggerActionKey !== scheduled.actionKey || (rule.triggerOccurrence && rule.triggerOccurrence !== occurrence)) continue;
      const actionTimeStop = ACTIONS[scheduled.actionKey]?.timeStopFrames ?? 0;
      const startFrame = scheduled.startFrame + Math.max(0, rule.startOffsetFrames - actionTimeStop);
      effects.push({ ...rule, startFrame, endFrame: startFrame + rule.durationFrames });
      if (includePrevious && startFrame + rule.durationFrames > rotation.cycleFrames) {
        effects.push({ ...rule, id: `${rule.id}-previous`, label: `${rule.label}（上轮）`, startFrame: startFrame - rotation.cycleFrames, endFrame: startFrame + rule.durationFrames - rotation.cycleFrames });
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
  }, { attackPct: 0, hpPct: 0, damageBonus: 0, amplify: 0, critRate: 0, critDamage: 0, resistanceShred: 0, defIgnore: 0, frostAmplify: 0, harmonyAmplify: 0, defReduction: 0, independent: 0 });
}

function effectAudit(effects: ActiveEffect[], frame: number) {
  return effects.map((effect) => {
    const impacts: Array<{ zone: import('./types').FormulaZone; stat: string; value: number }> = [];
    if (effect.modifier.attackPct) impacts.push({ zone: '缩放属性', stat: '攻击力%', value: effect.modifier.attackPct });
    if (effect.modifier.hpPct) impacts.push({ zone: '缩放属性', stat: '生命值%', value: effect.modifier.hpPct });
    if (effect.modifier.damageBonus) impacts.push({ zone: '增伤区', stat: '伤害加成', value: effect.modifier.damageBonus });
    if (effect.modifier.amplify) impacts.push({ zone: '加深区', stat: '伤害加深', value: effect.modifier.amplify });
    if (effect.modifier.frostAmplify) impacts.push({ zone: '加深区', stat: '霜渐伤害加深', value: effect.modifier.frostAmplify });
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

function makeDirectAudit(args: {
  actorId: ActorId; actionId: string; actionName: string; hitId: string; hitLabel: string;
  frame: number; mv: number; tag: DamageTag; panel: ActorPanel; effects: ActiveEffect[];
  build: BuildConfig; source: string; frostCap: number; stacksBefore: number; stacksAfter: number; defIgnore?: number;
  snowRustStacks: number; scaleStat?: 'attack' | 'hp';
}): HitAudit {
  const buffs = args.effects.filter((effect) => effect.kind === 'buff');
  const debuffs = args.effects.filter((effect) => effect.kind === 'debuff');
  const buffMod = sumModifiers(buffs);
  const debuffMod = sumModifiers(debuffs);
  const scaler = args.scaleStat === 'hp' ? args.panel.hp : args.panel.attack + args.panel.baseAttack * buffMod.attackPct;
  const result = calculateDirectDamage({
    scaler, mv: args.mv, damageBonus: args.panel.glacioDamage + tagBonus(args.panel, args.tag) + buffMod.damageBonus,
    amplify: buffMod.amplify + debuffMod.amplify, critRate: args.panel.critRate + buffMod.critRate, critDamage: args.panel.critDamage + buffMod.critDamage,
    enemyDefense: args.build.target.defense, resistance: args.build.target.resistance - debuffMod.resistanceShred,
    defIgnore: (args.defIgnore ?? 0) + buffMod.defIgnore, defReduction: debuffMod.defReduction, independent: 1 + buffMod.independent,
  });
  return {
    hitId: args.hitId, actionId: args.actionId, frame: args.frame, actorId: args.actorId,
    actorName: ACTORS[args.actorId].name, actionName: args.actionName, hitLabel: args.hitLabel,
    damageClass: 'direct', tag: args.tag, mv: args.mv, scaler, baseDamage: result.baseDamage,
    damageBonusMultiplier: result.damageBonusMultiplier, amplifyMultiplier: result.amplifyMultiplier,
    defenseMultiplier: result.defenseMultiplier, resistanceMultiplier: result.resistanceMultiplier,
    critRate: args.panel.critRate + buffMod.critRate, critDamage: args.panel.critDamage + buffMod.critDamage,
    normalDamage: result.normal, critDamageValue: result.crit, expectedDamage: result.expected,
    activeEffects: args.effects.map((effect) => effect.label),
    activeBuffs: buffs.map((effect) => effect.label), activeDebuffs: debuffs.map((effect) => effect.label),
    buffDetails: effectAudit(buffs, args.frame), debuffDetails: effectAudit(debuffs, args.frame),
    formulaParts: [
      { zone: '缩放属性', value: scaler, expression: `最终攻击 ${scaler.toFixed(2)}` },
      { zone: '技能倍率', value: args.mv, expression: `${(args.mv * 100).toFixed(2)}%` },
      { zone: '增伤区', value: result.damageBonusMultiplier, expression: `1 + ${(result.damageBonusMultiplier - 1).toFixed(4)}` },
      { zone: '加深区', value: result.amplifyMultiplier, expression: `1 + ${(result.amplifyMultiplier - 1).toFixed(4)}` },
      { zone: '暴击区', value: critExpectedMultiplier(args.panel.critRate + buffMod.critRate, args.panel.critDamage + buffMod.critDamage), expression: `1 + 暴击率 × (暴伤 - 1)` },
      { zone: '独立乘区', value: 1 + buffMod.independent, expression: `1 + ${buffMod.independent.toFixed(4)}` },
      { zone: '防御区', value: result.defenseMultiplier, expression: result.defenseMultiplier.toFixed(6) },
      { zone: '抗性区', value: result.resistanceMultiplier, expression: result.resistanceMultiplier.toFixed(4) },
    ], frostCap: args.frostCap,
    frostStacksBefore: args.stacksBefore, frostStacksAfter: args.stacksAfter, snowRustStacks: args.snowRustStacks, source: args.source,
  };
}

function makeFrostAudit(args: {
  actorId: ActorId; actionId: string; actionName: string; hitId: string; hitLabel: string;
  frame: number; statusMv: number; effects: ActiveEffect[]; build: BuildConfig; cap: number; before: number; after: number; snowRustStacks: number;
}): HitAudit {
  const buffs = args.effects.filter((effect) => effect.kind === 'buff');
  const debuffs = args.effects.filter((effect) => effect.kind === 'debuff');
  const buffMod = sumModifiers(buffs);
  const debuffMod = sumModifiers(debuffs);
  const result = calculateFrostbiteDamage({ statusMv: args.statusMv, amplify: buffMod.amplify + buffMod.frostAmplify + debuffMod.amplify + debuffMod.frostAmplify,
    enemyDefense: args.build.target.defense, resistance: args.build.target.resistance - debuffMod.resistanceShred, defReduction: debuffMod.defReduction });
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
      { zone: '缩放属性', value: FROST_BASE, expression: '等级常量 3674' },
      { zone: '技能倍率', value: args.statusMv, expression: `状态倍率 ${(args.statusMv * 100).toFixed(2)}%` },
      { zone: '增伤区', value: 1, expression: '霜渐不吃常规增伤' },
      { zone: '加深区', value: result.amplifyMultiplier, expression: `1 + ${(result.amplifyMultiplier - 1).toFixed(4)}` },
      { zone: '暴击区', value: 1, expression: '不可暴击' },
      { zone: '独立乘区', value: 1, expression: '1.0000' },
      { zone: '防御区', value: result.defenseMultiplier, expression: result.defenseMultiplier.toFixed(6) },
      { zone: '抗性区', value: result.resistanceMultiplier, expression: result.resistanceMultiplier.toFixed(4) },
    ], frostCap: args.cap,
    frostStacksBefore: args.before, frostStacksAfter: args.after, snowRustStacks: args.snowRustStacks,
    source: '霜渐/霜冻社区实测公式；非库洛公开公式',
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
      { zone: '等级基值', value: result.levelBase, expression: '90级谐破基值 3,865,000' },
      { zone: '目标COST档', value: result.tier.relativeTo1C, expression: `${result.tier.label}：U×V，相对1C约 ${result.tier.relativeTo1C.toFixed(4)}倍` },
      { zone: '目标Weakness', value: result.weaknessMultiplier, expression: `${args.build.target.weaknessValue} × 0.0001` },
      { zone: '破坏动作系数', value: args.actionCoefficient, expression: `${args.hitLabel}：${args.actionCoefficient.toFixed(4)}` },
      { zone: '谐破增幅', value: result.amplifyMultiplier, expression: `1 + ${(result.amplifyMultiplier - 1).toFixed(4)}` },
      { zone: '防御区', value: result.defenseMultiplier, expression: result.defenseMultiplier.toFixed(6) },
      { zone: '抗性区', value: result.resistanceMultiplier, expression: result.resistanceMultiplier.toFixed(4) },
    ],
    frostCap: args.frostCap, frostStacksBefore: args.frostStacks, frostStacksAfter: args.frostStacks,
    snowRustStacks: args.snowRustStacks,
    source: `${args.source}；目标档位 base!S58:V58；等级基值 base!AN145:AP145`,
  };
}

function runOnce(
  build: BuildConfig,
  rotation: RotationPreset,
  includePrevious: boolean,
  initialState?: ReturnType<typeof auditActionResources>['state'],
  initialIntroToken = includePrevious,
  initialSnowRustContributors: ActorId[] = [],
) {
  const panels = Object.fromEntries((Object.keys(ACTORS) as ActorId[]).map((id) => [id, buildPanel(build, id)])) as Record<ActorId, ActorPanel>;
  const energyRegen = Object.fromEntries((Object.keys(ACTORS) as ActorId[]).map((id) => [id, panels[id].energyRegen])) as Record<ActorId, number>;
  const resourceAudit = auditActionResources(rotation.actions, energyRegen, initialState, initialIntroToken);
  const invalidActionIds = new Set(resourceAudit.invalidActionIds);
  const suisuiErPercent = panels.suisui.energyRegen * 100;
  const mistAttack = Math.min(0.5, Math.max(0, (suisuiErPercent - 200) / 0.12 * 0.001));
  const featherAttack = Math.min(0.25, panels.suisui.energyRegen * 0.1);
  const shadowDamage = Math.min(0.12, Math.max(0, suisuiErPercent - 200) * 0.002);
  const effects = materializeEffects(rotation, includePrevious, invalidActionIds).map((effect) => {
    if (effect.id.startsWith('mist')) return { ...effect, label: `烟岚·攻击提升${(mistAttack * 100).toFixed(1)}%`, modifier: { ...effect.modifier, attackPct: mistAttack } };
    if (effect.id.startsWith('feather-')) return { ...effect, label: effect.label.replace('25%', `${(featherAttack * 100).toFixed(1)}%`), modifier: { ...effect.modifier, attackPct: featherAttack } };
    if (effect.id.startsWith('suisui-shadow-')) return { ...effect, label: `重明照影·伤害提升${(shadowDamage * 100).toFixed(1)}%`, modifier: { ...effect.modifier, damageBonus: shadowDamage } };
    return effect;
  });
  effects.push(
    { id: 'panel-hiyuki-weapon-attack', label: '灼霜·攻击+12%', sourceActorId: 'hiyuki', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['hiyuki'], damageClasses: ['direct'], modifier: { attackPct: 0.12 }, source: '绯雪｜灼霜 R1；仅自身，已计入面板', auditOnly: true },
    { id: 'panel-lucilla-weapon-attack', label: '存帧·攻击+12%', sourceActorId: 'lucilla', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['lucilla'], damageClasses: ['direct'], modifier: { attackPct: 0.12 }, source: '洛瑟菈｜存帧 R1；仅自身，已计入面板', auditOnly: true },
    { id: 'panel-suisui-weapon-hp', label: '栖霞饮露·生命+12%', sourceActorId: 'suisui', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['suisui'], damageClasses: ['direct'], modifier: { hpPct: 0.12 }, source: '穗穗｜栖霞饮露 R1；仅自身，已计入面板', auditOnly: true },
    { id: 'panel-hiyuki-sonata-2', label: '雪落无声之愿2件·冷凝+10%', sourceActorId: 'hiyuki', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['hiyuki'], damageClasses: ['direct'], modifier: { damageBonus: 0.1 }, source: '绯雪｜雪落无声之愿2件；仅自身，已计入面板', auditOnly: true },
    { id: 'panel-lucilla-sonata-2', label: '雪落无声之愿2件·冷凝+10%', sourceActorId: 'lucilla', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['lucilla'], damageClasses: ['direct'], modifier: { damageBonus: 0.1 }, source: '洛瑟菈｜雪落无声之愿2件；仅自身，已计入面板', auditOnly: true },
    { id: 'panel-hiyuki-main-echo-cold', label: '虚造神型·冷凝+12%', sourceActorId: 'hiyuki', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['hiyuki'], damageClasses: ['direct'], modifier: { damageBonus: 0.12 }, source: '绯雪｜主声骸首位装配；仅自身，已计入面板', auditOnly: true },
    { id: 'panel-hiyuki-main-echo-liberation', label: '虚造神型·解放+12%', sourceActorId: 'hiyuki', kind: 'buff', startFrame: -99999, endFrame: 99999,
      targetActors: ['hiyuki'], damageClasses: ['direct'], tags: ['liberation'], modifier: { damageBonus: 0.12 }, source: '绯雪｜主声骸首位装配；仅自身，已计入面板', auditOnly: true },
  );
  const queue = rotation.actions.flatMap((scheduled) => {
    if (invalidActionIds.has(scheduled.id)) return [];
    const action = ACTIONS[scheduled.actionKey];
    if (!action) return [];
    return [...action.hits, ...(action.triggeredHits ?? [])].map((hit) => ({ kind: 'hit' as const, scheduled, action, hit,
      frame: scheduled.startFrame + Math.max(0, hit.offsetFrames - (action.timeStopFrames ?? 0)) }));
  });
  const outro = rotation.actions.find((item) => item.actionKey === 'suisui_outro' && !invalidActionIds.has(item.id));
  const danceQueue = outro ? [273, 633, 993]
    .map((offset, index) => ({ kind: 'dance' as const, frame: outro.startFrame + offset, index, outro }))
    .filter((event) => event.frame <= rotation.cycleFrames) : [];
  const events = [...queue, ...danceQueue].sort((a, b) => a.frame - b.frame);
  const hits: HitAudit[] = [];
  let frostStacks = 0;
  let lucillaFilm = 0;
  let filmInitialized = false;
  let lastFilmTrigger = -Infinity;
  let lastSnowExtension = -Infinity;
  let snowExtensionCount = 0;
  const snowRustContributors = new Set<ActorId>(initialSnowRustContributors);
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

  function upsertEffect(effect: ActiveEffect) {
    const existing = effects.find((item) => item.id === effect.id);
    if (existing) Object.assign(existing, effect);
    else effects.push(effect);
  }

  function syncSnowRustEffects(frame: number) {
    const stacks = snowRustContributors.size;
    if (stacks < 1) return;
    const contributors = [...snowRustContributors].map((id) => ACTORS[id].name).join('、');
    upsertEffect({
      id: 'hiyuki-rust-crit', label: `雪锈${stacks}层·绯雪暴伤+40%`, sourceActorId: 'hiyuki', kind: 'buff',
      startFrame: frame, endFrame: Number.POSITIVE_INFINITY, permanent: true,
      targetActors: ['hiyuki'], damageClasses: ['direct'], modifier: { critDamage: 0.4 },
      source: `绯雪｜固有技能·细雪；当前贡献角色：${contributors}；编队前不重置`,
    });
    const frostAmplify = stacks >= 3 ? 0.6 : 0.3;
    upsertEffect({
      id: 'hiyuki-rust-frost', label: `雪锈${stacks}层·敌方霜冻承伤+${Math.round(frostAmplify * 100)}%`, sourceActorId: 'hiyuki', kind: 'debuff',
      startFrame: frame, endFrame: Number.POSITIVE_INFINITY, permanent: true,
      targetActors: 'team', requiredActiveActorId: 'hiyuki', damageClasses: ['frostbite'], modifier: { frostAmplify },
      source: `绯雪｜固有技能·细雪；当前贡献角色：${contributors}；仅绯雪前台范围内`,
    });
  }

  if (snowRustContributors.size) syncSnowRustEffects(0);

  function refreshApplicationBuffs(actorId: ActorId, frame: number) {
    if (actorId !== 'suisui') {
      upsertEffect({ id: `snow-cold-${actorId}`, label: '雪落无声之愿·冷凝伤害+10%', sourceActorId: actorId, kind: 'buff',
        startFrame: frame, endFrame: frame + 900, targetActors: [actorId], damageClasses: ['direct'], modifier: { damageBonus: 0.1 },
        source: `${ACTORS[actorId].name}｜雪落无声之愿5件；仅自身` });
    }
    if (actorId === 'suisui') {
      upsertEffect({ id: 'feather', label: `重明之羽·全队攻击+${(featherAttack * 100).toFixed(1)}%`, sourceActorId: 'suisui', kind: 'buff',
        startFrame: frame, endFrame: frame + 600, targetActors: 'team', modifier: { attackPct: featherAttack },
        source: '穗穗｜羽落空尘之歌5件；附加霜渐后刷新10秒' });
    }
    if (actorId === 'hiyuki') {
      upsertEffect({ id: 'hiyuki-weapon', label: '灼霜·冷凝加深28%', sourceActorId: 'hiyuki', kind: 'buff', startFrame: frame, endFrame: frame + 360,
        targetActors: ['hiyuki'], modifier: { amplify: 0.28 }, source: '绯雪｜灼霜 R1；仅自身，附加霜渐后刷新6秒' });
      upsertEffect({ id: 'hiyuki-weapon-def', label: '灼霜·解放无视防御10%', sourceActorId: 'hiyuki', kind: 'buff', startFrame: frame, endFrame: frame + 360,
        targetActors: ['hiyuki'], damageClasses: ['direct'], tags: ['liberation'], modifier: { defIgnore: 0.1 }, source: '绯雪｜灼霜 R1；仅自身解放伤害' });
      upsertEffect({ id: 'hiyuki-weapon-frost', label: '灼霜·敌方霜渐承伤+20%', sourceActorId: 'hiyuki', kind: 'debuff', startFrame: frame, endFrame: frame + 360,
        targetActors: 'team', requiredActiveActorId: 'hiyuki', damageClasses: ['frostbite'], modifier: { frostAmplify: 0.2 }, source: '绯雪｜灼霜 R1；仅绯雪前台范围内' });
    }
    if (actorId === 'lucilla') {
      upsertEffect({ id: 'lucilla-weapon', label: '存帧·全队攻击24%', sourceActorId: 'lucilla', kind: 'buff', startFrame: frame, endFrame: frame + 1800,
        targetActors: 'team', modifier: { attackPct: 0.24 }, source: '洛瑟菈｜存帧 R1；附加霜渐后刷新30秒' });
      upsertEffect({ id: 'lucilla-self', label: '存帧·自身冷凝伤害+30%', sourceActorId: 'lucilla', kind: 'buff', startFrame: frame, endFrame: frame + 720,
        targetActors: ['lucilla'], modifier: { damageBonus: 0.3 }, source: '洛瑟菈｜存帧 R1；仅自身，附加霜渐后刷新12秒' });
    }
  }

  function addFrostApplication(actorId: ActorId, actionId: string, actionName: string, hitId: string, hitLabel: string, frame: number, cap: number, inherent = false) {
    refreshApplicationBuffs(actorId, frame);
    if (!snowRustContributors.has(actorId) && snowRustContributors.size < 3) {
      snowRustContributors.add(actorId);
      syncSnowRustEffects(frame);
    }
    const before = frostStacks;
    frostStacks = Math.min(cap, frostStacks + 1);
    const frostEffects = activeEffectsAt(effects, actorId, activeActorAt(frame), frame, 'frostbite', 'frostbite');
    hits.push(makeFrostAudit({ actorId, actionId, actionName, hitId, hitLabel, frame,
      statusMv: FROST_MV[cap], effects: frostEffects, build, cap, before, after: frostStacks, snowRustStacks: snowRustContributors.size }));
    if (inherent && actorId === 'hiyuki' && snowRustContributors.size >= 2 && activeActorAt(frame) === 'hiyuki') {
      hits.push(makeFrostAudit({ actorId, actionId, actionName, hitId: `${hitId}:inherent`, hitLabel: '霜结·额外102%', frame,
        statusMv: 1.02, effects: frostEffects, build, cap, before: frostStacks, after: frostStacks, snowRustStacks: snowRustContributors.size }));
    }
  }

  function tryTriggerLucillaFilm(triggerActorId: ActorId, scheduledId: string, actionName: string, hitId: string, frame: number, cap: number) {
    // 技能文本要求“除洛瑟菈以外的登场角色”附加霜渐：
    // 洛瑟菈自身、后台召唤物或角色离场后才命中的脱手攻击都不能消耗胶卷。
    if (triggerActorId === 'lucilla' || activeActorAt(frame) !== triggerActorId) return;
    if (lucillaFilm <= 0 || frame - lastFilmTrigger < 30) return;
    lucillaFilm -= 1;
    lastFilmTrigger = frame;
    addFrostApplication('lucilla', scheduledId, `${actionName}·胶卷协同`, `${scheduledId}:${hitId}:film-1`, '胶卷·追加霜渐1', frame, cap);
    addFrostApplication('lucilla', scheduledId, `${actionName}·胶卷协同`, `${scheduledId}:${hitId}:film-2`, '胶卷·追加霜渐2', frame, cap);
  }

  for (const event of events) {
    if (!filmInitialized && event.frame >= lucillaModeStart) { lucillaFilm = 4; filmInitialized = true; }
    if (event.kind === 'dance') {
      const cap = event.frame >= fieldActivation && event.frame < fieldActivation + 1800 ? 13 : 10;
      addFrostApplication('suisui', event.outro.id, '延奏·翾舞', `${event.outro.id}:dance-${event.index + 1}`, `后台翾舞 ${event.index + 1}`, event.frame, cap);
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
    const directEffects = activeEffectsAt(effects, action.actorId, activeActorAt(frame), frame, 'direct', hit.tag);
    hits.push(makeDirectAudit({ actorId: action.actorId, actionId: scheduled.id, actionName: action.label,
      hitId: `${scheduled.id}:${hit.id}`, hitLabel: hit.label, frame, mv: hit.mv, tag: hit.tag,
      panel: panels[action.actorId], effects: directEffects, build, source: action.source ?? '', frostCap,
      stacksBefore: frostStacks, stacksAfter: frostStacks, snowRustStacks: snowRustContributors.size,
      defIgnore: hit.defIgnore, scaleStat: hit.scaleStat }));
    if (action.actorId === 'lucilla' && action.key === 'lucilla_enhanced_a3' && hit.id.startsWith('forget-')) {
      lucillaFilm = Math.min(10, lucillaFilm + 2);
    }
    if (action.actorId === 'hiyuki' && hit.tag === 'liberation') {
      const snow = effects.find((effect) => effect.id === 'hiyuki-snow');
      if (snow && frame >= snow.startFrame && frame < snow.endFrame && frame - lastSnowExtension >= 30 && snowExtensionCount < 6) {
        snow.endFrame += 240; lastSnowExtension = frame; snowExtensionCount += 1;
      }
    }
    if (hit.frostApplications) {
      for (let i = 0; i < hit.frostApplications; i += 1) {
        addFrostApplication(action.actorId, scheduled.id, action.label, `${scheduled.id}:${hit.id}:frost-${i + 1}`, `霜渐·附加${i + 1}`, frame, frostCap, true);
        tryTriggerLucillaFilm(action.actorId, scheduled.id, action.label, hit.id, frame, frostCap);
      }
    }
    if (hit.consumesFrostStacks) frostStacks = Math.max(0, frostStacks - hit.consumesFrostStacks);
  }
  return { panels, effects, hits, resourceAudit, snowRustContributors: [...snowRustContributors] };
}

export function simulate(build: BuildConfig, rotation: RotationPreset): SimulationResult {
  const startupRotation = {
    ...rotation,
    actions: rotation.startupActions,
    cycleFrames: rotation.startupCycleFrames,
  };
  const startup = runOnce(build, startupRotation, false);
  // 稳定轮必须从真实启动轮终态接续。再跑一轮只用于进入资源固定点，
  // 不能像旧实现那样每次都从“全员满能量”凭空初始化。
  const firstStable = runOnce(build, rotation, true, startup.resourceAudit.state, startup.resourceAudit.introToken, startup.snowRustContributors);
  const stable = firstStable.resourceAudit.invalidActionIds.length
    ? firstStable
    : runOnce(build, rotation, true, firstStable.resourceAudit.state, firstStable.resourceAudit.introToken, firstStable.snowRustContributors);
  const hits = stable.hits;
  const totalNormal = hits.reduce((sum, hit) => sum + hit.normalDamage, 0);
  const totalCrit = hits.reduce((sum, hit) => sum + hit.critDamageValue, 0);
  const totalExpected = hits.reduce((sum, hit) => sum + hit.expectedDamage, 0);
  const startupTotalExpected = startup.hits.reduce((sum, hit) => sum + hit.expectedDamage, 0);
  const cycleSeconds = rotation.cycleFrames / build.timing.fps;
  const issues: ValidationIssue[] = [];
  const maxFrame = Math.max(0, ...rotation.actions.flatMap((scheduled) => {
    const action = ACTIONS[scheduled.actionKey];
    return action ? [...action.hits, ...(action.triggeredHits ?? [])].map((hit) => scheduled.startFrame + Math.max(0, hit.offsetFrames - (action.timeStopFrames ?? 0))) : [];
  }));
  if (maxFrame > rotation.cycleFrames) issues.push({ level: 'error', code: 'HIT_AFTER_CYCLE', message: `末次命中在 ${maxFrame}F，超过循环锚点 ${rotation.cycleFrames}F。` });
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
    buffCoverage: hiyukiTotal ? covered / hiyukiTotal : 0, hits, effects: stable.effects,
    startupHits: startup.hits, startupEffects: startup.effects,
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
