import { z } from "zod";
import { Joinery, Motion, Part, Role, Shape, Vec3, type Design } from "./types";
import { TEMPLATE_NAMES, buildTemplate, type TemplateParams } from "./templates";
import { MATERIAL_MAP } from "./materials";

/* ------------------------------------------------------------------ */
/* Tool input schemas (shared by the Claude agent and the offline planner) */
/* ------------------------------------------------------------------ */

const TemplateParamsSchema = z.object({
  width: z.number().optional(), height: z.number().optional(), depth: z.number().optional(),
  material: z.string().optional(), secondaryMaterial: z.string().optional(), accentMaterial: z.string().optional(), color: z.string().optional(),
  compartments: z.number().optional(), dividerPositions: z.array(z.number()).optional(), shelves: z.union([z.number(), z.array(z.number())]).optional(),
  doors: z.enum(["none", "auto", "single", "pair"]).optional(), drawers: z.number().optional(), drawerCompartment: z.union([z.number(), z.literal("all")]).optional(),
  handle: z.enum(["bar", "knob", "profile", "recessed", "none"]).optional(), handlePosition: z.enum(["top", "center", "bottom"]).optional(),
  hangingRail: z.boolean().optional(), base: z.enum(["plinth", "legs", "none", "four_legs", "pedestal", "trestle", "sled", "tripod"]).optional(),
  legHeight: z.number().optional(), back: z.boolean().optional(), boardThickness: z.number().optional(),
  topShape: z.enum(["rect", "rounded_rect", "round", "oval", "flower", "superellipse", "hexagon"]).optional(),
  topThickness: z.number().optional(), petals: z.number().optional(), petalDepth: z.number().optional(), petalRoundness: z.number().optional(),
  legStyle: z.enum(["square", "tapered", "round", "turned", "splayed", "faceted"]).optional(), legSize: z.number().optional(),
  aprons: z.boolean().optional(), lowerShelf: z.boolean().optional(), inlay: z.boolean().optional(), pedestalFoot: z.enum(["disc", "cross", "leaf"]).optional(),
  seatHeight: z.number().optional(), seatMaterial: z.string().optional(), backStyle: z.enum(["slats", "spindles", "panel", "upholstered"]).optional(),
  arms: z.boolean().optional(), mattressWidth: z.number().optional(), mattressLength: z.number().optional(), headboardHeight: z.number().optional(), cushions: z.number().optional(),
});

export const TOOL_SCHEMAS = {
  new_design: z.object({
    name: z.string().describe("Short evocative name, e.g. 'Sunflower centre table'"),
    category: z.string().describe("dining_table, coffee_table, wardrobe, chair, shelf, bed, sofa, decor, ..."),
    notes: z.string().optional().describe("Design intent in one sentence"),
  }),
  build_from_template: z.object({
    template: z.enum(TEMPLATE_NAMES),
    name: z.string().optional(),
    params: TemplateParamsSchema,
  }),
  add_parts: z.object({ parts: z.array(Part).min(1).max(80) }),
  update_parts: z.object({
    updates: z.array(z.object({
      id: z.string(),
      name: z.string().optional(), role: Role.optional(), shape: Shape.optional().describe("replaces the whole shape"),
      position: Vec3.optional(), rotation: Vec3.optional(), material: z.string().optional(), color: z.string().optional(),
      joinery: Joinery.optional(), motion: Motion.optional(),
    })).min(1).max(80),
  }),
  move_parts: z.object({ ids: z.array(z.string()).min(1), offset: Vec3.describe("mm to add to each position") }),
  remove_parts: z.object({ ids: z.array(z.string()).min(1) }),
  array_parts: z.object({
    ids: z.array(z.string()).min(1).describe("parts to repeat"),
    copies: z.number().int().min(1).max(63).describe("extra copies to create"),
    mode: z.enum(["linear", "radial"]),
    offset: Vec3.optional().describe("linear: step between copies in mm"),
    totalAngle: z.number().optional().describe("radial: sweep in degrees around the vertical axis, default 360 (copies evenly spaced)"),
    center: z.tuple([z.number(), z.number()]).optional().describe("radial: [x, z] of the axis, default [0, 0]"),
  }),
  set_material: z.object({
    material: z.string().describe("material id from the catalog"),
    ids: z.array(z.string()).optional(), roles: z.array(Role).optional(), all: z.boolean().optional(),
    color: z.string().optional().describe("hex tint for tintable materials"),
  }),
  suggest_replies: z.object({ options: z.array(z.string()).min(1).max(4).describe("2-4 short quick replies the maker can tap") }),
};
export type ToolName = keyof typeof TOOL_SCHEMAS;

