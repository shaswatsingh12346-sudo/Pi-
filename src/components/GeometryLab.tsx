import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Grid,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
} from 'lucide-react';
import { api } from '../api/client';
import { FIGURES, type FigureCategory, getFigureById } from '../lab/figures';
import type { PiMode, UnitMode } from '../lab/formulas';
import { syncActivityToFirestore } from '../services/firebaseDb';
import { STRINGS } from '../strings';

interface GeometryLabProps {
  initialFigureId?: string | null;
  onPracticeTracked?: () => void;
  onTokensUpdated?: (tokensRemaining: number) => void;
}

const CATEGORIES: Array<'All' | FigureCategory> = [
  'All',
  'Basic Elements',
  'Triangles',
  'Quadrilaterals & Polygons',
  'Circles',
  'Solids',
  'Platonic Solids',
  'Combination & Conversion',
  'Views & Nets',
  'Transformations',
  'Coordinate Geometry',
  'Trigonometry',
  'Constructions',
];

export const GeometryLab: React.FC<GeometryLabProps> = ({
  initialFigureId,
  onPracticeTracked,
  onTokensUpdated,
}) => {
  const [selectedId, setSelectedId] = useState(initialFigureId || 'solid-cube');
  const [classFilter, setClassFilter] = useState<number | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'All' | FigureCategory>('All');
  const [search, setSearch] = useState('');

  const figure = useMemo(() => getFigureById(selectedId), [selectedId]);
  const [params, setParams] = useState<Record<string, number>>(() => {
    const obj: Record<string, number> = {};
    figure.params.forEach((p) => {
      obj[p.key] = p.defaultValue;
    });
    return obj;
  });

  useEffect(() => {
    const obj: Record<string, number> = {};
    figure.params.forEach((p) => {
      obj[p.key] = p.defaultValue;
    });
    setParams(obj);
    setNetOpen(0);
    setSectionPos(1.0);
    setSelectedPart(null);
    setQuiz(null);
    setAiExplain(null);
  }, [figure]);

  useEffect(() => {
    if (initialFigureId) setSelectedId(initialFigureId);
  }, [initialFigureId]);

  const [unit, setUnit] = useState<UnitMode>('cm');
  const [piMode, setPiMode] = useState<PiMode>('symbol');
  const [renderMode, setRenderMode] = useState<'solid' | 'wireframe' | 'transparent'>('solid');
  const [showEdges, setShowEdges] = useState(true);
  const [showAxes, setShowAxes] = useState(true);
  const [darkGrid, setDarkGrid] = useState(true);
  const [netOpen, setNetOpen] = useState(0);
  const [sectionPos, setSectionPos] = useState(1.0);
  const [compareMode, setCompareMode] = useState(false);
  const [whatIfMode, setWhatIfMode] = useState(false);
  const [selectedPart, setSelectedPart] = useState<{ name: string; measure: string } | null>(null);

  const [aiExplain, setAiExplain] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [quiz, setQuiz] = useState<
    Array<{ prompt: string; options: string[]; correctIndex: number; explanation: string }> | null
  >(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizLoading, setQuizLoading] = useState(false);
  const [labError, setLabError] = useState<string | null>(null);

  const canvasHostRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const subjectGroupRef = useRef<THREE.Group | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const axesRef = useRef<THREE.AxesHelper | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const startTimeRef = useRef(Date.now());
  const onPracticeTrackedRef = useRef(onPracticeTracked);

  useEffect(() => {
    onPracticeTrackedRef.current = onPracticeTracked;
  }, [onPracticeTracked]);

  // Track lab usage on figure change / unmount (only when active >= 2s to ignore mount noise)
  useEffect(() => {
    startTimeRef.current = Date.now();
    return () => {
      const elapsedSec = (Date.now() - startTimeRef.current) / 1000;
      if (elapsedSec < 2) return;
      const mins = Math.max(0.2, elapsedSec / 60);
      const roundedMins = Number(mins.toFixed(2));
      api.trackLab(figure.id, roundedMins, 0).then(() => onPracticeTrackedRef.current?.()).catch(() => {});
      syncActivityToFirestore('lab', figure.id, roundedMins, 0).catch(() => {});
    };
  }, [figure.id]);

  // Initialize isolated Three.js canvas once
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.localClippingEnabled = true;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, Math.max(280, host.clientHeight));
    host.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090b18');
    sceneRef.current = scene;

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      host.clientWidth / Math.max(280, host.clientHeight),
      0.1,
      100,
    );
    camera.position.set(3.2, 2.4, 4.2);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controlsRef.current = controls;

    // 3-point warm/cool studio lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e1b4b, 0.8);
    const key = new THREE.DirectionalLight(0xfffbeb, 1.4);
    key.position.set(4, 6, 4);
    const rim = new THREE.DirectionalLight(0xaa88ff, 0.8);
    rim.position.set(-4, 2, -4);
    scene.add(hemi, key, rim);

    const grid = new THREE.GridHelper(10, 10, 0x5b5bff, 0x26294a);
    grid.position.y = -1.6;
    scene.add(grid);
    gridRef.current = grid;

    const axes = new THREE.AxesHelper(2.2);
    scene.add(axes);
    axesRef.current = axes;

    const subjectGroup = new THREE.Group();
    scene.add(subjectGroup);
    subjectGroupRef.current = subjectGroup;

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed || document.hidden) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };
    requestRenderRef.current = requestRender;

    controls.addEventListener('change', requestRender);

    // Click raycasting to inspect face/edge/part
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onPointerDown = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(subjectGroup.children, true);
      if (hits.length > 0) {
        const obj = hits[0].object;
        if (obj.userData?.partName) {
          setSelectedPart({
            name: String(obj.userData.partName),
            measure: String(obj.userData.partMeasure || ''),
          });
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);

    const onResize = () => {
      if (!host) return;
      const w = host.clientWidth;
      const h = Math.max(280, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      controls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild figure geometry cleanly whenever parameters or toggles change
  useEffect(() => {
    const group = subjectGroupRef.current;
    const scene = sceneRef.current;
    if (!group || !scene) return;

    // Dispose previous children
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
    }

    const clipPlane =
      figure.hasSection && sectionPos < 0.99
        ? new THREE.Plane(new THREE.Vector3(0, -1, 0), sectionPos * 1.6)
        : null;

    const mainBuilt = figure.build(params, { netOpen, stepProgress: 1 });

    const applyVisualSettings = (target: THREE.Group) => {
      const edgeOverlays: THREE.LineSegments[] = [];
      target.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          const mat = mesh.material as THREE.MeshPhysicalMaterial;
          mat.wireframe = renderMode === 'wireframe';
          mat.transparent = renderMode === 'transparent';
          mat.opacity = renderMode === 'transparent' ? 0.45 : 1;
          mat.clippingPlanes = clipPlane ? [clipPlane] : [];
          if (showEdges && renderMode !== 'wireframe') {
            const eGeo = new THREE.EdgesGeometry(mesh.geometry, 20);
            const eMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.45 });
            const lines = new THREE.LineSegments(eGeo, eMat);
            lines.position.copy(mesh.position);
            lines.rotation.copy(mesh.rotation);
            lines.scale.copy(mesh.scale);
            edgeOverlays.push(lines);
          }
        }
      });
      edgeOverlays.forEach((l) => target.add(l));
    };

    applyVisualSettings(mainBuilt);

    if (compareMode && figure.compareTargetId) {
      const other = getFigureById(figure.compareTargetId);
      const otherBuilt = other.build(params, { netOpen: 0, stepProgress: 1 });
      applyVisualSettings(otherBuilt);
      mainBuilt.position.x = -1.35;
      otherBuilt.position.x = 1.35;
      group.add(mainBuilt, otherBuilt);
    } else {
      group.add(mainBuilt);
    }

    if (axesRef.current) axesRef.current.visible = showAxes;
    if (gridRef.current) {
      scene.background = new THREE.Color(darkGrid ? '#090b18' : '#e2e8f0');
    }

    requestRenderRef.current();
  }, [figure, params, renderMode, showEdges, showAxes, darkGrid, netOpen, sectionPos, compareMode]);

  const formulaBundle = useMemo(
    () => figure.formulas(params, piMode, unit),
    [figure, params, piMode, unit],
  );

  const filteredFigures = useMemo(() => {
    return FIGURES.filter((f) => {
      if (classFilter !== 'all' && !f.classes.includes(classFilter)) return false;
      if (categoryFilter !== 'All' && f.category !== categoryFilter) return false;
      if (search.trim() && !f.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [classFilter, categoryFilter, search]);

  const handleResetView = () => {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.set(3.2, 2.4, 4.2);
    controlsRef.current.target.set(0, 0, 0);
    controlsRef.current.update();
    requestRenderRef.current();
  };

  const handleScreenshot = () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return;
    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${figure.id}.png`;
    a.click();
  };

  const handleAskPi = async () => {
    setAiLoading(true);
    setLabError(null);
    try {
      const { explanation, tokensRemaining } = await api.explain('lab', {
        figure: figure.name,
        params,
        formulas: formulaBundle.rows,
      });
      setAiExplain(explanation);
      if (typeof tokensRemaining === 'number') {
        onTokensUpdated?.(tokensRemaining);
      }
    } catch (err) {
      setLabError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setAiLoading(false);
    }
  };

  const handleLabTest = async () => {
    setQuizLoading(true);
    setLabError(null);
    setQuizAnswers({});
    try {
      const { questions, tokensRemaining } = await api.getLabQuestions(figure.id, params);
      setQuiz(questions);
      if (typeof tokensRemaining === 'number') {
        onTokensUpdated?.(tokensRemaining);
      }
      api.trackLab(figure.id, 1, 5).then(() => onPracticeTracked?.()).catch(() => {});
      syncActivityToFirestore('lab', figure.id, 1, 5).catch(() => {});
    } catch (err) {
      setLabError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setQuizLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1400px] px-3 py-4 pb-24 md:px-6">
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Left: Figure Picker */}
        <aside className="rounded-3xl border border-white/12 bg-[#12152e] p-4 lg:col-span-3">
          <div className="mb-3 flex items-center gap-2">
            <span className="text-xl">🧊</span>
            <h2 className="text-base font-extrabold text-white">3D Geometry Lab</h2>
          </div>

          <div className="relative mb-3">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Figure khojo (e.g. Cone)..."
              className="w-full rounded-xl border border-white/15 bg-black/35 py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-400 focus:border-[#aa88ff] focus:outline-none"
            />
          </div>

          {/* Class filter */}
          <div className="mb-2 flex flex-wrap gap-1">
            {(['all', 6, 7, 8, 9, 10] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setClassFilter(c)}
                className={`rounded-lg px-2 py-1 font-mono-ui text-[11px] font-bold ${
                  classFilter === c ? 'bg-[#5b5bff] text-white' : 'bg-white/5 text-slate-300'
                }`}
              >
                {c === 'all' ? 'All' : `Cl ${c}`}
              </button>
            ))}
          </div>

          {/* Category dropdown */}
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'All' | FigureCategory)}
            aria-label="Filter by category"
            className="mb-3 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>

          <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
            {filteredFigures.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedId(f.id)}
                className={`flex w-full items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left text-xs transition ${
                  selectedId === f.id
                    ? 'bg-[#5b5bff] text-white font-bold'
                    : 'bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
              >
                <span className="text-base">{f.emoji}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate">{f.name}</div>
                  <div className="text-[10px] opacity-75">Class {f.classes.join(', ')}</div>
                </div>
              </button>
            ))}
          </div>
        </aside>

        {/* Center: Interactive 3D Viewport */}
        <section className="flex flex-col gap-3 lg:col-span-5">
          <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-[#090b18]">
            <div ref={canvasHostRef} className="h-[340px] w-full md:h-[460px]" />

            {selectedPart && (
              <div className="absolute left-3 top-3 rounded-xl bg-black/80 px-3 py-2 text-xs text-white border border-[#aa88ff]/50">
                <span className="font-bold text-[#aa88ff]">{selectedPart.name}: </span>
                <span>{selectedPart.measure}</span>
              </div>
            )}

            <div className="absolute right-3 top-3 flex gap-1.5">
              <button
                type="button"
                onClick={handleResetView}
                title="Reset view"
                aria-label="Reset view"
                className="rounded-xl bg-black/75 p-2 text-white hover:bg-black"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleScreenshot}
                title="Screenshot PNG"
                aria-label="Save screenshot PNG"
                className="rounded-xl bg-black/75 p-2 text-white hover:bg-black"
              >
                <Camera className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Controls Bar */}
          <div className="rounded-3xl border border-white/12 bg-[#12152e] p-4 space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {(['solid', 'wireframe', 'transparent'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setRenderMode(m)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold capitalize ${
                    renderMode === m ? 'bg-[#5b5bff] text-white' : 'bg-white/5 text-slate-300'
                  }`}
                >
                  {m}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowEdges((v) => !v)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                  showEdges ? 'bg-[#aa88ff] text-black' : 'bg-white/5 text-slate-300'
                }`}
              >
                Edges
              </button>
              <button
                type="button"
                onClick={() => setShowAxes((v) => !v)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                  showAxes ? 'bg-[#aa88ff] text-black' : 'bg-white/5 text-slate-300'
                }`}
              >
                Axes
              </button>
              <button
                type="button"
                onClick={() => setDarkGrid((v) => !v)}
                className="inline-flex items-center gap-1 rounded-xl bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
              >
                {darkGrid ? <Sun className="h-3.5 w-3.5" /> : <Grid className="h-3.5 w-3.5" />}
                <span>{darkGrid ? 'Light Grid' : 'Dark Grid'}</span>
              </button>
              {figure.compareTargetId && (
                <button
                  type="button"
                  onClick={() => setCompareMode((v) => !v)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                    compareMode ? 'bg-emerald-500 text-black' : 'bg-white/10 text-white'
                  }`}
                >
                  Compare Mode
                </button>
              )}
              <button
                type="button"
                onClick={() => setWhatIfMode((v) => !v)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                  whatIfMode ? 'bg-amber-400 text-black' : 'bg-white/10 text-white'
                }`}
              >
                Kya hoga agar? (2×)
              </button>
            </div>

            {figure.hasNet && (
              <label className="block text-xs text-slate-300">
                Net kholo (Unfold): {Math.round(netOpen * 100)}%
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={netOpen}
                  onChange={(e) => setNetOpen(Number(e.target.value))}
                  className="mt-1 w-full accent-[#aa88ff]"
                />
              </label>
            )}

            {figure.hasSection && (
              <label className="block text-xs text-slate-300">
                Cross-section Cut Plane: {Math.round(sectionPos * 100)}%
                <input
                  type="range"
                  min={-0.6}
                  max={1}
                  step={0.05}
                  value={sectionPos}
                  onChange={(e) => setSectionPos(Number(e.target.value))}
                  className="mt-1 w-full accent-[#5b5bff]"
                />
              </label>
            )}

            <div className="rounded-2xl bg-black/30 p-3 text-xs text-slate-300">
              <strong className="text-[#dcd0ff]">{figure.emoji} Real-life Example: </strong>
              {figure.example}
            </div>
          </div>
        </section>

        {/* Right: Measurements, Formulas & AI Practice */}
        <section className="space-y-4 lg:col-span-4">
          {/* Measurements Panel */}
          <div className="rounded-3xl border border-white/12 bg-[#12152e] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Measurements</h3>
              <div className="flex gap-1.5">
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as UnitMode)}
                  aria-label="Unit"
                  className="rounded-lg bg-black/40 px-2 py-1 font-mono-ui text-xs text-white"
                >
                  <option value="cm">cm</option>
                  <option value="m">m</option>
                  <option value="mm">mm</option>
                </select>
                <select
                  value={piMode}
                  onChange={(e) => setPiMode(e.target.value as PiMode)}
                  aria-label="Pi value"
                  className="rounded-lg bg-black/40 px-2 py-1 font-mono-ui text-xs text-[#aa88ff]"
                >
                  <option value="symbol">π</option>
                  <option value="3.14">3.14</option>
                  <option value="22/7">22/7</option>
                </select>
              </div>
            </div>

            {figure.params.map((p) => (
              <div key={p.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span>{p.label}</span>
                  <input
                    type="number"
                    min={p.min}
                    max={p.max}
                    step={p.step}
                    value={params[p.key] ?? p.defaultValue}
                    onChange={(e) =>
                      setParams((prev) => ({
                        ...prev,
                        [p.key]: Number(e.target.value) || p.min,
                      }))
                    }
                    className="w-20 rounded-lg border border-white/15 bg-black/40 px-2 py-1 text-right font-mono-ui text-xs text-white"
                  />
                </div>
                <input
                  type="range"
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  value={params[p.key] ?? p.defaultValue}
                  onChange={(e) =>
                    setParams((prev) => ({ ...prev, [p.key]: Number(e.target.value) }))
                  }
                  className="w-full accent-[#5b5bff]"
                />
              </div>
            ))}

            {whatIfMode && formulaBundle.whatIfSummary && (
              <div className="rounded-2xl border border-amber-400/30 bg-amber-500/15 p-3 text-xs text-amber-100">
                <strong>Kya hoga agar? </strong>
                {formulaBundle.whatIfSummary}
              </div>
            )}
          </div>

          {/* Formulas Table & Step-by-Step */}
          <div className="rounded-3xl border border-white/12 bg-[#12152e] p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">Live Formulas &amp; Working</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400">
                    <th className="py-1.5 pr-2">Property</th>
                    <th className="py-1.5 pr-2">Formula</th>
                    <th className="py-1.5 text-right">Answer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {formulaBundle.rows.map((row) => (
                    <tr key={row.name}>
                      <td className="py-2 pr-2 font-medium text-white">{row.name}</td>
                      <td className="py-2 pr-2 font-mono-ui text-[11px] text-slate-300">
                        <div>{row.formula}</div>
                        <div className="text-[10px] text-slate-400">{row.substituted}</div>
                      </td>
                      <td className="py-2 text-right font-mono-ui font-bold text-[#dcd0ff]">
                        {row.answer}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-2xl bg-black/35 p-3 text-xs text-slate-200 space-y-1">
              <div className="font-bold text-[#aa88ff]">Step by step:</div>
              {formulaBundle.steps.map((s, idx) => (
                <div key={idx}>{s}</div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleAskPi()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#5b5bff] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#4949e0]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{aiLoading ? '...' : 'Pi se poocho'}</span>
              </button>
              <button
                type="button"
                disabled={quizLoading}
                onClick={() => void handleLabTest()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#aa88ff] px-3 py-2.5 text-xs font-bold text-black hover:brightness-110"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                <span>{quizLoading ? '...' : 'Mujhe test do'}</span>
              </button>
            </div>

            {labError && (
              <p className="rounded-xl bg-rose-500/20 px-3 py-2 text-xs text-rose-200">{labError}</p>
            )}

            {aiExplain && (
              <div className="rounded-2xl border border-[#aa88ff]/30 bg-black/40 p-3 text-xs whitespace-pre-wrap text-slate-200">
                {aiExplain}
              </div>
            )}

            {quiz && (
              <div className="space-y-3 rounded-2xl border border-white/10 bg-black/40 p-3">
                <div className="text-xs font-bold text-[#aa88ff]">5 Practice Questions</div>
                {quiz.map((q, qi) => (
                  <div key={qi} className="space-y-1.5 border-b border-white/10 pb-2.5 last:border-none">
                    <div className="text-xs font-semibold text-white">
                      {qi + 1}. {q.prompt}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {q.options.map((opt, oi) => {
                        const chosen = quizAnswers[qi];
                        const isChosen = chosen === oi;
                        const isCorrect = oi === q.correctIndex;
                        return (
                          <button
                            key={oi}
                            type="button"
                            onClick={() => setQuizAnswers((prev) => ({ ...prev, [qi]: oi }))}
                            className={`rounded-lg px-2.5 py-1.5 text-left text-[11px] ${
                              chosen !== undefined && isCorrect
                                ? 'bg-emerald-500/30 text-emerald-200 border border-emerald-400/50'
                                : isChosen
                                  ? 'bg-rose-500/30 text-rose-200 border border-rose-400/50'
                                  : 'bg-white/5 text-slate-200 hover:bg-white/10'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {quizAnswers[qi] !== undefined && (
                      <div className="flex items-start gap-1 text-[11px] text-slate-300">
                        <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                        <span>{q.explanation}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
