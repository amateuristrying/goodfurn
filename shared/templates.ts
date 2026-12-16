import type { Part, Profile, Role, Vec3, Joinery, Motion } from "./types";
import { getMaterialDef } from "./materials";

/**
 * Parametric generators for realistic, buildable furniture.
 * Every generator follows standard workshop conventions so the first draft is
 * something a cabinet maker would recognise: 18 mm carcass board, 6 mm grooved backs,
 * full-overlay doors with 2 mm reveals, 22 mm aprons with mortise & tenon joints, etc.
 */

export const TEMPLATE_NAMES = [
  "wardrobe", "bookshelf", "sideboard", "nightstand", "tv_unit",
  "dining_table", "coffee_table", "side_table", "desk",
  "chair", "stool", "bench", "bed", "sofa",
] as const;
export type TemplateName = (typeof TEMPLATE_NAMES)[number];

export interface TemplateParams {
  width?: number; height?: number; depth?: number;
  material?: string; secondaryMaterial?: string; accentMaterial?: string;
  color?: string;
  // cabinets
  compartments?: number; dividerPositions?: number[]; shelves?: number | number[];
  doors?: "none" | "auto" | "single" | "pair"; drawers?: number; drawerCompartment?: number | "all";
  handle?: "bar" | "knob" | "profile" | "recessed" | "none"; handlePosition?: "top" | "center" | "bottom";
  hangingRail?: boolean; base?: "plinth" | "legs" | "none" | "four_legs" | "pedestal" | "trestle" | "sled" | "tripod";
  legHeight?: number; back?: boolean; boardThickness?: number;
  // tables
  topShape?: "rect" | "rounded_rect" | "round" | "oval" | "flower" | "superellipse" | "hexagon";
  topThickness?: number; petals?: number; petalDepth?: number; petalRoundness?: number;
  legStyle?: "square" | "tapered" | "round" | "turned" | "splayed" | "faceted";
  legSize?: number; aprons?: boolean; lowerShelf?: boolean; inlay?: boolean;
  pedestalFoot?: "disc" | "cross" | "leaf";
  // seating & beds
  seatHeight?: number; seatMaterial?: string; backStyle?: "slats" | "spindles" | "panel" | "upholstered";
  arms?: boolean; mattressWidth?: number; mattressLength?: number; headboardHeight?: number;
  cushions?: number;
}

export interface TemplateResult { name: string; category: string; parts: Part[]; params: TemplateParams }

type Extra = Partial<Pick<Part, "rotation" | "color" | "joinery" | "motion">>;

function mk(id: string, name: string, role: Role, shape: Part["shape"], position: Vec3, material: string, extra: Extra = {}): Part {
  const p: Part = { id, name, role, shape, position: position.map(r1) as Vec3, material };
  if (extra.rotation && extra.rotation.some((v) => v !== 0)) p.rotation = extra.rotation;
  if (extra.color) p.color = extra.color;
  if (extra.joinery) p.joinery = extra.joinery;
  if (extra.motion) p.motion = extra.motion;
  return p;
}
const r1 = (v: number) => Math.round(v * 10) / 10;
const box = (id: string, name: string, role: Role, size: Vec3, pos: Vec3, mat: string, extra: Extra = {}, edgeRadius?: number) =>
  mk(id, name, role, { type: "box", size: size.map(r1) as Vec3, ...(edgeRadius !== undefined ? { edgeRadius } : {}) }, pos, mat, extra);

const isSheet = (m: string) => getMaterialDef(m).stock === "sheet";

/* ======================================================================
 * Cabinets: wardrobe, bookshelf, sideboard, nightstand, tv unit
 * ==================================================================== */

interface CabDefaults { W: number; H: number; D: number; base: "plinth" | "legs" | "none"; doors: "none" | "auto"; rail: boolean; drawers: number; shelvesDefault: (h: number) => number; legH: number }

const CAB: Record<string, CabDefaults> = {
  wardrobe: { W: 1200, H: 2100, D: 600, base: "plinth", doors: "auto", rail: true, drawers: 0, shelvesDefault: () => 0, legH: 0 },
  bookshelf: { W: 900, H: 1800, D: 320, base: "plinth", doors: "none", rail: false, drawers: 0, shelvesDefault: (h) => Math.max(1, Math.floor(h / 340) - 1), legH: 0 },
  sideboard: { W: 1600, H: 780, D: 450, base: "legs", doors: "auto", rail: false, drawers: 0, shelvesDefault: () => 1, legH: 160 },
  nightstand: { W: 480, H: 560, D: 400, base: "legs", doors: "none", rail: false, drawers: 2, shelvesDefault: () => 0, legH: 140 },
  tv_unit: { W: 1800, H: 480, D: 420, base: "legs", doors: "auto", rail: false, drawers: 0, shelvesDefault: () => 0, legH: 120 },
};

