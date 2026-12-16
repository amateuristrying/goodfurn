import { useMemo, useState, type ReactNode } from "react";
import type { Part, Profile, Shape, Vec3 } from "../../shared/types";
import { JOINERY, ROLES } from "../../shared/types";
import { MATERIALS, getMaterialDef } from "../../shared/materials";
import { designAABB, stockDims } from "../../shared/geom";
import { makersCheck } from "../../shared/rules";
import { CURRENCIES, SKILL, cutListCSV, estimate, money, type Currency, type Skill } from "../../shared/estimate";
import { useStudio } from "./store";

const r = (v: number) => Math.round(v * 10) / 10;

/* ------------------------------ helpers ------------------------------ */

function Num({ label, value, onCommit, min = 1, step = 1, suffix = "mm" }: { label: string; value: number; onCommit: (v: number) => void; min?: number; step?: number; suffix?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = parseFloat(draft);
    setDraft(null);
    if (Number.isFinite(v) && v >= min && Math.abs(v - value) > 1e-6) onCommit(v);
  };
  return (
    <label className="num">
      <span>{label}</span>
      <input type="number" step={step} value={draft ?? String(r(value))} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setDraft(null); }} />
      <em>{suffix}</em>
    </label>
  );
}

export function swatchStyle(id: string, color?: string) {
  if (id.startsWith("custom:")) {
    const c = useStudio.getState().customMaterials[id];
    return c ? { backgroundImage: `url(${c.dataUrl})`, backgroundSize: "cover" } : {};
  }
  const m = getMaterialDef(id);
  const base = color ?? m.base;
  if (m.pattern === "wood" || m.pattern === "ply")
    return { background: `repeating-linear-gradient(8deg, ${m.light} 0 3px, ${base} 3px 9px, ${m.dark} 9px 11px, ${base} 11px 16px)` };
  if (m.pattern === "marble") return { background: `linear-gradient(135deg, ${m.light} 40%, ${m.dark} 42%, ${m.light} 46%, ${m.base} 70%, ${m.dark} 71%, ${m.light} 74%)` };
  if (m.pattern === "brushed" || m.pattern === "metal" || m.pattern === "mirror") return { background: `linear-gradient(160deg, ${m.light}, ${base} 50%, ${m.dark})` };
  if (m.pattern === "glass") return { background: `linear-gradient(135deg, ${m.light}cc, ${m.base}88 60%, ${m.dark}aa)` };
  if (m.pattern === "cane") return { background: `repeating-linear-gradient(45deg, ${m.base} 0 3px, ${m.dark} 3px 6px), ${m.base}` };
  if (m.pattern === "terrazzo") return { background: `radial-gradient(circle at 30% 30%, #b9705a 0 3px, transparent 4px), radial-gradient(circle at 70% 60%, #6f6a63 0 4px, transparent 5px), radial-gradient(circle at 50% 80%, #9aa59a 0 2px, transparent 3px), ${m.base}` };
  return { background: `linear-gradient(160deg, ${color ?? m.light}, ${base})` };
}

function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return <section className="p-sec"><header><h4>{title}</h4>{right}</header>{children}</section>;
}

/* ------------------------------ info card ------------------------------ */

