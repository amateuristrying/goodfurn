import type { Design, Part, Profile, Shape, Vec3 } from "./types";

const TAU = Math.PI * 2;

/** Outline of a profile as [x, z] points (counter-clockwise). Rings return the outer loop. */
export function profilePoints(p: Profile, segments = 160): [number, number][] {
  const pts: [number, number][] = [];
  switch (p.kind) {
    case "rect": {
      const r = Math.min(p.radius ?? 0, p.w / 2, p.d / 2);
      const hw = p.w / 2, hd = p.d / 2;
      if (r <= 0.01) return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
      const corners: [number, number, number][] = [
        [hw - r, -hd + r, -Math.PI / 2], [hw - r, hd - r, 0], [-hw + r, hd - r, Math.PI / 2], [-hw + r, -hd + r, Math.PI],
      ];
      const steps = 10;
      for (const [cx, cz, a0] of corners)
        for (let i = 0; i <= steps; i++) {
          const a = a0 + (i / steps) * (Math.PI / 2);
          pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
        }
      return pts;
    }
    case "circle":
      for (let i = 0; i < segments; i++) { const a = (i / segments) * TAU; pts.push([Math.cos(a) * p.r, Math.sin(a) * p.r]); }
      return pts;
    case "ring":
      for (let i = 0; i < segments; i++) { const a = (i / segments) * TAU; pts.push([Math.cos(a) * p.rOuter, Math.sin(a) * p.rOuter]); }
      return pts;
    case "ellipse":
      for (let i = 0; i < segments; i++) { const a = (i / segments) * TAU; pts.push([Math.cos(a) * p.rx, Math.sin(a) * p.rz]); }
      return pts;
    case "superellipse": {
      const e = 2 / p.n;
      for (let i = 0; i < segments; i++) {
        const a = (i / segments) * TAU, c = Math.cos(a), s = Math.sin(a);
        pts.push([Math.sign(c) * Math.abs(c) ** e * p.rx, Math.sign(s) * Math.abs(s) ** e * p.rz]);
      }
      return pts;
    }
    case "flower": {
      const n = Math.max(segments, p.petals * 24);
      const round = p.roundness ?? 0.6;
      const exp = 0.35 + (1 - round) * 2.2; // smaller exponent = fatter petals
      const rIn = Math.min(p.rInner, p.rOuter), rOut = Math.max(p.rInner, p.rOuter);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const k = Math.abs(Math.cos((p.petals * a) / 2)) ** exp;
        const r = rIn + (rOut - rIn) * k;
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      return pts;
    }
    case "polygon":
      return p.points.map(([x, z]) => [x, z]);
  }
}

export function polygonArea(pts: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
    a += x1 * z2 - x2 * z1;
  }
  return Math.abs(a / 2);
}

export function polygonPerimeter(pts: [number, number][]): number {
  let l = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, z1] = pts[i], [x2, z2] = pts[(i + 1) % pts.length];
    l += Math.hypot(x2 - x1, z2 - z1);
  }
  return l;
}

export function profileArea(p: Profile): number {
  if (p.kind === "ring") return Math.PI * (p.rOuter ** 2 - Math.min(p.rInner, p.rOuter * 0.99) ** 2);
  return polygonArea(profilePoints(p));
}
export function profilePerimeter(p: Profile): number {
  if (p.kind === "ring") return TAU * (p.rOuter + p.rInner);
  return polygonPerimeter(profilePoints(p));
}
export function isCurvedProfile(p: Profile): boolean {
  return !(p.kind === "rect" && (p.radius ?? 0) < 5);
}

/** Local axis-aligned bounds of a shape relative to the part position: [min, max]. */
export function shapeBounds(s: Shape): [Vec3, Vec3] {
  switch (s.type) {
    case "box": { const [w, h, d] = s.size; return [[-w / 2, -h / 2, -d / 2], [w / 2, h / 2, d / 2]]; }
    case "cylinder": { const r = Math.max(s.radiusTop, s.radiusBottom); return [[-r, -s.height / 2, -r], [r, s.height / 2, r]]; }
    case "extrusion": {
      const pts = profilePoints(s.profile, 64);
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
      return [[minX, -s.thickness / 2, minZ], [maxX, s.thickness / 2, maxZ]];
    }
    case "lathe": {
      const r = Math.max(...s.points.map((p) => p[0]));
      const ys = s.points.map((p) => p[1]);
      return [[-r, Math.min(...ys), -r], [r, Math.max(...ys), r]];
    }
    case "torus": { const R = s.radius + s.tube; return [[-R, -s.tube, -R], [R, s.tube, R]]; }
    case "sphere": return [[-s.radius, -s.radius, -s.radius], [s.radius, s.radius, s.radius]];
  }
}