function cabinet(kind: TemplateName, p: TemplateParams): TemplateResult {
  const d = CAB[kind];
  const W = p.width ?? d.W, H = p.height ?? d.H, D = p.depth ?? d.D;
  const mat = p.material ?? "oak_veneer_ply";
  const front = p.secondaryMaterial ?? mat;
  const hw = p.accentMaterial ?? "aluminium";
  const t = p.boardThickness ?? 18;
  const base = (p.base === "plinth" || p.base === "legs" || p.base === "none") ? p.base : d.base;
  const plinthH = base === "plinth" ? 80 : 0;
  const legH = base === "legs" ? (p.legHeight ?? d.legH) : 0;
  const y0 = plinthH + legH; // underside of carcass
  const parts: Part[] = [];
  const carcH = H - y0;
  const solid = !isSheet(mat);
  const joint: Joinery = solid ? "dovetail" : "confirmat_screw";

  // carcass
  parts.push(box("side-l", "Left side panel", "side_panel", [t, carcH, D], [-W / 2 + t / 2, y0 + carcH / 2, 0], mat, { joinery: joint }));
  parts.push(box("side-r", "Right side panel", "side_panel", [t, carcH, D], [W / 2 - t / 2, y0 + carcH / 2, 0], mat, { joinery: joint }));
  parts.push(box("top", "Top panel", "top_panel", [W - 2 * t, t, D], [0, H - t / 2, 0], mat, { joinery: joint }));
  parts.push(box("bottom", "Bottom panel", "bottom_panel", [W - 2 * t, t, D], [0, y0 + t / 2, 0], mat, { joinery: joint }));
  if (p.back !== false) {
    parts.push(box("back", "Back panel (6 mm, grooved)", "back_panel", [W - 2 * t + 12, carcH - 2 * t + 12, 6], [0, y0 + carcH / 2, -D / 2 + 15], isSheet(mat) ? mat : "birch_ply", { joinery: "glued" }, 0.5));
  }
  if (base === "plinth") {
    parts.push(box("plinth-f", "Front plinth (kick board)", "plinth", [W - 2 * t, plinthH, t], [0, plinthH / 2, D / 2 - 50], mat, { joinery: "dowel" }));
    parts.push(box("plinth-b", "Rear plinth", "plinth", [W - 2 * t, plinthH, t], [0, plinthH / 2, -D / 2 + 40], mat, { joinery: "dowel" }));
    parts.push(box("plinth-l", "Left plinth side", "plinth", [t, plinthH, D - 90], [-W / 2 + t / 2, plinthH / 2, -5], mat, { joinery: "dowel" }));
    parts.push(box("plinth-r", "Right plinth side", "plinth", [t, plinthH, D - 90], [W / 2 - t / 2, plinthH / 2, -5], mat, { joinery: "dowel" }));
  } else if (base === "legs") {
    const veneerMatch: Record<string, string> = { walnut_veneer_ply: "walnut", oak_veneer_ply: "oak", birch_ply: "maple" };
    const legMat = p.accentMaterial && getMaterialDef(p.accentMaterial).stock !== "metal" ? p.accentMaterial : (solid ? mat : veneerMatch[mat] ?? "oak");
    const r = 22;
    for (const [sx, sz, tag] of [[-1, 1, "fl"], [1, 1, "fr"], [-1, -1, "bl"], [1, -1, "br"]] as const) {
      parts.push(mk(`leg-${tag}`, `Leg ${tag.toUpperCase()}`, "leg",
        { type: "cylinder", radiusTop: r, radiusBottom: r * 0.62, height: legH, segments: 32 },
        [sx * (W / 2 - 50), legH / 2, sz * (D / 2 - 50)], legMat, { joinery: "bolted" }));
    }
  }

  // compartments from divider positions
  const iw = W - 2 * t, xL = -W / 2 + t;
  let fracs = p.dividerPositions?.filter((f) => f > 0.05 && f < 0.95).sort((a, b) => a - b);
  if (!fracs || !fracs.length) {
    const n = Math.max(1, Math.round(p.compartments ?? (kind === "wardrobe" ? Math.max(1, Math.round(W / 600)) : Math.max(1, Math.ceil((W - 2 * t) / 780)))));
    fracs = Array.from({ length: n - 1 }, (_, i) => (i + 1) / n);
  }
  const bounds: { x0: number; x1: number; left: "side" | "div"; right: "side" | "div" }[] = [];
  let prev = xL, prevType: "side" | "div" = "side";
  fracs.forEach((f, i) => {
    const xc = xL + f * iw;
    parts.push(box(`div-${i + 1}`, `Vertical divider ${i + 1}`, "divider", [t, carcH - 2 * t, D - 20], [xc, y0 + carcH / 2, 10], mat, { joinery: solid ? "mortise_tenon" : "dowel" }));
    bounds.push({ x0: prev, x1: xc - t / 2, left: prevType, right: "div" });
    prev = xc + t / 2; prevType = "div";
  });
  bounds.push({ x0: prev, x1: W / 2 - t, left: prevType, right: "side" });

  const innerBottom = y0 + t, innerTop = H - t;
  const doorsMode = p.doors ?? d.doors;
  const drawersN = Math.max(0, Math.round(p.drawers ?? d.drawers));
  const drawerComp = p.drawerCompartment ?? (kind === "sideboard" || kind === "tv_unit" ? 0 : "all");
  const handle = p.handle ?? (kind === "wardrobe" ? "bar" : kind === "bookshelf" ? "none" : "bar");
  const frontZ = D / 2 + 1 + 9; // overlay fronts sit 1 mm proud of the carcass edge

  bounds.forEach((b, ci) => {
    const c = ci + 1;
    const cw = b.x1 - b.x0, cx = (b.x0 + b.x1) / 2;
    const hasDrawers = drawersN > 0 && (drawerComp === "all" || drawerComp === ci);
    const drawerH = hasDrawers ? Math.min(220, Math.max(120, (innerTop - innerBottom) / (kind === "nightstand" ? drawersN : drawersN + 2))) : 0;
    const drawerZoneTop = innerBottom + drawerH * drawersN * (hasDrawers ? 1 : 0);
    const openH = innerTop - drawerZoneTop;

    // shelves
    const shelvesSpec = Array.isArray(p.shelves) ? p.shelves[ci] ?? 0 : p.shelves;
    let nShelves = shelvesSpec ?? d.shelvesDefault(openH);
    const wantRail = (p.hangingRail ?? d.rail) && cw > 380 && (shelvesSpec === undefined || shelvesSpec === 0) && openH > 1100;
    if (hasDrawers && kind === "nightstand") nShelves = 0;
    if (wantRail) {
      const hatY = innerTop - 320;
      parts.push(box(`shelf-c${c}-hat`, `Hat shelf (compartment ${c})`, "shelf", [cw - 2, t, D - 40], [cx, hatY, 0], mat, { joinery: "dowel" }));
      parts.push(mk(`rail-c${c}`, `Hanging rail (compartment ${c})`, "hanging_rail",
        { type: "cylinder", radiusTop: 12.5, radiusBottom: 12.5, height: cw - 4, segments: 24 },
        [cx, hatY - t / 2 - 55, 0], "chrome", { rotation: [0, 0, 90] }));
    } else {
      for (let s = 1; s <= nShelves; s++) {
        const y = drawerZoneTop + (openH * s) / (nShelves + 1);
        parts.push(box(`shelf-c${c}-${s}`, `Shelf ${s} (compartment ${c})`, "shelf", [cw - 2, t, D - 40], [cx, y, 0], mat, { joinery: "dowel" }));
      }
    }

    // overlay extents for fronts
    const ox0 = (b.left === "side" ? -W / 2 : b.x0 - t / 2) + 1.5;
    const ox1 = (b.right === "side" ? W / 2 : b.x1 + t / 2) - 1.5;
    const ow = ox1 - ox0, ocx = (ox0 + ox1) / 2;

    // drawers
    if (hasDrawers) {
      for (let k = 0; k < drawersN; k++) {
        const fy0 = (k === 0 ? y0 : innerBottom + drawerH * k) + 1.5;
        const fy1 = innerBottom + drawerH * (k + 1) - 1.5 + (k === drawersN - 1 && doorsMode === "none" && kind !== "nightstand" ? 0 : 0);
        const fh = fy1 - fy0;
        const slide: Motion = { type: "slide", offset: [0, 0, Math.round(D * 0.6)] };
        const id = `drawer-c${c}-${k + 1}`;
        parts.push(box(id, `Drawer front ${k + 1} (compartment ${c})`, "drawer_front", [ow, fh, 18], [ocx, fy0 + fh / 2, frontZ], front, { motion: slide, color: p.color }));
        parts.push(box(`${id}-box`, `Drawer box ${k + 1} (compartment ${c})`, "drawer_box", [cw - 26, Math.max(60, fh - 50), D - 60], [cx, fy0 + fh / 2, (D / 2 + 1) - (D - 60) / 2 - 2], "birch_ply", { motion: slide, joinery: "dovetail" }, 1));
        addHandle(parts, handle, hw, `${id}-handle`, { x0: ox0, x1: ox1, y0: fy0, y1: fy1 }, frontZ, "drawer", slide);
      }
    }

    // doors
    const doorY0 = (hasDrawers ? drawerZoneTop : y0) + 1.5;
    const doorY1 = H - 1.5;
    if (doorsMode !== "none" && doorY1 - doorY0 > 150) {
      const leaves = doorsMode === "pair" || (doorsMode === "auto" && ow > 620) ? 2 : 1;
      const lowCabinet = H < 1000;
      const hp = p.handlePosition ?? (lowCabinet ? "top" : "center");
      if (leaves === 1) {
        const hingeLeft = ocx < 0 || bounds.length === 1;
        addDoor(parts, `door-c${c}`, `Door (compartment ${c})`, ox0, ox1, doorY0, doorY1, frontZ, front, hingeLeft, handle, hw, hp, p.color);
      } else {
        const mid = ocx;
        addDoor(parts, `door-c${c}-l`, `Left door (compartment ${c})`, ox0, mid - 1.5, doorY0, doorY1, frontZ, front, true, handle, hw, hp, p.color);
        addDoor(parts, `door-c${c}-r`, `Right door (compartment ${c})`, mid + 1.5, ox1, doorY0, doorY1, frontZ, front, false, handle, hw, hp, p.color);
      }
    }
  });

  const names: Record<string, string> = { wardrobe: "Wardrobe", bookshelf: "Bookshelf", sideboard: "Sideboard", nightstand: "Nightstand", tv_unit: "TV unit" };
  return { name: names[kind], category: kind, parts, params: { ...p, width: W, height: H, depth: D, material: mat } };
}

