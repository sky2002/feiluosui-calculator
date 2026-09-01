'use client';

/* oxlint-disable jsx-a11y/control-has-associated-label -- 对展开详情表格行的误报；实际按钮均有可访问名称。 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Activity, AlertTriangle, Check, ChevronDown, ChevronRight, Download, GripHorizontal, Plus, RotateCcw, Settings2, Snowflake, Trash2, Upload } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ACTORS, DATA_PROVENANCE, DEFAULT_BUILD, MAIN_STAT_LABELS, MAIN_STAT_OPTIONS, RESONANCE_CHAINS, SUBSTAT_OPTIONS, TARGET_DESTRUCTION_TIERS, weaponRefinementDescription } from '@/src/data/team';
import { ACTIONS, ROTATIONS, SKILL_LIBRARY, hiyukiLiberationTotalMv } from '@/src/data/rotations';
import { simulate } from '@/src/domain/calculator';
import { makeSavedState, normalizeSavedState, type RotationPhase } from '@/src/domain/persistence';
import { actionSwapOutAfter, actionTimelineAdvance, addSuisuiHiyukiQuickswapExample, insertAndReflow, moveAndReflow, reflowScheduledActions, rotationCycleFrames, setActionSwapOut, swapSavingFrames, swapTransitionAt } from '@/src/domain/timeline';
import type { ActionResourceAudit, ActorId, BuildConfig, DamageAuditGroup, DamageSegmentAudit, HitAudit, HiyukiLiberationPoints, MainStatId, ResonanceChain, ResourceVector, RotationId, RotationPreset, ScheduledAction, SubstatId, WeaponRank } from '@/src/domain/types';

const ACTOR_ORDER: ActorId[] = ['suisui', 'lucilla', 'hiyuki'];
const STORAGE_KEY = 'wuwa-hiyuki-rotation-lab-v9';
const LEGACY_STORAGE_KEY = 'wuwa-hiyuki-rotation-lab-v8';
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 });
const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

function loadInitialState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
    if (saved) {
      const parsed = normalizeSavedState(JSON.parse(saved));
      if (parsed) return parsed;
    }
  } catch { /* 坏配置回退默认 */ }
  return makeSavedState(copy(DEFAULT_BUILD), copy(ROTATIONS), 'stable-3-iai', 'stable');
}

