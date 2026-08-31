import { ACTIONS } from '@/src/data/rotations';
import { ACTORS } from '@/src/data/team';
import type {
  ActionResourceAudit,
  ActorId,
  BuildConfig,
  ResourceChange,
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

export function actionSwapOutAfter(scheduled: ScheduledAction) {
  const action = ACTIONS[scheduled.actionKey];
  if (!action?.canSwapOut || scheduled.swapOutAfterFrames == null || !Number.isFinite(scheduled.swapOutAfterFrames)) {
    return null;
  }
  return Math.max(action.swapWindowStartFrame ?? 0, Math.round(scheduled.swapOutAfterFrames));
}

/** 动作事件是否能在该次切人配置下实际发生。 */
export function actionEventOccurs(scheduled: ScheduledAction, rawOffsetFrames: number) {
  const action = ACTIONS[scheduled.actionKey];
  const swapAfter = actionSwapOutAfter(scheduled);
  if (!action || action.swapBehavior !== 'cancel' || swapAfter == null) return true;
  const eventOffset = Math.max(0, rawOffsetFrames - (action.timeStopFrames ?? 0));
  return eventOffset <= swapAfter;
}

export interface SwapTransition {
  sourceActionId: string;
  nextActionId: string;
  requestedAt: number;
  nextStartFrame: number;
  baseReadyAt: number;
  continuationReadyAt: number;
  returnReadyAt: number | null;
  quickSwap: boolean;
  returning: boolean;
}

export interface PendingResourceEvent {
  frame: number;
  order: number;
  actorId: ActorId;
  change: ResourceChange;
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
 * 每个角色的连段在独立轨道上推进。切出的角色保留自己的派生时间，
 * 插入角色的指令不会向后挤原角色的下一段；切回时取“原角色可续招、
 * 插入动作已发出指令、同角色切回 CD”三者的最晚值。已经发出合轴切回指令时，
 * 19F 切人过渡与原角色续招等待重叠，不再额外串行相加。
 */
export function reflowScheduledActions(actions: ScheduledAction[], timing: BuildConfig['timing']) {
  const next = actions.map((item) => ({ ...item }));
  let previous: ScheduledAction | null = null;
  const actorReadyAt = new Map<ActorId, number>();
  const leftAt = new Map<ActorId, number>();
  const suspendedActors: ActorId[] = [];

  for (const [index, scheduled] of next.entries()) {
    const action = ACTIONS[scheduled.actionKey];
    if (!action) continue;
    const configuredSwap = actionSwapOutAfter(scheduled);
    if (configuredSwap == null) delete scheduled.swapOutAfterFrames;
    else scheduled.swapOutAfterFrames = configuredSwap;

    let startFrame = 0;
    if (previous) {
      const previousAction = ACTIONS[previous.actionKey];
      const isCycleTailOutro = index === next.length - 1 && action.category === 'outro';
      if (previousAction && isCycleTailOutro) {
        // 轴尾延奏就是切人指令本身：前一动作允许切人时，不再等待它的后台演出结束。
        // 若动作有强制切人窗口或用户主动延后了切人帧，则仍尊重该时间；禁切动作必须完整占轴。
        const tailSwitchAfter = previousAction.canSwapOut
          ? actionSwapOutAfter(previous) ?? previousAction.swapWindowStartFrame ?? 0
          : Math.max(1, previousAction.durationFrames - (previousAction.timeStopFrames ?? 0))
            + timing.safeCancelMarginFrames;
        startFrame = previous.startFrame + tailSwitchAfter;
      } else if (previousAction?.actorId === action.actorId) {
        startFrame = Math.max(
          previous.startFrame + actionTimelineAdvance(previous.actionKey) + timing.safeCancelMarginFrames,
          actorReadyAt.get(action.actorId) ?? 0,
        );
      } else if (previousAction) {
        const quickSwapAfter = actionSwapOutAfter(previous);
        const switchAfter = quickSwapAfter
          ?? actionTimelineAdvance(previous.actionKey) + timing.safeCancelMarginFrames;
        const switchRequestedAt = previous.startFrame + switchAfter;
        leftAt.set(previousAction.actorId, switchRequestedAt);
        const returnIndex = suspendedActors.lastIndexOf(action.actorId);
        const returning = returnIndex >= 0;
        if (returning) suspendedActors.splice(returnIndex, 1);
        const previousSuspendedIndex = suspendedActors.lastIndexOf(previousAction.actorId);
        if (previousSuspendedIndex >= 0) suspendedActors.splice(previousSuspendedIndex, 1);
        suspendedActors.push(previousAction.actorId);
        const returnReadyAt = leftAt.has(action.actorId)
          ? leftAt.get(action.actorId)! + timing.sameActorReturnCdFrames
          : 0;
        const transitionFrames = quickSwapAfter != null && returning ? 0 : timing.swapLockFrames;
        startFrame = Math.max(
          switchRequestedAt + transitionFrames,
          actorReadyAt.get(action.actorId) ?? 0,
          returnReadyAt,
        );
      }
    }
    scheduled.startFrame = Math.max(0, Math.round(startFrame));
    const logicalAdvance = actionTimelineAdvance(scheduled.actionKey);
    const ownReadyAfter = action.swapBehavior === 'cancel' && configuredSwap != null
      ? configuredSwap
      : logicalAdvance;
    actorReadyAt.set(action.actorId, scheduled.startFrame + ownReadyAfter + timing.safeCancelMarginFrames);
    previous = scheduled;
  }
  return next;
}

export function swapTransitionAt(
  actions: ScheduledAction[],
  sourceIndex: number,
  timing: BuildConfig['timing'],
): SwapTransition | null {
  const source = actions[sourceIndex];
  const next = actions[sourceIndex + 1];
  const sourceAction = source && ACTIONS[source.actionKey];
  const nextAction = next && ACTIONS[next.actionKey];
  if (!source || !next || !sourceAction || !nextAction || sourceAction.actorId === nextAction.actorId) return null;

  const quickSwapAfter = actionSwapOutAfter(source);
  const requestedAt = source.startFrame + (quickSwapAfter
    ?? actionTimelineAdvance(source.actionKey) + timing.safeCancelMarginFrames);
  const previousDeparture = actions.slice(0, sourceIndex).reverse().find((scheduled, index) => {
    const originalIndex = sourceIndex - 1 - index;
    const following = actions[originalIndex + 1];
    return ACTIONS[scheduled.actionKey]?.actorId === nextAction.actorId
      && ACTIONS[following?.actionKey]?.actorId !== nextAction.actorId;
  });
  const returnReadyAt = previousDeparture
    ? previousDeparture.startFrame + (actionSwapOutAfter(previousDeparture)
      ?? actionTimelineAdvance(previousDeparture.actionKey) + timing.safeCancelMarginFrames)
      + timing.sameActorReturnCdFrames
    : null;
  const returning = previousDeparture != null;
  const previousSameActor = actions.slice(0, sourceIndex + 1).reverse()
    .find((scheduled) => ACTIONS[scheduled.actionKey]?.actorId === nextAction.actorId);
  const continuationReadyAt = previousSameActor
    ? previousSameActor.startFrame + actionTimelineAdvance(previousSameActor.actionKey) + timing.safeCancelMarginFrames
    : 0;
  return {
    sourceActionId: source.id,
    nextActionId: next.id,
    requestedAt,
    nextStartFrame: next.startFrame,
    baseReadyAt: requestedAt + (quickSwapAfter != null && returning ? 0 : timing.swapLockFrames),
    continuationReadyAt,
    returnReadyAt,
    quickSwap: quickSwapAfter != null,
    returning,
  };
}

export function swapSavingFrames(actions: ScheduledAction[], actionId: string, timing: BuildConfig['timing']) {
  const index = actions.findIndex((item) => item.id === actionId);
  if (index < 0 || actionSwapOutAfter(actions[index]) == null) return 0;
  const baseline = actions.map((item) => ({ ...item }));
  delete baseline[index].swapOutAfterFrames;
  const baselineFlow = reflowScheduledActions(baseline, timing);
  return Math.max(0, (baselineFlow[index + 1]?.startFrame ?? 0) - (actions[index + 1]?.startFrame ?? 0));
}

export function rotationEndFrame(actions: ScheduledAction[]) {
  return Math.max(1, ...actions.map((scheduled) => {
    const action = ACTIONS[scheduled.actionKey];
    if (!action) return scheduled.startFrame;
    const swapAfter = actionSwapOutAfter(scheduled);
    if (action.swapBehavior === 'cancel' && swapAfter != null) {
      return scheduled.startFrame + Math.max(1, swapAfter);
    }
    const allHits = [...action.hits, ...(action.triggeredHits ?? [])]
      .filter((hit) => actionEventOccurs(scheduled, hit.offsetFrames));
    const lastHit = Math.max(0, ...allHits.map((hit) => hit.offsetFrames - (action.timeStopFrames ?? 0)));
    return scheduled.startFrame + Math.max(1, lastHit, actionTimelineAdvance(scheduled.actionKey));
  }));
}

/**
 * 循环边界取轴尾延奏的输入完成帧。延奏前可切动作的后摇与命中可以跨到下一轮，
 * 但不再占用本轮操作轴；非循环动作列表仍按完整动作/末次命中计算。
 */
export function rotationCycleBoundaryFrame(actions: ScheduledAction[]) {
  const last = actions.at(-1);
  const lastAction = last && ACTIONS[last.actionKey];
  if (last && lastAction?.category === 'outro') {
    return Math.max(1, last.startFrame + Math.max(1, actionTimelineAdvance(last.actionKey)));
  }
  return rotationEndFrame(actions);
}

/** 三名角色的实际耗能解放均为25秒CD时，短循环至少等待到1500F。 */
export function teamLiberationCooldownFloorFrames() {
  const cooldowns = actorIds.map((actorId) => Object.values(ACTIONS)
    .find((action) => action.actorId === actorId && action.category === 'liberation' && action.cooldownFrames != null)
    ?.cooldownFrames);
  return cooldowns.every((cooldown) => cooldown === 1500) ? 1500 : 0;
}

/** 编辑器没有独立循环锚点：轴长由当前动作派生；合法循环轴另受全队解放CD下限约束。 */
export function rotationCycleFrames(actions: ScheduledAction[]) {
  const boundary = Math.ceil(rotationCycleBoundaryFrame(actions));
  const firstAction = actions[0] && ACTIONS[actions[0].actionKey];
  const lastAction = actions.at(-1) && ACTIONS[actions.at(-1)!.actionKey];
  const isCycle = firstAction?.category === 'intro' && lastAction?.category === 'outro';
  return isCycle ? Math.max(boundary, teamLiberationCooldownFloorFrames()) : boundary;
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

export function setActionSwapOut(
  actions: ScheduledAction[],
  actionId: string,
  enabled: boolean,
  timing: BuildConfig['timing'],
  afterFrames = 0,
) {
  const next = actions.map((item) => ({ ...item }));
  const index = next.findIndex((item) => item.id === actionId);
  const scheduled = next[index];
  if (!scheduled) return next;
  if (!enabled) {
    delete scheduled.swapOutAfterFrames;
    return reflowScheduledActions(next, timing);
  }
  const action = ACTIONS[scheduled.actionKey];
  if (!action?.canSwapOut) return reflowScheduledActions(next, timing);
  scheduled.swapOutAfterFrames = Math.max(action.swapWindowStartFrame ?? 0, Math.round(afterFrames));
  return reflowScheduledActions(next, timing);
}

export function addSuisuiHiyukiQuickswapExample(
  actions: ScheduledAction[],
  timing: BuildConfig['timing'],
) {
  const sourceIndex = actions.findIndex((item) => item.actionKey === 'suisui_rain_a3');
  if (sourceIndex < 0) return { actions, selectedId: null as string | null, added: false };
  const source = actions[sourceIndex];
  const first = actions[sourceIndex + 1];
  const second = actions[sourceIndex + 2];
  if (first?.actionKey === 'hiyuki_normal_a2' && second?.actionKey === 'hiyuki_normal_a3') {
    const next = actions.map((item) => ({ ...item }));
    next[sourceIndex].swapOutAfterFrames = 0;
    next[sourceIndex + 2].swapOutAfterFrames = 0;
    return { actions: reflowScheduledActions(next, timing), selectedId: source.id, added: false };
  }
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const a2: ScheduledAction = {
    id: `hiyuki-normal-a2-quickswap-${suffix}`,
    actionKey: 'hiyuki_normal_a2',
    startFrame: 0,
  };
  const a3: ScheduledAction = {
    id: `hiyuki-normal-a3-quickswap-${suffix}`,
    actionKey: 'hiyuki_normal_a3',
    startFrame: 0,
    swapOutAfterFrames: 0,
  };
  const next = actions.map((item) => ({ ...item }));
  next[sourceIndex].swapOutAfterFrames = 0;
  next.splice(sourceIndex + 1, 0, a2, a3);
  return { actions: reflowScheduledActions(next, timing), selectedId: source.id, added: true };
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
  initialPendingResourceEvents: PendingResourceEvent[] = [],
) {
  const state = Object.fromEntries(actorIds.map((id) => [id, cloneResource(initialState?.[id] ?? emptyResources(id))])) as Record<ActorId, ResourceVector>;
  const startState = cloneResourceState(state);
  const audits: ActionResourceAudit[] = [];
  let introToken = initialIntroToken;
  let weaponConcertoReadyAt = Math.max(0, initialWeaponConcertoCooldownFrames);
  const unlocked = new Set<string>();
  const pending: PendingResourceEvent[] = initialPendingResourceEvents
    .map((event) => ({ ...event, change: { ...event.change } }));
  let eventOrder = Math.max(0, ...pending.map((event) => event.order + 1));

  const applyChange = (target: Record<ActorId, ResourceVector>, actorId: ActorId, change: ResourceChange) => {
    for (const key of ['resonanceEnergy', 'concerto', 'forte1', 'forte2', 'forte3', 'forte4'] as const) {
      const value = change[key];
      if (!value) continue;
      if (key === 'resonanceEnergy' && value > 0) {
        for (const receiver of actorIds) {
          const share = receiver === actorId ? 1 : 0.5;
          target[receiver].resonanceEnergy = clampResource(
            receiver,
            'resonanceEnergy',
            target[receiver].resonanceEnergy + value * share * energyRegen[receiver],
          );
        }
      } else {
        target[actorId][key] = clampResource(actorId, key, target[actorId][key] + value);
      }
    }
  };
  const flushThrough = (frame: number) => {
    pending.sort((a, b) => a.frame - b.frame || a.order - b.order);
    while (pending[0] && pending[0].frame <= frame) {
      const event = pending.shift()!;
      applyChange(state, event.actorId, event.change);
    }
  };

  const orderedActions = actions.map((scheduled, index) => ({ scheduled, index }))
    .sort((a, b) => a.scheduled.startFrame - b.scheduled.startFrame || a.index - b.index)
    .map(({ scheduled }) => scheduled);

  for (const [actionIndex, scheduled] of orderedActions.entries()) {
    const action = ACTIONS[scheduled.actionKey];
    if (!action) continue;
    flushThrough(scheduled.startFrame);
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
    const appliedChanges: ResourceChange[] = [];
    const projectedAfter = cloneResourceState(state);
    if (valid) {
      if (requirements.requiresOutro) introToken = false;
      if (action.key === 'suisui_liberation' && scheduled.startFrame >= weaponConcertoReadyAt) {
        changes.push({ frameOffset: 1, label: '栖霞饮露·回复8点协奏（20秒ICD）', concerto: 8 });
        weaponConcertoReadyAt = scheduled.startFrame + 1200;
      }
      appliedChanges.push(...changes.filter((item) => actionEventOccurs(scheduled, item.frameOffset)));
      for (const change of appliedChanges) {
        applyChange(projectedAfter, actorId, change);
        pending.push({
          frame: scheduled.startFrame + Math.max(0, change.frameOffset - (action.timeStopFrames ?? 0)),
          order: eventOrder++,
          actorId,
          change,
        });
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
      nextInputFrame: orderedActions[actionIndex + 1]?.startFrame
        ?? scheduled.startFrame + logicalAdvance,
      hitCount: action.hits.filter((hit) => actionEventOccurs(scheduled, hit.offsetFrames)).length,
      before,
      after: cloneResource(projectedAfter[actorId]),
      teamBefore,
      teamAfter: projectedAfter,
      changes: appliedChanges,
      valid,
      issues,
    });
  }

  flushThrough(cycleFrames);
  const pendingResourceEvents = pending
    .map((event) => ({ ...event, frame: Math.max(0, event.frame - cycleFrames), change: { ...event.change } }))
    .sort((a, b) => a.frame - b.frame || a.order - b.order);

  return {
    audits,
    startState,
    state,
    introToken,
    pendingResourceEvents,
    weaponConcertoCooldownFrames: Math.max(0, weaponConcertoReadyAt - cycleFrames),
    invalidActionIds: audits.filter((item) => !item.valid).map((item) => item.actionId),
  };
}
