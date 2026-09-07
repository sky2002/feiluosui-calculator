import type { ActorId } from '../data/characters';
import type { WeaponId } from '../data/weapons';
export type { ActorId, WeaponId };
export type TeamSlots = [ActorId, ActorId, ActorId];
export type RotationId = 'stable-3-iai';
export type DamageClass = 'direct' | 'frostbite' | 'harmony';
export type EffectKind = 'buff' | 'debuff';
export type ResonanceChain = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type WeaponRank = 1 | 2 | 3 | 4 | 5;
export type HiyukiLiberationPoints = 0 | 1 | 2 | 3;
export type DamageTag =
  | 'normal'
  | 'heavy'
  | 'skill'
  | 'liberation'
  | 'intro'
  | 'echo'
  | 'harmony'
  | 'frostbite';

export type MainStatId =
  | 'critRate'
  | 'critDamage'
  | 'healingBonus'
  | 'glacioDamage'
  | 'energyRegen'
  | 'attackPct'
  | 'hpPct';

export type SubstatId =
  | 'flat_hp'
  | 'flat_attack'
  | 'flat_defense'
  | 'hp_bonus'
  | 'attack_bonus'
  | 'defense_bonus'
  | 'resonance_skill_damage_bonus'
  | 'normal_attack_damage_bonus'
  | 'heavy_attack_damage_bonus'
  | 'resonance_liberation_damage_bonus'
  | 'critical_rate'
  | 'critical_damage'
  | 'resonance_efficiency';

export interface SubstatRoll {
  id: SubstatId;
  value: number;
}

export interface EchoPieceConfig {
  id: string;
  cost: 1 | 3 | 4;
  mainStat: MainStatId;
  substats: SubstatRoll[];
}

export interface ActorBuild {
  actorId: ActorId;
  level: 90;
  skillLevel: 10;
  chain: ResonanceChain;
  weaponId: WeaponId;
  weaponRank: WeaponRank;
  /** 预求我身·归刃本次选择消耗的锻雪点数；仅绯雪使用。 */
  hiyukiLiberationPoints?: HiyukiLiberationPoints;
  echoes: EchoPieceConfig[];
}

export interface BuildConfig {
  schemaVersion: 1;
  team: TeamSlots;
  actors: Record<ActorId, ActorBuild>;
  target: {
    level: 100;
    defense: 1592;
    resistance: 0.2;
    /** 敌人规格/COST，不是角色装备的声骸 COST。常规 Boss 拉表固定为 4C。 */
    cost: 1 | 3 | 4;
    /** prop!AD 的 WeaknessBuildUpMax，10000 表示 1.0 倍。 */
    weaknessValue: number;
  };
  timing: {
    fps: 60;
    swapLockFrames: number;
    sameActorReturnCdFrames: number;
    safeCancelMarginFrames: number;
  };
}

export interface HitDefinition {
  id: string;
  label: string;
  offsetFrames: number;
  mv: number;
  damageClass: DamageClass;
  tag: DamageTag;
  canCrit: boolean;
  frostApplications?: number;
  consumesFrostStacks?: number;
  defIgnore?: number;
  scaleStat?: 'attack' | 'hp';
}

export interface ActionDefinition {
  key: string;
  actorId: ActorId;
  label: string;
  input?: string;
  category?: 'normal' | 'skill' | 'liberation' | 'intro' | 'outro' | 'echo' | 'harmony' | 'utility';
  durationFrames: number;
  deriveFrame: number;
  /** 是否接受切人指令。只按动作备注中的禁切规则判断，不能用 P 列“可脱手”代替。 */
  canSwapOut: boolean;
  /** 动作开始后最早允许切人的战斗轴帧；未填写表示指令发出后即可切走。 */
  swapWindowStartFrame?: number;
  /** 少数动作切人时会被强制中断；默认值 continue 表示角色离场后仍演完动作。 */
  swapBehavior?: 'continue' | 'cancel';
  timeStopFrames?: number;
  visualMinFrames?: number;
  /** 玩家轴上占用的墙钟帧。召唤型声骸为0，但召唤物命中仍按 hit offset 结算。 */
  timelineCostFrames?: number;
  cooldownFrames?: number;
  requirements?: ResourceRequirement;
  resourceChanges?: ResourceChange[];
  hits: HitDefinition[];
  /** 自动触发的被动伤害，不计入玩家操作段的 hit 数。 */
  triggeredHits?: HitDefinition[];
  resourceNotes?: string;
  source?: string;
}

export interface ScheduledAction {
  id: string;
  actionKey: string;
  startFrame: number;
  /**
   * 在本动作开始多少战斗轴帧后发出切人输入。仅当动作允许切人时生效；
   * 默认离场后动作继续到 durationFrames；swapBehavior=cancel 的例外动作会在切人时中断。
   */
  swapOutAfterFrames?: number;
}

export interface ResourceVector {
  resonanceEnergy: number;
  concerto: number;
  forte1: number;
  forte2: number;
  forte3: number;
  forte4: number;
}

export interface ResourceChange extends Partial<ResourceVector> {
  frameOffset: number;
  label: string;
}

