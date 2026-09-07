import type { ActionDefinition, ActorId, EffectRule, HiyukiLiberationPoints, RotationPreset, ScheduledAction } from '@/src/domain/types';
import { ADDITIONAL_ACTIONS } from '@/src/data/complete-actions';

const HIYUKI_LIBERATION_BASE_MV = 1.9881 + 7.9524;
const HIYUKI_LIBERATION_POINT_MV = 7.9524;

export function hiyukiLiberationTotalMv(points: HiyukiLiberationPoints) {
  return HIYUKI_LIBERATION_BASE_MV + HIYUKI_LIBERATION_POINT_MV * points;
}

export function hiyukiLiberationHitMv(hitId: string, points: HiyukiLiberationPoints) {
  const ratio = hitId === 'lib2a' ? 0.2 : hitId === 'lib2b' ? 0.8 : 0;
  return ratio ? Number((hiyukiLiberationTotalMv(points) * ratio).toFixed(4)) : null;
}

const hit = (
  id: string,
  label: string,
  offsetFrames: number,
  mv: number,
  tag: ActionDefinition['hits'][number]['tag'],
  options: Partial<ActionDefinition['hits'][number]> = {},
) => ({
  id,
  label,
  offsetFrames,
  mv,
  tag,
  damageClass: 'direct' as const,
  canCrit: true,
  ...options,
});

