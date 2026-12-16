import * as THREE from "three";
import type { MaterialDef } from "../../shared/materials";

/* Procedural, photographic-ish textures generated on a canvas — no downloads needed. */

function hash(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function smooth(t: number) { return t * t * (3 - 2 * t); }
function vnoise(x: number, y: number, seed: number, wrapX = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const X0 = wrapX ? ((xi % wrapX) + wrapX) % wrapX : xi, X1 = wrapX ? (((xi + 1) % wrapX) + wrapX) % wrapX : xi + 1;
  const a = hash(X0, yi, seed), b = hash(X1, yi, seed), c = hash(X0, yi + 1, seed), d = hash(X1, yi + 1, seed);
  const u = smooth(xf), v = smooth(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number, seed: number, oct = 4, wrapX = 0) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f, seed + i * 17, wrapX * f); f *= 2; a *= 0.5; }
  return s / (1 - 0.5 ** oct);
}
function hex(c: string): [number, number, number] {
  const n = parseInt(c.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export interface TexSet { map: THREE.Texture; bump?: THREE.Texture; rough?: THREE.Texture; alpha?: THREE.Texture }

function toTexture(canvas: HTMLCanvasElement, color: boolean) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

function grayCanvas(w: number, h: number, values: Float32Array) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < values.length; i++) {
    const v = Math.max(0, Math.min(255, values[i] * 255));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Wood: grain runs along U (texture X). */
function wood(m: MaterialDef, tint?: string): TexSet {
  const W = 1024, H = 512;
  const f = m.figure ?? { rings: 8, warp: 1.6, pores: 0.3, contrast: 0.5 };
  const base = hex(tint ?? m.base), dark = hex(m.dark), light = hex(m.light);
  const c = makeCanvas(W, H), ctx = c.getContext("2d")!;
  const img = ctx.createImageData(W, H);
  const bump = new Float32Array(W * H), rough = new Float32Array(W * H);
  const seed = m.id.length * 31 + m.id.charCodeAt(0);
  const planks = m.pattern === "ply" ? 2 : 5; // glue-up boards across the width (~180 mm each)
  for (let y = 0; y < H; y++) {
    const plank = Math.floor((y / H) * planks);
    const ps = seed + plank * 101;
    const local = (y / H) * planks - plank; // 0..1 across this board
    for (let x = 0; x < W; x++) {
      const u = x / W;
      // gentle wander of the growth rings along the board (tiles along U)
      const warp = (fbm(u * 3, local * 1.5 + plank * 7, ps, 4, 3) - 0.5) * f.warp * 0.55;
      // flat-sawn "cathedral": rings bow toward the board centre
      const cath = Math.cos((u + hash(plank, 1, seed) ) * Math.PI * 2) * 0.18 * (1 - Math.abs(local - 0.5) * 1.6);
      const ringV = (local - 0.5) * f.rings * 1.7 + warp * 3 + cath * f.rings * 0.25 + hash(plank, 3, seed) * 10;
      const ring = ringV - Math.floor(ringV);
      // earlywood gets slowly darker, then a thin, crisp latewood line
      const early = ring * 0.35;
      const late = smooth(Math.min(1, Math.max(0, (ring - 0.78) / 0.14))) * (1 - smooth(Math.min(1, Math.max(0, (ring - 0.94) / 0.06))));
      const fiber = vnoise(x * 0.5, y * 1.6, ps + 7, 512);
      const fine = vnoise(x * 0.25, y * 5, ps + 11, 256);
      const streak = fbm(u * 2, local * 24 + plank, ps + 3, 3, 2);
      let t = (early + late * 1.1) * f.contrast + (streak - 0.5) * 0.22 + (fiber - 0.5) * 0.1 + (fine - 0.5) * 0.08;
      if (f.pores > 0 && hash(Math.floor(x / 4) % 256, y, ps + 5) > 1 - f.pores * 0.06) t += 0.18 * f.pores;
      t = Math.max(0, Math.min(1, t + 0.18));
      let r: number, g: number, b: number;
      if (t < 0.5) { const k = t * 2; r = mix(light[0], base[0], k); g = mix(light[1], base[1], k); b = mix(light[2], base[2], k); }
      else { const k = (t - 0.5) * 2; r = mix(base[0], dark[0], k); g = mix(base[1], dark[1], k); b = mix(base[2], dark[2], k); }
      const pv = (hash(plank, 0, seed) - 0.5) * 16;
      const i = (y * W + x) * 4;
      img.data[i] = r + pv; img.data[i + 1] = g + pv * 0.85; img.data[i + 2] = b + pv * 0.6; img.data[i + 3] = 255;
      bump[y * W + x] = 0.55 - late * 0.22 + (fiber - 0.5) * 0.18 + (fine - 0.5) * 0.12;
      rough[y * W + x] = Math.min(1, m.roughness + late * 0.1 + (fiber - 0.5) * 0.08);
    }
  }
  ctx.putImageData(img, 0, 0);
  // glue lines between planks
  if (planks > 1) {
    ctx.fillStyle = "rgba(40,25,10,0.10)";
    for (let p = 1; p < planks; p++) ctx.fillRect(0, Math.round((p / planks) * H) - 1, W, 1);
  }
  return { map: toTexture(c, true), bump: toTexture(grayCanvas(W, H, bump), false), rough: toTexture(grayCanvas(W, H, rough), false) };
}

function marble(m: MaterialDef, travertine = false): TexSet {
  const S = 1024;
  const base = hex(m.base), vein = hex(m.dark), light = hex(m.light);
  const c = makeCanvas(S, S), ctx = c.getContext("2d")!;
  const img = ctx.createImageData(S, S);
  const rough = new Float32Array(S * S);
  const seed = m.id.length * 13;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    let r: number, g: number, b: number, rr = m.roughness;
    if (travertine) {
      const band = Math.sin((v * 18 + fbm(u * 3, v * 3, seed, 5) * 3) * Math.PI);
      const t = (band * 0.5 + 0.5) * 0.6 + fbm(u * 20, v * 6, seed + 1, 3) * 0.4;
      const pit = fbm(u * 40, v * 12, seed + 9, 2) > 0.72 ? 0.35 : 0;
      r = mix(light[0], vein[0], t + pit); g = mix(light[1], vein[1], t + pit); b = mix(light[2], vein[2], t + pit);
      rr += pit * 0.3;
    } else {
      const turb = fbm(u * 4, v * 4, seed, 6);
      const s = Math.abs(Math.sin((u * 3 + v * 5 + turb * 4.5) * Math.PI));
      const veinT = Math.pow(1 - s, 9) * 0.9 + Math.pow(1 - Math.abs(Math.sin((u * 9 - v * 4 + turb * 6) * Math.PI)), 26) * 0.5;
      const cloud = fbm(u * 6, v * 6, seed + 4, 4) * 0.18;
      r = mix(mix(light[0], base[0], cloud * 3), vein[0], veinT); g = mix(mix(light[1], base[1], cloud * 3), vein[1], veinT); b = mix(mix(light[2], base[2], cloud * 3), vein[2], veinT);
    }
    const i = (y * S + x) * 4;
    img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
    rough[y * S + x] = rr;
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTexture(c, true), rough: toTexture(grayCanvas(S, S, rough), false) };
}

function terrazzo(m: MaterialDef): TexSet {
  const S = 1024;
  const c = makeCanvas(S, S), ctx = c.getContext("2d")!;
  ctx.fillStyle = m.base; ctx.fillRect(0, 0, S, S);
  const chips = ["#b9705a", "#6f6a63", "#d8cbb8", "#9aa59a", "#3d3a37", "#e2b892", "#ffffff"];
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1400; i++) {
    const x = rnd() * S, y = rnd() * S, r = 2 + rnd() ** 3 * 22;
    ctx.fillStyle = chips[Math.floor(rnd() * chips.length)];
    ctx.beginPath();
    const n = 5 + Math.floor(rnd() * 4);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + rnd() * 0.5, rr = r * (0.6 + rnd() * 0.6);
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      k ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.fill();
  }
  return { map: toTexture(c, true) };
}