function addDoor(parts: Part[], id: string, name: string, x0: number, x1: number, y0: number, y1: number, z: number,
  mat: string, hingeLeft: boolean, handle: TemplateParams["handle"], hwMat: string, hp: "top" | "center" | "bottom", color?: string) {
  const w = x1 - x0, h = y1 - y0;
  const motion: Motion = { type: "hinge", pivot: [hingeLeft ? x0 : x1, 0, z - 9], axis: "y", angle: hingeLeft ? -100 : 100 };
  parts.push(box(id, name, "door", [w, h, 18], [(x0 + x1) / 2, (y0 + y1) / 2, z], mat, { motion, color }));
  // handle on the free edge
  const fx = hingeLeft ? x1 : x0;
  addHandle(parts, handle, hwMat, `${id}-handle`, { x0, x1, y0, y1 }, z, "door", motion, fx, hp);
}

function addHandle(parts: Part[], kind: TemplateParams["handle"], mat: string, id: string,
  r: { x0: number; x1: number; y0: number; y1: number }, z: number, on: "door" | "drawer", motion: Motion, freeEdgeX?: number, hp: "top" | "center" | "bottom" = "center") {
  if (!kind || kind === "none") return;
  const face = z + 9;
  const h = r.y1 - r.y0, w = r.x1 - r.x0;
  if (on === "drawer") {
    const cy = r.y1 - Math.min(45, h / 2);
    const len = Math.min(320, w * 0.45);
    if (kind === "bar") {
      parts.push(mk(id, "Drawer bar handle", "handle", { type: "cylinder", radiusTop: 6, radiusBottom: 6, height: len, segments: 20 }, [(r.x0 + r.x1) / 2, cy, face + 28], mat, { rotation: [0, 0, 90], motion }));
      for (const s of [-1, 1]) parts.push(mk(`${id}-post${s > 0 ? "r" : "l"}`, "Handle post", "handle", { type: "cylinder", radiusTop: 4, radiusBottom: 4, height: 26, segments: 12 }, [(r.x0 + r.x1) / 2 + s * (len / 2 - 18), cy, face + 13], mat, { rotation: [90, 0, 0], motion }));
    } else if (kind === "knob") {
      parts.push(mk(id, "Drawer knob", "handle", { type: "lathe", points: [[6, 0], [6, 14], [16, 20], [17, 26], [12, 30], [0, 31]] }, [(r.x0 + r.x1) / 2, cy, face], mat, { rotation: [90, 0, 0], motion }));
    } else if (kind === "profile") {
      parts.push(box(id, "Edge profile pull", "handle", [w, 16, 20], [(r.x0 + r.x1) / 2, r.y1 - 8, face + 2], mat, { motion }, 1));
    } else {
      parts.push(box(id, "Recessed grip", "handle", [Math.min(180, w * 0.4), 28, 2], [(r.x0 + r.x1) / 2, cy, face + 0.6], "steel_black", { motion }, 0.5));
    }
    return;
  }
  const fx = freeEdgeX ?? r.x1;
  const inward = fx > (r.x0 + r.x1) / 2 ? -1 : 1;
  const len = Math.min(h * 0.32, kind === "profile" ? h : 420);
  const cy = hp === "top" ? r.y1 - len / 2 - 60 : hp === "bottom" ? r.y0 + len / 2 + 60 : Math.min((r.y0 + r.y1) / 2, 1050);
  if (kind === "bar") {
    const x = fx + inward * 45;
    parts.push(mk(id, "Bar handle", "handle", { type: "cylinder", radiusTop: 6, radiusBottom: 6, height: len, segments: 20 }, [x, cy, face + 28], mat, { motion }));
    for (const s of [-1, 1]) parts.push(mk(`${id}-post${s > 0 ? "t" : "b"}`, "Handle post", "handle", { type: "cylinder", radiusTop: 4, radiusBottom: 4, height: 26, segments: 12 }, [x, cy + s * (len / 2 - 18), face + 13], mat, { rotation: [90, 0, 0], motion }));
  } else if (kind === "knob") {
    parts.push(mk(id, "Knob", "handle", { type: "lathe", points: [[6, 0], [6, 14], [16, 20], [17, 26], [12, 30], [0, 31]] }, [fx + inward * 45, hp === "center" ? cy : cy + len / 2 - 20, face], mat, { rotation: [90, 0, 0], motion }));
  } else if (kind === "profile") {
    parts.push(box(id, "Full-height edge profile pull", "handle", [16, h, 22], [fx + inward * 8, (r.y0 + r.y1) / 2, face + 3], mat, { motion }, 1));
  } else {
    parts.push(box(id, "Recessed grip", "handle", [28, Math.min(200, h * 0.2), 2], [fx + inward * 40, cy, face + 0.6], "steel_black", { motion }, 0.5));
  }
}