const D2R = Math.PI / 180;
export function rotateVec([x, y, z]: Vec3, rot?: Vec3): Vec3 {
  if (!rot || (rot[0] === 0 && rot[1] === 0 && rot[2] === 0)) return [x, y, z];
  // three.js Euler order XYZ: v' = Rx * Ry * Rz * v
  const [a, b, c] = rot.map((r) => r * D2R);
  // Rz
  let x1 = x * Math.cos(c) - y * Math.sin(c), y1 = x * Math.sin(c) + y * Math.cos(c), z1 = z;
  // Ry
  const x2 = x1 * Math.cos(b) + z1 * Math.sin(b), z2 = -x1 * Math.sin(b) + z1 * Math.cos(b), y2 = y1;
  // Rx
  const y3 = y2 * Math.cos(a) - z2 * Math.sin(a), z3 = y2 * Math.sin(a) + z2 * Math.cos(a);
  return [x2, y3, z3];
}

export interface AABB { min: Vec3; max: Vec3 }

export function partAABB(p: Part): AABB {
  const [lo, hi] = shapeBounds(p.shape);
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    const c: Vec3 = [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]];
    const r = rotateVec(c, p.rotation);
    for (let k = 0; k < 3; k++) {
      const v = r[k] + p.position[k];
      min[k] = Math.min(min[k], v); max[k] = Math.max(max[k], v);
    }
  }
  return { min, max };
}

export function designAABB(d: Design): AABB | null {
  if (!d.parts.length) return null;
  const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const p of d.parts) {
    const b = partAABB(p);
    for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], b.min[k]); max[k] = Math.max(max[k], b.max[k]); }
  }
  return { min, max };
}

export function aabbGap(a: AABB, b: AABB): number {
  let g = 0;
  for (let k = 0; k < 3; k++) {
    const d = Math.max(a.min[k] - b.max[k], b.min[k] - a.max[k], 0);
    g = Math.max(g, d);
  }
  return g;
}

/* ---------- physical quantities (mm based) ---------- */

export function shapeVolume(s: Shape): number {
  switch (s.type) {
    case "box": return s.size[0] * s.size[1] * s.size[2];
    case "cylinder": { const a = s.radiusTop, b = s.radiusBottom; return (Math.PI / 3) * s.height * (a * a + a * b + b * b); }
    case "extrusion": return profileArea(s.profile) * s.thickness;
    case "lathe": {
      let v = 0;
      for (let i = 0; i < s.points.length - 1; i++) {
        const [r1, y1] = s.points[i], [r2, y2] = s.points[i + 1];
        v += (Math.PI / 3) * Math.abs(y2 - y1) * (r1 * r1 + r1 * r2 + r2 * r2);
      }
      return v;
    }
    case "torus": return 2 * Math.PI * Math.PI * s.radius * s.tube * s.tube * ((s.arc ?? 360) / 360);
    case "sphere": return (4 / 3) * Math.PI * s.radius ** 3;
  }
}

export function shapeSurface(s: Shape): number {
  switch (s.type) {
    case "box": { const [w, h, d] = s.size; return 2 * (w * h + w * d + h * d); }
    case "cylinder": {
      const a = s.radiusTop, b = s.radiusBottom, sl = Math.hypot(s.height, a - b);
      return Math.PI * (a + b) * sl + Math.PI * (a * a + b * b);
    }
    case "extrusion": return 2 * profileArea(s.profile) + profilePerimeter(s.profile) * s.thickness;
    case "lathe": {
      let A = 0;
      for (let i = 0; i < s.points.length - 1; i++) {
        const [r1, y1] = s.points[i], [r2, y2] = s.points[i + 1];
        A += Math.PI * (r1 + r2) * Math.hypot(y2 - y1, r2 - r1);
      }
      return A;
    }
    case "torus": return 4 * Math.PI * Math.PI * s.radius * s.tube * ((s.arc ?? 360) / 360);
    case "sphere": return 4 * Math.PI * s.radius ** 2;
  }
}

/** Overall stock dimensions as [length, width, thickness], longest first. */
export function stockDims(s: Shape): [number, number, number] {
  const [lo, hi] = shapeBounds(s);
  const d = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]].sort((a, b) => b - a);
  return [d[0], d[1], d[2]];
}

export const fmt = (mm: number) => `${Math.round(mm)}`;
