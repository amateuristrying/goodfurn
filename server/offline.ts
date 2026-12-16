import type { ChatEvent, ChatRequest, Design } from "../shared/types";
import { applyOp } from "../shared/ops";
import { MATERIALS } from "../shared/materials";
import { TEMPLATE_NAMES, type TemplateName, type TemplateParams } from "../shared/templates";
import { makersCheck } from "../shared/rules";

/**
 * Workshop mode: a small, deterministic planner used when no Claude key is configured.
 * It understands common furniture requests and edits by re-running the parametric templates,
 * so the studio is fully usable offline. Claude mode is far more capable (free-form parts, photos).
 */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const KIND_WORDS: [RegExp, TemplateName][] = [
  [/wardrobe|closet|almirah|armoire/, "wardrobe"],
  [/book ?(shelf|case)|shelving|shelf unit|étagère/, "bookshelf"],
  [/sideboard|credenza|buffet|cabinet/, "sideboard"],
  [/night ?stand|bedside/, "nightstand"],
  [/tv|media (unit|console)/, "tv_unit"],
  [/coffee table|cent(er|re) table/, "coffee_table"],
  [/side table|end table/, "side_table"],
  [/dining|kitchen table|table for/, "dining_table"],
  [/desk|workstation|study table/, "desk"],
  [/stool/, "stool"],
  [/bench/, "bench"],
  [/chair/, "chair"],
  [/\bbed\b|king|queen size/, "bed"],
  [/sofa|couch|settee/, "sofa"],
  [/table/, "coffee_table"],
];

function toMm(v: number, unit?: string): number {
  switch ((unit ?? "mm").toLowerCase()) {
    case "cm": return v * 10;
    case "m": return v * 1000;
    case "in": case "inch": case "inches": case "\"": return v * 25.4;
    case "ft": case "feet": case "foot": case "'": return v * 304.8;
    default: return v < 10 ? v * 1000 : v; // "2.1" is probably metres
  }
}

const NUM = String.raw`(\d+(?:\.\d+)?)\s*(mm|cm|m|in|inch|inches|ft|feet|foot)?`;

function parseDims(t: string): Partial<Record<"width" | "height" | "depth", number>> {
  const out: Partial<Record<"width" | "height" | "depth", number>> = {};
  const trip = t.match(new RegExp(`${NUM}\\s*[x×*]\\s*${NUM}\\s*[x×*]\\s*${NUM}`));
  if (trip) {
    out.width = toMm(+trip[1], trip[2] ?? trip[6]); out.height = toMm(+trip[3], trip[4] ?? trip[6]); out.depth = toMm(+trip[5], trip[6]);
    // Most people say W × D × H for tables; swap if the "height" is suspiciously large for a table.
  }
  for (const [key, words] of [["width", "width|wide|long|length"], ["height", "height|tall|high"], ["depth", "depth|deep"]] as const) {
    const a = t.match(new RegExp(`(?:${words})\\s*(?:of|:|=|is)?\\s*${NUM}`));
    const b = t.match(new RegExp(`${NUM}\\s*(?:${words})`));
    const m = a ?? b;
    if (m) out[key] = toMm(+m[1], m[2]);
  }
  return out;
}