export function CalculatorApp() {
  const [initialState] = useState(loadInitialState);
  const [build, setBuild] = useState<BuildConfig>(() => initialState.build);
  const [rotations, setRotations] = useState<RotationPreset[]>(() => initialState.rotations);
  const [selectedRotationId, setSelectedRotationId] = useState<RotationId>(() => initialState.selectedRotationId);
  const [phase, setPhase] = useState<RotationPhase>(() => initialState.selectedPhase);
  const [selectedActionId, setSelectedActionId] = useState<string | null>(null);
  const [audit, setAudit] = useState<HitAudit | null>(null);
  const [expandedHitId, setExpandedHitId] = useState<string | null>(null);
  const [configActor, setConfigActor] = useState<ActorId | null>(null);
  const [contributionMode, setContributionMode] = useState<'trigger' | 'direct'>('trigger');
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = makeSavedState(build, rotations, selectedRotationId, phase);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  }, [build, rotations, selectedRotationId, phase]);

  const rotation = rotations.find((item) => item.id === selectedRotationId) ?? rotations[0];
  const result = useMemo(() => simulate(build, rotation), [build, rotation]);
  const phaseActions = phase === 'startup' ? result.startupActions : rotation.actions;
  const phaseCycleFrames = phase === 'startup' ? result.startupCycleFrames : result.cycleFrames;
  const phaseHits = phase === 'startup' ? result.startupHits : result.hits;
  const phaseSegments = phase === 'startup' ? result.startupSegments : result.segments;
  const phaseActionAudits = phase === 'startup' ? result.startupActionAudits : result.actionAudits;
  const phaseInvalidActionIds = phase === 'startup' ? result.startupInvalidActionIds : result.invalidActionIds;
  const phaseResourceStart = phase === 'startup' ? result.startupResourceStartState : result.resourceStartState;
  const phaseResourceEnd = phase === 'startup' ? result.startupResourceEndState : result.resourceEndState;
  const phaseTotalExpected = phaseHits.reduce((sum, item) => sum + item.expectedDamage, 0);
  const phaseSnowRustStacks = phase === 'startup' ? result.startupSnowRustStacks : result.snowRustStacks;
  const selectedAction = phaseActions.find((item) => item.id === selectedActionId && ACTIONS[item.actionKey]) ?? null;
  const selectedActionDefinition = selectedAction ? ACTIONS[selectedAction.actionKey] : null;
  const selectedActionIndex = selectedAction ? phaseActions.findIndex((item) => item.id === selectedAction.id) : -1;
  const selectedNextAction = selectedActionIndex >= 0 ? phaseActions[selectedActionIndex + 1] : null;
  const selectedNextDefinition = selectedNextAction ? ACTIONS[selectedNextAction.actionKey] : null;
  const selectedSwapTransition = selectedActionIndex >= 0 ? swapTransitionAt(phaseActions, selectedActionIndex, build.timing) : null;
  const selectedSwapSaving = selectedAction && actionSwapOutAfter(selectedAction) != null
    ? swapSavingFrames(phaseActions, selectedAction.id, build.timing)
    : 0;
  const targetDestructionTier = TARGET_DESTRUCTION_TIERS[build.target.cost];
  const effectDamage = result.contributions.reduce((sum, item) => sum + item.frostbiteDamage, 0);
  const harmonyDamage = result.contributions.reduce((sum, item) => sum + item.harmonyDamage, 0);

  function updateRotation(next: RotationPreset) { setRotations((items) => items.map((item) => item.id === next.id ? next : item)); }
  function updatePhaseActions(actions: ScheduledAction[]) {
    const cycleFrames = rotationCycleFrames(actions);
    if (phase === 'startup') updateRotation({ ...rotation, startupActions: actions, startupCycleFrames: cycleFrames });
    else updateRotation({ ...rotation, actions, cycleFrames });
  }
  function updateActionFrame(id: string, frame: number) {
    const rounded = Math.max(0, Math.round(frame));
    updatePhaseActions(phaseActions.map((item) => item.id === id ? { ...item, startFrame: rounded } : item));
  }
  function finishAutoLayout(actions: RotationPreset['actions']) {
    updatePhaseActions(actions);
  }
  function addLibraryAction(actionKey: string, index = phaseActions.length) {
    const inserted = insertAndReflow(phaseActions, actionKey, index, build.timing);
    finishAutoLayout(inserted.actions); setSelectedActionId(inserted.id);
  }
  function removeSelectedAction() {
    if (!selectedActionId) return;
    const next = reflowScheduledActions(phaseActions.filter((item) => item.id !== selectedActionId), build.timing);
    finishAutoLayout(next); setSelectedActionId(null);
  }
  function dropActionAt(event: React.DragEvent, insertIndex: number) {
    event.preventDefault();
    event.stopPropagation();
    const actionKey = event.dataTransfer.getData('text/library-action');
    if (actionKey) { addLibraryAction(actionKey, insertIndex); return; }
    const id = event.dataTransfer.getData('text/action-id');
    if (!id) return;
    finishAutoLayout(moveAndReflow(phaseActions, id, insertIndex, build.timing));
    setSelectedActionId(id);
  }
  function toggleSelectedSwapOut(enabled: boolean) {
    if (!selectedAction) return;
    finishAutoLayout(setActionSwapOut(phaseActions, selectedAction.id, enabled, build.timing));
  }
  function updateSelectedSwapOutAfter(afterFrames: number) {
    if (!selectedAction || actionSwapOutAfter(selectedAction) == null) return;
    finishAutoLayout(setActionSwapOut(phaseActions, selectedAction.id, true, build.timing, afterFrames));
  }
  function applyQuickswapExample() {
    const example = addSuisuiHiyukiQuickswapExample(phaseActions, build.timing);
    if (!example.selectedId) return;
    finishAutoLayout(example.actions);
    setSelectedActionId(example.selectedId);
  }
  function exportConfig() {
    const payload = makeSavedState(build, rotations, selectedRotationId, phase);
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = '绯洛穗循环轴.json'; anchor.click(); URL.revokeObjectURL(url);
  }
  async function importConfig(file?: File) {
    if (!file) return;
    const parsed = normalizeSavedState(JSON.parse(await file.text()));
    if (!parsed) throw new Error('配置格式不支持');
    setBuild(parsed.build); setRotations(parsed.rotations); setSelectedRotationId(parsed.selectedRotationId); setPhase(parsed.selectedPhase);
  }
  function resetAll() { setBuild(copy(DEFAULT_BUILD)); setRotations(copy(ROTATIONS)); setSelectedRotationId('stable-3-iai'); setPhase('stable'); setSelectedActionId(null); }

  return <main className="min-h-screen bg-background text-foreground">
    <header className="sticky top-0 z-30 border-b border-white/8 bg-background/88 backdrop-blur-xl">
      <div className="mx-auto flex max-w-[1560px] flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-7">
        <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl border border-cyan-200/20 bg-cyan-300/10 text-cyan-200"><Snowflake className="size-5" /></span><div><p className="eyebrow">WUWA ROTATION LAB</p><h1 className="text-base font-semibold">绯洛穗循环轴伤害计算器</h1></div></div>
        <div className="flex items-center gap-2"><Badge variant="outline" className="border-cyan-200/15 bg-cyan-300/5 text-cyan-100">本地 3.6.4 动作帧</Badge><input ref={fileInput} className="hidden" type="file" accept="application/json" onChange={(event) => importConfig(event.target.files?.[0]).catch((error) => alert(error.message))} /><Button size="sm" variant="outline" onClick={() => fileInput.current?.click()}><Upload />导入</Button><Button size="sm" variant="outline" onClick={exportConfig}><Download />导出</Button><Button size="icon-sm" variant="ghost" title="重置" aria-label="重置配置" onClick={resetAll}><RotateCcw /></Button></div>
      </div>
    </header>

    <div className="mx-auto grid max-w-[1560px] gap-5 px-4 py-5 xl:grid-cols-[330px_minmax(0,1fr)] lg:px-7">
      <aside className="space-y-4">
        <Card className="surface-card"><CardHeader><CardTitle>固定口径</CardTitle><CardDescription>当前支持绯雪、洛瑟菈、穗穗；目标按常规Boss拉表</CardDescription></CardHeader><CardContent className="grid grid-cols-2 gap-2 text-xs"><StatPill label="角色 / 武器" value="90级" /><StatPill label="技能 / 养成" value="10级 · 各角色独立配置" /><StatPill label="目标" value={`100级 · ${targetDestructionTier.label}`} /><StatPill label="防御 / 抗性" value="1592 · 全属性20%" /><div className="col-span-2"><StatPill label="谐度破坏目标档" value={`${build.target.cost}C · 相对1C约 ${targetDestructionTier.relativeTo1C.toFixed(4)}倍 · 类型倍率 ${targetDestructionTier.typeRate}`} /></div></CardContent></Card>
        {ACTOR_ORDER.slice().reverse().map((actorId) => {
          const actor = ACTORS[actorId]; const panel = result.panels[actorId];
          return <Card key={actorId} className="surface-card"><CardHeader className="pb-3"><div className="flex items-start justify-between"><div className="flex items-center gap-3"><span className="size-2.5 rounded-full shadow-[0_0_16px_currentColor]" style={{ color: actor.color, backgroundColor: actor.color }} /><div><CardTitle>{actor.name}</CardTitle><CardDescription>{actor.role} · {actor.weapon.name} R{build.actors[actorId].weaponRank} · {build.actors[actorId].chain}链</CardDescription></div></div><Button size="icon-sm" variant="ghost" aria-label={`配置${actor.name}养成与声骸`} onClick={() => setConfigActor(actorId)}><Settings2 /></Button></div></CardHeader><CardContent className="grid grid-cols-4 gap-2 text-center text-[11px]"><PanelValue label={actorId === 'suisui' ? '生命' : '攻击'} value={number.format(actorId === 'suisui' ? panel.hp : panel.attack)} /><PanelValue label="暴击" value={pct(panel.critRate)} /><PanelValue label="暴伤" value={pct(panel.critDamage)} /><PanelValue label="共效" value={pct(panel.energyRegen)} /></CardContent></Card>;
        })}
        <Card className="surface-card"><CardHeader><CardTitle>高级时序</CardTitle><CardDescription>统一60帧，修改后立刻重算</CardDescription></CardHeader><CardContent className="grid grid-cols-3 gap-2"><NumberField label="切人过渡" value={build.timing.swapLockFrames} onChange={(value) => setBuild({ ...build, timing: { ...build.timing, swapLockFrames: value } })} /><NumberField label="切回CD" value={build.timing.sameActorReturnCdFrames} onChange={(value) => setBuild({ ...build, timing: { ...build.timing, sameActorReturnCdFrames: value } })} /><NumberField label="取消余量" value={build.timing.safeCancelMarginFrames} onChange={(value) => setBuild({ ...build, timing: { ...build.timing, safeCancelMarginFrames: value } })} /></CardContent></Card>
      </aside>

      <section className="min-w-0 space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-5"><Metric label="稳定循环 DPS" value={number.format(result.dps)} hint={`${result.cycleSeconds.toFixed(2)}秒 · 暴击期望`} accent /><Metric label="稳定单轮 DPR" value={number.format(result.stableTotalExpected)} hint="继承上一轮状态后的循环" /><Metric label="首次启动伤害" value={number.format(result.startupTotalExpected)} hint={`独立启动轴 · ${result.startupCycleSeconds.toFixed(2)}秒`} /><Metric label="未暴击 / 暴击" value={`${number.format(result.totalNormal)} / ${number.format(result.totalCrit)}`} hint="逐段独立暴击" /><Metric label="霜冻/霜渐伤害占比" value={pct(result.frostbiteShare)} hint="动作工作簿异常伤害公式" /></div>

        <Card className="surface-card overflow-hidden"><CardHeader className="border-b border-white/7 pb-4"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="eyebrow">ROTATION TIMELINE</p><CardTitle className="mt-1 text-lg">{rotation.name}</CardTitle><CardDescription>{rotation.description} · {rotation.sourceVersion}</CardDescription></div><div className="flex flex-wrap items-center gap-2"><Badge variant="outline" className="font-mono">{phase === 'startup' ? '启动轴' : '循环轴'} {phaseCycleFrames}F / {(phaseCycleFrames / 60).toFixed(2)}s</Badge>{rotations.map((item) => <Button key={item.id} size="sm" variant={item.id === rotation.id ? 'default' : 'outline'} onClick={() => { setSelectedRotationId(item.id); setSelectedActionId(null); }}>{item.shortName}</Button>)}</div></div></CardHeader><CardContent className="pt-5">
          <div className="mb-4 grid gap-3 rounded-xl border border-cyan-200/12 bg-cyan-200/[0.025] p-3 md:grid-cols-[auto_1fr_auto] md:items-center"><div className="flex rounded-lg border border-white/8 bg-black/15 p-1"><Button size="sm" variant={phase === 'stable' ? 'default' : 'ghost'} onClick={() => { setPhase('stable'); setSelectedActionId(null); setExpandedHitId(null); }}>稳定循环轴</Button><Button size="sm" variant={phase === 'startup' ? 'default' : 'ghost'} onClick={() => { setPhase('startup'); setSelectedActionId(null); setExpandedHitId(null); }}>首次启动轴</Button></div><div><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-medium">当前显示：{phase === 'stable' ? '继承上一轮状态的稳定循环' : '从初始状态开始的首次启动'}</p><Badge variant="outline" className="border-cyan-200/20 text-cyan-100">轴尾雪锈 {phaseSnowRustStacks}/3</Badge></div><p className="mt-1 text-[11px] text-muted-foreground">{phaseActions.length} 段操作 · {phaseHits.length} 个伤害事件；时间轴、资源表和分段伤害审计会一起切换。</p></div><div className="text-right"><p className="text-[10px] text-muted-foreground">当前轴期望总伤</p><p className="font-mono text-lg text-cyan-100">{number.format(phaseTotalExpected)}</p></div></div>
          <div className="mb-4 rounded-xl border border-white/8 bg-black/10 p-3"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-medium">技能库</p><Badge variant="outline" className="border-cyan-200/20 text-cyan-100">当前编辑：{phase === 'startup' ? '首次启动轴' : '稳定循环轴'}</Badge><Badge variant="outline">另一轴 {phase === 'startup' ? rotation.actions.length : result.startupActions.length} 段</Badge></div><p className="mt-1 text-[11px] text-muted-foreground">拖到时间轴插入，或点 + 加到轴尾；“允许切人”只按禁切备注判断，与 P 列“可脱手”无关。默认离场后动作继续，少数明示“切人中断”的动作例外。</p></div><div className="flex flex-wrap gap-2">{phase === 'stable' && <Button size="sm" variant="outline" className="border-violet-300/25 text-violet-100" onClick={applyQuickswapExample}>添加 穗穗A3 × 绯雪A2A3 示例</Button>}<Button size="sm" variant="outline" onClick={() => finishAutoLayout(reflowScheduledActions(phaseActions, build.timing))}>按游戏逻辑重排</Button></div></div><div className="grid gap-3 lg:grid-cols-3">{ACTOR_ORDER.map((actorId) => <div key={actorId}><div className="mb-1.5 flex items-center gap-2"><p className="text-xs font-semibold" style={{ color: ACTORS[actorId].color }}>{ACTORS[actorId].name}</p><span className="font-mono text-[9px] text-muted-foreground">{SKILL_LIBRARY[actorId].length} 段</span></div><div className="flex max-h-56 flex-wrap gap-1.5 overflow-auto pr-1">{SKILL_LIBRARY[actorId].map((key) => { const action = ACTIONS[key]; const autoHits = action.triggeredHits?.length ?? 0; return <button key={key} draggable onDragStart={(event) => event.dataTransfer.setData('text/library-action', key)} onClick={() => addLibraryAction(key)} className="group flex items-center gap-1 rounded-md border border-white/8 bg-white/[0.025] px-2 py-1 text-left text-[10px] hover:border-cyan-200/25 hover:bg-cyan-200/[0.04]" title={`${action.source ?? ''}\n${action.canSwapOut ? `允许切人${action.swapWindowStartFrame ? `（最早+${action.swapWindowStartFrame}F）` : ''}${action.swapBehavior === 'cancel' ? '，切人时中断动作' : '，离场后动作继续'}` : '释放全程锁定'}\n占轴${actionTimelineAdvance(key)}F / 动作结束${action.durationFrames}F`}><span>{action.label}（{action.hits.length} hit{autoHits ? ` + ${autoHits}自动` : ''}）</span><span className={action.canSwapOut ? 'text-emerald-200/75' : 'text-amber-200/75'}>{action.canSwapOut ? action.swapBehavior === 'cancel' ? '可切·中断' : '可切' : '锁定'}</span><Plus className="size-3 opacity-50 group-hover:opacity-100" /></button>; })}</div></div>)}</div></div>
          <VerticalTimeline actions={phaseActions} actionAudits={phaseActionAudits} invalidActionIds={phaseInvalidActionIds} selectedActionId={selectedActionId} onSelect={setSelectedActionId} onDropAt={dropActionAt} />
          {selectedAction && selectedActionDefinition && (() => {
            const action = selectedActionDefinition;
            const logicalHits = action.hits.map((hit) => selectedAction.startFrame + Math.max(0, hit.offsetFrames - (action.timeStopFrames ?? 0)));
            return <div className="mt-3 space-y-3 rounded-lg border border-cyan-200/10 bg-cyan-200/[0.035] p-3 text-xs">
              <div className="flex flex-wrap items-center gap-3"><span className="font-medium">{action.label}</span><Badge variant="outline">{action.input ?? action.category ?? '动作'}</Badge><Badge variant="outline" className={action.canSwapOut ? 'border-emerald-300/25 text-emerald-200' : 'border-amber-300/25 text-amber-200'}>{action.canSwapOut ? action.swapBehavior === 'cancel' ? '允许切人·动作中断' : '允许切人' : '释放全程锁定'}</Badge><Label htmlFor="action-frame" className="text-muted-foreground">手动起始帧</Label><Input id="action-frame" className="h-8 w-24" type="number" value={selectedAction.startFrame} onChange={(event) => updateActionFrame(selectedAction.id, Number(event.target.value))} /><span className="text-muted-foreground">占轴 {actionTimelineAdvance(action.key)}F / 后台或动作结束 {action.durationFrames}F / 操作命中：{logicalHits.join('、') || '无'}</span>{action.triggeredHits?.length ? <Badge variant="outline">另有 {action.triggeredHits.length} 次自动被动伤害</Badge> : null}{action.timeStopFrames && <Badge variant="outline">时停 {action.timeStopFrames}F · 显示宽度≥{action.visualMinFrames ?? 0}F</Badge>}<Button className="ml-auto" size="icon-sm" variant="ghost" title="删除动作" aria-label="删除动作" onClick={removeSelectedAction}><Trash2 /></Button></div>
              <div className={`flex flex-wrap items-center gap-3 rounded-md border p-2 ${actionSwapOutAfter(selectedAction) != null ? 'border-violet-300/25 bg-violet-300/[0.045]' : 'border-white/7 bg-black/10'}`}>
                <span className="font-medium text-violet-100">合轴切人</span>
                {action.canSwapOut ? <>
                  {actionSwapOutAfter(selectedAction) != null ? <>
                    <Label htmlFor="swap-out-after" className="text-muted-foreground">动作开始后</Label>
                    <Input id="swap-out-after" className="h-8 w-20" type="number" min={action.swapWindowStartFrame ?? 0} value={actionSwapOutAfter(selectedAction) ?? 0} onChange={(event) => updateSelectedSwapOutAfter(Number(event.target.value))} />
                    <span className="text-muted-foreground">F 发出切人输入</span>
                    {selectedSwapTransition && selectedNextDefinition ? <Badge variant="outline" className="border-violet-300/25 text-violet-100">{ACTORS[selectedNextDefinition.actorId].name} {selectedSwapTransition.nextStartFrame}F 登场</Badge> : <span className="text-[10px] text-amber-200/80">下一段仍是同角色，当前切人设置暂不生效。</span>}
                    {selectedSwapSaving > 0 ? <Badge variant="outline" className="border-emerald-300/25 text-emerald-200">相对不脱手节约 {selectedSwapSaving}F / {(selectedSwapSaving / 60).toFixed(2)}s</Badge> : null}
                    {selectedSwapTransition && selectedSwapTransition.nextStartFrame > selectedSwapTransition.baseReadyAt ? <Badge variant="outline" className="border-amber-300/25 text-amber-100">受该角色续招/切回限制，延后 {selectedSwapTransition.nextStartFrame - selectedSwapTransition.baseReadyAt}F</Badge> : null}
                    <Button size="sm" variant="ghost" onClick={() => toggleSelectedSwapOut(false)}>取消合轴切人</Button>
                  </> : <>
                    <span className="text-muted-foreground">{action.swapBehavior === 'cancel' ? '可以切人，但切人会立即中断本动作与后续命中。' : '切走后本动作继续在后台完成；下一位角色只受切人过渡、自己的续招时间与切回 CD 限制。'}</span>
                    <Button size="sm" variant="outline" onClick={() => toggleSelectedSwapOut(true)}>启用合轴切人</Button>
                  </>}
                </> : <span className="text-amber-200/80">动作表/动作说明标记为释放全过程不可切人，不能启用合轴。</span>}
              </div>
            </div>;
          })()}
          <ResourceAuditTable audits={phaseActionAudits} resourceStart={phaseResourceStart} resourceEnd={phaseResourceEnd} onSelect={setSelectedActionId} />
          <div className="mt-3 flex flex-wrap gap-2">{result.issues.map((issue) => <Badge key={issue.code} variant="outline" className={issue.level === 'error' ? 'border-red-300/30 text-red-200' : 'border-amber-300/30 text-amber-200'}>{issue.level === 'error' && <AlertTriangle />}{issue.message}</Badge>)}{phaseInvalidActionIds.length === 0 && <Badge variant="outline" className="border-emerald-300/25 text-emerald-200"><Check />当前{phase === 'startup' ? '启动轴' : '循环轴'}资源与命中帧校验通过</Badge>}</div>
        </CardContent></Card>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_390px]"><Card className="surface-card"><CardHeader><CardTitle>轮切轴概览</CardTitle><CardDescription>当前只保留这一条预设轴</CardDescription></CardHeader><CardContent><div className="rounded-xl border border-white/8 bg-white/[0.025] p-4"><div className="flex items-center justify-between"><span className="font-medium">{result.rotationName}</span><Badge variant="outline">当前预设</Badge></div><div className="mt-4 grid grid-cols-3 gap-2 text-xs"><CompareValue label="DPS" value={number.format(result.dps)} /><CompareValue label="DPR" value={number.format(result.dpr)} /><CompareValue label="覆盖" value={pct(result.buffCoverage)} /></div><p className={`mt-3 text-xs ${result.valid ? 'text-emerald-200' : 'text-red-200'}`}>{result.valid ? '有效轴' : result.issues.find((issue) => issue.level === 'error')?.message}</p></div></CardContent></Card><Card className="surface-card"><CardHeader><CardTitle>角色贡献</CardTitle><CardDescription>{contributionMode === 'trigger' ? '效应和谐度破坏归到触发角色' : '角色只列直伤；胶卷等附加异常统一归入效应'}</CardDescription><div className="mt-3 flex rounded-lg border border-white/8 bg-black/15 p-1"><Button size="sm" className="flex-1" variant={contributionMode === 'trigger' ? 'default' : 'ghost'} onClick={() => setContributionMode('trigger')}>按触发者归因</Button><Button size="sm" className="flex-1" variant={contributionMode === 'direct' ? 'default' : 'ghost'} onClick={() => setContributionMode('direct')}>直伤 / 效应拆分</Button></div></CardHeader><CardContent className="space-y-4">{contributionMode === 'trigger' ? result.contributions.map((item) => <Contribution key={item.actorId} actorId={item.actorId} value={item.expectedDamage} share={item.share} />) : <>{result.contributions.map((item) => <Contribution key={item.actorId} actorId={item.actorId} value={item.directDamage} share={result.totalExpected ? item.directDamage / result.totalExpected : 0} />)}<ContributionBar label="效应伤害" value={effectDamage} share={result.totalExpected ? effectDamage / result.totalExpected : 0} color="#67d7ff" /><ContributionBar label="谐度破坏" value={harmonyDamage} share={result.totalExpected ? harmonyDamage / result.totalExpected : 0} color="#f0b66e" /></>}</CardContent></Card></div>

        <Card className="surface-card"><CardHeader><div className="flex items-end justify-between"><div><CardTitle>分段伤害审计 · {phase === 'startup' ? '首次启动轴' : '稳定循环轴'}</CardTitle><CardDescription>按操作段展开为直伤、效应伤害、附加伤害；每层均显示综合乘区，最内层保留逐 hit 精确审计</CardDescription></div><Badge variant="outline">{phaseSegments.length} 段 · {phaseHits.length} 个事件</Badge></div></CardHeader><CardContent><SegmentAuditList segments={phaseSegments} expandedHitId={expandedHitId} setExpandedHitId={setExpandedHitId} setAudit={setAudit} /></CardContent></Card>
        <Card className="surface-card"><CardHeader><CardTitle>数据口径</CardTitle><CardDescription>离线运行，不会在计算时联网</CardDescription></CardHeader><CardContent className="grid gap-2 text-xs text-muted-foreground md:grid-cols-2"><p>角色 / 武器 / 声骸：{DATA_PROVENANCE.encore}</p><p>动作：{DATA_PROVENANCE.actionWorkbook}</p><p>副词条：{DATA_PROVENANCE.substats}</p><p>异常伤害：动作工作簿“伤害计算”B1061附近说明及公式表。</p><p className="md:col-span-2 text-amber-200/80">版本提示：encore 快照没有声明游戏版本，页面不会把它静默当成3.6.4；动作帧仍明确按3.6.4工作簿。</p></CardContent></Card>
      </section>
    </div>
    <ActorConfigDialog actorId={configActor} build={build} setBuild={setBuild} onClose={() => setConfigActor(null)} />
    <AuditDialog audit={audit} onClose={() => setAudit(null)} />
  </main>;
}

