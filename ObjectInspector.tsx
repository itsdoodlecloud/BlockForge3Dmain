import React from 'react';
import {
  ArrowDownToLine,
  Copy,
  FileCode2,
  GitBranch,
  RotateCcw,
  Shapes,
  Trash2,
} from 'lucide-react';
import {
  GameEvent,
  MaterialTextureId,
  ObjectRole,
  SceneObjectData,
} from '../types/editor';
import { COLOR_SWATCHES } from '../data/presets';

const TEXTURES: { id: MaterialTextureId; label: string }[] = [
  { id: 'none', label: 'Solid Color' },
  { id: 'checker', label: 'Checker' },
  { id: 'wood', label: 'Wood Grain' },
  { id: 'stone', label: 'Stone' },
  { id: 'metal', label: 'Brushed Metal' },
  { id: 'uv', label: 'UV Grid' },
];

interface ObjectInspectorProps {
  object: SceneObjectData | null;
  script: GameEvent | null;
  onUpdate: (id: string, patch: Partial<SceneObjectData>) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onUpdateScript: (id: string, patch: Partial<GameEvent>) => void;
  onDuplicateScript: (id: string) => void;
  onDeleteScript: (id: string) => void;
  onOpenEvents: () => void;
  onOpenNodes: () => void;
  onOpenModelEditor: (modelId: string) => void;
}

const ROLES: { value: ObjectRole; label: string }[] = [
  { value: 'player', label: 'Player' },
  { value: 'solid', label: 'Solid' },
  { value: 'collectible', label: 'Collectible' },
  { value: 'bounce', label: 'Bounce Pad' },
  { value: 'hazard', label: 'Hazard / Enemy' },
  { value: 'goal', label: 'Goal Gate' },
  { value: 'decor', label: 'Decor' },
  { value: 'light', label: 'Light' },
];

