import { describe, expect, it } from 'vitest';
import { ACTIONS, ROTATIONS } from '@/src/data/rotations';
import { DEFAULT_BUILD } from '@/src/data/team';
import {
  actionEventOccurs,
  actionSwapOutAfter,
  addSuisuiHiyukiQuickswapExample,
  hiyukiChainAdjustedStartupActions,
  reflowScheduledActions,
  rotationCycleBoundaryFrame,
  rotationCycleFrames,
  setActionSwapOut,
  swapTransitionAt,
} from './timeline';
import type { ScheduledAction } from './types';

const timing = DEFAULT_BUILD.timing;

describe('合轴排帧', () => {
  it('脱手动作在后台继续，切回只等待角色续招与切回CD', () => {
    const actions: ScheduledAction[] = [
      { id: 'sui-a3', actionKey: 'suisui_rain_a3', startFrame: 0, swapOutAfterFrames: 0 },
      { id: 'hiyuki-a2', actionKey: 'hiyuki_normal_a2', startFrame: 0 },
      { id: 'hiyuki-a3', actionKey: 'hiyuki_normal_a3', startFrame: 0, swapOutAfterFrames: 0 },
      { id: 'sui-a4', actionKey: 'suisui_rain_ba4', startFrame: 0 },
    ];

    const reflowed = reflowScheduledActions(actions, timing);
    expect(reflowed.map((item) => item.startFrame)).toEqual([0, 19, 55, 66]);
    expect(reflowed[3].startFrame).toBeLessThan(reflowed[0].startFrame + ACTIONS.suisui_rain_a3.durationFrames);
    expect(swapTransitionAt(reflowed, 2, timing)).toMatchObject({ requestedAt: 55, baseReadyAt: 55, nextStartFrame: 66, returning: true });
  });

  it('未启用脱手时仍按派生帧串行推进', () => {
    const actions: ScheduledAction[] = [
      { id: 'sui-a3', actionKey: 'suisui_rain_a3', startFrame: 0 },
      { id: 'hiyuki-a2', actionKey: 'hiyuki_normal_a2', startFrame: 0 },
      { id: 'hiyuki-a3', actionKey: 'hiyuki_normal_a3', startFrame: 0 },
      { id: 'sui-a4', actionKey: 'suisui_rain_ba4', startFrame: 0 },
    ];
    expect(reflowScheduledActions(actions, timing).map((item) => item.startFrame)).toEqual([0, 85, 121, 188]);
  });

  it('全程锁定动作不能启用合轴，有限制窗口的动作会自动钳制', () => {
    const locked: ScheduledAction[] = [
      { id: 'lucilla-liberation', actionKey: 'lucilla_liberation', startFrame: 0 },
      { id: 'hiyuki-a1', actionKey: 'hiyuki_normal_a1', startFrame: 0 },
    ];
    expect(setActionSwapOut(locked, 'lucilla-liberation', true, timing)[0].swapOutAfterFrames).toBeUndefined();

    const intro: ScheduledAction = { id: 'sui-intro', actionKey: 'suisui_intro', startFrame: 0, swapOutAfterFrames: 0 };
    expect(actionSwapOutAfter(intro)).toBe(60);
  });

  it('所有技能库动作都有明确的允许切人标记', () => {
    expect(Object.values(ACTIONS).every((action) => typeof action.canSwapOut === 'boolean')).toBe(true);
    expect(ACTIONS.hiyuki_skill_normal.canSwapOut).toBe(true);
    expect(ACTIONS.hiyuki_skill_ground.canSwapOut).toBe(true);
    expect(ACTIONS.hiyuki_skill_air.canSwapOut).toBe(true);
    expect(ACTIONS.hiyuki_intro.swapWindowStartFrame).toBe(60);
    expect(ACTIONS.lucilla_intro.swapWindowStartFrame).toBe(81);
    expect(ACTIONS.lucilla_intro_enhanced.swapWindowStartFrame).toBe(52);
    expect(ACTIONS.lucilla_enhanced_a3).toMatchObject({ canSwapOut: true, swapBehavior: 'cancel' });
    expect(ACTIONS.lucilla_enhanced_a4).toMatchObject({ canSwapOut: true, swapWindowStartFrame: 60 });
    expect(ACTIONS.lucilla_liberation.canSwapOut).toBe(false);
  });

  it('明示“切人后中断”的例外动作不会结算切人后的命中', () => {
    const cut: ScheduledAction = { id: 'lucilla-stream', actionKey: 'lucilla_enhanced_a3', startFrame: 0, swapOutAfterFrames: 0 };
    expect(actionEventOccurs(cut, 0)).toBe(true);
    expect(actionEventOccurs(cut, 20)).toBe(false);
    expect(actionEventOccurs({ ...cut, swapOutAfterFrames: undefined }, 20)).toBe(true);
  });

  it('一键示例不会重复插入，并在两次离场动作上启用合轴', () => {
    const actions: ScheduledAction[] = [
      { id: 'sui-a3', actionKey: 'suisui_rain_a3', startFrame: 0 },
      { id: 'sui-a4', actionKey: 'suisui_rain_ba4', startFrame: 66 },
    ];
    const first = addSuisuiHiyukiQuickswapExample(actions, timing);
    const second = addSuisuiHiyukiQuickswapExample(first.actions, timing);
    expect(first.added).toBe(true);
    expect(second.added).toBe(false);
    expect(second.actions.filter((item) => item.actionKey === 'hiyuki_normal_a2')).toHaveLength(1);
    expect(second.actions.filter((item) => item.actionKey === 'hiyuki_normal_a3')).toHaveLength(1);
    expect(actionSwapOutAfter(second.actions[0])).toBe(0);
    expect(actionSwapOutAfter(second.actions[2])).toBe(0);
    expect(second.actions.map((item) => item.startFrame)).toEqual([0, 19, 55, 66]);
  });

  it('现有循环轴的穗穗A4仍回到252F+66F，插入的绯雪A2A3不额外占轴', () => {
    const result = addSuisuiHiyukiQuickswapExample(structuredClone(ROTATIONS[0].actions), timing);
    const sourceIndex = result.actions.findIndex((item) => item.actionKey === 'suisui_rain_a3');
    expect(result.actions[sourceIndex].startFrame).toBe(252);
    expect(result.actions[sourceIndex + 1].startFrame).toBe(271);
    expect(result.actions[sourceIndex + 2].startFrame).toBe(307);
    expect(result.actions[sourceIndex + 3]).toMatchObject({ actionKey: 'suisui_rain_ba4', startFrame: 318 });
  });

  it('2链启动轴派生第4次居合可重复计算，降回1链时移除并还原双E顺序', () => {
    const chain2 = structuredClone(DEFAULT_BUILD);
    chain2.actors.hiyuki.chain = 2;
    const derived = hiyukiChainAdjustedStartupActions(structuredClone(ROTATIONS[0].startupActions), chain2);
    expect(derived.filter((item) => item.actionKey === 'hiyuki_iai')).toHaveLength(4);
    expect(hiyukiChainAdjustedStartupActions(derived, chain2)).toBe(derived);

    const chain1 = structuredClone(chain2);
    chain1.actors.hiyuki.chain = 1;
    const restored = hiyukiChainAdjustedStartupActions(derived, chain1);
    expect(restored.filter((item) => item.actionKey === 'hiyuki_iai')).toHaveLength(3);
    const ground = restored.findIndex((item) => item.actionKey === 'hiyuki_skill_ground');
    expect(restored.slice(ground, ground + 3).map((item) => item.actionKey)).toEqual([
      'hiyuki_skill_ground', 'hiyuki_skill_air', 'hiyuki_iai',
    ]);
  });

  it('轴尾可切动作在指令发出后立刻接延奏，后台演出不再占用循环长度', () => {
    const actions: ScheduledAction[] = [
      { id: 'hiyuki-intro', actionKey: 'hiyuki_intro', startFrame: 0 },
      { id: 'hiyuki-skill', actionKey: 'hiyuki_skill_normal', startFrame: 0 },
      { id: 'hiyuki-outro', actionKey: 'hiyuki_outro', startFrame: 0 },
    ];
    const reflowed = reflowScheduledActions(actions, timing);
    expect(reflowed.map((item) => item.startFrame)).toEqual([0, 60, 60]);
    expect(rotationCycleBoundaryFrame(reflowed)).toBe(61);
    expect(rotationCycleFrames(reflowed)).toBe(1500);
  });

  it('轴尾禁切动作必须等完整持续时间结束后才能接延奏', () => {
    const actions: ScheduledAction[] = [
      { id: 'lucilla-intro', actionKey: 'lucilla_intro', startFrame: 0 },
      { id: 'lucilla-memory', actionKey: 'lucilla_memory_ba', startFrame: 0 },
      { id: 'lucilla-outro', actionKey: 'lucilla_outro', startFrame: 0 },
    ];
    const reflowed = reflowScheduledActions(actions, timing);
    expect(ACTIONS.lucilla_memory_ba.canSwapOut).toBe(false);
    expect(reflowed.map((item) => item.startFrame)).toEqual([0, 81, 331]);
  });
});
