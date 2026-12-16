import * as THREE from "three";
import { buildTemplate } from "../../shared/templates";
import { emptyDesign, type Design, type Part, type Shape } from "../../shared/types";

/**
 * The hero set: the sunflower centre table, four leaf lounge chairs and a hand-knotted rug.
 *
 * Each chair is one leaf, folded: a leaf-shaped Windsor-style seat (thick teak, legs socketed and
 * wedged from below, H-stretchers), and a leaf-shaped bent-laminate back whose tip curls outward like a
 * leaf opening. The back is upholstered in green cotton velvet over a ply former, with a brass
 * midrib and stitched veins.
 */

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const UP = new THREE.Vector3(0, 1, 0);

/** Half-width of a leaf at s (0 = stalk end, 1 = tip), normalised so the widest point is 1. */
function leafShape(pBase: number, pTip: number) {
  let max = 0;
  for (let i = 1; i < 200; i++) { const s = i / 200; max = Math.max(max, s ** pBase * (1 - s) ** pTip); }
  return (s: number) => (Math.max(0, s) ** pBase * Math.max(0, 1 - s) ** pTip) / max;
}

/** Leaf outline between s0 and s1 as [x, z] points; z runs from 0 (at s0) to (s1 - s0) * length. */
function leafOutline(hw: (s: number) => number, width: number, length: number, s0: number, s1: number, scale = 1, n = 22): [number, number][] {
  const right: [number, number][] = [], left: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const x = Math.max(0.5, (hw(s) * width * scale) / 2);
    const z = (s - s0) * length;
    right.push([x, z]); left.unshift([-x, z]);
  }
  // a pointed tip collapses to one point; drop the duplicate
  if (s1 >= 0.999) left.shift();
  return [...right, ...left];
}

interface Local { id: string; name: string; role: Part["role"]; shape: Shape; pos: THREE.Vector3; q: THREE.Quaternion; material: string; color?: string; joinery?: Part["joinery"] }

const qX = (deg: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), deg * D2R);
const qZ = (deg: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), deg * D2R);

