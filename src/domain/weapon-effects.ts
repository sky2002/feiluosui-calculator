import { ACTORS, ACTOR_IDS } from '../data/characters';
import { equippedRefinement, equippedWeapon } from '../data/weapons';
import type { ActiveEffect, ActorId, BuildConfig, TriggerAudit } from './types';

const percent = (value: number) => Number((value * 100).toFixed(2));
type RecordTrigger = (
  actionId: string,
  frame: number,
  actorId: ActorId,
  kind: TriggerAudit['kind'],
  label: string,
  detail: string,
) => void;

/** 武器只响应佩戴者的战斗事件，不依赖角色技能名称。 */
export function createWeaponRuntime(
  build: BuildConfig,
  effects: ActiveEffect[],
  upsert: (effect: ActiveEffect) => void,
  record: RecordTrigger,
  activeActorAt: (frame: number) => ActorId,
  presetWeaponActors = new Set<ActorId>(),
) {
  const windows = new Map<string, string>();
  const states = Object.fromEntries(
    ACTOR_IDS.map((id) => [
      id,
      {
        dyeEnd: -Infinity,
        rippleEnd: -Infinity,
        frostOnField: false,
        healOnField: false,
        count: 0,
        active: null as ActiveEffect | null,
      },
    ]),
  ) as Record<
    ActorId,
    {
      dyeEnd: number;
      rippleEnd: number;
      frostOnField: boolean;
      healOnField: boolean;
      count: number;
      active: ActiveEffect | null;
    }
  >;

  function rosyStatus(
    actorId: ActorId,
    status: 'dye' | 'ripple',
    frame: number,
    actionId: string,
    source: string,
  ) {
    const actorBuild = build.actors[actorId];
    if (actorBuild.weaponId !== 'rosy-dew') return;
    const state = states[actorId];
    const values = equippedRefinement(actorBuild);
    const dye = status === 'dye';
    if (dye) state.dyeEnd = frame + 360;
    else state.rippleEnd = frame + 360;
    const label = dye ? '栖霞饮露·染雪色' : '栖霞饮露·生漪';
    upsert({
      id: `${actorId}-weapon-${status}`,
      label,
      sourceActorId: actorId,
      kind: 'buff',
      startFrame: frame,
      endFrame: frame + 360,
      targetActors: [actorId],
      modifier: {},
      source,
      auditOnly: true,
    });
    record(
      actionId,
      frame,
      actorId,
      'status',
      `${label}刷新`,
      `持续至 ${frame + 360}F；${source}`,
    );
    if (activeActorAt(frame) === actorId) {
      if (dye) state.frostOnField = true;
      else state.healOnField = true;
    }
    if (state.dyeEnd <= frame || state.rippleEnd <= frame) return;
    const endFrame = Math.min(state.dyeEnd, state.rippleEnd);
    if (state.active && state.active.endFrame >= frame) {
      state.active.endFrame = endFrame;
      windows.set(state.active.id, actionId);
      record(
        actionId,
        frame,
        actorId,
        'status',
        `栖霞饮露·全队攻击${percent(values.teamAttackPct)}%刷新`,
        `【染雪色】与【生漪】交集延长至 ${endFrame}F`,
      );
      return;
    }
    state.count += 1;
    const effect: ActiveEffect = {
      id:
        state.count === 1
          ? `${actorId}-weapon`
          : `${actorId}-weapon-${state.count}`,
      label: `栖霞饮露·全队攻击${percent(values.teamAttackPct)}%`,
      sourceActorId: actorId,
      kind: 'buff',
      startFrame: frame,
      endFrame,
      targetActors: 'team',
      damageClasses: ['direct'],
      modifier: { attackPct: values.teamAttackPct },
      stackingKey: 'rosy-dew-team-attack',
      stackingValue: values.teamAttackPct,
      source: `${ACTORS[actorId].name}｜栖霞饮露 R${actorBuild.weaponRank}；【染雪色】与【生漪】同时持有`,
    };
    effects.push(effect);
    state.active = effect;
    windows.set(effect.id, actionId);
    record(
      actionId,
      frame,
      actorId,
      'status',
      `${effect.label}生效`,
      `交集窗口 ${frame}F → ${endFrame}F`,
    );
  }

  return {
    frost(actorId: ActorId, frame: number, actionId: string) {
      const actorBuild = build.actors[actorId];
      const v = equippedRefinement(actorBuild);
      const source = `${ACTORS[actorId].name}｜${equippedWeapon(actorBuild).name} R${actorBuild.weaponRank}`;
      const base = {
        carryAcrossCycle: !presetWeaponActors.has(actorId),
        sourceActorId: actorId,
        startFrame: frame,
        targetActors: [actorId],
        source,
      };
      if (actorBuild.weaponId === 'blazing-frost') {
        upsert({
          ...base,
          id: `${actorId}-weapon`,
          label: `灼霜·冷凝加深${percent(v.selfAmplify)}%`,
          kind: 'buff',
          endFrame: frame + 360,
          damageClasses: ['direct'],
          modifier: { amplify: v.selfAmplify },
        });
        upsert({
          ...base,
          id: `${actorId}-weapon-def`,
          label: `灼霜·解放无视防御${percent(v.defIgnore)}%`,
          kind: 'buff',
          endFrame: frame + 360,
          damageClasses: ['direct'],
          tags: ['liberation'],
          modifier: { defIgnore: v.defIgnore },
        });
        upsert({
          ...base,
          id: `${actorId}-weapon-frost`,
          label: `灼霜·敌方霜渐承伤+${percent(v.frostAmplify)}%`,
          kind: 'debuff',
          endFrame: frame + 360,
          targetActors: 'team',
          requiredActiveActorId: actorId,
          damageClasses: ['frostbite'],
          modifier: { frostAmplify: v.frostAmplify },
        });
      }
      if (actorBuild.weaponId === 'captured-frames') {
        upsert({
          ...base,
          id: `${actorId}-weapon`,
          label: `存帧·全队攻击${percent(v.teamAttackPct)}%`,
          kind: 'buff',
          endFrame: frame + 1800,
          targetActors: 'team',
          modifier: { attackPct: v.teamAttackPct },
          stackingKey: 'captured-frames-team-attack',
          stackingValue: v.teamAttackPct,
        });
        upsert({
          ...base,
          id: `${actorId}-self`,
          label: `存帧·自身冷凝伤害+${percent(v.selfDamageBonus)}%`,
          kind: 'buff',
          endFrame: frame + 720,
          modifier: { damageBonus: v.selfDamageBonus },
        });
      }
      rosyStatus(
        actorId,
        'dye',
        frame,
        actionId,
        `${ACTORS[actorId].name}附加霜渐`,
      );
    },
    heal(actorId: ActorId, frame: number, actionId: string, source: string) {
      rosyStatus(actorId, 'ripple', frame, actionId, source);
    },
    outro(actorId: ActorId, frame: number, actionId: string) {
      const state = states[actorId];
      if (build.actors[actorId].weaponId === 'rosy-dew') {
        if (state.frostOnField && state.healOnField) {
          rosyStatus(
            actorId,
            'dye',
            frame,
            actionId,
            '栖霞饮露·前台条件满足后的延奏补发',
          );
          rosyStatus(
            actorId,
            'ripple',
            frame,
            actionId,
            '栖霞饮露·前台条件满足后的延奏补发',
          );
        }
        record(
          actionId,
          frame,
          actorId,
          'status',
          '栖霞饮露·延奏条件结算',
          `前台附加霜渐：${state.frostOnField ? '是' : '否'}；前台造成治疗：${state.healOnField ? '是' : '否'}`,
        );
      }
      state.frostOnField = false;
      state.healOnField = false;
    },
    finish(cycleFrames: number) {
      for (const effect of effects) {
        const actionId = windows.get(effect.id);
        if (actionId && effect.endFrame <= cycleFrames)
          record(
            actionId,
            effect.endFrame,
            effect.sourceActorId,
            'status',
            `${effect.label}结束`,
            `交集窗口于 ${effect.endFrame}F 结束`,
          );
      }
    },
  };
}

export function weaponPanelEffects(build: BuildConfig): ActiveEffect[] {
  return ACTOR_IDS.filter(
    (actorId) => build.actors[actorId].weaponId !== 'none',
  ).map((actorId) => {
    const actorBuild = build.actors[actorId];
    const weapon = equippedWeapon(actorBuild);
    const value = equippedRefinement(actorBuild).staticPct;
    return {
      id: `panel-${actorId}-weapon`,
      label: `${weapon.name}·${weapon.staticStat === 'hpPct' ? '生命' : '攻击'}+${percent(value)}%`,
      sourceActorId: actorId,
      kind: 'buff',
      startFrame: -Infinity,
      endFrame: Infinity,
      permanent: true,
      targetActors: [actorId],
      damageClasses: ['direct'],
      modifier: { [weapon.staticStat]: value },
      auditOnly: true,
      source: `${ACTORS[actorId].name}｜${weapon.name} R${actorBuild.weaponRank}；仅自身，已计入面板`,
    };
  });
}
