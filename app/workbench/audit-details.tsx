import { ChevronRight, ChevronDown, GripHorizontal } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ACTORS, ACTOR_IDS } from '@/src/data/team';
import { ACTIONS } from '@/src/data/rotations';
import {
  actionSwapOutAfter,
  actionTimelineAdvance,
} from '@/src/domain/timeline';
import type {
  ActionResourceAudit,
  ActorId,
  DamageAuditGroup,
  DamageSegmentAudit,
  HitAudit,
  ResourceVector,
  ScheduledAction,
} from '@/src/domain/types';
import { number, pct } from './format';
const ACTOR_ORDER = ACTOR_IDS;
export function VerticalTimeline({
  actions,
  actionAudits,
  invalidActionIds,
  selectedActionId,
  onSelect,
  onDropAt,
}: {
  actions: ScheduledAction[];
  actionAudits: ActionResourceAudit[];
  invalidActionIds: string[];
  selectedActionId: string | null;
  onSelect: (id: string) => void;
  onDropAt: (event: React.DragEvent, index: number) => void;
}) {
  const auditById = new Map(actionAudits.map((item) => [item.actionId, item]));
  const time = (frames: number) => `${frames}F / ${(frames / 60).toFixed(2)}s`;
  return (
    <div className="max-h-[680px] overflow-auto rounded-xl border border-white/8 bg-black/15 p-2">
      {actions.map((scheduled, index) => {
        const action = ACTIONS[scheduled.actionKey];
        const actor = ACTORS[action.actorId];
        const audit = auditById.get(scheduled.id);
        const stop = action.timeStopFrames ?? 0;
        const configuredSwapOut = actionSwapOutAfter(scheduled);
        const endFrame =
          action.swapBehavior === 'cancel' && configuredSwapOut != null
            ? scheduled.startFrame + Math.max(1, configuredSwapOut)
            : scheduled.startFrame + Math.max(1, action.durationFrames - stop);
        const timelineAdvance = actionTimelineAdvance(action.key);
        const nextFrame =
          audit?.nextInputFrame ?? scheduled.startFrame + timelineAdvance;
        const durationText =
          action.timelineCostFrames === 0
            ? `0F占轴 / ${action.durationFrames}F召唤物`
            : stop
              ? `${action.durationFrames}F动画 / ${timelineAdvance}F占轴`
              : time(timelineAdvance);
        const invalid = invalidActionIds.includes(scheduled.id);
        const nextAction = actions[index + 1]
          ? ACTIONS[actions[index + 1].actionKey]
          : null;
        const isTailOutroSwitch =
          index === actions.length - 2 &&
          nextAction?.category === 'outro' &&
          action.canSwapOut;
        const swapOutAfter =
          configuredSwapOut ??
          (isTailOutroSwitch ? (action.swapWindowStartFrame ?? 0) : null);
        const activeSwap =
          swapOutAfter != null &&
          Boolean(
            nextAction &&
            (nextAction.actorId !== action.actorId || isTailOutroSwitch),
          );
        return (
          <div
            key={scheduled.id}
            className="group/step relative pl-8"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => onDropAt(event, index)}
          >
            <div
              className={`absolute bottom-0 left-[15px] top-0 w-px ${activeSwap ? 'bg-violet-300/35' : 'bg-white/10'}`}
            />
            <div
              className="absolute left-[10px] top-7 size-[11px] rounded-full border-2 border-[#162838] shadow-[0_0_12px_currentColor]"
              style={{ color: actor.color, backgroundColor: actor.color }}
            />
            <div className="pointer-events-none absolute inset-x-1 top-0 z-10 h-px bg-cyan-200/0 transition-colors group-hover/step:bg-cyan-200/35" />
            <button
              draggable
              onDragStart={(event) =>
                event.dataTransfer.setData('text/action-id', scheduled.id)
              }
              onClick={() => onSelect(scheduled.id)}
              className={`mb-2 grid w-full gap-3 rounded-lg border p-3 text-left transition-colors 2xl:grid-cols-[minmax(200px,1fr)_minmax(340px,1.2fr)] ${invalid ? 'border-red-300/45 bg-red-500/[0.06]' : selectedActionId === scheduled.id ? 'border-cyan-200/35 bg-cyan-200/[0.055] ring-1 ring-cyan-300/15' : activeSwap ? 'border-violet-300/25 bg-violet-300/[0.035] hover:border-violet-200/40' : 'border-white/7 bg-white/[0.018] hover:border-white/15 hover:bg-white/[0.03]'}`}
            >
              <div className="flex min-w-0 items-start gap-3">
                <GripHorizontal className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span className="grid size-6 shrink-0 place-items-center rounded-md bg-white/5 font-mono text-xs text-muted-foreground">
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="text-xs font-semibold"
                      style={{ color: actor.color }}
                    >
                      {actor.name}
                    </span>
                    <span className="font-medium">{action.label}</span>
                    <Badge
                      variant="outline"
                      className={
                        action.canSwapOut
                          ? 'border-emerald-300/25 text-xs text-emerald-200'
                          : 'border-amber-300/25 text-xs text-amber-200'
                      }
                    >
                      {action.canSwapOut
                        ? action.swapBehavior === 'cancel'
                          ? '允许切人·动作中断'
                          : '允许切人'
                        : '全程锁定'}
                    </Badge>
                    {activeSwap ? (
                      <Badge
                        variant="outline"
                        className="border-violet-300/30 text-xs text-violet-100"
                      >
                        合轴切人 +{swapOutAfter}F
                      </Badge>
                    ) : null}
                    {action.timeStopFrames ? (
                      <Badge
                        variant="outline"
                        className="border-cyan-200/20 text-xs text-cyan-100"
                      >
                        停表 {action.timeStopFrames}F
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {action.input ?? action.category ?? '动作'} ·{' '}
                    {action.hits.length} hit
                    {invalid ? ` · ${audit?.issues.join('；')}` : ''}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <TimelineTime
                  label="起始时间"
                  value={time(scheduled.startFrame)}
                />
                <TimelineTime label="下次输入" value={time(nextFrame)} />
                <TimelineTime
                  label={
                    action.timelineCostFrames === 0
                      ? '召唤物结束'
                      : activeSwap
                        ? action.swapBehavior === 'cancel'
                          ? '切人中断'
                          : '后台完成'
                        : '动作结束'
                  }
                  value={time(endFrame)}
                />
                <TimelineTime label="自身可派生" value={durationText} />
              </div>
            </button>
          </div>
        );
      })}
      <div
        className="ml-8 rounded-lg border border-dashed border-white/10 px-3 py-3 text-center text-xs text-muted-foreground hover:border-cyan-200/25 hover:text-cyan-100"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => onDropAt(event, actions.length)}
      >
        拖到这里放在轴尾
      </div>
    </div>
  );
}

