import React, { useMemo, useRef, useState } from 'react';
import {
  LayoutGrid,
  Play,
  Plus,
  RefreshCw,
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
  NodeGraphData,
  NodeKind,
  SceneObjectData,
  ScriptEdge,
  ScriptNode,
  SoundEffectId,
} from '../types/editor';
import { makeId } from '../data/presets';
import {
  autoArrangeGraph,
  buildNodeGraphFromEvents,
  compileNodeGraphToEvents,
} from '../engine/nodeCompiler';

interface NodeScriptEditorProps {
  objects: SceneObjectData[];
  variables: GameVariable[];
  graph: NodeGraphData;
  currentEvents: GameEvent[];
  onChangeGraph: (nextGraph: NodeGraphData, compiledEvents: GameEvent[]) => void;
  onPlay: () => void;
}

const NODE_WIDTH = 228;

const ROLE_SELECTORS = [
  { value: 'role:player', label: 'Any Player' },
  { value: 'role:collectible', label: 'Any Collectible' },
  { value: 'role:bounce', label: 'Any Bounce Pad' },
  { value: 'role:hazard', label: 'Any Enemy / Hazard' },
  { value: 'role:goal', label: 'Any Goal Gate' },
  { value: 'role:solid', label: 'Any Solid' },
  { value: 'role:decor', label: 'Any Decor' },
];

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

const SOUND_OPTIONS: { value: SoundEffectId; label: string }[] = [
  { value: 'coin', label: 'Coin Chime' },
  { value: 'jump', label: 'Jump Pop' },
  { value: 'bounce', label: 'Spring Boing' },
  { value: 'hurt', label: 'Hit Buzz' },
  { value: 'win', label: 'Victory Fanfare' },
  { value: 'chime', label: 'Soft Bell' },
];

const EVENT_PALETTE: { label: string; condition: () => EventCondition }[] = [
  {
    label: 'On Collision',
    condition: () => ({
      id: makeId('c'),
      type: 'collision',
      objectA: 'role:player',
      objectB: 'role:collectible',
    }),
  },
  {
    label: 'Key Pressed',
    condition: () => ({ id: makeId('c'), type: 'keyPressed', key: 'KeyE' }),
  },
  {
    label: 'Every Frame',
    condition: () => ({ id: makeId('c'), type: 'always' }),
  },
  {
    label: 'Every N Sec',
    condition: () => ({ id: makeId('c'), type: 'everySeconds', interval: 2 }),
  },
  {
    label: 'Scene Start',
    condition: () => ({ id: makeId('c'), type: 'onStart' }),
  },
  {
    label: 'Object Clicked',
    condition: () => ({ id: makeId('c'), type: 'objectClicked', objectA: 'role:solid' }),
  },
  {
    label: 'Object Near',
    condition: () => ({
      id: makeId('c'),
      type: 'objectNear',
      objectA: 'role:player',
      objectB: 'role:goal',
      value: 3,
    }),
  },
  {
    label: 'Object Position',
    condition: () => ({
      id: makeId('c'),
      type: 'objectPosition',
      objectA: 'role:player',
      axis: 'y',
      op: '>=',
      value: 2,
    }),
  },
  {
    label: 'Object Grounded',
    condition: () => ({ id: makeId('c'), type: 'objectGrounded', objectA: 'role:player' }),
  },
  {
    label: 'Object Moving',
    condition: () => ({ id: makeId('c'), type: 'objectMoving', objectA: 'role:player' }),
  },
  {
    label: 'Key Just Pressed',
    condition: () => ({ id: makeId('c'), type: 'keyJustPressed', key: 'Space' }),
  },
  {
    label: 'Key Released',
    condition: () => ({ id: makeId('c'), type: 'keyReleased', key: 'Space' }),
  },
  {
    label: 'Elapsed Time',
    condition: () => ({ id: makeId('c'), type: 'elapsedCompare', op: '>=', value: 5 }),
  },
  {
    label: 'Random Chance',
    condition: () => ({ id: makeId('c'), type: 'randomChance', value: 20 }),
  },
];

