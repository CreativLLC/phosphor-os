import {
  ACESFilmicToneMapping,
  AnimationMixer,
  Box3,
  Clock,
  Color,
  GridHelper,
  Group,
  HemisphereLight,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Vector3,
  WebGLRenderer,
  type AnimationClip,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { button, el } from './ui.ts';

// CANVAS 3D viewer (canvas.ts; also the stand-alone viewer.html for OPEN). Loaded only when a 3D model is shown, so
// three.js never weighs on the app's first load. .glb / .gltf (with animations), .stl and .obj (with its .mtl).
// Drag to turn, wheel or pinch to zoom, right-drag (two fingers) to move. Soft studio light, a floor grid in the
// theme color, the camera fitted to the model. Draws only while something moves.

export type ModelView = { reload(src: string): void; destroy(): void };

const CLAY = 0x9d958a; // .stl and plain .obj have no colors of their own

export function mountModel(host: HTMLElement, src: string, name: string): ModelView {
  const wrap = el('div', 'm3-wrap');
  const stage = el('div', 'm3-stage');
  const msg = el('div', 'm3-msg', 'Loading model…');
  const info = el('div', 'm3-info');
  const tools = el('div', 'm3-tools');
  wrap.append(stage, msg, tools, info);
  host.append(wrap);

  const css = getComputedStyle(document.documentElement);
  const ph = new Color(css.getPropertyValue('--ph').trim() || '#ffb000');
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.85;
  stage.append(renderer.domElement);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.5;
  scene.add(new HemisphereLight(0xffffff, 0x202020, 0.3));
  const sun = new DirectionalLight(0xffffff, 1.1);
  sun.position.set(3, 6, 4);
  scene.add(sun);
  const camera = new PerspectiveCamera(45, 1, 0.01, 1000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.autoRotateSpeed = 1.2;

  let model: Object3D | null = null;
  let grid: GridHelper | null = null;
  let mixer: AnimationMixer | null = null;
  let clips: AnimationClip[] = [];
  let home = { pos: new Vector3(3, 2, 3), target: new Vector3() };
  let wire = false;
  let gen = 0;
  let dirty = true;
  const clock = new Clock();

  // Buttons
  const resetBtn = button('RESET VIEW', () => resetView());
  const spinBtn = button('SPIN', () => {
    controls.autoRotate = !controls.autoRotate;
    spinBtn.classList.toggle('on', controls.autoRotate);
    dirty = true;
  });
  const wireBtn = button('WIRE', () => {
    wire = !wire;
    wireBtn.classList.toggle('on', wire);
    model?.traverse((o) => {
      for (const m of mats(o)) if ('wireframe' in m) (m as MeshStandardMaterial).wireframe = wire;
    });
    dirty = true;
  });
  const gridBtn = button('GRID', () => {
    if (!grid) return;
    grid.visible = !grid.visible;
    gridBtn.classList.toggle('on', grid.visible);
    dirty = true;
  });
  gridBtn.classList.add('on');
  const animSel = el('select', 'm3-anim');
  animSel.title = 'Animation';
  animSel.hidden = true;
  animSel.onchange = () => playClip(Number(animSel.value));
  tools.append(resetBtn, spinBtn, wireBtn, gridBtn, animSel);
  for (const b of [resetBtn, spinBtn, wireBtn, gridBtn]) b.classList.add('m3-btn');

  const fit = () => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  };
  const ro = new ResizeObserver(fit);
  ro.observe(stage);
  controls.addEventListener('change', () => (dirty = true));

  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    const moving = controls.update(); // true while damping or spinning
    if (mixer) {
      mixer.update(dt);
      dirty = true;
    }
    if (!dirty && !moving && !controls.autoRotate) return;
    dirty = false;
    renderer.render(scene, camera);
  });

  function resetView(): void {
    camera.position.copy(home.pos);
    controls.target.copy(home.target);
    controls.update();
    dirty = true;
  }

  function playClip(i: number): void {
    if (!mixer || !model) return;
    mixer.stopAllAction();
    if (i >= 0 && clips[i]) mixer.clipAction(clips[i], model).play();
    dirty = true;
  }

  function clear(): void {
    if (model) {
      scene.remove(model);
      disposeTree(model);
    }
    if (grid) {
      scene.remove(grid);
      grid.geometry.dispose();
      (grid.material as Material).dispose();
    }
    model = grid = mixer = null;
    clips = [];
  }

  function show(obj: Object3D, animations: AnimationClip[]): void {
    clear();
    model = obj;
    // Stand it on the floor, centred.
    const box = new Box3().setFromObject(obj);
    if (box.isEmpty()) throw new Error('The model has nothing to draw.');
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    obj.position.sub(new Vector3(center.x, box.min.y, center.z));
    scene.add(obj);
    const r = Math.max(size.length() / 2, 1e-3);
    // Floor grid: a round step that gives about 10 lines across the model.
    const step = 10 ** Math.floor(Math.log10(Math.max(size.x, size.z, r) / 5 || 1));
    const span = Math.ceil((Math.max(size.x, size.z) * 2.4) / step / 2) * 2 * step || 10 * step;
    grid = new GridHelper(span, Math.round(span / step), ph.clone().multiplyScalar(0.8), ph.clone().multiplyScalar(0.3));
    const gm = grid.material as Material;
    gm.transparent = true;
    gm.opacity = 0.55;
    grid.visible = gridBtn.classList.contains('on');
    scene.add(grid);
    camera.near = r / 100;
    camera.far = r * 100;
    camera.updateProjectionMatrix();
    const target = new Vector3(0, size.y / 2, 0);
    home = { pos: target.clone().add(new Vector3(1, 0.55, 1.15).normalize().multiplyScalar(r * 2.6)), target };
    controls.minDistance = r / 50;
    controls.maxDistance = r * 30;
    resetView();
    if (wire) obj.traverse((o) => mats(o).forEach((m) => 'wireframe' in m && ((m as MeshStandardMaterial).wireframe = true)));
    clips = animations;
    animSel.replaceChildren(new Option('NO ANIMATION', '-1'), ...clips.map((c, i) => new Option((c.name || `ANIMATION ${i + 1}`).toUpperCase(), String(i))));
    animSel.hidden = !clips.length;
    if (clips.length) {
      mixer = new AnimationMixer(obj);
      animSel.value = '0';
      playClip(0);
    }
    let tris = 0;
    let meshes = 0;
    obj.traverse((o) => {
      if (!(o as Mesh).isMesh) return;
      meshes++;
      const g = (o as Mesh).geometry;
      tris += g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
    });
    const dims = [size.x, size.y, size.z].map((n) => (n >= 100 ? n.toFixed(0) : n >= 1 ? n.toFixed(2) : n.toPrecision(2))).join(' × ');
    info.textContent = `${kilo(tris)} TRIS · ${meshes} ${meshes === 1 ? 'MESH' : 'MESHES'} · ${dims}${clips.length ? ` · ${clips.length} ANIM` : ''}`;
    msg.hidden = true;
    dirty = true;
  }

  async function load(url: string): Promise<void> {
    const my = ++gen;
    msg.hidden = false;
    msg.textContent = 'Loading model…';
    try {
      const { obj, animations } = await loadAny(url, name);
      if (my !== gen) return disposeTree(obj);
      show(obj, animations);
    } catch (e) {
      if (my !== gen) return;
      clear();
      info.textContent = '';
      msg.hidden = false;
      msg.textContent = `Couldn't load the model. ${e instanceof Error ? e.message : String(e)}`.slice(0, 300);
    }
  }

  fit();
  void load(src);
  return {
    reload: (next) => void load(next),
    destroy: () => {
      gen++;
      ro.disconnect();
      renderer.setAnimationLoop(null);
      clear();
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      wrap.remove();
    },
  };
}

