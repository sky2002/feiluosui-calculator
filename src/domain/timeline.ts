import { ACTIONS } from '@/src/data/rotations';
import { ACTORS } from '@/src/data/team';
import type {
  ActionResourceAudit,
  ActorId,
  BuildConfig,
  ResourceVector,
  ScheduledAction,
} from './types';

const actorIds = Object.keys(ACTORS) as ActorId[];

export function emptyResources(actorId: ActorId): ResourceVector {
  const cap = ACTORS[actorId].resources;
  return {
    resonanceEnergy: cap.resonanceEnergy,
    concerto: actorId === 'suisui' ? 10 : 0,
    forte1: 0,
    forte2: 0,
    forte3: 0,
    forte4: 0,
  };
}

export function actionTimelineAdvance(actionKey: string) {
  const action = ACTIONS[actionKey];
  if (!action) return 0;
  if (action.timelineCostFrames != null) return Math.max(0, action.timelineCostFrames);
  return Math.max(1, action.deriveFrame - (action.timeStopFrames ?? 0));
}

function cloneResource(value: ResourceVector): ResourceVector {
  return { ...value };
}

function cloneResourceState(value: Record<ActorId, ResourceVector>) {
  return Object.fromEntries(actorIds.map((id) => [id, cloneResource(value[id])])) as Record<ActorId, ResourceVector>;
}

function clampResource(actorId: ActorId, key: keyof ResourceVector, value: number) {
  const cap = ACTORS[actorId].resources[key];
  return Math.max(0, Math.min(cap, value));
}

/**
 * 自动轴按“可派生帧 - 玩家时停”推进墙钟；显示宽度由 visualMinFrames 单独处理。
 * 同角色离场再切回还会服从高级设置里的切回 CD。
 */
export function reflowScheduledActions(actions: ScheduledAction[], timing: BuildConfig['timing']) {
  const next = actions.map((item) => ({ ...item }));
  let cursor = 0;
  let previousActor: ActorId | null = null;
  const leftAt = new Map<ActorId, number>();

  for (const scheduled of next) {
    const action = ACTIONS[scheduled.actionKey];
    if (!action) continue;
    if (previousActor && previousActor !== action.actorId) {
      cursor += timing.swapLockFrames;
      leftAt.set(previousActor, cursor);
      const lastLeft = leftAt.get(action.actorId);
      if (lastLeft != null) cursor = Math.max(cursor, lastLeft + timing.sameActorReturnCdFrames);
    }
    scheduled.startFrame = Math.max(0, Math.round(cursor));
    const logicalAdvance = actionTimelineAdvance(scheduled.actionKey);
    cursor = scheduled.startFrame + logicalAdvance + timing.safeCancelMarginFrames;
    previousActor = action.actorId;
  }
  return next;
}

export function rotationEndFrame(actions: ScheduledAction[]) {
  return Math.max(1, ...actions.map((scheduled) => {
    const action = ACTIONS[scheduled.actionKey];
    if (!action) return scheduled.startFrame;
    const allHits = [...action.hits, ...(action.triggeredHits ?? [])];
    const lastHit = Math.max(0, ...allHits.map((hit) => hit.offsetFrames - (action.timeStopFrames ?? 0)));
    return scheduled.startFrame + Math.max(1, lastHit, actionTimelineAdvance(scheduled.actionKey));
  }));
}

/** 编辑器没有独立循环锚点：轴长取当前动作实际最后输入/命中，不额外补空白尾帧。 */
export function rotationCycleFrames(actions: ScheduledAction[]) {
  return Math.ceil(rotationEndFrame(actions));
}