function VerticalTimeline({ actions, actionAudits, invalidActionIds, selectedActionId, onSelect, onDropAt }: {
  actions: ScheduledAction[];
  actionAudits: ActionResourceAudit[];
  invalidActionIds: string[];
  selectedActionId: string | null;
  onSelect: (id: string) => void;
  onDropAt: (event: React.DragEvent, index: number) => void;
}) {
  const auditById = new Map(actionAudits.map((item) => [item.actionId, item]));
  const time = (frames: number) => `${frames}F / ${(frames / 60).toFixed(2)}s`;
  return <div className="max-h-[660px] overflow-auto rounded-xl border border-white/8 bg-black/15 p-2">
    {actions.map((scheduled, index) => {
      const action = ACTIONS[scheduled.actionKey];
      if (!action) return <div key={scheduled.id} className="mb-2 ml-8 rounded-lg border border-red-300/35 bg-red-500/[0.06] p-3 text-xs text-red-100"><p className="font-medium">无法识别的旧动作：{scheduled.actionKey}</p><p className="mt-1 text-[10px] text-red-200/70">已阻止页面崩溃；重新载入后存档迁移会移除此动作。</p></div>;
      const actor = ACTORS[action.actorId];
      const audit = auditById.get(scheduled.id);
      const stop = action.timeStopFrames ?? 0;
      const configuredSwapOut = actionSwapOutAfter(scheduled);
      const endFrame = action.swapBehavior === 'cancel' && configuredSwapOut != null
        ? scheduled.startFrame + Math.max(1, configuredSwapOut)
        : scheduled.startFrame + Math.max(1, action.durationFrames - stop);
      const timelineAdvance = actionTimelineAdvance(action.key);
      const nextFrame = audit?.nextInputFrame ?? scheduled.startFrame + timelineAdvance;
      const durationText = action.timelineCostFrames === 0
        ? `0F占轴 / ${action.durationFrames}F召唤物`
        : stop ? `${action.durationFrames}F动画 / ${timelineAdvance}F占轴` : time(timelineAdvance);
      const invalid = invalidActionIds.includes(scheduled.id);
      const nextAction = actions[index + 1] ? ACTIONS[actions[index + 1].actionKey] : null;
      const isTailOutroSwitch = index === actions.length - 2 && nextAction?.category === 'outro' && action.canSwapOut;
      const swapOutAfter = configuredSwapOut ?? (isTailOutroSwitch ? action.swapWindowStartFrame ?? 0 : null);
      const activeSwap = swapOutAfter != null && Boolean(nextAction && (nextAction.actorId !== action.actorId || isTailOutroSwitch));
      return <div key={scheduled.id} className="group/step relative pl-8" onDragOver={(event) => event.preventDefault()} onDrop={(event) => onDropAt(event, index)}>
        <div className={`absolute bottom-0 left-[15px] top-0 w-px ${activeSwap ? 'bg-violet-300/35' : 'bg-white/10'}`} />
        <div className="absolute left-[10px] top-7 size-[11px] rounded-full border-2 border-[#162838] shadow-[0_0_12px_currentColor]" style={{ color: actor.color, backgroundColor: actor.color }} />
        <div className="pointer-events-none absolute inset-x-1 top-0 z-10 h-px bg-cyan-200/0 transition-colors group-hover/step:bg-cyan-200/35" />
        <button draggable onDragStart={(event) => event.dataTransfer.setData('text/action-id', scheduled.id)} onClick={() => onSelect(scheduled.id)} className={`mb-2 grid w-full gap-3 rounded-lg border p-3 text-left transition-colors lg:grid-cols-[minmax(230px,1fr)_minmax(470px,1.35fr)] ${invalid ? 'border-red-300/45 bg-red-500/[0.06]' : selectedActionId === scheduled.id ? 'border-cyan-200/35 bg-cyan-200/[0.055] ring-1 ring-cyan-300/15' : activeSwap ? 'border-violet-300/25 bg-violet-300/[0.035] hover:border-violet-200/40' : 'border-white/7 bg-white/[0.018] hover:border-white/15 hover:bg-white/[0.03]'}`}>
          <div className="flex min-w-0 items-start gap-3"><GripHorizontal className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><span className="grid size-6 shrink-0 place-items-center rounded-md bg-white/5 font-mono text-[10px] text-muted-foreground">{index + 1}</span><div className="min-w-0"><div className="flex flex-wrap items-center gap-1.5"><span className="text-xs font-semibold" style={{ color: actor.color }}>{actor.name}</span><span className="font-medium">{action.label}</span><Badge variant="outline" className={action.canSwapOut ? 'border-emerald-300/25 text-[9px] text-emerald-200' : 'border-amber-300/25 text-[9px] text-amber-200'}>{action.canSwapOut ? action.swapBehavior === 'cancel' ? '允许切人·动作中断' : '允许切人' : '全程锁定'}</Badge>{activeSwap ? <Badge variant="outline" className="border-violet-300/30 text-[9px] text-violet-100">合轴切人 +{swapOutAfter}F</Badge> : null}{action.timeStopFrames ? <Badge variant="outline" className="border-cyan-200/20 text-[9px] text-cyan-100">停表 {action.timeStopFrames}F</Badge> : null}</div><p className="mt-1 text-[10px] text-muted-foreground">{action.input ?? action.category ?? '动作'} · {action.hits.length} hit{invalid ? ` · ${audit?.issues.join('；')}` : ''}</p></div></div>
          <div className="grid grid-cols-2 gap-2 text-[10px] sm:grid-cols-4"><TimelineTime label="起始时间" value={time(scheduled.startFrame)} /><TimelineTime label="下次输入" value={time(nextFrame)} /><TimelineTime label={action.timelineCostFrames === 0 ? '召唤物结束' : activeSwap ? action.swapBehavior === 'cancel' ? '切人中断' : '后台完成' : '动作结束'} value={time(endFrame)} /><TimelineTime label="自身可派生" value={durationText} /></div>
        </button>
      </div>;
    })}
    <div className="ml-8 rounded-lg border border-dashed border-white/10 px-3 py-3 text-center text-[10px] text-muted-foreground hover:border-cyan-200/25 hover:text-cyan-100" onDragOver={(event) => event.preventDefault()} onDrop={(event) => onDropAt(event, actions.length)}>拖到这里放在轴尾</div>
  </div>;
}

