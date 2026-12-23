import React, { useState } from 'react';
import { Sun, Grid3X3, Mountain, Sparkles, Layers, Plus, Trash2, Copy } from 'lucide-react';
import {
  EnvironmentPresetId,
  FogMode,
  GroundStyle,
  PlayCameraMode,
  SceneData,
  WorldSettings,
} from '../types/editor';
import { WORLD_PRESETS } from '../data/presets';

interface WorldPanelProps {
  world: WorldSettings;
  scenes: SceneData[];
  activeSceneId: string;
  onSelectScene: (sceneId: string) => void;
  onCreateScene: (name: string) => void;
  onDuplicateScene: (sceneId: string) => void;
  onDeleteScene: (sceneId: string) => void;
  onChangeWorld: (patch: Partial<WorldSettings>) => void;
  onApplyPreset: (presetId: EnvironmentPresetId) => void;
  onLoadTemplate: (templateId: 'meadow' | 'tower' | 'studio') => void;
}

const GROUND_STYLES: { id: GroundStyle; label: string; swatch: string }[] = [
  { id: 'grass', label: 'Grass Turf', swatch: '#4e7442' },
  { id: 'sand', label: 'Desert Sand', swatch: '#c49d6e' },
  { id: 'slate', label: 'Slate Tile', swatch: '#2b394a' },
  { id: 'grid', label: 'Studio Grid', swatch: '#383d49' },
];

