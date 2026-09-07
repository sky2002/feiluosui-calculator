import { ACTORS } from '../data/characters';
import { compatibleWeapons } from '../data/weapons';
import type {
  ActorBuild,
  ActorId,
  BuildConfig,
  TeamSlots,
  WeaponId,
} from './types';

export function updateActorBuild(
  build: BuildConfig,
  actorId: ActorId,
  patch: Partial<ActorBuild>,
): BuildConfig {
  return {
    ...build,
    actors: {
      ...build.actors,
      [actorId]: { ...build.actors[actorId], ...patch },
    },
  };
}

/** 角色已在队中时交换位置；配装按角色 ID 保存，不会被槽位覆盖。 */
export function replaceTeamActor(
  build: BuildConfig,
  slot: number,
  actorId: ActorId,
): BuildConfig {
  const team: TeamSlots = [...build.team];
  const previousSlot = team.indexOf(actorId);
  if (previousSlot !== -1) team[previousSlot] = team[slot];
  team[slot] = actorId;
  return { ...build, team };
}

export function equipWeapon(
  build: BuildConfig,
  actorId: ActorId,
  weaponId: WeaponId,
): BuildConfig {
  if (!compatibleWeapons(actorId).includes(weaponId))
    throw new Error(`${ACTORS[actorId].name}无法使用此类型的武器`);
  return updateActorBuild(build, actorId, { weaponId });
}