function fabric(m: MaterialDef, tint?: string, boucle = false, leather = false): TexSet {
  const S = 512;
  const base = hex(tint ?? m.base);
  const c = makeCanvas(S, S), ctx = c.getContext("2d")!;
  const img = ctx.createImageData(S, S);
  const bump = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let t: number;
    if (leather) {
      const cells = vnoise(x * 0.09, y * 0.09, 3) * 0.6 + vnoise(x * 0.25, y * 0.25, 5) * 0.4;
      t = Math.abs(cells - 0.5) < 0.04 ? 0.35 : 0.55 + (fbm(x / 120, y / 120, 9, 3) - 0.5) * 0.4;
    } else if (boucle) {
      t = 0.45 + (vnoise(x * 0.18, y * 0.18, 4) - 0.5) * 0.9 + (vnoise(x * 0.6, y * 0.6, 8) - 0.5) * 0.35;
    } else {
      const warp = Math.sin(x * Math.PI * 0.5) * 0.5 + 0.5, weft = Math.sin(y * Math.PI * 0.5) * 0.5 + 0.5;
      const over = (Math.floor(x / 2) + Math.floor(y / 2)) % 2 ? warp : weft;
      t = 0.5 + (over - 0.5) * 0.35 + (vnoise(x * 0.05, y * 0.8, 6) - 0.5) * 0.25 + (fbm(x / 90, y / 90, 2, 3) - 0.5) * 0.2;
    }
    const k = 0.78 + t * 0.4;
    const i = (y * S + x) * 4;
    img.data[i] = Math.min(255, base[0] * k); img.data[i + 1] = Math.min(255, base[1] * k); img.data[i + 2] = Math.min(255, base[2] * k); img.data[i + 3] = 255;
    bump[y * S + x] = t;
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTexture(c, true), bump: toTexture(grayCanvas(S, S, bump), false) };
}