/* ======================================================================
 * Tables
 * ==================================================================== */

const TABLE_DEFAULTS: Record<string, { W: number; D: number; H: number; tt: number; leg: number; shape: TemplateParams["topShape"]; base: TemplateParams["base"] }> = {
  dining_table: { W: 1800, D: 900, H: 750, tt: 32, leg: 65, shape: "rect", base: "four_legs" },
  coffee_table: { W: 1100, D: 600, H: 420, tt: 28, leg: 48, shape: "rect", base: "four_legs" },
  side_table: { W: 480, D: 480, H: 550, tt: 24, leg: 36, shape: "round", base: "four_legs" },
  desk: { W: 1400, D: 700, H: 740, tt: 28, leg: 50, shape: "rect", base: "four_legs" },
};

function topProfile(shape: NonNullable<TemplateParams["topShape"]>, W: number, D: number, p: TemplateParams): Profile {
  switch (shape) {
    case "round": return { kind: "circle", r: Math.min(W, D) / 2 };
    case "oval": return { kind: "ellipse", rx: W / 2, rz: D / 2 };
    case "superellipse": return { kind: "superellipse", rx: W / 2, rz: D / 2, n: 3.2 };
    case "rounded_rect": return { kind: "rect", w: W, d: D, radius: Math.min(W, D) * 0.12 };
    case "hexagon": {
      const r = Math.min(W, D) / 2;
      return { kind: "polygon", points: Array.from({ length: 6 }, (_, i) => [Math.cos((i / 6) * Math.PI * 2) * r, Math.sin((i / 6) * Math.PI * 2) * r] as [number, number]) };
    }
    case "flower": {
      const rOut = Math.min(W, D) / 2;
      return { kind: "flower", petals: p.petals ?? 16, rOuter: rOut, rInner: rOut * (1 - (p.petalDepth ?? 0.16)), roundness: p.petalRoundness ?? 0.55 };
    }
    default: return { kind: "rect", w: W, d: D, radius: 4 };
  }
}

