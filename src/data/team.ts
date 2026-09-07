import type {
  ActorId,
  BuildConfig,
  MainStatId,
  SubstatId,
} from '@/src/domain/types';

export { ACTORS, ACTOR_IDS } from './characters';
export const RESONANCE_CHAINS: Record<ActorId, Array<{ name: string; description: string }>> = {
  hiyuki: [
    { name: '不见春', description: '预求身普攻、重击、空中攻击与闪避反击的伤害倍率提升120%；见心使下一次预求身第1、2段各额外附加1次霜渐。' },
    { name: '于无声处冰冷燃烧', description: '普攻·居合的伤害倍率提升125%；首次启动按脱战4秒与预求身预热计算：锻雪+3、武霜+3，后续2次白玉切/落华各额外回复50寒意，并派生四居合启动轴。' },
    { name: '我身无我亦无穷', description: '初始获得1层雪锈；寒簇与枯霜倍率提升160%；2层雪锈的额外霜冻异常倍率再提升488%。' },
    { name: '有如苇草浮沉', description: '施放三种共鸣技能后，全队造成伤害提升20%，持续30秒；白玉切和落华回复18%生命上限，治疗只作机制说明。' },
    { name: '千祈万愿尽求我身', description: '三种共鸣技能的伤害倍率提升80%。' },
    { name: '纵使前路永夜无终', description: '见心与归刃暴击伤害提升500%；2层雪锈额外获得40%暴伤，队伍附加霜渐均可触发额外霜冻；3层时霜冻最终伤害再提升25%。' },
  ],
  lucilla: [
    { name: '遥远的晌午', description: '施放追光后暴击提升20%，持续10秒；完美焦距与抗打断不改变伤害公式。' },
    { name: '酣睡的月光', description: '霜渐模态下，追忆期间及退出后30秒，敌人受到的霜渐效应伤害加深80%。' },
    { name: '时间自无声处消逝', description: '断舍离的伤害倍率提升100%。' },
    { name: '过去悄然沉默', description: '每次施放遗忘使攻击提升10%，最多3层，持续6秒。' },
    { name: '岁月如溪水', description: '遗忘的伤害倍率提升50%。' },
    { name: '在如烟的时间里张望', description: '每消耗1张照片获得1层铭记；每层使断舍离伤害提升200%，最多3层。' },
  ],
  suisui: [
    { name: '雨洗千山皆入画', description: '烟岚持有者附加或造成异常效应伤害也会刷新攻击提升；第3次翾舞的重明照影持续时间翻倍。' },
    { name: '霞铺万顷欲流金', description: '山河水境内触发对应异常效果后，触发角色暴击伤害提升50%，持续30秒；离开领域时暂时失效。' },
    { name: '半卷疏帘邀晚照', description: '濯雨时后可直出第4段；消耗点翠额外回复20协奏和350芳菲信，25秒一次，切人移除。' },
    { name: '一桁秋山共我吟', description: '润物和春生治疗量提升50%；当前伤害计算器只在触发审计中标注。' },
    { name: '愿乘东风千万里', description: '普攻·濯雨时和重击·濯雨时的伤害倍率提升100%。' },
    { name: '不负江山锦绣心', description: '变奏·泠泠漱玉声和共鸣技能·醒春潮的暴击伤害提升500%。' },
  ],
};

// 武器数据独立于角色；此导出保留给既有公式用例。
export { weaponRefinementValues, weaponRefinementDescription } from './weapons';

export const MAIN_STAT_VALUES: Record<1 | 3 | 4, Partial<Record<MainStatId, number>>> = {
  4: { critRate: 0.22, critDamage: 0.44, healingBonus: 0.26, attackPct: 0.33, hpPct: 0.33 },
  3: { glacioDamage: 0.3, energyRegen: 0.32, attackPct: 0.3, hpPct: 0.3 },
  1: { attackPct: 0.18, hpPct: 0.228 },
};

export const FIXED_MAIN_STATS: Record<1 | 3 | 4, { attack: number; hp: number }> = {
  4: { attack: 150, hp: 0 },
  3: { attack: 100, hp: 0 },
  1: { attack: 0, hp: 2280 },
};

/**
 * 《鸣潮动作数据汇总》base!Q55:V58 的偏谐/谐度破坏目标档位。
 * 最终伤害使用 costScale × correction；typeRate 是工作簿保留的类型倍率字段。
 */
export const TARGET_DESTRUCTION_TIERS = {
  1: { cost: 1, label: '1C普通敌人', typeRate: 10000, costScale: 0.000184818481848185, correction: 1.00260700871199, relativeTo1C: 1 },
  3: { cost: 3, label: '3C精英敌人', typeRate: 30000, costScale: 0.000554455445544555, correction: 1.00264401759432, relativeTo1C: 3.00011073795218 },
  4: { cost: 4, label: '4C Boss', typeRate: 140000, costScale: 0.00258745874782178, correction: 1.00264699923041, relativeTo1C: 14.0005584220104 },
} as const;

export const MAIN_STAT_LABELS: Record<MainStatId, string> = {
  critRate: '暴击',
  critDamage: '暴击伤害',
  healingBonus: '治疗效果',
  glacioDamage: '冷凝伤害',
  energyRegen: '共鸣效率',
  attackPct: '攻击力',
  hpPct: '生命值',
};

export const MAIN_STAT_OPTIONS: Record<1 | 3 | 4, MainStatId[]> = {
  4: ['critRate', 'critDamage', 'healingBonus', 'attackPct', 'hpPct'],
  3: ['glacioDamage', 'energyRegen', 'attackPct', 'hpPct'],
  1: ['attackPct', 'hpPct'],
};

