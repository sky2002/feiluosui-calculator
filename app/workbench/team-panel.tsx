import { useState, type CSSProperties } from 'react';
import {
  ArrowLeftRight,
  Check,
  ChevronRight,
  Settings2,
  Snowflake,
  Swords,
  UsersRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ACTORS, ACTOR_IDS } from '@/src/data/characters';
import { equippedWeapon } from '@/src/data/weapons';
import { replaceTeamActor } from '@/src/domain/build';
import type {
  ActorId,
  BuildConfig,
  SimulationResult,
} from '@/src/domain/types';
import { number, pct } from './format';

export function TeamPanel({
  build,
  result,
  onChange,
  onConfigure,
}: {
  build: BuildConfig;
  result: SimulationResult;
  onChange: (build: BuildConfig) => void;
  onConfigure: (actorId: ActorId) => void;
}) {
  const [slot, setSlot] = useState<number | null>(null);
  return (
    <aside className="team-panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">RESONATORS</p>
          <h2>
            <UsersRound size={17} />
            我的队伍
          </h2>
        </div>
        <span className="quiet-label">{build.team.length} / 3</span>
      </div>
      <div className="team-cards">
        {build.team.map((actorId, index) => {
          const actor = ACTORS[actorId];
          const actorBuild = build.actors[actorId];
          const panel = result.panels[actorId];
          return (
            <article
              key={actorId}
              className="actor-card"
              style={{ '--actor-color': actor.color } as CSSProperties}
            >
              <div className="actor-card-top">
                <div className="actor-monogram">{actor.name.slice(0, 1)}</div>
                <div className="actor-identity">
                  <span className="quiet-label">
                    0{index + 1} · {actor.role}
                  </span>
                  <h3>
                    {actor.name}
                    <Snowflake size={14} />
                  </h3>
                </div>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`更换第${index + 1}位角色`}
                  title="更换角色"
                  onClick={() => setSlot(index)}
                >
                  <ArrowLeftRight />
                </Button>
              </div>
              <button
                className="actor-weapon"
                onClick={() => onConfigure(actorId)}
                aria-label={`更换${actor.name}的武器与配装`}
              >
                <Swords size={15} />
                <span>{equippedWeapon(actorBuild).name}</span>
                <span className="quiet-label">R{actorBuild.weaponRank}</span>
                <ChevronRight size={14} />
              </button>
              <dl className="actor-stats">
                <div>
                  <dt>{actor.primaryStat === 'hp' ? '生命值' : '攻击力'}</dt>
                  <dd>{number.format(panel[actor.primaryStat])}</dd>
                </div>
                <div>
                  <dt>暴击 / 暴伤</dt>
                  <dd>
                    {pct(panel.critRate)} <span>/ {pct(panel.critDamage)}</span>
                  </dd>
                </div>
                <div>
                  <dt>共鸣效率</dt>
                  <dd>{pct(panel.energyRegen)}</dd>
                </div>
              </dl>
              <div className="actor-card-footer">
                <span>
                  Lv.90 <span className="quiet-label">·</span>{' '}
                  {actorBuild.chain}链
                </span>
                <button onClick={() => onConfigure(actorId)}>
                  <Settings2 size={14} />
                  编辑配装
                </button>
              </div>
            </article>
          );
        })}
      </div>
      <p className="team-note">
        配装随角色保存。点击武器或「编辑配装」调整养成与声骸。
      </p>
      <Dialog
        open={slot !== null}
        onOpenChange={(open) => {
          if (!open) setSlot(null);
        }}
      >
        <DialogContent className="picker-dialog">
          <DialogHeader>
            <DialogTitle>更换第{(slot ?? 0) + 1}位角色</DialogTitle>
            <DialogDescription>
              选择已支持的角色。已在队伍中的角色会交换位置，循环动作仍归属于原角色。
            </DialogDescription>
          </DialogHeader>
          <div className="character-options">
            {ACTOR_IDS.map((actorId) => {
              const actor = ACTORS[actorId];
              const current = slot !== null && build.team[slot] === actorId;
              return (
                <button
                  key={actorId}
                  className={`character-option ${current ? 'selected' : ''}`}
                  onClick={() => {
                    if (slot !== null)
                      onChange(replaceTeamActor(build, slot, actorId));
                    setSlot(null);
                  }}
                >
                  <span
                    className="picker-monogram"
                    style={{ color: actor.color }}
                  >
                    {actor.name[0]}
                  </span>
                  <span>
                    <strong>{actor.name}</strong>
                    <small>
                      {actor.role} ·{' '}
                      {actor.weaponType === 'sword' ? '迅刀' : '音感仪'}
                    </small>
                  </span>
                  <span className="quiet-label">
                    {current ? (
                      <Check size={18} />
                    ) : (
                      `交换至位置 ${(slot ?? 0) + 1}`
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </aside>
  );
}
