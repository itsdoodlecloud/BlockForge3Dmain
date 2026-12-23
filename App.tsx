import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  FolderArchive,
  Magnet,
  Move,
  PanelLeft,
  Play,
  Redo2,
  RotateCcw,
  RotateCw,
  Scaling,
  Square,
  Terminal,
  Undo2,
} from 'lucide-react';
import {
  CameraViewPreset,
  CustomModelDef,
  EnvironmentPresetId,
  GameEvent,
  GameVariable,
  ImportedAsset,
  NodeGraphData,
  PlayHudState,
  ProjectData,
  SceneData,
  SceneObjectData,
  SceneObjectType,
  ShadingMode,
  TransformMode,
  TransformSpace,
  WorldSettings,
  WorkspaceTab,
} from './types/editor';
import {
  createEmptyStudioProject,
  createMeadowQuestProject,
  createObjectFromPalette,
  createObstacleTowerProject,
  createStudioSandboxProject,
  makeId,
  WORLD_PRESETS,
} from './data/presets';
import { buildNodeGraphFromEvents } from './engine/nodeCompiler';
import { runLocalAgentCommand } from './engine/localAgent';
import { readFileAsImportedAsset } from './engine/modelImporter';
import { SceneViewport } from './components/SceneViewport';
import { SceneOutliner } from './components/SceneOutliner';
import { ObjectInspector } from './components/ObjectInspector';
import { ModelEditor } from './components/ModelEditor';
import { EventSheet } from './components/EventSheet';
import { NodeScriptEditor } from './components/NodeScriptEditor';
import { WorldPanel } from './components/WorldPanel';
import { AnimationStudio } from './components/AnimationStudio';
import { BuildToolsModal } from './components/BuildToolsModal';
import { AgentChatMessage, LocalAgentDrawer } from './components/LocalAgentDrawer';

const STORAGE_KEY = 'blockforge3d_project_v3';

function ensureScenes(p: ProjectData): ProjectData {
  if (p.scenes && p.scenes.length > 0) {
    const activeId = p.activeSceneId && p.scenes.some((s) => s.id === p.activeSceneId)
      ? p.activeSceneId
      : p.scenes[0].id;
    return {
      ...p,
      importedAssets: p.importedAssets ?? [],
      activeSceneId: activeId,
      nodeGraph: p.nodeGraph ?? buildNodeGraphFromEvents(p.events),
      animations: p.animations ?? [],
    };
  }
  const id = 'scene_main';
  return {
    ...p,
    importedAssets: p.importedAssets ?? [],
    activeSceneId: id,
    nodeGraph: p.nodeGraph ?? buildNodeGraphFromEvents(p.events),
    animations: p.animations ?? [],
    scenes: [
      {
        id,
        name: p.name || 'Main Scene',
        objects: p.objects,
        world: p.world,
        variables: p.variables,
        events: p.events,
        nodeGraph: p.nodeGraph ?? buildNodeGraphFromEvents(p.events),
        animations: p.animations ?? [],
      },
    ],
  };
}

function loadInitialProject(): ProjectData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ProjectData;
      if (parsed && Array.isArray(parsed.objects) && parsed.world && Array.isArray(parsed.events)) {
        return ensureScenes(parsed);
      }
    }
  } catch {
    // ignore corrupt storage
  }
  return ensureScenes(createEmptyStudioProject());
}

/**
 * Keeps the active entry inside project.scenes synchronized with top-level project fields.
 */
function syncActiveScene(prev: ProjectData, next: ProjectData): ProjectData {
  const scenes = next.scenes ?? prev.scenes ?? [];
  const activeId = next.activeSceneId ?? prev.activeSceneId ?? scenes[0]?.id;
  if (!activeId || scenes.length === 0) return next;
  return {
    ...next,
    activeSceneId: activeId,
    scenes: scenes.map((s) =>
      s.id === activeId
        ? {
            ...s,
            objects: next.objects,
            world: next.world,
            variables: next.variables,
            events: next.events,
            nodeGraph: next.nodeGraph,
            animations: next.animations ?? [],
          }
        : s,
    ),
  };
}

