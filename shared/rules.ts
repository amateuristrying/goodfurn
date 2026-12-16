import type { Design, Part } from "./types";
import { aabbGap, designAABB, partAABB, stockDims } from "./geom";
import { getMaterialDef } from "./materials";

export interface Issue {
  level: "warn" | "tip";
  title: string;
  detail: string;
  partIds?: string[];
}

/**
 * The maker's check: rules of thumb a seasoned furniture maker applies
 * before cutting a single board. Not exhaustive, but it catches the classics.
 */
export function makersCheck(d: Design): Issue[] {
  const issues: Issue[] = [];
  const parts = d.parts;
  if (!parts.length) return issues;
  const box = designAABB(d)!;
  const W = box.max[0] - box.min[0], H = box.max[1] - box.min[1], D = box.max[2] - box.min[2];
  const cat = d.category;
  const has = (r: string) => parts.some((p) => p.role === r);
  const motionless = parts.filter((p) => p.role !== "mattress");

  // ---- floating parts (nothing within 3 mm, and not on the floor) ----
  const boxes = motionless.map((p) => ({ p, b: partAABB(p) }));
  const floating: string[] = [];
  for (const a of boxes) {
    if (a.b.min[1] <= 3) continue;
    const touching = boxes.some((o) => o !== a && aabbGap(a.b, o.b) <= 3);
    if (!touching) floating.push(a.p.id);
  }
  if (floating.length)
    issues.push({ level: "warn", title: "Floating parts", detail: `${floating.length} part(s) don't touch anything — they'd fall off. Connect them or drop them to the floor.`, partIds: floating });
  if (box.min[1] > 3 && cat !== "decor")
    issues.push({ level: "warn", title: "Not standing on the floor", detail: `The lowest point is ${Math.round(box.min[1])} mm above the floor.` });

  // ---- shelf sag (the sagulator rule of thumb) ----
  for (const p of parts.filter((x) => x.role === "shelf")) {
    const [len, , thick] = stockDims(p.shape);
    const m = getMaterialDef(p.material);
    const limit = m.stock === "sheet" ? (thick >= 25 ? 1000 : 800) : m.stock === "glass" ? 700 : thick >= 25 ? 1200 : 950;
    if (len > limit && m.stock !== "metal" && m.stock !== "stone")
      issues.push({ level: "warn", title: `Shelf will sag: ${p.name}`, detail: `${Math.round(len)} mm span in ${Math.round(thick)} mm ${m.name.toLowerCase()} — keep spans under ${limit} mm, add a divider, or glue a 40 mm hardwood nosing on the front edge.`, partIds: [p.id] });
  }

  // ---- doors ----
  for (const p of parts.filter((x) => x.role === "door")) {
    const [a, b] = stockDims(p.shape);
    const tall = Math.max(a, b), wide = Math.min(a, b);
    if (wide > 620) issues.push({ level: "warn", title: `Door too wide: ${p.name}`, detail: `${Math.round(wide)} mm wide. Hinged doors over ~600 mm sag and swing into the room — split it into a pair.`, partIds: [p.id] });
    if (tall > 2000) issues.push({ level: "tip", title: `${p.name}: use 4 hinges`, detail: `Doors over 2 m need 4 hinges (3 up to 2 m) and are prone to bowing — use a stable veneered core, not solid wood.`, partIds: [p.id] });
    if (getMaterialDef(p.material).stock === "solid" && tall > 900)
      issues.push({ level: "tip", title: `Solid-wood door will move`, detail: `${p.name} is a solid slab — it will cup with humidity. Build it frame-and-panel, or use veneered plywood.`, partIds: [p.id] });
  }

  // ---- sheet sizes ----
  for (const p of parts) {
    const m = getMaterialDef(p.material);
    if (m.stock !== "sheet") continue;
    const [len, wid] = stockDims(p.shape);
    if (len > 2440 || wid > 1220)
      issues.push({ level: "warn", title: `Bigger than a sheet: ${p.name}`, detail: `${Math.round(len)}×${Math.round(wid)} mm doesn't fit a standard 2440×1220 sheet. Split it or source 3050 mm sheets.`, partIds: [p.id] });
  }

  // ---- solid wood availability ----
  for (const p of parts) {
    const m = getMaterialDef(p.material);
    if (m.stock !== "solid" || p.role === "inlay") continue;
    const [len, wid, thick] = stockDims(p.shape);
    if (wid > 300 && thick > 12 && (p.role === "top" || p.role === "seat" || p.role === "side_panel" || p.role === "headboard"))
      issues.push({ level: "tip", title: `Glue-up needed: ${p.name}`, detail: `${Math.round(wid)} mm wide — boards come 150–250 mm wide, so this is an edge-jointed glue-up. Alternate the growth rings and allow for seasonal movement (${Math.round(wid * 0.008)} mm).`, partIds: [p.id] });
    if (len > 3000) issues.push({ level: "warn", title: `Very long board: ${p.name}`, detail: `${Math.round(len)} mm of solid timber is hard to source and to move.`, partIds: [p.id] });
  }

  // ---- ergonomic heights ----
  const top = parts.find((p) => p.role === "top");
  const topH = top ? partAABB(top).max[1] : H;
  const range = (lo: number, hi: number, what: string) => {
    if (topH < lo || topH > hi)
      issues.push({ level: "warn", title: `${what} height is off`, detail: `Top at ${Math.round(topH)} mm. Comfortable ${what.toLowerCase()} height is ${lo}–${hi} mm.`, partIds: top ? [top.id] : undefined });
  };
  if (cat === "dining_table") range(720, 770, "Dining table");
  if (cat === "desk") range(700, 760, "Desk");
  if (cat === "coffee_table") range(330, 480, "Coffee table");
  if (cat === "side_table") range(450, 650, "Side table");
  if (cat === "chair" || cat === "stool" || cat === "bench") {
    const seat = parts.find((p) => p.role === "seat" || (p.role === "cushion" && p.id === "seat"));
    if (seat) {
      const sh = partAABB(seat).max[1];
      if (sh < 400 || sh > 500 && cat !== "stool") issues.push({ level: "warn", title: "Seat height", detail: `Seat at ${Math.round(sh)} mm — dining seats sit at 430–480 mm (about 280–300 mm below the table top).`, partIds: [seat.id] });
    }
  }
  if (cat === "dining_table" && top) {
    const aprons = parts.filter((p) => p.role === "apron");
    if (aprons.length) {
      const lowest = Math.min(...aprons.map((a) => partAABB(a).min[1]));
      if (lowest < 600) issues.push({ level: "warn", title: "Knee clearance", detail: `Aprons come down to ${Math.round(lowest)} mm — keep at least 620 mm under the apron for thighs.`, partIds: aprons.map((a) => a.id) });
    }
    const seats = Math.floor(W / 600) * 2 + (D > 800 ? 2 : 0);
    issues.push({ level: "tip", title: `Seats about ${seats}`, detail: `Allow 600 mm of edge per diner. At ${Math.round(W)}×${Math.round(D)} mm this seats ${seats} comfortably.` });
  }

  // ---- stability / tipping ----
  const tallCabinet = ["wardrobe", "bookshelf"].includes(cat) || (has("side_panel") && H > 1200);
  if (tallCabinet && H / Math.max(D, 1) > 3.5)
    issues.push({ level: "warn", title: "Tip-over risk", detail: `${Math.round(H)} mm tall on a ${Math.round(D)} mm footprint. Fit an anti-tip wall anchor — essential with children around.` });
  if (top && (cat.includes("table") || cat === "desk")) {
    const legs = parts.filter((p) => p.role === "leg" || p.role === "base");
    if (legs.length) {
      const lb = legs.map(partAABB);
      const minX = Math.min(...lb.map((b) => b.min[0])), maxX = Math.max(...lb.map((b) => b.max[0]));
      const minZ = Math.min(...lb.map((b) => b.min[2])), maxZ = Math.max(...lb.map((b) => b.max[2]));
      const tb = partAABB(top);
      const over = Math.max(minX - tb.min[0], tb.max[0] - maxX, minZ - tb.min[2], tb.max[2] - maxZ);
      const span = Math.max(tb.max[0] - tb.min[0], tb.max[2] - tb.min[2]);
      if (over > span * 0.3 && over > 300)
        issues.push({ level: "warn", title: "Big overhang", detail: `The top overhangs its base by ${Math.round(over)} mm — leaning on the edge could tip it. Widen the base or add weight low down.`, partIds: [top.id] });
    }
  }

  // ---- thin structural parts ----
  for (const p of parts.filter((x) => ["leg", "top", "seat"].includes(x.role))) {
    const m = getMaterialDef(p.material);
    const [len, , thick] = stockDims(p.shape);
    if (m.stock === "solid" && p.role === "leg" && thick < 28 && len > 400)
      issues.push({ level: "warn", title: `Spindly leg: ${p.name}`, detail: `${Math.round(thick)} mm is thin for a ${Math.round(len)} mm wooden leg. Go to 35 mm+ or use steel.`, partIds: [p.id] });
    if (m.stock === "glass" && p.role === "top" && thick < 10)
      issues.push({ level: "warn", title: "Glass too thin", detail: `Table glass should be at least 10 mm toughened.`, partIds: [p.id] });
  }

  // ---- drawers ----
  for (const p of parts.filter((x) => x.role === "drawer_front")) {
    const [a, b] = stockDims(p.shape);
    if (Math.max(a, b) > 1000) issues.push({ level: "warn", title: `Very wide drawer: ${p.name}`, detail: `Drawers over 1000 mm wide rack and jam. Split into two or use synchronised runners.`, partIds: [p.id] });
  }

  if (!issues.some((i) => i.level === "warn"))
    issues.unshift({ level: "tip", title: "Looks buildable", detail: "No structural red flags. Check the cut list and grain direction before you buy timber." });
  return issues;
}

export function issuesText(issues: Issue[]): string {
  if (!issues.length) return "Maker's check: nothing to flag.";
  return "Maker's check:\n" + issues.map((i) => `- [${i.level}] ${i.title}: ${i.detail}${i.partIds ? ` (parts: ${i.partIds.slice(0, 8).join(", ")})` : ""}`).join("\n");
}

export function partLabel(p: Part) { return `${p.name} (${p.id})`; }