function table(kind: TemplateName, p: TemplateParams): TemplateResult {
  const d = TABLE_DEFAULTS[kind];
  const shape = p.topShape ?? d.shape!;
  let W = p.width ?? d.W, D = p.depth ?? d.D;
  if (shape === "round" || shape === "flower" || shape === "hexagon") { const s = p.width ?? Math.max(W, D) * (kind === "dining_table" ? 0.7 : 0.8); W = s; D = p.depth && p.width ? Math.min(p.width, p.depth) : s; W = D = Math.min(W, D); }
  const H = p.height ?? d.H;
  const mat = p.material ?? "oak";
  const stoneTop = ["stone", "glass"].includes(getMaterialDef(mat).stock);
  const tt = p.topThickness ?? (stoneTop ? 20 : d.tt);
  const legMat = p.secondaryMaterial ?? (stoneTop ? "walnut" : mat);
  const parts: Part[] = [];
  const legLen = H - tt;
  const isRect = shape === "rect" || shape === "rounded_rect" || shape === "superellipse" || shape === "oval";
  const base = p.base ?? (shape === "flower" || (shape === "round" && kind !== "side_table") ? "pedestal" : d.base);
  const ls = p.legSize ?? d.leg;
  const legStyle = p.legStyle ?? (kind === "dining_table" || kind === "desk" ? "tapered" : "round");

  // top
  const prof = topProfile(shape, W, D, p);
  if (prof.kind === "rect" && (prof.radius ?? 0) <= 4) {
    parts.push(box("top", "Table top", "top", [W, tt, D], [0, H - tt / 2, 0], mat, { joinery: "biscuit", color: p.color }, 3));
  } else {
    parts.push(mk("top", shape === "flower" ? "Flower-shaped top" : "Table top", "top", { type: "extrusion", profile: prof, thickness: tt, bevel: 3 }, [0, H - tt / 2, 0], mat, { joinery: "biscuit", color: p.color }));
  }
  if (p.inlay || shape === "flower") {
    const rIn = shape === "flower" && prof.kind === "flower" ? prof.rInner * 0.42 : Math.min(W, D) * 0.18;
    const inlayMat = p.accentMaterial ?? (getMaterialDef(mat).dark < "#6" ? "maple" : "walnut");
    parts.push(mk("inlay", shape === "flower" ? "Seed-head centre inlay" : "Centre inlay", "inlay", { type: "extrusion", profile: { kind: "circle", r: rIn }, thickness: 3, bevel: 0.6 }, [0, H + 0.6, 0], inlayMat));
    if (shape === "flower") parts.push(mk("inlay-ring", "Inlay ring", "inlay", { type: "extrusion", profile: { kind: "ring", rOuter: rIn + 14, rInner: rIn + 6 }, thickness: 2.4, bevel: 0.4 }, [0, H + 0.4, 0], "brass"));
  }

  if (base === "pedestal" || base === "tripod") {
    const colR = Math.max(45, Math.min(W, D) * 0.07);
    const footR = Math.min(W, D) * 0.34;
    const foot = p.pedestalFoot ?? (shape === "flower" ? "leaf" : "cross");
    const footT = 30;
    // turned column
    const colH = legLen - footT - 20;
    parts.push(mk("column", "Turned pedestal column", "base", {
      type: "lathe", points: [[colR * 1.25, 0], [colR * 1.25, 18], [colR, 40], [colR * 0.82, colH * 0.5], [colR * 0.9, colH - 40], [colR * 1.3, colH - 14], [colR * 1.3, colH]],
    }, [0, footT, 0], legMat, { joinery: "mortise_tenon" }));
    parts.push(box("top-cleat", "Top cleat (cross-grain support)", "rail", [Math.min(W, D) * 0.6, 20, 70], [0, H - tt - 10, 0], legMat, { joinery: "bolted" }, 2));
    if (foot === "disc") {
      parts.push(mk("foot", "Disc foot", "base", { type: "extrusion", profile: { kind: "circle", r: footR }, thickness: footT, bevel: 4 }, [0, footT / 2, 0], legMat));
    } else {
      const n = base === "tripod" ? 3 : 4;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 360 + 45;
        const rad = (a * Math.PI) / 180;
        if (foot === "leaf") {
          parts.push(mk(`foot-${i + 1}`, `Leaf foot ${i + 1}`, "base", { type: "extrusion", profile: { kind: "ellipse", rx: footR / 2, rz: footR * 0.17 }, thickness: footT, bevel: 5 },
            [Math.cos(rad) * footR / 2, footT / 2, -Math.sin(rad) * footR / 2], legMat, { rotation: [0, a, 0], joinery: "mortise_tenon" }));
        } else {
          parts.push(box(`foot-${i + 1}`, `Cross foot ${i + 1}`, "base", [footR, footT, 60], [Math.cos(rad) * footR / 2, footT / 2, -Math.sin(rad) * footR / 2], legMat, { rotation: [0, a, 0], joinery: "half_lap" }, 4));
        }
      }
    }
  } else if (base === "trestle") {
    const inset = Math.min(250, W * 0.15);
    for (const s of [-1, 1]) {
      const x = s * (W / 2 - inset);
      parts.push(box(`trestle-post-${s > 0 ? "r" : "l"}`, `Trestle post ${s > 0 ? "right" : "left"}`, "leg", [ls, legLen - 120, ls * 1.6], [x, 60 + (legLen - 120) / 2, 0], legMat, { joinery: "mortise_tenon" }));
      parts.push(box(`trestle-foot-${s > 0 ? "r" : "l"}`, `Trestle foot ${s > 0 ? "right" : "left"}`, "base", [ls * 1.2, 60, D * 0.8], [x, 30, 0], legMat, { joinery: "mortise_tenon" }, 4));
      parts.push(box(`trestle-cap-${s > 0 ? "r" : "l"}`, `Trestle cap ${s > 0 ? "right" : "left"}`, "rail", [ls * 1.2, 60, D * 0.75], [x, H - tt - 30, 0], legMat, { joinery: "mortise_tenon" }, 4));
    }
    parts.push(box("stretcher", "Through-tenon stretcher", "stretcher", [W - 2 * inset, 90, 40], [0, legLen * 0.35, 0], legMat, { joinery: "mortise_tenon" }, 3));
  } else if (base === "sled") {
    for (const s of [-1, 1]) {
      const x = s * (W / 2 - 120);
      parts.push(box(`sled-${s > 0 ? "r" : "l"}`, "Sled leg (welded frame)", "frame", [30, legLen, D - 120], [x, legLen / 2, 0], "steel_black", { joinery: "welded" }, 2));
    }
  } else {
    // four legs
    let lx: number, lz: number;
    if (isRect && shape !== "oval" && shape !== "superellipse") { const inset = Math.max(40, ls * 0.6 + 20); lx = W / 2 - inset; lz = D / 2 - inset; }
    else { lx = (W / 2) * 0.55; lz = (D / 2) * 0.55; }
    const splay = legStyle === "splayed" ? 8 : 0;
    for (const [sx, sz, tag] of [[-1, 1, "fl"], [1, 1, "fr"], [-1, -1, "bl"], [1, -1, "br"]] as const) {
      const name = `${tag[0] === "f" ? "Front" : "Back"} ${tag[1] === "l" ? "left" : "right"} leg`;
      const pos: Vec3 = [sx * lx, legLen / 2, sz * lz];
      let shapeL: Part["shape"];
      if (legStyle === "square") shapeL = { type: "box", size: [ls, legLen, ls], edgeRadius: 2 };
      else if (legStyle === "tapered" || legStyle === "faceted") shapeL = { type: "cylinder", radiusTop: ls / Math.SQRT2, radiusBottom: (ls * 0.55) / Math.SQRT2, height: legLen, segments: legStyle === "faceted" ? 8 : 4 };
      else if (legStyle === "turned") { shapeL = { type: "lathe", points: turnedLeg(ls / 2, legLen) }; pos[1] = 0; }
      else shapeL = { type: "cylinder", radiusTop: ls / 2, radiusBottom: ls * 0.32, height: legLen, segments: 32 };
      const rot: Vec3 = legStyle === "tapered" ? [0, 45, 0] : splay ? [-sz * splay, 0, sx * splay] : [0, 0, 0];
      if (splay) { pos[0] += sx * Math.sin((splay * Math.PI) / 180) * legLen * 0.5; pos[2] += sz * Math.sin((splay * Math.PI) / 180) * legLen * 0.5; }
      parts.push(mk(`leg-${tag}`, name, "leg", shapeL, pos, legMat, { rotation: rot, joinery: "mortise_tenon" }));
    }
    const aprons = p.aprons ?? (kind !== "side_table" && legStyle !== "splayed");
    if (aprons) {
      const ah = kind === "coffee_table" ? 70 : 95, at = 22;
      const y = H - tt - ah / 2;
      parts.push(box("apron-f", "Front apron", "apron", [2 * lx - ls * 0.6, ah, at], [0, y, lz], legMat, { joinery: "mortise_tenon" }, 1.5));
      parts.push(box("apron-b", "Back apron", "apron", [2 * lx - ls * 0.6, ah, at], [0, y, -lz], legMat, { joinery: "mortise_tenon" }, 1.5));
      parts.push(box("apron-l", "Left apron", "apron", [at, ah, 2 * lz - ls * 0.6], [-lx, y, 0], legMat, { joinery: "mortise_tenon" }, 1.5));
      parts.push(box("apron-r", "Right apron", "apron", [at, ah, 2 * lz - ls * 0.6], [lx, y, 0], legMat, { joinery: "mortise_tenon" }, 1.5));
    }
    if (p.lowerShelf ?? kind === "coffee_table") {
      const sh = 120;
      if (isRect) parts.push(box("lower-shelf", "Lower shelf", "shelf", [2 * lx + ls * 0.4, 18, 2 * lz + ls * 0.4], [0, sh, 0], mat, { joinery: "dowel" }, 2));
      else parts.push(mk("lower-shelf", "Lower shelf", "shelf", { type: "extrusion", profile: { kind: "circle", r: Math.hypot(lx, lz) + ls * 0.3 }, thickness: 18, bevel: 2 }, [0, sh, 0], mat, { joinery: "dowel" }));
    }
  }

  if (kind === "desk") {
    const fh = 90, fw = Math.min(600, W * 0.4);
    const slide: Motion = { type: "slide", offset: [0, 0, 300] };
    parts.push(box("drawer-1", "Centre drawer front", "drawer_front", [fw, fh - 6, 20], [0, H - tt - fh / 2 - 2, D / 2 - 60 + 12], mat, { motion: slide }, 1.5));
    parts.push(box("drawer-1-box", "Drawer box", "drawer_box", [fw - 30, fh - 30, D - 200], [0, H - tt - fh / 2 - 6, D / 2 - 60 - (D - 200) / 2], "birch_ply", { motion: slide, joinery: "dovetail" }, 1));
  }

  const names: Record<string, string> = { dining_table: "Dining table", coffee_table: "Coffee table", side_table: "Side table", desk: "Desk" };
  return { name: shape === "flower" ? `Sunflower ${names[kind].toLowerCase()}` : names[kind], category: kind, parts, params: { ...p, width: W, depth: D, height: H, material: mat, topShape: shape } };
}