export const WorldPanel: React.FC<WorldPanelProps> = ({
  world,
  scenes,
  activeSceneId,
  onSelectScene,
  onCreateScene,
  onDuplicateScene,
  onDeleteScene,
  onChangeWorld,
  onApplyPreset,
  onLoadTemplate,
}) => {
  const [newSceneName, setNewSceneName] = useState('');

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto bg-[#15181f] p-6">
      <div className="mx-auto w-full max-w-5xl space-y-8">
        <div>
          <h1 className="text-xl font-semibold text-white">World, Camera & Scenes</h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure lighting, fog, camera mode, and manage multiple levels inside your .BF3 game project.
          </p>
        </div>

        {/* Multi-Scene Manager */}
        <section className="rounded-lg border border-white/10 bg-[#1a1e27] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Layers className="h-4 w-4 text-amber-400" />
              Project Scenes / Levels
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="New level name…"
                value={newSceneName}
                onChange={(e) => setNewSceneName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newSceneName.trim()) {
                    onCreateScene(newSceneName.trim());
                    setNewSceneName('');
                  }
                }}
                className="w-44 rounded border border-white/10 bg-[#14161b] px-2.5 py-1 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-amber-500"
              />
              <button
                onClick={() => {
                  onCreateScene(newSceneName.trim() || `Level ${scenes.length + 1}`);
                  setNewSceneName('');
                }}
                className="flex items-center gap-1 rounded bg-amber-500 px-2.5 py-1 text-xs font-semibold text-[#14161b] hover:bg-amber-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Scene
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {scenes.map((sc) => {
              const active = sc.id === activeSceneId;
              return (
                <div
                  key={sc.id}
                  onClick={() => onSelectScene(sc.id)}
                  className={`flex cursor-pointer items-center justify-between rounded border px-3 py-2 text-xs transition-colors ${
                    active
                      ? 'border-amber-500 bg-amber-500/12 text-amber-200'
                      : 'border-white/10 bg-[#14161b] text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{sc.name}</div>
                    <div className="text-[10px] text-slate-500 tabular-nums">
                      {sc.objects.length} objects · {sc.events.length} rules
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicateScene(sc.id);
                      }}
                      className="rounded p-1 text-slate-400 hover:text-white"
                      title="Duplicate scene"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    {scenes.length > 1 && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteScene(sc.id);
                        }}
                        className="rounded p-1 text-slate-400 hover:text-red-400"
                        title="Delete scene"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Atmosphere Presets */}
        <section>
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Sun className="h-4 w-4 text-amber-400" />
            Environment Presets
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(WORLD_PRESETS) as EnvironmentPresetId[]).map((id) => {
              const p = WORLD_PRESETS[id];
              const active = world.preset === id;
              return (
                <button
                  key={id}
                  onClick={() => onApplyPreset(id)}
                  className={`flex flex-col overflow-hidden rounded-lg border text-left transition-colors ${
                    active
                      ? 'border-amber-500 bg-[#20242f]'
                      : 'border-white/10 bg-[#1a1e27] hover:border-white/25'
                  }`}
                >
                  <div
                    className="h-16 w-full"
                    style={{
                      background: `linear-gradient(180deg, ${p.settings.skyColor} 0%, ${p.settings.horizonColor} 65%, ${p.settings.groundColor} 100%)`,
                    }}
                  />
                  <div className="p-3">
                    <div className="text-xs font-semibold text-white">{p.label}</div>
                    <div className="mt-0.5 text-[11px] leading-snug text-slate-400">
                      {p.description}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Ground & Sky Controls */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-lg border border-white/10 bg-[#1a1e27] p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Grid3X3 className="h-4 w-4 text-amber-400" />
              Ground, Camera & Visibility
            </div>
            <div>
              <span className="mb-2 block text-xs text-slate-400">Ground Surface</span>
              <div className="grid grid-cols-2 gap-2">
                {GROUND_STYLES.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => onChangeWorld({ groundStyle: g.id })}
                    className={`flex items-center gap-2 rounded border px-3 py-2 text-xs font-medium ${
                      world.groundStyle === g.id
                        ? 'border-amber-500 bg-amber-500/12 text-amber-200'
                        : 'border-white/10 bg-[#14161b] text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span
                      className="h-4 w-4 rounded-sm border border-white/20"
                      style={{ backgroundColor: g.swatch }}
                    />
                    {g.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-1">
              <label className="block">
                <span className="mb-1 block text-xs text-slate-400">Play Camera Mode</span>
                <select
                  value={world.playCameraMode ?? 'thirdPerson'}
                  onChange={(e) =>
                    onChangeWorld({ playCameraMode: e.target.value as PlayCameraMode })
                  }
                  className="w-full rounded border border-white/10 bg-[#14161b] px-2 py-1.5 text-xs text-slate-100 outline-none"
                >
                  <option value="thirdPerson">Third Person</option>
                  <option value="firstPerson">First Person</option>
                  <option value="topDown">Top Down</option>
                </select>
              </label>
              <label className="block">
                <div className="mb-1 flex justify-between text-xs text-slate-400">
                  <span>Camera FOV</span>
                  <span className="font-mono tabular-nums">{world.cameraFov ?? 48}°</span>
                </div>
                <input
                  type="range"
                  min={28}
                  max={90}
                  step={1}
                  value={world.cameraFov ?? 48}
                  onChange={(e) => onChangeWorld({ cameraFov: Number(e.target.value) })}
                  className="studio-slider mt-2 w-full"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <label className="block">
                <span className="mb-1 block text-xs text-slate-400">Sky Zenith</span>
                <div className="flex items-center gap-2 rounded border border-white/10 bg-[#14161b] px-2 py-1.5">
                  <input
                    type="color"
                    value={world.skyColor}
                    onChange={(e) => onChangeWorld({ skyColor: e.target.value })}
                    className="h-5 w-7 cursor-pointer bg-transparent"
                  />
                  <span className="font-mono text-xs text-slate-300">{world.skyColor}</span>
                </div>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-slate-400">Horizon / Fog</span>
                <div className="flex items-center gap-2 rounded border border-white/10 bg-[#14161b] px-2 py-1.5">
                  <input
                    type="color"
                    value={world.horizonColor}
                    onChange={(e) => onChangeWorld({ horizonColor: e.target.value })}
                    className="h-5 w-7 cursor-pointer bg-transparent"
                  />
                  <span className="font-mono text-xs text-slate-300">{world.horizonColor}</span>
                </div>
              </label>
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                <span>Real-Time Shadows</span>
                <input
                  type="checkbox"
                  checked={world.shadowsEnabled !== false}
                  onChange={(e) => onChangeWorld({ shadowsEnabled: e.target.checked })}
                  className="accent-amber-500"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                <span>Show Editor Floor Grid</span>
                <input
                  type="checkbox"
                  checked={world.showGrid}
                  onChange={(e) => onChangeWorld({ showGrid: e.target.checked })}
                  className="accent-amber-500"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-xs text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Mountain className="h-3.5 w-3.5 text-slate-400" />
                  Distant Mountains & Forest Ring
                </span>
                <input
                  type="checkbox"
                  checked={world.showPerimeter}
                  onChange={(e) => onChangeWorld({ showPerimeter: e.target.checked })}
                  className="accent-amber-500"
                />
              </label>
            </div>
          </div>

          <div className="space-y-4 rounded-lg border border-white/10 bg-[#1a1e27] p-5">
            <div className="text-sm font-semibold text-slate-200">Lighting & Fog</div>
            <label className="block">
              <div className="mb-1 flex justify-between text-xs text-slate-400">
                <span>Sun Elevation</span>
                <span className="font-mono tabular-nums">{world.sunElevation}°</span>
              </div>
              <input
                type="range"
                min={8}
                max={85}
                step={1}
                value={world.sunElevation}
                onChange={(e) => onChangeWorld({ sunElevation: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </label>
            <label className="block">
              <div className="mb-1 flex justify-between text-xs text-slate-400">
                <span>Sun Direction (Azimuth)</span>
                <span className="font-mono tabular-nums">{world.sunAzimuth}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                step={1}
                value={world.sunAzimuth}
                onChange={(e) => onChangeWorld({ sunAzimuth: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </label>
            <label className="block">
              <div className="mb-1 flex justify-between text-xs text-slate-400">
                <span>Sun Intensity</span>
                <span className="font-mono tabular-nums">{world.sunIntensity.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={4}
                step={0.1}
                value={world.sunIntensity}
                onChange={(e) => onChangeWorld({ sunIntensity: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </label>
            <label className="block">
              <div className="mb-1 flex justify-between text-xs text-slate-400">
                <span>Ambient Sky Fill</span>
                <span className="font-mono tabular-nums">{world.ambientIntensity.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={2}
                step={0.05}
                value={world.ambientIntensity}
                onChange={(e) => onChangeWorld({ ambientIntensity: Number(e.target.value) })}
                className="studio-slider w-full"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs text-slate-400">Fog Mode</span>
                <select
                  value={world.fogMode ?? 'exp'}
                  onChange={(e) => onChangeWorld({ fogMode: e.target.value as FogMode })}
                  className="w-full rounded border border-white/10 bg-[#14161b] px-2 py-1.5 text-xs text-slate-100 outline-none"
                >
                  <option value="none">Disabled</option>
                  <option value="exp">Exponential</option>
                  <option value="linear">Linear Distance</option>
                </select>
              </label>
              <label className="block">
                <div className="mb-1 flex justify-between text-xs text-slate-400">
                  <span>Exposure</span>
                  <span className="font-mono tabular-nums">{world.exposure.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.6}
                  max={1.6}
                  step={0.02}
                  value={world.exposure}
                  onChange={(e) => onChangeWorld({ exposure: Number(e.target.value) })}
                  className="studio-slider mt-2 w-full"
                />
              </label>
            </div>
            {(world.fogMode ?? 'exp') === 'exp' && (
              <label className="block">
                <div className="mb-1 flex justify-between text-xs text-slate-400">
                  <span>Fog Density</span>
                  <span className="font-mono tabular-nums">{(world.fogDensity * 1000).toFixed(0)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.045}
                  step={0.001}
                  value={world.fogDensity}
                  onChange={(e) => onChangeWorld({ fogDensity: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>
            )}
            {(world.fogMode ?? 'exp') === 'linear' && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <div className="mb-1 flex justify-between text-xs text-slate-400">
                    <span>Fog Near</span>
                    <span className="font-mono tabular-nums">{world.fogNear ?? 18}m</span>
                  </div>
                  <input
                    type="range"
                    min={4}
                    max={60}
                    step={1}
                    value={world.fogNear ?? 18}
                    onChange={(e) => onChangeWorld({ fogNear: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </label>
                <label className="block">
                  <div className="mb-1 flex justify-between text-xs text-slate-400">
                    <span>Fog Far</span>
                    <span className="font-mono tabular-nums">{world.fogFar ?? 85}m</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={140}
                    step={2}
                    value={world.fogFar ?? 85}
                    onChange={(e) => onChangeWorld({ fogFar: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </label>
              </div>
            )}
          </div>
        </section>

        {/* Optional Starter Templates */}
        <section>
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Sparkles className="h-4 w-4 text-amber-400" />
            Optional Starter Templates
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {[
              {
                id: 'meadow' as const,
                title: 'Meadow Quest',
                desc: 'Island layout with coins, bounce pad, patrol bot, cabin, and goal gate.',
              },
              {
                id: 'tower' as const,
                title: 'Sunset Tower',
                desc: 'Vertical golden-hour platforming climb with bounce pads and summit gate.',
              },
              {
                id: 'studio' as const,
                title: 'Studio Sandbox',
                desc: 'Simple dark studio stage with a hero, cube, pillar, and coin.',
              },
            ].map((tpl) => (
              <div
                key={tpl.id}
                className="flex flex-col justify-between rounded-lg border border-white/10 bg-[#1a1e27] p-4"
              >
                <div>
                  <div className="text-sm font-semibold text-white">{tpl.title}</div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{tpl.desc}</p>
                </div>
                <button
                  onClick={() => onLoadTemplate(tpl.id)}
                  className="mt-4 w-full rounded border border-white/10 bg-[#252a36] py-1.5 text-xs font-medium text-slate-100 hover:border-amber-500/60 hover:bg-[#2e3444]"
                >
                  Load Template
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