const ACTION_PALETTE: { label: string; action: (varName: string) => EventAction }[] = [
  {
    label: 'Character Controls',
    action: () => ({ id: makeId('a'), type: 'playerControls', target: 'role:player', speed: 7.2, power: 9.8 }),
  },
  {
    label: 'Change Variable',
    action: (v) => ({ id: makeId('a'), type: 'changeVar', varName: v, value: 1 }),
  },
  {
    label: 'Play Sound',
    action: () => ({ id: makeId('a'), type: 'playSound', sound: 'coin' }),
  },
  {
    label: 'Spawn Particles',
    action: () => ({ id: makeId('a'), type: 'particles', target: 'collided', color: '#fbbf24' }),
  },
  {
    label: 'Destroy Object',
    action: () => ({ id: makeId('a'), type: 'destroy', target: 'collided' }),
  },
  {
    label: 'Jump / Launch',
    action: () => ({ id: makeId('a'), type: 'jump', target: 'role:player', power: 13 }),
  },
  {
    label: 'Spin Object',
    action: () => ({ id: makeId('a'), type: 'spin', target: 'role:collectible', axis: 'y', speed: 120 }),
  },
  {
    label: 'Patrol Object',
    action: () => ({ id: makeId('a'), type: 'patrol', target: 'role:hazard', axis: 'x', range: 4, speed: 1.5 }),
  },
  {
    label: 'Change Color',
    action: () => ({ id: makeId('a'), type: 'setColor', target: 'role:solid', color: '#10b981' }),
  },
  {
    label: 'Teleport Object',
    action: () => ({ id: makeId('a'), type: 'teleport', target: 'role:player', vec: [0, 0.5, 6] }),
  },
  {
    label: 'Show Message',
    action: () => ({ id: makeId('a'), type: 'message', text: 'Triggered!' }),
  },
  {
    label: 'Win Level',
    action: () => ({ id: makeId('a'), type: 'win' }),
  },
  {
    label: 'Restart Level',
    action: () => ({ id: makeId('a'), type: 'restart' }),
  },
];

function getNodeTitle(node: ScriptNode): string {
  if (node.kind === 'event' && node.condition) {
    switch (node.condition.type) {
      case 'collision':
        return 'On Collision';
      case 'keyPressed':
        return 'Key Pressed';
      case 'always':
        return 'Every Frame';
      case 'everySeconds':
        return 'Timer';
      case 'onStart':
        return 'Scene Start';
      case 'objectClicked':
        return 'On Click';
      case 'keyJustPressed':
        return 'Key Just Pressed';
      case 'keyReleased':
        return 'Key Released';
      case 'mouseClicked':
        return 'Mouse Clicked';
      case 'elapsedCompare':
        return 'Elapsed Time';
      case 'randomChance':
        return 'Random Chance';
      case 'objectPosition':
        return 'Object Position';
      case 'objectRotation':
        return 'Object Rotation';
      case 'objectScale':
        return 'Object Scale';
      case 'objectDistance':
        return 'Object Distance';
      case 'objectNear':
        return 'Object Near';
      case 'objectGrounded':
        return 'Object Grounded';
      case 'objectMoving':
        return 'Object Moving';
      case 'objectVisible':
        return 'Object Visible';
      case 'objectColorIs':
        return 'Object Color';
      case 'objectRoleIs':
        return 'Object Role';
      case 'varCompare':
        return 'Variable Check';
    }
  }
  if (node.kind === 'condition') return 'If Variable';
  if (node.kind === 'action' && node.action) {
    switch (node.action.type) {
      case 'changeVar':
        return 'Change Variable';
      case 'setVar':
        return 'Set Variable';
      case 'playSound':
        return 'Play Sound';
      case 'particles':
        return 'Particles';
      case 'destroy':
        return 'Destroy';
      case 'jump':
        return 'Jump / Launch';
      case 'spin':
        return 'Spin';
      case 'patrol':
        return 'Patrol';
      case 'move':
        return 'Move';
      case 'teleport':
        return 'Teleport';
      case 'setColor':
        return 'Change Color';
      case 'message':
        return 'Show Message';
      case 'win':
        return 'Win Level';
      case 'restart':
        return 'Restart Level';
      case 'loadScene':
        return 'Load Scene';
      case 'playerControls':
        return 'Character Controls';
    }
  }
  return 'Node';
}

function getHeaderClass(kind: NodeKind): string {
  if (kind === 'event') return 'bg-sky-600/30 border-sky-500/40 text-sky-200';
  if (kind === 'condition') return 'bg-amber-600/30 border-amber-500/40 text-amber-200';
  return 'bg-emerald-600/30 border-emerald-500/40 text-emerald-200';
}