export const ObjectInspector: React.FC<ObjectInspectorProps> = ({
  object,
  script,
  onUpdate,
  onDuplicate,
  onDelete,
  onUpdateScript,
  onDuplicateScript,
  onDeleteScript,
  onOpenEvents,
  onOpenNodes,
  onOpenModelEditor,
}) => {
  return (
    <aside className="flex h-full w-[256px] shrink-0 flex-col overflow-y-auto border-l border-white/8 bg-[#191c23] p-3">
      <div className="mb-3 border-b border-white/8 pb-2 text-xs font-semibold text-slate-300">
        {script ? 'Script Inspector' : 'Inspector'}
      </div>

      {script ? (
        <div className="space-y-4">
          <div className="space-y-2">
            <label className="block">
              <span className="mb-1 block text-[11px] text-slate-400">Script Name</span>
              <input
                type="text"
                value={script.label}
                onChange={(e) => onUpdateScript(script.id, { label: e.target.value })}
                className="w-full rounded border border-white/10 bg-[#14161b] px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-emerald-500"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between pt-1 text-xs text-slate-300">
              <span>Enabled</span>
              <input
                type="checkbox"
                checked={script.enabled}
                onChange={(e) => onUpdateScript(script.id, { enabled: e.target.checked })}
                className="accent-emerald-500"
              />
            </label>
          </div>

          <div className="space-y-1.5 border-t border-white/8 pt-3 text-[11px] text-slate-400">
            <div className="flex justify-between">
              <span>Conditions</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {script.conditions.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Actions</span>
              <span className="font-mono text-slate-200 tabular-nums">
                {script.actions.length}
              </span>
            </div>
          </div>

          <div className="space-y-2 border-t border-white/8 pt-3">
            <button
              onClick={onOpenEvents}
              className="flex w-full items-center justify-center gap-1.5 rounded border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Edit in Events
            </button>
            <button
              onClick={onOpenNodes}
              className="flex w-full items-center justify-center gap-1.5 rounded border border-sky-500/35 bg-sky-500/12 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20"
            >
              <GitBranch className="h-3.5 w-3.5" />
              Open in Nodes
            </button>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => onDuplicateScript(script.id)}
                className="flex flex-1 items-center justify-center gap-1 rounded border border-white/10 bg-[#222631] py-1.5 text-xs text-slate-200 hover:bg-[#2c3140]"
              >
                <Copy className="h-3.5 w-3.5" />
                Duplicate
              </button>
              <button
                onClick={() => onDeleteScript(script.id)}
                className="flex flex-1 items-center justify-center gap-1 rounded border border-red-500/25 bg-red-500/10 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : !object ? (
        <div className="flex flex-1 flex-col items-center justify-center px-4 text-center text-xs leading-relaxed text-slate-500">
          Select a Baseplate, Script, or Model in the Scene list or viewport to inspect it.
        </div>
      ) : (
        <div className="space-y-4">
          {/* Identity */}
          <div className="space-y-2">
            <label className="block">
              <span className="mb-1 block text-[11px] text-slate-400">Name</span>
              <input
                type="text"
                value={object.name}
                onChange={(e) => onUpdate(object.id, { name: e.target.value })}
                className="w-full rounded border border-white/10 bg-[#14161b] px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-amber-500"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] text-slate-400">Game Role</span>
              <select
                value={object.role}
                onChange={(e) => onUpdate(object.id, { role: e.target.value as ObjectRole })}
                className="w-full rounded border border-white/10 bg-[#14161b] px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-amber-500"
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
            {object.type === 'custom' && object.customModelId && (
              <button
                onClick={() => onOpenModelEditor(object.customModelId!)}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-amber-500/40 bg-amber-500/12 px-2.5 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/20"
              >
                <Shapes className="h-3.5 w-3.5" />
                Edit in Model Editor
              </button>
            )}
          </div>

          {/* Baseplate Quick Sizes */}
          {object.type === 'baseplate' && (
            <div className="space-y-1.5 border-t border-white/8 pt-3">
              <span className="block text-[11px] text-slate-400">Baseplate Size</span>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: '16×16', s: 1 },
                  { label: '32×32', s: 2 },
                  { label: '64×64', s: 4 },
                ].map((sz) => (
                  <button
                    key={sz.label}
                    onClick={() =>
                      onUpdate(object.id, { scale: [sz.s, object.scale[1], sz.s] })
                    }
                    className={`rounded border px-2 py-1 text-[11px] font-mono tabular-nums ${
                      Math.abs(object.scale[0] - sz.s) < 0.05 &&
                      Math.abs(object.scale[2] - sz.s) < 0.05
                        ? 'border-amber-500/60 bg-amber-500/18 text-amber-200'
                        : 'border-white/10 bg-[#222631] text-slate-300 hover:bg-[#2c3140]'
                    }`}
                  >
                    {sz.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Transform */}
          <div className="space-y-2 border-t border-white/8 pt-3">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-semibold text-slate-300">Transform</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() =>
                    onUpdate(object.id, {
                      position: [object.position[0], 0, object.position[2]],
                    })
                  }
                  className="flex items-center gap-1 rounded bg-[#252935] px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-[#313647]"
                  title="Snap Y to 0"
                >
                  <ArrowDownToLine className="h-3 w-3" />
                  Ground
                </button>
                <button
                  onClick={() =>
                    onUpdate(object.id, {
                      position: [0, 0, 0],
                      rotation: [0, 0, 0],
                      scale: [1, 1, 1],
                    })
                  }
                  className="rounded bg-[#252935] p-1 text-slate-300 hover:bg-[#313647] hover:text-white"
                  title="Reset Transform"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              </div>
            </div>
            {(
              [
                { key: 'position', label: 'Position (m)', step: 0.25 },
                { key: 'rotation', label: 'Rotation (°)', step: 5 },
                { key: 'scale', label: 'Scale', step: 0.1 },
              ] as const
            ).map((field) => (
              <div key={field.key}>
                <span className="mb-1 block text-[11px] text-slate-400">{field.label}</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                    <label
                      key={axis}
                      className="flex items-center rounded border border-white/10 bg-[#14161b] px-1.5 py-1"
                    >
                      <span
                        className={`mr-1 text-[10px] font-semibold ${
                          idx === 0
                            ? 'text-red-400'
                            : idx === 1
                              ? 'text-emerald-400'
                              : 'text-sky-400'
                        }`}
                      >
                        {axis}
                      </span>
                      <input
                        type="number"
                        step={field.step}
                        value={object[field.key][idx]}
                        onChange={(e) => {
                          const num = Number(e.target.value);
                          if (Number.isNaN(num)) return;
                          const next: [number, number, number] = [...object[field.key]];
                          next[idx] = field.key === 'scale' ? Math.max(0.1, num) : num;
                          onUpdate(object.id, { [field.key]: next });
                        }}
                        className="w-full bg-transparent font-mono text-[11px] text-slate-100 outline-none tabular-nums"
                      />
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Material or Light Properties */}
          {object.type === 'light' ? (
            <div className="space-y-3 border-t border-white/8 pt-3">
              <div className="text-xs font-semibold text-slate-300">Point Light</div>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={object.color}
                  onChange={(e) =>
                    onUpdate(object.id, { color: e.target.value, emissive: e.target.value })
                  }
                  className="h-7 w-9 cursor-pointer rounded border border-white/10 bg-transparent"
                />
                <span className="font-mono text-xs text-slate-300">{object.color}</span>
              </div>
              <label className="block">
                <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                  <span>Intensity</span>
                  <span className="font-mono tabular-nums">{object.lightIntensity ?? 14}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={60}
                  step={1}
                  value={object.lightIntensity ?? 14}
                  onChange={(e) =>
                    onUpdate(object.id, { lightIntensity: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </label>
              <label className="block">
                <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                  <span>Distance</span>
                  <span className="font-mono tabular-nums">{object.lightDistance ?? 16}m</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={40}
                  step={1}
                  value={object.lightDistance ?? 16}
                  onChange={(e) =>
                    onUpdate(object.id, { lightDistance: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </label>
            </div>
          ) : (
            object.type !== 'custom' && (
              <div className="space-y-3 border-t border-white/8 pt-3">
                <div className="text-xs font-semibold text-slate-300">Material</div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={object.color}
                    onChange={(e) => onUpdate(object.id, { color: e.target.value })}
                    className="h-7 w-9 cursor-pointer rounded border border-white/10 bg-transparent"
                  />
                  <select
                    value={object.texture ?? 'none'}
                    onChange={(e) =>
                      onUpdate(object.id, { texture: e.target.value as MaterialTextureId })
                    }
                    className="flex-1 rounded border border-white/10 bg-[#14161b] px-2 py-1 text-xs text-slate-100 outline-none focus:border-amber-500"
                  >
                    {TEXTURES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_SWATCHES.map((c) => (
                    <button
                      key={c}
                      onClick={() => onUpdate(object.id, { color: c })}
                      className={`h-5 w-5 rounded border transition-transform hover:scale-110 ${
                        object.color.toLowerCase() === c.toLowerCase()
                          ? 'border-white'
                          : 'border-white/15'
                      }`}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  ))}
                </div>
                <label className="block">
                  <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                    <span>Roughness</span>
                    <span className="font-mono tabular-nums">{object.roughness.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={object.roughness}
                    onChange={(e) => onUpdate(object.id, { roughness: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </label>
                <label className="block">
                  <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                    <span>Metalness</span>
                    <span className="font-mono tabular-nums">{object.metalness.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={object.metalness}
                    onChange={(e) => onUpdate(object.id, { metalness: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </label>
                <label className="block">
                  <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                    <span>Glow</span>
                    <span className="font-mono tabular-nums">
                      {object.emissiveIntensity.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.1}
                    value={object.emissiveIntensity}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      onUpdate(object.id, {
                        emissiveIntensity: val,
                        emissive:
                          val > 0 && object.emissive === '#000000'
                            ? object.color
                            : object.emissive,
                      });
                    }}
                    className="studio-slider w-full"
                  />
                </label>
              </div>
            )
          )}

          {/* Physics / Actions */}
          <div className="space-y-2 border-t border-white/8 pt-3">
            <div className="text-xs font-semibold text-slate-300">Physics</div>
            <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
              <span>Solid Collider</span>
              <input
                type="checkbox"
                checked={object.solid}
                onChange={(e) => onUpdate(object.id, { solid: e.target.checked })}
                className="accent-amber-500"
              />
            </label>
            {object.type !== 'baseplate' && object.type !== 'light' && (
              <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                <span>Use Gravity</span>
                <input
                  type="checkbox"
                  checked={object.gravity}
                  onChange={(e) => onUpdate(object.id, { gravity: e.target.checked })}
                  className="accent-amber-500"
                />
              </label>
            )}
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => onDuplicate(object.id)}
                className="flex flex-1 items-center justify-center gap-1 rounded border border-white/10 bg-[#222631] py-1.5 text-xs text-slate-200 hover:bg-[#2c3140]"
              >
                <Copy className="h-3.5 w-3.5" />
                Duplicate
              </button>
              <button
                onClick={() => onDelete(object.id)}
                className="flex flex-1 items-center justify-center gap-1 rounded border border-red-500/25 bg-red-500/10 py-1.5 text-xs text-red-300 hover:bg-red-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