export const ACTIONS: Record<string, ActionDefinition> = {
  suisui_ba3: {
    key: 'suisui_ba3', actorId: 'suisui', label: '普攻·浣尘时第1至3段', durationFrames: 149, deriveFrame: 116, canSwapOut: true,
    hits: [hit('a1', '浣尘一段', 2, 0.6315, 'normal'), hit('a2-1', '浣尘二段1', 33, 0.61, 'normal'), hit('a2-2', '浣尘二段2', 50, 0.61, 'normal'), hit('a3-1', '浣尘三段1', 84, 0.418, 'normal'), hit('a3-2', '浣尘三段2', 91, 0.418, 'normal'), hit('a3-3', '浣尘三段终击', 103, 0.5574, 'normal')],
    resourceNotes: '回复水云息', source: '角色-女 / 穗穗动作块',
  },
  suisui_awaken: {
    key: 'suisui_awaken', actorId: 'suisui', label: '共鸣技能·醒春潮', input: 'E', category: 'skill', durationFrames: 378, deriveFrame: 72, canSwapOut: true,
    hits: [hit('awaken', '醒春潮', 60, 0.2863, 'skill', { scaleStat: 'hp', frostApplications: 1 })],
    requirements: { forte1: 120 }, resourceChanges: [{ frameOffset: 1, label: '进入濯雨时', forte1: -120, forte2: -600 }, { frameOffset: 60, label: '醒春潮命中', resonanceEnergy: 18, concerto: 27.6 }],
    resourceNotes: '消耗120水云息，进入濯雨时，附加霜渐', source: 'SkillId 1005702',
  },
  suisui_rain_ba3: {
    key: 'suisui_rain_ba3', actorId: 'suisui', label: '普攻·濯雨时第1至3段', durationFrames: 187, deriveFrame: 158, canSwapOut: true,
    hits: [
      ...[17, 21, 27, 30].map((frame, index) => hit(`r1-${index + 1}`, `濯雨一段${index + 1}`, frame, 0.1957, 'normal')),
      ...[53, 59, 60, 64, 67, 71, 75].map((frame, index) => hit(`r2-${index + 1}`, `濯雨二段${index + 1}`, frame, [0.3181, 0.1591, 0.1591, 0.1591, 0.1591, 0.3181, 0.3181][index], 'normal')),
      ...[103, 108, 112, 117, 121, 126, 130, 135, 139, 144, 148, 153].map((frame, index) => hit(`r3-${index + 1}`, `濯雨三段${index + 1}`, frame, 0.1376, 'normal')),
    ],
    resourceNotes: '回复约400芳菲信；第三段可合轴', source: 'SkillId 1005707',
  },
  suisui_rain_ba4: {
    key: 'suisui_rain_ba4', actorId: 'suisui', label: '普攻·濯雨时第4段', input: 'A', category: 'normal', durationFrames: 58, deriveFrame: 48, canSwapOut: true,
    hits: [hit('r4', '濯雨四段', 38, 1.5905, 'normal', { frostApplications: 1 })],
    resourceChanges: [{ frameOffset: 38, label: '命中回收', resonanceEnergy: 2.5, concerto: 8, forte2: 170 }],
    resourceNotes: '芳菲信达到600，附加霜渐', source: 'SkillId 1005707',
  },
  suisui_liberation: {
    key: 'suisui_liberation', actorId: 'suisui', label: '康衢之谣', input: 'R', category: 'liberation', durationFrames: 412, deriveFrame: 258, timeStopFrames: 257, visualMinFrames: 30, canSwapOut: true, swapWindowStartFrame: 1, cooldownFrames: 1500,
    hits: [],
    requirements: { resonanceEnergy: 175 }, resourceChanges: [{ frameOffset: 1, label: '释放共鸣解放', resonanceEnergy: -175, concerto: 20 }],
    resourceNotes: '耗能175，领域30秒，异常层数上限+3；栖霞饮露按R1-R5额外回复8-16协奏', source: 'SkillId 1005703 / 栖霞饮露精炼表',
  },
  suisui_outro: {
    key: 'suisui_outro', actorId: 'suisui', label: '延奏·渌水盈盈', input: '满协奏切人', category: 'outro', durationFrames: 24, deriveFrame: 1, canSwapOut: true, hits: [],
    requirements: { concerto: 100 }, resourceChanges: [{ frameOffset: 1, label: '触发延奏', concerto: -100, forte2: -600 }],
    resourceNotes: '消耗600芳菲信；全队加深25%；后台三次翾舞', source: 'SkillId 1005709',
  },
  lucilla_intro: {
    key: 'lucilla_intro', actorId: 'lucilla', label: '变奏技能·剪辑', input: '变奏切入', category: 'intro', durationFrames: 82, deriveFrame: 81, canSwapOut: true, swapWindowStartFrame: 81,
    hits: [hit('intro', '剪辑', 38, 0.9742, 'intro', { frostApplications: 1 })],
    requirements: { requiresOutro: true }, resourceChanges: [{ frameOffset: 1, label: '变奏切入', concerto: 10 }, { frameOffset: 38, label: '剪辑命中/100印象转2张照片', resonanceEnergy: 11.75, concerto: 4.13, forte1: 100, forte4: 2 }],
    resourceNotes: '印象+100，附加霜渐', source: 'SkillId 1005006',
  },
  lucilla_skill: {
    key: 'lucilla_skill', actorId: 'lucilla', label: '共鸣技能·追光（完美）', input: '长按E·完美松手', category: 'skill', durationFrames: 156, deriveFrame: 120, canSwapOut: true,
    hits: [
      hit('focus-1', '聚焦牵引1', 22, 0.1326, 'skill'), hit('focus-2', '聚焦牵引2', 28, 0.1326, 'skill'), hit('focus-3', '聚焦牵引3', 34, 0.1326, 'skill'),
      hit('track-1', '追光1', 70, 0.8235, 'skill'), hit('track-2', '追光2', 83, 0.8235, 'skill'),
      hit('track-3', '追光3', 114, 2.7448, 'skill', { frostApplications: 1 }), hit('track-4', '追光4', 156, 1.098, 'skill'),
    ],
    resourceChanges: [{ frameOffset: 54, label: '完美聚焦/50印象转1张照片', concerto: 20, forte1: 50, forte4: 1 }, { frameOffset: 114, label: '追光命中回收', resonanceEnergy: 27.9, concerto: 8.87 }],
    resourceNotes: '印象+50，协奏+20，冷凝抗性-8%', source: 'SkillId 1005002',
  },
  lucilla_liberation: {
    key: 'lucilla_liberation', actorId: 'lucilla', label: '历历在目', input: 'R', category: 'liberation', durationFrames: 266, deriveFrame: 36, timeStopFrames: 35, visualMinFrames: 30, canSwapOut: false, cooldownFrames: 1500,
    hits: [hit('memory', '历历在目', 204, 1.4274, 'normal')],
    requirements: { forte4: 3 }, resourceChanges: [{ frameOffset: 1, label: '消耗3张照片进入追忆', concerto: 20, forte2: 4, forte3: 1, forte4: -3 }],
    resourceNotes: '进入追忆；普攻伤害+30%', source: 'SkillId 1005003',
  },
  lucilla_memory_ba: {
    key: 'lucilla_memory_ba', actorId: 'lucilla', label: '溯念留形 → 断舍离', durationFrames: 250, deriveFrame: 238, canSwapOut: false,
    hits: [
      hit('m1-1', '溯念一段1', 30, 0.3064, 'normal'), hit('m1-2', '溯念一段2', 31, 0.4595, 'normal'),
      hit('m2-1', '溯念二段1', 72, 0.5977, 'normal'), hit('m2-2', '溯念二段2', 73, 0.8965, 'normal'),
      ...[118, 128, 138, 148, 158, 168, 178, 188].map((frame, index) => hit(`m3-${index + 1}`, `溯念三段${index + 1}`, frame, 0.5212, 'normal')),
      hit('forget1', '遗忘·照片1', 144, 2.8548, 'normal', { frostApplications: 1 }),
      hit('forget2', '遗忘·照片2', 167, 2.8548, 'normal', { frostApplications: 1 }),
      hit('forget3', '遗忘·照片3', 190, 2.8548, 'normal', { frostApplications: 1 }),
      hit('finish-1', '断舍离1', 220, 0.8481, 'normal'), hit('finish-2', '断舍离2', 226, 0.8481, 'normal'), hit('finish-3', '断舍离3', 232, 0.8481, 'normal'), hit('finish-final', '断舍离终击', 232, 5.9364, 'normal'),
    ],
    resourceNotes: '协奏充满；断舍离期间不可切人', source: 'SkillId 1005003/1005007',
  },
  lucilla_outro: {
    key: 'lucilla_outro', actorId: 'lucilla', label: '延奏·蒙太奇', input: '满协奏切人', category: 'outro', durationFrames: 24, deriveFrame: 1, canSwapOut: true, hits: [], requirements: { concerto: 100 }, resourceChanges: [{ frameOffset: 1, label: '触发延奏', concerto: -100 }],
    resourceNotes: '霜渐伤害加深60%，30秒', source: 'SkillId 1005009',
  },
  hiyuki_intro: {
    key: 'hiyuki_intro', actorId: 'hiyuki', label: '变奏·霜锋', input: '变奏切入', category: 'intro', durationFrames: 90, deriveFrame: 60, canSwapOut: true, swapWindowStartFrame: 60,
    hits: [hit('intro', '霜锋', 34, 1.5615, 'intro', { tag: 'liberation', frostApplications: 1 })],
    requirements: { requiresOutro: true }, resourceChanges: [{ frameOffset: 1, label: '变奏切入', concerto: 10, forte1: 200 }, { frameOffset: 38, label: '箭矢命中', resonanceEnergy: 10 }],
    resourceNotes: '心念+200，附加霜渐', source: 'SkillId 1005206',
  },
  hiyuki_liberation_1: {
    key: 'hiyuki_liberation_1', actorId: 'hiyuki', label: '预求我身·见心', input: 'R', category: 'liberation', durationFrames: 240, deriveFrame: 186, timeStopFrames: 240, visualMinFrames: 30, canSwapOut: true,
    hits: [hit('lib1', '见心', 210, 3.9762, 'liberation', { frostApplications: 4, consumesFrostStacks: 10 })],
    requirements: { requiresPreviousAction: 'hiyuki_cold_cluster' }, resourceChanges: [{ frameOffset: 1, label: '释放见心（不耗共鸣能量）', concerto: 20, forte1: 50, forte2: 3 }],
    resourceNotes: '需要心念充足；获得3武霜，进入预求身', source: 'SkillId 1005203 / 动作表第210帧命中、全局时停240帧',
  },
  hiyuki_3a: {
    key: 'hiyuki_3a', actorId: 'hiyuki', label: '普攻·预求身 3A', durationFrames: 142, deriveFrame: 118, canSwapOut: true,
    hits: [
      hit('p1', '预求一段', 10, 0.4927, 'liberation'),
      hit('p2-1', '预求二段1', 34, 0.4002, 'liberation'), hit('p2-2', '预求二段2', 48, 0.4002, 'liberation'),
      hit('p3-1', '预求三段1', 62, 0.2516, 'liberation'), hit('p3-2', '预求三段2', 68, 0.2516, 'liberation'),
      hit('p3-3', '预求三段3', 74, 0.2516, 'liberation'), hit('p3-4', '预求三段4', 80, 0.2516, 'liberation'),
      hit('p3-5', '预求三段终击', 110, 0.6708, 'liberation', { frostApplications: 1 }),
    ],
    resourceNotes: '回复寒意', source: 'SkillId 1005201',
  },
  hiyuki_dodge: {
    key: 'hiyuki_dodge', actorId: 'hiyuki', label: '闪避取消', input: '闪避', category: 'utility', durationFrames: 18, deriveFrame: 16, canSwapOut: true, hits: [],
    resourceNotes: '只作取消，不假设成功闪避', source: '动作表输入缓存',
  },
  hiyuki_skill_ground: {
    key: 'hiyuki_skill_ground', actorId: 'hiyuki', label: '霜罚·白玉切', input: 'E', category: 'skill', durationFrames: 120, deriveFrame: 35, canSwapOut: true,
    hits: [18, 23, 28, 33].map((frame, index) => hit(`skill-${index + 1}`, `白玉切${index + 1}`, frame, 0.6601, 'skill')), resourceChanges: [{ frameOffset: 18, label: '技能命中', resonanceEnergy: 10, concerto: 3, forte1: 75 }], resourceNotes: '第18F回复75寒意', source: 'SkillId 1005202 / 角色-女',
  },
  hiyuki_skill_air: {
    key: 'hiyuki_skill_air', actorId: 'hiyuki', label: '霜罚·落华', input: '空中E', category: 'skill', durationFrames: 90, deriveFrame: 36, canSwapOut: true,
    hits: [16, 20, 24, 28, 32].map((frame, index) => hit(`skill-${index + 1}`, `落华${index + 1}`, frame, 0.6402, 'skill')), resourceChanges: [{ frameOffset: 16, label: '技能命中', resonanceEnergy: 10.3, concerto: 3.65, forte1: 75 }], resourceNotes: '第16F回复75寒意', source: 'SkillId 1005202 / 角色-女',
  },
  hiyuki_iai: {
    key: 'hiyuki_iai', actorId: 'hiyuki', label: '普攻·居合', input: '长按A→松开', category: 'normal', durationFrames: 60, deriveFrame: 39, canSwapOut: true,
    hits: [hit('iai-main', '居合·初斩', 1, 2.8382, 'liberation', { frostApplications: 3, consumesFrostStacks: 10 }), ...[15, 20, 25, 30].map((frame, index) => hit(`iai-${index + 1}`, `居合·追斩${index + 1}`, frame, 0.4731, 'liberation'))],
    requirements: { forte1: 100, forte2: 1 }, resourceChanges: [{ frameOffset: 1, label: '居合消耗/转化', forte1: -100, forte2: -1, forte3: 1 }, { frameOffset: 30, label: '命中回收', resonanceEnergy: 1.88, concerto: 3.59 }],
    resourceNotes: '寒意-100，武霜-1，淬寒+1', source: 'SkillId 1005207 / 动作约60帧',
  },
  hiyuki_heavy_frost: {
    key: 'hiyuki_heavy_frost', actorId: 'hiyuki', label: '重击·枯霜·预求身', input: '长按A', category: 'normal', durationFrames: 150, deriveFrame: 150, timeStopFrames: 150, visualMinFrames: 30, canSwapOut: false,
    hits: [...[10, 17, 24, 31, 38, 45, 52, 59].map((frame, index) => hit(`heavy-${index + 1}`, `枯霜·连斩${index + 1}`, frame, 0.1541, 'liberation')), hit('heavy-final', '枯霜·终斩', 132, 4.9305, 'liberation', { frostApplications: 1 })],
    requirements: { forte3: 3 }, resourceChanges: [{ frameOffset: 1, label: '消耗3层淬寒', forte3: -3, concerto: 10 }, { frameOffset: 132, label: '获得1点锻雪·归刃', resonanceEnergy: 8, forte4: 1 }],
    resourceNotes: '消耗3层淬寒，获得1点锻雪；整段停战斗计时，编辑轴按1F占用显示', source: 'SkillId 1005201 / 3.6.4动作表派生150F / 社区实战确认整段停表',
  },
  hiyuki_liberation_2: {
    key: 'hiyuki_liberation_2', actorId: 'hiyuki', label: '预求我身·归刃', input: '再次R', category: 'liberation', durationFrames: 360, deriveFrame: 270, timeStopFrames: 269, visualMinFrames: 30, canSwapOut: true, cooldownFrames: 1500,
    hits: [hit('lib2a', '归刃·初斩（1锻雪）', 216, 3.5786, 'liberation'), hit('lib2b', '归刃·主斩（1锻雪）', 270, 14.3143, 'liberation')],
    requirements: { resonanceEnergy: 125, forte4: 1 }, resourceChanges: [{ frameOffset: 1, label: '归刃消耗1点锻雪', resonanceEnergy: -125, concerto: 20, forte1: -300, forte3: -3, forte4: -1 }],
    resourceNotes: '按用户选择以0-3点锻雪结算伤害，退出预求身；资源不足仍保留该档位伤害预览', source: 'SkillId 1005203：10级基础198.81%+795.24%，每点锻雪总倍率+795.24%',
  },
  suisui_normal_a1: {
    key: 'suisui_normal_a1', actorId: 'suisui', label: '普攻·浣尘时第1段', input: 'A', category: 'normal',
    durationFrames: 54, deriveFrame: 24, canSwapOut: true,
    hits: [hit('a1', '普攻1（1 hit）', 2, 0.6315, 'normal')],
    resourceChanges: [{ frameOffset: 2, label: '命中回收', resonanceEnergy: 1, concerto: 3.18, forte1: 24 }],
    source: '角色-女!穗穗 常态普攻1 / SkillId 1005701',
  },
  suisui_normal_a2: {
    key: 'suisui_normal_a2', actorId: 'suisui', label: '普攻·浣尘时第2段', input: 'A', category: 'normal',
    durationFrames: 74, deriveFrame: 44, canSwapOut: true,
    hits: [hit('a2-1', '普攻2·第1 hit', 9, 0.61, 'normal'), hit('a2-2', '普攻2·第2 hit', 26, 0.61, 'normal')],
    resourceChanges: [{ frameOffset: 26, label: '两次命中合计', resonanceEnergy: 1.92, concerto: 6.14, forte1: 46 }],
    source: '角色-女!穗穗 常态普攻2 / SkillId 1005701',
  },
  suisui_normal_a3: {
    key: 'suisui_normal_a3', actorId: 'suisui', label: '普攻·浣尘时第3段', input: 'A', category: 'normal',
    durationFrames: 81, deriveFrame: 48, canSwapOut: true,
    hits: [hit('a3-1', '普攻3·第1 hit', 16, 0.418, 'normal'), hit('a3-2', '普攻3·第2 hit', 23, 0.418, 'normal'), hit('a3-3', '普攻3·第3 hit', 35, 0.5574, 'normal')],
    resourceChanges: [{ frameOffset: 35, label: '三次命中合计', resonanceEnergy: 2.2, concerto: 7.03, forte1: 53 }],
    source: '角色-女!穗穗 常态普攻3 / SkillId 1005701',
  },
  suisui_rain_a1: {
    key: 'suisui_rain_a1', actorId: 'suisui', label: '普攻·濯雨时第1段', input: 'A', category: 'normal',
    durationFrames: 55, deriveFrame: 30, canSwapOut: true,
    hits: [17, 21, 27, 30].map((frame, index) => hit(`r1-${index + 1}`, `普攻1·第${index + 1} hit`, frame, 0.1957, 'normal')),
    resourceChanges: [{ frameOffset: 30, label: '四次命中合计', resonanceEnergy: 1.24, concerto: 3.96, forte2: 84 }],
    source: '角色-女!穗穗 强化普攻1 / SkillId 1005707',
  },
  suisui_rain_a2: {
    key: 'suisui_rain_a2', actorId: 'suisui', label: '普攻·濯雨时第2段', input: 'A', category: 'normal',
    durationFrames: 84, deriveFrame: 62, canSwapOut: true,
    hits: [23, 29, 30, 34, 37, 41, 45].map((frame, index) => hit(`r2-${index + 1}`, `普攻2·第${index + 1} hit`, frame, [0.3181, 0.1591, 0.1591, 0.1591, 0.1591, 0.3181, 0.3181][index], 'normal')),
    resourceChanges: [{ frameOffset: 45, label: '动作表缓存合计', resonanceEnergy: 2.5, concerto: 8, forte2: 170 }],
    source: '角色-女!穗穗 强化普攻2 / SkillId 1005707',
  },
  suisui_rain_a3: {
    key: 'suisui_rain_a3', actorId: 'suisui', label: '普攻·濯雨时第3段', input: 'A', category: 'normal',
    durationFrames: 95, deriveFrame: 66, canSwapOut: true,
    hits: [11, 16, 20, 25, 29, 34, 38, 43, 47, 52, 56, 61].map((frame, index) => hit(`r3-${index + 1}`, `普攻3·第${index + 1} hit`, frame, 0.1376, 'normal')),
    resourceChanges: [{ frameOffset: 61, label: '十二次命中合计', resonanceEnergy: 2.64, concerto: 8.4, forte2: 180 }],
    source: '角色-女!穗穗 强化普攻3 / SkillId 1005707',
  },
  suisui_rain_skill: {
    key: 'suisui_rain_skill', actorId: 'suisui', label: '共鸣技能·濯雨时', input: 'E', category: 'skill',
    durationFrames: 107, deriveFrame: 88, canSwapOut: true,
    hits: [25, 30, 35, 40, 45, 50].map((frame, index) => hit(`e2-${index + 1}`, `濯雨时·持续攻击${index + 1}`, frame, 0.1193, 'skill'))
      .concat(hit('e2-final', '濯雨时·终击', 57, 0.7158, 'skill')),
    resourceChanges: [{ frameOffset: 36, label: '前台施放回复芳菲信', forte2: 100 }, { frameOffset: 57, label: '技能命中合计', resonanceEnergy: 2.27, concerto: 7.2 }],
    resourceNotes: '前台施放回复100芳菲信；3链会获得点翠，直出第4段时追加资源',
    source: 'SkillId 1005702；动作表 E2-濯雨时 3653:3655',
  },
  suisui_echo: {
    key: 'suisui_echo', actorId: 'suisui', label: '声骸·封庭械囿', input: 'Q', category: 'echo',
    durationFrames: 48, deriveFrame: 48, timelineCostFrames: 0, canSwapOut: true, cooldownFrames: 1200,
    hits: [hit('echo', '封庭械囿·猛击', 34, 2.376, 'echo')],
    resourceChanges: [{ frameOffset: 34, label: '声骸命中', resonanceEnergy: 3.3 }],
    source: '声骸!539 / encore Echo 6000216',
  },
  suisui_intro: {
    key: 'suisui_intro', actorId: 'suisui', label: '变奏·泠泠漱玉声', input: '变奏切入', category: 'intro',
    durationFrames: 111, deriveFrame: 72, canSwapOut: true, swapWindowStartFrame: 60,
    hits: [hit('intro', '变奏命中', 60, 0.2863, 'intro', { scaleStat: 'hp', frostApplications: 1 })],
    requirements: { requiresOutro: true }, resourceChanges: [{ frameOffset: 1, label: '变奏切入', concerto: 10, forte1: -120, forte2: -600 }, { frameOffset: 60, label: '命中与近水纳天光', resonanceEnergy: 23, concerto: 27.6 }],
    source: '角色-女!3667:3673 / SkillId 1005706',
  },
  lucilla_enhanced_a1: {
    key: 'lucilla_enhanced_a1', actorId: 'lucilla', label: '普攻·溯念留形第1段', input: 'A', category: 'normal', durationFrames: 50, deriveFrame: 26, canSwapOut: true,
    hits: [hit('a1-1', '普攻1·第1 hit', 8, 0.3064, 'normal'), hit('a1-2', '普攻1·第2 hit', 18, 0.4595, 'normal')],
    resourceChanges: [{ frameOffset: 18, label: '两次命中合计', resonanceEnergy: 1.08, concerto: 2.07 }], source: '角色-女!洛瑟菈 强化A1 / SkillId 1005003',
  },
  lucilla_enhanced_a2: {
    key: 'lucilla_enhanced_a2', actorId: 'lucilla', label: '普攻·溯念留形第2段', input: 'A', category: 'normal', durationFrames: 54, deriveFrame: 50, canSwapOut: true,
    hits: [hit('a2-1', '普攻2·第1 hit', 10, 0.5977, 'normal'), hit('a2-2', '普攻2·第2 hit', 27, 0.8965, 'normal')],
    resourceChanges: [{ frameOffset: 27, label: '两次命中合计', resonanceEnergy: 2.1, concerto: 4.02 }], source: '角色-女!洛瑟菈 强化A2 / SkillId 1005003',
  },
  lucilla_enhanced_a3: {
    key: 'lucilla_enhanced_a3', actorId: 'lucilla', label: '溯念留形·长按普攻', input: '长按A', category: 'normal', durationFrames: 122, deriveFrame: 122, canSwapOut: true, swapBehavior: 'cancel',
    hits: [34, 46, 58, 70, 82, 94, 106, 118].map((frame, index) => hit(`stream-${index + 1}`, `普攻·溯念留形第三段·第${index + 1} hit`, frame, 0.5212, 'normal')),
    triggeredHits: [
      hit('forget-1', '共鸣回路·遗忘1', 20, 2.8548, 'normal', { frostApplications: 1 }),
      hit('forget-2', '共鸣回路·遗忘2', 49, 2.8548, 'normal', { frostApplications: 1 }),
      hit('forget-3', '共鸣回路·遗忘3', 80, 2.8548, 'normal', { frostApplications: 1 }),
    ],
    requirements: { forte1: 150 }, resourceChanges: [{ frameOffset: 80, label: '消耗3次印象/胶卷+6', forte1: -150, forte2: 6, concerto: 3.03 }], source: '角色-女!洛瑟菈 强化A3 / SkillId 1005003',
  },
  lucilla_enhanced_a4: {
    key: 'lucilla_enhanced_a4', actorId: 'lucilla', label: '断舍离', input: 'A', category: 'normal', durationFrames: 72, deriveFrame: 58, canSwapOut: true, swapWindowStartFrame: 60,
    hits: [hit('f1', '断舍离·第1 hit', 19, 0.8481, 'normal'), hit('f2', '断舍离·第2 hit', 31, 0.8481, 'normal'), hit('f3', '断舍离·第3 hit', 43, 0.8481, 'normal'), hit('final', '断舍离·终击', 54, 5.9364, 'normal')],
    resourceChanges: [{ frameOffset: 54, label: '终击回收', resonanceEnergy: 3.36, concerto: 27.88 }], source: '角色-女!洛瑟菈 强化A4 / SkillId 1005003',
  },
  lucilla_echo: {
    key: 'lucilla_echo', actorId: 'lucilla', label: '声骸·格洛犸图', input: 'Q', category: 'echo', durationFrames: 60, deriveFrame: 36, timelineCostFrames: 0, canSwapOut: true, cooldownFrames: 1200,
    hits: [hit('echo', '格洛犸图', 36, 2.736, 'echo')], resourceNotes: '本地工作簿缺释放帧；36F为可编辑暂定点', source: 'encore Echo 6000195（倍率）/ 帧数待社区实测',
  },
  hiyuki_normal_a1: {
    key: 'hiyuki_normal_a1', actorId: 'hiyuki', label: '普攻·常世身第1段', input: 'A', category: 'normal', durationFrames: 50, deriveFrame: 30, canSwapOut: true,
    hits: [hit('a1-1', '普攻1·第1 hit', 10, 0.3772, 'normal'), hit('a1-2', '普攻1·第2 hit', 24, 0.3772, 'normal')],
    resourceChanges: [{ frameOffset: 24, label: '两次命中合计', resonanceEnergy: 1.28, concerto: 2.44 }], source: '角色-女!886:887 / SkillId 1005201',
  },
  hiyuki_normal_a3: {
    key: 'hiyuki_normal_a3', actorId: 'hiyuki', label: '普攻·常世身第3段', input: 'A3', category: 'normal', durationFrames: 80, deriveFrame: 48, canSwapOut: true,
    hits: [...[9, 15, 21, 27, 33].map((frame, index) => hit(`slash-${index + 1}`, `普攻3·连斩${index + 1}`, frame, 0.0492, 'normal')), hit('final', '普攻3·终段', 38, 0.9837, 'normal', { frostApplications: 1 })],
    resourceChanges: [{ frameOffset: 38, label: '普攻3命中/回复心念', resonanceEnergy: 2.12, concerto: 3.99, forte1: 100 }],
    resourceNotes: '“A2A3后切回”合轴实战校正：A3起手后允许切人；动作表伤害子项仍保留原始脱手标记口径。',
    source: '角色-女!890:892 / 已确认合轴实战 / SkillId 1005201',
  },
  hiyuki_cold_cluster: {
    key: 'hiyuki_cold_cluster', actorId: 'hiyuki', label: '重击·寒簇·常世身', input: '长按A', category: 'normal',
    durationFrames: 140, deriveFrame: 120, canSwapOut: true, swapWindowStartFrame: 120,
    hits: [hit('arrow-1', '寒簇·箭矢1', 28, 0.7931, 'liberation'), hit('arrow-2', '寒簇·箭矢2', 40, 0.7931, 'liberation'), hit('arrow-3', '寒簇·箭矢3', 97, 1.5861, 'liberation', { frostApplications: 1 })],
    requirements: { forte1: 300 }, resourceChanges: [{ frameOffset: 97, label: '最后一箭解锁见心', forte1: -300 }],
    resourceNotes: '心念满300时可用；最后一箭解锁见心', source: '角色-女!895:900 / SkillId 1005201 attribute 1108005',
  },
  hiyuki_prequest_a1: {
    key: 'hiyuki_prequest_a1', actorId: 'hiyuki', label: '普攻·预求身第1段', input: 'A', category: 'normal', durationFrames: 40, deriveFrame: 20, canSwapOut: true,
    hits: [hit('a1', '预求普攻1', 10, 0.4927, 'liberation')], resourceChanges: [{ frameOffset: 10, label: '命中回收', resonanceEnergy: 0.84, concerto: 1.6, forte1: 10 }], source: '角色-女!绯雪预求A1 / SkillId 1005201',
  },
  hiyuki_prequest_a2: {
    key: 'hiyuki_prequest_a2', actorId: 'hiyuki', label: '普攻·预求身第2段', input: 'A', category: 'normal', durationFrames: 50, deriveFrame: 32, canSwapOut: true,
    hits: [hit('a2-1', '预求普攻2·第1 hit', 14, 0.4002, 'liberation'), hit('a2-2', '预求普攻2·第2 hit', 28, 0.4002, 'liberation')], resourceChanges: [{ frameOffset: 28, label: '两次命中合计', resonanceEnergy: 1.36, concerto: 2.6, forte1: 15 }], source: '角色-女!绯雪预求A2 / SkillId 1005201',
  },
  hiyuki_prequest_a3: {
    key: 'hiyuki_prequest_a3', actorId: 'hiyuki', label: '普攻·预求身第3段', input: 'A', category: 'normal', durationFrames: 90, deriveFrame: 66, canSwapOut: true,
    hits: [...[10, 16, 22, 28].map((frame, index) => hit(`a3-${index + 1}`, `预求普攻3·第${index + 1} hit`, frame, 0.2516, 'liberation')), hit('a3-final', '预求普攻3·终击', 58, 0.6708, 'liberation', { frostApplications: 1 })],
    resourceChanges: [{ frameOffset: 58, label: '动作合计', resonanceEnergy: 2.86, concerto: 5.45, forte1: 32 }], source: '角色-女!绯雪预求A3 / SkillId 1005201',
  },
  hiyuki_echo: {
    key: 'hiyuki_echo', actorId: 'hiyuki', label: '声骸·虚造神型', input: 'Q', category: 'echo', durationFrames: 120, deriveFrame: 84, timelineCostFrames: 0, canSwapOut: true, cooldownFrames: 1200,
    hits: [...[26, 35, 44, 53, 62].map((frame, index) => hit(`spin-${index + 1}`, `旋枪·第${index + 1} hit`, frame, 0.2188, 'echo')), hit('finish', '拔枪', 84, 1.6416, 'echo')],
    resourceNotes: '召唤型，可脱手', source: '声骸表3.6.4 / encore Echo 6000199',
  },
  hiyuki_outro: {
    key: 'hiyuki_outro', actorId: 'hiyuki', label: '延奏·挽雪照身', input: '满协奏切人', category: 'outro',
    durationFrames: 24, deriveFrame: 1, canSwapOut: true, hits: [], requirements: { concerto: 100 },
    resourceChanges: [{ frameOffset: 1, label: '触发延奏', concerto: -100 }], source: '绯雪延奏技能·挽雪照身',
  },
  ...ADDITIONAL_ACTIONS,
};