function turnedLeg(r: number, h: number): [number, number][] {
  return [
    [r * 0.62, 0], [r * 0.7, h * 0.04], [r * 0.55, h * 0.12], [r * 0.75, h * 0.3], [r * 0.9, h * 0.52],
    [r * 0.6, h * 0.6], [r * 0.95, h * 0.66], [r, h * 0.7], [r, h],
  ];
}

/* ======================================================================
 * Seating
 * ==================================================================== */

function chair(p: TemplateParams): TemplateResult {
  const W = p.width ?? 460, D = p.depth ?? 500, H = p.height ?? 820, SH = p.seatHeight ?? 450;
  const mat = p.material ?? "ash";
  const seatMat = p.seatMaterial ?? p.secondaryMaterial ?? mat;
  const ls = p.legSize ?? 36;
  const parts: Part[] = [];
  const seatT = getMaterialDef(seatMat).stock === "fabric" ? 60 : getMaterialDef(seatMat).stock === "cane" ? 8 : 22;
  const lx = W / 2 - ls / 2, lz = D / 2 - ls / 2;
  const frontLegH = SH - seatT;
  for (const sx of [-1, 1]) {
    parts.push(mk(`leg-f${sx < 0 ? "l" : "r"}`, `Front ${sx < 0 ? "left" : "right"} leg`, "leg", { type: "cylinder", radiusTop: ls / 2, radiusBottom: ls * 0.36, height: frontLegH, segments: 28 }, [sx * lx, frontLegH / 2, lz], mat, { joinery: "mortise_tenon" }));
    parts.push(box(`leg-b${sx < 0 ? "l" : "r"}`, `Back ${sx < 0 ? "left" : "right"} leg / back post`, "leg", [ls, H, ls], [sx * lx, H / 2, -lz - 12], mat, { joinery: "mortise_tenon", rotation: [-4, 0, 0] }, 3));
    parts.push(box(`stretcher-${sx < 0 ? "l" : "r"}`, `Side stretcher ${sx < 0 ? "left" : "right"}`, "stretcher", [20, 28, D - ls], [sx * lx, 160, 0], mat, { joinery: "mortise_tenon" }, 2));
  }
  const railY = SH - seatT - 35;
  parts.push(box("seat-rail-f", "Front seat rail", "rail", [W - ls, 60, 22], [0, railY, lz], mat, { joinery: "mortise_tenon" }, 1.5));
  parts.push(box("seat-rail-b", "Back seat rail", "rail", [W - ls, 60, 22], [0, railY, -lz], mat, { joinery: "mortise_tenon" }, 1.5));
  parts.push(box("seat-rail-l", "Left seat rail", "rail", [22, 60, D - ls], [-lx, railY, 0], mat, { joinery: "mortise_tenon" }, 1.5));
  parts.push(box("seat-rail-r", "Right seat rail", "rail", [22, 60, D - ls], [lx, railY, 0], mat, { joinery: "mortise_tenon" }, 1.5));
  const seatStock = getMaterialDef(seatMat).stock;
  parts.push(box("seat", seatStock === "fabric" ? "Upholstered seat pad" : seatStock === "cane" ? "Woven cane seat" : "Solid seat", seatStock === "fabric" ? "cushion" : "seat",
    [W + (seatStock === "fabric" ? 0 : 10), seatT, D + 6], [0, SH - seatT / 2, 4], seatMat, { joinery: "pocket_screw", color: p.color }, seatStock === "fabric" ? 18 : 4));
  const backStyle = p.backStyle ?? "slats";
  const topRailY = H - 50;
  parts.push(box("back-top-rail", "Back top rail", "backrest", [W - ls + 30, 80, 24], [0, topRailY, -lz - 12 - Math.sin((4 * Math.PI) / 180) * (topRailY - H / 2)], mat, { joinery: "mortise_tenon", rotation: [-4, 0, 0] }, 4));
  const backZ = (y: number) => -lz - 12 - Math.sin((4 * Math.PI) / 180) * (y - H / 2);
  if (backStyle === "spindles" || backStyle === "slats") {
    const n = backStyle === "spindles" ? 6 : 3;
    const y0 = SH + 30, y1 = topRailY - 40, hh = y1 - y0;
    parts.push(box("back-low-rail", "Lower back rail", "backrest", [W - ls, 40, 22], [0, y0 - 20, backZ(y0)], mat, { joinery: "mortise_tenon", rotation: [-4, 0, 0] }, 2));
    for (let i = 0; i < n; i++) {
      const x = -W / 2 + ls + ((i + 0.5) * (W - 2 * ls)) / n;
      if (backStyle === "spindles") parts.push(mk(`spindle-${i + 1}`, `Back spindle ${i + 1}`, "backrest", { type: "cylinder", radiusTop: 9, radiusBottom: 9, height: hh, segments: 16 }, [x, (y0 + y1) / 2, backZ((y0 + y1) / 2)], mat, { rotation: [-4, 0, 0], joinery: "dowel" }));
      else parts.push(box(`slat-${i + 1}`, `Back slat ${i + 1}`, "slat", [(W - 2 * ls) / n - 18, hh, 14], [x, (y0 + y1) / 2, backZ((y0 + y1) / 2)], mat, { rotation: [-4, 0, 0], joinery: "mortise_tenon" }, 2));
    }
  } else {
    const y0 = SH + 60, y1 = topRailY - 40;
    const backMat = backStyle === "upholstered" ? seatMat : mat;
    parts.push(box("back-panel", backStyle === "upholstered" ? "Upholstered back" : "Back panel", backStyle === "upholstered" ? "cushion" : "backrest", [W - ls, y1 - y0, backStyle === "upholstered" ? 40 : 16], [0, (y0 + y1) / 2, backZ((y0 + y1) / 2) + 6], backMat, { rotation: [-4, 0, 0], color: p.color }, backStyle === "upholstered" ? 12 : 3));
  }
  return { name: "Dining chair", category: "chair", parts, params: { ...p, width: W, depth: D, height: H, seatHeight: SH, material: mat } };
}

