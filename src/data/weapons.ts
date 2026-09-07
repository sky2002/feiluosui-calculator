import { ACTORS } from './characters';
import type { ActorBuild, ActorId, WeaponRank } from '../domain/types';

export interface WeaponRefinementValues {
  staticPct: number;
  selfAmplify: number;
  defIgnore: number;
  frostAmplify: number;
  selfDamageBonus: number;
  teamAttackPct: number;
  concerto: number;
}
const EMPTY_REFINEMENT: WeaponRefinementValues = {
  staticPct: 0,
  selfAmplify: 0,
  defIgnore: 0,
  frostAmplify: 0,
  selfDamageBonus: 0,
  teamAttackPct: 0,
  concerto: 0,
};
const refinement = (
  values: Partial<WeaponRefinementValues>,
): WeaponRefinementValues => ({ ...EMPTY_REFINEMENT, ...values });
const scale = [1, 1.25, 1.5, 1.75, 2];
export const WEAPONS = {
  'blazing-frost': {
    id: 21020086,
    name: '灼霜',
    type: 'sword',
    typeLabel: '迅刀',
    baseAttack: 587.5,
    critRate: 0.243,
    energyRegen: 0,
    staticStat: 'attackPct',
    refinements: scale.map((s) =>
      refinement({
        staticPct: 0.12 * s,
        selfAmplify: 0.28 * s,
        defIgnore: 0.1 * s,
        frostAmplify: 0.2 * s,
      }),
    ),
  },
  'captured-frames': {
    id: 21050086,
    name: '存帧',
    type: 'rectifier',
    typeLabel: '音感仪',
    baseAttack: 587.5,
    critRate: 0.243,
    energyRegen: 0,
    staticStat: 'attackPct',
    refinements: scale.map((s) =>
      refinement({
        staticPct: 0.12 * s,
        selfDamageBonus: 0.3 * s,
        teamAttackPct: 0.24 * s,
      }),
    ),
  },
  'rosy-dew': {
    id: 21050096,
    name: '栖霞饮露',
    type: 'rectifier',
    typeLabel: '音感仪',
    baseAttack: 412.5,
    critRate: 0,
    energyRegen: 0.7704,
    staticStat: 'hpPct',
    refinements: scale.map((s) =>
      refinement({
        staticPct: 0.12 * s,
        concerto: 8 * s,
        teamAttackPct: 0.2 * s,
      }),
    ),
  },
  none: {
    id: 0,
    name: '不装备武器',
    type: 'any',
    typeLabel: '无武器',
    baseAttack: 0,
    critRate: 0,
    energyRegen: 0,
    staticStat: 'attackPct',
    refinements: scale.map(() => EMPTY_REFINEMENT),
  },
} as const;
export type WeaponId = keyof typeof WEAPONS;
export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
export function compatibleWeapons(actorId: ActorId) {
  return WEAPON_IDS.filter(
    (id) =>
      WEAPONS[id].type === 'any' ||
      WEAPONS[id].type === ACTORS[actorId].weaponType,
  );
}
export function equippedWeapon(build: ActorBuild) {
  return WEAPONS[build.weaponId];
}
export function equippedRefinement(build: ActorBuild) {
  return equippedWeapon(build).refinements[build.weaponRank - 1];
}
/** 旧公式用例的专武快捷入口。运行时必须按 ActorBuild.weaponId 读取。 */
export function weaponRefinementValues(actorId: ActorId, rank: WeaponRank) {
  return WEAPONS[ACTORS[actorId].defaultWeaponId].refinements[rank - 1];
}
export function weaponDescription(weaponId: WeaponId, rank: WeaponRank) {
  const v = WEAPONS[weaponId].refinements[rank - 1];
  const p = (value: number) => Number((value * 100).toFixed(2));
  switch (weaponId) {
    case 'blazing-frost':
      return `攻击+${p(v.staticPct)}%；附加霜渐后冷凝加深+${p(v.selfAmplify)}%、解放无视防御${p(v.defIgnore)}%、前台霜渐承伤+${p(v.frostAmplify)}%，持续6秒。`;
    case 'captured-frames':
      return `攻击+${p(v.staticPct)}%；附加霜渐后自身冷凝+${p(v.selfDamageBonus)}%（12秒）、全队攻击+${p(v.teamAttackPct)}%（30秒）。同名效果不叠加。`;
    case 'rosy-dew':
      return `生命+${p(v.staticPct)}%；解放回复${v.concerto}协奏（20秒冷却）；附加霜渐与造成治疗分别获得6秒状态，同时持有时全队攻击+${p(v.teamAttackPct)}%。同名效果不叠加。`;
    case 'none':
      return '仅使用角色与声骸属性，便于对比武器收益。';
  }
}
export function weaponRefinementDescription(
  actorId: ActorId,
  rank: WeaponRank,
) {
  return weaponDescription(ACTORS[actorId].defaultWeaponId, rank);
}
