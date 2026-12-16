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

/* ------------------------------ Persian rug ------------------------------ */

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RUG = {
  red: "#9a121c", deep: "#620a10", navy: "#191733", cream: "#e3cfa4", gold: "#c29a4b",
  orange: "#d4733a", green: "#506c4a", sky: "#8094a7", rose: "#c46b66", ivory: "#f3e7cc",
};

type Ctx = CanvasRenderingContext2D;

/** Diamond with stair-stepped edges, the signature of Heriz / Tabriz medallions. */
function steppedDiamond(ctx: Ctx, cx: number, cy: number, a: number, b: number, step: number) {
  const n = Math.max(2, Math.round(Math.max(a, b) / step));
  const sx = a / n, sy = b / n;
  ctx.beginPath();
  let x = cx, y = cy - b;
  ctx.moveTo(x, y);
  for (let i = 0; i < n; i++) { x += sx; ctx.lineTo(x, y); y += sy; ctx.lineTo(x, y); } // top -> right
  for (let i = 0; i < n; i++) { y += sy; ctx.lineTo(x, y); x -= sx; ctx.lineTo(x, y); } // right -> bottom
  for (let i = 0; i < n; i++) { x -= sx; ctx.lineTo(x, y); y -= sy; ctx.lineTo(x, y); } // bottom -> left
  for (let i = 0; i < n; i++) { y -= sy; ctx.lineTo(x, y); x += sx; ctx.lineTo(x, y); } // left -> top
  ctx.closePath();
}

function rosette(ctx: Ctx, x: number, y: number, r: number, petal: string, centre: string, petals = 8) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = petal;
  for (let i = 0; i < petals; i++) {
    ctx.rotate((Math.PI * 2) / petals);
    ctx.beginPath(); ctx.ellipse(0, -r * 0.55, r * 0.22, r * 0.48, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = centre; ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function star8(ctx: Ctx, x: number, y: number, r: number, c: string) {
  ctx.save(); ctx.translate(x, y); ctx.fillStyle = c;
  ctx.fillRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4);
  ctx.rotate(Math.PI / 4); ctx.fillRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4);
  ctx.restore();
}