export const SUBSTAT_OPTIONS: Record<SubstatId, { label: string; unit: 'flat' | 'percent'; values: number[] }> = {
  flat_hp: { label: '固定生命值', unit: 'flat', values: [320, 360, 390, 430, 470, 510, 540, 580] },
  flat_attack: { label: '固定攻击力', unit: 'flat', values: [30, 40, 50, 60] },
  flat_defense: { label: '固定防御力', unit: 'flat', values: [40, 50, 60, 70] },
  hp_bonus: { label: '生命值加成', unit: 'percent', values: [6.4, 7.1, 7.9, 8.6, 9.4, 10.1, 10.9, 11.6] },
  attack_bonus: { label: '攻击力加成', unit: 'percent', values: [6.4, 7.1, 7.9, 8.6, 9.4, 10.1, 10.9, 11.6] },
  defense_bonus: { label: '防御力加成', unit: 'percent', values: [8.1, 9, 10, 10.9, 11.8, 12.8, 13.8, 14.7] },
  resonance_skill_damage_bonus: { label: '共鸣技能伤害加成', unit: 'percent', values: [6.4, 7.1, 7.9, 8.6, 9.4, 10.1, 10.9, 11.6] },
  normal_attack_damage_bonus: { label: '普攻伤害加成', unit: 'percent', values: [6.4, 7.1, 7.9, 8.6, 9.4, 10.1, 10.9, 11.6] },
  heavy_attack_damage_bonus: { label: '重击伤害加成', unit: 'percent', values: [6.4, 7.1, 7.9, 8.6, 9.4, 10.1, 10.9, 11.6] },
  resonance_liberation_damage_bonus: { label: '共鸣解放伤害加成', unit: 'percent', values: [6.4, 7.1, 7.9, 8.6, 9.4, 10.1, 10.9, 11.6] },
  critical_rate: { label: '暴击', unit: 'percent', values: [6.3, 6.9, 7.5, 8.1, 8.7, 9.3, 9.9, 10.5] },
  critical_damage: { label: '暴击伤害', unit: 'percent', values: [12.6, 13.8, 15, 16.2, 17.4, 18.6, 19.8, 21] },
  resonance_efficiency: { label: '共鸣效率', unit: 'percent', values: [6.8, 7.6, 8.4, 9.2, 10, 10.8, 11.6, 12.4] },
};

function pieces(actorId: ActorId, mainStats: MainStatId[]) {
  const costs = [4, 3, 3, 1, 1] as const;
  return costs.map((cost, index) => ({
    id: `${actorId}-echo-${index + 1}`,
    cost,
    mainStat: mainStats[index],
    substats: [],
  }));
}

function communityDpsPieces(actorId: 'hiyuki' | 'lucilla', damageSubstat: 'resonance_liberation_damage_bonus' | 'normal_attack_damage_bonus') {
  const mainStats: MainStatId[] = ['critDamage', 'glacioDamage', 'glacioDamage', 'attackPct', 'attackPct'];
  const result = pieces(actorId, mainStats);
  return result.map((piece, index) => ({
    ...piece,
    substats: [
      { id: 'critical_rate' as const, value: 8.1 },
      { id: 'critical_damage' as const, value: 16.2 },
      ...(index < 2 ? [{ id: 'attack_bonus' as const, value: 8.6 }] : []),
      ...(index >= 2 && index < 4 ? [{ id: damageSubstat, value: 8.6 }] : []),
      ...(index < 2 ? [{ id: 'resonance_efficiency' as const, value: 12.4 }] : []),
    ],
  }));
}

function communitySuisuiPieces() {
  return pieces('suisui', ['hpPct', 'energyRegen', 'energyRegen', 'hpPct', 'hpPct']).map((piece) => ({
    ...piece,
    substats: [
      { id: 'resonance_efficiency' as const, value: 10 },
      { id: 'hp_bonus' as const, value: 9.4 },
    ],
  }));
}

export const DEFAULT_BUILD: BuildConfig = {
  schemaVersion: 1,
  team: ['hiyuki', 'lucilla', 'suisui'],
  actors: {
    hiyuki: { actorId: 'hiyuki', weaponId: 'blazing-frost', level: 90, skillLevel: 10, chain: 0, weaponRank: 1, hiyukiLiberationPoints: 1, echoes: communityDpsPieces('hiyuki', 'resonance_liberation_damage_bonus') },
    lucilla: { actorId: 'lucilla', weaponId: 'captured-frames', level: 90, skillLevel: 10, chain: 0, weaponRank: 1, echoes: communityDpsPieces('lucilla', 'normal_attack_damage_bonus') },
    suisui: { actorId: 'suisui', weaponId: 'rosy-dew', level: 90, skillLevel: 10, chain: 0, weaponRank: 1, echoes: communitySuisuiPieces() },
  },
  target: { level: 100, defense: 1592, resistance: 0.2, cost: 4, weaknessValue: 10000 },
  timing: { fps: 60, swapLockFrames: 19, sameActorReturnCdFrames: 60, safeCancelMarginFrames: 0 },
};

export const DATA_PROVENANCE = {
  encore: 'encore.moe 简体中文快照 · 2026-08-28',
  actionWorkbook: '鸣潮动作数据汇总 · Resource Version 3.6.4',
  substats: '库洛韩国区《频整器及调谐器概率公示》· 2026-07-02',
  mainStats: '五星 +25 声骸实现常量；非 encore.moe 字段',
};
