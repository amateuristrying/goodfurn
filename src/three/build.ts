import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { CustomMaterial, Part, Shape } from "../../shared/types";
import { getMaterialDef, MATERIAL_MAP } from "../../shared/materials";
import { profilePoints } from "../../shared/geom";
import { texturesFor, textureFromImage } from "./textures";

const MM = 0.001;

/* ----------------------------- geometry ----------------------------- */

const geoCache = new Map<string, THREE.BufferGeometry>();

export function geometryFor(shape: Shape, tileMm: number): THREE.BufferGeometry {
  const key = JSON.stringify(shape) + "|" + tileMm;
  const hit = geoCache.get(key);
  if (hit) return hit;
  let g: THREE.BufferGeometry;
  switch (shape.type) {
    case "box": {
      const [w, h, d] = shape.size.map((v) => Math.max(0.5, v) * MM);
      const r = Math.min((shape.edgeRadius ?? 1.5) * MM, Math.min(w, h, d) / 2 - 1e-5);
      g = r > 0.0002 ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d);
      break;
    }
    case "cylinder": {
      const seg = shape.segments ?? 40;
      g = new THREE.CylinderGeometry(shape.radiusTop * MM, shape.radiusBottom * MM, shape.height * MM, seg, 1);
      if (seg <= 8) { g = g.toNonIndexed(); g.computeVertexNormals(); }
      break;
    }
    case "extrusion": {
      const t = shape.thickness * MM;
      const b = Math.min((shape.bevel ?? 2) * MM, t / 3);
      const toShape = (pts: [number, number][]) => new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x * MM, -z * MM)));
      const s = toShape(profilePoints(shape.profile, 192));
      if (shape.profile.kind === "ring") {
        const inner = profilePoints({ kind: "circle", r: Math.min(shape.profile.rInner, shape.profile.rOuter * 0.98) }, 160).reverse();
        s.holes.push(new THREE.Path(inner.map(([x, z]) => new THREE.Vector2(x * MM, -z * MM))));
      }
      g = new THREE.ExtrudeGeometry(s, {
        depth: Math.max(0.0002, t - 2 * b), bevelEnabled: b > 0.0001, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3, curveSegments: 48,
      });
      g.rotateX(-Math.PI / 2);
      g.translate(0, -(t - 2 * b) / 2, 0);
      g.computeVertexNormals();
      break;
    }
    case "lathe": {
      const pts = shape.points.map(([r, y]) => new THREE.Vector2(Math.max(0, r) * MM, y * MM));
      g = new THREE.LatheGeometry(pts, 48);
      break;
    }
    case "torus":
      g = new THREE.TorusGeometry(shape.radius * MM, shape.tube * MM, 20, 72, ((shape.arc ?? 360) * Math.PI) / 180);
      g.rotateX(-Math.PI / 2);
      break;
    case "sphere":
      g = new THREE.SphereGeometry(shape.radius * MM, 40, 24);
      break;
  }
  applyBoxUV(g, tileMm * MM);
  g.computeBoundingSphere();
  geoCache.set(key, g);
  if (geoCache.size > 800) geoCache.delete(geoCache.keys().next().value!);
  return g;
}

/**
 * Tri-planar style UVs so textures keep real-world scale and the grain follows the longest axis.
 * tile <= 0 means "fit": the texture is stretched once over the part (rugs and other printed pieces).
 */
