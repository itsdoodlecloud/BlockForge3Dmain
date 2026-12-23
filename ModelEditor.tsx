import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowDownToLine,
  Box,
  Circle,
  Copy,
  Cylinder,
  FlipHorizontal2,
  Magnet,
  Move,
  Plus,
  RotateCcw,
  RotateCw,
  Scaling,
  Send,
  Trash2,
  Triangle,
  Upload,
} from 'lucide-react';
import {
  CustomModelDef,
  MaterialTextureId,
  ModelPart,
  ModelPartShape,
  ModelReshape,
  ObjectRole,
  ShadingMode,
  TransformMode,
} from '../types/editor';
import { COLOR_SWATCHES } from '../data/presets';
import { createPart, makePartId, MODEL_TEMPLATES } from '../data/modelTemplates';
import { createPartGeometry, disposeObject3D } from '../engine/meshBuilder';
import {
  DEFAULT_RESHAPE,
  extractVertexClusters,
  VertexCluster,
} from '../engine/reshapeGeometry';
import { getMaterialTexture } from '../engine/textures';

interface ModelEditorProps {
  models: CustomModelDef[];
  activeModelId: string;
  onSelectModel: (id: string) => void;
  onUpdateModel: (model: CustomModelDef) => void;
  onCreateModel: (model: CustomModelDef) => void;
  onDeleteModel: (id: string) => void;
  onPlaceInScene: (model: CustomModelDef) => void;
  onImport3DFile: (file: File) => void;
}

const SHAPE_OPTIONS: { shape: ModelPartShape; label: string }[] = [
  { shape: 'box', label: 'Box' },
  { shape: 'sphere', label: 'Sphere' },
  { shape: 'cylinder', label: 'Cylinder' },
  { shape: 'cone', label: 'Cone' },
  { shape: 'torus', label: 'Torus' },
  { shape: 'capsule', label: 'Capsule' },
  { shape: 'wedge', label: 'Wedge' },
];

const TEXTURE_OPTIONS: { id: MaterialTextureId; label: string }[] = [
  { id: 'none', label: 'Solid' },
  { id: 'checker', label: 'Checker' },
  { id: 'wood', label: 'Wood' },
  { id: 'stone', label: 'Stone' },
  { id: 'metal', label: 'Brushed Metal' },
  { id: 'uv', label: 'UV Grid' },
];

