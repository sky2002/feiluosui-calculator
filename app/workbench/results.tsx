import { useState } from 'react';
import { Activity, ArrowUpRight, Clock3, Snowflake } from 'lucide-react';
import { ACTORS } from '@/src/data/characters';
import type { HitAudit, SimulationResult } from '@/src/domain/types';
import { number, pct } from './format';

export function ResultMetrics({ result }: { result: SimulationResult }) {
  return (
    <div className="result-metrics">
      <article className="metric metric-primary">
        <span>
          <Activity size={16} />
          稳定循环 DPS
        </span>
        <strong>
          {number.format(result.dps)}
          <ArrowUpRight size={24} />
        </strong>
        <small>每秒期望伤害 · 继承上轮状态</small>
      </article>
      <article className="metric">
        <span>稳定单轮伤害</span>
        <strong>{number.format(result.stableTotalExpected)}</strong>
        <small>首次启动 {number.format(result.startupTotalExpected)}</small>
      </article>
      <article className="metric">
        <span>
          <Clock3 size={15} />
          循环时长
        </span>
        <strong>
          {result.cycleSeconds.toFixed(2)}
          <em>秒</em>
        </strong>
        <small>{result.cycleFrames} 帧 · 60 FPS</small>
      </article>
      <article className="metric">
        <span>
          <Snowflake size={15} />
          霜冻 / 霜渐占比
        </span>
        <strong>{pct(result.frostbiteShare)}</strong>
        <small>直伤与效应分别结算</small>
      </article>
    </div>
  );
}

export function DamageDistribution({
  hits,
  total,
}: {
  hits: HitAudit[];
  total: number;
}) {
  const [mode, setMode] = useState<'actor' | 'type' | 'direct'>('actor');
  const actors = Object.entries(ACTORS).map(([actorId, actor]) => ({
    label: actor.name,
    color: actor.color,
    value: hits
      .filter((hit) => hit.actorId === actorId)
      .reduce((sum, hit) => sum + hit.expectedDamage, 0),
  }));
  const types = [
    { id: 'direct', label: '直接伤害', color: '#81bdfa' },
    { id: 'frostbite', label: '霜冻 / 霜渐', color: '#c1a0f2' },
    { id: 'harmony', label: '谐度破坏', color: '#e9c481' },
  ].map((type) => ({
    ...type,
    value: hits
      .filter((hit) => hit.damageClass === type.id)
      .reduce((sum, hit) => sum + hit.expectedDamage, 0),
  }));
  const direct = Object.entries(ACTORS).map(([actorId, actor]) => ({
    label: `${actor.name}直伤`,
    color: actor.color,
    value: hits
      .filter((hit) => hit.actorId === actorId && hit.damageClass === 'direct')
      .reduce((sum, hit) => sum + hit.expectedDamage, 0),
  }));
  const entries =
    mode === 'actor'
      ? actors
      : mode === 'type'
        ? types
        : [...direct, ...types.slice(1)];
  return (
    <section className="distribution surface-card">
      <div className="section-heading">
        <div>
          <p className="eyebrow">DAMAGE BREAKDOWN</p>
          <h2>伤害构成</h2>
        </div>
        <div className="segmented-control">
          <button
            aria-pressed={mode === 'actor'}
            onClick={() => setMode('actor')}
          >
            按角色
          </button>
          <button
            aria-pressed={mode === 'type'}
            onClick={() => setMode('type')}
          >
            按类型
          </button>
          <button
            aria-pressed={mode === 'direct'}
            onClick={() => setMode('direct')}
          >
            直伤拆分
          </button>
        </div>
      </div>
      <div className="stacked-bar" aria-hidden="true">
        {entries.map((entry) => (
          <span
            key={entry.label}
            style={{
              width: `${total ? (entry.value / total) * 100 : 0}%`,
              background: entry.color,
            }}
          />
        ))}
      </div>
      <div className="distribution-legend">
        {entries.map((entry) => (
          <div key={entry.label}>
            <span className="legend-dot" style={{ background: entry.color }} />
            <span>{entry.label}</span>
            <strong>{number.format(entry.value)}</strong>
            <small>{pct(total ? entry.value / total : 0)}</small>
          </div>
        ))}
      </div>
      <p className="quiet-label">
        未暴击总伤{' '}
        {number.format(hits.reduce((sum, hit) => sum + hit.normalDamage, 0))} ·
        全暴击总伤{' '}
        {number.format(hits.reduce((sum, hit) => sum + hit.critDamageValue, 0))}
      </p>
      <p className="quiet-label">
        当前所选轴的暴击期望；按角色查看时，效应与谐度破坏归于触发者。
      </p>
    </section>
  );
}
