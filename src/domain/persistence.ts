import { compatibleWeapons, type WeaponId } from '../data/weapons';
import { ACTIONS, ROTATIONS } from '@/src/data/rotations';
import {
  ACTOR_IDS,
  DEFAULT_BUILD,
  MAIN_STAT_OPTIONS,
  SUBSTAT_OPTIONS,
} from '@/src/data/team';
import type {
  BuildConfig,
  HiyukiLiberationPoints,
  ResonanceChain,
  RotationId,
  RotationPreset,
  ScheduledAction,
  WeaponRank,
  ActorBuild,
  SubstatId,
  MainStatId,
  TeamSlots,
  ActorId,
} from './types';

export const SAVE_SCHEMA_VERSION = 8 as const;
export type RotationPhase = 'startup' | 'stable';

export type SavedState = {
  schemaVersion: typeof SAVE_SCHEMA_VERSION;
  build: BuildConfig;
  rotations: RotationPreset[];
  selectedRotationId: RotationId;
  selectedPhase: RotationPhase;
};

const copy = structuredClone;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sanitizeActions(value: unknown, fallback: ScheduledAction[]) {
  if (!Array.isArray(value)) return copy(fallback);
  const seen = new Set<string>();
  const actions = value.flatMap((item, index): ScheduledAction[] => {
    if (
      !isRecord(item) ||
      typeof item.actionKey !== 'string' ||
      !Object.hasOwn(ACTIONS, item.actionKey)
    )
      return [];
    const rawId =
      typeof item.id === 'string' && item.id
        ? item.id
        : `${item.actionKey}-migrated-${index}`;
    let id = rawId;
    let suffix = index;
    while (seen.has(id)) id = `${rawId}-${suffix++}`;
    seen.add(id);
    const rawFrame =
      typeof item.startFrame === 'number' && Number.isFinite(item.startFrame)
        ? item.startFrame
        : 0;
    const action = ACTIONS[item.actionKey];
    const rawSwapOut =
      action.canSwapOut &&
      typeof item.swapOutAfterFrames === 'number' &&
      Number.isFinite(item.swapOutAfterFrames)
        ? Math.max(
            action.swapWindowStartFrame ?? 0,
            Math.round(item.swapOutAfterFrames),
          )
        : undefined;
    return [
      {
        id,
        actionKey: item.actionKey,
        startFrame: Math.max(0, Math.round(rawFrame)),
        ...(rawSwapOut != null ? { swapOutAfterFrames: rawSwapOut } : {}),
      },
    ];
  });
  if (!actions.length && value.length) return copy(fallback);
  return actions;
}

function sanitizeCycleFrames(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : fallback;
}

function sanitizeCurrentRotations(value: unknown) {
  const incoming = Array.isArray(value) ? value : [];
  return ROTATIONS.map((fallback) => {
    const raw = incoming.find(
      (item) => isRecord(item) && item.id === fallback.id,
    );
    if (!isRecord(raw)) return copy(fallback);
    return {
      ...copy(fallback),
      actions: sanitizeActions(raw.actions, fallback.actions),
      startupActions: sanitizeActions(
        raw.startupActions,
        fallback.startupActions,
      ),
      cycleFrames: sanitizeCycleFrames(raw.cycleFrames, fallback.cycleFrames),
      startupCycleFrames: sanitizeCycleFrames(
        raw.startupCycleFrames,
        fallback.startupCycleFrames,
      ),
      // 效果规则和技能定义属于当前数据版本，不从旧浏览器存档回灌。
      effectRules: copy(fallback.effectRules),
    };
  });
}

const integer = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value)))
    : fallback;

