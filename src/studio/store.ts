import { create } from "zustand";
import type { ChatEvent, CustomMaterial, Design, Part } from "../../shared/types";
import { emptyDesign } from "../../shared/types";
import type { Currency, Skill } from "../../shared/estimate";
import { applyOp } from "../../shared/ops";
import { setCustomMaterials } from "../three/build";

export interface ToolChip { id: string; name: string; status: "running" | "ok" | "error"; summary?: string }
export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  images?: string[];
  tools?: ToolChip[];
  replies?: string[];
  error?: string;
  pending?: boolean;
}

export interface BudgetOpts { currency: Currency; hourlyRate: number; team: number; skill: Skill; coats: number; hoursPerDay: number; wastePct: number }

interface State {
  sessionId: string;
  design: Design;
  past: Design[];
  future: Design[];
  selected: string[];
  messages: ChatMessage[];
  busy: boolean;
  mode: "claude" | "workshop" | "unknown";
  model?: string;
  humanEdits: string[];
  env: "grid" | "studio";
  doorsOpen: boolean;
  showDims: boolean;
  post: boolean;
  fitNonce: number;
  panel: "none" | "budget" | "materials" | "check";
  customMaterials: Record<string, CustomMaterial>;
  materialsVersion: number;
  budget: BudgetOpts;
  abort?: AbortController;

  setDesign: (d: Design, record?: boolean) => void;
  undo: () => void;
  redo: () => void;
  select: (id: string | null, additive?: boolean) => void;
  updatePart: (id: string, patch: Partial<Part>, note: string) => void;
  removeSelected: () => void;
  duplicateSelected: () => void;
  toggleLock: (ids: string[]) => void;
  applyMaterial: (material: string, color: string | undefined, scope: "selection" | "all") => void;
  addCustomMaterial: (c: CustomMaterial) => void;
  set: (p: Partial<State>) => void;
  send: (text: string, images?: { dataUrl: string; mediaType: string }[]) => Promise<void>;
  stop: () => void;
  newDesign: () => void;
}

const uid = () => Math.random().toString(36).slice(2, 10);
const LS = "goodfurn.studio.v1";

function load(): Partial<State> {
  try {
    const raw = localStorage.getItem(LS);
    if (!raw) return {};
    const s = JSON.parse(raw);
    if (s.customMaterials) setCustomMaterials(s.customMaterials);
    return s;
  } catch { return {}; }
}

const WELCOME: ChatMessage = {
  id: "welcome", role: "assistant",
  text: "Hi, I'm your maker at **GoodFurn**. Describe a piece, drop in a photo of something you love, or dream something up — a sunflower centre table, a wave bookshelf. I'll draft it on the playground in real time; you make the calls.",
  replies: ["Sunflower centre table in teak", "Wardrobe 1200×2100×600", "Walnut dining table for 6", "Oak bookshelf with 5 shelves"],
};

const saved = typeof window !== "undefined" ? load() : {};