function palmette(ctx: Ctx, x: number, y: number, r: number, c: string, c2: string, rot: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = c;
  ctx.beginPath(); ctx.moveTo(0, -r); ctx.quadraticCurveTo(r * 0.9, -r * 0.2, r * 0.5, r * 0.6); ctx.lineTo(-r * 0.5, r * 0.6); ctx.quadraticCurveTo(-r * 0.9, -r * 0.2, 0, -r); ctx.fill();
  ctx.fillStyle = c2;
  ctx.beginPath(); ctx.moveTo(0, -r * 0.5); ctx.lineTo(r * 0.25, r * 0.4); ctx.lineTo(-r * 0.25, r * 0.4); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function sprig(ctx: Ctx, x: number, y: number, r: number, stem: string, leaf: string, rot: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.strokeStyle = stem; ctx.lineWidth = Math.max(1.5, r * 0.12);
  ctx.beginPath(); ctx.moveTo(0, r); ctx.lineTo(0, -r); ctx.stroke();
  ctx.fillStyle = leaf;
  for (const k of [-0.5, 0, 0.5]) {
    for (const sgn of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sgn * r * 0.3, k * r, r * 0.3, r * 0.12, sgn * 0.6, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
}

/** Draw one random small motif, picking colours that read on the ground colour. */
function motif(ctx: Ctx, rnd: () => number, x: number, y: number, r: number, onLight: boolean) {
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  // Mostly dark on the red ground: from across the room a rug reads as its ground colour.
  const fg = onLight ? [RUG.navy, RUG.red, RUG.green, RUG.deep] : [RUG.navy, RUG.navy, RUG.navy, RUG.deep, RUG.deep, RUG.gold, RUG.green, RUG.cream];
  const k = rnd();
  if (k < 0.3) rosette(ctx, x, y, r, pick(fg), pick(fg), rnd() < 0.5 ? 6 : 8);
  else if (k < 0.5) star8(ctx, x, y, r * 0.5, pick(fg));
  else if (k < 0.75) palmette(ctx, x, y, r, pick(fg), pick(fg), Math.floor(rnd() * 4) * (Math.PI / 2));
  else sprig(ctx, x, y, r, pick(fg), pick(fg), Math.floor(rnd() * 4) * (Math.PI / 4));
}

/** Mirror a motif into all four quadrants, the way a rug's cartoon is drawn. */
function mirrored(ctx: Ctx, cx: number, cy: number, dx: number, dy: number, draw: (x: number, y: number) => void) {
  draw(cx + dx, cy + dy); draw(cx - dx, cy + dy); draw(cx + dx, cy - dy); draw(cx - dx, cy - dy);
}

function persianRug(m: MaterialDef): TexSet {
  // Drawn in portrait (as rugs are photographed), then turned so the long side runs along U.
  const PW = 1536, PH = 2048;
  const pc = makeCanvas(PW, PH), ctx = pc.getContext("2d")!;
  const seed = 1979;

  // Outer guards and main border.
  ctx.fillStyle = RUG.deep; ctx.fillRect(0, 0, PW, PH);
  const band = (inset: number, colour: string) => { ctx.fillStyle = colour; ctx.fillRect(inset, inset, PW - 2 * inset, PH - 2 * inset); };
  band(14, RUG.cream); band(22, RUG.red); band(40, RUG.gold); band(46, RUG.navy);
  const B0 = 46, B1 = 210; // main border
  band(B1, RUG.gold); band(B1 + 6, RUG.red); band(B1 + 26, RUG.cream); band(B1 + 32, RUG.navy); band(B1 + 38, RUG.red);
  const F0 = B1 + 38; // field inset

  // Small dots on the red guard stripe.
  ctx.fillStyle = RUG.cream;
  for (let t = B1 + 16; t < PW - B1 - 16; t += 22) { ctx.fillRect(t, B1 + 14, 4, 4); ctx.fillRect(t, PH - B1 - 18, 4, 4); }
  for (let t = B1 + 16; t < PH - B1 - 16; t += 22) { ctx.fillRect(B1 + 14, t, 4, 4); ctx.fillRect(PW - B1 - 18, t, 4, 4); }

  // Main border: a vine with alternating rosettes and palmettes.
  const mid = (B0 + B1) / 2, bw = B1 - B0;
  const borderRun = (len: number, place: (t: number) => [number, number], rotBase: number) => {
    ctx.strokeStyle = RUG.red; ctx.lineWidth = 5; ctx.beginPath();
    for (let t = 0; t <= len; t += 6) {
      const [x, y] = place(t);
      const off = Math.sin(t / 70) * bw * 0.22;
      const px = rotBase === 0 ? x : x + off, py = rotBase === 0 ? y + off : y;
      if (t === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    let i = 0;
    for (let t = bw; t < len - bw * 0.6; t += 140, i++) {
      const [x, y] = place(t);
      if (i % 2 === 0) { rosette(ctx, x, y, bw * 0.34, RUG.orange, RUG.cream, 8); rosette(ctx, x, y, bw * 0.16, RUG.deep, RUG.gold, 6); }
      else { palmette(ctx, x, y, bw * 0.3, RUG.cream, RUG.red, rotBase + (i % 4 === 1 ? 0 : Math.PI)); star8(ctx, x, y + (rotBase === 0 ? 0 : 0), 6, RUG.green); }
    }
  };
  borderRun(PW - 2 * B0, (t) => [B0 + t, mid], 0);
  borderRun(PW - 2 * B0, (t) => [B0 + t, PH - mid], 0);
  borderRun(PH - 2 * B0, (t) => [mid, B0 + t], Math.PI / 2);
  borderRun(PH - 2 * B0, (t) => [PW - mid, B0 + t], Math.PI / 2);
  for (const [x, y] of [[mid, mid], [PW - mid, mid], [mid, PH - mid], [PW - mid, PH - mid]]) {
    ctx.fillStyle = RUG.navy; ctx.fillRect(x - bw * 0.48, y - bw * 0.48, bw * 0.96, bw * 0.96);
    rosette(ctx, x, y, bw * 0.42, RUG.cream, RUG.red, 8); rosette(ctx, x, y, bw * 0.2, RUG.orange, RUG.navy, 8);
  }

  // Field.
  const fx0 = F0, fy0 = F0, fx1 = PW - F0, fy1 = PH - F0, cx = PW / 2, cy = PH / 2;
  const fw = fx1 - fx0, fh = fy1 - fy0;
  ctx.fillStyle = RUG.red; ctx.fillRect(fx0, fy0, fw, fh);

  // Cream corner spandrels (stepped quarter-medallions).
  ctx.save(); ctx.beginPath(); ctx.rect(fx0, fy0, fw, fh); ctx.clip();
  for (const [x, y] of [[fx0, fy0], [fx1, fy0], [fx0, fy1], [fx1, fy1]]) {
    ctx.fillStyle = RUG.gold; steppedDiamond(ctx, x, y, fw * 0.3 + 8, fh * 0.22 + 8, 26); ctx.fill();
    ctx.fillStyle = RUG.cream; steppedDiamond(ctx, x, y, fw * 0.3, fh * 0.22, 26); ctx.fill();
  }
  ctx.restore();

  // Field ornament: mirrored scatter of small florals.
  const rnd = rng(seed);
  for (let i = 0; i < 130; i++) {
    const dx = 14 + rnd() * (fw / 2 - 30), dy = 14 + rnd() * (fh / 2 - 30);
    const r = 7 + rnd() * 11;
    const s = rnd();
    // in a spandrel? use dark motifs on the cream
    const inCorner = (fw / 2 - dx) / (fw * 0.3) + (fh / 2 - dy) / (fh * 0.22) < 1;
    mirrored(ctx, cx, cy, dx, dy, (x, y) => { const r2 = rng(Math.floor(s * 1e9)); motif(ctx, r2, x, y, r, inCorner); });
  }
  // Diagonal vine scrolls in the field.
  ctx.strokeStyle = RUG.gold; ctx.lineWidth = 3;
  for (let i = 0; i < 10; i++) {
    const ox = 60 + rnd() * (fw / 2 - 120), oy = 60 + rnd() * (fh / 2 - 120), rr = 30 + rnd() * 40;
    mirrored(ctx, cx, cy, ox, oy, (x, y) => { ctx.beginPath(); ctx.arc(x, y, rr, 0.3, Math.PI * 1.4); ctx.stroke(); });
  }

  // Outer medallion: a big stepped diamond on the red field, outlined in gold and navy.
  const A = fw * 0.42, Bm = fh * 0.4;
  ctx.fillStyle = RUG.navy; steppedDiamond(ctx, cx, cy, A + 16, Bm + 16, 30); ctx.fill();
  ctx.fillStyle = RUG.gold; steppedDiamond(ctx, cx, cy, A + 9, Bm + 9, 30); ctx.fill();
  ctx.fillStyle = RUG.red; steppedDiamond(ctx, cx, cy, A, Bm, 30); ctx.fill();
  ctx.save(); steppedDiamond(ctx, cx, cy, A - 10, Bm - 10, 30); ctx.clip();
  const r3 = rng(seed + 7);
  for (let i = 0; i < 110; i++) {
    const dx = 10 + r3() * A * 0.9, dy = 10 + r3() * Bm * 0.9;
    if (dx / A + dy / Bm > 0.95) continue;
    const r = 7 + r3() * 11, s = r3();
    mirrored(ctx, cx, cy, dx, dy, (x, y) => motif(ctx, rng(Math.floor(s * 1e9)), x, y, r, false));
  }
  ctx.restore();

  // Pendants above and below the medallion.
  for (const sgn of [-1, 1]) {
    const py = cy + sgn * (Bm + 70);
    ctx.fillStyle = RUG.gold; ctx.fillRect(cx - 5, cy + sgn * Bm, 10, sgn * 50);
    ctx.fillStyle = RUG.gold; steppedDiamond(ctx, cx, py, 70, 62, 14); ctx.fill();
    ctx.fillStyle = RUG.navy; steppedDiamond(ctx, cx, py, 60, 52, 14); ctx.fill();
    rosette(ctx, cx, py, 30, RUG.cream, RUG.red, 8);
  }

  // Inner navy lozenge with an ivory "snowflake" and a red heart.
  const a2 = A * 0.52, b2 = Bm * 0.5;
  ctx.fillStyle = RUG.gold; steppedDiamond(ctx, cx, cy, a2 + 8, b2 + 8, 22); ctx.fill();
  ctx.fillStyle = RUG.navy; steppedDiamond(ctx, cx, cy, a2, b2, 22); ctx.fill();
  ctx.save(); steppedDiamond(ctx, cx, cy, a2 - 8, b2 - 8, 22); ctx.clip();
  const r4 = rng(seed + 13);
  for (let i = 0; i < 26; i++) {
    const dx = 20 + r4() * a2 * 0.85, dy = 20 + r4() * b2 * 0.85;
    if (dx / a2 + dy / b2 > 0.9) continue;
    const r = 10 + r4() * 12, s = r4();
    mirrored(ctx, cx, cy, dx, dy, (x, y) => motif(ctx, rng(Math.floor(s * 1e9)), x, y, r, false));
  }
  ctx.restore();
  // ivory fern-like snowflake
  ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = RUG.ivory;
  for (let arm = 0; arm < 4; arm++) {
    ctx.rotate(Math.PI / 2);
    const len = arm % 2 ? b2 * 0.62 : a2 * 0.62;
    ctx.fillRect(-6, -len, 12, len);
    for (let k = 1; k < 7; k++) {
      const yy = -len * (k / 7);
      for (const sg of [-1, 1]) { ctx.save(); ctx.translate(0, yy); ctx.rotate(sg * 0.75); ctx.fillRect(-4, -len * 0.22 * (1 - k / 9), 8, len * 0.22 * (1 - k / 9)); ctx.restore(); }
    }
  }
  ctx.restore();
  ctx.fillStyle = RUG.gold; steppedDiamond(ctx, cx, cy, a2 * 0.3 + 6, b2 * 0.3 + 6, 12); ctx.fill();
  ctx.fillStyle = RUG.red; steppedDiamond(ctx, cx, cy, a2 * 0.3, b2 * 0.3, 12); ctx.fill();
  steppedDiamond(ctx, cx, cy, a2 * 0.1, b2 * 0.1, 8); ctx.fillStyle = RUG.navy; ctx.fill();
  rosette(ctx, cx, cy, 16, RUG.cream, RUG.gold, 8);

  // Turn to landscape so the long side follows U, then add the wool: knots, pile noise and abrash.
  const W = PH, H = PW;
  const c = makeCanvas(W, H), cx2 = c.getContext("2d")!;
  cx2.translate(W, 0); cx2.rotate(Math.PI / 2); cx2.drawImage(pc, 0, 0);
  const img = cx2.getImageData(0, 0, W, H);
  const bump = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const knot = (x % 3 === 0 ? 0.93 : 1) * (y % 3 === 0 ? 0.95 : 1);
      const pile = 0.93 + hash(x, y, seed) * 0.12;
      const abrash = 1 + (vnoise(x / 140, 0.5, seed + 3) - 0.5) * 0.1; // dye-lot bands across the weft
      const wear = 1 + (fbm(x / 260, y / 260, seed + 9, 3) - 0.5) * 0.08;
      const k = knot * pile * abrash * wear;
      img.data[i * 4] = Math.min(255, img.data[i * 4] * k);
      img.data[i * 4 + 1] = Math.min(255, img.data[i * 4 + 1] * k);
      img.data[i * 4 + 2] = Math.min(255, img.data[i * 4 + 2] * k);
      bump[i] = 0.5 + (pile - 0.99) * 2.5 + (knot - 1) * 2;
    }
  }
  cx2.putImageData(img, 0, 0);
  const map = toTexture(c, true);
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  const b = toTexture(grayCanvas(W, H, bump), false);
  b.wrapS = b.wrapT = THREE.ClampToEdgeWrapping;
  void m;
  return { map, bump: b };
}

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
    case "rug": t = persianRug(m); break;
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