function stoolOrBench(kind: "stool" | "bench", p: TemplateParams): TemplateResult {
  const W = p.width ?? (kind === "stool" ? 360 : 1200), D = p.depth ?? (kind === "stool" ? 360 : 380), H = p.height ?? (kind === "stool" ? 460 : 450);
  const mat = p.material ?? "oak";
  const seatMat = p.seatMaterial ?? mat;
  const parts: Part[] = [];
  const t = 32;
  const round = kind === "stool" && (p.topShape ?? "round") === "round";
  if (round) parts.push(mk("seat", "Seat", "seat", { type: "extrusion", profile: { kind: "circle", r: W / 2 }, thickness: t, bevel: 6 }, [0, H - t / 2, 0], seatMat, { color: p.color }));
  else parts.push(box("seat", "Seat", "seat", [W, t, D], [0, H - t / 2, 0], seatMat, { color: p.color }, 6));
  const legLen = H - t;
  const ins = kind === "stool" ? W * 0.3 : 0;
  const lx = kind === "stool" ? ins : W / 2 - 90, lz = kind === "stool" ? ins : D / 2 - 70;
  const splay = 7;
  for (const [sx, sz, tag] of [[-1, 1, "fl"], [1, 1, "fr"], [-1, -1, "bl"], [1, -1, "br"]] as const) {
    const off = Math.sin((splay * Math.PI) / 180) * legLen * 0.5;
    parts.push(mk(`leg-${tag}`, `Leg ${tag.toUpperCase()}`, "leg", { type: "cylinder", radiusTop: 18, radiusBottom: 13, height: legLen, segments: 24 },
      [sx * (lx + off), legLen / 2, sz * (lz + off)], mat, { rotation: [-sz * splay, 0, sx * splay], joinery: "mortise_tenon" }));
  }
  // legs lean in towards the top, so the stretcher meets them further out than the seat corners
  const off = Math.sin((splay * Math.PI) / 180) * legLen * 0.5;
  const at = (lc: number, yr: number) => 2 * (lc + 2 * off * (1 - yr));
  if (kind === "stool") {
    for (const s of [-1, 1]) parts.push(box(`stretcher-x${s > 0 ? "f" : "b"}`, "Stretcher", "stretcher", [at(lx, 0.32), 22, 22], [0, legLen * 0.32, s * (lz + 2 * off * 0.68)], mat, { joinery: "mortise_tenon" }, 3));
    for (const s of [-1, 1]) parts.push(box(`stretcher-z${s > 0 ? "r" : "l"}`, "Stretcher", "stretcher", [22, 22, at(lz, 0.42)], [s * (lx + 2 * off * 0.58), legLen * 0.42, 0], mat, { joinery: "mortise_tenon" }, 3));
  } else {
    for (const s of [-1, 1]) parts.push(box(`stretcher-${s > 0 ? "r" : "l"}`, "End stretcher", "stretcher", [22, 26, at(lz, 0.3)], [s * (lx + 2 * off * 0.7), legLen * 0.3, 0], mat, { joinery: "mortise_tenon" }, 3));
    parts.push(box("stretcher-long", "Long stretcher", "stretcher", [at(lx, 0.3) - 12, 30, 24], [0, legLen * 0.3, 0], mat, { joinery: "mortise_tenon" }, 3));
  }
  return { name: kind === "stool" ? "Stool" : "Bench", category: kind, parts, params: { ...p, width: W, depth: D, height: H, material: mat } };
}

function bed(p: TemplateParams): TemplateResult {
  const MW = p.mattressWidth ?? 1500, ML = p.mattressLength ?? 2000;
  const mat = p.material ?? "walnut";
  const fabric = p.secondaryMaterial ?? "linen";
  const W = MW + 60, L = ML + 60;
  const railH = 220, legH = 140, HB = p.headboardHeight ?? 1050;
  const parts: Part[] = [];
  const zHead = -L / 2, zFoot = L / 2;
  parts.push(box("side-rail-l", "Left side rail", "rail", [30, railH, L], [-W / 2 + 15, legH + railH / 2, 0], mat, { joinery: "bolted" }, 3));
  parts.push(box("side-rail-r", "Right side rail", "rail", [30, railH, L], [W / 2 - 15, legH + railH / 2, 0], mat, { joinery: "bolted" }, 3));
  parts.push(box("foot-rail", "Foot rail", "rail", [W, railH, 30], [0, legH + railH / 2, zFoot - 15], mat, { joinery: "bolted" }, 3));
  parts.push(box("headboard", "Headboard", "headboard", [W + 80, HB - legH, 40], [0, legH + (HB - legH) / 2, zHead - 20], mat, { joinery: "bolted" }, 6));
  if ((p.backStyle ?? "upholstered") === "upholstered")
    parts.push(box("headboard-pad", "Upholstered headboard panel", "cushion", [W - 40, HB - legH - railH - 140, 60], [0, legH + railH + (HB - legH - railH - 140) / 2 + 40, zHead + 30], fabric, { color: p.color }, 25));
  for (const [sx, sz, tag] of [[-1, 1, "fl"], [1, 1, "fr"], [-1, -1, "bl"], [1, -1, "br"]] as const)
    parts.push(box(`leg-${tag}`, `Leg ${tag.toUpperCase()}`, "leg", [60, legH, 60], [sx * (W / 2 - 30), legH / 2, sz * (L / 2 - 50)], mat, { joinery: "bolted" }, 3));
  const nSlats = Math.round(ML / 90);
  parts.push(box("centre-rail", "Centre support rail", "rail", [40, 60, L - 60], [0, legH + railH - 90, 0], "pine", { joinery: "bolted" }, 1));
  parts.push(box("centre-leg", "Centre support leg", "leg", [50, legH + railH - 120, 50], [0, (legH + railH - 120) / 2, 0], "pine", { joinery: "bolted" }, 1));
  for (let i = 0; i < nSlats; i++) {
    const z = zHead + 60 + (i * (L - 120)) / (nSlats - 1);
    parts.push(box(`slat-${i + 1}`, `Slat ${i + 1}`, "slat", [W - 60, 18, 70], [0, legH + railH - 51, z], "pine", { joinery: "pocket_screw" }, 1));
  }
  parts.push(box("mattress", "Mattress (not built — reference)", "mattress", [MW, 220, ML], [0, legH + railH - 42 + 110, 0], "linen", { color: "#f4f1ea" }, 40));
  return { name: "Bed", category: "bed", parts, params: { ...p, mattressWidth: MW, mattressLength: ML, material: mat } };
}

