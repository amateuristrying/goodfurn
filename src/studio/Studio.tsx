import { Suspense, lazy, useEffect } from "react";
import { healthCheck, useStudio } from "./store";
import Chat from "./Chat";
import { BudgetPanel, CheckPanel, InfoCard, Inspector, MaterialsPanel } from "./Panels";
import { Logo } from "../ui/Logo";

const Viewer = lazy(() => import("../three/Viewer"));

function Tb({ on, title, onClick, children, badge }: { on?: boolean; title: string; onClick: () => void; children: React.ReactNode; badge?: number }) {
  return (
    <button className={`tb ${on ? "on" : ""}`} title={title} onClick={onClick}>
      {children}{badge ? <span className="badge">{badge}</span> : null}
    </button>
  );
}

const I = {
  undo: <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />,
  redo: <path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3" />,
  fit: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  dims: <path d="M3 17h18M3 14v6M21 14v6M7 17v-2M11 17v-3M15 17v-2M19 17v-3" />,
  door: <><path d="M5 21V3h9v18" /><path d="M14 3l5 2v16l-5-2" /><circle cx="11" cy="12" r=".8" fill="currentColor" /></>,
  grid: <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />,
  photo: <><circle cx="12" cy="13" r="4" /><path d="M4 7h3l2-3h6l2 3h3v13H4z" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.3-1.4M17.7 6.3l1.4-1.4" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  json: <path d="M8 4c-2 0-2 2-2 4s-2 4-2 4 2 0 2 4 0 4 2 4M16 4c2 0 2 2 2 4s2 4 2 4-2 0-2 4 0 4-2 4" />,
};
const Svg = ({ d }: { d: React.ReactNode }) => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{d}</svg>;

function EmptyState() {
  const send = useStudio((s) => s.send);
  const busy = useStudio((s) => s.busy);
  const ideas = [
    { t: "Sunflower centre table", d: "Teak petals, walnut seed-head inlay", p: "Make a sunflower-shaped centre table in teak, about 900 mm across" },
    { t: "Two-door wardrobe", d: "1200 × 2100 × 600, hanging rail", p: "Create a wardrobe 1200 wide, 2100 tall and 600 deep with two doors and a hanging rail" },
    { t: "Dining table for six", d: "Walnut, tapered legs", p: "Walnut dining table for 6 with tapered legs" },
    { t: "Wave bookshelf", d: "Something nobody has built yet", p: "Design a bookshelf where the shelves ripple like a wave, in birch plywood, 1200 wide and 1800 tall" },
  ];
  return (
    <div className="empty">
      <Logo size={34} />
      <h2>Nothing on the bench yet</h2>
      <p>Describe a piece in the chat, drop in a photo — or start from an idea.</p>
      <div className="ideas">
        {ideas.map((i) => (
          <button key={i.t} disabled={busy} onClick={() => send(i.p)}><strong>{i.t}</strong><span>{i.d}</span></button>
        ))}
      </div>
    </div>
  );
}

export default function Studio() {
  const s = useStudio();
  const warnCount = 0;

  useEffect(() => { healthCheck(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const st = useStudio.getState();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? st.redo() : st.undo(); }
      else if (e.key === "Delete" || e.key === "Backspace") st.removeSelected();
      else if (e.key === "Escape") st.set({ selected: [], panel: "none" });
      else if (e.key.toLowerCase() === "o") st.set({ doorsOpen: !st.doorsOpen });
      else if (e.key.toLowerCase() === "f") st.set({ fitNonce: st.fitNonce + 1 });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const screenshot = () => {
    const c = document.querySelector(".stage canvas") as HTMLCanvasElement | null;
    if (!c) return;
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = `${s.design.name.replace(/\W+/g, "-").toLowerCase()}.png`;
    a.click();
  };
  const exportJson = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(s.design, null, 2)], { type: "application/json" }));
    a.download = `${s.design.name.replace(/\W+/g, "-").toLowerCase()}.goodfurn.json`;
    a.click();
  };
  const hasMotion = s.design.parts.some((p) => p.motion);

  return (
    <div className="studio">
      <Chat />
      <main className="stage">
        <Suspense fallback={<div className="stage-loading">Setting up the workshop…</div>}>
          <Viewer
            design={s.design} selected={s.selected} onSelect={(id, add) => s.select(id, add)}
            env={s.env} doorsOpen={s.doorsOpen} showDims={s.showDims} post={s.post} fitNonce={s.fitNonce} materialsVersion={s.materialsVersion}
          />
        </Suspense>
        {!s.design.parts.length && <EmptyState />}
        <InfoCard />
        <div className="toolbar">
          <Tb title="Undo (⌘Z)" onClick={s.undo}><Svg d={I.undo} /></Tb>
          <Tb title="Redo (⇧⌘Z)" onClick={s.redo}><Svg d={I.redo} /></Tb>
          <span className="sep" />
          <Tb title="Frame the piece (F)" onClick={() => s.set({ fitNonce: s.fitNonce + 1 })}><Svg d={I.fit} /></Tb>
          <Tb title="Dimensions" on={s.showDims} onClick={() => s.set({ showDims: !s.showDims })}><Svg d={I.dims} /></Tb>
          {hasMotion && <Tb title="Open doors & drawers (O)" on={s.doorsOpen} onClick={() => s.set({ doorsOpen: !s.doorsOpen })}><Svg d={I.door} /></Tb>}
          <span className="sep" />
          <Tb title="Grid playground" on={s.env === "grid"} onClick={() => s.set({ env: "grid" })}><Svg d={I.grid} /></Tb>
          <Tb title="Photo studio" on={s.env === "studio"} onClick={() => s.set({ env: "studio" })}><Svg d={I.sun} /></Tb>
          <Tb title="Save a render (PNG)" onClick={screenshot}><Svg d={I.photo} /></Tb>
          <Tb title="Export design (JSON)" onClick={exportJson}><Svg d={I.json} /></Tb>
          <span className="sep" />
          <Tb title="New design" onClick={() => { if (!s.design.parts.length || confirm("Start a new design? The current one stays in undo history until you reload.")) s.newDesign(); }}><Svg d={I.plus} /></Tb>
        </div>
        <div className="actions">
          <button className={`act ${s.panel === "materials" ? "on" : ""}`} onClick={() => s.set({ panel: s.panel === "materials" ? "none" : "materials" })}>Materials</button>
          <button className={`act ${s.panel === "check" ? "on" : ""}`} onClick={() => s.set({ panel: s.panel === "check" ? "none" : "check" })}>Maker's check{warnCount ? ` (${warnCount})` : ""}</button>
          <button className={`act primary ${s.panel === "budget" ? "on" : ""}`} onClick={() => s.set({ panel: s.panel === "budget" ? "none" : "budget" })}>Budget & build plan</button>
        </div>
        {s.panel === "none" && <Inspector />}
        {s.panel === "materials" && <MaterialsPanel />}
        {s.panel === "check" && <CheckPanel />}
        {s.panel === "budget" && <BudgetPanel />}
        {s.busy && <div className="building-pill"><span className="pulse" />Your maker is building…</div>}
      </main>
    </div>
  );
}