export const SKILL_LIBRARY: Record<ActorId, string[]> = {
  suisui: [
    'suisui_normal_a1', 'suisui_normal_a2', 'suisui_normal_a3', 'suisui_normal_a4', 'suisui_normal_dodge_counter', 'suisui_normal_plunge',
    'suisui_rain_a1', 'suisui_rain_a2', 'suisui_rain_a3', 'suisui_rain_ba4', 'suisui_rain_heavy', 'suisui_heavy_follow_plunge', 'suisui_rain_plunge',
    'suisui_skill_water', 'suisui_rain_skill', 'suisui_awaken', 'suisui_special_dodge_water', 'suisui_special_dodge_rain',
    'suisui_intro', 'suisui_liberation', 'suisui_outro', 'suisui_echo', 'suisui_harmony_destruction',
  ],
  lucilla: [
    'lucilla_normal_a1', 'lucilla_normal_a2', 'lucilla_normal_a3_bad', 'lucilla_normal_a3_good', 'lucilla_normal_dodge_counter', 'lucilla_normal_plunge',
    'lucilla_skill_bad', 'lucilla_skill', 'lucilla_intro', 'lucilla_intro_enhanced', 'lucilla_liberation',
    'lucilla_enhanced_a1', 'lucilla_enhanced_a2', 'lucilla_enhanced_a3', 'lucilla_enhanced_a4', 'lucilla_enhanced_dodge_counter', 'lucilla_enhanced_plunge',
    'lucilla_echo', 'lucilla_outro', 'lucilla_harmony_destruction',
  ],
  hiyuki: [
    'hiyuki_normal_a1', 'hiyuki_normal_a2', 'hiyuki_normal_a3', 'hiyuki_normal_dodge_counter', 'hiyuki_normal_plunge', 'hiyuki_cold_cluster', 'hiyuki_skill_normal',
    'hiyuki_intro', 'hiyuki_intro_prequest', 'hiyuki_liberation_1',
    'hiyuki_prequest_a1', 'hiyuki_prequest_a2', 'hiyuki_prequest_a3', 'hiyuki_prequest_a4', 'hiyuki_prequest_a5', 'hiyuki_prequest_dodge_counter',
    'hiyuki_prequest_air_a1', 'hiyuki_prequest_air_a2', 'hiyuki_prequest_air_plunge', 'hiyuki_prequest_heavy', 'hiyuki_skill_ground', 'hiyuki_skill_air',
    'hiyuki_iai_stance', 'hiyuki_iai', 'hiyuki_heavy_frost', 'hiyuki_liberation_2', 'hiyuki_dodge', 'hiyuki_echo', 'hiyuki_outro', 'hiyuki_harmony_destruction',
  ],
};