export interface ResourceRequirement extends Partial<ResourceVector> {
  requiresOutro?: boolean;
  requiresPreviousAction?: string;
}

export interface EffectModifier {
  multiplierBonus?: number;
  attackPct?: number;
  hpPct?: number;
  damageBonus?: number;
  amplify?: number;
  critRate?: number;
  critDamage?: number;
  resistanceShred?: number;
  defIgnore?: number;
  frostAmplify?: number;
  harmonyAmplify?: number;
  defReduction?: number;
  independent?: number;
}

export interface EffectRule {
  /** 此预设规则只在来源角色装备指定武器时生效。 */
  requiredWeaponId?: WeaponId;
  id: string;
  label: string;
  sourceActorId: ActorId;
  kind: EffectKind;
  triggerActionKey: string;
  triggerOccurrence?: number;
  startOffsetFrames: number;
  durationFrames: number;
  targetActors: ActorId[] | 'team';
  requiredActiveActorId?: ActorId;
  damageClasses?: DamageClass[];
  tags?: DamageTag[];
  modifier: EffectModifier;
  source: string;
}

export interface RotationPreset {
  id: RotationId;
  name: string;
  shortName: string;
  description: string;
  cycleFrames: number;
  startupCycleFrames: number;
  sourceUrl: string;
  sourceVersion: string;
  actions: ScheduledAction[];
  startupActions: ScheduledAction[];
  effectRules: EffectRule[];
}

export interface ActiveEffect {
  /** 武器触发效果从实际上一轮的尾部继承。 */
  carryAcrossCycle?: boolean;
  /** 同名武器效果按组取最高值，不因佩戴者不同而叠加。 */
  stackingKey?: string;
  stackingValue?: number;
  id: string;
  label: string;
  sourceActorId: ActorId;
  kind: EffectKind;
  startFrame: number;
  endFrame: number;
  targetActors: ActorId[] | 'team';
  requiredActiveActorId?: ActorId;
  damageClasses?: DamageClass[];
  tags?: DamageTag[];
  modifier: EffectModifier;
  source: string;
  /** 编队期间不会自然结束，例如绯雪雪锈。 */
  permanent?: boolean;
  /** 该效果已经计入面板，只用于逐命中来源审计，避免重复计算。 */
  auditOnly?: boolean;
}

export interface ActorPanel {
  baseAttack: number;
  baseHp: number;
  attackPct: number;
  hpPct: number;
  flatAttack: number;
  flatHp: number;
  attack: number;
  hp: number;
  critRate: number;
  critDamage: number;
  energyRegen: number;
  glacioDamage: number;
  normalDamage: number;
  heavyDamage: number;
  skillDamage: number;
  liberationDamage: number;
  echoDamage: number;
  healingBonus: number;
  breakdown: PanelStatBreakdown;
}

export interface FormulaSourceItem {
  id: string;
  label: string;
  source: string;
  value: number;
  unit: 'flat' | 'percent' | 'multiplier';
}

export interface PanelStatBreakdown {
  baseAttack: FormulaSourceItem[];
  attackPct: FormulaSourceItem[];
  flatAttack: FormulaSourceItem[];
  baseHp: FormulaSourceItem[];
  hpPct: FormulaSourceItem[];
  flatHp: FormulaSourceItem[];
  critRate: FormulaSourceItem[];
  critDamage: FormulaSourceItem[];
  glacioDamage: FormulaSourceItem[];
  normalDamage: FormulaSourceItem[];
  heavyDamage: FormulaSourceItem[];
  skillDamage: FormulaSourceItem[];
  liberationDamage: FormulaSourceItem[];
  echoDamage: FormulaSourceItem[];
}

export interface HitAudit {
  hitId: string;
  actionId: string;
  frame: number;
  actorId: ActorId;
  actorName: string;
  actionName: string;
  hitLabel: string;
  damageClass: DamageClass;
  tag: DamageTag;
  mv: number;
  scaler: number;
  baseDamage: number;
  damageBonusMultiplier: number;
  amplifyMultiplier: number;
  defenseMultiplier: number;
  resistanceMultiplier: number;
  critRate: number;
  critDamage: number;
  normalDamage: number;
  critDamageValue: number;
  expectedDamage: number;
  activeEffects: string[];
  activeBuffs: string[];
  activeDebuffs: string[];
  buffDetails: BuffAuditDetail[];
  debuffDetails: BuffAuditDetail[];
  formulaParts: FormulaPart[];
  frostCap: number;
  frostStacksBefore: number;
  frostStacksAfter: number;
  snowRustStacks: number;
  source: string;
  /** 在分段审计中的归类；不能只凭 damageClass 推断，因为队友协同也可能造成霜渐伤害。 */
  auditCategory: DamageAuditCategory;
  /** 产生本次伤害的可读来源，例如“动作原生伤害”“洛瑟菈·胶卷协同”。 */
  sourceGroup: string;
  /** 延迟与协同事件仍归入最初触发它的玩家操作段。 */
  triggerSourceSegmentId: string;
  parentHitId?: string;
}

export type DamageAuditCategory = 'direct' | 'effect' | 'additional';

