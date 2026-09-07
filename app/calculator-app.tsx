import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Download,
  ListOrdered,
  RotateCcw,
  Settings2,
  Snowflake,
  Trash2,
  Upload,
  ChartNoAxesCombined,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ACTORS, DEFAULT_BUILD } from '@/src/data/team';
import { ACTIONS, ROTATIONS } from '@/src/data/rotations';
import { simulate } from '@/src/domain/calculator';
import {
  makeSavedState,
  normalizeSavedState,
  type RotationPhase,
} from '@/src/domain/persistence';
import {
  actionSwapOutAfter,
  actionTimelineAdvance,
  addSuisuiHiyukiQuickswapExample,
  insertAndReflow,
  moveAndReflow,
  reflowScheduledActions,
  rotationCycleFrames,
  setActionSwapOut,
  swapSavingFrames,
  swapTransitionAt,
} from '@/src/domain/timeline';
import type {
  ActorId,
  BuildConfig,
  HitAudit,
  RotationId,
  RotationPreset,
  ScheduledAction,
} from '@/src/domain/types';
import { ActorConfigDialog } from './workbench/actor-config';
import { TeamPanel } from './workbench/team-panel';
import { SkillLibrary } from './workbench/skill-library';
import {
  AuditDialog,
  ResourceAuditTable,
  SegmentAuditList,
  VerticalTimeline,
} from './workbench/audit-details';
import { ResultMetrics, DamageDistribution } from './workbench/results';
import { CalculationSettings } from './workbench/settings';
import { number } from './workbench/format';

const STORAGE_KEY = 'wuwa-hiyuki-rotation-lab-v9';
const LEGACY_STORAGE_KEY = 'wuwa-hiyuki-rotation-lab-v8';
const copy = structuredClone;

function loadInitialState() {
  try {
    const saved =
      localStorage.getItem(STORAGE_KEY) ??
      localStorage.getItem(LEGACY_STORAGE_KEY);
    if (saved) {
      const parsed = normalizeSavedState(JSON.parse(saved));
      if (parsed) return parsed;
    }
  } catch {
    /* 坏配置回退默认 */
  }
  return makeSavedState(
    copy(DEFAULT_BUILD),
    copy(ROTATIONS),
    'stable-3-iai',
    'stable',
  );
}