// JSON 和浏览器存储是唯一不可信边界；只挑选已知字段，内部状态不再反复清洗。
function sanitizeBuild(value: unknown): BuildConfig {
  if (!isRecord(value) || value.schemaVersion !== 1 || !isRecord(value.actors))
    return copy(DEFAULT_BUILD);
  const rawActors = value.actors;
  const actors = Object.fromEntries(
    ACTOR_IDS.map((actorId) => {
      const defaults = DEFAULT_BUILD.actors[actorId];
      const raw = isRecord(rawActors[actorId]) ? rawActors[actorId] : {};
      const weaponId = compatibleWeapons(actorId).includes(
        raw.weaponId as WeaponId,
      )
        ? (raw.weaponId as WeaponId)
        : defaults.weaponId;
      const actor: ActorBuild = {
        ...copy(defaults),
        weaponId,
        chain: integer(raw.chain, 0, 6, 0) as ResonanceChain,
        weaponRank: integer(raw.weaponRank, 1, 5, 1) as WeaponRank,
        ...(actorId === 'hiyuki'
          ? {
              hiyukiLiberationPoints: integer(
                raw.hiyukiLiberationPoints,
                0,
                3,
                1,
              ) as HiyukiLiberationPoints,
            }
          : {}),
        echoes: defaults.echoes.map((echo, index) => {
          const incoming = Array.isArray(raw.echoes) ? raw.echoes[index] : null;
          if (!isRecord(incoming)) return copy(echo);
          const used = new Set<SubstatId>();
          return {
            id: echo.id,
            cost: echo.cost,
            mainStat: MAIN_STAT_OPTIONS[echo.cost].includes(
              incoming.mainStat as MainStatId,
            )
              ? (incoming.mainStat as MainStatId)
              : echo.mainStat,
            substats: Array.isArray(incoming.substats)
              ? incoming.substats
                  .flatMap((roll) => {
                    if (
                      !isRecord(roll) ||
                      !Object.hasOwn(SUBSTAT_OPTIONS, String(roll.id))
                    )
                      return [];
                    const id = roll.id as SubstatId;
                    if (
                      used.has(id) ||
                      !SUBSTAT_OPTIONS[id].values.includes(roll.value as number)
                    )
                      return [];
                    used.add(id);
                    return [{ id, value: roll.value as number }];
                  })
                  .slice(0, 5)
              : copy(echo.substats),
          };
        }),
      };
      return [actorId, actor];
    }),
  ) as BuildConfig['actors'];
  const target = isRecord(value.target) ? value.target : {};
  const timing = isRecord(value.timing) ? value.timing : {};
  const rawTeam = Array.isArray(value.team) ? value.team : DEFAULT_BUILD.team;
  const team = [
    ...new Set(
      rawTeam.filter((id): id is ActorId => ACTOR_IDS.includes(id as ActorId)),
    ),
  ];
  for (const id of DEFAULT_BUILD.team)
    if (team.length < 3 && !team.includes(id)) team.push(id);
  return {
    ...copy(DEFAULT_BUILD),
    actors,
    team: team.slice(0, 3) as TeamSlots,
    target: {
      ...DEFAULT_BUILD.target,
      cost: [1, 3, 4].includes(target.cost as number)
        ? (target.cost as 1 | 3 | 4)
        : 4,
      weaknessValue: integer(target.weaknessValue, 1, 1000000, 10000),
    },
    timing: {
      fps: 60,
      swapLockFrames: integer(timing.swapLockFrames, 0, 600, 19),
      sameActorReturnCdFrames: integer(
        timing.sameActorReturnCdFrames,
        0,
        600,
        60,
      ),
      safeCancelMarginFrames: integer(timing.safeCancelMarginFrames, 0, 600, 0),
    },
  };
}

function legacyCommunityBuild(attackOnEveryPiece: boolean) {
  const legacy = copy(DEFAULT_BUILD);
  for (const actorId of ['hiyuki', 'lucilla'] as const) {
    const damageId =
      actorId === 'hiyuki'
        ? 'resonance_liberation_damage_bonus'
        : 'normal_attack_damage_bonus';
    for (const [index, echo] of legacy.actors[actorId].echoes.entries()) {
      echo.substats = [
        { id: 'critical_rate', value: 8.1 },
        { id: 'critical_damage', value: 16.2 },
        ...(attackOnEveryPiece || index < 2
          ? [{ id: 'attack_bonus' as const, value: 9.4 }]
          : []),
        ...(index >= 2 && index < 4
          ? [
              {
                id: damageId as
                  | 'resonance_liberation_damage_bonus'
                  | 'normal_attack_damage_bonus',
                value: 9.4,
              },
            ]
          : []),
        ...(index < 3
          ? [{ id: 'resonance_efficiency' as const, value: 10 }]
          : []),
      ];
    }
  }
  return legacy;
}

function migrateExactLegacyDefaultBuild(value: unknown) {
  const build = sanitizeBuild(value);
  // 只迁移旧版两套内置社区配装；用户改过任意字段的配装继续原样保留。
  const serialized = JSON.stringify(build);
  return [legacyCommunityBuild(false), legacyCommunityBuild(true)].some(
    (legacy) => serialized === JSON.stringify(legacy),
  )
    ? copy(DEFAULT_BUILD)
    : build;
}

export function makeSavedState(
  build: BuildConfig,
  rotations: RotationPreset[],
  selectedRotationId: RotationId,
  selectedPhase: RotationPhase,
): SavedState {
  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    build,
    rotations,
    selectedRotationId,
    selectedPhase,
  };
}

export function normalizeSavedState(value: unknown): SavedState | null {
  if (
    !isRecord(value) ||
    !isRecord(value.build) ||
    !isRecord(value.build.actors)
  )
    return null;
  const build = migrateExactLegacyDefaultBuild(value.build);
  const selectedRotationId = ROTATIONS.some(
    (item) => item.id === value.selectedRotationId,
  )
    ? (value.selectedRotationId as RotationId)
    : ROTATIONS[0].id;
  const selectedPhase: RotationPhase =
    value.selectedPhase === 'startup' ? 'startup' : 'stable';

  // 旧版本可能保留串行相加 19F 的错误合轴起始帧。数据升级后保留配装，
  // 但把预设轴迁回当前默认版本；v7与v8继续保留用户编辑过的轴；v8增加角色槽位与独立武器选择。
  const rotations =
    value.schemaVersion === SAVE_SCHEMA_VERSION || value.schemaVersion === 7
      ? sanitizeCurrentRotations(value.rotations)
      : copy(ROTATIONS);

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    build,
    rotations,
    selectedRotationId,
    selectedPhase,
  };
}

export function sanitizeLiveRotations(rotations: RotationPreset[]) {
  return sanitizeCurrentRotations(rotations);
}