function TimelineTime({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-white/6 bg-black/10 px-2 py-1.5">
      <p className="text-muted-foreground">{label}</p>
      <p className="mt-0.5 whitespace-nowrap font-mono text-xs text-white/90">
        {value}
      </p>
    </div>
  );
}

function formatResources(actorId: ActorId, value: ResourceVector) {
  const names = ACTORS[actorId].resources.forteNames;
  const forte = names
    .map((name, index) =>
      name === '—'
        ? null
        : `${name}${value[`forte${index + 1}` as keyof ResourceVector].toFixed(0)}`,
    )
    .filter(Boolean);
  return [
    `能${value.resonanceEnergy.toFixed(1)}`,
    `协${value.concerto.toFixed(1)}`,
    ...forte,
  ].join(' · ');
}

export function ResourceAuditTable({
  audits,
  resourceStart,
  resourceEnd,
  onSelect,
}: {
  audits: ActionResourceAudit[];
  resourceStart: Record<ActorId, ResourceVector>;
  resourceEnd: Record<ActorId, ResourceVector>;
  onSelect: (id: string) => void;
}) {
  const teamEnergyDelta = (item: ActionResourceAudit) =>
    ACTOR_ORDER.map((actorId) => {
      const delta =
        item.teamAfter[actorId].resonanceEnergy -
        item.teamBefore[actorId].resonanceEnergy;
      return `${ACTORS[actorId].name}${delta >= 0 ? '+' : ''}${delta.toFixed(1)}`;
    }).join(' · ');
  return (
    <details className="mt-4 rounded-lg border border-white/7 bg-black/10">
      <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
        展开资源调试表（每段后的能量 / 协奏 / 回路）
      </summary>
      <div className="grid gap-2 border-t border-white/7 p-3 sm:grid-cols-3">
        {ACTOR_ORDER.map((actorId) => (
          <div
            key={actorId}
            className="rounded-md border border-white/6 bg-white/[0.02] p-2 text-xs"
          >
            <p className="font-medium" style={{ color: ACTORS[actorId].color }}>
              {ACTORS[actorId].name} · 轴首 → 轴尾
            </p>
            <p className="mt-1 font-mono text-muted-foreground">
              {formatResources(actorId, resourceStart[actorId])}
            </p>
            <p className="font-mono">
              → {formatResources(actorId, resourceEnd[actorId])}
            </p>
          </div>
        ))}
      </div>
      <div className="max-h-[360px] overflow-auto border-t border-white/7">
        <table className="w-full min-w-[1240px] text-left text-xs">
          <thead className="sticky top-0 z-10 bg-[#182b3b] text-muted-foreground">
            <tr>
              <th className="px-3 py-2"># / 起始→下次输入</th>
              <th>操作段</th>
              <th>内部命中</th>
              <th>动作前资源</th>
              <th>动作后资源</th>
              <th>本段全队能量变化</th>
              <th className="pr-3">校验</th>
            </tr>
          </thead>
          <tbody>
            {audits.map((item, index) => {
              const action = ACTIONS[item.actionKey];
              return (
                <tr
                  key={item.actionId}
                  onClick={() => onSelect(item.actionId)}
                  className={`cursor-pointer border-t border-white/6 ${item.valid ? 'hover:bg-cyan-200/[0.025]' : 'bg-red-400/[0.035] text-red-100'}`}
                >
                  <td className="px-3 py-2 font-mono">
                    {index + 1} · {item.startFrame}→{item.nextInputFrame}F
                  </td>
                  <td>
                    <p>
                      {item.actorName} · {item.actionName}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {action?.input ?? action?.category ?? item.actionKey}
                    </p>
                  </td>
                  <td>{item.hitCount} hit</td>
                  <td className="font-mono text-xs">
                    {formatResources(item.actorId, item.before)}
                  </td>
                  <td className="font-mono text-xs">
                    {formatResources(item.actorId, item.after)}
                  </td>
                  <td className="font-mono text-xs">{teamEnergyDelta(item)}</td>
                  <td className="pr-3">
                    {item.valid ? (
                      <span className="text-emerald-200">可执行</span>
                    ) : (
                      item.issues.join('；')
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function FormulaSummary({
  title,
  parts,
}: {
  title: string;
  parts: HitAudit['formulaParts'];
}) {
  if (!parts.length) return null;
  const exactProduct = parts.every((part) => !part.aggregated)
    ? parts.reduce((value, part) => value * part.value, 1)
    : null;
  return (
    <div>
      <p className="mb-2 text-xs font-semibold text-cyan-100">{title}</p>
      <div className="overflow-x-auto pb-1">
        <div className="flex min-w-max items-start gap-1">
          {parts.map((part, index) => (
            <div key={part.zone} className="flex items-start gap-1">
              <details className="w-56 rounded-md border border-white/7 bg-black/15 open:border-cyan-200/25 open:bg-cyan-200/[0.025]">
                <summary className="cursor-pointer list-none p-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">{part.zone}</p>
                    <span className="text-xs text-cyan-200/70">点击拆解</span>
                  </div>
                  <p className="mt-1 font-mono text-xs">
                    {part.zone === '缩放属性' || part.zone === '等级基值'
                      ? number.format(part.value)
                      : part.value.toFixed(6)}
                  </p>
                  <p className="mt-0.5 text-xs leading-3 text-muted-foreground">
                    {part.expression}
                  </p>
                </summary>
                <div className="space-y-2 border-t border-white/7 p-2">
                  {part.aggregated && (
                    <p className="rounded border border-amber-200/10 bg-amber-200/[0.03] p-1.5 text-xs text-amber-100">
                      这是子 hit
                      加权综合值；下面列出本段覆盖过的来源，精确乘区以具体 hit
                      为准。
                    </p>
                  )}
                  {part.breakdown?.map((group) => (
                    <div
                      key={group.label}
                      className="rounded border border-white/6 bg-black/10 p-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium">{group.label}</p>
                        {group.subtotal != null && (
                          <span className="font-mono text-xs text-cyan-100">
                            {formatFormulaSourceValue(
                              group.subtotal,
                              group.items[0]?.unit ?? 'multiplier',
                            )}
                          </span>
                        )}
                      </div>
                      {group.expression && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {group.expression}
                        </p>
                      )}
                      <div className="mt-1.5 space-y-1">
                        {group.items.length ? (
                          group.items.map((item) => (
                            <div
                              key={`${item.id}-${item.value}`}
                              className="grid grid-cols-[1fr_auto] gap-2 border-t border-white/5 pt-1 text-xs"
                            >
                              <div>
                                <p>{item.label}</p>
                                <p className="text-muted-foreground">
                                  {item.source}
                                </p>
                              </div>
                              <span className="font-mono text-cyan-100">
                                {formatFormulaSourceValue(
                                  item.value,
                                  item.unit,
                                )}
                              </span>
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-muted-foreground">
                            无适用来源
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </details>
              {index < parts.length - 1 && (
                <span className="mt-8 font-mono text-xs text-cyan-200/60">
                  ×
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
      {exactProduct != null && (
        <p className="mt-1 font-mono text-xs text-cyan-100">
          乘法链连乘结果 ≈ {number.format(exactProduct)}
          （霜冻/谐破可能因逐段取整有个位差异）
        </p>
      )}
    </div>
  );
}

function formatFormulaSourceValue(
  value: number,
  unit: 'flat' | 'percent' | 'multiplier',
) {
  if (unit === 'percent')
    return `${value >= 0 ? '+' : ''}${(value * 100).toFixed(2)}%`;
  if (unit === 'flat') return `${value >= 0 ? '+' : ''}${number.format(value)}`;
  return value.toFixed(6);
}

export function SegmentAuditList({
  segments,
  expandedHitId,
  setExpandedHitId,
  setAudit,
}: {
  segments: DamageSegmentAudit[];
  expandedHitId: string | null;
  setExpandedHitId: (
    value: string | null | ((previous: string | null) => string | null),
  ) => void;
  setAudit: (value: HitAudit | null) => void;
}) {
  return (
    <div className="max-h-[760px] space-y-2 overflow-auto rounded-lg border border-white/7 bg-black/10 p-2">
      {segments.map((segment, index) => {
        const direct = segment.groups.find(
          (group) => group.category === 'direct',
        )!;
        const effect = segment.groups.find(
          (group) => group.category === 'effect',
        )!;
        const additional = segment.groups.find(
          (group) => group.category === 'additional',
        )!;
        return (
          <details
            key={segment.actionId}
            className="group/segment rounded-lg border border-white/7 bg-white/[0.018] open:border-cyan-200/18 open:bg-cyan-200/[0.018]"
          >
            <summary className="grid cursor-pointer list-none items-center gap-3 p-3 md:grid-cols-[42px_minmax(220px,1fr)_minmax(310px,1.15fr)_110px]">
              <span className="grid size-7 place-items-center rounded-md bg-white/5 font-mono text-xs text-muted-foreground">
                {index + 1}
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="text-xs font-semibold"
                    style={{ color: ACTORS[segment.actorId].color }}
                  >
                    {segment.actorName}
                  </span>
                  <span className="text-sm font-medium">
                    {segment.actionName}
                  </span>
                  <Badge variant="outline" className="text-xs">
                    {segment.startFrame}F
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {segment.hitCount} 个伤害事件 · {segment.triggers.length}{' '}
                  条触发记录
                </p>
                <p className="mt-1 text-xs text-sky-200">
                  效应层数 {segment.frostStacksAtStart} →{' '}
                  {segment.frostStacksAtEnd} · 归属本段 +{segment.frostApplied}{' '}
                  / -{segment.frostConsumed}
                </p>
              </div>
              <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1 text-center text-xs">
                <AuditTerm label="直伤" value={direct.totalExpected} />
                <span className="text-muted-foreground">+</span>
                <AuditTerm label="效应" value={effect.totalExpected} />
                <span className="text-muted-foreground">+</span>
                <AuditTerm label="附加" value={additional.totalExpected} />
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">段期望总伤</p>
                <p className="font-mono text-sm text-cyan-100">
                  {number.format(segment.totalExpected)}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  未暴 {number.format(segment.totalNormal)} · 全暴{' '}
                  {number.format(segment.totalCrit)}
                </p>
              </div>
            </summary>
            <div className="space-y-3 border-t border-white/7 p-3">
              <FormulaSummary
                title="本段综合乘区（由子 hit 加权，仅用于审计展示）"
                parts={segment.formulaParts}
              />
              <div className="rounded-md border border-sky-200/12 bg-sky-200/[0.025] p-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-sky-100">
                    效应层数说明
                  </span>
                  <Badge variant="outline">
                    段起 {segment.frostStacksAtStart}
                  </Badge>
                  <span>→</span>
                  <Badge variant="outline">
                    下段输入前 {segment.frostStacksAtEnd}
                  </Badge>
                  <span className="text-muted-foreground">
                    归属本段的事件累计增加 {segment.frostApplied} 层、消耗{' '}
                    {segment.frostConsumed} 层。
                  </span>
                </div>
                {segment.effectStackChanges.length ? (
                  <div className="mt-2 grid gap-1 md:grid-cols-2">
                    {segment.effectStackChanges.map((change) => (
                      <div
                        key={change.id}
                        className="rounded border border-white/6 bg-black/10 p-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-muted-foreground">
                            {change.frame}F
                          </span>
                          <span className="font-medium">{change.label}</span>
                          <Badge
                            variant="outline"
                            className={
                              change.delta > 0
                                ? 'text-sky-100'
                                : change.delta < 0
                                  ? 'text-amber-100'
                                  : 'text-muted-foreground'
                            }
                          >
                            {change.before} → {change.after}
                            {change.delta
                              ? `（${change.delta > 0 ? '+' : ''}${change.delta}）`
                              : '（满层）'}
                          </Badge>
                        </div>
                        <p className="mt-1 text-muted-foreground">
                          {change.actorName} · {change.detail} · 上限{' '}
                          {change.cap}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">
                    本段没有附加或消耗效应层数。
                  </p>
                )}
              </div>
              {segment.triggers.length ? (
                <details className="rounded-md border border-amber-200/10 bg-amber-200/[0.025]">
                  <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-amber-100">
                    触发记录（不计入伤害） · {segment.triggers.length}
                  </summary>
                  <div className="grid gap-1 border-t border-amber-200/10 p-2 md:grid-cols-2">
                    {segment.triggers.map((trigger) => (
                      <div
                        key={trigger.id}
                        className="rounded border border-white/6 bg-black/10 p-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-muted-foreground">
                            {trigger.frame}F
                          </span>
                          <Badge variant="outline" className="text-xs">
                            {trigger.kind}
                          </Badge>
                          <span className="font-medium">{trigger.label}</span>
                        </div>
                        <p className="mt-1 text-muted-foreground">
                          {trigger.actorName} · {trigger.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </details>
              ) : null}
              <div className="space-y-2">
                {segment.groups.map((group) => (
                  <SegmentDamageGroup
                    key={group.category}
                    group={group}
                    expandedHitId={expandedHitId}
                    setExpandedHitId={setExpandedHitId}
                    setAudit={setAudit}
                  />
                ))}
              </div>
            </div>
          </details>
        );
      })}
    </div>
  );
}

function AuditTerm({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-white/6 bg-black/10 px-2 py-1.5">
      <p className="text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-mono text-xs">{number.format(value)}</p>
    </div>
  );
}

function SegmentDamageGroup({
  group,
  expandedHitId,
  setExpandedHitId,
  setAudit,
}: {
  group: DamageAuditGroup;
  expandedHitId: string | null;
  setExpandedHitId: (
    value: string | null | ((previous: string | null) => string | null),
  ) => void;
  setAudit: (value: HitAudit | null) => void;
}) {
  return (
    <details className="rounded-md border border-white/7 bg-black/10">
      <summary className="grid cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs sm:grid-cols-[150px_1fr_auto]">
        <div className="flex items-center gap-2">
          <ChevronRight className="size-3 text-muted-foreground" />
          <span className="font-medium">{group.label}</span>
          <Badge variant="outline" className="text-xs">
            {group.hits.length} hit
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          未暴 {number.format(group.totalNormal)} · 全暴{' '}
          {number.format(group.totalCrit)}
        </p>
        <p className="font-mono text-cyan-100">
          {number.format(group.totalExpected)}
        </p>
      </summary>
      <div className="space-y-3 border-t border-white/7 p-3">
        {group.hits.length ? (
          <FormulaSummary
            title={`${group.label}综合乘区`}
            parts={group.formulaParts}
          />
        ) : (
          <p className="text-xs text-muted-foreground">
            本段没有{group.label}。
          </p>
        )}
        {group.sources.map((source) => (
          <details
            key={source.id}
            className="rounded-md border border-white/6 bg-white/[0.015]"
            open={group.sources.length === 1}
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-xs">
              <span>
                <span style={{ color: ACTORS[source.actorId].color }}>
                  {source.actorName}
                </span>{' '}
                · {source.label} · {source.hits.length} hit
              </span>
              <span className="font-mono text-cyan-100">
                {number.format(source.totalExpected)}
              </span>
            </summary>
            <div className="space-y-3 border-t border-white/6 p-2">
              <FormulaSummary
                title="来源综合乘区"
                parts={source.formulaParts}
              />
              <div className="overflow-auto rounded-md border border-white/6">
                <table className="w-full min-w-[1080px] text-left text-xs">
                  <thead className="bg-[#182b3b] text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">帧</th>
                      <th>角色</th>
                      <th>动作 / 命中</th>
                      <th>类型</th>
                      <th className="text-right">倍率</th>
                      <th className="text-right">效应层数</th>
                      <th className="text-right">未暴击</th>
                      <th className="text-right">暴击</th>
                      <th className="pr-3 text-right">期望</th>
                    </tr>
                  </thead>
                  <tbody>
                    {source.hits.map((hit) => (
                      <HitAuditRows
                        key={hit.hitId}
                        hit={hit}
                        expanded={expandedHitId === hit.hitId}
                        onToggle={() =>
                          setExpandedHitId((value) =>
                            value === hit.hitId ? null : hit.hitId,
                          )
                        }
                        onOpen={() => setAudit(hit)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </details>
        ))}
      </div>
    </details>
  );
}

const damageClassLabel = (hit: HitAudit) =>
  hit.damageClass === 'frostbite'
    ? '霜冻/霜渐'
    : hit.damageClass === 'harmony'
      ? '谐度破坏'
      : hit.tag;
const hitMultiplierLabel = (hit: HitAudit) =>
  hit.damageClass === 'harmony'
    ? `系数 ${hit.mv.toFixed(4)}`
    : `${(hit.mv * 100).toFixed(2)}%`;

function HitAuditRows({
  hit,
  expanded,
  onToggle,
  onOpen,
}: {
  hit: HitAudit;
  expanded: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  return (
    <>
      <tr className="border-t border-white/6 hover:bg-cyan-200/[0.035]">
        <td className="px-3 py-2 font-mono text-muted-foreground">
          <button
            className="mr-1 inline-flex size-5 items-center justify-center rounded hover:bg-white/8"
            onClick={onToggle}
            aria-label={expanded ? '收起详情' : '展开详情'}
          >
            {expanded ? (
              <ChevronDown className="size-3" />
            ) : (
              <ChevronRight className="size-3" />
            )}
          </button>
          {hit.frame}
        </td>
        <td>{hit.actorName}</td>
        <td>
          <button
            className="text-left"
            onClick={onOpen}
            aria-label={`查看${hit.actionName} ${hit.hitLabel}的伤害审计`}
          >
            <p>{hit.actionName}</p>
            <p className="text-xs text-muted-foreground">{hit.hitLabel}</p>
          </button>
        </td>
        <td>
          <Badge variant="outline" className="text-xs">
            {damageClassLabel(hit)}
          </Badge>
        </td>
        <td className="text-right font-mono">{hitMultiplierLabel(hit)}</td>
        <td
          className={`text-right font-mono ${hit.frostStacksAfter !== hit.frostStacksBefore ? 'text-sky-100' : 'text-muted-foreground'}`}
        >
          {hit.frostStacksBefore}→{hit.frostStacksAfter}
        </td>
        <td className="text-right font-mono">
          {number.format(hit.normalDamage)}
        </td>
        <td className="text-right font-mono">
          {number.format(hit.critDamageValue)}
        </td>
        <td className="pr-3 text-right font-mono text-cyan-100">
          {number.format(hit.expectedDamage)}
        </td>
      </tr>
      {expanded && (
        <tr className="border-t border-cyan-200/8 bg-cyan-200/[0.025]">
          <td
            colSpan={9}
            className="p-3"
            aria-label={`${hit.hitLabel}的乘区与效果详情`}
          >
            <div className="grid gap-3 xl:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)]">
              <div>
                <FormulaSummary
                  title="本 hit 精确乘法表"
                  parts={hit.formulaParts}
                />
                <p className="mt-2 rounded border border-sky-200/10 bg-sky-200/[0.025] p-2 text-xs text-sky-100">
                  雪锈 {hit.snowRustStacks}/3 · 效应层数 {hit.frostStacksBefore}{' '}
                  → {hit.frostStacksAfter} / 当前上限 {hit.frostCap} ·{' '}
                  {hit.source}
                </p>
              </div>
              <div className="space-y-3">
                <EffectAuditTable
                  title="角色 Buff"
                  empty="无角色 Buff"
                  details={hit.buffDetails}
                  tone="buff"
                />
                <EffectAuditTable
                  title="敌方 Debuff"
                  empty="无敌方 Debuff"
                  details={hit.debuffDetails}
                  tone="debuff"
                />
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function EffectAuditTable({
  title,
  empty,
  details,
  tone,
}: {
  title: string;
  empty: string;
  details: HitAudit['buffDetails'];
  tone: 'buff' | 'debuff';
}) {
  return (
    <div>
      <p
        className={`mb-2 text-xs font-semibold ${tone === 'buff' ? 'text-cyan-100' : 'text-rose-200'}`}
      >
        {title}（{details.length}）
      </p>
      {details.length ? (
        <div className="max-h-40 overflow-auto rounded-md border border-white/7">
          <table className="w-full min-w-[600px] text-xs">
            <thead className="bg-white/[0.035] text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5">来源角色</th>
                <th>效果 / 来源</th>
                <th>剩余</th>
                <th className="pr-2">影响乘区</th>
              </tr>
            </thead>
            <tbody>
              {details.map((effect) => (
                <tr key={effect.id} className="border-t border-white/6">
                  <td className="px-2 py-1.5">{effect.sourceActorName}</td>
                  <td>
                    <p>{effect.label}</p>
                    <p
                      className="max-w-[330px] truncate text-xs text-muted-foreground"
                      title={effect.source}
                    >
                      {effect.source}
                    </p>
                  </td>
                  <td className="font-mono">
                    {effect.permanent
                      ? '常驻'
                      : `${effect.remainingFrames}F / ${effect.remainingSeconds.toFixed(2)}s`}
                  </td>
                  <td className="pr-2">
                    {effect.impacts
                      .map(
                        (impact) =>
                          `${impact.zone} ${impact.stat}${impact.value >= 0 ? '+' : ''}${(impact.value * 100).toFixed(1)}%`,
                      )
                      .join('；') || '仅状态/触发'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{empty}</p>
      )}
    </div>
  );
}

export function AuditDialog({
  audit,
  onClose,
}: {
  audit: HitAudit | null;
  onClose: () => void;
}) {
  if (!audit) return null;
  const harmony = audit.damageClass === 'harmony';
  const formula =
    audit.damageClass === 'direct'
      ? '缩放属性 × 技能倍率 × 增伤区 × 加深区 × 暴击区 × 独立乘区 × 防御区 × 抗性区'
      : harmony
        ? '等级基值 × 目标COST档 × Weakness × 破坏动作系数 × 谐破增幅 × 防御区 × 抗性区（不暴击）'
        : '等级常量3674 × 异常倍率 × (1 + 专项加深合计) × 防御区 × 抗性区（逐段向上取整，不暴击）';
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="audit-dialog max-h-[90vh] overflow-auto">
        <DialogHeader>
          <DialogTitle>
            {audit.actorName} · {audit.hitLabel}
          </DialogTitle>
          <DialogDescription>
            {audit.actionName} · {audit.frame}F · {audit.source}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <AuditValue
            label={harmony ? '破坏动作系数' : '倍率'}
            value={
              harmony ? audit.mv.toFixed(4) : `${(audit.mv * 100).toFixed(2)}%`
            }
          />
          <AuditValue
            label={harmony ? '等级基值' : '缩放面板'}
            value={number.format(audit.scaler)}
          />
          <AuditValue
            label={harmony ? '常规增伤' : '增伤区'}
            value={harmony ? '不读取' : audit.damageBonusMultiplier.toFixed(4)}
          />
          <AuditValue
            label={harmony ? '谐破增幅' : '加深区'}
            value={audit.amplifyMultiplier.toFixed(4)}
          />
          <AuditValue
            label="防御区"
            value={audit.defenseMultiplier.toFixed(6)}
          />
          <AuditValue
            label="抗性区"
            value={audit.resistanceMultiplier.toFixed(4)}
          />
          <AuditValue
            label="暴击率"
            value={harmony ? '不暴击' : pct(audit.critRate)}
          />
          <AuditValue
            label="暴击伤害"
            value={harmony ? '不读取' : pct(audit.critDamage)}
          />
        </div>
        <div className="rounded-lg border border-white/8 bg-black/15 p-3 font-mono text-xs leading-6">
          <p>{formula}</p>
          <p className="text-cyan-100">
            期望伤害 = {number.format(audit.expectedDamage)}
          </p>
        </div>
        <FormulaSummary
          title="精确乘法表（点击任一乘区查看来源）"
          parts={audit.formulaParts}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <EffectAuditTable
            title="角色 Buff"
            empty="无角色 Buff"
            details={audit.buffDetails}
            tone="buff"
          />
          <EffectAuditTable
            title="敌方 Debuff"
            empty="无敌方 Debuff"
            details={audit.debuffDetails}
            tone="debuff"
          />
        </div>
        <p className="rounded border border-sky-200/10 bg-sky-200/[0.025] p-2 text-xs text-sky-100">
          雪锈：{audit.snowRustStacks}/3 · 效应层数：{audit.frostStacksBefore} →{' '}
          {audit.frostStacksAfter}（当前上限 {audit.frostCap}）
        </p>
      </DialogContent>
    </Dialog>
  );
}

function AuditValue({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-white/7 bg-white/[0.025] p-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-mono text-sm">{value}</p>
    </div>
  );
}
