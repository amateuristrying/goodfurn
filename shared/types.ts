import { z } from "zod";

/**
 * GoodFurn design model.
 * Units: millimetres. Y is up, the floor is y = 0, the front of a piece faces +Z,
 * and the origin sits at the centre of the piece's footprint.
 */

export const Vec3 = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3 = z.infer<typeof Vec3>;

export const Point2 = z.tuple([z.number(), z.number()]);

export const Profile = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("rect"),
    w: z.number().positive().describe("size along X"),
    d: z.number().positive().describe("size along Z"),
    radius: z.number().min(0).optional().describe("corner radius"),
  }),
  z.object({ kind: z.literal("circle"), r: z.number().positive() }),
  z.object({ kind: z.literal("ellipse"), rx: z.number().positive(), rz: z.number().positive() }),
  z.object({
    kind: z.literal("superellipse"),
    rx: z.number().positive(),
    rz: z.number().positive(),
    n: z.number().min(2).max(12).describe("2 = ellipse, 4+ = soft rectangle"),
  }),
  z.object({
    kind: z.literal("flower"),
    petals: z.number().int().min(3).max(48),
    rInner: z.number().positive().describe("radius at the valleys between petals"),
    rOuter: z.number().positive().describe("radius at the petal tips"),
    roundness: z.number().min(0).max(1).optional().describe("0 = pointed petals, 1 = round petals"),
  }),
  z.object({
    kind: z.literal("ring"),
    rOuter: z.number().positive(),
    rInner: z.number().positive(),
  }),
  z.object({
    kind: z.literal("polygon"),
    points: z.array(Point2).min(3).describe("[x, z] outline points in mm, counter-clockwise, centred near 0,0"),
  }),
]);
export type Profile = z.infer<typeof Profile>;

export const Shape = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("box"),
    size: Vec3.describe("[width X, height Y, depth Z] in mm"),
    edgeRadius: z.number().min(0).optional().describe("rounded-over edge radius, default 1.5"),
  }),
  z.object({
    type: z.literal("cylinder"),
    radiusTop: z.number().positive(),
    radiusBottom: z.number().positive(),
    height: z.number().positive(),
    segments: z.number().int().min(3).max(96).optional().describe("use 4 or 6 for faceted legs"),
  }),
  z.object({
    type: z.literal("extrusion"),
    profile: Profile.describe("2D outline in the XZ plane"),
    thickness: z.number().positive().describe("extruded along Y"),
    bevel: z.number().min(0).optional().describe("edge bevel in mm, default 2"),
  }),
  z.object({
    type: z.literal("lathe"),
    points: z.array(Point2).min(2).describe("[radius, y] pairs from bottom to top, y relative to position"),
  }),
  z.object({
    type: z.literal("torus"),
    radius: z.number().positive(),
    tube: z.number().positive(),
    arc: z.number().min(1).max(360).optional().describe("degrees, default 360; lies flat in XZ"),
  }),
  z.object({ type: z.literal("sphere"), radius: z.number().positive() }),
]);
export type Shape = z.infer<typeof Shape>;

export const ROLES = [
  "top", "leg", "apron", "rail", "stretcher", "side_panel", "top_panel", "bottom_panel",
  "back_panel", "shelf", "divider", "door", "drawer_front", "drawer_box", "plinth", "handle",
  "seat", "backrest", "armrest", "cushion", "frame", "slat", "glass", "mirror", "base",
  "hanging_rail", "headboard", "mattress", "inlay", "decor", "other",
] as const;
export const Role = z.enum(ROLES);
export type Role = z.infer<typeof Role>;

export const JOINERY = [
  "mortise_tenon", "dowel", "dovetail", "biscuit", "pocket_screw", "confirmat_screw",
  "half_lap", "bridle", "welded", "bolted", "glued", "none",
] as const;
export const Joinery = z.enum(JOINERY);
export type Joinery = z.infer<typeof Joinery>;

export const Motion = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("hinge"),
    pivot: Vec3.describe("a point on the hinge axis, world mm"),
    axis: z.enum(["x", "y", "z"]),
    angle: z.number().describe("opening angle in degrees (sign = direction)"),
  }),
  z.object({ type: z.literal("slide"), offset: Vec3.describe("open travel in mm") }),
]);
export type Motion = z.infer<typeof Motion>;

export const Part = z.object({
  id: z.string().min(1).describe("short unique slug, e.g. 'leg-fl' or 'shelf-2'"),
  name: z.string().describe("human name, e.g. 'Front left leg'"),
  role: Role,
  shape: Shape,
  position: Vec3.describe("centre of the part in mm (lathe: base of its axis)"),
  rotation: Vec3.optional().describe("Euler XYZ in degrees"),
  material: z.string().describe("material id from the catalog"),
  color: z.string().optional().describe("hex colour tint, mainly for paint, lacquer and fabric"),
  joinery: Joinery.optional(),
  motion: Motion.optional(),
  locked: z.boolean().optional(),
});
export type Part = z.infer<typeof Part>;

export const TemplateRef = z.object({
  name: z.string(),
  params: z.record(z.string(), z.any()),
});

export interface Design {
  id: string;
  name: string;
  category: string;
  notes?: string;
  parts: Part[];
  template?: { name: string; params: Record<string, unknown> };
  rev: number;
}

export interface CustomMaterial {
  id: string; // "custom:..."
  name: string;
  dataUrl: string;
  stock: Stock;
  tileMm: number;
}

export type Stock = "solid" | "sheet" | "metal" | "glass" | "stone" | "fabric" | "cane";

export function emptyDesign(name = "Untitled piece", category = "furniture"): Design {
  return { id: Math.random().toString(36).slice(2, 10), name, category, parts: [], rev: 0 };
}

/* ---------- streaming protocol between server and studio ---------- */

export type ChatEvent =
  | { type: "mode"; mode: "claude" | "workshop"; model?: string }
  | { type: "text"; delta: string }
  | { type: "tool"; id: string; name: string; status: "running" | "ok" | "error"; summary?: string }
  | { type: "design"; design: Design }
  | { type: "replies"; options: string[] }
  | { type: "error"; message: string }
  | { type: "done" };

export interface ChatRequest {
  sessionId: string;
  message: string;
  images?: { mediaType: string; data: string }[];
  design: Design;
  humanEdits?: string[];
}