function findMaterial(t: string): string | undefined {
  const alias: [RegExp, string][] = [
    [/smoked oak|dark oak/, "oak_smoked"], [/walnut veneer/, "walnut_veneer_ply"], [/oak veneer/, "oak_veneer_ply"], [/\boak\b/, "oak"],
    [/walnut/, "walnut"], [/teak/, "teak"], [/sheesham|rosewood/, "sheesham"], [/maple/, "maple"], [/\bash\b/, "ash"], [/cherry/, "cherry"],
    [/pine/, "pine"], [/mango/, "mango"], [/plywood|ply\b|birch/, "birch_ply"], [/mdf|paint(ed)?|lacquer/, "mdf_painted"], [/melamine/, "melamine_white"],
    [/black steel|steel|metal|iron/, "steel_black"], [/brass|gold/, "brass"], [/aluminium|aluminum/, "aluminium"], [/chrome/, "chrome"], [/copper/, "copper"],
    [/smoked glass/, "glass_smoked"], [/glass/, "glass_clear"], [/mirror/, "mirror"], [/black marble|nero/, "marble_nero"], [/marble/, "marble_carrara"],
    [/travertine/, "travertine"], [/terrazzo/, "terrazzo"], [/linen/, "linen"], [/boucl/, "boucle"], [/velvet/, "velvet"], [/black leather/, "leather_black"],
    [/leather/, "leather_cognac"], [/cane|rattan/, "rattan_cane"],
  ];
  for (const [re, id] of alias) if (re.test(t)) return id;
  return MATERIALS.find((m) => t.includes(m.name.toLowerCase()))?.id;
}

const COLORS: Record<string, string> = {
  white: "#f1efe9", black: "#1f1f21", grey: "#8d9096", gray: "#8d9096", green: "#56705a", sage: "#9aab8f", blue: "#3d5a80", navy: "#22314d",
  red: "#a43c32", terracotta: "#c0643f", yellow: "#e2b43c", mustard: "#c9a03a", pink: "#e0a9a2", beige: "#d9cbb3", cream: "#efe7d6", olive: "#6d6b3a",
};

