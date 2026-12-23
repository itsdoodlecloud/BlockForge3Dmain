import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Diamond,
  Move,
  Pause,
  Play,
  Plus,
  RotateCw,
  Scaling,
  SkipBack,
  Trash2,
} from 'lucide-react';
import {
  AnimationClip,
  AnimationKeyframe,
  AnimationTrack,
  CustomModelDef,
  ImportedAsset,
  KeyframeEasing,
  SceneObjectData,
  TransformMode,
  WorldSettings,
} from '../types/editor';
import {
  createEmptyClip,
  createKeyframeFromObject,
  sampleTrackAtTime,
  upsertKeyframe,
} from '../engine/animation';
import { buildSceneObjectGroup, disposeObject3D } from '../engine/meshBuilder';
import { loadImportedAssetGroup } from '../engine/modelImporter';

interface AnimationStudioProps {
  objects: SceneObjectData[];
  customModels: CustomModelDef[];
  importedAssets?: ImportedAsset[];
  world: WorldSettings;
  animations: AnimationClip[];
  onChangeAnimations: (next: AnimationClip[]) => void;
}

const EASING_OPTIONS: { value: KeyframeEasing; label: string }[] = [
  { value: 'linear', label: 'Linear' },
  { value: 'easeIn', label: 'Ease In' },
  { value: 'easeOut', label: 'Ease Out' },
  { value: 'easeInOut', label: 'Ease In / Out' },
  { value: 'step', label: 'Step (Hold)' },
];

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const AnimationStudio: React.FC<AnimationStudioProps> = ({
  objects,
  customModels,
  importedAssets = [],
  world,
  animations,
  onChangeAnimations,
}) => {
  const [activeClipId, setActiveClipId] = useState<string>(animations[0]?.id ?? '');
  const [activeTrackId, setActiveTrackId] = useState<string | null>(
    animations[0]?.tracks[0]?.id ?? null,
  );
  const [selectedKeyTime, setSelectedKeyTime] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [autoKey, setAutoKey] = useState(true);
  const [defaultEasing, setDefaultEasing] = useState<KeyframeEasing>('easeInOut');
  const [trackPickId, setTrackPickId] = useState<string>('');

  const activeClip = animations.find((c) => c.id === activeClipId) ?? animations[0] ?? null;
  const activeTrack =
    activeClip?.tracks.find((t) => t.id === activeTrackId) ?? activeClip?.tracks[0] ?? null;

  useEffect(() => {
    if (activeClip && activeClip.id !== activeClipId) {
      setActiveClipId(activeClip.id);
    }
    if (!activeClip) {
      setActiveTrackId(null);
      setSelectedKeyTime(null);
      return;
    }
    if (!activeClip.tracks.some((t) => t.id === activeTrackId)) {
      setActiveTrackId(activeClip.tracks[0]?.id ?? null);
    }
  }, [animations, activeClipId]);

  const updateClip = (clipId: string, patch: Partial<AnimationClip>) => {
    onChangeAnimations(
      animations.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
    );
  };

  const handleNewClip = () => {
    const clip = createEmptyClip(`Clip ${animations.length + 1}`);
    onChangeAnimations([...animations, clip]);
    setActiveClipId(clip.id);
    setActiveTrackId(null);
    setCurrentTime(0);
    setIsPlayingPreview(false);
  };

  const handleDeleteClip = (id: string) => {
    const rest = animations.filter((c) => c.id !== id);
    onChangeAnimations(rest);
    if (activeClipId === id) {
      setActiveClipId(rest[0]?.id ?? '');
      setActiveTrackId(rest[0]?.tracks[0]?.id ?? null);
      setIsPlayingPreview(false);
    }
  };

  const handleAddTrack = () => {
    if (!activeClip) return;
    const objId = trackPickId || objects[0]?.id;
    const obj = objects.find((o) => o.id === objId);
    if (!obj) return;
    if (activeClip.tracks.some((t) => t.targetId === obj.id)) {
      const existing = activeClip.tracks.find((t) => t.targetId === obj.id);
      if (existing) setActiveTrackId(existing.id);
      return;
    }
    const newTrack: AnimationTrack = {
      id: `trk_${Math.random().toString(36).slice(2, 8)}`,
      targetId: obj.id,
      targetName: obj.name,
      keyframes: [createKeyframeFromObject(obj, 0, defaultEasing)],
    };
    updateClip(activeClip.id, { tracks: [...activeClip.tracks, newTrack] });
    setActiveTrackId(newTrack.id);
    setSelectedKeyTime(0);
  };

  const handleDeleteTrack = (trackId: string) => {
    if (!activeClip) return;
    updateClip(activeClip.id, {
      tracks: activeClip.tracks.filter((t) => t.id !== trackId),
    });
    if (activeTrackId === trackId) {
      setActiveTrackId(null);
      setSelectedKeyTime(null);
    }
  };

  // Three.js Preview Canvas refs
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({
    objects,
    customModels,
    importedAssets,
    world,
    activeClip,
    activeTrack,
    currentTime,
    autoKey,
    defaultEasing,
    updateClip,
    setActiveTrackId,
    setSelectedKeyTime,
  });
  stateRef.current = {
    objects,
    customModels,
    importedAssets,
    world,
    activeClip,
    activeTrack,
    currentTime,
    autoKey,
    defaultEasing,
    updateClip,
    setActiveTrackId,
    setSelectedKeyTime,
  };

  const apiRef = useRef<{
    syncScene: () => void;
    applyPoseAtTime: (t: number) => void;
    captureKeyframe: () => void;
    setMode: (m: TransformMode) => void;
  } | null>(null);

  const captureKeyframeAtCurrent = (
    targetTrack: AnimationTrack,
    mesh: THREE.Object3D,
    t: number,
  ) => {
    const clip = stateRef.current.activeClip;
    if (!clip) return;
    const kf: AnimationKeyframe = {
      time: round2(t),
      position: [round2(mesh.position.x), round2(mesh.position.y), round2(mesh.position.z)],
      rotation: [
        round2(THREE.MathUtils.radToDeg(mesh.rotation.x)),
        round2(THREE.MathUtils.radToDeg(mesh.rotation.y)),
        round2(THREE.MathUtils.radToDeg(mesh.rotation.z)),
      ],
      scale: [round2(mesh.scale.x), round2(mesh.scale.y), round2(mesh.scale.z)],
      easing: stateRef.current.defaultEasing,
    };
    const nextTracks = clip.tracks.map((tr) =>
      tr.id === targetTrack.id ? upsertKeyframe(tr, kf) : tr,
    );
    stateRef.current.updateClip(clip.id, { tracks: nextTracks });
    stateRef.current.setSelectedKeyTime(kf.time);
  };

  const customModelsKey = JSON.stringify(customModels);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 400);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#232732');

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || 800) / Math.max(1, container.clientHeight || 400),
      0.1,
      200,
    );
    camera.position.set(11, 8, 13);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = !isSoftwareGl;
    orbit.target.set(0, 1.2, 0);
    orbit.update();

    const transform = new TransformControls(camera, renderer.domElement);
    transform.setSize(0.85);
    scene.add(transform.getHelper());

    scene.add(new THREE.HemisphereLight('#b7c7e2', '#282c36', 0.95));
    const sun = new THREE.DirectionalLight('#fff6e8', 2.0);
    sun.position.set(12, 18, 10);
    scene.add(sun);

    const grid = new THREE.GridHelper(40, 40, 0xf59e0b, 0x4b5563);
    const gMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    gMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.25;
      m.depthWrite = false;
    });
    scene.add(grid);

    const objsGroup = new THREE.Group();
    scene.add(objsGroup);
    const meshMap = new Map<string, THREE.Group>();

    let frameId = 0;
    let disposed = false;

    const renderOnce = () => {
      if (disposed) return;
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        orbit.update();
        renderer.render(scene, camera);
      });
    };

    orbit.addEventListener('change', renderOnce);
    transform.addEventListener('change', renderOnce);

    transform.addEventListener('dragging-changed', (e) => {
      orbit.enabled = !e.value;
      if (!e.value && transform.object && stateRef.current.autoKey) {
        const track = stateRef.current.activeTrack;
        if (track && transform.object.userData.objectId === track.targetId) {
          captureKeyframeAtCurrent(track, transform.object, stateRef.current.currentTime);
        }
      }
    });

    const syncScene = () => {
      transform.detach();
      meshMap.forEach((g) => {
        objsGroup.remove(g);
        disposeObject3D(g);
      });
      meshMap.clear();

      for (const o of stateRef.current.objects) {
        const g = buildSceneObjectGroup(o, stateRef.current.customModels);
        objsGroup.add(g);
        meshMap.set(o.id, g);
        if (o.type === 'imported' && o.importedAssetId) {
          const asset = stateRef.current.importedAssets.find((a) => a.id === o.importedAssetId);
          if (asset) {
            loadImportedAssetGroup(asset, o.color)
              .then((loaded) => {
                if (disposed || !g.parent) return;
                for (let i = g.children.length - 1; i >= 0; i--) {
                  if (g.children[i].userData.isPlaceholder) g.remove(g.children[i]);
                }
                g.add(loaded);
                renderOnce();
              })
              .catch(() => {});
          }
        }
      }
      applyPoseAtTime(stateRef.current.currentTime);
    };

    const applyPoseAtTime = (t: number) => {
      const clip = stateRef.current.activeClip;
      if (clip) {
        for (const tr of clip.tracks) {
          const g = meshMap.get(tr.targetId);
          if (!g) continue;
          const sampled = sampleTrackAtTime(tr, t);
          if (sampled) {
            g.position.set(sampled.position[0], sampled.position[1], sampled.position[2]);
            g.rotation.set(
              THREE.MathUtils.degToRad(sampled.rotation[0]),
              THREE.MathUtils.degToRad(sampled.rotation[1]),
              THREE.MathUtils.degToRad(sampled.rotation[2]),
            );
            g.scale.set(sampled.scale[0], sampled.scale[1], sampled.scale[2]);
          }
        }
      }
      const tr = stateRef.current.activeTrack;
      const selMesh = tr ? meshMap.get(tr.targetId) : undefined;
      if (selMesh && !transform.dragging) {
        transform.attach(selMesh);
      } else if (!selMesh) {
        transform.detach();
      }
      renderOnce();
    };

    const captureKeyframe = () => {
      const tr = stateRef.current.activeTrack;
      if (!tr) return;
      const mesh = meshMap.get(tr.targetId);
      if (!mesh) return;
      captureKeyframeAtCurrent(tr, mesh, stateRef.current.currentTime);
    };

    // Click object in preview to select its track
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let dx = 0;
    let dy = 0;
    const onDown = (e: PointerEvent) => {
      dx = e.clientX;
      dy = e.clientY;
    };
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - dx, e.clientY - dy) > 6 || transform.dragging) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(objsGroup.children, true);
      for (const hit of hits) {
        let cur: THREE.Object3D | null = hit.object;
        while (cur && cur !== objsGroup) {
          if (cur.userData.objectId) {
            const objId = cur.userData.objectId as string;
            const tr = stateRef.current.activeClip?.tracks.find((t) => t.targetId === objId);
            if (tr) stateRef.current.setActiveTrackId(tr.id);
            return;
          }
          cur = cur.parent;
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    apiRef.current = {
      syncScene,
      applyPoseAtTime,
      captureKeyframe,
      setMode: (m) => {
        transform.setMode(m);
        renderOnce();
      },
    };

    syncScene();

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w < 10 || h < 10) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderOnce();
    });
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      transform.dispose();
      orbit.dispose();
      envTex.dispose();
      meshMap.forEach((g) => disposeObject3D(g));
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      apiRef.current = null;
    };
  }, []);

  useEffect(() => {
    apiRef.current?.syncScene();
  }, [objects, customModelsKey]);

  useEffect(() => {
    apiRef.current?.applyPoseAtTime(currentTime);
  }, [currentTime, activeClipId, activeTrackId, animations]);

  useEffect(() => {
    apiRef.current?.setMode(transformMode);
  }, [transformMode]);

  // Playback loop
  useEffect(() => {
    if (!isPlayingPreview || !activeClip) return;
    let last = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setCurrentTime((prev) => {
        const next = prev + dt;
        if (next >= activeClip.duration) {
          if (activeClip.loop) return next % activeClip.duration;
          setIsPlayingPreview(false);
          return activeClip.duration;
        }
        return next;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [isPlayingPreview, activeClip]);

  // Keyboard shortcut: I to insert keyframe
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key.toLowerCase() === 'i') {
        apiRef.current?.captureKeyframe();
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlayingPreview((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleRulerScrub = (clientX: number) => {
    const el = rulerRef.current;
    if (!el || !activeClip) return;
    const rect = el.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    setCurrentTime(round2(frac * activeClip.duration));
  };

  const selectedKey =
    activeTrack && selectedKeyTime !== null
      ? activeTrack.keyframes.find((k) => Math.abs(k.time - selectedKeyTime) < 0.05) ?? null
      : null;

  const deleteSelectedKeyframe = () => {
    if (!activeClip || !activeTrack || !selectedKey) return;
    const nextTracks = activeClip.tracks.map((tr) =>
      tr.id === activeTrack.id
        ? { ...tr, keyframes: tr.keyframes.filter((k) => Math.abs(k.time - selectedKey.time) > 0.04) }
        : tr,
    );
    updateClip(activeClip.id, { tracks: nextTracks });
    setSelectedKeyTime(null);
  };

  const updateSelectedKeyEasing = (easing: KeyframeEasing) => {
    if (!activeClip || !activeTrack || !selectedKey) return;
    const nextTracks = activeClip.tracks.map((tr) =>
      tr.id === activeTrack.id
        ? {
            ...tr,
            keyframes: tr.keyframes.map((k) =>
              Math.abs(k.time - selectedKey.time) < 0.04 ? { ...k, easing } : k,
            ),
          }
        : tr,
    );
    updateClip(activeClip.id, { tracks: nextTracks });
  };

  const duration = activeClip?.duration ?? 4;
  const playheadPct = Math.max(0, Math.min(100, (currentTime / Math.max(0.1, duration)) * 100));

  return (
    <div className="flex h-full w-full flex-col bg-[#14161b]">
      {/* Upper Area: Clips/Tracks Sidebar + 3D Preview */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Rail */}
        <aside className="flex w-[240px] shrink-0 flex-col border-r border-white/8 bg-[#191c23]">
          <div className="flex items-center justify-between border-b border-white/8 px-3 py-2.5">
            <span className="text-xs font-semibold text-slate-200">Animation Clips</span>
            <button
              onClick={handleNewClip}
              className="flex items-center gap-1 rounded bg-amber-500 px-2 py-1 text-[11px] font-semibold text-[#14161b] hover:bg-amber-400"
            >
              <Plus className="h-3 w-3" />
              New
            </button>
          </div>

          <div className="max-h-[160px] space-y-1 overflow-y-auto border-b border-white/8 p-2">
            {animations.length === 0 ? (
              <div className="px-2 py-3 text-center text-[11px] text-slate-500">
                No animation clips yet. Click New to start animating.
              </div>
            ) : (
              animations.map((c) => {
                const active = c.id === activeClip?.id;
                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      setActiveClipId(c.id);
                      setCurrentTime(0);
                      setIsPlayingPreview(false);
                    }}
                    className={`group flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs ${
                      active
                        ? 'bg-amber-500/18 text-amber-200'
                        : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <span className="truncate">{c.name}</span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteClip(c.id);
                      }}
                      className="p-0.5 text-slate-500 opacity-0 hover:text-red-400 group-hover:opacity-100"
                      title="Delete clip"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {activeClip && (
            <div className="space-y-2.5 border-b border-white/8 p-3 text-xs">
              <label className="block">
                <span className="mb-1 block text-[11px] text-slate-400">Clip Name</span>
                <input
                  type="text"
                  value={activeClip.name}
                  onChange={(e) => updateClip(activeClip.id, { name: e.target.value })}
                  className="w-full rounded border border-white/10 bg-[#14161b] px-2 py-1 text-xs text-slate-100 outline-none focus:border-amber-500"
                />
              </label>
              <label className="flex items-center justify-between text-[11px] text-slate-300">
                <span>Duration (s)</span>
                <input
                  type="number"
                  min={0.5}
                  max={60}
                  step={0.5}
                  value={activeClip.duration}
                  onChange={(e) =>
                    updateClip(activeClip.id, {
                      duration: Math.max(0.5, Number(e.target.value) || 4),
                    })
                  }
                  className="w-16 rounded border border-white/10 bg-[#14161b] px-1.5 py-0.5 text-right font-mono text-xs text-slate-100 tabular-nums"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-300">
                <span>Loop</span>
                <input
                  type="checkbox"
                  checked={activeClip.loop}
                  onChange={(e) => updateClip(activeClip.id, { loop: e.target.checked })}
                  className="accent-amber-500"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between text-[11px] text-slate-300">
                <span>Auto-Play in Game</span>
                <input
                  type="checkbox"
                  checked={activeClip.autoPlay}
                  onChange={(e) => updateClip(activeClip.id, { autoPlay: e.target.checked })}
                  className="accent-emerald-500"
                />
              </label>
            </div>
          )}

          {/* Add Track */}
          {activeClip && (
            <div className="flex min-h-0 flex-1 flex-col p-2.5">
              <div className="mb-1.5 text-[11px] font-semibold text-slate-400">Add Object Track</div>
              <div className="mb-2 flex gap-1">
                <select
                  value={trackPickId}
                  onChange={(e) => setTrackPickId(e.target.value)}
                  className="min-w-0 flex-1 rounded border border-white/10 bg-[#14161b] px-2 py-1 text-[11px] text-slate-100 outline-none"
                >
                  {objects.length === 0 ? (
                    <option value="">No scene objects</option>
                  ) : (
                    objects.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))
                  )}
                </select>
                <button
                  disabled={objects.length === 0}
                  onClick={handleAddTrack}
                  className="rounded bg-[#2a2f3c] px-2 py-1 text-xs text-amber-300 hover:bg-[#353c4d] disabled:opacity-35"
                  title="Add Track"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex-1 space-y-1 overflow-y-auto">
                {activeClip.tracks.map((tr) => {
                  const active = tr.id === activeTrack?.id;
                  return (
                    <div
                      key={tr.id}
                      onClick={() => setActiveTrackId(tr.id)}
                      className={`group flex cursor-pointer items-center justify-between rounded px-2 py-1 text-[11px] ${
                        active
                          ? 'bg-sky-500/18 text-sky-200'
                          : 'text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      <span className="truncate">{tr.targetName}</span>
                      <span className="flex items-center gap-1">
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                          {tr.keyframes.length}k
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteTrack(tr.id);
                          }}
                          className="text-slate-500 opacity-0 hover:text-red-400 group-hover:opacity-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>

        {/* Center 3D Preview Viewport */}
        <div className="relative min-w-0 flex-1 overflow-hidden bg-[#232732]">
          <div ref={mountRef} className="h-full w-full" />

          {/* Top-Left Transform Mode Bar */}
          <div className="absolute left-3 top-3 flex items-center gap-1 rounded-md border border-white/10 bg-[#181b22]/92 p-1">
            {(
              [
                { id: 'translate', label: 'Move', icon: Move },
                { id: 'rotate', label: 'Rotate', icon: RotateCw },
                { id: 'scale', label: 'Scale', icon: Scaling },
              ] as const
            ).map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  onClick={() => setTransformMode(tool.id)}
                  className={`flex items-center gap-1 rounded px-2 py-1 text-xs font-medium ${
                    transformMode === tool.id
                      ? 'bg-amber-500 text-[#14161b]'
                      : 'text-slate-300 hover:bg-white/8'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tool.label}
                </button>
              );
            })}
          </div>

          {!activeClip && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="pointer-events-auto rounded-lg border border-white/12 bg-[#161922]/92 px-6 py-4 text-center shadow-xl">
                <div className="text-sm font-semibold text-white">Animation Studio</div>
                <p className="mt-1 text-xs text-slate-400">
                  Create a clip to keyframe object movement, rotation, and scale over time.
                </p>
                <button
                  onClick={handleNewClip}
                  className="mt-3 rounded bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-[#14161b] hover:bg-amber-400"
                >
                  Create Animation Clip
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Keyframe Dope Sheet / Timeline */}
      <section className="flex h-[210px] shrink-0 flex-col border-t border-white/10 bg-[#171a22]">
        {/* Transport Toolbar */}
        <div className="flex items-center justify-between gap-3 border-b border-white/8 px-3 py-1.5">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => {
                setIsPlayingPreview(false);
                setCurrentTime(0);
              }}
              className="rounded p-1.5 text-slate-300 hover:bg-white/10"
              title="Skip to start"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
            <button
              disabled={!activeClip}
              onClick={() => setIsPlayingPreview((v) => !v)}
              className={`flex items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold disabled:opacity-35 ${
                isPlayingPreview
                  ? 'bg-red-500 text-white hover:bg-red-400'
                  : 'bg-emerald-500 text-[#071911] hover:bg-emerald-400'
              }`}
            >
              {isPlayingPreview ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3 fill-current" />}
              {isPlayingPreview ? 'Pause' : 'Play'}
            </button>
            <span className="ml-2 font-mono text-xs text-amber-300 tabular-nums">
              {currentTime.toFixed(2)}s
            </span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              / {duration.toFixed(1)}s
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={autoKey}
                onChange={(e) => setAutoKey(e.target.checked)}
                className="accent-amber-500"
              />
              Auto-Key
            </label>
            <select
              value={selectedKey ? selectedKey.easing : defaultEasing}
              onChange={(e) => {
                const v = e.target.value as KeyframeEasing;
                setDefaultEasing(v);
                if (selectedKey) updateSelectedKeyEasing(v);
              }}
              className="rounded border border-white/10 bg-[#111319] px-2 py-1 text-[11px] text-slate-200 outline-none"
              title="Keyframe easing curve"
            >
              {EASING_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button
              disabled={!activeTrack}
              onClick={() => apiRef.current?.captureKeyframe()}
              className="flex items-center gap-1 rounded bg-amber-500/20 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-500/30 disabled:opacity-35"
              title="Record current pose as keyframe (I)"
            >
              <Diamond className="h-3 w-3" />
              Set Keyframe
            </button>
            {selectedKey && (
              <button
                onClick={deleteSelectedKeyframe}
                className="rounded border border-red-500/25 bg-red-500/10 p-1 text-red-300 hover:bg-red-500/20"
                title="Delete selected keyframe"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Timeline Tracks */}
        <div className="flex min-h-0 flex-1 overflow-y-auto">
          {/* Track Label Column */}
          <div className="w-[170px] shrink-0 border-r border-white/8 bg-[#14171e]">
            <div className="h-7 border-b border-white/8 px-3 text-[10px] leading-7 font-semibold uppercase tracking-wide text-slate-500">
              Tracks
            </div>
            {activeClip?.tracks.map((tr) => (
              <div
                key={tr.id}
                onClick={() => setActiveTrackId(tr.id)}
                className={`flex h-9 cursor-pointer items-center justify-between border-b border-white/5 px-3 text-xs ${
                  tr.id === activeTrack?.id
                    ? 'bg-sky-500/12 text-sky-200'
                    : 'text-slate-300 hover:bg-white/4'
                }`}
              >
                <span className="truncate">{tr.targetName}</span>
              </div>
            ))}
          </div>

          {/* Ruler + Diamond Keyframe Lanes */}
          <div className="relative min-w-0 flex-1 select-none">
            {/* Time Ruler */}
            <div
              ref={rulerRef}
              onPointerDown={(e) => {
                handleRulerScrub(e.clientX);
                const onMove = (ev: PointerEvent) => handleRulerScrub(ev.clientX);
                const onUp = () => {
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              }}
              className="relative h-7 cursor-ew-resize border-b border-white/8 bg-[#12141a]"
            >
              {Array.from({ length: 5 }).map((_, i) => {
                const pct = i * 25;
                const t = ((duration * i) / 4).toFixed(1);
                return (
                  <div
                    key={i}
                    className="pointer-events-none absolute top-0 flex h-full flex-col justify-end pb-0.5"
                    style={{ left: `${pct}%`, transform: i === 4 ? 'translateX(-100%)' : i === 0 ? 'none' : 'translateX(-50%)' }}
                  >
                    <span className="font-mono text-[9px] text-slate-500 tabular-nums">{t}s</span>
                  </div>
                );
              })}
            </div>

            {/* Keyframe Lanes */}
            <div className="relative">
              {activeClip?.tracks.map((tr) => (
                <div
                  key={tr.id}
                  onClick={(e) => {
                    setActiveTrackId(tr.id);
                    handleRulerScrub(e.clientX);
                  }}
                  className={`relative h-9 border-b border-white/5 ${
                    tr.id === activeTrack?.id ? 'bg-sky-500/6' : ''
                  }`}
                >
                  {tr.keyframes.map((kf) => {
                    const pct = Math.max(0, Math.min(100, (kf.time / Math.max(0.1, duration)) * 100));
                    const isSel =
                      tr.id === activeTrack?.id &&
                      selectedKeyTime !== null &&
                      Math.abs(kf.time - selectedKeyTime) < 0.05;
                    return (
                      <button
                        key={kf.time}
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveTrackId(tr.id);
                          setCurrentTime(kf.time);
                          setSelectedKeyTime(kf.time);
                        }}
                        style={{ left: `${pct}%` }}
                        className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border transition-transform hover:scale-125 ${
                          isSel
                            ? 'border-white bg-amber-400'
                            : 'border-amber-200/70 bg-amber-500/80'
                        }`}
                        title={`${kf.time.toFixed(2)}s (${kf.easing})`}
                      />
                    );
                  })}
                </div>
              ))}

              {/* Red/Amber Playhead Line */}
              <div
                className="pointer-events-none absolute bottom-0 top-[-28px] w-0.5 bg-amber-400/90"
                style={{ left: `${playheadPct}%` }}
              />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