function TimelineTime({ label, value }: { label: string; value: string }) {
  return <div className="rounded-md border border-white/6 bg-black/10 px-2 py-1.5"><p className="text-muted-foreground">{label}</p><p className="mt-0.5 whitespace-nowrap font-mono text-[11px] text-white/90">{value}</p></div>;
}

function formatResources(actorId: ActorId, value: ResourceVector) {
  const names = ACTORS[actorId].resources.forteNames;
  const forte = names.map((name, index) => name === '—' ? null : `${name}${value[`forte${index + 1}` as keyof ResourceVector].toFixed(0)}`).filter(Boolean);
  return [`能${value.resonanceEnergy.toFixed(1)}`, `协${value.concerto.toFixed(1)}`, ...forte].join(' · ');
}

function ResourceAuditTable({ audits, resourceStart, resourceEnd, onSelect }: {
  audits: ActionResourceAudit[];
  resourceStart: Record<ActorId, ResourceVector>;
  resourceEnd: Record<ActorId, ResourceVector>;
  onSelect: (id: string) => void;
}) {
  const teamEnergyDelta = (item: ActionResourceAudit) => ACTOR_ORDER.map((actorId) => {
    const delta = item.teamAfter[actorId].resonanceEnergy - item.teamBefore[actorId].resonanceEnergy;
    return `${ACTORS[actorId].name}${delta >= 0 ? '+' : ''}${delta.toFixed(1)}`;
  }).join(' · ');
  return <details className="mt-4 rounded-lg border border-white/7 bg-black/10">
    <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">展开资源调试表（每段后的能量 / 协奏 / 回路）</summary>
    <div className="grid gap-2 border-t border-white/7 p-3 sm:grid-cols-3">{ACTOR_ORDER.map((actorId) => <div key={actorId} className="rounded-md border border-white/6 bg-white/[0.02] p-2 text-[10px]"><p className="font-medium" style={{ color: ACTORS[actorId].color }}>{ACTORS[actorId].name} · 轴首 → 轴尾</p><p className="mt-1 font-mono text-muted-foreground">{formatResources(actorId, resourceStart[actorId])}</p><p className="font-mono">→ {formatResources(actorId, resourceEnd[actorId])}</p></div>)}</div>
    <div className="max-h-[360px] overflow-auto border-t border-white/7"><table className="w-full min-w-[1240px] text-left text-[11px]"><thead className="sticky top-0 z-10 bg-[#182b3b] text-muted-foreground"><tr><th className="px-3 py-2"># / 起始→下次输入</th><th>操作段</th><th>内部命中</th><th>动作前资源</th><th>动作后资源</th><th>本段全队能量变化</th><th className="pr-3">校验</th></tr></thead><tbody>{audits.map((item, index) => { const action = ACTIONS[item.actionKey]; return <tr key={item.actionId} onClick={() => onSelect(item.actionId)} className={`cursor-pointer border-t border-white/6 ${item.valid ? 'hover:bg-cyan-200/[0.025]' : 'bg-red-400/[0.035] text-red-100'}`}><td className="px-3 py-2 font-mono">{index + 1} · {item.startFrame}→{item.nextInputFrame}F</td><td><p>{item.actorName} · {item.actionName}</p><p className="text-[10px] text-muted-foreground">{action?.input ?? action?.category ?? item.actionKey}</p></td><td>{item.hitCount} hit</td><td className="font-mono text-[10px]">{formatResources(item.actorId, item.before)}</td><td className="font-mono text-[10px]">{formatResources(item.actorId, item.after)}</td><td className="font-mono text-[10px]">{teamEnergyDelta(item)}</td><td className="pr-3">{item.valid ? <span className="text-emerald-200">可执行</span> : item.issues.join('；')}</td></tr>; })}</tbody></table></div>
  </details>;
}