async function loadAny(url: string, name: string): Promise<{ obj: Object3D; animations: AnimationClip[] }> {
  const ext = (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? /\.([a-z0-9]+)(?:[?#]|$)/i.exec(url)?.[1] ?? '').toLowerCase();
  if (ext === 'glb' || ext === 'gltf') {
    const g = await new GLTFLoader().loadAsync(url);
    return { obj: g.scene, animations: g.animations };
  }
  if (ext === 'stl') {
    const geo = await new STLLoader().loadAsync(url);
    geo.computeVertexNormals();
    const colored = !!geo.getAttribute('color');
    const mesh = new Mesh(geo, new MeshStandardMaterial({ color: colored ? 0xffffff : CLAY, vertexColors: colored, roughness: 0.65, metalness: 0.05 }));
    return { obj: new Group().add(mesh), animations: [] };
  }
  if (ext === 'obj') {
    const text = await (await fetch(url)).text();
    const loader = new OBJLoader();
    const lib = /^\s*mtllib\s+(.+?)\s*$/m.exec(text)?.[1];
    if (lib) {
      try {
        const mtl = await new MTLLoader().loadAsync(new URL(lib, new URL(url, location.href)).href);
        mtl.preload();
        loader.setMaterials(mtl);
      } catch {
        /* no .mtl beside it: plain clay */
      }
    }
    const obj = loader.parse(text);
    if (!lib)
      obj.traverse((o) => {
        if ((o as Mesh).isMesh) (o as Mesh).material = new MeshStandardMaterial({ color: CLAY, roughness: 0.65, metalness: 0.05 });
      });
    return { obj, animations: [] };
  }
  throw new Error(`.${ext || '?'} is not a 3D format the canvas reads (.glb .gltf .stl .obj).`);
}

function mats(o: Object3D): Material[] {
  const m = (o as Mesh).material as Material | Material[] | undefined;
  return !m ? [] : Array.isArray(m) ? m : [m];
}

function disposeTree(root: Object3D): void {
  root.traverse((o) => {
    const mesh = o as Mesh;
    mesh.geometry?.dispose();
    for (const m of mats(o)) {
      for (const v of Object.values(m)) if ((v as Texture | null)?.isTexture) (v as Texture).dispose();
      m.dispose();
    }
  });
}

const kilo = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)));