/** One leaf lounge chair in its own frame: seat centred at x = z = 0, front facing +Z. */
function leafChair(): Local[] {
  const out: Local[] = [];
  const TEAK = "teak", VELVET = "velvet", GREEN = "#5d7b4c", VEIN = "#3f5a33";

  // ---- seat: a broad leaf, stalk at the back, soft tip at the front ----
  const seatW = 560, seatD = 520, seatT = 40, seatH = 395, seatTilt = -4; // front edge 4° higher
  const seatLeaf = leafShape(0.42, 0.6);
  const seatQ = qX(seatTilt);
  const seatPts = leafOutline(seatLeaf, seatW, seatD, 0.04, 1, 1).map(([x, z]) => [x, z - seatD / 2] as [number, number]);
  const seatCentre = new THREE.Vector3(0, seatH - seatT / 2, 0);
  out.push({ id: "seat", name: "Leaf seat (solid teak, carved)", role: "seat", shape: { type: "extrusion", profile: { kind: "polygon", points: seatPts }, thickness: seatT, bevel: 6 }, pos: seatCentre, q: seatQ, material: TEAK, joinery: "glued" });
  const cushionT = 48;
  const cushionPts = leafOutline(seatLeaf, seatW, seatD * 0.9, 0.08, 1, 0.88).map(([x, z]) => [x, z - seatD * 0.43] as [number, number]);
  out.push({ id: "seat-cushion", name: "Seat cushion (green velvet)", role: "cushion", shape: { type: "extrusion", profile: { kind: "polygon", points: cushionPts }, thickness: cushionT, bevel: 14 }, pos: seatCentre.clone().add(new THREE.Vector3(0, seatT / 2 + cushionT / 2 - 4, 0).applyQuaternion(seatQ)), q: seatQ, material: VELVET, color: GREEN, joinery: "none" });

  // ---- back: a tall leaf in bent teak laminate whose tip curls outward ----
  const backW = 540, backL = 680, backT = 30;
  const backLeaf = leafShape(0.38, 0.82);
  const splits = [0.07, 0.45, 0.63, 0.8, 1];
  const tilts = [11, 22, 40, 62]; // degrees back from vertical, growing toward the tip
  const seatRearZ = -seatD / 2 + 0.1 * seatD;
  let pivot = new THREE.Vector3(0, seatH - 6 + Math.sin(-seatTilt * D2R) * seatRearZ, seatRearZ + 8);
  const frames: { pivot: THREE.Vector3; up: THREE.Vector3; normal: THREE.Vector3; len: number; tilt: number; s0: number; s1: number }[] = [];
  splits.slice(0, -1).forEach((s0, i) => {
    const s1 = splits[i + 1], t = tilts[i], len = (s1 - s0) * backL;
    const up = new THREE.Vector3(0, Math.cos(t * D2R), -Math.sin(t * D2R));
    const normal = new THREE.Vector3(0, Math.sin(t * D2R), Math.cos(t * D2R));
    frames.push({ pivot: pivot.clone(), up, normal, len, tilt: t, s0, s1 });
    out.push({
      id: `back-${i + 1}`, name: i === 3 ? "Back leaf tip (curls outward)" : `Back leaf, section ${i + 1} (velvet over bent ply)`, role: "backrest",
      shape: { type: "extrusion", profile: { kind: "polygon", points: leafOutline(backLeaf, backW, backL, s0, s1) }, thickness: backT, bevel: 3 },
      pos: pivot.clone(), q: qX(-t).multiply(qX(-90)), material: VELVET, color: GREEN, joinery: "glued",
    });
    pivot = pivot.clone().add(up.clone().multiplyScalar(len));
  });

  // lumbar cushion on the lowest lamination
  {
    const f = frames[0], padT = 42;
    const pts = leafOutline(backLeaf, backW, backL, f.s0 + 0.04, f.s1, 0.84).map(([x, z]) => [x, z + 0.04 * backL] as [number, number]);
    out.push({ id: "back-cushion", name: "Back cushion (green velvet)", role: "cushion", shape: { type: "extrusion", profile: { kind: "polygon", points: pts }, thickness: padT, bevel: 12 }, pos: f.pivot.clone().add(f.normal.clone().multiplyScalar(backT / 2 + padT / 2 - 2)), q: qX(-f.tilt).multiply(qX(-90)), material: VELVET, color: GREEN, joinery: "none" });
  }

  // brass midrib and stitched veins on the upper sections
  frames.slice(1).forEach((f, i) => {
    const isTip = i === 2;
    const len = isTip ? f.len * 0.8 : f.len;
    out.push({ id: `midrib-${i + 1}`, name: "Brass midrib inlay", role: "inlay", shape: { type: "box", size: [9, len, 4], edgeRadius: 1.5 }, pos: f.pivot.clone().add(f.up.clone().multiplyScalar(len / 2)).add(f.normal.clone().multiplyScalar(backT / 2 + 1)), q: qX(-f.tilt), material: "brass", joinery: "glued" });
    if (isTip) return;
    const right = new THREE.Vector3(1, 0, 0);
    for (const at of [0.25, 0.75]) {
      const s = f.s0 + (f.s1 - f.s0) * at;
      const vlen = backLeaf(s) * backW * 0.42 * 0.62;
      for (const sg of [-1, 1]) {
        const ang = 52;
        const dir = f.up.clone().multiplyScalar(Math.cos(ang * D2R)).add(right.clone().multiplyScalar(sg * Math.sin(ang * D2R)));
        const start = f.pivot.clone().add(f.up.clone().multiplyScalar(f.len * at));
        out.push({ id: `vein-${i + 1}-${at * 100}-${sg > 0 ? "r" : "l"}`, name: "Stitched vein (piping)", role: "inlay", shape: { type: "box", size: [6, vlen, 4], edgeRadius: 2 }, pos: start.add(dir.multiplyScalar(vlen / 2)).add(f.normal.clone().multiplyScalar(backT / 2 + 0.5)), q: qX(-f.tilt).multiply(qZ(-sg * ang)), material: VELVET, color: VEIN, joinery: "none" });
      }
    }
  });

  // ---- base: four splayed, tapered legs socketed into the seat, with H-stretchers ----
  const seatBottomAt = (z: number) => seatH - seatT + Math.sin(-seatTilt * D2R) * z;
  const legs: { top: THREE.Vector3; bot: THREE.Vector3; key: string }[] = [];
  for (const [key, s, zSplay] of [["f", 0.74, 50], ["b", 0.26, -70]] as const) {
    const z = -seatD / 2 + s * seatD;
    const x = seatLeaf(s) * seatW * 0.5 * 0.56;
    for (const sx of [-1, 1]) {
      const top = new THREE.Vector3(sx * x, seatBottomAt(z) + 6, z);
      const bot = new THREE.Vector3(sx * (x + 55), 0, z + zSplay);
      legs.push({ top, bot, key: `${key}${sx > 0 ? "r" : "l"}` });
    }
  }
  const strut = (id: string, name: string, a: THREE.Vector3, b: THREE.Vector3, rTop: number, rBot: number, role: Part["role"], joinery: Part["joinery"]) => {
    const d = new THREE.Vector3().subVectors(a, b);
    out.push({ id, name, role, shape: { type: "cylinder", radiusTop: rTop, radiusBottom: rBot, height: d.length(), segments: 28 }, pos: a.clone().add(b).multiplyScalar(0.5), q: new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), material: TEAK, joinery });
  };
  for (const l of legs) strut(`leg-${l.key}`, "Tapered leg (wedged through-tenon)", l.top, l.bot, 17, 12, "leg", "mortise_tenon");
  const at = (key: string, h: number) => { const l = legs.find((g) => g.key === key)!; return l.bot.clone().lerp(l.top, h / l.top.y); };
  const sh = 150;
  strut("stretcher-l", "Side stretcher", at("fl", sh), at("bl", sh), 10, 10, "stretcher", "mortise_tenon");
  strut("stretcher-r", "Side stretcher", at("fr", sh), at("br", sh), 10, 10, "stretcher", "mortise_tenon");
  strut("stretcher-x", "Cross stretcher", at("fl", sh).lerp(at("bl", sh), 0.5), at("fr", sh).lerp(at("br", sh), 0.5), 9, 9, "stretcher", "mortise_tenon");
  return out;
}

