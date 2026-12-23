import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Code2,
  Copy,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ActionType,
  CompareOp,
  ConditionType,
  EventAction,
  EventCondition,
  GameEvent,
  GameVariable,
  ObjectRole,
  ProjectData,
  SceneObjectData,
  SoundEffectId,
} from '../types/editor';
import {
  EVENT_TEMPLATES,
  generateEventsCodePreview,
  makeId,
} from '../data/presets';

interface EventSheetProps {
  project: ProjectData;
  objects: SceneObjectData[];
  variables: GameVariable[];
  events: GameEvent[];
  onChangeEvents: (events: GameEvent[]) => void;
  onChangeVariables: (variables: GameVariable[]) => void;
  onPlay: () => void;
}

const KEY_OPTIONS = [
  { value: 'KeyE', label: 'E' },
  { value: 'KeyF', label: 'F' },
  { value: 'KeyQ', label: 'Q' },
  { value: 'KeyR', label: 'R' },
  { value: 'Space', label: 'Space' },
  { value: 'ShiftLeft', label: 'Shift' },
  { value: 'KeyW', label: 'W' },
  { value: 'KeyA', label: 'A' },
  { value: 'KeyS', label: 'S' },
  { value: 'KeyD', label: 'D' },
  { value: 'ArrowUp', label: 'Up Arrow' },
  { value: 'ArrowDown', label: 'Down Arrow' },
  { value: 'ArrowLeft', label: 'Left Arrow' },
  { value: 'ArrowRight', label: 'Right Arrow' },
];

const CONDITION_OPTIONS: { value: ConditionType; label: string }[] = [
  { value: 'collision', label: 'Collides with' },
  { value: 'keyPressed', label: 'Key held' },
  { value: 'keyJustPressed', label: 'Key just pressed' },
  { value: 'keyReleased', label: 'Key released' },
  { value: 'mouseClicked', label: 'Mouse clicked anywhere' },
  { value: 'objectClicked', label: 'Object clicked' },
  { value: 'objectNear', label: 'Object is near' },
  { value: 'objectDistance', label: 'Distance between objects' },
  { value: 'objectPosition', label: 'Object position (X/Y/Z)' },
  { value: 'objectRotation', label: 'Object rotation (X/Y/Z)' },
  { value: 'objectScale', label: 'Object scale (X/Y/Z)' },
  { value: 'objectGrounded', label: 'Object is on ground' },
  { value: 'objectMoving', label: 'Object is moving' },
  { value: 'objectVisible', label: 'Object is visible' },
  { value: 'objectColorIs', label: 'Object color equals' },
  { value: 'objectRoleIs', label: 'Object role equals' },
  { value: 'varCompare', label: 'Variable check' },
  { value: 'elapsedCompare', label: 'Elapsed time check' },
  { value: 'randomChance', label: 'Random chance (%)' },
  { value: 'everySeconds', label: 'Every N seconds' },
  { value: 'onStart', label: 'At scene start' },
  { value: 'always', label: 'Every frame' },
];

const ACTION_OPTIONS: { value: ActionType; label: string }[] = [
  { value: 'playerControls', label: 'Character Controls (WASD + Space)' },
  { value: 'changeVar', label: 'Change variable' },
  { value: 'setVar', label: 'Set variable' },
  { value: 'playSound', label: 'Play sound' },
  { value: 'particles', label: 'Spawn particles' },
  { value: 'destroy', label: 'Destroy object' },
  { value: 'jump', label: 'Jump / Launch' },
  { value: 'spin', label: 'Spin continuously' },
  { value: 'patrol', label: 'Patrol back & forth' },
  { value: 'move', label: 'Move steadily' },
  { value: 'teleport', label: 'Teleport to' },
  { value: 'setColor', label: 'Change color' },
  { value: 'message', label: 'Show message' },
  { value: 'win', label: 'Win level' },
  { value: 'restart', label: 'Restart level' },
];

