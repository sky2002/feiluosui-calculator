import { ACTIONS, ROTATIONS } from '@/src/data/rotations';
import { DEFAULT_BUILD } from '@/src/data/team';
import type { BuildConfig, RotationId, RotationPreset, ScheduledAction } from './types';

export const SAVE_SCHEMA_VERSION = 3 as const;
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
    return [{ id, actionKey: item.actionKey, startFrame: Math.max(0, Math.round(rawFrame)) }];
  });
  return actions.length ? actions : copy(fallback);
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
  // 旧存档的 target 只有等级/防御/抗性。补入4C与Weakness默认值，避免谐破计算得到 NaN。
  return {
    ...copy(DEFAULT_BUILD),
    ...incoming,
    target: { ...copy(DEFAULT_BUILD.target), ...(isRecord(value.target) ? copy(value.target) : {}) },
    timing: { ...copy(DEFAULT_BUILD.timing), ...(isRecord(value.timing) ? copy(value.timing) : {}) },
  } as BuildConfig;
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
  const build = sanitizeBuild(value.build);
  const selectedRotationId = ROTATIONS.some((item) => item.id === value.selectedRotationId)
    ? value.selectedRotationId as RotationId
    : ROTATIONS[0].id;
  const selectedPhase: RotationPhase = value.selectedPhase === 'startup' ? 'startup' : 'stable';

  // v2 曾把完整技能/效果数据写进 localStorage。数据升级后继续使用它会产生
  // 已删除动作和旧 Buff，因此保留配装，但把预设轴迁回当前默认版本。
  const rotations = value.schemaVersion === SAVE_SCHEMA_VERSION
    ? sanitizeCurrentRotations(value.rotations)
    : copy(ROTATIONS);

  return { schemaVersion: SAVE_SCHEMA_VERSION, build, rotations, selectedRotationId, selectedPhase };
}

export function sanitizeLiveRotations(rotations: RotationPreset[]) {
  return sanitizeCurrentRotations(rotations);
}