const buff = (rule: Omit<EffectRule, 'kind'>): EffectRule => ({ ...rule, kind: 'buff' });
const debuff = (rule: Omit<EffectRule, 'kind'>): EffectRule => ({ ...rule, kind: 'debuff' });

const sharedEffects: EffectRule[] = [
  buff({ id: 'suisui-outro', label: '渌水盈盈·全伤加深25%', sourceActorId: 'suisui', triggerActionKey: 'suisui_outro', startOffsetFrames: 0, durationFrames: 1800, targetActors: 'team', damageClasses: ['direct'], modifier: { amplify: 0.25 }, source: '穗穗｜延奏技能·渌水盈盈' }),
  buff({ id: 'lucilla-weapon', requiredWeaponId: 'captured-frames', label: '存帧·全队攻击24%', sourceActorId: 'lucilla', triggerActionKey: 'lucilla_intro', startOffsetFrames: 38, durationFrames: 1800, targetActors: 'team', modifier: { attackPct: 0.24 }, source: '洛瑟菈｜存帧 R1；附加霜渐后30秒' }),
  debuff({ id: 'lucilla-res', label: '慢镜头·敌方冷凝抗性-8%', sourceActorId: 'lucilla', triggerActionKey: 'lucilla_skill', startOffsetFrames: 105, durationFrames: 1800, targetActors: 'team', modifier: { resistanceShred: 0.08 }, source: '洛瑟菈｜固有技能·慢镜头' }),
  buff({ id: 'lucilla-self', requiredWeaponId: 'captured-frames', label: '存帧·自身冷凝伤害+30%', sourceActorId: 'lucilla', triggerActionKey: 'lucilla_intro', startOffsetFrames: 38, durationFrames: 720, targetActors: ['lucilla'], modifier: { damageBonus: 0.3 }, source: '洛瑟菈｜存帧 R1；仅自身' }),
  buff({ id: 'lucilla-liberation', label: '历历在目·普攻伤害+30%', sourceActorId: 'lucilla', triggerActionKey: 'lucilla_liberation', startOffsetFrames: 36, durationFrames: 600, targetActors: ['lucilla'], tags: ['normal'], modifier: { damageBonus: 0.3 }, source: '洛瑟菈｜共鸣解放·历历在目；仅自身' }),
  buff({ id: 'lucilla-echo-transfer', label: '格洛犸图·冷凝伤害+12%', sourceActorId: 'lucilla', triggerActionKey: 'hiyuki_intro', startOffsetFrames: 0, durationFrames: 900, targetActors: ['hiyuki'], modifier: { damageBonus: 0.12 }, source: '洛瑟菈｜格洛犸图：声骸后延奏→下个变奏角色' }),
  debuff({ id: 'lucilla-outro', label: '蒙太奇·敌方霜渐承伤+60%', sourceActorId: 'lucilla', triggerActionKey: 'lucilla_outro', startOffsetFrames: 0, durationFrames: 1800, targetActors: 'team', damageClasses: ['frostbite'], modifier: { frostAmplify: 0.6 }, source: '洛瑟菈｜延奏技能·蒙太奇' }),
  buff({ id: 'hiyuki-weapon', requiredWeaponId: 'blazing-frost', label: '灼霜·冷凝加深28%', sourceActorId: 'hiyuki', triggerActionKey: 'hiyuki_intro', startOffsetFrames: 35, durationFrames: 360, targetActors: ['hiyuki'], damageClasses: ['direct'], modifier: { amplify: 0.28 }, source: '绯雪｜灼霜 R1；仅自身，附加霜渐后刷新' }),
  buff({ id: 'hiyuki-weapon-def', requiredWeaponId: 'blazing-frost', label: '灼霜·解放无视防御10%', sourceActorId: 'hiyuki', triggerActionKey: 'hiyuki_intro', startOffsetFrames: 35, durationFrames: 360, targetActors: ['hiyuki'], damageClasses: ['direct'], tags: ['liberation'], modifier: { defIgnore: 0.1 }, source: '绯雪｜灼霜 R1；仅自身解放伤害' }),
  debuff({ id: 'hiyuki-weapon-frost', requiredWeaponId: 'blazing-frost', label: '灼霜·敌方霜渐承伤+20%', sourceActorId: 'hiyuki', triggerActionKey: 'hiyuki_intro', startOffsetFrames: 35, durationFrames: 360, targetActors: 'team', requiredActiveActorId: 'hiyuki', damageClasses: ['frostbite'], modifier: { frostAmplify: 0.2 }, source: '绯雪｜灼霜 R1；仅绯雪前台范围内' }),
  buff({ id: 'suisui-awaken-burst', label: '近水纳天光·本次暴击+80%/冷凝+240%', sourceActorId: 'suisui', triggerActionKey: 'suisui_awaken', startOffsetFrames: 60, durationFrames: 1, targetActors: ['suisui'], damageClasses: ['direct'], modifier: { critRate: 0.8, damageBonus: 2.4 }, source: '穗穗｜固有技能·近水纳天光（25秒ICD）' }),
  buff({ id: 'suisui-intro-burst', label: '近水纳天光·本次暴击+80%/冷凝+240%', sourceActorId: 'suisui', triggerActionKey: 'suisui_intro', startOffsetFrames: 60, durationFrames: 1, targetActors: ['suisui'], damageClasses: ['direct'], modifier: { critRate: 0.8, damageBonus: 2.4 }, source: '穗穗｜固有技能·近水纳天光（25秒ICD）' }),
  buff({ id: 'hiyuki-outro-deepen', label: '挽雪照身·队友冷凝加深20%', sourceActorId: 'hiyuki', triggerActionKey: 'hiyuki_outro', startOffsetFrames: 0, durationFrames: 1200, targetActors: ['lucilla', 'suisui'], damageClasses: ['direct'], modifier: { amplify: 0.2 }, source: '绯雪｜延奏技能·挽雪照身；不作用于绯雪' }),
];