export const TOOL_DESCRIPTIONS: Record<ToolName, string> = {
  new_design: "Start a fresh, empty design on the playground (clears every part). Use before building something unrelated to the current piece.",
  build_from_template: "Build a complete, workshop-correct piece from a parametric template in one step (replaces all current parts). Fastest way to a realistic baseline; then refine with the part tools. Re-call with changed params to rebuild (e.g. a new divider position or more drawers).",
  add_parts: "Add parts to the design. Use for custom pieces and for anything templates can't express. Each part is a primitive (box, cylinder, extrusion of a 2D profile, lathe, torus, sphere) in mm with a material. Parts appear live on the playground in the order given, so add structure first (legs, carcass) then details.",
  update_parts: "Change existing parts: dimensions (send the full new shape), position, rotation, material, colour or name. Locked parts are refused — ask the maker.",
  move_parts: "Translate parts by an offset in mm.",
  remove_parts: "Delete parts by id. Locked parts are refused.",
  array_parts: "Repeat parts linearly (slats, spindles, shelves) or radially around the vertical axis (petals, chair spokes, legs). Copies get ids '<id>-2', '<id>-3', ...",
  set_material: "Apply a catalog material (and optional colour tint) to parts by id, by role, or to everything.",
  suggest_replies: "Offer 2-4 short tappable replies for the maker's next decision (e.g. options for a divider position). Call it at the end of a turn when there is a real decision to make.",
};

/* ------------------------------------------------------------------ */
/* Applying operations                                                 */
/* ------------------------------------------------------------------ */

export interface OpResult { design: Design; summary: string; ok: boolean; replies?: string[] }

const clone = (d: Design): Design => ({ ...d, parts: d.parts.map((p) => structuredClone(p)) });