function cane(m: MaterialDef): TexSet {
  const S = 512;
  const c = makeCanvas(S, S), ctx = c.getContext("2d")!;
  const a = makeCanvas(S, S), actx = a.getContext("2d")!;
  actx.fillStyle = "#000"; actx.fillRect(0, 0, S, S);
  ctx.fillStyle = m.dark; ctx.fillRect(0, 0, S, S);
  const step = S / 8;
  const strand = (x1: number, y1: number, x2: number, y2: number, w: number) => {
    for (const [g, col] of [[ctx, m.base], [actx, "#fff"]] as const) {
      g.strokeStyle = col; g.lineWidth = w; g.lineCap = "round";
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    }
    ctx.strokeStyle = m.light; ctx.lineWidth = w * 0.3; ctx.beginPath(); ctx.moveTo(x1, y1 - w * 0.15); ctx.lineTo(x2, y2 - w * 0.15); ctx.stroke();
  };
  for (let i = -8; i <= 16; i++) {
    strand(i * step, 0, i * step, S, 9); // vertical
    strand(0, i * step, S, i * step, 9); // horizontal
    strand(i * step, 0, i * step + S, S, 7); // diagonal
    strand(i * step, 0, i * step - S, S, 7);
  }
  return { map: toTexture(c, true), alpha: toTexture(a, false) };
}

function brushed(m: MaterialDef, tint?: string): TexSet {
  const W = 512, H = 512;
  const base = hex(tint ?? m.base);
  const c = makeCanvas(W, H), ctx = c.getContext("2d")!;
  const img = ctx.createImageData(W, H);
  const rough = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const n = vnoise(x * 0.02, y * 1.3, 11, 0) * 0.7 + vnoise(x * 0.1, y * 3, 13) * 0.3;
    const k = 0.88 + n * 0.22;
    const i = (y * W + x) * 4;
    img.data[i] = Math.min(255, base[0] * k); img.data[i + 1] = Math.min(255, base[1] * k); img.data[i + 2] = Math.min(255, base[2] * k); img.data[i + 3] = 255;
    rough[y * W + x] = m.roughness + (n - 0.5) * 0.25;
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTexture(c, true), rough: toTexture(grayCanvas(W, H, rough), false) };
}

function paint(m: MaterialDef, tint?: string): TexSet {
  const S = 256;
  const base = hex(tint ?? m.base);
  const c = makeCanvas(S, S), ctx = c.getContext("2d")!;
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const k = 0.985 + (fbm(x / 40, y / 40, 21, 3) - 0.5) * 0.04;
    const i = (y * S + x) * 4;
    img.data[i] = base[0] * k; img.data[i + 1] = base[1] * k; img.data[i + 2] = base[2] * k; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { map: toTexture(c, true) };
}

const cache = new Map<string, TexSet>();
export function texturesFor(m: MaterialDef, tint?: string): TexSet | null {
  const key = `${m.id}|${tint ?? ""}`;
  if (cache.has(key)) return cache.get(key)!;
  let t: TexSet | null = null;
  switch (m.pattern) {
    case "wood": case "ply": t = wood(m, m.tintable ? tint : undefined); break;
    case "marble": t = marble(m); break;
    case "travertine": t = marble(m, true); break;
    case "terrazzo": t = terrazzo(m); break;
    case "fabric": t = fabric(m, tint); break;
    case "boucle": t = fabric(m, tint, true); break;
    case "leather": t = fabric(m, tint, false, true); break;
    case "cane": t = cane(m); break;
    case "brushed": t = brushed(m, tint); break;
    case "paint": case "metal": t = paint(m, tint); break;
    default: t = null;
  }
  if (t) cache.set(key, t);
  return t;
}

export function textureFromImage(url: string): THREE.Texture {
  const t = new THREE.TextureLoader().load(url);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