function presetActions(keys: string[], prefix: string) {
  const scheduled: ScheduledAction[] = [];
  for (const [index, actionKey] of keys.entries()) {
    const action = ACTIONS[actionKey];
    const previous = scheduled.at(-1);
    const previousAction = previous && ACTIONS[previous.actionKey];
    let startFrame = 0;
    if (previous && previousAction) {
      const previousAdvance = previousAction.timelineCostFrames
        ?? Math.max(1, previousAction.deriveFrame - (previousAction.timeStopFrames ?? 0));
      const isCycleTailOutro = index === keys.length - 1 && action.category === 'outro';
      const tailAdvance = previousAction.canSwapOut
        ? previousAction.swapWindowStartFrame ?? 0
        : Math.max(1, previousAction.durationFrames - (previousAction.timeStopFrames ?? 0));
      startFrame = previous.startFrame + (isCycleTailOutro ? tailAdvance : previousAdvance);
      if (!isCycleTailOutro && previousAction.actorId !== action.actorId) startFrame += 19;
    }
    scheduled.push({ id: `${prefix}-${index + 1}`, actionKey, startFrame });
  }
  const tail = scheduled.at(-2);
  const tailAction = tail && ACTIONS[tail.actionKey];
  if (tail && tailAction?.canSwapOut && ACTIONS[scheduled.at(-1)?.actionKey ?? '']?.category === 'outro') {
    tail.swapOutAfterFrames = tailAction.swapWindowStartFrame ?? 0;
  }
  return scheduled;
}