const ROLE_SELECTORS = [
  { value: 'role:player', label: 'Any Player' },
  { value: 'role:collectible', label: 'Any Collectible' },
  { value: 'role:bounce', label: 'Any Bounce Pad' },
  { value: 'role:hazard', label: 'Any Hazard / Enemy' },
  { value: 'role:goal', label: 'Any Goal Gate' },
  { value: 'role:solid', label: 'Any Solid' },
  { value: 'role:decor', label: 'Any Decor' },
];

const SOUND_OPTIONS: { value: SoundEffectId; label: string }[] = [
  { value: 'coin', label: 'Coin Chime' },
  { value: 'jump', label: 'Jump Pop' },
  { value: 'bounce', label: 'Spring Boing' },
  { value: 'hurt', label: 'Hit Buzz' },
  { value: 'win', label: 'Victory Fanfare' },
  { value: 'chime', label: 'Soft Bell' },
];

export const EventSheet: React.FC<EventSheetProps> = ({
  project,
  objects,
  variables,
  events,
  onChangeEvents,
  onChangeVariables,
  onPlay,
}) => {
  const [showCode, setShowCode] = useState(false);
  const [newVarName, setNewVarName] = useState('');

  const updateEvent = (id: string, patch: Partial<GameEvent>) => {
    onChangeEvents(events.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  };

  const moveEvent = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= events.length) return;
    const copy = [...events];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    onChangeEvents(copy);
  };

  const duplicateEvent = (ev: GameEvent) => {
    const copy: GameEvent = {
      ...structuredClone(ev),
      id: makeId('ev'),
      label: `${ev.label} (Copy)`,
    };
    copy.conditions.forEach((c) => {
      c.id = makeId('c');
    });
    copy.actions.forEach((a) => {
      a.id = makeId('a');
    });
    onChangeEvents([...events, copy]);
  };

  const addBlankEvent = () => {
    onChangeEvents([
      ...events,
      {
        id: makeId('ev'),
        label: 'New Event Rule',
        enabled: true,
        conditions: [
          { id: makeId('c'), type: 'keyPressed', key: 'KeyE' },
        ],
        actions: [
          { id: makeId('a'), type: 'playSound', sound: 'chime' },
        ],
      },
    ]);
  };

  const addVariable = () => {
    const clean = newVarName.trim().replace(/[^a-zA-Z0-9_]/g, '');
    if (!clean || variables.some((v) => v.name === clean)) return;
    onChangeVariables([...variables, { id: makeId('var'), name: clean, value: 0 }]);
    setNewVarName('');
  };

  const renderTargetSelect = (
    value: string | undefined,
    onChange: (next: string) => void,
    includeCollided = false,
  ) => (
    <select
      value={value ?? (includeCollided ? 'collided' : 'role:player')}
      onChange={(e) => onChange(e.target.value)}
      className="max-w-[148px] rounded border border-white/10 bg-[#14161b] px-2 py-1 text-xs text-slate-100 outline-none focus:border-amber-500"
    >
      {includeCollided && <option value="collided">Collided Object</option>}
      <optgroup label="By Role">
        {ROLE_SELECTORS.map((r) => (
          <option key={r.value} value={r.value}>
            {r.label}
          </option>
        ))}
      </optgroup>
      <optgroup label="Specific Object">
        {objects.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </optgroup>
    </select>
  );

  const renderConditionEditor = (ev: GameEvent, cond: EventCondition) => {
    const patchCond = (patch: Partial<EventCondition>) => {
      updateEvent(ev.id, {
        conditions: ev.conditions.map((c) => (c.id === cond.id ? { ...c, ...patch } : c)),
      });
    };

    return (
      <div
        key={cond.id}
        className="flex flex-wrap items-center gap-1.5 rounded border border-white/8 bg-[#1a1e28] px-2.5 py-2 text-xs"
      >
        <select
          value={cond.type}
          onChange={(e) => {
            const type = e.target.value as ConditionType;
            patchCond({
              type,
              key:
                type === 'keyPressed' || type === 'keyJustPressed' || type === 'keyReleased'
                  ? cond.key ?? 'KeyE'
                  : cond.key,
              objectA:
                type === 'collision' || type.startsWith('object')
                  ? cond.objectA ?? 'role:player'
                  : cond.objectA,
              objectB:
                type === 'collision' || type === 'objectDistance' || type === 'objectNear'
                  ? cond.objectB ?? 'role:collectible'
                  : cond.objectB,
              axis:
                type === 'objectPosition' || type === 'objectRotation' || type === 'objectScale'
                  ? cond.axis ?? 'y'
                  : cond.axis,
              color: type === 'objectColorIs' ? cond.color ?? '#10b981' : cond.color,
              role: type === 'objectRoleIs' ? cond.role ?? 'player' : cond.role,
              varName: type === 'varCompare' ? variables[0]?.name ?? 'Score' : cond.varName,
              op:
                type === 'varCompare' ||
                type === 'elapsedCompare' ||
                type === 'objectPosition' ||
                type === 'objectRotation' ||
                type === 'objectScale'
                  ? '>='
                  : type === 'objectDistance'
                    ? '<='
                    : cond.op,
              value:
                type === 'objectDistance' || type === 'objectNear'
                  ? 3
                  : type === 'randomChance'
                    ? 20
                    : type === 'elapsedCompare'
                      ? 5
                      : type === 'objectScale'
                        ? 1
                        : type === 'varCompare'
                          ? 1
                          : cond.value,
              interval: type === 'everySeconds' ? 2 : cond.interval,
            });
          }}
          className="rounded border border-sky-500/30 bg-[#14161b] px-2 py-1 font-medium text-sky-300 outline-none focus:border-sky-400"
        >
          {CONDITION_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        {cond.type === 'collision' && (
          <>
            {renderTargetSelect(cond.objectA, (v) => patchCond({ objectA: v }))}
            <span className="text-slate-400">hits</span>
            {renderTargetSelect(cond.objectB, (v) => patchCond({ objectB: v }))}
          </>
        )}

        {(cond.type === 'keyPressed' ||
          cond.type === 'keyJustPressed' ||
          cond.type === 'keyReleased') && (
          <>
            <span className="text-slate-400">key</span>
            <select
              value={cond.key ?? 'KeyE'}
              onChange={(e) => patchCond({ key: e.target.value })}
              className="rounded border border-white/10 bg-[#14161b] px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:border-amber-500"
            >
              {KEY_OPTIONS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
          </>
        )}

        {cond.type === 'everySeconds' && (
          <>
            <input
              type="number"
              step={0.5}
              min={0.2}
              value={cond.interval ?? 2}
              onChange={(e) => patchCond({ interval: Math.max(0.2, Number(e.target.value) || 1) })}
              className="w-16 rounded border border-white/10 bg-[#14161b] px-2 py-1 font-mono text-xs text-slate-100 tabular-nums outline-none focus:border-amber-500"
            />
            <span className="text-slate-400">sec</span>
          </>
        )}

        {cond.type === 'varCompare' && (
          <>
            <select
              value={cond.varName ?? variables[0]?.name ?? 'Score'}
              onChange={(e) => patchCond({ varName: e.target.value })}
              className="rounded border border-white/10 bg-[#14161b] px-2 py-1 text-xs text-slate-100 outline-none focus:border-amber-500"
            >
              {variables.map((v) => (
                <option key={v.id} value={v.name}>
                  {v.name}
                </option>
              ))}
            </select>
            <select
              value={cond.op ?? '>='}
              onChange={(e) => patchCond({ op: e.target.value as CompareOp })}
              className="rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-xs text-slate-100 outline-none focus:border-amber-500"
            >
              {['==', '!=', '>', '>=', '<', '<='].map((op) => (
                <option key={op} value={op}>
                  {op}
                </option>
              ))}
            </select>
            <input
              type="number"
              value={cond.value ?? 0}
              onChange={(e) => patchCond({ value: Number(e.target.value) || 0 })}
              className="w-16 rounded border border-white/10 bg-[#14161b] px-2 py-1 font-mono text-xs text-slate-100 tabular-nums outline-none focus:border-amber-500"
            />
          </>
        )}

        {(cond.type === 'objectClicked' ||
          cond.type === 'objectGrounded' ||
          cond.type === 'objectMoving' ||
          cond.type === 'objectVisible') &&
          renderTargetSelect(cond.objectA, (v) => patchCond({ objectA: v }))}

        {(cond.type === 'objectPosition' ||
          cond.type === 'objectRotation' ||
          cond.type === 'objectScale') && (
          <>
            {renderTargetSelect(cond.objectA, (v) => patchCond({ objectA: v }))}
            <select
              value={cond.axis ?? 'y'}
              onChange={(e) => patchCond({ axis: e.target.value as 'x' | 'y' | 'z' })}
              className="rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-xs text-slate-100"
            >
              <option value="x">X</option>
              <option value="y">Y</option>
              <option value="z">Z</option>
            </select>
            <select
              value={cond.op ?? '>='}
              onChange={(e) => patchCond({ op: e.target.value as CompareOp })}
              className="rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-xs text-slate-100"
            >
              {['==', '!=', '>', '>=', '<', '<='].map((op) => (
                <option key={op} value={op}>
                  {op}
                </option>
              ))}
            </select>
            <input
              type="number"
              step={cond.type === 'objectScale' ? 0.1 : cond.type === 'objectRotation' ? 5 : 0.5}
              value={cond.value ?? 0}
              onChange={(e) => patchCond({ value: Number(e.target.value) || 0 })}
              className="w-16 rounded border border-white/10 bg-[#14161b] px-2 py-1 font-mono text-xs text-slate-100 tabular-nums"
            />
          </>
        )}

        {cond.type === 'objectNear' && (
          <>
            {renderTargetSelect(cond.objectA, (v) => patchCond({ objectA: v }))}
            <span className="text-slate-400">within</span>
            <input
              type="number"
              min={0.1}
              step={0.5}
              value={cond.value ?? 3}
              onChange={(e) => patchCond({ value: Math.max(0.1, Number(e.target.value) || 1) })}
              className="w-14 rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-xs text-slate-100 tabular-nums"
            />
            <span className="text-slate-400">m of</span>
            {renderTargetSelect(cond.objectB, (v) => patchCond({ objectB: v }))}
          </>
        )}

        {cond.type === 'objectDistance' && (
          <>
            {renderTargetSelect(cond.objectA, (v) => patchCond({ objectA: v }))}
            <span className="text-slate-400">to</span>
            {renderTargetSelect(cond.objectB, (v) => patchCond({ objectB: v }))}
            <select
              value={cond.op ?? '<='}
              onChange={(e) => patchCond({ op: e.target.value as CompareOp })}
              className="rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-xs text-slate-100"
            >
              {['==', '!=', '>', '>=', '<', '<='].map((op) => (
                <option key={op} value={op}>
                  {op}
                </option>
              ))}
            </select>
            <input
              type="number"
              step={0.5}
              value={cond.value ?? 3}
              onChange={(e) => patchCond({ value: Number(e.target.value) || 0 })}
              className="w-14 rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-xs text-slate-100 tabular-nums"
            />
            <span className="text-slate-400">m</span>
          </>
        )}

        {cond.type === 'objectColorIs' && (
          <>
            {renderTargetSelect(cond.objectA, (v) => patchCond({ objectA: v }))}
            <span className="text-slate-400">is</span>
            <input
              type="color"
              value={cond.color ?? '#10b981'}
              onChange={(e) => patchCond({ color: e.target.value })}
              className="h-6 w-7 cursor-pointer rounded border border-white/10 bg-transparent"
            />
          </>
        )}

        {cond.type === 'objectRoleIs' && (
          <>
            {renderTargetSelect(cond.objectA, (v) => patchCond({ objectA: v }))}
            <span className="text-slate-400">role</span>
            <select
              value={cond.role ?? 'player'}
              onChange={(e) => patchCond({ role: e.target.value as ObjectRole })}
              className="rounded border border-white/10 bg-[#14161b] px-2 py-1 text-xs text-slate-100"
            >
              {['player', 'solid', 'collectible', 'bounce', 'hazard', 'goal', 'decor', 'light'].map(
                (r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ),
              )}
            </select>
          </>
        )}

        {cond.type === 'elapsedCompare' && (
          <>
            <span className="text-slate-400">time</span>
            <select
              value={cond.op ?? '>='}
              onChange={(e) => patchCond({ op: e.target.value as CompareOp })}
              className="rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-xs text-slate-100"
            >
              {['==', '!=', '>', '>=', '<', '<='].map((op) => (
                <option key={op} value={op}>
                  {op}
                </option>
              ))}
            </select>
            <input
              type="number"
              step={0.5}
              value={cond.value ?? 5}
              onChange={(e) => patchCond({ value: Number(e.target.value) || 0 })}
              className="w-16 rounded border border-white/10 bg-[#14161b] px-2 py-1 font-mono text-xs text-slate-100 tabular-nums"
            />
            <span className="text-slate-400">sec</span>
          </>
        )}

        {cond.type === 'randomChance' && (
          <>
            <input
              type="number"
              min={0}
              max={100}
              step={5}
              value={cond.value ?? 20}
              onChange={(e) =>
                patchCond({ value: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
              }
              className="w-16 rounded border border-white/10 bg-[#14161b] px-2 py-1 font-mono text-xs text-slate-100 tabular-nums"
            />
            <span className="text-slate-400">% chance / frame</span>
          </>
        )}

        {ev.conditions.length > 1 && (
          <button
            onClick={() =>
              updateEvent(ev.id, {
                conditions: ev.conditions.filter((c) => c.id !== cond.id),
              })
            }
            className="ml-auto p-0.5 text-slate-500 hover:text-red-400"
            title="Remove condition"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  };

  const renderActionEditor = (ev: GameEvent, action: EventAction) => {
    const patchAction = (patch: Partial<EventAction>) => {
      updateEvent(ev.id, {
        actions: ev.actions.map((a) => (a.id === action.id ? { ...a, ...patch } : a)),
      });
    };

    return (
      <div
        key={action.id}
        className="flex flex-wrap items-center gap-1.5 rounded border border-white/8 bg-[#1a1e28] px-2.5 py-2 text-xs"
      >
        <select
          value={action.type}
          onChange={(e) => {
            const type = e.target.value as ActionType;
            patchAction({
              type,
              target: action.target ?? (type === 'destroy' ? 'collided' : 'role:player'),
              varName: action.varName ?? variables[0]?.name ?? 'Score',
              value: action.value ?? 1,
              sound: action.sound ?? 'coin',
              color: action.color ?? '#fbbf24',
              axis: action.axis ?? (type === 'patrol' ? 'x' : 'y'),
              speed: action.speed ?? (type === 'patrol' ? 1.5 : 120),
              range: action.range ?? 4,
              power: action.power ?? 12,
              vec: action.vec ?? [0, 0.5, 6],
              text: action.text ?? 'Hello!',
            });
          }}
          className="rounded border border-emerald-500/30 bg-[#14161b] px-2 py-1 font-medium text-emerald-300 outline-none focus:border-emerald-400"
        >
          {ACTION_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        {(action.type === 'changeVar' || action.type === 'setVar') && (
          <>
            <select
              value={action.varName ?? variables[0]?.name ?? 'Score'}
              onChange={(e) => patchAction({ varName: e.target.value })}
              className="rounded border border-white/10 bg-[#14161b] px-2 py-1 text-xs text-slate-100 outline-none focus:border-amber-500"
            >
              {variables.map((v) => (
                <option key={v.id} value={v.name}>
                  {v.name}
                </option>
              ))}
            </select>
            <span className="text-slate-400">{action.type === 'changeVar' ? 'by' : 'to'}</span>
            <input
              type="number"
              value={action.value ?? 1}
              onChange={(e) => patchAction({ value: Number(e.target.value) || 0 })}
              className="w-16 rounded border border-white/10 bg-[#14161b] px-2 py-1 font-mono text-xs text-slate-100 tabular-nums outline-none focus:border-amber-500"
            />
          </>
        )}

        {action.type === 'playSound' && (
          <select
            value={action.sound ?? 'coin'}
            onChange={(e) => patchAction({ sound: e.target.value as SoundEffectId })}
            className="rounded border border-white/10 bg-[#14161b] px-2 py-1 text-xs text-slate-100 outline-none focus:border-amber-500"
          >
            {SOUND_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        )}

        {action.type === 'particles' && (
          <>
            {renderTargetSelect(action.target, (v) => patchAction({ target: v }), true)}
            <input
              type="color"
              value={action.color ?? '#fbbf24'}
              onChange={(e) => patchAction({ color: e.target.value })}
              className="h-6 w-7 cursor-pointer rounded border border-white/10 bg-transparent"
            />
          </>
        )}

        {action.type === 'destroy' &&
          renderTargetSelect(action.target, (v) => patchAction({ target: v }), true)}

        {action.type === 'jump' && (
          <>
            {renderTargetSelect(action.target, (v) => patchAction({ target: v }))}
            <span className="text-slate-400">power</span>
            <input
              type="number"
              value={action.power ?? 12}
              onChange={(e) => patchAction({ power: Number(e.target.value) || 10 })}
              className="w-14 rounded border border-white/10 bg-[#14161b] px-2 py-1 font-mono text-xs text-slate-100 tabular-nums outline-none"
            />
          </>
        )}

        {action.type === 'playerControls' && (
          <>
            {renderTargetSelect(action.target, (v) => patchAction({ target: v }))}
            <span className="text-slate-400">spd</span>
            <input
              type="number"
              step={0.5}
              value={action.speed ?? 7.2}
              onChange={(e) => patchAction({ speed: Number(e.target.value) || 7.2 })}
              className="w-14 rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-xs text-slate-100 tabular-nums outline-none"
            />
            <span className="text-slate-400">jmp</span>
            <input
              type="number"
              step={0.5}
              value={action.power ?? 9.8}
              onChange={(e) => patchAction({ power: Number(e.target.value) || 9.8 })}
              className="w-14 rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-xs text-slate-100 tabular-nums outline-none"
            />
          </>
        )}

        {action.type === 'spin' && (
          <>
            {renderTargetSelect(action.target, (v) => patchAction({ target: v }), true)}
            <select
              value={action.axis ?? 'y'}
              onChange={(e) => patchAction({ axis: e.target.value as 'x' | 'y' | 'z' })}
              className="rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-xs text-slate-100"
            >
              <option value="x">X</option>
              <option value="y">Y</option>
              <option value="z">Z</option>
            </select>
            <input
              type="number"
              value={action.speed ?? 120}
              onChange={(e) => patchAction({ speed: Number(e.target.value) || 0 })}
              className="w-16 rounded border border-white/10 bg-[#14161b] px-2 py-1 font-mono text-xs text-slate-100 tabular-nums"
            />
            <span className="text-slate-400">°/s</span>
          </>
        )}

        {action.type === 'patrol' && (
          <>
            {renderTargetSelect(action.target, (v) => patchAction({ target: v }))}
            <select
              value={action.axis ?? 'x'}
              onChange={(e) => patchAction({ axis: e.target.value as 'x' | 'y' | 'z' })}
              className="rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-xs text-slate-100"
            >
              <option value="x">X</option>
              <option value="y">Y</option>
              <option value="z">Z</option>
            </select>
            <span className="text-slate-400">±</span>
            <input
              type="number"
              step={0.5}
              value={action.range ?? 4}
              onChange={(e) => patchAction({ range: Number(e.target.value) || 1 })}
              className="w-14 rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-xs text-slate-100 tabular-nums"
            />
            <span className="text-slate-400">spd</span>
            <input
              type="number"
              step={0.2}
              value={action.speed ?? 1.5}
              onChange={(e) => patchAction({ speed: Number(e.target.value) || 1 })}
              className="w-14 rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-xs text-slate-100 tabular-nums"
            />
          </>
        )}

        {(action.type === 'move' || action.type === 'teleport') && (
          <>
            {renderTargetSelect(action.target, (v) => patchAction({ target: v }))}
            <div className="flex items-center gap-1">
              {(['X', 'Y', 'Z'] as const).map((ax, i) => (
                <input
                  key={ax}
                  type="number"
                  step={0.5}
                  value={(action.vec ?? [0, 0, 0])[i]}
                  onChange={(e) => {
                    const next: [number, number, number] = [...(action.vec ?? [0, 0, 0])];
                    next[i] = Number(e.target.value) || 0;
                    patchAction({ vec: next });
                  }}
                  className="w-12 rounded border border-white/10 bg-[#14161b] px-1.5 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
                  title={ax}
                />
              ))}
            </div>
          </>
        )}

        {action.type === 'setColor' && (
          <>
            {renderTargetSelect(action.target, (v) => patchAction({ target: v }), true)}
            <input
              type="color"
              value={action.color ?? '#10b981'}
              onChange={(e) => patchAction({ color: e.target.value })}
              className="h-6 w-7 cursor-pointer rounded border border-white/10 bg-transparent"
            />
          </>
        )}

        {action.type === 'message' && (
          <input
            type="text"
            value={action.text ?? ''}
            onChange={(e) => patchAction({ text: e.target.value })}
            placeholder="Message shown in Play mode"
            className="min-w-[170px] flex-1 rounded border border-white/10 bg-[#14161b] px-2 py-1 text-xs text-slate-100 outline-none focus:border-amber-500"
          />
        )}

        {ev.actions.length > 1 && (
          <button
            onClick={() =>
              updateEvent(ev.id, {
                actions: ev.actions.filter((a) => a.id !== action.id),
              })
            }
            className="ml-auto p-0.5 text-slate-500 hover:text-red-400"
            title="Remove action"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#15181f]">
      {/* Main Event Sheet */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/8 bg-[#191c23] px-5 py-3">
          <div>
            <h1 className="text-base font-semibold text-white">Visual Event Sheet</h1>
            <p className="text-xs text-slate-400">
              Easy GDevelop-style logic: when conditions match, actions run in Play mode.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowCode((v) => !v)}
              className={`flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                showCode
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                  : 'border-white/10 bg-[#222631] text-slate-300 hover:text-white'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              {showCode ? 'Hide JS' : 'View JS'}
            </button>
            <button
              onClick={addBlankEvent}
              className="flex items-center gap-1.5 rounded border border-white/10 bg-[#252a36] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#303647] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Event
            </button>
            <button
              onClick={onPlay}
              className="flex items-center gap-1.5 rounded bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-[#0b1b14] hover:bg-emerald-400 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Test Game
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div className="flex-1 space-y-3 overflow-y-auto p-5">
            {events.length === 0 && (
              <div className="rounded-lg border border-dashed border-white/15 py-14 text-center text-sm text-slate-400">
                No event rules yet. Click <span className="text-white">Add Event</span> or pick a quick template on the right.
              </div>
            )}

            {events.map((ev, idx) => (
              <div
                key={ev.id}
                className={`rounded-lg border bg-[#1d212b] transition-opacity ${
                  ev.enabled ? 'border-white/10' : 'border-white/6 opacity-55'
                }`}
              >
                {/* Rule Header */}
                <div className="flex items-center gap-2 border-b border-white/8 px-3.5 py-2">
                  <input
                    type="checkbox"
                    checked={ev.enabled}
                    onChange={(e) => updateEvent(ev.id, { enabled: e.target.checked })}
                    className="accent-amber-500"
                    title="Enable or disable rule"
                  />
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <input
                    type="text"
                    value={ev.label}
                    onChange={(e) => updateEvent(ev.id, { label: e.target.value })}
                    className="min-w-0 flex-1 bg-transparent text-xs font-semibold text-slate-100 outline-none focus:text-amber-300"
                  />
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => moveEvent(idx, -1)}
                      disabled={idx === 0}
                      className="rounded p-1 text-slate-400 hover:bg-white/8 hover:text-white disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => moveEvent(idx, 1)}
                      disabled={idx === events.length - 1}
                      className="rounded p-1 text-slate-400 hover:bg-white/8 hover:text-white disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => duplicateEvent(ev)}
                      className="rounded p-1 text-slate-400 hover:bg-white/8 hover:text-white"
                      title="Duplicate event"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => onChangeEvents(events.filter((e) => e.id !== ev.id))}
                      className="rounded p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                      title="Delete event"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* WHEN -> DO columns */}
                <div className="grid grid-cols-1 divide-y divide-white/8 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                  <div className="space-y-2 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-sky-400">
                        When (Conditions)
                      </span>
                      <button
                        onClick={() =>
                          updateEvent(ev.id, {
                            conditions: [
                              ...ev.conditions,
                              { id: makeId('c'), type: 'keyPressed', key: 'KeyE' },
                            ],
                          })
                        }
                        className="flex items-center gap-0.5 text-[11px] text-slate-400 hover:text-sky-300"
                      >
                        <Plus className="h-3 w-3" />
                        Add
                      </button>
                    </div>
                    {ev.conditions.map((c) => renderConditionEditor(ev, c))}
                  </div>

                  <div className="space-y-2 p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-emerald-400">
                        Do (Actions)
                      </span>
                      <button
                        onClick={() =>
                          updateEvent(ev.id, {
                            actions: [
                              ...ev.actions,
                              {
                                id: makeId('a'),
                                type: 'playSound',
                                sound: 'coin',
                              },
                            ],
                          })
                        }
                        className="flex items-center gap-0.5 text-[11px] text-slate-400 hover:text-emerald-300"
                      >
                        <Plus className="h-3 w-3" />
                        Add
                      </button>
                    </div>
                    {ev.actions.map((a) => renderActionEditor(ev, a))}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Optional JS Code Preview */}
          {showCode && (
            <div className="flex w-[360px] shrink-0 flex-col border-l border-white/8 bg-[#12141a]">
              <div className="border-b border-white/8 px-3 py-2 text-xs font-semibold text-slate-300">
                Generated Logic Preview
              </div>
              <pre className="flex-1 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-emerald-200/90">
                {generateEventsCodePreview(project)}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* Right Rail: Variables + Quick Templates */}
      <aside className="flex w-[240px] shrink-0 flex-col overflow-y-auto border-l border-white/8 bg-[#191c23] p-3">
        <div className="mb-5">
          <div className="mb-2 text-xs font-semibold text-slate-300">Game Variables</div>
          <div className="space-y-1.5">
            {variables.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between gap-2 rounded border border-white/8 bg-[#14161b] px-2 py-1.5"
              >
                <span className="truncate text-xs font-medium text-slate-200">{v.name}</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    value={v.value}
                    onChange={(e) =>
                      onChangeVariables(
                        variables.map((item) =>
                          item.id === v.id
                            ? { ...item, value: Number(e.target.value) || 0 }
                            : item,
                        ),
                      )
                    }
                    className="w-14 rounded bg-[#1d212b] px-1.5 py-0.5 text-right font-mono text-xs text-amber-300 tabular-nums outline-none"
                  />
                  {variables.length > 1 && (
                    <button
                      onClick={() => onChangeVariables(variables.filter((item) => item.id !== v.id))}
                      className="text-slate-500 hover:text-red-400"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-1.5">
            <input
              type="text"
              placeholder="New variable…"
              value={newVarName}
              onChange={(e) => setNewVarName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addVariable();
              }}
              className="min-w-0 flex-1 rounded border border-white/10 bg-[#14161b] px-2 py-1 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-amber-500"
            />
            <button
              onClick={addVariable}
              className="rounded bg-[#252a36] px-2 py-1 text-xs font-medium text-amber-300 hover:bg-[#313747]"
            >
              Add
            </button>
          </div>
        </div>

        <div className="border-t border-white/8 pt-4">
          <div className="mb-2 text-xs font-semibold text-slate-300">Quick Event Templates</div>
          <div className="space-y-1.5">
            {EVENT_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                onClick={() => onChangeEvents([...events, tpl.event()])}
                className="flex w-full items-center justify-between rounded border border-white/8 bg-[#222631] px-2.5 py-2 text-left text-xs text-slate-200 hover:border-amber-500/50 hover:bg-[#2a2f3e]"
              >
                <span>{tpl.label}</span>
                <Plus className="h-3.5 w-3.5 text-amber-400" />
              </button>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
};
