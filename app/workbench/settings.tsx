import { Input } from '@/components/ui/input';
import { DATA_PROVENANCE, TARGET_DESTRUCTION_TIERS } from '@/src/data/team';
import type { BuildConfig } from '@/src/domain/types';

export function CalculationSettings({
  build,
  onChange,
}: {
  build: BuildConfig;
  onChange: (build: BuildConfig) => void;
}) {
  return (
    <div className="settings-grid">
      <section className="settings-card surface-card">
        <p className="eyebrow">TARGET</p>
        <h2>敌方目标</h2>
        <p className="quiet-label">100级 · 防御1592 · 全属性抗性20%</p>
        <label className="field-label">
          谐度破坏目标档位
          <select
            className="native-control"
            value={build.target.cost}
            onChange={(e) =>
              onChange({
                ...build,
                target: {
                  ...build.target,
                  cost: Number(e.target.value) as 1 | 3 | 4,
                },
              })
            }
          >
            {([1, 3, 4] as const).map((cost) => (
              <option key={cost} value={cost}>
                {TARGET_DESTRUCTION_TIERS[cost].label}
              </option>
            ))}
          </select>
        </label>
        <label className="field-label" htmlFor="target-weakness">
          目标 Weakness 系数
          <Input
            id="target-weakness"
            type="number"
            min={1}
            max={1000000}
            value={build.target.weaknessValue}
            onChange={(e) =>
              onChange({
                ...build,
                target: {
                  ...build.target,
                  weaknessValue: Math.max(
                    1,
                    Math.min(1000000, Math.round(Number(e.target.value))),
                  ),
                },
              })
            }
          />
        </label>
        <p className="quiet-label">10000 对应 1.0 倍；此项仅影响谐度破坏。</p>
      </section>
      <section className="settings-card surface-card">
        <p className="eyebrow">TIMING</p>
        <h2>动作时序</h2>
        <p className="quiet-label">单位为帧，60帧 = 1秒。</p>
        {(
          [
            {
              key: 'swapLockFrames',
              label: '切人过渡',
              hint: '发出切人指令到下一名角色登场',
            },
            {
              key: 'sameActorReturnCdFrames',
              label: '同角色切回冷却',
              hint: '同一角色再次登场需要等待的时间',
            },
            {
              key: 'safeCancelMarginFrames',
              label: '取消余量',
              hint: '在动作派生时间上额外保留的帧数',
            },
          ] as const
        ).map((field) => (
          <div key={field.key}>
            <label className="field-label" htmlFor={field.key}>
              {field.label}
              <Input
                id={field.key}
                type="number"
                min={0}
                max={600}
                value={build.timing[field.key]}
                onChange={(e) =>
                  onChange({
                    ...build,
                    timing: {
                      ...build.timing,
                      [field.key]: Math.max(
                        0,
                        Math.min(600, Math.round(Number(e.target.value))),
                      ),
                    },
                  })
                }
              />
            </label>
            <p className="quiet-label">{field.hint}</p>
          </div>
        ))}
      </section>
      <section className="settings-card provenance-card surface-card">
        <p className="eyebrow">DATA SOURCES</p>
        <h2>数据来源与计算口径</h2>
        <dl>
          <div>
            <dt>角色、武器与技能</dt>
            <dd>{DATA_PROVENANCE.encore}</dd>
          </div>
          <div>
            <dt>动作帧与派生规则</dt>
            <dd>{DATA_PROVENANCE.actionWorkbook}</dd>
          </div>
          <div>
            <dt>声骸副词条档位 / 概率</dt>
            <dd>{DATA_PROVENANCE.substats}</dd>
          </div>
        </dl>
        <p>
          库洛概率公示说明声骸副词条优化与重构概率。角色和武器快照来自第三方
          encore.moe，两者来源独立。
        </p>
        <p>
          霜渐使用社区实测公式；encore
          快照未声明游戏版本，动作帧按3.6.4工作簿。计算在本地完成。
        </p>
      </section>
    </div>
  );
}
