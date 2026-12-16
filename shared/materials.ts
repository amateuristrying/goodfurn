import type { Stock } from "./types";

export type Pattern =
  | "wood" | "marble" | "terrazzo" | "fabric" | "boucle" | "leather" | "cane"
  | "brushed" | "metal" | "paint" | "glass" | "mirror" | "travertine" | "ply" | "rug";

export interface MaterialDef {
  id: string;
  name: string;
  stock: Stock;
  pattern: Pattern;
  /** Base, dark and light colours used by the procedural texture. */
  base: string;
  dark: string;
  light: string;
  roughness: number;
  metalness?: number;
  clearcoat?: number;
  /** Wood figure: ring density and how wavy it is. */
  figure?: { rings: number; warp: number; pores: number; contrast: number };
  /** How many mm one texture tile covers (0 = stretch one copy over the whole part, e.g. a rug). */
  tileMm?: number;
  /** Indicative price in USD. */
  price: { unit: "m3" | "m2" | "kg"; usd: number; refThickness?: number };
  density: number; // kg/m3
  tintable?: boolean;
  blurb: string;
}

const W = (o: Omit<MaterialDef, "stock" | "pattern" | "density"> & { density?: number }): MaterialDef => ({
  stock: "solid",
  pattern: "wood",
  density: 700,
  tileMm: 900,
  ...o,
});

