import React, { useRef, useState } from 'react';
import {
  Box,
  Copy,
  Eye,
  EyeOff,
  FileCode2,
  Grid,
  Lightbulb,
  Plus,
  Search,
  Shapes,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CustomModelDef,
  GameEvent,
  ImportedAsset,
  SceneObjectData,
  SceneObjectType,
} from '../types/editor';

interface SceneOutlinerProps {
  objects: SceneObjectData[];
  scripts: GameEvent[];
  customModels: CustomModelDef[];
  importedAssets?: ImportedAsset[];
  selectedId: string | null;
  selectedScriptId: string | null;
  onSelect: (id: string) => void;
  onSelectScript: (id: string) => void;
  onAddObject: (type: SceneObjectType) => void;
  onAddScript: () => void;
  onToggleScriptEnabled: (id: string) => void;
  onDuplicateScript: (id: string) => void;
  onDeleteScript: (id: string) => void;
  onAddCustomModel: (model: CustomModelDef) => void;
  onAddImportedAsset: (asset: ImportedAsset) => void;
  onImport3DFile: (file: File) => void;
  onToggleVisible: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onOpenModelEditor: (modelId: string) => void;
  onCreateBlankModel: () => void;
}

export const SceneOutliner: React.FC<SceneOutlinerProps> = ({
  objects,
  scripts,
  customModels,
  importedAssets = [],
  selectedId,
  selectedScriptId,
  onSelect,
  onSelectScript,
  onAddObject,
  onAddScript,
  onToggleScriptEnabled,
  onDuplicateScript,
  onDeleteScript,
  onAddCustomModel,
  onAddImportedAsset,
  onImport3DFile,
  onToggleVisible,
  onDuplicate,
  onDelete,
  onOpenModelEditor,
  onCreateBlankModel,
}) => {
  const [section, setSection] = useState<'outliner' | 'add'>('outliner');
  const [query, setQuery] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const q = query.trim().toLowerCase();
  const baseplates = objects.filter(
    (o) => o.type === 'baseplate' && o.name.toLowerCase().includes(q),
  );
  const sceneObjects = objects.filter(
    (o) => o.type !== 'baseplate' && o.name.toLowerCase().includes(q),
  );
  const filteredScripts = scripts.filter((s) =>
    s.label.toLowerCase().includes(q),
  );

  const totalCount = objects.length + scripts.length;

  return (
    <aside className="flex h-full w-[240px] shrink-0 flex-col border-r border-white/8 bg-[#191c23]">
      {/* Segmented toggle */}
      <div className="flex items-center gap-1 border-b border-white/8 p-2">
        <button
          onClick={() => setSection('outliner')}
          className={`flex flex-1 items-center justify-center gap-1 rounded py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            section === 'outliner'
              ? 'bg-[#2a2f3c] text-amber-300'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Box className="h-3.5 w-3.5" />
          Scene ({totalCount})
        </button>
        <button
          onClick={() => setSection('add')}
          className={`flex flex-1 items-center justify-center gap-1 rounded py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            section === 'add'
              ? 'bg-[#2a2f3c] text-amber-300'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Plus className="h-3.5 w-3.5" />
          Create
        </button>
      </div>

      {section === 'add' ? (
        <div className="flex-1 space-y-4 overflow-y-auto p-3">
          {/* Core Scene Elements (No prebuilt default models or controls) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-400">Scene Items</div>
            <button
              onClick={() => {
                onAddObject('baseplate');
                setSection('outliner');
              }}
              className="flex w-full items-center gap-2 rounded border border-white/10 bg-[#222631] px-2.5 py-2 text-left text-xs text-slate-100 hover:border-amber-500/50 hover:bg-[#2a2f3e]"
            >
              <Grid className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>Add Baseplate</span>
            </button>
            <button
              onClick={() => {
                onAddScript();
                setSection('outliner');
              }}
              className="flex w-full items-center gap-2 rounded border border-white/10 bg-[#222631] px-2.5 py-2 text-left text-xs text-slate-100 hover:border-emerald-500/50 hover:bg-[#2a2f3e]"
            >
              <FileCode2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>New Script</span>
            </button>
            <button
              onClick={() => {
                onAddObject('light');
                setSection('outliner');
              }}
              className="flex w-full items-center gap-2 rounded border border-white/10 bg-[#222631] px-2.5 py-2 text-left text-xs text-slate-100 hover:border-amber-500/50 hover:bg-[#2a2f3e]"
            >
              <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span>Point Light</span>
            </button>
          </div>

          {/* Model Creation & Import */}
          <div className="space-y-1.5 border-t border-white/8 pt-3">
            <div className="text-[11px] font-semibold text-slate-400">3D Models</div>
            <button
              onClick={onCreateBlankModel}
              className="flex w-full items-center justify-center gap-1.5 rounded border border-amber-500/35 bg-amber-500/12 px-2.5 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
            >
              <Shapes className="h-3.5 w-3.5" />
              Create Blank Model
            </button>
            <button
              onClick={() => fileRef.current?.click()}
              className="flex w-full items-center justify-center gap-1.5 rounded border border-sky-500/35 bg-sky-500/12 px-2.5 py-2 text-xs font-medium text-sky-200 hover:bg-sky-500/20"
            >
              <Upload className="h-3.5 w-3.5" />
              Import 3D (GLB/OBJ/STL/FBX)
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".glb,.gltf,.obj,.stl,.fbx"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImport3DFile(file);
                  setSection('outliner');
                }
                e.target.value = '';
              }}
            />
          </div>

          {/* Imported 3D Assets */}
          {importedAssets.length > 0 && (
            <div className="space-y-1.5 border-t border-white/8 pt-3">
              <div className="text-[11px] font-semibold text-sky-300">Imported 3D</div>
              <div className="grid grid-cols-1 gap-1">
                {importedAssets.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => {
                      onAddImportedAsset(a);
                      setSection('outliner');
                    }}
                    className="flex items-center justify-between rounded border border-sky-500/20 bg-[#222631] px-2 py-1.5 text-left text-[11px] text-slate-200 hover:border-sky-400/60"
                  >
                    <span className="truncate">{a.name}</span>
                    <span className="ml-1 shrink-0 font-mono text-[9px] uppercase text-sky-400">
                      {a.format}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* User's custom built models */}
          <div className="border-t border-white/8 pt-3">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-300">Your Models</span>
              {customModels.length > 0 && (
                <button
                  onClick={() => onOpenModelEditor(customModels[0]?.id ?? '')}
                  className="text-[11px] text-amber-400 hover:text-amber-300"
                >
                  Edit
                </button>
              )}
            </div>
            {customModels.length === 0 ? (
              <div className="text-[11px] leading-relaxed text-slate-500">
                No models yet. Build your own inside the Models tab or import a 3D file.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-1">
                {customModels.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      onAddCustomModel(m);
                      setSection('outliner');
                    }}
                    className="flex items-center gap-1.5 rounded border border-amber-500/20 bg-[#222631] px-2 py-1.5 text-left text-[11px] text-slate-200 hover:border-amber-500/60 hover:bg-[#2a2f3e]"
                    title={`Place ${m.name} in scene`}
                  >
                    <Shapes className="h-3 w-3 shrink-0 text-amber-400" />
                    <span className="truncate">{m.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col p-2">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Filter scene…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full rounded border border-white/10 bg-[#14161b] py-1.5 pl-7 pr-2 text-xs text-slate-200 placeholder-slate-500 outline-none focus:border-amber-500"
            />
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto pr-0.5">
            {/* Baseplates Section */}
            <div>
              <div className="mb-1 flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold text-slate-400">
                  Baseplates ({baseplates.length})
                </span>
                <button
                  onClick={() => onAddObject('baseplate')}
                  className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-amber-300"
                  title="Add Baseplate"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              {baseplates.length === 0 ? (
                <div className="px-2 py-1 text-[11px] text-slate-600">
                  No baseplates
                </div>
              ) : (
                <div className="space-y-0.5">
                  {baseplates.map((o) => {
                    const active = o.id === selectedId;
                    return (
                      <div
                        key={o.id}
                        onClick={() => onSelect(o.id)}
                        className={`group flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs transition-colors ${
                          active
                            ? 'bg-amber-500/18 text-amber-200'
                            : 'text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Grid className="h-3.5 w-3.5 shrink-0 text-amber-400/90" />
                          <span
                            className={`truncate ${o.visible ? '' : 'text-slate-500 line-through'}`}
                          >
                            {o.name}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleVisible(o.id);
                            }}
                            className="p-0.5 text-slate-400 hover:text-white"
                            title={o.visible ? 'Hide' : 'Show'}
                          >
                            {o.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDuplicate(o.id);
                            }}
                            className="p-0.5 text-slate-400 hover:text-white"
                            title="Duplicate"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDelete(o.id);
                            }}
                            className="p-0.5 text-slate-400 hover:text-red-400"
                            title="Delete"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Scripts Section */}
            <div className="border-t border-white/6 pt-2">
              <div className="mb-1 flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold text-slate-400">
                  Scripts ({filteredScripts.length})
                </span>
                <button
                  onClick={onAddScript}
                  className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-emerald-300"
                  title="New Script"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              {filteredScripts.length === 0 ? (
                <div className="px-2 py-1 text-[11px] text-slate-600">
                  No scripts
                </div>
              ) : (
                <div className="space-y-0.5">
                  {filteredScripts.map((s) => {
                    const active = s.id === selectedScriptId;
                    return (
                      <div
                        key={s.id}
                        onClick={() => onSelectScript(s.id)}
                        className={`group flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs transition-colors ${
                          active
                            ? 'bg-emerald-500/18 text-emerald-200'
                            : 'text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <FileCode2
                            className={`h-3.5 w-3.5 shrink-0 ${
                              s.enabled ? 'text-emerald-400' : 'text-slate-600'
                            }`}
                          />
                          <span
                            className={`truncate ${s.enabled ? '' : 'text-slate-500 line-through'}`}
                          >
                            {s.label}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleScriptEnabled(s.id);
                            }}
                            className="p-0.5 text-slate-400 hover:text-white"
                            title={s.enabled ? 'Disable' : 'Enable'}
                          >
                            {s.enabled ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDuplicateScript(s.id);
                            }}
                            className="p-0.5 text-slate-400 hover:text-white"
                            title="Duplicate"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteScript(s.id);
                            }}
                            className="p-0.5 text-slate-400 hover:text-red-400"
                            title="Delete"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Objects & Models Section */}
            <div className="border-t border-white/6 pt-2">
              <div className="mb-1 flex items-center justify-between px-1">
                <span className="text-[11px] font-semibold text-slate-400">
                  Models & Objects ({sceneObjects.length})
                </span>
                <button
                  onClick={() => setSection('add')}
                  className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-amber-300"
                  title="Create or import model"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              {sceneObjects.length === 0 ? (
                <div className="px-2 py-1 text-[11px] text-slate-600">
                  No objects placed
                </div>
              ) : (
                <div className="space-y-0.5">
                  {sceneObjects.map((o) => {
                    const active = o.id === selectedId;
                    return (
                      <div
                        key={o.id}
                        onClick={() => onSelect(o.id)}
                        className={`group flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs transition-colors ${
                          active
                            ? 'bg-amber-500/18 text-amber-200'
                            : 'text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/20"
                            style={{ backgroundColor: o.color, opacity: o.visible ? 1 : 0.35 }}
                          />
                          <span
                            className={`truncate ${o.visible ? '' : 'text-slate-500 line-through'}`}
                          >
                            {o.name}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleVisible(o.id);
                            }}
                            className="p-0.5 text-slate-400 hover:text-white"
                            title={o.visible ? 'Hide' : 'Show'}
                          >
                            {o.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDuplicate(o.id);
                            }}
                            className="p-0.5 text-slate-400 hover:text-white"
                            title="Duplicate"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDelete(o.id);
                            }}
                            className="p-0.5 text-slate-400 hover:text-red-400"
                            title="Delete"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