export type TriggerAuditKind = 'entry' | 'heal' | 'status' | 'resource' | 'consume';

export interface TriggerAudit {
  id: string;
  actionId: string;
  frame: number;
  actorId: ActorId;
  actorName: string;
  kind: TriggerAuditKind;
  label: string;
  detail: string;
}

export interface DamageAuditSourceGroup {
  id: string;
  label: string;
  actorId: ActorId;
  actorName: string;
  hits: HitAudit[];
  totalNormal: number;
  totalCrit: number;
  totalExpected: number;
  formulaParts: FormulaPart[];
}

export interface DamageAuditGroup {
  category: DamageAuditCategory;
  label: string;
  hits: HitAudit[];
  sources: DamageAuditSourceGroup[];
  totalNormal: number;
  totalCrit: number;
  totalExpected: number;
  formulaParts: FormulaPart[];
}

export interface DamageSegmentAudit {
  actionId: string;
  actionKey: string;
  actorId: ActorId;
  actorName: string;
  actionName: string;
  startFrame: number;
  endFrame: number;
  hitCount: number;
  totalNormal: number;
  totalCrit: number;
  totalExpected: number;
  formulaParts: FormulaPart[];
  groups: DamageAuditGroup[];
  triggers: TriggerAudit[];
  frostStacksAtStart: number;
  frostStacksAtEnd: number;
  frostApplied: number;
  frostConsumed: number;
  effectStackChanges: EffectStackAudit[];
}

export interface EffectStackAudit {
  id: string;
  actionId: string;
  frame: number;
  actorId: ActorId;
  actorName: string;
  label: string;
  before: number;
  after: number;
  delta: number;
  cap: number;
  detail: string;
}

export type FormulaZone =
  | '缩放属性'
  | '技能倍率'
  | '增伤区'
  | '加深区'
  | '暴击区'
  | '独立乘区'
  | '等级基值'
  | '目标COST档'
  | '目标Weakness'
  | '破坏动作系数'
  | '谐破增幅'
  | '防御区'
  | '抗性区';

export interface FormulaPart {
  zone: FormulaZone;
  value: number;
  expression: string;
  breakdown?: Array<{
    label: string;
    subtotal?: number;
    expression?: string;
    items: FormulaSourceItem[];
  }>;
  aggregated?: boolean;
}

export interface BuffAuditDetail {
  id: string;
  label: string;
  source: string;
  sourceActorId: ActorId;
  sourceActorName: string;
  kind: EffectKind;
  permanent: boolean;
  remainingFrames: number;
  remainingSeconds: number;
  impacts: Array<{ zone: FormulaZone; stat: string; value: number }>;
}

export interface ActionResourceAudit {
  actionId: string;
  actionKey: string;
  actorId: ActorId;
  actorName: string;
  actionName: string;
  startFrame: number;
  nextInputFrame: number;
  hitCount: number;
  before: ResourceVector;
  after: ResourceVector;
  teamBefore: Record<ActorId, ResourceVector>;
  teamAfter: Record<ActorId, ResourceVector>;
  changes: ResourceChange[];
  valid: boolean;
  issues: string[];
}

export interface ActorContribution {
  actorId: ActorId;
  directDamage: number;
  frostbiteDamage: number;
  harmonyDamage: number;
  expectedDamage: number;
  share: number;
}

export interface ValidationIssue {
  level: 'warning' | 'error';
  code: string;
  message: string;
}

export interface SimulationResult {
  rotationId: RotationId;
  rotationName: string;
  cycleFrames: number;
  cycleSeconds: number;
  totalNormal: number;
  totalCrit: number;
  totalExpected: number;
  startupTotalExpected: number;
  startupCycleFrames: number;
  startupCycleSeconds: number;
  stableTotalExpected: number;
  dpr: number;
  dps: number;
  frostbiteShare: number;
  buffCoverage: number;
  hits: HitAudit[];
  segments: DamageSegmentAudit[];
  triggerAudits: TriggerAudit[];
  effects: ActiveEffect[];
  /** 按当前链阶派生后的实际首次启动轴。 */
  startupActions: ScheduledAction[];
  startupHits: HitAudit[];
  startupSegments: DamageSegmentAudit[];
  startupTriggerAudits: TriggerAudit[];
  startupEffects: ActiveEffect[];
  contributions: ActorContribution[];
  panels: Record<ActorId, ActorPanel>;
  issues: ValidationIssue[];
  valid: boolean;
  resourceEnd: Record<ActorId, { resonanceEnergy: number; concerto: number; forte: string }>;
  resourceStartState: Record<ActorId, ResourceVector>;
  resourceEndState: Record<ActorId, ResourceVector>;
  startupResourceStartState: Record<ActorId, ResourceVector>;
  startupResourceEndState: Record<ActorId, ResourceVector>;
  actionAudits: ActionResourceAudit[];
  invalidActionIds: string[];
  startupActionAudits: ActionResourceAudit[];
  startupInvalidActionIds: string[];
  snowRustStacks: number;
  startupSnowRustStacks: number;
}

export interface RotationComparison {
  results: SimulationResult[];
  bestRotationId: RotationId | null;
}