function FormulaSummary({ title, parts }: { title: string; parts: HitAudit['formulaParts'] }) {
  if (!parts.length) return null;
  const exactProduct = parts.every((part) => !part.aggregated) ? parts.reduce((value, part) => value * part.value, 1) : null;
  return <div><p className="mb-2 text-[10px] font-semibold text-cyan-100">{title}</p><div className="overflow-x-auto pb-1"><div className="flex min-w-max items-start gap-1">{parts.map((part, index) => <div key={part.zone} className="flex items-start gap-1"><details className="w-56 rounded-md border border-white/7 bg-black/15 open:border-cyan-200/25 open:bg-cyan-200/[0.025]"><summary className="cursor-pointer list-none p-2"><div className="flex items-center justify-between gap-2"><p className="text-[9px] text-muted-foreground">{part.zone}</p><span className="text-[8px] text-cyan-200/70">点击拆解</span></div><p className="mt-1 font-mono text-[11px]">{part.zone === '缩放属性' || part.zone === '等级基值' ? number.format(part.value) : part.value.toFixed(6)}</p><p className="mt-0.5 text-[8px] leading-3 text-muted-foreground">{part.expression}</p></summary><div className="space-y-2 border-t border-white/7 p-2">{part.aggregated && <p className="rounded border border-amber-200/10 bg-amber-200/[0.03] p-1.5 text-[8px] text-amber-100">这是子 hit 加权综合值；下面列出本段覆盖过的来源，精确乘区以具体 hit 为准。</p>}{part.breakdown?.map((group) => <div key={group.label} className="rounded border border-white/6 bg-black/10 p-2"><div className="flex items-center justify-between gap-2"><p className="text-[9px] font-medium">{group.label}</p>{group.subtotal != null && <span className="font-mono text-[9px] text-cyan-100">{formatFormulaSourceValue(group.subtotal, group.items[0]?.unit ?? 'multiplier')}</span>}</div>{group.expression && <p className="mt-1 text-[8px] text-muted-foreground">{group.expression}</p>}<div className="mt-1.5 space-y-1">{group.items.length ? group.items.map((item) => <div key={`${item.id}-${item.value}`} className="grid grid-cols-[1fr_auto] gap-2 border-t border-white/5 pt-1 text-[8px]"><div><p>{item.label}</p><p className="text-muted-foreground">{item.source}</p></div><span className="font-mono text-cyan-100">{formatFormulaSourceValue(item.value, item.unit)}</span></div>) : <p className="text-[8px] text-muted-foreground">无适用来源</p>}</div></div>)}</div></details>{index < parts.length - 1 && <span className="mt-8 font-mono text-xs text-cyan-200/60">×</span>}</div>)}</div></div>{exactProduct != null && <p className="mt-1 font-mono text-[9px] text-cyan-100">乘法链连乘结果 ≈ {number.format(exactProduct)}（霜冻/谐破可能因逐段取整有个位差异）</p>}</div>;
}

function formatFormulaSourceValue(value: number, unit: 'flat' | 'percent' | 'multiplier') {
  if (unit === 'percent') return `${value >= 0 ? '+' : ''}${(value * 100).toFixed(2)}%`;
  if (unit === 'flat') return `${value >= 0 ? '+' : ''}${number.format(value)}`;
  return value.toFixed(6);
}

