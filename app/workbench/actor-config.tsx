import { useState } from 'react';
import { Check, Plus, Swords, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  ACTORS,
  MAIN_STAT_LABELS,
  MAIN_STAT_OPTIONS,
  RESONANCE_CHAINS,
  SUBSTAT_OPTIONS,
} from '@/src/data/team';
import {
  compatibleWeapons,
  equippedWeapon,
  WEAPONS,
  weaponDescription,
} from '@/src/data/weapons';
import { equipWeapon, updateActorBuild } from '@/src/domain/build';
import { hiyukiLiberationTotalMv } from '@/src/data/rotations';
import type {
  ActorBuild,
  ActorId,
  BuildConfig,
  EchoPieceConfig,
  HiyukiLiberationPoints,
  MainStatId,
  ResonanceChain,
  SubstatId,
  WeaponRank,
} from '@/src/domain/types';

export function ActorConfigDialog({
  actorId,
  build,
  setBuild,
  onClose,
}: {
  actorId: ActorId;
  build: BuildConfig;
  setBuild: (build: BuildConfig) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'equipment' | 'echoes'>('equipment');
  const actor = ACTORS[actorId];
  const actorBuild = build.actors[actorId];
  const update = (patch: Partial<ActorBuild>) =>
    setBuild(updateActorBuild(build, actorId, patch));
  const updateEcho = (index: number, patch: Partial<EchoPieceConfig>) =>
    update({
      echoes: actorBuild.echoes.map((echo, i) =>
        i === index ? { ...echo, ...patch } : echo,
      ),
    });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="config-dialog">
        <DialogHeader>
          <p className="eyebrow">RESONATOR LOADOUT</p>
          <DialogTitle>
            {actor.name} <span className="quiet-label">/ 配装</span>
          </DialogTitle>
          <DialogDescription>
            Lv.90 · 技能等级10 · 修改后即时重算并保存
          </DialogDescription>
        </DialogHeader>
        <div className="workspace-tabs" aria-label="角色配置分类">
          <button
            aria-pressed={tab === 'equipment'}
            onClick={() => setTab('equipment')}
          >
            武器与养成
          </button>
          <button
            aria-pressed={tab === 'echoes'}
            onClick={() => setTab('echoes')}
          >
            声骸配置 <span>5</span>
          </button>
        </div>
        <div className="config-scroll">
          {tab === 'equipment' ? (
            <div className="config-stack">
              <section>
                <div className="section-heading">
                  <h3>
                    <Swords size={16} />
                    选择武器
                  </h3>
                  <span className="quiet-label">
                    {actor.weaponType === 'sword' ? '迅刀' : '音感仪'} · Lv.90
                  </span>
                </div>
                <div className="weapon-options">
                  {compatibleWeapons(actorId).map((id) => {
                    const weapon = WEAPONS[id];
                    return (
                      <button
                        key={id}
                        className={`weapon-option ${actorBuild.weaponId === id ? 'selected' : ''}`}
                        aria-pressed={actorBuild.weaponId === id}
                        onClick={() =>
                          setBuild(equipWeapon(build, actorId, id))
                        }
                      >
                        <span className="weapon-icon">
                          <Swords size={22} />
                        </span>
                        <span>
                          <strong>{weapon.name}</strong>
                          <small>
                            {id === 'none'
                              ? '对比无武器面板'
                              : `基础攻击 ${weapon.baseAttack} · ${weapon.critRate ? `暴击 ${(weapon.critRate * 100).toFixed(1)}%` : `共鸣效率 ${(weapon.energyRegen * 100).toFixed(2)}%`}`}
                          </small>
                        </span>
                        {actorBuild.weaponId === id && <Check size={18} />}
                      </button>
                    );
                  })}
                </div>
                {actorBuild.weaponId !== 'none' && (
                  <div className="refinement-row">
                    <span>谐振等阶</span>
                    <div className="segmented-control">
                      {([1, 2, 3, 4, 5] as WeaponRank[]).map((rank) => (
                        <button
                          key={rank}
                          aria-pressed={rank === actorBuild.weaponRank}
                          onClick={() => update({ weaponRank: rank })}
                        >
                          R{rank}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <p className="weapon-description">
                  {weaponDescription(
                    actorBuild.weaponId,
                    actorBuild.weaponRank,
                  )}
                </p>
              </section>
              <section className="config-section">
                <div className="section-heading">
                  <h3>共鸣链</h3>
                  <span className="quiet-label">
                    已解锁 {actorBuild.chain} / 6
                  </span>
                </div>
                <div className="chain-options">
                  {([0, 1, 2, 3, 4, 5, 6] as ResonanceChain[]).map((chain) => (
                    <button
                      key={chain}
                      aria-pressed={chain === actorBuild.chain}
                      onClick={() => update({ chain })}
                    >
                      {chain}链
                    </button>
                  ))}
                </div>
                {actorBuild.chain === 0 ? (
                  <p className="quiet-label mt-3">使用基础技能与固有能力。</p>
                ) : (
                  <details className="chain-details">
                    <summary>查看已解锁的共鸣链效果</summary>
                    {RESONANCE_CHAINS[actorId]
                      .slice(0, actorBuild.chain)
                      .map((chain, i) => (
                        <div key={chain.name}>
                          <strong>
                            {i + 1}链 · {chain.name}
                          </strong>
                          <p>{chain.description}</p>
                        </div>
                      ))}
                  </details>
                )}
              </section>
              {actorId === 'hiyuki' && (
                <section className="config-section">
                  <label className="field-label">
                    归刃消耗锻雪
                    <select
                      className="native-control"
                      value={actorBuild.hiyukiLiberationPoints}
                      onChange={(e) =>
                        update({
                          hiyukiLiberationPoints: Number(
                            e.target.value,
                          ) as HiyukiLiberationPoints,
                        })
                      }
                    >
                      {([0, 1, 2, 3] as HiyukiLiberationPoints[]).map(
                        (points) => (
                          <option key={points} value={points}>
                            {points}点 · 总倍率{' '}
                            {(hiyukiLiberationTotalMv(points) * 100).toFixed(2)}
                            %
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                  <p className="quiet-label mt-2">
                    按所选档位预览伤害；轴内锻雪不足时仍保留伤害数字。
                  </p>
                </section>
              )}
            </div>
          ) : (
            <div className="config-stack">
              <div className="echo-summary">
                <strong>{actor.sonata}</strong>
                <span>主声骸 · {actor.mainEcho}</span>
                <small>五星 +25 · 43311 · 每件最多5条不同类型的副词条</small>
              </div>
              {actorBuild.echoes.map((echo, index) => {
                const available = (
                  Object.keys(SUBSTAT_OPTIONS) as SubstatId[]
                ).filter((id) => !echo.substats.some((roll) => roll.id === id));
                return (
                  <details
                    key={echo.id}
                    className="echo-editor"
                    open={index === 0}
                  >
                    <summary>
                      <span className="echo-cost">{echo.cost}C</span>
                      <strong>第{index + 1}件声骸</strong>
                      <span className="quiet-label">
                        {MAIN_STAT_LABELS[echo.mainStat]} ·{' '}
                        {echo.substats.length}/5条
                      </span>
                    </summary>
                    <div className="echo-editor-content">
                      <label className="field-label">
                        主词条
                        <select
                          className="native-control"
                          value={echo.mainStat}
                          onChange={(e) =>
                            updateEcho(index, {
                              mainStat: e.target.value as MainStatId,
                            })
                          }
                        >
                          {MAIN_STAT_OPTIONS[echo.cost].map((id) => (
                            <option key={id} value={id}>
                              {MAIN_STAT_LABELS[id]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="substat-heading">
                        <span>副词条类型</span>
                        <span>数值档位</span>
                      </div>
                      {echo.substats.map((roll, rollIndex) => (
                        <div key={rollIndex} className="substat-row">
                          <select
                            className="native-control"
                            aria-label={`第${index + 1}件第${rollIndex + 1}条副词条类型`}
                            value={roll.id}
                            onChange={(e) => {
                              const id = e.target.value as SubstatId;
                              updateEcho(index, {
                                substats: echo.substats.map((item, i) =>
                                  i === rollIndex
                                    ? {
                                        id,
                                        value: SUBSTAT_OPTIONS[id].values[0],
                                      }
                                    : item,
                                ),
                              });
                            }}
                          >
                            {[roll.id, ...available].map((id) => (
                              <option key={id} value={id}>
                                {SUBSTAT_OPTIONS[id].label}
                              </option>
                            ))}
                          </select>
                          <select
                            className="native-control"
                            aria-label={`第${index + 1}件第${rollIndex + 1}条副词条数值`}
                            value={roll.value}
                            onChange={(e) =>
                              updateEcho(index, {
                                substats: echo.substats.map((item, i) =>
                                  i === rollIndex
                                    ? { ...item, value: Number(e.target.value) }
                                    : item,
                                ),
                              })
                            }
                          >
                            {SUBSTAT_OPTIONS[roll.id].values.map((value) => (
                              <option key={value} value={value}>
                                {value}
                                {SUBSTAT_OPTIONS[roll.id].unit === 'percent'
                                  ? '%'
                                  : ''}
                              </option>
                            ))}
                          </select>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`删除第${index + 1}件第${rollIndex + 1}条副词条`}
                            onClick={() =>
                              updateEcho(index, {
                                substats: echo.substats.filter(
                                  (_, i) => i !== rollIndex,
                                ),
                              })
                            }
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      ))}
                      {echo.substats.length < 5 && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            updateEcho(index, {
                              substats: [
                                ...echo.substats,
                                {
                                  id: available[0],
                                  value:
                                    SUBSTAT_OPTIONS[available[0]].values[0],
                                },
                              ],
                            })
                          }
                        >
                          <Plus />
                          添加副词条
                        </Button>
                      )}
                    </div>
                  </details>
                );
              })}
            </div>
          )}
        </div>
        <div className="config-footer">
          <span className="quiet-label">
            {equippedWeapon(actorBuild).name} · {actorBuild.chain}链
          </span>
          <Button onClick={onClose}>
            <Check />
            完成
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