export function InfoCard() {
  const design = useStudio((s) => s.design);
  const set = useStudio((s) => s.set);
  const box = designAABB(design);
  const issues = useMemo(() => makersCheck(design), [design]);
  const warns = issues.filter((i) => i.level === "warn").length;
  if (!design.parts.length) return null;
  const mats = [...new Set(design.parts.filter((p) => p.role !== "mattress").map((p) => p.material))];
  const w = box ? box.max[0] - box.min[0] : 0, h = box ? box.max[1] - box.min[1] : 0, d = box ? box.max[2] - box.min[2] : 0;
  const count = (roles: string[]) => design.parts.filter((p) => roles.includes(p.role)).length;
  return (
    <div className="info-card">
      <input className="info-title" value={design.name} onChange={(e) => useStudio.getState().setDesign({ ...design, name: e.target.value }, false)} />
      <div className="info-dims"><span>W <b>{Math.round(w)}</b></span><span>H <b>{Math.round(h)}</b></span><span>D <b>{Math.round(d)}</b></span><em>mm</em></div>
      <dl>
        <dt>Parts</dt><dd>{design.parts.length}</dd>
        {count(["shelf"]) > 0 && <><dt>Shelves</dt><dd>{count(["shelf"])}</dd></>}
        {count(["divider"]) > 0 && <><dt>Dividers</dt><dd>{count(["divider"])}</dd></>}
        {count(["door"]) > 0 && <><dt>Door leaves</dt><dd>{count(["door"])}</dd></>}
        {count(["drawer_front"]) > 0 && <><dt>Drawers</dt><dd>{count(["drawer_front"])}</dd></>}
        {count(["leg"]) > 0 && <><dt>Legs</dt><dd>{count(["leg"])}</dd></>}
      </dl>
      <div className="info-mats">{mats.slice(0, 6).map((m) => <span key={m} className="mini-swatch" style={swatchStyle(m)} title={getMaterialDef(m).name} />)}</div>
      <button className={`check-pill ${warns ? "warn" : "ok"}`} onClick={() => set({ panel: "check" })}>
        {warns ? `⚠ ${warns} maker's check${warns > 1 ? "s" : ""}` : "✓ Maker's check passed"}
      </button>
    </div>
  );
}

/* ------------------------------ inspector ------------------------------ */