export const useStudio = create<State>((set, get) => ({
  sessionId: (saved.sessionId as string) ?? uid(),
  design: (saved.design as Design) ?? emptyDesign(),
  past: [], future: [], selected: [],
  messages: (saved.messages as ChatMessage[])?.map((m) => ({ ...m, pending: false })) ?? [WELCOME],
  busy: false, mode: "unknown", humanEdits: [],
  env: (saved.env as "grid" | "studio") ?? "grid", doorsOpen: false, showDims: true, post: true, fitNonce: 0, panel: "none",
  customMaterials: (saved.customMaterials as Record<string, CustomMaterial>) ?? {}, materialsVersion: 0,
  budget: (saved.budget as BudgetOpts) ?? { currency: "USD", hourlyRate: 38, team: 1, skill: "pro", coats: 3, hoursPerDay: 8, wastePct: 0 },

  set: (p) => set(p),

  setDesign: (d, record = true) => set((s) => ({
    design: d,
    past: record ? [...s.past.slice(-60), s.design] : s.past,
    future: record ? [] : s.future,
    selected: s.selected.filter((id) => d.parts.some((p) => p.id === id)),
  })),

  undo: () => set((s) => {
    if (!s.past.length) return {};
    const prev = s.past[s.past.length - 1];
    return { design: prev, past: s.past.slice(0, -1), future: [s.design, ...s.future], humanEdits: [...s.humanEdits, "Maker pressed undo (reverted the last change)."] };
  }),
  redo: () => set((s) => {
    if (!s.future.length) return {};
    return { design: s.future[0], future: s.future.slice(1), past: [...s.past, s.design], humanEdits: [...s.humanEdits, "Maker pressed redo."] };
  }),

  select: (id, additive = false) => set((s) => {
    if (!id) return { selected: [] };
    if (additive) return { selected: s.selected.includes(id) ? s.selected.filter((x) => x !== id) : [...s.selected, id] };
    return { selected: [id] };
  }),

  updatePart: (id, patch, note) => {
    const s = get();
    const parts = s.design.parts.map((p) => (p.id === id ? { ...p, ...patch } : p));
    s.setDesign({ ...s.design, parts, rev: s.design.rev + 1 });
    set((st) => ({ humanEdits: [...st.humanEdits.filter((e) => !e.startsWith(note.split(":")[0] + ":")), note] }));
  },

  removeSelected: () => {
    const s = get();
    const ids = s.selected.filter((id) => !s.design.parts.find((p) => p.id === id)?.locked);
    if (!ids.length) return;
    const names = s.design.parts.filter((p) => ids.includes(p.id)).map((p) => p.name);
    s.setDesign({ ...s.design, parts: s.design.parts.filter((p) => !ids.includes(p.id)), rev: s.design.rev + 1 });
    set((st) => ({ selected: [], humanEdits: [...st.humanEdits, `Maker deleted: ${names.join(", ")}`] }));
  },

  duplicateSelected: () => {
    const s = get();
    const src = s.design.parts.filter((p) => s.selected.includes(p.id));
    if (!src.length) return;
    const r = applyOp(s.design, "array_parts", { ids: src.map((p) => p.id), copies: 1, mode: "linear", offset: [0, 0, 0] });
    const fresh = r.design.parts.slice(s.design.parts.length);
    // nudge copies so they're visible
    const moved = { ...r.design, parts: r.design.parts.map((p) => (fresh.includes(p) ? { ...p, position: [p.position[0] + 60, p.position[1], p.position[2]] as Part["position"] } : p)) };
    s.setDesign(moved);
    set((st) => ({ selected: fresh.map((p) => p.id), humanEdits: [...st.humanEdits, `Maker duplicated: ${src.map((p) => p.name).join(", ")}`] }));
  },

  toggleLock: (ids) => {
    const s = get();
    const lockAll = ids.some((id) => !s.design.parts.find((p) => p.id === id)?.locked);
    const parts = s.design.parts.map((p) => (ids.includes(p.id) ? { ...p, locked: lockAll || undefined } : p));
    s.setDesign({ ...s.design, parts, rev: s.design.rev + 1 });
    const names = s.design.parts.filter((p) => ids.includes(p.id)).map((p) => p.name).join(", ");
    set((st) => ({ humanEdits: [...st.humanEdits, `Maker ${lockAll ? "locked" : "unlocked"}: ${names}`] }));
  },

  applyMaterial: (material, color, scope) => {
    const s = get();
    const ids = scope === "all" ? s.design.parts.filter((p) => p.role !== "handle" && p.role !== "hanging_rail").map((p) => p.id) : s.selected;
    if (!ids.length) return;
    const parts = s.design.parts.map((p) => (ids.includes(p.id) && !p.locked ? { ...p, material, color } : p));
    s.setDesign({ ...s.design, parts, rev: s.design.rev + 1 });
    set((st) => ({ humanEdits: [...st.humanEdits, `Maker set material ${material}${color ? ` (${color})` : ""} on ${scope === "all" ? "the whole piece" : ids.length + " selected part(s)"}`] }));
  },

  addCustomMaterial: (c) => set((s) => {
    const customMaterials = { ...s.customMaterials, [c.id]: c };
    setCustomMaterials(customMaterials);
    return { customMaterials, materialsVersion: s.materialsVersion + 1 };
  }),

  newDesign: () => {
    const s = get();
    s.stop();
    fetch("/api/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sessionId: s.sessionId }) }).catch(() => {});
    set({ design: emptyDesign(), past: [...s.past, s.design], future: [], selected: [], messages: [WELCOME], humanEdits: [], sessionId: uid(), doorsOpen: false });
  },

  stop: () => { get().abort?.abort(); set({ busy: false, abort: undefined }); },

  send: async (text, images = []) => {
    const s = get();
    if (s.busy) return;
    const userMsg: ChatMessage = { id: uid(), role: "user", text, images: images.map((i) => i.dataUrl) };
    const botId = uid();
    const ac = new AbortController();
    set({
      messages: [...s.messages.map((m) => ({ ...m, replies: undefined })), userMsg, { id: botId, role: "assistant", text: "", tools: [], pending: true }],
      busy: true, abort: ac,
      past: [...s.past.slice(-60), s.design], future: [],
    });
    const edits = s.humanEdits;
    set({ humanEdits: [] });
    const patch = (fn: (m: ChatMessage) => ChatMessage) => set((st) => ({ messages: st.messages.map((m) => (m.id === botId ? fn(m) : m)) }));
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ac.signal,
        body: JSON.stringify({
          sessionId: s.sessionId, message: text, design: s.design, humanEdits: edits,
          images: images.map((i) => ({ mediaType: i.mediaType, data: i.dataUrl.split(",")[1] })),
        }),
      });
      if (!res.ok || !res.body) throw new Error((await res.text()) || `HTTP ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, idx); buf = buf.slice(idx + 2);
          const line = chunk.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          const ev = JSON.parse(line.slice(6)) as ChatEvent;
          switch (ev.type) {
            case "mode": set({ mode: ev.mode, model: ev.model }); break;
            case "text": patch((m) => ({ ...m, text: m.text + ev.delta })); break;
            case "tool": patch((m) => {
              const tools = [...(m.tools ?? [])];
              const i = tools.findIndex((t) => t.id === ev.id);
              const chip = { id: ev.id, name: ev.name, status: ev.status, summary: ev.summary };
              if (i >= 0) tools[i] = chip; else tools.push(chip);
              return { ...m, tools };
            }); break;
            case "design": set((st) => ({ design: ev.design, selected: st.selected.filter((id) => ev.design.parts.some((p) => p.id === id)) })); break;
            case "replies": patch((m) => ({ ...m, replies: ev.options })); break;
            case "error": patch((m) => ({ ...m, error: ev.message })); break;
            case "done": break;
          }
        }
      }
    } catch (err) {
      if (!ac.signal.aborted) patch((m) => ({ ...m, error: err instanceof Error ? err.message : String(err) }));
    } finally {
      patch((m) => ({ ...m, pending: false, text: m.text || (m.tools?.length || m.error ? m.text : "…") }));
      set({ busy: false, abort: undefined });
    }
  },
}));

// persist the important bits
useStudio.subscribe((s) => {
  try {
    localStorage.setItem(LS, JSON.stringify({
      sessionId: s.sessionId, design: s.design, env: s.env, budget: s.budget, customMaterials: s.customMaterials,
      messages: s.messages.slice(-40).map((m) => ({ ...m, images: m.images?.length ? [] : undefined })),
    }));
  } catch { /* storage full — ignore */ }
});

export function healthCheck() {
  fetch("/api/health").then((r) => r.json()).then((h) => useStudio.setState({ mode: h.mode, model: h.model ?? undefined })).catch(() => {});
}