function getWireColor(kind: NodeKind | undefined): string {
  if (kind === 'event') return '#38bdf8';
  if (kind === 'condition') return '#fbbf24';
  return '#34d399';
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.max(60, Math.abs(x2 - x1) * 0.5);
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

export const NodeScriptEditor: React.FC<NodeScriptEditorProps> = ({
  objects,
  variables,
  graph,
  currentEvents,
  onChangeGraph,
  onPlay,
}) => {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [pan, setPan] = useState({ x: 20, y: 12 });
  const [panning, setPanning] = useState<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [draggingNode, setDraggingNode] = useState<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
  const [mouseWorld, setMouseWorld] = useState<{ x: number; y: number } | null>(null);

  const commit = (next: NodeGraphData) => {
    const compiled = compileNodeGraphToEvents(next);
    onChangeGraph(next, compiled);
  };

  const compiledCount = useMemo(
    () => compileNodeGraphToEvents(graph).length,
    [graph],
  );

  const addNode = (kind: NodeKind, payload: { condition?: EventCondition; action?: EventAction; label?: string }) => {
    const offset = (graph.nodes.length % 5) * 28;
    const node: ScriptNode = {
      id: makeId('n'),
      kind,
      x: Math.round((kind === 'event' ? 80 : kind === 'condition' ? 350 : 620) - pan.x + offset),
      y: Math.round(90 - pan.y + offset),
      ...payload,
    };
    commit({ ...graph, nodes: [...graph.nodes, node] });
  };

  const deleteNode = (id: string) => {
    commit({
      nodes: graph.nodes.filter((n) => n.id !== id),
      edges: graph.edges.filter((e) => e.from !== id && e.to !== id),
    });
  };

  const updateNodeCondition = (id: string, patch: Partial<EventCondition>) => {
    commit({
      ...graph,
      nodes: graph.nodes.map((n) =>
        n.id === id && n.condition
          ? { ...n, condition: { ...n.condition, ...patch } }
          : n,
      ),
    });
  };

  const updateNodeAction = (id: string, patch: Partial<EventAction>) => {
    commit({
      ...graph,
      nodes: graph.nodes.map((n) =>
        n.id === id && n.action
          ? { ...n, action: { ...n.action, ...patch } }
          : n,
      ),
    });
  };

  const connectEdge = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const fromNode = graph.nodes.find((n) => n.id === fromId);
    const toNode = graph.nodes.find((n) => n.id === toId);
    if (!fromNode || !toNode) return;
    if (toNode.kind === 'event') return; // events only start chains
    if (graph.edges.some((e) => e.from === fromId && e.to === toId)) return;
    const edge: ScriptEdge = { id: makeId('e'), from: fromId, to: toId };
    commit({ ...graph, edges: [...graph.edges, edge] });
  };

  const deleteEdge = (edgeId: string) => {
    commit({ ...graph, edges: graph.edges.filter((e) => e.id !== edgeId) });
  };

  const getPortPos = (node: ScriptNode, side: 'in' | 'out') => ({
    x: side === 'in' ? node.x : node.x + NODE_WIDTH,
    y: node.y + 44,
  });

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (draggingNode) {
      const dx = e.clientX - draggingNode.startX;
      const dy = e.clientY - draggingNode.startY;
      const nextNodes = graph.nodes.map((n) =>
        n.id === draggingNode.id
          ? { ...n, x: Math.round(draggingNode.origX + dx), y: Math.round(draggingNode.origY + dy) }
          : n,
      );
      onChangeGraph({ ...graph, nodes: nextNodes }, compileNodeGraphToEvents({ ...graph, nodes: nextNodes }));
    } else if (panning) {
      setPan({
        x: panning.origX + (e.clientX - panning.startX),
        y: panning.origY + (e.clientY - panning.startY),
      });
    } else if (connectingFrom && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      setMouseWorld({
        x: e.clientX - rect.left - pan.x,
        y: e.clientY - rect.top - pan.y,
      });
    }
  };

  const handleCanvasPointerUp = () => {
    setDraggingNode(null);
    setPanning(null);
  };

  const renderTargetSelect = (
    value: string | undefined,
    onChange: (next: string) => void,
    includeCollided = false,
  ) => (
    <select
      value={value ?? (includeCollided ? 'collided' : 'role:player')}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded border border-white/10 bg-[#12141a] px-2 py-1 text-[11px] text-slate-100 outline-none focus:border-amber-500"
    >
      {includeCollided && <option value="collided">Collided Object</option>}
      <optgroup label="By Role">
        {ROLE_SELECTORS.map((r) => (
          <option key={r.value} value={r.value}>
            {r.label}
          </option>
        ))}
      </optgroup>
      <optgroup label="Scene Objects">
        {objects.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </optgroup>
    </select>
  );

  const renderNodeBody = (node: ScriptNode) => {
    if (node.condition) {
      const c = node.condition;
      return (
        <div className="space-y-1.5 text-[11px]">
          {c.type === 'collision' && (
            <>
              {renderTargetSelect(c.objectA, (v) => updateNodeCondition(node.id, { objectA: v }))}
              <div className="text-center text-[10px] text-slate-500">hits</div>
              {renderTargetSelect(c.objectB, (v) => updateNodeCondition(node.id, { objectB: v }))}
            </>
          )}
          {(c.type === 'keyPressed' ||
            c.type === 'keyJustPressed' ||
            c.type === 'keyReleased') && (
            <select
              value={c.key ?? 'KeyE'}
              onChange={(e) => updateNodeCondition(node.id, { key: e.target.value })}
              className="w-full rounded border border-white/10 bg-[#12141a] px-2 py-1 font-mono text-[11px] text-slate-100 outline-none"
            >
              {KEY_OPTIONS.map((k) => (
                <option key={k.value} value={k.value}>
                  Key: {k.label}
                </option>
              ))}
            </select>
          )}
          {c.type === 'everySeconds' && (
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Every</span>
              <input
                type="number"
                step={0.5}
                min={0.2}
                value={c.interval ?? 2}
                onChange={(e) =>
                  updateNodeCondition(node.id, { interval: Math.max(0.2, Number(e.target.value) || 1) })
                }
                className="w-16 rounded border border-white/10 bg-[#12141a] px-2 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
              />
              <span className="text-slate-400">sec</span>
            </div>
          )}
          {(c.type === 'objectClicked' ||
            c.type === 'objectGrounded' ||
            c.type === 'objectMoving' ||
            c.type === 'objectVisible') &&
            renderTargetSelect(c.objectA, (v) => updateNodeCondition(node.id, { objectA: v }))}
          {(c.type === 'objectNear' || c.type === 'objectDistance') && (
            <div className="space-y-1">
              {renderTargetSelect(c.objectA, (v) => updateNodeCondition(node.id, { objectA: v }))}
              {renderTargetSelect(c.objectB, (v) => updateNodeCondition(node.id, { objectB: v }))}
              <div className="flex items-center gap-1">
                <span className="text-slate-400">Dist</span>
                <input
                  type="number"
                  step={0.5}
                  value={c.value ?? 3}
                  onChange={(e) => updateNodeCondition(node.id, { value: Number(e.target.value) || 1 })}
                  className="w-14 rounded border border-white/10 bg-[#12141a] px-1.5 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
                />
                <span className="text-slate-400">m</span>
              </div>
            </div>
          )}
          {(c.type === 'objectPosition' ||
            c.type === 'objectRotation' ||
            c.type === 'objectScale') && (
            <div className="space-y-1">
              {renderTargetSelect(c.objectA, (v) => updateNodeCondition(node.id, { objectA: v }))}
              <div className="flex items-center gap-1">
                <select
                  value={c.axis ?? 'y'}
                  onChange={(e) => updateNodeCondition(node.id, { axis: e.target.value as 'x' | 'y' | 'z' })}
                  className="rounded border border-white/10 bg-[#12141a] px-1 py-1 font-mono text-[11px] text-slate-100"
                >
                  <option value="x">X</option>
                  <option value="y">Y</option>
                  <option value="z">Z</option>
                </select>
                <select
                  value={c.op ?? '>='}
                  onChange={(e) => updateNodeCondition(node.id, { op: e.target.value as CompareOp })}
                  className="rounded border border-white/10 bg-[#12141a] px-1 py-1 font-mono text-[11px] text-slate-100"
                >
                  {['==', '!=', '>', '>=', '<', '<='].map((op) => (
                    <option key={op} value={op}>{op}</option>
                  ))}
                </select>
                <input
                  type="number"
                  step={0.5}
                  value={c.value ?? 0}
                  onChange={(e) => updateNodeCondition(node.id, { value: Number(e.target.value) || 0 })}
                  className="w-14 rounded border border-white/10 bg-[#12141a] px-1.5 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
                />
              </div>
            </div>
          )}
          {c.type === 'elapsedCompare' && (
            <div className="flex items-center gap-1">
              <span className="text-slate-400">Time</span>
              <select
                value={c.op ?? '>='}
                onChange={(e) => updateNodeCondition(node.id, { op: e.target.value as CompareOp })}
                className="rounded border border-white/10 bg-[#12141a] px-1 py-1 font-mono text-[11px] text-slate-100"
              >
                {['==', '!=', '>', '>=', '<', '<='].map((op) => (
                  <option key={op} value={op}>{op}</option>
                ))}
              </select>
              <input
                type="number"
                step={0.5}
                value={c.value ?? 5}
                onChange={(e) => updateNodeCondition(node.id, { value: Number(e.target.value) || 0 })}
                className="w-14 rounded border border-white/10 bg-[#12141a] px-1.5 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
              />
              <span className="text-slate-400">s</span>
            </div>
          )}
          {c.type === 'randomChance' && (
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={0}
                max={100}
                step={5}
                value={c.value ?? 20}
                onChange={(e) =>
                  updateNodeCondition(node.id, { value: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                }
                className="w-14 rounded border border-white/10 bg-[#12141a] px-1.5 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
              />
              <span className="text-slate-400">% chance</span>
            </div>
          )}
          {c.type === 'varCompare' && (
            <div className="flex items-center gap-1">
              <select
                value={c.varName ?? variables[0]?.name ?? 'Score'}
                onChange={(e) => updateNodeCondition(node.id, { varName: e.target.value })}
                className="min-w-0 flex-1 rounded border border-white/10 bg-[#12141a] px-1.5 py-1 text-[11px] text-slate-100"
              >
                {variables.map((v) => (
                  <option key={v.id} value={v.name}>
                    {v.name}
                  </option>
                ))}
              </select>
              <select
                value={c.op ?? '>='}
                onChange={(e) => updateNodeCondition(node.id, { op: e.target.value as CompareOp })}
                className="rounded border border-white/10 bg-[#12141a] px-1 py-1 font-mono text-[11px] text-slate-100"
              >
                {['==', '!=', '>', '>=', '<', '<='].map((op) => (
                  <option key={op} value={op}>
                    {op}
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={c.value ?? 0}
                onChange={(e) => updateNodeCondition(node.id, { value: Number(e.target.value) || 0 })}
                className="w-12 rounded border border-white/10 bg-[#12141a] px-1.5 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
              />
            </div>
          )}
          {c.type === 'always' && (
            <div className="text-[11px] text-slate-400">Runs continuously every frame.</div>
          )}
          {c.type === 'onStart' && (
            <div className="text-[11px] text-slate-400">Runs once when Play begins.</div>
          )}
        </div>
      );
    }

    if (node.action) {
      const a = node.action;
      return (
        <div className="space-y-1.5 text-[11px]">
          {(a.type === 'changeVar' || a.type === 'setVar') && (
            <div className="flex items-center gap-1.5">
              <select
                value={a.varName ?? variables[0]?.name ?? 'Score'}
                onChange={(e) => updateNodeAction(node.id, { varName: e.target.value })}
                className="min-w-0 flex-1 rounded border border-white/10 bg-[#12141a] px-1.5 py-1 text-[11px] text-slate-100"
              >
                {variables.map((v) => (
                  <option key={v.id} value={v.name}>
                    {v.name}
                  </option>
                ))}
              </select>
              <span className="text-slate-500">{a.type === 'changeVar' ? '+=' : '='}</span>
              <input
                type="number"
                value={a.value ?? 1}
                onChange={(e) => updateNodeAction(node.id, { value: Number(e.target.value) || 0 })}
                className="w-14 rounded border border-white/10 bg-[#12141a] px-1.5 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
              />
            </div>
          )}
          {a.type === 'playSound' && (
            <select
              value={a.sound ?? 'coin'}
              onChange={(e) => updateNodeAction(node.id, { sound: e.target.value as SoundEffectId })}
              className="w-full rounded border border-white/10 bg-[#12141a] px-2 py-1 text-[11px] text-slate-100"
            >
              {SOUND_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          )}
          {(a.type === 'destroy' || a.type === 'particles' || a.type === 'setColor') && (
            <div className="space-y-1.5">
              {renderTargetSelect(a.target, (v) => updateNodeAction(node.id, { target: v }), true)}
              {(a.type === 'particles' || a.type === 'setColor') && (
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={a.color ?? '#fbbf24'}
                    onChange={(e) => updateNodeAction(node.id, { color: e.target.value })}
                    className="h-5 w-7 cursor-pointer rounded border border-white/10 bg-transparent"
                  />
                  <span className="font-mono text-[10px] text-slate-400">{a.color ?? '#fbbf24'}</span>
                </div>
              )}
            </div>
          )}
          {a.type === 'jump' && (
            <div className="space-y-1.5">
              {renderTargetSelect(a.target, (v) => updateNodeAction(node.id, { target: v }))}
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Power</span>
                <input
                  type="number"
                  value={a.power ?? 12}
                  onChange={(e) => updateNodeAction(node.id, { power: Number(e.target.value) || 10 })}
                  className="w-16 rounded border border-white/10 bg-[#12141a] px-1.5 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
                />
              </div>
            </div>
          )}
          {a.type === 'playerControls' && (
            <div className="space-y-1.5">
              {renderTargetSelect(a.target, (v) => updateNodeAction(node.id, { target: v }))}
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Spd</span>
                <input
                  type="number"
                  step={0.5}
                  value={a.speed ?? 7.2}
                  onChange={(e) => updateNodeAction(node.id, { speed: Number(e.target.value) || 7.2 })}
                  className="w-12 rounded border border-white/10 bg-[#12141a] px-1 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
                />
                <span className="text-slate-400">Jmp</span>
                <input
                  type="number"
                  step={0.5}
                  value={a.power ?? 9.8}
                  onChange={(e) => updateNodeAction(node.id, { power: Number(e.target.value) || 9.8 })}
                  className="w-12 rounded border border-white/10 bg-[#12141a] px-1 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
                />
              </div>
            </div>
          )}
          {a.type === 'spin' && (
            <div className="space-y-1.5">
              {renderTargetSelect(a.target, (v) => updateNodeAction(node.id, { target: v }), true)}
              <div className="flex items-center gap-1.5">
                <select
                  value={a.axis ?? 'y'}
                  onChange={(e) => updateNodeAction(node.id, { axis: e.target.value as 'x' | 'y' | 'z' })}
                  className="rounded border border-white/10 bg-[#12141a] px-1.5 py-1 font-mono text-[11px] text-slate-100"
                >
                  <option value="x">X</option>
                  <option value="y">Y</option>
                  <option value="z">Z</option>
                </select>
                <input
                  type="number"
                  value={a.speed ?? 120}
                  onChange={(e) => updateNodeAction(node.id, { speed: Number(e.target.value) || 0 })}
                  className="w-16 rounded border border-white/10 bg-[#12141a] px-1.5 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
                />
                <span className="text-slate-400">°/s</span>
              </div>
            </div>
          )}
          {a.type === 'patrol' && (
            <div className="space-y-1.5">
              {renderTargetSelect(a.target, (v) => updateNodeAction(node.id, { target: v }))}
              <div className="flex items-center gap-1">
                <select
                  value={a.axis ?? 'x'}
                  onChange={(e) => updateNodeAction(node.id, { axis: e.target.value as 'x' | 'y' | 'z' })}
                  className="rounded border border-white/10 bg-[#12141a] px-1.5 py-1 font-mono text-[11px] text-slate-100"
                >
                  <option value="x">X</option>
                  <option value="y">Y</option>
                  <option value="z">Z</option>
                </select>
                <input
                  type="number"
                  step={0.5}
                  value={a.range ?? 4}
                  onChange={(e) => updateNodeAction(node.id, { range: Number(e.target.value) || 1 })}
                  className="w-12 rounded border border-white/10 bg-[#12141a] px-1 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
                  title="Range"
                />
                <input
                  type="number"
                  step={0.2}
                  value={a.speed ?? 1.5}
                  onChange={(e) => updateNodeAction(node.id, { speed: Number(e.target.value) || 1 })}
                  className="w-12 rounded border border-white/10 bg-[#12141a] px-1 py-1 font-mono text-[11px] text-slate-100 tabular-nums"
                  title="Speed"
                />
              </div>
            </div>
          )}
          {(a.type === 'teleport' || a.type === 'move') && (
            <div className="space-y-1.5">
              {renderTargetSelect(a.target, (v) => updateNodeAction(node.id, { target: v }))}
              <div className="grid grid-cols-3 gap-1">
                {(['X', 'Y', 'Z'] as const).map((ax, i) => (
                  <input
                    key={ax}
                    type="number"
                    step={0.5}
                    value={(a.vec ?? [0, 0, 0])[i]}
                    onChange={(e) => {
                      const vec: [number, number, number] = [...(a.vec ?? [0, 0, 0])];
                      vec[i] = Number(e.target.value) || 0;
                      updateNodeAction(node.id, { vec });
                    }}
                    className="rounded border border-white/10 bg-[#12141a] px-1.5 py-1 font-mono text-[10px] text-slate-100 tabular-nums"
                    title={ax}
                  />
                ))}
              </div>
            </div>
          )}
          {a.type === 'message' && (
            <input
              type="text"
              value={a.text ?? ''}
              onChange={(e) => updateNodeAction(node.id, { text: e.target.value })}
              className="w-full rounded border border-white/10 bg-[#12141a] px-2 py-1 text-[11px] text-slate-100 outline-none"
              placeholder="Message text"
            />
          )}
          {a.type === 'win' && (
            <div className="text-[11px] text-emerald-300/80">Completes the current level.</div>
          )}
          {a.type === 'restart' && (
            <div className="text-[11px] text-slate-400">Resets scene and variables.</div>
          )}
        </div>
      );
    }

    return null;
  };

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#13161c]">
      {/* Left Node Palette */}
      <aside className="flex w-[212px] shrink-0 flex-col overflow-y-auto border-r border-white/8 bg-[#191c23] p-3">
        <div className="mb-3">
          <div className="mb-1.5 text-[11px] font-semibold text-sky-400">Event Nodes</div>
          <div className="space-y-1">
            {EVENT_PALETTE.map((item) => (
              <button
                key={item.label}
                onClick={() => addNode('event', { label: item.label, condition: item.condition() })}
                className="flex w-full items-center justify-between rounded border border-sky-500/20 bg-[#202430] px-2.5 py-1.5 text-left text-[11px] text-slate-200 hover:border-sky-400/60"
              >
                <span>{item.label}</span>
                <Plus className="h-3 w-3 text-sky-400" />
              </button>
            ))}
          </div>
        </div>

        <div className="mb-3 border-t border-white/8 pt-3">
          <div className="mb-1.5 text-[11px] font-semibold text-amber-400">Condition Node</div>
          <button
            onClick={() =>
              addNode('condition', {
                condition: {
                  id: makeId('c'),
                  type: 'varCompare',
                  varName: variables[0]?.name ?? 'Score',
                  op: '>=',
                  value: 1,
                },
              })
            }
            className="flex w-full items-center justify-between rounded border border-amber-500/25 bg-[#202430] px-2.5 py-1.5 text-left text-[11px] text-slate-200 hover:border-amber-400/60"
          >
            <span>If Variable</span>
            <Plus className="h-3 w-3 text-amber-400" />
          </button>
        </div>

        <div className="border-t border-white/8 pt-3">
          <div className="mb-1.5 text-[11px] font-semibold text-emerald-400">Action Nodes</div>
          <div className="space-y-1">
            {ACTION_PALETTE.map((item) => (
              <button
                key={item.label}
                onClick={() =>
                  addNode('action', {
                    action: item.action(variables[0]?.name ?? 'Score'),
                  })
                }
                className="flex w-full items-center justify-between rounded border border-emerald-500/20 bg-[#202430] px-2.5 py-1.5 text-left text-[11px] text-slate-200 hover:border-emerald-400/60"
              >
                <span>{item.label}</span>
                <Plus className="h-3 w-3 text-emerald-400" />
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Main Node Graph Canvas */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/8 bg-[#191c23] px-4 py-2.5">
          <div className="flex items-center gap-3">
            <h1 className="text-sm font-semibold text-white">Node Script Graph</h1>
            <span className="text-xs text-slate-500 tabular-nums">
              {graph.nodes.length} nodes · {graph.edges.length} wires · {compiledCount} active rules
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => commit(buildNodeGraphFromEvents(currentEvents))}
              className="flex items-center gap-1.5 rounded border border-white/10 bg-[#232733] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#2d3242] whitespace-nowrap"
              title="Rebuild graph from Event Sheet rules"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync from Events
            </button>
            <button
              onClick={() => commit(autoArrangeGraph(graph))}
              className="flex items-center gap-1.5 rounded border border-white/10 bg-[#232733] px-2.5 py-1.5 text-xs text-slate-200 hover:bg-[#2d3242] whitespace-nowrap"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Auto-Layout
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

        <div
          ref={canvasRef}
          className="relative flex-1 overflow-hidden cursor-grab active:cursor-grabbing"
          style={{
            backgroundColor: '#12151c',
            backgroundImage:
              'radial-gradient(rgba(148, 163, 184, 0.16) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
            backgroundPosition: `${pan.x}px ${pan.y}px`,
          }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget || (e.target as Element).tagName === 'svg') {
              if (connectingFrom) {
                setConnectingFrom(null);
                setMouseWorld(null);
                return;
              }
              setPanning({
                startX: e.clientX,
                startY: e.clientY,
                origX: pan.x,
                origY: pan.y,
              });
            }
          }}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
        >
          {/* SVG Wires Layer */}
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px)` }}
          >
            {graph.edges.map((edge) => {
              const fromNode = graph.nodes.find((n) => n.id === edge.from);
              const toNode = graph.nodes.find((n) => n.id === edge.to);
              if (!fromNode || !toNode) return null;
              const p1 = getPortPos(fromNode, 'out');
              const p2 = getPortPos(toNode, 'in');
              const color = getWireColor(fromNode.kind);
              const midX = (p1.x + p2.x) / 2;
              const midY = (p1.y + p2.y) / 2;
              return (
                <g key={edge.id} className="pointer-events-auto group">
                  <path
                    d={bezierPath(p1.x, p1.y, p2.x, p2.y)}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.5}
                    strokeOpacity={0.85}
                  />
                  <circle
                    cx={midX}
                    cy={midY}
                    r={8}
                    fill="#191c23"
                    stroke={color}
                    strokeWidth={1.5}
                    className="cursor-pointer opacity-0 transition-opacity group-hover:opacity-100"
                    onClick={() => deleteEdge(edge.id)}
                  />
                  <text
                    x={midX}
                    y={midY + 3.5}
                    textAnchor="middle"
                    fontSize={10}
                    fill="#f8fafc"
                    className="pointer-events-none opacity-0 group-hover:opacity-100"
                  >
                    ×
                  </text>
                </g>
              );
            })}

            {connectingFrom && mouseWorld && (() => {
              const fromNode = graph.nodes.find((n) => n.id === connectingFrom);
              if (!fromNode) return null;
              const p1 = getPortPos(fromNode, 'out');
              return (
                <path
                  d={bezierPath(p1.x, p1.y, mouseWorld.x, mouseWorld.y)}
                  fill="none"
                  stroke="#fbbf24"
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                />
              );
            })()}
          </svg>

          {/* Nodes Layer */}
          <div
            className="absolute inset-0"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px)` }}
          >
            {graph.nodes.map((node) => {
              const isConnectingSource = connectingFrom === node.id;
              return (
                <div
                  key={node.id}
                  style={{ left: node.x, top: node.y, width: NODE_WIDTH }}
                  className="absolute rounded-lg border border-white/12 bg-[#1c202a] shadow-lg"
                >
                  {/* Header (drag handle) */}
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setDraggingNode({
                        id: node.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: node.x,
                        origY: node.y,
                      });
                    }}
                    className={`flex cursor-move items-center justify-between rounded-t-lg border-b px-2.5 py-1.5 ${getHeaderClass(node.kind)}`}
                  >
                    <span className="truncate text-[11px] font-semibold">
                      {getNodeTitle(node)}
                    </span>
                    <button
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => deleteNode(node.id)}
                      className="text-slate-400 hover:text-red-400"
                      title="Delete node"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>

                  {/* Body */}
                  <div className="p-2.5">{renderNodeBody(node)}</div>

                  {/* Input Socket (left) */}
                  {node.kind !== 'event' && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => {
                        if (connectingFrom) {
                          connectEdge(connectingFrom, node.id);
                          setConnectingFrom(null);
                          setMouseWorld(null);
                        }
                      }}
                      title="Connect wire here"
                      className={`absolute -left-2.5 top-[38px] h-4 w-4 rounded-full border-2 border-[#12151c] transition-transform hover:scale-125 ${
                        connectingFrom ? 'bg-amber-400' : 'bg-slate-400'
                      }`}
                    />
                  )}

                  {/* Output Socket (right) */}
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (connectingFrom === node.id) {
                        setConnectingFrom(null);
                        setMouseWorld(null);
                      } else {
                        setConnectingFrom(node.id);
                      }
                    }}
                    title="Start wire connection"
                    className={`absolute -right-2.5 top-[38px] h-4 w-4 rounded-full border-2 border-[#12151c] transition-transform hover:scale-125 ${
                      isConnectingSource
                        ? 'bg-amber-400 scale-125'
                        : node.kind === 'event'
                          ? 'bg-sky-400'
                          : node.kind === 'condition'
                            ? 'bg-amber-400'
                            : 'bg-emerald-400'
                    }`}
                  />
                </div>
              );
            })}
          </div>

          {connectingFrom && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md border border-amber-500/40 bg-[#14161b]/95 px-3 py-1 text-xs text-amber-300">
              Click any left-side dot on a Condition or Action node to connect · Click background to cancel
            </div>
          )}
          {!connectingFrom && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md border border-white/8 bg-[#14161b]/90 px-3 py-1 text-[11px] text-slate-400 whitespace-nowrap">
              Drag node headers to move · Click right dot → left dot to wire · Hover wire center × to disconnect
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