function ShapeFields({ part }: { part: Part }) {
  const updatePart = useStudio((s) => s.updatePart);
  const s = part.shape;
  const commit = (shape: Shape, what: string) => updatePart(part.id, { shape }, `${part.name}: ${what}`);
  switch (s.type) {
    case "box":
      return (
        <div className="grid3">
          <Num label="W" value={s.size[0]} onCommit={(v) => commit({ ...s, size: [v, s.size[1], s.size[2]] }, `width → ${v} mm`)} />
          <Num label="H" value={s.size[1]} onCommit={(v) => commit({ ...s, size: [s.size[0], v, s.size[2]] }, `height → ${v} mm`)} />
          <Num label="D" value={s.size[2]} onCommit={(v) => commit({ ...s, size: [s.size[0], s.size[1], v] }, `depth → ${v} mm`)} />
        </div>
      );
    case "cylinder":
      return (
        <div className="grid3">
          <Num label="Ø top" value={s.radiusTop * 2} onCommit={(v) => commit({ ...s, radiusTop: v / 2 }, `top diameter → ${v} mm`)} />
          <Num label="Ø btm" value={s.radiusBottom * 2} onCommit={(v) => commit({ ...s, radiusBottom: v / 2 }, `bottom diameter → ${v} mm`)} />
          <Num label="Length" value={s.height} onCommit={(v) => commit({ ...s, height: v }, `length → ${v} mm`)} />
        </div>
      );
    case "extrusion": {
      const p = s.profile;
      const setP = (profile: Profile, what: string) => commit({ ...s, profile }, what);
      return (
        <>
          <div className="grid3">
            <Num label="Thick" value={s.thickness} onCommit={(v) => commit({ ...s, thickness: v }, `thickness → ${v} mm`)} />
            {p.kind === "rect" && <><Num label="W" value={p.w} onCommit={(v) => setP({ ...p, w: v }, `width → ${v} mm`)} /><Num label="D" value={p.d} onCommit={(v) => setP({ ...p, d: v }, `depth → ${v} mm`)} /></>}
            {p.kind === "circle" && <Num label="Ø" value={p.r * 2} onCommit={(v) => setP({ ...p, r: v / 2 }, `diameter → ${v} mm`)} />}
            {(p.kind === "ellipse" || p.kind === "superellipse") && <><Num label="W" value={p.rx * 2} onCommit={(v) => setP({ ...p, rx: v / 2 }, `width → ${v} mm`)} /><Num label="D" value={p.rz * 2} onCommit={(v) => setP({ ...p, rz: v / 2 }, `depth → ${v} mm`)} /></>}
            {p.kind === "flower" && <Num label="Ø" value={p.rOuter * 2} onCommit={(v) => setP({ ...p, rOuter: v / 2, rInner: (v / 2) * (p.rInner / p.rOuter) }, `diameter → ${v} mm`)} />}
            {p.kind === "ring" && <><Num label="Ø out" value={p.rOuter * 2} onCommit={(v) => setP({ ...p, rOuter: v / 2 }, `outer Ø → ${v}`)} /></>}
          </div>
          {p.kind === "flower" && (
            <div className="grid3">
              <Num label="Petals" suffix="" value={p.petals} min={3} onCommit={(v) => setP({ ...p, petals: Math.round(v) }, `petals → ${Math.round(v)}`)} />
              <Num label="Depth" suffix="%" value={(1 - p.rInner / p.rOuter) * 100} min={1} onCommit={(v) => setP({ ...p, rInner: p.rOuter * (1 - v / 100) }, `petal depth → ${v}%`)} />
              <Num label="Round" suffix="%" value={(p.roundness ?? 0.6) * 100} min={0} onCommit={(v) => setP({ ...p, roundness: Math.min(1, v / 100) }, `petal roundness → ${v}%`)} />
            </div>
          )}
        </>
      );
    }
    case "sphere":
      return <div className="grid3"><Num label="Ø" value={s.radius * 2} onCommit={(v) => commit({ ...s, radius: v / 2 }, `diameter → ${v} mm`)} /></div>;
    case "torus":
      return <div className="grid3"><Num label="Ø" value={s.radius * 2} onCommit={(v) => commit({ ...s, radius: v / 2 }, `diameter → ${v} mm`)} /><Num label="Tube" value={s.tube * 2} onCommit={(v) => commit({ ...s, tube: v / 2 }, `tube → ${v} mm`)} /></div>;
    case "lathe": {
      const h = Math.max(...s.points.map((q) => q[1])) - Math.min(...s.points.map((q) => q[1]));
      const rr = Math.max(...s.points.map((q) => q[0]));
      return (
        <div className="grid3">
          <Num label="Height" value={h} onCommit={(v) => commit({ ...s, points: s.points.map(([a, b]) => [a, (b * v) / h]) }, `turned height → ${v} mm`)} />
          <Num label="Max Ø" value={rr * 2} onCommit={(v) => commit({ ...s, points: s.points.map(([a, b]) => [(a * v) / (rr * 2), b]) }, `turned max Ø → ${v} mm`)} />
        </div>
      );
    }
  }
}

