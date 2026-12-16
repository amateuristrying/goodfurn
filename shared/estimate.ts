import type { Design, Part } from "./types";
import { getMaterialDef } from "./materials";
import { isCurvedProfile, profilePerimeter, shapeSurface, shapeVolume, stockDims } from "./geom";

export const CURRENCIES = {
  USD: { symbol: "$", rate: 1, hourly: 38 },
  INR: { symbol: "₹", rate: 85, hourly: 450 },
  EUR: { symbol: "€", rate: 0.92, hourly: 34 },
  GBP: { symbol: "£", rate: 0.78, hourly: 30 },
  AED: { symbol: "AED ", rate: 3.67, hourly: 95 },
} as const;
export type Currency = keyof typeof CURRENCIES;

export type Skill = "hobbyist" | "pro" | "cnc";
export const SKILL: Record<Skill, { label: string; factor: number; note: string }> = {
  hobbyist: { label: "Weekend maker", factor: 1.8, note: "Hand tools + a few power tools" },
  pro: { label: "Professional joiner", factor: 1.0, note: "Full workshop, table saw, router" },
  cnc: { label: "Workshop with CNC", factor: 0.62, note: "CNC panel cutting, edge bander" },
};

export interface EstimateOptions {
  currency: Currency;
  hourlyRate: number; // in the chosen currency
  team: number;
  skill: Skill;
  coats: number;
  hoursPerDay: number;
  wastePct: number; // extra on top of default waste factors, -10..+30
}

export interface MaterialLine { material: string; name: string; stock: string; qty: string; cost: number; detail: string }
export interface LaborLine { task: string; hours: number }
export interface CutRow { id: string; name: string; material: string; l: number; w: number; t: number; qty: number }

export interface Estimate {
  materials: MaterialLine[];
  hardware: { item: string; qty: number; cost: number }[];
  finish: { area: number; cost: number };
  labor: LaborLine[];
  laborHours: number; // person-hours incl. coordination overhead
  calendarDays: number;
  dryingDays: number;
  teamEfficiency: number;
  totals: { materials: number; hardware: number; finish: number; labor: number; all: number };
  weightKg: number;
  cutList: CutRow[];
  sheetsNeeded: { name: string; sheets: number; thickness: number }[];
  boardFeet: number;
}

const SHEET_M2 = 2.44 * 1.22;
const HOLLOW_ROLES = new Set(["leg", "frame", "rail", "stretcher", "base"]);

