import { ACTIONS, ROTATIONS } from '@/src/data/rotations';
import { DEFAULT_BUILD } from '@/src/data/team';
import type { ActorId, BuildConfig, HiyukiLiberationPoints, ResonanceChain, RotationId, RotationPreset, ScheduledAction, WeaponRank } from './types';

export const SAVE_SCHEMA_VERSION = 7 as const;
export type RotationPhase = 'startup' | 'stable';

export type SavedState = {
  schemaVersion: typeof SAVE_SCHEMA_VERSION;
  build: BuildConfig;
  rotations: RotationPreset[];
  selectedRotationId: RotationId;
  selectedPhase: RotationPhase;
};

const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function sanitizeActions(value: unknown, fallback: ScheduledAction[]) {
  if (!Array.isArray(value)) return copy(fallback);
  const seen = new Set<string>();
  const actions = value.flatMap((item, index): ScheduledAction[] => {
    if (!isRecord(item) || typeof item.actionKey !== 'string' || !ACTIONS[item.actionKey]) return [];
    const rawId = typeof item.id === 'string' && item.id ? item.id : `${item.actionKey}-migrated-${index}`;
    const id = seen.has(rawId) ? `${rawId}-${index}` : rawId;
    seen.add(id);
    const rawFrame = typeof item.startFrame === 'number' && Number.isFinite(item.startFrame) ? item.startFrame : 0;
    const action = ACTIONS[item.actionKey];
    const rawSwapOut = action.canSwapOut
      && typeof item.swapOutAfterFrames === 'number'
      && Number.isFinite(item.swapOutAfterFrames)
      ? Math.max(action.swapWindowStartFrame ?? 0, Math.round(item.swapOutAfterFrames))
      : undefined;
    return [{
      id,
      actionKey: item.actionKey,
      startFrame: Math.max(0, Math.round(rawFrame)),
      ...(rawSwapOut != null ? { swapOutAfterFrames: rawSwapOut } : {}),
    }];
  });
  if (!actions.length) return copy(fallback);
  return actions;
}

function sanitizeCycleFrames(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : fallback;
}

function sanitizeCurrentRotations(value: unknown) {
  const incoming = Array.isArray(value) ? value : [];
  return ROTATIONS.map((fallback) => {
    const raw = incoming.find((item) => isRecord(item) && item.id === fallback.id);
    if (!isRecord(raw)) return copy(fallback);
    return {
      ...copy(fallback),
      actions: sanitizeActions(raw.actions, fallback.actions),
      startupActions: sanitizeActions(raw.startupActions, fallback.startupActions),
      cycleFrames: sanitizeCycleFrames(raw.cycleFrames, fallback.cycleFrames),
      startupCycleFrames: sanitizeCycleFrames(raw.startupCycleFrames, fallback.startupCycleFrames),
      // 效果规则和技能定义属于当前数据版本，不从旧浏览器存档回灌。
      effectRules: copy(fallback.effectRules),
    };
  });
}

function sanitizeBuild(value: unknown) {
  if (!isRecord(value) || value.schemaVersion !== 1 || !isRecord(value.actors)) return copy(DEFAULT_BUILD);
  if (!value.actors.hiyuki || !value.actors.lucilla || !value.actors.suisui) return copy(DEFAULT_BUILD);
  const incoming = copy(value) as unknown as BuildConfig;
  const clampInteger = (candidate: unknown, minimum: number, maximum: number, fallback: number) =>
    typeof candidate === 'number' && Number.isFinite(candidate)
      ? Math.max(minimum, Math.min(maximum, Math.round(candidate)))
      : fallback;
  const actors = Object.fromEntries((['hiyuki', 'lucilla', 'suisui'] as ActorId[]).map((actorId) => {
    const rawActor = isRecord(value.actors) && isRecord(value.actors[actorId]) ? value.actors[actorId] : {};
    return [actorId, {
      ...copy(DEFAULT_BUILD.actors[actorId]),
      ...copy(incoming.actors[actorId]),
      chain: clampInteger(rawActor.chain, 0, 6, 0) as ResonanceChain,
      weaponRank: clampInteger(rawActor.weaponRank, 1, 5, 1) as WeaponRank,
      ...(actorId === 'hiyuki' ? {
        hiyukiLiberationPoints: clampInteger(rawActor.hiyukiLiberationPoints, 0, 3, 1) as HiyukiLiberationPoints,
      } : {}),
    }];
  })) as BuildConfig['actors'];
  // 旧存档的 target 只有等级/防御/抗性。补入4C与Weakness默认值，避免谐破计算得到 NaN。
  return {
    ...copy(DEFAULT_BUILD),
    ...incoming,
    actors,
    target: { ...copy(DEFAULT_BUILD.target), ...(isRecord(value.target) ? copy(value.target) : {}) },
    timing: { ...copy(DEFAULT_BUILD.timing), ...(isRecord(value.timing) ? copy(value.timing) : {}) },
  } as BuildConfig;
}

function legacyCommunityBuild(attackOnEveryPiece: boolean) {
  const legacy = copy(DEFAULT_BUILD);
  for (const actorId of ['hiyuki', 'lucilla'] as const) {
    const damageId = actorId === 'hiyuki' ? 'resonance_liberation_damage_bonus' : 'normal_attack_damage_bonus';
    for (const [index, echo] of legacy.actors[actorId].echoes.entries()) {
      echo.substats = [
        { id: 'critical_rate', value: 8.1 },
        { id: 'critical_damage', value: 16.2 },
        ...(attackOnEveryPiece || index < 2 ? [{ id: 'attack_bonus' as const, value: 9.4 }] : []),
        ...(index >= 2 && index < 4 ? [{ id: damageId as 'resonance_liberation_damage_bonus' | 'normal_attack_damage_bonus', value: 9.4 }] : []),
        ...(index < 3 ? [{ id: 'resonance_efficiency' as const, value: 10 }] : []),
      ];
    }
  }
  return legacy;
}

function migrateExactLegacyDefaultBuild(value: unknown) {
  const build = sanitizeBuild(value);
  // 只迁移旧版两套内置社区配装；用户改过任意字段的配装继续原样保留。
  const serialized = JSON.stringify(build);
  return [legacyCommunityBuild(false), legacyCommunityBuild(true)].some((legacy) => serialized === JSON.stringify(legacy))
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
    rotations: sanitizeCurrentRotations(rotations),
    selectedRotationId: ROTATIONS.some((item) => item.id === selectedRotationId) ? selectedRotationId : ROTATIONS[0].id,
    selectedPhase,
  };
}

export function normalizeSavedState(value: unknown): SavedState | null {
  if (!isRecord(value)) return null;
  const build = migrateExactLegacyDefaultBuild(value.build);
  const selectedRotationId = ROTATIONS.some((item) => item.id === value.selectedRotationId)
    ? value.selectedRotationId as RotationId
    : ROTATIONS[0].id;
  const selectedPhase: RotationPhase = value.selectedPhase === 'startup' ? 'startup' : 'stable';

  // 旧版本可能保留串行相加 19F 的错误合轴起始帧。数据升级后保留配装，
  // 但把预设轴迁回当前默认版本；当前v7仍允许用户继续编辑并保存自定义轴。
  const rotations = value.schemaVersion === SAVE_SCHEMA_VERSION
    ? sanitizeCurrentRotations(value.rotations)
    : copy(ROTATIONS);

  return { schemaVersion: SAVE_SCHEMA_VERSION, build, rotations, selectedRotationId, selectedPhase };
}

export function sanitizeLiveRotations(rotations: RotationPreset[]) {
  return sanitizeCurrentRotations(rotations);
}