export function Inspector() {
  const design = useStudio((s) => s.design);
  const selected = useStudio((s) => s.selected);
  const { updatePart, removeSelected, duplicateSelected, toggleLock, select, set } = useStudio.getState();
  const parts = design.parts.filter((p) => selected.includes(p.id));
  if (!parts.length) return null;
  const part = parts[0];
  const multi = parts.length > 1;
  const locked = parts.every((p) => p.locked);
  const m = getMaterialDef(part.material);
  const [L, W, T] = stockDims(part.shape);

  return (
    <div className="inspector">
      <header>
        {multi ? <h3>{parts.length} parts selected</h3> : (
          <input className="insp-name" value={part.name} onChange={(e) => updatePart(part.id, { name: e.target.value }, `${part.id} renamed: ${e.target.value}`)} />
        )}
        <button className="x" onClick={() => select(null)}>×</button>
      </header>
      {!multi && (
        <>
          <div className="insp-meta">
            <select value={part.role} onChange={(e) => updatePart(part.id, { role: e.target.value as Part["role"] }, `${part.name}: role → ${e.target.value}`)}>
              {ROLES.map((x) => <option key={x} value={x}>{x.replace(/_/g, " ")}</option>)}
            </select>
            <span className="stock-dims">{Math.round(L)} × {Math.round(W)} × {Math.round(T)}</span>
          </div>
          {part.locked && <div className="locked-note">🔒 Locked — your maker won't change this part.</div>}
          <Section title="Size"><fieldset disabled={part.locked}><ShapeFields part={part} /></fieldset></Section>
          <Section title="Position">
            <fieldset disabled={part.locked} className="grid3">
              {(["X", "Y", "Z"] as const).map((ax, i) => (
                <Num key={ax} label={ax} min={-100000} value={part.position[i]} onCommit={(v) => {
                  const pos = [...part.position] as Vec3; const delta = v - pos[i]; pos[i] = v;
                  const motion = part.motion?.type === "hinge" ? { ...part.motion, pivot: part.motion.pivot.map((q, k) => (k === i ? q + delta : q)) as Vec3 } : part.motion;
                  updatePart(part.id, { position: pos, motion }, `${part.name}: moved ${ax} → ${v} mm`);
                }} />
              ))}
            </fieldset>
            <fieldset disabled={part.locked} className="grid3">
              {(["Tilt X", "Turn Y", "Roll Z"] as const).map((ax, i) => (
                <Num key={ax} label={ax} suffix="°" min={-360} value={part.rotation?.[i] ?? 0} onCommit={(v) => {
                  const rot = [...(part.rotation ?? [0, 0, 0])] as Vec3; rot[i] = v;
                  updatePart(part.id, { rotation: rot }, `${part.name}: rotation ${ax} → ${v}°`);
                }} />
              ))}
            </fieldset>
          </Section>
          <Section title="Material" right={<button className="link" onClick={() => set({ panel: "materials" })}>All materials →</button>}>
            <div className="insp-mat">
              <span className="swatch" style={swatchStyle(part.material, part.color)} />
              <select disabled={part.locked} value={part.material} onChange={(e) => updatePart(part.id, { material: e.target.value }, `${part.name}: material → ${e.target.value}`)}>
                {MATERIALS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                {Object.values(useStudio.getState().customMaterials).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {(m.tintable || part.color) && <input type="color" disabled={part.locked} value={part.color ?? m.base} onChange={(e) => updatePart(part.id, { color: e.target.value }, `${part.name}: colour → ${e.target.value}`)} />}
            </div>
          </Section>
          <Section title="Joinery">
            <select className="full" disabled={part.locked} value={part.joinery ?? "none"} onChange={(e) => updatePart(part.id, { joinery: e.target.value as Part["joinery"] }, `${part.name}: joinery → ${e.target.value}`)}>
              {JOINERY.map((j) => <option key={j} value={j}>{j.replace(/_/g, " ")}</option>)}
            </select>
          </Section>
        </>
      )}
      <div className="insp-actions">
        <button onClick={() => toggleLock(selected)}>{locked ? "🔓 Unlock" : "🔒 Lock"}</button>
        <button onClick={duplicateSelected}>Duplicate</button>
        <button className="danger" onClick={removeSelected} disabled={locked}>Delete</button>
      </div>
      <p className="hint">Shift-click to multi-select · Del to delete · your edits are shared with the maker on your next message</p>
    </div>
  );
}

/* ------------------------------ drawer shell ------------------------------ */

function Drawer({ title, sub, children, wide }: { title: string; sub?: string; children: ReactNode; wide?: boolean }) {
  const set = useStudio((s) => s.set);
  return (
    <div className={`drawer ${wide ? "wide" : ""}`}>
      <header><div><h3>{title}</h3>{sub && <p>{sub}</p>}</div><button className="x" onClick={() => set({ panel: "none" })}>×</button></header>
      <div className="drawer-body">{children}</div>
    </div>
  );
}

/* ------------------------------ materials ------------------------------ */

export function MaterialsPanel() {
  const selected = useStudio((s) => s.selected);
  const custom = useStudio((s) => s.customMaterials);
  const { applyMaterial, addCustomMaterial } = useStudio.getState();
  const [color, setColor] = useState<string>("");
  const scope = selected.length ? "selection" : "all";
  const groups: [string, string[]][] = [["Solid timber", ["solid"]], ["Sheet goods", ["sheet"]], ["Metal", ["metal"]], ["Glass & stone", ["glass", "stone"]], ["Upholstery & cane", ["fabric", "cane"]]];
  const upload = (f: File) => {
    const rd = new FileReader();
    rd.onload = () => {
      const id = `custom:${Math.random().toString(36).slice(2, 8)}`;
      addCustomMaterial({ id, name: f.name.replace(/\.[^.]+$/, "").slice(0, 28) || "My texture", dataUrl: String(rd.result), stock: "solid", tileMm: 600 });
      applyMaterial(id, undefined, scope);
    };
    rd.readAsDataURL(f);
  };
  return (
    <Drawer title="Materials" sub={selected.length ? `Applies to ${selected.length} selected part${selected.length > 1 ? "s" : ""}` : "Applies to the whole piece — select parts to be specific"}>
      <div className="tint-row">
        <label>Tint (paint, fabric, steel) <input type="color" value={color || "#56705a"} onChange={(e) => setColor(e.target.value)} /></label>
        {color && <button className="link" onClick={() => setColor("")}>clear</button>}
      </div>
      {groups.map(([g, stocks]) => (
        <Section key={g} title={g}>
          <div className="swatch-grid">
            {MATERIALS.filter((m) => stocks.includes(m.stock)).map((m) => (
              <button key={m.id} className="swatch-card" onClick={() => applyMaterial(m.id, m.tintable && color ? color : undefined, scope)} title={m.blurb}>
                <span className="swatch" style={swatchStyle(m.id, m.tintable && color ? color : undefined)} />
                <span className="sw-name">{m.name}</span>
              </button>
            ))}
          </div>
        </Section>
      ))}
      <Section title="Your textures">
        <div className="swatch-grid">
          {Object.values(custom).map((c) => (
            <button key={c.id} className="swatch-card" onClick={() => applyMaterial(c.id, undefined, scope)}>
              <span className="swatch" style={swatchStyle(c.id)} /><span className="sw-name">{c.name}</span>
            </button>
          ))}
          <label className="swatch-card upload">
            <span className="swatch plus">+</span><span className="sw-name">Upload a texture photo</span>
            <input type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </label>
        </div>
      </Section>
    </Drawer>
  );
}

/* ------------------------------ maker's check ------------------------------ */

export function CheckPanel() {
  const design = useStudio((s) => s.design);
  const { set, send } = useStudio.getState();
  const issues = useMemo(() => makersCheck(design), [design]);
  return (
    <Drawer title="Maker's check" sub="Rules of thumb a seasoned furniture maker applies before cutting wood">
      {issues.map((i, k) => (
        <div key={k} className={`issue ${i.level}`}>
          <div className="issue-head"><span>{i.level === "warn" ? "⚠" : "✦"}</span><strong>{i.title}</strong></div>
          <p>{i.detail}</p>
          <div className="issue-actions">
            {i.partIds && <button className="link" onClick={() => set({ selected: i.partIds! })}>Show parts</button>}
            {i.level === "warn" && <button className="link" onClick={() => { set({ panel: "none" }); send(`Please fix this maker's check: ${i.title} — ${i.detail}`); }}>Ask the maker to fix it</button>}
          </div>
        </div>
      ))}
    </Drawer>
  );
}

/* ------------------------------ budget ------------------------------ */

export function BudgetPanel() {
  const design = useStudio((s) => s.design);
  const budget = useStudio((s) => s.budget);
  const set = useStudio((s) => s.set);
  const [tab, setTab] = useState<"summary" | "cut" | "labour">("summary");
  const e = useMemo(() => estimate(design, budget), [design, budget]);
  const team1 = useMemo(() => estimate(design, { ...budget, team: 1 }), [design, budget]);
  const c = budget.currency;
  const upd = (p: Partial<typeof budget>) => set({ budget: { ...budget, ...p } });
  const pct = (v: number) => `${Math.round((v / Math.max(1, e.totals.all)) * 100)}%`;
  const days = (d: number) => d < 1 ? `${Math.max(1, Math.round(d * budget.hoursPerDay))} h` : `${d.toFixed(d < 10 ? 1 : 0)} days`;
  const download = () => {
    const blob = new Blob([cutListCSV(e)], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${design.name.replace(/\W+/g, "-").toLowerCase()}-cut-list.csv`; a.click();
  };
  if (!design.parts.length) return <Drawer title="Budget & build plan"><p className="muted">Build something first — the budget is priced from the real parts.</p></Drawer>;

  return (
    <Drawer title="Budget & build plan" sub={`${design.name} · priced from ${design.parts.length} real parts`} wide>
      <div className="budget-hero">
        <div><span>Total estimate</span><strong>{money(e.totals.all, c)}</strong><em>materials + hardware + finish + labour</em></div>
        <div><span>Time to build</span><strong>{days(e.calendarDays)}</strong><em>{budget.team === 1 ? "one maker" : `team of ${budget.team}`} · {e.laborHours.toFixed(0)} person-hours</em></div>
        <div><span>Timber & board</span><strong>{e.boardFeet > 0 ? `${e.boardFeet.toFixed(1)} bd ft` : e.sheetsNeeded.length ? `${e.sheetsNeeded.reduce((s, x) => s + x.sheets, 0)} sheets` : "—"}</strong><em>finished weight ≈ {Math.round(e.weightKg)} kg</em></div>
      </div>

      <div className="budget-controls">
        <label>Who builds it
          <select value={budget.skill} onChange={(ev) => upd({ skill: ev.target.value as Skill })}>
            {(Object.keys(SKILL) as Skill[]).map((k) => <option key={k} value={k}>{SKILL[k].label}</option>)}
          </select>
        </label>
        <label>Team size <b>{budget.team}</b>
          <input type="range" min={1} max={8} value={budget.team} onChange={(ev) => upd({ team: +ev.target.value })} />
        </label>
        <label>Rate / hour
          <span className="money-in">{CURRENCIES[c].symbol.trim()}<input type="number" value={budget.hourlyRate} onChange={(ev) => upd({ hourlyRate: +ev.target.value || 0 })} /></span>
        </label>
        <label>Currency
          <select value={c} onChange={(ev) => { const nc = ev.target.value as Currency; upd({ currency: nc, hourlyRate: CURRENCIES[nc].hourly }); }}>
            {(Object.keys(CURRENCIES) as Currency[]).map((k) => <option key={k}>{k}</option>)}
          </select>
        </label>
        <label>Finish coats
          <select value={budget.coats} onChange={(ev) => upd({ coats: +ev.target.value })}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select>
        </label>
        <label>Hours / day
          <select value={budget.hoursPerDay} onChange={(ev) => upd({ hoursPerDay: +ev.target.value })}>{[4, 6, 8, 10].map((n) => <option key={n}>{n}</option>)}</select>
        </label>
      </div>

      <div className="team-compare">
        {[1, 2, 3, 4].map((n) => {
          const en = n === budget.team ? e : estimate(design, { ...budget, team: n });
          return (
            <button key={n} className={n === budget.team ? "on" : ""} onClick={() => upd({ team: n })}>
              <span>{n === 1 ? "Solo" : `${n} people`}</span><b>{days(en.calendarDays)}</b><em>{money(en.totals.labor, c)} labour</em>
            </button>
          );
        })}
      </div>
      {budget.team > 1 && <p className="muted small">Adding people shortens the calendar but not 1:1 — coordination costs ~{Math.round((1 - e.teamEfficiency) * 100)}% efficiency, glue-ups and finishing stay sequential. Labour cost rises from {money(team1.totals.labor, c)} solo to {money(e.totals.labor, c)}.</p>}

      <nav className="tabs">
        {(["summary", "cut", "labour"] as const).map((t) => <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t === "summary" ? "Costs" : t === "cut" ? "Cut list" : "Labour plan"}</button>)}
      </nav>

      {tab === "summary" && (
        <>
          <div className="bar">
            {(["materials", "hardware", "finish", "labor"] as const).map((k) => <span key={k} className={k} style={{ width: pct(e.totals[k]) }} />)}
          </div>
          <table className="tbl">
            <tbody>
              {e.materials.map((m, i) => <tr key={i}><td><span className="mini-swatch" style={swatchStyle(m.material)} />{m.name}<small>{m.detail}</small></td><td>{m.qty}</td><td>{money(m.cost, c)}</td></tr>)}
              {e.hardware.map((h, i) => <tr key={"h" + i} className="hw"><td>{h.item}</td><td>× {h.qty}</td><td>{money(h.cost, c)}</td></tr>)}
              <tr className="hw"><td>Finish ({budget.coats} coats)</td><td>{e.finish.area.toFixed(1)} m²</td><td>{money(e.finish.cost, c)}</td></tr>
              <tr className="sub"><td>Materials, hardware & finish</td><td /><td>{money(e.totals.materials + e.totals.hardware + e.totals.finish, c)}</td></tr>
              <tr className="sub"><td>Labour · {SKILL[budget.skill].label.toLowerCase()}</td><td>{e.laborHours.toFixed(1)} h</td><td>{money(e.totals.labor, c)}</td></tr>
              <tr className="total"><td>Total</td><td /><td>{money(e.totals.all, c)}</td></tr>
            </tbody>
          </table>
          {e.sheetsNeeded.length > 0 && <p className="muted small">Sheets: {e.sheetsNeeded.map((s) => `${s.sheets} × ${s.name} ${s.thickness} mm`).join(" · ")}</p>}
        </>
      )}
      {tab === "cut" && (
        <>
          <table className="tbl cut">
            <thead><tr><th>Part</th><th>Material</th><th>L × W × T (mm)</th><th>Qty</th></tr></thead>
            <tbody>{e.cutList.map((row, i) => <tr key={i}><td>{row.name}</td><td>{row.material}</td><td>{row.l} × {row.w} × {row.t}</td><td>{row.qty}</td></tr>)}</tbody>
          </table>
          <button className="btn" onClick={download}>Download cut list (CSV)</button>
        </>
      )}
      {tab === "labour" && (
        <>
          <table className="tbl">
            <tbody>
              {e.labor.map((l, i) => <tr key={i}><td>{l.task}</td><td /><td>{l.hours.toFixed(1)} h</td></tr>)}
              <tr className="sub"><td>Hands-on work</td><td /><td>{e.labor.reduce((s, l) => s + l.hours, 0).toFixed(1)} h</td></tr>
              <tr className="sub"><td>Finish drying ({budget.coats} coats)</td><td /><td>{e.dryingDays.toFixed(1)} days</td></tr>
            </tbody>
          </table>
          <p className="muted small">{SKILL[budget.skill].note}. Hours scale with joinery (a mortise & tenon ≈ 0.9 h, a dovetail ≈ 1.6 h), curved shaping, turning, drawers and finishing area.</p>
        </>
      )}
      <p className="muted small disclaimer">Indicative 2026 retail prices for timber and sheet goods. Real quotes vary by region and supplier — treat this as a planning number.</p>
    </Drawer>
  );
}