export function estimate(d: Design, o: EstimateOptions): Estimate {
  const cur = CURRENCIES[o.currency];
  const fx = (usd: number) => usd * cur.rate;
  const extraWaste = 1 + o.wastePct / 100;
  const solidByMat = new Map<string, { vol: number; parts: number }>();
  const sheetByMat = new Map<string, { area: number; thickness: number; name: string; matId: string }>();
  const areaByMat = new Map<string, { area: number; mat: string }>();
  const metalByMat = new Map<string, number>();
  let weight = 0, finishArea = 0, boardFeet = 0;
  const labor: Record<string, number> = {};
  const add = (k: string, h: number) => { labor[k] = (labor[k] ?? 0) + h; };

  let doors = 0, drawers = 0, handles = 0, shelves = 0, joints = 0;
  for (const p of d.parts) {
    if (p.role === "mattress") continue;
    const m = getMaterialDef(p.material);
    const vol = shapeVolume(p.shape) / 1e9; // m3
    const surf = shapeSurface(p.shape) / 1e6; // m2
    const [L, Wd, T] = stockDims(p.shape);
    const faceArea = (L * Wd) / 1e6;

    switch (m.stock) {
      case "solid": {
        const e = solidByMat.get(m.id) ?? { vol: 0, parts: 0 };
        e.vol += vol; e.parts++; solidByMat.set(m.id, e);
        weight += vol * m.density;
        finishArea += surf;
        add("Rough cut, plane & dimension", 0.35 + vol * 40);
        break;
      }
      case "sheet": {
        // Thick "blocks" of sheet material are really hollow boxes built from panels.
        const hollow = p.role === "drawer_box" || T > 40;
        const th = p.role === "drawer_box" ? 12 : hollow ? 18 : Math.round(T);
        const area = hollow ? (p.role === "drawer_box" ? surf - (L * Wd) / 1e6 : surf) : faceArea;
        const key = `${m.id}|${th}`;
        const e = sheetByMat.get(key) ?? { area: 0, thickness: th, name: m.name, matId: m.id };
        e.area += area; sheetByMat.set(key, e);
        weight += hollow ? area * th / 1000 * m.density : vol * m.density;
        if (m.pattern !== "paint" || m.id === "mdf_painted") finishArea += faceArea * 2;
        add("Panel cutting", 0.18);
        if (p.role !== "back_panel" && p.role !== "drawer_box") add("Edge banding", (2 * (L + Wd)) / 1000 * 0.09);
        break;
      }
      case "metal": {
        const kg = vol * m.density * (HOLLOW_ROLES.has(p.role) ? 0.22 : p.role === "handle" ? 0.6 : 1);
        metalByMat.set(m.id, (metalByMat.get(m.id) ?? 0) + kg);
        weight += kg;
        if (p.role !== "handle" && p.role !== "hanging_rail") add("Metal fabrication & welding", 0.7 + kg * 0.05);
        break;
      }
      case "glass": case "stone": case "fabric": case "cane": {
        const isFabric = m.stock === "fabric";
        const area = isFabric ? surf : faceArea;
        const e = areaByMat.get(m.id) ?? { area: 0, mat: m.id };
        e.area += area * (m.price.refThickness ? Math.max(1, T / m.price.refThickness) : 1);
        areaByMat.set(m.id, e);
        weight += vol * (isFabric ? 40 : m.density); // foam-filled upholstery is light
        if (isFabric) add("Upholstery (frame, foam, cover)", 0.8 + surf * 1.4);
        else if (m.stock === "cane") add("Cane webbing install", 0.6 + area * 1.5);
        else if (m.stock === "stone") add("Stone templating & fitting", 0.8);
        else add("Glass fitting", 0.4);
        break;
      }
    }

    // shaping
    if (p.shape.type === "extrusion" && isCurvedProfile(p.shape.profile) && m.stock !== "glass" && m.stock !== "stone") {
      const perim = profilePerimeter(p.shape.profile) / 1000;
      add("Template, bandsaw & flush-trim curves", 0.6 + perim * 0.55 + (p.shape.profile.kind === "flower" ? p.shape.profile.petals * 0.12 : 0));
    }
    if (p.shape.type === "lathe" && m.stock !== "metal") add("Turning on the lathe", p.role === "handle" ? 0.4 : 1.2 + L / 1000);
    if (p.shape.type === "cylinder" && m.stock === "solid") add("Shaping round / tapered parts", 0.5 + L / 1000 * 0.4);
    if (p.shape.type === "box" && m.stock === "solid" && p.shape.size && p.rotation?.some((r) => Math.abs(r) % 90 > 1)) add("Angled joinery setup", 0.4);

    // joinery
    const jh: Record<string, number> = { mortise_tenon: 0.9, dovetail: 1.6, bridle: 0.8, half_lap: 0.5, dowel: 0.25, biscuit: 0.2, pocket_screw: 0.1, confirmat_screw: 0.12, bolted: 0.3, welded: 0, glued: 0.05, none: 0 };
    if (p.joinery) {
      const ends = ["apron", "rail", "stretcher", "divider", "shelf", "slat", "backrest"].includes(p.role) ? 2 : p.role === "leg" ? 1 : 1;
      add("Joinery", (jh[p.joinery] ?? 0.2) * ends);
      joints += ends;
    }
    if (p.role === "door") doors++;
    if (p.role === "drawer_front") drawers++;
    if (p.role === "handle" && !p.id.includes("-post")) handles++;
    if (p.role === "shelf") shelves++;
  }
  add("Fit doors, hinges & align", doors * 0.7);
  add("Build & fit drawers", drawers * 1.6);
  add("Fit handles", handles * 0.15);
  add("Dry fit, glue-up & assembly", 1 + d.parts.length * 0.12);
  add("Sanding & finishing", finishArea * (0.3 + 0.22 * o.coats));
  add("Final inspection & protection", 0.5);

  // ---- materials ----
  const materials: MaterialLine[] = [];
  for (const [id, e] of solidByMat) {
    const m = getMaterialDef(id);
    const buy = e.vol * 1.3 * extraWaste; // 30% waste for rough timber
    boardFeet += buy * 423.8;
    materials.push({ material: id, name: m.name, stock: "Solid timber", qty: `${(buy * 423.8).toFixed(1)} bd ft · ${buy.toFixed(3)} m³`, cost: fx(buy * m.price.usd), detail: `${e.parts} parts, 30% waste allowance` });
  }
  const sheetsNeeded: Estimate["sheetsNeeded"] = [];
  for (const [, e] of sheetByMat) {
    const m = getMaterialDef(e.matId);
    const sheets = Math.max(1, Math.ceil((e.area * 1.15 * extraWaste) / SHEET_M2 * 2) / 2);
    sheetsNeeded.push({ name: e.name, sheets, thickness: e.thickness });
    const perSheet = m.price.usd * SHEET_M2 * (e.thickness / (m.price.refThickness ?? 18));
    materials.push({ material: e.matId, name: `${e.name} ${e.thickness} mm`, stock: "Sheet", qty: `${sheets} sheet${sheets === 1 ? "" : "s"} (2440×1220)`, cost: fx(sheets * perSheet), detail: `${e.area.toFixed(2)} m² of parts` });
  }
  for (const [id, kg] of metalByMat) {
    const m = getMaterialDef(id);
    materials.push({ material: id, name: m.name, stock: "Metal", qty: `${kg.toFixed(1)} kg`, cost: fx(kg * m.price.usd * 1.1 + 6), detail: "tube/bar stock incl. offcuts" });
  }
  for (const [id, e] of areaByMat) {
    const m = getMaterialDef(id);
    const extra = m.stock === "fabric" ? 1.35 : 1.1;
    materials.push({ material: id, name: m.name, stock: m.stock[0].toUpperCase() + m.stock.slice(1), qty: `${(e.area * extra).toFixed(2)} m²`, cost: fx(e.area * extra * m.price.usd + (m.stock === "fabric" ? e.area * 18 : 0)), detail: m.stock === "fabric" ? "incl. foam & batting" : "cut to size" });
  }

  // ---- hardware ----
  const hardware: Estimate["hardware"] = [];
  const hinges = d.parts.filter((p) => p.role === "door").reduce((n, p) => { const h = stockDims(p.shape)[0]; return n + (h > 2000 ? 4 : h > 1000 ? 3 : 2); }, 0);
  if (hinges) hardware.push({ item: "Soft-close concealed hinges", qty: hinges, cost: fx(hinges * 6.5) });
  if (drawers) hardware.push({ item: "Soft-close drawer runners (pair)", qty: drawers, cost: fx(drawers * 24) });
  if (shelves) hardware.push({ item: "Shelf pins / supports", qty: shelves * 4, cost: fx(shelves * 4 * 0.4) });
  if (d.parts.some((p) => p.role === "hanging_rail")) hardware.push({ item: "Rail end supports", qty: d.parts.filter((p) => p.role === "hanging_rail").length * 2, cost: fx(d.parts.filter((p) => p.role === "hanging_rail").length * 6) });
  if (d.category === "bed") hardware.push({ item: "Bed bolts & brackets", qty: 4, cost: fx(26) });
  hardware.push({ item: "Glue, fixings, abrasives", qty: 1, cost: fx(12 + joints * 0.6 + d.parts.length * 0.3) });
  if (["wardrobe", "bookshelf"].includes(d.category)) hardware.push({ item: "Anti-tip wall anchor", qty: 1, cost: fx(8) });

  // ---- finish ----
  const finish = { area: finishArea, cost: fx(finishArea * o.coats * 3.2 + 10) };

  // ---- labour & team ----
  const skill = SKILL[o.skill].factor;
  const laborLines: LaborLine[] = Object.entries(labor).map(([task, h]) => ({ task, hours: h * skill })).filter((l) => l.hours > 0.05).sort((a, b) => b.hours - a.hours);
  const workHours = laborLines.reduce((s, l) => s + l.hours, 0);
  const n = Math.max(1, Math.round(o.team));
  const eff = 1 / (1 + 0.14 * (n - 1)); // coordination overhead per extra person
  const personHours = workHours / eff;
  // Some work is sequential (glue-ups, finishing, final assembly) and doesn't parallelise.
  const sequential = (labor["Dry fit, glue-up & assembly"] ?? 0) * skill * 0.6 + (labor["Sanding & finishing"] ?? 0) * skill * 0.35;
  const parallel = Math.max(0, workHours - sequential);
  const wallHours = sequential + parallel / (n * eff);
  const dryingDays = o.coats * 0.5;
  const calendarDays = wallHours / o.hoursPerDay + dryingDays;

  const totals = {
    materials: materials.reduce((s, m) => s + m.cost, 0),
    hardware: hardware.reduce((s, h) => s + h.cost, 0),
    finish: finish.cost,
    labor: personHours * o.hourlyRate,
    all: 0,
  };
  totals.all = totals.materials + totals.hardware + totals.finish + totals.labor;

  // ---- cut list (grouped identical parts) ----
  const rows = new Map<string, CutRow>();
  for (const p of d.parts) {
    if (p.role === "mattress" || p.role === "handle") continue;
    const [l, w, t] = stockDims(p.shape).map((v) => Math.round(v));
    const key = `${p.material}|${l}|${w}|${t}|${p.name.replace(/\s*\d+.*$/, "")}`;
    const r = rows.get(key);
    if (r) r.qty++;
    else rows.set(key, { id: p.id, name: p.name, material: getMaterialDef(p.material).name, l, w, t, qty: 1 });
  }
  const cutList = [...rows.values()].sort((a, b) => b.l * b.w - a.l * a.w);

  return { materials, hardware, finish, labor: laborLines, laborHours: personHours, calendarDays, dryingDays, teamEfficiency: eff, totals, weightKg: weight, cutList, sheetsNeeded, boardFeet };
}

export function money(v: number, c: Currency): string {
  const s = CURRENCIES[c].symbol;
  const digits = v >= 1000 ? 0 : v >= 100 ? 0 : 2;
  return s + v.toLocaleString(c === "INR" ? "en-IN" : "en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function cutListCSV(e: Estimate): string {
  const head = "Part,Material,Length (mm),Width (mm),Thickness (mm),Qty";
  return [head, ...e.cutList.map((r) => [r.name, r.material, r.l, r.w, r.t, r.qty].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\n");
}

export function partHuman(p: Part) { return p.name; }