export default function App() {
  const [project, setProject] = useState<ProjectData>(() => loadInitialProject());
  const [historyPast, setHistoryPast] = useState<ProjectData[]>([]);
  const [historyFuture, setHistoryFuture] = useState<ProjectData[]>([]);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('scene');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedScriptId, setSelectedScriptId] = useState<string | null>(null);
  const [activeModelId, setActiveModelId] = useState<string>(
    () => project.customModels[0]?.id ?? '',
  );

  // Viewport tool states
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [transformSpace, setTransformSpace] = useState<TransformSpace>('world');
  const [snapEnabled, setSnapEnabled] = useState(false);
  const [shadingMode, setShadingMode] = useState<ShadingMode>('rendered');
  const [panelsVisible, setPanelsVisible] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<{
    id: CameraViewPreset;
    nonce: number;
  } | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);

  // Play mode states
  const [isPlaying, setIsPlaying] = useState(false);
  const [restartNonce, setRestartNonce] = useState(0);
  const [playHud, setPlayHud] = useState<PlayHudState>({
    variables: {},
    message: null,
    status: 'playing',
  });

  // Build / BF3 / Converter modal
  const [buildOpen, setBuildOpen] = useState(false);

  // Offline zero-API Local Agent
  const [agentOpen, setAgentOpen] = useState(false);
  const [agentMessages, setAgentMessages] = useState<AgentChatMessage[]>([
    {
      id: 'welcome',
      role: 'agent',
      text: 'Offline local agent ready (no API required). Start from this blank project by typing "add a baseplate", "add a script", "add controls", or "switch to sunset".',
    },
  ]);

  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2500);
  };

  // History-aware updater
  const updateProject = (
    updater: (prev: ProjectData) => ProjectData,
    recordHistory = true,
  ) => {
    setProject((prev) => {
      const next = syncActiveScene(prev, updater(prev));
      if (recordHistory) {
        setHistoryPast((past) => [...past.slice(-24), prev]);
        setHistoryFuture([]);
      }
      return next;
    });
  };

  const handleUndo = () => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((fut) => [project, ...fut.slice(0, 24)]);
      setProject(previous);
      showToast('Undo');
      return past.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setHistoryFuture((fut) => {
      if (fut.length === 0) return fut;
      const next = fut[0];
      setHistoryPast((past) => [...past.slice(-24), project]);
      setProject(next);
      showToast('Redo');
      return fut.slice(1);
    });
  };

  // Auto-save to localStorage
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
      } catch {
        // quota exceeded
      }
    }, 350);
    return () => clearTimeout(id);
  }, [project]);

  // Global Blender-style + Undo/Redo keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setAgentOpen((v) => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        handleUndo();
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key === 'Escape') {
        if (buildOpen) setBuildOpen(false);
        else if (isPlaying) setIsPlaying(false);
        else if (agentOpen) setAgentOpen(false);
        else if (activeTab === 'scene') setSelectedId(null);
        return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (isPlaying || activeTab !== 'scene' || buildOpen) return;

      const k = e.key.toLowerCase();
      if (k === 'g') setTransformMode('translate');
      else if (k === 'r') setTransformMode('rotate');
      else if (k === 's') setTransformMode('scale');
      else if (k === 'f') setFocusNonce((n) => n + 1);
      else if (k === 'h') setPanelsVisible((v) => !v);
      else if (k === 'delete' || k === 'backspace') {
        if (selectedId) {
          handleDeleteObject(selectedId);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPlaying, activeTab, selectedId, project, agentOpen, buildOpen]);

  const selectedObject = project.objects.find((o) => o.id === selectedId) ?? null;
  const selectedScript = project.events.find((e) => e.id === selectedScriptId) ?? null;

  const handleSelectObject = (id: string | null) => {
    setSelectedId(id);
    if (id !== null) setSelectedScriptId(null);
  };

  const handleSelectScript = (id: string) => {
    setSelectedScriptId(id);
    setSelectedId(null);
  };

  const handleAddScript = () => {
    const newEv: GameEvent = {
      id: makeId('ev'),
      label: `Script ${project.events.length + 1}`,
      enabled: true,
      conditions: [{ id: makeId('c'), type: 'always' }],
      actions: [],
    };
    updateProject((prev) => {
      const events = [...prev.events, newEv];
      return { ...prev, events, nodeGraph: buildNodeGraphFromEvents(events) };
    });
    setSelectedScriptId(newEv.id);
    setSelectedId(null);
    showToast(`Added ${newEv.label}`);
  };

  const handleUpdateScript = (id: string, patch: Partial<GameEvent>) => {
    updateProject(
      (prev) => ({
        ...prev,
        events: prev.events.map((e) => (e.id === id ? { ...e, ...patch } : e)),
      }),
      false,
    );
  };

  const handleToggleScriptEnabled = (id: string) => {
    updateProject((prev) => {
      const events = prev.events.map((e) =>
        e.id === id ? { ...e, enabled: !e.enabled } : e,
      );
      return { ...prev, events, nodeGraph: buildNodeGraphFromEvents(events) };
    });
  };

  const handleDuplicateScript = (id: string) => {
    const src = project.events.find((e) => e.id === id);
    if (!src) return;
    const copy: GameEvent = {
      ...structuredClone(src),
      id: makeId('ev'),
      label: `${src.label} Copy`,
    };
    copy.conditions.forEach((c) => {
      c.id = makeId('c');
    });
    copy.actions.forEach((a) => {
      a.id = makeId('a');
    });
    updateProject((prev) => {
      const events = [...prev.events, copy];
      return { ...prev, events, nodeGraph: buildNodeGraphFromEvents(events) };
    });
    setSelectedScriptId(copy.id);
    setSelectedId(null);
  };

  const handleDeleteScript = (id: string) => {
    updateProject((prev) => {
      const events = prev.events.filter((e) => e.id !== id);
      return { ...prev, events, nodeGraph: buildNodeGraphFromEvents(events) };
    });
    if (selectedScriptId === id) setSelectedScriptId(null);
  };

  const handleCreateBlankModel = () => {
    const mdl: CustomModelDef = {
      id: makeId('mdl'),
      name: `Model ${project.customModels.length + 1}`,
      defaultRole: 'solid',
      parts: [
        {
          id: makeId('pt'),
          name: 'Part 1',
          shape: 'box',
          position: [0, 0.5, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
          color: '#cbd5e1',
          roughness: 0.55,
          metalness: 0.1,
          emissive: '#000000',
          emissiveIntensity: 0,
        },
      ],
    };
    updateProject((prev) => ({
      ...prev,
      customModels: [...prev.customModels, mdl],
    }));
    setActiveModelId(mdl.id);
    setActiveTab('model');
    showToast(`Created blank model "${mdl.name}"`);
  };

  const handleUpdateObject = (id: string, patch: Partial<SceneObjectData>) => {
    updateProject(
      (prev) => ({
        ...prev,
        objects: prev.objects.map((o) => (o.id === id ? { ...o, ...patch } : o)),
      }),
      false,
    );
  };

  const handleTransformChange = (
    id: string,
    position: [number, number, number],
    rotation: [number, number, number],
    scale: [number, number, number],
  ) => {
    updateProject((prev) => ({
      ...prev,
      objects: prev.objects.map((o) =>
        o.id === id ? { ...o, position, rotation, scale } : o,
      ),
    }));
  };

  const handleAddObject = (type: SceneObjectType) => {
    const count = project.objects.filter((o) => o.type === type).length;
    const spread = ((project.objects.length % 5) - 2) * 1.4;
    const obj = createObjectFromPalette(
      type,
      [spread, type === 'coin' ? 1.0 : type === 'light' ? 4.2 : 0, 0],
      count,
    );
    updateProject((prev) => ({ ...prev, objects: [...prev.objects, obj] }));
    setSelectedId(obj.id);
    showToast(`Added ${obj.name}`);
  };

  const handleAddCustomModel = (model: CustomModelDef) => {
    const count = project.objects.filter((o) => o.customModelId === model.id).length;
    const spread = ((project.objects.length % 5) - 2) * 1.6;
    const obj: SceneObjectData = {
      id: makeId('custom'),
      name: `${model.name} ${count + 1}`,
      type: 'custom',
      role: model.defaultRole,
      customModelId: model.id,
      position: [spread, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: model.parts[0]?.color ?? '#cbd5e1',
      roughness: 0.6,
      metalness: 0.15,
      emissive: '#000000',
      emissiveIntensity: 0,
      visible: true,
      solid: model.defaultRole === 'solid',
      gravity: false,
    };
    updateProject((prev) => ({ ...prev, objects: [...prev.objects, obj] }));
    setSelectedId(obj.id);
    setActiveTab('scene');
    showToast(`Placed ${model.name} in scene`);
  };

  const handleAddImportedAsset = (asset: ImportedAsset) => {
    const count = project.objects.filter((o) => o.importedAssetId === asset.id).length;
    const obj: SceneObjectData = {
      id: makeId('imp'),
      name: count > 0 ? `${asset.name} ${count + 1}` : asset.name,
      type: 'imported',
      role: 'solid',
      importedAssetId: asset.id,
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      color: '#cbd5e1',
      roughness: 0.55,
      metalness: 0.15,
      emissive: '#000000',
      emissiveIntensity: 0,
      visible: true,
      solid: true,
      gravity: false,
    };
    updateProject((prev) => ({ ...prev, objects: [...prev.objects, obj] }));
    setSelectedId(obj.id);
    setActiveTab('scene');
    showToast(`Placed imported "${asset.name}"`);
  };

  const handleImport3DFile = async (file: File) => {
    try {
      const asset = await readFileAsImportedAsset(file);
      const obj: SceneObjectData = {
        id: makeId('imp'),
        name: asset.name,
        type: 'imported',
        role: 'solid',
        importedAssetId: asset.id,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: '#cbd5e1',
        roughness: 0.55,
        metalness: 0.15,
        emissive: '#000000',
        emissiveIntensity: 0,
        visible: true,
        solid: true,
        gravity: false,
      };
      updateProject((prev) => ({
        ...prev,
        importedAssets: [...(prev.importedAssets ?? []), asset],
        objects: [...prev.objects, obj],
      }));
      setSelectedId(obj.id);
      setActiveTab('scene');
      showToast(`Imported ${file.name}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to import 3D model');
    }
  };

  const handleDuplicateObject = (id: string) => {
    const src = project.objects.find((o) => o.id === id);
    if (!src) return;
    const copy: SceneObjectData = {
      ...structuredClone(src),
      id: makeId(src.type),
      name: `${src.name} Copy`,
      position: [
        Math.round((src.position[0] + 1.6) * 100) / 100,
        src.position[1],
        src.position[2],
      ],
    };
    updateProject((prev) => ({ ...prev, objects: [...prev.objects, copy] }));
    setSelectedId(copy.id);
  };

  const handleDeleteObject = (id: string) => {
    updateProject((prev) => ({
      ...prev,
      objects: prev.objects.filter((o) => o.id !== id),
    }));
    if (selectedId === id) setSelectedId(null);
  };

  const handleToggleVisible = (id: string) => {
    updateProject((prev) => ({
      ...prev,
      objects: prev.objects.map((o) => (o.id === id ? { ...o, visible: !o.visible } : o)),
    }));
  };

  const handleChangeEvents = (events: GameEvent[]) => {
    updateProject((prev) => ({
      ...prev,
      events,
      nodeGraph: buildNodeGraphFromEvents(events),
    }));
  };

  const handleChangeNodeGraph = (nodeGraph: NodeGraphData, compiledEvents: GameEvent[]) => {
    updateProject(
      (prev) => ({ ...prev, nodeGraph, events: compiledEvents }),
      false,
    );
  };

  const handleChangeVariables = (variables: GameVariable[]) => {
    updateProject((prev) => ({ ...prev, variables }));
  };

  const handleChangeWorld = (patch: Partial<WorldSettings>) => {
    updateProject((prev) => ({ ...prev, world: { ...prev.world, ...patch } }), false);
  };

  const handleApplyPreset = (presetId: EnvironmentPresetId) => {
    updateProject((prev) => ({
      ...prev,
      world: { ...prev.world, ...structuredClone(WORLD_PRESETS[presetId].settings) },
    }));
    showToast(`Environment: ${WORLD_PRESETS[presetId].label}`);
  };

  // Multi-scene handlers
  const scenes = project.scenes ?? [];
  const activeSceneId = project.activeSceneId ?? scenes[0]?.id ?? 'scene_main';

  const handleSelectScene = (sceneId: string) => {
    const target = scenes.find((s) => s.id === sceneId);
    if (!target || sceneId === activeSceneId) return;
    setProject((prev) => {
      const synced = syncActiveScene(prev, prev);
      return {
        ...synced,
        activeSceneId: sceneId,
        objects: structuredClone(target.objects),
        world: structuredClone(target.world),
        variables: structuredClone(target.variables),
        events: structuredClone(target.events),
        nodeGraph: target.nodeGraph
          ? structuredClone(target.nodeGraph)
          : buildNodeGraphFromEvents(target.events),
        animations: target.animations ? structuredClone(target.animations) : [],
      };
    });
    setSelectedId(null);
    setSelectedScriptId(null);
    showToast(`Switched to "${target.name}"`);
  };

  const handleCreateScene = (name: string) => {
    const newScene: SceneData = {
      id: makeId('scene'),
      name,
      objects: [],
      world: structuredClone(WORLD_PRESETS.studio.settings),
      variables: structuredClone(project.variables),
      events: [],
      nodeGraph: { nodes: [], edges: [] },
    };
    setProject((prev) => {
      const synced = syncActiveScene(prev, prev);
      return {
        ...synced,
        activeSceneId: newScene.id,
        scenes: [...(synced.scenes ?? []), newScene],
        objects: [],
        world: newScene.world,
        events: [],
        nodeGraph: { nodes: [], edges: [] },
      };
    });
    setSelectedId(null);
    showToast(`Created scene "${name}"`);
  };

  const handleDuplicateScene = (sceneId: string) => {
    const src = scenes.find((s) => s.id === sceneId);
    if (!src) return;
    const copy: SceneData = {
      ...structuredClone(src),
      id: makeId('scene'),
      name: `${src.name} Copy`,
    };
    setProject((prev) => ({
      ...prev,
      scenes: [...(prev.scenes ?? []), copy],
    }));
    showToast(`Duplicated "${src.name}"`);
  };

  const handleDeleteScene = (sceneId: string) => {
    if (scenes.length <= 1) return;
    setProject((prev) => {
      const remaining = (prev.scenes ?? []).filter((s) => s.id !== sceneId);
      if (prev.activeSceneId === sceneId && remaining[0]) {
        const next = remaining[0];
        return {
          ...prev,
          scenes: remaining,
          activeSceneId: next.id,
          objects: structuredClone(next.objects),
          world: structuredClone(next.world),
          variables: structuredClone(next.variables),
          events: structuredClone(next.events),
          nodeGraph: next.nodeGraph ?? buildNodeGraphFromEvents(next.events),
        };
      }
      return { ...prev, scenes: remaining };
    });
    showToast('Scene deleted');
  };

  const handleLoadTemplate = (templateId: 'meadow' | 'tower' | 'studio') => {
    const next = ensureScenes(
      templateId === 'tower'
        ? createObstacleTowerProject()
        : templateId === 'studio'
          ? createStudioSandboxProject()
          : createMeadowQuestProject(),
    );
    setProject(next);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedId(null);
    setActiveModelId(next.customModels[0]?.id ?? '');
    setActiveTab('scene');
    showToast(`Loaded ${next.name}`);
  };

  const handleUpdateModel = (model: CustomModelDef) => {
    updateProject(
      (prev) => ({
        ...prev,
        customModels: prev.customModels.map((m) => (m.id === model.id ? model : m)),
      }),
      false,
    );
  };

  const handleCreateModel = (model: CustomModelDef) => {
    updateProject((prev) => ({
      ...prev,
      customModels: [...prev.customModels, model],
    }));
    setActiveModelId(model.id);
    showToast(`Created model: ${model.name}`);
  };

  const handleDeleteModel = (id: string) => {
    updateProject((prev) => {
      const remaining = prev.customModels.filter((m) => m.id !== id);
      if (activeModelId === id) setActiveModelId(remaining[0]?.id ?? '');
      return {
        ...prev,
        customModels: remaining,
        objects: prev.objects.filter((o) => o.customModelId !== id),
      };
    });
  };

  const handleOpenModelEditor = (modelId: string) => {
    if (modelId && project.customModels.some((m) => m.id === modelId)) {
      setActiveModelId(modelId);
    } else if (project.customModels[0]) {
      setActiveModelId(project.customModels[0].id);
    }
    setActiveTab('model');
  };

  const handleTogglePlay = () => {
    if (!isPlaying) {
      setActiveTab('scene');
      setAgentOpen(false);
      setIsPlaying(true);
    } else {
      setIsPlaying(false);
    }
  };

  const handleImportProject = (imported: ProjectData) => {
    const normalized = ensureScenes(imported);
    setProject(normalized);
    setHistoryPast([]);
    setHistoryFuture([]);
    setSelectedId(null);
    setActiveModelId(normalized.customModels[0]?.id ?? '');
    setActiveTab('scene');
  };

  const handleAgentCommand = (text: string) => {
    const userMsg: AgentChatMessage = {
      id: makeId('msg'),
      role: 'user',
      text,
    };
    const res = runLocalAgentCommand(text, project, selectedId);

    if (res.projectPatch) {
      updateProject((prev) => {
        const merged: ProjectData = { ...prev, ...res.projectPatch };
        if (res.projectPatch?.events && !res.projectPatch.nodeGraph) {
          merged.nodeGraph = buildNodeGraphFromEvents(res.projectPatch.events);
        }
        return merged;
      });
    }
    if (res.selectId !== undefined) setSelectedId(res.selectId);
    if (res.openModelId) setActiveModelId(res.openModelId);
    if (res.openTab) setActiveTab(res.openTab);
    if (res.triggerPlay) {
      setActiveTab('scene');
      setAgentOpen(false);
      setIsPlaying(true);
    }

    const agentMsg: AgentChatMessage = {
      id: makeId('msg'),
      role: 'agent',
      text: res.reply,
      actions: res.actionsTaken,
    };
    setAgentMessages((prev) => [...prev, userMsg, agentMsg]);
  };

  const tabs: { id: WorkspaceTab; label: string }[] = [
    { id: 'scene', label: 'Scene' },
    { id: 'model', label: 'Models' },
    { id: 'animate', label: 'Animate' },
    { id: 'nodes', label: 'Nodes' },
    { id: 'events', label: 'Events' },
    { id: 'world', label: 'World' },
  ];

  const hasControlScript = project.events.some(
    (e) => e.enabled && e.actions.some((a) => a.type === 'playerControls'),
  );

  const activeGraph = project.nodeGraph ?? buildNodeGraphFromEvents(project.events);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#14161b] text-[#e6e9ef]">
      {/* Strict 3-Zone Top Bar */}
      <header className="flex h-[46px] shrink-0 items-center justify-between gap-8 border-b border-white/8 bg-[#171a21] px-4">
        {/* Zone 1: Single text element wordmark */}
        <button
          onClick={() => {
            if (!isPlaying) setActiveTab('scene');
          }}
          className="text-sm font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          Blockforge 3D
        </button>

        {/* Zone 2: 5 concise single-line nav tabs */}
        <nav className="flex items-center gap-5">
          {tabs.map((tab) => {
            const active = activeTab === tab.id && !isPlaying;
            return (
              <button
                key={tab.id}
                disabled={isPlaying}
                onClick={() => setActiveTab(tab.id)}
                className={`border-b-2 py-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-amber-500 text-white'
                    : isPlaying
                      ? 'border-transparent text-slate-600'
                      : 'border-transparent text-slate-400 hover:text-slate-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          <button
            onClick={handleTogglePlay}
            className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isPlaying
                ? 'bg-red-500 text-white hover:bg-red-400'
                : 'bg-emerald-500 text-[#071911] hover:bg-emerald-400'
            }`}
          >
            {isPlaying ? (
              <>
                <Square className="h-3 w-3 fill-current" />
                Stop
              </>
            ) : (
              <>
                <Play className="h-3 w-3 fill-current" />
                Play
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        <div
          className={`flex h-full w-full ${
            activeTab === 'scene' || isPlaying ? 'flex' : 'hidden'
          }`}
        >
          {!isPlaying && panelsVisible && (
            <SceneOutliner
              objects={project.objects}
              scripts={project.events}
              customModels={project.customModels}
              importedAssets={project.importedAssets}
              selectedId={selectedId}
              selectedScriptId={selectedScriptId}
              onSelect={handleSelectObject}
              onSelectScript={handleSelectScript}
              onAddObject={handleAddObject}
              onAddScript={handleAddScript}
              onToggleScriptEnabled={handleToggleScriptEnabled}
              onDuplicateScript={handleDuplicateScript}
              onDeleteScript={handleDeleteScript}
              onAddCustomModel={handleAddCustomModel}
              onAddImportedAsset={handleAddImportedAsset}
              onImport3DFile={handleImport3DFile}
              onToggleVisible={handleToggleVisible}
              onDuplicate={handleDuplicateObject}
              onDelete={handleDeleteObject}
              onOpenModelEditor={handleOpenModelEditor}
              onCreateBlankModel={handleCreateBlankModel}
            />
          )}

          {/* Center 3D Viewport */}
          <div className="relative min-w-0 flex-1 overflow-hidden">
            <SceneViewport
              objects={project.objects}
              customModels={project.customModels}
              importedAssets={project.importedAssets}
              world={project.world}
              variables={project.variables}
              events={project.events}
              animations={project.animations ?? []}
              selectedId={selectedId}
              onSelect={handleSelectObject}
              onTransformChange={handleTransformChange}
              transformMode={transformMode}
              transformSpace={transformSpace}
              snapEnabled={snapEnabled}
              shadingMode={shadingMode}
              cameraPreset={cameraPreset}
              focusNonce={focusNonce}
              isPlaying={isPlaying}
              restartNonce={restartNonce}
              onPlayHudUpdate={setPlayHud}
              onRestartRequested={() => setRestartNonce((n) => n + 1)}
              onLoadSceneRequest={(sceneId) => {
                handleSelectScene(sceneId);
                setRestartNonce((n) => n + 1);
              }}
            />

            {/* Clean Empty Scene Hint (NO default controls/models) */}
            {!isPlaying && project.objects.length === 0 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="pointer-events-auto rounded-lg border border-white/10 bg-[#171a22]/88 px-6 py-4 text-center shadow-lg">
                  <div className="text-sm font-semibold text-slate-100">Blank Project</div>
                  <p className="mt-1 text-xs text-slate-400">
                    Use the Scene list to add a Baseplate, create a Script, build a Model, or import .GLB/.OBJ/.STL/.FBX.
                  </p>
                </div>
              </div>
            )}

            {/* Edit-mode Viewport Overlays */}
            {!isPlaying && (
              <>
                {/* Top-Left Transform & History Toolbar */}
                <div className="absolute left-3 top-3 flex items-center gap-1 rounded-md border border-white/10 bg-[#181b22]/92 p-1">
                  <button
                    onClick={() => setPanelsVisible((v) => !v)}
                    className={`rounded p-1.5 text-slate-300 hover:bg-white/8 ${
                      !panelsVisible ? 'text-amber-400' : ''
                    }`}
                    title="Toggle side panels (H)"
                  >
                    <PanelLeft className="h-3.5 w-3.5" />
                  </button>
                  <div className="mx-0.5 h-4 w-px bg-white/10" />
                  <button
                    onClick={handleUndo}
                    disabled={historyPast.length === 0}
                    className="rounded p-1.5 text-slate-300 hover:bg-white/8 disabled:opacity-30"
                    title="Undo (Ctrl+Z)"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={handleRedo}
                    disabled={historyFuture.length === 0}
                    className="rounded p-1.5 text-slate-300 hover:bg-white/8 disabled:opacity-30"
                    title="Redo (Ctrl+Y)"
                  >
                    <Redo2 className="h-3.5 w-3.5" />
                  </button>
                  <div className="mx-0.5 h-4 w-px bg-white/10" />
                  {(
                    [
                      { id: 'translate', label: 'Move', key: 'G', icon: Move },
                      { id: 'rotate', label: 'Rotate', key: 'R', icon: RotateCw },
                      { id: 'scale', label: 'Scale', key: 'S', icon: Scaling },
                    ] as const
                  ).map((tool) => {
                    const Icon = tool.icon;
                    const active = transformMode === tool.id;
                    return (
                      <button
                        key={tool.id}
                        onClick={() => setTransformMode(tool.id)}
                        className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium whitespace-nowrap ${
                          active
                            ? 'bg-amber-500 text-[#14161b]'
                            : 'text-slate-300 hover:bg-white/8'
                        }`}
                        title={`${tool.label} (${tool.key})`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span className="hidden xl:inline">{tool.label}</span>
                      </button>
                    );
                  })}
                  <div className="mx-0.5 h-4 w-px bg-white/10" />
                  <button
                    onClick={() => setSnapEnabled((s) => !s)}
                    className={`flex items-center gap-1 rounded px-2 py-1 text-xs whitespace-nowrap ${
                      snapEnabled
                        ? 'bg-white/15 text-amber-300'
                        : 'text-slate-400 hover:bg-white/8'
                    }`}
                    title="Snap to grid"
                  >
                    <Magnet className="h-3.5 w-3.5" />
                    Snap
                  </button>
                  <button
                    onClick={() =>
                      setTransformSpace((s) => (s === 'world' ? 'local' : 'world'))
                    }
                    className="rounded px-2 py-1 text-xs capitalize text-slate-300 hover:bg-white/8 whitespace-nowrap"
                    title="Toggle World / Local gizmo space"
                  >
                    {transformSpace}
                  </button>
                </div>

                {/* Top-Right Shading & Camera Bar */}
                <div className="absolute right-3 top-3 flex items-center gap-1.5">
                  <div className="flex items-center gap-0.5 rounded-md border border-white/10 bg-[#181b22]/92 p-1">
                    {(['rendered', 'solid', 'wireframe'] as ShadingMode[]).map((m) => (
                      <button
                        key={m}
                        onClick={() => setShadingMode(m)}
                        className={`rounded px-2 py-1 text-[11px] font-medium capitalize whitespace-nowrap ${
                          shadingMode === m
                            ? 'bg-white/15 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <div className="hidden items-center gap-0.5 rounded-md border border-white/10 bg-[#181b22]/92 p-1 lg:flex">
                    {(['persp', 'top', 'front', 'side'] as CameraViewPreset[]).map((v) => (
                      <button
                        key={v}
                        onClick={() => setCameraPreset({ id: v, nonce: Date.now() })}
                        className="rounded px-2 py-1 text-[11px] capitalize text-slate-300 hover:bg-white/10 hover:text-white whitespace-nowrap"
                      >
                        {v}
                      </button>
                    ))}
                    <button
                      onClick={() => setFocusNonce((n) => n + 1)}
                      className="rounded p-1 text-slate-300 hover:bg-white/10 hover:text-amber-300"
                      title="Focus selected (F)"
                    >
                      <Crosshair className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Bottom-Left .BF3 Export / Import / ZIP Converter */}
                <div className="absolute bottom-3 left-3 flex items-center gap-1.5">
                  <button
                    onClick={() => setBuildOpen(true)}
                    className="flex items-center gap-1.5 rounded border border-white/12 bg-[#181b22]/95 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-amber-500/50 hover:text-white whitespace-nowrap"
                  >
                    <FolderArchive className="h-3.5 w-3.5 text-amber-400" />
                    BF3 Export & ZIP Converter
                  </button>
                </div>
              </>
            )}

            {/* Play Mode Clean HUD */}
            {isPlaying && (
              <>
                <div className="pointer-events-none absolute left-4 top-3 flex items-center gap-3 rounded-md border border-white/10 bg-[#14161b]/90 px-3.5 py-2 text-xs text-slate-100">
                  {Object.entries(playHud.variables).map(([name, val], i) => (
                    <React.Fragment key={name}>
                      {i > 0 && <span className="text-slate-600">·</span>}
                      <span>
                        <span className="text-slate-400">{name} </span>
                        <span className="font-mono font-semibold text-amber-300 tabular-nums">
                          {val}
                        </span>
                      </span>
                    </React.Fragment>
                  ))}
                  {Object.keys(playHud.variables).length === 0 && (
                    <span className="text-slate-300">Playing {project.name}</span>
                  )}
                </div>

                <div className="absolute right-4 top-3 flex items-center gap-2">
                  <button
                    onClick={() => setRestartNonce((n) => n + 1)}
                    className="flex items-center gap-1.5 rounded-md border border-white/12 bg-[#14161b]/90 px-3 py-1.5 text-xs text-slate-200 hover:bg-[#1f242f]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restart
                  </button>
                </div>

                {playHud.message && (
                  <div className="pointer-events-none absolute left-1/2 top-14 -translate-x-1/2 rounded-md border border-amber-500/40 bg-[#14161b]/95 px-4 py-2 text-sm font-medium text-amber-200 shadow-lg">
                    {playHud.message}
                  </div>
                )}

                {playHud.status === 'won' && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                    <div className="flex flex-col items-center rounded-lg border border-emerald-500/40 bg-[#161a22] px-8 py-6 text-center shadow-2xl">
                      <div className="text-xl font-bold text-emerald-300">Level Complete</div>
                      <div className="mt-1 text-xs text-slate-300">
                        {Object.entries(playHud.variables)
                          .map(([k, v]) => `${k}: ${v}`)
                          .join(' · ')}
                      </div>
                      <div className="mt-5 flex gap-2.5">
                        <button
                          onClick={() => setRestartNonce((n) => n + 1)}
                          className="rounded bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-[#071911] hover:bg-emerald-400"
                        >
                          Play Again
                        </button>
                        <button
                          onClick={() => setIsPlaying(false)}
                          className="rounded border border-white/15 bg-[#222631] px-4 py-1.5 text-xs text-slate-100 hover:bg-[#2c3140]"
                        >
                          Back to Editor
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md border border-white/8 bg-[#14161b]/88 px-3 py-1 text-[11px] text-slate-300 whitespace-nowrap">
                  {hasControlScript
                    ? 'WASD / Arrows Move · Space Jump · Drag Orbit · Esc Stop'
                    : 'No controls scripted · Add Character Controls in Scripts/Events · Drag Orbit · Esc Stop'}
                </div>
              </>
            )}
          </div>

          {!isPlaying && panelsVisible && (
            <ObjectInspector
              object={selectedObject}
              script={selectedScript}
              onUpdate={handleUpdateObject}
              onDuplicate={handleDuplicateObject}
              onDelete={handleDeleteObject}
              onUpdateScript={handleUpdateScript}
              onDuplicateScript={handleDuplicateScript}
              onDeleteScript={handleDeleteScript}
              onOpenEvents={() => setActiveTab('events')}
              onOpenNodes={() => setActiveTab('nodes')}
              onOpenModelEditor={handleOpenModelEditor}
            />
          )}
        </div>

        {/* Built-in 3D Model Editor with Reshaping & Vertex Sculpting */}
        {!isPlaying && activeTab === 'model' && (
          <ModelEditor
            models={project.customModels}
            activeModelId={activeModelId}
            onSelectModel={setActiveModelId}
            onUpdateModel={handleUpdateModel}
            onCreateModel={handleCreateModel}
            onDeleteModel={handleDeleteModel}
            onPlaceInScene={handleAddCustomModel}
            onImport3DFile={handleImport3DFile}
          />
        )}

        {/* Built-in 3D Keyframe Animation Studio */}
        {!isPlaying && activeTab === 'animate' && (
          <AnimationStudio
            objects={project.objects}
            customModels={project.customModels}
            importedAssets={project.importedAssets}
            world={project.world}
            animations={project.animations ?? []}
            onChangeAnimations={(animations) =>
              updateProject((prev) => ({ ...prev, animations }))
            }
          />
        )}

        {/* Visual Node-Based Scripting Editor */}
        {!isPlaying && activeTab === 'nodes' && (
          <NodeScriptEditor
            objects={project.objects}
            variables={project.variables}
            graph={activeGraph}
            currentEvents={project.events}
            onChangeGraph={handleChangeNodeGraph}
            onPlay={handleTogglePlay}
          />
        )}

        {/* GDevelop-Style Event Sheet Editor */}
        {!isPlaying && activeTab === 'events' && (
          <EventSheet
            project={project}
            objects={project.objects}
            variables={project.variables}
            events={project.events}
            onChangeEvents={handleChangeEvents}
            onChangeVariables={handleChangeVariables}
            onPlay={handleTogglePlay}
          />
        )}

        {/* World, Camera, Multi-Scene & Templates */}
        {!isPlaying && activeTab === 'world' && (
          <WorldPanel
            world={project.world}
            scenes={scenes}
            activeSceneId={activeSceneId}
            onSelectScene={handleSelectScene}
            onCreateScene={handleCreateScene}
            onDuplicateScene={handleDuplicateScene}
            onDeleteScene={handleDeleteScene}
            onChangeWorld={handleChangeWorld}
            onApplyPreset={handleApplyPreset}
            onLoadTemplate={handleLoadTemplate}
          />
        )}
      </main>

      {/* Build Tools / .BF3 Exporter / 3D Import / BF3 -> ZIP Converter Modal */}
      <BuildToolsModal
        open={buildOpen}
        onClose={() => setBuildOpen(false)}
        project={project}
        onImportProject={handleImportProject}
        onImport3DFile={handleImport3DFile}
        onToast={showToast}
      />

      {/* Offline Zero-API Local Agent Floating Button & Drawer */}
      {!isPlaying && (
        <>
          <button
            onClick={() => setAgentOpen((v) => !v)}
            className={`fixed z-30 flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-[#1a1d26] px-3 py-1.5 text-xs font-medium text-amber-300 shadow-lg hover:bg-[#232836] whitespace-nowrap transition-[right] ${
              activeTab === 'animate' ? 'bottom-[218px] right-4' : 'bottom-3'
            } ${
              activeTab === 'scene' && panelsVisible
                ? 'right-[268px]'
                : activeTab === 'model'
                  ? 'right-[276px]'
                  : activeTab === 'events'
                    ? 'right-[252px]'
                    : activeTab === 'animate'
                      ? ''
                      : 'right-4'
            }`}
            title="Open Offline Local Agent (Ctrl+K)"
          >
            <Terminal className="h-3.5 w-3.5" />
            Local Agent
          </button>
          <LocalAgentDrawer
            open={agentOpen}
            onClose={() => setAgentOpen(false)}
            messages={agentMessages}
            onSubmitCommand={handleAgentCommand}
          />
        </>
      )}

      {/* Subtle Toast Notification */}
      {toast && (
        <div className="pointer-events-none fixed bottom-12 left-1/2 z-50 -translate-x-1/2 rounded-md border border-white/12 bg-[#1c202a] px-3.5 py-1.5 text-xs text-slate-100 shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