function addDefaultSuisuiHiyukiQuickswap(actions: ScheduledAction[], prefix: string) {
  const next = actions.map((item) => ({ ...item }));
  const sourceIndex = next.findIndex((item) => item.actionKey === 'suisui_rain_a3');
  if (sourceIndex < 0) return next;
  const source = next[sourceIndex];
  source.swapOutAfterFrames = 0;
  const a2Start = source.startFrame + 19;
  next.splice(sourceIndex + 1, 0,
    { id: `${prefix}-hiyuki-a2`, actionKey: 'hiyuki_normal_a2', startFrame: a2Start },
    { id: `${prefix}-hiyuki-a3`, actionKey: 'hiyuki_normal_a3', startFrame: a2Start + 36, swapOutAfterFrames: 0 },
  );
  return next;
}

const startupPrefix = [
  'suisui_normal_a1', 'suisui_normal_a2', 'suisui_normal_a3', 'suisui_awaken',
  'suisui_rain_skill', 'suisui_rain_a1', 'suisui_rain_a2', 'suisui_rain_a3', 'suisui_rain_ba4',
];

const stablePrefix = [
  'suisui_intro', 'suisui_rain_skill', 'suisui_rain_a1', 'suisui_rain_a2', 'suisui_rain_a3', 'suisui_rain_ba4',
];