function SegmentAuditList({ segments, expandedHitId, setExpandedHitId, setAudit }: {
  segments: DamageSegmentAudit[];
  expandedHitId: string | null;
  setExpandedHitId: (value: string | null | ((previous: string | null) => string | null)) => void;
  setAudit: (value: HitAudit | null) => void;
}) {
  return <div className="max-h-[760px] space-y-2 overflow-auto rounded-lg border border-white/7 bg-black/10 p-2">{segments.map((segment, index) => {
    const direct = segment.groups.find((group) => group.category === 'direct')!;
    const effect = segment.groups.find((group) => group.category === 'effect')!;
    const additional = segment.groups.find((group) => group.category === 'additional')!;
    return <details key={segment.actionId} className="group/segment rounded-lg border border-white/7 bg-white/[0.018] open:border-cyan-200/18 open:bg-cyan-200/[0.018]">
      <summary className="grid cursor-pointer list-none items-center gap-3 p-3 md:grid-cols-[42px_minmax(220px,1fr)_minmax(310px,1.15fr)_110px]">
        <span className="grid size-7 place-items-center rounded-md bg-white/5 font-mono text-[10px] text-muted-foreground">{index + 1}</span>
        <div><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-semibold" style={{ color: ACTORS[segment.actorId].color }}>{segment.actorName}</span><span className="text-sm font-medium">{segment.actionName}</span><Badge variant="outline" className="text-[9px]">{segment.startFrame}F</Badge></div><p className="mt-1 text-[10px] text-muted-foreground">{segment.hitCount} 个伤害事件 · {segment.triggers.length} 条触发记录</p><p className="mt-1 text-[10px] text-sky-200">效应层数 {segment.frostStacksAtStart} → {segment.frostStacksAtEnd} · 归属本段 +{segment.frostApplied} / -{segment.frostConsumed}</p></div>
        <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1 text-center text-[10px]"><AuditTerm label="直伤" value={direct.totalExpected} /><span className="text-muted-foreground">+</span><AuditTerm label="效应" value={effect.totalExpected} /><span className="text-muted-foreground">+</span><AuditTerm label="附加" value={additional.totalExpected} /></div>
        <div className="text-right"><p className="text-[9px] text-muted-foreground">段期望总伤</p><p className="font-mono text-sm text-cyan-100">{number.format(segment.totalExpected)}</p><p className="mt-0.5 text-[9px] text-muted-foreground">未暴 {number.format(segment.totalNormal)} · 全暴 {number.format(segment.totalCrit)}</p></div>
      </summary>
      <div className="space-y-3 border-t border-white/7 p-3">
        <FormulaSummary title="本段综合乘区（由子 hit 加权，仅用于审计展示）" parts={segment.formulaParts} />
        <div className="rounded-md border border-sky-200/12 bg-sky-200/[0.025] p-2"><div className="flex flex-wrap items-center gap-2 text-[10px]"><span className="font-semibold text-sky-100">效应层数说明</span><Badge variant="outline">段起 {segment.frostStacksAtStart}</Badge><span>→</span><Badge variant="outline">下段输入前 {segment.frostStacksAtEnd}</Badge><span className="text-muted-foreground">归属本段的事件累计增加 {segment.frostApplied} 层、消耗 {segment.frostConsumed} 层。</span></div>{segment.effectStackChanges.length ? <div className="mt-2 grid gap-1 md:grid-cols-2">{segment.effectStackChanges.map((change) => <div key={change.id} className="rounded border border-white/6 bg-black/10 p-2 text-[9px]"><div className="flex items-center gap-2"><span className="font-mono text-muted-foreground">{change.frame}F</span><span className="font-medium">{change.label}</span><Badge variant="outline" className={change.delta > 0 ? 'text-sky-100' : change.delta < 0 ? 'text-amber-100' : 'text-muted-foreground'}>{change.before} → {change.after}{change.delta ? `（${change.delta > 0 ? '+' : ''}${change.delta}）` : '（满层）'}</Badge></div><p className="mt-1 text-muted-foreground">{change.actorName} · {change.detail} · 上限 {change.cap}</p></div>)}</div> : <p className="mt-1 text-[9px] text-muted-foreground">本段没有附加或消耗效应层数。</p>}</div>
        {segment.triggers.length ? <details className="rounded-md border border-amber-200/10 bg-amber-200/[0.025]"><summary className="cursor-pointer px-3 py-2 text-[11px] font-medium text-amber-100">触发记录（不计入伤害） · {segment.triggers.length}</summary><div className="grid gap-1 border-t border-amber-200/10 p-2 md:grid-cols-2">{segment.triggers.map((trigger) => <div key={trigger.id} className="rounded border border-white/6 bg-black/10 p-2 text-[10px]"><div className="flex items-center gap-2"><span className="font-mono text-muted-foreground">{trigger.frame}F</span><Badge variant="outline" className="text-[8px]">{trigger.kind}</Badge><span className="font-medium">{trigger.label}</span></div><p className="mt-1 text-muted-foreground">{trigger.actorName} · {trigger.detail}</p></div>)}</div></details> : null}
        <div className="space-y-2">{segment.groups.map((group) => <SegmentDamageGroup key={group.category} group={group} expandedHitId={expandedHitId} setExpandedHitId={setExpandedHitId} setAudit={setAudit} />)}</div>
      </div>
    </details>;
  })}</div>;
}

function AuditTerm({ label, value }: { label: string; value: number }) {
  return <div className="rounded-md border border-white/6 bg-black/10 px-2 py-1.5"><p className="text-muted-foreground">{label}</p><p className="mt-0.5 font-mono text-[11px]">{number.format(value)}</p></div>;
}

function SegmentDamageGroup({ group, expandedHitId, setExpandedHitId, setAudit }: {
  group: DamageAuditGroup;
  expandedHitId: string | null;
  setExpandedHitId: (value: string | null | ((previous: string | null) => string | null)) => void;
  setAudit: (value: HitAudit | null) => void;
}) {
  return <details className="rounded-md border border-white/7 bg-black/10">
    <summary className="grid cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs sm:grid-cols-[150px_1fr_auto]"><div className="flex items-center gap-2"><ChevronRight className="size-3 text-muted-foreground" /><span className="font-medium">{group.label}</span><Badge variant="outline" className="text-[9px]">{group.hits.length} hit</Badge></div><p className="text-[10px] text-muted-foreground">未暴 {number.format(group.totalNormal)} · 全暴 {number.format(group.totalCrit)}</p><p className="font-mono text-cyan-100">{number.format(group.totalExpected)}</p></summary>
    <div className="space-y-3 border-t border-white/7 p-3">
      {group.hits.length ? <FormulaSummary title={`${group.label}综合乘区`} parts={group.formulaParts} /> : <p className="text-[10px] text-muted-foreground">本段没有{group.label}。</p>}
      {group.sources.map((source) => <details key={source.id} className="rounded-md border border-white/6 bg-white/[0.015]" open={group.sources.length === 1}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-[11px]"><span><span style={{ color: ACTORS[source.actorId].color }}>{source.actorName}</span> · {source.label} · {source.hits.length} hit</span><span className="font-mono text-cyan-100">{number.format(source.totalExpected)}</span></summary>
        <div className="space-y-3 border-t border-white/6 p-2"><FormulaSummary title="来源综合乘区" parts={source.formulaParts} /><div className="overflow-auto rounded-md border border-white/6"><table className="w-full min-w-[1080px] text-left text-xs"><thead className="bg-[#182b3b] text-muted-foreground"><tr><th className="px-3 py-2">帧</th><th>角色</th><th>动作 / 命中</th><th>类型</th><th className="text-right">倍率</th><th className="text-right">效应层数</th><th className="text-right">未暴击</th><th className="text-right">暴击</th><th className="pr-3 text-right">期望</th></tr></thead><tbody>{source.hits.map((hit) => <HitAuditRows key={hit.hitId} hit={hit} expanded={expandedHitId === hit.hitId} onToggle={() => setExpandedHitId((value) => value === hit.hitId ? null : hit.hitId)} onOpen={() => setAudit(hit)} />)}</tbody></table></div></div>
      </details>)}
    </div>
  </details>;
}