export function insertAndReflow(
  actions: ScheduledAction[],
  actionKey: string,
  index: number,
  timing: BuildConfig['timing'],
) {
  const id = `${actionKey}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const next = [...actions];
  next.splice(Math.max(0, Math.min(index, next.length)), 0, { id, actionKey, startFrame: 0 });
  return { id, actions: reflowScheduledActions(next, timing) };
}

export function moveAndReflow(
  actions: ScheduledAction[],
  actionId: string,
  index: number,
  timing: BuildConfig['timing'],
) {
  const from = actions.findIndex((item) => item.id === actionId);
  if (from < 0) return actions;
  const next = [...actions];
  const [item] = next.splice(from, 1);
  const adjusted = from < index ? index - 1 : index;
  next.splice(Math.max(0, Math.min(adjusted, next.length)), 0, item);
  return reflowScheduledActions(next, timing);
}

function requirementName(key: keyof ResourceVector, actorId: ActorId) {
  if (key === 'resonanceEnergy') return '共鸣能量';
  if (key === 'concerto') return '协奏能量';
  const index = Number(key.slice(-1)) - 1;
  return ACTORS[actorId].resources.forteNames[index] ?? key;
}

export function auditActionResources(
  actions: ScheduledAction[],
  energyRegen: Record<ActorId, number> = { hiyuki: 1, lucilla: 1, suisui: 1 },
  initialState?: Record<ActorId, ResourceVector>,
  initialIntroToken = false,
  initialWeaponConcertoCooldownFrames = 0,
  cycleFrames = rotationEndFrame(actions),
) {
  const state = Object.fromEntries(actorIds.map((id) => [id, cloneResource(initialState?.[id] ?? emptyResources(id))])) as Record<ActorId, ResourceVector>;
  const startState = cloneResourceState(state);
  const audits: ActionResourceAudit[] = [];
  let introToken = initialIntroToken;
  let weaponConcertoReadyAt = Math.max(0, initialWeaponConcertoCooldownFrames);
  const unlocked = new Set<string>();

  for (const scheduled of actions) {
    const action = ACTIONS[scheduled.actionKey];
    if (!action) continue;
    const actorId = action.actorId;
    const teamBefore = cloneResourceState(state);
    const before = cloneResource(state[actorId]);
    const issues: string[] = [];
    const requirements = action.requirements ?? {};

    for (const key of ['resonanceEnergy', 'concerto', 'forte1', 'forte2', 'forte3', 'forte4'] as const) {
      const required = requirements[key];
      if (required != null && before[key] + 1e-6 < required) {
        issues.push(`${requirementName(key, actorId)}不足：${before[key].toFixed(1)} / ${required}`);
      }
    }
    if (requirements.requiresOutro && !introToken) issues.push('上一名角色未以满协奏触发延奏，不能触发变奏');
    if (requirements.requiresPreviousAction && !unlocked.has(requirements.requiresPreviousAction)) {
      issues.push(`缺少前置动作：${ACTIONS[requirements.requiresPreviousAction]?.label ?? requirements.requiresPreviousAction}`);
    }

    const valid = issues.length === 0;
    const changes = [...(action.resourceChanges ?? [])];
    if (valid) {
      if (requirements.requiresOutro) introToken = false;
      if (action.key === 'suisui_liberation' && scheduled.startFrame >= weaponConcertoReadyAt) {
        changes.push({ frameOffset: 1, label: '栖霞饮露·回复8点协奏（20秒ICD）', concerto: 8 });
        weaponConcertoReadyAt = scheduled.startFrame + 1200;
      }
      for (const change of changes) {
        for (const key of ['resonanceEnergy', 'concerto', 'forte1', 'forte2', 'forte3', 'forte4'] as const) {
          const value = change[key];
          if (!value) continue;
          if (key === 'resonanceEnergy' && value > 0) {
            for (const receiver of actorIds) {
              const share = receiver === actorId ? 1 : 0.5;
              state[receiver].resonanceEnergy = clampResource(receiver, 'resonanceEnergy', state[receiver].resonanceEnergy + value * share * energyRegen[receiver]);
            }
          } else {
            state[actorId][key] = clampResource(actorId, key, state[actorId][key] + value);
          }
        }
      }
      if (action.category === 'outro') introToken = true;
      unlocked.add(action.key);
    }

    const logicalAdvance = actionTimelineAdvance(scheduled.actionKey);
    audits.push({
      actionId: scheduled.id,
      actionKey: scheduled.actionKey,
      actorId,
      actorName: ACTORS[actorId].name,
      actionName: action.label,
      startFrame: scheduled.startFrame,
      nextInputFrame: scheduled.startFrame + logicalAdvance,
      hitCount: action.hits.length,
      before,
      after: cloneResource(state[actorId]),
      teamBefore,
      teamAfter: cloneResourceState(state),
      changes,
      valid,
      issues,
    });
  }

  return {
    audits,
    startState,
    state,
    introToken,
    weaponConcertoCooldownFrames: Math.max(0, weaponConcertoReadyAt - cycleFrames),
    invalidActionIds: audits.filter((item) => !item.valid).map((item) => item.actionId),
  };
}