export function CalculatorApp() {
  const [initialState] = useState(loadInitialState);
  const [build, setBuild] = useState<BuildConfig>(() => initialState.build);
  const [rotations, setRotations] = useState<RotationPreset[]>(
    () => initialState.rotations,
  );
  const [selectedRotationId, setSelectedRotationId] = useState<RotationId>(
    () => initialState.selectedRotationId,
  );
  const [phase, setPhase] = useState<RotationPhase>(
    () => initialState.selectedPhase,
  );
  const [selectedActionId, setSelectedActionId] = useState<string | null>(null);
  const [audit, setAudit] = useState<HitAudit | null>(null);
  const [expandedHitId, setExpandedHitId] = useState<string | null>(null);
  const [configActor, setConfigActor] = useState<ActorId | null>(null);
  const [view, setView] = useState<'timeline' | 'analysis' | 'settings'>(
    'timeline',
  );
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = makeSavedState(build, rotations, selectedRotationId, phase);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
        setSaveError(false);
      } catch {
        setSaveError(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [build, rotations, selectedRotationId, phase]);

  const rotation = rotations.find((item) => item.id === selectedRotationId)!;
  const result = useMemo(() => simulate(build, rotation), [build, rotation]);
  const phaseActions =
    phase === 'startup' ? result.startupActions : rotation.actions;
  const phaseCycleFrames =
    phase === 'startup' ? result.startupCycleFrames : result.cycleFrames;
  const phaseHits = phase === 'startup' ? result.startupHits : result.hits;
  const phaseSegments =
    phase === 'startup' ? result.startupSegments : result.segments;
  const phaseActionAudits =
    phase === 'startup' ? result.startupActionAudits : result.actionAudits;
  const phaseInvalidActionIds =
    phase === 'startup'
      ? result.startupInvalidActionIds
      : result.invalidActionIds;
  const phaseResourceStart =
    phase === 'startup'
      ? result.startupResourceStartState
      : result.resourceStartState;
  const phaseResourceEnd =
    phase === 'startup'
      ? result.startupResourceEndState
      : result.resourceEndState;
  const phaseTotalExpected = phaseHits.reduce(
    (sum, item) => sum + item.expectedDamage,
    0,
  );
  const phaseSnowRustStacks =
    phase === 'startup' ? result.startupSnowRustStacks : result.snowRustStacks;
  const selectedAction =
    phaseActions.find((item) => item.id === selectedActionId) ?? null;
  const selectedActionDefinition = selectedAction
    ? ACTIONS[selectedAction.actionKey]
    : null;
  const selectedActionIndex = selectedAction
    ? phaseActions.findIndex((item) => item.id === selectedAction.id)
    : -1;
  const selectedNextAction =
    selectedActionIndex >= 0 ? phaseActions[selectedActionIndex + 1] : null;
  const selectedNextDefinition = selectedNextAction
    ? ACTIONS[selectedNextAction.actionKey]
    : null;
  const selectedSwapTransition =
    selectedActionIndex >= 0
      ? swapTransitionAt(phaseActions, selectedActionIndex, build.timing)
      : null;
  const selectedSwapSaving =
    selectedAction && actionSwapOutAfter(selectedAction) != null
      ? swapSavingFrames(phaseActions, selectedAction.id, build.timing)
      : 0;

  function updateRotation(next: RotationPreset) {
    setRotations((items) =>
      items.map((item) => (item.id === next.id ? next : item)),
    );
  }
  function updatePhaseActions(actions: ScheduledAction[]) {
    const cycleFrames = rotationCycleFrames(actions);
    if (phase === 'startup')
      updateRotation({
        ...rotation,
        startupActions: actions,
        startupCycleFrames: cycleFrames,
      });
    else updateRotation({ ...rotation, actions, cycleFrames });
  }
  function updateActionFrame(id: string, frame: number) {
    const rounded = Math.max(0, Math.round(frame));
    updatePhaseActions(
      phaseActions.map((item) =>
        item.id === id ? { ...item, startFrame: rounded } : item,
      ),
    );
  }
  function finishAutoLayout(actions: RotationPreset['actions']) {
    updatePhaseActions(actions);
  }
  function addLibraryAction(actionKey: string, index = phaseActions.length) {
    const inserted = insertAndReflow(
      phaseActions,
      actionKey,
      index,
      build.timing,
    );
    finishAutoLayout(inserted.actions);
    setSelectedActionId(inserted.id);
  }
  function removeSelectedAction() {
    if (!selectedActionId) return;
    const next = reflowScheduledActions(
      phaseActions.filter((item) => item.id !== selectedActionId),
      build.timing,
    );
    finishAutoLayout(next);
    setSelectedActionId(null);
  }
  function dropActionAt(event: React.DragEvent, insertIndex: number) {
    event.preventDefault();
    event.stopPropagation();
    const actionKey = event.dataTransfer.getData('text/library-action');
    if (actionKey) {
      addLibraryAction(actionKey, insertIndex);
      return;
    }
    const id = event.dataTransfer.getData('text/action-id');
    if (!id) return;
    finishAutoLayout(
      moveAndReflow(phaseActions, id, insertIndex, build.timing),
    );
    setSelectedActionId(id);
  }
  function toggleSelectedSwapOut(enabled: boolean) {
    if (!selectedAction) return;
    finishAutoLayout(
      setActionSwapOut(phaseActions, selectedAction.id, enabled, build.timing),
    );
  }
  function updateSelectedSwapOutAfter(afterFrames: number) {
    if (!selectedAction || actionSwapOutAfter(selectedAction) == null) return;
    finishAutoLayout(
      setActionSwapOut(
        phaseActions,
        selectedAction.id,
        true,
        build.timing,
        afterFrames,
      ),
    );
  }
  function applyQuickswapExample() {
    const example = addSuisuiHiyukiQuickswapExample(phaseActions, build.timing);
    if (!example.selectedId) return;
    finishAutoLayout(example.actions);
    setSelectedActionId(example.selectedId);
  }
  function exportConfig() {
    const payload = makeSavedState(build, rotations, selectedRotationId, phase);
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      }),
    );
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = '鸣潮循环配装.json';
    anchor.click();
    URL.revokeObjectURL(url);
  }
  async function importConfig(file?: File) {
    if (!file) return;
    const parsed = normalizeSavedState(JSON.parse(await file.text()));
    if (!parsed) throw new Error('配置格式不支持');
    setBuild(parsed.build);
    setRotations(parsed.rotations);
    setSelectedRotationId(parsed.selectedRotationId);
    setPhase(parsed.selectedPhase);
    setSelectedActionId(null);
    setAudit(null);
    setNotice('配置已导入');
  }
  function resetAll() {
    setBuild(copy(DEFAULT_BUILD));
    setRotations(copy(ROTATIONS));
    setSelectedRotationId('stable-3-iai');
    setPhase('stable');
    setSelectedActionId(null);
    setAudit(null);
    setResetOpen(false);
    setNotice('已恢复默认配装与循环轴');
  }

  return (
    <main className="calculator-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-icon">
            <Snowflake size={23} />
          </span>
          <div>
            <p className="eyebrow">WUTHERING WAVES / ROTATION LAB</p>
            <h1>鸣潮伤害计算器</h1>
          </div>
        </div>
        <div className="header-tools">
          <span className={`save-status ${saveError ? 'error' : ''}`}>
            <span />
            {saveError ? '保存失败，请导出备份' : '已自动保存到本机'}
          </span>
          <input
            ref={fileInput}
            className="hidden"
            type="file"
            accept="application/json,.json"
            aria-label="导入配置文件"
            onChange={(event) => {
              void importConfig(event.target.files?.[0]).catch(() =>
                setNotice('导入失败：请选择有效的计算器配置 JSON 文件'),
              );
              event.target.value = '';
            }}
          />
          <Button
            size="sm"
            variant="outline"
            onClick={() => fileInput.current?.click()}
          >
            <Upload />
            导入
          </Button>
          <Button size="sm" variant="outline" onClick={exportConfig}>
            <Download />
            导出
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="恢复默认配置"
            title="恢复默认配置"
            onClick={() => setResetOpen(true)}
          >
            <RotateCcw />
          </Button>
        </div>
      </header>
      {notice && (
        <output className="notice">
          <span>{notice}</span>
          <button aria-label="关闭提示" onClick={() => setNotice('')}>
            <X size={16} />
          </button>
        </output>
      )}
      <div className="workbench-layout">
        <TeamPanel
          build={build}
          result={result}
          onChange={setBuild}
          onConfigure={setConfigActor}
        />
        <section className="main-workspace">
          <div className="workspace-title">
            <div>
              <p className="eyebrow">TEAM SIMULATION</p>
              <h2>循环工作台</h2>
            </div>
            <span className="target-chip">
              Lv.100 目标 · {build.target.cost}C · 抗性20%
            </span>
          </div>
          <ResultMetrics result={result} />
          <div className="workspace-tabs main-tabs" aria-label="工作区">
            <button
              aria-pressed={view === 'timeline'}
              onClick={() => setView('timeline')}
            >
              <ListOrdered size={17} />
              循环编排
            </button>
            <button
              aria-pressed={view === 'analysis'}
              onClick={() => setView('analysis')}
            >
              <ChartNoAxesCombined size={17} />
              伤害分析
            </button>
            <button
              aria-pressed={view === 'settings'}
              onClick={() => setView('settings')}
            >
              <Settings2 size={17} />
              计算设置
            </button>
          </div>
          {view !== 'settings' && (
            <section className="phase-toolbar">
              <div className="segmented-control">
                <button
                  aria-pressed={phase === 'stable'}
                  onClick={() => {
                    setPhase('stable');
                    setSelectedActionId(null);
                    setExpandedHitId(null);
                  }}
                >
                  稳定循环
                </button>
                <button
                  aria-pressed={phase === 'startup'}
                  onClick={() => {
                    setPhase('startup');
                    setSelectedActionId(null);
                    setExpandedHitId(null);
                  }}
                >
                  首次启动
                </button>
              </div>
              <p>
                {phase === 'stable' ? '继承上一轮状态' : '从初始状态开始'}
                <span>
                  {' '}
                  · {phaseActions.length} 段动作 · {phaseCycleFrames}F
                </span>
              </p>
              <div className="phase-damage">
                <span>本轮期望</span>
                <strong>{number.format(phaseTotalExpected)}</strong>
              </div>
            </section>
          )}
          {view === 'timeline' && (
            <section className="editor-surface surface-card">
              <div className="editor-toolbar">
                <div>
                  <h3>{rotation.name}</h3>
                  <span className="quiet-label">
                    {rotation.sourceVersion} · 轴尾雪锈 {phaseSnowRustStacks}/3
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      finishAutoLayout(
                        reflowScheduledActions(phaseActions, build.timing),
                      )
                    }
                  >
                    自动排轴
                  </Button>
                  {phase === 'stable' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={applyQuickswapExample}
                    >
                      插入合轴示例
                    </Button>
                  )}
                </div>
              </div>
              <div className="rotation-editor">
                <SkillLibrary
                  team={build.team}
                  onAdd={(key) =>
                    addLibraryAction(
                      key,
                      selectedActionIndex >= 0
                        ? selectedActionIndex + 1
                        : phaseActions.length,
                    )
                  }
                  insertAfterSelected={selectedActionIndex >= 0}
                />
                <div className="timeline-panel">
                  <div className="section-heading">
                    <h3>动作时间轴</h3>
                    <span className="quiet-label">点击编辑 · 拖动排序</span>
                  </div>
                  {selectedAction &&
                    selectedActionDefinition &&
                    (() => {
                      const action = selectedActionDefinition;
                      const logicalHits = action.hits.map(
                        (hit) =>
                          selectedAction.startFrame +
                          Math.max(
                            0,
                            hit.offsetFrames - (action.timeStopFrames ?? 0),
                          ),
                      );
                      return (
                        <div className="selected-action-editor mb-3 space-y-3 rounded-lg border border-cyan-200/10 bg-cyan-200/[0.035] p-3 text-xs">
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="font-medium">{action.label}</span>
                            <Badge variant="outline">
                              {action.input ?? action.category ?? '动作'}
                            </Badge>
                            <Badge
                              variant="outline"
                              className={
                                action.canSwapOut
                                  ? 'border-emerald-300/25 text-emerald-200'
                                  : 'border-amber-300/25 text-amber-200'
                              }
                            >
                              {action.canSwapOut
                                ? action.swapBehavior === 'cancel'
                                  ? '允许切人·动作中断'
                                  : '允许切人'
                                : '释放全程锁定'}
                            </Badge>
                            <Label
                              htmlFor="action-frame"
                              className="text-muted-foreground"
                            >
                              手动起始帧
                            </Label>
                            <Input
                              id="action-frame"
                              className="h-8 w-24"
                              type="number"
                              value={selectedAction.startFrame}
                              onChange={(event) =>
                                updateActionFrame(
                                  selectedAction.id,
                                  Number(event.target.value),
                                )
                              }
                            />
                            <span className="text-muted-foreground">
                              占轴 {actionTimelineAdvance(action.key)}F /
                              后台或动作结束 {action.durationFrames}F /
                              操作命中：{logicalHits.join('、') || '无'}
                            </span>
                            {action.triggeredHits?.length ? (
                              <Badge variant="outline">
                                另有 {action.triggeredHits.length}{' '}
                                次自动被动伤害
                              </Badge>
                            ) : null}
                            {action.timeStopFrames && (
                              <Badge variant="outline">
                                时停 {action.timeStopFrames}F · 显示宽度≥
                                {action.visualMinFrames ?? 0}F
                              </Badge>
                            )}
                            <Button
                              variant="outline"
                              size="icon-sm"
                              aria-label="向上移动动作"
                              disabled={selectedActionIndex === 0}
                              onClick={() =>
                                finishAutoLayout(
                                  moveAndReflow(
                                    phaseActions,
                                    selectedAction.id,
                                    selectedActionIndex - 1,
                                    build.timing,
                                  ),
                                )
                              }
                            >
                              <ArrowUp />
                            </Button>
                            <Button
                              variant="outline"
                              size="icon-sm"
                              aria-label="向下移动动作"
                              disabled={
                                selectedActionIndex === phaseActions.length - 1
                              }
                              onClick={() =>
                                finishAutoLayout(
                                  moveAndReflow(
                                    phaseActions,
                                    selectedAction.id,
                                    selectedActionIndex + 2,
                                    build.timing,
                                  ),
                                )
                              }
                            >
                              <ArrowDown />
                            </Button>
                            <Button
                              className="ml-auto"
                              size="icon-sm"
                              variant="ghost"
                              title="删除动作"
                              aria-label="删除动作"
                              onClick={removeSelectedAction}
                            >
                              <Trash2 />
                            </Button>
                          </div>
                          <div
                            className={`flex flex-wrap items-center gap-3 rounded-md border p-2 ${actionSwapOutAfter(selectedAction) != null ? 'border-violet-300/25 bg-violet-300/[0.045]' : 'border-white/7 bg-black/10'}`}
                          >
                            <span className="font-medium text-violet-100">
                              合轴切人
                            </span>
                            {action.canSwapOut ? (
                              <>
                                {actionSwapOutAfter(selectedAction) != null ? (
                                  <>
                                    <Label
                                      htmlFor="swap-out-after"
                                      className="text-muted-foreground"
                                    >
                                      动作开始后
                                    </Label>
                                    <Input
                                      id="swap-out-after"
                                      className="h-8 w-20"
                                      type="number"
                                      min={action.swapWindowStartFrame ?? 0}
                                      value={
                                        actionSwapOutAfter(selectedAction) ?? 0
                                      }
                                      onChange={(event) =>
                                        updateSelectedSwapOutAfter(
                                          Number(event.target.value),
                                        )
                                      }
                                    />
                                    <span className="text-muted-foreground">
                                      F 发出切人输入
                                    </span>
                                    {selectedSwapTransition &&
                                    selectedNextDefinition ? (
                                      <Badge
                                        variant="outline"
                                        className="border-violet-300/25 text-violet-100"
                                      >
                                        {
                                          ACTORS[selectedNextDefinition.actorId]
                                            .name
                                        }{' '}
                                        {selectedSwapTransition.nextStartFrame}F
                                        登场
                                      </Badge>
                                    ) : (
                                      <span className="text-xs text-amber-200/80">
                                        下一段仍是同角色，当前切人设置暂不生效。
                                      </span>
                                    )}
                                    {selectedSwapSaving > 0 ? (
                                      <Badge
                                        variant="outline"
                                        className="border-emerald-300/25 text-emerald-200"
                                      >
                                        相对不脱手节约 {selectedSwapSaving}F /{' '}
                                        {(selectedSwapSaving / 60).toFixed(2)}s
                                      </Badge>
                                    ) : null}
                                    {selectedSwapTransition &&
                                    selectedSwapTransition.nextStartFrame >
                                      selectedSwapTransition.baseReadyAt ? (
                                      <Badge
                                        variant="outline"
                                        className="border-amber-300/25 text-amber-100"
                                      >
                                        受该角色续招/切回限制，延后{' '}
                                        {selectedSwapTransition.nextStartFrame -
                                          selectedSwapTransition.baseReadyAt}
                                        F
                                      </Badge>
                                    ) : null}
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      onClick={() =>
                                        toggleSelectedSwapOut(false)
                                      }
                                    >
                                      取消合轴切人
                                    </Button>
                                  </>
                                ) : (
                                  <>
                                    <span className="text-muted-foreground">
                                      {action.swapBehavior === 'cancel'
                                        ? '可以切人，但切人会立即中断本动作与后续命中。'
                                        : '切走后本动作继续在后台完成；下一位角色只受切人过渡、自己的续招时间与切回 CD 限制。'}
                                    </span>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={() =>
                                        toggleSelectedSwapOut(true)
                                      }
                                    >
                                      启用合轴切人
                                    </Button>
                                  </>
                                )}
                              </>
                            ) : (
                              <span className="text-amber-200/80">
                                动作表/动作说明标记为释放全过程不可切人，不能启用合轴。
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                  <VerticalTimeline
                    actions={phaseActions}
                    actionAudits={phaseActionAudits}
                    invalidActionIds={phaseInvalidActionIds}
                    selectedActionId={selectedActionId}
                    onSelect={(id) =>
                      setSelectedActionId((previous) =>
                        previous === id ? null : id,
                      )
                    }
                    onDropAt={dropActionAt}
                  />
                  {phaseActions.length === 0 && (
                    <div className="empty-state">
                      <ListOrdered size={24} />
                      <strong>从第一个动作开始</strong>
                      <p>点击左侧技能，将动作加入当前轴。</p>
                    </div>
                  )}
                  <div
                    className={`validation-summary ${phaseInvalidActionIds.length ? 'has-issues' : ''}`}
                  >
                    {phaseInvalidActionIds.length ? (
                      <>
                        <AlertTriangle size={16} />
                        <span>
                          {phaseInvalidActionIds.length}{' '}
                          段动作存在资源问题，展开资源明细查看原因
                        </span>
                      </>
                    ) : (
                      <>
                        <Check size={16} />
                        <span>当前轴资源与命中帧校验通过</span>
                      </>
                    )}
                  </div>
                  <ResourceAuditTable
                    audits={phaseActionAudits}
                    resourceStart={phaseResourceStart}
                    resourceEnd={phaseResourceEnd}
                    onSelect={setSelectedActionId}
                  />
                  {result.issues.length > 0 && (
                    <details className="issue-details">
                      <summary>查看计算提示（{result.issues.length}）</summary>
                      {result.issues.map((issue) => (
                        <p
                          key={issue.code}
                          className={
                            issue.level === 'error'
                              ? 'text-red-200'
                              : 'text-amber-200'
                          }
                        >
                          {issue.message}
                        </p>
                      ))}
                    </details>
                  )}
                </div>
              </div>
            </section>
          )}
          {view === 'analysis' && (
            <div className="analysis-workspace">
              <DamageDistribution hits={phaseHits} total={phaseTotalExpected} />
              <section className="audit-surface surface-card">
                <div className="section-heading">
                  <div>
                    <p className="eyebrow">HIT-BY-HIT ANALYSIS</p>
                    <h2>分段伤害明细</h2>
                  </div>
                  <span className="quiet-label">
                    {phaseSegments.length} 段 · {phaseHits.length} 次伤害
                  </span>
                </div>
                <p className="quiet-label mb-4">
                  展开动作查看直伤、效应与附加伤害，再查看每次命中的乘区和生效增益。
                </p>
                <SegmentAuditList
                  segments={phaseSegments}
                  expandedHitId={expandedHitId}
                  setExpandedHitId={setExpandedHitId}
                  setAudit={setAudit}
                />
              </section>
            </div>
          )}
          {view === 'settings' && (
            <CalculationSettings build={build} onChange={setBuild} />
          )}
          <footer className="workspace-footer">
            <span>同人计算工具 · 角色 Lv.90 / 技能 Lv.10</span>
            <button onClick={() => setView('settings')}>
              数据来源与计算口径 <span>↗</span>
            </button>
          </footer>
        </section>
      </div>
      {configActor && (
        <ActorConfigDialog
          key={configActor}
          actorId={configActor}
          build={build}
          setBuild={setBuild}
          onClose={() => setConfigActor(null)}
        />
      )}
      <AuditDialog audit={audit} onClose={() => setAudit(null)} />
      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>恢复默认配置？</DialogTitle>
            <DialogDescription>
              当前配装与两条编辑轴将恢复为默认值。需要保留时，请先导出配置。
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setResetOpen(false)}>
              取消
            </Button>
            <Button onClick={resetAll}>恢复默认</Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