const rotationBody = [
  'suisui_echo', 'suisui_liberation', 'suisui_outro',
  'lucilla_intro', 'lucilla_skill', 'lucilla_echo', 'lucilla_liberation',
  'lucilla_enhanced_a1', 'lucilla_enhanced_a2', 'lucilla_enhanced_a3', 'lucilla_enhanced_a4', 'lucilla_outro',
  'hiyuki_intro', 'hiyuki_normal_a3', 'hiyuki_cold_cluster', 'hiyuki_echo', 'hiyuki_liberation_1',
  'hiyuki_harmony_destruction', 'hiyuki_prequest_a3', 'hiyuki_skill_ground', 'hiyuki_skill_air',
  'hiyuki_iai', 'hiyuki_iai',
  'hiyuki_prequest_a1', 'hiyuki_prequest_a2', 'hiyuki_prequest_a3',
  'hiyuki_prequest_a1', 'hiyuki_prequest_a2', 'hiyuki_iai',
  'hiyuki_heavy_frost', 'hiyuki_liberation_2', 'hiyuki_skill_normal', 'hiyuki_outro',
];

const stableStartupActions = presetActions([...startupPrefix, ...rotationBody], 's3-start');
const stableActions = addDefaultSuisuiHiyukiQuickswap(
  presetActions([...stablePrefix, ...rotationBody], 's3'),
  's3-default-quickswap',
);

export const ROTATIONS: RotationPreset[] = [
  {
    id: 'stable-3-iai', name: '轮切轴', shortName: '轮切轴', description: '稳定轮从穗穗变奏开始，继承上轮延奏、角色、武器、声骸与敌方减益；首次启动轴单独计算。',
    cycleFrames: Math.max(1500, Math.ceil((stableActions.at(-1)?.startFrame ?? 0) + 1)),
    startupCycleFrames: Math.ceil((stableStartupActions.at(-1)?.startFrame ?? 0) + 1),
    sourceUrl: 'https://www.bilibili.com/video/BV1SG3x6nEoJ/', sourceVersion: '3.5社区手法 / 3.6.4本地动作数据',
    actions: stableActions, startupActions: stableStartupActions, effectRules: sharedEffects,
  },
];
