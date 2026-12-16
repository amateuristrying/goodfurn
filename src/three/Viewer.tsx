import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows, Environment, Grid, Html, Lightformer, Line, OrbitControls } from "@react-three/drei";
import { EffectComposer, N8AO, SMAA, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { memo, useEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import type { Design, Part } from "../../shared/types";
import { designAABB } from "../../shared/geom";
import { geometryFor, materialFor, partMeters, tileFor } from "./build";

const MM = 0.001;
const easeOutBack = (t: number) => { const c1 = 1.4, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

export interface ViewerProps {
  design: Design;
  selected?: string[];
  onSelect?: (id: string | null, additive: boolean) => void;
  env?: "grid" | "studio";
  doorsOpen?: boolean;
  showDims?: boolean;
  post?: boolean;
  autoRotate?: boolean;
  interactive?: boolean;
  fitNonce?: number;
  /** Camera framing: < 1 moves closer than the default auto-fit, > 1 further away. */
  fitScale?: number;
  /** Direction the camera looks from, relative to the piece's centre. */
  viewDir?: [number, number, number];
  materialsVersion?: number;
  children?: ReactNode;
}

/* -------------------------------- part -------------------------------- */

const PartMesh = memo(function PartMesh({ part, spawnAt, selected, open, onSelect, interactive, mv }: {
  part: Part; spawnAt: number; selected: boolean; open: boolean; interactive: boolean; mv: number;
  onSelect?: (id: string | null, additive: boolean) => void;
}) {
  const outer = useRef<THREE.Group>(null!);
  const mesh = useRef<THREE.Mesh>(null!);
  const openT = useRef(0);
  const geom = useMemo(() => geometryFor(part.shape, tileFor(part.material)), [part.shape, part.material, mv]);
  const baseMat = useMemo(() => materialFor(part.material, part.color), [part.material, part.color, mv]);
  const mat = useMemo(() => {
    if (!selected) return baseMat;
    const m = (baseMat as THREE.MeshPhysicalMaterial).clone();
    m.emissive = new THREE.Color("#2f6fed");
    m.emissiveIntensity = 0.22;
    return m;
  }, [baseMat, selected]);
  const edges = useMemo(() => (selected ? new THREE.EdgesGeometry(geom, 20) : null), [geom, selected]);
  useEffect(() => () => { if (mat !== baseMat) mat.dispose(); edges?.dispose(); }, [mat, baseMat, edges]);
  const { position, rotation } = useMemo(() => partMeters(part), [part.position, part.rotation]);

  useFrame((_, dt) => {
    const now = performance.now();
    // build-in animation
    const t = Math.min(1, Math.max(0, (now - spawnAt) / 520));
    const s = t >= 1 ? 1 : Math.max(0.001, easeOutBack(t));
    const m = mesh.current;
    m.scale.setScalar(s);
    m.position.set(position.x, position.y + (1 - Math.min(1, t * 1.4)) * 0.18, position.z);
    m.visible = now >= spawnAt;
    // doors / drawers
    const target = open && part.motion ? 1 : 0;
    openT.current += (target - openT.current) * Math.min(1, dt * 5);
    const o = outer.current;
    o.matrix.identity();
    if (part.motion && openT.current > 0.001) {
      if (part.motion.type === "slide") {
        o.matrix.makeTranslation(part.motion.offset[0] * MM * openT.current, part.motion.offset[1] * MM * openT.current, part.motion.offset[2] * MM * openT.current);
      } else {
        const p = new THREE.Vector3(...part.motion.pivot).multiplyScalar(MM);
        const axis = new THREE.Vector3(part.motion.axis === "x" ? 1 : 0, part.motion.axis === "y" ? 1 : 0, part.motion.axis === "z" ? 1 : 0);
        const a = (part.motion.angle * Math.PI) / 180 * openT.current;
        o.matrix.makeTranslation(p.x, p.y, p.z)
          .multiply(new THREE.Matrix4().makeRotationAxis(axis, a))
          .multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
      }
    }
    o.matrixWorldNeedsUpdate = true;
  });

  const click = (e: ThreeEvent<MouseEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    onSelect?.(part.id, e.shiftKey || e.metaKey);
  };

  return (
    <group ref={outer} matrixAutoUpdate={false}>
      <mesh ref={mesh} geometry={geom} material={mat} rotation={rotation} castShadow receiveShadow onClick={click} visible={false}>
        {edges && (
          <lineSegments geometry={edges} renderOrder={2}>
            <lineBasicMaterial color="#2f6fed" transparent opacity={0.9} depthTest={false} />
          </lineSegments>
        )}
      </mesh>
    </group>
  );
});

/* ------------------------------ furniture ------------------------------ */

function Furniture({ design, selected = [], onSelect, doorsOpen = false, interactive = true, mv = 0 }: {
  design: Design; selected?: string[]; onSelect?: ViewerProps["onSelect"]; doorsOpen?: boolean; interactive?: boolean; mv?: number;
}) {
  // Each newly-seen part gets a staggered spawn time so the piece visibly "builds".
  const spawn = useRef(new Map<string, number>());
  const lastBatch = useRef(0);
  const times = useMemo(() => {
    const now = performance.now();
    const fresh = design.parts.filter((p) => !spawn.current.has(p.id));
    const firstBuild = spawn.current.size === 0;
    const step = Math.min(90, 2600 / Math.max(1, fresh.length));
    const start = Math.max(now, lastBatch.current);
    fresh.forEach((p, i) => spawn.current.set(p.id, start + (firstBuild && !interactive ? 300 : 0) + i * step));
    if (fresh.length) lastBatch.current = start + fresh.length * step;
    const live = new Set(design.parts.map((p) => p.id));
    for (const id of [...spawn.current.keys()]) if (!live.has(id)) spawn.current.delete(id);
    return new Map(spawn.current);
  }, [design.parts, interactive]);
  const sel = useMemo(() => new Set(selected), [selected]);
  return (
    <group>
      {design.parts.map((p) => (
        <PartMesh key={p.id} part={p} spawnAt={times.get(p.id) ?? 0} selected={sel.has(p.id)} open={doorsOpen} onSelect={onSelect} interactive={interactive} mv={mv} />
      ))}
    </group>
  );
}

/* ------------------------------ camera rig ------------------------------ */

function CameraRig({ design, fitNonce = 0, autoRotate, interactive = true, fitScale = 1, viewDir }: { design: Design; fitNonce?: number; autoRotate?: boolean; interactive?: boolean; fitScale?: number; viewDir?: [number, number, number] }) {
  const { camera, controls, size } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: any; size: { width: number; height: number } };
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3; until: number } | null>(null);
  const box = designAABB(design);
  const key = box ? [box.min, box.max].flat().map((v) => Math.round(v / 50)).join(",") : "empty";
  useEffect(() => {
    if (!box) return;
    const c = new THREE.Vector3((box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, (box.min[2] + box.max[2]) / 2).multiplyScalar(MM);
    const dims = [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]].map((v) => v * MM);
    const radius = Math.max(0.25, Math.hypot(...dims) / 2);
    const fov = (camera.fov * Math.PI) / 180;
    const aspect = size.width / Math.max(1, size.height);
    const dist = (radius / Math.sin(fov / 2)) * (aspect < 1 ? 1.4 / aspect : 1.3) * fitScale;
    const dir = new THREE.Vector3(...(viewDir ?? [0.62, 0.42, 1])).normalize();
    goal.current = { pos: c.clone().add(dir.multiplyScalar(dist)), target: c, until: performance.now() + 1100 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, fitNonce, size.width, size.height, fitScale]);
  useFrame((_, dt) => {
    const g = goal.current;
    if (!g || !controls) return;
    if (performance.now() > g.until) { goal.current = null; return; }
    const k = Math.min(1, dt * 4.5);
    camera.position.lerp(g.pos, k);
    controls.target.lerp(g.target, k);
    controls.update();
  });
  return <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={0.3} maxDistance={18} maxPolarAngle={Math.PI * 0.495} autoRotate={autoRotate} autoRotateSpeed={0.7} enableZoom={interactive} enablePan={interactive} />;
}

/* ------------------------------ dimensions ------------------------------ */

function Dimensions({ design }: { design: Design }) {
  const box = designAABB(design);
  if (!box || !design.parts.length) return null;
  const [x0, y0, z0] = box.min.map((v) => v * MM), [x1, y1, z1] = box.max.map((v) => v * MM);
  const off = 0.06;
  const lbl = (mm: number) => `${Math.round(mm)} mm`;
  const col = "#3b6fd8";
  const Tag = ({ p, t }: { p: [number, number, number]; t: string }) => (
    <Html position={p} center zIndexRange={[5, 0]} style={{ pointerEvents: "none" }}>
      <div className="dim-tag">{t}</div>
    </Html>
  );
  return (
    <group>
      <Line points={[[x0, 0.002, z1 + off], [x1, 0.002, z1 + off]]} color={col} lineWidth={1.2} />
      <Line points={[[x0, 0.002, z1 + off - 0.02], [x0, 0.002, z1 + off + 0.02]]} color={col} lineWidth={1.2} />
      <Line points={[[x1, 0.002, z1 + off - 0.02], [x1, 0.002, z1 + off + 0.02]]} color={col} lineWidth={1.2} />
      <Tag p={[(x0 + x1) / 2, 0.002, z1 + off + 0.04]} t={lbl((x1 - x0) / MM)} />
      <Line points={[[x1 + off, y0, z1], [x1 + off, y1, z1]]} color={col} lineWidth={1.2} />
      <Tag p={[x1 + off + 0.05, (y0 + y1) / 2, z1]} t={lbl((y1 - y0) / MM)} />
      <Line points={[[x1 + off, 0.002, z0], [x1 + off, 0.002, z1]]} color={col} lineWidth={1.2} />
      <Tag p={[x1 + off + 0.06, 0.002, (z0 + z1) / 2]} t={lbl((z1 - z0) / MM)} />
    </group>
  );
}

/* ------------------------------ stage ------------------------------ */

function Stage({ env }: { env: "grid" | "studio" }) {
  const { scene } = useThree();
  useEffect(() => {
    // Backgrounds pass through the (neutral) tone mapper too, so they're set a touch brighter than the target.
    const bg = env === "grid" ? new THREE.Color(1.1, 1.1, 1.08) : new THREE.Color(0.86, 0.78, 0.68);
    scene.background = bg;
    scene.fog = env === "studio" ? new THREE.Fog(bg, 7, 16) : new THREE.Fog(bg, 12, 26);
  }, [env, scene]);
  return (
    <>
      <ambientLight intensity={0.15} />
      <directionalLight
        position={[2.6, 4.2, 2.4]} intensity={2.1} castShadow color="#fff6ea"
        shadow-mapSize={[2048, 2048]} shadow-bias={-0.0002} shadow-normalBias={0.02}
        shadow-camera-left={-3} shadow-camera-right={3} shadow-camera-top={3} shadow-camera-bottom={-3} shadow-camera-far={12} shadow-radius={6}
      />
      <Environment resolution={256} frames={1}>
        {/* a soft room so metals and lacquer have something to reflect */}
        <mesh scale={40}>
          <sphereGeometry args={[1, 32, 16]} />
          <meshBasicMaterial side={THREE.BackSide} color={env === "grid" ? "#d2cec8" : "#c9bfb2"} />
        </mesh>
        <mesh position={[0, -3, 0]} rotation-x={-Math.PI / 2} scale={60}>
          <planeGeometry />
          <meshBasicMaterial color="#8d867c" />
        </mesh>
        <Lightformer form="rect" intensity={2.4} position={[0, 5, 0]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} color="#fffaf2" />
        <Lightformer form="rect" intensity={1.6} position={[-5, 2, 1]} rotation-y={Math.PI / 2} scale={[6, 3, 1]} color="#f2f5ff" />
        <Lightformer form="rect" intensity={1.2} position={[5, 1.5, -1]} rotation-y={-Math.PI / 2} scale={[6, 2.5, 1]} color="#fff1e0" />
        <Lightformer form="rect" intensity={0.8} position={[0, 1.5, 6]} scale={[10, 3, 1]} color="#ffffff" />
        <Lightformer form="ring" intensity={1.5} position={[2, 3, -4]} scale={1.5} color="#ffffff" />
      </Environment>
      {env === "grid" ? (
        <>
          <Grid position={[0, -0.0005, 0]} args={[40, 40]} cellSize={0.1} cellThickness={0.6} cellColor="#d7dbe1" sectionSize={1} sectionThickness={1} sectionColor="#9fb6d9" fadeDistance={22} fadeStrength={1.4} infiniteGrid followCamera={false} />
          <mesh rotation-x={-Math.PI / 2} position={[0, 0, 0]} receiveShadow>
            <planeGeometry args={[30, 30]} />
            <shadowMaterial transparent opacity={0.16} />
          </mesh>
        </>
      ) : (
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.001, 0]} receiveShadow>
          <planeGeometry args={[60, 60]} />
          <meshStandardMaterial color={new THREE.Color(0.8, 0.72, 0.62)} roughness={0.95} />
        </mesh>
      )}
      <ContactShadows position={[0, 0.0008, 0]} opacity={env === "grid" ? 0.42 : 0.55} scale={8} blur={2.4} far={1.2} resolution={1024} color="#2a2016" />
    </>
  );
}

