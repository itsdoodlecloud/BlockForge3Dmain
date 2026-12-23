import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AnimationClip,
  CameraViewPreset,
  CompareOp,
  CustomModelDef,
  GameEvent,
  GameVariable,
  ImportedAsset,
  PlayHudState,
  SceneObjectData,
  ShadingMode,
  TransformMode,
  TransformSpace,
  WorldSettings,
} from '../types/editor';
import { sampleTrackAtTime } from '../engine/animation';
import { loadImportedAssetGroup } from '../engine/modelImporter';
import {
  applyObjectTransform,
  applyShadingModeToObject,
  buildPerimeterGroup,
  buildSceneObjectGroup,
  disposeObject3D,
} from '../engine/meshBuilder';
import {
  createGroundTexture,
  createSkyGradientTexture,
} from '../engine/textures';
import { playGameSound } from '../engine/audio';

interface SceneViewportProps {
  objects: SceneObjectData[];
  customModels: CustomModelDef[];
  importedAssets?: ImportedAsset[];
  world: WorldSettings;
  variables: GameVariable[];
  events: GameEvent[];
  animations?: AnimationClip[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onTransformChange: (
    id: string,
    pos: [number, number, number],
    rot: [number, number, number],
    scale: [number, number, number],
  ) => void;
  transformMode: TransformMode;
  transformSpace: TransformSpace;
  snapEnabled: boolean;
  shadingMode: ShadingMode;
  cameraPreset: { id: CameraViewPreset; nonce: number } | null;
  focusNonce: number;
  isPlaying: boolean;
  restartNonce: number;
  onPlayHudUpdate: (hud: PlayHudState) => void;
  onRestartRequested: () => void;
  onLoadSceneRequest?: (sceneId: string) => void;
}

interface ParticleItem {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface RuntimeObj {
  data: SceneObjectData;
  mesh: THREE.Object3D;
  origin: THREE.Vector3;
  destroyed: boolean;
  velY: number;
  grounded: boolean;
  halfSize: THREE.Vector3;
}

const _vec3 = new THREE.Vector3();
const _box = new THREE.Box3();
const _size = new THREE.Vector3();
const _center = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _moveDir = new THREE.Vector3();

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

function compareValues(a: number, op: CompareOp, b: number): boolean {
  switch (op) {
    case '==':
      return Math.abs(a - b) < 0.001;
    case '!=':
      return Math.abs(a - b) >= 0.001;
    case '>':
      return a > b;
    case '>=':
      return a >= b;
    case '<':
      return a < b;
    case '<=':
      return a <= b;
  }
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function resolveTargets(
  selector: string | undefined,
  items: RuntimeObj[],
  collidedObj?: RuntimeObj,
): RuntimeObj[] {
  if (!selector) return [];
  if (selector === 'collided') {
    return collidedObj && !collidedObj.destroyed ? [collidedObj] : [];
  }
  if (selector.startsWith('role:')) {
    const role = selector.slice(5);
    return items.filter((it) => !it.destroyed && it.data.role === role);
  }
  const exact = items.find((it) => !it.destroyed && it.data.id === selector);
  return exact ? [exact] : [];
}

function meshesOverlap(a: RuntimeObj, b: RuntimeObj): boolean {
  if (a.destroyed || b.destroyed || a.data.id === b.data.id) return false;
  const ap = a.mesh.position;
  const bp = b.mesh.position;
  const ah = a.halfSize;
  const bh = b.halfSize;
  const aMinY = ap.y;
  const aMaxY = ap.y + ah.y * 2;
  const bMinY = bp.y;
  const bMaxY = bp.y + bh.y * 2;
  return (
    Math.abs(ap.x - bp.x) < ah.x + bh.x &&
    Math.abs(ap.z - bp.z) < ah.z + bh.z &&
    aMinY < bMaxY &&
    aMaxY > bMinY
  );
}

export const SceneViewport: React.FC<SceneViewportProps> = ({
  objects,
  customModels,
  importedAssets = [],
  world,
  variables,
  events,
  animations = [],
  selectedId,
  onSelect,
  onTransformChange,
  transformMode,
  transformSpace,
  snapEnabled,
  shadingMode,
  cameraPreset,
  focusNonce,
  isPlaying,
  restartNonce,
  onPlayHudUpdate,
  onRestartRequested,
  onLoadSceneRequest,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Refs for latest React props inside stable Three.js lifecycle
  const propsRef = useRef({
    objects,
    customModels,
    importedAssets,
    world,
    variables,
    events,
    animations,
    selectedId,
    onSelect,
    onTransformChange,
    shadingMode,
    isPlaying,
    onPlayHudUpdate,
    onRestartRequested,
    onLoadSceneRequest,
  });
  propsRef.current = {
    objects,
    customModels,
    importedAssets,
    world,
    variables,
    events,
    animations,
    selectedId,
    onSelect,
    onTransformChange,
    shadingMode,
    isPlaying,
    onPlayHudUpdate,
    onRestartRequested,
    onLoadSceneRequest,
  };

  // Three.js imperative handles exposed to sync effects
  const apiRef = useRef<{
    syncObjects: () => void;
    syncWorld: () => void;
    syncSelection: () => void;
    syncShading: () => void;
    setTransformProps: (mode: TransformMode, space: TransformSpace, snap: boolean) => void;
    setCameraPreset: (preset: CameraViewPreset) => void;
    focusSelected: () => void;
    enterPlayMode: () => void;
    exitPlayMode: () => void;
    requestRender: () => void;
  } | null>(null);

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
    renderer.toneMappingExposure = propsRef.current.world.exposure;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 500);
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();

    // Procedural Studio Environment (IBL)
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      48,
      (container.clientWidth || 800) / Math.max(1, container.clientHeight || 500),
      0.1,
      280,
    );
    camera.position.set(13, 10, 17);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = !isSoftwareGl;
    orbit.dampingFactor = 0.07;
    orbit.maxPolarAngle = Math.PI * 0.49;
    orbit.minDistance = 2.5;
    orbit.maxDistance = 68;
    orbit.target.set(0, 1.4, -1.5);
    orbit.update();

    const transform = new TransformControls(camera, renderer.domElement);
    transform.setSize(0.85);
    scene.add(transform.getHelper());

    // Sky dome mesh (gradient)
    const skyGeo = new THREE.SphereGeometry(140, 24, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    // Lighting rig
    const hemiLight = new THREE.HemisphereLight('#9fd0ff', '#4c5e3a', 0.95);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#fff0cc', 2.3);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 90;
    const d = 24;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.03;
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight('#9cc5ff', 0.55);
    rimLight.position.set(-16, 12, -18);
    scene.add(rimLight);

    // Ground plane
    const groundGeo = new THREE.PlaneGeometry(180, 180);
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.92,
      metalness: 0.0,
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.y = -0.02;
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    const gridHelper = new THREE.GridHelper(60, 60, 0xf59e0b, 0x4b5563);
    gridHelper.position.y = 0.01;
    const gridMats = Array.isArray(gridHelper.material)
      ? gridHelper.material
      : [gridHelper.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.28;
      m.depthWrite = false;
    });
    scene.add(gridHelper);

    const perimeterGroup = buildPerimeterGroup();
    scene.add(perimeterGroup);

    // Object container & selection box helper
    const objectsGroup = new THREE.Group();
    scene.add(objectsGroup);

    const selectionBox = new THREE.BoxHelper(new THREE.Object3D(), 0xf59e0b);
    selectionBox.visible = false;
    scene.add(selectionBox);

    // Particle pool container
    const particleGroup = new THREE.Group();
    scene.add(particleGroup);
    const particles: ParticleItem[] = [];
    const particleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);