export const MATERIALS: MaterialDef[] = [
  // ---------- solid hardwoods ----------
  W({ id: "oak", name: "White Oak", base: "#c4a071", dark: "#8f6a3f", light: "#dcc098", roughness: 0.55, clearcoat: 0.15,
    figure: { rings: 9, warp: 1.6, pores: 0.6, contrast: 0.55 }, price: { unit: "m3", usd: 3400 }, density: 750,
    blurb: "Hard, stable, open-grained. The default for honest furniture." }),
  W({ id: "oak_smoked", name: "Smoked Oak", base: "#6f5038", dark: "#3e2a1c", light: "#8e6a4c", roughness: 0.5, clearcoat: 0.15,
    figure: { rings: 9, warp: 1.6, pores: 0.6, contrast: 0.5 }, price: { unit: "m3", usd: 3900 }, density: 750,
    blurb: "Fumed oak — deep brown right through the fibre." }),
  W({ id: "walnut", name: "American Black Walnut", base: "#5e3d2a", dark: "#3a2418", light: "#80583c", roughness: 0.45, clearcoat: 0.25,
    figure: { rings: 7, warp: 2.4, pores: 0.35, contrast: 0.6 }, price: { unit: "m3", usd: 5100 }, density: 640,
    blurb: "Rich chocolate tones, superb for tops and statement pieces." }),
  W({ id: "teak", name: "Teak", base: "#a8723f", dark: "#6e4522", light: "#c79459", roughness: 0.45, clearcoat: 0.2,
    figure: { rings: 8, warp: 1.4, pores: 0.25, contrast: 0.45 }, price: { unit: "m3", usd: 11000 }, density: 660,
    blurb: "Golden, oily and weather-proof. Indoor or outdoor." }),
  W({ id: "sheesham", name: "Sheesham (Indian Rosewood)", base: "#7b4a2b", dark: "#4a2a17", light: "#a26a40", roughness: 0.45, clearcoat: 0.2,
    figure: { rings: 11, warp: 2.8, pores: 0.3, contrast: 0.7 }, price: { unit: "m3", usd: 1900 }, density: 770,
    blurb: "Dense, dramatic striping and great value." }),
  W({ id: "maple", name: "Hard Maple", base: "#e0c69c", dark: "#c3a578", light: "#efdcb9", roughness: 0.5, clearcoat: 0.2,
    figure: { rings: 6, warp: 1.1, pores: 0.05, contrast: 0.3 }, price: { unit: "m3", usd: 2700 }, density: 705,
    blurb: "Pale, tight and very hard. Clean Scandinavian look." }),
  W({ id: "ash", name: "Ash", base: "#d4b98e", dark: "#a88a5e", light: "#e6d2ad", roughness: 0.55, clearcoat: 0.12,
    figure: { rings: 10, warp: 1.8, pores: 0.55, contrast: 0.5 }, price: { unit: "m3", usd: 2500 }, density: 680,
    blurb: "Flexible and tough — ideal for chairs and bent parts." }),
  W({ id: "cherry", name: "Cherry", base: "#a45a3a", dark: "#723622", light: "#c27a55", roughness: 0.45, clearcoat: 0.25,
    figure: { rings: 7, warp: 1.5, pores: 0.08, contrast: 0.4 }, price: { unit: "m3", usd: 3900 }, density: 560,
    blurb: "Warm red-brown that deepens beautifully with age." }),
  W({ id: "pine", name: "Pine", base: "#ddb87d", dark: "#b8874b", light: "#ecd2a3", roughness: 0.6,
    figure: { rings: 13, warp: 2.2, pores: 0, contrast: 0.6 }, price: { unit: "m3", usd: 1100 }, density: 510,
    blurb: "Soft, affordable, characterful knots. Great for first builds." }),
  W({ id: "mango", name: "Mango Wood", base: "#b88c5c", dark: "#8a6238", light: "#d2a978", roughness: 0.55, clearcoat: 0.1,
    figure: { rings: 9, warp: 3.2, pores: 0.2, contrast: 0.55 }, price: { unit: "m3", usd: 1500 }, density: 600,
    blurb: "Sustainable, wild figure, popular for tables." }),

  // ---------- sheet goods ----------
  { id: "birch_ply", name: "Birch Plywood", stock: "sheet", pattern: "ply", base: "#e2c99c", dark: "#c9ab78", light: "#efdcb8",
    roughness: 0.6, figure: { rings: 4, warp: 3, pores: 0, contrast: 0.25 }, tileMm: 1200,
    price: { unit: "m2", usd: 32, refThickness: 18 }, density: 680, blurb: "Void-free birch ply with crisp layered edges." },
  { id: "oak_veneer_ply", name: "Oak-veneered Plywood", stock: "sheet", pattern: "wood", base: "#c7a678", dark: "#977046", light: "#ddc39d",
    roughness: 0.55, clearcoat: 0.15, figure: { rings: 9, warp: 1.6, pores: 0.5, contrast: 0.45 }, tileMm: 1000,
    price: { unit: "m2", usd: 42, refThickness: 18 }, density: 650, blurb: "Real oak face on a stable core — the cabinet maker's choice." },
  { id: "walnut_veneer_ply", name: "Walnut-veneered Plywood", stock: "sheet", pattern: "wood", base: "#5e3d2a", dark: "#3a2418", light: "#80583c",
    roughness: 0.45, clearcoat: 0.25, figure: { rings: 7, warp: 2.4, pores: 0.3, contrast: 0.55 }, tileMm: 1000,
    price: { unit: "m2", usd: 58, refThickness: 18 }, density: 650, blurb: "Walnut looks at a sheet-goods price." },
  { id: "mdf_painted", name: "Painted MDF", stock: "sheet", pattern: "paint", base: "#ebe5da", dark: "#d8d1c4", light: "#f5f1ea",
    roughness: 0.38, clearcoat: 0.35, tintable: true, price: { unit: "m2", usd: 16, refThickness: 18 }, density: 750,
    blurb: "Perfectly flat for spray-painted doors and carcasses. Pick any colour." },
  { id: "melamine_white", name: "White Melamine Board", stock: "sheet", pattern: "paint", base: "#f2f1ee", dark: "#e4e2dd", light: "#fafaf8",
    roughness: 0.3, clearcoat: 0.2, price: { unit: "m2", usd: 19, refThickness: 18 }, density: 720,
    blurb: "Pre-finished, wipe-clean interiors." },

  // ---------- metals ----------
  { id: "steel_black", name: "Powder-coated Black Steel", stock: "metal", pattern: "metal", base: "#202022", dark: "#131314", light: "#2c2c2f",
    roughness: 0.55, metalness: 0.6, clearcoat: 0.2, tintable: true, price: { unit: "kg", usd: 4 }, density: 7850, blurb: "Slim, strong frames and legs." },
  { id: "brass", name: "Brushed Brass", stock: "metal", pattern: "brushed", base: "#b9913f", dark: "#8f6c28", light: "#d8b462",
    roughness: 0.32, metalness: 1, price: { unit: "kg", usd: 14 }, density: 8500, blurb: "Warm golden hardware and accents." },
  { id: "aluminium", name: "Brushed Aluminium", stock: "metal", pattern: "brushed", base: "#c4c6c8", dark: "#9ea1a4", light: "#e0e2e4",
    roughness: 0.3, metalness: 1, price: { unit: "kg", usd: 8 }, density: 2700, blurb: "Light, cool-toned profile handles." },
  { id: "chrome", name: "Polished Chrome", stock: "metal", pattern: "metal", base: "#e8e8ea", dark: "#c8c8ca", light: "#ffffff",
    roughness: 0.06, metalness: 1, price: { unit: "kg", usd: 10 }, density: 7850, blurb: "Mirror-bright tube and fittings." },
  { id: "copper", name: "Aged Copper", stock: "metal", pattern: "brushed", base: "#b06a43", dark: "#7c4428", light: "#d08a5e",
    roughness: 0.35, metalness: 1, price: { unit: "kg", usd: 16 }, density: 8900, blurb: "Rosy metal that patinas over time." },

  // ---------- glass ----------
  { id: "glass_clear", name: "Clear Toughened Glass", stock: "glass", pattern: "glass", base: "#e9f2f1", dark: "#cfe0de", light: "#ffffff",
    roughness: 0.02, price: { unit: "m2", usd: 70, refThickness: 10 }, density: 2500, blurb: "10 mm toughened, polished edges." },
  { id: "glass_smoked", name: "Smoked Glass", stock: "glass", pattern: "glass", base: "#6e6a66", dark: "#4a4744", light: "#8a8682",
    roughness: 0.04, price: { unit: "m2", usd: 85, refThickness: 10 }, density: 2500, blurb: "Bronze-grey tint, very elegant." },
  { id: "mirror", name: "Mirror", stock: "glass", pattern: "mirror", base: "#dfe3e6", dark: "#c0c5c9", light: "#ffffff",
    roughness: 0.02, metalness: 1, price: { unit: "m2", usd: 55, refThickness: 6 }, density: 2500, blurb: "Silvered 6 mm float glass." },

  // ---------- stone ----------
  { id: "marble_carrara", name: "Carrara Marble", stock: "stone", pattern: "marble", base: "#efede9", dark: "#8e9196", light: "#fbfaf8",
    roughness: 0.18, clearcoat: 0.5, tileMm: 1400, price: { unit: "m2", usd: 190, refThickness: 20 }, density: 2700,
    blurb: "White marble with soft grey veining." },
  { id: "marble_nero", name: "Nero Marquina Marble", stock: "stone", pattern: "marble", base: "#1d1d1f", dark: "#e9e7e2", light: "#2a2a2d",
    roughness: 0.15, clearcoat: 0.55, tileMm: 1400, price: { unit: "m2", usd: 240, refThickness: 20 }, density: 2700,
    blurb: "Black marble with bright white veins." },
  { id: "travertine", name: "Travertine", stock: "stone", pattern: "travertine", base: "#d9c7a8", dark: "#b49e7c", light: "#e8dbc4",
    roughness: 0.55, tileMm: 1200, price: { unit: "m2", usd: 150, refThickness: 20 }, density: 2400,
    blurb: "Warm, porous banded stone — very on-trend." },
  { id: "terrazzo", name: "Terrazzo", stock: "stone", pattern: "terrazzo", base: "#e9e4dc", dark: "#7b6a5c", light: "#f6f2ec",
    roughness: 0.3, clearcoat: 0.3, tileMm: 800, price: { unit: "m2", usd: 160, refThickness: 20 }, density: 2400,
    blurb: "Chips of marble set in a pale binder." },

  // ---------- soft goods ----------
  { id: "linen", name: "Washed Linen", stock: "fabric", pattern: "fabric", base: "#d8cdb9", dark: "#b8ac96", light: "#e8dfcf",
    roughness: 0.9, tintable: true, tileMm: 120, price: { unit: "m2", usd: 32 }, density: 300, blurb: "Breathable, relaxed texture." },
  { id: "boucle", name: "Bouclé", stock: "fabric", pattern: "boucle", base: "#ece6da", dark: "#cfc6b6", light: "#f8f4ec",
    roughness: 0.95, tintable: true, tileMm: 90, price: { unit: "m2", usd: 48 }, density: 300, blurb: "Looped, cloud-like upholstery." },
  { id: "velvet", name: "Cotton Velvet", stock: "fabric", pattern: "fabric", base: "#3f5a46", dark: "#2a3e30", light: "#577a5f",
    roughness: 0.75, tintable: true, tileMm: 60, price: { unit: "m2", usd: 55 }, density: 350, blurb: "Deep pile with a soft sheen." },
  { id: "leather_cognac", name: "Cognac Leather", stock: "fabric", pattern: "leather", base: "#9a5a2e", dark: "#6c3b1b", light: "#b87442",
    roughness: 0.55, tileMm: 220, price: { unit: "m2", usd: 95 }, density: 900, blurb: "Full-grain, ages into a patina." },
  { id: "leather_black", name: "Black Leather", stock: "fabric", pattern: "leather", base: "#1e1b19", dark: "#0f0d0c", light: "#2d2926",
    roughness: 0.5, tileMm: 220, price: { unit: "m2", usd: 95 }, density: 900, blurb: "Classic, hard-wearing." },
  { id: "rattan_cane", name: "Rattan Cane Webbing", stock: "cane", pattern: "cane", base: "#d8b47a", dark: "#a07a43", light: "#ead09d",
    roughness: 0.6, tileMm: 60, price: { unit: "m2", usd: 34 }, density: 400, blurb: "Open-weave cane for doors and seats." },
  { id: "rug_persian", name: "Hand-knotted Persian Rug", stock: "fabric", pattern: "rug", base: "#9c1d22", dark: "#1d1b3c", light: "#ecdcb8",
    roughness: 0.96, tileMm: 0, price: { unit: "m2", usd: 420 }, density: 1600, blurb: "Wool pile, medallion field, navy border. Lay it under the set." },
];

export const MATERIAL_MAP: Record<string, MaterialDef> = Object.fromEntries(MATERIALS.map((m) => [m.id, m]));

export function getMaterialDef(id: string): MaterialDef {
  if (MATERIAL_MAP[id]) return MATERIAL_MAP[id];
  // Custom textures and unknown ids fall back to a sensible stock for costing.
  return { ...MATERIAL_MAP.oak, id, name: id.startsWith("custom:") ? "Custom texture" : id };
}

export function materialCatalogText(): string {
  return MATERIALS.map((m) => `${m.id} (${m.name}; ${m.stock}${m.tintable ? "; tintable" : ""})`).join(", ");
}