function toPart(l: Local, prefix: string, chairQ: THREE.Quaternion, chairPos: THREE.Vector3, lift: number): Part {
  const q = chairQ.clone().multiply(l.q);
  const e = new THREE.Euler().setFromQuaternion(q, "XYZ");
  const p = l.pos.clone().applyQuaternion(chairQ).add(chairPos);
  return {
    id: `${prefix}-${l.id}`, name: l.name, role: l.role, shape: l.shape, material: l.material,
    position: [p.x, p.y + lift, p.z], rotation: [e.x * R2D, e.y * R2D, e.z * R2D],
    ...(l.color ? { color: l.color } : {}), ...(l.joinery ? { joinery: l.joinery } : {}),
  };
}

export function sunflowerSet(opts: { rug?: boolean } = {}): Design {
  const rug = opts.rug ?? true;
  const lift = rug ? 10 : 0;
  const table = buildTemplate("coffee_table", { topShape: "flower", petals: 16, width: 920, height: 420, material: "teak", accentMaterial: "walnut" });
  const parts: Part[] = table.parts.map((p) => ({ ...p, id: `table-${p.id}`, position: [p.position[0], p.position[1] + lift, p.position[2]] }));

  const chair = leafChair();
  const R = 1000; // seat centre from the table centre: ~300 mm of leg room in front of the petals
  const names = ["north", "east", "south", "west"];
  [0, 90, 180, 270].forEach((phi, i) => {
    const pos = new THREE.Vector3(R * Math.sin(phi * D2R), 0, R * Math.cos(phi * D2R));
    const q = new THREE.Quaternion().setFromAxisAngle(UP, (phi + 180) * D2R); // face the table
    for (const l of chair) parts.push(toPart(l, `chair-${names[i]}`, q, pos, lift));
  });

  if (rug) {
    const RW = 2700, RL = 3500;
    parts.push({ id: "rug", name: "Hand-knotted Persian rug", role: "decor", shape: { type: "box", size: [RW, 10, RL], edgeRadius: 3 }, position: [0, 5, 0], material: "rug_persian" });
    for (const s of [-1, 1]) parts.push({ id: `rug-fringe-${s > 0 ? "s" : "n"}`, name: "Rug fringe", role: "decor", shape: { type: "box", size: [RW - 40, 3, 70], edgeRadius: 1 }, position: [0, 1.5, s * (RL / 2 + 33)], material: "linen", color: "#efe5cf" });
  }

  return { ...emptyDesign("Sunflower set", "coffee_table"), notes: "Sunflower centre table with four leaf lounge chairs on a hand-knotted rug.", parts };
}

/** Everything a maker would build (the rug is bought, not made). */
export function builtParts(d: Design): Design {
  return { ...d, parts: d.parts.filter((p) => !p.id.startsWith("rug")) };
}