const damageClassLabel = (hit: HitAudit) => hit.damageClass === 'frostbite' ? '霜冻/霜渐' : hit.damageClass === 'harmony' ? '谐度破坏' : hit.tag;
const hitMultiplierLabel = (hit: HitAudit) => hit.damageClass === 'harmony' ? `系数 ${hit.mv.toFixed(4)}` : `${(hit.mv * 100).toFixed(2)}%`;

function HitAuditRows({ hit, expanded, onToggle, onOpen }: { hit: HitAudit; expanded: boolean; onToggle: () => void; onOpen: () => void }) {
  return <>
    <tr className="border-t border-white/6 hover:bg-cyan-200/[0.035]"><td className="px-3 py-2 font-mono text-muted-foreground"><button className="mr-1 inline-flex size-5 items-center justify-center rounded hover:bg-white/8" onClick={onToggle} aria-label={expanded ? '收起详情' : '展开详情'}>{expanded ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}</button>{hit.frame}</td><td>{hit.actorName}</td><td><button className="text-left" onClick={onOpen} aria-label={`查看${hit.actionName} ${hit.hitLabel}的伤害审计`}><p>{hit.actionName}</p><p className="text-[10px] text-muted-foreground">{hit.hitLabel}</p></button></td><td><Badge variant="outline" className="text-[10px]">{damageClassLabel(hit)}</Badge></td><td className="text-right font-mono">{hitMultiplierLabel(hit)}</td><td className={`text-right font-mono ${hit.frostStacksAfter !== hit.frostStacksBefore ? 'text-sky-100' : 'text-muted-foreground'}`}>{hit.frostStacksBefore}→{hit.frostStacksAfter}</td><td className="text-right font-mono">{number.format(hit.normalDamage)}</td><td className="text-right font-mono">{number.format(hit.critDamageValue)}</td><td className="pr-3 text-right font-mono text-cyan-100">{number.format(hit.expectedDamage)}</td></tr>
    {expanded && <tr className="border-t border-cyan-200/8 bg-cyan-200/[0.025]"><td colSpan={9} className="p-3">
      <div className="grid gap-3 xl:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)]">
        <div><FormulaSummary title="本 hit 精确乘法表" parts={hit.formulaParts} /><p className="mt-2 rounded border border-sky-200/10 bg-sky-200/[0.025] p-2 text-[10px] text-sky-100">雪锈 {hit.snowRustStacks}/3 · 效应层数 {hit.frostStacksBefore} → {hit.frostStacksAfter} / 当前上限 {hit.frostCap} · {hit.source}</p></div>
        <div className="space-y-3">
          <EffectAuditTable title="角色 Buff" empty="无角色 Buff" details={hit.buffDetails} tone="buff" />
          <EffectAuditTable title="敌方 Debuff" empty="无敌方 Debuff" details={hit.debuffDetails} tone="debuff" />
        </div>
      </div>
    </td></tr>}
  </>;
}

function EffectAuditTable({ title, empty, details, tone }: { title: string; empty: string; details: HitAudit['buffDetails']; tone: 'buff' | 'debuff' }) {
  return <div><p className={`mb-2 text-[11px] font-semibold ${tone === 'buff' ? 'text-cyan-100' : 'text-rose-200'}`}>{title}（{details.length}）</p>{details.length ? <div className="max-h-40 overflow-auto rounded-md border border-white/7"><table className="w-full min-w-[600px] text-[10px]"><thead className="bg-white/[0.035] text-muted-foreground"><tr><th className="px-2 py-1.5">来源角色</th><th>效果 / 来源</th><th>剩余</th><th className="pr-2">影响乘区</th></tr></thead><tbody>{details.map((effect) => <tr key={effect.id} className="border-t border-white/6"><td className="px-2 py-1.5">{effect.sourceActorName}</td><td><p>{effect.label}</p><p className="max-w-[330px] truncate text-[9px] text-muted-foreground" title={effect.source}>{effect.source}</p></td><td className="font-mono">{effect.permanent ? '常驻' : `${effect.remainingFrames}F / ${effect.remainingSeconds.toFixed(2)}s`}</td><td className="pr-2">{effect.impacts.map((impact) => `${impact.zone} ${impact.stat}${impact.value >= 0 ? '+' : ''}${(impact.value * 100).toFixed(1)}%`).join('；') || '仅状态/触发'}</td></tr>)}</tbody></table></div> : <p className="text-[10px] text-muted-foreground">{empty}</p>}</div>;
}

