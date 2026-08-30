import type {
  ActorId,
  BuildConfig,
  MainStatId,
  SubstatId,
} from '@/src/domain/types';

export const ACTORS = {
  hiyuki: {
    id: 1108,
    name: '绯雪',
    role: '主输出',
    baseHp: 10300,
    baseAttack: 462.5,
    baseDefense: 1112.2202,
    critRate: 0.05,
    critDamage: 1.5,
    inherentAttackPct: 0.12,
    inherentHpPct: 0,
    inherentCritRate: 0.08,
    inherentHealing: 0,
    weapon: { id: 21020086, name: '灼霜', baseAttack: 587.5, critRate: 0.243, attackPct: 0.12 },
    sonata: '雪落无声之愿',
    mainEcho: '共鸣回响·鸣式·虚造神型',
    color: '#79c9ff',
    resources: { resonanceEnergy: 125, concerto: 100, forte1: 300, forte2: 4, forte3: 3, forte4: 3, forteNames: ['心念/寒意', '武霜·居合', '淬寒·枯霜', '锻雪·归刃'] },
  },
  lucilla: {
    id: 1109,
    name: '洛瑟菈',
    role: '霜渐辅助',
    baseHp: 12237.5,
    baseAttack: 375,
    baseDefense: 1197.7756,
    critRate: 0.05,
    critDamage: 1.5,
    inherentAttackPct: 0.12,
    inherentHpPct: 0,
    inherentCritRate: 0.08,
    inherentHealing: 0,
    weapon: { id: 21050086, name: '存帧', baseAttack: 587.5, critRate: 0.243, attackPct: 0.12 },
    sonata: '雪落无声之愿',
    mainEcho: '格洛犸图',
    color: '#b995ff',
    resources: { resonanceEnergy: 0, concerto: 100, forte1: 150, forte2: 10, forte3: 1, forte4: 3, forteNames: ['印象', '胶卷', '变焦', '照片'] },
  },
  suisui: {
    id: 1110,
    name: '穗穗',
    role: '治疗 / 增伤',
    baseHp: 16712.5,
    baseAttack: 287.5,
    baseDefense: 1099.998,
    critRate: 0.05,
    critDamage: 1.5,
    inherentAttackPct: 0,
    inherentHpPct: 0.12,
    inherentCritRate: 0,
    inherentHealing: 0.12,
    weapon: { id: 21050096, name: '栖霞饮露', baseAttack: 412.5, energyRegen: 0.7704, hpPct: 0.12 },
    sonata: '羽落空尘之歌',
    mainEcho: '封庭械囿',
    color: '#76e5c2',
    resources: { resonanceEnergy: 175, concerto: 100, forte1: 120, forte2: 600, forte3: 3, forte4: 0, forteNames: ['水云息', '芳菲信', '翾舞', '—'] },
  },
} as const;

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
  actors: {
    hiyuki: { actorId: 'hiyuki', level: 90, skillLevel: 10, chain: 0, weaponRank: 1, echoes: communityDpsPieces('hiyuki', 'resonance_liberation_damage_bonus') },
    lucilla: { actorId: 'lucilla', level: 90, skillLevel: 10, chain: 0, weaponRank: 1, echoes: communityDpsPieces('lucilla', 'normal_attack_damage_bonus') },
    suisui: { actorId: 'suisui', level: 90, skillLevel: 10, chain: 0, weaponRank: 1, echoes: communitySuisuiPieces() },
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