/* ------------------------------ viewer ------------------------------ */

export default function Viewer(props: ViewerProps) {
  const { design, env = "grid", post = true, interactive = true } = props;
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [2.2, 1.6, 3], fov: 35, near: 0.02, far: 60 }}
      gl={{ antialias: false, preserveDrawingBuffer: true, toneMapping: THREE.NoToneMapping }}
      onPointerMissed={(e) => interactive && e.type === "click" && props.onSelect?.(null, false)}
    >
      <Stage env={env} />
      <Furniture design={design} selected={props.selected} onSelect={props.onSelect} doorsOpen={props.doorsOpen} interactive={interactive} mv={props.materialsVersion} />
      {props.showDims && <Dimensions design={design} />}
      <CameraRig design={design} fitNonce={props.fitNonce} autoRotate={props.autoRotate} interactive={interactive} fitScale={props.fitScale} viewDir={props.viewDir} />
      {props.children}
      {post ? (
        <EffectComposer multisampling={0} enableNormalPass={false}>
          <N8AO halfRes aoRadius={0.09} intensity={1.6} distanceFalloff={0.25} color="#1d140c" />
          <SMAA />
          <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        </EffectComposer>
      ) : (
        <ToneMappingFallback />
      )}
    </Canvas>
  );
}

function ToneMappingFallback() {
  const { gl } = useThree();
  useEffect(() => { gl.toneMapping = THREE.NeutralToneMapping; return () => { gl.toneMapping = THREE.NoToneMapping; }; }, [gl]);
  return null;
}
