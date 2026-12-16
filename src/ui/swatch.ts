import type { CSSProperties } from "react";
import type { CustomMaterial } from "../../shared/types";
import { getMaterialDef } from "../../shared/materials";

/** CSS for a material swatch. Kept free of three.js and the studio store so the landing page stays light. */
export function swatchStyle(id: string, color?: string, custom: Record<string, CustomMaterial> = {}): CSSProperties {
  if (id.startsWith("custom:")) {
    const c = custom[id];
    return c ? { backgroundImage: `url(${c.dataUrl})`, backgroundSize: "cover" } : {};
  }
  const m = getMaterialDef(id);
  const base = color ?? m.base;
  if (m.pattern === "wood" || m.pattern === "ply")
    return { background: `repeating-linear-gradient(8deg, ${m.light} 0 3px, ${base} 3px 9px, ${m.dark} 9px 11px, ${base} 11px 16px)` };
  if (m.pattern === "marble") return { background: `linear-gradient(135deg, ${m.light} 40%, ${m.dark} 42%, ${m.light} 46%, ${m.base} 70%, ${m.dark} 71%, ${m.light} 74%)` };
  if (m.pattern === "brushed" || m.pattern === "metal" || m.pattern === "mirror") return { background: `linear-gradient(160deg, ${m.light}, ${base} 50%, ${m.dark})` };
  if (m.pattern === "glass") return { background: `linear-gradient(135deg, ${m.light}cc, ${m.base}88 60%, ${m.dark}aa)` };
  if (m.pattern === "rug") return { background: `radial-gradient(ellipse 34% 30% at 50% 50%, ${m.light} 0 22%, ${m.dark} 24% 46%, ${m.base} 48%), linear-gradient(${m.base}, ${m.base}) padding-box`, boxShadow: `inset 0 0 0 4px ${m.dark}` };
  if (m.pattern === "cane") return { background: `repeating-linear-gradient(45deg, ${m.base} 0 3px, ${m.dark} 3px 6px), ${m.base}` };
  if (m.pattern === "terrazzo") return { background: `radial-gradient(circle at 30% 30%, #b9705a 0 3px, transparent 4px), radial-gradient(circle at 70% 60%, #6f6a63 0 4px, transparent 5px), radial-gradient(circle at 50% 80%, #9aa59a 0 2px, transparent 3px), ${m.base}` };
  return { background: `linear-gradient(160deg, ${color ?? m.light}, ${base})` };
}