    const spawnParticles = (pos: THREE.Vector3, colorHex: string) => {
      const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex) });
      for (let i = 0; i < 12; i++) {
        const mesh = new THREE.Mesh(particleGeo, mat);
        mesh.position.set(pos.x, pos.y + 0.5, pos.z);
        const angle = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
        const speed = 2.2 + Math.random() * 3.8;
        const vel = new THREE.Vector3(
          Math.cos(angle) * speed,
          3.2 + Math.random() * 3.8,
          Math.sin(angle) * speed,
        );
        particleGroup.add(mesh);
        particles.push({ mesh, vel, life: 0.65, maxLife: 0.65 });
      }
    };

    const clearParticles = () => {
      while (particles.length > 0) {
        const p = particles.pop()!;
        particleGroup.remove(p.mesh);
      }
    };

    // Map of built editor meshes + signature for fast incremental updates
    const meshMap = new Map<
      string,
      { group: THREE.Group; signature: string }
    >();
    let cachedCustomModelsSig = JSON.stringify(propsRef.current.customModels);
    let currentGroundStyle = '';
    let currentSkyKey = '';
    let groundTex: THREE.CanvasTexture | null = null;
    let skyTex: THREE.CanvasTexture | null = null;

    // On-demand render & paced software WebGL loop
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    // Smooth camera preset transition target
    let camAnim: {
      pos: THREE.Vector3;
      target: THREE.Vector3;
    } | null = null;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    };

    const requestRender = () => {
      if (disposed || propsRef.current.isPlaying) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        if (camAnim) {
          const k = 0.16;
          camera.position.lerp(camAnim.pos, k);
          orbit.target.lerp(camAnim.target, k);
          if (
            camera.position.distanceTo(camAnim.pos) < 0.08 &&
            orbit.target.distanceTo(camAnim.target) < 0.08
          ) {
            camera.position.copy(camAnim.pos);
            orbit.target.copy(camAnim.target);
            camAnim = null;
          } else {
            renderDirty = true;
          }
        }
        orbit.update();
        if (selectionBox.visible && transform.object) {
          selectionBox.update();
        }
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty && !propsRef.current.isPlaying) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    orbit.addEventListener('start', () => {
      camAnim = null;
    });
    orbit.addEventListener('change', () => {
      if (!propsRef.current.isPlaying) requestRender();
    });

    transform.addEventListener('dragging-changed', (event) => {
      orbit.enabled = !event.value;
      if (!event.value && transform.object) {
        const id = transform.object.userData.objectId as string | undefined;
        if (id) {
          const o = transform.object;
          propsRef.current.onTransformChange(
            id,
            [round2(o.position.x), round2(o.position.y), round2(o.position.z)],
            [
              round2(THREE.MathUtils.radToDeg(o.rotation.x)),
              round2(THREE.MathUtils.radToDeg(o.rotation.y)),
              round2(THREE.MathUtils.radToDeg(o.rotation.z)),
            ],
            [round2(o.scale.x), round2(o.scale.y), round2(o.scale.z)],
          );
        }
      }
    });

    transform.addEventListener('change', () => {
      if (selectionBox.visible) selectionBox.update();
      requestRender();
    });

    const syncSelection = () => {
      if (propsRef.current.isPlaying) {
        transform.detach();
        selectionBox.visible = false;
        return;
      }
      const sid = propsRef.current.selectedId;
      const entry = sid ? meshMap.get(sid) : undefined;
      if (entry) {
        transform.attach(entry.group);
        selectionBox.setFromObject(entry.group);
        selectionBox.visible = true;
      } else {
        transform.detach();
        selectionBox.visible = false;
      }
      requestRender();
    };

    const syncShading = () => {
      const mode = propsRef.current.shadingMode;
      meshMap.forEach(({ group }) => {
        applyShadingModeToObject(group, mode);
      });
      requestRender();
    };

    const getObjectBuildSig = (o: SceneObjectData) =>
      JSON.stringify([
        o.type,
        o.color,
        o.roughness,
        o.metalness,
        o.emissive,
        o.emissiveIntensity,
        o.texture ?? 'none',
        o.lightIntensity,
        o.lightDistance,
        o.customModelId,
        o.importedAssetId,
      ]);

    const hydrateImportedMesh = (group: THREE.Group, o: SceneObjectData) => {
      if (o.type !== 'imported' || !o.importedAssetId) return;
      const asset = propsRef.current.importedAssets.find((a) => a.id === o.importedAssetId);
      if (!asset) return;
      loadImportedAssetGroup(asset, o.color)
        .then((loaded) => {
          if (disposed || !group.parent) return;
          // Remove wireframe placeholder
          for (let i = group.children.length - 1; i >= 0; i--) {
            if (group.children[i].userData.isPlaceholder) {
              group.remove(group.children[i]);
            }
          }
          group.add(loaded);
          applyShadingModeToObject(group, propsRef.current.isPlaying ? 'rendered' : propsRef.current.shadingMode);
          if (selectionBox.visible && transform.object === group) selectionBox.update();
          requestRender();
        })
        .catch(() => {
          // keep wireframe fallback if parse fails
        });
    };

    const syncObjects = () => {
      if (propsRef.current.isPlaying) return;
      const list = propsRef.current.objects;
      const nextCustomSig = JSON.stringify(propsRef.current.customModels);
      const customChanged = nextCustomSig !== cachedCustomModelsSig;
      cachedCustomModelsSig = nextCustomSig;

      const aliveIds = new Set(list.map((o) => o.id));
      for (const [id, entry] of meshMap.entries()) {
        if (!aliveIds.has(id)) {
          if (transform.object === entry.group) transform.detach();
          objectsGroup.remove(entry.group);
          disposeObject3D(entry.group);
          meshMap.delete(id);
        }
      }

      for (const o of list) {
        const sig = getObjectBuildSig(o);
        const existing = meshMap.get(o.id);
        const needsRebuild =
          !existing || existing.signature !== sig || (customChanged && o.type === 'custom');
        if (needsRebuild) {
          if (existing) {
            if (transform.object === existing.group) transform.detach();
            objectsGroup.remove(existing.group);
            disposeObject3D(existing.group);
          }
          const group = buildSceneObjectGroup(o, propsRef.current.customModels);
          applyShadingModeToObject(group, propsRef.current.shadingMode);
          objectsGroup.add(group);
          meshMap.set(o.id, { group, signature: sig });
          hydrateImportedMesh(group, o);
        } else if (existing && !transform.dragging) {
          applyObjectTransform(existing.group, o);
        }
      }

      syncSelection();
      requestRender();
    };

    const syncWorld = () => {
      const w = propsRef.current.world;
      renderer.toneMappingExposure = w.exposure;
      const nextFov = w.cameraFov ?? 48;
      if (camera.fov !== nextFov) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }
      if (!isSoftwareGl) {
        const wantShadows = w.shadowsEnabled !== false;
        if (sunLight.castShadow !== wantShadows) {
          sunLight.castShadow = wantShadows;
          renderer.shadowMap.enabled = wantShadows;
        }
      }

      const skyKey = `${w.skyColor}_${w.horizonColor}`;
      if (skyKey !== currentSkyKey) {
        currentSkyKey = skyKey;
        if (skyTex) skyTex.dispose();
        skyTex = createSkyGradientTexture(w.skyColor, w.horizonColor);
        skyMat.map = skyTex;
        skyMat.needsUpdate = true;
      }

      scene.background = new THREE.Color(w.horizonColor);
      const fm = w.fogMode ?? (w.fogDensity > 0.0005 ? 'exp' : 'none');
      if (fm === 'none') {
        scene.fog = null;
      } else if (fm === 'linear') {
        scene.fog = new THREE.Fog(w.horizonColor, w.fogNear ?? 18, w.fogFar ?? 85);
      } else {
        scene.fog = w.fogDensity > 0.0005 ? new THREE.FogExp2(w.horizonColor, w.fogDensity) : null;
      }

      if (w.groundStyle !== currentGroundStyle) {
        currentGroundStyle = w.groundStyle;
        if (groundTex) groundTex.dispose();
        groundTex = createGroundTexture(w.groundStyle, renderer);
        groundMat.map = groundTex;
        groundMat.needsUpdate = true;
      }

      hemiLight.color.set(w.ambientColor);
      hemiLight.groundColor.set(w.groundColor);
      hemiLight.intensity = w.ambientIntensity;

      sunLight.color.set(w.sunColor);
      sunLight.intensity = w.sunIntensity;
      const elev = THREE.MathUtils.degToRad(w.sunElevation);
      const azim = THREE.MathUtils.degToRad(w.sunAzimuth);
      const dist = 34;
      sunLight.position.set(
        Math.cos(elev) * Math.sin(azim) * dist,
        Math.sin(elev) * dist,
        Math.cos(elev) * Math.cos(azim) * dist,
      );

      gridHelper.visible = w.showGrid && !propsRef.current.isPlaying;
      perimeterGroup.visible = w.showPerimeter;

      requestRender();
    };

    // Raycast click selection in Edit mode (ignores drags)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let downTime = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      downTime = performance.now();
    };

    const clickedIdsQueue = new Set<string>();

    const onPointerUp = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const dx = e.clientX - downX;
      const dy = e.clientY - downY;
      if (Math.hypot(dx, dy) > 6 || performance.now() - downTime > 350) return;
      if (!propsRef.current.isPlaying && transform.dragging) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const hits = raycaster.intersectObjects(objectsGroup.children, true);
      let pickedId: string | null = null;
      for (const hit of hits) {
        let cur: THREE.Object3D | null = hit.object;
        while (cur && cur !== objectsGroup) {
          if (cur.userData.objectId) {
            pickedId = cur.userData.objectId as string;
            break;
          }
          cur = cur.parent;
        }
        if (pickedId) break;
      }

      if (propsRef.current.isPlaying) {
        mouseClickedThisFrame = true;
        if (pickedId) clickedIdsQueue.add(pickedId);
      } else {
        propsRef.current.onSelect(pickedId);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // Keyboard state for Play mode
    const pressedKeys = new Set<string>();
    const justPressedKeys = new Set<string>();
    const justReleasedKeys = new Set<string>();
    let mouseClickedThisFrame = false;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!pressedKeys.has(e.code)) justPressedKeys.add(e.code);
      pressedKeys.add(e.code);
      if (
        propsRef.current.isPlaying &&
        ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)
      ) {
        e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeys.delete(e.code);
      justReleasedKeys.add(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // =========================================================================
    // Play Mode Simulation Runtime (GDevelop-style visual event execution)
    // =========================================================================
    let runtimeItems: RuntimeObj[] = [];
    let runtimeVars: Record<string, number> = {};
    let playElapsed = 0;
    let isFirstPlayFrame = true;
    let playStatus: 'playing' | 'won' = 'playing';
    let hudMessage: string | null = null;
    let messageTimer = 0;
    let lastTickMs = 0;
    let playRafId = 0;
    const collisionActive = new Set<string>();
    const intervalAccum = new Map<string, number>();
    const prevPositions = new Map<string, THREE.Vector3>();
    let savedEditCamPos = new THREE.Vector3();
    let savedEditTarget = new THREE.Vector3();
    let lastHudPush = 0;

    const pushHud = (force = false) => {
      const now = performance.now();
      if (!force && now - lastHudPush < 90) return;
      lastHudPush = now;
      propsRef.current.onPlayHudUpdate({
        variables: { ...runtimeVars },
        message: hudMessage,
        status: playStatus,
      });
    };

    const stopPlayLoop = () => {
      if (playRafId) {
        cancelAnimationFrame(playRafId);
        clearTimeout(playRafId);
        playRafId = 0;
      }
    };

    const initPlayRuntime = () => {
      runtimeItems = [];
      runtimeVars = {};
      collisionActive.clear();
      intervalAccum.clear();
      clickedIdsQueue.clear();
      justPressedKeys.clear();
      justReleasedKeys.clear();
      mouseClickedThisFrame = false;
      prevPositions.clear();
      clearParticles();
      playElapsed = 0;
      isFirstPlayFrame = true;
      playStatus = 'playing';
      hudMessage = null;
      messageTimer = 0;

      for (const v of propsRef.current.variables) {
        runtimeVars[v.name] = v.value;
      }

      // Rebuild fresh meshes in full Rendered shading for play mode
      meshMap.forEach(({ group }) => {
        objectsGroup.remove(group);
        disposeObject3D(group);
      });
      meshMap.clear();

      for (const o of propsRef.current.objects) {
        const group = buildSceneObjectGroup(o, propsRef.current.customModels);
        applyShadingModeToObject(group, 'rendered');
        // Hide light wireframe gizmo bulbs in Play mode
        group.traverse((child) => {
          if (child.userData.isHelper) child.visible = false;
        });
        objectsGroup.add(group);
        meshMap.set(o.id, { group, signature: getObjectBuildSig(o) });
        hydrateImportedMesh(group, o);

        // Compute horizontal/vertical half-size for AABB collisions
        group.updateMatrixWorld(true);
        _box.setFromObject(group);
        _box.getSize(_size);
        const factor = o.type === 'baseplate' ? 0.5 : 0.44;
        const half = new THREE.Vector3(
          Math.max(0.32, _size.x * factor),
          Math.max(o.type === 'baseplate' ? 0.1 : 0.35, _size.y * 0.5),
          Math.max(0.32, _size.z * factor),
        );
        if (o.type === 'light') {
          half.set(0.1, 0.1, 0.1);
        }

        runtimeItems.push({
          data: o,
          mesh: group,
          origin: group.position.clone(),
          destroyed: !o.visible,
          velY: 0,
          grounded: true,
          halfSize: half,
        });
      }

      pushHud(true);
    };

    const tickPlay = () => {
      if (disposed || !propsRef.current.isPlaying) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTickMs) / 1000));
      lastTickMs = now;
      playElapsed += dt;

      if (messageTimer > 0) {
        messageTimer -= dt;
        if (messageTimer <= 0) {
          hudMessage = null;
          pushHud(true);
        }
      }

      const hasBaseplate = runtimeItems.some((it) => it.data.type === 'baseplate' && !it.destroyed);
      const controlledObjects = new Set<RuntimeObj>();

      // 0. Apply auto-playing keyframe Animation Clips
      for (const clip of propsRef.current.animations) {
        if (!clip.autoPlay || clip.tracks.length === 0) continue;
        const clipTime = clip.loop
          ? playElapsed % Math.max(0.1, clip.duration)
          : Math.min(playElapsed, clip.duration);
        for (const tr of clip.tracks) {
          const item = runtimeItems.find((it) => it.data.id === tr.targetId && !it.destroyed);
          if (!item) continue;
          const sampled = sampleTrackAtTime(tr, clipTime);
          if (!sampled) continue;
          item.mesh.position.set(sampled.position[0], sampled.position[1], sampled.position[2]);
          item.mesh.rotation.set(
            THREE.MathUtils.degToRad(sampled.rotation[0]),
            THREE.MathUtils.degToRad(sampled.rotation[1]),
            THREE.MathUtils.degToRad(sampled.rotation[2]),
          );
          item.mesh.scale.set(sampled.scale[0], sampled.scale[1], sampled.scale[2]);
        }
      }

      // Helper for solid floor / wall collision against baseplates & solid objects
      const applyGravityAndCollisions = (actor: RuntimeObj, prevY: number) => {
        let floorY = hasBaseplate ? -40 : 0;
        const pHalfX = actor.halfSize.x;
        const pHalfZ = actor.halfSize.z;

        for (const solid of runtimeItems) {
          if (
            solid.destroyed ||
            solid === actor ||
            !solid.data.solid
          ) {
            continue;
          }
          const sp = solid.mesh.position;
          const sh = solid.halfSize;
          const overlapX = Math.abs(actor.mesh.position.x - sp.x) < pHalfX + sh.x - 0.04;
          const overlapZ = Math.abs(actor.mesh.position.z - sp.z) < pHalfZ + sh.z - 0.04;
          const topY = sp.y + sh.y * 2;

          if (overlapX && overlapZ) {
            if (prevY >= topY - 0.45 && actor.velY <= 0) {
              if (topY > floorY) floorY = topY;
            } else if (actor.mesh.position.y < topY - 0.28) {
              const dx = actor.mesh.position.x - sp.x;
              const dz = actor.mesh.position.z - sp.z;
              const penX = pHalfX + sh.x - Math.abs(dx);
              const penZ = pHalfZ + sh.z - Math.abs(dz);
              if (penX < penZ) {
                actor.mesh.position.x += dx >= 0 ? penX : -penX;
              } else {
                actor.mesh.position.z += dz >= 0 ? penZ : -penZ;
              }
            }
          }
        }

        if (actor.mesh.position.y <= floorY) {
          actor.mesh.position.y = floorY;
          actor.velY = 0;
          actor.grounded = true;
        } else {
          actor.grounded = false;
        }

        // Soft respawn if actor falls off a baseplate into the void
        if (hasBaseplate && actor.mesh.position.y < -28) {
          actor.mesh.position.copy(actor.origin);
          actor.velY = 0;
          actor.grounded = true;
        }
      };

      // Track previous Y before events/scripts move objects
      const prevYs = new Map<RuntimeObj, number>();
      for (const it of runtimeItems) {
        if (!it.destroyed && (it.data.gravity || it.velY !== 0 || !it.grounded)) {
          prevYs.set(it, it.mesh.position.y);
        }
      }

      // 1. Evaluate user-authored Scripts & Visual Events (NO default controls!)
      for (const ev of propsRef.current.events) {
        if (!ev.enabled || ev.conditions.length === 0) continue;

        let matched = true;
        let collidedTarget: RuntimeObj | undefined;

        for (const cond of ev.conditions) {
          if (cond.type === 'onStart') {
            if (!isFirstPlayFrame) {
              matched = false;
              break;
            }
          } else if (cond.type === 'always') {
            // always passes
          } else if (cond.type === 'everySeconds') {
            const interval = Math.max(0.1, cond.interval ?? 2);
            const acc = (intervalAccum.get(cond.id) ?? 0) + dt;
            if (acc >= interval) {
              intervalAccum.set(cond.id, acc - interval);
            } else {
              intervalAccum.set(cond.id, acc);
              matched = false;
              break;
            }
          } else if (cond.type === 'keyPressed') {
            if (!pressedKeys.has(cond.key ?? 'KeyE')) {
              matched = false;
              break;
            }
          } else if (cond.type === 'keyJustPressed') {
            if (!justPressedKeys.has(cond.key ?? 'Space')) {
              matched = false;
              break;
            }
          } else if (cond.type === 'keyReleased') {
            if (!justReleasedKeys.has(cond.key ?? 'Space')) {
              matched = false;
              break;
            }
          } else if (cond.type === 'mouseClicked') {
            if (!mouseClickedThisFrame) {
              matched = false;
              break;
            }
          } else if (cond.type === 'elapsedCompare') {
            if (!compareValues(playElapsed, cond.op ?? '>=', cond.value ?? 5)) {
              matched = false;
              break;
            }
          } else if (cond.type === 'randomChance') {
            const pct = Math.max(0, Math.min(100, cond.value ?? 20));
            if (Math.random() * 100 >= pct) {
              matched = false;
              break;
            }
          } else if (cond.type === 'varCompare') {
            const val = runtimeVars[cond.varName ?? 'Score'] ?? 0;
            if (!compareValues(val, cond.op ?? '>=', cond.value ?? 0)) {
              matched = false;
              break;
            }
          } else if (cond.type === 'objectClicked') {
            const targets = resolveTargets(cond.objectA, runtimeItems);
            const hit = targets.find((t) => clickedIdsQueue.has(t.data.id));
            if (!hit) {
              matched = false;
              break;
            }
            collidedTarget = hit;
          } else if (cond.type === 'objectPosition') {
            const targets = resolveTargets(cond.objectA, runtimeItems);
            const ax = cond.axis ?? 'y';
            const hit = targets.find((t) =>
              compareValues(t.mesh.position[ax], cond.op ?? '>=', cond.value ?? 0),
            );
            if (!hit) {
              matched = false;
              break;
            }
            collidedTarget = hit;
          } else if (cond.type === 'objectRotation') {
            const targets = resolveTargets(cond.objectA, runtimeItems);
            const ax = cond.axis ?? 'y';
            const hit = targets.find((t) =>
              compareValues(THREE.MathUtils.radToDeg(t.mesh.rotation[ax]), cond.op ?? '>=', cond.value ?? 0),
            );
            if (!hit) {
              matched = false;
              break;
            }
            collidedTarget = hit;
          } else if (cond.type === 'objectScale') {
            const targets = resolveTargets(cond.objectA, runtimeItems);
            const ax = cond.axis ?? 'y';
            const hit = targets.find((t) =>
              compareValues(t.mesh.scale[ax], cond.op ?? '>=', cond.value ?? 1),
            );
            if (!hit) {
              matched = false;
              break;
            }
            collidedTarget = hit;
          } else if (cond.type === 'objectDistance' || cond.type === 'objectNear') {
            const listA = resolveTargets(cond.objectA ?? 'role:player', runtimeItems);
            const listB = resolveTargets(cond.objectB ?? 'role:goal', runtimeItems);
            const op: CompareOp = cond.type === 'objectNear' ? '<=' : cond.op ?? '<=';
            const threshold = cond.value ?? 3;
            let hit: RuntimeObj | undefined;
            for (const a of listA) {
              for (const b of listB) {
                if (a === b) continue;
                const dist = a.mesh.position.distanceTo(b.mesh.position);
                if (compareValues(dist, op, threshold)) {
                  hit = b;
                  break;
                }
              }
              if (hit) break;
            }
            if (!hit) {
              matched = false;
              break;
            }
            collidedTarget = hit;
          } else if (cond.type === 'objectGrounded') {
            const targets = resolveTargets(cond.objectA, runtimeItems);
            const hit = targets.find((t) => t.grounded);
            if (!hit) {
              matched = false;
              break;
            }
            collidedTarget = hit;
          } else if (cond.type === 'objectMoving') {
            const targets = resolveTargets(cond.objectA, runtimeItems);
            const hit = targets.find((t) => {
              const prev = prevPositions.get(t.data.id);
              return prev ? t.mesh.position.distanceToSquared(prev) > 0.0001 : false;
            });
            if (!hit) {
              matched = false;
              break;
            }
            collidedTarget = hit;
          } else if (cond.type === 'objectVisible') {
            const targets = resolveTargets(cond.objectA, runtimeItems);
            const hit = targets.find((t) => !t.destroyed && t.mesh.visible);
            if (!hit) {
              matched = false;
              break;
            }
            collidedTarget = hit;
          } else if (cond.type === 'objectColorIs') {
            const want = (cond.color ?? '#10b981').toLowerCase();
            const targets = resolveTargets(cond.objectA, runtimeItems);
            const hit = targets.find((t) => t.data.color.toLowerCase() === want);
            if (!hit) {
              matched = false;
              break;
            }
            collidedTarget = hit;
          } else if (cond.type === 'objectRoleIs') {
            const want = cond.role ?? 'player';
            const targets = resolveTargets(cond.objectA, runtimeItems);
            const hit = targets.find((t) => t.data.role === want);
            if (!hit) {
              matched = false;
              break;
            }
            collidedTarget = hit;
          } else if (cond.type === 'collision') {
            const listA = resolveTargets(cond.objectA ?? 'role:player', runtimeItems);
            const listB = resolveTargets(cond.objectB ?? 'role:collectible', runtimeItems);
            let foundPair = false;
            for (const a of listA) {
              for (const b of listB) {
                const pairKey = `${ev.id}:${a.data.id}:${b.data.id}`;
                const hit = meshesOverlap(a, b);
                if (hit) {
                  if (!collisionActive.has(pairKey)) {
                    collisionActive.add(pairKey);
                    collidedTarget = b;
                    foundPair = true;
                    break;
                  }
                } else {
                  collisionActive.delete(pairKey);
                }
              }
              if (foundPair) break;
            }
            if (!foundPair) {
              matched = false;
              break;
            }
          }
        }

        if (!matched) continue;

        for (const action of ev.actions) {
          const targets = resolveTargets(action.target, runtimeItems, collidedTarget);
          switch (action.type) {
            case 'move': {
              const v = action.vec ?? [0, 0, 0];
              for (const t of targets) {
                t.mesh.position.x += v[0] * dt;
                t.mesh.position.y += v[1] * dt;
                t.mesh.position.z += v[2] * dt;
              }
              break;
            }
            case 'rotate': {
              const v = action.vec ?? [0, 0, 0];
              for (const t of targets) {
                t.mesh.rotation.x += THREE.MathUtils.degToRad(v[0]) * dt;
                t.mesh.rotation.y += THREE.MathUtils.degToRad(v[1]) * dt;
                t.mesh.rotation.z += THREE.MathUtils.degToRad(v[2]) * dt;
              }
              break;
            }
            case 'spin': {
              const rad = THREE.MathUtils.degToRad(action.speed ?? 120) * dt;
              const axis = action.axis ?? 'y';
              for (const t of targets) {
                t.mesh.rotation[axis] += rad;
              }
              break;
            }
            case 'patrol': {
              const axis = action.axis ?? 'x';
              const range = action.range ?? 4;
              const speed = action.speed ?? 1.5;
              const offset = Math.sin(playElapsed * speed) * range;
              for (const t of targets) {
                t.mesh.position[axis] = t.origin[axis] + offset;
              }
              break;
            }
            case 'jump': {
              for (const t of targets) {
                t.velY = action.power ?? 12;
                t.grounded = false;
              }
              break;
            }
            case 'destroy': {
              for (const t of targets) {
                t.destroyed = true;
                t.mesh.visible = false;
              }
              break;
            }
            case 'setColor': {
              const c = new THREE.Color(action.color ?? '#10b981');
              for (const t of targets) {
                t.mesh.traverse((child) => {
                  if (
                    (child as THREE.Mesh).isMesh &&
                    (child as THREE.Mesh).material instanceof THREE.MeshStandardMaterial
                  ) {
                    const m = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
                    if (m.userData.isPrimary) m.color.copy(c);
                  }
                });
              }
              break;
            }
            case 'teleport': {
              const v = action.vec ?? [0, 0.5, 6];
              for (const t of targets) {
                t.mesh.position.set(v[0], v[1], v[2]);
                t.velY = 0;
              }
              break;
            }
            case 'changeVar': {
              const name = action.varName ?? 'Score';
              runtimeVars[name] = (runtimeVars[name] ?? 0) + (action.value ?? 1);
              pushHud(true);
              break;
            }
            case 'setVar': {
              const name = action.varName ?? 'Score';
              runtimeVars[name] = action.value ?? 0;
              pushHud(true);
              break;
            }
            case 'playSound': {
              playGameSound(action.sound ?? 'coin');
              break;
            }
            case 'particles': {
              for (const t of targets) {
                spawnParticles(t.mesh.position, action.color ?? '#fbbf24');
              }
              break;
            }
            case 'message': {
              hudMessage = action.text ?? '';
              messageTimer = 3.2;
              pushHud(true);
              break;
            }
            case 'win': {
              playStatus = 'won';
              pushHud(true);
              break;
            }
            case 'restart': {
              propsRef.current.onRestartRequested();
              return;
            }
            case 'loadScene': {
              if (action.sceneId && propsRef.current.onLoadSceneRequest) {
                propsRef.current.onLoadSceneRequest(action.sceneId);
                return;
              }
              break;
            }
            case 'playerControls': {
              if (playStatus !== 'playing') break;
              const moveForward =
                (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp') ? 1 : 0) -
                (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown') ? 1 : 0);
              const moveSide =
                (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight') ? 1 : 0) -
                (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft') ? 1 : 0);

              camera.getWorldDirection(_camForward);
              _camForward.y = 0;
              if (_camForward.lengthSq() > 0.0001) _camForward.normalize();
              _camRight.crossVectors(_camForward, THREE.Object3D.DEFAULT_UP).normalize();

              _moveDir.set(0, 0, 0);
              if (moveForward !== 0) _moveDir.addScaledVector(_camForward, moveForward);
              if (moveSide !== 0) _moveDir.addScaledVector(_camRight, moveSide);
              if (_moveDir.lengthSq() > 0.0001) _moveDir.normalize();

              const moveSpeed = action.speed ?? 7.2;
              const jumpPower = action.power ?? 9.8;

              for (const t of targets) {
                controlledObjects.add(t);
                if (!prevYs.has(t)) prevYs.set(t, t.mesh.position.y);
                if (_moveDir.lengthSq() > 0.0001) {
                  t.mesh.position.x += _moveDir.x * moveSpeed * dt;
                  t.mesh.position.z += _moveDir.z * moveSpeed * dt;
                  const targetYaw = Math.atan2(-_moveDir.x, -_moveDir.z);
                  let diff = targetYaw - t.mesh.rotation.y;
                  while (diff > Math.PI) diff -= Math.PI * 2;
                  while (diff < -Math.PI) diff += Math.PI * 2;
                  t.mesh.rotation.y += diff * Math.min(1, dt * 12);
                }
                if (pressedKeys.has('Space') && t.grounded) {
                  t.velY = jumpPower;
                  t.grounded = false;
                  playGameSound('jump');
                }
              }
              break;
            }
          }
        }
      }

      // 2. Apply gravity & solid baseplate/platform collisions for dynamic/controlled objects
      if (playStatus === 'playing') {
        for (const it of runtimeItems) {
          if (it.destroyed || it.data.type === 'baseplate') continue;
          const wantsPhysics =
            it.data.gravity || controlledObjects.has(it) || it.velY !== 0 || !it.grounded;
          if (!wantsPhysics) continue;
          const prevY = prevYs.get(it) ?? it.mesh.position.y;
          it.velY -= 24 * dt;
          it.mesh.position.y += it.velY * dt;
          applyGravityAndCollisions(it, prevY);
        }
      }

      isFirstPlayFrame = false;
      clickedIdsQueue.clear();
      justPressedKeys.clear();
      justReleasedKeys.clear();
      mouseClickedThisFrame = false;
      for (const it of runtimeItems) {
        if (!prevPositions.has(it.data.id)) {
          prevPositions.set(it.data.id, it.mesh.position.clone());
        } else {
          prevPositions.get(it.data.id)!.copy(it.mesh.position);
        }
      }

      // 3. Update particle bursts
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          particleGroup.remove(p.mesh);
          particles.splice(i, 1);
        } else {
          p.vel.y -= 14 * dt;
          p.mesh.position.addScaledVector(p.vel, dt);
          const s = p.life / p.maxLife;
          p.mesh.scale.setScalar(s);
        }
      }

      // 4. Camera follow (only if a user script controls an object or player exists)
      const followTarget =
        controlledObjects.values().next().value ??
        runtimeItems.find((it) => it.data.role === 'player' && !it.destroyed);
      if (followTarget) {
        const camMode = propsRef.current.world.playCameraMode ?? 'thirdPerson';
        if (camMode === 'firstPerson') {
          _vec3.set(followTarget.mesh.position.x, followTarget.mesh.position.y + 1.48, followTarget.mesh.position.z);
          camera.position.lerp(_vec3, Math.min(1, dt * 14));
          const lookX = followTarget.mesh.position.x - Math.sin(followTarget.mesh.rotation.y) * 6;
          const lookZ = followTarget.mesh.position.z - Math.cos(followTarget.mesh.rotation.y) * 6;
          orbit.target.lerp(new THREE.Vector3(lookX, followTarget.mesh.position.y + 1.38, lookZ), Math.min(1, dt * 14));
        } else if (camMode === 'topDown') {
          orbit.target.lerp(new THREE.Vector3(followTarget.mesh.position.x, followTarget.mesh.position.y + 0.6, followTarget.mesh.position.z), Math.min(1, dt * 8));
          camera.position.lerp(new THREE.Vector3(followTarget.mesh.position.x, followTarget.mesh.position.y + 16, followTarget.mesh.position.z + 5), Math.min(1, dt * 6));
        } else {
          _vec3.set(
            followTarget.mesh.position.x,
            followTarget.mesh.position.y + 1.5,
            followTarget.mesh.position.z,
          );
          const deltaTarget = _vec3.clone().sub(orbit.target);
          orbit.target.addScaledVector(deltaTarget, Math.min(1, dt * 6));
          camera.position.addScaledVector(deltaTarget, Math.min(1, dt * 4.5));
        }
      }
      orbit.update();

      renderer.render(scene, camera);
      pushHud(false);

      if (isSoftwareGl) afterDraw(tickPlay);
      else playRafId = requestAnimationFrame(tickPlay);
    };

    const enterPlayMode = () => {
      savedEditCamPos.copy(camera.position);
      savedEditTarget.copy(orbit.target);
      transform.detach();
      selectionBox.visible = false;
      gridHelper.visible = false;
      initPlayRuntime();
      // Gently position camera behind player if present
      const player = runtimeItems.find((it) => it.data.role === 'player');
      if (player) {
        orbit.target.set(
          player.mesh.position.x,
          player.mesh.position.y + 1.5,
          player.mesh.position.z,
        );
        camera.position.set(
          player.mesh.position.x,
          player.mesh.position.y + 6.5,
          player.mesh.position.z + 11.5,
        );
        orbit.update();
      }
      stopPlayLoop();
      lastTickMs = performance.now();
      playRafId = requestAnimationFrame(tickPlay);
    };

    const exitPlayMode = () => {
      stopPlayLoop();
      clearParticles();
      camera.position.copy(savedEditCamPos);
      orbit.target.copy(savedEditTarget);
      orbit.update();
      gridHelper.visible = propsRef.current.world.showGrid;
      syncObjects();
      requestRender();
    };

    const setCameraPreset = (preset: CameraViewPreset) => {
      const target = new THREE.Vector3(0, 1.2, -1);
      const pos = new THREE.Vector3(13, 10, 17);
      if (preset === 'top') pos.set(0, 26, 0.2);
      else if (preset === 'front') pos.set(0, 4.5, 22);
      else if (preset === 'side') pos.set(22, 4.5, 0);
      camAnim = { pos, target };
      requestRender();
    };

    const focusSelected = () => {
      const sid = propsRef.current.selectedId;
      const entry = sid ? meshMap.get(sid) : undefined;
      if (!entry) {
        setCameraPreset('persp');
        return;
      }
      _box.setFromObject(entry.group);
      _box.getCenter(_center);
      _box.getSize(_size);
      const radius = Math.max(2.2, _size.length() * 0.9);
      const dir = camera.position.clone().sub(orbit.target).normalize();
      camAnim = {
        target: _center.clone(),
        pos: _center.clone().addScaledVector(dir, radius * 2.1),
      };
      requestRender();
    };

    const setTransformProps = (
      mode: TransformMode,
      space: TransformSpace,
      snap: boolean,
    ) => {
      transform.setMode(mode);
      transform.setSpace(space);
      transform.setTranslationSnap(snap ? 0.5 : null);
      transform.setRotationSnap(snap ? THREE.MathUtils.degToRad(15) : null);
      transform.setScaleSnap(snap ? 0.25 : null);
      requestRender();
    };

    apiRef.current = {
      syncObjects,
      syncWorld,
      syncSelection,
      syncShading,
      setTransformProps,
      setCameraPreset,
      focusSelected,
      enterPlayMode,
      exitPlayMode,
      requestRender,
    };

    // Initial boot
    syncWorld();
    syncObjects();
    setTransformProps(transformMode, transformSpace, snapEnabled);
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    requestRender();

    // Responsive sizing
    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w < 10 || h < 10) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (!propsRef.current.isPlaying) requestRender();
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      stopPlayLoop();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      transform.dispose();
      orbit.dispose();
      if (groundTex) groundTex.dispose();
      if (skyTex) skyTex.dispose();
      envTex.dispose();
      meshMap.forEach(({ group }) => disposeObject3D(group));
      disposeObject3D(perimeterGroup);
      groundGeo.dispose();
      groundMat.dispose();
      skyGeo.dispose();
      skyMat.dispose();
      particleGeo.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      apiRef.current = null;
    };
  }, []);

  // Sync effects
  useEffect(() => {
    apiRef.current?.syncObjects();
  }, [objects, customModelsKey]);

  useEffect(() => {
    apiRef.current?.syncWorld();
  }, [world]);

  useEffect(() => {
    apiRef.current?.syncSelection();
  }, [selectedId]);

  useEffect(() => {
    apiRef.current?.syncShading();
  }, [shadingMode]);

  useEffect(() => {
    apiRef.current?.setTransformProps(transformMode, transformSpace, snapEnabled);
  }, [transformMode, transformSpace, snapEnabled]);

  useEffect(() => {
    if (cameraPreset) apiRef.current?.setCameraPreset(cameraPreset.id);
  }, [cameraPreset]);

  useEffect(() => {
    if (focusNonce > 0) apiRef.current?.focusSelected();
  }, [focusNonce]);

  const wasPlayingRef = useRef(false);
  useEffect(() => {
    if (isPlaying && !wasPlayingRef.current) {
      wasPlayingRef.current = true;
      apiRef.current?.enterPlayMode();
    } else if (!isPlaying && wasPlayingRef.current) {
      wasPlayingRef.current = false;
      apiRef.current?.exitPlayMode();
    }
  }, [isPlaying]);

  useEffect(() => {
    if (isPlaying && restartNonce > 0) {
      apiRef.current?.enterPlayMode();
    }
  }, [restartNonce, isPlaying]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#181b22]">
      <div ref={mountRef} className="h-full w-full" />
      {contextLost && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#14161b]/95 text-sm text-slate-300">
          WebGL viewport context was paused. Restoring…
        </div>
      )}
    </div>
  );
};
