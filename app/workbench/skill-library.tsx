import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { ACTORS } from '@/src/data/characters';
import { ACTIONS, SKILL_LIBRARY } from '@/src/data/rotations';
import { actionTimelineAdvance } from '@/src/domain/timeline';
import type { ActorId, TeamSlots } from '@/src/domain/types';

export function SkillLibrary({
  team,
  onAdd,
  insertAfterSelected,
}: {
  team: TeamSlots;
  onAdd: (key: string) => void;
  insertAfterSelected: boolean;
}) {
  const [actorId, setActorId] = useState<ActorId>(team[0]);
  const [query, setQuery] = useState('');
  const keys = SKILL_LIBRARY[actorId].filter((key) =>
    `${ACTIONS[key].label} ${ACTIONS[key].input ?? ''}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <section className="skill-library" aria-label="技能库">
      <div className="section-heading">
        <h3>添加动作</h3>
        <span className="quiet-label">{keys.length} 项</span>
      </div>
      <div className="actor-tabs" aria-label="按角色筛选技能">
        {team.map((id) => (
          <button
            key={id}
            aria-pressed={id === actorId}
            onClick={() => setActorId(id)}
            style={
              id === actorId
                ? { color: ACTORS[id].color, borderColor: ACTORS[id].color }
                : {}
            }
          >
            {ACTORS[id].name}
          </button>
        ))}
      </div>
      <div className="search-field">
        <Search size={15} />
        <Input
          aria-label="搜索动作"
          placeholder="搜索技能名称或按键…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <p className="quiet-label library-hint">
        点击加入{insertAfterSelected ? '所选动作后' : '轴尾'}，也可拖动插入
      </p>
      <div className="skill-list">
        {keys.map((key) => {
          const action = ACTIONS[key];
          return (
            <button
              key={key}
              draggable
              onDragStart={(event) =>
                event.dataTransfer.setData('text/library-action', key)
              }
              onClick={() => onAdd(key)}
              className="skill-item"
              title={action.source}
            >
              <span>
                <strong>{action.label}</strong>
                <small>
                  <span>{action.input ?? action.category}</span> ·{' '}
                  {actionTimelineAdvance(key)}F · {action.hits.length}次命中
                </small>
              </span>
              <Plus size={15} />
            </button>
          );
        })}
        {keys.length === 0 && (
          <p className="empty-state">没有匹配的动作，试试其他名称。</p>
        )}
      </div>
    </section>
  );
}