function applyBoxUV(g: THREE.BufferGeometry, tile: number) {
  g.computeBoundingBox();
  const bb = g.boundingBox!;
  const size = [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z];
  const lo = [bb.min.x, bb.min.y, bb.min.z];
  const fit = tile <= 0;
  const grain = size.indexOf(Math.max(...size));
  const pos = g.attributes.position, nor = g.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  const p = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    p[0] = pos.getX(i); p[1] = pos.getY(i); p[2] = pos.getZ(i);
    const n = [Math.abs(nor.getX(i)), Math.abs(nor.getY(i)), Math.abs(nor.getZ(i))];
    const dom = n[0] > n[1] && n[0] > n[2] ? 0 : n[1] > n[2] ? 1 : 2;
    const plane = [0, 1, 2].filter((k) => k !== dom);
    let ua = plane[0], va = plane[1];
    if (plane.includes(grain)) { ua = grain; va = plane.find((k) => k !== grain)!; }
    if (fit) {
      uv[i * 2] = (p[ua] - lo[ua]) / Math.max(1e-6, size[ua]);
      uv[i * 2 + 1] = (p[va] - lo[va]) / Math.max(1e-6, size[va]);
    } else {
      uv[i * 2] = p[ua] / tile + 0.37;
      uv[i * 2 + 1] = p[va] / tile + 0.21;
    }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

/* ----------------------------- materials ----------------------------- */

const matCache = new Map<string, THREE.Material>();
let customRegistry: Record<string, CustomMaterial> = {};
export function setCustomMaterials(c: Record<string, CustomMaterial>) { customRegistry = c; }

export function tileFor(materialId: string): number {
  if (materialId.startsWith("custom:")) return customRegistry[materialId]?.tileMm ?? 600;
  return MATERIAL_MAP[materialId]?.tileMm ?? 900;
}

export function materialFor(materialId: string, color?: string): THREE.Material {
  const key = `${materialId}|${color ?? ""}`;
  const hit = matCache.get(key);
  if (hit) return hit;
  let mat: THREE.MeshPhysicalMaterial;
  if (materialId.startsWith("custom:")) {
    const c = customRegistry[materialId];
    mat = new THREE.MeshPhysicalMaterial({ map: c ? textureFromImage(c.dataUrl) : null, roughness: 0.55, clearcoat: 0.1, color: color ?? "#ffffff" });
  } else {
    const m = getMaterialDef(materialId);
    const tex = texturesFor(m, color);
    mat = new THREE.MeshPhysicalMaterial({
      color: tex ? "#ffffff" : color ?? m.base,
      map: tex?.map ?? null,
      // roughness maps hold absolute values, and three multiplies them by .roughness
      roughness: tex?.rough ? 1 : m.roughness,
      roughnessMap: tex?.rough ?? null,
      metalness: m.metalness ?? 0,
      clearcoat: m.clearcoat ?? 0,
      clearcoatRoughness: 0.35,
      envMapIntensity: 1,
    });
    if (tex?.bump) { mat.bumpMap = tex.bump; mat.bumpScale = m.pattern === "rug" ? 1.4 : m.stock === "fabric" ? 2.2 : 0.6; }
    if (m.pattern === "rug") { mat.clearcoat = 0; mat.roughness = 1; mat.envMapIntensity = 0.35; mat.specularIntensity = 0.1; mat.color = new THREE.Color("#d2cbc8"); } // low, dry wool pile: no clearcoat, almost no specular
    if (m.stock === "fabric" && m.pattern !== "rug") { mat.sheen = 1; mat.sheenRoughness = 0.6; mat.sheenColor = new THREE.Color(color ?? m.light); mat.clearcoat = 0; }
    if (m.pattern === "cane" && tex?.alpha) { mat.alphaMap = tex.alpha; mat.alphaTest = 0.5; mat.side = THREE.DoubleSide; }
    if (m.pattern === "glass") {
      mat.map = null; mat.color = new THREE.Color(m.base); mat.transmission = 1; mat.thickness = 0.01; mat.ior = 1.5;
      mat.roughness = m.roughness; mat.transparent = true; mat.opacity = 1; mat.specularIntensity = 1;
      if (m.id === "glass_smoked") { mat.attenuationColor = new THREE.Color("#5a4a3c"); mat.attenuationDistance = 0.02; }
    }
    if (m.pattern === "mirror") { mat.map = null; mat.color = new THREE.Color("#e8ecef"); mat.metalness = 1; mat.roughness = 0.02; }
  }
  matCache.set(key, mat);
  return mat;
}

export function partMeters(p: Part) {
  return {
    position: new THREE.Vector3(p.position[0] * MM, p.position[1] * MM, p.position[2] * MM),
    rotation: new THREE.Euler(...((p.rotation ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180) as [number, number, number]), "XYZ"),
  };
}