function ActorConfigDialog({ actorId, build, setBuild, onClose }: { actorId: ActorId | null; build: BuildConfig; setBuild: (build: BuildConfig) => void; onClose: () => void }) {
  if (!actorId) return null;
  const selectedActorId: ActorId = actorId;
  const actorBuild = build.actors[selectedActorId];
  const actor = ACTORS[selectedActorId];
  function updateActor(patch: Partial<typeof actorBuild>) {
    setBuild({ ...build, actors: { ...build.actors, [selectedActorId]: { ...actorBuild, ...patch } } });
  }
  function updateEcho(index: number, patch: Partial<(typeof actorBuild.echoes)[number]>) {
    updateActor({ echoes: actorBuild.echoes.map((echo, i) => i === index ? { ...echo, ...patch } : echo) });
  }
  return <Dialog open onOpenChange={(open) => !open && onClose()}>
    <DialogContent className="max-h-[88vh] max-w-4xl overflow-hidden">
      <DialogHeader>
        <DialogTitle>{actor.name} · 养成与声骸配置</DialogTitle>
        <DialogDescription>{actor.weapon.name} · {actor.sonata} · 主声骸 {actor.mainEcho}。共鸣链与武器精炼会直接进入逐击公式和资源审计。</DialogDescription>
      </DialogHeader>
      <ScrollArea className="max-h-[68vh] pr-4">
        <div className="space-y-3">
          <div className="rounded-xl border border-cyan-200/12 bg-cyan-200/[0.025] p-4">
            <div className={`grid gap-3 ${selectedActorId === 'hiyuki' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
              <label className="space-y-1.5 text-xs"><span className="text-muted-foreground">共鸣链</span><select className="native-control w-full" value={actorBuild.chain} onChange={(event) => updateActor({ chain: Number(event.target.value) as ResonanceChain })}>{[0, 1, 2, 3, 4, 5, 6].map((chain) => <option key={chain} value={chain}>{chain}链{chain ? ` · ${RESONANCE_CHAINS[selectedActorId][chain - 1].name}` : ' · 未解锁'}</option>)}</select></label>
              <label className="space-y-1.5 text-xs"><span className="text-muted-foreground">武器精炼</span><select className="native-control w-full" value={actorBuild.weaponRank} onChange={(event) => updateActor({ weaponRank: Number(event.target.value) as WeaponRank })}>{[1, 2, 3, 4, 5].map((rank) => <option key={rank} value={rank}>R{rank} · {actor.weapon.name}</option>)}</select></label>
              {selectedActorId === 'hiyuki' && <label className="space-y-1.5 text-xs"><span className="text-muted-foreground">归刃结算锻雪</span><select className="native-control w-full" value={actorBuild.hiyukiLiberationPoints ?? 1} onChange={(event) => updateActor({ hiyukiLiberationPoints: Number(event.target.value) as HiyukiLiberationPoints })}>{([0, 1, 2, 3] as HiyukiLiberationPoints[]).map((points) => <option key={points} value={points}>{points}点 · 总倍率{(hiyukiLiberationTotalMv(points) * 100).toFixed(2)}%</option>)}</select></label>}
            </div>
            <p className="mt-3 rounded-lg border border-white/7 bg-black/15 p-3 text-xs leading-5 text-cyan-50">R{actorBuild.weaponRank}：{weaponRefinementDescription(selectedActorId, actorBuild.weaponRank)}</p>
            {selectedActorId === 'hiyuki' && <p className="mt-2 rounded-lg border border-cyan-200/10 bg-cyan-200/[0.025] p-3 text-xs leading-5 text-cyan-50">归刃按{actorBuild.hiyukiLiberationPoints ?? 1}点锻雪结算：10级基础198.81%+795.24%，每点再增加795.24%，当前总倍率{(hiyukiLiberationTotalMv(actorBuild.hiyukiLiberationPoints ?? 1) * 100).toFixed(2)}%。0点也能施放；即使轴内锻雪少于所选档位，也会保留伤害数字而不跳过归刃，便于对照常见的0→0→3轮次。</p>}
            <div className="mt-3 space-y-2">
              {actorBuild.chain === 0 ? <p className="text-xs text-muted-foreground">当前未解锁共鸣链。</p> : RESONANCE_CHAINS[selectedActorId].slice(0, actorBuild.chain).map((chain, index) => <div key={chain.name} className="rounded-lg border border-white/7 bg-white/[0.02] p-2.5 text-xs"><p className="font-medium text-cyan-100">{index + 1}链 · {chain.name}</p><p className="mt-1 leading-5 text-muted-foreground">{chain.description}</p></div>)}
            </div>
          </div>
          {actorBuild.echoes.map((echo, index) => <div key={echo.id} className="rounded-xl border border-white/8 bg-white/[0.025] p-3"><div className="flex items-center gap-3"><Badge>{echo.cost}C</Badge><span className="text-xs text-muted-foreground">第{index + 1}件</span><select className="native-control ml-auto" value={echo.mainStat} onChange={(event) => updateEcho(index, { mainStat: event.target.value as MainStatId })}>{MAIN_STAT_OPTIONS[echo.cost].map((option) => <option key={option} value={option}>{MAIN_STAT_LABELS[option]}</option>)}</select></div><div className="mt-3 space-y-2">{echo.substats.map((roll, rollIndex) => <div key={`${roll.id}-${rollIndex}`} className="grid grid-cols-[1fr_130px_34px] gap-2"><select className="native-control" value={roll.id} onChange={(event) => { const id = event.target.value as SubstatId; updateEcho(index, { substats: echo.substats.map((item, i) => i === rollIndex ? { id, value: SUBSTAT_OPTIONS[id].values[0] } : item) }); }}>{Object.entries(SUBSTAT_OPTIONS).map(([id, option]) => <option key={id} value={id}>{option.label}</option>)}</select><select className="native-control" value={roll.value} onChange={(event) => updateEcho(index, { substats: echo.substats.map((item, i) => i === rollIndex ? { ...item, value: Number(event.target.value) } : item) })}>{SUBSTAT_OPTIONS[roll.id].values.map((value) => <option key={value} value={value}>{value}{SUBSTAT_OPTIONS[roll.id].unit === 'percent' ? '%' : ''}</option>)}</select><Button size="icon-sm" variant="ghost" aria-label={`删除第${rollIndex + 1}条副词条`} onClick={() => updateEcho(index, { substats: echo.substats.filter((_, i) => i !== rollIndex) })}>×</Button></div>)}{echo.substats.length < 5 && <Button size="sm" variant="outline" onClick={() => updateEcho(index, { substats: [...echo.substats, { id: 'critical_rate', value: SUBSTAT_OPTIONS.critical_rate.values[0] }] })}>添加副词条</Button>}</div></div>)}
        </div>
      </ScrollArea>
    </DialogContent>
  </Dialog>;
}

function AuditDialog({ audit, onClose }: { audit: HitAudit | null; onClose: () => void }) {
  if (!audit) return null;
  const harmony = audit.damageClass === 'harmony';
  const formula = audit.damageClass === 'direct'
    ? '缩放属性 × 技能倍率 × 增伤区 × 加深区 × 暴击区 × 独立乘区 × 防御区 × 抗性区'
    : harmony
      ? '等级基值 × 目标COST档 × Weakness × 破坏动作系数 × 谐破增幅 × 防御区 × 抗性区（不暴击）'
      : '等级常量3674 × 异常倍率 × (1 + 专项加深合计) × 防御区 × 抗性区（逐段向上取整，不暴击）';
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="max-h-[90vh] max-w-5xl overflow-auto"><DialogHeader><DialogTitle>{audit.actorName} · {audit.hitLabel}</DialogTitle><DialogDescription>{audit.actionName} · {audit.frame}F · {audit.source}</DialogDescription></DialogHeader><div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><AuditValue label={harmony ? '破坏动作系数' : '倍率'} value={harmony ? audit.mv.toFixed(4) : `${(audit.mv * 100).toFixed(2)}%`} /><AuditValue label={harmony ? '等级基值' : '缩放面板'} value={number.format(audit.scaler)} /><AuditValue label={harmony ? '常规增伤' : '增伤区'} value={harmony ? '不读取' : audit.damageBonusMultiplier.toFixed(4)} /><AuditValue label={harmony ? '谐破增幅' : '加深区'} value={audit.amplifyMultiplier.toFixed(4)} /><AuditValue label="防御区" value={audit.defenseMultiplier.toFixed(6)} /><AuditValue label="抗性区" value={audit.resistanceMultiplier.toFixed(4)} /><AuditValue label="暴击率" value={harmony ? '不暴击' : pct(audit.critRate)} /><AuditValue label="暴击伤害" value={harmony ? '不读取' : pct(audit.critDamage)} /></div><div className="rounded-lg border border-white/8 bg-black/15 p-3 font-mono text-xs leading-6"><p>{formula}</p><p className="text-cyan-100">期望伤害 = {number.format(audit.expectedDamage)}</p></div><FormulaSummary title="精确乘法表（点击任一乘区查看来源）" parts={audit.formulaParts} /><div className="grid gap-3 sm:grid-cols-2"><EffectAuditTable title="角色 Buff" empty="无角色 Buff" details={audit.buffDetails} tone="buff" /><EffectAuditTable title="敌方 Debuff" empty="无敌方 Debuff" details={audit.debuffDetails} tone="debuff" /></div><p className="rounded border border-sky-200/10 bg-sky-200/[0.025] p-2 text-xs text-sky-100">雪锈：{audit.snowRustStacks}/3 · 效应层数：{audit.frostStacksBefore} → {audit.frostStacksAfter}（当前上限 {audit.frostCap}）</p></DialogContent></Dialog>;
}

function Metric({ label, value, hint, accent = false }: { label: string; value: string; hint: string; accent?: boolean }) { return <Card className={`surface-card ${accent ? 'ring-1 ring-cyan-300/25' : ''}`}><CardContent className="pt-1"><div className="flex items-center gap-2 text-xs text-muted-foreground"><Activity className="size-3.5" />{label}</div><p className="mt-3 font-mono text-xl font-semibold text-white">{value}</p><p className="mt-1 text-xs text-muted-foreground">{hint}</p></CardContent></Card>; }
function StatPill({ label, value }: { label: string; value: string }) { return <div className="rounded-lg border border-white/6 bg-white/[0.025] p-2"><p className="text-muted-foreground">{label}</p><p className="mt-1 font-medium text-white/90">{value}</p></div>; }
function PanelValue({ label, value }: { label: string; value: string }) { return <div><p className="text-muted-foreground">{label}</p><p className="mt-1 font-mono text-white/90">{value}</p></div>; }
function CompareValue({ label, value }: { label: string; value: string }) { return <div><p className="text-muted-foreground">{label}</p><p className="mt-1 font-mono text-sm">{value}</p></div>; }
function AuditValue({ label, value }: { label: string; value: string }) { return <div className="rounded-lg border border-white/7 bg-white/[0.025] p-2"><p className="text-[10px] text-muted-foreground">{label}</p><p className="mt-1 font-mono text-sm">{value}</p></div>; }
function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) { const id = useId(); return <div><Label htmlFor={id} className="text-[10px] text-muted-foreground">{label}</Label><Input id={id} className="mt-1 h-8 px-2" type="number" min={0} value={value} onChange={(event) => onChange(Math.max(0, Number(event.target.value)))} /></div>; }
function Contribution({ actorId, value, share }: { actorId: ActorId; value: number; share: number }) { const actor = ACTORS[actorId]; return <div><div className="mb-2 flex items-end justify-between"><div><p className="font-medium">{actor.name}</p><p className="font-mono text-xs text-muted-foreground">{number.format(value)}</p></div><span className="font-mono text-sm">{pct(share)}</span></div><div className="h-1.5 rounded-full bg-white/5"><div className="h-full rounded-full" style={{ width: `${share * 100}%`, backgroundColor: actor.color }} /></div></div>; }
function ContributionBar({ label, value, share, color }: { label: string; value: number; share: number; color: string }) { return <div><div className="mb-2 flex items-end justify-between"><div><p className="font-medium">{label}</p><p className="font-mono text-xs text-muted-foreground">{number.format(value)}</p></div><span className="font-mono text-sm">{pct(share)}</span></div><div className="h-1.5 rounded-full bg-white/5"><div className="h-full rounded-full" style={{ width: `${share * 100}%`, backgroundColor: color }} /></div></div>; }