function sofa(p: TemplateParams): TemplateResult {
  const W = p.width ?? 2100, D = p.depth ?? 920, H = p.height ?? 780, SH = p.seatHeight ?? 430;
  const fabric = p.material && getMaterialDef(p.material).stock === "fabric" ? p.material : p.seatMaterial ?? "boucle";
  const wood = p.secondaryMaterial ?? "walnut";
  const parts: Part[] = [];
  const legH = 120, armW = p.arms === false ? 0 : 170;
  const baseH = 180;
  parts.push(box("base", "Upholstered base (hardwood frame inside)", "frame", [W, baseH, D], [0, legH + baseH / 2, 0], fabric, { joinery: "glued", color: p.color }, 20));
  parts.push(box("back", "Back frame", "backrest", [W, H - legH - baseH, 180], [0, legH + baseH + (H - legH - baseH) / 2, -D / 2 + 90], fabric, { color: p.color }, 30));
  if (armW) for (const s of [-1, 1])
    parts.push(box(`arm-${s < 0 ? "l" : "r"}`, `${s < 0 ? "Left" : "Right"} arm`, "armrest", [armW, 600 - legH - baseH + 80, D], [s * (W / 2 - armW / 2), legH + baseH + (600 - legH - baseH + 80) / 2 - 40, 0], fabric, { color: p.color }, 40));
  const n = p.cushions ?? Math.max(1, Math.round((W - 2 * armW) / 700));
  const cw = (W - 2 * armW) / n;
  const ch = SH - legH - baseH;
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + armW + cw * (i + 0.5);
    parts.push(box(`seat-cushion-${i + 1}`, `Seat cushion ${i + 1}`, "cushion", [cw - 6, Math.max(80, ch + 40), D - 200], [x, legH + baseH + Math.max(80, ch + 40) / 2 - 20, 90], fabric, { color: p.color }, 45));
    parts.push(box(`back-cushion-${i + 1}`, `Back cushion ${i + 1}`, "cushion", [cw - 6, H - SH + 40, 190], [x, SH + (H - SH + 40) / 2 - 10, -D / 2 + 260], fabric, { color: p.color, rotation: [-8, 0, 0] }, 60));
  }
  for (const [sx, sz, tag] of [[-1, 1, "fl"], [1, 1, "fr"], [-1, -1, "bl"], [1, -1, "br"]] as const)
    parts.push(mk(`leg-${tag}`, `Leg ${tag.toUpperCase()}`, "leg", { type: "cylinder", radiusTop: 22, radiusBottom: 14, height: legH, segments: 24 }, [sx * (W / 2 - 80), legH / 2, sz * (D / 2 - 80)], wood, { joinery: "bolted" }));
  return { name: "Sofa", category: "sofa", parts, params: { ...p, width: W, depth: D, height: H, material: fabric } };
}

/* ======================================================================
 * Registry
 * ==================================================================== */

export function buildTemplate(name: TemplateName, params: TemplateParams = {}): TemplateResult {
  switch (name) {
    case "wardrobe": case "bookshelf": case "sideboard": case "nightstand": case "tv_unit": return cabinet(name, params);
    case "dining_table": case "coffee_table": case "side_table": case "desk": return table(name, params);
    case "chair": return chair(params);
    case "stool": case "bench": return stoolOrBench(name, params);
    case "bed": return bed(params);
    case "sofa": return sofa(params);
  }
}

export const TEMPLATE_GUIDE = `
wardrobe (default 1200×2100×600, plinth, hanging rail, overlay doors) · bookshelf (900×1800×320, open) ·
sideboard (1600×780×450 on legs) · nightstand (480×560×400, 2 drawers) · tv_unit (1800×480×420) ·
dining_table (1800×900×750) · coffee_table (1100×600×420) · side_table (480×550) · desk (1400×700×740, drawer) ·
chair (460×500×820, seat 450) · stool · bench · bed (mattressWidth×mattressLength) · sofa (2100×920×780).
Cabinet options: compartments, dividerPositions (fractions 0-1 of inner width), shelves (number or per-compartment array),
doors (none|auto|single|pair), drawers + drawerCompartment, handle (bar|knob|profile|recessed|none), handlePosition, hangingRail, base (plinth|legs|none), legHeight.
Table options: topShape (rect|rounded_rect|round|oval|flower|superellipse|hexagon), petals, petalDepth (0.05-0.4), petalRoundness, topThickness,
base (four_legs|pedestal|trestle|sled|tripod), pedestalFoot (disc|cross|leaf), legStyle (square|tapered|round|turned|splayed|faceted), legSize, aprons, lowerShelf, inlay.
Seating: seatHeight, seatMaterial, backStyle (slats|spindles|panel|upholstered), arms, cushions.
Materials: material = primary, secondaryMaterial = legs/fronts/frame, accentMaterial = hardware/inlay, color = tint for tintable finishes.`;
