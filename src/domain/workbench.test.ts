import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';
import { CalculatorApp } from '../../app/calculator-app';

it('工作台首屏可渲染队伍、计算结果和动作编辑入口', () => {
  const html = renderToString(createElement(CalculatorApp));
  for (const label of [
    '鸣潮伤害计算器',
    '稳定循环 DPS',
    '循环编排',
    '伤害分析',
    '计算设置',
    '动作时间轴',
    '搜索动作',
    '更换第1位角色',
    '更换第2位角色',
    '更换第3位角色',
  ]) {
    expect(html).toContain(label);
  }
  expect(html).not.toContain('NaN');
});