function uniqueId(existing: Set<string>, id: string): string {
  let base = id.trim().replace(/\s+/g, "-").toLowerCase() || "part";
  if (!existing.has(base)) return base;
  let i = 2;
  while (existing.has(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

function checkMaterial(m: string | undefined): string | null {
  if (!m) return null;
  if (m.startsWith("custom:") || MATERIAL_MAP[m]) return null;
  return `Unknown material '${m}'. Use one of: ${Object.keys(MATERIAL_MAP).join(", ")}`;
}

export function applyOp(design: Design, name: string, rawInput: unknown): OpResult {
  const schema = TOOL_SCHEMAS[name as ToolName];
  if (!schema) return { design, ok: false, summary: `Unknown tool ${name}` };
  const parsed = schema.safeParse(rawInput);
  if (!parsed.success) {
    return { design, ok: false, summary: `Invalid input for ${name}: ${parsed.error.issues.slice(0, 6).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}` };
  }
  const input = parsed.data as any;
  const d = clone(design);
  const locked = new Set(d.parts.filter((p) => p.locked).map((p) => p.id));

  switch (name as ToolName) {
    case "new_design": {
      const lockedParts = d.parts.filter((p) => p.locked);
      return { ok: true, design: { ...d, id: Math.random().toString(36).slice(2, 10), name: input.name, category: input.category, notes: input.notes, parts: lockedParts, template: undefined, rev: d.rev + 1 }, summary: `Started '${input.name}'.` };
    }
    case "build_from_template": {
      for (const k of ["material", "secondaryMaterial", "accentMaterial", "seatMaterial"] as const) {
        const err = checkMaterial(input.params[k]);
        if (err) return { design, ok: false, summary: err };
      }
      const t = buildTemplate(input.template, input.params as TemplateParams);
      const keep = d.parts.filter((p) => p.locked);
      const ids = new Set(keep.map((p) => p.id));
      const fresh = t.parts.filter((p) => !ids.has(p.id));
      return {
        ok: true,
        design: { ...d, name: input.name ?? t.name, category: t.category, parts: [...keep, ...fresh], template: { name: input.template, params: t.params as Record<string, unknown> }, rev: d.rev + 1 },
        summary: `Built ${t.name} from template with ${fresh.length} parts${keep.length ? ` (kept ${keep.length} locked parts)` : ""}. Params: ${JSON.stringify(t.params)}`,
      };
    }
    case "add_parts": {
      const existing = new Set(d.parts.map((p) => p.id));
      const added: string[] = [];
      for (const p of input.parts as Part[]) {
        const err = checkMaterial(p.material);
        if (err) return { design, ok: false, summary: err };
        const id = uniqueId(existing, p.id);
        existing.add(id);
        d.parts.push({ ...p, id });
        added.push(id);
      }
      d.rev++;
      return { ok: true, design: d, summary: `Added ${added.length} parts: ${added.join(", ")}` };
    }
    case "update_parts": {
      const done: string[] = [], refused: string[] = [], missing: string[] = [];
      for (const u of input.updates) {
        const p = d.parts.find((x) => x.id === u.id);
        if (!p) { missing.push(u.id); continue; }
        if (locked.has(p.id)) { refused.push(p.id); continue; }
        const err = checkMaterial(u.material);
        if (err) return { design, ok: false, summary: err };
        const { id, ...rest } = u;
        Object.assign(p, Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)));
        done.push(id);
      }
      d.rev++;
      return { ok: done.length > 0, design: d, summary: [done.length && `Updated ${done.join(", ")}`, refused.length && `Refused (locked by the maker): ${refused.join(", ")}`, missing.length && `Not found: ${missing.join(", ")}`].filter(Boolean).join(". ") };
    }
    case "move_parts": {
      const moved: string[] = [], refused: string[] = [];
      for (const id of input.ids) {
        const p = d.parts.find((x) => x.id === id);
        if (!p) continue;
        if (locked.has(id)) { refused.push(id); continue; }
        p.position = [p.position[0] + input.offset[0], p.position[1] + input.offset[1], p.position[2] + input.offset[2]];
        if (p.motion?.type === "hinge") p.motion.pivot = [p.motion.pivot[0] + input.offset[0], p.motion.pivot[1] + input.offset[1], p.motion.pivot[2] + input.offset[2]];
        moved.push(id);
      }
      d.rev++;
      return { ok: moved.length > 0, design: d, summary: `Moved ${moved.length} parts${refused.length ? `; refused locked: ${refused.join(", ")}` : ""}` };
    }
    case "remove_parts": {
      const ids = new Set<string>(input.ids);
      const refused = [...ids].filter((i) => locked.has(i));
      const before = d.parts.length;
      d.parts = d.parts.filter((p) => !ids.has(p.id) || locked.has(p.id));
      d.rev++;
      return { ok: true, design: d, summary: `Removed ${before - d.parts.length} parts${refused.length ? `; refused locked: ${refused.join(", ")}` : ""}` };
    }
    case "array_parts": {
      const src = d.parts.filter((p) => input.ids.includes(p.id));
      if (!src.length) return { design, ok: false, summary: "None of those ids exist." };
      const existing = new Set(d.parts.map((p) => p.id));
      const made: string[] = [];
      const sweep = input.totalAngle ?? 360;
      const step = input.mode === "radial" ? (sweep >= 359.9 ? sweep / (input.copies + 1) : sweep / input.copies) : 0;
      const [cx, cz] = input.center ?? [0, 0];
      for (let i = 1; i <= input.copies; i++) {
        for (const p of src) {
          const c = structuredClone(p);
          c.locked = undefined;
          c.id = uniqueId(existing, `${p.id}-${i + 1}`);
          existing.add(c.id);
          if (input.mode === "linear") {
            const o = input.offset ?? [0, 0, 0];
            c.position = [p.position[0] + o[0] * i, p.position[1] + o[1] * i, p.position[2] + o[2] * i];
          } else {
            const a = (step * i * Math.PI) / 180;
            const dx = p.position[0] - cx, dz = p.position[2] - cz;
            // rotation about +Y: x' = x cos + z sin, z' = -x sin + z cos
            c.position = [cx + dx * Math.cos(a) + dz * Math.sin(a), p.position[1], cz - dx * Math.sin(a) + dz * Math.cos(a)];
            const r = p.rotation ?? [0, 0, 0];
            c.rotation = [r[0], r[1] + step * i, r[2]];
          }
          c.name = `${p.name} ${i + 1}`;
          d.parts.push(c);
          made.push(c.id);
        }
      }
      d.rev++;
      return { ok: true, design: d, summary: `Created ${made.length} copies.` };
    }
    case "set_material": {
      const err = checkMaterial(input.material);
      if (err) return { design, ok: false, summary: err };
      let n = 0;
      for (const p of d.parts) {
        const hit = input.all || input.ids?.includes(p.id) || (input.roles && input.roles.includes(p.role));
        if (!hit || p.locked) continue;
        p.material = input.material;
        if (input.color) p.color = input.color; else delete p.color;
        n++;
      }
      d.rev++;
      return { ok: n > 0, design: d, summary: n ? `Applied ${input.material} to ${n} parts.` : "No matching parts." };
    }
    case "suggest_replies":
      return { ok: true, design, summary: "Shown to the maker.", replies: input.options };
  }
}

/** Compact JSON of the design for the model (numbers rounded). */
export function designForModel(d: Design): string {
  const round = (v: unknown): unknown => typeof v === "number" ? Math.round(v * 10) / 10 : Array.isArray(v) ? v.map(round) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, round(x)])) : v;
  return JSON.stringify({ name: d.name, category: d.category, template: d.template, parts: d.parts.map((p) => round(p)) });
}