const ROLE_OPTIONS: { role: ObjectRole; label: string }[] = [
  { role: 'solid', label: 'Solid Prop' },
  { role: 'decor', label: 'Decor' },
  { role: 'collectible', label: 'Collectible' },
  { role: 'hazard', label: 'Hazard / Enemy' },
  { role: 'bounce', label: 'Bounce Pad' },
  { role: 'goal', label: 'Goal Gate' },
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

export const ModelEditor: React.FC<ModelEditorProps> = ({
  models,
  activeModelId,
  onSelectModel,
  onUpdateModel,
  onCreateModel,
  onDeleteModel,
  onPlaceInScene,
  onImport3DFile,
}) => {
  const activeModel = models.find((m) => m.id === activeModelId) ?? models[0] ?? null;
  const [selectedPartId, setSelectedPartId] = useState<string | null>(
    activeModel?.parts[0]?.id ?? null,
  );
  const [editMode, setEditMode] = useState<'object' | 'vertex'>('object');
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [shading, setShading] = useState<ShadingMode>('rendered');
  const [showTemplates, setShowTemplates] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'props' | 'reshape'>('reshape');
  const [selectedVertexKey, setSelectedVertexKey] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const selectedPart =
    activeModel?.parts.find((p) => p.id === selectedPartId) ?? null;

  useEffect(() => {
    if (!activeModel) {
      setSelectedPartId(null);
      return;
    }
    if (!activeModel.parts.some((p) => p.id === selectedPartId)) {
      setSelectedPartId(activeModel.parts[0]?.id ?? null);
    }
  }, [activeModelId, activeModel]);

  useEffect(() => {
    setSelectedVertexKey(null);
  }, [selectedPartId, editMode]);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({
    activeModel,
    selectedPartId,
    editMode,
    selectedVertexKey,
    shading,
    onUpdateModel,
    setSelectedPartId,
    setSelectedVertexKey,
  });
  stateRef.current = {
    activeModel,
    selectedPartId,
    editMode,
    selectedVertexKey,
    shading,
    onUpdateModel,
    setSelectedPartId,
    setSelectedVertexKey,
  };

  const apiRef = useRef<{
    syncParts: () => void;
    syncSelection: () => void;
    syncShading: () => void;
    setTransformProps: (mode: TransformMode, snap: boolean) => void;
  } | null>(null);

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
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 700, container.clientHeight || 500);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#232730');
    scene.fog = new THREE.Fog('#232730', 18, 46);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      45,
      (container.clientWidth || 700) / Math.max(1, container.clientHeight || 500),
      0.08,
      120,
    );
    camera.position.set(4.2, 3.0, 4.8);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = !isSoftwareGl;
    orbit.dampingFactor = 0.08;
    orbit.target.set(0, 0.75, 0);
    orbit.minDistance = 0.9;
    orbit.maxDistance = 24;
    orbit.update();

    const transform = new TransformControls(camera, renderer.domElement);
    transform.setSize(0.85);
    scene.add(transform.getHelper());

    const hemi = new THREE.HemisphereLight('#bfd6f6', '#2b303c', 0.9);
    scene.add(hemi);
    const key = new THREE.DirectionalLight('#fff4de', 2.2);
    key.position.set(6, 9, 6);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -6;
    key.shadow.camera.right = 6;
    key.shadow.camera.top = 6;
    key.shadow.camera.bottom = -6;
    key.shadow.bias = -0.0005;
    scene.add(key);
    const rim = new THREE.DirectionalLight('#8ec5fc', 0.75);
    rim.position.set(-6, 5, -6);
    scene.add(rim);

    const floorGeo = new THREE.CircleGeometry(14, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#2a2f3a',
      roughness: 0.92,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.005;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(12, 24, 0xf59e0b, 0x454c5c);
    grid.position.y = 0.002;
    scene.add(grid);

    const axes = new THREE.AxesHelper(1.8);
    axes.position.y = 0.01;
    scene.add(axes);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);

    const vertexHandlesGroup = new THREE.Group();
    scene.add(vertexHandlesGroup);
    const handleGeo = new THREE.SphereGeometry(0.045, 10, 8);
    const handleMatDefault = new THREE.MeshBasicMaterial({ color: '#fbbf24' });
    const handleMatSelected = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const vertexClusterMap = new Map<string, { mesh: THREE.Mesh; cluster: VertexCluster; origLocal: THREE.Vector3 }>();

    const selBox = new THREE.BoxHelper(new THREE.Object3D(), 0xf59e0b);
    selBox.visible = false;
    scene.add(selBox);

    const partMeshes = new Map<string, { mesh: THREE.Mesh; sig: string }>();
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let dragStartLocalPos = new THREE.Vector3();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) frameId = window.setTimeout(poll, 6);
        else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        orbit.update();
        if (selBox.visible && transform.object && stateRef.current.editMode === 'object') {
          selBox.update();
        }
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    orbit.addEventListener('change', requestRender);
    transform.addEventListener('change', () => {
      if (selBox.visible && stateRef.current.editMode === 'object') selBox.update();
      requestRender();
    });

    const rebuildVertexHandles = () => {
      while (vertexHandlesGroup.children.length > 0) {
        vertexHandlesGroup.remove(vertexHandlesGroup.children[0]);
      }
      vertexClusterMap.clear();

      if (stateRef.current.editMode !== 'vertex') return;
      const pid = stateRef.current.selectedPartId;
      const entry = pid ? partMeshes.get(pid) : undefined;
      if (!entry) return;

      entry.mesh.updateMatrixWorld(true);
      const clusters = extractVertexClusters(entry.mesh.geometry);
      // Cap visual handles at 180 so dense spheres stay fast and legible
      const step = Math.max(1, Math.ceil(clusters.length / 180));
      for (let i = 0; i < clusters.length; i += step) {
        const cl = clusters[i];
        const isSel = cl.key === stateRef.current.selectedVertexKey;
        const hMesh = new THREE.Mesh(
          handleGeo,
          isSel ? handleMatSelected : handleMatDefault,
        );
        const worldPos = cl.position.clone().applyMatrix4(entry.mesh.matrixWorld);
        hMesh.position.copy(worldPos);
        hMesh.userData.vertexKey = cl.key;
        vertexHandlesGroup.add(hMesh);
        vertexClusterMap.set(cl.key, {
          mesh: hMesh,
          cluster: cl,
          origLocal: cl.position.clone(),
        });
      }
    };

    transform.addEventListener('dragging-changed', (e) => {
      orbit.enabled = !e.value;
      const obj = transform.object;
      if (!obj) return;

      if (e.value && stateRef.current.editMode === 'vertex') {
        const vKey = obj.userData.vertexKey as string | undefined;
        const pid = stateRef.current.selectedPartId;
        const partEntry = pid ? partMeshes.get(pid) : undefined;
        if (vKey && partEntry) {
          partEntry.mesh.updateMatrixWorld(true);
          dragStartLocalPos.copy(partEntry.mesh.worldToLocal(obj.position.clone()));
        }
        return;
      }

      if (!e.value && stateRef.current.editMode === 'vertex') {
        const vKey = obj.userData.vertexKey as string | undefined;
        const pid = stateRef.current.selectedPartId;
        const mdl = stateRef.current.activeModel;
        const partEntry = pid ? partMeshes.get(pid) : undefined;
        const clusterInfo = vKey ? vertexClusterMap.get(vKey) : undefined;
        if (vKey && pid && mdl && partEntry && clusterInfo) {
          partEntry.mesh.updateMatrixWorld(true);
          const endLocal = partEntry.mesh.worldToLocal(obj.position.clone());
          const delta = endLocal.sub(dragStartLocalPos);
          const updated: CustomModelDef = {
            ...mdl,
            parts: mdl.parts.map((p) => {
              if (p.id !== pid) return p;
              const prevReshape: ModelReshape = p.reshape
                ? { ...p.reshape }
                : { ...DEFAULT_RESHAPE };
              const offsets: Record<string, [number, number, number]> = {
                ...(prevReshape.vertexOffsets ?? {}),
              };
              for (const idx of clusterInfo.cluster.indices) {
                const cur = offsets[String(idx)] ?? [0, 0, 0];
                offsets[String(idx)] = [
                  round2(cur[0] + delta.x),
                  round2(cur[1] + delta.y),
                  round2(cur[2] + delta.z),
                ];
              }
              return { ...p, reshape: { ...prevReshape, vertexOffsets: offsets } };
            }),
          };
          stateRef.current.onUpdateModel(updated);
        }
        return;
      }

      if (!e.value && stateRef.current.editMode === 'object') {
        const pid = obj.userData.partId as string | undefined;
        const mdl = stateRef.current.activeModel;
        if (pid && mdl) {
          const updated: CustomModelDef = {
            ...mdl,
            parts: mdl.parts.map((p) =>
              p.id === pid
                ? {
                    ...p,
                    position: [round2(obj.position.x), round2(obj.position.y), round2(obj.position.z)],
                    rotation: [
                      round2(THREE.MathUtils.radToDeg(obj.rotation.x)),
                      round2(THREE.MathUtils.radToDeg(obj.rotation.y)),
                      round2(THREE.MathUtils.radToDeg(obj.rotation.z)),
                    ],
                    scale: [
                      Math.max(0.05, round2(obj.scale.x)),
                      Math.max(0.05, round2(obj.scale.y)),
                      Math.max(0.05, round2(obj.scale.z)),
                    ],
                  }
                : p,
            ),
          };
          stateRef.current.onUpdateModel(updated);
        }
      }
    });

    const applyShading = (mesh: THREE.Mesh, p: ModelPart, mode: ShadingMode) => {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mode === 'wireframe' || stateRef.current.editMode === 'vertex') {
        mat.wireframe = mode === 'wireframe';
        if (mode === 'wireframe') {
          mat.color.set('#cbd5e1');
          mat.map = null;
          mat.emissiveIntensity = 0;
        } else {
          mat.color.set(p.color);
          mat.map = getMaterialTexture(p.texture);
          mat.roughness = p.roughness;
          mat.metalness = p.metalness;
          mat.emissive.set(p.emissive);
          mat.emissiveIntensity = p.emissiveIntensity;
        }
      } else if (mode === 'solid') {
        mat.wireframe = false;
        mat.map = null;
        mat.color.set('#a8b0bc');
        mat.roughness = 0.7;
        mat.metalness = 0.08;
        mat.emissiveIntensity = 0;
      } else {
        mat.wireframe = false;
        mat.color.set(p.color);
        mat.map = getMaterialTexture(p.texture);
        mat.roughness = p.roughness;
        mat.metalness = p.metalness;
        mat.emissive.set(p.emissive);
        mat.emissiveIntensity = p.emissiveIntensity;
      }
      mat.needsUpdate = true;
    };

    const syncSelection = () => {
      if (stateRef.current.editMode === 'vertex') {
        rebuildVertexHandles();
        const vk = stateRef.current.selectedVertexKey;
        const vInfo = vk ? vertexClusterMap.get(vk) : undefined;
        selBox.visible = false;
        if (vInfo) {
          transform.setMode('translate');
          transform.attach(vInfo.mesh);
        } else {
          transform.detach();
        }
      } else {
        rebuildVertexHandles();
        const pid = stateRef.current.selectedPartId;
        const entry = pid ? partMeshes.get(pid) : undefined;
        if (entry) {
          transform.attach(entry.mesh);
          selBox.setFromObject(entry.mesh);
          selBox.visible = true;
        } else {
          transform.detach();
          selBox.visible = false;
        }
      }
      requestRender();
    };

    const getPartSig = (p: ModelPart) =>
      JSON.stringify([p.shape, p.reshape ?? null]);

    const syncParts = () => {
      const mdl = stateRef.current.activeModel;
      const parts = mdl?.parts ?? [];
      const alive = new Set(parts.map((p) => p.id));

      for (const [id, entry] of partMeshes.entries()) {
        if (!alive.has(id)) {
          if (transform.object === entry.mesh) transform.detach();
          modelGroup.remove(entry.mesh);
          disposeObject3D(entry.mesh);
          partMeshes.delete(id);
        }
      }

      for (const p of parts) {
        const sig = getPartSig(p);
        const existing = partMeshes.get(p.id);
        let mesh: THREE.Mesh;
        if (!existing || existing.sig !== sig) {
          if (existing) {
            if (transform.object === existing.mesh) transform.detach();
            modelGroup.remove(existing.mesh);
            disposeObject3D(existing.mesh);
          }
          const geo = createPartGeometry(p.shape, p.reshape);
          const mat = new THREE.MeshStandardMaterial({
            color: p.color,
            roughness: p.roughness,
            metalness: p.metalness,
            emissive: p.emissive,
            emissiveIntensity: p.emissiveIntensity,
            map: getMaterialTexture(p.texture),
          });
          mesh = new THREE.Mesh(geo, mat);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData.partId = p.id;
          modelGroup.add(mesh);
          partMeshes.set(p.id, { mesh, sig });
        } else {
          mesh = existing.mesh;
        }
        if (!transform.dragging || stateRef.current.editMode === 'vertex') {
          mesh.position.set(p.position[0], p.position[1], p.position[2]);
          mesh.rotation.set(
            THREE.MathUtils.degToRad(p.rotation[0]),
            THREE.MathUtils.degToRad(p.rotation[1]),
            THREE.MathUtils.degToRad(p.rotation[2]),
          );
          mesh.scale.set(p.scale[0], p.scale[1], p.scale[2]);
        }
        applyShading(mesh, p, stateRef.current.shading);
      }

      syncSelection();
      requestRender();
    };

    const syncShading = () => {
      const mdl = stateRef.current.activeModel;
      if (!mdl) return;
      for (const p of mdl.parts) {
        const entry = partMeshes.get(p.id);
        if (entry) applyShading(entry.mesh, p, stateRef.current.shading);
      }
      requestRender();
    };

    const setTransformProps = (mode: TransformMode, snap: boolean) => {
      transform.setMode(stateRef.current.editMode === 'vertex' ? 'translate' : mode);
      transform.setTranslationSnap(snap ? 0.1 : null);
      transform.setRotationSnap(snap ? THREE.MathUtils.degToRad(15) : null);
      transform.setScaleSnap(snap ? 0.1 : null);
      requestRender();
    };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let dx0 = 0;
    let dy0 = 0;
    const onDown = (e: PointerEvent) => {
      dx0 = e.clientX;
      dy0 = e.clientY;
    };
    const onUp = (e: PointerEvent) => {
      if (e.button !== 0 || Math.hypot(e.clientX - dx0, e.clientY - dy0) > 6) return;
      if (transform.dragging) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      if (stateRef.current.editMode === 'vertex') {
        const vHits = raycaster.intersectObjects(vertexHandlesGroup.children, false);
        if (vHits.length > 0 && vHits[0].object.userData.vertexKey) {
          stateRef.current.setSelectedVertexKey(vHits[0].object.userData.vertexKey as string);
          return;
        }
      }

      const hits = raycaster.intersectObjects(modelGroup.children, false);
      if (hits.length > 0 && hits[0].object.userData.partId) {
        stateRef.current.setSelectedPartId(hits[0].object.userData.partId as string);
      } else if (stateRef.current.editMode === 'object') {
        stateRef.current.setSelectedPartId(null);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    apiRef.current = { syncParts, syncSelection, syncShading, setTransformProps };
    syncParts();
    setTransformProps(transformMode, snapEnabled);

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w < 10 || h < 10) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      transform.dispose();
      orbit.dispose();
      partMeshes.forEach(({ mesh }) => disposeObject3D(mesh));
      handleGeo.dispose();
      handleMatDefault.dispose();
      handleMatSelected.dispose();
      envTex.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      apiRef.current = null;
    };
  }, []);

  useEffect(() => {
    apiRef.current?.syncParts();
  }, [activeModel]);

  useEffect(() => {
    apiRef.current?.syncSelection();
  }, [selectedPartId, editMode, selectedVertexKey]);

  useEffect(() => {
    apiRef.current?.syncShading();
  }, [shading]);

  useEffect(() => {
    apiRef.current?.setTransformProps(transformMode, snapEnabled);
  }, [transformMode, snapEnabled, editMode]);

  const updatePart = (id: string, patch: Partial<ModelPart>) => {
    if (!activeModel) return;
    onUpdateModel({
      ...activeModel,
      parts: activeModel.parts.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });
  };

  const updateReshape = (patch: Partial<ModelReshape>) => {
    if (!selectedPart) return;
    const base: ModelReshape = selectedPart.reshape
      ? { ...DEFAULT_RESHAPE, ...selectedPart.reshape }
      : { ...DEFAULT_RESHAPE };
    updatePart(selectedPart.id, { reshape: { ...base, ...patch } });
  };

  const resetReshape = () => {
    if (!selectedPart) return;
    updatePart(selectedPart.id, { reshape: { ...DEFAULT_RESHAPE } });
    setSelectedVertexKey(null);
  };

  const addPart = (shape: ModelPartShape) => {
    if (!activeModel) {
      const mdl: CustomModelDef = {
        id: `mdl_${Math.random().toString(36).slice(2, 7)}`,
        name: 'Custom Model',
        defaultRole: 'solid',
        parts: [createPart(shape, `${shape[0].toUpperCase()}${shape.slice(1)} 1`)],
      };
      onCreateModel(mdl);
      return;
    }
    const part = createPart(
      shape,
      `${shape[0].toUpperCase()}${shape.slice(1)} ${activeModel.parts.length + 1}`,
      {
        position: [0, 0.5 + activeModel.parts.length * 0.1, 0],
        color: COLOR_SWATCHES[activeModel.parts.length % COLOR_SWATCHES.length],
        reshape: { ...DEFAULT_RESHAPE },
      },
    );
    onUpdateModel({ ...activeModel, parts: [...activeModel.parts, part] });
    setSelectedPartId(part.id);
  };

  const duplicatePart = (part: ModelPart) => {
    if (!activeModel) return;
    const copy: ModelPart = {
      ...structuredClone(part),
      id: makePartId(),
      name: `${part.name} Copy`,
      position: [round2(part.position[0] + 0.4), part.position[1], part.position[2]],
    };
    onUpdateModel({ ...activeModel, parts: [...activeModel.parts, copy] });
    setSelectedPartId(copy.id);
  };

  const mirrorPartX = (part: ModelPart) => {
    if (!activeModel) return;
    const copy: ModelPart = {
      ...structuredClone(part),
      id: makePartId(),
      name: `${part.name} Mirror`,
      position: [round2(-part.position[0]), part.position[1], part.position[2]],
      rotation: [part.rotation[0], round2(-part.rotation[1]), round2(-part.rotation[2])],
    };
    onUpdateModel({ ...activeModel, parts: [...activeModel.parts, copy] });
    setSelectedPartId(copy.id);
  };

  const shapeIcon = (shape: ModelPartShape) => {
    if (shape === 'sphere' || shape === 'torus') return <Circle className="h-3.5 w-3.5" />;
    if (shape === 'cylinder' || shape === 'capsule') return <Cylinder className="h-3.5 w-3.5" />;
    if (shape === 'cone' || shape === 'wedge') return <Triangle className="h-3.5 w-3.5" />;
    return <Box className="h-3.5 w-3.5" />;
  };

  const currentReshape: ModelReshape = selectedPart?.reshape
    ? { ...DEFAULT_RESHAPE, ...selectedPart.reshape }
    : DEFAULT_RESHAPE;

  const vertexOffsetCount = Object.keys(currentReshape.vertexOffsets ?? {}).length;

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#14161b]">
      {/* Left Rail */}
      <aside className="flex w-[240px] shrink-0 flex-col border-r border-white/8 bg-[#191c23]">
        <div className="border-b border-white/8 p-3">
          <div className="mb-2 flex items-center justify-between gap-1">
            <span className="text-xs font-semibold text-slate-300">Models</span>
            <div className="flex items-center gap-1">
              <button
                onClick={() => importInputRef.current?.click()}
                className="flex items-center gap-1 rounded bg-[#252935] px-2 py-1 text-[11px] text-slate-200 hover:bg-[#2f3444]"
                title="Import .GLB, .GLTF, .OBJ, or .STL directly to Scene"
              >
                <Upload className="h-3 w-3" />
                Import
              </button>
              <button
                onClick={() => setShowTemplates((v) => !v)}
                className="flex items-center gap-1 rounded bg-amber-500/20 px-2 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/30"
              >
                <Plus className="h-3 w-3" />
                New
              </button>
            </div>
            <input
              ref={importInputRef}
              type="file"
              accept=".glb,.gltf,.obj,.stl,.fbx"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImport3DFile(file);
                e.target.value = '';
              }}
            />
          </div>

          {showTemplates && (
            <div className="mb-2 grid grid-cols-2 gap-1 rounded-md border border-white/10 bg-[#14161b] p-1.5">
              {MODEL_TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    onCreateModel(t.create());
                    setShowTemplates(false);
                  }}
                  className="rounded px-2 py-1.5 text-left text-[11px] text-slate-200 hover:bg-[#262b38] truncate"
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          {models.length === 0 ? (
            <div className="rounded border border-dashed border-white/12 px-2 py-3 text-center text-[11px] text-slate-500">
              No models yet. Click <span className="text-slate-300">New</span> or add a part below.
            </div>
          ) : (
            <div className="max-h-28 space-y-1 overflow-y-auto pr-0.5">
              {models.map((m) => (
                <div
                  key={m.id}
                  onClick={() => onSelectModel(m.id)}
                  className={`group flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs ${
                    m.id === activeModel?.id
                      ? 'bg-amber-500/15 text-amber-300'
                      : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <span className="truncate">{m.name}</span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteModel(m.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 hover:text-red-400"
                    title="Delete model"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Add Part */}
        <div className="border-b border-white/8 p-3">
          <div className="mb-2 text-xs font-semibold text-slate-300">Add Part</div>
          <div className="grid grid-cols-2 gap-1.5">
            {SHAPE_OPTIONS.map((opt) => (
              <button
                key={opt.shape}
                onClick={() => addPart(opt.shape)}
                className="flex items-center gap-1.5 rounded border border-white/8 bg-[#222631] px-2 py-1.5 text-[11px] text-slate-200 hover:border-amber-500/50 hover:bg-[#292e3c]"
              >
                <span className="text-slate-400">{shapeIcon(opt.shape)}</span>
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Parts List */}
        <div className="flex min-h-0 flex-1 flex-col p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">Parts</span>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {activeModel?.parts.length ?? 0}
            </span>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto pr-0.5">
            {activeModel?.parts.map((part) => (
              <div
                key={part.id}
                onClick={() => setSelectedPartId(part.id)}
                className={`group flex cursor-pointer items-center justify-between rounded px-2 py-1.5 text-xs ${
                  part.id === selectedPartId
                    ? 'bg-amber-500/18 text-amber-200'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/20"
                    style={{ backgroundColor: part.color }}
                  />
                  <span className="truncate">{part.name}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1 opacity-0 group-hover:opacity-100">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      mirrorPartX(part);
                    }}
                    className="p-0.5 text-slate-400 hover:text-amber-300"
                    title="Mirror across X"
                  >
                    <FlipHorizontal2 className="h-3 w-3" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      duplicatePart(part);
                    }}
                    className="p-0.5 text-slate-400 hover:text-white"
                    title="Duplicate part"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  {activeModel.parts.length > 1 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateModel({
                          ...activeModel,
                          parts: activeModel.parts.filter((p) => p.id !== part.id),
                        });
                      }}
                      className="p-0.5 text-slate-400 hover:text-red-400"
                      title="Delete part"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* Center 3D Viewport */}
      <div className="relative flex-1 overflow-hidden bg-[#232730]">
        <div ref={mountRef} className="h-full w-full" />

        {/* Empty state CTA overlay */}
        {!activeModel && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="pointer-events-auto rounded-lg border border-white/12 bg-[#161922]/92 px-6 py-5 text-center shadow-xl">
              <div className="text-sm font-semibold text-white">Empty Model Studio</div>
              <p className="mt-1 text-xs text-slate-400">
                Create a blank model from scratch to reshape it, or import a 3D file.
              </p>
              <div className="mt-4 flex items-center justify-center gap-2">
                <button
                  onClick={() => addPart('box')}
                  className="rounded bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#14161b] hover:bg-amber-400"
                >
                  Create Blank Model
                </button>
                <button
                  onClick={() => importInputRef.current?.click()}
                  className="rounded border border-sky-500/35 bg-sky-500/12 px-3 py-1.5 text-xs text-sky-200 hover:bg-sky-500/20"
                >
                  Import 3D File
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Top-Left Toolbar: Object / Vertex Edit Mode + Gizmo Tools */}
        <div className="absolute left-3 top-3 flex items-center gap-1 rounded-md border border-white/10 bg-[#181b22]/92 p-1">
          <div className="flex items-center gap-0.5 rounded bg-[#111319] p-0.5">
            <button
              onClick={() => setEditMode('object')}
              className={`rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                editMode === 'object' ? 'bg-amber-500 text-[#14161b]' : 'text-slate-400 hover:text-white'
              }`}
            >
              Object
            </button>
            <button
              onClick={() => setEditMode('vertex')}
              className={`rounded px-2 py-1 text-[11px] font-medium whitespace-nowrap ${
                editMode === 'vertex' ? 'bg-sky-500 text-[#071824]' : 'text-slate-400 hover:text-white'
              }`}
              title="Drag individual vertices to reshape the selected part"
            >
              Vertices
            </button>
          </div>
          <div className="mx-0.5 h-4 w-px bg-white/10" />
          {[
            { id: 'translate' as TransformMode, label: 'Move', icon: Move },
            { id: 'rotate' as TransformMode, label: 'Rotate', icon: RotateCw },
            { id: 'scale' as TransformMode, label: 'Scale', icon: Scaling },
          ].map((tool) => {
            const Icon = tool.icon;
            const active = transformMode === tool.id && editMode === 'object';
            return (
              <button
                key={tool.id}
                disabled={editMode === 'vertex'}
                onClick={() => setTransformMode(tool.id)}
                className={`rounded p-1.5 transition-colors ${
                  active
                    ? 'bg-white/15 text-amber-300'
                    : editMode === 'vertex'
                      ? 'text-slate-600'
                      : 'text-slate-300 hover:bg-white/8'
                }`}
                title={tool.label}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}
          <button
            onClick={() => setSnapEnabled((s) => !s)}
            className={`rounded p-1.5 ${
              snapEnabled ? 'bg-white/15 text-amber-300' : 'text-slate-400 hover:bg-white/8'
            }`}
            title="Toggle snap"
          >
            <Magnet className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Top-Right Shading + Place in Scene */}
        <div className="absolute right-3 top-3 flex items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-md border border-white/10 bg-[#181b22]/92 p-1">
            {(['rendered', 'solid', 'wireframe'] as ShadingMode[]).map((m) => (
              <button
                key={m}
                onClick={() => setShading(m)}
                className={`rounded px-2 py-1 text-[11px] font-medium capitalize whitespace-nowrap ${
                  shading === m ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          {activeModel && (
            <button
              onClick={() => onPlaceInScene(activeModel)}
              className="flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#14161b] hover:bg-amber-400 whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" />
              Place in Scene
            </button>
          )}
        </div>

        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md border border-white/8 bg-[#14161b]/88 px-3 py-1 text-[11px] text-slate-400 whitespace-nowrap">
          {editMode === 'vertex'
            ? 'Vertices Mode: click any yellow dot and drag the arrows to sculpt the mesh'
            : 'Object Mode: drag to orbit · Switch to Vertices or use Reshape modifiers on the right'}
        </div>
      </div>

      {/* Right Rail: Properties + Reshape Modifiers */}
      <aside className="flex w-[268px] shrink-0 flex-col overflow-y-auto border-l border-white/8 bg-[#191c23]">
        {activeModel && (
          <div className="border-b border-white/8 p-3">
            <div className="mb-2 flex items-center gap-2">
              <input
                type="text"
                value={activeModel.name}
                onChange={(e) => onUpdateModel({ ...activeModel, name: e.target.value })}
                className="min-w-0 flex-1 rounded border border-white/10 bg-[#14161b] px-2 py-1 text-xs font-medium text-slate-100 outline-none focus:border-amber-500"
              />
              <select
                value={activeModel.defaultRole}
                onChange={(e) =>
                  onUpdateModel({ ...activeModel, defaultRole: e.target.value as ObjectRole })
                }
                className="rounded border border-white/10 bg-[#14161b] px-1.5 py-1 text-[11px] text-slate-200 outline-none"
              >
                {ROLE_OPTIONS.map((r) => (
                  <option key={r.role} value={r.role}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-1 rounded bg-[#14161b] p-0.5">
              <button
                onClick={() => setInspectorTab('reshape')}
                className={`flex-1 rounded py-1 text-[11px] font-medium ${
                  inspectorTab === 'reshape' ? 'bg-[#2a2f3d] text-amber-300' : 'text-slate-400'
                }`}
              >
                Reshape
              </button>
              <button
                onClick={() => setInspectorTab('props')}
                className={`flex-1 rounded py-1 text-[11px] font-medium ${
                  inspectorTab === 'props' ? 'bg-[#2a2f3d] text-amber-300' : 'text-slate-400'
                }`}
              >
                Transform & Mat
              </button>
            </div>
          </div>
        )}

        <div className="flex-1 p-3">
          {!selectedPart ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Select a part to reshape its geometry or edit its material.
            </div>
          ) : inspectorTab === 'reshape' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">Mesh Reshaping</span>
                <button
                  onClick={resetReshape}
                  className="flex items-center gap-1 rounded bg-[#252935] px-2 py-0.5 text-[11px] text-slate-300 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              </div>

              <label className="block">
                <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                  <span>Subdivisions (Segments)</span>
                  <span className="font-mono tabular-nums">{currentReshape.segments}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={12}
                  step={1}
                  value={currentReshape.segments}
                  onChange={(e) => updateReshape({ segments: Number(e.target.value) })}
                  className="studio-slider w-full"
                />
              </label>

              {[
                { key: 'taperX' as const, label: 'Taper X', min: -0.9, max: 0.95, step: 0.05 },
                { key: 'taperZ' as const, label: 'Taper Z', min: -0.9, max: 0.95, step: 0.05 },
                { key: 'inflate' as const, label: 'Inflate / Pinch', min: -0.6, max: 1.2, step: 0.05 },
                { key: 'twist' as const, label: 'Twist (°)', min: -270, max: 270, step: 5 },
                { key: 'bend' as const, label: 'Bend (°)', min: -120, max: 120, step: 3 },
                { key: 'shearX' as const, label: 'Shear X', min: -1.4, max: 1.4, step: 0.05 },
                { key: 'shearZ' as const, label: 'Shear Z', min: -1.4, max: 1.4, step: 0.05 },
              ].map((ctrl) => (
                <label key={ctrl.key} className="block">
                  <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                    <span>{ctrl.label}</span>
                    <span className="font-mono tabular-nums">
                      {currentReshape[ctrl.key].toFixed(ctrl.step >= 1 ? 0 : 2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={ctrl.min}
                    max={ctrl.max}
                    step={ctrl.step}
                    value={currentReshape[ctrl.key]}
                    onChange={(e) => updateReshape({ [ctrl.key]: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </label>
              ))}

              <div className="border-t border-white/8 pt-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300">Vertex Sculpting</span>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                    {vertexOffsetCount} edited
                  </span>
                </div>
                <button
                  onClick={() => setEditMode((m) => (m === 'vertex' ? 'object' : 'vertex'))}
                  className={`w-full rounded py-1.5 text-xs font-medium ${
                    editMode === 'vertex'
                      ? 'bg-sky-500 text-[#071824]'
                      : 'border border-sky-500/35 bg-sky-500/12 text-sky-300 hover:bg-sky-500/20'
                  }`}
                >
                  {editMode === 'vertex' ? 'Exit Vertex Edit Mode' : 'Edit Individual Vertices'}
                </button>
                {vertexOffsetCount > 0 && (
                  <button
                    onClick={() => updateReshape({ vertexOffsets: {} })}
                    className="mt-1.5 w-full rounded border border-white/10 bg-[#222631] py-1 text-[11px] text-slate-300 hover:text-white"
                  >
                    Clear Vertex Offsets
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">Part</span>
                  <button
                    onClick={() =>
                      updatePart(selectedPart.id, {
                        position: [
                          selectedPart.position[0],
                          round2(Math.abs(selectedPart.scale[1]) * 0.5),
                          selectedPart.position[2],
                        ],
                      })
                    }
                    className="flex items-center gap-1 rounded bg-[#252935] px-2 py-0.5 text-[11px] text-slate-200 hover:bg-[#313647]"
                  >
                    <ArrowDownToLine className="h-3 w-3" />
                    Ground
                  </button>
                </div>
                <input
                  type="text"
                  value={selectedPart.name}
                  onChange={(e) => updatePart(selectedPart.id, { name: e.target.value })}
                  className="w-full rounded border border-white/10 bg-[#14161b] px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-amber-500"
                />
                <select
                  value={selectedPart.shape}
                  onChange={(e) =>
                    updatePart(selectedPart.id, { shape: e.target.value as ModelPartShape })
                  }
                  className="w-full rounded border border-white/10 bg-[#14161b] px-2 py-1.5 text-xs text-slate-100 outline-none"
                >
                  {SHAPE_OPTIONS.map((s) => (
                    <option key={s.shape} value={s.shape}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 border-t border-white/8 pt-3">
                {(
                  [
                    { key: 'position', label: 'Position', step: 0.1 },
                    { key: 'rotation', label: 'Rotation (°)', step: 5 },
                    { key: 'scale', label: 'Scale', step: 0.1 },
                  ] as const
                ).map((field) => (
                  <div key={field.key}>
                    <span className="mb-1 block text-[11px] text-slate-400">{field.label}</span>
                    <div className="grid grid-cols-3 gap-1">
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
                            value={selectedPart[field.key][idx]}
                            onChange={(e) => {
                              const num = Number(e.target.value);
                              if (Number.isNaN(num)) return;
                              const next: [number, number, number] = [...selectedPart[field.key]];
                              next[idx] = field.key === 'scale' ? Math.max(0.05, num) : num;
                              updatePart(selectedPart.id, { [field.key]: next });
                            }}
                            className="w-full bg-transparent font-mono text-[11px] text-slate-100 outline-none tabular-nums"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2.5 border-t border-white/8 pt-3">
                <div className="text-xs font-semibold text-slate-300">Material & Texture</div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={selectedPart.color}
                    onChange={(e) => updatePart(selectedPart.id, { color: e.target.value })}
                    className="h-7 w-9 cursor-pointer rounded border border-white/10 bg-transparent"
                  />
                  <select
                    value={selectedPart.texture ?? 'none'}
                    onChange={(e) =>
                      updatePart(selectedPart.id, { texture: e.target.value as MaterialTextureId })
                    }
                    className="flex-1 rounded border border-white/10 bg-[#14161b] px-2 py-1 text-xs text-slate-100 outline-none"
                  >
                    {TEXTURE_OPTIONS.map((t) => (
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
                      onClick={() => updatePart(selectedPart.id, { color: c })}
                      className="h-5 w-5 rounded border border-white/15 hover:scale-110"
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
                <label className="block">
                  <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                    <span>Roughness</span>
                    <span className="font-mono tabular-nums">{selectedPart.roughness.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={selectedPart.roughness}
                    onChange={(e) => updatePart(selectedPart.id, { roughness: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </label>
                <label className="block">
                  <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                    <span>Metalness</span>
                    <span className="font-mono tabular-nums">{selectedPart.metalness.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={selectedPart.metalness}
                    onChange={(e) => updatePart(selectedPart.id, { metalness: Number(e.target.value) })}
                    className="studio-slider w-full"
                  />
                </label>
                <label className="block">
                  <div className="mb-1 flex justify-between text-[11px] text-slate-400">
                    <span>Glow</span>
                    <span className="font-mono tabular-nums">{selectedPart.emissiveIntensity.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.1}
                    value={selectedPart.emissiveIntensity}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updatePart(selectedPart.id, {
                        emissiveIntensity: val,
                        emissive:
                          val > 0 && selectedPart.emissive === '#000000'
                            ? selectedPart.color
                            : selectedPart.emissive,
                      });
                    }}
                    className="studio-slider w-full"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