export async function runWorkshopTurn(req: ChatRequest, send: (e: ChatEvent) => void) {
  const t = req.message.toLowerCase();
  let d: Design = req.design;
  const say = async (s: string) => { for (const w of s.split(/(?<= )/)) { send({ type: "text", delta: w }); await sleep(12); } };
  const tool = async (name: string, input: unknown) => {
    const id = Math.random().toString(36).slice(2);
    send({ type: "tool", id, name, status: "running" });
    await sleep(250);
    const r = applyOp(d, name, input);
    d = r.design;
    if (r.ok) send({ type: "design", design: d });
    if (r.replies) send({ type: "replies", options: r.replies });
    send({ type: "tool", id, name, status: r.ok ? "ok" : "error", summary: r.summary });
    return r;
  };

  if (req.images?.length && !t.trim()) {
    await say("I can see you've shared a photo, but reading photos needs Claude connected (add ANTHROPIC_API_KEY to goodfurn/.env). Tell me in words what it is — e.g. \"a walnut sideboard 1600 wide with 3 doors\" — and I'll build it.");
    return;
  }

  const kind = KIND_WORDS.find(([re]) => re.test(t))?.[1];
  const dims = parseDims(t);
  const mat = findMaterial(t);
  const colorWord = Object.keys(COLORS).find((c) => new RegExp(`\\b${c}\\b`).test(t));
  const isNew = /\b(create|make|build|design|new|i want|give me|draw)\b/.test(t) && kind;
  const current = d.template as { name: TemplateName; params: TemplateParams } | undefined;

  // ---------- new piece ----------
  if (isNew || (!d.parts.length && kind)) {
    const params: TemplateParams = { ...dims };
    if (mat) params.material = mat;
    if (colorWord) { params.color = COLORS[colorWord]; params.material ??= "mdf_painted"; }
    if (/sunflower|flower|petal|daisy|lotus/.test(t)) {
      params.topShape = "flower";
      params.petals = /lotus/.test(t) ? 10 : /daisy/.test(t) ? 18 : 16;
      params.material ??= "teak";
      params.secondaryMaterial ??= "teak";
      params.accentMaterial = "walnut";
    } else if (/\bround|circular/.test(t)) params.topShape = "round";
    else if (/oval/.test(t)) params.topShape = "oval";
    else if (/hex/.test(t)) params.topShape = "hexagon";
    const drawers = t.match(/(\d+)\s*drawers?/); if (drawers) params.drawers = +drawers[1];
    else if (/with (a )?drawers?/.test(t)) params.drawers = 2;
    const doors = t.match(/(\d+|two|three|four|single|one)\s*doors?/);
    if (doors) {
      const n = { one: 1, single: 1, two: 2, three: 3, four: 4 }[doors[1]] ?? +doors[1];
      params.compartments = n >= 3 ? n : n === 2 ? 1 : 1; params.doors = n === 2 ? "pair" : "single";
    }
    if (/no doors|open/.test(t)) params.doors = "none";
    const shelves = t.match(/(\d+)\s*shel(f|ves)/); if (shelves) params.shelves = +shelves[1];
    if (/tapered/.test(t)) params.legStyle = "tapered"; if (/turned/.test(t)) params.legStyle = "turned"; if (/hairpin|splay/.test(t)) params.legStyle = "splayed";
    if (/pedestal/.test(t)) params.base = "pedestal"; if (/trestle/.test(t)) params.base = "trestle";
    const seats = t.match(/(?:for|seats?)\s*(\d+)/);
    if (kind === "dining_table" && seats && !dims.width) params.width = Math.max(900, Math.ceil(+seats[1] / 2) * 600);
    // tables: users often give W×D×H
    if (kind && kind.includes("table") && dims.height && dims.depth && dims.height > 1000 && dims.depth < 1000) { const h = dims.depth; params.depth = dims.height; params.height = h; }
    await tool("build_from_template", { template: kind, params, ...(params.topShape === "flower" && /cent(er|re)/.test(t) ? { name: "Sunflower centre table" } : {}) });
    const issues = makersCheck(d).filter((i) => i.level === "warn");
    const warn = issues.length ? ` One thing from the bench: **${issues[0].title}** — ${issues[0].detail}` : "";
    await say(`Here's a first draft of your ${d.name.toLowerCase()} — ${d.parts.length} parts, built the way a workshop would.${warn} Tap any part to tweak it by hand, or tell me what to change.`);
    const opts = kind === "wardrobe" ? ["Add a vertical divider", "Add 2 drawers", "Use profile handles", "Make it walnut"]
      : kind.includes("table") ? ["Make it walnut", "Round top", "Turned legs", "Show the budget"]
      : ["Make it oak", "Make it wider", "Show the budget"];
    await tool("suggest_replies", { options: opts });
    return;
  }

  if (!d.parts.length) {
    await say("Tell me what you'd like to make — for example **\"a sunflower-shaped centre table in teak\"**, **\"wardrobe 1200 wide, 2100 tall, 600 deep\"** or **\"walnut dining table for 6\"**.");
    await tool("suggest_replies", { options: ["Sunflower centre table in teak", "Wardrobe 1200×2100×600", "Walnut dining table for 6", "Oak bookshelf"] });
    return;
  }

  // ---------- edits via template params ----------
  if (current && TEMPLATE_NAMES.includes(current.name)) {
    const p: TemplateParams = { ...current.params };
    const notes: string[] = [];
    const pct = t.match(/(\d+(?:\.\d+)?)\s*%/);
    if (/divider|partition/.test(t) && /add|put|insert/.test(t)) {
      if (!pct && !/middle|cent(er|re)|half/.test(t)) {
        await say("Where should the divider go? Measured from the left of the inner width.");
        await tool("suggest_replies", { options: ["At 50%", "At 40%", "At 33%", "At 60%"] });
        return;
      }
      const f = pct ? +pct[1] / 100 : 0.5;
      p.dividerPositions = [...(p.dividerPositions ?? []), f].sort();
      notes.push(`added a divider at ${Math.round(f * 100)}%`);
    } else if (pct && /^at|^\d/.test(t.trim())) {
      p.dividerPositions = [...(p.dividerPositions ?? []), +pct[1] / 100].sort();
      notes.push(`added a divider at ${pct[1]}%`);
    }
    if (/remove (the )?divider|no divider/.test(t)) { p.dividerPositions = []; p.compartments = 1; notes.push("removed the dividers"); }
    const sh = t.match(/(\d+|a|one|two|three)\s*(more )?shel(f|ves)/);
    if (sh && /add|more|with/.test(t)) { const n = ({ a: 1, one: 1, two: 2, three: 3 } as Record<string, number>)[sh[1]] ?? +sh[1]; p.shelves = (typeof p.shelves === "number" ? p.shelves : 0) + n; p.hangingRail = false; notes.push(`added ${n} shel${n > 1 ? "ves" : "f"}`); }
    const dr = t.match(/(\d+|a|one|two|three)\s*drawers?/);
    if (dr && /add|with/.test(t)) { const n = ({ a: 1, one: 1, two: 2, three: 3 } as Record<string, number>)[dr[1]] ?? +dr[1]; p.drawers = n; notes.push(`fitted ${n} drawer${n > 1 ? "s" : ""}`); }
    if (/remove (the )?doors|no doors/.test(t)) { p.doors = "none"; notes.push("took the doors off"); }
    else if (/doors?/.test(t) && /add|with/.test(t)) { p.doors = /pair|double|two/.test(t) ? "pair" : "auto"; notes.push("hung the doors"); }
    for (const h of ["bar", "knob", "profile", "recessed"] as const) if (new RegExp(h).test(t) && /handle|knob|pull|grip/.test(t)) { p.handle = h; notes.push(`switched to ${h} handles`); }
    const nd = parseDims(t);
    for (const k of ["width", "height", "depth"] as const) if (nd[k]) { p[k] = nd[k]; notes.push(`set ${k} to ${Math.round(nd[k]!)} mm`); }
    const by = t.match(/(wider|taller|deeper|shorter|narrower|longer)\s*(?:by\s*)?(\d+(?:\.\d+)?)\s*(mm|cm|m)?/);
    if (by) {
      const delta = toMm(+by[2], by[3] ?? "mm") * (/shorter|narrower/.test(by[1]) ? -1 : 1);
      const key = /wider|narrower|longer/.test(by[1]) ? "width" : /taller|shorter/.test(by[1]) ? "height" : "depth";
      p[key] = ((p[key] as number) ?? 1000) + delta; notes.push(`${by[1]} by ${Math.abs(Math.round(delta))} mm`);
    }
    if (/round/.test(t) && current.name.includes("table")) { p.topShape = "round"; notes.push("rounded the top"); }
    if (/flower|sunflower|petal/.test(t)) { p.topShape = "flower"; notes.push("cut the top into petals"); }
    if (/turned/.test(t)) { p.legStyle = "turned"; notes.push("turned the legs"); }
    if (/tapered/.test(t)) { p.legStyle = "tapered"; notes.push("tapered the legs"); }
    if (mat && !/handle/.test(t)) {
      if (/legs?|base|frame/.test(t)) { p.secondaryMaterial = mat; notes.push(`made the base ${mat.replace(/_/g, " ")}`); }
      else if (/front|door/.test(t)) { p.secondaryMaterial = mat; notes.push(`made the fronts ${mat.replace(/_/g, " ")}`); }
      else { p.material = mat; notes.push(`switched to ${mat.replace(/_/g, " ")}`); }
    }
    if (colorWord) { p.color = COLORS[colorWord]; if (!mat) p.secondaryMaterial = p.secondaryMaterial ?? "mdf_painted"; notes.push(`painted it ${colorWord}`); }

    if (notes.length) {
      await tool("build_from_template", { template: current.name, name: d.name, params: p });
      await say(`Done — ${notes.join(", ")}.`);
      const w = makersCheck(d).find((i) => i.level === "warn");
      if (w) await say(` Heads up: **${w.title}** — ${w.detail}`);
      return;
    }
  }

  if (/budget|cost|price|how much/.test(t)) {
    await say("Open **Budget & build plan** (top right) — it prices the timber, sheets, hardware and finish from the actual parts, and estimates the hours for one person or a team.");
    return;
  }

  await say("In workshop mode I understand common requests (new pieces, sizes, materials, dividers, shelves, drawers, doors, handles). For free-form ideas and photos, connect Claude by adding ANTHROPIC_API_KEY to goodfurn/.env. You can also click any part and edit it by hand.");
}
